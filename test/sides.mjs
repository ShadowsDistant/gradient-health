// One-sided moves get both sides, the weaker side first where there is one, wherever they come up: every move in the
// library walked through every kind of step the player runs (a set, a left vs right test, a warm-up,
// a cool-down stretch, a finisher round, a light day's mobility flow, a plan of your own), the time
// each side gets, the session's time estimate, and the words the player says a side and a count in.
import { load, check, section, done } from './lib.mjs';

const GH = load('src/data/moves.js', 'src/data/moves-access.js', 'src/engine/pose.js', 'src/brain.js', 'src/access.js', 'src/store.js', 'src/customplan.js', 'src/health.js', 'src/insights.js', 'src/coach.js');
const B = GH.brain, M = GH.moves, C = GH.customPlan;
const MOVES = M.MOVES;
const ids = Object.keys(MOVES);
const uni = ids.filter((id) => MOVES[id].uni);

const MON = B.dayFromStr('2026-09-28'); // a Monday
const KIT = { db: [10, 15, 20], kb: [15, 25], band: true, ball: true, ballLb: 8, ballSlam: true, bar: true, chair: true, wall: true, towel: true, table: true, door: true };
// (Curls at set-up that agree with the answer: the arm named weaker does fewer, and as many where
// neither is.)
const curls = (lead) => (lead.arm === 'R' ? { curlL: 12, curlR: 10 } : lead.arm === 'L' ? { curlL: 10, curlR: 12 } : { curlL: 12, curlR: 12 });
const fresh = (lead = { arm: 'L', leg: null }, patch = {}) => {
  const S = B.newState(Object.assign({ goals: ['arms', 'legs'], experience: 'onoff', days: 3, minutes: 30, age: 30, units: 'lb', weightKg: 70, equipment: KIT, lead }, patch), Object.assign({ pushups: 12, plankSec: 40 }, curls(lead)), MON);
  if (C.ensure) C.ensure(S);
  return S;
};
const other = (s) => (s === 'L' ? 'R' : 'L');
const weak = (S, it) => (B.weakSide ? B.weakSide(S, it) : B.leadSide(S, it)); // (1.16.0 had no such question: the lead side stood for it)

// What the player would run for one move in one place. Returns the problems found.
function sidesOf(S, steps) {
  const bad = [];
  steps.forEach((st, i) => {
    if (!st.item || !st.item.moveId) return;
    const id = st.item.moveId, tag = `${st.kind} ${id} #${i}`;
    if (!B.isUni(st.item)) { if (st.side) bad.push(`${tag}: a side on a two-sided move`); return; }
    if (st.leadOnly) { if (st.side !== st.item.leadOnly) bad.push(`${tag}: the catch-up set isn't on its side`); return; }
    if (st.side !== 'L' && st.side !== 'R') { bad.push(`${tag}: a one-sided move with no side`); return; }
    const lead = st.kind === 'test' && st.item.side ? st.item.side : B.leadSide(S, st.item);
    if (st.first === true) {
      const nx = steps[i + 1];
      if (st.side !== lead) bad.push(`${tag}: starts on ${st.side}, the lead side is ${lead}`);
      if (!nx || nx.item !== st.item || nx.kind !== st.kind || nx.first !== false || nx.side !== other(st.side)) bad.push(`${tag}: the other side doesn't follow`);
      else if (nx.set !== st.set || nx.round !== st.round) bad.push(`${tag}: the other side is another set or round`);
      else if ((nx.target || null) !== (st.target || null) || (nx.work || null) !== (st.work || null)) bad.push(`${tag}: the two sides get different amounts`);
    } else if (st.first === false) {
      const pv = steps[i - 1];
      if (!pv || pv.item !== st.item || pv.first !== true || pv.side !== other(st.side)) bad.push(`${tag}: a second side without its first`);
    } else bad.push(`${tag}: neither the first side nor the second`);
  });
  return bad;
}
// A session holding one move in every place a session has.
function sessionOf(m) {
  const item = (kind, more) => Object.assign({ kind, moveId: m.id, name: m.name, group: m.group, fam: m.family || null, timed: !!m.timed, uni: !!m.uni, target: m.start, load: null }, more);
  const kindOf = B.sideKind({ moveId: m.id, fam: m.family });
  return {
    warmup: [item('warmup', { target: 30, timed: true }), item('warmup', { target: 10, timed: false })],
    tests: m.uni ? [{ kind: 'test', test: kindOf, fam: m.family, moveId: m.id, name: 'Left vs right test', load: null }] : [],
    items: [item('move', { sets: 2, rest: 60, superset: null })], extras: [],
    finisher: item('finisher', { group: 'conditioning', work: 30, rest: 30, rounds: 5 }),
    mobility: [item('mobility', { target: 30, timed: true }), item('mobility', { target: 45, timed: true })],
  };
}

