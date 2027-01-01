/* The other kinds of session, and the week predicted from set-up's answers (GH.kinds), 1.16.
 *
 * Beside strength a week can hold intervals, walks, mobility flows, core and back, balance and
 * posture, snacks and easy days. Which kinds go on which days, for how many minutes, comes from the
 * decision table of the 1.16 research (section B5, recommendations R1 to R19; the code cites each),
 * as rules: the goal picks the mix, days and minutes the size, age and health the gates
 * (GH.access.kindGate, table A10), and four answers (profile.likes, breath, blocker, sure) reorder
 * and resize. Nothing here asks a model: a model may choose among weeks these rules allow and write
 * the words, never set a gate, a dose or the strength floor (the earlier report's M1 to M13).
 *
 *   predict(p, set, x)   the week for a set of answers: pure, no state (the tests' way in)
 *   week(S, ws)          the same for a person's week, with what they've done so far
 *   buildSession / steps a kind's session, built from the step kinds the player already plays
 *   light(S, day)        what a light day holds; snacks(S, day); aerobic(S, day) toward 150 minutes
 *   review(S, day)       the first weeks' re-plan (R19): what was done changes what comes next, as
 *                        events the person is told about (S.kindNotes), never silently
 *
 * It starts with S.kindsFrom, as 1.15's personal plans start with S.personalFrom: a new state has
 * the kinds from its first week; a state saved before 1.16 plans as 1.15 did until its person
 * answers the four questions, and then from the Monday after (optIn, at the end). Earlier weeks
 * replay as they were planned. A plan of the person's own keeps its sessions exactly: its off days
 * can hold the light kinds, nothing more.
 * The words for all of this (why a week is as it is, set-up's screen) are in src/kindswhy.js, which
 * loads with set-up, the review and the plan builder, not with the page.
 */
