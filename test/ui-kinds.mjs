// 1.16's other kinds of session on screen, in Chromium at phone size: someone whose plan is from
// before 1.16 sees one quiet card offering How you like to train, answers it in Your answers' screen
// and their new week starts the Monday after; someone wanting to lose fat sees their interval session
// on Today and in the week, starts it and the player names its rounds; nothing logs an error.
// Usage: node test/ui-kinds.mjs [--dark]
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { root, check, section, done } from './lib.mjs';
import { seedBridge } from './fixtures.mjs';
import { actBridge } from './actfixture.mjs';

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
  await page.addInitScript(actBridge);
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

section('A walk stopped early, and an interval session skipped through');
{
  // Someone who'd rather keep it comfortable, standing on the day of their first walk.
  const first = (kind) => {
    const GH = window.GH, B = GH.brain, U = GH.ui, S = U.S, today = U.today();
    for (const tpl of B.calendar(S, today).weeks[B.weekStart(today)].sessions.map((x) => x.tpl)) {
      if (!GH.kinds.owns(tpl) || B.buildSession(S, today, tpl, {}).kind !== kind) continue;
      const was = B.calendar(S, today).weeks[B.weekStart(today)].sessions.find((x) => x.tpl === tpl).day;
      return { tpl, was, today };
    }
    return null;
  };
  // Runs the clock on, a second at a time.
  const runFor = async (page, secs) => { for (let i = 0; i < secs; i++) await page.clock.fastForward(1000); await page.waitForTimeout(80); };
  const label = (page) => page.evaluate(() => [...document.querySelectorAll('#player .pl-actions .rf-btn')].map((b) => b.textContent.trim()));
  const start = async (page) => {
    await page.evaluate(() => { const U = window.GH.ui; U.S.profile.prefs.figure = 'flat'; U.act.startWorkout(); for (const st of U.S.active.steps) U.S.seen.howto = Object.assign({}, U.S.seen.howto, { [st.item.moveId]: 1 }); U.openMobility(); U.openPlayer(); });
    await page.waitForSelector('.player:not([hidden]) .pl-name', { timeout: 8000 });
    await page.clock.runFor(700); await page.waitForTimeout(300);
    await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now()) + 1000));
  };
  {
    const { ctx, page } = await open(play, { weeks: 0, p: { goals: ['fat'], experience: '1to3', recentActivity: 'some', days: 3, minutes: 25, likes: ['auto'], breath: 'easy', blocker: 'new', sure: 'fairly' } });
    const w = await page.evaluate(first, 'walk');
    check('(today is a walk)', !!w && w.was === w.today, w);
    await start(page);
    await page.click('#player [data-act="plStartTimer"]');
    await runFor(page, 4);
    const a = await label(page);
    check('a walk\'s button is Stop early, with Next part while there is one', a.includes('Stop early') && a.includes('Next part') && !a.includes('Skip'), a);
    await page.screenshot({ path: join(root, 'build', `ui-kinds-walk${dark ? '-dark' : ''}.png`) }).catch(() => {});
    await runFor(page, 2 * 60 + 3); // the easy part, and the next one's 3-2-1
    await runFor(page, 6 * 60);
    await page.click('#player [data-act="plStopEarly"]');
    await page.clock.fastForward(700); await page.waitForTimeout(300);
    const ck = await page.evaluate(() => { const p = document.getElementById('player'); return { text: p.textContent.replace(/\s+/g, ' '), back: !!p.querySelector('[data-act="plBack"]') }; });
    check('stopped at 8 minutes: the check-in, with the minutes walked', /\b8 of 2\d minutes done\./.test(ck.text) && /won't count for your streak/.test(ck.text), ck.text.slice(0, 200));
    check('and a stop by mistake can be taken back', ck.back);
    await page.screenshot({ path: join(root, 'build', `ui-kinds-stopped${dark ? '-dark' : ''}.png`) }).catch(() => {});
    await page.click('#player [data-act="plBack"]');
    await page.clock.fastForward(500); await page.waitForTimeout(200);
    await page.click('#player [data-act="plResume"]');
    await runFor(page, 60);
    await page.evaluate(() => window.__gh.back());
    await page.clock.fastForward(600); await page.waitForTimeout(300);
    const leave = await page.evaluate(() => { const d = document.querySelector('dialog.leave-sheet[open]'); return d ? { text: d.textContent.replace(/\s+/g, ' '), finish: !!d.querySelector('[data-act="plFinishNow"]') } : null; });
    check('leaving part-way through says the minutes, and offers to finish with them', leave && /\b9 of 2\d minutes done\./.test(leave.text) && leave.finish, leave);
    // Kept for later from there, its minutes are kept too; then finished, and checked in.
    await page.evaluate(() => window.GH.ui.act.plKeep());
    await page.clock.fastForward(900); await page.waitForTimeout(300);
    await page.evaluate(() => { const U = window.GH.ui; U.openMobility(); U.openPlayer(); });
    await page.clock.fastForward(600); await page.waitForTimeout(200);
    await page.evaluate(() => window.GH.ui.act.plFinishNow());
    await page.clock.fastForward(900); await page.waitForTimeout(300);
    await page.click('#player [data-act="plSaveCheckin"]');
    await page.clock.fastForward(900); await page.waitForTimeout(400);
    const log = await page.evaluate(() => { const S = window.GH.ui.S, l = S.log[S.log.length - 1]; return { kind: l.kind, min: l.min, aerobic: l.aerobic, pct: l.pct, done: window.GH.brain.calendar(S, l.day).days[l.day].done, text: document.querySelector('#player .pl-scroll').textContent.replace(/\s+/g, ' ') }; });
    check('it\'s saved as 9 minutes and isn\'t a streak day', log.kind === 'walk' && log.min === 9 && log.aerobic === 9 && log.pct < 0.5 && !log.done && /doesn't count for your streak/.test(log.text), log);
    await ctx.close();
  }
  {
    const { ctx, page } = await open(play, { weeks: 0, p: { goals: ['fat'], experience: '1to3', recentActivity: 'some', days: 3, minutes: 20, likes: ['auto'], breath: 'bursts', blocker: 'new', sure: 'fairly' } });
    await start(page);
    for (let i = 0; i < 400; i++) {
      const s = await page.evaluate(() => { const U = window.GH.ui, p = document.getElementById('player'); if (p.querySelector('[data-act="plSaveCheckin"]')) return 'end'; for (const a of ['plGo', 'plStartTimer', 'plSkipRest', 'plStopEarly', 'plDone', 'plContinue']) if (p.querySelector(`[data-act="${a}"]`)) { U.act[a](); return a; } return 'wait'; });
      if (s === 'end') break;
      await page.clock.fastForward(s === 'wait' ? 1000 : 300);
    }
    await page.clock.fastForward(600); await page.waitForTimeout(300);
    const text = await page.evaluate(() => document.querySelector('#player').textContent.replace(/\s+/g, ' '));
    check('every round skipped: the check-in says none of it is done', /\b[01] of \d+ minutes done\./.test(text) && /won't count for your streak/.test(text), text.slice(0, 200));
    await page.click('#player [data-act="plSaveCheckin"]');
    await page.clock.fastForward(900); await page.waitForTimeout(400);
    const log = await page.evaluate(() => { const S = window.GH.ui.S, l = S.log[S.log.length - 1]; return { kind: l.kind, sets: l.doneSets, planned: l.planned, min: l.min, hard: l.hard, done: window.GH.brain.calendar(S, l.day).days[l.day].done }; });
    check('and it\'s saved so: no sets, no hard minutes, no streak day', log.kind === 'intervals' && log.sets === 0 && log.hard === 0 && !log.done, log);
    await ctx.close();
  }
}

section('Counted and named the same everywhere (src/tally.js)');
const quiet = () => { const U = window.GH.ui; U.S.profile.prefs.figure = 'flat'; U.S.seen.howto = Object.fromEntries(Object.keys(window.GH.moves.MOVES).map((id) => [id, 1])); window.GH.store.save(U.S); };
const textOf = (page, sel) => page.evaluate((s) => { const el = document.querySelector(s); return el && !el.closest('[hidden]') ? el.innerText.replace(/\s+/g, ' ').trim() : null; }, sel);
{
  const { ctx, page } = await open(play, { weeks: 0, p: { goals: ['fat'], experience: '1to3', recentActivity: 'some', days: 3, minutes: 20, likes: ['auto'], breath: 'bursts', blocker: 'new', sure: 'fairly' } });
  await page.evaluate(quiet);
  const card = await textOf(page, '#screen .session');
  check('Today: "About 20 min · 5 moves", and See the moves', /About \d+ min · \d+ moves/.test(card) && /See the moves/.test(card) && !/exercise/i.test(card), card);
  // Started from Plan, and tucked away there: the way back shows at once, on that tab.
  await page.click('.rf-tab[data-tab="plan"]');
  await page.clock.runFor(900); await page.waitForTimeout(500);
  const rows = await page.evaluate(() => [...document.querySelectorAll('#screen .pw-ex-meta')].map((x) => x.textContent.trim()));
  check('Plan\'s rows: "3 × 20 s", the easy walk "2 min"', rows.includes('3 × 20 s') && rows.includes('2 min') && !rows.some((t) => /^1 × |\d{3} s/.test(t)), rows);
  await page.evaluate(() => { const U = window.GH.ui; U.act.startWorkout(); for (let i = 0; i < 9; i++) window.GH.brain.completeStep(U.S, {}); });
  await page.clock.runFor(900); await page.waitForTimeout(400);
  await page.evaluate(() => window.__gh.back());
  await page.clock.runFor(700); await page.waitForTimeout(300);
  await page.click('dialog.leave-sheet [data-act="plKeep"]');
  await page.clock.runFor(1200); await page.waitForTimeout(400);
  const cap = await page.evaluate(() => { const a = document.getElementById('accessory'); return { hidden: a.hidden, text: a.innerText.replace(/\s+/g, ' '), tab: window.GH.ui.route.tab, label: a.querySelector('[data-act="resumeWorkout"]') && a.querySelector('[data-act="resumeWorkout"]').getAttribute('aria-label') }; });
  check('the workout capsule comes up on the tab it was started from, with its minutes', !cap.hidden && cap.tab === 'plan' && /Intervals \d+ of 20 min/.test(cap.text) && /\d+ of 20 minutes done/.test(cap.label), cap);
  const pw = await textOf(page, '#screen .pw-prog');
  check('and Plan says the same', pw && cap.text.includes(pw) && /of 20 min$/.test(pw), [pw, cap.text]);
  await ctx.close();
}
{
  // A mobility goal: a flow's one-sided stretches say Switch sides, and the other side starts by itself.
  const { ctx, page } = await open(play, { weeks: 0, p: { goals: ['mobility'], experience: 'lt1', days: 3, minutes: 25, likes: ['flows'], breath: 'easy', blocker: 'new', sure: 'fairly' } });
  await page.evaluate(quiet);
  const ok = await page.evaluate(() => {
    const U = window.GH.ui, S = U.S;
    U.act.startWorkout();
    return S.active && S.active.session.kind;
  });
  check('(a flow today)', ok === 'flow', ok);
  // To the first one-sided stretch.
  await page.evaluate(() => { const U = window.GH.ui, A = U.S.active; while (!A.steps[A.idx].side) window.GH.brain.completeStep(U.S, {}); U.openMobility(); U.openPlayer(); });
  await page.clock.runFor(800); await page.waitForTimeout(300);
  const first = await textOf(page, '#player .pl-side'), eye = await textOf(page, '#player .pl-eyebrow');
  check('the first side says so, and the block counts its moves', /^(Left|Right) leg first/.test(first || '') && /· move \d+ of \d+$/.test(eye || ''), [first, eye]);
  await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now()) + 1000));
  await page.click('#player [data-act="plStartTimer"]');
  const secs = await page.evaluate(() => { const A = window.GH.ui.S.active; return A.steps[A.idx].work; });
  for (let i = 0; i < secs + 4; i++) await page.clock.fastForward(1000);
  await page.waitForTimeout(200);
  const second = await page.evaluate(() => ({ side: (document.querySelector('#player .pl-side') || {}).innerText, eye: (document.querySelector('#player .pl-eyebrow') || {}).innerText, go: !!document.querySelector('#player [data-act="plGo"]'), count: (document.querySelector('#player .pl-count') || {}).textContent }));
  check('then "Switch sides" with the other, after a changeover that starts by itself', /Switch sides/.test(second.side || '') && second.go, second);
  check('the same move of the flow still', second.eye === eye, [second.eye, eye]);
  await page.screenshot({ path: join(root, 'build', `ui-kinds-switch${dark ? '-dark' : ''}.png`) }).catch(() => {});
  await ctx.close();
}

