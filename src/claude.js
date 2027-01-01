/* The Claude requests, with the official Anthropic SDK: a lazy chunk (GH.lazy('claude'), built into
 * dist/lazy/claude.js by scripts/build.mjs), so the SDK isn't parsed at every launch. It loads the
 * first time GH.ai asks Claude something, after GH.ai has checked the person's OK and the key.
 *
 * Everything that doesn't need the SDK stays inline and is read from there: the key, consent, the
 * summary and system text (what gets sent), the error messages and the report helpers (GH.ai,
 * src/ai.js), and the model, the thinking level and the spending limits (GH.spend, src/spend.js).
 *
 * Every request goes through send(): the limits are checked against its worst case first (it isn't
 * sent when even a short answer could go over them), it goes with the model and thinking the person
 * picked, and what it cost is recorded from the usage the API reports, a stopped or broken one's too.
 */
import Anthropic from '@anthropic-ai/sdk';

const G = typeof window !== 'undefined' ? window : globalThis;
const GH = G.GH || (G.GH = {});
const FALLBACK_BETA = 'server-side-fallback-2026-07-01';

const AI = () => GH.ai;
const B = () => GH.brain;
const SP = () => GH.spend;
const coachError = (code, detail) => AI().coachError(code, detail);
let lastModel = 'that model'; // the name of the model the last request asked for, for its errors

function client(long) {
  const apiKey = AI().getKey();
  if (!apiKey) throw coachError('nokey');
  // The timeout is for the response to start; a long answer streams for as long as it takes.
  return new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 1, timeout: long ? 300000 : 120000 });
}

/* ------------------------------------------------------------------ errors */
// SDK errors → one line a person can act on. Never includes request headers (the key). An error that
// comes while an answer streams has no status, so the API's own type is read first.
const TYPES = {
  authentication_error: 'auth', permission_error: 'permission', not_found_error: 'nomodel', rate_limit_error: 'rate',
  overloaded_error: 'overloaded', api_error: 'overloaded', timeout_error: 'overloaded', billing_error: 'billing',
};
const STATUS = { 401: 'auth', 402: 'billing', 403: 'permission', 404: 'nomodel', 429: 'rate', 529: 'overloaded' };
function explain(err) {
  const MESSAGES = AI().MESSAGES;
  if (err && err.code && MESSAGES[err.code] && !(err instanceof Anthropic.APIError)) return err;
  if (err instanceof Anthropic.APIUserAbortError) return coachError('aborted');
  if (err instanceof Anthropic.APIConnectionError) return coachError('offline');
  if (err instanceof Anthropic.APIError) {
    const body = err.error && err.error.error;
    const said = String((body && body.message) || '');
    const code = TYPES[(body && body.type) || err.type] || STATUS[err.status] || (err.status >= 500 ? 'overloaded' : null);
    // (An account that's out of credit, or at a limit its owner set, can come as a 400 or a 429.)
    if (/credit balance|billing|spend(?:ing)? limit|usage limits?/i.test(said)) return coachError('billing');
    if (err.status === 400 && /retention/i.test(said)) return coachError('retention', `${lastModel} needs an Anthropic account that keeps requests for 30 days, and yours doesn't. Pick another model in Settings, under AI coach.`);
    if (code === 'nomodel') return coachError('nomodel', `This key can't use ${lastModel}. Pick another model in Settings, under AI coach.`);
    if (code) return coachError(code);
    const e = err.status === 400 && said ? coachError('other', `Claude couldn't take that request: ${said.slice(0, 200)}`) : coachError('other');
    // A request the API turned down as it was (a 400): the report then tries again without its plan
    // ideas.
    if (err.status === 400) e.badRequest = true;
    return e;
  }
  // (The SDK's own: a stream that broke off, or ended with nothing in it.)
  if (err instanceof Anthropic.AnthropicError) return coachError('dropped');
  return coachError('other');
}

