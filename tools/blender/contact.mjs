// A contact sheet per move for looking at the figure: 8 moments of the rep, from the side, the front
// and three-quarter, as the app would show them.
//
//   node tools/blender/contact.mjs <figure.blend> <entries dir> <work dir> <name,name…> <out dir> [--size=480x480] [--samples=16] [--dark]
//
// Uses BLENDER_PYTHON for render.py and pack_clip.py. Pictures already made in the work dir are kept.
import { spawnSync } from 'node:child_process';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { framesOf, compose, lookOf } from './compose.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2), opt = {};
const [blend, entries, work, names, out] = args.filter((a) => { const m = /^--([\w-]+)(?:=(.*))?$/.exec(a); if (m) opt[m[1]] = m[2] ?? true; return !m; });
const py = process.env.BLENDER_PYTHON || 'python3';
const run = (...a) => { const r = spawnSync(py, a, { stdio: ['ignore', 'ignore', 'inherit'] }); if (r.status) throw new Error(a.join(' ')); };
const size = opt.size || '480x480', [W, H] = size.split('x').map(Number);
// The side a move is done toward is the camera's 0; its front is 90 (a side-view move), or 0 and 90 the
// other way round for a move that faces us.
const VIEWS = { side: { side: '0,6', front: '88,8', 'three-quarter': '45,12' }, front: { side: '88,6', front: '0,8', 'three-quarter': '42,12' }, top: { side: '0,10', front: '88,20', 'three-quarter': '40,35' } };
mkdirSync(out, { recursive: true });
for (const n of names.split(',')) {
  const d = JSON.parse(readFileSync(join(entries, n + '.json'), 'utf8')), L = lookOf({ dark: opt.dark });
  const at = Array.from({ length: 8 }, (_, i) => Math.round((i * d.loop.length) / 8)), pad = 6, lab = 26;
  const GW = 8 * (W + pad) + pad, GH = 3 * (H + lab + pad) + pad, buf = Buffer.alloc(GW * GH * 3, opt.dark ? 20 : 238), text = [];
  Object.entries(VIEWS[d.view] || VIEWS.side).forEach(([v, view], r) => {
    const dir = join(work, n, v), picks = [...new Set(at.map((i) => d.loop[i].f))];
    mkdirSync(dir, { recursive: true });
    run(join(here, 'render.py'), blend, join(entries, n + '.json'), dir, `--view=${view}`, `--size=${size}`, `--samples=${opt.samples || 16}`, `--pick=${picks}`, `--drape=${join(work, n, 'drape.npz')}`);
    at.forEach((i, c) => {
      const p = d.loop[i], png = join(dir, `${p.f}.png`);
      run(join(here, 'pack_clip.py'), dir, join(entries, n + '.json'), png, `--still=${p.f}`);
      const f = framesOf(png), im = compose(f.frames[0], f.W, f.H, L, p.g, false), x0 = pad + c * (W + pad), y0 = pad + r * (H + lab + pad) + lab;
      for (let y = 0; y < H; y++) im.copy(buf, ((y0 + y) * GW + x0) * 3, y * W * 3, (y + 1) * W * 3);
      text.push([x0 + 6, y0 - 21, `${d.title} - ${v} - ${Math.round((i / d.fps) * 1000)} ms`]);
    });
  });
  const list = join(work, n, 'labels.txt'), font = opt.font || '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf';
  writeFileSync(list, text.map(([x, y, t]) => `drawtext=fontfile=${font}:text='${t}':fontsize=15:fontcolor=${opt.dark ? 'white' : 'black'}:x=${x}:y=${y}`).join(',\n'));
  const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${GW}x${GH}`, '-i', '-', '-filter_script:v', list, '-frames:v', '1', '-update', '1', join(out, `${n}-sheet.png`)], { input: buf });
  if (r.status) throw new Error(String(r.stderr));
  console.log(`${n}: ${join(out, `${n}-sheet.png`)}`);
}
