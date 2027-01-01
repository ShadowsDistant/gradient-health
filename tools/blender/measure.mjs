// What a family's figure measures, for writing its form rules: every measure of
// tools/blender/form.mjs at each pose of the rep and over all of it, the general rules it breaks, and
// how its own rules fare.
//
// Usage: node tools/blender/measure.mjs <entry or family> [measure,measure…] [--lift] [--all]
//   --lift   measure the figure as lifted from the 2D picture (what the app showed before the bake)
//   --all    every measure, not only the ones that change or matter
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { root, engine, families } from './lib.mjs';
import { MEASURES, measure, frames, moveOf, general, check } from './form.mjs';

const args = process.argv.slice(2);
const names = args.filter((a) => !a.startsWith('--'));
if (!names.length) { console.error('usage: node tools/blender/measure.mjs <entry or family> [measure,…] [--lift] [--all]'); process.exit(1); }
const want = (names[1] || '').split(',').filter(Boolean);
const GH = await engine();
if (args.includes('--lift')) GH.figure3d._bakes(false);
const baked = JSON.parse(readFileSync(join(root, 'tools/blender/baked.json'), 'utf8'));
const fams = families();
const sided = new Set(['elbowFlex', 'upperArmTilt', 'upperArmLift', 'upperArmFwd', 'upperArmOut', 'elbowOff', 'elbowFlare', 'forearmTilt', 'wristBend', 'wristHeight', 'wristOverElbow', 'wristOverShoulder', 'gripAlong', 'gripHeight', 'gripDown', 'gripFwd', 'kneeFlex', 'hipFlex', 'thighDrop', 'shinTilt', 'ankleBend', 'heelLift', 'toeLift', 'footHeight', 'kneeOffToes', 'kneePastToes', 'kneeOverAnkle', 'kneeHeight', 'hipLine', 'bodyLine', 'shoulderOverWrist', 'hipOverKnee', 'shoulderHeight', 'elbowToThigh']);
for (const [name, e] of Object.entries(baked)) {
  if (name !== names[0] && e.form !== names[0]) continue;
  const move = moveOf(GH, e);
  const P = frames(GH, move);
  const poses = [...new Set(P.frames.filter((f) => f.pose).map((f) => f.pose))];
  console.log(`\n${name} · ${move.name} · ${move.view || 'side'} view · poses ${poses.join(', ')} · ${P.tl.total} ms${args.includes('--lift') ? ' · LIFTED (no bake)' : ''}`);
  const rows = [];
  for (const m of Object.keys(MEASURES)) {
    for (const key of sided.has(m) ? [m + '.N', m + '.F'] : [m]) {
      if (want.length && !want.includes(key) && !want.includes(m)) continue;
      const all = P.frames.map((f) => measure(f.j, key));
      const lo = Math.min(...all), hi = Math.max(...all);
      const at = poses.map((p) => measure(P.frames.find((f) => f.pose === p).j, key));
      if (!want.length && !args.includes('--all') && hi - lo < 1.5 && Math.abs(hi) < 4) continue;
      rows.push(`  ${key.padEnd(22)} ${poses.map((p, i) => `${p} ${at[i].toFixed(1).padStart(6)}`).join('  ')}   all ${lo.toFixed(1)} … ${hi.toFixed(1)}  range ${(hi - lo).toFixed(1)}`);
    }
  }
  console.log(rows.join('\n'));
  const R = general(GH, e, P);
  const bad = Object.entries(R).filter(([, r]) => !r.ok).map(([k, r]) => `${k}: ${r.at} (${r.worst.toFixed(1)})`);
  console.log(bad.length ? '  general rules broken: ' + bad.join('; ') : '  general rules: all kept');
  const f = fams[e.form];
  if (f && (f.rules || []).length) for (const r of check(GH, e, f, P)) console.log(`  ${r.ok ? '✓' : '✗'} ${r.rule.say || r.rule.m}: ${r.rule.m} ${r.rule.when || 'all'} = ${r.got}${r.at != null ? ' @' + r.at : ''} (${r.rule.lo != null ? '≥' + r.rule.lo : ''}${r.rule.hi != null ? ' ≤' + r.rule.hi : ''})`);
}
