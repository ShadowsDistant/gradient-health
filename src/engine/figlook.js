/* How a rendered picture gets its look (figclip.js): WebGL, one context for every clip and still.
 *
 * What's packed (tools/blender/pack_clip.py) is a figure W x H in a frame 2W x 1.5H:
 *
 *   +-----------+-----------+   color    his neutral skin and grey top, on black
 *   |   color   |  outline  |   outline  how much he covers, his soft shadow with him
 *   +-----+-----+-----+-----+   skin, top, glow, shine: half size
 *   | skin| top | glow|shine|
 *   +-----+-----+-----+-----+
 *
 * keep() takes one such frame (a decoded video frame, a <video>, an image) apart into three small
 * textures, cut to the part of the picture that's ever drawn in: brightness and outline at full size,
 * the color's two tints and the four masks at half. draw() puts the look on one of them: a skin tone,
 * a shirt color, light or dark, and the working muscles' glow. The sums are tools/blender/compose.mjs's
 * (`shade`), line by line; test/ui-figclip.mjs holds the two next to each other.
 */
const doc = typeof document !== 'undefined' ? document : null;
const SKINS = { porcelain: '#efcfbc', sand: '#d9a982', olive: '#b17c4e', umber: '#7d4c2d', ebony: '#482c1c' };
const SHIRT = '#3b5bdb';

const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const enc = (l) => (l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055);
const isHex = (h) => typeof h === 'string' && /^#?[0-9a-f]{6}$/i.test(h);
const hex = (h) => { const s = h.replace('#', ''); return [0, 2, 4].map((i) => lin(parseInt(s.slice(i, i + 2), 16) / 255)); };

// base: what the pictures were made with (the manifest's: skin, shirt, headroom). bg: the card's own
// color as [r, g, b] in 0..1, or null for the theme's plain card.
export function lookOf(o, base, bg) {
  const top = hex(isHex(o.shirt) ? o.shirt : SHIRT), skin = hex(isHex(o.skin) ? o.skin : SKINS[o.skin] || SKINS.sand);
  return {
    skin: skin.map((v, i) => v / base.skin[i]), shirt: top.map((v) => v / base.shirt),
    cool: Math.max(0, top[2] - 0.6 * top[0]) / Math.max(...top, 0.05),
    bg: bg || (o.dark ? [23 / 255, 24 / 255, 30 / 255] : [1, 1, 1]), headroom: base.headroom,
  };
}

