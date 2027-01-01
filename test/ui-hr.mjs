// Live heart rate in the app, in Chromium at phone size against a scripted watch (test/hrfixture.mjs,
// which stands in for the Android side): with no device nothing loads and nothing is asked for;
// connecting one from Settings, While you train (the permission asked only on a tap, a no, a no for
// good, Bluetooth off, location off on an older Android, nothing found, one that won't connect, one
// with no heart rate to give, two to pick from); the number in the workout player, laid over the
// screen without moving anything, on a rest coming down; a dropout that shows no old number and comes
// back; the app closed and opened in the middle; a walk's "Ease off a little", and none of that (nor
// zones) for someone with a heart condition; the line for a heart rate far too high for a rest; the
// graph at the end and in the workout's day; an activity's tile and its graph; a workout's heart rate
// from Health Connect when there's no device; disconnecting; a plain browser.
// Usage: node test/ui-hr.mjs [--dark] [--width=390] [--shots=<dir>]
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { check, section, done, serveDist } from './lib.mjs';
import { seedBridge, seedState } from './fixtures.mjs';
import { actBridge } from './actfixture.mjs';
import { hrBridge } from './hrfixture.mjs';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')); }

// --only=<words>: the sections whose title has them (for working on one).
const arg = (n) => (process.argv.find((a) => a.startsWith(`--${n}=`)) || '').split('=')[1];
const dark = process.argv.includes('--dark'), width = Number(arg('width')) || 390, shots = arg('shots');
if (shots) mkdirSync(shots, { recursive: true });
const browser = await chromium.launch();
const server = await serveDist();
const errors = [];
const only = arg('only');
const part = async (title, fn) => { if (only && !title.toLowerCase().includes(only.toLowerCase())) return; section(title); await fn(); };

// Someone with a week of walks and intervals, made in the page (Wednesday 21 October 2026).
function walker(o) {
  const GH = window.GH, B = GH.brain, today = B.dayOf(Date.now(), 4);
  const S = B.newState(Object.assign({ goals: ['fat'], experience: '1to3', recentActivity: 'some', days: 3, minutes: 25, likes: ['auto'], breath: 'easy', blocker: 'new', sure: 'fairly', units: 'lb', weightKg: 74, sex: 'female', age: 34, equipment: { db: [], kb: [], chair: true, wall: true, towel: true } }, o), null, B.weekStart(today));
  S.seen = Object.assign(S.seen || {}, { disclaimer: 1, tour: true, checklistHidden: true, lastVersion: GH.VERSION, tip_plan: true, tip_health: true, tip_progress: true, tip_moves: true, playerHint: true, rirCount: 5, moveSheet: true, notifyAsk: true });
  S.seen.howto = Object.fromEntries(Object.keys(GH.moves.MOVES).map((id) => [id, 1]));
  S.profile.onboarded = true;
  for (let d = B.weekStart(today); d < today; d++) {
    const p = B.todayPlan(S, d);
    if (p.type === 'light') { B.logLight(S, d, 'walk', true); B.logLight(S, d, 'mobility', true); }
    if (p.type !== 'workout') continue;
    B.startWorkout(S, d, { now: d * B.DAY_MS + 17 * 3600000 });
    for (let g = 0; S.active.idx < S.active.steps.length && g < 600; g++) { const st = S.active.steps[S.active.idx]; B.completeStep(S, {}); if (st.askRir) B.setRir(S, st.item, '2'); }
    B.finishWorkout(S, { rating: 'right', now: d * B.DAY_MS + 18 * 3600000 });
  }
  GH.store.save(S);
}

