// The rendered figure's sources and sums (tools/blender/): what gets rendered for every move, how the
// back bends in the families that say so, and how a clip takes a skin tone, a shirt color and a theme.
// No Blender and no clips here: node test/figureclip.mjs
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { check, section, done } from './lib.mjs';
import { root, engine, entries, families } from '../tools/blender/lib.mjs';
import { framesOf, fileName, spines } from '../tools/blender/frames.mjs';
import { settings, cost, share, plan, report, SLOTS } from '../tools/blender/render-set.mjs';
import { shade, lookOf, compose, cutout, hex, SKINS, BASE } from '../tools/blender/compose.mjs';

// Checks over many things at once: one line each, listing what failed.
let bad = [];
const ok = (c, m) => { if (!c) bad.push(m); };
const sum = (name) => { check(name, !bad.length, bad.slice(0, 8).join('\n      ')); bad = []; };
const GH = await engine(), all = entries(GH), fams = families(), sp = spines();
const forms = new Map(all.map((e) => [e.form, e]));

section('What gets rendered');
let loop = 0, unique = 0;
for (const e of all) {
  const d = framesOf(GH, e, fams, sp), tl = GH.pose.timeline(e.move);
  loop += d.loop.length; unique += d.unique.length;
  ok(d.loop.every((p) => d.unique[p.f]), `${e.name}: a picture of the loop is missing`);
  ok(new Set(d.loop.map((p) => p.f)).size === d.unique.length, `${e.name}: a picture is made that the loop never shows`);
  ok(Math.abs(d.loop.length * (1000 / 30) - tl.total) <= tl.steps.length * 34, `${e.name}: the loop runs ${Math.round(d.loop.length * 33.3)} ms, the rep ${tl.total} ms`);
  ok(d.loop.every((p) => p.g > 0 && p.g <= 1), `${e.name}: the glow is out of range`);
  // It closes: the last picture is no further from the first than a fast step between two pictures.
  const a = d.unique[d.loop.at(-1).f].j, b = d.unique[d.loop[0].f].j, far = Math.max(...['hip', 'wrN', 'wrF', 'anN', 'anF', 'head'].map((k) => Math.hypot(...a[k].map((v, i) => v - b[k][i]))));
  let step = 0;
  for (let i = 1; i < d.loop.length; i++) { const p = d.unique[d.loop[i - 1].f].j, q = d.unique[d.loop[i].f].j; step = Math.max(step, ...['hip', 'wrN', 'wrF', 'anN', 'anF', 'head'].map((k) => Math.hypot(...p[k].map((v, x) => v - q[k][x])))); }
  ok(far <= step * 1.5 + 0.5, `${e.name}: the loop jumps ${far.toFixed(1)} cm where it starts over`);
}
sum(`every motion's loop is whole, keeps its tempo and closes (${all.length})`);
check('the way back shares the way there\'s pictures', unique < loop * 0.6, `${unique} distinct of ${loop}`);

section('How the back bends');
const LIMIT = { pelvis: 40, ribs: 40, side: 35, nod: 30, chin: 6, arms: 90, elbows: 60, lift: 10, drop: 8 };
for (const [form, s] of Object.entries(sp)) {
  const e = forms.get(form) || all.find((x) => x.name === form);
  ok(e, `spine/${form}: no such family or entry`);
  if (!e) continue;
  ok((s.source || '').length > 20, `spine/${form}: no source`);
  for (const [pose, v] of Object.entries(s.poses || {})) {
    ok(GH.pose.poseByName(e.move, pose), `spine/${form}: no pose "${pose}"`);
    for (const [k, x] of Object.entries(v)) ok(k in LIMIT && Math.abs(x) <= LIMIT[k], `spine/${form}.${pose}: ${k} ${x}`);
  }
  ok(!s.free || s.free === 'shoulders', `spine/${form}: free "${s.free}"`);
}
sum('every spine source names a real family and its poses, says where it\'s from, and stays in human ranges');

