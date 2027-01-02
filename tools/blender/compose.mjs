// Puts the look on a packed clip (pack_clip.py), from nothing but the clip: a skin tone, a shirt
// color, light or dark, and the working muscles' glow. `shade` is the whole recipe; the app's player
// does the same sums per pixel in a shader.
//
//   node tools/blender/compose.mjs clip  <clip.mp4> <entry.json> <out.mp4> [look options] [--loops=2]
//   node tools/blender/compose.mjs still <clip.mp4|packed.png> <entry.json> <out.png> [look options] [--at=<picture>]
//   node tools/blender/compose.mjs strip <clip.mp4> <entry.json> <out.jpg>   six moments, light over dark
//   node tools/blender/compose.mjs grid  <dir of clips and entries> <name,name…> <out.mp4> [--seconds=15] [--cell=640x480]
//
// still --clear: on nothing (a .webp or .png with its own outline), for laying over other pictures.
// Look options: --dark, --skin=<sand|#hex>, --shirt=<#hex>, --bg=<#hex>, --flip, --width=<px>
import { spawn, spawnSync } from 'node:child_process';
import { readFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';

export const SKINS = { porcelain: '#efcfbc', sand: '#d9a982', olive: '#b17c4e', umber: '#7d4c2d', ebony: '#482c1c' };
// What the pictures are rendered with (looks.py SKIN and SHIRT, pack_clip.py HEADROOM).
export const BASE = { skin: [0.694, 0.397, 0.223], shirt: 0.2, headroom: 0.8 };
const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const LIN = Float32Array.from({ length: 256 }, (_, i) => lin(i / 255));
const SRGB = Uint8Array.from({ length: 4097 }, (_, i) => { const l = i / 4096; return Math.round(255 * (l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055)); });
export const hex = (h) => [1, 3, 5].map((i) => lin(parseInt(h.slice(i, i + 2), 16) / 255));

// The glow through cloth: amber light over a darkened top. AMBER lands on about #f5a02e at the core.
const AMBER = [1.15, 0.395, -0.035];

export function lookOf(o = {}) {
  const dark = !!o.dark, top = hex(o.shirt || '#3b5bdb');
  return {
    skin: hex(SKINS[o.skin] || o.skin || SKINS.sand).map((v, i) => v / BASE.skin[i]),
    shirt: top.map((v) => v / BASE.shirt), cool: Math.max(0, top[2] - 0.6 * top[0]) / Math.max(...top, 0.05),
    bg: hex(o.bg || (dark ? '#17181e' : '#ffffff')), dark,
  };
}

// One pixel, all in linear light. c: the neutral color, a: outline and shadow, sk/sh/gl: the skin,
// shirt and glow masks, sp: shine, level: how hard the muscles work now (0..1). Writes out[0..2].
export function shade(L, c0, c1, c2, a, sk, sh, gl, sp, level, out) {
  const rest = Math.max(0, 1 - sk - sh);
  const lum = 0.2126 * c0 + 0.7152 * c1 + 0.0722 * c2;
  const s = Math.min(sp, lum), keep = s * (1 - 0.35 * sh);
  let r = Math.max(0, c0 - s) * (sk * L.skin[0] + sh * L.shirt[0] + rest) + keep;
  let gr = Math.max(0, c1 - s) * (sk * L.skin[1] + sh * L.shirt[1] + rest) + keep;
  let b = Math.max(0, c2 - s) * (sk * L.skin[2] + sh * L.shirt[2] + rest) + keep;
  if (gl > 0) {
    // Warm light from the muscle under the surface, brightest over its belly, in step with the light
    // that falls on him there, so his form and the folds stay.
    const g = gl * (0.62 + 0.38 * level), cl = Math.min(1, sh + rest);
    // How lit this spot is, against its own color (the shirt is darker than the skin, the shorts darker still).
    const light = Math.min(1.2, lum * (1 + 1.9 * sh + 8 * rest));
    const q = 1 - (1 - g) ** 2.2, shine = a > 0 ? a * (0.42 + 0.62 * Math.sqrt(light / a)) : 0;
    // On skin: the same amber over skin that gives up most of its own color, the blue and green first.
    const k = 0.80 * q, r1 = r * (1 - 0.80 * k) + AMBER[0] * shine * k, g1 = gr * (1 - 0.92 * k) + AMBER[1] * shine * k * 1.04, b1 = b * (1 - k) + AMBER[2] * shine * k;
    // Through cloth it's the cloth's own color going dark, blue first, and amber light coming up over it:
    // a plain blend of orange and blue meets in a pale grey that looks like skin through a hole.
    const cool = cl > 0 ? (sh / cl) * L.cool : 0, up = q ** (1.35 + 0.35 * cool), dim = (1 - q) ** (1 + 0.9 * cool), dimb = dim * (1 - q) ** (1.9 * cool);
    // In step with the light on the cloth there, but less than one to one: it shines by itself, and the
    // weave and the folds still show.
    const lit = up * shine;
    const r2 = r * dim + AMBER[0] * lit, g2 = gr * dim + AMBER[1] * lit, b2 = b * dimb + AMBER[2] * lit;
    r = r1 + (r2 - r1) * cl; gr = g1 + (g2 - g1) * cl; b = b1 + (b2 - b1) * cl;
  }
  // A soft shoulder on brightness, colors easing toward white as they get there.
  const y = 0.2126 * r + 0.7152 * gr + 0.0722 * b, t = (y * (1 + y * 0.2066)) / (1 + y * 0.45);
  const m = y > 1e-5 ? t / y : 1, sat = 0.86 - 0.25 * Math.max(0, Math.min(1, t - 0.45));
  out[0] = t + (r * m - t) * sat + L.bg[0] * (1 - a);
  out[1] = t + (gr * m - t) * sat + L.bg[1] * (1 - a);
  out[2] = t + (b * m - t) * sat + L.bg[2] * (1 - a);
}

// A packed frame (2W × 1.5H, rgb24) as a picture (W × H, rgb24).
export function compose(src, W, H, L, level, flip, dst = Buffer.allocUnsafe(W * H * 3)) {
  const S = 2 * W * 3, hw = W / 2, hh = H / 2, out = [0, 0, 0];
  const grey = (x, y) => src[y * S + x * 3 + 1];
  // A half-size tile between its four nearest points.
  const tile = (i, x, y) => {
    const fx = Math.min(hw - 1, Math.max(0, x / 2 - 0.25)), fy = Math.min(hh - 1, Math.max(0, y / 2 - 0.25));
    const x0 = fx | 0, y0 = fy | 0, x1 = Math.min(hw - 1, x0 + 1), y1 = Math.min(hh - 1, y0 + 1), u = fx - x0, v = fy - y0, ox = i * hw, oy = H;
    return ((grey(ox + x0, oy + y0) * (1 - u) + grey(ox + x1, oy + y0) * u) * (1 - v) + (grey(ox + x0, oy + y1) * (1 - u) + grey(ox + x1, oy + y1) * u) * v) / 255;
  };
  const clean = (v) => (v < 0.02 ? 0 : v > 0.98 ? 1 : v);
  // The skin's and the shirt's edges, back to about the color's own sharpness.
  const crisp = (v) => { const t = Math.min(1, Math.max(0, (v - 0.22) / 0.56)); return t * t * (3 - 2 * t); };
  // Right at the skin's edge its half-size mask falls short, and a pale line would stay on dark skin.
  // There the color itself says what's skin: nothing else he touches is that orange.
  const near = (v) => { const t = Math.min(1, Math.max(0, (v - 0.02) / 0.2)); return t * t * (3 - 2 * t); };
  const skinAt = (v, r, b) => (v > 0.95 ? 1 : v < 0.02 ? 0 : Math.max(crisp(v), near(v) * Math.min(1, Math.max(0, ((r - b) / (r + 1e-4) - 0.18) / 0.3))));
  const bg = L.bg.map((v) => SRGB[Math.round(Math.min(1, v) * 4096)]);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + (flip ? W - 1 - x : x)) * 3, p = y * S + x * 3;
    // (What the video's noise leaves in the empty part is taken off, not cut: a cut shows as a rim.)
    const a = Math.min(1, Math.max(0, (grey(W + x, y) / 255 - 0.01) / 0.98));
    if (a === 0) { dst[o] = bg[0]; dst[o + 1] = bg[1]; dst[o + 2] = bg[2]; continue; }
    const k = 1 / BASE.headroom, sk = skinAt(tile(0, x, y), LIN[src[p]], LIN[src[p + 2]]);
    shade(L, LIN[src[p]] * k, LIN[src[p + 1]] * k, LIN[src[p + 2]] * k, a, sk, crisp(tile(1, x, y)) * (1 - sk), clean(tile(2, x, y)), LIN[Math.round(tile(3, x, y) * 255)] * k, level, out);
    for (let i = 0; i < 3; i++) dst[o + i] = SRGB[Math.round(Math.min(1, Math.max(0, out[i])) * 4096)];
  }
  return dst;
}

