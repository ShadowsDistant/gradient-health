// The plan engine's optimizer: the split search against brute force, the week's set allocation,
// fitting sessions to their time, the score, plan tweaks, explanations, the engine epoch, caching
// and timing.
// Usage: node test/optimizer.mjs
import { load, check, section, done } from './lib.mjs';
import { measure, p95, slowdown, against } from './pace.mjs';

const GH = load('src/data/moves.js', 'src/data/moves-access.js', 'src/brain.js', 'src/access.js', 'src/customplan.js');
const B = GH.brain, M = GH.moves, O = GH.optimizer, I = O._internal;
const D0 = B.dayFromStr('2026-09-28'); // a Monday
B.freeze(true); // cached answers are read-only: any change to one throws

let seed = 11;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const popc = (m) => { let c = 0; while (m) { m &= m - 1; c++; } return c; };
const HOUSE = { db: [], kb: [], ball: false, ballLb: null, ballSlam: false, band: false, bar: false, chair: true, wall: true, towel: true, table: false, door: false };
const person = (p, day = D0) => B.newState(Object.assign({ goals: ['abs', 'arms'], days: 4, minutes: 30, equipment: HOUSE }, p), null, day);
const noDash = (s) => !/[—–]/.test(s);

/* ------------------------------------------------------------------ the split search */
section('Split search: exact, and every split counted');
{
  // Brute force: every unit on every combination of its days, keeping those with every day used and
  // no day over its room (arms weighing w).
  const brute = (f, ctx) => {
    const W = ctx.w || [1, 1, 1, 1, 1, 1];
    const opts = f.map((k) => { if (!k) return [0]; const o = []; for (let m = 0; m < (1 << ctx.D); m++) if (popc(m) === k) o.push(m); return o; });
    let best = Infinity, count = 0;
    const C = new Array(6).fill(0);
    const rec = (u) => {
      if (u === 6) {
        const days = new Array(ctx.D).fill(0);
        for (let v = 0; v < 6; v++) for (let d = 0; d < ctx.D; d++) if (C[v] >> d & 1) days[d] |= 1 << v;
        for (let d = 0; d < ctx.D; d++) { if (!days[d]) return; let n = 0; for (let v = 0; v < 6; v++) if (days[d] >> v & 1) n += W[v]; if (n > ctx.maxUnits) return; }
        count++;
        best = Math.min(best, I.maskCost(days, ctx));
        return;
      }
      for (const m of opts[u]) { C[u] = m; rec(u + 1); }
    };
    rec(0);
    return { cost: best, count };
  };
  let n = 0, costBad = 0, countBad = 0, maskBad = 0;
  for (let k = 0; k < 300; k++) {
    const offs = [...new Set(Array.from({ length: 2 + Math.floor(rnd() * 3) }, () => Math.floor(rnd() * 7)))].sort((a, b) => a - b);
    if (offs.length < 2) continue;
    const D = offs.length;
    const f = Array.from({ length: 6 }, () => (rnd() < 0.15 ? 0 : 1 + Math.floor(rnd() * Math.min(3, D))));
    if (!f.some(Boolean)) continue;
    const ctx = { D, offsets: offs, maxUnits: 1 + Math.floor(rnd() * 6), load: Array.from({ length: 6 }, () => 2 + rnd() * 30), free: 5 + rnd() * 50, w: rnd() < 0.3 ? [2, 1, 1, 1, 1, 1] : [1, 1, 1, 1, 1, 1] };
    const a = I.bestDays(f, ctx), b = brute(f, ctx);
    n++;
    if ((a ? a.cost : Infinity) !== b.cost && Math.abs((a ? a.cost : 0) - b.cost) > 1e-6) costBad++;
    if (a && Math.abs(I.maskCost(a.days, ctx) - a.cost) > 1e-6) maskBad++;
    if (I.countSplits(f, D, ctx.maxUnits, ctx.w) !== b.count) countBad++;
  }
  check(`branch and bound finds brute force's best split (${n} random weeks of 2 to 4 days)`, costBad === 0 && maskBad === 0, { costBad, maskBad });
  check('the count of splits matches brute force', countBad === 0, countBad);
  const p = Object.assign(B.defaultProfile(), { goals: ['abs', 'arms'], days: 4, minutes: 45, startDay: D0 });
  const sp = O.split(p, B.programFor(p));
  check('a split counts every arrangement it compared, and uses every training day', sp.considered > 1000 && sp.days.length === 4 && sp.days.every((d) => d.units.length), { considered: sp.considered, days: sp.days });
  O.clearCache();
  const again = O.split(p, B.programFor(p));
  check('the same answers give the same split (ties break the same way)', JSON.stringify(again.days) === JSON.stringify(sp.days));
  check('the best fit is the best whole plan: it scores at least as well as each classic split tried', !sp.scores || sp.scores.every((x) => x.score == null || x.score <= Math.max(...sp.scores.map((y) => y.score || 0)) + 1e-9) && (!sp.scores || sp.scores.some((x) => x.label === sp.label)), sp.scores);
  // Every unit that can be trained appears; a day never holds more than the time allows.
  const tight = Object.assign({}, p, { minutes: 15, days: 6 });
  const st = O.split(tight, B.programFor(tight));
  check('every trainable unit is in the week, even with short sessions', O.UNITS.every((u) => st.days.some((d) => d.units.includes(u))), st.days.map((d) => d.units.join('+')));
  const simple = Object.assign({}, p, { complexity: 2, minutes: 45 });
  const ss = O.split(simple, B.programFor(simple));
  check('simpler sessions (4 exercises) never put more units on a day than they hold', ss.days.every((d) => d.units.reduce((a, u) => a + (u === 'arms' ? 2 : 1), 0) <= 4 || ss.parity), ss.days.map((d) => d.units.join('+')));
  const ppl = O.split(Object.assign({}, p, { planTweaks: { split: 'ppl' }, days: 3 }), B.programFor(Object.assign({}, p, { days: 3 })));
  check('a split tweak gives that shape (push, pull and legs)', ppl.label === 'ppl' && ppl.kind === 'ppl', ppl.days.map((d) => d.units.join('+')));
}

/* ------------------------------------------------------------------ the week's sets */
section('Week plan: sets given out by what they are worth');
{
  const S = person({ goals: ['chest', 'back'], days: 4, minutes: 45, equipment: Object.assign({}, HOUSE, { db: [10, 20, 30] }) });
  B.calendar(S, D0 + 14);
  const wp = O.weekPlan(S, D0 + 14, { phase: { mult: 1, onramp: false, deload: false } });
  const pg = wp.perGroup;
  check('weekly sets stay within each group\'s cap', B.GROUPS.every((g) => pg[g].aim + pg[g].extras <= pg[g].cap), pg);
  check('every group that can be trained reaches its weekly minimum (counting half for bigger moves that help)', B.GROUPS.every((g) => !pg[g].trainable || pg[g].effective >= pg[g].floor), B.GROUPS.map((g) => `${g} ${pg[g].effective}/${pg[g].floor}`));
  check('with time to spare, every group reaches its target', B.GROUPS.every((g) => !pg[g].trainable || pg[g].aim >= pg[g].target), B.GROUPS.map((g) => `${g} ${pg[g].aim}/${pg[g].target}`));
  check('the top goals get the most sets', pg.chest.aim >= pg.shoulders.aim && pg.back.aim >= pg.shoulders.aim && pg.chest.aim >= pg.biceps.aim, B.GROUPS.map((g) => `${g} ${pg[g].aim}`));
  check('a full week with time to spare goes past the target, up to the boosted target', B.GROUPS.some((g) => pg[g].aim > pg[g].target) && B.GROUPS.every((g) => pg[g].aim <= Math.max(pg[g].boosted, pg[g].floor)), B.GROUPS.map((g) => `${g} ${pg[g].aim}/${pg[g].target}/${pg[g].boosted}`));
  const per = {};
  for (const d of wp.days) for (const [g, n] of Object.entries(d.groupSets)) (per[g] = per[g] || []).push(n);
  check('a group\'s sets are spread over its days (no day more than 2 apart)', Object.values(per).every((a) => Math.max(...a) - Math.min(...a) <= 2), per);
  check('each day lists its slots: group, exercises, sets, priority and the protected share', wp.days.every((d) => d.slots.every((sl) => sl.group && sl.fams.length && sl.sets > 0 && sl.pri != null && sl.protect <= sl.sets)));
  const onr = O.weekPlan(S, D0 + 14, { phase: { mult: 0.7, onramp: true, deload: false } });
  const total = (w) => B.GROUPS.reduce((a, g) => a + w.perGroup[g].aim, 0);
  check(`an easing-in week is lighter than a full one (${total(onr)} of ${total(wp)} sets)`, total(onr) < total(wp) * 0.85, { onramp: total(onr), full: total(wp) });
  // Short on time: the minimums first.
  const T = person({ goals: ['abs', 'arms'], days: 3, minutes: 15 });
  const tw = O.weekPlan(T, D0 + 14, { phase: { mult: 1, onramp: false, deload: false } });
  check('with 15-minute sessions every group still gets 2 effective sets', B.GROUPS.every((g) => !tw.perGroup[g].trainable || tw.perGroup[g].effective >= 2), B.GROUPS.map((g) => `${g} ${tw.perGroup[g].effective}`));
  // The rest of the week is planned round what's been done.
  const R = person({ goals: ['abs', 'arms'], days: 4, minutes: 30 });
  const before = O.weekPlan(R, D0);
  const first = before.days[0];
  R.log.push({ type: 'workout', day: D0 + first.offset, tpl: first.tpl, checkedIn: true, pct: 1, items: [{ kind: 'move', group: 'biceps', fam: 'curl', moveId: 'curl_std', sets: [0, 1, 2, 3, 4, 5].map((k) => ({ set: k, amount: 10 })) }] });
  const after = O.weekPlan(R, D0);
  check('a workout done counts as done: the week plans the rest round its sets', after.days[0].groupSets.biceps === 6 && after.perGroup.biceps.aim <= Math.max(after.perGroup.biceps.boosted, 6), { done: after.days[0].groupSets, aim: after.perGroup.biceps });
  // The plan's times are the sessions' own: a day's sets are measured on the session they make (two
  // sets of legs can be two exercises, each with its setting up), so the fit has no need to cut the
  // floor's share. Ten-minute days at the gym, six a week.
  const G10 = person({ goals: ['arms', 'chest', 'legs', 'abs'], experience: '3plus', days: 6, minutes: 10, where: 'gym', gym: Object.assign(B.gymPreset('basic', 'kg'), { dbMax: 0 }), careful: ['elbow'], gentle: true, age: 13, conditions: ['ra'], floorOk: false, focus: ['rearDelts', 'glutes'] });
  for (let w = 0; w < 2; w++) G10.log.push({ type: 'workout', day: D0 + w * 7 + 6, tpl: 0, title: 'Workout', items: [], checkedIn: true, pct: 1, planned: 1, doneSets: 1 });
  const gcal = B.calendar(G10, D0 + 14);
  const gwp = O.weekPlan(G10, D0 + 14, { phase: gcal.weeks[D0 + 14].phase });
  const cut = [];
  for (const x of gcal.weeks[D0 + 14].sessions) {
    // (1.16: a six-day week for muscle holds one day of another kind, which has no sets to keep.)
    if (GH.kinds.owns(x.tpl)) continue;
    const sx = B.buildSession(G10, x.day, x.tpl, { cal: gcal, noReadiness: true });
    const dp = gwp.days.find((d) => d.tpl === x.tpl);
    for (const [g, n] of Object.entries(dp.protect)) { const got = sx.items.filter((it) => !it.skill && it.group === g).reduce((q, it) => q + it.sets, 0); if (got < n) cut.push(`${B.dayStr(x.day)} ${g} ${got} < ${n}`); }
  }
  check('ten-minute sessions keep the floor\'s share of their planned sets', !cut.length, cut);
  // Too little time for 2 sets of every group: they take turns, what last week's workouts left
  // short coming first, so two weeks in a row train them all.
  const Tn = person({ goals: ['abs', 'arms', 'chest', 'legs', 'back'], days: 2, minutes: 10, equipment: Object.assign({}, HOUSE, { db: [10, 20] }) });
  for (let w = 0; w < 2; w++) Tn.log.push({ type: 'workout', day: D0 + w * 7 + 6, tpl: 0, title: 'Workout', items: [], checkedIn: true, pct: 1, planned: 1, doneSets: 1 });
  const effOf = (sessions) => { const e = Object.fromEntries(B.GROUPS.map((g) => [g, 0])); for (const sx of sessions) for (const it of sx.items.concat(sx.extras || [])) { if (it.skill || !B.GROUPS.includes(it.group)) continue; e[it.group] += it.sets; for (const h of new Set((M.MOVES[it.moveId].muscles || []).map((mu) => B.MUSCLE_GROUP[mu]).filter((h2) => h2 && h2 !== it.group))) e[h] += 0.5 * it.sets; } return e; };
  const weekOf = (S, ws) => { const c = B.calendar(S, ws); return c.weeks[ws].sessions.filter((x) => !x.dropped && x.day != null).map((x) => B.buildSession(S, x.day, x.tpl, { cal: c, noReadiness: true })); };
  const w3 = weekOf(Tn, D0 + 14);
  const turnPlan = O.weekPlan(Tn, D0 + 14);
  for (const sx of w3) {
    const items = sx.items.concat(sx.extras || []).map((it) => ({ fam: it.fam, moveId: it.moveId, kind: it.kind, group: it.group, sets: Array.from({ length: it.sets || 1 }, (_, i) => ({ set: i + 1, amount: it.target })) }));
    Tn.log.push({ type: 'workout', day: sx.day, tpl: sx.tpl, title: sx.title, items, checkedIn: true, pct: 1, planned: 1, doneSets: items.reduce((q, it) => q + it.sets.length, 0) });
  }
  const e3 = effOf(w3), e4 = effOf(weekOf(Tn, D0 + 21));
  const left3 = B.GROUPS.filter((g) => turnPlan.perGroup[g].trainable && e3[g] < 2);
  check('too little time for every group: next week trains first what this week left short', turnPlan.parity && left3.length > 0 && left3.filter((g) => e3[g] + e4[g] >= 2).length >= Math.min(left3.length, 2), { left3, e3, e4 });
  // No planned day goes without sets because of what's round them: a left vs right test waits for
  // another day, the parts round the sets shrink, then a planned finisher goes.
  const empty = [];
  for (const minutes of [10, 15]) {
    for (const goals of [['fat', 'consistency'], ['endurance', 'strength', 'mobility', 'fat'], ['abs', 'arms']]) {
      const S = person({ goals, days: 5, minutes, age: 25, conditions: ['hands'], lead: { arm: 'L', leg: 'R' }, where: 'gym', gym: B.gymPreset('small', 'lb') });
      for (const ws of [D0, D0 + 14]) for (const d of O.weekPlan(S, ws).days) if (!Object.keys(d.groupSets).length) empty.push(`${minutes} min ${goals.join('+')} ${B.dayStr(d.day)}`);
    }
  }
  check('no planned day is left without sets by its test, warm-up or finisher', !empty.length, empty.slice(0, 4));
}

