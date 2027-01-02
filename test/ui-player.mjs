// The workout player as a beginner meets it, in Chromium at phone size with the clock in hand:
// - a move met for the first time gets its walk-through (where to start, the move, where it ends,
//   each with a picture and a sentence, then the common mistake named as one and what to do
//   instead), once, with How to a tap away ever after, on a step, while a clock runs and in the rest;
// - a step's face: one instruction at a time, the next one each set; "12 reps" and "30 seconds" in
//   words; one main button; the reps done asked only after Did fewer?; the 3-2-1 and the last three
//   seconds' beeps; Pause and Resume; circles told to change direction halfway;
// - one-sided moves: the side in words, the changeover between the sides (Switch sides, a few
//   seconds, the other side starting by itself), both sides the same amount, a second side that
//   never does more than the first, Skip skipping both;
// - the rest: the time left, what's next with its picture, its amount and its instruction, Skip;
//   a superset said in words ("Then straight into"), never as A1 and A2;
// - the live events the voice coach and the lock-screen controls hear (U.live), in the contract's
//   order over a whole workout driven by U.player.command, and the commands' answers;
// - what was really done (1.16.1): a skip isn't a round, a stretch or a hold done, a pause isn't held,
//   Finish now can be taken back, another workout starts afresh, picked reps stay picked, a swap is
//   told, and the time is the time spent.
// The checks carry the 1.16 research's checklist numbers (C11) where they are one.
// Usage: node test/ui-player.mjs [--dark] [--3d] [--shots=<dir>]
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { check, section, done, serveDist } from './lib.mjs';
import { seedBridge } from './fixtures.mjs';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')); }

const dark = process.argv.includes('--dark');
const shotsDir = (process.argv.find((a) => a.startsWith('--shots=')) || '').split('=')[1] || '';
if (shotsDir) mkdirSync(shotsDir, { recursive: true });
const server = await serveDist();
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: dark ? 'dark' : 'light' });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.clock.install({ time: new Date('2026-10-19T08:10:00') });
await page.addInitScript(seedBridge);
if (process.argv.includes('--3d')) await page.addInitScript(() => { window.__with3d = true; });
await page.goto(server.url);
await page.waitForSelector('.onboard:not([hidden])');
// A beginner at home with one 10 lb dumbbell, on the first day.
await page.evaluate(() => {
  const GH = window.GH, B = GH.brain;
  const today = B.dayOf(Date.now(), 4);
  const S = B.newState({ goals: ['arms', 'legs'], experience: 'new', days: 3, weekdays: [0, 2, 4], minutes: 25, age: 24, units: 'lb', weightKg: 70, weightGoal: 'maintain', equipment: { db: [10], kb: [], band: false, chair: true, wall: true, towel: true }, lead: { arm: null, leg: null }, name: 'Sam' }, { pushups: 8, plankSec: 30, curlL: 10, curlR: 10 }, today);
  S.seen = { disclaimer: 1, tour: true, checklistHidden: true, lastVersion: GH.VERSION, tip_plan: true, tip_health: true, tip_progress: true, tip_moves: true, tip_today: true, rirCount: 5, moveSheet: true, notifyAsk: true };
  // The flat figure: what's checked here is the player around it (test/ui-figure.mjs has the 3D one,
  // which software GL draws slowly). --3d runs it with the 3D figure.
  if (!window.__with3d) S.profile.prefs.figure = 'flat';
  GH.store.save(S);
});
await page.reload();
await page.waitForSelector('#screen[data-view="today"]');
// Time is moved in jumps (fastForward fires each due timer once): run() a second at a time, so the
// player's clock ticks once a second as it would, without drawing every frame of the figure between.
const settle = async (ms = 500) => { await page.clock.fastForward(ms); await page.waitForTimeout(Math.min(ms, 300)); };
const run = async (secs) => { for (let i = 0; i < Math.floor(secs); i++) await page.clock.fastForward(1000); const ms = Math.round((secs % 1) * 1000); if (ms) await page.clock.fastForward(ms); await page.waitForTimeout(60); };
const shot = async (name) => { if (shotsDir) { await settle(900); await page.screenshot({ path: join(shotsDir, `${name}${dark ? '-dark' : ''}.png`) }); } };
// What the app plays and says: the timer's cues, the haptics asked for, the live events.
await page.evaluate(() => {
  const GH = window.GH, U = GH.ui, plat = GH.platform;
  window.__cues = []; window.__hx = []; window.__live = [];
  const cue = plat.cue; plat.cue = (k) => { window.__cues.push(k); return cue.call(plat, k); };
  const hx = U.haptic; U.haptic = (k, o) => { window.__hx.push(k); return hx(k, o); };
  U.live = (type, data) => { window.__live.push([type, JSON.parse(JSON.stringify(data || {}))]); };
});
// From here the clock only moves when the suite moves it (a busy machine can't make a second go by).
await page.clock.pauseAt(new Date('2026-10-19T08:12:00'));
// Today's workout started, then its session made to hold every kind of step. seen: the moves the
// person has met already (all of them unless given); warm: the warm-up's moves.
const craft = (seen, warm) => page.evaluate(([seenIds, warmIds]) => {
  const GH = window.GH, U = GH.ui, B = GH.brain, M = GH.moves, S = U.S;
  if (S.active) B.cancelWorkout(S);
  S.log = S.log.filter((l) => !(l.type === 'workout' && l.day === U.today())); // (a workout finished here earlier)
  const r = B.startWorkout(S, U.today(), { now: Date.now() });
  if (r.error) return r.error;
  const A = S.active, day = A.day;
  const it = (id, o) => { const m = M.MOVES[id]; return Object.assign({ kind: 'move', fam: m.family, moveId: id, name: m.name, group: m.group, sets: 3, target: m.start, timed: !!m.timed, uni: !!m.uni, rest: 60, load: B.loadInfo(S, m, day), superset: null }, o || {}); };
  const flow = (kind, id, target) => ({ kind, moveId: id, name: M.MOVES[id].name, timed: true, target, uni: !!M.MOVES[id].uni, load: null });
  const s = A.session;
  s.title = 'Arms and legs';
  s.warmup = (warmIds || ['wu_circles', 'wu_legswing']).map((id) => flow('warmup', id, 30));
  s.tests = [];
  s.items = [it('curl_std', { target: 12 }), it('sq_wallsit', { sets: 1, target: 30 }), it('sq_split', { sets: 1, target: 10 }), it('sq_bw', { sets: 2, target: 15, superset: 'A1' }), it('tri_oh', { sets: 2, target: 12, superset: 'A2' }), it('ab_deadbug', { sets: 1, target: 8 })];
  s.extras = [];
  s.finisher = { kind: 'finisher', fam: 'finisher', moveId: 'fin_swing1', name: M.MOVES.fin_swing1.name, group: 'conditioning', work: 20, rest: 20, rounds: 2, load: B.loadInfo(S, M.MOVES.fin_swing1, day, 'finisher'), uni: true, level: 0 };
  s.mobility = [flow('mobility', 'mob_hipflexor', 30)];
  s.items.forEach((x, k) => { x.uid = 'i' + k; }); s.warmup.forEach((x, k) => { x.uid = 'w' + k; }); s.mobility.forEach((x, k) => { x.uid = 'm' + k; }); s.finisher.uid = 'f';
  for (const x of s.items) x.effort = B.effortFor(S, x, s.phase, day);
  A.steps = B.steps(S, s); A.idx = 0;
  A.logs = s.items.map((x) => ({ fam: x.fam, moveId: x.moveId, kind: x.kind, target: x.target, sets: [], rir: null, aim: x.effort ? x.effort.key : null, timed: x.timed, group: x.group, uni: x.uni }));
  A.finisher = { moveId: 'fin_swing1', rounds: 0, rir: null };
  const all = s.warmup.concat(s.items, s.mobility, [s.finisher]).map((x) => x.moveId);
  S.seen.howto = Object.fromEntries((seenIds || all).map((id) => [id, 1]));
  window.__live.length = 0; window.__cues.length = 0; window.__hx.length = 0;
  return null;
}, [seen || null, warm || null]);
// The player opened afresh on the first step that fits (the steps before it done as the brain does them).
const at = async (pred) => {
  const ok = await page.evaluate((src) => {
    const U = window.GH.ui, A = U.S.active;
    const i = A.steps.findIndex(new Function('st', `return ${src}`));
    if (i < 0) return false;
    while (A.idx < i) window.GH.brain.completeStep(U.S, {});
    U.openMobility(); // (a fresh player: its own state isn't the workout's)
    U.openPlayer();
    window.__live.splice(0, window.__live.findIndex((e, k) => e[0] === 'start' && e[1].title !== 'Mobility flow' && !window.__live.slice(k + 1).some((x) => x[0] === 'start')));
    return true;
  }, pred);
  await settle(500);
  return ok;
};
// One look at the player.
const look = () => page.evaluate(() => {
  const p = document.getElementById('player'), q = (s) => p.querySelector(s), txt = (s) => (q(s) ? q(s).textContent.replace(/\s+/g, ' ').trim() : '');
  const U = window.GH.ui, A = U.S.active, st = A && A.steps[A.idx];
  return {
    text: p.textContent.replace(/\s+/g, ' ').trim(), main: txt('.pl-main'), eyebrow: txt('.pl-eyebrow'), name: txt('.pl-name'), amount: [q('.pl-target .pl-big') ? q('.pl-target .pl-big').getAttribute('data-roll') : '', txt('.pl-target .pl-unit')].filter(Boolean).join(' '), side: txt('.pl-side'), cue: txt('.pl-cue'), hint: txt('.pl-hint'), then: txt('.pl-then'),
    cues: p.querySelectorAll('.pl-cue').length, tinted: [...p.querySelectorAll('.pl-actions .rf-btn[data-variant="tinted"]')].map((b) => `${b.dataset.act}:${b.textContent.trim()}`),
    acts: [...p.querySelectorAll('.pl-actions [data-act], .pl-rest-btns [data-act]')].map((b) => b.dataset.act), stepper: !!q('#plReps'), count: txt('.pl-count'), ring: !!q('.pl-timer .rf-ring'),
    howBtn: txt('.pl-howto'), figAct: q('.pl-fig-card') ? q('.pl-fig-card').getAttribute('data-act') : null, fig: !!q('.pl-fig > *, .pl-fig-how > *'),
    next: txt('.pl-next'), nextPic: !!q('.pl-next-row .pl-fig-sm > *'), nextAct: q('.pl-next-row') ? q('.pl-next-row').getAttribute('data-act') : null, logged: txt('.pl-logged'),
    idx: A ? A.idx : -1, kind: st ? st.kind : null, stSide: st ? st.side || null : null, move: st ? st.item.moveId : null,
    lead: !!q('.pl-side.is-lead'), how: !!q('[data-act="plGotIt"]'), beats: [...p.querySelectorAll('.how-step')].map((li) => ({ beat: li.querySelector('.how-beat').textContent, words: li.querySelector('.how-text span').textContent.trim(), pic: !!li.querySelector('.how-pic > svg, .how-pic > img') })),
    mistake: txt('.how-mistake'), paused: txt('.pl-paused'), half: txt('.pl-half'),
  };
});
const tap = async (sel) => { await page.click(`#player ${sel}`); await settle(450); };
const live = (clear) => page.evaluate((c) => { const l = window.__live.slice(); if (c) window.__live.length = 0; return l; }, !!clear);
const types = (l) => l.map((e) => e[0]).join(' ');
const words = (s) => s.split(/\s+/).filter(Boolean).length;

