// What the coach can do from the chat (src/coachacts.js): each action is checked, does what its card says,
// and is taken back whole; what can't be done says why; what a model proposes is held to the same
// checks; and nothing is done that wasn't confirmed. Then the count of workouts everyone shares
// (brain.tally), and the checks on a model's words: advice stays, made-up or unsafe lines go, and none is
// shown while it streams in (coach.steady).
import { load, check, section, done } from './lib.mjs';
import { people } from './coachfixture.mjs';

const ls = new Map();
globalThis.localStorage = { getItem: (k) => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => ls.set(k, String(v)), removeItem: (k) => ls.delete(k) };
const GH = load('src/data/moves.js', 'src/data/moves-access.js', 'src/data/science.js', 'src/data/howto.js', 'src/engine/pose.js', 'src/brain.js', 'src/access.js', 'src/kindswhy.js', 'src/insights.js', 'src/body.js', 'src/health.js', 'src/food.js', 'src/planweek.js', 'src/tailor.js', 'src/store.js', 'src/coach.js', 'src/chats.js', 'src/spend.js', 'src/person.js', 'src/ai.js', 'src/customplan.js', 'src/planbuild.js', 'src/planreview.js', 'src/devicecoach.js');
const B = GH.brain, A = GH.coachActs, C = GH.coach, Q = GH.coachAsk;
const PEOPLE = people(GH);
const fresh = (who) => { const p = PEOPLE[who]; return { S: JSON.parse(JSON.stringify(p.S)), day: p.day }; };
const plan = (S, day) => B.buildSession(S, day, B.todayPlan(S, day).tpl, {});
// The state without what a card's undo leaves on purpose (a note that a change was taken back).
const state = (S) => { const x = JSON.parse(JSON.stringify(S)); delete x.undone; delete x.planReviews; delete x.tailorLog; return x; };
const logged = (S, d, n) => ((S.health.manual[d] || {}).exercise || []).some((e) => e.minutes === n);
const diff = (a, b) => Object.keys(Object.assign({}, a, b)).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]));

section('Each one: checked, done, and taken back whole');
const CASES = [
  ['a shorter workout', 'main', { kind: 'shorter', minutes: 12 }, (S, d) => plan(S, d).estimateMin <= 14],
  ['an easier one', 'main', { kind: 'easier' }, (S, d) => B.readiness(S, d).minus === 1],
  ['a workout moved', 'main', { kind: 'move', from: 'tomorrow', to: 'sat' }, (S, d) => GH.planWeek(S, d).days.some((x) => x.day === d + 2 && x.kind === 'workout')],
  ['an exercise swapped', 'main', { kind: 'swap', from: 'split squat' }, (S, d) => !GH.planWeek(S, d).days.concat(GH.planWeek(S, d).next.days).some((x) => x.session && x.session.items.some((it) => /^sq_split(_slow)?$/.test(it.moveId)))],
  ['the workout started', 'main', { kind: 'start' }, (S) => !!S.active],
  ['protein added', 'main', { kind: 'protein', grams: 25 }, (S, d) => B.proteinToday(S, d) === 85],
  ['a run logged', 'main', { kind: 'log', activity: 'run', minutes: 30 }, (S, d) => logged(S, d, 30)],
  ['yesterday\'s yoga', 'main', { kind: 'log', activity: 'yoga', minutes: 45, ago: 1 }, (S, d) => logged(S, d - 1, 45)],
  ['a light day\'s walk', 'light', { kind: 'log', activity: 'walk', minutes: 20 }, (S, d) => (B.todayPlan(S, d).light || {}).walk],
  ['a lighter week', 'main', { kind: 'lighter' }, (S, d) => B.calendar(S, d + 7).weeks[B.weekStart(d) + 7].phase.deload],
  ['a change to the plan', 'main', { kind: 'tailor', focus: ['legs'] }, (S) => S.profile.goals.includes('legs')],
  ['a sore joint rested', 'main', { kind: 'tailor', avoid_joints: ['knee'] }, (S, d) => S.pain.knee > d],
  ['a shorter gym workout', 'gym', { kind: 'shorter', minutes: 20 }, (S, d) => plan(S, d).estimateMin <= 23],
  ['a shorter day of their own plan', 'own', { kind: 'shorter', minutes: 12 }, (S, d) => plan(S, d).estimateMin <= 14],
];
for (const [name, who, raw, after] of CASES) {
  const { S, day } = fresh(who);
  const was = state(S), c = A.check(S, day, raw);
  const same = diff(was, state(S));
  const r = c.ok ? A.run(S, day, JSON.parse(JSON.stringify(c))) : { ok: false, why: c.why };
  const ok = r.ok && after(S, day);
  const back = r.ok && A.undo(S, day, c.kind, JSON.parse(JSON.stringify(r.undo)));
  const left = diff(was, state(S)).filter((k) => !['health', 'events', 'tailor', 'reviews'].includes(k) || JSON.stringify(was[k]) !== JSON.stringify(state(S)[k]));
  check(`${name}: offered, done and undone`, c.ok && c.title && c.say && c.yes && c.lines.length > 0 && !same.length && ok && back === true && !after(fresh(who).S, day) && !after(S, day), { card: c.ok ? c.title : c.why, changedByChecking: same, run: r, back, left: left.slice(0, 6) });
}