/* ------------------------------------------------------------------ fitting sessions */
section('Fitting sessions to their time');
{
  let over = 0, n = 0, low = 0, big = 0, mainShort = 0;
  const examples = [];
  for (const minutes of [10, 15, 20, 30, 45, 60]) {
    for (const goals of [['abs', 'arms'], ['strength'], ['fat'], ['mobility', 'back']]) {
      for (const extra of [{}, { age: 72, conditions: ['balance'] }, { where: 'gym', gym: B.gymPreset('full', 'lb') }]) {
        const S = person(Object.assign({ goals, days: 3, minutes }, extra));
        const cal = B.calendar(S, D0);
        for (const x of cal.weeks[D0].sessions) {
          const s = B.buildSession(S, x.day, x.tpl, { cal });
          const est = B.estimate(S, s);
          n++;
          if (est > minutes + 0.5) { over++; if (examples.length < 3) examples.push(`${minutes} min: ${est.toFixed(1)}`); }
          if (minutes >= 20) { big++; if (est < 0.8 * minutes) low++; }
          if (!s.light && s.items.filter((it) => !it.skill).length < (minutes >= 15 ? 2 : 1)) mainShort++;
        }
      }
    }
  }
  check(`no session runs over its time by more than 30 s (${n} sessions, 10 to 60 minutes)`, over === 0, examples);
  check(`sessions of 20 minutes or more are filled to at least 80% (${big - low} of ${big})`, low <= big * 0.05, low);
  check('at least 2 main exercises from 15 minutes (1 below)', mainShort === 0, mainShort);
  // An hour's session in someone's first, easier week: the sets don't fill it, so it goes on with an
  // easy cardio block and stretches.
  const S = person({ goals: ['abs', 'arms'], days: 3, minutes: 60, experience: 'never', recentActivity: 'none' });
  const cal = B.calendar(S, D0);
  const s = B.buildSession(S, D0, cal.weeks[D0].sessions[0].tpl, { cal });
  check('a long session ends with an easy cardio block and stretches when the sets are done', s.mobility.some((mb) => mb.cardio) && s.mobility.some((mb) => !mb.cardio) && B.estimate(S, s) >= 0.92 * 60 - 0.5, s.mobility.map((m) => `${m.moveId}:${m.target}`));
  // With more experience and the same hour, sets take most of it.
  const X = person({ goals: ['abs', 'arms'], days: 3, minutes: 60, experience: '3plus', recentActivity: 'regular' });
  const xc = B.calendar(X, D0);
  const xs = B.buildSession(X, D0, xc.weeks[D0].sessions[0].tpl, { cal: xc });
  const setMin = (x) => B.estimate(X, Object.assign({}, x, { warmup: [], mobility: [], finisher: null, tests: [], extras: [] }));
  check('with experience and a full week, sets take most of an hour', setMin(xs) >= 0.6 * 60 && B.estimate(X, xs) >= 0.92 * 60 - 0.5, setMin(xs).toFixed(1));
  // Short on time: 12 to 13.5 minutes, priority work.
  const shorts = cal.weeks[D0].sessions.map((x) => B.buildSession(S, x.day, x.tpl, { short: true, cal }));
  check('short sessions run 12 to 13.5 minutes', shorts.every((x) => B.estimate(S, x) >= 11.5 && B.estimate(S, x) <= 13.5), shorts.map((x) => B.estimate(S, x).toFixed(1)));
  // The cap: a senior's mandatory parts first shrink, sets stay.
  const old = person({ goals: ['abs', 'arms'], days: 2, minutes: 10, age: 80, conditions: ['balance'] });
  const oc = B.calendar(old, D0);
  const os = B.buildSession(old, D0 + oc.weeks[D0].sessions[0].day - D0, oc.weeks[D0].sessions[0].tpl, { cal: oc });
  check('a 10-minute session with balance practice keeps a main exercise and fits the time', os.items.some((it) => !it.skill) && B.estimate(old, os) <= 10.5, os.items.map((it) => `${it.moveId}×${it.sets}`));
  // A bad night: one less set per exercise, and no extra sets put back.
  const P = person({ goals: ['chest'], days: 3, minutes: 45 });
  const pc = B.calendar(P, D0);
  const day = pc.weeks[D0].sessions[0].day;
  const plain = B.buildSession(P, day, pc.weeks[D0].sessions[0].tpl, { cal: pc });
  P.sleepChip[day] = '<5';
  const tired = B.buildSession(P, day, pc.weeks[D0].sessions[0].tpl, { cal: pc });
  const sets = (x) => x.items.reduce((a, it) => a + (it.skill ? 0 : it.sets), 0);
  check('after a bad night the session has fewer sets and no finisher is added', sets(tired) < sets(plain) && !tired.finisher, { plain: sets(plain), tired: sets(tired) });
}

/* ------------------------------------------------------------------ rests */
// 1.13: sets come before rest. A session short of time loses the extra rest from 50 first; one with
// time to spare gives what's done on its own at 60 s 90 s (right after the sets with a muscle goal,
// after the finisher and cool-down otherwise), and supersets keep 60.
section('Rests: sets first, then 90 s on its own when there\'s time');
{
  const main = (it) => !it.skill && it.kind === 'move';
  // A day's session as realized (before it's fitted), and fitted to a budget of our choosing.
  const day0 = (p) => {
    const S = person(p);
    const cal = B.calendar(S, D0);
    const x = cal.weeks[D0].sessions[0];
    const phase = cal.weeks[D0].phase;
    const dp = O.dayPlan(S, D0, x.tpl, { phase, stamp: B.stateStamp(S) });
    const raw = () => B.realize(S, x.day, dp, { phase, finisher: !!dp.finisher });
    const fitTo = (budget) => { const r = raw(); O.fit(S, r.session, { dp, ready: r.ready, phase, budget }); return r.session; };
    return { S, raw, fitTo };
  };
  const setsOf = (s) => s.items.filter(main).map((it) => `${it.moveId}×${it.sets}`).join(' ');
  // A 70-year-old: 30 s more rest after every set, from src/access.js.
  const old = day0({ age: 70, goals: ['legs', 'back'], days: 3, minutes: 40 }); // (40: from 60, muscles that aren't goals come twice a week, so a 30-minute day is one set of each)
  const r0 = old.raw().session;
  const est0 = B.estimate(old.S, r0);
  const bare = JSON.parse(JSON.stringify(r0));
  for (const it of bare.items.concat(bare.extras)) if (it.agePlus) { it.rest -= it.agePlus; it.agePlus = 0; }
  const plusMin = est0 - B.estimate(old.S, bare);
  check('from 65 each exercise carries 30 s of extra rest, marked as such', plusMin > 2 && r0.items.filter(main).every((it) => it.agePlus === 30), { plusMin, rests: r0.items.map((it) => `${it.moveId}@${it.rest}+${it.agePlus}`) });
  // Short of time by less than the extra rest takes: it goes, the sets stay.
  const a = old.fitTo(est0 - plusMin / 2 - 0.5);
  check('short of time, the extra rest goes first and every set stays', setsOf(a) === setsOf(r0) && a.items.filter(main).some((it) => !it.agePlus) && B.estimate(old.S, a) <= est0 - plusMin / 2 + 1e-6, { before: setsOf(r0), after: setsOf(a), est: B.estimate(old.S, a) });
  // Shorter still: sets go too, and no longer rest comes back in their place.
  const b2 = old.fitTo(est0 - plusMin - 3);
  check('shorter still: sets go too, and the extra rest stays off', b2.items.filter(main).every((it) => !it.agePlus) && b2.items.filter(main).reduce((n, it) => n + it.sets, 0) < r0.items.filter(main).reduce((n, it) => n + it.sets, 0) && B.estimate(old.S, b2) <= est0 - plusMin - 2.5 + 1e-6, setsOf(b2));
  // Time to spare: the extra rest is back, and what's done on its own rests 90 s plus it.
  const c2 = old.fitTo(est0 + 12);
  const solo = c2.items.filter((it) => main(it) && !it.superset);
  check('with time to spare it\'s back, and what\'s on its own at 60 rests 90 s (plus the 30)', c2.items.filter(main).every((it) => it.agePlus === 30) && solo.length > 0 && solo.every((it) => it.rest >= 120) && c2.items.filter((it) => it.superset).every((it) => it.rest === 90) && B.estimate(old.S, c2) <= est0 + 12 + 1e-6, c2.items.map((it) => `${it.moveId}@${it.rest}${it.superset ? '/' + it.superset : ''}`));

  // Which comes first as the time grows: 90 s on its own, or a cool-down. (Room for more sets is
  // filled before either, so the budgets run past it.)
  const order = (p) => {
    const d = day0(p);
    const e = B.estimate(d.S, d.raw().session);
    const at60 = new Set(d.raw().session.items.filter((it) => main(it) && it.rest === 60).map((it) => it.moveId));
    const seen = { restFirst: false, coolFirst: false, over: 0 };
    for (let k = 0; k <= 40; k++) {
      const s = d.fitTo(e + k / 2);
      const rested = s.items.some((it) => main(it) && !it.superset && it.rest === 90 && at60.has(it.moveId));
      const cool = s.mobility.some((mb) => !mb.cardio);
      if (rested && !cool) seen.restFirst = true;
      if (cool && !rested) seen.coolFirst = true;
      if (B.estimate(d.S, s) > e + k / 2 + 1e-6) seen.over++;
    }
    return seen;
  };
  const sz = order({ age: 35, goals: ['arms', 'chest'], days: 3, minutes: 45, prefs: { supersets: false } });
  check('a muscle goal: 90 s on its own comes before a cool-down, never past the time', sz.restFirst && !sz.coolFirst && !sz.over, sz);
  const ot = order({ age: 35, goals: ['consistency'], days: 3, minutes: 45, prefs: { supersets: false } });
  check('another goal: the cool-down comes first, then 90 s on its own', ot.coolFirst && !ot.restFirst && !ot.over, ot);
  const other = day0({ age: 35, goals: ['consistency'], days: 3, minutes: 45, prefs: { supersets: false } });
  const o2 = other.fitTo(B.estimate(other.S, other.raw().session) + 15);
  // (1.15: but an arm exercise done one arm at a time keeps 30 s: each arm rests through the other's set.)
  check('and with time to spare, everything done on its own rests 90 s or more', o2.items.filter((it) => main(it) && !it.superset && !(it.uni && ['biceps', 'triceps'].includes(it.group))).every((it) => it.rest >= 90), o2.items.map((it) => `${it.moveId}@${it.rest}`));
  // Supersets keep 60 s whatever the time.
  const pairs = day0({ age: 35, goals: ['arms', 'chest'], days: 3, minutes: 45 });
  const p1 = pairs.fitTo(B.estimate(pairs.S, pairs.raw().session) + 10);
  check('inside supersets it stays 60 s', p1.items.some((it) => it.superset) && p1.items.filter((it) => it.superset).every((it) => it.rest === 60), p1.items.map((it) => `${it.moveId}@${it.rest}${it.superset ? '/' + it.superset : ''}`));
  // A rest picked in Settings or a plan tweak is left as it is.
  const fixed = day0({ age: 70, goals: ['legs', 'back'], days: 3, minutes: 30, prefs: { rest: 60 } });
  const f1 = fixed.fitTo(B.estimate(fixed.S, fixed.raw().session) + 12);
  check('a rest you picked stays as you picked it', f1.items.filter((it) => main(it)).every((it) => it.rest === 60), f1.items.map((it) => `${it.moveId}@${it.rest}`));
}