/* ------------------------------------------------------------------ a move met for the first time */
section('A new move\'s walk-through');
{
  check('nothing to prepare', (await craft([])) === null);
  await page.evaluate(() => window.GH.ui.openPlayer());
  await page.waitForSelector('#player [data-act="plGotIt"]', { timeout: 5000 }).catch(() => null);
  await settle(600);
  const w = await look();
  const info = await page.evaluate(() => { const GH = window.GH, m = GH.moves.MOVES.wu_circles; return { how: GH.howto.of(m), mistake: m.mistake }; });
  check('L4: the first step of a move nobody has shown them opens on its walk-through', w.how && w.name === 'Arm circles' && /New move/.test(w.eyebrow), w.eyebrow);
  check('K1-K3: where to start, the move and where it ends, in that order, a sentence each', w.beats.map((b) => b.beat).join() === 'Start,Move,Finish' && w.beats.map((b) => b.words).join('|') === [info.how.start, info.how.move, info.how.finish].join('|'), w.beats);
  check('each with a picture of the figure at that moment, and the figure moving above', w.beats.every((b) => b.pic) && w.fig, w.beats.map((b) => b.pic));
  check('K4, L6: the common mistake is named as one before it\'s read, then what to do instead', new RegExp(`^Common mistake ?${info.mistake.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} ?Instead: ${info.how.fix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`).test(w.mistake), w.mistake);
  check('one button, Got it', w.tinted.join() === 'plGotIt:Got it' && w.acts.join() === 'plGotIt', w.acts);
  const first = (await live()).filter((e) => e[0] === 'step');
  check('the step is told as a first meeting', first.length === 1 && first[0][1].first === true && first[0][1].name === 'Arm circles' && first[0][1].kind === 'warmup', first);
  await shot('howto');
  await tap('[data-act="plGotIt"]');
  const s1 = await look();
  check('Got it goes on to the step, ready to start', !s1.how && s1.tinted.join() === 'plStartTimer:Start' && s1.amount === '30 seconds', s1.tinted);
  check('and the move is met for good', await page.evaluate(() => window.GH.ui.S.seen.howto.wu_circles === 1));
  await page.evaluate(() => { const U = window.GH.ui; U.openMobility(); U.openPlayer(); });
  await settle(500);
  check('never forced twice: the same step opened again is the step', !(await look()).how);
  check('the step isn\'t told again as a first meeting', (await live()).filter((e) => e[0] === 'step').slice(-1)[0][1].first === false);
  // L5, L8: How to stays a tap away, on the figure.
  check('L8: an obvious How to on the figure\'s card', s1.howBtn === 'How to' && s1.figAct === 'plHowTo', s1.howBtn);
  await tap('.pl-fig-card');
  await page.waitForSelector('dialog.rf-sheet[open] .how-step', { timeout: 5000 }).catch(() => null);
  await settle(600);
  const sheet = await page.evaluate(() => {
    const d = document.querySelector('dialog.rf-sheet[open]');
    return d ? { title: d.querySelector('.rf-sheet-title').textContent, beats: [...d.querySelectorAll('.how-beat')].map((b) => b.textContent).join(), pics: [...d.querySelectorAll('.how-pic')].every((x) => x.firstChild), mistake: !!d.querySelector('.how-mistake .how-fix'), fig: !!d.querySelector('.sheet-fig > *'), views: [...d.querySelectorAll('input[name="figView"]')].map((i) => i.value).join(), three: !!(window.GH.ui.figure3dOk && window.GH.ui.figure3dOk()), text: d.textContent } : null;
  });
  check('L5: it opens the move\'s How to: the figure, the same three beats with pictures, the mistake and the fix', !!sheet && sheet.title === 'Arm circles' && sheet.beats === 'Start,Move,Finish' && sheet.pics && sheet.mistake && sheet.fig, sheet && sheet.beats);
  check('K6: with how to breathe', !!sheet && /Slow breaths through your nose/.test(sheet.text));
  check('K7, L8: and the other angles of the figure, where 3D draws', !!sheet && (!sheet.three || sheet.views === 'three-quarter,side,front'), sheet && sheet.views);
  await shot('howto-sheet');
  await page.keyboard.press('Escape');
  await settle(700);
  // A move with a log is met: no walk-through. A warm-up nobody logs is met after three workouts.
  const metBy = await page.evaluate(() => {
    const U = window.GH.ui, S = U.S, A = S.active;
    const has = () => { U.openMobility(); U.openPlayer(); return !!document.querySelector('#player [data-act="plGotIt"]'); };
    A.idx = A.steps.findIndex((st) => st.kind === 'set' && st.item.moveId === 'curl_std');
    const fresh = has();
    S.log.push({ type: 'workout', day: A.day - 2, items: [{ moveId: 'curl_std', sets: [{ set: 0, amount: 10, target: 10 }] }] });
    const logged = !has();
    A.idx = A.steps.findIndex((st) => st.kind === 'warmup' && st.item.moveId === 'wu_legswing');
    const warm1 = has();
    S.log.push({ type: 'workout', day: A.day - 4, items: [] }, { type: 'workout', day: A.day - 6, items: [] });
    const warm3 = !has();
    S.log.length = 0;
    return { fresh, logged, warm1, warm3 };
  });
  check('a move with a set in the log has been met; a warm-up, after three workouts', metBy.fresh && metBy.logged && metBy.warm1 && metBy.warm3, metBy);
}