// o.hr: the watch's knobs before the app starts; o.profile: answers changed; o.make: a state of its
// own; o.noHr: an app from before live heart rate; o.browser: no Android at all.
async function open(o = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: width < 380 ? 740 : 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: dark ? 'dark' : 'light', userAgent: o.ua });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.clock.install({ time: new Date(o.make ? '2026-10-21T08:10:00' : '2026-10-19T08:10:00') });
  await page.addInitScript((h) => { window.__hr = h; }, o.hr || {});
  await page.addInitScript(seedBridge);
  await page.addInitScript(actBridge);
  if (!o.noHr) await page.addInitScript(hrBridge);
  await page.goto(server.url);
  await page.waitForSelector('.onboard:not([hidden])');
  await page.evaluate(o.make || seedState, o.profile);
  await page.evaluate((p) => { const S = window.GH.store.load({}); Object.assign(S.profile, p || {}); S.profile.prefs.figure = 'flat'; window.GH.store.save(S); }, o.make ? null : o.profile);
  if (o.browser) await page.addInitScript(() => { const s = window.AndroidBridge.load(); delete window.AndroidBridge; try { if (s) localStorage.setItem('gradient-health', s); } catch (e) { /* no storage */ } });
  await page.reload();
  await page.waitForSelector('#screen[data-view="today"] .session');
  const settle = async (ms = 700) => { await page.clock.runFor(ms); await page.waitForTimeout(Math.min(ms, 250)); };
  const ev = (fn, a) => page.evaluate(fn, a);
  const shot = async (n) => { if (shots) await page.screenshot({ path: join(shots, `${width}-${dark ? 'dark' : 'light'}-${n}.png`) }); };
  await settle(900);
  return { ctx, page, settle, ev, shot };
}
const calls = (ev, name) => ev((n) => window.__hr.calls.filter((c) => !n || c[0] === n).map((c) => c.slice(1)), name);
const loaded = (ev) => ev(() => !!window.GH.hr);
// The step's or the rest's number, as it reads and as it's said.
const chip = (ev) => ev(() => { const e = document.querySelector('.player .pl-hr-in'); return e ? { at: e.parentNode.dataset.at, n: e.querySelector('b').textContent, sub: e.querySelector('.hr-s').textContent, label: e.getAttribute('aria-label'), none: e.hasAttribute('data-none'), tip: e.hasAttribute('data-tip') } : null; });
const sheet = (ev) => ev(() => { const d = document.querySelector('dialog.hr-sheet[open]'); return d ? { text: d.querySelector('.hr-step, .hr-pick-head') ? d.textContent.replace(/\s+/g, ' ').trim() : '', rows: [...d.querySelectorAll('[data-act="hrChoose"] .rf-list-title')].map((x) => x.textContent), btns: [...d.querySelectorAll('.hr-btns .rf-btn, .hr-more .rf-btn')].map((x) => x.textContent.trim()) } : null; });
const train = async (x) => { await x.ev(() => window.GH.ui.open('settings', 'train')); await x.page.waitForSelector('#set-train-hr', { timeout: 15000 }); await x.settle(900); await x.ev(() => document.getElementById('set-train-hr').scrollIntoView({ block: 'start' })); await x.settle(200); };
const rows = (ev) => ev(() => { const ul = document.querySelector('#set-train-hr').nextElementSibling; return [...ul.querySelectorAll('li')].map((li) => ({ key: li.dataset.key, title: li.querySelector('.rf-list-title').textContent, sub: (li.querySelector('.rf-list-sub') || {}).textContent, btn: (li.querySelector('.rf-btn') || {}).textContent })); });
const start = async (x) => { await x.ev(() => { const U = window.GH.ui; U.act.startWorkout(); }); await x.page.waitForSelector('.player:not([hidden]) .pl-name'); await x.settle(2500); };
// Main button after main button, until `stop` says so (or the check-in).
async function onTo(x, stop, each = 400) {
  for (let i = 0; i < 300; i++) {
    if (await x.ev(stop)) return true;
    if (await x.ev(() => !!document.querySelector('.player [data-act="plSaveCheckin"]'))) return false;
    await x.ev(() => window.GH.ui.player.command('next'));
    await x.settle(each);
  }
  return false;
}
const resting = () => !!document.querySelector('.player .pl-rest .pl-timer:not(.is-over)');

await part('With no device: nothing loads, nothing is asked for', async () => {
  const x = await open({ hr: {} });
  await start(x);
  check('a workout opens without this part, and the player has no heart rate on it', !(await loaded(x.ev)) && (await chip(x.ev)) === null);
  check('Android is asked for nothing: no permission, no look, no connection', (await calls(x.ev)).length === 0, await calls(x.ev));
  await x.ctx.close();
  const y = await open({ noHr: true });
  await start(y);
  check('an app without the Android side works as before', !(await loaded(y.ev)) && (await y.ev(() => !!document.querySelector('.player .pl-name'))));
  await y.ctx.close();
});

