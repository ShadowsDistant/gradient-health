/* Help for the first days: a checklist on Today for the first two weeks (one line until it's opened),
 * Health Connect offered after the first workout, a short tour once that workout's checked in (never
 * before it), one tip per tab on the first visits, and What's new after an update. What someone has
 * already seen lives in S.seen.
 */
(function (G) {
  'use strict';
  const GH = G.GH || (G.GH = {});
  const U = GH.ui = GH.ui || {};
  U.act = U.act || {}; U.on = U.on || {}; U.screens = U.screens || {};
  const B = () => GH.brain;
  const H = () => GH.health;

  const seen = () => (U.S ? (U.S.seen = U.S.seen || {}) : {});
  U.seen = (k) => !!seen()[k];
  U.markSeen = (k, v) => {
    if (!U.S) return false;
    const s = seen();
    const val = v == null ? true : v;
    if (s[k] === val) return false;
    s[k] = val;
    U.save();
    return true;
  };

  /* ---------------------------------------------------------------- collapse (tips, checklist) */
  // The card fades and shrinks, then goes, and the cards under it glide up into its room (transform
  // and opacity only, src/ui/motion.js). The render after it finds it already gone.
  function collapse(el) {
    if (!el) return Promise.resolve();
    return U.motion && U.motion.collapse ? U.motion.collapse(el) : Promise.resolve();
  }

  /* ---------------------------------------------------------------- tips */
  // One per tab (and Plan's Moves), shown until Got it. Today's waits while the Getting started
  // checklist is up (src/ui/today.js), so a new person sees one thing at a time.
  const TIPS = {
    today: ['home', 'accent', 'See the exercises opens today\'s list, and Short on time makes it a quick one. The sparkle at the top left asks the coach.'],
    plan: ['calendar', 'sky', 'Tap a day to see or move it, and swipe for next week. Miss one and the week shifts forward instead of doubling up. Moves, at the top, has every exercise.'],
    moves: ['library', 'violet', 'Every exercise, in ladders from easiest to hardest. You move up once you have 3 or more reps left at the top of the range. Tap one to see how it\'s done.'],
    health: ['heart', 'rose', 'Numbers from Health Connect and your own logs. Tap one for its history, or to add or fix it. Pull down to sync.'],
    progress: ['chart', 'green', 'The body map shows what you\'ve trained and where you\'ve got stronger. Tap a muscle for its story.'],
    you: ['person', 'indigo', 'Your badges and your answers are here. Settings, at the top right, has everything about the app.'],
  };
  // Health's, with calorie tracking on: where the food is.
  const HEALTH_FOOD = 'Your food is at the top: tap it for the day\'s meals, or use + to add food. Below are your numbers from Health Connect and your own logs. Tap one for its history.';
  U.tip = (id) => {
    const t = TIPS[id];
    if (!t || U.seen(`tip_${id}`)) return '';
    const text = id === 'health' && GH.food && U.S && GH.food.full(U.S) ? HEALTH_FOOD : t[2];
    return `<div class="card tip" data-key="tip-${id}"><div class="tip-row"><span class="rf-list-icon" data-tone="${t[1]}">${U.icon(t[0])}</span><p class="t-callout">${U.esc(text)}</p></div><button type="button" class="rf-btn" data-variant="plain" data-size="sm" data-act="tipDone" data-arg="${id}">Got it</button></div>`;
  };
  U.act.tipDone = (el) => {
    const card = el.closest('.tip');
    U.haptic('dismiss');
    collapse(card).then(() => { U.markSeen(`tip_${el.dataset.arg}`); U.render(); });
  };
  // Help, Show the tips again: every tab's tip comes back.
  U.resetTips = () => {
    const s = seen();
    for (const id of Object.keys(TIPS)) delete s[`tip_${id}`];
    U.save();
  };

  /* ---------------------------------------------------------------- first-week checklist */
  // The level check (push-ups, a plank and curls set where each exercise starts) suits a body with
  // nothing to plan around, under 65, that gets down to the floor: what set-up's baseline test asked.
  const levelCheckFits = (p) => !(p.conditions && p.conditions.length) && !(p.age >= 65) && p.floorOk !== false;
  const hcCanAsk = () => { const st = H().status(); return !!(GH.platform && GH.platform.isApp()) && st !== 'unsupported' && st !== 'unavailable'; };
  const doneWorkouts = (S) => (S.log || []).filter((l) => l.type === 'workout' && B().isDone(l)).length;
  function checkItems(S, day) {
    const b = B();
    const items = [];
    const workouts = S.profile.workouts !== false;
    const food = GH.food && GH.food.full(S);
    if (workouts) {
      const doneWorkout = doneWorkouts(S) > 0;
      let sub = 'Tap Start workout when you\'re ready.';
      if (!doneWorkout) {
        const plan = b.todayPlan(S, day);
        if (plan.type !== 'workout' && plan.next) sub = `Your first one is on ${b.fmtDay(plan.next.day)}.`;
      }
      items.push({ id: 'workout', icon: 'play', title: 'Finish your first workout', sub, done: doneWorkout });
      if (levelCheckFits(S.profile) && U.act.baselineSheet) items.push({ id: 'level', icon: 'timer', title: 'Do a level check', sub: 'About 3 minutes of push-ups, a plank and curls sets each move\'s starting level.', done: U.seen('levelCheck'), act: 'ckLevel' });
      items.push({ id: 'howto', icon: 'eye', title: 'See how a move is done', sub: 'Tap any exercise name for an animated demo.', done: U.seen('moveSheet'), act: 'ckHowTo' });
    }
    if (food) items.push({ id: 'food', icon: 'food', title: 'Log your first meal', sub: 'Search, scan or quick-add the calories.', done: Object.keys(GH.food.data(S).days).some((d) => (GH.food.data(S).days[d] || []).length), act: 'foodAdd' });
    items.push({ id: 'feel', icon: 'sparkle', title: 'Do a feel check', sub: workouts ? 'Energy and soreness shape today\'s session.' : 'Two taps: energy and soreness.', done: Object.keys(S.feel || {}).length > 0, act: 'logFeel' });
    if (hcCanAsk()) items.push({ id: 'health', icon: 'heart', title: 'Connect Health Connect', sub: 'Sleep and steps fill in on their own.', done: H().connected(H().status()), act: 'hcConnect' });
    if (!workouts) items.push({ id: 'weight', icon: 'chart', title: 'Log your weight', sub: 'Your trend shows on the Health tab.', done: (S.weights || []).some((w) => w.src !== 'profile'), act: 'logWeight' });
    return items;
  }
  U.checklist = (S, day) => {
    // Today after the first workout's check-in: the tour, once (it waits for anything open on top).
    if (tourDue(S)) tourSoon();
    if (U.seen('checklistHidden') || day - (S.profile.startDay || day) > 14) return '';
    const items = checkItems(S, day);
    const n = items.filter((x) => x.done).length;
    if (n === items.length) return '';
    // One line and its bar until it's opened (a dropdown): the workout's card says what's first.
    return `<details class="card checklist gh-drop" data-key="checklist">
      <summary><span class="row-between"><span class="t-headline">Getting started</span><span class="t-footnote rf-muted ck-count"><span class="rf-num">${n}</span> of ${items.length}${U.icon('chevron-down', 'sm')}</span></span>${U.progress(n / items.length, 'Getting started', 'positive')}</summary>
      <ul class="check-items">${items.map((x) => `<li data-key="ck-${x.id}"><${x.act && !x.done ? `button type="button" data-act="${x.act}"` : 'div'} class="ck${x.done ? ' is-done' : ''}">
        <span class="ck-mark" aria-hidden="true">${x.done ? U.icon('check') : U.icon(x.icon)}</span>
        <span class="ck-text"><span class="t-subhead">${U.esc(x.title)}</span>${x.done ? '' : `<span class="t-footnote rf-muted">${U.esc(x.sub)}</span>`}</span>
        ${x.act && !x.done ? U.icon('chevron-right', null, 'ck-go') : ''}</${x.act && !x.done ? 'button' : 'div'}></li>`).join('')}</ul>
      <button type="button" class="rf-btn ck-hide" data-variant="plain" data-size="sm" data-act="ckHide">Hide this</button>
    </details>`;
  };
  U.act.ckHide = (el) => { U.haptic('dismiss'); collapse(el.closest('.checklist')).then(() => { U.markSeen('checklistHidden'); U.render(); }); };
  // The level check is Settings' sheet; saving it ticks the item off.
  U.act.ckLevel = () => {
    if (!U.act.baselineSheet) return;
    U.act.baselineSheet();
    const ctl = U.topSheet && U.topSheet();
    if (!ctl || !ctl.el) return;
    ctl.el.addEventListener('close', () => {
      if (ctl.el.returnValue !== 'ok' || !U.S) return;
      U.markSeen('levelCheck');
      U.render();
      U.checklistCheck();
    }, { once: true });
  };
  U.act.ckHowTo = () => {
    const S = U.S, day = U.today();
    let id = 'push_std';
    try {
      const plan = B().todayPlan(S, day);
      if (plan.type === 'workout') { const s = B().buildSession(S, day, plan.tpl, {}); if (s.items[0]) id = s.items[0].moveId; }
    } catch (e) { /* default move */ }
    U.moveSheet(id);
  };
  // The checklist finishes with a small moment, once.
  U.checklistCheck = () => {
    const S = U.S;
    if (!S || U.seen('checklistDone') || U.seen('checklistHidden')) return;
    const day = U.today();
    if (day - (S.profile.startDay || day) > 14) return;
    const items = checkItems(S, day);
    if (items.every((x) => x.done)) { U.markSeen('checklistDone'); U.toast('You\'re all set', 'positive', 'That\'s everything to get started.'); U.haptic('celebrate'); }
  };

  /* ---------------------------------------------------------------- Health Connect, after the first workout */
  // The first workout's Next screen offers Health Connect (src/ui/player.js), once: never during
  // set-up, before the person has seen what the app does. Then it's on the checklist and Health.
  U.hcInvite = (S) => {
    if (!S || U.seen('hcInvite') || !hcCanAsk() || H().connected(H().status()) || doneWorkouts(S) !== 1) return '';
    return `<div class="card hc-invite" data-key="hcinvite">
      <div class="hc-invite-row"><span class="rf-list-icon" data-tone="rose">${U.icon('heart')}</span>
        <span class="hc-invite-text"><span class="t-headline">Let sleep and steps shape your workouts</span><span class="t-footnote rf-muted">With Health Connect, each day fits how you slept and moved. It stays on this phone.</span></span></div>
      <div class="hc-invite-btns"><button type="button" class="rf-btn" data-variant="filled" data-act="hcInviteGo">Connect</button><button type="button" class="rf-btn" data-variant="plain" data-act="hcInviteLater">Not now</button></div>
    </div>`;
  };
  U.act.hcInviteGo = async (el) => {
    U.markSeen('hcInvite');
    const card = el.closest('.hc-invite');
    if (U.act.hcConnect) await U.act.hcConnect();
    if (!H().connected(H().status())) return;
    // The workout just finished goes to Health Connect too, as it would have with it connected.
    const S = U.S;
    if (S && S.health.write !== false && H().canWrite && H().canWrite() && H().writeRecent) H().writeRecent(S, 1);
    if (card && card.isConnected) card.innerHTML = `<div class="hc-invite-row"><span class="rf-list-icon" data-tone="green">${U.icon('check')}</span><span class="hc-invite-text"><span class="t-headline">Connected</span><span class="t-footnote rf-muted">Your next workouts fit how you slept and moved.</span></span></div>`;
  };
  U.act.hcInviteLater = (el) => { const card = el.closest('.hc-invite'); U.markSeen('hcInvite'); U.haptic('dismiss'); collapse(card).then(() => { if (card) card.remove(); }); };

  /* ---------------------------------------------------------------- the tour */
  // Three short cards, once the first workout is checked in: Today, the tab for the plan, and the
  // rest. They're built from the tabs there are, so they only describe what's on screen, and each
  // shows the real tab bar with its tab lit.
  const TAB_WORDS = {
    health: 'Health has your sleep, steps and heart rate.',
    progress: 'Progress shows your levels, streaks and records.',
    you: 'You has your badges, your answers and Settings.',
  };
  function tourPages() {
    const tabs = U.tabList().map((t) => t[0]);
    const words = Object.assign({}, TAB_WORDS, GH.food && U.S && GH.food.full(U.S) ? { health: 'Health has your food, sleep, steps and heart rate.' } : {});
    const pages = [{ tab: 'today', icon: 'home', title: 'Today is home base', text: tabs.includes('plan') ? 'Each day starts here: your workout, sized to your time, and a quick feel check that shapes it.' : 'Each day starts here: what\'s left to eat, how you slept and how you feel.' }];
    if (tabs.includes('plan')) pages.push({ tab: 'plan', icon: 'calendar', title: 'Your week', text: 'Plan shows every day ahead. Tap a day to see it or move it, and Moves has every exercise, easiest to hardest.' });
    const rest = tabs.filter((t) => t !== 'today' && !pages.some((p) => p.tab === t));
    pages.push({ tab: rest.includes('you') ? 'you' : rest[rest.length - 1], lit: rest, icon: 'compass', title: 'Everything else', text: rest.map((t) => words[t]).filter(Boolean).join(' ') });
    return pages;
  }
  // A small copy of the real tab bar (same capsule, pill and tabs), with this card's tab lit.
  const tourTabs = (p) => `<div class="tour-tabs" aria-hidden="true">${U.tabList().map(([id, ic, l]) => `<span class="tour-tab${id === p.tab ? ' is-on' : (p.lit || []).includes(id) ? ' is-lit' : ''}">${U.icon(ic)}<span class="tour-tab-label">${U.esc(l)}</span></span>`).join('')}</div>`;
  // Due once the first workout is done (and was checked in), in the first two weeks, for someone who
  // hasn't had it (someone who's used the app for longer knows their way around).
  const tourDue = (S) => !!S && !U.seen('tour') && S.profile.workouts !== false && U.today() - (S.profile.startDay != null ? S.profile.startDay : U.today()) <= 14 && doneWorkouts(S) > 0;
  let tourWait = 0;
  function tourSoon(tries) {
    if (tourWait && !tries) return;
    tourWait = setTimeout(() => {
      tourWait = 0;
      const S = U.S;
      if (!tourDue(S)) return;
      const els = U.els ? U.els() : {};
      // Not over the player, set-up or a sheet, and not over a toast either (a new badge's "See it"
      // would be hidden behind it).
      const toast = G.document && G.document.querySelector('.rf-toaster .rf-toast:not([data-leaving])');
      const busy = (els.playerEl && !els.playerEl.hidden) || (els.onboardEl && !els.onboardEl.hidden) || (U.topSheet && U.topSheet()) || (S && S.active) || toast;
      if (busy) { if ((tries || 0) < 40) tourSoon((tries || 0) + 1); return; }
      U.showTour();
    }, tries ? 1500 : 900);
  }
  U.showTour = () => {
    let i = 0;
    const pages = tourPages();
    const last = pages.length - 1;
    const body = () => {
      const p = pages[i];
      return `<div class="tour" data-page="${i}">
        <div class="tour-art" data-key="art-${i}"><div class="tour-icon" data-tab="${p.tab}">${U.icon(p.icon)}</div>${tourTabs(p)}</div>
        <div class="tour-copy" data-key="copy-${i}"><h3 class="t-title-2">${U.esc(p.title)}</h3><p class="t-body rf-muted">${U.esc(p.text)}</p></div>
        <div class="rf-pagedots tour-dots" role="group" aria-label="Pages">${pages.map((x, k) => `<button type="button" class="rf-dot" aria-label="${U.esc(`${k + 1} of ${pages.length}: ${x.title}`)}"${k === i ? ' aria-current="true"' : ''}></button>`).join('')}</div>
        <div class="tour-btns">
          ${i < last ? '<button type="button" class="rf-btn" data-variant="plain" data-act="tourSkip">Skip</button>' : '<span></span>'}
          <button type="button" class="rf-btn rf-glass" data-variant="tinted" data-size="lg" data-lens data-act="tourNext">${i < last ? 'Next' : 'Let\'s go'}</button>
        </div>
      </div>`;
    };
    const show = (ctl, dir) => {
      ctl.update(body());
      if (!U.reduced()) for (const el of ctl.el.querySelectorAll('.tour-art, .tour-copy')) el.animate([{ opacity: 0, transform: `translateX(${dir * 40}px)` }, { opacity: 1, transform: 'none' }], { duration: 300, easing: 'cubic-bezier(0.05, 0.7, 0.1, 1)' });
      U.haptic('select');
    };
    U.markSeen('tour');
    const ctl = U.sheet({
      title: 'Find your way around', size: 'fit', cls: 'tour-sheet', body: body(),
      onClose: () => U.markSeen('tour'),
    });
    U.act.tourNext = () => { if (i >= last) { U.haptic('dismiss'); ctl.close('ok'); return; } i++; show(ctl, 1); };
    U.act.tourSkip = () => { U.haptic('skip'); ctl.close('skip'); };
    // The dots are Refract's page dots: a dot tapped, scrubbed to or reached with the arrow keys goes
    // to its page, and its ink worm follows the page shown.
    ctl.body.addEventListener('rf-select', (e) => {
      const k = e.detail && e.detail.index;
      if (k == null || !e.target.closest || !e.target.closest('.tour-dots') || k === i) return;
      const dir = k > i ? 1 : -1;
      i = Math.max(0, Math.min(last, k));
      show(ctl, dir);
    });
    // Swipe between pages.
    let x0 = null;
    ctl.body.addEventListener('touchstart', (e) => { x0 = e.touches.length === 1 && !(e.target.closest && e.target.closest('.tour-dots')) ? e.touches[0].clientX : null; }, { passive: true });
    ctl.body.addEventListener('touchend', (e) => {
      if (x0 == null) return;
      const dx = e.changedTouches[0].clientX - x0;
      x0 = null;
      if (dx < -50 && i < last) { i++; show(ctl, 1); } else if (dx > 50 && i > 0) { i--; show(ctl, -1); }
    }, { passive: true });
    return ctl;
  };
  U.act.showTour = () => U.showTour();

  /* ---------------------------------------------------------------- What's new */
  function cmpVersion(a, b) {
    const pa = String(a || '0').split('.').map(Number), pb = String(b || '0').split('.').map(Number);
    for (let k = 0; k < 3; k++) { const d = (pa[k] || 0) - (pb[k] || 0); if (d) return d; }
    return 0;
  }
  U.cmpVersion = cmpVersion;
  // (A hyphenated word stays whole: "pop-ups", not "pop-" at the end of one line and "ups" on the next.)
  U.changesHtml = (entry) => `<ul class="rf-list news-list">${entry.items.map(([ic, text]) => `<li><div class="rf-list-row"><span class="rf-list-icon" data-tone="sky">${U.icon(ic)}</span><span class="rf-list-text"><span class="t-callout">${U.esc(text).replace(/[A-Za-z]+(?:-[A-Za-z]+)+/g, '<span class="gh-nw">$&</span>')}</span></span></div></li>`).join('')}</ul>`;
  U.showWhatsNew = () => {
    const entry = (GH.CHANGELOG || [])[0];
    if (!entry) return null;
    return U.sheet({
      title: `What's new in ${entry.version}`, size: 'auto',
      body: `<div class="sheet-pad"><p class="t-title-3">${U.esc(entry.title)}</p></div>${U.changesHtml(entry)}`,
    });
  };

  // After the app opens: What's new once per update, for people who used an earlier version. (Badges
  // already earned are marked seen by their own migration, src/achievements.js.) What an earlier
  // script hung on the same hook (lazy.js's warm-up) runs first.
  const prevBoot = U.afterBoot;
  U.afterBoot = () => {
    if (prevBoot) prevBoot();
    const S = U.S;
    if (!S || !GH.VERSION) return;
    const last = U.seen('lastVersion') ? seen().lastVersion : '1.0.0';
    if (cmpVersion(GH.VERSION, last) > 0 && !S.active) setTimeout(() => U.showWhatsNew(), 700);
    U.markSeen('lastVersion', GH.VERSION);
  };
  // After set-up: nothing is "new" yet, and no tour either: the first workout comes first, and the
  // tour follows its check-in (U.checklist above).
  U.afterOnboarding = () => {
    U.markSeen('lastVersion', GH.VERSION || '1.0.0');
  };
})(typeof window !== 'undefined' ? window : globalThis);
