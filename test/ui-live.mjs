// While you train in the app, in Chromium at phone size with someone five weeks in and a stand-in
// for the Android side (the bridge's live methods, which record what the page hands over): with both
// parts off nothing loads and nothing is sent; Settings' While you train page (the switches, what the
// voice says, Test, the notification permission asked only as the lock-screen controls go on, and a
// no); a workout with both on (each line handed to the voice one at a time, the notification at each
// step, a rest's countdown, the buttons coming back from the lock screen, the notification gone when
// the player closes); the player's menu rows; the media volume off; and a plain browser.
// Usage: node test/ui-live.mjs [--dark]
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

// The Android side of While you train (LiveService.java, through the bridge): what's said, each
// notification, each wake asked for. A line ends a moment after it's handed over, as the phone
// reports it.
function liveBridge() {
  const lv = window.__live = Object.assign({ said: [], cards: [], wakes: [], voice: [], hush: 0, volume: 1 }, window.__live || {});
  const b = window.AndroidBridge;
  b.liveState = () => JSON.stringify({ voice: 'ready', volume: lv.volume, notifications: window.__notify.permission });
  b.liveVoice = (on) => { lv.voice.push(!!on); };
  b.liveSay = (id, text, hold) => {
    lv.said.push({ id, text, hold, at: Date.now() });
    const ok = lv.volume > 0;
    setTimeout(() => window.__gh.onLive('said', ok ? { id, ok: true } : { id, ok: false, why: 'muted' }), ok ? 250 + text.length * 30 : 0);
    return true;
  };
  b.liveHush = () => { lv.hush++; };
  b.liveCard = (json) => { lv.cards.push(JSON.parse(json)); return true; };
  b.liveWake = (at) => { lv.wakes.push(at); };
}

