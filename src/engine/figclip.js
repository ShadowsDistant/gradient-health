/* The rendered exercise clips (media/figure, tools/blender): GH.figclip, a lazy chunk. mount() has the
 * same controls as the live 3D figure (figure3d.js) and the flat one (pose.js), so the player puts
 * either in its box (figure() in src/ui/player.js).
 *
 * How a clip plays. Each distinct picture of the rep is decoded once and kept on the GPU (figlook.js),
 * and the move's own clock picks which one shows, so each phase takes exactly as long as the move says:
 * push_slow plays push_up's clip at its own tempo, a half rep plays part of a step and back. No video is
 * ever seeked, sped up or looped. Once every picture is in, the decoder closes. A rep too long to keep
 * whole keeps the next few pictures instead, and its decoder runs on ahead of the clock.
 *
 * Dragging on it mounts the live 3D figure on top at the same moment of the rep and hands it the finger;
 * left alone for a few seconds, or tapped twice, it gives way to the clip again.
 *
 * Everything about the files (sizes, codec, steps, cameras) is in media/figure/manifest.json
 * (scripts/figure-manifest.mjs).
 */
import { demux } from './mp4.js';
import { supported as gpu, use, done, keep, drop, draw, alive, lookOf, _look } from './figlook.js';
import { phaseAt, glowFor } from './phase.js';
import { hashOf } from './source.js';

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
      for (const c of Object.values(m.clips)) c.f = c.f.match(/../g).map((x) => parseInt(x, 36));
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

/* ---------------------------------------------------------------- which picture, when */
const ease = (u) => 0.5 - 0.5 * Math.cos(Math.PI * u), uneased = (s) => Math.acos(clamp(1 - 2 * s, -1, 1)) / Math.PI;
// How far from pose a to pose b a pose is (0..1), or null if it isn't on the way. 'a~b~0.5' is halfway.
function along(pose, a, b) {
  if (pose === a) return 0;
  if (pose === b) return 1;
  const [p, q, f] = pose.split('~');
  return p === a && q === b ? Number(f) : p === b && q === a ? 1 - Number(f) : null;
}
// How a move's rep runs through its clip's pictures: for each of its steps, the clip's step that goes
// the same way, or part of it, or one that goes the other way, backwards. null: the clip can't show it.
// at(t): which of the clip's pictures shows t ms in (one past its last is its first). straight: they come
// in the clip's own order.
function planOf(move, c) {
  const tl = move.$tl || GH.pose.timeline(move), rep = move.rep, n = tl.steps.length;
  const starts = [], all = c.steps.reduce((a, s) => { starts.push(a); return a + s[1] + s[2]; }, 0);
  const from = (list, i) => list[(i - 1 + list.length) % list.length];
  const steps = [];
  for (let i = 0; i < n; i++) {
    const a = from(rep, i).to, b = rep[i].to;
    let best = null;
    c.steps.forEach((s, j) => {
      const A = from(c.steps, j)[0], p = along(a, A, s[0]), q = A === s[0] && p === 0 && a === b ? 1 : along(b, A, s[0]);
      if (p == null || q == null) return;
      const score = (j === i ? 4 : 0) + (q > p ? 2 : 0) + Math.abs(q - p);
      if (!best || score > best.score) best = { score, p, q, at: starts[j], nf: s[1], nh: s[2], same: j === i && p === 0 && q === 1 };
    });
    if (!best) return null;
    steps.push(best);
  }
  const at = (t) => {
    let r = ((t % tl.total) + tl.total) % tl.total;
    for (let i = 0; i < n; i++) {
      const s = tl.steps[i], k = steps[i];
      if (r < s.ms) { const u = r / s.ms; return k.at + Math.round((k.p === 0 && k.q === 1 ? u : uneased(k.p + (k.q - k.p) * ease(u))) * k.nf); }
      r -= s.ms;
      // (A hold's pictures are all one: they only count so what comes after it is ready in time.)
      if (r < s.hold) return k.at + Math.round(uneased(k.q) * k.nf) + (k.same ? Math.min(Math.max(0, k.nh - 1), Math.floor((r * man.fps) / 1000)) : 0);
      r -= s.hold;
    }
    return 0;
  };
  return { at, total: tl.total, n: all, straight: n === c.steps.length && steps.every((s) => s.same) };
}

