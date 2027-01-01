// Weights and moves that fit the person (1.16.1): no weight nobody their size could do a set with, no
// barbell or bar on the back for someone who has never trained or has balance trouble, nothing head
// down with balance trouble, no heavy bell round the head, no deep bends on careful knees. Each
// person is played for 12 weeks, every set done as asked, and everything they're given is looked at.
// What a weight or a move is allowed to be is written out here, not asked of the app.
import { before17, load, check, section, done } from './lib.mjs';

const GH = load('src/data/moves.js', 'src/data/moves-access.js', 'src/engine/pose.js', 'src/brain.js', 'src/access.js', 'src/store.js', 'src/customplan.js', 'src/planbuild.js', 'src/person.js');
const B = GH.brain, M = GH.moves.MOVES, C = GH.customPlan;
const MON = B.dayFromStr('2027-01-04');
const LB = B.LB_PER_KG;
const KIT = { db: [], kb: [], band: false, ball: false, ballLb: null, ballSlam: false, bar: false, chair: true, wall: true, towel: true, table: false, door: false };
const kit = (o) => Object.assign({}, KIT, o);
const person = (o, old) => (old ? (p, b, d) => before17(B, p, b, d) : B.newState)(Object.assign({ units: 'lb', days: 3, minutes: 30, age: 32, sex: 'female', weightKg: 62, goals: ['strength'], experience: 'never', recentActivity: 'none', equipment: kit({}) }, JSON.parse(JSON.stringify(o))), null, MON);
const gym = (name) => B.gymPreset(name, 'lb');
const GARAGE = Object.assign(B.defaultGym(), { bar: false, bb: true, rack: true, bench: true, dbMax: 0 });

// Plays `weeks` weeks: every set done as asked (or as do(item, set) says), 3 left every time.
// Returns each day's { week, kind, items, warmup, mobility, finisher } with what was given.
function play(S, weeks, o = {}) {
  const out = [];
  for (let d = MON; d < MON + weeks * 7; d++) {
    const week = Math.floor((d - MON) / 7) + 1;
    const plan = B.todayPlan(S, d);
    if (plan.type !== 'workout') {
      out.push({ week, kind: 'light', items: [], warmup: [], mobility: B.mobilityFlow(S, d), finisher: null });
      B.logLight(S, d, 'walk', true); B.logLight(S, d, 'mobility', true);
      continue;
    }
    const r = B.startWorkout(S, d, { now: d * B.DAY_MS + 17 * 3600000 });
    const s = r.session;
    out.push({ week, kind: s.kind || 'strength', items: s.items.concat(s.extras || []).map((it) => Object.assign({}, it)), warmup: s.warmup.slice(), mobility: (s.mobility || []).slice(), finisher: s.finisher });
    for (let g = 0; S.active && S.active.idx < S.active.steps.length && g < 900; g++) {
      const st = S.active.steps[S.active.idx];
      B.completeStep(S, st.kind === 'test' ? { value: 12 } : st.kind === 'set' && o.reps && !st.item.timed ? { reps: o.reps(st.item) } : {});
      if (st.askRir) B.setRir(S, st.item, '3');
    }
    B.finishWorkout(S, { rating: 'right', now: d * B.DAY_MS + 18 * 3600000 });
  }
  return out;
}
const all = (days) => days.flatMap((x) => x.items.map((it) => Object.assign({ week: x.week }, it)));
const everything = (days) => days.flatMap((x) => x.items.concat(x.warmup, x.mobility, x.finisher ? [x.finisher] : []).map((it) => ({ week: x.week, it, m: M[it.moveId] })));
const lbOf = (it) => (it.load && it.load.kg != null ? Math.round(it.load.kg * LB) : null);
const say = (x) => `w${x.week} ${x.name} ${x.sets}x${x.target}${lbOf(x) != null ? ` @${lbOf(x)} lb` : ''}`;
// The weeks where a push, a pull, legs or the core went untrained.
function gaps(days, weeks) {
  const bad = [];
  for (let w = 1; w <= weeks; w++) {
    const g = new Set(all(days).filter((x) => x.week === w).flatMap((x) => [x.group].concat(x.also || [])));
    for (const [what, of] of [['push', ['chest', 'shoulders', 'triceps']], ['pull', ['back', 'biceps']], ['legs', ['legs']], ['core', ['abs']]]) if (!of.some((x) => g.has(x))) bad.push(`w${w} no ${what}`);
  }
  return bad;
}

