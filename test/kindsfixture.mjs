// What 1.15 planned for eleven people, for test/kinds.mjs: two weeks done day by day, the third
// begun (Monday and Tuesday), then the week under way and the next two weeks as planned, with each
// light day's walk minutes and flow. V115 was made by running run() below on 1.15.0 (commit b1bbb6f)
// before the kinds engine existed; test/kinds.mjs runs the same function on today's engine. A state
// saved before 1.16 has no S.kindsFrom and must plan exactly this until its person answers "How you
// like to train"; one that answers on Wednesday keeps the weeks before next Monday as they were.
// (One thing in it is 1.16.1's: muscle4x45's 35 lb bell is a fifth of his weight, too heavy to pass
// round his head, so arm circles lead his warm-ups where the kettlebell halo did. Safety rules apply
// at once, to every week.)

import { before17 } from './lib.mjs';

export const HOME = { db: [], kb: [], ball: false, ballLb: null, ballSlam: false, band: false, bar: false, chair: true, wall: true, towel: true, table: false, door: false };
export const PEOPLE = {
  fat3x20: { sex: 'female', weightKg: 74, goals: ['fat'], experience: 'never', days: 3, minutes: 20, equipment: HOME },
  fit4x30: { sex: 'male', weightKg: 80, goals: ['endurance', 'legs'], experience: '1to3', recentActivity: 'some', days: 4, minutes: 30, equipment: Object.assign({}, HOME, { db: [10, 20], band: true }) },
  move68: { age: 68, sex: 'female', weightKg: 66, goals: ['mobility'], experience: 'onoff', days: 3, minutes: 25, equipment: HOME },
  bp52: { age: 52, sex: 'male', weightKg: 90, goals: ['endurance'], experience: 'onoff', days: 3, minutes: 30, conditions: ['bp'], equipment: Object.assign({}, HOME, { db: [15] }) },
  muscle4x45: { sex: 'male', weightKg: 82, goals: ['chest', 'arms'], experience: '1to3', recentActivity: 'some', days: 4, minutes: 45, equipment: Object.assign({}, HOME, { db: [10, 20, 30], kb: [35], band: true, door: true, bar: true, table: true }) },
  tiny2x10: { sex: 'female', weightKg: 60, goals: ['consistency'], experience: 'never', days: 2, minutes: 10, equipment: HOME },
  strong5x60: { sex: 'male', weightKg: 85, goals: ['strength', 'fat'], experience: '3plus', recentActivity: 'regular', days: 5, minutes: 60, equipment: Object.assign({}, HOME, { db: [20, 30, 40], bar: true }) },
  diabetes61: { age: 61, sex: 'male', weightKg: 95, goals: ['fat'], experience: 'onoff', days: 4, minutes: 30, conditions: ['diabetes'], retinopathy: 'no', equipment: Object.assign({}, HOME, { db: [10] }) },
  norest: { sex: 'male', weightKg: 70, goals: ['endurance', 'mobility'], experience: 'lt1', recentActivity: 'some', days: 6, minutes: 15, lightDays: false, equipment: HOME },
  // The owner-like profile test/optimizer.mjs guards: abs and bigger arms, at home, one 10 lb dumbbell.
  owner: { sex: 'male', weightKg: 68, heightCm: 183, goals: ['abs', 'arms'], experience: 'never', days: 3, minutes: 20, lead: { arm: 'L' }, equipment: Object.assign({}, HOME, { db: [10] }) },
  owner4: { sex: 'male', weightKg: 68, heightCm: 183, goals: ['abs', 'arms'], experience: 'onoff', days: 4, minutes: 25, equipment: Object.assign({}, HOME, { db: [10] }) },
};

// prep(S) runs on the new state before its first day (test/kinds.mjs takes 1.16's S.kindsFrom off
// there, as a state saved by 1.15 has none); at(S, day) runs at the start of each day played, before
// that day's plan is read (an answer given on Wednesday, say).
// (old: a state from before 1.17's sessions, test/lib.mjs before17: what 1.15 planned is what 1.16.1
// replays, and 1.17 after it.)
export function run(GH, name, prep, at, old) {
  const B = GH.brain;
  const D0 = B.dayFromStr('2026-09-28');
  const S = old ? before17(B, Object.assign({ units: 'lb' }, PEOPLE[name]), null, D0 - 14) : B.newState(Object.assign({ units: 'lb' }, PEOPLE[name]), null, D0 - 14);
  if (prep) prep(S);
  for (let d = D0 - 14; d < D0 + 2; d++) {
    if (at) at(S, d);
    const plan = B.todayPlan(S, d);
    if (plan.type === 'workout') {
      B.startWorkout(S, d, { now: d * B.DAY_MS + 17 * 3600000 });
      for (let g = 0; S.active && S.active.idx < S.active.steps.length && g < 800; g++) { const st = S.active.steps[S.active.idx]; B.completeStep(S, st.kind === 'test' ? { value: 12 } : {}); if (st.askRir) B.setRir(S, st.item, '12'); }
      B.finishWorkout(S, { rating: 'right', now: d * B.DAY_MS + 18 * 3600000 });
    } else if (plan.type === 'light') { B.logLight(S, d, 'walk', true); B.logLight(S, d, 'mobility', true); }
  }
  if (at) at(S, D0 + 2);
  const mark = (it) => `${it.moveId}${it.power ? '!' : ''}${it.skill ? '~' : ''} ${it.sets}x${it.target}/${it.rest}`;
  const out = {};
  for (const ws of [D0 - 14, D0 - 7, D0, D0 + 7, D0 + 14]) {
    const today = ws <= D0 ? D0 + 2 : ws;
    const cal = B.calendar(S, today);
    const w = cal.weeks[ws];
    const days = [];
    for (let d = ws; d < ws + 7; d++) {
      const info = cal.days[d] || {};
      const x = w.sessions.find((s) => s.day === d && !s.dropped);
      const log = S.log.find((l) => l.type === 'workout' && l.day === d);
      let line = `${B.dayStr(d).slice(5)} ${info.planned}${info.done ? '*' : ''}`;
      if (x) {
        const s = B.buildSession(S, x.day, x.tpl, { cal, noReadiness: true });
        const items = log ? log.items.map((it) => `${it.moveId} ${new Set(it.sets.map((q) => q.set)).size}x${it.target}`) : s.items.map(mark);
        line += ` ${x.tpl}/${x.units.join('+')}: ${items.join(', ')}`;
        if (!log) line += ` | wu ${s.warmup.map((y) => y.moveId).join(' ')} | fin ${s.finisher ? `${s.finisher.moveId} ${s.finisher.rounds}x${s.finisher.work}/${s.finisher.rest}` : '-'} | cd ${(s.mobility || []).map((y) => `${y.moveId} ${y.target}`).join(' ')} | ${s.estimateMin} of ${s.budget} min`;
      } else if (info.planned === 'light') {
        line += ` walk ${B.programFor(S.profile).walkMin} | ${B.mobilityFlow(S, d).map((y) => `${y.moveId} ${y.target}`).join(' ')}`;
      }
      days.push(line);
    }
    out[B.dayStr(ws)] = { phase: `${w.phase.mult}${w.phase.onramp ? ' onramp' : ''}${w.phase.deload ? ' deload' : ''}`, days };
  }
  out.streak = B.calendar(S, D0 + 2).streak;
  out.sets = B.weeklySets(S, D0 + 2);
  return { S, out };
}

