/* The rendered exercise clips (media/figure, tools/blender): GH.figclip, a lazy chunk. mount() has the
 * same controls as the live 3D figure (figure3d.js) and the flat one (pose.js), so the player puts
 * either in its box (figure() in src/ui/player.js).
 *
 * How a clip plays. A clip holds each distinct picture of the rep once. Every one is decoded once and
 * kept on the GPU (figlook.js), and the move's own clock picks which one shows, so each phase takes
 * exactly as long as the move says: push_slow plays push_std's clip at its own tempo, a half rep plays
 * part of a step and back. No video is ever seeked, sped up or looped, and once every picture is in,
 * within the first rep, the decoder closes.
 *
 * Dragging on it mounts the live 3D figure on top at the same moment of the rep and hands it the finger;
 * left alone for a few seconds, or tapped twice, it gives way to the clip again.
 *
 * Everything about the files (sizes, codec, steps, cameras) is in media/figure/manifest.json
 * (scripts/figure-media.mjs).
 */
import { demux } from './mp4.js';
import { supported as gpu, use, done, keep, drop, rest, draw, lookOf, _look } from './figlook.js';
import { phaseAt, glowFor } from './phase.js';
import { hashOf } from './source.js';
import { planOf, keyTime } from './figplan.js';

const G = typeof window !== 'undefined' ? window : globalThis;
const GH = (G.GH = G.GH || {});
const DIR = 'media/figure/';
const now = () => performance.now();
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const report = (e) => { if (G.console) G.console.error('figclip:', e); };

