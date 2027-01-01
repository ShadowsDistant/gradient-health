// Ready-made posts (src/posts.js): what each one holds, from the saved state. A workout's recap (its
// name, minutes, each exercise with its sets and reps, a streak line), a week's, a milestone's and a
// before and after's; what's on and off unless the person switches it (body weight, measurements
// and their name are off); lists that cap with "+3 more"; numbers that stay short; and the person's
// own line. No page here: the drawing is checked in test/ui-posts.mjs.
import { load, check, section, done } from './lib.mjs';

const GH = load('src/data/moves.js', 'src/data/moves-access.js', 'src/engine/pose.js', 'src/brain.js', 'src/access.js', 'src/body.js', 'src/health.js', 'src/posts.js');
const B = GH.brain, P = GH.posts;
const KG = 1 / B.LB_PER_KG;

/* A person five weeks in (Mon, Tue, Thu, Fri), with a week's workouts written out by hand so every
 * number is known: four this week, the last one today (Friday). */
const D0 = B.dayFromStr('2026-12-11'); // a Friday
const WS = B.weekStart(D0);
const S = B.newState({ goals: ['abs', 'arms', 'chest'], days: 4, weekdays: [0, 1, 3, 4], minutes: 25, age: 24, units: 'lb', weightKg: 70, name: 'Alex Morgan', equipment: { db: [10, 25] } }, { curlL: 12, curlR: 14 }, D0 - 32);
const sets = (n, amount, load) => Array.from({ length: n }, (_, i) => Object.assign({ set: i + 1, side: null, amount, target: amount }, load != null ? { load } : {}));
const workoutOn = (day, title, min, items, celebrate) => ({ type: 'workout', day, startedAt: day * B.DAY_MS + 17 * 3600000, endedAt: day * B.DAY_MS + 17 * 3600000 + min * 60000, title, items, pct: 1, planned: 12, doneSets: items.reduce((a, it) => a + new Set(it.sets.map((x) => x.set)).size, 0), checkedIn: true, checkin: { rating: 'right', complicated: false, pain: [] }, lines: [], celebrate: celebrate || [] });
const light = (day) => ({ type: 'light', day, walk: true, mobility: true });
for (let d = D0 - 32; d < WS; d++) { const wd = B.weekday(d); S.log.push([0, 1, 3, 4].includes(wd) ? workoutOn(d, 'Earlier workout', 20, [{ moveId: 'push_std', sets: sets(3, 10) }]) : light(d)); }
const TODAY = workoutOn(D0, 'Chest, arms and abs', 24, [
  { moveId: 'push_std', sets: sets(3, 12) },
  { moveId: 'curl_std', sets: sets(3, 10, 25 * KG) },
  { moveId: 'sq_split', uni: true, sets: [{ set: 1, side: 'L', amount: 9 }, { set: 1, side: 'R', amount: 10 }, { set: 2, side: 'L', amount: 10 }, { set: 2, side: 'R', amount: 10 }] },
  { moveId: 'sq_wallsit', timed: true, sets: sets(2, 40) },
  { moveId: 'tri_dip', sets: [{ set: 1, amount: 12 }, { set: 2, amount: 10 }, { set: 3, amount: 8 }] },
  { moveId: 'chest_press', sets: sets(3, 8, 12.5) },
  { moveId: 'sq_goblet', sets: sets(2, 12, 25 * KG) },
  { moveId: 'ab_hollow', timed: true, sets: [{ set: 1, amount: 30 }, { set: 2, amount: 25 }] },
  { moveId: 'push_decline', sets: [] },
], [{ kind: 'pr', text: 'New best: 12 push-up' }, { kind: 'weight', text: 'Heavier: 25 lb goblet squat' }]);
S.log.push(workoutOn(WS, 'Arms and abs', 22, [{ moveId: 'curl_std', sets: sets(3, 10, 10 * KG) }]), workoutOn(WS + 1, 'Chest and back', 25, [{ moveId: 'push_std', sets: sets(4, 11) }], [{ kind: 'level', text: 'Push-ups: level 4 of 9' }]), light(WS + 2), workoutOn(WS + 3, 'Legs', 26, [{ moveId: 'sq_goblet', sets: sets(3, 12, 25 * KG) }]), TODAY);
S.weights.push({ day: D0 - 1, kg: 68.2, src: 'manual' }, { day: D0 - 31, kg: 71.5, src: 'manual' });
S.measurements = [{ day: D0 - 31, waist: 84, armL: 30, armR: 31 }, { day: D0 - 2, waist: 81.5, armL: 30.8, armR: 31 }];
const streak = B.calendar(S, D0).streak.current;
const words = (m) => JSON.stringify(m);