/* ------------------------------------------------------------------ weights */
section('Weights nobody could do');
{
  // The most of each lift this person is ever to be handed, in lb (per dumbbell).
  const over = (days, most) => all(days).filter((x) => { const k = Object.keys(most).find((re) => new RegExp(re).test(x.moveId)); return k && lbOf(x) > most[k]; }).map(say);
  const only50 = play(person({ weightKg: 60, goals: ['arms', 'legs'], equipment: kit({ db: [50] }) }), 12);
  const arms = { '^(curl|hammer)': 20, '^tri_': 20, '^raise': 12, '^rear_(fly|ytw)': 12, '^press_(db|1arm)': 25, '^row_': 35, '^chest_': 35, '^sq_goblet': 35 };
  check('a 60 kg woman new to training who owns 50 lb dumbbells never curls, raises, rows, presses or squats them', !over(only50, arms).length, over(only50, arms).slice(0, 8));
  check('and still has a push, a pull, legs and core every week', !gaps(only50, 12).length, gaps(only50, 12));
  const only25 = play(person({ weightKg: 55, goals: ['shoulders', 'arms'], experience: 'onoff', equipment: kit({ db: [25] }) }), 12);
  check('a 55 kg beginner with 25s never does lateral raises or curls with them', !over(only25, arms).length && !gaps(only25, 12).length, over(only25, arms).slice(0, 8).concat(gaps(only25, 12)));
  for (const [who, o] of [['65 kg woman', { weightKg: 65 }], ['75 kg man', { sex: 'male', weightKg: 75 }]]) {
    const days = play(person(Object.assign({ goals: ['shoulders', 'back'], experience: 'onoff', equipment: kit({ db: [5, 30] }) }, o)), 12);
    const raises = all(days).filter((x) => /^raise/.test(x.moveId) && lbOf(x) > 5);
    check(`a ${who} with 5s and 30s never jumps to 30 lb raises in 12 weeks, and trains shoulders in all of them`, !raises.length && new Set(all(days).filter((x) => x.group === 'shoulders').map((x) => x.week)).size === 12, raises.slice(0, 6).map(say));
  }
  const bell = play(person({ weightKg: 70, goals: ['strength'], equipment: kit({ kb: [53] }) }), 12);
  check('a beginner with one 53 lb kettlebell isn\'t given it overhead, to row or to squat with in week 1', !over(bell.filter((x) => x.week === 1), arms).length && !gaps(bell, 12).length, over(bell.filter((x) => x.week === 1), arms).concat(gaps(bell, 12)));
  const chair = play(person({ sex: 'male', weightKg: 72, age: 45, conditions: ['seated'], goals: ['arms', 'shoulders'], equipment: kit({ db: [30] }) }), 12);
  const seated = { '^cu_seat': 25, '^tr_seat': 25, '^sh_seat_raise': 15, '^curl': 25 };
  check('nor do the seated ladders hand over one that\'s too heavy', !over(chair, seated).length && !gaps(chair, 12).length, over(chair, seated).slice(0, 6));
}

