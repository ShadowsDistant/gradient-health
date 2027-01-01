// What a workout is logged as: what was really done of it, and how long it really took (1.16.1).
// - Rounds that were skipped aren't rounds done: skipped through, an interval session is no streak
//   day, no hard minutes and no sets; a walk stopped at 8 of its 25 minutes is 8 minutes. Half the
//   session still decides whether it counts, by its time. Two interval sessions cut short step the
//   ladder back (src/kinds.js finish, T2).
// - Workout time is the time spent on the workout: a wait (kept for later, checked in the next day)
//   doesn't count, everything that tells it reads one helper (brain.minutesOf), and a log from before
//   1.16.1 that says 20 hours is told by its sets.
// - Health Connect gets each session as what it was.
// Usage: node test/done.mjs
import { load, check, section, done } from './lib.mjs';
import { HOME } from './kindsfixture.mjs';

const GH = load('src/data/moves.js', 'src/data/moves-access.js', 'src/data/science.js', 'src/engine/pose.js', 'src/brain.js', 'src/access.js', 'src/insights.js', 'src/body.js', 'src/health.js', 'src/planweek.js', 'src/activity.js', 'src/food.js', 'src/achievements.js', 'src/store.js', 'src/coach.js', 'src/tailor.js', 'src/kindswhy.js', 'src/person.js', 'src/posts.js', 'src/customplan.js');
const B = GH.brain, K = GH.kinds, H = GH.health;
const D0 = B.dayFromStr('2026-09-28'); // a Monday
const MIN = 60000;
const P = (o) => Object.assign({ sex: 'female', age: 30, weightKg: 70, goals: ['fat'], experience: '1to3', recentActivity: 'some', days: 3, minutes: 20, equipment: HOME }, o);
// A state standing at its first session of this kind, the days before it done as planned.
function upTo(kind, o) {
  const S = B.newState(P(o), null, D0);
  for (let d = D0; d < D0 + 21; d++) {
    const pl = B.todayPlan(S, d);
    if (pl.type !== 'workout') continue;
    const s = B.buildSession(S, d, pl.tpl, {});
    if ((s.kind || 'strength') === kind) return { S, d, s };
    play(S, d, () => ({}));
  }
  return { S, d: null };
}
// Plays a day's workout: each step done as `how(step, i)` says, a minute and a half a step (or its
// own clock), from `from`. Returns the saved log.
const at = (d, h) => d * B.DAY_MS + h * 3600000;
function play(S, d, how, o) {
  const x = o || {};
  let t = at(d, 17);
  B.startWorkout(S, d, { now: t });
  const clocked = x.clock !== false;
  for (let g = 0; S.active && S.active.idx < S.active.steps.length && g < 900; g++) {
    const st = S.active.steps[S.active.idx];
    if (x.stop && x.stop(st, S.active.idx, S.active)) break;
    const r = st.kind === 'test' ? { value: 12 } : how(st, S.active.idx);
    const secs = r.secs != null ? r.secs : st.work || (st.timed || st.item.timed ? st.target || st.item.target || 0 : 40);
    t += (secs + (st.rest || 0) + 5) * 1000 + (x.wait && x.wait(st, S.active.idx) ? x.wait(st, S.active.idx) : 0);
    B.completeStep(S, Object.assign(clocked ? { now: t } : {}, r));
    if (st.askRir && !r.skipped) B.setRir(S, st.item, x.tap || '3');
  }
  const res = B.finishWorkout(S, Object.assign({ rating: 'right', now: t + (x.late || 0) }, x.ck));
  return Object.assign({ res }, res && res.entry);
}
const skip = (secs) => () => ({ skipped: true, secs: secs || 0 });
const counted = (S, d) => !!B.calendar(S, d + 1).days[d].done;