(function (G) {
  'use strict';
  const GH = G.GH || (G.GH = {});
  const B = () => GH.brain;
  const M = () => GH.moves;
  const A = () => GH.access;
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

  /* ================================================================== the four answers (R15) */
  // Set-up's "How you like to train" (the research's B4): each one tap, each with a default, each
  // skippable. likes: any of LIKES, or ['auto'] (you choose for me); breath: 'hard' | 'bursts' |
  // 'easy'; blocker: 'time' | 'bored' | 'hard' | 'restart' | 'new'; sure: 'very' | 'fairly' | 'not'.
  const LIKES = ['strength', 'circuits', 'walks', 'flows', 'bursts'];
  const BREATH = ['hard', 'bursts', 'easy'], BLOCKER = ['time', 'bored', 'hard', 'restart', 'new'], SURE = ['very', 'fairly', 'not'];
  const DEFAULTS = { likes: ['auto'], breath: 'bursts', blocker: 'new', sure: 'fairly' };
  function answers(p) {
    const q = p || {};
    const likes = Array.isArray(q.likes) ? LIKES.filter((k) => q.likes.includes(k)) : [];
    return {
      likes: likes.length && !q.likes.includes('auto') ? likes : ['auto'],
      breath: BREATH.includes(q.breath) ? q.breath : DEFAULTS.breath,
      blocker: BLOCKER.includes(q.blocker) ? q.blocker : DEFAULTS.blocker,
      sure: SURE.includes(q.sure) ? q.sure : DEFAULTS.sure,
      // Whether any of the four was answered (set-up's screen seen, or Your answers): the quiet card
      // offers the screen to someone who hasn't.
      asked: ['likes', 'breath', 'blocker', 'sure'].some((k) => q[k] != null),
    };
  }

  /* ================================================================== when it starts */
  // Weeks from S.kindsFrom on are planned with the kinds (see the top of this file).
  // (They build on 1.15's personal plans: a week planned as 1.14 planned it has none.)
  const on = (S, day) => !!S && S.kindsFrom != null && day != null && B().weekStart(day) >= S.kindsFrom && B().personal(S, day) && !(S.profile && S.profile.workouts === false);
  const owns = (tpl) => typeof tpl === 'string' && tpl.charCodeAt(0) === 107 && tpl[1] === ':'; // 'k:…'

  /* ================================================================== the decision table (R16) */
  // The first goal picks the row (B5 step 3). S strength, s strength with its finisher (S+), I
  // intervals, J intervals with one hard set each of a push, a pull and a leg move, W a walk, V the
  // interval walk, F a flow, m strength with an 8-minute mobility block, b balance or a walk, p a
  // pick. Every row holds two strength exposures or more (R2: 30 to 60 minutes of strengthening a
  // week goes with the lowest risks, Momma et al. 2022, and WHO asks for 2 days).
  const ROWS = {
    muscle: { 2: 'SS', 3: 'SSS', 4: 'SSSS', 5: 'SSpSS', 6: 'SSSpSS' },
    strength: { 2: 'SS', 3: 'SSS', 4: 'SSSS', 5: 'SSFSS', 6: 'SSFSSp' },
    fat: { 2: 'ss', 3: 'sIs', 4: 'sIsI', 5: 'SISIS', 6: 'SISISW' },
    fitter: { 2: 'sJ', 3: 'SIs', 4: 'SISI', 5: 'SISIV', 6: 'SISIVF' },
    mobility: { 2: 'mm', 3: 'SFS', 4: 'SFSF', 5: 'SFSFb', 6: 'SFSFbW' },
    consistent: { 2: 'SS', 3: 'SpS', 4: 'SpSp', 5: 'SpSpp', 6: 'SpSppp' },
  };
  const MUSCLES = ['abs', 'arms', 'chest', 'legs', 'back', 'shoulders'];
  const rowOf = (g) => (MUSCLES.includes(g) ? 'muscle' : g === 'strength' ? 'strength' : g === 'fat' ? 'fat' : g === 'endurance' ? 'fitter' : g === 'mobility' ? 'mobility' : 'consistent');
  // The first and second goals as rows. Build muscle "all over" is saved with no muscle named, so
  // set-up also keeps what was tapped, in order (profile.wants): its first two decide when it's there.
  function goalRows(p) {
    const w = Array.isArray(p.wants) && p.wants.length ? p.wants.map((x) => (x === 'muscle' ? 'muscle' : rowOf(x))) : (p.goals || []).map(rowOf);
    const rows = w.filter((r, i) => w.indexOf(r) === i);
    return [rows[0] || 'consistent', rows[1] || null];
  }
  const MINUTES = [10, 15, 20, 30, 45, 60];
  const minutesOf = (m) => clamp(Math.round(Number(m) || 25), 10, 60);
  // One step down the minutes scale, never under 10 (Z1).
  const stepDown = (m) => { const i = MINUTES.findIndex((x) => x >= m); return MINUTES[Math.max(0, (i < 0 ? MINUTES.length : i) - 1)]; };
  const LEVEL = { never: 0, onoff: 0, lt1: 1, '1to3': 1, '3plus': 2 };

  // predict(p, set, x): the week these answers predict. set: { days, weekdays, minutes } as the
  // schedule has them. x (all optional): { weeks: weeks with a workout done so far, kweeks: of those,
  // the weeks since the kinds began, walks: weeks with a light-day walk done, wk: the week's number
  // since the kinds began (for what turns week to week), deload, ev: { full, swap: { I: 'W' }, back },
  // prog: S.kindProg, day }. Returns
  //   { row, second, D, M, chosen: { days, minutes }, shrunk, tiny, rules: [ids],
  //     slots: [{ id, wd, kind, tier, min, blocks: [{ t, min }], fin, dense, budget, addon, why }],
  //     strength: [weekdays], light: { walk, flow, by: { wd: { flow, walk } } }, snacks, notes, gate }
  // The order when answers conflict is the research's B6 (R17): safety gates, time, the strength
  // floor, the goal's mix, preferences, variety. A lower one never overrides a higher one: the code
  // applies them lowest first, so each higher one has the last word.
  function predict(p, set, x) {
    const c = x || {};
    const q = answers(p);
    const ac = A();
    const gate = ac ? ac.kindGate(p, { weeks: c.weeks || 0, day: c.day }) : null;
    const cond = new Set(ac ? ac.conditions(p) : []);
    const age = ac ? ac.ageOf(p) : null;
    const lvl = LEVEL[p.experience] != null ? LEVEL[p.experience] : 0;
    const [row, second] = goalRows(p);
    const ev = c.ev || {};
    const rules = [];
    const rule = (id) => { if (!rules.includes(id)) rules.push(id); };
    const likes = q.likes[0] === 'auto' ? [] : q.likes;
    const chosen = { days: clamp(Math.round(Number(set.days)) || 3, 2, 6), minutes: minutesOf(set.minutes) };
    let wds = B().weekdaysFor({ days: chosen.days, weekdays: set.weekdays });

    /* -------- step 2: the size (time comes second only to the gates) */
    let D = chosen.days, Mn = chosen.minutes;
    // Z1. Not sure you'll do two workouts next week: a day fewer (never under 2) and one step less on
    // the minutes scale (never under 10), until two weeks are kept or you ask for the size you
    // chose. Confidence is the best-supported personal predictor of keeping up home exercise (Ricke
    // et al. 2023; Shaw et al. 2022); sizing the plan to it is our reading, and Low.
    const shrunk = q.sure === 'not' && !ev.full && (D > 2 || Mn > 10);
    if (shrunk) {
      rule('Z1');
      if (D > 2) { D -= 1; wds = spread(wds, D); }
      // (A smaller start, not another kind of plan: a week chosen at 45 minutes or more doesn't drop
      // under 45, where Z3 would change what its days hold. The minutes step goes first.)
      const m2 = stepDown(Mn);
      if (!(chosen.days * chosen.minutes >= 45 && D * m2 < 45)) Mn = m2;
    }
    // Z3. Under 45 minutes a week: two short strength sessions, nothing else on workout days, and
    // walking and snacks on the others (R18 says so to the person, with the one change that adds most).
    const tiny = D * Mn < 45;
    if (tiny) rule('Z3');
    // Z2. Not enough time: sessions stay as chosen, with paired exercises (the engine pairs them
    // already), the short version a tap away, and snacks on.
    if (q.blocker === 'time') rule('Z2');

    /* -------- step 3: the goal's mix */
    let pat = (ROWS[row][D] || ROWS[row][2]).split('');
    if (tiny) pat = pat.map((k, i) => (row === 'muscle' || row === 'strength' ? 'S' : i === 0 || i === pat.length - 1 ? (row === 'fat' || row === 'fitter' ? 's' : 'S') : 'W'));
    rule(`row:${row}:${D}`);

    /* -------- step 5: preferences (the optional slots only), then variety */
    const used = new Set(pat.map((k) => (k === 's' || k === 'm' ? 'S' : k === 'J' ? 'I' : k === 'V' ? 'W' : k)));
    // "pick": a liked kind the row hasn't used; else by the second goal; else a flow.
    const cands = [];
    for (const k of likes) { const kind = k === 'circuits' ? 'I' : k === 'walks' ? 'W' : k === 'flows' ? 'F' : k === 'strength' ? 'S' : null; if (kind && !used.has(kind) && !cands.includes(kind)) cands.push(kind); }
    if (!cands.length && second) {
      for (const kind of second === 'fat' || second === 'fitter' ? ['I', 'W'] : second === 'mobility' ? ['F'] : second === 'muscle' || second === 'strength' ? ['S'] : []) if (!cands.includes(kind)) cands.push(kind);
    }
    // (Abs among the goals: core and back before a flow. Core work grows the abs like any muscle,
    // A4; the report's "else F" otherwise.
    // With type 2 diabetes a walk comes first: aerobic work on more days is what its guidance asks.)
    if (!cands.length) cands.push(cond.has('diabetes') ? 'W' : (p.goals || []).includes('abs') ? 'C' : 'F');
    // P9. Bored: the optional slots turn through the allowed kinds week by week (the strength
    // sessions' movement patterns stay as they are).
    if (q.blocker === 'bored') { for (const k of ['F', 'W', 'I']) if (!cands.includes(k)) cands.push(k); rule('P9'); }
    let turn = q.blocker === 'bored' ? (c.wk || 0) : 0;
    pat = pat.map((k) => { if (k !== 'p') return k; const pick = cands[turn++ % cands.length]; rule(`pick:${pick}`); return pick; });
    // P4. Fast circuits liked, and no intervals in the row: one optional slot (a flow or a walk)
    // becomes intervals. For muscle and strength goals the strength sessions themselves run as
    // circuits (dense), so they still count toward weekly sets.
    let dense = false;
    if (likes.includes('circuits')) {
      rule('P4');
      if (row === 'muscle' || row === 'strength') dense = true;
      // (Not in a week under 45 minutes: time comes before what you like, B6.)
      else if (tiny) dense = true;
      else if (!pat.some((k) => k === 'I' || k === 'J')) { const i = pat.findIndex((k) => k === 'F' || k === 'W' || k === 'b'); if (i >= 0) pat[i] = 'I'; else dense = true; }
    }
    // P5. Walks liked: light days lead with the walk, and a fat-loss or fitter row may trade one
    // interval session for the interval walk.
    if (likes.includes('walks')) { rule('P5'); if (row === 'fat' || row === 'fitter') { const i = pat.lastIndexOf('I'); if (i >= 0 && pat.filter((k) => k === 'I').length > 1) { pat[i] = 'V'; rule('P5:walk'); } } }
    // P6. Flows liked: light days lead with the flow (and one pick was a flow, above).
    if (likes.includes('flows')) rule('P6');
    // P8. Strength not among what you'd look forward to: the floor stays, in the format you did
    // pick: as a circuit, or as a short strength part with the kind you like after it.
    let lite = null;
    if (likes.length && !likes.includes('strength')) {
      rule('P8');
      if (likes.includes('circuits')) dense = true;
      else if (row !== 'muscle' && row !== 'strength') lite = likes.includes('flows') ? 'F' : likes.includes('walks') ? 'W' : 'N';
    }

    /* -------- step 4: the overlays for age and conditions (these override the mix) */
    const senior = age >= 65 || cond.has('balance');
    // O1, O3. From 65, or with balance problems: strength on 2 days (3 at most for a muscle or
    // strength goal), balance on 3 days, the other workout days a flow or a walk (R11; Sherrington
    // et al. 2019; WHO 2020).
    if (senior) {
      rule(cond.has('balance') || age >= 75 ? 'O3' : 'O1');
      const keep = row === 'muscle' || row === 'strength' ? 3 : 2;
      let n = 0, alt = 0;
      pat = pat.map((k) => { if (!'Ssm'.includes(k)) return k; n++; return n <= keep ? k : alt++ % 2 ? 'W' : 'F'; });
      // (The strength days spread out again: first, last, and the middle when there are three.)
      const sAt = pat.map((k, i) => ('Ssm'.includes(k) ? i : -1)).filter((i) => i >= 0);
      if (sAt.length >= 2 && pat.length > sAt.length) {
        const want = sAt.length === 2 ? [0, pat.length - 1] : [0, Math.floor((pat.length - 1) / 2), pat.length - 1];
        const ss = sAt.map((i) => pat[i]), others = pat.filter((k, i) => !sAt.includes(i));
        pat = pat.map((_, i) => (want.includes(i) ? ss[want.indexOf(i)] : others.shift()));
      }
      let b = 0;
      pat = pat.map((k) => (('FWb'.includes(k)) && b < 3 ? (b++, 'B') : k));
    }
    // T1 (R19). A kind skipped two weeks running is swapped for the next allowed one (review, below).
    const swap = ev.swap || {};
    pat = pat.map((k) => { const to = swap[k === 'J' ? 'I' : k === 'V' ? 'W' : k]; if (!to || 'Ssm'.includes(k)) return k; rule(`T1:${k}>${to}`); return to; });

    /* -------- the strength floor (R2): two exposures a week, whatever came before */
    const isS = (k) => 'SsmJ'.includes(k);
    for (let guard = 0; pat.filter(isS).length < 2 && guard < 6; guard++) { const i = pat.findIndex((k) => !isS(k)); if (i < 0) break; pat[i] = 'S'; rule('floor'); }

    // O4. Type 2 diabetes: strength on 3 days at most, none back to back where the days allow (as
    // 1.15 has it, src/access.js strengthDays; sessions under 15 minutes keep every day); a day it
    // gives up is a walk. No more than 2 days then pass without a session: light days count, and
    // their walk comes after the main meal.
    if (cond.has('diabetes')) {
      rule('O4');
      const lifts = pat.filter((k) => 'Ssm'.includes(k));
      const keep = Math.min(3, lifts.length);
      if (Mn >= 15 && keep >= 2 && pat.length > keep) {
        const at = spread(wds, keep);
        const rest = pat.filter((k) => !'Ssm'.includes(k)).concat(lifts.slice(keep).map(() => 'W'));
        const ls = lifts.slice(0, keep);
        pat = wds.map((d) => (at.includes(d) ? ls.shift() : rest.shift()));
      }
    }

    // F5, R3. Two interval sessions a week; a third only for the fitter goal with 4 days or more.
    // One past that is a walk.
    const isI = (k) => k === 'I' || k === 'J';
    const iMax = row === 'fitter' && D >= 4 ? 3 : 2;
    let iSeen = 0;
    pat = pat.map((k) => (isI(k) && ++iSeen > iMax && k !== 'J' ? (rule('F5'), 'W') : k));
    // Variety, last (B6): two interval days don't sit on days next to each other while another
    // kind's day could stand between them.
    for (let i = 1; i < pat.length; i++) {
      if (!isI(pat[i]) || !isI(pat[i - 1]) || wds[i] - wds[i - 1] !== 1) continue;
      const j = pat.findIndex((k, n) => n > i && !isI(k) && !isS(k));
      if (j > 0) { const k = pat[i]; pat[i] = pat[j]; pat[j] = k; }
    }

    /* -------- the gates and the breath answer decide each interval slot (step 1, and P1 to P3) */
    const I = gate ? gate.intervals : { max: 'I-2', effort: 'hard', top: 2 };
    let iN = 0;
    const slots = [];
    const mkS = (k) => ({ kind: 'S', fin: k === 's' ? true : null, dense, addon: k === 'm' ? { t: 'M-2', min: 8 } : null });
    for (let i = 0; i < pat.length; i++) {
      const k = pat[i];
      let s;
      if ('Ssm'.includes(k)) s = mkS(k);
      else if (k === 'I' || k === 'J') {
        // P1. You'd rather keep it comfortable: every interval slot is a walk at your own pace (the
        // interval walk at brisk for the fitter goal); for fat loss nothing is lost, as intervals and
        // steady work lose the same fat in less time (Wewege et al. 2017).
        if (q.breath === 'easy') { rule('P1'); s = { kind: 'W', tier: row === 'fitter' ? 'W-2' : 'W-1', own: true }; }
        // E-3. A lighter week: interval sessions are walks that week.
        else if (c.deload) { rule('E3'); s = { kind: 'W', tier: 'W-1' }; }
        else if (I.max == null) { rule('gate:wait'); s = { kind: 'W', tier: 'W-1' }; }
        else if (I.max === 'I-3' || ev.back >= 2) { s = { kind: 'W', tier: 'W-2' }; }
        else if (iN >= iMax) { rule('F5'); s = { kind: 'W', tier: 'W-1' }; }
        else {
          iN++;
          // P2, P3. Fine in short bursts: the low-impact circuit and its ladder. You like pushing hard,
          // with no gate: the circuit for the first two weeks, then standard intervals (level 1 or
          // more, I-2's "who").
          const std = I.max === 'I-2' && q.breath === 'hard' && lvl >= 1 && (c.kweeks || 0) >= 2 && !(ev.back >= 1);
          rule(std ? 'P3' : q.breath === 'hard' ? 'P3:first' : 'P2');
          s = { kind: 'I', tier: std ? 'I-2' : 'I-1' };
        }
        if (k === 'J') s.lift = true;
      } else if (k === 'V') s = q.breath === 'easy' ? { kind: 'W', tier: 'W-2', own: true } : { kind: 'W', tier: 'W-2' };
      else if (k === 'W') s = { kind: 'W', tier: 'W-1' };
      else if (k === 'F') s = { kind: 'F' };
      else if (k === 'C') s = { kind: 'C' };
      else if (k === 'B') s = { kind: 'B' };
      else if (k === 'b') s = age >= 50 ? { kind: 'B' } : { kind: 'W', tier: 'W-1' };
      else s = { kind: 'F' };
      s.wd = wds[i];
      slots.push(s);
    }
    // P1 also takes the finisher off strength days; so do a heart condition and diabetic eye disease
    // (nothing harder than brisk), and a week of intervals at its cap.
    const noFin = q.breath === 'easy' || (gate && (I.max === 'I-3' || I.max == null));
    // O5. Ongoing low back pain: core slots are the Pilates-style mat or the no-bend core (the gate),
    // and at least 3 walks a week whatever the goal (Pocovi et al. 2024). Light days count; with
    // too few, optional slots become walks, then strength days get a walk after them.
    const lightOn = p.lightDays !== false;
    if (cond.has('back')) {
      rule('O5');
      let w = (lightOn ? 7 - slots.length : 0) + slots.filter((s) => s.kind === 'W').length;
      for (const s of slots) { if (w >= 3) break; if (s.kind === 'F' || s.kind === 'C' || (s.kind === 'I' && !s.lift)) { s.kind = 'W'; s.tier = 'W-1'; delete s.lift; w++; } }
      // (Not in a week under 45 minutes, nor from sessions under 30: time comes before this, B6.)
      for (const s of slots) { if (w >= 3 || tiny || Mn < 30) break; if (s.kind === 'S' && !s.addon) { s.addon = { t: 'W-1', min: 10 }; w++; } }
    }

    /* -------- step 6: each slot's minutes, and what else its day holds */
    const walkCap = gate && gate.walk.cap ? gate.walk.cap : 60;
    const addOn = { muscle: 'M-2', strength: 'M-2', fat: 'W-3', fitter: 'W-3', mobility: 'M-2', consistent: likes.includes('walks') ? 'W-3' : 'M-2' }[row];
    slots.forEach((s, i) => {
      s.id = `k:${s.kind.toLowerCase()}:${i}`;
      s.min = Mn;
      if (s.kind === 'S') {
        s.id = null; // (a strength day keeps the engine's own template number)
        if (noFin) s.fin = false;
        else if (tiny && s.fin !== true) s.fin = false;
        // P8, lite: a shorter strength part, then the kind you like for up to 20 minutes. (The
        // report says 10 minutes of strength; 15 or more here, the least that holds two main
        // exercises: the floor is what P8 keeps.)
        if (lite && lite !== 'N' && Mn >= 20 && !s.addon) { s.addon = { t: lite === 'F' ? 'Y-1' : 'W-1', min: clamp(Mn - 15, 5, 20), lite: true }; s.budget = Mn - s.addon.min; return; }
        // Z4. 45 or 60 minutes: strength to 10 minutes short of it, then a 10-minute block of another
        // kind by goal (F6: session length, not intensity, predicted drop-out in interval programmes,
        // Reljic et al. 2019; extrapolated, Low). Mobility for muscle and strength goals, where
        // walking and stretching are free extras; steady cardio for fat loss and fitness.
        // (1.17: 5 minutes of it for a strength goal: the lifting takes the rest. c.old: a week from
        // before, src/brain.js from17.)
        if (Mn >= 45 && !s.addon && !tiny) { rule('Z4'); s.addon = { t: addOn, min: row === 'strength' && !c.old ? 5 : 10 }; }
        if (s.addon && s.addon.t === 'M-2' && Mn < 20) s.addon = null;
        s.budget = s.addon ? Mn - s.addon.min : Mn;
        return;
      }
      s.blocks = blocksFor(s, Mn, { gate, row, age, cond, lvl, q, tiny });
    });
    // O1, O3: where fewer than 3 workout days hold balance, light days do (then strength days'
    // first block).
    const by = {};
    const lightWds = [0, 1, 2, 3, 4, 5, 6].filter((d) => !slots.some((s) => s.wd === d));
    if (senior) {
      let b = slots.filter((s) => s.kind === 'B').length;
      if (lightOn) for (const d of lightWds) { if (b >= 3) break; (by[d] = by[d] || {}).flow = 'B-1'; b++; }
      // (Then a walk's, a flow's or an interval day's first block.)
      for (const s of slots) { if (b >= 3) break; if (s.kind !== 'S' && s.kind !== 'B' && s.min >= 15) { s.bal = true; s.blocks = blocksFor(s, s.min, { gate, row, age, cond, lvl, q, tiny }); b++; } }
      // (Not for a seated plan: its sessions open with seated balance practice already.)
      if (!(gate && gate.flow.seated)) for (const s of slots) { if (b >= 3) break; if (s.kind === 'S' && !s.addon && s.min >= 20) { s.addon = { t: 'B-1', min: 5, first: true }; s.budget = s.min - s.addon.min; b++; } }
      // (Still short, the sessions too short to hold a block too: the last walks or interval days
      // become the balance session, B-1 being 10 minutes. Balance on 3 days is the stronger evidence
      // of the two, Sherrington et al. 2019.)
      for (let i = slots.length - 1; i >= 0 && b < 3; i--) {
        const s = slots[i];
        if (s.kind === 'S' || s.kind === 'B' || s.bal || s.lift) continue;
        const nb = { kind: 'B', wd: s.wd, id: `k:b:${i}`, min: s.min };
        nb.blocks = blocksFor(nb, s.min, { gate, row, age, cond, lvl, q, tiny });
        slots[i] = nb;
        b++;
      }
    }
    // O2. From 50 to 64: one balance block a week, inside a flow session (the engine's own balance
    // practice at the start of two strength sessions covers the warm-up reading).
    if (age >= 50 && age < 65 && !senior) { const f = slots.find((s) => s.kind === 'F'); if (f) { rule('O2'); f.blocks = blocksFor(Object.assign(f, { bal: true }), Mn, { gate, row, age, cond, lvl, q, tiny }); } }

    /* -------- light days */
    // The goal row's light days (B5 step 3): a walk of 12 to 20 minutes and the daily five for muscle
    // and strength, 20 to 30 for fat loss (building the week toward 150 aerobic minutes, Jayedi et
    // al. 2024) and fitness, short mobility most days for the mobility goal. The walk grows 5
    // minutes for each week one was done, to the row's top (W-1's progression).
    const base = { muscle: [12, 20], strength: [12, 20], fat: [20, 30], fitter: [20, 30], mobility: [12, 20], consistent: [12, 20] }[row];
    let walkMin = Math.min(base[1], base[0] + 5 * (c.walks || 0), walkCap);
    if (tiny) walkMin = Math.min(Math.max(10, walkMin), 20);
    const walk = { t: cond.has('diabetes') ? 'W-4' : 'W-1', min: cond.has('diabetes') ? clamp(walkMin, 10, 15) : walkMin, own: q.breath === 'easy' || !!(gate && gate.walk.own) };
    // O8. Bodyweight only with a mobility goal: light-day mobility is 10 minutes (bodyweight
    // training alone showed no gain in range of motion, Alizadeh et al. 2023; four effect sizes, Low).
    const eq = p.equipment || {};
    const bare = !(eq.db && eq.db.length) && !(eq.kb && eq.kb.length) && !eq.band && (p.where || 'home') === 'home';
    let flow = row === 'mobility' ? 'M-2' : 'M-1';
    if (bare && (row === 'mobility' || second === 'mobility')) { rule('O8'); flow = 'M-2'; }
    if (likes.includes('flows')) flow = 'Y-1';
    // One of a fitter row's light walks is the interval walk (not when it's kept comfortable or gated).
    if (row === 'fitter' && lightWds.length && q.breath !== 'easy' && !(gate && gate.walk.cap) && !cond.has('diabetes')) (by[lightWds[0]] = by[lightWds[0]] || {}).walk = 'W-2';
    const light = { on: lightOn, walk, flow, by, lead: likes.includes('walks') ? 'walk' : likes.includes('flows') ? 'flow' : null };

    /* -------- snacks (R10, P7) */
    // On for people who'd look forward to short bursts, who named time, or whose week is under 45
    // minutes: 2 a day on days without a workout, and a strength snack on a day a planned session
    // was missed. Never a notification of their own (the earlier report's H8).
    const sn = gate ? gate.snacks : { tiers: ['S-1', 'S-2', 'S-3'], effort: 'hard', stairs: true };
    const snacksOn = likes.includes('bursts') || q.blocker === 'time' || tiny;
    if (snacksOn) rule('P7');
    const snacks = { on: snacksOn, perDay: 2, tiers: sn.tiers.slice(), effort: sn.effort, rescue: snacksOn || q.blocker === 'restart' };
    if (q.blocker === 'restart') rule('P11');
    if (q.blocker === 'hard') rule('P10');
    if (q.sure === 'very' && lvl >= 1) rule('P12');

    for (const r of (gate ? gate.rows : [])) rule(`gate:${r}`);
    return { row, second, D, M: Mn, chosen, shrunk, tiny, rules, slots, strength: slots.filter((s) => s.kind === 'S').map((s) => s.wd), light, snacks, gate, dense, noFin, likes: q.likes };
  }
  // The n of these weekdays that sit furthest apart (the first kept).
  function spread(wds, n) {
    if (wds.length <= n) return wds;
    let best = null;
    const rec = (i, acc) => {
      if (acc.length === n) {
        const gaps = acc.map((d, j) => (j ? d - acc[j - 1] : d + 7 - acc[acc.length - 1]));
        const cost = [gaps.filter((g) => g <= 1).length, -Math.min(...gaps)];
        if (!best || cost[0] < best.c[0] || (cost[0] === best.c[0] && cost[1] < best.c[1])) best = { c: cost, acc: acc.slice() };
        return;
      }
      for (let j = i; j < wds.length; j++) { acc.push(wds[j]); rec(j + 1, acc); acc.pop(); }
    };
    rec(0, []);
    return best.acc;
  }

  // Step 6's table: what a slot of a kind holds in M minutes, as blocks of templates.
  //   M     I                      F, C, B
  //   10    I-1 at 10              M-1 twice, Y-1, C-1 for 2 rounds, B-1
  //   15    I-1 at 15 (or I-2)     M-2, P-1, C-2
  //   20    I-1 at 20 (or I-2)     Y-2, or P-1 plus M-1
  //   30    I for 20 plus C-1      Y-2 plus P-1
  //   45+   I for 20, strength snack, then M-2      two flows, or a flow plus balance
  // No block of one kind runs much past 20 minutes (F6); what's left of a long day's minutes is a
  // walk, the free extra for every goal (up to 30 minutes of it).
  function blocksFor(s, Mn, o) {
    const g = o.gate || {};
    const flowG = g.flow || {}, coreG = g.core || { tiers: ['C-1', 'C-2', 'C-3', 'P-1'] }, balG = g.balance || { tiers: ['B-1', 'B-2', 'B-3'] }, walkG = g.walk || {};
    const standing = flowG.standing || flowG.seated;
    const coreT = (min) => (coreG.tiers.includes('P-1') && o.cond.has('back') ? 'P-1' : min >= 10 && coreG.tiers.includes('C-2') && o.lvl >= 1 ? 'C-2' : coreG.tiers.includes('C-1') ? 'C-1' : 'C-3');
    const stretchT = (min) => (flowG.seated ? 'M-3' : standing ? 'Y-1' : min >= 8 ? 'M-2' : 'M-1');
    const out = [];
    let left = Mn;
    const add = (t, min, extra) => { const m = Math.min(min, left); if (m < 4) return false; out.push(Object.assign({ t, min: m }, extra || null)); left -= m; return true; };
    const walk = (most) => { const m = Math.min(left, most, walkG.cap || 60); if (m < 10) return; if (walkG.seated) add('W-3', Math.min(m, 20), { seated: true }); else add('W-1', m, { own: !!s.own || !!walkG.own }); };
    // The fitter goal's two-day week: one hard set each of a push, a pull and a leg move, so the
    // session is a strength exposure too (R2). The sets come first, the intervals after (F1), and
    // they stay when the intervals become a walk (a gate, a lighter week, "keep it comfortable").
    if (s.lift) add('S-3', Mn >= 20 ? 6 : 5, { pull: true });
    // A balance block first where the week asks one of this day (from 65 with fewer than 3 balance
    // days, O1; from 50 to 64 inside one flow, O2).
    if (s.bal && Mn >= 15 && s.kind !== 'B') { const two = balG.tiers.includes('B-2') && !(o.age >= 65) && !o.cond.has('balance'); add(two ? 'B-2' : 'B-1', Mn >= 30 ? 10 : 6); }
    if (s.kind === 'I') {
      const size = s.tier === 'I-2' ? (Mn >= 20 ? 20 : Mn >= 15 ? 15 : 12) : Mn >= 20 ? 20 : Mn >= 15 ? 15 : 10;
      if (s.lift) add(s.tier, Mn >= 30 ? 20 : Mn >= 20 ? 14 : Mn >= 15 ? 10 : 5);
      else { add(s.tier, Math.min(size, Mn)); if (Mn >= 45) add('S-3', 6); }
      if (Mn >= 45) add(stretchT(12), 12);
      if (left >= 5) add(coreT(Math.min(10, left)), 10);
      walk(30);
    } else if (s.kind === 'W') {
      const cap = walkG.cap || 60;
      if (walkG.seated) add('W-3', Math.min(left, 20), { seated: true });
      else if (s.tier === 'W-2') { add('W-2', clamp(left, 12, Math.min(30, cap)), { own: !!s.own, brisk: !!(g.intervals && g.intervals.effort === 'brisk') }); if (left >= 10 && !walkG.cap) add(stretchT(left), 12); }
      else { add('W-1', clamp(left, 10, cap), { own: !!s.own || !!walkG.own }); if (left >= 8) add(stretchT(left), 15); }
    } else if (s.kind === 'F') {
      // A flow session: hips and back or a floor flow by its minutes, the standing flow or the
      // seated stretches where the gate says, the Pilates-style mat with low back pain (R9). From
      // 50 to 64 one session a week opens with a balance block (O2); with osteoporosis it holds
      // the tall-posture block (O6).
      if (o.cond.has('osteo') && left >= 20) add('B-3', 6);
      if (flowG.seated) add('M-3', 10);
      else if (standing) add('Y-1', 20);
      else if (o.cond.has('back')) { add('P-1', 15); add('M-1', 5); add('M-2', 12); }
      else if (left >= 20) { add('Y-2', 15); if (left >= 12) add(coreG.tiers.includes('P-1') ? 'P-1' : 'M-2', 15); else add('M-1', 5); if (left >= 10) add('M-2', 12); }
      else if (left >= 15) add('M-2', 15);
      else add('Y-1', 10);
      walk(30);
    } else if (s.kind === 'C') {
      add(coreT(Math.min(Mn, 10)), Mn >= 20 ? 12 : 10);
      if (left >= 5) add(stretchT(Math.min(left, 12)), left < 22 ? 20 : 12);
      walk(30);
    } else if (s.kind === 'B') {
      // Balance: the first session (at a support) from 65 or with the balance flag; the second for
      // 50 to 64, or once the first is done with hands hovering. Then posture work with
      // osteoporosis, a flow, and a walk for the rest (from 65, walking most days: O1).
      const two = balG.tiers.includes('B-2') && !(o.age >= 65) && !o.cond.has('balance');
      add(two ? 'B-2' : 'B-1', two ? 15 : 10);
      if (o.cond.has('osteo')) add('B-3', 6);
      if (left >= 5) add(stretchT(Math.min(left, 12)), Mn >= 30 ? 10 : 12);
      walk(40);
    }
    return out;
  }

  /* ================================================================== a person's week */
  // What a week's prediction reads beside the answers: the workouts done so far, and what the first
  // weeks' re-plan changed (kinds events up to the week).
  function ctxOf(S, ws) {
    const oc = opCache(S);
    if (oc && oc.ctx.has(ws)) return oc.ctx.get(ws);
    const out = ctxOf0(S, ws);
    if (oc) oc.ctx.set(ws, out);
    return out;
  }
  // (What the log says by week, worked out once a piece of work: the weeks with a workout done, and
  // with a walk done, each kind's week from S.kindsFrom; the kinds events by day.)
  function logIndex(S) {
    const b = B();
    const oc = opCache(S);
    if (oc && oc.idx) return oc.idx;
    const done = new Set(), walked = new Set();
    for (const l of S.log || []) {
      if (!l || typeof l.day !== 'number') continue;
      const w = b.weekStart(l.day);
      if (l.type === 'workout' && b.isDone(l)) { done.add(w); if (l.kind === 'walk') walked.add(w); }
      else if (l.type === 'light' && l.walk) walked.add(w);
    }
    const idx = { done: [...done].sort((x, y) => x - y), walked: [...walked].sort((x, y) => x - y), ev: (S.events || []).filter((e) => e && e.type === 'kinds').sort((x, y) => x.day - y.day) };
    if (oc) oc.idx = idx;
    return idx;
  }
  // How many of sorted weeks fall in [lo, hi).
  const countIn = (a, lo, hi) => { let n = 0; for (const w of a) { if (w >= hi) break; if (w >= lo) n++; } return n; };
  function ctxOf0(S, ws) {
    const from = S.kindsFrom != null ? S.kindsFrom : ws;
    const ix = logIndex(S);
    const ev = { full: false, swap: {}, back: 0 };
    let evKey = '';
    for (const e of ix.ev) {
      if (!(e.day <= ws)) break;
      if (e.reset) { ev.swap = {}; ev.back = 0; }
      if (e.size === 'full') ev.full = true;
      if (e.swap) ev.swap[e.swap[0]] = e.swap[1];
      if (e.back) ev.back += e.back;
      evKey = null;
    }
    // (A log entry counts from the day it's on: a week's own workouts count from the week after.)
    return { weeks: countIn(ix.done, -Infinity, ws), kweeks: countIn(ix.done, from, ws), walks: countIn(ix.walked, from, ws), wk: Math.max(0, Math.round((ws - from) / 7)), old: !B().from17(S, ws), ev, evKey: evKey == null ? JSON.stringify(ev) : '', prog: S.kindProg || null, day: ws };
  }
  // The week as predicted for a person (kept for the state and week it was worked out for).
  const memo = new WeakMap();
  // (During one piece of the brain's work, op, a week once worked out is the same week: kept for the
  // piece of work by its settings, as is what came before each week, ctxOf.)
  const opWeeks = new WeakMap();
  function opCache(S) {
    const tok = B().opToken();
    if (!tok) return null;
    let c = opWeeks.get(tok);
    if (!c || c.S !== S) opWeeks.set(tok, (c = { S, weeks: new Map(), ctx: new Map() }));
    return c;
  }
  function base(S, ws, set) {
    const b = B();
    const st = set || b.weekSettings(S, ws);
    const c = opCache(S);
    const sk = `${ws}|${st.days}|${st.weekdays}|${st.minutes}`;
    if (c && c.weeks.has(sk)) return c.weeks.get(sk);
    const out = baseOf(S, ws, st);
    if (c) c.weeks.set(sk, out);
    return out;
  }
  // (Kept by what the prediction reads, so a calendar worked out again after a workout plans only the
  // weeks that workout changes: the profile as the plan reads it, worked out once a piece of work,
  // the week's settings and answers, and what came before it.)
  const profKeys = new WeakMap();
  function profKey(S) {
    const b = B(), tok = b.opToken();
    const k = tok ? profKeys.get(tok) : null;
    if (k && k.S === S) return k.v;
    const v = JSON.stringify(b.planProfile(S.profile));
    if (tok) profKeys.set(tok, { S, v });
    return v;
  }
  function baseOf(S, ws, set) {
    const b = B();
    const st = set || b.weekSettings(S, ws);
    const x = ctxOf(S, ws);
    const a = answersAt(S, ws);
    const key = `${ws}|${st.days}|${st.weekdays}|${st.minutes}|${S.kindsFrom}|${x.weeks}|${x.kweeks}|${x.walks}|${x.wk}|${x.old ? 1 : 0}|${x.evKey}|${a === NO_ANSWERS ? '' : JSON.stringify(a)}|${profKey(S)}`;
    let m = memo.get(S);
    if (m && m.has(key)) return m.get(key);
    const out = predict(Object.assign({}, S.profile, a), st, x);
    out.ws = ws; out.x = { weeks: x.weeks, kweeks: x.kweeks, wk: x.wk };
    if (!m) memo.set(S, (m = new Map()));
    if (m.size > 80) m.delete(m.keys().next().value);
    m.set(key, out);
    return out;
  }
  // F2 (R13): with a muscle or strength goal, no interval session on the day before the day with
  // the most leg sets; it's the interval walk there instead. The strength days come from the base
  // prediction (which this never changes), so the engine's week plan can be asked for its leg day.
  // The leg day is the one in the week's plan as the calendar has it (its phase: an on-ramp week
  // plans other sets than a full one): the calendar's replay passes the phase; asked without one,
  // this asks the calendar, whose replay comes back here with it.
  const legMemo = new WeakMap();
  let asking = false;
  function week(S, ws, set, phase) {
    const wk = base(S, ws, set);
    if (!(wk.row === 'muscle' || wk.row === 'strength') || !wk.slots.some((s) => s.kind === 'I') || !GH.optimizer) return wk;
    // (The leg day is the engine's, which reads the whole state: kept by its stamp.)
    const st = B().stampOf(S);
    let mm = legMemo.get(wk);
    if (!mm) legMemo.set(wk, (mm = new Map()));
    let m = mm.get(st);
    if (m) return m;
    if (!phase && !asking && !set) {
      asking = true;
      try { const c = B().calendar(S, ws + 6); phase = c && c.weeks[ws] ? c.weeks[ws].phase : null; } catch (e) { phase = null; } finally { asking = false; }
      m = mm.get(st);
      if (m) return m;
    }
    mm.set(st, wk); // (asking the engine's week plan comes back here for the strength days)
    const leg = legDay(S, ws, phase);
    m = wk;
    if (leg != null && wk.slots.some((s) => s.kind === 'I' && ((s.wd + 1) % 7) === leg)) {
      const o = optsOf(S, wk);
      m = Object.assign({}, wk, { slots: wk.slots.map((s) => { if (!(s.kind === 'I' && ((s.wd + 1) % 7) === leg)) return s; const w = Object.assign({}, s, { kind: 'W', tier: 'W-2', id: s.id.replace(':i:', ':w:') }); w.blocks = blocksFor(w, s.min, o); return w; }), rules: wk.rules.concat('F2') });
    }
    if (mm.size > 6) mm.delete(mm.keys().next().value);
    mm.set(st, m);
    return m;
  }
  // What blocksFor reads of a person, for a week already predicted.
  const optsOf = (S, wk) => ({ gate: wk.gate, row: wk.row, age: A() ? A().ageOf(S.profile) : null, cond: new Set(A() ? A().conditions(S.profile) : []), lvl: LEVEL[S.profile.experience] || 0, q: answers(S.profile), tiny: wk.tiny });
  // The weekday that carries the most leg sets in the engine's plan for the week (null: none).
  function legDay(S, ws, phase) {
    const O = GH.optimizer;
    let wp = null;
    try { wp = O.weekPlan(S, ws, { phase: phase || { mult: 1, onramp: false, deload: false, idle: false } }); } catch (e) { wp = null; }
    if (!wp || !wp.days) return null;
    let best = null, top = 0;
    for (const d of wp.days) { const n = (d.groupSets && d.groupSets.legs) || 0; if (n > top) { top = n; best = d.offset; } }
    return best;
  }
  // Which of the week's days train strength, for the engine's split (src/brain.js weekInputs):
  // { days, weekdays }, or wk as given when the kinds leave every day to it.
  function strengthDays(S, ws, wk, set) {
    const k = base(S, ws, set);
    const all = B().weekdaysFor({ days: wk.days, weekdays: wk.weekdays });
    const minutes = Math.min(...k.slots.filter((s) => s.kind === 'S').map((s) => s.budget || k.M), 60);
    if (k.strength.length === all.length && k.strength.every((d, i) => d === all[i])) return { days: wk.days, weekdays: wk.weekdays, minutes };
    // (The engine splits a week over two days or more. A week with one strength day, the fitter
    // goal's two-day row, has its second exposure in the interval session: the engine is told of
    // that day too, and the calendar gives the day to the kinds' session, src/brain.js replay.)
    const days = k.strength.slice();
    for (const s of k.slots) { if (days.length >= 2) break; if (s.kind !== 'S' && s.lift) days.push(s.wd); }
    for (const s of k.slots) { if (days.length >= 2) break; if (!days.includes(s.wd)) days.push(s.wd); }
    days.sort((x, y) => x - y);
    return { days: days.length, weekdays: days, minutes };
  }
  // The week's sessions of other kinds, as template entries beside the engine's own.
  function slotsOf(S, ws, set, phase) {
    return week(S, ws, set, phase).slots.filter((s) => s.kind !== 'S').map((s) => ({ idx: s.id, units: [], offset: s.wd, title: titleOf(s, week(S, ws, set, phase).gate), kind: s.kind }));
  }
  const slotOn = (S, day) => { const wk = week(S, B().weekStart(day)); const wd = B().weekday(day); return wk.slots.find((s) => s.wd === wd) || null; };
  // A strength day's minutes for its sets (its add-on block takes the rest), or null for the usual.
  function budget(S, day) {
    const wk = base(S, B().weekStart(day));
    const s = wk.slots.find((x) => x.wd === B().weekday(day));
    const m = dayMinutes(S, day, wk);
    if (s && s.kind === 'S' && s.addon && !addOnFits(S, day, s, wk)) return wk.shrunk || s.budget !== s.min - s.addon.min ? m : null;
    return s && s.kind === 'S' ? Math.max(10, m - (s.min - s.budget)) : wk.shrunk ? m : null;
  }
  // Whether a strength day's block has anything to add for this person: balance practice needs a
  // rung or two beyond the one the session opens with already. (No minutes are kept for a block
  // that would stay empty.)
  function addOnFits(S, day, slot, wk) {
    if (slot.addon.t !== 'B-1') return true;
    const b = B();
    const f = b.filtersFor(S, day);
    return b.rungs(S, 'balance', day).filter((id) => canDo(S, id, day, f, wk.gate, {})).length >= 3;
  }
  // A day's minutes: the time set as it stands that day (a change made mid-week counts from its
  // day), a step less while the plan is at its smaller start (Z1).
  function dayMinutes(S, day, wk) {
    const m = minutesOf(B().settingsAt(S, day).minutes || S.profile.minutes);
    // (At the smaller start, the step the week took: none where it would drop under 45 a week.)
    return wk.shrunk && wk.M < wk.chosen.minutes ? stepDown(m) : m;
  }
  // 1.17: whether a day's strength runs as a circuit (fast circuits are what they'd look forward to, P4
  // and P8), and whether its second exercises turn by the week (P9: they get bored). src/brain.js.
  const dense = (S, day) => !!base(S, B().weekStart(day)).dense;
  const bored = (S, day) => base(S, B().weekStart(day)).rules.includes('P9');
  // Whether a strength day has a finisher: true (planned: the fat-loss and fitter rows' S+), false
  // (none), null (when there's time for one, as before).
  function finisher(S, day) {
    const s = base(S, B().weekStart(day)).slots.find((x) => x.wd === B().weekday(day));
    return s && s.kind === 'S' ? s.fin : null;
  }
  // The block of another kind a strength day holds beside its sets (Z4, the mobility row's two-day
  // week, a walk with low back pain, balance first from 65): added once the sets are fitted to the
  // minutes they have. Stretches and a walk are the session's cool-down (the player runs them as it
  // does any); balance is practice at the start, on the balance ladder like the engine's own.
  function addOn(S, s, day) {
    const b = B();
    const slot = base(S, b.weekStart(day)).slots.find((x) => x.wd === b.weekday(day));
    const a = slot && slot.kind === 'S' ? slot.addon : null;
    if (!a || s.custom) return;
    const wk = base(S, b.weekStart(day));
    if (!addOnFits(S, day, slot, wk)) return;
    s.setBudget = s.budget != null ? s.budget : slot.budget; // (the minutes the sets were fitted to)
    s.budget = slot.min; // (the day's minutes, sets and block together)
    const f = b.filtersFor(S, day);
    if (a.t === 'W-1' || a.t === 'W-3') {
      // (The easy cardio the fit may have added grows to the block's minutes; else the block is it.)
      const room = Math.floor(slot.min - b.estimate(S, s));
      const have = (s.mobility || []).find((m) => m.cardio);
      // (addonSec: what the block added to it, so what the sets left is still told apart.)
      if (have) { if (room >= 1) { have.target += room * 60; have.addonSec = room * 60; } s.addon = a.t; return; }
      const seated = wk.gate && wk.gate.walk.seated;
      const id = seated ? 'fin_seat_march' : 'walk';
      if (room < 4 || !canDo(S, id, day, f, null, {})) return;
      s.mobility = [{ kind: 'mobility', moveId: id, name: seated ? 'Steady seated march' : a.t === 'W-1' ? 'Brisk walk' : 'Brisk walk or march on the spot', timed: true, target: Math.min(room, 30) * 60, uni: false, cardio: true, addon: true }].concat(s.mobility || []);
      s.addon = a.t;
    } else if (a.t === 'B-1') {
      const have = s.items.filter((it) => it.group === 'balance').map((it) => it.moveId);
      const list = b.rungs(S, 'balance', day).filter((id) => !have.includes(id) && canDo(S, id, day, f, wk.gate, {}));
      const st = S.prog.balance;
      const at = st ? Math.max(0, list.indexOf(st.rung)) : 0;
      const pick = list.slice(Math.max(0, at - 1), Math.max(0, at - 1) + (have.length ? 2 : 3));
      const extra = pick.map((id) => { const m = M().MOVES[id]; return { kind: 'move', fam: 'balance', moveId: id, name: m.name, group: 'balance', sets: 2, target: m.start, timed: !!m.timed, uni: !!m.uni, rest: 30, load: b.loadInfo(S, m, day), swappedFrom: null, superset: null, skill: true }; });
      const first = s.items.filter((it) => it.skill), rest = s.items.filter((it) => !it.skill);
      s.items = first.concat(extra, rest);
      // (Inside the day's minutes: the practice gives up a set, then a move, before the sets do.)
      for (let k = extra.length - 1; k >= 0 && b.estimate(S, s) > slot.min + 0.4; k--) { if (extra[k].sets > 1) { extra[k].sets = 1; k++; continue; } s.items.splice(s.items.indexOf(extra[k]), 1); extra.pop(); }
      if (!extra.length) return;
      s.addon = a.t;
      (s.notes = s.notes || []).unshift({ kind: 'support', text: 'Balance first: stand within reach of a counter or sturdy chair.' });
    } else {
      // (The block takes the minutes the sets left of the day's, up to 15: the fit fills a session
      // to about 92% of the time its sets have.)
      // The session's own stretches for the day's muscles stay; the block follows them. Where this
      // body can do too little of it to fill its minutes, the next flow the gate allows adds on.
      const keep = s.mobility || [];
      const fl = wk.gate ? wk.gate.flow : {};
      const holds = [];
      const now = b.from17(S, day), ctx = { hard: 0, aerobic: 0, balance: 0, row: wk.row, lastBreath: now };
      for (const t of [a.t].concat((fl.seated ? ['M-3'] : fl.standing ? ['Y-1', 'M-3'] : ['M-2', 'Y-1', 'M-1']).filter((x) => x !== a.t))) {
        const room = Math.floor(slot.min - b.estimate(S, Object.assign({}, s, { mobility: keep.concat(holds) })));
        if (room < 4 || (now && holds.reduce((a, m) => a + m.target + 5, 0) >= 48 * a.min)) break;
        // (Sized from the stretches the cool-down doesn't hold already.)
        const held = keep.concat(holds).map((m) => m.moveId);
        const f2 = Object.assign({}, f, now ? { used: held } : { skip: b.tweaksOf(S).avoid.concat(held) });
        const r = block(S, day, { t, min: clamp(room - 1, 4, Math.max(now ? a.min : 15, a.min)) }, f2, wk.gate, ctx);
        // A one-sided stretch is held on each side: the player's cool-down runs one hold a step.
        for (const [it, , side] of r.order) { if (keep.some((m) => m.moveId === it.moveId)) continue; holds.push({ kind: 'mobility', moveId: it.moveId, name: side ? `${it.name}, ${side === 'L' ? 'one side' : 'other side'}` : it.name, timed: true, target: it.target, uni: false, addon: true }); }
      }
      // (Inside the day's minutes: the block gives up its last holds.)
      const over = () => b.estimate(S, Object.assign({}, s, { mobility: keep.concat(holds) })) > slot.min + 0.4;
      while (holds.length > 2 && over()) holds.pop();
      if (holds.length < 2 || over()) return;
      if (now && ctx.breathe) {
        const c = breathing(S, day, f, wk.gate, 60);
        if (c) { holds.push({ kind: 'mobility', moveId: c.moveId, name: c.name, timed: true, target: 60, uni: false, addon: true }); if (over()) holds.pop(); }
      }
      s.mobility = keep.concat(holds);
      s.keepMobility = true;
      s.addon = a.t;
    }
  }

  /* ================================================================== templates */
  // The sessions of each kind (the research's A1 to A8), as lists of moves; `|` separates a
  // station's choices, easiest first. A move a person can't do today (kit, a joint on a break, a
  // gate, why()) gives way to the next choice, and a station with none is left out.
  const T = {
    // I-1, the low-impact circuit: one from each line, no jumping, nothing head-down.
    'I-1': ['cir_sts|cir_squat_calf|cir_lunge', 'fin_step_jacks|cir_reach_squat|fin_swing', 'cir_march|cir_knee_elbow', 'cir_side_reach|cir_skater', 'cir_box|cir_incline_push|cir_push_press'],
    'I-1s': ['fin_seat_march', 'fin_seat_box', 'cir_seat_jack', 'fin_seat_march'],
    // I-2, standard intervals: four moves cycled.
    'I-2': ['fin_jacks|cir_skater_hop', 'fin_squat_thrust|fin_pulse', 'fin_climbers|fin_march', 'cir_skater_hop|fin_pulse|cir_thruster'],
    // W-3, the indoor steady circuit: 60 s each, cycled, no rests.
    'W-3': ['fin_march_easy', 'fin_step', 'cir_march', 'st_heel_dig', 'cir_side_reach'],
    'W-3s': ['fin_seat_march', 'fin_seat_box', 'cir_seat_jack'],
    // M-1, the daily five: hip flexor, hamstring, upper back, chest, calf.
    'M-1': ['mob_hipflexor|mob_quad', 'mob_hamfloss|mob_seat_ham', 'mob_openbook|mob_seat_twist|mob_chair_ext', 'mob_chest|mob_seat_chest', 'mob_calf|mob_ankle_circles'],
    // M-2, hips and back: two moving, then holds, then slow breathing.
    'M-2': ['mob_catcow|wu_march', 'mob_wgs|wu_legswing', 'mob_9090|flow_side_lunge', 'mob_fig4|mob_seat_fig4', 'mob_hipflexor|mob_quad', 'flow_side_lunge', 'mob_child|flow_half_fold', 'mob_knee_chest|mob_hamfloss|mob_seat_ham', 'mob_breathe|flow_breathe'],
    // M-3, the desk reset: standing or seated, no floor.
    'M-3': ['mob_neck', 'mob_seat_chest|mob_chest', 'mob_seat_fig4', 'mob_chair_ext', 'mob_wrist', 'mob_seat_twist', 'mob_seat_ham', 'mob_ankle_circles'],
    // C-1, the core five: no bending of the spine.
    'C-1': ['ab_deadbug|pil_toe_tap|co_pelvic', 'side_knee|side_stand', 'co_birddog|back_birddog', 'core_bridge_march|gl_bridge', 'core_plank|co_wall_plank'],
    // C-3, standing core (seated versions for a seated plan).
    'C-3': ['ab_stand_crunch|co_seat_brace', 'co_wall_plank|co_seat_lean', 'side_carry|side_stand|bal_seat_reach', 'core_hinge_reach|hp_seat_hinge'],
    // Y-1, the standing flow: no floor, nothing head-down.
    'Y-1': ['flow_mountain', 'flow_half_fold', 'flow_chair', 'flow_warrior2', 'flow_side_angle', 'flow_side_lunge', 'bal_one_wall|bal_tandem_wall', 'flow_breathe'],
    // Y-2, the floor flow.
    'Y-2': ['mob_catcow', 'flow_down_dog|mob_child', 'mob_hipflexor', 'flow_half_split|mob_hamfloss', 'flow_sphinx|co_prone_lift', 'mob_child', 'gl_bridge|hg_bridge', 'mob_openbook', 'mob_fig4', 'mob_breathe'],
    // P-1, the Pilates-style mat.
    'P-1': ['pil_heel_slide', 'pil_toe_tap', 'gl_bridge|hg_bridge', 'hp_side_lift', 'pil_clam', 'co_birddog|back_birddog', 'pil_swim'],
    // B-1, steady ten, at a counter or sturdy chair; B-2, move and balance; B-3, tall posture.
    'B-1': ['bal_narrow|bal_tandem_wall|bal_seat_reach', 'bal_tandem_wall|bal_tandem', 'bal_one_wall', 'cir_sts|sq_sts', 'lg_heel_wall|ls_heel'],
    'B-2': ['fin_step', 'bal_back_walk', 'bal_step', 'bal_clock', 'bal_walk|bal_tandem', 'bal_one|bal_one_wall'],
    'B-3': ['co_prone_lift|wu_angels', 'raise_prone_y|wu_angels', 'rear_towel|bk_stand_squeeze', 'mob_chin', 'mob_chair_ext'],
    // Snacks: stairs or a fast march; the sit-to-stand minute; a sitting break.
    'S-1': ['snack_stairs|cir_march|fin_seat_march'], 'S-2': ['snack_sts'], 'S-4': ['fin_march_easy|fin_seat_march', 'lg_heel_wall|ls_heel', 'cir_sts|sq_sts'],
  };
  // 1.17's stations, with more to take turns with (pickMoves' turn): src/brain.js from17.
  const T17 = {
    'I-2': ['fin_jacks|cir_skater_hop|fin_step_jacks', 'fin_squat_thrust|fin_pulse|cir_squat_calf', 'fin_climbers|cir_knee_elbow|cir_incline_push', 'cir_skater_hop|cir_thruster|fin_swing'],
  };
  const TITLES = { I: 'Intervals', W: 'Walk', F: 'Mobility flow', C: 'Core and back', B: 'Balance', N: 'Snack' };
  const TIER_NAME = {
    'I-1': 'Low-impact circuit', 'I-2': 'Intervals', 'I-3': 'Interval walk', 'W-1': 'Brisk walk', 'W-2': 'Interval walk', 'W-3': 'Indoor steady circuit', 'W-4': 'After-meal walk',
    'M-1': 'Daily five', 'M-2': 'Hips and back', 'M-3': 'Desk reset', 'C-1': 'Core five', 'C-2': 'Core ten', 'C-3': 'Standing core', 'Y-1': 'Standing flow', 'Y-2': 'Floor flow', 'P-1': 'Pilates-style mat',
    'B-1': 'Steady ten', 'B-2': 'Move and balance', 'B-3': 'Tall posture', 'S-1': 'Stairs or fast march', 'S-2': 'Sit-to-stand minute', 'S-3': 'Strength snack', 'S-4': 'Sitting break', 'E-2': 'Reset',
  };
  const KIND_OF = { I: 'intervals', W: 'walk', F: 'flow', C: 'core', B: 'balance', N: 'snack', S: 'strength' };
  const titleOf = (s, gate) => { const t = ((s.blocks || []).find((x) => x.t !== 'S-3') || {}).t; return s.kind === 'W' ? (t === 'W-3' || (gate && gate.walk.seated) ? 'Steady cardio' : s.tier === 'W-2' ? 'Interval walk' : 'Walk') : s.kind === 'F' && t === 'P-1' ? 'Core and back' : TITLES[s.kind] || 'Workout'; };

  // Whether a person can do a move today: their kit, a hidden move, a joint on a break or marked
  // careful, no jumping, and the body's rules (GH.access.why); plus what the kind's gate adds.
  function canDo(S, id, day, f, gate, o) {
    const m = M().MOVES[id];
    if (!m || !M().allowed(m, f.eq) || (S.excluded || []).includes(id)) return false;
    const joints = m.joints || [];
    if (joints.some((j) => f.avoidJoints.includes(j))) return false;
    if (m.impact && (f.noImpact || !(o && o.jumps))) return false;
    if ((m.impact || m.complex) && joints.some((j) => f.careful.includes(j))) return false;
    const ac = A();
    if ((ac && ac.why(S.profile, m, day)) || B().notFor(S, id, day)) return false;
    if (f.skip && f.skip.includes(id)) return false;
    if (gate) {
      const I = gate.intervals, fl = gate.flow;
      if (o && o.circuit) {
        if (I.noLunge && m.deep) return false;
        if ((I.standing || I.noFloor) && m.pos !== 'stand' && m.pos !== 'seat') return false;
        if (I.seated && m.pos !== 'seat') return false;
        if (I.support && m.oneLeg && !m.support) return false;
      }
      if (fl.noKneel && m.pos === 'kneel') return false;
      if ((fl.standing || fl.seated) && (m.pos === 'floor' || m.pos === 'kneel') && !(o && o.floorOk)) return false;
      if (fl.seated && m.pos !== 'seat') return false;
      if (gate.balance.support && m.group === 'balance' && !m.support && m.pos !== 'seat') return false;
    }
    return true;
  }
  // A template's moves for this person: each station's first choice they can do.
  // (1.17: o.turn, which of the plan's interval sessions this is, takes the stations round their
  // choices, so two sessions running are never the same one: the easiest two of each from the start,
  // the next after four sessions done (o.n). f.used: moves the session holds already; their whole
  // station is left out, so a stretch done once isn't swapped for a march.)
  function pickMoves(S, key, day, f, gate, o) {
    const out = [];
    if (!f.skip) f = Object.assign({}, f, { skip: B().tweaksOf(S).avoid }); // (moves a plan tweak leaves out)
    const turn = o && o.turn != null ? o.turn : null;
    ((turn != null && T17[key]) || T[key] || []).forEach((line, k) => {
      const all = line.split('|');
      if (f.used && all.some((x) => f.used.includes(x))) return;
      const can = all.filter((x) => !out.includes(x) && !(o && o.both === false && M().MOVES[x].uni) && canDo(S, x, day, f, gate, o));
      const open = turn == null ? 1 : Math.min(can.length, 2 + Math.floor((o.n || 0) / 4));
      if (can.length) out.push(can[turn == null ? 0 : (turn + k) % open]);
    });
    return out;
  }
  const item = (S, id, day, group, target, sets, rest, label, extra) => {
    const m = M().MOVES[id];
    return Object.assign({ kind: 'kind', play: 'interval', moveId: id, name: m.name, group: group || m.group, sets, target, timed: true, uni: !!m.uni, rest: rest || 0, load: m.load ? B().loadInfo(S, m, day) : null, superset: null, label }, extra || null);
  };

  // The interval ladder (R3): 20 s on and 40 s easy, then 30/30, then 40/20; the gate caps it (30/30
  // with high blood pressure or seated). S.kindProg.i.step holds the step.
  const LADDER = [[20, 40], [30, 30], [40, 20]];
  const iStep = (S, gate) => clamp(((S.kindProg || {}).i || {}).step || 0, 0, gate ? gate.intervals.top : 2);
  // A support for balance, by how the sessions have gone (S.kindProg.b.sup): two hands, one hand,
  // fingertips, hands hovering.
  const SUPPORT = ['Two hands on the counter.', 'One hand on the counter.', 'Fingertips on the counter.', 'Hands hovering over the counter.'];

  // A block's items and running order. Returns { items, order: [[item, set, side, rest]], min }.
  function block(S, day, blk, f, gate, ctx) {
    const b = B();
    const t = blk.t, min = blk.min;
    const items = [], order = [];
    const label = TIER_NAME[t];
    const seq = (ids, group, secs, rounds, gap) => {
      const list = ids.map((id) => item(S, id, day, group, Math.round(clamp(secs, M().MOVES[id].range[0], Math.max(M().MOVES[id].range[1], secs))), rounds, gap || 0, label));
      for (let r = 0; r < rounds; r++) for (const it of list) { if (it.uni) { order.push([it, r, 'L', 0]); order.push([it, r, 'R', gap || 0]); } else order.push([it, r, null, gap || 0]); }
      items.push(...list);
      return list;
    };
    // Seconds one round of a sequence takes (each hold, a 3 s count-in, both sides of a one-sided move).
    const roundSecs = (ids, secs, gap) => ids.reduce((a, id) => a + (M().MOVES[id].uni ? 2 : 1) * (secs + 3) + (gap || 0), 0);
    if (t === 'I-1' || t === 'I-2') {
      const I = gate.intervals;
      const std = t === 'I-2';
      const now = b.from17(S, day), iDone = ((S.kindProg || {}).i || {}).n || 0;
      const ids = pickMoves(S, std ? 'I-2' : I.seated ? 'I-1s' : 'I-1', day, f, gate, Object.assign({ circuit: true, jumps: std }, now ? { turn: ctx.turn || 0, n: iDone, both: min >= 15 } : null)); // (changing sides takes time ten minutes don't have)
      // (Nothing of the circuit left for this body: the steady circuit's easy moves stand in.)
      const list = ids.length >= 2 ? ids : pickMoves(S, I.seated ? 'W-3s' : 'W-3', day, f, gate, { circuit: true });
      const step = iStep(S, gate);
      const [work, easy] = std ? (step >= 2 ? [40, 20] : [30, 30]) : LADDER[step];
      // I-1: 4 stations for 2 rounds in 10 minutes, 4 for 3 in 15, 5 for 3 in 20. I-2: 8, 10 or 12
      // bouts (the first week 2 short of the count). Hard work stays at 10 minutes a session or under.
      const n = std ? Math.min(4, list.length) : min >= 20 ? Math.min(5, list.length) : Math.min(4, list.length);
      // (1.17: each session starts a station further on, and leaves out a different one where there are
      // more than it holds.)
      const k0 = now && list.length > 1 ? (ctx.turn || 0) % list.length : 0;
      const stations = list.slice(k0).concat(list.slice(0, k0)).slice(0, Math.max(1, n));
      const warm = std || min >= 20 ? 3 : 2;
      let bouts = std ? (min >= 20 ? 12 : min >= 15 ? 10 : 8) - (((S.kindProg || {}).i || {}).n ? 0 : 2) : Math.max(2, Math.round((min - warm - (min >= 20 ? 2 : min >= 15 ? 1 : 0)) / stations.length)) * stations.length;
      while (bouts * work > 600 && bouts > stations.length) bouts -= stations.length;
      const rounds = Math.max(2, Math.ceil(bouts / stations.length));
      // (1.17: a one-sided station does both sides every round, half the time each, as a finisher
      // does. Turn about, three rounds gave one side two of them.)
      const its = stations.map((id, k) => item(S, id, day, 'conditioning', now && M().MOVES[id].uni ? b.sideSecs(work) : work, Math.ceil((bouts - k) / stations.length), easy, std ? 'Intervals' : 'Circuit', { aim: ctx.easeIn ? 'easy' : I.effort }));
      let done = 0;
      for (let r = 0; r < rounds && done < bouts; r++) for (const it of its) {
        if (done >= bouts) break;
        if (r >= it.sets) continue;
        if (now && it.uni) order.push([it, r, 'L', 0, 1], [it, r, 'R', easy, 2]);
        else order.push([it, r, it.uni ? (r % 2 ? 'R' : 'L') : null, easy]);
        done++;
      }
      items.push(...its.filter((it) => it.sets > 0));
      // (The 15 and 20 minute sizes end with a minute or two of easy walking.)
      const tail = min >= 20 ? 120 : min >= 15 ? 60 : 0;
      if (tail && canDo(S, I.seated ? 'fin_seat_march' : 'walk', day, f, null, {})) { const w = item(S, I.seated ? 'fin_seat_march' : 'walk', day, 'conditioning', tail, 1, 0, 'Easy', I.seated ? { name: 'Easy seated march' } : { name: 'Easy walk', cardio: true, aim: 'walk' }); items.push(w); order.push([w, 0, null, 0]); }
      ctx.hard += (bouts * work) / 60;
      ctx.effort = I.effort;
      ctx.intervals = { work, easy, bouts, step, std };
    } else if (t === 'W-1' || t === 'W-4' || t === 'W-2' || t === 'I-3') {
      // (aim: the effort each part asks for, which a live heart rate is held against: src/hr.js.)
      const mk = (name, secs, sets, aim) => item(S, 'walk', day, 'conditioning', secs, sets, 0, 'Walk', { name, cardio: true, aim });
      if (t === 'W-2' || t === 'I-3') {
        // The interval walk (Nemoto et al. 2007): 3 minutes easy then 3 fast, 3 to 5 rounds; the
        // starter is 2 fast and 3 easy. Fast is "can talk in short sentences, can't sing".
        const starter = !(((S.kindProg || {}).w || {}).n >= 2);
        const fast = starter ? 120 : 180;
        const rounds = clamp(Math.floor((min * 60) / (180 + fast)), 2, 5);
        const easy = mk('Easy walk', 180, rounds, 'walk'), quick = mk(blk.brisk || blk.own ? 'Brisk walk' : 'Fast walk', fast, rounds, blk.own ? 'easy' : blk.brisk ? 'brisk' : 'fast');
        for (let r = 0; r < rounds; r++) { order.push([easy, r, null, 0]); order.push([quick, r, null, 0]); }
        items.push(easy, quick);
        ctx.aerobic += (rounds * (180 + fast)) / 60;
        ctx.walk = { rounds, fast, own: !!blk.own };
      } else {
        // The brisk walk: 2 minutes easy, brisk ("you can talk but not sing"), the last 2 easy.
        const m2 = Math.max(6, min);
        const easy = mk('Easy walk', 120, 2, 'walk'), brisk = mk(blk.own ? 'Walk at your own pace' : t === 'W-4' ? 'Easy to brisk walk' : 'Brisk walk', (m2 - 4) * 60, 1, blk.own ? null : t === 'W-4' ? 'easy' : 'brisk');
        order.push([easy, 0, null, 0], [brisk, 0, null, 0], [easy, 1, null, 0]);
        items.push(easy, brisk);
        ctx.aerobic += m2;
        ctx.walk = { own: !!blk.own, meal: t === 'W-4' };
      }
    } else if (t === 'W-3') {
      // The indoor steady circuit: 60 s each, cycled, no rests, effort 4 to 6 of 10.
      const ids = pickMoves(S, blk.seated || gate.walk.seated ? 'W-3s' : 'W-3', day, f, gate, { circuit: true });
      if (ids.length) {
        const total = Math.max(ids.length, Math.round((min * 60) / 63));
        const its = ids.map((id, k) => item(S, id, day, 'conditioning', 60, Math.ceil((total - k) / ids.length), 0, 'Steady', { aim: 'easy' }));
        for (let n = 0; n < total; n++) order.push([its[n % ids.length], Math.floor(n / ids.length), null, 0]);
        items.push(...its.filter((it) => it.sets > 0));
        ctx.aerobic += total;
      }
    } else if (t === 'M-1' || t === 'M-2' || t === 'M-3' || t === 'Y-1' || t === 'Y-2' || t === 'E-2') {
      const key = t === 'E-2' ? 'Y-1' : t;
      let ids = pickMoves(S, key, day, f, gate, { floorOk: false });
      // (Too few left for this body: the standing, then the seated stretches.)
      if (ids.length < 3 && key !== 'M-3') ids = pickMoves(S, gate.flow.seated ? 'M-3' : 'Y-1', day, f, gate, {});
      if (ids.length < 3) ids = pickMoves(S, 'M-3', day, f, gate, {});
      // (1.17: slow breathing lying down comes once, at the very end of the session: compose and addOn
      // put it there. It used to sit wherever a block ended, with standing work after it.)
      const now = b.from17(S, day);
      if (ctx.lastBreath) { const n0 = ids.length; ids = ids.filter((id) => !/breathe/.test(id)); if (ids.length < n0) ctx.breathe = true; }
      // Holds of 30 s (60 s an area for the two sides; ACSM's dose, Garber et al. 2011), 45 then 60
      // for a mobility goal as its sessions add up; a flow's shapes 4 slow breaths (about 25 s), 6 on
      // a reset. No area past 4 minutes a session (more adds nothing, Ingram et al. 2025).
      const grow = ctx.row === 'mobility' ? clamp(Math.floor((((S.kindProg || {}).f || {}).n || 0) / 4), 0, 2) : 0;
      let secs = t === 'Y-1' || t === 'Y-2' ? 25 : t === 'E-2' ? 38 : t === 'M-3' ? 25 : 30 + 15 * grow;
      const fits = (n, s, r) => roundSecs(ids.slice(0, n), s) * r <= min * 60;
      let n = ids.length, rounds = 1;
      while (n > 3 && !fits(n, secs, 1)) n--;
      // (1.17: a longer hold, to a minute, or 40 s in a flow, before a stretch comes round again.)
      const most = t === 'Y-1' || t === 'Y-2' || t === 'M-3' ? 40 : 60;
      while (now && secs < most && fits(n, secs + 5, 1)) secs += 5;
      while (rounds < 3 && fits(n, secs, rounds + 1) && (secs * (rounds + 1)) <= 240) rounds++;
      // (Longer holds, to 45 s, where another round doesn't fit: the minutes are there to use.)
      while (secs < 45 && fits(n, secs + 5, rounds) && (secs + 5) * rounds <= 240) secs += 5;
      seq(ids.slice(0, n), 'mobility', secs, rounds);
      if (t === 'E-2' && !ctx.lastBreath) seq(pickMoves(S, 'M-2', day, f, gate, {}).filter((id) => /breathe/.test(id)).slice(0, 1), 'mobility', 120, 1);
    } else if (t === 'P-1') {
      // The Pilates-style mat: 8 to 10 slow reps each (about 40 s), one round; two at 15 minutes.
      let ids = pickMoves(S, 'P-1', day, f, gate, { floorOk: true });
      if (ids.length < 3) ids = pickMoves(S, 'C-3', day, f, gate, {});
      const rounds = min >= 15 && roundSecs(ids, 40) * 2 <= min * 60 + 30 ? 2 : 1;
      let n = ids.length;
      while (n > 3 && roundSecs(ids.slice(0, n), 40) * rounds > min * 60 + 30) n--;
      seq(ids.slice(0, n), 'abs', 40, rounds);
    } else if (t === 'C-1' || t === 'C-3') {
      // The core five (no bending), 15 s to change over: one round in 5 minutes, two in 10. Holds of
      // 20 to 30 s, 5 s longer for every 3 sessions done, to the gate's most (30 s with high blood
      // pressure, with a breathing cue).
      let ids = pickMoves(S, t, day, f, gate, { floorOk: t === 'C-1' });
      if (ids.length < 3) ids = pickMoves(S, 'C-3', day, f, gate, {});
      const more = clamp(Math.floor((((S.kindProg || {}).c || {}).n || 0) / 3) * 5, 0, 30);
      const secs = clamp(25 + more, 20, gate.core.hold);
      let rounds = 1;
      while (rounds < 3 && roundSecs(ids, secs, 12) * (rounds + 1) <= min * 60 + 20) rounds++;
      seq(ids, 'abs', secs, rounds, 12);
    } else if (t === 'C-2') {
      // Core ten: a crunch-line and a reverse-crunch-line move on their own ladders (10 reps, so a
      // session's crunch-type reps stay at 60 or under, the earlier report's A3), a plank and a
      // side plank, for 3 rounds.
      const lad = [['absLoad', 'abs'], ['abs', 'abs']].map(([fam, group]) => b.itemFor(S, { fam: b.famFor(S, fam, day), sets: 3, group }, day)).filter(Boolean);
      const seen = new Set();
      const ladder = lad.filter((it) => !seen.has(it.moveId) && seen.add(it.moveId));
      // (capped, 1.17: ten reps of a level done for more says nothing about that level, so it doesn't
      // move on from them: src/brain.js progress.)
      for (const it of ladder) { it.play = 'set'; it.rest = 20; it.label = label; if (!it.timed) { if (it.target > 10 && b.from17(S, day)) it.capped = true; it.target = Math.min(it.target, 10); } }
      const holds = pickMoves(S, 'C-1', day, f, gate, { floorOk: true }).filter((id) => /plank|side_/.test(id)).slice(0, 2).map((id) => item(S, id, day, 'abs', clamp(25, 20, gate.core.hold), 3, 15, label));
      const all = ladder.concat(holds);
      for (let r = 0; r < 3; r++) for (const it of all) { if (it.uni) { order.push([it, r, 'L', 0]); order.push([it, r, 'R', it.rest]); } else order.push([it, r, null, it.rest]); }
      items.push(...all);
    } else if (t === 'B-1' || t === 'B-2' || t === 'B-3') {
      // Balance: stations of 45 s with 15 to change over, two rounds; posture: 40 s each, two rounds.
      const ids = pickMoves(S, t, day, f, gate, { floorOk: t === 'B-3' && !gate.flow.standing });
      const secs = t === 'B-3' ? 40 : t === 'B-1' ? 30 : 30;
      let rounds = 2;
      if (roundSecs(ids, secs, 12) * 2 > min * 60 + 30) rounds = 1;
      let n = ids.length;
      while (n > 2 && roundSecs(ids.slice(0, n), secs, 12) * rounds > min * 60 + 45) n--;
      seq(ids.slice(0, n), t === 'B-3' ? 'posture' : 'balance', secs, rounds, 12);
      if (t !== 'B-3') { ctx.balance += (roundSecs(ids.slice(0, n), secs, 12) * rounds) / 60; ctx.support = clamp(((S.kindProg || {}).b || {}).sup || 0, 0, gate.balance.support ? 2 : 3); }
    } else if (t === 'S-3') {
      // The strength snack: one set each at your level, stopping 1 or 2 reps short: a push, a leg
      // move (and a pull where asked), then a plank. Each is its ladder's own move, so it moves on.
      const fams = blk.pull ? [['push', 'chest'], ['row', 'back'], ['squat', 'legs']] : [['push', 'chest'], ['squat', 'legs']];
      for (const [fam, group] of fams) {
        const it = b.itemFor(S, { fam: b.famFor(S, fam, day), sets: 1, group }, day);
        if (!it) continue;
        it.play = 'set'; it.rest = 30; it.label = label;
        items.push(it);
        if (it.uni) { order.push([it, 0, 'L', 0]); order.push([it, 0, 'R', it.rest]); } else order.push([it, 0, null, it.rest]);
      }
      const pl = ['core_plank', 'co_wall_plank', 'co_seat_brace'].find((id) => canDo(S, id, day, f, gate, { floorOk: true }));
      if (pl && !blk.pull) { const it = item(S, pl, day, 'abs', clamp(30, 15, gate.core.hold), 1, 0, label); items.push(it); order.push([it, 0, null, 0]); }
      ctx.lift = true;
    } else if (t === 'S-1' || t === 'S-2' || t === 'S-4') {
      const ids = pickMoves(S, t, day, f, gate, {});
      seq(ids, 'conditioning', t === 'S-4' ? 30 : 60, 1);
      ctx.aerobic += ids.length * (t === 'S-4' ? 0.5 : 1);
    }
    return { items, order };
  }

  /* ================================================================== a kind's session */
  // The session for a kind's slot on a day, in the shape a strength session has (warm-up, items,
  // notes, estimateMin, groups) so Today, Plan and the player show and run it as they do those.
  // Its running order (s.order) is played through steps(), below.
  function buildSession(S, day, tpl, opts) {
    const b = B();
    const o = opts || {};
    const ws = b.weekStart(day);
    const wk = week(S, ws);
    const slot = wk.slots.find((s) => s.id === tpl) || fallbackSlot(tpl, wk);
    // (Short on time: the kind's 10-minute size, or the minutes asked for. Minutes changed mid-week: the day's own.)
    const m = o.short ? Math.min(Number(o.minutes) || 10, dayMinutes(S, day, wk)) : dayMinutes(S, day, wk);
    const blocks = m === slot.min ? slot.blocks : blocksFor(o.short ? Object.assign({}, slot, { lift: false, bal: false }) : slot, m, optsOf(S, wk));
    return compose(S, day, blocks, { kind: KIND_OF[slot.kind] || 'flow', title: titleOf(slot, wk.gate), tier: (blocks[0] || {}).t, tpl, wk, short: !!o.short, cal: o.cal, budget: m });
  }
  function fallbackSlot(tpl, wk) {
    const k = String(tpl).split(':')[1] || 'f';
    const kind = { i: 'I', w: 'W', f: 'F', c: 'C', b: 'B' }[k] || 'F';
    const s = { kind, tier: kind === 'I' ? 'I-1' : kind === 'W' ? 'W-1' : null, min: wk.M, wd: 0, id: tpl };
    s.blocks = blocksFor(s, wk.M, { gate: wk.gate, row: wk.row, age: null, cond: new Set(), lvl: 0, q: DEFAULTS, tiny: wk.tiny });
    return s;
  }
  function compose(S, day, blocks, meta) {
    const b = B();
    const wk = meta.wk;
    const gate = wk.gate;
    const f = b.filtersFor(S, day);
    const now = b.from17(S, day);
    const ctx = { hard: 0, aerobic: 0, balance: 0, row: wk.row, lastBreath: now, easeIn: answers(S.profile).blocker === 'hard' && !!wk.x && wk.x.kweeks < 4 };
    // (1.17: which of the plan's interval sessions this is, for what its stations hold: pickMoves.)
    const iSlots = wk.slots.filter((s) => s.kind === 'I');
    if (now) ctx.turn = ((wk.x && wk.x.wk) || 0) * Math.max(1, iSlots.length) + Math.max(0, iSlots.findIndex((s) => s.id === meta.tpl));
    const items = [], order = [];
    // (And a move the session holds already isn't in a later block too.)
    const flowKind = (t) => /^[MYPCE]-/.test(t);
    const kitFor = (t) => (now && flowKind(t) ? Object.assign({}, f, { used: items.map((it) => it.moveId) }) : f);
    const done = [];
    // With osteoporosis and no break the impact block for bones opens the session, as it opens a
    // strength session and leads a light day's flow (src/access.js impactOn): most days means
    // these days too. It's on its own ladder, a set like any other.
    const ac0 = A();
    if (ac0 && ac0.impactOn(S.profile) && ac0.newRules(S, day) && meta.budget >= 15 && !meta.short && (blocks || []).length) {
      const it = b.itemFor(S, { fam: 'impact', sets: 1, group: 'impact' }, day);
      if (it && M().MOVES[it.moveId].family === 'impact') { it.bone = true; it.skill = true; it.play = 'set'; it.rest = 30; it.label = 'For your bones'; items.push(it); order.push([0, 0, null, 30, -1]); }
    }
    const put = (r) => {
      const at = items.length;
      items.push(...r.items);
      for (const [it, set, side, rest, half] of r.order) order.push([at + r.items.indexOf(it), set, side, rest, done.length].concat(half ? [half] : []));
    };
    for (const blk of blocks || []) {
      const r = block(S, day, blk, kitFor(blk.t), gate, ctx);
      // (1.17: fewer than three stretches the session doesn't hold yet isn't worth a block: what's
      // there fills its minutes, below.)
      if (!r.items.length || (now && done.length && flowKind(blk.t) && r.items.length < 2)) continue;
      put(r);
      done.push(blk.t);
    }
    // Well short of its minutes (a block had nothing this body can do, or a walk is capped): a
    // block or two of easy mobility or core fills in, whichever the gate allows and the session
    // doesn't hold yet.
    const room = () => meta.budget - minutesOfSession({ warmup: [], order, items }) - (done.some((t) => t === 'I-1' || t === 'I-2') ? 2 : 0);
    if (items.length && !meta.short && meta.budget >= 20) {
      const fl = gate ? gate.flow : {};
      const fill = fl.seated ? ['M-3', 'C-3'] : fl.standing ? ['Y-1', 'C-3', 'M-3'] : ['M-2', 'C-1', 'Y-1', 'M-1'];
      for (const t of fill) {
        if (room() < 0.2 * meta.budget || room() < 5) break;
        if (done.includes(t)) continue;
        const r = block(S, day, { t, min: Math.min(12, Math.floor(room())) }, kitFor(t), gate, ctx);
        if (r.items.length < 2) continue;
        put(r);
        done.push(t);
      }
    }
    // (1.17: the slow breathing a flow asked for ends the session, a minute or two of it.)
    const calm = now && ctx.breathe && items.length ? breathing(S, day, f, gate, clamp(Math.floor((meta.budget - minutesOfSession({ warmup: [], order, items })) * 6) * 10, 60, 120)) : null;
    const calmMin = calm ? (calm.target + 3) / 60 : 0;
    // Over its minutes: the last block gives up its last rounds first (stretches, then the add-on),
    // an interval block last and never under two rounds (the research's trim order, B5 step 6).
    const over = () => minutesOfSession({ warmup: [], order, items }) + calmMin > meta.budget - (done.some((t) => t === 'I-1' || t === 'I-2') ? 2 : 0) + 0.5;
    for (let guard = 0; guard < 200 && over(); guard++) {
      const last = order[order.length - 1];
      const blk = last[4];
      const isI = done[blk] === 'I-1' || done[blk] === 'I-2';
      if (isI && order.filter((x) => x[4] === blk).reduce((a, x) => Math.max(a, x[1]), 0) < 2) break;
      if (order.filter((x) => x[4] === blk).length <= 2 && blk === 0) break;
      order.pop();
      // (1.17: a side goes with its other side, so neither gets a round the other doesn't.)
      const end = order[order.length - 1];
      if (now && last[2] === 'R' && end && end[0] === last[0] && end[1] === last[1] && end[4] === blk && end[2] === 'L') order.pop();
    }
    // (Still over: a walk gives up minutes, down to 5.)
    if (over()) {
      const w = items.filter((it) => it.cardio).sort((x, y) => y.target - x.target)[0];
      const extra = Math.ceil((minutesOfSession({ warmup: [], order, items }) + calmMin - meta.budget + (done.some((t) => t === 'I-1' || t === 'I-2') ? 2 : 0) - 0.3) * 60);
      if (w && extra > 0) w.target = Math.max(300, w.target - extra);
    }
    if (calm) { items.push(calm); order.push([items.length - 1, 0, null, 0, Math.max(0, done.length - 1)]); }
    // Each move's sets are the rounds it has left; one with none goes.
    const used = items.map((it, i) => new Set(order.filter((x) => x[0] === i).map((x) => x[1])).size);
    const map = [];
    let n2 = 0;
    for (let i = 0; i < items.length; i++) { if (used[i]) { items[i].sets = used[i]; map[i] = n2++; } else map[i] = -1; }
    for (let i = items.length - 1; i >= 0; i--) if (!used[i]) items.splice(i, 1);
    for (const x of order) x[0] = map[x[0]];
    // A short warm-up before intervals (2 to 3 minutes, inside the session's minutes): the gentle
    // one from 50 and with most conditions, the seated one for a seated plan (src/access.js).
    let warmup = [];
    if (done.some((t) => t === 'I-1' || t === 'I-2')) {
      const ac = A();
      const ids = ((ac && ac.warmupIds(S.profile)) || ['wu_march', 'wu_circles', 'wu_squat']).filter((id) => canDo(S, id, day, f, null, {})).slice(0, 3);
      warmup = ids.map((id) => { const m = M().MOVES[id]; return { kind: 'warmup', moveId: id, name: m.name, timed: !!m.timed, target: m.timed ? Math.min(40, m.start) : m.start, load: b.loadInfo(S, m, day) }; });
    }
    // A cool-down, as a strength session has one, when mobility is a goal, a plan tweak asks for one
    // or the body's rules do (from 65, seated, rheumatoid arthritis), unless the session stretches
    // already: a few stretches for what it worked.
    let mobility = [];
    const twm = b.tweaksOf(S).mobility, ac2 = A();
    if (items.length && !meta.short && twm !== 'off' && !done.some((t) => /^[MY]-|^P-1|^E-/.test(t)) && (twm === 'on' || b.programFor(S.profile).mobilityPlus || (ac2 && ac2.mobilityEvery(S.profile)))) {
      const own = b.cooldownItems(S, day, items.filter((it) => M().MOVES[it.moveId]), false).filter((mb) => canDo(S, mb.moveId, day, f, gate, {}));
      mobility = own.length >= 2 || !ac2 ? own : ac2.flowItems(S, 'mobility', ac2.cooldownIds(S.profile), day);
      // (Inside the session's minutes: what doesn't fit is left off.)
      while (mobility.length && minutesOfSession({ warmup: [], order, items, mobility }) > meta.budget - (done.some((t) => t === 'I-1' || t === 'I-2') ? 2 : 0) + 0.4) mobility.pop();
    }
    const cal = meta.cal || null;
    const week = cal && cal.weeks ? cal.weeks[b.weekStart(day)] : null;
    // (A balance day with no balance move this body can do today is the flow or the walk it has.)
    if (meta.kind === 'balance' && !done.some((t) => t === 'B-1' || t === 'B-2')) { const fl = done.some((t) => /^[MY]-|^P-|^B-3/.test(t)); meta.kind = fl ? 'flow' : 'walk'; meta.title = fl ? 'Mobility flow' : 'Walk'; }
    const s = {
      day, tpl: meta.tpl, kind: meta.kind, tier: done.find((t) => t !== 'S-3') || done[0] || meta.tier || null, tiers: done, units: [], title: meta.title, short: !!meta.short,
      phase: (week && week.phase) || { mult: 1, onramp: false, deload: false }, readiness: { minus: 0, legsMinus: 0, reasons: [] },
      warmup, tests: [], items, extras: [], finisher: null, notes: notesFor(S, wk, done, ctx), mobility, place: b.placeOf(S, day), comeback: null,
      order, budget: meta.budget, hard: Math.round(ctx.hard * 10) / 10, aerobic: Math.round(ctx.aerobic), balanceMin: Math.round(ctx.balance), lift: !!ctx.lift,
    };
    // Nothing of it suits this body today: a light day in its place, as an empty workout is.
    if (!items.length) { s.light = true; s.title = 'Light day'; s.notes = [{ kind: 'light', text: 'Nothing in today\'s plan suits you right now, so it\'s a light day: a walk and easy mobility.' }]; }
    s.estimateMin = Math.max(1, Math.round(minutesOfSession(s)));
    s.groups = [];
    for (const it of items) if (!s.groups.includes(it.group)) s.groups.push(it.group);
    s.items.forEach((it, i) => { it.uid = 'i' + i; });
    s.warmup.forEach((it, i) => { it.uid = 'w' + i; });
    s.mobility.forEach((it, i) => { it.uid = 'm' + i; });
    return s;
  }
  // The slow breathing that ends a session with stretches in it: lying down where they can, else standing.
  function breathing(S, day, f, gate, secs) {
    const id = ['mob_breathe', 'flow_breathe'].find((x) => canDo(S, x, day, f, gate, {}));
    return id ? item(S, id, day, 'mobility', secs, 1, 0, 'Wind down') : null;
  }
  // How long a kind's session runs: each step's work and rest, a 3 s count-in before a timed one.
  const minutes = (s) => minutesOfSession(s);
  function minutesOfSession(s) {
    let sec = 10;
    for (const w of s.warmup) sec += (w.timed ? w.target : w.target * 3) + 8;
    for (const [i, , , rest] of s.order) { const it = s.items[i]; if (!it) continue; sec += (it.play === 'set' && !it.timed ? it.target * 3 + 8 : it.target + 3) + (rest || 0); }
    for (const mb of s.mobility || []) sec += mb.target + 5;
    return sec / 60;
  }
  // What the session says about itself: the effort in talk-test words (the app has no heart rate
  // during a home session, Reed & Pipe 2014), where to stand for balance, the gate's own lines.
  // Claims stay modest where the research's confidence is Low.
  function notesFor(S, wk, tiers, ctx) {
    const out = [];
    const g = wk.gate;
    if (tiers.some((t) => t === 'I-1' || t === 'I-2')) {
      const e = ctx.effort;
      const easeIn = ctx.easeIn;
      out.push({ kind: 'effort', text: e === 'easy' || easeIn ? 'Effort about 5 or 6 out of 10: you can still say a full sentence.' : e === 'moderate' ? 'Effort about 6 out of 10: you can say a short sentence. March easily between rounds.' : tiers.includes('I-2') ? 'Effort 7 to 8 out of 10: a few words at a time. Never all out.' : 'Effort 6 to 7 out of 10: you can say a short sentence.' });
    }
    if (tiers.some((t) => t === 'W-1' || t === 'W-2' || t === 'I-3' || t === 'W-4')) {
      const w = ctx.walk || {};
      out.push({ kind: 'pace', text: w.meal ? 'An easy to brisk walk within half an hour of your biggest meal.' : w.own ? 'Any pace that feels good. If you can talk but not sing, that\'s brisk.' : w.rounds ? 'Fast means you can talk in short sentences but couldn\'t sing.' : 'Brisk means you can talk but not sing.' });
      if (g && g.walk.support) out.push({ kind: 'support', text: 'Walk with your usual support, or beside a counter.' });
    }
    if (tiers.some((t) => t === 'B-1' || t === 'B-2')) out.push({ kind: 'support', text: `Stand within reach of a counter or sturdy chair. ${SUPPORT[ctx.support || 0]}` });
    if (tiers.some((t) => /^[MY]-|^E-/.test(t))) out.push({ kind: 'stretch', text: 'Strong but comfortable, never sharp. Breathe slowly the whole time.' });
    if (g && g.core.breathe && tiers.some((t) => /^C-|^P-|^S-3/.test(t))) out.push({ kind: 'breathe', text: 'Breathe out on the effort and keep breathing through every hold.' });
    for (const t of (g && g.doctor) || []) out.push({ kind: 'doctor', text: t });
    return out;
  }

  // The player's steps for a kind's session: the warm-up, then its running order as rounds the
  // player times one after another (interval steps) or sets (the strength snack's and core ten's).
  function steps(S, s) {
    const out = [];
    for (const w of s.warmup || []) out.push({ kind: 'warmup', item: w, target: w.target, timed: w.timed });
    const count = {}, seen = {};
    // (half: one side of a round done on both, 1.17: the two are one round.)
    for (const o of s.order || []) if (o[5] !== 2) count[o[4]] = (count[o[4]] || 0) + 1;
    for (const [i, set, side, rest, blk, half] of s.order || []) {
      const it = s.items[i];
      if (!it) continue;
      if (half === 2) seen[blk]--;
      const n = seen[blk] = (seen[blk] || 0);
      seen[blk]++;
      const lead = B().leadSide(S, it);
      const sd = side ? (side === 'L' ? lead : B().otherSide(lead)) : null;
      if (it.play === 'set') out.push(Object.assign({ kind: 'set', item: it, set, of: it.sets, rest }, sd ? { side: sd, first: side === 'L' } : null));
      else out.push(Object.assign({ kind: 'interval', item: it, round: n, of: count[blk], work: it.target, rest: rest || 0, side: sd, label: it.label || s.title, set }, side && s.order.some((o) => o[0] === i && o[1] === set && o[2] && o[2] !== side) ? { first: side === 'L' } : null));
    }
    // The reps-left tap after each ladder move's last set; one effort tap after an interval block.
    const last = new Map();
    out.forEach((st, k) => { if (st.kind === 'set' && st.item.kind === 'move') last.set(st.item, k); });
    for (const [, k] of last) out[k].askRir = true;
    if ((s.tiers || []).some((t) => t === 'I-1' || t === 'I-2')) {
      let k = -1;
      out.forEach((st, j) => { if (st.kind === 'interval' && st.item.group === 'conditioning' && !st.item.cardio) k = j; });
      if (k >= 0) out[k].askRir = true;
    }
    if (out.length) out[out.length - 1].rest = 0;
    for (const mb of s.mobility || []) out.push({ kind: 'cooldown', item: mb, target: mb.target, timed: true });
    return out;
  }

  /* ================================================================== finishing one */
  // What's been done of a session, by its own time: { pct (0 to 1), min and of (minutes done and
  // planned), share(what) } for its hard rounds ('hard'), its walking and steady minutes ('aerobic')
  // or its balance ('balance'). A round counts once it's done, a skipped one or a walk stopped early
  // for the seconds it got. cut: seconds run on the step that's on screen (brain.doneOf).
  function doneOf(Act, cut) {
    const s = Act.session, now = Act.steps[Act.idx];
    const got = { all: 0 }, plan = { all: 0 }, n = {}, blk = {};
    for (const [i, , , , b] of s.order || []) { n[i] = (n[i] || 0) + 1; blk[i] = b; }
    (s.items || []).forEach((it, i) => {
      const log = Act.logs[i], t = (s.tiers || [])[blk[i]] || '';
      if (!log || !n[i]) return;
      const sets = it.play === 'set';
      const one = sets && !it.timed ? it.target * 3 + 8 : it.target, most = n[i] * one;
      const did = sets ? log.sets.filter((x) => x.amount > 0).length * one : log.sets.reduce((a, x) => a + x.amount, 0) + (log.part || 0) + (now && now.item === it && cut > 0 ? cut : 0);
      const what = /^I-[12]$/.test(t) ? (it.group === 'conditioning' && it.label !== 'Easy' ? 'hard' : '') : /^(W-|I-3|S-[124])/.test(t) ? 'aerobic' : /^B-[12]$/.test(t) ? 'balance' : '';
      for (const k of what ? ['all', what] : ['all']) { plan[k] = (plan[k] || 0) + most; got[k] = (got[k] || 0) + Math.min(did, most); }
    });
    const share = (k) => (plan[k] ? got[k] / plan[k] : plan.all ? got.all / plan.all : 0);
    return { pct: share('all'), min: Math.round(s.estimateMin * share('all')), of: s.estimateMin, share };
  }
  // After a kind's session: its numbers on the log, and where its ladder goes next, each change a
  // line the person reads on the Next time screen. The interval ladder (R3): on a step after two
  // sessions in a row with every round done and effort to spare (the tap says 3 or more left, or
  // "about right" with none asked); back a step after two cut short or at 9 to 10 (nothing left, or
  // "too hard"). c: the check-in ({ kindRating }); entry: the log entry (it gains kind, tier, min,
  // aerobic, hard); lines: where to add.
  function finish(S, Act, entry, c, lines) {
    const s = Act.session;
    const p = S.kindProg = S.kindProg || {};
    entry.kind = s.kind; entry.tier = s.tier; entry.tiers = (s.tiers || []).slice();
    const d = doneOf(Act), share = d.pct;
    entry.min = d.min;
    entry.aerobic = Math.round((s.aerobic || 0) * d.share('aerobic'));
    entry.hard = Math.round((s.hard || 0) * d.share('hard') * 10) / 10;
    entry.balance = Math.round((s.balanceMin || 0) * d.share('balance'));
    const every = (k) => d.share(k) >= 0.999, full = every('all'); // (every round of it done, none skipped)
    const tiers = s.tiers || [];
    const tap = (Act.logs.find((l) => l.kind === 'kind' && l.rir) || {}).rir || null;
    const rating = c.kindRating || null;
    if (tiers.some((t) => t === 'I-1' || t === 'I-2')) {
      // (By its interval rounds: stretches or an easy walk left out after them say nothing about those.)
      const st = p.i = p.i || { step: 0, ok: 0, bad: 0, n: 0 }, full = every('hard');
      const hard = tap === '0' || (tap == null && rating === 'hard') || rating === 'hard';
      // (1.17: and "1-2 left", every round done, is what was asked for: it counts.)
      const easy = full && !hard && (tap === '3' || tap === '4' || (tap === '12' && B().from17(S, Act.day)) || (tap == null && rating !== 'hard'));
      st.n++;
      if (!full || hard) { st.bad++; st.ok = 0; } else if (easy) { st.ok++; st.bad = 0; } else { st.ok = 0; st.bad = 0; }
      const gate = week(S, B().weekStart(Act.day)).gate;
      const top = gate ? gate.intervals.top : 2;
      if (st.ok >= 2 && st.step < top && !entry.phase.deload) { st.step++; st.ok = 0; lines.push({ text: `Intervals: ${LADDER[st.step][0]} s on, ${LADDER[st.step][1]} s easy`, why: 'every round done, two sessions running' }); }
      else if (st.bad >= 2) {
        st.bad = 0;
        if (st.step > 0) { st.step--; lines.push({ text: `Intervals: back to ${LADDER[st.step][0]} s on, ${LADDER[st.step][1]} s easy`, why: !full ? 'two sessions cut short' : 'two sessions felt very hard' }); }
        else addEvent(S, Act.day, { back: tiers.includes('I-2') ? 1 : 2 }, tiers.includes('I-2') ? 'Your intervals step back to the low-impact circuit: the last two felt very hard or were cut short.' : 'Your interval sessions become interval walks for now: the last two felt very hard or were cut short.', lines, 'T2');
      }
    }
    if (tiers.some((t) => /^W-|^I-3/.test(t))) { const w = p.w = p.w || { n: 0 }; if (share >= 0.5) w.n++; }
    if (tiers.some((t) => /^[MY]-/.test(t))) { const fl = p.f = p.f || { n: 0 }; if (share >= 0.5) fl.n++; }
    if (tiers.some((t) => /^C-|^P-/.test(t))) { const co = p.c = p.c || { n: 0 }; if (full) co.n++; }
    if (tiers.some((t) => t === 'B-1' || t === 'B-2')) {
      const bl = p.b = p.b || { sup: 0, ok: 0, n: 0 };
      bl.n++;
      if (every('balance') && rating !== 'hard') bl.ok++; else bl.ok = 0;
      const gate = week(S, B().weekStart(Act.day)).gate;
      const top = gate && gate.balance.support ? 2 : 3;
      if (bl.ok >= 3 && bl.sup < top) { bl.sup++; bl.ok = 0; lines.push({ text: `Balance: ${SUPPORT[bl.sup].replace(/\.$/, '').toLowerCase()}`, why: 'three steady sessions in a row' }); }
    }
  }
  // How much of a planned walk counts as it: four fifths, and 10 minutes at least.
  const walkEnough = (min) => Math.max(Math.min(10, min), Math.round(0.8 * min));
  // A kind's session done another way (a tracked walk, Health Connect): logged as done, once a day.
  function logWalk(S, day, minutes, src) {
    const b = B();
    if (!on(S, day) || S.active) return null;
    const plan = b.todayPlan(S, day);
    if (plan.type !== 'workout' || !owns(plan.tpl)) return null;
    const s = b.buildSession(S, day, plan.tpl, {});
    // (1.17: most of the walk that was planned, and 10 minutes at least: a 10-minute walk used to tick
    // off a 45-minute one. Its minutes still count toward the week, aerobic below.)
    const walk = s.items.filter((it) => it.cardio).reduce((a, it) => a + it.sets * it.target, 0) / 60;
    const need = b.from17(S, day) ? walkEnough(walk || s.estimateMin) : Math.min(10, s.estimateMin);
    if (s.kind !== 'walk' || !(minutes >= need)) return null;
    const planned = s.items.reduce((a, it) => a + it.sets, 0);
    const entry = {
      type: 'workout', day, tpl: plan.tpl, startedAt: null, endedAt: null, short: false, title: s.title, items: [], finisher: null, pct: 1, planned, doneSets: planned, checkedIn: true,
      checkin: { rating: null, complicated: null, pain: [] }, readiness: { badSleep: false, low: false, minus: 0 }, phase: s.phase, lines: [], celebrate: [],
      kind: 'walk', tier: s.tier, tiers: s.tiers, min: Math.round(minutes), aerobic: Math.round(minutes), hard: 0, src: src || 'walk',
    };
    S.log = S.log.filter((l) => !(l.type === 'workout' && l.day === day));
    S.log.push(entry);
    const w = (S.kindProg = S.kindProg || {}).w = (S.kindProg.w || { n: 0 });
    w.n++;
    return entry;
  }

  /* ================================================================== light days and snacks */
  // What a light day holds in a week planned with the kinds: its walk (minutes, and which) and its
  // flow (which template: the daily five is the brain's own picks, as before). null before then.
  function light(S, day) {
    if (!on(S, day)) return null;
    const b = B();
    const wk = week(S, b.weekStart(day));
    const by = wk.light.by[b.weekday(day)] || {};
    const walk = Object.assign({}, wk.light.walk, by.walk ? { t: by.walk } : null);
    const flow = by.flow || wk.light.flow;
    const gate = wk.gate;
    const flowT = gate && gate.flow.seated ? (flow === 'B-1' ? 'B-1' : 'M-3') : gate && gate.flow.standing && /^M-[12]$/.test(flow) ? flow : flow;
    // (1.17: a seated plan's is steady cardio in the chair, never a walk, in every name it goes by.)
    const seated = !!(gate && gate.walk.seated);
    return {
      walk, flow: flowT, lead: wk.light.lead, seated,
      walkTitle: seated ? `${b.seatedWalk(walk.min)}${walk.t === 'W-4' ? ' after your main meal' : ''}` : walk.t === 'W-2' ? `Interval walk, ${Math.max(15, walk.min)} min` : walk.t === 'W-4' ? `Walk ${walk.min} min after your main meal` : `Walk ${walk.min}+ min`,
      flowTitle: flowT === 'M-1' ? 'Mobility flow' : TIER_NAME[flowT] || 'Mobility flow',
      title: seated ? (flowT === 'B-1' ? 'Seated cardio and balance' : 'Seated cardio and mobility') : flowT === 'B-1' ? 'Walk and balance' : flowT === 'Y-1' ? 'Walk and a standing flow' : 'Walk and mobility',
    };
  }
  // A light day's flow when it isn't the brain's own (the daily five): the template's moves as the
  // mobility flow's items. null: the brain's picks stand.
  function lightFlow(S, day) {
    const L = light(S, day);
    if (!L || L.flow === 'M-1') return null;
    const b = B();
    const wk = week(S, b.weekStart(day));
    const f = Object.assign({}, b.filtersFor(S, day), { eq: b.eqAt(S, 'home') });
    const ctx = { hard: 0, aerobic: 0, balance: 0, row: wk.row };
    const r = block(S, day, { t: L.flow, min: L.flow === 'B-1' ? 10 : L.flow === 'M-2' ? 10 : 8 }, f, wk.gate, ctx);
    if (r.items.length < 2) return null;
    // (The player's flow runs each move once, both sides of a one-sided one: rounds become time.)
    const out = [], seen = new Set();
    for (const [it] of r.order) { if (seen.has(it)) continue; seen.add(it); out.push({ kind: 'mobility', moveId: it.moveId, name: it.name, timed: true, target: Math.min(60, it.target * it.sets), uni: !!it.uni }); }
    return out;
  }
  // A snack by its name: a seated plan's minute is a march in the chair, never stairs.
  const snackName = (wk, id) => (id === 'S-1' && wk.gate && wk.gate.walk.seated ? 'Fast seated march' : TIER_NAME[id]);
  // Snacks for a day (R10): which are offered, how many are done, and whether today's is the rescue
  // for a session missed yesterday. { on, list: [{ id, title, min }], done, max, rescue } or null.
  // (o: { cal, plan }, the calendar and today's plan when the caller has them: Today.)
  function snacks(S, day, o) {
    if (!on(S, day)) return null;
    const b = B();
    const wk = week(S, b.weekStart(day));
    const sn = wk.snacks;
    const cal = (o && o.cal) || b.calendar(S, day);
    const missed = !!(cal.days[day - 1] && cal.days[day - 1].missed);
    const plan = (o && o.plan) || b.todayPlan(S, day, cal);
    const rescue = sn.rescue && missed && plan.type !== 'done';
    const offDay = plan.type !== 'workout' && plan.type !== 'done';
    if (!(sn.on && offDay) && !rescue) return null;
    const done = (S.log || []).filter((l) => l && l.type === 'snack' && l.day === day).length;
    const mk = (id) => ({ id, title: snackName(wk, id), min: id === 'S-3' ? 4 : id === 'S-4' ? 2 : 1 });
    let ids = sn.tiers.filter((t) => t !== 'S-3');
    if (rescue && sn.tiers.includes('S-3')) ids = ['S-3'].concat(ids);
    else if (sn.tiers.includes('S-3')) ids = ids.concat('S-3');
    return { on: true, list: ids.map(mk), done, max: Math.min(4, sn.perDay + (rescue ? 1 : 0)), rescue, effort: sn.effort };
  }
  // A snack's moves for the player ({ title, items }), and logging one done.
  function snackFlow(S, day, id) {
    const b = B();
    const wk = week(S, b.weekStart(day));
    const f = Object.assign({}, b.filtersFor(S, day), { eq: b.eqAt(S, 'home') });
    const r = block(S, day, { t: id, min: 4 }, f, wk.gate, { hard: 0, aerobic: 0, balance: 0, row: wk.row });
    return { id, title: snackName(wk, id), items: r.order.map(([it, , side]) => ({ kind: 'mobility', moveId: it.moveId, name: it.name, timed: !!it.timed, target: it.timed ? it.target : 30, uni: false, side: side || null })) };
  }
  function logSnack(S, day, id, now) {
    const done = (S.log || []).filter((l) => l && l.type === 'snack' && l.day === day).length;
    if (done >= 4) return null;
    const e = { type: 'snack', day, id, at: now || Date.now() };
    S.log.push(e);
    return e;
  }

  /* ================================================================== aerobic minutes (R4) */
  // The week's aerobic minutes toward WHO's 150: walk and steady sessions, light-day walks as
  // planned, tracked walks and runs and Health Connect's exercise (the longer of those and what
  // the app planned for the day, so nothing counts twice), and interval sessions' hard minutes
  // doubled (vigorous counts double, WHO 2020). { minutes, goal: 150, days: { day: minutes } }
  function aerobic(S, day) {
    const b = B();
    const ws = b.weekStart(day);
    const days = {};
    const h = (S.health && S.health.days) || {};
    for (let d = ws; d < ws + 7; d++) {
      let own = 0;
      for (const l of S.log || []) {
        if (!l || l.day !== d) continue;
        if (l.type === 'workout' && l.kind) own += (l.aerobic || 0) + 2 * (l.hard || 0);
        else if (l.type === 'workout' && l.finisher && l.finisher.rounds) own += Math.round((l.finisher.rounds * 2 * 0.5) * 10) / 10;
        else if (l.type === 'light' && l.walk) own += (light(S, d) || { walk: { min: b.programFor(S.profile).walkMin } }).walk.min;
        else if (l.type === 'snack') own += 1;
      }
      let seen = 0;
      for (const e of (h[d] && h[d].exercise) || []) if (e && !e.fromApp && e.minutes > 0 && /walk|run|hik|cycl|bik|swim|row|ellipt|danc|aerob/i.test(e.typeName || '')) seen += e.minutes * (/run/i.test(e.typeName || '') ? 2 : 1);
      for (const a of S.activities || []) if (a && a.day === d && a.movingSec > 0) seen = Math.max(seen, Math.round(a.movingSec / 60) * (a.type === 'run' ? 2 : 1));
      const v = Math.round(Math.max(own, seen));
      if (v) days[d] = v;
    }
    return { minutes: Object.values(days).reduce((a, x) => a + x, 0), goal: 150, days };
  }

  /* ================================================================== the first weeks' re-plan (R19) */
  // What was done changes what's planned next (B7): each trigger is a rule here, written into the
  // state as an event the week's prediction reads, with a note for the person (S.kindNotes, shown on
  // Today until read): none of it happens silently.
  //   T1  a kind skipped two weeks running while other sessions were done: the next allowed kind
  //       for the goal takes its place
  //   T2  two interval sessions at 9 to 10 for effort, or cut short: the tier steps back (finish)
  //   T3  two kept weeks at the "not sure" size: the size you chose comes back
  //   T4  under half the planned sessions done for two weeks: the coach's "a day fewer or shorter
  //       sessions" offer (src/coach.js makes it; this only says when)
  // All are Low confidence, to be tested (R20: S.kindLog keeps each week's answers, plan and what
  // was done). Safe to call any time: each completed week is looked at once.
  const NEXT = { I: 'W', W: 'F', F: 'W', C: 'F', B: 'F' };
  function addEvent(S, day, what, text, lines, id) {
    const b = B();
    const ws = b.weekStart(day) + 7;
    S.events.push(Object.assign({ type: 'kinds', day: ws, at: day }, what));
    (S.kindNotes = S.kindNotes || []).push({ id, day, from: ws, text });
    if (lines) lines.push({ text, why: 'how your first weeks went' });
    return ws;
  }
  function review(S, day) {
    const b = B();
    if (!on(S, day) || !S.profile || S.profile.startDay == null) return [];
    const ws = b.weekStart(day);
    const seen = S.kindWeeks = S.kindWeeks || [];
    const out = [];
    const cal = b.calendar(S, day);
    const weekOf = (w) => {
      const c = cal.weeks[w];
      if (!c || w < S.kindsFrom || w < b.weekStart(S.profile.startDay)) return null;
      if (GH.customPlan && c.sessions.some((x) => GH.customPlan.owns(x.tpl))) return null;
      const kinds = {};
      for (const x of c.sessions) { const k = owns(x.tpl) ? String(x.tpl).split(':')[1].toUpperCase() : 'S'; const o = kinds[k] = kinds[k] || { planned: 0, done: 0 }; o.planned++; if (x.done) o.done++; }
      const planned = c.sessions.length, done = c.sessions.filter((x) => x.done).length;
      return { ws: w, kinds, planned, done, allDone: !!c.allDone, wk: week(S, w) };
    };
    for (let w = Math.max(S.kindsFrom, ws - 28); w < ws; w += 7) {
      if (seen.includes(w)) continue;
      const cur = weekOf(w), prev = weekOf(w - 7);
      seen.push(w);
      if (!cur) continue;
      // R20: the week's answers, plan and what was done, kept for a year.
      const q = answers(S.profile);
      (S.kindLog = S.kindLog || []).push({ ws: w, likes: q.likes, breath: q.breath, blocker: q.blocker, sure: q.sure, planned: Object.fromEntries(Object.entries(cur.kinds).map(([k, v]) => [k, v.planned])), done: Object.fromEntries(Object.entries(cur.kinds).map(([k, v]) => [k, v.done])), min: (S.log || []).filter((l) => l && l.type === 'workout' && l.day >= w && l.day < w + 7).reduce((a, l) => a + (l.kind ? l.min || 0 : b.minutesOf(l) || 0), 0) });
      if (S.kindLog.length > 52) S.kindLog.splice(0, S.kindLog.length - 52);
      if (w + 7 !== ws) continue; // (only the week just over decides what comes next)
      // T3
      if (cur.wk.shrunk && prev && prev.wk.shrunk && cur.allDone && prev.allDone) {
        const c = cur.wk.chosen;
        addEvent(S, w + 6, { size: 'full' }, `Two weeks done as planned. Your plan is back to the ${c.days} days of ${c.minutes} minutes you chose.`, out, 'T3');
      }
      // T1
      if (prev) {
        for (const k of Object.keys(cur.kinds)) {
          if (k === 'S' || !NEXT[k] || !prev.kinds[k]) continue;
          const skipped = cur.kinds[k].done === 0 && prev.kinds[k].done === 0;
          const others = cur.done > 0 && prev.done > 0;
          if (!skipped || !others) continue;
          let to = NEXT[k];
          const gate = cur.wk.gate;
          if (to === 'I' && gate && gate.intervals.max == null) to = 'F';
          if (cur.kinds[to] && to !== 'W') to = to === 'F' ? 'W' : 'F';
          const name = { I: 'intervals', W: 'walk', F: 'flow', C: 'core', B: 'balance' };
          addEvent(S, w + 6, { swap: [k, to] }, `You skipped the ${name[k]} session two weeks running, so a ${name[to]} takes its place from this week. You can change it back in Your answers.`, out, 'T1');
        }
      }
      // T4
      if (prev && cur.planned > 0 && prev.planned > 0 && cur.done * 2 < cur.planned && prev.done * 2 < prev.planned) (S.kindNotes = S.kindNotes || []).push({ id: 'T4', day: w + 6, from: ws, text: 'Under half of your sessions got done two weeks running. Your coach has an easier plan to offer: a day fewer, or shorter sessions.', offer: 'easier' });
    }
    if (seen.length > 60) seen.splice(0, seen.length - 60);
    return out;
  }
  // The size you chose, back now (Z1's one tap), and answers changed: what the re-plan swapped is
  // forgotten, since you've chosen again.
  function restoreSize(S, day) { S.events.push({ type: 'kinds', day: B().weekStart(day), at: day, size: 'full' }); }
  // (The answers given and the ones before, so the weeks before keep the plan they had.)
  const KEYS = ['likes', 'breath', 'blocker', 'sure'];
  const pick = (p) => Object.fromEntries(KEYS.map((k) => [k, p && p[k] != null ? p[k] : null]));
  function answered(S, day, prev) { if (on(S, day) || S.kindsFrom != null) S.events.push({ type: 'kinds', day: Math.max(B().weekStart(day), S.kindsFrom || 0), at: day, reset: true, answers: pick(S.profile), was: prev ? pick(prev) : null }); }
  // The four answers a week was planned with: the ones given by then (answered above); before the
  // first change, what was there before it; with none, the profile's. Fields left null are unset.
  const NO_ANSWERS = Object.freeze({});
  function answersAt(S, ws) {
    let at = null, first = null;
    for (const e of S.events || []) {
      if (!e || e.type !== 'kinds' || !e.answers) continue;
      if (!first || e.day < first.day) first = e;
      if (e.day <= ws && (!at || e.day >= at.day)) at = e;
    }
    const a = at ? at.answers : first && first.was ? first.was : null;
    if (!a) return NO_ANSWERS;
    const out = {};
    for (const k of KEYS) out[k] = a[k] == null ? undefined : a[k];
    return out;
  }
  // Notes not read yet (Today's card shows the newest and marks it read).
  const notes = (S) => (S.kindNotes || []).filter((n) => n && !n.seen);

  /* ================================================================== the epoch */
  // A state saved before 1.16 keeps planning exactly as 1.15 did until its person answers "How you
  // like to train" (set-up's screen, its quiet card on Today, or Your answers): S.kindsFrom stays
  // null till then, and optIn() starts the kinds the Monday after, so the week under way keeps its
  // plan. A new state has them from its first week (src/brain.js newState). Safe on every load.
  (GH.migrations = GH.migrations || []).push(function kindsEpoch(S) {
    if (!S || typeof S !== 'object' || S.kindsFrom !== undefined || !S.profile) return;
    S.kindsFrom = null;
  });
  // The four answers given (or changed): the kinds start next Monday for a state from before 1.16
  // that had none; for one that has them, what the re-plan swapped is forgotten from this week.
  // Returns the day the kinds plan from.
  function optIn(S, day, prev) {
    const b = B();
    if (S.kindsFrom == null) { S.kindsFrom = b.weekStart(day) + 7; return S.kindsFrom; }
    answered(S, day, prev);
    return Math.max(b.weekStart(day), S.kindsFrom);
  }
  // Whether to offer the screen on Today: a state from before 1.16 whose person hasn't answered.
  const offer = (S) => !!S && !!S.profile && S.kindsFrom == null && !answers(S.profile).asked && S.profile.workouts !== false;

  GH.kinds = {
    LIKES, BREATH, BLOCKER, SURE, DEFAULTS, ROWS, T, TIER_NAME, TITLES, LADDER, SUPPORT, KIND_OF,
    answers, on, owns, predict, goalRows, week, base, strengthDays, slotsOf, slotOn, budget, finisher, addOn, legDay,
    dense, bored, buildSession, compose, steps, minutes, doneOf, finish, logWalk, walkEnough, light, lightFlow, snacks, snackFlow, logSnack, aerobic,
    review, restoreSize, answered, answersAt, optIn, offer, notes, ctxOf, blocksFor, canDo, titleOf,
  };
  // Every template names moves the library has (a typo fails at load, in the tests too).
  // (Where the library is loaded whole: a script that loads only part of it has no kinds to plan.)
  if (GH.moves && GH.moves.KIND_MOVES) for (const [k, lines] of Object.entries(T)) for (const line of lines) for (const id of line.split('|')) if (!GH.moves.MOVES[id]) throw new Error(`kinds: template ${k} names unknown move ${id}`);
})(typeof window !== 'undefined' ? window : globalThis);