section('Moving up, and coming back down');
{
  // A ladder standing at the top of its range, asked what comes next.
  const at = (o, fam, rung, w) => { const S = person(o); S.prog[fam] = { rung, reps: 20, w: w || 0, best: {}, short: 0, cooldown: 0, maxed: false }; return S; };
  {
    const S = at({ sex: 'male', weightKg: 75, equipment: kit({ db: [5, 30] }) }, 'raise', 'raise');
    const up = B.levelUp(S, 'raise', MON);
    check('at the top of 5 lb raises with a 30 next, the harder version comes, still at 5 lb', S.prog.raise.rung !== 'raise' && S.prog.raise.w === 0 && !/30/.test(up && up.line.text), [S.prog.raise, up && up.line]);
  }
  {
    const S = at({ sex: 'male', weightKg: 75, equipment: kit({ db: [8, 10] }) }, 'raise', 'raise');
    B.levelUp(S, 'raise', MON);
    check('a next weight that fits still comes first', S.prog.raise.rung === 'raise' && S.prog.raise.w === 1, S.prog.raise);
  }
  {
    // Shown they can: 20 reps at 10 lb, and more, opens 15 lb to a small beginner.
    const S = at({ weightKg: 60, experience: 'onoff', equipment: kit({ db: [10, 15] }) }, 'curl', 'curl_std');
    const sets = (kg, n) => [{ set: 0, side: null, amount: n, target: n, load: kg }, { set: 1, side: null, amount: n, target: n, load: kg }];
    const was = B.levelUp(JSON.parse(JSON.stringify(S)), 'curl', MON);
    S.log.push({ type: 'workout', day: MON, checkedIn: true, pct: 1, items: [{ moveId: 'curl_std', fam: 'curl', kind: 'move', group: 'biceps', rir: '3', sets: sets(10 / LB, 20) }] });
    B.levelUp(S, 'curl', MON + 2);
    check('a weight past the estimate opens once they\'ve shown they\'re that strong', !/15 lb/.test(was && was.line ? was.line.text : '') && S.prog.curl.rung === 'curl_std' && S.prog.curl.w === 1, [was && was.line, S.prog.curl]);
  }
  {
    // A weight they train with is theirs to keep, whatever the estimate says.
    const S = person({ weightKg: 55, goals: ['arms'], experience: 'onoff', equipment: kit({ db: [10] }) });
    S.prog.curl = { rung: 'curl_std', reps: 12, w: 0, best: {}, short: 0, cooldown: 0 };
    for (const d of [MON, MON + 2]) S.log.push({ type: 'workout', day: d, tpl: 0, checkedIn: true, pct: 1, items: [{ moveId: 'curl_std', fam: 'curl', kind: 'move', group: 'biceps', rir: '12', sets: [0, 1, 2].map((set) => ({ set, side: null, amount: 12, target: 12, load: 10 / LB })) }] });
    check('someone who does sets of 12 with a weight keeps it', B.rungs(S, 'curl', MON + 4).includes('curl_std'), B.rungs(S, 'curl', MON + 4));
  }
  {
    // Two sessions under the range: a lighter weight, then an easier move.
    const S = person({ sex: 'male', weightKg: 80, experience: '1to3', goals: ['back'], equipment: kit({ db: [15, 20, 25] }) });
    S.prog.row = { rung: 'row_slow', reps: 12, w: 2, best: {}, short: 0, cooldown: 0 };
    const miss = () => B.progress(S, { fam: 'row', moveId: 'row_slow', kind: 'move', target: S.prog.row.reps, rir: '0', aim: '13', uni: false, timed: false, sets: [0, 1, 2].map((set) => ({ set, side: null, amount: 5, target: S.prog.row.reps })) }, false, MON);
    miss();
    const r = miss();
    check('two sessions under the range step the weight down first: the same row at 20 lb', S.prog.row.rung === 'row_slow' && S.prog.row.w === 1 && /20 lb/.test(r.line.text), [S.prog.row, r.line]);
    miss(); miss();
    check('then to 15', S.prog.row.rung === 'row_slow' && S.prog.row.w === 0, S.prog.row);
    miss(); miss();
    check('and only then to an easier row', S.prog.row.rung !== 'row_slow', S.prog.row);
  }
  {
    // A state 1.16.0 left on a weight that's too heavy: the next session is at the one that isn't.
    const S = person({ weightKg: 65, goals: ['shoulders', 'back'], experience: 'onoff', equipment: kit({ db: [5, 30] }) });
    S.prog.raise = { rung: 'raise', reps: 10, w: 1, best: { raise: 20 }, short: 1, cooldown: 0, maxed: false };
    S.prog.press = { rung: 'press_db', reps: 8, w: 1, best: {}, short: 0, cooldown: 0, maxed: false };
    check('a saved ladder standing on 30 lb raises and presses is given 5 lb at once', B.loadInfo(S, M.raise, MON, 'raise').value === 5 && B.loadInfo(S, M.press_db, MON, 'press').value === 5, [B.loadInfo(S, M.raise, MON, 'raise'), B.loadInfo(S, M.press_db, MON, 'press')]);
    const T = person({ weightKg: 60, goals: ['arms'], equipment: kit({ db: [50] }) });
    T.prog.curl = { rung: 'curl_std', reps: 8, w: 0, best: {}, short: 1, cooldown: 0, maxed: false };
    play(T, 1);
    check('and one with nothing lighter moves onto the curl it can do, and on from there', T.prog.curl.rung === 'curl_towel' && T.prog.curl.reps > M.curl_towel.start, T.prog.curl);
  }
  {
    const S = person({ sex: 'male', weightKg: 80, experience: '1to3', equipment: kit({ db: [10] }) });
    const before = JSON.stringify(S.prog.curl);
    B.setEquipment(S, kit({ db: [10, 80] }), MON);
    check('buying a weight that\'s out of reach for a move leaves that ladder where it was', JSON.stringify(S.prog.curl) === before, [before, S.prog.curl]);
  }
}

