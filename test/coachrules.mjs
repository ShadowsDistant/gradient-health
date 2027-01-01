// What a coach would check on reading someone's week (1.17): the rules test/combos.mjs holds over
// its whole grid of people and test/plans.mjs over twelve weeks of training. readWeek() reads a
// week's sessions, as built; readWhy() reads Why this plan against the same sessions. Neither asks
// the engine whether a rule holds: they look at what the person would see.

export const KNEE = /^(sq_|squat_|leg_press|lunge_|split_|leg_ext|cir_sts|cir_squat|cir_lunge)/;
// (What they'd have to be able to do for a pull to be missing: a real one, not arms lifted on the floor.)
const REAL_PULL = /^(row_(?!prone|superman)|bk_seat_(row|db|pull)|pulldown|pull_|face_pull)/, REAL_KNEE = /^(?!leg_ext)/;
export const PULL = /^(row_|bk_seat|bk_band|pulldown|pull_|rear_|face_pull|rev_fly)/;
// Moves made from a towel, a chair or a door frame, for a home with no kit.
export const HOUSEHOLD = /^(curl_towel|tri_dip|rear_towel|raise_wall_iso|row_towel|row_door|press_pike_incline)/;
// Curling the spine up under load: what back pain that keeps coming back does without (McGill 2010).
export const CRUNCH = /^(abl_|ab_(revcrunch|legraise|vup)|rot_|cable_crunch|hang_knee)/;
const BACKCARE = /^(ab_birddog|mob_birddog|birddog|wu_birddog|side_|sidep|cs_|ab_deadbug|co_|ab_plank|plank)/;
const nameList = (a) => a.filter(Boolean).join(' ');

// Could this person do any move of a kind this day, where they train?
export function could(GH, S, day, place, re, group) {
  const M = GH.moves, AC = GH.access, B = GH.brain, eq = B.eqAt(S, place);
  const sore = Object.entries(S.pain || {}).filter(([, until]) => until >= day).map(([j]) => j);
  return Object.values(M.MOVES).filter((m) => re.test(m.id) && m.group === group && !(m.gym && place !== 'gym') && M.allowed(m, eq) && !AC.why(S.profile, m, day) && !B.notFor(S, m.id, day, place) && !B.weak(S, m.id, day)
    && !(m.joints || []).some((j) => sore.includes(j) || (S.profile.careful || []).includes(j)) && !(S.complexity > 0 && m.complex) && !m.powerOf).map((m) => m.id);
}

