// The rendered exercise clips in the app (src/engine/figclip.js), in Chromium (SwiftShader), on the small
// copies in test/figure: that a clip looks as its recipe says (tools/blender/compose.mjs) in every theme,
// skin and shirt, and mirrored; that each phase lasts as long as the move says; pausing, turning it into
// the live 3D figure and back, reduced motion, the stills in tiles and how-to, what happens when a clip
// can't play, and that nothing's left running once it's gone.
// Usage: node test/ui-figclip.mjs [--shots]   (saves what it sees to build/figclip-ui/)
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { root, check, section, done, serveDist } from './lib.mjs';
import { seedBridge, seedState } from './fixtures.mjs';
import { compose, lookOf } from '../tools/blender/compose.mjs';
import { demux } from '../src/engine/mp4.js';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')); }

const shotDir = process.argv.includes('--shots') ? join(root, 'build/figclip-ui') : null;
if (shotDir) mkdirSync(shotDir, { recursive: true });
const shot = (page, name) => (shotDir ? page.screenshot({ path: join(shotDir, `${name}.png`) }) : null);
const server = await serveDist({}, { clips: join(root, 'test/figure') });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

async function open({ setup, before, dark = false, reduced = false, scale = 2 } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: scale, isMobile: true, hasTouch: true, colorScheme: dark ? 'dark' : 'light', reducedMotion: reduced ? 'reduce' : 'no-preference' });
  const page = await ctx.newPage(), errors = [], asked = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('request', (r) => asked.push(new URL(r.url()).pathname));
  await page.addInitScript(seedBridge);
  if (setup) await page.addInitScript(setup);
  if (before) await before(page);
  await page.goto(server.url);
  await page.waitForSelector('.onboard:not([hidden])');
  await page.evaluate(seedState);
  await page.reload();
  await page.waitForSelector('#screen[data-view="today"]');
  // (A day with a session: these start workouts. See test/ui-figure.mjs.)
  for (let back = 1, n = 0; n < 10 && !(await page.$('#screen[data-view="today"] .session')); n++, back++) {
    await page.clock.setSystemTime(new Date(Date.now() - back * 86400000));
    await page.evaluate(seedState);
    await page.reload();
    await page.waitForSelector('#screen[data-view="today"]');
  }
  await page.waitForSelector('#screen[data-view="today"] .session');
  return { ctx, page, errors, asked };
}
// A box over the page with a move's clip in it, as the player mounts one (window.ctl is its controller),
// at a clip's own size here unless w and h say otherwise.
const bench = (page, id, o = {}, w = 240, h = 180, kit) => page.evaluate(async ([id, o, w, h, kit]) => {
  const f = await GH.lazy('figclip');
  await f.load();
  let b = document.getElementById('bench');
  if (!b) { b = document.createElement('div'); b.id = 'bench'; document.body.appendChild(b); }
  if (window.ctl) window.ctl.destroy();
  b.textContent = '';
  b.style.cssText = `position:fixed;left:0;top:0;z-index:99999;width:${w}px;height:${h}px;background:${o.dark ? '#17181e' : '#fff'}`;
  const m0 = GH.moves.MOVES[id], m = kit ? Object.assign({}, m0, { equip: m0.equipBy[kit], $tl: undefined, $flat: undefined }) : m0;
  window.seen = [];
  return new Promise((r) => {
    const c = (window.ctl = f.mount(b, m, Object.assign({ onReady: () => r('ready'), onFallback: (x, i) => r(i.reason) }, o)));
    c.onPhase = (p) => window.seen.push([performance.now(), p.ph, p.i]);
    if (!o.held) c.play();
  });
}, [id, o, w, h, kit]);
const whole = (page) => page.waitForFunction(() => { const c = GH.figclip._stats().clips[0]; return c && c.state === 'whole' && c.have === c.of; }, null, { timeout: 30000, polling: 50 }).then(() => true, () => false);
// Its first picture's on the canvas, the clip's own (not the small still that may have held its place).
const drawn = (page) => page.waitForFunction(() => { const c = GH.figclip._stats().clips[0]; return c && c.have > 0 && !c.soft; }, null, { timeout: 20000, polling: 20 }).then(() => page.waitForTimeout(60));
const stat = (page) => page.evaluate(() => GH.figclip._stats().clips[0]);
// What's on its canvas over the card, as the browser lays it: w x h pixels of RGB.
const pixels = async (page) => Buffer.from(await page.evaluate(() => {
  const c = document.querySelector('#bench .fig-clip > canvas'), x = document.createElement('canvas');
  x.width = c.width; x.height = c.height;
  const g = x.getContext('2d');
  g.fillStyle = getComputedStyle(document.getElementById('bench')).backgroundColor; g.fillRect(0, 0, x.width, x.height); g.drawImage(c, 0, 0);
  const d = g.getImageData(0, 0, x.width, x.height).data, o = new Uint8Array((d.length / 4) * 3);
  for (let i = 0, k = 0; i < d.length; i += 4) { o[k++] = d[i]; o[k++] = d[i + 1]; o[k++] = d[i + 2]; }
  return Array.from(o);
}));
// A clip's own picture as it's packed, decoded here apart from the player. which: 'rest' or 'peak'.
const fixture = Object.values(JSON.parse(readFileSync(join(root, 'test/figure/manifest.json'), 'utf8')).clips);
const packed = async (page, name, which) => {
  const c = fixture.find((x) => x.n === name), i = which === 'rest' ? 0 : parseInt(c.f.slice(c.pi * 2, c.pi * 2 + 2), 36), d = demux(new Uint8Array(readFileSync(join(root, 'test/figure', c.c))));
  return Buffer.from(await page.evaluate(async ([file, i, d, desc]) => {
    const all = new Uint8Array(await (await fetch(`media/figure/${file}`)).arrayBuffer()), x = new OffscreenCanvas(d.w, d.h), g = x.getContext('2d');
    const dec = new VideoDecoder({ output: (f) => { if (f.timestamp === i * 1000) g.drawImage(f, 0, 0); f.close(); }, error: () => {} });
    dec.configure({ codec: d.codec, codedWidth: d.w, codedHeight: d.h, description: new Uint8Array(desc) });
    for (const s of d.samples) dec.decode(new EncodedVideoChunk({ type: s.key ? 'key' : 'delta', timestamp: s.i * 1000, data: all.subarray(s.at, s.at + s.size) }));
    await dec.flush(); dec.close();
    const p = g.getImageData(0, 0, d.w, d.h).data, o = [];
    for (let k = 0; k < p.length; k += 4) o.push(p[k], p[k + 1], p[k + 2]);
    return o;
  }, [c.c, i, { ...d, desc: undefined }, Array.from(d.desc)]));
};
// How far two pictures are apart: the mean over all of it, and the part of it that's visibly off.
const apart = (a, b) => { let d = 0, n = 0; for (let i = 0; i < a.length; i++) { const e = Math.abs(a[i] - b[i]); d += e; if (e > 20) n++; } return { mean: d / a.length, off: n / a.length }; };
const flipped = (a, w) => { const o = Buffer.alloc(a.length), h = a.length / 3 / w; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) a.copy(o, (y * w + x) * 3, (y * w + w - 1 - x) * 3, (y * w + w - x) * 3); return o; };

