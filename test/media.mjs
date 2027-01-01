// The rendered exercise clips (media/figure, made by scripts/figure-media.mjs) and how the app plays
// them: every move has one, its files are there and decode, and at every moment of every move's own rep
// the picture that shows is the pose the live figure would be in.
//
//   node test/media.mjs [--strict] [folder]
//
// Until the full set is in, moves without a clip are only counted, and with no media/figure at all the
// small copies in test/figure stand in for it. --strict: the whole set, in media/figure, or it fails.
// (The one in package.json gets it once the set is in.) Decoding needs ffmpeg; without it that part says so, and fails if strict.
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';
import { check, section, done } from './lib.mjs';
import { root, engine, entries, families, withKit } from '../tools/blender/lib.mjs';
import { framesOf, fileName, spines } from '../tools/blender/frames.mjs';
import { BASE } from '../tools/blender/compose.mjs';
import { repOf, orderOf, pack, FPS, ROOM } from '../scripts/figure-media.mjs';
import { planOf, keyTime } from '../src/engine/figplan.js';
import { demux } from '../src/engine/mp4.js';

const strict = process.argv.includes('--strict');
const named = process.argv.slice(2).find((a) => !a.startsWith('--')), own = join(root, 'media/figure');
const dir = named ? resolve(named) : strict || existsSync(join(own, 'manifest.json')) ? own : join(root, 'test/figure');
const GH = await engine(), all = entries(GH), fams = families(), sp = spines();

// Checks over many things at once: one line each, listing what failed.
let bad = [];
const ok = (c, m) => { if (!c) bad.push(m); return c; };
const sum = (name) => { check(name, !bad.length, bad.slice(0, 8).join('\n      ')); bad = []; };

section('Every move on its clip');
// As if each had been rendered: what its clip would hold, from the move library.
const reps = new Map(all.map((e) => [e.hash, repOf(GH, e, fams, sp)]));
const clipFor = (e) => { const r = reps.get(e.hash); return { steps: r.steps, f: r.f, pi: r.peak }; };
const JOINTS = ['head', 'hip', 'wrN', 'wrF', 'knN', 'knF', 'anN', 'anF'];
const far = (a, b) => Math.max(...JOINTS.map((k) => Math.hypot(...a[k].map((v, i) => v - b[k][i]))));
let moves = 0, worst = 0;
for (const id of Object.keys(GH.moves.MOVES)) {
  const m0 = GH.moves.MOVES[id];
  for (const kit of [null, ...new Set([...Object.keys(m0.equipBy || {}), ...Object.keys(m0.propsBy || {})])]) {
    const m = kit ? withKit(m0, kit) : m0, e = all.find((x) => x.hash === GH.motion.hashOf(m)), name = `${id}${kit ? `@${kit}` : ''}`;
    if (!ok(e, `${name}: nothing is rendered for it`)) continue;
    moves++;
    const c = clipFor(e), p = planOf(m, c), tl = GH.pose.timeline(m), U = reps.get(e.hash).unique;
    if (!ok(p, `${name}: ${e.name}'s clip has no way through its rep`)) continue;
    // Within what the rep itself moves in one picture's time, and a little.
    for (let t = 0; t < tl.total; t += 50) {
      const now = GH.figure3d._joints(m, t, null), i = p.at(t), d = far(U[c.f[i]].j, now);
      const near = Math.max(...[-1, 1].map((k) => far(U[c.f[(i + k + c.f.length) % c.f.length]].j, U[c.f[i]].j)), far(GH.figure3d._joints(m, t + 1000 / FPS, null), now));
      if (d - near > worst) worst = d - near;
      if (!ok(d <= near * 1.2 + 1, `${name} (${e.name}): ${d.toFixed(1)} cm off at ${t} of ${tl.total} ms`)) break;
    }
  }
}
sum(`at every moment of its own tempo, each shows the pose the live figure would be in (${moves} moves and kit swaps)`);
for (const e of all) { const r = reps.get(e.hash), p = planOf(e.move, clipFor(e)); ok(p && r.f[p.at(keyTime(e.move, GH.pose.timeline(e.move)))] === r.f[r.peak], `${e.name}: its second still isn't its key pose`); ok(new Set(orderOf(r)).size === r.unique.length && orderOf(r)[0] === r.f[0], `${e.name}: its clip's order misses a picture`); }
sum('its second still is the pose it\'s known by, and its clip starts on the first');

