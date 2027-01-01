// While you train (src/live.js, GH.live): what the voice coach says and when, and what the
// lock-screen notification shows, from the workout player's events alone. Whole scripted workouts
// are played through it (a made-up player sends the events a real one would, a count a second on
// every clock), with pauses, skips, time added, a workout closed and resumed, a page that slept
// through a rest, and a slow voice: the lines and their order, that it never talks over itself,
// that a line that missed its time is dropped, that nothing is said twice, the counts at the
// move's own pace, each setting, and the notification at every moment. Then the pieces the page and
// the Android app share: the bridge's methods, the words Android sends back, the service's
// declaration.
// Usage: node test/live.mjs
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { load, check, section, done, root } from './lib.mjs';

const GH = load('src/data/moves.js', 'src/live.js');
const L = GH.live;
const read = (p) => readFileSync(join(root, p), 'utf8');
const T0 = Date.UTC(2026, 10, 2, 18, 0, 0);
const SEC = 1000;

// A made-up player: the events of the contract, in the order and at the times a real one sends them.
class Run {
  constructor() { this.t = T0; this.ev = []; }
  wait(s) { this.t += Math.round(s * SEC); return this; }
  emit(type, data) { this.ev.push({ t: this.t, type, data: data || {} }); return this; }
  // A clock: one count a second from `from` down to `to` seconds left (each a second apart).
  clock(of, rest, from = of, to = 1) { for (let left = from; left >= to; left--) { this.emit('count', { left, of, rest: !!rest }); this.t += SEC; } return this; }
  start(title, steps, at = 0) { return this.emit('start', { title, steps, at }); }
  step(d) { return this.emit('step', Object.assign({ kind: 'set', side: null, reps: null, secs: null, set: null, of: null, load: null, cue: null, first: false, next: null }, d)); }
  rest(secs, next, nextSide = null) { return this.emit('rest', { secs, next, nextSide }); }
}
const ALL = { voice: true, moves: true, counts: true, cues: true, lock: true };
const play = (run, prefs = ALL, o = {}) => L.script(run.ev, Object.assign({ prefs }, o));
const lines = (out) => out.said.map((x) => x.text);
const secAt = (x) => Math.round((x.at - T0) / 100) / 10;
const find = (out, text) => out.said.find((x) => x.text === text);
const numbers = (out, from = 0, to = Infinity) => out.said.filter((x) => /^\d+$/.test(x.text) && x.at >= T0 + from * SEC && x.at < T0 + to * SEC);
// The mouth's rules, on any run: one line at a time, nothing twice, plain words.
function rules(out, pace = 1) {
  const bad = [];
  const keys = new Set();
  out.said.forEach((x, i) => {
    if (keys.has(x.key)) bad.push(`twice: ${x.text}`);
    keys.add(x.key);
    const nx = out.said[i + 1];
    if (nx && !x.cut && nx.at < x.at + Math.round(L.est(x.text) * pace)) bad.push(`"${nx.text}" over "${x.text}"`);
    if (/\b\d+(\.\d+)? ?(s|lb|kg|min)\b|[–—·×]/.test(x.text)) bad.push(`not as it's said: ${x.text}`);
    if (x.text.split(/\s+/).length > 12) bad.push(`long: ${x.text}`);
  });
  return bad;
}

section('Words');
check('seconds as they\'re said: 45 seconds, 1 minute, 90 seconds, 2 minutes, 2 and a half minutes', [45, 60, 90, 120, 150, 200, 1].map(L.secs).join('|') === '45 seconds|1 minute|90 seconds|2 minutes|2 and a half minutes|3 minutes 20 seconds|1 second', [45, 60, 90, 120, 150, 200, 1].map(L.secs));
check('what the screen abbreviates is said in full: lb, kg, s, min, a half, a slash between numbers', L.clean('10 lb dumbbells') === '10 pound dumbbells' && L.clean('25 lb') === '25 pounds' && L.clean('about 7.5 kg') === 'about 7.5 kilograms' && L.clean('1 lb') === '1 pound' && L.clean('90/90 switches · 30 s') === '90 90 switches, 30 seconds' && L.clean('2½ min') === '2 and a half minutes', [L.clean('10 lb dumbbells'), L.clean('about 7.5 kg'), L.clean('90/90 switches · 30 s'), L.clean('2½ min')]);
check('signs a voice would spell out are gone, letters of any language stay', L.clean('Café – curl <b>') === 'Café, curl b' && L.clean('  Row  &  press ') === 'Row and press', [L.clean('Café – curl <b>'), L.clean('  Row  &  press ')]);
const CURL = { kind: 'set', name: 'Single-arm curl', side: 'L', reps: 12, set: 1, of: 3, load: null };
check('a move the first time: "Single-arm curl, left arm, 12 reps."', L.intro(CURL, null, 'arm') === 'Single-arm curl, left arm, 12 reps.', L.intro(CURL, null, 'arm'));
check('its other side says only that: "Right arm, 12 reps."', L.intro(Object.assign({}, CURL, { side: 'R' }), CURL, 'arm') === 'Right arm, 12 reps.', L.intro(Object.assign({}, CURL, { side: 'R' }), CURL, 'arm'));
check('its next set: "Set 2, left arm, 12 reps.", and the last one "Last set, ..."', L.intro(Object.assign({}, CURL, { set: 2 }), CURL, 'arm') === 'Set 2, left arm, 12 reps.' && L.intro(Object.assign({}, CURL, { set: 3 }), Object.assign({}, CURL, { set: 2 }), 'arm') === 'Last set, left arm, 12 reps.', L.intro(Object.assign({}, CURL, { set: 3 }), Object.assign({}, CURL, { set: 2 }), 'arm'));
check('a weight is said once, in words: "Goblet squat, 1 rep, 25 pounds."', L.intro({ kind: 'set', name: 'Goblet squat', reps: 1, set: 1, of: 2, load: '25 lb' }, null, 'leg') === 'Goblet squat, 1 rep, 25 pounds.' && L.intro({ kind: 'set', name: 'Goblet squat', reps: 8, set: 2, of: 2, load: '25 lb' }, { name: 'Goblet squat', set: 1, load: '25 lb' }, 'leg') === 'Last set, 8 reps.', L.intro({ kind: 'set', name: 'Goblet squat', reps: 1, set: 1, of: 2, load: '25 lb' }, null, 'leg'));
check('a hold says its time, a test has no number', L.intro({ kind: 'set', name: 'Side plank', side: 'R', secs: 20 }, null, 'arm') === 'Side plank, right arm, 20 seconds.' && L.intro({ kind: 'test', name: 'Left vs right curl test', side: 'L' }, null, 'side') === 'Left vs right curl test, left side, as many good reps as you can.');
check('a rest: "Rest 45 seconds. Next: incline push-up."', L.restLine({ secs: 45, next: 'Incline push-up' }, { name: 'Band curl' }, 'side') === 'Rest 45 seconds. Next: incline push-up.', L.restLine({ secs: 45, next: 'Incline push-up' }, { name: 'Band curl' }, 'side'));
check('with its side, and nothing about what\'s next when it\'s the same move (but its side, when that changes)', L.restLine({ secs: 60, next: 'Single-arm curl', nextSide: 'L' }, { name: 'Band curl' }, 'side') === 'Rest 1 minute. Next: single-arm curl, left side.' && L.restLine({ secs: 90, next: 'Band curl' }, { name: 'Band curl' }, 'side') === 'Rest 90 seconds.' && L.restLine({ secs: 30, next: 'Single-arm curl', nextSide: 'R' }, { name: 'Single-arm curl', side: 'L' }, 'side') === 'Rest 30 seconds. Next: right side.' && L.restLine({ secs: 30, next: 'Single-arm curl', nextSide: 'L' }, { name: 'Single-arm curl', side: 'L' }, 'side') === 'Rest 30 seconds.');
check('a short finish', L.finishLine({ minutes: 24 }) === 'Workout done. 24 minutes. Nice work.' && L.finishLine({}) === 'Workout done. Nice work.');
check('the settings: both off until turned on, everything it says on until turned off, whatever is saved', JSON.stringify(L.prefs({ profile: { prefs: {} } })) === JSON.stringify({ voice: false, moves: true, counts: true, cues: true, lock: false }) && L.prefs({ profile: { prefs: { live: { voice: 1, lock: 'yes', cues: false } } } }).voice === false && L.prefs({ profile: { prefs: { live: { voice: true, lock: true, cues: false } } } }).cues === false && L.prefs({ profile: { prefs: { live: 'x' } } }).lock === false && L.prefs(null).voice === false);

