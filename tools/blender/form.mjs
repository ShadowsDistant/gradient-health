// Form you can measure. Plays a move's figure in this process exactly as the app will (the bake
// through src/engine/motion.js and figure3d.js, no browser), frame by frame, and measures it:
//
//   general(GH, entry)        the rules every move must keep (nothing through the floor, nothing
//                             planted slides, joints inside their ranges, a symmetric move is
//                             symmetric, a standing figure keeps its weight over its feet, …)
//   check(GH, entry, spec)    a family's own form rules (tools/blender/families/*.json "rules")
//
// A family rule is { say, m, when, lo, hi }: the measure `m` (below, with ".N" or ".F" for a side
// where it has one) must stay between lo and hi (either may be left out)
//   when: "all"        in every frame of the rep (the default)
//         "<pose>"     at the moment the rep reaches that pose ("a", "b", …)
//         "range"      its range over the rep (largest minus smallest)
//         "max"/"min"  its largest or smallest value over the rep
// footDrag is over the whole rep: how far a foot is drawn along the floor in all.
// Angles are degrees, lengths centimetres. test/form.mjs runs both for every baked family;
// tools/blender/measure.mjs prints the measures of one, for writing its rules.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { root, withKit } from './lib.mjs';

const D = 180 / Math.PI;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const unit = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const dist = (a, b) => len(sub(a, b));
const ang = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot(unit(a), unit(b))))) * D;
const rot = (q, v) => {
  const x = q[0], y = q[1], z = q[2], w = q[3];
  const tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
};
const segDist = (p, a, b) => { const ab = sub(b, a), t = Math.max(0, Math.min(1, dot(sub(p, a), ab) / (dot(ab, ab) || 1))); return dist(p, add(a, ab, t)); };
const qang = (a, b) => 2 * Math.acos(Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]))) * D;
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
const UP = [0, 1, 0];
const SIDES = ['N', 'F'];
// The sole's probes (figure3d FOOT_PROBES, in order): toe tip, toe, ball, heel, back of the heel,
// the ball's two edges, the heel's two edges.
const BALL = [2, 5, 6], HEEL = [3, 7, 8];

/* ---------------------------------------------------------------- playing a move */
// The move an entry was baked from (its first move, with the kit swap its name carries).
export function moveOf(GH, entry) {
  const [id, kit] = entry.moves[0].split('@');
  const m = GH.moves.MOVES[id];
  return kit ? withKit(m, kit) : m;
}
// Every frame of one rep at `fps`, plus the moment each step arrives: [{ t, j, pose }] where j is
// the figure's joints (GH.figure3d._joints) and pose the name of the pose reached just then.
export function frames(GH, move, fps = 30) {
  const tl = GH.pose.timeline(move);
  const marks = new Map();
  let acc = 0;
  for (const st of tl.steps) { acc += st.ms; marks.set(acc, st.to); acc += st.hold; }
  const ts = new Set([0]);
  for (let t = 0; t < tl.total; t += 1000 / fps) ts.add(Math.round(t * 1000) / 1000);
  for (const t of marks.keys()) { ts.add(t === tl.total ? t - 0.001 : t); }
  const out = [];
  for (const t of [...ts].sort((a, b) => a - b)) {
    const j = GH.figure3d._joints(move, t, null);
    const key = [...marks.keys()].find((k) => Math.abs(k - t) < 0.01);
    out.push({ t, j, pose: key != null ? marks.get(key) : t === 0 ? tl.start : null });
  }
  return { frames: out, tl, steps: tl.steps };
}

