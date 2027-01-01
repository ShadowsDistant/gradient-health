/* The workout player: one step at a time (warm-up, tests, sets, finisher, cool-down), rest with a
 * ring, the reps-in-reserve tap, swaps, then the check-in and the "Next time" lines. Everything is
 * saved after each step, so a closed app resumes where it stopped. Also runs the mobility flow.
 *
 * A step's screen says what the move is, how many or how long, the one thing to do now, and has one
 * main button. A one-sided move says which side in words and has a changeover between its sides; a
 * move this person hasn't met gets a short walk-through first (src/ui/howto.js). What the workout is
 * doing is also told to U.live (the voice coach and the lock-screen controls), and U.player.command
 * takes their Next, Pause and Resume.
 */
(function (G) {
  'use strict';
  const GH = G.GH || (G.GH = {});
  const U = GH.ui = GH.ui || {};
  U.act = U.act || {}; U.on = U.on || {};
  const B = () => GH.brain;
  const M = () => GH.moves;
  const plat = () => GH.platform || { cue() {}, keepAwake() {}, vibrate() {} };
  const mo = () => U.motion || {}; // (the moments' part of it, src/ui/moments.js, comes after launch)

  let P = null;     // player state (not saved; the workout itself lives in S.active)
  // Rows other parts add to the player's menu, and blocks they add to the finish screen: each a
  // function, called as the menu or the screen is drawn. A menu row: (step) => ({ act, icon, label })
  // or nothing. A finish block: (result, S) => markup or ''.
  U.playerMenu = U.playerMenu || [];
  U.finishParts = U.finishParts || [];
  let fig = null;   // { key, ctl }
  let timer = null;
  const shownCount = new WeakMap(); // a timer's count → the text it shows (a roll holds two for a moment)
  const JOINTS = [['knee', 'Knees'], ['shoulder', 'Shoulders'], ['back', 'Lower back'], ['wrist', 'Wrists'], ['elbow', 'Elbows'], ['hip', 'Hips'], ['ankle', 'Ankles'], ['neck', 'Neck']];

  const root = () => U.els().playerEl;
  const A = () => U.S && U.S.active;
  function cur() {
    if (!P) return null;
    if (P.mode === 'mobility') return P.mob.steps[P.mob.idx] || null;
    return A() ? A().steps[A().idx] || null : null;
  }
  function stepsLeft() {
    if (P.mode === 'mobility') return P.mob.steps.slice(P.mob.idx + 1);
    return A().steps.slice(A().idx + 1);
  }

  /* ---------------------------------------------------------------- open / close */
  // (The walk-through's part is asked for as the player opens: a new move's first step waits on it.)
  const warmHow = () => { if (GH.lazy && !GH.howto) GH.lazy('howto').catch(() => {}); };
  U.openPlayer = () => {
    if (!A()) return;
    // (The state kept while the player is away is that workout's: another one starts afresh.)
    if (!P || P.mode !== 'workout' || P.at !== A().startedAt) P = { mode: 'workout', phase: 'step', at: A().startedAt };
    warmHow();
    show();
  };
  // [kinds] 1.16: o.items plays another flow the same way: an exercise snack (src/kinds.js
  // snackFlow, U.openSnack below), which logs as a snack when it's done. One-sided moves get both
  // sides, the weaker first, as the day's own flow does.
  U.openMobility = (o) => {
    const steps = B().mobilitySteps(U.S, undefined, o && o.items ? o.items : null);
    // (of: how many seconds the flow is; got: how many were done, finishMobility.)
    P = { mode: 'mobility', phase: 'step', mob: { steps, idx: 0, got: 0, of: steps.reduce((a, st) => a + durationOf(st), 0) }, snack: (o && o.snack) || null };
    warmHow();
    show();
  };
  U.openSnack = (id) => { const f = GH.kinds.snackFlow(U.S, U.today(), id); U.openMobility({ items: f.items, snack: { id, title: f.title } }); };
  U.act.resumeWorkout = () => { U.haptic('go'); U.openPlayer(); };
  // An unfinished workout from an earlier day goes straight to its check-in.
  U.openCheckin = () => { if (!A()) return; P = { mode: 'workout', phase: 'checkin', at: A().startedAt }; show(); };
  let scene = null; // what's on screen (phase + step), so a change of scene can animate in
  let closing = null;
  let folding = []; // a cancelled workout's parts on their way out (see hide)
  function show() {
    const el = root();
    const was = !el.hidden;
    if (closing) { closing.cancel(); closing = null; }
    for (const a of folding.splice(0)) a.cancel();
    el.removeAttribute('data-closing');
    el.hidden = false;
    if (U.steadyLight) U.steadyLight();
    plat().keepAwake(true);
    if (!timer) timer = setInterval(loop, 200);
    scene = null;
    // (Told as a start each time the player comes on screen, and when another flow takes it over.)
    if (!was || !P.told0) { P.told0 = true; sayStart(); }
    draw();
    U.renderAccessory();
    // The backdrop turns solid fast; the content rises in a little slower, all of it in under 0.45 s.
    // (With the moments' part in, src/ui/moments.js, its main button also grows out of the button
    // that was tapped: Start workout becomes the player's own.)
    if (!was && !U.reduced() && el.animate && !(mo().enterPlayer && mo().enterPlayer(el))) {
      el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120, easing: 'ease-out' });
      for (const [i, c] of Array.from(el.children).entries()) c.animate([{ opacity: 0, transform: 'translateY(26px)' }, { opacity: 1, transform: 'none' }], { duration: 340, delay: 30 + i * 30, easing: 'cubic-bezier(0.05, 0.7, 0.1, 1)', fill: 'backwards' });
    }
  }
  // The player goes: it fades and sinks (220 ms). A cancelled workout ('cancel') folds away instead:
  // what's on it drops and shrinks away at once, the actions first and the bar last, and then the
  // empty panel dissolves into Today under it (about 330 ms in all). With reduced motion it simply
  // goes, and a cancelled one fades for 150 ms. Resolves once it's gone (or shown again meanwhile).
  const EXIT = 'cubic-bezier(0.3, 0, 0.8, 0.15)', STANDARD = 'cubic-bezier(0.2, 0, 0, 1)';
  function hide(how) {
    const el = root();
    if (timer) { clearInterval(timer); timer = null; }
    plat().keepAwake(false);
    sayClose();
    const done = () => { closing = null; folding = []; el.hidden = true; el.removeAttribute('data-closing'); el.innerHTML = ''; dropFig(); scene = null; if (U.steadyLight) U.steadyLight(); if (U.renderAccessory) U.renderAccessory(); }; // (the way back, on any tab: the page drew while the player still showed)
    const cancel = how === 'cancel';
    if (el.hidden || !el.animate || (U.reduced() && !cancel)) { done(); return Promise.resolve(); }
    // Fading out: the page shows through again, so its bars come back now (src/styles/perf.css).
    el.setAttribute('data-closing', '');
    if (cancel && U.reduced()) closing = el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150, easing: 'linear', fill: 'forwards' });
    else if (cancel) {
      folding = Array.from(el.children).reverse().map((c, i) => c.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(28px) scale(.9)' }], { duration: 240, delay: i * 35, easing: STANDARD, fill: 'forwards' }));
      closing = el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, delay: 110, easing: STANDARD, fill: 'forwards' });
    } else closing = el.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(22px)' }], { duration: 220, easing: EXIT, fill: 'forwards' });
    const me = closing;
    return new Promise((resolve) => {
      me.onfinish = () => { if (closing === me) { me.cancel(); done(); } resolve(); };
      me.oncancel = () => resolve();
    });
  }
  // Minimize: the workout keeps going; Today and the tab bar show a way back.
  function minimize() {
    keepCut();
    if (P && P.phase !== 'checkin') unpause(); // (at the check-in, the clock held for Back to the workout stays held)
    if (P && (P.phase === 'countdown' || P.phase === 'running')) { P.phase = 'step'; }
    hide();
    U.render();
  }
  function closeDone() { P = null; hide(); U.route = { tab: 'today', view: null, arg: null }; U.nextMotion('stagger'); U.render('stagger'); }
  // Closed or minimized, the player is put away (dismiss). Mid-workout the leave sheet asks first,
  // with its own haptic as it rises.
  U.playerBack = () => {
    if (P && (P.phase === 'next' || P.phase === 'mobdone')) { U.haptic('dismiss'); closeDone(); return true; }
    if (P && P.mode === 'mobility') { U.haptic('dismiss'); P = null; hide(); U.render(); return true; }
    if (canBack()) { U.act.plBack(); return true; }
    // Mid-workout, Back asks what to do with it: keep it for later, finish now or cancel it.
    if (P && P.mode === 'workout' && A() && P.phase !== 'checkin') { leaveSheet(); return true; }
    U.haptic('dismiss');
    minimize();
    return true;
  };
  // (The check-in's own button puts it away; Android's Back goes back to the workout from there.)
  U.act.plMin = () => { if (P && P.phase === 'checkin') { U.haptic('dismiss'); minimize(); } else U.playerBack(); };
  // How much is done, in words: sets, or the minutes of a session of another kind (src/tally.js, which
  // Today, Plan and the capsule say it by too).
  const doneWords = (a) => `${GH.tally.done(a, cutSecs()).say} done.`;
  function leaveSheet() {
    const a = A();
    const top = U.topSheet();
    if (!a || (top && top.el.classList.contains('leave-sheet'))) return;
    const t = GH.tally.done(a, cutSecs()), done = t.pct > 0;
    U.sheet({
      title: 'Leave the workout?', size: 'fit', cls: 'leave-sheet',
      body: `<div class="sheet-pad leave">
        <p class="t-callout rf-muted">${done || t.unit !== 'set' ? doneWords(a) : 'No sets done yet.'}</p>
        <div class="leave-actions">
          <button type="button" class="rf-btn rf-glass" data-variant="tinted" data-size="lg" data-act="plKeep">${U.icon('pause')}Keep it for later</button>
          ${done ? `<button type="button" class="rf-btn" data-variant="soft" data-size="lg" data-act="plFinishNow">${U.icon('flag')}Finish now and check in</button>` : ''}
          <button type="button" class="rf-btn" data-variant="soft" data-tone="critical" data-size="lg" data-act="plCancel">${U.icon('close')}Cancel workout</button>
        </div>
        <p class="t-footnote rf-muted">Cancel it and nothing is saved or counts toward your streak. You can start again today.</p>
      </div>`,
    });
  }
  U.act.plKeep = () => { const top = U.topSheet(); if (top) top.close('ok'); U.haptic('pause'); minimize(); };
  // Cancel: nothing from the workout is kept and it doesn't count, so today's plan can be started
  // again. Sets already done are worth a question first. It's a moment of its own: the cancel haptic
  // as it's tapped; the player folds away, uncovering Today with the workout not started (or, from
  // Today, its buttons pinch away and its card settles back, U.todayCancelled in src/ui/today.js);
  // and once that has settled, the toast can put it all back.
  U.cancelDialog = (title, message, label, icon) => U.dialog({
    title, message, icon, tone: 'critical',
    actions: [{ label: 'Keep it', value: 'cancel', variant: 'gray', autofocus: true }, { label, value: 'ok', variant: 'filled', tone: 'critical', haptic: 'cancel' }],
  }).then((v) => v === 'ok');
  // In the player: it folds away, and Today comes back under it as it was before the workout began,
  // its cards rising into place and its buttons forming again (they were the workout's).
  function foldAway() {
    P = null;
    const gone = hide('cancel');
    const { floatEl } = U.els();
    if (!floatEl.hidden) { U.morph(floatEl, ''); floatEl.hidden = true; }
    U.route = { tab: 'today', view: null, arg: null };
    U.nextMotion('stagger');
    U.render('stagger');
    return gone;
  }
  async function cancelWorkout() {
    const a = A();
    if (!a) return false;
    const t = GH.tally.done(a, cutSecs()), done = t.pct > 0;
    // The question's Cancel workout plays the cancel haptic as it's tapped (core.js, dialogHaptic).
    if (done && !(await U.cancelDialog('Cancel this workout?', `${t.unit === 'set' ? `The ${U.plural(t.done, 'set')} you did` : 'What you did'} won't be saved or count for your streak.`, 'Cancel workout', 'close'))) return false;
    if (A() !== a) return false;
    if (!done) U.haptic('cancel');
    const S = U.S;
    const gone = B().cancelWorkout(S);
    U.save(true);
    const shown = !!P && P.mode === 'workout' && !root().hidden;
    if (P && P.mode === 'workout' && !shown) P = null;
    const moment = shown ? foldAway() : U.todayCancelled ? U.todayCancelled() : Promise.resolve(U.render());
    await moment;
    // Not when something else began meanwhile (another workout, a backup restored).
    if (U.S !== S || S.active) return true;
    U.toast('Workout cancelled', 'neutral', 'Nothing was saved.', {
      label: 'Undo',
      onClick: () => {
        // Not over another workout, or into data restored from a copy meanwhile.
        if (U.S !== S || !B().restoreWorkout(S, gone)) return;
        U.save(true);
        U.render();
        U.haptic('undo');
      },
    });
    return true;
  }
  U.act.plCancel = () => { const top = U.topSheet(); if (top) top.close('ok'); cancelWorkout(); };
  U.act.cancelWorkout = () => cancelWorkout();

  /* ---------------------------------------------------------------- figures */
  // The rendered clip of the move (the figclip chunk, where the build has clips: GH.CLIPS) when the phone
  // has WebGL and the 3D figure is picked in Settings; for a move without one, or if it can't be
  // played, the live 3D figure (a lazy three.js chunk); else the flat one. Callers hold a controller
  // that swaps its figure underneath. Once 3D is warm a new figure is 3D from its first frame. Until then the box shows a 3D still of the figure's first
  // frame if one was drawn before (kept across launches for the day's moves), else the flat figure;
  // the 3D one mounts out of sight on top once the chunk is loaded and the GPU is warmed up, and
  // takes over when its first frame is drawn, so the box is never empty. If 3D hasn't drawn within
  // 3 s, or the GPU gives up, the flat figure takes over.
  const want3d = () => ((U.S && U.S.profile.prefs.figure) || '3d') === '3d';
  function load3d() {
    if (!want3d() || !GH.lazy) return Promise.resolve(null);
    return GH.lazy('figure3d').catch(() => null);
  }
  // Loading only fetches the chunk; preloading also warms up the GPU, in idle slices. With clips, what
  // comes ahead is their player, their list and the files of the workout's first moves.
  U.loadFigure = () => load3d();
  const loadClips = () => (GH.CLIPS && want3d() && GH.lazy ? GH.lazy('figclip').then((f) => f.load().then((m) => (m ? f : null))) : Promise.resolve(null)).catch(() => null);
  U.loadClips = loadClips;
  // Whether a move's figure is a clip: undefined until the list of them is in.
  const hasClip = (m) => (!GH.CLIPS || !want3d() || clipFails >= 3 ? false : GH.figclip ? GH.figclip.has(m) : undefined);
  // With reduced motion a move that has a clip holds its key pose until its Play is pressed.
  U.figHolds = (m) => U.reduced() && hasClip(m) !== false;
  U.preloadFigure = () => loadClips().then((c) => {
    const next = c ? c.ahead(nextMoves()) : [];
    return c && next.every(c.has) ? true : load3d().then((f) => (f && f.preload ? f.preload() : false));
  });
  // The moves coming up in the workout that's on, or the ones on screen, as they're done here.
  function nextMoves() {
    const act = U.S && U.S.active;
    const steps = act && act.steps ? act.steps.slice(act.idx || 0) : Array.from(document.querySelectorAll('[data-act="moveInfo"][data-arg]'), (b) => ({ item: { moveId: b.dataset.arg } }));
    return steps.filter((st) => st.item && M().MOVES[st.item.moveId]).map((st) => figOpts(st, M().MOVES[st.item.moveId]).m);
  }
  // Whether 3D can be drawn here: asks the chunk once it's loaded, else checks for WebGL 2 itself
  // (once per app version on this phone: the answer is kept with the stills, since making a test
  // context can take a noticeable moment right when a sheet opens).
  let gl2 = null;
  function hasGl2() {
    const ua = (G.navigator && G.navigator.userAgent) || '';
    if (GH.figure3d) {
      const ok = GH.figure3d.supported();
      const d = stills();
      if (d.gl2 !== ok || d.ua !== ua) { d.gl2 = ok; d.ua = ua; stillsSave(); }
      return ok;
    }
    if (gl2 == null) {
      const d = stills();
      if (typeof d.gl2 === 'boolean' && d.ua === ua) return (gl2 = d.gl2);
      try {
        const g = document.createElement('canvas').getContext('webgl2');
        gl2 = !!g;
        const lose = g && g.getExtension('WEBGL_lose_context');
        if (lose) lose.loseContext();
      } catch (e) { gl2 = false; }
      d.gl2 = gl2; d.ua = ua; stillsSave();
    }
    return gl2;
  }
  U.canDraw3d = hasGl2;
  U.figure3dOk = () => want3d() && hasGl2();
  function look() {
    const pr = (U.S && U.S.profile.prefs) || {};
    return { dark: String(P2().currentTheme()).startsWith('dark'), skin: pr.figSkin || 'sand', shirt: pr.figShirt || undefined };
  }
  const P2 = () => GH.platform;
  // Figures that went flat because the phone took the GPU back while the app was in the background
  // try 3D again once it's in front, after a moment so the app settles first.
  const whenShownFns = new Set();
  let whenShownHooked = false;
  function whenShown(fn) {
    // Already back in front (a loss is often only reported then): just the moment's wait.
    if (!document.hidden) { setTimeout(fn, 500); return; }
    whenShownFns.add(fn);
    if (whenShownHooked) return;
    whenShownHooked = true;
    const go = () => {
      if (document.hidden || !whenShownFns.size) return;
      const fns = [...whenShownFns];
      whenShownFns.clear();
      setTimeout(() => { for (const f of fns) { try { f(); } catch (e) { /* one figure mustn't stop the rest */ } } }, 500);
    };
    document.addEventListener('visibilitychange', go);
    if (P2() && P2().on) P2().on('resume', go);
  }
  const idleCall = (fn) => (G.requestIdleCallback ? G.requestIdleCallback(fn, { timeout: 2000 }) : setTimeout(fn, 32));

  // Stills of figures' first frames, for the boxes a 3D figure isn't ready for yet. Drawn in idle
  // time for the moves on screen today (both boxes: move sheet and player) at the sizes those boxes
  // last had, and kept across launches in this browser's storage, so a sheet or workout opened right
  // after launch shows a 3D picture at once, before the 3D chunk has even loaded.
  const STILLS_KEY = 'gh.figStills';
  const STILLS_CHARS = 700000; // data URLs kept across launches, at most (about as many bytes)
  const stillsVersion = () => `${GH.VERSION || 'dev'}:${GH.CLIPS || 1}`; // a new app (or look, or clips) draws them afresh
  let stillsMem = null; // { v, sizes: { sheet, player: [w, h] }, items: [{ k, w, h, url, at }] }
  function stills() {
    if (stillsMem) return stillsMem;
    let d = null;
    try { d = JSON.parse(G.localStorage.getItem(STILLS_KEY) || 'null'); } catch (e) { d = null; }
    if (!d || d.v !== stillsVersion() || !Array.isArray(d.items)) d = { v: stillsVersion(), sizes: {}, items: [] };
    return (stillsMem = d);
  }
  let stillsTimer = 0;
  function stillsSave() {
    if (stillsTimer) return;
    stillsTimer = setTimeout(() => {
      stillsTimer = 0;
      idleCall(() => { try { G.localStorage.setItem(STILLS_KEY, JSON.stringify(stills())); } catch (e) { /* full or private: kept for this launch */ } });
    }, 800);
  }
  // Which box a figure is in: its still is drawn at that box's shape.
  const boxKind = (host) => (!host || !host.classList ? null : host.classList.contains('sheet-fig') ? 'sheet' : host.classList.contains('pl-fig') ? 'player' : null);
  const stillKey = (m, o, lk) => [m.id, JSON.stringify(m.equip || []), !!o.mirrored, lk.dark, lk.skin, lk.shirt || ''].join('|');
  // A kept still for this figure in a w×h box: the same move, kit, side and look, drawn at the same
  // shape (the camera frames the move by the box's shape, so it lines up with the live figure).
  function stillFor(m, o, w, h) {
    if (!(w > 16 && h > 16) || U.figHolds(m)) return null;
    const k = stillKey(m, o, look()), a = w / h;
    let best = null;
    for (const it of stills().items) {
      if (it.k !== k || Math.abs(it.w / it.h - a) > a * 0.03) continue;
      if (!best || Math.abs(it.w - w) < Math.abs(best.w - w)) best = it;
    }
    return best;
  }
  function keepStill(m, o, w, h, url) {
    const d = stills(), k = stillKey(m, o, look());
    d.items = d.items.filter((it) => !(it.k === k && it.w === w && it.h === h));
    d.items.push({ k, w, h, url, at: Date.now() });
    // Newest first, within the budget.
    let chars = 0;
    d.items.sort((x, y) => y.at - x.at);
    d.items = d.items.filter((it) => (chars += it.url.length) <= STILLS_CHARS);
    stillsSave();
  }
  // Moves whose figures were opened lately get stills too (they tend to be opened again).
  let recentTimer = 0;
  function noteRecent(id) {
    const d = stills();
    const r = Array.isArray(d.recent) ? d.recent : [];
    if (r[0] === id) return;
    d.recent = [id].concat(r.filter((x) => x !== id)).slice(0, 8);
    stillsSave();
    // Its stills for next time, once the app is idle again (after the figure's box closes).
    if (recentTimer) clearTimeout(recentTimer);
    recentTimer = setTimeout(() => { recentTimer = 0; stillsForToday(); }, 3000);
  }
  function rememberBox(host) {
    const kind = boxKind(host);
    if (!kind) return;
    const w = Math.round(host.clientWidth), h = Math.round(host.clientHeight);
    if (!(w > 16 && h > 16)) return;
    const d = stills(), was = d.sizes[kind];
    if (was && was[0] === w && was[1] === h) return;
    d.sizes[kind] = [w, h];
    stillsSave();
  }
  // The shape a box usually has on this screen, before it's ever been seen.
  function boxGuess(kind) {
    const vw = G.innerWidth || 390, vh = G.innerHeight || 800;
    return kind === 'sheet' ? [Math.round(Math.min(vw, 640) - 56), 220] : [Math.round(Math.min(vw - 32, 520) - 24), Math.round(Math.max(170, Math.min(vh * 0.38, 420)) - 44)];
  }
  // Draw what's missing for moves opened lately, the moves on screen (today's session) and the
  // workout in progress, a few seconds after 3D is warm: one still per idle moment, a second apart,
  // only while no figure is on screen (a still never takes time from one) and it's calm (U.calm: no
  // scroll, touch or moving sheet; the still waits for that, it isn't dropped), a dozen a launch at
  // most, and none more on a phone slow enough that one took long (it gets the few it has).
  let stillsRun = null; // the queue being drawn
  let stillsDrawn = 0, stillsSlow = false;
  // What draws a move's still: its clip's own pictures, else the 3D figure once it's warm, else nothing.
  const drawerOf = (m) => { const f = GH.figure3d; return hasClip(m) ? GH.figclip : f && f.warm && f.warm() && f.still ? f : null; };
  function stillsForToday() {
    if (!(GH.figclip || drawerOf({})) || !want3d() || !U.S || stillsSlow || stillsDrawn >= 12) return;
    const ids = new Set(stills().recent || []);
    for (const b of document.querySelectorAll('[data-act="moveInfo"][data-arg]')) ids.add(b.dataset.arg);
    const act = U.S.active;
    if (act && act.steps) for (const st of act.steps.slice(act.idx || 0, (act.idx || 0) + 6)) if (st.item && st.item.moveId) ids.add(st.item.moveId);
    const jobs = [];
    for (const id of ids) {
      const m0 = M().MOVES[id];
      if (!m0) continue;
      for (const kind of ['sheet', 'player']) {
        // A one-sided move is drawn for each side in the player; the sheet shows the one that goes first.
        const sides = m0.uni ? (kind === 'player' ? ['L', 'R'] : [B().leadSide(U.S, { moveId: id })]) : [null];
        for (const side of sides) jobs.push({ id, kind, side });
      }
    }
    if (stillsRun) {
      // Already drawing: what's new goes first (a move just opened).
      const have = new Set(stillsRun.map((j) => `${j.id}|${j.kind}|${j.side}`));
      stillsRun.unshift(...jobs.filter((j) => !have.has(`${j.id}|${j.kind}|${j.side}`)));
      return;
    }
    stillsRun = jobs;
    const later = () => setTimeout(() => idleCall(step), 1000);
    const step = () => {
      if (stillsSlow || stillsDrawn >= 12) { stillsRun = null; return; }
      // Not while any figure box is showing (one may be getting its live figure ready) or a 3D figure
      // runs anywhere: stills are for later, and never take time from a figure on screen.
      const busyNow = document.hidden || document.querySelector('.fig3d[data-ready]') || [...document.querySelectorAll('.pl-fig, .sheet-fig')].some((h) => h.offsetParent);
      if (busyNow) { setTimeout(() => idleCall(step), 1500); return; }
      // Nor in the middle of a scroll, a touch or a sheet's move, nor right after one (U.quiet): a
      // still holds the page's thread for a few frames, and on a phone a scroll that starts
      // meanwhile waits for it. It waits for quiet.
      const quiet = U.quiet || U.calm;
      if (quiet && !quiet()) { (U.whenQuiet || U.whenCalm)(() => idleCall(step)); return; }
      while (jobs.length) {
        const j = jobs.shift();
        const m0 = M().MOVES[j.id];
        const { m, o } = figOpts({ side: j.side, item: { moveId: j.id } }, m0);
        const [w, h] = stills().sizes[j.kind] || boxGuess(j.kind), from = drawerOf(m);
        if (!from || U.figHolds(m) || stillFor(m, o, w, h)) continue;
        // 1.5 pixels a point: sharp enough for the moment it shows, small enough to keep. Drawn
        // now, encoded in the background (stillAsync), kept once it's back.
        const t0 = Date.now();
        const opts = Object.assign({ width: Math.round(w * 1.5), height: Math.round(h * 1.5), t: 0, mirrored: !!o.mirrored }, look());
        (from.stillAsync ? from.stillAsync(m, opts) : Promise.resolve(from.still(m, opts))).then((url) => { if (url) keepStill(m, o, w, h, url); }, () => {});
        stillsDrawn++;
        if (Date.now() - t0 > 400) stillsSlow = true;
        break; // one per idle moment
      }
      if (jobs.length && !stillsSlow) later();
      else stillsRun = null;
    };
    idleCall(step);
  }
  // Tests: draw the stills now (again after a slow one, too).
  U.figureStills = (again) => { if (again) { stillsSlow = false; stillsDrawn = 0; } stillsForToday(); };
  // A still standing in for a figure: the figure's first frame (the live figure takes over from the
  // start of the rep, so the two line up). No url: nothing there yet.
  function stillFig(at, m, url, o) {
    const el = document.createElement('div');
    el.className = 'fig3d fig-still';
    el.style.cssText = 'position:relative;width:100%;height:100%;overflow:hidden';
    if (url) {
      const img = document.createElement('img');
      img.alt = (o && o.label) || m.name || 'Exercise diagram';
      img.decoding = 'sync';
      img.src = url;
      img.style.cssText = 'display:block;width:100%;height:100%;object-fit:contain';
      el.appendChild(img);
    }
    if (at) at.appendChild(el);
    return { el, still: true, duration: (m.$tl || GH.pose.timeline(m)).total, play() {}, pause() {}, time: () => 0, destroy() { el.remove(); } };
  }

  // Warm 3D up a small piece per idle moment, then draw stills of today's moves for next time.
  // core.js decides when (U.warmFigure): only when today's workout will show a figure, after the
  // app has gone idle, or on the first press of Start or a move.
  // The stills wait a few seconds: once warm, a live figure is ready at once, so they only help the
  // next launch, and copying one out holds the page for a moment, which shouldn't be the moment a
  // move is opened (likeliest right after launch).
  const STILLS_AFTER_WARM = 4000;
  function warmSoon(tries) {
    const S = U.S;
    if (!S) { if (tries < 40) setTimeout(() => warmSoon(tries + 1), 250); return; }
    if (!S.profile.onboarded || S.profile.workouts === false || !want3d() || !GH.lazy) return;
    G.requestAnimationFrame(() => G.requestAnimationFrame(() => idleCall(() => {
      U.preloadFigure().then((ok) => { if (ok) setTimeout(stillsForToday, STILLS_AFTER_WARM); }, () => {});
    })));
  }
  U.warmFigure = () => { if (G.document && G.requestAnimationFrame) warmSoon(0); };

  let clipFails = 0; // clips that couldn't be played: at 3, the live figure for this launch
  let chunkFails = 0; // the chunk didn't load: tried again a couple of times, then left flat
  function figure(host, m, o) {
    let inner = null, pending = null, at = host, playing = false, dead = false, is3d = false;
    let view = null, giveUp = 0, retries = 0, busy = false, flatShown = false, stayFlat = false;
    let clips = hasClip(m) !== false; // the rendered clip is tried first, and the live figure if it can't play
    let held = U.figHolds(m); // still, until its Play is pressed
    const ctl = {
      get el() { return inner.el; },
      get duration() { return inner.duration; },
      get is3d() { return is3d; },
      onPhase: null,
      // Move the figure into another box (the player redraws its card between steps).
      attach(el) {
        at = el;
        for (const f of [inner, pending]) if (f && f.el.parentNode !== el) el.appendChild(f.el);
        wake();
        upgrade();
      },
      // (now: its Play was pressed, for one that holds still with reduced motion.)
      play(now) { playing = true; if (now) held = false; for (const f of [inner, pending]) if (f) start(f); upgrade(); },
      pause() { playing = false; inner.pause(); if (pending) pending.pause(); },
      playOnce() { if (inner.playOnce) inner.playOnce(); },
      setView(v) { view = v; if (is3d && inner.setView) inner.setView(v); },
      destroy() { dead = true; whenShownFns.delete(retry); dropPending(); inner.destroy(); },
    };
    const start = (f) => { if (!held) f.play(true); else if (f.clip) f.play(); };
    const wake = () => { for (const f of [inner, pending]) if (f && f.wake) f.wake(); };
    const retry = () => { if (!dead) { stayFlat = false; upgrade(); } };
    const flat = () => {
      is3d = false;
      inner = GH.pose.mount(at, m, o);
      if (playing) start(inner);
      flatShown = false;
      G.requestAnimationFrame(() => { flatShown = true; }); // on screen from the next paint
    };
    // A still standing in, and 3D isn't coming after all: the flat figure takes its place.
    const stillToFlat = () => {
      if (!inner || !inner.still) return;
      const old = inner;
      flat();
      old.destroy();
      fadeIn(inner.el);
    };
    // The first figure: a kept 3D still of it while 3D isn't warm yet, else the flat one (which a warm
    // 3D figure replaces before it's ever painted).
    const first = () => {
      rememberBox(host);
      if (boxKind(host) && m.id) noteRecent(m.id);
      const f = GH.figure3d;
      if (want3d() && GH.lazy && (clips || (chunkFails < 3 && !(f && f.warm && f.warm()))) && !(f && !f.supported())) {
        const st = stillFor(m, o, host.clientWidth, host.clientHeight);
        if (st) {
          is3d = false;
          inner = stillFig(at, m, st.url, o);
          flatShown = false;
          G.requestAnimationFrame(() => { flatShown = true; });
          return;
        }
        // (A clip is there in a moment, its first picture first: the flat figure only if it isn't.)
        if (clips) {
          inner = stillFig(at, m, '', o);
          setTimeout(() => { flatShown = true; }, 120);
          setTimeout(() => { if (!dead) stillToFlat(); }, 900);
          return;
        }
      }
      flat();
    };
    function dropPending() {
      if (giveUp) { clearTimeout(giveUp); giveUp = 0; }
      const p = pending;
      pending = null;
      if (p) { try { p.destroy(); } catch (e) { /* already gone */ } }
    }
    // The 3D figure has drawn a frame: it takes over at the same point in the rep. A flat figure that
    // never reached the screen is simply swapped; one that did crossfades out.
    function promote(p) {
      if (giveUp) { clearTimeout(giveUp); giveUp = 0; }
      pending = null;
      const old = inner;
      if (old.time && p.seek) p.seek(old.time());
      inner = p;
      is3d = true;
      p.onPhase = (ph) => { if (!dead && ctl.onPhase) ctl.onPhase(ph); };
      if (ctl.onPhase && p.phase) ctl.onPhase(p.phase());
      if (view && p.setView) p.setView(view, true);
      if (playing) start(p); else p.pause();
      p.el.removeAttribute('aria-hidden');
      p.el.classList.remove('fig-pending');
      if (!flatShown || U.reduced() || !p.el.animate) { old.destroy(); return; }
      const a = p.el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: 'ease-out' });
      a.onfinish = a.oncancel = () => old.destroy();
    }
    function onFail(p, info) {
      try { p.destroy(); } catch (e) { /* already gone */ }
      if (dead) return;
      const again = info && info.reason === 'lost' && info.hidden && retries < 2;
      // The clip can't play (or there's none of this move): the live figure, from the same moment.
      if (p.clip && !again) {
        if (!info || info.reason !== 'no clip') clipFails++;
        clips = false;
        if (p === pending) { dropPending(); stillToFlat(); upgrade(); return; }
      }
      if (p === pending) { dropPending(); stillToFlat(); } // never shown: the flat figure stays, or takes over from a still
      else if (p === inner) { // it was showing: back to flat
        flat();
        fadeIn(inner.el);
        if (ctl.onPhase) ctl.onPhase(null);
      } else return;
      if (again) { retries++; whenShown(retry); } else if (p.clip) upgrade();
    }
    // Mount the clip, or the 3D figure once the chunk is here and the GPU is warm, out of sight.
    function upgrade() {
      if (dead || is3d || pending || busy || stayFlat || (!clips && chunkFails >= 3) || !want3d() || !GH.lazy) return;
      if (!at || !at.isConnected) return; // tried again on the next attach() or play()
      busy = true;
      const clip = clips;
      (clip ? loadClips() : load3d()).then((f) => {
        if (clip) { if (!f) clips = false; return f; }
        if (!f) { if (++chunkFails < 3) setTimeout(retry, 10000); return null; }
        if (!f.supported()) return null;
        return f.warm && !f.warm() && f.preload ? f.preload().then(() => f) : f;
      }).then((f) => {
        busy = false;
        if (clip && !f) { upgrade(); return; }
        if (!dead && (!f || !f.supported())) stillToFlat(); // no 3D coming: a still gives way to the flat figure
        if (!f || dead || is3d || pending || !f.supported() || !at.isConnected) return;
        if (document.hidden) { whenShown(retry); return; }
        const p = f.mount(at, m, Object.assign({}, o, look(), {
          onReady: (c) => { if (c === pending && !dead) promote(c); },
          onFallback: (c, info) => onFail(c, info),
        }));
        pending = p;
        p.clip = clip;
        p.el.classList.add('fig-pending');
        p.el.setAttribute('aria-hidden', 'true');
        if (playing) start(p);
        // Only time in front counts: a hidden app gets a fresh 3 s once it's back.
        const check = () => {
          giveUp = 0;
          if (pending !== p) return;
          if (document.hidden) whenShown(() => { if (pending === p) giveUp = setTimeout(check, 3000); });
          else if (clip) onFail(p);
          else { dropPending(); stayFlat = true; stillToFlat(); } // this figure stays flat
        };
        giveUp = setTimeout(check, 3000);
      }).catch((e) => { busy = false; if (G.console) G.console.error('figure3d:', e); });
    }
    first();
    upgrade();
    return ctl;
  }
  // "Control 2 s · Drive 1 s": how long each half of a rep takes, in the order the move starts.
  // Holds and flowing moves (jacks, crawls) have no tempo.
  function tempoOf(m) {
    const rep = (m && m.rep) || [];
    if (rep.length < 2 || rep.some((x) => x.ph !== 'con' && x.ph !== 'ecc') || !rep.some((x) => x.ph === 'con') || !rep.some((x) => x.ph === 'ecc')) return null;
    const secs = (ph) => Math.max(0.5, Math.round(rep.filter((x) => x.ph === ph).reduce((a, x) => a + x.ms, 0) / 500) / 2);
    const parts = { ecc: ['ecc', 'Control', secs('ecc')], con: ['con', 'Drive', secs('con')] };
    return rep[0].ph === 'ecc' ? [parts.ecc, parts.con] : [parts.con, parts.ecc];
  }
  U.tempoHtml = (m) => {
    const t = tempoOf(m);
    // Keyed by move: a swap or another rung gets a fresh strip; the lit half (data-on) is set by
    // code, and a re-render leaves attributes it didn't set alone.
    return t ? `<div class="fig-tempo" data-key="tempo-${U.esc(m.id)}" aria-hidden="true">${t.map(([ph, word, s]) => `<span data-ph="${ph}">${word} <b class="rf-num">${String(s).replace('.5', '½')} s</b></span>`).join('')}</div>` : '';
  };
  // Light up the half of the rep the figure is in (the 3D figure reports it; the flat one doesn't).
  function tempoSync(ctl, box) {
    ctl.onPhase = (p) => {
      const strip = box && box.querySelector('.fig-tempo');
      if (strip) strip.dataset.on = p && (p.ph === 'con' || p.ph === 'ecc') ? p.ph : '';
    };
  }
  let covered = false; // the how-to sheet is over the player
  function dropFig() { if (fig) { try { fig.ctl.destroy(); } catch (e) { /* ignore */ } fig = null; } }
  function figOpts(st, m0) {
    // The kit where this workout happens: a goblet squat shows a dumbbell at the gym.
    const S = U.S;
    const kit = B().eqFor(S, S.active ? S.active.day : U.today()), load = st.item && st.item.load && st.item.load.key;
    const m = M().forPerson(m0, kit, load);
    const side = st.side || null;
    const o = { reducedMotion: U.reduced() };
    if (m.uni && side) { o.mirrored = M().mirrorFor(m, side); o.lead = side === B().weakSide(S, st.item && st.item.moveId === m0.id ? st.item : { moveId: m0.id }); }
    const lk = look();
    return { m, o, key: `${m0.id}:${load || ''}:${side}:${o.mirrored}:${o.lead ? 1 : 0}:${want3d()}:${lk.dark}:${lk.skin}:${lk.shirt}` };
  }
  function mountFig(host, st, playing) {
    const m0 = st && st.item && M().MOVES[st.item.moveId];
    if (!host || !m0 || !GH.pose) return;
    const { m, o, key } = figOpts(st, m0);
    if (fig && fig.key === key) fig.ctl.attach(host); // same move: keep the running animation
    else {
      dropFig();
      try { fig = { key, ctl: figure(host, m, o) }; } catch (e) {
        fig = null;
        if (G.console) G.console.error('figure:', e);
        try { host.textContent = ''; GH.pose.thumb(host, m, o); } catch (e2) { /* nothing to show */ }
        return;
      }
      fadeIn(host);
      loadClips().then((c) => { if (c) c.ahead(nextMoves()); }); // (the next exercise's, before its turn)
    }
    tempoSync(fig.ctl, host.parentNode);
    if (playing && !covered) fig.ctl.play(); else fig.ctl.pause();
  }
  function fadeIn(el) { if (el && !U.reduced() && el.animate) el.animate([{ opacity: 0, transform: 'scale(.96)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'cubic-bezier(0.05, 0.7, 0.1, 1)' }); }
  U.figureFor = (host, moveId, side, playing) => {
    const m0 = M().MOVES[moveId];
    if (!m0 || !GH.pose) return null;
    const { m, o } = figOpts({ side, item: { moveId } }, m0);
    const ctl = figure(host, m, o);
    fadeIn(host);
    tempoSync(ctl, host.parentNode);
    if (playing) ctl.play();
    return ctl;
  };
  // A move's figure as this person sees it (their kit, that side, the look in Settings), for a part
  // that draws stills of its own (the walk-through, src/ui/howto.js): { m, o }.
  U.figLook = (moveId, side) => {
    const m0 = M().MOVES[moveId];
    if (!m0) return null;
    const { m, o } = figOpts({ side, item: { moveId } }, m0);
    return { m, o: Object.assign({}, o, look()) };
  };
  // Whether U.figureFor would start this box with a kept 3D still (an <img>, as figure()'s first()
  // picks it): quick to put in, so a sheet puts it in with its first frame (src/ui/moves.js).
  U.figureStillFirst = (host, moveId, side) => {
    const m0 = M().MOVES[moveId], f = GH.figure3d;
    if (!m0 || !GH.pose || !want3d() || !GH.lazy || (f && !f.supported())) return false;
    const { m, o } = figOpts({ side, item: { moveId } }, m0);
    return (hasClip(m) !== false || (chunkFails < 3 && !(f && f.warm && f.warm()))) && !!stillFor(m, o, host.clientWidth, host.clientHeight);
  };

  /* ---------------------------------------------------------------- live events */
  // What the workout says as it goes, for the voice coach and the lock-screen controls (U.live does
  // nothing until one of them is on, and isn't there at all before their part is: the player works
  // the same with nobody listening). Each moment is said from one place, so the order is always:
  // start, then for each step: step, count..., (switch, count...), (rest, count..., restEnd), and
  // done or close at the end.
  let liveOpen = false; // start said, and neither done nor close yet
  function say(type, data) { if (U.live) { try { U.live(type, data || {}); } catch (e) { /* a listener's trouble is its own */ } } }
  function sayStart() {
    const mob = P.mode === 'mobility';
    sayClose();
    liveOpen = true;
    P.said = null;
    say('start', { title: mob ? 'Mobility flow' : A() ? A().session.title : '', steps: mob ? P.mob.steps.length : A() ? A().steps.length : 0, at: mob ? P.mob.idx : A() ? A().idx : 0 });
  }
  function sayClose() { if (liveOpen) { liveOpen = false; say('close'); } }
  function sayDone(title, minutes) { liveOpen = false; say('done', { title, minutes: Math.max(1, Math.round(minutes || 0)) }); }
  // A step as it's told: the words the screen shows.
  function stepSays(st, i) {
    const it = st.item, timed = isTimed(st);
    const w = st.kind === 'set' ? weightOf(it) : null;
    const load = w ? w.label : it.load && it.load.label && st.kind !== 'test' ? it.load.label : '';
    const nx = stepsLeft()[0];
    const at = st.kind === 'set' ? { n: st.set + 1, of: st.of } : st.kind === 'interval' ? placeOf(st) : null;
    return {
      i, kind: st.kind, name: it.name, side: st.side || null,
      reps: timed || st.kind === 'test' ? null : st.kind === 'set' ? B().currentTarget(A(), st, U.S) : Number(st.target || it.target) || null,
      secs: timed ? durationOf(st) - walked(st) : null,
      set: at ? at.n : null, of: at ? at.of : null, word: (at && at.word) || null, label: (at && at.label) || null,
      load: load ? (/^[\d.]+ \S+/.exec(load) || [load])[0] : null,
      cue: screenCue(st), first: !met(it.moveId), next: nx ? nx.item.name : null,
    };
  }
  // Once a second while a clock runs (a hold, a changeover, a rest).
  function sayCount(left, of, rest) { if (left > 0 && left !== P.told && !P.paused) { P.told = left; say('count', { left, of, rest: !!rest }); } }
  // The changeover between a move's two sides begins: said, and felt a moment later (after the buzz
  // of the side just done, which one played on top of it would cut short).
  function saySwitch(next, secs) {
    say('switch', { side: next.side, secs });
    setTimeout(() => { if (P && !root().hidden) U.haptic('swap'); }, 450);
  }
  function sayRest(secs, next) { P.resting = true; P.told = null; say('rest', { secs, next: next ? next.item.name : null, nextSide: (next && next.side) || null }); }
  function sayRestEnd(skipped) { if (P && P.resting) { P.resting = false; say('restEnd', { skipped: !!skipped }); } }

  /* ---------------------------------------------------------------- step facts */
  function isTimed(st) { return st.kind === 'interval' || st.kind === 'cooldown' || (!!st.item.timed && st.kind !== 'test'); }
  function durationOf(st) {
    if (st.kind === 'interval') return st.work;
    if (st.kind === 'set') return B().currentTarget(A(), st, U.S);
    return st.target || st.item.target || 30;
  }
  // A one-sided step's side in words: { label: "Left leg", note: "the one in front" } (src/data/moves.js).
  const sideOf = (st) => M().sideWords(M().MOVES[st.item.moveId], st.side, B().sideKind(st.item));
  // Whether `next` is the same move's other side, straight after `st`.
  // (In a flow, a core or a balance session each side is a round of its own, src/kinds.js steps.)
  const otherSideNext = (st, next) => !!(st && next && st.side && next.side && st.side !== next.side && st.first === true && next.first === false
    && next.item === st.item && next.kind === st.kind && (st.set == null || st.set === next.set) && (st.round == null || st.round === next.round || st.item.kind === 'kind'));
  // In a superset, the step that follows this one with only a breath between: its partner's set of
  // the same round. (Said in words: "Then straight into …". The plan's A1 and A2 stay off the screen.)
  const pairOf = (a, b) => !!(a && b && a.kind === 'set' && b.kind === 'set' && a.item !== b.item && a.item.superset && b.item.superset && a.item.superset[0] === b.item.superset[0] && a.set === b.set);
  function straightInto(st) {
    const list = stepsLeft();
    const nx = otherSideNext(st, list[0]) ? list[1] : list[0];
    return pairOf(st, nx) ? nx : null;
  }
  // A timed round's place in its block: "round 2 of 15", "part 2 of 3" of a walk, "move 4 of 10" of a
  // flow (src/tally.js).
  const placeOf = (st) => GH.tally.place(A().steps, st);
  const placeText = (st) => { const p = placeOf(st); return p.of > 1 ? `${p.word} ${p.n} of ${p.of}` : ''; };
  // Where this step is in the workout.
  function eyebrow(st) {
    const it = st.item;
    if (st.kind === 'warmup') return 'Warm-up';
    if (st.kind === 'test') return 'Left vs right test';
    // [kinds] (A session of another kind names its block: "Intervals · round 2 of 8".)
    if (st.kind === 'interval') return [placeOf(st).label, placeText(st)].filter(Boolean).join(' · ');
    if (st.kind === 'cooldown') return P.mode === 'mobility' ? `Mobility · ${P.mob.idx + 1} of ${P.mob.steps.length}` : it.cardio ? 'Easy cardio' : 'Cool-down';
    if (st.leadOnly) return `Extra ${U.side(st.side).toLowerCase()} set`;
    return `${B().GROUP_NAME[it.group] || ''} · set ${st.set + 1} of ${st.of}`;
  }
  // How much, in words nobody can misread: "12 reps", "30 seconds", "2 minutes" (from two minutes up).
  function amountParts(n, timed) {
    if (!timed) return [n, n === 1 ? 'rep' : 'reps'];
    if (n < 120) return [n, n === 1 ? 'second' : 'seconds'];
    const m = Math.floor(n / 60), sec = n % 60;
    return [sec ? `${m}:${String(sec).padStart(2, '0')}` : m, m === 1 && !sec ? 'minute' : 'minutes'];
  }
  const amountHtml = (n, timed) => { const [v, unit] = amountParts(n, timed); return `<div class="pl-target">${U.roll(v, 'pl-big')}<span class="pl-unit">${unit}</span></div>`; };
  const amountText = (n, timed) => amountParts(n, timed).join(' ');
  // Which side, in words nobody can miss, right under the number: "Left leg first", then "Switch
  // sides" with "Right leg" (R26). The note says which limb that is where the name alone wouldn't
  // ("the one in front"). A move that takes turns between sides says so in the same place.
  function sideLine(st) {
    if (!st.side) {
      const turns = st.kind === 'test' ? '' : M().countWords(M().MOVES[st.item.moveId]);
      return turns ? `<p class="pl-side"><b>${U.esc(U.cap(turns))}</b></p>` : '';
    }
    const w = sideOf(st);
    const isLead = st.side === B().weakSide(U.S, st.item);
    const second = st.first === false && !st.leadOnly;
    const txt = st.kind === 'test' ? `${w.label}: max clean reps` : `${w.label}${st.first === true && !st.leadOnly ? ' first' : ''}`;
    return `<p class="pl-side${isLead ? ' is-lead' : ''}${second ? ' is-switch' : ''}" data-key="side-${st.side}">${second ? `${U.badge('Switch sides', 'accent')} ` : ''}<b>${U.esc(txt)}</b>${w.note ? `<span class="pl-side-note t-footnote rf-muted">${U.esc(w.note)}</span>` : ''}</p>`;
  }
  // The one instruction for this step (R21: one cue at a time, the next one each set, so all three
  // are met over a workout): the first cue on set 1, the second on set 2, and so on. Someone who
  // asked for simpler workouts keeps the first.
  function cueOf(st) {
    // (In the words for the kit it's done with: "a dumbbell in each hand" where the figure holds two.)
    const cues = M().cuesFor(M().MOVES[st.item.moveId], st.item.load && st.item.load.key, B().eqFor(U.S, A() ? A().day : U.today()));
    if (!cues.length || st.kind === 'test') return '';
    const n = U.S.complexity > 0 ? 0 : st.kind === 'set' ? st.set : st.kind === 'interval' ? st.round : 0;
    return cues[(n || 0) % cues.length];
  }
  // The instruction a step's screen shows, and its `step` event says (a test's is how to test).
  const screenCue = (st) => (st.kind === 'test' ? `${st.item.load ? st.item.load.label + '. ' : ''}Same weight both sides, full range, stop when form breaks.` : cueOf(st));
  // How hard to go, for a set (the line under the instruction, and the How to sheet's).
  function effortLine(st) {
    const it = st.item, A1 = GH.access;
    if (st.kind !== 'set') return '';
    if (isTimed(st)) return (A1 && A1.setHint(U.S.profile, it, true)) || 'Hold with good form. Stop early if it breaks.';
    const w = weightOf(it);
    if (w && w.first) return `New exercise: pick a weight you could lift about ${B().currentTarget(A(), st, U.S) + 2} times. It's remembered for next time.`;
    return `${st.leadOnly ? 'One set on this side only.' : (A1 && A1.setHint(U.S.profile, it)) || 'Stop with 1-3 reps left in the tank.'}${B().heldToFirst(U.S, st) ? ' Match the first side, never more.' : ''}`;
  }
  function dots(st) {
    if (st.kind !== 'set' || st.leadOnly || st.of <= 1) return '';
    return `<div class="pl-dots" aria-label="Set ${st.set + 1} of ${st.of}">${Array.from({ length: st.of }, (_, i) => `<i class="${i < st.set ? 'done' : i === st.set ? 'now' : ''}"></i>`).join('')}</div>`;
  }
  // The weight for an exercise (what the person picked this session, else the planned load), or null
  // for moves without one (a band, a ball, body weight). At home too, where there's more than one to
  // pick from: the weights they own (brain.js loadChoices).
  function weightOf(it) {
    if (!it || !it.load || it.load.kg == null) return null;
    if (!B().isGymFam(it.fam) && it.curLoad == null && B().loadChoices(U.S, it, A() ? A().day : U.today()).length < 2) return null;
    const kg = it.curLoad != null ? it.curLoad : it.load.kg;
    const m = M().MOVES[it.moveId];
    return { kg, label: B().fmtLoad(U.S, kg, it.load.key, m, B().eqFor(U.S, A() ? A().day : U.today())), first: !!it.load.guess && it.curLoad == null };
  }
  // What's next, for the rest: its name, how much and which side, where it is, and its instruction,
  // so getting into place happens before the clock runs out (R23). into: it follows straight on.
  function upNext(st, into) {
    if (!st) return '<p class="t-callout rf-muted">Last one.</p>';
    const it = st.item;
    const w = st.kind === 'set' ? weightOf(it) : null;
    const amount = st.kind === 'test' ? 'max reps' : isTimed(st) ? amountText(durationOf(st), true) : amountText(st.kind === 'set' ? B().currentTarget(A(), st, U.S) : st.target || it.target, false);
    const side = st.side ? sideOf(st).label.toLowerCase() : M().countWords(M().MOVES[it.moveId]);
    const where = st.kind === 'set' ? (st.leadOnly ? 'extra set' : `set ${st.set + 1} of ${st.of}`) : st.kind === 'interval' ? placeText(st) : eyebrow(st).toLowerCase();
    const cue = cueOf(st);
    return `<div class="pl-next"><span class="t-caption rf-muted">${into ? 'Then straight into' : 'Up next'}</span><span class="t-headline">${U.esc(it.name)}</span><span class="t-footnote rf-muted">${U.nb([amount + (w ? ` at ${w.label}` : ''), side, where].filter(Boolean).join(' · '))}</span>${cue ? `<span class="t-footnote pl-next-cue">${U.esc(cue)}</span>` : ''}</div>`;
  }

  /* ---------------------------------------------------------------- a move met for the first time */
  // Whether this person has met a move: walked through it or opened its How to (S.seen.howto), done
  // it in a workout in the log, or, for warm-ups and stretches (which no log names), has three
  // workouts behind them.
  let metLog = null;
  function met(id) {
    const S = U.S;
    if (!S) return true;
    if (S.seen && S.seen.howto && S.seen.howto[id]) return true;
    const log = S.log || [];
    if (!metLog || metLog.S !== S || metLog.n !== log.length) {
      const ids = new Set();
      let workouts = 0;
      for (const l of log) {
        if (l.type !== 'workout') continue;
        workouts++;
        for (const x of l.items || []) if (x.sets && x.sets.length) ids.add(x.moveId);
        if (l.finisher && l.finisher.rounds) ids.add(l.finisher.moveId);
      }
      metLog = { S, n: log.length, ids, workouts };
    }
    const m = M().MOVES[id];
    return metLog.ids.has(id) || (metLog.workouts >= 3 && !!m && m.group === 'mobility');
  }
  U.moveMet = (id) => {
    const S = U.S;
    if (!S || !M().MOVES[id] || (S.seen && S.seen.howto && S.seen.howto[id])) return;
    S.seen = S.seen || {};
    S.seen.howto = Object.assign({}, S.seen.howto, { [id]: 1 });
    U.save();
  };
  // A step whose move gets its walk-through first: never a test or a second side, and never twice.
  const needHow = (st) => !!(st && U.howTo && st.kind !== 'test' && st.first !== false && st.item && M().MOVES[st.item.moveId] && !met(st.item.moveId));

  /* ---------------------------------------------------------------- drawing */
  function progressBar() {
    if (P.mode === 'mobility') return U.progress(P.mob.idx / Math.max(1, P.mob.steps.length), 'Mobility progress');
    const a = A();
    if (!a) return U.progress(1, 'Workout progress');
    return U.progress(a.idx / Math.max(1, a.steps.length), 'Workout progress');
  }
  function top(title) {
    return `<div class="pl-top">
      ${U.glassBtn('chevron-down', P.mode === 'mobility' ? 'Close' : 'Minimize', 'plMin')}
      <div class="pl-prog">${progressBar()}<span class="t-caption rf-muted">${U.esc(title || '')}</span></div>
      ${P.mode === 'workout' && P.phase !== 'checkin' && P.phase !== 'next' ? U.glassBtn('more', 'Workout options', 'plMenu') : '<span class="ob-spacer"></span>'}
    </div>`;
  }
  function draw() {
    const el = root();
    if (!P || el.hidden) return;
    if (P.mode === 'workout' && !A() && !['next'].includes(P.phase)) { closeDone(); return; }
    let html = '';
    const st = cur();
    // A move this person hasn't met gets its walk-through before its first step (once that part
    // is in: asked for as the player opened, and the step shows meanwhile).
    if (P.phase === 'step' && needHow(st)) P.phase = 'howto';
    else if (P.phase === 'howto' && !(st && U.howTo)) P.phase = 'step';
    else if (P.phase === 'step' && st && !U.howTo && GH.lazy && !P.howAsked) { P.howAsked = true; GH.lazy('howto').then(() => { if (P && P.phase === 'step' && !root().hidden) draw(); }, () => {}); }
    if (P.phase === 'checkin') html = viewCheckin();
    else if (P.phase === 'next') html = viewNext();
    else if (P.phase === 'mobdone') html = viewMobDone();
    else if (P.phase === 'rest') html = viewRest();
    else if (!st) { if (P.mode === 'mobility') { finishMobility(); return; } P.phase = 'checkin'; html = viewCheckin(); }
    else if (P.phase === 'howto') html = viewHowTo(st);
    else html = viewStep(st);
    // Patch in place: the bar, buttons and diagram stay put while the content changes.
    const phase = P.phase === 'countdown' || P.phase === 'running' ? 'step' : P.phase;
    const idx = P.mode === 'mobility' ? P.mob.idx : A() ? A().idx : '';
    const next = `${phase}:${idx}`;
    const changed = scene !== next;
    // Each scene gets fresh content (so controls never carry over from the last one); within a
    // scene, updates patch in place.
    html = html.replace(/<div class="(pl-main|pl-scroll)/, (m) => m.replace('<div', `<div data-key="scene-${next}"`));
    // (Where the figure is now, before the patch: it may travel into the next scene, moments.js.)
    const fx = changed && scene != null && mo().scene ? mo().scene(el) : null;
    U.morph(el, html);
    if (phase === 'rest') fitRest(el);
    if (changed && scene != null) { if (fx) fx(phase); else sceneIn(el, phase); }
    scene = next;
    const host = el.querySelector('.pl-fig, .pl-fig-how');
    const nx = P.phase === 'rest' ? cur() : null;
    if (host && st && (phase === 'step' || phase === 'howto')) mountFig(host, st, true);
    else if (host && nx) mountFig(host, nx, false);
    else if (fig) fig.ctl.pause(); // no figure on this view (the check-in, say): stop drawing it
    if (phase === 'howto' && changed) U.howTo.stills(el, st.item.moveId, st.side || null);
    // The step is told once it's on screen. (A changeover comes first: its side is told as it starts.)
    const key = `${P.mode}:${idx}`;
    if (st && (phase === 'step' || phase === 'howto') && !(P.phase === 'countdown' && P.switching) && P.said !== key) { P.said = key; say('step', stepSays(st, idx)); }
    loop();
  }

  // A rest that doesn't fit (a small phone with large text: the ring, the question, Up next and the
  // place held for Continue) draws its ring smaller, decided as the rest is drawn, so it never
  // changes size during the rest.
  function fitRest(el) {
    const main = el.querySelector('.pl-main.pl-rest');
    if (!main) return;
    main.classList.remove('is-tight');
    if (main.scrollHeight > main.clientHeight + 1) main.classList.add('is-tight');
  }
  if (G.addEventListener) G.addEventListener('resize', () => { if (P && P.phase === 'rest' && !root().hidden) fitRest(root()); });

  // A new step or phase slides in: the main block rises, the action row settles. It plays after
  // every set, so it's quick: in by 300 ms (1.9.0's took 380). (Until the moments' part is in: with
  // it, mo().scene plays this, and carries the figure between its card and Up next's picture.)
  function sceneIn(el, phase) {
    if (U.reduced()) return;
    const main = el.querySelector('.pl-main, .pl-scroll');
    const acts = el.querySelector('.pl-actions');
    if (main && main.animate) main.animate([{ opacity: 0, transform: `translateY(${phase === 'rest' ? 18 : 24}px)` }, { opacity: 1, transform: 'none' }], { duration: 300, easing: 'cubic-bezier(0.05, 0.7, 0.1, 1)' });
    if (acts && acts.animate) acts.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, delay: 60, easing: 'ease-out', fill: 'backwards' });
  }

  // Where the live heart rate goes, laid over the figure's card or the rest's ring (src/ui/hr.js, once
  // a device is connected). It takes no room.
  const hrSlot = (where) => (U.hrSlot ? U.hrSlot(where) : '');
  // The player's main button (one a screen), and the quiet one that can sit above it.
  const mainBtn = (act, label, icon) => `<button type="button" class="rf-btn rf-glass" data-variant="tinted" data-size="xl" data-act="${act}">${icon ? U.icon(icon) : ''}${label}</button>`;
  const quietBtn = (act, label, more) => `<div class="pl-adjust"><button type="button" class="rf-btn" data-variant="plain" data-size="sm" data-act="${act}">${label}</button>${more || ''}</div>`;
  const nextPartBtn = '<button type="button" class="rf-btn" data-variant="plain" data-size="sm" data-act="plNextPart">Next part</button>';

  // A step: where it is in the workout, the move's name, its figure (How to is a tap on it), how many
  // or how long with the side as part of it, the one instruction for now, and one main button.
  // Everything else is quieter: how hard to go, the weight, and "Did fewer?", which asks for the reps
  // done only when tapped.
  function viewStep(st) {
    const it = st.item;
    const timed = isTimed(st);
    const m = M().MOVES[it.moveId] || {};
    const clock = P.phase === 'countdown' || P.phase === 'running';
    const w = st.kind === 'set' ? weightOf(it) : null;
    const into = !clock && st.kind === 'set' ? straightInto(st) : null;
    let target = '', actions = '', quiet = '';
    if (clock) {
      // (What the clock reads now, so a redraw part-way through shows the time it's at.)
      const at = P.paused || Date.now();
      const count = P.phase === 'countdown' ? Math.max(1, Math.min(P.cd || 3, Math.ceil((P.goAt - at) / 1000))) : U.fmtDur(Math.max(0, (P.endAt - at) / 1000));
      target = `<div class="pl-timer">${U.ring(1, 'Time left', `<span class="pl-count rf-num">${count}</span>`, 'lg')}</div>${P.paused ? '<p class="pl-paused t-headline" role="status">Paused</p>' : P.phase === 'running' && P.halfOn ? `<p class="pl-half t-headline" role="status">${U.esc(P.half)}</p>` : ''}`;
      // (A hold or a walk stopped early keeps what was done of it; anything else is skipped.)
      const stop = (st.kind === 'set' && P.phase === 'running') || it.cardio ? 'Stop early' : 'Skip';
      if (P.paused) {
        quiet = P.phase === 'countdown' && !P.switching ? quietBtn('plCancelTimer', 'Cancel') : quietBtn('plStopEarly', stop);
        actions = mainBtn('plResume', 'Resume', 'play');
      } else if (P.phase === 'countdown' && P.switching) {
        // The changeover: it starts by itself; ready sooner, or not yet, is one tap.
        quiet = quietBtn('plPause', 'Pause');
        actions = mainBtn('plGo', 'Start now', 'play');
      } else if (P.phase === 'countdown') actions = '<button type="button" class="rf-btn rf-glass" data-size="lg" data-act="plCancelTimer">Cancel</button>';
      else {
        quiet = quietBtn('plPause', 'Pause', walkPart(st) && walkPart(stepsLeft()[0]) ? nextPartBtn : '');
        actions = mainBtn('plStopEarly', stop);
      }
    } else if (st.kind === 'test') {
      const prev = st.side && A().tests && A().tests[it.test] && A().tests[it.test][st.side === 'L' ? 'R' : 'L'];
      const last = (U.S.catchup[it.test].tests || []).slice(-1)[0];
      const def = prev || (last ? (st.side === 'L' ? last.left : last.right) : 10);
      target = `<div class="pl-target"><span class="pl-unit">Max reps</span></div><div class="pl-adjust">${U.stepper('plTest', def, 0, 200, 'Reps done')}</div>`;
      actions = mainBtn('plSaveTest', 'Save');
    } else if (timed) {
      const had = walked(st);
      target = had ? `${amountHtml(durationOf(st) - had, true)}<p class="pl-left t-footnote rf-muted">left of ${amountText(durationOf(st), true)}</p>` : amountHtml(durationOf(st), true);
      actions = mainBtn('plStartTimer', had ? 'Carry on' : 'Start', 'play');
    } else if (st.kind === 'set') {
      const t = B().currentTarget(A(), st, U.S), key = `${A().idx}:${it.moveId}:${t}`;
      if (P.repsFor !== key) { P.repsFor = key; P.reps = t; } // (reps picked stay picked through a redraw)
      target = amountHtml(t, false);
      // The reps done are asked only when they say they did fewer.
      quiet = P.fewer === A().idx ? `<div class="pl-adjust"><span class="t-footnote rf-muted">Reps you did</span>${U.stepper('plReps', P.reps, 0, t, 'Reps done', 'data-on="plReps"')}</div>` : quietBtn('plFewer', 'Did fewer?');
      actions = mainBtn('plDone', 'Done', 'check');
    } else {
      target = amountHtml(Number(st.target || it.target) || 0, false);
      actions = mainBtn('plDone', 'Done', 'check');
    }
    const weight = st.kind === 'test' ? '' : w
      ? `<button type="button" class="pl-load" data-act="plLoad" aria-label="Weight: ${U.esc(w.label)}. Change">${U.icon('dumbbell', 'sm')}<span class="rf-num">${U.esc(w.label)}</span>${U.icon('pencil', 'sm')}</button>`
      : it.load && it.load.label ? `<p class="pl-with t-footnote rf-muted">${U.esc(it.load.label)}</p>` : '';
    const cue = clock ? '' : screenCue(st);
    const effort = clock ? '' : effortLine(st);
    return `${top(P.mode === 'workout' ? U.S.active.session.title : 'Mobility flow')}
      <div class="pl-main">
        <p class="pl-eyebrow t-footnote rf-muted">${U.esc(eyebrow(st))}</p>
        <h1 class="pl-name">${U.esc(it.name)}</h1>
        ${hrSlot('step')}<button type="button" class="pl-fig-card" data-act="plHowTo" aria-label="How to do ${U.esc(it.name)}"><div class="pl-fig" data-morph="keep"></div>${U.tempoHtml(m)}<span class="pl-howto t-footnote">${U.icon('info', 'sm')}How to</span></button>
        <div class="pl-amount">${target}${sideLine(st)}${weight}</div>
        ${cue ? `<p class="pl-cue${st.kind === 'test' ? ' is-quiet' : ''}">${U.esc(cue)}</p>` : ''}
        ${effort ? `<p class="pl-hint t-footnote rf-muted">${U.esc(effort)}</p>` : ''}
        ${into ? `<p class="pl-then t-footnote">Then straight into ${U.esc(into.item.name)}.</p>` : ''}
        <div class="pl-meta">${dots(st)}</div>
      </div>
      <div class="pl-actions">${quiet}${actions}</div>`;
  }

  // The first time someone meets a move: where to start, the move, where it ends, each with a still
  // of the figure at that moment, then the one common mistake (src/ui/howto.js). Got it goes on to
  // the step. Never shown for the same move twice; How to is always a tap away afterwards.
  function viewHowTo(st) {
    const it = st.item;
    return `${top(P.mode === 'workout' ? U.S.active.session.title : 'Mobility flow')}
      <div class="pl-main pl-how">
        <p class="pl-eyebrow t-footnote rf-muted">New move: how to do it</p>
        <h1 class="pl-name">${U.esc(it.name)}</h1>
        <div class="pl-fig-card pl-how-card"><div class="pl-fig-how" data-morph="keep"></div></div>
        ${U.howTo.html(it.moveId, { side: st.side || null, load: it.load && it.load.key })}
        <p class="pl-try t-footnote rf-muted">Try it once now. It doesn't count.</p>
      </div>
      <div class="pl-actions">${mainBtn('plGotIt', 'Got it', 'check')}</div>`;
  }

  // The rest: the time left, what's next with its picture, and Skip. The reps just logged can be
  // changed here, and the last set of an exercise asks how many more there were.
  function viewRest() {
    const next = cur();
    const done = P.justDone;
    const left = P.restEnd ? Math.max(0, (P.restEnd - (P.paused || Date.now())) / 1000) : 0;
    const into = pairOf(done, next);
    const rirQ = P.askRir ? `<div class="pl-rir">
        <p class="t-headline">How many more could you have done?</p>
        ${U.seg('plRir', [['0', '0'], ['12', '1-2'], ['3', '3'], ['4', '4+']], P.rirAnswered || '', 'Reps left in the tank', ' data-on="plRir" data-sync')}
        <p class="t-footnote rf-muted">${P.askRir.kind === 'finisher' ? 'For the whole finisher.' : P.askRir.kind === 'kind' ? 'For the whole block. This sets next time.' : `For ${U.esc(P.askRir.name.toLowerCase())}. This sets next time.`}${((U.S.seen || {}).rirCount || 0) < 3 ? ' Only count reps with good form. A rough guess is fine.' : ''}</p>
      </div>` : '';
    const logged = done && done.kind === 'set' ? loggedLine(done) : '';
    // The rest ran out (or was skipped) with the question still waiting: the ring stays where it was,
    // empty, and "Rest over" takes its buttons' place in the same row, so the question and what's up
    // next stay put under a finger that may be on its way to an answer.
    const over = !P.restEnd && P.restTotal > 0;
    const btns = over ? '<p class="t-headline pl-rest-over">Rest over</p>'
      : P.paused ? '<p class="t-headline pl-rest-over">Paused</p><button type="button" class="rf-btn" data-act="plResume">Resume</button>'
        : '<button type="button" class="rf-btn" data-act="plMore">+15 s</button><button type="button" class="rf-btn" data-act="plSkipRest">Skip rest</button>';
    const timerBlock = P.restEnd || over
      ? `<div class="pl-timer${over ? ' is-over' : ''}">${U.ring(over ? 0 : left / Math.max(1, P.restTotal), over ? 'Rest over' : 'Rest left', `<span class="pl-count rf-num">${U.fmtDur(left)}</span>`, 'lg', 'sky')}${hrSlot('rest')}</div>
         <div class="pl-rest-btns">${btns}</div>`
      : '';
    const needCont = !P.restEnd && (P.askRir || !P.restTotal);
    // While a rest runs with the question asked, Continue's place is held (it comes once the rest is
    // over and the question still waits), so nothing above it moves when it does.
    const hold = !needCont && next && P.askRir ? '<span class="pl-actions-hold" aria-hidden="true"></span>' : '';
    return `${top(P.mode === 'workout' ? U.S.active.session.title : '')}
      <div class="pl-main pl-rest">
        <p class="pl-eyebrow t-footnote rf-muted">${into ? 'Change over' : P.restEnd || P.restTotal ? 'Rest' : 'Nice work'}</p>
        ${timerBlock}
        ${logged}
        ${rirQ}
        ${hrSlot('note')}${next ? `<button type="button" class="pl-next-row" data-act="plHowTo" aria-label="Up next, ${U.esc(next.item.name)}: how to do it"><div class="pl-fig pl-fig-sm" data-morph="keep"></div>${upNext(next, into)}<span class="pl-next-go" aria-hidden="true">${U.icon('chevron-right', 'sm')}</span></button>` : ''}
      </div>
      <div class="pl-actions">${needCont || !next ? mainBtn('plContinue', next ? 'Continue' : 'Finish') : hold}</div>`;
  }
  function loggedLine(st) {
    const log = A().logs[A().session.items.concat(A().session.extras).indexOf(st.item)];
    const last = log && log.sets[log.sets.length - 1];
    if (!last) return '';
    const at = last.load != null && st.item.load ? ` at ${B().fmtLoad(U.S, last.load, st.item.load.key, M().MOVES[st.item.moveId], B().eqFor(U.S, A().day))}` : '';
    return `<p class="pl-logged t-footnote rf-muted">Logged ${U.esc(amountText(last.amount, !!st.item.timed) + at)}${st.side ? ` (${U.esc(sideOf(st).label.toLowerCase())})` : ''} <button type="button" class="rf-btn" data-variant="plain" data-size="sm" data-act="plAmend">Change</button></p>`;
  }

  /* ---------------------------------------------------------------- timing */
  // Timer moments go through plat().cue: a beep (Sound) and a buzz (Vibration), which in the app with
  // haptics on is that moment's own haptic: countdown for each of the 3-2-1, go, and done at the end.
  function loop() {
    if (!P || root().hidden) return;
    // (A paused clock is read at the moment it was paused: nothing on it moves.)
    const now = P.paused || Date.now();
    const el = root();
    // The count's seconds tick. A minute passing and time added roll it (mo().count), and so does
    // a tick that comes while that roll is still on its way (set as text, it would cut the roll off).
    const setCount = (txt) => {
      const c = el.querySelector('.pl-count');
      if (!c) return;
      const was = shownCount.has(c) ? shownCount.get(c) : c.textContent;
      shownCount.set(c, txt);
      if (was === txt) return;
      const mins = (t) => (t.includes(':') ? t.split(':')[0] : null);
      const secs = (t) => t.split(':').reduce((a, x) => a * 60 + Number(x), 0);
      const roll = mo().count && (now - P.rolledAt < 700 || (mins(was) != null && mins(txt) != null && mins(was) !== mins(txt)));
      if (!roll) { c.textContent = txt; return; }
      P.rolledAt = now;
      mo().count(c, txt, secs(txt) - secs(was));
    };
    // (A rest's ring that's filling as the rest begins is left to it for those two frames.)
    const setRing = (v) => { const r = el.querySelector('.rf-ring'); if (r && !r.hasAttribute('data-gh-fill')) { r.style.setProperty('--rf-value', Math.max(0, Math.min(1, v)).toFixed(3)); r.setAttribute('aria-valuenow', String(Math.round(v * 100))); } };
    // Each of the 3-2-1 is a beat on the count, with its cue; a rest ending is one on the ring.
    const beat = (big) => { if (mo().beat) mo().beat(el.querySelector(big ? '.pl-timer .rf-ring' : '.pl-count'), big); };
    if (P.phase === 'countdown') {
      const s = Math.min(P.cd || 3, Math.ceil((P.goAt - now) / 1000)); // 3-2-1, however late a tick runs
      // (A changeover's first seconds are quiet: its last three are the 3-2-1.)
      if (s > 0 && s !== P.lastCue) { if (s <= 3) plat().cue('countdown'); P.lastCue = s; setCount(String(Math.max(1, s))); if (s <= 3) beat(); }
      if (P.switching) sayCount(s, P.cd, false);
      if (now >= P.goAt) { plat().cue('go'); P.phase = 'running'; P.startAt = now - (P.had || 0) * 1000; P.endAt = P.startAt + P.dur * 1000; P.lastCue = null; P.told = null; draw(); return; }
      setCount(String(Math.max(1, s)));
      setRing(1);
    } else if (P.phase === 'running') {
      const left = (P.endAt - now) / 1000;
      const s = Math.ceil(left);
      const tick = left > 0 && s <= 3 && s !== P.lastCue;
      if (tick) { plat().cue('countdown'); P.lastCue = s; }
      if (left <= 0) { plat().cue('done'); finishTimed(P.dur, true); return; }
      sayCount(s, P.dur, false);
      // Halfway through circles and the like, the screen says to go the other way (the move's `half`).
      if (P.half && !P.halfOn && left <= P.dur / 2) { P.halfOn = true; plat().cue('go'); draw(); return; }
      setCount(U.fmtDur(left));
      if (tick) beat();
      setRing(left / P.dur);
    } else if (P.phase === 'rest' && P.restEnd) {
      const left = (P.restEnd - now) / 1000;
      const s = Math.ceil(left);
      const tick = left > 0 && s <= 3 && s !== P.lastCue;
      if (tick) { plat().cue('countdown'); P.lastCue = s; }
      if (left <= 0) {
        plat().cue('done');
        P.restEnd = null; P.lastCue = null;
        sayRestEnd(false);
        if (P.askRir && P.rirAnswered == null) { draw(); beat(true); return; } // keep the question up
        endRest();
        return;
      }
      sayCount(s, P.restTotal, true);
      setCount(U.fmtDur(left));
      if (tick) beat();
      setRing(left / Math.max(1, P.restTotal));
    }
  }
  // sw: this is the other side of the move just done, so the countdown is the changeover: a few
  // seconds more (brain.switchSecs), under "Switch sides".
  function startTimer(sw) {
    const st = cur();
    if (!st) return;
    unpause();
    // A move met for the first time in a flow that starts by itself: its walk-through first.
    if (!sw && needHow(st)) { P.phase = 'howto'; P.thenStart = true; draw(); return; }
    const m = M().MOVES[st.item.moveId] || {};
    P.dur = durationOf(st);
    P.had = walked(st);
    P.phase = 'countdown';
    P.switching = !!sw;
    P.cd = sw ? B().switchSecs(st.item) : 3;
    P.goAt = Date.now() + P.cd * 1000;
    P.half = !st.side && m.half && P.dur >= 20 ? m.half : null;
    P.halfOn = false;
    P.lastCue = null;
    P.told = null;
    if (sw) saySwitch(st, P.cd);
    const fresh = !root().querySelector('.pl-timer');
    draw();
    // The ring pops in where the seconds were (on the step's own screen; a new scene brings its own).
    if (fresh && mo().timerIn) mo().timerIn(root());
  }
  function endRest() {
    unpause();
    sayRestEnd(false);
    const next = cur();
    const auto = P.autoStart && next && next.kind === 'interval';
    P.phase = 'step'; P.askRir = null; P.rirAnswered = null; P.justDone = null; P.restTotal = 0; P.autoStart = false;
    if (!next) { if (P.mode === 'mobility') finishMobility(); else { P.phase = 'checkin'; draw(); } return; }
    if (auto) startTimer(); else draw();
  }
  // Seconds the clock has run on the step on screen: to where it's paused, never past its length.
  const ran = () => (P && P.phase === 'running' ? Math.max(0, Math.min(P.dur, ((P.paused || Date.now()) - P.startAt) / 1000)) : 0);
  // The seconds of a round or a walk left part-way through, which count (brain.doneOf).
  const cutSecs = () => { const st = P && P.mode === 'workout' ? cur() : null; return st && st.kind === 'interval' && Math.round(ran()) || undefined; };
  // Kept with the workout as it's finished or put away, so a check-in done tomorrow still has the
  // minutes of a walk left today.
  const keepCut = () => { const secs = cutSecs(); if (secs) A().cut = secs; U.save(); };
  // (The app left with a clock running: Android may close it before it's back.)
  if (GH.platform && GH.platform.on) GH.platform.on('pause', () => { if (cutSecs()) keepCut(); });
  // A part of a walk (an easy, brisk or fast one).
  const walkPart = (st) => !!(st && st.kind === 'interval' && st.item.cardio);
  // Seconds already walked of the part on screen, when the workout was kept for later in the middle of
  // it (or the phone closed the app): it goes on from there. (A round of a few seconds starts again.)
  const walked = (st) => { const c = P && P.mode === 'workout' && walkPart(st) ? Number(A().cut) || 0 : 0; return c > 0 && c < durationOf(st) - 2 ? Math.floor(c) : 0; };
  // byTimer: the timer ran out, and its cue already buzzed (so nothing more here to cut it short);
  // also a skip, whose haptic comes after (Skip, below). skipped: passed over after `secs` of it, so
  // it isn't a round done.
  function finishTimed(secs, byTimer, skipped) {
    const st = cur();
    if (!st) return;
    unpause();
    if (P.mode === 'mobility') {
      const sw = otherSideNext(st, P.mob.steps[P.mob.idx + 1]);
      P.mob.idx++; P.phase = 'step'; P.mob.got += secs;
      if (P.mob.idx >= P.mob.steps.length) finishMobility(byTimer);
      else { if (!byTimer) U.haptic('nav'); startTimer(sw); }
      return;
    }
    complete(skipped ? { skipped: true, secs: Math.round(secs) } : st.kind === 'set' || walkPart(st) ? { secs: Math.round(secs) } : {}, byTimer);
  }
  // A step that starts the next hold's 3-2-1 at once (a mobility flow, a finisher round) has that
  // first beat as its feel: a haptic played over it would drop it.
  const counting = () => !!P && P.phase === 'countdown';
  U.act.plStartTimer = () => { plat().unlockAudio(); startTimer(); };
  U.act.plCancelTimer = () => { if (!P) return; unpause(); U.haptic('back'); P.phase = 'step'; draw(); };
  // Start now: the rest of a changeover's countdown is skipped.
  U.act.plGo = () => { if (!P || P.phase !== 'countdown') return; unpause(); P.goAt = Date.now(); loop(); };
  // Pause holds whatever clock is running (a 3-2-1, a hold, a changeover, a rest) where it is, and
  // Resume carries on from there. Anything else that moves on ends the pause first (unpause).
  const clockOn = () => !!P && (P.phase === 'countdown' || P.phase === 'running' || (P.phase === 'rest' && !!P.restEnd));
  function pause() {
    if (!clockOn() || P.paused || root().hidden) return false;
    P.paused = Date.now();
    say('pause');
    draw();
    return true;
  }
  function resume() {
    if (!clockOn() || !P.paused) return false;
    const held = Date.now() - P.paused;
    P.paused = null;
    for (const k of ['goAt', 'startAt', 'endAt', 'restEnd']) if (P[k]) P[k] += held;
    say('resume');
    draw();
    return true;
  }
  function unpause() { if (P && P.paused) { P.paused = null; say('resume'); } }
  U.act.plPause = () => { if (pause()) U.haptic('pause'); };
  U.act.plResume = () => { if (resume()) U.haptic('go'); };
  // Did fewer? shows the stepper for the reps done, in its place.
  U.act.plFewer = () => { if (!P || !A()) return; P.fewer = A().idx; draw(); const i = root().querySelector('#plReps'); if (i) i.focus({ preventScroll: true }); };
  // Got it: the move is met (its walk-through never comes by itself again), and its step is next.
  U.act.plGotIt = () => {
    const st = cur();
    if (!P || P.phase !== 'howto' || !st) return;
    U.moveMet(st.item.moveId);
    U.haptic('go');
    P.phase = 'step';
    if (P.thenStart) { P.thenStart = false; startTimer(); } else draw();
  };
  // Stop early logs what was done of a hold (setDone) or a walk; on a warm-up, a cool-down or a round
  // it's Skip, which doesn't count it as done.
  U.act.plStopEarly = () => {
    const st = cur();
    if (!P || !st) return;
    const secs = ran();
    if (st.kind === 'set' && P.phase === 'running') { finishTimed(Math.max(1, secs)); return; }
    // A walk stopped is over, its other parts with it: on to what follows, or to the check-in (from
    // where Back to the workout goes on with it).
    if (walkPart(st)) {
      const a = A();
      let n = a.idx + 1;
      while (walkPart(a.steps[n])) n++;
      if (n >= a.steps.length) { U.act.plFinishNow(); return; }
      a.steps.splice(a.idx + 1, n - a.idx - 1);
      finishTimed(secs);
      return;
    }
    // Skipping a one-sided warm-up, stretch or finisher round skips both its sides: the other side's
    // step goes too (its rest and its question stay with this one).
    const list = P.mode === 'mobility' ? P.mob.steps : A().steps, i = P.mode === 'mobility' ? P.mob.idx : A().idx;
    if (otherSideNext(st, list[i + 1])) { const [other] = list.splice(i + 1, 1); st.rest = other.rest; if (other.askRir) st.askRir = true; }
    finishTimed(secs, true, true);
    if (!counting()) U.haptic('skip');
  };
  // On to a walk's next part, with the minutes of this one.
  U.act.plNextPart = () => { if (P && P.phase === 'running' && walkPart(cur())) { finishTimed(ran(), true); if (!counting()) U.haptic('skip'); } };
  U.act.plMore = () => { if (P && P.restEnd && !P.paused) { P.restEnd += 15000; P.restTotal += 15; P.rolledAt = Date.now(); loop(); U.haptic('extend'); } };
  U.act.plSkipRest = () => {
    if (!P) return;
    unpause();
    sayRestEnd(true);
    P.restEnd = null;
    if (P.askRir && P.rirAnswered == null) draw(); else endRest();
    if (!counting()) U.haptic('skip');
  };
  // Continue: the next set (go), or the check-in after the last one (nav).
  U.act.plContinue = () => {
    endRest();
    if (P && P.phase === 'step') U.haptic('go');
    else if (P && P.phase === 'checkin') U.haptic('nav');
  };

  /* ---------------------------------------------------------------- completing steps */
  function complete(result, byTimer) {
    const S = U.S;
    const a = A();
    const st = a.steps[a.idx];
    unpause();
    // A timer that ran out has had its done cue. A tap gets setDone for a set or test it logged, and
    // nav for moving on past a warm-up, cool-down or finisher round.
    if (!byTimer) U.haptic(st.kind === 'set' || st.kind === 'test' ? 'setDone' : 'nav');
    const linesBefore = (a.testLines || []).length;
    B().completeStep(S, Object.assign({ now: Date.now() }, result));
    U.save();
    if ((a.testLines || []).length > linesBefore) U.toast(a.testLines[a.testLines.length - 1], 'neutral');
    const next = a.steps[a.idx];
    // The other side of the same move comes next: a timed one starts by itself after the changeover.
    const other = otherSideNext(st, next);
    const sw = other && isTimed(next);
    const rest = (st.kind === 'set' || st.kind === 'interval') ? (st.rest || 0) : 0;
    P.justDone = st;
    // (Not about rounds that were all skipped.)
    P.askRir = st.askRir && !(st.kind === 'interval' && a.finisher && !a.finisher.rounds) ? st.item : null;
    P.rirAnswered = null;
    P.autoStart = st.kind === 'interval' && next && next.kind === 'interval';
    if (rest > 0 && next) {
      P.phase = 'rest'; P.restTotal = rest; P.restEnd = Date.now() + rest * 1000; P.lastCue = null;
      sayRest(rest, next);
    } else if (P.askRir) {
      // (No clock, only the question: a rest of no seconds, over when Continue is tapped.)
      P.phase = 'rest'; P.restTotal = 0; P.restEnd = null;
      sayRest(0, next);
    } else if (!next) {
      P.phase = 'checkin';
    } else {
      P.phase = 'step';
      if (sw || P.autoStart) { startTimer(sw); return; }
      // (A counted one waits for its Done: the screen says Switch sides, and so does the event.)
      if (other) saySwitch(next, 0);
    }
    draw();
  }
  U.act.plDone = () => {
    const st = cur();
    if (!st) return;
    if (P.mode === 'mobility') { finishTimed(durationOf(st)); return; }
    if (st.kind === 'set' && !st.item.timed) {
      const input = root().querySelector('#plReps');
      const v = input ? parseInt(input.value, 10) : P.reps;
      complete({ reps: isFinite(v) ? Math.max(0, v) : P.reps });
    } else complete({});
  };
  // (A control in the player can still change as it's put away, once the workout is gone.)
  U.on.plReps = (el, ev, v) => { if (P && isFinite(v)) P.reps = v; };
  U.act.plSaveTest = () => {
    const input = root().querySelector('#plTest');
    const v = parseInt(input && input.value, 10);
    complete({ value: isFinite(v) ? Math.max(0, v) : 0 });
  };
  // Taken at once (data-sync on the control), not a frame later like other segmented controls: a
  // redraw in between (the rest ending, a toast) would draw the question with nothing picked.
  U.on.plRir = (el, ev, v) => {
    if (!P || !P.askRir) return;
    B().setRir(U.S, P.askRir, String(v));
    P.rirAnswered = String(v);
    U.S.seen = U.S.seen || {};
    U.S.seen.rirCount = (U.S.seen.rirCount || 0) + 1;
    U.save();
    // With the rest over, the answer stays on screen and Continue (right under it) moves on. Moving
    // on by itself would change the screen under a finger already on its way to Continue, and that
    // tap would land on the next set's Done and log it. The screen is redrawn once the thumb has
    // landed.
    if (!P.restEnd) setTimeout(() => { if (P && P.rirAnswered === String(v)) draw(); }, 280);
  };
  U.act.plAmend = () => {
    const st = P.justDone;
    const a = A();
    if (!st || !a) return;
    const log = a.logs[a.session.items.concat(a.session.extras).indexOf(st.item)];
    const last = log && log.sets[log.sets.length - 1];
    if (!last) return;
    const loaded = last.load != null && weightOf(st.item);
    P.amendLoad = loaded ? last.load : null;
    U.sheet({
      title: 'Change what you logged', size: 'fit',
      body: `<div class="sheet-pad"><p class="t-callout rf-muted">${U.esc(st.item.name)}${st.side ? `, ${U.side(st.side).toLowerCase()}` : ''}</p><div class="ob-center">${U.stepper('amendVal', last.amount, 0, Math.max(last.target, last.amount) + 20, st.item.timed ? 'Seconds' : 'Reps')}</div>
        ${loaded ? `<p class="t-footnote rf-muted load-label">Weight</p>${loadChips(st.item, last.load, 'plAmendLoad')}` : ''}</div>`,
      action: { label: 'Save', act: 'plAmendSave' },
    });
  };
  U.on.plAmendLoad = (el, ev, v) => { if (P && isFinite(parseFloat(v))) P.amendLoad = parseFloat(v); };
  U.act.plAmendSave = () => {
    const input = document.getElementById('amendVal');
    const v = parseInt(input && input.value, 10);
    B().amendLast(U.S, isFinite(v) ? v : null, P.amendLoad);
    U.save();
    U.haptic('save');
    P.amendLoad = null;
    const top = U.topSheet(); if (top) top.close('ok');
    draw();
  };

  // Weight choices around the current one, as chips, plus "Other" for anything else.
  function loadChips(it, curKg, act) {
    const choices = B().loadChoices(U.S, Object.assign({}, it, { curLoad: curKg }), A().day);
    // Picking a weight to use closes its sheet, the one it's on too (data-repick).
    const now = choices.find((c) => Math.abs(c.kg - curKg) < 1e-6);
    return `<div class="load-chips">${U.choice(act, choices.map((c) => [c.kg, c.label]), now ? now.kg : '', 'Weight', ` data-on="${act}"${act === 'plLoadPick' ? ' data-repick' : ''}`)}</div>
      <div class="ob-add"><div class="rf-field-control"><input class="rf-input" type="number" inputmode="decimal" id="plLoadOther" placeholder="Other weight (${U.wUnit()})" aria-label="Other weight"></div><button type="button" class="rf-btn" data-size="sm" data-act="plLoadOther" data-arg="${act}">Use</button></div>`;
  }
  U.act.plLoad = () => {
    const st = cur();
    const w = st && weightOf(st.item);
    if (!w) return;
    U.sheet({
      title: 'Weight', size: 'auto',
      body: `<div class="sheet-pad"><p class="t-callout rf-muted">${U.esc(st.item.name)}. ${w.first ? `A first guess. Pick one you could lift about ${B().currentTarget(A(), st, U.S) + 2} times.` : 'For the rest of this exercise.'}</p>${loadChips(st.item, w.kg, 'plLoadPick')}</div>`,
    });
  };
  U.on.plLoadPick = (el, ev, v) => {
    const st = cur();
    if (!st || !isFinite(parseFloat(v))) return;
    B().setItemLoad(U.S, st.item, parseFloat(v));
    U.save();
    const top = U.topSheet(); if (top) top.close('ok');
    draw();
  };
  U.act.plLoadOther = (el) => {
    const input = document.getElementById('plLoadOther');
    const v = parseFloat(input && input.value);
    if (!(v > 0 && v < 1000)) { U.haptic('deny'); U.toast('Enter a weight like 60', 'caution'); return; }
    const kg = B().fromUnit(v, U.wUnit());
    if (el.dataset.arg === 'plAmendLoad') { P.amendLoad = kg; U.act.plAmendSave(); return; }
    const st = cur();
    if (st) B().setItemLoad(U.S, st.item, kg);
    U.save();
    U.haptic('save');
    const top = U.topSheet(); if (top) top.close('ok');
    draw();
  };

  /* ---------------------------------------------------------------- options: how to, swap, skip, end */
  U.act.plHowTo = () => {
    const st = cur();
    if (!st) return;
    covered = true;
    if (fig) fig.ctl.pause();
    const sh = U.moveSheet(st.item.moveId, { side: st.side, effort: P.phase === 'rest' ? '' : effortLine(st), onClose: () => { covered = false; if (P && !root().hidden) draw(); } });
    if (!sh) { covered = false; if (fig) fig.ctl.play(); } // no sheet opened: keep the figure going
  };
  // The workout's options: a menu that grows out of its button (U.menu). Cancel asks first.
  U.act.plMenu = (el) => {
    const st = cur();
    const canSwap = st && st.kind === 'set' && !st.leadOnly;
    const items = st ? [
      { act: 'plHowTo', icon: 'info', label: 'How to do it' },
      canSwap ? { act: 'plSwap', icon: 'shuffle', label: 'Swap this exercise' } : false,
      st.kind === 'set' ? { act: 'plSkipItem', icon: 'skip-forward', label: 'Skip remaining sets' } : false,
    ] : [];
    // (Rows other parts add, U.playerMenu: the voice coach's on and off, say.)
    for (const f of U.playerMenu) { try { const x = f(st); if (Array.isArray(x)) items.push(...x.filter(Boolean)); else if (x) items.push(x); } catch (e) { /* their row, their trouble */ } }
    if (items.length) items.push(null);
    items.push({ act: 'plFinishNow', icon: 'flag', label: 'Finish now and check in' }, { act: 'plCancel', icon: 'close', label: 'Cancel workout', tone: 'critical' });
    U.menu(el && el.closest ? el : document.querySelector('.player [data-act="plMenu"]'), items, { label: 'Workout options' });
  };
  U.act.plSwap = () => {
    const st = cur();
    if (!st) return;
    const top = U.topSheet(); if (top) top.close('swap');
    const opts = B().swapOptions(U.S, st.item, U.today());
    U.sheet({
      title: 'Swap exercise', size: 'auto',
      // A tap swaps at once, so the rows carry no chevron (that promises another page).
      body: opts.length ? `<ul class="rf-list">${opts.map((o) => U.row({ title: U.esc(o.name), sub: U.esc(o.why), act: 'plSwapTo', arg: o.id })).join('')}</ul>
        <ul class="rf-list sheet-gap">${U.row({ icon: 'eye', tone: 'rose', title: 'Don\'t show this move again', sub: 'Swaps it out now and keeps it out of future plans', act: 'plExclude', arg: opts[0].id })}</ul>`
        : '<p class="sheet-pad t-callout rf-muted">No other move fits your equipment.</p>',
    });
  };
  function swapTo(id, exclude) {
    const st = cur();
    if (!st) return;
    if (exclude && !U.S.excluded.includes(st.item.moveId)) U.S.excluded.push(st.item.moveId);
    B().swapItem(U.S, st.item, id);
    U.save();
    const top = U.topSheet(); if (top) top.close('ok');
    unpause();
    sayRestEnd(true);
    P.phase = 'step';
    P.said = null; // (the new move is told: the voice and the lock screen had the old one)
    P.fewer = null;
    draw();
    U.haptic('swap');
    U.toast(`Swapped to ${M().MOVES[id].name.toLowerCase()}`, 'neutral');
  }
  U.act.plSwapTo = (el) => swapTo(el.dataset.arg, false);
  U.act.plExclude = (el) => swapTo(el.dataset.arg, true);
  U.act.plSkipItem = () => {
    const st = cur();
    const a = A();
    if (!st || !a) return;
    a.steps = a.steps.filter((s, k) => k < a.idx || s.item !== st.item);
    U.save();
    const top = U.topSheet(); if (top) top.close('ok');
    unpause();
    sayRestEnd(true);
    P.phase = 'step';
    P.said = null;
    draw();
    U.haptic('skip');
  };
  // Finish now: the check-in, with a clock that was running held where it is (from: where it came
  // from), so Back to the workout carries on from there.
  U.act.plFinishNow = () => {
    const top = U.topSheet(); if (top) top.close('ok');
    if (!P || P.mode !== 'workout' || !A() || P.phase === 'checkin') return;
    B().clock(A(), Date.now());
    sayRestEnd(true);
    P.from = P.phase;
    keepCut();
    if (P.phase !== 'running') unpause();
    else if (!P.paused) { P.paused = Date.now(); say('pause'); }
    U.haptic('nav');
    P.phase = 'checkin';
    draw();
  };
  const canBack = () => !!(P && P.mode === 'workout' && P.phase === 'checkin' && P.from && A() && cur());
  U.act.plBack = () => {
    if (!canBack()) return;
    U.haptic('back');
    const from = P.from;
    P.from = null;
    if (from === 'running') delete A().cut; // (its clock goes on)
    // (A rest is over by then: its question if it's still to answer, else the next step.)
    if (from === 'rest') { P.restEnd = null; P.autoStart = false; if (!P.askRir || P.rirAnswered != null) { endRest(); return; } }
    P.phase = from === 'running' || from === 'rest' ? from : 'step';
    draw();
  };

  /* ---------------------------------------------------------------- check-in */
  function viewCheckin() {
    if (!P.ck) P.ck = { rating: 'right', complicated: false, pain: [], weight: null };
    const d = B().doneOf(A());
    const ck = P.ck;
    // A flare day (gentle range of motion only) has no sets to rate.
    const flare = !!(A() && A().session && A().session.flare);
    return `${top('Check-in')}
      <div class="pl-scroll">
        <h1 class="rf-large-title">Check-in</h1>
        <p class="t-callout rf-muted pl-pad">${flare ? (d.pct ? 'A gentle day done. It counts for your streak.' : 'Not enough of it done to count for your streak.') : `${doneWords(A())}${d.pct < 0.5 ? ' Under half, so it\'s saved but won\'t count for your streak.' : ''}`}</p>
        ${flare ? '' : `<div class="ob-group"><h3 class="rf-list-header">How was it?</h3><div class="ob-pad">${U.seg('ckRating', [['easy', 'Too easy'], ['right', 'About right'], ['hard', 'Too hard']], ck.rating, 'How was it', ' data-on="ckRating"')}</div></div>
        <div class="ob-group"><h3 class="rf-list-header">Too complicated?</h3><div class="ob-pad">${U.seg('ckComplicated', [['false', 'No'], ['true', 'Yes, simpler please']], String(ck.complicated), 'Too complicated', ' data-on="ckComplicated"')}</div></div>`}
        <div class="ob-group"><h3 class="rf-list-header">Anything hurt?</h3><div class="ob-chips">${JOINTS.map(([id, t]) => U.chip(t, ck.pain.includes(id), `data-on="ckPain" data-v="${id}"`)).join('')}</div><p class="rf-list-footer">Moves that load it get swapped out for two weeks.</p></div>
        <div class="ob-group"><h3 class="rf-list-header">Weight today (optional)</h3><div class="ob-fields"><div class="rf-field"><div class="rf-field-control"><input class="rf-input" type="number" inputmode="decimal" placeholder="${U.wUnit()}" aria-label="Weight in ${U.wUnit()}" data-on="ckWeight" value="${ck.weight == null ? '' : ck.weight}"></div></div></div></div>
      </div>
      <div class="pl-actions">${canBack() ? quietBtn('plBack', 'Back to the workout') : ''}<button type="button" class="rf-btn rf-glass" data-variant="tinted" data-size="xl" data-act="plSaveCheckin">Save check-in</button></div>`;
  }
  U.on.ckRating = (el, ev, v) => { P.ck.rating = v; };
  U.on.ckComplicated = (el, ev, v) => { P.ck.complicated = v === 'true'; };
  U.on.ckPain = (el, ev, v) => { const id = el.dataset.v; P.ck.pain = P.ck.pain.filter((x) => x !== id); if (v) P.ck.pain.push(id); };
  U.on.ckWeight = (el, ev, v) => { P.ck.weight = v > 0 ? v : null; };
  U.act.plSaveCheckin = () => {
    // The workout's own finish plays on the tap, before the saving and the Next screen's drawing
    // (they took 400 ms on a slow phone, the buzz with them).
    U.haptic('workoutDone');
    const tapped = Date.now();
    const S = U.S;
    const ck = P.ck || {};
    const before = B().calendar(S, A().day).streak.current;
    const title = A().session.title;
    const res = B().finishWorkout(S, { rating: ck.rating, complicated: ck.complicated, pain: ck.pain, weightKg: ck.weight ? U.toKg(ck.weight) : null, now: Date.now() });
    sayDone(title, res && B().minutesOf(res.entry));
    S.pendingLines = res ? res.lines : [];
    if (U.markSeen) U.markSeen('playerHint');
    // Badges this workout earned (and any not shown yet): the Next screen shows them itself.
    const fresh = U.badgeCheck ? U.badgeCheck('workout') : [];
    U.save(true);
    P.result = res; P.ck = null; P.paused = null; P.streakFrom = before; P.ach = fresh;
    P.phase = 'next';
    plat().keepAwake(false);
    draw();
    // Saved to Health Connect (when allowed), then a fresh read so today's numbers catch up.
    if (res && res.entry && GH.health && GH.health.writeWorkout(S, res.entry)) setTimeout(() => U.syncHealth('manual'), 2500);
    const el = root();
    const big = res && (res.celebrate.length || fresh.length);
    // Once the finish is over, the biggest thing the workout brought: a personal best, or a harder
    // move or heavier weight. New badges play their own as their card springs.
    const kinds = res && res.celebrate ? res.celebrate.map((c) => c.kind) : [];
    const then = kinds.includes('pr') ? 'pr' : kinds.includes('level') || kinds.includes('weight') ? 'levelUp' : null;
    if (then) setTimeout(() => U.haptic(then), Math.max(0, 700 - (Date.now() - tapped)));
    if (big && G.Refract && G.Refract.burst && !U.reduced()) {
      // One burst (14 beads, the most Refract 1.4 sprays), from the first of the cards as it lands:
      // the cards themselves land one after another (src/ui/moments.js), and three bursts at once
      // were more than the moment.
      setTimeout(() => { const c = el.querySelector('.celebrate'); if (c) { try { G.Refract.burst(c, { count: 14 }); } catch (e) { /* ignore */ } } }, 350);
    }
    const n = el.querySelector('.streak-roll');
    if (n && G.Refract && G.Refract.roll && !U.reduced()) setTimeout(() => { try { G.Refract.roll(n, n.dataset.to, { from: n.dataset.from, dir: 1 }); } catch (e) { /* ignore */ } }, 250);
    if (fresh.length && U.badgeSpring) U.badgeSpring(el);
  };

  // What the workout brought, a card each; three new bests or more share one.
  function celebrations(list) {
    const icon = (c) => U.icon(c.kind === 'pr' ? 'star' : c.kind === 'weight' ? 'bolt' : 'sparkle');
    const bests = list.filter((c) => c.kind === 'pr'), many = bests.length > 2;
    return (many ? `<div class="card celebrate is-many">${icon(bests[0])}<div><p class="t-headline">${bests.length} new bests</p><ul class="t-callout">${bests.map((c) => `<li>${U.nb(c.text.replace(/^New best: /, ''))}</li>`).join('')}</ul></div></div>` : '')
      + list.filter((c) => !many || c.kind !== 'pr').map((c) => `<div class="card celebrate">${icon(c)}<span class="t-headline">${U.esc(c.text)}</span></div>`).join('');
  }
  function viewNext() {
    const res = P.result || { lines: [], celebrate: [], done: true };
    const S = U.S;
    const streak = B().calendar(S, U.today()).streak.current;
    const lines = res.lines.filter((l) => l && l.text);
    return `${top('Done')}
      <div class="pl-scroll">
        <h1 class="rf-large-title">Next time</h1>
        ${res.done ? `<p class="t-callout pl-pad">Streak <span class="streak-roll rf-num t-headline" data-from="${P.streakFrom || 0}" data-to="${streak}">${streak}</span> ${streak === 1 ? 'day' : 'days'}</p>` : `<p class="t-callout rf-muted pl-pad">Saved. Under half ${res.entry && (res.entry.kind || !res.entry.planned) ? 'of it' : 'the sets'}, so it doesn't count for your streak.</p>`}
        ${celebrations(res.celebrate)}
        ${U.badgeCard ? U.badgeCard(P.ach) : ''}
        ${U.hcInvite ? U.hcInvite(S) : ''}
        ${lines.length ? `<ul class="rf-list next-lines">${lines.map((l) => U.row({ title: U.nb(l.text), sub: l.why ? U.esc(U.cap(l.why)) : '', icon: l.buy ? 'bag' : /Deload|less/.test(l.text) ? 'moon' : 'arrow-up-right', tone: l.buy ? 'amber' : /Deload|less|Eat/.test(l.text) ? 'indigo' : 'green' })).join('')}</ul>` : '<p class="t-callout rf-muted pl-pad">Same targets next time. Keep it up.</p>'}
        ${lines.length && U.whyLink ? `<p class="pl-pad">${U.whyLink('overload', 'How the plan decides this')}</p>` : ''}
        ${U.finishParts.map((f) => { try { return f(res, S) || ''; } catch (e) { return ''; } }).join('')}
      </div>
      <div class="pl-actions"><button type="button" class="rf-btn rf-glass" data-variant="tinted" data-size="xl" data-act="plClose">Done</button>${U.postBtn ? U.postBtn('workout') : ''}</div>`;
  }
  U.act.plClose = () => { U.haptic('dismiss'); closeDone(); };

  /* ---------------------------------------------------------------- mobility */
  // A flow or a snack counts when at least half of it was done, as a workout does; one skipped
  // through is put away without being logged.
  function finishMobility(byTimer) {
    const S = U.S;
    const day = U.today();
    P.cut = P.mob.got < P.mob.of / 2;
    if (P.cut) { sayClose(); P.phase = 'mobdone'; plat().keepAwake(false); dropFig(); draw(); U.haptic('nav'); return; }
    if (P.snack) GH.kinds.logSnack(S, day, P.snack.id); // [kinds]
    else B().logLight(S, day, 'mobility', true);
    U.save(true);
    sayDone('Mobility flow', P.mob.got / 60);
    P.phase = 'mobdone';
    const l = S.log.find((x) => x.type === 'light' && x.day === day);
    P.lightDone = !!(l && l.walk && l.mobility);
    plat().keepAwake(false);
    dropFig();
    draw();
    // After the last hold's done buzz when the timer ended it, so the two play one after the other.
    if (byTimer) setTimeout(() => U.haptic('workoutDone'), 450); else U.haptic('workoutDone');
    // Badges it earned (ten sessions, a streak kept going), told once that buzz is over.
    if (U.badgeCheck) setTimeout(() => U.badgeCheck('mobility'), 900);
  }
  function viewMobDone() {
    if (P.cut) return `${top(P.snack ? 'Snack' : 'Mobility')}
      <div class="pl-scroll"><h1 class="rf-large-title">Stopped early</h1>
        <p class="t-callout pl-pad">You skipped over half of it, so it isn't logged. You can start it again any time today.</p></div>
      <div class="pl-actions"><button type="button" class="rf-btn rf-glass" data-variant="tinted" data-size="xl" data-act="plClose">Done</button></div>`;
    // [kinds] (An exercise snack says so.)
    if (P.snack) return `${top('Snack')}
      <div class="pl-scroll"><h1 class="rf-large-title">Snack done</h1>
        <p class="t-callout pl-pad">${U.esc(`${P.snack.title} done. A minute or two, a few times a day, adds up.`)}</p></div>
      <div class="pl-actions"><button type="button" class="rf-btn rf-glass" data-variant="tinted" data-size="xl" data-act="plClose">Done</button></div>`;
    return `${top('Mobility')}
      <div class="pl-scroll"><h1 class="rf-large-title">Mobility done</h1>
        <p class="t-callout pl-pad">${B().seatedPlan(U.S.profile) ? (P.lightDone ? 'Seated cardio and mobility both done: today counts for your streak.' : 'Add your seated cardio to make today count for your streak.') : P.lightDone ? 'Walk and mobility both done: today counts for your streak.' : 'Add a walk to make today count for your streak.'}</p></div>
      <div class="pl-actions"><button type="button" class="rf-btn rf-glass" data-variant="tinted" data-size="xl" data-act="plClose">Done</button></div>`;
  }

  // What the voice coach and the lock-screen controls can ask of the player: 'next' (what the main
  // button does now: done with the set, start, skip the rest, got it), 'pause' and 'resume'. False
  // when it doesn't apply (no player on screen, a check-in or the finish, nothing to pause).
  U.player = {
    // (Drawn again for a part that came in after it did.)
    redraw() { if (P && !root().hidden) draw(); },
    command(name) {
      if (!P || root().hidden || covered) return false;
      if (name === 'pause') return pause();
      if (name === 'resume') return resume();
      if (name !== 'next' || P.phase === 'checkin' || P.phase === 'next' || P.phase === 'mobdone') return false;
      if (P.paused) return resume();
      if (P.phase === 'rest') { if (P.restEnd) U.act.plSkipRest(); else if (root().querySelector('[data-act="plContinue"]')) U.act.plContinue(); else return false; return true; }
      if (P.phase === 'countdown') { U.act.plGo(); return true; }
      if (root().querySelector('[data-act="plNextPart"]')) { U.act.plNextPart(); return true; }
      const b = root().querySelector('.pl-actions > .rf-btn[data-variant="tinted"]');
      const act = b && U.act[b.dataset.act];
      if (!act) return false;
      act(b);
      return true;
    },
  };

  // Opening the app mid-workout.
  U.resumePrompt = () => {
    const a = A();
    if (!a) return;
    if (a.day === U.today()) U.toast('Workout in progress', 'neutral', `${a.session.title}`, { label: 'Resume', onClick: () => { U.haptic('go'); U.openPlayer(); } });
  };
})(typeof window !== 'undefined' ? window : globalThis);
