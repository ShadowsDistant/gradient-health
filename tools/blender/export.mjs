// Step 1 of the bake: what the app shows now. For every bake entry (tools/blender/lib.mjs entries)
// it writes build/blender/in/<name>.json: the move's key poses and the way between them, lifted to
// 3D by the app's own code (src/engine/figure3d.js, with no bake in play), with what Blender needs
// to solve the motion properly: the rep, the kit, the solid props, and which hands and feet the 2D
// pose holds on a target.
//
// Usage: node tools/blender/export.mjs [name,name…]   (a filter on entry names; default: all)
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { root, engine, entries, families } from './lib.mjs';
import { symmetric } from './form.mjs';

const filter = (process.argv.slice(2).find((a) => !a.startsWith('--')) || '').split(',').filter(Boolean);
export const SAMPLES = 16; // intervals per path

const GH = await engine();
GH.figure3d._bakes(false);
const P = GH.pose, MO = GH.motion;
const { OFF, SIZE, qinv, qmul, qrot } = MO;
const TILDE = /^([^~]+)~([^~]+)~([\d.]+)$/;

// The 72 numbers of motion.js from the figure's joints (GH.figure3d._joints).
export function stateOf(j) {
  const s = new Array(SIZE).fill(0);
  const put = (k, v) => { for (let i = 0; i < v.length; i++) s[OFF[k] + i] = v[i]; };
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const qp = j.q.pelvis, qc = j.q.chest;
  put('hip', j.hip); put('qp', qp);
  const rel = qmul(qinv(qp), qc);
  put('tw', [2 * Math.atan2(rel[1], rel[3])]);
  put('tl', [Math.hypot(...sub(j.neck, j.hip))]);
  put('head', qrot(qinv(qc), sub(j.head, j.hip)));
  put('qh', j.q.head);
  for (const sd of ['N', 'F']) {
    put('sh' + sd, qrot(qinv(qc), sub(j['sh' + sd], j.hip)));
    put('ua' + sd, j.q['ua' + sd]); put('fa' + sd, j.q['fa' + sd]); put('hd' + sd, j.q['hd' + sd]);
    put('th' + sd, j.q['th' + sd]); put('sn' + sd, j.q['sh' + sd]); put('ft' + sd, j.q['ft' + sd]);
    put('curl' + sd, [j.curl[sd]]);
  }
  return s.map((v) => Math.round(v * 1e5) / 1e5);
}

const ease = (t) => 0.5 - 0.5 * Math.cos(Math.PI * t);
const unease = (s) => Math.acos(1 - 2 * Math.min(1, Math.max(0, s))) / Math.PI;

// The paths an entry needs: one per pair of poses any of its moves' reps travels between ('a>b',
// sampled evenly along the way), or one per step ('#i', sampled evenly in time) when the rep flows
// through its keyframes. Each with a move and a step that travels it, to lift it from.
function pathsOf(e) {
  const out = [], byKey = new Map();
  const src = MO.sourceOf(e.move);
  if (src.flow) {
    e.move.rep.forEach((s, i) => out.push({ key: '#' + i, timed: true, from: e.move.rep[(i - 1 + e.move.rep.length) % e.move.rep.length].to, to: s.to, step: i, rev: false }));
    return out;
  }
  const want = (a, b, rep, step, rev) => {
    if (byKey.has(a + '>' + b) || byKey.has(b + '>' + a)) return;
    const p = { key: a + '>' + b, timed: false, from: a, to: b, rep, step, rev };
    byKey.set(p.key, p); out.push(p);
  };
  for (const rep of e.reps) {
    rep.forEach((s, i) => {
      const from = rep[(i - 1 + rep.length) % rep.length].to, to = s.to;
      if (from === to) return;
      const A = TILDE.exec(from), B = TILDE.exec(to);
      // A pose partway between two others is a point on their path.
      const onPath = (m, other) => m && (other === m[1] || other === m[2] || (TILDE.test(other) && TILDE.exec(other)[1] === m[1] && TILDE.exec(other)[2] === m[2]));
      if (B && onPath(B, from)) return;
      if (A && onPath(A, to)) return;
      want(from, to, rep, i, false);
    });
  }
  // The pairs partway poses lie on, when no rep travels them whole.
  for (const rep of e.reps) for (const s of rep) { const m = TILDE.exec(s.to); if (m && !byKey.has(m[1] + '>' + m[2]) && !byKey.has(m[2] + '>' + m[1])) want(m[1], m[2], null, -1, false); }
  return out;
}

