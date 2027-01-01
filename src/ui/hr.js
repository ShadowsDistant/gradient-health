/* Live heart rate on screen (the `hr` part, with src/hr.js, which works the numbers out): the readings
 * from a watch or chest strap the Android app is connected to (AndroidBridge.hr*, HeartRate.java).
 *
 * - In the workout player: the number and its zone in the corner of the figure's card, and in the ring
 *   of a rest, where it shows how far it has come down (the slots are the player's, U.hrSlot; they
 *   take no room of their own). On a walk or an interval it can say the session's own target is well
 *   passed (GH.hr.hint). On an activity's live screen it's a tile (U.hrTile).
 * - With the workout (S.log[].hr) or the activity (act.hr) it came from: its line, the average, the
 *   highest and the time in each zone; on the finish screen and in the workout's day on Plan (U.hrLog).
 * - For someone whose watch records on its own: a workout's heart rate from Health Connect once the
 *   watch's app has handed it over (check), the way activities get theirs (src/ui/activity.js).
 * - Settings, While you train: connecting a device (a sheet that goes from the permission to the first
 *   number), what works, and disconnecting it (U.hrPage).
 *
 * The phone is asked to stay connected (hrRun) only while a workout or an activity is open, or while
 * its settings show. Nothing loads this part until there's a device, or one of those screens needs it
 * (src/ui/lazy.js).
 */
