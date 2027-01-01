// How a session is counted and named (src/tally.js, GH.tally): strength training by its sets, 1.16's
// other kinds of session (a walk, intervals, a flow, core, balance) by their minutes and moves, a
// flare day by its moves; never "0 of 0 sets", "1 × 1260 s" or "23 exercises". The same words
// everywhere they're said: Plan's week, a light day, the widgets' title, a notification, a post and the
// lock screen. And both sides of a one-sided move in those sessions come as a first and a second side.
import { load, check, section, done } from './lib.mjs';

const GH = load('src/data/moves.js', 'src/data/moves-access.js', 'src/engine/pose.js', 'src/brain.js', 'src/access.js', 'src/planweek.js', 'src/health.js', 'src/achievements.js', 'src/customplan.js', 'src/store.js', 'src/posts.js', 'src/notify.js', 'src/widget.js', 'src/live.js');
const B = GH.brain, T = GH.tally;
const MON = B.dayFromStr('2026-10-19');
const KIT = { db: [10], kb: [], chair: true, wall: true, towel: true };
const person = (p) => { const S = B.newState(Object.assign({ units: 'lb', weightKg: 74, sex: 'female', age: 34, equipment: KIT }, p), null, MON); S.profile.onboarded = true; return S; };
const WHO = {
  fat: { goals: ['fat'], experience: '1to3', recentActivity: 'some', days: 4, minutes: 25, breath: 'bursts' },
  walks: { goals: ['fat'], experience: '1to3', recentActivity: 'some', days: 4, minutes: 25, likes: ['walks'], breath: 'easy' },
  flows: { goals: ['mobility'], experience: 'lt1', days: 5, minutes: 25, likes: ['flows'], breath: 'easy' },
  older: { goals: ['balance', 'mobility'], age: 70, experience: 'onoff', days: 5, minutes: 20, likes: ['flows'], breath: 'easy' },
};
const step = (S, r) => { const st = S.active.steps[S.active.idx]; B.completeStep(S, r || (st.kind === 'test' ? { value: 12 } : {})); if (st.askRir) B.setRir(S, st.item, '2'); };
const trainOn = (S, d) => { B.startWorkout(S, d, { now: d * B.DAY_MS + 17 * 3600000 }); for (let g = 0; S.active.idx < S.active.steps.length && g < 900; g++) step(S); B.finishWorkout(S, { rating: 'right', now: d * B.DAY_MS + 18 * 3600000 }); };
// Every session of two weeks for each of them, done day by day: each(S, day, session) as it starts.
function walkThrough(each) {
  for (const [name, p] of Object.entries(WHO)) {
    const S = person(p);
    for (let d = MON; d < MON + 14; d++) {
      const plan = B.todayPlan(S, d);
      if (plan.type !== 'workout') { B.logLight(S, d, 'walk', true); B.logLight(S, d, 'mobility', true); continue; }
      B.startWorkout(S, d, { now: d * B.DAY_MS + 17 * 3600000 });
      each(S, d, S.active.session, name);
      for (let g = 0; S.active && S.active.idx < S.active.steps.length && g < 900; g++) step(S);
      B.finishWorkout(S, { rating: 'right', now: d * B.DAY_MS + 18 * 3600000 });
    }
  }
}
const seen = {}; // kind → [session, state, day]
const bad = [];
walkThrough((S, d, s, name) => {
  const k = s.kind || 'strength';
  const t = T.done(S.active);
  if (!(t.total > 0) || t.done !== 0 || t.unit !== (s.kind ? 'min' : 'set')) bad.push([name, k, t]);
  const words = [T.holds(s)].concat(s.items.map((it) => T.itemText(s, it))).join(' | ');
  if (/\b0 |\b\d{3,} s\b/.test(words) || (s.kind && /\b1 × |exercise|set/.test(words))) bad.push([name, k, words]);
  if (!seen[k]) {
    const copy = JSON.parse(JSON.stringify({ s, steps: S.active.steps }));
    seen[k] = { s: copy.s, steps: S.active.steps.slice(), name, d, words };
  }
});