// o.live: S.profile.prefs.live before the app starts; o.notify: Android's notification state;
// o.browser: no bridge at all (a plain browser), with or without a voice of its own.
async function open(o = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: dark ? 'dark' : 'light' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.clock.install({ time: new Date('2026-10-19T08:10:00') });
  if (o.notify) await page.addInitScript((n) => { window.__notify = n; }, o.notify);
  await page.addInitScript(seedBridge);
  await page.addInitScript(liveBridge);
  await page.goto(server.url);
  await page.waitForSelector('.onboard:not([hidden])');
  await page.evaluate(seedState);
  if (o.live) await page.evaluate((live) => { const S = window.GH.store.load({}); S.profile.prefs.live = live; window.GH.store.save(S); }, o.live);
  if (o.browser) await page.addInitScript((voice) => {
    const state = window.AndroidBridge.load();
    delete window.AndroidBridge;
    try { localStorage.setItem('gh.disclaimer', '1'); if (state) localStorage.setItem('gradient-health', state); } catch (e) { /* no storage */ }
    window.__spoken = [];
    if (voice) {
      window.SpeechSynthesisUtterance = function (text) { this.text = text; };
      Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { speak: (u) => { window.__spoken.push(u.text); setTimeout(() => u.onend && u.onend(), 300); }, cancel: () => {} } });
    } else {
      Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: undefined });
      window.SpeechSynthesisUtterance = undefined;
    }
  }, o.browser === 'voice');
  await page.reload();
  const settle = async (ms = 700) => { await page.clock.runFor(ms); await page.waitForTimeout(Math.min(ms, 300)); };
  const ev = (fn, arg) => page.evaluate(fn, arg);
  return { ctx, page, settle, ev };
}
const today = (page) => page.waitForSelector('#screen[data-view="today"] .session');
const live = (ev) => ev(() => JSON.parse(JSON.stringify(window.__live)));
const toasts = (ev) => ev(() => [...document.querySelectorAll('.rf-toast')].map((t) => t.textContent.replace(/\s+/g, ' ').trim()).join(' | '));
// Waits (in real time, the page's clock being the test's) until the page says so: a tap's work can
// land a moment after the tap on a busy machine.
async function until(ev, fn, arg, ms = 8000) {
  const t0 = Date.now();
  for (;;) {
    if (await ev(fn, arg)) return true;
    if (Date.now() - t0 > ms) return false;
    await new Promise((r) => setTimeout(r, 50));
  }
}
// The player's menu, open, then one of its rows tapped: done once the setting has changed. Returns
// the menu's rows and the toast the tap raised (read at once: a toast's few seconds are real ones,
// and a busy machine can use them up before a later check).
async function menuTap(page, settle, ev, arg) {
  await page.click('.player [data-act="plMenu"]');
  await settle(600);
  await until(ev, () => !!document.querySelector('.gh-menu .rf-menu-item'));
  const items = await ev(() => [...document.querySelectorAll('.gh-menu .rf-menu-item')].map((b) => b.textContent.trim()));
  const was = await ev((k) => !!(window.GH.ui.S.profile.prefs.live || {})[k], arg);
  await page.click(`.gh-menu [data-act="liveToggle"][data-arg="${arg}"]`);
  await until(ev, ([k, w]) => !!(window.GH.ui.S.profile.prefs.live || {})[k] !== w, [arg, was]);
  await until(ev, () => !!document.querySelector('.rf-toast'), null, 3000);
  const toast = await toasts(ev);
  await settle(900);
  return { items, toast };
}
const lastCard = (lv) => lv.cards[lv.cards.length - 1];
const openTrain = async (page, settle, ev) => { await ev(() => window.GH.ui.open('settings', 'train')); await settle(900); await page.waitForSelector('#screen .set-page[data-page="train"] ul.rf-list'); await settle(300); };
const rows = (ev) => ev(() => [...document.querySelectorAll('#screen .set-page[data-page="train"] .rf-list-title')].map((t) => t.textContent.trim()));
// A switch on the page flipped; the toast it raised, if any, is kept as `flip.toast` (read at once).
const flip = async (page, settle, k) => {
  await page.evaluate((key) => { if (window.Refract.toast.dismissAll) window.Refract.toast.dismissAll(); document.querySelector(`#screen .set-page[data-page="train"] input[data-on="liveSet"][data-k="${key}"]`).click(); }, k);
  await page.clock.runFor(200);
  await until(page.evaluate.bind(page), () => !!document.querySelector('.rf-toast:not([data-leaving])'), null, 700);
  flip.toast = await page.evaluate(() => [...document.querySelectorAll('.rf-toast:not([data-leaving])')].map((t) => t.textContent.replace(/\s+/g, ' ').trim()).join(' | '));
  await settle(700);
};
// The player's first step, whatever today's workout starts with.
const step = (ev) => ev(() => {
  const pl = document.querySelector('.player');
  const b = pl && pl.querySelector('.pl-actions [data-act]');
  return pl && !pl.hidden ? { name: (pl.querySelector('.pl-name') || {}).textContent, act: b ? b.dataset.act : null, rest: !!pl.querySelector('.pl-rest') } : null;
});

section('Off: nothing loads, nothing is sent');
{
  const { ctx, page, settle, ev } = await open();
  await today(page);
  await settle(3000);
  await ev(() => window.GH.ui.act.startWorkout());
  await settle(1500);
  const st = await step(ev);
  if (st.act === 'plStartTimer') { await page.click('.player [data-act="plStartTimer"]'); await settle(5000); }
  const lv = await live(ev);
  check('a workout with the voice coach and the lock-screen controls off: the part isn\'t loaded', await ev(() => !window.GH.live && !window.GH.ui.liveEvent) && !!st, st);
  check('and Android hears nothing: no line, no notification, no voice started', lv.said.length === 0 && lv.cards.length === 0 && lv.voice.length === 0 && lv.wakes.length === 0, lv);
  check('the player still keeps the workout and step for a part turned on later', await ev(() => { const k = window.GH.ui.live.last; return !!(k && k.start && k.start.title && k.step && k.step.name); }));
  // (1.16's player can pause a running clock: a pause it can do is undone by a resume; one it can't
  // do, on a step with no clock, answers false.)
  check('and it takes its command all the same', await ev(() => { const c = window.GH.ui.player.command; if (typeof c !== 'function') return false; const p = c('pause'); return p === false || (p === true && c('resume') === true); }));
  await ctx.close();
}