/* ------------------------------------------------------------------ every move, every kind of step */
section('Every move through every kind of step');
{
  check(`the library has its moves (${ids.length}), ${uni.length} of them one-sided`, ids.length >= 302 && uni.length >= 73);
  for (const [name, lead] of [['left arm and right leg weaker', { arm: 'L', leg: 'R' }], ['right arm and left leg weaker', { arm: 'R', leg: 'L' }], ['neither side weaker', { arm: null, leg: null }]]) {
    const S = fresh(lead);
    const bad = [];
    let walked = 0, kinds = new Set();
    for (const id of ids) {
      const m = MOVES[id], s = sessionOf(m), st = B.steps(S, s);
      bad.push(...sidesOf(S, st));
      walked += st.length;
      st.forEach((x) => kinds.add(x.kind));
      const n = (k) => st.filter((x) => x.kind === k).length;
      // Both sides of everything, and nothing twice on a two-sided move.
      const want = m.uni ? { warmup: 4, test: 2, set: 4, interval: 10, cooldown: 4 } : { warmup: 2, test: 0, set: 2, interval: 5, cooldown: 2 };
      for (const k of Object.keys(want)) if (n(k) !== want[k]) bad.push(`${id}: ${n(k)} ${k} steps, not ${want[k]}`);
      if (!m.uni) continue;
      // The weaker side of the limb that works goes first. With neither weaker it's left first, and
      // that's only the order: no side is called weaker (1.16.1; it was the left until then).
      const kind = B.sideKind({ moveId: id, fam: m.family }), wantFirst = lead[kind] || 'L';
      for (const k of ['warmup', 'set', 'interval', 'cooldown']) { const f = st.find((x) => x.kind === k); if (f.side !== wantFirst) bad.push(`${id} ${k}: first on ${f.side}, not ${wantFirst}`); }
      if (weak(S, { moveId: id, fam: m.family }) !== lead[kind]) bad.push(`${id}: the weaker ${kind} is ${weak(S, { moveId: id, fam: m.family })}, not ${lead[kind]}`);
      if (m.leadLimbs && m.leadLimbs[0] && kind !== (m.leadLimbs[0][0] === 'l' ? 'leg' : 'arm')) bad.push(`${id}: works a ${kind}, its figure leads with ${m.leadLimbs[0]}`);
    }
    check(`${name}: both sides everywhere, ${lead.arm ? 'the weaker first' : 'left first, neither called weaker'} (${walked} steps: ${[...kinds].join(', ')})`, !bad.length && kinds.size === 5, bad.slice(0, 12));
  }
}

section('The time each side gets');
{
  const S = fresh();
  const st = B.steps(S, sessionOf(MOVES.wu_legswing));
  const secs = (k) => st.filter((x) => x.kind === k).map((x) => (k === 'interval' ? x.work : x.target));
  check('a 30 s one-sided warm-up is 15 s a side, not 30 s twice (and 10 reps stay 10 a side)', secs('warmup').join() === '15,15,10,10', secs('warmup'));
  check('a 30 s stretch is 15 s a side, a 45 s one 25', secs('cooldown').join() === '15,15,25,25', secs('cooldown'));
  check('a 30 s finisher round is 15 s a side, every round, the rest after the second side', secs('interval').every((x) => x === 15) && st.filter((x) => x.kind === 'interval').map((x) => x.rest).join() === '0,30,0,30,0,30,0,30,0,0', st.filter((x) => x.kind === 'interval').map((x) => `${x.side}${x.work}/${x.rest}`));
  const per = { L: 0, R: 0 };
  for (const x of st.filter((y) => y.kind === 'interval')) per[x.side] += x.work;
  check('an odd number of rounds gives both sides the same work', per.L === per.R && per.L === 75, per);
  check('a set keeps its full reps on each side', st.filter((x) => x.kind === 'set').every((x) => B.currentTarget({ logs: [{ sets: [] }], session: { items: [x.item], extras: [] } }, x) === MOVES.wu_legswing.start));
  check('sideSecs: half, to the next 5 s, 10 s at least', [20, 30, 40, 45, 60, 10].map(B.sideSecs).join() === '10,15,20,25,30,10');
  check('a few seconds to change over: 5 standing or sitting, 8 on the floor or kneeling', B.switchSecs({ moveId: 'wu_legswing' }) === 5 && B.switchSecs({ moveId: 'mob_seat_ham' }) === 5 && B.switchSecs({ moveId: 'side_plank' }) === 8 && B.switchSecs({ moveId: 'mob_hipflexor' }) === 8);
}

