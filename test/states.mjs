// States the app may be handed at launch: saved by an old version, thin, or bent (a move that no
// longer exists in the history, in a ladder's progress or in a plan of your own; a workout left
// unfinished days ago; records with holes in them). Each one is loaded through the store's own
// load(), and then everything the tabs work out from a state is run on it: the calendar and today's
// session, the week, the body map's sets, insights, the coach's notes, badges, reminders, food,
// health, activities, a whole workout started and finished, and a backup made and read back.
import { load, check, section, done } from './lib.mjs';

const ls = new Map();
globalThis.localStorage = { getItem: (k) => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => ls.set(k, String(v)), removeItem: (k) => ls.delete(k), key: (i) => [...ls.keys()][i], get length() { return ls.size; } };
const GH = load('src/data/moves.js', 'src/data/moves-access.js', 'src/engine/pose.js', 'src/brain.js', 'src/access.js', 'src/planweek.js', 'src/body.js', 'src/health.js', 'src/food.js', 'src/activity.js', 'src/insights.js', 'src/coach.js', 'src/chats.js', 'src/spend.js', 'src/store.js', 'src/achievements.js', 'src/customplan.js', 'src/notify.js');
const B = GH.brain, store = GH.store;
const D = B.dayFromStr('2026-12-15'), NOW = D * B.DAY_MS + 12 * 3600000;
const realNow = Date.now;
Date.now = () => NOW; // the day the states below are written around

const USER = { goals: ['abs', 'arms', 'chest', 'legs'], experience: 'onoff', days: 4, minutes: 25, age: 30, units: 'lb', weightKg: 70, equipment: { db: [10, 15], chair: true, wall: true }, name: 'Alex' };
const copy = (x) => JSON.parse(JSON.stringify(x));
function run(S, d) {
  if (B.startWorkout(S, d, { now: d * B.DAY_MS + 18 * 3600000 }).error) return false;
  for (let g = 0; S.active && S.active.idx < S.active.steps.length && g < 800; g++) {
    const st = S.active.steps[S.active.idx];
    B.completeStep(S, st.kind === 'test' ? { value: 10 } : {});
    if (st.askRir) B.setRir(S, st.item, '12');
  }
  return !!B.finishWorkout(S, { rating: 'right', now: d * B.DAY_MS + 19 * 3600000 });
}
const fresh = () => copy(B.newState(USER, { pushups: 18, plankSec: 55 }, D - 20));
const trained = (() => { const S = B.newState(USER, { pushups: 18, plankSec: 55 }, D - 20); for (let d = D - 20; d < D; d++) if (B.todayPlan(S, d).type === 'workout') run(S, d); return copy(S); })();
const logged = () => copy(trained);
const workouts = (S) => S.log.filter((l) => l.type === 'workout');

// Everything the tabs work out from a state; what threw, by name.
function everything(S) {
  const out = [];
  const tryIt = (name, fn) => { try { fn(); } catch (e) { out.push(`${name}: ${e.message} (${String((e.stack || '').split('\n')[1] || '').trim().slice(0, 90)})`); } };
  let cal = null;
  tryIt('the calendar', () => { cal = B.calendar(S, D); });
  tryIt('today\'s session', () => { const tp = B.todayPlan(S, D, cal); if (tp.type === 'workout') B.buildSession(S, D, tp.tpl, { cal }); });
  tryIt('the week', () => { const w = GH.planWeek(S, D); for (const x of w.days.concat(w.next ? w.next.days : [])) { void x.session; void x.title; } });
  tryIt('the week\'s sets', () => B.weeklySets(S, D));
  tryIt('readiness', () => B.readiness(S, D));
  tryIt('the body map', () => GH.body.sets(S, D - 60, D));
  tryIt('insights', () => GH.insights.all(S, D));
  tryIt('the coach\'s notes', () => { if (GH.coach.report) GH.coach.report(S, D); if (GH.coach.today) GH.coach.today(S, D); });
  tryIt('badges', () => { GH.achievements.check(S, D, 'test', {}); GH.achievements.evaluate(S, D); GH.achievements.summary(S, D); });
  tryIt('reminders', () => { S.profile.prefs.notify.on = true; GH.notify.plan(S, NOW, {}); });
  tryIt('food', () => { GH.food.targets(S, D); GH.food.totals(S, D); GH.food.byMeal(S, D); });
  tryIt('health', () => { for (const k of Object.keys(GH.health.METRICS)) { GH.health.history(S, k, D - 30, D); GH.health.value(S, k, D); } });
  tryIt('activities', () => GH.activity.list(S));
  tryIt('a workout, start to finish', () => { const T = store.migrate(copy(S)); T.active = null; if (T.profile.onboarded && T.profile.startDay != null && T.profile.startDay <= D && T.profile.workouts !== false) { run(T, D); B.calendar(T, D); } });
  tryIt('a backup, made and read back', () => { const r = store.importJson(store.exportJson(S)); if (!r.ok) throw new Error(r.error); });
  return out;
}
// The state as the app would load it (null when it isn't one, which starts set-up), then all of the above.
// (`also`: what else must be true of it as loaded, asked before anything is run on it.)
function loaded(raw, also) {
  ls.clear();
  ls.set(store.KEY, JSON.stringify(raw));
  let S = null;
  try { S = store.load(); } catch (e) { return { S: null, threw: [`loading: ${e.message}`], also: false }; }
  const ok = !also || !!(S && also(S));
  return { S, threw: S ? everything(S) : [], also: ok };
}
const fine = (name, raw, also) => { const r = loaded(raw, also); check(name, !!r.S && !r.threw.length && r.also, r.threw.length ? r.threw : r.S ? 'loaded, but not as expected' : 'not taken for a state'); return r.S; };