// Made on commit b1bbb6f (1.15.0) by run() above, 15 December 2026.
export const V115 = {
 "fat3x20": {
  "2026-09-14": {
   "phase": "0.7 onramp",
   "days": [
    "09-14 workout* 0/chest+arms+shoulders: push_incline 2x10, tri_dip_bent 2x8, press_pike_incline 2x8",
    "09-15 light* walk 20 | mob_catcow 60 mob_squat 45 mob_chest 30 mob_openbook 30 mob_child 45",
    "09-16 workout* 1/back+arms+abs: row_door 3x10, curl_towel 2x20, abl_crunch 1x12",
    "09-17 light* walk 20 | mob_catcow 60 mob_squat 45 mob_chest 30 mob_openbook 30 mob_child 45",
    "09-18 workout* 2/legs+abs: sq_split 3x10, ab_deadbug 2x8",
    "09-19 light* walk 20 | mob_catcow 60 mob_squat 45 mob_chest 30 mob_openbook 30 mob_child 45",
    "09-20 light* walk 20 | mob_catcow 60 mob_squat 45 mob_chest 30 mob_openbook 30 mob_child 45"
   ]
  },
  "2026-09-21": {
   "phase": "0.7 onramp",
   "days": [
    "09-21 workout* 0/chest+arms+shoulders: push_incline 2x11, tri_dip_bent 2x9, press_pike_incline 2x9",
    "09-22 light* walk 20 | mob_catcow 60 mob_squat 45 mob_chest 30 mob_openbook 30 mob_child 45",
    "09-23 workout* 1/back+arms+abs: row_door 3x11, curl_towel 2x25, abl_crunch 1x14",
    "09-24 light* walk 20 | mob_catcow 60 mob_squat 45 mob_chest 30 mob_openbook 30 mob_child 45",
    "09-25 workout* 2/legs+abs: sq_split 3x11, ab_deadbug 2x9",
    "09-26 light* walk 20 | mob_catcow 60 mob_squat 45 mob_chest 30 mob_openbook 30 mob_child 45",
    "09-27 light* walk 20 | mob_catcow 60 mob_squat 45 mob_chest 30 mob_openbook 30 mob_child 45"
   ]
  },
  "2026-09-28": {
   "phase": "1",
   "days": [
    "09-28 workout* 0/chest+arms+shoulders: push_incline 2x12, row_door 1x12, press_pike_incline 1x10, abl_crunch 2x16",
    "09-29 light* walk 20 | mob_catcow 60 mob_squat 45 mob_chest 30 mob_openbook 30 mob_child 45",
    "09-30 workout 1/back+arms+abs: row_door 3x14/60, tri_close_incline 3x10/60, curl_towel 2x30/30 | wu wu_circles wu_scap wu_angels | fin fin_march 4x20/40 | cd  | 20 of 20 min",
    "10-01 light walk 20 | mob_catcow 60 mob_squat 45 mob_chest 30 mob_openbook 30 mob_child 45",
    "10-02 workout 2/legs+abs: sq_split 3x12/90, ab_deadbug 2x10/60 | wu wu_circles wu_squat wu_legswing | fin fin_march 4x20/40 | cd  | 20 of 20 min",
    "10-03 light walk 20 | mob_catcow 60 mob_squat 45 mob_chest 30 mob_openbook 30 mob_child 45",
    "10-04 light walk 20 | mob_catcow 60 mob_squat 45 mob_chest 30 mob_openbook 30 mob_child 45"
   ]
  },
  "2026-10-05": {
   "phase": "1",
   "days": [
    "10-05 workout 0/chest+arms+shoulders: push_incline 2x14/60, curl_towel 3x30/60, press_pike_incline 1x11/90 | wu wu_circles wu_scap wu_angels | fin fin_march 4x20/40 | cd  | 19 of 20 min",
    "10-06 light walk 20 | mob_catcow 60 mob_squat 45 mob_chest 30 mob_openbook 30 mob_child 45",
    "10-07 workout 1/back+arms+abs: row_door 2x14/60, tri_close_incline 2x10/60, rear_towel 2x20/60, curl_towel 2x30/60 | wu wu_circles wu_scap wu_angels | fin fin_march 4x20/40 | cd  | 19 of 20 min",
    "10-08 light walk 20 | mob_catcow 60 mob_squat 45 mob_chest 30 mob_openbook 30 mob_child 45",
    "10-09 workout 2/legs+abs: sq_split 2x12/60, tri_dip_bent 1x10/60, ab_deadbug 3x10/60 | wu wu_scap wu_squat wu_legswing | fin fin_march 4x20/40 | cd  | 18 of 20 min",
    "10-10 light walk 20 | mob_catcow 60 mob_squat 45 mob_chest 30 mob_openbook 30 mob_child 45",
    "10-11 light walk 20 | mob_catcow 60 mob_squat 45 mob_chest 30 mob_openbook 30 mob_child 45"
   ]
  },
  "2026-10-12": {
   "phase": "0.7 onramp",
   "days": [
    "10-12 workout 0/chest+arms+shoulders: push_incline 2x14/60, curl_towel 2x30/60, raise_wall_iso 2x20/60 | wu wu_circles wu_scap wu_angels | fin fin_march 4x20/40 | cd mob_catcow 60 mob_chest 30 | 20 of 20 min",
    "10-13 light walk 20 | mob_catcow 60 mob_squat 45 mob_chest 30 mob_openbook 30 mob_child 45",
    "10-14 workout 1/back+arms+abs: row_door 3x14/60, tri_dip_bent 2x10/60, curl_towel 2x30/30 | wu wu_circles wu_scap wu_angels | fin fin_march 4x20/40 | cd  | 19 of 20 min",
    "10-15 light walk 20 | mob_catcow 60 mob_squat 45 mob_chest 30 mob_openbook 30 mob_child 45",
    "10-16 workout 2/legs+abs: hg_bridge1 3x10/90, side_knee 2x20/60 | wu wu_circles wu_squat wu_legswing | fin fin_march 4x20/40 | cd  | 20 of 20 min",
    "10-17 light walk 20 | mob_catcow 60 mob_squat 45 mob_chest 30 mob_openbook 30 mob_child 45",
    "10-18 light walk 20 | mob_catcow 60 mob_squat 45 mob_chest 30 mob_openbook 30 mob_child 45"
   ]
  },
  "streak": {
   "current": 16,
   "best": 16,
   "weekly": 2,
   "weeklyBest": 2,
   "freezeThisWeek": false
  },
  "sets": {
   "biceps": {
    "done": 0,
    "target": 2,
    "planned": 2
   },
   "triceps": {
    "done": 0,
    "target": 3,
    "planned": 3
   },
   "abs": {
    "done": 2,
    "target": 4,
    "planned": 4
   },
   "chest": {
    "done": 2,
    "target": 2,
    "planned": 2
   },
   "legs": {
    "done": 0,
    "target": 3,
    "planned": 3
   },
   "back": {
    "done": 1,
    "target": 4,
    "planned": 4
   },
   "shoulders": {
    "done": 1,
    "target": 1,
    "planned": 1
   }
  }
 },
 "fit4x30": {
  "2026-09-14": {
   "phase": "0.9 onramp",
   "days": [
    "09-14 workout* 0/arms: curl_std 3x12, tri_oh 3x12, curl_hammer 2x14, tri_close_knee 2x8, abl_kb 2x12",
    "09-15 workout* 1/legs+chest: sq_split 2x10, push_std 3x8, hg_rdl 2x10, chest_press 2x14",
    "09-16 light* walk 20 | mob_catcow 60 mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30",
    "09-17 workout* 2/legs+back: hg_rdl 2x11, rear_fly 2x14, sq_split 2x11, row_door 3x10",
    "09-18 workout* 3/shoulders+abs: raise 3x14, abl_kb 3x14",
    "09-19 light* walk 20 | mob_catcow 60 mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30",
    "09-20 light* walk 20 | mob_catcow 60 mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30"
   ]
  },
  "2026-09-21": {
   "phase": "1",
   "days": [
    "09-21 workout* 0/arms: curl_std 4x14, tri_oh 3x14, tri_close_knee 2x9, abl_kb 3x16",
    "09-22 workout* 1/legs+chest: sq_split 3x12, push_std 3x9, hg_rdl 3x12",
    "09-23 light* walk 20 | mob_catcow 60 mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30",
    "09-24 workout* 2/legs+back: hg_rdl 3x14, sq_split 2x14, row_door 4x11",
    "09-25 workout* 3/shoulders+abs: push_std 3x10, row_door 2x12, curl_std 2x16, raise 3x16, abl_kb 2x18",
    "09-26 light* walk 20 | mob_catcow 60 mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30",
    "09-27 light* walk 20 | mob_catcow 60 mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30"
   ]
  },
  "2026-09-28": {
   "phase": "1",
   "days": [
    "09-28 workout* 0/arms: curl_std 4x18, tri_oh 3x16, tri_close_knee 2x10, abl_kb 2x20",
    "09-29 workout* 1/legs+chest: sq_split 3x16, push_std 2x11, hg_rdl 3x16",
    "09-30 light walk 20 | mob_catcow 60 mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30",
    "10-01 workout 2/legs+back: hg_rdl 3x18/90, sq_split 2x18/60, row_door 3x14/60 | wu wu_pullapart wu_squat wu_legswing | fin fin_swing 4x20/40 | cd  | 30 of 30 min",
    "10-02 workout 3/shoulders+abs: push_std 3x12/60, curl_std 2x20/60, tri_oh 1x18/60, raise 3x18/60, abl_kb 2x20/60 | wu wu_circles wu_scap wu_angels | fin fin_swing 4x20/40 | cd  | 29 of 30 min",
    "10-03 light walk 20 | mob_catcow 60 mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30",
    "10-04 light walk 20 | mob_catcow 60 mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30"
   ]
  },
  "2026-10-05": {
   "phase": "1",
   "days": [
    "10-05 workout 0/arms: curl_std 4x20/60, tri_oh 3x18/60, tri_close_knee 2x11/60, abl_kb 2x20/60 | wu wu_circles wu_scap wu_angels | fin fin_swing 4x20/40 | cd  | 29 of 30 min",
    "10-06 workout 1/legs+chest: sq_split 3x18/60, push_std 3x12/60, hg_rdl 2x18/90 | wu wu_circles wu_squat wu_legswing | fin fin_swing 4x20/40 | cd  | 29 of 30 min",
    "10-07 light walk 20 | mob_catcow 60 mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30",
    "10-08 workout 2/legs+back: hg_rdl 3x18/90, sq_split 2x18/60, row_door 3x14/60 | wu wu_pullapart wu_squat wu_legswing | fin fin_swing 4x20/40 | cd  | 30 of 30 min",
    "10-09 workout 3/shoulders+abs: raise 3x18/90, press_db 3x10/90, abl_kb 3x20/60 | wu wu_circles wu_scap wu_pullapart | fin fin_swing 4x20/40 | cd  | 29 of 30 min",
    "10-10 light walk 20 | mob_catcow 60 mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30",
    "10-11 light walk 20 | mob_catcow 60 mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30"
   ]
  },
  "2026-10-12": {
   "phase": "0.7 onramp",
   "days": [
    "10-12 workout 0/arms: curl_hammer 3x16/60, tri_close_knee 3x11/60 | wu wu_circles wu_scap wu_angels | fin fin_swing 8x20/40 | cd fin_march_easy 420 mob_catcow 60 mob_chest 30 mob_openbook 30 | 30 of 30 min",
    "10-13 workout 1/legs+chest: sq_split 3x18/60, chest_press 3x16/60 | wu wu_circles wu_scap wu_squat | fin fin_swing 8x20/40 | cd mob_wgs 30 mob_squat 45 mob_chest 45 | 28 of 30 min",
    "10-14 light walk 20 | mob_catcow 60 mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30",
    "10-15 workout 2/legs+back: hg_rdl 3x18/60, row_door 3x14/60 | wu wu_pullapart wu_angels wu_legswing | fin fin_swing 8x20/40 | cd mob_wgs 30 mob_squat 45 mob_child 45 | 28 of 30 min",
    "10-16 workout 3/shoulders+abs: press_db 2x10/90, ab_revcrunch 3x10/90 | wu wu_circles wu_scap wu_legswing | fin fin_swing 8x20/40 | cd fin_march_easy 300 mob_catcow 60 mob_wgs 30 mob_chest 30 | 30 of 30 min",
    "10-17 light walk 20 | mob_catcow 60 mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30",
    "10-18 light walk 20 | mob_catcow 60 mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30"
   ]
  },
  "streak": {
   "current": 16,
   "best": 16,
   "weekly": 2,
   "weeklyBest": 2,
   "freezeThisWeek": false
  },
  "sets": {
   "biceps": {
    "done": 4,
    "target": 6,
    "planned": 6
   },
   "triceps": {
    "done": 5,
    "target": 6,
    "planned": 6
   },
   "abs": {
    "done": 2,
    "target": 4,
    "planned": 4
   },
   "chest": {
    "done": 2,
    "target": 5,
    "planned": 5
   },
   "legs": {
    "done": 6,
    "target": 11,
    "planned": 10
   },
   "back": {
    "done": 0,
    "target": 3,
    "planned": 3
   },
   "shoulders": {
    "done": 0,
    "target": 3,
    "planned": 3
   }
  }
 },
 "move68": {
  "2026-09-14": {
   "phase": "0.7 onramp",
   "days": [
    "09-14 workout* 0/arms+shoulders+abs: bal_tandem_wall 2x15, curl_towel 2x20, tri_dip_bent 2x8, press_pike_incline 1x8, abl_crunch 1x12",
    "09-15 light* walk 12 | mob_catcow 60 mob_ankle 45 mob_squat 45 mob_chest 45 mob_child 45 bal_tandem_wall 45",
    "09-16 workout* 1/chest+legs+back+abs: bal_tandem_wall 2x20, push_wall 1x12, row_door 1x10, sq_sts_power 1x10, ab_deadbug 2x8",
    "09-17 light* walk 12 | mob_catcow 60 mob_ankle 45 mob_squat 45 mob_chest 45 mob_child 45 bal_tandem_wall 45",
    "09-18 workout* 2/chest+legs+back+shoulders: bal_tandem_wall 2x25, get_halfkneel 1x3, push_wall 1x13, row_door 2x11, sq_sts_power 2x10",
    "09-19 light* walk 12 | mob_catcow 60 mob_ankle 45 mob_squat 45 mob_chest 45 mob_child 45 bal_tandem_wall 45",
    "09-20 light* walk 12 | mob_catcow 60 mob_ankle 45 mob_squat 45 mob_chest 45 mob_child 45 bal_tandem_wall 45"
   ]
  },
  "2026-09-21": {
   "phase": "0.7 onramp",
   "days": [
    "09-21 workout* 0/arms+shoulders+abs: bal_tandem_wall 2x30, curl_towel 2x25, tri_dip_bent 2x9, abl_crunch 1x13",
    "09-22 light* walk 12 | mob_catcow 60 mob_ankle 45 mob_squat 45 mob_chest 45 mob_child 45 bal_tandem_wall 45",
    "09-23 workout* 1/chest+legs+back+abs: bal_tandem_wall 2x35, push_wall 1x14, row_door 1x12, sq_sts_power 1x10, ab_deadbug 2x9",
    "09-24 light* walk 12 | mob_catcow 60 mob_ankle 45 mob_squat 45 mob_chest 45 mob_child 45 bal_tandem_wall 45",
    "09-25 workout* 2/chest+legs+back+shoulders: bal_tandem_wall 2x40, get_halfkneel 1x4, push_wall 1x15, row_door 2x13, sq_sts_power 1x10",
    "09-26 light* walk 12 | mob_catcow 60 mob_ankle 45 mob_squat 45 mob_chest 45 mob_child 45 bal_tandem_wall 45",
    "09-27 light* walk 12 | mob_catcow 60 mob_ankle 45 mob_squat 45 mob_chest 45 mob_child 45 bal_tandem_wall 45"
   ]
  },
  "2026-09-28": {
   "phase": "1",
   "days": [
    "09-28 workout* 0/arms+shoulders+abs: bal_tandem_wall 2x45, row_door 1x14, tri_dip_bent 2x10, curl_towel 2x30, abl_crunch 1x14",
    "09-29 light* walk 12 | mob_catcow 60 mob_ankle 45 mob_squat 45 mob_chest 45 mob_child 45 bal_tandem_wall 45",
    "09-30 workout 1/chest+legs+back+abs: bal_tandem_wall~ 2x45/45, sq_sts_power! 3x10/120, ab_deadbug 2x10/90 | wu wu_march wu_circles wu_heel wu_squat wu_legswing | fin - | cd mob_catcow 60 mob_wgs 30 mob_squat 45 | 25 of 25 min",
    "10-01 light walk 12 | mob_catcow 60 mob_ankle 45 mob_squat 45 mob_chest 45 mob_child 45 bal_tandem_wall 45",
    "10-02 workout 2/chest+legs+back+shoulders: bal_tandem_wall~ 2x45/45, get_halfkneel~ 1x5/45, push_wall 3x16/90, row_door 2x15/90 | wu wu_march wu_circles wu_heel wu_squat wu_scap | fin - | cd mob_chest 30 mob_openbook 30 mob_child 45 | 24 of 25 min",
    "10-03 light walk 12 | mob_catcow 60 mob_ankle 45 mob_squat 45 mob_chest 45 mob_child 45 bal_tandem_wall 45",
    "10-04 light walk 12 | mob_catcow 60 mob_ankle 45 mob_squat 45 mob_chest 45 mob_child 45 bal_tandem_wall 45"
   ]
  },
  "2026-10-05": {
   "phase": "1",
   "days": [
    "10-05 workout 0/arms+shoulders+abs: bal_tandem_wall~ 2x45/45, curl_towel 2x35/90, tri_dip_bent 2x11/90, abl_crunch 1x15/120 | wu wu_march wu_circles wu_heel wu_squat wu_scap | fin - | cd mob_catcow 60 mob_chest 30 mob_openbook 30 | 23 of 25 min",
    "10-06 light walk 12 | mob_catcow 60 mob_ankle 45 mob_squat 45 mob_chest 45 mob_child 45 bal_tandem_wall 45",
    "10-07 workout 1/chest+legs+back+abs: bal_tandem_wall~ 2x45/45, push_wall 2x16/90, row_door 2x15/90, ab_deadbug 2x10/90 | wu wu_march wu_circles wu_heel wu_squat wu_scap | fin - | cd mob_catcow 60 mob_chest 30 mob_child 45 | 24 of 25 min",
    "10-08 light walk 12 | mob_catcow 60 mob_ankle 45 mob_squat 45 mob_chest 45 mob_child 45 bal_tandem_wall 45",
    "10-09 workout 2/chest+legs+back+shoulders: bal_tandem_wall~ 2x45/45, get_halfkneel~ 1x5/45, push_wall 3x16/90, sq_sts_power! 2x10/90 | wu wu_march wu_circles wu_heel wu_squat wu_scap | fin - | cd mob_wgs 30 mob_squat 45 mob_chest 30 | 24 of 25 min",
    "10-10 light walk 12 | mob_catcow 60 mob_ankle 45 mob_squat 45 mob_chest 45 mob_child 45 bal_tandem_wall 45",
    "10-11 light walk 12 | mob_catcow 60 mob_ankle 45 mob_squat 45 mob_chest 45 mob_child 45 bal_tandem_wall 45"
   ]
  },
  "2026-10-12": {
   "phase": "0.7 onramp",
   "days": [
    "10-12 workout 0/arms+shoulders+abs: bal_tandem_wall~ 2x45/45, push_wall 1x16/90, curl_towel 2x35/90, tri_close_incline 1x10/90, ab_deadbug 1x10/90 | wu wu_march wu_circles wu_heel wu_squat wu_scap | fin - | cd mob_catcow 60 mob_chest 30 mob_openbook 30 | 24 of 25 min",
    "10-13 light walk 12 | mob_catcow 60 mob_ankle 45 mob_squat 45 mob_chest 45 mob_child 45 bal_tandem_wall 45",
    "10-14 workout 1/chest+legs+back+abs: bal_tandem_wall~ 2x45/45, push_wall 1x16/90, row_door 1x15/90, sq_sts_power! 1x10/120, side_knee 2x20/90 | wu wu_march wu_circles wu_heel wu_squat wu_scap | fin - | cd mob_catcow 60 mob_squat 45 mob_openbook 30 | 24 of 25 min",
    "10-15 light walk 12 | mob_catcow 60 mob_ankle 45 mob_squat 45 mob_chest 45 mob_child 45 bal_tandem_wall 45",
    "10-16 workout 2/chest+legs+back+shoulders: bal_tandem_wall~ 2x45/45, get_halfkneel~ 1x5/45, sq_sts_power! 2x10/90, row_door 1x15/90, press_pike_incline 2x9/120 | wu wu_march wu_circles wu_heel wu_squat wu_scap | fin - | cd mob_wgs 30 mob_squat 45 mob_chest 30 | 25 of 25 min",
    "10-17 light walk 12 | mob_catcow 60 mob_ankle 45 mob_squat 45 mob_chest 45 mob_child 45 bal_tandem_wall 45",
    "10-18 light walk 12 | mob_catcow 60 mob_ankle 45 mob_squat 45 mob_chest 45 mob_child 45 bal_tandem_wall 45"
   ]
  },
  "streak": {
   "current": 16,
   "best": 16,
   "weekly": 2,
   "weeklyBest": 2,
   "freezeThisWeek": false
  },
  "sets": {
   "biceps": {
    "done": 2,
    "target": 2,
    "planned": 2
   },
   "triceps": {
    "done": 2,
    "target": 2,
    "planned": 2
   },
   "abs": {
    "done": 1,
    "target": 3,
    "planned": 3
   },
   "chest": {
    "done": 0,
    "target": 3,
    "planned": 3
   },
   "legs": {
    "done": 0,
    "target": 3,
    "planned": 3
   },
   "back": {
    "done": 1,
    "target": 3,
    "planned": 3
   },
   "shoulders": {
    "done": 0,
    "target": 0,
    "planned": 0
   }
  }
 },
 "bp52": {
  "2026-09-14": {
   "phase": "0.7 onramp",
   "days": [
    "09-14 workout* 0/chest+legs+arms+shoulders: bal_tandem 2x15, push_incline 2x10, sq_bw_power 2x15, curl_std 2x12, raise 2x14",
    "09-15 light* walk 20 | mob_catcow 60 mob_ankle 30 mob_squat 45 mob_chest 30 mob_openbook 30",
    "09-16 workout* 1/back+arms+abs: bal_tandem 2x20, row_door 2x10, tri_close_incline 3x10, curl_hammer 1x14",
    "09-17 light* walk 20 | mob_catcow 60 mob_ankle 30 mob_squat 45 mob_chest 30 mob_openbook 30",
    "09-18 workout* 2/chest+legs+back+abs: chest_press_slow 1x12, sq_bw 2x15, row_door 2x11, ab_deadbug 3x8",
    "09-19 light* walk 20 | mob_catcow 60 mob_ankle 30 mob_squat 45 mob_chest 30 mob_openbook 30",
    "09-20 light* walk 20 | mob_catcow 60 mob_ankle 30 mob_squat 45 mob_chest 30 mob_openbook 30"
   ]
  },
  "2026-09-21": {
   "phase": "0.7 onramp",
   "days": [
    "09-21 workout* 0/chest+legs+arms+shoulders: bal_tandem 2x25, sq_bw_power 3x16, curl_std 3x13, raise 2x15",
    "09-22 light* walk 20 | mob_catcow 60 mob_ankle 30 mob_squat 45 mob_chest 30 mob_openbook 30",
    "09-23 workout* 1/back+arms+abs: bal_tandem 2x30, row_door 2x12, tri_close_incline 3x11",
    "09-24 light* walk 20 | mob_catcow 60 mob_ankle 30 mob_squat 45 mob_chest 30 mob_openbook 30",
    "09-25 workout* 2/chest+legs+back+abs: chest_press_slow 3x13, row_door 2x13, ab_deadbug 3x9",
    "09-26 light* walk 20 | mob_catcow 60 mob_ankle 30 mob_squat 45 mob_chest 30 mob_openbook 30",
    "09-27 light* walk 20 | mob_catcow 60 mob_ankle 30 mob_squat 45 mob_chest 30 mob_openbook 30"
   ]
  },
  "2026-09-28": {
   "phase": "1",
   "days": [
    "09-28 workout* 0/chest+legs+arms+shoulders: bal_tandem 2x35, push_incline 2x11, sq_bw_power 2x16, curl_std 2x14, raise 2x16",
    "09-29 light* walk 20 | mob_catcow 60 mob_ankle 30 mob_squat 45 mob_chest 30 mob_openbook 30",
    "09-30 workout 1/back+arms+abs: bal_tandem~ 2x40/45, row_door 3x14/75, tri_close_incline 2x12/75, rear_towel 2x20/75, abl_crunch 2x12/75 | wu wu_march wu_circles wu_heel wu_squat wu_scap | fin fin_march 4x20/40 | cd  | 30 of 30 min",
    "10-01 light walk 20 | mob_catcow 60 mob_ankle 30 mob_squat 45 mob_chest 30 mob_openbook 30",
    "10-02 workout 2/chest+legs+back+abs: chest_press_slow 3x14/105, sq_bw 2x16/75, row_door 2x14/75, ab_deadbug 3x10/75 | wu wu_march wu_circles wu_heel wu_squat wu_scap | fin fin_march 4x20/40 | cd  | 30 of 30 min",
    "10-03 light walk 20 | mob_catcow 60 mob_ankle 30 mob_squat 45 mob_chest 30 mob_openbook 30",
    "10-04 light walk 20 | mob_catcow 60 mob_ankle 30 mob_squat 45 mob_chest 30 mob_openbook 30"
   ]
  },
  "2026-10-05": {
   "phase": "1",
   "days": [
    "10-05 workout 0/chest+legs+arms+shoulders: bal_tandem~ 2x40/45, sq_bw_power! 2x16/75, curl_std 2x15/75, hg_bridge 2x15/75, raise 2x17/75 | wu wu_march wu_circles wu_heel wu_squat wu_legswing | fin fin_march 4x20/40 | cd  | 28 of 30 min",
    "10-06 light walk 20 | mob_catcow 60 mob_ankle 30 mob_squat 45 mob_chest 30 mob_openbook 30",
    "10-07 workout 1/back+arms+abs: bal_tandem~ 2x40/45, row_door 2x14/75, tri_close_incline 2x12/75, rear_towel 2x20/75, abl_crunch 2x12/75 | wu wu_march wu_circles wu_heel wu_squat wu_scap | fin fin_march 4x20/40 | cd  | 28 of 30 min",
    "10-08 light walk 20 | mob_catcow 60 mob_ankle 30 mob_squat 45 mob_chest 30 mob_openbook 30",
    "10-09 workout 2/chest+legs+back+abs: chest_press_slow 2x14/75, sq_bw 1x16/75, push_incline 2x12/75, row_door 3x14/75, ab_deadbug 3x10/75 | wu wu_march wu_circles wu_heel wu_squat wu_scap | fin fin_march 4x20/40 | cd  | 30 of 30 min",
    "10-10 light walk 20 | mob_catcow 60 mob_ankle 30 mob_squat 45 mob_chest 30 mob_openbook 30",
    "10-11 light walk 20 | mob_catcow 60 mob_ankle 30 mob_squat 45 mob_chest 30 mob_openbook 30"
   ]
  },
  "2026-10-12": {
   "phase": "0.7 onramp",
   "days": [
    "10-12 workout 0/chest+legs+arms+shoulders: bal_tandem~ 2x40/45, sq_bw_power! 3x16/75, press_db 3x10/75, tri_close_incline 1x12/75 | wu wu_march wu_circles wu_heel wu_squat wu_scap | fin fin_march 5x20/40 | cd mob_ankle 30 mob_squat 45 mob_chest 30 | 28 of 30 min",
    "10-13 light walk 20 | mob_catcow 60 mob_ankle 30 mob_squat 45 mob_chest 30 mob_openbook 30",
    "10-14 workout 1/back+arms+abs: bal_tandem~ 2x40/45, curl_std 3x15/75, tri_oh 2x12/75, ab_deadbug 3x10/75 | wu wu_march wu_circles wu_heel wu_squat wu_scap | fin fin_march 4x20/40 | cd  | 28 of 30 min",
    "10-15 light walk 20 | mob_catcow 60 mob_ankle 30 mob_squat 45 mob_chest 30 mob_openbook 30",
    "10-16 workout 2/chest+legs+back+abs: push_incline 3x12/75, row_door 3x14/75 | wu wu_march wu_circles wu_heel wu_squat wu_scap | fin fin_march 8x20/40 | cd fin_march_easy 360 mob_chest 30 mob_openbook 30 | 30 of 30 min",
    "10-17 light walk 20 | mob_catcow 60 mob_ankle 30 mob_squat 45 mob_chest 30 mob_openbook 30",
    "10-18 light walk 20 | mob_catcow 60 mob_ankle 30 mob_squat 45 mob_chest 30 mob_openbook 30"
   ]
  },
  "streak": {
   "current": 16,
   "best": 16,
   "weekly": 2,
   "weeklyBest": 2,
   "freezeThisWeek": false
  },
  "sets": {
   "biceps": {
    "done": 2,
    "target": 2,
    "planned": 2
   },
   "triceps": {
    "done": 0,
    "target": 2,
    "planned": 2
   },
   "abs": {
    "done": 0,
    "target": 5,
    "planned": 5
   },
   "chest": {
    "done": 2,
    "target": 5,
    "planned": 5
   },
   "legs": {
    "done": 2,
    "target": 4,
    "planned": 4
   },
   "back": {
    "done": 0,
    "target": 7,
    "planned": 7
   },
   "shoulders": {
    "done": 2,
    "target": 2,
    "planned": 2
   }
  }
 },
 "muscle4x45": {
  "2026-09-14": {
   "phase": "0.9 onramp",
   "days": [
    "09-14 workout* 0/chest+arms+back: push_std 3x8, curl_std 3x12, tri_oh 3x12, pull_neg 2x3",
    "09-15 workout* 1/arms+abs: curl_hammer 3x14, tri_close_knee 3x8, abl_kb 3x12",
    "09-16 light* walk 12 | mob_catcow 60 mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30",
    "09-17 workout* 2/chest+arms+back: chest_press 3x14, pull_neg 3x4, curl_std 3x14, tri_oh 3x14",
    "09-18 workout* 3/chest+legs+shoulders: push_std 3x9, sq_split 3x10, hg_rdl 2x10, press_db 4x10, abl_kb 2x14",
    "09-19 light* walk 12 | mob_catcow 60 mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30",
    "09-20 light* walk 12 | mob_catcow 60 mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30"
   ]
  },
  "2026-09-21": {
   "phase": "1",
   "days": [
    "09-21 workout* 0/chest+arms+back: push_std 3x10, curl_std 3x16, chest_press 3x16, curl_hammer 2x16, tri_oh 3x16, pull_neg 3x5, tri_close_knee 2x9, rear_fly 2x14",
    "09-22 workout* 1/arms+abs: curl_hammer 4x18, tri_close_knee 3x10, curl_std 3x18, tri_oh 3x18, abl_kb 3x16",
    "09-23 light* walk 12 | mob_catcow 60 mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30",
    "09-24 workout* 2/chest+arms+back: chest_press 3x18, curl_hammer 2x20, push_std 2x11, curl_std 3x20, tri_oh 3x20, pull_neg 2x6, tri_close_knee 3x11, abl_kb 3x18",
    "09-25 workout* 3/chest+legs+shoulders: push_std 3x12, hg_rdl 3x11, chest_press 3x20, gl_bridge 2x15, sq_split 3x11, raise 3x14, press_db 3x11",
    "09-26 light* walk 12 | mob_catcow 60 mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30",
    "09-27 light* walk 12 | mob_catcow 60 mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30"
   ]
  },
  "2026-09-28": {
   "phase": "1",
   "days": [
    "09-28 workout* 0/chest+arms+back: push_std 3x14, curl_std 3x20, chest_press 3x20, curl_hammer 3x20, tri_oh 3x20, pull_neg 3x7, tri_close_knee 3x12",
    "09-29 workout* 1/arms+abs: curl_hammer 3x12, tri_close_knee 3x14, curl_std 3x10, tri_band_oh 3x15, abl_kb 3x20",
    "09-30 light walk 12 | mob_catcow 60 mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30",
    "10-01 workout 2/chest+arms+back: chest_press_slow 3x12/60, curl_hammer 2x14/60, push_std 2x16/60, curl_std 3x11/60, tri_band_oh 3x17/60, pull_neg 3x8/60, tri_close_knee 3x16/60, abl_kb 3x20/60 | wu wu_circles wu_scap wu_angels | fin - | cd  | 44 of 45 min",
    "10-02 workout 3/chest+legs+shoulders: push_std 4x16/60, hg_rdl 3x12/60, chest_press_slow 3x12/90, sq_split 3x12/60, raise 2x16/60, press_db 3x12/90 | wu wu_circles wu_scap wu_squat | fin - | cd  | 43 of 45 min",
    "10-03 light walk 12 | mob_catcow 60 mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30",
    "10-04 light walk 12 | mob_catcow 60 mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30"
   ]
  },
  "2026-10-05": {
   "phase": "1",
   "days": [
    "10-05 workout 0/chest+arms+back: push_std 3x16/60, curl_std 3x11/60, chest_press_slow 3x12/60, curl_hammer 3x14/60, tri_band_oh 3x17/60, pull_neg 4x8/60, tri_close_knee 3x16/90 | wu wu_circles wu_scap wu_angels | fin - | cd  | 43 of 45 min",
    "10-06 workout 1/arms+abs: curl_hammer 4x14/60, tri_close_knee 3x16/60, curl_std 3x11/60, tri_band_oh 3x17/60, abl_kb 3x20/90 | wu wu_circles wu_scap wu_angels | fin fin_swing 4x20/40 | cd fin_march_easy 240 mob_catcow 60 mob_chest 30 mob_openbook 30 | 44 of 45 min",
    "10-07 light walk 12 | mob_catcow 60 mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30",
    "10-08 workout 2/chest+arms+back: chest_press_slow 3x12/60, curl_hammer 2x14/60, push_std 2x16/60, curl_std 3x11/60, tri_band_oh 3x17/60, pull_neg 3x8/60, tri_close_knee 3x16/60, abl_kb 3x20/60 | wu wu_circles wu_scap wu_angels | fin - | cd  | 44 of 45 min",
    "10-09 workout 3/chest+legs+shoulders: push_std 4x16/60, hg_rdl 3x12/60, chest_press_slow 3x12/90, sq_split 3x12/60, raise 2x16/60, press_db 3x12/90 | wu wu_circles wu_scap wu_squat | fin - | cd  | 43 of 45 min",
    "10-10 light walk 12 | mob_catcow 60 mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30",
    "10-11 light walk 12 | mob_catcow 60 mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30"
   ]
  },
  "2026-10-12": {
   "phase": "0.7 onramp",
   "days": [
    "10-12 workout 0/chest+arms+back: push_std 3x16/60, curl_std 3x11/60, tri_band_oh 2x17/60, pull_neg 2x8/60 | wu wu_circles wu_scap wu_angels | fin fin_swing 4x20/40 | cd fin_march_easy 1140 mob_chest 30 mob_openbook 30 mob_child 45 | 45 of 45 min",
    "10-13 workout 1/arms+abs: curl_hammer 2x14/60, tri_close_knee 3x16/60, ab_revcrunch 3x10/90 | wu wu_circles wu_scap wu_legswing | fin fin_swing 4x20/40 | cd fin_march_easy 1140 mob_catcow 60 mob_wgs 30 mob_chest 30 | 44 of 45 min",
    "10-14 light walk 12 | mob_catcow 60 mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30",
    "10-15 workout 2/chest+arms+back: chest_press_slow 3x12/60, pull_neg 2x8/60, curl_std 3x11/60, tri_band_oh 3x17/60 | wu wu_circles wu_scap wu_angels | fin fin_swing 4x20/40 | cd fin_march_easy 1020 mob_chest 30 mob_openbook 30 mob_child 45 | 45 of 45 min",
    "10-16 workout 3/chest+legs+shoulders: push_std 2x16/90, hg_rdl 4x12/60, raise 3x16/60, ab_revcrunch 1x10/90 | wu wu_circles wu_scap wu_legswing | fin fin_swing 4x20/40 | cd fin_march_easy 780 mob_wgs 30 mob_chest 30 mob_9090 30 | 45 of 45 min",
    "10-17 light walk 12 | mob_catcow 60 mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30",
    "10-18 light walk 12 | mob_catcow 60 mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30"
   ]
  },
  "streak": {
   "current": 16,
   "best": 16,
   "weekly": 2,
   "weeklyBest": 2,
   "freezeThisWeek": false
  },
  "sets": {
   "biceps": {
    "done": 12,
    "target": 17,
    "planned": 17
   },
   "triceps": {
    "done": 12,
    "target": 18,
    "planned": 18
   },
   "abs": {
    "done": 3,
    "target": 6,
    "planned": 6
   },
   "chest": {
    "done": 6,
    "target": 18,
    "planned": 18
   },
   "legs": {
    "done": 0,
    "target": 6,
    "planned": 6
   },
   "back": {
    "done": 3,
    "target": 6,
    "planned": 6
   },
   "shoulders": {
    "done": 0,
    "target": 5,
    "planned": 5
   }
  }
 },
 "tiny2x10": {
  "2026-09-14": {
   "phase": "0.7 onramp",
   "days": [
    "09-14 workout* 0/chest+arms+shoulders: push_incline 2x10, curl_towel 1x20, tri_dip_bent 2x8",
    "09-15 light* walk 12 | mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30 mob_child 45",
    "09-16 light* walk 12 | mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30 mob_child 45",
    "09-17 workout* 1/legs+back+abs: row_door 2x10, abl_crunch 2x12",
    "09-18 light* walk 12 | mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30 mob_child 45",
    "09-19 light* walk 12 | mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30 mob_child 45",
    "09-20 light* walk 12 | mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30 mob_child 45"
   ]
  },
  "2026-09-21": {
   "phase": "0.7 onramp",
   "days": [
    "09-21 workout* 0/chest+arms+shoulders: push_incline 2x11, curl_towel 1x25, press_pike_incline 1x8",
    "09-22 light* walk 12 | mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30 mob_child 45",
    "09-23 light* walk 12 | mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30 mob_child 45",
    "09-24 workout* 1/legs+back+abs: sq_split 2x10, row_door 2x11",
    "09-25 light* walk 12 | mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30 mob_child 45",
    "09-26 light* walk 12 | mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30 mob_child 45",
    "09-27 light* walk 12 | mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30 mob_child 45"
   ]
  },
  "2026-09-28": {
   "phase": "1",
   "days": [
    "09-28 workout* 0/chest+arms+shoulders: curl_towel 2x30, tri_dip_bent 1x9, press_pike_incline 1x9",
    "09-29 light* walk 12 | mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30 mob_child 45",
    "09-30 light walk 12 | mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30 mob_child 45",
    "10-01 workout 1/legs+back+abs: row_door 1x12/60, tri_dip_bent 2x10/60, abl_crunch 2x14/60 | wu wu_circles | fin - | cd  | 10 of 10 min",
    "10-02 light walk 12 | mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30 mob_child 45",
    "10-03 light walk 12 | mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30 mob_child 45",
    "10-04 light walk 12 | mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30 mob_child 45"
   ]
  },
  "2026-10-05": {
   "phase": "1",
   "days": [
    "10-05 workout 0/chest+arms+shoulders: push_incline 2x12/60, sq_split 2x11/60 | wu wu_circles wu_scap wu_squat | fin - | cd  | 10 of 10 min",
    "10-06 light walk 12 | mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30 mob_child 45",
    "10-07 light walk 12 | mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30 mob_child 45",
    "10-08 workout 1/legs+back+abs: row_door 2x12/60, tri_dip_bent 1x10/60, abl_crunch 2x14/60 | wu wu_circles | fin - | cd  | 10 of 10 min",
    "10-09 light walk 12 | mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30 mob_child 45",
    "10-10 light walk 12 | mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30 mob_child 45",
    "10-11 light walk 12 | mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30 mob_child 45"
   ]
  },
  "2026-10-12": {
   "phase": "0.7 onramp",
   "days": [
    "10-12 workout 0/chest+arms+shoulders: push_incline 2x12/90, tri_close_incline 1x10/60, raise_wall_iso 1x20/60 | wu wu_circles wu_scap wu_angels | fin - | cd  | 10 of 10 min",
    "10-13 light walk 12 | mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30 mob_child 45",
    "10-14 light walk 12 | mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30 mob_child 45",
    "10-15 workout 1/legs+back+abs: row_door 2x12/90, ab_deadbug 2x8/60 | wu wu_circles wu_scap wu_angels | fin - | cd  | 10 of 10 min",
    "10-16 light walk 12 | mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30 mob_child 45",
    "10-17 light walk 12 | mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30 mob_child 45",
    "10-18 light walk 12 | mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30 mob_child 45"
   ]
  },
  "streak": {
   "current": 16,
   "best": 16,
   "weekly": 2,
   "weeklyBest": 2,
   "freezeThisWeek": false
  },
  "sets": {
   "biceps": {
    "done": 2,
    "target": 2,
    "planned": 2
   },
   "triceps": {
    "done": 1,
    "target": 3,
    "planned": 3
   },
   "abs": {
    "done": 0,
    "target": 2,
    "planned": 2
   },
   "chest": {
    "done": 0,
    "target": 0,
    "planned": 0
   },
   "legs": {
    "done": 0,
    "target": 0,
    "planned": 0
   },
   "back": {
    "done": 0,
    "target": 1,
    "planned": 1
   },
   "shoulders": {
    "done": 1,
    "target": 1,
    "planned": 1
   }
  }
 },
 "strong5x60": {
  "2026-09-14": {
   "phase": "1",
   "days": [
    "09-14 workout* 0/arms: curl_slow 3x10, tri_oh_slow 4x10, curl_hammer_slow 3x10, tri_diamond 3x6",
    "09-15 workout* 1/chest+legs+abs: push_slow 4x6, hg_sldl 3x8, chest_press_slow 3x10, sq_split 4x10, curl_slow 2x11, abl_kb_slow 3x10",
    "09-16 workout* 2/back+arms: pull_chin 4x5, tri_diamond 4x7, rear_fly_slow 3x12, curl_hammer_slow 3x11, curl_slow 3x12, tri_oh_slow 3x11",
    "09-17 light* walk 20 | mob_catcow 60 mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30",
    "09-18 workout* 3/legs+shoulders: hg_sldl 4x9, press_db_slow 4x8, sq_split 3x10, raise_slow 4x12",
    "09-19 workout* 4/chest+back+abs: chest_press_slow 4x10, rear_fly_slow 3x14, push_slow 3x7, pull_chin 4x5, ab_legraise 3x8",
    "09-20 light* walk 20 | mob_catcow 60 mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30"
   ]
  },
  "2026-09-21": {
   "phase": "1",
   "days": [
    "09-21 workout* 0/arms: curl_slow 3x14, tri_oh_slow 4x12, curl_hammer_slow 3x12, tri_diamond 3x8",
    "09-22 workout* 1/chest+legs+abs: push_slow 4x8, sq_split 4x10, chest_press_slow 3x10, hg_sldl 3x10, abl_kb_slow 3x11",
    "09-23 workout* 2/back+arms: pull_chin 4x6, tri_diamond 4x9, rear_fly_slow 3x16, curl_hammer_slow 4x14, curl_slow 4x16, tri_oh_slow 3x14",
    "09-24 light* walk 20 | mob_catcow 60 mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30",
    "09-25 workout* 3/legs+shoulders: hg_sldl 4x10, press_db_slow 4x9, sq_split 3x10, raise_slow 4x14",
    "09-26 workout* 4/chest+back+abs: chest_press_slow 4x10, rear_fly_slow 3x18, push_slow 3x9, pull_chin 4x7, ab_legraise 3x9",
    "09-27 light* walk 20 | mob_catcow 60 mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30"
   ]
  },
  "2026-09-28": {
   "phase": "1",
   "days": [
    "09-28 workout* 0/arms: curl_slow 4x18, tri_oh_slow 4x16, curl_hammer_slow 3x16, tri_diamond 3x10",
    "09-29 workout* 1/chest+legs+abs: push_slow 4x10, sq_split 4x10, chest_press_slow 3x10, hg_sldl 3x10, abl_kb_slow 3x12",
    "09-30 workout 2/back+arms: pull_chin 4x8/60, tri_diamond 4x11/60, rear_fly_slow 3x20/60, curl_hammer_slow 4x18/60, curl_slow 3x20/60, tri_oh_slow 3x18/60 | wu wu_circles wu_scap wu_angels | fin fin_swing 8x20/40 | cd fin_march_easy 300 mob_chest 30 mob_openbook 30 mob_child 45 | 59 of 60 min",
    "10-01 light walk 20 | mob_catcow 60 mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30",
    "10-02 workout 3/legs+shoulders: hg_sldl 4x10/60, press_db_slow 4x10/60, sq_split 3x10/60, raise_slow 4x16/60 | wu wu_circles wu_squat wu_legswing | fin fin_swing 8x20/40 | cd fin_march_easy 960 mob_wgs 30 mob_squat 45 mob_chest 30 | 59 of 60 min",
    "10-03 workout 4/chest+back+abs: chest_press_slow 4x10/60, rear_fly_slow 3x20/60, push_slow 3x10/60, pull_chin 4x8/60, ab_legraise 3x10/90 | wu wu_circles wu_scap wu_angels | fin fin_swing 8x20/40 | cd fin_march_easy 960 mob_chest 30 mob_openbook 30 mob_child 45 | 60 of 60 min",
    "10-04 light walk 20 | mob_catcow 60 mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30"
   ]
  },
  "2026-10-05": {
   "phase": "1",
   "days": [
    "10-05 workout 0/arms: curl_slow 4x20/60, tri_oh_slow 4x18/60, curl_hammer_slow 3x18/60, tri_diamond 3x11/60 | wu wu_circles wu_scap wu_angels | fin fin_swing 8x20/40 | cd fin_march_easy 1020 mob_catcow 60 mob_chest 30 mob_openbook 30 | 59 of 60 min",
    "10-06 workout 1/chest+legs+abs: push_slow 4x10/60, sq_split 4x10/60, chest_press_slow 3x10/60, hg_sldl 3x10/60, abl_kb_slow 3x14/90 | wu wu_scap wu_squat wu_legswing | fin fin_swing 8x20/40 | cd fin_march_easy 720 mob_wgs 30 mob_squat 45 mob_chest 30 | 60 of 60 min",
    "10-07 workout 2/back+arms: pull_chin 4x8/60, tri_diamond 4x11/60, rear_fly_slow 3x20/60, curl_hammer_slow 4x18/60, curl_slow 3x20/60, tri_oh_slow 3x18/60 | wu wu_circles wu_scap wu_angels | fin fin_swing 8x20/40 | cd fin_march_easy 300 mob_chest 30 mob_openbook 30 mob_child 45 | 59 of 60 min",
    "10-08 light walk 20 | mob_catcow 60 mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30",
    "10-09 workout 3/legs+shoulders: hg_sldl 4x10/60, press_db_slow 4x10/60, sq_split 3x10/60, raise_slow 4x16/60 | wu wu_circles wu_squat wu_legswing | fin fin_swing 8x20/40 | cd fin_march_easy 960 mob_wgs 30 mob_squat 45 mob_chest 30 | 59 of 60 min",
    "10-10 workout 4/chest+back+abs: chest_press_slow 4x10/60, rear_fly_slow 3x20/60, push_slow 3x10/60, pull_chin 4x8/60, ab_legraise 3x10/90 | wu wu_circles wu_scap wu_angels | fin fin_swing 8x20/40 | cd fin_march_easy 960 mob_chest 30 mob_openbook 30 mob_child 45 | 60 of 60 min",
    "10-11 light walk 20 | mob_catcow 60 mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30"
   ]
  },
  "2026-10-12": {
   "phase": "0.7 onramp",
   "days": [
    "10-12 workout 0/arms: curl_hammer_slow 2x18/60, tri_diamond 2x11/60, curl_slow 2x20/60, tri_oh_slow 2x18/60 | wu wu_circles wu_scap wu_angels | fin fin_swing 8x20/40 | cd fin_march_easy 1800 mob_catcow 60 mob_chest 30 mob_openbook 30 | 60 of 60 min",
    "10-13 workout 1/chest+legs+abs: chest_press_slow 2x10/150, push_slow 2x10/60, hg_sldl 3x10/60, ab_legraise 3x10/90 | wu wu_circles wu_scap wu_legswing | fin fin_swing 8x20/40 | cd fin_march_easy 1320 mob_catcow 60 mob_wgs 30 mob_chest 30 | 59 of 60 min",
    "10-14 workout 2/back+arms: pull_chin 2x8/60, tri_diamond 2x11/60, rear_fly_slow 2x20/60, curl_hammer_slow 2x18/60, curl_slow 2x20/60, tri_oh_slow 2x18/60 | wu wu_circles wu_scap wu_angels | fin fin_swing 8x20/40 | cd fin_march_easy 1320 mob_chest 30 mob_openbook 30 mob_child 45 | 59 of 60 min",
    "10-15 light walk 20 | mob_catcow 60 mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30",
    "10-16 workout 3/legs+shoulders: sq_split 2x10/60, raise_slow 4x16/60, hg_sldl 2x10/150 | wu wu_circles wu_squat wu_legswing | fin fin_swing 8x20/40 | cd fin_march_easy 1500 mob_wgs 30 mob_hipflexor 30 mob_squat 45 | 59 of 60 min",
    "10-17 workout 4/chest+back+abs: push_slow 2x10/60, pull_chin 2x8/60, chest_press_slow 2x10/60, rear_fly_slow 2x20/60, side_plank 3x20/90 | wu wu_circles wu_scap wu_angels | fin fin_swing 8x20/40 | cd fin_march_easy 1500 mob_chest 30 mob_openbook 30 mob_child 45 | 60 of 60 min",
    "10-18 light walk 20 | mob_catcow 60 mob_wgs 30 mob_squat 45 mob_chest 30 mob_openbook 30"
   ]
  },
  "streak": {
   "current": 16,
   "best": 16,
   "weekly": 2,
   "weeklyBest": 2,
   "freezeThisWeek": false
  },
  "sets": {
   "biceps": {
    "done": 7,
    "target": 14,
    "planned": 14
   },
   "triceps": {
    "done": 7,
    "target": 14,
    "planned": 14
   },
   "abs": {
    "done": 3,
    "target": 6,
    "planned": 6
   },
   "chest": {
    "done": 7,
    "target": 14,
    "planned": 14
   },
   "legs": {
    "done": 7,
    "target": 14,
    "planned": 14
   },
   "back": {
    "done": 0,
    "target": 14,
    "planned": 14
   },
   "shoulders": {
    "done": 0,
    "target": 8,
    "planned": 8
   }
  }
 },
 "diabetes61": {
  "2026-09-14": {
   "phase": "0.7 onramp",
   "days": [
    "09-14 workout* 0/chest+legs+arms+shoulders: bal_tandem 2x15, push_incline 2x10, sq_bw_power 1x15, curl_std 2x12, tri_oh_one 1x12, press_pike_incline 1x8",
    "09-15 light* walk 20 | mob_catcow 60 mob_wgs 30 mob_ankle 30 mob_squat 45 mob_chest 30",
    "09-16 workout* 1/back+arms+shoulders+abs: bal_tandem 2x20, row_door 2x10, tri_close_incline 2x10, curl_hammer 1x14, abl_crunch 1x12",
    "09-17 light* walk 20 | mob_catcow 60 mob_wgs 30 mob_ankle 30 mob_squat 45 mob_chest 30",
    "09-18 workout* 2/chest+legs+back+abs: chest_press_slow 1x12, sq_bw_power 2x15, row_door 1x11, ab_deadbug 2x8",
    "09-19 light* walk 20 | mob_catcow 60 mob_wgs 30 mob_ankle 30 mob_squat 45 mob_chest 30",
    "09-20 light* walk 20 | mob_catcow 60 mob_wgs 30 mob_ankle 30 mob_squat 45 mob_chest 30"
   ]
  },
  "2026-09-21": {
   "phase": "0.7 onramp",
   "days": [
    "09-21 workout* 0/chest+legs+arms+shoulders: bal_tandem 2x25, push_incline 2x11, sq_bw_power 1x15, curl_std 2x13, tri_oh_one 1x13, press_pike_incline 1x9",
    "09-22 light* walk 20 | mob_catcow 60 mob_wgs 30 mob_ankle 30 mob_squat 45 mob_chest 30",
    "09-23 workout* 1/back+arms+shoulders+abs: bal_tandem 2x30, row_door 2x12, tri_close_incline 2x11, curl_hammer 1x15, abl_crunch 1x13",
    "09-24 light* walk 20 | mob_catcow 60 mob_wgs 30 mob_ankle 30 mob_squat 45 mob_chest 30",
    "09-25 workout* 2/chest+legs+back+abs: chest_press_slow 1x13, sq_bw_power 2x15, row_door 1x13, ab_deadbug 2x9",
    "09-26 light* walk 20 | mob_catcow 60 mob_wgs 30 mob_ankle 30 mob_squat 45 mob_chest 30",
    "09-27 light* walk 20 | mob_catcow 60 mob_wgs 30 mob_ankle 30 mob_squat 45 mob_chest 30"
   ]
  },
  "2026-09-28": {
   "phase": "1",
   "days": [
    "09-28 workout* 0/chest+legs+arms+shoulders: bal_tandem 2x35, push_incline 2x10, curl_hammer 2x16, sq_bw_power 2x12, curl_std 2x14, press_pike_incline 1x10",
    "09-29 light* walk 20 | mob_catcow 60 mob_wgs 30 mob_ankle 30 mob_squat 45 mob_chest 30",
    "09-30 workout 1/back+arms+shoulders+abs: bal_tandem~ 2x40/45, row_door 2x10/75, tri_close_incline 2x12/75, rear_towel 2x20/75, abl_crunch 2x14/75 | wu wu_march wu_circles wu_heel wu_squat wu_scap | fin fin_march 4x20/40 | cd  | 28 of 30 min",
    "10-01 light walk 20 | mob_catcow 60 mob_wgs 30 mob_ankle 30 mob_squat 45 mob_chest 30",
    "10-02 workout 2/chest+legs+back+abs: chest_press_slow 2x10/75, sq_bw_power! 3x12/75, push_incline 2x10/75, row_door 2x10/75, ab_deadbug 3x10/75 | wu wu_march wu_circles wu_heel wu_squat wu_scap | fin fin_march 4x20/40 | cd  | 29 of 30 min",
    "10-03 light walk 20 | mob_catcow 60 mob_wgs 30 mob_ankle 30 mob_squat 45 mob_chest 30",
    "10-04 light walk 20 | mob_catcow 60 mob_wgs 30 mob_ankle 30 mob_squat 45 mob_chest 30"
   ]
  },
  "2026-10-05": {
   "phase": "1",
   "days": [
    "10-05 workout 0/chest+legs+arms+shoulders: bal_tandem~ 2x40/45, push_incline 2x10/75, curl_hammer 2x17/75, sq_bw_power! 2x12/75, curl_std 2x15/75, press_pike_incline 1x10/105 | wu wu_march wu_circles wu_heel wu_squat wu_scap | fin fin_march 4x20/40 | cd  | 30 of 30 min",
    "10-06 light walk 20 | mob_catcow 60 mob_wgs 30 mob_ankle 30 mob_squat 45 mob_chest 30",
    "10-07 workout 1/back+arms+shoulders+abs: bal_tandem~ 2x40/45, row_door 2x10/75, tri_close_incline 2x12/75, rear_towel 2x20/75, raise 1x14/75, abl_crunch 2x14/75 | wu wu_march wu_circles wu_heel wu_squat wu_scap | fin fin_march 4x20/40 | cd  | 29 of 30 min",
    "10-08 light walk 20 | mob_catcow 60 mob_wgs 30 mob_ankle 30 mob_squat 45 mob_chest 30",
    "10-09 workout 2/chest+legs+back+abs: chest_press_slow 2x10/75, sq_bw_power! 3x12/75, push_incline 2x10/75, row_door 2x10/75, ab_deadbug 3x10/75 | wu wu_march wu_circles wu_heel wu_squat wu_scap | fin fin_march 4x20/40 | cd  | 29 of 30 min",
    "10-10 light walk 20 | mob_catcow 60 mob_wgs 30 mob_ankle 30 mob_squat 45 mob_chest 30",
    "10-11 light walk 20 | mob_catcow 60 mob_wgs 30 mob_ankle 30 mob_squat 45 mob_chest 30"
   ]
  },
  "2026-10-12": {
   "phase": "0.7 onramp",
   "days": [
    "10-12 workout 0/chest+legs+arms+shoulders: bal_tandem~ 2x40/45, chest_press_slow 1x14/75, sq_bw_power! 2x15/75, curl_hammer 1x17/75, tri_close_incline 2x12/75 | wu wu_march wu_circles wu_heel wu_squat wu_scap | fin fin_march 5x20/40 | cd mob_ankle 30 mob_squat 45 mob_chest 30 | 28 of 30 min",
    "10-13 light walk 20 | mob_catcow 60 mob_wgs 30 mob_ankle 30 mob_squat 45 mob_chest 30",
    "10-14 workout 1/back+arms+shoulders+abs: bal_tandem~ 2x40/45, row_door 1x14/75, tri_oh_one 1x14/75, curl_std 2x15/75, press_pike_incline 1x10/75, ab_deadbug 2x10/75 | wu wu_march wu_circles wu_heel wu_squat wu_scap | fin fin_march 4x20/40 | cd mob_catcow 60 mob_squat 45 mob_chest 30 | 30 of 30 min",
    "10-15 light walk 20 | mob_catcow 60 mob_wgs 30 mob_ankle 30 mob_squat 45 mob_chest 30",
    "10-16 workout 2/chest+legs+back+abs: push_incline 2x12/75, row_door 2x14/75, sq_bw_power! 1x15/105, side_knee 1x20/105 | wu wu_march wu_circles wu_heel wu_squat wu_scap | fin fin_march 8x20/40 | cd mob_chest 45 mob_openbook 45 mob_child 45 | 28 of 30 min",
    "10-17 light walk 20 | mob_catcow 60 mob_wgs 30 mob_ankle 30 mob_squat 45 mob_chest 30",
    "10-18 light walk 20 | mob_catcow 60 mob_wgs 30 mob_ankle 30 mob_squat 45 mob_chest 30"
   ]
  },
  "streak": {
   "current": 16,
   "best": 16,
   "weekly": 2,
   "weeklyBest": 2,
   "freezeThisWeek": false
  },
  "sets": {
   "biceps": {
    "done": 4,
    "target": 4,
    "planned": 4
   },
   "triceps": {
    "done": 0,
    "target": 2,
    "planned": 2
   },
   "abs": {
    "done": 0,
    "target": 4,
    "planned": 5
   },
   "chest": {
    "done": 2,
    "target": 6,
    "planned": 6
   },
   "legs": {
    "done": 2,
    "target": 5,
    "planned": 5
   },
   "back": {
    "done": 0,
    "target": 6,
    "planned": 6
   },
   "shoulders": {
    "done": 1,
    "target": 1,
    "planned": 1
   }
  }
 },
 "norest": {
  "2026-09-14": {
   "phase": "0.8 onramp",
   "days": [
    "09-14 workout* 0/arms+shoulders: sq_split 1x10, tri_dip_bent 2x8",
    "09-15 workout* 1/legs+abs: push_std 2x8, abl_crunch 1x12",
    "09-16 workout* 2/arms+shoulders: curl_towel 2x20, raise_prone_y 1x10",
    "09-17 workout* 3/chest+back: sq_split 2x11, curl_towel 1x25",
    "09-18 workout* 4/legs+abs: row_door 1x10, ab_revcrunch 2x10",
    "09-19 workout* 5/chest+back: row_door 2x11, curl_towel 2x30",
    "09-20 rest"
   ]
  },
  "2026-09-21": {
   "phase": "1",
   "days": [
    "09-21 workout* 0/arms+shoulders: sq_split 1x12, tri_dip_bent 2x9",
    "09-22 workout* 1/legs+abs: sq_split 1x14, row_door 2x12",
    "09-23 workout* 2/arms+shoulders: curl_towel 1x35, tri_close_knee 2x8",
    "09-24 workout* 3/chest+back: push_std 1x9, abl_crunch 2x14",
    "09-25 workout* 4/legs+abs: hg_bridge1 2x10, row_door 1x14",
    "09-26 workout* 5/chest+back: push_std 2x10, row_door 2x16, rear_ytw 2x6",
    "09-27 rest"
   ]
  },
  "2026-09-28": {
   "phase": "1",
   "days": [
    "09-28 workout* 0/arms+shoulders: curl_towel 2x40, tri_dip_bent 2x10",
    "09-29 workout* 1/legs+abs: sq_split 1x16, row_door 1x18",
    "09-30 workout 2/arms+shoulders: raise_prone_y 2x11/60, abl_crunch 2x16/60 | wu wu_circles wu_scap | fin fin_pulse 3x20/40 | cd mob_catcow 60 | 14 of 15 min",
    "10-01 workout 3/chest+back: push_std 3x11/60, row_door 2x20/60 | wu wu_circles wu_scap | fin fin_pulse 3x20/40 | cd mob_chest 30 | 14 of 15 min",
    "10-02 workout 4/legs+abs: push_std 2x11/90, ab_revcrunch 2x11/60 | wu wu_circles wu_scap | fin fin_pulse 3x20/40 | cd mob_catcow 60 | 14 of 15 min",
    "10-03 workout 5/chest+back: sq_split 2x18/60, curl_towel 1x45/60 | wu wu_circles wu_squat | fin fin_pulse 3x20/40 | cd mob_wgs 30 | 15 of 15 min",
    "10-04 rest"
   ]
  },
  "2026-10-05": {
   "phase": "1",
   "days": [
    "10-05 workout 0/arms+shoulders: curl_towel 1x45/60, tri_dip_bent 2x11/60 | wu wu_circles wu_scap wu_angels | fin fin_pulse 4x20/40 | cd mob_catcow 60 mob_chest 30 mob_openbook 30 | 15 of 15 min",
    "10-06 workout 1/legs+abs: sq_split 1x18/60, row_door 1x20/60 | wu wu_scap wu_angels wu_squat | fin fin_pulse 4x20/40 | cd mob_wgs 30 mob_squat 45 mob_child 45 | 14 of 15 min",
    "10-07 workout 2/arms+shoulders: row_door 1x20/90, curl_towel 1x45/60, raise_prone_y 1x11/60 | wu wu_circles wu_scap wu_angels | fin fin_pulse 4x20/40 | cd  | 14 of 15 min",
    "10-08 workout 3/chest+back: push_std 2x11/60, sq_split 1x18/60 | wu wu_circles wu_scap wu_squat | fin fin_pulse 4x20/40 | cd mob_squat 45 mob_chest 30 mob_openbook 30 | 15 of 15 min",
    "10-09 workout 4/legs+abs: tri_dip_bent 1x11/60, ab_revcrunch 2x11/60 | wu wu_circles wu_scap wu_legswing | fin fin_pulse 4x20/40 | cd mob_catcow 60 mob_wgs 30 mob_chest 30 | 15 of 15 min",
    "10-10 workout 5/chest+back: push_std 2x11/90, row_door 1x20/90 | wu wu_circles wu_scap wu_angels | fin fin_pulse 4x20/40 | cd  | 14 of 15 min",
    "10-11 rest"
   ]
  },
  "2026-10-12": {
   "phase": "0.7 onramp",
   "days": [
    "10-12 workout 0/arms+shoulders: curl_towel 1x45/60, tri_close_knee 2x9/60 | wu wu_circles wu_scap wu_angels | fin fin_pulse 4x20/40 | cd mob_catcow 60 mob_chest 30 mob_openbook 30 | 14 of 15 min",
    "10-13 workout 1/legs+abs: tri_close_knee 1x9/60, ab_revcrunch 2x11/60 | wu wu_circles wu_scap wu_legswing | fin fin_pulse 4x20/40 | cd mob_catcow 60 mob_wgs 30 mob_hipflexor 30 | 14 of 15 min",
    "10-14 workout 2/arms+shoulders: row_door 1x20/60, tri_dip_bent 2x11/60 | wu wu_circles wu_scap wu_angels | fin fin_pulse 4x20/40 | cd mob_chest 30 mob_openbook 30 mob_child 45 | 14 of 15 min",
    "10-15 workout 3/chest+back: push_std 2x11/60, hg_bridge1 1x11/60 | wu wu_circles wu_scap wu_legswing | fin fin_pulse 4x20/40 | cd mob_wgs 30 mob_chest 30 mob_openbook 30 | 14 of 15 min",
    "10-16 workout 4/legs+abs: sq_split 1x18/60, raise_prone_y 1x11/60 | wu wu_circles wu_angels wu_squat | fin fin_pulse 4x20/40 | cd mob_catcow 60 mob_wgs 30 mob_squat 45 | 14 of 15 min",
    "10-17 workout 5/chest+back: row_door 2x20/90, curl_towel 1x45/30 | wu wu_circles wu_scap wu_angels | fin fin_pulse 4x20/40 | cd  | 15 of 15 min",
    "10-18 rest"
   ]
  },
  "streak": {
   "current": 14,
   "best": 14,
   "weekly": 2,
   "weeklyBest": 2,
   "freezeThisWeek": false
  },
  "sets": {
   "biceps": {
    "done": 2,
    "target": 3,
    "planned": 3
   },
   "triceps": {
    "done": 2,
    "target": 2,
    "planned": 2
   },
   "abs": {
    "done": 0,
    "target": 4,
    "planned": 4
   },
   "chest": {
    "done": 0,
    "target": 5,
    "planned": 5
   },
   "legs": {
    "done": 1,
    "target": 3,
    "planned": 3
   },
   "back": {
    "done": 1,
    "target": 3,
    "planned": 3
   },
   "shoulders": {
    "done": 0,
    "target": 2,
    "planned": 2
   }
  }
 },
 "owner": {
  "2026-09-14": {
   "phase": "0.7 onramp",
   "days": [
    "09-14 workout* 0/arms+back+abs: curl_1arm 2x12, row_door 2x10, curl_1arm 1x12",
    "09-15 light* walk 12 | mob_catcow 60 mob_wgs 30 mob_chest 30 mob_openbook 30 mob_child 45",
    "09-16 workout* 1/arms+legs+shoulders+abs: tri_oh_one 1x12, sq_split 2x10, press_pike_incline 2x8, abl_crunch 2x12",
    "09-17 light* walk 12 | mob_catcow 60 mob_wgs 30 mob_chest 30 mob_openbook 30 mob_child 45",
    "09-18 workout* 2/arms+chest+abs: hammer_1arm 1x14, tri_close_incline 3x10, push_incline 2x10, ab_revcrunch 2x10",
    "09-19 light* walk 12 | mob_catcow 60 mob_wgs 30 mob_chest 30 mob_openbook 30 mob_child 45",
    "09-20 light* walk 12 | mob_catcow 60 mob_wgs 30 mob_chest 30 mob_openbook 30 mob_child 45"
   ]
  },
  "2026-09-21": {
   "phase": "0.7 onramp",
   "days": [
    "09-21 workout* 0/arms+back+abs: curl_1arm 2x14, tri_oh_one 2x14, row_door 2x11, curl_1arm 1x14",
    "09-22 light* walk 12 | mob_catcow 60 mob_wgs 30 mob_chest 30 mob_openbook 30 mob_child 45",
    "09-23 workout* 1/arms+legs+shoulders+abs: sq_split 2x11, press_pike_incline 2x9, abl_crunch 2x14",
    "09-24 light* walk 12 | mob_catcow 60 mob_wgs 30 mob_chest 30 mob_openbook 30 mob_child 45",
    "09-25 workout* 2/arms+chest+abs: hammer_1arm 1x16, tri_close_incline 2x11, push_incline 2x11, ab_revcrunch 2x11",
    "09-26 light* walk 12 | mob_catcow 60 mob_wgs 30 mob_chest 30 mob_openbook 30 mob_child 45",
    "09-27 light* walk 12 | mob_catcow 60 mob_wgs 30 mob_chest 30 mob_openbook 30 mob_child 45"
   ]
  },
  "2026-09-28": {
   "phase": "1",
   "days": [
    "09-28 workout* 0/arms+back+abs: curl_1arm 2x16, row_door 2x12, curl_1arm 0x16",
    "09-29 light* walk 12 | mob_catcow 60 mob_wgs 30 mob_chest 30 mob_openbook 30 mob_child 45",
    "09-30 workout 1/arms+legs+shoulders+abs: curl_hammer 1x18/60, press_pike_incline 1x10/60, sq_split 2x12/60, row_door 2x14/60, abl_crunch 2x16/60 | wu wu_circles wu_angels wu_squat | fin - | cd  | 18 of 20 min",
    "10-01 light walk 12 | mob_catcow 60 mob_wgs 30 mob_chest 30 mob_openbook 30 mob_child 45",
    "10-02 workout 2/arms+chest+abs: curl_std 2x18/60, push_incline 2x12/60, tri_oh_one 2x16/30, ab_revcrunch 2x12/60 | wu wu_circles wu_scap wu_legswing | fin - | cd  | 19 of 20 min",
    "10-03 light walk 12 | mob_catcow 60 mob_wgs 30 mob_chest 30 mob_openbook 30 mob_child 45",
    "10-04 light walk 12 | mob_catcow 60 mob_wgs 30 mob_chest 30 mob_openbook 30 mob_child 45"
   ]
  },
  "2026-10-05": {
   "phase": "1",
   "days": [
    "10-05 workout 0/arms+back+abs: curl_std 2x18/60, row_door 3x14/90, abl_crunch 2x16/60 | wu wu_circles wu_scap wu_angels | fin - | cd  | 19 of 20 min",
    "10-06 light walk 12 | mob_catcow 60 mob_wgs 30 mob_chest 30 mob_openbook 30 mob_child 45",
    "10-07 workout 1/arms+legs+shoulders+abs: curl_hammer 1x18/60, press_pike_incline 1x10/60, tri_oh_one 1x16/60, sq_split 2x12/60, ab_revcrunch 3x12/60 | wu wu_circles wu_squat wu_legswing | fin - | cd  | 20 of 20 min",
    "10-08 light walk 12 | mob_catcow 60 mob_wgs 30 mob_chest 30 mob_openbook 30 mob_child 45",
    "10-09 workout 2/arms+chest+abs: curl_std 4x18/60, push_incline 2x12/60, tri_close_incline 3x12/60 | wu wu_circles wu_scap wu_angels | fin - | cd  | 19 of 20 min",
    "10-10 light walk 12 | mob_catcow 60 mob_wgs 30 mob_chest 30 mob_openbook 30 mob_child 45",
    "10-11 light walk 12 | mob_catcow 60 mob_wgs 30 mob_chest 30 mob_openbook 30 mob_child 45"
   ]
  },
  "2026-10-12": {
   "phase": "0.7 onramp",
   "days": [
    "10-12 workout 0/arms+back+abs: curl_std 1x18/90, tri_oh_one 2x16/60, row_door 2x14/60 | wu wu_circles wu_scap wu_angels | fin - | cd mob_catcow 60 mob_chest 30 mob_child 45 | 19 of 20 min",
    "10-13 light walk 12 | mob_catcow 60 mob_wgs 30 mob_chest 30 mob_openbook 30 mob_child 45",
    "10-14 workout 1/arms+legs+shoulders+abs: tri_close_incline 2x12/60, hg_bridge1 2x10/60, raise 2x14/60, abl_crunch 1x16/60 | wu wu_circles wu_scap wu_legswing | fin - | cd  | 19 of 20 min",
    "10-15 light walk 12 | mob_catcow 60 mob_wgs 30 mob_chest 30 mob_openbook 30 mob_child 45",
    "10-16 workout 2/arms+chest+abs: curl_hammer 2x18/60, chest_press_slow 2x12/60, ab_revcrunch 3x12/90 | wu wu_circles wu_scap wu_legswing | fin - | cd  | 19 of 20 min",
    "10-17 light walk 12 | mob_catcow 60 mob_wgs 30 mob_chest 30 mob_openbook 30 mob_child 45",
    "10-18 light walk 12 | mob_catcow 60 mob_wgs 30 mob_chest 30 mob_openbook 30 mob_child 45"
   ]
  },
  "streak": {
   "current": 16,
   "best": 16,
   "weekly": 2,
   "weeklyBest": 2,
   "freezeThisWeek": false
  },
  "sets": {
   "biceps": {
    "done": 2,
    "target": 5,
    "planned": 5
   },
   "triceps": {
    "done": 0,
    "target": 2,
    "planned": 2
   },
   "abs": {
    "done": 0,
    "target": 4,
    "planned": 4
   },
   "chest": {
    "done": 0,
    "target": 2,
    "planned": 2
   },
   "legs": {
    "done": 0,
    "target": 2,
    "planned": 2
   },
   "back": {
    "done": 2,
    "target": 4,
    "planned": 4
   },
   "shoulders": {
    "done": 0,
    "target": 1,
    "planned": 1
   }
  }
 },
 "owner4": {
  "2026-09-14": {
   "phase": "0.7 onramp",
   "days": [
    "09-14 workout* 0/arms+chest+back+shoulders: curl_std 3x12, tri_oh_one 2x12, push_incline 2x10, row_door 2x10",
    "09-15 workout* 1/legs+abs: sq_split 2x10, abl_crunch 2x12",
    "09-16 light* walk 12 | mob_catcow 60 mob_wgs 30 mob_hipflexor 30 mob_squat 45 mob_chest 30",
    "09-17 workout* 2/arms+chest+back+shoulders: curl_hammer 2x14, tri_close_incline 3x10, row_door 2x11, raise 2x14",
    "09-18 workout* 3/legs+abs: hg_bridge1 2x10, ab_revcrunch 3x10",
    "09-19 light* walk 12 | mob_catcow 60 mob_wgs 30 mob_hipflexor 30 mob_squat 45 mob_chest 30",
    "09-20 light* walk 12 | mob_catcow 60 mob_wgs 30 mob_hipflexor 30 mob_squat 45 mob_chest 30"
   ]
  },
  "2026-09-21": {
   "phase": "0.7 onramp",
   "days": [
    "09-21 workout* 0/arms+chest+back+shoulders: curl_std 3x14, tri_oh_one 2x14, push_incline 2x11, row_door 2x12",
    "09-22 workout* 1/legs+abs: sq_split 2x11, abl_crunch 2x14",
    "09-23 light* walk 12 | mob_catcow 60 mob_wgs 30 mob_hipflexor 30 mob_squat 45 mob_chest 30",
    "09-24 workout* 2/arms+chest+back+shoulders: curl_hammer 2x16, tri_close_incline 3x11, row_door 1x14, raise 2x16",
    "09-25 workout* 3/legs+abs: hg_bridge1 2x11, ab_revcrunch 3x11",
    "09-26 light* walk 12 | mob_catcow 60 mob_wgs 30 mob_hipflexor 30 mob_squat 45 mob_chest 30",
    "09-27 light* walk 12 | mob_catcow 60 mob_wgs 30 mob_hipflexor 30 mob_squat 45 mob_chest 30"
   ]
  },
  "2026-09-28": {
   "phase": "1",
   "days": [
    "09-28 workout* 0/arms+chest+back+shoulders: curl_std 3x16, push_incline 3x12, tri_oh_one 3x16, press_pike_incline 2x8",
    "09-29 workout* 1/legs+abs: sq_split 3x12, abl_crunch 3x16",
    "09-30 light walk 12 | mob_catcow 60 mob_wgs 30 mob_hipflexor 30 mob_squat 45 mob_chest 30",
    "10-01 workout 2/arms+chest+back+shoulders: curl_hammer 3x18/60, tri_close_incline 2x12/60, tri_oh_one 2x18/60, row_door 3x16/60 | wu wu_circles wu_scap wu_angels | fin - | cd  | 24 of 25 min",
    "10-02 workout 3/legs+abs: curl_std 2x18/60, hg_bridge1 2x12/60, ab_revcrunch 3x12/90 | wu wu_circles wu_squat wu_legswing | fin - | cd fin_march_easy 180 mob_catcow 60 mob_wgs 30 mob_chest 30 | 24 of 25 min",
    "10-03 light walk 12 | mob_catcow 60 mob_wgs 30 mob_hipflexor 30 mob_squat 45 mob_chest 30",
    "10-04 light walk 12 | mob_catcow 60 mob_wgs 30 mob_hipflexor 30 mob_squat 45 mob_chest 30"
   ]
  },
  "2026-10-05": {
   "phase": "1",
   "days": [
    "10-05 workout 0/arms+chest+back+shoulders: curl_std 3x18/60, push_incline 2x14/60, tri_oh_one 3x18/30, press_pike_incline 2x9/90 | wu wu_circles wu_scap wu_angels | fin - | cd  | 25 of 25 min",
    "10-06 workout 1/legs+abs: curl_hammer 2x18/60, sq_split 2x14/60, abl_crunch 3x18/90 | wu wu_circles wu_squat wu_legswing | fin - | cd mob_catcow 60 mob_squat 45 mob_chest 45 | 23 of 25 min",
    "10-07 light walk 12 | mob_catcow 60 mob_wgs 30 mob_hipflexor 30 mob_squat 45 mob_chest 30",
    "10-08 workout 2/arms+chest+back+shoulders: curl_std 3x18/60, tri_close_incline 2x12/60, tri_oh_one 2x18/60, row_door 3x16/60 | wu wu_circles wu_scap wu_angels | fin - | cd  | 24 of 25 min",
    "10-09 workout 3/legs+abs: hg_bridge1 3x12/90, ab_revcrunch 3x12/90 | wu wu_circles wu_squat wu_legswing | fin - | cd mob_catcow 60 mob_wgs 30 mob_9090 45 | 23 of 25 min",
    "10-10 light walk 12 | mob_catcow 60 mob_wgs 30 mob_hipflexor 30 mob_squat 45 mob_chest 30",
    "10-11 light walk 12 | mob_catcow 60 mob_wgs 30 mob_hipflexor 30 mob_squat 45 mob_chest 30"
   ]
  },
  "2026-10-12": {
   "phase": "0.7 onramp",
   "days": [
    "10-12 workout 0/arms+chest+back+shoulders: curl_std 3x18/90, tri_oh_one 2x18/60, row_door 3x16/60 | wu wu_circles wu_scap wu_angels | fin - | cd mob_catcow 60 mob_chest 30 | 24 of 25 min",
    "10-13 workout 1/legs+abs: hg_bridge1 2x12/90, abl_crunch 2x18/90 | wu wu_circles wu_squat wu_legswing | fin fin_march 4x20/40 | cd mob_catcow 60 mob_wgs 30 mob_squat 45 | 22 of 25 min",
    "10-14 light walk 12 | mob_catcow 60 mob_wgs 30 mob_hipflexor 30 mob_squat 45 mob_chest 30",
    "10-15 workout 2/arms+chest+back+shoulders: curl_hammer 2x18/60, tri_close_incline 3x12/60, push_incline 2x14/90, press_pike_incline 2x9/90 | wu wu_circles wu_scap wu_angels | fin - | cd mob_catcow 60 mob_chest 30 mob_openbook 30 | 23 of 25 min",
    "10-16 workout 3/legs+abs: sq_split 2x14/90, ab_revcrunch 3x12/90 | wu wu_circles wu_squat wu_legswing | fin fin_march 4x20/40 | cd mob_catcow 60 mob_wgs 30 mob_squat 45 | 23 of 25 min",
    "10-17 light walk 12 | mob_catcow 60 mob_wgs 30 mob_hipflexor 30 mob_squat 45 mob_chest 30",
    "10-18 light walk 12 | mob_catcow 60 mob_wgs 30 mob_hipflexor 30 mob_squat 45 mob_chest 30"
   ]
  },
  "streak": {
   "current": 16,
   "best": 16,
   "weekly": 2,
   "weeklyBest": 2,
   "freezeThisWeek": false
  },
  "sets": {
   "biceps": {
    "done": 3,
    "target": 8,
    "planned": 8
   },
   "triceps": {
    "done": 3,
    "target": 7,
    "planned": 7
   },
   "abs": {
    "done": 3,
    "target": 6,
    "planned": 6
   },
   "chest": {
    "done": 3,
    "target": 3,
    "planned": 2
   },
   "legs": {
    "done": 3,
    "target": 5,
    "planned": 5
   },
   "back": {
    "done": 0,
    "target": 3,
    "planned": 3
   },
   "shoulders": {
    "done": 2,
    "target": 2,
    "planned": 2
   }
  }
 }
};