section('People whose weights fit keep the plan they had');
{
  // Week 1 and week 12 as 1.16.0 gave them, every set done as asked.
  const line = (days, w) => days.filter((x) => x.week === w && x.items.length).map((x) => x.items.map((it) => `${it.moveId} ${it.sets}x${it.target}${lbOf(it) != null ? `@${lbOf(it)}` : ''}`).join(', '));
  const KEPT = {
    'an 82 kg man with a few years and dumbbells from 15 to 50 lb': [{ sex: 'male', weightKg: 82, experience: '1to3', recentActivity: 'most', goals: ['chest', 'back'], days: 4, minutes: 40, equipment: kit({ db: [15, 20, 25, 30, 35, 40, 50], bar: true }) }, {}],
    'a 42-year-old at a full gym for years': [{ age: 42, sex: 'male', weightKg: 88, where: 'gym', gym: gym('full'), experience: '3plus', recentActivity: 'most', goals: ['strength', 'legs'], days: 4, minutes: 60 }, {}],
    'a 35-year-old on and off at a full gym': [{ age: 35, sex: 'male', weightKg: 80, where: 'gym', gym: gym('full'), experience: 'onoff', goals: ['chest', 'legs'], days: 4, minutes: 45 }, {}],
    'someone with no kit': [{ age: 26, sex: 'male', weightKg: 74, goals: ['abs', 'chest'] }, {}],
  };
  const WANT = {
    'an 82 kg man with a few years and dumbbells from 15 to 50 lb': {
      1: [
        'push_std 3x8, row_db 2x14@40, chest_press 2x14@35, pull_neg 3x3, curl_std 3x12@20, tri_oh 2x12@25, press_db 2x10@25',
        'sq_split 3x10, abl_kb 2x12@20',
        'chest_press 2x16@35, pull_neg 2x4, push_std 2x9, row_db 2x16@40, curl_hammer 2x14@20, tri_close_knee 3x8, raise 2x14@15',
        'hg_rdl 2x10@15, ab_revcrunch 3x10',
      ],
      12: [
        'push_decline 4x15, row_slow 3x14@40, chest_press_slow 4x20@40, pull_slow 3x10, rear_fly 2x18@15, curl_std 2x18@25',
        'push_archer 2x4, sq_lunge 4x18, side_carry 3x55@50',
        'chest_press_slow 4x10@50, pull_slow 4x10, push_archer 4x6, row_slow 4x16@40, tri_diamond 3x9, raise 2x18@20',
        'pull_slow 2x10, press_db 2x16@30, hg_rdl 4x11@20, tri_oh 3x18@30, curl_std 4x20@25, rot_russian 3x20',
      ],
    },
    'a 42-year-old at a full gym for years': {
      1: [
        'bench_bb 4x8@95, pulldown 4x8@90, incline_db 3x8@25, row_cable 3x8@80, curl_bb 4x10@45, pushdown_cable 4x12@45, curl_towel 3x20, tri_dip 3x8',
        'squat_bb 3x8@105, ohp_db 3x8@25, rdl_bb 3x8@115, raise_cable 3x12@10, calf_smith 2x12@115, press_pike 2x6, cable_crunch 3x12@70',
        'squat_bb 2x4@110, curl_towel 4x25, tri_dip 4x9, curl_bb 3x11@45, pushdown_cable 3x13@45, abl_crunch 3x12',
        'rdl_bb 3x4@120, incline_db 4x9@25, squat_bb 3x5@110, bench_bb 3x4@100, calf_smith 2x14@115, row_cable 4x4@85, pulldown 3x4@100',
      ],
      12: [
        'sq_goblet 2x6@55, tri_diamond 3x15, bench_db 4x7@45, pull_up 4x5, incline_db 3x12@35, row_bb 3x7@85, curl_bb 4x12@55, oh_ext_cable 3x16@40',
        'sq_goblet 3x7@55, ohp_db 3x7@35, rdl_db 3x8@40, raise_cable 3x12@15, calf_db 2x16@35, press_pike_decline 2x5, curl_bb 2x13@55, ab_legraise 3x14',
        'sq_goblet 2x8@55, curl_slow 3x16@5, tri_oh1 3x8@5, curl_bb 3x14@55, oh_ext_cable 3x18@40, curl_hammer_slow 2x12@5, tri_diamond 2x8, side_plank 3x30',
        'rdl_db 3x4@45, incline_db 4x6@40, sq_goblet 3x4@60, bench_db 3x8@45, calf_db 2x18@35, row_bb 4x8@85, pull_up 3x6',
      ],
    },
    'a 35-year-old on and off at a full gym': {
      1: [
        'bench_bb 3x8@55, pulldown 2x8@60, curl_bb 3x10@30',
        'bench_bb 2x9@55, squat_bb 3x8@65',
        'incline_db 2x8@15, row_cable 2x8@50, tri_dip_bent 3x8, raise_cable 2x12@5',
        'rdl_bb 3x8@70, abl_crunch 3x12',
      ],
      12: [
        'bench_bb 4x8@80, pulldown 3x10@80, incline_db 4x6@40, curl_bb 3x13@35, curl_hammer 2x16@5, pushdown_cable 2x12@35, ohp_db 3x11@20',
        'squat_bb 3x6@90, rdl_bb 3x6@95, calf_press 2x10@90, ab_revcrunch 3x10',
        'incline_db 3x8@40, row_bb 3x11@50, bench_bb 3x10@80, pulldown 2x11@80, fly_cable 2x12@20, tri_oh_slow 3x14@5, raise_cable 1x20@5',
        'rdl_bb 3x8@95, squat_bb 3x8@90, calf_press 2x12@90, side_knee 2x35',
      ],
    },
    'someone with no kit': {
      1: [
        'push_incline 2x10, curl_towel 3x20, tri_dip_bent 3x8, abl_crunch 2x12',
        'push_incline 2x12, row_door 2x10, sq_split 3x10, ab_revcrunch 2x10',
        'push_incline 1x15, row_door 2x12, press_pike_incline 2x8, abl_crunch 1x15',
      ],
      12: [
        'push_archer 4x10, curl_towel 2x45, tri_dip 2x18, abl_crunch 3x20',
        'push_archer 4x10, row_door_slow 2x16, sq_lunge 2x18, ab_hollow 3x45',
        'push_archer 4x10, row_door_slow 2x16, press_pike 2x12, abl_crunch 3x20',
      ],
    },
  };
  for (const [who, [o]] of Object.entries(KEPT)) {
    // (As 1.16.1 had them, for someone it set up: 1.17's sessions start the Monday after the update.)
    const days = play(person(o, true), 12);
    const got = { 1: line(days, 1), 12: line(days, 12) };
    if (process.argv.includes('--keep')) { console.log(JSON.stringify(who) + ': ' + JSON.stringify(got) + ','); continue; }
    check(`${who}: weeks 1 and 12 are the ones 1.16.0 planned`, JSON.stringify(got) === JSON.stringify(WANT[who]), got);
  }
}