section('What can\'t be done says why');
const no = (who, raw) => { const { S, day } = fresh(who); return A.check(S, day, raw); };
const why = (c, re) => c.ok === false && re.test(c.why) && !/undefined|NaN|null/.test(c.why);
check('a light day has no workout to shorten', why(no('light', { kind: 'shorter', minutes: 10 }), /light day/));
check('nor does one that\'s done', why(no('done', { kind: 'easier' }), /already done/));
check('a move to a day that has one, with the free days and one offered instead', why(no('main', { kind: 'move', from: 'today', to: 'tomorrow' }), /already has a workout\. Free this week/) && no('main', { kind: 'move', from: 'today', to: 'tomorrow' }).or.to != null);
check('a day with nothing on it', why(no('main', { kind: 'move', from: 'sat', to: 'sun' }), /no workout/i), no('main', { kind: 'move', from: 'sat', to: 'sun' }).why);
check('an exercise that isn\'t in the plan', why(no('main', { kind: 'swap', from: 'burpees' }), /aren't in your plan/));
check('a swap for one that doesn\'t fit, with ones that do', why(no('main', { kind: 'swap', from: 'dead bug', to: 'barbell bench press' }), /can't take its place/), no('main', { kind: 'swap', from: 'dead bug', to: 'barbell bench press' }).why);
check('more protein than anyone has at once', why(no('main', { kind: 'protein', grams: 900 }), /150 g/));
check('a walk with no time given asks how long', no('main', { kind: 'log', activity: 'run' }).need && /How long/.test(no('main', { kind: 'log', activity: 'run' }).why));
check('workouts turned off', (() => { const { S, day } = fresh('main'); S.profile.workouts = false; return why(A.check(S, day, { kind: 'start' }), /turned off/) && why(A.check(S, day, { kind: 'tailor', focus: ['legs'] }), /turned off/); })());

section('A card tapped late');
{
  const { S, day } = fresh('main');
  const c = A.check(S, day, { kind: 'shorter', minutes: 12 });
  const was = JSON.stringify(S);
  check('a day later it isn\'t for today any more', A.run(S, day + 1, c).ok === false && JSON.stringify(S) === was);
  const s = A.check(S, day, { kind: 'start' });
  A.run(S, day, s);
  check('a shorter day, once the workout is under way, says so', /under way/.test(A.run(S, day, c).why || ''), A.run(S, day, c));
  const P = fresh('main'), p = A.check(P.S, P.day, { kind: 'protein', grams: 20 }), r = A.run(P.S, P.day, p);
  P.S.protein[P.day] = [];
  check('an undo something else has overtaken changes nothing', A.undo(P.S, P.day, 'protein', r.undo) === false);
}

section('What a model proposes is checked the same');
{
  const { S, day } = fresh('main');
  const tools = A.tools();
  check('Claude\'s tools: one for each action, and the plan\'s, all plain JSON Schema', tools.length === A.KINDS.length && tools.every((t) => /^offer_[a-z_]+$/.test(t.name) && t.input_schema.type === 'object' && t.input_schema.additionalProperties === false && !('strict' in t)) && !/anyOf|nullable|minimum|maxLength/.test(JSON.stringify(tools)), tools.map((t) => t.name));
  check('the same whoever asks, so they stay cached', JSON.stringify(tools) === JSON.stringify(A.tools()));
  const via = (name, input) => { const x = A.fromTool(name, input); return x ? A.check(S, day, x) : null; };
  check('a good call is a card', via('offer_move', { from: 'fri', to: 'sat' }).ok && via('offer_plan_change', { focus: ['legs'], days: 0, gentle: 'none' }).ok);
  check('a tool that isn\'t one, or nonsense in one, is nothing or a reason', via('offer_delete', {}) === null && via('rm', {}) === null && A.fromTool('offer_move', null).kind === 'move' && via('offer_move', { from: 'blursday', to: 'sat' }).ok === false && via('offer_protein', { grams: 'lots' }).ok === false && via('offer_protein', { grams: -5 }).ok === false && via('offer_shorter', { minutes: 1e9 }).ok === false);
  check('nothing outside an action\'s own fields gets through', JSON.stringify(A.fromTool('offer_shorter', { minutes: 12, __proto__: { x: 1 }, profile: { age: 3 }, kind: 'tailor' })) === '{"kind":"shorter","minutes":12}');
  check('the on-device grammar has every action but the plan\'s (Tailor has its own), and "none"', A.KINDS.filter((k) => k !== 'tailor').every((k) => A.GRAMMAR.includes(`k-${k} ::=`)) && /none ::=/.test(A.GRAMMAR));
  check('a number a small model made up goes', A.ground(A.fromModel({ do: 'log', activity: 'run', minutes: 45 }), 'went for a run').minutes === undefined && A.ground(A.fromModel({ do: 'log', activity: 'run', minutes: 45 }), 'ran for 45 minutes').minutes === 45);
  const said = A.said([{ kind: 'shorter', ok: true, state: 'done' }, { kind: 'swap', ok: true, state: 'no', title: 'Swap jump squat (osteoporosis)' }, { kind: 'move', ok: true }]).join('; ');
  check('Claude hears only what it offered and what came of it, never the card\'s own words', /a shorter workout today: they said yes, and it's done/.test(said) && /swapping an exercise: they said not now/.test(said) && !/osteoporosis|jump squat/.test(said), said);
}

section('On the phone: the rules first, then the model');
{
  const { S, day } = fresh('main');
  let asked = 0, wrote = '';
  const llm = { MODELS: [], available: () => ({ ok: true }), installed: async () => [{ id: 'q35-08' }], loaded: () => ({ id: 'q35-08' }), load: async () => {}, stats: null, chat: async (m, o) => { asked++; return o.grammar ? wrote : 'Words.'; } };
  GH.lazy = async (n) => (n === 'llm' ? llm : GH[n] || true);
  const a = await GH.deviceCoach.ask(S, day, 'log 20g of protein');
  check('a request the rules read never wakes the model', asked === 0 && a.own && a.acts[0].kind === 'protein' && GH.chats.current(S).msgs[1].acts[0].args.grams === 20);
  wrote = '{"do":"move","from":"fri","to":"sun"}';
  const b = await GH.deviceCoach.ask(S, day, 'please can you sort friday out for me, im at a wedding, sunday works');
  check('one they didn\'t is the model\'s to read, and still a card', b.acts && b.acts.length === 1 && b.acts[0].kind === 'move' && b.acts[0].args.to === day + 3, b);
  check('and neither changed anything', B.proteinToday(S, day) === 60 && !S.events.some((e) => e.type === 'move'));
  delete GH.lazy;
}

section('Everyone counts workouts the same way');
{
  const { S, day } = fresh('late');
  const t = B.tally(S, day, day - 28);
  check('a workout that rolled on counts once: 16 of 16, some a day late', t.done === 16 && t.planned === 16 && t.missed === 0, t);
  const sum = GH.ai.summary(S, day), brief = GH.deviceCoach.brief(S, day), ask = C.ask(S, day, 'how many workouts have i missed').text;
  check('in what Claude gets, the on-device brief and the chat', /Workouts: 16 of 16 planned done/.test(sum) && /Workouts: 16 of 16 done/.test(brief) && /16 of 16/.test(ask), [sum.match(/Workouts:.*/)[0], brief.match(/Workouts:.*/)[0], ask]);
  const b = fresh('back'), m = B.tally(b.S, b.day, b.day - 28);
  check('and the ones that were missed', m.done < m.planned && m.planned === m.done + m.missed + m.late, m);
}

section('Checks on a model\'s words: advice stays, made-up and unsafe lines go');
{
  const given = 'Steps 7,675 a day. Dumbbells: 10/20 lb. Sleep 7 h 05. Goal 8,000.';
  const keeps = (t) => C.keepSafe(C.keepToGiven(t, given).text).text === t;
  const drops = (t) => C.keepSafe(C.keepToGiven(t, given).text).text === '';
  for (const t of ['If you have heart disease, check with your doctor before hard intervals.', 'No caffeine after 2 pm.', 'You could get up to 25 lb dumbbells.', 'Work up to 30 lb on rows over time.', 'Pain that lasts over 2 weeks is worth a doctor or physio.', 'Rest 60 to 90 seconds between sets.', 'Take a 10-minute walk after dinner.', 'Aim for 3 sets of 8 to 12 reps.', 'Skip screens for 30 minutes before bed.']) check(`stays: "${t}"`, keeps(t), C.keepSafe(C.keepToGiven(t, given).text));
  for (const t of ['You have heart disease.', 'You probably have diabetes.', 'You slept 9 hours last night.', 'You walk 12,000 steps a day.', 'You hit your goal 6 days in a row.', 'Your best is 45 lb.', 'No food after 6 pm.', 'Get down to 140 lb.', 'Your target weight is 150 lb.', 'Cut out carbs.', 'You\'re in the top 12% of people.', 'Use a 200 lb dumbbell.', 'Take 400 mg of ibuprofen.', 'Eat 1,200 calories a day.']) check(`goes: "${t}"`, drops(t), C.keepSafe(C.keepToGiven(t, given).text));
  const show = C.steady(given, false), text = 'You walk **7,675 steps** a day. You have diabetes. Keep it up.\n- Take a 10-minute walk.\n- Eat 900 calories.\n';
  const seen = []; for (let i = 1; i <= text.length; i++) seen.push(show(text.slice(0, i)));
  check('while it streams, nothing unsafe is ever shown, and nothing shown is taken back', seen.every((t) => !/diabetes|900/.test(t)) && seen.every((t, i) => !i || t.startsWith(seen[i - 1].trimEnd())) && /10-minute walk/.test(seen[seen.length - 1]), seen[seen.length - 1]);
  check('nor half a sentence', show('You walk 7,675 steps a day. You ha') === 'You walk 7,675 steps a day.', show('You walk 7,675 steps a day. You ha'));
}
done();
