/* Baked 3D motion: the keyframes authored in Blender (tools/blender/), and how the 3D figure plays them.
 *
 * The 2D pose engine still says what a move is (its poses, its rep's steps and tempo). For a move
 * with a bake, the 3D figure takes its joints from here instead of lifting the 2D picture: every
 * way between two poses is a few keyed 3D poses solved in Blender (the pelvis, the trunk's twist,
 * the head, both shoulders, and each joint's turn against the segment it hangs from), blended as
 * Blender blends them, and what's planted on the floor or on kit along the way. A move is found by
 * a hash of what its motion is drawn from (sourceOf), so a kit swap or a move added later simply has
 * no bake and is lifted as before.
 *
 * Nothing here needs three.js or a browser: tools/blender/pack.mjs writes motion-data.js with
 * encode(), test/form.mjs plays every bake with trackFor() and poseAt().
 */
import DATA from './motion-data.js';

/* ---------------------------------------------------------------- a pose, as numbers */
// One keyed pose is 72 numbers, in groups. Lengths are centimetres (as figure3d: +Y up, floor at 0).
// The pelvis is placed and turned in the figure's space; every other turn is a joint's, against its
// parent's axes (+Y along a bone, +Z its front): the head and the upper arms against the chest, a
// forearm against its upper arm (the elbow's hinge), a hand against that, a thigh against the pelvis,
// a shin against its thigh, a foot against its shin. The shoulders and the head's centre are points
// in the chest's axes, from the hip. A turn is a quaternion [x, y, z, w].
export const GROUPS = [
  ['hip', 3, 'p'], ['qp', 4, 'q'], ['tw', 1, 'a'], ['tl', 1, 'p'], ['head', 3, 'p'], ['qh', 4, 'q'], ['shN', 3, 'p'], ['shF', 3, 'p'],
  ['uaN', 4, 'q'], ['uaF', 4, 'q'], ['faN', 4, 'q'], ['faF', 4, 'q'], ['hdN', 4, 'q'], ['hdF', 4, 'q'],
  ['thN', 4, 'q'], ['thF', 4, 'q'], ['snN', 4, 'q'], ['snF', 4, 'q'], ['ftN', 4, 'q'], ['ftF', 4, 'q'],
  ['curlN', 1, 'c'], ['curlF', 1, 'c'],
];
export const OFF = {};
let size = 0;
for (const [k, n] of GROUPS) { OFF[k] = size; size += n; }
export const SIZE = size; // 72
// What's planted: a hand or a foot held on a point of the floor or of kit through a path.
export const LIMBS = ['hdN', 'hdF', 'anN', 'anF'];
export const LEN = { ua: 29, fa: 25, th: 43, sn: 42, hipW: 8.5 };
export const STEPS = 16; // a path's keys sit on sixteenths of the way

// Quantised as 16-bit integers: lengths to 1/32 cm, turns as rotation vectors (axis × angle) to
// 1/10000 rad, a hand's curl to 1/1000.
const SCALE = { p: 32, a: 10000, c: 1000 };
const QN = 3; // a turn is stored as three numbers

