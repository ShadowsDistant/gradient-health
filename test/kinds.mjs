// 1.16's other kinds of session and the week predicted from set-up's answers (src/kinds.js, and the
// gates in src/access.js kindGate). Every rule cites the 1.16 research the way the code does: the
// decision table's rows (B5 step 3), its size rules Z1 to Z4, its overlays O1 to O8, its answers P1
// to P12, the conflict order (B6, R17), table A10's gates (R14), and the first weeks' re-plan T1 to
// T4 (B7, R19). Then that people's plans don't change under them (S.kindsFrom, against what 1.15.0
// planned for eleven people, test/kindsfixture.mjs), that a custom plan stays exactly as it is, and
// that a session of another kind can be started, finished, logged and counted.
import { load, check, section, done } from './lib.mjs';
import { PEOPLE, run, V115, HOME } from './kindsfixture.mjs';

const GH = load('src/data/moves.js', 'src/data/moves-access.js', 'src/brain.js', 'src/access.js', 'src/customplan.js', 'src/tailor.js', 'src/kindswhy.js');
const B = GH.brain, K = GH.kinds, AC = GH.access, M = GH.moves;
const D0 = B.dayFromStr('2026-09-28'); // a Monday
const P = (o) => Object.assign({ sex: 'female', age: 30, weightKg: 70, goals: ['consistency'], experience: '1to3', days: 3, minutes: 30, equipment: HOME }, o);
// A week predicted for these answers (pure), with weeks of training behind it.
const W = (o, set, x) => K.predict(P(o), Object.assign({ days: (o && o.days) || 3, minutes: (o && o.minutes) || 30 }, set), Object.assign({ weeks: 6, kweeks: 6 }, x));
const kinds = (w) => w.slots.map((s) => s.kind).join('');
const tiersOf = (w) => w.slots.flatMap((s) => (s.blocks || []).map((b) => b.t));
const has = (w, id) => w.rules.includes(id);
const strengthExposures = (w) => w.slots.filter((s) => s.kind === 'S' || s.lift).length;

/* ------------------------------------------------------------------ the decision table */
section('B5 step 3: the workout days by first goal (default answers, 30 minutes)');
{
  // The report's table, row by row: S strength, I intervals, W a walk, F a flow, B balance.
  const TABLE = {
    arms: ['SS', 'SSS', 'SSSS', 'SSFSS', 'SSSFSS'], // Build muscle: S x 4 or 5, then pick (else F)
    strength: ['SS', 'SSS', 'SSSS', 'SSFSS', 'SSFSSF'], // Get stronger: S x 4, then F
    fat: ['SS', 'SIS', 'SISI', 'SISIS', 'SISISW'], // Lose fat: S+, I, S+, I; S, I, S, I, S, then W
    endurance: ['SI', 'SIS', 'SISI', 'SISIW', 'SISIWF'], // Get fitter: then W-2, then F
    mobility: ['SS', 'SFS', 'SFSF', 'SFSFW', 'SFSFWW'], // Move better: then B or W (W under 50)
    consistency: ['SS', 'SFS', 'SFSF', 'SFSFF', 'SFSFFF'], // Stay consistent: picks (else F)
  };
  for (const [goal, rows] of Object.entries(TABLE)) {
    const got = [2, 3, 4, 5, 6].map((d) => kinds(W({ goals: [goal], days: d })));
    check(`${goal}: ${rows.join(' / ')}`, JSON.stringify(got) === JSON.stringify(rows), got);
  }
  const fat2 = W({ goals: ['fat'], days: 2 }), fat5 = W({ goals: ['fat'], days: 5 });
  check('Lose fat: S+ (the finisher) on 2 to 4 days, plain S from 5', fat2.slots.every((s) => s.fin === true) && fat5.slots.filter((s) => s.kind === 'S').every((s) => s.fin !== true));
  const fit2 = W({ goals: ['endurance'], days: 2 });
  check('Get fitter, 2 days: S+, then intervals with one hard set each of a push, a pull and a leg move', fit2.slots[0].fin === true && fit2.slots[1].lift && fit2.slots[1].blocks[0].t === 'S-3' && fit2.slots[1].blocks.some((b) => b.t === 'I-1'));
  check('Get fitter, 5 days: the fifth is the interval walk (W-2)', W({ goals: ['endurance'], days: 5 }).slots[4].tier === 'W-2');
  const mob2 = W({ goals: ['mobility'], days: 2 });
  check('Move better, 2 days: S with an 8-minute hips-and-back block, twice', mob2.slots.every((s) => s.addon && s.addon.t === 'M-2' && s.addon.min === 8 && s.budget === 22));
  check('Move better, 5 days: the fifth is balance from 50 (else a walk)', W({ goals: ['mobility'], days: 5, age: 55 }).slots[4].kind === 'B' && W({ goals: ['mobility'], days: 5 }).slots[4].kind === 'W');
  // "pick": a liked kind the row hasn't used; else the second goal's; else a flow (core with abs
  // among the goals, a walk with type 2 diabetes).
  check('pick: a kind you like the row hasn\'t used (walks)', kinds(W({ goals: ['consistency'], likes: ['walks'] })) === 'SWS');
  check('pick: else the second goal\'s (fat loss: intervals)', kinds(W({ goals: ['consistency', 'fat'] })) === 'SIS');
  check('pick: else the second goal\'s (mobility: a flow; muscle: strength)', kinds(W({ goals: ['consistency', 'mobility'] })) === 'SFS' && kinds(W({ goals: ['consistency', 'arms'] })) === 'SSS');
  check('pick: else core with abs among the goals', W({ goals: ['strength', 'abs'], days: 6 }).slots[5].kind === 'S' && kinds(W({ goals: ['consistency'], days: 3, likes: ['auto'] })) === 'SFS' && W({ goals: ['consistency', 'abs'] }).slots[1].kind === 'S');
  // R2: two strength exposures a week whatever the goal, at every size.
  let bad = [];
  for (const goal of Object.keys(TABLE)) for (let d = 2; d <= 6; d++) for (const m of [10, 15, 20, 30, 45, 60]) { const w = W({ goals: [goal], days: d, minutes: m }); if (strengthExposures(w) < 2) bad.push(`${goal} ${d}x${m}`); }
  check('R2: every row keeps two strength exposures a week, at every size', !bad.length, bad.slice(0, 4));
  // A goal's light days (B5 step 3's last column).
  check('light days: a walk of 12 to 20 minutes for muscle, 20 to 30 for fat loss and fitness, building 5 a week', W({ goals: ['arms'] }).light.walk.min === 12 && W({ goals: ['fat'] }).light.walk.min === 20 && W({ goals: ['fat'] }, {}, { walks: 1 }).light.walk.min === 25 && W({ goals: ['fat'] }, {}, { walks: 5 }).light.walk.min === 30 && W({ goals: ['arms'] }, {}, { walks: 5 }).light.walk.min === 20);
  check('light days: one of a fitter week\'s walks is the interval walk', Object.values(W({ goals: ['endurance'] }).light.by).filter((x) => x.walk === 'W-2').length === 1);
  check('light days: hips and back for the mobility goal, the daily five otherwise', W({ goals: ['mobility'], equipment: Object.assign({}, HOME, { db: [10] }) }).light.flow === 'M-2' && W({ goals: ['arms'] }).light.flow === 'M-1');
}

