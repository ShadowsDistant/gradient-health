/* Health: this week at a glance (the coach's report, in full in a sheet), food (U.healthFood in
 * food.js: today's calories and meals, or an invite to start), today's numbers, insights, trends,
 * recent activity and where the data comes from. Every number opens its metric sheet (metric.js)
 * with its history and a way to add or change it; the + button in the top bar adds food or logs
 * weight, sleep, a feel check, an activity or measurements.
 */
(function (G) {
  'use strict';
  const GH = G.GH || (G.GH = {});
  const U = GH.ui = GH.ui || {};
  U.act = U.act || {}; U.on = U.on || {}; U.screens = U.screens || {};
  const B = () => GH.brain;
  const H = () => GH.health;
  const AI = () => GH.ai;
  const M = (key) => H().METRICS[key];

  const ai = { busy: false, error: null, tried: null };
  const TONE_HUE = { good: 'green', watch: 'amber', info: 'sky', alert: 'rose' };
  const canHandOff = () => !!(U.canHandOff && U.canHandOff());

  /* ---------------------------------------------------------------- this week */
  const claudeMode = (S) => S.ai.mode === 'api';
  const hasWeek = (S) => S.log.some((l) => l.type === 'workout') || Object.keys(S.health.days || {}).length >= 3;
  // Claude's glance items name their metric in words; the pills open that metric's sheet.
  const METRIC_WORDS = [[/^sleep/i, 'sleepMin'], [/^steps?/i, 'steps'], [/^resting/i, 'rhr'], [/^hrv|variability/i, 'hrv'], [/^weight/i, 'weightKg'], [/^active cal|^calories burn/i, 'activeKcal'], [/^active|^activity|^exercise/i, 'activeMin'], [/^distance/i, 'distanceM'], [/^protein/i, 'protein'], [/^calories|^eaten|^food/i, 'kcalIn']];
  const keyOf = (label) => { const hit = METRIC_WORDS.find(([re]) => re.test(String(label || '').trim())); return hit ? hit[1] : null; };
  // The first sentence of a focus item, for a report written before focus_one existed.
  function firstPart(text) {
    const s = String(text || '').split(/(?<=[.:])\s/)[0].replace(/[.:]$/, '').trim();
    return s && s.length <= 60 ? s : '';
  }
  // The report the card shows: Claude's when it's set up and written (and not reported), otherwise
  // the built-in one. Older saved reports get glance and focus_one from the phone's own numbers.
  function weekReport(S, day) {
    const api = claudeMode(S) && AI() && AI().hasKey();
    const rep0 = api ? AI().reportFor(S, day) : null;
    const rep = rep0 && !rep0.flagged ? rep0 : null;
    const own = GH.coach.report(S, day);
    const d = rep ? Object.assign({}, rep.data) : own;
    d.glance = d.glance && d.glance.length >= 2 ? d.glance.map((g) => (g.key ? g : Object.assign({ key: keyOf(g.metric) }, g))) : own.glance;
    if (!d.focus_one) d.focus_one = firstPart((d.focus || [])[0]) || own.focus_one;
    return { api, rep, data: d };
  }
  const winText = (t) => String(t || '').trim().replace(/\.$/, '');
  function weekCard(S, day) {
    if (!hasWeek(S)) return '';
    const w = weekReport(S, day);
    const d = w.data;
    const busy = w.api && ai.busy === 'report';
    const src = busy ? '<span class="hl-week-src is-busy"><span class="rf-spinner" data-size="sm"><i></i></span>Writing</span>'
      : `<span class="hl-week-src">${w.rep ? 'By Claude' : 'From your numbers'}</span>`;
    const wins = (d.wins || []).slice(0, 2);
    // A spending limit that stopped the report says so, with the way to the limits.
    const err = ai.error && w.api ? `<div class="notice" data-tone="${ai.budget ? 'caution' : 'critical'}">${U.icon('alert')}<span>${U.esc(ai.error)}${ai.budget ? ' <button type="button" class="rf-btn" data-variant="plain" data-size="sm" data-act="claudePage">Limits</button>' : ''}</span></div>` : '';
    const waiting = w.api && !S.ai.consentAt ? `<div class="notice" data-tone="info">${U.icon('info')}<span>Claude needs your OK before it gets your data. <button type="button" class="rf-btn" data-variant="plain" data-size="sm" data-act="claudeReview">Review</button></span></div>` : '';
    return `<div class="card hl-week" data-key="week">
      <button type="button" class="hl-week-main" data-act="healthReport">
        <span class="hl-week-head"><span class="hl-week-eyebrow">${U.icon('sparkle', 'sm')}This week</span>${src}<span class="hl-week-go">${U.icon('chevron-right', 'sm')}</span></span>
        <span class="hl-week-title">${U.esc(d.headline)}</span>
        ${wins.length ? `<span class="hl-wins">${wins.map((x) => `<span class="hl-win">${U.icon('star', 'sm')}<span>${U.esc(winText(x))}</span></span>`).join('')}</span>` : ''}
        ${d.focus_one ? `<span class="hl-focus"><span class="hl-focus-ico">${U.icon('flag', 'sm')}</span><span class="hl-focus-text"><span class="hl-focus-k">Focus next</span><span>${U.esc(winText(d.focus_one))}</span></span></span>` : ''}
      </button>
      ${err}${waiting}
      ${d.ask_me && d.ask_me.length ? `<div class="hl-asks" data-hscroll role="group" aria-label="Ask the coach">${d.ask_me.slice(0, 3).map((q) => `<button type="button" class="rf-chip" data-act="askPreset" data-arg="${U.esc(q)}">${U.esc(q)}</button>`).join('')}</div>` : ''}
    </div>`;
  }

  // The whole report, in a sheet from the card.
  function reportBody(S, day) {
    const w = weekReport(S, day);
    const d = w.data;
    const busy = w.api && ai.busy === 'report';
    const list = (title, arr, icon, state) => (arr && arr.length ? `<section class="rs-sec" data-state="${state}"><h3 class="rs-h">${U.icon(icon, 'sm')}<span>${title}</span></h3><ul class="rs-list">${arr.map((x) => `<li>${U.esc(x)}</li>`).join('')}</ul></section>` : '');
    const meta = w.rep ? `Written ${U.esc(U.fmtDay(w.rep.day))}${w.rep.model ? ` by ${U.esc(w.rep.model)}` : ''}. Not medical advice.`
      : w.api ? 'Claude hasn\'t written this week\'s yet, so this one is from this phone. Not medical advice.' : 'From your numbers, on this phone. Not medical advice.';
    const glance = (d.glance || []).length >= 2 ? d.glance.slice(0, 4) : [];
    return `<div class="rs">
      <div class="rs-top">${busy ? `<span class="rf-spinner" data-size="sm"><i></i></span><span class="t-footnote rf-muted">Claude is writing…</span>` : w.rep ? U.badge('Claude', 'accent') : U.badge('From your numbers', 'neutral')}</div>
      <h3 class="rs-title">${U.esc(d.headline)}</h3>
      ${glance.length ? `<div class="hl-glance rs-glance" data-n="${glance.length}">${glance.map((g) => U.metricPill(g, 'metricOpen')).join('')}</div>` : ''}
      ${list('Wins', (d.wins || []).map(winText), 'star', 'good')}
      ${list('Keep an eye on', d.watch, 'alert', 'watch')}
      ${list('Focus next', d.focus, 'flag', 'focus')}
      ${U.planIdeas && w.rep ? U.planIdeas(S, day, w.rep) : ''}
      ${d.ask_me && d.ask_me.length ? `<div class="hl-asks rs-asks" data-hscroll role="group" aria-label="Ask the coach">${d.ask_me.map((q) => `<button type="button" class="rf-chip" data-act="askPreset" data-arg="${U.esc(q)}">${U.esc(q)}</button>`).join('')}</div>` : ''}
      <p class="t-footnote rf-muted rs-meta">${meta}</p>
      <div class="btn-row rs-btns">
        ${w.api && S.ai.consentAt ? `<button type="button" class="rf-btn" data-variant="soft" data-size="sm" data-act="aiReport"${ai.busy ? ' aria-disabled="true"' : ''}>${U.icon('refresh', 'sm')}${w.rep ? 'Write it again' : 'Write it with Claude'}</button>` : ''}
        ${w.rep && !busy ? `<button type="button" class="rf-btn" data-variant="plain" data-size="sm" data-act="reportFlag">${U.icon('flag', 'sm')}Report</button>` : ''}
        ${canHandOff() ? `<button type="button" class="rf-btn" data-variant="plain" data-size="sm" data-act="askClaudeApp">${U.icon('share', 'sm')}Ask in the Claude app</button>` : ''}
      </div>
    </div>`;
  }
  let reportCtl = null;
  const refreshReport = () => { if (reportCtl && !reportCtl.closed) reportCtl.update(reportBody(U.S, U.today())); };
  // (Also once the plan review loads, for the report's plan ideas: src/ui/lazy.js.)
  U.refreshReport = refreshReport;
  // It opens at full height: it's there to be read.
  U.act.healthReport = () => {
    const ctl = U.sheet({ title: 'This week', size: 'auto', detent: 'large', cls: 'rs-sheet', body: reportBody(U.S, U.today()), onClose: () => { if (reportCtl === ctl) reportCtl = null; } });
    reportCtl = ctl;
  };
  U.act.reportFlag = () => { if (reportCtl) reportCtl.close('ok'); if (U.act.flagReport) U.act.flagReport(); };
  async function writeReport(auto) {
    const S = U.S, day = U.today();
    if (ai.busy || !AI() || !AI().hasKey() || !claudeMode(S)) return;
    // The automatic weekly report only runs once the person has allowed Claude; asking by hand
    // shows the consent screen first.
    if (!S.ai.consentAt && (auto || !(await U.claudeConsent()))) return;
    ai.busy = 'report'; ai.error = null; ai.tried = day;
    if (!auto) U.haptic('send'); // asked by hand: sent off to Claude, and its end below
    if (U.route.tab === 'health' && !U.route.view) U.render();
    refreshReport();
    try {
      await AI().report(S, day);
      U.save(true);
    } catch (e) {
      ai.error = e.message || 'Couldn\'t write the report.';
      ai.budget = !!(AI().isBudget && AI().isBudget(e.code));
      if (auto && e.code === 'offline') ai.error = null;
    } finally {
      ai.busy = false;
      if (!auto) U.haptic(ai.error ? 'error' : 'success');
      if (U.route.tab === 'health' && !U.route.view) U.render();
      refreshReport();
    }
  }
  U.act.aiReport = () => writeReport(false);

  /* ---------------------------------------------------------------- your numbers */
  // Every number once, a row each in one format: what it is with what it's measured against, its last
  // 28 days, and the newest value with what changed. A tap opens its sheet: the history, and adding or
  // changing it.
  const ago = (d, day) => (d === day ? 'Today' : d === day - 1 ? 'Yesterday' : `${day - d} days ago`);
  const noValue = '<span class="mv"><span class="rf-num">–</span></span>';
  // The newest value, how old it may be, what goes under the name and the change worth showing.
  function newest(S, day, key) {
    const h = H(), connected = h.connected(h.status());
    const BACK = { sleepMin: 1, weightKg: 60, bodyFat: 60, activeKcal: 1, distanceM: 1, waist: 364 };
    const num = (v, d) => U.num(h.toDisplay(S, key, v), d);
    let e, sub, chip = '';
    if (key === 'steps') {
      e = h.entry(S, 'steps', day);
      const goal = B().stepsGoal(S, day).goal;
      sub = e ? (e.value >= goal ? `Goal of ${U.num(goal)} met` : `${Math.round((e.value / goal) * 100)}% of ${U.num(goal)}`) : connected ? 'None synced yet' : 'Tap to add';
    } else if (key === 'activeMin') {
      e = { value: h.activeMinutes(S, day, day), day }; sub = 'Today';
    } else if (key === 'kcalIn') {
      const t = GH.food.totals(S, day), g = GH.food.targets(S, day);
      e = { value: t.kcal, day }; sub = g ? `of ${U.num(g.kcal)} kcal` : 'Today';
    } else if (key === 'protein') {
      const goal = B().proteinGoal(S, day);
      e = { value: B().proteinToday(S, day), day }; sub = goal ? `of ${goal} g today` : 'Today';
    } else {
      e = h.latestEntry(S, key, day, BACK[key] || 3);
      const v = e && key !== 'waist' ? h.versus(S, key, day, key === 'weightKg' ? 'week' : 'latest') : null;
      // Only a real change gets a chip (or a value worth watching whatever the usual); steady stays quiet.
      if (v && v.usual != null && v.dir && (v.dir !== 'flat' || v.tone === 'watch')) chip = U.trendChip({ trend: v.dir === 'flat' ? 'steady' : h.formatDelta(S, key, v.delta, v.rel), dir: v.dir, tone: v.tone });
      const usual = v && v.usual != null && !chip ? ` · usual ${num(v.usual)}` : '';
      if (!e) sub = key === 'rhr' && connected ? 'Not shared by your watch app' : 'Tap to add';
      else if (key === 'sleepMin') { const bed = e.src === 'hc' && (S.health.days[day] || {}).bed; sub = e.day !== day ? 'The night before' : e.src === 'chip' ? 'From your check-in' : bed ? `Asleep ${U.fmtClock(bed)}` : 'Last night'; }
      else if (key === 'weightKg') { const avg = B().weightStats(S, day).avg7; sub = `${ago(e.day, day)}${avg != null && !chip ? ` · avg ${num(avg, 1)}` : ''}`; }
      else sub = `${ago(e.day, day)}${e.src === 'est' ? ' · estimated' : key === 'rhr' || key === 'hrv' ? usual : ''}`;
    }
    return { e, sub, chip };
  }
  const ROW_LABEL = { activeMin: 'Active minutes', kcalIn: 'Calories eaten' };
  function numberRow(S, day, key) {
    const h = H(), m = M(key), measure = m.group === 'measure';
    // (Measurements are monthly: their line is the last year's, from the first one in it, rather than
    // a few points squeezed into the end.)
    let from = day - (measure ? 364 : 27);
    let hist = h.history(S, key, from, day);
    if (measure && hist.length) { from = Math.max(from, hist[0].day - 2); hist = h.history(S, key, from, day); }
    const x = newest(S, day, key);
    const spark = U.spark(hist, { from, to: day, kind: m.kind === 'bar' ? 'bar' : 'line', gap: measure ? 120 : 7 });
    return `<li data-key="n-${key}"><button type="button" class="hl-tr" data-tone="${m.tone}" data-act="metricOpen" data-arg="${key}">
      <span class="hl-tr-label">${U.esc(ROW_LABEL[key] || m.short)}<span class="hl-tr-sub">${U.esc(measure && hist.length ? `Since ${U.fmtDay(hist[0].day, false)}` : x.sub)}</span></span>
      <span class="hl-tr-spark">${spark || '<span class="hl-tr-none t-caption">Not enough yet</span>'}</span>
      <span class="hl-tr-value">${x.e ? U.metricNum(S, key, x.e.value, true) : noValue}${x.chip}</span>
      <span class="hl-tr-chev">${U.icon('chevron-right', 'sm')}</span>
    </button></li>`;
  }
  function numbers(S, day) {
    const h = H(), F = GH.food;
    const has = (key, days) => h.history(S, key, day - days + 1, day).length > 0;
    const keys = ['sleepMin', 'steps', 'rhr', 'weightKg'];
    if (has('hrv', 90)) keys.push('hrv');
    keys.push('activeMin');
    for (const k of ['activeKcal', 'distanceM']) if (has(k, 28)) keys.push(k);
    if (F && F.full(S)) keys.push('kcalIn');
    else if (!(S.profile.protein.track === false || (F && F.mode(S) === 'off'))) keys.push('protein');
    if (has('bodyFat', 60)) keys.push('bodyFat');
    if (h.history(S, 'waist', day - 364, day).length >= 2) keys.push('waist');
    const f = S.feel[day] || {};
    const feel = `<li data-key="n-feel"><button type="button" class="hl-tr" data-tone="sky" data-act="metricOpen" data-arg="feel">
      <span class="hl-tr-label">How you feel<span class="hl-tr-sub">Energy and soreness</span></span><span class="hl-tr-spark"></span>
      <span class="hl-tr-value">${f.energy ? `<span class="mv"><span>${U.esc({ low: 'Low', ok: 'OK', good: 'Good' }[f.energy] || U.cap(f.energy))}</span><small>energy</small></span>` : '<span class="hl-tr-cta">Check in</span>'}</span>
      <span class="hl-tr-chev">${U.icon('chevron-right', 'sm')}</span></button></li>`;
    return `<div class="card hl-trends" data-key="numbers"><ul class="rf-list">${keys.map((k) => numberRow(S, day, k)).join('')}${feel}</ul></div>`;
  }

  /* ---------------------------------------------------------------- insights */
  // One line each; tap to read more, see the numbers behind it, act on it or hide it.
  const INS_METRIC = { sleepMin: 'sleepMin', steps: 'steps', rhr: 'rhr', hrv: 'hrv', weight: 'weightKg', waist: 'waist', arms: 'armL', protein: 'protein', sleepTiming: 'sleepMin', 'sleep-rhr': 'rhr', 'feel-sleep': 'sleepMin', 'steps-weight': 'steps' };
  function insightRow(x) {
    const mk = INS_METRIC[x.metric];
    return `<details class="hl-ins gh-drop" data-state="${U.esc(x.tone)}" data-key="ins-${U.esc(x.id)}">
      <summary class="hl-ins-sum"><span class="rf-list-icon" data-tone="${TONE_HUE[x.tone] || 'sky'}">${U.icon(x.icon)}</span><span class="hl-ins-title">${U.nb(x.title)}</span><span class="hl-ins-chev">${U.icon('chevron-down', 'sm')}</span></summary>
      <div class="hl-ins-body">
        <p class="t-callout">${U.esc(x.body)}</p>
        <p class="t-footnote rf-muted">Based on ${U.esc(x.evidence)}</p>
        <div class="hl-ins-acts">
          ${x.action ? `<button type="button" class="rf-btn" data-variant="soft" data-size="sm" data-act="insightGo" data-arg="${U.esc(x.action.route)}">${U.esc(x.action.label)}</button>` : ''}
          ${mk && M(mk) ? `<button type="button" class="rf-btn" data-variant="soft" data-size="sm" data-act="metricOpen" data-arg="${mk}">${U.icon('chart', 'sm')}See the numbers</button>` : ''}
          <button type="button" class="rf-btn" data-variant="plain" data-size="sm" data-act="dismissInsight" data-arg="${U.esc(x.id)}">Hide for 30 days</button>
        </div>
      </div>
    </details>`;
  }
  const insights = (list) => (list.length ? `<div class="hl-ins-list" data-key="ins" data-flip>${list.map(insightRow).join('')}</div>`
    : '<div class="card hl-note" data-key="noins"><p class="t-callout rf-muted">Insights start after a few days of sleep, steps, weight, workouts and check-ins.</p></div>');
  U.act.dismissInsight = (el) => { GH.insights.dismiss(U.S, el.dataset.arg, U.today()); U.commit(); U.haptic('dismiss'); U.toast('Hidden for 30 days', 'neutral'); };
  U.act.insightGo = (el) => U.go(el.dataset.arg, false, true); // answered in the next frame, as the tab bar is

  /* ---------------------------------------------------------------- activity, Health Connect */
  function activity(S, day) {
    const list = H().activity(S, day - 27, day);
    // Starting an outdoor activity; the ones recorded here open their summary (src/ui/activity.js).
    const start = U.actHealthStart ? U.actHealthStart(S) : '';
    if (!list.length) return `${start}<div class="card hl-note" data-key="noact"><p class="t-callout rf-muted">No workouts in the last 4 weeks. Log other exercise with the + button, or connect Health Connect.</p></div>`;
    const rows = list.slice(0, 4).map((a) => (a.src === 'activity' && U.actHealthRow && U.actHealthRow(a)) || U.row({
      icon: a.src === 'app' ? 'bolt' : a.src === 'manual' ? 'pencil' : 'heart', tone: a.src === 'app' ? 'indigo' : a.src === 'manual' ? 'amber' : 'rose',
      title: U.esc(U.cap(a.name || 'Workout')), sub: `${U.esc(U.fmtDay(a.day))}${a.src === 'app' ? ' · Gradient Health' : a.src === 'manual' ? ' · logged by you' : ' · Health Connect'}`,
      detail: a.minutes ? `${a.minutes} min` : '',
    }));
    if (list.length > 4) rows.push(U.row({ title: `See all ${list.length}`, act: 'metricOpen', arg: 'activeMin', chevron: true, cls: 'hl-seeall' }));
    return `${start}<ul class="rf-list hl-act" data-key="act">${rows.join('')}</ul>`;
  }
  // Health Connect in one row: how it is, and its page in Settings, which has everything about it
  // (connecting, what it reads and writes, syncing in the background and now).
  function hcRow(S) {
    const st = H().status(), on = H().connected(st), app = !!(GH.platform && GH.platform.isApp());
    const sync = U.syncState(), last = S.health.lastSync || 0;
    const fresh = on && !S.health.askedNew && H().missingTypes && H().missingTypes(S).length;
    const sub = !app ? 'Works in the Android app'
      : st === 'unsupported' ? 'Needs Android 14 or newer' : st === 'unavailable' ? 'Not available on this phone right now'
        : !on ? 'Not connected. Sleep, steps, weight and heart rate come from it.'
          : sync.busy ? 'Syncing now' : sync.error ? 'The last sync didn\'t finish' : fresh ? 'This version can read more. See what\'s new.'
            : st === 'partial' ? 'Connected, some data types are off' : `Connected · synced <span data-ago="${last}">${U.esc(U.ago(last))}</span>`;
    const bad = app && ((on && (sync.error && !sync.busy)) || st === 'unavailable');
    return `<ul class="rf-list hl-hc" data-key="hc">${U.row({ icon: 'heart', tone: bad ? 'amber' : 'rose', title: 'Health Connect', sub, act: 'openHc', detail: app && !on && st !== 'unsupported' && st !== 'unavailable' ? 'Off' : '', chevron: true })}</ul>`;
  }
  // (Seen once, what's new to allow is on its page until it's allowed.)
  U.act.openHc = () => { if (H().connected(H().status()) && !U.S.health.askedNew && H().missingTypes && H().missingTypes(U.S).length) { U.S.health.askedNew = Date.now(); U.save(); } U.open('settings', 'hc'); };
  U.act.hcSync = async () => {
    U.haptic('tap');
    const r = await U.syncHealth('manual');
    if (r && !r.ok) U.toast('Couldn\'t read Health Connect', 'caution', r.error === 'timeout' ? 'It took too long. Try again.' : undefined);
    else if (r) { U.haptic('refresh'); U.toast('Health data updated', 'positive'); }
  };
  U.on.hcWriteToggle = async (el, ev, v) => {
    const S = U.S;
    if (v && !(H().canWrite && H().canWrite())) {
      const st = await H().request(S);
      if (!(H().canWrite && H().canWrite())) { U.revertSwitch(el); U.toast('Not allowed yet', 'caution', 'Turn on Exercise under Gradient Health in Health Connect.', { label: 'Open', onClick: () => H().openSettings() }); return; }
      S.health.status = st;
    }
    S.health.write = !!v;
    U.save();
    if (v) { const n = H().writeRecent ? H().writeRecent(S) : 0; if (n) U.toast(`Saving ${U.plural(n, 'workout')} to Health Connect`, 'positive'); }
  };
  U.act.hcManage = () => H().openSettings();
  U.act.hcConnect = async () => {
    const st = await H().request(U.S);
    U.S.health.status = st;
    if (H().connected(st)) { await U.syncHealth('manual'); U.toast('Health Connect connected', 'positive'); if (U.checklistCheck) U.checklistCheck(); }
    else if (st === 'denied') U.toast('Not connected', 'caution', 'Allow access in Health Connect.', { label: 'Open', onClick: () => H().openSettings() });
    U.commit();
  };
  U.act.openPrivacy = () => { const t = U.topSheet(); if (t) t.close('ok'); U.open('privacy'); };
  // Older links into explainers now open the numbers themselves (the explanation is under About).

  /* ---------------------------------------------------------------- logging (the + menu) */
  function logMenu() {
    const item = (act, icon, label) => `<button type="button" class="rf-menu-item" role="menuitem" data-act="${act}">${U.icon(icon)}<span>${label}</span></button>`;
    return `<button type="button" class="rf-btn rf-glass" data-shape="circle" data-lens aria-label="Log something" aria-haspopup="menu" popovertarget="hlLog">${U.icon('plus')}</button>
      <div class="rf-menu rf-glass hl-log" data-variant="thick" id="hlLog" popover="auto" aria-label="Log" data-placement="below">
        ${item('logFood', 'food', 'Food')}${item('logWeight', 'scale', 'Weight')}${item('logSleep', 'moon', 'Sleep')}${item('logFeel', 'sparkle', 'Feel check')}${item('logActivity', 'bolt', 'Other exercise')}${item('logMeasure', 'pin', 'Measurements')}
      </div>`;
  }
  const unitLen = () => (U.S.profile.units === 'kg' ? 'cm' : 'in');
  // Weight and sleep use the same form as a metric's Add or change, for today.
  U.act.logWeight = () => U.metricEdit('weightKg', U.today());
  U.act.logSleep = () => U.metricEdit('sleepMin', U.today());
  U.act.logFeel = () => U.metricSheet('feel');
  // Each time it opens the type starts at Walk, as its picked chip does.
  U.act.logActivity = () => {
    actType = 'Walk';
    return U.sheet({
      title: 'Log other exercise', size: 'auto',
      body: `<div class="sheet-pad">${U.choice('actType', ['Walk', 'Run', 'Cycling', 'Sport', 'Gym', 'Swim', 'Yoga', 'Other'].map((t) => [t, t]), 'Walk', 'Activity', ' class="ob-chips" id="actTypes" data-on="actType"')}
        <p class="t-callout rf-muted">Minutes</p><div class="ob-center">${U.stepper('actMin', 30, 5, 300, 'Minutes', '', 5)}</div>
        <p class="t-footnote rf-muted">45+ min of hard exercise means easier legs and no finisher the next day.</p></div>`,
      action: { label: 'Save', act: 'logActivitySave' },
    });
  };
  let actType = 'Walk';
  U.on.actType = (el, ev, v) => { if (v) actType = v; };
  U.act.logActivitySave = () => {
    const m = parseInt(document.getElementById('actMin').value, 10);
    if (m > 0) {
      H().logManual(U.S, U.today(), { exercise: { typeName: actType.toLowerCase(), minutes: m } });
      if (/walk/i.test(actType) && m >= 10) { const p = B().todayPlan(U.S, U.today()); if (p.type === 'light') B().logLight(U.S, U.today(), 'walk', 'manual-walk'); }
    }
    const t = U.topSheet(); if (t) t.close('ok');
    U.commit();
    if (U.refreshMetricSheet) U.refreshMetricSheet();
    U.haptic('log');
    U.toast('Activity saved', 'positive');
  };
  U.act.logMeasure = () => {
    const last = (U.S.measurements || []).slice(-1)[0] || {};
    const u = unitLen();
    const val = (k) => (last[k] == null ? '' : (u === 'cm' ? last[k] : last[k] / 2.54).toFixed(1));
    const f = (k, label) => `<div class="rf-field"><label class="rf-field-label" for="m-${k}">${label} (${u})</label><div class="rf-field-control"><input class="rf-input" id="m-${k}" type="number" inputmode="decimal" step="0.1" placeholder="${val(k)}"></div></div>`;
    U.sheet({
      title: 'Measurements', size: 'auto',
      body: `<div class="sheet-pad ob-fields">${f('waist', 'Waist, at the belly button')}<div class="ob-row2">${f('armL', 'Left arm, flexed')}${f('armR', 'Right arm, flexed')}</div>${f('chest', 'Chest')}${f('thigh', 'Thigh')}
        <p class="t-footnote rf-muted">Once a month, same time of day. Leave any blank. Arms show if one side is catching up.</p></div>`,
      action: { label: 'Save', act: 'logMeasureSave' },
    });
  };
  U.act.logMeasureSave = () => {
    const u = unitLen();
    const m = {};
    for (const k of ['waist', 'armL', 'armR', 'chest', 'thigh']) { const v = parseFloat(document.getElementById('m-' + k).value); if (v > 0) m[k] = u === 'cm' ? v : v * 2.54; }
    const saved = H().addMeasurement(U.S, U.today(), m);
    const t = U.topSheet(); if (t) t.close('ok');
    if (saved) { U.commit(); if (U.refreshMetricSheet) U.refreshMetricSheet(); U.haptic('log'); U.toast('Measurements saved', 'positive'); }
  };

  /* ---------------------------------------------------------------- the screen */
  let sparksSeen = false;
  U.screens.health = {
    render(S, day) {
      const ins = GH.insights.top(S, day, 5);
      GH.insights.markShown(S, ins, day);
      const connected = H().connected(H().status());
      const busy = U.syncState().busy;
      const top = `${U.tip ? U.tip('health') : ''}${weekCard(S, day)}`;
      return `${U.navbar('Health', `${logMenu()}${connected ? U.glassBtn('refresh', 'Sync health data now', 'hcSync', `data-sync-spin${busy ? ' data-spinning' : ''}`) : ''}`)}
        <h1 class="rf-large-title">Health</h1>
        ${connected ? `<p class="lt-sub t-footnote rf-muted">${busy ? 'Syncing with Health Connect…' : `Synced <span data-ago="${S.health.lastSync || 0}">${U.esc(U.ago(S.health.lastSync))}</span>`}</p>` : ''}
        ${top ? `<div class="section">${top}</div>` : ''}
        ${U.healthFood ? U.healthFood(S, day) : ''}
        <h2 class="sec-title t-title-3 hl-sec">Your numbers<span class="hl-sec-aside t-footnote">Last 28 days</span></h2>
        <div class="section">${numbers(S, day)}</div>
        <h2 class="sec-title t-title-3">Insights</h2>
        <div class="section">${insights(ins)}</div>
        <h2 class="sec-title t-title-3">Activity</h2>
        <div class="section">${activity(S, day)}</div>
        <div class="section hl-foot">${hcRow(S)}</div>`;
    },
    shown(S, day) {
      if (AI() && AI().needsReport(S, day) && ai.tried !== day && !ai.busy) writeReport(true);
    },
    after(root, S, day) {
      // The sparklines draw in this once (src/styles/health.css).
      if (!sparksSeen) { sparksSeen = true; setTimeout(() => G.document.documentElement.setAttribute('data-sparks-seen', ''), 1200); }
      if (AI() && AI().needsReport(S, day) && ai.tried !== day && !ai.busy) setTimeout(() => writeReport(true), 50);
      // A sync or a change elsewhere: open sheets show the new numbers too.
      if (U.refreshMetricSheet) U.refreshMetricSheet();
      refreshReport();
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
