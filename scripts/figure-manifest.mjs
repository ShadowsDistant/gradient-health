#!/usr/bin/env node
// media/figure/manifest.json: everything the app needs to know about the rendered exercise clips, and
// the only place it's written down. Nothing in the app assumes a size, a codec or a camera: they're read
// from here (src/engine/figclip.js), and test/media.mjs holds the folder to it.
//
//   node scripts/figure-manifest.mjs [--from=<dir>] [--out=media/figure] [--quality=82]
//
//   --from   a folder of finished clips (tools/blender/pack_clip.py's output), copied in first
//
// A clip is <entry>.mp4 (tools/blender/frames.mjs fileName), its stills <entry>-rest.webp and
// <entry>-peak.webp: one packed picture each. A still that's missing is cut from its clip. What a clip
// shows and when comes from the move library itself, not from a file next to the clip, so a clip that no
// longer fits its move is refused here. Needs ffmpeg.
//
//   { v, id, fps, w, h, base, bytes, clips: { <motion hash>: {
//       n      the entry's file name
//       c      its clip's file
//       r, p   the files of its stills: the start of the rep, and the pose the move is known by
//       rb, pb the part of each still his body and kit are in: [x, y, w, h] in 0..1
//       pi     which picture of the clip the second is (the first is its first)
//       steps  [[to, moving pictures, held pictures], …] one rep, as its first move does it
//       f      which distinct picture each of the clip's is, two characters each (base 36)
//       box    [x, y, w, h] the part of the picture (0..1) anything is ever drawn in
//       cam    [azimuth, elevation] where the camera stands, if it isn't the live figure's own place
//   } } }
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { join, isAbsolute } from 'node:path';
import { pathToFileURL } from 'node:url';
import { root, engine, entries, families } from '../tools/blender/lib.mjs';
import { framesOf, fileName, spines } from '../tools/blender/frames.mjs';
import { BASE } from '../tools/blender/compose.mjs';

export const FPS = 30;
const abs = (p) => (isAbsolute(p) ? p : join(root, p));
const run = (cmd, args, opts) => { const r = spawnSync(cmd, args, { maxBuffer: 2 ** 31, ...opts }); if (r.status) throw new Error(`${cmd}: ${String(r.stderr).slice(0, 400)}`); return r.stdout; };

// One rep of an entry, as its clip shows it: its steps, the distinct picture at each place, and the
// place of its key pose.
export function repOf(GH, e, fams, sp) {
  const d = framesOf(GH, e, fams, sp, FPS), m = e.move, tl = GH.pose.timeline(m);
  const steps = tl.steps.map((s, i) => [m.rep[i].to, d.loop.filter((x) => x.step === i).length - Math.round((s.hold * FPS) / 1000), Math.round((s.hold * FPS) / 1000)]);
  const f = d.loop.map((x) => x.f), key = m.key || m.rep[0].to;
  // The key pose is where the step that goes there ends: its hold's first picture, or the next step's.
  let at = 0, peak = 0;
  for (const [to, nf, nh] of steps) { at += nf; if (to === key) { peak = at % f.length; break; } at += nh; }
  return { steps, f, peak };
}
export const pack = (f) => f.map((i) => i.toString(36).padStart(2, '0')).join('');

// What part of the picture anything's drawn in, over the whole clip, with a little room, and even in
// the video's own 2 x 2 pixels.
function boxOf(file, W, H, over = 6) {
  const raw = run('ffmpeg', ['-v', 'error', '-i', file, '-vf', `crop=${W}:${H}:${W}:0,format=gray`, '-f', 'rawvideo', '-']);
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let o = 0; o + W * H <= raw.length; o += W * H) {
    for (let y = 0; y < H; y++) for (let x = 0, p = o + y * W; x < W; x++, p++) if (raw[p] > over) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (x1 < 0) throw new Error(`${file}: nothing drawn`);
  const a = [Math.max(0, (x0 - 6) & ~3), Math.max(0, (y0 - 6) & ~3)], b = [Math.min(W, (x1 + 10) & ~3), Math.min(H, (y1 + 10) & ~3)];
  return [a[0] / W, a[1] / H, (b[0] - a[0]) / W, (b[1] - a[1]) / H].map((v) => Math.round(v * 1e5) / 1e5);
}