section('The moves\' pace');
check('a move with a way down and a way up is counted at the figure\'s pace (a band curl: 3.55 s a rep)', L.tempoOf({ name: 'Band curl' }) === 3550 && L.tempoOf({ name: 'Incline push-up' }) === 3550 && L.tempoOf({ name: 'Paused concentration curl' }) === 4300, [L.tempoOf({ name: 'Band curl' }), L.tempoOf({ name: 'Paused concentration curl' })]);
check('a hold, a flowing move and a move it doesn\'t know have none', L.tempoOf({ name: 'Side plank' }) === null && L.tempoOf({ name: 'Jumping jacks' }) === null && L.tempoOf({ name: 'Left vs right curl test' }) === null);
check('by its id, or the pace itself, when the player gives one', L.tempoOf({ name: 'x', id: 'curl_band' }) === 3550 && L.tempoOf({ name: 'x', tempo: 2.5 }) === 2500);
check('a dead bug counts each side (half its cycle)', L.tempoOf({ name: 'Dead bug' }) === Math.round(GH.moves.secPerRep(GH.moves.MOVES.ab_deadbug) * 500));
check('a set\'s side is an arm or a leg; a stretch\'s, and an unknown move\'s, a side', L.limbOf({ name: 'Single-arm curl', kind: 'set' }) === 'arm' && L.limbOf({ name: 'One-leg slide curl', kind: 'set' }) === 'arm' && L.limbOf({ name: 'Hip flexor stretch', kind: 'cooldown' }) === 'side' && L.limbOf({ name: 'Nothing', kind: 'set' }) === 'side' && ['squat', 'hinge', 'glute'].some((f) => Object.values(GH.moves.MOVES).some((m) => m.family === f && m.uni && L.limbOf({ name: m.name, kind: 'set' }) === 'leg')));

/* ---------------------------------------------------------------- a whole workout */
// Chest and arms, nine steps: a timed warm-up, two sets of push-ups with rests (one skipped), a
// single-arm curl with its changeover, paused on the second side, a side plank held on both sides,
// a finisher round and a stretch.
function workout() {
  const r = new Run();
  r.start('Chest and arms', 9);
  // 0: Arm circles, 30 s. Start is tapped after 6 s; the 3-2-1 before it takes 3 more.
  r.step({ i: 0, kind: 'warmup', name: 'Arm circles', secs: 30, cue: 'Arms out to the sides.', first: true, next: 'Incline push-up' });
  r.wait(9).clock(30);
  const m = { warmEnd: r.t };
  // 1: Incline push-up, set 1 of 2: all twelve, then a rest that runs out.
  r.step({ i: 1, name: 'Incline push-up', reps: 12, set: 1, of: 2, cue: 'Hands on the couch edge, shoulder-width.', first: true, next: 'Incline push-up' });
  m.push1 = r.t;
  r.wait(54).rest(45, 'Incline push-up');
  m.rest1 = r.t;
  r.clock(45, true).emit('restEnd', { skipped: false });
  // 2: set 2 of 2, done after five reps; the rest after it is skipped 20 s in.
  r.step({ i: 2, name: 'Incline push-up', reps: 12, set: 2, of: 2, cue: 'Hands on the couch edge, shoulder-width.', first: true, next: 'Single-arm curl' });
  m.push2 = r.t;
  r.wait(25).rest(45, 'Single-arm curl', 'L');
  m.rest2 = r.t;
  r.clock(45, true, 45, 26).emit('restEnd', { skipped: true });
  // 3: Single-arm curl, left, then the changeover, then right: paused 10 s in, for 20 s.
  r.step({ i: 3, name: 'Single-arm curl', side: 'L', reps: 12, set: 1, of: 1, load: '10 lb dumbbell', cue: 'Elbow pinned to your side.', next: 'Single-arm curl' });
  m.curlL = r.t;
  r.wait(50).emit('switch', { side: 'R', secs: 5 });
  m.sw = r.t;
  r.clock(5, false);
  r.step({ i: 4, name: 'Single-arm curl', side: 'R', reps: 12, set: 1, of: 1, load: '10 lb dumbbell', cue: 'Elbow pinned to your side.', next: 'Side plank' });
  m.curlR = r.t;
  r.wait(10).emit('pause');
  m.pause = r.t;
  r.wait(20).emit('resume');
  m.resume = r.t;
  r.wait(22).rest(60, 'Side plank', 'L');
  m.rest3 = r.t;
  // (15 s more are added with 30 s left.)
  r.clock(60, true, 60, 31).clock(75, true, 45, 1).emit('restEnd', { skipped: false });
  // 5: Side plank, left, 20 s: started after 4 s, paused with 12 s left for 10 s.
  r.step({ i: 5, name: 'Side plank', side: 'L', secs: 20, set: 1, of: 1, next: 'Side plank' });
  m.plankL = r.t;
  r.wait(4).clock(20, false, 20, 13).emit('pause');
  m.plankPause = r.t;
  r.wait(10).emit('resume');
  m.plankResume = r.t;
  r.clock(20, false, 12, 1).emit('switch', { side: 'R', secs: 5 });
  r.clock(5, false);
  r.step({ i: 6, name: 'Side plank', side: 'R', secs: 20, set: 1, of: 1, next: 'Jumping jacks' });
  m.plankR = r.t;
  r.wait(3).clock(20);
  // 7: one finisher round, 40 s, starting at once; 8: a stretch.
  r.step({ i: 7, kind: 'interval', name: 'Jumping jacks', secs: 40, set: 1, of: 1, next: 'Child\'s pose' });
  m.jacks = r.t;
  r.clock(40);
  r.step({ i: 8, kind: 'cooldown', name: 'Child\'s pose', secs: 30, next: null });
  m.pose = r.t;
  r.wait(2).clock(30);
  r.emit('done', { title: 'Chest and arms', minutes: 9 });
  m.done = r.t;
  return { r, m };
}