/* ------------------------------------------------------------------ a set */
section('A set');
{
  await craft();
  await at(`st.kind === 'set' && st.item.moveId === 'curl_std' && st.set === 0`);
  const a = await look();
  const cues = await page.evaluate(() => window.GH.moves.MOVES.curl_std.cues);
  check('what the move is, how many, in words: "12 reps"', a.name === 'Dumbbell curl' && a.amount === '12 reps' && /Biceps · set 1 of 3/.test(a.eyebrow), a.amount);
  check('L1: one instruction on screen, the move\'s first', a.cues === 1 && a.cue === cues[0], a.cue);
  check('how hard to go is there, under it', /^Stop with \d-\d reps left/.test(a.hint), a.hint);
  check('one main button, Done, and no stepper on the face', a.tinted.join() === 'plDone:Done' && !a.stepper && a.acts.join() === 'plFewer,plDone', a.acts);
  check('L6: the common mistake isn\'t on a set\'s screen', !/Swinging the weight/.test(a.main));
  await shot('set');
  await tap('[data-act="plDone"]');
  const r = await look();
  check('Done logs the reps asked for and the rest begins', /^Logged 12 reps/.test(r.logged) && r.ring && r.acts.includes('plSkipRest'), r.logged);
  check('L9: the rest shows what\'s next: its picture, its name, how many, which set, its instruction', r.nextPic && /^Up next ?Dumbbell curl ?12 reps · set 2 of 3 ?/.test(r.next) && r.next.endsWith(cues[1]) && r.nextAct === 'plHowTo', r.next);
  await shot('rest');
  await tap('[data-act="plSkipRest"]');
  const b = await look();
  check('L2: the second set brings the second instruction', b.cue === cues[1] && /set 2 of 3/.test(b.eyebrow), b.cue);
  // Did fewer? asks for the reps done, and Done logs them.
  await tap('[data-act="plFewer"]');
  const f = await look();
  check('Did fewer? brings the stepper in its place', f.stepper && !f.acts.includes('plFewer'), f.acts);
  await page.fill('#player #plReps', '9');
  await tap('[data-act="plDone"]');
  const r2 = await look();
  check('and Done logs what was done', /^Logged 9 reps/.test(r2.logged) && await page.evaluate(() => window.GH.ui.S.active.logs[0].sets.map((x) => x.amount).join() === '12,9'), r2.logged);
  await tap('[data-act="plSkipRest"]');
  const c = await look();
  check('L2: the third set the third instruction, and the stepper is gone again', c.cue === cues[2] && !c.stepper && c.amount === '10 reps', [c.cue, c.amount]);
}

/* ------------------------------------------------------------------ a hold */
section('A hold, its clock and Pause');
{
  await craft();
  await at(`st.kind === 'set' && st.item.moveId === 'sq_wallsit'`);
  const a = await look();
  check('"30 seconds", and one button, Start', a.amount === '30 seconds' && a.tinted.join() === 'plStartTimer:Start', a.amount);
  await shot('hold');
  await page.evaluate(() => { window.__cues.length = 0; });
  await page.click('#player [data-act="plStartTimer"]');
  await run(1);
  check('T2: it starts with a 3-2-1', (await look()).count === '2' || (await look()).count === '3', (await look()).count);
  await run(2.3);
  const going = await look();
  check('then the clock runs, with Pause and Stop early', going.ring && /^0:(29|30)$/.test(going.count) && going.acts.join() === 'plPause,plStopEarly', [going.count, going.acts]);
  check('How to is still a tap away while it runs', going.figAct === 'plHowTo' && going.howBtn === 'How to');
  // Pause holds the clock where it is.
  await run(4);
  await page.click('#player [data-act="plPause"]');
  await page.clock.fastForward(300);
  const p1 = await look();
  await run(20);
  const p2 = await look();
  check('Pause holds the time and says so, with Resume as the main button', p1.paused === 'Paused' && p2.count === p1.count && p2.tinted.join() === 'plResume:Resume', [p1.count, p2.count, p2.tinted]);
  await shot('paused');
  await page.click('#player [data-act="plResume"]');
  await run(2);
  const p3 = await look();
  const secs = (t) => t.split(':').reduce((x, y) => x * 60 + Number(y), 0);
  check('Resume carries on from there', !p3.paused && secs(p3.count) < secs(p1.count) && secs(p3.count) >= secs(p1.count) - 3, [p1.count, p3.count]);
  await run(30);
  await page.waitForTimeout(200);
  const cues = await page.evaluate(() => window.__cues.join());
  check('T2: three beats in, go, three beats out and done', cues === 'countdown,countdown,countdown,go,countdown,countdown,countdown,done', cues);
  const ev = types(await live());
  check('the pause and the resume are told', / pause resume /.test(ev), ev);
  check('the hold is logged in full and the next step waits', await page.evaluate(() => { const A = window.GH.ui.S.active; return A.logs[1].sets.length === 1 && A.logs[1].sets[0].amount === 30; }));
}