/* ---------------------------------------------------------------- the files */
let man = null, loading = null;
const hashes = new WeakMap();
function load() {
  if (!loading) {
    loading = fetch(`${DIR}manifest.json`).then((r) => (r.ok ? r.json() : null)).then((m) => {
      if (!m || m.v !== 1) return null;
      for (const c of Object.values(m.clips)) { c.f = c.f.match(/../g).map((x) => parseInt(x, 36)); c.count = Math.max(...c.f) + 1; }
      gpu(); // (its shaders start compiling, ahead of the first clip)
      return (man = m);
    }).catch(() => null);
    loading.then((m) => { if (!m) setTimeout(() => { loading = null; }, 5000); });
  }
  return loading;
}
// A move's clip (the person's copy of the move, kit swapped: the same lookup as the bakes), or null.
function clipOf(move) {
  if (!man) return null;
  if (!hashes.has(move)) hashes.set(move, hashOf(move));
  return man.clips[hashes.get(move)] || null;
}
// The last few files fetched, so the next exercise's clip is there when its turn comes.
const files = new Map();
function fileOf(name) {
  let p = files.get(name);
  files.delete(name);
  if (!p) {
    p = fetch(DIR + name).then((r) => { if (!r.ok) throw new Error(`${name}: ${r.status}`); return r.arrayBuffer(); });
    p.catch(() => files.delete(name));
  }
  files.set(name, p);
  if (files.size > 10) files.delete(files.keys().next().value);
  return p;
}
const bitmapOf = (name) => fileOf(name).then((b) => createImageBitmap(new Blob([b], { type: 'image/webp' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }));

/* ---------------------------------------------------------------- decoding */
// At most two at once (the workout's, and a sheet's over it): a third waits for one to close.
const open = new Set(), waiting = [];
function whenFree(fn) { if (open.size < 2) fn(); else waiting.push(fn); }
function closed(d) { open.delete(d); if (!open.size) rest(); while (open.size < 2 && waiting.length) waiting.shift()(); }
const noCodecs = new Set(); // codecs WebCodecs turned down here
// A decoder that's gone quiet in front of someone for five seconds, with no word of why, has failed.
let quiet = 5000;
function watch(quit) {
  let t = 0;
  const beat = () => { clearTimeout(t); t = setTimeout(() => { if (document.hidden) beat(); else quit(new Error('no pictures came')); }, quiet); };
  return { beat, stop: () => clearTimeout(t) };
}

// A clip's pictures with WebCodecs: frame(i, picture) for each, then end(). It's given three at a time,
// between the page's own frames, so taking them in never holds up the rep that's playing.
function byCodec(info, bytes, { frame, end, fail }) {
  const us = 1e6 / man.fps;
  let dec = null, fed = 0, got = 0, shut = false, raf = 0, heard = 0;
  const me = { kind: 'codec', close() { if (shut) return; shut = true; w.stop(); cancelAnimationFrame(raf); if (dec && dec.state !== 'closed') dec.close(); closed(me); } };
  const quit = (e) => { if (!shut) { me.close(); fail(e); } }, w = watch(quit);
  function pump() {
    // (Sixteen on their way at most, or as many as it takes for a decoder that gives none back till then.)
    for (let k = 0; k < 3 && !shut && fed < info.n && (fed - got < 16 || now() - heard > 400); k++) {
      const s = info.samples[fed++];
      dec.decode(new EncodedVideoChunk({ type: s.key ? 'key' : 'delta', timestamp: Math.round(s.i * us), data: bytes.subarray(s.at, s.at + s.size) }));
      if (fed === info.n) dec.flush().then(() => { if (shut) return; if (got < info.n) quit(new Error('pictures missing')); else { me.close(); end(); } }, quit);
    }
    if (!shut && fed < info.n) raf = requestAnimationFrame(pump);
  }
  whenFree(() => {
    if (shut) return;
    open.add(me);
    try {
      dec = new VideoDecoder({ output: (f) => { got++; heard = now(); w.beat(); try { if (!shut) frame(Math.round(f.timestamp / us), f); } catch (e) { quit(e); } finally { f.close(); } }, error: quit });
      dec.configure({ codec: info.codec, codedWidth: info.w, codedHeight: info.h, ...(info.desc && { description: info.desc }) });
      heard = now(); w.beat();
      pump();
    } catch (e) { quit(e); }
  });
  return me;
}
// The same with a <video>, where WebCodecs can't: it's played through out of sight and each picture
// taken as it comes up. One it skipped is caught on another time round, slower (four at most).
function byVideo(info, bytes, { frame, end, fail }) {
  const v = document.createElement('video'), url = URL.createObjectURL(new Blob([bytes], { type: 'video/mp4' })), got = new Set();
  let shut = false, rounds = 0;
  const me = { kind: 'video', close() { if (shut) return; shut = true; w.stop(); v.onerror = v.onended = null; v.pause(); v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url); closed(me); } };
  const quit = (e) => { if (!shut) { me.close(); fail(e); } }, w = watch(quit);
  const each = (t, meta) => {
    if (shut) return;
    w.beat();
    const i = Math.round(meta.mediaTime * man.fps);
    got.add(i);
    try { frame(i, v); } catch (e) { quit(e); return; }
    if (!shut) v.requestVideoFrameCallback(each);
  };
  v.muted = true; v.playsInline = true; v.preload = 'auto';
  v.onerror = () => quit(v.error || new Error('video'));
  v.onended = () => {
    if (!got.size) quit(new Error('no pictures'));
    else if (got.size >= info.n || ++rounds >= 4) { me.close(); end(); } else { v.playbackRate = v.defaultPlaybackRate = 1 / (rounds * 2); v.currentTime = 0; v.play().catch(quit); }
  };
  whenFree(() => {
    if (shut) return;
    open.add(me);
    if (!v.requestVideoFrameCallback) { quit(new Error('no video frames here')); return; }
    w.beat();
    v.src = url; v.requestVideoFrameCallback(each); v.play().catch(quit);
  });
  return me;
}

/* ---------------------------------------------------------------- the pictures of one clip */
// Bytes on the GPU for one clip, at most: the longest reps of the widest moves are kept smaller to fit.
// (Standing moves take 45 to 60 MB in the player's box, a push-up 97. 143 pictures of one, the most any
// rep has, are kept at 69% of their size, and at 41% on a small phone: a little softer up close at 3x.)
const ROOM = (navigator.deviceMemory && navigator.deviceMemory < 4 ? 40 : 110) * 1e6;
// scale: how big the pictures are kept, of their own size. only: the one picture that's needed (none: all).
class Pictures {
  constructor(c, scale, small, only, onFail) {
    this.c = c; this.wanted = scale; this.small = small; this.only = only; this.onFail = onFail;
    this.have = new Map(); this.feed = null; this.state = 'idle'; this.dead = false; this.behind = 0; this.tries = 0;
    this.came = this.last = this.since = 0; // how many have come since it was started, which was the last, when the first did
    const w = c.box[2] * man.w, h = c.box[3] * man.h;
    this.scale = scale * Math.min(1, Math.sqrt(ROOM / (w * h * 3.5 * scale * scale * (only == null ? c.count : 1))));
    this.size = [Math.max(2, Math.round(w * this.scale)), Math.max(2, Math.round(h * this.scale))];
  }