/* ------------------------------------------------------------------ the score */
section('The score');
{
  check('the six parts weigh 1 in all', Math.abs(Object.values(O.PARTS).reduce((a, b) => a + b, 0) - 1) < 1e-9, O.PARTS);
  const S = person({ goals: ['legs', 'chest'], days: 4, minutes: 40 });
  const sc = O.score(S, D0 + 7);
  check('a built week scores between 0 and 1, every part too, and keeps every rule', sc.score > 0.7 && sc.score <= 1 && Object.values(sc.parts).every((v) => v >= 0 && v <= 1) && sc.feasible, sc);
  const wp = O.weekPlan(S, D0 + 7);
  const bad = B.buildSession(S, wp.days[0].day, wp.days[0].tpl, {});
  bad.items.push(Object.assign({}, bad.items[0], { moveId: 'bench_bb', name: 'Bench press', sets: 3 }));
  const r = I.scoreBuilt(S, wp, [bad]);
  check('the hard rules catch a move the kit can\'t do', !r.feasible && r.violations.some((v) => v.kind === 'kit'), r.violations);
  check('time fit: 85% to 100% of the time is full marks, over it loses fast', I.timeFit(0.9) === 1 && I.timeFit(1) === 1 && I.timeFit(0.5) < 0.6 && I.timeFit(1.3) < 0.1);
}

/* ------------------------------------------------------------------ plan tweaks */
section('Plan tweaks');
{
  check('TWEAKS lists what a tweak can change', O.TWEAKS.split.join() === 'auto,full_body,upper_lower,ppl' && O.TWEAKS.rest.join() === 'auto,60,90,120' && O.TWEAKS.sets.min === -3 && O.TWEAKS.sets.max === 3 && O.TWEAKS.finisher.length === 3 && O.TWEAKS.mobility.length === 3);
  const junk = O.normTweaks({ sets: { chest: 9, legs: 'x', nope: 2, __proto__: { abs: 3 } }, swaps: { push: 'push_knee', squat: 'no_such_move', constructor: 'push_std' }, split: 'bro', rest: '120', finisher: 'maybe', avoid: ['fin_burpee', 'fin_burpee', 'zzz', 7] });
  check('unknown fields and values are dropped, numbers clamped', JSON.stringify(junk) === JSON.stringify({ sets: { chest: 3 }, swaps: { push: 'push_knee' }, split: 'auto', rest: 120, finisher: 'auto', mobility: 'auto', avoid: ['fin_burpee'] }), junk);
  const S = person({ goals: ['abs', 'arms'], days: 4, minutes: 40, experience: '1to3', recentActivity: 'regular' });
  const was = JSON.stringify(S);
  const r = O.applyTweaks(S, { sets: { chest: 2 } }, D0);
  check('applyTweaks tries them on a copy: the state is unchanged', JSON.stringify(S) === was);
  check('it says what changes, in plain words', r.ok && r.diff.some((l) => /^Chest: \d+ sets a week \(was \d+\)\.$/.test(l)) && r.reasons.length && r.diff.concat(r.reasons).every(noDash), r);
  check('more chest sets a week means more chest sets', r.after.perGroup.chest.sets > r.before.perGroup.chest.sets, [r.before.perGroup.chest, r.after.perGroup.chest]);
  const r2 = O.applyTweaks(Object.assign({}, S, { profile: Object.assign({}, S.profile, { planTweaks: r.tweaks }) }), { rest: 120 }, D0);
  check('tweaks merge onto the ones in force, and the merged ones come back to save', r2.tweaks.sets.chest === 2 && r2.tweaks.rest === 120 && r2.diff.some((l) => /Rest between sets: 2 minutes \(was automatic\)/.test(l)), r2.diff);
  // Saving them changes the plan.
  S.profile.planTweaks = r2.tweaks;
  const cal = B.calendar(S, D0 + 7);
  const week = cal.weeks[D0 + 7].sessions.map((x) => B.buildSession(S, x.day, x.tpl, { cal }));
  check('a rest tweak sets the rest after every set', week.every((s) => s.items.filter((it) => !it.skill && !it.superset).every((it) => it.rest === 120)));
  // Avoid and swap.
  const T = person({ goals: ['abs', 'arms'], days: 3, minutes: 30, equipment: Object.assign({}, HOUSE, { db: [10, 20] }) });
  const c0 = B.calendar(T, D0 + 7);
  const curls = c0.weeks[D0 + 7].sessions.map((x) => B.buildSession(T, x.day, x.tpl, { cal: c0 })).flatMap((s) => s.items).filter((it) => it.fam === 'curl');
  const usual = curls[0] && curls[0].moveId;
  T.profile.planTweaks = { avoid: [usual] };
  const c1 = B.calendar(T, D0 + 7);
  const all1 = c1.weeks[D0 + 7].sessions.map((x) => B.buildSession(T, x.day, x.tpl, { cal: c1 })).flatMap((s) => s.items);
  check('a move left out never comes up', usual && !all1.some((it) => it.moveId === usual) && all1.some((it) => it.group === 'biceps'), { usual, now: all1.filter((it) => it.group === 'biceps').map((it) => it.moveId) });
  T.profile.planTweaks = { swaps: { curl: 'curl_hammer' } };
  const c2 = B.calendar(T, D0 + 7);
  const s2 = c2.weeks[D0 + 7].sessions.map((x) => B.buildSession(T, x.day, x.tpl, { cal: c2 }));
  const pinned = s2.flatMap((s) => s.items).filter((it) => it.fam === 'curl');
  check('a swapped move is used for its ladder', pinned.length && pinned.every((it) => it.moveId === 'curl_hammer' && it.pinned), pinned.map((it) => it.moveId));
  // Done with reps to spare, the pinned move's reps go up on its ladder.
  const day = c2.weeks[D0 + 7].sessions.find((x) => s2[c2.weeks[D0 + 7].sessions.indexOf(x)].items.some((it) => it.fam === 'curl')).day;
  B.startWorkout(T, day, { now: day * B.DAY_MS + 18 * 3600000 });
  for (let g = 0; T.active && T.active.idx < T.active.steps.length && g < 400; g++) { const st = T.active.steps[T.active.idx]; B.completeStep(T, st.kind === 'test' ? { value: 12 } : {}); if (st.askRir) B.setRir(T, st.item, '3'); }
  B.finishWorkout(T, { rating: 'right', now: day * B.DAY_MS + 19 * 3600000 });
  check('a pinned move progresses on its own ladder', T.prog.curl.rung === 'curl_hammer' && T.prog.curl.reps > M.MOVES.curl_hammer.start, T.prog.curl);
  // Finisher off and cool-down on.
  const F = person({ goals: ['fat'], days: 3, minutes: 30 });
  F.profile.planTweaks = { finisher: 'off', mobility: 'on' };
  const cf = B.calendar(F, D0 + 7);
  const fs = cf.weeks[D0 + 7].sessions.map((x) => B.buildSession(F, x.day, x.tpl, { cal: cf }));
  check('finisher off means none, even for a fat-loss goal; mobility on means a cool-down every session', fs.every((s) => !s.finisher && s.mobility.some((m) => !m.cardio)), fs.map((s) => [!!s.finisher, s.mobility.length]));
  // A tweak that makes the plan worse isn't ok.
  const W = person({ goals: ['legs', 'back'], days: 6, minutes: 30 });
  const worse = O.applyTweaks(W, { split: 'full_body' }, D0);
  check('a tweak that lowers the score by more than 0.03 isn\'t ok, and says why', worse.after.score >= worse.before.score - 0.03 ? worse.ok : !worse.ok && worse.reasons.some((l) => /score lower/.test(l)), { before: worse.before.score, after: worse.after.score, reasons: worse.reasons });
  const longer = O.applyTweaks(W, { minutes: 45 }, D0);
  check('minutes can be tried too', longer.diff.some((l) => /Sessions of 45 minutes \(was 30\)/.test(l)), longer.diff);
}

/* ------------------------------------------------------------------ explanations */
section('Why this plan');
{
  const S = person({ goals: ['abs', 'arms'], days: 4, minutes: 45 });
  const ex = O.explain(S, D0);
  const wp = O.weekPlan(S, D0);
  check('explain: a headline, the week, today\'s session, reasons, the parts and how many splits were compared',
    /4 workouts a week, about 45 minutes each, built around your arms and abs/.test(ex.headline) && ex.week.length === 4 && ex.today && ex.today.items.length >= 2 && ex.reasons.length >= 3 && ex.considered === wp.considered && Object.keys(ex.parts).length === 6, ex);
  check('the reasons are plain sentences', ex.reasons.every((l) => /^[A-Z].*[.]$/.test(l) && noDash(l) && l.length < 220), ex.reasons);
  const fresh = O.explainProfile({ goals: ['legs'], days: 3, minutes: 30, equipment: HOUSE }, D0);
  check('explainProfile works from set-up\'s answers alone', fresh.week.length === 3 && fresh.today && fresh.reasons.length >= 2 && fresh.considered >= 1, fresh);
  // 1.13: a healthy weekly dose. Under about 30 minutes of strength work a week, the plan says so
  // once, with the fix, and stays as it is (Momma et al. 2022).
  const dose = (r) => r.filter((l) => /minutes of strength work a week/.test(l));
  const twoTen = O.explainProfile({ goals: ['abs', 'arms'], days: 2, minutes: 10, equipment: HOUSE }, D0);
  check('two sessions of 10 minutes: one line says it\'s 20 minutes a week, with the fix', dose(twoTen.reasons).length === 1 && /^Your plan has 20 minutes of strength work a week\. .*30 to 60 minutes a week, so a third short session or longer ones would help\.$/.test(dose(twoTen.reasons)[0]), twoTen.reasons);
  check('it comes right after the split, so set-up shows it too (its first three reasons)', twoTen.reasons.indexOf(dose(twoTen.reasons)[0]) === 1, twoTen.reasons);
  check('and it\'s a plain sentence like the rest', dose(twoTen.reasons).every((l) => /^[A-Z].*[.]$/.test(l) && noDash(l) && l.length < 220));
  check('30 minutes a week or more (2 of 15, 3 of 10, 4 of 45): no line', [[2, 15], [3, 10], [4, 45]].every(([days, minutes]) => !dose(O.explainProfile({ goals: ['abs', 'arms'], days, minutes, equipment: HOUSE }, D0).reasons).length));
  const T2 = person({ goals: ['strength', 'chest'], days: 2, minutes: 10 });
  const plain2 = O.weekPlan(T2, D0 + 7);
  check('the plan isn\'t shrunk or blocked for it: the week is planned as before', O.explain(T2, D0 + 7).reasons.some((l) => /20 minutes of strength work/.test(l)) && plain2.days.length === 2 && plain2.days.every((d) => d.budget === 10), plain2.days.map((d) => [d.budget, d.planned]));
  const alt = O.alternatives(S, D0 + 7);
  check('alternatives: the best fit and the three classic splits, best first, the one in use marked', alt.length === 4 && alt.every((a, i) => i === 0 || a.score <= alt[i - 1].score) && alt.filter((a) => a.current).length === 1 && alt.some((a) => a.split === 'ppl'), alt.map((a) => `${a.split} ${a.score}`));
  check('the best fit scores at least as well as every classic split', alt.find((a) => a.split === 'auto').score >= Math.max(...alt.map((a) => a.score)) - 0.01, alt.map((a) => `${a.split} ${a.score}`));
}