section('A whole workout, as it\'s said');
{
  const { r, m } = workout();
  const out = play(r);
  const said = lines(out);
  const want = [
    'Arm circles, 30 seconds.', 'Arms out to the sides.', 'Go', 'Halfway', '10 seconds', '3', '2', '1',
    'Incline push-up, 12 reps.', 'Hands on the couch edge, shoulder-width.', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12',
    'Rest 45 seconds.', '10 seconds',
    'Last set, 12 reps.', '1', '2', '3', '4', '5',
    'Rest 45 seconds. Next: single-arm curl, left side.',
    'Single-arm curl, left arm, 12 reps, 10 pound dumbbell.', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12',
    'Switch sides',
    'Right arm, 12 reps.', '1',
    'Paused', 'Back to it',
    'Rest 1 minute. Next: side plank, left side.', '10 seconds',
    'Side plank, left arm, 20 seconds.', 'Go', 'Paused', 'Back to it', '10 seconds', '3', '2', '1',
    'Switch sides',
    'Right arm, 20 seconds.', 'Go', '10 seconds', '3', '2', '1',
    'Jumping jacks, 40 seconds.', 'Halfway', '10 seconds', '3', '2', '1',
    'Child\'s pose, 30 seconds.', 'Go', 'Halfway', '10 seconds', '3', '2', '1',
    'Workout done. 9 minutes. Nice work.',
  ];
  check(`every line, in order (${want.length} lines)`, JSON.stringify(said) === JSON.stringify(want), said.map((x, i) => (x === want[i] ? null : `#${i}: said "${x}", wanted "${want[i]}"`)).filter(Boolean).slice(0, 6).concat(said.length !== want.length ? [`${said.length} lines`] : []));
  check('it never talks over itself, says nothing twice, and says numbers as words', rules(out).length === 0, rules(out));
  // The warm-up's clock: go as it starts, halfway at 15 s, then 10 s, 3, 2, 1 on their seconds.
  const w = out.said.slice(2, 8).map((x) => Math.round((m.warmEnd - x.at) / 100) / 10);
  check('the hold\'s marks land on their seconds: go at 30 left, halfway at 15, then 10, 3, 2, 1', JSON.stringify(w) === JSON.stringify([30, 15, 10, 3, 2, 1]), w);
  // The reps: after the move and its cue are said and a moment to get set, one every 3.55 s.
  const reps = numbers(out, (m.push1 - T0) / SEC, (m.rest1 - T0) / SEC);
  const gaps = reps.slice(1).map((x, i) => x.at - reps[i].at);
  const cueEnd = find(out, 'Hands on the couch edge, shoulder-width.');
  check('reps are counted at the move\'s pace, a rep after the cue ends and a moment to get set', reps.length === 12 && gaps.every((g) => g === 3550) && reps[0].at === cueEnd.at + L.est(cueEnd.text) + L.LEAD + 3550, { n: reps.length, gaps: [...new Set(gaps)], first: reps[0] && reps[0].at - cueEnd.at });
  check('the cue is said the first time only: not again on the second set', said.filter((x) => x === 'Hands on the couch edge, shoulder-width.').length === 1);
  check('a move this person has met before gets no cue', !said.includes('Elbow pinned to your side.'));
  check('"Done" stops the count: five of the second set\'s twelve', numbers(out, (m.push2 - T0) / SEC, (m.rest2 - T0) / SEC).map((x) => x.text).join() === '1,2,3,4,5');
  check('a skipped rest never says "10 seconds"', !out.said.some((x) => x.text === '10 seconds' && x.at > m.rest2 && x.at < m.curlL));
  // The pause, 10 s into the right side: what's being said stops, "Paused", and no count after.
  const paused = out.said.filter((x) => x.text === 'Paused');
  check('a pause is said at once, and the reps aren\'t counted on after it', paused[0].at === m.pause && numbers(out, (m.pause - T0) / SEC, (m.rest3 - T0) / SEC).length === 0 && find(out, 'Back to it').at === m.resume, { paused: secAt(paused[0]), resume: secAt(find(out, 'Back to it')) });
  // The third rest: 15 s added with 30 s left, so "10 seconds" comes once, 10 s before the new end.
  const rest3End = m.rest3 + 75 * SEC;
  const tens = out.said.filter((x) => x.text === '10 seconds' && x.at > m.rest3 && x.at < m.plankL);
  check('time added to a rest moves its "10 seconds" with the end', tens.length === 1 && tens[0].at === rest3End - 10 * SEC, tens.map(secAt));
  // The plank paused with 12 s left for 10 s: its marks follow the end as it moved.
  const plankEnd = m.plankResume + 12 * SEC;
  const marks = out.said.filter((x) => x.at >= m.plankResume && x.at < plankEnd).map((x) => [x.text, Math.round((plankEnd - x.at) / 100) / 10]);
  check('a hold paused and resumed keeps its marks on the clock: 10 seconds, 3, 2, 1', JSON.stringify(marks) === JSON.stringify([['Back to it', 12], ['10 seconds', 10], ['3', 3], ['2', 2], ['1', 1]]), marks);
  check('a 20 s hold has no "halfway" (it would be the 10 seconds), a 40 s round started at once has no "go" over its name', !out.said.some((x) => x.text === 'Halfway' && x.at > m.plankL && x.at < m.jacks) && !out.said.some((x) => x.text === 'Go' && x.at >= m.jacks && x.at < m.pose));
  check('the finish is the last thing said', said[said.length - 1] === 'Workout done. 9 minutes. Nice work.' && out.said[out.said.length - 1].at === m.done);
}