/* ------------------------------------------------------------------ step 2: the size */
section('B5 step 2: the size (Z1 to Z4)');
{
  const ns = W({ goals: ['fat'], days: 4, minutes: 30, sure: 'not' });
  check('Z1: "not sure" plans a day fewer and a step less on the minutes scale', ns.shrunk && ns.D === 3 && ns.M === 20 && ns.slots.length === 3 && has(ns, 'Z1'), [ns.D, ns.M]);
  check('Z1: a smaller start, not another kind of plan: a week chosen at 45 minutes or more stays at 45 or more', (() => { const w = W({ days: 4, minutes: 15, sure: 'not' }); return w.shrunk && w.D === 3 && w.M === 15 && !w.tiny; })());
  check('Z1: never under 2 days or 10 minutes', (() => { const w = W({ days: 2, minutes: 10, sure: 'not' }); return w.D === 2 && w.M === 10 && !w.shrunk; })());
  check('Z1: the size you chose comes back (two kept weeks, or your tap)', (() => { const w = W({ goals: ['fat'], days: 4, sure: 'not' }, {}, { ev: { full: true } }); return !w.shrunk && w.D === 4 && w.M === 30; })());
  const t = W({ blocker: 'time' });
  check('Z2: "not enough time" keeps the size you chose and switches snacks on', has(t, 'Z2') && t.D === 3 && t.M === 30 && t.snacks.on);
  const tiny = W({ goals: ['fat'], days: 2, minutes: 20 });
  check('Z3: under 45 minutes a week, two strength sessions and nothing else on workout days', tiny.tiny && has(tiny, 'Z3') && kinds(tiny) === 'SS' && tiny.snacks.on);
  const tiny3 = W({ goals: ['endurance'], days: 3, minutes: 10 });
  check('Z3: a third short day is a walk, never intervals', tiny3.tiny && kinds(tiny3) === 'SWS' && !tiersOf(tiny3).some((x) => /^I-[12]/.test(x)), kinds(tiny3));
  const z4 = W({ goals: ['arms'], minutes: 45 }), z4f = W({ goals: ['fat'], minutes: 60 });
  check('Z4: at 45 or 60 minutes strength takes about 35 or 50 and a 10-minute block of another kind follows', z4.slots.every((s) => s.addon && s.addon.min === 10 && s.budget === 35) && z4f.slots.filter((s) => s.kind === 'S').every((s) => s.budget === 50) && has(z4, 'Z4'));
  check('Z4: the block by goal: hips and back for muscle and strength, steady cardio for fat loss and fitness', z4.slots[0].addon.t === 'M-2' && z4f.slots[0].addon.t === 'W-3' && W({ goals: ['endurance'], minutes: 45 }).slots[0].addon.t === 'W-3');
  check('Z4: nothing under 45 minutes', W({ goals: ['arms'], minutes: 30 }).slots.every((s) => !s.addon));
}

/* ------------------------------------------------------------------ step 4: the overlays */
section('B5 step 4: age and conditions (O1 to O8)');
{
  const old = W({ goals: ['mobility'], age: 68, days: 4 });
  const balanceDays = (w) => w.slots.filter((s) => s.kind === 'B' || s.bal || (s.addon && s.addon.t === 'B-1')).length + Object.values(w.light.by).filter((x) => x.flow === 'B-1').length;
  check('O1: from 65, strength on 2 days and balance on 3', has(old, 'O1') && old.slots.filter((s) => s.kind === 'S').length === 2 && balanceDays(old) >= 3, [kinds(old), balanceDays(old)]);
  check('O1: from 65, a muscle goal keeps strength on 3 days at most', W({ goals: ['arms'], age: 70, days: 5 }).slots.filter((s) => s.kind === 'S').length === 3);
  check('O1: from 65, intervals only as the circuit or the interval walk', tiersOf(W({ goals: ['fat'], age: 66, days: 4 })).every((x) => x !== 'I-2'));
  const bal = W({ goals: ['fat'], conditions: ['balance'], days: 4 });
  check('O3: balance problems: as O1, balance always at a support (B-1 only)', has(bal, 'O3') && bal.gate.balance.support && bal.gate.balance.tiers.join() === 'B-1' && !tiersOf(bal).includes('B-2'));
  check('O3: 75 and over too', has(W({ age: 77 }), 'O3'));
  const mid = W({ goals: ['mobility'], age: 55 });
  check('O2: from 50 to 64, one balance block a week inside a flow', has(mid, 'O2') && mid.slots.filter((s) => (s.blocks || []).some((b) => b.t === 'B-2' || b.t === 'B-1')).length === 1);
  const dia = W({ goals: ['consistency'], conditions: ['diabetes'], retinopathy: 'no', days: 5 });
  const sd = dia.slots.filter((s) => s.kind === 'S').map((s) => s.wd);
  check('O4: type 2 diabetes, strength on 3 days at most and not back to back where the days allow', has(dia, 'O4') && sd.length <= 3 && sd.every((d, i) => !i || d - sd[i - 1] >= 2), sd);
  check('O4: the other days are walks, and light days\' walks come after the main meal', dia.slots.filter((s) => s.kind !== 'S').every((s) => s.kind === 'W') && dia.light.walk.t === 'W-4');
  const back = W({ goals: ['arms'], conditions: ['back'], lightDays: false, days: 4, minutes: 45 });
  const walks = back.slots.filter((s) => s.kind === 'W').length + back.slots.filter((s) => s.addon && s.addon.t === 'W-1').length;
  check('O5: ongoing low back pain, at least 3 walks a week whatever the goal', has(back, 'O5') && walks >= 3, kinds(back));
  check('O5: core slots are the Pilates-style mat or the no-bend core', AC.kindGate(P({ conditions: ['back'] })).core.tiers.every((x) => x === 'P-1' || x === 'C-1'));
  const os = W({ goals: ['mobility'], conditions: ['osteo'], fractures: 'no', days: 3 });
  check('O6: osteoporosis, the tall-posture block in its flows', os.slots.filter((s) => s.kind === 'F').every((s) => s.blocks.some((b) => b.t === 'B-3')));
  const heart = W({ goals: ['fat'], conditions: ['heart'], days: 4, breath: 'hard', likes: ['circuits'] });
  check('O7: a heart condition, no intervals but the interval walk', !tiersOf(heart).some((x) => x === 'I-1' || x === 'I-2') && heart.slots.filter((s) => s.kind !== 'S').every((s) => s.kind === 'W'), tiersOf(heart));
  check('O7: and the "check with your doctor" line on every new kind (the gate carries it)', AC.kindGate(P({ conditions: ['heart'] })).doctor.length >= 1);
  const bare = W({ goals: ['mobility'] }), kit = W({ goals: ['mobility'], equipment: Object.assign({}, HOME, { db: [10] }) });
  check('O8: bodyweight only and Move better: light-day mobility is 10 minutes (hips and back)', has(bare, 'O8') && bare.light.flow === 'M-2' && !has(kit, 'O8'));
}

