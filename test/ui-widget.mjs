// Home-screen widgets, the page's side, in Chromium at phone size with someone five weeks in and a
// stand-in for the Android app (test/fixtures.mjs, plus the widget methods below): the part that
// works out what the widgets show loads a moment after launch and hands a snapshot over, once; a
// change is handed over a few seconds later, and at once as the app is left; nothing goes when
// nothing changed (a relaunch, food logged); Settings has a Widgets page (the look, which changes
// the widgets at once, and Add where the home screen can be asked, with the way by hand anywhere
// else); a widget's tap opens Today or today's workout (while the app runs, and the one it was
// started from); Reset everything forgets what they showed; and a plain browser has none of it.
// Usage: node test/ui-widget.mjs [--dark]
import { createRequire } from 'node:module';
import { check, section, done, serveDist } from './lib.mjs';
import { seedBridge, seedState } from './fixtures.mjs';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')); }

const dark = process.argv.includes('--dark');
const browser = await chromium.launch();
const server = await serveDist();
const errors = [];

// The Android app's widget methods: what the page hands over collects in __widget.snapshots (null
// for one forgotten), the widgets asked for in __widget.pins. A test sets __widget.pin (whether the
// home screen can be asked), __widget.tap (the tap the app was started from) and __widget.key (the
// key of the snapshot Android already has).
function widgetBridge() {
  // (sessionStorage carries the key Android would have kept over a relaunch of the page.)
  let kept = null;
  try { kept = JSON.parse(sessionStorage.getItem('widget-kept') || 'null'); } catch (e) { kept = null; }
  const w = window.__widget = Object.assign({ snapshots: [], pins: [], pin: true, placed: { next: 0, week: 0 }, tap: '', key: '' }, kept || {}, window.__widget || {});
  Object.assign(window.AndroidBridge, {
    widgetSnapshot: (json) => { if (!json) { w.snapshots.push(null); w.key = ''; return true; } const s = JSON.parse(json); w.snapshots.push(s); w.key = s.key; return true; },
    widgetState: () => JSON.stringify({ pin: w.pin, next: w.placed.next, week: w.placed.week, key: w.key }),
    widgetPin: (kind) => { w.pins.push(kind); if (!w.pin) return false; w.placed[kind]++; return true; },
    widgetTap: () => { const t = w.tap; w.tap = ''; return t; },
  });
}

// A page with someone five weeks in, on Monday Oct 19 at 8:10 am (a workout day). o.widget: the
// Android side's state before the app starts; o.browser: a bridge without the widget methods;
// o.noHealth: no Health Connect on this phone (the stand-in's readings are made from the time the
// page loads, so a second launch would read them a few seconds apart); o.width: the screen's.
async function open(o = {}) {
  const ctx = await browser.newContext({ viewport: { width: o.width || 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: dark ? 'dark' : 'light' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.clock.install({ time: new Date('2026-10-19T08:10:00') });
  if (o.widget) await page.addInitScript((w) => { window.__widget = w; }, o.widget);
  await page.addInitScript(seedBridge);
  if (!o.browser) await page.addInitScript(widgetBridge);
  if (o.noHealth) await page.addInitScript(() => { window.AndroidBridge.hcStatus = () => 'unavailable'; });
  await page.goto(server.url);
  await page.waitForSelector('.onboard:not([hidden])');
  await page.evaluate(seedState);
  await page.reload();
  await page.waitForSelector('#screen[data-view="today"] .session');
  const settle = async (ms = 700) => { await page.clock.runFor(ms); await page.waitForTimeout(Math.min(ms, 400)); };
  const ev = (fn, arg) => page.evaluate(fn, arg);
  // The part is in (a moment after launch), and what it had to hand over is.
  const ready = async () => {
    await settle(1500);
    await page.waitForFunction(() => window.GH && window.GH.widget);
    for (let i = 0; i < 12; i++) await settle(500);
  };
  return { ctx, page, settle, ev, ready };
}
const snaps = (ev) => ev(() => window.__widget.snapshots);
const visibility = (ev, v) => ev((state) => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => state === 'hidden' });
  document.dispatchEvent(new Event('visibilitychange'));
}, v);
// Today's workout done, as the player leaves it.
const doWorkout = (ev) => ev(() => {
  const U = window.GH.ui, B = window.GH.brain, S = U.S, day = U.today();
  B.startWorkout(S, day, { now: Date.now() });
  for (let g = 0; S.active && S.active.idx < S.active.steps.length && g < 800; g++) {
    const st = S.active.steps[S.active.idx];
    B.completeStep(S, st.kind === 'test' ? { value: 12 } : {});
    if (st.askRir) B.setRir(S, st.item, '12');
  }
  B.finishWorkout(S, { rating: 'right', now: Date.now() + 24 * 60000 });
  U.save(true);
  U.render();
});

