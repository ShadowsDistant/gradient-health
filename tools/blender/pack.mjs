// Step 3 of the bake: the app's data. Reads what Blender solved (build/blender/out/<name>.json: 17
// poses per path, and which of them are keyframes) and writes src/engine/motion-data.js: per path
// the keyframes as the app plays them (each joint's turn against its parent, quantised), plus any
// more of the 17 it takes for the app's playback to stay within a few millimetres of all of them.
// And tools/blender/baked.json: what each bake was made from (test/form.mjs fails when a move or
// its family's source has changed since).
//
// Usage: node tools/blender/pack.mjs [--only=name,name]   (only: repack these, keep the others)
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { root, engine, entries, families, inputsHash } from './lib.mjs';

const args = process.argv.slice(2);
const only = ((args.find((a) => a.startsWith('--only=')) || '').split('=')[1] || '').split(',').filter(Boolean);
const GH = await engine();
const MO = GH.motion;
const { OFF, SIZE, qmul, qinv, qrot, qarc } = MO;
const S = MO.STEPS;
const POS_TOL = 0.5; // cm any joint may be off the solved pose between keys
const ROT_TOL = 3; // degrees any segment's turn may be off

const JOINTS = ['hip', 'neck', 'head', 'shN', 'shF', 'elN', 'elF', 'wrN', 'wrF', 'hpN', 'hpF', 'knN', 'knF', 'anN', 'anF'];
const TURNS = ['qp', 'qc', 'qh', 'quaN', 'quaF', 'qfaN', 'qfaF', 'qhdN', 'qhdF', 'qthN', 'qthF', 'qsnN', 'qsnF', 'qftN', 'qftF'];
const angle = (a, b) => (2 * Math.acos(Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]))) * 180) / Math.PI;

// A solved pose (every segment's turn in the figure's space, as Blender wrote it) as the app keys
// it: each joint's turn against its parent, the forearm as the elbow's hinge alone.
function toLocal(w) {
  const g = (k) => [w[OFF[k]], w[OFF[k] + 1], w[OFF[k] + 2], w[OFF[k] + 3]];
  const out = Float64Array.from(w);
  const put = (k, q) => { for (let i = 0; i < 4; i++) out[OFF[k] + i] = q[i]; };
  const qp = g('qp'), tw = w[OFF.tw];
  const qc = qmul(qp, [0, Math.sin(tw / 2), 0, Math.cos(tw / 2)]);
  put('qh', qmul(qinv(qc), g('qh')));
  for (const s of ['N', 'F']) {
    const ua = g('ua' + s), fa = g('fa' + s), hd = g('hd' + s), th = g('th' + s), sn = g('sn' + s), ft = g('ft' + s);
    const el = qmul(qarc(qrot(ua, [0, 1, 0]), qrot(fa, [0, 1, 0])), ua);
    put('ua' + s, qmul(qinv(qc), ua)); put('fa' + s, qmul(qinv(ua), el)); put('hd' + s, qmul(qinv(el), hd));
    put('th' + s, qmul(qinv(qp), th)); put('sn' + s, qmul(qinv(th), sn)); put('ft' + s, qmul(qinv(sn), ft));
  }
  return out;
}

