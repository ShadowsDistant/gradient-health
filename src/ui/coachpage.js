/* Coach notes: what the coach changed today and why, what it suggests (you apply or dismiss),
 * what it's keeping an eye on, and everything it changed lately (the last few days in sight, the
 * rest a tap away). The chat opens from here too. Nothing here changes the plan without a tap.
 * Today's row (U.coachRow) is the way in.
 */
(function (G) {
  'use strict';
  const GH = G.GH || (G.GH = {});
  const U = GH.ui = GH.ui || {};
  U.act = U.act || {}; U.on = U.on || {}; U.screens = U.screens || {};
  const B = () => GH.brain;
  const C = () => GH.coach;

  const STATUS = { good: ['positive', 'On track'], info: ['accent', 'Note'], watch: ['caution', 'Watch'] };

  // What the coach decided for today: for a workout (its session built the same way Today builds
  // it, or the one that's going) or a light day. A rest day, or a workout that's done, has nothing
  // left to decide. plan: today's, when the caller has it.
  function todayNotes(S, day, session, plan) {
    const s = session || (S.active && S.active.day === day ? S.active.session : null);
    if (s) return { session: s, list: C().decisions(S, day, s) };
    const p = plan || B().todayPlan(S, day, B().calendar(S, day));
    if (p.type === 'workout' && !S.active) { const built = B().buildSession(S, day, p.tpl, {}); return { session: built, list: C().decisions(S, day, built) }; }
    return { session: null, list: p.type === 'light' ? C().decisions(S, day, null) : [], done: p.type === 'done' };
  }

  function decisionRow(d, links) {
    return `<li class="co-dec"><span class="co-ico rf-list-icon" data-tone="${U.esc(d.tone || 'sky')}">${U.icon(d.icon || 'sparkle', 'sm')}</span>
      <span class="co-dec-text"><span class="t-subhead">${U.esc(d.text)}</span>${d.why ? `<span class="t-footnote rf-muted">${U.esc(d.why)}</span>` : ''}</span>${links && d.rule && U.whyChip ? U.whyChip(d.rule) : ''}</li>`;
  }

  // The row on Today: the first thing the coach changed and how many more, or that today runs as
  // planned. It's the way in to this page.
  U.coachRow = (S, day, session, plan) => {
    const t = todayNotes(S, day, session, plan);
    // (A light day's one line is what its card already says.)
    const sub = t.session && t.list.length ? `${t.list[0].text}${t.list.length > 1 ? `, and ${t.list.length - 1} more` : ''}` : t.session ? 'Today runs as planned' : 'What it changed lately, and what it\'s watching';
    return U.row({ key: 'coach', icon: 'sparkle', tone: 'violet', title: 'Coach notes', sub: U.esc(sub), act: 'openCoach', chevron: true });
  };
  U.act.openCoach = () => U.open('coach');

  function suggestionCard(x) {
    const a = x.action;
    return `<div class="card co-sug" data-key="sug-${U.esc(x.id)}">
      <div class="co-sug-head"><span class="rf-list-icon" data-tone="violet">${U.icon(x.icon || 'sparkle', 'sm')}</span><span class="t-headline">${U.esc(x.title)}</span>${x.fromClaude ? U.badge('Claude', 'accent') : ''}</div>
      <p class="t-callout rf-muted">${U.esc(x.body)}</p>
      <div class="btn-row">
        ${a ? `<button type="button" class="rf-btn" data-variant="filled" data-size="sm" data-act="coachApply" data-arg="${U.esc(x.id)}">${U.esc(a.label || 'Apply')}</button>` : ''}
        <button type="button" class="rf-btn" data-variant="plain" data-size="sm" data-act="coachDismiss" data-arg="${U.esc(x.id)}">${a ? 'Not now' : 'Got it'}</button>
        ${x.fromClaude ? `<button type="button" class="rf-btn ai-flag" data-variant="plain" data-size="sm" data-act="coachFlag" data-arg="${U.esc(x.id)}">${U.icon('flag', 'sm')}Report</button>` : ''}
      </div>
    </div>`;
  }

  function watchGrid(items) {
    if (!items.length) return '<div class="card"><p class="t-callout rf-muted">After a few days of data, this shows your sleep, recovery, effort, steps and weight trend.</p></div>';
    return `<div class="co-watch">${items.map((w) => {
      const [tone, word] = STATUS[w.status] || STATUS.info;
      return `<div class="co-w" data-status="${U.esc(w.status)}"><span class="co-w-top">${U.icon(w.icon || 'info', 'sm')}<span class="t-footnote rf-muted">${U.esc(w.label)}</span></span>
        <span class="t-headline rf-num">${U.esc(w.value)}</span>
        <span class="co-w-note t-caption"><span class="co-dot" data-tone="${tone}" aria-label="${word}"></span>${U.esc(w.note || '')}</span></div>`;
    }).join('')}</div>`;
  }

  // The day's goals the coach works from, in a line (this week's sets by muscle are on Progress).
  function goalsLine(S, day) {
    const b = B();
    const sg = b.stepsGoal(S, day);
    const pg = b.proteinGoal(S, day);
    const extra = [`Steps goal ${sg.goal.toLocaleString('en-US')} a day${sg.personal ? ', 10% above your usual' : ''}`];
    if (pg && S.profile.protein.track !== false) extra.push(`protein ${pg} g a day`);
    if (GH.food && GH.food.targetLine) { const t = GH.food.targetLine(S, day); if (t) extra.push(t); }
    return `<p class="t-footnote rf-muted">${U.esc(U.cap(extra.join(', ')))}.</p>`;
  }

  // Every change of the last six weeks, newest first: the last three days of them in sight, the rest
  // a tap away.
  function timelineCard(S, day) {
    const items = C().timeline(S, day, 42);
    if (!items.length) return '<div class="card"><p class="t-callout rf-muted">After your first workouts, each change shows here with its reason, like more reps or a lighter week.</p></div>';
    const byDay = new Map();
    for (const x of items.slice(0, 40)) { if (!byDay.has(x.day)) byDay.set(x.day, []); byDay.get(x.day).push(x); }
    const days = [...byDay.entries()].map(([d, xs]) => `<div class="co-day"><p class="t-footnote rf-muted co-day-label">${U.esc(d === day ? 'Today' : d === day - 1 ? 'Yesterday' : U.fmtDay(d))}</p>
      <ul class="plain-list">${xs.map((x) => `<li><span>${U.progressText(x.text)}</span>${x.why ? `<span class="t-footnote rf-muted">${U.esc(U.cap(x.why))}</span>` : ''}</li>`).join('')}</ul></div>`);
    return `<div class="card co-time">${days.slice(0, 3).join('')}${days.length > 3 ? U.more(`Earlier changes (${U.plural(days.length - 3, 'day')})`, days.slice(3).join(''), 'older') : ''}</div>`;
  }

  U.screens.coach = {
    render(S, day) {
      const t = todayNotes(S, day);
      const session = t.session, decisions = t.list;
      const sugs = C().suggestions(S, day);
      const api = S.ai.mode === 'api' && GH.ai && GH.ai.hasKey();
      return `${U.navbar('Coach notes', '', U.glassBtn('chevron-left', 'Back', 'back'))}
        <h1 class="rf-large-title">Coach notes</h1>
        <p class="lt-sub t-footnote rf-muted">Your plan only changes when you apply something.</p>
        <h2 class="sec-title t-title-3">Today</h2>
        <div class="section"><div class="card">${decisions.length ? `<ul class="co-list">${decisions.map((d) => decisionRow(d, true)).join('')}</ul>` : `<p class="t-callout rf-muted">${session ? 'Full session as planned: sleep, heart rate and how you feel look normal.' : t.done ? 'Today\'s workout is done. What changes next time is on its card, on Today.' : 'Nothing to adjust today.'}</p>`}</div></div>
        <h2 class="sec-title t-title-3">Suggestions</h2>
        <div class="section">
          ${sugs.length ? sugs.map(suggestionCard).join('') : '<div class="card" data-key="nosug"><p class="t-callout rf-muted">None right now. They come when a pattern needs your say, like a day that keeps getting missed.</p></div>'}
          ${api ? `<button type="button" class="rf-btn co-ask-ai" data-variant="soft" data-act="coachAskClaude">${U.icon('sparkle')}Ask Claude for suggestions</button>` : ''}
        </div>
        <h2 class="sec-title t-title-3">What it's watching</h2>
        <div class="section">${watchGrid(C().watching(S, day))}${goalsLine(S, day)}</div>
        <h2 class="sec-title t-title-3">Recent changes</h2>
        <div class="section">${timelineCard(S, day)}</div>
        <div class="section"><button type="button" class="rf-btn co-chat" data-variant="filled" data-size="lg" data-act="askCoach">${U.icon('chat')}Ask the coach</button></div>`;
    },
  };

  function findSug(id) { return C().suggestions(U.S, U.today()).find((x) => x.id === id) || null; }
  U.act.coachApply = async (el) => {
    const x = findSug(el.dataset.arg);
    if (!x) return;
    const ok = await U.confirm(x.title, `${x.body} You can change it back in Settings.`, x.action.label || 'Apply');
    if (!ok) return;
    const line = C().apply(U.S, x, U.today());
    if (!line) { U.toast('That no longer applies', 'neutral'); U.render(); return; }
    U.S.pendingLines = [line].concat(U.S.pendingLines || []).slice(0, 6);
    U.commit();
    U.haptic('success');
    U.toast(line.text, 'positive');
  };
  U.act.coachDismiss = (el) => { C().dismiss(U.S, el.dataset.arg, U.today()); U.commit(); U.haptic('dismiss'); };
  // A suggestion Claude wrote can be reported; it's dismissed right away.
  U.act.coachFlag = (el) => {
    const x = findSug(el.dataset.arg);
    if (!x || !U.flagSheet) return;
    U.flagSheet({ kind: 'suggestion', what: 'suggestion', engine: 'Claude', model: GH.ai && GH.ai.modelName(U.S), text: `${x.title}\n${x.body}`, onHide: () => { C().dismiss(U.S, x.id, U.today()); U.render(); } });
  };
  U.act.coachAskClaude = async (btn) => {
    if (!GH.ai || !GH.ai.suggest) return;
    if (!U.S.ai.consentAt && !(await U.claudeConsent())) return;
    btn.setAttribute('aria-busy', 'true');
    U.haptic('send');
    try {
      const n = await GH.ai.suggest(U.S, U.today());
      U.save(true);
      U.haptic(n ? 'success' : 'tap');
      U.toast(n ? `Claude suggested ${U.plural(n, 'change')}` : 'Claude had nothing to change', 'neutral');
    } catch (e) {
      U.toast(e.message || 'Claude couldn\'t help with that right now', 'caution');
    } finally { btn.removeAttribute('aria-busy'); U.render(); }
  };
})(typeof window !== 'undefined' ? window : globalThis);