section('What it says is set in Settings');
{
  const { r } = workout();
  check('voice off: nothing, whatever else is on', play(r, { voice: false, lock: true }).said.length === 0);
  const noMoves = lines(play(r, Object.assign({}, ALL, { moves: false })));
  check('moves off: no move, rest, switch, pause or finish lines; the counts and cues stay', !noMoves.some((x) => /reps\.|seconds\.|^Rest|Switch|Paused|Back to it|Workout done/.test(x)) && noMoves.includes('Arms out to the sides.') && noMoves.includes('Go') && noMoves.includes('12'), noMoves.slice(0, 12));
  const noCounts = lines(play(r, Object.assign({}, ALL, { counts: false })));
  check('counts off: no reps counted, no go, halfway, 10 seconds or 3-2-1', !noCounts.some((x) => /^\d+$|^Go$|^Halfway$|^10 seconds$/.test(x)) && noCounts.includes('Incline push-up, 12 reps.') && noCounts.includes('Rest 45 seconds.'), noCounts.filter((x) => /^\d+$|^Go$|^Halfway$|^10 seconds$/.test(x)));
  const noCues = lines(play(r, Object.assign({}, ALL, { cues: false })));
  check('cues off: none', !noCues.some((x) => /Arms out|couch edge/.test(x)) && noCues.includes('Arm circles, 30 seconds.'));
  for (const p of [Object.assign({}, ALL, { moves: false }), Object.assign({}, ALL, { counts: false }), Object.assign({}, ALL, { cues: false })]) {
    const bad = rules(play(r, p));
    if (bad.length) check('the rules hold with a part off', false, bad);
  }
  // With no line before them, the counts start a moment after the step comes.
  const a = new Run().start('Arms', 1).step({ i: 0, name: 'Band curl', reps: 3, set: 1, of: 1 });
  const only = play(a, { voice: true, moves: false, cues: false, counts: true });
  check('counts alone start a moment after the step shows', only.said.map((x) => x.at - T0).join() === [1, 2, 3].map((k) => L.LEAD + k * 3550).join(), only.said.map((x) => x.at - T0));
  // Turned off in the middle: what's being said stops and nothing more comes.
  let on = true;
  const b = new Run().start('Arms', 1).step({ i: 0, name: 'Band curl', reps: 8, set: 1, of: 1 }).wait(12).emit('count', { left: 0, of: 0 });
  const mid = L.script(b.ev, { prefs: () => ({ voice: on, moves: true, counts: true, cues: true }) });
  check('(a run to compare: the count goes on to 8)', lines(mid).join() === 'Band curl, 8 reps.,1,2,3,4,5,6,7,8');
  const c = L.coach({ prefs: () => ({ voice: on, moves: true, counts: true, cues: true }) });
  c.event('start', { title: 'Arms', steps: 1 }, T0);
  c.event('step', { i: 0, kind: 'set', name: 'Band curl', reps: 8, set: 1, of: 1 }, T0);
  const first = c.next(T0);
  on = false;
  const after = c.next(T0 + 500);
  check('the voice turned off mid-line: it stops, and what was waiting is let go', first.say.text === 'Band curl, 8 reps.' && after.hush === true && after.say === null && after.wake === null && c.state.plan.length === 0, after);
}