section('What a post shows unless it\'s switched');
{
  const d = P.defaults();
  check('the weights lifted and the date are on', d.weights === true && d.date === true);
  check('body weight, measurements and the name are off', d.bodyWeight === false && d.measures === false && d.name === false && d.line === '');
  check('the switches of each layout, in order; the name\'s only for someone who gave one', P.switches(S, 'workout').map(([k]) => k).join() === 'weights,date,bodyWeight,name' && P.switches(S, 'week').map(([k]) => k).join() === 'date,bodyWeight,name' && P.switches(S, 'milestone').map(([k]) => k).join() === 'weights,date,name' && P.switches(S, 'photos').map(([k]) => k).join() === 'date,bodyWeight,measures,name' && !P.switches({ profile: {} }, 'workout').some(([k]) => k === 'name'));
  check('the name\'s switch says which name: the first one only', P.switches(S, 'week').find(([k]) => k === 'name')[1] === 'Show my name (Alex)');
  check('two shapes: square 1080 x 1080 and story 1080 x 1920', P.SHAPES.square.w === 1080 && P.SHAPES.square.h === 1080 && P.SHAPES.story.w === 1080 && P.SHAPES.story.h === 1920);
}

section('A workout\'s recap');
const W = P.workout(S, TODAY);
{
  check('the session\'s name and the day', W.layout === 'workout' && W.title === 'Chest, arms and abs' && W.date === 'Fri, Dec 11' && W.eyebrow === 'Workout done', [W.title, W.date]);
  check('its minutes, the sets done and the streak', W.stats.map((s) => `${s.value} ${s.unit}`).join('|') === `24 min|${TODAY.doneSets} sets|${streak} days` && streak >= 2, W.stats);
  check('a line like "7-day streak"', W.streak === `${streak}-day streak`, W.streak);
  const row = (name) => W.rows.find((r) => r.name === name);
  check('each exercise with its sets and reps, in the order done', W.rows.length === 8 && W.rows[0].name === 'Push-up' && W.rows[0].detail === '3 × 12', W.rows);
  check('with the weight lifted, in the person\'s units', row('Dumbbell curl').detail === '3 × 10 · 25 lb' && row('Floor press').detail === '3 × 8 · 27.5 lb', [row('Dumbbell curl'), row('Floor press')]);
  check('each side counted once, a hold in seconds, uneven sets written out', row('Split squat').detail === '2 × 10 each side' && row('Wall sit').detail === '2 × 40 s' && row('Chair dip, legs straight').detail === '12, 10, 8 reps' && row('Hollow hold').detail === '30, 25 s', [row('Split squat'), row('Wall sit'), row('Chair dip, legs straight'), row('Hollow hold')]);
  check('an exercise with no sets done isn\'t listed', !row('Feet-on-couch push-up'));
  check('no body weight, no measurements, no name', W.body === '' && W.by === '' && !/68\.2|150\.|Alex|Morgan|waist/i.test(words(W)), W.body + W.by);
  check('the words said with it name the workout, never the person', W.text === 'I finished Chest, arms and abs with Gradient Health.' && !/Alex/.test(W.text));
  const off = P.workout(S, TODAY, { weights: false, date: false });
  check('weights off: no weight anywhere in it; the date off: no date', !/\blb\b|\bkg\b/.test(words(off)) && off.rows[1].detail === '3 × 10' && off.date === '', off.rows[1]);
  const on = P.workout(S, TODAY, { bodyWeight: true, name: true, line: '  Felt   strong\ntoday  ' });
  check('body weight on: the weigh-in nearest that day; the name on: the first name', on.body === 'Weight 150.4 lb' && on.by === 'by Alex' && !/Morgan/.test(words(on)), [on.body, on.by]);
  check('a line of their own, as one tidy line', on.line === 'Felt strong today');
  const kg = P.workout(Object.assign({}, S, { profile: Object.assign({}, S.profile, { units: 'kg' }) }), TODAY, { bodyWeight: true });
  check('in kilograms for someone who uses them', kg.rows[1].detail === '3 × 10 · 11.5 kg' && kg.body === 'Weight 68.2 kg', [kg.rows[1].detail, kg.body]);
  check('without an entry, the last workout done', P.workout(S).title === 'Chest, arms and abs' && P.lastWorkout(S, D0 - 1).title === 'Legs');
  const first = B.newState({ goals: ['abs'] }, {}, D0);
  check('nobody\'s workout is no post', P.workout(first) === null && P.lastWorkout(first) === null);
  const short = workoutOn(D0, 'Quick one', 9, [{ moveId: 'push_std', sets: sets(1, 5) }]);
  short.pct = 0.2;
  const sm = P.workout(S, short);
  check('a workout too short to count has no streak line, and says how many exercises instead', sm.streak === '' && sm.stats[2].label === 'Exercises' && sm.stats[2].value === '1' && sm.stats[2].unit === 'move' && sm.stats[1].unit === 'set', sm.stats);
}

