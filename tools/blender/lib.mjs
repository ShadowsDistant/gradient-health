// Shared by the bake's Node steps and test/form.mjs: the app's own move library, pose engine and 3D
// figure loaded into this process (no browser, no WebGL), and the list of what gets baked.
import { createRequire } from 'node:module';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync, readdirSync, existsSync } from 'node:fs';

export const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(import.meta.url);

// GH with the moves (and 1.16's moves-kinds.js), the pose engine, the 3D figure (GH.figure3d) and the motion module (GH.motion).
// data: the text of motion-data.js to play instead of the one on disk (pack.mjs checks its own output).
let loaded = null;
export async function engine(opts = {}) {
  if (loaded && !opts.data) return loaded;
  for (const f of ['src/data/moves.js', 'src/data/moves-access.js', 'src/data/moves-kinds.js', 'src/engine/pose.js']) require(join(root, f));
  const { build } = require('esbuild');
  const plugins = opts.data ? [{ name: 'motion-data', setup(b) { b.onLoad({ filter: /motion-data\.js$/ }, () => ({ contents: opts.data, loader: 'js' })); } }] : [];
  const r = await build({
    stdin: { contents: "import './src/engine/figure3d.js'; import * as motion from './src/engine/motion.js'; globalThis.GH.motion = motion;", resolveDir: root, sourcefile: 'engine-node.js' },
    bundle: true, write: false, format: 'iife', platform: 'node', logLevel: 'silent', plugins,
  });
  new Function(r.outputFiles[0].text)();
  const GH = globalThis.GH;
  if (!opts.data) loaded = GH;
  return GH;
}

// A move as a person with other kit does it (moves.js forPerson, for one loading kit).
export function withKit(m, load) {
  const equip = m.equipBy && m.equipBy[load], props = m.propsBy && m.propsBy[load];
  if (!equip && !props) return m;
  return Object.assign({}, m, equip ? { equip } : {}, props ? { props } : {}, { $flat: undefined, $tl: undefined });
}

// Everything that gets a bake: one entry per distinct motion source (motion.js sourceOf) among the
// moves and their kit swaps. { name, hash, form, kit, move (the one it's baked from), ids (every
// move it plays), reps (their reps, for the paths it needs) }. Names: the form's, '@kit' for a
// swap, ':move' for a later move of the form that changes its poses or kit.
export function entries(GH) {
  const M = GH.moves, hashOf = GH.motion.hashOf;
  const out = new Map();
  const add = (m, kit) => {
    const h = hashOf(m);
    let e = out.get(h);
    if (!e) { e = { name: '', hash: h, form: m.form, kit: kit || null, move: m, ids: [], reps: [] }; out.set(h, e); }
    e.ids.push(m.id + (kit ? '@' + kit : ''));
    e.reps.push(m.rep);
  };
  for (const id of Object.keys(M.MOVES)) {
    const m = M.MOVES[id];
    add(m, null);
    const kits = new Set(Object.keys(m.equipBy || {}).concat(Object.keys(m.propsBy || {})));
    for (const k of kits) add(withKit(m, k), k);
  }
  // The form's plain name goes to the entry most of its moves play.
  const list = [...out.values()];
  const names = new Set();
  const byForm = {};
  for (const e of list) (byForm[e.form] = byForm[e.form] || []).push(e);
  for (const es of Object.values(byForm)) {
    const main = es.filter((e) => !e.kit).sort((a, b) => b.ids.length - a.ids.length)[0];
    for (const e of es) {
      let name = e === main ? e.form : e.form + (e.kit ? '@' + e.kit : ':' + e.move.id);
      if (names.has(name)) name = e.form + ':' + e.move.id + (e.kit ? '@' + e.kit : '');
      names.add(name);
      e.name = name;
    }
  }
  return list;
}

// The families' sources (tools/blender/families/*.json): { family: { source, rules, rig, cam, reviewed } }.
export function families() {
  const dir = join(root, 'tools/blender/families');
  const out = {};
  if (!existsSync(dir)) return out;
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.json')).sort()) {
    const j = JSON.parse(readFileSync(join(dir, f), 'utf8'));
    for (const [k, v] of Object.entries(j)) {
      if (k[0] === '$') continue;
      if (out[k]) throw new Error(`families: ${k} is in two files (${f})`);
      out[k] = Object.assign({ $file: f }, v);
    }
  }
  return out;
}

// What a bake was made from, hashed: the move's motion source (the hash it's found by), what its
// family's source asks of the bake (its "rig" edits and its camera; not its words, rules or notes),
// the joint ranges, and the bake's own code (TOOL_FILES, every character of them: a change to how
// the bake solves is a change to what it produces until it's baked again). test/form.mjs fails when
// any of these changed since the bake.
export const TOOL_FILES = ['bake.py', 'correct.py', 'edits.py', 'rig.py', 'solve.py', 'state.py', 'export.mjs', 'pack.mjs'];
let toolsHash = null;
export function toolsVersion(GH) {
  if (!toolsHash) toolsHash = GH.motion.hash(TOOL_FILES.map((f) => readFileSync(join(root, 'tools/blender', f), 'utf8').replace(/\r\n/g, '\n')).join('\0'));
  return toolsHash;
}
export function inputsHash(GH, entry, fam) {
  const limits = readFileSync(join(root, 'tools/blender/limits.json'), 'utf8');
  return GH.motion.hash([entry.hash, (fam && fam.rig) || null, (fam && fam.cam) || null, JSON.parse(limits), toolsVersion(GH)]);
}
