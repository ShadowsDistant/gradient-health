/* Progress photos: their page, the camera and compare. With src/photos.js (GH.photos), a part of its
 * own (GH.lazy('photos'), src/ui/lazy.js has its stand-ins and Progress's row).
 *
 * - The page: the photos of one pose, newest first; Take photo, Compare, a weekly reminder (off until
 *   the person says yes) and where they're kept.
 * - Taking one: the pose, the camera (front or back) with the outline of the last photo in that pose
 *   to line up with (or that photo itself, faint), a timer so the phone can be propped up, then the
 *   photo to keep or take again. Or one from the gallery, with its date.
 * - A photo: the picture, the weight and measurements that go with its day, Compare, Save a copy
 *   and Delete.
 * - Compare: two dates side by side or under a slider, with what changed between them, and a way
 *   into the before and after post.
 * The camera stops the moment its sheet closes or the app is left. Nothing here writes a photo to
 * the saved state: only the reminder's setting is saved.
 */
(function (G) {
  'use strict';
  const GH = G.GH || (G.GH = {});
  const U = GH.ui = GH.ui || {};
  U.act = U.act || {}; U.on = U.on || {}; U.screens = U.screens || {};
  const PH = () => GH.photos;
  const B = () => GH.brain;
  const doc = G.document;
  const plat = () => GH.platform || null;

  const st = { pose: 'front', list: null, loading: false, facing: 'user', timer: 3, guide: 'outline' };
  let cam = null; // the camera sheet while it's open
  let cmp = null; // the compare sheet while it's open

  /* ---------------------------------------------------------------- words */
  const year = (d) => B().dayStr(d).slice(0, 4);
  // "Dec 15", with the year when it isn't this one; long: always with it.
  const dateOf = (d, long) => (long || year(d) !== year(U.today()) ? `${B().fmtDay(d, false)}, ${year(d)}` : B().fmtDay(d, false));
  const lower = (pose) => PH().poseName(pose).toLowerCase();
  const cm = (v) => (U.lb() ? `${U.num(v / 2.54, 1)} in` : `${U.num(v, 1)} cm`);
  // How far apart two days are: "3 days", "6 weeks", "4 months".
  function apart(a, b) {
    const n = Math.abs(b - a);
    if (n < 14) return U.plural(n, 'day');
    if (n < 84) return U.plural(Math.round(n / 7), 'week');
    return U.plural(Math.round(n / 30.4), 'month');
  }
  U.photoApart = apart;
  // What goes with a photo's day, as short lines: [['Weight', '150.2 lb'], ...].
  function factLines(S, day) {
    const f = PH().facts(S, day);
    const out = [];
    if (f.kg != null) out.push(['Weight', U.fmtW(f.kg)]);
    if (f.waist != null) out.push(['Waist', cm(f.waist)]);
    if (f.armL != null && f.armR != null) out.push(['Arms', `${cm(f.armL).replace(/ (in|cm)$/, '')} / ${cm(f.armR)}`]);
    else if (f.armL != null || f.armR != null) out.push(['Arm', cm(f.armL != null ? f.armL : f.armR)]);
    return out;
  }

  /* ---------------------------------------------------------------- pictures */
  // Object URLs for what's on screen: every small one seen, and the last few large ones.
  const urls = new Map();
  const key = (id, thumb) => `${id}|${thumb ? 't' : 'f'}`;
  const urlNow = (id, thumb) => urls.get(key(id, thumb)) || '';
  const waiting = new Map();
  function url(id, thumb) {
    const k = key(id, thumb);
    if (urls.has(k)) return Promise.resolve(urls.get(k));
    if (!waiting.has(k)) {
      waiting.set(k, PH().blob(id, thumb).then((b) => {
        waiting.delete(k);
        if (!b) return '';
        const u = G.URL.createObjectURL(b);
        urls.set(k, u);
        if (!thumb) {
          const large = [...urls.keys()].filter((x) => x.endsWith('|f'));
          for (const old of large.slice(0, Math.max(0, large.length - 8))) { G.URL.revokeObjectURL(urls.get(old)); urls.delete(old); }
        }
        return u;
      }, () => { waiting.delete(k); return ''; }));
    }
    return waiting.get(k);
  }
  function dropUrls(id) {
    for (const k of [...urls.keys()]) if (!id || k.startsWith(`${id}|`)) { G.URL.revokeObjectURL(urls.get(k)); urls.delete(k); }
  }
  // An <img> for a photo: its address when it's known already, else filled in by fill().
  const img = (m, thumb, cls, alt) => { const u = urlNow(m.id, thumb); return `<img class="${cls}" alt="${U.esc(alt || '')}" data-ph="${m.id}"${thumb ? ' data-ph-thumb' : ''} draggable="false"${u ? ` src="${u}"` : ''}>`; };
  // One after another, a few at a time: in the app each picture is read from its file as it's asked
  // for, and a long timeline read in one go would hold the page.
  async function fill(root) {
    if (!root) return;
    let n = 0;
    for (const el of root.querySelectorAll('img[data-ph]:not([src])')) {
      if (!el.isConnected) continue;
      const id = el.getAttribute('data-ph');
      const u = await url(id, el.hasAttribute('data-ph-thumb'));
      if (u && el.isConnected && el.getAttribute('data-ph') === id && !el.getAttribute('src')) el.src = u;
      if (++n % 6 === 0) await new Promise((r) => setTimeout(r, 0));
    }
  }
  const loadImage = (src) => new Promise((ok, no) => { const i = new G.Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
  const toBlob = (cv, q) => new Promise((ok) => cv.toBlob((b) => ok(b), 'image/jpeg', q));
  // A drawing surface w by h.
  function canvas(w, h) { const cv = doc.createElement('canvas'); cv.width = w; cv.height = h; return cv; }
  // The part of a picture sw by sh that fills a box of the shape w:h, centred.
  function cover(sw, sh, w, h) {
    const ar = w / h;
    let cw = sw, ch = sh;
    if (sw / sh > ar) cw = sh * ar; else ch = sw / ar;
    return { x: (sw - cw) / 2, y: (sh - ch) / 2, w: cw, h: ch };
  }
  // The photo to keep from a source (a video frame or a picture): { full, thumb } as JPEG Blobs.
  // crop: the part of the source to keep; mirror: as a front camera's preview shows it.
  async function shrink(source, crop, mirror) {
    const Z = PH().SIZE;
    const scale = Math.min(1, Z.w / crop.w, Z.h / crop.h);
    const w = Math.max(1, Math.round(crop.w * scale)), h = Math.max(1, Math.round(crop.h * scale));
    const cv = canvas(w, h);
    const ctx = cv.getContext('2d');
    if (mirror) { ctx.translate(w, 0); ctx.scale(-1, 1); }
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, crop.x, crop.y, crop.w, crop.h, 0, 0, w, h);
    const ts = Math.min(1, Z.thumb / h);
    const tv = canvas(Math.max(1, Math.round(w * ts)), Math.max(1, Math.round(h * ts)));
    const tctx = tv.getContext('2d');
    tctx.imageSmoothingQuality = 'high';
    tctx.drawImage(cv, 0, 0, tv.width, tv.height);
    const [full, thumb] = await Promise.all([toBlob(cv, Z.quality), toBlob(tv, Z.thumbQuality)]);
    return full && thumb ? { full, thumb, w, h } : null;
  }
  // A photo's outline for the camera to line up with: its edges (a Sobel pass over a small, slightly
  // blurred grey copy), white where they're strong and clear elsewhere, drawn into `cv`.
  function outline(cv, picture) {
    const w = cv.width, h = cv.height;
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    const c = cover(picture.naturalWidth || picture.width, picture.naturalHeight || picture.height, w, h);
    ctx.clearRect(0, 0, w, h);
    ctx.filter = 'blur(1.4px)';
    ctx.drawImage(picture, c.x, c.y, c.w, c.h, 0, 0, w, h);
    ctx.filter = 'none';
    const px = ctx.getImageData(0, 0, w, h);
    const d = px.data, n = w * h;
    const g = new Float32Array(n), mag = new Float32Array(n);
    for (let i = 0; i < n; i++) g[i] = d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114;
    let sum = 0;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        const gx = g[i - w + 1] + 2 * g[i + 1] + g[i + w + 1] - g[i - w - 1] - 2 * g[i - 1] - g[i + w - 1];
        const gy = g[i + w - 1] + 2 * g[i + w] + g[i + w + 1] - g[i - w - 1] - 2 * g[i - w] - g[i - w + 1];
        const m = Math.sqrt(gx * gx + gy * gy);
        mag[i] = m; sum += m;
      }
    }
    const mean = sum / n || 1, lo = mean * 1.5, hi = mean * 4.5;
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, Math.min(1, (mag[i] - lo) / (hi - lo)));
      d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 255;
      d[i * 4 + 3] = Math.round(a * 215);
    }
    ctx.putImageData(px, 0, 0);
    return cv;
  }

  /* ---------------------------------------------------------------- the list */
  function refresh(fresh) {
    if (st.loading) return;
    st.loading = true;
    PH().list(fresh).then((l) => {
      st.loading = false;
      st.list = l;
      if (U.route && U.route.view === 'photos') U.render();
    }, () => { st.loading = false; st.list = st.list || []; });
  }
  const mine = (pose) => PH().byPose(st.list, pose || st.pose);
  const canNotify = () => { const b = G.AndroidBridge; return !!(b && typeof b.notifySchedule === 'function' && U.notifyKindOn); };
  const notifyPrefs = (S) => (S.profile.prefs && S.profile.prefs.notify) || {};
  const WEEKDAYS = ['Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays', 'Sundays'];
  const clock = (min) => U.fmtClock(new Date(2000, 0, 1, 0, min).getTime());
  const slotWords = (at) => (at && at.wd >= 0 && at.wd <= 6 ? `${WEEKDAYS[at.wd]} at ${clock(at.min)}` : '');

  const KEPT = 'Photos stay on this phone, in the app\'s own storage. They aren\'t in backups or Copy my data, and no coach sees them. Only a picture you share or save leaves the app.';

  // The lock's switch, where there's one to have (the app): off until the person wants it.
  function lockRow() {
    const k = PH().lock.state();
    return !k ? '' : U.sw('Lock photos', k.on, 'data-on="phLock"', k.on ? 'Your fingerprint, face or PIN opens them. Nothing shows in Recents or screenshots.' : k.can ? 'Opens with your fingerprint, face or PIN, and nothing shows in Recents or screenshots' : 'Needs a screen lock on this phone');
  }
  const ASK = ['Open your photos', 'Unlock with your fingerprint, face or PIN.'];
  const lockedPage = () => `<div class="section"><div class="card gh-empty" data-key="locked"><span class="rf-list-icon" data-tone="indigo">${U.icon('lock')}</span>
        <p class="t-headline">Your photos are locked</p><p class="t-callout rf-muted">Unlock them with your fingerprint, face or PIN.</p>
        <div class="btn-row"><button type="button" class="rf-btn" data-variant="filled" data-size="sm" data-act="phUnlock">${U.icon('lock')}Unlock</button></div></div></div>`;
  function page(S, day) {
    const list = st.list;
    if (!PH().can()) return `<div class="section"><div class="card gh-empty" data-key="none"><span class="rf-list-icon" data-tone="indigo">${U.icon('camera')}</span><p class="t-headline">Photos can't be kept here</p><p class="t-callout rf-muted">This browser has nowhere private to keep them. They work in the Android app.</p></div></div>`;
    if (!list) return '';
    if (!list.length) {
      return `<div class="section"><div class="card gh-empty" data-key="none"><span class="rf-list-icon" data-tone="indigo">${U.icon('camera')}</span>
        <p class="t-headline">No photos yet</p><p class="t-callout rf-muted">A front and a side photo each week show changes a mirror misses. Same spot, same light.</p>
        <div class="btn-row"><button type="button" class="rf-btn" data-variant="filled" data-size="sm" data-act="phTake">${U.icon('camera')}Take your first photo</button></div></div>
        <p class="t-footnote rf-muted">${U.esc(KEPT)}</p></div>`;
    }
    const poses = PH().poses(S, list);
    if (!poses.some(([k]) => k === st.pose)) st.pose = poses[0][0];
    const set = mine().slice().reverse();
    const first = set.length ? set[set.length - 1] : null;
    const cells = set.map((m) => `<button type="button" class="ph-cell" data-key="${m.id}" data-act="phOpen" data-arg="${m.id}" aria-label="${U.esc(`${PH().poseName(m.pose)} photo, ${dateOf(m.day, true)}`)}">${img(m, true, 'ph-img')}<span class="ph-date t-caption">${U.esc(dateOf(m.day))}</span></button>`).join('');
    const grid = set.length
      ? `<div class="ph-grid" data-key="grid-${st.pose}">${cells}</div><p class="t-footnote rf-muted" data-key="count">${U.esc(set.length === 1 ? `One ${lower(st.pose)} photo. Take the next one in a week, and Compare shows the change.` : `${set.length} ${lower(st.pose)} photos over ${apart(first.day, set[0].day)}.`)}</p>`
      : `<div class="card ph-none" data-key="none-${st.pose}"><p class="t-callout rf-muted">No ${U.esc(lower(st.pose))} photos yet.</p></div>`;
    const n = notifyPrefs(S);
    const remind = canNotify()
      ? `${U.sw('Weekly reminder', n.on === true && n.photo === true, 'data-on="phRemind"', n.on === true && n.photo === true && slotWords(n.photoAt) ? `${slotWords(n.photoAt)}: same day, same light` : 'A nudge on the day and time of your last photo')}` : '';
    const rows = `${remind}${lockRow()}`;
    return `<div class="section">
        ${U.choice('phPose', poses, st.pose, 'Pose', ' data-on="phPose"')}
        <div class="btn-row ph-acts" data-key="acts"><button type="button" class="rf-btn" data-variant="filled" data-act="phTake">${U.icon('camera')}Take photo</button><button type="button" class="rf-btn" data-variant="soft" data-act="phCompare"${set.length < 2 ? ' disabled' : ''}>${U.icon('layers')}Compare</button></div>
        ${grid}
      </div>
      <div class="section">${rows ? `<ul class="rf-list" data-key="remind">${rows}</ul>` : ''}<p class="t-footnote rf-muted" data-key="kept">${U.esc(KEPT)}</p></div>`;
  }

  U.screens.photos = {
    render(S, day) {
      const shut = PH().lock.shut();
      if (!st.list) refresh();
      const has = !shut && !!(st.list && st.list.length);
      return `${U.navbar('Photos', has ? U.glassBtn('more', 'Photo options', 'phMenu') : '', U.glassBtn('chevron-left', 'Back', 'back'))}
        <h1 class="rf-large-title">Photos</h1>${shut ? lockedPage() : page(S, day)}`;
    },
    after(el) {
      fill(el);
      // Opened while they're locked: asked once, without a tap. (Not again by itself: Unlock is there.)
      if (PH().lock.shut() && asked !== U.route) { asked = U.route; unlock(); }
    },
    // Left: locked again, and the pictures let go of.
    left() { PH().lock.close(); if (PH().lock.shut()) dropUrls(); },
  };
  let asked = null;
  async function unlock() {
    const ok = await PH().lock.open(...ASK);
    if (ok) U.haptic('success');
    if (U.route && U.route.view === 'photos') U.render();
  }
  U.act.phUnlock = () => { U.haptic('tap'); unlock(); };
  U.on.phLock = async (el, ev, v) => {
    const L = PH().lock, k = L.state();
    if (!k) return;
    if (v && !k.can) { U.revertSwitch(el); U.toast('Set a screen lock first', 'caution', 'Photos lock with the same PIN, pattern, fingerprint or face as this phone.'); return; }
    // (Asked before it's turned on too, so it's known to open.)
    const ok = v ? (await L.ask('Lock your photos', 'Confirm with your fingerprint, face or PIN.')) && (await L.set(true)) : await L.set(false);
    if (!ok) U.revertSwitch(el);
    else if (v) U.toast('Photos are locked', 'positive', 'They lock again when you leave this page.');
    U.render();
  };
  // Away for more than a minute, they've locked (PhotoLock): what shows them goes. (A photo being taken
  // stays: the camera, or the gallery's picker, was why.)
  if (plat() && plat().on) plat().on('resume', () => {
    if (!PH().lock.shut()) return;
    dropUrls();
    if (cmp || (doc.querySelector('dialog[open].ph-sheet') && !cam)) U.closeSheets();
    asked = null;
    if (U.route && U.route.view === 'photos' && !cam) U.render();
  });
  // For another part that shows a photo (a before and after to share): opened first, if it's locked, and
  // locked again once that's closed.
  U.photosOpen = () => PH().lock.open(...ASK);
  U.photosClose = () => { if (!(U.route && U.route.view === 'photos')) { PH().lock.close(); if (PH().lock.shut()) dropUrls(); } };
  U.on.phPose = (el, ev, v) => { if (PH().POSES.some(([k]) => k === v)) { st.pose = v; U.render(); } };

  /* ---------------------------------------------------------------- options, deleting */
  U.act.phMenu = (el) => {
    U.menu(el, [{ act: 'phDeleteAll', icon: 'trash', label: 'Delete all photos', tone: 'critical' }], { label: 'Photo options' });
  };
  U.act.phDeleteAll = async () => {
    const n = (st.list || []).length;
    if (!n) return;
    if (!(await U.confirm(n === 1 ? 'Delete your photo?' : `Delete all ${n} photos?`, 'They go from this phone for good. Copies you saved to your gallery or shared stay where they are.', 'Delete all', 'critical', 'trash'))) return;
    const ok = await PH().clear();
    dropUrls();
    st.list = PH().now() || [];
    if (ok) { U.haptic('remove'); U.toast('Photos deleted', 'neutral'); } else U.toast('Couldn\'t delete the photos', 'critical', 'Try again in a moment.');
    refresh(true);
    U.render();
  };
  async function removeOne(id) {
    const m = PH().parse(id);
    if (!m) return false;
    if (!(await U.confirm('Delete this photo?', `Your ${lower(m.pose)} photo from ${dateOf(m.day, true)} goes from this phone for good.`, 'Delete', 'critical', 'trash'))) return false;
    const ok = await PH().remove(id);
    if (!ok) { U.toast('Couldn\'t delete the photo', 'critical', 'Try again in a moment.'); return false; }
    dropUrls(id);
    st.list = PH().now() || [];
    U.haptic('remove');
    return true;
  }

  /* ---------------------------------------------------------------- the weekly reminder */
  // Off until the person says yes. Its day and time are those of the last photo taken (not one
  // brought in from the gallery for another day), else now.
  function slotNow() {
    const taken = (st.list || []).filter((m) => B().dayOf(m.at, U.rollHour()) === m.day).sort((a, b) => a.at - b.at).pop();
    return PH().slot(taken ? taken.at : Date.now());
  }
  U.on.phRemind = async (el, ev, v) => {
    const S = U.S;
    const n = S.profile.prefs.notify || (S.profile.prefs.notify = {});
    if (v) n.photoAt = slotNow();
    const ok = await U.notifyKindOn('photo', !!v);
    if (v && ok) U.toast('Weekly reminder on', 'positive', `${slotWords(n.photoAt)}. Not in a week you've already taken one.`);
    U.render();
  };

  /* ---------------------------------------------------------------- a photo */
  U.act.phOpen = (el) => {
    const m = PH().parse(el && el.dataset ? el.dataset.arg : el);
    if (!m) return;
    const S = U.S;
    const facts = factLines(S, m.day);
    const others = mine(m.pose).filter((x) => x.id !== m.id).length;
    const canSave = saveCan();
    const body = `<div class="ph-one" data-ph-id="${m.id}">
        <div class="ph-one-pic">${img(m, false, 'ph-one-img', `${PH().poseName(m.pose)} photo, ${dateOf(m.day, true)}`)}</div>
        ${facts.length ? `<dl class="ph-facts">${facts.map(([k, v]) => `<div><dt class="t-caption rf-muted">${U.esc(k)}</dt><dd class="t-headline rf-num">${U.nb(v)}</dd></div>`).join('')}</dl><p class="t-footnote rf-muted ph-facts-note">The nearest you logged: weight within 3 days, measurements within a week.</p>` : ''}
        <div class="ph-one-acts">
          <button type="button" class="rf-btn" data-variant="soft" data-size="lg" data-act="phCompare" data-arg="${m.id}"${others ? '' : ' disabled'}>${U.icon('layers')}Compare</button>
          ${canSave ? `<button type="button" class="rf-btn" data-variant="gray" data-size="lg" data-act="phSaveCopy" data-arg="${m.id}">${U.icon('download')}Save a copy</button>` : ''}
          <button type="button" class="rf-btn" data-variant="soft" data-tone="critical" data-size="lg" data-act="phDelete" data-arg="${m.id}">${U.icon('trash')}Delete</button>
        </div>
      </div>`;
    const ctl = U.sheet({ title: `${PH().poseName(m.pose)} · ${dateOf(m.day, true)}`, size: 'full', cls: 'ph-sheet', body, after: (c) => fill(c.el) });
    return ctl;
  };
  U.act.phDelete = async (el) => {
    const id = el.dataset.arg;
    if (!(await removeOne(id))) return;
    const top = U.topSheet();
    if (top && top.el.querySelector(`[data-ph-id="${id}"]`)) top.close('ok');
    U.toast('Photo deleted', 'neutral');
    U.render();
  };
  // A copy in the phone's gallery (or a download in a browser): the one way a photo leaves as it is,
  // and only when asked. (Saving pictures is the posts' part's, src/ui/posts.js: Android 10 and newer
  // can without a permission; older ones don't offer it.)
  function saveCan() { const b = G.AndroidBridge; if (!b) return true; try { return !!(b.imageSave && b.imageSaveSupported && b.imageSaveSupported()); } catch (e) { return false; } }
  U.act.phSaveCopy = async (el) => {
    const m = PH().parse(el.dataset.arg);
    if (!m) return;
    const b = await PH().blob(m.id, false);
    try { await GH.lazy('shareCard'); } catch (e) { /* said below */ }
    if (!b || !U.imageSave) { U.toast('Couldn\'t save the photo', 'caution'); return; }
    const ok = await U.imageSave(b, `gradient-health-${lower(m.pose).replace(/\s+/g, '-')}-${B().dayStr(m.day)}.jpg`);
    if (ok) { U.haptic('save'); U.toast(G.AndroidBridge ? 'Saved to your gallery' : 'Saved', 'positive', 'That copy is outside the app now.'); } else U.toast('Couldn\'t save the photo', 'caution', 'Try again in a moment.');
  };

  /* ---------------------------------------------------------------- the camera */
  const TIMERS = [0, 3, 10];
  const GUIDES = ['outline', 'photo', 'off'];
  const GUIDE_WORD = { outline: 'Outline', photo: 'Last photo', off: 'No guide' };
  const timerWord = (t) => (t ? `${t} s` : 'No timer');

  function camBody(c) {
    const S = U.S;
    return `<div class="ph-cam">
        <div class="ph-cam-pose">${U.choice('phCamPose', PH().poses(S, st.list), c.pose, 'Pose', ' data-on="phCamPose"')}</div>
        <div class="ph-view" data-facing="${c.facing}" data-guide="${st.guide}">
          <video class="ph-video" playsinline muted autoplay></video>
          <img class="ph-ghost" alt="" hidden draggable="false">
          <canvas class="ph-outline" width="480" height="640" aria-hidden="true" hidden></canvas>
          <div class="ph-marks" aria-hidden="true"><i></i><i></i><i></i></div>
          <img class="ph-shot" alt="The photo you just took" hidden draggable="false">
          <span class="ph-count rf-num" aria-live="polite" hidden></span>
          <div class="ph-top">
            <button type="button" class="ph-pill" data-act="phTimer" aria-label="Timer: ${U.esc(timerWord(st.timer))}">${U.icon('timer', 'sm')}<span>${U.esc(timerWord(st.timer))}</span></button>
            <button type="button" class="ph-pill" data-act="phGuide" aria-label="Line up with: ${U.esc(GUIDE_WORD[st.guide])}" hidden>${U.icon('layers', 'sm')}<span>${U.esc(GUIDE_WORD[st.guide])}</span></button>
          </div>
          <p class="ph-msg t-footnote" role="status">Starting the camera…</p>
          <button type="button" class="ph-pill ph-set" data-act="phSettings" hidden>${U.icon('settings', 'sm')}<span>Open settings</span></button>
        </div>
        <div class="ph-live">
          <button type="button" class="rf-btn ph-side" data-variant="gray" data-act="phGallery">${U.icon('image')}Gallery</button>
          <button type="button" class="ph-shutter" data-act="phShoot" aria-label="Take the photo" disabled><i></i></button>
          <button type="button" class="rf-btn ph-side" data-variant="gray" data-act="phFlip">${U.icon('refresh')}Flip</button>
        </div>
        <div class="ph-review" hidden>
          <div class="rf-field ph-when" hidden><label class="rf-field-label" for="phDay">Taken on</label><div class="rf-field-control"><input class="rf-input" id="phDay" type="date" min="${B().dayStr(PH().MIN_DAY)}" max="${B().dayStr(U.today())}"></div></div>
          <div class="ph-review-btns"><button type="button" class="rf-btn" data-variant="gray" data-size="lg" data-act="phRetake">Take again</button><button type="button" class="rf-btn rf-glass" data-variant="tinted" data-size="lg" data-act="phUse">${U.icon('check')}Use photo</button></div>
        </div>
        <input type="file" accept="image/*" class="ph-file" hidden tabindex="-1" aria-hidden="true">
      </div>`;
  }
  const q = (c, sel) => c.sheet.el.querySelector(sel);
  // What the viewfinder says: shown for a few seconds, then out of the picture's way (the style
  // sheet fades it; each new line starts that again).
  const say = (c, text) => { const m = q(c, '.ph-msg'); if (m && m.textContent !== text) { m.textContent = text; m.dataset.n = m.dataset.n === '1' ? '2' : '1'; } };

  function stopStream(c) {
    c.token++;
    c.starting = false;
    if (c.tick) { clearTimeout(c.tick); c.tick = 0; }
    if (c.stream) for (const t of c.stream.getTracks()) { try { t.stop(); } catch (e) { /* gone already */ } }
    c.stream = null;
    const v = c.sheet && q(c, '.ph-video');
    if (v) { try { v.pause(); v.srcObject = null; } catch (e) { /* ignore */ } }
    const sh = c.sheet && q(c, '.ph-shutter');
    if (sh) sh.disabled = true;
  }
  async function startStream(c) {
    stopStream(c);
    if (c.closed || c.phase === 'review') return;
    const mine0 = c.token;
    const nav = G.navigator;
    const view = q(c, '.ph-view');
    view.removeAttribute('data-off');
    q(c, '.ph-set').hidden = true;
    if (!nav || !nav.mediaDevices || !nav.mediaDevices.getUserMedia) { view.setAttribute('data-off', ''); say(c, 'The camera isn\'t available here. Add a photo from your gallery instead.'); return; }
    say(c, 'Starting the camera…');
    c.starting = true;
    let stream;
    try {
      stream = await nav.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: c.facing }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
    } catch (e) {
      if (c.closed || c.token !== mine0) return;
      c.starting = false;
      const denied = e && (e.name === 'NotAllowedError' || e.name === 'SecurityError');
      view.setAttribute('data-off', '');
      // (In the app, a button to where it's allowed; back from there it starts by itself, below.)
      const set = denied && plat() && plat().canAppSettings && plat().canAppSettings();
      q(c, '.ph-set').hidden = !set;
      say(c, denied ? `Camera access is off. Allow it in ${set ? 'Android\'s settings, under Permissions' : 'the app\'s Android settings'}, or add a photo from your gallery.` : 'Couldn\'t start the camera. Add a photo from your gallery instead.');
      return;
    }
    if (c.closed || c.token !== mine0) { for (const t of stream.getTracks()) { try { t.stop(); } catch (e) { /* ignore */ } } return; }
    c.starting = false;
    c.stream = stream;
    const video = q(c, '.ph-video');
    video.srcObject = stream;
    try { await video.play(); } catch (e) { /* muted autoplay is allowed; keep going */ }
    if (c.closed || c.token !== mine0) return;
    // Mirrored like a mirror when it's the front camera (what the camera says it is, else what was asked).
    let facing = c.facing;
    try { const s = stream.getVideoTracks()[0].getSettings(); if (s && (s.facingMode === 'user' || s.facingMode === 'environment')) facing = s.facingMode; } catch (e) { /* as asked */ }
    c.mirror = facing === 'user';
    view.dataset.facing = facing;
    q(c, '.ph-shutter').disabled = false;
    hint(c);
  }
  // What the viewfinder says while it waits for the shutter.
  function hint(c) {
    if (c.phase !== 'live') return;
    const lastOne = PH().last(st.list, c.pose);
    if (!c.stream) return;
    say(c, lastOne && st.guide !== 'off' ? `Line up with your ${lower(c.pose)} photo from ${dateOf(lastOne.day)}.` : lastOne ? `Your ${lower(c.pose)}, as last time.` : `Your ${lower(c.pose)}: stand so your whole body fits between the marks.`);
  }
  // The last photo in this pose, to line up with: its outline, or the photo itself, faint.
  async function guide(c) {
    const view = q(c, '.ph-view');
    const lastOne = PH().last(st.list, c.pose);
    const pill = q(c, '[data-act="phGuide"]');
    const ghost = q(c, '.ph-ghost'), line = q(c, '.ph-outline');
    view.dataset.guide = st.guide;
    view.toggleAttribute('data-has-last', !!lastOne);
    pill.hidden = !lastOne;
    pill.setAttribute('aria-label', `Line up with: ${GUIDE_WORD[st.guide]}`);
    pill.querySelector('span').textContent = GUIDE_WORD[st.guide];
    ghost.hidden = line.hidden = true;
    line.removeAttribute('data-of');
    if (!lastOne || st.guide === 'off') return;
    const want = `${lastOne.id}|${st.guide}`;
    c.guideFor = want;
    const u = await url(lastOne.id, false);
    if (!u || c.closed || c.guideFor !== want) return;
    if (st.guide === 'photo') { ghost.src = u; ghost.hidden = false; return; }
    try {
      const pic = await loadImage(u);
      if (c.closed || c.guideFor !== want) return;
      outline(line, pic);
      line.dataset.of = lastOne.id;
      line.hidden = false;
    } catch (e) { /* no outline: the camera still works */ }
  }
  function setPhase(c, phase) {
    c.phase = phase;
    const view = q(c, '.ph-view');
    view.dataset.phase = q(c, '.ph-cam').dataset.phase = phase;
    q(c, '.ph-live').hidden = phase === 'review';
    q(c, '.ph-review').hidden = phase !== 'review';
    q(c, '.ph-shot').hidden = phase !== 'review';
    q(c, '.ph-count').hidden = phase !== 'count';
    q(c, '.ph-top').hidden = phase !== 'live';
    q(c, '.ph-when').hidden = !(phase === 'review' && c.shot && c.shot.picked);
    for (const b of c.sheet.el.querySelectorAll('.ph-side')) b.disabled = phase === 'count';
  }
  function openCamera(pose) {
    if (cam) return cam.sheet;
    const c = cam = { pose: pose || st.pose, facing: st.facing, phase: 'live', stream: null, token: 0, tick: 0, shot: null, closed: false, mirror: st.facing === 'user', saved: 0 };
    c.sheet = U.sheet({
      title: 'Take a photo', size: 'full', cls: 'ph-cam-sheet', body: camBody(c),
      onClose: () => { c.closed = true; stopStream(c); if (c.shot && c.shot.url) G.URL.revokeObjectURL(c.shot.url); if (cam === c) cam = null; if (c.saved) U.render(); },
    });
    q(c, '.ph-file').addEventListener('change', (e) => picked(c, e.target));
    setPhase(c, 'live');
    guide(c);
    startStream(c);
    return c.sheet;
  }
  U.act.phTake = () => { U.haptic('tap'); openCamera(st.pose); };
  U.photoCamera = openCamera;
  U.on.phCamPose = (el, ev, v) => {
    const c = cam;
    if (!c || !PH().POSES.some(([k]) => k === v)) return;
    c.pose = v;
    guide(c);
    hint(c);
  };
  U.act.phTimer = (el) => {
    st.timer = TIMERS[(TIMERS.indexOf(st.timer) + 1) % TIMERS.length];
    U.haptic('select');
    el.querySelector('span').textContent = timerWord(st.timer);
    el.setAttribute('aria-label', `Timer: ${timerWord(st.timer)}`);
  };
  U.act.phGuide = () => {
    if (!cam) return;
    st.guide = GUIDES[(GUIDES.indexOf(st.guide) + 1) % GUIDES.length];
    U.haptic('select');
    guide(cam);
    hint(cam);
  };
  U.act.phFlip = () => {
    const c = cam;
    if (!c || c.phase !== 'live') return;
    c.facing = st.facing = c.facing === 'user' ? 'environment' : 'user';
    U.haptic('select');
    startStream(c);
  };
  // The shutter: at once, or after the timer's count (a tap during the count calls it off).
  U.act.phShoot = () => {
    const c = cam;
    if (!c || !c.stream) return;
    if (c.phase === 'count') { clearTimeout(c.tick); c.tick = 0; setPhase(c, 'live'); hint(c); U.haptic('dismiss'); return; }
    if (c.phase !== 'live') return;
    if (!st.timer) { shoot(c); return; }
    setPhase(c, 'count');
    say(c, 'Step back and hold still. Tap the button to stop.');
    let left = st.timer;
    const count = q(c, '.ph-count');
    const step = () => {
      if (c.closed || c.phase !== 'count') return;
      if (left <= 0) { c.tick = 0; shoot(c); return; }
      count.textContent = String(left);
      count.dataset.k = count.dataset.k === 'a' ? 'b' : 'a'; // (each number lands afresh)
      if (plat()) plat().cue('tick');
      left--;
      c.tick = setTimeout(step, 1000);
    };
    step();
  };
  async function shoot(c) {
    const video = q(c, '.ph-video');
    const vw = video.videoWidth, vh = video.videoHeight;
    if (!vw || !vh) { setPhase(c, 'live'); say(c, 'The camera isn\'t ready yet. Try again.'); return; }
    if (plat()) plat().cue('go', 'scan');
    const got = await shrink(video, cover(vw, vh, 3, 4), c.mirror);
    if (c.closed) return;
    if (!got) { setPhase(c, 'live'); say(c, 'Couldn\'t take the photo. Try again.'); return; }
    review(c, Object.assign(got, { day: U.today(), at: Date.now(), picked: false }));
  }
  function review(c, shot) {
    if (c.shot && c.shot.url) G.URL.revokeObjectURL(c.shot.url);
    c.shot = shot;
    shot.url = G.URL.createObjectURL(shot.full);
    q(c, '.ph-shot').src = shot.url;
    const d = q(c, '#phDay');
    if (d) d.value = B().dayStr(shot.day);
    setPhase(c, 'review');
    stopStream(c);
    say(c, '');
  }
  U.act.phRetake = () => {
    const c = cam;
    if (!c) return;
    if (c.shot && c.shot.url) G.URL.revokeObjectURL(c.shot.url);
    c.shot = null;
    setPhase(c, 'live');
    startStream(c);
  };
  // From the gallery: Android's own picker (or the browser's), one picture, brought down to size
  // here. It shows the day the file is from, which the person can change.
  U.act.phGallery = () => { const c = cam; if (!c || c.phase === 'count') return; const f = q(c, '.ph-file'); f.value = ''; f.click(); };
  async function picked(c, input) {
    const file = input.files && input.files[0];
    if (!file || c.closed) return;
    let pic = null;
    try { pic = await G.createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (e) { pic = null; }
    if (!pic) { try { const u = G.URL.createObjectURL(file); try { pic = await loadImage(u); } finally { G.URL.revokeObjectURL(u); } } catch (e) { pic = null; } }
    if (c.closed) return;
    if (!pic) { U.toast('That picture couldn\'t be opened', 'caution', 'Pick a photo, such as a JPEG or PNG.'); return; }
    const w = pic.naturalWidth || pic.width, h = pic.naturalHeight || pic.height;
    // Upright as it is; anything wider than 3:4 keeps its middle, anything taller than 9:16 too.
    const crop = w / h > 0.75 ? cover(w, h, 3, 4) : w / h < 0.5625 ? cover(w, h, 9, 16) : { x: 0, y: 0, w, h };
    const got = await shrink(pic, crop, false);
    if (pic.close) pic.close();
    if (c.closed) return;
    if (!got) { U.toast('That picture couldn\'t be opened', 'caution'); return; }
    const today = U.today();
    const from = file.lastModified ? B().dayOf(file.lastModified, 0) : today;
    review(c, Object.assign(got, { day: Math.max(PH().MIN_DAY, Math.min(today, from)), at: Date.now(), picked: true }));
  }
  U.act.phUse = async (el) => {
    const c = cam;
    if (!c || !c.shot || c.saving) return;
    c.saving = true;
    const shot = c.shot;
    if (shot.picked) {
      const v = (q(c, '#phDay') || {}).value || '';
      const d = /^\d{4}-\d{2}-\d{2}$/.test(v) ? B().dayFromStr(v) : shot.day;
      shot.day = Math.max(PH().MIN_DAY, Math.min(U.today(), d));
    }
    const m = await PH().add({ day: shot.day, pose: c.pose, full: shot.full, thumb: shot.thumb, at: shot.at });
    c.saving = false;
    if (c.closed) return;
    if (!m) { U.toast('Couldn\'t keep the photo', 'critical', 'Your phone may be out of space.'); return; }
    st.list = PH().now() || [];
    st.pose = c.pose;
    c.saved++;
    U.haptic('save');
    if (shot.url) G.URL.revokeObjectURL(shot.url);
    c.shot = null;
    // A front or side photo taken today: on to the other one, if today doesn't have it yet.
    const today = U.today();
    const other = c.pose === 'front' ? 'side' : c.pose === 'side' ? 'front' : null;
    const next = !shot.picked && other && !PH().byPose(st.list, other).some((x) => x.day === today) ? other : null;
    if (!next) {
      c.sheet.close('ok');
      U.toast(`${PH().poseName(m.pose)} photo kept`, 'positive', `${dateOf(m.day, true)}. It stays on this phone.`);
      return;
    }
    U.toast(`${PH().poseName(m.pose)} photo kept`, 'positive', `Now your ${lower(next)}.`);
    c.pose = next;
    const box = q(c, '.ph-cam-pose');
    box.innerHTML = U.choice('phCamPose', PH().poses(U.S, st.list), next, 'Pose', ' data-on="phCamPose"');
    U.enhance(box);
    setPhase(c, 'live');
    guide(c);
    startStream(c);
  };
  // The camera never runs with the app out of sight: it stops as the app is left (the gallery's
  // picker included) and starts again when the app is back.
  // (Heard as the page hidden or shown, and from the Android app as its pause and resume: Android
  // asking for the camera permission pauses the app too, and the camera starts once it's back.)
  U.act.phSettings = () => { U.haptic('tap'); plat().appSettings(); };
  const away = () => { const c = cam; if (!c || c.closed) return; if (c.phase === 'count') setPhase(c, 'live'); stopStream(c); };
  const back = () => { const c = cam; if (c && !c.closed && c.phase === 'live' && !c.stream && !c.starting && (!doc || doc.visibilityState !== 'hidden')) startStream(c); };
  if (doc) doc.addEventListener('visibilitychange', () => { if (doc.visibilityState === 'hidden') away(); else back(); });
  if (plat() && plat().on) { plat().on('pause', away); plat().on('resume', back); }

  /* ---------------------------------------------------------------- compare */
  // Two photos of one pose: side by side, or one over the other under a slider. `b` is the later one.
  function cmpBody(S) {
    const set = mine(cmp.pose);
    const A = set.find((x) => x.id === cmp.a), Z = set.find((x) => x.id === cmp.b);
    const fa = PH().facts(S, A.day), fb = PH().facts(S, Z.day);
    const rows = [];
    // A change between the two numbers as they're shown (to a tenth, so 157.0 to 149.8 is 7.2), with
    // its sign; none when they show the same.
    const r1 = (v) => Math.round(v * 10) / 10;
    const delta = (a, b, unit) => { const d = r1(r1(b) - r1(a)); return d === 0 ? 'No change' : `${d > 0 ? '+' : '−'}${U.num(Math.abs(d), 1)} ${unit}`; };
    if (fa.kg != null && fb.kg != null) rows.push(['Weight', U.fmtW(fa.kg), U.fmtW(fb.kg), delta(U.kgTo(fa.kg), U.kgTo(fb.kg), U.wUnit())]);
    const len = (v) => (U.lb() ? v / 2.54 : v);
    for (const [k, name] of [['waist', 'Waist'], ['armL', 'Left arm'], ['armR', 'Right arm']]) if (fa[k] != null && fb[k] != null) rows.push([name, cm(fa[k]), cm(fb[k]), delta(len(fa[k]), len(fb[k]), U.lb() ? 'in' : 'cm')]);
    const dates = set.map((m) => [m.id, dateOf(m.day)]);
    const tag = (m, word) => `<span class="ph-tag t-caption">${word} · ${U.esc(dateOf(m.day))}</span>`;
    const stage = cmp.mode === 'slider'
      ? `<div class="ph-slide" data-key="slide" style="--cut:${cmp.cut}%" role="slider" tabindex="0" aria-label="How much of the later photo shows" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(cmp.cut)}">
          ${img(Z, false, 'ph-slide-img', `After, ${dateOf(Z.day, true)}`)}<div class="ph-slide-top">${img(A, false, 'ph-slide-img', `Before, ${dateOf(A.day, true)}`)}</div>
          <span class="ph-slide-bar" aria-hidden="true"><i>${U.icon('chevron-left', 'sm')}${U.icon('chevron-right', 'sm')}</i></span>${tag(A, 'Before')}${tag(Z, 'After')}</div>`
      : `<div class="ph-pair" data-key="pair"><figure class="ph-fig">${img(A, false, 'ph-pair-img', `Before, ${dateOf(A.day, true)}`)}${tag(A, 'Before')}</figure><figure class="ph-fig">${img(Z, false, 'ph-pair-img', `After, ${dateOf(Z.day, true)}`)}${tag(Z, 'After')}</figure></div>`;
    return `<div class="ph-cmp" data-mode="${cmp.mode}">
        ${U.seg('phCmpMode', [['side', 'Side by side'], ['slider', 'Slider']], cmp.mode, 'How to compare', ' data-on="phCmpMode"')}
        ${stage}
        <p class="t-headline ph-cmp-gap" data-key="gap">${U.esc(A.day === Z.day ? 'The same day' : `${U.cap(apart(A.day, Z.day))} apart`)}</p>
        ${rows.length ? `<table class="ph-table" data-key="facts"><thead><tr><th scope="col"><span class="rf-visually-hidden">What</span></th><th scope="col" class="t-caption rf-muted">Before</th><th scope="col" class="t-caption rf-muted">After</th><th scope="col" class="t-caption rf-muted">Change</th></tr></thead><tbody>${rows.map((r) => `<tr><th scope="row" class="t-subhead">${U.esc(r[0])}</th><td class="rf-num">${U.nb(r[1])}</td><td class="rf-num">${U.nb(r[2])}</td><td class="rf-num t-headline">${U.nb(r[3])}</td></tr>`).join('')}</tbody></table>` : ''}
        <div class="ph-pick" data-key="pick-a"><span class="t-footnote rf-muted">Before</span>${U.choice('phCmpA', dates, cmp.a, 'Before', ' data-on="phCmpA" data-hscroll')}</div>
        <div class="ph-pick" data-key="pick-b"><span class="t-footnote rf-muted">After</span>${U.choice('phCmpB', dates, cmp.b, 'After', ' data-on="phCmpB" data-hscroll')}</div>
        ${U.postCompose ? `<div class="ph-one-acts"><button type="button" class="rf-btn" data-variant="soft" data-size="lg" data-act="phPost">${U.icon('share')}Make a post</button></div>` : ''}
      </div>`;
  }
  // A row of dates that scrolls sideways shows the one picked.
  function showPicked(root) {
    root.querySelectorAll('.gh-chipseg[data-hscroll] > [aria-checked="true"]').forEach((chip) => {
      const rail = chip.parentElement, pad = 16;
      const from = chip.offsetLeft - pad, to = chip.offsetLeft + chip.offsetWidth + pad - rail.clientWidth;
      if (rail.scrollLeft > from) rail.scrollLeft = Math.max(0, from);
      else if (rail.scrollLeft < to) rail.scrollLeft = to;
    });
  }
  function cmpDraw() {
    if (!cmp || cmp.sheet.closed) return;
    U.morph(cmp.sheet.body, cmpBody(U.S));
    fill(cmp.sheet.el);
    bindSlide();
    showPicked(cmp.sheet.el);
  }
  // The slider: a finger anywhere on the picture moves the line; arrow keys too.
  function bindSlide() {
    const el = cmp && cmp.sheet.el.querySelector('.ph-slide');
    if (!el || el.dataset.bound) return;
    el.dataset.bound = '1';
    const set = (v) => { cmp.cut = Math.max(0, Math.min(100, v)); el.style.setProperty('--cut', `${cmp.cut}%`); el.setAttribute('aria-valuenow', String(Math.round(cmp.cut))); };
    const at = (e) => { const r = el.getBoundingClientRect(); set(((e.clientX - r.left) / r.width) * 100); };
    el.addEventListener('pointerdown', (e) => { el.setPointerCapture(e.pointerId); el.dataset.held = '1'; at(e); e.preventDefault(); });
    el.addEventListener('pointermove', (e) => { if (el.dataset.held) at(e); });
    const up = () => { delete el.dataset.held; };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('keydown', (e) => {
      const step = { ArrowLeft: -5, ArrowDown: -5, ArrowRight: 5, ArrowUp: 5, PageDown: -20, PageUp: 20 }[e.key];
      if (e.key === 'Home') set(0); else if (e.key === 'End') set(100); else if (step) set(cmp.cut + step); else return;
      e.preventDefault();
    });
  }
  // Opens it on a pose's first and last photo, or on its first and the photo `id`.
  function openCompare(id) {
    const m = id ? PH().parse(id) : null;
    const pose = m ? m.pose : st.pose;
    const set = mine(pose);
    if (set.length < 2) return null;
    let a = set[0], b = set[set.length - 1];
    if (m) { const i = set.findIndex((x) => x.id === m.id); if (i > 0) b = set[i]; }
    const top = U.topSheet();
    if (top && top.el.classList.contains('ph-sheet')) top.close('ok');
    cmp = { pose, a: a.id, b: b.id, mode: 'side', cut: 50, sheet: null };
    const c = cmp;
    c.sheet = U.sheet({ title: `Compare · ${PH().poseName(pose)}`, size: 'full', cls: 'ph-cmp-sheet', body: cmpBody(U.S), after: (ctl) => { fill(ctl.el); showPicked(ctl.el); }, onClose: () => { if (cmp === c) cmp = null; } });
    return c.sheet;
  }
  U.act.phCompare = (el) => { openCompare(el && el.dataset ? el.dataset.arg : null); };
  U.photoCompare = openCompare;
  U.on.phCmpMode = (el, ev, v) => { if (!cmp) return; cmp.mode = v === 'slider' ? 'slider' : 'side'; cmpDraw(); };
  // The earlier of the two picked is always Before: picking a later Before than After swaps them.
  function cmpPick(which, id) {
    if (!cmp) return;
    const set = mine(cmp.pose);
    if (!set.some((x) => x.id === id)) return;
    cmp[which] = id;
    const ia = set.findIndex((x) => x.id === cmp.a), ib = set.findIndex((x) => x.id === cmp.b);
    if (ia > ib) { const t = cmp.a; cmp.a = cmp.b; cmp.b = t; }
    cmpDraw();
  }
  U.on.phCmpA = (el, ev, v) => cmpPick('a', v);
  U.on.phCmpB = (el, ev, v) => cmpPick('b', v);
  U.act.phPost = () => { if (cmp && U.postCompose) U.postCompose({ from: 'photos', layout: 'photos', a: cmp.a, b: cmp.b }); };

  // What the posts' part needs of a photo: its picture as an image, and its facts.
  U.photoImage = (id) => url(id, false).then((u) => (u ? loadImage(u) : null), () => null);
  U.photoReset = () => { dropUrls(); st.list = null; };
})(typeof window !== 'undefined' ? window : globalThis);
