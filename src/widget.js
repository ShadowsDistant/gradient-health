/* Home-screen widgets, the page's side (GH.widget, a part that loads a moment after launch in the
 * Android app): what the widgets show, worked out here and handed to the app
 * (AndroidBridge.widgetSnapshot), which keeps it and draws the widgets from it with no page running
 * (android/src/.../Widgets.java).
 *
 * snapshot(S, now) is pure: { v, at, key, state: 'ok' | 'setup' (no plan yet) | 'off' (workouts
 * off), from (the day number of days[0]), roll (the hour a day starts), units, look, days }. days
 * holds the next 14, each as the app would show it on that day if it isn't opened before then:
 *   { kind: 'workout' | 'done' | 'light' | 'rest' | 'none', title? (a light day's too: "Walk and a
 *     standing flow"), min?, active?, did? (a light day's walk and flow are both done),
 *     next?: { in (days until the workout after this day), title, min }, streak, week }
 * week is that day's week, Monday first: d a workout done, L a light day done, w a workout to come,
 * l a light day, r a rest day, m missed, f missed with the streak kept, - before the plan.
 *
 * One entry per day, not one list counted down: a workout that isn't done moves on a day in the
 * app, the week's last ones drop off and a streak ends, so what tomorrow shows (with nothing done
 * meanwhile) is worked out from tomorrow's calendar, as Plan would (GH.planWeek(S, tomorrow)).
 * Android only finds today's entry and says "Today", "Tomorrow" or "Thu"; a day past the 14 has
 * none, and the widgets then ask to be opened.
 *
 * The hand-off: after each saved change (a few seconds later, a piece at a time while the page is
 * idle), when the app comes back, and at once as it's left, so the home screen is right by the time
 * it shows. Nothing is worked out or sent when nothing the widgets show has changed (key).
 * A widget's tap comes back as window.__gh.onWidgetTap, or AndroidBridge.widgetTap() for the one the
 * app was started from: Today, or straight into what today holds (the workout, or a light day's
 * mobility or walk: U.todayStart, as Today's own button).
 */