await part('Connecting one: Settings, While you train', async () => {
  const x = await open({ hr: { nearby: [{ name: 'Polar H10 2F81', rssi: -52 }, { name: '<img src=x onerror=window.__owned=1>', rssi: -85 }] } });
  await train(x);
  let r = await rows(x.ev);
  check('Heart rate: a watch or strap with Connect, and what works', r.length === 2 && r[0].title === 'Watch or chest strap' && r[0].btn === 'Connect' && r[1].title === 'What works', r);
  check('opening the page asks for no permission and looks for nothing', !(await calls(x.ev, 'hrRequest')).length && !(await calls(x.ev, 'hrLook')).length, await calls(x.ev));
  await x.shot('settings-none');
  await x.page.click('[data-act="hrWorks"]');
  await x.settle(900);
  const works = await x.ev(() => document.querySelector('dialog[open]').textContent.replace(/\s+/g, ' '));
  check('What works: the watches and straps that share, and how', ['Pixel Watch 2 and newer', 'Connected Fitness', 'Garmin', 'Polar', 'COROS', 'Some Huawei watches', 'chest straps'].every((w) => works.includes(w)), works.slice(0, 300));
  check('and the truth about a Galaxy Watch: not by itself, what it takes, and what comes without', /Galaxy Watch doesn't seem to share its heart rate by itself/.test(works) && /watch app that broadcasts it/.test(works) && /Samsung Health/.test(works) && /Health Connect/.test(works));
  await x.shot('works');
  await x.ev(() => window.GH.ui.topSheet().close('ok'));
  await x.settle(900);

  await x.page.click('[data-act="hrConnect"]');
  await x.settle(800);
  let s = await sheet(x.ev);
  check('Connect says why Android will ask, before it does', /Allow nearby devices/.test(s.text) && /never used for your location/.test(s.text) && s.btns[0] === 'Continue' && !(await calls(x.ev, 'hrRequest')).length, s);
  await x.shot('ask');
  await x.page.click('[data-act="hrAllow"]');
  await x.settle(300);
  s = await sheet(x.ev);
  check('allowed: it looks at once', (await calls(x.ev, 'hrLook')).some((c) => c[0] === true) && /Looking for your watch or strap/.test(s.text), s);
  await x.shot('looking');
  await x.settle(2200);
  s = await sheet(x.ev);
  check('what it finds is a list to pick from, the nearest first, a stranger\'s name as plain text', s.rows[0] === 'Polar H10 2F81' && s.rows[1] === '<img src=x onerror=window.__owned='.slice(0, 32).trim() && !(await x.ev(() => window.__owned || document.querySelector('.hr-sheet img'))), s);
  await x.shot('pick');
  await x.page.click('[data-act="hrChoose"]');
  await x.settle(300);
  check('picked: connecting to it, by name', /Connecting to Polar H10 2F81/.test((await sheet(x.ev)).text), await sheet(x.ev));
  await x.settle(2400);
  s = await sheet(x.ev);
  check('then the first number, and Done', /72/.test(s.text) && /Polar H10 2F81 is connected/.test(s.text) && s.btns.join() === 'Done', s);
  await x.shot('connected');
  await x.page.click('[data-act="hrClose"]');
  await x.settle(1500);
  r = await rows(x.ev);
  check('Settings has its name, the number now and its battery, and Disconnect', r[0].title === 'Polar H10 2F81' && r[0].sub === '72 bpm now · battery 83%' && r[0].btn === 'Disconnect', r[0]);
  check('and, with Health Connect connected, offers to save heart rate there (not allowed yet)', r[1].key === 'hr-hc' && r[1].btn === 'Allow', r);
  await x.shot('settings-connected');
  await x.ev(() => window.GH.ui.go('today'));
  await x.settle(3000);
  check('leaving the page lets it go: it isn\'t held when nothing is open', (await calls(x.ev, 'hrRun')).slice(-1)[0][0] === false, await calls(x.ev, 'hrRun'));

  await train(x);
  await x.page.click('[data-act="hrForget"]');
  await x.settle(700);
  check('Disconnect asks first', /Disconnect Polar H10 2F81\?/.test(await x.ev(() => (document.querySelector('dialog.rf-dialog[open]') || {}).textContent || '')));
  await x.ev(() => [...document.querySelectorAll('dialog.rf-dialog[open] .rf-btn')].find((b) => b.textContent.trim() === 'Disconnect').click());
  await x.settle(1200);
  r = await rows(x.ev);
  check('and forgets it', (await calls(x.ev, 'hrForget')).length === 1 && r[0].title === 'Watch or chest strap', r);
  await x.ctx.close();
});

await part('Connecting, when it doesn\'t go that way', async () => {
  const tries = async (hr, o = {}) => { const x = await open(Object.assign({ hr }, o)); await train(x); await x.page.click('[data-act="hrConnect"]'); await x.settle(800); return x; };
  let x = await tries({ answer: 'ask' });
  await x.page.click('[data-act="hrAllow"]'); await x.settle(500);
  let s = await sheet(x.ev);
  check('a no: it can be asked again', /Not allowed yet/.test(s.text) && s.btns[0] === 'Try again', s);
  await x.ev(() => { window.__hr.answer = 'denied'; });
  await x.page.click('[data-act="hrAllow"]'); await x.settle(500);
  s = await sheet(x.ev);
  check('a no for good: Android\'s settings are the way, and it says what to allow there', /Android won't ask again\. Allow Nearby devices/.test(s.text) && s.btns[0] === 'Open settings', s);
  await x.shot('denied');
  await x.ev(() => { window.__hr.allowed = 'granted'; window.__gh.onResume(); }); await x.settle(2500);
  check('allowed there and back in the app: it goes on by itself', (await sheet(x.ev)).rows.join() === 'Polar H10 2F81', await sheet(x.ev));
  await x.ctx.close();

  x = await tries({ allowed: 'granted', bluetooth: false });
  s = await sheet(x.ev);
  check('Bluetooth off: it says so, with a button to turn it on', /Bluetooth is off/.test(s.text) && s.btns[0] === 'Turn on Bluetooth', s);
  await x.shot('bluetooth-off');
  await x.page.click('[data-act="hrBluetooth"]'); await x.settle(2500);
  check('on: it looks at once', (await sheet(x.ev)).rows.join() === 'Polar H10 2F81', await sheet(x.ev));
  await x.ctx.close();

  x = await tries({ allowed: 'granted', nearby: [] });
  await x.settle(21000);
  s = await sheet(x.ev);
  check('nothing found after 20 seconds: what to check (a Galaxy Watch needs an app), and Look again', /Nothing found/.test(s.text) && /A Galaxy Watch needs an app for it/.test(s.text) && s.btns.join() === 'Look again,What works', s);
  await x.shot('nothing');
  await x.ev(() => { window.__hr.nearby = [{ name: 'Forerunner 265', rssi: -60 }]; });
  await x.page.click('[data-act="hrLook"]'); await x.settle(2000);
  check('looking again finds one turned on meanwhile', (await sheet(x.ev)).rows.join() === 'Forerunner 265', await sheet(x.ev));
  await x.ctx.close();

  x = await tries({ allowed: 'granted', nearby: [{ name: 'Old Strap', rssi: -60, refuse: true }, { name: 'Earbuds', rssi: -70, unfit: true }] });
  await x.settle(1500);
  await x.page.click('[data-act="hrChoose"]'); await x.settle(8000);
  s = await sheet(x.ev);
  check('one that won\'t connect: said after two tries', /Couldn't connect/.test(s.text) && s.btns[0] === 'Look again', s);
  await x.page.click('[data-act="hrLook"]'); await x.settle(2000);
  await x.ev(() => [...document.querySelectorAll('[data-act="hrChoose"]')].find((b) => /Earbuds/.test(b.textContent)).click()); await x.settle(2000);
  s = await sheet(x.ev);
  check('one with no heart rate to give', /No heart rate from it/.test(s.text) && /Earbuds connected but isn't sharing/.test(s.text), s);
  await x.ev(() => window.GH.ui.topSheet().close('cancel')); await x.settle(1500);
  check('closed without one: none is remembered', (await rows(x.ev))[0].title === 'Watch or chest strap' && (await x.ev(() => window.__hr.saved)) === null, await rows(x.ev));
  await x.ctx.close();

  const ua = 'Mozilla/5.0 (Linux; Android 11; Pixel 3) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';
  x = await tries({}, { ua });
  s = await sheet(x.ev);
  check('on Android 11 it asks for location, and says why', /only with your location allowed/.test(s.text), s);
  await x.ev(() => { window.__hr.location = false; });
  await x.page.click('[data-act="hrAllow"]'); await x.settle(500);
  check('and with the phone\'s location off, to turn it on', /Location is off/.test((await sheet(x.ev)).text), await sheet(x.ev));
  await x.ctx.close();

  x = await open({ hr: { supported: false } });
  await train(x);
  check('a phone with no Bluetooth says so, with nothing to tap', /no Bluetooth/.test((await rows(x.ev))[0].sub) && !(await rows(x.ev))[0].btn, await rows(x.ev));
  await x.ctx.close();
  x = await open({ browser: true });
  await train(x);
  check('a plain browser: it\'s in the Android app', /In the Gradient Health app on Android/.test((await rows(x.ev))[0].sub) && (await rows(x.ev)).length === 1, await rows(x.ev));
  await x.ctx.close();
});

// Where everything on the player's screen is (but the heart rate).
const places = () => [...document.querySelectorAll('.player .pl-main > *:not(.pl-hr):not(.pl-hr-note), .player .pl-timer .rf-ring, .player .pl-count, .player .pl-actions > *')].map((e) => { const r = e.getBoundingClientRect(); return `${e.className.toString().split(' ')[0]} ${[r.x, r.y, r.width, r.height].map((v) => Math.round(v * 10) / 10).join(' ')}`; });

await part('In the workout', async () => {
  // The same screens without a device, to hold the layout against.
  const plain = await open({});
  await start(plain);
  const stepAt = await plain.ev(places);
  await onTo(plain, resting);
  await plain.settle(1200);
  const restAt = await plain.ev(places);
  await plain.ctx.close();

  const x = await open({ hr: { allowed: 'granted', saved: 'Polar H10 2F81', bpm: 118 } });
  check('with a device remembered nothing of it loads before a workout', !(await loaded(x.ev)) && !(await calls(x.ev, 'hrRun')).length);
  await start(x);
  let c = await chip(x.ev);
  check('the workout opens and it connects by itself: the number and its zone', c && c.at === 'step' && c.n === '118' && c.sub === 'Zone 2 · Light' && /Heart rate 118 beats a minute, zone 2, light/.test(c.label), c);
  check('nothing else on the screen has moved for it', JSON.stringify(await x.ev(places)) === JSON.stringify(stepAt), [await x.ev(places), stepAt]);
  const size = await x.ev(() => { const b = document.querySelector('.pl-hr-in b'), c = document.querySelector('.pl-fig-card').getBoundingClientRect(), r = b.getBoundingClientRect(); return { px: parseFloat(getComputedStyle(b).fontSize), inside: r.left >= c.left && r.right <= c.right && r.top >= c.top && r.bottom <= c.bottom, through: document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2).closest('.pl-fig-card') !== null }; });
  check('big enough to read at arm\'s length, in the figure\'s corner, and a tap there still opens How to', size.px >= 28 && size.inside && size.through, size);
  await x.shot('step');
  await x.ev(() => { window.__hr.bpm = 131; }); await x.settle(5000);
  check('it follows the watch', (await chip(x.ev)).n === '131', await chip(x.ev));

  await x.ev(() => { window.__hr.bpm = 149; });
  await onTo(x, resting);
  await x.settle(1200);
  check('a rest: the number is inside the ring, and the ring, the time and the rest are where they were', (await chip(x.ev)).at === 'rest' && JSON.stringify((await x.ev(places)).filter((p) => !/pl-count/.test(p))) === JSON.stringify(restAt.filter((p) => !/pl-count/.test(p))), [await x.ev(places), restAt]);
  // (Time enough in it for all of what follows: the plan's own can be a 20-second change of exercise.)
  await x.ev(() => { for (let i = 0; i < 16; i++) window.GH.ui.act.plMore(); });
  await x.settle(4000);
  await x.ev(() => { window.__hr.bpm = 139; }); await x.settle(5000);
  await x.ev(() => { window.__hr.bpm = 127; }); await x.settle(6000);
  c = await chip(x.ev);
  check('and it shows it coming down', c.n === '127' && c.sub === 'Down 22' && /down 22 in this rest/.test(c.label), c);
  await x.shot('rest');

  // A dropout: no old number, then it comes back.
  await x.ev(() => { window.__hr.away = true; }); await x.settle(8000);
  const held = await chip(x.ev);
  await x.ev(() => window.GH.ui.act.plMore()); await x.settle(5000);
  c = await chip(x.ev);
  check('out of reach: "No signal" within seconds, never an old number', held.n === '127' && c.none && c.n === '–' && c.sub === 'No signal' && /no signal/.test(c.label), [held, c]);
  await x.shot('lost');
  await x.ev(() => { window.__hr.away = false; window.__hr.bpm = 112; window.GH.ui.act.plMore(); window.GH.ui.act.plMore(); });
  await x.settle(9000);
  check('back in reach: the number again, with nothing tapped', (await chip(x.ev)).n === '112', await chip(x.ev));
  await x.ev(() => { window.__hr.contact = 0; }); await x.settle(5000);
  check('off the wrist: it says to check the fit', (await chip(x.ev)).sub === 'Check it fits snugly', await chip(x.ev));
  await x.ev(() => { window.__hr.contact = 1; window.__hr.bpm = 110; }); await x.settle(3000);

  // Far too high for a rest.
  await x.ev(() => { window.__hr.bpm = 212; });
  await x.settle(7000);
  const before = await x.ev(() => document.querySelector('.pl-hr-note').textContent);
  await x.settle(20000);
  const note = await x.ev(() => { const n = document.querySelector('.pl-hr-note'); return { text: n.textContent.trim(), role: n.getAttribute('role'), sheet: !!document.querySelector('dialog[open]'), toast: !!document.querySelector('.rf-toast') }; });
  check('a heart rate far too high for a rest: a calm line, once it has lasted; no alarm, no dialog', before === '' && note.text === 'High for a rest. Stop and sit down until it settles. If you feel unwell, get help.' && note.role === 'status' && !note.sheet && !note.toast, [before, note]);
  await x.shot('high');
  await x.ev(() => { window.__hr.bpm = 140; }); await x.settle(6000);
  check('and it goes once it settles', (await x.ev(() => document.querySelector('.pl-hr-note') && document.querySelector('.pl-hr-note').textContent)) === '');

  // Closed and opened again in the middle.
  const kept = await x.ev(() => window.GH.ui.S.active.hrs.length);
  await x.ev(() => window.GH.ui.act.plKeep()); await x.settle(1500);
  check('put away, the connection stays a couple of minutes', (await calls(x.ev, 'hrRun')).slice(-1)[0][0] === true);
  await x.settle(125000);
  check('then lets go', (await calls(x.ev, 'hrRun')).slice(-1)[0][0] === false, await calls(x.ev, 'hrRun'));
  await x.ev(() => window.GH.store.flush && window.GH.store.flush());
  await x.page.reload(); await x.page.waitForSelector('#screen[data-view="today"]'); await x.settle(1200);
  await x.ev(() => window.GH.ui.openPlayer()); await x.settle(4000);
  c = await chip(x.ev);
  check('the app opened again: the number is back, and the line so far is kept', c && c.n !== '–' && kept > 10 && (await x.ev(() => window.GH.ui.S.active.hrs.length)) >= kept, [c, kept]);

  // To the end.
  let i = 0;
  while (!(await x.ev(() => !!document.querySelector('.player [data-act="plSaveCheckin"]'))) && i++ < 300) { await x.ev((v) => { window.__hr.bpm = v; window.GH.ui.player.command('next'); }, 120 + Math.round(25 * Math.sin(i / 4))); await x.settle(2500); }
  await x.ev(() => window.GH.ui.act.plSaveCheckin()); await x.settle(3000);
  const fin = await x.ev(() => { const e = document.querySelector('.player .hr-finish'); const l = window.GH.ui.S.log.slice(-1)[0]; return { text: e && e.textContent.replace(/\s+/g, ' '), line: !!(e && e.querySelector('.hr-line')), hr: l.hr, size: JSON.stringify(l.hr || '').length }; });
  check('the end of the workout: a graph with the average and the highest', fin.text && fin.line && new RegExp(`avg ${fin.hr.avg} · highest ${fin.hr.max}`).test(fin.text) && fin.hr.live === true, fin);
  check('kept with the workout in under 2 KB', fin.size < 2000, fin.size);
  await x.ev(() => document.querySelector('.hr-finish').scrollIntoView({ block: 'center' })); await x.settle(1200); await x.page.waitForTimeout(600);
  await x.shot('finish');
  check('the connection is let go', (await calls(x.ev, 'hrRun')).slice(-1)[0][0] === false);
  await x.ev(() => window.GH.ui.act.plClose()); await x.settle(900);
  await x.ev(() => window.GH.ui.go('plan')); await x.settle(1500);
  const day = await x.ev(() => { const e = document.querySelector('#screen .pw-card .hr-work'); return e && { text: e.textContent.replace(/\s+/g, ' '), zones: e.querySelectorAll('.hz-row').length }; });
  check('and in the workout\'s day on Plan, with the time in each zone', day && /Heart rate/.test(day.text) && day.zones === 5 && /Read live from your watch or strap/.test(day.text), day);
  await x.ev(() => document.querySelector('#screen .hr-work').scrollIntoView({ block: 'center' })); await x.settle(300);
  await x.shot('plan');
  const tap = await x.ev(() => { const p = document.querySelector('#screen .hr-work .hr-plot'), r = p.getBoundingClientRect(); p.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: r.x + r.width / 2, clientY: r.y + 20 })); return p.parentNode.querySelector('.ch-tip').textContent; });
  check('a tap on it gives the reading there', /in: \d+ bpm/.test(tap), tap);
  await x.ctx.close();
});

