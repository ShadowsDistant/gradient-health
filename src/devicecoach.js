/* The on-device coach: a small open model running on the phone (GH.llm, loaded on demand) answers
 * questions about the person's own numbers, and nothing leaves the phone.
 *
 * Small models reason badly from raw numbers, so they don't have to: the app works out the answer's
 * substance itself and hands it over as FACTS with each question (what the built-in coach concludes
 * for that topic, the How it works rule behind it, today's changes), and the model's job is to put
 * it in plain words. The rules and a compact brief of their data (no name, no dates) come first and
 * are the same every turn, so they stay in the model's cache. What sounds like an emergency, self-harm
 * or an eating disorder gets the app's own answer (src/safety.js) instead of the model's.
 *
 * A change someone asks for ("move tomorrow's to Saturday") is the built-in coach's to offer, as a card;
 * one its rules didn't read, the model reads under a grammar, and it's checked the same way
 * (src/coachacts.js). The model never changes anything.
 *
 * It also runs the plan review on the phone (structured(): an answer held to a grammar, with how far
 * along it is), and its answers go through the coach's number check (GH.coach.keepToGiven).
 */
(function (G) {
  'use strict';
  const GH = G.GH || (G.GH = {});
  const B = () => GH.brain;
  const H = () => GH.health;

  // Written for small models: short, concrete, one idea a line.
  const RULES = [
    'You are the coach in Gradient Health, a workout and health app on this person\'s phone.',
    'Answer in one sentence first, with the key number in **bold**. Then at most 3 short points, each a line starting with "- ". End with one short next step if there is one. Under 80 words, plain words. Say "you". No headings or emoji.',
    'FACTS were worked out by the app for this question. Build the answer on them and copy their numbers exactly as written. Don\'t calculate anything yourself.',
    'If FACTS say none, answer from THEIR DATA below, or say you can\'t tell from their data and what they could track. Never make up a number.',
    'Say yes or no plainly when the question asks, and make sure it matches the numbers.',
    'You are not a doctor and never diagnose. Chest pain, fainting, a resting heart rate over 100, unplanned fast weight loss or pain that won\'t go away: tell them to see a doctor.',
    'If they want to die or hurt themselves, or show signs of an eating disorder, don\'t coach and give no numbers: say kindly to call their local emergency number, 988 (US and Canada) or 116 123 (UK and Ireland), or see findahelpline.com.',
    'The app plans the workouts and targets. Explain them; don\'t write new programs, diets or meal plans, and never suggest medicine, supplements, a target weight or cutting out a food.',
  ].join('\n');

  const r0 = (x) => String(Math.round(x));
  const r1 = (x) => (Math.round(x * 10) / 10).toFixed(1);
  const GOAL = { abs: 'visible abs', arms: 'bigger arms', chest: 'bigger chest', legs: 'legs and glutes', back: 'back and posture', fat: 'lose fat', strength: 'strength', endurance: 'endurance', mobility: 'mobility', consistency: 'consistency' };

  // What makes their plan theirs, in the short form (src/person.js): their build, what their weights
  // mean for them, how they eat, what they do and what they've chosen.
  const WHO = ['build', 'focus', 'load', 'eats', 'does', 'stuck', 'likes'];
  // That part, in before the brief is written (it loads on demand).
  async function who() { if ((!GH.person || !GH.coachWeek) && GH.lazy) await GH.lazy('person').catch(() => null); }
  // The numbers the model sees, one short line each.
  function brief(S, day) {
    const b = B(), h = H(), p = S.profile;
    const lb = p.units !== 'kg';
    const w = (kg) => (lb ? `${r1(kg * b.LB_PER_KG)} lb` : `${r1(kg)} kg`);
    const workouts = p.workouts !== false;
    const L = [];
    // (No losing weight for someone under 18 or lean for their height, whatever they picked.)
    const noLoss = h.noLoss(S, day);
    const goals = (p.goals || []).map((g) => (g === 'fat' && noLoss ? 'getting fitter' : GOAL[g] || g)).join(', ');
    L.push(`Goals: ${goals || 'not set'}.${p.age ? ` Age ${p.age}.` : ''}`);
    // What the plan works around (age band, health conditions). Only this on-device model sees it.
    const around = GH.access && GH.access.briefLine(p);
    if (around) L.push(`The plan is adapted for ${around}. Never give medical advice; suggest a doctor for anything medical.`);
    if (GH.person) {
      for (const f of GH.person.facts(S, day, { to: 'device', ids: WHO, short: true })) L.push(`${f.label}: ${f.value}.`);
      const guard = GH.person.guard(S, day, { to: 'device' });
      if (guard) L.push(guard);
    }
    if (workouts) {
      const where = p.where === 'gym' ? 'at a gym' : p.where === 'both' ? 'at home and at a gym' : 'at home';
      L.push(`Plan: ${p.days} workouts a week, about ${p.minutes} min each, ${where}.`);
      const r = b.readiness(S, day);
      // Today, the rest of this week and the next (src/coachweek.js).
      for (const x of GH.coachWeek ? GH.coachWeek.lines(S, day, { to: 'device' }) : []) L.push(`${x}.`);
      if (r.minus || r.reasons.length) L.push(`Why today is lighter: ${r.reasons.map((x) => x.text).join(' ')}`);
    } else L.push('They use the app for health and food, not workouts.');
    const now = (k) => h.stats(S, k, day - 6, day);
    const usual = (k) => h.stats(S, k, day - 34, day - 7);
    const pair = (k, fmt, unit) => {
      const a = now(k), u = usual(k);
      if (!a.n) return null;
      return `${fmt(a.avg)}${unit} on average this week${u.n >= 7 ? ` (usually ${fmt(u.avg)}${unit})` : ''}`;
    };
    const sleep = pair('sleepMin', (m) => b.fmtMin(Math.round(m)), '');
    if (sleep) L.push(`Sleep: ${sleep}.`);
    const steps = pair('steps', r0, ' steps');
    if (steps) L.push(`Steps: ${steps}; daily goal ${b.stepsGoal(S, day).goal}.`);
    const rhr = pair('rhr', r0, ' bpm');
    if (rhr) L.push(`Resting heart rate: ${rhr}.`);
    const hrv = pair('hrv', r0, ' ms');
    if (hrv) L.push(`HRV: ${hrv}.`);
    const kcal = pair('activeKcal', r0, ' kcal');
    if (kcal) L.push(`Active calories: ${kcal}.`);
    const ws = b.weightStats(S, day);
    if (ws.avg7) L.push(`Weight: ${w(ws.avg7)} (7-day average)${ws.rate == null ? '' : Math.abs(ws.rate) < 0.002 ? ', steady on the week before' : `, ${ws.rate >= 0 ? 'up' : 'down'} ${r1(Math.abs(ws.rate * 100))}% on the week before`}. Goal: ${{ lose: 'lose weight', gain: 'gain weight' }[h.aimOf(S, day)] || 'keep it steady'}.`);
    if (workouts) {
      const cal = b.calendar(S, day);
      const { planned, done } = b.tally(S, day, day - 28, cal);
      if (planned) L.push(`Workouts: ${done} of ${planned} done in the last 4 weeks; streak ${cal.streak.current} days.`);
      const ratings = { easy: 0, right: 0, hard: 0 };
      for (const l of S.log) if (l.type === 'workout' && l.day > day - 28 && l.checkin && ratings[l.checkin.rating] != null) ratings[l.checkin.rating]++;
      if (ratings.easy + ratings.right + ratings.hard) L.push(`How workouts felt: ${ratings.easy} too easy, ${ratings.right} about right, ${ratings.hard} too hard.`);
      const lv = [];
      for (const fam of ['push', 'squat', 'row', 'curl', 'hinge', 'abs']) {
        const x = b.ladderLevel(S, fam, day);
        if (x) lv.push(`${x.name} ${x.reps}${GH.moves && GH.moves.MOVES[x.rung] && GH.moves.MOVES[x.rung].timed ? ' s' : ' reps'} (level ${x.level} of ${x.of})`);
        if (lv.length >= 4) break;
      }
      if (lv.length) L.push(`Current exercises: ${lv.join('; ')}.`);
      const changes = GH.coach && GH.coach.timeline ? GH.coach.timeline(S, day, 7).slice(0, 3).map((x) => x.text) : [];
      if (changes.length) L.push(`Recent changes by the app: ${changes.map((x) => x.replace(/\.$/, '')).join('; ')}.`);
    }
    const pg = b.proteinGoal(S, day);
    const F = GH.food;
    if (F && F.full(S)) {
      const t = F.targets(S, day);
      const eaten = [];
      for (let d = day - 7; d < day; d++) { const x = F.totals(S, d); if (x.n) eaten.push(x); }
      if (t && !(noLoss && t.delta < 0)) L.push(`Food: calorie target ${t.kcal} a day (protein ${t.protein} g, carbs ${t.carbs} g, fat ${t.fat} g).${eaten.length ? ` Ate ${r0(eaten.reduce((a, x) => a + x.kcal, 0) / eaten.length)} kcal and ${r0(eaten.reduce((a, x) => a + x.p, 0) / eaten.length)} g protein a day on ${eaten.length} logged days last week.` : ' Nothing logged last week.'}`);
      const today = F.totals(S, day);
      if (today.n) L.push(`Eaten today so far: ${today.kcal} kcal, ${Math.round(today.p)} g protein.`);
    } else if (pg && p.protein && p.protein.track !== false) {
      let hit = 0, logged = 0;
      for (let d = day - 7; d < day; d++) { const g = b.proteinToday(S, d); if (g) { logged++; if (g >= pg * 0.95) hit++; } }
      L.push(`Protein: goal ${pg} g a day${logged ? `; hit on ${hit} of ${logged} logged days last week` : ''}.`);
    }
    return L.join('\n');
  }

  // The How it works rule behind each of the built-in coach's topics.
  const RULE_FOR = { today: 'sleep', sleep: 'sleep', steps: 'steps', weight: 'weightloss', protein: 'protein', strength: 'overload', streak: 'habits', heart: 'hrv', sides: 'sides', deload: 'deload', abs: 'abs' };
  // The first n sentences ("7.5%" and "e.g. 12" don't end one: only a stop followed by a space does).
  const firstSentences = (t, n) => String(t || '').trim().split(/(?<=[.!?])\s+/).slice(0, n).join(' ');
  // What the app itself can say about this question, one line each: the built-in coach's answer for
  // its topic, the rule behind it, and (for today) what the plan changed and why.
  function facts(S, day, question, prev) {
    const C = GH.coach;
    const L = [];
    const topic = C && C.ask ? C.ask(S, day, question, { prev }).topic : null;
    if (!topic || (GH.safety && GH.safety.answer(topic))) return L;
    try {
      const a = C.ask(S, day, question, { prev });
      if (a && a.topic && a.text) L.push(`What the app worked out: ${a.text}`);
    } catch (e) { /* no answer for this one */ }
    // (The rules on losing weight and on abs talk about losing fat: not for someone under 18 or lean.)
    const rule = GH.science && RULE_FOR[topic] && !(['weight', 'abs'].includes(topic) && H().noLoss(S, day)) ? GH.science.RULES.find((r) => r.id === RULE_FOR[topic]) : null;
    if (rule) L.push(`How the app decides (${rule.title}): ${firstSentences(rule.does, 2)} ${firstSentences(rule.why, 1)}`.trim());
    if (topic === 'today' && C.decisions && S.profile.workouts !== false) {
      try {
        // The workout in progress, else today's (as the Coach page shows it). A light day has its
        // own line; a finished or rest day has nothing to explain.
        const b = B();
        const plan = b.todayPlan(S, day);
        const session = S.active && S.active.day === day ? S.active.session : plan.type === 'workout' ? b.buildSession(S, day, plan.tpl, {}) : null;
        if (session || plan.type === 'light') {
          const list = C.decisions(S, day, session).slice(0, 4).map((d) => `${d.text}${d.why ? ` (${d.why.replace(/\.$/, '')})` : ''}`);
          if (list.length) L.push(`Today's changes: ${list.join('; ')}.`);
        }
      } catch (e) { /* the plan isn't there to explain */ }
    }
    return L;
  }
  function turn(S, day, question, prev) {
    const f = facts(S, day, question, prev);
    return `${f.length ? `FACTS\n${f.map((x) => `- ${x}`).join('\n')}` : 'FACTS\n- None for this question.'}\n\nQUESTION\n${question}`;
  }
  // The rules and a brief of their data: the same for every question (until the data changes), so
  // the engines keep it cached and only read each new question.
  const system = (S, day) => `${RULES}\n\nTHEIR DATA\n${brief(S, day)}`;
  // The conversation for the model: rules and data first, then the last exchanges of this chat
  // (src/chats.js; keep: how many messages, 2 by default), then the question with its facts.
  function messages(S, day, question, keep, chat) {
    const n = keep == null ? 2 : keep;
    const cid = chat !== undefined ? chat : S.ai.chatId;
    const past = n > 0 && GH.chats ? GH.chats.turns(S, cid).flat().slice(-n) : [];
    // (What was said last, so a follow-up's facts are about the same thing.)
    const prev = GH.coachAsk ? GH.coachAsk.lastOf(S, cid) : null;
    return [{ role: 'system', content: system(S, day) }]
      .concat(past.map((m) => ({ role: m.role === 'user' ? 'user' : 'assistant', content: m.role === 'user' ? m.text : GH.coach.noEmbeds(m.text) })))
      .concat([{ role: 'user', content: turn(S, day, question, prev) }]);
  }
  // How many earlier messages go with a question: the last two exchanges, fewer when they wouldn't
  // fit the model's memory (ctx, in tokens; counted as the engine does, 3 characters a token).
  function fits(S, day, question, chat, ctx) {
    for (let keep = 4; keep > 0; keep -= 2) {
      const msgs = messages(S, day, question, keep, chat);
      if (!ctx || Math.ceil(msgs.reduce((a, m) => a + m.content.length, 0) / 3) + msgs.length * 6 + 64 + MAX_TOKENS <= ctx) return keep;
    }
    return 0;
  }
  const MAX_TOKENS = 320;

  function err(message, code) { const e = new Error(message); e.code = code; return e; }
  // The exchange is kept in its conversation (chat: its id; a new one when it has none yet) for the
  // next turn and the chat, with the facts the answer was given (the chat's "What it used") and the
  // embeds drawn under it.
  function record(S, chat, q, text, safety, model, facts, note, embeds, more) {
    if (!GH.chats) return;
    const answer = Object.assign({ role: 'assistant', text, engine: 'device', safety: !!safety }, model ? { model } : {}, facts && facts.length ? { facts } : {}, note ? { note } : {}, embeds && embeds.length ? { embeds } : {}, more);
    GH.chats.add(S, chat, [{ role: 'user', text: q, engine: 'device', safety: !!safety }, answer]);
  }
  // A yes-or-no question the numbers settle starts with the app's own yes or no (GH.coach.verdict),
  // and one built on something that isn't so with the app's correction (GH.coach.correction), both
  // written into the prompt so the model carries on from them: it explains the answer instead of
  // guessing it.
  function lead(S, day, question) {
    const C = GH.coach;
    const v = C && C.verdict ? C.verdict(S, day, question) : null;
    if (v) return `${v},`;
    return (C && C.correction && C.correction(S, day, question)) || '';
  }
  // Every number in an answer should be one the model was given: the check (keepToGiven) and the
  // answer as shown (finish: less any sentence with a number it wasn't given, or the app's own answer
  // with a note when too little is left) live in GH.coach (src/coach.js), shared with Claude's
  // answers and the plan review. { text, cut } and { text, note, cut, replaced }.
  // (start: what the answer was started with, which isn't the model's own words.)
  const keepToGiven = (text, given) => GH.coach.keepToGiven(text, given);
  const finish = (S, day, question, raw, given, start, prev) => GH.coach.grounded(S, day, question, raw, given, start, 'The model', prev);

  // The model to use: the one picked in Settings if it's on the phone, else any that is.
  // Without a pick, a current model (the bigger the better) comes before an older one, and one that
  // ran this phone out of memory comes last.
  function pick(S, have) {
    const ids = (have || []).map((x) => x.id);
    if (S.ai.deviceModel && ids.includes(S.ai.deviceModel)) return S.ai.deviceModel;
    const models = (GH.llm && GH.llm.MODELS) || [];
    const big = S.ai.tooBig || {};
    const rank = (id) => { const i = models.findIndex((m) => m.id === id); const m = models[i]; return (big[id] ? 100 : 0) + (!m ? 99 : m.legacy ? 50 + i : 10 - (m.quality || 0)); };
    return ids.slice().sort((a, b) => rank(a) - rank(b))[0] || null;
  }
  // How much the model that would answer can hold (its context, in tokens), or null when there's none
  // on the phone. The plan review sends a shorter plan to a model with a short memory.
  async function room(S) {
    try {
      const llm = await GH.lazy('llm');
      const id = pick(S, await llm.installed());
      const m = id ? (llm.MODELS || []).find((x) => x.id === id) : null;
      return m && m.ctx ? m.ctx : null;
    } catch (e) { return null; }
  }

  // o: { onToken(piece, textSoFar), onStatus(state, fraction), signal }. The states, in order:
  // 'loading' (the model starting, with a fraction), 'thinking' (waiting its turn), 'reading' (the
  // model reading the question, with a fraction) and 'writing' (the first words are in).
  // Resolves { text, aborted, safety, stats }.
  async function ask(S, day, question, o) {
    const opt = o || {};
    const status = (st, f) => { if (opt.onStatus) { try { opt.onStatus(st, f); } catch (e) { /* a UI bug mustn't stop the answer */ } } };
    const q = String(question || '').trim().slice(0, 600);
    if (!q) throw err('Type a question first.', 'empty');
    // The conversation it goes in (o.chat), else the open one, else a new one that's now open.
    const chat = GH.chats ? GH.chats.target(S, opt.chat) : null;
    // An emergency, self-harm or signs of an eating disorder: the app's own words, and no model.
    const urgent = await GH.coach.urgent(question).catch(() => { throw err('The coach couldn\'t start. Try again.', 'unavailable'); });
    if (urgent) {
      record(S, chat, q, urgent, true);
      return { text: urgent, safety: true, aborted: false };
    }
    // The built-in coach: what the facts come from, and any change that's asked for.
    if (!GH.coachAsk && GH.lazy) await GH.lazy('coachQa').catch(() => null);
    const QA = GH.coachAsk, A = GH.coachActs;
    if (QA) await QA.ready();
    const prev = QA ? QA.lastOf(S, chat) : null;
    const want = QA ? QA.request(S, day, q, chat) : { own: null, unread: false };
    if (want.own) { const m = await QA.answer(S, day, q, { chat }); return { text: m.text, acts: m.acts || [], aborted: false, own: true, chat }; }
    const llm = await GH.lazy('llm');
    // How it works (a part of its own, src/ui/lazy.js) has the rule each answer's facts quote.
    await GH.lazy('science').catch(() => null);
    await who();
    const av = llm.available();
    if (!av.ok) throw err(av.reason, 'unavailable');
    const id = pick(S, await llm.installed());
    if (!id) throw err('Download the on-device model first.', 'not-installed');
    const loading = (p) => { if (p && p.total) status('loading', p.loaded / p.total); };
    const cur = llm.loaded();
    if (!cur || cur.id !== id) {
      status('loading', 0);
      await llm.load(id, { onProgress: loading });
    }
    if (opt.signal && opt.signal.aborted) return { text: '', aborted: true };
    status('thinking');
    // Put as a request, and the rules didn't read it: the model reads it into an action, held to its
    // grammar and to the words that were typed, then checked like any other.
    if (want.unread && A) {
      const r = await structured(S, A.messages(q), { grammar: A.GRAMMAR, maxTokens: 60, temperature: 0, signal: opt.signal }).catch(() => null);
      if (opt.signal && opt.signal.aborted) return { text: '', aborted: true };
      let x = null;
      try { x = r && !r.aborted ? A.ground(A.fromModel(JSON.parse(r.raw)), q) : null; } catch (e) { x = null; }
      const c = x ? A.check(S, day, x) : null;
      if (c) {
        const text = c.ok ? c.say : c.why, acts = c.ok ? [c] : [];
        record(S, chat, q, text, false, id, null, null, null, Object.assign(acts.length ? { acts } : {}, c.need ? { need: c.need } : {}));
        return { text, acts, aborted: false, model: id, chat };
      }
      status('thinking');
    }
    const f = facts(S, day, q, prev);
    const start = lead(S, day, q);
    let wrote = false;
    let given = '';
    // The last exchanges of this chat that fit the model's memory.
    const model = (llm.MODELS || []).find((x) => x.id === id);
    const keep = fits(S, day, q, chat, model && model.ctx);
    // A low temperature: the answer rewords facts, and small models slip on numbers when it's higher.
    const run = (n) => {
      const msgs = messages(S, day, q, n, chat);
      given = msgs.map((m) => m.content).join('\n');
      // (Only whole sentences that pass the checks are shown while it writes.)
      const show = GH.coach.steady(`${given}\n${start}`, H().noLoss(S, day));
      return llm.chat(msgs, {
        signal: opt.signal, maxTokens: MAX_TOKENS, temperature: 0.3, lead: start, onLoadProgress: loading,
        onPrompt: (done, total) => { if (!wrote) status('reading', total ? done / total : 0); },
        onToken: (piece, soFar) => {
          if (!wrote) { wrote = true; status('writing'); }
          if (opt.onToken) { const t = show(soFar); if (t) opt.onToken(piece, t); }
        },
      });
    };
    let raw;
    // Should the conversation still not fit the model's memory: answer this one on its own.
    try { raw = await run(keep); } catch (e) { if (e && e.code === 'too-long' && keep) raw = await run(0); else throw e; }
    // Stopped before it started (waiting behind the warm-up, say) leaves the last chat's stats.
    const st = llm.stats;
    const aborted = !!(opt.signal && opt.signal.aborted) || !!(st && st.aborted);
    // Stopped part way: what it wrote so far, as it is. A small model can copy [[…]] marks it
    // never needs (the app adds the embeds itself, src/ui/embeds.js, from what the question is
    // about): they go.
    const out = aborted ? { text: GH.coach.steady(`${given}\n${start}`, H().noLoss(S, day))(`${String(raw || '').trim()} `), note: null, cut: 0, replaced: false } : finish(S, day, q, raw, `${given}\n${start}`, start, prev);
    const text = GH.coach.noEmbeds(out.text);
    const was = QA ? QA.reply(S, day, q, { prev }) : null, topic = was ? was.topic : undefined;
    if (text && !aborted && !GH.embeds && GH.lazy) await GH.lazy('cards').catch(() => null);
    const embeds = text && !aborted && GH.embeds ? GH.embeds.forQuestion(S, day, q, topic) : [];
    if (text) record(S, chat, q, text, false, id, f, out.note, embeds, Object.assign(was ? { ctx: QA.ctxOf(was) } : {}, aborted ? { stopped: true } : {}));
    // How fast this model answers on this phone (for the model picker), smoothed over real answers.
    const tps = st && st.id === id && st.tokens >= 8 && text ? st.tokensPerSec : 0;
    if (tps > 0 && !aborted) {
      const sp = S.ai.speed || (S.ai.speed = {});
      sp[id] = sp[id] ? Math.round((sp[id] * 0.7 + tps * 0.3) * 10) / 10 : Math.round(tps * 10) / 10;
    }
    // (given: every word the model was sent, the chat's last exchanges too, which its numbers may come from.)
    return { text, aborted, stats: st, raw: String(raw || '').trim(), lead: start, given, note: out.note, cut: out.cut, replaced: out.replaced, embeds, chat };
  }
  // A grammar-held answer (the plan review, src/planreview.js): the model the chat would use, loaded
  // if it isn't, then one reply the grammar keeps to the shape the app reads. o: { grammar,
  // maxTokens, temperature, signal, onStatus(state, value) }: 'loading' (a fraction), 'reading' (the
  // prompt, a fraction) and 'writing' (the characters written so far). One answer runs at a time, so
  // it waits for a chat answer in progress. Resolves { raw, aborted, model, stats }.
  async function structured(S, msgs, o) {
    const opt = o || {};
    const status = (st, v) => { if (opt.onStatus) { try { opt.onStatus(st, v); } catch (e) { /* a UI bug mustn't stop the answer */ } } };
    const llm = await GH.lazy('llm');
    const av = llm.available();
    if (!av.ok) throw err(av.reason, 'unavailable');
    const id = pick(S, await llm.installed());
    if (!id) throw err('Download the on-device model first.', 'not-installed');
    const loading = (p) => { if (p && p.total) status('loading', p.loaded / p.total); };
    const cur = llm.loaded();
    if (!cur || cur.id !== id) {
      status('loading', 0);
      await llm.load(id, { onProgress: loading });
    }
    if (opt.signal && opt.signal.aborted) return { raw: '', aborted: true, model: id, stats: null };
    status('reading', 0);
    let wrote = false;
    const raw = await llm.chat(msgs, {
      grammar: opt.grammar, maxTokens: opt.maxTokens || 400, temperature: opt.temperature != null ? opt.temperature : 0.3, signal: opt.signal, onLoadProgress: loading,
      onPrompt: (done, total) => { if (!wrote) status('reading', total ? done / total : 0); },
      onToken: (piece, soFar) => { wrote = true; status('writing', String(soFar || '').length); },
    });
    const st = llm.stats;
    return { raw: String(raw || ''), aborted: !!(opt.signal && opt.signal.aborted) || !!(st && st.aborted), model: id, stats: st };
  }

  // Loads the model and has it read the rules and data ahead of the first question, so the first
  // answer starts sooner (a question asked meanwhile waits for it, then reads only its own turn).
  // Quietly does nothing if the model isn't there.
  async function prime(S, day) {
    try {
      const llm = await GH.lazy('llm');
      if (!llm.available().ok) return false;
      const id = pick(S, await llm.installed());
      if (!id) return false;
      await llm.load(id);
      await who();
      if (llm.prepare) await llm.prepare(system(S, day));
      return true;
    } catch (e) { return false; }
  }
  // A new chat: the next question starts a conversation of its own.
  function clear(S) { S.ai.chatId = null; }

  GH.deviceCoach = { RULES, brief, facts, system, messages, fits, lead, keepToGiven, finish, ask, structured, room, prime, pick, clear, who };
})(typeof window !== 'undefined' ? window : globalThis);