// sessions: the week's, built, strength ones and the other kinds. bad(rule, detail) hears of each
// broken one. o.full: a full week of training (no on-ramp, no lighter week).
export function readWeek(GH, S, ws, sessions, label, bad, o) {
  const B = GH.brain, M = GH.moves.MOVES, p = S.profile, AC = GH.access;
  const opt = o || {};
  const cond = new Set(p.conditions || []);
  const work = sessions.filter((s) => !s.kind && !s.light && !s.flare);
  const main = work.flatMap((s) => s.items.filter((it) => it.kind === 'move' && !it.skill).map((it) => ({ it, s })));
  const everything = sessions.filter((s) => !s.light && !s.flare).flatMap((s) => s.items);
  // A knee-bending move and a pull every week, for anyone whose body and kit allow one, in a week
  // with the time for every muscle.
  const time = work.reduce((a, s) => a + (s.setBudget || s.budget || p.minutes), 0);
  if (time >= 45 && work.length >= 2 && !opt.turns) {
    const day = work[0].day, place = work[0].place;
    if (!everything.some((it) => KNEE.test(it.moveId)) && could(GH, S, day, place, KNEE, 'legs').filter((id) => REAL_KNEE.test(id)).length) bad('1.17: something that bends the knees every week', `${label}: ${nameList(main.filter((x) => x.it.group === 'legs').map((x) => x.it.moveId))}; could do ${could(GH, S, day, place, KNEE, 'legs').filter((id) => REAL_KNEE.test(id)).slice(0, 5)}`);
    if (!everything.some((it) => PULL.test(it.moveId)) && could(GH, S, day, place, REAL_PULL, 'back').length) bad('1.17: a pull for the back every week', `${label}: ${nameList(main.filter((x) => x.it.group === 'back').map((x) => x.it.moveId))}; could do ${could(GH, S, day, place, REAL_PULL, 'back').slice(0, 5)}`);
  }
  for (const s of work) {
    const items = s.items.filter((it) => it.kind === 'move');
    // It's named for what it trains.
    const does = new Set(items.concat(s.extras || []).flatMap((it) => [it.group].concat(it.also || []))), named = { arms: ['biceps', 'triceps'], chest: ['chest'], legs: ['legs', 'power'], back: ['back'], shoulders: ['shoulders'], abs: ['abs'] };
    for (const [w, gs] of Object.entries(named)) if (new RegExp(`\\b${w}\\b`, 'i').test(s.title) && !gs.some((g) => does.has(g))) bad('1.17: a session is named for what it trains', `${label} ${B.dayStr(s.day)}: "${s.title}" with no ${w}`);
    // At a gym with its machines and weights, its exercises: nothing made from a towel or a chair.
    if (s.place === 'gym' && !cond.size && !(p.careful || []).length && p.gym && p.gym.cable && p.gym.bb && p.gym.dbMax) for (const it of items) if (HOUSEHOLD.test(it.moveId)) bad('1.17: at a gym, the gym\'s exercises', `${label} ${B.dayStr(s.day)}: ${it.moveId}`);
    // Back pain that keeps coming back: bird dogs, side planks and walking, not crunches.
    if (cond.has('back')) for (const it of items) if (CRUNCH.test(it.moveId)) bad('1.17: no crunches with ongoing back pain', `${label} ${B.dayStr(s.day)}: ${it.moveId}`);
    // A strength session's main lifts: first, on their own, with real rests and steps up to the weight.
    const heavy = items.filter((it) => it.heavy);
    heavy.forEach((it, k) => {
      if (it.superset || it.circuit) bad('1.17: a strength goal\'s main lifts are never paired', `${label} ${B.dayStr(s.day)}: ${it.moveId} ${it.superset || 'circuit'}`);
      if (it.rest < 120 && !(p.prefs && p.prefs.rest && p.prefs.rest !== 'auto')) bad('1.17: main lifts rest 2 minutes or more', `${label} ${B.dayStr(s.day)}: ${it.moveId} ${it.rest} s`);
      if (k === 0 && it.load && it.load.kg > 25 && !(it.ramp || []).length && !(s.warmup || []).some((w) => w.lift)) bad('1.17: the first main lift has lighter sets on the way up', `${label} ${B.dayStr(s.day)}: ${it.moveId}`);
      for (const r of it.ramp || []) if (!(r.kg < it.load.kg)) bad('1.17: the first main lift has lighter sets on the way up', `${label} ${B.dayStr(s.day)}: ${it.moveId} ${r.kg} then ${it.load.kg}`);
    });
    // A circuit is three exercises or more.
    if (s.circuit && items.filter((it) => it.circuit).length < 3) bad('1.17: a circuit is three exercises or more', `${label} ${B.dayStr(s.day)}: ${items.filter((it) => it.circuit).map((it) => it.moveId)}`);
    // The hardest version of a few ladders isn't for everyone who gets through the ones before it.
    if (p.age >= 60) for (const it of items) if (/^(sq_pistol|ham_nordic)$/.test(it.moveId) || (p.age >= 70 && /^(sq_bulgarian|push_archer|push_decline|press_pike_decline)$/.test(it.moveId))) bad('1.17: nothing built for the young and trained from 60', `${label} ${B.dayStr(s.day)}: ${it.moveId}`);
    // From 60, fast reps are few and their own; the squat beside them goes at its usual pace.
    if (p.age >= 60 && (s.setBudget || s.budget) >= 20 && !s.short && !(S.complexity > 0)) for (const it of items) if (it.power && !it.capped) bad('1.17: from 60 fast reps are an exercise of their own', `${label} ${B.dayStr(s.day)}: ${it.moveId}×${it.sets}×${it.target}`);
    for (const it of items) if (it.power && it.capped && (it.sets > 2 || it.target > 6)) bad('1.17: from 60 fast reps are an exercise of their own', `${label} ${B.dayStr(s.day)}: ${it.moveId}×${it.sets}×${it.target}`);
  }
  // One dumbbell: no exercise that needs two, and the words say one.
  if (p.equipment && p.equipment.pair === false) for (const s of sessions) if (s.place !== 'gym') for (const it of s.items.concat(s.extras || [], s.warmup || [])) {
    if (it.load && /dumbbells/.test(it.load.label || '')) bad('1.17: with one dumbbell, the words say one', `${label}: ${it.name}, ${it.load.label}`);
    if (it.load && it.load.key === 'db' && GH.moves.PAIR.has(it.moveId)) bad('1.17: with one dumbbell, no exercise that needs two', `${label}: ${it.moveId}`);
  }
  // The other kinds of session.
  for (const s of sessions.filter((x) => x.kind && !x.light && !x.flare)) {
    const at = `${label} ${B.dayStr(s.day)} ${s.title}`;
    // Nobody in a chair is sent for a walk.
    if (cond.has('seated') && /\bwalk/i.test(nameList([s.title].concat(s.items.map((it) => it.name))))) bad('1.17: a seated plan never says walk', `${at}: ${nameList(s.items.map((it) => it.name))}`);
    // Both sides get the same time.
    const steps = GH.kinds.steps(S, s), sides = new Map();
    for (const st of steps) if (st.side) { const k = sides.get(st.item) || { L: 0, R: 0 }; k[st.side]++; sides.set(st.item, k); }
    for (const [it, k] of sides) if (k.L !== k.R) bad('1.17: both sides do the same rounds', `${at}: ${it.moveId} left ${k.L}, right ${k.R}`);
    // Nothing twice in a flow, and lying-down breathing at its end.
    if (s.kind === 'flow') {
      const ids = s.items.map((it) => it.moveId).filter((id) => id !== 'walk'), twice = ids.filter((id, i) => ids.indexOf(id) !== i);
      if (twice.length) bad('1.17: a flow doesn\'t repeat itself', `${at}: ${twice}`);
      const last = steps.filter((st) => st.kind !== 'cooldown'), br = last.findIndex((st) => /breath/.test(st.item.moveId));
      if (br >= 0 && last.slice(br).some((st) => !/breath/.test(st.item.moveId))) bad('1.17: lying-down breathing ends a flow', `${at}: ${last.slice(br).map((st) => st.item.moveId)}`);
    }
  }
  if (cond.has('seated')) for (let d = ws; d < ws + 7; d++) { const L = B.lightPlan(S, d); if (/\bwalk/i.test(nameList([L.title, L.walkTitle]))) bad('1.17: a seated plan never says walk', `${label} light day: ${L.title}, ${L.walkTitle}`); }
}