await part('A walk, against its own target', async () => {
  const hr = { allowed: 'granted', saved: 'Polar H10 2F81', bpm: 120 };
  const x = await open({ make: walker, hr });
  const kind = await x.ev(() => { const B = window.GH.brain, S = window.GH.ui.S, t = window.GH.ui.today(); return B.buildSession(S, t, B.todayPlan(S, t).tpl, {}).kind; });
  check('(today is a walk)', kind === 'walk', kind);
  await start(x);
  await x.ev(() => window.GH.ui.player.command('next')); // the easy part's 3-2-1
  await x.settle(30000);
  check('in its target: the zone, and no hint', !(await chip(x.ev)).tip && /^Zone/.test((await chip(x.ev)).sub), await chip(x.ev));
  await x.ev(() => { window.__hr.bpm = 160; }); await x.settle(20000);
  check('over an easy part\'s target in its first minute: let be (the heart is still coming down)', !(await chip(x.ev)).tip, await chip(x.ev));
  await x.settle(40000);
  let c = await chip(x.ev);
  check('after that: "Ease off a little", in place of the zone', c.tip && c.sub === 'Ease off a little' && /ease off a little/.test(c.label), c);
  await x.shot('walk-over');
  await x.ev(() => { window.__hr.bpm = 118; }); await x.settle(8000);
  check('gone once it\'s back down', !(await chip(x.ev)).tip && /^Zone/.test((await chip(x.ev)).sub), await chip(x.ev));
  await x.ctx.close();

  const y = await open({ make: walker, hr: Object.assign({}, hr, { bpm: 176 }), profile: { conditions: ['heart'] } });
  await start(y);
  await y.ev(() => { if (document.querySelector('.player [data-act="plStartTimer"]')) window.GH.ui.player.command('next'); });
  await y.settle(100000);
  c = await chip(y.ev);
  check('with a heart condition: the number alone, no zone and no hint, however high', c && c.n === '176' && c.sub === 'bpm' && !c.tip && c.label === 'Heart rate 176 beats a minute', c);
  await y.shot('condition');
  let i = 0;
  while (!(await y.ev(() => !!document.querySelector('.player [data-act="plSaveCheckin"]'))) && i++ < 120) { await y.ev(() => { if (!window.GH.ui.player.command('next')) window.GH.ui.act.plFinishNow(); }); await y.settle(4000); }
  await y.ev(() => window.GH.ui.act.plSaveCheckin()); await y.settle(2500);
  const fin = await y.ev(() => { const e = document.querySelector('.player .hr-finish'); return e && { text: e.textContent.replace(/\s+/g, ' '), zones: e.querySelectorAll('.hz-row').length }; });
  check('and the graph at the end has no zones either', fin && /avg \d+/.test(fin.text) && fin.zones === 0 && !/zone/i.test(fin.text), fin);
  await y.ctx.close();
});