// The same, on nothing: rgba, his colors whole right to the edge and his shadow as black.
export function cutout(src, W, H, L, level, flip) {
  const out = Buffer.alloc(W * H * 4), black = compose(src, W, H, { ...L, bg: [0, 0, 0] }, level, flip);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, a = Math.min(1, Math.max(0, (src[(y * 2 * W + W + (flip ? W - 1 - x : x)) * 3 + 1] / 255 - 0.01) / 0.98));
    if (a > 0) for (let k = 0; k < 3; k++) out[i * 4 + k] = SRGB[Math.round(Math.min(1, LIN[black[i * 3 + k]] / a) * 4096)];
    out[i * 4 + 3] = Math.round(a * 255);
  }
  return out;
}

/* ---------------------------------------------------------------- files */
export function sizeOf(file) {
  const r = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', file], { encoding: 'utf8' });
  const [w, h] = r.stdout.trim().split(',').map(Number);
  return { w, h, W: w / 2, H: (h * 2) / 3 };
}
export function framesOf(file) {
  const { w, h, W, H } = sizeOf(file);
  const png = file.endsWith('.png');
  const r = spawnSync('ffmpeg', ['-v', 'error', '-i', file, ...(png ? [] : ['-vf', 'scale=in_color_matrix=bt709:in_range=tv']), '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 2 ** 31 });
  if (r.status) throw new Error(String(r.stderr));
  const n = w * h * 3, out = [];
  for (let i = 0; i + n <= r.stdout.length; i += n) out.push(r.stdout.subarray(i, i + n));
  return { W, H, frames: out };
}
export function encoder(out, w, h, fps, vf) {
  const p = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${w}x${h}`, '-r', String(fps), '-i', '-', '-vf', [vf, 'scale=trunc(iw/2)*2:trunc(ih/2)*2:out_color_matrix=bt709:out_range=tv'].filter(Boolean).join(','), '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-pix_fmt', 'yuv420p', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] });
  return { write: (b) => new Promise((r) => (p.stdin.write(b) ? r() : p.stdin.once('drain', r))), end: () => new Promise((r, j) => { p.on('close', (c) => (c ? j(new Error('ffmpeg ' + c)) : r())); p.stdin.end(); }) };
}
export function png(buf, w, h, file) {
  const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', buf.length === w * h * 4 ? 'rgba' : 'rgb24', '-s', `${w}x${h}`, '-i', '-', '-frames:v', '1', ...(file.endsWith('.webp') ? ['-c:v', 'libwebp', '-quality', '92', '-compression_level', '6'] : ['-update', '1']), file], { input: buf });
  if (r.status) throw new Error(String(r.stderr));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2), opt = {};
  const pos = args.filter((a) => { const m = /^--([\w-]+)(?:=(.*))?$/.exec(a); if (m) opt[m[1]] = m[2] ?? true; return !m; });
  const [mode, src, second, out] = pos;
  if (mode === 'still') {
    const d = JSON.parse(readFileSync(second, 'utf8')), { W, H, frames } = framesOf(src), L = lookOf(opt);
    const i = Number(opt.at || 0), at = Math.min(i, frames.length - 1);
    png((opt.clear ? cutout : compose)(frames[at], W, H, L, opt.level != null ? Number(opt.level) : d.loop[i].g, !!opt.flip), W, H, out);
  } else if (mode === 'clip') {
    const d = JSON.parse(readFileSync(second, 'utf8')), { W, H, frames } = framesOf(src), L = lookOf(opt);
    const e = encoder(out, W, H, d.fps);
    for (let k = 0; k < Number(opt.loops || 1); k++) for (let i = 0; i < frames.length; i++) await e.write(compose(frames[i], W, H, L, d.loop[i].g, !!opt.flip));
    await e.end();
  } else if (mode === 'strip') {
    const d = JSON.parse(readFileSync(second, 'utf8')), { W, H, frames } = framesOf(src), n = 6, buf = Buffer.alloc(n * W * 2 * H * 3);
    for (const [row, dark] of [false, true].entries()) for (let k = 0; k < n; k++) {
      const i = Math.floor((k * frames.length) / n), im = compose(frames[i], W, H, lookOf({ ...opt, dark }), d.loop[i].g, !!opt.flip);
      for (let y = 0; y < H; y++) im.copy(buf, ((row * H + y) * n * W + k * W) * 3, y * W * 3, (y + 1) * W * 3);
    }
    const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${n * W}x${2 * H}`, '-i', '-', '-vf', `scale=${n * 320}:-2:flags=area`, '-frames:v', '1', '-q:v', '3', '-update', '1', out], { input: buf });
    if (r.status) throw new Error(String(r.stderr));
  } else if (mode === 'grid') {
    // Every clip looping at its own tempo in a labelled grid: light for the first half, then dark.
    const names = second.split(','), secs = Number(opt.seconds || 15), flips = String(opt.flip || '').split(',');
    const [cw, ch] = String(opt.cell || '640x480').split('x').map(Number), cols = 3, rows = Math.ceil(names.length / cols), pad = 12, lab = 44;
    const clips = names.map((n) => ({ n, d: JSON.parse(readFileSync(join(src, n + '.json'), 'utf8')), ...framesOf(join(src, n + '.mp4')) }));
    const GW = cols * (cw + pad) + pad, GH = rows * (ch + lab + pad) + pad, fps = 30, total = Math.round(secs * fps);
    const tmp = mkdtempSync(join(tmpdir(), 'grid-'));
    const font = opt.font || '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf';
    const text = clips.map((c, i) => { const f = join(tmp, i + '.txt'); writeFileSync(f, c.d.title); const x = pad + (i % cols) * (cw + pad) + cw / 2, y = pad + Math.floor(i / cols) * (ch + lab + pad) + ch + 11; return ['0x0c0d12', '0xf4f5f8'].map((col, k) => `drawtext=fontfile=${font}:textfile=${f}:fontsize=22:fontcolor=${col}:x=${x}-tw/2:y=${y}:enable='${k ? 'gte' : 'lt'}(n,${Math.round(total / 2)})'`).join(','); }).join(',');
    const e = encoder(out, GW, GH, fps, text);
    const made = new Map();
    for (let t = 0; t < total; t++) {
      const dark = t >= total / 2, L = lookOf({ dark }), page = dark ? [11, 12, 16] : [241, 242, 246];
      const buf = Buffer.allocUnsafe(GW * GH * 3);
      for (let i = 0; i < buf.length; i += 3) { buf[i] = page[0]; buf[i + 1] = page[1]; buf[i + 2] = page[2]; }
      for (const [k, c] of clips.entries()) {
        const i = t % c.frames.length, key = `${k}:${c.d.loop[i].f}:${c.d.loop[i].g}:${dark}`;
        let im = made.get(key);
        if (!im) {
          im = compose(c.frames[i], c.W, c.H, L, c.d.loop[i].g, flips.includes(c.n));
          if (c.W !== cw) { const r = spawnSync('ffmpeg', ['-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${c.W}x${c.H}`, '-i', '-', '-vf', `scale=${cw}:${ch}:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { input: im, maxBuffer: 2 ** 28 }); im = r.stdout; }
          made.set(key, im);
        }
        const x0 = pad + (k % cols) * (cw + pad), y0 = pad + Math.floor(k / cols) * (ch + lab + pad);
        for (let y = 0; y < ch; y++) im.copy(buf, ((y0 + y) * GW + x0) * 3, y * cw * 3, (y + 1) * cw * 3);
      }
      if (t === Math.ceil(total / 2)) for (const k of made.keys()) if (k.endsWith('false')) made.delete(k);
      await e.write(buf);
    }
    await e.end();
    rmSync(tmp, { recursive: true, force: true });
  } else { console.error('compose.mjs clip|still|strip|grid …'); process.exit(1); }
}
