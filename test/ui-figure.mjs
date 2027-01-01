// The exercise figure in the app, in Chromium (SwiftShader): the 3D figure in the player with its
// tempo strip, the move sheet's views, a ladder's rungs, pausing under the how-to sheet, the Settings
// look (3D or simple, skin tone, shirt; its preview kept across a relaunch), the warm-up and frame
// rate, how soon a figure is 3D (warm,
// and on a fresh launch with the stills kept from the one before), losing and handing back the GPU,
// figures that keep moving with reduced motion, a box that's never empty while 3D gets ready (and
// gives up on a stuck GPU), 3D coming back after the phone took the GPU in the background, a chunk
// that fails to load, and the fallback to the flat figure on a phone without WebGL 2.
// Usage: node test/ui-figure.mjs [--dark]
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { root, check, section, done, serveDist } from './lib.mjs';
import { seedBridge, seedState } from './fixtures.mjs';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')); }

const dark = process.argv.includes('--dark');
// --shots saves what each step looks like to build/figure-ui/.
const shotDir = process.argv.includes('--shots') ? join(root, 'build/figure-ui') : null;
if (shotDir) mkdirSync(shotDir, { recursive: true });
const shot = (page, name) => (shotDir ? page.screenshot({ path: join(shotDir, `${name}${dark ? '-dark' : ''}.png`) }) : null);
const server = await serveDist();
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