await part('Bluetooth off, in the middle of a workout', async () => {
  const x = await open({ hr: { allowed: 'granted', saved: 'Polar H10 2F81', bpm: 118 } });
  await start(x);
  await x.ev(() => window.__hr.radio(false)); await x.settle(12000);
  check('it says so, in the number\'s place', (await chip(x.ev)).sub === 'Bluetooth is off', await chip(x.ev));
  await x.ev(() => window.__hr.radio(true)); await x.settle(3500);
  check('and it comes back with it', (await chip(x.ev)).n === '118', await chip(x.ev));
  await x.ev(() => { window.__hr.allowed = 'ask'; window.__hr.radio(true); window.__gh.onResume(); window.GH.ui.act.plKeep(); }); await x.settle(1500);
  await train(x);
  const r0 = (await rows(x.ev))[0];
  check('Settings says what it needs, with a button for it', r0.sub === 'Needs permission' && r0.btn === 'Allow', r0);
  await x.page.click('#set-train-hr + ul [data-act="hrConnect"]'); await x.settle(900);
  await x.page.click('[data-act="hrAllow"]'); await x.settle(4000);
  check('allowed again: the sheet goes, and the same device is back with nothing to pick', (await sheet(x.ev)) === null && /^\d+ bpm now/.test((await rows(x.ev))[0].sub) && !(await calls(x.ev, 'hrLook')).some((c) => c[0] === true), await rows(x.ev));
  await x.ev(() => window.GH.ui.openPlayer()); await x.settle(3000);
  await x.ev(() => { window.__hr.allowed = 'denied'; window.__hr.radio(true); }); await x.settle(12000);
  check('the permission taken away: the workout goes on, and it says it isn\'t allowed', (await chip(x.ev)).none && (await x.ev(() => !document.querySelector('dialog[open]') && !!document.querySelector('.player .pl-name'))), await chip(x.ev));
  await x.ctx.close();
});