(function (G) {
  'use strict';
  const GH = G.GH || (G.GH = {});
  const U = GH.ui = GH.ui || {};
  U.act = U.act || {};
  const H = GH.hr;
  const doc = G.document;
  if (!H || !doc) return;
  const A = () => GH.activity;
  const HC = () => GH.health;
  const hooks = G.__gh || (G.__gh = {});
  const bridge = () => G.AndroidBridge || null;
  const has = () => { const b = bridge(); return !!(b && typeof b.hrState === 'function'); };
  const call = (fn, ...args) => { try { return has() ? bridge()[fn](...args) : undefined; } catch (e) { return undefined; } };
  const now = () => Date.now();
  const P = () => (U.S && U.S.profile) || {};

  let st = H.state(call('hrState')); // what Android last said
  const mon = H.monitor();
  let taken = 0; // the time of the last reading taken from Android

  /* ---------------------------------------------------------------- sessions */
  // The workout or activity whose line is being kept: { rec, of: S.active or S.actLive, savedAt }.
  let work = null, act = null;
  let open = false; // the player is on screen with something going
  let leftAt = 0; // when it was put away: the connection stays a while, in case they're only looking something up
  const LINGER = 120000;
  const begin = (of, start) => ({ of, rec: H.recorder(start, of.hrs), savedAt: now(), n: 0 });
  function follow() {
    const a = U.S && U.S.actLive;
    if (!a || !a.goAt) act = null;
    else if (!act || act.of !== a) act = begin(a, a.goAt);
    // (The workout that's open stays until its done or close, which come once S.active is gone.)
    if (work && !open && work.of !== (U.S && U.S.active)) work = null;
  }
  // Whether an activity's clock was stopped then (what the heart does in a pause isn't the activity's).
  const held = (a, t) => (a.pauses || []).some(([x, y]) => t >= x && (y == null || t < y));
  // The readings since the last one taken, however long the page was asleep.
  function pull() {
    follow();
    if (!on) return;
    if (!taken) taken = Math.max(0, Math.min(now() - 30000, ...[work, act].filter(Boolean).map((s) => s.rec.until)));
    for (let i = 0; i < 8; i++) {
      const list = H.readings(call('hrReadings', taken));
      for (const r of list) {
        taken = Math.max(taken, r[0]);
        const x = mon.add(r);
        if (x) { if (work && (open || leftAt > x[0])) work.rec.add(x[0], x[1]); if (act && !held(act.of, x[0])) act.rec.add(x[0], x[1]); }
      }
      if (list.length < 4000) break;
    }
    // Kept with the workout or the activity as it goes, so one the phone closes keeps its line.
    // (A workout is saved at every step; an activity can go a long while without.)
    for (const s of [work, act]) if (s && now() - s.savedAt > 15000) { s.savedAt = now(); s.of.hrs = s.rec.list(); if (s === act && ++s.n % 4 === 0) U.save(); }
  }

  /* ---------------------------------------------------------------- staying connected */
  let on = false; // what Android was last asked for
  let timer = 0, sheet = null;
  const onPage = () => !!(U.route && U.route.view === 'settings' && U.route.arg === 'train' && !doc.hidden);
  const wanted = () => !!(open || (leftAt && now() - leftAt < LINGER) || (U.actIsLive && U.actIsLive()) || sheet || (st.device && onPage()));
  // Asks Android for the connection, or lets it go, as what's open changes.
  function keepUp() {
    const w = has() && wanted();
    if (w !== on) { on = w; call('hrRun', w); if (w) { mon.reset(); taken = 0; } }
    if (on && !timer) timer = setInterval(tick, 1000);
    if (!on && timer) { clearInterval(timer); timer = 0; }
  }
  function tick() { keepUp(); pull(); paint(); }
  const ready = () => st.allowed === 'granted' && st.bluetooth;
  // What Android says now: each change as it comes, and asked for as the app comes back to the front.
  function hear(raw) {
    const was = JSON.stringify(st), could = ready();
    st = H.state(raw);
    pull();
    paint();
    if (sheet && asked === 'now') asked = true; // (a no changes nothing in what Android says)
    else if (JSON.stringify(st) === was) return;
    // Allowed, or Bluetooth on, with the sheet open: it goes on by itself, to the looking, or back to
    // the page when there's a device to connect to already.
    if (sheet && !could && ready()) { if (st.device && !chosen) { sheet.close('ok'); return; } look(); }
    if (sheet) show();
    redraw();
  }
  hooks.onHr = hear;
  // A workout or an activity has opened: asked by src/ui/lazy.js, which loads this for it.
  U.hrStart = () => {
    st = H.state(call('hrState'));
    const last = U.live && U.live.last;
    if (last && last.start && !open) { begun(); if (last.step) phase('step', last.step); if (U.player && U.player.redraw) U.player.redraw(); }
    tick();
  };
  if (GH.platform && GH.platform.on) GH.platform.on('resume', () => { hear(call('hrState')); tick(); });
  doc.addEventListener('visibilitychange', () => { if (!doc.hidden) tick(); });

  /* ---------------------------------------------------------------- the workout's moments */
  // ph: where the workout is. kind 'step' or 'rest'; at: since when; ran: seconds its clock has run;
  // over and under: seconds in a row past its target; top: the highest as the rest began; paused:
  // since when its clock is held.
  let ph = null;
  let high = 0; // since when the heart rate has been far too high for a rest (0: it isn't)
  const fresh = (kind) => ({ kind, at: now(), aim: null, ran: 0, over: 0, under: 0, top: 0, paused: 0 });
  function begun() {
    open = true;
    leftAt = 0;
    const w = U.S && U.S.active;
    if (w && !(work && work.of === w)) work = begin(w, w.startedAt);
    ph = null;
  }
  function phase(type, d) {
    if (type === 'step') {
      ph = fresh('step');
      const w = U.S && U.S.active;
      ph.aim = w && w.steps ? H.aimOf(w.steps[w.idx]) : null;
    } else if (type === 'rest') { ph = fresh('rest'); ph.top = mon.at(now()).bpm || 0; }
    else if (type === 'pause' && ph) ph.paused = now();
    else if (type === 'resume' && ph) ph.paused = 0;
    else if (type === 'count' && ph && ph.kind === 'step') {
      ph.ran = d.of - d.left;
      const s = H.side(P(), ph.aim, mon.at(now()).bpm);
      ph.over = s > 0 ? ph.over + 1 : 0;
      ph.under = s < 0 ? ph.under + 1 : 0;
    }
  }
  // The player's events (U.live in src/ui/core.js hands them over as they come).
  U.hrEvent = (type, d) => {
    if (type === 'start') begun();
    else if (type === 'done' || type === 'close') {
      pull();
      if (type === 'done') finish();
      else if (work) work.of.hrs = work.rec.list();
      open = false;
      ph = null;
      leftAt = type === 'close' && work && U.S.active ? now() : 0;
    } else phase(type, d);
    if (type !== 'count') tick();
  };
  // The workout is saved: its heart rate goes with it.
  function finish() {
    const S = U.S, w = work;
    work = null;
    if (!w) { setTimeout(() => fill(), 90000); return; }
    const l = S.log.slice().reverse().find((x) => x.type === 'workout' && x.startedAt === w.rec.start);
    const hr = l && H.stats(S, w.rec, { start: l.startedAt, end: l.endedAt });
    if (hr) { l.hr = hr; H.trim(S); } else if (l) setTimeout(() => fill(), 90000);
  }
  // An activity is saved (src/ui/actlive.js: what it's saved as, and what it was while it recorded):
  // the same. Android has the readings the page slept through, or that came before it was opened again.
  U.hrDone = (a, live) => {
    const S = U.S;
    const s = act && act.of === live ? act : begin(live || {}, a.start);
    const m = act === s ? mon : H.monitor();
    act = null;
    for (let since = s.rec.until, i = 0; i < 8; i++) {
      const list = H.readings(call('hrReadings', since));
      for (const r of list) { since = r[0]; const x = m.add(r); if (x && !held(s.of, x[0])) s.rec.add(x[0], x[1]); }
      if (list.length < 4000) break;
    }
    const hr = H.stats(S, s.rec, { start: a.start, end: a.end, pauses: (a.pauses || []).map(([x, y]) => [a.start + x * 1000, a.start + y * 1000]) });
    if (hr) { a.hr = hr; U.save(); if (U.route.view === 'activity' && U.route.arg === a.id) U.render(); }
    keepUp();
  };

  /* ---------------------------------------------------------------- the number */
  const WAIT = { off: 'Connecting', connecting: 'Connecting', looking: 'Connecting', waiting: 'No signal', live: 'Connecting' };
  // What to say when there's no number.
  function none(why) {
    if (st.status === 'blocked') return st.bluetooth ? 'Not allowed' : 'Bluetooth is off';
    if (why === 'contact') return 'Check it fits snugly';
    return why === 'lost' ? 'No signal' : WAIT[st.status];
  }
  // Seconds of a rest so far, or of a workout or an activity paused; 0 while something's being done.
  function rested() {
    const p = act && act.of.pauses && act.of.pauses.slice(-1)[0];
    const since = ph ? (ph.kind === 'rest' ? ph.at : ph.paused) : p && p[1] == null ? p[0] : 0;
    return since ? (now() - since) / 1000 : 0;
  }
  const tooHigh = () => !!high && now() - high >= 10000;
  // { bpm, sub: the line under it, tip: whether that's a hint, zone, down: how far it has come down in
  // this rest }.
  function face() {
    const m = mon.at(now());
    if (!m.bpm || st.status === 'blocked') return { bpm: null, sub: none(m.why), zone: null };
    const z = H.zone(P(), m.bpm), rest = !!ph && ph.kind === 'rest';
    const tip = rest ? null : tooHigh() ? H.REST_LINE : ph && !ph.paused ? H.hint(ph) : null; // (a rest has a place of its own for the line)
    const d = rest ? ph.top - m.bpm : 0;
    return { bpm: m.bpm, sub: tip || (z ? `Zone ${z.n} \u00b7 ${z.name}` : 'bpm'), tip: !!tip, zone: z, down: d >= 3 ? d : 0 };
  }
  // (A rest's ring has room for the number and how far it's down, or for why there's none.)
  const under = (f, where) => (where !== 'rest' || !f.bpm ? f.sub : f.down ? `Down ${f.down}` : '');
  const inner = (f, where) => `<span class="hr-n">${U.icon('heart')}<b class="rf-num">${f.bpm || '\u2013'}</b></span><span class="hr-s">${U.esc(under(f, where))}</span>`;
  const say = (f) => (f.bpm ? `Heart rate ${f.bpm} beats a minute${f.down ? `, down ${f.down} in this rest` : f.sub !== 'bpm' ? `, ${f.sub.toLowerCase().replace(' \u00b7', ',')}` : ''}` : `Heart rate: ${f.sub.toLowerCase()}`);
  // The player's slots: 'step' (in the figure's corner), 'rest' (in the ring), 'note' (over Up next:
  // the line for a heart rate far too high for a rest). They hold their place whatever's in them, so
  // nothing around them moves. '' with no device.
  U.hrSlot = (where) => {
    if (!st.device || !has()) return '';
    if (where === 'note') return '<div class="pl-hr-note" data-key="hr-note" data-morph="keep" role="status"></div>';
    const f = face();
    return `<div class="pl-hr" data-key="hr-${where}" data-at="${where}"><div class="pl-hr-in" data-morph="keep" role="img" aria-label="${U.esc(say(f))}"${f.bpm ? '' : ' data-none'}${f.tip ? ' data-tip' : ''}${f.zone ? ` data-z="${f.zone.n}"` : ''}>${inner(f, where)}</div></div>`;
  };
  // An activity's tile.
  U.hrTile = () => {
    if (!st.device || !has()) return '';
    const f = face();
    return `<div class="al-m al-m-wide al-hr rf-glass" data-variant="thick" data-interactive data-key="hr-tile"><span class="al-hr-t"><span class="al-m-l">Heart rate</span><span class="al-m-s">${U.esc(f.sub === 'bpm' ? 'From your sensor' : f.sub)}</span></span><span class="al-m-v"><b>${f.bpm || '\u2013'}</b><small>bpm</small></span></div>`;
  };
  // Brought up to date in place, once a second while connected: text only, so nothing is laid out again.
  const text = (el, t) => { if (el && el.textContent !== t) el.textContent = t; };
  const mark = (el, k, v) => { if (v == null || v === false) el.removeAttribute(k); else if (el.getAttribute(k) !== String(v)) el.setAttribute(k, v === true ? '' : v); };
  function paint() {
    if (!on) return;
    const m = mon.at(now());
    if (ph && ph.kind === 'rest' && m.bpm && now() - ph.at < 15000) ph.top = Math.max(ph.top, m.bpm); // (it peaks a moment after the set)
    high = m.bpm && rested() > 20 && H.highAtRest(P(), m.bpm) ? high || now() : 0;
    const f = face();
    for (const el of doc.querySelectorAll('.pl-hr-in')) {
      text(el.querySelector('b'), String(f.bpm || '\u2013'));
      text(el.querySelector('.hr-s'), under(f, el.parentNode.dataset.at));
      mark(el, 'data-none', !f.bpm); mark(el, 'data-tip', !!f.tip); mark(el, 'data-z', f.zone && f.zone.n); mark(el, 'aria-label', say(f));
    }
    const note = doc.querySelector('.pl-hr-note');
    if (note) { const t = tooHigh() ? H.REST_LINE : ''; if (note.textContent !== t) note.innerHTML = t ? `<div class="notice" data-tone="caution">${U.icon('heart')}<span>${U.esc(t)}</span></div>` : ''; }
    const tile = doc.querySelector('.al-hr');
    if (tile) { text(tile.querySelector('b'), String(f.bpm || '\u2013')); text(tile.querySelector('.al-m-s'), f.sub === 'bpm' ? 'From your sensor' : f.sub); }
    if (sheet && seen !== `${step()}|${f.bpm}`) show();
    const r = doc.querySelector('#screen .hr-now');
    if (r) text(r, nowLine());
  }

  /* ---------------------------------------------------------------- afterwards */
  // A workout's heart rate as it's shown: the line, the average, the highest, and the zones folded away.
  function card(l) {
    const h = H.saved(l.hr);
    if (!h) return '';
    const from = h.live ? 'Read live from your watch or strap.' : l.hc && Array.isArray(l.hc.from) && l.hc.from.length ? `From ${l.hc.from.map((s) => U.hrSource(H.cleanName(s))).join(', ')}.` : 'From your watch, through Health Connect.';
    const a = { id: `w${l.day}`, hr: h, noun: 'workout' };
    return `<div class="hr-card hr-work" data-key="hr">
      <div class="ch-head"><span class="t-headline">Heart rate</span><span class="ch-value t-callout rf-num">avg ${h.avg} · highest ${h.max}</span></div>
      ${U.hrChart(a)}
      ${H.zonesOk(P()) && h.zones.some((x) => x > 0) ? U.more('Time in zones', U.hrZones(a), 'hr-zones') : ''}
      <p class="t-caption rf-muted">${U.esc(from)}</p>
    </div>`;
  }
  U.finishParts.push((res) => { const c = res && res.entry && res.entry.hr ? card(res.entry) : ''; return c && `<div class="card hr-finish">${c}</div>`; });
  // In the workout's day on Plan. Without any: where it would come from, for someone whose watch has
  // given Health Connect heart rate before, while it can still arrive.
  let asking = false;
  const connected = () => { const s = HC() && HC().status(); return !!(A().canSession() && HC().connected(s)); };
  const hasWatch = (S) => { const days = (S.health && S.health.days) || {}, t = U.today(); for (let d = t; d > t - 14; d--) if (days[d] && days[d].rhr != null) return true; return false; };
  U.hrLog = (day) => {
    const S = U.S;
    const l = S.log.find((x) => x.type === 'workout' && x.day === day);
    if (!l) return '';
    if (l.hr) return card(l);
    if (!connected() || !hasWatch(S) || now() - l.endedAt > 86400000 || !H.when(S, l)) return '';
    if (H.due(S, now()).includes(l)) setTimeout(() => fill(), 0);
    return `<div class="hr-work hr-wait" data-key="hr"><p class="t-footnote rf-muted">${asking ? 'Checking Health Connect for your heart rate\u2026' : 'No heart rate from your watch yet. It can take a while to reach Health Connect.'}</p>${asking ? '' : `<button type="button" class="rf-btn" data-variant="plain" data-size="sm" data-act="hrCheck" data-arg="${day}">${U.icon('refresh')}Check again</button>`}</div>`;
  };
  const planShows = () => U.route && !U.route.view && U.route.tab === 'plan' && U.els().playerEl.hidden;
  // Asks Health Connect about the last day's workouts that have none (only: one of them, asked for by hand).
  async function fill(only) {
    const S = U.S;
    if (asking || !S || !connected()) return 0;
    const list = only ? [only] : H.due(S, now());
    if (!list.length) return 0;
    asking = true;
    if (planShows()) U.render();
    let n = 0;
    for (const l of list) {
      const w = H.when(S, l);
      let res = null;
      try { res = w && await A().hcSession(w); } catch (e) { res = null; }
      if (U.S !== S || !S.log.includes(l)) break;
      if (H.fill(S, l, res, now())) n++;
    }
    asking = false;
    if (U.S !== S) return n;
    U.save();
    if (planShows()) U.render();
    return n;
  }
  U.hrFill = () => fill();
  U.act.hrCheck = async (el) => {
    const l = U.S.log.find((x) => x.type === 'workout' && x.day === Number(el.dataset.arg));
    if (!l || l.hr) return;
    U.haptic('tap');
    if (await fill(l)) U.toast('Heart rate added', 'positive', `Average ${l.hr.avg}, highest ${l.hr.max}`);
    else U.toast('Nothing from your watch yet', 'neutral', 'Its own app has to send the workout to Health Connect first.');
  };

  /* ---------------------------------------------------------------- Settings: While you train */
  const nowLine = () => {
    const m = mon.at(now());
    const b = st.battery != null ? ` · battery ${st.battery}%` : '';
    if (st.status === 'blocked') return st.bluetooth ? 'Needs permission' : 'Bluetooth is off';
    if (m.bpm) return `${m.bpm} bpm now${b}`;
    if (st.status === 'live') return `${m.why === 'contact' ? 'Connected. Check it fits snugly' : 'Connected'}${b}`;
    return st.tries > 1 ? 'Not in reach. Is its heart rate sharing on?' : st.status === 'off' ? 'Connects when you train' : 'Connecting\u2026';
  };
  U.hrPage = (S, k) => {
    const title = k.head('train-hr', 'Heart rate');
    if (!has() || !st.supported) return title + k.form('train', U.row({ key: 'hr-app', title: 'Live heart rate', sub: has() ? 'This phone has no Bluetooth it can use' : 'In the Gradient Health app on Android' }));
    if (!on) st = H.state(call('hrState'));
    const words = 'heart rate bpm pulse watch strap bluetooth zones garmin polar coros pixel galaxy connect';
    const btn = (act, label, tone) => `<button type="button" class="rf-btn" data-size="sm"${tone ? ` data-tone="${tone}"` : ''} data-act="${act}">${label}</button>`;
    const row = (key, t, sub, b) => `<li data-key="${key}" data-title="${U.esc(t)}" data-keywords="${words}"><div class="rf-list-row"><span class="rf-list-text"><span class="rf-list-title">${U.esc(t)}</span><span class="rf-list-sub${key === 'hr-device' ? ' hr-now' : ''}">${U.esc(sub)}</span></span>${b}</div></li>`;
    setTimeout(keepUp, 0);
    const asks = st.device && st.status === 'blocked' ? (st.bluetooth ? btn('hrConnect', 'Allow') : btn('hrBluetooth', 'Turn on')) : '';
    const canHc = st.device && HC() && HC().connected(HC().status()) && S.health.write !== false && HC().canWrite() && !(HC().granted() || []).includes('writeHeartRate');
    return title + k.form('train', (st.device
      ? row('hr-device', st.device, nowLine(), asks || btn('hrForget', 'Disconnect', 'critical'))
      : row('hr-connect', 'Watch or chest strap', 'See your heart rate on screen while you train', btn('hrConnect', 'Connect')))
      + (canHc ? row('hr-hc', 'Save it to Health Connect', 'With the workout it came from', btn('hrAllowHc', 'Allow')) : '')
      + k.kw(U.row({ key: 'hr-works', title: 'What works', sub: 'Which watches and straps, and how to turn sharing on', act: 'hrWorks', chevron: true }), words))
      + k.foot('train', 'It connects when a workout or an activity opens and lets go when it ends. Your heart rate stays on this phone. It\'s only an estimate: how hard it feels is still the best guide.');
  };
  const redraw = () => { if (onPage() && !sheet) U.render(); };

  // What can share its heart rate, and how. (Checked against each maker's own help pages, Dec 2026.)
  const WORKS = [
    ['Pixel Watch 2 and newer', 'On the watch, swipe down and tap Connected Fitness, then Connect.'],
    ['Garmin', 'Turn on Broadcast Heart Rate in the watch\'s heart rate settings.'],
    ['Polar', 'Start a session on the watch and share heart rate with other devices.'],
    ['COROS', 'Hold the back button, then Toolbox, Broadcast HR.'],
    ['Some Huawei watches', 'Settings, then HR Data Broadcasts, if your watch has it.'],
    ['Most chest straps and arm bands', 'Put it on. It shares by itself once it feels your pulse.'],
  ];
  const GALAXY = 'Galaxy Watch doesn\'t seem to share its heart rate by itself. It needs a watch app that broadcasts it over Bluetooth, such as Heart for Bluetooth. Without one, a workout you also record in Samsung Health gets its heart rate afterwards, through Health Connect.';
  U.act.hrWorks = () => U.sheet({
    title: 'What works', size: 'auto', cls: 'hr-works',
    body: `<p class="sheet-pad t-callout rf-muted">Anything that shares heart rate the standard Bluetooth way, once its sharing is on.</p>
      <ul class="rf-list">${WORKS.map(([t, s]) => U.row({ title: U.esc(t), sub: U.esc(s) })).join('')}</ul>
      <div class="sheet-pad"><div class="notice" data-tone="info">${U.icon('info')}<span>${U.esc(GALAXY)}</span></div>
      <p class="t-footnote rf-muted">Some watches drop the connection to their own app while they share.</p></div>`,
  });

  /* ---------------------------------------------------------------- connecting */
  // One sheet, whose content follows what Android says: allow, turn Bluetooth on, looking, pick one,
  // connecting, the first number. asked: the permission has been asked for ('now': its answer is on
  // its way). chosen: the one picked.
  let asked = false, chosen = null, looked = false, seen = '';
  function step() {
    if (!st.supported) return 'none';
    if (st.allowed !== 'granted') return st.allowed === 'denied' ? 'denied' : 'ask';
    if (!st.bluetooth) return 'off';
    if (chosen) return mon.at(now()).bpm ? 'done' : st.unfit ? 'unfit' : st.tries >= 2 ? 'failed' : 'connecting';
    if (!st.location) return 'location';
    return st.picking ? (st.found.length ? 'pick' : 'looking') : !looked ? 'looking' : st.found.length ? 'pick' : 'nothing';
  }
  const before31 = () => { const m = /Android (\d+)/.exec((G.navigator && G.navigator.userAgent) || ''); return !!m && Number(m[1]) < 12; };
  function view() {
    const s = step(), f = mon.at(now());
    const main = (act, label, v) => `<button type="button" class="rf-btn${v ? '' : ' rf-glass'}" data-variant="${v || 'tinted'}" data-size="lg" data-act="${act}">${label}</button>`;
    const box = (icon, title, text, btns, cls) => `<div class="sheet-pad hr-step${cls ? ` ${cls}` : ''}" data-key="hr-${s}">${icon}<h3 class="t-title-3">${U.esc(title)}</h3>${text ? `<p class="t-callout rf-muted">${U.esc(text)}</p>` : ''}${btns ? `<div class="hr-btns">${btns}</div>` : ''}</div>`;
    const ic = (i, tone) => `<span class="rf-list-icon hr-ic" data-tone="${tone || 'rose'}">${U.icon(i)}</span>`;
    const spin = '<span class="rf-spinner"><i></i></span>';
    const loc = before31();
    if (s === 'none') return box(ic('heart'), 'This phone can\'t', 'It has no Bluetooth the app can use.');
    if (s === 'ask') return box(ic('heart'), asked === true ? 'Not allowed yet' : 'Allow nearby devices', loc ? 'This version of Android lets an app look for Bluetooth devices only with your location allowed. The app doesn\'t use it for anything else here.' : 'Android asks so the app can find your watch or strap. It\'s never used for your location.', main('hrAllow', asked === true ? 'Try again' : 'Continue'));
    if (s === 'denied') return box(ic('heart'), 'Not allowed', `Android won't ask again. Allow ${loc ? 'Location' : 'Nearby devices'} for Gradient Health in its settings, under Permissions.`, main('hrSettings', 'Open settings'));
    if (s === 'off') return box(ic('heart'), 'Bluetooth is off', 'Turn it on to find your watch or strap.', main('hrBluetooth', 'Turn on Bluetooth'));
    if (s === 'location') return box(ic('pin', 'sky'), 'Location is off', 'This version of Android finds Bluetooth devices only with location on. Swipe down from the top to turn it on.', main('hrLook', 'Try again'));
    if (s === 'looking') return box(spin, 'Looking for your watch or strap', 'Turn on its heart rate sharing and keep it close. A strap has to be on to show up.', main('hrWorks', 'How to turn it on', 'plain'));
    if (s === 'nothing') return box(ic('search', 'sky'), 'Nothing found', 'Check that heart rate sharing is on and it isn\'t connected to something else. A Galaxy Watch needs an app for it.', main('hrLook', 'Look again') + main('hrWorks', 'What works', 'plain'));
    if (s === 'pick') {
      return `<div class="sheet-pad hr-pick-head" data-key="hr-pick"><p class="t-callout rf-muted">Pick yours.</p></div>
        <ul class="rf-list" data-key="hr-list">${st.found.map((x) => U.row({ key: `hr-${x.n}`, icon: 'heart', tone: 'rose', title: U.esc(x.name), sub: x.near ? 'Close by' : 'Further away', act: 'hrChoose', arg: x.n, chevron: true })).join('')}</ul>
        <div class="sheet-pad hr-more" data-key="hr-more">${st.picking ? `<span class="rf-spinner" data-size="sm"><i></i></span><span class="t-footnote rf-muted">Still looking</span>` : main('hrLook', 'Look again', 'plain')}</div>`;
    }
    if (s === 'connecting') return box(spin, `Connecting to ${chosen}`, 'Android may ask to pair with it. Keep it close.');
    if (s === 'unfit') return box(ic('heart'), 'No heart rate from it', `${chosen} connected but isn't sharing its heart rate. Turn sharing on, then look again.`, main('hrLook', 'Look again') + main('hrWorks', 'What works', 'plain'));
    if (s === 'failed') return box(ic('heart'), 'Couldn\'t connect', `${chosen} didn't answer. Keep it close, check that sharing is still on, and look again.`, main('hrLook', 'Look again'));
    return box(`<span class="hr-first rf-num">${U.icon('heart')}<b>${f.bpm}</b></span>`, `${chosen} is connected`, 'Your heart rate shows while you train, and a graph of it when you finish.', main('hrClose', 'Done'), 'is-done');
  }
  let wasDone = false;
  function show() {
    if (!sheet || sheet.closed) return;
    const s = step();
    seen = `${s}|${mon.at(now()).bpm}`;
    sheet.update(view());
    if (s === 'done' && !wasDone) { wasDone = true; U.haptic('success'); }
  }
  const look = () => { chosen = null; looked = false; wasDone = false; mon.reset(); call('hrLook', true); setTimeout(() => { looked = true; if (sheet) show(); }, 1500); };
  U.act.hrConnect = () => {
    if (sheet) return;
    st = H.state(call('hrState'));
    asked = false; chosen = null; looked = false; wasDone = false;
    sheet = U.sheet({ title: 'Heart rate', size: 'fit', cls: 'hr-sheet', body: view(), onClose: () => { sheet = null; call('hrLook', false); st = H.state(call('hrState')); keepUp(); redraw(); } });
    keepUp();
    if (ready()) look();
  };
  U.act.hrAllow = () => { U.haptic('tap'); asked = 'now'; call('hrRequest'); };
  U.act.hrSettings = () => { U.haptic('tap'); call('actOpenSettings'); };
  U.act.hrBluetooth = () => { U.haptic('tap'); call('hrBluetooth'); };
  U.act.hrLook = () => { U.haptic('tap'); look(); show(); };
  U.act.hrChoose = (el) => {
    const x = st.found.find((f) => f.n === Number(el.dataset.arg));
    if (!x || call('hrChoose', x.n) !== true) return;
    U.haptic('select');
    chosen = x.name;
    mon.reset();
    st.tries = 0; st.unfit = false;
    show();
  };
  U.act.hrClose = () => { if (sheet) sheet.close('ok'); };
  U.act.hrForget = async () => {
    if (!(await U.confirm(`Disconnect ${st.device}?`, 'Your heart rate won\'t show while you train. What\'s saved with your workouts stays.', 'Disconnect', 'critical', 'heart'))) return;
    call('hrForget');
    st = Object.assign({}, st, { device: null, status: 'off', battery: null });
    mon.reset();
    U.haptic('remove');
    keepUp();
    U.render();
  };
  U.act.hrAllowHc = async () => {
    U.haptic('tap');
    U.S.health.status = await HC().request(U.S);
    if ((HC().granted() || []).includes('writeHeartRate')) U.toast('Heart rate goes with your workouts', 'positive');
    else U.toast('Not allowed yet', 'caution', 'Turn on Heart rate under Gradient Health in Health Connect.', { label: 'Open', onClick: () => HC().openSettings() });
    redraw();
  };

  // (For the tests.)
  H.page = { state: () => st, face, monitor: mon, phase: () => ph, wanted, on: () => on };
  if ((U.live && U.live.last && U.live.last.start) || (U.actIsLive && U.actIsLive())) U.hrStart();
})(typeof window !== 'undefined' ? window : globalThis);
