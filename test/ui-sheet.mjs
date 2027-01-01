// Bottom sheets in Chromium at phone size, with someone five weeks in: where a sheet sits (anchored
// to the bottom edge, full width, square bottom corners, fit sheets as tall as their content, auto
// ones whole at medium when they fit in 86% of the screen, else down to their main button), real
// touch drags on a CPU slowed 4x (a flick up, a slow drag, a flick down, and a scroll that hands over
// to the sheet), what a drag costs (no layout, no style work past the one transform a frame, frame
// times with the settle), how long opening, settling and closing take, sideways gestures, Back, Esc
// and the scrim, focus going in and coming back to what opened it (the page staying where it was),
// the keyboard, reduced motion, Refract staying out of it, the material (Refract's
// thick glass at medium; solid at large, while it moves, and with reduced transparency or increased
// contrast; its silver rim and sheen always, from the first frame of the slide up to the last of the
// slide out), the food Edit sheet's width, the fade under the header once the content is scrolled (on
// solid and frosted glass, over another sheet, with reduced transparency and increased contrast: no
// line where the content meets the header, read from the pixels), the glass holding back the page's
// words (dense enough, a dialog's and a menu's too, and solid at the bottom of the screen, read from
// the pixels), and scrolling a long sheet (frames dropped and the GPU's draw time, traced at 4x CPU).
// Usage: node test/ui-sheet.mjs [--dark] [--width=390] [--cpu=4]
import { createRequire } from 'node:module';
import { check, section, done, serveDist } from './lib.mjs';
import { seedBridge, seedState } from './fixtures.mjs';
import { scrollYard, scrolled, glass, busyness, SLOW, QUIET } from './pace-ui.mjs';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')); }

const dark = process.argv.includes('--dark');
const width = Number((process.argv.find((a) => a.startsWith('--width=')) || '--width=390').split('=')[1]);
const cpu = Number((process.argv.find((a) => a.startsWith('--cpu=')) || '--cpu=4').split('=')[1]); // how much slower the drags' CPU is
const server = await serveDist();
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: dark ? 'dark' : 'light' });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.addInitScript(seedBridge);
await page.goto(server.url);
await page.waitForSelector('.onboard:not([hidden])');
await page.evaluate(seedState);
await page.evaluate(() => {
  const GH = window.GH, S = GH.store.load(), F = GH.food;
  F.setMode(S, 'full');
  F.add(S, GH.brain.dayOf(Date.now(), 4), { name: 'Oatmeal with milk', src: 'quick', portion: '1 bowl', kcal: 320, p: 14, c: 48, f: 8, meal: 'breakfast' }, Date.now());
  GH.store.save(S);
});
await page.reload();
await page.waitForSelector('#screen[data-view="today"] .session');
// The 3D figure warms up a few seconds after launch (heavy on the main thread); measure after it.
await page.waitForFunction(() => window.GH.figure3d, null, { timeout: 20000 }).catch(() => {});
await page.waitForTimeout(1500);
// Notes every move a sheet's panel plays (open, settle or close) and how long it runs.
await page.evaluate(() => {
  window.__moves = [];
  const seen = new WeakSet(), play = Element.prototype.animate;
  Element.prototype.animate = function (keys, o) {
    if (this.classList && this.classList.contains('gh-sheet-panel')) {
      const d = this.closest('dialog');
      window.__moves.push({ kind: d && d.hasAttribute('data-closing') ? 'close' : seen.has(this) ? 'settle' : 'open', ms: Math.round(typeof o === 'number' ? o : (o && o.duration) || 0) });
      seen.add(this);
    }
    return play.call(this, keys, o);
  };
});
const wait = (ms) => page.waitForTimeout(ms);
const cdp = await ctx.newCDPSession(page);
await cdp.send('Performance.enable');
const metrics = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
// (A slowed run, GH_SLOW=1.3, is slowed here: the yardsticks' pages aren't.)
const throttle = (rate) => cdp.send('Emulation.setCPUThrottlingRate', { rate: rate > 1 ? rate * SLOW : rate });

// The top sheet: its size, detent, and where its panel is.
const sheet = () => page.evaluate(() => {
  const d = [...document.querySelectorAll('dialog.gh-sheet[open]')].pop();
  if (!d) return null;
  const p = d.querySelector('.gh-sheet-panel'), b = d.querySelector('.rf-sheet-body');
  const r = p.getBoundingClientRect(), cs = getComputedStyle(p);
  return { size: d.dataset.size, detent: d.dataset.detent, top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), width: Math.round(r.width), height: Math.round(r.height), content: Math.round(b.offsetTop + b.scrollHeight), scroll: Math.round(b.scrollTop), vh: innerHeight, vw: innerWidth, radius: [cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomLeftRadius, cs.borderBottomRightRadius].join(' '), moving: d.hasAttribute('data-moving') };
});
const closeAll = async () => { await page.evaluate(() => window.GH.ui.closeSheets()); await wait(700); };
// Opens a sheet through the app and records what its onClose gets.
const open = async (expr) => {
  await page.evaluate((x) => { window.__closed = []; (0, eval)(x); }, expr); // eslint-disable-line no-eval
  await wait(900);
  return sheet();
};
// An auto sheet too tall to show whole at medium (taller than 86% of the screen, so it has a large
// detent, src/ui/sheet.js): What's new as 1.8.9's notes made it, kept here as they were, since a
// sheet that shows whole has no large detent and the notes in the app get shorter.
const NEWS_ENTRY = {
  version: '1.8.9', title: 'Switches that let go, and a speed test with a finger',
  items: [
    ['wave', 'Every scroll that started on a switch\'s row in Settings took that switch\'s liquid glass on (its own little engine and lens) and never let it go, and the switch counted as still moving. So while Settings was open the app never saw a calm moment: the work it holds back while you touch and scroll (a page redrawn in the background, the 3D figure) waited, then ran all at once after you left. Now a switch takes its glass on only when its knob lifts or moves, and lets it go once it lands.'],
    ['bolt', 'The glass speed test (Settings, About, Scroll diagnostics) has a second half: the phone flicks the page itself with Android\'s own touch events, up and back down Settings in each look of the glass, so each scroll goes the way yours do, through the touch and the fling. The page scrolling by itself, the first half, was smooth in every look on a phone where Liquid stuttered under a finger. It times each flick, notes any moment the page held still and then jumped, and records one more pass for the whole picture. It takes about a minute; leave the screen alone.'],
    ['activity', 'Each gesture in the report now says which glass effects it ran under, so flicks in different looks can be compared in one report.'],
  ],
};
const NEWS = `(() => { const U = window.GH.ui, e = ${JSON.stringify(NEWS_ENTRY)}; return U.sheet({ title: "What's new in " + e.version, size: 'auto', body: '<div class="sheet-pad"><p class="t-title-3">' + U.esc(e.title) + '</p></div>' + U.changesHtml(e) }); })()`;
const act = (name, arg) => `window.GH.ui.act.${name}({ dataset: { arg: ${JSON.stringify(arg == null ? '' : arg)} }, setAttribute() {}, removeAttribute() {}, closest: () => null })`;