section('The time estimate');
{
  const S = fresh();
  const base = { warmup: [], tests: [], items: [], extras: [], finisher: null, mobility: [] };
  const est = (patch) => Math.round(B.estimate(S, Object.assign({}, base, patch)) * 60);
  const empty = est({});
  const it = (id, kind, target, timed = true) => ({ kind, moveId: id, name: MOVES[id].name, timed, target, uni: !!MOVES[id].uni });
  check('a one-sided 30 s warm-up counts 30 s, as a two-sided one does', est({ warmup: [it('wu_legswing', 'warmup', 30)] }) === est({ warmup: [it('wu_circles', 'warmup', 30)] }) && est({ warmup: [it('wu_legswing', 'warmup', 30)] }) - empty === 38);
  check('and the same with the flag left off the item (a plan of your own, an older build)', est({ warmup: [{ kind: 'warmup', moveId: 'wu_legswing', timed: true, target: 30 }] }) - empty === 38);
  check('a one-sided 30 s stretch counts 30 s, a 45 s one both its 25 s sides', est({ mobility: [it('mob_hipflexor', 'mobility', 30)] }) - empty === 35 && est({ mobility: [it('mob_hipflexor', 'mobility', 45)] }) - empty === 55 && est({ mobility: [it('mob_child', 'mobility', 45)] }) - empty === 50);
  const fin = (id) => ({ kind: 'finisher', moveId: id, work: 30, rest: 30, rounds: 4, uni: !!MOVES[id].uni });
  check('a one-sided finisher counts the changeover in every round', est({ finisher: fin('fin_swing1') }) - est({ finisher: fin('fin_swing') }) === 4 * B.switchSecs({ moveId: 'fin_swing1' }));
  // The estimate is what the steps add up to.
  const s = Object.assign({}, base, { warmup: [it('wu_legswing', 'warmup', 30), it('wu_squat', 'warmup', 10, false)], mobility: [it('mob_wgs', 'mobility', 30), it('mob_child', 'mobility', 45)] });
  const st = B.steps(S, s);
  const run = st.reduce((a, x) => a + (x.timed ? x.target : x.target * 3), 0);
  check('the estimate is the steps\' own seconds plus getting into place', est(s) - empty === run + 2 * 8 + 2 * 5, [est(s) - empty, run]);
}

section('A workout as it runs');
{
  const S = fresh({ arm: 'R', leg: 'L' });
  const r = B.startWorkout(S, MON, { now: MON * B.DAY_MS + 17 * 3600000 });
  check('today\'s own session keeps the rule', !r.error && !sidesOf(S, S.active.steps).length, r.error || sidesOf(S, S.active.steps));
  // A one-sided finisher: each round is counted once, when its second side is done.
  const A = S.active;
  A.session.finisher = { kind: 'finisher', fam: 'finisher', moveId: 'fin_swing1', name: MOVES.fin_swing1.name, group: 'conditioning', work: 20, rest: 40, rounds: 3, load: null, uni: true, uid: 'f' };
  A.finisher = { moveId: 'fin_swing1', rounds: 0, rir: null };
  A.steps = B.steps(S, A.session);
  const fin = A.steps.filter((x) => x.kind === 'interval');
  check('the finisher is 3 rounds of both hands, the weaker arm first', fin.length === 6 && fin.map((x) => x.side).join('') === 'RLRLRL' && !sidesOf(S, A.steps).length, fin.map((x) => x.side).join(''));
  check('the question about it comes after its very last step', fin.filter((x) => x.askRir).length === 1 && fin[5].askRir === true);
  let g = 0, mid = null;
  while (A.idx < A.steps.length && g++ < 600) {
    const st = A.steps[A.idx];
    B.completeStep(S, st.kind === 'test' ? { value: 10 } : {});
    if (st.kind === 'interval' && st.round === 1 && st.first === true) mid = A.finisher.rounds;
  }
  check('each round counts once, after its second side', A.finisher.rounds === 3 && mid === 1, [A.finisher.rounds, mid]);
  // A swap part-way through a round keeps the round's other side.
  const S2 = fresh();
  B.startWorkout(S2, MON, { now: MON * B.DAY_MS + 17 * 3600000 });
  const A2 = S2.active;
  A2.session.finisher = { kind: 'finisher', fam: 'finisher', moveId: 'fin_swing1', name: MOVES.fin_swing1.name, group: 'conditioning', work: 20, rest: 40, rounds: 2, load: null, uni: true, uid: 'f' };
  A2.finisher = { moveId: 'fin_swing1', rounds: 0, rir: null };
  A2.steps = B.steps(S2, A2.session);
  A2.idx = A2.steps.findIndex((x) => x.kind === 'interval') + 1; // the first side of round 1 done
  const item = A2.session.items[0];
  B.swapItem(S2, item, B.swapOptions(S2, item, MON)[0].id);
  const left = A2.steps.slice(A2.idx).filter((x) => x.kind === 'interval').map((x) => `${x.round}${x.side}`);
  check('re-expanding the steps after a swap keeps what\'s left of the finisher', left.join() === '0R,1L,1R', left);
}

