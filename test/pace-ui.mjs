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
//   GH_SLOW=1.3 node test/ui-perf.mjs   throttles the measured pages 30% more, not the yardstick's
export const SLOW = Math.max(1, Number(process.env.GH_SLOW) || 1);
export const SLACK = 1.2;
// The yardstick's own times at 4x CPU with nothing else running (ms).
const REF = { launch: 800, tap: 60 };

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

// All of a suite's numbers together against what they were when last looked at: { ok, text }. got,
// was: { name: number }. The middle of their ratios evens out what one frame more or less does.
export function together(got, was) {
  const rs = Object.keys(was).filter((k) => got[k] > 0 && Number.isFinite(got[k])).map((k) => got[k] / was[k]);
  const mean = Math.exp(rs.reduce((a, r) => a + Math.log(r), 0) / Math.max(1, rs.length));
  return { ok: rs.length >= Object.keys(was).length * 0.8 && mean <= SLACK, mean, text: `${rs.length} numbers, ${Math.abs(Math.round((mean - 1) * 100))}% ${mean <= 1 ? 'under' : 'over'} what they were on average, and ${Math.round((SLACK - 1) * 100)}% over fails` };
}