section('The mouth: one line at a time, late lines dropped');
{
  // A voice five times slower than expected, and a move counted every 1.2 s: a number takes longer
  // to say than the gap to the next. Numbers are skipped, never queued up or said late.
  const r = new Run().start('Fast', 1).step({ i: 0, name: 'Quick step', reps: 20, set: 1, of: 1 }).wait(60).emit('done', { minutes: 1 });
  const out = play(r, ALL, { pace: 5, tempo: () => 1200 });
  const nums = out.said.filter((x) => /^\d+$/.test(x.text));
  const first = nums[0];
  const late = nums.map((x) => (x.at - first.at) - (Number(x.text) - Number(first.text)) * 1200);
  check('a slow voice skips counts instead of falling behind', nums.length >= 5 && nums.length < 20 && late.every((d) => d >= 0 && d <= L.KEEP.count), { said: nums.map((x) => x.text).join(), late: Math.max(...late) });
  check('and still never talks over itself', rules(out, 5).length === 0, rules(out, 5));
  // The counts follow the real end of the move's line, however long the voice took.
  const slow = play(new Run().start('Arms', 1).step({ i: 0, name: 'Band curl', reps: 2, set: 1, of: 1 }), ALL, { pace: 2 });
  const intro = slow.said[0];
  check('a slower voice moves the first count with it (a moment after the line ends)', slow.said[1].text === '1' && slow.said[1].at === intro.at + L.est(intro.text) * 2 + L.LEAD + 3550, slow.said.map((x) => x.at - T0));
  // Taps in a hurry: three steps within two seconds. Only the newest waits behind what's being said.
  const hurry = new Run().start('Arms', 3).step({ i: 0, name: 'Band curl', reps: 12, set: 1, of: 1 }).wait(0.8).step({ i: 1, name: 'Hammer curl', reps: 12, set: 1, of: 1 }).wait(0.6).step({ i: 2, name: 'Incline push-up', reps: 10, set: 1, of: 1 }).wait(8).emit('close');
  const h = play(hurry, Object.assign({}, ALL, { counts: false }));
  check('steps tapped through: the line being said ends, then only the newest step', lines(h).join('|') === 'Band curl, 12 reps.|Incline push-up, 10 reps.' && h.said[1].at === h.said[0].at + L.est(h.said[0].text), lines(h));
  // A line whose turn comes too late is dropped: a rest's line waiting behind a long cue, with the
  // rest skipped and gone by then, is never said.
  const c = L.coach({ prefs: ALL });
  c.event('start', { title: 'x', steps: 2 }, T0);
  c.event('rest', { secs: 30, next: 'Band curl' }, T0);
  check('a line still unsaid after its time is dropped, not said late', c.next(T0 + L.KEEP.line + 1).say === null && c.state.plan.every((x) => x.kind === 'mark'));
  // A line never reported finished doesn't block the next for ever.
  const d = L.coach({ prefs: ALL });
  d.event('start', { title: 'x', steps: 2 }, T0);
  d.event('step', { i: 0, kind: 'set', name: 'Band curl', reps: 12, set: 1, of: 1 }, T0);
  const one = d.next(T0);
  d.event('rest', { secs: 45, next: 'Hammer curl' }, T0 + 20000);
  const two = d.next(T0 + 20000);
  check('a line whose end was never reported is given up on, and the next one is said', one.say.text === 'Band curl, 12 reps.' && two.say && two.say.text === 'Rest 45 seconds. Next: hammer curl.', two);
  const cnt = L.coach({ prefs: Object.assign({}, ALL, { moves: false }) });
  cnt.event('start', { title: 'x', steps: 1 }, T0);
  cnt.event('step', { i: 0, kind: 'set', name: 'Band curl', reps: 3, set: 1, of: 1 }, T0);
  const c1 = cnt.next(T0 + L.LEAD + 3550).say;
  cnt.done(T0 + L.LEAD + 3550 + 400, c1.key);
  cnt.next(T0 + L.LEAD + 7100); cnt.done(T0 + L.LEAD + 7500);
  const c3 = cnt.next(T0 + L.LEAD + 10650).say;
  check('between two counts the music stays down; after the last it comes back', c1.text === '1' && c1.hold > 2500 && c1.hold <= 5300 && c3.text === '3' && c3.hold === 0, [c1, c3]);
  check('the next line coming soon is told to the voice (the music stays down between them)', one.say.hold === 0 && (() => { const e = L.coach({ prefs: ALL }); e.event('start', { title: 'x', steps: 1 }, T0); e.event('step', { i: 0, kind: 'set', name: 'Band curl', reps: 3, set: 1, of: 1, cue: 'Elbows pinned to your sides.', first: true }, T0); const s = e.next(T0).say; return s.hold > 0 && s.hold < 1000; })());
}

section('A workout closed and resumed, and a page that slept');
{
  // Two steps, the player closed (minimized) in the second, opened again where it was.
  const r = new Run().start('Arms', 4);
  r.step({ i: 0, name: 'Band curl', reps: 10, set: 1, of: 2, cue: 'Elbows pinned to your sides.', first: true, next: 'Band curl' });
  r.wait(46).rest(45, 'Band curl').wait(20).emit('close');
  const closed = r.t;
  r.wait(300).start('Arms', 4, 1).step({ i: 1, name: 'Band curl', reps: 10, set: 2, of: 2, cue: 'Elbows pinned to your sides.', first: true, next: 'Hammer curl' });
  const back = r.t;
  r.wait(8).emit('close');
  const out = play(r);
  check('closing stops the voice: the rest\'s "10 seconds" never comes', !out.said.some((x) => x.at > closed && x.at < back), out.said.filter((x) => x.at > closed && x.at < back));
  const again = out.said.filter((x) => x.at >= back);
  check('resumed: the step on screen is said in full, with its move\'s name', again[0].text === 'Band curl, 10 reps.' && again[0].at === back, again.map((x) => x.text));
  check('but not a cue it already gave in this workout', lines(out).filter((x) => x === 'Elbows pinned to your sides.').length === 1);
  check('and the rules hold across the two halves', rules(out).length === 0, rules(out));
  check('the notification goes as the player closes and comes back with it', out.cards.some((c) => c.at === closed && c.card === null) && out.cards.some((c) => c.at === back && c.card && c.card.title === 'Band curl' && c.card.text === 'Set 2 of 2 · 10 reps'));
  // Another workout the same day starts fresh: its first move's cue is said.
  const other = new Run().start('Arms', 1).step({ i: 0, name: 'Band curl', reps: 3, set: 1, of: 1, cue: 'Elbows pinned to your sides.', first: true }).wait(30).emit('done', {})
    .wait(60).start('Legs', 1).step({ i: 0, name: 'Band curl', reps: 3, set: 1, of: 1, cue: 'Elbows pinned to your sides.', first: true }).wait(30).emit('done', {});
  check('another workout gives the cue again', lines(play(other)).filter((x) => x === 'Elbows pinned to your sides.').length === 2);

  // The page asleep through a rest (the phone locked): no counts come, then everything at once,
  // 40 s after the rest was over. The coach's own clock still said "10 seconds" on time, and when
  // the page wakes only what's true now is said.
  const s = new Run().start('Arms', 3).step({ i: 0, name: 'Band curl', reps: 10, set: 1, of: 1, next: 'Incline push-up' });
  s.wait(40).rest(45, 'Incline push-up');
  const rest = s.t;
  s.wait(85).emit('restEnd', { skipped: false }).step({ i: 1, name: 'Incline push-up', reps: 10, set: 1, of: 1, next: null });
  const woke = s.t;
  s.wait(5).emit('close');
  const sl = play(s);
  const ten = sl.said.find((x) => x.text === '10 seconds');
  check('with no counts from a sleeping page, "10 seconds" still comes 10 s before the rest ends', !!ten && ten.at === rest + 35 * SEC, ten && secAt(ten));
  check('waking late says the step that\'s on now, once', sl.said.filter((x) => x.at >= woke).map((x) => x.text).join('|') === 'Incline push-up, 10 reps.');
  // Counts that come late (a page running slow) never push the end later; one that comes much
  // later than a second and a half is a new end.
  const c = L.coach({ prefs: ALL });
  c.event('start', { title: 'x', steps: 1 }, T0);
  c.event('step', { i: 0, kind: 'set', name: 'Side plank', secs: 30 }, T0);
  c.event('count', { left: 30, of: 30 }, T0 + 5000);
  c.event('count', { left: 29, of: 30 }, T0 + 6400); // 400 ms late
  c.event('count', { left: 28, of: 30 }, T0 + 7000);
  const end = c.state.timer.end;
  c.event('count', { left: 27, of: 30 }, T0 + 11000); // the clock stood still for 3 s
  check('a late count doesn\'t move the end; a clock that stood still does', end === T0 + 35000 && c.state.timer.end === T0 + 38000, [end - T0, c.state.timer.end - T0]);
}