// Touches, with their own timeline (8 ms apart), so a flick's speed doesn't depend on how fast the
// test machine delivers them.
let clock = 0;
const touch = (type, x, y, t) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }], timestamp: t });
// A straight drag from (x0, y0) to (x1, y1) over `ms`, optionally held still before letting go. It
// reports the frames drawn while the finger moved, and the layouts and style recalcs (and their time)
// meanwhile; with `settle` (ms), also every frame from the first touch until that long after letting
// go, so the settle is timed too.
async function swipe(x0, y0, x1, y1, ms, { hold = 0, settle = 0 } = {}) {
  clock = Math.max(clock + 0.2, Date.now() / 1000);
  let t = clock;
  await page.evaluate(() => { window.__fr = []; window.__frOn = true; let last = 0; const f = (ts) => { if (!window.__frOn) return; if (last) window.__fr.push(ts - last); last = ts; requestAnimationFrame(f); }; requestAnimationFrame(f); });
  const m0 = await metrics();
  await touch('touchStart', x0, y0, t);
  const n = Math.max(2, Math.round(ms / 8));
  for (let i = 1; i <= n; i++) { t += 0.008; await touch('touchMove', Math.round(x0 + (x1 - x0) * i / n), Math.round(y0 + (y1 - y0) * i / n), t); }
  await wait(50); // the last move's frame
  const m1 = await metrics();
  const frames = await page.evaluate((keep) => { if (!keep) window.__frOn = false; return window.__fr.slice(); }, settle > 0);
  if (hold) { t += hold / 1000; await wait(hold); }
  await touch('touchEnd', x1, y1, t + 0.004);
  clock = t + 0.004;
  let all = frames;
  if (settle) { await wait(settle); all = await page.evaluate(() => { window.__frOn = false; return window.__fr; }); }
  return { frames, all, layout: m1.LayoutCount - m0.LayoutCount, style: m1.RecalcStyleCount - m0.RecalcStyleCount, styleMs: (m1.RecalcStyleDuration - m0.RecalcStyleDuration) * 1000 };
}
const drag = (x, y0, y1, ms, o) => swipe(x, y0, x, y1, ms, o);