/* ---------------------------------------------------------------- decoding */
// At most two at once (the workout's, and a sheet's over it): a third waits for one to close.
const open = new Set(), waiting = [];
function whenFree(fn) { if (open.size < 2) fn(); else waiting.push(fn); }
function closed(d) { open.delete(d); while (open.size < 2 && waiting.length) waiting.shift()(); }
const noCodecs = new Set(); // codecs WebCodecs turned down here

// A clip's pictures with WebCodecs, in the order they're shown, round and round for as long as it's
// asked to. frame(at, picture): at counts on from lap to lap. upTo(at): go on until then.
function byCodec(info, bytes, { frame, end, fail }) {
  const n = info.n, us = 1e6 / man.fps;
  let dec = null, fed = 0, got = 0, want = 0, shut = false;
  const me = { kind: 'codec', upTo(at) { want = at; pump(); }, close() { if (shut) return; shut = true; if (dec && dec.state !== 'closed') dec.close(); closed(me); } };
  const quit = (e) => { if (!shut) { me.close(); fail(e); } };
  function pump() {
    if (shut || !dec) return;
    while (fed < want && fed - got < 16 && dec.decodeQueueSize < 8) {
      const s = info.samples[fed % n], lap = Math.floor(fed / n);
      fed++;
      dec.decode(new EncodedVideoChunk({ type: s.key ? 'key' : 'delta', timestamp: Math.round((lap * n + s.i) * us), data: bytes.subarray(s.at, s.at + s.size) }));
    }
    if (end && fed === n && want === n) { want = -1; dec.flush().then(() => { if (!shut) { me.close(); end(); } }, quit); }
  }
  whenFree(() => {
    if (shut) return;
    open.add(me);
    try {
      dec = new VideoDecoder({ output: (f) => { got++; try { if (!shut) frame(Math.round(f.timestamp / us), f); } catch (e) { quit(e); } finally { f.close(); } pump(); }, error: quit });
      if ('ondequeue' in dec) dec.ondequeue = pump;
      dec.configure({ codec: info.codec, codedWidth: info.w, codedHeight: info.h, ...(info.desc && { description: info.desc }) });
      pump();
    } catch (e) { quit(e); }
  });
  return me;
}
// The same with a <video>, where WebCodecs can't: it's played through out of sight and each picture
// taken as it comes up. One it skipped is caught on the next time round (three at most).
function byVideo(info, bytes, { frame, end, fail, whole }) {
  const v = document.createElement('video'), url = URL.createObjectURL(new Blob([bytes], { type: 'video/mp4' }));
  let shut = false, rounds = 0, got = 0;
  const me = { kind: 'video', upTo() {}, close() { if (shut) return; shut = true; v.onerror = v.onended = null; v.pause(); v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url); closed(me); } };
  const quit = (e) => { if (!shut) { me.close(); fail(e); } };
  if (!v.requestVideoFrameCallback) { Promise.resolve().then(() => quit(new Error('no video frames here'))); return me; }
  const each = (t, meta) => {
    if (shut) return;
    got++;
    try { frame(Math.round(meta.mediaTime * man.fps), v); } catch (e) { quit(e); return; }
    v.requestVideoFrameCallback(each);
  };
  v.muted = true; v.playsInline = true; v.preload = 'auto';
  v.onerror = () => quit(v.error || new Error('video'));
  v.onended = () => {
    if (!got) quit(new Error('no pictures'));
    else if (whole() || ++rounds >= 3) { me.close(); end(); } else { v.currentTime = 0; v.play().catch(quit); }
  };
  whenFree(() => { if (shut) return; open.add(me); v.src = url; v.requestVideoFrameCallback(each); v.play().catch(quit); });
  return me;
}