/* ------------------------------------------------------------------ sending */
function textOf(msg) { return (msg.content || []).filter((c) => c.type === 'text').map((c) => c.text).join(''); }
// Why an answer ended, when it isn't one to use as it is. ('model_context_window_exceeded' ends one
// as an output limit does.)
const CUT = new Set(['max_tokens', 'model_context_window_exceeded']);
function checkStop(msg) {
  if (msg.stop_reason === 'refusal') throw coachError('refusal');
  if (msg.stop_reason === 'schema_enforcement_failed') throw coachError('schema');
  if (CUT.has(msg.stop_reason)) throw coachError('cut');
}
// Everything a request sends, as characters: what its worst case is reckoned from.
function sizeOf(body) {
  const text = (c) => (typeof c === 'string' ? c.length : Array.isArray(c) ? c.reduce((a, x) => a + String((x && x.text) || '').length, 0) : 0);
  let n = (body.system || []).reduce((a, x) => a + String(x.text || '').length, 0);
  for (const m of body.messages || []) n += text(m.content) + 8;
  if (body.format) n += JSON.stringify(body.format.schema).length;
  // (Using tools adds a few hundred tokens of the API's own.)
  if (body.tools) n += JSON.stringify(body.tools).length + 1200;
  return n;
}

let busy = null;
function stop() { if (busy) { try { busy.abort(); } catch (e) { /* ignore */ } } }

// One request for a feature (src/spend.js FEATURES). body: { system, messages, format?, tools? }. onText
// (delta, snapshot) gets a streamed answer as it arrives. Resolves { msg, shape } (shape: what
// GH.spend allowed: model, effort, maxTokens, cut).
async function send(S, day, feature, body, onText) {
  const ok = SP().allow(S, day, feature, sizeOf(body));
  if (!ok.ok) throw AI().budgetError(ok);
  lastModel = (SP().byId(ok.model) || {}).name || ok.model;
  const c = client(ok.maxTokens > 16000);
  const params = {
    model: ok.model,
    max_tokens: ok.maxTokens,
    thinking: ok.thinking,
    output_config: body.format ? { effort: ok.effort, format: body.format } : { effort: ok.effort },
    system: body.system,
    messages: body.messages,
  };
  // (Claude decides whether to call one: these models turn down being made to.)
  if (body.tools) params.tools = body.tools;
  // A backup model answers if a safety check turns the request down by mistake, when the limits have
  // room for that too.
  if (ok.backup) { params.betas = [FALLBACK_BETA]; params.fallbacks = 'default'; }
  const started = Date.now();
  let stream = null, text = 0, recorded = false, cost = 0;
  const record = (usage, estimated) => {
    if (recorded) return;
    recorded = true;
    cost = SP().record(S, day, { feature, model: ok.model, level: ok.level, usage, estimated }).c;
  };
  try {
    stream = c.beta.messages.stream(params);
    busy = stream;
    stream.on('text', (delta, snapshot) => {
      text += delta.length;
      if (onText) { try { onText(delta, snapshot); } catch (e) { /* UI errors stay in the UI */ } }
    });
    const msg = await stream.finalMessage();
    record(msg.usage, false);
    return { msg, shape: ok, cost };
  } catch (err) {
    // Stopped or broken after it started: the input and whatever was written are billed. The output
    // isn't counted until the end, so it's reckoned from the time it ran (at a quick model's pace,
    // so it errs high) and the text that came, never past the output limit.
    const snap = stream && stream.currentMessage;
    if (snap && snap.usage) {
      const secs = (Date.now() - started) / 1000;
      const out = Math.min(ok.maxTokens, Math.max(Number(snap.usage.output_tokens) || 0, Math.ceil(secs * 250 + text / 3)));
      record(Object.assign({}, snap.usage, { output_tokens: out }), true);
    }
    // (Once it had started, a lost connection is a broken answer, not "offline". What it cost goes with
    // the error, for the chat to say.)
    let e = explain(err);
    if (snap && e.code === 'offline') e = coachError('dropped');
    if (recorded) e.cost = cost;
    e.model = ok.model;
    throw e;
  } finally {
    SP().release(ok.hold);
    if (busy === stream) busy = null;
  }
}