section('Where a sheet sits');
let s = await open(NEWS);
check('an auto sheet opens at medium', s && s.size === 'auto' && s.detent === 'medium', s);
check('anchored to the bottom edge, with no gap under it', s && s.bottom >= s.vh - 1, s);
check(`full width at ${width} px`, s && s.left === Math.max(0, Math.round((s.vw - 640) / 2)) && s.width === Math.min(s.vw, 640), s);
check('28 px top corners, square bottom corners', s && s.radius === '28px 28px 0px 0px', s && s.radius);
check('medium shows the content up to 62% of the screen', s && Math.abs((s.vh - s.top) - Math.min(s.content, Math.round(s.vh * 0.62))) <= 2, s);
const inner = await page.evaluate(() => { const d = document.querySelector('dialog.gh-sheet[open]'); const a = document.activeElement; return { managed: d.hasAttribute('data-rf-managed'), glass: d.classList.contains('rf-glass'), backdrop: getComputedStyle(d, '::backdrop').backgroundColor, focus: a && a.className, grabber: !!(a && a.matches('.rf-sheet-grabber')), scrim: !!d.querySelector(':scope > .gh-sheet-scrim') }; });
check('opening focuses the content, never the grabber', /rf-sheet-body/.test(inner.focus || '') && !inner.grabber, inner);
check('Refract doesn\'t manage it, and it isn\'t glass', inner.managed && !inner.glass, inner);
check('its own scrim; the backdrop is see-through', inner.scrim && /rgba\(0, 0, 0, 0\)|transparent/.test(inner.backdrop), inner);
{
  // The material: a layer of Refract's thick glass under the content, with its silver rim (the lit
  // edge) and sheen always. At medium it's frosted (a blur); at large, while the sheet moves, and with
  // reduced transparency or increased contrast, it's solid under them (no blur).
  const mat = () => page.evaluate(() => {
    const d = document.querySelector('dialog.gh-sheet[open]'), g = d && d.querySelector('.gh-sheet-panel > .gh-sheet-glass');
    if (!g) return null;
    const cs = getComputedStyle(g), rim = getComputedStyle(g, '::before'), sheen = getComputedStyle(g, '::after');
    const shown = (p) => p.display !== 'none' && p.visibility !== 'hidden' && p.content !== 'none' && parseFloat(p.opacity) > 0;
    return { thick: g.matches('.rf-glass[data-variant="thick"]'), hidden: g.getAttribute('aria-hidden') === 'true', under: cs.zIndex === '-1' && cs.pointerEvents === 'none', blur: cs.backdropFilter, rim: shown(rim), sheen: shown(sheen), solid: cs.backdropFilter === 'none', opaque: /^rgb\(/.test(cs.backgroundColor), detent: d.dataset.detent };
  });
  const med = await mat();
  check('the material is Refract\'s thick glass, on a layer under the content, hidden from assistive tech', med && med.thick && med.hidden && med.under, med);
  check('at medium it\'s glass: frosted, with the silver rim and the sheen', med && med.detent === 'medium' && /blur/.test(med.blur) && med.rim && med.sheen && !med.solid, med);
  await page.evaluate(() => document.querySelector('dialog.gh-sheet[open]').setAttribute('data-moving', ''));
  const moving = await mat();
  await page.evaluate(() => document.querySelector('dialog.gh-sheet[open]').removeAttribute('data-moving'));
  check('while it moves it\'s solid, and keeps the rim and the sheen', moving && moving.solid && moving.opaque && moving.rim && moving.sheen, moving);
  await page.evaluate(() => window.GH.ui.topSheet().detent('large'));
  await wait(700);
  const large = await mat();
  check('at large it\'s solid, with the rim and the sheen', large && large.detent === 'large' && large.solid && large.opaque && large.rim && large.sheen, large);
  await page.evaluate(() => window.GH.ui.topSheet().detent('medium'));
  await wait(700);
  await page.evaluate(() => document.documentElement.setAttribute('data-rf-transparency', 'reduced'));
  const rt = await mat();
  await page.evaluate(() => document.documentElement.removeAttribute('data-rf-transparency'));
  const theme = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
  await page.evaluate((dk) => document.documentElement.setAttribute('data-theme', dk ? 'dark-contrast' : 'light-contrast'), dark);
  const hc = await mat();
  await page.evaluate((t) => { if (t == null) document.documentElement.removeAttribute('data-theme'); else document.documentElement.setAttribute('data-theme', t); }, theme);
  check('with reduced transparency, and with increased contrast, it\'s solid at medium too', rt && rt.detent === 'medium' && !/blur/.test(rt.blur) && rt.opaque && hc && !/blur/.test(hc.blur) && hc.opaque, { rt, hc });
}
await page.dispatchEvent('dialog.gh-sheet[open] .rf-sheet-header', 'pointerdown', { pointerType: 'mouse', button: 0, clientX: 30, clientY: s.top + 30, isPrimary: true });
check('Refract\'s own drag doesn\'t run on it', await page.evaluate(() => !document.querySelector('dialog.gh-sheet[open]').hasAttribute('data-dragging')));
await page.dispatchEvent('dialog.gh-sheet[open] .rf-sheet-header', 'pointerup', { pointerType: 'mouse', button: 0 });
await closeAll();
{
  // Sizes: content that fits in 86% of the screen shows whole at medium, with no large detent to drag
  // up to (cut at 62%, its last rows or its button sat below the fold, behind a second detent); longer
  // content's medium reaches down to its main button when that's within those 86%.
  const tall = (h, after) => `window.GH.ui.sheet({ title: 'Sizes', size: 'auto', body: '<div class="sheet-pad"><p class="t-body">Most of the screen.</p><div style="height: ${h}px"></div><button class="rf-btn" data-variant="filled" data-size="lg">Save</button><div style="height: ${after}px"></div></div>' })`;
  // How far the main button's bottom is above the system bar.
  const at = () => page.evaluate(() => { const b = document.querySelector('dialog.gh-sheet[open] .rf-btn[data-variant="filled"]').getBoundingClientRect(); const sab = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sab')) || 0; return Math.round(innerHeight - sab - b.bottom); });
  let z = await open(tall(480, 0));
  const fits = z && z.content > Math.round(z.vh * 0.62) + 48 && z.content <= Math.round(z.vh * 0.86);
  await page.evaluate(() => window.GH.ui.topSheet().detent('large'));
  await wait(600);
  const up = await sheet();
  check('content that fits in 86% of the screen shows whole at medium, with nothing to drag up to', fits && z.detent === 'medium' && Math.abs((z.vh - z.top) - z.content) <= 2 && up.top === z.top, { z, up });
  await closeAll();
  z = await open(tall(480, 600));
  const btn = await at();
  await page.evaluate(() => window.GH.ui.topSheet().detent('large'));
  await wait(600);
  const big = await sheet();
  check('a longer one opens at medium down to its main button, and goes on up to large', z && z.detent === 'medium' && z.content > Math.round(z.vh * 0.86) && z.vh - z.top > Math.round(z.vh * 0.62) && btn >= 0 && big.detent === 'large' && big.top < z.top, { z, btn, big });
  await closeAll();
}
{
  // In motion: in every frame of a slide up, a drag down and the slide out, the rim and the sheen are
  // there (1.7.0 brought them in only once the sheet had stopped, and took them away for a drag).
  await page.evaluate(() => {
    window.__mat = []; window.__matOn = true;
    const shown = (p) => p.display !== 'none' && p.visibility !== 'hidden' && parseFloat(p.opacity) > 0;
    const f = () => {
      if (!window.__matOn) return;
      const d = [...document.querySelectorAll('dialog.gh-sheet[open]')].pop(), g = d && d.querySelector('.gh-sheet-panel > .gh-sheet-glass');
      if (g) window.__mat.push({ moving: d.hasAttribute('data-moving') || d.hasAttribute('data-closing'), rim: shown(getComputedStyle(g, '::before')), sheen: shown(getComputedStyle(g, '::after')) });
      requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  });
  const w = await open(NEWS);
  await drag(Math.round(w.width / 2), w.top + 40, w.top + 160, 240, { settle: 700 });
  await page.evaluate(() => window.GH.ui.closeSheets());
  await wait(700);
  const frames = await page.evaluate(() => { window.__matOn = false; return window.__mat; });
  const moving = frames.filter((f) => f.moving);
  check('the silver rim and the sheen are there in every frame of the slide up, a drag and the slide out', moving.length >= 6 && frames.every((f) => f.rim && f.sheen), { frames: frames.length, moving: moving.length, without: frames.filter((f) => !(f.rim && f.sheen)).length });
}
s = await open(act('sciKey'));
check('a fit sheet is as tall as its content', s && s.size === 'fit' && Math.abs(s.height - s.content) <= 1, s);
check('and sits on the bottom edge', s && Math.abs(s.bottom - s.vh) <= 1, s);
await closeAll();
s = await open(act('editName'));
check('so does a one-field one', s && s.size === 'fit' && Math.abs(s.height - s.content) <= 1 && Math.abs(s.bottom - s.vh) <= 1, s);
await closeAll();

// The four drags on fresh sheets: a flick up, a slow drag, a flick down, and scroll then pull. Returns
// where each left the sheet, and what each cost.
async function fourDrags() {
  const r = { cost: [] };
  const measured = (name, x) => r.cost.push(Object.assign(x, { name }));
  await page.evaluate(() => { window.__det = []; window.__haptics.length = 0; if (!window.__detOn) { window.__detOn = true; document.addEventListener('rf-detent', (e) => window.__det.push(e.detail.detent)); } });
  let s = await open(NEWS);
  r.medTop = s.top;
  measured('flick up', await drag(200, s.top + 260, s.top + 150, 64, { settle: 600 })); // on the content
  await wait(500);
  s = r.up = await sheet();
  r.detents = await page.evaluate(() => window.__det.slice());
  r.haptics = await page.evaluate(() => window.__haptics.filter((k) => k === 'detent').length);
  // The header, slowly, most of the way down to medium, held still, then let go.
  measured('slow drag', await drag(200, s.top + 30, s.top + 30 + Math.round((r.medTop - s.top) * 0.7), 700, { hold: 150, settle: 600 }));
  await wait(500);
  s = r.slow = await sheet();
  measured('flick down', await drag(200, s.top + 120, s.top + 250, 64, { settle: 600 })); // from medium
  await wait(500);
  r.down = { sheet: await sheet(), top: await page.evaluate(() => !!window.GH.ui.topSheet()) };
  // A long sheet scrolled a little, then one pull down: the content scrolls back to its top and the
  // sheet takes over from there.
  s = await open('window.__closed = []; window.GH.ui.sheet({ title: "Privacy", size: "full", body: `<div class="sheet-pad">${window.GH.ui.privacyHtml()}</div>`, onClose: (v) => window.__closed.push(v) })');
  await drag(200, 700, 480, 300, { hold: 120 });
  await wait(700);
  r.scrolled = (await sheet()).scroll;
  await page.evaluate(() => { const d = document.querySelector('dialog.gh-sheet[open]'); const b = d.querySelector('.rf-sheet-body'); window.__handover = null; b.addEventListener('scroll', () => { if (b.scrollTop <= 0 && window.__handover == null) window.__handover = d.querySelector('.gh-sheet-panel').getBoundingClientRect().top; }); });
  measured('scroll then pull', await drag(200, 150, Math.min(s.vh - 20, 150 + r.scrolled + 420), 520, { settle: 600 }));
  await wait(500);
  r.pulled = await page.evaluate(() => ({ handover: window.__handover, closed: window.__closed.slice(), open: !!document.querySelector('dialog.gh-sheet[open]') }));
  await closeAll();
  return r;
}
const pct = (list, p) => { const a = list.slice().sort((x, y) => x - y); return a.length ? a[Math.min(a.length - 1, Math.floor(a.length * p))] : 0; };
// A set of drags: every frame from first touch to settled (for frame times), and while fingers moved,
// the frames, layouts and style recalcs (and their time).
const stats = (cost) => {
  const all = cost.flatMap((c) => c.all), moving = cost.reduce((a, c) => a + c.frames.length, 0);
  return { frames: all.length, moving, layouts: cost.reduce((a, c) => a + c.layout, 0), styles: cost.reduce((a, c) => a + c.style, 0), styleMs: cost.reduce((a, c) => a + c.styleMs, 0), p50: pct(all, 0.5), p95: pct(all, 0.95) };
};

section(`Drags on a ${cpu}x slower CPU`);
await throttle(cpu);
const run1 = await fourDrags();
s = run1.up;
check('a flick up on the content opens it to large', s && s.detent === 'large', s);
check('large shows all of it, no empty sheet below', s && Math.abs((s.vh - s.top) - Math.min(s.content, s.height)) <= 2, s);
check('rf-detent tells the page', run1.detents.includes('large'), run1.detents);
check('with the detent haptic', run1.haptics >= 1, run1.haptics);
s = run1.slow;
check('a slow drag down, let go without a flick, settles at medium', s && s.detent === 'medium' && Math.abs(s.top - run1.medTop) <= 2, s);
check('a flick down from medium dismisses it', !run1.down.sheet && !run1.down.top, run1.down);
check('at large the content scrolls', run1.scrolled > 120, run1.scrolled);
check('scroll then pull: the content went back to its top first', run1.pulled.handover != null && run1.pulled.handover < 60, run1.pulled);
check('then the sheet followed and dismissed', !run1.pulled.open && run1.pulled.closed[0] === 'cancel', run1.pulled);

section(`What a drag costs (${cpu}x slower CPU)`);
// Frame times (first touch to settled) depend on the machine as well as the page (the tests may share
// it with other work), so a slow first set of drags is tried again, up to twice, and the best set
// counts. Layout and style work doesn't depend on the machine: every set must be clean.
// A page that never changes, dragged the same way just then (test/pace-ui.mjs), says how long a frame
// takes this machine at best: what it's over 60 a second is allowed for.
const yard = await scrollYard(browser, cpu);
const gapNow = async () => { const g = await yard.frames(); await page.bringToFront(); return Math.max(0, g - 1000 / 60); };
const runs = [run1];
run1.over = await gapNow();
const slowBy = (run) => stats(run.cost).p95 - run.over;
while (slowBy(runs[runs.length - 1]) >= 20 && runs.length < 3) { const r = await fourDrags(); r.over = await gapNow(); runs.push(r); }
await throttle(1);
const ms = (x) => x.toFixed(1);
runs.forEach((run, i) => {
  const set = runs.length > 1 ? `set ${i + 1}, ` : '';
  for (const c of run.cost) console.log(`      ${set}${c.name}: ${c.all.length} frames, p95 ${ms(pct(c.all, 0.95))} ms, ${c.all.filter((x) => x > 20).length} over 20 ms; while the finger moved ${c.frames.length} frames, ${c.layout} layouts, ${c.style} style recalcs (${ms(c.styleMs)} ms)`);
  const t = stats(run.cost);
  console.log(`      ${set}all: ${t.frames} frames, p50 ${ms(t.p50)} ms, p95 ${ms(t.p95)} ms; while fingers moved ${t.moving} frames, ${t.layouts} layouts, ${t.styles} style recalcs, ${(t.styleMs / Math.max(1, t.moving)).toFixed(3)} ms of style work a frame`);
});
const sets = runs.map((run) => stats(run.cost));
check('no layout while dragging', sets.every((t) => t.layouts === 0), sets.map((t) => t.layouts));
// Writing the panel's transform is itself one recalc of that element a frame (so is a running
// animation): anything past that, in number or in time, would be work the drag caused.
check('no style work past the one transform a frame', sets.every((t) => t.styles <= t.moving + 8), sets.map((t) => `${t.styles}/${t.moving}`));
const best = Math.min(...runs.map(slowBy));
check('frame time p95 under 20 ms, settles included (past what a plain page takes just then)', best < 20, runs.map((r) => `${ms(stats(r.cost).p95)}, a plain page ${ms(r.over)} over`).join('; '));
// And that recalc touches only what the drag writes to (the panel and the scrim), never the content
// or the page: a trace of one drag, frame by frame (the frame a move starts in also switches the
// material and pauses animations, a few elements more). The drag ends where its release (480 ms for
// 300 px, a flick) sends the sheet away, and the trace runs on until it has gone, split where the
// finger lifts: read until whenever the trace happened to stop, the release's own frame was
// sometimes in it and sometimes not, and that frame is the one a closing dialog restyles the page in.
s = await open(NEWS);
await page.evaluate(() => window.GH.ui.topSheet().detent('large'));
await wait(700);
s = await sheet();
const pageSize = await page.evaluate(() => document.querySelectorAll('*').length);
await browser.startTracing(page, { categories: ['devtools.timeline', 'disabled-by-default-devtools.timeline'] });
await drag(200, s.top + 30, s.top + 330, 480);
await wait(700);
const traced = JSON.parse((await browser.stopTracing()).toString());
const gone = !(await sheet());
await closeAll();
const restyles = (() => {
  const evs = traced.traceEvents || traced, by = {};
  for (const e of evs) if (e.name === 'UpdateLayoutTree' && e.ph === 'X') (by[`${e.pid}:${e.tid}`] = by[`${e.pid}:${e.tid}`] || []).push(e);
  const [thread, main] = Object.entries(by).sort((a, b) => b[1].length - a[1].length)[0] || ['', []];
  const lift = evs.find((e) => e.name === 'EventDispatch' && `${e.pid}:${e.tid}` === thread && e.args && e.args.data && e.args.data.type === 'touchend');
  const count = (e) => (e.args && e.args.elementCount) || 0;
  main.sort((a, b) => a.ts - b.ts);
  return { lifted: !!lift, drag: main.filter((e) => lift && e.ts < lift.ts).map(count), after: main.filter((e) => lift && e.ts >= lift.ts).map(count) };
})();
console.log(`      a traced drag: ${restyles.drag.length} style recalcs while the finger was down, restyling ${Math.min(...restyles.drag)} to ${Math.max(...restyles.drag)} elements each; ${restyles.after.length} after it lifted, ${restyles.after.join(' ')} (the page has ${pageSize})`);
check('each frame restyles only the panel and the scrim (8 elements at most, 16 as the move starts)', restyles.lifted && restyles.drag.length > 10 && restyles.drag.every((n) => n <= 16) && restyles.drag.filter((n) => n > 8).length <= 2, restyles.drag.join(' '));
// Let go, the sheet closes: Chrome restyles the page once as the dialog shuts (the page behind is no
// longer inert), in the frame the slide out starts, and nothing after that restyles more than the
// few parts that move, the page coming forward again at the end included. (Until 1.16 that last
// frame restyled every element a second time: the root's background, src/styles/sheet.css.)
const big = restyles.after.filter((n) => n > 16);
check(`let go, it closes: the page is restyled once, as the dialog shuts, and never again (${big.join(', ')} elements, pseudo-elements included)`, gone && restyles.after.length > 3 && big.length === 1 && restyles.after.indexOf(big[0]) <= 1, restyles.after.join(' '));

section('Quick, never sluggish');
// Every open, settle and close the sheets played so far (drags included), by how long it ran.
const played = await page.evaluate(() => window.__moves.slice());
const span = (k) => { const d = played.filter((x) => x.kind === k).map((x) => x.ms); return d.length ? `${Math.min(...d)} to ${Math.max(...d)} ms (${d.length})` : 'none'; };
console.log(`      opens ${span('open')}, settles ${span('settle')}, closes ${span('close')}`);
check('opening, settling and closing each take 400 ms or less', played.length > 8 && played.every((x) => x.ms <= 400), played.filter((x) => x.ms > 400));

section('Sideways gestures stay put');
s = await open(act('daysSheet'));
const slider = await page.evaluate(() => { const r = document.querySelector('dialog.gh-sheet[open] #dsMin').getBoundingClientRect(); return { x: Math.round(r.left + 20), y: Math.round(r.top + r.height / 2) }; });
await swipe(slider.x, slider.y, slider.x + 120, slider.y + 4, 240); // along the slider
await wait(700);
const s2 = await sheet();
check('dragging along a slider doesn\'t move the sheet', s2 && s2.top === s.top && s2.detent === s.detent, { before: s, after: s2 });
await drag(slider.x, slider.y, slider.y + 160, 300);
await wait(700);
const s3 = await sheet();
check('nor does a drag that starts on the slider', s3 && s3.top === s.top, { before: s, after: s3 });
const chips = await page.evaluate(() => { const r = document.querySelector('dialog.gh-sheet[open] .ob-chips').getBoundingClientRect(); return { x: Math.round(r.left + 10), y: Math.round(r.top + 18) }; });
await swipe(chips.x, chips.y, chips.x + 200, chips.y + 12, 200);
await wait(700);
const s4 = await sheet();
check('a sideways swipe across the content leaves it where it is', s4 && s4.top === s.top, { before: s, after: s4 });
await closeAll();

section('Back, Esc and the scrim');
await open('window.__closed = []; window.GH.ui.sheet({ title: "Test", size: "auto", body: "<p class=\\"sheet-pad\\">Hello</p>", onClose: (v) => window.__closed.push(v) })');
const back = await page.evaluate(() => new Promise((res) => {
  const d = document.querySelector('dialog.gh-sheet[open]'), p = d.querySelector('.gh-sheet-panel');
  const top0 = p.getBoundingClientRect().top;
  window.__gh.back();
  requestAnimationFrame(() => requestAnimationFrame(() => res({ closed: !d.open, shown: getComputedStyle(d).display !== 'none', sliding: p.getAnimations().some((a) => a.playState === 'running'), top0, top1: p.getBoundingClientRect().top, onClose: window.__closed.slice() })));
}));
check('Back closes the top sheet at once (the page is usable)', back.closed, back);
check('while it slides out', back.shown && back.sliding && back.top1 >= back.top0, back);
await wait(800);
check('then it\'s gone and onClose heard cancel', await page.evaluate(() => !document.querySelector('dialog.gh-sheet') && window.__closed[0] === 'cancel'));
await open('window.__closed = []; window.GH.ui.sheet({ title: "Test", size: "fit", body: "<p class=\\"sheet-pad\\">Hello</p>", onClose: (v) => window.__closed.push(v) })');
await page.keyboard.press('Escape');
const esc = await page.evaluate(() => { const d = document.querySelector('dialog.gh-sheet'); return { closed: d && !d.open, sliding: !!d && d.querySelector('.gh-sheet-panel').getAnimations().length > 0 }; });
await wait(800);
check('Esc slides it out too', esc.closed && esc.sliding && await page.evaluate(() => window.__closed[0] === 'cancel'), esc);
s = await open('window.__closed = []; window.GH.ui.sheet({ title: "Test", size: "fit", body: "<p class=\\"sheet-pad\\">Hello</p>", onClose: (v) => window.__closed.push(v) })');
await page.touchscreen.tap(30, Math.round(s.top / 2));
await wait(800);
check('a tap on the scrim closes it', await page.evaluate(() => !document.querySelector('dialog.gh-sheet[open]') && window.__closed[0] === 'cancel'));
await open('window.__closed = []; window.GH.ui.sheet({ title: "Test", size: "fit", body: "<p class=\\"sheet-pad\\">Hello</p>", onClose: (v) => window.__closed.push(v) })');
await page.click('dialog.gh-sheet[open] [data-sheet-close]');
await wait(800);
check('so does the close button', await page.evaluate(() => !document.querySelector('dialog.gh-sheet[open]') && window.__closed[0] === 'cancel'));
await open('window.__closed = []; window.GH.ui.sheet({ title: "Test", size: "fit", body: "<p class=\\"sheet-pad\\">Hello</p>", onClose: (v) => window.__closed.push(v) }).close("ok")');
check('close(value) reaches onClose as the returnValue', await page.evaluate(() => window.__closed[0] === 'ok'));
// Two sheets: the top one closes, the one under it stays.
await page.evaluate(() => { window.GH.ui.showPrivacySheet(); window.GH.ui.sheet({ title: 'On top', size: 'fit', body: '<p class="sheet-pad">Hi</p>' }); });
await wait(900);
await page.evaluate(() => window.__gh.back());
await wait(800);
const stack = await page.evaluate(() => ({ open: document.querySelectorAll('dialog.gh-sheet[open]').length, top: window.GH.ui.topSheet() && window.GH.ui.topSheet().el.querySelector('.rf-sheet-title').textContent, receded: document.getElementById('app').hasAttribute('data-receded') }));
check('with two open, Back closes the top one only', stack.open === 1 && stack.top === 'Privacy', stack);
check('and a full sheet under it keeps the page set back', stack.receded, stack);
await closeAll();
check('closing it brings the page forward', await page.evaluate(() => !document.getElementById('app').hasAttribute('data-receded') && !document.getElementById('app').hasAttribute('data-sheeted')));
// Focus goes into the sheet and back to what opened it, however it's closed, and the page under it
// stays where it was.
{
  await page.evaluate(() => { window.GH.ui.go('today'); });
  await wait(800);
  // (A move's row, in the workout's exercises, opened on its card.)
  await page.evaluate(() => { document.querySelector('#screen .session .gh-more').open = true; });
  await wait(500);
  await page.evaluate(() => { document.getElementById('screen').scrollTop = 260; });
  await wait(400);
  const opener = '#screen .ex-name[data-act="moveInfo"]';
  const ways = [];
  for (const how of ['close', 'back', 'escape']) {
    await page.focus(opener);
    const top0 = await page.evaluate(() => document.getElementById('screen').scrollTop);
    await page.keyboard.press('Enter');
    await wait(1100);
    const inside = await page.evaluate(() => { const a = document.activeElement; return !!(a && a.closest('dialog.gh-sheet[open]')); });
    if (how === 'close') await page.click('dialog.gh-sheet[open] [data-sheet-close]');
    else if (how === 'back') await page.evaluate(() => window.__gh.back());
    else await page.keyboard.press('Escape');
    await wait(900);
    ways.push(await page.evaluate(([sel, t0, how2, inside2]) => ({ how: how2, inside: inside2, back: document.activeElement === document.querySelector(sel), still: document.getElementById('screen').scrollTop === t0 }), [opener, top0, how, inside]));
  }
  check('focus goes into the sheet, and back to what opened it after the close button, Back and Esc', ways.every((w) => w.inside && w.back), ways);
  check('and the page under it stays where it was', ways.every((w) => w.still), ways);
  await page.evaluate(() => { document.getElementById('screen').scrollTop = 0; });
}

section('The keyboard');
await page.evaluate(() => window.GH.ui.go('food'));
await wait(500);
s = await open(act('foodCreate'));
check('the food Create sheet opens at medium', s && s.detent === 'medium', s);
await page.focus('#cName');
await wait(900);
s = await sheet();
// (Since 1.12 a sheet that fits in 86% of the screen shows whole from the start, so there's no large
// detent to go to until the keyboard comes up below.)
check('focusing a text field keeps all of it in sight: at large, or showing whole', s && (s.detent === 'large' || s.content <= s.vh - s.top + 2), s);
// The Android app's WebView shrinks above the keyboard.
await page.focus('#cFib');
await page.setViewportSize({ width, height: 844 - 330 });
await wait(1000);
const kb = await page.evaluate(() => { const r = document.activeElement.getBoundingClientRect(); const p = document.querySelector('dialog.gh-sheet[open] .gh-sheet-panel').getBoundingClientRect(); return { field: Math.round(r.bottom), fieldTop: Math.round(r.top), vh: innerHeight, panelBottom: Math.round(p.bottom), id: document.activeElement.id }; });
check('with the keyboard up, the sheet sits above it', Math.abs(kb.panelBottom - kb.vh) <= 1, kb);
check('and the field being typed in stays in sight', kb.field <= kb.vh && kb.fieldTop >= 0, kb);
await page.setViewportSize({ width, height: 844 });
await closeAll();
s = await open(`window.GH.ui.sheet({ title: 'Notes', size: 'auto', body: '<div class="sheet-pad"><input class="rf-input" id="tNote" aria-label="Note"><div style="height: 900px"></div></div>' })`);
await page.focus('#tNote');
await wait(900);
const typed = await sheet();
check('a sheet too tall to show whole expands to large as a text field in it is focused', s && s.detent === 'medium' && typed && typed.detent === 'large', { s, typed });
await closeAll();

section('The food Edit sheet');
await page.evaluate(() => { const b = document.querySelector('#screen [data-act="foodEdit"]'); if (b) b.click(); });
await wait(1000);
const edit = await page.evaluate(() => {
  const d = document.querySelector('dialog.gh-sheet[open]');
  if (!d) return null;
  const p = d.querySelector('.gh-sheet-panel').getBoundingClientRect();
  const over = [...d.querySelectorAll('.gh-sheet-panel *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > p.right + 0.5 || r.left < p.left - 0.5); }).map((e) => `${e.tagName}.${e.className}#${e.id}`);
  const seg = d.querySelector('.rf-segmented').getBoundingClientRect(), name = d.querySelector('#qName').closest('.rf-field').getBoundingClientRect();
  const fat = d.querySelector('#qF').closest('.rf-field-control').getBoundingClientRect();
  return { title: d.querySelector('.rf-sheet-title').textContent, over, seg: Math.round(seg.width), name: Math.round(name.width), fatRight: Math.round(fat.right), padRight: Math.round(d.querySelector('.sheet-pad').getBoundingClientRect().right - 16), scrollW: d.querySelector('.rf-sheet-body').scrollWidth - d.querySelector('.rf-sheet-body').clientWidth };
});
check('it opens', edit && edit.title === 'Edit', edit);
check('nothing in it runs past the edge', edit && edit.over.length === 0 && edit.scrollW <= 0, edit);
check('the Fat field ends at the content edge', edit && Math.abs(edit.fatRight - edit.padRight) <= 1, edit);
check('the meal control is full width', edit && Math.abs(edit.seg - edit.name) <= 1, edit);
await closeAll();

section('The fade under the header');
// A long sheet that's solid at full height (Privacy), and the same words in a fit sheet: frosted at
// rest, and too tall for the screen, so it scrolls.
const PRIVACY = 'window.GH.ui.showPrivacySheet()';
const LONG_FIT = 'window.GH.ui.sheet({ title: "Privacy", size: "fit", body: `<div class="sheet-pad">${window.GH.ui.privacyHtml()}</div>` })';
// The top sheet's fade: whether it's on (data-scrolled), the gradient over the top of the content (its
// opacity, whether it's drawn, and its sides), the mask on the content, the glass, and the sheen left
// where the content starts (sheet.js).
const fade = () => page.evaluate(() => {
  const d = [...document.querySelectorAll('dialog.gh-sheet[open]')].pop();
  if (!d) return null;
  const h = d.querySelector('.rf-sheet-header'), b = d.querySelector('.rf-sheet-body'), a = getComputedStyle(h, '::after');
  const mask = (cs) => cs.maskImage || cs.webkitMaskImage || 'none';
  return {
    scrolled: d.hasAttribute('data-scrolled'), scrolling: d.hasAttribute('data-scrolling'), stacked: d.hasAttribute('data-stacked'), detent: d.dataset.detent, top: Math.round(b.scrollTop),
    opacity: Number(a.opacity), gradient: /gradient/.test(a.backgroundImage), sides: /to right/.test(mask(a)), mask: /gradient/.test(mask(getComputedStyle(b))),
    solid: getComputedStyle(d.querySelector('.gh-sheet-glass')).backdropFilter === 'none', sheen: parseFloat(h.style.getPropertyValue('--gh-sheen')),
  };
});
const scrollTo = async (y, settle = 500) => { await page.evaluate((v) => { [...document.querySelectorAll('dialog.gh-sheet[open]')].pop().querySelector('.rf-sheet-body').scrollTop = v; }, y); await wait(settle); };
// Across the header's bottom edge, in a screenshot read in a page of its own: the material 1 to 3 px
// above the edge against the top of the fade, 0.5 to 2 px below it, averaged across the middle half of
// the sheet. Without the fade the content starts right there (a card, a line of text).
const reader = await ctx.newPage();
const seam = async () => {
  const r = await page.evaluate(() => { const d = [...document.querySelectorAll('dialog.gh-sheet[open]')].pop(); const p = d.querySelector('.gh-sheet-panel').getBoundingClientRect(), h = d.querySelector('.rf-sheet-header').getBoundingClientRect(); return { x: p.left + p.width / 4, w: p.width / 2, y: h.bottom }; });
  const png = await page.screenshot({ clip: { x: r.x, y: r.y - 4, width: r.w, height: 8 } });
  const rows = await reader.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    const px = g.getImageData(0, 0, c.width, c.height).data, out = [];
    for (let y = 0; y < c.height; y++) { const sum = [0, 0, 0]; for (let x = 0; x < c.width; x++) for (let k = 0; k < 3; k++) sum[k] += px[(y * c.width + x) * 4 + k]; out.push(sum.map((v) => v / c.width)); }
    return out;
  }, png.toString('base64'));
  const avg = (a, b) => [0, 1, 2].map((k) => rows.slice(a, b).reduce((t, x) => t + x[k], 0) / (b - a));
  const above = avg(2, 6), below = avg(9, 12); // 2 rows a CSS px
  return { above: above.map(Math.round), below: below.map(Math.round), step: Math.max(...[0, 1, 2].map((k) => Math.abs(above[k] - below[k]))) };
};
const theme0 = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
await open(PRIVACY);
let f = await fade();
check('at the top of the content there\'s no fade', f && !f.scrolled && f.opacity === 0 && !f.mask, f);
check('the sheen left where the content starts is worked out, for the fade\'s colour', f && f.sheen > 0 && f.sheen <= 1, f);
// The fade comes and goes with the scroll position crossing 0, never with each frame of a scroll.
await page.evaluate(() => { const d = [...document.querySelectorAll('dialog.gh-sheet[open]')].pop(); window.__flips = []; new MutationObserver((l) => { for (const m of l) window.__flips.push(d.hasAttribute('data-scrolled')); }).observe(d, { attributes: true, attributeFilter: ['data-scrolled'] }); });
for (const dy of [-700, -700, -700]) { await cdp.send('Input.synthesizeScrollGesture', { x: 195, y: 560, xDistance: 0, yDistance: dy, speed: 2400, gestureSourceType: 'mouse' }); await wait(300); }
await wait(300);
const down = await page.evaluate(() => window.__flips.slice());
f = await fade();
check('scrolled, it\'s on: over solid glass a gradient of the glass\'s colour lies over the top of the content', f && f.scrolled && f.top > 1000 && f.solid && f.opacity === 1 && f.gradient && !f.mask, f);
check('it thins out toward the sides, where the glass\'s rim shows', f && f.sides, f);
check('three flings down turned it on once', down.length === 1 && down[0] === true, down);
let sm = await seam();
check(`no line where the content meets the header: the fade starts in the glass's own colour (${sm.step.toFixed(1)} levels)`, sm.step <= 3, sm);
for (const dy of [1200, 1200, 1200]) { await cdp.send('Input.synthesizeScrollGesture', { x: 195, y: 560, xDistance: 0, yDistance: dy, speed: 2400, gestureSourceType: 'mouse' }); await wait(300); }
await wait(300);
f = await fade();
check('back at the top it goes, once', f && f.top === 0 && !f.scrolled && await page.evaluate(() => window.__flips.join() === 'true,false'), { f, flips: await page.evaluate(() => window.__flips) });
await closeAll();
await open(LONG_FIT);
f = await fade();
check('a fit sheet too tall for the screen is frosted at rest', f && !f.solid && f.detent === 'medium', f);
await scrollTo(120, 600);
f = await fade();
check('scrolled and still, over frosted glass the content itself fades (a mask), with no gradient over it', f && f.scrolled && !f.solid && f.mask && !f.gradient, f);
sm = await seam();
check(`no line there either (${sm.step.toFixed(1)} levels)`, sm.step <= 3, sm);
// While it scrolls the glass is solid and the gradient takes over, rather than a mask drawn again
// with every frame of the scroll.
const during = await page.evaluate(async () => {
  const d = [...document.querySelectorAll('dialog.gh-sheet[open]')].pop(), b = d.querySelector('.rf-sheet-body');
  b.scrollTop += 40;
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const a = getComputedStyle(d.querySelector('.rf-sheet-header'), '::after');
  return { scrolling: d.hasAttribute('data-scrolling'), mask: /gradient/.test(getComputedStyle(b).maskImage || ''), gradient: /gradient/.test(a.backgroundImage), opacity: Number(a.opacity) };
});
check('while it scrolls: solid glass, the gradient, no mask', during.scrolling && !during.mask && during.gradient && during.opacity === 1, during);
await wait(500);
await page.evaluate(() => [...document.querySelectorAll('dialog.gh-sheet[open]')].pop().setAttribute('data-moving', ''));
f = await fade();
await page.evaluate(() => [...document.querySelectorAll('dialog.gh-sheet[open]')].pop().removeAttribute('data-moving'));
check('while it moves the glass is solid and the content keeps its mask (the same look there, and a drag restyles nothing more)', f && f.solid && f.mask && !f.gradient, f);
// Over another sheet the glass is solid at every height.
await page.evaluate((x) => (0, eval)(x), LONG_FIT); // eslint-disable-line no-eval
await wait(900);
await scrollTo(120, 600);
f = await fade();
check('over another sheet: solid glass, and the gradient', f && f.stacked && f.solid && f.scrolled && f.gradient && !f.mask, f);
sm = await seam();
check(`no line (${sm.step.toFixed(1)} levels)`, sm.step <= 3, sm);
await closeAll();
for (const [name, on, off] of [
  ['reduced transparency', () => document.documentElement.setAttribute('data-rf-transparency', 'reduced'), () => document.documentElement.removeAttribute('data-rf-transparency')],
  ['increased contrast', ({ dk }) => document.documentElement.setAttribute('data-theme', dk ? 'dark-contrast' : 'light-contrast'), ({ t }) => { if (t == null) document.documentElement.removeAttribute('data-theme'); else document.documentElement.setAttribute('data-theme', t); }],
]) {
  await page.evaluate(on, { dk: dark });
  await open(LONG_FIT);
  await scrollTo(120, 600);
  f = await fade();
  sm = await seam();
  await closeAll();
  await page.evaluate(off, { t: theme0 });
  check(`with ${name}: solid glass, the gradient, no mask, and no line (${sm.step.toFixed(1)} levels)`, f && f.solid && f.scrolled && f.gradient && !f.mask && sm.step <= 3, { f, sm });
}
await open('window.GH.ui.sheet({ title: "Inner", size: "full", body: `<div id="ghInner" style="height:120px;overflow:auto"><div style="height:900px"></div></div>` })');
await page.evaluate(() => { document.getElementById('ghInner').scrollTop = 200; });
await wait(400);
f = await fade();
check('a box that scrolls inside the content leaves it alone', f && !f.scrolled && f.opacity === 0, f);
await closeAll();
section('The glass holds back the page\'s words');
// Words on glass: a sheet at medium, a dialog, a menu and a toast are at 0.9 on Refract's density
// scale (about 93% of the material's fill). And read from the pixels: a sheet over Today (scrolled so
// its words run under the screen's bottom edge), its content an empty block. There, at the bottom
// of the screen, a blur has nothing below it to draw on and fades out, and the page showed through
// sharp. Each pixel's fine detail (against its neighbours' average) is read through the glass and
// with the glass clear; where the page has words (the strongest 3% with the glass clear), what comes
// through is under 1% of it (it was about 7%; the density alone made it about 3%).
{
  const alpha = (c) => { const m = /\/\s*([\d.]+)\)$|rgba\([^)]*,\s*([\d.]+)\)$/.exec(c); return m ? parseFloat(m[1] || m[2]) : 1; };
  await page.evaluate(() => window.GH.ui.go('today'));
  await wait(900);
  // (Today with its exercises opened on the workout's card: long enough to scroll its words under
  // the screen's bottom edge, as the whole page was before 1.16.)
  await page.evaluate(() => { document.querySelector('#screen .session .gh-more').open = true; });
  await wait(500);
  const detail = async (box) => {
    const png = await page.screenshot({ clip: box });
    return reader.evaluate(async (b64) => {
      const img = new Image(); img.src = `data:image/png;base64,${b64}`; await img.decode();
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
      const g = c.getContext('2d'); g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height).data, W = c.width, Hh = c.height, L = new Float32Array(W * Hh);
      for (let i = 0; i < W * Hh; i++) L[i] = 0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2];
      const R = 3, out = [];
      for (let y = R; y < Hh - R; y++) for (let x = R; x < W - R; x++) {
        let s = 0;
        for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) s += L[(y + dy) * W + x + dx];
        out.push(L[y * W + x] - s / 49);
      }
      return out;
    }, png.toString('base64'));
  };
  // How much of the words' detail comes through: the slope of through on clear, where the words are.
  const bleed = (through, clear) => {
    const top = clear.map((v, i) => [Math.abs(v), i]).sort((a, b) => b[0] - a[0]).slice(0, Math.max(50, Math.floor(clear.length * 0.03))).map(([, i]) => i);
    let sxy = 0, sxx = 0;
    for (const i of top) { sxy += through[i] * clear[i]; sxx += clear[i] * clear[i]; }
    return { pct: Math.round((sxy / sxx) * 1000) / 10, words: Math.round(Math.abs(clear[top[top.length - 1]])) };
  };
  const edge = { x: 16, y: 844 - 44, width: width - 32, height: 42 };
  // (Scrolled where words run under that band, not a gap between cards: of a few places, the one
  // with the most detail there.)
  let at = 400, most = -1;
  for (let top = 300; top <= 700; top += 40) {
    await page.evaluate((t) => { document.getElementById('screen').scrollTop = t; }, top);
    await wait(150);
    const d = (await detail(edge)).map(Math.abs).sort((x, y) => y - x);
    if (d[Math.floor(d.length * 0.03)] > most) { most = d[Math.floor(d.length * 0.03)]; at = top; }
  }
  await page.evaluate((t) => { document.getElementById('screen').scrollTop = t; }, at);
  await wait(500);
  await open('window.GH.ui.sheet({ title: "Glass", size: "fit", body: "<div style=\\"height: 560px\\"></div>" })');
  const glass = await page.evaluate(() => { const g = document.querySelector('dialog.gh-sheet[open] .gh-sheet-glass'); return { bg: getComputedStyle(g).backgroundColor, blur: getComputedStyle(g).backdropFilter, detent: document.querySelector('dialog.gh-sheet[open]').dataset.detent }; });
  const through = await detail(edge);
  // The same band with the glass clear: what's under it (the page, dimmed by the scrim).
  await page.evaluate(() => { const g = document.querySelector('dialog.gh-sheet[open] .gh-sheet-glass'); g.style.setProperty('background', 'transparent', 'important'); g.style.setProperty('backdrop-filter', 'none', 'important'); });
  await wait(300);
  const b = bleed(through, await detail(edge));
  await page.evaluate(() => { const g = document.querySelector('dialog.gh-sheet[open] .gh-sheet-glass'); g.style.removeProperty('background'); g.style.removeProperty('backdrop-filter'); });
  check(`a sheet at medium: frosted glass at about 93% of its fill (${alpha(glass.bg)})`, glass.detent === 'medium' && /blur/.test(glass.blur) && alpha(glass.bg) >= 0.9, glass);
  check(`the page's words don't read through it at the bottom of the screen: ${b.pct}% of their detail comes through`, b.words >= 20 && b.pct < 1, b);
  await closeAll();
  await page.evaluate(() => { document.getElementById('screen').scrollTop = 0; });
  await page.evaluate(() => { window.GH.ui.confirm('Train today instead?', 'The next workout moves to today.', 'Train today'); });
  await wait(900);
  const dlg = await page.evaluate(() => getComputedStyle(document.querySelector('dialog.rf-dialog[open]')).backgroundColor);
  await page.keyboard.press('Escape');
  await wait(700);
  await page.evaluate(() => {
    const b = document.createElement('button'); b.id = 'tMenuBtn'; b.textContent = 'Options'; b.style.cssText = 'position:fixed;top:120px;right:20px'; document.body.appendChild(b);
    window.GH.ui.menu(b, [{ act: 'noop', label: 'One' }, { act: 'noop', label: 'Two' }]);
  });
  await wait(900); // (its glass forms)
  const menu = await page.evaluate(() => { const m = document.querySelector('.gh-menu'); const bg = m ? getComputedStyle(m).backgroundColor : ''; window.GH.ui.closeMenu(); setTimeout(() => document.getElementById('tMenuBtn').remove(), 900); return bg; });
  check(`a dialog and a menu: the same density (${alpha(dlg)}, ${alpha(menu)})`, alpha(dlg) >= 0.9 && alpha(menu) >= 0.9, { dlg, menu });
  await wait(900);
}
await reader.close();