section('The lock-screen notification');
{
  const { r, m } = workout();
  const out = play(r);
  const at = (t) => { let c; for (const x of out.cards) if (x.at <= t) c = x.card; return c; };
  const show = (c) => (c ? `${c.title} | ${c.text} | ${c.sub} | ${c.main} | ${c.pause}` : 'none');
  check('none without the lock-screen controls, whatever the voice does', play(r, { voice: true, lock: false }).cards.every((c) => c.card === null));
  check('the warm-up before its clock starts: its name, "Warm-up · 30 s", Next and Pause', show(at(T0 + 5 * SEC)) === 'Arm circles | Warm-up · 30 s | 1 of 9 | Next | pause' && at(T0 + 5 * SEC).endAt === 0, show(at(T0 + 5 * SEC)));
  const warm = at(T0 + 20 * SEC);
  check('its clock running: a countdown to the end, and what to say if the page isn\'t there for it', warm.endAt === m.warmEnd && warm.text === 'Warm-up' && warm.end && warm.end.say === 'Time' && warm.end.text === 'Time is up', warm);
  check('a set: "Set 1 of 2 · 12 reps", Done', show(at(m.push1 + SEC)) === 'Incline push-up | Set 1 of 2 · 12 reps | 2 of 9 | Done | pause' && at(m.push1 + SEC).endAt === 0 && at(m.push1 + SEC).end === null, show(at(m.push1 + SEC)));
  const rest = at(m.rest1 + SEC);
  check('a rest: "Rest", what\'s next, a countdown, Skip rest', show(rest) === 'Rest | Next: Incline push-up | 2 of 9 | Skip rest | pause' && rest.endAt === m.rest1 + 45 * SEC && rest.end.say === 'Rest over. Incline push-up.' && rest.end.title === 'Incline push-up' && rest.end.text === 'Rest over', rest);
  check('the side and the weight: "Left arm · 10 lb dumbbell"', show(at(m.curlL + SEC)) === 'Single-arm curl | 12 reps · Left arm · 10 lb dumbbell | 4 of 9 | Done | pause', show(at(m.curlL + SEC)));
  check('the changeover: "Switch sides", the side to come, a countdown', show(at(m.sw + SEC)) === 'Switch sides | Right arm next | 4 of 9 | Next | pause' && at(m.sw + SEC).endAt === m.sw + 5 * SEC && at(m.sw + SEC).end === null, show(at(m.sw + SEC)));
  check('paused: "Paused", Resume, no countdown', show(at(m.pause + SEC)) === 'Single-arm curl | Paused | 5 of 9 | Done | resume' && at(m.pause + SEC).paused === true && at(m.resume + SEC).paused === false && at(m.resume + SEC).pause === 'pause', show(at(m.pause + SEC)));
  const held = at(m.plankPause + SEC);
  check('a hold paused says what\'s left, and counts down again to the new end when resumed', held.text === 'Paused · 0:12 left' && held.endAt === 0 && at(m.plankResume + SEC).endAt === m.plankResume + 12 * SEC, [held, at(m.plankResume + SEC)]);
  check('time added to a rest moves the countdown', at(m.rest3 + 10 * SEC).endAt === m.rest3 + 60 * SEC && at(m.rest3 + 40 * SEC).endAt === m.rest3 + 75 * SEC);
  check('it goes when the workout is done', out.cards[out.cards.length - 1].card === null && out.cards[out.cards.length - 1].at === m.done);
  check('a countdown only moves when its end does (a count a second isn\'t a new notification)', out.cards.length < 40, out.cards.length);
  // With the voice off, or its words off, Android has nothing to say at a countdown's end (it buzzes).
  const quiet = play(r, { voice: false, lock: true });
  const q = quiet.cards.find((c) => c.card && c.card.title === 'Rest');
  check('with the voice off the end has no words', q.card.end.say === '' && q.card.end.text === 'Rest over');

  // A countdown that ran out with nothing new from the player: the notification says so itself.
  const c = L.coach({ prefs: ALL });
  c.event('start', { title: 'Arms', steps: 2 }, T0);
  c.event('step', { i: 0, kind: 'set', name: 'Band curl', reps: 10, set: 1, of: 2 }, T0);
  c.event('rest', { secs: 30, next: 'Hammer curl', nextSide: 'R' }, T0 + 40000);
  const during = c.card(T0 + 50000), over = c.card(T0 + 71000);
  check('a rest that ran out while the page slept: "Rest over", what\'s next, no countdown', during.endAt === T0 + 70000 && during.text === 'Next: Hammer curl, right side' && over.endAt === 0 && over.title === 'Hammer curl' && over.text === 'Rest over' && over.main === 'Next' && over.end === null, over);
  // Android said "Rest over. Hammer curl." at the end, the page being asleep: when the page wakes
  // and the step comes, its line doesn't say the name a second time.
  c.next(T0 + 70500);
  c.ended(T0 + 71500);
  c.event('restEnd', { skipped: false }, T0 + 72000);
  check('the same once the player says so', c.card(T0 + 72000).title === 'Hammer curl' && c.card(T0 + 72000).text === 'Rest over');
  const twin = L.coach({ prefs: ALL });
  for (const x of [c, twin]) x.event('step', { i: 1, kind: 'set', name: 'Hammer curl', side: 'R', reps: 10, set: 2, of: 2 }, T0 + 72500);
  const after = c.next(T0 + 72500).say.text, plain = twin.next(T0 + 72500).say.text;
  check('a step whose name Android just said (the rest ran out with the page asleep) leaves the name out', after === 'Right arm, 10 reps.' && plain === 'Hammer curl, right arm, 10 reps.', [after, plain]);
  // A button the player turned down (it's at its check-in, which no event tells): open the app.
  c.refused();
  check('a command the player turned down: "Open the app to go on", and no Done', c.card(T0 + 74000).text === 'Open the app to go on' && c.card(T0 + 74000).main === null);
  c.event('rest', { secs: 30, next: null }, T0 + 80000);
  check('until the next event', c.card(T0 + 80000).title === 'Rest' && c.card(T0 + 80000).main === 'Skip rest' && c.card(T0 + 80000).text === '');
  c.event('close', {}, T0 + 81000);
  check('and none once the player has closed', c.card(T0 + 81000) === null);
  const cardio = L.coach({ prefs: ALL });
  cardio.event('start', { title: 'Legs', steps: 9 }, T0);
  cardio.event('step', { i: 8, kind: 'cooldown', name: 'Easy cardio', secs: 1800 }, T0);
  const said = cardio.next(T0).say.text;
  check('a long block is minutes, shown and said: "Cool-down · 30 min", "Easy cardio, 30 minutes."', cardio.card(T0).text === 'Cool-down · 30 min' && said === 'Easy cardio, 30 minutes.', [cardio.card(T0).text, said]);
  check('every text is plain: no dash, at most 60 characters', out.cards.every((x) => !x.card || [x.card.title, x.card.text, x.card.sub].every((s) => s.length <= 60 && !/[–—]/.test(s))));
}

