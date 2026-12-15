// Before and after, for looking at every move: for each bake entry a block of twelve pictures, the
// figure as the app lifted it before (top row) and as it plays its bake now (bottom row), seen from
// the side and from the front at the start of the rep, halfway through its first step and at the end
// of it (reps of more than two steps: at the start, a third and two thirds of the way through).
// Written to build/fig3d/compare/ as PNG sheets of a few entries each, with index.json saying which
// entry is on which sheet.
//
// Usage: npm run build && node tools/blender/sheets.mjs [name,name…] [--per=4] [--size=150x150] [--dark] [--out=build/fig3d/compare]
//        [--after] (the bake only, one row)   [--views=default,side,front,three-quarter] (default: the
//        camera the app opens the figure with; put it first)
import http from 'node:http';
import { readFileSync, existsSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join, extname, normalize } from 'node:path';
import { createRequire } from 'node:module';
import { root } from './lib.mjs';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')); }

const args = process.argv.slice(2);
const opt = (name, def) => { const a = args.find((x) => x.startsWith(`--${name}=`)); return a ? a.split('=')[1] : def; };
const filter = (args.find((a) => !a.startsWith('--')) || '').split(',').filter(Boolean);
const PER = Number(opt('per', '4'));
const [CW, CH] = opt('size', '150x150').split('x').map(Number);
const VIEWS = opt('views', 'side,front').split(',');
const AFTER_ONLY = args.includes('--after');
const dark = args.includes('--dark');
const dist = join(root, 'dist');
const out = join(root, opt('out', 'build/fig3d/compare'));
if (!existsSync(join(dist, 'lazy/figure3d.js'))) { console.error('dist/lazy/figure3d.js is missing: run `npm run build` first.'); process.exit(1); }

const baked = JSON.parse(readFileSync(join(root, 'tools/blender/baked.json'), 'utf8'));
const names = Object.keys(baked).filter((n) => !filter.length || filter.some((f) => n === f || baked[n].form === f || n.startsWith(f + ':') || n.startsWith(f + '@')));

const shell = readFileSync(join(root, 'src/shell.html'), 'utf8');
const csp = shell.match(/<meta http-equiv="Content-Security-Policy"[^>]*>/)[0];
const src = (p) => readFileSync(join(root, p), 'utf8').replace(/<\/script/gi, '<\\/script');
const COLS = VIEWS.length * 3;
const harness = `<!doctype html><html data-theme="${dark ? 'dark' : 'light'}"><head><meta charset="utf-8">${csp}
<style>
body{margin:0;background:${dark ? '#0b0c10' : '#f1f2f6'};font:11px system-ui,sans-serif;color:${dark ? '#f4f5f8' : '#0c0d12'}}
#grid{padding:6px;width:max-content}
.blk{margin-bottom:8px}
.blk h3{margin:0 0 2px;font-size:13px}
.row{display:grid;grid-template-columns:44px repeat(${COLS},${CW}px);gap:3px;margin-bottom:3px;align-items:center}
.row i{font-style:normal;font-weight:600;font-size:11px}
.row img{display:block;width:${CW}px;height:${CH}px;background:${dark ? '#17181e' : '#fff'};border-radius:6px}
.row span{text-align:center;opacity:.7}
#stage{position:fixed;left:-10000px;top:0;width:${CW}px;height:${CH}px}
</style></head><body><div id="grid"></div><div id="stage"></div>
<script>${src('src/data/moves.js')}</script><script>${src('src/data/moves-access.js')}</script><script>${src('src/data/moves-kinds.js')}</script><script>${src('src/engine/pose.js')}</script><script>${src('src/platform.js')}</script>
</body></html>`;

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.json': 'application/json', '.wasm': 'application/wasm' };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  if (url === '/__sheets.html') { res.writeHead(200, { 'content-type': TYPES['.html'] }); res.end(harness); return; }
  const file = normalize(join(dist, url === '/' ? 'gradient-health.html' : url));
  if (!file.startsWith(dist) || !existsSync(file)) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' });
  res.end(readFileSync(file));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 44 + COLS * (CW + 3) + 20, height: 900 }, deviceScaleFactor: 1 });
page.on('pageerror', (e) => console.error('pageerror:', e.message));
await page.goto(`${base}/__sheets.html`);
await page.evaluate(() => window.GH.lazy('figure3d'));