section('An interval session skipped through');
{
  const all = upTo('intervals');
  const full = play(all.S, all.d, () => ({}));
  check('done in full, it counts, with its rounds and its hard minutes (as before)', full.doneSets === full.planned && full.pct === 1 && full.hard > 0 && full.min === all.s.estimateMin && counted(all.S, all.d), [full.doneSets, full.planned, full.hard, full.min]);
  const { S, d } = upTo('intervals');
  const e = play(S, d, skip());
  check('every round skipped: no sets, no minutes, no hard minutes', e.doneSets === 0 && e.min === 0 && e.hard === 0 && e.aerobic === 0, [e.doneSets, e.planned, e.min, e.hard, e.aerobic]);
  check('and it isn\'t a streak day', e.pct === 0 && e.res.done === false && !counted(S, d), e.pct);
  check('nor do its rounds say a move was done', e.items.every((it) => !it.sets.length) && e.finisher.rounds === 0, e.finisher);
  // Half the rounds done: half of it is what counts, by time.
  const h = upTo('intervals');
  let n = 0;
  const half = play(h.S, h.d, (st) => (st.kind === 'interval' && n++ % 2 ? { skipped: true, secs: 0 } : {}));
  check('every other round skipped: about half of it, and only the rounds done are sets', half.pct > 0.3 && half.pct < 0.75 && half.doneSets > 0 && half.doneSets < half.planned && Math.abs(half.hard / full.hard - 0.5) < 0.15, [half.pct, half.doneSets, half.planned, half.hard]);
  // A round left part-way counts for its seconds, and isn't a round done.
  const q = upTo('intervals');
  let k = 0;
  const part = play(q.S, q.d, (st) => (st.kind === 'interval' && k++ === 0 ? { skipped: true, secs: 9 } : {}));
  check('a round left after 9 seconds isn\'t a set; the seconds count', part.doneSets === full.doneSets - 1 || part.items.some((it) => it.part === 9 && it.sets.length < full.items.find((x) => x.moveId === it.moveId).sets.length), part.items.map((it) => [it.sets.length, it.part]));
  check('and only what was hard counts as hard', part.hard < full.hard && part.hard > full.hard - 1, [part.hard, full.hard]);
}

section('Two interval sessions cut short step the intervals back (T2)');
{
  const S = B.newState(P({ days: 4 }), null, D0);
  for (let d = D0; d < D0 + 7; d++) {
    const pl = B.todayPlan(S, d);
    if (pl.type !== 'workout') continue;
    const s = B.buildSession(S, d, pl.tpl, {});
    let n = 0;
    play(S, d, (st) => (s.kind === 'intervals' && st.kind === 'interval' && st.item.group === 'conditioning' && n++ >= 2 ? { skipped: true, secs: 1 } : {}));
  }
  const note = (S.kindNotes || []).find((x) => x.id === 'T2');
  check('skipping most of the rounds twice is cut short twice: interval walks for now, and you\'re told', !!note && /cut short/.test(note.text) && S.events.some((e) => e.type === 'kinds' && e.back), S.kindNotes);
  // On a later step, one step down.
  const b = upTo('intervals');
  b.S.kindProg = { i: { step: 1, ok: 0, bad: 1, n: 3 } };
  const e = play(b.S, b.d, skip(2));
  check('from the 30-30 step: back to 20-40, and the finish says why', b.S.kindProg.i.step === 0 && e.lines.some((l) => /back to 20 s on/.test(l.text) && /cut short/.test(l.why)), [b.S.kindProg.i, e.lines]);
  const c = upTo('intervals', { minutes: 30 });
  c.S.kindProg = { i: { step: 1, ok: 0, bad: 1, n: 3 } };
  const s = c.s, others = s.items.some((it) => it.label === 'Easy' || it.group !== 'conditioning');
  play(c.S, c.d, (st) => (st.kind === 'interval' && (st.item.label === 'Easy' || st.item.group !== 'conditioning') ? { skipped: true, secs: 0 } : {}));
  check('every interval done, and only what follows them skipped: not cut short', others && c.S.kindProg.i.step === 1 && c.S.kindProg.i.bad === 0, [others, c.S.kindProg.i]);
}