// What the page really holds, counted from outside the player: every WebGL texture's and renderbuffer's
// bytes, contexts, decoders, pictures and object URLs, by what makes and frees them.
const counted = () => {
  const on = (window.held = { gl: new Map(), decoders: 0, frames: 0, bitmaps: 0, urls: 0, most: 0 }), P = WebGL2RenderingContext.prototype;
  const wrap = (o, k, fn) => { const was = o[k]; o[k] = function (...a) { return fn.call(this, was, a); }; };
  wrap(HTMLCanvasElement.prototype, 'getContext', function (f, a) { const g = f.apply(this, a); if (g && a[0] === 'webgl2') { its(g); on.most = Math.max(on.most, [...on.gl.keys()].filter((x) => !x.isContextLost() && !x.getContextAttributes().depth).length); } return g; });
  const px = { 0x822b: 2, 0x8058: 4, 0x881a: 8, 0x8229: 1, 0x81a6: 4, 0x88f0: 4, 0x8cac: 4 }, its = (gl) => on.gl.get(gl) || on.gl.set(gl, { now: new Map(), tex: null, rb: null }).get(gl);
  wrap(P, 'bindTexture', function (f, a) { its(this).tex = a[1]; return f.apply(this, a); });
  wrap(P, 'bindRenderbuffer', function (f, a) { its(this).rb = a[1]; return f.apply(this, a); });
  wrap(P, 'texStorage2D', function (f, a) { let n = 0; for (let l = 0; l < a[1]; l++) n += Math.max(1, a[3] >> l) * Math.max(1, a[4] >> l) * (px[a[2]] || 4); its(this).now.set(its(this).tex, n); return f.apply(this, a); });
  wrap(P, 'texImage2D', function (f, a) { const src = a.length === 6 ? a[5] : null, w = src ? src.displayWidth || src.videoWidth || src.width : a[3], h = src ? src.displayHeight || src.videoHeight || src.height : a[4]; its(this).now.set(its(this).tex, w * h * (px[a[2]] || 4)); return f.apply(this, a); });
  wrap(P, 'renderbufferStorage', function (f, a) { its(this).now.set(its(this).rb, a[2] * a[3] * 4); return f.apply(this, a); });
  wrap(P, 'renderbufferStorageMultisample', function (f, a) { its(this).now.set(its(this).rb, a[1] * a[3] * a[4] * 4); return f.apply(this, a); });
  for (const k of ['deleteTexture', 'deleteRenderbuffer']) wrap(P, k, function (f, a) { its(this).now.delete(a[0]); return f.apply(this, a); });
  const D = window.VideoDecoder;
  if (D) window.VideoDecoder = class extends D { constructor(o) { super({ error: o.error, output: (f) => { on.frames++; const c = f.close.bind(f); let once = false; f.close = () => { if (!once) { once = true; on.frames--; } c(); }; o.output(f); } }); on.decoders++; } close() { on.decoders--; super.close(); } };
  const made = window.createImageBitmap; window.createImageBitmap = (...a) => made(...a).then((b) => { on.bitmaps++; const c = b.close.bind(b); b.close = () => { on.bitmaps--; c(); }; return b; });
  const videos = new Set(); // (a still's URL is its tile's, for as long as the app keeps it)
  wrap(URL, 'createObjectURL', (f, a) => { const u = f.apply(URL, a); if (a[0].type === 'video/mp4') { videos.add(u); on.urls++; } return u; });
  wrap(URL, 'revokeObjectURL', (f, a) => { if (videos.delete(a[0])) on.urls--; return f.apply(URL, a); });
  // (figlook's: the live figure has a context of its own, which it keeps for a few minutes.)
  window.heldNow = () => { const live = [...on.gl].filter(([gl]) => !gl.isContextLost()), three = live.filter(([gl]) => gl.getContextAttributes().depth), sum = (l) => l.reduce((a, [, c]) => a + [...c.now.values()].reduce((x, y) => x + y, 0), 0); return { clips: sum(live.filter((x) => !three.includes(x))), contexts: live.length - three.length, live3d: sum(three), contexts3d: three.length, decoders: on.decoders, frames: on.frames, bitmaps: on.bitmaps, urls: on.urls, most: on.most, canvases: document.querySelectorAll('canvas').length }; };
};
// Today's workout with its moves swapped for ones with a clip here, at its first set, put aside.
const ready = async (page) => {
  await page.click('#float [data-act="startWorkout"]');
  await page.waitForSelector('.player .pl-fig');
  await page.evaluate(() => {
    const U = GH.ui, A = U.S.active, ids = ['sq_split', 'push_std', 'curl_1arm'];
    U.playerBack();
    A.idx = A.steps.findIndex((s) => s.kind === 'set');
    const of = new Map();
    for (const st of A.steps.slice(A.idx)) { if (!st.item || !st.item.moveId) continue; if (!of.has(st.item)) of.set(st.item, ids[of.size % 3]); const id = of.get(st.item), m = GH.moves.MOVES[id]; Object.assign(st.item, { moveId: id, name: m.name, load: null }); if (m.uni) st.side = st.side || 'L'; else delete st.side; }
    U.closeSheets();
  });
  await page.waitForTimeout(500);
};