const NUM = { a: 1, an: 1 };
const num = (t) => NUM[t] || Number(t);
// Why this plan (explain's headline, facts and reasons), line by line, against the week's sessions.
// Every claim that can be read off the sessions is. light: the week's light days as { day, plan,
// flow } (brain.lightPlan, mobilityFlow).
export function readWhy(GH, S, ws, sessions, lines, label, bad0, light) {
  const B = GH.brain, M = GH.moves.MOVES, p = S.profile;
  const bad = (why, l) => bad0('1.17: every line of Why this plan is true of the week', `${label}: "${l}" but ${why}`);
  const cond = new Set(p.conditions || []);
  const strength = sessions.filter((s) => !s.kind && !s.light && !s.flare), kinds = sessions.filter((s) => s.kind);
  const of = (k) => kinds.filter((s) => s.kind === k).length;
  const mains = strength.concat(kinds.filter((s) => s.lift)).flatMap((s) => s.items.filter((it) => it.kind === 'move' && !it.skill && it.play !== 'interval'));
  const walks = kinds.filter((s) => s.kind === 'walk');
  const fams = (re) => mains.filter((it) => re.test(it.fam) && it.load && (it.load.key === 'db' || it.load.key === 'kb'));
  const LOADED = { rows: /^row/, squats: /^squat/, deadlifts: /^hinge/, presses: /^press$/, 'goblet squats': /^squat/, curls: /^(curl|hammer)/, raises: /^raise/ };
  const strengthRounds = sessions.filter((s) => s.kind === 'intervals');
  for (const l of lines) {
    let m;
    if (/—|undefined|NaN|null|\bof 0\b|  /.test(l)) bad('its words are broken', l);
    if (cond.has('seated') && /\bwalk/i.test(l)) bad('they plan seated', l);
    if ((m = /your week has (.+)\.$/.exec(l))) {
      const said = {};
      for (const x of m[1].split(/, | and /)) { const y = /^(an?|\d+) (.+?)s?$/.exec(x.trim()); if (y) said[y[2]] = num(y[1]); }
      const want = { 'strength workout': sessions.filter((s) => !s.kind).length, 'interval session': of('intervals'), walk: cond.has('seated') ? 0 : of('walk'), 'seated cardio session': cond.has('seated') ? of('walk') : 0, 'mobility flow': of('flow'), 'core session': of('core'), 'balance session': of('balance') };
      for (const [k, n] of Object.entries(want)) if ((said[k] || 0) !== n) bad(`the week has ${n} of ${k}`, l);
    }
    if (/Two a week stay|two or more stay in your week|Strength stays twice a week/.test(l) && sessions.filter((s) => !s.kind || s.lift).length < 2) bad(`only ${strength.length} strength`, l);
    if (/strength comes as circuits|strength workouts run as circuits/.test(l)) {
      const n = strength.filter((s) => s.circuit).length;
      if (/^From Monday/.test(l)) { if (B.from17(S, ws)) bad('it started already', l); } else if (/with enough exercises for one/.test(l) ? !n : n !== strength.length) bad(`${n} of ${strength.length} run as one`, l);
    }
    if (/too short for one yet/.test(l) && strength.some((s) => s.circuit)) bad('one does', l);
    if ((m = /are about (\d+) of strength, then (\d+) of (.+?)\./.exec(l))) { if (!strength.some((s) => s.setBudget === Number(m[1]) && (s.mobility || []).some((x) => x.addon || x.addonSec))) bad(`set budgets are ${strength.map((s) => s.setBudget)}`, l); }
    if (/instead of intervals/.test(l) && of('intervals')) bad('there are intervals', l);
    if (/Interval walks (at a brisk pace )?instead of circuits/.test(l) && of('intervals')) bad('there are interval circuits', l);
    if (/Intervals wait/.test(l) && of('intervals')) bad('there are intervals', l);
    if (/One (interval session|workout-day walk)/.test(l) && !walks.some((s) => (s.tiers || []).includes('W-2'))) bad('no interval walk', l);
    if ((m = /(\d+) seconds on and (\d+)/.exec(l))) { const rounds = strengthRounds.flatMap((s) => GH.kinds.steps(S, s).filter((st) => st.kind === 'interval' && st.item.group === 'conditioning' && !st.item.cardio)); if (!rounds.length) bad('no intervals', l); else if (!rounds.some((st) => st.work === Number(m[1]))) bad(`rounds are ${[...new Set(rounds.map((st) => st.work))]} s`, l); }
    if (/circuit day/.test(l) && !of('intervals')) bad('no circuit day', l);
    if (/light days? (start|have|come)|your light-day|Longer stretching on your light days/i.test(l) && !light.length) bad('there are no light days', l);
    if (/light days have (a standing flow|seated stretches)/.test(l)) { const n = light.filter((x) => /standing flow/i.test(x.plan.flowTitle + x.plan.title) || cond.has('seated')).length; if (/^Your/.test(l) && !/Most/.test(l) ? n < light.length : !n) bad(`${n} of ${light.length} do: ${light.map((x) => x.plan.flowTitle)}`, l); }
    if (/Exercise snacks|exercise snacks are on/.test(l)) { const k = GH.kinds.week(S, ws); if (!k.snacks || !k.snacks.on) bad('snacks are off', l); }
    if ((m = /Balance practice on (\d+) days|Balance practice once a week/.exec(l))) {
      const n = sessions.filter((s) => s.kind === 'balance' || (s.tiers || []).includes('B-1') || s.items.concat(s.mobility || []).some((it) => it.fam === 'balance' || (M[it.moveId] || {}).family === 'balance')).length + light.filter((x) => /balance/i.test(x.plan.title + x.plan.flowTitle)).length;
      if (n < (Number(m[1]) || 1)) bad(`${n} days have it`, l);
    }
    if (/At least 3 walks|^Two walks/.test(l)) { const n = light.length + walks.length + strength.filter((s) => (s.mobility || []).some((x) => x.addon || x.cardio)).length; if (n < (/^Two/.test(l) ? 2 : 3)) bad(`${n} walks`, l); }
    if (/after your main meal/.test(l) && !light.some((x) => /main meal/.test(x.plan.walkTitle || ''))) bad('the light days say nothing of it', l);
    // (The words of personalFacts and explain.)
    if ((m = /too light to build with for ([^:,]+(?:, [^:,]+)*?)[:,] (?:those use|so the plan)/.exec(l))) for (const w of m[1].split(/, | and /)) { const re = LOADED[w.trim()]; const used = re ? fams(re) : []; if (used.length) bad(`${used[0].moveId} uses ${used[0].load.label}`, l); }
    if ((m = /it's right for (.+?)(?:, one arm at a time)?(?:, and too|\.)/.exec(l))) for (const w of m[1].split(/, | and /)) if (LOADED[w] && !fams(LOADED[w]).length) bad(`no ${w} with a weight`, l);
    if ((m = /holds? (\d+)(?: to (\d+))? exercises a session/.exec(l))) { const n = strength.map((s) => s.items.filter((it) => !it.skill).length).filter(Boolean); if (Math.min(...n) !== Number(m[1]) || Math.max(...n) !== Number(m[2] || m[1])) bad(`they hold ${n}`, l); const own = strength.flatMap((s) => s.items.filter((it) => it.kind === 'move' && !it.skill)), ones = own.filter((it) => it.sets < 2).length; if (/enough sets to count/.test(l) && ones > own.length / 4) bad(`${ones} of ${own.length} have one set`, l); }
    if ((m = /Each session fits your (\d+) minutes/.exec(l))) { const over = strength.filter((s) => s.estimateMin > Number(m[1]) + 1); if (over.length) bad(`one takes ${over[0].estimateMin}`, l); if (/a finisher/.test(l) && !strength.some((s) => s.finisher)) bad('no finisher', l); }
    if (/trains two days in a row/.test(l)) for (const g of ['chest', 'back', 'legs', 'shoulders']) { const on = strength.filter((s) => s.items.some((it) => it.group === g && !it.skill)).map((s) => s.day); if (on.some((d) => on.includes(d + 1))) bad(`${g} does`, l); }
    if (/Every muscle group gets at least/.test(l)) { const miss = B.GROUPS.filter((g) => !mains.some((it) => it.group === g || (it.also || '') === g || (M[it.moveId].muscles || []).some((mu) => B.MUSCLE_GROUP[mu] === g))); if (miss.length) { const wp = GH.optimizer.weekPlan(S, ws, { phase: B.calendar(S, Math.max(ws, p.startDay || ws)).weeks[ws].phase }); if (miss.some((g) => wp.perGroup[g].trainable)) bad(`nothing for ${miss}`, l); } }
    if (/second exercises/.test(l) && !B.from17(S, ws)) bad('they start on Monday', l);
  }
}