const fams = families();
const all = entries(GH);
const dataFile = join(root, 'src/engine/motion-data.js');
const bakedFile = join(root, 'tools/blender/baked.json');
const keep = only.length && existsSync(bakedFile) ? JSON.parse(readFileSync(bakedFile, 'utf8')) : {};
const old = only.length ? GH.motion.entries() : {};
const out = {}, baked = {};
let poses = 0, pathsN = 0, added = 0, worstPos = 0, worstRot = 0;
const missing = [];
for (const e of all) {
  const file = join(root, 'build/blender/out', e.name.replace(/[^\w@.-]/g, '_') + '.json');
  if (only.length && !only.includes(e.name) && !only.includes(e.form)) {
    if (old[e.hash] && keep[e.name]) { out[e.hash] = old[e.hash]; baked[e.name] = keep[e.name]; }
    continue;
  }
  if (!existsSync(file)) { missing.push(e.name); continue; }
  const b = JSON.parse(readFileSync(file, 'utf8'));
  if (b.hash !== e.hash) { missing.push(e.name + ' (its move changed since it was solved)'); continue; }
  const full = b.paths.map((p) => p.poses.map((a) => toLocal(a)));
  const plants = b.paths.map((p) => Object.fromEntries(Object.entries(p.plant || {}).map(([l, pl]) => [l, { at: pl.at, local: pl.local, q: pl.q || null }])));
  const ats = b.paths.map((p) => [...new Set([0, S].concat(p.keys))].sort((x, y) => x - y));
  const build = () => {
    const paths = {};
    b.paths.forEach((p, pi) => { paths[p.key] = { at: ats[pi], poses: ats[pi].map((i) => full[pi][i]), plant: plants[pi] }; });
    return paths;
  };
  // The app's playback of the keys against every solved pose; where it's off, that pose is keyed too.
  let err = null;
  for (let it = 0; it <= S; it++) {
    // (Checked on the data as it will be stored and read back.)
    const track = MO.decode(MO.encode({ paths: build() }));
    const plan = MO.plan(track, e.move);
    if (!plan) throw new Error(`pack: ${e.name}: its paths don't cover its rep`);
    err = { pos: 0, rot: 0 };
    let more = 0;
    b.paths.forEach((p, pi) => {
      const st = plan.steps.find((x) => x.path === track.paths[p.key]);
      const path = track.paths[p.key];
      let worst = -1, worstBy = 0;
      for (let i = 0; i <= S; i++) {
        const a = MO.pinned(MO.joints(MO.alongPath(path, i / S, null, st && st.timed ? st.m : null), b.nRight), path.plant);
        const r = MO.pinned(MO.joints(full[pi][i], b.nRight), path.plant);
        let pos = 0, rot = 0;
        for (const k of JOINTS) pos = Math.max(pos, Math.hypot(a[k][0] - r[k][0], a[k][1] - r[k][1], a[k][2] - r[k][2]));
        for (const k of TURNS) rot = Math.max(rot, angle(a[k], r[k]));
        err.pos = Math.max(err.pos, pos); err.rot = Math.max(err.rot, rot);
        const by = Math.max(pos / POS_TOL, rot / ROT_TOL);
        if (by > 1 && by > worstBy && !ats[pi].includes(i)) { worst = i; worstBy = by; }
      }
      if (worst >= 0) { ats[pi] = ats[pi].concat(worst).sort((x, y) => x - y); more++; added++; }
    });
    if (!more) break;
  }
  worstPos = Math.max(worstPos, err.pos); worstRot = Math.max(worstRot, err.rot);
  const track = { cam: b.cam || null, paths: build() };
  out[e.hash] = MO.encode(track);
  for (const p of Object.values(track.paths)) { poses += p.at.length; pathsN++; }
  baked[e.name] = { hash: e.hash, inputs: inputsHash(GH, e, fams[e.form]), form: e.form, moves: e.ids, keys: b.paths.map((p, pi) => `${p.key}:${ats[pi].length}`).join(' '), off: [Math.round(err.pos * 100) / 100, Math.round(err.rot * 10) / 10], bytes: out[e.hash].d.length };
}
if (missing.length) { console.error('pack: no solved motion for ' + missing.join(', ') + '\n      (run the whole bake: npm run bake)'); process.exit(1); }
const sorted = Object.fromEntries(Object.keys(out).sort().map((k) => [k, out[k]]));
const js = `/* Generated by tools/blender/pack.mjs (npm run bake). Don't edit by hand: change the family's source
 * under tools/blender/families/ and bake again. e: the bakes, by the hash of what each is drawn from. */
export default ${JSON.stringify({ v: 1, e: sorted })};
`;
writeFileSync(dataFile, js);
writeFileSync(bakedFile, JSON.stringify(Object.fromEntries(Object.keys(baked).sort().map((k) => [k, baked[k]])), null, 1) + '\n');
console.log(`pack: ${Object.keys(sorted).length} bakes, ${pathsN} paths, ${poses} keyed poses (${added} more than Blender's keys, to stay within ${POS_TOL} cm and ${ROT_TOL}°; furthest off ${worstPos.toFixed(2)} cm, ${worstRot.toFixed(1)}°), ${js.length} bytes → src/engine/motion-data.js`);