/* ------------------------------------------------------------------ the engine epoch */
section('Engine epoch: weeks before 1.6 replay as they were');
{
  const S = person({ goals: ['abs', 'arms', 'chest', 'legs'], days: 4, minutes: 25 });
  delete S.engineFrom;
  // A 1.5 state: no engineFrom. The migration sets it to the week after the one it's loaded in.
  const real = Date.now;
  Date.now = () => (D0 + 9) * B.DAY_MS + 12 * 3600000;
  for (const fn of GH.migrations || []) fn(S);
  Date.now = real;
  check('the migration starts the engine the week after it first runs', S.engineFrom === D0 + 14, S.engineFrom);
  const once = S.engineFrom;
  for (const fn of GH.migrations || []) fn(S);
  check('and only once', S.engineFrom === once);
  const p2 = Object.assign({}, S.profile, { minutes: 25 });
  const prog = B.programFor(p2);
  const v1 = B.templateV1(p2, prog);
  const cal = B.calendar(S, D0 + 21);
  const units = (ws) => cal.weeks[ws].sessions.map((x) => x.units.join('+')).join(' | ');
  check('weeks before it keep 1.5\'s split', units(D0) === v1.map((t) => t.units.join('+')).join(' | ') && units(D0 + 7) === units(D0), { v1: v1.map((t) => t.units.join('+')), w1: units(D0) });
  check('weeks from it use the optimizer\'s', units(D0 + 14) === O.template(p2, prog).map((t) => t.units.join('+')).join(' | '), units(D0 + 14));
  const legacy = O.weekPlan(S, D0 + 7);
  check('an old week keeps 1.5\'s sets, and its sessions are fitted to the time', legacy.legacy && B.buildSession(S, D0 + 7 + legacy.days[0].offset, 0, {}).estimateMin <= 26);
  check('a new state plans every week with the engine', person({}).engineFrom === B.weekStart(D0));
}

/* ------------------------------------------------------------------ 1.13's rules epoch */
section('Rules epoch: weeks before 1.13\'s rules replay as they were');
{
  // What 1.12 planned for these people (the same history, built day by day): each session's units
  // and moves, the logged ones as done and the rest as planned (! fast on the way up, ~ a skill).
  const HOME = { db: [], kb: [], ball: false, ballLb: null, ballSlam: false, band: false, bar: false, chair: true, wall: true, towel: true, table: false, door: false };
  const PEOPLE = {
    osteo65: { age: 65, conditions: ['osteo'], goals: ['strength', 'consistency'], days: 3, minutes: 45, equipment: Object.assign({}, HOME, { db: [5, 10, 15], band: true, door: true }) },
    gym62: { age: 62, goals: ['legs', 'back'], days: 4, minutes: 60, where: 'gym', gym: B.gymPreset('full', 'kg'), units: 'kg', weightKg: 80, equipment: HOME },
    balance78: { age: 78, conditions: ['balance'], goals: ['consistency'], days: 3, minutes: 40, equipment: HOME },
    arms70: { age: 70, goals: ['abs', 'arms'], days: 2, minutes: 50, equipment: Object.assign({}, HOME, { kb: [12] }) },
    // (Where the fit's top-up for a group short of 2 sets goes changed with 1.13's rules: this
    // person's Monday would gain a seated brace without the epoch.)
    seated76: { age: 76, conditions: ['seated'], goals: ['strength'], experience: 'onoff', recentActivity: 'none', days: 2, minutes: 20, where: 'gym', gym: B.gymPreset('full', 'kg'), units: 'kg', weightKg: 75, equipment: HOME },
  };
  const V112 = {
    osteo65: { '2026-09-14': ['09-14 chest+legs+back+arms+shoulders+abs: bal_tandem_wall push_wall row_db sq_sts_power curl_hammer hg_deadlift tri_skull rear_towel press_db ab_deadbug', '09-16 chest+legs+back+arms+shoulders+abs: bal_tandem_wall push_wall row_db sq_sts curl_hammer rear_towel tri_skull press_db side_knee', '09-18 chest+legs+back+arms+abs: bal_tandem_wall get_halfkneel push_wall row_db sq_sts curl_hammer ham_walkout tri_skull co_wall_plank'], '2026-09-21': ['09-21 chest+legs+back+arms+shoulders+abs: bal_tandem_wall push_wall row_db sq_sts_power curl_hammer gl_bridge rear_towel tri_skull press_db side_knee', '09-23 chest+legs+back+arms+shoulders+abs: bal_tandem_wall push_wall row_db sq_sts curl_hammer tri_skull press_db co_wall_plank', '09-25 chest+legs+back+arms+abs: bal_tandem_wall get_halfkneel push_wall row_db sq_sts curl_hammer hg_deadlift tri_skull rear_towel ab_deadbug'], '2026-09-28': ['09-28 chest+legs+back+arms+shoulders+abs: bal_tandem_wall push_wall row_db sq_sts_power curl_hammer ham_walkout rear_towel back_birddog tri_skull co_wall_plank', '09-30 chest+legs+back+arms+shoulders+abs: bal_tandem_wall~ sq_sts curl_hammer hg_deadlift tri_skull row_db press_db ab_deadbug', '10-02 chest+legs+back+arms+abs: bal_tandem_wall~ get_halfkneel~ push_wall row_db chest_press gl_bridge sq_sts curl_hammer rear_towel tri_skull side_knee'] },
    gym62: { '2026-09-14': ['09-14 arms: bal_tandem curl_bb pushdown_cable', '09-15 legs+back+chest: squat_bb pulldown rdl_bb row_cable bench_bb', '09-17 legs+back+shoulders: bal_tandem squat_bb pulldown thrust_bb row_cable ohp_db raise_cable', '09-18 back+abs: pulldown row_cable cable_crunch side_knee'], '2026-09-21': ['09-21 arms: bal_tandem curl_bb pushdown_cable', '09-22 legs+back+chest: squat_bb pulldown thrust_bb row_cable bench_bb', '09-24 legs+back+shoulders: bal_tandem squat_bb pulldown lunge_db row_cable ohp_db raise_cable', '09-25 back+abs: pulldown row_cable cable_crunch rot_russian'], '2026-09-28': ['09-28 arms: bal_tandem curl_bb pushdown_cable', '09-29 legs+back+chest: squat_bb pulldown lunge_db row_cable calf_smith face_pull bench_bb fly_cable', '10-01 legs+back+shoulders: bal_tandem~ squat_bb pulldown rdl_bb row_cable calf_smith ohp_db raise_cable', '10-02 back+abs: pulldown row_cable cable_crunch rot_russian'] },
    // (1.16.1, at once: no head-down pike push-ups with balance trouble, so the seated arm raise stands in.
    // It works the shoulders alone, where a pike works the arms and chest too, so the third week shares its sets
    // out a little differently.)
    balance78: { '2026-09-14': ['09-14 chest+legs+back+arms+shoulders+abs: bal_tandem_wall push_wall row_door sq_sts_hands curl_towel rear_towel tri_dip_bent sh_seat_arm abl_crunch', '09-16 chest+legs+back+arms+shoulders+abs: bal_tandem_wall push_wall row_door sq_sts_hands curl_towel tri_dip_bent sh_seat_arm rot_russian', '09-18 chest+legs+back+arms+abs: bal_tandem_wall get_halfkneel push_wall row_door sq_sts_hands curl_towel ham_walkout tri_dip_bent ab_deadbug'], '2026-09-21': ['09-21 chest+legs+back+arms+shoulders+abs: bal_tandem_wall push_wall row_door sq_sts_hands curl_towel tri_dip_bent sh_seat_arm rot_russian', '09-23 chest+legs+back+arms+shoulders+abs: bal_tandem_wall push_wall row_door sq_sts_hands curl_towel rear_towel tri_dip_bent ab_deadbug', '09-25 chest+legs+back+arms+abs: bal_tandem_wall get_halfkneel push_wall row_door sq_sts_hands curl_towel hg_bridge tri_dip_bent side_knee'], '2026-09-28': ['09-28 chest+legs+back+arms+shoulders+abs: bal_tandem_wall sq_sts_hands row_door ham_walkout rear_towel back_birddog ab_deadbug rot_russian', '09-30 chest+legs+back+arms+shoulders+abs: bal_tandem_wall~ push_wall row_door sq_sts_hands curl_towel rear_towel tri_dip_bent back_birddog sh_seat_arm side_knee', '10-02 chest+legs+back+arms+abs: bal_tandem_wall~ get_halfkneel~ push_wall row_door sq_sts_hands curl_towel gl_bridge rear_towel tri_dip_bent'] },
    arms70: { '2026-09-14': ['09-14 arms+back+shoulders+abs: bal_tandem_wall curl_towel rear_towel tri_oh row_db back_birddog press_pike_incline raise_wall_iso ab_deadbug side_knee', '09-17 arms+chest+legs+abs: bal_tandem_wall get_halfkneel curl_towel sq_sts_power tri_oh hg_deadlift push_wall rot_russian'], '2026-09-21': ['09-21 arms+back+shoulders+abs: bal_tandem_wall curl_towel rear_towel tri_oh row_db back_birddog press_pike_incline raise_wall_iso rot_russian', '09-24 arms+chest+legs+abs: bal_tandem_wall get_halfkneel curl_towel sq_sts_power tri_oh gl_bridge push_wall ab_deadbug'], '2026-09-28': ['09-28 arms+back+shoulders+abs: bal_tandem_wall curl_towel rear_towel tri_oh row_db back_birddog press_pike_incline ab_deadbug rot_russian', '10-01 arms+chest+legs+abs: bal_tandem_wall~ get_halfkneel~ curl_towel sq_sts_power! tri_oh push_wall ham_walkout abl_crunch side_knee'] },
    seated76: { '2026-09-14': ['09-14 chest+arms+shoulders: bal_seat_reach press_machine curl_towel tr_self ohp_db', '09-17 legs+back+abs: bal_seat_reach leg_press pulldown hp_seat_hinge row_cable co_seat_brace'], '2026-09-21': ['09-21 chest+arms+shoulders: bal_seat_reach press_machine curl_towel tr_self ohp_db sh_seat_arm', '09-24 legs+back+abs: bal_seat_reach leg_press pulldown hp_seat_hinge row_cable co_seat_brace'], '2026-09-28': ['09-28 chest+arms+shoulders: bal_seat_reach press_machine curl_towel tr_self ohp_db', '10-01 legs+back+abs: bal_seat_reach~ leg_press pulldown ls_march row_cable co_seat_brace'] },
  };
  const real = Date.now;
  {
    // A 1.12 state: no rulesFrom. The migration starts the rules the week after it first runs.
    const S = person({ age: 65, goals: ['legs'], days: 3 }, D0 - 14);
    delete S.rulesFrom;
    Date.now = () => (D0 + 2) * B.DAY_MS + 12 * 3600000;
    for (const fn of GH.migrations || []) fn(S);
    Date.now = real;
    check('the migration starts the new rules the week after it first runs', S.rulesFrom === D0 + 7, S.rulesFrom);
    const once = S.rulesFrom;
    for (const fn of GH.migrations || []) fn(S);
    check('and only once', S.rulesFrom === once);
    check('a new state has them from its first week', person({ age: 65 }).rulesFrom === B.weekStart(D0) && person({ age: 65 }, D0 + 3).rulesFrom === D0);
  }
  const mark = (it) => `${it.moveId}${it.power ? '!' : ''}${it.skill ? '~' : ''}`;
  const digest = (S, cal, ws) => cal.weeks[ws].sessions.filter((x) => !x.dropped && x.day != null).map((x) => {
    const log = S.log.find((l) => l.type === 'workout' && l.day === x.day);
    const items = log ? log.items.map((it) => it.moveId) : B.buildSession(S, x.day, x.tpl, { cal, noReadiness: true }).items.map(mark);
    return `${B.dayStr(x.day).slice(5)} ${x.units.join('+')}: ${items.join(' ')}`;
  });
  // (The days that train legs: in 1.15's weeks a day of the split's with legs in it may hold none
  // of their sets, when the week's few leg sets go to another of their days as 2 together.)
  const legDays = (S, cal, ws) => cal.weeks[ws].sessions.filter((x) => !x.dropped && x.day != null && x.units.includes('legs')).map((x) => B.buildSession(S, x.day, x.tpl, { cal, noReadiness: true }))
    .filter((s) => s.items.some((it) => it.group === 'legs' || it.power));
  const fastDays = (list) => list.filter((s) => s.items.some((it) => it.power)).length;
  for (const [name, p] of Object.entries(PEOPLE)) {
    // Two weeks done under 1.12's rules and this week begun (Monday and Tuesday), 1.13 arriving on
    // Wednesday: the rules start next Monday, D0 + 7.
    // (A state from before 1.15 too: its ladders started as they did then, and 1.15's personal
    // plans start with these rules, so these weeks are 1.12's still.)
    const S = B.newState(Object.assign({ units: 'lb', weightKg: 75, legacyPlan: true }, p), null, D0 - 14);
    delete S.profile.legacyPlan;
    S.rulesFrom = D0 + 7;
    S.personalFrom = D0 + 7;
    for (let d = D0 - 14; d < D0 + 2; d++) {
      const plan = B.todayPlan(S, d);
      if (plan.type === 'workout') {
        B.startWorkout(S, d, { now: d * B.DAY_MS + 17 * 3600000 });
        for (let g = 0; S.active && S.active.idx < S.active.steps.length && g < 800; g++) { const st = S.active.steps[S.active.idx]; B.completeStep(S, st.kind === 'test' ? { value: 12 } : {}); if (st.askRir) B.setRir(S, st.item, '12'); }
        B.finishWorkout(S, { rating: 'right', now: d * B.DAY_MS + 18 * 3600000 });
      } else if (plan.type === 'light') { B.logLight(S, d, 'walk', true); B.logLight(S, d, 'mobility', true); }
    }
    const cal = B.calendar(S, D0 + 2);
    const got = {};
    for (const ws of [D0 - 14, D0 - 7, D0]) got[B.dayStr(ws)] = digest(S, cal, ws);
    // What the epoch keeps is the split: the same days training the same muscle groups, and none of
    // 1.13's new work. 1.13's fit applies from the day it lands, though: short of time, the extra
    // rest from 50 goes before a set does, so osteo65's 45-minute sessions keep exercises 1.12 cut.
    // The others' sessions are exactly as 1.12 planned them.
    const split = (o) => Object.fromEntries(Object.entries(o).map(([ws, days]) => [ws, days.map((x) => x.split(':')[0])]));
    if (name === 'osteo65') check(`${name}: the weeks before keep the days and muscle groups 1.12 planned`, JSON.stringify(split(got)) === JSON.stringify(split(V112[name])), JSON.stringify(split(got)).slice(0, 600));
    else check(`${name}: the weeks before replay exactly as 1.12 planned them`, JSON.stringify(got) === JSON.stringify(V112[name]), JSON.stringify(got).slice(0, 600));
    const fresh = [D0 - 14, D0 - 7, D0].flatMap((ws) => cal.weeks[ws].sessions.filter((x) => !x.dropped && x.day != null).flatMap((x) => {
      const log = S.log.find((l) => l.type === 'workout' && l.day === x.day);
      return (log ? log.items : B.buildSession(S, x.day, x.tpl, { cal, noReadiness: true }).items)
        .filter((it) => ['impact', 'posture', 'power'].includes(it.group)).map((it) => `${B.dayStr(x.day).slice(5)} ${it.moveId}`);
    }));
    check(`${name}: and none of 1.13's new work before then (impact, back extensions for posture, a fast move of its own)`, fresh.length === 0, fresh);
    const before = legDays(S, cal, D0), after = legDays(S, B.calendar(S, D0 + 7), D0 + 7);
    if (GH.access.powerPlan(S.profile)) check(`${name}: from next week every leg day is fast on the way up (this week, ${fastDays(before)} of ${before.length})`, after.length > 0 && fastDays(after) === after.length && fastDays(before) <= 1, { before: fastDays(before), after: `${fastDays(after)}/${after.length}` });
    else check(`${name}: seated, no fast reps before or after`, !fastDays(before) && !fastDays(after) && after.length > 0);
  }
}