/* ------------------------------------------------------------------ the hand-off */
section('A moment after launch');
{
  const { ctx, page, settle, ev, ready } = await open();
  const early = await ev(() => ({ part: !!window.GH.widget, sent: window.__widget.snapshots.length }));
  check('nothing at launch itself: the part isn\'t in the page, and nothing is handed over yet', !early.part && early.sent === 0, early);
  await ready();
  const list = await snaps(ev);
  const s = list[0] || {};
  const card = await ev(() => ({ title: document.querySelector('#screen .session h2').textContent.trim(), day: window.GH.ui.today(), ui: !!window.GH.widgetUi }));
  check('then one snapshot: a plan, from today, 14 days', list.length === 1 && s.v === 1 && s.state === 'ok' && s.from === card.day && s.days.length === 14 && s.look === 'frosted', { n: list.length, s: Object.assign({}, s, { days: undefined }) });
  check('today\'s entry is the workout Today shows, with its minutes and what\'s after it', s.days[0].kind === 'workout' && s.days[0].title === card.title && s.days[0].min > 0 && !!s.days[0].next, [s.days[0], card.title]);
  check('Settings\' part for them isn\'t loaded for it', !card.ui);
  // Nothing more while nothing changes: time passing, food logged, a render.
  await ev(() => { const U = window.GH.ui; window.GH.brain.addProtein(U.S, U.today(), 30); U.save(); U.render(); });
  for (let i = 0; i < 10; i++) await settle(800);
  check('nothing more while nothing they show changes (food logged, time passing)', (await snaps(ev)).length === 1, (await snaps(ev)).length);

  // A workout done: handed over a few seconds later, a piece at a time.
  await doWorkout(ev);
  check('a change isn\'t handed over in the tap that made it', (await snaps(ev)).length === 1);
  for (let i = 0; i < 14; i++) await settle(600);
  const after = await snaps(ev);
  const d = (after[1] || { days: [{}] }).days[0];
  check('a workout done reaches Android a few seconds later: done today, the streak a day longer, the next one named', after.length === 2 && d.kind === 'done' && d.title === card.title && d.streak === s.days[0].streak + 1 && d.week.includes('d') && !!d.next, [after.length, d]);
  check('with a new key', after[1] && after[1].key !== s.key);

  // Leaving right after a change: handed over at once.
  await ev(() => { const U = window.GH.ui; U.S.profile.units = 'kg'; U.save(); });
  await visibility(ev, 'hidden');
  const left = await snaps(ev);
  check('leaving the app hands over what changed at once (no wait, no timer)', left.length === 3 && left[2].units === 'kg' && left[2].days.length === 14, left.length);
  await visibility(ev, 'visible');
  await ev(() => window.__gh.onPause && window.__gh.onPause());
  for (let i = 0; i < 8; i++) await settle(600);
  check('and coming back, or Android\'s own pause, sends nothing new', (await snaps(ev)).length === 3, (await snaps(ev)).length);
  await ctx.close();
}