section('Scrolling a long sheet (4x slower CPU)');
// Wheel scrolls at a fling's speed inside the content (down, up and down), traced, as
// test/ui-scroll.mjs measures pages: the frames dropped while it scrolls and the GPU's draw time a
// frame (p95), best of two. Each starts scrolled a little and at rest, so the fade is on. Budgets
// (measured here, on a quiet machine, plus about 60%, as ui-scroll's are, and a little more): Privacy
// at full height, solid, drew a frame in 6.8 to 7.2 ms (p95) before the fade (1.10.1) and 7.1 to 7.4
// ms with it, with none dropped; with other suites running alongside, 10.8 to 15 ms. So 14 ms, which
// a blur drawn again under the moving content would still overrun (the fit sheet below, whose glass
// is frosted between scrolls, is at 17 and more); 10% of frames dropped at most. The fit sheet is
// printed, not held to a draw time: its frosted glass is drawn again each time it comes to rest
// between scrolls, which makes its p95 swing from run to run (4 to 15 ms before the fade, 17 to 18
// with it, as the content's mask comes and goes with the glass).
async function sheetScroll(expr) {
  await open(expr);
  await scrollTo(60, 600);
  await throttle(4);
  await glass(page);
  const f = await scrolled(browser, page, cdp, { y: 560, far: 1600 });
  await throttle(1);
  await closeAll();
  // (Held against a page that never changes, scrolled the same way just then: test/pace-ui.mjs.)
  const y = await yard.scroll();
  await page.bringToFront();
  return { frames: f.frames, droppedPct: f.droppedPct, p95: f.drawP95, cost: f.cost / y.cost, busy: busyness(f, y) };
}
for (const [name, expr, budget, was] of [['Privacy, full height', PRIVACY, 14, 1.5], ['the fit sheet, frosted at rest', LONG_FIT, null, 1.23]]) {
  // (Like the drags: a machine busy with other work makes a slow pair, so it gets one more try.)
  const tries = [await sheetScroll(expr), await sheetScroll(expr)];
  if (budget && Math.min(...tries.map((x) => x.p95)) > budget) tries.push(await sheetScroll(expr));
  const b = tries.reduce((m, x) => (x.p95 < m.p95 ? x : m)), cost = Math.min(...tries.map((x) => x.cost));
  console.log(`      ${name}: dropped ${b.droppedPct.toFixed(1)}% of ${b.frames} frames, draw p95 ${b.p95.toFixed(1)} ms, a frame costs ${cost.toFixed(2)} of a plain page's (runs: ${tries.map((x) => `${x.p95.toFixed(1)} ms, ${x.droppedPct.toFixed(1)}%, ${x.cost.toFixed(2)}, the machine ${x.busy.toFixed(1)} times its best`).join('; ')})`);
  check(`${name}: a frame costs no more to draw than it did, and a fifth`, b.frames > 20 && cost > 0 && cost <= was * 1.2, `${cost.toFixed(2)}, was ${was}`);
  // (Frames dropped and how long one takes: when the machine is free to draw them.)
  if (b.busy > QUIET) { console.log(`      (this machine is ${b.busy.toFixed(1)} times its best just now, so the frames' times are printed, not held to)`); continue; }
  check(`${name}: 10% of frames or fewer dropped while it scrolls`, b.frames > 40 && b.droppedPct <= 10, b);
  if (budget) check(`${name}: a frame draws in ${budget} ms or less (p95)`, b.p95 <= budget, b);
}