/* ------------------------------------------------------------------ circles change direction */
section('Halfway');
{
  // (A halo goes round one way and then the other. Arm circles are drawn one way and one size, so
  // their words say that, and nothing tells them to switch: test/sides.mjs.)
  await craft(null, ['wu_halo', 'wu_legswing']);
  await at(`st.kind === 'warmup' && st.item.moveId === 'wu_halo'`);
  await page.click('#player [data-act="plStartTimer"]');
  await run(3.2);
  await run(13);
  const before = await look();
  await page.evaluate(() => { window.__cues.length = 0; });
  await run(3);
  const after = await look();
  check('a halo is told to go the other way halfway through, with a beat', !before.half && after.half === 'Now circle the other way' && await page.evaluate(() => window.__cues.includes('go')), [before.half, after.half]);
}

/* ------------------------------------------------------------------ one-sided moves */
section('A one-sided warm-up: both legs, with a changeover');
{
  await craft();
  await at(`st.kind === 'warmup' && st.item.moveId === 'wu_legswing'`);
  const a = await look();
  check('S2: leg swings say how long for this leg and which leg, in words', a.amount === '15 seconds' && /^Left leg first ?the one that swings$/.test(a.side) && a.stSide === 'L', [a.amount, a.side]);
  await shot('warmup-left');
  const figL = await page.evaluate(() => { const f = document.querySelector('#player .pl-fig'); return f ? f.innerHTML.length : 0; });
  await page.evaluate(() => { window.__hx.length = 0; });
  await page.click('#player [data-act="plStartTimer"]');
  await run(3.2);
  await run(15.2);
  await page.waitForTimeout(200);
  const sw = await look();
  check('S3: when the first leg\'s time is up, the changeover: Switch sides, the other leg, a count of 5', /^Switch sides ?Right leg/.test(sw.side) && sw.stSide === 'R' && /^[45]$/.test(sw.count) && sw.ring, [sw.side, sw.count]);
  check('with Start now for someone ready, and Pause for someone who isn\'t', sw.tinted.join() === 'plGo:Start now' && sw.acts.join() === 'plPause,plGo', sw.acts);
  await shot('switch');
  await page.clock.fastForward(600);
  const said = await live();
  const swAt = said.findIndex((e) => e[0] === 'switch');
  check('the changeover is told, with the side coming up and its seconds', swAt > 0 && said[swAt][1].side === 'R' && said[swAt][1].secs === 5, said[swAt]);
  const from = said.findIndex((e) => e[0] === 'step');
  check('S3: and felt (after the first side\'s own buzz)', await page.evaluate(() => window.__hx.includes('swap')));
  check('the first leg counted its 15 seconds down, once a second', from >= 0 && said.slice(from, swAt).filter((e) => e[0] === 'count').map((e) => e[1].left).join() === '15,14,13,12,11,10,9,8,7,6,5,4,3,2,1', said.slice(0, swAt).map((e) => e[0] === 'count' ? e[1].left : e[0]));
  check('the figure is drawn again for the other side', figL > 0 && await page.evaluate(() => !!document.querySelector('#player .pl-fig > *')));
  await run(5.2);
  const going = await look();
  check('the other leg starts by itself', going.stSide === 'R' && /^0:1[45]$/.test(going.count) && going.acts.includes('plStopEarly'), [going.count, going.acts]);
  await shot('warmup-right');
  await run(16);
  await page.waitForTimeout(200);
  const done = await look();
  const all = await live();
  const order = all.map((e) => (e[0] === 'count' ? 'c' : e[0])).join(' ').replace(/c( c)+/g, 'c*');
  check('S4: both legs got the same time, and the order told is step, counts, switch, counts, step, counts', order.startsWith('start step c* switch c* step c* step') && all.filter((e) => e[0] === 'step').slice(0, 2).map((e) => `${e[1].side}${e[1].secs}`).join() === 'L15,R15', order);
  check('then the next move', done.move !== 'wu_legswing', done.move);
  // Skip on the first side skips the move, not half of it.
  await craft();
  await at(`st.kind === 'warmup' && st.item.moveId === 'wu_legswing'`);
  await page.click('#player [data-act="plStartTimer"]');
  await run(4);
  await tap('[data-act="plStopEarly"]');
  check('Skip on the first side skips both', (await look()).move !== 'wu_legswing', (await look()).move);
}

section('A one-sided set: both sides, each its own reps, or the second held to a weaker first');
{
  // (1.16.1: these legs are equal. Until then the left counted as a weaker leg, coloured as one, and
  // the right was held to what it did.)
  const splits = async (leg) => {
    await craft();
    await page.evaluate((side) => { window.GH.ui.S.catchup.leg = { side: side || 'L', active: !!side, tests: [] }; }, leg);
    await at(`st.kind === 'set' && st.item.moveId === 'sq_split' && st.first === true`);
    const a = await look();
    await shot(leg ? 'side-left-weaker' : 'side-left');
    await page.evaluate(() => { window.__live.length = 0; window.__hx.length = 0; });
    await tap('[data-act="plFewer"]');
    await page.fill('#player #plReps', '8');
    await tap('[data-act="plDone"]');
    await page.clock.fastForward(600);
    const b = await look(), said = await live();
    await shot(leg ? 'side-right-held' : 'side-right');
    return { a, b, said };
  };
  const { a, b, said } = await splits(null);
  check('S2: a split squat says how many and which leg, and which one that is', a.amount === '10 reps' && /^Left leg first ?the one in front$/.test(a.side), a.side);
  check('S2, S3: Done on the first leg brings Switch sides and the other leg, no rest between', /^Switch sides ?Right leg ?the one in front$/.test(b.side) && b.stSide === 'R' && !b.ring && b.tinted.join() === 'plDone:Done', b.side);
  check('equal legs: 8 on the left still asks the right for its own 10, and nothing calls the left weaker', b.amount === '10 reps' && !/Match the first side/.test(b.hint) && !a.lead && !b.lead, [b.amount, b.hint, a.lead, b.lead]);
  check('told as a switch, then the step for the other side', types(said) === 'switch step' && said[0][1].side === 'R' && said[0][1].secs === 0 && said[1][1].side === 'R' && said[1][1].reps === 10, types(said));
  check('and felt', await page.evaluate(() => window.__hx.join() === 'tick,setDone,swap' || window.__hx.slice(-2).join() === 'setDone,swap'), await page.evaluate(() => window.__hx.join()));
  const w = await splits('L');
  check('S4: with a weaker left leg, the right is asked for what the left did, never more', w.b.amount === '8 reps' && /Match the first side, never more/.test(w.b.hint) && w.said[1][1].reps === 8, [w.b.amount, w.b.hint]);
  check('and the left is the one in the weaker side\'s colour', w.a.lead && !w.b.lead, [w.a.lead, w.b.lead]);
  await page.evaluate(() => { window.GH.ui.S.catchup.leg = { side: 'L', active: false, tests: [] }; });
}

section('A one-sided finisher and stretch');
{
  await craft();
  await at(`st.kind === 'interval'`);
  const a = await look();
  check('a one-arm finisher round: half its time for this arm', a.amount === '10 seconds' && /^Left arm first/.test(a.side) && /round 1 of 2/.test(a.eyebrow), [a.amount, a.side]);
  await page.click('#player [data-act="plStartTimer"]');
  await run(3.2);
  await run(10.2);
  await page.waitForTimeout(150);
  const sw = await look();
  check('then the changeover to the other arm, in the same round', /^Switch sides ?Right arm/.test(sw.side) && /round 1 of 2/.test(sw.eyebrow), sw.side);
  await run(5.2);
  await run(10.3);
  await page.waitForTimeout(150);
  const rest = await look();
  check('and the round\'s rest after both arms', rest.ring && rest.acts.includes('plSkipRest') && /round 2 of 2/.test(rest.next) && await page.evaluate(() => window.GH.ui.S.active.finisher.rounds === 1), rest.next);
  await craft();
  await at(`st.kind === 'cooldown'`);
  const c = await look();
  check('a stretch for each side: "15 seconds", "Left leg first", which leg that is', c.amount === '15 seconds' && /^Left leg first ?the knee on the floor$/.test(c.side), [c.amount, c.side]);
  await shot('cooldown');
}

