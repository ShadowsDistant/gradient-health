/* The You tab: who you are and what you've done. Your card, your badges, then two rows: Your answers
 * (what you told the app, each one a tap away in its sheet) and Help. Settings is the labelled button
 * at the top right, and everything about the app is there (What's new and Privacy too). What changes
 * the plan is on Plan, under Make it yours.
 */
(function (G) {
  'use strict';
  const GH = G.GH || (G.GH = {});
  const U = GH.ui = GH.ui || {};
  U.act = U.act || {}; U.on = U.on || {}; U.screens = U.screens || {};
  const B = () => GH.brain;
  const H = () => GH.health;

  // Earned badges: the badges' own record when it's there (they're kept for good), else the count.
  function badgeCount(S, day) {
    const e = S.achievements && S.achievements.earned;
    if (e && typeof e === 'object') return Object.keys(e).length;
    return U.achievements(S, day).filter((a) => a && a.earned).length;
  }

  /* ---------------------------------------------------------------- your card */
  function youCard(S, day) {
    const p = S.profile;
    const name = (p.name || '').trim();
    const initials = name ? name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase() : '';
    const since = B().fmtDay(p.startDay, false);
    const workouts = p.workouts !== false;
    let line, stats;
    if (workouts) {
      const x = U.profileStats(S, day);
      const week = x.cal.weeks[B().weekStart(day)];
      line = `Training since ${since}${week ? ` · week ${week.trainingWeek}` : ''}`;
      stats = [[x.workouts, x.workouts === 1 ? 'Workout' : 'Workouts'], [x.current, 'Day streak']];
    } else {
      // Without workouts: what's been tracked since then (the last year of it at most).
      const F = GH.food;
      const from = Math.max(p.startDay != null ? p.startDay : day, day - 365);
      const weighIns = (S.weights || []).filter((w) => w.src !== 'profile').length;
      line = `Using Gradient Health since ${since}`;
      if (F && F.mode(S) === 'full') {
        let foodDays = 0;
        for (let d = from; d <= day; d++) if (F.totals(S, d).n) foodDays++;
        stats = [[foodDays, foodDays === 1 ? 'Day of food' : 'Days of food'], [weighIns, weighIns === 1 ? 'Weigh-in' : 'Weigh-ins']];
      } else {
        const nights = H().stats(S, 'sleepMin', from, day).n;
        stats = [[weighIns, weighIns === 1 ? 'Weigh-in' : 'Weigh-ins'], [nights, nights === 1 ? 'Night of sleep' : 'Nights of sleep']];
      }
    }
    const n = badgeCount(S, day);
    stats.push([n, n === 1 ? 'Badge' : 'Badges']);
    return `<div class="card you-card" data-key="me">
      <button type="button" class="you-me" data-act="editName" aria-label="${U.esc(name ? `${name}. ${line}. Change your name` : `Add your name. ${line}`)}">
        <span class="you-avatar" aria-hidden="true">${initials ? `<span>${U.esc(initials)}</span>` : U.icon('person')}</span>
        <span class="you-who"><span class="you-name">${U.esc(name || 'Add your name')}</span><span class="t-footnote you-since">${U.esc(line)}</span></span>
        ${U.icon('pencil', 'sm', 'you-edit')}
      </button>
      <div class="you-stats">${stats.map(([v, l]) => `<div class="you-stat"><span class="you-n">${U.roll(U.num(v))}</span><span class="you-l">${U.esc(l)}</span></div>`).join('')}</div>
    </div>`;
  }

  // Progress, from Today's streak chip: its tab (with workouts on, it always is one).
  // Like a tap on the tab bar: answered in the next frame, the page drawn after it (go() in core.js).
  U.act.openProgress = () => U.go('progress', false, true);

  /* ---------------------------------------------------------------- the screen */
  U.screens.you = {
    render(S, day) {
      const workouts = S.profile.workouts !== false;
      const ver = (GH.platform && GH.platform.appVersion()) || GH.VERSION || '';
      const settings = `<button type="button" class="rf-btn rf-glass bar-pill" data-lens data-act="openSettings" aria-label="Settings">${U.icon('settings')}<span>Settings</span></button>`;
      return `${U.navbar('You', settings)}
        <h1 class="rf-large-title">You</h1>
        <div class="section">
          ${U.tip ? U.tip('you') : ''}
          ${youCard(S, day)}
        </div>
        <h2 class="sec-title t-title-3">Badges</h2>
        <div class="section you-badges">${U.badgeStrip(S, day)}</div>
        <div class="section you-app">
          <ul class="rf-list" data-key="app">
            ${U.row({ key: 'answers', icon: 'pencil', tone: 'indigo', title: 'Your answers', sub: workouts ? 'Goals, experience, equipment, joints and more' : 'Age, weight, height and more', act: 'editAnswers', chevron: true })}
            ${U.row({ key: 'help', icon: 'compass', tone: 'teal', title: 'Help and tour', sub: 'The tour and each tab\'s tips', act: 'openHelp', chevron: true })}
          </ul>
          <p class="rf-list-footer">Gradient Health ${U.esc(ver || 'web')}. Not medical advice. Check with a doctor first if you have a condition or injury.</p>
        </div>`;
    },
    shown(S, day) {
      const fresh = U.newAchievements ? U.newAchievements(S, day) : [];
      if (fresh && fresh.length && U.celebrateAchievements) setTimeout(() => U.celebrateAchievements(fresh), 400);
    },
  };

  /* ---------------------------------------------------------------- help */
  U.act.openHelp = () => U.sheet({
    title: 'Help', size: 'fit',
    body: `<ul class="rf-list you-help">
      ${U.row({ icon: 'compass', tone: 'teal', title: 'Take the tour', sub: 'Where everything is, in a few pages', act: 'helpTour', chevron: true })}
      ${U.row({ icon: 'info', tone: 'sky', title: 'Show the tips again', sub: 'Each tab\'s tip shows again next time', act: 'helpTips' })}
      ${U.act.askCoach ? U.row({ icon: 'sparkle', tone: 'violet', title: 'Ask the coach', sub: 'Your plan, sleep or food. It\'s the sparkle at the top left of every tab.', act: 'helpCoach', chevron: true }) : ''}
    </ul>`,
  });
  U.act.helpTour = () => { U.closeSheets(); if (U.showTour) setTimeout(() => U.showTour(), 320); };
  U.act.helpCoach = () => { U.closeSheets(); setTimeout(() => U.act.askCoach(), 320); };
  U.act.helpTips = () => {
    U.closeSheets();
    if (U.resetTips) U.resetTips();
    U.render();
    U.toast('Tips are back', 'positive', 'Each tab shows its tip until you tap Got it.');
  };
})(typeof window !== 'undefined' ? window : globalThis);