section('The status bar over a tall sheet');
{
  // The page behind is set back on black: the phone's own icons go light with it, and back.
  const over = () => page.evaluate(() => window.__overDark);
  await page.evaluate(() => { window.__overDark = undefined; });
  await open(PRIVACY);
  check('a sheet at full height turns the status bar\'s icons light', (await over()) === true, await over());
  await closeAll();
  check('and closing it gives them back', (await over()) === false, await over());
}

await yard.close();

section('Reduced motion');
await page.evaluate(() => window.Refract.setMotion('reduced'));
await page.evaluate(() => { window.GH.ui.showWhatsNew(); });
const rm = await page.evaluate(() => { const p = document.querySelector('dialog.gh-sheet[open] .gh-sheet-panel'); return p.getAnimations().map((a) => Object.keys(a.effect.getKeyframes()[0]).filter((k) => !['offset', 'easing', 'composite', 'computedOffset'].includes(k)).join()); });
check('it fades in instead of sliding', rm.length > 0 && rm.every((k) => k === 'opacity'), rm);
await wait(600);
check('and the page isn\'t set back', await page.evaluate(() => !document.getElementById('app').hasAttribute('data-receded')));
await closeAll();
await page.evaluate(() => window.Refract.setMotion('system'));

section('Console');
check('no console errors', errors.length === 0, errors.slice(0, 5).join(' | '));
await browser.close();
await server.close();
done();
