/* The person's week, in words (GH.coachWeek): what today, tomorrow and each day of this week and next
 * hold, whether from the coach's plan, one of 1.16's other kinds of session or a plan of their own,
 * with the week's active minutes and how they said they feel. The built-in coach answers from day()
 * and week() (src/coachask.js); lines() says the same to the models: everything to the one on the
 * phone, and to Claude (to: 'claude') only what the person allowed (GH.ai.week, the OK as it is since
 * 1.17), and nothing a health condition put there. A day's session is then told by its muscle groups,
 * a stand-in exercise by its muscle, another kind of session only by its kind, and a plan of their own
 * without its name or its days' names (they wrote those, and may have written why).
 *
 * In the coach's part and with who this is for a model (scripts/build.mjs APP_CHUNKS); loading it
 * twice is harmless.
 */
(function (G) {
  'use strict';
  const GH = G.GH || (G.GH = {});
  const B = () => GH.brain;
  const WD = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const list = (a) => (a.length <= 1 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
  // An exercise in a list of them: its name without the version after the comma ("hammer curl", not
  // "hammer curl, 3-sec lowering", which would read as two).
  const move = (s) => low(String(s || '').split(',')[0]);
  const low = (s) => String(s || '').replace(/^[A-Z](?![A-Z])/, (c) => c.toLowerCase());

  // "today", "tomorrow", "yesterday", "on Friday", "next Monday".
  function when(day, d) {
    const n = d - day;
    if (n === 0) return 'today';
    if (n === 1) return 'tomorrow';
    if (n === -1) return 'yesterday';
    return `${B().weekStart(d) > B().weekStart(day) ? 'next ' : 'on '}${WD[B().weekday(d)]}`;
  }
  // One day of this week or next: { day, kind ('workout', 'done', 'light', 'rest', 'missed' or
  // 'before'), title, minutes, moves: [names], session, own (a plan of theirs), other (a kind of
  // 1.16's: 'intervals', 'walk', 'flow', 'core', 'balance') } or null further off.
  function day(S, now, d) {
    const w = GH.planWeek ? GH.planWeek(S, now) : null;
    if (!w) return null;
    const e = w.days.concat(w.next.days).find((x) => x.day === d);
    if (!e) return null;
    const kind = e.kind === 'today' ? 'workout' : e.kind === 'frozen' ? 'missed' : e.kind;
    const s = kind === 'workout' ? e.session : null;
    return {
      day: d, kind, log: e.log, light: e.light, session: s, title: s ? s.title : e.title, minutes: s ? s.estimateMin : kind === 'done' && e.log ? e.log.minutes : null,
      moves: s ? [...new Set((s.items || []).filter((it) => !it.skill).map((it) => it.name))] : [], own: !!(s && s.custom), other: (s && s.kind) || null, units: e.units || [],
    };
  }
  // The week: { done, planned, left: [days still to do], next (the next workout after now, this week
  // or next), nextWeek: [days], allDone }.
  function week(S, now) {
    const w = GH.planWeek ? GH.planWeek(S, now) : null;
    if (!w) return null;
    const left = w.days.filter((e) => e.kind === 'today' || e.kind === 'workout').map((e) => day(S, now, e.day));
    const nextWeek = w.next.days.filter((e) => e.kind === 'workout').map((e) => day(S, now, e.day));
    return { done: w.done, planned: w.planned, dropped: w.dropped, left, next: left.find((x) => x.day > now) || nextWeek[0] || null, nextWeek, allDone: w.allDone, phase: w.phase, free: w.free };
  }

  const OTHER = { intervals: 'intervals', walk: 'a walk or other steady cardio', flow: 'mobility', core: 'core and mobility', balance: 'mobility' };
  const FEEL = { energy: { low: 'low energy', ok: 'OK energy', good: 'good energy' }, sore: { none: 'not sore', some: 'a little sore', very: 'very sore' } };
  // The same for a model, a line each. to: 'device' or 'claude'.
  function lines(S, now, o) {
    if (S.profile.workouts === false) return [];
    const claude = !!o && o.to === 'claude';
    const P = GH.person;
    if (claude && !P) return [];
    const b = B(), w = week(S, now);
    if (!w) return [];
    const hidden = (it) => claude && P.hidden(it.moveId);
    const name = (it) => (hidden(it) ? `${it.group === 'abs' ? 'core' : it.group} exercise` : it.name.toLowerCase());
    // (The phone's small model reads the later days by their muscles alone, to keep its prompt short.)
    const what = (x, short) => {
      const s = x.session;
      if (claude && s && s.flare) return 'a workout';
      const mins = x.minutes ? `, about ${x.minutes} min` : '';
      if (x.other) return `${claude ? OTHER[x.other] || 'a session' : low(x.title)}${mins}`;
      const moves = s ? [...new Set(s.items.filter((it) => !(claude && it.skill)).map(name))] : [];
      const title = claude || x.own ? low(b.templateTitle(x.units)) : low(x.title);
      return `${x.own ? 'from their own plan, ' : ''}${!claude && x.own ? `"${x.title}" (${title})` : title}${mins}${moves.length && !short ? `: ${moves.join(', ')}` : ''}`;
    };
    const out = [];
    const t = day(S, now, now);
    const ask = b.askedOf(S, now);
    const A = S.active && S.active.day === now ? S.active : null;
    out.push(`Today: ${A ? 'their workout is under way, ' : ''}${!t ? 'nothing planned' : t.kind === 'workout' ? what(t) : t.kind === 'done' ? 'the workout is done' : t.kind === 'light' ? `a light day (${B().seatedPlan(S.profile) ? 'seated cardio' : 'a walk'} and some mobility), no workout` : 'a rest day, no workout'}${ask ? ` (they asked for ${[ask.minutes ? `about ${ask.minutes} minutes` : '', ask.easier ? 'an easier day' : ''].filter(Boolean).join(' and ')})` : ''}`);
    out.push(`This week: ${w.done} of ${w.planned} workouts done${w.left.filter((x) => x.day > now).length ? `; still to come: ${w.left.filter((x) => x.day > now).map((x) => `${WD[b.weekday(x.day)]} ${what(x, !claude)}`).join('; ')}` : ''}`);
    if (w.nextWeek.length) out.push(`Next week: ${w.nextWeek.map((x) => `${WD[b.weekday(x.day)].slice(0, 3)} ${claude && x.other ? OTHER[x.other] : claude || x.own ? low(b.templateTitle(x.units)) : low(x.title)}`).join('; ')}`);
    if (w.free.length && claude) out.push(`Free days left this week: ${w.free.map((d) => WD[b.weekday(d)]).join(', ')}`);
    const K = GH.kinds;
    if (K && K.on(S, now)) { const a = K.aerobic(S, now); out.push(`Active minutes this week: ${a.minutes} of ${a.goal}`); }
    const f = (S.feel && S.feel[now]) || {};
    const said = [FEEL.energy[f.energy], FEEL.sore[f.sore]].filter(Boolean);
    if (said.length) out.push(`How they said they feel today: ${said.join(', ')}`);
    // (Whatever else a line holds, one that names a condition doesn't go: src/person.js tells.)
    return claude ? out.filter((x) => !P.tells(x)) : out;
  }

  GH.coachWeek = { day, week, when, lines, WD, list, low, move };
})(typeof window !== 'undefined' ? window : globalThis);