async function open(noGl, setup) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: dark ? 'dark' : 'light' });
  const page = await ctx.newPage();
  if (setup) await setup(page);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.addInitScript(seedBridge);
  if (noGl) {
    await page.addInitScript(() => {
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { return /webgl/.test(kind) ? null : get.call(this, kind, ...rest); };
    });
  }
  await page.goto(server.url);
  await page.waitForSelector('.onboard:not([hidden])');
  await page.evaluate(seedState);
  await page.reload();
  await page.waitForSelector('#screen[data-view="today"]');
  // The fixture's today is a training day most days; on a light day the page's clock goes back a
  // day at a time until it is one (these tests start workouts). The app saves soon after it starts
  // (a health read), and now and then a reload flushes that save over the fresh seed, so the state
  // seeded for the day before comes back with that day's workout already done: then seed again.
  const session = () => page.$('#screen[data-view="today"] .session');
  const ready = async () => !!(await session()) && page.evaluate(() => { const U = window.GH.ui; return window.GH.brain.todayPlan(U.S, U.today()).type !== 'done'; });
  for (let back = 0, tries = 0; tries < 10 && !(await ready()); tries++) {
    if (!(await session()) && back < 6) await page.clock.setSystemTime(new Date(Date.now() - ++back * 86400000));
    await page.evaluate(seedState);
    await page.reload();
    await page.waitForSelector('#screen[data-view="today"]');
  }
  await page.waitForSelector('#screen[data-view="today"] .session');
  return { ctx, page, errors };
}
// A small copy of a figure (3D canvas pixels or the flat SVG's markup), to tell whether it moves.
const figSig = (page, sel) => page.evaluate((s) => {
  const h = document.querySelector(s);
  const c = h && h.querySelector('.fig3d:not(.fig-pending) canvas');
  if (c) { const x = document.createElement('canvas'); x.width = 48; x.height = 48; const g = x.getContext('2d'); g.drawImage(c, 0, 0, 48, 48); return Array.from(g.getImageData(0, 0, 48, 48).data).join(','); }
  const svg = h && h.querySelector('svg');
  return svg ? svg.innerHTML : null;
}, sel);
const moves = async (page, sel, ms = 700) => { const a = await figSig(page, sel); await page.waitForTimeout(ms); const b = await figSig(page, sel); return !!(a && b && a !== b); };
// Counts animation frames where a figure box shows nothing: neither the flat figure, nor a 3D one
// that has drawn, nor a 3D still standing in for one.
const watchBlank = (page, sel) => page.evaluate((s) => {
  window.__fig = { frames: 0, blank: 0 };
  const tick = () => {
    const h = document.querySelector(s);
    if (h && h.offsetParent) {
      window.__fig.frames++;
      if (!h.querySelector(':scope > svg') && !h.querySelector(':scope > .fig3d[data-ready]:not(.fig-pending)') && !h.querySelector(':scope > .fig-still')) window.__fig.blank++;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}, sel);
const figKind = (page, sel) => page.evaluate((s) => { const h = document.querySelector(s); return !h ? 'none' : h.querySelector('.fig3d:not(.fig-pending) canvas') ? '3d' : h.querySelector('svg') ? 'flat' : 'empty'; }, sel);

section('Player');
let { ctx, page, errors } = await open(false);
await page.click('#float [data-act="startWorkout"]');
await page.waitForSelector('.player .pl-fig');
await page.waitForFunction(() => !!document.querySelector('.player .pl-fig .fig3d:not(.fig-pending) canvas'), null, { timeout: 30000 });
check('the workout shows the 3D figure', await figKind(page, '.player .pl-fig') === '3d');
// The flat figure crossfades out once the 3D one has drawn (a quarter second, given a busy machine).
check('one figure, not two', await page.waitForFunction(() => document.querySelector('.player .pl-fig').children.length === 1, null, { timeout: 6000, polling: 100 }).then(() => true, () => false),
  await page.evaluate(() => { const h = document.querySelector('.player .pl-fig'); return [...h.children].map((e) => `${e.tagName}.${e.getAttribute('class')}${e.dataset && e.dataset.ready ? '[ready]' : ''}`).join(' | ') + ' · animations: ' + h.getAnimations({ subtree: true }).map((a) => `${a.playState}@${Math.round(a.currentTime || 0)}`).join(','); }));
const tempo = await page.evaluate(() => { const t = document.querySelector('.player .fig-tempo'); return t ? t.textContent : ''; });
if (tempo) {
  check('the tempo strip says how long each half takes', /Control \d/.test(tempo) && /Drive \d/.test(tempo), tempo);
  await page.waitForFunction(() => { const t = document.querySelector('.player .fig-tempo'); return t && /^(con|ecc)$/.test(t.dataset.on || ''); }, null, { timeout: 15000 });
  check('and lights up the half the figure is in', true);
} else check('holds have no tempo strip', !!(await page.evaluate(() => document.querySelector('.player .pl-target'))));
const drawn = await page.evaluate(() => { const c = document.querySelector('.player .pl-fig .fig3d:not(.fig-pending) canvas'); const x = document.createElement('canvas'); x.width = c.width; x.height = c.height; const g = x.getContext('2d'); g.drawImage(c, 0, 0); const d = g.getImageData(0, 0, x.width, x.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++; return n / (d.length / 4); });
check('the figure is actually drawn', drawn > 0.02, drawn);
await page.waitForTimeout(1200);
await shot(page, 'player');

section('Move sheet');
// A small copy of the player's figure, to tell whether it's still being drawn.
const sig = () => page.evaluate(() => { const c = document.querySelector('.player .pl-fig .fig3d:not(.fig-pending) canvas'); if (!c) return null; const x = document.createElement('canvas'); x.width = 48; x.height = 48; const g = x.getContext('2d'); g.drawImage(c, 0, 0, 48, 48); return Array.from(g.getImageData(0, 0, 48, 48).data).join(','); });
await page.click('.player [data-act="plHowTo"]');
await page.waitForSelector('dialog[open] .sheet-fig');
await page.waitForFunction(() => !!document.querySelector('dialog[open] .sheet-fig .fig3d:not(.fig-pending) canvas'), null, { timeout: 15000 });
check('the how-to sheet has the 3D figure', true);
// Paused, the figure draws one last frame where it stopped, held back while the sheet is still
// moving (<html data-sheet-moving>, at most 1.5 s): wait for that frame to land before comparing.
await page.waitForFunction(() => !document.documentElement.hasAttribute('data-sheet-moving'), null, { timeout: 5000 }).catch(() => {});
await page.waitForTimeout(1200);
const s1 = await sig(); await page.waitForTimeout(700); const s2 = await sig();
check('the player\'s figure stops while the sheet covers it', s1 && s1 === s2);
check('with Angle, Side and Front views', await page.evaluate(() => document.querySelectorAll('dialog[open] [data-on="figView"] input').length === 3));
await page.evaluate(() => document.querySelector('dialog[open] [data-on="figView"] input[value="side"]').click());
await page.waitForTimeout(900);
await page.evaluate(() => document.querySelector('dialog[open] [data-on="figView"] input[value="front"]').click());
await page.waitForTimeout(900);
check('changing the view works', errors.length === 0, errors.join('\n'));
await shot(page, 'sheet-front');
await page.evaluate(() => window.GH.ui.closeSheets());
await page.waitForTimeout(600);
check('closing the sheet frees its figure', await page.evaluate(() => !document.querySelector('dialog[open] .fig3d')));
const s3 = await sig(); await page.waitForTimeout(700); const s4 = await sig();
check('and the player\'s figure moves again', s3 && s4 && s3 !== s4);
await page.evaluate(() => window.GH.ui.moveSheet('push_std'));
await page.waitForFunction(() => !!document.querySelector('dialog[open] .sheet-fig .fig3d:not(.fig-pending) canvas'), null, { timeout: 15000 });
const strip = await page.evaluate(() => (document.querySelector('dialog[open] .fig-tempo') || {}).textContent || '');
check('rep moves show their tempo', /Control 2 s/.test(strip) && /Drive 1 s/.test(strip), strip);
await page.waitForFunction(() => /^(con|ecc)$/.test((document.querySelector('dialog[open] .fig-tempo') || { dataset: {} }).dataset.on || ''), null, { timeout: 15000 });
check('and light up the half the figure is in', true);
await page.waitForTimeout(700);
await shot(page, 'sheet-pushup');
await page.evaluate(() => window.GH.ui.closeSheets());
await page.waitForTimeout(600);
// A sheet that finishes closing after the next one opened (a slow phone, a quick tap) takes only
// its own figure with it.
const both = await page.evaluate(async () => {
  const U = window.GH.ui;
  const a = U.moveSheet('sq_bw');
  await new Promise((r) => setTimeout(r, 400));
  const b = U.moveSheet('push_std');
  await new Promise((r) => setTimeout(r, 400));
  a.close('cancel');
  await new Promise((r) => setTimeout(r, 800));
  const host = b.el.querySelector('.sheet-fig');
  return { kids: host ? [...host.children].map((e) => e.tagName.toLowerCase()) : null };
});
check('closing one move sheet never empties another', both.kids && both.kids.length >= 1, both);
await page.evaluate(() => window.GH.ui.closeSheets());
await page.waitForTimeout(600);

section('Ladder sheet');
const tempoText = (id) => page.evaluate((i) => { const d = document.createElement('div'); d.innerHTML = window.GH.ui.tempoHtml(window.GH.moves.MOVES[i]); return d.textContent; }, id);
const sheetTempo = () => page.evaluate(() => ({ tempo: [...document.querySelectorAll('dialog[open] .fig-tempo')].map((e) => e.textContent), views: document.querySelectorAll('dialog[open] .fig-view').length }));
await page.evaluate(() => { const b = document.createElement('button'); b.dataset.arg = 'curl'; window.GH.ui.act.ladder(b); });
await page.waitForSelector('dialog[open] [data-act="ladderShow"][data-arg="curl_towel"]');
const rung = async (id) => { await page.evaluate((i) => document.querySelector(`dialog[open] [data-act="ladderShow"][data-arg="${i}"]`).click(), id); await page.waitForTimeout(700); return sheetTempo(); };
let t = await rung('curl_towel');
check('a held rung has no tempo and one view switcher', t.tempo.length === 0 && t.views === 1, JSON.stringify(t));
t = await rung('curl_band');
check('the next rung shows its own tempo, once', t.tempo.length === 1 && t.tempo[0] === await tempoText('curl_band') && t.views === 1, JSON.stringify(t));
t = await rung('curl_slow');
check('a slower rung updates the tempo', t.tempo.length === 1 && t.tempo[0] === await tempoText('curl_slow') && t.tempo[0] !== await tempoText('curl_band'), JSON.stringify(t));
await page.evaluate(() => window.GH.ui.closeSheets());
await page.waitForTimeout(600);

section('Settings, Appearance');
await page.evaluate(() => window.GH.ui.act.plKeep());
await page.waitForTimeout(500);
await page.evaluate(() => window.GH.ui.open('settings', 'look'));
await page.waitForSelector('#screen [data-on="setFigure"]');
check('3D is the default', await page.evaluate(() => document.querySelector('#screen [data-on="setFigure"] input[value="3d"]').checked));
// (Drawn in software GL here: 13 to 16 s on a busy machine, as long as the kept one's wait below.)
await page.waitForSelector('#screen .set-fig img', { timeout: 30000 });
check('a preview shows the figure', true);
const before = await page.evaluate(() => document.querySelector('#screen .set-fig img').src);
await page.click('#screen [data-act="setFigSkin"][data-arg="umber"]');
await page.waitForFunction((b) => { const i = document.querySelector('#screen .set-fig img'); return i && i.src !== b && !i.classList.contains('is-stale'); }, before, { timeout: 8000 }).catch(() => {});
check('picking a skin tone saves it and redraws the preview', await page.evaluate((b) => window.GH.ui.S.profile.prefs.figSkin === 'umber' && document.querySelector('#screen .set-fig img').src !== b && document.querySelector('#screen [data-act="setFigSkin"][data-arg="umber"]').getAttribute('aria-pressed') === 'true', before));
await page.click('#screen [data-act="setFigShirt"][data-arg="#2b8a3e"]');
await page.waitForTimeout(300);
check('and a shirt colour', await page.evaluate(() => window.GH.ui.S.profile.prefs.figShirt === '#2b8a3e'));
await page.evaluate(() => document.querySelector('#screen .set-fig-row').scrollIntoView({ block: 'center' }));
await page.waitForTimeout(300);
await shot(page, 'settings');
check('nothing in the figure rows is cut off', await page.evaluate(() => ![...document.querySelectorAll('#screen .set-fig-row .rf-list-title, #screen .swatches')].some((e) => e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > innerWidth)));
await page.evaluate(() => document.querySelector('#screen [data-on="setFigure"] input[value="flat"]').click());
await page.waitForTimeout(400);
// A removed row fades from where it was before it goes (src/ui/motion.js), later under load.
await page.evaluate(() => window.GH.ui.motion && window.GH.ui.motion.settled());
check('Simple hides the look options', await page.evaluate(() => window.GH.ui.S.profile.prefs.figure === 'flat' && !document.querySelector('#screen .set-fig-row')));
await page.evaluate(() => window.GH.ui.act.back ? window.GH.ui.act.back() : history.back());
await page.waitForTimeout(500);
await page.evaluate(() => window.GH.ui.act.resumeWorkout());
await page.waitForSelector('.player:not([hidden]) .pl-fig');
await page.waitForTimeout(500);
check('with Simple picked, the workout uses the flat figure', await figKind(page, '.player .pl-fig') === 'flat');
check('no console errors', errors.length === 0, errors.join('\n'));
await ctx.close();

section('Settings\' preview, kept');
// The preview is one of the 3D stills kept on the phone (src/ui/stills.js): after a relaunch it's in
// Settings' first render, with no 3D chunk loaded.
({ ctx, page, errors } = await open(false));
await page.evaluate(() => window.GH.ui.open('settings', 'look'));
await page.waitForSelector('#screen .set-fig img:not(.is-stale)', { timeout: 30000 });
await page.evaluate(() => window.GH.ui.stills.flush());
await page.reload();
await page.waitForSelector('#screen[data-view="today"] .session');
await page.evaluate(() => window.GH.ui.stills.load());
// (The week's stills aren't kept here, so the figure warms up after launch to draw them ahead.)
const kept = await page.evaluate(() => {
  const drawn = window.GH.ui.stills._stats().drawn;
  window.GH.ui.open('settings', 'look');
  const i = document.querySelector('#screen .set-fig img');
  return { img: !!i && !i.classList.contains('is-stale') && /^data:image\//.test(i.src), drawn };
});
check('after a relaunch, Settings\' first render has the kept preview, with nothing drawn for it', kept.img && kept.drawn === 0, kept);

section('Stills drawn in idle moments');
// The stills a screen asks for are never drawn while something is in the person's hands (a finger on
// the screen, the page scrolling: src/ui/stills.js), and as soon as nothing is, as many per idle
// moment as fit: with the drawing stood in by one that takes 5 ms (a phone's GPU takes a few frames
// for a still), an idle moment draws several. The ones drawn ahead wait for calm as well (core.js:
// 400 ms after the last input).
const idleDraws = await page.evaluate(async () => {
  const GH = window.GH, U = GH.ui;
  const f = await GH.lazy('figure3d');
  await f.preload();
  let cur = 0, seq = 0;
  const calls = [];
  const ric = window.requestIdleCallback;
  window.requestIdleCallback = (fn, o) => ric((d) => { cur = ++seq; try { fn(d); } finally { cur = 0; } }, o);
  const real = f.stillNow;
  const dot = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
  f.stillNow = (m, o) => { const t = performance.now(); while (performance.now() - t < 5) { /* a still's work */ } calls.push({ at: t, cb: cur, id: m.id, crop: o && o.crop }); return { url: Promise.resolve(dot) }; };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const touch = (type, on) => document.dispatchEvent(new TouchEvent(type, { bubbles: true, touches: on ? [new Touch({ identifier: 1, target: document.body, clientX: 100, clientY: 300 })] : [] }));
  const app = document.getElementById('app');
  // Asked for with a finger on the screen, held for a second; then the page scrolls for half a second.
  touch('touchstart', true);
  const ids = Object.keys(GH.moves.MOVES).slice(0, 24);
  const o = U.stills.look(30);
  const asked = Promise.all(ids.map((id) => new Promise((res) => { const u = U.stills.want(GH.moves.MOVES[id], o, res, { keep: false }); if (u !== null) res(u); })));
  await wait(1000);
  const held = calls.length;
  touch('touchend', false);
  app.setAttribute('data-scrolling', '');
  await wait(500);
  const scrolled = calls.length - held;
  app.removeAttribute('data-scrolling');
  const free = performance.now();
  const got = (await Promise.race([asked, wait(20000).then(() => null)])) || [];
  // Drawn ahead: after calm as well.
  // (Only these moves at this size are counted: what launch itself drew ahead, Plan's size, may still
  // be on its way, and may have one of these moves.)
  const aheadIds = Object.keys(GH.moves.MOVES).slice(24, 30);
  const mine = () => calls.filter((c) => aheadIds.includes(c.id) && c.crop === o.crop && c.at >= moved);
  document.dispatchEvent(new PointerEvent('pointermove', { bubbles: true }));
  const moved = performance.now();
  U.stills.ahead(aheadIds.map((id) => ({ m: GH.moves.MOVES[id], o })));
  for (let i = 0; i < 100 && mine().length < aheadIds.length; i++) await wait(50);
  f.stillNow = real;
  window.requestIdleCallback = ric;
  const per = {};
  for (const c of calls) per[c.cb] = (per[c.cb] || 0) + 1;
  return {
    held, scrolled, n: calls.length, drawn: got.filter(Boolean).length, wait: calls.length > held ? Math.round(calls[held].at - free) : null,
    most: Math.max(0, ...Object.values(per)), moments: Object.keys(per).length, outside: calls.filter((c) => !c.cb).length,
    ahead: mine().length, aheadWait: mine().length ? Math.round(mine()[0].at - moved) : null,
  };
});
check('none while a finger is on the screen, nor while the page scrolls', idleDraws.held === 0 && idleDraws.scrolled === 0, idleDraws);
check(`then at once (${idleDraws.wait} ms after the page is let go), several per idle moment (${idleDraws.n} in ${idleDraws.moments}, at most ${idleDraws.most} in one)`, idleDraws.drawn === 24 && idleDraws.wait != null && idleDraws.wait < 400 && idleDraws.most >= 3 && idleDraws.outside === 0, idleDraws);
check(`the ones drawn ahead wait for calm (${idleDraws.aheadWait} ms after the last input)`, idleDraws.ahead === 6 && idleDraws.aheadWait >= 380, idleDraws);
check('no console errors', errors.length === 0, errors.join('\n'));
await ctx.close();

section('Warm-up and frame rate');
({ ctx, page, errors } = await open(false));
// The stills a screen asks for once the figure is warm: no shader compiles (a wall or a door is a
// transparent material with a program of its own, which the warm-up keeps compiled since 1.8.3), and
// the first costs about what the next does (the warm-up has drawn one out through a 2D canvas: the
// first copy out of the GL canvas was 700 ms in this software-GL set-up, the next 130). Timed without
// the encode, which stillAsync runs off the thread. "The next" is four more, and the slowest of them
// counts: in software GL each still is this machine's CPU doing the GPU's work, and on one that's
// busy a single next still came in anywhere from half to twice its usual time, which failed the
// comparison (or would have passed a slow first one) by luck.
const measure = async () => {
  const f = await window.GH.lazy('figure3d');
  const ok = await f.preload();
  const origs = [];
  let links = 0;
  for (const C of [window.WebGL2RenderingContext, window.WebGLRenderingContext]) { if (!C) continue; const o = C.prototype.linkProgram; origs.push([C, o]); C.prototype.linkProgram = function (p) { links++; return o.call(this, p); }; }
  const enc = HTMLCanvasElement.prototype.toDataURL;
  HTMLCanvasElement.prototype.toDataURL = function () { return 'data:image/webp;base64,x'; };
  const look = { crop: 104, dark: true, skin: 'sand' };
  const time = (id, lk) => { const t0 = performance.now(); const url = f.still(window.GH.moves.MOVES[id], lk); return [Math.round(performance.now() - t0), !!url]; };
  const first = time('push_std', look), second = time('push_std', Object.assign({}, look, { crop: 105 }));
  const next = [second[0]];
  for (const crop of [106, 107, 108]) next.push(time('push_std', Object.assign({}, look, { crop }))[0]);
  const linksFirst = links;
  const wall = time('push_wall', look), door = time('tri_band', look);
  for (const [C, o] of origs) C.prototype.linkProgram = o;
  HTMLCanvasElement.prototype.toDataURL = enc;
  return { ok, first: first[0], second: second[0], next, drawn: first[1] && second[1] && wall[1] && door[1], links: links - linksFirst, linksFirst };
};
const kit = await page.evaluate(measure);
check('with the figure warm, stills of a move at a wall and of one at a door compile no shaders', kit.ok && kit.drawn && kit.links === 0, kit);
// (One slow first still isn't the warm-up's doing: on a busy machine the first takes 350 ms instead of 120
// in a third of fresh pages, whatever the build. A warm-up that didn't pay for the first copy costs every
// page, so it has to be slow in three of them.)
const slow = (k) => k.first > Math.max(...k.next) * 2.5 + 50, tries = [kit];
while (tries.length < 3 && slow(tries[tries.length - 1])) {
  const o = await open();
  tries.push(await o.page.evaluate(measure));
  await o.ctx.close();
}
check(`and the first still costs about what the next ones do (the warm-up drew one): ${tries.map((k) => `${k.first} ms, then ${k.next.join(', ')}`).join('; ')} ms`, !slow(tries[tries.length - 1]), tries);
const warm = await page.evaluate(async () => {
  const f = await window.GH.lazy('figure3d');
  const ok = await f.preload();
  const p0 = f._stats().programs;
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:0;top:0;width:300px;height:300px;z-index:9999';
  document.body.appendChild(host);
  const ctl = f.mount(host, window.GH.moves.MOVES.sq_bw, {});
  await new Promise((r) => setTimeout(r, 400));
  const p1 = f._stats().programs;
  // Count the frames drawn into this figure's canvas.
  const canvas = host.querySelector('canvas');
  const orig = CanvasRenderingContext2D.prototype.drawImage;
  let n = 0;
  CanvasRenderingContext2D.prototype.drawImage = function (...a) { if (this.canvas === canvas) n++; return orig.apply(this, a); };
  const ev = (type, x) => ctl.el.dispatchEvent(new PointerEvent(type, { pointerId: 7, clientX: x, clientY: 150, bubbles: true }));
  ev('pointerdown', 100);
  const t0 = performance.now();
  for (let i = 0; i < 30; i++) { await new Promise((r) => setTimeout(r, 16)); ev('pointermove', 100 + i * 4); }
  const dragMs = performance.now() - t0;
  const duringDrag = n;
  n = 0;
  ev('pointerup', 220);
  await new Promise((r) => setTimeout(r, 1000));
  const held = n;
  CanvasRenderingContext2D.prototype.drawImage = orig;
  ctl.destroy();
  host.remove();
  return { ok, p0, p1, duringDrag, dragMs: Math.round(dragMs), held };
});
check('preload() gets 3D ready', warm.ok, warm);
check('a figure after preload() compiles no new shaders', warm.p0 > 0 && warm.p1 === warm.p0, warm);
check('a drag draws at most 60 frames a second', warm.duringDrag <= Math.ceil(warm.dragMs / 15) + 1, warm);
check('held still after a drag, nothing new is drawn', warm.held <= 2, warm);
check('no console errors', errors.length === 0, errors.join('\n'));
await ctx.close();

section('Load times');
// From opening a move sheet (the call) to its figure box holding a 3D picture: the live figure, or a
// still of its first frame standing in; and to the live figure itself. Frames with nothing in the
// box, once its first figure is in, are counted too. (A kept still goes in with the sheet's first
// frame; a figure to draw right after it, src/ui/sheet.js `later`: the box fades in from nothing.)
const sheetTimes = (page, id) => page.evaluate((mid) => new Promise((res) => {
  const t0 = performance.now();
  const out = { look3d: null, live: null, blank: 0, frames: 0 };
  let seen = false;
  window.GH.ui.moveSheet(mid);
  const tick = () => {
    const h = document.querySelector('dialog[open] .sheet-fig');
    const t = Math.round(performance.now() - t0);
    if (h) {
      const live = h.querySelector(':scope > .fig3d[data-ready]:not(.fig-pending)');
      const still = h.querySelector(':scope > .fig-still');
      const any = !!(live || still || h.querySelector(':scope > svg'));
      seen = seen || any;
      if (seen) out.frames++;
      if (seen && !any) out.blank++;
      if (out.look3d == null && (live || still)) out.look3d = t;
      if (out.live == null && live) { out.live = t; out.liveAt = performance.now(); }
    }
    if (out.live != null || t > 30000) { res(out); return; }
    requestAnimationFrame(tick);
  };
  tick();
}), id);
const keptStill = (page, id) => page.evaluate((mid) => { try { return (JSON.parse(localStorage.getItem('gh.figStills') || '{}').items || []).some((it) => it.k.startsWith(mid + '|')); } catch (e) { return false; } }, id);
({ ctx, page, errors } = await open(false));
// The app starts warming 3D up right after its first paint, in idle moments.
const tWarm = await page.evaluate(() => new Promise((res) => {
  const t0 = performance.now();
  const poll = () => (window.GH.figure3d && window.GH.figure3d._stats().warm ? res(Math.round(performance.now() - t0)) : setTimeout(poll, 50));
  poll();
}));
check(`the app warms 3D up soon after launch, without being asked (${tWarm} ms more here)`, tWarm < 20000, tWarm);
await page.waitForTimeout(600);
// Best of two opens: in software GL a figure's first frame waits on whatever else the GPU thread is
// drawing just then (a profile shows the wait in resizing the shared canvas), now and then for half
// a second, where a phone's GPU takes a few milliseconds. Both times are in the check's name.
// The 150 ms are for everything but the drawing itself. A live figure's frame is drawn in the shared
// GL canvas and copied out into its own (figure3d.js, draw), and by the time it shows it has drawn
// two: one as its box gets its size, one at its first frame. A phone's GPU copies a frame out in a few
// milliseconds; software GL reads it back on the CPU, 30 to 300 ms a frame here depending on what
// else the machine is doing, which alone took the open past 150 ms on a busy one. So each frame's
// copy is timed (the figure's own draws in the sheet), the open's and the ones that follow while the
// figure moves, and the open may take 150 ms plus two frames at the slowest the machine drew one
// just after. With a GPU that's 150 ms and a little; a shader compiled, a part loaded or a draw put
// off at the open still fails it.
await page.evaluate(() => {
  const draw = window.__drawImage = CanvasRenderingContext2D.prototype.drawImage;
  window.__figDraws = []; // [when it started, how long it took]
  CanvasRenderingContext2D.prototype.drawImage = function (...a) {
    const t = performance.now();
    try { return draw.apply(this, a); } finally { if (this.canvas && this.canvas.closest && this.canvas.closest('dialog[open] .sheet-fig')) window.__figDraws.push([t, performance.now() - t]); }
  };
});
let lt = null, budget = 150;
const opens = [];
for (let i = 0; i < 2; i++) {
  await page.evaluate(() => { window.__figDraws.length = 0; });
  lt = await sheetTimes(page, 'push_std');
  await page.waitForTimeout(900);
  const draws = await page.evaluate(() => window.__figDraws.slice());
  await page.evaluate(() => window.GH.ui.closeSheets());
  await page.waitForTimeout(600);
  const first = draws.filter(([t]) => t <= lt.liveAt).map(([, ms]) => Math.round(ms)), after = draws.filter(([t]) => t > lt.liveAt).map(([, ms]) => Math.round(ms));
  const frame = Math.max(0, ...(after.length ? after : first));
  budget = 150 + 2 * frame;
  lt.draws = { first, after };
  opens.push(`${lt.look3d} ms (${first.length} frames drawn by then, a frame taking up to ${frame} ms after)`);
  if (lt.look3d != null && lt.look3d <= budget && first.length <= 2) break;
}
check(`once warm, a move sheet's figure is 3D within 150 ms of opening it, plus the two frames it draws at this machine's speed: ${opens.join(', then ')}`, lt.look3d != null && lt.look3d <= budget && lt.draws.first.length >= 1 && lt.draws.first.length <= 2, Object.assign({ budget }, lt));
await page.evaluate(() => { CanvasRenderingContext2D.prototype.drawImage = window.__drawImage; });
// Stills of today's figures, and of moves opened lately, are drawn in idle time and kept.
await page.evaluate(() => window.GH.ui.figureStills(true));
await page.waitForFunction(() => { try { return (JSON.parse(localStorage.getItem('gh.figStills') || '{}').items || []).some((it) => it.k.startsWith('push_std|')); } catch (e) { return false; } }, null, { timeout: 60000 }).catch(() => {});
check('stills of figures opened lately are kept for the next launch', await keptStill(page, 'push_std'));
await page.waitForTimeout(1500); // written out in an idle moment
// A fresh launch: 3D isn't loaded, let alone warm; the kept still stands in, then the live figure.
await page.reload();
await page.waitForSelector('#screen[data-view="today"] .session');
lt = await sheetTimes(page, 'push_std');
check(`on a fresh launch, a move sheet shows a 3D picture within 300 ms (${lt.look3d} ms)`, lt.look3d != null && lt.look3d <= 300, lt);
check(`and the live 3D figure soon after (${lt.live} ms)`, lt.live != null && lt.live <= 20000, lt);
check('with the box never empty on the way', lt.frames > 2 && lt.blank === 0, lt);
await page.waitForFunction(() => document.querySelector('dialog[open] .sheet-fig').children.length === 1, null, { timeout: 3000 }).catch(() => {});
check('the still crossfades out, leaving one figure', await page.evaluate(() => { const h = document.querySelector('dialog[open] .sheet-fig'); return h.children.length === 1 && !!h.querySelector(':scope > .fig3d[data-ready]'); }));
await page.waitForTimeout(600);
await page.evaluate(() => window.GH.ui.closeSheets());
await page.waitForTimeout(600);
check('no console errors', errors.length === 0, errors.join('\n'));
await ctx.close();

section('Losing and handing back the GPU');
({ ctx, page, errors } = await open(false));
// The app warms up the 3D figure a few seconds after launch; let that finish first (then shorten
// the idle hand-back, for the end of this section: before, it would end the warm-up's warmth).
await page.waitForFunction(() => window.GH.figure3d && window.GH.figure3d._stats().warm, null, { timeout: 30000 }).catch(() => {});
check('the app warms the figure up after launch', await page.evaluate(() => window.GH.figure3d._stats().warm));
await page.evaluate(() => window.GH.lazy('figure3d').then((f) => f._releaseAfter(400)));
await page.click('#float [data-act="startWorkout"]');
await page.waitForFunction(() => !!document.querySelector('.player .pl-fig .fig3d:not(.fig-pending) canvas'), null, { timeout: 30000 });
await page.evaluate(() => window.GH.figure3d._loseContext());
await page.waitForFunction(() => !!document.querySelector('.player .pl-fig svg'), null, { timeout: 8000 }).catch(() => {});
check('a lost GPU swaps the workout to the flat figure', await figKind(page, '.player .pl-fig') === 'flat');
check('nothing of the lost 3D figure is left running', await page.evaluate(() => window.GH.figure3d._stats().live === 0), await page.evaluate(() => window.GH.figure3d._stats()));
await page.evaluate(() => window.GH.ui.act.plKeep());
await page.waitForTimeout(600);
await page.evaluate(() => window.GH.ui.moveSheet('push_std'));
await page.waitForFunction(() => !!document.querySelector('dialog[open] .sheet-fig .fig3d:not(.fig-pending) canvas'), null, { timeout: 15000 }).catch(() => {});
check('after one loss, the next figure is 3D again', await figKind(page, 'dialog[open] .sheet-fig') === '3d');
await page.waitForTimeout(900); // let the sheet finish opening before closing it
await page.evaluate(() => window.GH.ui.closeSheets());
// (A warm-up started again after the loss holds the context until it's done, over 8 s on a busy machine.)
await page.waitForFunction(() => { const s = window.GH.figure3d._stats(); return s.live === 0 && !s.renderer; }, null, { timeout: 40000 }).catch(() => {});
check('with no figure left, the GPU context is handed back', await page.evaluate(() => { const s = window.GH.figure3d._stats(); return s.live === 0 && !s.renderer; }), await page.evaluate(() => JSON.stringify(window.GH.figure3d._stats()) + ' in: ' + [...document.querySelectorAll('.fig3d')].map((e) => e.parentElement.className).join(',')));
await page.evaluate(() => window.GH.ui.moveSheet('sq_bw'));
await page.waitForFunction(() => !!document.querySelector('dialog[open] .sheet-fig .fig3d:not(.fig-pending) canvas'), null, { timeout: 15000 }).catch(() => {});
check('and taken again for the next figure', await figKind(page, 'dialog[open] .sheet-fig') === '3d' && await page.evaluate(() => window.GH.figure3d._stats().renderer));
check('no console errors', errors.length === 0, errors.join('\n'));
await ctx.close();

section('Reduced motion');
({ ctx, page, errors } = await open(false));
await page.emulateMedia({ reducedMotion: 'reduce' });
check('the app sees reduced motion', await page.evaluate(() => window.GH.ui.reduced()));
// The tempo strip's lit half, each time it changes. In software GL a busy GPU slows the frames and
// with them the rep (a frame moves it 100 ms at most), so the strip is watched from the start rather
// than looked at once: it has to light up and follow the rep.
await page.evaluate(() => {
  window.__tempo = [];
  new MutationObserver((rs) => { for (const r of rs) if (r.target.classList.contains('fig-tempo')) window.__tempo.push(r.target.dataset.on || ''); }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['data-on'] });
  window.GH.ui.moveSheet('push_std');
});
await page.waitForFunction(() => !!document.querySelector('dialog[open] .sheet-fig .fig3d:not(.fig-pending) canvas'), null, { timeout: 30000 });
await page.waitForTimeout(900);
check('a rep move keeps moving in 3D', await moves(page, 'dialog[open] .sheet-fig'));
const tempoLit = () => page.evaluate(() => window.__tempo.some((v) => /^(con|ecc)$/.test(v)) && new Set(window.__tempo).size >= 2);
await page.waitForFunction(() => window.__tempo.some((v) => /^(con|ecc)$/.test(v)) && new Set(window.__tempo).size >= 2, null, { timeout: 20000 }).catch(() => {});
check('and its tempo strip still lights up', await tempoLit(), await page.evaluate(() => window.__tempo.join(' > ')));
check('the view switcher is still there', await page.evaluate(() => document.querySelectorAll('dialog[open] [data-on="figView"] input').length === 3));
await page.click('dialog[open] [data-act="figPause"]');
await page.waitForTimeout(600);
check('Pause stops the figure', !(await moves(page, 'dialog[open] .sheet-fig')) && await page.evaluate(() => document.querySelector('dialog[open] [data-act="figPause"]').getAttribute('aria-pressed') === 'true'));
await page.click('dialog[open] [data-act="figPause"]');
await page.waitForTimeout(300);
check('and Play starts it again', await moves(page, 'dialog[open] .sheet-fig'));
await page.waitForTimeout(600);
await page.evaluate(() => window.GH.ui.closeSheets());
await page.waitForTimeout(600);
await page.evaluate(() => { window.GH.ui.S.profile.prefs.figure = 'flat'; });
await page.evaluate(() => window.GH.ui.moveSheet('push_std'));
await page.waitForSelector('dialog[open] .sheet-fig svg');
// Like the 3D one, it holds its pose while the sheet is still moving (<html data-sheet-moving>).
await page.waitForFunction(() => !document.documentElement.hasAttribute('data-sheet-moving'), null, { timeout: 5000 }).catch(() => {});
await page.waitForTimeout(300);
check('the flat figure moves too', await moves(page, 'dialog[open] .sheet-fig'));
check('no console errors', errors.length === 0, errors.join('\n'));
await ctx.close();

section('Never an empty box');
// The 3D chunk arrives late, as on a slow phone's first launch.
({ ctx, page, errors } = await open(false, (pg) => pg.route('**/lazy/figure3d.js', async (route) => { await new Promise((r) => setTimeout(r, 1500)); await route.continue(); })));
await watchBlank(page, '.player .pl-fig');
await page.click('#float [data-act="startWorkout"]');
await page.waitForSelector('.player .pl-fig');
await page.waitForTimeout(200);
check('the flat figure shows straight away', await figKind(page, '.player .pl-fig') === 'flat');
await page.waitForFunction(() => { const h = document.querySelector('.player .pl-fig'); return h && h.children.length === 1 && h.querySelector(':scope > .fig3d[data-ready]:not(.fig-pending)'); }, null, { timeout: 30000 });
const fb = await page.evaluate(() => Object.assign({}, window.__fig, window.GH.figure3d._stats()));
check('then the 3D one takes over', true);
check('and the box was never empty on the way', fb.frames > 10 && fb.blank === 0, fb);
check('one 3D figure is left running', fb.live === 1, fb);
// (The figure goes in right after the sheet's first frame: the first frame with one in the box.)
const warmFirst = await page.evaluate(() => new Promise((res) => {
  window.GH.ui.moveSheet('sq_bw');
  let n = 0;
  const look = () => {
    const h = document.querySelector('dialog[open] .sheet-fig');
    if ((!h || !h.firstElementChild) && ++n < 10) { requestAnimationFrame(look); return; }
    res({ frame: n, ready: !!(h && h.querySelector('.fig3d[data-ready]:not(.fig-pending)')), svg: !!(h && h.querySelector('svg')) });
  };
  requestAnimationFrame(look);
}));
check('once warm, a new figure is 3D from its first frame', warmFirst.frame <= 2 && warmFirst.ready && !warmFirst.svg, warmFirst);
await page.waitForTimeout(900);
await page.evaluate(() => window.GH.ui.closeSheets());
await page.waitForTimeout(600);
check('no console errors', errors.length === 0, errors.join('\n'));

section('A stuck GPU');
await page.evaluate(() => window.GH.figure3d._stall(true));
await page.evaluate(() => window.GH.ui.moveSheet('sq_bw'));
await page.waitForSelector('dialog[open] .sheet-fig svg');
// The 3D figure is mounted beside the flat one (a moment after it shows, on a busy machine) and is
// given 3 s to draw a frame.
const mountedAt = await page.waitForSelector('dialog[open] .sheet-fig > .fig3d', { timeout: 4000 }).then(() => Date.now(), () => 0);
await page.waitForFunction(() => [...document.querySelector('dialog[open] .sheet-fig').children].every((e) => e.tagName.toLowerCase() === 'svg'), null, { timeout: 7000 }).catch(() => {});
const stuck = await page.evaluate(() => ({ kids: [...document.querySelector('dialog[open] .sheet-fig').children].map((e) => e.tagName.toLowerCase()), live: window.GH.figure3d._stats().live }));
stuck.held = mountedAt ? Date.now() - mountedAt : null;
check('after 3 s without a frame, the 3D figure is dropped and the flat one stays', stuck.kids.join() === 'svg' && stuck.live <= 1 && mountedAt > 0 && stuck.held >= 2500, stuck);
check('and it keeps moving', await moves(page, 'dialog[open] .sheet-fig'));
// One that gave up stays flat when it's redrawn (it used to mount another hidden 3D figure each time).
const redrawn = await page.evaluate(async () => {
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:0;top:0;width:160px;height:160px';
  document.body.appendChild(host);
  const ctl = window.GH.ui.figureFor(host, 'sq_bw', null, true);
  await new Promise((r) => setTimeout(r, 3600));
  const liveBefore = window.GH.figure3d._stats().live;
  for (let i = 0; i < 3; i++) { ctl.attach(host); ctl.play(); await new Promise((r) => setTimeout(r, 250)); }
  const out = { pending: !!host.querySelector('.fig-pending'), kids: host.children.length, liveBefore, liveAfter: window.GH.figure3d._stats().live };
  ctl.destroy();
  host.remove();
  return out;
});
check('a figure that gave up stays flat when redrawn', !redrawn.pending && redrawn.kids === 1 && redrawn.liveAfter <= redrawn.liveBefore, redrawn);
await page.evaluate(() => window.GH.figure3d._stall(false));
await page.waitForTimeout(900);
await page.evaluate(() => window.GH.ui.closeSheets());
await page.waitForTimeout(600);
check('no console errors', errors.length === 0, errors.join('\n'));
await ctx.close();

section('GPU taken back in the background');
({ ctx, page, errors } = await open(false));
await page.click('#float [data-act="startWorkout"]');
await page.waitForFunction(() => !!document.querySelector('.player .pl-fig > .fig3d[data-ready]:not(.fig-pending)'), null, { timeout: 30000 });
const lost0 = await page.evaluate(() => window.GH.figure3d._stats().lost);
await page.evaluate(() => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
  document.dispatchEvent(new Event('visibilitychange'));
  if (window.__gh && window.__gh.onPause) window.__gh.onPause();
  window.GH.figure3d._loseContext();
});
await page.waitForFunction(() => !!document.querySelector('.player .pl-fig svg'), null, { timeout: 8000 }).catch(() => {});
check('the figure goes flat', await figKind(page, '.player .pl-fig') === 'flat');
check('a loss in the background doesn\'t count against 3D', await page.evaluate((l) => window.GH.figure3d._stats().lost === l && window.GH.figure3d.supported(), lost0));
await watchBlank(page, '.player .pl-fig');
await page.evaluate(() => {
  delete document.hidden;
  delete document.visibilityState;
  document.dispatchEvent(new Event('visibilitychange'));
  if (window.__gh && window.__gh.onResume) window.__gh.onResume();
});
await page.waitForFunction(() => !!document.querySelector('.player .pl-fig > .fig3d[data-ready]:not(.fig-pending)'), null, { timeout: 20000 }).catch(() => {});
check('back in front, it\'s 3D again', await figKind(page, '.player .pl-fig') === '3d');
const back = await page.evaluate(() => window.__fig);
check('without an empty frame', back.frames > 5 && back.blank === 0, back);
// Phones often report the loss only once the app is back in front. A move sheet (which, unlike the
// player, isn't redrawn by anything else) gets its 3D figure back then too.
await page.evaluate(() => window.GH.ui.act.plKeep());
await page.waitForTimeout(500);
await page.evaluate(() => window.GH.ui.moveSheet('push_std'));
await page.waitForFunction(() => !!document.querySelector('dialog[open] .sheet-fig > .fig3d[data-ready]:not(.fig-pending)'), null, { timeout: 20000 }).catch(() => {});
await page.evaluate(() => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
  document.dispatchEvent(new Event('visibilitychange'));
  delete document.hidden;
  delete document.visibilityState;
  document.dispatchEvent(new Event('visibilitychange'));
  if (window.__gh && window.__gh.onResume) window.__gh.onResume();
  window.GH.figure3d._loseContext();
});
await page.waitForFunction(() => !!document.querySelector('dialog[open] .sheet-fig svg'), null, { timeout: 8000 }).catch(() => {});
check('a loss reported just after coming back goes flat', await figKind(page, 'dialog[open] .sheet-fig') === 'flat');
await page.waitForFunction(() => !!document.querySelector('dialog[open] .sheet-fig > .fig3d[data-ready]:not(.fig-pending)'), null, { timeout: 20000 }).catch(() => {});
check('then 3D again, without another trip to the background', await figKind(page, 'dialog[open] .sheet-fig') === '3d');
await page.evaluate(() => window.GH.ui.closeSheets());
await page.waitForTimeout(600);
check('no console errors', errors.length === 0, errors.join('\n'));
await ctx.close();

section('The 3D chunk fails to load');
({ ctx, page, errors } = await open(false, (pg) => pg.route('**/lazy/figure3d.js', (route) => route.abort())));
await page.click('#float [data-act="startWorkout"]');
await page.waitForSelector('.player .pl-fig svg');
await page.waitForTimeout(1500);
check('the workout shows the flat figure', await figKind(page, '.player .pl-fig') === 'flat');
await page.evaluate(() => window.GH.ui.act.plKeep());
await page.waitForTimeout(500);
await page.unroute('**/lazy/figure3d.js');
await page.evaluate(() => window.GH.ui.moveSheet('push_std'));
await page.waitForFunction(() => !!document.querySelector('dialog[open] .sheet-fig > .fig3d[data-ready]:not(.fig-pending)'), null, { timeout: 20000 }).catch(() => {});
check('once it can load, the next figure is 3D', await figKind(page, 'dialog[open] .sheet-fig') === '3d');
check('only the failed request was reported', errors.every((e) => /Failed to load resource/.test(e)), errors.join('\n'));
await ctx.close();

section('No WebGL');
({ ctx, page, errors } = await open(true));
await page.click('#float [data-act="startWorkout"]');
await page.waitForSelector('.player .pl-fig svg');
await page.waitForTimeout(1500);
check('without WebGL 2 the workout uses the flat figure', await figKind(page, '.player .pl-fig') === 'flat');
await page.evaluate(() => window.GH.ui.act.plKeep());
await page.waitForTimeout(400);
await page.evaluate(() => window.GH.ui.open('settings', 'look'));
await page.waitForSelector('#screen [data-key="figure"]');
check('Settings (Appearance) says 3D isn\'t possible here', await page.evaluate(() => /can't draw 3D/.test(document.querySelector('#screen').textContent) && !document.querySelector('#screen [data-on="setFigure"]')));
check('no console errors', errors.length === 0, errors.join('\n'));
await ctx.close();

await browser.close();
await server.close();
done();
