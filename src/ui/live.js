/* While you train, the page's side (the 'live' part; what's said and shown is worked out in
 * src/live.js): the voice coach and the lock-screen controls.
 * - The workout player's events come in through U.liveEvent (U.live in src/ui/core.js forwards them,
 *   and keeps the ones sent while this part was loading). Each goes to the coach, then the mouth is
 *   asked what to say and the notification is brought up to date.
 * - The voice is Android's text-to-speech through the app (AndroidBridge.liveSay: it turns music
 *   down while it speaks and gives it back, and stays quiet when the media volume is off), else the
 *   browser's own where it has one, else none. One line at a time: the next one goes when Android
 *   says the last has ended (window.__gh.onLive('said', ...)).
 * - The lock-screen controls are a notification the Android app shows while a workout is open
 *   (AndroidBridge.liveCard, LiveService.java). Its buttons come back as window.__gh.onLive('next' |
 *   'pause' | 'resume') and go to U.player.command. Android keeps the countdown's end: if it ends
 *   with the page asleep, Android wakes the page ('tick') and, if nothing new has come a moment
 *   later, says or buzzes the end itself.
 * - Settings' While you train page (U.livePage) and the two rows in the player's menu
 *   (U.act.liveToggle; the rows themselves are U.liveMenu in src/ui/lazy.js). The notification
 *   permission is asked for only when the lock-screen controls are turned on.
 * Nothing here changes the workout: it only sends the player commands.
 */