/* ---------------------------------------------------------------- small maths on arrays */
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export function qmul(a, b) {
  return [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
}
export function qrot(q, v) {
  const x = q[0], y = q[1], z = q[2], w = q[3];
  const tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
}
export const qinv = (q) => [-q[0], -q[1], -q[2], q[3]];
function qnorm(q) { const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1; return [q[0] / l, q[1] / l, q[2] / l, q[3] / l]; }
// The shortest turn taking unit vector a to unit vector b.
export function qarc(a, b) {
  const d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  if (d > 0.999999) return [0, 0, 0, 1];
  if (d < -0.999999) { const p = Math.abs(a[0]) < 0.9 ? [0, -a[2], a[1]] : [-a[1], a[0], 0]; const l = Math.hypot(p[0], p[1], p[2]); return [p[0] / l, p[1] / l, p[2] / l, 0]; }
  return qnorm([a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0], 1 + d]);
}
// Rotation whose +Y is y (unit) and whose +Z is as near z as it can be.
export function qframe(y, z) {
  const d = z[0] * y[0] + z[1] * y[1] + z[2] * y[2];
  let Z = [z[0] - y[0] * d, z[1] - y[1] * d, z[2] - y[2] * d];
  let l = Math.hypot(Z[0], Z[1], Z[2]);
  if (l < 1e-6) { Z = Math.abs(y[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]; const k = Z[0] * y[0] + Z[1] * y[1] + Z[2] * y[2]; Z = [Z[0] - y[0] * k, Z[1] - y[1] * k, Z[2] - y[2] * k]; l = Math.hypot(Z[0], Z[1], Z[2]); }
  Z = [Z[0] / l, Z[1] / l, Z[2] / l];
  const X = [y[1] * Z[2] - y[2] * Z[1], y[2] * Z[0] - y[0] * Z[2], y[0] * Z[1] - y[1] * Z[0]];
  // The matrix with columns X, y, Z, as a quaternion.
  const tr = X[0] + y[1] + Z[2];
  let q;
  if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; q = [(y[2] - Z[1]) / s, (Z[0] - X[2]) / s, (X[1] - y[0]) / s, s / 4]; } else if (X[0] > y[1] && X[0] > Z[2]) { const s = Math.sqrt(1 + X[0] - y[1] - Z[2]) * 2; q = [s / 4, (y[0] + X[1]) / s, (Z[0] + X[2]) / s, (y[2] - Z[1]) / s]; } else if (y[1] > Z[2]) { const s = Math.sqrt(1 + y[1] - X[0] - Z[2]) * 2; q = [(y[0] + X[1]) / s, s / 4, (Z[1] + y[2]) / s, (Z[0] - X[2]) / s]; } else { const s = Math.sqrt(1 + Z[2] - X[0] - y[1]) * 2; q = [(Z[0] + X[2]) / s, (Z[1] + y[2]) / s, s / 4, (X[1] - y[0]) / s]; }
  return qnorm(q);
}
export function toRotVec(q) {
  let [x, y, z, w] = q;
  if (w < 0) { x = -x; y = -y; z = -z; w = -w; }
  const s = Math.hypot(x, y, z);
  if (s < 1e-9) return [0, 0, 0];
  const k = (2 * Math.atan2(s, w)) / s;
  return [x * k, y * k, z * k];
}
export function fromRotVec(v) {
  const th = Math.hypot(v[0], v[1], v[2]);
  if (th < 1e-9) return [0, 0, 0, 1];
  const k = Math.sin(th / 2) / th;
  return [v[0] * k, v[1] * k, v[2] * k, Math.cos(th / 2)];
}

/* ---------------------------------------------------------------- what a move's motion is drawn from */
// Everything of a move that decides how its figure moves (not its words, dosing or tempo). A rep
// that flows through its keyframes is drawn from its timing too: the path bends with it.
export function sourceOf(m) {
  const rep = m.rep || [];
  const flowing = !!m.flow || rep.some((s) => s.through);
  return {
    view: m.view || 'side', pin: m.pin || null, poses: m.poses, bend: m.bend || null, props: m.props || [], equip: m.equip || [],
    form: m.form || null, uni: !!m.uni, lead: m.leadLimbs || null, chin: /chin/.test(m.id || ''),
    // The muscles only where the lift reads them: a curl's palms-up grip, and which way up a figure
    // seen from above lies.
    mus: (m.view === 'top' ? m.muscles || [] : (m.muscles || [])[0] === 'biceps' ? 1 : 0),
    flow: flowing ? [m.flow ? 1 : 0].concat(rep.map((s) => [s.to, s.ms, s.hold || 0, s.through ? 1 : 0])) : null,
  };
}
// A short hash of plain data (53 bits, in base 36): cyrb53 over its JSON.
export function hash(o) {
  const s = typeof o === 'string' ? o : JSON.stringify(o);
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}
export const hashOf = (m) => hash(sourceOf(m));

