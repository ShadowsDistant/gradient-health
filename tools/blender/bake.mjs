// Rebake the figure's motion: one command (npm run bake).
//
//   1. export.mjs   every move as the app lifts it now          → build/blender/in/
//   2. bake.py      Blender solves each one (rig.py, solve.py…) → build/blender/out/
//   3. pack.mjs     the app's data                              → src/engine/motion-data.js,
//                                                                 tools/blender/baked.json
//
// Blender runs headless, either as the `bpy` Python module (pip install bpy; BLENDER_PYTHON names
// the Python that has it, default python3) or as a full Blender (BLENDER names its executable).
// See tools/blender/README.md.
//
// Usage: node tools/blender/bake.mjs [name,name…] [--jobs=3] [--blend=<dir>]
//   names   only these entries or families (the rest keep the bake they have)
//   --blend also save each entry's .blend there, to open and look at in Blender
import { spawn, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { root } from './lib.mjs';

const args = process.argv.slice(2);
const only = args.find((a) => !a.startsWith('--')) || '';
const opt = (name, def) => { const a = args.find((x) => x.startsWith(`--${name}=`)); return a ? a.split('=')[1] : def; };
const jobs = Math.max(1, Number(opt('jobs', '3')));
const blend = opt('blend', '');
const here = join(root, 'tools/blender');
const node = (script, ...a) => {
  const r = spawnSync(process.execPath, [join(here, script), ...a], { stdio: 'inherit', cwd: root });
  if (r.status !== 0) process.exit(r.status || 1);
};

// How to run a Python script inside Blender.
const blender = process.env.BLENDER;
const py = process.env.BLENDER_PYTHON || 'python3';
const blenderCmd = (a) => (blender ? [blender, ['-b', '--factory-startup', '--python', join(here, 'bake.py'), '--', ...a]] : [py, [join(here, 'bake.py'), ...a]]);
if (!blender) {
  const probe = spawnSync(py, ['-c', 'import bpy; print(bpy.app.version_string)'], { encoding: 'utf8' });
  if (probe.status !== 0) {
    console.error(`bake: Blender isn't set up here: "${py} -c 'import bpy'" failed.\n      Install it (pip install bpy, Python 3.11) or point BLENDER at a Blender executable, or BLENDER_PYTHON at a Python that has bpy.\n      See tools/blender/README.md.`);
    process.exit(1);
  }
  console.log(`bake: Blender ${probe.stdout.trim()} (bpy in ${py})`);
}

const t0 = Date.now();
node('export.mjs', ...(only ? [only] : []));
if (only) {
  // A partial export leaves the other entries' inputs as they were.
  const ix = join(root, 'build/blender/in/index.json'), part = join(root, 'build/blender/in/index.part.json');
  const all = new Map((existsSync(ix) ? JSON.parse(readFileSync(ix, 'utf8')) : []).map((e) => [e.name, e]));
  for (const e of JSON.parse(readFileSync(part, 'utf8'))) all.set(e.name, e);
  writeFileSync(ix, JSON.stringify([...all.values()], null, 1));
}
const runs = [];
for (let i = 0; i < jobs; i++) {
  const a = [`--shard=${i}/${jobs}`];
  if (only) a.push(`--only=${only}`);
  if (blend) a.push(`--blend=${blend}`);
  const [cmd, argv] = blenderCmd(a);
  runs.push(new Promise((done) => {
    const p = spawn(cmd, argv, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { out += d; });
    p.on('close', (code) => done({ code, out }));
  }));
}
let failed = false;
for (const r of await Promise.all(runs)) {
  const lines = r.out.split('\n').filter((l) => /^bake:|Error|Traceback|^\s+File /.test(l));
  if (lines.length) console.log(lines.join('\n'));
  if (r.code !== 0) failed = true;
}
if (failed) { console.error('bake: Blender failed on some entries (above); nothing was packed.'); process.exit(1); }
node('pack.mjs', ...(only ? [`--only=${only}`] : []));
console.log(`bake: done in ${((Date.now() - t0) / 1000).toFixed(0)} s. Now: npm run build && node test/form.mjs`);