section('A session in words');
check('every kind comes up in these two weeks', ['strength', 'intervals', 'walk', 'flow', 'balance'].every((k) => seen[k]), Object.keys(seen));
check('none of them reads "0 of 0", "1 × 21 min", "1260 s" or "23 exercises"', !bad.length, bad.slice(0, 4));
check('strength: "6 exercises"; a walk: nothing but its minutes; intervals and flows: their moves', /^\d+ exercises?$/.test(T.holds(seen.strength.s)) && T.holds(seen.walk.s) === '' && /^\d+ moves$/.test(T.holds(seen.intervals.s)) && /^\d+ moves$/.test(T.holds(seen.flow.s)), Object.values(seen).map((x) => T.holds(x.s)));
check('and their lists are its exercises, its parts, its moves', T.listName(seen.strength.s) === 'exercises' && T.listName(seen.walk.s) === 'parts' && T.listName(seen.flow.s) === 'moves');
{
  const w = seen.walk.s;
  check('a walk\'s parts are in minutes, its easy start and end said as such', /^2 min at the start and at the end \| \d+ min$/.test(w.items.map((it) => T.itemText(w, it)).join(' | ')), w.items.map((it) => T.itemText(w, it)));
  check('seconds up to two minutes, minutes from there: "40 s", "90 s", "2 min", "2:30 min"', [40, 90, 120, 150, 1260].map(T.secs).join(', ') === '40 s, 90 s, 2 min, 2:30 min, 21 min', [40, 90, 120, 150, 1260].map(T.secs));
}

section('How much is done');
{
  const S = person(WHO.walks);
  const d = [0, 1, 2, 3, 4].map((i) => MON + i).find((x) => { const p = B.todayPlan(S, x); return p.type === 'workout' && B.buildSession(S, x, p.tpl, {}).kind === 'walk'; });
  let day = MON;
  for (; day < MON + 7; day++) {
    const plan = B.todayPlan(S, day);
    if (plan.type !== 'workout') continue;
    B.startWorkout(S, day, { now: day * B.DAY_MS + 17 * 3600000 });
    if (S.active.session.kind === 'walk') break;
    for (let g = 0; S.active.idx < S.active.steps.length && g < 900; g++) step(S);
    B.finishWorkout(S, { rating: 'right', now: day * B.DAY_MS + 18 * 3600000 });
  }
  check('(a walk day)', d == null || S.active.session.kind === 'walk');
  const of = S.active.session.estimateMin;
  step(S, { secs: 120 });
  check('a walk: "2 of 25 min", said "2 of 25 minutes"', T.done(S.active).text === `2 of ${of} min` && T.done(S.active).say === `2 of ${of} minutes`, T.done(S.active));
  const w0 = GH.planWeek(S, day).days[B.weekday(day)].active;
  S.active.cut = 360; // kept for later six minutes into the next part
  const w1 = GH.planWeek(S, day).days[B.weekday(day)].active;
  check('the part it was left in counts, in Plan\'s week too', T.done(S.active).done === 8 && w0.text === `2 of ${of} min` && w1.text === `8 of ${of} min` && w1.pct > w0.pct, [w0, w1]);
  check('and a count given by the player goes before it', T.done(S.active, 600).done === 12, T.done(S.active, 600));
}
{
  const S = person({ goals: ['arms'], experience: 'onoff', days: 3, minutes: 25 });
  B.startWorkout(S, MON, { now: MON * B.DAY_MS + 17 * 3600000 });
  const of = S.active.session.items.reduce((a, it) => a + it.sets, 0) + S.active.session.extras.length;
  while (S.active.steps[S.active.idx].kind !== 'set') step(S);
  const a = T.done(S.active);
  step(S);
  const b = T.done(S.active), check2 = B.doneOf(S.active);
  check('strength: its sets, as the check-in counts them', a.text === `0 of ${of} sets` && b.text === `1 of ${of} sets` && b.done === check2.doneSets && b.total === check2.planned, [a, b, check2]);
}
{
  const S = person({ goals: ['strength'], age: 61, experience: 'onoff', days: 3, minutes: 25, conditions: ['ra'] });
  S.feel[MON] = { flare: true };
  B.startWorkout(S, MON, { now: MON * B.DAY_MS + 17 * 3600000 });
  const s = S.active.session, t = T.done(S.active);
  check('a flare day, which has no sets, goes by its moves', !!s.flare && t.unit === 'move' && t.total > 1 && /^0 of \d+ moves$/.test(t.text) && /^\d+ moves$/.test(T.holds(s)), [s.flare, t, T.holds(s)]);
}