// A feature's answer held to a schema, read: { data, msg }. An answer the API couldn't hold to it
// (stop_reason schema_enforcement_failed) is thrown away and asked for once more, which usually works.
async function structured(S, day, feature, body) {
  for (let again = false; ; again = true) {
    const { msg } = await send(S, day, feature, body);
    if (msg.stop_reason === 'schema_enforcement_failed' && !again) continue;
    checkStop(msg);
    try { return { data: JSON.parse(textOf(msg)), msg }; } catch (e) { throw coachError('schema'); }
  }
}

/* ------------------------------------------------------------------ the weekly report */
const REPORT_ASK = [
  'Write this week\'s report for a small card. Keep every part short and plain, with their numbers.',
  'headline: how the week went, under 10 words.',
  'glance: 2-4 key numbers this week, in this order when there\'s data: sleep, steps, resting heart rate, weight (else HRV, workouts or activity). metric: 1-2 words ("Sleep", "Resting HR"). value: this week\'s average as they\'d read it ("7 h 05", "8.2k", "58 bpm", "149.6 lb"). trend: the change against their usual, starting with + or - ("+20 min", "-9%", "-0.3 lb"), or "steady". tone: good, watch or neutral.',
  'wins: 1-3 specific things that went well, under 8 words each, no full stop ("New best: 30 kettlebell deadlift").',
  'watch: 0-3 things to keep an eye on (health or training), one sentence each, under 25 words.',
  'focus: 1-3 concrete things for next week that fit the app\'s plan, one sentence each, under 25 words.',
  'focus_one: the most useful of those, under 8 words ("Keep a steady bedtime").',
  'ask_me: 2-3 short questions they might ask you next.',
].join('\n');

// Weekly report (structured). Saved in S.ai.reports; resolves with the report object. With a plan to
// check, the plan review rides along (GH.ai.reportParts): its ideas are kept on the report as
// rep.plan, already held to the numbers that were sent, for the person to look over.
async function report(S, day) {
  AI().needConsent(S);
  // The plan review is a part of its own (src/ui/lazy.js): it's in before the report asks it for the
  // plan's part, or the report goes without plan ideas, as it would without a plan.
  if (GH.lazy) await GH.lazy('review').catch(() => null);
  let parts = AI().reportParts ? AI().reportParts(S, day) : { schema: AI().REPORT_SCHEMA, ask: '', plan: null };
  let ask = parts.ask ? `${REPORT_ASK}\n\n${parts.ask}` : REPORT_ASK;
  const system = AI().systemBlocks(S, day, 'report');
  const once = () => structured(S, day, 'report', { system, messages: [{ role: 'user', content: ask }], format: { type: 'json_schema', schema: parts.schema } });
  try {
    let res;
    try { res = await once(); } catch (err) {
      // The plan ideas make the schema the person's own (their moves and days); should the API ever
      // turn it down (a schema too complex to compile is a 400), the report goes without them.
      if (!(parts.plan && err && err.code === 'other' && err.badRequest)) throw err;
      parts = { schema: AI().REPORT_SCHEMA, ask: '', plan: null };
      ask = REPORT_ASK;
      res = await once();
    }
    const data = res.data;
    const rep = { week: B().weekStart(day), day, createdAt: Date.now(), model: AI().modelName(S), data: AI().readReport(data) };
    if (parts.plan && GH.planReview) {
      try { rep.plan = GH.planReview.fromReport(S, day, data, parts.plan, `${system.map((b) => b.text).join('\n')}\n${ask}`); } catch (e) { /* the report stands without its plan ideas */ }
    }
    S.ai.reports = (S.ai.reports || []).filter((r) => r.week !== rep.week).concat(rep).slice(-12);
    return rep;
  } catch (err) {
    throw explain(err);
  }
}