/* ------------------------------------------------------------------ 1.15's personal plans epoch */
section('Personal plans epoch: weeks before 1.15 replay as 1.14 planned them');
{
  // What 1.14 planned for these people (the same history, built day by day): each session's units,
  // moves, sets and reps, the logged ones as done and the rest as planned.
  const HOME = { db: [], kb: [], ball: false, ballLb: null, ballSlam: false, band: false, bar: false, chair: true, wall: true, towel: true, table: false, door: false };
  const PEOPLE = {
    owner: { sex: 'male', weightKg: 68, heightCm: 183, goals: ['abs', 'arms'], experience: 'never', days: 3, minutes: 20, lead: { arm: 'L' }, equipment: Object.assign({}, HOME, { db: [10] }) },
    owner4: { sex: 'male', weightKg: 68, heightCm: 183, goals: ['abs', 'arms'], experience: 'onoff', days: 4, minutes: 25, equipment: Object.assign({}, HOME, { db: [10] }) },
    kit: { sex: 'male', weightKg: 82, goals: ['chest', 'legs'], experience: '1to3', recentActivity: 'some', days: 4, minutes: 45, equipment: Object.assign({}, HOME, { db: [10, 20, 30], kb: [35], band: true, door: true, bar: true, table: true }) },
    nokit: { sex: 'female', weightKg: 62, goals: ['fat', 'abs'], experience: 'never', days: 3, minutes: 30, equipment: HOME },
    show55: { age: 55, sex: 'female', weightKg: 70, goals: ['consistency'], experience: 'onoff', days: 2, minutes: 25, equipment: Object.assign({}, HOME, { db: [8] }) },
    gym: { sex: 'male', weightKg: 80, units: 'kg', goals: ['arms', 'chest'], experience: '3plus', recentActivity: 'some', days: 5, minutes: 60, where: 'gym', gym: B.gymPreset('full', 'kg'), equipment: HOME },
  };
  const V114 = {
    owner: {'2026-09-14': ['09-14 arms+back+abs: curl_hammer 1x14, rear_towel 1x20, tri_skull 1x12, row_db 1x14, abl_crunch 1x12, hammer_1arm 1x14', '09-16 arms+legs+shoulders+abs: tri_skull 1x14, hg_deadlift 1x15, sq_goblet 1x15, press_db 1x10, rot_russian 1x16, hammer_1arm 1x16', '09-18 arms+chest+abs: tri_skull 1x16, push_incline 2x10, ab_deadbug 2x8, hammer_1arm 1x16'], '2026-09-21': ['09-21 arms+back+abs: curl_hammer 1x16, rear_towel 1x25, tri_skull 2x18, row_db 1x16, rot_russian 1x18, hammer_1arm 1x16', '09-23 arms+legs+shoulders+abs: sq_goblet 1x17, press_db 1x11, gl_bridge 1x15, ab_deadbug 2x9, hammer_1arm 1x18', '09-25 arms+chest+abs: tri_skull 1x20, push_incline 2x11, side_knee 1x20, hammer_1arm 1x18'], '2026-09-28': ['09-28 arms+back+abs: row_db 1x18, rear_towel 1x30, ab_deadbug 2x10, rot_russian 2x20, hammer_1arm 0x18', '09-30 arms+legs+shoulders+abs: tri_skull 3x22, sq_goblet 1x19, ham_walkout 1x6, press_db 1x12, side_knee 2x25', '10-02 arms+chest+abs: curl_hammer 5x18, push_incline 2x12, tri_skull 1x22']},
    owner4: {'2026-09-14': ['09-14 arms+chest+abs: curl_hammer 2x14, push_incline 3x10, tri_skull 2x12, abl_crunch 2x12', '09-15 arms+shoulders+abs: curl_hammer 2x16, tri_skull 1x14, press_db 1x10, raise 1x14, rot_russian 1x16', '09-17 arms+legs: curl_hammer 1x18, sq_goblet 2x15, tri_skull 2x16, hg_deadlift 1x15', '09-18 back+abs: row_db 2x14, rear_towel 1x20, back_birddog 1x8, ab_deadbug 2x8'], '2026-09-21': ['09-21 arms+chest+abs: curl_hammer 2x20, push_incline 3x11, tri_skull 2x18, rot_russian 2x18', '09-22 arms+shoulders+abs: curl_hammer 2x22, tri_skull 2x20, press_db 1x11, raise 1x16, ab_deadbug 2x9', '09-24 arms+legs: curl_hammer 1x24, sq_goblet 1x17, tri_skull 1x22, gl_bridge 1x15', '09-25 back+abs: row_db 2x16, rear_towel 1x25, back_birddog 1x9, side_knee 2x20'], '2026-09-28': ['09-28 arms+chest+abs: curl_hammer 4x26, push_incline 2x12, ab_deadbug 3x10, rot_russian 2x20', '09-29 arms+shoulders+abs: curl_hammer 2x28, tri_skull 4x24, press_db 1x12, side_knee 2x25', '10-01 arms+legs: curl_hammer 3x30, sq_goblet 1x19, tri_skull 4x25, ham_walkout 1x6', '10-02 back+abs: row_db 2x18, rear_towel 1x30, back_birddog 1x10, ab_deadbug 3x11, side_knee 3x30']},
    kit: {'2026-09-14': ['09-14 arms: curl_std 5x12, tri_oh 5x12', '09-15 chest+legs+back: push_std 3x8, row_db 1x14, sq_goblet 1x15, pull_neg 1x3, hg_rdl 2x10, rear_fly 1x14, calf_wall_slow 1x12', '09-17 chest+legs+shoulders: push_std 3x9, gl_kbbridge 2x15, sq_goblet 2x17, raise 2x14, calf_wall_slow 1x14, press_db 2x10', '09-18 chest+back+abs: push_std 3x10, row_db 1x16, rear_fly 1x16, ab_revcrunch 3x10, side_carry 2x30'], '2026-09-21': ['09-21 arms: curl_std 6x14, tri_oh 6x14', '09-22 chest+legs+back: push_std 4x11, row_db 2x18, chest_press 2x14, sq_goblet 3x19, gl_kbbridge 4x17, pull_neg 2x4, calf_wall_slow 1x16, rear_fly 1x18', '09-24 chest+legs+shoulders: push_std 4x12, ham_slide 4x8, chest_press 1x16, calf_wall_slow 1x18, sq_goblet 4x21, raise 3x16, press_db 3x11', '09-25 chest+back+abs: push_std 4x14, row_db 1x20, chest_press 2x18, pull_neg 2x5, rear_fly 1x20, abl_kb 5x12, rot_russian 4x16'], '2026-09-28': ['09-28 arms: curl_std 6x16, tri_oh 6x16', '09-29 chest+legs+back: push_std 4x16, row_db 2x22, chest_press 2x20, sq_goblet 4x23, ham_slide 5x9, pull_neg 2x6, calf_wall_slow 1x20, rear_fly 1x22', '10-01 chest+legs+shoulders: push_std 4x18, hg_rdl 3x11, chest_press 2x22, calf_wall_slow 1x22, sq_goblet 4x25, raise 2x18, press_db 2x12', '10-02 chest+back+abs: push_std 4x18, row_db 1x24, chest_press 2x22, pull_neg 2x7, rear_fly 1x24, ab_revcrunch 5x11, rot_russian 4x18']},
    nokit: {'2026-09-14': ['09-14 arms+abs: curl_towel 3x20, tri_dip_bent 3x8, abl_crunch 2x12', '09-16 back+shoulders+abs: row_door 2x10, press_pike_incline 1x8, rear_towel 1x20, raise_wall_iso 1x20, back_birddog 1x8, rot_russian 1x16', '09-18 chest+legs+abs: push_incline 3x10, sq_bw 2x15, hg_bridge 1x15, ab_deadbug 2x8'], '2026-09-21': ['09-21 arms+abs: curl_towel 3x25, tri_dip_bent 3x9, rot_russian 2x18', '09-23 back+shoulders+abs: row_door 2x11, press_pike_incline 1x9, rear_towel 1x25, raise_wall_iso 1x25, back_birddog 1x9, ab_deadbug 2x9', '09-25 chest+legs+abs: push_incline 3x11, sq_bw 2x17, gl_bridge 1x15, side_knee 2x20'], '2026-09-28': ['09-28 arms+abs: curl_towel 2x30, tri_dip_bent 5x10, ab_deadbug 3x10, rot_russian 3x20', '09-30 back+shoulders+abs: row_door 2x12, press_pike_incline 2x10, rear_towel 2x30, raise_wall_iso 1x30, back_birddog 2x10, abl_crunch 2x14, side_knee 1x25', '10-02 chest+legs+abs: push_incline 4x12, sq_bw 3x19, ham_walkout 2x6, ab_deadbug 2x11, side_knee 2x25']},
    show55: {'2026-09-14': ['09-14 chest+back+arms+shoulders: bal_tandem 2x15, push_incline 3x10, row_db 1x14, rear_towel 1x20, press_db 1x10, curl_hammer 2x14, tri_skull 1x12', '09-17 legs+abs: bal_tandem 2x20, sq_goblet_power 1x15, row_db 1x15, hg_deadlift 2x15, rear_towel 1x25, ab_deadbug 2x8, side_knee 1x20'], '2026-09-21': ['09-21 chest+back+arms+shoulders: bal_tandem 2x25, push_incline 2x11, row_db 1x16, rear_towel 1x30, press_db 1x11, curl_hammer 3x15, tri_skull 1x13', '09-24 legs+abs: bal_tandem 2x30, sq_goblet_power 1x15, row_db 1x17, gl_bridge 2x15, abl_crunch 2x12, rot_russian 1x16'], '2026-09-28': ['09-28 chest+back+arms+shoulders: bal_tandem 2x35, push_incline 3x12, row_db 1x18, rear_towel 1x35, press_db 1x12, curl_hammer 2x16, tri_skull 1x14', '10-01 legs+abs: bal_tandem~ 2x40, sq_goblet_power! 1x15, row_db 1x19, ham_walkout 2x6, rear_towel 1x40, ab_deadbug 2x9, rot_russian 1x17']},
    gym: {'2026-09-14': ['09-14 chest+arms: bench_bb 4x8, curl_bb 6x10, incline_db 2x8, pushdown_cable 6x12', '09-15 legs+back: squat_bb 4x8, pulldown 2x8, rdl_bb 3x8, row_cable 3x8, leg_ext 2x12, face_pull 1x12', '09-16 chest+arms: bench_bb 4x9, curl_bb 6x11, incline_db 2x9, pushdown_cable 6x13', '09-18 arms+abs: curl_bb 6x12, pushdown_cable 6x14, cable_crunch 5x12, side_plank 4x20', '09-19 chest+back+shoulders: bench_bb 4x10, pulldown 2x9, incline_db 2x10, row_cable 3x9, face_pull 1x13, ohp_db 5x8, raise_cable 4x12'], '2026-09-21': ['09-21 chest+arms: bench_bb 4x11, curl_bb 6x13, incline_db 2x11, pushdown_cable 6x15', '09-22 legs+back: squat_bb 4x9, pulldown 2x10, thrust_bb 3x10, row_cable 3x10, leg_ext 2x13, face_pull 1x14', '09-23 chest+arms: bench_bb 5x12, curl_bb 6x14, incline_db 2x12, pushdown_cable 6x16', '09-25 arms+abs: curl_bb 6x15, pushdown_cable 6x17, cable_crunch 5x13, rot_russian_up 4x14', '09-26 chest+back+shoulders: bench_bb 5x6, pulldown 2x11, incline_db 2x6, row_cable 3x11, face_pull 1x15, ohp_db 5x9, raise_cable 4x13'], '2026-09-28': ['09-28 chest+arms: bench_bb 5x7, curl_bb 6x8, incline_db 2x7, pushdown_cable 6x18', '09-29 legs+back: squat_bb 4x10, pulldown 2x12, lunge_db 3x10, row_cable 3x12, leg_ext 2x14, face_pull 1x16', '09-30 chest+arms: bench_bb 5x8, curl_bb 6x9, incline_db 2x8, pushdown_cable 6x19', '10-02 arms+abs: curl_bb 6x9, pushdown_cable 6x19, cable_crunch 5x14, rot_russian_up 4x16', '10-03 chest+back+shoulders: bench_bb 4x8, pulldown 2x6, incline_db 2x8, row_cable 3x6, face_pull 1x17, ohp_db 5x10, raise_cable 4x14']},
  };
  const real = Date.now;
  {
    // A 1.14 state: no personalFrom. The migration starts the personal plans the week after it first runs.
    const S = person({ goals: ['abs', 'arms'], days: 3 }, D0 - 14);
    delete S.personalFrom;
    Date.now = () => (D0 + 2) * B.DAY_MS + 12 * 3600000;
    for (const fn of GH.migrations || []) fn(S);
    Date.now = real;
    check('the migration starts personal plans the week after it first runs', S.personalFrom === D0 + 7, S.personalFrom);
    const once = S.personalFrom;
    for (const fn of GH.migrations || []) fn(S);
    check('and only once', S.personalFrom === once);
    check('a new state has them from its first week', person({}).personalFrom === B.weekStart(D0) && person({}, D0 + 3).personalFrom === D0);
    check('the weeks before are told apart', !B.personal(S, D0 + 6) && B.personal(S, D0 + 7) && B.personal(person({}), D0));
  }
  const mark = (it) => `${it.moveId}${it.power ? '!' : ''}${it.skill ? '~' : ''} ${it.sets}x${it.target}`;
  const digest = (S, cal, ws) => cal.weeks[ws].sessions.filter((x) => !x.dropped && x.day != null).map((x) => {
    const log = S.log.find((l) => l.type === 'workout' && l.day === x.day);
    const items = log ? log.items.map((it) => `${it.moveId} ${new Set(it.sets.map((q) => q.set)).size}x${it.target}`) : B.buildSession(S, x.day, x.tpl, { cal, noReadiness: true }).items.map(mark);
    return `${B.dayStr(x.day).slice(5)} ${x.units.join('+')}: ${items.join(', ')}`;
  });
  for (const [name, p] of Object.entries(PEOPLE)) {
    // Two weeks done under 1.14 and this week begun (Monday and Tuesday), 1.15 arriving on Wednesday:
    // personal plans start next Monday, D0 + 7.
    // (The state as 1.14 made it: its ladders on 1.14's starting rungs.)
    const S = B.newState(Object.assign({ units: 'lb', legacyPlan: true }, p), null, D0 - 14);
    delete S.profile.legacyPlan;
    S.personalFrom = D0 + 7;
    for (let d = D0 - 14; d < D0 + 2; d++) {
      const plan = B.todayPlan(S, d);
      if (plan.type === 'workout') {
        B.startWorkout(S, d, { now: d * B.DAY_MS + 17 * 3600000 });
        for (let g = 0; S.active && S.active.idx < S.active.steps.length && g < 800; g++) { const st = S.active.steps[S.active.idx]; B.completeStep(S, st.kind === 'test' ? { value: 12 } : {}); if (st.askRir) B.setRir(S, st.item, '12'); }
        B.finishWorkout(S, { rating: 'right', now: d * B.DAY_MS + 18 * 3600000 });
      } else if (plan.type === 'light') { B.logLight(S, d, 'walk', true); B.logLight(S, d, 'mobility', true); }
    }
    const cal = B.calendar(S, D0 + 2);
    const got = {};
    for (const ws of [D0 - 14, D0 - 7, D0]) got[B.dayStr(ws)] = digest(S, cal, ws);
    const first = Object.keys(got).flatMap((ws) => got[ws].map((x, i) => (x === V114[name][ws][i] ? null : `${x}  (1.14: ${V114[name][ws][i]})`))).filter(Boolean)[0];
    check(`${name}: the weeks before, and the week under way, replay exactly as 1.14 planned them`, JSON.stringify(got) === JSON.stringify(V114[name]), first);
  }
}

