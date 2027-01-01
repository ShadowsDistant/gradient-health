// Your plans in Chromium at phone size, someone five weeks in. Build a plan like a playlist: New
// plan's ready-made plans; the picker (a windowed list with a picture in every row from its first
// frame, Suggested for the day and the week, the muscle chips, a Filters menu with equipment and
// Only what I can do, forgiving search, a tray that takes one out with Undo, a how-to from a row's
// picture or a long press); sets and reps for this person; this week by muscle, where a short muscle
// opens the picker at it; closing the picker without Add (a toast, with Undo); one exercise's
// steppers, rest on one line and Replace; reordering by dragging and with the keyboard; a day's
// tools (fold, rename, move, duplicate, delete with Undo); set weekdays. Then use it and run its
// first day in the player to the check-in (targets move on), share it (one Share button that sends
// the plan's code in a short message, with Show QR code and Copy code beside it), get a friend's plan
// from their QR code's link through window.__gh.onLink (the preview with its swaps, Save, Use it now,
// and the same link twice), a newer version of it shared to the app as a message (what changed,
// Update with its progress and its place in the week kept, Undo, Keep both), add one with Paste, a
// typed code or a scan, ask the coach to build one (with a stand-in
// on-device model held to the moves this person can do), go back to the coach's plan, and pick the
// ready-made Full body plan, with the limits a plan keeps to (12 exercises a day, 6 days) saying
// why. No console errors. Screenshots of every screen go to build/ui-customplan/ for a visual pass.
// Usage: node test/ui-customplan.mjs [--dark] [--width=390] [--zoom=1.3]
import { createRequire } from 'node:module';
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { root, check, section, done, serveDist } from './lib.mjs';
import { seedBridge, seedState } from './fixtures.mjs';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')); }

const dark = process.argv.includes('--dark');
const width = Number((process.argv.find((a) => a.startsWith('--width=')) || '--width=390').split('=')[1]);
const zoom = Number((process.argv.find((a) => a.startsWith('--zoom=')) || '--zoom=1').split('=')[1]);
const tag = `${dark ? '-dark' : ''}${width !== 390 ? `-${width}` : ''}${zoom !== 1 ? '-zoom' : ''}`;
const OUT = join(root, 'build/ui-customplan');
if (!tag) rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