/* ---------------------------------------------------------------- shaders */
// One triangle over the whole target; uv runs 0..1 from its first row in memory (the picture's top).
const VERT = `#version 300 es
uniform float up; out vec2 uv;
void main() { vec2 p = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.); uv = p * .5 + .5; if (up > .5) uv.y = 1. - uv.y; gl_Position = vec4(p, 0., 1.); }`;
// Takes a packed frame apart. part 0: brightness and outline, 1: the color's tints, 2: the masks.
const SPLIT = `#version 300 es
precision highp float;
uniform sampler2D src; uniform int part; uniform vec4 crop; uniform vec2 px;
in vec2 uv; out vec4 o;
// A tile's own pixels only, whatever's next to it.
vec3 tile(vec2 p, vec2 at, vec2 size) { return texture(src, clamp(at + p * size, at + px * .5, at + size - px * .5)).rgb; }
void main() {
  vec2 p = crop.xy + uv * crop.zw;
  if (part == 2) { vec2 s = vec2(.25, 1. / 3.); float y = 2. / 3.; o = vec4(tile(p, vec2(0., y), s).g, tile(p, vec2(.25, y), s).g, tile(p, vec2(.5, y), s).g, tile(p, vec2(.75, y), s).g); return; }
  vec2 s = vec2(.5, 2. / 3.);
  vec3 c = tile(p, vec2(0.), s);
  float l = dot(c, vec3(.2126, .7152, .0722));
  if (part == 0) o = vec4(l, tile(p, vec2(.5, 0.), s).g, 0., 1.);
  else o = vec4((c.b - l) / 1.8556 + 128. / 255., (c.r - l) / 1.5748 + 128. / 255., 0., 1.);
}`;
const SHADE = `#version 300 es
precision highp float;
uniform sampler2D A, B, C;
uniform vec4 view, crop; uniform float flip, level, cool, room; uniform vec3 skin, shirt, bg;
in vec2 uv; out vec4 o;
vec3 lin(vec3 v) { return mix(v / 12.92, pow((max(v, 0.) + .055) / 1.055, vec3(2.4)), step(.04045, v)); }
vec3 enc(vec3 l) { l = clamp(l, 0., 1.); return mix(l * 12.92, 1.055 * pow(l, vec3(1. / 2.4)) - .055, step(.0031308, l)); }
float soft(float a, float b, float v) { float t = clamp((v - a) / b, 0., 1.); return t * t * (3. - 2. * t); }
void main() {
  vec2 q = uv; if (flip > .5) q.x = 1. - q.x;
  vec2 s = (view.xy + q * view.zw - crop.xy) / crop.zw;
  if (min(s.x, s.y) < 0. || max(s.x, s.y) > 1.) { o = vec4(0.); return; }
  vec2 la = texture(A, s).rg;
  float a = clamp((la.g - .01) / .98, 0., 1.);
  if (a <= 0.) { o = vec4(0.); return; }
  vec2 t = texture(B, s).rg - 128. / 255.;
  vec4 m = texture(C, s);
  vec3 c = lin(clamp(vec3(la.r + 1.5748 * t.g, la.r - .1873 * t.r - .4681 * t.g, la.r + 1.8556 * t.r), 0., 1.));
  // The skin's and the top's edges back to the color's own sharpness, and right at the skin's edge, where
  // its half-size mask falls short, the color itself says what's skin.
  float sk = m.r > .95 ? 1. : m.r < .02 ? 0. : max(soft(.22, .56, m.r), soft(.02, .2, m.r) * clamp(((c.r - c.b) / (c.r + 1e-4) - .18) / .3, 0., 1.));
  float sh = soft(.22, .56, m.g) * (1. - sk);
  float gl = m.b < .02 ? 0. : m.b > .98 ? 1. : m.b;
  c /= room;
  float rest = max(0., 1. - sk - sh), lum = dot(c, vec3(.2126, .7152, .0722));
  float sp = min(lin(vec3(m.a)).x / room, lum);
  c = max(vec3(0.), c - sp) * (sk * skin + sh * shirt + rest) + sp * (1. - .35 * sh);
  if (gl > 0.) {
    const vec3 AMBER = vec3(1.15, .395, -.035);
    float g = gl * (.62 + .38 * level), cl = min(1., sh + rest), light = min(1.2, lum * (1. + 1.9 * sh + 8. * rest));
    float k0 = 1. - pow(1. - g, 2.2), shine = a * (.42 + .62 * sqrt(light / a)), k = .8 * k0;
    vec3 onSkin = c * (1. - vec3(.8, .92, 1.) * k) + AMBER * vec3(1., 1.04, 1.) * shine * k;
    float cold = cl > 0. ? sh / cl * cool : 0., up = pow(k0, 1.35 + .35 * cold), dim = pow(1. - k0, 1. + .9 * cold);
    vec3 onCloth = c * vec3(dim, dim, dim * pow(1. - k0, 1.9 * cold)) + AMBER * up * shine;
    c = mix(onSkin, onCloth, cl);
  }
  float y = dot(c, vec3(.2126, .7152, .0722)), v = y * (1. + y * .2066) / (1. + y * .45);
  vec3 lit = v + (c * (y > 1e-5 ? v / y : 1.) - v) * (.86 - .25 * clamp(v - .45, 0., 1.));
  // What it should look like on the card (mixed in linear light, as light mixes), then as what to lay
  // over it: as see-through as the card under his shadow is dimmed, and the rest of it his own.
  vec3 card = lin(bg), on = enc(lit + card * (1. - a));
  float b = dot(card, vec3(.2126, .7152, .0722)), cover = 1. - enc(vec3(b * (1. - a))).x / max(enc(vec3(b)).x, 1e-3);
  if (b < 1e-4) cover = a;
  o = vec4(clamp(on - bg * (1. - cover), vec3(0.), vec3(cover)), cover);
}`;