/* ------------------------------------------------------------------ taking turns, supersets */
section('Moves that take turns, and supersets in words');
{
  await craft();
  await at(`st.kind === 'set' && st.item.moveId === 'ab_deadbug'`);
  const d = await look();
  check('a dead bug says what its count means: "8 reps", "Alternating sides"', d.amount === '8 reps' && d.side === 'Alternating sides', [d.amount, d.side]);
  await shot('alternating');
  await craft();
  await at(`st.kind === 'set' && st.item.moveId === 'sq_bw' && st.set === 0`);
  const a = await look();
  check('the first move of a pair says what follows, in words', a.then === 'Then straight into Overhead extension.' && !/\bA1\b|\bA2\b/.test(a.text), a.then);
  await shot('superset');
  await tap('[data-act="plDone"]');
  const r = await look();
  check('the short break between them says so too, with the next move\'s picture', /^Change over$/.test(r.eyebrow) && /^Then straight into ?Overhead extension ?12 reps/.test(r.next) && r.nextPic && !/\bA1\b|\bA2\b/.test(r.text), [r.eyebrow, r.next]);
  await shot('superset-rest');
  await tap('[data-act="plSkipRest"]');
  const b = await look();
  check('the second move of the pair is followed by a rest, so it promises nothing', b.name === 'Overhead extension' && b.then === '' && !/\bA1\b|\bA2\b/.test(b.text), b.then);
  await tap('[data-act="plDone"]');
  check('and then the real rest, with the first move up next', /^Rest$/.test((await look()).eyebrow) && /^Up next ?Bodyweight squat/.test((await look()).next), (await look()).next);
}

/* ------------------------------------------------------------------ the live events, a whole workout */
section('The live events over a whole workout');
{
  await craft();
  await at('true');
  // Driven only by the commands, as the lock screen would: next, with the clock run on between.
  let guard = 0, checkin = false;
  while (guard++ < 400) {
    const st = await page.evaluate(() => {
      const U = window.GH.ui, p = document.getElementById('player');
      if (p.hidden) return 'hidden';
      if (p.querySelector('[data-act="plSaveCheckin"]')) return 'checkin';
      if (p.querySelector('.pl-rir') && !p.querySelector('.pl-rir input:checked')) { p.querySelector('.pl-rir input[value="12"]').click(); return 'answered'; }
      if (p.querySelector('.pl-timer .rf-ring') && !p.querySelector('.pl-timer.is-over') && !p.querySelector('.pl-rest')) return 'clock';
      return U.player.command('next') ? 'next' : 'wait';
    });
    if (st === 'checkin') { checkin = true; break; }
    if (st === 'hidden') break;
    // A clock is let run (its counts are part of what's told); a rest is skipped by the next command.
    if (st === 'clock') { await run(1); continue; }
    await page.clock.fastForward(350);
  }
  check('next, and the clock, carry a whole workout to its check-in', checkin, guard);
  await page.click('#player [data-act="plSaveCheckin"]');
  await settle(600);
  const ev = await live();
  const seq = ev.map((e) => e[0]);
  // The contract's order: start, then for each step: step, count..., (switch, count...), (rest,
  // count..., restEnd), and done at the end.
  const bad = [];
  let state = 'none';
  ev.forEach(([t, d], i) => {
    const ok = {
      start: state === 'none',
      step: ['start', 'step', 'count', 'switch', 'switchCount', 'restEnd'].includes(state),
      count: d.rest ? ['rest', 'restCount'].includes(state) : ['step', 'count', 'switch', 'switchCount'].includes(state),
      switch: ['step', 'count'].includes(state),
      rest: ['step', 'count'].includes(state),
      restEnd: ['rest', 'restCount'].includes(state),
      done: ['step', 'count', 'restEnd'].includes(state),
      pause: false, resume: false, close: false,
    }[t];
    if (!ok) bad.push(`${i}: ${t} after ${state}`);
    state = t === 'count' ? (d.rest ? 'restCount' : state === 'switch' || state === 'switchCount' ? 'switchCount' : 'count') : t;
  });
  check('they come in the contract\'s order: start, step, counts, switch, rest and restEnd, done', !bad.length && seq[0] === 'start' && seq[seq.length - 1] === 'done', bad.length ? bad.slice(0, 6) : seq.slice(-4));
  const n = (t) => seq.filter((x) => x === t).length;
  const steps = ev.filter((e) => e[0] === 'step').map((e) => e[1]);
  const total = await page.evaluate(() => window.GH.ui.S.log.filter((l) => l.type === 'workout').length);
  check('start says the workout and how many steps; done says it\'s saved', ev[0][1].title === 'Arms and legs' && ev[0][1].steps === steps.length && ev[0][1].at === 0 && ev[ev.length - 1][1].title === 'Arms and legs' && ev[ev.length - 1][1].minutes >= 1 && total === 1, [ev[0][1], ev[ev.length - 1][1], steps.length]);
  check('every step is told once, in order', steps.map((s) => s.i).join() === steps.map((_, i) => i).join(), steps.map((s) => s.i));
  const kinds = [...new Set(steps.map((s) => s.kind))].join();
  check('warm-ups, sets, finisher rounds and stretches, each as its own kind', kinds === 'warmup,set,interval,cooldown', kinds);
  // The step's fields are what the screen shows.
  const curl = steps.find((s) => s.name === 'Dumbbell curl'), sit = steps.find((s) => s.name === 'Wall sit'), swing = steps.find((s) => s.kind === 'interval');
  check('a set: its reps, set 1 of 3, its weight in short, the one instruction, the next step\'s name', curl.reps === 12 && curl.secs === null && curl.set === 1 && curl.of === 3 && curl.load === '10 lb' && curl.cue === 'Elbows pinned to your sides.' && curl.side === null && curl.next === 'Dumbbell curl' && curl.first === false, curl);
  check('a hold: its seconds; a finisher round: its seconds, round and side', sit.secs === 30 && sit.reps === null && swing.secs === 10 && swing.set === 1 && swing.of === 2 && swing.side === 'L', [sit, swing]);
  // Every one-sided move has its switch between its two sides.
  const sides = [];
  ev.forEach(([t, d], i) => { if (t === 'step' && d.side) sides.push({ i, side: d.side, name: d.name, set: d.set }); });
  const pairs = sides.filter((s) => s.side === 'L').map((l) => { const r = sides.find((x) => x.i > l.i && x.name === l.name && x.set === l.set && x.side === 'R'); return r ? ev.slice(l.i, r.i).filter((e) => e[0] === 'switch').map((e) => `${e[1].side}${e[1].secs}`).join() : 'no other side'; });
  check('a switch between the two sides of every one-sided move: 5 s standing, 8 s kneeling, none to count on a set', pairs.join(' ') === 'R5 R0 R5 R5 R8', pairs);
  check('a rest for each set that has one, each ended', n('rest') === n('restEnd') && n('rest') >= 8 && ev.filter((e) => e[0] === 'restEnd').every((e) => e[1].skipped === true || e[1].skipped === false), [n('rest'), n('restEnd')]);
  const rest0 = ev.find((e) => e[0] === 'rest');
  check('a rest says its seconds and what comes next', rest0[1].secs === 60 && rest0[1].next === 'Dumbbell curl' && rest0[1].nextSide === null, rest0);
  check('no clock ran untold: counts for the holds, the changeovers and the finisher', n('count') > 60, n('count'));
  await page.evaluate(() => window.GH.ui.act.plClose());
  await settle(500);
}