/* ------------------------------------------------------------------ moves */
section('Balance trouble');
{
  const BACK = ['squat_bb', 'squat_smith', 'calf_smith'];
  for (const [who, o] of [
    ['72, never trained, a full gym', { age: 72, weightKg: 66, where: 'gym', gym: gym('full'), goals: ['strength', 'legs'] }],
    ['45, a few years, a full gym', { age: 45, sex: 'male', weightKg: 80, where: 'gym', gym: gym('full'), experience: '1to3', goals: ['legs', 'shoulders'], minutes: 45 }],
    ['68, at home with no kit', { age: 68, sex: 'male', weightKg: 77, goals: ['strength', 'shoulders'] }],
  ]) {
    const days = play(person(Object.assign({ conditions: ['balance'] }, o)), 12);
    const bad = everything(days).filter((x) => x.m && (BACK.includes(x.it.moveId) || x.m.headDown)).map((x) => `w${x.week} ${x.m.name}`);
    check(`${who}: no bar on the back and nothing head down, in any set, warm-up, stretch or light day`, !bad.length, bad.slice(0, 8));
    check(`${who}: a push, a pull, legs and core every week`, !gaps(days, 12).length, gaps(days, 12));
  }
  const p = { age: 45, conditions: ['balance'] };
  check('the Moves tab says why', GH.access.why(p, M.squat_bb) === 'A bar on your back' && GH.access.why(p, M.press_pike) === 'Head below your heart' && !GH.access.why({ age: 45 }, M.squat_bb), [GH.access.why(p, M.squat_bb), GH.access.why(p, M.press_pike)]);
  // A state saved on a barbell squat, done for weeks: it moves onto the leg press and on from there.
  const S = person({ age: 60, where: 'gym', gym: gym('full'), experience: 'onoff', goals: ['legs'], conditions: ['balance'] });
  S.prog.squatG = { rung: 'squat_bb', reps: 8, best: {}, loads: { squat_bb: 40 }, e1rm: { squat_bb: { best: 52, last: 52, day: MON - 3, hist: [1, 2, 3, 4, 5].map((n) => [MON - 3 * n, 50]) } }, short: 0, cooldown: 0, flat: 0, gym: true };
  const days = play(S, 2);
  check('someone already on barbell squats moves to the leg press, and progresses there', !all(days).some((x) => x.moveId === 'squat_bb') && /^leg_press/.test(S.prog.squatG.rung) && Object.keys(S.prog.squatG.loads).some((id) => /^leg_press/.test(id)), S.prog.squatG);
}