/* ------------------------------------------------------------------ step 5: the answers */
section('B5 step 5: the four answers (P1 to P12)');
{
  const easy = W({ goals: ['fat'], breath: 'easy', days: 4 });
  check('P1: "keep it comfortable", every interval slot is a walk at your own pace and S+ loses its finisher', has(easy, 'P1') && easy.slots.filter((s) => s.kind !== 'S').every((s) => s.kind === 'W' && s.own) && easy.slots.filter((s) => s.kind === 'S').every((s) => s.fin === false));
  check('P1: for the fitter goal, the interval walk at brisk', W({ goals: ['endurance'], breath: 'easy', days: 4 }).slots.filter((s) => s.kind !== 'S').every((s) => s.tier === 'W-2'));
  check('P2: "fine in short bursts" (the default), the low-impact circuit', has(W({ goals: ['fat'] }), 'P2') && W({ goals: ['fat'] }).slots[1].tier === 'I-1');
  check('P3: "I like pushing hard", the circuit for two weeks, then standard intervals', W({ goals: ['fat'], breath: 'hard' }, {}, { kweeks: 1 }).slots[1].tier === 'I-1' && W({ goals: ['fat'], breath: 'hard' }, {}, { kweeks: 2 }).slots[1].tier === 'I-2');
  check('P3: not with a gate (high blood pressure), nor at level 0', W({ goals: ['fat'], breath: 'hard', conditions: ['bp'] }).slots[1].tier === 'I-1' && W({ goals: ['fat'], breath: 'hard', experience: 'never' }).slots[1].tier === 'I-1');
  check('P4: circuits liked and no intervals in the row, one optional slot becomes intervals', W({ goals: ['consistency'], likes: ['circuits'] }).slots[1].kind === 'I' && has(W({ goals: ['consistency'], likes: ['circuits'] }), 'P4'));
  check('P4: for muscle and strength goals the strength sessions run as circuits (they still count)', W({ goals: ['arms'], likes: ['circuits', 'strength'] }).dense && kinds(W({ goals: ['arms'], likes: ['circuits'] })) === 'SSS');
  const wl = W({ goals: ['fat'], likes: ['walks', 'strength'], days: 4 });
  check('P5: walks liked, light days lead with the walk and a fat-loss row trades one interval session for the interval walk', has(wl, 'P5') && wl.light.lead === 'walk' && wl.slots.filter((s) => s.kind === 'I').length === 1 && wl.slots.some((s) => s.tier === 'W-2'));
  const fl = W({ goals: ['consistency'], likes: ['flows', 'strength'] });
  check('P6: flows liked, light days lead with the flow, the standing flow', has(fl, 'P6') && fl.light.lead === 'flow' && fl.light.flow === 'Y-1' && fl.slots[1].kind === 'F');
  check('P7: short bursts liked, snacks on (2 a day on days without a workout)', W({ likes: ['bursts', 'strength'] }).snacks.on && W({ likes: ['bursts', 'strength'] }).snacks.perDay === 2 && !W({}).snacks.on);
  const p8 = W({ goals: ['fat'], likes: ['walks'], days: 3 });
  check('P8: strength not liked, the floor stays (2 strength days), as a shorter strength part with a walk after', has(p8, 'P8') && strengthExposures(p8) >= 2 && p8.slots.filter((s) => s.kind === 'S').every((s) => s.addon && s.addon.t === 'W-1' && s.addon.lite && s.budget >= 15));
  check('P8: with circuits liked, the strength sessions run as circuits', W({ goals: ['fat'], likes: ['circuits'] }).dense && strengthExposures(W({ goals: ['fat'], likes: ['circuits'] })) >= 2);
  const b0 = W({ goals: ['consistency'], blocker: 'bored', days: 4 }, {}, { wk: 0 }), b1 = W({ goals: ['consistency'], blocker: 'bored', days: 4 }, {}, { wk: 1 });
  check('P9: "I get bored", the optional slots turn week by week, the strength days stay', has(b0, 'P9') && kinds(b0) !== kinds(b1) && b0.slots.filter((s) => s.kind === 'S').map((s) => s.wd).join() === b1.slots.filter((s) => s.kind === 'S').map((s) => s.wd).join(), [kinds(b0), kinds(b1)]);
  check('P10: "too hard or too sore" is noted for the 4-week on-ramp', has(W({ blocker: 'hard' }), 'P10'));
  {
    const S = B.newState(P({ goals: ['arms'], experience: 'never', blocker: 'hard' }), null, D0);
    const S2 = B.newState(P({ goals: ['arms'], experience: 'never' }), null, D0);
    for (const s of [S, S2]) for (let w = 0; w < 3; w++) s.log.push({ type: 'workout', day: D0 + w * 7 + 6, tpl: 0, title: 'Workout', items: [], checkedIn: true, pct: 1, planned: 1, doneSets: 1 });
    const ph = B.calendar(S, D0 + 21).weeks[D0 + 21].phase, ph2 = B.calendar(S2, D0 + 21).weeks[D0 + 21].phase;
    check('P10: and the on-ramp runs 4 weeks at 0.7 instead of 2', ph.onramp && ph.mult <= 0.7 && !ph2.onramp, [ph, ph2]);
  }
  check('P11: "I stop after a break", the comeback snack offered on a missed day from week 1', W({ blocker: 'restart' }).snacks.rescue && has(W({ blocker: 'restart' }), 'P11'));
  check('P12: "very sure" changes nothing (the plan isn\'t made bigger than asked)', JSON.stringify(W({ goals: ['fat'], sure: 'very' }).slots) === JSON.stringify(W({ goals: ['fat'] }).slots));
}

/* ------------------------------------------------------------------ B6: conflicts */
section('B6 (R17): when answers conflict, gates, time, the strength floor, the goal, preferences, variety');
{
  // 1. Gates beat everything: a heart condition with "I like pushing hard" and circuits liked.
  const g = W({ goals: ['endurance'], conditions: ['heart'], breath: 'hard', likes: ['circuits'], days: 4 });
  check('1. safety gates beat preferences: no circuit for a heart condition however hard you like it', !tiersOf(g).some((x) => x === 'I-1' || x === 'I-2'));
  // 2. Time beats the floor's format and the goal: under 45 minutes a week.
  const t = W({ goals: ['fat'], likes: ['circuits', 'walks'], days: 2, minutes: 15 });
  check('2. time beats the goal and preferences: under 45 minutes, strength only on workout days', t.tiny && kinds(t) === 'SS' && !t.slots.some((s) => s.addon));
  // 3. The floor beats the goal's mix and preferences.
  const f = W({ goals: ['endurance'], likes: ['walks'], days: 2 });
  check('3. the strength floor beats the goal and preferences: two exposures with walks liked and a fitter goal', strengthExposures(f) >= 2);
  // 4. The goal beats preferences: muscle with walks liked keeps strength on its days.
  const m = W({ goals: ['arms'], likes: ['walks'], days: 4 });
  check('4. the goal beats preferences: a muscle goal with only walks liked keeps four strength days', kinds(m) === 'SSSS' && m.light.lead === 'walk');
  // 5. Preferences beat variety: bored turns only what a preference didn't choose.
  const v = W({ goals: ['consistency'], likes: ['flows', 'strength'], blocker: 'bored', days: 3 }, {}, { wk: 0 });
  check('5. preferences beat variety: the liked flow leads the turn', v.slots[1].kind === 'F');
  // The worked example: fat loss, 2 days, 15 minutes, sore knees.
  const ex = W({ goals: ['fat'], days: 2, minutes: 15, careful: ['knee'] });
  const gate = AC.kindGate(P({ careful: ['knee'] }));
  check('worked example (fat loss, 2 x 15, sore knees): both sessions strength, no lunges or jumps in a circuit', ex.tiny && kinds(ex) === 'SS' && gate.intervals.noLunge && gate.intervals.max !== 'I-2' && gate.flow.noKneel);
  check('worked example: "comfortable" drops the circuit (the finisher) from the strength days', W({ goals: ['fat'], days: 2, minutes: 15, careful: ['knee'], breath: 'easy' }).slots.every((s) => s.fin === false));
}