section('The weaker side, and none (1.16.1)');
{
  const D = (n) => MON + n * 14;
  // One set of a one-sided move, its first side short of the target: what the second is asked for.
  const second = (S, id, first) => {
    const m = MOVES[id];
    const it = { kind: 'move', fam: m.family, moveId: id, name: m.name, group: m.group, sets: 2, target: 10, timed: false, uni: true, rest: 60, load: null, superset: null };
    const session = { warmup: [], tests: [], items: [it], extras: [], finisher: null, mobility: [] };
    S.active = { day: MON, session, steps: B.steps(S, session), idx: 0, logs: [{ fam: it.fam, moveId: id, kind: 'move', target: 10, sets: [], uni: true }], tests: {} };
    const A = S.active, asked = [];
    for (let k = 0; k < 4; k++) { asked.push(`${A.steps[A.idx].side}${B.currentTarget(A, A.steps[A.idx], S)}`); B.completeStep(S, { reps: k === 0 ? first : B.currentTarget(A, A.steps[A.idx], S) }); }
    S.active = null;
    return asked.join(' ');
  };
  const extra = (S, kind) => { const x = B.extraItem(S, kind === 'arm' ? 'curl' : 'squat', kind, MON); return x ? x.leadOnly : null; };
  {
    // The owner: a weaker left arm, legs equal.
    const S = fresh({ arm: 'L', leg: null });
    check('a weaker left arm and equal legs: the arm is the weaker side, no leg is', weak(S, 'arm') === 'L' && weak(S, 'leg') === null && weak(S, { moveId: 'sq_split' }) === null && weak(S, { moveId: 'curl_1arm' }) === 'L', [weak(S, 'arm'), weak(S, 'leg')]);
    check('the right leg isn\'t held to the left: 7 of 10 on the left leaves the right its own 10, and the left 8 next', second(S, 'sq_split', 7) === 'L10 R10 L8 R10', second(S, 'sq_split', 7));
    check('the right arm is held to the weaker left', second(S, 'curl_1arm', 7) === 'L10 R7 L8 R8', second(S, 'curl_1arm', 7));
    check('the extra set is the left arm\'s, and no leg gets one', extra(S, 'arm') === 'L' && extra(S, 'leg') === null, [extra(S, 'arm'), extra(S, 'leg')]);
  }
  {
    const S = fresh({ arm: null, leg: null });
    check('both equal: no side is weaker, each has its own target, no extra set', weak(S, 'arm') === null && weak(S, 'leg') === null && second(S, 'curl_1arm', 7) === 'L10 R10 L8 R10' && extra(S, 'arm') === null && extra(S, 'leg') === null, [weak(S, 'arm'), second(S, 'curl_1arm', 7), extra(S, 'arm')]);
    check('the second side short lowers only its own', (() => { const s = second(S, 'curl_1arm', 10); return s === 'L10 R10 L10 R10'; })());
  }
  {
    const S = fresh({ arm: 'R', leg: 'R' });
    check('a weaker right from set-up: right first, the left held to it, the extra set on the right', weak(S, 'arm') === 'R' && weak(S, 'leg') === 'R' && second(S, 'sq_split', 7) === 'R10 L7 R8 L8' && extra(S, 'leg') === 'R', [weak(S, 'arm'), second(S, 'sq_split', 7), extra(S, 'leg')]);
  }
  {
    // Found by a test, where set-up said nothing.
    const S = fresh({ arm: null, leg: null });
    const r = B.recordTest(S, D(1), 'arm', 18, 12);
    check('a test of left 18, right 12 finds a weaker right arm', weak(S, 'arm') === 'R' && r.active && Math.round(r.gap * 100) === 33 && /^Right arm gap is 33%: extra right set added$/.test(r.line), [weak(S, 'arm'), r]);
    const r2 = B.recordTest(S, D(2), 'arm', 18, 15);
    check('it stays the right arm\'s while the gap is over 10%', weak(S, 'arm') === 'R' && r2.line === 'Right arm gap: 17%', r2);
    const r3 = B.recordTest(S, D(3), 'arm', 18, 17);
    check('a gap that closes leaves no weaker side: no extra set, each arm its own target', weak(S, 'arm') === null && !r3.active && /^Arms within 6% of each other: extra right set dropped$/.test(r3.line) && extra(S, 'arm') === null && second(S, 'curl_1arm', 7).endsWith('R8 L10'), [weak(S, 'arm'), r3, second(S, 'curl_1arm', 7)]);
    const r4 = B.recordTest(S, D(4), 'arm', 16, 18);
    check('11% the other way isn\'t enough to start again, 15% is', weak(S, 'arm') === null && !r4.active && B.recordTest(S, D(5), 'arm', 15, 18).active && weak(S, 'arm') === 'L', r4);
    // Named left in set-up, and the test says right.
    const T = fresh({ arm: 'L', leg: null });
    T.catchup.arm.tests = [];
    const t = B.recordTest(T, D(1), 'arm', 20, 15);
    check('a test outweighs what set-up said', weak(T, 'arm') === 'R' && t.active && /Right arm gap is 25%/.test(t.line), t);
  }
  {
    // A test at the start of a workout: what it finds is how the rest of it goes.
    const S = fresh({ arm: 'L', leg: null });
    S.catchup.arm.tests = [{ day: MON - 20, left: 10, right: 12, gap: 0.167 }];
    B.startWorkout(S, MON, { now: MON * B.DAY_MS + 17 * 3600000 });
    const A = S.active;
    const has = A.steps.some((x) => x.kind === 'test' && x.item.test === 'arm') && A.steps.some((x) => x.leadOnly);
    for (let g = 0; g < 60 && A.steps[A.idx].kind !== 'set'; g++) B.completeStep(S, A.steps[A.idx].kind === 'test' ? { value: A.steps[A.idx].side === 'L' ? 18 : 12 } : {});
    const arms = A.steps.slice(A.idx).filter((x) => x.kind === 'set' && x.side && B.sideKind(x.item) === 'arm');
    check('a test at the start that finds the right arm weaker: the rest of the session leads with the right, its extra set too', has && arms.length > 2 && arms.every((x) => (x.leadOnly ? x.side === 'R' && x.item.leadOnly === 'R' : x.side === (x.first ? 'R' : 'L'))) && !sidesOf(S, A.steps.slice(A.idx)).length, arms.map((x) => `${x.side}${x.first ? 1 : 2}${x.leadOnly ? '+' : ''}`).join(' '));
  }
  {
    // States saved by 1.16.0: a test was scored for the side set-up named, left when it named none.
    const old = (catchup, lead) => { const S = JSON.parse(JSON.stringify(fresh(lead))); S.catchup = catchup; GH.store.migrate(S); return S; };
    const a = old({ arm: { side: 'L', active: false, tests: [{ day: MON, left: 18, right: 12, gap: 0 }] }, leg: { side: 'L', active: false, tests: [] } }, { arm: null, leg: null });
    check('a state saved by 1.16.0 with the right arm behind: it is found on loading, its gap with it', weak(a, 'arm') === 'R' && a.catchup.arm.tests[0].gap === 0.333 && weak(a, 'leg') === null, a.catchup.arm);
    const b = old({ arm: { side: 'L', active: true, tests: [{ day: MON, left: 14, right: 18, gap: 0.222 }, { day: MON + 14, left: 15, right: 17, gap: 0.118 }] }, leg: { side: 'L', active: false, tests: [] } }, { arm: 'L', leg: null });
    check('one with a weaker left arm and equal legs loads as it was', weak(b, 'arm') === 'L' && weak(b, 'leg') === null && b.catchup.arm.tests.map((t) => t.gap).join() === '0.222,0.118', b.catchup.arm);
    const c = old({ arm: { side: 'L', active: true, tests: [] }, leg: { side: 'R', active: true, tests: [] } }, { arm: 'L', leg: 'R' });
    check('and so does one with set-up\'s answers and no tests yet', weak(c, 'arm') === 'L' && weak(c, 'leg') === 'R', c.catchup);
    const again = JSON.stringify(a.catchup); GH.store.migrate(a);
    check('loading it again changes nothing', JSON.stringify(a.catchup) === again);
  }
}