section('A relaunch with nothing changed');
{
  const { ctx, page, settle, ev, ready } = await open({ noHealth: true });
  await ready();
  const first = await snaps(ev);
  // Android keeps the key across launches; the page asks for it before it works anything out.
  const key = first[0].key;
  await ev((k) => sessionStorage.setItem('widget-kept', JSON.stringify({ key: k })), key);
  await page.reload();
  await page.waitForSelector('#screen[data-view="today"] .session');
  await settle(1500);
  await page.waitForFunction(() => window.GH && window.GH.widget);
  for (let i = 0; i < 12; i++) await settle(500);
  const again = await snaps(ev);
  check('the same key as Android has: nothing is handed over again', first.length === 1 && again.length === 0, [first.length, again.length]);
  // The next day it is: the 14 days start a day later.
  await page.clock.fastForward('24:00:00');
  await ev(() => window.__gh.onResume && window.__gh.onResume());
  for (let i = 0; i < 20; i++) await settle(600);
  const next = await snaps(ev);
  check('a new day, on coming back: a snapshot from that day', next.length === 1 && next[0].from === first[0].from + 1 && next[0].days.length === 14, next.map((x) => x.from));
  await ctx.close();
}

/* ------------------------------------------------------------------ Settings */
section('Settings, Widgets');
{
  const { ctx, page, settle, ev, ready } = await open();
  await ready();
  await ev(() => window.GH.ui.open('settings'));
  await settle();
  const row = await ev(() => { const r = document.querySelector('#screen [data-act="setPage"][data-arg="widgets"]'); return r ? r.textContent.replace(/\s+/g, ' ').trim() : null; });
  check('Settings has a Widgets row, after Appearance', !!row && /^Widgets/.test(row) && /home screen/.test(row), row);
  const order = await ev(() => [...document.querySelectorAll('#screen [data-act="setPage"]')].map((r) => r.dataset.arg));
  check('in the group with how the app looks and behaves', order.indexOf('widgets') === order.indexOf('look') + 1, order);
  await page.click('#screen [data-act="setPage"][data-arg="widgets"]');
  await settle();
  await page.waitForFunction(() => window.GH.widgetUi);
  await settle();
  const pg = await ev(() => ({
    title: document.querySelector('#screen .rf-large-title').textContent,
    looks: [...document.querySelectorAll('#screen [data-on="widgetLook"] .rf-segment')].map((x) => x.textContent.trim()),
    picked: (document.querySelector('#screen [data-on="widgetLook"] input:checked') || {}).value,
    head: [...document.querySelectorAll('#screen .rf-list-header')].map((x) => x.textContent.trim()),
    rows: [...document.querySelectorAll('#screen [data-key^="wg-"]')].map((x) => ({ key: x.dataset.key, title: (x.querySelector('.rf-list-title') || {}).textContent, sub: (x.querySelector('.rf-list-sub') || {}).textContent, btn: (x.querySelector('button') || {}).textContent || null, label: x.querySelector('button') ? x.querySelector('button').getAttribute('aria-label') : null })),
    foot: (document.querySelector('#screen .rf-list-footer') || {}).textContent || '',
  }));
  check('its page: the look, Frosted to begin with, of Frosted, Clear and Solid', pg.title === 'Widgets' && pg.looks.join() === 'Frosted,Clear,Solid' && pg.picked === 'frosted' && pg.rows[0].key === 'wg-look' && /frosted glass/.test(pg.rows[0].sub), pg);
  check('then Add to your home screen: Next workout and This week, each with what it shows and Add', pg.head.join() === 'Add to your home screen' && pg.rows[1].title === 'Next workout' && pg.rows[2].title === 'This week' && pg.rows[1].btn === 'Add' && pg.rows[2].btn === 'Add' && pg.rows[1].label === 'Add Next workout to your home screen', pg.rows);
  check('and how it\'s done by hand, how to resize one, and that the home screen shows them to anyone', /^Or touch and hold an empty spot on your home screen, tap Widgets and pick Gradient Health\./.test(pg.foot) && /resize/.test(pg.foot) && /anyone who sees your home screen/.test(pg.foot), pg.foot);
  check('plain words: no dashes', !/[—–]/.test(JSON.stringify(pg)));

  // The look: the widgets change as it's picked.
  const before = (await snaps(ev)).length;
  await page.click('#screen [data-on="widgetLook"] input[value="clear"]', { force: true });
  await settle(300);
  const picked = await ev(() => ({ pref: window.GH.ui.S.profile.prefs.widgetLook, sub: document.querySelector('#screen [data-key="wg-look"] .rf-list-sub').textContent, sent: window.__widget.snapshots.map((s) => s.look) }));
  check('Clear picked: saved, and Android has it at once (no wait for the next hand-over)', picked.pref === 'clear' && picked.sent.length === before + 1 && picked.sent[picked.sent.length - 1] === 'clear', picked);
  for (let i = 0; i < 4; i++) await settle(500);
  check('the line under it says what Clear is', /over your wallpaper/.test(await ev(() => document.querySelector('#screen [data-key="wg-look"] .rf-list-sub').textContent)));
  await page.click('#screen [data-on="widgetLook"] input[value="solid"]', { force: true });
  for (let i = 0; i < 4; i++) await settle(500);
  const solid = await ev(() => ({ sent: window.__widget.snapshots.map((s) => s.look), days: window.__widget.snapshots[window.__widget.snapshots.length - 1].days.length, checked: document.querySelector('#screen [data-on="widgetLook"] input:checked').value }));
  check('then Solid, once, with the plan as it was', solid.sent.length === before + 2 && solid.sent[solid.sent.length - 1] === 'solid' && solid.days === 14 && solid.checked === 'solid', solid);

  // Add: the home screen is asked, and the row says once it's there.
  await page.click('#screen [data-key="wg-next"] [data-act="widgetAdd"]');
  await settle(300);
  check('Add asks the home screen for that widget', same(await ev(() => window.__widget.pins), ['next']), await ev(() => window.__widget.pins));
  await ev(() => window.__gh.onResume && window.__gh.onResume()); // back from the home screen's own sheet
  for (let i = 0; i < 6; i++) await settle(500);
  const placed = await ev(() => { const x = document.querySelector('#screen [data-key="wg-next"]'); return { sub: x.querySelector('.rf-list-sub').textContent, btn: x.querySelector('button').textContent, week: document.querySelector('#screen [data-key="wg-week"] button').textContent }; });
  check('back in the app, the row says it\'s on the home screen, and offers another', placed.sub === 'On your home screen' && placed.btn === 'Add another' && placed.week === 'Add', placed);
  await page.click('#screen [data-key="wg-week"] [data-act="widgetAdd"]');
  await settle(300);
  check('This week the same', same(await ev(() => window.__widget.pins), ['next', 'week']));

  // Found by the search.
  await page.click('#topbar [data-act="back"]');
  await settle();
  await page.click('#setQ');
  await page.keyboard.type('widget');
  await settle(500);
  const found = await ev(() => [...document.querySelectorAll('#screen .set-results li[data-key]')].map((r) => r.querySelector('.rf-list-title').textContent));
  check('the search finds the page and its rows', found.includes('Widgets') && found.includes('Next workout') && found.includes('Look'), found);
  await ctx.close();
}

