// No health condition reaches Claude. 1.16's weeks are built for a person with each condition the app
// knows (and staying off the floor, a gentle start, a flare day), everything Claude can be asked is
// asked against a stand-in API, and the full text of each request is read for the condition, its other
// names and what it puts in a plan that would give it away. The same person with none of it is the
// measure: a line both get says nothing about either.
import { build } from 'esbuild';
import { join } from 'node:path';
import { load, root, check, section, done } from './lib.mjs';

const ls = new Map();
globalThis.localStorage = { getItem: (k) => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => ls.set(k, String(v)), removeItem: (k) => ls.delete(k) };
const GH = load('src/data/moves.js', 'src/data/moves-access.js', 'src/data/science.js', 'src/engine/pose.js', 'src/brain.js', 'src/access.js', 'src/kindswhy.js', 'src/insights.js', 'src/body.js', 'src/health.js', 'src/food.js', 'src/planweek.js', 'src/tailor.js', 'src/store.js', 'src/coach.js', 'src/chats.js', 'src/spend.js', 'src/person.js', 'src/ai.js', 'src/customplan.js', 'src/planbuild.js', 'src/planreview.js', 'src/devicecoach.js');
const bundle = await build({ entryPoints: [join(root, 'src/claude.js')], bundle: true, write: false, format: 'iife', platform: 'browser', target: ['es2022'], logLevel: 'silent' });
GH.lazy = async (name) => { if (name !== 'claude') return null; if (!GH.claude) new Function(bundle.outputFiles[0].text)(); return GH.claude; };
const B = GH.brain, AI = GH.ai, A = GH.access, P = GH.person, C = GH.coach, R = GH.planReview, CP = GH.customPlan;
AI.setKey('fake-TESTKEY-0123456789abcdefghijklmnop');