section('Never trained, at a gym');
{
  const bar = (x) => x.it.load && (x.it.load.key === 'bb' || x.it.load.key === 'ez') || ['squat_bb', 'squat_smith', 'calf_smith'].includes(x.it.moveId);
  for (const [who, o] of [
    ['72', { age: 72, sex: 'male', weightKg: 80, goals: ['strength'] }],
    ['30', { age: 30, sex: 'male', weightKg: 78, goals: ['chest', 'arms'], days: 4, minutes: 45 }],
    ['28, a basic gym', { age: 28, goals: ['legs', 'back'], minutes: 45, gym: gym('basic') }],
  ]) {
    const S = person(Object.assign({ where: 'gym', gym: gym('full') }, o));
    const days = play(S, 11);
    const bad = everything(days).filter(bar).map((x) => `w${x.week} ${x.m.name}`);
    check(`${who}: machines, dumbbells and the leg press, no barbell, for the first 11 weeks`, !bad.length && !gaps(days, 11).length, bad.slice(0, 6).concat(gaps(days, 11)));
    const w1 = all(days).filter((x) => x.week === 1 && x.group === 'legs').map((x) => x.moveId);
    check(`${who}: week 1's legs start on ${w1.join(' and ')}`, w1.some((id) => /^(leg_press|sq_goblet)/.test(id)), w1);
  }
  {
    const S = person({ where: 'gym', gym: gym('full'), sex: 'male', weightKg: 78, goals: ['strength'] });
    play(S, 12);
    check('barbells open after 12 weeks of training', B.rungs(S, 'pressG', MON + 84).includes('bench_bb') && B.rungs(S, 'squatG', MON + 84).includes('squat_bb') && !B.rungs(person({ where: 'gym', gym: gym('full') }), 'pressG', MON).includes('bench_bb'), B.rungs(S, 'pressG', MON + 84));
  }
  {
    const days = play(person({ age: 40, sex: 'male', weightKg: 84, where: 'gym', gym: GARAGE, goals: ['strength'], minutes: 40 }), 11);
    const w1 = all(days).filter((x) => x.week === 1 && x.load && x.load.key === 'bb');
    check('a gym with only a barbell: they learn on it, starting with the empty bar, but not with it on their back', w1.length > 2 && w1.every((x) => lbOf(x) === 45) && !all(days).some((x) => x.moveId === 'squat_bb'), w1.map(say));
    check('with squats of their own in its place, every week', [1, 4, 8, 11].every((w) => all(days).some((x) => x.week === w && M[x.moveId].family === 'squat')), all(days).filter((x) => x.group === 'legs').map(say).slice(0, 12));
  }
  {
    // Saved by 1.16.0: on the barbell squat but not done yet, and one who has done it for weeks.
    const S = person({ where: 'gym', gym: gym('full') }), T = person({ where: 'gym', gym: gym('full') });
    S.prog.squatG = { rung: 'squat_bb', reps: 8, best: {}, loads: {}, e1rm: {}, short: 0, cooldown: 0, flat: 0, gym: true };
    T.prog.squatG = { rung: 'squat_bb', reps: 8, best: {}, loads: { squat_bb: 40 }, e1rm: { squat_bb: { best: 52, last: 52, day: MON - 3, hist: [1, 2, 3, 4].map((n) => [MON - 3 * n, 50]) } }, short: 0, cooldown: 0, flat: 0, gym: true };
    play(S, 1);
    check('a saved plan that hadn\'t started its barbell squats yet starts on the leg press, the ladder with it', S.prog.squatG.rung === 'leg_press' && !B.rungs(S, 'squatG', MON + 7).includes('squat_bb'), S.prog.squatG);
    check('one who has done them four times or more keeps them', B.rungs(T, 'squatG', MON).includes('squat_bb'), B.rungs(T, 'squatG', MON));
  }
  {
    const S = person({ weightKg: 60, experience: 'onoff', where: 'gym', gym: GARAGE, goals: ['arms'] });
    check('a bar that\'s too heavy empty isn\'t given: no 45 lb curls for a 60 kg beginner', !B.rungs(S, 'curlG', MON).includes('curl_bb') && B.rungs(S, 'hingeG', MON).includes('rdl_bb'), [B.rungs(S, 'curlG', MON), B.rungs(S, 'hingeG', MON)]);
  }
  {
    // From 60 the leg press is done fast, so the fast one has to move on too.
    const S = person({ age: 66, sex: 'male', weightKg: 80, where: 'gym', gym: gym('full'), goals: ['legs'] });
    const press = all(play(S, 6)).filter((x) => x.moveId === 'leg_press_power').map(lbOf);
    check('a leg press done fast from 60 gets heavier over the weeks', press.length > 4 && press[press.length - 1] > press[0], press);
  }
}