(function (G) {
  'use strict';
  const GH = G.GH || (G.GH = {});
  const B = () => GH.brain;

  const DAYS = 14;
  const LOOKS = ['frosted', 'clear', 'solid'];
  const KIND = { done: 'done', today: 'workout', light: 'light', rest: 'rest' };
  const MARK = { done: 'd', today: 'w', workout: 'w', light: 'l', rest: 'r', missed: 'm', frozen: 'f', before: '-' };
  const TITLE_MAX = 60;

  const num = (v) => typeof v === 'number' && Number.isFinite(v);
  // One line of plain words (a plan's day can be named anything).
  const text = (s) => (typeof s === 'string' ? s : '').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, TITLE_MAX).trim();
  const rollOf = (S) => { const r = S && S.profile && S.profile.prefs ? S.profile.prefs.rollHour : null; return num(r) && r >= 0 && r <= 23 ? Math.floor(r) : 4; };
  // The look picked in Settings (profile.prefs.widgetLook), frosted until one is.
  const look = (S) => { const v = S && S.profile && S.profile.prefs ? S.profile.prefs.widgetLook : null; return LOOKS.includes(v) ? v : 'frosted'; };

  /* ---------------------------------------------------------------- one day */
  // What's worked out is kept while the plan stays as it is (GH.brain's own stamp): a day's entry by
  // its day number, and a workout's minutes by its week and which of the plan's days it is.
  const kept = new WeakMap(); // S -> { stamp, views: Map(day -> entry), mins: Map }
  function cacheOf(S) {
    const stamp = B().stateStamp(S);
    let c = kept.get(S);
    if (!c || c.stamp !== stamp) kept.set(S, (c = { stamp, views: new Map(), mins: new Map() }));
    return c;
  }

  // A workout's minutes, as Plan says them: its session built as Plan builds a day ahead (without
  // today's readiness), for this week and the next. A later week takes the same day of the plan from
  // a week already built, and failing that the time set for a session. The same workout moved a day
  // within its week is as long, so it's built once.
  function minutes(S, c, cal, d, tpl, today) {
    const b = B();
    const ws = b.weekStart(d);
    const week = cal && cal.weeks ? cal.weeks[ws] : null;
    const key = `${ws}|${week && week.phase ? week.phase.mult : ''}|${tpl}`;
    if (c.mins.has(key)) return c.mins.get(key);
    let m = null;
    if (ws <= b.weekStart(today) + 7) {
      try { m = b.buildSession(S, d, tpl, { cal, noReadiness: true }).estimateMin; } catch (e) { m = null; }
    } else {
      for (const [k, v] of c.mins) if (k.endsWith(`|${tpl}`)) m = v;
    }
    if (!num(m) || m <= 0) { const set = b.settingsAt(S, d); m = (set && set.minutes) || S.profile.minutes || 25; }
    m = Math.max(1, Math.round(m));
    c.mins.set(key, m);
    return m;
  }

  // Day D as the app would show it then (today, when D is today).
  function view(S, c, D, today) {
    const b = B();
    const w = GH.planWeek(S, D);
    const cal = b.calendar(S, D);
    const e = w.days[D - w.ws];
    // Today's own minutes are the session's as Today shows it (shorter after a bad night, or the
    // one in progress); any other day's are Plan's.
    const min = (x) => {
      if (x.day === today && D === today) { let m = null; try { m = x.estimateMin; } catch (err) { m = null; } if (num(m) && m > 0) return Math.round(m); }
      return minutes(S, c, cal, x.day, x.tpl, today);
    };
    // (Its name as its minutes: the session's for this week and next, the week's own after that.)
    const name = (x) => text(b.weekStart(x.day) <= b.weekStart(today) + 7 ? x.title : x.about) || 'Workout';
    const v = {
      kind: KIND[e.kind] || 'none',
      streak: Math.max(0, Math.round((w.streak && w.streak.current) || 0)),
      week: w.days.map((x) => (x.light && x.light.done ? 'L' : MARK[x.kind] || 'r')).join(''),
    };
    if (e.kind === 'today') {
      v.title = name(e);
      v.min = min(e);
      if (D === today && S.active && S.active.day === today) v.active = true;
    } else if (e.kind === 'done') v.title = text(e.title);
    else if (e.kind === 'light' && e.light) { v.title = text(e.light.plan.title); if (e.light.done) v.did = true; }
    // The workout after this day: later this week, or in next week's plan.
    const nx = w.days.concat(w.next.days).find((x) => x.day > D && x.kind === 'workout');
    if (nx) v.next = { in: nx.day - D, title: name(nx), min: min(nx) };
    return v;
  }

  /* ---------------------------------------------------------------- the snapshot */
  function base(S, now) {
    const at = num(now) ? now : Date.now();
    const p = S && S.profile ? S.profile : null;
    const roll = rollOf(S);
    return {
      v: 1, at, key: '',
      state: !p || !p.onboarded || p.startDay == null || !GH.planWeek ? 'setup' : p.workouts === false ? 'off' : 'ok',
      from: B().dayOf(at, roll), roll, units: p && p.units === 'kg' ? 'kg' : 'lb', look: look(S), days: [],
    };
  }

  // What a snapshot is made from, in short: the same key, the same snapshot (but for its time).
  function hash(s) {
    let a = 5381, b = 52711;
    for (let i = 0; i < s.length; i++) { const ch = s.charCodeAt(i); a = (a * 33) ^ ch; b = (b * 31) ^ ch; }
    return (a >>> 0).toString(36) + (b >>> 0).toString(36);
  }
  function key(S, now) {
    const o = base(S, now);
    if (o.state !== 'ok') return `${o.state}.${o.look}`;
    const b = B();
    const active = S.active && S.active.day === o.from ? 1 : 0;
    return hash([o.from, o.roll, o.units, o.look, active, JSON.stringify(b.dayStamp(S, o.from)), b.stateStamp(S)].join('|'));
  }

  // The snapshot a piece at a time (one day's entry, then a yield), for idle moments: its last
  // value is the snapshot. The furthest day first, so today's is the last one worked out and the
  // plan's own caches (Plan's week, the calendar) end on today, where the screens want them.
  // (Building a session can start an exercise's progress, which changes the plan's stamp: what was
  // worked out before then is worked out again, three times at most.)
  function* work(S, now) {
    const out = base(S, now);
    out.key = key(S, out.at);
    if (out.state !== 'ok') return out;
    const today = out.from;
    let c = cacheOf(S);
    for (let pass = 0; pass < 3; pass++) {
      for (const d of [...c.views.keys()]) if (d < today || d >= today + DAYS) c.views.delete(d);
      for (let k = DAYS - 1; k >= 0; k--) {
        const D = today + k;
        if (k && c.views.has(D)) continue;
        c.views.set(D, view(S, c, D, today));
        yield;
      }
      const now2 = cacheOf(S);
      if (now2 === c) break;
      c = now2;
    }
    for (let k = 0; k < DAYS; k++) { const v = c.views.get(today + k); if (v) out.days.push(v); else break; }
    out.key = key(S, out.at);
    return out;
  }
  function snapshot(S, now) {
    const it = work(S, now);
    let r = it.next();
    while (!r.done) r = it.next();
    return r.value;
  }

  GH.widget = { DAYS, LOOKS, look, key, work, snapshot };

  /* ---------------------------------------------------------------- the hand-off */
  const doc = G.document;
  const U = GH.ui;
  const bridge = () => G.AndroidBridge || null;
  const can = () => { const b = bridge(); return !!(b && typeof b.widgetSnapshot === 'function'); };
  if (!doc || !U || !can()) return;

  const parse = (v) => { if (v && typeof v === 'object') return v; try { const o = JSON.parse(v || 'null'); return o && typeof o === 'object' ? o : null; } catch (e) { return null; } };
  // { pin: the home screen can be asked to add one, next, week: how many are placed, key }.
  const state = () => { let v = null; try { v = bridge().widgetState(); } catch (e) { v = null; } return Object.assign({ pin: false, next: 0, week: 0, key: '' }, parse(v) || {}); };
  const idle = (fn) => (G.requestIdleCallback ? G.requestIdleCallback(fn, { timeout: 2000 }) : setTimeout(fn, 200));
  const WAIT_MS = 3000;

  let sent = state().key || null; // the key of the snapshot Android has
  let sentDays = null; // and what it holds, once this page has handed one over
  let job = null; // a snapshot being worked out a piece at a time
  let timer = 0;
  const current = () => (U.S && U.S.profile ? U.S : null);
  // The app is up (its page laid out, its state read): before that, no state doesn't mean no plan.
  const booted = () => { const els = U.els ? U.els() : null; return !!(els && els.screen); };
  function hand(snap) {
    // A new key with the same days in it (a night's sleep came in and today's workout is as long as
    // it was): Android has it already, and the widgets needn't be drawn again.
    const days = JSON.stringify(Object.assign({}, snap, { at: 0, key: '' }));
    if (days === sentDays) { sent = snap.key; return; }
    try { if (bridge().widgetSnapshot(JSON.stringify(snap))) { sent = snap.key; sentDays = days; } } catch (e) { /* the next one goes through */ }
  }
  const due = () => key(current(), Date.now()) !== sent;
  // Nothing is worked out under the workout player or set-up (their frames come first).
  function busy() {
    const els = U.els ? U.els() : null;
    return !!(els && ((els.playerEl && !els.playerEl.hidden) || (els.onboardEl && !els.onboardEl.hidden)));
  }
  // A while after the last change, in idle moments.
  function soon(ms) {
    clearTimeout(timer);
    timer = setTimeout(start, ms == null ? WAIT_MS : ms);
  }
  function start() {
    timer = 0;
    if (!booted()) { soon(1000); return; }
    // Out of sight (a background sync saved something), there's no frame to keep: now.
    if (doc.hidden) { flush(); return; }
    if (job || !due()) return;
    if (busy()) { soon(WAIT_MS); return; }
    const S = current();
    job = { S, it: work(S, Date.now()) };
    step(job);
  }
  function step(j) {
    const run = () => idle(() => {
      if (job !== j) return;
      if (current() !== j.S) { job = null; soon(); return; }
      if (busy()) { setTimeout(() => { if (job === j) step(j); }, WAIT_MS); return; }
      // (An idle moment can come up to two seconds after the page went quiet: not if a finger is
      // back on it by then.)
      if (U.quiet && !U.quiet()) { step(j); return; }
      let r;
      try { r = j.it.next(); } catch (e) { job = null; if (G.console) G.console.error(e); return; }
      if (!r.done) { step(j); return; }
      job = null;
      hand(r.value);
      if (due()) soon(); // it changed meanwhile
    });
    if (U.whenQuiet) U.whenQuiet(run); else run();
  }
  // The app is being left: what's changed is worked out and handed over now.
  function flush() {
    clearTimeout(timer);
    timer = 0;
    job = null;
    if (!booted() || !due()) return;
    try { hand(snapshot(current(), Date.now())); } catch (e) { if (G.console) G.console.error(e); }
  }
  GH.widget.state = state;
  GH.widget.flush = flush;

  doc.addEventListener('gh-change', () => soon());
  doc.addEventListener('visibilitychange', () => { if (doc.visibilityState === 'hidden') flush(); else soon(1500); });
  const P = GH.platform;
  if (P && P.on) { P.on('pause', flush); P.on('resume', () => soon(1500)); }
  const prevOnboarding = U.afterOnboarding;
  U.afterOnboarding = () => { if (prevOnboarding) prevOnboarding(); soon(); };
  // Reset everything: Android forgets what the widgets showed, now.
  if (GH.store && GH.store.clear) {
    const clear = GH.store.clear;
    GH.store.clear = function () {
      const r = clear.apply(this, arguments);
      clearTimeout(timer); timer = 0; job = null;
      try { bridge().widgetSnapshot(''); sent = null; sentDays = null; } catch (e) { /* the next launch says so */ }
      return r;
    };
  }

  /* ---------------------------------------------------------------- a widget tapped */
  // Today, or today's workout started (or picked up) as Today's own button would. A sheet that
  // opened by itself at launch (What's new) is read first; set-up and a workout on screen stay.
  let lastTap = 0;
  function open(startIt, tries) {
    // (A tap that started the app can get here before the app is up.)
    if (!booted()) { if (tries < 25) setTimeout(() => open(startIt, tries + 1), 400); return; }
    const S = current();
    if (!S || !S.profile.onboarded || busy()) return;
    const top = U.topSheet ? U.topSheet() : null;
    const waiting = !!((top && !top.closed) || doc.querySelector('dialog[open]'));
    if (startIt && waiting && tries < 150) { setTimeout(() => open(startIt, tries + 1), 400); return; }
    if (U.go && !(U.route && U.route.tab === 'today' && !U.route.view)) U.go('today', true);
    if (!startIt || waiting) return;
    // (What Today's own button starts: the workout, or on a light day its mobility, then its walk.)
    if (U.todayStart && (!S.active || S.active.day === U.today())) { const go = U.todayStart(S, U.today()); if (go) U.act[go.act](); }
  }
  function tap(t) {
    if (!t || !num(t.id) || t.id === lastTap) return;
    lastTap = t.id;
    if (num(t.at) && Math.abs(Date.now() - t.at) > 60000) return; // one from before, never taken
    open(t.target === 'start', 0);
  }
  const hooks = G.__gh || (G.__gh = {});
  hooks.onWidgetTap = (t) => { tap(parse(t)); return true; };
  try { tap(parse(bridge().widgetTap())); } catch (e) { /* none */ }

  soon(800);
})(typeof window !== 'undefined' ? window : globalThis);