const server = await serveDist();
const browser = await chromium.launch();
const errors = [];
const ctx = await browser.newContext({ viewport: { width, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: dark ? 'dark' : 'light' });
const page = await ctx.newPage();
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.clock.install({ time: new Date('2026-10-19T08:10:00') });
await page.addInitScript(seedBridge);
// The share sheet and the clipboard, recorded.
await page.addInitScript(() => {
  const t = setInterval(() => {
    if (!window.AndroidBridge) return;
    clearInterval(t);
    window.__shared = [];
    window.AndroidBridge.shareText = (text, target) => { window.__shared.push({ text, target }); };
    window.AndroidBridge.copy = (text) => { window.__copied = text; return true; };
    // (And what Paste reads, with how often it was read.)
    window.__clip = ''; window.__pastes = 0;
    window.AndroidBridge.paste = () => { window.__pastes++; return window.__clip; };
  }, 1);
});
await page.goto(server.url);
await page.waitForSelector('.onboard:not([hidden])');
await page.evaluate(seedState);
await page.reload();
await page.waitForSelector('#screen[data-view="today"]');
const settle = async (ms = 700) => { await page.clock.runFor(ms); await page.waitForTimeout(Math.min(ms, 300)); };
// Until fn() in the page is true: sheets slide in real time while timers run on the test's clock,
// so this steps both.
const until = async (fn, arg, tries = 30) => {
  let v = await page.evaluate(fn, arg);
  for (let i = 0; i < tries && !v; i++) { await page.clock.runFor(100); await page.waitForTimeout(100); v = await page.evaluate(fn, arg); }
  return v;
};
// WebView's text zoom scales every font size; this does the same to what's on screen now.
const zoomText = async () => {
  if (zoom === 1) return;
  await page.evaluate((f) => {
    // Sizes are all read first, so a scaled parent doesn't scale its children twice.
    const els = [...document.querySelectorAll('body *')].filter((x) => !x.closest('svg') && !x.dataset.zoomed);
    const sizes = els.map((e) => parseFloat(getComputedStyle(e).fontSize));
    els.forEach((e, i) => { if (sizes[i]) { e.style.setProperty('font-size', `${sizes[i] * f}px`, 'important'); e.dataset.zoomed = '1'; } });
    window.dispatchEvent(new Event('resize'));
  }, zoom);
  await page.waitForTimeout(120);
};
const shot = async (name, keep) => {
  if (!keep) await page.evaluate(() => { if (!document.querySelector('dialog[open]')) document.getElementById('screen').scrollTop = 0; });
  await zoomText();
  await page.waitForTimeout(120);
  await page.screenshot({ path: join(OUT, `${name}${tag}.png`) });
};
const shotSheet = async (name) => {
  await zoomText();
  await page.screenshot({ path: join(OUT, `${name}${tag}.png`) });
  const more = await page.evaluate(() => { const b = document.querySelector('dialog[open] .rf-sheet-body'); return b ? b.scrollHeight - b.clientHeight : 0; });
  if (more > 40) {
    await page.evaluate(() => { const b = document.querySelector('dialog[open] .rf-sheet-body'); b.scrollTop = b.scrollHeight; });
    await page.waitForTimeout(250);
    await page.screenshot({ path: join(OUT, `${name}-end${tag}.png`) });
    await page.evaluate(() => { const b = document.querySelector('dialog[open] .rf-sheet-body'); b.scrollTop = 0; });
  }
};
const toasts = () => page.evaluate(() => [...document.querySelectorAll('.rf-toast')].map((t) => t.textContent.replace(/\s+/g, ' ').trim()).join(' | '));
// A toast's Undo, found by its words.
const undo = async (re) => { await page.evaluate((src) => { const t = [...document.querySelectorAll('.rf-toast')].reverse().find((x) => new RegExp(src).test(x.textContent)); const b = t && [...t.querySelectorAll('button')].find((x) => /Undo/.test(x.textContent)); if (b) b.click(); }, re.source); await settle(600); };
const S = (fn, arg) => page.evaluate(fn, arg);
const plan = () => S(() => { const U = window.GH.ui; return JSON.parse(JSON.stringify(window.GH.customPlan.get(U.S, U.route.arg))); });
const rows = (di) => page.evaluate((d) => [...document.querySelectorAll(`#screen .cp-exlist[data-day="${d}"] .cp-ex-name`)].map((e) => e.textContent), di);
const closeSheets = async () => { await page.evaluate(() => window.GH.ui.closeSheets()); await settle(600); };
// A day's options: the menu out of its ⋯ button, and one of them picked.
const dayMenu = async (key) => {
  await page.click(`#screen .cp-day[data-key="${key}"] [data-act="cpDayMenu"]`);
  await settle(600);
  return S(() => { const m = document.querySelector('.rf-menu:popover-open'); return m && { items: [...m.querySelectorAll('[role="menuitem"]')].map((b) => b.textContent.trim()), sheet: !!document.querySelector('dialog.gh-sheet[open]') }; });
};
const pickMenu = async (act) => {
  await page.click(`.rf-menu:popover-open [data-act="${act}"]`);
  await settle(800);
  await until(() => !document.querySelector('.rf-menu:popover-open'));
};

/* ------------------------------------------------------------------ the Plans page */
section('Your plans');
await page.click('.rf-tab[data-tab="plan"]');
await settle(900);
check('Plan\'s Make it yours opens Your plans', await page.locator('#screen [data-key="mine"] [data-act="openPlans"]').count() === 1);
await page.click('#screen [data-key="mine"] [data-act="openPlans"]');
await settle(900);
check('the Plans page opens', await S(() => window.GH.ui.route.view) === 'plans');
check('it says the coach\'s plan is in use', /In use\s*The coach's plan/.test(await page.locator('#screen .cp-inuse').innerText()));
check('with Build your own, Ask the coach and Add a shared plan', await page.locator('#screen .cp-make [data-act="cpNew"]').count() === 1 && await page.locator('#screen .cp-make [data-act="cpBuild"]').count() === 1 && await page.locator('#screen .cp-make [data-act="cpScan"]').count() === 1);
await shot('01-plans');

/* ------------------------------------------------------------------ building one */
section('Building a plan');
await page.click('#screen .cp-make [data-act="cpNew"]');
await settle(1500);
// Ready-made plans first, each built for this person, then an empty plan or a copy of the coach's.
const tpls = await S(() => [...document.querySelectorAll('dialog[open] .cp-tpls [data-act="cpNewTemplate"]')].map((b) => ({ id: b.dataset.arg, text: b.textContent.replace(/\s+/g, ' ').trim(), pics: [...b.querySelectorAll('.cp-thumb')].filter((h) => h.querySelector('img, svg')).length })));
check('New plan offers Full body, Upper and lower, Push, pull, legs and No equipment, each for your days and time', JSON.stringify(tpls.map((t) => t.id)) === '["full","upperlower","ppl","bodyweight"]' && tpls.every((t) => /\d days a week · about 25 min/.test(t.text)), tpls.map((t) => t.text));
check('each shows its moves once it\'s built (four pictures each)', tpls.every((t) => t.pics === 4), tpls.map((t) => t.pics));
check('then Start from scratch and Copy my current plan', await page.locator('dialog[open] [data-act="cpNewBlank"]').count() === 1 && await page.locator('dialog[open] [data-act="cpNewCopy"]').count() === 1);
await shotSheet('02-new');
await page.click('dialog[open] [data-act="cpNewBlank"]');
await settle(900);
check('an empty plan opens on its own page', await S(() => window.GH.ui.route.view) === 'planEdit' && (await plan()).days.length === 1);
await page.fill('#cpName', 'Morning strength');
await page.press('#cpName', 'Tab');
await settle(500);
check('renaming it saves the name', (await plan()).name === 'Morning strength' && /Morning strength/.test(await page.locator('#screen .cp-title').innerText()));
check('an empty plan can\'t be used yet, and says why', await page.locator('#screen [data-act="cpUse"]').count() === 0 && /Day 1 has no exercises yet/.test(await page.locator('#screen .cp-hero').innerText()));
// The name's limit, said kindly as it's reached.
await page.fill('#cpName', 'x'.repeat(40));
await settle(200);
check('a name at its 40 characters says so', /Names stop at 40 characters/.test(await page.locator('#screen .cp-names').innerText()));
await page.fill('#cpName', 'Morning strength');
await page.press('#cpName', 'Tab');
await settle(500);
check('and the note goes once it\'s shorter', !/Names stop/.test(await page.locator('#screen .cp-names').innerText()) && (await plan()).name === 'Morning strength');
// This week by muscle: an empty plan is short everywhere, and each gap is a way in.
const week0 = await S(() => [...document.querySelectorAll('#screen .cp-wk > li')].map((li) => ({ g: li.dataset.key.slice(3), status: li.dataset.status, button: !!li.querySelector('button[data-act="cpGap"]') })));
check('This week by muscle: seven groups, each a gap to add to while the plan is empty', week0.length === 7 && week0.every((w) => w.status === 'none' && w.button), week0);
await shot('03-empty');

// The picker: its first frame, from a real tap. Every tile on screen has a picture in it (a kept
// still, one of the same move in another size or look, or the flat figure), never a blank square.
await S(() => {
  document.addEventListener('click', (e) => {
    if (!e.target.closest || !e.target.closest('[data-act="cpAdd"]')) return;
    const d = document.querySelector('dialog[open].cp-picker');
    const hosts = d ? [...d.querySelectorAll('.cp-results .cp-thumb[data-move]')] : [];
    window.__first = { sheet: !!d, hosts: hosts.length, pictured: hosts.filter((h) => h.querySelector(':scope > img, :scope > svg')).length, rows: d ? d.querySelectorAll('.cp-row').length : 0 };
  }, { once: true });
});
await page.click('#screen [data-act="cpAdd"][data-arg="0"]');
const first = await S(() => window.__first);
check('the picker\'s first frame: a picture in every tile, not one blank', first && first.sheet && first.hosts >= 8 && first.pictured === first.hosts, first);
await settle(900);
check('it opens full height, a list of rows', await S(() => document.querySelector('dialog[open].cp-picker').dataset.size === 'full') && await page.locator('dialog[open] .cp-row').count() > 6);
check('by default only moves you can do', await S(() => [...document.querySelectorAll('dialog[open] .cp-row')].every((t) => !t.classList.contains('is-off'))));
// Only the rows near the screen are in the page, however long the list.
const win = await S(() => { const sc = document.querySelector('dialog[open] .cp-results'); return { rows: sc.querySelectorAll('.cp-row').length, tall: sc.scrollHeight, view: sc.clientHeight, all: window.GH.customPlan.catalog(window.GH.ui.S, window.GH.ui.today()).filter((x) => x.ok).length }; });
check(`windowed: ${win.rows} rows in the page for ${win.all} moves, the list as tall as all of them`, win.all > 150 && win.rows < 40 && win.tall > win.view * 10, win);
await S(() => { const sc = document.querySelector('dialog[open] .cp-results'); sc.scrollTop = sc.scrollHeight / 2; });
await settle(300);
const mid = await S(() => { const sc = document.querySelector('dialog[open] .cp-results'); const r = sc.getBoundingClientRect(); const rs = [...sc.querySelectorAll('.cp-row')]; return { rows: rs.length, seen: rs.filter((x) => { const b = x.getBoundingClientRect(); return b.bottom > r.top && b.top < r.bottom; }).length, blank: rs.filter((x) => !x.querySelector('.cp-thumb > img, .cp-thumb > svg')).length }; });
check('scrolled half-way, the rows there are in the page, with pictures, and the rest still aren\'t', mid.seen >= 4 && mid.rows < 40 && mid.blank === 0, mid);
await S(() => { const sc = document.querySelector('dialog[open] .cp-results'); sc.scrollTop = sc.scrollHeight; });
await settle(300);
await S(() => { const sc = document.querySelector('dialog[open] .cp-results'); sc.scrollTop = sc.scrollHeight; });
await settle(300);
const end = await S(() => { const sc = document.querySelector('dialog[open] .cp-results'); const vl = sc.querySelector('.cp-vl'); const r = sc.getBoundingClientRect(); const last = vl.lastElementChild; const b = last.getBoundingClientRect(); return { below: vl.style.paddingBottom, last: last.dataset.vkey, seen: b.top < r.bottom && b.bottom > r.top }; });
check('and at the end, the last rows, in sight', end.below === '0px' && /^r-/.test(end.last) && end.seen, end);
await S(() => { document.querySelector('dialog[open] .cp-results').scrollTop = 0; });
await settle(300);
// Suggested: for an empty day, the main move of the muscles the week leaves out, at your level.
const sug = await S(() => {
  const C = window.GH.customPlan, U = window.GH.ui, M = window.GH.moves;
  const cx = C.context(U.S, U.today());
  const ids = [...document.querySelectorAll('dialog[open] .cp-row.is-sug')].map((r) => r.dataset.id);
  return { head: !!document.querySelector('dialog[open] .cp-sec[data-vkey="h-sug"]'), ids, groups: [...new Set(ids.map((id) => M.MOVES[id].group))], ok: ids.every((id) => C.check(cx, id).ok), why: [...document.querySelectorAll('dialog[open] .cp-row.is-sug .cp-row-why')].map((w) => w.textContent) };
});
check('Suggested first: moves you can do for the muscles your week has none of yet', sug.head && sug.ids.length >= 4 && sug.groups.length >= 4 && sug.ok && sug.why.length === sug.ids.length && sug.why.every((w) => /None in your week yet/.test(w)), sug);
// Equipment: a menu out of the Filters button, from what the moves are done with.
await page.click('dialog[open] [data-act="cpKitMenu"]');
await settle(600);
const kitItems = await S(() => [...document.querySelectorAll('.rf-menu:popover-open [role="menuitem"]')].map((b) => b.textContent.trim()));
check('Filters: any equipment, the kinds of kit you have, and Only what I can do', JSON.stringify(kitItems) === JSON.stringify(['Any equipment', 'Body only', 'Dumbbells', 'Kettlebell', 'Bands', 'Only what I can do']), kitItems);
await shot('04-picker-filters', true);
await page.click('.rf-menu:popover-open [data-act="cpKit"][data-arg="db"]');
await settle(700);
const dbRows = await S(() => { const cat = window.GH.customPlan.catalog(window.GH.ui.S, window.GH.ui.today()); const ids = [...document.querySelectorAll('dialog[open] .cp-row')].map((r) => r.dataset.id); return { n: ids.length, all: ids.every((id) => cat.find((x) => x.id === id).kit.includes('db')), label: document.querySelector('dialog[open] .cp-kit').textContent.trim() }; });
check('Dumbbells: only moves done with dumbbells, and the button says so', dbRows.n > 5 && dbRows.all && dbRows.label === 'Dumbbells', dbRows);
await page.click('dialog[open] [data-act="cpKitMenu"]');
await settle(600);
await page.click('.rf-menu:popover-open [data-act="cpKit"][data-arg=""]');
await settle(600);
check('Any equipment takes the filter off', await S(() => document.querySelector('dialog[open] .cp-kit').textContent.trim()) === '');
// Search, forgiving: spacing, hyphens, plurals, the British name, a letter off, muscles and kit.
const searchFor = async (t) => { await page.fill('#cpQ', t); await settle(300); return S(() => [...document.querySelectorAll('dialog[open] .cp-row .cp-row-name')].map((e) => e.textContent)); };
const spell = {};
for (const t of ['pushup', 'push up', 'push-up', 'pushups', 'press-up']) spell[t] = (await searchFor(t))[0];
check('search: "pushup", "push up", "push-up", "pushups" and "press-up" all find the push-up first', Object.values(spell).every((n) => n === 'Push-up'), spell);
const dumbell = await searchFor('dumbell row');
check('a word a letter off finds its move ("dumbell row")', dumbell.includes('Bent-over row'), dumbell.slice(0, 5));
const glutes = await searchFor('glutes');
const kettle = await searchFor('kettlebell');
check('and a muscle ("glutes") or kit ("kettlebell") finds the moves that use it', glutes.includes('Glute bridge') && glutes.length > 10 && kettle.includes('Kettlebell deadlift') && kettle.length > 5, { glutes: glutes.length, kettle: kettle.length });
const order = await searchFor('squat goblet');
check('words in any order ("squat goblet")', order[0] === 'Goblet squat', order.slice(0, 3));
await searchFor('');
await shot('04-picker', true);
// Adding: three taps, each marked; the tray holds them, and the button says Add 3.
const tap = async (id, q) => { if (q != null) await searchFor(q); await page.click(`dialog[open] .cp-row-main[data-arg="${id}"]`); await settle(250); };
await tap('push_std', 'push-up');
await tap('row_db', 'bent-over row');
await tap('sq_goblet', 'goblet squat');
const tray1 = await S(() => ({ items: document.querySelectorAll('dialog[open] .cp-tray-item').length, fresh: document.querySelectorAll('dialog[open] .cp-tray-item.is-new').length, go: document.querySelector('dialog[open] [data-act="cpPickDone"]').textContent.trim(), n: document.querySelector('dialog[open] .cp-tray-n').textContent, marked: document.querySelectorAll('dialog[open] .cp-row.is-in').length }));
check('each tap adds one, marked on its row; the tray holds them, and Add 3', tray1.items === 3 && tray1.fresh === 3 && tray1.go === 'Add 3' && tray1.n === '3' && tray1.marked >= 1, tray1);
await tap('row_db', 'bent-over row');
check('tapping one just added takes it back out', await page.locator('dialog[open] .cp-tray-item').count() === 2);
await tap('row_db');
// The tray: a tap takes one out, with Undo.
await page.click('dialog[open] .cp-tray-item >> nth=0');
await settle(400);
const outT = await toasts();
check('a tap on one in the tray takes it out, with Undo', await page.locator('dialog[open] .cp-tray-item').count() === 2 && /Took out push-up/i.test(outT), outT);
await undo(/Took out push-up/);
check('and Undo puts it back where it was', await page.locator('dialog[open] .cp-tray-item').count() === 3 && await S(() => document.querySelector('dialog[open] .cp-tray-item').getAttribute('aria-label')) === 'Take out Push-up');
await shot('05-picker-tray', true);
// A how-to from the picture, over the picker, and back.
await page.click('dialog[open] .cp-row-fig >> nth=0');
await settle(900);
const how = await S(() => [...document.querySelectorAll('dialog[open] .rf-sheet-title')].map((t) => t.textContent));
check('a row\'s picture opens its how-to over the picker', how.length === 2 && how[0] === 'Add to day 1', how);
await page.keyboard.press('Escape');
await until(() => document.querySelectorAll('dialog[open]').length === 1);
check('and closing it comes back to the picker as it was', await S(() => document.querySelectorAll('dialog[open]').length === 1 && !!document.querySelector('dialog[open].cp-picker')) && await page.locator('dialog[open] .cp-tray-item').count() === 3);
// A long press on a row opens its how-to too, and doesn't add it.
{
  const lp = page.locator('dialog[open] .cp-row:not(.is-in) .cp-row-main >> nth=0');
  const id = await lp.getAttribute('data-arg');
  const box = await lp.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.clock.runFor(600);
  await page.waitForTimeout(300);
  await page.mouse.up();
  await settle(600);
  const lpHow = await S(() => [...document.querySelectorAll('dialog[open] .rf-sheet-title')].map((t) => t.textContent));
  const name = await S((x) => window.GH.moves.MOVES[x].name, id);
  check('a long press on a row opens its how-to, and doesn\'t add it', lpHow.length === 2 && lpHow[1] === name && await page.locator('dialog[open] .cp-tray-item').count() === 3 && !(await S((x) => document.querySelector(`dialog[open] .cp-row[data-id="${x}"]`).classList.contains('is-in'), id)), { lpHow, name });
  await page.keyboard.press('Escape');
  await until(() => document.querySelectorAll('dialog[open]').length === 1);
}
// Only what I can do, off: the rest show, marked with why.
await page.click('dialog[open] [data-act="cpKitMenu"]');
await settle(600);
await page.click('.rf-menu:popover-open [data-act="cpMine"]');
await settle(600);
await searchFor('barbell');
check('turning off Only what I can do shows the rest, marked with why', await page.locator('dialog[open] .cp-row.is-off').count() >= 3 && /needs a barbell/i.test(await page.locator('dialog[open] .cp-row.is-off .cp-row-meta >> nth=0').innerText()));
await shot('05-picker-all', true);
await searchFor('');
await page.click('dialog[open] [data-act="cpPickDone"]');
await settle(800);
check('Add: the day lists them in order', JSON.stringify(await rows(0)) === JSON.stringify(['Push-up', 'Goblet squat', 'Bent-over row']), await rows(0));
// Each came with sets and reps for this person: their goals' sets and their own level's reps.
const smart = await S(() => {
  const U = window.GH.ui, C = window.GH.customPlan, M = window.GH.moves, B = window.GH.brain;
  const p = C.get(U.S, U.route.arg);
  return p.days[0].items.map((it) => { const m = M.MOVES[it.move]; const st = U.S.prog[m.family]; const r = B.rangeFor(U.S, m, m.family, U.today()) || m.range || [1, 100]; return { it, want: C.defaults(U.S, it.move, U.today()), own: !!st && st.rung === it.move, ownReps: st ? Math.max(r[0], Math.min(r[1], st.reps)) : null }; });
});
// (1.15: the coach may have this person on other rungs of these ladders, a split squat for a goblet
// squat that's too light with 15 lb, say, so none of the three need be one they're doing.)
check('new ones come with sets and reps for you: your goals\' sets, and your own reps on a move you\'re doing', smart.every((x) => x.it.sets === x.want.sets && x.it.reps === x.want.reps) && smart.filter((x) => x.own).every((x) => x.it.reps === x.ownReps), smart);
const week1 = await S(() => Object.fromEntries([...document.querySelectorAll('#screen .cp-wk > li')].map((li) => [li.dataset.key.slice(3), li.dataset.status])));
check('This week by muscle follows: chest, back and legs have sets now', week1.chest !== 'none' && week1.back !== 'none' && week1.legs !== 'none' && week1.biceps === 'none', week1);
// A muscle that's short in the week: a tap opens the picker at it.
await page.evaluate(() => document.querySelector('#screen [data-act="cpGap"][data-arg="biceps"]').scrollIntoView({ block: 'center' }));
await settle(300);
await shot('03b-week', true);
await page.click('#screen [data-act="cpGap"][data-arg="biceps"]');
await settle(900);
const gapP = await S(() => {
  const d = document.querySelector('dialog[open].cp-picker');
  const M = window.GH.moves;
  const ids = [...d.querySelectorAll('.cp-row')].map((r) => r.dataset.id);
  const rail = d.querySelector('.cp-filters'), chip = rail.querySelector('[aria-checked="true"]');
  const rr = rail.getBoundingClientRect(), cr = chip.getBoundingClientRect();
  return { title: d.querySelector('.rf-sheet-title').textContent, chip: chip.textContent.trim(), seen: cr.left >= rr.left - 1 && cr.right <= rr.right + 1, all: ids.every((id) => M.MOVES[id].group === 'biceps'), n: ids.length };
});
check('a short muscle opens the picker at it: Biceps picked and in sight, biceps moves only', gapP.title === 'Add to day 1' && gapP.chip === 'Biceps' && gapP.seen && gapP.all && gapP.n >= 3, gapP);
await shot('05b-picker-gap', true);
// Closed without Add (its close button), what was added stays, and a toast says so, with Undo.
await page.click(`dialog[open] .cp-row-main[data-arg="${await S(() => document.querySelector('dialog[open] .cp-row:not(.is-in)').dataset.id)}"]`);
await settle(300);
await page.click('dialog[open].cp-picker [data-sheet-close]');
await settle(900);
const xT = await toasts();
check('closed with its close button, what was added stays, and a toast says so, with Undo', (await plan()).days[0].items.length === 4 && /Added 1 exercise to day 1/.test(xT) && /Undo/.test(xT), xT);
await undo(/Added 1 exercise/);
check('and Undo takes it back out', JSON.stringify(await rows(0)) === JSON.stringify(['Push-up', 'Goblet squat', 'Bent-over row']), await rows(0));

// One exercise: sets and reps with steppers, rest on one line.
await page.click('#screen .cp-exlist[data-day="0"] .cp-ex:nth-child(1) .cp-ex-row');
await settle(800);
await shotSheet('06-item');
const it0 = (await plan()).days[0].items[0];
await page.click('dialog[open] .cp-step:nth-child(1) .rf-stepper-btn[data-step="1"]');
await page.click('dialog[open] .cp-step:nth-child(2) .rf-stepper-btn[data-step="1"]');
await page.click('dialog[open] [data-act="cpRestStep"][data-arg="1"]');
await settle(500);
let p = await plan();
const restRow = await S(() => { const r = document.querySelector('dialog[open] .cp-rest'); const l = r.querySelector('.t-subhead').getBoundingClientRect(), c = r.querySelector('.cp-rest-ctl').getBoundingClientRect(); return { text: r.textContent.replace(/\s+/g, ' ').trim(), oneLine: c.top < l.bottom && l.top < c.bottom, auto: !!r.querySelector('[data-act="cpRestAuto"]') }; });
check('steppers set sets and reps, and rest steps up from Auto (90 s for a push-up) to 2 min', p.days[0].items[0].sets === it0.sets + 1 && p.days[0].items[0].reps === it0.reps + 1 && p.days[0].items[0].rest === 120 && /2 min/.test(restRow.text) && restRow.auto, { it: p.days[0].items[0], restRow });
check('rest is one line: its label, the stepper and Auto side by side', restRow.oneLine, restRow);
await page.click('dialog[open] [data-act="cpRestAuto"]');
await settle(300);
check('Auto takes it back', (await plan()).days[0].items[0].rest == null && /Auto/.test(await page.locator('dialog[open] .cp-rest').innerText()));
await page.click('dialog[open] [data-act="cpRestStep"][data-arg="-1"]');
await settle(300);
check('and a step down from Auto is 75 s', (await plan()).days[0].items[0].rest === 75);
await page.click('dialog[open] [data-act="cpRestStep"][data-arg="1"]');
await page.click('dialog[open] [data-act="cpRestStep"][data-arg="1"]');
await settle(300);
p = await plan();
await closeSheets();
const meta0 = await page.locator('#screen .cp-exlist[data-day="0"] .cp-ex:nth-child(1) .cp-ex-meta').innerText();
check('the row shows it', /\d+ × \d+ reps · rest 2 min/.test(meta0), meta0);
// A name inside a sentence ("Took out …", "In place of …", "Starts today with …").
const said = await S(() => ['Push-up', 'Russian twist', 'Staggered-stance RDL', 'V-up', 'Full body A'].map((n) => window.GH.ui.cpKit.inSentence(n)));
check('a name in a sentence: its first word in lower case, names and letters kept', JSON.stringify(said) === JSON.stringify(['push-up', 'Russian twist', 'staggered-stance RDL', 'V-up', 'full body A']), said);
// Replace: from its sheet, the picker says what it replaces and suggests the moves most like it.
await page.click('#screen .cp-exlist[data-day="0"] .cp-ex:nth-child(1) .cp-ex-row');
await settle(800);
await page.click('dialog[open] [data-act="cpReplace"]');
await settle(900);
const rep = await S(() => { const d = document.querySelector('dialog[open].cp-picker'); const M = window.GH.moves; return d && { title: d.querySelector('.rf-sheet-title').textContent, what: d.querySelector('.cp-replacing').innerText.replace(/\s+/g, ' ').trim(), head: (d.querySelector('.cp-sec[data-vkey="h-sug"]') || {}).textContent, sug: [...d.querySelectorAll('.cp-row.is-sug')].map((r) => r.dataset.id), chest: [...d.querySelectorAll('.cp-row.is-sug')].every((r) => M.MOVES[r.dataset.id].group === 'chest'), why: d.querySelectorAll('.cp-row-why').length, tray: !!d.querySelector('.cp-tray') }; });
check('Replace: the sheet says which one, the moves most like it first, and no tray', rep && rep.title === 'Replace exercise' && /^Replacing Push-up/.test(rep.what) && rep.head === 'Most like it' && rep.sug.length >= 3 && rep.chest && !rep.sug.includes('push_std') && !rep.tray, rep);
await shot('06b-replace', true);
const before = (await plan()).days[0].items[0];
await page.click(`dialog[open] .cp-row.is-sug .cp-row-main[data-arg="${rep.sug[0]}"]`);
await settle(800);
const after = (await plan()).days[0].items[0];
const repT = await toasts();
const toName = await S((x) => window.GH.moves.MOVES[x].name, rep.sug[0]);
check('a tap swaps it in place, keeping its sets and rest, with Undo', after.move === rep.sug[0] && after.sets === before.sets && after.rest === before.rest && repT.includes(`${toName} in`) && /In place of push-up/.test(repT), { before, after, repT });
await undo(/In place of push-up/);
check('and Undo puts the push-up back as it was', JSON.stringify((await plan()).days[0].items[0]) === JSON.stringify(before));

// Reorder: drag the last one to the top, then the keyboard.
await page.evaluate(() => document.querySelector('#screen .cp-exlist[data-day="0"]').scrollIntoView({ block: 'center' }));
await settle(300);
const grip = async (i) => { const b = await page.locator(`#screen .cp-exlist[data-day="0"] .cp-ex:nth-child(${i + 1}) .cp-grip`).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
const a = await grip(2), top = await grip(0);
await page.mouse.move(a.x, a.y);
await page.mouse.down();
for (let k = 1; k <= 8; k++) { await page.mouse.move(a.x, a.y + (top.y - 20 - a.y) * k / 8); await page.waitForTimeout(16); }
check('a row lifts while it\'s dragged', await page.locator('#screen .cp-ex[data-lifted]').count() === 1);
await shot('07-drag', true);
await page.mouse.up();
await settle(600);
check('dropping it on top moves it there', JSON.stringify(await rows(0)) === JSON.stringify(['Bent-over row', 'Push-up', 'Goblet squat']), await rows(0));
await page.focus('#screen .cp-exlist[data-day="0"] .cp-ex:nth-child(1) .cp-grip');
await page.keyboard.press('ArrowDown');
await settle(500);
check('the arrow keys move it too, and focus follows', JSON.stringify(await rows(0)) === JSON.stringify(['Push-up', 'Bent-over row', 'Goblet squat']) && await S(() => document.activeElement && document.activeElement.dataset.grip) === '0:1', await rows(0));

// A second day.
await page.click('#screen [data-act="cpAddDay"]');
await settle(700);
await page.click('#screen [data-act="cpAdd"][data-arg="1"]');
await settle(800);
check('a new day\'s picker suggests for the week: arms and abs, none of it yet', await S(() => [...document.querySelectorAll('dialog[open] .cp-row.is-sug')].some((r) => ['biceps', 'triceps', 'abs'].includes(window.GH.moves.MOVES[r.dataset.id].group))));
await tap('curl_std', 'curl');
await tap('tri_oh', 'overhead extension');
await page.click('dialog[open] [data-act="cpPickDone"]');
await settle(700);
await page.fill('#screen .cp-day[data-key="day-1"] .cp-day-title', 'Arms');
await page.press('#screen .cp-day[data-key="day-1"] .cp-day-title', 'Tab');
await settle(400);
check('day 2, named, with its two', JSON.stringify(await rows(1)) === JSON.stringify(['Dumbbell curl', 'Overhead extension']) && (await plan()).days[1].title === 'Arms', await rows(1));
// A day's tools: it folds to one line, and its options are in a menu out of its button.
await page.click('#screen .cp-day[data-key="day-0"] [data-act="cpDayFold"]');
await settle(500);
const folded = await S(() => { const d = document.querySelector('#screen .cp-day[data-key="day-0"]'); const s = d.querySelector('.cp-day-sum'); return { on: d.classList.contains('is-folded'), list: !!d.querySelector('.cp-exlist'), add: !!d.querySelector('[data-act="cpAdd"]'), sum: s ? s.textContent.replace(/\s+/g, ' ').trim() : '', exp: d.querySelector('.cp-day-fold').getAttribute('aria-expanded') }; });
check('a day folds to one line that names its exercises', folded.on && !folded.list && !folded.add && folded.exp === 'false' && folded.sum === '3 exercises: Push-up, bent-over row and goblet squat', folded);
await page.evaluate(() => document.querySelector('#screen .cp-day[data-key="day-0"]').scrollIntoView({ block: 'start' }));
await settle(300);
await shot('08a-folded', true);
await page.click('#screen .cp-day[data-key="day-0"] .cp-day-sum');
await settle(500);
check('and a tap on that line opens it again', await page.locator('#screen .cp-exlist[data-day="0"] .cp-ex').count() === 3 && await S(() => document.querySelector('#screen .cp-day[data-key="day-0"] .cp-day-fold').getAttribute('aria-expanded')) === 'true');
{
  const dm0 = await dayMenu('day-0');
  check('a day\'s options open as a menu out of its button: Rename day, Move day down, Duplicate day, Share this workout, Delete day', dm0 && !dm0.sheet && JSON.stringify(dm0.items) === JSON.stringify(['Rename day', 'Move day down', 'Duplicate day', 'Share this workout', 'Delete day']), dm0);
  await shot('08b-daymenu', true);
  await pickMenu('cpDayRename');
  check('Rename day puts the cursor in its name', await S(() => document.activeElement && document.activeElement.id) === 'cpDay0');
  await S(() => document.activeElement.blur());
  await settle(300);
  const dm1 = await dayMenu('day-1');
  check('the last day\'s menu: Move day up', dm1 && JSON.stringify(dm1.items) === JSON.stringify(['Rename day', 'Move day up', 'Duplicate day', 'Share this workout', 'Delete day']), dm1);
  await pickMenu('cpDayCopy');
  const dup = await plan();
  const dupT = await toasts();
  check('Duplicate day: a copy right after it, and a toast says where', dup.days.length === 3 && dup.days[2].title === 'Arms' && JSON.stringify(dup.days[2].items) === JSON.stringify(dup.days[1].items) && /Day 2 duplicated/.test(dupT) && /day 3 now/.test(dupT), { days: dup.days.map((d) => d.title), dupT });
  await dayMenu('day-2');
  await pickMenu('cpDayDelete');
  const delT = await toasts();
  check('Delete day: gone at once, with Undo', (await plan()).days.length === 2 && /Arms deleted/.test(delT), delT);
  await undo(/Arms deleted/);
  check('and Undo brings it back', (await plan()).days.length === 3 && await page.locator('#screen .cp-day').count() === 3);
  await dayMenu('day-2');
  await pickMenu('cpDayDelete');
  check('(deleted again: two days)', (await plan()).days.length === 2);
  await dayMenu('day-0');
  await pickMenu('cpDayMove');
  const moved = (await plan()).days.map((d) => d.title);
  await dayMenu('day-1');
  await pickMenu('cpDayMove');
  const back = (await plan()).days.map((d) => d.title);
  check('Move day down moves it, and Move day up puts it back', moved[0] === 'Arms' && back[1] === 'Arms' && !(await S(() => !!document.querySelector('.rf-menu:popover-open'))), { moved, back });
}
// Set days.
await page.click('#screen .cp-sched input[value="set"]', { force: true });
await settle(600);
p = await plan();
check('two days, the second named, on Monday and Thursday', p.days.length === 2 && p.days[1].title === 'Arms' && JSON.stringify(p.weekdays) === '[0,3]', { days: p.days.length, title: p.days[1].title, wd: p.weekdays });
await page.click('#screen .cp-wds [data-v="3"]');
await page.click('#screen .cp-wds [data-v="4"]');
await settle(500);
p = await plan();
check('picking other days moves day 2 to Friday', JSON.stringify(p.weekdays) === '[0,4]' && /day 2 on Fri/.test(await page.locator('#screen .cp-sched').innerText()), p.weekdays);
await page.evaluate(() => { document.getElementById('screen').scrollTop = 0; });
await settle(300);
await shot('08-plan');
await page.evaluate(() => { const s = document.getElementById('screen'); s.scrollTop = s.scrollHeight; });
await settle(300);
await shot('09-plan-days', true);

/* ------------------------------------------------------------------ using it */
section('Using it');
await page.evaluate(() => { document.getElementById('screen').scrollTop = 0; });
await page.click('#screen [data-act="cpUse"]');
await settle(700);
check('Use this plan puts it in use', await S(() => window.GH.ui.S.activePlan) === p.id && /Using Morning strength/.test(await toasts()), await toasts());
check('its page says so', /In use/.test(await page.locator('#screen .cp-hero').innerText()));
await page.evaluate(() => window.GH.ui.go('plan'));
await settle(900);
const w = await S(() => { const U = window.GH.ui, w = window.GH.planWeek(U.S, U.today()); return { kinds: w.days.map((d) => d.kind), titles: w.days.map((d) => d.title) }; });
check('the Plan tab follows it: Monday and Friday', w.kinds[0] === 'today' && w.kinds[4] === 'workout' && w.kinds[1] !== 'workout' && w.titles[4] === 'Arms', w);
check('with the plan above the week', /Your plan\s*Morning strength/.test(await page.locator('#screen .cp-banner').innerText()));
await settle(7000);
await shot('10-plan-tab');
await page.click('.rf-tab[data-tab="today"]');
await settle(900);
// (The plan's name is on the card; its exercises are a tap away, under See the exercises.)
check('Today shows the plan\'s first day', /Morning strength/.test(await page.locator('#screen .session').innerText()) && /Push-up/.test(await page.evaluate(() => document.querySelector('#screen .session .ex-list').textContent)));
await shot('11-today');

section('Running it in the player');
await page.click('#float [data-act="startWorkout"]');
await page.waitForSelector('.player:not([hidden]) .pl-name');
const pstate = () => page.evaluate(() => {
  const pl = document.querySelector('.player');
  const q = (sel) => pl.querySelector(sel);
  const t = q('.pl-actions [data-variant="tinted"]');
  return { checkin: !!(q('.rf-large-title') && q('.rf-large-title').textContent === 'Check-in'), act: t ? t.getAttribute('data-act') : null, rir: !!q('.pl-rir'), rirChosen: !!q('.pl-rir input:checked'), skipRest: !!q('[data-act="plSkipRest"]'), name: q('.pl-name') ? q('.pl-name').textContent : '' };
});
let guard = 0, rirAsked = 0, sawRest = false;
const names = new Set();
while (guard++ < 300) {
  const st = await pstate();
  if (st.checkin) break;
  if (st.name) names.add(st.name);
  if (st.rir && !st.rirChosen) { rirAsked++; if (rirAsked === 1) await shot('12-rest'); await page.click('.player .pl-rir input[value="3"]', { force: true }); await page.waitForTimeout(80); continue; }
  if (st.skipRest) { sawRest = true; await page.clock.fastForward(125000); await page.waitForTimeout(150); continue; }
  if (st.act === 'plStartTimer') { await page.click('.player [data-act="plStartTimer"]'); await page.clock.fastForward(3500); await page.waitForTimeout(100); await page.clock.fastForward(70000); await page.waitForTimeout(150); continue; }
  if (st.act === 'plStopEarly' || st.act === 'plCancelTimer') { await page.clock.fastForward(70000); await page.waitForTimeout(150); continue; }
  if (st.act) { await page.click(`.player [data-act="${st.act}"]`); await page.waitForTimeout(100); continue; }
  await page.waitForTimeout(150);
}
check('the player ran the plan\'s exercises', ['Push-up', 'Bent-over row', 'Goblet squat'].every((n) => names.has(n)), [...names]);
check('with rests and the how-many-more question on each', sawRest && rirAsked === 3, { sawRest, rirAsked });
check('to the check-in', (await pstate()).checkin);
await page.click('.player [data-act="plSaveCheckin"]');
await page.waitForSelector('.player .rf-large-title:has-text("Next time")', { timeout: 5000 });
const next = await page.locator('.player').innerText();
// (A number keeps to its unit and the arrow to its number: no-break spaces, which \s takes.)
check('Next time: its targets move on', /Push-up →\s\d+\sreps/.test(next) && /Goblet squat →\s\d+\sreps/.test(next), next.slice(0, 300));
await shot('13-next');
await page.click('.player [data-act="plClose"]');
await settle(900);
const logged = await S(() => { const U = window.GH.ui, S = U.S; const l = S.log.find((x) => x.type === 'workout' && x.day === U.today()); return l ? { title: l.title, moves: l.items.map((it) => it.moveId), done: window.GH.brain.isDone(l), prog: Object.keys(S.planProg[S.activePlan] || {}) } : null; });
check('the workout is saved and counts', logged && logged.done && logged.moves.join() === 'push_std,row_db,sq_goblet' && logged.prog.length === 3, logged);

/* ------------------------------------------------------------------ sharing */
section('Sharing');
await page.evaluate((id) => window.GH.ui.open('planEdit', id), p.id);
await settle(800);
await page.click('#topbar [data-act="cpShare"]');
await settle(900);
// The plan code: the plan as text to send in a message, read out or type.
const shareCode = await S(() => { const U = window.GH.ui, C = window.GH.customPlan; return C.toCode(C.get(U.S, U.route.arg)); });
const opened = await S(() => {
  const d = document.querySelector('dialog[open]'), body = d.querySelector('.rf-sheet-body');
  return { title: d.querySelector('.rf-sheet-title').textContent, what: d.querySelector('.cp-share-what').innerText, art: d.querySelectorAll('.cp-imp-head .cp-art .cp-thumb').length, btns: [...d.querySelectorAll('.cp-share .rf-btn')].map((b) => `${b.textContent.trim()}:${b.dataset.variant || 'plain'}`), qr: !!d.querySelector('.cp-qr'), code: !!d.querySelector('.cp-code'), text: d.querySelector('.cp-share').innerText, scrolls: body.scrollHeight > body.clientHeight + 1, wide: document.documentElement.scrollWidth > innerWidth };
});
check('the share sheet opens on the plan and one main button, Share, with Show QR code and Copy code as the quieter two', opened.title === 'Share this plan' && opened.btns.join() === 'Share:filled,Show QR code:plain,Copy code:plain' && opened.art >= 1, opened);
check('with the plan and who it\'s from', /Morning strength/.test(opened.what) && /2 days · 5 exercises · from Alex/.test(opened.what), opened.what);
check('not on a QR code or a wall of code: neither shows until it\'s asked for, it all fits without scrolling, and nothing is said about links', !opened.qr && !opened.code && !/GH1/.test(opened.text) && !/\blinks?\b/i.test(opened.text) && !opened.wide && (zoom !== 1 || !opened.scrolls), opened.text);
await shotSheet('14-share');
await page.click('dialog[open] [data-act="cpSend"]');
await settle(300);
const shared = await S(() => Object.assign({ n: window.__shared.length, haptics: window.__haptics.slice(-3) }, window.__shared.slice(-1)[0]));
check('Share opens Android\'s share sheet with a short message: who and what, how to add it, and the code on its own line', shared.text === `Alex shared a workout plan with you: Morning strength (2 days · 5 exercises).\nShare this message to Gradient Health, or copy it and tap Paste in Your plans.\n${shareCode}` && !shared.target && shared.haptics.includes('send'), shared);
check('with no web address in it', !/https?:|github|\blink\b/i.test(shared.text) && /^GH1/.test(shareCode));
const sharedBack = await S(async (t) => { const C = window.GH.customPlan, g = await C.readShared(t); return { name: g.plan.name, titles: g.plan.days.map((d, i) => C.titleOf(g.plan, i)), items: JSON.stringify(g.plan.days.map((d) => d.items)), from: g.plan.from, source: g.plan.source, wd: g.plan.weekdays, src: g.src, more: g.more }; }, shared.text);
check('the whole message reads back as the plan, and not who it\'s from (the code never says)', sharedBack.name === 'Morning strength' && sharedBack.titles.length === 2 && sharedBack.titles[1] === 'Arms' && sharedBack.items === JSON.stringify((await plan()).days.map((d) => d.items)) && !sharedBack.from && sharedBack.source === 'shared' && JSON.stringify(sharedBack.wd) === '[0,4]' && sharedBack.src === shareCode && sharedBack.more === 0, sharedBack);
const sid = (await plan()).sid;
check('the plan got its share id the first time it was shared', /^[a-z0-9]{8}$/.test(sid || ''), sid);
await S(() => { window.__copied = null; window.__haptics.length = 0; });
await page.click('dialog[open] [data-act="cpCopyCode"]');
await settle(300);
const copiedCode = await S(() => ({ text: window.__copied, haptics: window.__haptics.slice(), toast: [...document.querySelectorAll('.rf-toast')].map((t) => t.textContent).join(' | ') }));
check('Copy code puts it on the clipboard, with a toast and copy\'s haptic', copiedCode.text === shareCode && copiedCode.haptics.includes('copy') && /Code copied/.test(copiedCode.toast), copiedCode);
// The QR code, for someone next to you: it holds the app's own link (no web page), with the code
// written out under it.
const drawn = () => S(async () => {
  const U = window.GH.ui, C = window.GH.customPlan, d = document.querySelector('dialog[open]');
  const svg = d.querySelector('.cp-qr svg'), on = d.querySelector('.cp-share .rf-switch input');
  const name = on && on.checked ? 'Alex' : '';
  const plan = C.get(U.S, U.route.arg);
  const text = C.appLink(await C.encode(plan, { from: name }));
  const tmp = document.createElement('div');
  tmp.innerHTML = window.GH.qr.svg(text, { label: `A QR code for ${plan.name}`, cls: 'cp-qr-svg' });
  const back = (await C.decode(text)).plan;
  return { label: svg && svg.getAttribute('aria-label'), same: !!svg && svg.querySelector('path').getAttribute('d') === tmp.querySelector('path').getAttribute('d'), text, from: back.from, sid: back.sid, name: back.name, version: window.GH.qr.encode(text).version, w: svg ? Math.round(svg.getBoundingClientRect().width) : 0 };
});
await page.click('dialog[open] [data-act="cpShowQr"]');
await until(() => !!document.querySelector('dialog[open] .cp-qr svg path'));
await settle(700);
const qr = await drawn();
const qrBtn = await S(() => { const b = document.querySelector('dialog[open] [data-act="cpShowQr"]'); return { text: b.textContent.trim(), open: b.getAttribute('aria-expanded'), how: document.querySelector('dialog[open] .cp-qr-box > p').textContent }; });
check('Show QR code draws the plan\'s QR code, and says where it\'s scanned', /A QR code for Morning strength/.test(qr.label) && qr.w >= 200 && qrBtn.text === 'Hide QR code' && qrBtn.open === 'true' && qrBtn.how === 'They scan it in Gradient Health, under Your plans.', { qr, qrBtn });
check(`it holds the app's own link with the plan in it, which needs no web page (version ${qr.version})`, qr.same && /^gradienthealth:\/\/plan\?d=[A-Za-z0-9_-]+$/.test(qr.text) && qr.name === 'Morning strength' && qr.from === 'Alex' && qr.sid === sid && qr.version <= 12, qr);
const codeBox = await S(() => {
  const box = document.querySelector('dialog[open] .cp-code-box'), code = box.querySelector('.cp-code'), groups = [...code.children];
  const cs = getComputedStyle(code);
  return { text: groups.map((g) => g.textContent).join('-'), whole: groups.every((g) => g.getClientRects().length === 1 && g.textContent.length === 4), how: box.innerText, font: cs.fontFamily, nums: cs.fontVariantNumeric, fits: box.getBoundingClientRect().right <= innerWidth && code.scrollWidth <= code.clientWidth + 1 };
});
check(`with the code written out under it to read aloud or type (${shareCode.replace(/-/g, '').length} characters), in whole groups of four and even-width characters`, codeBox.text === shareCode && codeBox.whole && /mono/i.test(codeBox.font) && /tabular-nums/.test(codeBox.nums) && codeBox.fits && /Or they type this code/.test(codeBox.how), codeBox);
const foot = () => page.locator('dialog[open] .cp-share > p.t-footnote').last().innerText();
check('what each of them holds is said, the first name among it', /The code holds the days, the exercises and the names you gave them\. The QR code holds your first name too\. Nothing goes through a server\./.test(await foot()), await foot());
await shotSheet('14b-share-qr');
await page.evaluate(() => { const i = document.querySelector('dialog[open] .rf-list input[role="switch"]'); i.click(); });
await settle(500);
const noName = await drawn();
check('Show my name off: the QR code leaves it out, and the sheet no longer says it', !/from Alex/.test(await page.locator('dialog[open] .cp-share-what').innerText()) && noName.same && !noName.from && noName.text !== qr.text, noName);
check('and the line under it no longer names it', /the names you gave them\. Nothing goes through a server\./.test(await foot()), await foot());
await page.click('dialog[open] [data-act="cpSend"]');
await settle(300);
check('nor does the message', /^Here's a workout plan for you: Morning strength \(2 days · 5 exercises\)\.\n/.test(await S(() => window.__shared.slice(-1)[0].text)));
await page.click('dialog[open] [data-act="cpShowQr"]');
await settle(400);
check('Hide QR code puts it away again', await S(() => !document.querySelector('dialog[open] .cp-qr') && document.querySelector('dialog[open] [data-act="cpShowQr"]').textContent.trim() === 'Show QR code'));
// Where nothing can be shared to (no share sheet): the message is copied instead.
await S(() => { window.__noShare = window.AndroidBridge.shareText; delete window.AndroidBridge.shareText; window.__navShare = navigator.share; try { Object.defineProperty(navigator, 'share', { value: undefined, configurable: true }); } catch (e) { /* stays */ } window.__copied = null; });
await page.click('dialog[open] [data-act="cpSend"]');
await settle(300);
const fallback = await S(() => ({ copied: window.__copied, toast: [...document.querySelectorAll('.rf-toast')].map((t) => t.textContent).join(' | ') }));
check('with nowhere to share to, Share copies the message instead and says so', /^Here's a workout plan for you: Morning strength/.test(fallback.copied || '') && fallback.copied.endsWith(shareCode) && /Message copied/.test(fallback.toast), fallback);
await S(() => { window.AndroidBridge.shareText = window.__noShare; try { Object.defineProperty(navigator, 'share', { value: window.__navShare, configurable: true }); } catch (e) { /* stays */ } });
await closeSheets();

/* ------------------------------------------------------------------ getting one */
section('Getting a shared plan');
// A friend's plan, as their QR code holds it. A phone's camera that reads one opens the app with it
// (the app's own link, window.__gh.onLink); the app's scanner reads the same text.
const friendPlan = { name: 'Sam\'s gym split', note: 'Heavy first, then the rest.', weekdays: [1, 3, 5], sid: 'samsplit1', days: [
  { title: 'Upper', items: [{ move: 'bench_bb', sets: 4, reps: 6 }, { move: 'row_cable', sets: 3, reps: 10 }, { move: 'curl_std', sets: 3, reps: 12 }] },
  { title: 'Lower', items: [{ move: 'squat_bb', sets: 4, reps: 6 }, { move: 'hg_rdl', sets: 3, reps: 10 }] },
  { title: 'Core', items: [{ move: 'ab_deadbug', sets: 3, reps: 10 }, { move: 'side_plank', sets: 2, secs: 30 }] },
] };
const friend = await S(async (raw) => { const C = window.GH.customPlan; return C.appLink(await C.encode(C.normalize(raw).plan, { from: 'Sam' })); }, friendPlan);
check('other links go on to the next handler', await S(() => window.__gh.onLink('https://example.com/elsewhere')) === false);
check('a plan link is taken', /^gradienthealth:\/\/plan\?d=/.test(friend) && await S((l) => window.__gh.onLink(l), friend) === true);
await settle(1200);
check('the preview opens: Sam\'s 3-day plan', /Sam's 3-day plan/.test(await page.locator('dialog[open] .rf-sheet-title').innerText()));
const preview = await page.locator('dialog[open] .cp-import').innerText();
check('with its days and exercises', /Upper/.test(preview) && /Barbell bench press/.test(preview) && /Lower/.test(preview) && /Core/.test(preview));
check('and what replaces the moves you have no equipment for', /Floor press(, 3-sec lowering)? for you: needs a barbell, a bench and a squat rack/.test(preview) && await page.locator('dialog[open] .cp-imp-list .cp-swap').count() >= 3, preview.slice(0, 400));
check('a plan they don\'t have is simply saved: nothing about a newer version', await page.locator('dialog[open] .cp-upd').count() === 0 && (await page.locator('dialog[open] .cp-imp-btns .rf-btn').allInnerTexts()).map((t) => t.trim()).join() === 'Save to my plans');
await settle(1500);
await shotSheet('15-import');
await page.click('dialog[open] [data-act="cpImpSave"]');
await settle(600);
check('Save to my plans saves it, from Sam', /Saved to your plans/.test(await page.locator('dialog[open] .cp-saved').innerText()) && await S(() => window.GH.customPlan.list(window.GH.ui.S).some((x) => x.name === 'Sam\'s gym split' && x.from === 'Sam' && x.source === 'shared' && x.sid === 'samsplit1')));
await shotSheet('16-import-saved');
await page.click('dialog[open] [data-act="cpImpUse"]');
await settle(900);
check('Use it now switches to it and shows the Plan tab', await S(() => window.GH.ui.route.tab) === 'plan' && await S(() => window.GH.customPlan.get(window.GH.ui.S, window.GH.ui.S.activePlan).name) === 'Sam\'s gym split');
check('from tomorrow, since today\'s workout is done', /from tomorrow/.test(await page.locator('#screen .cp-banner').innerText()));
await S((l) => window.__gh.onLink(l), friend);
await settle(1200);
check('the same link again finds the saved copy', /Already in your plans/.test(await page.locator('dialog[open] .cp-import').innerText()) && await S(() => window.GH.customPlan.list(window.GH.ui.S).filter((x) => x.name === 'Sam\'s gym split').length) === 1);
await closeSheets();
// A web link as 1.14 and 1.15 made them still opens when it reaches the app.
const oldLink = `https://shadowsdistant.github.io/gradient-health/p/#${friend.split('?d=')[1]}`;
check('an older version\'s web link is still taken', await S((l) => window.__gh.onLink(l), oldLink) === true);
await until(() => !!document.querySelector('dialog[open] .cp-import'));
await settle(600);
check('and opens the same plan', /Already in your plans/.test(await page.locator('dialog[open] .cp-import').innerText()));
await closeSheets();

/* ------------------------------------------------------------------ a newer version of it */
section('A newer version of a plan you have');
const samId = await S(() => { const U = window.GH.ui; return window.GH.customPlan.list(U.S).find((x) => x.name === 'Sam\'s gym split').id; });
// As if Sam's plan had been the one in use since this morning, spread by the app (Monday, Wednesday,
// Friday), and today's workout its day 1: part-way through its week, a day done.
await S((id) => {
  const U = window.GH.ui, C = window.GH.customPlan, St = U.S;
  window.__planEvents = JSON.stringify(St.events.filter((e) => e.type === 'plan'));
  St.activePlan = null;
  C.update(St, id, (x) => { x.weekdays = null; });
  St.events = St.events.filter((e) => e.type !== 'plan').concat({ type: 'plan', day: U.today(), id, n: 3, wd: null });
  St.activePlan = id;
  // (With progress on two of its exercises: the curl, which the newer version keeps as it is, and
  // the RDL, which it asks fewer reps of.)
  St.planProg[id] = { 'curl_std:12': { reps: 13, short: 0, w: 1, n: 2, last: U.today() - 2 }, 'hg_rdl:10': { reps: 11, short: 0, w: 1, n: 1, last: U.today() - 2 } };
  U.save(true); U.render();
}, samId);
const weekOf = () => S((id) => { const U = window.GH.ui, B = window.GH.brain, C = window.GH.customPlan; const day = U.today(); return B.calendar(U.S, day).weeks[B.weekStart(day)].sessions.filter((x) => x.custom === id && !x.dropped).map((x) => `${C.parseTpl(x.tpl).idx + 1}@${x.day - B.weekStart(day)}${x.done ? ' done' : ''}`).join(', '); }, samId);
check('(the week before the newer version: day 1 done today, days 2 and 3 to come)', await weekOf() === '1@0 done, 2@2, 3@4', await weekOf());
// Sam sends it again a few days later, changed, as a message with the code in it: more bench, the
// curl out of day 1, an overhead extension in, a lighter RDL, and a fourth day.
const samV2 = { name: 'Sam\'s gym split', days: [
  { title: 'Upper', items: [{ move: 'bench_bb', sets: 5, reps: 5 }, { move: 'row_cable', sets: 3, reps: 10 }, { move: 'tri_oh', sets: 3, reps: 12 }] },
  { title: 'Lower', items: [{ move: 'squat_bb', sets: 4, reps: 6 }, { move: 'hg_rdl', sets: 3, reps: 8 }] },
  { title: 'Core', items: [{ move: 'ab_deadbug', sets: 3, reps: 10 }, { move: 'side_plank', sets: 2, secs: 30 }] },
  { title: 'Arms', items: [{ move: 'curl_std', sets: 3, reps: 12 }, { move: 'tri_oh', sets: 2, reps: 15 }] },
] };
const samCode = await S((raw) => window.GH.customPlan.toCode(raw), samV2);
const samMessage = `Sam shared a workout plan with you: Sam's gym split (4 days · 9 exercises).\nCopy this message, then tap Paste in Gradient Health, under Your plans.\n${samCode}`;
const logged0 = await S(() => JSON.stringify(window.GH.ui.S.log));
// It comes in the way a chat's Share hands it over: text shared to the app (the share target).
check('text shared to the app from another one is taken', await S((t) => window.__gh.onLink(`gradienthealth://share?t=${encodeURIComponent(t)}`), samMessage) === true);
await until(() => !!document.querySelector('dialog[open] .cp-import'));
await settle(900);
const upd = await S(() => {
  const d = document.querySelector('dialog[open]'), box = d.querySelector('.cp-upd');
  return { title: d.querySelector('.rf-sheet-title').textContent, eyebrow: box && box.querySelector('.cp-eyebrow').textContent.trim(), lines: box ? [...box.querySelectorAll('.cp-upd-list li')].map((li) => `${li.dataset.kind}: ${li.textContent.trim()}`) : [], marks: box ? box.querySelectorAll('.cp-upd-list li svg').length : 0, notes: box ? [...box.querySelectorAll(':scope > p.t-footnote')].map((x) => x.textContent) : [], btns: box ? [...box.querySelectorAll('.cp-imp-btns .rf-btn')].map((b) => `${b.textContent.trim()}:${b.dataset.variant || 'plain'}`) : [], save: !!d.querySelector('.cp-import > .cp-imp-btns'), wide: document.documentElement.scrollWidth > innerWidth, clipped: box ? [...box.querySelectorAll('li, .rf-btn')].some((x) => x.getBoundingClientRect().right > innerWidth) : true };
});
check('the preview knows it for a newer version of a plan of theirs', upd.title === 'A 4-day plan' && upd.eyebrow === 'A newer version of a plan you have', upd);
check('and says what changed in plain words: added, removed, sets and reps changed, a new day', JSON.stringify(upd.lines) === JSON.stringify([
  'add: Day 4 is new: Arms, 2 exercises.',
  'add: Overhead extension added to day 1.',
  'remove: Dumbbell curl removed from day 1.',
  'change: Barbell bench press on day 1: 5 sets of 5 reps, was 4 sets of 6 reps.',
  'change: Staggered-stance RDL on day 2: 8 reps, was 10.',
]) && upd.marks === 5 && !upd.wide && !upd.clipped, upd.lines);
check('what stays is said too, and where the week picks up: a day is done, so it carries on with day 2', upd.notes.join(' ') === 'Updating keeps your progress and every workout you\'ve logged. This week carries on with day 2.', upd.notes);
check('Update comes first, by the plan\'s name, and Keep both second', upd.btns.join() === 'Update Sam\'s gym split:filled,Keep both:plain' && !upd.save, upd.btns);
await settle(1200);
await shotSheet('16b-newer-version');
await S(() => { window.__haptics.length = 0; });
await page.click('dialog[open] [data-act="cpImpUpdate"]');
await settle(700);
const updated = await S((id) => {
  const U = window.GH.ui, C = window.GH.customPlan, B = window.GH.brain, St = U.S, pl = C.get(St, id), d = document.querySelector('dialog[open]');
  const e = C.eventAt(St, U.today() + 1);
  return { n: C.list(St).filter((x) => x.name === 'Sam\'s gym split').length, days: pl.days.map((x, i) => `${C.titleOf(pl, i)}:${x.items.map((it) => `${it.move} ${it.sets}x${it.reps || it.secs}`).join(' ')}`), from: pl.from, source: pl.source, note: pl.note, sid: pl.sid, wd: pl.weekdays, active: St.activePlan === id, prog: St.planProg[id], event: e && { day: e.day - U.today(), n: e.n, i: e.i }, tomorrow: B.todayPlan(St, U.today() + 1).tpl, log: JSON.stringify(St.log), saved: d.querySelector('.cp-saved') && d.querySelector('.cp-saved').innerText.replace(/\s+/g, ' ').trim(), upd: !!d.querySelector('.cp-upd'), toast: [...document.querySelectorAll('.rf-toast')].map((t) => t.textContent.replace(/\s+/g, ' ')).join(' | '), haptics: window.__haptics.slice() };
}, samId);
check('Update brings their plan up to it in place: one plan, the newer days and exercises', updated.n === 1 && updated.days.length === 4 && updated.days[0] === 'Upper:bench_bb 5x5 row_cable 3x10 tri_oh 3x12' && updated.days[3] === 'Arms:curl_std 3x12 tri_oh 2x15', updated.days);
check('still theirs as it was: from Sam, its note, its share id, in use', updated.from === 'Sam' && updated.source === 'shared' && updated.note === 'Heavy first, then the rest.' && updated.sid === 'samsplit1' && updated.active, updated);
const twoAgo = await S(() => window.GH.ui.today() - 2);
check('progress stays for the exercise that stays, and the changed one starts from its new reps at the weight they\'d reached', JSON.stringify(updated.prog['curl_std:12']) === JSON.stringify({ reps: 13, short: 0, w: 1, n: 2, last: twoAgo }) && JSON.stringify(updated.prog['hg_rdl:8']) === JSON.stringify({ reps: 8, short: 0, w: 1, n: 1, last: twoAgo }) && !!updated.prog['hg_rdl:10'], updated.prog);
check('no logged workout is lost', updated.log === logged0);
check('the week keeps its place: the four-day shape starts tomorrow at day 2, not at day 1 again', updated.event && updated.event.day === 1 && updated.event.n === 4 && updated.event.i === 1 && updated.tomorrow === `c:${samId}:1` && await weekOf() === '1@0 done, 2@1, 3@3, 4@4', { event: updated.event, week: await weekOf() });
check('the sheet says Updated, with a toast that can undo it, and save\'s haptic', /^Updated/.test(updated.saved || '') && !updated.upd && /Updated Sam's gym split/.test(updated.toast) && /Undo/.test(updated.toast) && updated.haptics.includes('save'), updated);
await shotSheet('16c-updated');
await undo(/Updated Sam's gym split/);
const undone2 = await S((id) => { const U = window.GH.ui, C = window.GH.customPlan, pl = C.get(U.S, id), d = document.querySelector('dialog[open]'); return { days: pl.days.length, curl: pl.days[0].items.map((it) => it.move).join(), prog: Object.keys(U.S.planProg[id]).sort().join(), upd: !!d.querySelector('.cp-upd'), saved: !!d.querySelector('.cp-saved') }; }, samId);
check('Undo puts the plan, its progress and the week back, and the preview offers the update again', undone2.days === 3 && undone2.curl === 'bench_bb,row_cable,curl_std' && undone2.prog === 'curl_std:12,hg_rdl:10' && undone2.upd && !undone2.saved && await weekOf() === '1@0 done, 2@2, 3@4', undone2);
await page.click('dialog[open] .cp-upd [data-act="cpImpSave"]');
await settle(600);
const both = await S(() => { const U = window.GH.ui, C = window.GH.customPlan; const l = C.list(U.S).filter((x) => x.name === 'Sam\'s gym split'); return { n: l.length, days: l.map((x) => x.days.length).sort().join(), saved: document.querySelector('dialog[open] .cp-saved').innerText.replace(/\s+/g, ' ').trim() }; });
check('Keep both saves it beside the one they have', both.n === 2 && both.days === '3,4' && /^Saved to your plans/.test(both.saved), both);
await closeSheets();
// (Back to one copy, and to the plan as it was in use before, for what follows.)
await S((id) => {
  const U = window.GH.ui, C = window.GH.customPlan, St = U.S;
  for (const x of C.list(St).filter((y) => y.name === 'Sam\'s gym split' && y.id !== id)) C.remove(St, x.id, U.today());
  St.activePlan = null;
  C.update(St, id, (x) => { x.weekdays = [1, 3, 5]; });
  St.events = St.events.filter((e) => e.type !== 'plan').concat(JSON.parse(window.__planEvents));
  St.activePlan = id;
  delete St.planProg[id];
  U.save(true); U.render();
}, samId);
await settle(500);
// Shared text with no plan in it, and with a code that doesn't check out.
await S(() => { window.__haptics.length = 0; });
check('text with no plan in it is taken too', await S(() => window.__gh.onLink(`gradienthealth://share?t=${encodeURIComponent('See you at the gym at 6?')}`)) === true);
await until(() => /No plan in that message/.test([...document.querySelectorAll('.rf-toast')].map((t) => t.textContent).join(' ')));
const nothing = await S(() => ({ toast: [...document.querySelectorAll('.rf-toast')].map((t) => t.textContent.replace(/\s+/g, ' ')).join(' | '), sheets: document.querySelectorAll('dialog.gh-sheet[open]').length }));
check('and says so kindly, with what would work, and no sheet', /No plan in that message/.test(nothing.toast) && /Share a message that has a plan code in it\. A code starts with GH\./.test(nothing.toast) && nothing.sheets === 0, nothing);
await S((c) => window.__gh.onLink(`gradienthealth://share?t=${encodeURIComponent(`here ${c.replace(/.$/, (x) => (x === 'Z' ? 'Y' : 'Z'))}`)}`), samCode);
await until(() => /couldn't be opened/.test([...document.querySelectorAll('.rf-toast')].map((t) => t.textContent).join(' ')));
check('a shared code with a typo says that instead', /That plan couldn't be opened/.test(await toasts()) && /That code has a typo\. Check it and try again\./.test(await toasts()), await toasts());
check('an empty share is taken too, and opens nothing', await S(() => window.__gh.onLink('gradienthealth://share?t=')) === true && await S(() => document.querySelectorAll('dialog.gh-sheet[open]').length) === 0);
await settle(400);

/* ------------------------------------------------------------------ the coach builds one */
section('Ask the coach');
// A stand-in on-device model: it answers with the draft's days (moves its grammar allows, and the
// draft's own sets, so it keeps to the plan's checks whatever the draft holds), named its own way,
// and picks two of the reasons the app offered it.
await page.evaluate(() => {
  const GH = window.GH;
  window.__grammar = null;
  window.__asked = null;
  GH.llm = {
    MODELS: [], available: () => ({ ok: true, reason: '' }), installed: async () => [{ id: 'stand-in' }], load: async () => ({}),
    chat: async (messages, opts) => {
      window.__grammar = opts.grammar;
      window.__asked = messages.map((m) => m.content).join('\n');
      const draft = JSON.parse(messages[messages.length - 1].content.split('\nDraft: ')[1]);
      return JSON.stringify({ because: ['b2', 'b1'], name: 'Arms first, knees easy', days: draft.days.map((d, k) => ({ title: `Day ${String.fromCharCode(65 + k)}`, items: d.items })) });
    },
  };
  GH.deviceCoach.pick = () => 'stand-in';
  GH.ui.S.ai.mode = 'device';
});
await page.evaluate(() => window.GH.ui.open('plans'));
await settle(800);
await page.click('#screen .cp-make [data-act="cpBuild"]');
await page.waitForSelector('dialog[open] .cp-ask', { timeout: 10000 });
await settle(800);
check('the coach shows what it already knows', /Equipment/.test(await page.locator('dialog[open] .cp-knows').innerText()) && /dumbbells 10\/15 lb/.test(await page.locator('dialog[open] .cp-knows').innerText()));
const asks = await S(() => {
  const d = document.querySelector('dialog[open]');
  const picked = (g) => [...g.querySelectorAll('[aria-checked="true"], [aria-pressed="true"], input:checked')].map((x) => (x.closest('label') || x).textContent.trim());
  return {
    rows: [...d.querySelectorAll('.cp-quick')].map((g) => ({ label: g.querySelector('p').textContent, options: [...g.querySelectorAll('.rf-chip, .rf-segment')].map((x) => x.textContent.trim()), picked: picked(g), named: g.getAttribute('aria-labelledby') === g.querySelector('p').id })),
    above: d.querySelector('.cp-quicks').compareDocumentPosition(d.querySelector('#cpAskQ')) & 4,
    knows: [...d.querySelectorAll('.cp-knows-list > li')].map((li) => li.firstElementChild.textContent),
    foot: d.querySelector('.cp-knows > p:last-of-type').textContent,
  };
});
check('three quick choices above the field: what you want most, how it should feel, what to leave out', asks.rows.length === 3 && asks.rows.map((r) => r.label).join() === 'What you want most,How it should feel,Leave out' && asks.rows.every((r) => r.named) && !!asks.above, asks.rows.map((r) => r.label));
check('each already set from what the app knows: their first goal, steady, nothing left out', asks.rows[0].options[0] === 'Abs' && asks.rows[0].options.includes('A bit of everything') && JSON.stringify(asks.rows[0].picked) === '["Abs"]' && JSON.stringify(asks.rows[1].options) === '["Easy to keep up","Steady","Push me"]' && asks.rows[1].picked.length === 1 && asks.rows[2].options.includes('Knees') && asks.rows[2].picked.length === 0, asks.rows);
check('what the coach uses is who this is, as a model is told: their weights, the days they train, what they do', asks.knows.includes('Goals') && asks.knows.includes('Your weights') && asks.knows.includes('Schedule') && asks.knows.includes('Age') && /stays on your phone/.test(asks.foot), asks.knows);
await shotSheet('17-build');
// Three taps: arms, easy to keep up, knees left out. Then a few words.
await page.click('dialog[open] .cp-quick:nth-child(1) [data-arg="arms"]');
await page.click('dialog[open] .cp-quick:nth-child(2) [data-arg="easy"]');
await page.click('dialog[open] .cp-quick:nth-child(3) [data-v="knee"]');
await settle(300);
await page.fill('#cpAskQ', '3 days, 30 minutes');
await page.click('dialog[open] [data-act="cpBuildGo"]');
await settle(1500);
const built = await page.locator('dialog[open] .cp-import').innerText();
check('it builds a plan and a model refines it', /Arms first, knees easy/.test(built) && /with the on-device AI/.test(built), built.slice(0, 300));
const told = await S(() => window.__asked);
check('the model was told what they picked, who they are and the rules for them', /They picked: wants most: bigger arms; how it should feel: easy to keep up; leave out: knees/.test(told) && /About them:\n- Age: /.test(told) && /1 to 3 sets of an exercise, never more than 3 in a day/.test(told) && /REASONS\nb1: /.test(told), told.slice(0, 400));
const why = await S(() => {
  const d = document.querySelector('dialog[open]');
  return { title: (d.querySelector('.cp-why-box .t-subhead') || {}).textContent, lines: [...d.querySelectorAll('.cp-why-box .cp-why > li')].map((li) => li.textContent.trim()), days: [...d.querySelectorAll('.cp-imp-day .cp-day-why')].map((x) => x.textContent), sets: Math.max(...window.GH.customPlan.BUILD ? [...d.querySelectorAll('.cp-imp-ex .cp-ex-meta')].map((x) => Number((/^(\d+)/.exec(x.textContent) || [0, 0])[1])) : [0]), fixes: !!d.querySelector('.cp-fixes') };
});
check('the plan says why it\'s theirs: the lines the model picked, in the app\'s own words', why.title === 'Why it\'s yours' && why.lines.length === 2 && why.lines.every((l) => /^You/.test(l)) && why.lines.some((l) => /You want your arms/.test(l)), why.lines);
check('and what each day is for', why.days.length === 3 && why.days.every((l) => l.length > 5 && /\.$/.test(l)), why.days);
check('easy to keep up: no exercise has more than 3 sets, and nothing was put right', why.sets <= 3 && why.sets >= 1 && !why.fixes, why);
const gramOk = await S(() => {
  const C = window.GH.customPlan, U = window.GH.ui;
  const ids = [...window.__grammar.split('\n').find((l) => l.startsWith('move ::=')).matchAll(/\\"([a-z0-9_]+)\\"/g)].map((m) => m[1]);
  const S2 = JSON.parse(JSON.stringify(U.S)); S2.profile.careful = ['knee'];
  const cx = C.context(S2, U.today());
  return { n: ids.length, ok: ids.every((id) => C.check(cx, id).ok), jump: ids.includes('sq_jump'), days: (window.__grammar.match(/ day /g) || []).length, sets: /\[1-3\]/.test(window.__grammar), picks: /^pick ::= /m.test(window.__grammar) };
});
check('the model could only use moves this person can do, for three days, with the rules\' sets and reasons by id', gramOk.n > 10 && gramOk.n <= 60 && gramOk.ok && !gramOk.jump && gramOk.days === 3 && gramOk.sets && gramOk.picks, gramOk);
await shotSheet('18-build-plan');
await page.click('dialog[open] [data-act="cpBuildSave"]');
await settle(600);
check('Save keeps it, built by the coach, with its reasons', /Saved to your plans/.test(await page.locator('dialog[open] .cp-saved').innerText()) && await S(() => window.GH.customPlan.list(window.GH.ui.S).some((x) => x.source === 'coach' && x.name === 'Arms first, knees easy' && x.why && x.why.length === 2 && x.days.every((d) => d.why))));
await page.click('dialog[open] [data-act="cpBuildOpen"]');
await settle(900);
check('Edit it opens it like any plan', await S(() => window.GH.ui.route.view) === 'planEdit' && /Arms first, knees easy/.test(await page.locator('#screen .cp-title').innerText()));
const page1 = await S(() => ({ card: (document.querySelector('#screen .cp-why-card') || {}).innerText || '', days: [...document.querySelectorAll('#screen .cp-day .cp-day-why')].map((x) => x.textContent) }));
check('its page says Why this plan, and what each day is for', /Why this plan/.test(page1.card) && /You want your arms/.test(page1.card) && page1.days.length === 3, page1);
await shot('19-coach-plan');
// Changing an exercise takes the reasons off: they were about the plan as built.
await S(() => { const U = window.GH.ui, C = window.GH.customPlan; C.update(U.S, U.route.arg, (p) => { p.days[0].items[0].sets = p.days[0].items[0].sets === 1 ? 2 : 1; }, U.today()); U.render(); });
await settle(500);
check('change an exercise and the reasons go', await page.locator('#screen .cp-why-card').count() === 0 && await page.locator('#screen .cp-day .cp-day-why').count() === 0);
// A model that asks for six sets of an arm exercise: the app keeps it to the rules and says so.
await page.evaluate(() => {
  window.GH.llm.chat = async (messages) => {
    const draft = JSON.parse(messages[messages.length - 1].content.split('\nDraft: ')[1]);
    return JSON.stringify({ because: ['b1'], name: 'Six of everything', days: draft.days.map((d, k) => ({ title: d.title, items: d.items.map((it, n) => (k === 0 && n === 0 ? Object.assign({}, it, { sets: 6 }) : it)) })) });
  };
});
await page.evaluate(() => window.GH.ui.back());
await settle(700);
await page.click('#screen .cp-make [data-act="cpBuild"]');
await page.waitForSelector('dialog[open] .cp-ask', { timeout: 10000 });
await settle(700);
await page.fill('#cpAskQ', '3 days, 30 minutes');
await page.click('dialog[open] [data-act="cpBuildGo"]');
await settle(1500);
const fixed = await S(() => { const d = document.querySelector('dialog[open]'); return { title: (d.querySelector('.cp-fixes .t-subhead') || {}).textContent, lines: [...d.querySelectorAll('.cp-fixes li')].map((x) => x.textContent), name: d.querySelector('.cp-name').textContent, most: Math.max(...[...d.querySelectorAll('.cp-imp-ex .cp-ex-meta')].map((x) => Number((/^(\d+)/.exec(x.textContent) || [0, 0])[1]))) }; });
check('a model\'s six sets: kept to 4, and the sheet says in plain words what the app adjusted', fixed.name === 'Six of everything' && fixed.title === 'The app checked the on-device AI\'s plan and adjusted it' && fixed.lines.some((l) => /^Kept .+ to 4 sets on day 1/.test(l)) && fixed.most <= 4, fixed);
await shotSheet('18b-build-adjusted');
await closeSheets();
// A model's answer that breaks the rules is dropped, and the app's own plan stands.
await page.evaluate(() => { window.GH.llm.chat = async () => JSON.stringify({ name: 'Bad', note: '', days: [{ title: 'X', items: [{ move: 'sq_jump', sets: 3, reps: 10 }, { move: 'bench_bb', sets: 3, reps: 10 }] }] }); });
await page.click('#screen .cp-make [data-act="cpBuild"]');
await page.waitForSelector('dialog[open] .cp-ask', { timeout: 10000 });
await settle(700);
await page.click('dialog[open] .cp-quick:nth-child(1) [data-arg="arms"]');
await page.click('dialog[open] .cp-quick:nth-child(3) [data-v="knee"]');
await page.fill('#cpAskQ', '3 days');
await page.click('dialog[open] [data-act="cpBuildGo"]');
await settle(1500);
const kept = await page.locator('dialog[open] .cp-import').innerText();
check('a model answer with moves they can\'t do is dropped: the coach\'s own plan stands, with its own reasons', /3-day plan for bigger arms/.test(kept) && !/Bad/.test(kept) && /Built by the coach\n/.test(kept + '\n') && /Why it's yours/.test(kept) && /You're careful with your knees/.test(kept) && !/adjusted it/.test(kept), kept.slice(0, 400));
await closeSheets();

/* ------------------------------------------------------------------ back to the coach */
section('Back to the coach\'s plan');
await page.evaluate(() => window.GH.ui.render());
await settle(500);
await page.click('#screen .cp-inuse [data-act="cpCoach"]');
await settle(700);
check('back to the coach\'s plan', await S(() => window.GH.ui.S.activePlan) === null && /Back to the coach's plan/.test(await toasts()));
check('the Plans page shows the coach\'s plan in use and your plans saved', /The coach's plan/.test(await page.locator('#screen .cp-inuse').innerText()) && await page.locator('#screen .cp-plan').count() === 3);
await shot('20-plans-saved');
await page.evaluate(() => window.GH.ui.go('plan'));
await settle(900);
const w2 = await S(() => { const U = window.GH.ui, w = window.GH.planWeek(U.S, U.today()); return { banner: !!document.querySelector('#screen .cp-banner'), next: w.next.days.filter((d) => d.kind === 'workout').map((d) => d.title) }; });
check('the Plan tab has the coach\'s week again', !w2.banner && w2.next.length === 4 && !w2.next.includes('Upper'), w2);
await page.click('#screen [data-key="mine"] [data-act="openPlans"]');
await settle(800);
await page.click('#screen .cp-plan:nth-child(1) [data-act="cpOpen"]');
await settle(800);
await page.click('#topbar [data-act="cpMenu"]');
await settle(600);
await page.click('dialog[open] [data-act="cpDelete"]');
await settle(900);
// At once, with Undo (no question first: the toast's Undo is the way back).
check('deleting a plan: at once, no question, with Undo', await S(() => window.GH.customPlan.list(window.GH.ui.S).length) === 2 && /Plan deleted/.test(await toasts()) && await S(() => !document.querySelector('dialog.rf-dialog[open]')), await toasts());
// (Its own toast's Undo: the one from going back to the coach's plan, just before, can still be up.)
await undo(/Plan deleted/);
await settle(300);
check('and Undo brings it back', await S(() => window.GH.customPlan.list(window.GH.ui.S).length) === 3);
await page.click('#screen .cp-plan:nth-child(1) [data-act="cpOpen"]');
await settle(800);
await page.click('#topbar [data-act="cpMenu"]');
await settle(600);
await page.click('dialog[open] [data-act="cpDelete"]');
await settle(900);

/* ------------------------------------------------------------------ a ready-made plan */
section('A ready-made plan, and the limits');
await page.evaluate(() => { if (window.GH.ui.route.view !== 'plans') window.GH.ui.open('plans'); });
await settle(800);
await page.click('#screen .cp-make [data-act="cpNew"]');
await settle(1500);
await page.click('dialog[open] [data-act="cpNewTemplate"][data-arg="full"]');
await settle(900);
const full = await S(() => {
  const U = window.GH.ui, C = window.GH.customPlan, pl = C.get(U.S, U.route.arg), cx = C.context(U.S, U.today());
  return { view: U.route.view, name: pl.name, source: pl.source, titles: pl.days.map((d) => d.title), n: pl.days.map((d) => d.items.length), ok: pl.days.every((d) => d.items.every((it) => C.check(cx, it.move).ok)), mins: pl.days.map((d, i) => C.minutes(U.S, pl, i, U.today())), use: !!document.querySelector('#screen [data-act="cpUse"]') };
});
check('Full body: its own page, a day for each of your four, A to D, every move one you can do', full.view === 'planEdit' && full.name === 'Full body' && full.source === 'you' && JSON.stringify(full.titles) === '["Full body A","Full body B","Full body C","Full body D"]' && full.n.every((k) => k >= 3) && full.ok && full.use, full);
check('each about your 25 minutes', full.mins.every((m) => m >= 20 && m <= 30), full.mins);
check('and a toast says it\'s ready', /Full body is ready/.test(await toasts()), await toasts());
await shot('21a-template');
// Twelve exercises a day: the 13th says why, and so does the day.
await page.click('#screen [data-act="cpAdd"][data-arg="0"]');
await settle(900);
const room = 12 - (await plan()).days[0].items.length;
for (let i = 0; i < room; i++) { await S(() => document.querySelector('dialog[open] .cp-row:not(.is-in) .cp-row-main').click()); await settle(150); }
check('the tray fills to 12 of 12', await S(() => document.querySelector('dialog[open] .cp-tray-n').textContent) === '12' && /of 12/.test(await S(() => document.querySelector('dialog[open] .cp-tray-of').textContent)));
await S(() => document.querySelector('dialog[open] .cp-row:not(.is-in) .cp-row-main').click());
await settle(400);
const fullDay = await toasts();
check('a 13th says the day is full, and why', /Day 1 is full/.test(fullDay) && /12 exercises is the most a day holds/.test(fullDay) && await S(() => document.querySelector('dialog[open] .cp-tray-n').textContent) === '12', fullDay);
await shot('21b-picker-full', true);
await page.click('dialog[open] [data-act="cpPickDone"]');
await settle(800);
check('the day says so where Add exercises was', /That's 12, the most a day holds/.test(await page.locator('#screen .cp-day[data-key="day-0"]').innerText()) && await page.locator('#screen [data-act="cpAdd"][data-arg="0"]').count() === 0);
// Six days a plan.
await page.click('#screen [data-act="cpAddDay"]');
await settle(700);
await page.click('#screen [data-act="cpAddDay"]');
await settle(700);
const six = await S(() => ({ days: document.querySelectorAll('#screen .cp-day').length, note: (document.querySelector('#screen .cp-limit[data-key="addday"]') || {}).textContent, add: !!document.querySelector('#screen [data-act="cpAddDay"]') }));
check('six days: Add a day gives way to why', six.days === 6 && !six.add && /Six days is the most a plan holds, so there's always a day to rest/.test(six.note), six);
const dm6 = await dayMenu('day-0');
check('and a day can\'t be duplicated then', dm6 && !dm6.items.includes('Duplicate day') && dm6.items.includes('Delete day'), dm6);
await pickMenu('cpDayRename');
await S(() => document.activeElement && document.activeElement.blur());
await page.evaluate(() => { const s = document.getElementById('screen'); s.scrollTop = s.scrollHeight; });
await settle(300);
await shot('21c-six-days', true);

/* ------------------------------------------------------------------ Paste, a typed code, a scan */
section('Adding a plan: Paste, a typed code, a scan');
{
const CODE = /^GH[0-9A-HJKMNP-TV-Z]{2}(-[0-9A-HJKMNP-TV-Z]{4})+$/;
// A friend's plan as a code: a day at the pull-up bar (this person has none) and a dumbbell day.
const friendCode = await S(() => window.GH.customPlan.toCode({ name: 'Garage days', weekdays: [1, 4], days: [
  { title: 'Bar', items: [{ move: 'pull_up', sets: 3, reps: 5 }, { move: 'push_std', sets: 3, reps: 12 }, { move: 'pull_hang', sets: 2, secs: 20 }] },
  { title: '', items: [{ move: 'sq_goblet', sets: 3, reps: 12 }, { move: 'curl_std', sets: 3, reps: 10, rest: 45 }] },
] }));
const field = () => S(() => { const d = document.querySelector('dialog[open]'), say = d.querySelector('#cpCodeSay'); return { v: d.querySelector('#cpCodeIn').value, say: say.textContent, tone: say.dataset.tone || '', see: !d.querySelector('[data-act="cpCodeSee"]').disabled }; });
await page.evaluate(() => window.GH.ui.open('plans'));
await settle(800);
check('the tile names the two quick ways in', /Add a shared plan\s*Paste a code or scan one/.test(await page.locator('#screen .cp-make [data-act="cpScan"]').innerText()));
await S(() => { window.__clip = ''; window.__pastes = 0; });
await page.click('#screen .cp-make [data-act="cpScan"]');
await settle(900);
const enter = await S(() => { const d = document.querySelector('dialog[open]'), f = d.querySelector('#cpCodeIn'); return { title: d.querySelector('.rf-sheet-title').textContent, btns: [...d.querySelectorAll('.cp-enter .rf-btn')].map((b) => `${b.textContent.trim()}:${b.dataset.variant || 'plain'}${b.hidden ? ':hidden' : ''}${b.disabled ? ':off' : ''}`), icons: d.querySelectorAll('.cp-enter .cp-imp-btns .rf-btn svg path').length, label: d.querySelector('label[for="cpCodeIn"]').textContent, how: d.querySelector('.cp-enter-how').textContent, say: d.querySelector('#cpCodeSay').textContent, caps: f.getAttribute('autocapitalize'), correct: f.getAttribute('autocorrect'), spell: f.getAttribute('spellcheck'), complete: f.getAttribute('autocomplete'), camera: !!d.querySelector('video'), size: parseFloat(getComputedStyle(f).fontSize), font: getComputedStyle(f).fontFamily, pastes: window.__pastes }; });
check('a small sheet: Paste first, Scan a QR code beside it, then a field for a code typed by hand, with See the plan waiting', enter.title === 'Add a shared plan' && enter.btns.join() === 'Paste:filled,Scan a QR code:plain,See the plan:filled:off' && enter.icons >= 2 && enter.label === 'Or type the code' && enter.how === 'Copy the message the plan came in, then tap Paste.' && !enter.camera && /^It starts with GH\./.test(enter.say) && !/\blinks?\b/i.test(enter.say + enter.how), enter);
check('the field is big, in even-width characters, and nothing corrects, completes or spell-checks it', enter.size >= 17 && /mono/i.test(enter.font) && enter.caps === 'characters' && enter.correct === 'off' && enter.spell === 'false' && enter.complete === 'off', enter);
check('opening it reads nothing: the clipboard is read on a tap of Paste and never before', enter.pastes === 0, enter.pastes);
await shotSheet('23-code-enter');
// Paste with nothing copied, with a message that has no plan in it, and with a code that's off by a
// character: each is said under the field, and nothing opens.
await S(() => { window.__haptics.length = 0; });
await page.click('dialog[open] [data-act="cpCodePaste"]');
await settle(300);
const none0 = Object.assign(await field(), { pastes: await S(() => window.__pastes), haptics: await S(() => window.__haptics.slice()) });
check('Paste with nothing copied says what to copy', none0.say === 'Nothing to paste yet. Copy the message the plan came in, then tap Paste.' && none0.tone === 'caution' && none0.pastes === 1 && !none0.see && none0.v === '' && none0.haptics.includes('deny'), none0);
await S(() => { window.__clip = 'See you at the gym at 6?'; });
await page.click('dialog[open] [data-act="cpCodePaste"]');
await settle(300);
const none1 = await field();
check('a message with no plan in it says so, kindly, and stays out of the field', none1.say === 'There\'s no plan in what you copied. Copy the whole message the plan came in, then tap Paste.' && none1.tone === 'caution' && none1.v === '' && !none1.see, none1);
await shotSheet('23b-paste-none');
const offByOne = friendCode.replace(/.$/, (c) => (c === 'Z' ? 'Y' : 'Z'));
await S((c) => { window.__clip = c; }, offByOne);
await page.click('dialog[open] [data-act="cpCodePaste"]');
await settle(300);
const near = await field();
check('a pasted code with a typo goes into the field with what\'s wrong, to put right', near.v === offByOne && near.say === 'That code has a typo. Check it and try again.' && near.tone === 'caution' && !near.see && await S(() => document.querySelectorAll('dialog.gh-sheet[open]').length) === 1, near);
await page.fill('#cpCodeIn', '');
await settle(200);
// Typed as someone would: small letters, no hyphens.
const typed = friendCode.replace(/-/g, '').toLowerCase();
await page.locator('#cpCodeIn').pressSequentially(typed.slice(0, 10));
await settle(200);
const part = await field();
check('it groups itself as it\'s typed, in capitals, and a code on its way isn\'t called a typo', part.v === friendCode.slice(0, 12) && part.say === 'Keep going to the end of the code.' && !part.tone && !part.see, part);
await page.locator('#cpCodeIn').pressSequentially(typed.slice(10, 16));
await settle(200);
const group = await field();
check('at the end of a group it says what to check if that was all of it', group.v === friendCode.slice(0, 19) && group.say === 'Not a whole code yet. If that\'s all of it, check it for a typo.' && !group.tone && !group.see, group);
await page.locator('#cpCodeIn').pressSequentially(typed.slice(16));
await settle(300);
const whole = await field();
check('the moment it\'s whole it says what it holds, and See the plan is ready', whole.v === friendCode && whole.say === 'Garage days · 2 days · 5 exercises' && whole.tone === 'positive' && whole.see, whole);
await shotSheet('24-code-whole');
// One wrong character.
await page.fill('#cpCodeIn', friendCode.replace(/.$/, (c) => (c === 'Z' ? 'Y' : 'Z')));
await settle(200);
await S(() => { window.__haptics.length = 0; });
await page.press('#cpCodeIn', 'Enter');
await settle(300);
const typo = Object.assign(await field(), { toast: await toasts(), haptics: await S(() => window.__haptics.slice()) });
check('a wrong character says so next to the field, not in a toast, and See the plan waits', typo.say === 'That code has a typo. Check it and try again.' && typo.tone === 'caution' && !typo.see && !/typo/.test(typo.toast) && typo.haptics.includes('deny'), typo);
await shotSheet('25-code-typo');
await page.fill('#cpCodeIn', 'my plan is in the other room');
await settle(200);
const words = await field();
check('words that aren\'t a code say so', words.say === 'That isn\'t a plan code. A code starts with GH.' && words.tone === 'caution' && !words.see, words);
await page.fill('#cpCodeIn', await S(() => window.GH.planCode.seal([2, 7, 31, 0, 12, 5, 9, 30, 1])));
await settle(200);
const newer = await field();
check('a code from a newer version says to update', newer.say === 'It was shared from a newer version of the app. Update Gradient Health to open it.' && newer.tone === 'caution' && !newer.see, newer);
// A whole message in the field is read too (the one shared earlier), and so is a web link an older
// version made.
await page.fill('#cpCodeIn', shared.text);
await settle(400);
const viaMessage = await field();
check('a whole message typed or pasted into the field is read too', viaMessage.say === 'Morning strength · 2 days · 5 exercises' && viaMessage.see, viaMessage);
await page.fill('#cpCodeIn', `Open it in Gradient Health: ${oldLink}`);
await settle(400);
const viaLink = await field();
check('and so is a web link from an older version', viaLink.say === 'Sam\'s gym split · 3 days · 7 exercises' && viaLink.see, viaLink);
await page.fill('#cpCodeIn', '');
await settle(200);
// One tap: the clipboard holds a whole message with the code in it, and Paste goes straight to the plan.
await S((c) => { window.__clip = `Sam: Here's my plan, try it!\n“${c.toLowerCase()}”.\nSee you Monday`; window.__pastes = 0; window.__haptics.length = 0; }, friendCode);
await page.click('dialog[open] [data-act="cpCodePaste"]');
await until(() => !!document.querySelector('dialog[open] .cp-import'));
await settle(900);
const prev = await S(() => { const d = document.querySelector('dialog[open]'), kit = d.querySelector('.cp-needs'); return { title: d.querySelector('.rf-sheet-title').textContent, text: d.querySelector('.cp-import').innerText, kit: kit && kit.innerText.replace(/\s+/g, ' ').trim(), btn: kit && kit.querySelector('[data-act="cpImpKit"]').textContent.trim(), swaps: d.querySelectorAll('.cp-imp-list .cp-swap').length, sheets: document.querySelectorAll('dialog.gh-sheet[open]').length }; });
check('Paste reads the clipboard once and opens the plan it finds there, in one tap', await S(() => window.__pastes) === 1 && prev.title === 'A 2-day plan' && prev.sheets === 1 && /Garage days/.test(prev.text) && /Pull-up/.test(prev.text) && /Tue and Fri/.test(prev.text) && await S(() => window.__haptics.includes('success')), prev);
check('the equipment it uses that isn\'t theirs is named, with "I have this"', prev.kit && /^Uses a pull-up bar, which isn't in your equipment\. Those exercises are swapped for the closest you can do, shown below\./.test(prev.kit) && prev.btn === 'I have this' && prev.swaps === 2, prev);
await settle(1200);
await shotSheet('26-code-preview');
await page.click('dialog[open] [data-act="cpImpKit"]');
await page.waitForSelector('.onboard:not([hidden]) .rf-large-title', { timeout: 5000 });
await settle(700);
const editor = await S(() => ({ text: document.querySelector('.onboard').innerText, sheets: document.querySelectorAll('dialog[open]').length, save: document.querySelector('.ob-actions [data-variant="tinted"]').textContent.trim() }));
check('"I have this" opens the equipment editor, Where you train', /Where do you train\?/.test(editor.text) && /Pull-up bar/.test(editor.text) && editor.sheets === 0 && editor.save === 'Save', editor.text.slice(0, 200));
await S(() => { [...document.querySelectorAll('.onboard .rf-switch')].find((r) => /Pull-up bar/.test(r.textContent)).querySelector('input').click(); });
await settle(500);
await page.click('.ob-actions [data-variant="tinted"]');
await until(() => !!document.querySelector('dialog[open] .cp-import'));
await settle(900);
const again = await S(() => { const d = document.querySelector('dialog[open]'); return { title: d.querySelector('.rf-sheet-title').textContent, bar: window.GH.ui.S.profile.equipment.bar, kit: !!d.querySelector('.cp-needs'), swaps: d.querySelectorAll('.cp-imp-list .cp-swap').length, setup: document.getElementById('onboard').hidden }; });
check('and saving there comes back to the preview, checked again: nothing is swapped now', again.title === 'A 2-day plan' && again.bar === true && !again.kit && again.swaps === 0 && again.setup, again);
await page.click('dialog[open] [data-act="cpImpSave"]');
await settle(600);
const kept = await S(() => { const U = window.GH.ui, p = window.GH.customPlan.list(U.S).find((x) => x.name === 'Garage days'); return p && { source: p.source, wd: p.weekdays, rest: p.days[1].items[1].rest, titles: p.days.map((d) => d.title), saved: document.querySelector('dialog[open] .cp-saved').innerText }; });
check('Save to my plans keeps it as it was written', kept && kept.source === 'shared' && JSON.stringify(kept.wd) === '[1,4]' && kept.rest === 45 && kept.titles.join('|') === 'Bar|' && /Saved to your plans/.test(kept.saved), kept);
await closeSheets();
// (No bar again, as before, for what follows.)
await S(() => { const U = window.GH.ui; U.S.profile.equipment.bar = false; U.save(true); U.render(); });
await settle(400);
// Typed in full, See the plan opens it (here, one they have now).
await page.evaluate(() => window.GH.ui.act.cpScan());
await settle(900);
await page.fill('#cpCodeIn', friendCode.toLowerCase());
await page.press('#cpCodeIn', 'Enter');
await settle(300);
await page.click('dialog[open] [data-act="cpCodeSee"]');
await until(() => !!document.querySelector('dialog[open] .cp-import'));
await settle(600);
check('a code typed in full: See the plan opens the preview in the sheet\'s place', (await page.locator('dialog[open] .rf-sheet-title').innerText()) === 'A 2-day plan' && await S(() => document.querySelectorAll('dialog.gh-sheet[open]').length) === 1 && /Already in your plans/.test(await page.locator('dialog[open] .cp-import').innerText()));
await closeSheets();
// Without the app's shell (a browser): Paste shows only where the clipboard may be read, and works the same.
await S(() => { window.__bridgePaste = window.AndroidBridge.paste; delete window.AndroidBridge.paste; });
await page.evaluate(() => window.GH.ui.act.cpScan());
await settle(900);
const pasteShown = await until(() => !document.querySelector('dialog[open] [data-act="cpCodePaste"]').hidden);
await S((c) => { navigator.clipboard.readText = async () => `Here's my plan: ${c.toLowerCase()}. Try it!`; }, friendCode);
await page.click('dialog[open] [data-act="cpCodePaste"]');
await until(() => !!document.querySelector('dialog[open] .cp-import'));
await settle(600);
check('in a browser, Paste shows where the clipboard may be read and opens the plan the same way', pasteShown && (await page.locator('dialog[open] .rf-sheet-title').innerText()) === 'A 2-day plan');
await closeSheets();
await S(() => { window.AndroidBridge.paste = window.__bridgePaste; });

section('One workout: shared on its own, and added to a plan');
const garage = await S(() => { const U = window.GH.ui; return window.GH.customPlan.list(U.S).find((x) => x.name === 'Garage days').id; });
await page.evaluate((id) => window.GH.ui.open('planEdit', id), garage);
await settle(900);
await dayMenu('day-0');
await pickMenu('cpDayShare');
await until(() => !!document.querySelector('dialog[open] .cp-share'));
await settle(600);
await page.click('dialog[open] [data-act="cpShowQr"]');
await until(() => !!document.querySelector('dialog[open] .cp-share .cp-qr svg'));
await settle(600);
const oneDay = await S(() => { const d = document.querySelector('dialog[open]'); return { title: d.querySelector('.rf-sheet-title').textContent, what: d.querySelector('.cp-share-what').innerText.replace(/\s+/g, ' '), code: [...d.querySelectorAll('.cp-code > span')].map((g) => g.textContent).join('-'), qr: d.querySelector('.cp-qr svg').getAttribute('aria-label') }; });
check(`a day's menu has Share this workout: the share sheet for that day alone (its code: ${oneDay.code.replace(/-/g, '').length} characters)`, oneDay.title === 'Share this workout' && /^Bar 1 day · 3 exercises/.test(oneDay.what) && CODE.test(oneDay.code) && oneDay.code.replace(/-/g, '').length <= 32 && /A QR code for Bar/.test(oneDay.qr), oneDay);
await shotSheet('27-share-workout');
await page.click('dialog[open] [data-act="cpSend"]');
await settle(300);
const sentDay = await S(() => window.__shared.slice(-1)[0].text);
check('its message calls it a workout, and the plan it came out of gets no share id for it', /^(Alex shared a workout|Here's a workout) (with|for) you: Bar \(1 day · 3 exercises\)\.\n/.test(sentDay) && sentDay.endsWith(`\n${oneDay.code}`) && (await plan()).sid === undefined, sentDay);
const dayBack = await S(async (c) => (await window.GH.customPlan.decode(c)).plan, oneDay.code);
check('and the code holds just that day, named for it', dayBack.days.length === 1 && dayBack.name === 'Bar' && dayBack.days[0].title === 'Bar' && dayBack.days[0].items.map((it) => it.move).join() === 'pull_up,push_std,pull_hang' && (await plan()).days.length === 2, dayBack);
await closeSheets();
// Entered like any code: it can be saved as a plan, or go into one of theirs.
await page.evaluate(() => window.GH.ui.act.cpScan());
await settle(900);
await page.fill('#cpCodeIn', oneDay.code.toLowerCase().replace(/-/g, ' '));
await page.press('#cpCodeIn', 'Enter');
await settle(300);
await page.click('dialog[open] [data-act="cpCodeSee"]');
await until(() => !!document.querySelector('dialog[open] .cp-import'));
await settle(900);
const offer = await S(() => { const d = document.querySelector('dialog[open]'); return { title: d.querySelector('.rf-sheet-title').textContent, name: d.querySelector('.cp-imp-head .cp-name').textContent, btns: [...d.querySelectorAll('.cp-imp-btns .rf-btn')].map((b) => b.textContent.trim()) }; });
check('a one-day code previews like any plan: Save to my plans, or Add it to a plan', offer.title === 'A 1-day plan' && offer.name === 'Bar' && offer.btns.join('|') === 'Save to my plans|Add it to a plan', offer);
await shotSheet('28-workout-preview');
await page.click('dialog[open] [data-act="cpImpAdd"]');
await settle(600);
const hosts = await S(() => { const m = document.querySelector('.rf-menu:popover-open'); return m && [...m.querySelectorAll('[role="menuitem"]')].map((b) => b.textContent.trim()); });
check('Add it to a plan lists their plans with room for a day (not the one with six)', hosts && hosts.includes('Garage days') && !hosts.includes('Full body') && hosts.length === await S(() => { const U = window.GH.ui; return window.GH.customPlan.list(U.S).filter((p) => p.days.length < 6).length; }), hosts);
await shot('28b-workout-hosts', true);
await page.click(`.rf-menu:popover-open [data-act="cpImpAddTo"][data-arg="${garage}"]`);
await settle(1000);
const added = await S(() => { const U = window.GH.ui, p = window.GH.customPlan.get(U.S, U.route.arg); return { view: U.route.view, name: p.name, titles: p.days.map((d) => d.title), last: p.days[p.days.length - 1].items.map((it) => it.move).join(), wd: p.weekdays, sheets: document.querySelectorAll('dialog.gh-sheet[open]').length, cards: document.querySelectorAll('#screen .cp-day').length, toast: [...document.querySelectorAll('.rf-toast')].map((t) => t.textContent).join(' | ') }; });
check('the workout goes in as that plan\'s last day, which opens, and a toast says where', added.view === 'planEdit' && added.name === 'Garage days' && added.titles.join('|') === 'Bar||Bar' && added.last === 'pull_up,push_std,pull_hang' && added.wd === null && added.sheets === 0 && added.cards === 3 && /Added to Garage days/.test(added.toast) && /It's day 3 now/.test(added.toast), added);
await page.evaluate(() => { const s = document.getElementById('screen'); s.scrollTop = s.scrollHeight; });
await settle(300);
await shot('29-workout-added', true);
await undo(/Added to Garage days/);
const undone = await plan();
check('and Undo takes it out again, weekdays and all', undone.days.length === 2 && JSON.stringify(undone.weekdays) === '[1,4]', undone);
// The app's own link can carry a code where it carried a link's data.
const codeLink = `gradienthealth://plan?c=${friendCode}`;
check('a link with a code in it is taken like any plan link', await S((l) => window.__gh.onLink(l), codeLink) === true && await S(() => window.__gh.onLink('gradienthealth://plan?c=nothing')) === false);
await until(() => !!document.querySelector('dialog[open] .cp-import'));
await settle(600);
check('and opens the plan it holds (here, one they have already)', (await page.locator('dialog[open] .rf-sheet-title').innerText()) === 'A 2-day plan' && /Already in your plans/.test(await page.locator('dialog[open] .cp-import').innerText()));
await closeSheets();
// The other way in: the scanner (no camera here), whose own field takes a code as well as a link.
await page.evaluate(() => window.GH.ui.act.cpScan());
await settle(900);
await page.click('dialog[open] [data-act="cpScanQr"]');
await until(() => !!document.querySelector('dialog.sc-sheet[open] .sc-wrap'));
await settle(900);
await S(() => { const d = document.querySelector('dialog.sc-sheet[open]'); if (d.querySelector('.sc-type').hidden) d.querySelector('[data-act="scanType"]').click(); });
await settle(300);
const scanner = await S(() => { const d = document.querySelector('dialog.sc-sheet[open]'); return { title: d.querySelector('.rf-sheet-title').textContent, label: d.querySelector('.sc-type label').textContent, sheets: document.querySelectorAll('dialog.gh-sheet[open]').length }; });
await page.fill('dialog.sc-sheet[open] #scCode', friendCode.toLowerCase().replace(/-/g, ' '));
await page.press('dialog.sc-sheet[open] #scCode', 'Enter');
await until(() => !!document.querySelector('dialog[open] .cp-import'));
await settle(600);
check('Scan a QR code opens the scanner in the sheet\'s place, and its own field takes a code too', scanner.title === 'Scan a plan code' && scanner.label === 'Plan code' && scanner.sheets === 1 && (await page.locator('dialog[open] .rf-sheet-title').innerText()) === 'A 2-day plan', scanner);
await closeSheets();
}

/* ------------------------------------------------------------------ a link that starts the app */
section('A link that starts the app');
const joLink = await S(async () => {
  const C = window.GH.customPlan;
  const plan = C.normalize({ name: 'Lunch break', days: [{ title: 'Quick one', items: [{ move: 'push_std', sets: 3, reps: 10 }, { move: 'sq_goblet', sets: 3, reps: 12 }] }] }).plan;
  return C.appLink(await C.encode(plan, { from: 'Jo' }));
});
// The link MainActivity was started with, as AndroidBridge.pendingLink() gives it.
const startedWith = (l) => {
  try { sessionStorage.setItem('pending-link', l); } catch (e) { /* ignore */ }
  if (window.AndroidBridge) window.AndroidBridge.pendingLink = () => { try { return sessionStorage.getItem('pending-link') || ''; } catch (e) { return ''; } };
};
const titles = (p) => p.evaluate(() => [...document.querySelectorAll('dialog[open] .rf-sheet-title')].map((e) => e.textContent));
// Sheets animate in real time while timers run on the test's clock: step both until ok(titles).
const sheetsUntil = async (p, ok) => {
  let t = await titles(p);
  for (let i = 0; i < 40 && !ok(t); i++) { await p.clock.runFor(250); await p.waitForTimeout(120); t = await titles(p); }
  return t;
};
{
  // Someone who just updated the app: What's new comes first, then the plan.
  const c4 = await browser.newContext({ viewport: { width, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: dark ? 'dark' : 'light' });
  const p4 = await c4.newPage();
  p4.on('pageerror', (e) => errors.push(e.message));
  p4.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await p4.clock.install({ time: new Date('2026-10-19T08:10:00') });
  await p4.addInitScript(seedBridge);
  await p4.goto(server.url);
  await p4.waitForSelector('.onboard:not([hidden])');
  await p4.evaluate(seedState);
  await p4.evaluate(() => { const GH = window.GH, S = GH.store.load(); S.seen.lastVersion = '1.0.0'; GH.store.save(S); });
  await p4.addInitScript(startedWith, joLink);
  await p4.reload();
  await p4.waitForSelector('#screen[data-view="today"]');
  const first4 = await sheetsUntil(p4, (t) => t.length > 0);
  await p4.clock.runFor(2500); await p4.waitForTimeout(300);
  first4.push(...(await titles(p4)).slice(1));
  check('What\'s new comes first, on its own', first4.length === 1 && /What's new/.test(first4[0]), first4);
  await p4.evaluate(() => window.GH.ui.closeSheets());
  const then = await sheetsUntil(p4, (t) => t.length === 1 && !/What's new/.test(t[0]));
  check('then the plan the app was opened with', then.length === 1 && then[0] === 'Jo\'s 1-day plan', then);
  // Someone who turned workouts off (food and health only) can still take a plan and use it.
  await p4.evaluate(() => window.GH.ui.closeSheets());
  await sheetsUntil(p4, (t) => t.length === 0);
  await p4.evaluate(() => { const U = window.GH.ui; U.S.profile.workouts = false; U.save(true); U.render(); });
  await p4.clock.runFor(700); await p4.waitForTimeout(200);
  await p4.evaluate((l) => window.__gh.onLink(l), joLink);
  await sheetsUntil(p4, (t) => t.length === 1);
  await p4.clock.runFor(600); await p4.waitForTimeout(300);
  await p4.click('dialog[open] [data-act="cpImpSave"]');
  await p4.clock.runFor(600); await p4.waitForTimeout(200);
  check('with workouts off, the plan offers to turn them on', (await p4.locator('dialog[open] [data-act="cpImpUse"]').innerText()).trim() === 'Turn on workouts and use it');
  await p4.click('dialog[open] [data-act="cpImpUse"]');
  await p4.clock.runFor(900); await p4.waitForTimeout(300);
  const on = await p4.evaluate(() => { const U = window.GH.ui, C = window.GH.customPlan; return { workouts: U.S.profile.workouts, plan: C.activeId(U.S) && C.get(U.S, C.activeId(U.S)).name, tab: U.route.tab, tabs: U.tabList().map((t) => t[0]).join(','), toast: [...document.querySelectorAll('.rf-toast')].map((t) => t.textContent).join(' ') }; });
  check('and doing so turns workouts on and uses it, on the Plan tab', on.workouts === true && on.plan === 'Lunch break' && on.tab === 'plan' && /plan/.test(on.tabs) && /Workouts are on again/.test(on.toast), on);
  await c4.close();
}
{
  // A new install opened by a link: set-up's welcome offers the plan, and two quick questions later
  // it's in use, with no tour and no import sheet over the app (the rest is test/ui-onboarding.mjs).
  const c5 = await browser.newContext({ viewport: { width, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: dark ? 'dark' : 'light' });
  const p5 = await c5.newPage();
  p5.on('pageerror', (e) => errors.push(e.message));
  p5.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await p5.clock.install({ time: new Date('2026-10-19T08:10:00') });
  await p5.addInitScript(seedBridge);
  await p5.addInitScript(startedWith, joLink);
  await p5.goto(server.url);
  await p5.waitForSelector('.onboard:not([hidden])');
  await p5.clock.runFor(2500); await p5.waitForTimeout(300);
  check('a new install starts with set-up, not the plan', (await titles(p5)).length === 0);
  await p5.waitForSelector('.onboard .ob-shared', { timeout: 5000 }).catch(() => null);
  check('its welcome offers the plan, from Jo', /Jo sent you a plan/.test(await p5.locator('.onboard').innerText()) && (await p5.locator('.ob-actions [data-variant="tinted"]').innerText()).trim() === 'Start with Jo\'s plan');
  check('with a plan waiting already, the welcome doesn\'t ask for a code', await p5.locator('.ob-actions [data-act="cpScan"]').count() === 0);
  for (let i = 0; i < 3; i++) { await p5.locator('.ob-actions [data-variant="tinted"]').click(); await p5.clock.runFor(100); await p5.waitForTimeout(500); }
  check('two quick questions, then the plan as it\'ll be done', await p5.locator('.onboard .ob-friend').count() === 1 && /Lunch break/.test(await p5.locator('.onboard').innerText()));
  await p5.click('.ob-actions [data-act="obLook"]');
  await p5.clock.runFor(3000); await p5.waitForTimeout(300);
  const st = await p5.evaluate(() => { const U = window.GH.ui, C = window.GH.customPlan, S = U.S; const id = C.activeId(S); return { plan: id && C.get(S, id).name, tour: !!S.seen.tour, sheets: [...document.querySelectorAll('dialog[open] .rf-sheet-title')].map((e) => e.textContent) }; });
  check('then it\'s in use, with no tour and no plan sheet over the app', st.plan === 'Lunch break' && st.tour && st.sheets.length === 0, st);
  await c5.close();
}

section('Console');
check('no console errors', errors.length === 0, errors.slice(0, 10).join('\n'));
await browser.close();
await server.close();
console.log(`\nscreenshots in build/ui-customplan/`);
done();