section('Events it doesn\'t expect');
{
  const c = L.coach({ prefs: ALL });
  let threw = null;
  try {
    c.event('count', { left: 5, of: 10 }, T0); // before any start
    c.event('pause', null, T0);
    c.event('resume', undefined, T0);
    c.event('restEnd', {}, T0);
    c.event('nonsense', { x: 1 }, T0);
    c.event('step', { name: 42, reps: 'many', secs: -3, side: 'X', set: {}, of: NaN, load: [], cue: 7 }, T0);
    c.event('rest', { secs: 'x', next: {}, nextSide: 3 }, T0 + 1);
    c.event('switch', {}, T0 + 2);
    c.event('done', null, T0 + 3);
    c.next(T0 + 3); c.card(T0 + 3); c.done(T0 + 3, 'nothing');
  } catch (e) { threw = e; }
  check('nothing it\'s sent makes it throw', threw === null, threw && threw.stack);
  const d = L.coach({ prefs: ALL });
  d.event('start', { title: 'x', steps: 1 }, T0);
  d.event('step', { i: 0, kind: 'set', name: 'Band curl', reps: 10, set: 1, of: 1 }, T0);
  d.next(T0);
  d.event('step', { i: 0, kind: 'set', name: 'Band curl', reps: 10, set: 1, of: 1 }, T0 + 9000);
  check('the same step sent again isn\'t said again', d.next(T0 + 9000).say === null);
  d.event('step', { i: 0, kind: 'set', name: 'Hammer curl', reps: 10, set: 1, of: 1 }, T0 + 12000);
  check('a swap (another move at the same step) is', d.next(T0 + 12000).say.text === 'Hammer curl, 10 reps.');
  // A player with no changeover of its own sends the other side as the very next step.
  const sides = new Run().start('Arms', 2).step({ i: 0, name: 'Single-arm curl', side: 'L', reps: 8, set: 1, of: 1 }).wait(40).step({ i: 1, name: 'Single-arm curl', side: 'R', reps: 8, set: 1, of: 1 }).wait(3).emit('close');
  check('the other side straight after the first, with no switch sent: "Switch sides" is said with it', lines(play(sides, Object.assign({}, ALL, { counts: false }))).join('|') === 'Single-arm curl, left arm, 8 reps.|Switch sides. Right arm, 8 reps.', lines(play(sides, Object.assign({}, ALL, { counts: false }))));
  const rested = new Run().start('Arms', 2).step({ i: 0, name: 'Single-arm curl', side: 'L', reps: 8, set: 1, of: 1 }).wait(40).rest(30, 'Single-arm curl', 'R').wait(31).emit('restEnd', { skipped: false }).step({ i: 1, name: 'Single-arm curl', side: 'R', reps: 8, set: 1, of: 1 }).wait(3).emit('close');
  check('not after a rest, which said what\'s next', lines(play(rested, Object.assign({}, ALL, { counts: false }))).join('|') === 'Single-arm curl, left arm, 8 reps.|Rest 30 seconds. Next: right side.|Right arm, 8 reps.', lines(play(rested, Object.assign({}, ALL, { counts: false }))));
  // A player that counts its 3-2-1 before a hold as a clock of its own: "Go" still comes with the hold.
  const ready = new Run().start('Core', 1).step({ i: 0, name: 'Side plank', side: 'L', secs: 20, set: 1, of: 1 }).wait(5).clock(3).clock(20).emit('close');
  const rd = play(ready);
  check('a get-ready count before the hold says nothing itself, and "Go" comes as the hold starts', lines(rd).join('|') === 'Side plank, left arm, 20 seconds.|Go|10 seconds|3|2|1' && find(rd, 'Go').at === T0 + 8000, rd.said.map((x) => [secAt(x), x.text]));
  const e = L.coach({ prefs: ALL });
  e.event('start', { title: 'x', steps: 1 }, T0);
  e.event('done', { minutes: 3 }, T0 + 1000);
  const fin = e.next(T0 + 1000);
  e.event('close', {}, T0 + 1500);
  check('a close after the finish leaves its last line to end', fin.say.text === 'Workout done. 3 minutes. Nice work.' && e.next(T0 + 1500).hush === false);
}

