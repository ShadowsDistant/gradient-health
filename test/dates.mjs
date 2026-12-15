// The calendar moving under the app: the day's start on the nights the clocks change (several time
// zones), the week that holds the turn of the year, a leap day, a workout that runs past the start
// of the next day, a phone that changes time zone mid-plan (a day gained or lost, a workout dated
// tomorrow), a day that starts at midnight (and midnight striking mid-workout on New Year's Eve),
// and a night's sleep that ends before the day starts.
// Usage: node test/dates.mjs (it sets the time zones it needs itself)
import { load, check, section, done } from './lib.mjs';

// Node reads TZ again whenever it's set, so one run can stand in several places.
const zone = (tz) => { process.env.TZ = tz; };
zone('America/New_York');

const GH = load('src/data/moves.js', 'src/data/moves-access.js', 'src/engine/pose.js', 'src/brain.js', 'src/access.js', 'src/planweek.js', 'src/health.js', 'src/food.js', 'src/activity.js', 'src/store.js', 'src/achievements.js', 'src/customplan.js', 'src/notify.js');
const B = GH.brain, N = GH.notify;
const HOUR = 3600000, MIN = 60000;
const ymd = (d) => B.dayStr(d);
const day = (s) => B.dayFromStr(s);
// A time on the wall clock of the zone in force.
const wall = (s, h, m = 0) => { const [y, mo, d] = s.split('-').map(Number); return new Date(y, mo - 1, d, h, m).getTime(); };

const USER = { goals: ['abs', 'arms', 'chest', 'legs'], experience: 'onoff', days: 4, minutes: 25, age: 34, units: 'lb', weightKg: 70, equipment: { db: [10, 15], band: true, chair: true, wall: true, towel: true }, name: 'Alex' };
const person = (start, extra) => B.newState(Object.assign({}, USER, extra || {}), { pushups: 18, plankSec: 55, curlL: 12, curlR: 15 }, start);
function finish(S, now) {
  for (let g = 0; S.active && S.active.idx < S.active.steps.length && g < 800; g++) {
    const st = S.active.steps[S.active.idx];
    B.completeStep(S, st.kind === 'test' ? { value: 12 } : {});
    if (st.askRir) B.setRir(S, st.item, '12');
  }
  return B.finishWorkout(S, { rating: 'right', now });
}
function workout(S, d, hour = 18) {
  const t0 = N.local(d, hour * 60);
  if (B.startWorkout(S, d, { now: t0 }).error) return false;
  finish(S, t0 + 24 * MIN);
  return true;
}
// Every planned day done from `from` to `to`.
function train(S, from, to) {
  for (let d = from; d <= to; d++) {
    const p = B.todayPlan(S, d);
    if (p.type === 'workout') workout(S, d);
    else if (p.type === 'light') { B.logLight(S, d, 'walk', true); B.logLight(S, d, 'mobility', true); }
  }
}

