// The rendered figure's sources and sums (tools/blender/): what gets rendered for every move, how the
// back bends in the families that say so, and how a clip takes a skin tone, a shirt color and a theme.
// No Blender and no clips here: node test/figureclip.mjs
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { check, section, done } from './lib.mjs';
import { root, engine, entries, families } from '../tools/blender/lib.mjs';
import { framesOf, spines } from '../tools/blender/frames.mjs';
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
  const e = forms.get(form);
  ok(e, `spine/${form}: no such family`);
  if (!e) continue;
  ok((s.source || '').length > 20, `spine/${form}: no source`);
  for (const [pose, v] of Object.entries(s.poses || {})) {
    ok(GH.pose.poseByName(e.move, pose), `spine/${form}: no pose "${pose}"`);
    for (const [k, x] of Object.entries(v)) ok(k in LIMIT && Math.abs(x) <= LIMIT[k], `spine/${form}.${pose}: ${k} ${x}`);
  }
  ok(!s.free || s.free === 'shoulders', `spine/${form}: free "${s.free}"`);
}
sum('every spine source names a real family and its poses, says where it\'s from, and stays in human ranges');
const views = JSON.parse(readFileSync(join(root, 'tools/blender/views.json'), 'utf8'));
for (const k of Object.keys(views)) ok(k[0] === '$' || forms.has(k), `views.json: no family "${k}"`);

sum('every camera is for a real family');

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
done();