section('A walk stopped early');
{
  const W = { breath: 'easy', minutes: 25 };
  const w = upTo('walk', W);
  const total = w.s.items.reduce((a, it) => a + it.target * it.sets, 0) / 60;
  check('(the walk planned is about 25 minutes)', Math.abs(total - 25) <= 2 && w.s.items.every((it) => it.cardio), [total, w.s.items.map((it) => `${it.name} ${it.target}`)]);
  // Stops at `mins`: the parts before it done, that part as far as it went, the rest left out.
  const stopAt = (mins) => { let left = mins * 60; return play(Object.assign(w2 = upTo('walk', W), {}).S, w2.d, (st) => { const s = Math.min(left, st.work); left -= s; return { secs: s }; }, { stop: () => left <= 0 }); };
  let w2;
  const e8 = stopAt(8);
  check('stopped at 8 minutes it logs 8, and 8 of the week\'s active minutes', e8.min === 8 && e8.aerobic === 8 && K.aerobic(w2.S, w2.d).days[w2.d] === 8, [e8.min, e8.aerobic, K.aerobic(w2.S, w2.d).days]);
  check('under half of it, so it doesn\'t count for the streak', e8.pct < 0.5 && !counted(w2.S, w2.d), e8.pct);
  const e15 = stopAt(15);
  check('stopped at 15 it logs 15 and counts (over half, the rule for any workout cut short)', e15.min === 15 && e15.pct >= 0.5 && counted(w2.S, w2.d), [e15.min, e15.pct]);
  const e0 = play((w2 = upTo('walk', W)).S, w2.d, skip());
  check('skipped, it credits no minutes at all', e0.min === 0 && e0.aerobic === 0 && e0.pct === 0, [e0.min, e0.aerobic]);
  // Finish now part-way: the minutes on the clock count (the workout's `cut`), however late the check-in.
  w2 = upTo('walk', W);
  const cut = play(w2.S, w2.d, () => ({}), { stop: (st, i, a) => i === 1 && (a.cut = 10 * 60), late: 14 * 3600000 });
  check('finished part-way through its second part: that part\'s minutes count too', cut.min === 12 && cut.aerobic === 12, [cut.min, cut.aerobic]);
}

section('Warm-ups, finishers and a hold\'s second side');
{
  const { S, d } = upTo('strength', { goals: ['fat'], days: 3, minutes: 30 });
  B.startWorkout(S, d, { now: at(d, 17) });
  const A = S.active, fin = A.session.finisher;
  check('(a strength session with a finisher)', !!fin && fin.rounds >= 2, fin);
  A.steps = A.steps.filter((st) => st.kind === 'warmup' || st.kind === 'set' || st.kind === 'interval');
  let rounds = 0;
  while (A.idx < A.steps.length) {
    const st = A.steps[A.idx];
    B.completeStep(S, st.kind === 'warmup' ? { skipped: true, secs: 2 } : st.kind === 'interval' && rounds++ > 0 ? { skipped: true, secs: 3 } : {});
  }
  B.setRir(S, fin, '4');
  check('a skipped warm-up isn\'t one done', A.warmupDone === 0, A.warmupDone);
  check('a finisher counts the rounds done, not the skipped ones', A.finisher.rounds <= 1, A.finisher);
  const e = B.finishWorkout(S, { rating: 'right', now: at(d, 18) }).entry;
  check('and "4 or more left" after skipping most of it doesn\'t make the next one longer', !e.lines.some((l) => /longer work intervals/.test(l.text)), e.lines);
  // The other side of a one-sided hold skipped in its changeover.
  B.startWorkout(S, d + 2, { now: at(d + 2, 17) });
  const A2 = S.active, M = GH.moves.MOVES, m = M.side_knee || Object.values(M).find((x) => x.uni && x.timed && x.family);
  const it = { kind: 'move', fam: m.family, moveId: m.id, name: m.name, group: m.group, sets: 2, target: 30, timed: true, uni: true, rest: 60, load: null, superset: null };
  Object.assign(A2.session, { items: [it], extras: [], warmup: [], tests: [], mobility: [], finisher: null, kind: undefined, order: undefined });
  A2.steps = B.steps(S, A2.session); A2.idx = 0; A2.logs = [{ fam: it.fam, moveId: it.moveId, kind: 'move', target: 30, sets: [], rir: null, timed: true, group: it.group, uni: true }];
  B.completeStep(S, { secs: 30 }); B.completeStep(S, { skipped: true, secs: 0 });
  check('none is logged for that side, and the next set still asks for the whole hold', A2.logs[0].sets[1].amount === 0 && B.currentTarget(A2, A2.steps[2]) === 30, [A2.logs[0].sets, B.currentTarget(A2, A2.steps[2])]);
  B.cancelWorkout(S);
}