section('Lists that fit');
{
  const c5 = P.cap(W.rows, 5);
  check('eight exercises in room for five: four, and "+4 more"', c5.rows.length === 4 && c5.more === 4 && c5.rows[0].name === 'Push-up');
  check('eight in room for eight or more: all of them, nothing more to say', P.cap(W.rows, 8).rows.length === 8 && P.cap(W.rows, 8).more === 0 && P.cap(W.rows, 20).more === 0);
  check('room for one line: how many there are', P.cap(W.rows, 1).rows.length === 0 && P.cap(W.rows, 1).more === 8);
  check('four in room for four: all four, and three in room for two: one and "+2 more"', P.cap(W.rows.slice(0, 4), 4).more === 0 && P.cap(W.rows.slice(0, 3), 2).rows.length === 1 && P.cap(W.rows.slice(0, 3), 2).more === 2);
  check('never a list it can\'t read', P.cap(null, 3).rows.length === 0 && P.cap(undefined, 0).more === 0);
}

section('Numbers that stay short');
{
  check('counts: 950, 1,240, 12.4k, 250k, 1.2M', [950, 1240, 12400, 250300, 1234567].map(P.big).join(' ') === '950 1,240 12.4k 250k 1.2M', [950, 1240, 12400, 250300, 1234567].map(P.big));
  check('time: 24 min, 99 min, 1:40 h, 2:05 h, 12 h', [24, 99, 100, 125, 720].map((m) => { const t = P.time(m); return `${t.value} ${t.unit}`; }).join(', ') === '24 min, 99 min, 1:40 h, 2:05 h, 12 h', [24, 99, 100, 125, 720].map((m) => P.time(m)));
  const long = workoutOn(D0, 'A very long day', 400, [{ moveId: 'push_std', sets: sets(120, 15) }]);
  const lm = P.workout(S, long);
  check('a long workout is capped at three hours, as the app\'s totals are', `${lm.stats[0].value} ${lm.stats[0].unit}` === '3:00 h' && lm.stats[1].value === '120');
  check('how far apart two days are: days, then weeks, then months', [3, 13, 14, 41, 84, 200].map((n) => P.apart(D0 - n, D0)).join(', ') === '3 days, 13 days, 2 weeks, 6 weeks, 3 months, 7 months', [3, 13, 14, 41, 84, 200].map((n) => P.apart(D0 - n, D0)));
}