section(`The files (${dir.startsWith(root) ? dir.slice(root.length + 1) : dir})`);
if (!check('the list of clips is there', existsSync(join(dir, 'manifest.json')))) done();
const man = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')), clips = Object.entries(man.clips), by = new Map(all.map((e) => [e.hash, e]));
const names = clips.flatMap(([, c]) => [c.c, c.r, c.p]);
for (const [h, c] of clips) {
  const e = by.get(h);
  if (!ok(e, `${c.n}: no move has this motion any more`)) continue;
  const r = reps.get(h), order = orderOf(r);
  ok(c.n === fileName(e.name), `${c.n}: the move is ${e.name}`);
  ok(JSON.stringify(c.steps) === JSON.stringify(r.steps) && c.f === pack(r.f.map((u) => order.indexOf(u))) && c.pi === r.peak, `${c.n}: its rep isn't the move's`);
  ok([c.box, c.rb, c.pb].every((b) => b.length === 4 && b[0] >= 0 && b[1] >= 0 && b[2] > 0.05 && b[3] > 0.05 && b[0] + b[2] <= 1.0001 && b[1] + b[3] <= 1.0001), `${c.n}: a box outside its picture`);
  ok(c.cam.length === 6 && c.cam.every(Number.isFinite) && c.cam[5] > 100, `${c.n}: no camera`);
  for (const f of [c.c, c.r, c.p]) ok(existsSync(join(dir, f)), `${f} is missing`);
}
sum(`every clip listed is a move's, as the move goes now (${clips.length})`);
const here = readdirSync(dir).filter((f) => f !== 'manifest.json'), id = createHash('sha256').update(JSON.stringify(man.clips));
let bytes = 0;
for (const f of names) if (existsSync(join(dir, f))) { const b = readFileSync(join(dir, f)); bytes += b.length; id.update(b); }
check('the list matches the files: none missing, none left over, each as it was made', here.length === new Set(names).size && here.every((f) => names.includes(f)) && bytes === man.bytes && id.digest('hex').slice(0, 10) === man.id, here.filter((f) => !names.includes(f)).slice(0, 5).join(', ') || `${bytes} bytes, ${man.bytes} listed, or a file changed`);
check('it was made the way the player reads it', man.v === 1 && man.fps === FPS && JSON.stringify(man.base) === JSON.stringify(BASE) && man.fov > 5 && man.fov < 60, { v: man.v, fps: man.fps, base: man.base, fov: man.fov });
check(`all of it is under ${ROOM / 1e6} MB`, bytes < ROOM, `${(bytes / 1e6).toFixed(1)} MB`);

const W = man.w * 2, H = man.h * 1.5;
for (const [, c] of clips) {
  if (!existsSync(join(dir, c.c))) continue;
  const n = new Set(c.f.match(/../g)).size;
  try {
    const d = demux(new Uint8Array(readFileSync(join(dir, c.c))));
    ok(d.n === n, `${c.c}: ${d.n} pictures, and its rep has ${n}`);
    ok(d.w === W && d.h === H, `${c.c}: ${d.w} x ${d.h}, not ${W} x ${H}`);
    // (Level 4.0 at most: what a phone's decoder for 1920 x 1080 promises.)
    ok(/^avc1\./.test(d.codec) && parseInt(d.codec.slice(-2), 16) <= 40 && d.samples[0].key && d.samples[0].i === 0 && new Set(d.samples.map((s) => s.i)).size === n, `${c.c}: not a clip the player can take (${d.codec})`);
  } catch (e) { ok(false, `${c.c}: ${e.message}`); }
  for (const f of [c.r, c.p].filter((x) => existsSync(join(dir, x)))) {
    const b = readFileSync(join(dir, f)), at = b.indexOf('VP8 ');
    ok(b.toString('latin1', 0, 4) === 'RIFF' && at > 0 && (b.readUInt16LE(at + 14) & 0x3fff) === man.sw * 2 && (b.readUInt16LE(at + 16) & 0x3fff) === man.sh * 1.5, `${f}: not a ${man.sw * 2} x ${man.sh * 1.5} still`);
  }
}
sum('each clip has its rep\'s distinct pictures, and each still its size');
// Every picture decoded, four clips at a time.
const count = (f) => new Promise((r) => { const p = spawn('ffprobe', ['-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=nb_read_frames', '-of', 'csv=p=0', f]); let o = '', e = ''; p.stdout.on('data', (b) => { o += b; }); p.stderr.on('data', (b) => { e += b; }); p.on('error', () => r(null)); p.on('close', () => r(e.trim() ? e.trim().split('\n')[0] : parseInt(o, 10))); });
const queue = clips.map(([, c]) => c).filter((c) => existsSync(join(dir, c.c)));
let blind = false;
await Promise.all([0, 1, 2, 3].map(async () => { for (let c = queue.shift(); c; c = queue.shift()) { const n = await count(join(dir, c.c)); if (n == null) { blind = true; return; } ok(n === new Set(c.f.match(/../g)).size, `${c.c}: ${n}`); } }));
if (blind) { bad = []; console.log('  - not decoded: there\'s no ffmpeg here'); if (strict) check('each clip decodes, every picture of it', false, 'no ffmpeg'); } else sum('each clip decodes, every picture of it');

const missing = all.filter((e) => !man.clips[e.hash]);
if (strict) check(`every move has a clip (${all.length})`, !missing.length && man.w >= 960, `${missing.length} are missing: ${missing.slice(0, 12).map((e) => e.name).join(', ')}`);
else console.log(`  - ${missing.length} of ${all.length} motions have no clip yet, and show the live figure (--strict makes that fail)`);
done();