/* ------------------------------------------------------------------ the stand-in API */
const sse = (events) => events.map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`).join('');
const stream = (text) => sse([
  ['message_start', { type: 'message_start', message: { id: 'm', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 1 } } }],
  ['content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }],
  ['content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } }],
  ['content_block_stop', { type: 'content_block_stop', index: 0 }],
  ['message_delta', { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 5 } }],
  ['message_stop', { type: 'message_stop' }],
]);
// (TOOL: Claude offers something instead of only answering: [the tool's name, its input].)
let TOOL = null;
const offer = ([name, input]) => stream('Here is one.').replace('event: message_delta', `${sse([['content_block_start', { type: 'content_block_start', index: 1, content_block: { type: 'tool_use', id: 't1', name, input: {} } }], ['content_block_delta', { type: 'content_block_delta', index: 1, delta: { type: 'input_json_delta', partial_json: JSON.stringify(input) } }], ['content_block_stop', { type: 'content_block_stop', index: 1 }]])}event: message_delta`).replace('"end_turn"', '"tool_use"');
const sent = [];
let ANSWER = 'Your training is steady this week, so keep going as you are.', PLAN = '{}';
globalThis.fetch = async (url, init) => {
  const body = JSON.parse(init.body);
  sent.push(body);
  const f = body.output_config && body.output_config.format;
  if (TOOL && !f) return new Response(offer(TOOL), { status: 200, headers: { 'content-type': 'text/event-stream' } });
  return new Response(stream(f ? (f.schema.properties.days && f.schema.properties.because ? (typeof PLAN === 'function' ? PLAN(body) : PLAN) : '{}') : ANSWER), { status: 200, headers: { 'content-type': 'text/event-stream' } });
};

/* ------------------------------------------------------------------ the people */
const D0 = B.dayFromStr('2026-11-23'); // a Monday
const KIT = { db: [10, 20], band: true, door: true, chair: true, wall: true, towel: true };
// Three weeks trained as planned, with what each part of the app might say about them on top: a
// session from the watch named for a wheelchair, a level up on every ladder their plan uses, a flare.
function person(over, o = {}) {
  const S = B.newState(Object.assign({ goals: ['fat', 'legs'], experience: '1to3', recentActivity: 'some', days: 4, minutes: 30, age: 42, sex: 'female', heightCm: 165, weightKg: 72, units: 'lb', equipment: KIT, likes: ['walks', 'circuits'], breath: 'bursts', blocker: 'time', sure: 'fairly' }, over), null, D0 - 21);
  CP.ensure(S);
  const fams = new Set();
  for (let d = D0 - 21; d < D0; d++) {
    S.health.days[d] = { steps: 6000, sleepMin: 420, rhr: 60, hrv: 50 };
    const t = B.todayPlan(S, d);
    if (t.type === 'workout') {
      B.startWorkout(S, d, { now: d * B.DAY_MS });
      for (let g = 0; S.active && S.active.idx < S.active.steps.length && g < 800; g++) { const st = S.active.steps[S.active.idx]; B.completeStep(S, st.kind === 'test' ? { value: 12 } : {}); if (st.askRir) B.setRir(S, st.item, '12'); }
      B.finishWorkout(S, { rating: 'right', now: d * B.DAY_MS + 1800000 });
    } else if (t.type === 'light') { B.logLight(S, d, 'walk', true); B.logLight(S, d, 'mobility', true); }
  }
  const last = S.log.filter((l) => l.type === 'workout');
  for (const l of last) for (const it of l.items || []) if (GH.moves.LADDERS[it.fam]) fams.add(it.fam);
  if (o.extras) {
    // (The ladders only this body's plan has, so the lines that name them come up.)
    last[last.length - 1].celebrate = [...fams].filter((f) => GH.moves.LADDERS[f].alt).concat('squat').map((f) => ({ kind: 'level', fam: f, text: `${GH.moves.LADDERS[f].name}: level 2 of 4` }));
    for (const l of last) for (const it of l.items || []) if ((GH.moves.LADDERS[it.fam] || {}).alt) it.swapped = true;
    S.health.days[D0] = { steps: 1000, sleepMin: 420, rhr: 60, hrv: 50, exercise: [{ typeName: 'Wheelchair', minutes: 55 }] };
    S.events.push({ type: 'tailor', day: D0 - 2, lines: ['A gentler plan', 'Leaves out Seated band row', 'More legs'] });
    S.events.push({ type: 'review', day: D0 - 1, lines: ['Seated rows for your back pain', 'Rest 1 minute between sets'], declined: ['Less balance practice'], before: {} });
    S.feel[D0] = { flare: true, energy: 'low', sore: 'very' };
  }
  Object.assign(S.ai, { consentAt: 1, consentV: AI.CONSENT, mode: 'api', enabled: true });
  return S;
}
// Every kind of request there is, each as the text that's sent.
async function requests(S) {
  const out = {};
  const grab = async (name, f) => { const n = sent.length; try { await f(); } catch (e) { /* the request is what matters */ } out[name] = sent.slice(n).map((b) => JSON.stringify(b, null, 1).replace(/\\n/g, '\n')).join('\n'); };
  await grab('a question', () => AI.ask(S, D0, 'How am I doing?'));
  // (An answer that doesn't hold up, so the app's own stands in: it names the conditions.)
  const was = ANSWER;
  ANSWER = 'You did 98765 reps.';
  await grab('a question about planning around a body', () => AI.ask(S, D0, 'Is my plan right for my age?'));
  ANSWER = was;
  await grab('a follow-up', () => AI.ask(S, D0, 'And my steps?'));
  // (Something it offers that this body's plan turns down, in words that say why, then the next question.)
  TOOL = ['offer_swap', { from: (GH.planWeek(S, D0).next.days.concat(GH.planWeek(S, D0).days).find((x) => x.session && x.session.items.length) || { session: { items: [{ name: 'squat' }] } }).session.items[0].name, to: 'Jump squat' }];
  await AI.ask(S, D0, 'Swap one for jumps').catch(() => null);
  TOOL = null;
  await grab('the question after an offer', () => AI.ask(S, D0, 'And my sleep?'));
  await grab('the weekly report', () => AI.report(S, D0));
  await grab('suggestions', () => AI.suggest(S, D0));
  await grab('Tailor my plan', () => AI.tailor(S, D0, 'bigger arms'));
  await grab('Check my plan', () => R.ask(S, D0, { engine: 'claude' }));
  // (The sheet's picks as it opens: what the profile rules out is picked already.)
  const pick = CP.choices(S, D0), w = CP.wishes(S, '', { most: pick.most.value, feel: pick.feel.value, skip: pick.skip.value });
  const draft = CP.build(S, D0, w);
  await grab('Build me a plan', () => CP.refine(S, D0, w, draft));
  await grab('Improve', () => CP.improve(S, D0, Object.assign({}, draft, { name: 'My back pain plan', days: draft.days.map((d, i) => Object.assign({}, d, i ? {} : { title: 'Seated day' })) }), ''));
  out['the Claude app'] = C.claudePrompt(S, D0, 'How am I doing?');
  return out;
}

/* ------------------------------------------------------------------ what gives it away */
// Every condition's names, its medicines and tests, and what only it puts in a plan.
const ANY = /arthrit|rheumat|osteo|fractur|broken bone|bone densit|for (your )?bones|impact for|heel drops?|\bstamps\b|back pain|low back|blood pressure|hypertens|diabet|insulin|blood sugar|glucose|retinopath|eye disease|wheelchair|\bseated\b|sitting down|can't stand|heart (condition|disease|problem)|cardiac|(hand|wrist) pain|firm grip|balance (practice|work|session|problem|hold|first)|\bfalls\b|heel-to-toe|one-leg stand|half-kneel|down to (the floor|both knees)|flare|range of motion|gentl|health condition|you plan around|planned around|plan is adapted|on the floor|floor work|staying off|supported|counter or a sturdy chair|come after your main meal|no more than 2 days pass|harder than a brisk pace|helps keep low|4 weeks of sessions|\b(ra|bp|oa)\b|_seat|bal_|imp_|get_half/i;
const OWN = {
  ra: /joint (condition|disease)|inflam|autoimmune/i, oa: /cartilage|wear and tear|joint (condition|disease)/i, osteo: /spine|posture|brittle/i, back: /spine|lumbar|sciatic|3 walks a week/i, bp: /breathe out|hold(ing)? your breath|head-down|2-3 reps left/i,
  diabetes: /main meal|blood|feet|eyes/i, balance: /support|counter|wobbl/i, seated: /\bsit\b|sitting|mobility aid|can't walk/i, hands: /grip|wrist|no weight on/i, heart: /cardio?vascular|all-out|heart rate (limit|cap)|2-3 reps left/i,
};
// (The lines someone with none of it gets too, the fixed rules among them, say nothing about this
// person.)
const plainLines = (t) => new Set(t.split('\n').map((l) => l.trim()));
function gives(text, base, re) {
  const same = plainLines(base);
  return text.split('\n').map((l) => l.trim()).filter((l) => l && !same.has(l)).map((l) => re.exec(l) && `"${re.exec(l)[0]}" in: ${l.slice(Math.max(0, re.exec(l).index - 70), re.exec(l).index + 70)}`).filter(Boolean);
}

section('No health condition reaches Claude');
{
  const PEOPLE = A.CONDITIONS.map((c) => [c.name, c.id, { conditions: [c.id] }]).concat([
    ['Osteoporosis with no broken bones', 'osteo', { conditions: ['osteo'], fractures: 'no' }], ['Osteoarthritis in every joint', 'oa', { conditions: ['oa'], oaJoints: A.OA_JOINTS.map(([j]) => j) }],
    ['Type 2 diabetes with no eye disease', 'diabetes', { conditions: ['diabetes'], retinopathy: 'no' }], ['Type 2 diabetes with eye disease', 'diabetes', { conditions: ['diabetes'], retinopathy: 'yes' }],
    ['Nothing on the floor', null, { floorOk: false }], ['A gentle start', null, { gentle: true }], ['Several at once, and 78', 'heart', { conditions: ['heart', 'osteo', 'balance', 'hands'], floorOk: false, age: 78 }],
  ]);
  check('every condition the app knows is here', A.CONDITIONS.length === 10 && A.CONDITIONS.every((c) => OWN[c.id] && PEOPLE.some((x) => x[1] === c.id)));
  const plainAt = {};
  for (const [name, id, over] of PEOPLE) {
    const age = over.age || 42;
    plainAt[age] = plainAt[age] || await requests(person({ age }, { extras: false }));
    const S = person(over, { extras: true });
    check(`${name}: the week is 1.16's, and the plan does work around it`, GH.kinds.on(S, D0) && (!id || R.context(S, D0, 'device').explain.reasons.some((r) => /^Planned around/.test(r))));
    const out = await requests(S);
    const bad = [];
    if (!/THIS WEEK\n- Today: /.test(out['a question'])) bad.push('their week wasn\'t in it');
    for (const [what, text] of Object.entries(out)) {
      if (!text) { bad.push(`${what}: nothing was sent`); continue; }
      // (What they typed: the question, which goes as it is.)
      const t = text.replace('Is my plan right for my age?', '');
      for (const re of [ANY].concat(id ? [OWN[id]] : [])) for (const g of gives(t, plainAt[age][what], re)) bad.push(`${what}: ${g}`);
    }
    check(`${name}: nothing in ${Object.keys(out).length} kinds of request says so`, Object.keys(out).length === 11 && !bad.length, [...new Set(bad)].slice(0, 8));
  }
  // The same with the lists allowed before this one (each sends less, and differently).
  for (const v of [1, 2, 3]) {
    const old = (S) => { S.ai.consentV = v; return S; };
    const base = await requests(old(person({}))), out = await requests(old(person({ conditions: ['osteo', 'seated', 'bp', 'diabetes'] }, { extras: true })));
    const bad = Object.entries(out).flatMap(([what, t]) => (t ? [ANY, OWN.osteo, OWN.seated, OWN.bp, OWN.diabetes].flatMap((re) => gives(t.replace('Is my plan right for my age?', ''), base[what], re)).map((g) => `${what}: ${g}`) : [`${what}: nothing was sent`]));
    check(`nor under the OK as it was in ${['1.14', '1.15', '1.16'][v - 1]}`, !bad.length, bad.slice(0, 8));
  }
}