section('The kettlebell halo');
{
  const halo = (o) => everything(play(person(o), 1)).find((x) => x.it.moveId === 'wu_halo') || null;
  check('not with a 53 lb bell at 70 kg, nor an 18 lb one at 62', !halo({ weightKg: 70, equipment: kit({ kb: [53] }) }) && !halo({ equipment: kit({ kb: [18, 35] }) }), [halo({ weightKg: 70, equipment: kit({ kb: [53] }) })]);
  const ok = halo({ weightKg: 70, equipment: kit({ kb: [15, 53] }) });
  check('with a bell of about a tenth of body weight or less, it still leads, on the lightest', ok && lbOf(ok.it) === 15, ok && ok.it);
  const S = person({ weightKg: 70, equipment: kit({ kb: [53] }) });
  const plan = C.add(S, { name: 'Mine', days: [{ title: 'A', items: [{ move: 'push_std', sets: 2, reps: 8 }] }] }).plan;
  check('nor in the warm-up of a plan of their own', !C.buildSession(S, MON, `c:${plan.id}:0`, { cal: B.calendar(S, MON) }).warmup.some((w) => w.moveId === 'wu_halo'));
}

section('Careful knees');
{
  const DEEP = Object.values(M).filter((m) => m.deep && !/^leg_press/.test(m.id)).map((m) => m.id);
  for (const [who, o] of [
    ['at home with dumbbells', { age: 38, experience: 'onoff', goals: ['legs', 'mobility'], equipment: kit({ db: [10, 15, 20, 25] }) }],
    ['a basic gym, no leg press', { age: 33, experience: '1to3', where: 'gym', gym: gym('basic'), goals: ['legs', 'shoulders'], minutes: 45 }],
    ['a full gym for years', { age: 45, sex: 'male', weightKg: 86, experience: '3plus', recentActivity: 'most', where: 'gym', gym: gym('full'), goals: ['legs', 'chest'], days: 4, minutes: 50 }],
    ['intervals and walks', { age: 40, experience: 'onoff', goals: ['fat'], likes: ['circuits'], breath: 'bursts', blocker: 'bored', sure: 'very', equipment: kit({ db: [10] }) }],
  ]) {
    const days = play(person(Object.assign({ careful: ['knee'] }, o)), 12);
    const bad = everything(days).filter((x) => DEEP.includes(x.it.moveId)).map((x) => `w${x.week} ${x.m.name}`);
    check(`${who}: no deep squats, lunges or deep squat holds, in any set, stretch or light day`, !bad.length, [...new Set(bad)].slice(0, 8));
    const knee = [1, 4, 8, 12].filter((w) => !all(days).some((x) => x.week === w && (M[x.moveId].muscles || [])[0] === 'quads') && !days.some((x) => x.week === w && x.items.some((it) => it.kind === 'kind' && (M[it.moveId].muscles || [])[0] === 'quads')));
    check(`${who}: legs every week, with an easier squat or the leg press among them`, !gaps(days, 12).filter((g) => /legs/.test(g)).length && !knee.length, gaps(days, 12).concat(knee));
  }
  const S = person({ careful: ['knee'], experience: 'onoff', goals: ['legs'], lead: { arm: null, leg: 'R' } });
  check('a weaker leg gets no extra set where nothing works it on its own', !B.extraItem(S, 'squat', 'leg', MON), B.extraItem(S, 'squat', 'leg', MON));
  const plan = C.add(S, { name: 'Mine', days: [{ title: 'A', items: [{ move: 'sq_split', sets: 2, reps: 8 }] }] }).plan;
  check('a plan of their own keeps what they put in it', C.buildSession(S, MON, `c:${plan.id}:0`, { cal: B.calendar(S, MON) }).items.some((it) => it.moveId === 'sq_split'));
}

