/* Parts of the app that load the first time they're needed (scripts/build.mjs APP_CHUNKS): set-up,
 * the plan review with Why this plan, How it works, and a badge's share card. Until a part is in,
 * the rest of the app calls the small stand-ins here: an action loads its part, then runs the real
 * one with the same element and event; a screen draws its bar and title, and the page itself once
 * its part is in. Each part replaces its stand-ins as it runs. Once the first frame is drawn, the
 * likely ones load while the phone is idle, so a tap rarely waits.
 */
(function (G) {
  'use strict';
  const GH = G.GH || (G.GH = {});
  const U = GH.ui = GH.ui || {};
  U.act = U.act || {}; U.on = U.on || {}; U.screens = U.screens || {};
  if (!GH.lazy) return;

  // A part, loaded once (GH.lazy). One that can't load says so, as a failed action does.
  const part = (name) => GH.lazy(name).catch((e) => { if (U.toast) U.toast('Something went wrong', 'critical'); throw e; });
  // map[name] until `chunk` replaces it: it loads the part, then calls what the part put there (an
  // error in it says so as a failed action does, src/ui/core.js dispatch).
  function stand(map, name, chunk) {
    const self = map[name] = function (...args) {
      return part(chunk).then(() => {
        const f = map[name];
        if (!f || f === self) return undefined;
        try { return f.apply(this, args); } catch (e) { if (G.console) G.console.error(e); if (U.toast) U.toast('Something went wrong', 'critical'); return undefined; }
      }, () => undefined);
    };
  }
  // U.screens[name] until `chunk` is in: the page's bar and large title (Back on a page opened on
  // top), then the page as it would have been drawn at once: its focus and shown hooks run then.
  function screen(name, chunk, title) {
    const self = U.screens[name] = {
      render() {
        part(chunk).then(() => {
          const now = U.screens[name], r = U.route;
          if (now === self || (r.view || r.tab) !== name) return;
          U.render();
          const el = U.els().screen;
          if (r.arg && now.focus) now.focus(el, r.arg);
          if (now.shown) now.shown(U.S, U.today(), r.arg);
        }, () => {});
        return `${U.navbar(title, '', U.route.view ? U.glassBtn('chevron-left', 'Back', 'back') : '')}<h1 class="rf-large-title">${U.esc(title)}</h1>`;
      },
    };
  }

  /* ---------------------------------------------------------------- Claude's page (src/ui/claudeset.js) */
  // Only for someone with an API key: the model and thinking sheet, a limit's sheet, the page, and
  // the sheet right after a key is added.
  stand(U.act, 'claudeModel', 'claudeUi');
  stand(U.act, 'claudeBudget', 'claudeUi');
  stand(U.act, 'claudeConsole', 'claudeUi');
  stand(U, 'claudeSetup', 'claudeUi');
  screen('claude', 'claudeUi', 'Claude');

  /* ---------------------------------------------------------------- the built-in coach and Tailor (src/coachask.js, src/ui/tailor.js) */
  stand(U.act, 'tailorPlan', 'coachQa');

  /* ---------------------------------------------------------------- set-up (src/ui/onboarding.js) */
  // Someone who isn't set up yet gets it at launch (core's boot asks for it); everyone else only
  // when they edit their answers, or look at what their plan works around.
  stand(U, 'showOnboarding', 'setup');
  stand(U, 'editAnswers', 'setup');
  stand(U.act, 'planAround', 'setup');

  /* ---------------------------------------------------------------- the plan review (src/planreview.js, src/ui/review.js) */
  // Whether a coach can check the plan, and which one, are asked as screens draw (Plan, You,
  // set-up's plan), so they answer here at once: the same answers as src/planreview.js's own engine
  // and available, which replace these with the rest of GH.planReview when it loads.
  function deviceReady(S) {
    const d = U.deviceState ? U.deviceState() : null;
    if (d && d.checked) return !!(d.available && d.available.ok && d.installed && d.installed.length);
    return !!(S && S.ai && S.ai.deviceModel);
  }
  const claudeReady = (S) => !!(S && S.ai && S.ai.consentAt && GH.ai && GH.ai.hasKey && GH.ai.hasKey());
  function engine(S) {
    const c = claudeReady(S), d = deviceReady(S);
    if (S && S.ai && S.ai.mode === 'api' && c) return 'claude';
    return d ? 'device' : c ? 'claude' : null;
  }
  GH.planReview = { engine, available: (S) => !!engine(S) };
  stand(GH.planReview, 'open', 'review');
  stand(U, 'openReview', 'review');
  stand(U.act, 'reviewPlan', 'review');
  stand(U.act, 'whyPlan', 'review');
  stand(U.act, 'reviewPlanIdeas', 'review');
  // The weekly report's plan ideas (Health's report sheet): drawn once the review is in.
  U.planIdeas = (S, day, rep) => {
    const plan = rep && rep.plan;
    if (plan && Array.isArray(plan.items) && plan.items.length) part('review').then(() => { if (U.refreshReport) U.refreshReport(); }, () => {});
    return '';
  };

  /* ---------------------------------------------------------------- How it works (src/data/science.js, src/ui/science.js) */
  screen('science', 'science', 'How it works');
  stand(U, 'openRule', 'science');
  // The evidence key's sheet: its button is on the page itself, but a link or a test can ask first.
  stand(U.act, 'sciKey', 'science');
  // "Why?" links around the app open How it works at their rule (U.act.openScience, src/ui/profile.js).
  // The chip form is for lists where a link under every row would repeat (the Coach page).
  U.whyLink = (ruleId, label) => `<button type="button" class="rf-btn why-link" data-variant="plain" data-size="sm" data-act="openScience" data-arg="${U.esc(ruleId)}">${U.esc(label || 'Why?')}</button>`;
  U.whyChip = (ruleId) => `<button type="button" class="why-chip" data-act="openScience" data-arg="${U.esc(ruleId)}" aria-label="Why: the research behind this">${U.icon('info', 'sm')}Why</button>`;

  /* ---------------------------------------------------------------- while you train (src/live.js, src/ui/live.js) */
  // The voice coach and the lock-screen controls: their rows in the workout player's menu, each
  // saying what a tap does (the lock-screen one only in the Android app). The tap loads the part.
  stand(U.act, 'liveToggle', 'live');
  U.liveMenu = () => {
    const p = (U.S && U.S.profile.prefs.live) || {}, b = G.AndroidBridge;
    const row = (arg, icon, name, on) => ({ act: 'liveToggle', arg, icon, label: `Turn ${name} ${on === true ? 'off' : 'on'}` });
    return [row('voice', 'volume', 'voice coach', p.voice)].concat(b && b.liveCard ? row('lock', 'lock', 'lock-screen controls', p.lock) : []);
  };
  // (In the workout player's menu, as rows other parts add: U.playerMenu.)
  (U.playerMenu = U.playerMenu || []).push(() => U.liveMenu());
  // Offered once, in a quiet card after the first workout finished since they came: seen.liveAsk is that
  // workout's start, so it's never there again, whatever the answer (Settings' While you train has
  // both). Not to someone who has turned either one on or off before.
  stand(U.on, 'liveSet', 'live');
  (U.finishParts = U.finishParts || []).push((res, S) => {
    const p = S.profile.prefs.live || {}, b = G.AndroidBridge, e = res.entry, seen = S.seen && S.seen.liveAsk;
    const voice = (b && b.liveSay) || (G.speechSynthesis && G.SpeechSynthesisUtterance), lock = b && b.liveCard;
    if (!e || !res.done || !(voice || lock) || (seen ? seen !== e.startedAt : p.voice != null || p.lock != null)) return '';
    U.markSeen('liveAsk', e.startedAt);
    return `<div class="live-ask pl-part" data-key="live-ask"><h2 class="t-headline">Hands-free next time?</h2><ul class="rf-list">${voice ? U.sw('Voice coach', p.voice === true, 'data-on="liveSet" data-k="voice"', 'Counts your reps and rests out loud') : ''}${lock ? U.sw('Lock-screen controls', p.lock === true, 'data-on="liveSet" data-k="lock"', 'The timer, Done and Pause with your phone locked') : ''}</ul><p class="t-footnote rf-muted">You can change these in Settings, While you train.</p></div>`;
  });

  /* ---------------------------------------------------------------- live heart rate (src/hr.js, src/ui/hr.js) */
  // Loaded as a workout or an activity opens (hrWake) or is saved (hrAct) with a watch or strap
  // connected before, and where a workout has a heart rate to show (hrLog, its day on Plan) or may get
  // one from Health Connect (hrFill).
  const hrPaired = () => { try { return !!G.AndroidBridge.hrPaired(); } catch (e) { return false; } };
  stand(U, 'hrStart', 'hr');
  stand(U, 'hrDone', 'hr');
  stand(U, 'hrFill', 'hr');
  U.hrWake = () => { if (hrPaired()) U.hrStart(); };
  U.hrAct = (a, live) => { if (hrPaired()) U.hrDone(a, live); };
  const hrMissing = (l) => l && l.type === 'workout' && l.startedAt && !l.hr && Date.now() - l.endedAt < 864e5;
  U.hrRecheck = () => { if (U.S.log.slice(-4).some(hrMissing)) U.hrFill(); };
  U.hrLog = (day) => {
    const l = U.S.log.find((x) => x.type === 'workout' && x.day === day);
    if (l && (l.hr || hrMissing(l))) part('hr').then(() => { if (U.route.tab === 'plan' && !U.route.view) U.render(); }, () => {});
    return '';
  };

  /* ---------------------------------------------------------------- a day from Progress's calendar (src/ui/day.js) */
  stand(U.act, 'dayOpen', 'day');

  /* ---------------------------------------------------------------- a badge's share card (src/ui/sharecard.js) */
  stand(U, 'shareBadge', 'shareCard');

  /* ---------------------------------------------------------------- home-screen widgets (src/widget.js, src/ui/widgets.js) */
  // In the Android app with widgets, what they show is worked out in a part of its own, in from a
  // moment after launch (it follows each saved change from there, and takes a widget's tap).
  // Settings' Widgets page draws its rows once its own part is in.
  if (G.AndroidBridge && G.AndroidBridge.widgetSnapshot) setTimeout(() => GH.lazy('widget').catch(() => {}), 1200);
  U.widgetRows = () => { part('widgetUi').then(() => { if (U.route.view === 'settings') U.render(); }, () => {}); return null; };

  /* ---------------------------------------------------------------- progress photos (src/photos.js, src/ui/photos.js) */
  // Their page, Progress's one row for it, and where a photo reminder's tap lands.
  screen('photos', 'photos', 'Photos');
  U.act.openPhotos = () => U.open('photos');
  U.photosRow = () => `<div class="section" data-key="photos"><ul class="rf-list">${U.row({ icon: 'camera', tone: 'indigo', title: 'Photos', sub: 'Private, kept on this phone', act: 'openPhotos', chevron: true })}</ul></div>`;
  if (GH.platform) GH.platform.on('route', (r) => { if (r === 'photos' && U.S && U.S.profile.onboarded) { if (U.closeSheets) U.closeSheets(); U.open('photos'); } });

  /* ---------------------------------------------------------------- ready-made posts (src/posts.js, src/ui/posts.js) */
  // A picture to share, made on the phone: the composer, and its quiet button on the workout's
  // finish ('workout', for one just saved with sets in it) and in Progress's bar ('progress').
  stand(U, 'postCompose', 'shareCard');
  U.act.postOpen = (el) => U.postCompose({ from: el.dataset.arg });
  U.act.actShare = (el) => U.postCompose({ from: 'activity', act: el.dataset.arg });
  U.postBtn = (from) => {
    if (from !== 'workout') return U.glassBtn('share', 'Share your progress', 'postOpen', `data-arg="${from}"`);
    const l = U.S && U.S.log[U.S.log.length - 1];
    return l && l.type === 'workout' && l.doneSets > 0 && Date.now() - l.endedAt < 3600000 ? `<button type="button" class="rf-btn" data-variant="plain" data-act="postOpen" data-arg="workout">${U.icon('share')}Share</button>` : '';
  };

  /* ---------------------------------------------------------------- warming */
  // A couple of seconds after launch, the parts a tap is likely to want next load one at a time
  // while the phone is idle: the moments' motion first (src/ui/moments.js: small, and what it moves
  // is everywhere), how to do each move (src/ui/howto.js: a new move's walk-through in the workout
  // player), who this is for a model (the coach, the plan features and What gets sent all
  // read it), what's an emergency (src/safety.js: read before any question goes to a model), the built-in coach, the plan
  // review (Plan and You), How it works (the Why links) and the share card (badges). Set-up only loads for someone who needs it.
  const WARM = ['moments', 'howto', 'person', 'safety', 'coachQa', 'review', 'science', 'shareCard'];
  const idle = (fn) => (G.requestIdleCallback ? G.requestIdleCallback(fn, { timeout: 3000 }) : setTimeout(fn, 200));
  function warm(list) {
    const next = list.find((n) => !GH[n]);
    if (!next || G.document.hidden) return;
    GH.lazy(next).then(() => idle(() => warm(list)), () => {});
  }
  const prevBoot = U.afterBoot;
  U.afterBoot = () => {
    if (prevBoot) prevBoot();
    setTimeout(() => idle(() => warm(WARM)), 2000);
  };
})(typeof window !== 'undefined' ? window : globalThis);