/* ------------------------------------------------------------------ the day's start */
section('The day starts at its hour by the clock, also on the nights the clocks change');
// What the day should be, worked out apart from the app: the zone's own date and hour at that
// moment (Intl), a day earlier before the day's start.
function expected(ts, tz, roll) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ts)).map((x) => [x.type, x.value]));
  return day(`${p.year}-${p.month}-${p.day}`) - (Number(p.hour) < roll ? 1 : 0);
}
// [zone, the night its clocks go forward, the night they go back] (none for a zone without them).
const ZONES = [
  ['America/New_York', '2027-03-14', '2026-11-01'],
  ['Europe/London', '2027-03-28', '2026-10-25'],
  ['Australia/Sydney', '2026-10-04', '2027-04-04'],
  ['Australia/Lord_Howe', '2026-10-04', '2027-04-04'], // half an hour's change
  ['America/Santiago', '2026-09-06', '2027-04-04'], // changes at midnight
  ['Asia/Kolkata', null, null],
  ['Asia/Tokyo', null, null],
  ['Pacific/Kiritimati', null, null], // UTC+14
];
for (const [tz, fwd, back] of ZONES) {
  zone(tz);
  const bad = [];
  let steps = 0;
  for (const night of [fwd, back, '2026-12-31', '2028-02-29'].filter(Boolean)) {
    const from = Date.UTC(...night.split('-').map((x, i) => (i === 1 ? Number(x) - 1 : Number(x)))) - 36 * HOUR;
    for (const roll of [0, 2, 4, 6]) {
      let last = -Infinity;
      for (let t = from; t <= from + 84 * HOUR; t += 10 * MIN) {
        const d = B.dayOf(t, roll), want = expected(t, tz, roll);
        steps++;
        if (d !== want) bad.push(`${new Date(t).toString().slice(0, 33)} roll ${roll}: ${ymd(d)}, not ${ymd(want)}`);
        if (d < last) bad.push(`${new Date(t).toString().slice(0, 33)} roll ${roll}: the day went back`);
        last = d;
      }
    }
  }
  check(`${tz}: every ten minutes around ${[fwd, back].filter(Boolean).join(' and ') || 'the new year'}, the turn of the year and a leap day (${steps} times, day starts 0, 2, 4, 6)`, !bad.length, bad.slice(0, 4));
}
zone('America/New_York');
check('New York, the clocks going forward: 3:59 am is still the day before, 4:00 am is the new day (it was 5:00)', ymd(B.dayOf(wall('2027-03-14', 3, 59), 4)) === '2027-03-13' && ymd(B.dayOf(wall('2027-03-14', 4, 0), 4)) === '2027-03-14' && ymd(B.dayOf(wall('2027-03-14', 4, 30), 4)) === '2027-03-14');
check('and going back: 3:30 am is still the day before (it was the new day from 3:00)', ymd(B.dayOf(wall('2026-11-01', 3, 30), 4)) === '2026-10-31' && ymd(B.dayOf(wall('2026-11-01', 4, 0), 4)) === '2026-11-01');
check('no day start given: 4 am', B.dayOf(wall('2026-12-15', 3, 59)) === day('2026-12-14') && B.dayOf(wall('2026-12-15', 4, 0)) === day('2026-12-15'));
check('the first of a month before the day starts is the last of the month before, and of the year', ymd(B.dayOf(wall('2027-01-01', 2, 0), 4)) === '2026-12-31' && ymd(B.dayOf(wall('2027-03-01', 0, 30), 4)) === '2027-02-28' && ymd(B.dayOf(wall('2028-03-01', 0, 30), 4)) === '2028-02-29');
check('a reminder at 6 pm is at 6 pm on those days too, on the day it\'s for', [day('2027-03-14'), day('2026-11-01'), day('2027-01-01')].every((d) => { const t = N.local(d, 18 * 60); return new Date(t).getHours() === 18 && B.dayOf(t, 4) === d; }));