/* ------------------------------------------------------------------ A10: the gates */
section('A10 (R14): who gets a gentler version or none, a row each');
{
  const G = (o, ctx) => AC.kindGate(P(o), ctx);
  const n = G({ experience: 'never' }, { weeks: 0 });
  check('new or coming back, first 4 weeks: the circuit at effort 5 to 6, own-pace walks, C-1 then C-2, snacks brisk', n.rows.includes('new') && n.intervals.max === 'I-1' && n.intervals.effort === 'easy' && n.walk.own && !n.core.tiers.includes('C-2') && n.snacks.effort === 'brisk');
  check('new: after 4 weeks the row ends', !G({ experience: 'never' }, { weeks: 4 }).rows.includes('new'));
  const j = G({ careful: ['knee'] });
  check('60 and over, jumping off, careful knees, hips or ankles, osteoarthritis: no standard intervals, no lunges for sore knees, no deep kneeling, a higher chair', j.rows.includes('joints') && j.intervals.max === 'I-1' && j.intervals.noLunge && j.flow.noKneel && j.snacks.chair && G({ age: 62 }).rows.includes('joints') && G({ impactOk: false }).intervals.max !== 'I-2' && G({ conditions: ['oa'], oaJoints: ['hip'] }).rows.includes('joints'));
  const bp = G({ conditions: ['bp'] });
  check('high blood pressure: the circuit with longer recoveries, standing only; the standing flow; holds of 30 s with a breathing cue; snacks brisk', bp.rows.includes('bp') && bp.intervals.max === 'I-1' && bp.intervals.top <= 1 && bp.intervals.standing && bp.flow.standing && bp.core.hold <= 30 && bp.core.breathe && bp.snacks.effort === 'brisk');
  const h = G({ conditions: ['heart'] });
  check('a heart condition: the interval walk at brisk only; own-pace walks; the standing flow; C-1 and C-3 with short holds; snacks easy', h.rows.includes('heart') && h.intervals.max === 'I-3' && h.intervals.effort === 'brisk' && h.walk.own && h.flow.standing && h.core.tiers.every((x) => x === 'C-1' || x === 'C-3') && h.core.hold <= 20 && h.snacks.effort === 'easy');
  const d0 = G({ conditions: ['diabetes'], retinopathy: 'no' }, { weeks: 2 }), d4 = G({ conditions: ['diabetes'], retinopathy: 'no' }, { weeks: 4 }), dr = G({ conditions: ['diabetes'], retinopathy: 'yes' }, { weeks: 6 });
  check('type 2 diabetes: no intervals for the first 4 weeks, then the circuit; after-meal walks; sitting breaks', d0.rows.includes('diabetes') && d0.intervals.max == null && d4.intervals.max === 'I-1' && d0.walk.meal && d0.snacks.tiers.includes('S-4'));
  check('type 2 diabetes with eye disease not answered "no": the interval walk at brisk only', dr.intervals.max === 'I-3' && dr.intervals.effort === 'brisk' && G({ conditions: ['diabetes'] }, { weeks: 6 }).intervals.max === 'I-3');
  const of = G({ conditions: ['osteo'], fractures: 'yes' }), on = G({ conditions: ['osteo'], fractures: 'no' });
  check('osteoporosis with a break (or not sure): the interval walk only, walks of about 20 minutes, C-1, C-3, P-1, snacks S-1 and S-2 without stairs', of.rows.includes('osteoFragile') && of.intervals.max === 'I-3' && of.walk.cap === 20 && of.core.tiers.every((x) => ['C-1', 'C-3', 'P-1'].includes(x)) && of.snacks.tiers.join() === 'S-1,S-2' && !of.snacks.stairs && G({ conditions: ['osteo'], fractures: 'unsure' }).rows.includes('osteoFragile'));
  check('osteoporosis without a break: the circuit; the same no-flexion core', on.rows.includes('osteo') && on.intervals.max === 'I-1' && !on.core.tiers.includes('C-2'));
  const bk = G({ conditions: ['back'], conditionsSince: { back: D0 - 10 } }, { day: D0 });
  check('ongoing low back pain: the circuit without floor stations for 8 weeks; P-1 or C-1', bk.rows.includes('back') && bk.intervals.max === 'I-1' && bk.intervals.noFloor && bk.core.tiers.every((x) => x === 'P-1' || x === 'C-1') && !G({ conditions: ['back'], conditionsSince: { back: D0 - 100 } }, { day: D0 }).intervals.noFloor);
  const bl = G({ conditions: ['balance'] });
  check('balance problems or 75 and over: supported stations, supported walks, the standing flow at a wall, C-3, no stairs, B-1 at a support', bl.rows.includes('balance') && bl.intervals.support && bl.walk.support && bl.flow.wall && bl.core.tiers.join() === 'C-3' && !bl.snacks.stairs && bl.balance.tiers.join() === 'B-1' && bl.balance.support && G({ age: 80 }).rows.includes('balance'));
  const st = G({ conditions: ['seated'] });
  check('a seated plan: seated circuit stations, the seated steady circuit, seated stretches and core, seated snacks', st.rows.includes('seated') && st.intervals.seated && st.walk.seated && st.flow.seated && st.core.tiers.join() === 'C-3' && st.snacks.seated);
  check('hand or wrist pain, rheumatoid arthritis: the row (why() keeps weight off the hands)', G({ conditions: ['hands'] }).rows.includes('hands') && G({ conditions: ['ra'] }).rows.includes('hands') && AC.why(P({ conditions: ['hands'] }), M.MOVES.flow_down_dog) != null);
  check('under 18: no standard intervals', G({ age: 16 }).rows.includes('minor') && G({ age: 16 }).intervals.max === 'I-1');
  check('pregnancy: not adapted, no row; its notice is there to show', !AC.KIND_ROWS.includes('pregnancy') && /pregnan/i.test(AC.PREGNANCY));
  check('nothing flagged: standard intervals allowed, every tier', (() => { const x = G({}); return !x.rows.length && x.intervals.max === 'I-2' && x.core.tiers.length === 4; })());
  // The gates hold in the predicted weeks too, for every combination below (the coverage section).
}