section('His hands on himself');
const ON = { thigh: 1, shin: 1, leg: 1, foot: 1, arm: 1, hand: 1, head: 0, 'back of head': 0, trunk: 0, belly: 0 }; // own.py's, and whether a side goes with it
for (const [n, on] of Object.entries(JSON.parse(readFileSync(join(root, 'tools/blender/own.json'), 'utf8')))) {
  ok(forms.get(n) || all.some((x) => x.name === n), `own.json: ${n} is no family or entry`);
  ok(Object.keys(on).length, `own.json: ${n} names no hand`);
  for (const [s, [part, side, why]] of Object.entries(on)) ok(/^[NF]$/.test(s) && part in ON && (ON[part] ? /^[NF]$/ : /^$/).test(side) && (why === undefined || why.length > 20), `own.json: ${n}.${s} ${part} ${side}`);
}
sum('every hand own.json puts on him is a real move\'s, on a part of him own.py knows, and an exception says why');
const views = JSON.parse(readFileSync(join(root, 'tools/blender/views.json'), 'utf8'));
for (const k of Object.keys(views)) ok(k[0] === '$' || ((forms.has(k) || all.some((e) => fileName(e.name) === k)) && views[k].slice(0, 2).every(Number.isFinite) && views[k].length <= 3 && typeof (views[k][2] ?? '') === 'string'), `views.json: "${k}" isn't a family or a move with [azimuth, elevation, why]`);

sum('every camera is for a real family or move');