/* ---------------------------------------------------------------- measures */
// The trunk's own directions and each segment's, from a frame's joints.
function body(j) {
  const up = unit(sub(j.neck, j.hip));
  const fwd = rot(j.q.chest, [0, 0, 1]);
  const B = { up, fwd, left: cross(up, fwd), j };
  for (const s of SIDES) {
    // Out to this limb's own side, square to the trunk.
    const o = sub(j['sh' + s], j.neck);
    B['out' + s] = unit(sub(o, [up[0] * dot(o, up), up[1] * dot(o, up), up[2] * dot(o, up)]));
    B['ua' + s] = unit(sub(j['el' + s], j['sh' + s]));
    B['fa' + s] = unit(sub(j['wr' + s], j['el' + s]));
    B['th' + s] = unit(sub(j['kn' + s], j['hp' + s]));
    B['sn' + s] = unit(sub(j['an' + s], j['kn' + s]));
    B['hand' + s] = rot(j.q['hd' + s], [0, 1, 0]);
    B['foot' + s] = rot(j.q['ft' + s], [0, 1, 0]);
    B['sole' + s] = rot(j.q['ft' + s], [0, 0, 1]);
  }
  return B;
}
const level = (v) => [v[0], 0, v[2]];
const grip = (B, s) => add(B.j['wr' + s], rot(B.j.q['hd' + s], [0, 8.9, 2.75]));
// The figure's facing direction along the floor (where the pelvis's front points, or the chest's up
// when it lies face up or down).
function facing(B) {
  const f = level(rot(B.j.q.pelvis, [0, 0, 1]));
  return len(f) > 0.3 ? unit(f) : unit(level(B.up));
}
// An elbow's or knee's bend: the angle between its two segments, or below zero when it's bent the
// wrong way (past straight: an elbow folds toward its upper arm's front, a knee toward its thigh's back).
function hinge(qUpper, lower, sign) {
  const y1 = rot(qUpper, [0, 1, 0]), z1 = rot(qUpper, [0, 0, 1]);
  const wrong = -sign * dot(lower, z1);
  if (wrong > Math.sin(5 / D)) return -Math.asin(Math.min(1, wrong)) * D;
  return ang(y1, lower);
}
export const MEASURES = {
  // Trunk and head.
  trunkLean: (B) => { const f = facing(B); return Math.atan2(dot(B.up, f), B.up[1]) * D; }, // + forward, - back
  trunkTilt: (B) => ang(B.up, UP), // from upright, any way
  trunkRise: (B) => Math.asin(Math.max(-1, Math.min(1, B.up[1]))) * D, // the trunk above level: 0 lying flat, 90 upright
  trunkSide: (B) => { const f = facing(B); const side = cross(UP, f); return Math.asin(Math.max(-1, Math.min(1, dot(B.up, side)))) * D; },
  twist: (B) => { const a = rot(B.j.q.pelvis, [0, 0, 1]), b = B.fwd; return Math.atan2(dot(cross(a, b), B.up), dot(a, b)) * D; },
  headTilt: (B) => ang(unit(sub(B.j.head, B.j.neck)), B.up), // the head against the trunk's line
  hipHeight: (B) => B.j.hip[1],
  hipAlong: (B) => B.j.hip[0], // along the floor, a side view's left to right
  hipBehindHeels: (B) => { const f = facing(B); const mid = SIDES.map((s) => B.j['an' + s]).reduce((a, p) => add(a, p, 0.5), [0, 0, 0]); return -dot(sub(B.j.hip, mid), f); },
  // Arms.
  elbowFlex: (B, s) => ang(B['ua' + s], B['fa' + s]),
  upperArmTilt: (B, s) => ang(B['ua' + s], [0, -1, 0]), // from hanging straight down
  upperArmLift: (B, s) => ang(B['ua' + s], [-B.up[0], -B.up[1], -B.up[2]]), // from hanging along the trunk
  upperArmFwd: (B, s) => Math.asin(Math.max(-1, Math.min(1, dot(B['ua' + s], B.fwd)))) * D, // + in front of the trunk, - behind
  upperArmOut: (B, s) => Math.asin(Math.max(-1, Math.min(1, dot(B['ua' + s], B['out' + s])))) * D, // + out to its side, - across
  elbowOff: (B, s) => { const d = sub(B.j['el' + s], B.j['sh' + s]); const k = dot(d, B.up); return len(sub(d, [B.up[0] * k, B.up[1] * k, B.up[2] * k])); }, // from the line down the trunk's side
  elbowFlare: (B, s) => { const d = level(B['ua' + s]); const f = facing(B); return len(d) < 0.2 ? 0 : ang(d, [-f[0], 0, -f[2]]); },
  forearmTilt: (B, s) => ang(B['fa' + s], UP), // 0: straight up
  wristBend: (B, s) => ang(B['hand' + s], B['fa' + s]),
  wristHeight: (B, s) => B.j['wr' + s][1],
  wristOverElbow: (B, s) => len(level(sub(B.j['wr' + s], B.j['el' + s]))),
  wristOverShoulder: (B, s) => len(level(sub(B.j['wr' + s], B.j['sh' + s]))),
  handsApart: (B) => dist(B.j.wrN, B.j.wrF),
  elbowsApart: (B) => dist(B.j.elN, B.j.elF),
  // What a closed hand holds (a bar runs through here: figure3d's HAND_GRIP): where it is along the
  // floor (a side view's left to right), how far down the trunk from the shoulders, and how far in
  // front of the trunk's line.
  gripAlong: (B, s) => grip(B, s)[0],
  gripHeight: (B, s) => grip(B, s)[1],
  gripDown: (B, s) => -dot(sub(grip(B, s), mid(B.j.shN, B.j.shF)), B.up),
  gripFwd: (B, s) => dot(sub(grip(B, s), mid(B.j.shN, B.j.shF)), B.fwd),
  // Legs.
  kneeFlex: (B, s) => ang(B['th' + s], B['sn' + s]),
  hipFlex: (B, s) => { const d = B['th' + s]; const a = ang(d, [-B.up[0], -B.up[1], -B.up[2]]); return dot(d, rot(B.j.q.pelvis, [0, 0, 1])) >= 0 ? a : -a; }, // + thigh in front of the trunk's line (the pelvis's front, whatever the chest's twist)
  thighDrop: (B, s) => Math.asin(Math.max(-1, Math.min(1, -B['th' + s][1]))) * D, // 90: hanging straight down, 0: level, below 0: knee above hip
  shinTilt: (B, s) => ang(B['sn' + s], [0, -1, 0]),
  ankleBend: (B, s) => 90 - ang(B['foot' + s], [-B['sn' + s][0], -B['sn' + s][1], -B['sn' + s][2]]), // + toes toward the shin
  heelLift: (B, s) => Math.min(...HEEL.map((i) => B.j.sole[s][i][1])),
  toeLift: (B, s) => Math.min(...BALL.map((i) => B.j.sole[s][i][1])),
  footHeight: (B, s) => Math.min(...B.j.sole[s].map((p) => p[1])),
  // How far the knee is to the side of the line of its foot (heel to toes), seen from above.
  kneeOffToes: (B, s) => { const a = level(B['foot' + s]); if (len(a) < 0.3) return 0; const u = unit(a); const d = level(sub(B.j['kn' + s], B.j['an' + s])); return Math.abs(d[0] * u[2] - d[2] * u[0]); },
  // How far the knee is in front of the toes along the foot.
  kneePastToes: (B, s) => { const a = level(B['foot' + s]); if (len(a) < 0.3) return 0; return dot(level(sub(B.j['kn' + s], B.j['an' + s])), unit(a)) - 17; },
  kneeHeight: (B, s) => B.j['kn' + s][1],
  kneeOverAnkle: (B, s) => len(level(sub(B.j['kn' + s], B.j['an' + s]))),
  feetApart: (B) => dist(B.j.anN, B.j.anF),
  feetAcross: (B) => { const f = facing(B), at = (s) => B.j.sole[s].reduce((a, p) => add(a, p, 1 / B.j.sole[s].length), [0, 0, 0]), d = sub(at('N'), at('F')); return Math.abs(d[0] * f[2] - d[2] * f[0]); }, // the soles' middles, side to side only: 0 on one line
  kneesApart: (B) => dist(B.j.knN, B.j.knF),
  // Lines through the body: how far from straight the hip (or knee, or shoulder) is.
  hipLine: (B, s) => 180 - ang(sub(B.j['sh' + s], B.j['hp' + s]), sub(B.j['kn' + s], B.j['hp' + s])),
  bodyLine: (B, s) => 180 - ang(sub(B.j['sh' + s], B.j['hp' + s]), sub(B.j['an' + s], B.j['hp' + s])),
  // The same lines through the middle of the body (between the two shoulders, hips, knees, ankles):
  // what a coach sees from the side, whatever the stance's width.
  lineHip: (B) => 180 - ang(sub(mid(B.j.shN, B.j.shF), B.j.hip), sub(mid(B.j.knN, B.j.knF), B.j.hip)),
  lineBody: (B) => 180 - ang(sub(mid(B.j.shN, B.j.shF), B.j.hip), sub(mid(B.j.anN, B.j.anF), B.j.hip)),
  lineKnee: (B) => 180 - ang(sub(B.j.hip, mid(B.j.knN, B.j.knF)), sub(mid(B.j.anN, B.j.anF), mid(B.j.knN, B.j.knF))),
  // How far the hips sag below (+) or pike above (-) the line from shoulders to ankles, in cm.
  hipSag: (B) => { const a = mid(B.j.shN, B.j.shF), b = mid(B.j.anN, B.j.anF); const t = dot(sub(B.j.hip, a), sub(b, a)) / (dot(sub(b, a), sub(b, a)) || 1); return add(a, sub(b, a), t)[1] - B.j.hip[1]; },
  shoulderOverWrist: (B, s) => len(level(sub(B.j['sh' + s], B.j['wr' + s]))),
  hipOverKnee: (B, s) => len(level(sub(B.j['hp' + s], B.j['kn' + s]))),
  shoulderHeight: (B, s) => B.j['sh' + s][1],
  hipsLevel: (B) => Math.abs(B.j.hpN[1] - B.j.hpF[1]),
  // The elbow against the thigh (a concentration curl's brace): from the elbow to the line of that
  // side's thigh, in cm (the two touch at about 10: the thigh's and the arm's half-thickness).
  elbowToThigh: (B, s) => segDist(B.j['el' + s], B.j['hp' + s], B.j['kn' + s]),
  headHeight: (B) => B.j.head[1],
  // The upper arm's turn about the shoulder seen from above against the trunk: + forward of the
  // shoulder's line, - behind it (for arms out to the side: circles, angels).
  shouldersBack: (B) => { const f = facing(B); const mid = [(B.j.shN[0] + B.j.shF[0]) / 2, (B.j.shN[2] + B.j.shF[2]) / 2]; return -((mid[0] - B.j.hip[0]) * f[0] + (mid[1] - B.j.hip[2]) * f[2]); },
  shouldersLevel: (B) => Math.abs(B.j.shN[1] - B.j.shF[1]),
};
// One measure of a frame: "elbowFlex.N", "trunkLean", "wristHeight.N-shoulderHeight.N" (a difference).
export function measure(j, m) {
  const B = j.$body || (j.$body = body(j));
  if (m.includes('-')) { const [a, b] = m.split('-'); return measure(j, a) - measure(j, b); }
  const [name, side] = m.split('.');
  const fn = MEASURES[name];
  if (!fn) throw new Error('form: unknown measure ' + name);
  return fn(B, side);
}
// How far a foot is drawn along the floor in one rep (cm): between two frames, as far as the stillest
// point of its sole that's down in both (a foot that rolls on its ball or heel has one that stays).
function footDrag(fr, s) {
  let d = 0;
  for (let i = 1; i < fr.length; i++) {
    const a = fr[i - 1].j.sole[s], b = fr[i].j.sole[s];
    const on = a.map((p, k) => (p[1] < 0.8 && b[k][1] < 0.8 ? len(level(sub(b[k], p))) : Infinity));
    const m = Math.min(...on);
    if (m < Infinity) d += m;
  }
  return d;
}
// A family's rules against a played rep: [{ rule, ok, got, at }].
export function check(GH, entry, spec, played) {
  const move = moveOf(GH, entry);
  const P = played || frames(GH, move);
  const out = [];
  for (const r of spec.rules || []) {
    if (r.for && !entry.moves.includes(r.for)) continue; // only as this move does it
    const when = r.when || 'all';
    if (r.m.startsWith('footDrag.')) {
      const got = footDrag(P.frames, r.m.slice(-1));
      out.push({ rule: r, ok: got <= r.hi, got: Math.round(got * 10) / 10, at: null });
      continue;
    }
    let fr = P.frames;
    if (!['all', 'range', 'max', 'min'].includes(when)) {
      fr = P.frames.filter((f) => f.pose === when);
      if (!fr.length) { out.push({ rule: r, ok: false, got: null, at: `no pose "${when}" in the rep` }); continue; }
    }
    const vals = fr.map((f) => measure(f.j, r.m));
    let got, at = null;
    if (when === 'range') got = Math.max(...vals) - Math.min(...vals);
    else if (when === 'max') got = Math.max(...vals);
    else if (when === 'min') got = Math.min(...vals);
    else {
      // The value furthest outside (or nearest to) its limits.
      let worst = -Infinity;
      vals.forEach((v, i) => { const over = Math.max(r.lo != null ? r.lo - v : -Infinity, r.hi != null ? v - r.hi : -Infinity); if (over > worst) { worst = over; got = v; at = Math.round(fr[i].t); } });
    }
    const ok = (r.lo == null || got >= r.lo - 1e-6) && (r.hi == null || got <= r.hi + 1e-6);
    out.push({ rule: r, ok, got: Math.round(got * 10) / 10, at });
  }
  return out;
}