/* ------------------------------------------------------------------ the turn of the year */
section('The week that holds the turn of the year');
const MON = day('2026-12-28'), NYD = day('2027-01-01');
check('Dec 28, 2026 is a Monday, and its week runs to Sunday Jan 3', B.weekday(MON) === 0 && [0, 1, 2, 3, 4, 5, 6].every((i) => B.weekStart(MON + i) === MON) && B.weekStart(day('2027-01-04')) === MON + 7 && B.weekStart(MON - 1) === MON - 7);
check('New Year\'s Day 2027 is a Friday; days read "Thu, Dec 31" and "Fri, Jan 1"', B.weekday(NYD) === 4 && B.fmtDay(NYD - 1) === 'Thu, Dec 31' && B.fmtDay(NYD) === 'Fri, Jan 1' && B.fmtDay(NYD, false) === 'Jan 1');
check('a leap day is a day like any other: Tue, Feb 29, 2028, then Wed, Mar 1', B.fmtDay(day('2028-02-29')) === 'Tue, Feb 29' && day('2028-03-01') - day('2028-02-28') === 2 && B.fmtDay(day('2028-03-01')) === 'Wed, Mar 1' && ymd(day('2028-02-29')) === '2028-02-29');
{
  const S = person(MON - 35);
  train(S, MON - 35, NYD - 1);
  const before = B.calendar(S, NYD - 1).streak;
  const plan = B.todayPlan(S, NYD);
  check('New Year\'s Day is planned like any Friday (a workout day for this person)', plan.type === 'workout', plan.type);
  const w = GH.planWeek(S, NYD);
  check('Plan\'s week on Jan 1 is Mon Dec 28 to Sun Jan 3, today marked', w.ws === MON && w.days.length === 7 && w.days[0].date === 'Mon, Dec 28' && w.days[6].date === 'Sun, Jan 3' && w.days[4].kind === 'today' && w.days.slice(0, 4).every((x) => x.kind === 'done' || x.kind === 'light' || x.kind === 'rest'), w.days.map((x) => `${x.date}: ${x.kind}`));
  train(S, NYD, day('2027-01-10'));
  const cal = B.calendar(S, day('2027-01-10'));
  check('the daily streak carries over the year, a day at a time', before.current === 39 && B.calendar(S, NYD).streak.current === before.current + 1 && cal.streak.current === before.current + 10, [before.current, B.calendar(S, NYD).streak.current, cal.streak.current]);
  check('so does the weekly one: seven weeks done, six of them over', cal.streak.weekly === 6 && Object.keys(cal.weeks).length === 7 && cal.weeks[MON].allDone && cal.weeks[MON].sessions.length === 4, cal.streak);
  const sets = B.weeklySets(S, day('2027-01-03'));
  check('this week\'s sets count the days on both sides of it', B.GROUPS.every((g) => sets[g] && sets[g].done > 0 && sets[g].done === sets[g].target), JSON.stringify(sets).slice(0, 300));
  const A = GH.achievements;
  A.check(S, day('2027-01-10'), 'test', {});
  check('a workout on Jan 1 earns Fresh start, dated that day', S.achievements.earned.newYear && ymd(S.achievements.earned.newYear.day) === '2027-01-01', S.achievements.earned.newYear);
  S.profile.prefs.notify.on = true;
  const items = N.plan(S, N.local(day('2026-12-31'), 9 * 60), {});
  check('reminders planned on Dec 31 reach into January in order', items.length >= 2 && items.every((x, i) => i === 0 || x.at > items[i - 1].at) && items.some((x) => B.dayOf(x.at, 4) >= NYD), items.map((x) => `${x.id} ${new Date(x.at).toString().slice(4, 21)}`));
}

/* ------------------------------------------------------------------ a workout past the day's start */
section('A workout that runs past the start of the next day');
{
  const S = person(MON - 35);
  train(S, MON - 35, MON - 1);
  // Monday's workout, started at 3:50 am on Tuesday's date (still Monday: the day starts at 4).
  const t0 = wall('2026-12-29', 3, 50), t1 = wall('2026-12-29', 4, 25);
  check('3:50 am is still Monday; 4:25 am is Tuesday', B.dayOf(t0, 4) === MON && B.dayOf(t1, 4) === MON + 1);
  B.startWorkout(S, B.dayOf(t0, 4), { now: t0 });
  const during = B.todayPlan(S, B.dayOf(t1, 4));
  check('with it still going at 4:25, the new day has its own plan (Tuesday\'s workout), not Monday\'s', S.active.day === MON && during.type === 'workout');
  S.profile.prefs.notify.on = true;
  const mid = N.plan(S, t1, {});
  check('and Tuesday\'s reminder isn\'t held back by Monday\'s workout still going', mid.some((x) => x.id === `workout:${MON + 1}`), mid.map((x) => x.id));
  finish(S, t1);
  const l = S.log.filter((x) => x.type === 'workout').pop();
  check('finished at 4:25, it\'s Monday\'s workout: logged on the day it started', l.day === MON && l.startedAt === t0 && l.endedAt === t1);
  const cal = B.calendar(S, MON + 1);
  check('Monday is done, Tuesday is still to do, and the streak counts Monday once', cal.days[MON].done && B.todayPlan(S, MON).type === 'done' && B.todayPlan(S, MON + 1).type === 'workout' && cal.streak.current === 36, cal.streak);
  check('Tuesday\'s can be started and done the same day', workout(S, MON + 1) && B.calendar(S, MON + 1).streak.current === 37);
}

