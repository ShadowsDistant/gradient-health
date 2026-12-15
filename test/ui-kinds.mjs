// 1.16's other kinds of session on screen, in Chromium at phone size: someone whose plan is from
// before 1.16 sees one quiet card offering How you like to train, answers it in Your answers' screen
// and their new week starts the Monday after; someone wanting to lose fat sees their interval session
// on Today and in the week, starts it and the player names its rounds; nothing logs an error.
// Usage: node test/ui-kinds.mjs [--dark]
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { root, check, section, done } from './lib.mjs';
import { seedBridge } from './fixtures.mjs';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')); }

const dark = process.argv.includes('--dark');
const browser = await chromium.launch();
const errors = [];
// A page on Wednesday 21 October 2026 with a state made in it by `make` (a function run there).
async function open(make, arg) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: dark ? 'dark' : 'light' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.clock.install({ time: new Date('2026-10-21T08:10:00') });
  await page.addInitScript(seedBridge);
  await page.goto('file://' + join(root, 'dist/gradient-health.html'));
  await page.waitForSelector('.onboard:not([hidden])');
  await page.evaluate(make, arg);
  await page.reload();
  await page.waitForSelector('#screen[data-view="today"]');
  await page.clock.runFor(800); await page.waitForTimeout(600);
  return { ctx, page };
}
// Plays the days from `from` to today as planned (workouts done, light days' walk and flow), then saves.
function play(o) {
  const GH = window.GH, B = GH.brain;
  const today = B.dayOf(Date.now(), 4);
  const from = B.weekStart(today) - 7 * (o.weeks || 0);
  const S = B.newState(Object.assign({ units: 'lb', weightKg: 74, sex: 'female', age: 34, equipment: { db: [], kb: [], chair: true, wall: true, towel: true } }, o.p), null, from);
  if (o.old) { delete S.kindsFrom; for (const fn of GH.migrations || []) fn(S); }
  S.seen = Object.assign(S.seen || {}, { disclaimer: 1, tour: true, checklistHidden: true, lastVersion: GH.VERSION, tip_plan: true, tip_health: true, tip_progress: true, tip_moves: true, playerHint: true, rirCount: 5, moveSheet: true, notifyAsk: true });
  S.profile.onboarded = true;
  for (let d = from; d < today; d++) {
    const plan = B.todayPlan(S, d);
    if (plan.type === 'workout') {
      B.startWorkout(S, d, { now: d * B.DAY_MS + 17 * 3600000 });
      for (let g = 0; S.active && S.active.idx < S.active.steps.length && g < 600; g++) { const st = S.active.steps[S.active.idx]; B.completeStep(S, st.kind === 'test' ? { value: 12 } : {}); if (st.askRir) B.setRir(S, st.item, '2'); }
      B.finishWorkout(S, { rating: 'right', now: d * B.DAY_MS + 18 * 3600000 });
    } else if (plan.type === 'light') { B.logLight(S, d, 'walk', true); B.logLight(S, d, 'mobility', true); }
  }
  GH.store.save(S);
}