/* ---------------------------------------------------------------- the pictures of one clip */
const ROOM = (navigator.deviceMemory && navigator.deviceMemory < 4 ? 40 : 80) * 1e6; // bytes on the GPU
const AHEAD = 16; // pictures kept when they can't all be
// scale: how big the pictures are kept, of their own size. get(at): the picture at that place, or the
// one before it that's here. Closes its decoder by itself.
class Pictures {
  constructor(c, scale, straight, small, onFail) {
    this.c = c; this.wanted = scale; this.small = small; this.onFail = onFail; this.have = new Map(); this.feed = null; this.state = 'idle'; this.dead = false; this.at = 0; this.behind = 0; this.lap = 0;
    this.count = new Set(c.f).size;
    const px = c.box[2] * man.w * c.box[3] * man.h * 3.5;
    const fits = Math.sqrt(ROOM / (px * scale * scale * this.count));
    this.ring = fits < 0.8 && straight;
    this.scale = this.ring ? scale : scale * Math.min(1, fits);
    this.size = [Math.max(2, Math.round(c.box[2] * man.w * this.scale)), Math.max(2, Math.round(c.box[3] * man.h * this.scale))];
  }

  take(src) { const p = keep(src, this.c.box, this.size[0], this.size[1], man.w * 2, man.h * 1.5, this.small); if (!p) throw new Error('no GPU'); return p; }

  // The rest pose's still is the first picture, so there's one before any decoder starts.
  first(bitmap) { if (!this.have.has(this.c.f[0])) this.have.set(this.c.f[0], { p: this.take(bitmap), last: 0 }); }

  start(at = 0) {
    if (this.state !== 'idle' || this.dead) return;
    this.state = 'loading';
    this.at = at;
    fileOf(this.c.c).then((buf) => { if (!this.dead && this.state === 'loading' && !this.feed) this.open(new Uint8Array(buf)); }).catch((e) => this.fail(e));
  }

  open(bytes) {
    const info = (this.c.info = this.c.info || demux(bytes)), n = info.n;
    const o = {
      frame: (at, src) => this.put(at, src),
      end: this.ring ? null : () => { this.feed = null; this.state = 'whole'; }, // (all it has)
      fail: (e) => {
        const was = this.feed;
        this.feed = null;
        if (this.dead) return;
        // (A phone can take a decoder back while the app's in the background: it's opened again after.)
        if (document.hidden) { this.state = 'idle'; return; }
        if (was && was.kind === 'video') { this.fail(e); return; }
        report(e); noCodecs.add(info.codec); this.ring = false;
        this.open(bytes);
      },
      whole: () => this.have.size >= this.count,
    };
    // (A ring begins at the lap it's in, from the clip's one key picture, and catches up.)
    this.lap = Math.floor(this.at / n);
    this.feed = typeof VideoDecoder === 'function' && !noCodecs.has(info.codec) ? byCodec(info, bytes, o) : byVideo(info, bytes, o);
    this.go();
  }

  go() { if (this.feed) this.feed.upTo(this.ring ? this.at - this.lap * this.c.f.length + AHEAD + 8 : this.c.f.length); }

  put(i, src) {
    if (this.dead) return;
    const at = i + (this.ring ? this.lap * this.c.f.length : 0), f = this.c.f[i % this.c.f.length], was = this.have.get(f);
    if (was) { was.last = Math.max(was.last, at); return; }
    if (this.ring && at < this.at - 1) return; // catching up
    this.have.set(f, { p: this.take(src), last: at });
    if (!this.ring && this.have.size >= this.count) { this.state = 'whole'; this.feed.close(); this.feed = null; } // every one's in
    if (this.ring && this.have.size > AHEAD + 2) {
      let old = null;
      for (const [k, v] of this.have) if (v.last < this.at - 1 && (!old || v.last < old[1].last)) old = [k, v];
      if (old) { this.have.delete(old[0]); drop(old[1].p); }
    }
  }

  // The picture for a place (counting on from lap to lap), moving the decoder along.
  get(at) {
    const n = this.c.f.length;
    this.at = at;
    if (this.ring) this.go();
    for (let k = 0; k < n; k++) {
      const x = this.have.get(this.c.f[(((at - k) % n) + n) % n]);
      if (x) { this.behind = k; return x.p; }
    }
    return null;
  }

  // Stops decoding for now: a ring's while nothing plays, or (all) whatever's still coming.
  halt(all) { if ((all || this.ring) && this.state === 'loading') { if (this.feed) this.feed.close(); this.feed = null; this.state = 'idle'; } }

  fail(e) { if (this.dead) return; report(e); this.onFail(e); }