section('A flare day');
{
  const flare = () => { const S = B.newState(P({ goals: ['strength'], conditions: ['oa'] }), null, D0); S.feel[D0] = { flare: true }; return S; };
  const S1 = flare(), a = play(S1, D0, () => ({})), S2 = flare(), b = play(S2, D0, skip());
  check('its gentle moves done, the day counts; skipped through, it doesn\'t', a.planned === 0 && a.pct === 1 && counted(S1, D0) && b.pct === 0 && !counted(S2, D0), [a.pct, b.pct, a.planned]);
}

section('How long a workout took');
{
  const plain = upTo('strength', { goals: ['strength'] });
  const base = play(plain.S, plain.d, () => ({}));
  const real = Math.round((base.endedAt - base.startedAt) / MIN);
  check('done in one go, it\'s from the start to the last step', B.minutesOf && B.minutesOf(base) === real && real > 8, [B.minutesOf && B.minutesOf(base), real]);
  const late = upTo('strength', { goals: ['strength'] });
  const e = play(late.S, late.d, () => ({}), { late: 20 * 3600000 });
  check('checked in the next day, the same minutes: not 20 hours', B.minutesOf && B.minutesOf(e) === real, B.minutesOf && B.minutesOf(e));
  const put = upTo('strength', { goals: ['strength'] });
  const k = play(put.S, put.d, () => ({}), { wait: (st, i) => (i === 6 ? 3 * 3600000 : 0) });
  check('put down for three hours in the middle: a wait counts for 5 minutes at most', B.minutesOf && B.minutesOf(k) >= real && B.minutesOf(k) <= real + 5, B.minutesOf && B.minutesOf(k));
  const walk = upTo('walk', { breath: 'easy', minutes: 25 });
  const wk = play(walk.S, walk.d, () => ({}));
  check('a walk\'s long steps count in full (the limit is on top of a step\'s own clock)', B.minutesOf && Math.abs(B.minutesOf(wk) - 25) <= 1, B.minutesOf && B.minutesOf(wk));

  // Everywhere that tells it. (The week's card, Health, totals, posts, the badges, the coach.)
  const S = late.S, d = late.d;
  const week = GH.planWeek(S, d).days.find((x) => x.day === d).log;
  check('the Plan tab', week.minutes === real, week.minutes);
  const act = H.activity(S, d, d).find((x) => x.src === 'app');
  check('Health\'s activity, and its active minutes', act.minutes === real && H.activeMinutes(S, d, d) === real, act);
  const post = GH.posts.workout(S, e, {});
  check('a post', post.stats[0].label === 'Time' && `${post.stats[0].value} ${post.stats[0].unit}` === `${real} min`, post.stats[0]);
  const hour = GH.achievements.evaluate(put.S, put.d + 1).find((x) => x.id === 'fullHour');
  check('the badges (no "Train for an hour" for one put down for three)', !!hour && !hour.earned, hour && hour.day);
  // The coach's offer of longer workouts, after three checked in late.
  const C = B.newState(P({ goals: ['strength'], days: 3, minutes: 20 }), null, D0);
  let last = D0;
  for (let x = D0; x < D0 + 7; x++) if (B.todayPlan(C, x).type === 'workout') { play(C, x, () => ({}), { late: 14 * 3600000 }); last = x; }
  const offers = GH.coach.suggestions(C, last + 1).filter((x) => /^min-/.test(x.id));
  check('the coach doesn\'t offer longer workouts for late check-ins', C.log.filter((l) => l.type === 'workout').length >= 3 && !offers.length, offers);
  check('nor tell a model they run long', !(GH.person.lately(C, last + 1).mins > 30), GH.person.lately(C, last + 1).mins);
  // Another app's run the next morning is its own, not this workout's.
  const iso = (t) => new Date(t).toISOString();
  H.ingest(S, { ok: true, from: iso(at(d, 0)), to: iso(at(d + 2, 0)), weight: [], steps: [], sleep: [], restingHr: [], hrv: [], exercise: [{ start: iso(at(d + 1, 9)), end: iso(at(d + 1, 9) + 30 * MIN), typeName: 'running', title: 'Morning run' }] }, at(d + 2, 0));
  check('a run between the workout and its check-in counts as its own', H.activity(S, d + 1, d + 1).some((x) => /run/.test(x.name) && x.minutes === 30), H.activity(S, d + 1, d + 1));
}