/* ------------------------------------------------------------------ questions */
// The earlier exchanges of this chat (src/chats.js), as messages for a follow-up: whole exchanges
// only, the last 10 at most, leaving out safety answers (the app's own, never sent) and answers the
// person reported. Only Claude's own: what was asked of the on-device coach, and said by it, stays on
// the phone (it knows the health conditions Claude isn't told), and so does an answer the app's own
// stood in for (it can name them too).
const claudes = (a) => a.engine === 'api' && !a.own && !/this is the app's own\.$/.test(a.note || '');
// What became of the changes an answer offered goes with the next question, in the app's plain words
// (GH.coachActs.said), for someone who has allowed that (GH.ai week): Claude can't see the cards.
const became = (S, a) => (AI().week(S) && a && a.acts && a.acts.length && GH.coachActs ? `(From the app, about what you offered: ${GH.coachActs.said(a.acts).join('; ')}.)` : '');
function pastTurns(S, chat) {
  const turns = (GH.chats ? GH.chats.turns(S, chat) : []).filter(([, a]) => claudes(a)).slice(-10);
  return { turns: turns.map(([u, a], i) => { const b = became(S, i ? turns[i - 1][1] : null); return [{ role: 'user', content: b ? `${b}\n${u.text}` : u.text }, { role: 'assistant', content: a.text }]; }), after: became(S, turns.length ? turns[turns.length - 1][1] : null) };
}