/* ------------------------------------------------------------------ a time zone change */
section('A phone that changes time zone mid-plan');
{
  // Tuesday 8 pm in New York is Wednesday 10 am in Tokyo: the same moment, two days.
  const t = wall('2026-12-29', 20, 0);
  zone('Asia/Tokyo');
  const east = B.dayOf(t, 4);
  zone('America/New_York');
  check('the same moment is the next day further east', B.dayOf(t, 4) === MON + 1 && east === MON + 2);

  // Flying east: the day jumps ahead. Tuesday's workout, done in New York, is yesterday's in Tokyo.
  const S = person(MON - 35);
  train(S, MON - 35, MON + 1);
  const calE = B.calendar(S, east);
  check('a day gained: yesterday\'s workout stays done, today is planned as usual, the streak holds', calE.days[MON + 1].done && ['light', 'rest', 'workout'].includes(B.todayPlan(S, east).type) && calE.streak.current === B.calendar(S, MON + 1).streak.current, calE.streak);

  // Flying west: a workout done on Wednesday (Tokyo), and the phone says it's Tuesday again.
  const W = person(MON - 35);
  train(W, MON - 35, MON);
  const wed = MON + 2;
  workout(W, wed); // (a light day for this person: the workout takes the week's next one)
  const today = MON + 1;
  let threw = null, cal = null, week = null, plan = null, items = null;
  try {
    cal = B.calendar(W, today);
    plan = B.todayPlan(W, today);
    week = GH.planWeek(W, today);
    W.profile.prefs.notify.on = true;
    items = N.plan(W, N.local(today, 12 * 60), {});
    B.weeklySets(W, today);
    GH.achievements.check(W, today, 'test', {});
  } catch (e) { threw = e.stack; }
  check('a day lost, with a workout dated tomorrow: nothing breaks', !threw && !!cal && !!week && Array.isArray(items), threw);
  check('tomorrow\'s workout isn\'t in the streak yet, and is once tomorrow comes (once, not twice)', cal && cal.streak.current === B.calendar(W, MON).streak.current && B.calendar(W, wed).streak.current >= cal.streak.current + 1 && W.log.filter((l) => l.type === 'workout' && l.day === wed).length === 1, cal && cal.streak);
  check('Plan shows it done on its day, and no reminder is planned for it', week && week.days[2].kind === 'done' && items && !items.some((x) => x.id === `workout:${wed}`), week && week.days.map((x) => `${x.date}: ${x.kind}`));
}

/* ------------------------------------------------------------------ a day that starts at midnight */
section('A day that starts at midnight');
{
  const S = person(MON - 35, { where: 'both' });
  S.profile.prefs.rollHour = 0;
  S.profile.gym = B.gymPreset('basic', 'lb');
  const today = day('2026-12-30');
  B.setPlace(S, today - 1, 'home');
  B.setPlace(S, today, 'gym');
  const realNow = Date.now;
  Date.now = () => wall('2026-12-30', 1, 0); // 1 am: already today when the day starts at midnight
  let load = null;
  try { load = B.loadInfo(S, GH.moves.MOVES.bench_bb); } finally { Date.now = realNow; }
  check('at 1 am a move\'s weight is for today\'s place (the gym), not yesterday\'s: hour 0 is an answer, not none', B.dayOf(wall('2026-12-30', 1, 0), 0) === today && !!load && load.key != null && !B.loadInfo(S, GH.moves.MOVES.bench_bb, today - 1), load);
}
{
  // Midnight strikes mid-workout on New Year's Eve: started 11:40 pm on Thursday Dec 31 (a workout
  // day for this person), finished 12:15 am on Friday Jan 1, which is a workout day too.
  const S = person(MON - 35);
  S.profile.prefs.rollHour = 0;
  train(S, MON - 35, NYD - 2);
  const t0 = wall('2026-12-31', 23, 40), t1 = wall('2027-01-01', 0, 15);
  const eve = B.dayOf(t0, 0), now = B.dayOf(t1, 0);
  check('11:40 pm is Dec 31 and 12:15 am is Jan 1, both workout days', eve === NYD - 1 && now === NYD && B.todayPlan(S, eve).type === 'workout' && B.todayPlan(S, now).type === 'workout');
  const before = B.calendar(S, NYD - 2).streak.current;
  B.startWorkout(S, eve, { now: t0 });
  S.profile.prefs.notify.on = true;
  const mid = N.plan(S, t1, {});
  check('at 12:15, with it still going, New Year\'s Day has its own workout and its reminder', S.active.day === eve && B.todayPlan(S, now).type === 'workout' && mid.some((x) => x.id === `workout:${now}`), mid.map((x) => x.id));
  finish(S, t1);
  const l = S.log.filter((x) => x.type === 'workout').pop();
  check('finished at 12:15, it\'s logged on Dec 31, the day it started, and New Year\'s Eve is done', l.day === eve && l.startedAt === t0 && l.endedAt === t1 && B.todayPlan(S, eve).type === 'done' && B.calendar(S, now).streak.current === before + 1, [ymd(l.day), B.calendar(S, now).streak]);
  GH.achievements.check(S, now, 'test', {});
  check('it\'s a Night owl\'s (started after 9 pm), and not Fresh start: that one was last year\'s', !!S.achievements.earned.nightOwl && !S.achievements.earned.newYear, Object.keys(S.achievements.earned));
  check('New Year\'s Day\'s own workout is done the same day, and earns Fresh start', workout(S, now) && B.calendar(S, now).streak.current === before + 2 && (GH.achievements.check(S, now, 'test', {}), !!S.achievements.earned.newYear && S.achievements.earned.newYear.day === now));
}