section('A home screen that can\'t be asked');
{
  const { ctx, page, settle, ev, ready } = await open({ widget: { pin: false } });
  await ready();
  await ev(() => window.GH.ui.open('settings', 'widgets'));
  await settle();
  await page.waitForFunction(() => window.GH.widgetUi);
  await settle();
  const pg = await ev(() => ({ btns: document.querySelectorAll('#screen [data-act="widgetAdd"]').length, rows: document.querySelectorAll('#screen [data-key^="wg-"]').length, foot: document.querySelector('#screen .rf-list-footer').textContent }));
  check('no Add buttons, and the footer says how it\'s done by hand', pg.btns === 0 && pg.rows === 3 && /^To add one, touch and hold an empty spot on your home screen, tap Widgets and pick Gradient Health\./.test(pg.foot), pg);
  await ctx.close();
}

section('The page on a narrow screen with large text');
{
  // 360 px wide, text at 130% (the most the app allows), both widgets placed already: the longest
  // words the page has. Nothing past the edge, no label wider than its button.
  const { ctx, page, settle, ev, ready } = await open({ width: 360, widget: { placed: { next: 2, week: 1 } } });
  await ready();
  await ev(() => window.GH.ui.open('settings', 'widgets'));
  await settle();
  await page.waitForFunction(() => window.GH.widgetUi);
  await settle();
  const bad = await ev(() => {
    // (WebView's text zoom scales every font size; this does the same to what's on screen.)
    const els = [...document.querySelectorAll('body *')].filter((e) => !e.closest('svg'));
    const sizes = els.map((e) => parseFloat(getComputedStyle(e).fontSize));
    els.forEach((e, i) => { if (sizes[i]) e.style.setProperty('font-size', `${sizes[i] * 1.3}px`, 'important'); });
    window.dispatchEvent(new Event('resize'));
    const W = window.innerWidth, scr = document.getElementById('screen'), out = [];
    if (document.documentElement.scrollWidth > W + 1 || scr.scrollWidth > scr.clientWidth + 1) out.push('scrolls sideways');
    for (const e of scr.querySelectorAll('.set-page *')) {
      const r = e.getBoundingClientRect();
      if (r.width && r.height && !e.closest('svg') && (r.right > W + 1.5 || r.left < -1.5)) out.push(`past the edge: ${e.tagName} "${e.textContent.trim().slice(0, 30)}"`);
    }
    for (const b of scr.querySelectorAll('.set-page button, .set-page .rf-segment')) {
      const range = document.createRange();
      range.selectNodeContents(b);
      const c = range.getBoundingClientRect();
      if (c.width > 0 && c.right > b.getBoundingClientRect().left + b.clientLeft + b.clientWidth + 2) out.push(`label wider than its control: "${b.textContent.trim()}"`);
    }
    return { out, rows: [...scr.querySelectorAll('[data-key^="wg-"]')].map((x) => `${(x.querySelector('.rf-list-sub') || {}).textContent} / ${(x.querySelector('button') || {}).textContent || ''}`) };
  });
  check('everything fits: nothing past the edge, no label wider than its button', bad.out.length === 0 && bad.rows.length === 3, bad.out.slice(0, 5));
  check('with one placed twice saying so', /^On your home screen, 2 times \/ Add another$/.test(bad.rows[1]) && /^On your home screen \/ Add another$/.test(bad.rows[2]), bad.rows);
  await ctx.close();
}