/* ---------------------------------------------------------------- the one context */
let R = null, can = null, linger = 60000, timer = 0;
let lost = [], held = 0, made = 0; // when contexts were lost in front of someone; bytes of pictures on the GPU; contexts made
const users = new Set(); // clips on screen ({ lost() }), and stills being drawn
const now = () => performance.now();

function program(gl, frag) {
  const p = gl.createProgram();
  for (const [kind, text] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, frag]]) { const s = gl.createShader(kind); gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(p, s); gl.deleteShader(s); }
  gl.linkProgram(p); // (asked how it went only on first use: asking waits for the phone to finish it)
  const at = new Map();
  return { p, u: (k) => { if (!at.has(k)) at.set(k, gl.getUniformLocation(p, k)); return at.get(k); } };
}
function texture(gl, format, w, h, levels = 1) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  if (format) gl.texStorage2D(gl.TEXTURE_2D, levels, format, w, h);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, levels > 1 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return t;
}
// Whether its shaders came out, asked once.
function sound(r) {
  if (r.ok == null) {
    const { gl } = r, bad = [r.split, r.shade].find((x) => !gl.getProgramParameter(x.p, gl.LINK_STATUS));
    if (gl.isContextLost()) return false;
    r.ok = !bad;
    if (bad) { if (typeof console !== 'undefined') console.error(`figlook: ${gl.getProgramInfoLog(bad.p)}`); can = false; }
  }
  return r.ok;
}
export function context() {
  if (R || can === false) return R;
  const canvas = doc.createElement('canvas');
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false });
  if (!gl) { can = false; return null; }
  const me = { canvas, gl, w: 0, h: 0, gone: false };
  made++;
  me.split = program(gl, SPLIT); me.shade = program(gl, SHADE);
  me.src = texture(gl, 0);
  me.fbo = gl.createFramebuffer();
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); gone(me); });
  can = true;
  return (R = me);
}
// The phone took the context back: everyone's told, and the next to draw makes another. (Three in a
// minute in front of someone, not while the app was away, and it's left alone.)
function gone(me) {
  if (me.gone) return; // known, or handed back
  me.gone = true;
  R = null; held = 0;
  me.canvas.width = me.canvas.height = 1;
  if (!doc.hidden) { lost = lost.filter((t) => now() - t < 60000).concat(now()); if (lost.length >= 3) can = false; }
  for (const u of [...users]) if (u.lost) u.lost();
}
const fine = () => { if (R && R.gl.isContextLost()) gone(R); return R; };
export function supported() { if (can == null) { use(supported); done(supported); } return can; }
function letGo() {
  timer = 0;
  if (users.size || !R) return;
  const me = R;
  me.gone = true;
  R = null; held = 0;
  const x = me.gl.getExtension('WEBGL_lose_context');
  if (x) x.loseContext();
  me.canvas.width = me.canvas.height = 1;
}
// Holds the context for as long as something's drawn with it; a little after the last one goes, so does it.
export function use(u) { users.add(u); if (timer) { clearTimeout(timer); timer = 0; } return context(); }
export function done(u) { users.delete(u); if (!users.size && R && !timer) timer = setTimeout(letGo, linger); }
if (doc) doc.addEventListener('visibilitychange', () => { if (doc.hidden && timer) { clearTimeout(timer); timer = setTimeout(letGo, Math.min(linger, 3000)); } });