if (!filter.length) rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
// The "before" pictures never change (they're the lift): kept from one run to the next.
const cacheDir = join(root, 'build/fig3d/before');
mkdirSync(cacheDir, { recursive: true });
const cacheFile = (n) => join(cacheDir, `${n.replace(/[^\w@.-]/g, '_')}-${CW}x${CH}-${VIEWS.join('+')}${dark ? '-dark' : ''}.json`);
const index = existsSync(join(out, 'index.json')) ? JSON.parse(readFileSync(join(out, 'index.json'), 'utf8')) : {};
let sheetNo = Object.values(index).reduce((m, f) => Math.max(m, Number((/sheet-(\d+)/.exec(f) || [0, -1])[1]) + 1), 0);
let sheet = 0;
for (let i = 0; i < names.length; i += PER) {
  const group = names.slice(i, i + PER);
  const before = {};
  if (!AFTER_ONLY && !args.includes('--fresh')) for (const n of group) if (existsSync(cacheFile(n))) before[n] = JSON.parse(readFileSync(cacheFile(n), 'utf8'));
  const info = await page.evaluate(async ({ group, baked, views, afterOnly, dark, before }) => {
    const GH = window.GH;
    const grid = document.getElementById('grid'), stage = document.getElementById('stage');
    grid.innerHTML = '';
    const notes = [], made = {};
    for (const name of group) {
      const b = baked[name];
      // The move the entry was baked from: its first move, with the kit swap its name carries.
      const [id, kit] = b.moves[0].split('@');
      let m = GH.moves.MOVES[id];
      if (kit) m = Object.assign({}, m, m.equipBy && m.equipBy[kit] ? { equip: m.equipBy[kit] } : {}, m.propsBy && m.propsBy[kit] ? { props: m.propsBy[kit] } : {}, { $flat: undefined, $tl: undefined });
      const tl = GH.pose.timeline(m);
      const ts = tl.steps.length > 2 ? [0, tl.total / 3, (2 * tl.total) / 3] : [0, tl.steps[0].ms / 2, tl.steps[0].ms + tl.steps[0].hold / 2];
      const blk = document.createElement('div'); blk.className = 'blk';
      const h = document.createElement('h3');
      h.textContent = `${name} · ${m.name} · ${m.view || 'side'} view · ${tl.steps.length} steps, ${tl.total} ms`;
      blk.appendChild(h);
      const head = document.createElement('div'); head.className = 'row';
      head.appendChild(document.createElement('i'));
      for (const v of views) for (const t of ts) { const s = document.createElement('span'); s.textContent = `${v} · ${Math.round(t)} ms`; head.appendChild(s); }
      blk.appendChild(head);
      for (const mode of afterOnly ? ['after'] : ['before', 'after']) {
        GH.figure3d._bakes(mode === 'after');
        const row = document.createElement('div'); row.className = 'row';
        const lab = document.createElement('i'); lab.textContent = mode === 'after' && !GH.figure3d._baked(m) ? 'no bake' : mode; row.appendChild(lab);
        if (mode === 'before' && before[name]) { for (const src of before[name]) { const img = new Image(); img.src = src; row.appendChild(img); } blk.appendChild(row); continue; }
        const srcs = [];
        let ctl = null;
        try {
          ctl = GH.figure3d.mount(stage, m, { dark, mirrored: false, lead: !!m.uni });
          const canvas = ctl.el.querySelector('canvas');
          for (const v of views) {
            // 'default': the camera the app opens the figure with (the family's own, if it has one).
            if (v !== 'default') ctl.setView(v, true);
            for (const t of ts) {
              ctl.seek(t);
              const img = new Image(); img.src = canvas.toDataURL('image/png'); row.appendChild(img); srcs.push(img.src);
            }
          }
        } catch (e) { notes.push(name + ': ' + String(e && e.message || e)); } finally { if (ctl) ctl.destroy(); }
        if (mode === 'before') made[name] = srcs;
        blk.appendChild(row);
      }
      grid.appendChild(blk);
    }
    GH.figure3d._bakes(true);
    await Promise.all([...document.images].map((im) => (im.complete ? null : new Promise((res) => { im.onload = im.onerror = res; }))));
    return { notes, made };
  }, { group, baked, views: VIEWS, afterOnly: AFTER_ONLY, dark, before });
  for (const n of info.notes) console.error('  ' + n);
  for (const [n, srcs] of Object.entries(info.made)) writeFileSync(cacheFile(n), JSON.stringify(srcs));
  const file = `sheet-${String(sheetNo + sheet).padStart(3, '0')}.png`;
  await page.locator('#grid').screenshot({ path: join(out, file) });
  for (const n of group) index[n] = file;
  sheet++;
}
writeFileSync(join(out, 'index.json'), JSON.stringify(index, null, 1));
await browser.close();
server.close();
console.log(`sheets: ${names.length} entries on ${sheet} sheets → ${out}`);
