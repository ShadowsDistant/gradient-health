#!/usr/bin/env node
// media/figure, the rendered exercise clips as the app ships them, made from finished renders:
//
//   node scripts/figure-media.mjs <folder of moves> [--out=media/figure] [--crf=28] [--shrink=4]
//
// (--shrink: that many times smaller, for test/figure, the clips the tests use.)
//
// The folder has one folder per move, as tools/blender/render_entry.py leaves it (or a run's artifacts as
// GitHub hands them over, move-<name>): master.mp4, scene.json and, if they're there, entry.json and
// meta.json. Moves can come a few at a time: what's in media/figure stays, and a move is only made again
// when its master or a setting here changed. Needs ffmpeg with libx264 and libwebp.
//
// A clip holds each distinct picture of the rep once (a master holds the whole rep), in an order that
// moves as little as possible from one to the next: 59% of the bytes of the whole rep, measured on six
// moves. The player keeps them all and never seeks, so the first is the only key frame.
//
// What a clip shows and when comes from the move library, not from a file next to the render: one that no
// longer fits its move is turned away here, and test/media.mjs holds the folder to all of this.
//
// manifest.json is the only place any of it is written down. Nothing in the app assumes a size, a codec or a
// camera (src/engine/figclip.js):
//
//   { v, id, fps, w, h, sw, sh, fov, base, bytes, clips: { <the move's motion, GH.motion.hashOf>: {
//       n      the entry's file name
//       c      its clip: each picture once, packed (tools/blender/README.md, The packed clip)
//       r, p   its stills for lists, packed the same but sw x sh: the start of the rep (the clip's first
//              picture), and the pose the move is known by
//       rb, pb the part of each he and his kit are in: [x, y, w, h] in 0..1 of the picture
//       pi     which place of the rep the second is
//       steps  [[to, moving places, held places], …]: one rep, as its first move does it
//       f      the picture at each place, two characters each (base 36)
//       box    the part of the picture anything is ever drawn in
//       cam    where its camera stood: [azimuth, elevation, what it looks at (x, y, z), how far], in
//              degrees and the app's centimeters
//       s      what it was made from, hashed
//   } } }
import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, readSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { root, engine, entries, families } from '../tools/blender/lib.mjs';
import { framesOf, fileName, spines } from '../tools/blender/frames.mjs';
import { BASE } from '../tools/blender/compose.mjs';

export const FPS = 30;
export const ROOM = 48e6; // what the whole folder may take, in bytes
export const CRF = 28; // how much is given up for size: past this the weave of the shirt goes, up close
// (4 references: with more, a 1920 x 1080 picture is past what a phone's level 4 decoder promises.)
const H264 = (crf) => ['-c:v', 'libx264', '-preset', 'veryslow', '-crf', String(crf), '-g', '999', '-bf', '6', '-refs', '4', '-x264-params', 'aq-mode=3'];
const QUALITY = 82; // the stills', as WebP
const SMALL = 3; // and how many times smaller than a clip's picture they are: lists show them at 52 to 120 px
const BT709 = ['-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709'];
const r5 = (v) => Math.round(v * 1e5) / 1e5;
function ffmpeg(args, input) {
  const r = spawnSync('ffmpeg', ['-y', '-v', 'error', ...args], { input, maxBuffer: 2 ** 30 });
  if (r.status) throw new Error(`ffmpeg: ${String(r.stderr).slice(0, 400)}`);
}

// One rep of an entry, as its clip shows it: its steps, the distinct picture at each place, the place of
// its key pose, and the pictures' joints.
export function repOf(GH, e, fams, sp) {
  const d = framesOf(GH, e, fams, sp, FPS), m = e.move, tl = GH.pose.timeline(m);
  const steps = tl.steps.map((s, i) => { const held = Math.round((s.hold * FPS) / 1000); return [m.rep[i].to, d.loop.filter((x) => x.step === i).length - held, held]; });
  const f = d.loop.map((x) => x.f), key = m.key || m.rep[0].to;
  // The key pose is where the step that goes there ends: its hold's first place, or the next step's.
  let at = 0, peak = 0;
  for (const [to, nf, nh] of steps) { at += nf; if (to === key) { peak = at % f.length; break; } at += nh; }
  return { steps, f, peak, unique: d.unique };
}
// The pictures in an order that moves as little as possible from one to the next, from the rest pose on:
// always the nearest one left.
const JOINTS = ['head', 'neck', 'hip', 'shN', 'shF', 'elN', 'elF', 'wrN', 'wrF', 'hdN', 'hdF', 'knN', 'knF', 'anN', 'anF'];
export function orderOf(rep) {
  const far = (a, b) => JOINTS.reduce((s, k) => s + Math.hypot(...a.j[k].map((v, i) => v - b.j[k][i])), 0);
  const order = [rep.f[0]], left = new Set(rep.unique.keys());
  left.delete(rep.f[0]);
  while (left.size) {
    const at = rep.unique[order[order.length - 1]];
    let best = -1, d = Infinity;
    for (const i of left) { const x = far(at, rep.unique[i]); if (x < d) { d = x; best = i; } }
    order.push(best); left.delete(best);
  }
  return order;
}
export const pack = (f) => f.map((i) => i.toString(36).padStart(2, '0')).join('');