export async function build({ from, out, quality = 82, log = () => {} }) {
  mkdirSync(out, { recursive: true });
  if (from) for (const f of readdirSync(from)) if (/\.(mp4|webp)$/.test(f)) copyFileSync(join(from, f), join(out, f));
  const GH = await engine(), fams = families(), sp = spines(), views = JSON.parse(readFileSync(join(root, 'tools/blender/views.json'), 'utf8'));
  const { demux } = await import('../src/engine/mp4.js').then((m) => m.default || m);
  const clips = {}, missing = [], id = createHash('sha256');
  let size = null, bytes = 0;
  for (const e of entries(GH)) {
    const n = fileName(e.name), file = join(out, `${n}.mp4`);
    if (!existsSync(file)) { missing.push(e.name); continue; }
    const rep = repOf(GH, e, fams, sp), v = demux(new Uint8Array(readFileSync(file)));
    if (v.n !== rep.f.length) throw new Error(`${n}.mp4 has ${v.n} pictures, and the move's rep ${rep.f.length}: it's not this move's any more`);
    const W = v.w / 2, H = (v.h * 2) / 3;
    if (size && (size[0] !== W || size[1] !== H)) throw new Error(`${n}.mp4 is ${W} x ${H}, and the ones before it ${size.join(' x ')}`);
    size = [W, H];
    const still = (which, at) => {
      const name = `${n}-${which}.webp`, p = join(out, name);
      if (!existsSync(p)) run('ffmpeg', ['-y', '-v', 'error', '-i', file, '-vf', `select=eq(n\\,${at}),scale=in_color_matrix=bt709:in_range=tv:out_range=pc,format=rgb24`, '-frames:v', '1', '-c:v', 'libwebp', '-quality', String(quality), '-compression_level', '6', p]);
      return name;
    };
    const c = { n, c: `${n}.mp4`, r: still('rest', 0), p: still('peak', rep.peak), rb: null, pb: null, pi: rep.peak, steps: rep.steps, f: pack(rep.f), box: boxOf(file, W, H) };
    c.rb = boxOf(join(out, c.r), W, H, 100);
    c.pb = boxOf(join(out, c.p), W, H, 100);
    if (views[e.form]) c.cam = views[e.form];
    for (const f of [c.c, c.r, c.p]) { bytes += statSync(join(out, f)).size; id.update(f).update(readFileSync(join(out, f))); }
    clips[e.hash] = c;
    log(`${n}: ${v.n} pictures, ${v.codec}, ${Math.round(statSync(file).size / 1024)} KB`);
  }
  const m = { v: 1, id: id.update(JSON.stringify(clips)).digest('hex').slice(0, 10), fps: FPS, w: size ? size[0] : 0, h: size ? size[1] : 0, base: BASE, bytes, clips };
  writeFileSync(join(out, 'manifest.json'), JSON.stringify(m).replace(/"(\w+)":\{"n"/g, '\n"$1":{"n"') + '\n');
  return { manifest: m, missing };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const opt = Object.fromEntries(process.argv.slice(2).map((a) => /^--([\w-]+)(?:=(.*))?$/.exec(a)).filter(Boolean).map((m) => [m[1], m[2] ?? true]));
  const { manifest, missing } = await build({ from: opt.from && abs(opt.from), out: abs(opt.out || 'media/figure'), quality: Number(opt.quality || 82), log: (s) => console.log(s) });
  console.log(`${Object.keys(manifest.clips).length} clips, ${(manifest.bytes / 1e6).toFixed(1)} MB, ${missing.length} moves' entries without one${missing.length && missing.length < 20 ? `: ${missing.join(', ')}` : ''}`);
}