/* ---------------------------------------------------------------- the data: encode and decode */
const b64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function toBase64(i16) {
  const u8 = new Uint8Array(i16.buffer, i16.byteOffset, i16.byteLength);
  let out = '';
  for (let i = 0; i < u8.length; i += 3) {
    const a = u8[i], b = u8[i + 1], c = u8[i + 2];
    out += b64[a >> 2] + b64[((a & 3) << 4) | ((b || 0) >> 4)] + (i + 1 < u8.length ? b64[((b & 15) << 2) | ((c || 0) >> 6)] : '=') + (i + 2 < u8.length ? b64[c & 63] : '=');
  }
  return out;
}
let lut = null;
function fromBase64(s) {
  if (!lut) { lut = new Uint8Array(128); for (let i = 0; i < 64; i++) lut[b64.charCodeAt(i)] = i; }
  let n = s.length;
  while (n && s[n - 1] === '=') n--;
  const bytes = (n * 3) >> 2;
  const u8 = new Uint8Array(bytes + (bytes & 1));
  for (let i = 0, o = 0; i < n; i += 4) {
    const a = lut[s.charCodeAt(i)], b = lut[s.charCodeAt(i + 1)], c = i + 2 < n ? lut[s.charCodeAt(i + 2)] : 0, d = i + 3 < n ? lut[s.charCodeAt(i + 3)] : 0;
    u8[o++] = (a << 2) | (b >> 4);
    if (o < bytes) u8[o++] = ((b & 15) << 4) | (c >> 2);
    if (o < bytes) u8[o++] = ((c & 3) << 6) | d;
  }
  return new Int16Array(u8.buffer, 0, bytes >> 1);
}
const q16 = (v, k) => clamp(Math.round(v * k), -32767, 32767);
// The stored numbers of one group of a pose (a turn becomes its rotation vector).
function groupOut(pose, gi, out) {
  const [k, n, kind] = GROUPS[gi], o = OFF[k];
  if (kind === 'q') { const v = toRotVec([pose[o], pose[o + 1], pose[o + 2], pose[o + 3]]); for (let i = 0; i < QN; i++) out.push(q16(v[i], SCALE.a)); } else for (let i = 0; i < n; i++) out.push(q16(pose[o + i], SCALE[kind]));
}
function groupIn(d, at, gi, pose) {
  const [k, n, kind] = GROUPS[gi], o = OFF[k];
  if (kind === 'q') { const q = fromRotVec([d[at] / SCALE.a, d[at + 1] / SCALE.a, d[at + 2] / SCALE.a]); pose[o] = q[0]; pose[o + 1] = q[1]; pose[o + 2] = q[2]; pose[o + 3] = q[3]; return at + QN; }
  for (let i = 0; i < n; i++) pose[o + i] = d[at + i] / SCALE[kind];
  return at + n;
}
// A pose as it comes back out of the data (what the figure will really show).
export function quantised(pose) {
  const out = [];
  for (let gi = 0; gi < GROUPS.length; gi++) groupOut(pose, gi, out);
  const back = new Float64Array(SIZE);
  let at = 0;
  for (let gi = 0; gi < GROUPS.length; gi++) at = groupIn(out, at, gi, back);
  return back;
}