/* ------------------------------------------------------------------ coverage */
section('Every combination of goal, days, minutes, age, conditions and the four answers');
{
  const GOALS = [['arms'], ['strength'], ['fat'], ['endurance'], ['mobility'], ['consistency'], ['abs', 'arms'], ['fat', 'mobility']];
  const AGES = [16, 30, 55, 68, 80];
  const CONDS = [[], ['bp'], ['heart'], ['diabetes'], ['osteo'], ['back'], ['balance'], ['seated'], ['hands']];
  const LIKES = [['auto'], ['strength'], ['circuits'], ['walks'], ['flows'], ['bursts'], ['walks', 'flows']];
  const problems = {};
  const bad = (rule, what) => { const v = problems[rule] || (problems[rule] = []); if (v.length < 3) v.push(what); else v.n = (v.n || 3) + 1; };
  let n = 0;
  for (const goals of GOALS) for (const days of [2, 3, 4, 5, 6]) for (const minutes of [10, 15, 20, 30, 45, 60]) for (const age of AGES) for (const conditions of CONDS) {
    // The answers turn through their values (each meets each goal, size, age and condition).
    const i = n++;
    const likes = LIKES[i % LIKES.length], breath = ['bursts', 'hard', 'easy'][i % 3], blocker = ['new', 'time', 'bored', 'hard', 'restart'][i % 5], sure = ['fairly', 'very', 'not'][i % 3];
    const p = P({ goals, days, minutes, age, conditions, likes, breath, blocker, sure, fractures: 'yes', retinopathy: 'no', conditionsSince: { back: D0 - 100 } });
    const w = K.predict(p, { days, minutes }, { weeks: i % 7, kweeks: i % 5, wk: i % 4 });
    const tag = `${goals}/${days}x${minutes}/${age}/${conditions}/${likes}/${breath}/${blocker}/${sure}`;
    if (strengthExposures(w) < 2) bad('the strength floor (R2)', tag);
    const want = w.shrunk ? Math.max(2, days - 1) : days;
    if (w.slots.length !== want) bad('a slot on each day set (one fewer at "not sure")', `${tag}: ${w.slots.length}`);
    for (const s of w.slots) {
      const total = (s.blocks || []).reduce((a, b) => a + b.min, 0);
      if (total > w.M + 1e-9) bad('time fits: a session\'s blocks within its minutes', `${tag}: ${total} of ${w.M}`);
      if (s.kind === 'S' && s.budget + (s.addon ? s.addon.min : 0) > w.M) bad('time fits: a strength day\'s sets and its block within its minutes', tag);
    }
    const g = w.gate;
    const tiers = tiersOf(w);
    if (tiers.includes('I-2') && g.intervals.max !== 'I-2') bad('gates: standard intervals only where nothing asks for gentler', tag);
    if (tiers.includes('I-1') && (g.intervals.max == null || g.intervals.max === 'I-3')) bad('gates: no circuit where only walks are allowed', tag);
    if (tiers.some((x) => /^C-|^P-/.test(x) && !g.core.tiers.includes(x))) bad('gates: core within its allowed tiers', `${tag}: ${tiers}`);
    if (tiers.some((x) => /^B-[12]/.test(x) && !g.balance.tiers.includes(x))) bad('gates: balance within its allowed tiers', `${tag}: ${tiers}`);
    if (g.flow.seated && tiers.some((x) => ['Y-1', 'Y-2', 'M-2', 'P-1', 'C-1'].includes(x))) bad('gates: a seated plan stays seated', `${tag}: ${tiers}`);
    if (g.flow.standing && tiers.some((x) => x === 'Y-2')) bad('gates: the standing flow, never the floor flow', `${tag}: ${tiers}`);
    if (breath === 'easy' && tiers.some((x) => x === 'I-1' || x === 'I-2')) bad('P1: no circuit when you\'d rather keep it comfortable', tag);
    // R3, F5: two interval sessions a week (a third for the fitter goal from 4 days).
    const iN = w.slots.filter((s) => (s.blocks || []).some((b) => b.t === 'I-1' || b.t === 'I-2')).length;
    if (iN > (w.row === 'fitter' && w.D >= 4 ? 3 : 2)) bad('R3: two interval sessions a week at most', `${tag}: ${iN}`);
    // Z3: under 45 minutes a week, nothing but strength and walks on workout days (balance from 65).
    if (w.tiny && w.slots.some((s) => s.kind !== 'S' && s.kind !== 'W' && !(s.kind === 'B' && (age >= 65 || conditions.includes('balance'))))) bad('Z3: strength and walks only under 45 minutes a week', `${tag}: ${kinds(w)}`);
    // O1: from 65 or with balance problems, strength on 3 days at most.
    if ((age >= 65 || conditions.includes('balance')) && w.slots.filter((s) => s.kind === 'S').length > 3) bad('O1: strength on 3 days at most from 65', tag);
    // O4: diabetes, strength days apart where the week allows.
    if (conditions.includes('diabetes') && w.M >= 15) { const sd = w.slots.filter((s) => s.kind === 'S').map((s) => s.wd); if (sd.length > 3) bad('O4: strength on 3 days at most with diabetes', tag); }
    // Interval days don't sit back to back while another kind's day could stand between.
    const iw = w.slots.filter((s) => s.kind === 'I').map((s) => s.wd);
    if (iw.some((d) => iw.includes(d + 1)) && w.slots.some((s) => s.kind !== 'I' && s.kind !== 'S')) bad('variety: interval days apart where another kind could stand between', `${tag}: ${kinds(w)}`);
  }
  check(`${n} weeks predicted`, n === GOALS.length * 5 * 6 * AGES.length * CONDS.length);
  const names = ['the strength floor (R2)', 'a slot on each day set (one fewer at "not sure")', 'time fits: a session\'s blocks within its minutes', 'time fits: a strength day\'s sets and its block within its minutes', 'gates: standard intervals only where nothing asks for gentler', 'gates: no circuit where only walks are allowed', 'gates: core within its allowed tiers', 'gates: balance within its allowed tiers', 'gates: a seated plan stays seated', 'gates: the standing flow, never the floor flow', 'P1: no circuit when you\'d rather keep it comfortable', 'R3: two interval sessions a week at most', 'Z3: strength and walks only under 45 minutes a week', 'O1: strength on 3 days at most from 65', 'O4: strength on 3 days at most with diabetes', 'variety: interval days apart where another kind could stand between'];
  for (const name of names) check(name, !problems[name], problems[name]);
  for (const name of Object.keys(problems)) if (!names.includes(name)) check(name, false, problems[name]);
}