section('A week\'s recap');
{
  const K = P.week(S, D0);
  check('days done of those planned, and the week it is', K.layout === 'week' && K.done === 4 && K.planned === 4 && K.hero === '4' && K.title === 'workouts' && K.date === 'Dec 7 to 13', [K.done, K.planned, K.date]);
  check('a mark for each day: four workouts, a light day, the weekend ahead', K.days.map((d) => d.state).join() === 'work,work,light,work,work,rest,rest' && K.days.map((d) => d.letter).join('') === 'MTWTFSS' && K.days[4].today === true, K.days.map((d) => d.state));
  check('minutes and sets, summed over the week\'s workouts', `${K.stats[0].value} ${K.stats[0].unit}` === '97 min' && K.stats[1].value === String(3 + 4 + 3 + TODAY.doneSets), K.stats);
  check('and the streak', K.streak === `${streak}-day streak` && K.stats[2].value === String(streak));
  check('its workouts by day, with their minutes', K.rows.length === 4 && K.rows[0].name === 'Mon · Arms and abs' && K.rows[0].detail === '22 min' && K.rows[3].name === 'Fri · Chest, arms and abs', K.rows);
  check('no body weight and no name unless switched on', K.body === '' && K.by === '' && !/Alex|150\./.test(words(K)));
  const on = P.week(S, D0, { bodyWeight: true, name: true, date: false });
  check('with them on: this week\'s weigh-in and the first name; the date off', on.body === 'Weight 150.4 lb' && on.by === 'by Alex' && on.date === '', [on.body, on.by]);
  check('a week that runs over a month\'s end names both months', P.week(S, B.dayFromStr('2026-12-01')).date === 'Nov 30 to Dec 6');
  const mid = P.week(Object.assign({}, S, { log: S.log.filter((l) => l.day <= WS + 1) }), WS + 1);
  check('on Tuesday: two done, Thursday and Friday still ahead', mid.done === 2 && mid.planned === 4 && mid.days.map((d) => d.state).join() === 'work,work,rest,plan,plan,rest,rest' && mid.days[1].today, mid.days.map((d) => d.state));
  check('a week never counts a day after the one it\'s made on', P.week(S, WS + 1).done === 2);
  check('the day to make a week\'s post of: this week once it has a workout, else last week', P.weekDay(S, D0) === D0 && P.weekDay(S, WS + 7) === WS + 6 && P.weekDay(S, WS + 21) === null);
  const one = P.week(Object.assign({}, S, { log: S.log.filter((l) => l.day < WS || l.day === WS) }), WS);
  check('one workout is "1 workout"', one.hero === '1' && one.title === 'workout' && /^My week with Gradient Health: 1 workout\.$/.test(one.text), [one.hero, one.title, one.text]);
}

section('A milestone');
{
  const list = P.milestones(S);
  check('the workouts\' celebrations, the newest workout\'s first, its personal best before the rest', list.length === 3 && list.map((x) => `${x.day - D0}:${x.kind}`).join() === '0:pr,0:weight,-3:level', list.map((x) => `${x.day - D0}:${x.kind}`));
  const pr = P.milestone(S, list.find((x) => x.kind === 'pr'));
  check('a personal best: what it was, the day, the session and the streak', pr.eyebrow === 'Personal best' && pr.title === '12 push-up' && pr.date === 'Dec 11, 2026' && pr.sub === 'Chest, arms and abs' && pr.streak === `${streak}-day streak` && pr.kind === 'pr', pr);
  const up = P.milestone(S, list.find((x) => x.kind === 'weight'));
  check('a heavier weight, with the weight', up.eyebrow === 'Heavier weight' && up.title === '25 lb goblet squat', up.title);
  check('with weights off, without it', P.milestone(S, list.find((x) => x.kind === 'weight'), { weights: false }).title === 'Goblet squat');
  check('a level up', P.milestone(S, list.find((x) => x.kind === 'level')).eyebrow === 'Level up' && P.milestone(S, list.find((x) => x.kind === 'level')).title === 'Push-ups: level 4 of 9');
  check('a weight is taken out of the words however it\'s written', ['New best: bench press, 135 lb × 8', 'Heavier: 12.5 kg goblet squat', 'New best: 20 push-ups', 'Heavier: 40 lb dumbbell row'].map(P.noLoad).join('|') === 'New best: bench press|Heavier: goblet squat|New best: 20 push-ups|Heavier: dumbbell row', ['New best: bench press, 135 lb × 8', 'Heavier: 12.5 kg goblet squat', 'New best: 20 push-ups', 'Heavier: 40 lb dumbbell row'].map(P.noLoad));
  check('never the name unless it\'s on, and the words said with it never', pr.by === '' && P.milestone(S, list[0], { name: true }).by === 'by Alex' && pr.text === 'A new personal best with Gradient Health.');
  check('without one, the newest; with none, no post', P.milestone(S).title === pr.title && P.milestone(B.newState({ goals: ['abs'] }, {}, D0)) === null);
  check('a kind the app doesn\'t have is no milestone', P.milestone(S, { kind: 'nonsense', text: 'x', day: D0 }) === null);
}