  put(i, src) {
    if (!this.came++) this.since = now();
    this.last = i;
    if (this.dead || this.have.has(i) || (this.only != null && i !== this.only)) return;
    const p = keep(src, this.c.box, this.size[0], this.size[1], man.w * 2, man.h * 1.5, this.small);
    if (!p) throw new Error('no GPU');
    this.have.set(i, p);
    if (this.onPut) this.onPut();
    if (this.only != null && this.feed) { this.feed.close(); this.feed = null; this.state = 'whole'; }
  }

  // Decodes them, once.
  start() {
    if (this.state !== 'idle' || this.dead) return;
    this.state = 'loading'; this.came = 0;
    fileOf(this.c.c).then((buf) => { if (!this.dead && this.state === 'loading' && !this.feed) this.open(new Uint8Array(buf)); }).catch((e) => this.fail(e));
  }

  open(bytes) {
    const info = (this.c.info = this.c.info || demux(bytes)), o = {
      frame: (i, src) => this.put(i, src),
      end: () => { this.feed = null; this.state = 'whole'; },
      fail: (e) => {
        const was = this.feed;
        this.feed = null;
        if (this.dead) return;
        // (A phone can take a decoder back, mostly while the app's in the background: one that had been
        // giving pictures is opened again, from the top, once it's in front.)
        if (document.hidden || (this.have.size && this.tries++ < 2)) { this.state = 'idle'; if (this.onPut) this.onPut(); return; }
        if (was && was.kind === 'video') { this.fail(e); return; }
        report(e); noCodecs.add(info.codec);
        this.open(bytes);
      },
    };
    this.feed = typeof VideoDecoder === 'function' && !noCodecs.has(info.codec) ? byCodec(info, bytes, o) : byVideo(info, bytes, o);
  }

  // The picture for a place of the rep, or until it's in, the one before it that is.
  get(at) {
    const { f } = this.c, n = f.length;
    for (let k = 0; k < n; k++) { const p = this.have.get(f[(at - k + n) % n]); if (p) { this.behind = k; return p; } }
    return null;
  }

  // Whether each picture still to come will be in by the time a rep running on from t needs it, if they
  // go on coming as they have (and a quarter slower).
  enough(plan, t, total) {
    if (this.state === 'whole') return true;
    const took = now() - this.since;
    if (this.came < 6 || took < 120) return false;
    const each = (took / (this.came - 1)) * 1.25;
    for (let d = 0; d < total; d += 33) { const i = this.c.f[plan.at(t + d)]; if (!this.have.has(i) && (i - this.last) * each > d) return false; }
    return true;
  }

  // Stops decoding for now, if it still is.
  halt() { if (this.state === 'loading') { if (this.feed) this.feed.close(); this.feed = null; this.state = 'idle'; } }

  fail(e) { if (this.dead) return; report(e); this.onFail(e); }

  destroy() {
    this.dead = true;
    if (this.feed) { this.feed.close(); this.feed = null; }
    for (const p of this.have.values()) drop(p);
    this.have.clear();
  }
}

/* ---------------------------------------------------------------- what part of the picture shows */
// The whole height of the picture, and as much of its width as the box has, so he's as tall in every
// move; further back when what the move needs is wider than that. [x, y, w, h] in the picture (0..1).
function viewOf(box, W, H) {
  const shape = (W / H) / (man.w / man.h);
  let h = 1, w = shape;
  if (w < box[2]) { w = box[2]; h = w / shape; }
  const x = box[0] + box[2] / 2, half = w / 2;
  const cx = box[0] >= 0.5 - half && box[0] + box[2] <= 0.5 + half ? 0.5 : x;
  return [cx - half, h > 1 ? box[1] + box[3] / 2 - h / 2 : 0, w, h];
}
// The color behind a figure: the first thing under it that isn't see-through.
function behind(el) {
  for (let e = el; e; e = e.parentElement) {
    const m = /^rgba?\(([\d.]+), ([\d.]+), ([\d.]+)(?:, ([\d.]+))?\)$/.exec(getComputedStyle(e).backgroundColor);
    if (m && (m[4] == null || Number(m[4]) > 0.95)) return [m[1], m[2], m[3]].map((v) => v / 255);
  }
  return null;
}