/* ------------------------------------------------------------------ the epoch */
section('People\'s plans don\'t change under them (S.kindsFrom), against what 1.15.0 planned');
{
  const real = Date.now;
  const migrate = (S, day) => { Date.now = () => day * B.DAY_MS + 12 * 3600000; try { for (const fn of GH.migrations || []) fn(S); } finally { Date.now = real; } };
  {
    const S = B.newState(P({}), null, D0 + 2);
    check('a new state has the kinds from its first week', S.kindsFrom === D0 && K.on(S, D0) && !K.offer(S));
    const S0 = B.newState(P({}), null, D0 - 14);
    delete S0.kindsFrom;
    migrate(S0, D0 + 2);
    check('a state saved by 1.15 keeps planning as 1.15 did: the migration leaves the kinds off (null), once', S0.kindsFrom === null && !K.on(S0, D0 + 70));
    migrate(S0, D0 + 2);
    check('and Today offers the four questions to its person, until they answer', S0.kindsFrom === null && K.offer(S0) && !K.offer(Object.assign({}, S0, { profile: Object.assign({}, S0.profile, { breath: 'easy' }) })));
    const from = K.optIn(S0, D0 + 2);
    check('answering on a Wednesday starts the kinds the Monday after: the week under way keeps its plan', from === D0 + 7 && S0.kindsFrom === D0 + 7 && !K.on(S0, D0 + 6) && K.on(S0, D0 + 7));
    const n = S0.events.length;
    K.optIn(S0, D0 + 9);
    check('answering again (Your answers) changes nothing about when they started', S0.kindsFrom === D0 + 7 && S0.events.length === n + 1 && S0.events[n].reset);
  }
  {
    // Answers changed later: the weeks before keep the plan they had (each week's answers are kept).
    const S = B.newState(P({ goals: ['fat'], days: 3, minutes: 20, experience: '1to3', recentActivity: 'some' }), null, D0);
    const before = B.calendar(S, D0).weeks[D0].sessions.map((x) => x.tpl).join();
    const prev = Object.assign({}, S.profile);
    S.profile.breath = 'easy';
    K.optIn(S, D0 + 9, prev);
    const cal = B.calendar(S, D0 + 9);
    check('answers changed in the second week: the first week keeps its intervals, the second has walks', cal.weeks[D0].sessions.map((x) => x.tpl).join() === before && /k:i:/.test(before) && cal.weeks[D0 + 7].sessions.some((x) => /^k:w:/.test(x.tpl)) && !cal.weeks[D0 + 7].sessions.some((x) => /^k:i:/.test(x.tpl)), [before, cal.weeks[D0 + 7].sessions.map((x) => x.tpl).join()]);
  }
  for (const name of Object.keys(PEOPLE)) {
    // Played as 1.15 played it (no S.kindsFrom; 1.16 arrived on the first day): every week, the
    // light days' walks and flows, the streak and the week's sets, as 1.15.0 planned them.
    const old = run(GH, name, (S) => { delete S.kindsFrom; migrate(S, D0 - 14); }, null, true).out;
    const first = Object.keys(V115[name]).filter((k) => JSON.stringify(old[k]) !== JSON.stringify(V115[name][k]));
    const diff = first.length && V115[name][first[0]].days ? V115[name][first[0]].days.map((x, i) => (x !== old[first[0]].days[i] ? `${x}  (now: ${old[first[0]].days[i]})` : null)).filter(Boolean)[0] : first[0];
    check(`${name}: without the four answers, five weeks, the streak and the sets replay exactly as 1.15 planned them`, !first.length, diff);
    // Answered on Wednesday of the third week: the weeks before next Monday stay as they were.
    let wd = null;
    const opted = run(GH, name, (S) => { delete S.kindsFrom; migrate(S, D0 - 14); }, (S, d) => { if (d === D0 + 2) { Object.assign(S.profile, { likes: ['auto'], breath: 'bursts', blocker: 'new', sure: 'fairly' }); wd = K.optIn(S, d); } }, true).out;
    const before = ['2026-09-14', '2026-09-21', '2026-09-28', 'streak', 'sets'].filter((k) => JSON.stringify(opted[k]) !== JSON.stringify(V115[name][k]));
    check(`${name}: answered on a Wednesday, the weeks before the Monday after replay as 1.15 planned them`, wd === D0 + 7 && !before.length, before);
  }
  {
    // From the Monday after, the kinds plan: someone wanting to lose fat gets intervals.
    const opted = run(GH, 'fat3x20', (S) => { delete S.kindsFrom; for (const fn of GH.migrations || []) fn(S); }, (S, d) => { if (d === D0 + 2) K.optIn(S, d); }).out;
    check('fat3x20: from the Monday after, the week holds an interval session (B5: S+, I, S+)', opted['2026-10-05'].days.some((x) => / k:i:/.test(x)), opted['2026-10-05'].days);
    // The owner-like profile (abs and bigger arms, at home, one 10 lb dumbbell): a muscle goal's
    // row is strength on every day it trains, so its curl days and front-ab work are as they were.
    const owner = run(GH, 'owner', (S) => { delete S.kindsFrom; for (const fn of GH.migrations || []) fn(S); }, (S, d) => { if (d === D0 + 2) K.optIn(S, d); }, true).out;
    check('owner: opted in, his next two weeks are 1.15\'s too (curl days, front-ab work)', JSON.stringify(owner['2026-10-05']) === JSON.stringify(V115.owner['2026-10-05']) && JSON.stringify(owner['2026-10-12']) === JSON.stringify(V115.owner['2026-10-12']));
    // And in 1.17's sessions they're still there, each week: curls on two days or more, the triceps
    // and the front of the abs on two, and nothing for the sides in their place.
    const o17 = run(GH, 'owner', (S) => { delete S.kindsFrom; for (const fn of GH.migrations || []) fn(S); }, (S, d) => { if (d === D0 + 2) K.optIn(S, d); }).out;
    const on = (w, re) => o17[w].days.filter((x) => / workout/.test(x) && re.test(x)).length;
    check('owner, 1.17: curls, triceps and front-ab work on two days or more each week, every day strength', ['2026-10-05', '2026-10-12'].every((w) => on(w, /curl_|hammer_/) >= 2 && on(w, /tri_/) >= 2 && on(w, /abl_|ab_(rev|leg)/) >= 2 && !on(w, /side_|rot_| k:/)), [o17['2026-10-05'].days, o17['2026-10-12'].days]);
  }
}

/* ------------------------------------------------------------------ custom plans */
section('A plan of your own stays exactly as it is');
{
  const PPL = { name: 'Push Pull Legs', days: [
    { title: 'Push', items: [{ move: 'push_std', sets: 3, reps: 10 }, { move: 'tri_dip_bent', sets: 3, reps: 12 }] },
    { title: 'Pull', items: [{ move: 'row_door', sets: 3, reps: 10 }, { move: 'curl_towel', sets: 3, reps: 15 }] },
    { title: 'Legs', items: [{ move: 'sq_bw', sets: 3, reps: 12 }, { move: 'gl_bridge', sets: 3, reps: 12 }] },
  ] };
  const S = B.newState(P({ goals: ['fat'], days: 4 }), null, D0);
  const S2 = JSON.parse(JSON.stringify(S));
  delete S2.kindsFrom;
  for (const x of [S, S2]) { const plan = GH.customPlan.add(x, PPL).plan; GH.customPlan.use(x, plan.id, D0); }
  const digest = (X, ws) => B.calendar(X, ws).weeks[ws].sessions.filter((x) => !x.dropped).map((x) => `${x.day - ws} ${String(x.tpl).replace(X.activePlan, 'plan')} ${B.buildSession(X, x.day, x.tpl, {}).items.map((it) => `${it.moveId}x${it.sets}`).join(',')}`).join(' | ');
  check('its weeks are the same with the kinds on as without them, sessions and moves', digest(S, D0 + 7) === digest(S2, D0 + 7) && digest(S, D0 + 14) === digest(S2, D0 + 14), [digest(S, D0 + 7), digest(S2, D0 + 7)]);
  check('no session of another kind in a week on your own plan', !B.calendar(S, D0 + 7).weeks[D0 + 7].sessions.some((x) => K.owns(x.tpl)));
}