/* ---------------------------------------------------------------- the page and the Android app */
section('The page\'s side and the Android app agree');
{
  const JAVA = 'android/src/com/shadowsdistant/gradienthealth/';
  const page = read('src/ui/live.js'), core = read('src/ui/core.js'), lazy = read('src/ui/lazy.js');
  const BR = read(`${JAVA}Bridge.java`), LS = read(`${JAVA}LiveService.java`), M = read('android/AndroidManifest.xml').replace(/<!--[\s\S]*?-->/g, '');
  const used = [...new Set([...page.matchAll(/(?:has|call)\('(live\w+)'/g)].map((x) => x[1]))].sort();
  const bridge = [...BR.matchAll(/@JavascriptInterface\n\s*public [\w<>[\]]+ (live\w+)\(/g)].map((x) => x[1]).sort();
  check(`the page calls the bridge's live methods and no other (${bridge.join(', ')})`, used.length >= 5 && used.join() === bridge.join(), { used, bridge });
  const sent = [...new Set([...LS.matchAll(/(?:tell|press)\((?:context, )?"(\w+)"/g)].map((x) => x[1]))].sort();
  const heard = [...new Set([...page.matchAll(/name === '(\w+)'/g)].map((x) => x[1]))].sort();
  check(`every word Android sends to onLive is one the page hears (${sent.join(', ')})`, sent.length >= 5 && sent.every((w) => heard.includes(w)) && ['next', 'pause', 'resume'].every((w) => sent.includes(w)), { sent, heard });
  check('the page only sends the player the commands of the contract (and asks it to look at its clock)', [...new Set([...page.matchAll(/U\.player\.command\((?:'(\w+)'|(\w+))\)/g)].map((x) => x[1] || x[2]))].sort().join() === 'name,sync' && /name === 'next' \|\| name === 'pause' \|\| name === 'resume'\) command\(name\)/.test(page));
  check('U.live does nothing with both parts off and the part not in, and never throws into the player', /if \(!U\.liveEvent && !\(p && \(p\.voice === true \|\| p\.lock === true\)\)\) return;/.test(core) && /safe\(\(\) => U\.liveEvent\(/.test(core) && /GH\.lazy\('live'\)/.test(core));
  check('the player\'s menu rows load the part on a tap', /stand\(U\.act, 'liveToggle', 'live'\)/.test(lazy) && /U\.liveMenu = /.test(lazy));
  // The service: a foreground service of type specialUse with its reason, not exported, with its
  // permission; and the wake lock it holds while a countdown runs.
  const svc = (M.match(/<service\b[^>]*android:name="\.LiveService"[^>]*>[\s\S]*?<\/service>/) || [''])[0];
  check('the service is declared: type specialUse with what it\'s for, not exported', /android:foregroundServiceType="specialUse"/.test(svc) && /android:exported="false"/.test(svc) && /<property\s+android:name="android\.app\.PROPERTY_SPECIAL_USE_FGS_SUBTYPE"\s+android:value="[^"]{20,}"/.test(svc), svc);
  check('with its permissions, and no other new one', ['FOREGROUND_SERVICE', 'FOREGROUND_SERVICE_SPECIAL_USE', 'WAKE_LOCK', 'POST_NOTIFICATIONS'].every((p) => M.includes(`<uses-permission android:name="android.permission.${p}" />`)) && !/FOREGROUND_SERVICE_(HEALTH|MEDIA_PLAYBACK|DATA_SYNC)|HIGH_SAMPLING_RATE_SENSORS|BODY_SENSORS|SCHEDULE_EXACT_ALARM|USE_EXACT_ALARM/.test(M));
  const buttons = (M.match(/<receiver\b[^>]*android:name="\.LiveService\$Buttons"[^>]*>/) || [''])[0];
  check('the buttons\' receiver isn\'t exported', /android:exported="false"/.test(buttons), buttons);
  check('started as specialUse from Android 14, by the manifest\'s type before', /SDK_INT >= 34[\s\S]{0,120}startForeground\(NOTIFICATION_ID, n, ServiceInfo\.FOREGROUND_SERVICE_TYPE_SPECIAL_USE\)/.test(LS) && /startForeground\(NOTIFICATION_ID, n\);/.test(LS));
  // startForegroundService() promises startForeground(): refused (Android 12 and newer) or stopped on
  // its way up, Android ends the app for the broken promise. A plain start makes none.
  const AS = read(`${JAVA}ActivityService.java`);
  const code = (src) => src.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '');
  check('no service is started with a promise Android can hold it to, here or for an activity', [LS, AS].every((x) => !/startForegroundService\s*\(/.test(code(x)) && /\.startService\(new Intent\(/.test(code(x))));
  check('a start that\'s refused is taken: the service stops, and the notification shows without it', /catch \(Throwable t\) \{[^}]*return false;/.test(LS.slice(LS.indexOf('private boolean goForeground('))) && /if \(!goForeground\([\s\S]{0,120}\) \{\s*shutDown\(\);\s*post\(/.test(LS) && /if \(!ok \|\| !track\.isActive\(\)\) \{\s*shutDown\(\);/.test(AS));
  const intents = [...LS.matchAll(/PendingIntent\.get(?:Activity|Broadcast|Service)\([^;]*;/g)].map((x) => x[0]);
  check(`every PendingIntent is immutable and names its own class (${intents.length})`, intents.length >= 2 && intents.every((x) => /PendingIntent\.FLAG_IMMUTABLE/.test(x)) && !/FLAG_MUTABLE/.test(LS) && /new Intent\(context, Buttons\.class\)/.test(LS), intents);
  check('not restarted by Android once it\'s gone, and gone with the app\'s task and the page', /return START_NOT_STICKY;/.test(LS) && !/START_STICKY|START_REDELIVER/.test(LS) && /public void onTaskRemoved\(/.test(LS) && /LiveService\.stop\(/.test(read(`${JAVA}MainActivity.java`)));
  check('the wake lock is partial, never without a time limit, and let go', /PowerManager\.PARTIAL_WAKE_LOCK/.test(LS) && /\.acquire\(\w+\);/.test(LS) && !/\.acquire\(\);/.test(LS) && /\.release\(\);/.test(LS));
  check('the countdown is the notification\'s own (it keeps time with the page asleep)', /setUsesChronometer\(true\)/.test(LS) && /setChronometerCountDown\(true\)/.test(LS) && /setWhen\(/.test(LS));
  check('nothing about it reaches the network or is kept in a file', !/java\.net|HttpURLConnection|URL\(|Socket|SharedPreferences|FileOutputStream/.test(LS));
  const priv = read('src/data/privacy.js');
  check('the privacy page says what the voice and the notification do', /voice coach/i.test(priv) && /lock screen/i.test(priv));
}

done();