/* ------------------------------------------------------------------ taps */
section('A widget tapped');
{
  const { ctx, page, settle, ev, ready } = await open();
  await ready();
  const tap = (target, id) => ev(([t, i]) => window.__gh.onWidgetTap(JSON.stringify({ target: t, id: i, at: Date.now() })), [target, id]);
  await ev(() => window.GH.ui.go('health', true));
  await settle();
  const took = await tap('today', 1);
  await settle();
  const r1 = await ev(() => ({ tab: window.GH.ui.route.tab, view: window.GH.ui.route.view, player: !document.getElementById('player').hidden, active: !!window.GH.ui.S.active }));
  check('a tap from another tab opens Today, and starts nothing', took === true && r1.tab === 'today' && !r1.view && !r1.player && !r1.active, r1);
  await ev(() => window.GH.ui.open('settings'));
  await settle();
  await tap('start', 2);
  await settle(900);
  const r2 = await ev(() => ({ tab: window.GH.ui.route.tab, view: window.GH.ui.route.view, player: !document.getElementById('player').hidden, active: window.GH.ui.S.active ? window.GH.ui.S.active.day === window.GH.ui.today() : false, title: window.GH.ui.S.active && window.GH.ui.S.active.session.title }));
  check('Start, from a page in Settings: Today, and today\'s workout open in the player', r2.tab === 'today' && !r2.view && r2.player && r2.active, r2);
  await tap('start', 2);
  await tap('start', 3);
  await settle(600);
  check('the same tap handed over twice, or another during the workout, changes nothing', await ev(() => !document.getElementById('player').hidden && !!window.GH.ui.S.active));
  // Leaving mid-workout: the widget says In progress.
  await visibility(ev, 'hidden');
  const mid = (await snaps(ev)).pop();
  check('with the workout under way, the snapshot says so (the widget offers Resume)', mid.days[0].kind === 'workout' && mid.days[0].active === true, mid.days[0]);
  await visibility(ev, 'visible');
  await ctx.close();
}