section('What he does it with');
// equipment.py's tables by name, and a method in kit_gear.py for what those need worked out.
const py = (f) => readFileSync(join(root, 'tools/blender', f), 'utf8');
const keys = (src, name) => [...(new RegExp(`^${name} = (.*)$`, 'm').exec(src)?.[1] || '').matchAll(/'(\w+)'/g)].map((m) => m[1]);
const made = new Set([...keys(py('equipment.py'), 'MAKERS'), ...keys(py('equipment.py'), 'PROPS'), ...keys(py('equipment.py'), 'MOVING'), ...keys(py('render.py'), 'STANDING')]);
const worked = new Set(keys(py('equipment.py'), 'MOVING')), gear = new Set([...py('kit_gear.py').matchAll(/^ {4}def (\w+)\(/gm)].map((m) => m[1]));
for (const e of all) {
  const d = framesOf(GH, e, fams, sp);
  for (const [list, how] of [[d.equip, 'hold'], [d.props, 'prop']]) for (const k of list) {
    ok(made.has(k.type), `${e.name}: no ${k.type} is modelled`);
    if (worked.has(k.type)) ok(gear.has(`${how}_${k.type}`), `${e.name}: kit_gear.py has no ${how}_${k.type}`);
    if (k.type === 'machine') ok(gear.has(`machine_${k.kind}`), `${e.name}: kit_gear.py has no machine_${k.kind}`);
  }
}
sum(`all the kit of all ${all.length} motions is modelled (kit_check.py measures how he holds it)`);

section('What the checks let through');
// What a check lets through is said in a sentence, and no check is looser than the eye is.
const num = (f, name) => Number(new RegExp(`^${name} = ([\\d.]+)`, 'm').exec(py(f))?.[1] ?? NaN);
const says = (w) => w.length > 25 && /^[a-z]/.test(w) && !/[\u2013\u2014]/.test(w);
for (const [k, v] of Object.entries(views)) if (k[0] !== '$' && v.length > 2) ok(says(v[2]), `views.json: "${k}" hides its muscle and doesn't say why: "${v[2]}"`);
const looked = [...py('continuity.py').matchAll(/^ {4}'([^']+)': \((\d+), (['"])(.*)\3\),$/gm)];
for (const [, k, mm, , why] of looked) ok(all.some((e) => e.name === k) && Number(mm) <= (/\bhits\b/.test(why) ? 80 : 30) && says(why), `continuity.py: LOOKED "${k}" isn't a move, or may jump ${mm} mm, or doesn't say why`);
ok(looked.length === (py('continuity.py').match(/^ {4}'[^']+': \(/gm) || []).length, 'continuity.py: LOOKED isn\'t {move: (mm, why)}');
ok(num('continuity.py', 'LIMIT') <= 1.5 && num('continuity.py', 'SEEN') <= 12 && num('continuity.py', 'SEEN_SMALL') <= 16, 'continuity.py lets a jump through that shows');
ok(num('visible.py', 'UNDER') >= 0.35 && num('visible.py', 'CLEAR') >= 0.03, 'visible.py lets a camera hide the muscle or cut him off');
ok(num('resting.py', 'DEEP') <= 1.5 && num('resting.py', 'OVER') <= 1.5 && /resting\.sunk\(g\) or resting\.over\(g\)/.test(py('gates.py')), 'resting.py lets him sink into the floor or hang over it');
ok(num('clothes.py', 'SKIN') <= 24 && num('clothes.py', 'GRAY') <= 60 && num('clothes.py', 'CORNER') >= 145 && num('clothes.py', 'HOLE') <= 12, 'clothes.py lets skin or shorts through the top, or a fold stick out');
ok(num('render.py', 'TOP') <= 1 - 2 * 0.03 && num('render.py', 'EDGE') <= 1 - 2 * 0.01, 'render.py frames him nearer the edge than visible.py lets him be');
sum('a camera or a jump that is let through says why, and the limits stay where the eye is');
// Every check sees the man that's rendered: what poses him eases him first, and every check is in the report.
for (const f of readdirSync(join(root, 'tools/blender')).filter((n) => n.endsWith('.py'))) if (/\bB\.solve\(\w[^\n]*\['j'\]/.test(py(f))) ok(/\bease_joints\(/.test(py(f)), `${f} poses him without render.ease_joints`);
const checks = [...py('gates.py').split('Writes {')[0].matchAll(/^ {2}([a-z]+) {2,}/gm)].map((m) => m[1]);
const listed = report(null, {}, { a: {} }).match(/^- \w+(?=: \d)/gm).map((l) => l.slice(2));
ok(checks.includes('floor') && checks.includes('jump') && checks.join() === listed.join(), `gates.py checks ${checks}, the report lists ${listed}`);
for (const g of checks) ok(py('gates.py').split(`'${g}'`).length > 2, `gates.py says it checks ${g}, and doesn't or doesn't count it`);
sum('every check poses him as the renders do, and the report has a line for each');

section('One clip, every look');
const near = (a, b, e) => a.every((v, i) => Math.abs(v - b[i]) < e);
const px = (L, c, a, sk, sh, gl, s, lv) => { const o = [0, 0, 0]; shade(L, ...c, a, sk, sh, gl, s, lv, o); return o; };
const plain = lookOf({});
ok(near(plain.skin, [1, 1, 1], 0.02), 'sand is the tone the render is made in');
const grey = [0.2, 0.2, 0.2];
const shorts = px(plain, grey, 1, 0, 0, 0, 0, 1);
for (const skin of Object.keys(SKINS)) for (const shirt of ['#3b5bdb', '#c92a2a', '#343a40']) ok(near(px(lookOf({ skin, shirt }), grey, 1, 0, 0, 0, 0, 1), shorts, 1e-6), `${skin} ${shirt}: the shorts changed color`);
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const tones = Object.keys(SKINS).map((skin) => lum(px(lookOf({ skin }), BASE.skin.map((v) => v * 0.8), 1, 1, 0, 0, 0, 1)));
ok(tones.every((v, i) => !i || v < tones[i - 1]), 'the five skin tones go from light to dark');
for (const shirt of ['#3b5bdb', '#0c8599', '#2b8a3e', '#c92a2a']) {
  const c = px(lookOf({ shirt }), [0.45, 0.45, 0.45], 1, 0, 1, 0, 0, 1), want = hex(shirt);
  ok(c.indexOf(Math.max(...c)) === want.indexOf(Math.max(...want)), `${shirt}: the top isn't that color`);
}
ok(near(px(lookOf({}), [0, 0, 0], 0, 0, 0, 0, 0, 1), [1, 1, 1], 1e-6) && lum(px(lookOf({ dark: true }), [0, 0, 0], 0, 0, 0, 0, 0, 1)) < 0.02, 'nothing there shows the card');
ok(lum(px(lookOf({}), [0, 0, 0], 0.4, 0, 0, 0, 0, 1)) < 0.7, 'a shadow darkens the card');
const off = px(plain, [0.3, 0.3, 0.3], 1, 0, 1, 0, 0, 1), lit = px(plain, [0.3, 0.3, 0.3], 1, 0, 1, 1, 0, 1), dim = px(plain, [0.3, 0.3, 0.3], 1, 0, 1, 1, 0, 0.3);
ok(lit[0] > off[0] * 2 && lit[0] > lit[2] && dim[0] < lit[0], 'a working muscle glows, harder when it works harder');
sum('skin tones, shirt colors, theme and glow each change what they should and nothing else');
ok(near(px(plain, [0, 0, 0], 0, 0, 0, 1, 0, 1), [1, 1, 1], 1e-6), 'the glow never lights the card past his edge');
sum('the glow stays inside his outline');
const eye = (v) => 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055), chroma = (c) => eye(Math.max(...c)) - eye(Math.max(0, Math.min(...c)));
const skinNow = px(plain, BASE.skin.map((v) => v * 0.9), 1, 1, 0, 0, 0, 1);
for (const shirt of ['#3b5bdb', '#c92a2a', '#2b8a3e', '#0c8599', '#7048e8', '#f4f5f7', '#16181d']) {
  const L = lookOf({ shirt }), at = (g) => px(L, [0.24, 0.24, 0.24], 1, 0, 1, g, 0, 1), core = at(1);
  ok([245, 160, 46].every((v, i) => Math.abs(eye(Math.max(0, core[i])) - v) < 16), `${shirt}: the glow's core isn't amber: ${core.map((v) => Math.round(eye(Math.max(0, v))))}`);
  ok(chroma(core) > chroma(skinNow) * 1.5, `${shirt}: the glow's core looks like skin`);
  for (let g = 0.05; g < 1; g += 0.05) ok(chroma(at(g)) > (chroma(at(0)) < 20 ? 0 : 28), `${shirt}: the glow fades through grey (${g.toFixed(2)})`);
}
sum('through any color of top the glow is amber, and never fades through grey');
// On a packed picture: the color tile's place, the outline's, the flip.
const W = 8, H = 8, src = Buffer.alloc(2 * W * H * 1.5 * 3);
for (let y = 0; y < H; y++) { const o = (y * 2 * W + 1) * 3; src[o] = src[o + 1] = src[o + 2] = 200; src.fill(255, (y * 2 * W + W + 1) * 3, (y * 2 * W + W + 2) * 3); }
const im = compose(src, W, H, plain, 1, false), fl = compose(src, W, H, plain, 1, true);
ok(im[3] < 255 && im[0] === 255 && im[6] === 255, 'the picture is where its tile has it');
ok(fl[(W - 2) * 3] === im[3] && fl[3] === 255, 'flipped, it is on the other side');

const cut = cutout(src, W, H, plain, 1, false);
ok(cut[3] === 0 && cut[7] === 255 && [4, 5, 6].every((i, k) => Math.abs(cut[i] - im[3 + k]) <= 1), 'cut out, he keeps his color and nothing is round him');
sum('a packed picture comes apart where its tiles are, flipped or not');

section('A render run on GitHub (render-set.mjs)');
const readSet = () => JSON.parse(readFileSync(join(root, 'tools/blender/render-set.json'), 'utf8'));
const known = new Set(all.map((e) => fileName(e.name)));
const now = settings(readSet());
for (const k of ['check', 'render', 'force', 'skip']) if (now[k] !== 'all') for (const n of now[k]) ok(known.has(n), `render-set.json ${k}: no move is called ${n}`);
const throws = (f) => { try { f(); return false; } catch { return true; } };
ok(throws(() => settings({ render: 'some' })) && throws(() => settings({ render: ['a b; rm'] })) && throws(() => settings({ render: [], samples: '8 x' })) && throws(() => settings({ render: [], shards: 40 })), 'a bad setting stops the run');
sum('render-set.json asks for moves that exist, and a bad setting is refused');
const list = all.map((e) => ({ name: fileName(e.name), cost: cost(framesOf(GH, e, fams, sp)) })), shared = share(list, 20);
ok(shared.length === 20 && shared.flatMap((s) => s.names).sort().join() === [...known].sort().join(), 'every move is on one machine, once');
ok(shared.every((s) => s.names.length <= SLOTS), 'no machine has more moves than the workflow has rounds');
ok(Math.max(...shared.map((s) => s.cost)) < 1.15 * Math.min(...shared.map((s) => s.cost)), 'the machines have about as much to do');
ok(throws(() => share(list, 3)), 'too few machines is an error, not moves left out');
ok((readFileSync(join(root, '.github/workflows/render-figure.yml'), 'utf8').match(/uses: \.\/\.github\/actions\/figure-entry/g) || []).length === SLOTS, 'the workflow has a round for every move a machine can get');
sum(`all ${list.length} moves are shared out once each, evenly`);
const four = ['a', 'b', 'c', 'd'].map((name) => ({ name, cost: 100 })), gates = { a: {}, b: { jump: 'an arm' }, c: { kit: 'not modelled: bb' } };
const p = plan(settings({ render: 'all', skip: ['d'], force: ['c'], shards: 2 }), four, gates);
ok(p.shards.flatMap((s) => s.names).sort().join() === 'a,c' && p.forced.join() === 'c' && Object.keys(p.skipped).join() === 'b', 'a move that fails a check is skipped, unless forced');
ok(throws(() => plan(settings({ render: ['zz'] }), four, gates)), 'a move that does not exist stops the run');
ok(plan(settings({ render: ['b'] }), four, gates).shards.length === 0, 'nothing left to render is no machines');
const meta = { name: 'a', pictures: 10, seconds: { picture: 5, processor: 15, clothes: 30, all: 100 }, bytes: { 'master.mp4': 1e6 } };
const said = report(p, { a: { meta } }, null);
ok(/1 of 2 moves rendered/.test(said) && /\| c \|/.test(said) && /\| b \| jump: an arm \|/.test(said) && /5\.0 s each/.test(said), 'the report lists what finished, what did not and what was skipped');
sum('a move that fails a check is skipped and listed, forced ones render, and the report says so');
done();