// Ask the coach: streamed. onText(delta, snapshot) as it arrives, in whole sentences that have been
// through the checks already (GH.coach.steady), so nothing shown is taken back. o.chat: the conversation
// it goes in (the open one when it's left out), whose earlier exchanges go with it, the oldest left out
// while the spending limits wouldn't let it go with them. Once it's in, the answer is held to the
// person's numbers like the on-device coach's (GH.coach.grounded): a sentence with a number that
// wasn't sent goes, with a note, and if next to nothing is left the app's own answer stands in. An
// answer cut short by the output limit keeps what came, with a note. The changes Claude offers (its tool
// calls) become cards, each checked by the app first (GH.coachActs.check), and nothing is run here. When
// Claude placed no embed and the question is about something the app has data for, the app adds them
// (src/ui/embeds.js). Resolves { text, raw, note, cut, replaced, cost, embeds, acts, chat }.
async function ask(S, day, question, onText, o) {
  const q = String(question || '').trim().slice(0, 1000);
  if (!q) throw coachError('other', 'Type a question first.');
  AI().needConsent(S);
  const chat = GH.chats ? GH.chats.target(S, o && o.chat) : null;
  const system = AI().systemBlocks(S, day, 'chat');
  const A = GH.coachActs;
  const tools = A ? A.tools() : null;
  const earlier = pastTurns(S, chat);
  const asked = earlier.after ? `${earlier.after}\n${q}` : q;
  // The question ends the part that's cached, so the next one reads this whole conversation back.
  const ask1 = [{ role: 'user', content: [{ type: 'text', text: asked, cache_control: { type: 'ephemeral' } }] }];
  let turns = earlier.turns;
  while (turns.length) {
    const r = SP().allow(S, day, 'chat', sizeOf({ system, tools, messages: turns.flat().concat(ask1) }));
    if (r.ok) { SP().release(r.hold); break; }
    turns = turns.slice(1);
  }
  const past = turns.flat();
  const messages = past.concat(ask1);
  const given = [system.map((b) => b.text).join('\n')].concat(past.map((m) => m.content), [asked]).join('\n');
  const show = GH.coach && GH.coach.steady ? GH.coach.steady(given, GH.health.noLoss(S, day)) : (t) => t;
  const last = GH.coachAsk && GH.chats ? GH.coachAsk.lastOf(S, chat) : null;
  try {
    const { msg, shape, cost } = await send(S, day, 'chat', { system, messages, tools }, onText ? (delta, soFar) => { const t = show(soFar); if (t) onText(delta, t); } : null);
    if (msg.stop_reason === 'refusal') throw Object.assign(coachError('refusal'), { cost, model: shape.model });
    const short = CUT.has(msg.stop_reason);
    const raw = textOf(msg).trim();
    // (A tool call is only whole when the answer stopped to make it.)
    const calls = A && msg.stop_reason === 'tool_use' ? (msg.content || []).filter((c) => c.type === 'tool_use').slice(0, 4) : [];
    const acts = [];
    if (calls.length && GH.lazy) await GH.lazy('review').catch(() => null); // (a swap is checked by it)
    for (const c of calls) { const r = A.fromTool(c.name, c.input), card = r ? A.check(S, day, r) : null; if (card && !acts.some((x) => x.kind === card.kind)) acts.push(card); }
    if (!raw && !acts.length) throw Object.assign(coachError(short ? 'cut' : 'other'), { cost, model: shape.model });
    const out = !raw ? { text: '', note: null, cut: 0, replaced: false } : GH.coach && GH.coach.grounded && !(acts.length && raw.length < 30) ? GH.coach.grounded(S, day, q, raw, given, '', 'Claude', last) : { text: GH.coach && GH.coach.keepSafe ? GH.coach.keepSafe(raw, GH.health.noLoss(S, day)).text : raw, note: null, cut: 0, replaced: false };
    // An offer that can't be done says so in the app's words; one with no words of Claude's gets the card's.
    const no = acts.filter((c) => !c.ok);
    if (acts.length && out.replaced) Object.assign(out, { text: '', note: null, replaced: false });
    if (!out.text) out.text = acts.filter((c) => c.ok).map((c) => c.say).join('\n\n') || no.map((c) => c.why).join(' ');
    else if (no.length) out.text = `${out.text}\n\n${no.map((c) => c.why).join(' ')}`;
    const note = short ? [out.note, shape.cut ? 'Cut short to stay within your spending limit.' : 'Cut short: it ran out of room.'].filter(Boolean).join(' ') : out.note;
    if (!GH.embeds && GH.lazy) await GH.lazy('cards').catch(() => null);
    const E = GH.embeds;
    const embeds = E && !acts.length && !E.tokens(out.text).length ? E.forQuestion(S, day, q) : [];
    // (Words the app added about an offer name what the plan works around, so like its own answers
    // they aren't sent back: own.)
    const own = out.replaced || no.length > 0 || (acts.length > 0 && !raw);
    if (GH.chats) GH.chats.add(S, chat, [{ role: 'user', text: q, engine: 'api', day }, Object.assign({ role: 'assistant', text: out.text, engine: 'api', day, cost, model: shape.model }, own ? { own: true } : {}, note ? { note } : {}, acts.some((c) => c.ok) ? { acts: acts.filter((c) => c.ok) } : {}, embeds.length ? { embeds } : {})]);
    return { text: out.text, raw, note, cut: out.cut, replaced: out.replaced, cost, embeds, acts, chat };
  } catch (err) {
    throw explain(err);
  }
}

