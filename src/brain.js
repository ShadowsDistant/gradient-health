/* The brain: questionnaire → program, sessions, adaptation, calendar, streaks, readiness.
 * Pure functions over a state object S. Days are integer day numbers (local date, rolling over
 * at 4 am by default); nothing here reads the clock, so the simulation can drive any timeline.
 */
(function (G) {
  'use strict';
  const GH = G.GH || (G.GH = {});
  const M = () => GH.moves;

  /* ================================================================== days */
  const DAY_MS = 86400000;
  // The app's day at a time: the local date, or the one before until the day starts (4 am unless
  // set otherwise). Read off the clock on the wall, so the day starts at 4 on the nights the clocks
  // change too: taking four hours off the time first, as this did until 1.16, started those days at
  // 5 am in spring and at 3 am in autumn.
  function dayOf(ts, rollHour) {
    const d = new Date(ts);
    const before = d.getHours() < (rollHour == null ? 4 : rollHour) ? 1 : 0;
    return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate() - before) / DAY_MS);
  }
  function dayFromStr(s) { const [y, m, d] = s.split('-').map(Number); return Math.floor(Date.UTC(y, m - 1, d) / DAY_MS); }
  function dayStr(n) { return new Date(n * DAY_MS).toISOString().slice(0, 10); }
  const weekday = (n) => (((n + 3) % 7) + 7) % 7; // Monday = 0
  const weekStart = (n) => n - weekday(n);
  const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function fmtDay(n, withWeekday) {
    const d = new Date(n * DAY_MS);
    const s = `${MON[d.getUTCMonth()]} ${d.getUTCDate()}`;
    return withWeekday === false ? s : `${WD[weekday(n)]}, ${s}`;
  }

  /* ================================================================== constants */
  const GROUPS = ['biceps', 'triceps', 'abs', 'chest', 'legs', 'back', 'shoulders'];
  // (impact, posture and power: practice for older bodies and bones, src/access.js, outside the
  // muscle groups' weekly sets like balance.)
  const GROUP_NAME = { biceps: 'Biceps', triceps: 'Triceps', abs: 'Abs', chest: 'Chest', legs: 'Legs', back: 'Back', shoulders: 'Shoulders', conditioning: 'Conditioning', mobility: 'Mobility', balance: 'Balance', impact: 'Impact', posture: 'Posture', power: 'Power' };
  const GOAL_GROUPS = { abs: ['abs'], arms: ['biceps', 'triceps'], chest: ['chest'], legs: ['legs'], back: ['back'], shoulders: ['shoulders'] };
  const UNIT_OF = { biceps: 'arms', triceps: 'arms', abs: 'abs', chest: 'chest', legs: 'legs', back: 'back', shoulders: 'shoulders' };
  const UNIT_GROUPS = { arms: ['biceps', 'triceps'], abs: ['abs'], chest: ['chest'], legs: ['legs'], back: ['back'], shoulders: ['shoulders'] };
  const PATTERNS = { 2: [0, 3], 3: [0, 2, 4], 4: [0, 1, 3, 4], 5: [0, 1, 2, 4, 5], 6: [0, 1, 2, 3, 4, 5] };
  const LEVEL = { never: 0, onoff: 0, lt1: 1, '1to3': 1, '3plus': 2 };
  const JOINTS = ['knee', 'shoulder', 'back', 'wrist', 'elbow', 'hip', 'ankle', 'neck'];
  const CORE_ROTATION = [['abs', 'coreRot'], ['absLoad', 'coreSide'], ['abs', 'coreSide'], ['absLoad', 'coreRot']];
  const CORE_ONE = ['abs', 'coreSide', 'absLoad', 'coreRot'];
  // Which of the 7 groups each of the 17 muscles counts toward: where its sets come from in the
  // plan (rear delts are trained with the back, forearms with curls, hip flexors with abs).
  const MUSCLE_GROUP = {
    chest: 'chest', abs: 'abs', obliques: 'abs', hipFlexors: 'abs', upperBack: 'back', lats: 'back', lowerBack: 'back', rearDelts: 'back',
    glutes: 'legs', quads: 'legs', hamstrings: 'legs', calves: 'legs', biceps: 'biceps', forearms: 'biceps', triceps: 'triceps',
    frontDelts: 'shoulders', sideDelts: 'shoulders',
  };
  // Muscles the person asked to focus on (profile.focus: up to 4 of the 17; may be missing).
  const focusOf = (p) => (p && Array.isArray(p.focus) ? p.focus.filter((m) => MUSCLE_GROUP[m]).slice(0, 4) : []);
  // The muscles each family mainly trains, for leaning a day's sets toward a focus.
  const FAM_FOCUS = {
    push: ['chest', 'triceps'], chestDb: ['chest'], squat: ['quads', 'glutes'], hinge: ['glutes', 'hamstrings', 'lowerBack'], glute: ['glutes'],
    hammer: ['biceps', 'forearms'], triPush: ['triceps', 'chest'],
    hamCurl: ['hamstrings'], calf: ['calves'], row: ['lats', 'upperBack'], pull: ['lats', 'biceps'], rear: ['rearDelts', 'upperBack'],
    backExt: ['lowerBack'], press: ['frontDelts', 'triceps'], raise: ['sideDelts'], abs: ['abs', 'hipFlexors'], absLoad: ['abs'],
    coreRot: ['obliques'], coreSide: ['obliques'], curl: ['biceps', 'forearms'], triceps: ['triceps'],
    pressG: ['chest', 'triceps'], inclineG: ['chest', 'frontDelts'], flyG: ['chest'], squatG: ['quads', 'glutes'], hingeG: ['hamstrings', 'glutes', 'lowerBack'],
    gluteG: ['glutes'], lungeG: ['quads', 'glutes'], legCurlG: ['hamstrings'], legExtG: ['quads'], calfG: ['calves'], pullG: ['lats'],
    rowG: ['lats', 'upperBack'], rearG: ['rearDelts', 'upperBack'], ohpG: ['frontDelts', 'sideDelts'], raiseG: ['sideDelts'], curlG: ['biceps'], triG: ['triceps'], absG: ['abs'],
  };
  const focusScore = (fam, focus) => (FAM_FOCUS[fam] || []).filter((m) => focus.includes(m)).length;
  const LB_PER_KG = 2.20462;
  // 1.17: a kit with one dumbbell of each weight rather than a pair (equipment.pair, asked in set-up
  // and on the Equipment page; true or missing is a pair, as plans took it until then).
  const single = (eq) => !!eq && eq.pair === false;

  /* ================================================================== profile + program */
  function defaultProfile() {
    return {
      onboarded: false, units: 'lb', age: null, sex: null, heightCm: null, weightKg: null,
      goals: [], experience: 'onoff', keptRoutine: false, recentActivity: 'none',
      days: 4, weekdays: null, minutes: 25, lightDays: true,
      equipment: { db: [], kb: [], ball: false, ballLb: null, ballSlam: false, band: false, bar: false, chair: true, wall: true, towel: true, table: false, door: false },
      // Where workouts happen: 'home', 'gym' or 'both' (then Today has a Home / Gym switch), and
      // what the gym has. dbMax is the heaviest dumbbell in the gym's rack, in the person's units.
      where: 'home',
      gym: defaultGym(),
      // What the app is used for: workouts can be switched off (food and health only). Food tracking
      // settings live in profile.food (see food.js).
      workouts: true,
      careful: [], impactOk: true, gentle: false, lead: { arm: null, leg: null },
      weightGoal: 'maintain', protein: { track: true, perLb: 0.8, quickName: 'Shake', quickG: 26 },
      // 1.15: how often meals hold protein-rich food, and fruit or vegetables: 'low' (rarely), 'some'
      // (some meals), 'most' (most meals), or null when not answered. Optional (see eatsOf).
      eats: { protein: null, produce: null },
      sleepTypical: '6-7', sleepIrregular: false,
      // notify: notifications (src/notify.js), off until the person turns them on; then every kind
      // is on but the weekly photo reminder, which is asked for by itself, and the reminder time is
      // worked out (time: minutes after midnight once they set one).
      prefs: {
        supersets: true, rest: 'auto', sound: true, vibrate: true, haptics: true, theme: 'system', density: 0.5, rollHour: 4,
        notify: { on: false, workout: true, move: true, badge: true, sleep: true, comeback: true, photo: false, time: null },
      },
      startDay: null,
    };
  }

  function defaultGym() {
    return { bb: false, rack: false, bench: false, benchIncline: false, cable: false, pulldown: false, legPress: false, legCurl: false, legExt: false, chestPress: false, shoulderPress: false, pecDeck: false, smith: false, dip: false, ez: false, rower: false, bike: false, treadmill: false, bar: true, dbMax: 0 };
  }
  // One-tap gym set-ups; dbMax is [lb, kg].
  const GYM_PRESETS = {
    full: { name: 'Full gym', eq: { bb: true, rack: true, bench: true, benchIncline: true, cable: true, pulldown: true, legPress: true, legCurl: true, legExt: true, chestPress: true, shoulderPress: true, pecDeck: true, smith: true, dip: true, ez: true, rower: true, bike: true, treadmill: true, bar: true }, dbMax: [100, 50] },
    basic: { name: 'Basic gym', eq: { bb: true, rack: true, bench: true, benchIncline: true, cable: true, pulldown: true, dip: true, ez: true, bar: true, treadmill: true, bike: true }, dbMax: [60, 30] },
    small: { name: 'Hotel or apartment gym', eq: { bench: true, benchIncline: true, cable: true, bar: false, treadmill: true, bike: true }, dbMax: [50, 25] },
  };
  function gymPreset(name, units) {
    const pr = GYM_PRESETS[name];
    if (!pr) return null;
    return Object.assign(defaultGym(), { bar: false }, pr.eq, { dbMax: pr.dbMax[units === 'kg' ? 1 : 0] });
  }

  /* ---------------------------------------------------------------- one piece of work */
  // Planning a week or building a session asks the same questions many times over (which rungs a
  // ladder has today, what a place's kit is). Inside op() the answers are kept until the outermost
  // op() returns; nothing they read changes meanwhile (only S.prog grows, which they don't read).
  let OP = null, opDepth = 0;
  function op(fn) {
    if (opDepth++ === 0) OP = new Map();
    try { return fn(); } finally { if (--opDepth === 0) OP = null; }
  }
  // The answers kept for one state, or for one kind of question (null outside op()).
  function opMap(key) {
    if (!OP) return null;
    let m = OP.get(key);
    if (!m) OP.set(key, (m = new Map()));
    return m;
  }
  const PROGRAMS = {};
  const inOp = () => !!OP;
  const opToken = () => OP; // a different object for each outermost op(), null outside

  // 1.15: how the person eats, as far as the plan reads it. { protein, produce: 'low' | 'some' |
  // 'most' | null, from: 'answer' | 'log' | null, minor }. The answer (profile.eats.protein) comes
  // first; with none, what the food log showed (profile.eats.logged, kept by logEats once a week)
  // stands in. Under 18 the plan reads none of it (minor): the research is on adults, and a
  // teenager's eating isn't the app's to steer.
  const EATS = ['low', 'some', 'most'];
  function eatsOf(p) {
    const e = (p && p.eats) || {};
    const ok = (x) => (EATS.includes(x) ? x : null);
    const minor = !!p && p.age != null && p.age < 18;
    const protein = ok(e.protein) || ok(e.logged);
    return { protein, produce: ok(e.produce), from: ok(e.protein) ? 'answer' : protein ? 'log' : null, minor };
  }
  // Eating little protein (under about 1 g per kg of body weight a day): size comes more slowly and
  // strength about as usual (Morton et al. 2018; Tagawa et al. 2020). Nothing shows that more sets
  // make up for it (Roth et al. 2022), so the plan keeps a normal amount of work with the goal
  // muscles first in it: no sets past the week's target, weekly sets grow no further than 2 past
  // where they started, and the same muscles aren't trained hard on days in a row where the week
  // allows (protein round training helps strength come back after a hard session, Pearson et al.
  // 2023; that reading across to a low-protein diet is ours, the cautious one).
  const lowProtein = (p) => { const e = eatsOf(p); return !p.legacyPlan && !e.minor && e.protein === 'low'; };

  // Tiers, frequencies and set targets from the questionnaire. Kept for each set of answers it reads
  // (rungs() asks for it all the time); treat the answer as read-only.
  const programMemo = new Map();
  function programFor(p) {
    const om = opMap(PROGRAMS);
    const kept = om && om.get(p);
    if (kept) return kept;
    const key = JSON.stringify([p.goals, p.focus, p.experience, p.recentActivity, p.days, p.gentle, p.impactOk, p.age, p.conditions, p.oaJoints, p.floorOk, p.jumpsOk, p.fractures, p.retinopathy, !!p.legacyRules, !!p.legacyPlan, p.eats]);
    let out = programMemo.get(key);
    if (!out) {
      if (programMemo.size > 64) programMemo.clear();
      out = programOf(p);
      programMemo.set(key, out);
    }
    if (om) om.set(p, out);
    return out;
  }
  function programOf(p) {
    const lvl = LEVEL[p.experience] != null ? LEVEL[p.experience] : 0;
    const tiers = {};
    let muscleRank = 0;
    const goals = (p.goals || []).slice();
    for (const g of goals) {
      if (GOAL_GROUPS[g]) {
        const tier = muscleRank < 2 ? 1 : muscleRank < 4 ? 2 : 3;
        for (const grp of GOAL_GROUPS[g]) if (!tiers[grp]) tiers[grp] = tier;
        muscleRank++;
      }
    }
    if (goals.includes('strength') || muscleRank === 0) for (const grp of GROUPS) if (!tiers[grp] && grp !== 'shoulders') tiers[grp] = 2;
    for (const grp of GROUPS) if (!tiers[grp]) tiers[grp] = 3;
    // Focus muscles lift the group they belong to one tier (once per group).
    const focus = focusOf(p);
    for (const grp of new Set(focus.map((m) => MUSCLE_GROUP[m]))) if (tiers[grp] > 1) tiers[grp]--;
    const D = clampInt(p.days, 2, 6);
    const freq = {};
    // From 60, muscles that aren't goals train twice a week, their weekly sets shared over both days:
    // one session a week kept strength but not muscle size at 60 to 75 (Bickel et al. 2011). Weeks
    // planned before 1.13's rules started keep once a week (legacyRules, see src/access.js).
    const twice = p.age >= 60 && p.age <= 110 && !p.legacyRules;
    for (const [unit, groups] of Object.entries(UNIT_GROUPS)) {
      const t = Math.min(...groups.map((g) => tiers[g]));
      let f = t === 1 ? 3 : t === 2 ? 2 : 1;
      if (unit === 'back' && t === 3 && tiers.chest <= 2) f = 2; // balance all the pushing
      if (unit === 'shoulders' && t === 3) f = 1;
      if (t === 3 && twice) f = 2;
      freq[unit] = Math.min(f, D);
    }
    const start = {}, cap = {}, floor = {};
    for (const g of GROUPS) {
      const t = tiers[g];
      if (t === 1) { start[g] = [8, 10, 12][lvl]; cap[g] = [16, 18, 20][lvl]; floor[g] = 6; }
      else if (t === 2) { start[g] = [8, 8, 10][lvl]; cap[g] = [12, 14, 14][lvl]; floor[g] = 4; }
      else if (g === 'back') { start[g] = [6, 6, 8][lvl]; cap[g] = [8, 10, 12][lvl]; floor[g] = 3; }
      else if (g === 'shoulders') { start[g] = [3, 4, 6][lvl]; cap[g] = [6, 8, 10][lvl]; floor[g] = 2; }
      else { start[g] = [4, 6, 6][lvl]; cap[g] = [8, 10, 10][lvl]; floor[g] = 2; }
      if (p.gentle) start[g] = Math.max(floor[g], Math.round(start[g] * 0.75));
    }
    const cond = goals.includes('fat') || goals.includes('endurance');
    const onramp = p.gentle ? { weeks: 2, mult: 0.7 }
      : lvl === 0 || p.recentActivity === 'none' ? { weeks: 2, mult: 0.7 }
      : p.experience === 'lt1' ? { weeks: 1, mult: 0.8 }
      : p.experience === '1to3' ? { weeks: 1, mult: 0.9 } : { weeks: 0, mult: 1 };
    const out = {
      tiers, freq, start, cap, floor, level: lvl, D, focus,
      finisherPerWeek: cond ? 7 : 2, walkMin: cond ? 20 : 12, mobilityPlus: goals.includes('mobility'),
      onramp, impactOk: p.impactOk !== false && !(p.age >= 60) && !p.gentle,
      warmupMin: p.age >= 40 ? 4 : 2.5,
    };
    if (lowProtein(p)) out.lowProtein = true;
    // Age and health conditions shift these defaults (src/access.js): impact, warm-up length, a
    // gentler start with a heart condition.
    return GH.access ? GH.access.program(p, out) : out;
  }
  const clampInt = (x, lo, hi) => Math.max(lo, Math.min(hi, Math.round(Number(x) || lo)));

  // Which muscle units train on which of the week's days: the optimizer's split (src/optimizer.js),
  // the best of every split it compares, or 1.5's when it isn't loaded.
  function templateFor(p, prog) {
    return GH.optimizer ? GH.optimizer.template(p, prog) : templateV1(p, prog);
  }
  // 1.5's split, kept for the weeks planned before 1.6 (see legacyWeek): each unit in turn takes the
  // days that keep the daily load most even, away from its own days before and after.
  function templateV1(p, prog) {
    const D = prog.D;
    const offsets = weekdaysV1(p);
    const units = Object.keys(UNIT_GROUPS).map((u) => ({
      u, f: prog.freq[u], sets: UNIT_GROUPS[u].reduce((a, g) => a + prog.start[g], 0),
    })).filter((x) => x.f > 0);
    units.sort((a, b) => b.f - a.f || b.sets - a.sets);
    const days = Array.from({ length: D }, () => ({ units: [], load: 0 }));
    const combos = (n, k, start = 0, acc = [], out = []) => {
      if (acc.length === k) { out.push(acc.slice()); return out; }
      for (let i = start; i < n; i++) { acc.push(i); combos(n, k, i + 1, acc, out); acc.pop(); }
      return out;
    };
    const adjacent = (i, j) => {
      const a = offsets[i], b = offsets[j];
      const gap = Math.min(Math.abs(a - b), 7 - Math.abs(a - b));
      return gap <= 1;
    };
    for (const x of units) {
      const per = x.sets / x.f;
      let best = null, bestCost = Infinity;
      for (const c of combos(D, x.f)) {
        let cost = 0;
        for (let i = 0; i < D; i++) { const l = days[i].load + (c.includes(i) ? per : 0); cost += l * l; }
        for (let i = 0; i < c.length; i++) for (let j = i + 1; j < c.length; j++) if (adjacent(c[i], c[j])) cost += 30;
        if (cost < bestCost - 1e-9) { bestCost = cost; best = c; }
      }
      for (const i of best) { days[i].units.push(x.u); days[i].load += per; }
    }
    // Order inside each day: your top goals first, while you're fresh (exercises done first get
    // more reps and grow more, Simão et al. 2012), big multi-joint work before smaller muscles on
    // ties, and abs last so a tired core doesn't undercut the heavier lifts.
    const ORDER = ['chest', 'legs', 'back', 'arms', 'shoulders', 'abs'];
    const pri = (u) => (u === 'abs' ? 9 : Math.min(...UNIT_GROUPS[u].map((g) => prog.tiers[g] || 3)));
    for (const d of days) d.units.sort((a, b) => pri(a) - pri(b) || ORDER.indexOf(a) - ORDER.indexOf(b));
    return days.map((d, i) => ({ idx: i, offset: offsets[i], units: d.units }));
  }
  // The weekdays a week's workouts fall on: the days picked (whole days 0-6, each once), or the usual
  // spread for the count. Days picked that don't match the count (a backup from another version,
  // a day listed twice) keep the ones there are and spread the rest (setWorkoutDays).
  function weekdaysFor(p) {
    const D = clampInt(p.days, 2, 6);
    const w = Array.isArray(p.weekdays) ? [...new Set(p.weekdays.map(Number).filter((x) => Number.isInteger(x) && x >= 0 && x <= 6))] : [];
    if (w.length === D) return w.sort((a, b) => a - b);
    if (w.length) return setWorkoutDays(w, D).weekdays.slice().sort((a, b) => a - b);
    return PATTERNS[D].slice();
  }
  // 1.5's reading, kept so weeks planned before 1.6 replay exactly as they were (see engineFrom).
  function weekdaysV1(p) {
    const D = clampInt(p.days, 2, 6);
    const w = Array.isArray(p.weekdays) ? p.weekdays.filter((x) => x >= 0 && x <= 6) : null;
    if (w && w.length === D) return w.slice().sort((a, b) => a - b);
    return PATTERNS[D];
  }
  function templateTitle(units) {
    const names = { arms: 'arms', abs: 'abs', chest: 'chest', legs: 'legs', back: 'back', shoulders: 'shoulders' };
    const list = units.map((u) => names[u]);
    if (!list.length) return 'Workout';
    const s = list.length === 1 ? list[0] : list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1];
    return s[0].toUpperCase() + s.slice(1);
  }

  /* ================================================================== state */
  function newState(profile, baseline, day) {
    const p = Object.assign(defaultProfile(), profile || {});
    p.equipment = Object.assign(defaultProfile().equipment, (profile || {}).equipment || {});
    p.gym = Object.assign(defaultGym(), (profile || {}).gym || {});
    p.prefs = Object.assign(defaultProfile().prefs, (profile || {}).prefs || {});
    p.protein = Object.assign(defaultProfile().protein, (profile || {}).protein || {});
    p.eats = Object.assign(defaultProfile().eats, (profile || {}).eats || {});
    p.lead = Object.assign({ arm: null, leg: null }, (profile || {}).lead || {});
    p.startDay = day;
    p.onboarded = true;
    const prog = programFor(p);
    const S = {
      v: 1, createdAt: Date.now(), updatedAt: Date.now(),
      profile: p,
      vol: Object.assign({}, prog.start),
      prog: {},
      complexity: 0, noStreak: 0, hardStreak: 0,
      pain: {}, excluded: [],
      catchup: {
        arm: { side: p.lead.arm || 'L', active: !!p.lead.arm, tests: [] },
        leg: { side: p.lead.leg || 'L', active: !!p.lead.leg, tests: [] },
      },
      events: [{ type: 'settings', day, days: p.days, weekdays: p.weekdays, minutes: p.minutes }],
      log: [], weights: [], protein: {}, health: { days: {}, hc: {}, manual: {}, lastSync: null, status: null },
      feel: {}, sleepChip: {}, measurements: [], active: null, celebrated: {}, pendingLines: [],
      insightsDismissed: {}, insightsShown: {}, ai: { enabled: false, mode: 'device', reports: [], chat: [] }, volWeeksDone: [], seen: {},
      place: {}, lastPlace: null,
      // Every week is planned by the 1.6 engine (src/optimizer.js); a state saved before 1.6 gets
      // the week after it first loads (the migration there), so earlier weeks replay as they were.
      engineFrom: weekStart(day),
      // And with 1.13's rules for older bodies, osteoporosis and type 2 diabetes (src/access.js).
      rulesFrom: weekStart(day),
      // And with 1.15's personal plans (see `personal`).
      personalFrom: weekStart(day),
      // And with 1.16's other kinds of session and the week predicted from set-up (src/kinds.js).
      kindsFrom: weekStart(day),
      // And with 1.17's sessions (see `from17`).
      sessionsFrom: weekStart(day),
    };
    if (p.weightKg) S.weights.push({ day, kg: p.weightKg, src: 'profile' });
    initProgress(S, baseline, day);
    return S;
  }

  const DEFAULT_START = {
    curl: [['curl_hammer', 'curl_band', 'curl_towel'], ['curl_std'], ['curl_slow']],
    triceps: [['tri_skull', 'tri_oh', 'tri_dip_bent'], ['tri_oh', 'tri_dip_bent'], ['tri_dip', 'tri_oh_slow']],
    push: [['push_incline', 'push_knee', 'push_wall'], ['push_std'], ['push_slow']],
    chestDb: [['chest_press'], ['chest_press'], ['chest_press_slow']],
    squat: [['sq_goblet', 'sq_bw'], ['sq_goblet', 'sq_split'], ['sq_split', 'sq_lunge']],
    hinge: [['hg_deadlift', 'hg_bridge'], ['hg_rdl', 'hg_deadlift', 'hg_bridge1'], ['hg_sldl', 'hg_bridge1']],
    glute: [['gl_bridge'], ['gl_kbbridge', 'gl_bridge'], ['gl_thrust', 'gl_bridge1']],
    row: [['row_db', 'row_band', 'row_towel', 'row_table', 'row_door'], ['row_db', 'row_band', 'row_table', 'row_door'], ['row_chair', 'row_table', 'row_door']],
    pull: [['pull_hang'], ['pull_neg'], ['pull_chin']],
    rear: [['rear_towel', 'rear_band', 'rear_ytw'], ['rear_fly', 'rear_band', 'rear_ytw'], ['rear_fly_slow', 'rear_ytw_hold']],
    raise: [['raise', 'raise_band', 'raise_wall_iso'], ['raise', 'raise_prone_y'], ['raise_slow', 'raise_prone_y']],
    press: [['press_db', 'press_band', 'press_pike_incline'], ['press_db', 'press_band', 'press_pike'], ['press_db_slow', 'press_1arm', 'press_pike']],
    backExt: [['back_birddog'], ['back_superman', 'back_birddog'], ['back_ext', 'back_superman']],
    calf: [['calf_bw'], ['calf_wall_slow', 'calf_bw'], ['calf_load', 'calf_1leg']],
    hamCurl: [['ham_walkout'], ['ham_slide', 'ham_walkout'], ['ham_slide1', 'ham_band_gm', 'ham_slide']],
    abs: [['ab_deadbug'], ['ab_revcrunch'], ['ab_legraise']],
    absLoad: [['abl_crunch'], ['abl_kb', 'abl_crunch'], ['abl_kb_slow', 'abl_crunch']],
    coreRot: [['rot_russian'], ['rot_russian', 'rot_chop'], ['rot_chop', 'rot_russian_up']],
    coreSide: [['side_knee'], ['side_carry', 'side_plank'], ['side_plank']],
    finisher: [['fin_march', 'fin_pulse', 'fin_step_jacks'], ['fin_swing', 'fin_pulse', 'fin_climbers'], ['fin_swing', 'fin_climbers', 'fin_burpee']],
  };

  // 1.15's starts (weeks planned with its personal plans): the plain curl first, and the overhead
  // extension, which grows the triceps' long head most (Maeo et al. 2023). For someone under 50 who
  // wasn't told to take it easy, legs start one leg at a time when the weight is too light to count
  // (weightFit): two-leg bodyweight squats are a light load for a healthy adult, and single-leg
  // versions matched barbell squats in the one trial of them (Wei et al. 2023).
  const START15 = {
    curl: [['curl_std', 'curl_band', 'curl_towel'], ['curl_std'], ['curl_slow']],
    triceps: [['tri_oh', 'tri_band_oh', 'tri_dip_bent'], ['tri_oh', 'tri_band_oh', 'tri_dip_bent'], ['tri_oh_slow', 'tri_dip']],
    hammer: [['curl_hammer'], ['curl_hammer'], ['curl_hammer_slow']],
    triPush: [['tri_close_incline'], ['tri_close_knee', 'tri_close_incline'], ['tri_diamond', 'tri_close_knee']],
  };
  const STURDY15 = {
    squat: [['sq_goblet', 'sq_split', 'sq_bw'], ['sq_goblet', 'sq_split'], ['sq_split', 'sq_lunge']],
    hinge: [['hg_deadlift', 'hg_bridge1', 'hg_bridge'], ['hg_rdl', 'hg_deadlift', 'hg_bridge1'], ['hg_sldl', 'hg_bridge1']],
  };
  // 1.17's: the stand-in ladders (seated plans, a painful wrist or hip) start on a loaded rung where
  // there's a weight or a band for one; they used to start, and stay for weeks, on pushing one hand
  // against the other.
  const START17 = {
    curlAlt: ['cu_seat', 'cu_seat_hammer', 'cu_seat_band'], triAlt: ['tr_seat_oh', 'tr_seat_kick'], rowAlt: ['bk_seat_db_row', 'bk_seat_row', 'bk_seat_apart'],
    raiseAlt: ['sh_seat_press', 'sh_seat_raise'], pushAlt: ['ch_seat_band'],
  };
  function startPrefs(S, fam, day) {
    const p = S.profile;
    const sturdy = !(p.age >= 50) && !p.gentle;
    const own = from17(S, day) ? START17[fam] : null;
    const list = own || ((sturdy && STURDY15[fam]) || START15[fam] || DEFAULT_START[fam] || [[]])[programFor(p).level] || [];
    // (Careful knees do no deep squats, so they start on the plain one.)
    return fam === 'squat' && sparesKnees(S) ? list.concat('sq_bw') : list;
  }
  // A rung that isn't the right exercise for this person: one that isn't for them yet (notFor), its
  // weight is too light to count (and so is its one-arm version's), or it's the dead bug when abs are
  // a top goal (a posture drill, with no evidence that it grows the muscle).
  // (1.17: nor is a household move, a towel, a chair or a doorframe, at a gym that has better; one
  // hand pushing against the other where the same ladder has a weight or a band they can use; or a
  // crunch with ongoing back pain, whose plan is bird dogs, side planks and walking.)
  const HOUSEHOLD = new Set(['curl_towel', 'tri_dip_bent', 'tri_dip', 'rear_towel', 'raise_wall_iso', 'row_towel', 'row_door', 'row_door_slow', 'press_pike_incline']);
  const CRUNCHES = /^(abl_|ab_(revcrunch|legraise|vup)|rot_|cable_crunch|hang_knee)/;
  const sparesBack = (S) => !!GH.access && !!GH.access.backCare && GH.access.backCare(S.profile);
  function weak17(S, id, day) {
    const m = M().MOVES[id];
    if (!m) return false;
    if (HOUSEHOLD.has(id) && placeOf(S, day) === 'gym') return true;
    if (sparesBack(S) && CRUNCHES.test(id)) return true;
    const lad = START17[m.family];
    return !!lad && !m.load && rungs(S, m.family, day).some((x) => lad.includes(x));
  }
  function weak(S, id, day) {
    if (notFor(S, id, day)) return true;
    const now = from17(S, day);
    if (now && weak17(S, id, day)) return true;
    if (id === 'ab_deadbug') return programFor(S.profile).tiers.abs === 1 && !(now && sparesBack(S));
    const f = weightFit(S, id, day);
    if (!f || f.fit !== 'light') return false;
    const one = M().ONE_ARM15[id];
    return !(one && M().allowed(M().MOVES[one], eqFor(S, day)) && weightFit(S, one, day).fit !== 'light');
  }
  // The rung of a ladder to use in its place (or to start on): the level's first choice that suits,
  // else the nearest harder rung that does, else the nearest easier one. null: none does.
  function bestRung(S, fam, list, day, from) {
    const ok = (x) => !weak(S, x, day);
    const pref = startPrefs(S, fam, day).find((x) => list.includes(x) && ok(x));
    if (pref || from == null) return pref || list.find(ok) || null;
    const all = M().LADDERS[fam].rungs, at = all.indexOf(from);
    return list.find((x) => all.indexOf(x) > at && ok(x)) || list.filter((x) => all.indexOf(x) < at && ok(x)).pop() || null;
  }
  // Where a ladder starts: this body's rung (src/access.js), then 1.15's choice in its weeks, then
  // the usual starting rung for the level, with the weight to begin on.
  function startOf(S, fam, list, day) {
    const prefs = (DEFAULT_START[fam] || [[]])[programFor(S.profile).level] || [];
    const now = personal(S, day);
    const id = (GH.access && GH.access.startRung(S, fam, list)) || (now && bestRung(S, fam, list, day)) || prefs.find((x) => list.includes(x)) || list[0];
    return { rung: id, reps: M().MOVES[id].start, w: now ? startW(S, id, day) : 0, best: {}, short: 0, cooldown: 0, maxed: false };
  }

  // 1.15: the moves a ladder keeps to as it gets harder (levelUp).
  const KEEP15 = { triceps: /^tri_(oh|band_oh)/ };

  /* ---------------------------------------------------------------- light, right or heavy */
  // Whether a weight is light, right or heavy for this person on a home move, from their body
  // weight, sex, level and the move. ONE_RM is an untrained man's one-rep max as a share of body
  // weight: for each dumbbell, or for the one weight both hands or both legs lift. The curl's is
  // measured (11.7 kg one-armed in 243 untrained men, Hubal et al. 2005); the others are estimates
  // set so a 4.5 kg dumbbell at 68 kg sorts as the research on fixed light loads sorts it: enough
  // for curls, extensions, raises and weighted crunches, too light for squats, deadlifts, rows and
  // presses. Women's are taken as 0.6 of that for the upper body (6.2 against 11.7 kg, Hubal) and
  // 0.75 for the legs; trained people's a little higher; from 60, or taking it easy, lower.
  // Under about 30% of the one-rep max a set no longer builds muscle as heavier ones do (Lasevicius
  // et al. 2018; Schoenfeld et al. 2021): that's light, and the plan picks another rung. Under about
  // half (`high`), sets run long and only work near the limit (Lasevicius et al. 2022): effortFor
  // aims them at 0-2 reps left. Over about 85% fewer than 6 reps go: heavy. A slow, paused or
  // 1.5-rep version counts the weight as half as heavy again (about half the load became an 8-rep
  // weight at 3 s up and down, Tanimoto & Ishii 2006). One leg at a time, the body is the load.
  // weightFit(S, move or id[, day[, kg]]): { fit: 'light' | 'right' | 'heavy', pct, kg, high } for
  // the heaviest weight they have for it where the day is trained that isn't too heavy (or for kg),
  // null if no weight of theirs loads it. Heavy is tooHeavy's answer, below.
  // 1.17: which of their weights a move is done with, the kettlebells or the dumbbells, where it can
  // be either and they have both: the one that suits it, so someone with a heavy bell and lighter
  // dumbbells isn't judged on the bell alone. The move's own first choice when that's near half its
  // one-rep max or more, else whichever comes nearer without being too heavy.
  function keyOf(S, m, eq, day) {
    const key = M().loadFor(m, eq);
    const other = key === 'kb' ? 'db' : key === 'db' ? 'kb' : null;
    if (!other || m.gym || !(eq[other] && eq[other].length) || !m.load.split('|').includes(other) || !from17(S, day)) return key;
    const ease = (k) => { const kg = fromUnit(heaviestFit(S, m, k, eq[k]), unitsOf(S)); return tooHeavy(S, m, k, kg) ? -1 : strain(S, m, k, kg, eq) / shown(S, m); };
    const a = ease(key), b = ease(other);
    return a >= 0.5 || a >= b ? key : other;
  }
  const ONE_RM = { curl: 0.15, hammer: 0.15, triceps: 0.12, raise: 0.09, rear: 0.09, press: 0.24, chestDb: 0.3, row: 0.35, squat: 0.9, hinge: 1, glute: 1, calf: 1, absLoad: 0.15, coreRot: 0.15, coreSide: 0.5 };
  function weightFit(S, id, day, kg) {
    const m = typeof id === 'string' ? M().MOVES[id] : id;
    const r = m && !m.gym && ONE_RM[m.family];
    if (!r) return null;
    const om = kg == null ? opMap(S) : null;
    if (!om) return fitOf(S, m, r, day, kg);
    const k = 'w' + m.id + day;
    let v = om.get(k);
    if (v === undefined) om.set(k, (v = fitOf(S, m, r, day)));
    return v;
  }
  function fitOf(S, m, r, day, kg) {
    const eq = day == null ? eqAt(S, 'home') : eqFor(S, day);
    const key = keyOf(S, m, eq, day);
    if (key !== 'db' && key !== 'kb') return null;
    const w = kg != null ? kg : fromUnit(heaviestFit(S, m, key, eq[key]), unitsOf(S));
    const heavy = tooHeavy(S, m, key, w);
    const legs = r >= 0.9;
    if (legs && m.uni) return { fit: heavy ? 'heavy' : 'right', pct: 0.5, kg: w, high: false };
    const pct = Math.round((w * (m.two ? 0.5 : 1) * (m.tempo ? 1.5 : 1) / maxFor(S, r, legs)) * 100) / 100;
    return { fit: heavy ? 'heavy' : pct < 0.3 ? 'light' : 'right', pct, kg: w, high: pct < 0.5 };
  }
  // A one-rep max in kg from an untrained man's share of body weight.
  function maxFor(S, r, legs) {
    const p = S.profile;
    return (p.weightKg || 70) * r * [1, 1.15, 1.3][programFor(p).level] * (p.sex === 'female' ? (legs ? 0.75 : 0.6) : 1) * (p.age >= 60 || p.gentle ? 0.8 : 1);
  }
  // 1.16.1: whether a weight is more than this person can do a set with: over about 85% of their
  // one-rep max for the move. The plan never asks for one: a move whose lightest weight here is too
  // heavy gives way to another rung or exercise (rungs), a ladder doesn't move up to one (levelUp),
  // and the weight a move shows is never one (loadInfo). HEAVY has the moves whose own limit isn't
  // their ladder's ([kettlebell, dumbbell in each hand] where they differ): a goblet squat is held up
  // by the arms, two dumbbells are lifted in a deadlift, a fly is done with long arms, a swing is
  // learned light, and the seated ladders use the weights the standing ones do. These are estimates,
  // set to rule out only what's out of reach. A halo passes the bell round the head, so its limit is
  // a tenth of body weight, whoever it is. (Each guess leans the careful way: a slow or paused
  // version is a quarter harder here, not half as hard again as above, and a year or more of training
  // counts for more, TRAINED.)
  const TRAINED = { '1to3': 1.2, '3plus': 1.4 };
  const HEAVY = {
    sq_goblet: 0.45, sq_goblet_pause: 0.45, sq_goblet_power: 0.35, sq_goblet_lunge: 0.35, cir_thruster: 0.27, cir_push_press: 0.18,
    hg_deadlift: [1, 0.45], hg_rdl: [0.8, 0.4], hg_sldl: 0.4, hg_sldl_slow: 0.4, hg_swing: 0.35, fin_swing: 0.35, hg_swing1: 0.2, fin_swing1: 0.2,
    row_db: [0.5, 0.35], row_slow: [0.5, 0.35], row_pause: [0.5, 0.35], row_half: [0.5, 0.35], chest_fly: 0.2, rear_high_pull: 0.35,
    abl_kb: 0.3, abl_kb_slow: 0.3, abl_situp: 0.2, rot_chop: 0.23, rot_kneel_chop: 0.23,
    cu_seat: 0.15, cu_seat_hammer: 0.15, cu_seat_slow: 0.15, tr_seat_oh: 0.12, tr_seat_oh_slow: 0.12, tr_seat_kick: 0.08, sh_seat_raise: 0.09, sh_seat_press: 0.24, bk_seat_db_row: 0.3,
  };
  function strain(S, m, key, kg, eq0) {
    const own = HEAVY[m.id];
    // (One dumbbell on its own is held by both hands, as a kettlebell is.)
    const r = own ? (Array.isArray(own) ? own[key === 'db' && !single(eq0 || (S.profile || {}).equipment) ? 1 : 0] : own) : ONE_RM[m.family];
    if (!r) return 0;
    const held = m.id.startsWith('sq_goblet'); // (by the arms, whatever the legs do)
    return kg * (m.two ? 0.5 : 1) * (m.tempo && !held ? 1.25 : 1) / maxFor(S, r, !held && (m.group === 'legs' || m.family === 'finisher')) / (TRAINED[S.profile.experience] || 1);
  }
  const tooHeavy = (S, m, key, kg) => (m.id === 'wu_halo' ? kg > 0.105 * (S.profile.weightKg || 70) : !m.gym && Math.round((strain(S, m, key, kg) / shown(S, m)) * 100) > 85);
  // The heaviest of these weights (their units) that isn't too heavy for the move, or the lightest.
  const heaviestFit = (S, m, key, list) => list.slice().sort((a, b) => b - a).find((v, i, all) => i === all.length - 1 || !tooHeavy(S, m, key, fromUnit(v, unitsOf(S))));
  // A gym's bar with nothing on it, where that's already more than they can do a set with: over 1.6
  // times the weight a man their size and level would start on (suggestLoad), less for a woman, or
  // over 85% of the best they've shown on it. (45 lb is a barbell's least, which no small beginner
  // curls.)
  function barHeavy(S, m, key) {
    if (key !== 'bb' && key !== 'ez' && key !== 'smith') return false;
    const e = (((S.prog && S.prog[m.family]) || {}).e1rm || {})[m.id];
    return snapLoad(S, key, 0, 0) > Math.max(1.6 * maxFor(S, m.ratio || RATIO[key], m.group === 'legs') * [0.8, 0.87, 0.92][programFor(S.profile).level], e ? 0.85 * e.best : 0);
  }
  // How much stronger than the estimate they've shown they are on a kind of lift, from 1 (no
  // stronger) to 2: their best set of the last half year by weight and reps (Epley, with the reps
  // left), and the curls of their latest left vs right test. So a weight someone does sets with is
  // theirs to keep, whatever the estimate says.
  // (S.past: the workouts a copy of a state with no log of its own goes by, src/planbuild.js.)
  const shownMemo = new WeakMap();
  // (A lift with a limit of its own stands for itself: light flies say little about a high pull.)
  const liftOf = (m) => (HEAVY[m.id] && m.family !== 'row' ? m.id.split('_', 2).join('_') : m.family === 'hammer' ? 'curl' : m.family);
  function shown(S, m0) {
    const om = opMap(S);
    let k = om && om.get('shown');
    if (k) return k.by[liftOf(m0)] || 1;
    const p = S.profile, log = S.past || S.log || [];
    const tests = (S.catchup && S.catchup.arm && S.catchup.arm.tests) || [];
    // (A workout being finished counts too, as its exercises move on from it: finishWorkout.)
    const live = S.active && S.active.finishing ? [{ type: 'workout', day: S.active.day, items: S.active.logs }] : [];
    const key = [log.length, tests.length, live.length, p.weightKg, p.sex, p.age, p.experience, p.gentle, (p.equipment || {}).db].join();
    k = shownMemo.get(S);
    if (!k || k.key !== key || k.log !== log) {
      const by = {};
      const eq = eqAt(S, 'home');
      const note = (m, kg, reps) => {
        const f = liftOf(m);
        if (reps >= 3) by[f] = Math.max(by[f] || 1, Math.min(2, strain(S, m, M().loadFor(m, eq) || 'db', kg) * (1 + reps / 30)));
      };
      const last = log.length ? log[log.length - 1].day : 0;
      for (const l of log.concat(live)) {
        if (!l || l.type !== 'workout' || l.day < last - 183) continue;
        for (const it of l.items || []) {
          const m = M().MOVES[it.moveId];
          if (!m || m.gym || !m.load) continue;
          for (const x of it.sets || []) if (x.load > 0) note(m, x.load, (it.timed ? x.amount / 3 : x.amount) + (RIR_NUM[it.rir] || 0));
        }
      }
      const t = tests[tests.length - 1];
      if (t && eq.db && eq.db.length) note(M().MOVES.curl_std, fromUnit(Math.min(...eq.db), unitsOf(S)), Math.min(t.left, t.right));
      shownMemo.set(S, (k = { key, log, by }));
    }
    if (om) om.set('shown', k);
    return k.by[liftOf(m0)] || 1;
  }

  /* ---------------------------------------------------------------- moves that aren't for them yet */
  const sparesKnees = (S) => (S.profile.careful || []).includes('knee');
  // 1.16.1: why a move isn't one to give this person for now, or null when it's fine (beside their
  // kit and their body's rules, src/access.js):
  //   'heavy'  their lightest weight for it is too heavy (tooHeavy), or a gym's bar is with nothing
  //            on it (barHeavy)
  //   'deep'   careful knees, and it bends them deep under load (a leg press goes only as deep as
  //            they let it)
  //   'bar'    they've never trained, and it's a barbell (or EZ bar) or has any bar on the back: machines,
  //            dumbbells and the leg press come first, for the first 12 weeks they train. (Not one
  //            they've done four times or more; and where the gym has nothing but a barbell for a
  //            muscle they learn on that, starting with the bar alone, but never on their back.)
  // NOT_FOR has them in words, for the Moves tab.
  const NOT_FOR = { heavy: 'Your lightest weight for it is too heavy for now', deep: 'Too deep for careful knees', bar: 'After 12 weeks of training' };
  function notFor(S, id, day, place) {
    const om = opMap(S);
    if (!om) return whyNot(S, id, day, place);
    const k = place ? `n|${id}|${day}|${place}` : 'n' + id + day;
    let v = om.get(k);
    if (v === undefined) om.set(k, (v = whyNot(S, id, day, place)));
    return v;
  }
  function whyNot(S, id, day, place) {
    const m = M().MOVES[id];
    if (!m) return null;
    if (m.deep && sparesKnees(S) && !id.startsWith('leg_press')) return 'deep';
    const eq = place ? eqAt(S, place) : day == null ? eqAt(S, 'home') : eqFor(S, day);
    const key = keyOf(S, m, eq, day);
    if ((key === 'db' || key === 'kb') && tooHeavy(S, m, key, fromUnit(Math.min(...eq[key]), unitsOf(S)))) return 'heavy';
    if (m.gym && barHeavy(S, m, key)) return 'heavy';
    const bar = (x) => /^(bb|ez)$/.test(M().loadFor(x, eq)) || !!x.barBack;
    if (m.gym && S.profile.experience === 'never' && bar(m)) {
      const e = ((S.prog && S.prog[m.family]) || {}).e1rm || {};
      const times = e[id] && Array.isArray(e[id].hist) ? e[id].hist.length : 0;
      if (!m.barBack && !M().LADDERS[m.family].rungs.some((x) => M().allowed(M().MOVES[x], eq) && !bar(M().MOVES[x]))) return null;
      if (times < 4 && new Set((S.past || S.log || []).filter(isDone).map((l) => weekStart(l.day))).size < 12) return 'bar';
    }
    return null;
  }
  // Which of the person's weights a ladder starts on: the lightest that's about half the move's
  // one-rep max or more (sets of 20 or fewer), never one that's heavy.
  function startW(S, id, day) {
    const m = M().MOVES[id];
    const eq = eqAt(S, 'home');
    const key = keyOf(S, m, eq, day);
    if (key !== 'db' && key !== 'kb') return 0;
    const list = eq[key].slice().sort((a, b) => a - b);
    let w = 0;
    // (1.17: one leg at a time, and the stand-in ladders, whose weights weightFit doesn't judge, by
    // their own limits (HEAVY): the lightest at half of one or more, else the heaviest that isn't too
    // heavy. They used to start on the lightest weight owned, whatever it was.)
    if (from17(S, day) && !(ONE_RM[m.family] && !(m.uni && ONE_RM[m.family] >= 0.9))) {
      for (let i = 0; i < list.length; i++) {
        const kg = fromUnit(list[i], unitsOf(S));
        if (tooHeavy(S, m, key, kg)) break;
        w = i;
        if (strain(S, m, key, kg) >= 0.5) break;
      }
      return w;
    }
    for (let i = 0; i < list.length; i++) {
      const f = weightFit(S, m, null, fromUnit(list[i], unitsOf(S)));
      if (!f || f.fit === 'heavy') break;
      w = i;
      if (!f.high) break;
    }
    return w;
  }
  // The one-arm version of an arm move to do in its place (1.15): with a weaker arm, so that side
  // goes first and never does less; or when the weight is too light for both hands at once.
  function oneArm(S, m, day) {
    const o = M().MOVES[M().ONE_ARM15[m.id]];
    if (!o || !M().allowed(o, eqFor(S, day)) || (GH.access && !GH.access.moveOk(S.profile, o.id, day))) return null;
    if (notFor(S, o.id, day) || (o.joints || []).some((j) => filtersFor(S, day).avoidJoints.includes(j))) return null;
    // (1.17: or with one dumbbell, not two.)
    if (single(eqFor(S, day)) && M().PAIR.has(m.id)) return o;
    const f = weightFit(S, m, day);
    return S.catchup.arm.active || (f && f.fit === 'light') ? o : null;
  }

  /* ---------------------------------------------------------------- home and gym */
  // Where a day's workout happens. People who train in both places pick on Today; otherwise it's
  // the last place they picked (a gym-goer who once trained at home isn't sent home forever).
  function placeOf(S, day) {
    const w = S.profile.where || 'home';
    if (w !== 'both') return w;
    return (S.place && S.place[day]) || S.lastPlace || 'gym';
  }
  function setPlace(S, day, place) {
    if (place !== 'home' && place !== 'gym') return;
    S.place = S.place || {};
    S.place[day] = place;
    S.lastPlace = place;
  }
  // A gym's dumbbell rack, lightest to heaviest, in the person's units (always up to the heaviest).
  function dbRack(max, units) {
    const out = [];
    if (!(max > 0)) return out;
    if (units === 'kg') {
      for (let w = 2; w <= Math.min(max, 20); w += 2) out.push(w);
      for (let w = 22.5; w <= max; w += 2.5) out.push(w);
    } else for (let w = 5; w <= max; w += 5) out.push(w);
    if (out[out.length - 1] !== max) out.push(max);
    return out;
  }
  // The "dumbbells up to" choices, and the nearest one after switching units (dbMax is stored in
  // the person's units).
  const DB_MAX_OPTIONS = { lb: [0, 30, 50, 75, 100, 120], kg: [0, 15, 25, 35, 50, 60] };
  function convertDbMax(value, to) {
    if (!(value > 0)) return 0;
    const v = to === 'kg' ? value / LB_PER_KG : value * LB_PER_KG;
    return DB_MAX_OPTIONS[to].filter((x) => x > 0).reduce((a, c) => (Math.abs(c - v) < Math.abs(a - v) ? c : a));
  }
  // Everything available at a place, in the shape moves.js checks. At a gym: its machines and
  // bars, a full dumbbell rack, benches that double as a chair, a wall and a towel.
  function eqAt(S, place) {
    const om = opMap(S);
    if (!om) return eqOf(S, place);
    const k = 'eq|' + place;
    let v = om.get(k);
    if (!v) om.set(k, (v = eqOf(S, place)));
    return v;
  }
  function eqOf(S, place) {
    const p = S.profile;
    // A seated plan always has a seat: the wheelchair, or the chair someone who can't stand for long
    // sits on, whatever the chair box in their kit says.
    // (The kit a move's name follows: src/data/moves.js nameOf.)
    if (place !== 'gym') { M().kit = p.equipment; return Array.isArray(p.conditions) && p.conditions.includes('seated') && p.equipment && p.equipment.chair === false ? Object.assign({}, p.equipment, { chair: true }) : p.equipment; }
    const g = Object.assign(defaultGym(), p.gym || {});
    const eq = Object.assign({}, g, { db: dbRack(g.dbMax, p.units), kb: [], ball: false, ballLb: null, ballSlam: false, band: false, chair: true, wall: true, towel: true, table: false, door: false, bar: g.bar !== false });
    delete eq.dbMax;
    return eq;
  }
  const eqFor = (S, day) => eqAt(S, placeOf(S, day));

  function filtersFor(S, day, place) {
    const om = opMap(S);
    if (!om) return filtersOf(S, day, place);
    const k = `f|${day}|${place || ''}`;
    let v = om.get(k);
    if (!v) om.set(k, (v = filtersOf(S, day, place)));
    return v;
  }
  function filtersOf(S, day, place) {
    const p = S.profile;
    const avoid = Object.entries(S.pain || {}).filter(([, until]) => until >= day).map(([j]) => j);
    return { eq: place ? eqAt(S, place) : eqFor(S, day), noImpact: !programFor(p).impactOk, simple: S.complexity > 0, avoidJoints: avoid, careful: p.careful || [] };
  }
  // The plan tweaks in force (S.profile.planTweaks, checked by src/optimizer.js normTweaks: unknown
  // fields and moves are dropped). Kept for the last tweaks seen, since rungs() reads them constantly.
  const NO_TWEAKS = Object.freeze({ sets: {}, swaps: {}, split: 'auto', rest: 'auto', finisher: 'auto', mobility: 'auto', avoid: [] });
  let twKey = null, twVal = NO_TWEAKS;
  function tweaksOf(S) {
    const t = S && S.profile ? S.profile.planTweaks : null;
    if (!t || typeof t !== 'object' || !GH.optimizer || !GH.optimizer.normTweaks) return NO_TWEAKS;
    const k = JSON.stringify(t);
    if (k !== twKey) { twKey = k; twVal = GH.optimizer.normTweaks(t); }
    return twVal;
  }
  // Rungs this person can use today (equipment, impact, complexity; careful joints drop risky rungs).
  // opts.place checks a specific place instead of the day's.
  function rungs(S, family, day, opts) {
    const om = opMap(S);
    if (!om) return rungsOf(S, family, day, opts);
    const o = opts || {};
    // (Asked for thousands of times a week's plan: the plain question has the short key.)
    const k = !opts ? 'r' + family + day : `r|${family}|${day}|${o.place || ''}|${o.noImpact == null ? '' : +o.noImpact}|${o.simple == null ? '' : +o.simple}|${o.noRules ? 1 : 0}${o.own ? 1 : 0}`;
    let v = om.get(k);
    if (!v) om.set(k, (v = deepFreeze(rungsOf(S, family, day, opts))));
    return v;
  }
  const HARDEST = { sq_pistol: 60, ham_nordic: 60, push_archer: 65, press_pike_decline: 65, sq_bulgarian: 70, push_decline: 70 };
  function rungsOf(S, family, day, opts) {
    const f = filtersFor(S, day, opts && opts.place);
    const o = Object.assign({ noImpact: f.noImpact, simple: f.simple }, opts || {});
    let list = M().rungsFor(family, f.eq, { noImpact: o.noImpact, simple: o.simple });
    // 1.15's moves and ladders (since: 15) only in the weeks planned with its personal plans.
    if (!personal(S, day)) list = M().LADDERS[family].since ? [] : list.filter((id) => !M().MOVES[id].since);
    // (And 1.17's ladders, since: 17, from its sessions on, as is the hammer curls' third rung.)
    else if (family === 'hammer' && !from17(S, day)) list = list.filter((id) => id !== 'curl_conc');
    else if (M().LADDERS[family].since > 15 && !from17(S, day)) list = [];
    // (1.17: and the hardest version of a few ladders stays out past an age, HARDEST: perfect weeks
    // took someone of 76 who had never trained to one-leg squats by the twelfth.)
    if (S.profile.age >= 60 && !o.own && from17(S, day)) list = list.filter((id) => !(HARDEST[id] <= S.profile.age));
    // With one dumbbell, moves that hold one in each hand go, where there's no one-arm version to do in
    // their place (oneArm). (Not from a plan of their own: opts.own.)
    if (single(f.eq) && !o.own) list = list.filter((id) => !M().PAIR.has(id) || keyOf(S, M().MOVES[id], f.eq, day) !== 'db' || M().ONE_ARM15[id]);
    if (f.careful.length) list = list.filter((id) => { const m = M().MOVES[id]; return !((m.impact || m.complex) && (m.joints || []).some((j) => f.careful.includes(j))); });
    list = list.filter((id) => !(S.excluded || []).includes(id));
    // Moves that aren't for them for now: every weight they have is too heavy, deep bends with careful
    // knees, a barbell in someone's first weeks. (opts.own skips this: what a person puts in a plan of
    // their own stays theirs to pick, src/customplan.js.)
    if (!o.own) list = list.filter((id) => !notFor(S, id, day, o.place));
    // Moves a plan tweak leaves out (Make it yours, or a suggestion you accepted).
    const tw = tweaksOf(S);
    if (tw.avoid.length) list = list.filter((id) => !tw.avoid.includes(id));
    // Age and health rules (src/access.js): moves a condition rules out go, and the stand-in
    // ladders stay closed until a plan needs them. opts.noRules skips this (to tell a ladder ruled
    // out by the body from one ruled out by the equipment).
    if (GH.access && !o.noRules) list = GH.access.filterRungs(S, family, list, day);
    return list;
  }
  // The ladder for a slot: the usual one, or its stand-in when a health condition rules every rung
  // of it out (seated band presses for push-ups with painful wrists), or a gentler one that suits
  // the person better (src/access.js).
  function famFor(S, fam, day) {
    if (!GH.access) return fam;
    const om = opMap(S);
    if (!om) return GH.access.famFor(S, fam, day);
    const k = `ff|${fam}|${day}`;
    let v = om.get(k);
    if (!v) om.set(k, (v = GH.access.famFor(S, fam, day)));
    return v;
  }

  const isGymFam = (fam) => !!(M().LADDERS[fam] && M().LADDERS[fam].gym);
  // Gym families start the first time they're used (at the gym, where their moves exist); so does a
  // home family a saved state doesn't have yet (added in an update, or newly possible with new kit),
  // at the usual starting rung for the person's level.
  function ensureProg(S, fam, day) {
    if (S.prog[fam]) return S.prog[fam];
    if (!M().LADDERS[fam]) return null;
    const list = rungs(S, fam, day);
    if (!list.length) return null;
    progGen++;
    if (!isGymFam(fam)) {
      // Where this body starts (src/access.js; stand-in ladders start the first time a plan uses
      // them), else the usual starting rung for the person's level, as initProgress does.
      S.prog[fam] = startOf(S, fam, list, day);
      return S.prog[fam];
    }
    const m = M().MOVES[list[0]];
    // (1.17: a main lift in its 4 to 8 range starts two reps from the top of it, so the first weight
    // picked is trained with before it goes up.)
    const from = from17(S, day) && strengthLift(S, m, fam) ? Math.min(m.start, rangeFor(S, m, fam, day)[1] - 2) : m.start;
    S.prog[fam] = { rung: list[0], reps: from, best: {}, loads: {}, e1rm: {}, short: 0, cooldown: 0, flat: 0, gym: true };
    return S.prog[fam];
  }

  function initProgress(S, baseline, day) {
    for (const fam of Object.keys(M().LADDERS)) {
      if (isGymFam(fam)) continue;
      // (1.17: someone who trains at a gym starts with what's there, not with what's at home.)
      const list = rungs(S, fam, day, { place: S.profile.where === 'gym' && from17(S, day) ? 'gym' : 'home' });
      if (!list.length) continue;
      S.prog[fam] = startOf(S, fam, list, day);
    }
    if (baseline) applyBaseline(S, baseline, day);
  }

  function setRung(S, fam, id, reps) {
    const list = rungs(S, fam, S.profile.startDay || 0);
    if (!list.includes(id)) return false;
    const m = M().MOVES[id];
    S.prog[fam] = Object.assign(S.prog[fam] || { best: {}, w: 0 }, { rung: id, reps: clampInt(reps == null ? m.start : reps, m.range[0], m.range[1]), short: 0, cooldown: 0 });
    return true;
  }

  // Baseline test → starting rungs and the first left/right test.
  function applyBaseline(S, b, day) {
    if (b.pushups != null) {
      const n = b.pushups;
      if (b.knees) {
        if (n < 5) setRung(S, 'push', 'push_wall', 12);
        else if (n <= 12) setRung(S, 'push', 'push_incline', 10) || setRung(S, 'push', 'push_knee', 8);
        else setRung(S, 'push', 'push_knee', Math.round(n * 0.7));
      } else if (n < 3) setRung(S, 'push', 'push_knee', 10);
      else if (n <= 25) setRung(S, 'push', 'push_std', Math.round(n * 0.75));
      else setRung(S, 'push', 'push_slow', Math.round(n * 0.45));
      if (!b.knees && n >= 15) setRung(S, 'triceps', 'tri_dip_bent', 12) || setRung(S, 'triceps', 'tri_oh', 14);
    }
    if (b.plankSec != null) {
      const s = b.plankSec;
      if (s < 20) setRung(S, 'abs', 'ab_deadbug', 8);
      else if (s < 45) setRung(S, 'abs', 'ab_revcrunch', 10);
      else if (s <= 90) setRung(S, 'abs', 'ab_legraise', 10);
      else setRung(S, 'abs', 'ab_hollow', 30);
      if (s < 30) setRung(S, 'coreSide', 'side_knee', 20);
      else if (s <= 60) setRung(S, 'coreSide', 'side_carry', 30) || setRung(S, 'coreSide', 'side_plank', 20);
      else setRung(S, 'coreSide', 'side_plank', 30);
      if (s >= 30) setRung(S, 'absLoad', 'abl_kb', 12);
    }
    if (b.curlL != null && b.curlR != null) {
      const weak = Math.min(b.curlL, b.curlR);
      if (weak < 12) setRung(S, 'curl', 'curl_hammer', Math.max(8, Math.round(weak * 0.75)));
      else if (weak < 25) setRung(S, 'curl', 'curl_std', Math.round(weak * 0.75));
      else setRung(S, 'curl', 'curl_slow', 12);
      recordTest(S, day, 'arm', b.curlL, b.curlR);
    }
  }

  /* ================================================================== left/right catch-up */
  // What a test says: the weaker side is the one that did fewer, whichever set-up named. A gap of 15%
  // opens the catch-up (10% on a first test), one under 10% closes it, and in between it stays as it
  // was, if it's the same side. c.side keeps the side that goes first when neither is weaker.
  function judgeTest(c, left, right) {
    const hi = Math.max(left, right) || 0;
    const gap = hi > 0 ? (hi - Math.min(left, right)) / hi : 0;
    const low = left < right ? 'L' : 'R';
    c.active = gap >= (c.tests.length ? 0.15 : 0.1) || (gap >= 0.1 && c.active && c.side === low);
    if (c.active) c.side = low;
    return { gap, low };
  }
  function recordTest(S, day, kind, left, right) {
    const c = S.catchup[kind];
    const was = weakSide(S, kind);
    const { gap, low } = judgeTest(c, left, right);
    c.tests.push({ day, left, right, gap: Math.round(gap * 1000) / 1000 });
    const pct = Math.round(gap * 100);
    const word = (side) => (side === 'L' ? 'left' : 'right');
    const limb = kind === 'arm' ? 'arm' : 'leg';
    const who = `${cap(word(low))} ${limb}`;
    let line;
    if (c.active) line = was === low ? `${who} gap: ${pct}%` : `${who} gap is ${pct}%: extra ${word(low)} set added`;
    else if (was) line = `${gap < 0.1 ? `${cap(limb)}s within ${pct}% of each other` : `${who} gap: ${pct}%`}: extra ${word(was)} set dropped`;
    else line = gap < 0.1 ? `${cap(limb)}s within ${pct}% of each other` : `${who} gap: ${pct}%`;
    return { gap, active: c.active, line };
  }
  // A saved state's tests read again (src/store.js). Until 1.16.1 a test was scored for the side set-up
  // named, left when it named none, so a weaker right arm read as no gap at all.
  function retest(S, kind) {
    const c = S.catchup && S.catchup[kind];
    const num = (t) => !!t && Number.isFinite(t.left) && Number.isFinite(t.right);
    if (!c || !Array.isArray(c.tests) || !c.tests.length || !c.tests.every(num)) return;
    const lead = ((S.profile || {}).lead || {})[kind];
    const r = { side: lead || c.side || 'L', active: !!lead, tests: [] };
    for (const t of c.tests) { t.gap = Math.round(judgeTest(r, t.left, t.right).gap * 1000) / 1000; r.tests.push(t); }
    c.side = r.side; c.active = r.active;
  }
  function testDue(S, day, kind) {
    if (GH.access && !GH.access.testsOk(S, kind, day)) return false;
    const c = S.catchup[kind];
    if (!c || (!c.active && !c.tests.length && !S.profile.lead[kind])) return false;
    const last = c.tests.length ? c.tests[c.tests.length - 1].day : S.profile.startDay;
    return day - last >= 14;
  }

  /* ================================================================== calendar replay */
  // The settings in force on a day: the latest-dated change on or before it (the later edit wins a tie).
  function settingsAt(S, day) {
    let cur = null;
    for (const e of S.events) if (e.type === 'settings' && e.day <= day && (!cur || e.day >= cur.day)) cur = e;
    return cur || { days: S.profile.days, weekdays: S.profile.weekdays, minutes: S.profile.minutes };
  }
  // A new schedule starts next week once this week is under way, so days already done or missed
  // keep their meaning; before the week starts (or for a time-only change) it applies right away.
  // A newer edit replaces any change still waiting for next week.
  function scheduleSettings(S, day, next) {
    S.events = S.events.filter((e) => !(e.type === 'settings' && e.day > day));
    const cur = settingsAt(S, day);
    const ws = weekStart(day);
    const norm = (w) => (Array.isArray(w) && w.length ? w.slice().sort((a, b) => a - b).join(',') : '');
    const sameShape = next.days === cur.days && norm(next.weekdays) === norm(cur.weekdays);
    const started = day > ws || S.log.some((l) => l.type === 'workout' && l.day === ws);
    if (sameShape) {
      if (next.minutes !== cur.minutes) S.events.push({ type: 'settings', day, days: cur.days, weekdays: cur.weekdays, minutes: next.minutes });
      return { from: day, shape: false };
    }
    if (!started || day < (S.profile.startDay || 0) + 1) {
      S.events.push({ type: 'settings', day: Math.max(ws, S.profile.startDay || ws), days: next.days, weekdays: next.weekdays, minutes: next.minutes });
      return { from: ws, shape: true };
    }
    if (next.minutes !== cur.minutes) S.events.push({ type: 'settings', day, days: cur.days, weekdays: cur.weekdays, minutes: next.minutes });
    S.events.push({ type: 'settings', day: ws + 7, days: next.days, weekdays: next.weekdays, minutes: next.minutes });
    return { from: ws + 7, shape: true };
  }
  function workoutLogs(S) { return S.log.filter((l) => l.type === 'workout'); }
  function isDone(l) { return l.type === 'workout' && l.checkedIn && (l.pct || 0) >= 0.5; }
  // How long a saved workout took, in whole minutes, or null when it doesn't say: the time spent on
  // it (activeMs, clock below). A log from before 1.16.1 has only its start and when it was checked
  // in, which can be the next day: one that's far longer than its sets take is told by the sets (3 s
  // a rep or a hold's seconds, 75 s of rest each, 5 minutes around them). Three hours at most.
  function minutesOf(l) {
    const ok = (x) => typeof x === 'number' && isFinite(x);
    if (!l || !ok(l.startedAt) || !l.startedAt) return null;
    let min = ok(l.activeMs) && l.activeMs > 0 ? l.activeMs / 60000 : null;
    if (min == null) {
      if (!ok(l.endedAt) || l.endedAt <= l.startedAt) return null;
      min = (l.endedAt - l.startedAt) / 60000;
      if (min > 90) {
        let sec = 300;
        for (const it of l.items || []) {
          const sets = (it && it.sets) || [];
          for (const x of sets) sec += it.timed ? x.amount || 0 : 3 * (x.amount || 0) + 8;
          sec += 75 * new Set(sets.map((x) => x.set)).size;
        }
        const likely = ok(l.min) && l.min > 0 ? l.min : sec / 60;
        if (min > 2.5 * likely) min = likely;
      }
    }
    return Math.max(1, Math.min(180, Math.round(min)));
  }

  /* ---------------------------------------------------------------- caches */
  // Answers worked out from the state (the calendar, the week's plan, sessions) are kept until
  // something they read changes. stateStamp is a cheap fingerprint of every part of the state the
  // plan reads, with the long logs cut down to what matters, so asking again costs one stamp.
  // Cached answers are shared: treat them as read-only (tests freeze them to make sure).
  let FREEZE = false;
  function deepFreeze(o) {
    if (!FREEZE || !o || typeof o !== 'object' || Object.isFrozen(o)) return o;
    Object.freeze(o);
    for (const v of Object.values(o)) deepFreeze(v);
    return o;
  }
  function freeze(on) { FREEZE = !!on; if (GH.optimizer && GH.optimizer.freeze) GH.optimizer.freeze(on); }
  function progStamp(S) {
    let s = '';
    const prog = S.prog || {};
    for (const k of Object.keys(prog).sort()) {
      const st = prog[k] || {};
      s += `${k}:${st.rung}:${st.reps}:${st.w || 0}:${st.fmt || 0}:${st.cooldown || 0}${st.loads ? JSON.stringify(st.loads) : ''}${st.ext ? JSON.stringify(st.ext) : ''}${st.full || ''};`;
    }
    return s;
  }
  function stateStamp(S) {
    let lg = '';
    // (A workout's sets count too: the next week's plan reads what the last one trained.)
    for (const l of S.log || []) if (l && (l.type === 'workout' || l.type === 'light')) lg += `${l.type[0]}${l.day}.${l.checkedIn ? 1 : 0}${(l.pct || 0) >= 0.5 ? 1 : 0}${l.walk ? 1 : 0}${l.mobility ? 1 : 0}${l.doneSets || 0}${l.kind ? l.kind[0] : ''};`;
    const ev = (S.events || []).filter((e) => e && (e.type === 'settings' || e.type === 'move' || e.type === 'deloadNext' || e.type === 'plan' || e.type === 'kinds'));
    // (1.16: when the kinds start, and where their ladders stand, src/kinds.js.)
    return JSON.stringify([planProfile(S.profile), S.vol, S.complexity, S.pain, S.excluded, S.catchup, S.place, S.lastPlace, S.engineFrom, S.rulesFrom, S.personalFrom, S.sessionsFrom, ev, S.customPlans, S.activePlan, S.kindsFrom, S.kindProg]) + progStamp(S) + lg;
  }
  // The workouts a week's plan reads, in short (the week's own and the week before's, what they
  // trained), and the changes to the schedule made in those weeks. A week that's over keeps its plan
  // (src/optimizer.js, keptOf) only while these stay as they were: one done or changed later (a
  // history built day by day, an edit) plans it again.
  function weekLog(S, ws) {
    let s = '';
    const inWeeks = (d) => typeof d === 'number' && d >= ws - 7 && d <= ws + 6;
    for (const l of S.log || []) if (l && l.type === 'workout' && inWeeks(l.day)) s += `${l.day}.${l.tpl}.${l.checkedIn ? 1 : 0}${(l.pct || 0) >= 0.5 ? 1 : 0}.${l.doneSets || 0};`;
    for (const e of S.events || []) if (e && (e.type === 'settings' || e.type === 'move' || e.type === 'deloadNext' || e.type === 'plan' || e.type === 'kinds') && (inWeeks(e.day) || inWeeks(e.from) || inWeeks(e.to) || inWeeks(e.at))) s += JSON.stringify(e);
    return s;
  }
  // The profile as plans read it: without the preferences only the screens read (the figure, the
  // theme, sounds and haptics, the outdoor activity's, notifications, the widgets' look), so
  // changing one keeps every plan worked out (and the plans kept across launches, see
  // src/optimizer.js). Rest, supersets and
  // the hour a day rolls over do change plans, and so does anything new. Nor what only the screens,
  // food and the coach read: the name, height and sex, the protein and calorie settings and the
  // weight goal (src/food.js), the sleep answers. (The first sync that brought a height in had every
  // plan worked out again, a moment after launch. Body weight stays: a gym move's first load reads it.)
  const SCREEN_PREFS = new Set(['figure', 'figSkin', 'figShirt', 'theme', 'density', 'sound', 'vibrate', 'haptics', 'hapticStrength', 'reducedMotion', 'actType', 'actStreets', 'actMaps', 'actAuto', 'actVoice', 'notify', 'widgetLook']);
  // (1.15: sex left this list, as a weight is judged light or heavy by it too: weightFit.)
  const SCREEN_FIELDS = new Set(['name', 'heightCm', 'food', 'protein', 'weightGoal', 'sleepTypical', 'sleepIrregular']);
  function planProfile(p) {
    if (!p || typeof p !== 'object') return p;
    const out = {};
    for (const k of Object.keys(p)) if (!SCREEN_FIELDS.has(k)) out[k] = p[k];
    if (p.prefs && typeof p.prefs === 'object') {
      const prefs = {};
      for (const k of Object.keys(p.prefs)) if (!SCREEN_PREFS.has(k)) prefs[k] = p.prefs[k];
      out.prefs = prefs;
    }
    return out;
  }
  // What a single day's session also reads: the health days readiness looks at, how you said you
  // feel (a flare day too) and the sleep chip.
  function dayStamp(S, day) {
    const h = (S.health && S.health.days) || {};
    const w = [];
    for (let d = day - 14; d <= day; d++) if (h[d]) w.push(d, h[d].rhr, h[d].hrv, h[d].sleepMin, h[d].exercise);
    return [w, S.feel && S.feel[day], S.sleepChip && S.sleepChip[day], askedOf(S, day)];
  }

  // Replays the schedule from the start date up to `today`. Pure: same inputs, same answer (kept for
  // the same state and day; read-only).
  const calendarMemo = new WeakMap();
  function calendar(S, today) {
    const key = today + '|' + stateStamp(S);
    let m = calendarMemo.get(S);
    if (m && m.has(key)) return m.get(key);
    const out = deepFreeze(op(() => replay(S, today)));
    if (!m) calendarMemo.set(S, (m = new Map()));
    if (m.size > 8) m.delete(m.keys().next().value);
    m.set(key, out);
    return out;
  }
  function replay(S, today) {
    const p = S.profile;
    const start = p.startDay;
    const out = { weeks: {}, days: {}, streak: { current: 0, best: 0, weekly: 0, weeklyBest: 0, freezeThisWeek: false }, notices: [] };
    if (start == null) return out;
    const prog = programFor(p);
    const doneByDay = {};
    for (const l of workoutLogs(S)) if (isDone(l)) doneByDay[l.day] = l;
    const lightDone = {};
    for (const l of S.log) if (l.type === 'light' && l.walk && l.mobility) lightDone[l.day] = true;
    const moves = S.events.filter((e) => e.type === 'move');
    const deloadReq = new Set(S.events.filter((e) => e.type === 'deloadNext').map((e) => weekStart(e.day) + 7));
    let streak = 0, best = 0, weekly = 0, weeklyBest = 0;
    let trainingWeeks = 0, sinceDeload = 0, lastWorkoutDay = null;
    const lastWeek = weekStart(today);
    for (let ws = weekStart(start); ws <= lastWeek; ws += 7) {
      const set = settingsAt(S, ws + 6 < start ? start : Math.max(ws, start));
      const tpl = templateOf(S, ws, set);
      // Phase for this week, from history only.
      const idle = lastWorkoutDay != null && ws - lastWorkoutDay >= 7 + 1;
      let deload = false;
      if (deloadReq.has(ws)) deload = true;
      // (1.15: none planned in a beginner's first 12 weeks of training. The one trial found a week
      // off gave no more growth and a little less strength, Coleman et al. 2024, and a planned
      // lighter week is coaching practice for higher volumes, Bell et al. 2023: D7 of the 1.15
      // research. Too hard on poor sleep twice in two weeks still brings one, deloadReq.)
      else if (sinceDeload >= 4 && trainingWeeks >= 4 && !(prog.level === 0 && trainingWeeks < 12 && personal(S, ws))) deload = true;
      // [kinds] 1.16, P10 of its research: "it feels too hard, or I get too sore" eases in for 4
      // weeks at 0.7 instead of 2, in the weeks planned with the kinds (src/kinds.js).
      const ka = kindsOn(S, ws) ? GH.kinds.answersAt(S, ws) : null;
      const ramp = ka && ('blocker' in ka ? ka.blocker : p.blocker) === 'hard' && prog.onramp.weeks < 4 ? { weeks: 4, mult: Math.min(0.7, prog.onramp.mult) } : prog.onramp;
      // [kinds] Z1: "not sure" starts smaller, in sets as in days and minutes, until two kept weeks
      // (or a tap) bring back the size chosen: a week at that size eases in as the on-ramp does.
      // (Not with sessions under 20 minutes: they hold about a set a group a week already, and fewer
      // would leave groups out.)
      const kw = kindsOn(S, ws) ? GH.kinds.base(S, ws, set) : null;
      const small = !!kw && kw.shrunk && kw.M >= 20;
      const onramp = !deload && (trainingWeeks < ramp.weeks || idle || small);
      const mult = deload ? 0.6 : onramp ? ((idle || small) && trainingWeeks >= ramp.weeks ? 0.7 : ramp.mult) : 1;
      // Sessions for the week.
      // [custom plans] Days a custom plan runs take their sessions from it (src/customplan.js).
      // [kinds] 1.16: the week's sessions of other kinds (intervals, a walk, a flow, core, balance)
      // beside the strength days (src/kinds.js). A plan of the person's own keeps its days as they
      // are: only the coach's days of a week it shares hold them.
      // (The engine plans two strength days or more: where a week has one, with its second
      // strength exposure inside an interval session, that session's day is the kinds' alone.)
      const ks = kindsOn(S, ws) ? GH.kinds.slotsOf(S, ws, set, { deload, onramp, mult, idle }) : null;
      const all = ks ? tpl.filter((t) => !ks.some((k) => k.offset === t.offset)).concat(ks) : tpl;
      const custom = GH.customPlan ? GH.customPlan.weekSessions(S, ws, all) : null;
      let sessions = (custom || all.map((t) => (t.title ? { tpl: t.idx, units: t.units, title: t.title, day: ws + t.offset, planned: ws + t.offset } : { tpl: t.idx, units: t.units, day: ws + t.offset, planned: ws + t.offset })))
        .filter((s) => s.day >= start);
      if (custom && all !== tpl) for (const s of sessions) if (GH.kinds.owns(s.tpl)) s.title = (all.find((t) => t.idx === s.tpl) || {}).title;
      // Moves (Plan tab, "Train today instead") replay on the day they were made, after any
      // earlier shifts; moves made before this week started apply up front.
      const applyMove = (mv) => {
        const s = sessions.find((x) => x.day === mv.from && !x.done && !x.dropped);
        if (s && !sessions.some((x) => x.day === mv.to && !x.dropped)) s.day = mv.to;
        sessions.sort((a, b) => (a.day == null ? 1e9 : a.day) - (b.day == null ? 1e9 : b.day));
      };
      const weekMoves = moves.filter((mv) => weekStart(mv.from) === ws);
      for (const mv of weekMoves) if (mv.at < ws) applyMove(mv);
      sessions.sort((a, b) => a.day - b.day);
      const week = { ws, sessions, phase: { deload, onramp, mult, idle }, trainingWeek: trainingWeeks + 1 };
      let freezeUsed = false;
      let weekHadWorkout = false;
      for (let d = ws; d < ws + 7; d++) {
        for (const mv of weekMoves) if (mv.at === d) applyMove(mv);
        const s = sessions.find((x) => x.day === d && !x.dropped);
        const info = { planned: s ? 'workout' : p.lightDays === false ? 'rest' : 'light', tpl: s ? s.tpl : null, done: false };
        if (d < start) { out.days[d] = { planned: 'none' }; continue; }
        if (doneByDay[d]) {
          info.done = true; info.planned = 'workout';
          if (s) s.done = true;
          else {
            // A workout on an unplanned day: it takes the next pending session.
            const next = sessions.find((x) => !x.done && !x.dropped && x.day > d);
            if (next) { next.day = d; next.done = true; info.tpl = next.tpl; }
          }
          weekHadWorkout = true; lastWorkoutDay = d;
          if (d <= today) { streak++; best = Math.max(best, streak); }
        } else if (s && d < today) {
          // Missed a planned workout: freeze or break, then shift the rest of the week a day.
          s.missed = true;
          if (!freezeUsed) { freezeUsed = true; info.frozen = true; }
          else { streak = 0; info.broken = true; }
          info.missed = true;
          // [custom plans] In a week that switches plans, only this plan's sessions move, up to its last day.
          const pending = sessions.filter((x) => !x.done && !x.dropped && x.day >= d && x.regime === s.regime);
          for (let i = pending.length - 1; i >= 0; i--) {
            pending[i].day += 1;
            if (pending[i].day > (pending[i].until != null ? pending[i].until : ws + 6)) { pending[i].dropped = true; pending[i].day = null; }
          }
          out.notices.push({ day: d, text: 'Moved your plan forward a day.' });
        } else if (!s && lightDone[d]) {
          info.done = true;
          if (d <= today) { streak++; best = Math.max(best, streak); }
        }
        out.days[d] = info;
      }
      // Re-label days after shifts (so later reads see where sessions ended up).
      for (let d = ws; d < ws + 7; d++) {
        if (d < start || !out.days[d]) continue;
        const s = sessions.find((x) => x.day === d && !x.dropped);
        if (s && !out.days[d].done) { out.days[d].planned = 'workout'; out.days[d].tpl = s.tpl; }
        else if (!s && !out.days[d].done && out.days[d].planned === 'workout' && !out.days[d].missed) out.days[d].planned = p.lightDays === false ? 'rest' : 'light';
      }
      week.freezeUsed = freezeUsed;
      week.allDone = sessions.length > 0 && sessions.every((x) => x.done);
      if (ws + 6 < today) {
        weekly = week.allDone ? weekly + 1 : 0;
        weeklyBest = Math.max(weeklyBest, weekly);
      }
      if (weekHadWorkout) { trainingWeeks++; sinceDeload = deload ? 0 : sinceDeload + 1; }
      else if (deload) sinceDeload = 0;
      out.weeks[ws] = week;
      if (ws === lastWeek) out.streak.freezeThisWeek = freezeUsed;
    }
    out.streak.current = streak; out.streak.best = best; out.streak.weekly = weekly; out.streak.weeklyBest = weeklyBest;
    return out;
  }

  function weekOf(S, day, cal) {
    const c = cal || calendar(S, day);
    return c.weeks[weekStart(day)] || null;
  }

  // Workouts planned and done since `from`, each counted once however often it rolled on a day:
  // { planned, done, missed (its week is over, or it dropped off the end), late (due already, and
  // still to do this week) }, planned being the other three together. Today's counts once it's done.
  // A workout on a day with nothing planned counts as both. The coach, what the models are told and
  // the insights all count this way.
  function tally(S, day, from, cal) {
    const c = cal || calendar(S, day);
    const out = { planned: 0, done: 0, missed: 0, late: 0 };
    const own = new Set();
    for (const w of Object.values(c.weeks)) {
      if (w.ws + 6 < from) continue;
      for (const s of w.sessions) {
        if (s.done) { own.add(s.day); if (s.day >= from) out.done++; continue; }
        if (s.planned < from || s.planned >= day) continue;
        if (s.dropped || w.ws + 6 < day) out.missed++; else if (s.missed) out.late++;
      }
    }
    for (let d = from; d <= day; d++) { const i = c.days[d]; if (i && i.done && i.planned === 'workout' && !own.has(d)) out.done++; }
    out.planned = out.done + out.missed + out.late;
    return out;
  }

  // What today holds: a workout (with its template), a light day, or done.
  function todayPlan(S, day, cal) {
    const c = cal || calendar(S, day);
    const info = c.days[day] || { planned: 'light' };
    const week = c.weeks[weekStart(day)];
    const doneLog = workoutLogs(S).find((l) => l.day === day && isDone(l));
    if (doneLog) return { type: 'done', log: doneLog, week };
    if (info.planned === 'workout') {
      const s = week && week.sessions.find((x) => x.day === day && !x.dropped);
      return { type: 'workout', tpl: s ? s.tpl : info.tpl, units: s ? s.units : [], week };
    }
    const light = S.log.find((l) => l.type === 'light' && l.day === day) || { walk: false, mobility: false };
    const next = week && week.sessions.find((x) => !x.done && !x.dropped && x.day > day);
    return { type: info.planned === 'rest' ? 'rest' : 'light', light, next, week };
  }

  // What was asked of one day in the coach's chat, or on Today: { minutes } (a workout of about that
  // long) and { easier } (a set less on each exercise). Events of type 'today', so they're gone
  // tomorrow and taken back by taking the event out (unaskDay). null: nothing was.
  function askedOf(S, day) {
    let o = null;
    for (const e of S.events || []) if (e && e.type === 'today' && e.day === day) o = Object.assign(o || {}, e.minutes ? { minutes: e.minutes } : null, e.easier ? { easier: true } : null);
    return o;
  }
  function askDay(S, day, what) { const e = Object.assign({ type: 'today', day, at: Date.now() }, what); S.events.push(e); return e; }
  // (key: only what asked for 'minutes', or 'easier'; at: only the one made then.)
  function unaskDay(S, day, key, at) { S.events = S.events.filter((e) => !(e && e.type === 'today' && e.day === day && (!key || e[key]) && (at == null || e.at === at))); }

  /* ================================================================== readiness */
  function median(a) { const s = a.filter((x) => x != null && isFinite(x)).sort((x, y) => x - y); if (!s.length) return null; const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
  function readiness(S, day) {
    const r = { minus: 0, legsMinus: 0, noFinisher: false, badSleep: false, low: false, reasons: [] };
    const h = (S.health && S.health.days) || {};
    const today = h[day] || {};
    const chip = S.sleepChip && S.sleepChip[day];
    const sleepMin = today.sleepMin != null ? today.sleepMin : null;
    if ((sleepMin != null && sleepMin < 300) || chip === '<5') {
      r.minus = 1; r.badSleep = true;
      r.reasons.push({ kind: 'sleep', text: sleepMin != null ? `Slept ${fmtMin(sleepMin)}: one less set per exercise today.` : 'Under 5 hours of sleep: one less set per exercise today.' });
    }
    const hist = (key) => { const v = []; for (let d = day - 14; d < day; d++) if (h[d] && h[d][key] != null) v.push(h[d][key]); return v; };
    const rhrHist = hist('rhr'), hrvHist = hist('hrv');
    if (today.rhr != null && rhrHist.length >= 5) {
      const med = median(rhrHist);
      if (today.rhr >= med + 7) { r.low = true; r.reasons.push({ kind: 'rhr', text: `Resting heart rate is ${Math.round(today.rhr - med)} bpm above your normal.` }); }
    }
    if (today.hrv != null && hrvHist.length >= 5) {
      const med = median(hrvHist);
      if (today.hrv <= med * 0.75) { r.low = true; r.reasons.push({ kind: 'hrv', text: `HRV is ${Math.round((1 - today.hrv / med) * 100)}% below your normal.` }); }
    }
    const feel = S.feel && S.feel[day];
    if (feel && feel.sore === 'very' && feel.energy === 'low') { r.low = true; r.reasons.push({ kind: 'feel', text: 'Very sore with low energy.' }); }
    // 1.17: very sore is enough on its own to take a set off everything, and the finisher, as a short
    // night is. It doesn't count as running low, which asks for a lighter week when it keeps happening.
    else if (feel && feel.sore === 'very' && from17(S, day)) { r.noFinisher = true; if (!r.minus) { r.minus = 1; r.sore = true; } r.reasons.push({ kind: 'sore', text: 'Very sore: one less set per exercise today, and no finisher.' }); }
    const ask = askedOf(S, day);
    if (ask && ask.easier && !r.minus) { r.minus = 1; r.reasons.push({ kind: 'asked', text: 'You asked for an easier day: one less set per exercise.' }); }
    if (r.low && !r.minus) { r.minus = 1; r.reasons.push({ kind: 'plan', text: 'One less set per exercise today.' }); }
    // Another hard session in the last day (Health Connect or logged by hand).
    const recent = [].concat((h[day] && h[day].exercise) || [], (h[day - 1] && h[day - 1].exercise) || []);
    const big = recent.find((e) => e.minutes >= 45 && !/walk/i.test(e.typeName || '') && !e.fromApp);
    if (big) { r.legsMinus = 1; r.noFinisher = true; r.reasons.push({ kind: 'exercise', text: `${big.minutes} min of ${big.typeName || 'exercise'} logged: easier on legs, no finisher.` }); }
    return r;
  }
  function fmtMin(min) { const h = Math.floor(min / 60), m = Math.round(min % 60); return m ? `${h} h ${m}` : `${h} h`; }

  /* ================================================================== session build */
  // ctx: { occ: which of the week's sessions with this unit it is, prog }.
  function slotsForUnit(unit, sets, S, dayIdx, day, ctx) {
    const c = ctx || {};
    // A ladder counts when it, or the stand-in a health condition swaps in for it (src/access.js),
    // has rungs today.
    const has = (fam) => rungs(S, famFor(S, fam, day), day).length > 0;
    const focus = focusOf(S.profile);
    const prog = c.prog || programFor(S.profile);
    // Rotations advance by session and by week, so every option comes round.
    const rot = (c.occ || 0) + Math.floor(weekStart(day) / 7);
    // Calves get sets of their own when they're a focus or legs are a top goal.
    const calfFocus = focus.includes('calves');
    const calfSets = (fam) => (has(fam) && ((calfFocus && sets >= 3) || (prog.tiers.legs === 1 && sets >= 4)) ? (calfFocus && sets >= 7 ? 2 : 1) : 0);
    if (placeOf(S, day) === 'gym') { const g = gymSlots(unit, sets, dayIdx, has, { rot, focus, calfSets }); if (g) return leanToFocus(standIns(S, g, day), focus); }
    const out = [];
    const split = (a, b, n, bias) => {
      if (n <= 0) return;
      if (n === 1 || !has(b)) { out.push([a, n]); return; }
      if (!has(a)) { out.push([b, n]); return; }
      const first = bias ? Math.ceil(n / 2) : Math.floor(n / 2);
      if (first > 0) out.push([a, first]);
      if (n - first > 0) out.push([b, n - first]);
    };
    if (unit === 'chest') {
      if (sets > 4 && has('chestDb')) { out.push(['push', 4]); out.push(['chestDb', sets - 4]); } else out.push(['push', sets]);
    } else if (unit === 'legs') {
      // The second exercise rotates hinge → glute bridge → hamstring curl (a focus on their muscles
      // keeps it to the ones that train them).
      const calf = calfSets('calf');
      split('squat', rotatePick(['hinge', 'glute', 'hamCurl'], has, focus, rot) || 'hinge', sets - calf, dayIdx % 2 === 0);
      if (calf) out.push(['calf', calf]);
    } else if (unit === 'back') {
      if (has('pull') && sets >= 3) { const pr = Math.round(sets * 0.4); out.push(['pull', pr]); split('row', 'rear', sets - pr, true); }
      else if (has('backExt') && sets >= 3) {
        // No pull-up bar: the lower back gets an exercise of its own.
        const be = Math.max(1, Math.round(sets * 0.25));
        split('row', 'rear', sets - be, true);
        out.push(['backExt', be]);
      } else split('row', 'rear', sets, true);
    } else if (unit === 'shoulders') split('press', 'raise', sets, true); // an overhead press, then raises
    return leanToFocus(standIns(S, out, day), focus);
  }
  // A slot whose ladder a health condition rules out takes its stand-in (src/access.js). Stand-ins
  // can fill two slots with the same ladder (a press and a raise both seated): those merge into one.
  function standIns(S, slots, day) {
    const merged = [];
    for (const [f, n] of slots) {
      const fam = famFor(S, f, day);
      const same = merged.find((x) => x[0] === fam);
      if (same) same[1] += n; else merged.push([fam, n]);
    }
    return merged.filter(([f, n]) => n > 0 && rungs(S, f, day).length > 0);
  }
  // The first of `fams` available today, going round them with `rot`; with a focus, only the ones
  // that train a focus muscle take turns.
  function rotatePick(fams, has, focus, rot) {
    const avail = fams.filter(has);
    if (!avail.length) return null;
    const best = Math.max(...avail.map((f) => focusScore(f, focus)));
    const pool = best > 0 ? avail.filter((f) => focusScore(f, focus) === best) : avail;
    return pool[((rot % pool.length) + pool.length) % pool.length];
  }
  // A day's slots for a unit lean one set toward the exercise that trains a focus muscle most.
  function leanToFocus(slots, focus) {
    if (!focus.length || slots.length < 2) return slots;
    const sc = slots.map(([f]) => focusScore(f, focus));
    const hi = sc.indexOf(Math.max(...sc));
    let lo = -1;
    slots.forEach(([, n], i) => { if (sc[i] < sc[hi] && n >= 2 && (lo < 0 || sc[i] < sc[lo] || (sc[i] === sc[lo] && n > slots[lo][1]))) lo = i; });
    if (lo < 0) return slots;
    const out = slots.map((x) => x.slice());
    out[lo][1]--; out[hi][1]++;
    return out;
  }

  // At the gym: a main lift for the unit, then a second angle or an isolation move, so a muscle gets
  // a compound and an isolation exercise across the week. null = nothing gym-specific is available
  // (the home families, which also work with gym dumbbells, take over).
  function gymSlots(unit, sets, dayIdx, has, ctx) {
    const c = ctx || { rot: dayIdx, focus: [], calfSets: () => 0 };
    const out = [];
    const pick = (...fams) => fams.find((f) => has(f)) || null;
    const put = (fam, n) => { if (fam && n > 0) out.push([fam, n]); };
    const even = dayIdx % 2 === 0;
    if (unit === 'chest') {
      const main = pick('pressG');
      if (!main) return null;
      const second = even ? pick('inclineG', 'flyG') : pick('flyG', 'inclineG');
      if (sets >= 4 && second) { const a = Math.ceil(sets * 0.6); put(main, a); put(second, sets - a); } else put(main, sets);
    } else if (unit === 'legs') {
      const main = pick('squatG');
      if (!main) return null;
      // Second: a hinge, hip thrust or lunge in turn; third: an isolation move (calves when they're
      // a focus or legs are a top goal).
      const hinge = rotatePick(['hingeG', 'gluteG', 'lungeG'], has, c.focus, c.rot);
      const iso = c.calfSets('calfG') ? pick('calfG') : rotatePick(even ? ['legCurlG', 'legExtG', 'calfG'] : ['legExtG', 'legCurlG', 'calfG'], has, c.focus, 0);
      if (sets >= 6 && hinge && iso) {
        const a = Math.ceil(sets * 0.4), b = Math.ceil((sets - a) * 0.6);
        put(main, a); put(hinge, b); put(iso, sets - a - b);
      } else if (hinge) { const a = even ? Math.ceil(sets / 2) : Math.floor(sets / 2); put(main, a); put(hinge, sets - a); }
      else put(main, sets);
    } else if (unit === 'back') {
      const pull = pick('pullG'), row = pick('rowG'), rear = pick('rearG');
      if (!pull && !row) return null;
      if (pull && row) {
        const pr = Math.max(1, Math.round(sets * 0.4));
        const rr = rear && sets >= 5 ? Math.max(1, Math.round(sets * 0.2)) : 0;
        put(pull, pr); put(row, sets - pr - rr); put(rear, rr);
      } else put(pull || row, sets);
    } else if (unit === 'shoulders') {
      const press = pick('ohpG'), raise = pick('raiseG');
      if (!press && !raise) return null;
      // An overhead press, then raises.
      if (press && raise && sets >= 2) { const a = Math.ceil(sets / 2); put(press, a); put(raise, sets - a); } else put(press || raise, sets);
    } else return null;
    const res = out.filter(([, n]) => n > 0);
    return res.length ? res : null;
  }

  // Distribute a group's weekly sets across the days that train it.
  function perSession(total, f, k) { const base = Math.floor(total / f); return base + (k < total - base * f ? 1 : 0); }

  // The settings a week's split comes from: those in force when the week starts (or on the start
  // day), exactly as the calendar reads them, so a time change mid-week never reshuffles it.
  function weekSettings(S, ws) {
    const start = S.profile.startDay;
    return settingsAt(S, start == null ? ws : ws + 6 < start ? start : Math.max(ws, start));
  }
  // Weeks before S.engineFrom (the week after 1.6 first ran) keep 1.5's split, so what's done and
  // what's left of that week keep their meaning; later weeks come from the optimizer.
  const legacyWeek = (S, ws) => S.engineFrom != null && ws < S.engineFrom;
  // 1.15's personal plans: a goal muscle on two days or more with its sets shared out, at most 4 sets
  // of an exercise, few exercises with 2 sets or more each, weights judged light, right or heavy for
  // the person, abs and arms trained for size, and the eating answer. They change which days train
  // what and what a session holds, so they start with S.personalFrom: a state saved before 1.15 gets
  // the week after it's first loaded (the migration in src/optimizer.js), a new state its first
  // week. Earlier weeks are planned as 1.14 planned them, on a copy of the profile marked legacyPlan
  // (as legacyRules does for 1.13's rules), and the trial weeks a split is scored on carry the mark.
  const personal = (S, day) => !!S && !(S.profile && S.profile.legacyPlan) && !(S.personalFrom != null && day != null && weekStart(day) < S.personalFrom);
  // 1.17's sessions: what a workout holds and how it moves on, as a coach would write it (docs/
  // DEVELOPING.md lists the rules). They change what a plan contains, so they start with
  // S.sessionsFrom, as 1.15's started with S.personalFrom: a state saved before 1.17 gets them the
  // Monday after it's first loaded (the migration in src/optimizer.js), a new state from its first
  // week. Earlier weeks plan, and move on, exactly as 1.16.1's did, on a copy of the profile marked
  // plan16 where a split is worked out from one.
  const from17 = (S, day) => personal(S, day) && !(S.profile && S.profile.plan16) && !(S.sessionsFrom != null && day != null && weekStart(day) < S.sessionsFrom);
  // The profile and program a week's split is made from: the person as they are, with that week's
  // days, weekdays and minutes, and how simple sessions are (fewer exercises a day). A week before
  // 1.13's rules started is marked legacyRules, so its split is the one it had; from then, type 2
  // diabetes trains strength on 3 of the days at most, with sessions of 15 minutes or more
  // (src/access.js oldRules, strengthDays).
  function weekInputs(S, ws, set) {
    const st = set || weekSettings(S, ws);
    const p = S.profile;
    const A = GH.access;
    const old = A && A.oldRules ? A.oldRules(S, ws) : false;
    const mark = Object.assign(old ? { legacyRules: true } : {}, personal(S, ws) ? null : { legacyPlan: true }, from17(S, ws) ? null : { plan16: true });
    let wk = !old && A && A.strengthDays ? A.strengthDays(p, { days: st.days, weekdays: st.weekdays, minutes: st.minutes }) : { days: st.days, weekdays: st.weekdays };
    // [kinds] 1.16: in a week planned with the other kinds of session, the days that train strength
    // are the ones its prediction gives it (src/kinds.js), with the minutes their sets have.
    let minutes = st.minutes;
    if (kindsOn(S, ws)) { const k = GH.kinds.strengthDays(S, ws, wk, st); wk = k; if (k.minutes) minutes = k.minutes; }
    return { set: st, p: Object.assign({}, p, { days: wk.days, weekdays: wk.weekdays, minutes, complexity: S.complexity || 0 }, mark), prog: programFor(Object.assign({}, p, { days: wk.days }, mark)) };
  }
  // The state's stamp, worked out once for a piece of work (op): what's planned doesn't change
  // during one.
  function stampOf(S) {
    const om = opMap(S);
    if (!om) return stateStamp(S);
    let v = om.get('stamp');
    if (v == null) om.set('stamp', (v = stateStamp(S)));
    return v;
  }
  // [kinds] Whether a week is planned with 1.16's other kinds of session (src/kinds.js: from
  // S.kindsFrom, as `personal` tells 1.15's weeks).
  const kindsOn = (S, day) => !!(GH.kinds && GH.kinds.on(S, day));
  // The week's sessions as templates: the strength days, then the other kinds' in that week.
  function weekTemplate(S, ws, set) {
    const tpl = templateOf(S, ws, set);
    if (!kindsOn(S, ws)) return tpl;
    // (As the calendar has it: a day the kinds hold is theirs alone.)
    const ks = GH.kinds.slotsOf(S, ws, set);
    return tpl.filter((t) => !ks.some((k) => k.offset === t.offset)).concat(ks).sort((a, b) => a.offset - b.offset);
  }
  // The minutes a day's session has: the time set, or what the kinds leave a strength day's sets
  // (a block of another kind after them, or the smaller start for someone not sure yet).
  function budgetAt(S, day) {
    const m = kindsOn(S, day) ? GH.kinds.budget(S, day) : null;
    return clampInt(m || settingsAt(S, day).minutes || S.profile.minutes || 25, 10, 60);
  }
  // What a light day holds: the walk's minutes and what its two parts are called (1.16's weeks can
  // name an interval walk, a walk after a meal, a balance session; src/kinds.js light).
  function lightPlan(S, day) {
    const L = kindsOn(S, day) ? GH.kinds.light(S, day) : null;
    const walkMin = L ? L.walk.min : programFor(S.profile).walkMin;
    const seated = seatedPlan(S.profile);
    return { walkMin, walkTitle: L ? L.walkTitle : seated ? seatedWalk(walkMin) : `Walk ${walkMin}+ min`, flowTitle: L ? L.flowTitle : 'Mobility flow', title: L ? L.title : seated ? 'Seated cardio and mobility' : 'Walk and mobility', seated, kinds: L };
  }
  // A seated plan's easy cardio, wherever others have a walk (src/access.js, 'seated').
  const seatedPlan = (p) => Array.isArray(p && p.conditions) && p.conditions.includes('seated');
  const seatedWalk = (min) => `Seated cardio ${min}+ min`;
  function templateOf(S, ws, set) {
    const w = weekInputs(S, ws, set);
    // (With the state, the optimizer can keep the split in it for the next launch.)
    return legacyWeek(S, ws) || !GH.optimizer ? templateV1(w.p, w.prog) : GH.optimizer.template(w.p, w.prog, S);
  }
  // 1.5's sets for each group of a template day: the week's sets (scaled for the phase) shared out
  // over the days that train the group. Legacy weeks keep these, before the optimizer's fit.
  function legacyGroupSets(S, tpl, t, mult) {
    // (Those weeks came before 1.13's rules too.)
    const prog = programFor(Object.assign({}, S.profile, { legacyRules: true }));
    const occurrence = (unit) => tpl.slice(0, t.idx).filter((x) => x.units.includes(unit)).length;
    const out = {};
    for (const unit of t.units) for (const g of UNIT_GROUPS[unit]) out[g] = perSession(Math.round((S.vol[g] != null ? S.vol[g] : prog.start[g]) * mult), prog.freq[unit] || 1, occurrence(unit));
    return out;
  }
  // The day plan when there is no optimizer: 1.5's split and sets.
  function plainDayPlan(S, ws, tplIdx, mult) {
    const tpl = templateOf(S, ws);
    const t = tpl[tplIdx] || tpl[0] || { idx: 0, offset: 0, units: [] };
    return { idx: t.idx, units: t.units, tplLen: tpl.length, occ: occurrences(tpl, t), legIdx: (tpl.find((x) => x.units.includes('legs')) || {}).idx, groupSets: legacyGroupSets(S, tpl, t, mult) };
  }
  // Which occurrence of each unit this day is within its week (rotations and remainders use it).
  function occurrences(tpl, t) {
    const out = {};
    for (const u of t.units) out[u] = tpl.slice(0, t.idx).filter((x) => x.units.includes(u)).length;
    return out;
  }
  // A day's slots: each of its groups' sets shared out over that group's exercises (the ladders
  // for the unit, with their rotations, stand-ins and focus leaning).
  // 1.15 (personal): few exercises, done properly. A group's sets for the day go to one exercise up
  // to 3 sets, two from 4 and three from 8 while the session has exercises to spare for its minutes
  // (dp.cap, src/optimizer.js exCap), and never fewer than keep each at 4 sets or under (past about
  // that many sets of one move in a session each adds little: the dose-response flattens, Pelland
  // et al. 2026, and long runs of one exercise get dull and sloppy). Which exercise comes from the group's angles, the
  // ladders that train it differently: a curl and a hammer curl, an overhead extension (the long
  // head at long length, Maeo et al. 2023) and a close-grip push-up (the other heads, Brandão et al.
  // 2020), a crunch and a reverse crunch or leg raise (both grow the abs, Lessa 2024). A goal's
  // first two angles take turns over the week's days and stay put week to week, so each is done
  // long enough to get good at (low complexity predicts the habit, Kaushal & Rhodes 2015; no
  // random rotation, Baz-Valle et al. 2019); a group that isn't a goal also turns every four weeks,
  // so each angle comes round on its one day.
  const ANGLES = {
    biceps: ['curl', 'hammer'], triceps: ['triceps', 'triPush'], chest: ['push', 'chestDb'], shoulders: ['press', 'raise'],
    legs: ['squat', 'hinge', 'glute', 'hamCurl'], back: ['pull', 'row', 'rear', 'backExt'], abs: ['absLoad', 'abs', 'coreSide', 'coreRot'],
  };
  const GYM_ANGLES = {
    biceps: ['curlG'], triceps: ['triG'], chest: ['pressG', 'inclineG', 'flyG'], shoulders: ['ohpG', 'raiseG'],
    legs: ['squatG', 'hingeG', 'gluteG', 'lungeG', 'legCurlG', 'legExtG'], back: ['pullG', 'rowG', 'rearG'], abs: ['absG'],
  };
  const SUPPORT = ['rear', 'backExt', 'glute', 'hamCurl', 'calf', 'coreSide', 'coreRot', 'flyG', 'gluteG', 'lungeG', 'legCurlG', 'legExtG', 'calfG', 'rearG'];
  const exFor = (n) => (n <= 0 ? 0 : n <= 4 ? 1 : n <= 8 ? 2 : 3);
  // A group's ladders on a day as slots15 reads them, in the order it tries them: each { f, id, r },
  // the ladder (or its stand-in), the move it would use, and how it ranks there (weak: the move isn't
  // the right one for this person; light: a weight in the light zone). Kept for one op(): a week's
  // plan measures its days many times over, and only a ladder starting (ensureProg, progGen) changes
  // what these read. And from one op() to the next while the state is as its stamp says (opStamp):
  // the sessions built from a week's plan ask what planning it found.
  let progGen = 0;
  const candsMemo = new WeakMap();
  function opStamp(S, stamp) {
    const om = opMap(S);
    if (!om) return;
    om.set('stamp', stamp); // (stampOf: what else asks during this piece of work)
    let keep = candsMemo.get(S);
    if (!keep || keep.stamp !== stamp) candsMemo.set(S, (keep = { stamp, m: new Map() }));
    om.set('keep', { keep, gen: progGen });
  }
  function cands15(S, day, g, atGym, focus, tier) {
    const om = opMap(S);
    const k = om && `s15|${g}|${day}|${atGym ? 1 : 0}|${progGen}`;
    const hit = om && om.get(k);
    if (hit) return hit;
    const kp = om && om.get('keep');
    const keep = kp && kp.gen === progGen ? kp.keep.m : null;
    const k2 = `${g}|${day}|${atGym ? 1 : 0}`;
    const kept = keep && keep.get(k2);
    if (kept) { om.set(k, kept); return kept; }
    const now = from17(S, day);
    let list = now ? angles17(S, day, g, atGym) : (atGym ? GYM_ANGLES[g] : []).concat(ANGLES[g]);
    // (A gym with no squat for them, a barbell's only, or all too deep for careful knees: the home
    // squats come first in its place, so the knees still have their exercise.)
    if (g === 'legs' && atGym && !rungs(S, 'squatG', day).length && rungs(S, 'squatG', day, { own: true }).length) list = ['squat'].concat(list.filter((f) => f !== 'squat' && f !== 'squatG'));
    // Calves get sets of their own when they're a focus or legs are a top goal.
    if (g === 'legs' && (focus.includes('calves') || tier === 1)) list = list.slice(0, 2).concat(atGym ? 'calfG' : [], now && atGym && rungs(S, 'calfG', day).length ? [] : 'calf', list.slice(2));
    const out = [];
    const seen = new Set();
    const add = (f0) => {
      const f = famFor(S, f0, day);
      if (seen.has(f)) return;
      seen.add(f);
      if (!rungs(S, f, day).length) return;
      const pk = pinnedFor(S, f, day) || pickMove(S, f, day);
      if (!pk || !pk.id) return;
      // (A big move on a weight in the light zone comes after one the body loads: push-ups before
      // a light floor press. A small one too light for both hands is done one arm at a time and
      // keeps its place: the overhead extension leads the triceps, as it grows the long head most,
      // Maeo et al. 2023, and every arm plan has one, A6 of the 1.15 research.)
      const w = weightFit(S, pk.id, day);
      // (1.17: a row keeps its place on a light weight too. It used to come after a towel held tight,
      // so someone with one back exercise a week never pulled anything.)
      const light = !!w && !(now && f === 'row') && (COMPOUND.includes(f) ? w.high : w.fit === 'light' && !oneArm(S, M().MOVES[pk.id], day));
      // (1.17: and one that has topped out comes after the group's others, where it has more to give:
      // not a row or a knee bend, which everyone keeps.)
      const st = now && S.prog[f];
      const full = !!st && st.full === pk.id && (st.rung === pk.id || isGymFam(f)) && f !== 'row' && f !== 'rowAlt' && !KNEES.includes(f);
      // (1.17: and one whose own exercises all hurt today, so another of the group's stands in, comes after
      // those that still have theirs: a sore shoulder had back extensions lead and left the row out.)
      const own = !now || M().LADDERS[f].rungs.includes(pk.id) || M().MOVES[pk.id].family === f;
      if (!own) { out.push({ f, id: pk.id, r: weak(S, pk.id, day) ? 10 : 2 }); return; }
      out.push({ f, id: pk.id, r: (weak(S, pk.id, day) ? 10 : light ? 1 : full ? 0.5 : 0) - (now && g === 'back' && (f === 'backExt' || f === 'hipAlt') ? 0 : 2 * focusScore(f, focus)) }); // (a focus on the glutes doesn't put back extensions before the row)
    };
    list.forEach(add);
    // (1.17: and where nothing at the gym bends the knees for them, no squat their wrists allow or an
    // empty bar that's too much, the home squats do.)
    if (now && g === 'legs' && atGym && !out.some((c) => KNEES.includes(c.f) && c.f !== 'legSeat' && c.r < 5)) add('squat');
    // (And a gym whose heaviest dumbbells have run out for the hinge, twenty reps with them, has it done
    // on one leg.)
    if (now && g === 'legs' && atGym && S.prog.hingeG && S.prog.hingeG.full) add('hinge');
    if (now && g === 'legs') bendFirst(S, out, day, atGym);
    if (om) om.set(k, out);
    if (keep && kp.gen === progGen) keep.set(k2, out);
    return out;
  }
  // 1.17: a group's ladders on a day, in the order they're tried. At a gym they're the gym's: the home
  // ones only where it has fewer than two for the group (and never a household move there, weak17).
  // With ongoing back pain the abs are side planks, bird dogs and dead bugs, which is what the plan
  // promises (src/access.js).
  const GYM17 = {
    biceps: ['curlG', 'curl2G'], triceps: ['triG', 'tri2G'], chest: ['pressG', 'inclineG', 'flyG'], shoulders: ['ohpG', 'raiseG'],
    legs: ['squatG', 'hingeG', 'legCurlG', 'legExtG', 'gluteG', 'lungeG'], back: ['pullG', 'rowG', 'rearG', 'backExt'],
  };
  const BACK_ABS = ['coreSide', 'coreAlt', 'abs', 'absLoad', 'coreRot'];
  function angles17(S, day, g, atGym) {
    if (g === 'abs' && sparesBack(S)) return BACK_ABS;
    const own = ANGLES[g];
    if (!atGym) return own;
    if (!GYM17[g]) return GYM_ANGLES[g].concat(own);
    const gym = GYM17[g].filter((f) => rungs(S, famFor(S, f, day), day).length); // (or the stand-in for one their body rules out)
    return gym.length < 2 ? gym.concat(own) : gym;
  }
  // 1.17: legs start with a knee-bending move, a squat or a leg press, and a loaded lunge or split
  // squat where the gym's only squat is too light to count: a hotel gym's 50 lb dumbbell gave someone
  // with legs for a goal 12 weeks of deadlifts and calf raises. The hinge comes next. Careful knees
  // with a weight to hinge with start there, and sit down to a chair second.
  const KNEES = ['squatG', 'squat', 'lungeG', 'legSeat'];
  function bendFirst(S, list, day, atGym) {
    if (!list.length) return;
    // (One that has topped out after one that hasn't.)
    const best = (fams) => fams.map((f) => list.find((c) => c.f === f)).filter((c) => c && c.r < 5).sort((a, b) => (a.r === 0.5) - (b.r === 0.5))[0];
    const front = [];
    const bend = best(KNEES);
    const hinge = best(atGym ? ['hingeG', 'gluteG', 'hinge'] : ['hinge', 'glute', 'hipAlt']);
    const m = hinge && M().MOVES[hinge.id];
    if (bend) front.push(bend);
    if (hinge) { if (bend && sparesKnees(S) && m.load && !M().MOVES[bend.id].load) front.unshift(hinge); else front.push(hinge); }
    // (Ranked level, so their order holds; a focus still moves one up.)
    // (The first leads even a focus on the calves, which comes right after it.)
    const top = list.reduce((a, c) => Math.min(a, c.r), 0);
    front.forEach((c, i) => { c.r = Math.min(c.r, i ? 0 : top); list.splice(list.indexOf(c), 1); });
    list.unshift(...front);
  }
  function slots15(S, day, dp) {
    const prog = programFor(S.profile);
    const gs = dp.groupSets || {};
    const focus = focusOf(S.profile);
    // (Four weeks at a time, from the plan's first week: exercises held long enough to learn.)
    const week = Math.max(0, Math.floor((weekStart(day) - weekStart(S.profile.startDay || 0)) / 28));
    const atGym = placeOf(S, day) === 'gym';
    const now = from17(S, day);
    const weekNo = Math.max(0, Math.floor((weekStart(day) - weekStart(S.profile.startDay || 0)) / 7));
    const bored = now && kindsOn(S, day) && GH.kinds.bored(S, day);
    const slots = [];
    const used = new Set();
    // How many exercises each group gets: what suits its sets, fewer while the day holds more than
    // its minutes take (the groups with the most to spare first, the lesser goals before the top).
    const want = {};
    for (const unit of dp.units) for (const g of UNIT_GROUPS[unit]) { const n = Math.min(12, gs[g] || 0); if (n > 0) want[g] = n <= ((prog.tiers[g] || 3) > 2 ? 4 : 3) ? 1 : n <= 7 ? 2 : 3; }
    // (dp.ex: the exercises the week's plan gave the day, balance practice at its start counted.)
    for (let over = Object.values(want).reduce((a, k) => a + k, 0) - (dp.ex || dp.cap || Infinity); over > 0; over--) {
      const g = Object.keys(want).filter((q) => want[q] > exFor(gs[q])).sort((a, b) => want[b] - want[a] || (prog.tiers[b] || 3) - (prog.tiers[a] || 3))[0];
      if (!g) break;
      want[g]--;
    }
    // (1.17: a day of two exercises with four sets of one gives that group a second, legs first: a
    // squat and a hinge, where a lower-body day of 40 minutes was four sets of split squats, some
    // crunches and a long easy march.)
    if (now && !(S.complexity > 0)) while (Object.values(want).reduce((a, k) => a + k, 0) < 3 && (!dp.ex || Object.values(want).reduce((a, k) => a + k, 0) < dp.ex)) {
      const g = Object.keys(want).filter((q) => want[q] === 1 && gs[q] >= 4 && q !== 'abs').sort((a, b) => (b === 'legs') - (a === 'legs') || gs[b] - gs[a])[0];
      if (!g) break;
      want[g] = 2;
    }
    for (const unit of dp.units) {
      for (const g of UNIT_GROUPS[unit]) {
        const n = Math.min(12, gs[g] || 0);
        if (n <= 0) continue;
        const tier = prog.tiers[g] || 3;
        // The ladders that can be done today (or their stand-ins, src/access.js), each once, a
        // focus's first; the ones whose exercise isn't the right one for this person (weak) last.
        const fams = [];
        const ids = {}, R = {};
        let shared = null;
        for (const c of cands15(S, day, g, atGym, focus, tier)) {
          if (used.has(c.id)) { shared = shared || c; continue; }
          fams.push(c.f); ids[c.f] = c.id; R[c.f] = c.r;
        }
        // (A group whose only exercise another group's already uses, a stand-in both share, still
        // has it: the two become one exercise that counts for both, mergeSame.)
        if (!fams.length && shared) { fams.push(shared.f); ids[shared.f] = shared.id; R[shared.f] = shared.r; }
        if (!fams.length) continue;
        const rank = (f) => R[f];
        let order = fams.map((f, i) => [f, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map((x) => x[0]);
        // (An exercise that isn't the right one only when the group has no other.)
        if (order.some((f) => rank(f) < 5)) order = order.filter((f) => rank(f) < 5);
        // The angles that take turns leading: a goal's first two; the support moves (rear shoulders,
        // the lower back, bridges, calves, side and rotation work) only lead for a focus, or for abs
        // that aren't a goal, which go round them all (trunk control, the sides, rotation).
        const main = (f) => !SUPPORT.includes(f) || focusScore(f, focus) > 0 || (g === 'abs' && (tier > 1 || (now && sparesBack(S)))) || (now && KNEES.includes(f));
        // (A seated hip hinge standing in for the lower back's own exercise doesn't take the row's turn.)
        const lesser = (f) => now && g === 'back' && f === 'hipAlt';
        let turn = 0;
        while (turn < order.length && turn < (g === 'abs' && tier > 1 ? 4 : 2) && main(order[turn]) && !lesser(order[turn])) turn++;
        // (From 50 every leg day leads with its squat: the week's first is done fast, src/access.js,
        // and the ladder only moves on from the sets done at the usual pace.)
        turn = g === 'legs' && S.profile.age >= 50 ? 1 : Math.max(1, turn);
        // (The arms' and abs' turns as goals are counted over the week's days that train them,
        // dp.gocc, so on two days each of their two exercises comes once: an overhead extension and
        // close-grip push-ups, a crunch and a reverse crunch, A2 and A6 of the 1.15 research.)
        const occ = (tier === 1 || now) && dp.gocc && dp.gocc[g] != null ? dp.gocc[g] : (dp.occ || {})[unit] || 0;
        // (1.17: the legs' turn starts with the knee bend every week, and the back's goes round by
        // the week: on one exercise a week, four weeks of hinges meant a month without a squat.)
        const lead = (occ + (tier === 1 || (now && g === 'legs') ? 0 : now && (g === 'back' || (g === 'abs' && sparesBack(S))) ? weekNo : week)) % turn;
        const pickN = Math.min(order.length, S.complexity > 0 && !dp.multi ? 1 : want[g]);
        let rest = order.filter((f, i) => i !== lead);
        // (1.17: someone who gets bored has the second exercises turn by the week, the first staying
        // put to get better at: varied exercises kept people keener with the same gains, Baz-Valle et
        // al. 2019. The ones that suit them less stay last.)
        if (bored && pickN > 1 && rest.length > pickN - 1) { const n = rest.filter((f) => rank(f) <= 0).length || rest.length, k = weekNo % n; rest = rest.slice(k, n).concat(rest.slice(0, k), rest.slice(n)); }
        // (1.17: a leg goal's third exercise takes turns too, calves one day and a lunge, a leg curl or
        // a bridge the next.)
        if (now && g === 'legs' && pickN > 2 && rest.length > 2) { const k = occ % (rest.length - 1); rest = rest.slice(0, 1).concat(rest.slice(1 + k), rest.slice(1, 1 + k)); }
        // (And what they'd like to bring up, the calves say, comes second after the week's first leg day:
        // the knee bend and the hinge left it no room.)
        if (now && g === 'legs' && occ > 0 && pickN > 1) {
          const own = rest.filter((f) => focusScore(f, focus) > 0), k = own.length ? (occ - 1) % own.length : 0;
          rest = own.slice(k).concat(own.slice(0, k), rest.filter((f) => !own.includes(f)));
        }
        const chosen = [order[lead]].concat(rest).slice(0, pickN);
        // Abs as a goal: the sets go to the two moves that load the front of the abs. The sides and
        // rotation (side planks train the obliques hard enough to strengthen them, Ekstrom et al.
        // 2007) come as the second exercise on every other abs day that has two, the two of them
        // four weeks each, so they aren't left out for good and take nothing from a short day.
        if (g === 'abs' && tier === 1 && pickN === 2 && occ % 2 === 1 && !(now && sparesBack(S))) {
          const sides = order.filter((f) => (f === 'coreSide' || f === 'coreRot') && !chosen.includes(f));
          if (sides.length) chosen[1] = sides[week % sides.length];
        }
        chosen.forEach((fam, i) => {
          const sets = Math.floor(n / pickN) + (i < n % pickN ? 1 : 0);
          used.add(ids[fam]);
          slots.push({ fam, sets, group: g });
        });
      }
    }
    return slots;
  }
  function slotsOfDay(S, day, dp) {
    if (personal(S, day)) return slots15(S, day, dp);
    const prog = programFor(S.profile);
    const slots = [];
    const atGym = placeOf(S, day) === 'gym';
    const gs = dp.groupSets || {};
    for (const unit of dp.units) {
      if (unit === 'abs') {
        const n = gs.abs || 0;
        if (n <= 0) continue;
        // The core exercises rotate with the day's turn in the week and week by week, so each comes
        // round whichever days the core is trained on.
        const rot = ((dp.occ || {}).abs || 0) + Math.floor(weekStart(day) / 7);
        const avail = (f) => rungs(S, f, day).length > 0;
        let pair = [...new Set(CORE_ROTATION[rot % CORE_ROTATION.length].map((f) => famFor(S, f, day)))].filter(avail);
        // At the gym, one of the two ab slots is a cable or hanging move.
        if (atGym && avail('absG')) pair = ['absG'].concat(pair.filter((f) => f !== 'absLoad' && f !== 'abs')).slice(0, 2);
        // One or two core sets: one exercise, each core family in turn (the obliques get their share).
        const one = atGym && avail('absG') ? pair : [...new Set(CORE_ONE.map((f) => famFor(S, f, day)))].filter(avail);
        if (n <= 2 || pair.length < 2) { const fam = one.length ? one[rot % one.length] : pair[0]; if (fam) slots.push({ fam, sets: n, group: 'abs' }); }
        else { slots.push({ fam: pair[0], sets: Math.ceil(n / 2), group: 'abs' }); slots.push({ fam: pair[1], sets: Math.floor(n / 2), group: 'abs' }); }
        continue;
      }
      if (unit === 'arms') {
        for (const g of UNIT_GROUPS.arms) {
          const n = gs[g] || 0;
          const gymFam = g === 'biceps' ? 'curlG' : 'triG';
          const fam = atGym && rungs(S, gymFam, day).length ? gymFam : famFor(S, g === 'biceps' ? 'curl' : 'triceps', day);
          if (n > 0 && rungs(S, fam, day).length) slots.push({ fam, sets: n, group: g });
        }
        continue;
      }
      const g = UNIT_GROUPS[unit][0];
      const n = gs[g] || 0;
      if (n <= 0) continue;
      for (const [fam, k] of slotsForUnit(unit, n, S, dp.idx, day, { occ: (dp.occ || {})[unit] || 0, prog })) slots.push({ fam, sets: k, group: g });
    }
    // Simpler sessions (complexity 1 or 2): one exercise for each group, with all its sets (unless
    // asked for each option, dp.multi).
    if (S.complexity > 0 && !dp.multi) {
      const one = [];
      for (const sl of slots) { const same = one.find((x) => x.group === sl.group); if (same) same.sets += sl.sets; else one.push(Object.assign({}, sl)); }
      return one;
    }
    return slots;
  }

  // Build the session for a template on a day. opts: { short, noReadiness, noTrim, forceMult, cal }
  // The day's sets come from the week's plan (GH.optimizer.dayPlan), the session is built from them
  // (realize), then fitted to its time (GH.optimizer.fit). Cached: the same state, day and options
  // give the same session (a fresh copy each time, since callers change theirs).
  function buildSession(S, day, tplIdx, opts) {
    return op(() => build(S, day, tplIdx, opts));
  }
  function build(S, day, tplIdx, opts) {
    let o = opts || {};
    // (A day asked for a shorter workout, whoever builds it: short on time, at that many minutes.)
    const ask = o.noReadiness || o.forceMult != null ? null : askedOf(S, day);
    if (ask && ask.minutes) o = Object.assign({}, o, { short: true, minutes: ask.minutes });
    // [custom plans] A custom plan's day ('c:<plan>:<day>') is built by src/customplan.js.
    if (GH.customPlan && GH.customPlan.owns(tplIdx)) return GH.customPlan.buildSession(S, day, tplIdx, o);
    // [kinds] A session of another kind ('k:<kind>:<n>') is built by src/kinds.js.
    if (GH.kinds && GH.kinds.owns(tplIdx)) return kindSession(S, day, tplIdx, o);
    const O = GH.optimizer;
    const ws = weekStart(day);
    const cal = o.cal || calendar(S, day);
    const week = (cal.weeks && cal.weeks[ws]) || { phase: { mult: 1, onramp: false, deload: false } };
    const phase = o.forceMult != null ? Object.assign({}, week.phase, { mult: o.forceMult }) : week.phase;
    const stamp = stateStamp(S);
    opStamp(S, stamp);
    const slot = JSON.stringify([day, tplIdx, o.short ? o.minutes || true : false, !!o.noReadiness, !!o.noTrim, o.forceMult == null ? null : o.forceMult, phase]);
    const key = slot.slice(0, -1) + ',' + JSON.stringify(dayStamp(S, day)) + ']' + stamp;
    const memo = sessionMemo.get(S);
    if (memo && memo.has(key)) return JSON.parse(memo.get(key));
    // A session to show from today on (not one a week's sets are counted from) the last launch
    // kept, for the state and the day as they are now (src/optimizer.js, keptOf).
    const K = O && O.kept && !o.noReadiness && day >= dayOf(Date.now(), S.profile.prefs && S.profile.prefs.rollHour != null ? S.profile.prefs.rollHour : 4) ? O.kept : null;
    const kept = K ? K.get(S, 'sessions', key) : undefined;
    if (kept && Array.isArray(kept.items)) {
      const json = JSON.stringify(kept);
      const m = memo || new Map();
      if (!memo) sessionMemo.set(S, m);
      m.set(key, json);
      return JSON.parse(json);
    }
    const dp = O ? O.dayPlan(S, ws, tplIdx, { phase, stamp }) : plainDayPlan(S, ws, tplIdx, phase.mult);
    const { session, ready } = realize(S, day, dp, { short: o.short, noReadiness: o.noReadiness, phase, finisher: O ? !!dp.finisher : programFor(S.profile).finisherPerWeek >= 7 });
    // [kinds] (A strength day's own minutes, when a block of another kind follows its sets.)
    const minutes = budgetAt(S, day);
    const budget = o.short ? Math.min(o.minutes || 13, minutes) : minutes;
    session.budget = budget;
    // Simpler sessions (complexity 1 or 2) have fewer exercises; the fit keeps to that too.
    const maxItems = S.complexity > 0 ? (S.complexity === 1 ? 5 : 4) : 0;
    if (!o.noTrim && O) O.fit(S, session, { dp, ready, phase, budget, short: !!o.short, maxItems });
    else {
      if (!o.noTrim) fitToBudget(S, session, budget);
      if (maxItems) limitExercises(session, maxItems);
    }
    orderItems(S, session);
    if (!session.items.length && !session.flare) lightInstead(S, session, day);
    // [kinds] The block of another kind a strength day ends with (or, for balance, starts with).
    if (kindsOn(S, day) && !o.short && !session.flare && !session.light) GH.kinds.addOn(S, session, day);
    session.estimateMin = Math.round(estimate(S, session));
    session.groups = groupsOf(session);
    // (1.17: named for what's in it. A day shared between arms, back and abs said all three when its
    // minutes held only two.)
    if (from17(S, day) && !session.light && !session.flare) {
      const does = new Set(session.items.concat(session.extras || []).flatMap((it) => [it.group === 'power' ? 'legs' : it.group].concat(it.also || [])).map((g) => UNIT_OF[g]).filter(Boolean));
      const named = session.units.filter((u) => does.has(u)).concat([...does].filter((u) => !session.units.includes(u)));
      if (named.length) session.title = templateTitle(named);
    }
    assignUids(session);
    const m = memo || new Map();
    if (!memo) sessionMemo.set(S, m);
    if (m.size > 24) m.delete(m.keys().next().value);
    const json = JSON.stringify(session);
    m.set(key, json);
    // Building can start a ladder's progress (an exercise used for the first time): the same
    // session is kept for the state as it is now too.
    const after = stateStamp(S);
    const keyAfter = key.slice(0, key.length - stamp.length) + after;
    if (after !== stamp) m.set(keyAfter, json);
    if (K) K.put(S, 'sessions', after !== stamp ? [key, keyAfter] : [key], JSON.parse(json), slot, day);
    return session;
  }
  const sessionMemo = new WeakMap();
  // [kinds] A kind's session, kept like the others for the state, day and options it was built for.
  function kindSession(S, day, tplIdx, o) {
    const key = `k|${day}|${tplIdx}|${o.short ? o.minutes || 1 : 0}|${stampOf(S)}`;
    let m = sessionMemo.get(S);
    if (m && m.has(key)) return JSON.parse(m.get(key));
    const s = GH.kinds.buildSession(S, day, tplIdx, { short: o.short, minutes: o.minutes, cal: o.cal || calendar(S, day) });
    if (!m) sessionMemo.set(S, (m = new Map()));
    if (m.size > 24) m.delete(m.keys().next().value);
    const json = JSON.stringify(s);
    m.set(key, json);
    const after = `k|${day}|${tplIdx}|${o.short ? o.minutes || 1 : 0}|${stateStamp(S)}`;
    if (after !== key) m.set(after, json);
    return s;
  }
  // A day's session from its plan, before it's fitted to the time: the exercises for each group's
  // sets, readiness, merges, the comeback, catch-up sets and tests, the warm-up (and a cool-down when
  // mobility is a goal), supersets, and the age and health rules. o: { short, noReadiness, phase,
  // finisher (add one, as 1.5 did on its days) }. Returns { session, ready }.
  function realize(S, day, dp, o) {
    const p = S.profile;
    const prog = programFor(p);
    const phase = o.phase || { mult: 1, onramp: false, deload: false };
    const ready = o.noReadiness ? { minus: 0, legsMinus: 0, reasons: [] } : readiness(S, day);
    const slots = slotsOfDay(S, day, dp);
    // Readiness: one less set per exercise (never below 1); leg trim after another hard session. No
    // exercise has more than 6 sets (a stand-in can take two slots' sets).
    for (const s of slots) {
      s.sets = Math.min(setMax(S, day), s.sets);
      if (ready.minus) s.sets = Math.max(1, s.sets - 1);
      if (ready.legsMinus && s.group === 'legs') s.sets = Math.max(1, s.sets - 1);
    }
    const items = mergeSame(slots.map((s) => itemFor(S, s, day)).filter(Boolean), setMax(S, day), personal(S, day));
    // Back after a break: strength and size come back quickly when training restarts (Ogasawara
    // et al. 2013), but the first session back is a little lighter so it doesn't flatten you.
    const now17 = from17(S, day);
    const lastDone = workoutLogs(S).filter((l) => isDone(l) && l.day < day).reduce((a, l) => Math.max(a, l.day), -Infinity);
    const gap = isFinite(lastDone) ? day - lastDone : 0;
    const comeback = now17 ? comebackOf(S, day) : gap > 10 ? { days: gap, mult: gap > 28 ? 0.8 : 0.9 } : null;
    if (comeback && now17) easeBack(S, items, comeback, day);
    else if (comeback) {
      for (const it of items) {
        if (!it.load || it.load.kg == null || !isGymFam(it.fam) || it.load.guess) continue;
        const kg = snapLoad(S, it.load.key, it.load.kg * comeback.mult, 0, day);
        if (kg != null && kg < it.load.kg) it.load = Object.assign({}, it.load, { kg, value: Math.round(toUnit(kg, unitsOf(S)) * 10) / 10, label: fmtLoad(S, kg, it.load.key, M().MOVES[it.moveId]) });
      }
    }
    // Catch-up: one extra lead-side set on arm (and leg) days (the days the plan made for them, not
    // a day another group joins for its weekly minimum; not a day too short for one, dp.noExtras).
    const armDay = (dp.planUnits || dp.units).includes('arms');
    const legDay = (dp.planUnits || dp.units).includes('legs');
    const extras = [];
    // (1.15: beside the day's own curls, on two days a week at most. About a fifth more work for the
    // weaker side is the one size of step with any trial behind it, Scarpelli et al. 2022; nothing
    // tests evening out two arms, so it stays small.)
    const armExtra = !personal(S, day) || (((dp.occ || {}).arms || 0) < 2 && items.some((it) => it.group === 'biceps'));
    if (armDay && S.catchup.arm.active && !dp.noExtras && armExtra) { const x = extraItem(S, 'curl', 'arm', day); if (x) extras.push(x); }
    if (legDay && S.catchup.leg.active && !dp.noExtras) { const x = extraItem(S, 'squat', 'leg', day); if (x) extras.push(x); }
    // Tests (every 14 days, at the start of the first matching day; not in a session built to copy
    // into a plan of your own, o.forceMult, which would keep the set a one-off test stood in for).
    const tests = [];
    for (const [kind, on] of o.forceMult != null ? [] : [['arm', armDay], ['leg', legDay]]) {
      const t = on && testDue(S, day, kind) ? testItem(S, kind, day) : null;
      if (t) tests.push(t);
    }
    // A test is a max-effort set for each side, so it stands in for one set of that ladder.
    for (const t of tests) { const it = items.find((x) => x.fam === t.fam); if (it && it.sets > 1) it.sets--; }
    // A finisher here only for a conditioning goal (it's part of the point) or when a plan tweak asks
    // for one; otherwise the fit adds one when there's time for it (GH.optimizer.fit).
    const finisher = o.finisher && !ready.noFinisher && !phase.deload && S.complexity < 2 ? finisherFor(S, day, dp.idx) : null;
    // A cool-down after every session when mobility is a goal or a plan tweak asks for one.
    const tw = tweaksOf(S).mobility;
    const cool = !o.short && tw !== 'off' && (prog.mobilityPlus || tw === 'on');
    const session = {
      day, tpl: dp.idx, units: dp.units, title: templateTitle(dp.units), short: !!o.short,
      phase, readiness: ready, warmup: warmupItems(S, day, o.short ? 1 : prog.warmupMin, items),
      tests, items, extras, finisher, notes: [], mobility: cool ? cooldownItems(S, day, items, o.short) : [],
      place: placeOf(S, day), comeback,
    };
    if (now17 && comeback && comeback.did) session.notes.push({ kind: 'comeback', text: comebackWords(comeback) });
    if (now17) heavySets(S, session, day);
    if (now17 && inCircuit(S, session, day)) circuit(S, session);
    pairSupersets(S, session);
    // Age and health (src/access.js): warm-up, balance and floor practice, power, rest, cool-down,
    // and a flare day's gentle range-of-motion session.
    if (GH.access) GH.access.adjustSession(S, session, day, { tplIdx: dp.idx, days: dp.tplLen || 3, legIdx: dp.legIdx, legOcc: (dp.occ || {}).legs });
    return { session, ready };
  }
  // 1.17: back after a break, home moves come back gently too, not only the gym's weights. More than 10
  // days off: one session at about 90%. More than 4 weeks: three, at 80, 87 and 94%. { days (off),
  // mult, n (the sessions since) } or null. Nothing done in one moves a ladder (it.capped), so the
  // weights and reps from before the break are there to come back to.
  const BACK_AT = [0.8, 0.87, 0.94];
  function comebackOf(S, day) {
    const done = [...new Set(workoutLogs(S).filter((l) => isDone(l) && l.day < day && !l.kind).map((l) => l.day))].sort((a, b) => b - a);
    for (let n = 0, to = day; n < 3 && n < done.length; to = done[n++]) {
      const off = to - done[n];
      if (off > 28) return { days: off, mult: BACK_AT[n], n };
      if (off > 10) return n === 0 ? { days: off, mult: 0.9, n } : null;
    }
    return null;
  }
  function easeBack(S, items, back, day) {
    for (const it of items) {
      if (it.skill) continue;
      const m = M().MOVES[it.moveId];
      const L = it.load;
      if (L && L.kg != null && (isGymFam(it.fam) || atRack(S, day)) && !L.guess) {
        const kg = snapLoad(S, L.key, L.kg * back.mult, 0, day);
        if (!(kg != null && kg < L.kg - 1e-6)) continue;
        it.load = Object.assign({}, L, { kg, value: Math.round(toUnit(kg, unitsOf(S)) * 10) / 10, label: fmtLoad(S, kg, L.key, m) });
        back.did = back.did === 'reps' ? 'both' : back.did || 'weight';
      } else {
        const lo = it.timed ? 10 : Math.min(it.target, Math.max(3, Math.min(rangeFor(S, m, it.fam, day)[0], m.start)));
        const to = Math.max(lo, it.timed ? Math.round((it.target * back.mult) / 5) * 5 : Math.round(it.target * back.mult));
        if (!(to < it.target)) continue;
        it.target = to;
        back.did = back.did === 'weight' ? 'both' : back.did || 'reps';
      }
      it.capped = true;
    }
  }
  function comebackWords(c) {
    const off = c.days >= 21 ? `${Math.round(c.days / 7)} weeks` : `${c.days} days`;
    const what = c.did === 'weight' ? 'lighter weights' : c.did === 'reps' ? 'fewer reps' : 'lighter weights and fewer reps';
    return c.n ? `Still easing back in after ${off} off: ${what} today, a little closer to your usual.` : `Back after ${off} off: ${what} today, so it doesn't flatten you. Your usual ${c.days > 28 ? 'comes back over the next few workouts' : 'is back next time'}.`;
  }

  // 1.17: a strength goal at a gym trains its main lifts as a strength session does: each on its own,
  // not paired, with about 2.5 minutes between sets (longer rests kept more of the weight on the bar
  // and built more strength, Schoenfeld et al. 2016), after two lighter sets that climb to the
  // working weight. heavyLift says which exercises those are: the main lifts in their 4 to 8 rep
  // range, strength in the top two goals, in sessions of 40 minutes or more (shorter ones keep the
  // pairs, where the time goes to sets).
  const HEAVY_REST = 150, HEAVY_MIN = 40;
  const heavyDay = (S, day, short) => !short && from17(S, day) && (S.profile.goals || []).slice(0, 2).includes('strength') && placeOf(S, day) === 'gym' && budgetAt(S, day) >= HEAVY_MIN;
  function heavyLift(S, it, day) {
    const m = M().MOVES[it.moveId];
    return !!m && it.kind === 'move' && !it.skill && !!it.load && it.load.kg != null && strengthLift(S, m, it.fam) && !ownRange(S, m, it.fam, day);
  }
  function heavySets(S, session, day) {
    if (!heavyDay(S, day, session.short)) return;
    for (const it of session.items) {
      if (!heavyLift(S, it, day)) continue;
      it.heavy = true;
      if (autoRest(S)) it.rest = Math.max(it.rest, HEAVY_REST);
      it.ramp = rampFor(S, it, day);
    }
  }
  // The lighter sets before a main lift: about half the working weight for 5, then three quarters for
  // 3, each something the bar or the rack can be set to. Warming up on the lift itself, after the
  // general warm-up, lets more be lifted (Fradkin et al. 2010). None where the working weight is the
  // lightest there is.
  function rampFor(S, it, day) {
    const kg = it.curLoad != null ? it.curLoad : it.load.kg, key = it.load.key, m = M().MOVES[it.moveId];
    const out = [];
    for (const [share, reps] of [[0.5, 5], [0.75, 3]]) {
      const w = snapLoad(S, key, kg * share, 0, day);
      if (w == null || !(w < kg - 1e-6) || out.some((x) => Math.abs(x.kg - w) < 1e-6)) continue;
      out.push({ kg: w, reps, label: fmtLoad(S, w, key, m) });
    }
    return out;
  }
  // Seconds one of those takes: its reps, and a minute to rest and load the bar.
  const rampSecs = (it) => (it.ramp || []).reduce((a, r) => a + r.reps * M().secPerRep(M().MOVES[it.moveId]) + 60, 0);

  // 1.17: strength as a circuit, for someone who looks forward to circuits (src/kinds.js, `dense`):
  // one set of each exercise in turn with 20 s to get to the next, and a longer rest after each
  // round. Circuits of strength exercises built strength in the arms and legs, and fitness with it
  // (Ramos-Campo et al. 2021). Main lifts in their 4 to 8 rep range stay out of it, done first with their own
  // rests. Not with pairs switched off in Settings, nor on a day with fewer than three exercises.
  const CIRCUIT = { rest: 20, round: 75 };
  function inCircuit(S, session, day) {
    return kindsOn(S, day) && GH.kinds.dense(S, day) && S.profile.prefs.supersets !== false && circuitItems(session).length >= 3;
  }
  const circuitItems = (session) => session.items.filter((it) => it.kind === 'move' && !it.skill && !it.heavy);
  function circuit(S, session) {
    const auto = autoRest(S);
    session.circuit = { rest: CIRCUIT.rest, round: auto ? CIRCUIT.round : restFor(S, 'curl') };
    for (const it of circuitItems(session)) { it.circuit = true; it.superset = null; }
  }
  // A finisher for the day, with the age and health limits on it (src/access.js).
  function finisherFor(S, day, tplIdx) {
    const f = finisherItem(S, day);
    if (f && GH.access && GH.access.adjustFinisher) GH.access.adjustFinisher(S, f, day, tplIdx || 0);
    return f;
  }
  // Running order: balance and floor practice first, then the units by priority (your top goals
  // first, abs last), each superset's second exercise straight after its first.
  function orderItems(S, s) {
    const prog = programFor(S.profile);
    const pri = (it) => {
      if (it.skill) return -1;
      const u = UNIT_OF[it.group];
      if (!u) return 5;
      if (it.heavy) return 0; // (the main lifts of a strength session before everything else, while fresh)
      return u === 'abs' ? 9 : Math.min(...UNIT_GROUPS[u].map((g) => prog.tiers[g] || 3));
    };
    const ord = (it) => { const u = UNIT_OF[it.group]; return u ? ORDER_UNITS.indexOf(u) : 3; };
    const base = s.items.map((it, i) => [it, i]).sort((a, b) => pri(a[0]) - pri(b[0]) || ord(a[0]) - ord(b[0]) || a[1] - b[1]).map((x) => x[0]);
    const out = [];
    const seen = new Set();
    for (const it of base) {
      if (seen.has(it)) continue;
      out.push(it); seen.add(it);
      if (it.superset) {
        const partner = base.find((x) => x !== it && x.superset && x.superset[0] === it.superset[0]);
        if (partner && !seen.has(partner)) { out.push(partner); seen.add(partner); }
      }
    }
    // (1.17: a circuit goes from one muscle to another, so each rests while the next works.)
    if (s.circuit) {
      const ring = out.filter((it) => it.circuit), first = out.findIndex((it) => it.circuit), turn = [];
      while (ring.length) { const last = turn[turn.length - 1]; const k = last ? ring.findIndex((it) => !conflicts(last, it)) : 0; turn.push(ring.splice(Math.max(0, k), 1)[0]); }
      const others = out.filter((it) => !it.circuit);
      out.splice(0, out.length, ...others.slice(0, first), ...turn, ...others.slice(first));
    }
    s.items = out;
    numberPairs(s.items);
    // (1.17: a second main lift for muscles the first has warmed up needs one lighter set, not two.)
    const warm = new Set();
    for (const it of s.items) {
      if (!it.ramp) continue;
      const k = it.group === 'chest' || it.group === 'shoulders' ? 'push' : it.group;
      if (warm.has(k) && it.ramp.length > 1) it.ramp = it.ramp.slice(-1);
      warm.add(k);
    }
  }
  const ORDER_UNITS = ['chest', 'legs', 'back', 'arms', 'shoulders', 'abs'];
  // Two slots can end up with the same exercise: a stand-in ladder shared by two units (a supported
  // hip hinge for the legs and the lower back), or a sore joint's swap into another ladder. For the
  // same group they become one exercise with both slots' sets (up to 5). For another group, its
  // sets go to that group's other exercise when it has one, so each group keeps the sets the week
  // gave it; otherwise the exercise counts for both (`also`), with the larger of the two set counts.
  function mergeSame(items, max, own) {
    const SET_MAX = max || 6, MERGE_MAX = Math.min(5, SET_MAX);
    const out = [], dups = [];
    for (const it of items) {
      const same = out.find((x) => x.moveId === it.moveId || x.fam === it.fam);
      if (same) dups.push([it, same]); else out.push(it);
    }
    for (const [it, same] of dups) {
      if (it.group === same.group) { same.sets = Math.max(same.sets, Math.min(MERGE_MAX, same.sets + it.sets)); continue; }
      const mate = out.find((x) => x !== same && x.group === it.group && x.sets < SET_MAX);
      if (mate) { mate.sets = Math.min(SET_MAX, mate.sets + it.sets); continue; }
      same.sets = Math.max(same.sets, Math.min(SET_MAX, it.sets));
      // (1.15: the exercise counts as its own muscle group's, where the other came to it in place of
      // a move it couldn't do: a seated march stands in for a hinge, but it's a leg exercise.)
      if (own && it.group !== same.group && M().MOVES[it.moveId].group === it.group && same.swappedFrom) {
        same.also = (same.also || []).filter((g) => g !== it.group).concat(same.group);
        same.group = it.group;
        continue;
      }
      if (!(same.also || []).includes(it.group)) same.also = (same.also || []).concat(it.group);
    }
    return out;
  }
  // Nothing in the day's plan can be done today (every move ruled out): it's a light day instead, a
  // walk and the mobility flow, not an empty workout. Finished anyway, it doesn't count as one.
  function lightInstead(S, s, day) {
    Object.assign(s, { light: true, title: 'Light day', warmup: [], tests: [], extras: [], finisher: null, keepMobility: true });
    const eq = eqFor(S, day);
    s.mobility = mobilityFlow(S, day).filter((it) => M().allowed(M().MOVES[it.moveId], eq));
    s.notes = (s.notes || []).concat({ kind: 'light', text: 'Nothing in today\'s plan suits you right now, so it\'s a light day: a walk and easy mobility.' });
  }
  // Stable ids so a saved workout can point its steps back at the session's items after a reload.
  function assignUids(s) {
    s.items.forEach((it, i) => { it.uid = 'i' + i; });
    (s.extras || []).forEach((it, i) => { it.uid = 'x' + i; });
    (s.warmup || []).forEach((it, i) => { it.uid = 'w' + i; });
    (s.tests || []).forEach((it, i) => { it.uid = 't' + i; });
    (s.mobility || []).forEach((it, i) => { it.uid = 'm' + i; });
    if (s.finisher) s.finisher.uid = 'f';
  }
  function relink(S) {
    const A = S && S.active;
    if (!A || !A.session || !Array.isArray(A.steps)) return;
    const s = A.session;
    const pool = [].concat(s.items || [], s.extras || [], s.warmup || [], s.tests || [], s.mobility || [], s.finisher ? [s.finisher] : []);
    const byUid = new Map(pool.filter((it) => it && it.uid).map((it) => [it.uid, it]));
    for (const st of A.steps) if (st.item && st.item.uid && byUid.has(st.item.uid)) st.item = byUid.get(st.item.uid);
  }

  /* ---------------------------------------------------------------- loads */
  // Weight steps and the lightest setting for loaded gym moves: [lb, kg].
  const LOAD_STEP = { bb: [5, 2.5], smith: [5, 2.5], ez: [5, 2.5], cable: [5, 2.5], machine: [10, 5] };
  const MIN_LOAD = { bb: [45, 20], smith: [20, 10], ez: [20, 10], cable: [5, 2.5], machine: [10, 5] };
  // Novice starting loads as a share of body weight when a move doesn't say (per dumbbell for db).
  const RATIO = { bb: 0.4, smith: 0.35, ez: 0.2, db: 0.1, cable: 0.25, machine: 0.4 };
  const unitsOf = (S) => (S.profile.units === 'kg' ? 'kg' : 'lb');
  const toUnit = (kg, u) => (u === 'kg' ? kg : kg * LB_PER_KG);
  const fromUnit = (v, u) => (u === 'kg' ? v : v / LB_PER_KG);
  const GYM_LOADS = ['bb', 'smith', 'ez', 'cable', 'machine', 'db'];
  // Snaps a load (kg) to something the equipment can be set to, in the person's units; dir +1/-1
  // steps to the next heavier/lighter setting.
  function snapLoad(S, key, kg, dir, day) {
    const u = unitsOf(S);
    const v = toUnit(kg || 0, u);
    if (key === 'db') {
      const rack = (eqFor(S, day).db || []).slice().sort((a, b) => a - b);
      if (!rack.length) return null;
      let i = rack.findIndex((w) => w >= v - 0.01);
      if (i < 0) i = rack.length - 1;
      if (dir > 0) { const j = rack.findIndex((w) => w > v + 0.01); i = j < 0 ? rack.length - 1 : j; }
      if (dir < 0) { let j = -1; rack.forEach((w, k) => { if (w < v - 0.01) j = k; }); i = j < 0 ? 0 : j; }
      return fromUnit(rack[i], u);
    }
    const [sLb, sKg] = LOAD_STEP[key] || [5, 2.5];
    const [mLb, mKg] = MIN_LOAD[key] || [0, 0];
    const step = u === 'kg' ? sKg : sLb;
    let w = Math.round(v / step) * step + (dir > 0 ? step : dir < 0 ? -step : 0);
    w = Math.max(u === 'kg' ? mKg : mLb, w);
    return fromUnit(w, u);
  }
  // A first guess for someone new to a gym move: body weight × the move's ratio, scaled for
  // experience. It's only pre-filled; the player asks for a weight they could lift about 12 times.
  function suggestLoad(S, m, key, day) {
    const p = S.profile;
    const bw = p.weightKg || 70;
    const lvl = programFor(p).level;
    let kg = bw * (m.ratio || RATIO[key] || 0.25) * [0.8, 1, 1.2][lvl];
    // (1.17: a woman starts lighter than a man of her weight: the gap is widest above the waist, as in
    // the table at the top, a little narrower here since these first guesses are careful already.)
    if (from17(S, day) && p.sex === 'female') kg *= m.group === 'legs' ? 0.85 : 0.7;
    // (Someone who has never trained meets a barbell with nothing on it.)
    if (key === 'bb' && p.experience === 'never') kg = 0;
    if (p.age >= 60 || p.gentle) kg *= 0.8;
    return snapLoad(S, key, kg, 0, day);
  }
  // (eq: the kit, for someone with one dumbbell where others have two.)
  function fmtLoad(S, kg, key, m, eq) {
    if (kg == null) return '';
    const u = unitsOf(S);
    const v = Math.round(toUnit(kg, u) * 10) / 10;
    const n = fmtNum(Math.abs(v - Math.round(v)) < 0.05 ? Math.round(v) : v);
    if (key === 'db') return `${n} ${u} ${M().dbWord(m, eq)}`;
    if (key === 'kb') return `${n} ${u} kettlebell`;
    return `${n} ${u}`;
  }
  // 1.17: the weight to start one of the home ladders' moves on at a gym, from its rack: about half
  // the move's one-rep max (15 to 20 reps) by the same table that judges the home weights, or the
  // gym's own first guess where the table has none. (Until then it was the lightest in the rack, a
  // 5 lb dumbbell for an 86 kg man: the ladder's place in the list of weights at home.)
  function rackStart(S, m, day) {
    const list = (eqFor(S, day).db || []).slice().sort((a, b) => a - b).map((v) => fromUnit(v, unitsOf(S)));
    if (!list.length) return null;
    if (!strain(S, m, 'db', list[0])) return suggestLoad(S, m, 'db', day);
    const ok = list.filter((kg) => !tooHeavy(S, m, 'db', kg));
    return ok.find((kg) => strain(S, m, 'db', kg) / shown(S, m) >= 0.5) || ok.pop() || list[0];
  }

  function loadInfo(S, m, day, fam) {
    // (A day that starts at midnight is hour 0, not no answer.)
    const d = day != null ? day : S.active ? S.active.day : dayOf(Date.now(), S.profile.prefs && S.profile.prefs.rollHour != null ? S.profile.prefs.rollHour : 4);
    const eq = eqFor(S, d);
    const key = keyOf(S, m, eq, d);
    if (!key) return null;
    const unit = S.profile.units || 'lb';
    const f = fam || m.family;
    // 1.17: at a gym the home ladders' moves keep a weight of their own too, off the rack.
    if (!isGymFam(f) && key === 'db' && !m.gym && atRack(S, d)) {
      const st = S.prog[f];
      const saved = st && st.loads ? st.loads[m.id] : null;
      const kg = saved != null ? saved : rackStart(S, m, d);
      if (kg == null) return null;
      return { key, kg, value: Math.round(toUnit(kg, unit) * 10) / 10, unit, guess: saved == null, label: `${saved == null ? 'about ' : ''}${fmtLoad(S, kg, key, m)}` };
    }
    // Gym families track the weight per exercise, in kg.
    if (isGymFam(f) && GYM_LOADS.includes(key)) {
      const st = S.prog[f];
      const saved = st && st.loads ? st.loads[m.id] : null;
      const kg = saved != null ? saved : suggestLoad(S, m, key, d);
      if (kg == null) return null;
      return { key, kg, value: Math.round(toUnit(kg, unit) * 10) / 10, unit, guess: saved == null, label: `${saved == null ? 'about ' : ''}${fmtLoad(S, kg, key, m)}` };
    }
    if (key === 'db' || key === 'kb') {
      const list = (eq[key] || []).slice().sort((a, b) => a - b);
      // (1.15's second-exercise ladders keep a weight of their own, even on a rung they share.)
      const st = S.prog[M().LADDERS[f] && M().LADDERS[f].since ? f : m.family];
      const w = st ? Math.min(st.w || 0, list.length - 1) : 0;
      // (Never one that's too heavy for this move, whatever the ladder's other moves are done with.)
      const value = heaviestFit(S, m, key, list.slice(0, Math.max(0, w) + 1));
      return { key, value, kg: fromUnit(value, unit), unit, label: `${fmtNum(value)} ${unit} ${key === 'db' ? M().dbWord(m, eq) : 'kettlebell'}` };
    }
    if (key === 'ball') return { key, value: eq.ballLb, unit, label: eq.ballLb ? `${fmtNum(eq.ballLb)} ${unit} ball` : 'Ball' };
    if (key === 'band') return { key, label: 'Band' };
    return null;
  }
  // Whether a day's weights come off a gym's rack, for 1.17's sessions.
  const atRack = (S, day) => from17(S, day) && placeOf(S, day) === 'gym';
  // Weight choices for the player's picker around the current load (kg values, labelled).
  function loadChoices(S, item, day) {
    const L = item && item.load;
    if (!L || L.kg == null) return [];
    const m = M().MOVES[item.moveId];
    const cur = item.curLoad != null ? item.curLoad : L.kg;
    // At home they're the weights they own of that kind, lightest first.
    if (!m.gym && placeOf(S, day) === 'home' && (L.key === 'db' || L.key === 'kb')) {
      const own = [...new Set(eqFor(S, day)[L.key] || [])].map((v) => fromUnit(v, unitsOf(S)));
      if (!own.some((kg) => Math.abs(kg - cur) < 1e-6)) own.push(cur);
      return own.sort((a, b) => a - b).map((kg) => ({ kg, label: fmtLoad(S, kg, L.key, m, eqFor(S, day)) }));
    }
    const out = [cur];
    let lo = cur, hi = cur;
    for (let i = 0; i < 6; i++) {
      const dn = snapLoad(S, L.key, lo, -1, day), up = snapLoad(S, L.key, hi, +1, day);
      if (dn != null && dn < lo - 1e-6) { out.unshift(dn); lo = dn; }
      if (up != null && up > hi + 1e-6) { out.push(up); hi = up; }
    }
    return out.map((kg) => ({ kg, label: fmtLoad(S, kg, L.key, m) }));
  }
  const fmtNum = (x) => (x == null ? '' : Number.isInteger(x) ? String(x) : x.toFixed(1));

  // Auto rest: 90 s after big multi-joint moves, 60 s after small ones (and inside supersets, see
  // pairSupersets). Resting over a minute gives a small extra benefit for muscle size, with nothing
  // clear past about 90 s (Singer et al. 2024).
  // A rest a plan tweak asks for comes first, then the one picked in Settings. When both are auto,
  // the optimizer lengthens rests in sessions with time to spare, once the sets are in: 90 s for
  // what's done on its own at 60, about 2.5 minutes for the main lifts with a strength goal, and
  // takes the extra rest from 50 off first when a session is short of time (src/optimizer.js fit).
  const COMPOUND = ['push', 'chestDb', 'press', 'squat', 'hinge', 'row', 'pull'];
  function restFor(S, fam) {
    const tw = tweaksOf(S).rest;
    if (tw !== 'auto') return tw;
    const pr = S.profile.prefs.rest;
    if (pr === 60 || pr === 90) return pr;
    return COMPOUND.includes(fam) ? 90 : 60;
  }
  const autoRest = (S) => tweaksOf(S).rest === 'auto' && S.profile.prefs.rest !== 60 && S.profile.prefs.rest !== 90;

  // The move for a slot today: the ladder's current rung, swapped away from painful joints.
  function pickMove(S, fam, day) {
    const list = rungs(S, fam, day);
    if (!list.length) return null;
    const st = S.prog[fam];
    let id = st && list.includes(st.rung) ? st.rung : null;
    if (!id && st) {
      // The saved rung is not available today (equipment, simple mode, exclusion): nearest lower rung.
      const all = M().LADDERS[fam].rungs;
      const at = all.indexOf(st.rung);
      id = list.filter((x) => all.indexOf(x) <= at).pop() || list[0];
    }
    id = id || list[0];
    // 1.15: a rung that isn't the right exercise for this person (weak: a weight too light to count)
    // gives way to the one that is. The ladder moves onto it the first time it's done (reseat).
    if (personal(S, day) && weak(S, id, day)) id = bestRung(S, fam, list, day, id) || id;
    const avoid = filtersFor(S, day).avoidJoints;
    const loads = (x) => (M().MOVES[x].joints || []).some((j) => avoid.includes(j));
    if (!avoid.length || !loads(id)) return { id, swappedFrom: null };
    // Same ladder first (nearest easier, then harder), then another ladder of the same group.
    const all = M().LADDERS[fam].rungs;
    const at = all.indexOf(id);
    const safe = list.filter((x) => !loads(x)).sort((a, b) => Math.abs(all.indexOf(a) - at) - Math.abs(all.indexOf(b) - at) || all.indexOf(a) - all.indexOf(b));
    if (safe.length) return { id: safe[0], swappedFrom: id };
    const group = M().LADDERS[fam].group;
    const home = placeOf(S, day) === 'home';
    for (const [f2, lad] of Object.entries(M().LADDERS)) {
      if (f2 === fam || lad.group !== group || (home && lad.gym)) continue;
      const alt = rungs(S, f2, day).filter((x) => !loads(x));
      if (alt.length) return { id: alt[0], swappedFrom: id, family: f2 };
    }
    // Every ladder for the group loads the sore joint: the group's stand-in ladder (src/access.js:
    // seated, self-resisted and supported versions), when one of its moves spares it.
    const A = GH.access;
    const sub = A && A.STAND_IN && A.STAND_IN[fam];
    if (sub && M().LADDERS[sub] && sub !== fam) {
      const list2 = rungs(S, sub, day, { noRules: true }).filter((x) => A.moveOk(S.profile, x, day) && !loads(x));
      const st2 = S.prog[sub];
      const id2 = st2 && list2.includes(st2.rung) ? st2.rung : (A.startRung(S, sub, list2) || list2[0]);
      if (id2) return { id: id2, swappedFrom: id, family: sub };
    }
    return { id: null, swappedFrom: id, dropped: true };
  }

  // The move a plan tweak picked for a ladder (planTweaks.swaps), when it can be done today: one of
  // the ladder's own rungs, or a move of another ladder for the same muscles (which it then
  // progresses on). Never one that loads a joint on a break.
  function pinnedFor(S, fam, day) {
    const id = tweaksOf(S).swaps[fam];
    const m = id && M().MOVES[id];
    if (!m) return null;
    const lad = (f) => M().LADDERS[f] && M().LADDERS[f].rungs.includes(id);
    const f2 = lad(fam) ? fam : lad(m.family) ? m.family : null;
    if (!f2 || !rungs(S, f2, day).includes(id)) return null;
    const avoid = filtersFor(S, day).avoidJoints;
    if ((m.joints || []).some((j) => avoid.includes(j))) return null;
    return { id, family: f2 };
  }
  const isPinned = (S, id) => Object.values(tweaksOf(S).swaps).includes(id);

  function itemFor(S, slot, day) {
    const pin = pinnedFor(S, slot.fam, day);
    ensureProg(S, pin ? pin.family : slot.fam, day);
    const pick = pin ? { id: pin.id, swappedFrom: null, family: pin.family } : pickMove(S, slot.fam, day);
    if (!pick || !pick.id) return null;
    const fam = pick.family || slot.fam;
    const now = personal(S, day);
    // (1.15: one arm at a time where that's the better version, the ladder's reps with it.)
    const m = (now && !pin && oneArm(S, M().MOVES[pick.id], day)) || M().MOVES[pick.id];
    const st = S.prog[fam] || { reps: m.start };
    let target = st.rung === pick.id ? st.reps : m.start;
    const [lo, hi] = rangeFor(S, m, fam, day);
    target = clampInt(target, lo, hi);
    const it = {
      kind: 'move', fam, moveId: m.id, name: now ? M().nameOf(m, eqFor(S, day), keyOf(S, m, eqFor(S, day), day)) : m.name, group: slot.group, sets: slot.sets, target,
      timed: !!m.timed, uni: !!m.uni, rest: restFor(S, fam), load: loadInfo(S, m, day, fam),
      swappedFrom: pick.swappedFrom, superset: null,
    };
    if (pin) it.pinned = true;
    // 1.15: one arm at a time, each arm rests through the other's turn, so 30 s between sets is still
    // over a minute for each (auto rest only). Light sets taken near the end grew the triceps as much
    // on 30 s of rest as on 150 (Fink et al. 2017), and 30-60 s suits light single-joint sets (D5 of
    // the 1.15 research); the time goes to more sets for the arms.
    if (now && m.uni && (slot.group === 'biceps' || slot.group === 'triceps') && autoRest(S)) it.rest = 30;
    return it;
  }

  function extraItem(S, fam, kind, day) {
    const list = rungs(S, fam, day);
    if (!list.length) return null;
    const cur = S.prog[fam] && list.includes(S.prog[fam].rung) ? S.prog[fam].rung : list[0];
    const all = M().LADDERS[fam].rungs;
    // The same move done with one arm when there is a single-arm version, else the nearest
    // single-side rung.
    const uni = list.filter((x) => M().MOVES[x].uni);
    let id = cur;
    const oneArm = M().ONE_ARM[cur];
    if (!M().MOVES[cur].uni && oneArm && M().allowed(M().MOVES[oneArm], eqFor(S, day)) && (!GH.access || GH.access.moveOk(S.profile, oneArm, day)) && !notFor(S, oneArm, day)) id = oneArm;
    else if (!M().MOVES[cur].uni && uni.length) id = uni.sort((a, b) => Math.abs(all.indexOf(a) - all.indexOf(cur)) - Math.abs(all.indexOf(b) - all.indexOf(cur)))[0];
    const avoid = filtersFor(S, day).avoidJoints;
    // (For the weaker side only, and only with a move that works one side at a time.)
    const side = weakSide(S, kind);
    if (!side || !M().MOVES[id].uni || (M().MOVES[id].joints || []).some((j) => avoid.includes(j))) return null;
    const m = M().MOVES[id];
    const st = S.prog[fam] || {};
    const target = clampInt(M().MOVES[cur].timed === m.timed ? (st.reps || m.start) : m.start, m.range[0], m.range[1]);
    return {
      kind: 'extra', fam, moveId: id, name: m.name, group: m.group, sets: 1, target, timed: !!m.timed, uni: true,
      leadOnly: side, rest: restFor(S, fam), load: loadInfo(S, m, day), superset: null, extraKind: kind,
    };
  }

  // The left vs right test's move: from the rungs this person can do today (kit at today's place,
  // their health rules, careful joints), never one that loads a joint on a break. The arm test needs
  // a loaded curl. null: no fair test today.
  function testItem(S, kind, day) {
    const fam = kind === 'arm' ? 'curl' : 'squat';
    const avoid = filtersFor(S, day).avoidJoints;
    const list = rungs(S, fam, day).filter((id) => !M().MOVES[id].timed && !(M().MOVES[id].joints || []).some((j) => avoid.includes(j)));
    const id = kind === 'arm' ? (list.includes('curl_std') ? 'curl_std' : list.find((x) => M().MOVES[x].load)) : (list.includes('sq_split') ? 'sq_split' : list[0]);
    if (!id) return null;
    const m = M().MOVES[id];
    return { kind: 'test', test: kind, fam, moveId: id, name: kind === 'arm' ? 'Left vs right curl test' : 'Left vs right leg test', load: loadInfo(S, m, day), side: leadSide(S, kind) };
  }

  function finisherItem(S, day) {
    // At the gym, the finisher is rowing, cycling or an incline walk when those are there.
    const fam = placeOf(S, day) === 'gym' && rungs(S, famFor(S, 'cardioG', day), day).length ? famFor(S, 'cardioG', day) : famFor(S, 'finisher', day);
    // Nothing that loads a joint on a break: the nearest easier interval, else none today.
    const avoid = filtersFor(S, day).avoidJoints;
    const all = rungs(S, fam, day);
    const list = all.filter((x) => !(M().MOVES[x].joints || []).some((j) => avoid.includes(j)));
    if (!list.length) return null;
    const st = S.prog[fam] || {};
    const at = all.indexOf(st.rung);
    const id = list.includes(st.rung) ? st.rung : list.filter((x) => all.indexOf(x) <= at).pop() || list[0];
    const m = M().MOVES[id];
    const lvl = list.indexOf(id);
    const formats = [[20, 40, 4], [30, 30, 4], [30, 30, 5], [40, 20, 4], [40, 20, 5]];
    const [work, rest, rounds] = formats[Math.min(formats.length - 1, Math.max(0, (st.fmt || 0)))];
    return { kind: 'finisher', fam, moveId: id, name: m.name, group: 'conditioning', work, rest, rounds, load: loadInfo(S, m, day, fam), uni: !!m.uni, level: lvl };
  }

  // How much each muscle works in a list of items (a primary mover counts fully, a helper half).
  function musclesOf(items) {
    const w = {};
    for (const it of items || []) {
      const m = it && M().MOVES[it.moveId];
      if (!m) continue;
      const sets = it.sets || 1;
      (m.muscles || []).forEach((mu, i) => { w[mu] = (w[mu] || 0) + sets * (i < (m.prime || 1) ? 1 : 0.5); });
    }
    return w;
  }
  // Up to n of the candidate moves that best suit the weighted muscles (by their mobFor), each pick
  // halving the pull of the muscles it covers so the rest spread out; ties keep the list order.
  function pickFor(ids, w, n, bonus) {
    const left = Object.assign({}, w);
    const out = [];
    const pool = ids.slice();
    while (out.length < n && pool.length) {
      const score = (id) => (M().MOVES[id].mobFor || []).reduce((a, mu) => a + (left[mu] || 0), 0) + ((bonus && bonus[id]) || 0);
      let best = 0;
      for (let i = 1; i < pool.length; i++) if (score(pool[i]) > score(pool[best])) best = i;
      const [id] = pool.splice(best, 1);
      out.push(id);
      for (const mu of M().MOVES[id].mobFor || []) if (left[mu]) left[mu] /= 2;
    }
    return out;
  }
  const UPPER = ['biceps', 'triceps', 'chest', 'back', 'shoulders'];
  // Warm-ups for the day's muscles: the kettlebell halo leads on upper-body days (and only then).
  function warmupItems(S, day, minutes, items) {
    const eq = eqFor(S, day);
    const avoid = filtersFor(S, day).avoidJoints;
    const upper = !items || !items.length || items.some((it) => UPPER.includes(it.group));
    const skip = tweaksOf(S).avoid;
    const ids = (M().WARMUP.all || M().WARMUP.kb).filter((id) => {
      const m = M().MOVES[id];
      return m && M().allowed(m, eq) && !(m.joints || []).some((j) => avoid.includes(j)) && (id !== 'wu_halo' || upper) && !skip.includes(id) && !notFor(S, id, day);
    });
    const w = musclesOf(items);
    // (No exercises to go by: the usual whole-body three.)
    const moves = Object.keys(w).length ? pickFor(ids, w, 3, { wu_halo: 1000 })
      : [ids.includes('wu_halo') ? 'wu_halo' : 'wu_circles', 'wu_angels', 'wu_squat'].filter((id) => ids.includes(id));
    // Upper-body moves first, then the legs (the list's order).
    moves.sort((a, b) => ids.indexOf(a) - ids.indexOf(b));
    const pick = minutes <= 1 ? moves.slice(0, 2) : moves;
    return pick.map((id) => { const m = M().MOVES[id]; return { kind: 'warmup', moveId: id, name: m.name, timed: !!m.timed, target: minutes <= 1 ? Math.min(m.start, 20) : m.start, uni: !!m.uni, load: loadInfo(S, m, day) }; });
  }
  // Mobility moves this person can do on a day (the day's kit unless one is given, nothing for a
  // joint that's still sore then).
  function mobilityIds(S, day, eq) {
    const kit = eq || eqFor(S, day);
    const avoid = Object.entries(S.pain || {}).filter(([, until]) => until >= day).map(([j]) => j);
    const skip = tweaksOf(S).avoid;
    return M().MOBILITY.filter((id) => { const m = M().MOVES[id]; return m && M().allowed(m, kit) && !(m.joints || []).some((j) => avoid.includes(j)) && !skip.includes(id) && !notFor(S, id, day); });
  }
  // The cool-down: two or three stretches for the muscles the day worked.
  function cooldownItems(S, day, items, short) {
    const ids = mobilityIds(S, day);
    const w = musclesOf(items);
    const picks = Object.keys(w).length ? pickFor(ids, w, short ? 2 : 3) : ['mob_child'];
    picks.sort((a, b) => ids.indexOf(a) - ids.indexOf(b));
    return picks.map((id) => { const m = M().MOVES[id]; return { kind: 'mobility', moveId: id, name: m.name, timed: true, target: m.start, uni: !!m.uni }; });
  }

  // The light-day mobility flow (about 5 minutes): stretches for the muscles the last few workouts
  // trained most (the latest counts most), in a floor-friendly order. day defaults to today.
  const FLOW_DEFAULT = ['mob_catcow', 'mob_wgs', 'mob_hipflexor', 'mob_squat', 'mob_child'];
  function mobilityFlow(S, day) {
    const extra = programFor(S.profile).mobilityPlus;
    const prefs = S.profile.prefs || {};
    const d = day != null ? day : dayOf(Date.now(), prefs.rollHour != null ? prefs.rollHour : 4);
    // Moves a health condition rules out (src/access.js) never make the list.
    const A = GH.access;
    // [kinds] A light day that holds something else than the daily five (a balance session, a
    // standing flow, hips and back: src/kinds.js) has that for its flow.
    const own = kindsOn(S, d) ? GH.kinds.lightFlow(S, d) : null;
    if (own) {
      // (The impact block for bones still leads it, as it leads any light day's flow: src/access.js.)
      const lead = A ? A.mobilityIds(S, own.map((x) => x.moveId), d)[0] : null;
      const m = lead && M().MOVES[lead];
      if (m && m.family === 'impact' && !own.some((x) => x.moveId === lead)) own.unshift({ kind: 'mobility', moveId: lead, name: m.name, timed: true, target: extra ? m.range[1] : m.start, uni: !!m.uni });
      return own;
    }
    const ids = mobilityIds(S, d, eqAt(S, 'home')).filter((id) => !A || A.moveOk(S.profile, id, d));
    const recent = workoutLogs(S).filter(isDone).sort((a, b) => b.day - a.day).slice(0, 3);
    const w = {};
    recent.forEach((l, k) => {
      const done = (l.items || []).filter((it) => it.sets && it.sets.length).map((it) => ({ moveId: it.moveId, sets: new Set(it.sets.map((x) => x.set)).size }));
      for (const [mu, v] of Object.entries(musclesOf(done))) w[mu] = (w[mu] || 0) + v * [1, 0.6, 0.35][k];
    });
    let picks = Object.keys(w).length ? pickFor(ids, w, 5) : FLOW_DEFAULT.filter((id) => ids.includes(id));
    if (!picks.length) picks = ids.slice(0, 5);
    picks.sort((a, b) => ids.indexOf(a) - ids.indexOf(b));
    // A seated plan has a seated flow, too few moves left get a standing one, and from 65 or with
    // balance problems a balance hold joins (src/access.js).
    if (A) picks = A.mobilityIds(S, picks, d);
    return picks.map((id) => { const m = M().MOVES[id]; return { kind: 'mobility', moveId: id, name: m.name, timed: true, target: extra ? m.range[1] : m.start, uni: !!m.uni }; });
  }
  // The flow as the player runs it: one step a stretch, and a one-sided one on each side for its
  // whole time (a light day has the time), the weaker side first.
  // (items: another flow played the same way, an exercise snack from src/kinds.js.)
  function mobilitySteps(S, day, items) {
    const out = [];
    for (const it of items || mobilityFlow(S, day)) {
      if (!isUni(it)) { out.push({ kind: 'cooldown', item: it, target: it.target }); continue; }
      const lead = leadSide(S, it);
      out.push({ kind: 'cooldown', item: it, target: it.target, side: lead, first: true }, { kind: 'cooldown', item: it, target: it.target, side: otherSide(lead), first: false });
    }
    return out;
  }

  /* ---------------- supersets */
  const CONFLICT = [['push', 'triPush'], ['chestDb', 'triPush'], ['press', 'triPush'], ['row', 'hammer'], ['pull', 'hammer'], ['push', 'triceps'], ['row', 'curl'], ['pull', 'curl'], ['push', 'raise'], ['chestDb', 'triceps'], ['pull', 'row'], ['row', 'rear'], ['pull', 'rear'], ['chestDb', 'push'], ['squat', 'hinge'], ['squat', 'glute'], ['hinge', 'glute'],
    ['press', 'push'], ['press', 'chestDb'], ['press', 'triceps'], ['press', 'raise'], ['backExt', 'hinge'], ['backExt', 'row'], ['hamCurl', 'hinge'], ['hamCurl', 'glute'], ['calf', 'squat']];
  const PREFER = [['squat', 'curl'], ['push', 'row'], ['hinge', 'triceps'], ['push', 'curl'], ['squat', 'row'], ['hinge', 'curl'], ['row', 'triceps'], ['squat', 'triceps'], ['curl', 'triceps'], ['pull', 'push'], ['rear', 'push'], ['raise', 'squat'], ['raise', 'hinge'], ['chestDb', 'row'], ['push', 'squat'], ['push', 'hinge'],
    ['press', 'row'], ['press', 'squat'], ['press', 'hinge'], ['hamCurl', 'push'], ['hamCurl', 'curl'], ['calf', 'row'], ['calf', 'curl'], ['backExt', 'push'], ['raise', 'hamCurl']];
  const conflicts = (a, b) => a.group === b.group || CONFLICT.some(([x, y]) => (x === a.fam && y === b.fam) || (x === b.fam && y === a.fam));
  // Pairs exercises that don't share muscles. Called again on a fitted session it only pairs the
  // exercises left on their own, with letters not in use yet.
  function pairSupersets(S, session) {
    if (!S.profile.prefs.supersets || S.complexity > 0) return;
    const main = session.items.filter((it) => it.group !== 'abs' && !it.skill && it.kind === 'move' && !it.heavy && !it.circuit);
    const free = new Set(main.filter((it) => !it.superset));
    const used = new Set(session.items.filter((it) => it.superset).map((it) => it.superset[0]));
    const letters = 'ABCDEFGHIJ'.split('').filter((k) => !used.has(k));
    let tag = 0;
    // In a superset each muscle already rests through its partner's set, so auto rest stays at 60 s
    // there: that still gives every muscle about 90 s or more between its own sets. (Plus what age
    // adds, while a move still has it: src/access.js, item.agePlus.)
    const auto = autoRest(S);
    const pairUp = (a, b) => { const k = letters[tag++]; if (!k) return; a.superset = k + '1'; b.superset = k + '2'; free.delete(a); free.delete(b); if (auto) { a.rest = 60 + (a.agePlus || 0); b.rest = 60 + (b.agePlus || 0); } };
    for (const [x, y] of PREFER) {
      const a = [...free].find((it) => it.fam === x);
      const b = [...free].find((it) => it.fam === y && it !== a);
      if (a && b && !conflicts(a, b)) pairUp(a, b);
    }
    const rest = [...free];
    for (let i = 0; i < rest.length; i++) {
      if (!free.has(rest[i])) continue;
      for (let j = i + 1; j < rest.length; j++) if (free.has(rest[j]) && !conflicts(rest[i], rest[j])) { pairUp(rest[i], rest[j]); break; }
    }
    // Keep superset partners next to each other in the running order.
    const order = [];
    const seen = new Set();
    for (const it of session.items) {
      if (seen.has(it)) continue;
      order.push(it); seen.add(it);
      if (it.superset) {
        const partner = session.items.find((x) => x !== it && x.superset && x.superset[0] === it.superset[0]);
        if (partner && !seen.has(partner)) { order.push(partner); seen.add(partner); }
      }
    }
    session.items = order;
    numberPairs(session.items);
  }
  // A superset's numbers follow the running order: whichever of the two comes first is 1 (A1 then A2),
  // however the pair was matched.
  function numberPairs(items) {
    const first = new Set();
    for (const it of items) {
      if (!it.superset) continue;
      const k = it.superset[0];
      it.superset = k + (first.has(k) ? '2' : '1');
      first.add(k);
    }
  }

  /* ---------------- time */
  function secsPerSet(it) {
    const m = M().MOVES[it.moveId];
    const reps = it.timed ? it.target : it.target * M().secPerRep(m) / (m.id.startsWith('ab_deadbug') || m.id === 'rot_russian' ? 2 : 1);
    return (it.uni && !it.leadOnly ? reps * 2 + 12 : reps) + 8;
  }
  /* ---------------- one-sided moves */
  // A one-sided move is done on both sides, wherever it comes up: a set, a test, a warm-up, a
  // stretch, a finisher round. The move says whether it is one (its item's `uni` is the same flag).
  const LEG_FAMS = ['squat', 'hinge', 'glute'];
  const moveOf = (it) => (it && M().MOVES[it.moveId]) || null;
  const isUni = (it) => { const m = moveOf(it); return m ? !!m.uni : !!(it && it.uni); };
  // Which limb a one-sided move works, 'leg' or 'arm': the one its figure leads with, else its
  // family's (squats, hinges and bridges are leg work).
  function sideKind(it) {
    if (it === 'arm' || it === 'leg') return it;
    const m = moveOf(it);
    const limb = m && m.leadLimbs && m.leadLimbs[0];
    if (limb) return limb[0] === 'l' ? 'leg' : 'arm';
    return LEG_FAMS.includes((it && it.fam) || (m && m.family)) ? 'leg' : 'arm';
  }
  // The side that goes first, for a limb ('arm', 'leg') or the limb an item works: the weaker one, or
  // left where neither is. It's only the order: it doesn't make that side weaker (weakSide).
  function leadSide(S, it) {
    const c = (S && S.catchup) || {};
    return (c[sideKind(it)] || {}).side || 'L';
  }
  // The weaker side of a limb, 'L' or 'R', or null when neither is: set-up named none, and the last
  // left vs right test leaves no gap. Whatever calls a side weaker, marks it, gives it the extra set
  // or holds the other side to what it did asks this.
  function weakSide(S, it) {
    const c = ((S && S.catchup) || {})[sideKind(it)];
    return c && c.active ? c.side || 'L' : null;
  }
  const otherSide = (side) => (side === 'L' ? 'R' : 'L');
  // A timed one-sided warm-up, stretch or finisher round keeps its length: each side gets half of
  // it (to the next 5 s, 10 s at least), so it's no longer than it was planned.
  const sideSecs = (total) => Math.max(10, Math.ceil((Number(total) || 0) / 10) * 5);
  // Seconds to change sides in the player: standing or sitting 5, on the floor or kneeling 8.
  function switchSecs(it) {
    const m = moveOf(it);
    return !m || !m.pos || m.pos === 'stand' || m.pos === 'seat' ? 5 : 8;
  }
  // A warm-up's or stretch's seconds in all, both sides of a one-sided one counted.
  function flowSecs(it) {
    if (!isUni(it)) return it.timed ? it.target : it.target * 3;
    return it.timed ? 2 * sideSecs(it.target) : 2 * it.target * 3;
  }

  function estimate(S, s) {
    // [kinds] A session of another kind times its own running order (src/kinds.js).
    if (s.kind && s.order && GH.kinds) return GH.kinds.minutes(s);
    let sec = 15; // getting started
    // (The 8 s around each warm-up cover getting into place, and changing sides on a one-sided one.)
    for (const w of s.warmup) sec += flowSecs(w) + 8;
    for (const t of s.tests || []) sec += 150;
    const items = s.items.concat(s.extras || []);
    const done = new Set();
    for (const it of items) {
      if (done.has(it)) continue;
      const partner = it.superset && items.find((x) => x !== it && x.superset && x.superset[0] === it.superset[0]);
      if (partner) {
        done.add(it); done.add(partner);
        const n = Math.max(it.sets, partner.sets);
        for (let k = 0; k < n; k++) {
          if (k < it.sets) sec += secsPerSet(it) + (k < partner.sets ? 20 : it.rest);
          if (k < partner.sets) sec += secsPerSet(partner) + Math.max(it.rest, partner.rest);
        }
        sec += 15;
      } else if (it.circuit && s.circuit) {
        // (1.17: a circuit's exercises take turns, a short move between them and a rest after each round.)
        const ring = items.filter((x) => x.circuit);
        for (const x of ring) { done.add(x); sec += x.sets * (secsPerSet(x) + s.circuit.rest) + 15; }
        sec += Math.max(...ring.map((x) => x.sets)) * (s.circuit.round - s.circuit.rest);
      } else {
        done.add(it);
        sec += it.sets * (secsPerSet(it) + it.rest) + 15 + (it.ramp ? rampSecs(it) : 0);
      }
    }
    // (A one-sided finisher does both sides in every round, with a moment to change over between.)
    if (s.finisher) sec += s.finisher.rounds * ((isUni(s.finisher) ? 2 * sideSecs(s.finisher.work) + switchSecs(s.finisher) : s.finisher.work) + s.finisher.rest) + 15;
    for (const mb of s.mobility || []) sec += (isUni(mb) ? 2 * sideSecs(mb.target) : mb.target) + 5;
    return sec / 60;
  }

  function tierOf(S, group) { return group === 'balance' ? 1 : programFor(S.profile).tiers[group] || 3; }
  // For trimming, back counts as tier 2 whenever chest is trained hard (it balances the pushing).
  function trimTier(S, group) {
    const t = programFor(S.profile).tiers;
    if (group === 'balance') return 1; // balance practice (src/access.js) is trimmed last
    return group === 'back' && t.chest <= 2 ? Math.min(t.back || 3, 2) : t[group] || 3;
  }
  // Trim order: mobility → finisher → shoulders down to one set → second core slot → tier 3 → tier 2
  // → tier 1, and only then the last shoulder set. Pressing works the shoulders too, so they shrink
  // first, but one direct set stays so no muscle group drops out for weeks because sessions are full.
  // With a conditioning goal the finisher is part of the point: it shrinks late instead of going first.
  function fitToBudget(S, s, budget) {
    const cond = programFor(S.profile).finisherPerWeek >= 7;
    const over = () => estimate(S, s) > budget + 1;
    const trims = [];
    const dropSlot = (pred) => { const i = s.items.findIndex(pred); if (i >= 0) { const [it] = s.items.splice(i, 1); unpair(s, it); trims.push(it.name); return true; } return false; };
    const dropFinisher = () => { if (s.finisher) { s.finisher = null; trims.push('finisher'); } };
    const dropSecondCore = () => { const core = s.items.filter((it) => it.group === 'abs'); if (core.length > 1) dropSlot((it) => it === core[core.length - 1]); };
    const setsDown = (tier, minSets) => {
      for (;;) {
        if (!over()) return;
        const c = s.items.filter((it) => trimTier(S, it.group) === tier && it.sets > minSets).sort((a, b) => b.sets - a.sets)[0];
        if (!c) return;
        c.sets--;
      }
    };
    if (over() && s.mobility && s.mobility.length && !s.keepMobility) s.mobility = [];
    if (over() && !cond) dropFinisher();
    // A gentle warm-up's extra move for the day's muscles (src/access.js) goes before any sets do.
    if (over() && s.warmup.some((w) => w.extra)) s.warmup = s.warmup.filter((w) => !w.extra);
    // Two shoulder slots (a press and raises): the raises go. One left: it shrinks to a set.
    if (over()) {
      const sh = s.items.filter((it) => it.group === 'shoulders');
      if (sh.length > 1) dropSlot((it) => it === sh[sh.length - 1]);
      else if (sh.length) sh[0].sets = 1;
    }
    if (over() && tierOf(S, 'abs') > 1) dropSecondCore();
    setsDown(3, 1);
    while (over() && dropSlot((it) => trimTier(S, it.group) === 3 && it.group !== 'shoulders')) { /* drop whole slots */ }
    if (cond) while (over() && s.finisher && s.finisher.rounds > 3) s.finisher.rounds--;
    setsDown(2, 2);
    setsDown(1, 2);
    if (over()) dropSlot((it) => it.group === 'shoulders');
    if (over()) dropFinisher();
    if (over() && s.extras.length) s.extras = [];
    if (over() && s.warmup.length > 2) s.warmup = s.warmup.slice(0, 2);
    if (over() && s.tests.length) s.tests = [];
    // Still over (high reps on light weights eat time): one core slot, then single sets.
    if (over()) dropSecondCore();
    setsDown(2, 1);
    setsDown(1, 1);
    if (s.short) shortMode(S, s);
    s.trimmed = trims;
  }
  function unpair(s, it) {
    if (!it.superset) return;
    const partner = s.items.find((x) => x !== it && x.superset && x.superset[0] === it.superset[0]);
    if (partner) partner.superset = null;
    it.superset = null;
  }
  // Short on time: priority work only, then fill back up to at least 12 minutes.
  function shortMode(S, s) {
    s.finisher = null; s.mobility = s.keepMobility ? s.mobility.slice(0, 2) : []; s.tests = [];
    const tier1 = s.items.filter((it) => tierOf(S, it.group) === 1);
    const main = s.items.find((it) => tierOf(S, it.group) === 2);
    const keep = new Set(tier1.concat(main ? [main] : []));
    const cut = s.items.filter((it) => !keep.has(it));
    for (const it of cut) unpair(s, it);
    s.items = s.items.filter((it) => keep.has(it));
    // One core slot is enough on a short day.
    const core = s.items.filter((it) => it.group === 'abs');
    if (core.length > 1) { unpair(s, core[1]); s.items = s.items.filter((it) => it !== core[1]); }
    for (const it of s.items) it.sets = Math.min(it.sets, 2);
    let guard = 0;
    while (estimate(S, s) > 15 && guard++ < 20) {
      const c = s.items.filter((it) => it.sets > 1).sort((a, b) => tierOf(S, b.group) - tierOf(S, a.group) || b.sets - a.sets)[0];
      if (!c) break;
      c.sets--;
    }
    guard = 0;
    while (estimate(S, s) < 12 && guard++ < 20) {
      const c = s.items.filter((it) => it.sets < 3).sort((a, b) => tierOf(S, a.group) - tierOf(S, b.group) || a.sets - b.sets)[0];
      if (c) { c.sets++; if (estimate(S, s) > 15) { c.sets--; break; } continue; }
      const back = cut.shift();
      if (!back) break;
      back.sets = 2; s.items.push(back);
      if (estimate(S, s) > 15) { s.items.pop(); break; }
    }
  }
  // Simpler sessions (complexity 1 or 2): fewer exercises. The lowest-priority ones merge into an
  // exercise for the same muscles where there is one (up to 5 sets: more of one move gets dull and
  // sloppy), otherwise they're cut; what doesn't fit is listed in `trimmed`.
  const MERGE_MAX = 5;
  const SET_MAX = 6; // sets of one exercise in a session
  // (1.15's weeks: 4, see slots15.)
  const setMax = (S, day) => (personal(S, day) ? 4 : SET_MAX);
  function limitExercises(s, max, most) {
    const MERGE_MAX = most || 5;
    if (s.items.length <= max) return;
    s.trimmed = s.trimmed || [];
    while (s.items.length > max) {
      const last = s.items[s.items.length - 1];
      const same = s.items.find((it) => it !== last && it.group === last.group);
      const add = same ? Math.max(0, Math.min(last.sets, MERGE_MAX - same.sets)) : 0;
      if (add) same.sets += add;
      if (add < last.sets) s.trimmed.push(last.name);
      unpair(s, last);
      s.items.pop();
    }
  }
  function groupsOf(s) {
    const g = [];
    for (const it of s.items.concat(s.extras || [])) if (!g.includes(it.group)) g.push(it.group);
    return g;
  }

  /* ---------------- running order for the player */
  // Expands a session into steps: warm-up, tests, sets (supersets interleaved, lead side first),
  // extra lead sets, finisher intervals.
  // A one-sided move is two steps wherever it comes up, the lead side first (leadSide), the other
  // marked first: false: each side of a set or a test in full, each side of a timed warm-up, stretch
  // or finisher round for half its time (sideSecs).
  function flowSteps(S, kind, it, base) {
    const timed = kind === 'cooldown' || !!it.timed;
    if (!isUni(it)) return [Object.assign({ kind, item: it, target: it.target, timed }, base)];
    const lead = leadSide(S, it);
    const target = timed ? sideSecs(it.target) : it.target;
    return [lead, otherSide(lead)].map((side, i) => Object.assign({ kind, item: it, target, timed, side, first: i === 0 }, base));
  }
  function steps(S, s) {
    // [kinds] A session of another kind lays out its own steps, of these same kinds (src/kinds.js).
    if (s.kind && s.order && GH.kinds) return GH.kinds.steps(S, s);
    const out = [];
    for (const w of s.warmup) out.push(...flowSteps(S, 'warmup', w));
    for (const t of s.tests || []) {
      const first = t.side || leadSide(S, t);
      out.push({ kind: 'test', item: t, side: first, first: true });
      out.push({ kind: 'test', item: t, side: otherSide(first), first: false });
    }
    const items = s.items;
    const done = new Set();
    const setSteps = (it, k, restAfter) => {
      const base = { kind: 'set', item: it, set: k, of: it.sets };
      if (it.uni) {
        const sideLead = leadSide(S, it);
        out.push(Object.assign({}, base, { side: sideLead, first: true }));
        out.push(Object.assign({}, base, { side: otherSide(sideLead), first: false, rest: restAfter }));
      } else out.push(Object.assign({}, base, { rest: restAfter }));
    };
    for (const it of items) {
      if (done.has(it)) continue;
      const partner = it.superset && items.find((x) => x !== it && x.superset && x.superset[0] === it.superset[0]);
      if (partner) {
        done.add(it); done.add(partner);
        const n = Math.max(it.sets, partner.sets);
        for (let k = 0; k < n; k++) {
          if (k < it.sets) setSteps(it, k, k < partner.sets ? 20 : it.rest);
          if (k < partner.sets) setSteps(partner, k, Math.max(it.rest, partner.rest));
        }
      } else if (it.circuit && s.circuit) {
        const ring = items.filter((x) => x.circuit);
        for (const x of ring) done.add(x);
        for (let k = 0; k < Math.max(...ring.map((x) => x.sets)); k++) {
          const round = ring.filter((x) => k < x.sets);
          round.forEach((x, i) => setSteps(x, k, i < round.length - 1 ? s.circuit.rest : s.circuit.round));
        }
      } else {
        // (1.17: a main lift's lighter sets first, as warm-up steps of its own: lift names the exercise.)
        (it.ramp || []).forEach((r, i, all) => out.push({
          kind: 'warmup', target: r.reps, timed: false, lift: it.uid || it.moveId,
          item: { kind: 'warmup', moveId: it.moveId, name: `${it.name}, warm-up set${all.length > 1 ? ` ${i + 1}` : ''}`, timed: false, target: r.reps, uni: false, load: { key: it.load.key, kg: r.kg, label: r.label } },
        }));
        done.add(it);
        for (let k = 0; k < it.sets; k++) setSteps(it, k, it.rest);
      }
      // After the curl slot comes the extra lead-side curl set.
      for (const x of s.extras || []) if (x.fam === it.fam || (x.extraKind === 'leg' && ['squat', 'hinge'].includes(it.fam) && !done.has(x))) {
        if (done.has(x)) continue;
        done.add(x);
        out.push({ kind: 'set', item: x, set: 0, of: 1, side: x.leadOnly, first: true, leadOnly: true, rest: x.rest });
      }
    }
    for (const x of s.extras || []) if (!done.has(x)) out.push({ kind: 'set', item: x, set: 0, of: 1, side: x.leadOnly, first: true, leadOnly: true, rest: x.rest });
    // A finisher round: its work, then its rest. A one-sided one does both sides in every round (the
    // rest after the second), where it used to change sides from round to round and an odd number
    // of rounds gave one side more.
    const f = s.finisher;
    for (let r = 0; f && r < f.rounds; r++) {
      const base = { kind: 'interval', item: f, round: r, of: f.rounds }, rest = r < f.rounds - 1 ? f.rest : 0;
      if (isUni(f)) {
        const lead = leadSide(S, f), work = sideSecs(f.work);
        out.push(Object.assign({}, base, { work, rest: 0, side: lead, first: true }));
        out.push(Object.assign({}, base, { work, rest, side: otherSide(lead), first: false }));
      } else out.push(Object.assign({}, base, { work: f.work, rest, side: null }));
    }
    for (const mb of s.mobility || []) out.push(...flowSteps(S, 'cooldown', mb));
    // Mark each item's last set so the player asks the reps-in-reserve question there.
    const lastIdx = new Map();
    out.forEach((st, i) => { if (st.kind === 'set' || st.kind === 'interval') lastIdx.set(st.item, i); });
    for (const [, i] of lastIdx) out[i].askRir = true;
    return out;
  }

  /* ================================================================== running a workout */
  function startWorkout(S, day, opts) {
    const o = opts || {};
    const cal = calendar(S, day);
    const plan = todayPlan(S, day, cal);
    if (plan.type === 'done') return { error: 'done' };
    let tplIdx = plan.type === 'workout' ? plan.tpl : null;
    let pulled = null;
    if (tplIdx == null) {
      // Training on a light day pulls the next session forward.
      const next = plan.next;
      if (!next) return { error: 'none' };
      pulled = { type: 'move', from: next.day, to: day, at: day };
      S.events.push(pulled);
      tplIdx = next.tpl;
    }
    const session = buildSession(S, day, tplIdx, { short: o.short, cal: calendar(S, day) });
    // Each exercise's reps-left aim (effortFor), for the player's hint and, kept in the log, for the
    // progression and the coach. (A log with an aim is on 1.13's answers: 0, 1-2, 3, 4 or more.)
    for (const it of session.items.concat(session.extras)) if (it.kind === 'move' || it.kind === 'extra') it.effort = effortFor(S, it, session.phase, day);
    const st = steps(S, session);
    S.active = {
      day, tpl: tplIdx, startedAt: o.now || Date.now(), short: !!session.short, session, steps: st, idx: 0,
      logs: session.items.concat(session.extras).map((it) => Object.assign({ fam: it.fam, moveId: it.moveId, kind: it.kind, target: it.target, sets: [], rir: null, aim: it.effort ? it.effort.key : null, timed: it.timed, group: it.group, uni: it.uni }, it.capped ? { capped: true } : null)),
      // [kinds] (A session of another kind counts its timed rounds here too.)
      finisher: session.finisher ? { moveId: session.finisher.moveId, rounds: 0, rir: null } : session.kind && st.some((x) => x.kind === 'interval') ? { moveId: st.find((x) => x.kind === 'interval').item.moveId, rounds: 0, rir: null } : null,
      tests: {}, warmupDone: 0, activeMs: 0, markAt: o.now || Date.now(),
    };
    if (pulled) S.active.pulled = Object.assign({}, pulled);
    return { session, steps: st };
  }

  // Cancels the workout in progress: nothing from it is kept, it doesn't count, and today's plan can
  // be started again. A session pulled forward onto a light day to start it goes back where it was,
  // and a left/right test done in it is forgotten. Returns what was cancelled (or null), which
  // restoreWorkout takes to undo it.
  const isPulled = (a) => (e) => e.type === 'move' && e.from === a.pulled.from && e.to === a.pulled.to && e.at === a.pulled.at;
  function cancelWorkout(S) {
    const a = S.active;
    if (!a) return null;
    if (a.pulled) {
      const i = S.events.map(isPulled(a)).lastIndexOf(true);
      if (i >= 0) S.events.splice(i, 1);
    }
    for (const k of Object.keys(a.catchupWas || {})) if (S.catchup[k]) S.catchup[k] = JSON.parse(JSON.stringify(a.catchupWas[k]));
    S.active = null;
    return a;
  }
  // Undo for cancelWorkout: the same workout back where it was, with its pulled session and tests.
  function restoreWorkout(S, a) {
    if (!a || S.active) return false;
    if (a.pulled && !S.events.some(isPulled(a))) S.events.push(Object.assign({}, a.pulled));
    for (const k of Object.keys(a.catchupWas || {})) {
      const t = a.tests && a.tests[k];
      if (S.catchup[k] && t && t.L != null && t.R != null) recordTest(S, a.day, k, t.L, t.R);
    }
    S.active = a;
    relink(S);
    return true;
  }

  function itemIndex(A, item) {
    const all = A.session.items.concat(A.session.extras);
    return all.indexOf(item);
  }

  // The time spent on the workout (A.activeMs) adds up as its steps are done: what's passed since the
  // last one (A.markAt), 5 minutes at most on top of the step's own clock, so a workout put down for
  // an hour, or left till the next day, doesn't count the wait. (One begun before 1.16.1 has no mark
  // yet: as much for each step it has behind it.)
  const GAP = 5 * 60000;
  function clock(A, now) {
    if (!A || !(now > 0)) return;
    const st = A.steps[A.idx];
    const own = !st ? 0 : st.kind === 'interval' ? st.work : st.timed || st.item.timed ? st.target || st.item.target || 0 : 0;
    const gap = now - (A.markAt || A.startedAt), most = GAP * (A.markAt ? 1 : A.idx + 1) + own * 1000;
    A.activeMs = (A.activeMs || 0) + Math.max(0, Math.min(gap, most));
    A.markAt = now;
  }

  // What's been done so far: { planned, doneSets, pct (the share of it, which decides whether it
  // counts: isDone) }; of a session of another kind, min and of too (minutes done and planned), and
  // pct goes by its time. cut: seconds run on the step that's on screen, of a round or a walk (A.cut:
  // as Finish now left it).
  function doneOf(A, cut) {
    const planned = A.session.items.reduce((a, it) => a + it.sets, 0) + A.session.extras.length;
    const doneSets = A.logs.reduce((a, l) => a + new Set(l.sets.map((x) => x.set + (l.kind === 'extra' ? 'x' : ''))).size, 0);
    // A session with no sets counts only when gentle range of motion was the point (a flare day);
    // an empty workout (a light day in its place, see lightInstead) isn't a workout done.
    // (And of a flare day's moves, when more were done than skipped.)
    const past = A.steps.slice(0, A.idx), did = past.filter((st) => !st.skipped).length;
    const pct = planned ? Math.min(1, doneSets / planned) : A.session.flare && did && did * 2 >= past.length ? 1 : 0;
    const out = { planned, doneSets, pct };
    return A.session.kind && GH.kinds ? Object.assign(out, GH.kinds.doneOf(A, cut == null ? A.cut : cut)) : out;
  }

  // Record one step. result: { reps } | { secs } | { value } (tests). A round or a walk takes the
  // seconds really done ({ secs }); skipped: it was passed over ({ skipped: true, secs }), so it isn't
  // a round done, and its seconds only count as time. now: the time it was done, for the clock above.
  function completeStep(S, result) {
    const A = S.active;
    if (!A) return null;
    const st = A.steps[A.idx];
    if (!st) return null;
    const r = result || {};
    clock(A, r.now);
    if (r.skipped) st.skipped = true;
    delete A.cut;
    if (st.kind === 'set') {
      const i = itemIndex(A, st.item);
      const log = A.logs[i];
      const target = currentTarget(A, st, S);
      // (A second side skipped in the changeover: none done on it, and nothing learned from that.)
      const amount = r.skipped ? 0 : st.item.timed ? (r.secs != null ? r.secs : target) : (r.reps != null ? r.reps : target);
      // The weight used, when the move is loaded: what the person picked, else the planned load.
      if (r.load != null) st.item.curLoad = r.load;
      const L = st.item.load;
      const load = st.item.curLoad != null ? st.item.curLoad : L && L.kg != null && L.key !== 'band' && L.key !== 'ball' ? L.kg : null;
      log.sets.push(load != null ? { set: st.set, side: st.side || null, amount, target, load } : { set: st.set, side: st.side || null, amount, target });
      // Fewer reps than asked lowers what follows (on that side alone, with no weaker one: lowerTarget).
      if (amount < target && !r.skipped) lowerTarget(S, st, target, amount);
    } else if (st.kind === 'test') {
      A.tests[st.item.test] = A.tests[st.item.test] || {};
      A.tests[st.item.test][st.side] = r.value || 0;
      const t = A.tests[st.item.test];
      if (t.L != null && t.R != null) {
        // How the catch-up stood before, in case the workout is cancelled.
        const was = A.catchupWas || (A.catchupWas = {});
        if (!was[st.item.test]) was[st.item.test] = JSON.parse(JSON.stringify(S.catchup[st.item.test]));
        const res = recordTest(S, A.day, st.item.test, t.L, t.R);
        A.testLines = (A.testLines || []).concat(res.line);
        sidesAfterTest(S, A, st.item.test);
      }
    } else if (st.kind === 'interval') {
      // (A one-sided round is done once its second side is.)
      if (A.finisher && !r.skipped && !(st.side && st.first)) A.finisher.rounds++;
      // [kinds] In a session of another kind each timed round or hold is logged against its move,
      // as a set is, so what's done counts the same way (both sides of a hold as one). A skipped one
      // isn't; the seconds it ran are kept beside the sets (part).
      const i = A.session.kind ? itemIndex(A, st.item) : -1;
      const secs = r.secs != null ? clampInt(r.secs, 0, st.work) : r.skipped ? 0 : st.work;
      if (i >= 0 && !r.skipped) A.logs[i].sets.push({ set: st.set || 0, side: st.side || null, amount: secs, target: st.work });
      else if (i >= 0 && secs) A.logs[i].part = (A.logs[i].part || 0) + secs;
    } else if (st.kind === 'warmup' && !r.skipped) A.warmupDone++;
    A.idx++;
    return A.steps[A.idx] || null;
  }

  // Target for a step: the item's (possibly lowered) target. With a weaker side, which goes first,
  // the other never does more than it did; with two equal sides each has its own.
  function currentTarget(A, st, S) {
    if (st.kind !== 'set') return st.target || (st.item && st.item.target);
    const it = st.item;
    const t = Math.min(it.curTarget || it.target, (it.curBy && it.curBy[st.side]) || Infinity);
    if (!it.uni || !heldToFirst(S, st)) return t;
    const prev = A.logs[itemIndex(A, it)].sets.filter((x) => x.set === st.set);
    return prev.length ? Math.min(t, prev[prev.length - 1].amount) : t;
  }
  // Whether a step is the stronger side's, done after the weaker one's.
  const heldToFirst = (S, st) => st.first === false && weakSide(S, st.item) === otherSide(st.side);
  // Fewer reps than asked lowers what follows: for both sides where one is held to the other, else
  // for the side that fell short.
  function lowerTarget(S, st, target, amount) {
    const it = st.item, to = amount + (it.timed ? 5 : 1);
    if (st.side && !st.leadOnly && !weakSide(S, it)) { const by = it.curBy || (it.curBy = {}); by[st.side] = Math.min(by[st.side] || target, to); }
    else it.curTarget = Math.min(it.curTarget || target, to);
  }
  // What a test just found is how the rest of the workout goes: the weaker side first and its extra
  // set on that side, or no extra set when neither is.
  function sidesAfterTest(S, A, kind) {
    const weak = weakSide(S, kind), lead = leadSide(S, kind);
    A.steps = A.steps.filter((st, k) => {
      if (k <= A.idx || !st.side || st.kind === 'test' || sideKind(st.item) !== kind) return true;
      if (st.leadOnly) { if (weak) st.side = st.item.leadOnly = weak; return !!weak; }
      if (typeof st.first === 'boolean') st.side = st.first ? lead : otherSide(lead);
      return true;
    });
  }

  // Correct the amount logged on the step just finished (the rest screen's "Change").
  function amendLast(S, amount, load) {
    const A = S.active;
    if (!A || A.idx === 0) return false;
    const st = A.steps[A.idx - 1];
    if (!st || st.kind !== 'set') return false;
    const log = A.logs[itemIndex(A, st.item)];
    const last = log && log.sets[log.sets.length - 1];
    if (!last) return false;
    if (amount != null) last.amount = Math.max(0, Math.round(amount));
    if (load != null && load > 0) { last.load = load; st.item.curLoad = load; }
    if (last.amount < last.target) lowerTarget(S, st, last.target, last.amount);
    return true;
  }
  // The weight for the rest of this exercise (the player's weight picker).
  function setItemLoad(S, item, kg) {
    if (!item || !(kg > 0)) return;
    item.curLoad = kg;
  }

  function setRir(S, item, value) {
    const A = S.active;
    if (!A) return;
    if (item && item.kind === 'finisher') { A.finisher.rir = value; return; }
    const i = itemIndex(A, item);
    if (i >= 0) A.logs[i].rir = value;
    // [kinds] (The effort tap after an interval block is for the whole block.)
    if (item && item.kind === 'kind' && A.finisher) A.finisher.rir = value;
  }

  function swapItem(S, item, newMoveId) {
    const A = S.active;
    const m = M().MOVES[newMoveId];
    // Keep the slot's family when the new move is one of its own (gym pools share moves).
    const fam = item.fam && M().LADDERS[item.fam] && M().LADDERS[item.fam].rungs.includes(newMoveId) ? item.fam : m.family;
    const st = S.prog[fam] || {};
    item.moveId = newMoveId; item.name = m.name;
    item.target = clampInt(st.rung === newMoveId ? st.reps : m.start, m.range[0], m.range[1]);
    item.curTarget = null; item.curBy = null; item.curLoad = null;
    item.timed = !!m.timed; item.uni = !!m.uni; item.load = loadInfo(S, m, A ? A.day : null, fam); item.swapped = true;
    delete item.capped;
    if (item.heavy) { item.heavy = heavyLift(S, item, A ? A.day : null); if (item.heavy) item.ramp = rampFor(S, item, A ? A.day : null); else delete item.ramp; }
    if (A) {
      const i = itemIndex(A, item);
      item.fam = fam;
      // The new move has its own aim (a strength lift's, say, where the old one had the usual).
      if (item.kind === 'move' || item.kind === 'extra') item.effort = effortFor(S, item, A.session.phase, A.day);
      if (i >= 0) Object.assign(A.logs[i], { moveId: newMoveId, target: item.target, timed: item.timed, uni: item.uni, swapped: true, fam }, item.effort ? { aim: item.effort.key } : {});
      // Re-expand the remaining steps so a unilateral swap gets its side steps.
      const doneSteps = A.steps.slice(0, A.idx);
      const fresh = steps(S, A.session);
      // [kinds] (A session of another kind keeps its order: what's left is what follows.)
      if (A.session.kind && A.session.order) { A.steps = doneSteps.concat(fresh.slice(A.idx)); return; }
      const remaining = [];
      const countDone = new Map();
      for (const s of doneSteps) if (s.kind === 'set') countDone.set(s.item, (countDone.get(s.item) || 0) + 1);
      const begun = new Set(doneSteps.map((x) => x.lift || (x.kind === 'set' && x.item && (x.item.uid || x.item.moveId))).filter(Boolean));
      for (const s of fresh) {
        if (s.lift ? begun.has(s.lift) : s.kind === 'warmup' || s.kind === 'test') continue;
        if (s.kind === 'set' && countDone.get(s.item) > 0) { countDone.set(s.item, countDone.get(s.item) - 1); continue; }
        if (s.kind === 'interval' && doneSteps.some((d) => d.kind === 'interval' && d.round === s.round && (d.side || null) === (s.side || null))) continue;
        remaining.push(s);
      }
      A.steps = doneSteps.concat(remaining);
    }
  }

  function swapOptions(S, item, day) {
    const m = M().MOVES[item.moveId];
    const group = m.group;
    const avoid = filtersFor(S, day).avoidJoints;
    const ok = (id) => id !== item.moveId && !(M().MOVES[id].joints || []).some((j) => avoid.includes(j));
    const out = [];
    const fam = item.fam && M().LADDERS[item.fam] ? item.fam : m.family;
    const list = rungs(S, fam, day);
    const at = list.indexOf(item.moveId);
    if (at > 0 && ok(list[at - 1])) out.push({ id: list[at - 1], why: 'Easier' });
    const home = placeOf(S, day) === 'home';
    for (const [f2, lad] of Object.entries(M().LADDERS)) {
      if (f2 === fam || lad.group !== group || (home && lad.gym)) continue;
      const l2 = rungs(S, f2, day).filter(ok);
      if (!l2.length) continue;
      const cur = S.prog[f2] && l2.includes(S.prog[f2].rung) ? S.prog[f2].rung : l2[Math.min(l2.length - 1, Math.round((at / Math.max(1, list.length - 1)) * (l2.length - 1)))];
      out.push({ id: cur, why: lad.name });
      if (out.length >= 3) break;
    }
    if (out.length < 3 && at >= 0 && at < list.length - 1 && ok(list[at + 1])) out.push({ id: list[at + 1], why: 'Harder' });
    return out.slice(0, 3).map((o) => Object.assign(o, { name: M().MOVES[o.id].name }));
  }

  /* ================================================================== check-in + adaptation */
  // checkin: { rating: 'easy'|'right'|'hard', complicated: bool, pain: [joints], weightKg?, now? }
  function finishWorkout(S, checkin, day) {
    const A = S.active;
    if (!A) return null;
    const c = Object.assign({}, checkin || {});
    // Finished part-way through a round or a walk (A.cut): the seconds of it done.
    const last = A.steps[A.idx];
    if (A.cut > 0 && last && last.kind === 'interval') completeStep(S, last.item.cardio ? { secs: A.cut } : { secs: A.cut, skipped: true });
    // A flare day's gentle range of motion (src/access.js) says nothing about training volume.
    if (A.session && A.session.flare) { c.rating = null; c.complicated = null; }
    // [kinds] Nor does a session of another kind (a walk, a flow, intervals): its rating moves its
    // own ladder (src/kinds.js finish), not the weekly sets.
    const kinds = A.session && A.session.kind && GH.kinds ? GH.kinds : null;
    if (kinds) { c.kindRating = c.rating || null; c.rating = null; c.complicated = null; }
    const cal = calendar(S, A.day);
    const week = cal.weeks[weekStart(A.day)];
    const deload = !!(week && week.phase.deload);
    const lines = [];
    const celebrate = [];
    const { planned, doneSets, pct } = doneOf(A);
    // 1. Reps and rungs from the per-exercise answers.
    A.finishing = true;
    for (let i = 0; i < A.logs.length; i++) {
      const log = A.logs[i];
      if (log.kind !== 'move' || !log.sets.length) continue;
      const fam = log.fam && M().LADDERS[log.fam] ? log.fam : (M().MOVES[log.moveId] || {}).family;
      const before = progSnap(S, fam, log.moveId);
      // [custom plans] Their exercises move on from the plan's own numbers (src/customplan.js).
      const planItem = A.session.custom && GH.customPlan ? A.session.items.concat(A.session.extras)[i] : null;
      const res = planItem ? GH.customPlan.progress(S, log, deload, A.day, planItem) : progress(S, log, deload, A.day, A.session.items.concat(A.session.extras)[i]);
      log.outcome = planItem ? res.outcome || 'hold' : outcomeOf(before, progSnap(S, fam, log.moveId), isGymFam(fam));
      if (res.line) lines.push(res.line);
      for (const c2 of res.celebrate || []) celebrate.push(c2);
    }
    if (A.finisher && A.finisher.rir && !kinds) {
      const ff = (A.session.finisher && A.session.finisher.fam) || 'finisher';
      const st = S.prog[ff] || (S.prog[ff] = { rung: A.finisher.moveId, reps: 0, best: {} });
      // 3 left (or, before 1.13, 3 or more) moves the intervals on a step; 4 or more, two.
      // (With every round done: one that was skipped says nothing about the next step.)
      const all = !A.session.finisher || A.finisher.rounds >= A.session.finisher.rounds;
      const up = !all ? 0 : A.finisher.rir === '4' ? 2 : A.finisher.rir === '3' ? 1 : 0;
      if (up && !deload && (st.fmt || 0) < 4) {
        st.fmt = Math.min(4, (st.fmt || 0) + up);
        lines.push({ text: 'Finisher: longer work intervals', why: 'you had plenty left' });
      }
    }
    if (deload) lines.push({ text: 'Progress held this week', why: 'lighter week' });
    // 2. Overall rating → volume.
    const prog = programFor(S.profile);
    const tier1 = GROUPS.filter((g) => prog.tiers[g] === 1);
    const r = readinessAtStart(A) || readiness(S, A.day);
    if (c.rating === 'easy') {
      S.hardStreak = 0;
      const more = addsSets(S, tier1.filter((g) => S.vol[g] < prog.cap[g]), A.day, weekStart(A.day));
      for (const g of more) S.vol[g]++;
      const bumped = more.filter((g) => !more.seen || more.seen.includes(g));
      if (bumped.length) lines.push({ text: `${listNames(bumped)} +1 set a week`, why: 'you rated it too easy' });
    } else if (c.rating === 'hard') {
      S.hardStreak = (S.hardStreak || 0) + 1;
      if (S.hardStreak >= 2) {
        S.hardStreak = 0;
        let any = false;
        for (const g of GROUPS) if (S.vol[g] > prog.floor[g]) { S.vol[g]--; any = true; }
        if (any) lines.push({ text: 'One less set per muscle each week', why: 'too hard twice in a row' });
      }
      if (r.badSleep || r.low) {
        // Too hard with bad sleep keeps showing up → deload next week.
        const recent = workoutLogs(S).filter((l) => l.day > A.day - 14 && l.checkin && l.checkin.rating === 'hard' && (l.readiness && (l.readiness.badSleep || l.readiness.low)));
        const nextWs = weekStart(A.day) + 7;
        const already = S.events.some((e) => e.type === 'deloadNext' && weekStart(e.day) + 7 === nextWs);
        if (recent.length + 1 >= 2 && !already && !deload) {
          S.events.push({ type: 'deloadNext', day: A.day });
          lines.push({ text: 'A lighter week next week: about 40% less volume', why: 'too hard with poor recovery, twice in two weeks' });
        }
      }
    } else if (c.rating === 'right') S.hardStreak = 0;
    // 3. Complexity.
    if (c.complicated === true) {
      if (S.complexity < 2) {
        S.complexity++;
        S.noStreak = 0;
        lines.push({ text: 'Simpler moves, fewer exercises, shorter cues', why: 'you said it was too complicated' });
        for (const fam of Object.keys(S.prog)) {
          const st = S.prog[fam];
          const m = M().MOVES[st.rung];
          if (!m || !m.complex) continue;
          const list = rungs(S, fam, A.day, { simple: true });
          const all = M().LADDERS[fam].rungs;
          const lower = list.filter((x) => all.indexOf(x) < all.indexOf(st.rung)).pop();
          if (lower) { st.rung = lower; st.reps = M().MOVES[lower].range[1]; lines.push({ text: `${m.name} → ${M().MOVES[lower].name}`, why: 'simpler version' }); }
        }
      }
    } else if (c.complicated === false) {
      S.noStreak = (S.noStreak || 0) + 1;
      if (S.noStreak >= 3 && S.complexity > 0) { S.complexity--; S.noStreak = 0; lines.push({ text: 'Back to the full exercise list', why: 'three workouts in a row felt clear' }); }
    }
    // 4. Pain → 14-day swaps.
    for (const j of c.pain || []) {
      if (!JOINTS.includes(j)) continue;
      S.pain[j] = A.day + 14;
      lines.push({ text: `${cap(j)} break until ${fmtDay(A.day + 14, false)}: moves that load it are swapped out`, why: `your ${j} hurt` });
    }
    // 5. Weight.
    if (c.weightKg) {
      addWeight(S, A.day, c.weightKg, 'manual');
    }
    const ws = weightStats(S, A.day);
    if (ws.warn) lines.push({ text: ws.warn, why: ws.why });
    // 6. Tests done during the workout.
    for (const t of A.testLines || []) lines.push({ text: t, why: 'left vs right test' });
    // 7. Save the log.
    const entry = {
      type: 'workout', day: A.day, tpl: A.tpl, startedAt: A.startedAt, endedAt: c.now || Date.now(), short: A.short,
      // (endedAt is when it was checked in; activeMs the time spent on it: minutesOf.)
      activeMs: Math.round(A.activeMs || 0),
      title: A.session.title, items: A.logs, finisher: A.finisher, pct, planned, doneSets, checkedIn: true,
      checkin: { rating: c.rating || c.kindRating || null, complicated: c.complicated == null ? null : c.complicated, pain: c.pain || [] },
      readiness: { badSleep: !!r.badSleep, low: !!r.low, minus: r.minus || 0 }, phase: A.session.phase, lines, celebrate,
    };
    if (kinds) kinds.finish(S, A, entry, c, lines);
    S.log = S.log.filter((l) => !(l.type === 'workout' && l.day === A.day));
    S.log.push(entry);
    S.active = null;
    // 8. Weekly volume growth (completed non-deload weeks with no "too hard").
    const vlines = weeklyVolumeUpdate(S, A.day);
    for (const l of vlines) lines.push(l);
    // [kinds] The first weeks' re-plan (src/kinds.js review): what the week just over changes.
    if (GH.kinds) for (const l of GH.kinds.review(S, entry.day)) lines.push(l);
    return { entry, lines, celebrate, done: pct >= 0.5 };
  }
  function readinessAtStart(A) { return A.session && A.session.readiness; }
  // Where an exercise stands, to tell whether a workout moved it up, held it or took it down.
  function progSnap(S, fam, moveId) {
    const st = S.prog[fam];
    if (!st) return null;
    const lad = M().LADDERS[fam];
    return { rung: lad ? lad.rungs.indexOf(st.rung) : -1, reps: st.reps || 0, w: st.w || 0, load: st.loads && st.loads[moveId] != null ? st.loads[moveId] : null };
  }
  function outcomeOf(a, b, gym) {
    if (!a || !b) return 'hold';
    const cmp = (x, y) => (y > x + 1e-6 ? 1 : y < x - 1e-6 ? -1 : 0);
    const steps = gym ? [cmp(a.load || 0, b.load || 0), cmp(a.reps, b.reps)] : [a.rung === b.rung ? 0 : cmp(a.rung, b.rung), cmp(a.w, b.w), cmp(a.reps, b.reps)];
    // The first thing that changed decides it: a heavier weight with reps reset counts as up.
    const d = steps.find((x) => x !== 0) || 0;
    return d > 0 ? 'up' : d < 0 ? 'down' : 'hold';
  }
  const cap = (s) => s[0].toUpperCase() + s.slice(1);
  function listNames(groups) {
    const n = groups.map((g) => GROUP_NAME[g].toLowerCase());
    if (groups.includes('biceps') && groups.includes('triceps')) { n.splice(n.indexOf('biceps'), 1); n.splice(n.indexOf('triceps'), 1, 'arms'); }
    const s = n.length === 1 ? n[0] : n.slice(0, -1).join(', ') + ' and ' + n[n.length - 1];
    return cap(s);
  }

  // Per-exercise progression from the reps-in-reserve answer.
  // (item: the session's, for the weight picked on it in the player.)
  function progress(S, log, deload, day, item) {
    const m = M().MOVES[log.moveId];
    const fam = log.fam && M().LADDERS[log.fam] ? log.fam : m.family;
    repin(S, fam, log);
    // (Not in a lighter week, nor from a plan of your own, which passes deload: the coach's levels
    // stay where they are then.)
    if (!deload) reseat(S, fam, log, day);
    if (isGymFam(fam)) return progressGym(S, fam, log, deload, day);
    const st = S.prog[fam];
    if (!st) return {};
    // 1.17: off a gym's rack the home ladders' moves go by weight, as the gym's own do.
    if (atRack(S, day) && log.sets.some((x) => x.load > 0)) return progressGym(S, fam, log, deload, day);
    const res = { celebrate: [] };
    const firstSide = log.uni ? log.sets.filter((_, k) => k % 2 === 0) : log.sets;
    const best = Math.max(...firstSide.map((x) => x.amount));
    // PRs: best reps (or hold) at this rung, celebrated once each.
    st.best = st.best || {};
    const prKey = log.moveId;
    const prevBest = st.best[prKey] || 0;
    if (best > prevBest) {
      st.best[prKey] = best;
      const key = `pr:${prKey}:${best}`;
      if (prevBest > 0 && !S.celebrated[key]) { S.celebrated[key] = day; res.celebrate.push({ kind: 'pr', text: `New best: ${best}${log.timed ? ' s' : ''} ${m.name.toLowerCase()}` }); }
    }
    if (st.cooldown > 0) st.cooldown--;
    // A weight picked in the player in place of the plan's (one they own) is the one the ladder goes on
    // from: it's what they wanted to lift.
    const at = item && item.load, last = item && item.curLoad;
    if (at && at.kg != null && last > 0 && Math.abs(last - at.kg) > 1e-6 && placeOf(S, day) !== 'gym') {
      const i = (eqFor(S, day)[at.key] || []).slice().sort((a, b) => a - b).findIndex((v) => Math.abs(fromUnit(v, unitsOf(S)) - last) < 1e-6);
      if (i >= 0) st.w = i;
    }
    // A swap doesn't move its own ladder; a fast-up version (src/access.js) counts as its base rung,
    // and so does its one-arm version (1.15, oneArm).
    if (log.moveId !== st.rung && m.powerOf !== st.rung && M().ONE_ARM15[st.rung] !== log.moveId) return res;
    if (deload) return res;
    // 1.17: an exercise done for fewer reps than its level has (ten of a crunch in a core block, the
    // first session back after a break) is no test of that level, and fast reps are an exercise of
    // their own beside it: neither moves it, up or down.
    const now = from17(S, day);
    if (now && (log.capped || m.powerOf)) return res;
    const [lo, hi] = rangeFor(S, m, fam, day);
    const target = log.target;
    const allHit = firstSide.every((x) => x.amount >= target) && firstSide.length > 0;
    const avg = firstSide.reduce((a, x) => a + x.amount, 0) / Math.max(1, firstSide.length);
    const unit = log.timed ? ' s' : ' reps';
    const name = m.name;
    // The answer against the set's aim (effortStep): at the top of the range with 3 or more left, a
    // harder version; below it, more reps, more of them the further past the aim the answer was.
    const go = effortStep(log);
    if (allHit && go.pace) {
      if (st.reps >= hi) {
        // (1.15: a long or light set, aim 0-2, moves on from the top of its range the second
        // session running that every set got there, whatever was left: see AIMS. 1.17: so does every
        // aim. Someone doing just what's asked says "1-2 left" every time, and until then that
        // never brought a harder version: three sets of ten push-ups for 12 weeks.)
        const twice = (now || log.aim === '02') && (st.top = (st.top || 0) + 1) >= 2;
        const up = go.harder || twice ? levelUp(S, fam, day, topWords(log, go.harder ? 1 : st.top)) : null;
        if (up) { st.top = 0; res.line = up.line; if (up.celebrate) res.celebrate.push(up.celebrate); }
        else if (now && (go.harder || twice) && !(st.cooldown > 0) && !isPinned(S, st.rung)) res.line = topped(S, st, m, fam, hi, log, day);
      } else {
        st.top = 0;
        const base = go.pace === 1 ? (log.timed ? 5 : st.reps < 12 ? 1 : 2) : (log.timed ? 5 : 1) * go.pace;
        const next = Math.min(hi, st.reps + stepFor(S, base, log.timed, log.rir));
        if (next !== st.reps) { st.reps = next; res.line = { text: `${name} → ${next}${unit}`, why: effortWords(log) }; }
      }
    }
    if (!allHit) {
      st.top = 0;
      if (avg < lo) {
        st.short = (st.short || 0) + 1;
        if (st.short >= 2) {
          const list = rungs(S, fam, day);
          const all = M().LADDERS[fam].rungs;
          const lower = list.filter((x) => all.indexOf(x) < all.indexOf(st.rung)).pop();
          // (1.16.1: a lighter weight first, where they have one, then an easier move.)
          const L = loadInfo(S, m, day, fam);
          const weights = L && (L.key === 'db' || L.key === 'kb') ? eqFor(S, day)[L.key].slice().sort((a, b) => a - b) : [];
          const lighter = weights.indexOf(L && L.value) - 1;
          if (lighter >= 0) {
            st.w = lighter; st.reps = clampInt(Math.round((lo + hi) / 2), lo, hi); st.short = 0; st.cooldown = 2;
            res.line = { text: `${name} → ${fmtNum(weights[lighter])} ${unitsOf(S)}`, why: 'below the rep range twice' };
          } else if (lower) {
            const lm = M().MOVES[lower];
            st.rung = lower; st.reps = clampInt(Math.round((lm.range[0] + lm.range[1]) / 2), lm.range[0], lm.range[1]); st.short = 0; st.cooldown = 2;
            res.line = { text: `${name} → ${lm.name}`, why: 'below the rep range twice' };
          }
        } else {
          st.reps = Math.max(lo, Math.round(avg));
          res.line = { text: `${name} → ${st.reps}${unit}`, why: 'matching what you got' };
        }
      } else {
        st.short = 0;
        const nt = Math.max(lo, Math.round(avg));
        if (nt < st.reps) { st.reps = nt; res.line = { text: `${name} → ${nt}${unit}`, why: 'matching what you got' }; }
      }
    } else st.short = 0;
    return res;
  }

  // A move a plan tweak pinned to its ladder: the ladder moves onto it the first time it's done, so
  // its reps (or weight) progress from there like any rung's.
  function repin(S, fam, log) {
    const st = S.prog[fam];
    const m = M().MOVES[log.moveId];
    if (!st || !m || st.rung === log.moveId || !isPinned(S, log.moveId) || !M().LADDERS[fam] || !M().LADDERS[fam].rungs.includes(log.moveId)) return;
    const [lo, hi] = rangeFor(S, m, fam);
    Object.assign(st, { rung: log.moveId, reps: clampInt(log.target || m.start, lo, hi), short: 0, cooldown: 0 });
  }

  // 1.15: a ladder standing on a rung that isn't the right exercise (weak) moves onto the one the
  // plan gave in its place the first time that's done, and progresses from there. (1.16.1: and one
  // standing on a rung that's no longer for them, notFor, or that their body's rules leave out.)
  function reseat(S, fam, log, day) {
    const st = S.prog[fam];
    const m = M().MOVES[log.moveId];
    if (!st || !m || st.rung === log.moveId || !M().LADDERS[fam] || !M().LADDERS[fam].rungs.includes(log.moveId)) return;
    if (!notFor(S, st.rung, day) && !(personal(S, day) && weak(S, st.rung, day)) && !(GH.access && !GH.access.moveOk(S.profile, st.rung, day))) return;
    const [lo, hi] = rangeFor(S, m, fam);
    Object.assign(st, { rung: log.moveId, reps: clampInt(log.target || m.start, lo, hi), short: 0, cooldown: 0 });
  }

  // How many reps (or seconds) a good set adds: src/access.js makes the steps a little bigger under
  // 30 (an easy set, 3 or more left: '3', or '4' for 4 or more) and smaller from 50.
  function stepFor(S, base, timed, rir) { return GH.access ? GH.access.repStep(S.profile, base, timed, rir === '4' ? '3' : rir) : base; }

  // Rep range for a move, by goal. Heavier sets build more maximal strength while muscle grows
  // about as well across a wide range of loads (Schoenfeld et al. 2017), so a strength goal moves
  // the main gym lifts to 4-8 reps, and the big home moves to 5-10: a harder version comes sooner
  // instead of ever more reps. An endurance goal moves smaller exercises up a little.
  const MAIN_LIFTS = ['pressG', 'squatG', 'hingeG', 'pullG', 'rowG', 'ohpG'];
  const HOME_COMPOUND = ['push', 'chestDb', 'squat', 'hinge', 'row', 'pull', 'press'];
  // A main gym lift in its 4-8 range: strength is one of the top two goals.
  const strengthLift = (S, m, fam) => !m.timed && !!m.load && MAIN_LIFTS.includes(fam) && (S.profile.goals || []).slice(0, 2).includes('strength');
  // The rep range a health condition sets (src/access.js repRange), or null for the usual.
  const ownRange = (S, m, fam, day) => (GH.access && GH.access.repRange ? GH.access.repRange(S, m, fam, day) : null);
  // (plain: without what progressGym adds to it, ext.)
  function rangeFor(S, m, fam, day, plain) {
    const own = ownRange(S, m, fam, day);
    if (own) return own;
    // (Asked after a set, as its exercise moves on: the workout's own day.)
    const d = day != null ? day : S.active && S.active.day != null ? S.active.day : null;
    let [lo, hi] = m.range;
    // (1.17: the hardest version this person can do here goes on by reps, to 20, or to a minute's
    // hold: progress.)
    const more = !plain && !isGymFam(fam) && S.prog && S.prog[fam] && S.prog[fam].ext && S.prog[fam].ext[m.id] && from17(S, d);
    if (more) return [lo, Math.max(hi, m.timed ? 60 : 20)];
    if (m.timed) return [lo, hi];
    // 1.15: sets stop at 20 reps, and past that a harder version comes instead. Longer sets build
    // no more (anything to the end within about 35 reps counts, Schoenfeld et al. 2021), take longer
    // and feel worse (25-30 rep sets were rated clearly less pleasant than 8-12, Ribeiro et al. 2019).
    if (hi > 20 && lo <= 12 && personal(S, day)) hi = 20;
    // (1.17: a gym exercise whose next weight is out of reach for now, or that has none, goes on by
    // reps to 20: progressGym. And a home move done off a gym's rack stops at 15, where the next
    // dumbbell along is the better step.)
    if (isGymFam(fam) && from17(S, d)) {
      const st17 = S.prog && S.prog[fam];
      if (!m.gym && m.load && hi > 15 && lo <= 10) hi = 15;
      if (!plain && st17 && st17.ext && st17.ext[m.id]) return [strengthLift(S, m, fam) ? Math.min(lo, 4) : lo, 20];
    }
    const top = (S.profile.goals || []).slice(0, 2);
    if (strengthLift(S, m, fam)) return [Math.min(lo, 4), Math.max(Math.min(hi, 8), Math.min(lo, 4) + 3)];
    if (top.includes('strength') && HOME_COMPOUND.includes(fam)) return [5, 10];
    if (top.includes('endurance') && (M().LADDERS[fam] || {}).iso) return [lo + 3, hi + 5];
    return [lo, hi];
  }

  /* ---------------------------------------------------------------- effort: reps left in the tank */
  // How many reps a set leaves in the tank (reps in reserve), by goal and person. This one rule names
  // it for the player's hint, the progression and the coach. An aim is a band of reps left (lo to hi)
  // and the most that's still fine (ok), filed under a short key in each workout's log (log.aim):
  //   strength  the 4-8 rep gym lifts with strength in the top two goals: 2-3, and 4 is fine too.
  //             Strength gains barely depend on how near failure a set ends (Robinson et al. 2024);
  //             the load drives them, so these never ask for 0 and move on by weight.
  //   bone      osteoporosis (GH.access.boneLoad, when access.js has it), after the on-ramp: main sets
  //             1-2, working toward the heaviest load lifted 8 to 12 times (Brooke-Wavell et al. 2022).
  //   size      the top goal muscles (tier 1): 1-2. Muscle grows more as sets end nearer failure.
  //   gentle    the on-ramp weeks, from 60, high blood pressure, a heart condition or diabetic eye
  //             disease: 2-3. People misjudge what's left by about a rep (Halperin et al. 2022) and
  //             the last reps add little, so these stop a little further off (the app's choice, not
  //             a tested rule).
  //   power     fast reps (src/access.js powerPlan): 3 or more, stopping while every rep is still
  //             quick. 1-2 left means they'd slowed, so it holds there.
  //   light     1.15: sets of more than 15 reps, or with a weight under about half the move's one-rep
  //             max (weightFit): 2 at most, and none is fine. A light set stopped halfway built
  //             almost nothing (2.8% against 7.8% taken to the end, Lasevicius et al. 2022), 1-2 left
  //             builds as much as none (Refalo et al. 2024), and people misjudge long sets by more
  //             (Halperin et al. 2022), so these go nearer the end than heavier sets need to.
  //             At the top of the range on this aim twice running, the harder version comes
  //             (progress): reps first, then a harder exercise, not an ever longer set (Chaves et
  //             al. 2024; Plotkin et al. 2022; the two-session gate is the cautious reading).
  //   usual     everyone else: 1-3.
  // (floor: an answer under lo holds. words: the aim in words, where lo-hi isn't it.)
  const AIMS = {
    13: { lo: 1, hi: 3, ok: 3 }, 12: { lo: 1, hi: 2, ok: 2 }, 23: { lo: 2, hi: 3, ok: 3 }, 24: { lo: 2, hi: 3, ok: 4 },
    '02': { lo: 0, hi: 2, ok: 2, zero: true, words: '2 at most' },
    34: { lo: 3, hi: 4, ok: 4, floor: true, words: '3 or more' },
  };
  const aimOf = (key, why) => Object.assign({ key, why }, AIMS[key]);
  // The aim for a set of `it` (a session item: fam, moveId, group, skill, power) in a week of
  // `phase`, on `day` (the workout's: a health condition's rep range can stand in for a strength
  // lift's). { key, why ('power', 'heart', 'bp', 'eyes', 'onramp', 'strength', 'bone', 'age', 'size'
  // or 'usual'), lo, hi, ok }.
  function effortFor(S, it, phase, day) {
    const p = S.profile;
    const A = GH.access;
    const cond = A ? A.conditions(p) : [];
    if (it && it.power) return aimOf('34', 'power');
    if (cond.includes('heart')) return aimOf('23', 'heart');
    if (cond.includes('bp')) return aimOf('23', 'bp');
    if (A && A.rulesOf && A.rulesOf(p).retino) return aimOf('23', 'eyes');
    if (phase && phase.onramp) return aimOf('23', 'onramp');
    const m = it && M().MOVES[it.moveId];
    const main = !!m && !m.timed && !(it && it.skill);
    if (main && strengthLift(S, m, it.fam) && !ownRange(S, m, it.fam, day)) return aimOf('24', 'strength');
    if (main && A && typeof A.boneLoad === 'function' && A.boneLoad(p)) return aimOf('12', 'bone');
    const age = Number(p.age);
    if (age >= 60 && age <= 110) return aimOf('23', 'age');
    if (main && personal(S, day)) {
      const f = weightFit(S, m, day, it.load && it.load.kg != null ? it.load.kg : undefined);
      // (Sets of more than 15 reps, or any light-load set, end 0-2 short: D4 of the 1.15 research.)
      if (it.target > 15 || (f && f.high)) return aimOf('02', 'light');
    }
    if (it && !it.skill && programFor(p).tiers[it.group] === 1) return aimOf('12', 'size');
    return aimOf('13', 'usual');
  }
  // How an exercise moves on from its reps-left answer ('0', '12' for 1-2, '3', '4' for 4 or more),
  // read against the aim it had: { pace, harder }. pace 0 holds (none left, or no answer); 1 is the
  // usual step (on the aim, or nearer failure); 2 and 3 are bigger steps for each rep beyond what the
  // aim allows. harder: at the top of the range, time for a harder version (3 or more left; 4 or
  // more on fast reps, whose aim is 3 or more). A log from before 1.13 has no aim, and its '3' meant
  // 3 or more: it moves on as it did then.
  const RIR_EDGE = { 0: 0, 12: 1, 3: 3, 4: 4 };
  function effortStep(log) {
    const a = log ? log.rir : null;
    let aim = log && typeof log.aim === 'string' && Object.prototype.hasOwnProperty.call(AIMS, log.aim) ? AIMS[log.aim] : null;
    if (!aim && a === '3') return { pace: 2, harder: true };
    aim = aim || AIMS[13];
    const edge = Object.prototype.hasOwnProperty.call(RIR_EDGE, a) ? RIR_EDGE[a] : 0;
    if ((!edge && !(aim.zero && a === '0')) || (aim.floor && edge < aim.lo)) return { pace: 0, harder: false };
    if (!edge) return { pace: 1, harder: false }; // none left on a light set: on the aim
    return { pace: edge <= aim.ok ? 1 : 1 + Math.min(2, edge - aim.ok), harder: edge >= aim.hi };
  }
  // An aim in words ('1-2', '3 or more'), from its key (a log's aim), or null for none.
  const aimWords = (key) => {
    if (typeof key !== 'string' || !Object.prototype.hasOwnProperty.call(AIMS, key)) return null;
    const a = AIMS[key];
    return a.words || `${a.lo}-${a.hi}`;
  };
  // The answer in words, for a "Next time" line's reason.
  function effortWords(log) {
    const a = log && log.rir;
    if (a === '12') return 'you had 1-2 left';
    if (a === '4') return 'you had 4 or more left';
    if (a === '3') return log.aim ? 'you had 3 left' : 'you had 3+ left';
    if (a === '0' && log.aim === '02') return 'you went right to your limit';
    return '';
  }

  // Gym moves: double progression. Reps climb to the top of the range, then the weight goes up one
  // step and reps start again at the bottom (Plotkin et al. 2022: adding reps or load both work).
  // Short of the range twice in a row means about 10% lighter. The best estimated one-rep max
  // (Epley, counting the reps left in the tank) is kept per exercise for the strength charts. ('3'
  // counts as 3 whether it's 1.13's 3 or an older log's "3 or more", as it always did; 4 or more is
  // about 4.5.)
  const RIR_NUM = { 0: 0, 12: 1.5, 3: 3, 4: 4.5 };
  function progressGym(S, fam, log, deload, day) {
    const m = M().MOVES[log.moveId];
    const res = { celebrate: [] };
    const st = S.prog[fam] || ensureProg(S, fam, day);
    if (!st) return res;
    st.loads = st.loads || {}; st.e1rm = st.e1rm || {}; st.best = st.best || {};
    const firstSide = log.uni ? log.sets.filter((_, k) => k % 2 === 0) : log.sets;
    if (!firstSide.length) return res;
    const unit = log.timed ? ' s' : ' reps';
    const loaded = firstSide.filter((x) => x.load > 0);
    const key = loaded.length ? M().loadFor(m, eqFor(S, day)) : null;
    const work = loaded.length ? Math.max(...loaded.map((x) => x.load)) : null;
    const rirN = RIR_NUM[log.rir] != null ? RIR_NUM[log.rir] : 1;
    if (work != null) {
      const e = Math.max(...loaded.map((x) => x.load * (1 + (x.amount + rirN) / 30)));
      const prev = st.e1rm[m.id];
      if (prev && e > prev.best * 1.01) {
        const top = loaded.reduce((a, x) => (x.load * (1 + x.amount / 30) > a.load * (1 + a.amount / 30) ? x : a), loaded[0]);
        const k = `e1rm:${m.id}:${Math.round(e)}`;
        if (!S.celebrated[k]) { S.celebrated[k] = day; res.celebrate.push({ kind: 'pr', text: `New best: ${m.name.toLowerCase()}, ${fmtLoad(S, top.load, key, m)} × ${top.amount}` }); }
      }
      // (1.17: with the weight and the reps a set, which say whether it's stuck.)
      const top = loaded.filter((x) => x.load === work);
      const note = [day, Math.round(e * 10) / 10].concat(from17(S, day) ? [Math.round(work * 10) / 10, Math.round((top.reduce((a, x) => a + x.amount, 0) / top.length) * 10) / 10] : []);
      // (A gentler session back after a break leaves both as they were.)
      if (!(from17(S, day) && log.capped && st.loads[m.id] > work)) {
        st.e1rm[m.id] = { best: Math.max(e, prev ? prev.best : 0), last: e, day, hist: ((prev && prev.hist) || []).concat([note]).slice(-30) };
        st.loads[m.id] = work;
      }
    } else {
      const best = Math.max(...firstSide.map((x) => x.amount));
      const prevBest = st.best[m.id] || 0;
      if (best > prevBest) {
        st.best[m.id] = best;
        const k = `pr:${m.id}:${best}`;
        if (prevBest > 0 && !S.celebrated[k]) { S.celebrated[k] = day; res.celebrate.push({ kind: 'pr', text: `New best: ${best}${log.timed ? ' s' : ''} ${m.name.toLowerCase()}` }); }
      }
    }
    if (st.cooldown > 0) st.cooldown--;
    // (A fast-up version counts as its own exercise, src/access.js, with a weight of its own.)
    if ((log.moveId !== st.rung && m.powerOf !== st.rung && !(m.powerOf && from17(S, day))) || deload) return res;
    // (1.17: fast reps on a machine: a step heavier after three sessions with every rep still quick.)
    const now = from17(S, day);
    if (now && m.powerOf) {
      const quick = work != null && key && firstSide.every((x) => x.amount >= log.target) && effortStep(log).pace > 0;
      st.fast = quick ? (st.fast || 0) + 1 : 0;
      const next = st.fast >= 3 ? snapLoad(S, key, work, +1, day) : null;
      if (next != null && next > work + 1e-6) { st.fast = 0; st.loads[m.id] = next; res.line = { text: `${m.name} → ${fmtLoad(S, next, key, m)}`, why: 'three sessions with every rep quick' }; }
      return res;
    }
    // Three sessions in a row with no gain on this exercise: switch to the next option in the pool
    // (a different bar, angle or machine). Some variation can help, rotating constantly doesn't
    // (Kassiano et al. 2022), so it happens at most once every three weeks per muscle slot.
    // (1.17: no gain is neither weight nor reps going up over three sessions at the same weight.
    // Until then it went by the estimated max, which dips each time a heavier weight starts its reps
    // again, so a squat going up every other session was swapped as stuck.)
    const hist = (st.e1rm[m.id] && st.e1rm[m.id].hist) || [];
    if (hist.length >= 4 && !(st.rotatedAt > day - 21) && !isPinned(S, st.rung) && (!now || isGymFam(fam))) {
      const last = hist.slice(-4);
      const flat = now ? last.every((x) => x[2] != null && x[2] === last[0][2]) && Math.max(...last.slice(1).map((x) => x[3])) <= last[0][3]
        : Math.max(...last.slice(1).map((x) => x[1])) <= last[0][1] * 1.005;
      if (flat) {
        const list = rungs(S, fam, day);
        const at = list.indexOf(st.rung);
        // (1.17: not the one the group's other exercise is on.)
        const twin = now && S.prog[TWIN[fam]] ? S.prog[TWIN[fam]].rung : null;
        const next = list.length > 1 ? list.slice(at + 1).concat(list.slice(0, at)).find((x) => x !== twin) : null;
        if (next && next !== st.rung) {
          const nm = M().MOVES[next];
          const [nlo, nhi] = rangeFor(S, nm, fam);
          st.rung = next; st.reps = clampInt(now && strengthLift(S, nm, fam) ? Math.min(nm.start, nhi - 2) : nm.start, nlo, nhi); st.short = 0; st.rotatedAt = day;
          res.line = { text: `${m.name} → ${nm.name}`, why: now && st.ext && st.ext[m.id] ? 'as many reps as this weight is good for, so a new angle' : 'no progress in three sessions: a new angle often helps' };
          return res;
        }
      }
    }
    if (now && log.capped) return res; // (see progress)
    const [lo, hi] = rangeFor(S, m, fam);
    const target = log.target;
    const allHit = firstSide.every((x) => x.amount >= target);
    const avg = firstSide.reduce((a, x) => a + x.amount, 0) / firstSide.length;
    // The answer against the set's aim (effortStep): at the top of the range with reps to spare the
    // weight goes up (on the strength lifts, whose aim is 2-3 with 4 fine, that's how they progress);
    // below it, more reps, more of them the further past the aim the answer was.
    const go = effortStep(log);
    // (1.17: waiting for a big step in weight, it's looked at again each time from the usual top.)
    const top = now && st.ext && st.ext[m.id] === 1 ? rangeFor(S, m, fam, day, true)[1] : hi;
    if (allHit && go.pace) {
      st.short = 0;
      if (st.reps >= top) {
        const next = work != null && key ? snapLoad(S, key, work, +1, day) : null;
        // (1.17: how many reps the next weight leaves of these, by the same estimate as above. A
        // small step takes one or two off and the climb goes on from there; starting again at the
        // bottom of the range made the next sessions far too easy, and looked like a step back.
        // A step that would leave too few waits while the reps go on up, to 20: from 5 lb to 10 on
        // a lateral raise, say. Reps and weight both build, Plotkin et al. 2022.)
        const left = now && next != null && next > work + 1e-6 && !log.timed ? Math.floor(30 * ((work * (1 + Math.min(st.reps, avg) / 30)) / next - 1)) : null;
        // (At 20 it takes the step when there's plenty left, or half the bottom of the range would go.)
        const wait = left != null && left < lo - 1 && !(st.reps >= 20 && (go.harder || left >= lo / 2));
        if (wait) {
          (st.ext = st.ext || {})[m.id] = 1;
          const more = Math.min(20, st.reps + stepFor(S, go.pace, false, log.rir));
          if (more > st.reps) res.line = { text: `${m.name} → ${more}${unit}`, why: `${fmtLoad(S, next, key, m)} is a big step from here, so more reps first` };
          st.reps = more;
        } else if (next != null && next > work + 1e-6) {
          st.loads[m.id] = next;
          if (now && st.ext) delete st.ext[m.id];
          st.reps = now ? clampInt(left == null ? lo : left, lo, Math.max(lo, rangeFor(S, m, fam)[1] - 1)) : lo;
          res.line = { text: `${m.name} → ${fmtLoad(S, next, key, m)}`, why: topWords(log, 1) };
          res.celebrate.push({ kind: 'weight', text: `Heavier: ${fmtLoad(S, next, key, m)} ${m.name.toLowerCase()}` });
        } else if (now && !loaded.length && hardenPull(S, fam, st, day)) {
          res.line = { text: `${m.name} → ${M().MOVES[st.rung].name}`, why: topWords(log, 1) };
          res.celebrate.push({ kind: 'level', text: `Next up: ${M().MOVES[st.rung].name.toLowerCase()}` });
        } else if (!st.topNoted || st.topNoted[m.id] == null) {
          (st.topNoted = st.topNoted || {})[m.id] = day;
          // (1.17: and the reps go on up from there, to 20.)
          if (now) (st.ext = st.ext || {})[m.id] = 2;
          res.line = work != null
            ? { text: `${m.name}: the heaviest option here. ${now ? 'More reps, lowered slowly, keep it hard.' : 'Lower it slowly to keep it hard.'}`, why: 'the rack tops out' }
            : { text: `${m.name}: top of the rep range. Hold a dumbbell to keep progressing.`, why: topWords(log, 1) };
        } else if (now && st.reps >= 20) st.full = m.id; // (the group's others lead from here: cands15)
      } else {
        const next = Math.min(hi, st.reps + stepFor(S, go.pace, false, log.rir));
        if (next !== st.reps) { st.reps = next; res.line = { text: `${m.name} → ${next}${unit}`, why: effortWords(log) }; }
      }
    } else if (!allHit) {
      if (avg < lo) {
        st.short = (st.short || 0) + 1;
        if (st.short >= 2 && work != null && key) {
          if (now && st.ext) delete st.ext[m.id];
          let down = snapLoad(S, key, work * 0.9, 0, day);
          if (!(down < work - 1e-6)) down = snapLoad(S, key, work, -1, day);
          if (down != null && down < work - 1e-6) {
            st.loads[m.id] = down; st.reps = clampInt(Math.round((lo + hi) / 2), lo, hi); st.short = 0;
            res.line = { text: `${m.name} → ${fmtLoad(S, down, key, m)}`, why: 'below the rep range twice' };
          }
        } else if (now && st.short >= 2 && m.id === 'pull_up' && rungs(S, fam, day).includes('pull_neg')) {
          st.rung = 'pull_neg'; st.reps = M().MOVES.pull_neg.start; st.short = 0;
          res.line = { text: `${m.name} → ${M().MOVES.pull_neg.name}`, why: 'below the rep range twice' };
        } else {
          st.reps = Math.max(lo, Math.round(avg));
          res.line = { text: `${m.name} → ${st.reps}${unit}`, why: 'matching what you got' };
        }
      } else {
        st.short = 0;
        const nt = Math.max(lo, Math.round(avg));
        if (nt < st.reps) { st.reps = nt; res.line = { text: `${m.name} → ${nt}${unit}`, why: 'matching what you got' }; }
      }
    } else st.short = 0;
    return res;
  }

  // 1.17: a pull-up machine or bar with lowering-only pull-ups mastered moves on to the real thing.
  function hardenPull(S, fam, st, day) {
    if (st.rung !== 'pull_neg' || !rungs(S, fam, day).includes('pull_up')) return false;
    st.rung = 'pull_up'; st.reps = M().MOVES.pull_up.start; st.short = 0;
    return true;
  }
  // 1.17: the ladders that are a muscle's two exercises at the gym; neither moves onto the other's.
  const TWIN = { curlG: 'curl2G', curl2G: 'curlG', triG: 'tri2G', tri2G: 'triG' };
  // Why an exercise moves on from the top of its range, by the answer that was given: every set got
  // there two sessions running (times), or what was left (never more than they said).
  function topWords(log, times) {
    const left = effortWords(log);
    return times > 1 ? 'top of the range, two sessions running' : `top of the range${left ? `, and ${left}` : ''}`;
  }

  // 1.17: at the top of the range on the hardest version they can do here. The reps go on up, to 20, or
  // a hold to a minute (any set taken near its end within about 35 reps builds, Schoenfeld et al. 2021),
  // then the ladder is full: the group's other exercises lead from then on (cands15), and what would
  // take it further is said once.
  function topped(S, st, m, fam, hi, log, day) {
    const most = log.timed ? 60 : 20;
    if (hi < most && !ownRange(S, m, fam, day)) {
      (st.ext = st.ext || {})[m.id] = 2;
      st.reps = Math.min(most, st.reps + stepFor(S, log.timed ? 5 : 1, log.timed, log.rir));
      return { text: `${m.name} → ${st.reps}${log.timed ? ' s' : ' reps'}`, why: 'the hardest version you have here, so it goes on by ' + (log.timed ? 'time' : 'reps') };
    }
    st.full = st.rung;
    const eq = eqFor(S, day), lad = M().LADDERS[fam];
    if (lad.alt || !HOME_ONE_RM(fam) || (S.seen && S.seen.kit != null) || (S.seen && S.seen.heavier != null)) return null;
    // (Something light to load it with, where the ladder has a loaded version they've no weight for.)
    if (M().loadFor(m, eq) || !lad.rungs.some((x) => M().MOVES[x].load && !rungs(S, fam, day).includes(x))) return null;
    (S.seen = S.seen || {}).kit = day;
    return { text: `${lad.name}: you've reached the hardest version your kit allows. A light dumbbell or a band would take it further`, why: 'the same top, twice running', buy: true };
  }
  const HOME_ONE_RM = (fam) => ONE_RM[fam] != null;

  // Top of the range with reps to spare, or twice running: heavier weight, then the next rung, then a
  // buy suggestion. why: the reason for the "Next time" line (topWords).
  function levelUp(S, fam, day, why) {
    const because = why || 'top of the range';
    const now17 = from17(S, day);
    const st = S.prog[fam];
    const m = M().MOVES[st.rung];
    const eq = S.profile.equipment;
    const key = keyOf(S, m, eq, day);
    const weights = key === 'db' || key === 'kb' ? (eq[key] || []).slice().sort((a, b) => a - b) : [];
    const unit = S.profile.units || 'lb';
    // (1.16.1: never up to a weight that's too heavy for the move: a harder version comes first, and
    // at the top of the ladder the weight goes up on the hardest version it isn't too heavy for.)
    const fits = (id, i) => !tooHeavy(S, M().MOVES[id], key, fromUnit(weights[i], unitsOf(S)));
    let w = Math.max(0, Math.min(st.w || 0, weights.length - 1));
    while (w > 0 && !fits(st.rung, w)) w--;
    const heavier = w < weights.length - 1;
    if (heavier && fits(st.rung, w + 1)) {
      st.w = w + 1;
      st.reps = clampInt(m.range[0] + 2, m.range[0], m.range[1]);
      return { line: { text: `${m.name} → ${fmtNum(weights[st.w])} ${unit}`, why: because }, celebrate: { kind: 'weight', text: `Heavier: ${fmtNum(weights[st.w])} ${unit} ${m.name.toLowerCase()}` } };
    }
    const list = rungs(S, fam, day);
    const at = list.indexOf(st.rung);
    // A move a plan tweak picked stays: no harder rung while it's pinned.
    // (1.15: past the rungs whose weight is too light to count, and from an overhead extension to
    // its harder versions first, slow, then paused one arm at a time, before dips: the movement
    // stays the one that grows the long head most, Maeo et al. 2023, and stays the same, H9 of the
    // 1.15 research.)
    const now = personal(S, day);
    // (1.17: and a hinge with a weight goes on to one leg with a weight, not to a bridge with none:
    // from 50 lb staggered deadlifts that was a step back.)
    const ahead = at < 0 ? [] : list.slice(at + 1).filter((x) => !now || !weak(S, x, day)).filter((x, i, a) => !(now17 && x === 'hg_bridge1' && weights.length && m.load && a.includes('hg_sldl')));
    const same = (x) => !KEEP15[fam] || !KEEP15[fam].test(st.rung) || KEEP15[fam].test(x);
    // (1.17: careful knees have no deeper squat to go on to: after the bodyweight one, sitting slowly
    // to a chair.)
    const slow = now17 && fam === 'squat' && st.rung === 'sq_bw' && !ahead.length && list.includes('sq_sts_slow') && !(st.best && st.best.sq_sts_slow) ? 'sq_sts_slow' : null;
    const up = at < 0 ? null : !now ? list[at + 1] : ahead.find(same) || ahead[0] || slow;
    const held = st.cooldown > 0 || isPinned(S, st.rung);
    if (up && !held) {
      const nextId = up;
      const nm = M().MOVES[nextId];
      st.rung = nextId;
      st.reps = clampInt(nm.start, nm.range[0], nm.range[1]);
      // (1.17: the same weight on the harder version, where what they just did says it leaves enough
      // reps of it; one side at a time, the weight that's right for that. It used to drop a weight
      // as well as starting the reps again.)
      const same17 = now17 && weights.length > 1 && keyOf(S, nm, eq, day) === key;
      if (same17 && !m.uni === !nm.uni && !m.timed && !nm.timed && 30 * ((1 + m.range[1] / 30) * 0.85 - 1) >= st.reps) st.w = w;
      else if (same17 && nm.uni && !m.uni) st.w = startW(S, nextId, day);
      else if (weights.length > 1) st.w = Math.max(0, w - 1);
      while (same17 && st.w > 0 && !fits(nextId, st.w)) st.w--;
      // (1.17: from a move with no weight to one with: the weight that's right for it, not the
      // lightest they have.)
      if (now17 && !weights.length) st.w = startW(S, nextId, day);
      const all = M().LADDERS[fam].rungs.filter((x) => list.includes(x));
      return { line: { text: `${m.name} → ${nm.name}`, why: because }, celebrate: { kind: 'level', text: `${M().LADDERS[fam].name}: level ${all.indexOf(nextId) + 1} of ${all.length}` } };
    }
    const back = heavier && !held ? list.slice(0, Math.max(0, at)).reverse().find((x) => same(x) && keyOf(S, M().MOVES[x], eq, day) === key && fits(x, w + 1)) : null;
    if (back) {
      const nm = M().MOVES[back];
      st.rung = back; st.w = w + 1; st.reps = clampInt(nm.range[0] + 2, nm.range[0], nm.range[1]);
      const kg = `${fmtNum(weights[w + 1])} ${unit}`;
      return { line: { text: `${m.name} → ${nm.name}, ${kg}`, why: because }, celebrate: { kind: 'weight', text: `Heavier: ${kg} ${nm.name.toLowerCase()}` } };
    }
    // (Still too heavy for now: they stay here until they've shown more.)
    if (heavier || rungs(S, fam, day, { own: true }).some((x) => notFor(S, x, day) === 'heavy')) return null;
    if (!st.maxed && key && (key === 'db' || key === 'kb')) {
      st.maxed = true;
      const next = nextWeight(key, weights[weights.length - 1], unit);
      // 1.15: the hint to buy a heavier weight comes once in all, as an option. (It only ever comes
      // here: the ladder's last rung, its top reps, reps to spare and no heavier weight to move to,
      // which is when the weight is what holds it back.)
      if (now) {
        if (S.seen && S.seen.heavier != null) return null;
        (S.seen = S.seen || {}).heavier = day;
        return { line: { text: `${M().LADDERS[fam].name}: you're at the top with ${fmtNum(weights[weights.length - 1])} ${unit}. If you'd like more to work with, a ${next} ${unit} ${key === 'db' ? 'dumbbell' : 'kettlebell'} would do it`, why: `top level, ${because}`, buy: true } };
      }
      return { line: { text: `You maxed ${M().LADDERS[fam].name.toLowerCase()} with ${fmtNum(weights[weights.length - 1])} ${unit}. Next buy: ${next} ${unit} ${key === 'db' ? 'dumbbells' : 'kettlebell'}`, why: `top level, ${because}`, buy: true } };
    }
    return null;
  }
  function nextWeight(key, cur, unit) {
    const sizes = unit === 'kg'
      ? (key === 'db' ? [2, 3, 4, 5, 6, 8, 10, 12, 15, 17.5, 20, 22.5, 25] : [4, 6, 8, 10, 12, 14, 16, 20, 24, 28, 32])
      : (key === 'db' ? [5, 8, 10, 12, 15, 20, 25, 30, 35, 40, 45, 50] : [10, 15, 18, 20, 26, 35, 44, 53, 62, 70]);
    const factor = key === 'db' ? 1.4 : 1.75;
    return sizes.find((s) => s >= cur * factor) || sizes[sizes.length - 1];
  }

  // Weekly sets, adjusted per muscle once a week. More weekly sets build more muscle, with smaller
  // returns at the top (Schoenfeld et al. 2017; Pelland et al. 2026), and how much each person
  // tolerates varies, so the plan follows your own signals: a goal muscle that's progressing while
  // you recover well gets a set more (up to its cap); one that's going backwards while you're run
  // down (workouts rated too hard, very sore days) gets a set less (down to its floor). Muscles
  // that aren't goals stay at their maintenance dose. A big calorie deficit holds increases, since
  // a deficit blunts muscle gain (Murphy & Koehler 2022).
  function weeklyVolumeUpdate(S, day) {
    const lines = [];
    const cal = calendar(S, day);
    const prog = programFor(S.profile);
    let fresh = false;
    for (const [wsStr, w] of Object.entries(cal.weeks)) {
      const ws = Number(wsStr);
      if (ws + 6 >= day || (S.volWeeksDone || []).includes(ws)) continue;
      S.volWeeksDone = (S.volWeeksDone || []).concat(ws);
      fresh = true;
      if (w.phase.deload) continue;
      const logs = workoutLogs(S).filter((l) => l.day >= ws && l.day <= ws + 6 && isDone(l));
      if (!logs.length) continue;
      const hard = logs.filter((l) => l.checkin && l.checkin.rating === 'hard').length;
      let sore = 0;
      for (let d = ws; d <= ws + 6; d++) if (S.feel && S.feel[d] && S.feel[d].sore === 'very') sore++;
      const recovering = hard === 0 && sore < 2;
      const holdGrowth = !!(GH.food && GH.food.holdsVolume && GH.food.holdsVolume(S, ws));
      const up = [], down = [], held = [];
      for (const g of GROUPS) {
        const items = [];
        for (const l of logs) for (const it of l.items || []) if (it.group === g && it.kind === 'move' && it.sets && it.sets.length) items.push(it);
        if (!items.length) continue;
        const ups = items.filter((it) => it.outcome === 'up').length;
        const downs = items.filter((it) => it.outcome === 'down').length;
        // (1.15: eating little protein, weekly sets grow no further than 2 past where they started.)
        if (prog.tiers[g] <= 2 && w.allDone && recovering && !holdGrowth && ups > 0 && downs === 0 && prog.lowProtein && S.vol[g] >= prog.start[g] + 2) { held.push(g); continue; }
        if (prog.tiers[g] <= 2 && w.allDone && recovering && !holdGrowth && ups > 0 && downs === 0 && S.vol[g] < prog.cap[g]) up.push(g);
        else if (!recovering && downs > ups && S.vol[g] > prog.floor[g]) { S.vol[g]--; down.push(g); }
      }
      const grown = addsSets(S, up, day);
      for (const g of grown) S.vol[g]++;
      // (Said for the ones this week's sessions have more of than last week's had: in a lighter week, or
      // one whose sets went elsewhere, there's nothing to see.)
      const said = grown.length && from17(S, day) ? ((a, b) => grown.filter((g) => a[g] > b[g]))(weekHolds(S, weekStart(day), day), weekHolds(S, ws, day)) : grown;
      if (said.length) lines.push({ text: `${listNames(said)} +1 set a week`, why: 'progressing and recovering well' });
      if (down.length) lines.push({ text: `${listNames(down)} one set less a week`, why: 'going backwards while run down' });
      if (holdGrowth && !grown.length) lines.push({ text: 'Weekly sets held where they are', why: 'a big calorie deficit this week' });
      // (Said once: after that the sets just stay where they are.)
      if (held.length && !grown.length && !(S.seen && S.seen.eatsHold != null)) {
        (S.seen = S.seen || {}).eatsHold = day;
        lines.push({ text: 'Weekly sets held where they are', why: 'more sets don\'t make up for little protein' });
      }
    }
    if (fresh) logEats(S, day);
    return lines;
  }

  // 1.17: which of these groups a set more a week would really add one for: next week's plan worked out
  // with one more for each, and without. A full week has no room for it however well things go, and
  // "+1 set a week" then, as the app said most weeks, was nothing but words. (A normal week: what eases
  // one week in or off is over by the time the number counts.)
  function addsSets(S, groups, day, since) {
    const O = GH.optimizer;
    if (!groups.length || !from17(S, day) || !O || !O.weekPlan) return groups;
    const ws = weekStart(day) + 7;
    if (GH.customPlan && GH.customPlan.weekSessions(S, ws, [])) return []; // (a plan of their own has its own sets)
    const aims = (vol) => {
      const copy = Object.assign({}, S, { vol, planCache: null, active: null, prog: JSON.parse(JSON.stringify(S.prog || {})) });
      return O.weekPlan(copy, ws, { phase: { mult: 1, onramp: false, deload: false, idle: false } }).perGroup;
    };
    try {
      const was = aims(S.vol), now = aims(Object.assign({}, S.vol, ...groups.map((g) => ({ [g]: S.vol[g] + 1 }))));
      const out = groups.filter((g) => now[g].aim > was[g].aim);
      // (seen: the ones with more sets than the week it's about, since, had: that's what "+1 set" says
      // to someone.)
      const w = since != null ? calendar(S, day).weeks[since] : null;
      const had = w ? O.weekPlan(S, since, { phase: w.phase }).perGroup : null;
      out.seen = out.filter((g) => !had || now[g].aim > had[g].aim);
      return out;
    } catch (e) { return groups; }
  }

  // A week's sets by group: what's done as it was logged, and what's to come as it's planned now.
  function weekHolds(S, ws, day) {
    const out = Object.fromEntries(GROUPS.map((g) => [g, 0]));
    const cal = calendar(S, Math.min(ws + 6, day)), logs = workoutLogs(S).filter((l) => l.day >= ws && l.day <= ws + 6 && isDone(l));
    for (const l of logs) for (const it of l.items || []) if (it.kind === 'move' && out[it.group] != null) out[it.group] += new Set((it.sets || []).map((x) => x.set)).size;
    for (const x of cal.weeks[ws] ? cal.weeks[ws].sessions : []) {
      if (x.dropped || x.day == null || logs.some((l) => l.day === x.day || l.tpl === x.tpl)) continue;
      for (const it of buildSession(S, x.day, x.tpl, { cal, noReadiness: true }).items) if (out[it.group] != null && it.kind === 'move' && !it.skill) out[it.group] += it.sets;
    }
    return out;
  }

  // What the food log says about protein, for someone who hasn't answered (profile.eats.logged):
  // from the days of the last 14 logged in full (food tracking on, 1,000 kcal or more that day),
  // when there are 5 or more. Under 1 g per kg of body weight a day is low, under 1.2 some, else
  // most (Morton et al. 2018; Tagawa et al. 2020). Looked at once a week, with the weekly sets, so
  // a plan doesn't change from one day's log to the next. Returns { g, perKg, days } or null.
  function loggedProtein(S, day) {
    const F = GH.food;
    const kg = S.profile.weightKg;
    if (!F || !F.full || !F.totals || !F.full(S) || !(kg > 0)) return null;
    let n = 0, g = 0;
    for (let d = day - 14; d < day; d++) {
      const t = F.totals(S, d, true);
      if (t.kcal >= 1000) { n++; g += t.p + (S.protein[d] || []).reduce((a, b) => a + b, 0); }
    }
    return n >= 5 ? { g: Math.round(g / n), perKg: Math.round((g / n / kg) * 100) / 100, days: n } : null;
  }
  function logEats(S, day) {
    const p = S.profile;
    if (!p.eats || typeof p.eats !== 'object') p.eats = defaultProfile().eats;
    const l = loggedProtein(S, day);
    const next = !l ? null : l.perKg < 1 ? 'low' : l.perKg < 1.2 ? 'some' : 'most';
    if ((p.eats.logged || null) === next) return;
    if (next) p.eats.logged = next; else delete p.eats.logged;
  }

  // A daily steps target from your own normal: 10% above your 4-week median, in 500-step
  // increments, between 5,000 and 10,000 (8,000 from 60). Benefits in the big step studies level
  // off around 8,000-10,000 a day under 60 and 6,000-8,000 from 60 (Paluch et al. 2022).
  function stepsGoal(S, day) {
    const h = (S.health && S.health.days) || {};
    const v = [];
    for (let d = day - 28; d < day; d++) if (h[d] && h[d].steps != null) v.push(h[d].steps);
    const cap = S.profile.age >= 60 ? 8000 : 10000;
    if (v.length < 7) return { goal: Math.min(cap, 7000), usual: null, personal: false };
    const med = median(v);
    return { goal: Math.max(5000, Math.min(cap, Math.round((med * 1.1) / 500) * 500)), usual: Math.round(med), personal: true };
  }

  /* ================================================================== light days */
  function logLight(S, day, part, value) {
    let l = S.log.find((x) => x.type === 'light' && x.day === day);
    if (!l) { l = { type: 'light', day, walk: false, mobility: false }; S.log.push(l); }
    l[part] = value !== false;
    if (part === 'walk' && typeof value === 'string') l.walkSrc = value;
    return l;
  }
  // The minutes walked on a day by Health Connect's sessions (not ones this app saved there), put
  // together: two short walks are a walk, as WHO's 2020 guidelines count them.
  const walkedMin = (S, day) => (((S.health && S.health.days && S.health.days[day]) || {}).exercise || [])
    .reduce((a, e) => a + (e && !e.fromApp && e.minutes > 0 && (seatedPlan(S.profile) ? /walk|wheelchair/i : /walk/i).test(e.typeName || '') ? e.minutes : 0), 0);
  // Steps or a walking session from Health Connect can tick the walk (not one this app saved there).
  function autoWalk(S, day) {
    const h = S.health && S.health.days && S.health.days[day];
    if (!h) return false;
    // (1.17: most of the walk the day has, as for a walk that's the day's session. Ten minutes did for
    // half an hour until then.)
    const now = from17(S, day);
    const need = now && GH.kinds ? GH.kinds.walkEnough(lightPlan(S, day).walkMin) : 10;
    const walked = now ? walkedMin(S, day) >= need : (h.exercise || []).some((e) => /walk/i.test(e.typeName || '') && e.minutes >= 10 && !e.fromApp);
    let avg7 = 0, n = 0;
    for (let d = day - 7; d < day; d++) { const x = S.health.days[d]; if (x && x.steps != null) { avg7 += x.steps; n++; } }
    avg7 = n ? avg7 / n : 0;
    const stepsHit = h.steps != null && h.steps >= Math.max(3000, avg7 + 1200);
    if (walked || stepsHit) { const l = logLight(S, day, 'walk', walked ? 'health-walk' : 'health-steps'); return l; }
    return false;
  }

  /* ================================================================== weight + protein */
  function addWeight(S, day, kg, src) {
    S.weights = S.weights.filter((w) => !(w.day === day && w.src === src));
    S.weights.push({ day, kg: Math.round(kg * 100) / 100, src });
    S.weights.sort((a, b) => a.day - b.day);
  }
  function weightStats(S, day) {
    const w = S.weights.filter((x) => x.day <= day);
    const avg = (from, to) => { const v = w.filter((x) => x.day >= from && x.day <= to).map((x) => x.kg); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
    const avg7 = avg(day - 6, day);
    const prev7 = avg(day - 13, day - 7);
    const prev14 = avg(day - 20, day - 14);
    const last = w.length ? w[w.length - 1].kg : S.profile.weightKg || null;
    const rate = avg7 != null && prev7 != null ? (avg7 - prev7) / prev7 : null;
    const out = { avg7, prev7, last, current: avg7 || last, rate };
    const goal = S.profile.weightGoal || 'maintain';
    if (rate != null && rate < -0.01 && goal !== 'gain') { out.warn = 'Eat more: you\'re losing more than 1% a week'; out.why = 'weight trend'; }
    if (goal === 'gain' && avg7 != null && prev14 != null && avg7 <= prev14) { out.warn = 'Eat more: your weight hasn\'t moved up in two weeks'; out.why = 'weight trend'; }
    return out;
  }
  function proteinGoal(S, day) {
    const ws = weightStats(S, day);
    const kg = ws.current;
    if (!kg) return null;
    return Math.round((S.profile.protein.perLb || 0.8) * kg * LB_PER_KG);
  }
  // Quick protein adds, plus the protein in logged food when calorie tracking is on.
  function proteinToday(S, day) { return (S.protein[day] || []).reduce((a, b) => a + b, 0) + (GH.food && GH.food.proteinOn ? GH.food.proteinOn(S, day) : 0); }
  function addProtein(S, day, g) { (S.protein[day] = S.protein[day] || []).push(Math.round(g)); }
  function undoProtein(S, day) { if (S.protein[day] && S.protein[day].length) S.protein[day].pop(); }

  /* ================================================================== weekly summaries */
  function weeklySets(S, day) {
    const ws = weekStart(day);
    const out = {};
    // A week that's over keeps the sets it last had planned (src/optimizer.js, keptOf), while its
    // workouts stay as they were (weekLog): what was planned for it then, not what the state as it
    // is now would plan. What's done is counted from the log, as ever.
    const K = GH.optimizer && GH.optimizer.kept;
    const pastKey = K ? `sets|${ws}|${weekLog(S, ws)}` : null;
    const was = K && ws < K.thisWeek(S) ? K.get(S, 'sets', pastKey) : undefined;
    const frozen = !!was && GROUPS.every((g) => was[g] && Number.isFinite(was[g].target) && Number.isFinite(was[g].planned));
    if (frozen) for (const g of GROUPS) out[g] = { done: 0, target: was[g].target, planned: was[g].planned };
    const cal = frozen ? null : calendar(S, day);
    const week = cal && cal.weeks[ws];
    const mult = week ? week.phase.mult : 1;
    // The target is what the week's plan gives each group (src/optimizer.js: the weekly sets, more
    // when there's time for them, fewer when there isn't); a custom plan's week keeps the old one.
    const custom = week && GH.customPlan && week.sessions.some((s) => GH.customPlan.owns(s.tpl));
    const wp = !custom && GH.optimizer && GH.optimizer.weekPlan && week ? GH.optimizer.weekPlan(S, ws, { phase: week.phase }) : null;
    if (!frozen) for (const g of GROUPS) out[g] = { done: 0, target: wp && wp.perGroup[g] ? wp.perGroup[g].aim : Math.round(S.vol[g] * mult), planned: 0 };
    for (const l of workoutLogs(S)) {
      if (l.day < ws || l.day > ws + 6 || !l.checkedIn) continue;
      for (const it of l.items) {
        if (it.kind !== 'move' || !out[it.group]) continue;
        out[it.group].done += new Set(it.sets.map((x) => x.set)).size;
      }
    }
    if (week) {
      for (const s of week.sessions) {
        if (s.dropped || s.day == null) continue;
        const sess = buildSession(S, s.day, s.tpl, { cal, noReadiness: true });
        for (const it of sess.items) if (out[it.group] && it.kind !== 'kind') out[it.group].planned += it.sets;
      }
    }
    if (K && !frozen) {
      const keep = {};
      for (const g of GROUPS) keep[g] = { target: out[g].target, planned: out[g].planned };
      K.put(S, 'sets', [pastKey], keep, String(ws), ws);
    }
    return out;
  }
  // weeklySets(S, day) a piece at a time, for idle moments (src/insights.js): each next() does one
  // piece (the calendar, the week's plan, a session) and keeps it as weeklySets would, so the sums
  // at the end cost next to nothing. Worked out at once, a week's sets (last week's, the first time
  // they're asked for) held the page's thread 40 to 60 ms at 4x CPU. Nothing to do when they're kept.
  function* weeklySetsWork(S, day) {
    const ws = weekStart(day);
    const K = GH.optimizer && GH.optimizer.kept;
    if (K && ws < K.thisWeek(S) && K.get(S, 'sets', `sets|${ws}|${weekLog(S, ws)}`) !== undefined) return;
    const cal = calendar(S, day);
    yield;
    const week = cal.weeks[ws];
    if (!week) return;
    const custom = GH.customPlan && week.sessions.some((s) => GH.customPlan.owns(s.tpl));
    if (!custom && GH.optimizer && GH.optimizer.weekPlan) { GH.optimizer.weekPlan(S, ws, { phase: week.phase }); yield; }
    for (const s of week.sessions) {
      if (s.dropped || s.day == null) continue;
      buildSession(S, s.day, s.tpl, { cal, noReadiness: true });
      yield;
    }
    weeklySets(S, day);
  }
  // What Today works out for a day (the calendar, the day's plan and, on a workout day, the week's
  // plan and the session as Today builds it), a piece at a time, each kept as it would be. For
  // tomorrow, once a launch has settled (src/ui/core.js): the session is kept with the plan in the
  // state, so the next day's first launch finds it instead of working it out before its first frame.
  function* dayWork(S, day) {
    const cal = calendar(S, day);
    yield;
    const plan = todayPlan(S, day, cal);
    if (plan.type !== 'workout' || S.active) return;
    const ws = weekStart(day), week = cal.weeks[ws];
    const custom = GH.customPlan && GH.customPlan.owns(plan.tpl);
    if (week && !custom && GH.optimizer && GH.optimizer.weekPlan) { GH.optimizer.weekPlan(S, ws, { phase: week.phase }); yield; }
    buildSession(S, day, plan.tpl, { cal });
  }

  // Setting changes take effect from today; the replay uses the settings in force each week.
  // Workouts a week and the days they're on stay in step. Picking days sets the count (2 to 6: a
  // seventh is refused, one day stays for rest). A new count with days picked adds days where they
  // spread the week most evenly, or drops the last ones picked. { days, weekdays, note }; weekdays is
  // in the order picked, and [] means the default spread for the count.
  const MAX_DAYS = 6;
  function pickWeekday(days, picked, wd, on) {
    let list = (Array.isArray(picked) ? picked : []).filter((x, i, a) => x >= 0 && x <= 6 && a.indexOf(x) === i);
    if (on && !list.includes(wd)) {
      if (list.length >= MAX_DAYS) return { days: clampInt(days, 2, MAX_DAYS), weekdays: list, note: 'max' };
      list = list.concat([wd]);
    } else if (!on) list = list.filter((x) => x !== wd);
    return { days: list.length >= 2 ? list.length : clampInt(days, 2, MAX_DAYS), weekdays: list, note: list.length === 1 ? 'one' : null };
  }
  function setWorkoutDays(picked, n) {
    const days = clampInt(n, 2, MAX_DAYS);
    let list = (Array.isArray(picked) ? picked : []).filter((x, i, a) => x >= 0 && x <= 6 && a.indexOf(x) === i);
    if (!list.length) return { days, weekdays: [], note: null };
    while (list.length > days) list = list.slice(0, -1);
    while (list.length < days) {
      // The free day furthest (round the week) from the days already picked; the earliest on a tie.
      const gap = (d) => Math.min(...list.map((x) => { const g = Math.abs(d - x); return Math.min(g, 7 - g); }));
      const free = [0, 1, 2, 3, 4, 5, 6].filter((d) => !list.includes(d));
      list = list.concat([free.reduce((a, d) => (gap(d) > gap(a) ? d : a), free[0])]);
    }
    return { days, weekdays: list, note: null };
  }
  function updateSettings(S, day, patch) {
    // Days picked decide the count, whatever count came with them.
    if (Array.isArray(patch.weekdays) && patch.weekdays.length >= 2) {
      const w = [...new Set(patch.weekdays.filter((x) => x >= 0 && x <= 6))].sort((a, b) => a - b).slice(0, MAX_DAYS);
      patch = Object.assign({}, patch, { weekdays: w, days: w.length });
    }
    Object.assign(S.profile, patch);
    return scheduleSettings(S, day, { days: S.profile.days, weekdays: S.profile.weekdays, minutes: S.profile.minutes });
  }
  function moveSession(S, from, to, today) {
    if (to < today || from < today) return false;
    const cal = calendar(S, today);
    const w = cal.weeks[weekStart(from)];
    if (!w || weekStart(to) !== weekStart(from)) return false;
    if (w.sessions.some((x) => x.day === to && !x.dropped)) return false;
    if (!w.sessions.some((x) => x.day === from && !x.done && !x.dropped)) return false;
    S.events.push({ type: 'move', from, to, at: today });
    return true;
  }

  // Equipment changes: heavier weights drop those ladders two rungs.
  function setEquipment(S, eq, day) {
    const old = S.profile.equipment;
    const lines = [];
    // (The heaviest that isn't too heavy for the move: one they can't use yet changes nothing.)
    const maxOf = (k, e, m) => (e[k] && e[k].length ? heaviestFit(S, m, k, e[k]) : 0);
    S.profile.equipment = Object.assign({}, old, eq);
    for (const [fam, st] of Object.entries(S.prog)) {
      if (isGymFam(fam)) continue;
      const m = M().MOVES[st.rung];
      const key = m && M().loadFor(m, S.profile.equipment);
      if (key === 'db' || key === 'kb') {
        if (maxOf(key, S.profile.equipment, m) > maxOf(key, old, m)) {
          const list = rungs(S, fam, day, { place: 'home' });
          const at = Math.max(0, list.indexOf(st.rung) - 2);
          st.rung = list[at] || st.rung; st.reps = M().MOVES[st.rung].start; st.maxed = false;
          const ws = (S.profile.equipment[key] || []).slice().sort((a, b) => a - b);
          st.w = Math.max(0, ws.length - 1);
          lines.push({ text: `${M().LADDERS[fam].name} → ${M().MOVES[st.rung].name}`, why: 'heavier equipment' });
        }
      }
    }
    // Ladders that lost their current rung move to the nearest available one (home families; gym
    // families check their own equipment when they're used).
    for (const fam of Object.keys(M().LADDERS)) {
      if (isGymFam(fam)) continue;
      const list = rungs(S, fam, day, { place: 'home' });
      if (!list.length) continue;
      if (!S.prog[fam]) { S.prog[fam] = { rung: list[0], reps: M().MOVES[list[0]].start, w: 0, best: {}, short: 0, cooldown: 0 }; continue; }
      if (!list.includes(S.prog[fam].rung)) {
        const all = M().LADDERS[fam].rungs;
        const at = all.indexOf(S.prog[fam].rung);
        const id = list.filter((x) => all.indexOf(x) <= at).pop() || list[0];
        S.prog[fam].rung = id; S.prog[fam].reps = M().MOVES[id].start;
      }
    }
    return lines;
  }

  // "Update my answers": rebuild targets for new goals/experience but keep progress and history.
  function reprogram(S, profilePatch, day) {
    const before = programFor(S.profile);
    Object.assign(S.profile, profilePatch);
    const after = programFor(S.profile);
    for (const g of GROUPS) {
      if (after.tiers[g] !== before.tiers[g]) S.vol[g] = after.start[g];
      S.vol[g] = Math.max(after.floor[g], Math.min(after.cap[g], S.vol[g]));
    }
    if (profilePatch.equipment) setEquipment(S, profilePatch.equipment, day);
    if (profilePatch.gym) S.profile.gym = Object.assign(defaultGym(), profilePatch.gym);
    // Gym families whose current exercise is gone move to the first one that's still there.
    for (const fam of Object.keys(S.prog)) {
      if (!isGymFam(fam)) continue;
      const list = rungs(S, fam, day, { place: 'gym' });
      const st = S.prog[fam];
      if (list.length && !list.includes(st.rung)) { st.rung = list[0]; st.reps = M().MOVES[list[0]].start; }
    }
    return scheduleSettings(S, day, { days: S.profile.days, weekdays: S.profile.weekdays, minutes: S.profile.minutes });
  }

  function ladderLevel(S, fam, day) {
    const list = rungs(S, fam, day == null ? S.profile.startDay : day);
    const st = S.prog[fam];
    if (!st) return null;
    const at = list.indexOf(st.rung);
    return { level: at + 1, of: list.length, rung: st.rung, reps: st.reps, name: M().MOVES[st.rung].name };
  }

  GH.brain = {
    DAY_MS, dayOf, dayFromStr, dayStr, weekday, weekStart, fmtDay, fmtMin, GROUPS, GROUP_NAME, GOAL_GROUPS, JOINTS, LB_PER_KG, MUSCLE_GROUP, focusOf, pickWeekday, setWorkoutDays,
    defaultProfile, programFor, templateFor, templateTitle, newState, applyBaseline, rungs, filtersFor,
    calendar, weekOf, tally, todayPlan, askedOf, askDay, unaskDay, readiness, buildSession, estimate, steps, startWorkout, cancelWorkout, restoreWorkout, completeStep, currentTarget,
    minutesOf, clock, doneOf, setRir, amendLast, swapItem, swapOptions, finishWorkout, progress, levelUp, nextWeight, weeklyVolumeUpdate, recordTest, testDue,
    logLight, autoWalk, addWeight, weightStats, proteinGoal, proteinToday, addProtein, undoProtein, eatsOf, lowProtein, loggedProtein, logEats, weeklySets, weeklySetsWork, dayWork,
    updateSettings, scheduleSettings, settingsAt, moveSession, setEquipment, reprogram, ladderLevel, mobilityFlow, loadInfo, isDone, relink, median,
    defaultGym, GYM_PRESETS, DB_MAX_OPTIONS, convertDbMax, rangeFor, stepsGoal, outcomeOf, weekdaysFor, gymPreset, placeOf, setPlace, eqAt, eqFor, dbRack, snapLoad, suggestLoad, fmtLoad, loadChoices, setItemLoad, ensureProg, isGymFam, toUnit, fromUnit,
  };
  // For src/access.js, which builds balance and floor-practice slots like any other.
  Object.assign(GH.brain, { itemFor, famFor, restFor, tierOf, cooldownItems });
  // One-sided moves: both sides, the weaker first (the player, src/customplan.js and the tests).
  Object.assign(GH.brain, { isUni, sideKind, leadSide, weakSide, heldToFirst, retest, otherSide, sideSecs, switchSecs, mobilitySteps });
  // 1.16, for src/kinds.js and the screens: a week's sessions of every kind, a day's minutes, and
  // what a light day holds.
  Object.assign(GH.brain, { weekTemplate, budgetAt, lightPlan, kindsOn, stampOf });
  // For src/customplan.js: the weaker side's catch-up set in a plan of your own (1.15).
  Object.assign(GH.brain, { extraItem });
  // Reps left in the tank: each set's aim, and how an answer moves an exercise on (src/customplan.js,
  // src/coach.js and src/ai.js read answers with them too).
  Object.assign(GH.brain, { AIMS, effortFor, effortStep, effortWords, aimWords, RIR_NUM });
  // 1.15: whether a weight is light, right or heavy for the person on a move (for the plan, Why this
  // plan and the AI's plans).
  // (1.16.1: and the moves that aren't for them for now.)
  Object.assign(GH.brain, { weightFit, weak, oneArm, notFor, NOT_FOR });
  // 1.17: whether a day is planned with its sessions, and what they share with src/optimizer.js,
  // src/access.js, src/kinds.js and the screens.
  Object.assign(GH.brain, { walkedMin, seatedPlan, seatedWalk, from17, heavySets, heavyDay, comebackOf, keyOf, CIRCUIT, KNEES });
  // For src/optimizer.js, which plans the weeks and fits sessions to their time.
  Object.assign(GH.brain, {
    UNIT_GROUPS, UNIT_OF, COMPOUND, MAIN_LIFTS, HOME_COMPOUND, FAM_FOCUS, MERGE_MAX, SET_MAX,
    realize, slotsOfDay, slotsForUnit, warmupItems, mobilityIds, finisherItem, finisherFor, pairSupersets, unpair, secsPerSet,
    limitExercises, mergeSame, orderItems, musclesOf, trimTier, perSession, autoRest, tweaksOf, isPinned, supersetConflict: conflicts, setMax, exFor,
    weekSettings, weekInputs, templateOf, templateV1, legacyGroupSets, occurrences, legacyWeek, personal, stateStamp, opStamp, dayStamp, progStamp, planProfile, weekLog, freeze, op, inOp, opToken,
  });
})(typeof window !== 'undefined' ? window : globalThis);