section('Commands');
{
  await craft();
  const r0 = await page.evaluate(() => window.GH.ui.player.command('next'));
  check('nothing to command with no player on screen', r0 === false);
  await at(`st.kind === 'set' && st.item.moveId === 'sq_wallsit'`);
  const r = await page.evaluate(() => {
    const U = window.GH.ui, c = U.player.command, out = {};
    out.pauseIdle = c('pause'); out.resumeIdle = c('resume'); out.other = c('dance');
    out.next = c('next'); // Start
    return out;
  });
  await run(3.5);
  const r2 = await page.evaluate(() => { const c = window.GH.ui.player.command; return { pause: c('pause'), again: c('pause'), paused: !!document.querySelector('#player .pl-paused') }; });
  await run(5);
  const r3 = await page.evaluate(() => { const c = window.GH.ui.player.command; return { next: c('next'), paused: !!document.querySelector('#player .pl-paused'), resume: c('resume') }; });
  check('pause and resume answer false with no clock running, and an unknown command too', r.pauseIdle === false && r.resumeIdle === false && r.other === false && r.next === true, r);
  check('pause holds a running clock once; next on a paused clock resumes it', r2.pause === true && r2.again === false && r2.paused && r3.next === true && !r3.paused && r3.resume === false, [r2, r3]);
  await page.evaluate(() => { window.__live.length = 0; window.GH.ui.playerBack(); });
  await settle(700);
  const asked = await page.evaluate(() => !!document.querySelector('dialog.leave-sheet[open]'));
  await page.evaluate(() => window.GH.ui.act.plKeep());
  await settle(900);
  await page.waitForFunction(() => document.getElementById('player').hidden, null, { timeout: 4000 }).catch(() => null);
  const closed = await page.evaluate(() => ({ hidden: document.getElementById('player').hidden, live: window.__live.map((e) => e[0]).join(' '), next: window.GH.ui.player.command('next') }));
  check('putting the player away (Back asks, Keep it for later) is told as close, and commands stop applying', asked && closed.hidden && closed.live.split(' ').pop() === 'close' && closed.next === false, closed);
  // The menu and the finish take other parts' additions.
  await page.evaluate(() => {
    const U = window.GH.ui;
    U.playerMenu.push(() => ({ act: 'plHowTo', icon: 'info', label: 'A row from elsewhere' }));
    U.finishParts.push(() => '<p class="pl-pad" id="fromElsewhere">A block from elsewhere</p>');
    U.openPlayer();
    U.act.plMenu(document.querySelector('#player [data-act="plMenu"]'));
  });
  await settle(400);
  const hooks = await page.evaluate(() => ({ row: [...document.querySelectorAll('.rf-menu button, .gh-menu button')].some((b) => /A row from elsewhere/.test(b.textContent)) }));
  await page.keyboard.press('Escape');
  await settle(400);
  check('another part\'s row shows in the player\'s menu', hooks.row, hooks);
  await page.evaluate(() => { const U = window.GH.ui; U.act.plFinishNow(); });
  await settle(400);
  await page.click('#player [data-act="plSaveCheckin"]');
  await settle(700);
  check('and another part\'s block on the finish screen', await page.evaluate(() => !!document.querySelector('#player #fromElsewhere')));
}

/* ------------------------------------------------------------------ what was really done (1.16.1) */
// Ends whatever the last section left: no workout, no sheet, no player.
const clear = async () => {
  await page.evaluate(() => { const U = window.GH.ui; U.closeSheets(); if (U.S.active) window.GH.brain.cancelWorkout(U.S); U.openMobility(); U.playerBack(); });
  await settle(700);
};
const act = async (name, ms) => { await page.evaluate((n) => window.GH.ui.act[n](), name); await settle(ms || 450); };
const A = (fn) => page.evaluate(`(() => { const S = window.GH.ui.S, A = S.active; return (${fn})(A, S); })()`);

section('A hold paused, then stopped early');
{
  await clear();
  await craft();
  await at(`st.kind === 'set' && st.item.moveId === 'sq_wallsit'`);
  await page.click('#player [data-act="plStartTimer"]');
  await run(3.2);
  await run(10);
  await page.click('#player [data-act="plPause"]');
  await run(300);
  check('(paused for five minutes, with Stop early there)', (await look()).paused === 'Paused' && (await look()).acts.includes('plStopEarly'));
  await tap('[data-act="plStopEarly"]');
  const got = await A(`(a) => a.logs[1].sets.map((x) => x.amount)`);
  check('it logs the ten seconds held, not the pause', got.length === 1 && got[0] >= 9 && got[0] <= 11, got);
  // The clock left to itself for longer than the hold (a phone asleep): never more than the hold.
  await craft();
  await at(`st.kind === 'set' && st.item.moveId === 'sq_wallsit'`);
  const most = await page.evaluate(() => {
    const U = window.GH.ui, real = Date.now;
    U.act.plStartTimer();
    try {
      Date.now = () => real() + 4000; U.act.plGo(); // the hold begins
      Date.now = () => real() + 604000; U.act.plStopEarly(); // ten minutes on, before a tick has run
    } finally { Date.now = real; }
    return U.S.active.logs[1].sets.map((x) => x.amount);
  });
  check('and never more than the hold\'s own 30 seconds', most.join() === '30', most);
}

section('Skip isn\'t done');
{
  await craft();
  await at(`st.kind === 'interval' && st.round === 1 && st.first === false`);
  await page.evaluate(() => { window.GH.ui.S.active.finisher.rounds = 0; });
  await page.click('#player [data-act="plStartTimer"]');
  await run(3.2);
  await run(2);
  const b = await look();
  check('a finisher round has Skip', b.tinted.join() === 'plStopEarly:Skip', b.tinted);
  await tap('[data-act="plStopEarly"]');
  const r = await A(`(a) => ({ rounds: a.finisher.rounds, kind: a.steps[a.idx].kind })`);
  check('skipped, it isn\'t a round done', r.rounds === 0 && r.kind === 'cooldown', r);
  check('and with none done, nobody asks how many more rounds they had left', !(await page.evaluate(() => !!document.querySelector('#player .pl-rir'))));
  // A one-sided hold's other side, skipped from a paused changeover.
  await craft();
  await page.evaluate(() => {
    const GH = window.GH, B = GH.brain, M = GH.moves.MOVES, S = GH.ui.S, A = S.active, m = Object.values(M).find((x) => x.uni && x.timed && x.family && x.group === 'abs');
    const it = { kind: 'move', fam: m.family, moveId: m.id, name: m.name, group: m.group, sets: 2, target: 20, timed: true, uni: true, rest: 60, load: null, superset: null, uid: 'i9' };
    Object.assign(A.session, { items: [it], warmup: [], mobility: [], finisher: null });
    A.steps = B.steps(S, A.session); A.idx = 0; A.finisher = null; S.seen.howto[m.id] = 1;
    A.logs = [{ fam: it.fam, moveId: m.id, kind: 'move', target: 20, sets: [], rir: null, aim: null, timed: true, group: m.group, uni: true }];
  });
  await at('true');
  await page.click('#player [data-act="plStartTimer"]');
  await run(3.2);
  await run(20.3);
  await page.click('#player [data-act="plPause"]');
  await settle(300);
  const sw = await page.evaluate(() => { const b = document.querySelector('#player [data-act="plStopEarly"]'); return b ? b.textContent.trim() : ''; });
  await tap('[data-act="plStopEarly"]');
  const u = await A(`(a) => ({ sets: a.logs[0].sets.map((x) => x.amount), cur: a.session.items[0].curTarget || null })`);
  check('the other side of a hold can be skipped before it starts, and isn\'t logged as a second held', sw === 'Skip' && u.sets.join() === '20,0' && u.cur === null, [sw, u]);
}