section('A planned walk: the GPS recorder, or the timer indoors');
{
  const who = { weeks: 0, p: { goals: ['fat'], experience: '1to3', recentActivity: 'some', days: 3, minutes: 25, likes: ['auto'], breath: 'easy', blocker: 'new', sure: 'fairly' } };
  const { ctx, page } = await open(play, who);
  await page.evaluate(quiet);
  const float = await textOf(page, '#float'), card = await textOf(page, '#screen .session');
  check('Today\'s button is Start walk, the timer a quiet choice beside it', float === 'Start walk' && /Indoors\? Use the timer/.test(card) && /About \d+ min(?! ·)/.test(card), [float, card]);
  await page.click('#float [data-act="startWalk"]');
  await page.clock.runFor(900); await page.waitForTimeout(400);
  const ask = await page.evaluate(() => { const d = document.querySelector('dialog.at-sheet[open]'); return d ? d.innerText.replace(/\s+/g, ' ') : null; });
  check('location is asked for with its reasons first', ask && /To track your walk/.test(ask) && /Precise location/.test(ask), ask);
  await page.click('dialog.at-sheet [data-act="actPerm"]');
  await page.clock.runFor(1500); await page.waitForTimeout(400);
  check('then the recorder is up, looking for GPS', await page.evaluate(() => { const S = window.GH.ui.S; return !document.getElementById('actlive').hidden && S.actLive && S.actLive.type === 'walk' && !S.active; }));
  for (let i = 0; i < 12 && !(await page.evaluate(() => window.GH.ui.S.actLive && window.GH.ui.S.actLive.goAt)); i++) { await page.clock.runFor(1000); await page.evaluate(() => { const b = document.querySelector('#actlive [data-act="alGo"]'); if (b) b.click(); }); await page.waitForTimeout(60); }
  await page.clock.runFor(5000); await page.waitForTimeout(200);
  const capt = await textOf(page, '#actlive [data-live="cap"]');
  check('it counts toward the plan\'s minutes', /^of \d+ min planned$/i.test(capt || ''), capt);
  await page.screenshot({ path: join(root, 'build', `ui-kinds-gps${dark ? '-dark' : ''}.png`) }).catch(() => {});
  await page.clock.fastForward(26 * 60000); await page.clock.runFor(4000); await page.waitForTimeout(400);
  const over = await textOf(page, '#actlive [data-live="cap"]');
  check('and says when they\'re walked', /Today's walk done/i.test(over || ''), over);
  await page.evaluate(() => window.__act.stopOutside && window.__act.stopOutside());
  await page.evaluate(() => window.GH.ui.actResume(false, true));
  await page.clock.runFor(1500); await page.waitForTimeout(500);
  const end = await page.evaluate(() => { const U = window.GH.ui, S = U.S, l = S.log[S.log.length - 1]; return { view: U.route.view, kind: l.kind, src: l.src, min: l.min, done: window.GH.brain.calendar(S, U.today()).days[U.today()].done, toast: document.querySelector('.rf-toast') ? document.querySelector('.rf-toast').innerText : '' }; });
  check('finishing it completes the day: the walk logged once, with its summary open', end.view === 'activity' && end.kind === 'walk' && end.src === 'activity' && end.min >= 25 && end.done, end);
  await ctx.close();
}
{
  const who = { weeks: 0, p: { goals: ['fat'], experience: '1to3', recentActivity: 'some', days: 3, minutes: 25, likes: ['auto'], breath: 'easy', blocker: 'new', sure: 'fairly' } };
  const { ctx, page } = await open(play, who);
  await page.evaluate(quiet);
  await page.click('#screen [data-act="startWorkout"]');
  await page.waitForSelector('.player:not([hidden]) .pl-name', { timeout: 8000 });
  await page.clock.runFor(700); await page.waitForTimeout(200);
  check('the timer is the plan\'s own, in parts: "Walk · part 1 of 3"', await textOf(page, '#player .pl-eyebrow') === 'Walk · part 1 of 3', await textOf(page, '#player .pl-eyebrow'));
  await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now()) + 1000));
  const run = async (n) => { for (let i = 0; i < n; i++) await page.clock.fastForward(1000); await page.waitForTimeout(80); };
  await page.click('#player [data-act="plStartTimer"]');
  await run(3 + 120 + 3 + 300 + 1);
  // Kept for later five minutes into the long part: that part goes on from there.
  await page.evaluate(() => window.__gh.back());
  await page.clock.fastForward(600); await page.waitForTimeout(200);
  await page.click('dialog.leave-sheet [data-act="plKeep"]');
  await page.clock.fastForward(900); await page.waitForTimeout(200);
  await page.clock.fastForward(40 * 60000);
  await page.click('#float [data-act="resumeWorkout"]');
  await page.clock.fastForward(900); await page.waitForTimeout(300);
  const back = await page.evaluate(() => ({ amount: document.querySelector('#player .pl-amount').innerText.replace(/\s+/g, ' '), btn: document.querySelector('#player .pl-actions .rf-btn').textContent.trim(), cut: window.GH.ui.S.active.cut, of: window.GH.ui.S.active.steps[1].work }));
  const left = back.of - back.cut;
  check('kept for later in the middle of a walk, the part goes on from there: what\'s left, and Carry on', back.cut >= 298 && back.cut <= 302 && back.amount.startsWith(`${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`.replace(/:00$/, '')) && /left of 21 minutes/.test(back.amount) && back.btn === 'Carry on', back);
  await page.click('#player [data-act="plStartTimer"]');
  await run(5);
  const clock = await textOf(page, '#player .pl-count');
  const secs = (t) => t.split(':').reduce((a, x) => a * 60 + Number(x), 0);
  check('and the clock with it', Math.abs(secs(clock) - (left - 2)) <= 2, [clock, left]);
  await run(60);
  await page.click('#player [data-act="plStopEarly"]');
  await page.clock.fastForward(700); await page.waitForTimeout(300);
  const ck = await textOf(page, '#player .pl-pad');
  check('stopped a minute later: 8 minutes walked (2, 5 and 1), none of them lost or counted twice', /^8 of 2\d minutes done/.test(ck || ''), ck);
  await ctx.close();
}

section('Nothing logged an error');
check('no console errors', !errors.length, errors.slice(0, 4));
await browser.close();
done();