section('Settings: While you train');
{
  const { ctx, page, settle, ev } = await open();
  await today(page);
  await settle(2500);
  await ev(() => window.GH.ui.open('settings'));
  await settle(900);
  const top = await ev(() => { const r = document.querySelector('#screen [data-act="setPage"][data-arg="train"]'); return r ? { title: r.querySelector('.rf-list-title').textContent, line: r.querySelector('.rf-list-sub').textContent, after: r.closest('li').previousElementSibling.querySelector('.rf-list-title').textContent } : null; });
  check('its row on Settings\' top page, under Workouts, says both are off', !!top && top.title === 'While you train' && top.line === 'Voice off · Lock screen off' && top.after === 'Workouts', top);
  check('nothing of it is loaded until the page is opened', await ev(() => !window.GH.live));
  await page.click('#screen [data-act="setPage"][data-arg="train"]');
  await settle(900);
  await page.waitForSelector('#screen .set-page[data-page="train"] ul.rf-list');
  await settle(300);
  check('the page: Voice coach with a way to hear it, Lock-screen controls, the timers\' beeps and buzzes, and live heart rate (test/ui-hr.mjs)', (await rows(ev)).join('|') === 'Voice coach|Hear it|Lock-screen controls|Timer beeps and buzzes|Live heart rate', await rows(ev));
  check('both switches off to begin with', await ev(() => [...document.querySelectorAll('#screen .set-page[data-page="train"] input[role="switch"]')].every((i) => !i.checked)));
  const kinds = await ev(() => [...document.querySelectorAll('#screen .set-page[data-page="train"] > ul.rf-list')].map((ul) => ({ form: ul.classList.contains('set-form'), menu: ul.classList.contains('set-menu'), icons: ul.querySelectorAll('.rf-list-icon').length, rows: ul.children.length, keyed: [...ul.children].every((li) => li.dataset.key || li.querySelector('[data-key]')) })));
  check('its lists are Settings\' two kinds: controls without icons, places to go with one', kinds.length === 4 && kinds.every((k) => (k.form && !k.icons) || (k.menu && k.icons === k.rows)) && kinds.every((k) => k.keyed), kinds);

  // The voice on: what it says shows, nothing is asked of Android's permissions.
  await flip(page, settle, 'voice');
  let lv = await live(ev);
  check('Voice coach on: saved, nothing started with no workout open, and no permission asked', await ev(() => window.GH.ui.S.profile.prefs.live.voice === true) && lv.voice.length === 0 && lv.said.length === 0 && await ev(() => window.__notify.asked) === 0, lv.voice);
  check('what it says shows, each on: Moves and rests, Counts, Cues', (await rows(ev)).join('|') === 'Voice coach|Hear it|Moves and rests|Counts|Cues|Lock-screen controls|Timer beeps and buzzes|Live heart rate' && await ev(() => ['moves', 'counts', 'cues'].every((k) => document.querySelector(`#screen input[data-k="${k}"]`).checked)), await rows(ev));
  await flip(page, settle, 'cues');
  check('Cues off is kept', await ev(() => window.GH.ui.S.profile.prefs.live.cues === false && !document.querySelector('#screen input[data-k="cues"]').checked));
  await page.click('#screen [data-act="liveTest"]');
  await settle(300);
  lv = await live(ev);
  check('Test says one line in the coach\'s voice', lv.said.length === 1 && lv.said[0].text === 'Single-arm curl, left arm, 12 reps.', lv.said);
  await settle(3000);
  await ev(() => { window.__live.volume = 0; });
  await page.click('#screen [data-act="liveTest"]');
  await until(ev, () => !!document.querySelector('.rf-toast'), null, 3000);
  const quiet = await toasts(ev);
  await settle(400);
  lv = await live(ev);
  check('with the media volume off, Test says so and nothing is spoken', lv.said.length === 1 && /Your media volume is off/.test(quiet), quiet);
  await ev(() => { window.__live.volume = 1; window.Refract.toast.dismissAll(); });

  // The lock-screen controls on: Android asks for notifications now, once.
  await flip(page, settle, 'lock');
  check('Lock-screen controls on: Android asks for the notification permission then, and it\'s on', await ev(() => window.__notify.asked) === 1 && await ev(() => window.GH.ui.S.profile.prefs.live.lock === true && window.__notify.permission === 'granted') && !(await rows(ev)).includes('Not allowed yet'), await rows(ev));
  check('with no workout open, no notification is shown', (await live(ev)).cards.length === 0);
  await ev(() => window.GH.ui.back());
  await settle(900);
  check('the top page\'s line follows', await ev(() => document.querySelector('#screen [data-act="setPage"][data-arg="train"] .rf-list-sub').textContent) === 'Voice on · Lock screen on');
  // Found by the search, with its rows.
  await page.fill('#setQ', 'voice');
  await settle(500);
  const found = await ev(() => [...document.querySelectorAll('#screen .set-results .rf-list-row')].map((r) => `${r.querySelector('.rf-list-title').textContent} (${r.querySelector('.rf-list-sub').textContent})`));
  check('the search finds it, and its rows once the part is in', found[0] === 'While you train (Voice on · Lock screen on)' && found.includes('Voice coach (While you train)'), found);
  await ctx.close();
}