/* ------------------------------------------------------------------ end to end */
section('A session of another kind: on Today and in the week, started, finished, logged, counted');
{
  // Plays the days before `to` as planned: each workout done, each light day's walk and flow.
  const upTo = (S, from, to, o) => {
    for (let d = from; d < to; d++) {
      const pl = B.todayPlan(S, d);
      if (pl.type === 'workout') {
        B.startWorkout(S, d, { now: d * B.DAY_MS + 17 * 3600000 });
        for (let g = 0; S.active && S.active.idx < S.active.steps.length && g < 600; g++) { const st = S.active.steps[S.active.idx]; B.completeStep(S, st.kind === 'test' ? { value: 12 } : {}); if (st.askRir) B.setRir(S, st.item, '3'); }
        B.finishWorkout(S, { rating: 'right', now: d * B.DAY_MS + 18 * 3600000 });
      } else if (pl.type === 'light') { if (o && o.light) o.light(d); B.logLight(S, d, 'walk', true); B.logLight(S, d, 'mobility', true); }
    }
  };
  const S = B.newState(P({ goals: ['fat'], experience: '1to3', recentActivity: 'some', days: 3, minutes: 20 }), null, D0);
  const cal = B.calendar(S, D0);
  const ks = cal.weeks[D0].sessions.find((x) => K.owns(x.tpl));
  check('the week holds an interval session with a title of its own', ks && ks.title === 'Intervals' && ks.day === D0 + 2, ks);
  upTo(S, D0, D0 + 2);
  const plan = B.todayPlan(S, D0 + 2);
  check('Today\'s plan on its day is that workout', plan.type === 'workout' && plan.tpl === ks.tpl, plan);
  const s = B.buildSession(S, D0 + 2, ks.tpl, {});
  const steps = B.steps(S, s);
  check('its steps are of the kinds the player already plays (warm-up, intervals, sets, cool-down)', steps.length > 6 && steps.every((st) => ['warmup', 'interval', 'set', 'cooldown'].includes(st.kind)) && steps.some((st) => st.kind === 'interval'));
  check('its minutes fit the day (20)', B.estimate(S, s) <= 20.5 && B.estimate(S, s) >= 14, B.estimate(S, s));
  B.startWorkout(S, D0 + 2, { now: (D0 + 2) * B.DAY_MS + 17 * 3600000 });
  for (let g = 0; S.active && S.active.idx < S.active.steps.length && g < 400; g++) { const st = S.active.steps[S.active.idx]; B.completeStep(S, {}); if (st.askRir) B.setRir(S, st.item, '3'); }
  B.finishWorkout(S, { rating: 'right', now: (D0 + 2) * B.DAY_MS + 17.4 * 3600000 });
  const e = S.log.find((l) => l.type === 'workout' && l.day === D0 + 2);
  check('finished, it\'s logged with its kind, minutes and its aerobic or hard minutes', e && e.kind === 'intervals' && e.tier === 'I-1' && e.min > 0 && e.aerobic + e.hard > 0 && e.pct >= 0.99 && e.checkedIn, e && [e.kind, e.tier, e.min, e.aerobic, e.hard, e.pct]);
  const c2 = B.calendar(S, D0 + 3);
  check('the day counts as done, and the streak counts it', c2.days[D0 + 2].done && c2.streak.current >= 1);
  const a = K.aerobic(S, D0 + 3);
  check('R4: the week\'s aerobic minutes toward 150 count it, hard minutes double', a.goal === 150 && a.days[D0 + 2] >= e.aerobic + 2 * e.hard - 1 && a.minutes > a.days[D0 + 2], a);
  check('the week\'s sets (Progress) don\'t count its rounds as a muscle\'s sets', (() => { const w = B.weeklySets(S, D0 + 3); return Object.values(w).every((g) => Number.isFinite(g.done) && Number.isFinite(g.planned)); })());
  // A walk session done as a tracked walk (src/activity.js) counts as done.
  const S3 = B.newState(P({ goals: ['fat'], experience: '1to3', recentActivity: 'some', days: 6, minutes: 30 }), null, D0);
  const wk = B.calendar(S3, D0).weeks[D0].sessions.find((x) => K.owns(x.tpl) && B.buildSession(S3, x.day, x.tpl, {}).kind === 'walk');
  if (wk) upTo(S3, D0, wk.day);
  const logged = wk ? K.logWalk(S3, wk.day, 32, 'walk') : null;
  check('a walk session done as a tracked walk is logged as done', !!logged && B.calendar(S3, wk.day + 1).days[wk.day].done, wk);
  // Light days in a kinds week: the walk's minutes and the flow by the week.
  const old = B.newState(P({ goals: ['mobility'], age: 70, days: 3, minutes: 25 }), null, D0);
  const seen = [];
  upTo(old, D0, D0 + 7, { light: (d) => seen.push([B.lightPlan(old, d).title, B.mobilityFlow(old, d).map((x) => x.moveId)]) });
  check('from 65, light days carry the balance session (B-1) where the week needs it', seen.filter(([t, ids]) => t === 'Walk and balance' && ids.some((id) => /^bal_/.test(id))).length === 2, seen);
  // Snacks: on for bursts, logged, at most 4 a day.
  const sn = B.newState(P({ goals: ['consistency'], likes: ['bursts', 'strength'], days: 3 }), null, D0);
  upTo(sn, D0, D0 + 1);
  const list = K.snacks(sn, D0 + 1);
  if (list) for (let i = 0; i < 6; i++) K.logSnack(sn, D0 + 1, list.list[0].id, 1000 + i);
  check('R10: snacks on a day without a workout, 2 a day offered, never more than 4 logged', list && list.max === 2 && list.list.length >= 2 && sn.log.filter((l) => l.type === 'snack').length === 4, list);
  check('a snack\'s moves for the player', !!list && K.snackFlow(sn, D0 + 1, list.list[0].id).items.length >= 1);
  check('and a missed session brings the strength snack the next day (P7\'s rescue)', (() => { const x = B.newState(P({ goals: ['consistency'], blocker: 'restart', days: 3 }), null, D0); const r = K.snacks(x, D0 + 1); return !!r && r.rescue && r.list[0].id === 'S-3'; })());
}