// A master's pictures, one at a time (yuv420p, as they're stored).
function pictures(master, dir, shrink) {
  let { w, h } = JSON.parse(spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'json', master], { encoding: 'utf8' }).stdout.replace('width', 'w').replace('height', 'h')).streams[0];
  if (shrink > 1) { w /= shrink; h /= shrink; }
  const raw = join(dir, 'master.yuv'), size = (w * h * 3) / 2;
  ffmpeg(['-i', master, ...(shrink > 1 ? ['-vf', `scale=${w}:${h}:flags=area`] : []), '-f', 'rawvideo', '-pix_fmt', 'yuv420p', raw]);
  const fd = openSync(raw, 'r');
  return { w, h, n: statSync(raw).size / size, at(i) { const b = Buffer.allocUnsafe(size); readSync(fd, b, 0, size, i * size); return b; }, close() { closeSync(fd); rmSync(raw); } };
}
// The part of these pictures anything's drawn in (an outline over `over`, of 255), with a little room.
function boxOf(src, list, over) {
  const W = src.w / 2, H = (src.h * 2) / 3, min = 16 + (over * 219) / 255;
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (const p of list) for (let y = 0; y < H; y++) for (let x = 0, i = y * src.w + W; x < W; x++, i++) if (p[i] > min) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) throw new Error('nothing is drawn in it');
  const a = [Math.max(0, (x0 - 6) & ~3), Math.max(0, (y0 - 6) & ~3)], b = [Math.min(W, (x1 + 10) & ~3), Math.min(H, (y1 + 10) & ~3)];
  return [a[0] / W, a[1] / H, (b[0] - a[0]) / W, (b[1] - a[1]) / H].map(r5);
}
async function encode(src, list, out, crf) {
  const p = spawn('ffmpeg', ['-y', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'yuv420p', '-s', `${src.w}x${src.h}`, '-r', String(FPS), ...BT709, '-i', '-', ...H264(crf), '-pix_fmt', 'yuv420p', ...BT709, '-movflags', '+faststart', out], { stdio: ['pipe', 'ignore', 'pipe'] });
  let said = '';
  p.stderr.on('data', (b) => { said += b; });
  const over = new Promise((ok, no) => p.on('close', (c) => (c ? no(new Error(`ffmpeg: ${said.slice(0, 400)}`)) : ok())));
  over.catch(() => {});
  p.stdin.on('error', () => {});
  for (const i of list) if (!p.stdin.write(src.at(i))) await Promise.race([new Promise((r) => p.stdin.once('drain', r)), over]);
  p.stdin.end();
  await over;
}