// track: { cam: [az, el] | null, paths: { key: { at: [i…], poses: [pose…], plant } } }
//   key   'from>to' (pose names: the way between them, played with the rep's easing) or '#i' (step
//         i of a flowing rep, played in time)
//   at    where each keyed pose sits, in sixteenths of the way (0 … 16)
//   plant { limb: { at: [x, y, z], local: [x, y, z], q } }: the point `local` of the hand or foot
//         (in its own axes) stays on `at`; with q, the hand or foot is turned so (a flat sole)
// Stored as 16-bit numbers: each pose as two numbers saying which groups it changes from the pose
// stored before it (a group that stays put to under half a millimetre or a tenth of a degree is left
// out), then those groups; after a path's poses, its planted points.
function moved(pose, last, gi) {
  const [k, n, kind] = GROUPS[gi], o = OFF[k];
  if (kind === 'q') return Math.abs(pose[o] * last[o] + pose[o + 1] * last[o + 1] + pose[o + 2] * last[o + 2] + pose[o + 3] * last[o + 3]) < 0.9999996;
  const tol = kind === 'p' ? 0.045 : kind === 'a' ? 0.002 : 0.02;
  for (let i = 0; i < n; i++) if (Math.abs(pose[o + i] - last[o + i]) > tol) return true;
  return false;
}
export function encode(track) {
  const nums = [], desc = [];
  let last = null;
  for (const key of Object.keys(track.paths)) {
    const p = track.paths[key];
    let plant = 0;
    LIMBS.forEach((l, i) => { const pl = p.plant && p.plant[l]; if (pl) plant |= (1 << i) | (pl.q ? 16 << i : 0); });
    // Where the keys sit, as one number: a bit per sixteenth.
    let where = 0;
    for (const i of p.at) where |= 1 << i;
    desc.push([key, where, plant]);
    for (const pose of p.poses) {
      let mask = 0;
      for (let gi = 0; gi < GROUPS.length; gi++) if (!last || moved(pose, last, gi)) mask |= 1 << gi;
      nums.push(mask & 0x7fff, mask >> 15);
      const part = [];
      for (let gi = 0; gi < GROUPS.length; gi++) if (mask & (1 << gi)) groupOut(pose, gi, part);
      // What the reader will hold after this pose: the next one is compared with that.
      const now = last ? Float64Array.from(last) : new Float64Array(SIZE);
      let at = 0;
      for (let gi = 0; gi < GROUPS.length; gi++) if (mask & (1 << gi)) at = groupIn(part, at, gi, now);
      last = now;
      for (const v of part) nums.push(v);
    }
    LIMBS.forEach((l) => {
      const pl = p.plant && p.plant[l];
      if (!pl) return;
      for (const v of pl.at.concat(pl.local)) nums.push(q16(v, SCALE.p));
      if (pl.q) for (const v of toRotVec(pl.q)) nums.push(q16(v, SCALE.a));
    });
  }
  const e = { p: desc, d: toBase64(Int16Array.from(nums)) };
  if (track.cam) e.c = track.cam;
  return e;
}
export function decode(e) {
  const d = fromBase64(e.d);
  let last = new Float64Array(SIZE);
  let at = 0;
  const paths = {};
  for (const [key, where, plantBits] of e.p) {
    const poses = [], ats = [];
    for (let i = 0; i <= STEPS; i++) {
      if (!(where & (1 << i))) continue;
      const pose = Float64Array.from(last);
      const mask = d[at] | (d[at + 1] << 15);
      at += 2;
      for (let gi = 0; gi < GROUPS.length; gi++) if (mask & (1 << gi)) at = groupIn(d, at, gi, pose);
      poses.push(pose); ats.push(i);
      last = pose;
    }
    const plant = {};
    LIMBS.forEach((l, i) => {
      if (!(plantBits & (1 << i))) return;
      const v = []; for (let k = 0; k < 6; k++) v.push(d[at++] / SCALE.p);
      plant[l] = { at: v.slice(0, 3), local: v.slice(3), q: null };
      if (plantBits & (16 << i)) { plant[l].q = fromRotVec([d[at] / SCALE.a, d[at + 1] / SCALE.a, d[at + 2] / SCALE.a]); at += 3; }
    });
    paths[key] = finish({ at: ats, poses, plant });
  }
  return { cam: e.c || null, paths };
}
function finish(path) {
  // Each pose its own copy, neighbouring turns on the same side of the sphere so they blend the
  // short way.
  path.poses = path.poses.map((p) => Float64Array.from(p));
  for (let i = 1; i < path.poses.length; i++) alignTurns(path.poses[i - 1], path.poses[i]);
  path.m = null;
  return path;
}
// b's turns (in place) on the same side of the sphere as a's.
export function alignTurns(a, b) {
  for (const [k, , kind] of GROUPS) {
    if (kind !== 'q') continue;
    const o = OFF[k];
    if (a[o] * b[o] + a[o + 1] * b[o + 1] + a[o + 2] * b[o + 2] + a[o + 3] * b[o + 3] < 0) for (let i = 0; i < 4; i++) b[o + i] = -b[o + i];
  }
  return b;
}

