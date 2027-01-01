/* A day from Progress's calendar, in a sheet: the workout done that day (each exercise with its sets, as
 * Plan's card for it, and its heart rate graph), what else was recorded (an activity opens its summary),
 * a light day's walk and flow, and the day's steps and sleep. The arrows go a day either way, since a
 * calendar's square is small for a finger. A part of its own (GH.lazy('day')): src/ui/lazy.js has the
 * stand-in that loads it on the first tap.
 */
(function (G) {
  'use strict';
  const GH = G.GH || (G.GH = {});
  const U = GH.ui = GH.ui || {};
  U.act = U.act || {};
  const B = () => GH.brain;

  let st = null; // { day, ctl } while the sheet is open
  const first = () => B().weekStart(U.today()) - 77; // (the calendar's twelve weeks)

  // What the plan made of the day, for one with nothing logged.
  function words(S, d) {
    const i = B().calendar(S, U.today()).days[d];
    if (!i || i.planned === 'none') return ['calendar', 'Before you started', ''];
    if (i.missed) return ['x-circle', i.frozen ? 'Missed, a freeze kept your streak' : 'Missed', 'The rest of that week moved along, so nothing doubled up.'];
    if (i.planned === 'workout') return ['bolt', d === U.today() ? 'Today\'s workout is still to do' : 'A workout day', ''];
    return ['leaf', 'A light day', 'No walk or mobility logged.'];
  }
  function body(S, d) {
    const today = U.today(), parts = [];
    const logs = S.log.filter((l) => l.type === 'workout' && l.day === d);
    for (const l of logs) parts.push(`<div class="card pw-card" data-key="w-${l.startedAt || 0}"><div class="pw-card-in">${U.dayLog.html(l)}</div></div>`);
    // (The heart rate's part may be on its way: drawn again once it's in.)
    if (logs.some((l) => l.hr) && !GH.hr && GH.lazy) GH.lazy('hr').then(() => redraw(), () => {});
    const light = S.log.find((l) => l.type === 'light' && l.day === d && (l.walk || l.mobility));
    if (light && !logs.length) parts.push(`<div class="card" data-key="light"><p class="t-headline">Light day${light.walk && light.mobility ? ' done' : ''}</p><p class="t-callout rf-muted">${light.walk ? 'Walk done' : 'No walk'} · ${light.mobility ? 'mobility done' : 'no mobility'}</p></div>`);
    // Other exercise: activities recorded here open their summary; Health Connect's and ones logged by hand say what they were.
    const acts = GH.health.activity(S, d, d).filter((a) => a.src !== 'app').map((a) => (a.src === 'activity' && U.actHealthRow && U.actHealthRow(a)) || U.row({ icon: a.src === 'manual' ? 'pencil' : 'heart', tone: a.src === 'manual' ? 'amber' : 'rose', title: U.esc(U.cap(a.name || 'Exercise')), sub: a.src === 'manual' ? 'Logged by you' : 'Health Connect', detail: a.minutes ? `${a.minutes} min` : '' }));
    if (acts.length) parts.push(`<ul class="rf-list" data-key="acts">${acts.join('')}</ul>`);
    if (!parts.length) { const [icon, title, text] = words(S, d); parts.push(`<div class="card gh-empty" data-key="none"><span class="rf-list-icon" data-tone="indigo">${U.icon(icon)}</span><p class="t-headline">${U.esc(title)}</p>${text ? `<p class="t-callout rf-muted">${U.esc(text)}</p>` : ''}</div>`); }
    const facts = [['steps', 'steps'], ['sleepMin', 'asleep'], ['rhr', 'resting']].map(([k, w]) => { const e = GH.health.entry(S, k, d); return e && e.value > 0 ? `${GH.health.format(S, k, e.value)} ${w}` : ''; }).filter(Boolean);
    return `<div class="sheet-pad day-sheet">
      <div class="fd-days" role="group" aria-label="Day">
        <button type="button" class="rf-btn" data-variant="plain" data-shape="circle" aria-label="The day before" data-act="dayStep" data-arg="-1"${d <= first() ? ' disabled' : ''}>${U.icon('chevron-left')}</button>
        <span class="fd-day t-callout" aria-live="polite">${U.esc(d === today ? 'Today' : d === today - 1 ? 'Yesterday' : U.fmtDay(d))}</span>
        <button type="button" class="rf-btn" data-variant="plain" data-shape="circle" aria-label="The day after" data-act="dayStep" data-arg="1"${d >= today ? ' disabled' : ''}>${U.icon('chevron-right')}</button>
      </div>
      ${parts.join('')}
      ${facts.length ? `<p class="t-footnote rf-muted" data-key="facts">${U.esc(U.cap(facts.join(' · ')))}</p>` : ''}</div>`;
  }
  const draw = (c) => { if (U.dayLog) U.dayLog.draw(c.el, U.S, st.day); };
  function redraw() { if (!st || !st.ctl || st.ctl.closed) return; st.ctl.update(body(U.S, st.day)); draw(st.ctl); }

  U.act.dayOpen = (el) => {
    const d = Number(el && el.dataset ? el.dataset.arg : el);
    if (!(d >= first() && d <= U.today())) return;
    st = { day: d, ctl: null };
    U.haptic('day');
    st.ctl = U.sheet({ title: 'Your day', size: 'auto', cls: 'day', body: body(U.S, d), after: (c) => setTimeout(() => { if (st && st.ctl === c) draw(c); }, 0), onClose: () => { st = null; } });
  };
  U.act.dayStep = (el) => {
    if (!st) return;
    const d = st.day + Number(el.dataset.arg);
    if (d < first() || d > U.today()) { U.haptic('edge'); return; }
    st.day = d;
    U.haptic('day');
    redraw();
  };
})(typeof window !== 'undefined' ? window : globalThis);
