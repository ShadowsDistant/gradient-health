/* Today: what to do today, how long it takes, and Start. One card for the day (the workout, a light
 * day or rest) with its details behind a tap, then one list of what else belongs to today (how you
 * feel, the coach's notes, protein, a walk to record, one insight), each a row that opens its own
 * place. The streak is a quiet chip on the date's line (its tallies are on Progress). The one main
 * action floats in glass above the tab bar.
 */
(function (G) {
  'use strict';
  const GH = G.GH || (G.GH = {});
  const U = GH.ui = GH.ui || {};
  U.act = U.act || {}; U.on = U.on || {}; U.screens = U.screens || {};
  const B = () => GH.brain;
  const M = () => GH.moves;

  let shortDay = null;
  let feelOpen = null; // the day whose questions are open
  let feelAt = null; // Today's visit they were opened on (U.route): coming back finds the one row again
  // (Or asked for in the coach's chat, at so many minutes: brain.askedOf.)
  const asked = (day) => (B().askedOf(U.S, day) || {}).minutes || null;
  const isShort = (day) => shortDay === day || !!asked(day);

  /* ---------------------------------------------------------------- session list */
  // Two moves done back to back ("A1" and "A2" in the plan) are a pair, in plain words; numbered when
  // a session has more than one. Plan's day card says it the same way.
  // (1.17: a circuit's moves go round in turn, and a strength session's main lifts have lighter sets
  // first: src/brain.js.)
  U.pairLabel = (s, it) => {
    if (it.circuit) return 'Circuit';
    if (!it.superset) return '';
    const all = [...new Set(s.items.filter((x) => x.superset).map((x) => x.superset[0]))];
    return all.length > 1 ? `Pair ${all.indexOf(it.superset[0]) + 1}` : 'Pair';
  };
  U.PAIR_NOTE = 'A pair is two moves back to back: one, then the other, then you rest.';
  U.pairNote = (s) => (s.circuit ? 'A circuit is one set of each move in turn, then a rest, then round again.' : s.items.some((it) => it.superset) ? U.PAIR_NOTE : '');
  U.rampText = (it) => (it.ramp && it.ramp.length ? `&nbsp;· ${it.ramp.length > 1 ? `${it.ramp.length} lighter sets` : 'a lighter set'} first` : '');
  function sessionRows(S, s) {
    const rows = [];
    const lead = S.catchup.arm.side || 'L';
    if (s.warmup.length) rows.push(`<li class="ex ex-muted"><span class="ex-tag is-art">${U.art('sun')}</span><span class="ex-name">Warm-up</span><span class="ex-meta">${s.warmup.map((w) => U.esc(w.name.toLowerCase())).join(', ')}</span></li>`);
    for (const t of s.tests || []) rows.push(`<li class="ex${B().weakSide(S, t.test) ? ' is-lead' : ''}"><span class="ex-tag">${U.icon('layers', 'sm')}</span><button type="button" class="ex-name" data-act="moveInfo" data-arg="${t.moveId}">${U.esc(t.name)}</button><span class="ex-meta">${U.side(t.side)} first, max reps</span></li>`);
    // ("3 × 12 reps", its sets rolling as Short on time changes them; "21 min" for a part of a walk.)
    const times = (it) => { const x = GH.tally.item(s, it); return `${x.sets != null ? `${U.roll(x.sets)} × ` : ''}${U.nb(x.text)}`; };
    for (const it of s.items) {
      const pair = U.pairLabel(s, it);
      rows.push(`<li class="ex"><span class="ex-tag"></span><button type="button" class="ex-name" data-act="moveInfo" data-arg="${it.moveId}">${U.nw(it.name)}${it.swappedFrom ? ` <span class="t-caption rf-muted">(swapped)</span>` : ''}</button><span class="ex-meta rf-num">${times(it)}${it.uni ? ' each side' : ''}${it.power ? '&nbsp;· fast up' : ''}${it.load && it.load.label ? `&nbsp;· ${U.nb(it.load.label.replace(/ (dumbbells?|kettlebell)$/, ''))}` : ''}${U.rampText(it)}${pair ? ` <span class="pw-ss">${pair}</span>` : ''}</span></li>`);
      for (const x of s.extras || []) if (x.fam === it.fam) rows.push(`<li class="ex is-lead"><span class="ex-tag">+1</span><button type="button" class="ex-name" data-act="moveInfo" data-arg="${x.moveId}">${U.esc(x.name)}</button><span class="ex-meta rf-num">${U.side(x.leadOnly || lead).toLowerCase()} only · ${U.esc(U.target(x))}</span></li>`);
    }
    for (const x of s.extras || []) if (!s.items.some((it) => it.fam === x.fam)) rows.push(`<li class="ex is-lead"><span class="ex-tag">+1</span><button type="button" class="ex-name" data-act="moveInfo" data-arg="${x.moveId}">${U.esc(x.name)}</button><span class="ex-meta rf-num">${U.side(x.leadOnly || lead).toLowerCase()} only · ${U.esc(U.target(x))}</span></li>`);
    if (s.finisher) rows.push(`<li class="ex"><span class="ex-tag">${U.icon('bolt', 'sm')}</span><button type="button" class="ex-name" data-act="moveInfo" data-arg="${s.finisher.moveId}">Finisher: ${U.esc(s.finisher.name.toLowerCase())}</button><span class="ex-meta rf-num">${s.finisher.rounds} × ${s.finisher.work} s on, ${s.finisher.rest} s off</span></li>`);
    // The cool-down: stretches held for seconds, and the easy cardio block (its target is in seconds
    // too, but it runs for minutes), which is a move to look up like the others.
    for (const mb of s.mobility || []) {
      rows.push(mb.cardio
        ? `<li class="ex"><span class="ex-tag">${U.icon('heart', 'sm')}</span><button type="button" class="ex-name" data-act="moveInfo" data-arg="${U.esc(mb.moveId)}">${U.esc(mb.name)}</button><span class="ex-meta rf-num">Easy cardio · ${Math.max(1, Math.round(mb.target / 60))} min</span></li>`
        : `<li class="ex ex-muted"><span class="ex-tag is-art">${U.art('moon', 'sm')}</span><span class="ex-name">${U.esc(mb.name)}</span><span class="ex-meta">${mb.target} s</span></li>`);
    }
    // Each row keyed by its move (or its name), in a list that glides (data-flip): Short on time
    // takes rows out from where they are and the rest move up, rather than the list being drawn again.
    // (A move that's there twice, its extra set on one side, gets a second key.)
    const had = {};
    const key = (r, i) => { const m = /data-arg="([^"]+)"/.exec(r) || /class="ex-name"[^>]*>([^<]+)/.exec(r); const k = m ? m[1] : `r${i}`; had[k] = (had[k] || 0) + 1; return had[k] > 1 ? `${k}-${had[k]}` : k; };
    return `<ul class="ex-list" data-flip>${rows.map((r, i) => r.replace('<li ', `<li data-key="x-${key(r, i)}" `)).join('')}</ul>`;
  }
  U.sessionRows = sessionRows;
  function phaseBadges(week, s) {
    const b = [];
    if (week && week.phase.deload) b.push(U.badge('Lighter week', 'accent'));
    else if (week && week.phase.onramp) b.push(U.badge('Easing in', 'accent'));
    if (s && s.comeback && s.comeback.did) b.push(U.badge('Easing back', 'accent'));
    if (s && s.short) b.push(U.badge('Short', 'neutral'));
    if (s && s.readiness && (s.readiness.minus || s.readiness.legsMinus)) b.push(U.badge('Lighter today', 'caution'));
    return b.join('');
  }
  const doneOne = (S) => S.log.some((l) => l.type === 'workout' && B().isDone(l));

  /* ---------------------------------------------------------------- cards */
  // Today's workout: what it is, how long, and the one choice to make before Start (a short version).
  // Its exercises are a tap away, here and on Plan; Start floats under the page.
  function workoutCard(S, day, plan, cal, session) {
    const s = session || B().buildSession(S, day, plan.tpl, { short: isShort(day), cal });
    const budget = isShort(day) ? asked(day) || '12-15' : (S.profile.minutes || 25);
    const where = S.profile.where || 'home';
    // Age and health (src/access.js): any reminders for today, on the card; what the plan works
    // around, with the exercises (and on Plan, under Make it yours).
    const notes = (s.notes || []).filter((n) => n && n.text);
    const holds = GH.tally.holds(s);
    const first = !doneOne(S);
    // What See the exercises opens onto, shut each time the page is drawn: the first frame after
    // launch goes without it, and it's put in as soon as that frame is drawn (listLater).
    const list = () => {
      const groups = s.groups.map((g) => U.esc(B().GROUP_NAME[g] || g)).join('&nbsp;· ');
      const around = GH.access ? GH.access.plannedAround(S.profile) : null;
      return `${groups ? `<p class="t-footnote rf-muted session-groups">${groups}</p>` : ''}${sessionRows(S, s)}
          ${U.pairNote(s) ? `<p class="t-footnote rf-muted">${U.pairNote(s)}</p>` : ''}
          ${around ? `<button type="button" class="around-line t-footnote" data-act="planAround">${U.icon('heart', 'sm')}<span>${U.esc(around)}</span>${U.icon('chevron-right', 'sm')}</button>` : ''}
          ${s.custom && U.customSwapNote ? U.customSwapNote(s) : ''}
          ${s.trimmed && s.trimmed.length ? `<p class="t-footnote rf-muted">Trimmed to fit ${U.esc(budget)} min: ${U.esc(s.trimmed.map((x) => x.toLowerCase()).join(', '))}.</p>` : ''}`;
    };
    if (U.firstFrame) listLater(list);
    return `<div class="card session" data-key="main" data-flip>
        <div class="session-head"><span class="rf-card-eyebrow">${s.flare ? 'Flare day' : first ? 'Your first workout' : 'Today\'s workout'}</span><span class="session-badges">${phaseBadges(plan.week, s)}</span></div>
        <h2 class="t-title-2">${U.esc(s.title)}</h2>
        <p class="t-callout rf-muted session-meta">${U.icon('timer', 'sm')}<span>About ${U.roll(s.estimateMin)} min${holds ? `&nbsp;· ${holds}` : ''}${where === 'gym' ? '&nbsp;· gym' : ''}${s.custom && s.custom.name ? `&nbsp;· ${U.esc(s.custom.name)}` : ''}</span></p>
        ${first && !s.flare ? '<p class="t-footnote rf-muted">Press Start when you\'re ready. Every move comes with a demo.</p>' : ''}
        ${notes.map((x) => `<p class="t-footnote session-note">${U.esc(x.text)}</p>`).join('')}
        ${where === 'both' ? `<div class="place-row">${U.seg('place', [['home', 'At home'], ['gym', 'At the gym']], s.place, 'Where you train today', ' data-on="setPlace"')}</div>` : ''}
        ${s.flare ? '' : `<div class="td-opts">${U.chip('Short on time', isShort(day), 'data-on="toggleShort" data-key="short"')}${walkOther(s)}</div>`}
        ${U.more(`See the ${GH.tally.listName(s)}`, U.firstFrame ? '' : list())}
      </div>
`;
  }
  // A walk starts in the GPS recorder, and can go by the timer instead (indoors, on a treadmill); one
  // with faster parts starts with the timer, which says when each begins. This is the other way.
  const walkOther = (s) => (s.kind !== 'walk' ? '' : GH.tally.steadyWalk(s)
    ? '<button type="button" class="rf-btn" data-variant="plain" data-size="sm" data-act="startWorkout">Indoors? Use the timer</button>'
    : GH.tally.isWalk(s) ? '<button type="button" class="rf-btn" data-variant="plain" data-size="sm" data-act="startWalk">Record it with GPS</button>' : '');
  U.walkOther = walkOther;
  // The first frame's exercises, put in once it's drawn (their rows were about a sixth of what
  // Today's own drawing took at launch, for a list that's shut), unless a render since has put them
  // in already. A render after that one draws them with the card, as before.
  function listLater(list) {
    const fill = () => {
      const el = G.document && G.document.querySelector('#screen .card.session[data-key="main"] > .gh-more > .gh-more-in');
      if (el && !el.firstChild) el.innerHTML = list();
    };
    if (U.rightAfterFrame) U.rightAfterFrame(fill); else setTimeout(fill, 0);
  }
  U.on.setPlace = (el, ev, v) => { B().setPlace(U.S, U.today(), v); U.save(); U.render(); };
  function activeCard(S, day) {
    const a = S.active;
    const t = GH.tally.done(a);
    if (a.day < day) {
      return `<div class="card session" data-key="main"><span class="rf-card-eyebrow">Unfinished</span><h2 class="t-title-2">${U.esc(a.session.title)}</h2>
        <p class="t-callout rf-muted">From ${U.esc(U.fmtDay(a.day))}: ${t.text}. Check in to save it.</p>
        <div class="btn-row"><button type="button" class="rf-btn" data-variant="filled" data-act="checkinStale">Check in</button><button type="button" class="rf-btn" data-tone="critical" data-act="discardStale">Discard</button></div></div>`;
    }
    // (Cancel is here, by what it cancels: the one floating button is Resume.)
    return `<div class="card session" data-key="main"><span class="rf-card-eyebrow">In progress</span><h2 class="t-title-2">${U.esc(a.session.title)}</h2>
      ${U.progress(t.pct, 'Workout progress')}
      <div class="td-active"><span class="t-callout rf-muted">${t.text} done</span><button type="button" class="rf-btn" data-variant="plain" data-size="sm" data-tone="critical" data-act="cancelWorkout">Cancel workout</button></div></div>`;
  }
  function doneCard(S, log) {
    const mins = B().minutesOf(log);
    const lines = (log.lines || []).filter((l) => l && l.text);
    return `<div class="card session done" data-key="main">
      <span class="rf-card-eyebrow done-eyebrow">${U.icon('check-circle', 'sm')} Done</span>
      <h2 class="t-title-2">${U.esc(log.title)}</h2>
      <p class="t-callout rf-muted">${log.kind ? `${log.min != null ? log.min : mins || 0} min` : `${log.doneSets} of ${log.planned} sets${mins ? ` · ${mins} min` : ''}`}${log.checkin && log.checkin.rating ? ` · ${log.checkin.rating === 'easy' ? 'too easy' : log.checkin.rating === 'hard' ? 'too hard' : 'about right'}` : ''}</p>
      ${log.kind ? aerobicLine(S, log.day) : ''}
      ${lines.length ? U.more(`What changes next time (${lines.length})`, `<ul class="plain-list">${lines.map((l) => `<li><span>${U.esc(l.text)}</span>${l.why ? `<span class="t-footnote rf-muted">${U.esc(U.cap(l.why))}</span>` : ''}</li>`).join('')}</ul>`, 'next') : ''}
    </div>`;
  }
  // The next workout, by its name: "Train today instead: arms and abs" (a light day or a rest day).
  const trainToday = (next) => (next ? `<button type="button" class="rf-btn light-train" data-variant="plain" data-act="trainToday">Train today instead: ${U.esc((next.title || B().templateTitle(next.units)).toLowerCase())}</button>` : '');
  function lightCard(S, day, plan) {
    const h = S.health.days[day] || {};
    const l = plan.light || {};
    // (What the day holds, by name, and its flow as the player gives it, timed: src/tally.js.)
    const lp = GH.tally.light(S, day);
    const walkSub = l.walk ? (l.walkSrc === 'health-steps' ? 'Ticked from your steps' : l.walkSrc === 'health-walk' ? 'Ticked from Health Connect' : l.walkSrc === 'activity' ? 'Ticked from the activity you tracked' : 'Logged') : lp.seated ? 'Any pace: seated marches, boxing, or a push outside.' : h.steps != null ? `${U.num(h.steps)} steps so far today` : 'Any pace. Outside if you can.';
    return `<div class="card light" data-key="main">
      <span class="rf-card-eyebrow">Light day</span>
      <h2 class="t-title-2">${U.esc(lp.title)}</h2>
      <p class="t-callout rf-muted">Do both and today counts for your streak.</p>
      <ul class="rf-list check-list">
        <li><div class="rf-list-row">${lp.seated ? `<span class="rf-list-icon" data-tone="rose">${U.icon('heart')}</span>` : `<span class="rf-list-icon is-art">${U.art('walk')}</span>`}<span class="rf-list-text"><span class="rf-list-title">${U.esc(lp.walkTitle)}</span><span class="rf-list-sub">${U.esc(walkSub)}</span></span>${l.walk ? `<span class="check-done" aria-label="Done">${U.icon('check-circle')}</span>` : `<button type="button" class="rf-btn" data-size="sm" data-act="logWalk">Log ${lp.seated ? 'it' : 'walk'}</button>`}</div></li>
        <li><div class="rf-list-row"><span class="rf-list-icon is-art">${U.art('leaf')}</span><span class="rf-list-text"><span class="rf-list-title">${U.esc(lp.flowTitle)}</span><span class="rf-list-sub">${U.plural(lp.moves, 'move')}, about ${lp.mins} min</span></span>${l.mobility ? `<span class="check-done" aria-label="Done">${U.icon('check-circle')}</span>` : '<button type="button" class="rf-btn" data-size="sm" data-act="startMobility">Start</button>'}</div></li>
      </ul>
      ${aerobicLine(S, day)}
      ${trainToday(plan.next)}
    </div>`;
  }
  // [kinds] 1.16 (R4): the week's active minutes toward 150, in a week planned with the other kinds.
  function aerobicLine(S, day) {
    const K = GH.kinds;
    if (!K || !K.on(S, day)) return '';
    const a = K.aerobic(S, day);
    return `<p class="t-footnote rf-muted" data-key="aerobic">${U.esc(`This week: ${a.minutes} of ${a.goal} active minutes. ${B().seatedPlan(S.profile) ? 'Seated cardio' : 'Walks'}, intervals and tracked activity count, hard minutes twice.`)}</p>`;
  }
  // A rest day says when the next workout is, and a new person can start it today instead.
  function restCard(S, day, plan) {
    const next = plan.next;
    return `<div class="card light" data-key="main"><span class="rf-card-eyebrow">Rest day</span><h2 class="t-title-2">Recover</h2>
      <p class="t-callout rf-muted">${next ? `${doneOne(S) ? 'Next' : 'Your first workout'}: ${U.esc((next.title || B().templateTitle(next.units)).toLowerCase())} on ${U.esc(U.fmtDay(next.day))}.` : 'Nothing else planned this week.'}</p>
      ${trainToday(next)}</div>`;
  }
  // With arthritis, a flare swaps a workout day's session for gentle range of motion (src/access.js).
  function flareRow(S, day, plan) {
    if (!GH.access || !GH.access.flareOk(S.profile) || S.profile.workouts === false || S.active || !plan || plan.type !== 'workout') return '';
    const on = !!(S.feel[day] && S.feel[day].flare);
    return U.sw('Joints flaring today', on, 'data-on="feelFlare"', on ? 'Today\'s gentle range of motion still counts.' : 'Swaps today\'s workout for gentle range of motion.');
  }
  // How you feel: one row until it's opened (two taps then, three without last night's sleep), and
  // one row again once it's answered, with the answers. The flare switch stays in sight under it.
  const ENERGY = { low: 'Low energy', ok: 'OK energy', good: 'Good energy' }, SORE = { none: 'not sore', some: 'a little sore', very: 'very sore' };
  function feelCard(S, day, plan) {
    const f = S.feel[day] || {};
    const hasSleep = S.health.days[day] && S.health.days[day].sleepMin != null;
    const chip = S.sleepChip[day];
    const complete = f.energy && f.sore && (hasSleep || chip);
    const flare = flareRow(S, day, plan);
    if (U.route !== feelAt) feelOpen = null;
    if (feelOpen !== day) {
      const bits = [ENERGY[f.energy], SORE[f.sore]].filter(Boolean);
      if (!hasSleep && chip) bits.push(`${chip} h sleep`);
      const row = complete
        ? U.row({ cls: 'feel-done', icon: 'pulse', tone: 'rose', title: 'How you feel', sub: U.esc(bits.join(' · ')), act: 'feelEdit', chevron: true })
        : U.row({ icon: 'pulse', tone: 'rose', title: 'How do you feel today?', sub: S.profile.workouts !== false ? 'Two taps. It shapes today\'s workout.' : 'Two taps: energy and soreness.', act: 'feelEdit', chevron: true });
      return `<div class="td-feel" data-key="feel"><ul class="rf-list">${row}${flare}</ul></div>`;
    }
    return `<div class="card feel td-feel" data-key="feel">
      <p class="t-headline">How are you today?</p>
      <div class="feel-row"><span class="t-subhead">Energy</span>${U.seg('feelEnergy', [['low', 'Low'], ['ok', 'OK'], ['good', 'Good']], f.energy || '', 'Energy', ' data-on="feelEnergy"')}</div>
      <div class="feel-row"><span class="t-subhead">Soreness</span>${U.seg('feelSore', [['none', 'None'], ['some', 'Some'], ['very', 'Very']], f.sore || '', 'Soreness', ' data-on="feelSore"')}</div>
      ${hasSleep ? '' : `<div class="feel-row"><span class="t-subhead">Sleep</span>${U.seg('sleepChip', [['<5', '<5 h'], ['5-6', '5-6'], ['6-7', '6-7'], ['7-8', '7-8'], ['8+', '8+']], chip || '', 'Sleep last night', ' data-on="sleepChip"')}</div>`}
      ${flare ? `<ul class="rf-list feel-flare">${flare}</ul>` : ''}
      ${S.profile.workouts !== false ? `<p class="t-footnote rf-muted">Very sore${B().from17(S, day) ? '' : ' with low energy'}, or under 5 h of sleep: one less set per exercise today.</p>` : ''}
    </div>`;
  }
  // With workouts off, Today leads with the day's movement and last night's sleep.
  function dayCard(S, day) {
    const H = GH.health;
    const t = H.today(S, day);
    const goal = B().stepsGoal(S, day).goal;
    const steps = t.steps;
    const sl = t.sleepLast;
    const lines = [];
    lines.push(sl ? `Slept ${U.fmtMin(sl.value)}${sl.day !== day ? ' the night before' : ''}` : 'No sleep logged yet');
    if (t.activeMin) lines.push(`${t.activeMin} active min`);
    if (t.weightAvg7 != null) lines.push(`Weight ${U.fmtW(t.weightAvg7)} (7-day average)`); // (its "7-day" kept whole below)
    return `<div class="card day-card" data-key="main">
      <span class="rf-card-eyebrow">Today</span>
      <div class="day-row">
        ${U.ring(steps != null ? steps / goal : 0, 'Steps today', `<span class="fd-ring-n rf-num">${steps != null ? U.roll(U.num(steps)) : '–'}</span><span class="t-caption rf-muted">steps</span>`, 'md', steps != null && steps >= goal ? 'positive' : 'accent')}
        <div class="day-lines">
          <p class="t-headline">Goal ${U.num(goal)} steps</p>
          ${lines.map((l) => `<p class="t-footnote rf-muted">${U.nw(l)}</p>`).join('')}
        </div>
      </div>
      ${sl ? '' : '<div class="btn-row"><button type="button" class="rf-btn" data-size="sm" data-act="logSleep">Log sleep</button></div>'}
    </div>`;
  }
  // Protein, as a row: what's eaten of the goal, and the usual amount added in one tap. The row itself
  // opens Add protein (another amount, or taking the last one back).
  function proteinRow(S, day) {
    const pr = S.profile.protein || {};
    if (pr.track === false || (GH.food && GH.food.mode(S) === 'off')) return '';
    const goal = B().proteinGoal(S, day);
    const got = B().proteinToday(S, day);
    if (!goal) return U.row({ key: 'protein', icon: 'food', tone: 'green', title: 'Protein', sub: 'Add your weight for a daily protein goal', act: 'logWeight', chevron: true });
    const g = pr.quickG || 26;
    return `<li class="td-prot" data-key="protein"><button type="button" class="rf-list-row" data-act="addProtein" aria-label="Protein: ${got} of ${goal} g. Add another amount"><span class="rf-list-icon" data-tone="green">${U.icon('food')}</span><span class="rf-list-text"><span class="rf-list-title">Protein</span><span class="rf-list-sub rf-num">${U.roll(got)} of ${goal} g</span>${U.progress(got / goal, 'Protein today', got >= goal ? 'positive' : '')}</span></button><button type="button" class="rf-btn td-quick" data-variant="soft" data-size="sm" data-act="addQuick" aria-label="Add ${U.esc(pr.quickName || 'a shake')}, ${g} g">${U.icon('plus')}${g} g</button></li>`;
  }

  /* ---------------------------------------------------------------- 1.16: the other kinds */
  // One quiet card at most, in this order: a note from the first weeks' re-plan (src/kinds.js
  // review: what changed and why, never silently), the four questions offered to someone whose plan
  // is from before 1.16 (until answered or put off), then today's exercise snacks. (cal, plan: the
  // calendar and today's plan the screen has worked out already.)
  function kindsCard(S, day, cal, plan) {
    const K = GH.kinds;
    if (!K) return '';
    const note = K.notes(S).slice(-1)[0];
    if (note) {
      return `<div class="card" data-key="kinds"><span class="rf-card-eyebrow">Your plan changed</span>
        <p class="t-callout">${U.esc(note.text)}</p>
        <div class="btn-row"><button type="button" class="rf-btn" data-size="sm" data-act="kindsNoteSeen">Got it</button>${note.offer === 'easier' && U.act.tailorPlan ? '<button type="button" class="rf-btn" data-size="sm" data-variant="plain" data-act="tailorPlan">Make it easier</button>' : ''}</div></div>`;
    }
    if (K.offer(S) && !(S.seen && S.seen.kindsOffer)) {
      return `<div class="card" data-key="kinds"><span class="rf-card-eyebrow">New</span>
        <h2 class="t-headline">Walks, intervals, flows and more</h2>
        <p class="t-callout rf-muted">Four quick questions, and your plan can add the kinds of workout you'd enjoy from next Monday. Strength stays twice a week.</p>
        <div class="btn-row"><button type="button" class="rf-btn" data-size="sm" data-variant="tinted" data-act="kindsAsk">Answer</button><button type="button" class="rf-btn" data-size="sm" data-variant="plain" data-act="kindsLater">Not now</button></div></div>`;
    }
    const sn = K.snacks(S, day, { cal, plan });
    if (sn && sn.done < sn.max) {
      const next = sn.list[0];
      return `<ul class="rf-list" data-key="kinds">${U.row({ icon: 'bolt', tone: 'amber', title: sn.rescue ? 'Missed yesterday? A strength snack' : `Exercise snack ${sn.done + 1} of ${sn.max}`, sub: `${next.title}, about ${next.min} min${sn.effort === 'hard' ? ', hard for you' : ''}`, act: 'startSnack', arg: next.id, chevron: true })}</ul>`;
    }
    return '';
  }
  U.act.kindsNoteSeen = () => { const n = GH.kinds.notes(U.S).slice(-1)[0]; if (n) n.seen = true; U.commit(); U.haptic('tap'); };
  U.act.kindsAsk = () => { U.haptic('nav'); U.editAnswers('train'); };
  U.act.kindsLater = () => { U.S.seen = U.S.seen || {}; U.S.seen.kindsOffer = true; U.commit(); U.haptic('dismiss'); };
  U.act.startSnack = (el) => { const id = el && el.dataset ? el.dataset.arg : null; if (!id || !U.openSnack) return; U.haptic('start'); U.openSnack(id); };

  /* ---------------------------------------------------------------- the screen */
  // The streak, quiet on the date's line: a tap opens Progress, which has its card.
  // (1.17: with the full weeks in a row beside the days, which is the streak a plan is made of.)
  function streakChip(st) {
    const weeks = st.weekly > 0 ? U.plural(st.weekly, 'full week') : '';
    if (!(st.current > 0) && !weeks) return '';
    const say = [st.current > 0 ? `${st.current}-day streak` : '', weeks ? `${weeks} in a row` : ''].filter(Boolean).join(', ');
    return `<button type="button" class="td-streak" data-key="streak" data-act="openProgress" aria-label="${say}. Open Progress">${U.icon('flame', 'sm')}<span>${[st.current > 0 ? `${U.roll(st.current)}&nbsp;day streak` : '', weeks ? weeks.replace(/ /g, '&nbsp;') : ''].filter(Boolean).join(' · ')}</span>${U.icon('chevron-right', 'sm')}</button>`;
  }
  // Today's plan as the last render worked it out, for the floating button core.js asks for right
  // after it (each of those asks of the calendar works out the state's stamp again).
  let drawn = null;
  // What today holds to start, as its one main button says it: { act, label }, or null for nothing (a
  // rest day, all done, workouts off). Plan's day card and a widget's Start go by it too. o: the plan
  // and the session, where they're worked out already.
  U.todayStart = (S, day, o) => {
    if (S.active && S.active.day === day) return { act: 'resumeWorkout', label: 'Resume workout' };
    if (S.active || S.profile.workouts === false) return null;
    const plan = (o && o.plan) || B().todayPlan(S, day, B().calendar(S, day));
    if (plan.type === 'workout') {
      // (A flare day is one gentle flow, and the button says what it starts.)
      if (GH.access && GH.access.flareOn(S, day)) return { act: 'startWorkout', label: 'Start gentle session' };
      const s = (o && o.session) || B().buildSession(S, day, plan.tpl, { short: isShort(day) });
      return GH.tally.steadyWalk(s) ? { act: 'startWalk', label: 'Start walk' } : { act: 'startWorkout', label: 'Start workout' };
    }
    const l = plan.type === 'light' ? plan.light || {} : null;
    return !l ? null : !l.mobility ? { act: 'startMobility', label: 'Start mobility' } : !l.walk && !B().seatedPlan(S.profile) ? { act: 'startWalk', label: 'Start walk' } : null;
  };
  U.screens.today = {
    render(S, day) {
      const cal = B().calendar(S, day);
      const plan = B().todayPlan(S, day, cal);
      drawn = { S, day, plan, session: null };
      const week = cal.weeks[B().weekStart(day)];
      const workouts = S.profile.workouts !== false;
      const sub = [U.fmtDay(day)];
      if (week && workouts) sub.push(`week ${week.trainingWeek}`);
      // Today's session, built once for the workout card and the coach's row.
      const session = workouts && !S.active && plan.type === 'workout' ? B().buildSession(S, day, plan.tpl, { short: isShort(day), cal }) : null;
      drawn.session = session;
      let main;
      if (S.active) main = activeCard(S, day);
      else if (!workouts) main = dayCard(S, day);
      else if (plan.type === 'done') main = doneCard(S, plan.log);
      else if (plan.type === 'workout') main = workoutCard(S, day, plan, cal, session);
      else if (plan.type === 'light') main = lightCard(S, day, plan);
      else main = restCard(S, day, plan);
      // The insight's row ends the list. On the first frame after launch it's there only if it's
      // already worked out (the last launch the same day kept it); otherwise it's worked out once
      // that frame is drawn, a little at a time while the phone is idle, and comes in then.
      const ins = GH.insights ? GH.insights.top(S, day, 1, U.firstFrame || insightJob ? { ready: true } : null) : [];
      if (!ins) insightLater();
      const top = ins ? ins[0] || null : null;
      if (top && GH.insights.markShown) GH.insights.markShown(S, [top], day);
      const measure = GH.health && GH.health.measureDue(S, day);
      // Today's tip waits while the Getting started checklist is up: one thing at a time.
      const ck = U.checklist ? U.checklist(S, day) : '';
      // What else belongs to today, one row each: every row opens its own place.
      const rows = [
        workouts && U.coachRow ? U.coachRow(S, day, session, plan) : '',
        GH.food && GH.food.full(S) ? '' : proteinRow(S, day),
        U.actTodayCard ? U.actTodayCard(S, day, workouts ? plan : null) : '',
        measure ? U.row({ key: 'measure', icon: 'pin', tone: 'violet', title: 'Time to measure', sub: 'Waist and arms, once a month', act: 'logMeasure', chevron: true }) : '',
        top ? U.row({ key: 'insight', icon: top.icon, tone: top.tone === 'good' ? 'green' : top.tone === 'watch' ? 'amber' : top.tone === 'alert' ? 'rose' : 'sky', title: U.esc(top.title), sub: U.esc(top.evidence), act: 'goHealth', chevron: true }) : '',
      ].join('');
      return `${U.navbar('Today')}
        <h1 class="rf-large-title">${U.esc(greeting(S))}</h1>
        <p class="lt-sub t-callout rf-muted td-sub"><span>${U.esc(sub.join(' · '))}</span>${workouts ? streakChip(cal.streak) : ''}</p>
        <div class="section">
          ${!ck && U.tip ? U.tip('today') : ''}
          ${main}
          ${workouts && !S.active ? kindsCard(S, day, cal, plan) : ''}
          ${U.notifyCard ? U.notifyCard(S, day) : ''}
          ${U.updateCard ? U.updateCard(S, day) : ''}
          ${ck}
          ${GH.food && GH.food.full(S) && U.foodCard ? U.foodCard(S, day) : ''}
          ${feelCard(S, day, plan)}
          ${rows ? `<ul class="rf-list td-list" data-key="also">${rows}</ul>` : ''}
        </div>`;
    },
    // What render works out, ahead in an idle moment of its own before a background re-render (core.js
    // renderSoon), so that render only draws.
    warm(S, day) {
      const cal = B().calendar(S, day);
      const plan = B().todayPlan(S, day, cal);
      if (S.profile.workouts !== false && !S.active && plan.type === 'workout') B().buildSession(S, day, plan.tpl, { short: isShort(day), cal });
    },
    // The one floating button: what today starts (tinted glass). It keeps its glass across a change
    // of what it says (keyed by its place, U.floatKey in core.js), so Start workout becoming Resume
    // shape-shifts it to its new width (U.motion.shift). The choices around it are on the card:
    // Short on time on a workout not started, Cancel on one that's going.
    float(S, day) {
      // An outdoor activity recording in the background: the way back to it (src/ui/actlive.js).
      const act = U.actFloat ? U.actFloat(S, day) : '';
      if (act) return act;
      const d = drawn;
      drawn = null;
      const go = U.todayStart(S, day, d && d.S === S && d.day === day ? d : null);
      return go ? `<button type="button" class="rf-btn rf-glass btn-main" data-variant="tinted" data-size="lg"${U.floatKey('main')} data-act="${go.act}">${U.icon('play')}${go.label}</button>` : '';
    },
  };
  // (Until it's done, Today's renders leave the line out too, rather than working it all out at once.
  // A step stops once it's used a frame's worth of time: each piece of work in it is small.)
  let insightJob = 0;
  const idle = (fn) => (G.requestIdleCallback ? G.requestIdleCallback(fn, { timeout: 400 }) : setTimeout(fn, 30));
  function insightLater() {
    if (insightJob) return;
    const step = () => {
      const t0 = Date.now();
      if (U.S && GH.insights && !GH.insights.warm(U.S, U.today(), () => Date.now() - t0 < 16)) { insightJob = idle(step); return; }
      insightJob = 0;
      if (U.S && U.route.tab === 'today' && !U.route.view) U.renderSoon();
    };
    insightJob = idle(step);
  }

  // "Good morning" until noon, and so on; with a name when there is one.
  function greeting(S) {
    const h = new Date().getHours();
    const part = h < 4 ? 'Late night' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
    const name = (S.profile.name || '').trim().split(/\s+/)[0];
    return name ? `${part}, ${name}` : part;
  }

  /* ---------------------------------------------------------------- actions */
  U.act.goHealth = () => U.go('health', false, true); // answered in the next frame, as the tab bar is
  // Short on time: the card's chip (which plays its own toggle), or anything else that asks.
  const short = (quiet) => { const d = U.today(); if (isShort(d)) { shortDay = null; if (asked(d)) { B().unaskDay(U.S, d, 'minutes'); U.save(); } } else shortDay = d; if (!quiet) U.haptic(shortDay != null ? 'toggleOn' : 'toggleOff'); U.render(); };
  U.act.toggleShort = () => short();
  U.on.toggleShort = () => short(true);
  U.act.startWorkout = () => {
    const S = U.S;
    if (S.active) { U.haptic('go'); U.openPlayer(); return; } // (Plan's Start with one going: resumed)
    const day = U.today();
    const r = B().startWorkout(S, day, { short: isShort(day), now: Date.now() });
    if (r.error) { U.haptic('deny'); U.toast(r.error === 'done' ? 'Already done today' : 'Nothing left to train this week', 'neutral'); return; }
    shortDay = null;
    U.save(true);
    U.haptic('start');
    U.openPlayer();
  };
  U.act.trainToday = async () => {
    const ok = await U.confirm('Train today instead?', 'The next workout moves to today, and the rest of the week follows.', 'Train today');
    if (ok) U.act.startWorkout();
  };
  U.act.logWalk = () => { B().logLight(U.S, U.today(), 'walk', true); U.commit(); U.haptic('log'); U.toast(B().seatedPlan(U.S.profile) ? 'Seated cardio logged' : 'Walk logged', 'positive'); if (U.checklistCheck) U.checklistCheck(); };
  U.act.startMobility = () => { U.haptic('start'); U.openMobility(); };
  U.act.checkinStale = () => { if (U.openCheckin) { U.haptic('nav'); U.openCheckin(); } };
  // An unfinished workout from an earlier day, discarded: cancelled as Today's Cancel does it (its
  // haptic as Discard is tapped, and the card settling back).
  U.act.discardStale = async () => {
    if (!(await U.cancelDialog('Discard this workout?', 'Nothing from it is saved.', 'Discard', 'trash'))) return;
    B().cancelWorkout(U.S);
    U.save(true);
    U.todayCancelled();
  };
  // A workout cancelled from Today (src/ui/player.js): its buttons pinch away (a copy of them
  // dissolves where they were, Refract's dematerialize, sinking into the tab bar; the row hides at
  // once), the session card folds and settles back to not started (U.motion.collapse, with the
  // re-render as its change: what's after it glides), and today's buttons form again in their place.
  // With reduced motion each is a short fade. Resolves once the card has settled.
  U.todayCancelled = () => {
    const M = U.motion || {};
    const { floatEl } = U.els();
    if (!floatEl.hidden) {
      if (M.glassOut) M.glassOut(floatEl, { ms: 240 });
      U.morph(floatEl, '');
      floatEl.hidden = true;
    }
    const card = document.querySelector('#screen [data-key="main"]');
    const folded = card && M.collapse ? M.collapse(card, () => U.render()) : Promise.resolve(U.render());
    const calm = () => (M.settled ? Promise.race([M.settled(), new Promise((r) => setTimeout(r, 320))]) : null);
    return folded.then(calm);
  };
  U.act.feelEdit = () => { feelOpen = U.today(); feelAt = U.route; U.haptic('tap'); U.render(); };
  U.on.feelEnergy = (el, ev, v) => { GH.health.setFeel(U.S, U.today(), { energy: v }); U.save(); maybeClose(); };
  U.on.feelSore = (el, ev, v) => { GH.health.setFeel(U.S, U.today(), { sore: v }); U.save(); maybeClose(); };
  U.on.sleepChip = (el, ev, v) => { GH.health.setSleepChip(U.S, U.today(), v); U.save(); maybeClose(); };
  U.on.feelFlare = (el, ev, v) => {
    GH.health.setFeel(U.S, U.today(), { flare: !!v });
    U.save();
    setTimeout(() => U.render(), 200);
    U.toast(v ? 'A gentle day' : 'Back to today\'s workout', v ? 'neutral' : 'positive', v ? 'Seated range of motion for every joint. It counts for your streak.' : undefined);
  };
  function maybeClose() {
    const S = U.S, d = U.today();
    const f = S.feel[d] || {};
    const hasSleep = (S.health.days[d] && S.health.days[d].sleepMin != null) || S.sleepChip[d];
    const change = () => { U.render(); if (U.checklistCheck) U.checklistCheck(); };
    if (!(f.energy && f.sore && hasSleep)) { setTimeout(change, 0); return; }
    feelOpen = null;
    // All three answered. Once the thumb that moved has landed (half a second at most), the card
    // folds into its one row: the questions fade and shrink, the row fades in where they were, and
    // the list under it glides up.
    const card = document.querySelector('#screen [data-key="feel"]');
    const moving = card && U.controlSettled ? Array.from(card.querySelectorAll('.rf-segmented, .gh-chipseg, .rf-switch-track'), (el) => U.controlSettled(el)) : [];
    Promise.race([Promise.all(moving), new Promise((r) => setTimeout(r, 500))]).then(() => {
      const now = document.querySelector('#screen [data-key="feel"]');
      if (now && now === card && feelOpen == null && U.motion && U.motion.collapse) U.motion.collapse(now, change);
      else change();
    });
  }
  U.act.addQuick = () => {
    const S = U.S, d = U.today();
    B().addProtein(S, d, S.profile.protein.quickG || 26);
    U.commit();
    U.haptic('log');
    const goal = B().proteinGoal(S, d);
    // The goal reached: a milestone after the log's click.
    if (goal && B().proteinToday(S, d) >= goal && B().proteinToday(S, d) - (S.profile.protein.quickG || 26) < goal) { U.haptic('milestone'); U.toast('Protein goal hit', 'positive'); }
  };
  U.act.undoProtein = () => { B().undoProtein(U.S, U.today()); U.commit(); U.haptic('undo'); const t = U.topSheet(); if (t) t.close('ok'); };
  U.act.addProtein = () => {
    U.sheet({
      title: 'Add protein', size: 'fit',
      body: `<div class="sheet-pad"><div class="ob-center">${U.stepper('protG', 20, 1, 150, 'Grams of protein', '', 5)}</div><p class="t-footnote rf-muted">A palm of meat or fish is about 25 g, a cup of milk 8 g, an egg 6 g.</p>${B().proteinToday(U.S, U.today()) ? '<button type="button" class="rf-btn td-undo" data-variant="plain" data-act="undoProtein">Undo the last one</button>' : ''}</div>`,
      action: { label: 'Add', act: 'addProteinSave' },
    });
  };
  U.act.addProteinSave = () => {
    const v = parseInt(document.getElementById('protG').value, 10);
    if (v > 0) { B().addProtein(U.S, U.today(), v); U.commit(); U.haptic('log'); }
    const t = U.topSheet(); if (t) t.close('ok');
  };
  U.act.moveInfo = (el) => U.moveSheet(el.dataset.arg);
})(typeof window !== 'undefined' ? window : globalThis);