section('Both sides, one after the other');
{
  const { steps } = seen.flow;
  const sides = steps.filter((st) => st.side);
  check('in a flow, a one-sided move\'s steps are a first and a second side', sides.length > 4 && sides.every((st) => typeof st.first === 'boolean') && sides.filter((st) => st.first).length === sides.filter((st) => !st.first).length, sides.map((x) => `${x.item.moveId} ${x.side} ${x.first}`).slice(0, 4));
  const pairs = steps.map((st, i) => [st, steps[i + 1]]).filter(([a, b]) => a.first === true);
  check('the second straight after the first', pairs.length > 2 && pairs.every(([a, b]) => b && b.first === false && b.item === a.item && b.side !== a.side && b.set === a.set));
  const p = steps.map((st) => T.place(steps, st));
  const flow = p.filter((x) => x.label === p[0].label);
  check('a flow counts its moves, both sides as one: "move 3 of 20" twice', flow[0].word === 'move' && flow[flow.length - 1].n === flow[0].of && steps.every((st, i) => st.first !== false || st.item.kind !== 'kind' || p[i].n === p[i - 1].n), flow.slice(0, 6));
  const iv = seen.intervals.steps, at = iv.filter((st) => st.kind === 'interval').map((st) => T.place(iv, st));
  check('intervals count rounds, the easy walk after them no round of theirs', at[0].word === 'round' && at[0].n === 1 && at.filter((x) => x.label === at[0].label).length === at[0].of && !at.some((x) => x.label === 'Easy' && x.of > 1), at.slice(0, 3));
  const wk = seen.walk.steps;
  check('a walk counts its parts', T.place(wk, wk[1]).word === 'part' && T.place(wk, wk[1]).n === 2 && T.place(wk, wk[1]).of === wk.length, T.place(wk, wk[1]));
}