section('Settings: a no to notifications');
{
  const { ctx, page, settle, ev } = await open({ notify: { permission: 'ask', answer: 'denied' } });
  await today(page);
  await settle(2500);
  await openTrain(page, settle, ev);
  await flip(page, settle, 'lock');
  const r = await rows(ev);
  check('refused: the page says where to allow them, with a button', await ev(() => window.__notify.asked) === 1 && r.includes('Off in Android\'s settings') && await ev(() => !!document.querySelector('#screen [data-act="liveOpenSettings"]')), r);
  check('and a toast says so too', /Notifications are off for Gradient Health/.test(flip.toast), flip.toast);
  await ev(() => window.GH.ui.act.startWorkout());
  await settle(1500);
  check('no notification is sent without the permission', (await live(ev)).cards.length === 0);
  // Allowed in Android's settings meanwhile: coming back to the app shows it.
  await ev(() => { window.__notify.permission = 'granted'; window.__gh.onResume(); });
  await settle(600);
  const lv = await live(ev);
  check('allowed in Android\'s settings: back in the app, the workout\'s notification comes', lv.cards.length === 1 && lv.cards[0].on === true && !!lv.cards[0].title, lv.cards);
  await ctx.close();
}

section('A workout with both on');
{
  const { ctx, page, settle, ev } = await open({ live: { voice: true, lock: true }, notify: { permission: 'granted' } });
  await today(page);
  await settle(3000);
  check('nothing loads before a workout opens', await ev(() => !window.GH.live));
  await ev(() => window.GH.ui.act.startWorkout());
  await settle(1200);
  let st = await step(ev);
  let lv = await live(ev);
  check('the part loads at the workout\'s first event, and the voice\'s engine starts', await ev(() => !!(window.GH.live && window.GH.ui.liveEvent)) && lv.voice[0] === true, lv.voice);
  check('the first step is said: its name first', lv.said.length >= 1 && lv.said[0].text.startsWith(`${st.name.trim()},`) && /\.$/.test(lv.said[0].text), { said: lv.said.map((x) => x.text), st });
  let card = lastCard(lv);
  check('and shown: the notification has its name, what to do, where it is in the workout, and its buttons', !!card && card.on === true && card.title === st.name.trim() && /\d/.test(card.text) && /^1 of \d+$/.test(card.sub) && ['Done', 'Next'].includes(card.main) && card.pause === 'pause', card);
  // One line at a time: the next isn't handed over until the phone says the last has ended.
  const before = lv.said.length;
  await settle(120);
  check('one line at a time: nothing more is handed over while it\'s being said', (await live(ev)).said.length === before);
  await settle(6000);

  // Through the workout from the lock screen: each press of the main button comes back as a
  // command, until a rest is on.
  let sawRest = null, sawTimer = false, presses = 0;
  for (let i = 0; i < 14 && !sawRest; i++) {
    st = await step(ev);
    if (!st) break;
    if (st.rest) { sawRest = st; break; }
    if (st.act === 'plStartTimer') sawTimer = true;
    await ev(() => window.__gh.onLive('next'));
    presses++;
    await settle(st.act === 'plStartTimer' ? 4000 : 1200);
    if (st.act === 'plStartTimer') {
      const c = lastCard(await live(ev));
      if (c.endAt) check('a hold\'s notification counts down to its end, with a line left for Android to say then', c.endAt > Date.parse('2026-10-19T08:10:00') && c.text.length > 0 && c.end && c.end.say === 'Time' && c.end.text === 'Time is up' && c.buzz === true, c);
      await settle(1000);
    }
  }
  lv = await live(ev);
  card = lastCard(lv);
  check(`the notification's button moves the workout on (${presses} presses${sawTimer ? ', a timed step among them' : ''}), to a rest`, !!sawRest && card.title === 'Rest' && card.main === 'Skip rest' && card.endAt > 0 && card.end.text === 'Rest over' && /^Rest over\./.test(card.end.say), { st, card });
  check('the rest is said', lv.said.some((x) => /^Rest \d+ (seconds|minute)/.test(x.text)), lv.said.slice(-4).map((x) => x.text));
  const times = lv.said.map((x) => x.at);
  check(`every line so far (${lv.said.length}) was handed over only after the one before had ended`, lv.said.length >= 3 && times.every((t, i) => i === 0 || t >= times[i - 1] + 250 + lv.said[i - 1].text.length * 30), lv.said.map((x) => [x.at - times[0], x.text]));
  // The countdown is the notification's own: a second passing sends nothing new.
  const n = lv.cards.length;
  await settle(5000);
  lv = await live(ev);
  check('a rest counting down sends no new notification each second', lv.cards.length === n, lv.cards.slice(n));
  // The app out of sight: Android is asked to wake the page for what's due next.
  await ev(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
  await settle(300);
  lv = await live(ev);
  check('out of sight, the page asks Android to wake it for what\'s due next', lv.wakes.length >= 1 && lv.wakes[lv.wakes.length - 1] > 0 && lv.wakes[lv.wakes.length - 1] <= card.endAt + 1000, { wakes: lv.wakes, end: card.endAt });
  await ev(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' }); document.dispatchEvent(new Event('visibilitychange')); });
  // Skip rest from the lock screen: the next step, said and shown.
  await ev(() => window.__gh.onLive('next'));
  await settle(1500);
  st = await step(ev);
  lv = await live(ev);
  card = lastCard(lv);
  check('Skip rest on the notification: the next step is on, in the app and on the lock screen', !!st && !st.rest && card.title === st.name.trim() && card.endAt === 0, { st, card });
  // A button the player has no answer for (this player can't pause): the Pause button goes.
  await ev(() => window.__gh.onLive('pause'));
  await settle(400);
  check('a Pause the player can\'t do takes the button away rather than leave it dead', lastCard(await live(ev)).pause === null, lastCard(await live(ev)));
  // The voice turned off in the player's menu: what's being said stops.
  const off = await menuTap(page, settle, ev, 'voice');
  const saidBefore = (await live(ev)).said.length;
  check('the player\'s menu has both, saying what a tap does', off.items.includes('Turn voice coach off') && off.items.includes('Turn lock-screen controls off'), off.items);
  check('Turn voice coach off: saved, and a toast says so', await ev(() => window.GH.ui.S.profile.prefs.live.voice === false) && /Voice coach off/.test(off.toast), off.toast);
  await ev(() => window.__gh.onLive('next'));
  await settle(3000);
  lv = await live(ev);
  check('nothing more is said, and the notification still follows', lv.said.length === saidBefore && lv.cards.length > 0, lv.said.slice(saidBefore));
  // Minimized (on a step, past any rest): the notification goes with the player.
  for (let i = 0; i < 3 && (await step(ev)).rest; i++) { await ev(() => { const b = document.querySelector('.player [data-act="plSkipRest"], .player [data-act="plContinue"]'); if (b) b.click(); }); await settle(1500); }
  await ev(() => window.GH.ui.act.plKeep());
  await settle(900);
  lv = await live(ev);
  check('the player put away: the notification goes', lastCard(lv).on === false && await ev(() => document.querySelector('.player').hidden), lastCard(lv));
  // And comes back with it.
  await ev(() => window.GH.ui.act.resumeWorkout());
  await settle(1200);
  lv = await live(ev);
  check('opened again: it\'s back, on the step the workout is at', lastCard(lv).on === true && lastCard(lv).title === (await step(ev)).name.trim(), lastCard(lv));
  await ctx.close();
}

section('Turned on in the middle of a workout');
{
  const { ctx, page, settle, ev } = await open({ notify: { permission: 'granted' } });
  await today(page);
  await settle(2500);
  await ev(() => window.GH.ui.act.startWorkout());
  await settle(1500);
  const st = await step(ev);
  const on = await menuTap(page, settle, ev, 'lock');
  check('the menu offers both, off as they are', on.items.includes('Turn voice coach on') && on.items.includes('Turn lock-screen controls on'), on.items);
  await until(ev, () => window.__live.cards.length > 0);
  await settle(600);
  let lv = await live(ev);
  check('Turn lock-screen controls on: the step already on screen is on the notification at once', await ev(() => window.GH.ui.S.profile.prefs.live.lock === true) && lv.cards.length === 1 && lv.cards[0].title === st.name.trim() && /Lock-screen controls on/.test(on.toast), { cards: lv.cards, toast: on.toast });
  await ev(() => window.Refract.toast.dismissAll());
  await menuTap(page, settle, ev, 'voice');
  lv = await live(ev);
  check('Turn voice coach on: it says so, and doesn\'t start counting a set already under way', lv.said.length === 1 && lv.said[0].text === 'Voice coach on.' && lv.voice.includes(true), lv.said);
  await settle(6000);
  check('(nothing more until the next move)', (await live(ev)).said.length === 1);
  await ctx.close();
}

section('Offered once, after the first workout finished');
{
  const { ctx, page, settle, ev } = await open();
  await today(page);
  // Today's workout done up to its check-in, then saved there.
  // (best: more on everything than the last time, so it brings new bests whatever the plan holds.)
  const finish = async (day, best) => {
    await ev(([d, more]) => { const B = window.GH.brain, U = window.GH.ui, S = U.S; B.startWorkout(S, U.today(), { now: Date.now() - 26 * 60000 - d }); if (more) for (const it of S.active.session.items) { const p = S.prog[it.fam]; if (p) (p.best = p.best || {})[it.moveId] = 1; } for (let g = 0; S.active && S.active.idx < S.active.steps.length && g < 400; g++) { const st = S.active.steps[S.active.idx]; B.completeStep(S, st.kind === 'test' ? { value: 12 } : more && st.kind === 'set' ? { [st.item.timed ? 'secs' : 'reps']: st.item.target + 5 } : {}); if (st.askRir) B.setRir(S, st.item, '2'); } U.save(true); U.openPlayer(); }, [day, best]);
    await until(ev, () => !!document.querySelector('#player [data-act="plSaveCheckin"]'));
    await settle(600);
    await page.click('#player [data-act="plSaveCheckin"]');
    await settle(1500);
  };
  const card = () => ev(() => { const c = document.querySelector('#player .live-ask'); return c && { text: c.innerText.replace(/\s+/g, ' '), on: [...c.querySelectorAll('input')].map((i) => `${i.dataset.k}:${i.checked}`).join() }; });
  await finish(0, true);
  const bests = await ev(() => { const S = window.GH.ui.S, l = S.log[S.log.length - 1], n = l.celebrate.filter((x) => x.kind === 'pr').length, c = [...document.querySelectorAll('#player .celebrate')].filter((x) => /new best/i.test(x.textContent)); return { n, cards: c.length, rows: c[0] ? c[0].querySelectorAll('li').length : 0, text: c[0] && c[0].innerText.slice(0, 80) }; });
  check('three new bests or more share one card, a line each', bests.n > 2 && bests.cards === 1 && bests.rows === bests.n && bests.text.startsWith(`${bests.n} new bests`), bests);
  const c = await card();
  check('the finish screen has one quiet card with both, off', c && /Hands-free next time\?/.test(c.text) && c.on === 'voice:false,lock:false' && /Settings, While you train/.test(c.text), c);
  await page.click('#player .live-ask input[data-k="voice"]', { force: true });
  await until(ev, () => (window.GH.ui.S.profile.prefs.live || {}).voice === true);
  check('its switch turns the voice coach on for the next workout, and leaves the other off', await ev(() => { const p = window.GH.ui.S.profile.prefs.live; return p.voice === true && p.lock !== true; }), await ev(() => window.GH.ui.S.profile.prefs.live));
  await page.click('#player [data-act="plClose"]');
  await settle(1200);
  // Another one, and another with both never touched: not asked again.
  await ev(() => { const S = window.GH.ui.S; S.log = S.log.filter((l) => l.day !== window.GH.ui.today()); delete S.profile.prefs.live; });
  await finish(3600000);
  check('never again after that, whatever the answer was', (await card()) === null && await ev(() => !!document.querySelector('#player [data-act="plClose"]')), await card());
  await ctx.close();
}

section('A plain browser');
{
  const a = await open({ browser: 'voice', live: { voice: true, lock: true } });
  await today(a.page);
  await a.settle(2500);
  await openTrain(a.page, a.settle, a.ev);
  const r = await a.ev(() => [...document.querySelectorAll('#screen .set-page[data-page="train"] li')].map((li) => `${(li.querySelector('.rf-list-title') || {}).textContent}: ${(li.querySelector('.rf-list-sub') || {}).textContent}`));
  check('the lock-screen controls are in the Android app, said plainly, with no switch', r.includes('Lock-screen controls: In the Gradient Health app on Android') && await a.ev(() => !document.querySelector('#screen input[data-k="lock"]')), r);
  await a.ev(() => window.GH.ui.act.startWorkout());
  await a.settle(1500);
  const spoken = await a.ev(() => window.__spoken);
  check('the voice is the browser\'s own', spoken.length >= 1 && /\.$/.test(spoken[0]), spoken);
  check('the player\'s menu has no lock-screen row there', await a.ev(() => window.GH.ui.liveMenu().map((x) => x.arg).join()) === 'voice');
  await a.ctx.close();
  const b = await open({ browser: 'silent' });
  await today(b.page);
  await b.settle(2500);
  await openTrain(b.page, b.settle, b.ev);
  await flip(b.page, b.settle, 'voice');
  check('a browser that can\'t speak: the voice stays off, and says why', await b.ev(() => window.GH.ui.S.profile.prefs.live === undefined || window.GH.ui.S.profile.prefs.live.voice !== true) && /No voice here/.test(flip.toast) && await b.ev(() => !document.querySelector('#screen input[data-k="voice"]').checked), flip.toast);
  await b.ctx.close();
}

section('No errors');
check('nothing was logged as an error', errors.length === 0, errors.slice(0, 5));

await browser.close();
await server.close();
done();