// Puts what's in `from` into `out`. Returns the manifest, what it turned away and why, and the entries that
// still have no clip.
export async function build({ from, out, crf = CRF, shrink = 1, log = () => {} }) {
  mkdirSync(out, { recursive: true });
  const moves = new Map(); // file name → its folder
  for (const f of from ? readdirSync(from, { withFileTypes: true }) : []) if (f.isDirectory() && existsSync(join(from, f.name, 'master.mp4'))) moves.set(f.name.replace(/^move-/, ''), join(from, f.name));
  const was = existsSync(join(out, 'manifest.json')) ? JSON.parse(readFileSync(join(out, 'manifest.json'), 'utf8')) : { clips: {} };
  const GH = await engine(), fams = families(), sp = spines(), tmp = mkdtempSync(join(tmpdir(), 'figure-media-'));
  const clips = {}, missing = [], refused = [];
  let { w = 0, h = 0, fov = 0 } = was;
  try {
    for (const e of entries(GH)) {
      const n = fileName(e.name), dir = moves.get(n), old = was.clips[e.hash];
      if (!dir) { if (old) clips[e.hash] = old; else missing.push(n); continue; }
      const master = join(dir, 'master.mp4'), s = createHash('sha256').update(readFileSync(master)).update(readFileSync(join(dir, 'scene.json'))).update(JSON.stringify([H264(crf), QUALITY, SMALL, shrink, 1])).digest('hex').slice(0, 10);
      if (old && old.s === s && [old.c, old.r, old.p].every((f) => existsSync(join(out, f)))) { clips[e.hash] = old; continue; }
      try {
        const read = (f) => (existsSync(join(dir, f)) ? JSON.parse(readFileSync(join(dir, f), 'utf8')) : null);
        const scene = read('scene.json'), entry = read('entry.json'), meta = read('meta.json'), rep = repOf(GH, e, fams, sp);
        for (const x of [scene, entry, meta]) if (x && x.hash !== e.hash) throw new Error('it was rendered from another motion than the move has now');
        if (entry && JSON.stringify(entry.loop.map((x) => x.f)) !== JSON.stringify(rep.f)) throw new Error('its rep is timed differently now');
        const src = pictures(master, tmp, shrink);
        try {
          if (src.n !== rep.f.length) throw new Error(`its master has ${src.n} pictures, and the move's rep ${rep.f.length}`);
          const W = src.w / 2, H = (src.h * 2) / 3, order = orderOf(rep), at = order.map((u) => rep.f.indexOf(u)), v = (2 * Math.atan(((18 / scene.lens) * H) / W) * 180) / Math.PI;
          if (w && (w !== W || h !== H || Math.abs(fov - v) > 0.01)) throw new Error(`it's ${W} x ${H} through a ${scene.lens} mm lens, and the others aren't`);
          const c = { n, c: `${n}.mp4`, r: `${n}-rest.webp`, p: `${n}-peak.webp` };
          await encode(src, at, join(out, c.c), crf);
          const seen = spawnSync('ffprobe', ['-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=nb_read_frames', '-of', 'csv=p=0', join(out, c.c)], { encoding: 'utf8' });
          if (seen.status || seen.stderr || parseInt(seen.stdout, 10) !== at.length) throw new Error(`its clip doesn't decode: ${seen.stderr || `${seen.stdout.trim()} of ${at.length} pictures`}`);
          // (Whole pixels into one, so no tile runs into the next.)
          const still = (place, name) => ffmpeg(['-f', 'rawvideo', '-pix_fmt', 'yuv420p', '-s', `${src.w}x${src.h}`, ...BT709, '-i', '-', '-vf', `scale=${src.w / SMALL}:${src.h / SMALL}:flags=area:in_color_matrix=bt709:in_range=tv:out_range=pc,format=rgb24`, '-c:v', 'libwebp', '-quality', String(QUALITY), '-compression_level', '6', join(out, name)], src.at(place));
          still(0, c.r);
          still(rep.peak, c.p);
          const t = scene.target;
          Object.assign(c, {
            rb: boxOf(src, [src.at(0)], 100), pb: boxOf(src, [src.at(rep.peak)], 100), pi: rep.peak, steps: rep.steps, f: pack(rep.f.map((u) => order.indexOf(u))),
            box: boxOf(src, (function* () { for (const i of at) yield src.at(i); })(), 6), cam: [...scene.view, 100 * t[0], 100 * t[2], -100 * t[1], 100 * scene.distance].map((x) => Math.round(x * 100) / 100), s,
          });
          [w, h, fov] = [W, H, Math.round(v * 1000) / 1000];
          clips[e.hash] = c;
          log(`${n}: ${at.length} pictures, ${Math.round(statSync(join(out, c.c)).size / 1024)} KB and ${Math.round((statSync(join(out, c.r)).size + statSync(join(out, c.p)).size) / 1024)} KB of stills`);
        } finally { src.close(); }
      } catch (x) { refused.push([n, x.message]); log(`${n}: turned away, ${x.message}`); }
    }
  } finally { rmSync(tmp, { recursive: true, force: true }); }
  // Files of clips that are gone go too.
  const files = Object.values(clips).flatMap((c) => [c.c, c.r, c.p]), id = createHash('sha256').update(JSON.stringify(clips));
  for (const f of readdirSync(out)) if (/\.(mp4|webp)$/.test(f) && !files.includes(f)) rmSync(join(out, f));
  let bytes = 0;
  for (const f of files) { const b = readFileSync(join(out, f)); bytes += b.length; id.update(b); }
  const manifest = { v: 1, id: id.digest('hex').slice(0, 10), fps: FPS, w, h, sw: w / SMALL, sh: h / SMALL, fov, base: BASE, bytes, clips };
  writeFileSync(join(out, 'manifest.json'), JSON.stringify(manifest).replace(/"(\w+)":\{"n"/g, '\n"$1":{"n"') + '\n');
  return { manifest, missing, refused };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2), opt = Object.fromEntries(args.map((a) => /^--([\w-]+)=(.*)$/.exec(a)).filter(Boolean).map((m) => [m[1], m[2]])), from = args.find((a) => !a.startsWith('--'));
  if (!from) { console.error('node scripts/figure-media.mjs <folder of moves> [--out=media/figure] [--crf=28] [--shrink=1]'); process.exit(1); }
  const { manifest, missing, refused } = await build({ from: resolve(from), out: opt.out ? resolve(opt.out) : join(root, 'media/figure'), crf: opt.crf && Number(opt.crf), shrink: opt.shrink && Number(opt.shrink), log: (x) => console.log(x) });
  console.log(`\n${Object.keys(manifest.clips).length} clips and their stills, ${(manifest.bytes / 1e6).toFixed(1)} MB of ${ROOM / 1e6}. ${missing.length} entries have none yet${missing.length && missing.length <= 12 ? `: ${missing.join(', ')}` : ''}.`);
  for (const [n, why] of refused) console.log(`Turned away: ${n}, ${why}.`);
  if (refused.length || manifest.bytes > ROOM) process.exit(1);
}