  destroy() {
    this.dead = true;
    if (this.feed) { this.feed.close(); this.feed = null; }
    for (const x of this.have.values()) drop(x.p);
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

// The pose a move is known by, as a moment of its rep.
function keyTime(move, tl) {
  const key = move.key || move.rep[0].to;
  let t = 0;
  for (let i = 0; i < tl.steps.length; i++) { t += tl.steps[i].ms; if (move.rep[i].to === key) return t % tl.total; t += tl.steps[i].hold; }
  return 0;
}
// The live figure's shaders, a while after the first clip plays and in a quiet moment, so a drag later
// doesn't wait for them.
let warmed = false;
function warm3d() {
  if (warmed) return;
  warmed = true;
  const U = GH.ui || {}, idle = (fn) => (G.requestIdleCallback ? requestIdleCallback(fn, { timeout: 4000 }) : setTimeout(fn, 60)), calm = (fn) => (U.whenCalm ? U.whenCalm(() => idle(fn)) : idle(fn));
  if (!(navigator.deviceMemory < 3)) setTimeout(() => calm(() => GH.lazy('figure3d').then((f) => f && f.supported() && f.preload({ when: calm }), () => {})), 3000);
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
  let c = null, plan = null, pics = null, next = null, key = null, look = null, view = null; // next: pictures of another size, on their way
  let dead = false, ready = false, playing = false, still = !!o.reducedMotion, visible = true, raf = 0, W = 0, H = 0;
  let clock = still ? keyTime(move, tl) : 0, last = 0, drawn = 0, begun = 0, slow = 0, level = null, shown = null, lastPh = null, markSince = 0, rest = 0;

  const fail = (reason) => {
    if (dead) return;
    const hidden = document.hidden;
    teardown();
    if (o.onFallback) Promise.resolve().then(() => o.onFallback(ctl, { reason, hidden }));
  };
  const lost = () => fail('decode');
  const self = {
    lost: () => fail('lost'), kick,
    stats: () => Object.assign({ name: c && c.n, clock, at: plan && place(), picture: plan && c.f[place() % plan.n], level, still, live: !!(turned && turned.on) }, pics && { have: pics.have.size, of: pics.count, ring: pics.ring, scale: pics.scale, state: pics.state, feed: pics.feed ? pics.feed.kind : null, behind: pics.behind }),
  };
  function teardown() {
    dead = true;
    cancelAnimationFrame(raf);
    for (const t of [rest, tapTimer, backTimer]) clearTimeout(t);
    ro.disconnect(); io.disconnect();
    if (turned) { turned.fig.destroy(); turned = null; }
    for (const p of [pics, next]) if (p) p.destroy();
    if (key) drop(key);
    pics = next = key = null;
    live.delete(self);
    done(self);
    el.remove();
  }

  /* -- its size, and pictures to match */
  function gather() {
    const need = clamp(H / (view[3] * man.h), 0.25, 1), s = Math.max(0.5, need); // (a small box draws from bigger ones)
    if (pics && pics.wanted >= s * 0.87 && pics.wanted <= s * 1.8) return;
    const p = new Pictures(c, s, plan.straight, need < 0.45, lost);
    if (!pics) pics = p; else { if (next) next.destroy(); next = p; pics.halt(true); }
    // The rest pose's still is its first picture, so there's one before any decoder starts.
    bitmapOf(c.r).then((b) => { if (!p.dead) { p.first(b); kick(true); } b.close(); }).catch(() => p.start(place()));
  }
  function resize() {
    const d = Math.min(G.devicePixelRatio || 1, 2), w = Math.max(1, Math.round(el.clientWidth * d)), h = Math.max(1, Math.round(el.clientHeight * d));
    if (!c || (w === W && h === H)) return;
    W = w; H = h; canvas.width = w; canvas.height = h; shown = null;
    if (w < 8 || h < 8) return;
    view = viewOf(c.box, W, H);
    look = lookOf(o, man.base, behind(el));
    gather();
    render(); // (a resized canvas is blank until it's drawn: now, before the page is painted)
    kick();
  }
  const ro = new ResizeObserver(resize), io = new IntersectionObserver((es) => { visible = es[es.length - 1].isIntersecting; if (visible) kick(); });
  ro.observe(el); io.observe(el);

  // Where the clock is in the clip, counting on from rep to rep (a ring of pictures needs to know).
  const place = () => Math.floor(clock / plan.total) * plan.n + plan.at(clock);
  function render() {
    if (dead || !view || W < 8 || H < 8) return false;
    let p = still ? key : null;
    if (!p) {
      const at = place();
      // (Pictures of another size take over once they have this one.)
      if (next && next.get(at) && (next.behind === 0 || !pics.get(at))) { pics.destroy(); pics = next; next = null; }
      p = pics.get(at);
    }
    if (!p) return false;
    if (!alive(p)) { fail('lost'); return false; }
    if (!draw(ctx, W, H, p, view, { look, level: still ? 0.78 : level == null ? glowFor(phaseAt(move, clock), 0) : level, flip: !!o.mirrored })) { fail('draw'); return false; }
    shown = p; drawn = now();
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
    if (!visible || !el.isConnected || document.hidden) { last = 0; for (const p of [pics, next]) if (p) p.halt(); return; }
    // A sheet being dragged or settling gets every frame: the figure holds its pose until it's done.
    // (A mark left on longer than a second and a half is stale.)
    if (!sheetMoving()) markSince = 0;
    else if (t - (markSince = markSince || t) < 1500) { last = t; kick(); return; }
    const dt = last ? Math.min(100, t - last) : 0, moving = playing && !still && !(turned && turned.on) && !!pics;
    last = t;
    let fresh = !shown;
    if (moving) {
      if (!begun) { begun = t; warm3d(); }
      const p0 = next || pics;
      p0.start(place());
      // The first rep starts once a few pictures are ahead of it, or it's waited long enough.
      if (ready && (clock || pics.have.size > 3 || pics.have.size >= pics.count || t - begun > 500)) clock += dt;
      const ph = phaseAt(move, clock), g = glowFor(ph, t), at = place(), is = pics.have.get(c.f[at % plan.n]);
      level = level == null ? g : level + (g - level) * clamp(dt / 140, 0, 1);
      phase(ph);
      fresh = fresh || !is || is.p !== shown || t - drawn >= 32;
      // A decoder that can't keep up with a rep too long to keep: every picture once instead, smaller.
      slow = p0.ring && p0.behind > 8 ? slow + dt : 0;
      if (slow > 1500) { slow = 0; if (next) next.destroy(); pics.halt(true); next = new Pictures(c, pics.wanted, false, pics.small, lost); }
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
      if (dead || turned || !asking || !f || !f.supported()) return;
      const me = (turned = { fig: null, on: false, pin: !!pin });
      me.fig = f.mount(el, move, Object.assign({}, o, { cam: c && c.cam, sway: false, onReady: () => over(me), onFallback: () => { if (turned === me) { turned = null; canvas.style.opacity = ''; delete el.dataset.live; if (me.on) kick(true); } } }));
      me.fig.el.style.cssText += ';position:absolute;inset:0;opacity:0';
      me.fig.onPhase = (p) => { if (me.on) phase(p); };
    });
  }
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
    fade(fig.el, 0, 1, 120);
    fade(canvas, 1, 0, 180).then(() => { if (me.on && turned === me) canvas.style.opacity = '0'; });
  }
  function soon(ms) { clearTimeout(backTimer); backTimer = setTimeout(back, ms, 0); }
  function back(tries) {
    const me = turned;
    asking = null;
    if (dead || !me || !me.on) return;
    clock = me.fig.time(); level = null; last = 0;
    // (Pictures that come as they're needed are caught up with first.)
    if (playing && !still && pics) { pics.start(place()); pics.get(place()); if (pics.behind > 1 && tries < 30) { backTimer = setTimeout(back, 60, tries + 1); return; } }
    me.on = false;
    delete el.dataset.live;
    canvas.style.opacity = '';
    shown = null;
    render();
    fade(canvas, 0, 1, 180);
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
    if (twice) { back(0); return; }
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
      if (anyway === true) { still = false; shown = null; }
      if (!playing) { playing = true; lastPh = null; }
      clearTimeout(rest);
      if (turned && turned.on && !still) turned.fig.play();
      kick();
    },
    pause() {
      playing = false;
      if (turned && turned.on) turned.fig.pause();
      clearTimeout(rest);
      rest = setTimeout(() => { for (const p of [pics, next]) if (p) p.halt(); }, 1500); // no decoder's left open over a long pause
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
    seek(t) { clock = t; level = null; if (turned && turned.on) turned.fig.seek(t); else kick(true); },
    destroy() { if (!dead) teardown(); },
    _stats: () => self.stats(),
  };

