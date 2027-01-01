/* What the coach can do from the chat (GH.coachActs): one list of actions, for the built-in coach,
 * the on-device model and Claude alike. Nothing here runs by itself: an action is proposed, checked
 * (check), shown as a card with what will change, and done (run) only when the person taps Confirm.
 * Then it can be taken back (undo).
 *
 *   shorter   today's workout at about N minutes (brain.askDay)
 *   easier    a set less on each exercise today (brain.askDay)
 *   move      one workout to another day of this week (brain.moveSession)
 *   swap      an exercise for another, in the workout under way (brain.swapItem) or in the plan
 *             (planReview.validate and apply, or Tailor leaving it out)
 *   start     today's workout, or the next one pulled forward
 *   protein   grams on today's counter
 *   log       a walk or other exercise done today or lately
 *   lighter   next week as a lighter week (coach.apply)
 *   tailor    anything Tailor my plan can change (GH.tailor)
 *
 * Who proposes: find() reads a request with rules; the on-device model writes one under GRAMMAR (only
 * when the rules found nothing and it is a request); Claude calls the tools in tools(). Whatever a model
 * writes is untrusted: fromModel() reads it into the same shape and check() holds it to what this
 * person can do, in the app's words. A card keeps what it was asked (kind, args, the day it was for), so
 * it's checked again when it's tapped, however much later. One that can't be done says why.
 *
 * What a card says stays on the phone: its lines and reasons can name what the plan works around. What
 * Claude is told afterwards (said) is only what Claude itself asked for, and whether it was done.
 */