/* ------------------------------------------------------------------ 1.15's acceptance test */
section('1.15: the answers the release was built for');
{
  // A man of 68 kg and 183 cm who wants visible abs and bigger arms, at home with one 10 lb
  // dumbbell, the left arm the weaker, eating little protein and fruit. On 1.14 his plan held six
  // sets of one curl in a day, a goal muscle once a week, nine one-set exercises in 25 minutes,
  // squats and rows with the 10 lb dumbbell and ab work that doesn't build abs. Checked in his
  // first week (easing in) and his fourth (three weeks done as planned, his left arm still 2 reps
  // behind at the test every two weeks), for 3 days of 20 minutes and 4 of 25, never trained and
  // now and then.
  const OWNER = { sex: 'male', weightKg: 68, heightCm: 183, goals: ['abs', 'arms'], units: 'lb', lead: { arm: 'L' }, eats: { protein: 'low', produce: 'low' }, equipment: Object.assign({}, HOUSE, { db: [10] }) };
  const doWeeks = (S, from, to) => {
    for (let d = from; d < to; d++) {
      const plan = B.todayPlan(S, d);
      if (plan.type === 'workout') {
        B.startWorkout(S, d, { now: d * B.DAY_MS + 17 * 3600000 });
        for (let g = 0; S.active && S.active.idx < S.active.steps.length && g < 800; g++) { const st = S.active.steps[S.active.idx]; B.completeStep(S, st.kind === 'test' ? { value: st.side === 'L' ? 10 : 12 } : {}); if (st.askRir) B.setRir(S, st.item, '12'); }
        B.finishWorkout(S, { rating: 'right', now: d * B.DAY_MS + 18 * 3600000 });
      } else if (plan.type === 'light') { B.logLight(S, d, 'walk', true); B.logLight(S, d, 'mobility', true); }
    }
  };
  const weekOf = (S, ws) => { const cal = B.calendar(S, ws); return cal.weeks[ws].sessions.filter((x) => !x.dropped && x.day != null).map((x) => B.buildSession(S, x.day, x.tpl, { cal, noReadiness: true })); };
  const fails = [];
  const x0 = (built) => built[0].day;
  const show = (built) => built.map((x) => x.items.map((it) => `${it.moveId}×${it.sets}`).join(' ')).join(' | ');
  for (const [days, minutes, most] of [[3, 20, 5], [4, 25, 6]]) {
    for (const experience of ['never', 'onoff']) {
      const S = B.newState(Object.assign({}, OWNER, { days, minutes, experience }), null, D0);
      for (const wk of [0, 3]) {
        if (wk) doWeeks(S, D0, D0 + 7 * wk);
        const ws = D0 + 7 * wk;
        const built = weekOf(S, ws);
        const wp = O.weekPlan(S, ws);
        const name = `${days}×${minutes} ${experience} week ${wk + 1}`;
        const no = (what, detail) => fails.push(`${name}: ${what} (${detail || show(built)})`);
        const items = built.flatMap((x) => x.items.filter((it) => !it.skill));
        // Biceps, triceps and abs each on two days or more.
        for (const g of ['biceps', 'triceps', 'abs']) { const on = built.filter((x) => x.items.some((it) => it.group === g)).length; if (on < 2) no(`${g} on ${on} day`); }
        // No exercise over 4 sets; no more than 5 exercises in 20 minutes, 6 in 25.
        if (items.some((it) => it.sets > 4)) no('an exercise over 4 sets');
        if (built.some((x) => x.items.filter((it) => !it.skill).length > most)) no(`more than ${most} exercises in a session`);
        // The squat, the row and the deadlift aren't done with the 10 lb dumbbell (nor is anything
        // on a weight that's too light to count for him).
        const loaded = items.filter((it) => it.load && it.load.kg > 0);
        if (loaded.some((it) => ['legs', 'back'].includes(it.group))) no('a leg or back exercise with the 10 lb dumbbell');
        if (loaded.some((it) => (B.weightFit(S, it.moveId, x0(built), it.load.kg) || {}).fit === 'light')) no('a set on a weight too light to count');
        // Two different exercises that load the abs through a range (a crunch, a reverse crunch, a
        // leg raise), not holds or dead bugs.
        const abs = [...new Set(items.filter((it) => it.group === 'abs' && ['abs', 'absLoad'].includes(it.fam) && !it.timed && it.moveId !== 'ab_deadbug').map((it) => it.moveId))];
        if (abs.length < 2) no(`${abs.length} ab exercise that loads the muscle`, abs.join());
        // The week's sets, counting half for sets that train a muscle in passing (push-ups for the
        // triceps, rows for the biceps), inside the range for someone starting out: 4 at least
        // (the least that still builds), 12 at most in these first weeks (Pelland et al. 2026).
        // (Counted here from the sessions, A5 of the 1.15 research: the plan counts only a top goal's
        // own sets toward its minimum.)
        const frac = (g) => built.flatMap((x) => x.items.concat(x.extras || [])).reduce((a, it) => a + (it.skill ? 0 : it.group === g ? it.sets : (M.MOVES[it.moveId].muscles || []).some((mu) => B.MUSCLE_GROUP[mu] === g) ? 0.5 * it.sets : 0), 0);
        for (const g of ['biceps', 'triceps', 'abs']) { const e = frac(g); if (e < 4 - 1e-9 || e > 12 + 1e-9) no(`${g} at ${e} sets a week`, JSON.stringify(Object.fromEntries(['biceps', 'triceps', 'abs'].map((q) => [q, frac(q)])))); }
        // Abs: 3 sets a session at most (about 60 crunch-type reps) and never on back-to-back days
        // (Contreras & Schoenfeld 2011).
        if (built.some((x) => x.items.filter((it) => it.group === 'abs').reduce((a, it) => a + it.sets, 0) > 3)) no('more than 3 sets of abs in a session');
        const absDays = built.filter((x) => x.items.some((it) => it.group === 'abs')).map((x) => x.day);
        if (absDays.some((d, i) => i > 0 && d - absDays[i - 1] === 1)) no('abs on back-to-back days', absDays.map((d) => B.dayStr(d)).join());
        // An overhead extension in the week (it grows the triceps' long head most, Maeo et al. 2023).
        if (!items.some((it) => /^tri_oh/.test(it.moveId))) no('no overhead extension');
        // The weaker left arm: still behind at its tests, so every arm exercise with the dumbbell is
        // one arm at a time, the left first, and the plan says so.
        const facts = O.personalFacts(S, ws);
        if (!S.catchup.arm.active) no('the left arm caught up in the test');
        const arm = items.filter((it) => ['biceps', 'triceps'].includes(it.group) && it.load && it.load.key === 'db');
        if (arm.some((it) => !it.uni)) no('an arm exercise with both arms at once', arm.map((it) => it.moveId).join());
        const first = B.steps(S, built.find((x) => x.items.some((it) => it.uni && it.group === 'biceps'))).find((st) => st.kind === 'set' && st.item.uni);
        if (!first || first.side !== 'L') no('the right arm goes first');
        if (!facts.some((f) => f.id === 'side' && /left arm is the weaker one/.test(f.text))) no('Why this plan doesn\'t name the left arm', facts.map((f) => f.text).join(' / '));
        // And the plan says which of his answers it used.
        for (const id of ['goals', 'time', 'kit', 'eating', 'abs']) if (!facts.some((f) => f.id === id)) no(`Why this plan doesn't name ${id}`, facts.map((f) => f.id).join());
      }
    }
  }
  check('biceps, triceps and abs on two days or more, 4 sets an exercise at most, few exercises, no 10 lb squats or rows, two real ab exercises, a beginner\'s weekly sets, and the facts named', fails.length === 0, fails.slice(0, 6));
  check('and for abs 3 sets a session on days apart, an overhead extension each week, the weaker left arm first and one arm at a time, and Why this plan saying so', fails.length === 0);
  // What the eating answer changes, and for whom.
  const base = Object.assign({}, OWNER, { days: 4, minutes: 25, experience: 'onoff' });
  const low = B.programFor(Object.assign(B.defaultProfile(), base)), fed = B.programFor(Object.assign(B.defaultProfile(), base, { eats: { protein: 'most', produce: 'low' } })), teen = B.programFor(Object.assign(B.defaultProfile(), base, { age: 16 }));
  check('little protein: the same weekly sets to start from, marked for the plan; not with enough protein, and not under 18', low.lowProtein === true && !fed.lowProtein && !teen.lowProtein && JSON.stringify(low.start) === JSON.stringify(fed.start));
  const S1 = B.newState(base, null, D0), S2 = B.newState(Object.assign({}, base, { eats: { protein: 'most', produce: 'most' } }), null, D0);
  doWeeks(S1, D0, D0 + 21); doWeeks(S2, D0, D0 + 21);
  const w1 = O.weekPlan(S1, D0 + 21), w2 = O.weekPlan(S2, D0 + 21);
  check('little protein: no sets past the week\'s target (a normal week, not more)', ['biceps', 'triceps', 'abs'].every((g) => w1.perGroup[g].boosted === w1.perGroup[g].target) && ['biceps', 'triceps', 'abs'].some((g) => w2.perGroup[g].boosted > w2.perGroup[g].target), [w1.perGroup.biceps, w2.perGroup.biceps]);
  check('the food log stands in when there\'s no answer, and the answer wins when there is one', B.eatsOf({ eats: { protein: null, produce: null, logged: 'low' } }).from === 'log' && B.eatsOf({ eats: { protein: 'most', logged: 'low' } }).protein === 'most' && B.eatsOf({ age: 15, eats: { protein: 'low' } }).minor === true && B.eatsOf({}).protein === null);
  // The same answers, the same plan: two fresh states, weeks apart in the making.
  const dg = (S) => weekOf(S, D0).map((x) => x.items.map((it) => `${it.moveId} ${it.sets}x${it.target} ${it.rest}`).join(',')).join('|');
  check('the same answers give the same plan', dg(B.newState(base, null, D0)) === dg(B.newState(JSON.parse(JSON.stringify(base)), null, D0)));
  // A weight judged for the person: light, right or heavy.
  const fit = (p, id, kg) => B.weightFit(B.newState(Object.assign({}, base, p), null, D0), id, D0, kg).fit;
  check('weightFit: 10 lb is light for his squat and row and right for his curl; 40 lb is heavy for a curl; for a woman of 55 kg a 5 lb curl is right and 10 lb heavy',
    fit({}, 'sq_goblet', 4.54) === 'light' && fit({}, 'row_db', 4.54) === 'light' && fit({}, 'curl_std', 4.54) === 'right' && fit({}, 'curl_std', 18.1) === 'heavy' && fit({ sex: 'female', weightKg: 55 }, 'curl_std', 2.27) === 'right' && fit({ sex: 'female', weightKg: 55 }, 'curl_std', 4.54) === 'heavy');
}