/* ---------------------------------------------------------------- finding a move's bake */
const decoded = new Map();
let disabled = false;
// Tests and the before/after sheets: play every move by lifting, as if nothing were baked.
export function useBakes(on) { disabled = !on; }
export const entries = () => DATA.e || {};
function trackOfHash(h) {
  if (decoded.has(h)) return decoded.get(h);
  const e = (DATA.e || {})[h];
  const t = e ? decode(e) : null;
  if (t) t.hash = h;
  decoded.set(h, t);
  return t;
}
const ease = (t) => 0.5 - 0.5 * Math.cos(Math.PI * t);
const TILDE = /^([^~]+)~([^~]+)~([\d.]+)$/;
// Where a named pose sits: on the way from a to b, f of the way along ("a~b~0.5" is halfway).
function where(name) { const m = TILDE.exec(name); return m ? { a: m[1], b: m[2], f: parseFloat(m[3]) } : { a: name, b: null, f: 0 }; }
// The stretch of a stored path that goes from pose `from` to pose `to`: { path, s0, s1 }.
function stretch(track, from, to) {
  const P = track.paths;
  const along = (a, b, s0, s1) => (P[a + '>' + b] ? { path: P[a + '>' + b], s0, s1 } : P[b + '>' + a] ? { path: P[b + '>' + a], s0: 1 - s0, s1: 1 - s1 } : null);
  if (P[from + '>' + to]) return { path: P[from + '>' + to], s0: 0, s1: 1 };
  if (P[to + '>' + from]) return { path: P[to + '>' + from], s0: 1, s1: 0 };
  const A = where(from), B = where(to);
  if (!A.b && !B.b) return null;
  if (A.b && B.b) return A.a === B.a && A.b === B.b ? along(A.a, A.b, A.f, B.f) : A.a === B.b && A.b === B.a ? along(A.a, A.b, A.f, 1 - B.f) : null;
  if (B.b) return A.a === B.a ? along(B.a, B.b, 0, B.f) : A.a === B.b ? along(B.a, B.b, 1, B.f) : null;
  return B.a === A.a ? along(A.a, A.b, A.f, 0) : B.a === A.b ? along(A.a, A.b, A.f, 1) : null;
}
// A move's bake, ready to play: { track, steps: [{ path, s0, s1, timed, m }], total } or null when
// there's none (or it doesn't cover every step of this move's rep).
export function trackFor(move) {
  if (disabled || !move || !move.rep || !move.poses) return null;
  const track = trackOfHash(hashOf(move));
  return track ? plan(track, move) : null;
}
export function plan(track, move) {
  const rep = move.rep, n = rep.length;
  const steps = [];
  let total = 0;
  for (let i = 0; i < n; i++) {
    const s = rep[i], from = rep[(i - 1 + n) % n].to;
    const timed = track.paths['#' + i];
    const st = timed ? { path: timed, s0: 0, s1: 1, timed: true } : from === s.to ? { path: null, s0: 0, s1: 0 } : stretch(track, from, s.to);
    if (!st) return null;
    st.ms = s.ms; st.hold = s.hold || 0; st.to = s.to;
    steps.push(st);
    total += st.ms + st.hold;
  }
  // A step that goes nowhere (a hold spelt as a step) stays where the one before it ended.
  for (let i = 0; i < n; i++) {
    if (steps[i].path) continue;
    let j = (i - 1 + n) % n, guard = 0;
    while (!steps[j].path && guard++ < n) j = (j - 1 + n) % n;
    if (!steps[j].path) return null;
    steps[i].path = steps[j].path; steps[i].s0 = steps[i].s1 = steps[j].s1; steps[i].timed = steps[j].timed;
  }
  // A flowing rep: each step's slopes at its ends carry on from its neighbours' (or are flat where
  // the rep stops), as Blender's curve through the same keys does.
  const flowAll = !!move.flow;
  const glides = (i) => !steps[i].hold && (!!rep[i].through || flowAll); // the rep carries on through step i's end
  for (let i = 0; i < n; i++) {
    const st = steps[i];
    if (!st.timed) continue;
    const ip = (i - 1 + n) % n, prev = steps[ip], next = steps[(i + 1) % n];
    const pk = prev.path.at.length - 2;
    const before = !glides(ip) || !prev.timed ? 'stop' : { pose: prev.path.poses[pk], ds: ((STEPS - prev.path.at[pk]) / STEPS) * (prev.ms / (st.ms || 1)) };
    const after = !glides(i) || !next.timed ? 'stop' : { pose: next.path.poses[1], ds: (next.path.at[1] / STEPS) * (next.ms / (st.ms || 1)) };
    st.m = slopes(st.path, before, after);
  }
  return { track, steps, total, cam: track.cam };
}