section('Launch');
// (By the page's own clock: when Today was there to see, and when each file of theirs was asked for.)
let { ctx, page, errors, asked } = await open({ scale: 1, setup: () => { const look = () => { if (document.querySelector('#screen[data-view="today"] .session')) requestAnimationFrame(() => { window.today = performance.now(); }); else requestAnimationFrame(look); }; look(); } });
await page.reload();
await page.waitForFunction(() => window.today && GH.figclip, null, { timeout: 20000 });
await page.waitForTimeout(300);
const early = await page.evaluate(() => ({ today: window.today, files: performance.getEntriesByType('resource').filter((r) => /figclip|media\//.test(r.name)).map((r) => [r.name.replace(/.*\//, ''), r.startTime]) }));
check('nothing of the clips is fetched until the first screen is there', early.files.length > 0 && early.files.every((f) => f[1] > early.today), early);

section('The look');
const LOOKS = [['push_std', 'pushup', {}], ['sq_split', 'split', { skin: 'ebony', shirt: '#c92a2a' }], ['mob_catcow', 'catCow', { skin: 'porcelain', shirt: '#343a40' }], ['curl_1arm', 'curl1', { skin: 'umber', shirt: '#2b8a3e' }], ['wu_legswing', 'legSwing', { skin: 'olive', shirt: '#f1f3f5' }]];
for (const dark of [false, true]) {
  for (const [id, n, look] of LOOKS) {
    await bench(page, id, { dark, held: true, ...look });
    await drawn(page);
    const L = lookOf({ dark, ...look }), st = await stat(page), got = await pixels(page), want = compose(await packed(page, n, 'rest'), 240, 180, L, st.level, false), d = apart(got, want);
    check(`${n}, ${dark ? 'dark' : 'light'}${look.skin ? `, ${look.skin} skin and a ${look.shirt} shirt` : ''}: as its recipe says`, d.mean < 1.2 && d.off < 0.012, d);
  }
}
await shot(page, 'look');
await bench(page, 'push_std', {});
check('every picture of the rep is decoded once, and then the decoder\'s gone', await whole(page) && await page.evaluate(() => GH.figclip._stats().decoders === 0), await page.evaluate(() => GH.figclip._stats()));
await page.evaluate(() => { ctl.pause(); ctl.seek(2000); });
await page.waitForTimeout(100);
const bottom = await packed(page, 'pushup', 'peak');
{
  const st = await stat(page), d = apart(await pixels(page), compose(bottom, 240, 180, lookOf({}), st.level, false));
  check('and the picture at the bottom of a push-up is the video\'s own', st.at === 60 && d.mean < 1.5 && d.off < 0.02, { at: st.at, ...d });
}
await bench(page, 'sq_split', { held: true });
await drawn(page);
const plain = await pixels(page);
await bench(page, 'sq_split', { held: true, mirrored: true });
await drawn(page);
{ const m = await pixels(page), d = apart(m, flipped(plain, 240)), same = apart(m, plain); check('the other side is the same picture, mirrored', d.mean < 0.3 && same.mean > 2, { mirrored: d.mean, same: same.mean }); }
check('a move done with other kit has its own clip', await bench(page, 'abl_kb', { held: true }, 240, 180, 'db') === 'ready' && (await stat(page)).name === 'kbCrunch@db', await stat(page));

section('Tempo');
// From the app's own phase changes, each phase's time over four reps: the middle one, so one that a busy
// machine held up doesn't decide.
const phases = async (id, reps) => {
  await bench(page, id, {});
  await whole(page);
  const steps = await page.evaluate((id) => { const tl = GH.pose.timeline(GH.moves.MOVES[id]); return { total: tl.total, steps: tl.steps.map((s) => [s.ms, s.hold]) }; }, id);
  await page.evaluate(() => { window.seen = []; });
  await page.waitForTimeout(steps.total * reps + 400);
  const seen = await page.evaluate(() => window.seen), took = {};
  for (let k = 1; k < seen.length; k++) (took[`${seen[k - 1][1] === 'hold' ? 'hold' : 'move'}:${seen[k - 1][2]}`] ||= []).push(seen[k][0] - seen[k - 1][0]);
  const mid = (l) => (l && l.length ? l.sort((a, b) => a - b)[l.length >> 1] : NaN);
  return steps.steps.flatMap(([ms, hold], i) => [[ms, mid(took[`move:${i}`])], ...(hold ? [[hold, mid(took[`hold:${i}`])]] : [])]).map(([want, is]) => ({ want, is: Math.round(is) }));
};
for (const [id, what] of [['push_std', 'a push-up'], ['push_slow', 'a slow push-up, on the same clip'], ['push_pause', 'a paused push-up, on the same clip']]) {
  const p = await phases(id, 4);
  check(`${what}: ${p.map((x) => `${x.want} ms took ${x.is}`).join(', ')}`, p.length === 4 && p.every((x) => Math.abs(x.is - x.want) < 70), p);
}
// The seam: from the last picture of a rep to the first is no bigger a change than from any to the next.
await bench(page, 'wu_legswing', {});
await whole(page);
const ring = [];
await page.evaluate(() => ctl.pause());
for (let i = 0; i < 32; i++) { await page.evaluate((t) => ctl.seek(t), (i * 1040) / 32 + 2); await page.waitForTimeout(40); ring.push(await pixels(page)); }
{ const d = ring.map((a, i) => apart(a, ring[(i + 1) % ring.length]).mean); check('a rep runs into the next with no jump', d.at(-1) <= Math.max(...d.slice(0, -1)) * 1.1 && Math.max(...d) > 0.1, d.map((x) => x.toFixed(2)).join(' ')); }

section('Pause');
await bench(page, 'push_std', {});
await whole(page);
await page.waitForTimeout(600);
const p0 = await page.evaluate(() => { ctl.pause(); return ctl.time(); });
await page.waitForTimeout(80);
const a0 = await pixels(page);
await page.waitForTimeout(600);
const p1 = await page.evaluate(() => ctl.time());
check('paused, it stays where it is', p0 > 0 && p1 === p0 && apart(a0, await pixels(page)).mean === 0, { p0, p1 });
const p2 = await page.evaluate(async () => { ctl.play(); await new Promise((r) => setTimeout(r, 300)); return ctl.time(); });
check('and goes on from there', p2 > p0 && p2 < p0 + 500, { p0, p2 });

section('Turned into the live figure, and back');
await bench(page, 'push_std', {}, 360, 270);
await whole(page);
const drag = async (dx, dy = 0) => { await page.mouse.move(180, 130); await page.mouse.down(); await page.mouse.move(180 + dx / 3, 130 + dy / 3, { steps: 3 }); await page.mouse.move(180 + dx, 130 + dy, { steps: 5 }); };
const isLive = (v, ms = 30000) => page.waitForFunction((v) => GH.figclip._stats().clips[0].live === v, v, { timeout: ms, polling: 16 }).then(() => true, () => false);
await drag(4, 60); await page.mouse.up();
await page.waitForTimeout(300);
check('a finger going down the page doesn\'t turn it', !(await stat(page)).live && await page.evaluate(() => !document.querySelector('#bench .fig3d')));
await page.evaluate(() => { window.gaps = 0; window.both = []; window.swap = null; const t = () => { const el = document.querySelector('#bench .fig-clip'); if (!el) return; const c = el.querySelector(':scope > canvas'), l = el.querySelector(':scope > .fig3d'), o = (x) => (x ? Number(getComputedStyle(x).opacity) : 0); window.both.push(Math.max(o(c), o(l))); window.gaps = Math.max(window.gaps, 1 - Math.max(o(c), o(l))); if (!window.swap && GH.figclip._stats().clips[0].live) window.swap = { live: ctl.time(), clip: GH.figclip._stats().clips[0].clock }; requestAnimationFrame(t); }; requestAnimationFrame(t); });
await drag(60);
check('a finger going across it does', await isLive(true));
const swap = await page.evaluate(() => window.swap);
check('from the same moment of the rep', swap.live >= swap.clip && swap.live - swap.clip < 400, swap);
await page.waitForTimeout(3600);
check('it stays as long as it\'s held', (await stat(page)).live);
const turnedTo = await page.evaluate(() => GH.figure3d && document.querySelector('#bench .fig3d canvas') && true);
await page.mouse.up();
const up = Date.now();
check('left alone a few seconds, the clip\'s back', turnedTo && await isLive(false, 12000) && Date.now() - up > 2500, Date.now() - up);
await page.waitForTimeout(500);
check('and the live figure\'s gone', await page.evaluate(() => !document.querySelector('#bench .fig3d') && GH.figure3d._stats().live === 0));
const t3 = await page.evaluate(() => ctl.time());
await page.waitForTimeout(300);
check('with the rep going on', await page.evaluate((t) => ctl.time() > t, t3));
check('at no moment was neither there', await page.evaluate(() => window.both.length > 30 && window.gaps < 0.1), await page.evaluate(() => window.gaps));
await drag(60); await page.mouse.up();
await isLive(true);
await page.waitForTimeout(250);
await page.evaluate(() => { window.clicks = 0; document.getElementById('bench').addEventListener('click', () => { window.clicks++; }); });
await page.mouse.click(180, 130); await page.mouse.click(180, 130);
check('a double tap gives the clip back at once, and isn\'t a tap on the card', await isLive(false, 1500) && await page.evaluate(() => window.clicks === 0), await page.evaluate(() => window.clicks));
await page.waitForTimeout(700);
await page.mouse.click(180, 130);
check('a tap on the clip is', await page.evaluate(() => window.clicks === 1), await page.evaluate(() => window.clicks));
await page.evaluate(() => ctl.setView('side'));
check('Side is the live figure\'s, and stays', await isLive(true, 20000) && (await page.waitForTimeout(4500), (await stat(page)).live));
await page.evaluate(() => ctl.setView('three-quarter'));
check('Angle is the clip\'s', await isLive(false, 6000));
check('no errors', !errors.length, errors.join('\n').slice(0, 600));

section('Nothing left running');
await page.evaluate(() => { ctl.destroy(); window.ctl = null; GH.figclip._look.linger(300); });
await page.waitForTimeout(700);
const left = await page.evaluate(() => Object.assign({}, GH.figclip._stats(), { videos: document.querySelectorAll('video').length, kids: document.getElementById('bench').children.length }));
check('no clip, decoder or GPU context', !left.clips.length && !left.decoders && !left.waiting && !left.users && !left.context && !left.kids && !left.videos, left);
await page.evaluate(() => GH.figclip._look.linger(60000));
const many = await page.evaluate(async () => {
  const f = GH.figclip, on = []; let most = 0;
  for (const id of ['push_std', 'sq_split', 'curl_1arm', 'mob_catcow', 'wu_legswing']) { const d = document.createElement('div'); d.style.cssText = 'width:120px;height:90px'; document.getElementById('bench').appendChild(d); const c = f.mount(d, GH.moves.MOVES[id], {}); c.play(); on.push(c); }
  for (let i = 0; i < 400; i++) { await new Promise((r) => setTimeout(r, 25)); const s = f._stats(); most = Math.max(most, s.decoders); if (s.clips.length === 5 && s.clips.every((c) => c.state === 'whole')) break; }
  const s = f._stats(); for (const c of on) c.destroy();
  return { most, whole: s.clips.filter((c) => c.state === 'whole').length };
});
check('five at once still never have more than two decoders', many.most >= 1 && many.most <= 2 && many.whole === 5, many);
await page.evaluate(() => document.getElementById('bench').remove());

section('In the workout');
await ready(page);
await page.evaluate(() => {
  window.box = { frames: 0, empty: 0, first: null };
  const t = () => { const h = document.querySelector('.player .pl-fig'); if (h && h.offsetParent) { const on = h.querySelector(':scope > .fig-clip[data-ready]:not(.fig-pending), :scope > svg, :scope > .fig-still img'); if (on && !window.box.first) window.box.first = on.tagName.toLowerCase() === 'svg' ? 'flat' : 'clip'; if (window.box.first) { window.box.frames++; if (!on) window.box.empty++; } } requestAnimationFrame(t); };
  requestAnimationFrame(t);
  GH.ui.act.resumeWorkout();
});
const inPlayer = await page.waitForFunction(() => !!document.querySelector('.player .pl-fig > .fig-clip:not(.fig-pending)'), null, { timeout: 20000 }).then(() => true, () => false);
check('a set of a move with a clip shows it', inPlayer, await page.evaluate(() => document.querySelector('.player .pl-fig').innerHTML.slice(0, 200)));
await page.waitForFunction(() => /^(con|ecc)$/.test((document.querySelector('.player .fig-tempo') || { dataset: {} }).dataset.on || ''), null, { timeout: 15000 }).catch(() => {});
check('its tempo strip lights up with it', await page.evaluate(() => /^(con|ecc)$/.test(document.querySelector('.player .fig-tempo').dataset.on || '')));
await page.waitForTimeout(1500);
check('and its box is never empty once there\'s a figure in it', await page.evaluate(() => window.box.frames > 5 && window.box.empty === 0), await page.evaluate(() => window.box));
await shot(page, 'player');
const clock = () => page.evaluate(() => GH.figclip._stats().clips.map((c) => c.clock));
await page.click('.player [data-act="plHowTo"]');
await page.waitForFunction(() => GH.figclip._stats().clips.length === 2 && document.querySelector('dialog[open] .sheet-fig .fig-clip:not(.fig-pending)'), null, { timeout: 20000 }).catch(() => {});
await page.waitForTimeout(1200);
{ const a = await clock(); await page.waitForTimeout(500); const b = await clock(); check('under its how-to it waits, and the sheet\'s own moves', a.length === 2 && a[0] === b[0] && b[1] > a[1], { a, b }); }
check('its steps have the render\'s pictures', await page.waitForFunction(() => [...document.querySelectorAll('dialog[open] .how-pic')].length === 3 && [...document.querySelectorAll('dialog[open] .how-pic')].every((h) => h.querySelector('img')), null, { timeout: 15000 }).then(() => true, () => false));
await shot(page, 'howto');
await page.evaluate(() => GH.ui.closeSheets());
await page.waitForTimeout(700);
{ const a = await clock(); await page.waitForTimeout(500); const b = await clock(); check('closed, the sheet\'s is gone and the workout\'s goes on', a.length === 1 && b[0] > a[0], { a, b }); }
await page.evaluate(() => GH.ui.act.plKeep && GH.ui.act.plKeep());
await page.waitForTimeout(800);
check('put aside, it stops', await (async () => { const a = await clock(); await page.waitForTimeout(400); const b = await clock(); return JSON.stringify(a) === JSON.stringify(b); })());
check('no errors', !errors.length, errors.join('\n').slice(0, 600));
await ctx.close();

section('Pictures');
({ ctx, page, errors, asked } = await open());
const tiles = await page.evaluate(async () => {
  const U = GH.ui, lazy = GH.lazy; let three = false;
  GH.lazy = (n) => { if (n === 'figure3d') { three = true; return Promise.reject(new Error('not here')); } return lazy(n); };
  const look = (x) => Object.assign(U.stills.look(96), x), got = {}, one = (k, id, o) => new Promise((r) => { const u = U.stills.want(GH.moves.MOVES[id], o, (v) => r(v)); if (u !== null) r(u); }).then(async (u) => { if (!u) { got[k] = null; return; } const i = new Image(); i.src = u; await i.decode(); const b = await createImageBitmap(i), c = new OffscreenCanvas(b.width, b.height), g = c.getContext('2d'); g.drawImage(b, 0, 0); const d = g.getImageData(0, 0, b.width, b.height).data; let n = 0, red = 0, blue = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) { n++; if (d[i] > d[i + 2] + 60) red++; if (d[i + 2] > d[i] + 60) blue++; } got[k] = { w: b.width, on: n / (d.length / 4), red: red / n, blue: blue / n }; });
  const t0 = performance.now();
  await Promise.all([one('plain', 'push_std', look({})), one('red', 'push_std', look({ shirt: '#e03131' })), one('split', 'sq_split', look({})), one('curl', 'curl_1arm', look({}))].map((p) => Promise.race([p, new Promise((r) => setTimeout(r, 15000))])));
  GH.lazy = lazy;
  return { got, ms: Math.round(performance.now() - t0), stats: U.stills._stats() };
});
check(`a tile's picture is cut from the render, with no 3D figure (${tiles.ms} ms for four)`, ['plain', 'red', 'split', 'curl'].every((k) => tiles.got[k] && tiles.got[k].w === 192 && tiles.got[k].on > 0.05), tiles);
check('in the shirt picked in Settings', tiles.got.plain && tiles.got.plain.blue > 0.15 && tiles.got.red.red > tiles.got.plain.red + 0.15 && tiles.got.red.blue < 0.05, tiles.got);
await page.evaluate(() => GH.ui.stills.flush());
await page.reload();
await page.waitForSelector('#screen[data-view="today"]');
check('and kept for the next launch', await page.evaluate(async () => { await GH.ui.stills.load(); const U = GH.ui; return !!U.stills.url(U.stills.key(GH.moves.MOVES.sq_split, U.stills.look(96))); }));
await ctx.close();

section('Reduced motion');
({ ctx, page, errors, asked } = await open({ reduced: true }));
await page.evaluate(() => GH.ui.moveSheet('push_std'));
await page.waitForFunction(() => !!document.querySelector('dialog[open] .sheet-fig > .fig-clip:not(.fig-pending)'), null, { timeout: 20000 }).catch(() => {});
await page.waitForTimeout(600);
const r0 = await stat(page);
await page.waitForTimeout(500);
const r1 = await stat(page);
check('the clip holds its key pose', r0 && r0.still && r0.clock === 2000 && r1.clock === r0.clock && r1.have <= 1, { r0, r1 });
check('its button says Play', await page.evaluate(() => document.querySelector('dialog[open] .fig-pause').textContent === 'Play'));
await page.evaluate(() => document.querySelector('dialog[open] .fig-pause').click());
await page.waitForTimeout(1500);
const r2 = await stat(page);
check('and plays it', !r2.still && r2.clock > r0.clock && await page.evaluate(() => document.querySelector('dialog[open] .fig-pause').textContent === 'Pause'), r2);
await page.evaluate(() => document.querySelector('dialog[open] .fig-pause').click());
await page.waitForTimeout(100);
const r3 = await stat(page);
await page.waitForTimeout(400);
check('Pause stops it again', (await stat(page)).clock === r3.clock);
await ctx.close();

section('The first rep');
// A decoder that gives a picture every 70 ms, slower than the push-up needs them on its way down.
({ ctx, page, errors, asked } = await open({ scale: 1, setup: () => {
  const C = window.VideoDecoder;
  window.VideoDecoder = class extends C {
    constructor(o) { const q = []; super({ error: o.error, output: (f) => q.push(f) }); this.q = q; this.t = setInterval(() => { const f = q.shift(); if (f) o.output(f); }, 70); }
    async flush() { await super.flush(); while (this.q.length) await new Promise((r) => setTimeout(r, 20)); }
    close() { clearInterval(this.t); for (const f of this.q.splice(0)) f.close(); super.close(); }
  };
} }));
await bench(page, 'push_std', {});
// The live figure's warm-up is asked for right in the middle of it; each of its steps, as it runs.
const slowly = await page.evaluate(async () => {
  const f = GH.figclip, was = f.between, steps = [], seen = [], t0 = performance.now(), at = () => { const s = f._stats().clips[0]; return [s.state, GH.figclip._stats().decoders, ctl.phase().ph]; };
  f.between = (fn, d) => (was ? was((...a) => { steps.push(at()); fn(...a); }, d) : fn(d));
  GH.lazy('figure3d').then((x) => x.preload());
  let began = 0;
  while (performance.now() - t0 < 30000 && !(window.seen.length > 8 && steps.length > 5)) { await new Promise((r) => requestAnimationFrame(r)); const s = f._stats().clips[0]; if (s.clock > 0) { began = began || performance.now(); seen.push(s.behind); } }
  f.between = was;
  return { held: Math.round(began - t0), behind: Math.max(...seen), steps, phases: window.seen.slice(1, 5).map((e, i) => [i ? window.seen[i][1] : 'ecc', Math.round(e[0] - (i ? window.seen[i][0] : began))]) };
});
check(`with its pictures slow to come, it holds the starting pose (${slowly.held} ms) till they'll keep ahead of it`, slowly.held > 800 && slowly.held < 6000 && slowly.behind === 0, { ...slowly, steps: slowly.steps.length });
check('and that first rep takes as long as any other', slowly.phases.every(([, ms], i) => Math.abs(ms - [2000, 250, 1000, 300][i]) < 170), slowly.phases);
check('the live figure only warms up once its pictures are in, and while it holds a position', slowly.steps.length > 5 && slowly.steps.every(([state, decoders, ph]) => state === 'whole' && !decoders && ph === 'hold'), slowly.steps);
await ctx.close();

section('Away and back');
({ ctx, page, errors, asked } = await open({ scale: 1 }));
// The app going to the background and coming back, as the page is told of it.
const away = (v) => page.evaluate((v) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => v }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (v ? 'hidden' : 'visible') }); document.dispatchEvent(new Event('visibilitychange')); }, v);
const plays = async () => { const a = await stat(page); for (let i = 0; i < 100; i++) { await page.waitForTimeout(100); const b = await stat(page); if (a && b && b.state === 'whole' && b.have === b.of && b.clock > a.clock + 300 && !b.live) return true; } return false; };
await bench(page, 'push_std', {});
await whole(page);
await page.waitForTimeout(500);
await away(true);
await page.waitForTimeout(100);
const gone0 = await stat(page);
await page.waitForTimeout(1500);
const gone1 = await stat(page);
await away(false);
check('away in the middle of a rep it waits, and goes on from there', gone1.clock === gone0.clock && await plays() && (await stat(page)).clock < gone0.clock + 12000, { gone0, gone1 });
// Halfway through decoding: the file's given to it a little at a time, so there is a halfway.
await page.evaluate(() => { const real = VideoDecoder.prototype.decode; window.slow = true; VideoDecoder.prototype.decode = function (c) { if (window.slow && c.timestamp > 700000) return; real.call(this, c); }; });
await bench(page, 'sq_split', {});
await page.waitForFunction(() => { const c = GH.figclip._stats().clips[0]; return c.have > 2 && c.state === 'loading'; }, null, { timeout: 10000 }).catch(() => {});
const half = await stat(page);
await away(true);
await page.waitForTimeout(200);
const none = await page.evaluate(() => GH.figclip._stats().decoders);
await page.evaluate(() => { window.slow = false; });
await away(false);
check('away in the middle of decoding, its decoder\'s closed; back, the rest is decoded and it plays', half.state === 'loading' && half.have < half.of && none === 0 && await plays(), { half, none, now: await stat(page) });
// A decoder the phone takes back.
await page.evaluate(() => { const C = VideoDecoder; let n = 0; window.VideoDecoder = class extends C { constructor(o) { let k = 0; super({ error: o.error, output: (f) => { if (n === 0 && ++k === 6) { n++; f.close(); this.close(); o.error(new DOMException('Codec reclaimed', 'QuotaExceededError')); return; } o.output(f); } }); } }; });
await bench(page, 'curl_1arm', {});
check('a decoder taken back is opened again', await plays(), await stat(page));
// The GPU's context lost, at each of those moments.
const seen0 = await page.evaluate(() => { window.made0 = GH.figclip._stats().made; GH.figclip._look.lose(); return ctl.time(); });
check('the GPU taken back in the middle of a rep: the clip plays on', await plays() && await page.evaluate((t) => ctl.time() > t && GH.figclip._stats().made === window.made0 + 1, seen0), await page.evaluate(() => GH.figclip._stats()));
await bench(page, 'mob_catcow', {});
await page.evaluate(() => GH.figclip._look.lose());
check('and in the middle of decoding', await plays(), await page.evaluate(() => GH.figclip._stats()));
await away(true);
await page.evaluate(() => GH.figclip._look.lose());
await page.waitForTimeout(300);
await away(false);
check('and while it was away', await plays(), await page.evaluate(() => GH.figclip._stats()));
await shot(page, 'after-loss');
await page.evaluate(() => { ctl.destroy(); window.ctl = null; document.getElementById('bench').remove(); });
check('the workout\'s own too, and it stays the clip', await (async () => {
  await ready(page);
  await page.evaluate(() => GH.ui.act.resumeWorkout());
  await page.waitForFunction(() => document.querySelector('.player .pl-fig > .fig-clip:not(.fig-pending)') && GH.figclip._stats().clips[0].state === 'whole', null, { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(300);
  await away(true); await page.evaluate(() => GH.figclip._look.lose()); await page.waitForTimeout(200); await away(false);
  return await plays() && page.evaluate(() => document.querySelector('.player .pl-fig').children.length === 1 && !!document.querySelector('.player .pl-fig > .fig-clip'));
})(), await page.evaluate(() => GH.figclip._stats()));
await ctx.close();

section('Memory');
({ ctx, page, errors, asked } = await open({ setup: counted }));
await ready(page);
const settle = () => page.evaluate(async () => { for (let i = 0; i < 400; i++) { await new Promise((r) => setTimeout(r, 25)); const s = GH.figclip._stats(); if (!s.decoders && !s.waiting && s.clips.every((c) => c.state === 'whole')) break; } await new Promise((r) => setTimeout(r, 450)); });
const held = async () => { await settle(); return page.evaluate(() => window.heldNow()); };
const clip = () => page.waitForFunction(() => { const c = GH.figclip && GH.figclip._stats().clips; return c && c.length && c[c.length - 1].have > 0; }, null, { timeout: 20000, polling: 16 });
const openIt = async () => { await page.evaluate(() => GH.ui.act.resumeWorkout()); await clip(); }, shut = async () => { await page.evaluate(() => { GH.ui.act.plKeep(); }); await page.waitForTimeout(450); };
// Once round each of them first, and the live figure's own warm-up over, so what loads once has.
await openIt(); await settle();
await page.click('.player [data-act="plHowTo"]'); await page.waitForTimeout(1500); await page.evaluate(() => GH.ui.closeSheets()); await page.waitForTimeout(600);
await page.evaluate(async () => { const f = await GH.lazy('figure3d'); await f.preload(); });
await page.waitForTimeout(500);
const in0 = await held();
for (let i = 0; i < 30; i++) { await page.evaluate(() => GH.ui.act.plHowTo()); await page.waitForTimeout(i % 3 ? 120 : 700); await page.evaluate(() => GH.ui.closeSheets()); await page.waitForTimeout(350); }
const in1 = await held();
check(`a how-to opened and closed 30 times gives back all it took (${(in1.clips / 1e6).toFixed(1)} MB of pictures, as before)`, in1.clips === in0.clips && in1.contexts === 1 && in1.live3d === in0.live3d && in1.contexts3d <= 1 && !in1.decoders && !in1.frames && !in1.bitmaps && in1.urls <= in0.urls && in1.canvases === in0.canvases, { in0, in1 });
// Another exercise, 30 times, some before the last one's pictures are all in.
await page.evaluate(() => { const A = GH.ui.S.active, seen = new Set(); window.at = A.steps.map((s, i) => [s, i]).filter(([s]) => s.item && s.kind === 'set' && ['sq_split', 'push_std', 'curl_1arm'].includes(s.item.moveId) && !seen.has(s.item.moveId) && seen.add(s.item.moveId)).map(([, i]) => i); });
const first = await page.evaluate(() => window.at.length);
for (let i = 1; i <= first * 10; i++) { await page.evaluate((i) => { GH.ui.S.active.idx = window.at[i % window.at.length]; GH.ui.act.plCancelTimer(); }, i); await page.waitForTimeout(i % 4 ? 150 : 900); }
await page.waitForTimeout(600);
const in2 = await held();
check(`nor does changing exercise ${first * 10} times leave anything (${first} moves in turn)`, first === 3 && in2.clips === in0.clips && in2.contexts === 1 && !in2.decoders && !in2.frames && !in2.bitmaps && in2.urls <= in0.urls && in2.canvases === in0.canvases, { in0, in2 });
await page.evaluate(() => GH.figclip._look.linger(100)); // (a context each time, then, as if a minute passed between)
await shut();
// (Put away, Today draws its own pictures, and the GPU's given back after them: 15 s at most.)
const given = async () => { await page.waitForFunction(() => { const h = window.heldNow(); return !h.contexts && !h.decoders && !h.bitmaps; }, null, { timeout: 15000, polling: 100 }).catch(() => {}); return page.evaluate(() => window.heldNow()); };
const out0 = await given();
for (let i = 0; i < 30; i++) { await page.evaluate(() => GH.ui.act.resumeWorkout()); await page.waitForTimeout(i % 3 ? 150 : 800); await shut(); }
const out1 = await given();
check('nor does opening and closing the workout 30 times', out1.clips === 0 && out1.contexts === 0 && out1.contexts3d <= 1 && out1.live3d === out0.live3d && !out1.decoders && !out1.frames && !out1.bitmaps && out1.urls <= out0.urls && out1.canvases === out0.canvases, { out0, out1 });
check('each time in a GPU context of its own, given back before the next', out1.most === 1 && await page.evaluate(() => GH.figclip._stats().made > 20), { out1, made: await page.evaluate(() => GH.figclip._stats().made) });
await page.evaluate(() => GH.ui.act.plCancel());
const end = await given();
check('and the workout over, nothing\'s held at all', end.clips === 0 && end.contexts === 0 && !end.decoders && !end.frames && !end.bitmaps, end);
await ctx.close();

section('The longest reps');
// 143 different pictures (openBook, toeTap, deadBug): a push-up's here, over and over to that many.
({ ctx, page, errors, asked } = await open({ scale: 3, setup: counted, before: (page) => page.route('**/media/figure/manifest.json', async (r) => { const m = JSON.parse(readFileSync(join(root, 'test/figure/manifest.json'), 'utf8')), c = Object.values(m.clips).find((x) => x.n === 'pushup'); m.w *= 4; m.h *= 4; c.f += Array.from({ length: 84 }, (_, i) => (59 + i).toString(36).padStart(2, '0')).join(''); await r.fulfill({ json: m }); }) }));
await bench(page, 'push_std', { held: true }, 358, 276);
const long = await stat(page);
check(`143 pictures are kept at ${Math.round(long.scale * 100)}% of their size, within the limit`, long.of === 143 && long.bytes <= 112e6 && long.scale > 0.6, long);
await ctx.close();

section('When a clip can\'t play');
const figure = (page) => page.evaluate(() => { const h = document.querySelector('dialog[open] .sheet-fig'); return !h ? 'none' : h.querySelector(':scope > .fig-clip:not(.fig-pending)') ? 'clip' : h.querySelector(':scope > .fig3d:not(.fig-pending):not(.fig-still) canvas') ? 'live' : h.querySelector(':scope > svg') ? 'flat' : 'empty'; });
const sheet = async (page, id, want, ms = 40000) => {
  await page.evaluate((id) => { GH.ui.moveSheet(id); }, id);
  for (const t0 = Date.now(); Date.now() - t0 < ms && (await figure(page)) !== want;) await page.waitForTimeout(100);
  const is = await figure(page);
  await page.evaluate(() => GH.ui.closeSheets());
  await page.waitForTimeout(500);
  return is;
};
({ ctx, page, errors, asked } = await open({ setup: () => { Object.assign(VideoDecoder.prototype, { decode() {}, flush: () => new Promise(() => {}) }); } }));
await page.evaluate(async () => { (await GH.lazy('figclip'))._quiet(1200); });
await bench(page, 'push_std', {});
check('a decoder that never answers gives way to the <video>', await whole(page) && (await stat(page)).have === (await stat(page)).of, await stat(page));
await page.evaluate(() => { ctl.destroy(); window.ctl = null; document.getElementById('bench').remove(); HTMLVideoElement.prototype.requestVideoFrameCallback = () => 0; });
check('and if that never does, the live figure', await sheet(page, 'sq_split', 'live') === 'live', await page.evaluate(() => GH.figclip._stats()));
await ctx.close();
({ ctx, page, errors, asked } = await open({ setup: () => { delete window.VideoDecoder; } }));
await bench(page, 'push_std', {});
check('with no WebCodecs, a <video> out of sight gives the same pictures', await whole(page) && await page.evaluate(() => GH.figclip._stats().decoders === 0 && !document.querySelector('video')), await stat(page));
await page.evaluate(() => { ctl.pause(); ctl.seek(2000); });
await page.waitForTimeout(150);
{
  const st = await stat(page), c = apart(await pixels(page), compose(bottom, 240, 180, lookOf({}), st.level, false));
  check('in the same places', st.at === 60 && c.mean < 2, { at: st.at, ...c });
}
await page.evaluate(() => { ctl.destroy(); window.ctl = null; document.getElementById('bench').remove(); });
check('a move with no clip is the live figure', await sheet(page, 'sq_bw', 'live') === 'live');
await ctx.close();
({ ctx, page, errors, asked } = await open({}));
await page.route('**/media/figure/pushup.mp4', (r) => r.fulfill({ status: 200, contentType: 'video/mp4', body: Buffer.alloc(4000, 7) }));
check('a broken file: the live figure', await sheet(page, 'push_std', 'live') === 'live');
await page.route('**/media/figure/split*', (r) => r.fulfill({ status: 404, body: '' }));
check('a missing one too', await sheet(page, 'sq_split', 'live') === 'live');
check('and the others still play', await sheet(page, 'curl_1arm', 'clip') === 'clip');
check('nothing of those is left running', await page.evaluate(() => { const s = GH.figclip._stats(); return !s.clips.length && !s.decoders && !s.users; }), await page.evaluate(() => GH.figclip._stats()));
await ctx.close();
({ ctx, page, errors, asked } = await open({ setup: () => { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { return /webgl/.test(kind) ? null : get.call(this, kind, ...rest); }; } }));
check('a phone with no WebGL: the picture drawn flat', await sheet(page, 'push_std', 'flat', 8000) === 'flat');
await ctx.close();

await browser.close();
await server.close();
done();