section('A light day, by what it holds');
{
  // (The workouts before it done, so the week stays where it was planned.)
  const S = person(WHO.flows);
  let d = MON;
  for (; B.todayPlan(S, d).type !== 'light'; d++) trainOn(S, d);
  const L = T.light(S, d), e = GH.planWeek(S, d).days[B.weekday(d)];
  check('its walk, its flow and its name are the plan\'s own, on Plan as on Today', L.title === 'Walk and a standing flow' && L.flowTitle === 'Standing flow' && e.light.plan.title === L.title && e.light.plan.walkTitle === L.walkTitle && e.light.plan.mins === L.mins, [L.title, L.walkTitle, L.flowTitle, e.light.plan.title]);
  const secs = B.mobilitySteps(S, d).reduce((a, st) => a + st.target, 0);
  check('its minutes are the player\'s, each side counted', L.mins >= Math.round(secs / 60) && L.mins <= Math.round(secs / 60) + 2 && L.moves === B.mobilityFlow(S, d).length, [L.mins, secs]);
  // (A weekday the week ahead holds as a light day, its notification.)
  S.profile.prefs.notify = Object.assign({}, S.profile.prefs.notify, { on: true });
  const now = new Date(2026, 9, 19 + d - MON, 9, 0).getTime();
  const nudge = GH.notify.plan(S, now, {}).find((x) => x.kind === 'move');
  check('a notification names it: "a 12 minute walk and a standing flow"', nudge && /^It's a light day: a \d+ minute walk and a standing flow\.$/.test(nudge.body), nudge && nudge.body);
  const snap = GH.widget.snapshot(S, d * B.DAY_MS + 12 * 3600000);
  check('so does its widget', snap.days[0].kind === 'light' && snap.days[0].title === L.title && !snap.days[0].did, snap.days[0]);
  B.logLight(S, d, 'walk', true); B.logLight(S, d, 'mobility', true);
  check('which knows when both are done', GH.widget.snapshot(S, d * B.DAY_MS + 12 * 3600000).days[0].did === true);
}

section('A light day for someone who trains seated');
{
  // (Two workouts a week, so a light day comes soon; planned as before 1.16, and with the other kinds.)
  for (const extra of [{}, { goals: ['mobility'], minutes: 20, likes: ['flows', 'bursts'], breath: 'easy' }]) {
    const S = person(Object.assign({ days: 2, conditions: ['seated'] }, extra));
    if (!extra.likes) S.kindsFrom = null;
    let d = MON;
    for (; B.todayPlan(S, d).type !== 'light'; d++) trainOn(S, d);
    const L = T.light(S, d), e = GH.planWeek(S, d).days[B.weekday(d)];
    const words = [L.title, L.walkTitle, L.say, e.light.plan.title, e.light.plan.walkTitle].join(' | ');
    check(`seated cardio, never a walk${extra.likes ? ', with the other kinds too' : ''}`, L.seated && !!L.kinds === !!extra.likes && !/walk/i.test(words) && /^Seated cardio and /.test(L.title) && /^Seated cardio \d+\+ min$/.test(L.walkTitle) && /^\d+ minutes of seated cardio and a/.test(L.say), words);
    S.profile.prefs.notify = Object.assign({}, S.profile.prefs.notify, { on: true });
    const nudge = GH.notify.plan(S, new Date(2026, 9, 19 + d - MON, 9, 0).getTime(), {}).find((x) => x.kind === 'move');
    check('its notification and widget say so', nudge && nudge.title === 'Seated cardio today?' && !/walk/i.test(nudge.body) && GH.widget.snapshot(S, d * B.DAY_MS + 12 * 3600000).days[0].title === L.title, nudge);
    if (!extra.likes) continue;
    const sn = GH.kinds.snacks(S, d, {});
    check('a snack in the chair: a seated march by name, no stairs', sn && sn.list.length > 0 && sn.list.every((x) => !/stairs|sit-to-stand/i.test(`${x.title} ${GH.kinds.snackFlow(S, d, x.id).title}`)) && GH.kinds.snackFlow(S, d, 'S-1').items.every((x) => /seat/.test(x.moveId)), sn.list);
  }
}

section('Saved, and told');
{
  const S = person(WHO.flows), P = GH.posts;
  const logs = {};
  for (let d = MON; d < MON + 7; d++) {
    const plan = B.todayPlan(S, d);
    if (plan.type !== 'workout') continue;
    B.startWorkout(S, d, { now: d * B.DAY_MS + 17 * 3600000 });
    for (let g = 0; S.active.idx < S.active.steps.length && g < 900; g++) step(S);
    B.finishWorkout(S, { rating: 'right', now: d * B.DAY_MS + 17.5 * 3600000 });
    const l = S.log[S.log.length - 1];
    logs[l.kind || 'strength'] = logs[l.kind || 'strength'] || l;
  }
  const f = T.logged(logs.flow), w = P.workout(S, logs.walk), fp = P.workout(S, logs.flow);
  check('a move that came round twice in a flow is one row', f.length === new Set(f.map((x) => x.moveId)).size && f.length > 6, f.map((x) => `${x.name} ${x.text}`).slice(0, 4));
  check('a walk is the minutes walked', T.logged(logs.walk).map((x) => x.text).join() === `${logs.walk.min} min`, T.logged(logs.walk).map((x) => x.text));
  check('a post of a walk: its time, no sets, no "1 × 1260 s"', w.stats[0].value === String(logs.walk.min) && !w.stats.some((x) => /set/.test(x.unit)) && !w.rows.length && !/exercise/.test(w.alt), w);
  check('a post of a flow: its time and its moves, no sets', !fp.stats.some((x) => /set/.test(x.unit)) && fp.stats.some((x) => x.unit === 'moves') && /\d+ moves\.$/.test(fp.alt), [fp.stats, fp.alt]);
  const wk = P.week(S, MON + 6), strength = S.log.filter((l) => l.type === 'workout' && !l.kind).reduce((a, l) => a + l.doneSets, 0);
  const sets = wk.stats.find((x) => /^set/.test(x.unit));
  check('a week\'s post counts the sets of strength training only', strength ? sets && Number(sets.value) === strength : !sets, [wk.stats, strength]);
  const done = GH.planWeek(S, MON + 6).days.find((e) => e.kind === 'done' && e.log && e.log.kind === 'flow');
  check('and Plan\'s day lists it in the same words', done && done.log.items.map((x) => x.text).join() === f.map((x) => x.text).join(), done && done.log.items.slice(0, 2));
}

section('On the lock screen and aloud');
{
  const c = (data) => { const k = GH.live.coach({ prefs: { voice: true, lock: true } }); k.event('start', { title: 'x', steps: 9, at: 0 }, 0); k.event('step', Object.assign({ i: 1, kind: 'interval', secs: 120 }, data), 10); return k.card(20); };
  check('a walk\'s part isn\'t a finisher', c({ name: 'Brisk walk', set: 2, of: 3, word: 'part', label: 'Walk' }).text.startsWith('Part 2 of 3') && c({ name: 'Easy walk', set: 1, of: 1, label: 'Walk', word: 'part' }).text.startsWith('Walk'), [c({ name: 'Brisk walk', set: 2, of: 3, word: 'part' }).text, c({ name: 'Easy walk', set: 1, of: 1, label: 'Walk' }).text]);
  check('a finisher still is', c({ name: 'Jumping jacks', set: 1, of: 1 }).text.startsWith('Finisher') && c({ name: 'Jumping jacks', set: 2, of: 4, word: 'round' }).text.startsWith('Round 2 of 4'));
  check('the voice says "Last round" of a round', GH.live.intro({ kind: 'interval', name: 'A', secs: 20, set: 3, of: 3, word: 'round' }, { name: 'A', set: 2 }, 'side') === 'Last round, 20 seconds.', GH.live.intro({ kind: 'interval', name: 'A', secs: 20, set: 3, of: 3, word: 'round' }, { name: 'A', set: 2 }, 'side'));
}
section('A workout kept by an older version');
{
  const t = GH.tally.done({ idx: 1, steps: [{ kind: 'set' }, { kind: 'set' }], session: { title: 'Old', items: [] }, logs: [] });
  check('one short of a list counts as none done, and breaks no screen', t.done === 0 && t.total === 2 && t.text === '0 of 2 sets', t);
}

done();