/* ---------------------------------------------------------------- blending keyed poses */
// The slope of every number at every key of a path (per unit of the way): between its neighbours'
// values (Catmull-Rom over uneven spacing), one-sided at the path's ends unless `before` / `after`
// say otherwise: 'stop' (flat), or { pose, ds } (the key beyond that end and how far away it is).
export function slopes(path, before, after) {
  const P = path.poses, n = P.length, S = path.at.map((i) => i / STEPS);
  const out = [];
  for (let k = 0; k < n; k++) {
    const m = new Float64Array(SIZE);
    let a = k > 0 ? P[k - 1] : null, sa = k > 0 ? S[k - 1] : 0, b = k + 1 < n ? P[k + 1] : null, sb = k + 1 < n ? S[k + 1] : 0;
    let flat = false;
    if (!a) { if (before === 'stop') flat = true; else if (before) { a = alignTurns(P[k], Float64Array.from(before.pose)); sa = S[k] - before.ds; } else { a = P[k]; sa = S[k]; } }
    if (!b) { if (after === 'stop') flat = true; else if (after) { b = alignTurns(P[k], Float64Array.from(after.pose)); sb = S[k] + after.ds; } else { b = P[k]; sb = S[k]; } }
    if (!flat && sb - sa > 1e-9) for (let j = 0; j < SIZE; j++) m[j] = (b[j] - a[j]) / (sb - sa);
    out.push(m);
  }
  return out;
}
// The pose s of the way along a path (0..1), into `out`: a cubic through its keys with those slopes
// (two keys and one-sided slopes: a straight blend), turns renormalised. m: the slopes to use
// (default: the path's own, one-sided at its ends).
export function alongPath(path, s, out, m) {
  const P = path.poses, n = P.length;
  out = out || new Float64Array(SIZE);
  if (n === 1) { out.set(P[0]); return out; }
  m = m || path.m || (path.m = slopes(path, null, null));
  const x = clamp(s, 0, 1) * STEPS;
  let i = 0;
  while (i < n - 2 && x >= path.at[i + 1]) i++;
  const x0 = path.at[i], x1 = path.at[i + 1], h = (x1 - x0) / STEPS;
  const u = clamp((x - x0) / (x1 - x0), 0, 1);
  const p0 = P[i], p1 = P[i + 1], m0 = m[i], m1 = m[i + 1];
  const u2 = u * u, u3 = u2 * u;
  const h00 = 2 * u3 - 3 * u2 + 1, h10 = (u3 - 2 * u2 + u) * h, h01 = -2 * u3 + 3 * u2, h11 = (u3 - u2) * h;
  for (let j = 0; j < SIZE; j++) out[j] = h00 * p0[j] + h10 * m0[j] + h01 * p1[j] + h11 * m1[j];
  for (const [k, , kind] of GROUPS) {
    if (kind !== 'q') continue;
    const o = OFF[k];
    const l = Math.hypot(out[o], out[o + 1], out[o + 2], out[o + 3]) || 1;
    out[o] /= l; out[o + 1] /= l; out[o + 2] /= l; out[o + 3] /= l;
  }
  return out;
}
// Where time t (ms into the rep) is: { step, s (along the step's path), i }.
export function locate(bake, t) {
  let r = ((t % bake.total) + bake.total) % bake.total;
  for (let i = 0; i < bake.steps.length; i++) {
    const st = bake.steps[i];
    if (r < st.ms) { const u = st.ms ? r / st.ms : 1; return { step: st, i, s: st.timed ? u : st.s0 + (st.s1 - st.s0) * ease(u) }; }
    r -= st.ms;
    if (r < st.hold) return { step: st, i, s: st.s1 };
    r -= st.hold;
  }
  const last = bake.steps[bake.steps.length - 1];
  return { step: last, i: bake.steps.length - 1, s: last.s1 };
}

