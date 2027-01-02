// What the renders are made from: every distinct picture of a bake entry's rep, as the joints the app
// itself plays (src/engine/motion.js through figure3d.js), and the order they're shown in.
//
//   node tools/blender/frames.mjs <entry,entry…|all> [--out=build/figure/in] [--fps=30]
//
// Writes <out>/<entry>.json:
//   loop     one rep at `fps`, as indexes into `unique` (the way down and the way up often share
//            their pictures; a hold is one picture shown many times), with the glow's strength
//   steps    how many pictures each step of the rep moves for, and holds for
//   unique   { t, pose: {name: weight}, j } the joints at each distinct picture
//   kit, props, solids, muscles, camera, and the family's spine source (tools/blender/spine/)
import { mkdirSync, writeFileSync, readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { root, engine, entries, families } from './lib.mjs';

const SAME = 0.05; // cm: two pictures whose every joint is this close are one picture
const PTS = ['head', 'neck', 'hip', 'shN', 'shF', 'elN', 'elF', 'wrN', 'wrF', 'hdN', 'hdF', 'knN', 'knF', 'anN', 'anF'];
const ease = (t) => 0.5 - 0.5 * Math.cos(Math.PI * t);
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const r4 = (v) => (Array.isArray(v) ? v.map(r4) : typeof v === 'number' ? Math.round(v * 1e4) / 1e4 : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, r4(x)])) : v);
export const fileName = (n) => n.replace(/[^\w@.-]/g, '_');

// The families' spine sources: how the back really moves (the bakes' trunk is one rigid piece). One
// under an entry's own name ("kbBridge@db") is for that entry alone, in place of its family's.
export function spines() {
  const dir = join(root, 'tools/blender/spine'), out = {};
  if (!existsSync(dir)) return out;
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.json')).sort()) for (const [k, v] of Object.entries(JSON.parse(readFileSync(join(dir, f), 'utf8')))) if (k[0] !== '$') out[k] = v;
  return out;
}

// How strongly the working muscles glow at a moment of a step (figure3d.js glowFor, without its
// clock: a hold glows steadily, so a loop closes on itself).
function glowAt(ph, held, u) {
  if (ph === 'iso') return 0.66;
  if (held) return ph === 'con' ? 0.97 : ph === 'ecc' ? 0.38 : 0.55;
  if (ph === 'con') return 0.5 + 0.5 * smooth(0, 0.6, u);
  if (ph === 'ecc') return 0.72 - 0.34 * smooth(0, 0.8, u);
  return 0.55;
}

export function framesOf(GH, e, fams, sp, fps = 30) {
  const m = e.move, tl = GH.pose.timeline(m), n = tl.steps.length;
  const bake = GH.motion.trackFor(m), loop = [], unique = [], steps = [];
  const at = (t, pose) => {
    const j = GH.figure3d._joints(m, t, null);
    const same = (u) => PTS.every((k) => Math.hypot(u.j[k][0] - j[k][0], u.j[k][1] - j[k][1], u.j[k][2] - j[k][2]) < SAME)
      && Object.keys(j.q).every((k) => Math.abs(j.q[k].reduce((a, v, i) => a + v * u.j.q[k][i], 0)) > 0.99999);
    const i = unique.findIndex(same);
    if (i >= 0) return i;
    unique.push({ t: Math.round(t * 10) / 10, pose, held: bake ? Object.keys(GH.motion.locate(bake, t).step.path.plant || {}) : [], j });
    return unique.length - 1;
  };
  let t0 = 0;
  for (let i = 0; i < n; i++) {
    const s = tl.steps[i], from = m.rep[(i - 1 + n) % n].to, to = m.rep[i].to, ph = m.rep[i].ph || 'move';
    // Whole pictures per step, so the loop closes exactly and the same way back reuses them.
    const nf = Math.max(1, Math.round((s.ms * fps) / 1000)), nh = Math.round((s.hold * fps) / 1000);
    steps.push([nf, nh]);
    for (let k = 0; k < nf; k++) {
      const u = k / nf, w = ease(u);
      loop.push({ f: at(t0 + u * s.ms, from === to ? { [to]: 1 } : { [from]: 1 - w, [to]: w }), step: i, g: glowAt(ph, false, u) });
    }
    for (let k = 0; k < nh; k++) loop.push({ f: at(t0 + s.ms - (s.hold ? 0 : 1e-3) + (k > 0 ? 0 : 0), { [to]: 1 }), step: i, g: glowAt(ph, true, 1) });
    t0 += s.ms + s.hold;
  }
  const fam = fams[e.form] || {}, side = (m.leadLimbs && m.leadLimbs[0] ? m.leadLimbs[0].slice(-1) : 'N');
  return r4({
    name: e.name, form: e.form, hash: e.hash, ids: e.ids, title: m.name, fps, view: m.view || 'side', nRight: unique[0].j.nRight,
    uni: !!m.uni, work: side, muscles: m.muscles || [], bilateral: m.bilateralMuscles || [],
    equip: m.equip || [], props: m.props || [], solids: GH.figure3d._solids(m), cam: fam.cam || null, spine: sp[e.name] || sp[e.form] || null,
    steps, loop, unique,
  });
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2), opt = (k, d) => { const a = args.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
  const want = (args.find((a) => !a.startsWith('--')) || 'all').split(',');
  const out = opt('out', join(root, 'build/figure/in'));
  const GH = await engine(), fams = families(), sp = spines();
  mkdirSync(out, { recursive: true });
  let nl = 0, nu = 0, k = 0;
  for (const e of entries(GH)) {
    if (want[0] !== 'all' && !want.includes(e.name)) continue;
    const d = framesOf(GH, e, fams, sp, Number(opt('fps', 30)));
    writeFileSync(join(out, fileName(e.name) + '.json'), JSON.stringify(d));
    nl += d.loop.length; nu += d.unique.length; k++;
    if (want[0] !== 'all') console.log(`${e.name}: ${d.loop.length} pictures in the loop, ${d.unique.length} distinct`);
  }
  console.log(`frames: ${k} entries, ${nl} in their loops, ${nu} distinct to render → ${out}`);
}