  if (!hooked) { hooked = true; document.addEventListener('visibilitychange', () => { if (!document.hidden) for (const x of live) x.kick(); }); }
  live.add(self);
  load().then(() => {
    if (dead) return;
    c = clipOf(move); plan = c && planOf(move, c);
    if (!plan || !use(self)) { fail(plan ? 'unsupported' : 'no clip'); return; }
    if (still) bitmapOf(c.p).then((b) => { if (!dead) { key = keep(b, c.box, Math.round(c.box[2] * man.w), Math.round(c.box[3] * man.h), man.w * 2, man.h * 1.5, true); kick(true); } b.close(); }).catch(() => fail('decode'));
    resize();
  });
  return ctl;
}

/* ---------------------------------------------------------------- stills */
// A move's still as a picture (WebP), on nothing, in the look asked for: a promise of its Blob, or null if
// the move has no clip. o: { crop } a square that many pixels across around him, or { width, height } as
// a figure's box shows it; { t } the moment of the rep that's wanted (the nearer of the two stills), else
// the pose the move is known by; and the look (dark, skin, shirt, mirrored).
function still(move, o) {
  const c = clipOf(move), plan = c && planOf(move, c);
  if (!plan) return null;
  let peak = true;
  if (o.t != null) { const f = c.f[plan.at(o.t) % plan.n]; if (f !== c.f[c.pi]) { const d = (i) => Math.min(Math.abs(plan.at(o.t) - i), plan.n - Math.abs(plan.at(o.t) - i)); peak = f !== c.f[0] && d(c.pi) < d(0); } }
  const box = peak ? c.pb : c.rb, W = o.crop || o.width, H = o.crop || o.height, token = { lost() { this.gone = true; } };
  const side = Math.max(box[2] * man.w, box[3] * man.h) * 1.1;
  const view = o.crop ? [box[0] + box[2] / 2 - side / man.w / 2, box[1] + box[3] / 2 - side / man.h / 2, side / man.w, side / man.h] : viewOf(c.box, W, H);
  return bitmapOf(peak ? c.p : c.r).then((b) => {
    let p = null;
    try {
      if (!use(token)) return null;
      const s = clamp((H / (view[3] * man.h)) * 1.5, 0.25, 1);
      p = keep(b, c.box, Math.round(c.box[2] * man.w * s), Math.round(c.box[3] * man.h * s), man.w * 2, man.h * 1.5, true);
      const cv = document.createElement('canvas');
      cv.width = W; cv.height = H;
      if (!p || !draw(cv.getContext('2d'), W, H, p, view, { look: lookOf(o, man.base), level: o.t == null || peak ? 0.95 : glowFor(phaseAt(move, o.t), 0), flip: !!o.mirrored })) return null;
      return new Promise((r) => { cv.toBlob(r, 'image/webp', 0.9); });
    } finally { b.close(); if (p) drop(p); done(token); }
  });
}

GH.figclip = {
  load, mount, still, supported: gpu,
  // Whether a move has a clip: undefined until the list of them is in.
  has: (move) => (man ? !!(clipOf(move) && planOf(move, clipOf(move))) : undefined),
  // The files of the first few different moves of these, which come next, so each starts at once when its
  // turn comes. Returns the moves. (Once the list of clips is in.)
  ahead(moves) {
    const list = new Set();
    for (const m of moves) { const c = clipOf(m); if (c && list.size < 3) list.add(c); }
    for (const c of list) for (const f of [c.r, c.c]) fileOf(f).catch(() => {});
    return moves;
  },
  // Tests: what's held and running.
  _stats: () => Object.assign({ clips: [...live].map((x) => x.stats()), decoders: open.size, waiting: waiting.length, files: files.size }, _look.stats()),
  _look, _plan: (move) => { const c = clipOf(move); return c && planOf(move, c); }, _noCodec: (k) => noCodecs.add(k), _man: () => man,
};
