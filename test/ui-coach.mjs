// The coach's chat in Chromium with nothing set up: no AI model on the phone, no key and no connection. It
// answers all the same (the built-in coach), a follow-up keeps its subject, and a change someone asks
// for is a card that does nothing until Confirm, then can be undone. Then Claude, mocked: an offer of its own
// (a tool call) as the same card, a broken answer that keeps what came and says so with Retry, and
// the built-in coach standing in when Claude can't be reached. And Tailor my plan, its two requests in one.
// Usage: node test/ui-coach.mjs [--dark] [--width=360] [--big] [--shots=<dir>]
//   --big: text at 130%, as Android's text size setting makes it; --shots: a picture of each screen.
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { check, section, done, serveDist } from './lib.mjs';
import { seedBridge, seedState } from './fixtures.mjs';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')); }
const opt = (k) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || '').split('=')[1];
const dark = process.argv.includes('--dark'), big = process.argv.includes('--big'), width = Number(opt('width') || 390), shots = opt('shots');
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: dark ? 'dark' : 'light' });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errors.push(m.text()); });

/* ---- Claude's API: each request takes the next of `plan`: { text, tools }, { fail: status } or 'offline' */
const sent = [], plan = [];
const sse = (events) => events.map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`).join('');
function stream(x, model) {
  const blocks = [].concat(x.text ? [{ type: 'text', text: x.text }] : [], (x.tools || []).map(([name, input], i) => ({ type: 'tool_use', id: `toolu_${i}`, name, input })));
  const ev = [['message_start', { type: 'message_start', message: { id: 'msg_t', type: 'message', role: 'assistant', model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 2000, output_tokens: 1 } } }]];
  blocks.forEach((b, index) => {
    ev.push(['content_block_start', { type: 'content_block_start', index, content_block: b.type === 'text' ? { type: 'text', text: '' } : { type: 'tool_use', id: b.id, name: b.name, input: {} } }]);
    for (const c of (b.type === 'text' ? b.text : JSON.stringify(b.input)).match(/[\s\S]{1,14}/g) || []) ev.push(['content_block_delta', { type: 'content_block_delta', index, delta: b.type === 'text' ? { type: 'text_delta', text: c } : { type: 'input_json_delta', partial_json: c } }]);
    if (!x.broken) ev.push(['content_block_stop', { type: 'content_block_stop', index }]);
  });
  if (x.broken) return sse(ev) + sse([['error', { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }]]);
  return sse(ev.concat([['message_delta', { type: 'message_delta', delta: { stop_reason: x.stop || (x.tools ? 'tool_use' : 'end_turn'), stop_sequence: null }, usage: { output_tokens: 400 } }], ['message_stop', { type: 'message_stop' }]]));
}
await ctx.route('https://api.anthropic.com/**', async (route) => {
  const body = route.request().postData() ? JSON.parse(route.request().postData()) : null;
  sent.push(body);
  const x = plan.shift() || { text: 'All good.' };
  if (x === 'offline') return route.abort('internetdisconnected');
  if (x.fail) return route.fulfill({ status: x.fail, contentType: 'application/json', body: JSON.stringify({ type: 'error', error: { type: x.type, message: x.message || 'no' } }) });
  return route.fulfill({ status: 200, contentType: 'text/event-stream', body: stream(x, body && body.model) });
});

await page.addInitScript(seedBridge);
const server = await serveDist();
await page.goto(server.url);
await page.waitForSelector('.onboard:not([hidden])');
await page.evaluate(seedState);
await page.reload();
await page.waitForSelector('#screen[data-view="today"] .session');
const wait = (ms) => page.waitForTimeout(ms);
const ev = (fn, arg) => page.evaluate(fn, arg);
// Text at 130%, as the WebView does it: every element's own size, once each.
const zoom = async () => { if (big) await ev(() => { const els = [...document.querySelectorAll('dialog[open] *, #screen *')].filter((e) => !e.closest('svg') && !e.dataset.z), sizes = els.map((e) => parseFloat(getComputedStyle(e).fontSize)); els.forEach((e, i) => { e.dataset.z = '1'; if (sizes[i]) e.style.setProperty('font-size', `${sizes[i] * 1.3}px`, 'important'); }); }); };
let n = 0;
const shot = async (name) => { if (!shots) return; await zoom(); await ev(() => { const l = document.querySelector('#chatLog'); if (l) l.scrollTop = l.scrollHeight; }); await wait(500); await page.screenshot({ path: join(shots, `${String(++n).padStart(2, '0')}-${name}${dark ? '-dark' : ''}${big ? '-big' : ''}-${width}.png`) }); };
const ask = async (q) => {
  const before = await ev(() => { const c = window.GH.chats.current(window.GH.ui.S); return c ? c.msgs.length : 0; });
  await page.fill('#askQ', q);
  await page.click('[data-act="askSend"]');
  await page.waitForFunction((k) => { const c = window.GH.chats.current(window.GH.ui.S); return c && c.msgs.length > k && !document.querySelector('#chatLive .is-typing'); }, before, { timeout: 15000 });
  await wait(250);
  return ev(() => { const c = window.GH.chats.current(window.GH.ui.S), m = c.msgs[c.msgs.length - 1]; return JSON.parse(JSON.stringify(m)); });
};
const lastCard = () => page.locator('.act-card').last();
// Anything in the chat wider than it, or a button too small to tap.
const fits = () => ev(() => { const r = document.querySelector('#chatLog').getBoundingClientRect(); const bad = [...document.querySelectorAll('#chatLog .act-card, #chatLog .act-card *, #chatLog .bubble')].filter((e) => { const b = e.getBoundingClientRect(); return b.width && (b.right > r.right + 1 || b.left < r.left - 1); }); const small = [...document.querySelectorAll('.act-btns .rf-btn')].filter((e) => e.getBoundingClientRect().height < 44); return bad.map((e) => e.className).concat(small.map(() => 'small button')).slice(0, 3).join(); });

section('With nothing set up');
await page.click('.coach-btn');
await page.waitForSelector('#askQ');
await page.waitForFunction(() => window.GH.coachAsk && window.GH.embeds && !/hidden/.test(document.querySelector('.chat-compose').outerHTML.slice(0, 60)));
await wait(700);
const first = await ev(() => ({ pill: document.querySelector('.chat-pill .pill-text').textContent, box: !!document.querySelector('.chat-compose').offsetHeight, chips: [...document.querySelectorAll('.chat-card')].map((x) => x.textContent), foot: document.querySelector('.chat-foot').textContent }));
check('the built-in coach is there, with the box to type in', /Built-in coach/.test(first.pill) && first.box && /on this phone/.test(first.foot), first);
await shot('empty');
const a1 = await ask('am i getting stronger?');
check('a question gets an answer at once, from their own numbers', a1.engine === 'app' && /Yes|steady|Partly|Mixed|Not/.test(a1.text) && /\d/.test(a1.text), a1);
const a2 = await ask('what about legs');
check('a follow-up keeps what it was about', a2.ctx && a2.ctx.topic === 'strength' && a2.ctx.about.muscle === 'legs', a2);
check('nothing was sent anywhere', sent.length === 0, sent.length);
await shot('answer');

section('A change, as a card');
const min0 = await ev(() => { const B = window.GH.brain, U = window.GH.ui; return B.buildSession(U.S, U.today(), B.todayPlan(U.S, U.today()).tpl, {}).estimateMin; });
const mins = () => ev(() => { const B = window.GH.brain, U = window.GH.ui; return B.buildSession(U.S, U.today(), B.todayPlan(U.S, U.today()).tpl, {}).estimateMin; });
const c1 = await ask('I only have 12 minutes today');
check('it offers a shorter workout, and changes nothing yet', c1.acts && c1.acts[0].kind === 'shorter' && (await mins()) === min0 && await lastCard().locator('[data-act="actYes"]').isVisible() && await lastCard().locator('[data-act="actNo"]').isVisible(), c1);
check('the card fits, with buttons big enough to tap', !(await fits()), await fits());
await shot('card');
await lastCard().locator('[data-act="actYes"]').click();
await page.waitForSelector('.act-card[data-state="done"]');
check('Confirm makes today about that long', (await mins()) <= 13 && (await mins()) < min0, [min0, await mins()]);
check('and the workout on Today says so', await ev(() => { const c = document.querySelector('#screen [data-on="toggleShort"]'); return !!c && (c.getAttribute('aria-pressed') === 'true' || c.getAttribute('aria-checked') === 'true' || c.matches('[data-selected], [data-on-state="on"]')); }), await ev(() => { const c = document.querySelector('#screen [data-on="toggleShort"]'); return c && c.outerHTML; }));
await shot('done');
await lastCard().locator('[data-act="actUndo"]').click();
await page.waitForSelector('.act-card[data-state="undone"]');
check('Undo puts it back', (await mins()) === min0, await mins());
const c2 = await ask('log 20g of protein and move tomorrows workout');
await wait(200);
check('two requests in one get an answer each', c2.acts && c2.acts.some((x) => x.kind === 'protein'), c2);
await shot('two');
const g0 = await ev(() => window.GH.brain.proteinToday(window.GH.ui.S, window.GH.ui.today()));
await page.locator('.act-card [data-act="actNo"]').first().click();
await wait(200);
check('Not now leaves it as it was', (await ev(() => window.GH.brain.proteinToday(window.GH.ui.S, window.GH.ui.today()))) === g0 && await ev(() => { const m = window.GH.chats.current(window.GH.ui.S).msgs; return m.some((x) => (x.acts || []).some((c) => c.state === 'no')); }));
const no = await ask('swap the burpees');
check('what can\'t be done says why, with nothing to confirm', !no.acts && /aren't in your plan/.test(no.text), no);
await ask('log a 25 minute walk');
await lastCard().locator('[data-act="actYes"]').click();
await page.waitForSelector('.act-card[data-state="done"]');
check('a walk is logged on Health', await ev(() => { const U = window.GH.ui, l = ((U.S.health.manual || {})[U.today()] || {}).exercise || []; return l.some((e) => e.typeName === 'walk' && e.minutes === 25); }));
await page.reload();
await page.waitForSelector('#screen[data-view="today"] .session');
await page.click('.coach-btn');
await page.waitForSelector('.act-card[data-state="done"]');
check('the chat is as it was after a restart, cards and all', await ev(() => document.querySelectorAll('.act-card').length >= 3 && !!document.querySelector('.act-card [data-act="actUndo"]')));
const day0 = await ask('start my workout');
check('"Start my workout" offers today\'s', day0.acts && day0.acts[0].kind === 'start', day0);
await shot('start');
await lastCard().locator('[data-act="actYes"]').click();
await page.waitForSelector('#player:not([hidden])', { timeout: 8000 });
check('and Confirm opens it', await ev(() => !!window.GH.ui.S.active));
await ev(() => { const B = window.GH.brain, U = window.GH.ui; B.cancelWorkout(U.S); U.save(true); });
await page.reload();
await page.waitForSelector('#screen[data-view="today"] .session');
await wait(500);

section('Who answers');
await page.click('.coach-btn');
await page.waitForSelector('.chat-pill');
await wait(500);
await page.click('.chat-pill');
await page.waitForSelector('[data-act="setChatEngine"]');
await wait(500);
check('three to pick from', (await ev(() => [...document.querySelectorAll('[data-act="setChatEngine"]')].map((b) => b.dataset.arg).join())) === 'app,device,api');
await shot('engines');
await page.click('[data-act="setChatEngine"][data-arg="app"]');
await wait(300);
check('the built-in coach can be the one', (await ev(() => window.GH.ui.S.ai.mode)) === 'app');

section('Claude, when it works and when it doesn\'t');
await ev(() => { const S = window.GH.ui.S; window.AndroidBridge.loadSecret = () => `sk-ant-api03-${'a'.repeat(60)}`; Object.assign(S.ai, { mode: 'api', enabled: true, consentAt: Date.now(), consentV: window.GH.ai.CONSENT, chatId: null }); window.GH.spend.ensure(S); window.GH.ui.save(true); window.GH.ui.closeSheets(); });
await wait(700);
await page.click('.coach-btn');
await page.waitForSelector('.chat-pill');
await wait(500);
plan.push({ text: 'You could do today\'s in about 15 minutes.', tools: [['offer_shorter', { minutes: 15 }]] });
const t1 = await ask('ugh, packed day, help');
check('a change Claude offers is the same card, checked by the app', t1.engine === 'api' && t1.acts && t1.acts[0].kind === 'shorter' && t1.acts[0].args.minutes === 15 && await lastCard().locator('[data-act="actYes"]').isVisible(), t1);
const req = sent[sent.length - 1];
check('its tools only offer, and it isn\'t made to use one', req.tools.length >= 8 && req.tools.every((x) => /^offer_/.test(x.name)) && !req.tool_choice, req.tools && req.tools.map((x) => x.name));
await shot('claude-card');
await lastCard().locator('[data-act="actNo"]').click();
plan.push({ text: 'No problem. Keep today as it is.' });
await ask('never mind');
check('what became of it goes with the next question', /They|they said not now/.test(JSON.stringify(sent[sent.length - 1].messages.slice(-1))), sent[sent.length - 1].messages.slice(-1));
plan.push({ text: 'Your sleep looks steady this week. Keep a regular bedtime, and', broken: true });
const b1 = await ask('how is my sleep');
check('a broken answer keeps the whole sentences that came and says what happened', b1.broken && b1.text === 'Your sleep looks steady this week.' && /overloaded/i.test(b1.note) && /It used/.test(b1.note), b1);
check('and offers Retry', await page.locator('.msg-tools [data-act="askRetry"]').last().isVisible());
await shot('broken');
plan.push({ text: 'Your sleep is steady.' });
const k0 = await ev(() => window.GH.chats.current(window.GH.ui.S).msgs.length);
await page.locator('.msg-tools [data-act="askRetry"]').last().click();
await page.waitForFunction(() => { const m = window.GH.chats.current(window.GH.ui.S).msgs; return m.length && /is steady\./.test(m[m.length - 1].text); });
check('Retry asks it again, in its place', (await ev(() => window.GH.chats.current(window.GH.ui.S).msgs.length)) === k0);
plan.push('offline', 'offline');
const o1 = await ask('what is my workout tomorrow');
check('with no connection the built-in coach answers, and says why', o1.engine === 'app' && o1.instead === 'api' && /offline/.test(o1.note) && /built-in coach answered/.test(o1.note), o1);
await shot('offline');
plan.push({ fail: 400, type: 'invalid_request_error', message: 'Your credit balance is too low to access the Anthropic API.' });
const o2 = await ask('how many steps do i do');
check('an account out of credit says so', o2.instead === 'api' && /out of credit/.test(o2.note), o2);

section('Tailor my plan');
await ev(() => { window.GH.ui.S.ai.mode = 'app'; window.GH.ui.closeSheets(); });
await wait(700);
await ev(() => window.GH.ui.act.tailorPlan());
await page.waitForSelector('#tailorQ');
await page.fill('#tailorQ', 'I want to train on Monday Wednesday and Saturday, and my knee hurts');
await page.click('[data-act="tailorSuggest"]');
await page.waitForSelector('.tailor-lines');
const lines = await ev(() => [...document.querySelectorAll('.tailor-lines .rf-list-title')].map((x) => x.textContent));
check('both halves of a request are there', lines.length >= 2 && lines.some((x) => /Mon/.test(x) && /Sat/.test(x)) && lines.some((x) => /knee/.test(x)), lines);
await shot('tailor');

check('no errors on the page', errors.length === 0, errors.slice(0, 4));
await browser.close();
server.close();
done();