/* ---------------------------------------------------------------- from a pose to the figure's joints */
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const unit = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
// The joints of a pose, by forward kinematics: every point the figure is drawn from as [x, y, z],
// and every segment's turn in the figure's space (qua, qel (the elbow's hinge), qhd, qth, qsn, qft).
// nRight: whether the N limbs are the figure's right side (side views) or its left (front views).
export function joints(pose, nRight) {
  const g = (k) => { const o = OFF[k]; return [pose[o], pose[o + 1], pose[o + 2], pose[o + 3]]; };
  const v = (k) => { const o = OFF[k]; return [pose[o], pose[o + 1], pose[o + 2]]; };
  const hip = v('hip'), qp = g('qp');
  const tw = pose[OFF.tw];
  const qc = qmul(qp, [0, Math.sin(tw / 2), 0, Math.cos(tw / 2)]);
  const J = { hip, qp, qc, qh: qmul(qc, g('qh')), up: qrot(qp, [0, 1, 0]), fwdP: qrot(qp, [0, 0, 1]), fwdC: qrot(qc, [0, 0, 1]) };
  const sgN = nRight ? -1 : 1; // the meshes' +X is the figure's left
  J.latP = qrot(qp, [sgN, 0, 0]); J.latC = qrot(qc, [sgN, 0, 0]);
  J.neck = add(hip, J.up, pose[OFF.tl]);
  J.head = add(hip, qrot(qc, v('head')));
  for (const s of ['N', 'F']) {
    const sg = s === 'N' ? 1 : -1;
    const sh = add(hip, qrot(qc, v('sh' + s)));
    const qua = qmul(qc, g('ua' + s)), qel = qmul(qua, g('fa' + s)), qhd = qmul(qel, g('hd' + s));
    const el = add(sh, qrot(qua, [0, LEN.ua, 0])), wr = add(el, qrot(qel, [0, LEN.fa, 0]));
    const hp = add(hip, J.latP, sg * LEN.hipW);
    const qth = qmul(qp, g('th' + s)), qsn = qmul(qth, g('sn' + s)), qft = qmul(qsn, g('ft' + s));
    const kn = add(hp, qrot(qth, [0, LEN.th, 0])), an = add(kn, qrot(qsn, [0, LEN.sn, 0]));
    Object.assign(J, { ['sh' + s]: sh, ['el' + s]: el, ['wr' + s]: wr, ['hp' + s]: hp, ['kn' + s]: kn, ['an' + s]: an, ['qua' + s]: qua, ['qel' + s]: qel, ['qhd' + s]: qhd, ['qth' + s]: qth, ['qsn' + s]: qsn, ['qft' + s]: qft, ['curl' + s]: pose[OFF['curl' + s]] });
  }
  return J;
}
// Hold a limb's end on a point. The whole limb swings about its root until its end is on the line to
// `target`; then it bends or straightens to the right length, its elbow or knee staying on the side
// it was. A nearly straight limb is left nearly as straight as it came (a millimetre of length there
// is centimetres of elbow), so a stretched arm or a standing leg never wobbles. Its two segments are
// turned by the least that takes them there.
function pin(J, s, arm, target) {
  const R = J[(arm ? 'sh' : 'hp') + s], M0 = J[(arm ? 'el' : 'kn') + s], E0 = J[(arm ? 'wr' : 'an') + s];
  const a = arm ? LEN.ua : LEN.th, b = arm ? LEN.fa : LEN.sn;
  const v0 = sub(E0, R), vT = sub(target, R);
  const d0 = Math.hypot(v0[0], v0[1], v0[2]), dT = Math.hypot(vT[0], vT[1], vT[2]);
  if (d0 < 1e-6 || dT < 1e-6) return;
  const dn = [vT[0] / dT, vT[1] / dT, vT[2] / dT];
  const M1 = add(R, qrot(qarc([v0[0] / d0, v0[1] / d0, v0[2] / d0], dn), sub(M0, R)));
  // How far the middle joint stands off the limb's line: the straighter, the less the length is forced.
  const mr = sub(M1, R), k = mr[0] * dn[0] + mr[1] * dn[1] + mr[2] * dn[2];
  let pv = [mr[0] - dn[0] * k, mr[1] - dn[1] * k, mr[2] - dn[2] * k];
  const h0 = Math.hypot(pv[0], pv[1], pv[2]);
  const w = (h0 * h0) / (h0 * h0 + 4);
  const dist = clamp(d0 + (dT - d0) * w, Math.abs(a - b) + 1e-3, a + b - 1e-4);
  let M = M1;
  if (h0 > 1e-4) {
    pv = [pv[0] / h0, pv[1] / h0, pv[2] / h0];
    const x = (a * a - b * b + dist * dist) / (2 * dist), h = Math.sqrt(Math.max(0, a * a - x * x));
    M = [R[0] + dn[0] * x + pv[0] * h, R[1] + dn[1] * x + pv[1] * h, R[2] + dn[2] * x + pv[2] * h];
  }
  const E = h0 > 1e-4 ? add(R, dn, dist) : add(M, unit(sub(add(R, dn, d0), M)), b);
  const k1 = arm ? 'qua' + s : 'qth' + s, k2 = arm ? 'qel' + s : 'qsn' + s;
  J[k1] = qnorm(qmul(qarc(unit(sub(M0, R)), unit(sub(M, R))), J[k1]));
  J[k2] = qnorm(qmul(qarc(unit(sub(E0, M0)), unit(sub(E, M))), J[k2]));
  J[(arm ? 'el' : 'kn') + s] = M;
  J[(arm ? 'wr' : 'an') + s] = E;
}
// The lowest points of the shoe's sole in the foot's own axes (figure3d FOOT_PROBES): toe tip, toe,
// ball, heel, back of the heel.
const SOLE = [[0, 18.4, -6.2], [0, 16.5, -7.6], [0, 12, -8], [0, -4.5, -8], [0, -7.2, -5]];
// Joints with whatever is planted held on its point: { limb: { at, local, q } }. The planted point
// is fixed in the hand's or foot's own axes, so the wrist or ankle goes where that puts it. feet:
// where each ankle stays when the body sways. Then each forearm is turned about itself with its
// palm (as if the wrist were straight), which is how the app's figure wears its forearms: qfa.
export function pinned(J, plant, feet) {
  plant = plant || {};
  for (const l of LIMBS) {
    const s = l.slice(-1), arm = l[0] === 'h';
    const pl = plant[l];
    if (pl) {
      const k = (arm ? 'qhd' : 'qft') + s;
      if (pl.q) J[k] = pl.q;
      const off = qrot(J[k], pl.local);
      pin(J, s, arm, [pl.at[0] - off[0], pl.at[1] - off[1], pl.at[2] - off[2]]);
    } else if (feet && !arm) pin(J, s, false, feet[s]);
    else if (!arm) {
      // A free foot never sinks into the floor: its ankle is lifted by what its sole is under.
      const q = J['qft' + s], an = J['an' + s];
      let low = 0;
      for (const p of SOLE) { const y = an[1] + qrot(q, p)[1]; if (y < low) low = y; }
      if (low < -0.25) pin(J, s, false, [an[0], an[1] - low - 0.1, an[2]]);
    }
  }
  for (const s of ['N', 'F']) {
    const faY = qrot(J['qel' + s], [0, 1, 0]), hd = J['qhd' + s];
    J['qfa' + s] = qframe(faY, qrot(qarc(qrot(hd, [0, 1, 0]), faY), qrot(hd, [0, 0, 1])));
  }
  J.planted = plant;
  return J;
}
// The solved joints at time t (ms into the rep). opts.shift [x, y, z]: the whole body moved by that
// much (an idle sway) with its feet, and whatever is planted, staying where they are. opts.shUp: the
// shoulders raised that far along the trunk (a breath), the arms with them.
export function poseAt(bake, t, nRight, opts) {
  const at = locate(bake, t);
  const pose = alongPath(at.step.path, at.s, bake.$pose || (bake.$pose = new Float64Array(SIZE)), at.step.m);
  const shift = opts && opts.shift, shUp = (opts && opts.shUp) || 0;
  let feet = null;
  if (shift) {
    const J0 = joints(pose, nRight);
    feet = { N: J0.anN, F: J0.anF };
    pose[OFF.hip] += shift[0]; pose[OFF.hip + 1] += shift[1]; pose[OFF.hip + 2] += shift[2];
  }
  const J = joints(pose, nRight);
  J.at = at;
  if (shUp) for (const s of ['N', 'F']) for (const k of ['sh', 'el', 'wr']) J[k + s] = add(J[k + s], J.up, shUp);
  return pinned(J, at.step.path.plant, feet);
}
