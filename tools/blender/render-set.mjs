// What a render run on GitHub does (.github/workflows/render-figure.yml), from render-set.json:
//
//   node tools/blender/render-set.mjs read                       the run's settings, for the workflow
//   node tools/blender/render-set.mjs plan <entries dir> <gates.json> <plan.json>
//   node tools/blender/render-set.mjs report <plan.json|-> <dir of finished entries> [gates.json]
//
// render-set.json:
//   label     what this run is for
//   check     "all", or a list of moves, to run every check over (gates.py --clothes); [] for none
//   render    "all", or a list, to render; [] for none. A move that fails a check is skipped and listed
//   skip      moves to leave out of "all"
//   force     moves to render whatever the checks say
//   samples, size, shards
import { readFileSync, writeFileSync, appendFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { root } from './lib.mjs';

export const SLOTS = 24; // entries one machine can take: the workflow has this many rounds
const MACHINES = 20;

export function settings(o) {
  const list = (v, k) => { if (v === 'all' || (Array.isArray(v) && v.every((n) => /^[\w@.-]+$/.test(n)))) return v; throw new Error(`render-set.json: "${k}" must be "all" or a list of moves`); };
  const s = { label: String(o.label || 'run').replace(/[^\w.-]+/g, '-').slice(0, 40), check: list(o.check ?? [], 'check'), render: list(o.render ?? [], 'render'), skip: list(o.skip ?? [], 'skip'), force: list(o.force ?? [], 'force'), samples: o.samples ?? 8, size: o.size ?? '960x720', shards: o.shards ?? MACHINES };
  if (!Number.isInteger(s.samples) || s.samples < 1 || s.samples > 256) throw new Error('render-set.json: "samples" must be 1 to 256');
  if (!/^\d{2,4}x\d{2,4}$/.test(s.size)) throw new Error('render-set.json: "size" must look like 960x720');
  if (!Number.isInteger(s.shards) || s.shards < 1 || s.shards > MACHINES) throw new Error(`render-set.json: "shards" must be 1 to ${MACHINES}`);
  return s;
}

// About how long a move takes on a runner, in seconds: its clothes, its pictures (someone lying down
// fills twice as much of one), and getting started.
export function cost(d) {
  const j = d.unique[0].j, low = Math.max(j.shN[1], j.hip[1]) < 75;
  return 90 + d.unique.length * (4.5 + (low ? 11 : 6));
}

// Which moves go to which machine. moves: [{ name, cost }], dearest first to the one with least to do.
export function share(moves, shards) {
  const n = Math.max(1, Math.min(shards, moves.length, MACHINES));
  if (moves.length > n * SLOTS) throw new Error(`${moves.length} moves need ${Math.ceil(moves.length / SLOTS)} machines or more, not ${n}`);
  const out = Array.from({ length: n }, () => ({ cost: 0, names: [] }));
  for (const m of [...moves].sort((a, b) => b.cost - a.cost || (a.name < b.name ? -1 : 1))) {
    const to = out.filter((s) => s.names.length < SLOTS).sort((a, b) => a.cost - b.cost)[0];
    to.names.push(m.name);
    to.cost += m.cost;
  }
  return out;
}

export function plan(set, moves, gates) {
  const all = new Map(moves.map((m) => [m.name, m])), unknown = [...new Set([set.render, set.force, set.skip].filter(Array.isArray).flat())].filter((n) => !all.has(n));
  if (unknown.length) throw new Error(`render-set.json names moves that don't exist: ${unknown.join(', ')}`);
  const asked = (set.render === 'all' ? [...all.keys()] : [...new Set(set.render)]).filter((n) => set.skip !== 'all' && !set.skip.includes(n));
  const forced = (n) => set.force === 'all' || set.force.includes(n), skipped = {}, go = [];
  for (const n of asked) {
    const wrong = gates[n] || {};
    if (Object.keys(wrong).length && !forced(n)) skipped[n] = wrong;
    else go.push({ ...all.get(n), forced: forced(n) });
  }
  return { ...set, skipped, forced: go.filter((m) => m.forced).map((m) => m.name), shards: go.length ? share(go, set.shards) : [] };
}

const mb = (b) => (b / 1e6).toFixed(1);
export function report(p, done, gates) {
  const L = [];
  const why = (w) => Object.entries(w).map(([k, v]) => `${k}: ${v}`).join('; ');
  const table = (title, rows) => { if (rows.length) L.push(`### ${title}`, '', '| Move | Why |', '| --- | --- |', ...rows.map(([n, w]) => `| ${n} | ${why(w)} |`), ''); };
  if (gates) {
    const bad = Object.entries(gates).filter(([, w]) => Object.keys(w).length), n = Object.keys(gates).length;
    L.push(`## Checks: ${n - bad.length} of ${n} moves pass`, '', ...['kit', 'hold', 'own', 'floor', 'jump', 'camera', 'clothes'].map((k) => `- ${k}: ${bad.filter(([, w]) => w[k]).length} fail`), '');
    table('What fails', bad);
  }
  if (p) {
    const want = p.shards.flatMap((s) => s.names), ok = want.filter((n) => done[n] && done[n].meta), left = want.filter((n) => !done[n]);
    const metas = ok.map((n) => done[n].meta), sum = (f) => metas.reduce((a, m) => a + f(m), 0), pics = sum((m) => m.pictures);
    L.push(`## ${p.label}: ${ok.length} of ${want.length} moves rendered`, '');
    if (ok.length) L.push(`- ${pics} pictures, ${(sum((m) => m.pictures * m.seconds.picture) / pics).toFixed(1)} s each (${(sum((m) => m.pictures * m.seconds.processor) / pics).toFixed(1)} s of processor), clothes ${(sum((m) => m.seconds.clothes) / pics).toFixed(1)} s a picture`, `- ${(sum((m) => m.seconds.all) / 3600).toFixed(1)} machine hours`, `- master clips ${mb(sum((m) => m.bytes['master.mp4']))} MB, everything ${mb(sum((m) => Object.values(m.bytes).reduce((a, b) => a + b, 0)))} MB`, '');
    table('Not finished (run the failed jobs again: finished moves are kept)', left.map((n) => [n, { result: 'none' }]));
    table('Skipped by a check', [...Object.entries(p.skipped), ...want.filter((n) => done[n] && done[n].skipped).map((n) => [n, done[n].skipped.why])]);
    if (ok.length) L.push('<details><summary>Every move</summary>', '', '| Move | Pictures | s a picture | Master kB |', '| --- | --- | --- | --- |', ...metas.map((m) => `| ${m.name} | ${m.pictures} | ${m.seconds.picture} | ${Math.round(m.bytes['master.mp4'] / 1000)} |`), '', '</details>', '');
  }
  return L.join('\n');
}

export function finished(dir) {
  const out = {}, get = (f) => (existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null);
  const look = (d) => { const meta = get(join(d, 'meta.json')), skipped = get(join(d, 'skipped.json')); if (meta || skipped) out[(meta || skipped).name] = { meta, skipped }; };
  if (existsSync(dir)) { look(dir); for (const f of readdirSync(dir)) if (statSync(join(dir, f)).isDirectory()) look(join(dir, f)); }
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [mode, ...a] = process.argv.slice(2), json = (f) => JSON.parse(readFileSync(f, 'utf8'));
  const give = (o) => { const t = Object.entries(o).map(([k, v]) => `${k}=${typeof v === 'string' ? v : JSON.stringify(v)}\n`).join(''); process.stdout.write(t); if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, t); };
  const set = () => settings(json(join(root, 'tools/blender/render-set.json')));
  if (mode === 'read') {
    const s = set(), n = (v) => (v === 'all' ? 'all' : v.join(','));
    give({ label: s.label, check: n(s.check), render: n(s.render), samples: s.samples, size: s.size });
  } else if (mode === 'plan') {
    const moves = readdirSync(a[0]).filter((f) => f.endsWith('.json')).map((f) => ({ name: f.slice(0, -5), cost: cost(json(join(a[0], f))) }));
    const p = plan(set(), moves, json(a[1]));
    writeFileSync(a[2], JSON.stringify(p, null, 1));
    for (const [i, s] of p.shards.entries()) console.log(`machine ${i + 1}: ${s.names.length} moves, about ${Math.round(s.cost / 60)} minutes`);
    for (const [n, w] of Object.entries(p.skipped)) console.log(`skipped ${n}: ${Object.entries(w).map(([k, v]) => `${k}: ${v}`).join('; ')}`);
    give({ shards: p.shards.map((_, i) => i) });
  } else if (mode === 'report') {
    const p = a[0] === '-' || !existsSync(a[0]) ? null : json(a[0]), text = report(p, finished(a[1]), a[2] && existsSync(a[2]) ? json(a[2]) : null);
    console.log(text);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text + '\n');
    if (p && p.shards.some((s) => s.names.some((n) => !finished(a[1])[n]))) process.exitCode = 1;
  } else { console.error('render-set.mjs read|plan|report …'); process.exit(1); }
}