/* ------------------------------------------------------------------ a night's sleep */
section('A night\'s sleep counts toward the morning it ended, by the calendar');
{
  const iso = (t) => new Date(t).toISOString();
  const read = (S, sleep, now) => GH.health.ingest(S, { ok: true, from: iso(now - 5 * 24 * HOUR), to: iso(now), steps: [], sleep, weight: [], height: [], bodyFat: [], restingHr: [], hrv: [], exercise: [], heartRate: [], activeKcal: [], distance: [], nutrition: [], errors: {} }, now);
  const D = day('2026-12-15');
  // An early riser: asleep 7:30 pm to 3:30 am, three nights running.
  let S = person(D - 20);
  S.health.status = 'granted';
  read(S, [0, 1, 2].map((i) => ({ start: iso(wall(ymd(D - 3 + i), 19, 30)), end: iso(wall(ymd(D - 2 + i), 3, 30)), asleepMin: 465 })), wall('2026-12-15', 9, 0));
  const nights = [D - 3, D - 2, D - 1, D].map((d) => (S.health.days[d] && S.health.days[d].sleepMin) || 0);
  check('up at 3:30, before the day starts at 4: each night is on the morning it ended (it was on the day before)', nights.join() === '0,465,465,465', nights);
  check('with its bed and wake times', S.health.days[D].wake === wall('2026-12-15', 3, 30) && S.health.days[D].bed === wall('2026-12-14', 19, 30));
  // A broken night, as a watch records it: 11 pm to 2 am, up for 40 minutes, then 2:40 to 7 am.
  S = person(D - 20);
  S.health.status = 'granted';
  read(S, [
    { start: iso(wall('2026-12-13', 23, 0)), end: iso(wall('2026-12-14', 7, 0)), asleepMin: 450 },
    { start: iso(wall('2026-12-14', 23, 0)), end: iso(wall('2026-12-15', 2, 0)), asleepMin: 170 },
    { start: iso(wall('2026-12-15', 2, 40)), end: iso(wall('2026-12-15', 7, 0)), asleepMin: 250 },
  ], wall('2026-12-15', 9, 0));
  check('a night in two parts, the first over by 2 am, is one night on that morning: 7 h there, 7.5 h the day before (it was 4 h 10 and 10 h 20)', S.health.days[D].sleepMin === 420 && S.health.days[D - 1].sleepMin === 450, [S.health.days[D - 1].sleepMin, S.health.days[D].sleepMin]);
  check('its longer part gives the bed and wake times', S.health.days[D].bed === wall('2026-12-15', 2, 40) && S.health.days[D].wake === wall('2026-12-15', 7, 0));
  // Read again at 3:45 am, before the day starts: the night that just ended is already on its morning.
  S = person(D - 20);
  S.health.status = 'granted';
  read(S, [{ start: iso(wall('2026-12-14', 19, 30)), end: iso(wall('2026-12-15', 3, 30)), asleepMin: 465 }], wall('2026-12-15', 3, 45));
  check('read at 3:45 am, that night is on today\'s date, ready for when the day starts', B.dayOf(wall('2026-12-15', 3, 45), 4) === D - 1 && S.health.days[D] && S.health.days[D].sleepMin === 465 && !(S.health.days[D - 1] && S.health.days[D - 1].sleepMin));
}

done();