section('What the sides are called');
{
  const I = GH.insights, H = GH.coach;
  const S = fresh({ arm: null, leg: null });
  S.catchup.arm = { side: 'L', active: false, tests: [] };
  for (const [n, l, r] of [[0, 12, 20], [1, 12, 20], [2, 17, 20]]) B.recordTest(S, MON + n * 14, 'arm', l, r);
  const day = MON + 30;
  const lr = (X) => I.all(X, day).find((x) => x.metric === 'lr');
  check('a left arm catching up is called that', lr(S) && lr(S).title === 'Left arm gap: 40% → 15%' && /doing its job/.test(lr(S).body), lr(S));
  const T = fresh({ arm: null, leg: null });
  T.catchup.arm = { side: 'L', active: false, tests: [] };
  for (const [n, l, r] of [[0, 20, 12], [1, 20, 19]]) B.recordTest(T, MON + n * 14, 'arm', l, r);
  check('a right arm that caught up is the right\'s, with its extra set off', lr(T) && lr(T).title === 'Right arm gap: 40% → 5%' && /extra set is off/.test(lr(T).body), lr(T));
  const say = (X) => H.ask(X, day, 'is one arm weaker').text;
  check('the coach names no weaker arm once they\'re even, and the right one while it is', /neither arm gets an extra set/.test(say(T)) && !/left arm|right arm/i.test(say(T)) && (() => { const U = fresh({ arm: null, leg: null }); B.recordTest(U, MON, 'arm', 20, 12); return /right arm is behind/.test(say(U)); })(), say(T));
}

