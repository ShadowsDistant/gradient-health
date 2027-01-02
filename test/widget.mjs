// Home-screen widgets: the snapshot the page hands Android (src/widget.js, GH.widget.snapshot) on
// seeded states, and what Android makes of it (WidgetLogic.java and WidgetData.java, run on this
// machine's JVM through test/java/WidgetLogicTest.java).
// - the snapshot: its shape, the right days, done states, a workout that's missed moving on as it does
//   in the app (each day's entry is what a snapshot made on that day says), a plan of your own, rest
//   and light days, workouts off, no plan yet, a plan with nothing ahead, the year's end, the hour a
//   day starts, the look, and what changes its key;
// - Android's side: its day is the page's in any time zone and at any day start, the next day starts
//   when it says, and the words ("Today · 20 min" over "Arms and abs", "Tomorrow", "Thu", "Done today",
//   "Open to refresh" past the 14 days), with a snapshot that isn't right refused or cut down;
// - the Android sources: every resource the code asks for by name is there (the build has no R
//   class), layouts hold only what a home screen can draw, the receivers aren't exported, pending
//   intents are immutable, and the snapshot stays out of backups.
// Usage: node test/widget.mjs (any time zone). The JVM part needs javac and java (it says so when
// they're missing); the JSON checks also need the framework jar scripts/build-apk.sh downloads
// (ANDROID_ALL_JAR, or its cache), and say so when it isn't there.
import { readFileSync, readdirSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir, homedir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { load, check, section, done, root } from './lib.mjs';

const GH = load('src/data/moves.js', 'src/data/moves-access.js', 'src/engine/pose.js', 'src/brain.js', 'src/access.js', 'src/planweek.js', 'src/health.js', 'src/activity.js', 'src/achievements.js', 'src/customplan.js', 'src/store.js', 'src/widget.js');
const B = GH.brain;
const W = GH.widget;
const C = GH.customPlan;
const DAY = 86400000, HOUR = 3600000;
const read = (f) => readFileSync(join(root, f), 'utf8');

// A Monday, with four workouts a week (Mon, Tue, Thu, Fri) and light days between.
const MON = B.dayFromStr('2026-10-12');
const USER = { goals: ['abs', 'arms', 'chest', 'legs'], experience: 'onoff', days: 4, minutes: 25, age: 34, units: 'lb', weightKg: 70, equipment: { db: [10, 15], band: true, chair: true, wall: true, towel: true } };
// Day d at h:m, local time.
const at = (d, h, m = 0) => { const x = new Date(d * DAY); return new Date(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate(), h, m).getTime(); };
function workout(S, day, hour = 18) {
  const t0 = at(day, hour);
  const r = B.startWorkout(S, day, { now: t0 });
  if (r.error) return false;
  for (let g = 0; S.active && S.active.idx < S.active.steps.length && g < 800; g++) {
    const st = S.active.steps[S.active.idx];
    B.completeStep(S, st.kind === 'test' ? { value: 12 } : {});
    if (st.askRir) B.setRir(S, st.item, '12');
  }
  B.finishWorkout(S, { rating: 'right', now: t0 + 24 * 60000 });
  return true;
}
// Someone four weeks in who trains on plan (o.profile: changes to the answers; o.today: the Monday
// their history runs up to).
function person(o = {}) {
  const today = o.today != null ? o.today : MON;
  const start = today - 28;
  const S = B.newState(Object.assign({}, USER, o.profile || {}), { pushups: 18, plankSec: 55, curlL: 12, curlR: 15 }, start);
  S.profile.onboarded = true;
  for (let d = start; d < today; d++) if (B.todayPlan(S, d).type === 'workout') workout(S, d);
  return S;
}
const MARKS = /^[dLwlrmf-]{7}$/;
const KINDS = ['workout', 'done', 'light', 'rest', 'none'];
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/* ------------------------------------------------------------------ the snapshot */
section('The snapshot');
const S0 = person();
const snap0 = W.snapshot(S0, at(MON, 9));
{
  const s = snap0;
  check('version 1, a plan, from today, with the day\'s start, the units and the frosted look', s.v === 1 && s.state === 'ok' && s.from === MON && s.roll === 4 && s.units === 'lb' && s.look === 'frosted' && s.at === at(MON, 9), Object.assign({}, s, { days: undefined }));
  check('14 days', s.days.length === 14 && W.DAYS === 14, s.days.length);
  const bad = s.days.filter((d) => !KINDS.includes(d.kind) || !MARKS.test(d.week) || !(Number.isInteger(d.streak) && d.streak >= 0)
    || (d.title != null && (typeof d.title !== 'string' || d.title.length > 60)) || (d.min != null && !(Number.isInteger(d.min) && d.min > 0 && d.min <= 600))
    || (d.next && !(Number.isInteger(d.next.in) && d.next.in >= 1 && d.next.in <= 14 && d.next.title && d.next.title.length <= 60 && Number.isInteger(d.next.min) && d.next.min > 0)));
  check('each a kind, a streak, the week\'s seven marks, and a workout\'s name and minutes within bounds', bad.length === 0, bad.slice(0, 3));
  const json = JSON.stringify(s);
  check('small: a couple of kilobytes of JSON, far under what Android takes (16 KB)', json.length < 4000, json.length);
  check('plain words: no dashes, nothing but letters, commas and spaces in the plan\'s own names', s.days.every((d) => !/[—–]/.test(`${d.title || ''} ${d.next ? d.next.title : ''}`)));
  check('a key that says what it was made from', typeof s.key === 'string' && /^[a-z0-9]{6,40}$/.test(s.key), s.key);
}

section('The right days');
{
  // Each day's entry against the app's own answer for that day, asked another way (todayPlan and the
  // session as Plan builds it), with nothing done meanwhile.
  const off = [];
  for (let k = 0; k < 14; k++) {
    const D = MON + k, e = snap0.days[k];
    const cal = B.calendar(S0, D);
    const plan = B.todayPlan(S0, D, cal);
    const kind = plan.type; // workout, done, light, rest
    if (e.kind !== kind) off.push(`day ${k}: ${e.kind} for ${kind}`);
    if (kind === 'workout') {
      const sess = B.buildSession(S0, D, plan.tpl, { cal, noReadiness: true });
      if (e.title !== sess.title) off.push(`day ${k}: "${e.title}" for "${sess.title}"`);
      if (k < 7 && e.min !== sess.estimateMin) off.push(`day ${k}: ${e.min} min for ${sess.estimateMin}`);
      if (Math.abs(e.min - sess.estimateMin) > 4) off.push(`day ${k}: ${e.min} min, far from ${sess.estimateMin}`);
    }
    if (e.streak !== cal.streak.current) off.push(`day ${k}: streak ${e.streak} for ${cal.streak.current}`);
  }
  check('each day holds what the app would show that day: its kind, its workout and minutes, the streak', off.length === 0, off.slice(0, 6));
  const d0 = snap0.days[0];
  const today = B.buildSession(S0, MON, B.todayPlan(S0, MON).tpl, {});
  check('today: Monday\'s workout, by the name and minutes Today shows', d0.kind === 'workout' && d0.title === today.title && d0.min === today.estimateMin && !d0.active, [d0, today.title, today.estimateMin]);
  const tue = B.buildSession(S0, MON + 1, B.todayPlan(S0, MON + 1, B.calendar(S0, MON)).tpl, { cal: B.calendar(S0, MON), noReadiness: true });
  check('and the workout after it: tomorrow\'s, as Plan shows it', d0.next && d0.next.in === 1 && d0.next.title === tue.title && d0.next.min === tue.estimateMin, [d0.next, tue.title, tue.estimateMin]);
  check('the week\'s marks, Monday first: workouts on Mon, Tue, Thu and Fri, light days between', d0.week === 'wwlwwll', d0.week);
}

section('With the app not opened');
{
  // What the snapshot says for day k is what a snapshot made on day k says for its own today: the
  // widget on Thursday shows what the app would on Thursday.
  const off = [];
  for (let k = 1; k < 14; k++) {
    const later = W.snapshot(S0, at(MON + k, 9));
    const a = snap0.days[k], b = later.days[0];
    const strip = (d) => Object.assign({}, d, { min: undefined, next: d.next ? Object.assign({}, d.next, { min: undefined }) : undefined });
    if (later.from !== MON + k || !same(strip(a), strip(b))) off.push({ k, a, b });
    else if (Math.abs((a.min || 0) - (b.min || 0)) > (k < 7 ? 0 : 4) || Math.abs(((a.next || {}).min || 0) - ((b.next || {}).min || 0)) > 4) off.push({ k, a, b, why: 'minutes' });
  }
  check('each later day\'s entry is that day\'s own snapshot (kind, names, streak and week alike; minutes exact this week)', off.length === 0, off.slice(0, 2));
  // A workout that isn't done moves on a day in the app, so tomorrow isn't today's list counted down.
  const d1 = snap0.days[1], d2 = snap0.days[2];
  check('a workout not done moves on: tomorrow shows today\'s again, as the app would, with Monday marked', d1.kind === 'workout' && d1.title === snap0.days[0].title && /^[fm]/.test(d1.week), d1);
  check('and the streak ends when a second one in the week goes', snap0.days[0].streak > 0 && d1.streak === snap0.days[0].streak && d2.streak === 0, [snap0.days[0].streak, d1.streak, d2.streak]);
}

section('Done');
{
  const S = person();
  const before = W.snapshot(S, at(MON, 9));
  workout(S, MON);
  const s = W.snapshot(S, at(MON, 19));
  const d = s.days[0];
  check('today done: its name, the streak a day longer, and Monday marked done', d.kind === 'done' && d.title === before.days[0].title && d.streak === before.days[0].streak + 1 && d.week[0] === 'd' && d.min == null, d);
  check('with what\'s next: tomorrow\'s workout', d.next && d.next.in === 1 && d.next.title === before.days[0].next.title, d.next);
  check('tomorrow is then Tuesday\'s own workout, and Thursday\'s after it', s.days[1].kind === 'workout' && s.days[1].title === before.days[0].next.title && s.days[1].next.in === 2, s.days[1]);
  check('a new key', s.key !== before.key);
  // A workout in progress.
  const A = person();
  B.startWorkout(A, MON, { now: at(MON, 18) });
  const a = W.snapshot(A, at(MON, 18, 5));
  check('one under way says so, today only', a.days[0].kind === 'workout' && a.days[0].active === true && !a.days[1].active && a.key !== before.key, a.days[0]);
  // A light day done (walk and mobility) counts.
  const L = person();
  workout(L, MON); workout(L, MON + 1);
  B.logLight(L, MON + 2, 'walk', true); B.logLight(L, MON + 2, 'mobility', true);
  const l = W.snapshot(L, at(MON + 2, 20));
  check('a light day with its walk and mobility done: marked, and the next workout tomorrow', l.days[0].kind === 'light' && l.days[0].week === 'ddLwwll' && l.days[0].next.in === 1, l.days[0]);
}

section('A plan of your own');
{
  const S = person();
  C.migrate(S);
  const { plan } = C.add(S, { name: 'Push and pull', weekdays: [1, 3], days: [
    { title: 'Push day', items: [{ move: 'push_std', sets: 3, reps: 10 }, { move: 'tri_oh', sets: 3, reps: 12 }] },
    { title: 'Pull day', items: [{ move: 'row_db', sets: 3, reps: 10 }, { move: 'curl_std', sets: 3, reps: 10 }] },
  ] });
  const used = C.use(S, plan.id, MON);
  const s = W.snapshot(S, at(MON, 9));
  const d = s.days;
  check('the plan is in use', !!used && S.activePlan === plan.id && s.state === 'ok', used);
  check('its days by their own names, on its weekdays: Tuesday, and Thursday after it', d[1].kind === 'workout' && d[1].title === 'Push day' && d[1].next && d[1].next.in === 2 && d[1].next.title === 'Pull day' && d[1].week === 'lwlwlll', d[1]);
  check('(with Tuesday\'s not done, it\'s the one that shows on Thursday, as in the app)', d[3].kind === 'workout' && d[3].title === 'Push day' && d[3].week === 'lfmwlwl', d[3]);
  check('today has none: the next is tomorrow\'s, with minutes', d[0].kind !== 'workout' && d[0].next && d[0].next.in === 1 && d[0].next.title === 'Push day' && d[0].next.min > 0, d[0]);
  check('the week\'s marks follow the plan', /^.w.w...$/.test(d[0].week) && (d[0].week.match(/w/g) || []).length === 2, d[0].week);
  // A name with anything in it stays one plain line.
  plan.days[0].title = 'Push\u202e day\u0007  one';
  const odd = W.snapshot(S, at(MON, 9, 1)).days[1].title;
  check('a name is one plain line (no control or direction characters)', odd === 'Push day one', JSON.stringify(odd));
}

section('Rest and light days');
{
  const R = person({ profile: { lightDays: false } });
  const r = W.snapshot(R, at(MON, 9));
  check('a day between workouts is a light day, or a rest day for someone without them', snap0.days[0].week === 'wwlwwll' && r.days[0].week === 'wwrwwrr', [snap0.days[0].week, r.days[0].week]);
  // Up to Wednesday on plan: Wednesday is the day off, Thursday's workout is next.
  const S = person();
  workout(S, MON); workout(S, MON + 1);
  const w = W.snapshot(S, at(MON + 2, 9)).days[0];
  const rr = (() => { workout(R, MON); workout(R, MON + 1); return W.snapshot(R, at(MON + 2, 9)).days[0]; })();
  check('on a light day: what it holds, and tomorrow\'s workout named', w.kind === 'light' && w.title === 'Walk and mobility' && !w.did && w.next && w.next.in === 1 && w.week === 'ddlwwll', w);
  check('on a rest day the same, as rest', rr.kind === 'rest' && rr.next && rr.next.in === 1 && rr.week === 'ddrwwrr', rr);
  // Friday done: the next workout is Monday's, three days on.
  workout(S, MON + 3); workout(S, MON + 4);
  const sat = W.snapshot(S, at(MON + 5, 9));
  check('over the weekend the next one is Monday\'s, two days on, from next week\'s plan', sat.days[0].kind === 'light' && sat.days[0].next.in === 2 && sat.days[0].week === 'ddlddll' && sat.days[1].next.in === 1 && sat.days[2].kind === 'workout', sat.days.slice(0, 3));
}

section('No plan, workouts off, nothing ahead');
{
  const none = W.snapshot(null, at(MON, 9));
  check('no state: set-up, with no days', none.state === 'setup' && none.days.length === 0 && none.look === 'frosted' && none.from === MON && none.key === 'setup.frosted', none);
  const fresh = B.newState(Object.assign({}, USER), null, MON);
  fresh.profile.onboarded = false;
  check('set-up not finished: the same', W.snapshot(fresh, at(MON, 9)).state === 'setup');
  const off = person({ profile: { workouts: false } });
  const o = W.snapshot(off, at(MON, 9));
  check('workouts off (food and health only): said so, with no days', o.state === 'off' && o.days.length === 0 && o.key === 'off.frosted', o);
  // A plan of your own with its days emptied: nothing to train, so nothing ahead.
  const E = person();
  C.migrate(E);
  const { plan } = C.add(E, { name: 'Being rebuilt', days: [{ title: 'A', items: [{ move: 'push_std', sets: 3, reps: 10 }] }, { title: 'B', items: [{ move: 'side_plank', sets: 2, secs: 30 }] }] });
  C.use(E, plan.id, MON);
  C.update(E, plan.id, (p) => { for (const d of p.days) d.items = []; }, MON);
  const e = W.snapshot(E, at(MON, 9));
  check('a plan with nothing in it: 14 days, none a workout, nothing next', e.state === 'ok' && e.days.length === 14 && e.days.every((d) => d.kind !== 'workout' && !d.next && !/w/.test(d.week)), e.days.slice(0, 2));
}

section('The year\'s end, and when a day starts');
{
  const TUE = B.dayFromStr('2026-12-29');
  const S = person({ today: TUE - 1 });
  workout(S, TUE - 1);
  const s = W.snapshot(S, at(TUE, 9));
  check('14 days from Dec 29 run into January', s.from === TUE && s.days.length === 14 && B.dayStr(s.from + 13) === '2027-01-11', B.dayStr(s.from + 13));
  const off = [];
  for (let k = 0; k < 14; k++) {
    const D = TUE + k, e = s.days[k], plan = B.todayPlan(S, D, B.calendar(S, D));
    if (e.kind !== plan.type) off.push(`${B.dayStr(D)}: ${e.kind} for ${plan.type}`);
    const wk = GH.planWeek(S, D);
    if (e.week.length !== 7 || wk.ws !== B.weekStart(D)) off.push(`${B.dayStr(D)}: week`);
  }
  check('each day right across the boundary (Thursday is Dec 31, Friday Jan 1)', off.length === 0 && B.weekday(B.dayFromStr('2027-01-01')) === 4, off);
  // Two in the morning still counts as the day before, until the day's start.
  const N = person();
  const late = W.snapshot(N, at(MON + 1, 2));
  check('at 2 am the day is still yesterday (it starts at 4)', late.from === MON && late.roll === 4, [late.from, MON]);
  N.profile.prefs.rollHour = 0;
  const mid = W.snapshot(N, at(MON + 1, 2));
  check('with the day set to start at midnight, it\'s today', mid.from === MON + 1 && mid.roll === 0, [mid.from, mid.roll]);
  N.profile.prefs.rollHour = 6;
  check('and at 6: 5:30 is yesterday, 6:00 today', W.snapshot(N, at(MON + 1, 5, 30)).from === MON && W.snapshot(N, at(MON + 1, 6)).from === MON + 1);
}

section('Units, the look and the key');
{
  const S = person({ profile: { units: 'kg' } });
  const a = W.snapshot(S, at(MON, 9));
  check('kg for someone on kg', a.units === 'kg');
  S.profile.prefs.widgetLook = 'clear';
  const b = W.snapshot(S, at(MON, 9));
  check('the look picked in Settings, and a new key for it', b.look === 'clear' && b.key !== a.key && same(b.days, a.days), [b.look, b.key, a.key]);
  S.profile.prefs.widgetLook = 'neon';
  check('a look nobody knows is frosted', W.snapshot(S, at(MON, 9)).look === 'frosted' && W.look({ profile: { prefs: {} } }) === 'frosted' && same(W.LOOKS, ['frosted', 'clear', 'solid']));
  S.profile.prefs.widgetLook = 'solid';
  const stamp = B.stateStamp(S);
  S.profile.prefs.widgetLook = 'clear';
  check('the look is a screen\'s setting: the plan isn\'t worked out again for it', B.stateStamp(S) === stamp);
  const k1 = W.key(S, at(MON, 9));
  B.addProtein(S, MON, 30);
  S.profile.name = 'Sam';
  check('the same key while nothing the widgets show changes (food logged, a name, a later hour)', W.key(S, at(MON, 9)) === k1 && W.key(S, at(MON, 21)) === k1);
  check('another the next day', W.key(S, at(MON + 1, 9)) !== k1);
  workout(S, MON);
  check('and after a workout', W.key(S, at(MON, 19)) !== k1);
  // Worked out a piece at a time, with the same answer; asked again, nothing is worked out twice.
  const P = person();
  const it = W.work(P, at(MON, 9));
  let steps = 0, r = it.next();
  while (!r.done) { steps++; r = it.next(); }
  check('a piece at a time (a day a piece), the same snapshot', steps >= 14 && steps <= 42 && same(Object.assign({}, r.value, { key: 0 }), Object.assign({}, W.snapshot(P, at(MON, 9)), { key: 0 })), steps);
  const t0 = performance.now();
  for (let i = 0; i < 20; i++) W.snapshot(P, at(MON, 9, i));
  const each = (performance.now() - t0) / 20;
  check('asked again with nothing changed, the days are kept: under 5 ms each here', each < 5, each.toFixed(2));
  const hits = GH.planWeek.stats.hits;
  GH.planWeek(P, MON);
  check('and Plan\'s own week for today is still the one kept (the snapshot ends on today)', GH.planWeek.stats.hits === hits + 1);
  const events = P.events.length, logs = P.log.length;
  W.snapshot(P, at(MON + 3, 9));
  check('it leaves the state as it was: nothing logged, no plan change', P.events.length === events && P.log.length === logs && !P.active);
}

/* ------------------------------------------------------------------ Android's side, on a JVM */
const JAVA = 'android/src/com/shadowsdistant/gradienthealth/';
const LOGIC = read(`${JAVA}WidgetLogic.java`), DATA = read(`${JAVA}WidgetData.java`), WIDGETS = read(`${JAVA}Widgets.java`);
const has = (cmd) => { const r = spawnSync(cmd, ['-version'], { encoding: 'utf8' }); return !r.error && r.status === 0; };
// The framework jar scripts/build-apk.sh compiles against, where it has been downloaded.
const jarPath = () => {
  const version = (read('scripts/build-apk.sh').match(/ANDROID_ALL_VERSION="([^"]+)"/) || [])[1];
  const name = `android-all-${version}.jar`;
  for (const d of [process.env.ANDROID_ALL_JAR, process.env.CACHE_DIR, join(homedir(), '.cache/gradient-health')].filter(Boolean)) {
    const f = d.endsWith('.jar') ? d : join(d, name);
    if (existsSync(f)) return f;
  }
  return null;
};

section('Android\'s side: plain Java');
check('WidgetLogic uses nothing of Android (so it runs here)', !/^import (android|org\.json)/m.test(LOGIC) && /^import java\.time\./m.test(LOGIC));
check('WidgetData only JSON', !/^import android/m.test(DATA) && /^import org\.json\./m.test(DATA));
check('14 days and the three looks on both sides', /static final int DAYS = 14;/.test(LOGIC) && /LOOKS = \{"frosted", "clear", "solid"\}/.test(DATA));

if (!has('javac') || !has('java')) {
  console.log('\n  (no JDK here: the checks of WidgetLogic.java on a JVM are skipped)');
} else {
  const jar = jarPath();
  const dir = mkdtempSync(join(tmpdir(), 'gh-widget-'));
  try {
    const sources = [join(root, `${JAVA}WidgetLogic.java`), join(root, 'test/java/WidgetLogicTest.java')].concat(jar ? [join(root, `${JAVA}WidgetData.java`)] : []);
    const cp = jar ? ['-cp', jar] : [];
    const c = spawnSync('javac', ['--release', '8', '-Xlint:-options', '-proc:none', '-encoding', 'UTF-8', ...cp, '-d', dir, ...sources], { encoding: 'utf8' });
    check('WidgetLogic.java compiles as the app\'s build compiles it (release 8)', c.status === 0, (c.stderr || '').split('\n').filter((l) => !/^Picked up/.test(l)).slice(0, 8).join('\n'));
    // Questions go in a batch; answers come back a line each.
    const ask = (lines) => {
      const r = spawnSync('java', ['-cp', jar ? `${dir}${process.platform === 'win32' ? ';' : ':'}${jar}` : dir, 'com.shadowsdistant.gradienthealth.WidgetLogicTest'], { input: lines.join('\n') + '\n', encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
      if (r.status !== 0) throw new Error((r.stderr || '').split('\n').filter((l) => !/^Picked up/.test(l)).slice(0, 10).join('\n'));
      return r.stdout.split('\n').slice(0, -1);
    };
    const snapLines = (s) => (s ? [`snap\t${s.state}\t${s.from}\t${s.roll}\t${s.look}\t${s.days.length}`].concat(s.days.map((d) => [d.kind, d.title || '', d.min || 0, d.active ? 1 : 0, d.next ? d.next.in : 0, d.next ? d.next.title : '', d.next ? d.next.min : 0, d.streak, d.week, d.did ? 1 : 0].join('\t'))) : ['snap\tnone\t0\t4\tfrosted\t0']);
    const nextOf = (line) => { const [state, label, title, detail, start, resume, streak, say, message] = line.split('\t'); return { state: Number(state), label, title, detail, start: start === '1', resume: resume === '1', streak: Number(streak), say, message: message === '1' }; };
    const weekOf = (line) => { const [state, marks, today, streak, doneN, planned, title, say] = line.split('\t'); return { state: Number(state), marks, today: Number(today), streak: Number(streak), done: Number(doneN), planned: Number(planned), title, say }; };
    // The zone this test runs in, for times made with at().
    const HERE = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    // The page's day in any zone: the local date there, the day's start earlier (GH.brain.dayOf).
    const fmt = {};
    const dayIn = (ts, roll, zone) => {
      const f = fmt[zone] || (fmt[zone] = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }));
      return B.dayFromStr(f.format(new Date(ts - roll * HOUR)));
    };

    section('Android\'s side: its day is the page\'s');
    {
      const zones = ['UTC', 'America/New_York', 'America/Los_Angeles', 'America/St_Johns', 'Europe/London', 'Europe/Berlin', 'Asia/Kolkata', 'Asia/Kathmandu', 'Asia/Tokyo', 'Australia/Lord_Howe', 'Pacific/Auckland', 'Pacific/Kiritimati', 'Pacific/Pago_Pago'];
      // Around the clocks changing (March and November in the US, March and October in Europe, April
      // and September in the south), the year's end, a leap day, and ordinary days, every 3 h 17 min.
      const spans = [['2026-03-07', 3], ['2026-03-28', 3], ['2026-04-04', 2], ['2026-09-26', 2], ['2026-10-24', 2], ['2026-10-31', 3], ['2026-12-30', 4], ['2028-02-28', 3], ['2026-06-15', 2]];
      const q = [];
      for (const zone of zones) for (const roll of [0, 2, 4, 6]) for (const [from, days] of spans) {
        const t0 = Date.UTC(...from.split('-').map((x, i) => (i === 1 ? Number(x) - 1 : Number(x))));
        for (let t = t0 - 14 * HOUR; t < t0 + days * DAY + 14 * HOUR; t += 197 * 60000) q.push({ t, zone, roll });
      }
      const ans = ask(q.map((x) => `day\t${x.t}\t${x.zone}\t${x.roll}`));
      const bad = [];
      let turns = 0;
      q.forEach((x, i) => {
        const [day, next] = ans[i].split('\t').map(Number);
        const want = dayIn(x.t, x.roll, x.zone);
        if (day !== want) bad.push(`${x.zone} roll ${x.roll} at ${new Date(x.t).toISOString()}: ${day} for ${want}`);
        // The next day starts exactly when it says: the day before a millisecond earlier, the next from then.
        else if (!(next > x.t && next - x.t <= 26 * HOUR && dayIn(next - 1, x.roll, x.zone) === want && dayIn(next, x.roll, x.zone) === want + 1)) bad.push(`${x.zone} roll ${x.roll} at ${new Date(x.t).toISOString()}: next day at ${new Date(next).toISOString()}`);
        else turns++;
      });
      check(`the same day as the page in ${zones.length} time zones, at four day starts, across clock changes, the year's end and a leap day (${q.length} moments)`, ans.length === q.length && bad.length === 0, bad.slice(0, 5));
      check('and the next day starts when it says, to the millisecond', turns === q.length, turns);
      const here = [];
      for (let t = at(MON - 2, 0); t < at(MON + 3, 0); t += 37 * 60000) for (const roll of [0, 4]) if (dayIn(t, roll, HERE) !== B.dayOf(t, roll)) here.push(new Date(t).toISOString());
      check(`(this test's own reading of a zone agrees with GH.brain.dayOf here, in ${HERE})`, here.length === 0, here.slice(0, 3));
      const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
      const base = B.dayFromStr('2026-12-29'); // a Tuesday
      const words = ask(Array.from({ length: 15 }, (_, i) => `when\t${i}\t${base}`));
      check('Today, Tomorrow, then the weekday for the rest of the week', words[0] === 'Today' && words[1] === 'Tomorrow' && same(words.slice(2, 7), [2, 3, 4, 5, 6].map((i) => WD[B.weekday(base + i)])), words.slice(0, 7));
      check('a week or more out, the weekday with its date, into the new year', words[7] === 'Tue, Jan 5' && words[9] === 'Thu, Jan 7' && words[14] === 'Tue, Jan 12', words.slice(7));
    }

    section('Android\'s side: the Next workout widget\'s words');
    {
      const now = at(MON, 9);
      const say = (s, t) => nextOf(ask(snapLines(s).concat([`next\t${t}\t${HERE}`])).pop());
      const n0 = say(snap0, now);
      const d0 = snap0.days[0];
      check('a workout today: the day and its minutes on a small line, its name under it', n0.state === 0 && n0.label === `Today · ${d0.min} min` && n0.title === d0.title, n0);
      check('with room, what comes after it on a third line', n0.detail === `Then tomorrow · ${d0.next.title}`, n0.detail);
      check('with Start, the streak, and all of it for a screen reader', n0.start && !n0.resume && n0.streak === d0.streak && n0.say === `Next workout: Today, ${d0.title}, ${d0.min} min. ${d0.streak} day streak.`, n0);
      // Done, on plan up to Wednesday's light day, and into the weekend.
      const S = person();
      B.startWorkout(S, MON, { now: at(MON, 18) });
      const going = say(W.snapshot(S, at(MON, 18, 5)), at(MON, 18, 5));
      check('one under way: "In progress", and the target says Resume', going.label === `In progress · ${d0.min} min` && going.title === d0.title && going.start && going.resume && going.say.startsWith('Workout in progress: '), going);
      B.cancelWorkout(S);
      workout(S, MON);
      const sDone = W.snapshot(S, at(MON, 19));
      const doneN = say(sDone, at(MON, 19));
      const nx = sDone.days[0].next;
      check('done: "Done today" with what\'s next and when, its minutes under it, and no Start', doneN.state === 1 && doneN.label === 'Done today' && doneN.title === `Tomorrow · ${nx.title}` && doneN.detail === `${nx.min} min` && !doneN.start && doneN.say === `Done today. Next: Tomorrow, ${nx.title}, ${nx.min} min. ${sDone.days[0].streak} day streak.`, doneN);
      workout(S, MON + 1);
      const sWed = W.snapshot(S, at(MON + 2, 9));
      const wed = say(sWed, at(MON + 2, 9));
      check('a light day: what it holds, with Start, and tomorrow\'s workout after it', wed.state === 0 && wed.label === 'Light day today' && wed.title === 'Walk and mobility' && wed.detail === `Then tomorrow · ${sWed.days[0].next.title}` && wed.start && !wed.resume && wed.say.startsWith('Light day today: Walk and mobility. Next workout: Tomorrow, '), wed);
      B.logLight(S, MON + 2, 'walk', true); B.logLight(S, MON + 2, 'mobility', true);
      const sWed2 = W.snapshot(S, at(MON + 2, 19)), wed2 = say(sWed2, at(MON + 2, 19));
      check('once both are done: "Done today" and what\'s next, as after a workout', wed2.state === 1 && wed2.label === 'Done today' && wed2.title === `Tomorrow · ${sWed2.days[0].next.title}` && !wed2.start, wed2);
      workout(S, MON + 3); workout(S, MON + 4);
      const sSat = W.snapshot(S, at(MON + 5, 9));
      const sat = say(sSat, at(MON + 5, 9));
      check('on Saturday, Monday\'s by its weekday', sat.detail === `Then Mon · ${sSat.days[0].next.title}` && sat.streak === sSat.days[0].streak && sat.say.includes(' Next workout: Mon, '), sat);
      const rest = (() => { const P = person({ profile: { lightDays: false } }); workout(P, MON); workout(P, MON + 1); const s = W.snapshot(P, at(MON + 2, 9)); return [say(s, at(MON + 2, 9)), s.days[0]]; })();
      check('a rest day: "Tomorrow" and its minutes, over tomorrow\'s workout, nothing to start', rest[0].label === `Tomorrow · ${rest[1].next.min} min` && rest[0].title === rest[1].next.title && rest[0].detail === '' && !rest[0].start, rest);
      const tue = (() => { const P = person(); workout(P, MON); return say(W.snapshot(P, at(MON + 1, 9)), at(MON + 1, 9)); })();
      check('and on Tuesday, what comes after is two days on: "Then Thu"', tue.label.startsWith('Today · ') && tue.detail.startsWith('Then Thu · '), tue);

      // The same snapshot as the days pass with the app closed: each day's own entry, to the hour the
      // day starts; then nothing to show.
      const q = snapLines(snap0);
      const times = [];
      for (let k = 0; k < 16; k++) for (const h of [4, 12, 27.9]) times.push({ k, t: at(MON + k, 0) + Math.round(h * HOUR) });
      for (const x of times) q.push(`next\t${x.t}\t${HERE}`);
      const ans = ask(q).slice(1).map(nextOf);
      const bad = [];
      times.forEach((x, i) => {
        const a = ans[i], e = snap0.days[x.k];
        if (x.k >= 14) { if (a.state !== 5 || a.title !== 'Open to refresh' || a.start || a.streak !== 0) bad.push({ k: x.k, a }); return; }
        if (a.state !== 0 || a.streak !== e.streak || (e.kind === 'workout' && (a.label !== `Today · ${e.min} min` || a.title !== e.title || !a.start))) bad.push({ k: x.k, a, e });
      });
      check('with the app closed, each day shows its own entry from 4 am to 4 am', bad.filter((b) => b.k < 14).length === 0, bad.slice(0, 2));
      check('after 14 days: "Open to refresh", not what was true two weeks ago', bad.length === 0 && ans[ans.length - 1].label === 'It\'s been a while' && ans[ans.length - 1].detail === 'Tap to see what\'s next' && ans[ans.length - 1].say === 'Open to refresh. Tap to see what\'s next.', ans[ans.length - 1]);
      const before = say(snap0, at(MON, 3));
      check('and a clock set back to before it was made: the same, not a guess', before.state === 5, before);

      // No plan, workouts off, nothing ahead, nothing kept.
      const states = [null, W.snapshot(null, now), W.snapshot(person({ profile: { workouts: false } }), now)].map((s) => say(s, now));
      check('no plan yet: "Set up your plan"', states[1].state === 3 && states[1].title === 'Set up your plan' && states[1].detail === 'Open the app to start' && !states[1].start, states[1]);
      check('nothing handed over yet (a widget placed before the app was opened): "Open to see your plan", not "no plan"', states[0].state === 6 && states[0].label === 'Gradient Health' && states[0].title === 'Open to see your plan' && states[0].detail === 'Your next workout will show here' && !states[0].start, states[0]);
      check('workouts off: said so', states[2].state === 4 && states[2].title === 'Workouts are off' && states[2].detail === 'Turn them on in Settings', states[2]);
      const empty = { state: 'ok', from: MON, roll: 4, look: 'solid', days: [{ kind: 'light', streak: 2, week: 'lllllll' }, { kind: 'done', title: 'Legs', streak: 3, week: 'ldlllll' }] };
      const [e0, e1] = [now, at(MON + 1, 9)].map((t) => say(empty, t));
      check('nothing ahead: "Nothing planned yet", with the way to change that', e0.state === 2 && e0.label === 'Next workout' && e0.title === 'Nothing planned yet' && e0.detail === 'Open your plan to add a workout' && e0.streak === 2 && !e0.start, e0);
      check('done with nothing after it: "Done today", "Nothing else planned yet"', e1.state === 1 && e1.label === 'Done today' && e1.title === 'Nothing else planned yet' && e1.detail === '' && e1.say === 'Done today. Nothing else planned yet. 3 day streak.', e1);
      check('with no workout to name, the title is the whole of it (the small widget gives it both lines)', [before, states[0], states[1], states[2], e0].every((x) => x.message) && [n0, going, doneN, wed, sat, e1].every((x) => !x.message));
      const all = [n0, going, doneN, wed, sat, before, tue].concat(states, [e0, e1], ans);
      check('plain words everywhere: no dashes, a short line on top, and never an empty name', all.every((x) => !/[—–]/.test(`${x.label}${x.title}${x.detail}${x.say}`) && x.label.length > 0 && x.label.length <= 24 && x.title.length > 0 && x.title.length <= 80 && x.say.length > 0));
    }

    section('Android\'s side: the Week widget');
    {
      const now = at(MON, 9);
      const w0 = weekOf(ask(snapLines(snap0).concat([`week\t${now}\t${HERE}`])).pop());
      check('seven marks, Monday first: a workout to come on Mon, Tue, Thu and Fri, rest between', w0.state === 0 && w0.marks === 'wwrwwrr' && w0.today === 0 && w0.planned === 4 && w0.done === 0, w0);
      check('with the streak, and the week in words', w0.streak === snap0.days[0].streak && w0.say === `This week: 0 of 4 workouts done. ${w0.streak} day streak.`, w0);
      const S = person();
      workout(S, MON); workout(S, MON + 1);
      B.logLight(S, MON + 2, 'walk', true); B.logLight(S, MON + 2, 'mobility', true);
      const s = W.snapshot(S, at(MON + 2, 20));
      const w = weekOf(ask(snapLines(s).concat([`week\t${at(MON + 2, 20)}\t${HERE}`])).pop());
      check('on Wednesday: two workouts and the light day done, today the third of the seven', w.marks === 'dddwwrr' && w.today === 2 && w.done === 2 && w.planned === 4, w);
      // With the app closed from Monday: the missed ones show, quietly, and today moves along.
      const q = snapLines(snap0);
      for (let k = 0; k < 15; k++) q.push(`week\t${at(MON + k, 12)}\t${HERE}`);
      const ans = ask(q).slice(1).map(weekOf);
      const bad = ans.slice(0, 14).filter((a, k) => a.state !== 0 || a.today !== k % 7 || a.streak !== snap0.days[k].streak || a.marks !== snap0.days[k].week.replace(/[L]/g, 'd').replace(/[f]/g, 'm').replace(/[l-]/g, 'r'));
      check('with the app closed, each day its own week: today\'s place moves, missed days are marked', bad.length === 0 && /^m/.test(ans[2].marks), bad.slice(0, 2));
      check('after 14 days: "Open to refresh"', ans[14].state === 5 && ans[14].title === 'Open to refresh' && ans[14].streak === 0, ans[14]);
      const [none, setup, off] = [null, W.snapshot(null, now), W.snapshot(person({ profile: { workouts: false } }), now)].map((x) => weekOf(ask(snapLines(x).concat([`week\t${now}\t${HERE}`])).pop()));
      check('nothing handed over yet, no plan yet, workouts off: each says so in a line', none.state === 6 && none.title === 'Open to see your week' && setup.state === 3 && setup.title === 'Set up your plan' && off.state === 4 && off.title === 'Workouts are off' && none.streak === 0, [none, setup, off]);
    }

    if (!jar) console.log('\n  (the framework jar isn\'t here, so WidgetData.java\'s reading of JSON isn\'t run: build the APK once, or set ANDROID_ALL_JAR)');
    else {
      section('Android\'s side: what it takes from the page');
      const now = at(MON, 9);
      const q1 = ask([`json\t${JSON.stringify(snap0)}`, `next\t${now}\t${HERE}`, `week\t${now}\t${HERE}`]);
      const kept = JSON.parse(q1[0]);
      const d0 = snap0.days[0];
      check('the page\'s snapshot is kept whole: every day, the look, the key', kept.v === 1 && kept.state === 'ok' && kept.from === MON && kept.roll === 4 && kept.look === 'frosted' && kept.key === snap0.key && kept.days.length === 14 && kept.days.every((d, i) => d.kind === snap0.days[i].kind && d.week === snap0.days[i].week && d.streak === snap0.days[i].streak && (d.title || '') === (snap0.days[i].title || '') && same(d.next || null, snap0.days[i].next || null)), kept.days[0]);
      check('and read back, it says the same as the page\'s own', nextOf(q1[1]).label === `Today · ${d0.min} min` && nextOf(q1[1]).title === d0.title && weekOf(q1[2]).marks === 'wwrwwrr', q1.slice(1));
      const variant = (f) => { const s = JSON.parse(JSON.stringify(snap0)); f(s); return JSON.stringify(s); };
      const refused = ask([
        'json\tnot json', 'json\t{}', `json\t${variant((s) => { s.v = 2; })}`, `json\t${variant((s) => { s.state = 'party'; })}`, `json\t${variant((s) => { s.look = 'neon'; })}`,
        `json\t${variant((s) => { s.days = s.days.concat(s.days); })}`, `json\t${variant((s) => { s.from = -5; })}`, `json\t${variant((s) => { s.days[0].title = 'x'.repeat(17000); })}`,
      ]);
      check('refused: not JSON, another version, a state or a look nobody knows, more than 14 days, no day, too long', refused.every((x) => x === 'null'), refused);
      const odd = JSON.parse(ask([`json\t${variant((s) => {
        s.roll = 99; s.units = 'stone'; s.key = 'a key with spaces'; s.extra = { a: 1 };
        s.days[0] = { kind: 'dance', title: `Arms\u202e and\u0007   abs ${'x'.repeat(200)}`, min: 99999, active: true, streak: -4, week: 'zzzzzzz', next: { in: 500, title: 'x', min: 5 }, more: 1 };
        s.days[1] = 'tuesday';
        s.days[2].next = { in: 2, title: `Legs\n and \u2066back`, min: -3 };
      })}`])[0]);
      const o0 = odd.days[0];
      check('what isn\'t right is cut down, not passed on: bounds, plain one-line names, known kinds, a plain key', odd.roll === 23 && odd.units === 'lb' && odd.key === '' && !('extra' in odd)
        && o0.kind === 'rest' && o0.title.startsWith('Arms and abs x') && o0.title.length === 60 && o0.min === 600 && o0.active === false && o0.streak === 0 && o0.week === 'rrrrrrr' && !o0.next && !('more' in o0)
        && odd.days[1].kind === 'rest' && odd.days[1].week === 'rrrrrrr' && same(odd.days[2].next, { in: 2, title: 'Legs and back', min: 0 }), [odd.roll, odd.units, odd.key, o0, odd.days[1], odd.days[2].next]);
      const off = JSON.parse(ask([`json\t${variant((s) => { s.state = 'off'; })}`])[0]);
      check('days are only kept for a plan', off.state === 'off' && off.days.length === 0, off);
      const texts = ask(['text\t  Push   day  ', `text\t${'é'.repeat(70)}`, `text\tx${'😀'.repeat(40)}`, 'text\t']);
      check('a name: spaces closed up, 60 characters at most, never half an emoji', texts[0] === 'Push day' && texts[1].length === 60 && texts[2].length === 59 && /^x(\ud83d\ude00)+$/.test(texts[2]) && texts[3] === '', texts.map((x) => x.length));
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/* ------------------------------------------------------------------ the Android sources */
section('The Android sources');
{
  const res = (d) => (existsSync(join(root, 'android/res', d)) ? readdirSync(join(root, 'android/res', d)) : []);
  const layouts = res('layout').filter((f) => /^widget_.*\.xml$/.test(f));
  const drawables = new Set(res('drawable').map((f) => f.replace(/\.xml$/, '')));
  const layoutText = Object.fromEntries(layouts.map((f) => [f.replace(/\.xml$/, ''), read(`android/res/layout/${f}`)]));
  const ids = new Set(Object.values(layoutText).flatMap((t) => [...t.matchAll(/android:id="@\+id\/(\w+)"/g)].map((m) => m[1])));
  // Every resource Widgets.java asks for by name: ids, layouts and drawables, with the names it
  // builds (a look's layout, a day's mark, over the wallpaper or not).
  const looks = ['frosted', 'clear', 'solid'];
  // (By its name where it's set, or in a list of names it picks from: "w_title", "w_title_tall".)
  const wantIds = new Set([...WIDGETS.matchAll(/"(w_[a-z0-9_]+)"(?! \+ i)/g)].map((m) => m[1]));
  for (const m of WIDGETS.matchAll(/\bid\(context, "(\w+)" \+ i\)/g)) for (let i = 0; i < 7; i++) wantIds.add(`${m[1]}${i}`);
  const missingIds = [...wantIds].filter((x) => !ids.has(x));
  check(`every view the code names is in a layout (${wantIds.size} ids; the build has no R class to say so)`, wantIds.size >= 25 && missingIds.length === 0, missingIds);
  // A layout per look, and Clear's second one with dark words, which the home screen draws in its
  // place over a light wallpaper (Android 10 and newer).
  const panels = looks.concat(['clear_light']);
  const kinds = [...WIDGETS.matchAll(/views\(context, "(widget_\w+_)", look\(s\)\)/g)].map((m) => m[1]);
  const wantLayouts = kinds.flatMap((k) => panels.map((l) => `${k}${l}`));
  check('a layout for each widget in each look, and Clear\'s over a light wallpaper', kinds.length === 2 && wantLayouts.length === 8 && wantLayouts.every((l) => layoutText[l]), wantLayouts.filter((l) => !layoutText[l]));
  check('which the home screen is offered for Clear only, on Android 10 and newer (the method is new there)', /if \("clear"\.equals\(look\) && Build\.VERSION\.SDK_INT >= Build\.VERSION_CODES\.Q\) \{\s*v\.setLightBackgroundLayoutId\(res\(context, "layout", widget \+ "clear_light"\)\);/.test(WIDGETS) && (WIDGETS.match(/setLightBackgroundLayoutId/g) || []).length === 1);
  // The Week widget's marks take their colours from the look's theme: the same mark (set on the
  // views once) suits a panel, the wallpaper and a light wallpaper.
  const marks = [...WIDGETS.matchAll(/"(widget_(?:mark_\w+|today))"/g)].map((m) => m[1]);
  const markText = marks.map((m) => (drawables.has(m) ? read(`android/res/drawable/${m}.xml`) : ''));
  check('a mark for each kind of day and today\'s, each coloured by the look (no colour of its own)', marks.length === 5 && markText.every((t) => /\?attr\/w\w+/.test(t) && !/@color\//.test(t)), marks.filter((m, i) => !markText[i] || /@color\//.test(markText[i])));
  const refs = Object.entries(layoutText).flatMap(([n, t]) => [...t.matchAll(/@(drawable|layout|style)\/([\w.]+)/g)].map((m) => [n, m[1], m[2]]));
  const values = read('android/res/values/widget.xml'), night = read('android/res/values-night/widget.xml');
  const styles = new Set([...values.matchAll(/<style name="([\w.]+)"/g)].map((m) => m[1]));
  const badRefs = refs.filter(([, type, name]) => (type === 'drawable' ? !drawables.has(name) : type === 'layout' ? !layoutText[name] : !styles.has(name)));
  check('and everything a layout points to is there', refs.length > 30 && badRefs.length === 0, badRefs);
  const colors = new Set([...values.matchAll(/<color name="(\w+)"/g)].map((m) => m[1]));
  const nightColors = [...night.matchAll(/<color name="(\w+)"/g)].map((m) => m[1]);
  const usedColors = res('drawable').filter((f) => /^widget_/.test(f)).flatMap((f) => [...read(`android/res/drawable/${f}`).matchAll(/@color\/(\w+)/g)].map((m) => m[1])).concat([...values.matchAll(/@color\/(\w+)/g)].map((m) => m[1]));
  check('colours: each one used is defined, and dark changes only ones light has', usedColors.length > 15 && usedColors.every((c) => colors.has(c)) && nightColors.length >= 8 && nightColors.every((c) => colors.has(c)), usedColors.filter((c) => !colors.has(c)).concat(nightColors.filter((c) => !colors.has(c))));
  const attrs = new Set([...values.matchAll(/<attr name="(\w+)"/g)].map((m) => m[1]));
  const drawableText = res('drawable').filter((f) => /^widget_/.test(f)).map((f) => read(`android/res/drawable/${f}`));
  const usedAttrs = [...new Set(Object.values(layoutText).concat([values], drawableText).flatMap((t) => [...t.matchAll(/\?attr\/(\w+)/g)].map((m) => m[1])))];
  const lookStyles = ['Frosted', 'Clear', 'ClearLight', 'Solid'].map((l) => (values.match(new RegExp(`<style name="WidgetLook\\.${l}"([^>]*)>([\\s\\S]*?)</style>|<style name="WidgetLook\\.${l}" parent="([\\w.]+)" />`)) || [''])[0]);
  check('a look\'s inks: each one a layout, a style or a mark asks for is declared, and set by every look', usedAttrs.length >= 7 && usedAttrs.every((a) => attrs.has(a)) && lookStyles.every((s, i) => s && (/parent="WidgetLook\.Frosted" \/>/.test(s) || usedAttrs.every((a) => s.includes(`<item name="${a}">`)))), [usedAttrs, lookStyles.map((s) => s.slice(0, 60))]);

  // Only what a home screen can draw: a few layouts, TextView and ImageView (a plain View, a custom
  // view or a Space would leave the widget saying it can't load).
  const ALLOWED = new Set(['FrameLayout', 'LinearLayout', 'TextView', 'ImageView', 'include']);
  const tags = Object.entries(layoutText).flatMap(([n, t]) => [...t.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<([A-Za-z][\w.]*)/g)].map((m) => [n, m[1]]));
  check('layouts hold only views a home screen can draw', tags.length > 40 && tags.every(([, t]) => ALLOWED.has(t)), tags.filter(([, t]) => !ALLOWED.has(t)));
  const roots = panels.flatMap((l) => ['next', 'week'].map((k) => layoutText[`widget_${k}_${l}`] || ''));
  check('each look\'s layout: the widget\'s background as its root, its panel, its theme and what\'s in it', roots.length === 8 && roots.every((t, i) => /android:id="@android:id\/background"/.test(t) && /android:clipToOutline="true"/.test(t) && new RegExp(`android:background="@drawable/widget_bg_${panels[Math.floor(i / 2)]}"`).test(t) && /android:theme="@style\/WidgetLook\.\w+"/.test(t) && /<include layout="@layout\/widget_(next|week)" \/>/.test(t)));
  check('the corner is the home screen\'s own on Android 12 and newer', /<dimen name="widget_radius">@android:dimen\/system_app_widget_background_radius<\/dimen>/.test(read('android/res/values-v31/widget.xml')) && /<dimen name="widget_radius">\d+dp<\/dimen>/.test(values));

  const MAN = read('android/AndroidManifest.xml');
  const receiver = (name) => (MAN.match(new RegExp(`<receiver\\s+android:name="\\.${name}"[\\s\\S]*?</receiver>`)) || [''])[0];
  const provs = [['NextWidget', 'widget_next_info'], ['WeekWidget', 'widget_week_info']];
  check('the manifest: both widgets, each with its update action and its description, not exported', provs.every(([n, x]) => { const r = receiver(n); return /android:exported="false"/.test(r) && /android\.appwidget\.action\.APPWIDGET_UPDATE/.test(r) && new RegExp(`android:name="android\\.appwidget\\.provider"\\s+android:resource="@xml/${x}"`).test(r) && /android:label="[^"]+"/.test(r); }), provs.map(([n]) => receiver(n).slice(0, 80)));
  const tick = receiver('WidgetReceiver');
  check('and the receiver for the clock, the time zone, a restart and an update, not exported', /android:exported="false"/.test(tick) && ['TIME_SET', 'TIMEZONE_CHANGED', 'BOOT_COMPLETED', 'MY_PACKAGE_REPLACED'].every((a) => tick.includes(`android.intent.action.${a}"`)), tick);
  const infos = provs.map(([, x]) => read(`android/res/xml/${x}.xml`));
  check('each widget: resizable both ways, drawn again by Android every few hours, a layout to start from and one for the picker', infos.every((t) => /android:resizeMode="horizontal\|vertical"/.test(t) && Number((t.match(/android:updatePeriodMillis="(\d+)"/) || [])[1]) >= 1800000 && /android:initialLayout="@layout\/widget_loading"/.test(t) && /android:previewLayout="@layout\/widget_(next|week)_frosted"/.test(t) && /android:minResizeWidth="\d+dp"/.test(t) && /android:targetCellWidth="\d"/.test(t) && /android:description="@string\/widget_\w+"/.test(t)));

  // A view's method set by its name is only checked on the phone, as the widget is drawn: just the
  // one every home screen takes.
  const byName = (WIDGETS.match(/\.set(?:Int|Boolean|Float|Long|Short|Byte|Char|Double|String|CharSequence|Bundle|Uri|Bitmap|Icon|Intent|ColorStateList|ColorInt|Color|BlendMode)\(/g) || []).length;
  const named = [...WIDGETS.matchAll(/"(set[A-Z]\w*)"/g)].map((m) => m[1]);
  check('the only view method set by its name is setBackgroundResource', byName === 1 && named.join() === 'setBackgroundResource', [byName, named]);
  const pis = [...WIDGETS.matchAll(/PendingIntent\.get(?:Activity|Broadcast)\(([\s\S]*?)\);/g)].map((m) => m[1]);
  check('pending intents are immutable, and name their target', pis.length === 2 && pis.every((p) => /PendingIntent\.FLAG_IMMUTABLE/.test(p)) && !/FLAG_MUTABLE/.test(WIDGETS) && /new Intent\(context, MainActivity\.class\)/.test(WIDGETS) && /new Intent\(context, WidgetReceiver\.class\)/.test(WIDGETS), pis);
  check('the alarm is inexact (no exact-alarm permission) and doesn\'t wake the phone', /am\.setWindow\(AlarmManager\.RTC, /.test(WIDGETS) && !/setExact|setAlarmClock|RTC_WAKEUP/.test(WIDGETS) && !/SCHEDULE_EXACT_ALARM|USE_EXACT_ALARM/.test(MAN));
  check('only a tap on this install\'s own widget starts a workout (a token another app can\'t know)', /token\.equals\(prefs\(app\(context\)\)\.getString\("token", null\)\)/.test(WIDGETS) && /new SecureRandom\(\)/.test(WIDGETS));
  const BR = read(`${JAVA}Bridge.java`);
  const gated = ['widgetSnapshot', 'widgetState', 'widgetPin', 'widgetTap'].filter((n) => new RegExp(`@JavascriptInterface\\n\\s*public \\w+ ${n}\\([^)]*\\) \\{\\n\\s*if \\(!trusted\\(\\)\\) \\{`).test(BR));
  check('the bridge\'s four widget methods answer only the app\'s own page', gated.length === 4, gated);
  const MA = read(`${JAVA}MainActivity.java`);
  check('MainActivity hands a widget\'s tap on, at start (not when made again) and when brought back', (MA.match(/Widgets\.opened\(this, intent, /g) || []).length === 2 && /Widgets\.opened\(this, intent, savedInstanceState == null && intent != null && \(intent\.getFlags\(\) & Intent\.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY\) == 0\)/.test(MA));
  const v28 = read('android/res/xml-v28/backup_rules.xml'), v31 = read('android/res/xml/data_extraction_rules.xml');
  check('what the widgets show stays out of backups (it\'s for this phone)', /<exclude domain="sharedpref" path="widgets\.xml" \/>/.test(v28) && (v31.match(/<exclude domain="sharedpref" path="widgets\.xml" \/>/g) || []).length === 2 && /PREFS = "widgets"/.test(WIDGETS));
}

section('The page\'s side');
{
  const { APP_SCRIPTS, APP_CHUNKS } = await import('../scripts/build.mjs');
  const part = (n) => APP_CHUNKS.find((c) => c.name === n);
  check('two parts of their own, neither in the page: what the widgets show, and their page in Settings', part('widget') && same(part('widget').scripts, ['src/widget.js']) && part('widgetUi') && same(part('widgetUi').scripts, ['src/ui/widgets.js']) && !APP_SCRIPTS.includes('src/widget.js') && !APP_SCRIPTS.includes('src/ui/widgets.js'));
  const lazy = read('src/ui/lazy.js');
  check('the first loads a moment after launch, only where there are widgets (the Android app)', /if \(G\.AndroidBridge && G\.AndroidBridge\.widgetSnapshot\) setTimeout\(\(\) => GH\.lazy\('widget'\)/.test(lazy));
  const PRIV = read('src/data/privacy.js');
  check('the privacy policy says what a widget shows on the home screen', /Home screen widgets/.test(PRIV) && /anyone who sees your home screen/i.test(PRIV));
}

done();
