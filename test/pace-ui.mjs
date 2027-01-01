// test/pace.mjs for what runs in a page: what it measures is divided by how slow this machine is just
// then, so a busy machine passes and slower code doesn't.
//
// The yardstick is a page that never changes, opened and tapped the way the app is, in the same
// browser under the same CPU throttling, before and after each run: a script of about the app's size
// to read and compile and a few hundred cards to lay out (`launch`), and a tap that restyles some of
// them (`tap`). On a busy machine both wait for the same things: the browser, the network, the
// compositor. Each number a run gives is divided by how much slower the yardstick was than on the
// machine the budgets were set on, and the best of the runs is what's held to its budget. Those
// budgets leave each number about half as much again, since one tap or one frame is worth ±16 ms; so
// the suites also take all their numbers together against what they were (`together()`), where that
// noise evens out and code that's 30% slower everywhere fails.
//
// A scroll has a yardstick of its own (`scrollYard()`): a page that never changes, of cards under two
// blurred bars, scrolled and traced the same way. Drawing a frame is the GPU process's work, which no
// CPU throttling reaches, so there a deliberate slowdown is glass: blurred bars over the page (`glass()`),
// each about 15% more for a frame to draw. What a frame costs is that process's CPU time, over the
// yardstick's: on a busy machine a frame waits its turn, but costs about the same.
//
//   GH_SLOW=1.3 node test/ui-perf.mjs    throttles the measured pages 30% more, not the yardstick's
//   GH_SLOW=1.3 node test/ui-scroll.mjs  gives the measured pages 30% more to draw, not the yardstick's
//   (and test/ui-sheet.mjs both)
import { readdirSync, readFileSync } from 'node:fs';

export const SLOW = Math.max(1, Number(process.env.GH_SLOW) || 1);
export const SLACK = 1.2;
// The yardstick's own times at 4x CPU with nothing else running (ms).
const REF = { launch: 800, tap: 60, draw: 5.5 };

const PAGE = (() => {
  let src = '';
  for (let i = 0; i < 8200; i++) src += `F[${i}]=function(a,b){var o={id:a%97,name:"row ${i}",parts:[a,b,a*b%13]};for(var k=0;k<3;k++){o.parts.push((a*k+b)%${7 + (i % 11)})}if(o.parts[2]>6){o.name+=" long"}return o.parts.length+o.id};\n`;
  const card = '(i,p)=>`<div class="c" style="padding:${p}px"><b>Card ${i}</b><p>Two lines of words to lay out, as a card on a phone this wide has, and a few more of them.</p><span>12</span><span>reps</span></div>`';
  return `<!doctype html><meta name="viewport" content="width=390"><style>body{margin:0;font:16px/1.4 sans-serif}.c{margin:8px;border-radius:16px;background:#eef;box-shadow:0 1px 4px #0003}button{position:fixed;left:20px;right:20px;bottom:20px;height:60px}</style>
<div id="list"></div><button>Go</button><script>var F=[];\n${src}
const card=${card};let keep=0,n=0;
const draw=()=>{for(let i=0;i<2600;i++)keep+=F[i*3](i,n);const by=new Map();for(let i=0;i<5000;i++){const k=(i*7919)%1013;by.set(k,(by.get(k)||0)+i%7)}keep+=JSON.stringify([...by].sort((a,b)=>a[1]-b[1])).length;document.getElementById('list').innerHTML=Array.from({length:n?60:260},(_,i)=>card(i,10+n%4)).join('');n++};
draw();requestAnimationFrame(()=>setTimeout(()=>{window.__first=performance.now()},0));
document.querySelector('button').addEventListener('click',()=>{draw();window.__n=n});
document.addEventListener('touchend',(e)=>{const t=e.timeStamp,was=n;const loop=()=>{if(n>was)setTimeout(()=>{window.__tap=performance.now()-t},0);else requestAnimationFrame(loop)};requestAnimationFrame(loop)},{passive:true});
</script>`;
})();
const median = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];
const URL_ = 'http://yardstick.test/';

// A yardstick in `browser`, for pages throttled by `rate`: { launch(), tap(): how much slower than
// its own best each is now (1 at least), close() }.
export async function yardstick(browser, rate) {
  const open = async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await ctx.route(`${URL_}**`, (r) => r.fulfill({ contentType: 'text/html', body: PAGE }));
    const page = await ctx.newPage();
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate });
    await page.goto(URL_);
    await page.waitForFunction(() => window.__first > 0, null, { timeout: 60000 });
    return { ctx, page, cdp, ms: await page.evaluate(() => window.__first) };
  };
  const kept = await open();
  const tapOnce = async () => {
    await kept.page.evaluate(() => { window.__tap = null; });
    await kept.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 195, y: 790, id: 1 }] });
    await new Promise((r) => setTimeout(r, 40));
    await kept.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await kept.page.waitForFunction(() => window.__tap != null, null, { timeout: 30000, polling: 20 });
    return kept.page.evaluate(() => window.__tap);
  };
  const ms = {
    async launch() { const x = await open(); await x.ctx.close(); return x.ms; },
    async tap() { const out = []; for (let i = 0; i < 5; i++) out.push(await tapOnce()); return median(out); },
  };
  for (let i = 0; i < 3; i++) await ms.tap(); // (compiled first)
  return {
    ms,
    launch: async () => Math.max(1, (await ms.launch()) / REF.launch),
    tap: async () => Math.max(1, (await ms.tap()) / REF.tap),
    close: () => kept.ctx.close(),
  };
}