section('A before and after');
{
  const a = { id: 'aaa', day: D0 - 31, pose: 'front' }, z = { id: 'zzz', day: D0 - 1, pose: 'front' };
  const F = P.photos(S, a, z);
  check('the two photos, the earlier first, each with its date', F.layout === 'photos' && F.before.id === 'aaa' && F.after.id === 'zzz' && F.before.label === `Before · ${B.fmtDay(D0 - 31, false)}, 2026` && F.after.label === 'After · Dec 10, 2026', [F.before, F.after]);
  check('and how far apart they are', F.title === '4 weeks apart' && F.alt === 'Before and after photos, 4 weeks apart.', F.title);
  check('given the other way round, still before then after', P.photos(S, z, a).before.id === 'aaa');
  check('no weight, no measurements, no name: off unless switched on', F.body === '' && F.facts.length === 0 && F.by === '' && !/lb|\bin\b|waist|arm|Alex/i.test(words(Object.assign({}, F, { text: '', alt: '', title: '', eyebrow: '' }))), F);
  const on = P.photos(S, a, z, { bodyWeight: true, measures: true, name: true, date: false });
  // (157.6 lb to 150.4 lb: the change between the numbers as they'd be shown, not 7.3 from the kilograms.)
  check('with them on: the change in weight and in each measurement, signed, in the person\'s units', on.facts.join('|') === '−7.2 lb|Waist −1 in|Left arm +0.3 in|Right arm the same' && on.body === on.facts.join(' · ') && on.by === 'by Alex', on.facts);
  check('the dates off: Before and After alone', on.before.label === 'Before' && on.after.label === 'After');
  const far = P.photos(S, a, { id: 'zzz', day: D0 - 12, pose: 'front' }, { bodyWeight: true, measures: true });
  check('a photo with nothing logged near it says nothing of weight or measurements', far.facts.length === 0 && far.body === '');
  check('two from the same day', P.photos(S, a, { id: 'b', day: a.day, pose: 'front' }).title === 'The same day');
  check('one photo is no before and after', P.photos(S, a, null) === null && P.photos(S, null, null) === null);
}

section('The person\'s own line');
{
  check('one line of 80 characters at most, its spaces tidied', P.cleanLine('  a\tb\n\nc  ') === 'a b c' && P.cleanLine('x'.repeat(200)).length === 80 && P.LINE_MAX === 80);
  check('nothing typed is no line', P.cleanLine('') === '' && P.cleanLine(null) === '' && P.cleanLine('   \n ') === '' && P.workout(S, TODAY, { line: null }).line === '');
  check('it\'s kept as typed, marks and all (the drawing only ever writes it as text)', P.cleanLine('<b>5 × 5</b> & "done" 💪') === '<b>5 × 5</b> & "done" 💪');
}

section('What there is to share, and where from');
{
  check('from a finished workout: it first, then the week, a milestone', P.available(S, D0, 'workout', { entry: TODAY }).join() === 'workout,week,milestone');
  check('from Progress: the week first', P.available(S, D0, 'progress').join() === 'week,workout,milestone');
  check('with two photos of a pose: a before and after too, first from compare', P.available(S, D0, 'progress', { pairs: true }).join() === 'week,workout,milestone,photos' && P.available(S, D0, 'photos', { pairs: true })[0] === 'photos');
  const fresh = B.newState({ goals: ['abs'] }, {}, D0);
  check('someone new has nothing to share yet', P.available(fresh, D0, 'progress').length === 0 && P.available(fresh, D0, 'photos', { pairs: true }).join() === 'photos');
  check('every layout has a name for the composer', P.LAYOUTS.map(([k]) => k).join() === 'workout,week,milestone,photos,route' && P.LAYOUTS.every(([, n]) => typeof n === 'string' && n.length > 3));
}