/* ---------------------------------------------------------------- the player */
const live = new Set();
let hooked = false;
const sheetMoving = () => document.documentElement.hasAttribute('data-sheet-moving');
const BACK = 3400; // ms the live figure is left alone before the clip comes back

// Work that holds the page's thread a while (the live 3D figure's warm-up: figure3d.js asks here before each
// of its steps) keeps out of a clip's way: fn() once no clip is still taking its pictures in and none is
// in the middle of a move (it's come to hold a position, or is paused), or when they've all been in for
// 20 seconds and it never holds still. At once, with idle's deadline, where no clip plays, and at once if
// someone's turning one: that's waiting for it.
let since = 0;
function between(fn, deadline) {
  const all = [...live];
  if (!all.length || all.some((x) => x.busy() === 'loading')) since = 0; else since = since || now();
  if (!all.length) fn(deadline); else if (all.some((x) => x.busy() === 'turning') || (since && (now() - since > 20000 || !all.some((x) => x.busy())))) fn(); else setTimeout(() => between(fn), 25);
}

// The live figure's shaders, a while after the first clip plays and in a quiet moment, so a drag later
// doesn't wait for them.
let warmed = false;
function warm3d() {
  if (warmed) return;
  warmed = true;
  const U = GH.ui || {}, idle = (fn) => (G.requestIdleCallback ? requestIdleCallback(fn, { timeout: 4000 }) : setTimeout(fn, 60)), calm = (fn) => (U.whenCalm ? U.whenCalm(() => idle(fn)) : idle(fn));
  if (!(navigator.deviceMemory < 3)) setTimeout(() => calm(() => between(() => GH.lazy('figure3d').then((f) => f && f.supported() && f.preload({ when: calm }), () => {}))), 3000);
}