/* ---------------------------------------------------------------- the rules every move keeps */
// Whether a move's 2D picture is the same on both sides: nothing of it names the far limbs, twists
// or leans to a side, so its figure must come out exactly mirrored.
export function symmetric(move) {
  if (move.uni || (move.view || 'side') === 'top') return (move.view || 'side') === 'top' && !move.uni && Object.values(move.poses).every((p) => !p.aF && !p.lF && !(p.ik && (p.ik.hdF || p.ik.anF)));
  for (const p of Object.values(move.poses)) {
    if (p.aF || p.lF || p.tw) return false;
    if (p.ik && (p.ik.hdF || p.ik.anF)) return false;
    if (p.pole && (p.pole.hdF || p.pole.anF)) return false;
    if (p.depth && (p.depth.elF || p.depth.wrF)) return false;
    if (move.view === 'front' && (p.t || p.n)) return false;
    if (p.sc && Object.keys(p.sc).some((k) => /F$/.test(k) && p.sc[k] !== p.sc[k.replace(/F$/, 'N')])) return false;
    if (p.sc && Object.keys(p.sc).some((k) => /N$/.test(k) && p.sc[k] !== p.sc[k.replace(/N$/, 'F')])) return false;
  }
  if ((move.equip || []).some((e) => e.hands === 'N' || e.hands === 'F' || (!e.hands && e.type !== 'kb'))) return false;
  if (move.bend && Object.keys(move.bend).some((k) => /F$/.test(k))) return false;
  return true;
}
// Body-segment masses (fractions of body mass) and where each one's centre is along it (Winter,
// Biomechanics and Motor Control of Human Movement, 4th ed., table 4.1).
const MASS = { head: 0.081, trunk: 0.497, ua: 0.028, fa: 0.016, hand: 0.006, th: 0.1, sn: 0.0465, foot: 0.0145 };
export function centreOfMass(j) {
  let c = [0, 0, 0];
  const put = (p, m) => { c = add(c, p, m); };
  put(j.head, MASS.head);
  put(add(j.hip, sub(j.neck, j.hip), 0.5), MASS.trunk);
  for (const s of SIDES) {
    put(add(j['sh' + s], sub(j['el' + s], j['sh' + s]), 0.436), MASS.ua);
    put(add(j['el' + s], sub(j['wr' + s], j['el' + s]), 0.43), MASS.fa);
    put(add(j['wr' + s], rot(j.q['hd' + s], [0, 5, 0])), MASS.hand);
    put(add(j['hp' + s], sub(j['kn' + s], j['hp' + s]), 0.433), MASS.th);
    put(add(j['kn' + s], sub(j['an' + s], j['kn' + s]), 0.433), MASS.sn);
    put(add(j['an' + s], rot(j.q['ft' + s], [0, 5, -4])), MASS.foot);
  }
  return c;
}
// How far a point is outside the convex hull of some points on the floor (0 inside), in cm.
function outsideHull(p, pts) {
  const P = pts.map((q) => [q[0], q[2]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [], upper = [];
  for (const q of P) { while (lower.length >= 2 && cr(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop(); lower.push(q); }
  for (const q of P.slice().reverse()) { while (upper.length >= 2 && cr(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop(); upper.push(q); }
  const hull = lower.slice(0, -1).concat(upper.slice(0, -1));
  if (hull.length < 3) return Infinity;
  const x = [p[0], p[2]];
  let worst = -Infinity;
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i], b = hull[(i + 1) % hull.length];
    const e = [b[0] - a[0], b[1] - a[1]], l = Math.hypot(e[0], e[1]) || 1;
    // Counter-clockwise hull: a point outside is to the right of an edge.
    worst = Math.max(worst, -((e[0] * (x[1] - a[1]) - e[1] * (x[0] - a[0])) / l));
  }
  return Math.max(0, worst);
}

// The joints' ranges (tools/blender/limits.json, which the rig keeps), with a couple of degrees to
// spare for what the data's rounding costs.
const RANGES = JSON.parse(readFileSync(join(root, 'tools/blender/limits.json'), 'utf8'));
export const LIMITS = {
  floor: -0.3, // cm a shoe's sole may be below the floor (the app's own tolerance)
  slide: 0.3, // cm a planted point may be off its place
  flatSlide: 1, // cm a sole flat on the floor may travel while it stays flat
  elbow: [RANGES.elbow[0], RANGES.elbow[1] + 2], knee: [RANGES.knee[0], RANGES.knee[1] + 2], // degrees of bend
  wrist: RANGES.wrist + 5, neck: RANGES.neck + 2, twist: RANGES.trunk_twist + 2,
  hipFlex: RANGES.hip_flexion + 2, hipExt: RANGES.hip_extension + 2,
  ankleUp: RANGES.ankle_dorsiflexion + 2, ankleDown: RANGES.ankle_plantarflexion + 2,
  shoulderBack: RANGES.shoulder_behind + 2, // the upper arm behind the trunk's line
  mirror: 0.3, mirrorTurn: 1.5, // cm and degrees a symmetric move's sides may differ
  balance: 3, // cm the centre of mass may be outside the feet's footprint
  jump: 3.5, // a joint's most in one frame against its average over the step, and cm on top
  body: 2.5, bodyHead: 3.5, solid: 2.5, held: 2, heldBall: 3,
};
// Feet that are meant to travel along the floor: walking on the spot, a treadmill's belt, heels on a towel.
const SLIDES = /^(walk|inclineWalk|hamSlide|hamSlide1|marchEasy)$/;

// The general rules for one entry: { name: { ok, worst, at } }. track: its bake (GH.motion.trackFor).
export function general(GH, entry, played) {
  const move = moveOf(GH, entry);
  const P = played || frames(GH, move);
  const F = P.frames;
  const R = {};
  const note = (k, v, at, lim, lower) => {
    const r = R[k] || (R[k] = { ok: true, worst: lower ? Infinity : -Infinity, at: null, lim });
    if (lower ? v < r.worst : v > r.worst) { r.worst = v; r.at = at; }
    if (lower ? v < lim : v > lim) r.ok = false;
  };
  const at = (f, what) => `${what}@${Math.round(f.t)}ms`;
  const bake = GH.motion.trackFor(move);
  const solids = GH.figure3d._solids(move);
  const sym = symmetric(move);
  const mirror = (p, axis) => p.map((v, i) => (i === axis ? -v : v));
  // Which way is across the body in the figure's space: z in side and top views, x in front views.
  const across = (move.view || 'side') === 'front' ? 0 : 2;
  // A foot that isn't planted but is down on the floor at some pose of the rep is stepping: the
  // figure's balance is then in its momentum, not over its feet.
  const stepping = !!bake && F.some((f) => f.pose && SIDES.some((s) => !(GH.motion.locate(bake, f.t).step.path.plant || {})['an' + s] && Math.min(...f.j.sole[s].map((p) => p[1])) < 3));
  for (let i = 0; i < F.length; i++) {
    const f = F[i], j = f.j, B = body(j);
    // 1. Nothing through the floor.
    for (const s of SIDES) note('floor', -Math.min(...j.sole[s].map((p) => p[1])), at(f, 'sole' + s), -LIMITS.floor);
    for (const [k, r] of [['hip', 8], ['neck', 5], ['head', 8.5], ['knN', 4.5], ['knF', 4.5], ['elN', 3], ['elF', 3], ['wrN', 1.8], ['wrF', 1.8], ['anN', 3], ['anF', 3]]) note('floor', r - j[k][1] - 0.3 + LIMITS.floor, at(f, k), -LIMITS.floor);
    // 2. Nothing planted slides.
    if (bake) {
      const loc = GH.motion.locate(bake, f.t);
      for (const [limb, pl] of Object.entries(loc.step.path.plant || {})) {
        const s = limb.slice(-1), arm = limb[0] === 'h';
        const end = j[(arm ? 'wr' : 'an') + s], q = j.q[(arm ? 'hd' : 'ft') + s];
        note('slide', dist(add(end, rot(q, pl.local)), pl.at), at(f, limb), LIMITS.slide);
      }
    }
    // 3. Joints inside their ranges.
    for (const s of SIDES) {
      const e = hinge(j.q['ua' + s], B['fa' + s], 1);
      note('elbow', Math.max(LIMITS.elbow[0] - e, e - LIMITS.elbow[1]), at(f, 'el' + s + ' ' + e.toFixed(0) + '°'), 0.5);
      const k = hinge(j.q['th' + s], B['sn' + s], -1);
      note('knee', Math.max(LIMITS.knee[0] - k, k - LIMITS.knee[1]), at(f, 'kn' + s + ' ' + k.toFixed(0) + '°'), 0.5);
      note('wrist', MEASURES.wristBend(B, s), at(f, 'wr' + s), LIMITS.wrist);
      const hf = MEASURES.hipFlex(B, s);
      note('hip', Math.max(hf - LIMITS.hipFlex, -hf - LIMITS.hipExt), at(f, 'hp' + s + ' ' + hf.toFixed(0) + '°'), 0);
      const ab = MEASURES.ankleBend(B, s);
      note('ankle', Math.max(ab - LIMITS.ankleUp, -ab - LIMITS.ankleDown), at(f, 'an' + s + ' ' + ab.toFixed(0) + '°'), 0);
      // How far the upper arm is behind the body's front plane: straight back up to the shoulder's
      // extension, out to the side less (it's the chest that stops it there).
      const back = Math.asin(Math.max(-1, Math.min(1, -dot(B['ua' + s], B.fwd)))) * D;
      const wide = Math.abs(dot(B['ua' + s], B['out' + s])) > 0.6;
      note('shoulder', back - (wide ? LIMITS.shoulderBack - 15 : LIMITS.shoulderBack), at(f, 'sh' + s + ' ' + back.toFixed(0) + '° behind' + (wide ? ', out wide' : '')), 0);
    }
    note('neck', qang(j.q.head, j.q.chest), at(f, 'neck'), LIMITS.neck);
    note('twist', Math.abs(MEASURES.twist(B)), at(f, 'trunk'), LIMITS.twist);
    // 4. A symmetric move is symmetric.
    if (sym) {
      const mid = j.hip[across];
      for (const k of ['sh', 'el', 'wr', 'hp', 'kn', 'an']) {
        const a = j[k + 'N'], b = mirror(j[k + 'F'], across);
        b[across] += 2 * mid;
        note('mirror', dist(a, b), at(f, k), LIMITS.mirror);
      }
    }
    // 5. Segment lengths never change.
    for (const s of SIDES) for (const [a, b, L] of [['sh', 'el', 29], ['el', 'wr', 25], ['hp', 'kn', 43], ['kn', 'an', 42]]) note('lengths', Math.abs(dist(j[a + s], j[b + s]) - L), at(f, a + s), 0.05);
    // 6. Limbs out of the trunk and head, the body out of solid props, kit in the hands.
    note('body', j.inBody.d - (/^hand.*head/.test(j.inBody.what) ? LIMITS.bodyHead - LIMITS.body : 0), at(f, j.inBody.what), LIMITS.body);
    for (const [k, d] of Object.entries(j.held)) note('held', d - (k.startsWith('ball') ? LIMITS.heldBall - LIMITS.held : 0), at(f, k), LIMITS.held);
    const pts = [['hip', 10], ['neck', 7], ['head', 9]];
    for (const s of SIDES) pts.push(['kn' + s, 5], ['an' + s, 3], ['el' + s, 4], ['wr' + s, 3]);
    for (const box of solids) for (const [k, r] of pts) note('solid', inside(box, j[k], r), at(f, k), LIMITS.solid);
    // 7. Standing on its feet alone, its weight is over them.
    const st = standing(j, bake, f.t, GH, solids, move, stepping);
    if (st) note('balance', outsideHull(centreOfMass(j), st), at(f, 'centre of mass'), LIMITS.balance);
  }
  // A foot that nothing plants, flat on the floor through a whole step of the rep and never lifting,
  // doesn't travel along it (a foot that takes off is stepping; this one would be sliding).
  if (!SLIDES.test(entry.form)) {
    for (let si = 0; si < P.tl.steps.length; si++) {
      const fr = F.filter((f) => { const st = stepAt(P.tl, f.t); return st.i === si && !st.hold; });
      if (fr.length < 3) continue;
      for (const s of SIDES) {
        if (bake && (GH.motion.locate(bake, fr[1].t).step.path.plant || {})['an' + s]) continue;
        const flat = fr.every((f) => BALL.some((k) => f.j.sole[s][k][1] < 1) && HEEL.some((k) => f.j.sole[s][k][1] < 1));
        if (!flat) continue;
        const mid = (f) => f.j.sole[s].reduce((m, p) => [m[0] + p[0] / 9, m[1] + p[2] / 9], [0, 0]);
        const a = mid(fr[0]);
        let far = 0;
        for (const f of fr) { const b = mid(f); far = Math.max(far, Math.hypot(b[0] - a[0], b[1] - a[1])); }
        note('flatSlide', far, at(fr[0], 'ft' + s + ' in step ' + si), LIMITS.flatSlide);
      }
    }
  }
  // 8. Tempo: the rep takes what its steps say, holds are still, and nothing jumps: no joint
  //    travels in one frame more than a few times its average over that step.
  for (const k of ['wrN', 'wrF', 'elN', 'elF', 'knN', 'knF', 'anN', 'anF', 'hip', 'head']) {
    for (let i = 1; i < F.length; i++) {
      const a = F[i - 1], b = F[i];
      const dt = b.t - a.t;
      if (dt <= 0) continue;
      const sa = stepAt(P.tl, a.t), sb = stepAt(P.tl, b.t);
      const d = dist(a.j[k], b.j[k]);
      if (sa.hold && sb.hold && sa.i === sb.i) { note('holds', d, at(b, k), 0.05); continue; }
      // The step's whole travel of this joint, as an average speed.
      const st = P.tl.steps[sb.i];
      const from = F.find((x) => x.t >= sb.t0 - 0.01), to = F.find((x) => x.t >= sb.t0 + st.ms - 0.01) || F[F.length - 1];
      let path = 0;
      for (let q = F.indexOf(from) + 1; q <= F.indexOf(to); q++) path += dist(F[q - 1].j[k], F[q].j[k]);
      const mean = st.ms ? (path / st.ms) * dt : 0;
      note('jumps', d - LIMITS.jump * mean, at(b, k + ' ' + d.toFixed(1) + ' cm in a frame'), 1.2);
    }
  }
  return R;
}
function stepAt(tl, t) {
  let r = ((t % tl.total) + tl.total) % tl.total, t0 = 0;
  for (let i = 0; i < tl.steps.length; i++) {
    const s = tl.steps[i];
    if (r < s.ms) return { i, hold: false, t0 };
    r -= s.ms;
    if (r < s.hold) return { i, hold: true, t0 };
    r -= s.hold; t0 += s.ms + s.hold;
  }
  return { i: tl.steps.length - 1, hold: true, t0 };
}
// A box { m (column-major 4×4), size }: how deep a ball (p, r) is inside it.
function inside(b, p, r) {
  const m = b.m, sx = Math.hypot(m[0], m[1], m[2]), sy = Math.hypot(m[4], m[5], m[6]), sz = Math.hypot(m[8], m[9], m[10]);
  const d = [p[0] - m[12], p[1] - m[13], p[2] - m[14]];
  const loc = [dot(d, [m[0] / sx, m[1] / sx, m[2] / sx]) / sx, dot(d, [m[4] / sy, m[5] / sy, m[6] / sy]) / sy, dot(d, [m[8] / sz, m[9] / sz, m[10] / sz]) / sz];
  let dep = Infinity;
  for (let k = 0; k < 3; k++) dep = Math.min(dep, b.size[k] / 2 + r - Math.abs(loc[k]));
  return dep;
}
// The soles' points on the floor when the figure stands on its feet alone at this moment (nothing
// else holds it: no planted hand, no seat or wall or kit to lean on, not in the air, not a move
// that throws its weight about), or null.
function standing(j, bake, t, GH, solids, move, stepping) {
  if (move.ballistic || move.impact || (move.props || []).length) return null;
  if (!bake) return null;
  // (Not a rep that steps: the same feet are planted through all of it. A walk's balance is in its momentum.)
  const feet = (st) => ['anN', 'anF'].filter((l) => (st.path.plant || {})[l]).join();
  if (bake.steps.some((st) => feet(st) !== feet(bake.steps[0]))) return null;
  if (stepping) return null;
  const plant = GH.motion.locate(bake, t).step.path.plant || {};
  if (plant.hdN || plant.hdF) return null;
  const pts = [];
  for (const s of SIDES) {
    const pl = plant['an' + s];
    if (!pl) continue;
    // Each sole point that is down.
    for (const p of j.sole[s]) if (p[1] < 1.2) pts.push(p);
  }
  if (pts.length < 3) return null;
  // Upright enough to be standing: the hip well above the knees' height or the trunk upright.
  if (j.hip[1] < 35) return null;
  void solids;
  return pts;
}