section('Logs from before 1.16.1');
{
  const set = (n, amount) => Array.from({ length: n }, (_, i) => ({ set: i, side: null, amount, target: amount }));
  const old = (mins, items, o) => Object.assign({ type: 'workout', day: D0, startedAt: at(D0, 17), endedAt: at(D0, 17) + mins * MIN, checkedIn: true, pct: 1, planned: 12, doneSets: 12, items }, o);
  const items = ['curl_std', 'push_std', 'sq_bw', 'ab_deadbug'].map((id) => ({ moveId: id, sets: set(3, 12) }));
  const m = (l) => (B.minutesOf ? B.minutesOf(l) : Math.round((l.endedAt - l.startedAt) / MIN));
  check('a usual one reads as it did', m(old(28, items)) === 28 && m(old(75, items)) === 75, [m(old(28, items)), m(old(75, items))]);
  check('1,200 minutes for 12 sets reads as what 12 sets take', m(old(1200, items)) >= 15 && m(old(1200, items)) <= 45, m(old(1200, items)));
  check('another kind of session by its own minutes', m(old(1200, [], { kind: 'walk', min: 22 })) === 22, m(old(1200, [], { kind: 'walk', min: 22 })));
  check('a long one that has the sets for it stands', m(old(120, Array.from({ length: 12 }, () => ({ moveId: 'curl_std', sets: set(4, 10) })))) === 120);
  check('and nothing for one with no times (a tracked walk)', B.minutesOf && B.minutesOf({ type: 'workout', day: D0, startedAt: null, endedAt: null, kind: 'walk', min: 30 }) === null && B.minutesOf(null) === null);
  // One begun on 1.16.0 and finished on 1.16.1: each step behind it can have been a whole wait.
  const { S, d } = upTo('strength', { goals: ['strength'] });
  B.startWorkout(S, d, { now: at(d, 17) });
  delete S.active.activeMs; delete S.active.markAt;
  for (let i = 0; i < 8; i++) B.completeStep(S, {});
  B.completeStep(S, { now: at(d, 17) + 22 * MIN });
  const e = B.finishWorkout(S, { rating: 'right', now: at(d, 17) + 20 * 60 * MIN }).entry;
  check('a workout under way during the update keeps its minutes', m(e) === 22, m(e));
}