/* ------------------------------------------------------------------ suggestions */
// Claude may only propose the changes the app knows how to apply (checked again by
// GH.coach.validAction before anything is shown), or plain tips. Nothing changes until the person
// taps Apply.
const WD = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const SUGGEST_SCHEMA = {
  type: 'object',
  properties: {
    suggestions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          kind: { type: 'string', enum: ['minutes', 'weekday', 'deload', 'volume', 'tip'] },
          title: { type: 'string' },
          why: { type: 'string' },
          minutes: { type: 'integer' },
          from: { type: 'integer' },
          to: { type: 'integer' },
        },
        required: ['kind', 'title', 'why'],
        additionalProperties: false,
      },
    },
  },
  required: ['suggestions'],
  additionalProperties: false,
};
function suggestAsk(S) {
  const p = S.profile;
  const on = B().weekdaysFor(p);
  const free = [0, 1, 2, 3, 4, 5, 6].filter((d) => !on.includes(d));
  return [
    'Suggest up to 3 changes that would help with their goals, based on their data. Only these kinds:',
    `- minutes: workout length, 10-60 in steps of 5 (now ${p.minutes}), in "minutes".`,
    `- weekday: move a workout day ("from") to a free day ("to"), 0 = Monday to 6 = Sunday. Workout days: ${on.map((d) => `${d} (${WD[d]})`).join(', ')}. Free: ${free.map((d) => `${d} (${WD[d]})`).join(', ') || 'none'}.`,
    '- deload: a lighter week next week.',
    '- volume: one more weekly set for their top-goal muscles.',
    '- tip: advice that doesn\'t change the plan.',
    'title: under 10 words. why: one sentence under 25 words with their numbers. An empty list if nothing needs changing.',
  ].join('\n');
}
async function suggest(S, day) {
  AI().needConsent(S);
  try {
    const { data } = await structured(S, day, 'suggest', { system: AI().systemBlocks(S, day, 'suggest'), messages: [{ role: 'user', content: suggestAsk(S) }], format: { type: 'json_schema', schema: SUGGEST_SCHEMA } });
    const items = (Array.isArray(data.suggestions) ? data.suggestions : []).slice(0, 3).map((x, i) => {
      const action = x.kind === 'minutes' ? { kind: 'minutes', value: x.minutes, label: `Set ${x.minutes} min` }
        : x.kind === 'weekday' ? { kind: 'weekday', from: x.from, to: x.to, label: `Move to ${WD[x.to] || ''}` }
          : x.kind === 'deload' ? { kind: 'deload', label: 'Plan a lighter week' }
            : x.kind === 'volume' ? { kind: 'volume', label: 'Add sets' } : null;
      return { id: `ai-${day}-${i}`, icon: 'sparkle', title: String(x.title || '').trim().slice(0, 80), body: String(x.why || '').trim().slice(0, 240), action };
    }).filter((x) => x.title && (!x.action || (GH.coach && GH.coach.validAction(S, x.action, day))));
    S.ai.suggestions = { day, items };
    return items.length;
  } catch (err) {
    throw explain(err);
  }
}

/* ------------------------------------------------------------------ Tailor my plan */
// Claude reads the words of a request the app's own rules couldn't, into the same shape (GH.tailor has
// the fields, their schema and how each is asked for, and checks what comes back before anything is
// shown). more: what's left over, when the rules read the rest.
async function tailor(S, day, text, more) {
  AI().needConsent(S);
  const p = S.profile, T = GH.tailor;
  try {
    const { data } = await structured(S, day, 'tailor', {
      system: AI().systemBlocks(S, day, 'tailor'),
      messages: [{ role: 'user', content: [
        'Turn this request about their workout plan into changes. Only what they asked for; leave the rest empty or null.',
        `Now: ${p.minutes} minutes a workout, ${p.days} workouts a week.`,
        ...T.asks(),
        T.NOTE,
        '', `Their request: ${String(text || '').slice(0, 400)}`,
        ...(more ? [`The app already read most of it. Only these words are left to read: ${String(more).slice(0, 200)}`] : []),
      ].join('\n') }],
      format: { type: 'json_schema', schema: T.schema() },
    });
    return data;
  } catch (err) {
    throw explain(err);
  }
}

/* ------------------------------------------------------------------ the plan features */
// Structured output for a feature that writes its own request and schema: Build me a plan
// (src/customplan.js) and Check my plan (src/planreview.js). o.feature: 'build' or 'review'. The
// caller checks what comes back before anything is shown.
async function json(S, day, prompt, schema, opts) {
  AI().needConsent(S);
  const feature = (opts && opts.feature) || 'build';
  try {
    return (await structured(S, day, feature, { system: AI().systemBlocks(S, day, feature), messages: [{ role: 'user', content: String(prompt || '') }], format: { type: 'json_schema', schema } })).data;
  } catch (err) {
    throw explain(err);
  }
}

GH.claude = { report, ask, suggest, tailor, json, stop, explain, send, SUGGEST_SCHEMA };