await part('An activity', async () => {
  const x = await open({ hr: { allowed: 'granted', saved: 'Polar H10 2F81', bpm: 148 } });
  await x.ev(() => { window.__act.perms = window.__act.grant; window.GH.ui.S.profile.prefs.actMaps = false; window.GH.ui.act.actStart(); }); await x.settle(900);
  await x.page.click('[data-act="actPick"][data-arg="run"]'); await x.settle(6000);
  await x.ev(() => window.GH.ui.act.alGo()); await x.settle(8000);
  const tile = () => x.ev(() => { const e = document.querySelector('#actlive .al-hr'); return e && e.textContent.replace(/\s+/g, ' ').trim(); });
  check('its live screen has a tile: the number and its zone', /Heart rate ?Zone 3 · Moderate ?148 ?bpm/.test(await tile()), await tile());
  await x.settle(60000);
  await x.shot('activity');
  await x.ev(() => window.GH.ui.act.alPause()); await x.ev(() => { window.__hr.bpm = 214; }); await x.settle(42000);
  check('paused with a heart rate far too high for it: the same calm line', /High for a rest\. Stop and sit down/.test(await tile()), await tile());
  await x.shot('activity-high');
  await x.ev(() => { window.__hr.bpm = 148; window.GH.ui.act.alResume(); }); await x.settle(8000);
  check('gone as it goes on', /Zone 3/.test(await tile()), await tile());
  // The page asleep for two minutes: Android keeps the readings.
  await x.ev(() => { window.__hr.onHr = window.__gh.onHr; window.__gh.onHr = () => {}; window.__hr.bpm = 166; });
  await x.settle(120000);
  await x.ev(() => { window.__gh.onHr = window.__hr.onHr; window.__act.stopOutside(); }); await x.settle(500);
  await x.ev(() => window.__gh.onResume && window.__gh.onResume()); await x.settle(3000);
  const a = await x.ev(() => { const S = window.GH.ui.S; if (window.GH.ui.route.view !== 'activity') window.GH.ui.open('activity', S.activities[0].id); return S.activities[0].hr; });
  await x.settle(1200);
  check('finished from its notification: average and highest, with what came while the page slept', a && a.live && a.max === 166 && a.avg > 155 && a.avg < 166 && a.zones.reduce((p, q) => p + q, 0) > 170000, a && [a.avg, a.max, a.zones]);
  const card = await x.ev(() => { const e = document.querySelector('#screen .hr-card'); return e && e.textContent.replace(/\s+/g, ' '); });
  check('in the summary\'s own heart rate card', card && new RegExp(`avg ${a.avg} · max ${a.max} bpm`).test(card) && /Read live from your watch or strap/.test(card), card);
  check('and a watch\'s numbers from Health Connect don\'t take its place', (await x.ev(() => window.GH.ui.S.activities[0].hr.live)) === true);
  await x.ctx.close();
});