(function (G) {
  'use strict';
  const GH = G.GH || (G.GH = {});
  const B = () => GH.brain;
  const M = () => GH.moves;
  const H = () => GH.health;
  const T = () => GH.tailor;
  const WK = () => GH.coachWeek;
  const QA = () => GH.coachAsk;
  const W = () => GH.coachWords;

  const KINDS = ['shorter', 'easier', 'move', 'swap', 'start', 'protein', 'log', 'lighter', 'tailor'];
  const MOST = { protein: 150, minutes: 300 }; // what Today's and Health's own sheets take
  const WD = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const list = (a) => WK().list(a);
  const low = (s) => WK().low(s);
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const copy = (x) => JSON.parse(JSON.stringify(x));
  const mins = (n) => `${n} ${n === 1 ? 'minute' : 'minutes'}`;

  // What an activity is called in the log, from how people say it. (The names Health's own sheet and
  // Health Connect use where there is one.)
  const ACTIVITY = [
    ['walk', /\b(walk(?:ed|ing)?|stroll(?:ed)?)\b/, 'walk'], ['run', /\b(run|ran|running|jog(?:ged|ging)?|5 k|10 k|parkrun)\b/, 'run'], ['cycling', /\b(bik(?:e|ed|ing)|cycl(?:e|ed|ing)|(?:bike )?ride|rode|spin(?:ning)?)\b/, 'ride'],
    ['hike', /\b(hik(?:e|ed|ing))\b/, 'hike'], ['swim', /\b(swim|swam|swimming|laps)\b/, 'swim'], ['yoga', /\byoga\b/, 'yoga session'], ['pilates', /\bpilates\b/, 'Pilates session'], ['rowing', /\b(rowed|rowing|rower)\b/, 'row'],
    ['tennis', /\b(tennis|squash|badminton|padel|pickleball)\b/, 'tennis'], ['soccer', /\b(soccer|football|futsal)\b/, 'football'], ['basketball', /\bbasketball\b/, 'basketball'], ['golf', /\bgolf\b/, 'golf'], ['dancing', /\b(danc(?:e|ed|ing)|zumba)\b/, 'dance session'],
    ['climbing', /\b(climb(?:ed|ing)?|bouldering)\b/, 'climb'], ['skiing', /\b(ski(?:ed|ing)?|snowboard(?:ed|ing)?)\b/, 'ski'], ['elliptical', /\b(elliptical|cross trainer)\b/, 'elliptical session'], ['boxing', /\b(boxing|boxed|kickboxing|martial arts|karate|judo|bjj)\b/, 'boxing session'], ['stretching', /\b(stretched|stretching)\b/, 'stretch'],
    ['sport', /\b(sports?|game|match)\b/, 'game'], ['gym', /\b(gym|lifting|lifted|weights|workout|worked out|work out|session|class|crossfit|exercised|exercise)\b/, 'workout'],
  ];
  const activityOf = (t) => ACTIVITY.find(([, re]) => re.test(t)) || null;
  // ("60 minutes of cycling".)
  const DOING = { walk: 'walking', run: 'running', ride: 'cycling', hike: 'hiking', swim: 'swimming', row: 'rowing', climb: 'climbing', ski: 'skiing', stretch: 'stretching', 'dance session': 'dancing', workout: 'exercise', game: 'sport' };
  const nameOf = (id) => { const a = ACTIVITY.find((x) => x[0] === id); return a ? a[2] : id; };

  /* ================================================================== days */
  // A day someone names, as a day number: 'today', 'tomorrow', a weekday (this week's, or, once it's
  // past, next week's). back: one that's over ("on Monday", said on Thursday).
  const WDS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
  function dayOf(now, x, back) {
    if (Number.isInteger(x)) return x;
    const w = String(x == null ? '' : x).toLowerCase();
    if (/^(today|tonight)/.test(w)) return now;
    if (/^tomorrow/.test(w)) return now + 1;
    if (/^yesterday/.test(w)) return now - 1;
    const i = WDS.indexOf(w.slice(0, 3));
    if (i < 0) return null;
    const d = B().weekStart(now) + i;
    return back ? (d > now ? d - 7 : d) : d < now ? d + 7 : d;
  }
  const DAY = '(?:today|tonight|tomorrow|(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|thur|fri|satur|sun)(?:day)?|sat)';
  const DAY_RE = new RegExp(`\\b(${DAY})s?\\b`, 'g');
  const daysIn = (now, t) => [...t.matchAll(DAY_RE)].map((m) => ({ d: dayOf(now, m[1]), at: m.index, len: m[0].length, w: m[1] })).filter((x) => x.d != null);
  // The days left this week with nothing planned on them (where a workout could go).
  const freeDays = (S, day) => { const w = WK().week(S, day); return w ? w.free.filter((d) => d >= day) : []; };

  /* ================================================================== checking */
  const off = (S) => S.profile.workouts === false;
  const ownPlan = (S, day) => !!(GH.customPlan && GH.customPlan.inForce(S, day));
  const nope = (kind, args, why, x) => Object.assign({ kind, args: args || {}, ok: false, why }, x);
  const line = (icon, text, sub, tone) => Object.assign({ icon, text, tone: tone || 'accent' }, sub ? { sub } : {});
  // A session in a line: "push-up 3 sets, dumbbell curl 2 sets".
  const movesOf = (s) => (s.items || []).filter((it) => !it.skill);
  const setsOf = (s) => (s.kind ? (s.order || []).length : (s.items || []).reduce((a, it) => a + it.sets, 0));
  const todays = (S, day) => { const p = B().todayPlan(S, day); return p.type === 'workout' ? { plan: p, session: B().buildSession(S, day, p.tpl, {}) } : { plan: p, session: null }; };
  // Why today's workout can't be changed, or null when it can.
  function shut(S, day) {
    if (off(S)) return 'Workouts are turned off. Turn them on in Settings first.';
    if (S.active) return S.active.day === day ? 'Your workout is already under way. Finish now, in its menu, ends it early and keeps what you did.' : 'There\'s an unfinished workout from an earlier day. Check in or discard it on Today first.';
    const p = B().todayPlan(S, day);
    if (p.type === 'done') return 'Today\'s workout is already done, so there\'s nothing left to change.';
    if (p.type !== 'workout') { const n = WK().week(S, day); return `Today is ${p.type === 'rest' ? 'a rest day' : 'a light day'}, so there\'s no workout to change.${n && n.next ? ` The next one is ${WK().when(day, n.next.day)}.` : ''}`; }
    return null;
  }

  const CHECK = {
    shorter(S, day, a) {
      const no = shut(S, day);
      if (no) return nope('shorter', a, no);
      const { session: now } = todays(S, day);
      let m = Number(a.minutes) > 0 ? Math.round(Number(a.minutes)) : null;
      if (m != null && m < 5) return nope('shorter', a, 'Under 5 minutes there\'s no time for a workout. An exercise snack or a walk still counts for something.');
      if (m == null) m = Math.max(8, Math.min(15, now.estimateMin - 8));
      m = Math.max(8, Math.min(60, m));
      const was = B().askedOf(S, day);
      if (was && was.minutes === m) return nope('shorter', { minutes: m }, `Today is already set to about ${mins(m)}.`);
      if (m >= now.estimateMin) return nope('shorter', { minutes: m }, `Today's workout is already about ${mins(now.estimateMin)}, so it fits.`);
      const then = preview(S, (S2) => { B().unaskDay(S2, day, 'minutes'); B().askDay(S2, day, { minutes: m }); return todays(S2, day).session; });
      const names = [...new Set(movesOf(then).map((it) => WK().move(it.name)))];
      return {
        kind: 'shorter', args: { minutes: m }, ok: true, title: 'Shorten today\'s workout', yes: 'Shorten it',
        say: `I can cut today to about **${mins(then.estimateMin)}**: ${list(names.slice(0, 4))}.`,
        lines: [line('clock', `About ${then.estimateMin} min instead of ${now.estimateMin}`, `${setsOf(then)} sets instead of ${setsOf(now)}`), line('calendar', 'Today only', 'The rest of your week stays as it is', 'neutral')],
      };
    },
    easier(S, day, a) {
      const no = shut(S, day);
      if (no) return nope('easier', a, no);
      const { session: now } = todays(S, day);
      if (now.flare) return nope('easier', a, 'Today is already a gentle session.');
      if (now.kind) return nope('easier', a, `Today is ${low(now.title)}, which you take at your own pace. I can make it shorter instead.`, { or: { kind: 'shorter' } });
      if (now.readiness && now.readiness.minus) return nope('easier', a, `Today is already lighter: one set less on each exercise. ${((now.readiness.reasons || [])[0] || {}).text || ''}`.trim());
      const then = preview(S, (S2) => { B().askDay(S2, day, { easier: true }); return todays(S2, day).session; });
      if (setsOf(then) >= setsOf(now)) return nope('easier', a, 'Today is already down to one set of each exercise. I can make it shorter instead.', { or: { kind: 'shorter' } });
      return {
        kind: 'easier', args: {}, ok: true, title: 'Make today easier', yes: 'Make it easier',
        say: `I can take a set off each exercise today: **${setsOf(now)} sets become ${setsOf(then)}**. Same exercises, same weights.`,
        lines: [line('leaf', 'One set less on each exercise', `${setsOf(then)} sets instead of ${setsOf(now)}`, 'positive'), line('calendar', 'Today only', 'The rest of your week stays as it is', 'neutral')],
      };
    },
    move(S, day, a) {
      if (off(S)) return nope('move', a, 'Workouts are turned off. Turn them on in Settings first.');
      const b = B(), from = dayOf(day, a.from), to = dayOf(day, a.to);
      if (from == null) return nope('move', a, 'Which workout? Say its day, like "move Thursday to Saturday".');
      const args = { from, to };
      const ws = b.weekStart(day);
      const name = (d) => WK().when(day, d).replace(/^on /, '');
      if (S.active && S.active.day === from) return nope('move', args, 'That workout is already under way.');
      if (from < day) return nope('move', args, `${cap(name(from))} has passed. Your plan already moved what you missed to the next free day.`);
      if (b.weekStart(from) !== ws) return nope('move', args, 'I can move workouts within this week. Next week\'s open up on Monday. To change your training days for good, say which days you want.');
      const e = WK().day(S, day, from);
      if (!e || e.kind !== 'workout') return nope('move', args, e && e.kind === 'done' ? `${cap(name(from))}'s workout is already done.` : `There's no workout ${WK().when(day, from)} to move.`);
      const free = freeDays(S, day).filter((d) => d !== from);
      const other = free.length ? ` Free this week: ${list(free.map(name))}.` : ' There\'s no free day left this week. If you skip it, your plan moves on by itself and nothing doubles up.';
      if (to == null) return nope('move', args, `Which day should it go to?${other}`, { need: { kind: 'move', from } });
      if (to === from) return nope('move', args, `It's already ${WK().when(day, to)}.`);
      if (b.weekStart(to) !== ws) return nope('move', args, `I can only move it within this week.${other}`);
      if (to < day) return nope('move', args, `${cap(name(to))} has passed.${other}`);
      if (!free.includes(to)) return nope('move', args, `${cap(name(to))} already has a workout.${other}`, free.length && to > from ? { or: { kind: 'move', from, to: free.find((d) => d > from) || free[0] } } : null);
      return {
        kind: 'move', args, ok: true, title: 'Move a workout', yes: `Move to ${name(to)}`,
        say: `I can move **${low(e.title)}** from ${name(from)} to ${name(to)}.`,
        lines: [line('calendar', `${e.title}: ${name(from)} to ${name(to)}`, 'This week only')].concat(e.own ? [] : [line('leaf', `${cap(name(from))} becomes a ${S.profile.lightDays === false ? 'rest' : 'light'} day`, '', 'neutral')]),
      };
    },
    swap(S, day, a) {
      if (off(S)) return nope('swap', a, 'Workouts are turned off. Turn them on in Settings first.');
      return swapCheck(S, day, a);
    },
    start(S, day) {
      if (off(S)) return nope('start', {}, 'Workouts are turned off. Turn them on in Settings first.');
      if (S.active && S.active.day === day) return { kind: 'start', args: {}, ok: true, title: 'Carry on with your workout', yes: 'Carry on', say: 'You\'re part way through. Pick up where you left off.', lines: [line('dumbbell', S.active.session.title, 'Everything you\'ve done is kept')] };
      if (S.active) return nope('start', {}, 'There\'s an unfinished workout from an earlier day. Check in or discard it on Today first.');
      const p = B().todayPlan(S, day);
      const n = WK().week(S, day);
      if (p.type === 'done') return nope('start', {}, `Today's workout is already done. ${n && n.next ? `Next is ${low(n.next.title)} ${WK().when(day, n.next.day)}. ` : ''}If you want to move, ${GH.brain.seatedPlan(S.profile) ? 'some easy seated cardio' : 'an easy walk'} is the best extra.`);
      if (p.type !== 'workout' && !p.next) return nope('start', {}, `There's nothing left to train this week.${n && n.next ? ` The next workout is ${low(n.next.title)} ${WK().when(day, n.next.day)}.` : ''}`);
      if (p.type !== 'workout') {
        const x = WK().day(S, day, p.next.day);
        return { kind: 'start', args: {}, ok: true, title: 'Train today instead', yes: 'Start it today', say: `Today has no workout, but you can do ${WK().when(day, p.next.day).replace(/^on /, '')}'s now: **${low(x.title)}**, about ${mins(x.minutes)}.`, lines: [line('dumbbell', x.title, `Moves from ${WK().when(day, p.next.day).replace(/^on /, '')} to today`), line('calendar', 'The rest of the week follows', '', 'neutral')] };
      }
      const s = B().buildSession(S, day, p.tpl, {});
      return { kind: 'start', args: {}, ok: true, title: 'Start today\'s workout', yes: 'Start', say: `**${s.title}**, about ${mins(s.estimateMin)}. Ready when you are.`, lines: [line('dumbbell', s.title, `${movesOf(s).length} exercises, about ${s.estimateMin} min`)] };
    },
    protein(S, day, a) {
      const p = S.profile, g = Math.round(Number(a.grams));
      if (p.protein && p.protein.track === false) return nope('protein', a, 'Protein tracking is off. Turn it on in Settings, under What you track.');
      if (!(g > 0)) return nope('protein', a, 'How many grams? A palm of meat or fish is about 25, an egg 6.', { need: { kind: 'protein' } });
      if (g > MOST.protein) return nope('protein', { grams: g }, `${g} g at once doesn't sound right: the most I can add in one go is ${MOST.protein} g.`);
      const b = B(), got = b.proteinToday(S, day), goal = b.proteinGoal(S, day);
      return {
        kind: 'protein', args: { grams: g }, ok: true, title: `Add ${g} g of protein`, yes: `Add ${g} g`,
        say: goal ? (got + g >= goal ? `That gets you to **${got + g} g** today, past your ${goal} g goal.` : `That puts you at **${got + g} of ${goal} g** today.`) : `That puts you at **${got + g} g** today.`,
        lines: [line('food', `${got} g becomes ${got + g} g today`, goal ? `Goal ${goal} g` : '')],
      };
    },
    log(S, day, a) {
      const b = B();
      const id = (ACTIVITY.find((x) => x[0] === a.activity) || activityOf(` ${String(a.activity || '').toLowerCase()} `) || [null])[0] || (a.activity ? String(a.activity).toLowerCase().replace(/[^a-z ]/g, '').trim().slice(0, 30) : null);
      const ago = Number.isInteger(a.ago) && a.ago >= 0 && a.ago <= 6 ? a.ago : 0;
      const on = day - ago, when = ago === 0 ? 'today' : ago === 1 ? 'yesterday' : `on ${WD[b.weekday(on)]}`;
      let m = Number(a.minutes) > 0 ? Math.round(Number(a.minutes)) : null;
      const args = Object.assign({ activity: id, minutes: m }, ago ? { ago } : null);
      const plan = ago === 0 && !off(S) ? b.todayPlan(S, day) : null;
      const light = plan && (plan.type === 'light' || plan.type === 'rest') ? plan.light || {} : null;
      if (id === 'walk' && m == null && plan && plan.type === 'light' && !light.walk) { m = b.lightPlan ? b.lightPlan(S, day).walkMin : b.programFor(S.profile).walkMin; args.planned = true; args.minutes = m || 20; m = args.minutes; }
      if (m == null) return nope('log', args, `How long was it? Tell me the minutes, like "45 minutes"${id && id !== 'gym' ? '' : ', and what you did'}.`, { need: { kind: 'log', activity: id, ago } });
      if (m > MOST.minutes) return nope('log', args, `${m} minutes is more than I can log at once (${MOST.minutes} at most).`);
      const walkDay = plan && plan.type === 'workout' && GH.kinds && GH.kinds.owns(plan.tpl) && id === 'walk' && m >= 10 ? b.buildSession(S, day, plan.tpl, {}) : null;
      const ticks = walkDay && walkDay.kind === 'walk' && m >= Math.min(10, walkDay.estimateMin) ? 'session' : id === 'walk' && m >= 10 && plan && plan.type === 'light' && !light.walk ? 'light' : null;
      const label = nameOf(id);
      return {
        kind: 'log', args, ok: true, title: `Log a ${label}`, yes: 'Log it',
        say: args.planned ? `Nice. I can tick off today's walk.` : `I can log **${m} minutes** of ${DOING[label] || label.replace(/ session$/, '')} ${when}.`,
        lines: [line(id === 'walk' ? 'navigate' : 'bolt', `${cap(label)}, ${m} min`, cap(when))]
          .concat(ticks === 'light' ? [line('check-circle', 'Ticks today\'s walk', 'The mobility flow is still there to do', 'positive')] : ticks === 'session' ? [line('check-circle', 'Counts as today\'s session', '', 'positive')] : id === 'gym' && plan && plan.type === 'workout' ? [line('info', 'Goes in as other exercise', 'Today\'s planned workout stays to do', 'neutral')] : m >= 45 && ago <= 1 && id !== 'walk' ? [line('info', 'Easier on your legs for a day', 'After 45 minutes or more, the next workout has no finisher', 'neutral')] : []),
      };
    },
    lighter(S, day) {
      if (off(S)) return nope('lighter', {}, 'Workouts are turned off. Turn them on in Settings first.');
      const w = WK().week(S, day);
      if (!GH.coach.validAction(S, { kind: 'deload' }, day)) return nope('lighter', {}, 'Next week is already set to be a lighter one.');
      return {
        kind: 'lighter', args: {}, ok: true, title: 'A lighter week next week', yes: 'Plan it',
        say: `I can make next week a lighter one: about **40% fewer sets**, then back to normal.${w && w.phase && w.phase.deload ? ' This week already is one, so that would be two in a row.' : ''}`,
        lines: [line('moon', 'About 40% fewer sets next week', 'Same exercises and days'), line('refresh', 'Full weeks again after it', 'A lighter week doesn\'t cost you muscle', 'neutral')],
      };
    },
    tailor(S, day, a) {
      const t = T().valid(S, a);
      // What's about today is its own card (find and fromModel split it off first).
      t.today = null;
      const own = ownPlan(S, day);
      // (A plan of their own keeps its days and exercises: only the body and the kit still reach it.)
      if (own) for (const k of ['focus', 'muscles', 'goals', 'likes']) t[k] = [];
      if (own) for (const k of ['minutes', 'days', 'weekdays', 'gentle', 'harder', 'breath', 'blocker', 'sure']) t[k] = null;
      const args = slim(t);
      if (off(S)) return nope('tailor', args, 'Workouts are turned off. Turn them on in Settings first.');
      if (T().empty(t)) return nope('tailor', args, own ? 'You\'re following your own plan, so its days and exercises are yours to change: Plan, then Your plans.' : 'Your plan already does that.');
      const { lines } = T().plan(S, t);
      if (!lines.length || lines.every((l) => l.icon === 'check-circle')) return nope('tailor', args, lines.length ? `${lines[0].text}.${lines[0].sub && !/^Nothing/.test(lines[0].sub) ? ` ${lines[0].sub}.` : ''}` : 'Your plan already does that.');
      const main = lines.filter((l) => l.icon !== 'minus');
      // (New days start next week once this one is under way: brain.scheduleSettings.)
      const from = (t.days || t.weekdays) && day > B().weekStart(day) ? 'next week' : 'your next workout';
      const pain = t.avoid_joints.length;
      return {
        kind: 'tailor', args, ok: true, title: pain && main.length === 1 ? 'Rest that joint' : 'Change your plan', yes: 'Change it',
        say: pain && main.length === 1 ? `I can rest your ${list(t.avoid_joints)} for two weeks: the moves that load ${pain > 1 ? 'them' : 'it'} come out, and it goes easy after that.` : `${main.length === 1 ? 'Here\'s the change' : 'Here\'s what would change'}, from ${from}: ${list(main.slice(0, 3).map((l) => `**${low(l.text)}**`))}.`,
        lines: lines.map((l) => ({ icon: l.icon, text: l.text, sub: l.sub, tone: l.tone })),
      };
    },
  };
  // A proposal without what it leaves alone (kept in the chat, and compared).
  const slim = (t) => Object.fromEntries(Object.entries(t).filter(([k, v]) => k !== 'note' && v != null && !(Array.isArray(v) && !v.length)));
  // Something worked out on a copy of the state, which is then thrown away.
  function preview(S, f) { const c = Object.assign({}, S, { planCache: null }); return f(typeof structuredClone === 'function' ? structuredClone(c) : copy(c)); }

  // { kind, args, ok: true, title, yes (the button), say (the coach's line above it), lines: [{ icon,
  // text, sub, tone }] }, or { kind, args, ok: false, why, or? (something close that can be done),
  // need? (what to ask for) }. raw: { kind, ...args }, a model's or find()'s.
  function check(S, day, raw) {
    const r = raw && typeof raw === 'object' ? raw : {};
    const f = Object.prototype.hasOwnProperty.call(CHECK, r.kind) ? CHECK[r.kind] : null;
    if (!f) return nope(String(r.kind || 'none'), {}, 'That\'s not something I can change from here.');
    const args = Object.assign({}, r); delete args.kind;
    let c;
    try { c = f(S, day, args); } catch (e) { c = nope(r.kind, args, 'I couldn\'t work that one out. Try it from the Plan tab.'); }
    return Object.assign(c, { day });
  }

  /* ================================================================== swapping an exercise */
  // The plan's exercises this week and next: [{ it, day }], the soonest first.
  function planned(S, day) {
    const w = WK().week(S, day);
    return w ? [].concat(...w.left.concat(w.nextWeek).map((x) => (x.session ? x.session.items.map((it) => ({ it, day: x.day, session: x.session })) : []))) : [];
  }
  const moveName = (id) => low((M().MOVES[id] || {}).name || id);
  function swapCheck(S, day, a) {
    const ids = (x) => (x == null ? [] : Object.prototype.hasOwnProperty.call(M().MOVES, x) ? [x] : QA().movesIn(String(x)));
    const from = ids(a.from), want = ids(a.to);
    const args = { from: from[0] || null, to: want[0] || null };
    if (!from.length) return nope('swap', args, 'Which exercise? Name it as your plan does, like "swap the split squat".');
    // In the workout under way: as its own Swap does.
    const A = S.active;
    if (A && A.session) {
      const it = A.session.items.find((x) => from.includes(x.moveId) && A.steps.slice(A.idx).some((s) => s.item === x));
      if (it) {
        const opts = B().swapOptions(S, it, day);
        const to = opts.find((o) => want.includes(o.id)) || opts[0];
        if (!to) return nope('swap', args, `There's nothing to swap ${moveName(it.moveId)} for with your kit and joints. You can skip it in the workout's menu.`);
        return { kind: 'swap', args: { from: it.moveId, to: to.id }, ok: true, title: 'Swap an exercise', yes: 'Swap it', say: `I can swap **${moveName(it.moveId)}** for ${moveName(to.id)} in the workout you're doing.`, lines: [line('shuffle', `${to.name} instead of ${moveName(it.moveId)}`, 'This workout only')] };
      }
    }
    const all = planned(S, day);
    const mine = all.filter((x) => from.includes(x.it.moveId));
    const said = a.from && !M().MOVES[a.from] ? String(a.from).trim() : moveName(from[0]);
    if (!mine.length) return nope('swap', args, `${cap(plural(said))} aren't in your plan this week or next, so there's nothing to swap.`);
    const x = mine[0], id = x.it.moveId;
    args.from = id;
    if (x.session.custom) return nope('swap', args, `${cap(moveName(id))} is in your own plan, so you swap it there: Plan, then Your plans.`);
    const wantThis = want.filter((w) => w !== id);
    if (want.length && !wantThis.length) return nope('swap', args, `${cap(moveName(id))} is the one you have now.`);
    // (A joint on a break, the kit, the body's rules: what the plan may use here.)
    const b = B(), avoid = b.filtersFor(S, x.day).avoidJoints || [];
    const open = (fam, pick) => b.rungs(S, fam, x.day, { place: x.session.place || 'home' }).filter((m) => m !== id && M().MOVES[m] && !(M().MOVES[m].joints || []).some((j) => avoid.includes(j)) && (!pick || pick.includes(m)));
    const fam = x.it.fam, R = GH.planReview;
    let tried = null;
    if (!x.session.kind && fam && R && R.validate && M().LADDERS[fam]) {
      const rungs = M().LADDERS[fam].rungs, base = Object.keys(M().ONE_ARM15 || {}).find((k) => M().ONE_ARM15[k] === id) || id, at = Math.max(0, rungs.indexOf(base));
      const near = (l) => l.filter((m) => m !== base).sort((p, q) => Math.abs(rungs.indexOf(p) - at) - Math.abs(rungs.indexOf(q) - at));
      // (Something else, to someone who wants it gone: another version of the same one comes last.)
      const word = (m) => M().MOVES[m].name.split(',')[0], other = (l) => l.filter((m) => word(m) !== word(id)).concat(l.filter((m) => word(m) === word(id)));
      const opts = want.length ? near(open(fam, want)) : other(near(open(fam)));
      for (const to of opts.slice(0, 3)) {
        const v = R.validate(S, { suggestions: [{ kind: 'swap_move', family: fam, move: to }], note: '' }, day, { given: null });
        if (v.items.length) {
          const diff = v.items[0].diff.filter((l) => /:/.test(l)).slice(0, 2);
          return { kind: 'swap', args: { from: id, to, change: v.items[0].change }, ok: true, title: 'Swap an exercise', yes: 'Swap it', say: `I can swap **${moveName(id)}** for ${moveName(to)}, from your next workout.`, lines: [line('shuffle', `${M().MOVES[to].name} instead of ${moveName(id)}`, M().LADDERS[fam].name)].concat(diff.length && !/instead|now uses/i.test(diff[0]) ? diff.map((l) => line('info', l.replace(/\.$/, ''), '', 'neutral')) : []) };
        }
        tried = tried || (v.rejected[0] && v.rejected[0].reason);
      }
      if (want.length) {
        const can = near(open(fam)).filter((m) => M().MOVES[m].name.split(',')[0] !== M().MOVES[id].name.split(',')[0]).slice(0, 3).map(moveName); // (not another version of the one they're dropping)
        return nope('swap', args, `${cap(moveName(want[0]))} can't take its place${tried ? `: ${low(tried).replace(/\.$/, '')}` : ' with your kit and joints, or works other muscles'}.${can.length ? ` These can: ${list(can)}.` : ''}`, can.length ? { or: { kind: 'swap', from: args.from, to: null } } : null);
      }
    }
    // No one exercise to name: left out, and the plan puts something for the same muscles in its place.
    const t = T().valid(S, Object.assign(T().blank(), { avoid_moves: [id] }));
    if (T().empty(t)) return nope('swap', args, tried || 'There\'s nothing to swap it for with your kit and joints.');
    return { kind: 'swap', args: { from: id, to: null }, ok: true, title: 'Leave an exercise out', yes: 'Leave it out', say: `I can leave **${moveName(id)}** out of your plan. Something for the same muscles takes its place.`, lines: [line('x-circle', `Leaves out ${moveName(id)}`, 'Something similar takes its place')] };
  }
  const plural = (s) => (/s$/.test(s) ? s : /(?:ch|sh|x)$/.test(s) ? `${s}es` : `${s}s`);

  /* ================================================================== doing it, and taking it back */
  // Does what a card says, checked again as things are now. { ok: true, done (what to say), undo (what
  // undo() takes, plain data kept with the card; null: it can't be taken back), open ('player': show the
  // workout) } or { ok: false, why }. What's done is written to S; the caller saves and redraws.
  function run(S, day, card) {
    if (card.day !== day && !['lighter', 'tailor', 'swap'].includes(card.kind)) return { ok: false, why: 'That was for an earlier day. Ask me again for today.' };
    const c = check(S, day, Object.assign({ kind: card.kind }, card.args));
    if (!c.ok) return { ok: false, why: c.why };
    const b = B(), a = c.args;
    switch (card.kind) {
      case 'shorter': { b.unaskDay(S, day, 'minutes'); const e = b.askDay(S, day, { minutes: a.minutes }); return { ok: true, done: `Today is about ${mins(todays(S, day).session.estimateMin)} now.`, undo: { at: e.at, key: 'minutes' } }; }
      case 'easier': { const e = b.askDay(S, day, { easier: true }); return { ok: true, done: 'Today has a set less on each exercise.', undo: { at: e.at, key: 'easier' } }; }
      case 'move': {
        if (!b.moveSession(S, a.from, a.to, day)) return { ok: false, why: 'I couldn\'t move it there.' };
        return { ok: true, done: `Moved to ${WK().when(day, a.to).replace(/^on /, '')}.`, undo: { from: a.from, to: a.to } };
      }
      case 'swap': {
        const A = S.active;
        const it = A && A.session && A.session.items.find((x) => x.moveId === a.from && A.steps.slice(A.idx).some((s) => s.item === x));
        if (it) { b.swapItem(S, it, a.to); return { ok: true, done: `Swapped to ${moveName(a.to)}.`, undo: { active: A.startedAt, uid: it.uid, back: a.from } }; }
        if (a.to) {
          const r = GH.planReview.apply(S, [{ title: `${M().MOVES[a.to].name} instead of ${moveName(a.from)}`, change: a.change }], day, { engine: 'you', source: 'chat' });
          if (!r.applied.length) return { ok: false, why: (r.skipped[0] || {}).reason || 'Your plan can\'t take that swap.' };
          return { ok: true, done: `${M().MOVES[a.to].name} takes its place from your next workout.`, undo: { review: GH.planReview.last(S).at } };
        }
        if (!T().apply(S, day, T().valid(S, Object.assign(T().blank(), { avoid_moves: [a.from] })))) return { ok: false, why: 'Your plan can\'t take that swap.' };
        return { ok: true, done: 'It\'s out of your plan from your next workout.', undo: { tailor: T().last(S).at } };
      }
      case 'start': {
        if (S.active) return { ok: true, done: 'Carrying on.', undo: null, open: 'player' };
        const r = b.startWorkout(S, day, { now: Date.now() });
        if (r.error) return { ok: false, why: 'There\'s nothing to start right now.' };
        return { ok: true, done: 'Started.', undo: { start: S.active.startedAt }, open: 'player' };
      }
      case 'protein': { b.addProtein(S, day, a.grams); return { ok: true, done: `Added. ${b.proteinToday(S, day)} g today.`, undo: { grams: a.grams, day } }; }
      case 'log': return doLog(S, day, a);
      case 'lighter': {
        const r = GH.coach.apply(S, { id: `chat-deload-${b.weekStart(day)}`, action: { kind: 'deload' } }, day);
        return r ? { ok: true, done: 'Next week is a lighter one.', undo: { deload: day } } : { ok: false, why: 'Next week is already set to be a lighter one.' };
      }
      case 'tailor': {
        const lines = T().apply(S, day, T().valid(S, Object.assign(T().blank(), a)));
        if (!lines) return { ok: false, why: 'Your plan already does that.' };
        return { ok: true, done: a.days || a.weekdays ? 'Done. New days start next week once this one is under way.' : 'Done, from your next workout.', undo: { tailor: T().last(S).at } };
      }
      default: return { ok: false, why: 'That\'s not something I can change from here.' };
    }
  }
  function doLog(S, day, a) {
    const b = B(), on = day - (a.ago || 0), plan = a.ago ? null : b.todayPlan(S, day);
    // The day's planned walk (a light day's, or a walk session), as Today and a tracked walk tick it.
    if (a.activity === 'walk' && plan && GH.kinds && plan.type === 'workout' && GH.kinds.owns(plan.tpl)) {
      const e = GH.kinds.logWalk(S, day, a.minutes, 'chat');
      if (e) return { ok: true, done: 'Logged. That\'s today\'s session done.', undo: { walkSession: day } };
    }
    const tick = a.activity === 'walk' && a.minutes >= 10 && plan && plan.type === 'light' && !(plan.light || {}).walk;
    if (tick) b.logLight(S, day, 'walk', 'manual-walk');
    if (a.planned && tick) return { ok: true, done: 'Today\'s walk is ticked.', undo: { light: day } };
    H().logManual(S, on, { exercise: { typeName: a.activity, minutes: a.minutes } });
    return { ok: true, done: tick ? 'Logged, and today\'s walk is ticked.' : 'Logged.', undo: { exercise: a.activity, minutes: a.minutes, day: on, light: tick ? day : null } };
  }
  // Takes back what run() did; false when something since has overtaken it.
  function undo(S, day, kind, u) {
    if (!u) return false;
    const b = B();
    if (u.key) { const n = S.events.length; b.unaskDay(S, day, u.key, u.at); return S.events.length < n; }
    if (kind === 'move') { const i = S.events.map((e) => e && e.type === 'move' && e.from === u.from && e.to === u.to).lastIndexOf(true); if (i < 0) return false; S.events.splice(i, 1); return true; }
    if (u.active != null) { const A = S.active, it = A && A.startedAt === u.active && A.session.items.find((x) => x.uid === u.uid); if (!it || !Object.prototype.hasOwnProperty.call(M().MOVES, u.back)) return false; b.swapItem(S, it, u.back); return true; }
    if (u.review != null) { const e = GH.planReview.last(S); return !!e && e.at === u.review && GH.planReview.undo(S, day); }
    if (u.tailor != null) return T().undo(S, day, u.tailor);
    // (A workout just started, before anything in it was done.)
    if (u.start != null) { const A = S.active; if (!A || A.startedAt !== u.start || A.steps.slice(0, A.idx).some((s) => s.kind === 'set' || s.kind === 'interval')) return false; b.cancelWorkout(S); return true; }
    if (u.grams != null) { const l = S.protein[u.day] || [], i = l.lastIndexOf(u.grams); if (i < 0) return false; l.splice(i, 1); return true; }
    if (u.deload != null) { const i = S.events.map((e) => e && e.type === 'deloadNext' && e.day === u.deload).lastIndexOf(true); if (i < 0) return false; S.events.splice(i, 1); return true; }
    if (u.walkSession != null) { const i = S.log.map((l) => l.type === 'workout' && l.day === u.walkSession && l.src === 'chat').lastIndexOf(true); if (i < 0) return false; S.log.splice(i, 1); return true; }
    if (u.light != null) b.logLight(S, u.light, 'walk', false);
    if (u.exercise) { const l = ((S.health.manual[u.day] || {}).exercise) || [], i = l.map((e) => e.typeName === u.exercise && e.minutes === u.minutes).lastIndexOf(true); if (i < 0) return false; H().removeManual(S, u.day, 'exercise', i); }
    return true;
  }

  /* ================================================================== finding a request in words */
  // ("Did 45 minutes of yoga" and "do Thursday's on Saturday" aren't questions; "did I..." is.)
  const QUESTION = /^ (?:so |ok |but |and |hey |hi |well )*(?:should|is|am i|are|does|(?:did|do|have|had|was) (?:i|you|we|my|it|the|they|these|that)\b|why|what|when|how|which|who|where|will|would|has|whats|if)\b/;
  const WISH = /\b(?:scared|afraid|bought|ordered|picked up|new|can (?:you|we|i|it)|could (?:you|we|i)|would you|please|i (?:want|need|would like|d like|wish|only|just|cant|cannot|dont|have|got|bought|hate|get|prefer|like|love|am)|my|make|give|add|log|put|set|change|switch|swap|replace|move|push|shift|start|begin|train|focus|more|less|fewer|no|bigger|stop|avoid|skip|let us|lets|shorter|longer|harder|easier|quick|cut|drop|down to|too (?:easy|hard|long|short|much)|\d days?)\b/;
  const FELT = /\b(?:i|we) (?:feel|felt|am feeling|look|got|am getting|have gotten|have been getting|became)(?: (?:so|much|really|way|a|bit|little|lot|even|already|like))* (?:stronger|bigger|better|leaner|fitter|faster|good|great)\b/;
  const numberOf = (t) => { const m = /\b(\d+(?:\.\d+)?) ?(minutes?|hours?)\b/.exec(t); if (m) return Math.round(Number(m[1]) * (/^h/.test(m[2]) ? 60 : 1)); if (/\bhalf (?:an |a )?hour\b/.test(t)) return 30; if (/\b(?:an|one) hour and a half\b/.test(t)) return 90; if (/\b(?:an|one) hour\b/.test(t)) return 60; return null; };

  // A request, read with rules: { acts: [cards], rest (the words left), request (whether it asks for
  // something at all) }. prev: what the last answer left open ({ need }, or its own cards, for
  // "actually 10 minutes").
  function find(S, day, text, prev) {
    const t0 = W().fix(text);
    let t = W().flat(t0);
    const out = [];
    const add = (raw) => { const c = check(S, day, raw); out.push(c); return c; };
    const cut = (re) => { const m = re.exec(t); if (m) t = `${t.slice(0, m.index)} ${' '.repeat(m[0].length - 1)}${t.slice(m.index + m[0].length)}`; return m; };
    const words = t.trim().split(/\s+/).length;
    const question = QUESTION.test(t) && !/\b(?:can|could) (?:you|we|i)\b/.test(t);

    /* -------- what the last answer asked for, or a change to what it offered */
    const need = prev && prev.need;
    if (need && words <= 8) {
      if (need.kind === 'move') { const d = daysIn(day, t); if (d.length) { add({ kind: 'move', from: need.from, to: d[d.length - 1].d }); return done(out, '', true); } }
      if (need.kind === 'log') { const m = numberOf(t) || (/^ (?:about |around |like )?(\d{1,3}) $/.exec(t) || [])[1], a = activityOf(t); if (m || a) { add({ kind: 'log', activity: a ? a[0] : need.activity || 'gym', minutes: m ? Number(m) : null, ago: need.ago || 0 }); return done(out, '', true); } }
      if (need.kind === 'protein') { const m = /\b(\d{1,3})\b/.exec(t); if (m) { add({ kind: 'protein', grams: Number(m[1]) }); return done(out, '', true); } }
    }
    const open = prev && (prev.acts || []).filter((c) => c && c.ok && !c.state);
    if (open && open.length && words <= 7) {
      const m = numberOf(t), d = daysIn(day, t);
      const last = open[open.length - 1];
      if (m && (last.kind === 'shorter' || last.kind === 'easier')) { add({ kind: 'shorter', minutes: m }); return done(out, '', true); }
      if (m && last.kind === 'log') { add(Object.assign({}, last.args, { kind: 'log', minutes: m })); return done(out, '', true); }
      if (d.length && last.kind === 'move') { add({ kind: 'move', from: last.args.from, to: d[d.length - 1].d }); return done(out, '', true); }
      if (/^ (?:no )?(?:actually |make it |i mean )*(\d{1,3}) ?g?(?:rams)? $/.test(t) && last.kind === 'protein') { add({ kind: 'protein', grams: Number(/(\d{1,3})/.exec(t)[1]) }); return done(out, '', true); }
    }

    /* -------- protein */
    const name = String((S.profile.protein || {}).quickName || 'shake').toLowerCase().replace(/[^a-z0-9 ]/g, '');
    if (!question || /\b(?:can|could) you\b/.test(t)) {
      const g = /\b(?:log|add|had|have had|ate|drank|got|put|track|record|count|plus|just|another)\b/.test(t) && (cut(/\b(?:log|add|had|ate|drank|got|put|track|record|count|plus|another|just|in)?(?: in| down| up)? ?(\d{1,4}(?:\.\d)?) ?(?:g|grams?|gs)?(?: more)?(?: of)? protein\b/) || cut(/\bprotein (?:of )?(\d{1,4}(?:\.\d)?) ?(?:g|grams?)\b/));
      const bare = g ? null : /^ (?:protein (\d{1,3}) ?(?:g|grams?)?|(\d{1,3}) ?(?:g|grams?) ?(?:of )?protein) $/.exec(t);
      if (g) add({ kind: 'protein', grams: Number(g[1]) });
      else if (bare) { add({ kind: 'protein', grams: Number(bare[1] || bare[2]) }); return done(out, '', true); } else {
        const s = cut(new RegExp(`\\b(?:had|drank|finished|log|add|downed|having)(?: my| a| an| the| one| another| (\\d|two))*(?: protein)? (?:shakes?|protein bars?|scoops?${name && name !== 'shake' ? `|${name}s?` : ''})\\b`));
        if (s) add({ kind: 'protein', grams: ((S.profile.protein || {}).quickG || 26) * (s[1] ? (s[1] === 'two' ? 2 : Math.min(4, Number(s[1]) || 1)) : 1) });
        else if (!question && cut(/\b(?:log|add|track|record)(?: my| some)? protein\b/)) add({ kind: 'protein', grams: null });
      }
    }

    /* -------- a walk, a run, a workout done elsewhere */
    const PAST = /\b(?:log|record|track|did|done|went (?:for|on|to|\w+ing)|just did|finished|completed|walked|ran|jogged|biked|cycled|swam|hiked|rode|rowed|played|danced|climbed|boxed|skied|stretched|worked out|exercised|lifted|add a|add an|add my)\b/;
    const DONE = PAST.test(t) || (numberOf(t) != null && /\b(?:this morning|this afternoon|earlier|yesterday|last night|at lunch|after work|before work)\b/.test(t) && !!activityOf(t));
    // ("I walked into a door" isn't a walk.)
    if (!question && DONE && !/\b(?:walked|ran|walk|run) (?:into|past|out of|away|over|late)\b/.test(t) && !/\b(?:going to|want to|will|plan to|should|can i|didnt|havent|never)\b/.test(t)) {
      const a = activityOf(t.replace(/\b(?:start|begin|move|make|shorten|skip) (?:my |the |todays |tomorrows )?(?:workout|session)\b/g, ' '));
      if (a && !(a[0] === 'gym' && /\b(?:start|move|make)\b/.test(t) && !/\b(?:log|record|track)\b/.test(t))) {
        const ago = /\byesterday\b|\blast night\b/.test(t) ? 1 : (() => { const d = [...t.matchAll(DAY_RE)].map((m) => dayOf(day, m[1], true)).filter((x) => x != null && x <= day); return d.length ? Math.min(6, day - d[0]) : 0; })();
        add({ kind: 'log', activity: a[0], minutes: numberOf(t), ago });
        t = t.replace(PAST, ' ').replace(a[1], ' ').replace(/\b\d+(?:\.\d+)? ?(?:minutes?|hours?)\b|\bhalf an hour\b|\byesterday\b|\bfor\b/g, ' ');
      }
    }

    /* -------- one workout to another day */
    const always = /\b(?:always|from now on|permanently|every|each|usually|for good)\b/.test(t);
    if (!question && !always) {
      t = t.replace(/\b(?:put|push|hold) (.{2,40}?) off (?:till|until|to)\b/, 'move $1 to').replace(/\bput (.{2,40}?) (?:on|to) (?=(?:mon|tues|wednes|thurs|fri|satur|sun)day|tomorrow)/, 'move $1 to ');
      const VERB = /\b(?:move|push|shift|switch|swap|reschedule|postpone|delay|bump|put off|bring forward|do|train|work ?out)\b/;
      const d = daysIn(day, t);
      const cantToday = /\b(?:cant|cannot|wont|unable to|not able to|no time to|too busy to) (?:train|work ?out|make it|do it|exercise|do (?:my |the |todays )?(?:workout|session))\b/.test(t) || /\b(?:cant|cannot|wont) (?:train |do )?(?:today|tomorrow)\b|\b(?:wont|dont|do not|not going to) (?:have|be) (?:the |any )?(?:time|able|free|around|here)\b|\bno time (?:today|tomorrow|on)\b/.test(t) && !/\b(?:workouts|every|week)\b/.test(t);
      const verb = /\b(?:move|push|shift|switch|swap|reschedule|postpone|delay|bump)\b/.test(t);
      // ("I want to train on Monday, Wednesday and Saturday" is about every week: Tailor's.)
      const thisOne = /\b(?:can|could) (?:i|we|you)\b|\binstead\b/.test(t) && VERB.test(t) && /\b(?:on|to|instead)\b/.test(t);
      // ("Move tomorrow to Saturday and make today shorter": the day after "and" belongs to the next one.)
      if (d.length > 2 && verb && /\band (?:make|log|start|do|add|give|shorten|cut)\b/.test(t.slice(d[1].at))) d.length = 2;
      // ("Can I do it today instead", after "what's tomorrow": tomorrow's.)
      const at = prev && prev.about && prev.about.day != null ? prev.about.day : null;
      if (d.length === 1 && at != null && at !== d[0].d && /\b(?:it|that|this)\b/.test(t) && (verb || thisOne)) { add({ kind: 'move', from: at, to: d[0].d }); t = ' '; d.length = 0; }
      const rather = d.length === 2 && /\b(?:rather|prefer)\b.*\b(?:than|over|instead of|not)\b/.test(t) && !/\bdays\b/.test(t);
      if (rather) { add({ kind: 'move', from: d[1].d, to: d[0].d }); t = ' '; } else if (d.length === 2 && (verb || cantToday || thisOne) && !/\band\b/.test(t.slice(d[0].at + d[0].len, d[1].at).replace(/^.*\b(?:to|on)\b/, ''))) {
        add({ kind: 'move', from: d[0].d, to: d[1].d });
        t = t.slice(0, d[0].at).replace(VERB, ' ') + t.slice(d[1].at + d[1].len);
      } else if (d.length === 1 && verb && /\b(?:workout|session|it|training|this|mine)\b|^ (?:move|push|shift) \w+ $/.test(t) && !/\b(?:for|with)\b/.test(t)) {
        // One day named: where it goes ("move my workout to Friday"), or which one it is ("move tomorrow's").
        const to = /\b(?:to|till|until|on) *$/.test(t.slice(0, d[0].at)) || /\b(?:to|till|until|on) $/.test(t.slice(0, d[0].at));
        const w = WK().week(S, day), first = w && (w.left[0] || null);
        add(to ? { kind: 'move', from: first ? first.day : day, to: d[0].d } : { kind: 'move', from: d[0].d, to: null });
        t = ' ';
      } else if (t !== ' ' && !d.length && verb && /\b(?:workout|session|it)\b/.test(t) && !/\b(?:for|with)\b/.test(t)) { const w = WK().week(S, day); add({ kind: 'move', from: w && w.left[0] ? w.left[0].day : day, to: null }); t = ' '; } else if (cantToday && d.length === 1) {
        const free = freeDays(S, day).filter((x) => x > d[0].d);
        add({ kind: 'move', from: d[0].d, to: free[0] != null ? free[0] : null });
        t = ' ';
      }
    }

    /* -------- start */
    if (!question && !/\bstart (?:over|again|from|with|at|eating|taking|on|next)\b/.test(t)) {
      if (cut(/\b(?:start|begin|open|resume|launch|do|kick off|fire up|get (?:me )?started (?:on|with)) (?:my |the |todays |a |this |our )?(?:workout|session|training|exercise|it)(?: now| today)?\b(?! instead)/) || (words <= 6 && (cut(/\blet us (?:go|start|begin|do (?:it|this)|train|work ?out|get (?:it|going|started))\b/) || cut(/\b(?:im |i am |am )?ready(?: to (?:go|train|start|work ?out|lift))?\b/) || cut(/^ (?:start|begin|go|lfg|game time|time to (?:train|lift|work ?out))(?: now| please)? $/)))
        || cut(/\bi (?:want|would like|need|feel like|am ready) to (?:train|work ?out|exercise|lift|do (?:a|my) workout)(?: today| now| right now)\b/)) add({ kind: 'start' });
    }

    /* -------- a lighter week */
    if (!question && cut(/\b(?:(?:an? |my )?(?:deload|(?:easy|easier|light|lighter|rest|recovery) week)(?: next week| please)?|deload me|(?:make|can|could) next week (?:be )?(?:a (?:bit|little) )?(?:lighter|easier|light|easy))\b/)) { add({ kind: 'lighter' }); t = t.replace(/\bnext week\b/, ' '); }

    /* -------- another exercise */
    if ((!question || /\b(?:alternatives?|replacement|substitute)\b/.test(t)) && QA()) {
      // ("I don't like the dead bug, change it": "it" is the exercise just named.)
      t = t.replace(/ (?:so |and |can you |please )*(?:change|swap|switch|replace) (?:it|them|that)(?: out| please)?(?= |$)/, (m) => (QA().movesIn(t).length ? ' ' : m));
      const sw = /\b(?:swap|replace|switch|change|sub|substitute|trade)(?: out)? (?:the |my |those |these )?(.+?)(?: (?:for|with|to|into) (?:the |a |an )?(.+?))?(?= (?:please|today|from|in my|and (?:make|log|start|move))\b| *$)/.exec(t)
        || /\b(?:alternatives?|replacement|substitute|something else) (?:to|for) (?:the |my )?(.+?)(?= (?:please|today)\b| *$)/.exec(t)
        || /\b(?:do|give me|can i do|id rather do) (.+?) instead of (.+?)(?= *$)/.exec(t);
      const hate = /\b(?:i (?:really )?(?:hate|dont like|cant do|cant stand|cannot do|dislike)|sick of|tired of|no more|get rid of|take out|remove|stop giving me)(?: doing)? (?:the |my |those |these )?(.+?)(?= (?:please|today|so|because|they|it)\b| *$)/.exec(t);
      if (sw) {
        const back = /instead of/.test(sw[0]) && !/^ ?(?:swap|replace|switch|change)/.test(sw[0].trim());
        const from = back ? sw[2] : sw[1], to = back ? sw[1] : sw[2];
        const any = /^(?:something|anything|another|a different|other)\b/;
        if (QA().movesIn(from).length) { add({ kind: 'swap', from, to: to && !any.test(to) && QA().movesIn(to).length ? to : null }); t = t.replace(sw[0], ' '); }
      } else if (hate && QA().movesIn(hate[1]).length) {
        const ids = QA().movesIn(hate[1]);
        if (planned(S, day).some((x) => ids.includes(x.it.moveId))) { add({ kind: 'swap', from: hate[1], to: null }); t = t.replace(hate[0], ' '); }
      }
    }

    /* -------- the rest is Tailor's, today's part first */
    const raw = T().parse(/\brest\b|\bbreaks?\b/.test(t) ? t.replace(/\b(?:rest|breaks?) (?:\w+ )?(?:longer|shorter|more|less)\b|\b(?:longer|shorter|more|less) (?:rest|breaks?)\b/g, ' ') : t);
    const plural2 = /\b(?:workouts|sessions|a week|per week|days? a|each|every|always|from now on)\b/.test(t);
    if (!question) {
      let today = raw.today;
      // In a chat, "make it shorter" or "I only have 10 minutes" is about the workout in front of them.
      if (!today && !plural2 && (raw.minutes_by === -10 || (raw.minutes && /\b(?:only|just|got|have|like|about|down to)\b/.test(t)))) { today = raw.minutes ? { minutes: raw.minutes } : { shorter: true }; raw.minutes = null; raw.minutes_by = null; }
      if (today) {
        if (today.minutes || today.shorter) add({ kind: 'shorter', minutes: today.minutes || null });
        if (today.easier) add({ kind: 'easier' });
      }
      raw.today = null;
    }
    // ("Camping for 5 days" is how long they're away, not how often they train.)
    if (/\b(?:camping|cruise|festival|holiday|vacation|trip|away|traveling|travel|hotel|abroad|off)\b/.test(t) && !/\b(?:a|per|every|each) week\b/.test(t)) raw.days = null;
    // (Two days named are the days they train only when it's about training, not "sort Friday out, Sunday
    // works".)
    if (raw.weekdays && !/\b(?:train|training|work ?outs?|working out|sessions?|lift|lifting|exercise|gym|schedule|days|only|every|free on)\b/.test(t)) { raw.weekdays = null; raw.left = `${raw.left} ${t}`.trim(); }
    const hurts = raw.avoid_joints.length > 0;
    if ((!question && WISH.test(t) && !FELT.test(t)) || hurts) {
      if (question && hurts) for (const k of ['focus', 'muscles', 'goals', 'likes', 'avoid_moves', 'add_equipment']) raw[k] = [];
      if (hurts) { raw.goals = raw.goals.filter((g) => g !== 'mobility'); }
      const clean = T().valid(S, raw);
      clean.today = null;
      const asks = !T().empty(clean) || raw.minutes != null || raw.minutes_by || raw.days != null || raw.days_by || raw.weekdays || raw.weekday_swap || raw.focus.length || raw.harder || raw.gentle != null;
      if (asks) add(Object.assign({ kind: 'tailor' }, raw.weekday_swap || raw.weekdays_off ? clean : raw));
    }
    return done(out, raw.left, !question && WISH.test(W().flat(t0)));
  }
  // One card a kind, the ones that can be done first; what can't, only when nothing else can.
  function done(cards, left, request) {
    const seen = new Set();
    const acts = cards.filter((c) => { if (seen.has(c.kind)) return false; seen.add(c.kind); return true; });
    return { acts, left: left || '', request: !!request };
  }

  /* ================================================================== for the models */
  // Each action's fields, once: Claude's tools and the on-device grammar are both made from this.
  const WHEN = ['today', 'tomorrow'].concat(WDS);
  const SPEC = {
    shorter: { ask: 'Offer to make today\'s workout shorter (today only). Use it when they have little time today.', fields: { minutes: { type: 'int', ask: 'minutes they have, 10 to 60; leave it out if they didn\'t say' } } },
    easier: { ask: 'Offer to take a set off each exercise today (today only). Use it when they\'re tired, drained or run down today.', fields: {} },
    move: { ask: 'Offer to move one workout to another day of this week.', fields: { from: { type: 'pick', of: WHEN, need: true, ask: 'the day the workout is on now' }, to: { type: 'pick', of: WHEN, need: true, ask: 'the day to move it to' } } },
    swap: { ask: 'Offer to swap one exercise in their plan for another that works the same muscles.', fields: { from: { type: 'text', need: true, ask: 'the exercise now, by name' }, to: { type: 'text', ask: 'the one they want, by name; leave it out to let the app pick' } } },
    start: { ask: 'Offer to start today\'s workout (or pull the next one forward on a day without one).', fields: {} },
    protein: { ask: 'Offer to add protein they say they\'ve had today.', fields: { grams: { type: 'int', need: true, ask: 'grams, as they said it' } } },
    log: { ask: 'Offer to log exercise they say they\'ve done outside the app.', fields: { activity: { type: 'text', need: true, ask: 'one word: walk, run, cycling, swim, yoga, gym...' }, minutes: { type: 'int', need: true, ask: 'how long, in minutes, as they said it' }, ago: { type: 'int', ask: 'days ago: 0 today, 1 yesterday' } } },
    lighter: { ask: 'Offer a lighter week next week (about 40% fewer sets).', fields: {} },
  };
  // Claude's tools: the eight above, and Tailor my plan's fields as one more (GH.tailor.schema). The
  // same for everyone and every question, so they stay in the cached part of the request. Claude only
  // ever proposes: each call is checked here and shown as a card. (It's told so once, in GH.ai's rules, not
  // with each tool: they're sent with every question.)
  const TOOL = 'offer_';
  function tools() {
    const prop = (f) => Object.assign(f.type === 'int' ? { type: 'integer' } : f.type === 'pick' ? { type: 'string', enum: f.of } : { type: 'string' }, { description: f.ask });
    const out = Object.entries(SPEC).map(([k, s]) => ({
      name: `${TOOL}${k}`, description: s.ask,
      input_schema: { type: 'object', properties: Object.fromEntries(Object.entries(s.fields).map(([n, f]) => [n, prop(f)])), required: Object.keys(s.fields).filter((n) => s.fields[n].need), additionalProperties: false },
    }));
    const t = T().schema();
    delete t.properties.note; delete t.properties.today; delete t.properties.today_minutes;
    for (const f of T().FIELDS) if (t.properties[f.k]) t.properties[f.k] = Object.assign({ description: T().askOf(f) }, t.properties[f.k]);
    out.push({ name: `${TOOL}plan_change`, description: 'Offer a change to their plan from now on: muscles to train more, days, minutes, joints to rest, harder or easier, new weights or kit. Fill in only what they asked for and leave the rest out.', input_schema: { type: 'object', properties: t.properties, required: [], additionalProperties: false } });
    return out;
  }
  // A tool call as a proposal, or null for a tool that isn't one.
  function fromTool(name, input) {
    const k = String(name || '').startsWith(TOOL) ? String(name).slice(TOOL.length) : '';
    const x = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
    if (k === 'plan_change') { const t = T().fromModel(x); return t ? Object.assign({ kind: 'tailor' }, t, { today: null, harder: t.gentle === false ? true : null }) : null; }
    return fromModel(Object.assign({}, x, { do: k }));
  }
  // The on-device model's line under GRAMMAR, as a proposal: the fields its kind has, each of its type.
  function fromModel(x) {
    const k = x && typeof x === 'object' ? x.do : null;
    if (!Object.prototype.hasOwnProperty.call(SPEC, k)) return null;
    const out = { kind: k };
    for (const [n, f] of Object.entries(SPEC[k].fields)) {
      const v = x[n];
      if (v == null || v === '') continue;
      if (f.type === 'int') { if (Number.isFinite(Number(v))) out[n] = Math.round(Number(v)); } else if (f.type === 'pick') { const p = String(v).toLowerCase(); if (f.of.includes(p)) out[n] = p; } else out[n] = String(v).replace(/[^\w ,'-]/g, ' ').trim().slice(0, 60);
    }
    return out;
  }
  const lit = (s) => JSON.stringify(s);
  const GRAMMAR = (() => {
    const val = (f) => (f.type === 'int' ? 'int' : f.type === 'pick' ? 'when' : 'text');
    const rules = Object.entries(SPEC).map(([k, s]) => `k-${k} ::= ${lit(`{"do":"${k}"`)}${Object.entries(s.fields).map(([n, f]) => { const b = `${lit(`,"${n}":`)} ${val(f)}`; return f.need ? ` ${b}` : ` (${b})?`; }).join('')} ${lit('}')}`);
    return [`root ::= ${Object.keys(SPEC).map((k) => `k-${k}`).join(' | ')} | none`, `none ::= ${lit('{"do":"none"}')}`, ...rules, 'int ::= [0-9]{1,3}', `when ::= ${WHEN.map((w) => lit(lit(w))).join(' | ')}`, 'text ::= "\\"" [a-zA-Z0-9 ,\'-]{1,40} "\\""'].join('\n');
  })();
  const SYSTEM = ['You read what someone typed to their workout coach and say, as JSON, what they want done. Only when they ask for it or say they did it; a question gets {"do":"none"}.'].concat(Object.entries(SPEC).map(([k, s]) => `${k}: ${s.ask.replace(/^Offer to |^Offer /, '')}${Object.keys(s.fields).length ? ` ${Object.entries(s.fields).map(([n, f]) => `${n}: ${f.ask}`).join('. ')}.` : ''}`)).join('\n');
  const EXAMPLES = [['something came up, do thursday on the weekend for me', '{"do":"move","from":"thu","to":"sat"}'], ['smashed three quarters of an hour on the bike', '{"do":"log","activity":"cycling","minutes":45}'], ['are squats good for you', '{"do":"none"}']];
  const messages = (text) => [{ role: 'system', content: SYSTEM }].concat(...EXAMPLES.map(([q, a]) => [{ role: 'user', content: q }, { role: 'assistant', content: a }]), [{ role: 'user', content: String(text || '').slice(0, 400) }]);
  // What a small model read, held to the request: a number it names has to be in the words.
  function ground(x, text) {
    if (!x) return null;
    const t = W().flat(W().fix(text));
    for (const k of ['minutes', 'grams']) if (x[k] != null && !new RegExp(`\\b${x[k]}\\b`).test(t) && !(k === 'minutes' && numberOf(t) === x[k]) && !/\bhour|\bhalf|\bquarter/.test(t)) delete x[k];
    return x;
  }
  // What Claude is told became of what it offered, for the next question: its own words back, and
  // whether it was done. Never the card's own, which can name what the plan works around.
  const PLAIN = { shorter: 'a shorter workout today', easier: 'an easier workout today', move: 'moving a workout', swap: 'swapping an exercise', start: 'starting the workout', protein: 'adding protein', log: 'logging exercise', lighter: 'a lighter week', tailor: 'a change to the plan' };
  const said = (acts) => (acts || []).map((c) => `${PLAIN[c.kind] || 'a change'}: ${!c.ok ? 'the app couldn\'t do it' : c.state === 'done' ? 'they said yes, and it\'s done' : c.state === 'undone' ? 'they took it back' : c.state === 'no' ? 'they said not now' : 'they haven\'t answered'}`);

  GH.coachActs = { KINDS, SPEC, check, run, undo, find, tools, TOOL, fromTool, fromModel, GRAMMAR, SYSTEM, messages, ground, said, dayOf, freeDays, planned, activityOf };
})(typeof window !== 'undefined' ? window : globalThis);