/* ------------------------------------------------------------------ caches */
section('Caches');
{
  const S = person({ goals: ['chest'], days: 3, minutes: 30 });
  const c1 = B.calendar(S, D0), c2 = B.calendar(S, D0);
  check('the calendar is kept for the same state (and frozen under test)', c1 === c2 && Object.isFrozen(c1) && Object.isFrozen(c1.weeks[D0].sessions[0]));
  let threw = false;
  try { c1.weeks[D0].sessions[0].day = 0; } catch (e) { threw = true; }
  check('changing a kept answer throws (strict mode, frozen)', threw);
  const w1 = O.weekPlan(S, D0), w2 = O.weekPlan(S, D0);
  check('the week plan is kept too, and frozen', w1 === w2 && Object.isFrozen(w1.days[0].groupSets));
  const x = c1.weeks[D0].sessions[0];
  const s1 = B.buildSession(S, x.day, x.tpl, {});
  s1.items[0].sets = 99;
  const s2 = B.buildSession(S, x.day, x.tpl, {});
  check('sessions come back as fresh copies: changing one leaves the next alone', s2.items[0].sets !== 99);
  S.vol.chest += 2;
  const w3 = O.weekPlan(S, D0);
  check('a change to the state plans the week again', w3 !== w1 && w3.perGroup.chest.target >= w1.perGroup.chest.target);
  S.pain.shoulder = D0 + 10;
  const c3 = B.calendar(S, D0);
  check('so does a joint on a break', c3 !== c1);
  // What only the screens, food and the coach read keeps every plan worked out: the first sync that
  // brought a height in planned every week again, a moment after launch. Body weight doesn't (a gym
  // move's first load reads it).
  const w4 = O.weekPlan(S, D0);
  // (1.15: not sex any more. A weight is judged light or heavy by it too, brain.js weightFit, so a
  // new answer plans the weeks again.)
  Object.assign(S.profile, { heightCm: 181, name: 'Sam', weightGoal: 'lose', sleepTypical: '7-8', sleepIrregular: true });
  S.profile.protein = Object.assign({}, S.profile.protein, { quickG: 30 });
  S.profile.food = Object.assign({}, S.profile.food || {}, { mode: 'full', pace: 0.25 });
  check('a height, a name, food and protein settings or the sleep answers keep the week\'s plan', O.weekPlan(S, D0) === w4 && B.calendar(S, D0) === c3);
  S.profile.weightKg = (S.profile.weightKg || 70) + 5;
  check('a new body weight plans it again', O.weekPlan(S, D0) !== w4);
}