(function (G) {
  'use strict';
  const GH = G.GH || (G.GH = {});
  const U = GH.ui = GH.ui || {};
  U.act = U.act || {}; U.on = U.on || {};
  const L = GH.live;
  if (!L || !L.coach) return;
  const doc = G.document;
  const hooks = G.__gh || (G.__gh = {});
  const bridge = () => G.AndroidBridge || null;
  const has = (fn) => { const b = bridge(); return !!(b && typeof b[fn] === 'function'); };
  const call = (fn, ...args) => { try { return has(fn) ? bridge()[fn](...args) : undefined; } catch (e) { return undefined; } };
  const now = () => Date.now();
  const parse = (v) => { if (v && typeof v === 'object') return v; try { const o = JSON.parse(v || 'null'); return o && typeof o === 'object' ? o : null; } catch (e) { return null; } };
  const KEYS = ['voice', 'moves', 'counts', 'cues', 'lock'];

  /* ---------------------------------------------------------------- settings */
  let replaying = false; // events from before this part was in: followed, not said
  const prefs = () => { const p = L.prefs(U.S); if (replaying) p.voice = false; return p; };
  function setPref(k, v) {
    const pr = U.S.profile.prefs;
    if (!pr.live || typeof pr.live !== 'object') pr.live = {};
    pr.live[k] = !!v;
    U.save();
  }
  const c = L.coach({ prefs });

  /* ---------------------------------------------------------------- what Android says */
  // { voice: 'ready' | 'starting' | 'none' | 'off', volume: 0 to 1 (the media volume), notifications:
  // 'granted' | 'ask' | 'denied' } from the app; in a browser, {}.
  const phone = () => parse(call('liveState')) || {};
  const canSpeak = () => has('liveSay') || !!(G.speechSynthesis && G.SpeechSynthesisUtterance);
  const canLock = () => has('liveCard');
  let allowed = null; // the notification permission as last asked (read again when the app comes back)
  const perm = () => (allowed == null ? (allowed = phone().notifications || 'granted') : allowed);

  /* ---------------------------------------------------------------- the voice */
  let seq = 0;
  let current = null; // the line being said: { id, key, then }
  function speak(line, then) {
    const id = `v${++seq}`;
    current = { id, key: line.key, then };
    if (has('liveSay')) { if (call('liveSay', id, line.text, Math.round(line.hold || 0)) !== true) said(id, false, 'none'); return; }
    try {
      const u = new G.SpeechSynthesisUtterance(line.text);
      u.lang = 'en-US';
      u.onend = () => said(id, true);
      u.onerror = () => said(id, false);
      G.speechSynthesis.speak(u);
    } catch (e) { said(id, false); }
  }
  function hush() {
    current = null;
    if (has('liveHush')) call('liveHush');
    else { try { if (G.speechSynthesis) G.speechSynthesis.cancel(); } catch (e) { /* nothing was being said */ } }
  }
  // A line has ended (or couldn't be said: why is 'muted' with the volume off, 'none' with no voice).
  function said(id, ok, why) {
    const cur = current;
    if (!cur || cur.id !== id) return;
    current = null;
    if (cur.then) cur.then(ok !== false, why);
    else c.done(now(), cur.key);
    pump();
  }
  // The engine takes a moment to start: it's started as a workout opens, and let go a while after.
  let warmOff = 0;
  function warm(on) {
    clearTimeout(warmOff);
    if (on) call('liveVoice', true);
    else warmOff = setTimeout(() => call('liveVoice', false), 20000);
  }

  // The mouth: what the coach has to say now, then again at the time it names (and when a line
  // ends). With the page out of sight its own timers run late or not at all, so while the
  // notification is up Android wakes it at that time too.
  let timer = 0, pumping = false, wokeFor = 0;
  let shown = ''; // the notification Android has, as it was sent ('' for none; null: Android's own)
  let sentEnd = 0; // the countdown's end as sent: one that moves by a few tenths isn't sent again
  let noPause = false; // the player said it can't pause: the button goes
  function pump() {
    if (pumping) return;
    pumping = true;
    let wake = null;
    try {
      for (let i = 0; i < 20; i++) {
        const r = c.next(now());
        if (r.hush && current && !current.then) hush();
        if (r.say && current && current.then) { c.done(now(), r.say.key); continue; } // (a test line is on: the coach's is let go)
        if (r.say) { speak(r.say); continue; }
        wake = r.wake;
        break;
      }
    } finally { pumping = false; }
    clearTimeout(timer);
    timer = 0;
    // (Also once a countdown has run out, so the notification stops counting if nothing new came.)
    const card = c.card(now());
    const over = card && card.endAt ? card.endAt + 900 : null;
    const at = wake != null && over != null ? Math.min(wake, over) : wake != null ? wake : over;
    if (at != null) timer = setTimeout(tick, Math.max(0, at - now()) + 5);
    const forAndroid = at != null && shown && doc && doc.hidden ? Math.round(at) : 0;
    if (forAndroid !== wokeFor && has('liveWake')) { wokeFor = forAndroid; call('liveWake', forAndroid); }
  }
  function tick() { sync(); pump(); }
  // Once for all the events of one moment (a rest's end and the next step come together).
  let due = false;
  function soon() {
    if (due) return;
    due = true;
    Promise.resolve().then(() => { due = false; tick(); });
  }

  /* ---------------------------------------------------------------- the notification */
  function sync() {
    if (!canLock()) return;
    let card = c.card(now());
    if (card && perm() !== 'granted') card = null;
    if (card) {
      if (card.endAt && sentEnd && Math.abs(card.endAt - sentEnd) < 700) card.endAt = sentEnd;
      sentEnd = card.endAt;
      if (noPause && card.pause === 'pause') card.pause = null;
      card.buzz = !!(U.S && U.S.profile.prefs.vibrate !== false);
      card.on = true;
    } else sentEnd = 0;
    const json = card ? JSON.stringify(card) : '';
    if (json === shown) return;
    shown = json;
    call('liveCard', json || '{"on":false}');
  }
  // A button on the notification. A command the player turns down: Done or Next says to open the
  // app (the player is somewhere the notification can't follow), and Pause just goes.
  function command(name) {
    let ok = false;
    try { ok = !!(U.player && U.player.command && U.player.command(name)); } catch (e) { ok = false; }
    if (!ok && name === 'next') c.refused();
    if (!ok && name === 'pause') noPause = true;
    tick();
    return ok;
  }
  // From Android (LiveService.java): a button, a line that ended, or its clock. On a tick the player
  // is asked to look at its own clock too ('sync': it answers false if it doesn't know the word).
  hooks.onLive = (name, arg) => {
    if (name === 'next' || name === 'pause' || name === 'resume') command(name);
    else if (name === 'said') { const a = parse(arg) || {}; said(String(a.id || ''), a.ok !== false, a.why); }
    else if (name === 'tick') { try { if (U.player && U.player.command) U.player.command('sync'); } catch (e) { /* not a command it has */ } tick(); }
    else if (name === 'ended') { // Android said or buzzed the end itself, and shows it: the notification is its own now
      const was = parse(shown);
      if (was && was.end && was.end.say) c.ended(now());
      shown = null;
      tick();
    }
    else if (name === 'stopped') { shown = ''; sentEnd = 0; } // Android put the notification away (left alone a long while)
    return true;
  };

  /* ---------------------------------------------------------------- the events */
  U.liveEvent = (type, data, t) => {
    c.event(type, data, t || now());
    if (type === 'start' && prefs().voice) warm(true);
    if (type === 'done' || type === 'close') warm(false);
    soon();
  };
  // Turned on in the middle of a workout: the workout and the step on screen, as the player last
  // sent them (U.live keeps them), are followed from here without being said.
  function catchUp() {
    const live = U.live || {}, kept = live.last || {};
    if (c.state.open || !kept.start || (live.q && live.q.length)) return;
    replaying = true;
    try { c.event('start', kept.start, now()); if (kept.step) c.event('step', kept.step, now()); } finally { replaying = false; }
  }
  catchUp();
  if (doc) doc.addEventListener('visibilitychange', () => { if (!doc.hidden) allowed = null; tick(); });
  if (GH.platform && GH.platform.on) GH.platform.on('resume', () => { allowed = null; tick(); if (U.route && U.route.view === 'settings' && U.route.arg === 'train' && U.renderSoon) U.renderSoon(); });
  // The page going away takes the notification with it.
  if (G.addEventListener) G.addEventListener('pagehide', () => { if (shown) { shown = ''; call('liveCard', '{"on":false}'); } });

  /* ---------------------------------------------------------------- turning things on and off */
  // The notification permission (Android 13 and newer ask once; the answer comes to
  // onNotifyPermission, which notifications' own part listens to as well).
  let permWait = [];
  const prevPerm = hooks.onNotifyPermission;
  hooks.onNotifyPermission = (v) => {
    if (prevPerm) prevPerm(v);
    allowed = null;
    const w = permWait;
    permWait = [];
    for (const f of w) f();
  };
  function askPermission() {
    allowed = null;
    if (perm() === 'granted' || !has('notifyRequest')) return Promise.resolve(perm());
    return new Promise((resolve) => {
      let settled = false;
      const done = () => { if (settled) return; settled = true; clearTimeout(t); allowed = null; resolve(perm()); };
      const t = setTimeout(done, 180000);
      permWait.push(done);
      try { bridge().notifyRequest(); } catch (e) { done(); }
    });
  }
  const openSettings = () => call('notifyOpenSettings');
  const blocked = () => U.toast('Notifications are off for Gradient Health', 'caution', 'Allow them in Android\'s settings to see the controls on your lock screen.', { label: 'Open', onClick: openSettings });
  // A line said now, outside the workout's own: the Test button, and "Voice coach on".
  function sayNow(text, then) {
    if (current) hush();
    speak({ key: 'now', text, hold: 0 }, then || (() => {}));
  }
  // where: 'settings' (the page shows what changed) or 'player' (its menu: a toast says it).
  async function set(k, on, where) {
    const quiet = where === 'settings';
    if (k === 'voice' && on && !canSpeak()) { U.haptic('deny'); U.toast('No voice here', 'caution', 'The voice coach needs the Android app, or a browser that can speak.'); return; }
    setPref(k, on);
    if (k === 'voice') {
      if (on) {
        if (c.state.open) warm(true); // (with no workout open, the engine starts with the next one)
        if (!quiet) { U.toast('Voice coach on', 'positive', 'It speaks from the next move.'); sayNow('Voice coach on.'); }
      } else {
        if (!quiet) U.toast('Voice coach off', 'neutral');
        if (!c.state.open) warm(false);
      }
    } else if (k === 'lock') {
      if (on) {
        const st = await askPermission();
        if (st !== 'granted') blocked();
        else if (!quiet) U.toast('Lock-screen controls on', 'positive', 'The timer, Done and Pause are in your notifications now.');
      } else if (!quiet) U.toast('Lock-screen controls off', 'neutral');
    }
    tick();
  }
  U.on.liveSet = async (el, ev, v) => {
    const k = el.dataset.k;
    if (!KEYS.includes(k)) return;
    await set(k, !!v, 'settings');
    if (U.route && U.route.view === 'settings') U.render();
  };
  // The player's menu (U.liveMenu): Turn voice coach on, Turn lock-screen controls off.
  U.act.liveToggle = (el) => {
    const k = el && el.dataset ? el.dataset.arg : '';
    if (k !== 'voice' && k !== 'lock') return;
    set(k, !L.prefs(U.S)[k], 'player');
  };
  U.act.liveAllow = async () => {
    const st = await askPermission();
    if (st === 'granted') U.toast('Lock-screen controls on', 'positive'); else blocked();
    tick();
    if (U.route && U.route.view === 'settings') U.render();
  };
  U.act.liveOpenSettings = () => openSettings();
  U.act.liveTest = () => {
    if (!canSpeak()) { U.haptic('deny'); U.toast('No voice here', 'caution', 'The voice coach needs the Android app, or a browser that can speak.'); return; }
    const st = phone();
    if (st.volume === 0) { U.haptic('warning'); U.toast('Your media volume is off', 'caution', 'Turn it up to hear the voice.'); return; }
    sayNow(L.SAMPLE, (ok, why) => {
      if (ok) return;
      if (why === 'muted') U.toast('Your media volume is off', 'caution', 'Turn it up to hear the voice.');
      else U.toast('No voice on this phone', 'caution', 'Add one in Android\'s text-to-speech settings, then try again.');
    });
    if (!c.state.open) warm(false);
  };

  /* ---------------------------------------------------------------- Settings: While you train */
  // The page's lists (src/ui/settings.js gives its building blocks: form, menu, head, foot, kw).
  U.livePage = (S, k) => {
    const p = L.prefs(S);
    const speaks = canSpeak();
    const voice = k.form('train', k.kw(U.sw('Voice coach', p.voice && speaks, 'data-on="liveSet" data-k="voice"', speaks ? 'Says each move, counts your reps and holds, and tells you when to switch sides' : 'Needs the Android app, or a browser that can speak'), 'voice speak talk say aloud audio coach hands-free')
      + (speaks ? `<li data-key="lv-test" data-keywords="test try hear sample voice"><div class="rf-list-row"><span class="rf-list-text"><span class="rf-list-title">Hear it</span><span class="rf-list-sub">Says one line in the coach's voice</span></span><button type="button" class="rf-btn" data-size="sm" data-act="liveTest">Test</button></div></li>` : ''));
    const says = p.voice && speaks ? k.head('train-says', 'What it says') + k.form('train',
      k.kw(U.sw('Moves and rests', p.moves, 'data-on="liveSet" data-k="moves"', 'The move and how much, your rest and what\'s next, and when to switch sides'), 'exercise name rest next switch sides finish')
      + k.kw(U.sw('Counts', p.counts, 'data-on="liveSet" data-k="counts"', 'Your reps at the move\'s pace, and the time left on holds'), 'reps count seconds countdown tempo pace halfway')
      + k.kw(U.sw('Cues', p.cues, 'data-on="liveSet" data-k="cues"', 'One tip the first time you do a move'), 'tips form instructions how to')) : '';
    let lock;
    if (!canLock()) lock = U.row({ key: 'lv-app', title: 'Lock-screen controls', sub: 'In the Gradient Health app on Android' });
    else {
      const st = p.lock ? perm() : 'granted';
      lock = k.kw(U.sw('Lock-screen controls', p.lock, 'data-on="liveSet" data-k="lock"', 'The timer, Done and Pause on your lock screen and in your notifications while you train'), 'notification lock screen timer buttons next pause done locked')
        + (st !== 'granted' ? `<li data-key="lv-perm" data-keywords="permission allow android notifications"><div class="rf-list-row"><span class="rf-list-text"><span class="rf-list-title">${st === 'ask' ? 'Not allowed yet' : 'Off in Android\'s settings'}</span><span class="rf-list-sub">${st === 'ask' ? 'Android asks once before it can show.' : 'Allow notifications for Gradient Health there.'}</span></span><button type="button" class="rf-btn" data-size="sm" data-act="${st === 'ask' ? 'liveAllow' : 'liveOpenSettings'}">${st === 'ask' ? 'Allow' : 'Open'}</button></div></li>` : '');
    }
    const pr = S.profile.prefs;
    const feel = `${pr.sound !== false ? 'Beeps on' : 'Beeps off'} · ${pr.vibrate !== false ? 'buzzes on' : 'buzzes off'}`;
    return voice + says + k.form('train', lock, 'train-lock')
      + k.menu('train', k.kw(U.row({ key: 'lv-feel', icon: 'volume', tone: 'sky', title: 'Timer beeps and buzzes', sub: U.esc(feel), act: 'setPage', arg: 'feel', chevron: true }), 'beep buzz timer countdown alert'))
      + k.foot('train', 'The voice is your phone\'s own text-to-speech, so nothing leaves the phone. It turns your music down while it speaks and stays quiet when your media volume is off. With the lock-screen controls on, a timer that ends while the phone is locked still says so, or buzzes.');
  };
  // (For the tests: the coach behind the page, and what the notification was last sent as.)
  L.page = { coach: c, shown: () => shown, tick };
})(typeof window !== 'undefined' ? window : globalThis);