section('The ways one could get out');
{
  const S = person({ conditions: ['back', 'diabetes', 'balance'], retinopathy: 'no' }, { extras: true });
  const facts = R.context(S, D0, 'claude').explain.facts;
  const read = facts.filter((f) => f.fields.includes('conditions') || f.fields.includes('age'));
  check('a line of the plan\'s reasons read from a condition or an age is for the phone only, the on-device coach included', read.length >= 3 && read.every((f) => !P.engineFactOk(S, D0, f, { to: 'claude', wide: true }) && P.engineFactOk(S, D0, f, { to: 'device' })), facts.map((f) => [f.id, f.fields]));
  check('the walks that keep back pain away, and the balance practice, are among them', ['kinds-back', 'kinds-balance', 'kinds-diabetes'].every((k) => read.some((f) => f.id === k)) && !R.claudeAsk(S, R.context(S, D0, 'claude')).includes('3 walks a week') && R.deviceMessages(S, D0, R.context(S, D0, 'device'))[0].content.includes('3 walks a week'));
  // The chat: what was said to, and by, the coach on the phone stays there.
  S.ai.chatId = null;
  GH.chats.add(S, GH.chats.target(S), [{ role: 'user', text: 'Are squats ok with my knee arthritis?', engine: 'device' }, { role: 'assistant', text: 'Your plan is adapted for osteoarthritis.', engine: 'device' }]);
  GH.chats.add(S, S.ai.chatId, [{ role: 'user', text: 'Is this plan right for my age?', engine: 'api', day: D0 }, { role: 'assistant', text: C.ask(S, D0, 'is this right for my back pain').text, engine: 'api', day: D0, note: 'Claude\'s answer didn\'t match your numbers, so this is the app\'s own.' }]);
  GH.chats.add(S, S.ai.chatId, [{ role: 'user', text: 'How is my sleep?', engine: 'api', day: D0 }, { role: 'assistant', text: 'Steady this week.', engine: 'api', day: D0 }]);
  let n = sent.length;
  await AI.ask(S, D0, 'And my steps?');
  const msgs = JSON.stringify(sent[n].messages);
  check('switching from the on-device coach to Claude in one chat takes none of it along', /How is my sleep/.test(msgs) && !/arthritis|adapted/.test(msgs), msgs);
  check('nor an answer the app\'s own stood in for, which names what the plan works around', !/Planned around|low back pain|right for my age/.test(msgs), msgs);
  ANSWER = 'You did 98765 reps.';
  const r = await AI.ask(S, D0, 'Is my plan right for my age?');
  ANSWER = 'Steady.';
  n = sent.length;
  await AI.ask(S, D0, 'And my sleep?');
  check('(a new one is marked as the app\'s own as it\'s kept)', r.replaced && /low back pain/.test(r.text) && GH.chats.current(S).msgs.some((m) => m.own) && !/low back pain/.test(JSON.stringify(sent[n].messages)));
  check('a session the watch calls "Wheelchair", or a level up on a seated ladder, stays out of the summary', P.tells('55 min of Wheelchair logged: easier on legs, no finisher.') && P.tells('Impact for bones: level 2 of 3') && P.tells('Seated band row: level 3 of 6') && !P.tells('Squats and lunges: level 2 of 13') && !P.tells('You slept 7 h a night.'));
  check('one sentence, the same for everybody, says the plan may rest on settings Claude isn\'t told', (AI.SYSTEM.match(/health settings it doesn't share with you/g) || []).length === 1 && /leave how hard, how heavy and how often to train to its plan/.test(AI.SYSTEM) && AI.systemBlocks(person({}), D0, 'build')[0].text === AI.systemBlocks(S, D0, 'build')[0].text);
  check('and the Claude app is told the same', /health settings it never shares/.test(C.claudePrompt(S, D0, 'x')) && /health settings it never shares/.test(C.claudePrompt(person({}), D0, 'x')));
}

section('Build me a plan still works for a body the plan works around');
for (const [name, over] of [['a seated plan', { conditions: ['seated'] }], ['balance and bones', { conditions: ['balance', 'osteo'], fractures: 'no' }], ['hands', { conditions: ['hands'] }], ['none', {}]]) {
  const S = person(over);
  const w = CP.wishes(S, ''), draft = CP.build(S, D0, w), ids = CP.allowedMoves(S, D0, w, draft);
  const V = CP.claudeView(draft, ids);
  // Claude gives the draft it was sent straight back: what's accepted is that draft, practice and all.
  PLAN = JSON.stringify({ because: [], name: 'Your plan', note: 'It fits your week.', days: V.draft.days.map((d) => ({ title: d.title, why: 'Work.', items: d.items.map((it) => ({ move: it.move, sets: it.sets, reps: it.secs != null ? it.secs : it.reps })) })) });
  const r = await CP.refine(S, D0, w, draft);
  const moves = (p) => p.days.map((d) => d.items.map((it) => `${it.move} ${it.sets}x${it.secs != null ? it.secs : it.reps}`).sort().join(', ')).join(' | ');
  check(`${name}: the answer comes back as their own moves, with the practice their body needs in it`, r.by === 'claude' && moves(r.plan) === moves(draft), [r.by, moves(r.plan), moves(draft)]);
  if (over.conditions) check('though what was sent had none of it', V.ids.length < ids.length || V.ids.some((id) => /^move_\d+$/.test(id)), V.ids.slice(0, 5));
}

done();