section('A light day\'s mobility flow');
{
  for (const [name, patch] of [['the usual flow', {}], ['from 65', { age: 70 }], ['seated', { conditions: ['seated'] }], ['balance problems', { conditions: ['balance'], age: 72 }]]) {
    const S = fresh({ arm: 'R', leg: 'R' }, patch);
    const flow = B.mobilityFlow(S, MON), st = B.mobilitySteps(S, MON);
    const n = flow.reduce((a, it) => a + (B.isUni(it) ? 2 : 1), 0);
    const full = st.every((x) => x.target === x.item.target);
    check(`${name}: every one-sided stretch on both sides, right first, each for its whole time (${st.length} steps)`, st.length === n && !sidesOf(S, st).length && full && st.filter((x) => x.first === true).every((x) => x.side === 'R'), sidesOf(S, st).concat(st.map((x) => `${x.item.moveId}${x.side || ''}`)));
  }
}

section('A plan of your own');
{
  // Every one-sided move the builder takes, in plans of a few exercises each.
  const S = fresh({ arm: 'R', leg: 'L' }, { where: 'both' });
  const can = uni.filter((id) => !MOVES[id].gym && MOVES[id].group !== 'mobility' && MOVES[id].group !== 'conditioning');
  let walked = 0;
  const bad = [];
  for (let i = 0; i < can.length; i += 6) {
    const items = can.slice(i, i + 6).map((id) => (MOVES[id].timed ? { move: id, sets: 2, secs: MOVES[id].start } : { move: id, sets: 2, reps: MOVES[id].start }));
    const got = C.add(S, { name: `Sides ${i}`, days: [{ title: 'A', items }] });
    if (!got || !got.plan) { bad.push(`plan ${i} not taken: ${JSON.stringify(got && got.report)}`); continue; }
    const s = C.buildSession(S, MON, `c:${got.plan.id}:0`, { cal: B.calendar(S, MON), noReadiness: true });
    const st = B.steps(S, s);
    bad.push(...sidesOf(S, st));
    walked += s.items.filter((it) => it.uni).length;
    // Its warm-up too: leg swings are in the usual one.
    const wu = st.filter((x) => x.kind === 'warmup' && x.item.moveId === 'wu_legswing');
    if (s.warmup.some((w) => w.moveId === 'wu_legswing') && (wu.length !== 2 || wu[0].side !== 'L' || wu[1].side !== 'R' || wu[0].target !== 15)) bad.push(`plan ${i}: leg swings ${wu.map((x) => x.side + x.target)}`);
    if (Math.abs(s.estimateMin - Math.round(B.estimate(S, s))) > 0) bad.push(`plan ${i}: estimate ${s.estimateMin}`);
  }
  check(`both sides of every one-sided exercise, and of the warm-up's leg swings (${walked} of ${can.length} walked)`, !bad.length && walked >= can.length * 0.6, bad.slice(0, 10));
  const plan = S.customPlans && S.customPlans[0];
  check('the plan page\'s minutes agree with the session\'s', !!plan && C.minutes(S, plan, 0, MON) > 0);
}

