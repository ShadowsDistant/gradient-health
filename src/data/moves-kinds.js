/* 1.16's moves: what the other kinds of session need beside the strength ladders. Low-impact
 * circuit stations and steady indoor cardio, the shapes of a standing and a floor flow, a
 * Pilates-style mat, a few stretches, no-bend core holds and balance drills (the templates are in
 * src/kinds.js; the doses and sources in the 1.16 research, sections A1 to A8).
 * Loads right after moves-access.js and adds to GH.moves with its helpers (GH.movesAccess). None of
 * these is in a strength ladder: the kinds' sessions name them, and a plan of your own can.
 * Every move says what it asks of the body with the same tags as moves-access.js, so the gates in
 * src/access.js (kindGate, why) leave out what a condition rules out. since: 16.
 */
(function (G) {
  'use strict';
  const GH = G.GH || (G.GH = {});
  const MV = GH.moves, AX = GH.movesAccess;
  if (!MV || !AX) throw new Error('moves-kinds: load moves.js and moves-access.js first');
  const F = MV.FORMS;
  const { merge, ce, iso, cyc, move } = AX;

  /* ------------------------------------------------------------------ shared poses */
  const FLOOR = { joint: 'anN', at: [0, -8] };
  const st = (o) => merge({ t: 0, aN: { s: 4, e: 10 }, lN: { h: 0, k: 2 } }, o || {});
  const sup = (o) => merge({ t: -90, n: 0, aN: { s: 0, e: 0 }, lN: { h: 0, k: 0, flat: false, a: 30 } }, o || {});
  const SUPINE_HIP = { joint: 'hip', at: [0, -11] };
  const HOOK = { h: 45, k: 92 };
  const TABLE_TOP = { h: 90, k: 90, flat: false, a: 10 };
  const PRONE = { joint: 'hip', at: [0, -10] };
  const prone = (o) => merge({ t: 90, n: 0, lN: { h: 3, k: 0, flat: false, a: 76 } }, o || {});
  const hold = (a, o, ms) => ({ poses: { a, a2: merge(a, o) }, rep: iso('a', 'a2', ms || 2600) });
  const SQUAT = { t: 30, n: -12, lN: { h: 114, k: 109 } };

  /* ------------------------------------------------------------------ circuits and steady cardio */
  // Squat to calf raise: down, up, and on up onto the toes (the heels lift as the arms swing back).
  F.squatCalf = {
    view: 'side', pin: { joint: 'toN', at: [16, -8] }, key: 'b',
    poses: {
      a: { t: 0, aN: { s: 10, e: 10 }, lN: { h: 0, k: 2, fd: 90 } },
      b: merge(SQUAT, { aN: { s: 100, e: 6 }, lN: { fd: 90 } }),
      c: { at: [16, -3.5], t: 0, aN: { s: -14, e: 8 }, lN: { h: 0, k: 0, fd: 50 } },
    },
    rep: [{ to: 'b', ms: 800, hold: 80, ph: 'ecc' }, { to: 'a', ms: 600, hold: 0, ph: 'con' }, { to: 'c', ms: 300, hold: 250, ph: 'con' }, { to: 'a', ms: 350, hold: 60, ph: 'move' }],
    muscles: ['quads', 'glutes', 'calves'], prime: 2,
  };
  // Squat, then stand and reach both arms overhead.
  F.reachSquat = {
    view: 'side', pin: FLOOR, key: 'c',
    poses: { a: st({ aN: { s: 20, e: 20 } }), b: merge(SQUAT, { aN: { s: 70, e: 30 } }), c: st({ t: -2, aN: { s: 174, e: 4 } }) },
    rep: [{ to: 'b', ms: 800, hold: 80, ph: 'ecc' }, { to: 'c', ms: 800, hold: 250, ph: 'con' }, { to: 'a', ms: 450, hold: 60, ph: 'move' }],
    muscles: ['quads', 'glutes', 'frontDelts'], prime: 2,
  };
  // One weight at the chest: squat, then stand and press it overhead. The legs drive up with the
  // weight still at the chest (u: nearly standing), and the press carries on from there as the
  // legs finish.
  F.thruster = merge(F.goblet, {
    key: 'c',
    poses: {
      a: st({ aN: { s: 22, e: 128 } }), b: merge(SQUAT, { aN: { s: 22, e: 128 } }),
      u: st({ t: 6, aN: { s: 28, e: 120 }, lN: { h: 20, k: 30 } }), c: st({ t: -2, aN: { s: 172, e: 8 } }),
    },
    rep: [{ to: 'b', ms: 900, hold: 80, ph: 'ecc' }, { to: 'u', ms: 460, hold: 0, ph: 'con', through: true }, { to: 'c', ms: 340, hold: 250, ph: 'con' }, { to: 'a', ms: 550, hold: 80, ph: 'move' }],
    muscles: ['quads', 'glutes', 'frontDelts', 'triceps'], prime: 2,
  });
  // Standing knee to elbow: hands by the ears, a knee drives up as the ribs curl down toward it, then
  // the other. The feet peel off and set down as in the march; the legs turn with the trunk.
  const LEG_STAND = { h: 0, k: 3, flat: true }, LEG_PEEL = { h: 17, k: 37, flat: false, a: -4 }, LEG_HIGH = { h: 84, k: 96, flat: false, a: 18 };
  const kneeUp = (t, n, lN, lF) => ({ t, n, aN: { s: 148 - t, e: 150 }, lN: Object.assign({}, lN, { h: lN.h + t }), lF: Object.assign({}, lF, { h: lF.h + t }) });
  F.kneeElbow = {
    view: 'side', pin: { joint: 'hip', at: [0, -93] }, key: 'a',
    poses: { m: kneeUp(0, 0, LEG_STAND, LEG_STAND), pa: kneeUp(5, -3, LEG_PEEL, LEG_STAND), a: kneeUp(18, -10, LEG_HIGH, LEG_STAND), pb: kneeUp(5, -3, LEG_STAND, LEG_PEEL), b: kneeUp(18, -10, LEG_STAND, LEG_HIGH) },
    rep: [
      { to: 'pa', ms: 160, hold: 0, ph: 'con', through: true }, { to: 'a', ms: 330, hold: 120, ph: 'con' }, { to: 'pa', ms: 300, hold: 0, ph: 'ecc', through: true }, { to: 'm', ms: 160, hold: 40, ph: 'ecc' },
      { to: 'pb', ms: 160, hold: 0, ph: 'con', through: true }, { to: 'b', ms: 330, hold: 120, ph: 'con' }, { to: 'pb', ms: 300, hold: 0, ph: 'ecc', through: true }, { to: 'm', ms: 160, hold: 40, ph: 'ecc' },
    ],
    muscles: ['abs', 'hipFlexors', 'obliques'],
  };
  // Side step with a reach (front view): step out and tap, both arms sweeping up overhead, and back.
  const TAP = (at, n, f, arms) => ({ at, aN: { s: arms, e: 8 }, lN: { flat: true }, lF: { flat: true }, ik: { anN: n, anF: f } });
  F.stepReach = {
    view: 'front', pin: { joint: 'hip' }, key: 'c', armLayer: 'front',
    poses: {
      a: TAP([0, -92], [9, -8], [-9, -8], 12), b: TAP([3, -91], [22, -16], [-9, -8], 90), c: TAP([7, -89], [32, -8], [-9, -8], 164),
      d: TAP([-3, -91], [9, -8], [-22, -16], 90), e: TAP([-7, -89], [9, -8], [-32, -8], 164),
    },
    // (b and d are on the way: the arms sweep and the foot swings through them without a stop.)
    rep: ['b', 'c', 'b', 'a', 'd', 'e', 'd', 'a'].map((to) => (to === 'b' || to === 'd' ? { to, ms: 320, hold: 0, ph: 'move', through: true } : { to, ms: 320, hold: 40, ph: 'move' })),
    muscles: ['glutes', 'sideDelts', 'calves'],
  };
  // Skater steps (front view): a wide step to one side, the body leaning over that knee, the other
  // foot lifting behind (its shin drawn short) and the far hand reaching across, then the same to
  // the other side. Between the two the stepping foot lands wide while the other is still down (m),
  // each on the spot it stands on, so neither slides (and the step eases down onto it). The
  // standing leg is drawn a little short: its knee bends forward over the toes, not out to the side.
  // The trunk drawn short leans it forward from the hips; each arm's depth swings the far one
  // forward and the near one back, as the 3D figure shows them.
  const REACH = { s: -14, e: 40 }, BACK = { s: 22, e: 20 };
  const skate = (k) => ({
    at: [26 * k, -82], t: 9 * k, n: -3 * k, ts: 0.93,
    aN: k > 0 ? BACK : REACH, aF: k > 0 ? REACH : BACK,
    depth: k > 0 ? { elN: -8, wrN: -18, elF: 16, wrF: 34 } : { elN: 16, wrN: 34, elF: -8, wrF: -18 },
    lN: { flat: k > 0 }, lF: { flat: k < 0 }, sc: k > 0 ? { thN: 0.86, shN: 0.86, shF: 0.5 } : { thF: 0.86, shF: 0.86, shN: 0.5 },
    ik: k > 0 ? { anN: [32, -8], anF: [13, -30] } : { anN: [-13, -30], anF: [-32, -8] },
  });
  F.skater = {
    view: 'front', pin: { joint: 'hip' }, key: 'l', armLayer: 'front',
    poses: {
      l: skate(1), r: skate(-1),
      m: { at: [0, -84], t: 0, ts: 0.985, aN: { s: 16, e: 26 }, aF: { s: 16, e: 26 }, depth: { elN: 2, wrN: 6, elF: 2, wrF: 6 }, lN: { flat: true }, lF: { flat: true }, ik: { anN: [32, -8], anF: [-32, -8] } },
    },
    rep: [{ to: 'm', ms: 330, hold: 0, ph: 'move' }, { to: 'r', ms: 330, hold: 140, ph: 'move' }, { to: 'm', ms: 330, hold: 0, ph: 'move' }, { to: 'l', ms: 330, hold: 140, ph: 'move' }],
    muscles: ['glutes', 'quads', 'calves'], prime: 2,
  };
  // Shadow boxing: a split stance and a guard, then a straight punch with each hand in turn (the
  // back heel lifts as the rear hand crosses).
  // (The guard: elbows tucked down in front of the ribs, fists up by the chin.)
  const guard = (o) => merge({ t: 5, n: -2, aN: { s: 36, e: 140 }, aF: { s: 32, e: 142 }, lN: { flat: true }, lF: { flat: true }, ik: { anN: [16, -8], anF: [-18, -8] } }, o || {});
  F.boxing = {
    view: 'side', pin: { joint: 'hip', at: [0, -89] }, key: 'j',
    poses: { g: guard(), j: guard({ t: 8, aN: { s: 88, e: 6 } }), c: guard({ t: 10, tw: 14, aF: { s: 90, e: 8 }, lF: { flat: false, a: 24 }, ik: { anF: [-16.8, -12.6] } }) },
    rep: [{ to: 'j', ms: 200, hold: 60, ph: 'move' }, { to: 'g', ms: 200, hold: 40, ph: 'move' }, { to: 'c', ms: 220, hold: 60, ph: 'move' }, { to: 'g', ms: 220, hold: 140, ph: 'move' }],
    muscles: ['frontDelts', 'triceps', 'obliques', 'chest'],
  };
  // Heel digs with arm curls: one heel taps the floor in front, toes up, as both arms curl; then
  // the other. The standing knee softens.
  // (The standing leg's thigh tips forward half as far as its knee bends, so its foot stays on its
  // spot under the hip as the knee softens and the hips drop; the other leg reaches about a foot's
  // length forward, far enough for the heel to touch.)
  const dig = (n, f) => ({ at: [0, -90.1], t: 3, aN: { s: 12, e: 120 }, lN: n, lF: f });
  // Out and back, the foot lifts a little with its toes up (pa, pb), so the heel never drags.
  const DIG_OUT = { h: 27, k: 14, flat: false, a: -30 }, DIG_STAND = { h: 10, k: 20, flat: true }, DIG_LIFT = { h: 32, k: 38, flat: false, a: -25 };
  const digVia = (n, f) => ({ at: [0, -92.6], t: 2, aN: { s: 10, e: 70 }, lN: n, lF: f });
  const digStep = (via, to) => [
    { to: via, ms: 220, hold: 0, ph: 'move', through: true }, { to, ms: 220, hold: 60, ph: 'move' },
    { to: via, ms: 190, hold: 0, ph: 'move', through: true }, { to: 'm', ms: 240, hold: 60, ph: 'move' },
  ];
  F.heelDig = {
    view: 'side', pin: { joint: 'hip', at: [0, -93] }, key: 'a',
    poses: {
      m: { t: 0, at: [0, -92.6], aN: { s: 8, e: 16 }, lN: { h: 4.5, k: 9, flat: true }, lF: { h: 4.5, k: 9, flat: true } },
      pa: digVia(DIG_LIFT, DIG_STAND), a: dig(DIG_OUT, DIG_STAND), pb: digVia(DIG_STAND, DIG_LIFT), b: dig(DIG_STAND, DIG_OUT),
    },
    rep: digStep('pa', 'a').concat(digStep('pb', 'b')),
    muscles: ['hamstrings', 'biceps', 'calves'],
  };
  // Seated jacks (front view): sitting tall, the arms sweep up as the feet step out wide, and back.
  // The feet lift a little on the way (l), so they step rather than slide.
  F.seatJack = {
    view: 'front', pin: { joint: 'hip', at: [0, -54] }, key: 'b', armLayer: 'front', props: [{ type: 'chair', x: -21, w: 42, h: 45 }],
    poses: {
      a: { aN: { s: 10, e: 4 }, lN: { flat: true }, lF: { flat: true }, sc: { thN: 0.3, thF: 0.3 }, ik: { anN: [9, -8], anF: [-9, -8] } },
      l: { aN: { s: 80, e: 4 }, lN: { flat: true }, lF: { flat: true }, sc: { thN: 0.3, thF: 0.3 }, ik: { anN: [18.5, -14], anF: [-18.5, -14] } },
      b: { aN: { s: 150, e: 4 }, lN: { flat: true }, lF: { flat: true }, sc: { thN: 0.3, thF: 0.3 }, ik: { anN: [28, -8], anF: [-28, -8] } },
    },
    rep: [{ to: 'l', ms: 200, hold: 0, ph: 'move', through: true }, { to: 'b', ms: 250, hold: 60, ph: 'move' }, { to: 'l', ms: 200, hold: 0, ph: 'move', through: true }, { to: 'a', ms: 250, hold: 60, ph: 'move' }],
    muscles: ['sideDelts', 'hipFlexors', 'glutes'],
  };
  // Backward walk (side view): two steps back, each landing toes first and then rolling onto the
  // heel, a pause, then two steps forward heel first, back to the start. The body travels, so each
  // standing foot stays on its spot; each swinging foot lifts as it passes the other. Tall, eyes ahead.
  const BW = (x, y, n, f, armN) => ({ at: [x, y], t: 1, n: 0, aN: { s: armN, e: 14 }, aF: { s: -armN, e: 14 }, lN: n.l, lF: f.l, ik: { anN: n.at, anF: f.at } });
  const flat = (x) => ({ l: { flat: true }, at: [x, -8] }), toes = (x) => ({ l: { flat: false, a: 30 }, at: [x, -11.5] });
  const heel = (x) => ({ l: { flat: false, a: -14 }, at: [x, -9] }), swingL = (x) => ({ l: { flat: false, a: 0 }, at: [x, -17] });
  F.walkBack = {
    view: 'side', pin: { joint: 'hip', at: [-13, -91.5] }, key: 's1',
    poses: {
      s0: BW(-13, -91.5, flat(0), flat(-26), 4),
      v1: BW(-24, -92.5, swingL(-26), flat(-26), -2), s1: BW(-32, -92, toes(-52), flat(-26), -8),
      v2: BW(-50, -92.5, flat(-52), swingL(-52), 2), s2: BW(-58, -92, flat(-52), toes(-78), 8),
      v3: BW(-52, -92.5, flat(-52), swingL(-52), 2), s3: BW(-44, -91.5, flat(-52), heel(-26), -6),
      v4: BW(-26, -92.5, swingL(-26), flat(-26), -2),
    },
    // (Through each passing pose; a short pause on each step, a longer one where it turns.)
    rep: ['v1', 's1', 'v2', 's2', 'v3', 's3', 'v4', 's0'].map((to, i) => (i % 2 ? { to, ms: 450, hold: i % 4 === 3 ? 250 : 80, ph: 'move' } : { to, ms: 450, hold: 0, ph: 'move', through: true })),
    muscles: ['calves', 'glutes'],
  };
  // The march with the knees to hip height, toes up, and a bigger arm drive (elbows at a right
  // angle), one foot always on the floor. The knee travels further, so each step takes a little
  // longer, and the foot sets down over 180 ms.
  const HIGH = { h: 84, k: 92, flat: false, a: 0 };
  const highStep = (p, up) => [
    { to: p, ms: 120, hold: 0, ph: 'move', through: true }, { to: up, ms: 200, hold: 50, ph: 'move' },
    { to: p, ms: 200, hold: 0, ph: 'move', through: true }, { to: 'm', ms: 180, hold: 0, ph: 'move' },
  ];
  // (Both feet down between steps, the knees soft and the hips a touch lower: a foot sets down on
  // a soft knee.)
  // The heel peels up only a little before the knee drives (and rolls down last), so the foot rolls
  // on and off its toes instead of hovering.
  const SOFT = { h: 6, k: 12, flat: true }, PEEL = { h: 11, k: 24, flat: false, a: 8 };
  const E90 = { aN: { e: 90 }, aF: { e: 90 } };
  F.marchHigh = merge(F.marchEasy, { poses: {
    m: merge(E90, { at: [0, -92.1], lN: SOFT, lF: SOFT }), pa: merge(E90, { lN: PEEL }), pb: merge(E90, { lF: PEEL }),
    a: { aN: { s: -34, e: 90 }, aF: { s: 40, e: 90 }, lN: HIGH }, b: { aN: { s: 40, e: 90 }, aF: { s: -34, e: 90 }, lF: HIGH },
  } });
  F.marchHigh.rep = highStep('pa', 'a').concat(highStep('pb', 'b'));

  /* ------------------------------------------------------------------ stretches */
  // Figure-four, lying: one ankle across the other knee, both hands drawing that thigh in.
  F.fig4 = Object.assign({ view: 'side', pin: SUPINE_HIP, key: 'a', muscles: ['glutes'], uni: true, leadLimbs: ['lN'] },
    hold(sup({ n: 6, lN: { h: 132, k: 114, flat: false, a: 10 }, lF: { h: 118, k: 96, flat: false, a: 0 }, sc: { thN: 0.92, shN: 0.14 }, ik: { hdN: [-6, -37] } }),
      { lN: { h: 136 }, lF: { h: 122 }, ik: { hdN: [-9, -37] } }));
  // Knee to chest, lying: one knee hugged in, the other leg long.
  F.kneeChest = Object.assign({ view: 'side', pin: SUPINE_HIP, key: 'a', muscles: ['glutes', 'lowerBack'], uni: true, leadLimbs: ['lN'] },
    hold(sup({ n: 6, lN: { h: 130, k: 130, flat: false, a: 10 }, lF: { h: 0, k: 2, flat: false, a: 30 }, ik: { hdN: [-20, -50] } }),
      { lN: { h: 134, k: 132 }, ik: { hdN: [-23, -48] } }));
  // Neck side bend (front view): the ear eases toward one shoulder, the other shoulder stays down.
  const neck = (k) => ({ n: 44 * k, aN: { s: 9, e: 6 }, lN: { h: 3, k: 0 } });
  F.neckSide = {
    view: 'front', pin: { joint: 'hip', at: [0, -92] }, key: 'a', armLayer: 'front',
    poses: { m: neck(0), a: neck(1), a2: neck(0.92) },
    rep: [{ to: 'a', ms: 1400, hold: 0, ph: 'iso' }, { to: 'a2', ms: 1800, hold: 0, ph: 'iso' }, { to: 'a', ms: 1800, hold: 600, ph: 'iso' }, { to: 'm', ms: 1200, hold: 300, ph: 'iso' }],
    muscles: ['upperBack'], uni: true, leadLimbs: [],
  };
  // Seated figure-four: one ankle on the other knee (that shin turned toward you, so drawn short),
  // sitting tall, then leaning forward from the hips with a flat back.
  const SIT = { joint: 'hip', at: [0, -54] }, CHAIR = { type: 'chair', x: -26, w: 42, h: 45, back: -1 };
  const sit4 = (t) => ({ t, n: 0, lN: { h: 108 + t, k: 60, flat: false, a: 0 }, lF: { flat: true }, sc: { thN: 0.95, shN: 0.14 }, ik: { anF: [42, -8], hdN: [36, -68], hdF: [36, -68] } });
  F.seatFig4 = {
    view: 'side', pin: SIT, key: 'b', props: [CHAIR],
    poses: { a: sit4(0), b: sit4(26), b2: sit4(29) },
    rep: [{ to: 'b', ms: 1600, hold: 0, ph: 'iso' }, { to: 'b2', ms: 2200, hold: 0, ph: 'iso' }, { to: 'b', ms: 2200, hold: 400, ph: 'iso' }, { to: 'a', ms: 1400, hold: 400, ph: 'iso' }],
    muscles: ['glutes'], uni: true, leadLimbs: ['lN'],
  };
  // Upper-back extension over the chair back: hands behind the head, the upper back eases back over
  // the top of the backrest, then returns.
  const sitBack = (t, n) => ({ t, n, aN: { s: 150 - t, e: 148 }, lN: { flat: true }, ik: { anN: [42, -8] } });
  F.chairExt = {
    view: 'side', pin: SIT, key: 'b', props: [CHAIR],
    poses: { a: sitBack(-2, 0), b: sitBack(-20, -12) },
    rep: ce('a', 'b', { con: 1500, holdB: 1500, ecc: 1500, holdA: 400 }), muscles: ['upperBack', 'chest'],
  };

  /* ------------------------------------------------------------------ flows */
  // Reach tall: standing, both arms sweep up overhead and the whole body lengthens (upright, the
  // head level: no leaning back).
  F.mountain = {
    view: 'side', pin: FLOOR, key: 'b',
    poses: { a: st({ aN: { s: 6, e: 6 } }), b: st({ t: 0, n: 0, aN: { s: 178, e: 2 } }), b2: st({ t: 0, n: 0, aN: { s: 181, e: 1 } }) },
    rep: [{ to: 'b', ms: 2200, hold: 0, ph: 'iso' }, { to: 'b2', ms: 2400, hold: 0, ph: 'iso' }, { to: 'b', ms: 2400, hold: 0, ph: 'iso' }, { to: 'a', ms: 2200, hold: 300, ph: 'iso' }],
    muscles: ['upperBack', 'sideDelts'],
  };
  // Half fold: a hip hinge to a flat back, hands on the thighs, knees soft. The head stays level
  // with the hips or above, the neck long.
  const hinge = (t, arm) => ({ t, n: -4, aN: { s: arm, e: 12 }, lN: { h: t + 10, k: 16 } });
  F.halfFold = {
    view: 'side', pin: FLOOR, key: 'b',
    poses: { a: { t: 0, aN: { s: 4, e: 10 }, lN: { h: 0, k: 2 } }, b: hinge(70, 28), b2: hinge(73, 30) },
    rep: [{ to: 'b', ms: 2000, hold: 0, ph: 'iso' }, { to: 'b2', ms: 2400, hold: 0, ph: 'iso' }, { to: 'b', ms: 2400, hold: 0, ph: 'iso' }, { to: 'a', ms: 2000, hold: 300, ph: 'iso' }],
    muscles: ['hamstrings', 'lowerBack'],
  };
  // Hip hinge with a reach: the same hinge, both arms reaching long past the ears, then standing.
  F.hingeReach = {
    view: 'side', pin: FLOOR, key: 'b',
    poses: { a: st({ aN: { s: 10, e: 10 } }), b: { t: 56, n: -4, aN: { s: 168, e: 4 }, lN: { h: 68, k: 18 } } },
    rep: ce('a', 'b', { con: 1400, holdB: 900, ecc: 1300, holdA: 300 }), muscles: ['lowerBack', 'glutes', 'hamstrings', 'abs'], prime: 2,
  };
  // Chair squat hold: sitting back into half a squat, arms reaching forward and up.
  F.chairPose = Object.assign({ view: 'side', pin: FLOOR, key: 'a', muscles: ['quads', 'glutes', 'lowerBack'], prime: 2 },
    hold({ t: 26, n: -10, aN: { s: 150, e: 4 }, lN: { h: 82, k: 74 } }, { t: 27, aN: { s: 152 }, lN: { h: 85, k: 77 } }));
  // Wide stance, arms out (front view): one knee bent over its foot, the other leg long, arms level.
  const wide = (o) => merge({ aN: { s: 88, e: 2 }, lN: { flat: true }, lF: { flat: true }, ik: { anN: [38, -8], anF: [-55, -8] } }, o || {});
  F.warrior2 = Object.assign({ view: 'front', pin: { joint: 'hip' }, key: 'a', armLayer: 'front', muscles: ['quads', 'glutes', 'sideDelts'], prime: 2, uni: true, leadLimbs: ['lN'] },
    { poses: { a: wide({ at: [12, -66], t: 0 }), a2: wide({ at: [13, -65], t: 0 }) }, rep: iso('a', 'a2', 2600) });
  // Side reach: from the wide stance, the forearm rests on the bent thigh and the top arm reaches
  // up and over, the side of the body long.
  F.sideAngle = Object.assign({ view: 'front', pin: { joint: 'hip' }, key: 'a', armLayer: 'front', muscles: ['obliques', 'quads', 'glutes'], uni: true, leadLimbs: ['lN'] }, {
    poses: {
      a: wide({ at: [12, -65], t: 44, n: -8, aN: { s: 38, e: 96 }, aF: { s: 178, e: 4 }, ik: { anF: [-50.9, -8] }, sc: { faN: 0.3 } }),
      a2: wide({ at: [13, -64], t: 46, n: -8, aN: { s: 38, e: 98 }, aF: { s: 181, e: 4 }, ik: { anF: [-50.9, -8] }, sc: { faN: 0.3 } }),
    },
    rep: iso('a', 'a2', 2600),
  });
  // Side lunge shifts (front view): feet wide, the hips sink over one bent knee while the other leg
  // stays long, then across to the other side.
  const shift = (x, y) => ({ at: [x, y], t: 0, aN: { s: 20, e: 70 }, lN: { flat: true }, lF: { flat: true }, ik: { anN: [47, -8], anF: [-47, -8] } });
  F.sideLunge = {
    view: 'front', pin: { joint: 'hip' }, key: 'l', armLayer: 'front',
    poses: { m: shift(0, -76), l: shift(26, -64), r: shift(-26, -64) },
    rep: [{ to: 'm', ms: 900, hold: 0, ph: 'move', through: true }, { to: 'r', ms: 900, hold: 900, ph: 'ecc' }, { to: 'm', ms: 900, hold: 0, ph: 'move', through: true }, { to: 'l', ms: 900, hold: 900, ph: 'ecc' }],
    muscles: ['glutes', 'quads', 'hamstrings'], prime: 2,
  };
  // Downward dog: hands and feet planted, hips high, the back and arms in one long line.
  const dog = (t, h) => ({ t, n: 8, lN: { h, k: 0, flat: false, a: 34 }, ik: { hdN: [100, -3] } });
  F.downDog = Object.assign({ view: 'side', pin: { joint: 'toN', at: [0, -1] }, key: 'a', muscles: ['hamstrings', 'calves', 'frontDelts', 'lats'], prime: 2 },
    { poses: { a: dog(130, 94), a2: dog(132, 96) }, rep: iso('a', 'a2', 2800) });
  // Half split: one knee down, the front leg long with its heel on the floor, the chest folding
  // toward it with a flat back.
  const split = (t) => ({ at: [0, -49], t, n: -t * 0.25, lN: { flat: false, a: -24 }, lF: { flat: false, a: 70 }, ik: { anN: [76, -10], anF: [-46, -8], hdN: [36 + t * 0.1, -37] } });
  F.halfSplit = Object.assign({ view: 'side', pin: { joint: 'hip' }, key: 'a', muscles: ['hamstrings', 'calves'], uni: true, leadLimbs: ['lN'] },
    { poses: { a: split(44), a2: split(48) }, rep: iso('a', 'a2', 2800) });
  // Sphinx: lying face down, forearms on the floor, the chest lifted and the hips heavy.
  F.sphinx = Object.assign({ view: 'side', pin: PRONE, key: 'a', muscles: ['lowerBack', 'abs', 'chest'] },
    hold(prone({ t: 62, n: -26, aN: { s: 62, e: 92 }, lN: { h: -25 } }), { t: 60, aN: { s: 60, e: 92 }, lN: { h: -27 } }, 2800));

  /* ------------------------------------------------------------------ Pilates-style mat */
  // Heel slides: on the back, knees bent; one heel slides out along the floor until the leg is long,
  // and back, the pelvis still.
  // (A bent leg's foot is held flat on the floor; the sliding heel stays on it with the toes up.)
  const slide = (n, f) => sup({ n: 2, aN: { s: 0, e: 0 }, lN: n, lF: f });
  const HOOK_AT = [58, -8], LONG_AT = [84.7, -9.4], HOOKED = { h: 46, k: 94, flat: true }, LONG = { h: 4, k: 4, flat: false, a: 26 };
  const slideFeet = (n, f) => Object.assign(slide(n ? LONG : HOOKED, f ? LONG : HOOKED), { ik: { anN: n ? LONG_AT : HOOK_AT, anF: f ? LONG_AT : HOOK_AT } });
  F.heelSlide = {
    view: 'side', pin: SUPINE_HIP, key: 'b',
    poses: { a: slideFeet(false, false), b: slideFeet(true, false), c: slideFeet(false, true) },
    rep: [{ to: 'b', ms: 1700, hold: 250, ph: 'ecc' }, { to: 'a', ms: 1700, hold: 200, ph: 'con' }, { to: 'c', ms: 1700, hold: 250, ph: 'ecc' }, { to: 'a', ms: 1700, hold: 200, ph: 'con' }],
    muscles: ['abs', 'hipFlexors'],
  };
  // Toe taps: on the back, both knees over the hips; one foot lowers to tap the floor, and back.
  // (The lowering foot comes down to touch the floor lightly, the knee keeping its bend.)
  const TAP_DOWN = { h: 52, k: 96, flat: true }, TAP_AT = [54, -8.6];
  F.toeTap = {
    view: 'side', pin: SUPINE_HIP, key: 'b',
    poses: { a: slide(TABLE_TOP, TABLE_TOP), b: Object.assign(slide(TAP_DOWN, TABLE_TOP), { ik: { anN: TAP_AT } }), c: Object.assign(slide(TABLE_TOP, TAP_DOWN), { ik: { anF: TAP_AT } }) },
    rep: [{ to: 'b', ms: 1500, hold: 200, ph: 'ecc' }, { to: 'a', ms: 1300, hold: 200, ph: 'con' }, { to: 'c', ms: 1500, hold: 200, ph: 'ecc' }, { to: 'a', ms: 1300, hold: 200, ph: 'con' }],
    muscles: ['abs', 'hipFlexors'],
  };
  // Clam (front view): lying on one side, knees bent toward you and feet together; the top knee
  // opens toward the ceiling and closes. The top foot stays on the bottom one (its ankle held where
  // it rests): the top leg turns up about the line from hip to foot, so only the knee opens, and its
  // thigh and shin lie more in the picture as they turn up. The trunk tilts up a little toward the
  // head (the shoulders are wider than the hips).
  const CLAM_FEET = [-40.9, -27.4];
  const clam = (th, sh) => ({ t: 80, n: 14, aN: { s: 176, e: 20 }, aF: { s: 3, e: 4 }, lN: { h: -10, k: 4 }, lF: { h: 2, k: 2 }, sc: { thN: 0.62, thF: th, shN: 0.34, shF: sh }, ik: { anF: CLAM_FEET }, pole: { anF: [0, -1] } });
  F.clam = {
    view: 'front', pin: { joint: 'hip', at: [0, -18] }, key: 'b', armLayer: 'front', legLayer: 'front',
    poses: { a: clam(0.62, 0.34), b: clam(0.84, 0.65) },
    rep: ce('a', 'b', { con: 1200, holdB: 600, ecc: 1500 }), muscles: ['glutes'], uni: true, leadLimbs: ['lF'],
  };
  // Slow swimming: face down, one arm and the opposite leg lift a little, then the other pair.
  // (The feet pointed within the ankle's range, so they rest on the toes.)
  const swim = (aN, aF, lN, lF) => prone({ t: 86, n: -4, aN: { s: aN, e: 0 }, aF: { s: aF, e: 0 }, lN: { h: lN, a: 60 }, lF: { h: lF, k: 0, flat: false, a: 60 } });
  F.swim = {
    view: 'side', pin: PRONE, key: 'b',
    poses: { m: swim(176, 176, -5, -5), b: swim(189, 174, -5, -12), c: swim(174, 189, -12, -5) },
    rep: [{ to: 'b', ms: 1300, hold: 700, ph: 'con' }, { to: 'm', ms: 1100, hold: 150, ph: 'ecc' }, { to: 'c', ms: 1300, hold: 700, ph: 'con' }, { to: 'm', ms: 1100, hold: 150, ph: 'ecc' }],
    muscles: ['lowerBack', 'glutes', 'upperBack'], prime: 2,
  };

  /* ------------------------------------------------------------------ core */
  // Forearm plank: elbows under the shoulders, forearms on the floor, the body one straight line
  // from head to heels.
  const fplank = (t) => ({ t, n: -8, aN: { s: 96 - (t - 80), e: 88 }, lN: { h: 0, k: 0, flat: false, a: 0 } });
  F.forearmPlank = Object.assign({ view: 'side', pin: { joint: 'toN', at: [0, -1] }, key: 'a', muscles: ['abs', 'obliques', 'frontDelts'] },
    { poses: { a: fplank(80), a2: fplank(80.8) }, rep: iso('a', 'a2', 2400) });
  // Glute bridge march: hips lifted in a bridge; one knee lifts over the hip and sets down, then
  // the other, the hips level.
  const bridgeUp = (o) => merge(sup({ t: -114, aN: { s: -18, e: 0 }, lN: { flat: true }, lF: { flat: true }, ik: { anN: [45, -8], anF: [45, -8] } }), o || {});
  // (The lifted knee comes up over the hip, the thigh about upright and the shin level.)
  const KNEE_OVER = [36, -73];
  F.bridgeMarch = {
    view: 'side', pin: { joint: 'neck', at: [-50, -11] }, key: 'b',
    poses: { a: bridgeUp(), b: bridgeUp({ lN: { flat: false, a: 10 }, ik: { anN: KNEE_OVER }, pole: { anN: [-0.3, -1] } }), c: bridgeUp({ lF: { flat: false, a: 10 }, ik: { anF: KNEE_OVER }, pole: { anF: [-0.3, -1] } }) },
    rep: [{ to: 'b', ms: 900, hold: 400, ph: 'con' }, { to: 'a', ms: 900, hold: 200, ph: 'ecc' }, { to: 'c', ms: 900, hold: 400, ph: 'con' }, { to: 'a', ms: 900, hold: 200, ph: 'ecc' }],
    muscles: ['glutes', 'abs', 'hamstrings'], prime: 2,
  };

  /* ------------------------------------------------------------------ balance */
  // Feet together at a wall: the easiest stance of the balance ladder, fingertips on the wall.
  F.narrowWall = merge(F.tandemWall, {
    poses: { a: { at: [0, -93.4], ik: { anN: [1, -8], anF: [-1, -8] } }, a2: { at: [-0.6, -93.4], ik: { anN: [1, -8], anF: [-1, -8] } } }, uni: false, leadLimbs: null,
  });

  /* ------------------------------------------------------------------ moves */
  const NEW = { since: 16 };
  const TALK = 'Breathe steadily. You should be able to say a short sentence.';
  const COND = { ...NEW, group: 'conditioning', joints: [], load: null, req: [], timed: true, range: [20, 60], start: 20, pos: 'stand', breathe: TALK };
  move('cir_sts', 'sitStand', { ...COND, name: 'Brisk sit to stand', req: ['chair'], joints: ['knee', 'hip'], muscles: ['quads', 'glutes'], prime: 2,
    cues: ['Feet under your knees, arms out in front.', 'Stand tall, then sit back under control.', 'Touch the seat and go again.'], mistake: 'Dropping onto the chair.' }, { con: 700, ecc: 900 });
  move('cir_squat_calf', 'squatCalf', { ...COND, name: 'Squat to calf raise', joints: ['knee', 'hip', 'ankle'],
    cues: ['Feet hip-width, sit back and down.', 'Stand up and keep rising onto your toes.', 'Lower your heels before the next one.'], mistake: 'Bouncing out of the bottom.' });
  move('cir_lunge', 'lunge', { ...COND, name: 'Alternating reverse lunges', joints: ['knee', 'hip'], uni: false, leadLimbs: null, oneLeg: true, deep: true,
    cues: ['Stand tall, hands on your hips.', 'Step back and lower both knees.', 'Push through the front foot, then swap legs.'], mistake: 'The front knee drifting inward.' }, { ecc: 800 });
  move('cir_reach_squat', 'reachSquat', { ...COND, name: 'Squat with overhead reach', joints: ['knee', 'hip', 'shoulder'],
    cues: ['Feet shoulder-width, toes slightly out.', 'Sit back, then stand and reach for the ceiling.', 'Keep your ribs down as you reach.'], mistake: 'Arching your lower back to reach higher.' });
  move('cir_march', 'marchHigh', { ...COND, name: 'High-knee march', joints: ['hip'],
    cues: ['Stand tall, elbows bent.', 'Lift each knee to hip height, one foot always down.', 'Drive the opposite arm with each knee.'], mistake: 'Leaning back as your knees come up.' },
    undefined);
  move('cir_knee_elbow', 'kneeElbow', { ...COND, name: 'Standing knee to elbow', joints: ['hip', 'back'],
    cues: ['Fingertips by your ears, elbows wide.', 'Lift a knee and bring the opposite elbow toward it.', 'Stand tall between each one.'], mistake: 'Pulling your head down with your hands.' });
  move('cir_side_reach', 'stepReach', { ...COND, name: 'Side step with reach', joints: ['shoulder'],
    cues: ['Soft knees, arms by your sides.', 'Step wide and sweep both arms overhead.', 'Step back in, then go the other way.'], mistake: 'Shrugging your shoulders to your ears.' });
  move('cir_skater', 'skater', { ...COND, name: 'Skater steps', joints: ['knee', 'hip', 'ankle'],
    cues: ['Soft knees, chest up.', 'Step wide to one side and sink into that hip.', 'Reach across, then step to the other side.'], mistake: 'The bent knee caving inward.' });
  move('cir_skater_hop', 'skater', { ...COND, name: 'Skater hops', joints: ['knee', 'hip', 'ankle'], impact: true, quick: true, oneLeg: true,
    cues: ['Soft knees, chest up.', 'Hop wide to one side and land softly on one foot.', 'Reach across, then hop back.'], mistake: 'Landing with a stiff, straight knee.' });
  MV.MOVES.cir_skater_hop.rep = MV.MOVES.cir_skater_hop.rep.map((s) => Object.assign({}, s, { ms: 240, hold: s.hold ? 80 : 0 }));
  move('cir_box', 'boxing', { ...COND, name: 'Shadow boxing', joints: ['shoulder', 'elbow'],
    cues: ['One foot forward, fists by your chin.', 'Punch straight out, one hand then the other.', 'Bring each fist back to your chin.'], mistake: 'Locking your elbow hard at the end of a punch.' });
  move('cir_incline_push', 'inclinePush', { ...COND, name: 'Brisk incline push-ups', req: ['chair'], joints: ['wrist', 'shoulder', 'elbow'], hands: true,
    cues: ['Hands on a sturdy chair or counter.', 'Body in one line, lower your chest to your hands.', 'Push away and keep a steady rhythm.'], mistake: 'Hips sagging or piking up.' }, { ecc: 900 });
  move('cir_push_press', 'ohPress1', { ...COND, name: 'One-dumbbell push press', req: ['kb|db'], load: 'db|kb', joints: ['shoulder', 'elbow'], overhead: true, grip: 'hold',
    cues: ['Weight at your shoulder, feet hip-width.', 'Dip your knees a little, then drive it overhead.', 'Lower to your shoulder and swap arms each round.'], mistake: 'Leaning back as the weight goes up.' }, { ecc: 900 });
  move('cir_thruster', 'thruster', { ...COND, name: 'One-dumbbell thruster', req: ['kb|db'], load: 'db|kb', joints: ['knee', 'hip', 'shoulder'], overhead: true, deep: true, grip: 'hold',
    cues: ['Hold one weight at your chest.', 'Squat, then stand and press it overhead in one move.', 'Bring it back to your chest as you sit down.'], mistake: 'Pressing before your legs have finished standing.' });
  move('cir_seat_jack', 'seatJack', { ...COND, name: 'Seated jacks', req: ['chair'], pos: 'seat', joints: ['shoulder'],
    cues: ['Sit tall near the front of the chair.', 'Step both feet out wide as your arms sweep up.', 'Bring feet and arms back in together.'], mistake: 'Slumping against the backrest.' });
  move('st_heel_dig', 'heelDig', { ...COND, name: 'Heel digs with arm curls', joints: [],
    cues: ['Stand tall, arms by your sides.', 'Tap one heel in front as you curl both arms.', 'Step back and swap feet, in an easy rhythm.'], mistake: 'Locking the standing knee straight.' });
  move('snack_stairs', 'highKnees', { ...COND, name: 'Stairs or fast march', range: [30, 60], start: 60, joints: ['knee', 'hip'],
    cues: ['Climb stairs briskly, or march fast on the spot.', 'Lift your knees and drive your arms.', 'Walk back down slowly if you used stairs.'], mistake: 'Starting so fast that you have to stop.', breathe: 'You should still be able to say a few words.' });
  move('snack_sts', 'sitStand', { ...COND, name: 'Sit-to-stand minute', req: ['chair'], range: [60, 60], start: 60, joints: ['knee', 'hip'], muscles: ['quads', 'glutes'], prime: 2,
    cues: ['Feet under your knees, arms crossed or out in front.', 'Stand all the way up, then sit under control.', 'As many good ones as the minute holds.'], mistake: 'Rocking forward to throw yourself up.', breathe: 'Breathe out as you stand.' });

  const MOB = { ...NEW, group: 'mobility', joints: [], load: null, req: [], timed: true, range: [20, 60], start: 30, mistake: 'Forcing the range.', breathe: 'Slow breaths through your nose.' };
  move('mob_fig4', 'fig4', { ...MOB, name: 'Figure-four stretch', pos: 'floor',
    cues: ['On your back, one ankle across the other knee.', 'Draw the bottom thigh toward you.', 'Feel it in the hip of the crossed leg.'] });
  move('mob_knee_chest', 'kneeChest', { ...MOB, name: 'Knee to chest', pos: 'floor', spine: ['flex'],
    cues: ['On your back, the other leg long.', 'Hug one knee gently toward your chest.', 'Keep your head and shoulders down.'] });
  move('mob_neck', 'neckSide', { ...MOB, name: 'Neck side bend', pos: 'stand', range: [15, 30], start: 20,
    cues: ['Stand or sit tall, shoulders down.', 'Let one ear ease toward that shoulder.', 'Stay where it feels strong but comfortable.'], mistake: 'Lifting the shoulder to meet your ear.' });
  move('mob_seat_fig4', 'seatFig4', { ...MOB, name: 'Seated figure-four', pos: 'seat', req: ['chair'],
    cues: ['Sit tall, one ankle on the other knee.', 'Lean forward from your hips with a long back.', 'Feel it in the hip of the crossed leg.'], mistake: 'Rounding your back to get lower.' });
  move('mob_chair_ext', 'chairExt', { ...MOB, name: 'Upper-back extension over a chair', pos: 'seat', req: ['chair'], range: [20, 45], start: 30,
    cues: ['Sit back, hands behind your head.', 'Ease your upper back over the top of the backrest.', 'Come up slowly and go again.'], mistake: 'Arching from your lower back instead.', breathe: 'Breathe out as you ease back.' });
  move('mob_breathe', 'pelvicTilt', { ...MOB, name: 'Slow breathing, lying down', pos: 'floor', range: [60, 120], start: 60, muscles: ['abs'],
    cues: ['On your back, knees bent, hands on your belly.', 'Breathe in slowly through your nose, feel your belly rise.', 'Let each breath out take a little longer.'], mistake: 'Holding your breath at the top.', breathe: 'In for about 4, out for about 6.' });
  MV.MOVES.mob_breathe.rep = iso('a', 'b', 4200);

  const FLOW = { ...MOB, range: [20, 45], start: 25, breathe: 'Slow, even breaths. Never hold your breath.' };
  move('flow_mountain', 'mountain', { ...FLOW, name: 'Reach tall', pos: 'stand', joints: ['shoulder'],
    cues: ['Feet hip-width, weight even.', 'Sweep both arms up and grow tall.', 'Keep your ribs down and your neck long.'], mistake: 'Leaning back to reach higher.' });
  move('flow_half_fold', 'halfFold', { ...FLOW, name: 'Half fold, flat back', pos: 'stand', joints: ['back'],
    cues: ['Soft knees, hands on your thighs.', 'Push your hips back until your back is nearly level.', 'Long spine from tailbone to crown.'], mistake: 'Rounding your back to go lower.' });
  move('flow_chair', 'chairPose', { ...FLOW, name: 'Chair squat hold', pos: 'stand', joints: ['knee', 'hip'],
    cues: ['Feet hip-width, sit back as if into a chair.', 'Reach your arms forward and up.', 'Weight in your heels, chest lifted.'], mistake: 'Knees sliding far past your toes.' });
  move('flow_warrior2', 'warrior2', { ...FLOW, name: 'Wide stance, arms out', pos: 'stand', joints: ['knee', 'hip'],
    cues: ['Feet wide, front toes out, back foot side-on.', 'Bend the front knee over its ankle.', 'Arms level, look along the front hand.'], mistake: 'The front knee falling inward.' });
  move('flow_side_angle', 'sideAngle', { ...FLOW, name: 'Side reach, forearm on thigh', pos: 'stand', joints: ['knee', 'hip'],
    cues: ['From the wide stance, rest a forearm on the bent thigh.', 'Reach the top arm up and over.', 'One long line from back foot to fingertips.'], mistake: 'Collapsing onto the thigh.' });
  move('flow_side_lunge', 'sideLunge', { ...FLOW, name: 'Side lunge shifts', pos: 'stand', joints: ['knee', 'hip'], range: [20, 60], start: 30,
    cues: ['Feet wide, toes forward.', 'Sink your hips over one knee, the other leg long.', 'Glide slowly across to the other side.'], mistake: 'Letting your heels lift.' });
  move('flow_breathe', 'standPalmPress', { ...FLOW, name: 'Stand tall, slow breaths', pos: 'stand', range: [30, 120], start: 40, muscles: ['abs'],
    cues: ['Stand tall, palms together at your chest.', 'Breathe in slowly through your nose.', 'Let each breath out take a little longer.'], mistake: 'Pressing your hands hard together.', breathe: 'In for about 4, out for about 6.' });
  move('flow_down_dog', 'downDog', { ...FLOW, name: 'Downward dog', pos: 'floor', hands: true, headDown: true, joints: ['wrist', 'shoulder'],
    cues: ['Hands shoulder-width, feet hip-width.', 'Lift your hips up and back.', 'Bend your knees if your back rounds.'], mistake: 'Shoulders hunched up to your ears.' });
  move('flow_half_split', 'halfSplit', { ...FLOW, name: 'Half split', pos: 'kneel', joints: ['knee'],
    cues: ['One knee down, the front leg long, heel on the floor.', 'Hands on your thigh, fold from your hips with a long back.', 'Pull the front toes toward you.'], mistake: 'Rounding your back to reach the foot.' });
  move('flow_sphinx', 'sphinx', { ...FLOW, name: 'Sphinx', pos: 'floor', joints: ['back'],
    cues: ['Face down, elbows under your shoulders.', 'Press your forearms down and lift your chest.', 'Hips heavy, neck long.'], mistake: 'Shrugging toward your ears.' });

  const PIL = { ...NEW, group: 'abs', joints: [], load: null, req: [], timed: true, range: [30, 60], start: 40, pos: 'floor', breathe: 'Breathe out on the effort. Never hold your breath.' };
  move('pil_heel_slide', 'heelSlide', { ...PIL, name: 'Heel slides',
    cues: ['On your back, knees bent, back still.', 'Slide one heel away until the leg is long.', 'Draw it back in and swap.'], mistake: 'Your lower back arching as the leg goes out.' });
  move('pil_toe_tap', 'toeTap', { ...PIL, name: 'Toe taps',
    cues: ['On your back, knees over your hips.', 'Lower one foot to tap the floor.', 'Bring it back up and swap.'], mistake: 'Your lower back lifting off the floor.' });
  move('pil_clam', 'clam', { ...PIL, name: 'Clam', group: 'legs', joints: ['hip'],
    cues: ['On your side, knees bent, feet together.', 'Open the top knee like a clam shell.', 'Keep your hips stacked, lower slowly.'], mistake: 'Rolling your hips back to lift higher.' });
  move('pil_swim', 'swim', { ...PIL, name: 'Slow swimming', group: 'back', joints: ['back', 'shoulder'],
    cues: ['Face down, arms long past your ears.', 'Lift one arm and the opposite leg a little.', 'Lower, then the other pair.'], mistake: 'Lifting high and crunching your lower back.' });
  move('core_plank', 'forearmPlank', { ...PIL, name: 'Forearm plank', range: [15, 60], start: 20, joints: ['shoulder', 'back'],
    cues: ['Elbows under your shoulders, forearms down.', 'One straight line from head to heels.', 'Squeeze your glutes and breathe.'], mistake: 'Hips sagging toward the floor.', breathe: 'Slow breaths, never hold it.' });
  move('core_bridge_march', 'bridgeMarch', { ...PIL, name: 'Glute bridge march', group: 'legs', range: [20, 45], start: 30, joints: ['hip', 'back'],
    cues: ['Lift into a bridge, ribs down.', 'Raise one knee over your hip, keep your hips level.', 'Set it down and swap.'], mistake: 'Your hips dropping on the lifted side.' });
  move('core_hinge_reach', 'hingeReach', { ...PIL, name: 'Hip hinge with reach', pos: 'stand', range: [20, 45], start: 30, joints: ['back', 'hip'],
    cues: ['Soft knees, arms long.', 'Push your hips back and reach forward, back flat.', 'Squeeze your glutes to stand tall.'], mistake: 'Rounding your back as you reach.' });

  const BAL = { ...NEW, group: 'balance', joints: [], load: null, timed: true, range: [10, 45], start: 20, pos: 'stand', breathe: 'Keep breathing, eyes on one spot.' };
  move('bal_narrow', 'narrowWall', { ...BAL, name: 'Feet-together stand at a wall', req: ['wall'], support: true,
    cues: ['Stand close to a wall or counter, hands on it.', 'Bring your feet together and stand tall.', 'Lighten your hands as it gets easy.'], mistake: 'Leaning your weight on your hands.' });
  move('bal_back_walk', 'walkBack', { ...BAL, name: 'Backward walk', req: [], range: [20, 60], start: 30,
    cues: ['Clear a path beside a wall or counter.', 'Step back toes first, slow and even.', 'Walk forward to the start and go again.'], mistake: 'Looking down at your feet the whole time.' });

  GH.moves.KIND_MOVES = Object.keys(MV.MOVES).filter((id) => MV.MOVES[id].since === 16);
})(typeof window !== 'undefined' ? window : globalThis);