section('The tap the app was started from');
{
  // Start, before the app is up: the part takes it as it loads.
  const { ctx, page, settle, ev, ready } = await open({ widget: { tap: JSON.stringify({ target: 'start', id: 77, at: new Date('2026-10-19T08:10:00').getTime() }) } });
  await ready();
  const r = await ev(() => ({ player: !document.getElementById('player').hidden, active: !!window.GH.ui.S.active, left: window.__widget.tap }));
  check('the app opens straight into today\'s workout, and the tap is taken once', r.player && r.active && r.left === '', r);
  await ctx.close();

  // One from long before (never taken) is dropped; so is Start on a day already done.
  const old = await open({ widget: { tap: JSON.stringify({ target: 'start', id: 5, at: new Date('2026-10-19T08:00:00').getTime() }) } });
  await old.ready();
  check('a tap from ten minutes ago that nothing took starts nothing', await old.ev(() => document.getElementById('player').hidden && !window.GH.ui.S.active));
  await doWorkout(old.ev);
  await old.settle();
  await old.ev(() => window.__gh.onWidgetTap(JSON.stringify({ target: 'start', id: 6, at: Date.now() })));
  await old.settle(900);
  const d = await old.ev(() => ({ player: !document.getElementById('player').hidden, active: !!window.GH.ui.S.active, tab: window.GH.ui.route.tab, events: window.GH.ui.S.events.filter((e) => e.type === 'move').length }));
  check('Start with today\'s workout done: Today, nothing started, no other day\'s workout pulled in', !d.player && !d.active && d.tab === 'today' && d.events === 0, d);
  await old.ctx.close();
}

/* ------------------------------------------------------------------ reset, and no widgets */
section('Reset everything');
{
  const { ctx, ev, ready, settle } = await open();
  await ready();
  const n = (await snaps(ev)).length;
  await ev(() => { window.GH.store.clear(); });
  const list = await snaps(ev);
  check('Android forgets what the widgets showed, at once', list.length === n + 1 && list[list.length - 1] === null, list.length);
  await ctx.close();
}

section('A plain browser, or an app without widgets');
{
  const { ctx, page, settle, ev } = await open({ browser: true });
  for (let i = 0; i < 8; i++) await settle(600);
  await ev(() => window.GH.ui.open('settings'));
  await settle();
  const r = await ev(() => ({ part: !!window.GH.widget, ui: !!window.GH.widgetUi, row: !!document.querySelector('#screen [data-act="setPage"][data-arg="widgets"]'), pages: document.querySelectorAll('#screen [data-act="setPage"]').length }));
  check('the part never loads, and Settings has no Widgets row', !r.part && !r.ui && !r.row && r.pages >= 8, r);
  await ctx.close();
}

function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }

section('Console');
check('no errors on the page', errors.length === 0, errors.slice(0, 5));

await server.close();
await browser.close();
done();