section('Thin and old states');
fine('a state as this version saves it', fresh());
fine('the thinnest state that counts as one: a profile, events, a log and progress', { profile: { onboarded: true, goals: ['abs'], days: 3, minutes: 20, startDay: D - 10 }, events: [], log: [], prog: {} }, (S) => S.profile.prefs.rollHour === 4 && S.profile.prefs.notify.on === false && S.health.days && Array.isArray(S.activities));
fine('no goals, days or minutes', { profile: { onboarded: true, startDay: D - 10 }, events: [], log: [], prog: {} });
fine('a goal this version doesn\'t know', { profile: { onboarded: true, goals: ['nothing-known'], days: 3, minutes: 20, startDay: D - 10 }, events: [], log: [], prog: {} });
fine('set up, with no start day', { profile: { onboarded: true, goals: [], days: 3, minutes: 20, startDay: null }, events: [], log: [], prog: {} });
fine('not set up yet', { profile: { onboarded: false }, events: [], log: [], prog: {} });
{ const S = fresh(); delete S.profile.equipment; delete S.profile.prefs; delete S.vol; delete S.catchup; delete S.seen; delete S.feel; delete S.health; delete S.ai; fine('1.0\'s: no equipment, settings, volumes, catch-up, health or AI records', S, (L) => B.GROUPS.every((g) => typeof L.vol[g] === 'number')); }
{ const S = fresh(); S.profile.startDay = D + 3; fine('a plan that starts in three days', S); }
{ const S = fresh(); S.profile.startDay = D - 2000; fine('started five years ago, nothing logged since', S); }
check('a file that isn\'t a state at all starts set-up (nothing is thrown)', [{ profile: 'me' }, { profile: {}, events: [], log: [] }, [], 'x', null].every((raw) => { const r = loaded(raw); return r.S === null && !r.threw.length; }));