// The figure's joints s of the way from pose a to pose b of a move (T = null: each correction taken
// straight away, as a still). Lifted at a moment of a rep that travels it, where there is one.
function liftAlong(e, p, s) {
  const move = e.move;
  if (p.timed) {
    const tl = P.timeline(move);
    let t0 = 0;
    for (let i = 0; i < p.step; i++) t0 += tl.steps[i].ms + tl.steps[i].hold;
    return GH.figure3d._joints(move, t0 + s * tl.steps[p.step].ms - (s >= 1 ? 1e-6 : 0), null);
  }
  // A move with exactly this step: the entry's own, or a stand-in with the rep that has it.
  let m = move, rep = p.rep || [{ to: p.to, ms: 1000, hold: 0, ph: 'con' }, { to: p.from, ms: 1000, hold: 0, ph: 'ecc' }], step = p.rep ? p.step : 0;
  if (rep !== move.rep) {
    const k = '$rep' + JSON.stringify(rep);
    m = e[k] || (e[k] = Object.assign({}, move, { rep, $flat: undefined, $tl: undefined }));
  }
  const tl = P.timeline(m);
  let t0 = 0;
  for (let i = 0; i < step; i++) t0 += tl.steps[i].ms + tl.steps[i].hold;
  const u = unease(s);
  return GH.figure3d._joints(m, t0 + Math.min(u, 1 - 1e-9) * tl.steps[step].ms, null);
}

// Which hands and feet the 2D pose holds on a target at both ends of a path, and whether it's the
// same one ('fixed'), another ('moving') or a point of the body ('body').
// With 'fixed', the target too (key + '@'): two paths holding the same target hold one point.
function holds2d(move, from, to) {
  const a = P.poseByName(move, from), b = P.poseByName(move, to);
  const out = {};
  for (const k of ['hdN', 'hdF', 'anN', 'anF']) {
    const named = (f) => f.$ && f.$.ikTo && f.$.ikTo[k];
    const has = (f) => (`ik.${k}.x`) in f;
    if (named(a) && named(b)) out[k] = 'body';
    else if (has(a) && has(b)) {
      out[k] = Math.hypot(a[`ik.${k}.x`] - b[`ik.${k}.x`], a[`ik.${k}.y`] - b[`ik.${k}.y`], (a[`ik.${k}.z`] || 0) - (b[`ik.${k}.z`] || 0)) < 0.01 ? 'fixed' : 'moving';
      if (out[k] === 'fixed') out[k + '@'] = [a[`ik.${k}.x`], a[`ik.${k}.y`], a[`ik.${k}.z`] || 0].map((v) => Math.round(v * 100) / 100);
    }
  }
  return out;
}

const dir = join(root, 'build/blender/in');
mkdirSync(dir, { recursive: true });
const fams = families();
const all = entries(GH);
const list = all.filter((e) => !filter.length || filter.some((f) => e.name === f || e.form === f));
if (!filter.length) { rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true }); }
const index = [];
for (const e of list) {
  const m = e.move;
  const tl = P.timeline(m);
  const paths = pathsOf(e).map((p) => {
    const samples = [];
    for (let i = 0; i <= SAMPLES; i++) {
      const j = liftAlong(e, p, i / SAMPLES);
      samples.push({ pose: stateOf(j), sole: j.sole, grip: { N: j.hdN, F: j.hdF }, eq: j.eq, kb: j.kb || null });
    }
    return { key: p.key, timed: p.timed, from: p.from, to: p.to, step: p.timed ? p.step : null, ms: p.timed ? tl.steps[p.step].ms : null, holds: holds2d(m, p.from, p.to), samples };
  });
  const j0 = GH.figure3d._joints(m, 0, null);
  const props = m.props || [];
  const data = {
    name: e.name, hash: e.hash, form: e.form, kit: e.kit, ids: e.ids, view: m.view || 'side', nRight: j0.nRight,
    uni: !!m.uni, lead: m.leadLimbs || null, muscles: m.muscles || [], key: m.key || tl.steps[0].to, flow: !!MO.sourceOf(m).flow, flowAll: !!m.flow,
    rep: m.rep.map((s) => ({ to: s.to, ms: s.ms, hold: s.hold || 0, through: !!s.through, ph: s.ph || 'move' })),
    pin: m.pin || null, equip: m.equip || [], props,
    // Its picture is the same on both sides; it throws its weight about (jumps, swings, impacts).
    sym: symmetric(m), dynamic: !!(m.ballistic || m.impact),
    // Solid props as boxes { m: 4×4 column-major, size }, walls and bars, in the figure's space.
    solids: GH.figure3d._solids(m),
    walls: props.filter((p) => p.type === 'wall' || p.type === 'door').map((p) => ({ x: p.x, side: p.type === 'door' ? 1 : p.side || 1 })),
    bars: props.filter((p) => p.type === 'bar' || p.type === 'dip').map((p) => (p.type === 'bar' ? { x: (p.x1 + p.x2) / 2, y: -p.y, dip: false } : { x: p.x, y: p.h || 100, dip: true })),
    family: fams[e.form] || null,
    paths,
  };
  writeFileSync(join(dir, e.name.replace(/[^\w@.-]/g, '_') + '.json'), JSON.stringify(data));
  index.push({ name: e.name, file: e.name.replace(/[^\w@.-]/g, '_') + '.json', hash: e.hash, form: e.form, kit: e.kit, ids: e.ids, paths: paths.map((p) => p.key) });
}
writeFileSync(join(dir, filter.length ? 'index.part.json' : 'index.json'), JSON.stringify(index, null, 1));
console.log(`export: ${index.length} entries (${all.length} in all, ${new Set(all.map((e) => e.form)).size} families), ${index.reduce((a, e) => a + e.paths.length, 0)} paths → build/blender/in/`);