section('A plan from before 1.16: one quiet card, and the four questions');
{
  const { ctx, page } = await open(play, { old: true, weeks: 2, p: { goals: ['fat'], experience: 'onoff', days: 3, minutes: 20 } });
  const card = await page.evaluate(() => { const c = document.querySelector('#screen [data-key="kinds"]'); return c ? c.innerText : ''; });
  check('Today offers the questions in one card, Answer or Not now', /Walks, intervals, flows and more/.test(card) && /from next Monday/.test(card) && /Strength stays twice a week/.test(card) && await page.locator('#screen [data-key="kinds"] [data-act="kindsAsk"]').count() === 1 && await page.locator('#screen [data-key="kinds"] [data-act="kindsLater"]').count() === 1, card);
  check('and the week is still the one 1.15 plans (no session of another kind)', await page.evaluate(() => { const S = window.GH.ui.S, B = window.GH.brain; const d = window.GH.ui.today(); return S.kindsFrom === null && !B.calendar(S, d).weeks[B.weekStart(d)].sessions.some((x) => window.GH.kinds.owns(x.tpl)); }));
  await page.click('#screen [data-act="kindsAsk"]');
  await page.waitForSelector('.onboard:not([hidden]) .ob-page[data-step="train"]', { timeout: 8000 });
  await page.clock.runFor(500); await page.waitForTimeout(500);
  const scr = await page.evaluate(() => ({ title: document.querySelector('.onboard .rf-large-title').textContent, groups: document.querySelectorAll('.onboard .ob-group').length, on: [...document.querySelectorAll('.onboard .rf-chip[aria-pressed="true"]')].map((c) => c.textContent.trim()), save: document.querySelector('.onboard .ob-actions [data-variant="tinted"]').textContent.trim() }));
  check('Answer opens How you like to train on its own, its defaults picked, with Save', scr.title === 'How you like to train' && scr.groups === 4 && scr.on.length === 4 && scr.save === 'Save', scr);
  await page.click('.onboard .rf-chip[data-k="likes"][data-v="walks"]'); await page.waitForTimeout(200);
  await page.click('.onboard .rf-chip[data-k="breath"][data-v="easy"]'); await page.waitForTimeout(200);
  await page.click('.onboard .ob-actions [data-variant="tinted"]');
  await page.clock.runFor(900); await page.waitForTimeout(900);
  const after = await page.evaluate(() => { const S = window.GH.ui.S, B = window.GH.brain, d = window.GH.ui.today(); return { from: S.kindsFrom, next: B.weekStart(d) + 7, likes: S.profile.likes, breath: S.profile.breath, card: !!document.querySelector('#screen [data-key="kinds"] [data-act="kindsAsk"]'), toast: [...document.querySelectorAll('.rf-toast')].map((t) => t.textContent).join(' | '), thisWeek: B.calendar(S, d).weeks[B.weekStart(d)].sessions.some((x) => window.GH.kinds.owns(x.tpl)), nextWeek: B.weekTemplate(S, B.weekStart(d) + 7).filter((t) => t.kind).map((t) => t.title) }; });
  check('saved: the answers kept, the kinds from next Monday, this week as it was', after.from === after.next && JSON.stringify(after.likes) === '["walks"]' && after.breath === 'easy' && !after.thisWeek, after);
  check('next week has a walk where an interval session would be ("keep it comfortable")', after.nextWeek.length >= 1 && after.nextWeek.every((t) => /Walk/.test(t)), after.nextWeek);
  check('the card is gone, and the toast says when the new week starts', !after.card && /new week starts/i.test(after.toast), after.toast);
  await page.screenshot({ path: join(root, 'build', `ui-kinds-offer${dark ? '-dark' : ''}.png`) }).catch(() => {});
  await ctx.close();
}

section('Someone who wants to lose fat: an interval session on Today, in the week and in the player');
{
  const { ctx, page } = await open(play, { weeks: 0, p: { goals: ['fat'], experience: '1to3', recentActivity: 'some', days: 3, minutes: 20, likes: ['auto'], breath: 'bursts', blocker: 'new', sure: 'fairly' } });
  const today = await page.evaluate(() => { const c = document.querySelector('#screen .session'); return { title: c && c.querySelector('.t-title-2').textContent, text: c && c.innerText }; });
  check('Today\'s card is the interval session, with its moves and minutes', today.title === 'Intervals' && /about \d+ min/i.test(today.text), today);
  await page.click('.rf-tab[data-tab="plan"]');
  await page.clock.runFor(900); await page.waitForTimeout(700);
  const plan = await page.evaluate(() => document.querySelector('#screen').innerText);
  check('the Plan tab lists it in the week', /Intervals/.test(plan), plan.slice(0, 300));
  await page.click('.rf-tab[data-tab="today"]');
  await page.clock.runFor(600); await page.waitForTimeout(500);
  await page.click('[data-act="startWorkout"]');
  await page.waitForSelector('.player:not([hidden]) .pl-name', { timeout: 8000 });
  await page.clock.runFor(700); await page.waitForTimeout(500);
  // Through the warm-up to the first round.
  let eyebrow = '';
  // (A move's first walk-through, 1.16's How to do it, is seen with Got it; one-sided warm-ups are two steps.)
  for (let i = 0; i < 14; i++) {
    eyebrow = await page.evaluate(() => (document.querySelector('.player .pl-eyebrow') || {}).textContent || '');
    if (/round/.test(eyebrow)) break;
    if (/how to do it/.test(eyebrow)) await page.evaluate(() => window.GH.ui.act.plGotIt());
    else await page.evaluate(() => { const S = window.GH.ui.S; window.GH.brain.completeStep(S, {}); window.GH.ui.openPlayer(); });
    await page.clock.runFor(400); await page.waitForTimeout(300);
  }
  check('the player names its rounds ("… · round 1 of 3"), not a finisher\'s', /round 1 of \d+/.test(eyebrow) && !/Finisher/.test(eyebrow), eyebrow);
  const counts = await page.evaluate(() => { const a = window.GH.ui.S.active; return { steps: a.steps.length, kinds: [...new Set(a.steps.map((s) => s.kind))] }; });
  check('its steps are the ones the player already plays', counts.kinds.every((k) => ['warmup', 'interval', 'set', 'cooldown'].includes(k)) && counts.kinds.includes('interval'), counts);
  await page.screenshot({ path: join(root, 'build', `ui-kinds-player${dark ? '-dark' : ''}.png`) }).catch(() => {});
  await ctx.close();
}

section('Nothing logged an error');
check('no console errors', !errors.length, errors.slice(0, 4));
await browser.close();
done();
