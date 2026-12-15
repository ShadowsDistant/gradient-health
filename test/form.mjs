// Form: every move's baked 3D motion, measured. The figure is played here exactly as the app plays
// it (src/engine/motion.js and figure3d.js in this process, no browser) and checked three ways:
//
//   1. The bakes are current. CI has no Blender, so the baked data is committed
//      (src/engine/motion-data.js) with what each bake was made from (tools/blender/baked.json):
//      a move whose pose source, or a family whose Blender source, changed since fails here until
//      it's baked again (npm run bake).
//   2. The general rules every move keeps (tools/blender/form.mjs general): nothing through the
//      floor, nothing planted slides, joints inside their ranges, a symmetric move is symmetric, a
//      standing figure keeps its weight over its feet, held kit stays in the hands, limbs out of the
//      body and the props, the rep's tempo, no jumps. A family that still breaks one says so in its
//      source ("open": { rule: why }); a break that isn't listed fails, and so does a listed one
//      that no longer breaks.
//   3. Each family's own form rules (tools/blender/families/*.json "rules", from the coaching
//      source named beside them).
//
// Usage: node test/form.mjs [family,family…] [--all] (every failing family, not the first few)
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { check, section, done, root } from './lib.mjs';
import { engine, entries, families, inputsHash, withKit } from '../tools/blender/lib.mjs';
import { general, check as formCheck, frames, moveOf } from '../tools/blender/form.mjs';

const args = process.argv.slice(2);
const only = (args.find((a) => !a.startsWith('--')) || '').split(',').filter(Boolean);
const ALL = args.includes('--all');
const few = (l) => (ALL ? l : l.slice(0, 8)).join('\n      ') + (!ALL && l.length > 8 ? `\n      … ${l.length - 8} more (--all)` : '');

const GH = await engine();
const M = GH.moves, MO = GH.motion;
const fams = families();
const baked = JSON.parse(readFileSync(join(root, 'tools/blender/baked.json'), 'utf8'));
const list = entries(GH).filter((e) => !only.length || only.includes(e.name) || only.includes(e.form));

section('The bakes are current');
const stale = [], missing = [];
for (const e of list) {
  const b = baked[e.name];
  if (!b || !MO.entries()[e.hash]) { missing.push(e.name); continue; }
  if (b.hash !== e.hash) stale.push(`${e.name}: its poses, rep, kit or props changed since its bake`);
  else if (b.inputs !== inputsHash(GH, e, fams[e.form])) stale.push(`${e.name}: its family's Blender source (rig, cam), the joint ranges or the tools changed since its bake`);
}
check(`every move's motion has a bake (${list.length} entries behind ${Object.keys(M.MOVES).length} moves, ${new Set(list.map((e) => e.form)).size} families)`, !missing.length, few(missing) + '\n      (npm run bake)');
check('no bake is older than what it was made from', !stale.length, few(stale) + '\n      (npm run bake)');
if (!only.length) {
  const orphan = Object.keys(baked).filter((n) => !list.some((e) => e.name === n));
  check('baked.json lists nothing that no move plays any more', !orphan.length, few(orphan));
  const extra = Object.keys(MO.entries()).filter((h) => !list.some((e) => e.hash === h));
  check('motion-data.js holds no bake that no move plays', !extra.length, extra.length);
}
const unplayed = [];
for (const id of Object.keys(M.MOVES)) {
  const m = M.MOVES[id];
  if (only.length && !only.includes(m.form)) continue;
  if (!MO.trackFor(m)) unplayed.push(id);
  for (const k of new Set(Object.keys(m.equipBy || {}).concat(Object.keys(m.propsBy || {})))) if (!MO.trackFor(withKit(m, k))) unplayed.push(`${id}@${k}`);
}
check('every move, and every kit swap of one, plays its bake (none falls back to lifting)', !unplayed.length, few(unplayed));
// A move the library doesn't have (added later, or with kit no bake knows) is lifted as before.
const stranger = Object.assign({}, M.MOVES[Object.keys(M.MOVES)[0]], { poses: { a: { t: 3 }, b: { t: 9 } }, rep: [{ to: 'b', ms: 500, hold: 0 }, { to: 'a', ms: 500, hold: 0 }], id: 'not_baked', $flat: undefined, $tl: undefined });
check('a move without a bake has none, and its figure is lifted from the 2D picture', MO.trackFor(stranger) === null && GH.figure3d._joints(stranger, 100, null).baked === false);