// opts: as the live figure's (figure3d.js mount): dark, skin, shirt, mirrored, reducedMotion, label,
// onReady(ctl) once there's a picture on its canvas, onFallback(ctl, { reason, hidden }) when it can't
// go on. Reduced motion shows the move's key pose, still, until it's asked to play (play(true)).
function mount(host, move, opts) {
  const o = Object.assign({}, opts), tl = move.$tl || GH.pose.timeline(move);
  const el = document.createElement('div'), canvas = document.createElement('canvas');
  el.className = 'fig-clip';
  el.style.cssText = 'position:relative;width:100%;height:100%;overflow:hidden;touch-action:pan-y;-webkit-tap-highlight-color:transparent;user-select:none';
  canvas.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;display:block';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', o.label || move.name || 'Exercise diagram');
  el.appendChild(canvas);
  if (host) host.appendChild(el);
  const ctx = canvas.getContext('2d');
  let c = null, plan = null, pics = null, next = null, soft = null, look = null, view = null; // next: pictures of another size, on their way
  let dead = false, ready = false, playing = false, still = !!o.reducedMotion, visible = true, raf = 0, W = 0, H = 0;
  let clock = still ? keyTime(move, tl) : 0, last = 0, drawn = 0, begun = 0, level = null, lit = 0, shown = null, lastPh = null, markSince = 0, softly = 0;
  let going = false, blank = true; // the rep runs (the pictures it needs will be in); nothing's on the canvas

  const fail = (reason) => {
    if (dead) return;
    const hidden = document.hidden;
    teardown();
    if (o.onFallback) Promise.resolve().then(() => o.onFallback(ctl, { reason, hidden }));
  };
  const unplayable = () => fail('decode');
  // The phone took the GPU back. The canvas keeps its last picture, and tick() has them all decoded again.
  const empty = () => { for (const p of [pics, next]) if (p) p.destroy(); if (soft) drop(soft); pics = next = soft = shown = null; going = false; begun = 0; };
  const self = {
    lost() { if (!dead) { empty(); kick(); } }, kick,
    // What a long task elsewhere would spoil: 'loading', 'moving', or someone 'turning' it, who waits for one.
    busy() {
      if (!visible || document.hidden) return '';
      if (turned && turned.on) return '';
      if (asking) return 'turning';
      if (!pics || (next || pics).state !== 'whole') return 'loading';
      const ph = playing && !still && phaseAt(move, clock);
      return ph && !(ph.ph === 'hold' && (ph.step === 'iso' || ph.t < 0.4)) ? 'moving' : '';
    },
    stats: () => Object.assign({ name: c && c.n, clock, at: plan && plan.at(clock), picture: plan && c.f[plan.at(clock)], level: lit, still, soft: !!soft, going, live: !!(turned && turned.on) }, pics && { have: pics.have.size, of: c.count, scale: pics.scale, bytes: Math.round(pics.size[0] * pics.size[1] * 3.5) * c.count, state: pics.state, feed: pics.feed ? pics.feed.kind : null, behind: pics.behind }),
  };
  function teardown() {
    dead = true;
    cancelAnimationFrame(raf);
    for (const t of [softly, tapTimer, backTimer]) clearTimeout(t);
    ro.disconnect(); io.disconnect();
    if (turned) { turned.fig.destroy(); turned = null; }
    empty();
    live.delete(self);
    done(self);
    el.remove();
    canvas.width = canvas.height = 0; // (its memory goes now, not when it's next tidied up)
  }

  /* -- its size, and pictures to match */
  function gather() {
    const need = clamp(H / (view[3] * man.h), 0.25, 1), s = Math.max(0.5, need); // (a small box draws from bigger ones)
    if (pics && pics.wanted >= s * 0.87 && pics.wanted <= s * 1.8 && (pics.only != null) === still) return;
    const p = new Pictures(c, s, need < 0.45, still ? c.f[c.pi] : null, unplayable);
    p.onPut = () => { if (!shown || shown === soft) kick(true); else kick(); };
    if (!pics) pics = p; else { if (next) next.destroy(); next = p; pics.halt(); }
    p.start();
  }
  // If the clip's first picture takes a moment, the small still a list shows holds its place.
  function hold() {
    bitmapOf(still ? c.p : c.r).then((b) => {
      if (!dead && !ready && view) { soft = keep(b, c.box, Math.round(c.box[2] * man.sw), Math.round(c.box[3] * man.sh), man.sw * 2, man.sh * 1.5); if (!open.size) rest(); kick(true); }
      b.close();
    }).catch(() => {});
  }
  function resize() {
    // (As sharp as the screen, and no sharper than the pictures.)
    const d = Math.max(1, Math.min(G.devicePixelRatio || 1, 3, man ? man.h / Math.max(1, el.clientHeight) : 1)), w = Math.max(1, Math.round(el.clientWidth * d)), h = Math.max(1, Math.round(el.clientHeight * d));
    if (!c || (w === W && h === H)) return;
    W = w; H = h; canvas.width = w; canvas.height = h; shown = null; blank = true;
    if (w < 8 || h < 8) return;
    view = viewOf(c.box, W, H);
    look = lookOf(o, man.base, behind(el));
    gather();
    render(); // (a resized canvas is blank until it's drawn: now, before the page is painted)
    kick();
  }
  const ro = new ResizeObserver(resize), io = new IntersectionObserver((es) => { visible = es[es.length - 1].isIntersecting; if (visible) kick(); });
  ro.observe(el); io.observe(el);

  function render() {
    if (dead || !view || !pics || W < 8 || H < 8) return false;
    const at = still ? c.pi : plan.at(clock);
    // (Pictures of another size take over once they have this one.)
    if (next && next.get(at) && (next.behind === 0 || !pics.get(at))) { pics.destroy(); pics = next; next = null; }
    const p = pics.get(at) || soft;
    if (!p) return false;
    // (Its pictures decoded again in the middle of a rep: what it last showed stays till that one's in.)
    if (!going && !blank && p !== soft && pics.behind) return false;
    if (p !== soft && soft) { drop(soft); soft = null; }
    lit = still ? 0.78 : level == null ? glowFor(phaseAt(move, clock), 0) : level;
    if (!draw(ctx, W, H, p, view, { look, level: lit, flip: !!o.mirrored })) { if (pics) fail('draw'); return false; } // (none left: the GPU's gone, and they're on their way again)
    shown = p; drawn = now(); blank = false;
    if (!ready) {
      ready = true;
      el.dataset.ready = '1';
      if (o.onReady) Promise.resolve().then(() => { if (!dead) o.onReady(ctl); });
    }
    return true;
  }

  /* -- the clock */
  const phase = (p) => {
    const k = `${p.ph}:${p.i}`;
    if (k === lastPh) return;
    lastPh = k;
    if (typeof ctl.onPhase === 'function') { try { ctl.onPhase(p); } catch (e) { /* the app's own trouble */ } }
  };
  function tick(t) {
    raf = 0;
    if (dead || !c) return;
    if (!visible || !el.isConnected || document.hidden) { last = 0; for (const p of [pics, next]) if (p) p.halt(); if (pics && pics.state !== 'whole') { going = false; begun = 0; } return; }
    if (view && !pics) { if (!use(self)) { fail('lost'); return; } gather(); }
    // A sheet being dragged or settling gets every frame: the figure holds its pose until it's done.
    // (A mark left on longer than a second and a half is stale.)
    if (!sheetMoving()) markSince = 0;
    else if (t - (markSince = markSince || t) < 1500) { last = t; kick(); return; }
    const dt = last ? Math.min(100, t - last) : 0, off = !!(turned && turned.on), moving = playing && !still && !off && !!pics;
    last = t;
    if (pics && !off) (next || pics).start(); // (again, if it was stopped halfway)
    let fresh = !shown || (!moving && !!pics && pics.behind > 0);
    if (moving) {
      if (!begun) begun = t;
      // It waits in its starting pose until the pictures are far enough ahead to stay there, so a rep is
      // never short of one. (Eight seconds at most.)
      if (ready && !going && (pics.enough(plan, clock, tl.total) || t - begun > 8000)) { going = true; warm3d(); }
      if (going) clock += dt;
      const ph = phaseAt(move, clock), g = glowFor(ph, t), is = pics.have.get(c.f[plan.at(clock)]);
      level = level == null ? g : level + (g - level) * clamp(dt / 140, 0, 1);
      phase(ph);
      fresh = fresh || is !== shown || (going && t - drawn >= 32);
    }
    if (fresh) render();
    if (moving) kick();
  }
  function kick(again) { if (again === true) shown = null; if (!raf && !dead) raf = requestAnimationFrame(tick); }

  /* -- turning it: the live 3D figure takes over, and gives back */
  let turned = null; // { fig, on: it's the one showing, pin: and stays (Side and Front) }
  let press = null; // the finger on it: { id, x0, y0, x, y, moved, up }
  let asking = null, tapTimer = 0, backTimer = 0, lastTap = 0, swallow = false;
  const fade = (x, a, b, ms) => (x.animate ? x.animate([{ opacity: a }, { opacity: b }], { duration: ms, easing: 'ease-out' }).finished.catch(() => {}) : Promise.resolve());
  // pin: the view to hold it in ('side', 'front'); none for a drag.
  function turn(pin) {
    asking = { pin };
    if (turned) { if (turned.on) { clearTimeout(backTimer); turned.pin = !!pin; if (pin) turned.fig.setView(pin); } return; }
    GH.lazy('figure3d').catch(() => null).then((f) => {
      if (dead || turned || !c || !asking || !f || !f.supported()) return;
      const me = (turned = { fig: null, on: false, pin: !!pin });
      me.fig = f.mount(el, move, Object.assign({}, o, { cam: pin || !c.cam ? null : camera(), onReady: () => over(me), onFallback: () => { if (turned === me) { turned = null; canvas.style.opacity = ''; delete el.dataset.live; if (me.on) kick(true); } } }));
      me.fig.el.style.cssText += ';position:absolute;inset:0;opacity:0';
      me.fig.onPhase = (p) => { if (me.on) phase(p); };
    });
  }
  const camera = () => { const [az, pitch, x, y, z, D] = c.cam; return { az, el: pitch, at: [x, y, z], D, fov: man.fov, aspect: man.w / man.h, view: () => view }; };
  function over(me) {
    if (dead || turned !== me || !asking) return;
    const { fig } = me, { pin } = asking, p = press;
    fig.seek(clock);
    if (pin) fig.setView(pin, true);
    if (playing && !still) fig.play(); else fig.pause();
    me.on = true;
    el.dataset.live = '1';
    fig.el.style.opacity = '';
    // The finger that's turning it is the live figure's from here, as if it had been all along.
    if (p && !pin) {
      const say = (type, x, y) => fig.el.dispatchEvent(new PointerEvent(type, { pointerId: p.id, clientX: x, clientY: y }));
      say('pointerdown', p.x0, p.y0); say('pointermove', p.x, p.y);
      if (p.up) { say('pointerup', p.x, p.y); press = null; }
    }
    if (!pin && !press) soon(BACK);
    for (const x of [pics, next]) if (x) x.halt();
    // (It comes in over the clip, which goes only once it's all there: never a moment with neither.)
    fade(fig.el, 0, 1, 140).then(() => (me.on && turned === me ? fade(canvas, 1, 0, 90) : null)).then(() => { if (me.on && turned === me) canvas.style.opacity = '0'; });
  }
  function soon(ms) { clearTimeout(backTimer); backTimer = setTimeout(back, ms); }
  function back() {
    const me = turned;
    asking = null;
    clearTimeout(backTimer);
    if (dead || !me || !me.on) return;
    clock = me.fig.time(); level = null; last = 0;
    me.on = false;
    delete el.dataset.live;
    for (const a of canvas.getAnimations ? canvas.getAnimations() : []) a.cancel();
    canvas.style.opacity = '';
    shown = null;
    render();
    fade(me.fig.el, 1, 0, 220).then(() => { me.fig.destroy(); if (turned === me) turned = null; });
    kick();
  }
  const swipe = () => Math.abs(press.x - press.x0) > 6 && Math.abs(press.x - press.x0) > Math.abs(press.y - press.y0);
  el.addEventListener('pointerdown', (e) => {
    if (press && !press.up) return;
    press = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, moved: false, up: false };
    swallow = false;
    clearTimeout(backTimer);
    if (c && GH.lazy) GH.lazy('figure3d').catch(() => {}); // (read in by the time it's dragged)
  });
  el.addEventListener('pointermove', (e) => {
    if (!press || press.up || press.id !== e.pointerId) return;
    press.x = e.clientX; press.y = e.clientY;
    if (press.moved) return;
    if (turned && turned.on) press.moved = Math.abs(press.x - press.x0) + Math.abs(press.y - press.y0) > 6;
    else if (c && swipe()) { press.moved = true; try { el.setPointerCapture(e.pointerId); } catch (err) { /* let go already */ } turn(); }
  });
  const up = (e) => {
    if (!press || press.up || press.id !== e.pointerId) return;
    const { moved } = press, on = turned && turned.on;
    swallow = moved || !!on; // neither a drag nor a tap on the live figure is a tap on the card
    if (!on) { if (moved && asking) press.up = true; else press = null; return; } // (still on its way: over() passes the drag on)
    press = null;
    const t = now(), twice = !moved && t - lastTap < 320;
    lastTap = moved || twice ? 0 : t;
    clearTimeout(tapTimer);
    if (turned.pin) return;
    if (twice) { back(); return; }
    soon(BACK);
    if (!moved && e.type === 'pointerup') tapTimer = setTimeout(() => { if (el.parentElement) el.parentElement.click(); }, 330); // just the one tap: it's the card's
  };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('click', (e) => { if (swallow) { swallow = false; e.stopPropagation(); e.preventDefault(); } }, true);

  const ctl = {
    el, duration: tl.total, onPhase: null,
    // (now: even with reduced motion, because its Play button was pressed.)
    play(anyway) {
      if (anyway === true && still) { still = false; shown = null; if (view) gather(); }
      if (!playing) { playing = true; lastPh = null; }
      if (turned && turned.on && !still) turned.fig.play();
      kick();
    },
    pause() {
      playing = false;
      if (turned && turned.on) turned.fig.pause();
      kick(true);
    },
    playOnce() {},
    wake() { kick(); },
    setView(name) {
      if (name === 'side' || name === 'front') turn(name);
      else if (turned && turned.on) { turned.fig.setView('three-quarter'); turned.pin = false; soon(820); } else asking = null;
    },
    phase: () => phaseAt(move, clock),
    time: () => (turned && turned.on ? turned.fig.time() : clock),
    seek(t) { if (still) return; clock = t; level = null; if (turned && turned.on) turned.fig.seek(t); else kick(true); },
    destroy() { if (!dead) teardown(); },
    _stats: () => self.stats(),
  };

  if (!hooked) { hooked = true; document.addEventListener('visibilitychange', () => { if (!document.hidden) for (const x of live) x.kick(); }); }
  live.add(self);
  load().then(() => {
    if (dead) return;
    c = clipOf(move); plan = c && planOf(move, c);
    if (!plan || !use(self)) { fail(plan ? 'unsupported' : 'no clip'); return; }
    resize();
    softly = setTimeout(hold, 200);
  });
  return ctl;
}