section('Nothing but the state');
{
  const src = (await import('node:fs')).readFileSync(new URL('../src/posts.js', import.meta.url), 'utf8');
  check('what a post holds is worked out with no page, no network and no storage', !/\bfetch\(|XMLHttpRequest|localStorage|indexedDB|document\.|AndroidBridge/.test(src));
  const before = JSON.stringify(S);
  P.workout(S, TODAY, { bodyWeight: true, name: true }); P.week(S, D0, { bodyWeight: true }); P.milestone(S); P.photos(S, { id: 'a', day: D0 - 31 }, { id: 'b', day: D0 }, { bodyWeight: true, measures: true });
  check('and making one changes nothing in it', JSON.stringify(S) === before);
}

section('A route: its shape, never where it was');
{
  const GH2 = load('src/activity.js'), A = GH2.activity;
  // A walk of about 3 km from a door: out along a street, round a corner and back another way.
  const LAT = 40.7812, LON = -73.9665, M1 = 111195, ML = M1 * Math.cos((LAT * Math.PI) / 180), start = D0 * B.DAY_MS + 13 * 3600000;
  const corners = [[0, 0], [900, 0], [900, 600], [0, 600], [0, 60]], pts = [];
  let t = start;
  for (let i = 1; i < corners.length; i++) { const [a, b] = [corners[i - 1], corners[i]], len = Math.hypot(b[0] - a[0], b[1] - a[1]); for (let x = 0; x < len; x += 1.4) { pts.push([t, LAT + (a[1] + ((b[1] - a[1]) * x) / len) / M1, LON + (a[0] + ((b[0] - a[0]) * x) / len) / ML, null, 5, 1.4, 0]); t += 1000; } }
  const act = A.build(S, { id: 'r1', type: 'walk', title: 'Maple Street loop', start, end: t, points: pts, movingMs: t - start, steps: null });
  const m = P.route(S, act, {});
  const text = JSON.stringify(m);
  check('distance, time and pace, in the person\'s units', m.stats.map((x) => x.label).join() === 'Distance,Time,Pace' && m.stats[0].unit === 'mi' && Math.abs(Number(m.stats[0].value) - act.distanceM / 1609.344) < 0.02 && m.stats[2].unit === '/mi', m.stats);
  check('no coordinate is in it, in any form: only the line\'s shape in a box', !/40\.7|73\.9|7396|4078/.test(text) && m.shape.lines.flat().every(([x, y]) => x >= 0 && x <= 1 && y >= 0 && y <= 1) && Math.abs(Math.max(m.shape.w, m.shape.h) - 1) < 1e-6, [m.shape.w, m.shape.h]);
  check('the name given to it stays off (it may be a place\'s), until it\'s switched on', m.title === 'Morning walk' || (/walk$/.test(m.title) && !/Maple/.test(text)), m.title);
  check('switched on, it\'s there', P.route(S, act, { place: true }).title === 'Maple Street loop');
  const all = P.route(S, act, { ends: false });
  const len = (s) => s.lines.reduce((a, l) => a + l.slice(1).reduce((q, p, i) => q + Math.hypot(p[0] - l[i][0], p[1] - l[i][1]), 0), 0);
  // (Scaled by each one's own box: both are the block's 900 m wide.)
  check('the first and last 200 m are left off until that\'s switched off', Math.abs((len(all.shape) - len(m.shape)) * 900 - 400) < 60 && m.ends && !all.ends, [len(all.shape) * 900, len(m.shape) * 900]);
  check('its switches: where it starts and ends, its name, the date, and theirs', P.switches(S, 'route', { act }).map(([k]) => k).join() === 'ends,place,date,name' && P.switches(S, 'route', { act: Object.assign({}, act, { title: A.defaultTitle('walk', start) }) }).map(([k]) => k).join() === 'ends,date,name', P.switches(S, 'route', { act }));
  check('offered first from an activity, and nowhere else', P.available(S, D0, 'activity', { act })[0] === 'route' && !P.available(S, D0, 'progress', {}).includes('route') && !P.available(S, D0, 'activity', { act: Object.assign({}, act, { route: null }) }).includes('route'));
  check('no route, no post', P.route(S, Object.assign({}, act, { route: null }), {}) === null);
}

done();