section('Plans the app builds for them');
{
  const picks = (S) => { const w = C.wishes(S, ''); const plan = C.generate(S, MON, w); return new Set(plan.days.flatMap((d) => d.items.map((it) => it.move)).concat(C.allowedMoves(S, MON, w, plan))); };
  const S = person({ weightKg: 60, goals: ['arms', 'legs'], equipment: kit({ db: [50] }) });
  const heavy = ['curl_std', 'curl_hammer', 'raise', 'press_db', 'row_db', 'tri_oh', 'sq_goblet'].filter((id) => picks(S).has(id));
  check('a built plan, and what a model may put in one, holds nothing too heavy for them', !heavy.length, heavy);
  const T = person({ weightKg: 55, goals: ['arms'], experience: 'onoff', equipment: kit({ db: [10] }) });
  T.prog.curl = { rung: 'curl_std', reps: 12, w: 0, best: {}, short: 0, cooldown: 0 };
  T.log.push({ type: 'workout', day: MON - 2, tpl: 0, checkedIn: true, pct: 1, items: [{ moveId: 'curl_std', fam: 'curl', kind: 'move', group: 'biceps', rir: '12', sets: [0, 1, 2].map((set) => ({ set, side: null, amount: 12, target: 12, load: 10 / LB })) }] });
  check('and keeps what they\'ve shown they can lift', picks(T).has('curl_std'), [...picks(T)].slice(0, 20));
  const G0 = person({ where: 'gym', gym: gym('full') });
  const bars = [...picks(G0)].filter((id) => /_bb$|_ez$|^(squat|calf)_smith$|^cg_bench$/.test(id));
  check('no barbell in one for someone who has never trained', !bars.length, bars);
}

section('True words about the weights');
{
  const fact = (o) => { const S = person(o); const f = GH.optimizer.personalFacts ? GH.optimizer.personalFacts(S, MON) : []; return (f.find((x) => x.id === 'kit') || {}).text || ''; };
  const heavy = fact({ weightKg: 60, goals: ['arms', 'legs'], equipment: kit({ db: [50] }) });
  check('Why this plan says what a weight is too heavy for', /too heavy for curls, raises and rows for now/.test(heavy) && !/right for curls/.test(heavy), heavy);
  const two = fact({ weightKg: 65, goals: ['arms'], experience: 'onoff', equipment: kit({ db: [5, 30] }) });
  check('and never calls the heaviest right for a move done with a lighter one', !/30 lb dumbbell\. At 143 lb it's right for[^.]*(curls|raises)/.test(two), two);
  const S = person({ weightKg: 60, equipment: kit({ db: [5, 50] }) });
  check('the coach\'s line judges the heaviest weight they own', GH.person.loadFeel(S, 'curl').feel === 'heavy' && GH.person.loadFeel(S, 'curl').top === 50, GH.person.loadFeel(S, 'curl'));
}

done();
