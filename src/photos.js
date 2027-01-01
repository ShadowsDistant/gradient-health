/* Progress photos (GH.photos): where they're kept, and what's known about each.
 *
 * A photo is two JPEGs, the picture (1080 x 1440 at most) and a small one for lists, and nothing
 * else. What's known about it is in its id: the day it shows, its pose and when it was added
 * ("20437f" + a time in base 36), so there's no list of photos to keep anywhere and none to fall out
 * of step with the files.
 *
 * Where they're kept:
 * - in the app, as files in its private folder that Android's backups leave out (PhotoStore.java,
 *   through AndroidBridge.photo*): storage that stays across updates and that nothing sweeps, which
 *   no other app can read;
 * - in a plain browser, in a database of this site's own ('gh-photos').
 * Never in the saved state (so not in a backup, Copy my data, or anything a coach is told, which are
 * all made from it), never in localStorage. They leave only as a picture the person shares or saves.
 * A chunk of its own with their page (GH.lazy('photos')).
 */
(function (G) {
  'use strict';
  const GH = G.GH || (G.GH = {});
  const bridge = () => G.AndroidBridge || null;

  const POSES = [['front', 'Front'], ['side', 'Side'], ['back', 'Back'], ['flex', 'Flexed arm']];
  const LETTER = { front: 'f', side: 's', back: 'b', flex: 'x' };
  const POSE_OF = { f: 'front', s: 'side', b: 'back', x: 'flex' };
  const ID = /^(\d{5})([fsbx])([0-9a-z]{6,12})$/;
  // The picture's longest sides, and the small one's: enough for a phone's screen and a 1080 px post.
  const SIZE = { w: 1080, h: 1440, thumb: 320, quality: 0.86, thumbQuality: 0.72 };
  // A weigh-in counts for a photo within 3 days of it, measurements within a week.
  const NEAR = { weight: 3, measure: 7 };
  const MIN_DAY = 10957; // 2000-01-01: a photo from the gallery can be an old one, not older than this
  const DB = 'gh-photos';

  const num = (v) => typeof v === 'number' && Number.isFinite(v);
  const poseName = (p) => (POSES.find(([k]) => k === p) || POSES[0])[1];

  /* ---------------------------------------------------------------- ids */
  function makeId(day, pose, at) {
    const d = Math.round(day);
    if (!num(day) || d < MIN_DAY || d > 99999 || !LETTER[pose]) return null;
    return `${String(d).padStart(5, '0')}${LETTER[pose]}${Math.max(0, Math.round(num(at) ? at : Date.now())).toString(36).padStart(8, '0').slice(-12)}`;
  }
  // { id, day, pose, at } or null for anything that isn't a photo's id.
  function parse(id) {
    const m = ID.exec(String(id || ''));
    if (!m) return null;
    return { id: m[0], day: Number(m[1]), pose: POSE_OF[m[2]], at: parseInt(m[3], 36) };
  }
  // By the day they show, then by when they were added: oldest first.
  const order = (a, b) => a.day - b.day || a.at - b.at || (a.id < b.id ? -1 : 1);
  const metas = (ids) => (Array.isArray(ids) ? ids : []).map(parse).filter(Boolean).sort(order);

  /* ---------------------------------------------------------------- bytes */
  async function toB64(blob) {
    const u8 = new Uint8Array(await blob.arrayBuffer());
    let s = '';
    for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    return G.btoa(s);
  }
  function fromB64(b64) {
    const bin = G.atob(String(b64));
    const u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return new G.Blob([u8], { type: 'image/jpeg' });
  }

  /* ---------------------------------------------------------------- where they're kept */
  // The app: files (PhotoStore.java). Each call answers at once; a failed one is false or ''.
  const files = {
    kind: 'app',
    list: async () => JSON.parse(bridge().photoList() || '[]'),
    put: async (id, full, thumb) => !!bridge().photoSave(id, await toB64(full), await toB64(thumb)),
    get: async (id, thumb) => { const s = bridge().photoRead(id, !!thumb); return s ? fromB64(s) : null; },
    del: async (id) => !!bridge().photoDelete(id),
    clear: async () => !!bridge().photoClear(),
  };
  // A browser: a database of its own, one record a photo ({ id, full, thumb }).
  let opened = null;
  function open() {
    if (!opened) {
      opened = new Promise((ok, no) => {
        const r = G.indexedDB.open(DB, 1);
        r.onupgradeneeded = () => { r.result.createObjectStore('photos', { keyPath: 'id' }); };
        r.onsuccess = () => { const d = r.result; d.onversionchange = () => { d.close(); opened = null; }; ok(d); };
        r.onerror = () => { opened = null; no(r.error); };
        r.onblocked = () => { opened = null; no(new Error('blocked')); };
      });
    }
    return opened;
  }
  const run = (mode, fn) => open().then((d) => new Promise((ok, no) => {
    const t = d.transaction('photos', mode);
    const req = fn(t.objectStore('photos'));
    t.oncomplete = () => ok(req ? req.result : undefined);
    t.onerror = t.onabort = () => no(t.error || new Error('aborted'));
  }));
  const base = {
    kind: 'browser',
    list: () => run('readonly', (s) => s.getAllKeys()),
    put: (id, full, thumb) => run('readwrite', (s) => s.put({ id, full, thumb })).then(() => true),
    get: (id, thumb) => run('readonly', (s) => s.get(id)).then((r) => (r ? (thumb ? r.thumb : r.full) || null : null)),
    del: (id) => run('readwrite', (s) => s.delete(id)).then(() => true),
    clear: () => run('readwrite', (s) => s.clear()).then(() => true),
  };
  function store() {
    const b = bridge();
    if (b && typeof b.photoSave === 'function' && typeof b.photoList === 'function') return files;
    return G.indexedDB ? base : null;
  }
  const can = () => !!store();

  /* ---------------------------------------------------------------- the photos */
  let known = null; // the list, once read: [{ id, day, pose, at }], oldest first
  let reading = null;
  // Every photo there is. fresh: read again, not the list from last time.
  function list(fresh) {
    if (known && !fresh) return Promise.resolve(known);
    if (reading) return reading;
    const s = store();
    if (!s) { known = []; return Promise.resolve(known); }
    const mine = reading = s.list().then((ids) => metas(ids), () => []).then((l) => { if (reading === mine) { reading = null; known = l; } return known || l; });
    return mine;
  }
  const now = () => known;
  // Adds one. o: { day, pose, full, thumb (Blobs), at? }. Resolves with what's known about it, or
  // null when it couldn't be kept.
  async function add(o) {
    const s = store();
    if (!s || !o || !o.full || !o.thumb) return null;
    const have = await list();
    let at = Math.round(num(o.at) ? o.at : Date.now());
    let id = makeId(o.day, o.pose, at);
    while (id && have.some((x) => x.id === id)) id = makeId(o.day, o.pose, ++at);
    if (!id) return null;
    let ok = false;
    try { ok = await s.put(id, o.full, o.thumb); } catch (e) { ok = false; }
    if (!ok) return null;
    const m = parse(id);
    known = (known || []).filter((x) => x.id !== id).concat(m).sort(order);
    return m;
  }
  // A photo's picture (or its small one) as a Blob, or null.
  function blob(id, thumb) {
    const s = store();
    if (!s || !parse(id)) return Promise.resolve(null);
    return s.get(id, !!thumb).then((b) => b || null, () => null);
  }
  async function remove(id) {
    const s = store();
    if (!s || !parse(id)) return false;
    let ok = false;
    try { ok = await s.del(id); } catch (e) { ok = false; }
    if (ok && known) known = known.filter((x) => x.id !== id);
    return ok;
  }
  // All of them. (Reset everything does the same from src/store.js, whether or not this part is in.)
  async function clear() {
    const s = store();
    let ok = !s;
    try { if (s) ok = await s.clear(); } catch (e) { ok = false; }
    if (ok) known = [];
    return ok;
  }
  // Lets go of what's read and the database, as the state is reset.
  function forget() {
    known = null; reading = null;
    const o = opened;
    opened = null;
    if (o) o.then((d) => d.close(), () => {});
  }

  /* ---------------------------------------------------------------- the lock */
  // With it on, the app hands over no picture until the phone's own unlock (fingerprint, face or PIN)
  // has been given (PhotoLock.java, which keeps it: never the saved state). In a browser there's none.
  // state(): { can (the phone has a screen lock to ask with), on, open }, or null where there's no lock.
  let waiting = [];
  const lock = {
    state() { const b = bridge(); if (!b || typeof b.photoLockState !== 'function') return null; try { const s = JSON.parse(b.photoLockState() || 'null'); return s && typeof s === 'object' ? s : null; } catch (e) { return null; } },
    shut() { const s = lock.state(); return !!(s && s.on && !s.open); },
    // Asks (at once true when they're open). Resolves with whether they're open now.
    ask(title, why) {
      if (!lock.state()) return Promise.resolve(true);
      return new Promise((ok) => { waiting.push((r) => ok(!!r.ok)); bridge().photoLockAsk(title, why || ''); });
    },
    open(title, why) { return lock.shut() ? lock.ask(title, why) : Promise.resolve(true); },
    set(on) { return new Promise((ok) => { if (!lock.state()) { ok(false); return; } waiting.push((r) => ok(!!r.ok && r.on === !!on)); bridge().photoLockSet(!!on); }); },
    close() { const s = lock.state(); if (s && s.on && s.open) bridge().photoLockClose(); },
  };
  const hooks = G.__gh || (G.__gh = {});
  hooks.onPhotoLock = (res) => { let r = res; if (typeof r === 'string') { try { r = JSON.parse(r); } catch (e) { r = {}; } } const list = waiting; waiting = []; for (const f of list) f(r || {}); };

  /* ---------------------------------------------------------------- what the page reads */
  const byPose = (l, pose) => (l || []).filter((x) => x.pose === pose);
  const last = (l, pose) => { const p = pose ? byPose(l, pose) : l || []; return p.length ? p[p.length - 1] : null; };
  const lastDay = (l) => (l || []).reduce((m, x) => Math.max(m, x.day), 0) || null;
  // The poses offered: front, side and back for everyone; a flexed arm for someone whose goal is
  // arms, or who has one already.
  function poses(S, l) {
    const goals = (S && S.profile && S.profile.goals) || [];
    const flex = goals.includes('arms') || byPose(l, 'flex').length > 0;
    return POSES.filter(([k]) => k !== 'flex' || flex);
  }
  // The weight and measurements that go with a day: the nearest weigh-in within 3 days, and each
  // measurement's nearest within a week (the earlier one when two are as near). Nulls where there's
  // none. Weight in kg, measurements in cm, as the state keeps them.
  function near(rows, day, span, ok) {
    let best = null;
    for (const x of Array.isArray(rows) ? rows : []) {
      if (!x || !num(x.day) || !ok(x)) continue;
      const d = Math.abs(x.day - day);
      if (d <= span && (!best || d < Math.abs(best.day - day))) best = x;
    }
    return best;
  }
  function facts(S, day) {
    const w = near(S && S.weights, day, NEAR.weight, (x) => num(x.kg) && x.kg > 0);
    const m = (k) => { const x = near(S && S.measurements, day, NEAR.measure, (r) => num(r[k]) && r[k] > 0); return x ? x[k] : null; };
    return { kg: w ? w.kg : null, waist: m('waist'), armL: m('armL'), armR: m('armR') };
  }
  // When the weekly reminder should come, from when a photo was taken (ms): that weekday (Monday 0)
  // and time, to the quarter hour, between 8 am and 8 pm. "Same day, same light."
  function slot(at) {
    const t = new Date(num(at) ? at : Date.now());
    const min = Math.max(480, Math.min(1200, Math.round((t.getHours() * 60 + t.getMinutes()) / 15) * 15));
    return { wd: (t.getDay() + 6) % 7, min };
  }

  GH.photos = { POSES, SIZE, NEAR, MIN_DAY, DB, poseName, makeId, parse, metas, can, kind: () => (store() || {}).kind || null, list, now, add, blob, remove, clear, forget, byPose, last, lastDay, poses, facts, slot, lock };
})(typeof window !== 'undefined' ? window : globalThis);