/* ---------------------------------------------------------------- pictures */
// crop: [x, y, w, h] of the picture (0..1) that's kept, wide x high pixels of it. Gone with drop().
// small: it'll be drawn at a fraction of its size (a still in a list), so smaller copies are made too.
export function keep(frame, crop, wide, high, srcW, srcH, small) {
  const r = fine() || context();
  if (!r || !sound(r)) return null;
  const { gl } = r, w2 = Math.max(1, Math.round(wide / 2)), h2 = Math.max(1, Math.round(high / 2));
  const levels = (w, h) => (small ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, r.src);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, frame);
  const t = [texture(gl, gl.RG8, wide, high, levels(wide, high)), texture(gl, gl.RG8, w2, h2, levels(w2, h2)), texture(gl, gl.RGBA8, w2, h2, levels(w2, h2))];
  gl.bindTexture(gl.TEXTURE_2D, r.src);
  gl.useProgram(r.split.p);
  gl.uniform1i(r.split.u('src'), 0);
  gl.uniform1f(r.split.u('up'), 0);
  gl.uniform4fv(r.split.u('crop'), crop);
  gl.uniform2f(r.split.u('px'), 1 / srcW, 1 / srcH);
  gl.bindFramebuffer(gl.FRAMEBUFFER, r.fbo);
  for (let i = 0; i < 3; i++) {
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t[i], 0);
    gl.viewport(0, 0, i ? w2 : wide, i ? h2 : high);
    gl.uniform1i(r.split.u('part'), i);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  if (small) for (const x of t) { gl.bindTexture(gl.TEXTURE_2D, x); gl.generateMipmap(gl.TEXTURE_2D); }
  const bytes = Math.round((wide * high * 2 + w2 * h2 * 6) * (small ? 4 / 3 : 1));
  held += bytes;
  return { r, t, crop, bytes };
}
// No more frames for now: the texture they come in by is let go (8 MB).
export function rest() { if (!R) return; const { gl } = R; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, R.src); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); }
const alive = (p) => !!p && p.r === R;
export function drop(p) { if (alive(p) && p.t.length) { for (const t of p.t) p.r.gl.deleteTexture(t); held -= p.bytes; } p.t = []; }

// Draws a kept picture into a 2D canvas's context, w x h pixels. view: [x, y, w, h], the part of the
// picture (0..1, past its edges too) the canvas shows. o: { look, level, flip }.
export function draw(ctx, w, h, p, view, o) {
  if (!fine() || !alive(p)) return false;
  const { gl, canvas, shade: s } = R, L = o.look;
  if (w > R.w || h > R.h) { R.w = canvas.width = Math.max(R.w, w); R.h = canvas.height = Math.max(R.h, h); }
  gl.viewport(0, 0, w, h);
  gl.enable(gl.SCISSOR_TEST);
  gl.scissor(0, 0, w, h);
  gl.useProgram(s.p);
  ['A', 'B', 'C'].forEach((k, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, p.t[i]); gl.uniform1i(s.u(k), i); });
  gl.uniform1f(s.u('up'), 1);
  gl.uniform4fv(s.u('view'), view);
  gl.uniform4fv(s.u('crop'), p.crop);
  for (const [k, v] of [['flip', o.flip ? 1 : 0], ['level', o.level], ['cool', L.cool], ['room', L.headroom]]) gl.uniform1f(s.u(k), v);
  for (const k of ['skin', 'shirt', 'bg']) gl.uniform3fv(s.u(k), L[k]);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.disable(gl.SCISSOR_TEST);
  gl.activeTexture(gl.TEXTURE0);
  ctx.globalCompositeOperation = 'copy';
  ctx.drawImage(canvas, 0, R.h - h, w, h, 0, 0, w, h);
  return !!fine();
}

// Tests: what's held, a loss as a phone might cause one, and how long the context stays after use.
export const _look = { stats: () => ({ context: !!R, made, users: users.size, held, losses: lost.length }), lose: () => { const x = R && R.gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); }, linger: (ms) => { linger = ms; if (timer) { clearTimeout(timer); timer = setTimeout(letGo, linger); } }, now, enc };