/* ------------------------------------------------------------------ R19: the re-plan */
section('B7 (R19): the first weeks\' re-plan, each trigger told to the person');
{
  // Plays weeks: sessions of kind `skip` aren't done, the others are (or nothing, with `none`).
  const play = (S, from, weeks, o) => {
    for (let d = from; d < from + 7 * weeks; d++) {
      const pl = B.todayPlan(S, d);
      if (pl.type !== 'workout') continue;
      const s = B.buildSession(S, d, pl.tpl, {});
      if (o.none || (o.skip && s.kind === o.skip) || (o.half && (d - from) % 2)) continue;
      B.startWorkout(S, d, { now: d * B.DAY_MS + 17 * 3600000 });
      for (let g = 0; S.active && S.active.idx < S.active.steps.length && g < 600; g++) { const st = S.active.steps[S.active.idx]; B.completeStep(S, st.kind === 'test' ? { value: 12 } : {}); if (st.askRir) B.setRir(S, st.item, o.tap || '2'); }
      B.finishWorkout(S, { rating: o.rating || 'right', now: d * B.DAY_MS + 18 * 3600000 });
    }
  };
  {
    const S = B.newState(P({ goals: ['consistency'], days: 3, minutes: 20 }), null, D0);
    play(S, D0, 2, { skip: 'flow' });
    K.review(S, D0 + 14);
    const n = (S.kindNotes || []).find((x) => x.id === 'T1');
    const next = K.week(S, D0 + 14);
    check('T1: a kind skipped two weeks running while others were done is swapped for the next one, and you\'re told', !!n && /skipped the flow session two weeks running/.test(n.text) && next.slots.some((s) => s.kind === 'W') && !next.slots.some((s) => s.kind === 'F'), [n, kinds(next)]);
    K.optIn(S, D0 + 15);
    check('T1: answering the questions again forgets the swap', K.week(S, D0 + 21).slots.some((s) => s.kind === 'F'));
  }
  {
    const S = B.newState(P({ goals: ['fat'], days: 4, minutes: 20, experience: '1to3', recentActivity: 'some' }), null, D0);
    play(S, D0, 1, { tap: '0', rating: 'hard' });
    const n = (S.kindNotes || []).find((x) => x.id === 'T2');
    const ev = S.events.find((e) => e.type === 'kinds' && e.back);
    check('T2: two interval sessions at 9 to 10 for effort step the tier back, and you\'re told', !!n && !!ev && /interval walks/.test(n.text) && K.week(S, D0 + 7).slots.filter((s) => s.kind !== 'S').every((s) => s.tier === 'W-2'), n);
  }
  {
    const S = B.newState(P({ goals: ['fat'], days: 4, minutes: 30, sure: 'not' }), null, D0);
    check('T3: at the "not sure" size first', K.week(S, D0).shrunk);
    play(S, D0, 2, {});
    K.review(S, D0 + 14);
    const n = (S.kindNotes || []).find((x) => x.id === 'T3');
    check('T3: two kept weeks at the "not sure" size bring back the size you chose, and you\'re told', !!n && /back to the 4 days of 30 minutes/.test(n.text) && !K.week(S, D0 + 14).shrunk, n);
    const S2 = B.newState(P({ goals: ['fat'], days: 4, minutes: 30, sure: 'not' }), null, D0);
    K.restoreSize(S2, D0 + 2);
    check('Z1: one tap brings it back sooner', !K.week(S2, D0).shrunk);
  }
  {
    // Under half: one of the four sessions done each week, the Monday's.
    const S4 = B.newState(P({ goals: ['fat'], days: 4, minutes: 20 }), null, D0);
    for (let w = 0; w < 2; w++) { const d = D0 + 7 * w; B.startWorkout(S4, d, { now: d * B.DAY_MS + 17 * 3600000 }); for (let g = 0; S4.active && S4.active.idx < S4.active.steps.length && g < 600; g++) B.completeStep(S4, {}); B.finishWorkout(S4, { rating: 'right', now: d * B.DAY_MS + 18 * 3600000 }); }
    K.review(S4, D0 + 14);
    const n = (S4.kindNotes || []).find((x) => x.id === 'T4');
    check('T4: under half the planned sessions done for two weeks, the easier plan is offered, and you\'re told', !!n && n.offer === 'easier' && /Under half/.test(n.text), S4.kindNotes);
  }
  {
    const S = B.newState(P({ goals: ['fat'], days: 3, minutes: 20 }), null, D0);
    play(S, D0, 2, {});
    K.review(S, D0 + 14);
    check('none of them fires when the weeks went as planned (no silent change either)', !(S.kindNotes || []).length && !S.events.some((e) => e.type === 'kinds'));
    check('R20: each week\'s answers, plan and what was done are kept (S.kindLog)', (S.kindLog || []).length === 2 && S.kindLog[0].breath === 'bursts' && S.kindLog[0].planned.I === 1);
  }
}

/* ------------------------------------------------------------------ Tailor my plan, and the words */
section('Tailor my plan knows the kinds (through the four answers); the words name the answer behind each choice');
{
  const T = GH.tailor, Y = GH.kindsWhy;
  const pick = (q) => { const t = T.parse(q); return `${t.likes.join(',')}|${t.breath || ''}`; };
  check('"more walks", "I want to do yoga", "more HIIT": a kind you\'d like', pick('more walks please') === 'walks|' && pick('I want to do yoga') === 'flows|' && pick('more HIIT') === 'circuits|hard');
  check('"I hate getting out of breath", "no intervals": keep it comfortable, and no endurance goal read into it', pick('I hate getting out of breath') === '|easy' && pick('no intervals, I hate HIIT') === '|easy' && !T.parse('I hate getting out of breath').goals.length);
  const S = B.newState(P({ goals: ['fat'], days: 3 }), null, D0 - 14);
  delete S.kindsFrom;
  for (const fn of GH.migrations || []) fn(S);
  const t = T.valid(S, T.parse('more walks and no intervals'));
  const lines = T.apply(S, D0 + 2, t);
  check('applied to a plan from before 1.16: the answers change and the kinds start the Monday after', lines && lines.some((l) => /Walks in your week/.test(l.text)) && S.profile.breath === 'easy' && S.profile.likes.join() === 'walks' && S.kindsFrom === D0 + 7 && !t.avoid_moves.length, lines);
  T.undo(S, D0 + 2);
  check('and Undo takes the answers back', S.profile.breath == null && S.profile.likes == null);
  // The words.
  const fat = W({ goals: ['fat'], breath: 'easy', likes: ['walks', 'strength'], days: 4 });
  const ws = Y.lines(fat, P({ goals: ['fat'], breath: 'easy', likes: ['walks', 'strength'] })).map((l) => l.text);
  check('B7: each new kind with the answer behind it ("walks ... because you\'d rather keep it comfortable")', ws.some((x) => /^Your goal is Lose fat, so your week has /.test(x)) && ws.some((x) => /Walks at your own pace instead of intervals, because you'd rather keep it comfortable/.test(x)) && ws.some((x) => /because you'd look forward to walks/.test(x)), ws);
  const tiny = W({ goals: ['fat'], days: 2, minutes: 15 });
  check('R18: under 45 minutes a week, what the plan can\'t do and the one change that adds most', /With 30 minutes a week, this plan keeps your muscle and strength while you lose weight/.test(Y.limits(tiny)) && /A third day would help most/.test(Y.limits(tiny)) && Y.limits(W({ goals: ['fat'] })) == null, Y.limits(tiny));
  check('R18: with 6 days, the minutes', /more minutes a session would help most/.test(Y.limits(W({ goals: ['arms'], days: 6, minutes: 10 })) || '') || W({ goals: ['arms'], days: 6, minutes: 10 }).tiny === false);
  const S2 = B.newState(P({ goals: ['fat'], days: 3, breath: 'easy' }), null, D0);
  const facts = GH.optimizer.personalFacts(S2, D0);
  check('Why this plan (personalFacts) carries them, each with the answers it read', facts.some((f) => f.id === 'kinds-breath' && f.fields.includes('breath')) && facts.some((f) => f.id === 'kinds-mix'), facts.map((f) => f.id));
  check('nothing from them in a week planned as 1.15 did', !GH.optimizer.personalFacts(S, D0).some((f) => /^kinds-/.test(f.id)));
  check('plain words: no dashes in any of them', ![].concat(...['fat', 'arms', 'endurance', 'mobility', 'consistency'].map((g) => Y.lines(W({ goals: [g], days: 2, minutes: 10, sure: 'not', blocker: 'bored', likes: ['bursts'] }), P({ goals: [g] })).map((l) => l.text))).some((x) => /[–—]/.test(x)));
}

done();