section('What Health Connect is told');
{
  const rec = (kind, o) => { const x = upTo(kind, o); return x.d == null ? null : Object.assign(H.workoutRecord(x.S, play(x.S, x.d, () => ({}))), { tier: x.s.tier }); };
  const types = { strength: rec('strength'), intervals: rec('intervals'), walk: rec('walk', { breath: 'easy', minutes: 25 }), flow: rec('flow', { goals: ['mobility'] }), core: rec('core', { goals: ['abs'], days: 5, likes: ['core'] }) };
  check('strength training is strength training', types.strength.type === 'strength_training', types.strength);
  check('intervals, a walk, a yoga flow and core are themselves', types.intervals.type === 'high_intensity_interval_training' && types.walk.type === 'walking' && /^Y-/.test(types.flow.tier) && types.flow.type === 'yoga' && types.core.type === 'calisthenics', Object.fromEntries(Object.entries(types).map(([k, v]) => [k, v && `${v.type} ${v.tier}`])));
  const log = (o) => Object.assign({ type: 'workout', day: D0, checkedIn: true, startedAt: at(D0, 17), endedAt: at(D0, 17) + 20 * MIN, planned: 8, doneSets: 8, min: 20 }, o);
  const type = (o) => H.workoutRecord(null, log(o)).type;
  check('stretches, a Pilates mat, balance, the indoor circuit and a flare day\'s gentle moves too', type({ kind: 'flow', tier: 'M-2' }) === 'stretching' && type({ planned: 0, doneSets: 0 }) === 'stretching' && type({ kind: 'flow', tier: 'P-1' }) === 'pilates' && type({ kind: 'balance', tier: 'B-1' }) === 'other_workout' && type({ kind: 'walk', tier: 'W-3' }) === 'other_workout');
  const { readFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  const { root } = await import('./lib.mjs');
  const java = readFileSync(join(root, 'android/src/com/shadowsdistant/gradienthealth/HealthBridge.java'), 'utf8');
  const names = /EXERCISE_NAMES = \{([^}]+)\}/.exec(java)[1].match(/"([^"]+)"/g).map((x) => x.slice(1, -1));
  const used = ['strength_training', 'high_intensity_interval_training', 'walking', 'stretching', 'yoga', 'pilates', 'calisthenics', 'other_workout'];
  check('every name is one the Android side knows', used.every((n) => names.includes(n)));
  check('told in minutes, not sets', /^\d+ min in Gradient Health$/.test(types.walk.notes), types.walk.notes);
  // Its times: as long as the workout took, however late it was checked in.
  const x = upTo('walk', { breath: 'easy', minutes: 25 });
  const e = play(x.S, x.d, () => ({}), { late: 9 * 3600000 });
  const r = H.workoutRecord(x.S, e);
  check('checked in 9 hours later, it\'s written with the time it took', !!r && Math.round((r.end - r.start) / MIN) === 25, r && (r.end - r.start) / MIN);
  const none = upTo('intervals');
  check('one skipped from end to end isn\'t written at all', H.workoutRecord(none.S, play(none.S, none.d, skip())) === null);
  // Read back, this app's own walk isn't counted again, and ticks no other walk.
  const day = x.d;
  x.S.health.days[day] = { exercise: [{ typeName: 'walking', minutes: 25, start: r ? r.start : 0, fromApp: true }, { typeName: 'walking', minutes: 25, start: r ? r.start : 0, fromApp: true }] };
  check('read back (from the app and from a watch), the walk counts once', K.aerobic(x.S, day).days[day] === 25, K.aerobic(x.S, day).days);
  x.S.health.days[day + 1] = { exercise: [{ typeName: 'walking', minutes: 25, start: 0, fromApp: true }] };
  check('and doesn\'t tick a light day\'s walk', !B.autoWalk(x.S, day + 1));
  x.S.health.days[day + 1] = { exercise: [{ typeName: 'walking', minutes: 25, start: 0, fromApp: false }] };
  check('another app\'s walk still does', !!B.autoWalk(x.S, day + 1));
}

done();