section('The general rules');
const RULES = {
  floor: 'nothing below the floor (a sole 0.3 cm at most; knees, elbows, hands, hips and the head rest on it)',
  slide: 'what is planted stays on its spot (within 0.3 cm)',
  flatSlide: 'a foot that stays flat on the floor through a step does not travel (1 cm)',
  elbow: 'elbows bend one way, between straight and 150°',
  knee: 'knees bend one way, between straight and 150°',
  wrist: 'wrists bend no more than 90° (+5)',
  hip: 'thighs stay inside the hip and low back\'s range against the trunk',
  ankle: 'ankles stay between 35° toward the shin and 65° pointed',
  shoulder: 'upper arms go no further behind the body than the shoulder allows',
  neck: 'the head stays within 60° of the chest',
  twist: 'the trunk twists no more than 50°',
  mirror: 'a move drawn the same on both sides comes out mirrored (0.3 cm)',
  lengths: 'segment lengths never change',
  body: 'limbs stay out of the trunk and the head',
  solid: 'the body stays out of seats, boxes, benches and tables',
  held: 'held kit stays in the hands',
  balance: 'standing on its feet alone, the figure keeps its weight over them (3 cm)',
  holds: 'a hold is still',
  jumps: 'no joint jumps between frames',
};
const played = new Map();
const playOf = (e) => { if (!played.has(e.name)) played.set(e.name, frames(GH, moveOf(GH, { moves: baked[e.name] ? baked[e.name].moves : e.ids }))); return played.get(e.name); };
const broke = {}, ledgerStale = [], unlisted = [];
let framesN = 0;
for (const e of list) {
  if (!baked[e.name]) continue;
  const P = playOf(e);
  framesN += P.frames.length;
  const R = general(GH, baked[e.name], P);
  const open = (fams[e.form] && fams[e.form].open) || {};
  for (const [k, r] of Object.entries(R)) {
    if (!r.ok) {
      (broke[k] = broke[k] || []).push(`${e.name}: ${r.at} (${r.worst.toFixed(1)})`);
      if (!(k in open)) unlisted.push(`${e.name} breaks "${k}": ${r.at} (${r.worst.toFixed(1)})`);
    }
  }
  // A family's ledger is stale when none of its entries breaks a rule it lists.
  e.$broken = new Set(Object.keys(R).filter((k) => !R[k].ok));
}
for (const [form, f] of Object.entries(fams)) {
  if (only.length && !only.includes(form)) continue;
  const es = list.filter((e) => e.form === form);
  if (!es.length) continue;
  for (const k of Object.keys(f.open || {})) if (!RULES[k]) ledgerStale.push(`${form}: "open" names an unknown rule "${k}"`); else if (!es.some((e) => e.$broken && e.$broken.has(k))) ledgerStale.push(`${form}: "open" still lists "${k}", which it now keeps`);
}
check(`every bake keeps the general rules, or its family's source says which it doesn't yet (${list.length} entries, ${framesN} frames)`, !unlisted.length, few(unlisted));
check('no family lists a broken rule that it now keeps', !ledgerStale.length, few(ledgerStale));
for (const [k, text] of Object.entries(RULES)) {
  const n = (broke[k] || []).length;
  console.log(`    ${n ? '·' : '✓'} ${text}${n ? `: ${n} open (${[...new Set(broke[k].map((x) => x.split(/[:@]/)[0]))].slice(0, ALL ? 99 : 6).join(', ')}${!ALL && n > 6 ? ', …' : ''})` : ''}`);
}

section('Each family\'s form');
const formBad = [], noSource = [];
let rulesN = 0, reviewed = 0;
const famNames = [...new Set(list.map((e) => e.form))];
for (const form of famNames) {
  const f = fams[form];
  if (!f || !(f.rules || []).length) continue;
  if (!f.source) noSource.push(form);
  if (f.reviewed) reviewed++;
  for (const e of list.filter((x) => x.form === form && baked[x.name])) {
    for (const r of formCheck(GH, baked[e.name], f, playOf(e))) {
      rulesN++;
      if (!r.ok) formBad.push(`${e.name}: ${r.rule.say || r.rule.m} — ${r.rule.m} ${r.rule.when || 'all'} is ${r.got}${r.at != null ? ` at ${r.at}` : ''}, wants ${r.rule.lo != null ? '≥ ' + r.rule.lo : ''}${r.rule.lo != null && r.rule.hi != null ? ' and ' : ''}${r.rule.hi != null ? '≤ ' + r.rule.hi : ''}`);
    }
  }
}
const withRules = famNames.filter((f) => fams[f] && (fams[f].rules || []).length);
check(`every form rule holds on the baked motion (${rulesN} checks, ${withRules.length} families with a form spec)`, !formBad.length, few(formBad));
check('every form spec names the coaching source it was taken from', !noSource.length, noSource);
const bogus = Object.keys(fams).filter((f) => !M.FORMS[f]);
check('every family source is for a family the library has', !bogus.length, bogus);
console.log(`    ${reviewed} of ${famNames.length} families have a reviewed form spec; ${withRules.length - reviewed} more have rules not yet reviewed against their pictures; ${famNames.length - withRules.length} have none yet.`);
done();