await part('No device: a workout\'s heart rate from Health Connect', async () => {
  const x = await open({ noHr: true });
  await x.ev(() => { window.__sessions = []; const b = window.AndroidBridge; b.hcSession = (json) => { const q = JSON.parse(json); window.__sessions.push(q); setTimeout(() => window.__gh.onHcSession(JSON.stringify({ id: q.id, ok: true, steps: null, hr: window.__watch ? Array.from({ length: Math.floor((q.end - q.start) / 5000) }, (_, i) => [q.start + i * 5000, 110 + (i % 30)]) : [], sources: window.__watch ? ['com.sec.android.app.shealth'] : [] })), 50); }; });
  await start(x);
  let i = 0;
  while (!(await x.ev(() => !!document.querySelector('.player [data-act="plSaveCheckin"]'))) && i++ < 300) { await x.ev(() => window.GH.ui.player.command('next')); await x.settle(4000); }
  await x.ev(() => window.GH.ui.act.plSaveCheckin()); await x.settle(1500);
  check('the finish has nothing about heart rate', await x.ev(() => !document.querySelector('.hr-finish')));
  await x.ev(() => window.GH.ui.act.plClose()); await x.settle(900);
  await x.ev(() => window.GH.ui.go('plan')); await x.page.waitForTimeout(500); await x.settle(1500);
  const wait = () => x.ev(() => { const e = document.querySelector('#screen .pw-card .hr-work'); return e && e.textContent.replace(/\s+/g, ' ').trim(); });
  check('the workout\'s day says it may still come, for someone whose watch fills Health Connect', /No heart rate from your watch yet\. It can take a while/.test(await wait() || ''), await wait());
  await x.shot('hc-waiting');
  const asked = await x.ev(() => window.__sessions.filter((q) => /^workout-/.test(q.id)).length);
  await x.ev(() => { window.__watch = true; }); await x.settle(200000);
  await x.ev(() => window.__gh.onResume && window.__gh.onResume()); await x.settle(2500); await x.page.waitForTimeout(400); await x.settle(1000);
  const l = await x.ev(() => window.GH.ui.S.log.slice(-1)[0]);
  check('the app opened a few minutes later: it\'s there, by itself', asked >= 1 && l.hr && l.hr.avg > 110 && !l.hr.live && /Heart rate/.test(await wait()) && /From Samsung Health/.test(await wait()), [asked, l.hr && l.hr.avg, await wait()]);
  await x.ev(() => document.querySelector('#screen .hr-work').scrollIntoView({ block: 'center' })); await x.settle(300);
  await x.shot('hc-found');
  await x.ctx.close();
});

section('Nothing logged an error');
check('no console errors', !errors.length, errors.slice(0, 4));
await browser.close();
await server.close();
done();
