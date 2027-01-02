// How long something takes, measured against the machine it runs on: a timing check that a busy
// machine doesn't fail and slower code does.
//
// What's timed runs in turns with a fixed piece of work of the same sort (small objects, maps,
// sorting, strings: the yardstick below), and what's asserted is how many yardsticks it takes. Both
// are counted in the time this thread worked, not the time that passed (a busy machine makes a run
// wait its turn, which says nothing about the code), and a slower processor, or one sharing its core,
// slows both by about as much, and code that does 30% more work takes 30% more yardsticks. The number
// still moves: by a tenth or so from run to run, more for some work than other (a year's badges took 9.4
// to 12.3 of them), and between kinds of processor, since code and yardstick lean on their caches
// differently (those badges, 11.5 on GitHub's). So a budget is the middle of what several runs took, here
// and on GitHub, not the best of them, and SLACK over it fails. A shared machine can have a bad minute
// as well (the same badges, 14.2 once, in a build that changed nothing they run), so what comes out over
// its budget is timed four times more and the middle one counts: a bad minute passes, slower code is over
// in most of them. (Not the quickest: of five, that's a tenth under, and 30% slower code could get by.)
//
//   GH_SLOW=1.3 node test/<suite>.mjs   makes everything timed here 30% slower, to see its checks fail
//   node test/pace.mjs                  shows both: a loaded machine passes, 30% slower code fails
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';

export const SLOW = Math.max(1, Number(process.env.GH_SLOW) || 1);
export const SLACK = 1.2; // more than the noise around the middle run, less than a 30% slowdown

// (The kernel brings a thread's count up to date every few milliseconds, so what's timed is long. Node
// before 22.19 has the process's count only.)
const now = () => { const c = process.threadCpuUsage ? process.threadCpuUsage() : process.cpuUsage(); return (c.user + c.system) / 1000; };
const LONG = 60; // ms of work in each turn
let keep = 0;
// About half a millisecond of work.
function work() {
  const by = new Map();
  let h = 0;
  for (let i = 0; i < 5200; i++) {
    const o = { id: (i * 7919) % 1013, n: i, parts: [i, i + 1, i % 7] };
    by.set(o.id, (by.get(o.id) || 0) + o.parts[2]);
    h = (h * 31 + o.parts[1]) | 0;
  }
  const list = [...by].filter((x) => x[1] % 3).map(([id, n]) => ({ id, n, w: n / (id + 1) })).sort((a, b) => b.w - a.w || a.id - b.id);
  const text = JSON.stringify(list.slice(0, 260));
  return h + text.length + JSON.parse(text).length;
}
const YARD = 120; // of those in a turn
function yard() { const t = now(); for (let i = 0; i < YARD; i++) keep += work(); return (now() - t) / YARD; }
const median = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];

// make(): sets one thing up (not timed) and returns the function to time, which does `each` things
// (1 unless said). Returns { ms: what one of them takes here, units: the same in yardsticks }.
// base: its budget in yardsticks, as against() gets it: over that, the middle of five goes.
export function measure(make, o) {
  const m = once(make, o);
  if (!(o && o.base) || against(m, o.base).ok) return m;
  return [m, ...Array.from({ length: 4 }, () => once(make, o))].sort((a, b) => a.units - b.units)[2];
}
function once(make, o) {
  const each = (o && o.each) || 1, turns = (o && o.turns) || 9;
  const turn = (n) => {
    const fns = Array.from({ length: n }, () => make());
    const t = now();
    for (const f of fns) f();
    if (SLOW > 1) { const until = t + (now() - t) * SLOW; while (now() < until) { /* slower, on purpose */ } }
    return now() - t;
  };
  // (Compiled, and how many make a turn long enough.)
  let n = 1;
  yard();
  for (;;) { const ms = turn(n); if (ms >= LONG || n >= 4096) break; n = Math.min(4096, Math.ceil(n * Math.min(8, Math.max(1.5, (LONG * 1.2) / Math.max(1, ms))))); }
  const got = [];
  let before = yard();
  for (let i = 0; i < turns; i++) { const ms = turn(n) / (n * each), after = yard(); got.push({ ms, units: ms / ((before + after) / 2) }); before = after; }
  // (Noise only ever slows a turn, so a quick one says more than the middle one.)
  const quarter = (a) => a.sort((x, y) => x - y)[Math.floor(a.length / 4)];
  return { ms: quarter(got.map((x) => x.ms)), units: quarter(got.map((x) => x.units)) };
}
// Of many things (a list of make()s), the one that 95 in 100 are quicker than, timed as above: for a
// budget a person feels, like "a session is built in 3 ms".
export function p95(makes, o) {
  const quick = makes.map((make, i) => { let ms = Infinity; for (let k = 0; k < 3; k++) { const f = make(), t = performance.now(); f(); ms = Math.min(ms, performance.now() - t); } return [ms, i]; }).sort((a, b) => a[0] - b[0]);
  return measure(makes[quick[Math.min(quick.length - 1, Math.floor(0.95 * quick.length))][1]], o);
}
// How much slower this machine is just now than the one the budgets in milliseconds were set on (1 at
// least): they're what a person waits, and a slow or busy test machine isn't their phone.
const YARD_MS = 0.55;
export function slowdown() { return Math.max(1, median([yard(), yard(), yard()]) / YARD_MS); }

// The check's answer and its words. base: how many yardsticks it took when last looked at.
export function against(m, base) {
  const r = m.units / base;
  return { ok: r <= SLACK, text: `${m.ms.toFixed(2)} ms here, ${m.units.toFixed(2)} yardsticks: ${Math.abs(Math.round((r - 1) * 100))}% ${r <= 1 ? 'under' : 'over'} the ${base} it was set at, and ${Math.round((SLACK - 1) * 100)}% over fails` };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { Worker } = await import('node:worker_threads');
  const job = () => () => { const a = []; for (let i = 0; i < 240000; i++) a.push({ k: `${i % 97}`, v: i }); const g = {}; for (const x of a) g[x.k] = (g[x.k] || 0) + x.v; keep += Object.keys(g).sort().length; };
  const slower = () => { const f = job(); return () => { f(); keep += 1; for (let i = 0; i < extra; i++) keep += work(); }; };
  measure(job);
  const quiet = measure(job), base = Number(quiet.units.toFixed(1)), extra = Math.round(base * 0.3);
  const calm = measure(slower, { base });
  const busy = Array.from({ length: cpus().length * 3 }, () => new Worker('for(;;){}', { eval: true }));
  await new Promise((r) => setTimeout(r, 400));
  const loaded = measure(job, { base }), slow = measure(slower, { base });
  await Promise.all(busy.map((w) => w.terminate()));
  let bad = 0;
  const say = (name, r, want) => { const ok = r.ok === want; if (!ok) bad++; console.log(`  ${ok ? '✓' : '✗'} ${name}: ${r.text}`); };
  console.log(`\nThe same work, with and without ${busy.length} busy threads beside it`);
  say('a loaded machine passes', against(loaded, base), true);
  say('30% slower code fails', against(calm, base), false);
  say('and fails on the loaded machine too', against(slow, base), false);
  if (bad) process.exit(1);
}