/* ---------------------------------------------------------------- scrolling */
// CPU time (ms) of this browser's GPU and renderer processes, from /proc (Linux; elsewhere nothing).
// Only this test's own (the processes under this node process): another Chromium running on the
// same machine (a test in another checkout) isn't counted.
export function cpu() {
  const out = {};
  let dirs = [];
  try { dirs = readdirSync('/proc').filter((d) => /^\d+$/.test(d)); } catch (e) { return out; }
  const info = new Map(); // pid → [parent pid, utime + stime in ms, process type]
  for (const d of dirs) {
    try {
      const f = readFileSync(`/proc/${d}/stat`, 'utf8').split(') ')[1].split(' ');
      const cmd = readFileSync(`/proc/${d}/cmdline`, 'utf8');
      const type = /chrom|headless_shell/i.test(cmd) ? (cmd.match(/--type=(gpu-process|renderer)/) || [])[1] : null;
      info.set(Number(d), [Number(f[1]), (Number(f[11]) + Number(f[12])) * 10, type]);
    } catch (e) { /* gone */ }
  }
  const mine = (pid) => { for (let p = pid, n = 0; p > 1 && n < 64; n++) { if (p === process.pid) return true; const i = info.get(p); if (!i) return false; p = i[0]; } return false; };
  for (const [pid, [, ms, type]] of info) if (type && mine(pid)) out[type] = (out[type] || 0) + ms;
  return out;
}
// The machine's own clocks, [idle, all] (/proc/stat), and how much of it was free between two looks (1
// where it can't tell).
export const spare = () => { try { const t = readFileSync('/proc/stat', 'utf8').split('\n')[0].split(/\s+/).slice(1, 9).map(Number); return [t[3] + t[4], t.reduce((a, x) => a + x, 0)]; } catch (e) { return null; } };
export const between = (a, b) => (a && b && b[1] > a[1] ? (b[0] - a[0]) / (b[1] - a[1]) : 1);
const pct = (xs, p) => { const s = xs.slice().sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.ceil(s.length * p) - 1)] : 0; };
// A page scrolled and traced: three wheel scrolls at a fling's speed, down, up and down (o.y: where the
// pointer is; o.far: how far), or o.fling(cdp). How many frames it drew while it scrolled, the share
// Chrome dropped (its own frame reporter), how long the GPU took over each (StartDrawToSwapStart; p95
// and mean, ms), and what one cost: the GPU process's CPU time over the frames it drew (ms), which
// waiting for a turn on a busy machine isn't part of. idle: how much of the machine was free meanwhile
// (between()): under a third, this test's own work aside, and it was waiting for turns.
export async function scrolled(browser, page, cdp, o = {}) {
  await browser.startTracing(page, { categories: ['cc', 'benchmark', 'disabled-by-default-devtools.timeline.frame'] });
  const c0 = cpu()['gpu-process'] || 0, s0 = spare();
  if (o.fling) await o.fling(cdp);
  else for (const dy of [-1, 1, -1]) {
    await cdp.send('Input.synthesizeScrollGesture', { x: 195, y: o.y || 520, xDistance: 0, yDistance: dy * (o.far || 2400), speed: 2400, gestureSourceType: 'mouse' });
    await new Promise((r) => setTimeout(r, 300));
  }
  const gpuMs = (cpu()['gpu-process'] || 0) - c0, s1 = spare();
  const evs = JSON.parse((await browser.stopTracing()).toString()).traceEvents || [];
  let presented = 0, dropped = 0;
  const open = new Map(), draws = [];
  for (const e of evs) {
    const fr = e.name === 'PipelineReporter' && e.ph === 'b' && e.args && e.args.frame_reporter;
    if (fr && fr.scroll_state && fr.scroll_state !== 'SCROLL_NONE') { if (fr.state === 'STATE_DROPPED') dropped++; else if (/^STATE_PRESENTED/.test(fr.state)) presented++; }
    if (e.name !== 'StartDrawToSwapStart') continue;
    const key = `${e.pid}:${(e.id2 && (e.id2.local || e.id2.global)) || e.id}`;
    if (e.ph === 'b') open.set(key, e.ts);
    else if (e.ph === 'e' && open.has(key)) { draws.push((e.ts - open.get(key)) / 1000); open.delete(key); }
  }
  return { presented, dropped, frames: presented + dropped, droppedPct: (100 * dropped) / Math.max(1, presented + dropped), drawP95: pct(draws, 0.95), drawMean: draws.reduce((a, x) => a + x, 0) / Math.max(1, draws.length), drawn: draws.length, cost: gpuMs / Math.max(1, draws.length), idle: between(s0, s1) };
}
// A deliberate slowdown (GH_SLOW), for what's measured with scrolled(): more glass over the page, or over
// the sheet on top of it.
export const glass = (page) => (SLOW > 1 ? page.evaluate((n) => {
  const on = [...document.querySelectorAll('dialog[open]')].pop() || document.body;
  for (let i = 0; i < n; i++) { const e = document.createElement('div'); e.style.cssText = `position:fixed;left:12px;right:12px;top:${150 + i * 90}px;height:64px;border-radius:32px;background:#fff1;backdrop-filter:blur(18px);pointer-events:none;z-index:9`; on.appendChild(e); }
}, Math.max(1, Math.round((SLOW - 1) / 0.15))) : undefined);
// Past this many times its best, a machine is too busy for a frame's own time to say anything about the
// page: what it costs still does.
export const QUIET = 1.4;
// How busy it was while `f` was measured (scrolled()), with the yardstick's runs around it.
export const busyness = (f, ...ys) => Math.max(...ys.map((y) => y.busy), f.idle < 1 / 3 ? 2 : 1);
const SCROLL_PAGE = `<!doctype html><meta name="viewport" content="width=390"><style>html,body{margin:0;height:100%}#s{height:100%;overflow:auto;font:16px/1.4 sans-serif;background:linear-gradient(#dfe7ff,#e4fff5)}.c{margin:12px;padding:16px;border-radius:20px;background:#fff;box-shadow:0 2px 10px #0002}.b{position:fixed;left:12px;right:12px;height:64px;border-radius:32px;background:#fff8;backdrop-filter:blur(18px) saturate(1.4);box-shadow:0 4px 18px #0003}</style>
<div id="s">${Array.from({ length: 60 }, (_, i) => `<div class="c"><b>Card ${i}</b><p>Two lines of words to lay out, as a card on a phone this wide has, and a few more of them.</p></div>`).join('')}</div><div class="b" style="top:12px"></div><div class="b" style="bottom:12px"></div>
<script>window.__gaps=[];let on=false,last=0;const s=document.getElementById('s');const f=(t)=>{if(!on)return;if(last)window.__gaps.push(t-last);last=t;requestAnimationFrame(f)};window.__rec=(v)=>{on=v;last=0;if(v){window.__gaps=[];requestAnimationFrame(f)}};addEventListener('touchmove',(e)=>{document.querySelector('.b').style.transform='translateY('+(e.touches[0].clientY/10)+'px)'},{passive:true})</script>`;
// A scroll yardstick in `browser` for pages throttled by `rate`, at `dpr`: { scroll(o): as scrolled(),
// with busy: how much slower than its best the machine is at it now, from how long a frame takes and
// how many it drops (it drops none when it's free: 4% is past QUIET); frames(): the p95 gap between frames
// while a finger drags a bar about (ms); close() }.
export async function scrollYard(browser, rate, dpr = 2) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: dpr, isMobile: true, hasTouch: true });
  await ctx.route(`${URL_}**`, (r) => r.fulfill({ contentType: 'text/html', body: SCROLL_PAGE }));
  const page = await ctx.newPage(), cdp = await ctx.newCDPSession(page);
  await page.goto(URL_);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate });
  const scroll = async (o = {}) => {
    await page.bringToFront();
    await page.evaluate(() => { document.getElementById('s').scrollTop = 0; });
    const f = await scrolled(browser, page, cdp, o);
    return Object.assign(f, { busy: Math.max(1, f.drawMean / REF.draw, 1 + f.droppedPct / 10) });
  };
  const frames = async () => {
    await page.bringToFront();
    await page.evaluate(() => window.__rec(true));
    for (let k = 0; k < 3; k++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 195, y: 200, id: 1 }] });
      for (let i = 1; i <= 30; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 195, y: 200 + i * 12, id: 1 }] }); await new Promise((r) => setTimeout(r, 12)); }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await new Promise((r) => setTimeout(r, 300));
    }
    await page.evaluate(() => window.__rec(false));
    return pct(await page.evaluate(() => window.__gaps), 0.95);
  };
  return { scroll, frames, close: () => ctx.close() };
}

// All of a suite's numbers together against what they were when last looked at: { ok, text }. got,
// was: { name: number }. The middle of their ratios evens out what one frame more or less does.
export function together(got, was) {
  const rs = Object.keys(was).filter((k) => got[k] > 0 && Number.isFinite(got[k])).map((k) => got[k] / was[k]);
  const mean = Math.exp(rs.reduce((a, r) => a + Math.log(r), 0) / Math.max(1, rs.length));
  return { ok: rs.length >= Object.keys(was).length * 0.8 && mean <= SLACK, mean, text: `${rs.length} numbers, ${Math.abs(Math.round((mean - 1) * 100))}% ${mean <= 1 ? 'under' : 'over'} what they were on average, and ${Math.round((SLACK - 1) * 100)}% over fails` };
}