section('Moves that no longer exist');
{ const S = logged(); for (const l of workouts(S)) for (const it of l.items) it.moveId = 'move_that_is_gone'; fine('a history of a move that\'s gone', S, (L) => workouts(L).length === workouts(trained).length && B.calendar(L, D).streak.best > 0); }
{ const S = logged(); S.prog.push = { rung: 'gone', reps: 'many' }; S.prog.madeUp = { rung: 'x' }; S.excluded = ['gone', 'push_std']; S.pain = { knee: D + 5, tail: 3 }; fine('progress on a rung and a ladder that are gone, a move left out that is too', S, (L) => !L.prog.madeUp && GH.moves.MOVES[L.prog.push.rung] && L.excluded.join() === 'push_std' && !('tail' in L.pain)); }
{ const S = logged(); S.activePlan = 'abc123'; S.customPlans = [{ id: 'abc123', name: 'Mine', days: [{ name: 'A', items: [{ moveId: 'move_that_is_gone', sets: 3, reps: 10 }, { moveId: 'push_std', sets: 3, reps: 10 }] }, { name: 'B', items: [{ moveId: 'also_gone', sets: 2, reps: 8 }] }] }]; S.events.push({ type: 'plan', day: D - 3, id: 'abc123', n: 2 }); fine('a plan of your own with moves that are gone, in use', S); }
{ const S = logged(); S.activePlan = 'abc123'; S.customPlans = []; S.events.push({ type: 'plan', day: D - 3, id: 'abc123', n: 2 }); fine('the plan in use deleted, its switch still in the history', S, (L) => L.activePlan === null); }
{
  const S = logged();
  const T = B.newState(USER, null, D - 20);
  B.startWorkout(T, D - 4, { now: (D - 4) * B.DAY_MS + 18 * 3600000 });
  B.completeStep(T, {});
  S.active = copy(T.active);
  const L = fine('a workout left unfinished four days ago is still there to pick up', S, (X) => !!X.active && X.active.day === D - 4 && X.active.idx === 1);
  for (let g = 0; L && L.active && L.active.idx < L.active.steps.length && g < 800; g++) { const st = L.active.steps[L.active.idx]; B.completeStep(L, st.kind === 'test' ? { value: 10 } : {}); if (st.askRir) B.setRir(L, st.item, '12'); }
  const res = L && B.finishWorkout(L, { rating: 'right', now: NOW });
  check('and finishes as the workout of the day it started on', !!res && workouts(L).some((l) => l.day === D - 4) && !workouts(L).some((l) => l.day === D) && B.todayPlan(L, D).type !== 'done', res && Object.keys(res));
  S.active.session.items[0].moveId = 'move_that_is_gone';
  fine('one with a move that\'s gone can\'t be picked up, so it goes', S, (X) => X.active === null);
}

section('Records with holes in them');
{ const S = logged(); for (const l of workouts(S)) { delete l.startedAt; delete l.endedAt; delete l.pct; delete l.planned; delete l.doneSets; delete l.title; delete l.phase; delete l.lines; for (const it of l.items) { delete it.group; delete it.fam; } } fine('workouts logged without times, titles, groups or families', S); }
{ const S = logged(); for (const l of workouts(S)) l.items = []; fine('workouts with nothing in them', S); }
{ const S = logged(); S.weights = [{ day: D - 3, kg: 70 }, { day: D - 1, kg: 69.5, src: 'hc' }, { day: D + 4, kg: 71 }]; S.measurements = [{ day: D - 2 }, { day: D - 1, waist: 80, armL: 'big' }]; S.protein = { [D]: [30, 20], [D - 1]: [] }; fine('a weigh-in dated next week, measurements half filled in', S); }
{ const S = logged(); S.health = { status: 'granted', lastSync: NOW - 400 * B.DAY_MS, days: { [D - 1]: { steps: 'many', sleepMin: -5, bed: 1, wake: 0 }, [D]: {} }, hc: { [D]: null }, manual: [] }; fine('health records with nonsense in them', S); }
{ const S = logged(); S.food = { days: { [D]: [{ name: 'x' }, { kcal: 'lots' }, { name: 'ok', kcal: 100, t: NOW, meal: 'brunch' }] }, custom: [null, { name: 'bar' }], saved: [{ id: 1 }], recent: [null], favs: 'yes' }; S.profile.food = { mode: 'full' }; fine('food logs with holes', S); }
{ const S = logged(); S.ai = { enabled: true, chats: [{ id: 'c1', msgs: [{ role: 'user' }] }], reports: [null, { week: 'soon' }], spend: { days: 5 } }; fine('AI records with holes', S); }
{ const S = logged(); S.achievements = { earned: { firstWorkout: null, madeUp: { day: 1 }, streak7: { day: 'x', at: 'y' } }, events: 7, seenAt: 'never' }; fine('badges with holes', S); }
{ const S = logged(); S.activities = [{ id: 'a1', start: NOW - B.DAY_MS, type: 'run' }, { id: 'a2', start: NOW - 2 * B.DAY_MS, type: 'teleport', track: 'x', distanceM: 'far' }]; fine('activities with no end, no track, a kind nobody knows', S); }

Date.now = realNow;
done();