section('A flow skipped through');
{
  await clear();
  const skipAll = async (open) => {
    await page.evaluate(open);
    await settle(500);
    for (let i = 0; i < 60; i++) {
      const s = await page.evaluate(() => { const p = document.getElementById('player'), U = window.GH.ui; if (p.querySelector('[data-act="plClose"]')) return 'end'; for (const a of ['plGotIt', 'plStartTimer', 'plGo', 'plStopEarly']) if (p.querySelector(`[data-act="${a}"]`)) { U.act[a](); return a; } return 'wait'; });
      if (s === 'end') break;
      await page.clock.fastForward(s === 'wait' ? 1000 : 600);
    }
    await settle(400);
    return page.evaluate(() => ({ title: document.querySelector('#player .rf-large-title').textContent, text: document.querySelector('#player .pl-scroll').textContent.replace(/\s+/g, ' '), log: window.GH.ui.S.log.filter((l) => (l.type === 'light' && l.mobility) || l.type === 'snack').length }));
  };
  const m = await skipAll(() => { const U = window.GH.ui; U.S.log = U.S.log.filter((l) => l.type !== 'light' && l.type !== 'snack'); U.openMobility(); });
  check('every stretch skipped: not logged, and it says so', m.log === 0 && m.title === 'Stopped early' && /isn't logged/.test(m.text), m);
  await act('plClose', 700);
  const s = await skipAll(() => { const U = window.GH.ui; U.openMobility({ items: [{ kind: 'mobility', moveId: 'wu_march', name: 'March', timed: true, target: 60, uni: false }], snack: { id: 'S-1', title: 'Fast march' } }); });
  check('nor is a snack', s.log === 0 && s.title === 'Stopped early', s);
  await act('plClose', 700);
  // Done for real, it counts as it did.
  await page.evaluate(() => window.GH.ui.openMobility({ items: [{ kind: 'mobility', moveId: 'mob_catcow', name: 'Cat-cow', timed: true, target: 20, uni: false }] }));
  await settle(400);
  for (let i = 0; i < 40; i++) {
    const on = await page.evaluate(() => { const p = document.getElementById('player'), U = window.GH.ui; if (p.querySelector('[data-act="plClose"]')) return false; for (const a of ['plGotIt', 'plStartTimer']) if (p.querySelector(`[data-act="${a}"]`)) { U.act[a](); break; } return true; });
    if (!on) break;
    await page.clock.fastForward(1000);
  }
  await settle(600);
  check('one held to the end is logged', await page.evaluate(() => document.querySelector('#player .rf-large-title').textContent === 'Mobility done' && window.GH.ui.S.log.some((l) => l.type === 'light' && l.mobility)));
  await page.evaluate(() => { const S = window.GH.ui.S; S.log = S.log.filter((l) => l.type !== 'light'); });
  await act('plClose', 700);
}

section('Finish now, and back to the workout');
{
  await craft();
  await at(`st.kind === 'set' && st.item.moveId === 'sq_wallsit'`);
  const menu = () => page.evaluate(() => !!document.querySelector('#player .pl-top [data-act="plMenu"]'));
  check('the menu is there during the workout', await menu());
  await page.click('#player [data-act="plStartTimer"]');
  await run(3.2);
  await run(10);
  await page.click('#player [data-act="plMenu"]');
  await settle(400);
  await page.click('.gh-menu [data-act="plFinishNow"]');
  await settle(600);
  const ck = await page.evaluate(() => { const p = document.getElementById('player'), b = p.querySelector('[data-act="plBack"]'); return { save: !!p.querySelector('[data-act="plSaveCheckin"]'), back: b ? b.textContent.trim() : '', text: p.querySelector('.pl-scroll').textContent }; });
  check('the check-in has Back to the workout', ck.save && ck.back === 'Back to the workout', ck);
  check('and no menu: nothing in it applies there', !(await menu()));
  await shot('checkin-back');
  await run(60);
  await tap('[data-act="plBack"]');
  const back = await look();
  check('it goes back to the hold, paused where it was', back.move === 'sq_wallsit' && back.paused === 'Paused' && /^0:(19|20|21)$/.test(back.count), [back.move, back.paused, back.count]);
  await page.click('#player [data-act="plResume"]');
  await run(22);
  check('and it runs to its end', await A(`(a) => a.logs[1].sets.length === 1 && a.logs[1].sets[0].amount === 30`));
  // From a rest, and with Android's Back.
  check('(now resting)', (await look()).acts.includes('plSkipRest') || (await page.evaluate(() => !!document.querySelector('#player .pl-rir'))));
  await craft();
  await at(`st.kind === 'set' && st.item.moveId === 'curl_std' && st.set === 0`);
  await tap('[data-act="plDone"]');
  await act('plFinishNow');
  await page.evaluate(() => window.__gh.back());
  await settle(600);
  const r = await look();
  check('Android\'s Back does the same: from a rest, on to the next set', r.move === 'curl_std' && /set 2 of 3/.test(r.eyebrow) && r.tinted.join() === 'plDone:Done', [r.eyebrow, r.tinted]);
  // Put away at the check-in, it's still the check-in, and the way back is still there.
  await act('plFinishNow');
  await page.click('#player [data-act="plMin"]');
  // (Once its animation's over, however long that takes here: it runs on the real clock, not the test's.)
  const away = await page.waitForFunction(() => { const p = document.getElementById('player'); return p.hidden && !p.getAnimations().length; }, null, { timeout: 10000, polling: 50 }).then(() => true, () => false);
  await settle(100);
  await page.evaluate(() => window.GH.ui.openPlayer());
  await settle(500);
  check('the check-in\'s own button puts it away, and it opens where it was with Back to the workout', away && await page.evaluate(() => !!document.querySelector('#player [data-act="plBack"]')), away);
  // Every step done: nothing to go back to.
  await craft();
  await page.evaluate(() => { const U = window.GH.ui, B = window.GH.brain; while (U.S.active.idx < U.S.active.steps.length) B.completeStep(U.S, {}); U.openMobility(); U.openPlayer(); });
  await settle(500);
  check('a workout done to the end has nothing to go back to', await page.evaluate(() => !!document.querySelector('#player [data-act="plSaveCheckin"]') && !document.querySelector('#player [data-act="plBack"]')));
  await page.click('#player [data-act="plSaveCheckin"]');
  await settle(700);
  const next = await page.evaluate(() => { const p = document.getElementById('player'); return { title: p.querySelector('.rf-large-title').textContent, menu: !!p.querySelector('[data-act="plMenu"]') }; });
  check('Next time has no menu either (Cancel and Finish now would do nothing)', next.title === 'Next time' && !next.menu, next);
  await act('plClose', 700);
}

section('Another workout starts afresh');
{
  await craft();
  await page.evaluate(() => { const U = window.GH.ui; U.openMobility(); U.openPlayer(); U.act.plFinishNow(); U.act.plMin(); });
  await settle(700);
  // Discarded from Today as yesterday's, or gone with a restored backup; then today's is started.
  await page.clock.fastForward(1000);
  await page.evaluate(() => { const U = window.GH.ui, B = window.GH.brain; B.cancelWorkout(U.S); B.startWorkout(U.S, U.today(), { now: Date.now() }); for (const st of U.S.active.steps) U.S.seen.howto[st.item.moveId] = 1; U.openPlayer(); });
  await settle(600);
  check('on its first step, not on the last one\'s check-in', await page.evaluate(() => !document.querySelector('#player [data-act="plSaveCheckin"]') && !!document.querySelector('#player .pl-name')), await page.evaluate(() => document.querySelector('#player').textContent.slice(0, 80)));
}

section('Reps picked stay picked');
{
  await craft();
  await at(`st.kind === 'set' && st.item.moveId === 'curl_std' && st.set === 0`);
  await tap('[data-act="plFewer"]');
  for (let i = 0; i < 4; i++) await page.click('#player .pl-adjust [data-step="-1"]');
  await settle(300);
  const before = await page.evaluate(() => document.querySelector('#plReps').value);
  await tap('.pl-fig-card');
  await page.waitForSelector('dialog.rf-sheet[open]', { timeout: 5000 }).catch(() => null);
  await settle(600);
  await page.evaluate(() => window.__gh.back());
  await settle(900);
  const after = await page.evaluate(() => (document.querySelector('#plReps') || {}).value);
  check('8 reps, a look at How to, and it\'s still 8', before === '8' && after === '8', [before, after]);
  await tap('[data-act="plDone"]');
  check('and Done logs them', await A(`(a) => a.logs[0].sets[0].amount === 8`), await A(`(a) => a.logs[0].sets`));
  await tap('[data-act="plSkipRest"]');
  await tap('[data-act="plFewer"]');
  check('the next set starts from its own target', await page.evaluate(() => document.querySelector('#plReps').value === document.querySelector('#player .pl-big').getAttribute('data-roll')));
}

section('A swap is told');
{
  await craft();
  await at(`st.kind === 'set' && st.item.moveId === 'curl_std' && st.set === 0`);
  await live(true);
  const to = await page.evaluate(() => { const U = window.GH.ui, B = window.GH.brain, o = B.swapOptions(U.S, U.S.active.steps[U.S.active.idx].item, U.today())[0]; U.S.seen.howto[o.id] = 1; U.act.plSwapTo({ dataset: { arg: o.id } }); return o.name; });
  await settle(600);
  const ev = (await live()).filter((e) => e[0] === 'step');
  check('the voice and the lock screen get the new move', ev.length === 1 && ev[0][1].name === to, [to, ev]);
  // From a rest: the rest is over first.
  await craft();
  await at(`st.kind === 'set' && st.item.moveId === 'curl_std' && st.set === 0`);
  await tap('[data-act="plDone"]');
  await live(true);
  await page.evaluate(() => { const U = window.GH.ui, B = window.GH.brain, o = B.swapOptions(U.S, U.S.active.steps[U.S.active.idx].item, U.today())[0]; U.S.seen.howto[o.id] = 1; U.act.plSwapTo({ dataset: { arg: o.id } }); });
  await settle(600);
  const t = types((await live()).filter((e) => e[0] !== 'count'));
  check('from a rest: the rest ends, then the new move', t === 'restEnd step', t);
}

/* ------------------------------------------------------------------ another weight, at home */
section('Another weight for a set at home');
{
  // (1.17: the picker was the gym's only.)
  const kit = (db) => page.evaluate((list) => { const S = window.GH.ui.S; S.profile.equipment.db = list; window.GH.ui.commit(); }, db);
  await kit([10]);
  await craft();
  await at("st.kind === 'set' && st.item.moveId === 'curl_std'");
  check('with one weight in the house there\'s nothing to pick', await page.locator('#player .pl-load').count() === 0 && /10 lb dumbbell/.test((await look()).main), (await look()).main);
  await kit([10, 15, 20]);
  await craft();
  await at("st.kind === 'set' && st.item.moveId === 'curl_std'");
  const chip = () => page.locator('#player .pl-load').innerText().catch(() => '');
  check('with more, the weight is a button', /^10 lb dumbbells?$/.test((await chip()).trim()), await chip());
  await tap('[data-act="plLoad"]');
  const opts = await page.locator('.rf-sheet .load-chips .rf-chip, .rf-sheet .load-chips label, .rf-sheet .load-chips button').allInnerTexts();
  check('with the weights they own', ['10 lb', '15 lb', '20 lb'].every((w) => opts.some((t) => t.startsWith(w))) && !opts.some((t) => /25 lb|5 lb dumb/.test(t) && !/15/.test(t)), opts);
  await shot('home-weight');
  await page.locator('.rf-sheet .load-chips').getByText('15 lb').first().click({ force: true });
  await settle(700);
  check('one tap sets it for the rest of the exercise', /^15 lb/.test((await chip()).trim()), await chip());
  await tap('[data-act="plDone"]');
  check('and the set is logged with it', await page.evaluate(() => { const A = window.GH.ui.S.active, l = A.logs.find((x) => x.moveId === 'curl_std'); return l.sets.length === 1 && Math.abs(l.sets[0].load * 2.20462 - 15) < 0.1; }), (await look()).logged);
  await kit([10]);
}

section('The time a workout takes');
{
  await craft();
  await at(`st.kind === 'set' && st.item.moveId === 'curl_std' && st.set === 0`);
  for (let i = 0; i < 2; i++) { await run(40); await tap('[data-act="plDone"]'); await run(10); await tap('[data-act="plSkipRest"]'); }
  await page.evaluate(() => { const U = window.GH.ui; U.playerBack(); U.act.plKeep(); });
  await settle(700);
  await page.clock.fastForward(20 * 3600000 - 5 * 60000); // (early the next morning)
  await page.evaluate(() => { const U = window.GH.ui; U.openCheckin(); });
  await settle(500);
  await live(true);
  await page.click('#player [data-act="plSaveCheckin"]');
  await settle(700);
  const e = await page.evaluate(() => { const S = window.GH.ui.S, l = S.log[S.log.length - 1]; return { span: Math.round((l.endedAt - l.startedAt) / 60000), min: window.GH.brain.minutesOf ? window.GH.brain.minutesOf(l) : null }; });
  const said = (await live()).find((x) => x[0] === 'done');
  check('kept for later and checked in 20 hours on: the couple of minutes it took', e.span > 1000 && e.min >= 1 && e.min <= 8, e);
  check('the voice says those minutes too', said && said[1].minutes === e.min, said);
  await act('plClose', 800);
}

section('Console');
check('no console errors', !errors.length, errors.slice(0, 5));

await browser.close();
await server.close();
done();