section('The words for a side and a count');
{
  const bad = [];
  for (const id of uni) {
    const m = MOVES[id], kind = B.sideKind({ moveId: id, fam: m.family });
    const l = M.sideWords(m, 'L', kind), r = M.sideWords(m, 'R', kind);
    if (!/\b(Left|Right)\b/.test(l.label) || !/\b(Left|Right)\b/.test(r.label) || l.label === r.label) bad.push(`${id}: "${l.label}" / "${r.label}"`);
    if (/[{}]/.test(l.label + r.label)) bad.push(`${id}: a placeholder left in "${l.label}"`);
    if (l.label.replace(/Left/g, 'X').replace(/Right/g, 'Y').replace(/left/g, 'x').replace(/right/g, 'y') !== r.label.replace(/Right/g, 'X').replace(/Left/g, 'Y').replace(/right/g, 'x').replace(/left/g, 'y')) bad.push(`${id}: the two sides aren't worded alike`);
    // The cues never tell someone to change sides by themselves: the player does that.
    for (const c of m.cues || []) if (/\b(then|and) switch\b|switch (legs|feet|hands|sides|arms)\b/i.test(c)) bad.push(`${id}: "${c}"`);
  }
  check('every one-sided move says "Left …" and "Right …" in the same words', !bad.length, bad);
  check('leg swings: "Left leg", the one that swings', M.sideWords(MOVES.wu_legswing, 'L', 'leg').label === 'Left leg' && /swings/.test(M.sideWords(MOVES.wu_legswing, 'L', 'leg').note));
  check('a bird dog names both limbs, a side plank the side that\'s down, a Pallof press where the anchor is',
    M.sideWords(MOVES.back_birddog, 'R', 'arm').label === 'Right arm, left leg' && M.sideWords(MOVES.side_plank, 'L', 'arm').label === 'Left side down' && M.sideWords(MOVES.pallof, 'L', 'arm').label === 'Right side to the anchor');
  // Moves whose figure takes turns between sides say what one rep is.
  const turn = ids.filter((id) => !MOVES[id].uni && !MOVES[id].timed && MOVES[id].count);
  check('moves that take turns between sides say what a rep is', ['ab_deadbug', 'rot_russian', 'rot_russian_up', 'side_stand', 'ab_stand_crunch'].every((id) => turn.includes(id) && M.countWords(MOVES[id]) && (MOVES[id].cues || []).some((c) => /one rep|counts/.test(c))), turn);
  check('"alternating sides" where a rep is one side, "each side" where it\'s both', M.countWords(MOVES.ab_deadbug) === 'alternating sides' && M.countWords(MOVES.side_stand) === 'each side, alternating' && M.countWords(MOVES.curl_std) === '');
  // A move with a `half` line is told to change direction by the player, halfway through its time.
  const half = ids.filter((id) => MOVES[id].half);
  check('circles change direction when the player says so', ['wu_halo', 'mob_wrist'].every((id) => half.includes(id) && MOVES[id].timed && !MOVES[id].uni && !(MOVES[id].cues || []).some((c) => /Switch direction halfway/.test(c))), half);
  // (Arm circles, standing or seated, are drawn one size and one way round: their words say the same.)
  check('arm circles go one way, one size, as their figure does', ['wu_circles', 'wu_seat_circles'].every((id) => !MOVES[id].half && !(MOVES[id].cues || []).some((c) => /bigger|direction|other way/i.test(c))), half);
}

done();