/* ---------------------------------------------------------------- stills */
// A move's still as a picture (WebP), on nothing, in the look asked for: a promise of its Blob, or null if
// the move has no clip. o: { crop } a square that many pixels across around him, or { width, height } as
// a figure's box shows it; { t } the moment of the rep that's wanted (the nearer of the two stills), else
// the pose the move is known by; and the look (dark, skin, shirt, mirrored). The picture's decoded in the
// background; when(fn) picks the moment for the rest, a few milliseconds of the page's own time.
function still(move, o, when) {
  const c = clipOf(move), plan = c && planOf(move, c);
  if (!plan) return null;
  let peak = true;
  if (o.t != null) { const f = c.f[plan.at(o.t)]; if (f !== c.f[c.pi]) { const d = (i) => Math.min(Math.abs(plan.at(o.t) - i), plan.n - Math.abs(plan.at(o.t) - i)); peak = f !== c.f[0] && d(c.pi) < d(0); } }
  const box = peak ? c.pb : c.rb, W = o.crop || o.width, H = o.crop || o.height, token = { lost() { this.gone = true; } };
  const side = Math.max(box[2] * man.w, box[3] * man.h) * 1.1;
  const view = o.crop ? [box[0] + box[2] / 2 - side / man.w / 2, box[1] + box[3] / 2 - side / man.h / 2, side / man.w, side / man.h] : viewOf(c.box, W, H);
  return bitmapOf(peak ? c.p : c.r).then((b) => (when ? new Promise((r) => when(() => r(b))) : b)).then((b) => {
    let p = null;
    try {
      if (!use(token)) return null;
      p = keep(b, c.box, Math.round(c.box[2] * man.sw), Math.round(c.box[3] * man.sh), man.sw * 2, man.sh * 1.5, true);
      const cv = document.createElement('canvas');
      cv.width = W; cv.height = H;
      if (!p || !draw(cv.getContext('2d'), W, H, p, view, { look: lookOf(o, man.base), level: o.t == null || peak ? 0.95 : glowFor(phaseAt(move, o.t), 0), flip: !!o.mirrored })) return null;
      return new Promise((r) => { cv.toBlob(r, 'image/webp', 0.9); });
    } finally { b.close(); if (p) drop(p); if (!open.size) rest(); done(token); }
  });
}

GH.figclip = {
  load, mount, still, supported: gpu, between,
  // Whether a move has a clip: undefined until the list of them is in.
  has: (move) => (man ? !!(clipOf(move) && planOf(move, clipOf(move))) : undefined),
  // The files of the first few different moves of these, which come next, so each starts at once when its
  // turn comes. Returns the moves. (Once the list of clips is in.)
  ahead(moves) {
    const list = new Set();
    for (const m of moves) { const c = clipOf(m); if (c && list.size < 3) list.add(c); }
    for (const c of list) fileOf(c.c).catch(() => {});
    return moves;
  },
  // Tests: what's held and running.
  _stats: () => Object.assign({ clips: [...live].map((x) => x.stats()), decoders: open.size, waiting: waiting.length, files: files.size }, _look.stats()),
  _look, _plan: (move) => { const c = clipOf(move); return c && planOf(move, c); }, _noCodec: (k) => noCodecs.add(k), _quiet: (ms) => { quiet = ms; }, _man: () => man,
};