/* ------------------------------------------------------------------ kept across launches */
section('Kept across launches: the plan in the state');
{
  // Today is the Thursday of D0's week, a workout day; the app keeps plans (it has GH.BUILD), so
  // these turn it on.
  const realNow = Date.now;
  Date.now = () => (D0 + 3) * B.DAY_MS + 12 * 3600000;
  const wasKeep = O.keep(true);
  const day = D0 + 3;
  // Workouts done as test/fixtures.mjs does them: every step, some sets easy and some hard.
  const train = (S, from, to, skip) => {
    for (let d = from; d < to; d++) {
      const plan = B.todayPlan(S, d);
      if (plan.type !== 'workout' || skip.includes(d)) continue;
      B.startWorkout(S, d, { now: d * B.DAY_MS + 17 * 3600000 });
      for (let g = 0; S.active && S.active.idx < S.active.steps.length && g < 400; g++) {
        const st = S.active.steps[S.active.idx];
        B.completeStep(S, st.kind === 'test' ? { value: st.side === 'L' ? 14 : 15 } : {});
        if (st.askRir) B.setRir(S, st.item, (d + S.active.idx) % 4 === 0 ? '3' : '12');
      }
      B.finishWorkout(S, { rating: 'right', now: d * B.DAY_MS + 17.5 * 3600000 });
    }
  };
  // What a launch asks for first: the calendar, today's session and this week's plan (`now`), and
  // last week's sets (`last`, for the insights).
  const launch = (S) => {
    const cal = B.calendar(S, day);
    const plan = B.todayPlan(S, day, cal);
    const s = plan.type === 'workout' ? B.buildSession(S, day, plan.tpl, { cal }) : null;
    const wp = O.weekPlan(S, D0, { phase: cal.weeks[D0].phase });
    return { now: JSON.stringify({ type: plan.type, tpl: plan.tpl, s, days: wp.days, perGroup: wp.perGroup, score: wp.score, split: wp.split }), last: JSON.stringify(B.weeklySets(S, D0 - 1)) };
  };
  // A launch in a fresh process: the saved state, nothing worked out in memory.
  const relaunch = (json, change) => { O.clearCache(); const S = JSON.parse(json); if (change) change(S); const st = Object.assign({}, O.stats); return Object.assign({ S, st }, launch(S)); };
  const did = (st, k) => O.stats[k] - st[k];
  const fresh = (json, change) => { O.keep(false); const r = relaunch(json, (S) => { delete S.planCache; if (change) change(S); }); O.keep(true); return r; };

  // (Last Friday's workout missed, and not made up at the weekend: last week's sets then also come
  // from its plan.)
  const S = person({ goals: ['abs', 'arms', 'chest', 'legs'], days: 4, minutes: 25 }, D0 - 14);
  train(S, D0 - 14, day, [D0 - 3, D0 - 2, D0 - 1]);
  const first = launch(S);
  const pc = S.planCache;
  check('today is a workout day, two weeks in', JSON.parse(first.now).type === 'workout' && JSON.parse(first.now).s.items.length > 0);
  check('a launch keeps its split, week plans, today\'s session and last week\'s sets in the state', !!pc && pc.splits.length === 1 && pc.weeks.length >= 2 && pc.sessions.length === 1 && pc.sets.length === 1, pc && { splits: pc.splits.length, weeks: pc.weeks.length, sessions: pc.sessions.length, sets: pc.sets.length });
  check('only so much: at most 3 weeks, 3 sessions, under 25 KB', pc.weeks.length <= 3 && pc.sessions.length <= 3 && JSON.stringify(pc).length < 25000, JSON.stringify(pc).length);
  const json = JSON.stringify(S);
  const f0 = fresh(json);
  check('what it worked out afresh is what it keeps', first.now === f0.now && first.last === f0.last);

  const a = relaunch(json);
  check('the next launch plans nothing again: the split and the week come from the state', did(a.st, 'splits') === 0 && did(a.st, 'weeks') === 0 && did(a.st, 'keptSplits') === 1 && did(a.st, 'keptWeeks') >= 1, { splits: did(a.st, 'splits'), weeks: did(a.st, 'weeks') });
  check('and gives the same plan, session and sets', a.now === first.now && a.last === first.last);

  const kit = (S) => { S.profile.equipment = Object.assign({}, S.profile.equipment, { band: true, door: true }); };
  const b = relaunch(json, kit);
  check('a changed answer (new kit) plans the split and the week again, as it would afresh', did(b.st, 'splits') === 1 && did(b.st, 'weeks') >= 1 && b.now === fresh(json, kit).now);
  const minutes = (S) => { B.updateSettings(S, day, { minutes: 35 }); };
  const c = relaunch(json, minutes);
  check('so do new minutes from today: the week is planned again', did(c.st, 'weeks') >= 1 && c.now === fresh(json, minutes).now && c.now !== first.now);
  const screen = (S) => { S.profile.prefs.figure = 'flat'; S.profile.prefs.theme = 'dark'; S.profile.prefs.haptics = false; };
  const d = relaunch(json, screen);
  check('preferences only the screens read (the figure, the theme, haptics) keep it all', did(d.st, 'splits') === 0 && did(d.st, 'weeks') === 0 && d.now === first.now);
  GH.BUILD = 'another-build';
  const e = relaunch(json);
  delete GH.BUILD;
  check('another build of the app works it all out again, and keeps its own', did(e.st, 'splits') === 1 && did(e.st, 'weeks') >= 1 && e.now === first.now && e.last === first.last && e.S.planCache.v.startsWith('another-build'));
  const f = relaunch(json, (S) => { S.planCache.weeks.forEach((x) => { x.v = { days: 'no' }; }); S.planCache.splits[0].v.days = null; S.planCache.sets.forEach((x) => { x.v = { chest: 'no' }; }); });
  check('a kept answer that isn\'t one is worked out again', did(f.st, 'splits') === 1 && did(f.st, 'weeks') >= 1 && f.now === first.now && f.last === first.last);
  const g = relaunch(json, (S) => { S.planCache = 'garbage'; });
  check('and so is a cache that isn\'t one', g.now === first.now && g.last === first.last && Array.isArray(g.S.planCache.weeks));

  // The next workout day worked out ahead, a piece at a time (brain.dayWork, as the app does once a
  // launch has settled): that day's first launch builds no session, and the one it finds is the one
  // it would have built.
  {
    let dd = null;
    for (let d = day + 1; d < day + 7 && dd == null; d++) if (B.todayPlan(JSON.parse(json), d).type === 'workout') dd = d;
    const S1 = JSON.parse(json);
    let pieces = 0;
    for (const piece of B.dayWork(S1, dd)) pieces += piece === undefined ? 1 : 0;
    const json1 = JSON.stringify(S1);
    const that = (src) => {
      O.clearCache();
      const S2 = JSON.parse(src);
      const fit = O.fit;
      let fits = 0;
      O.fit = function (...a) { fits++; return fit.apply(this, a); };
      try { const cal = B.calendar(S2, dd); const plan = B.todayPlan(S2, dd, cal); const s = JSON.stringify(B.buildSession(S2, dd, plan.tpl, { cal })); return { fits, s }; } finally { O.fit = fit; }
    };
    Date.now = () => dd * B.DAY_MS + 12 * 3600000;
    const ahead = that(json1), cold = that(json);
    Date.now = () => (D0 + 3) * B.DAY_MS + 12 * 3600000;
    check(`a day worked out ahead (${pieces} pieces) is kept: its first launch builds no session (${ahead.fits} fits, ${cold.fits} without), and the same one`, dd != null && pieces >= 1 && ahead.fits === 0 && cold.fits > 0 && ahead.s === cold.s, { dd, pieces, ahead: ahead.fits, cold: cold.fits, same: ahead.s === cold.s });
  }

  // A week that's over keeps what it last had planned: a later change plans this week again, and
  // last week stays as it was.
  const more = (S) => { S.vol.chest += 2; };
  const h = relaunch(json, more);
  check('a change plans this week again', did(h.st, 'weeks') >= 1 && JSON.parse(h.now).perGroup.chest.target > JSON.parse(first.now).perGroup.chest.target);
  const goals = (S) => { S.profile.goals = ['back', 'shoulders', 'legs']; };
  const h2 = relaunch(json, goals);
  check('but last week keeps the sets it was planned (new goals would change them, worked out afresh)', h2.last === first.last && fresh(json, goals).last !== first.last && h2.now !== first.now, { kept: h2.last, afresh: fresh(json, goals).last });
  const sets0 = JSON.parse(first.last);
  const drop = (S) => { S.log = S.log.filter((l) => l.day < D0 - 7 || l.day >= D0); };
  const gone = relaunch(json, drop);
  check('a change to last week\'s workouts plans it again: what\'s done comes from the log', B.GROUPS.some((q) => sets0[q].done > 0) && B.GROUPS.every((q) => JSON.parse(gone.last)[q].done === 0) && gone.last === fresh(json, drop).last && did(gone.st, 'weeks') >= 2);

  // A history built day by day while the clock is past it (as the tests' fixtures build theirs):
  // each week is planned again as its workouts are done, as it would be without keeping.
  const gear = { db: [10, 15], kb: [15], band: true, chair: true, wall: true, towel: true };
  const built = (on) => {
    O.keep(on);
    O.clearCache();
    const T = person({ goals: ['abs', 'arms', 'chest', 'legs'], days: 4, minutes: 25, equipment: Object.assign({}, HOUSE, gear) }, D0 - 35);
    train(T, D0 - 35, D0 - 2, [D0 - 17]);
    O.keep(true);
    return JSON.stringify(T.log) + JSON.stringify(T.prog) + JSON.stringify(T.vol);
  };
  check('a history built day by day comes out the same as without keeping', built(true) === built(false));

  // Copies keep plans of their own: what's tried on one never takes the place of the state's.
  const S2 = JSON.parse(json);
  O.clearCache();
  launch(S2);
  const kept = JSON.stringify(S2.planCache);
  O.alternatives(S2, D0);
  O.applyTweaks(S2, { sets: { chest: 2 }, split: 'ppl' }, day);
  check('trying other splits and tweaks leaves the state\'s kept plans alone', JSON.stringify(S2.planCache) === kept);

  O.keep(false);
  const T = person({ goals: ['abs'], days: 3 });
  B.buildSession(T, D0 + 2, 0, {});
  B.weeklySets(T, D0 - 1);
  check('without keeping (tests, a plain page), nothing goes in the state', !('planCache' in T));
  check('a reset starts from a new state, with nothing kept', !('planCache' in B.newState({ goals: ['abs'] }, null, D0)));

  // Backups leave the kept plans out, a restore doesn't take any in, and a reset forgets what this
  // session worked out too.
  const store = load('src/store.js').store;
  const withCache = JSON.parse(json);
  const backup = JSON.parse(store.exportJson(withCache));
  check('a backup leaves the kept plans out (the state keeps them)', !('planCache' in backup.state) && !!withCache.planCache && backup.state.log.length === withCache.log.length);
  const restored = store.importJson(JSON.stringify({ app: 'gradient-health', schema: store.SCHEMA, state: withCache }));
  check('a restored backup works its plans out again rather than take them on trust', restored.ok && !('planCache' in restored.state));
  const pr = B.programFor(S.profile);
  O.clearCache();
  const n0 = O.stats.splits;
  O.split(S.profile, pr);
  O.split(S.profile, pr);
  const n1 = O.stats.splits;
  store.clear();
  O.split(S.profile, pr);
  check('a reset (store.clear) forgets the splits worked out this session', n1 - n0 === 1 && O.stats.splits - n1 === 1);
  O.keep(wasKeep);
  Date.now = realNow;
}

/* ------------------------------------------------------------------ timing */
section('Timing');
{
  // A week's plan for many new states (each a different person, as after a workout: a new state, the
  // split already known) and their sessions with the week planned, against the machine it runs on
  // (test/pace.mjs): in ms, as a phone's budget, and against what it took before.
  const plans = [], builds = [];
  const kits = [HOUSE, Object.assign({}, HOUSE, { db: [10, 20] }), Object.assign({}, HOUSE, { band: true, door: true })];
  const WK = D0 + 14, phaseOf = (S) => B.calendar(S, WK).weeks[WK].phase;
  let k = 0;
  for (const goals of [['abs', 'arms'], ['strength'], ['legs', 'chest'], ['fat', 'consistency'], ['back', 'shoulders', 'legs']]) {
    for (let days = 2; days <= 6; days++) {
      for (const minutes of [15, 30, 45, 60]) {
        const S = person({ goals, days, minutes, equipment: kits[k++ % kits.length] });
        O.weekPlan(S, WK, { phase: phaseOf(S) });
        S.vol[B.GROUPS[k % 7]] += 1;
        plans.push(() => { const c = structuredClone(S), phase = phaseOf(c); return () => O.weekPlan(c, WK, { phase }); });
        const n = B.calendar(S, WK).weeks[WK].sessions.length;
        for (let i = k % 3; i < n; i += 3) builds.push(() => { const c = structuredClone(S), cal = B.calendar(c, WK); O.weekPlan(c, WK, { phase: cal.weeks[WK].phase }); const x = cal.weeks[WK].sessions[i]; return () => B.buildSession(c, x.day, x.tpl, { cal }); });
      }
    }
  }
  const turns = (list) => { let i = 0; return () => list[(i += 7) % list.length](); }; // (one after another, spread over all of them)
  const slow = slowdown(), n0 = O.stats.weeks;
  const plan = measure(turns(plans)), planTop = p95(plans, { turns: 5 });
  check('each plan was worked out, none read back from what\'s kept', O.stats.weeks - n0 >= 300, O.stats.weeks - n0);
  const made = measure(turns(builds)), madeTop = p95(builds, { turns: 5 });
  check(`a week's plan for a new state takes 50 ms or less (${plans.length} plans, p95 ${planTop.ms.toFixed(1)} ms, on a machine ${slow.toFixed(1)} times slower)`, planTop.ms <= 50 * slow, planTop);
  check(`buildSession p95 is 3 ms or less with its week planned (${builds.length} builds, ${madeTop.ms.toFixed(2)} ms)`, madeTop.ms <= 3 * slow, madeTop);
  // (8.9 and 0.73 before 1.17's sessions: lighter sets on the way up, circuits, a knee bend and a pull
  // in every week.)
  const was = [against(plan, 10.4), against(made, 0.84)];
  check(`a plan is no slower to make than it was: ${was[0].text}`, was[0].ok, plan);
  check(`nor a session: ${was[1].text}`, was[1].ok, made);
}

done();
