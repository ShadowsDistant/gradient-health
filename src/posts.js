/* Ready-made posts (GH.posts): what each one holds, as words and numbers. The pictures are drawn from
 * these by src/ui/posts.js, on a canvas on the phone; nothing here touches the page or a network.
 *
 * Four layouts, each made from the saved state as it is:
 * - workout: a session's name, its minutes and sets, each exercise with its sets and reps (and the
 *   weight lifted, which can be switched off), and a line like "7-day streak";
 * - week: the week's workouts done of those planned, each day's mark, minutes, sets and the streak;
 * - milestone: a personal best, a harder level or a heavier weight, with the day it happened;
 * - photos: a before and an after (two progress photos by their ids; the pictures themselves are
 *   read by the drawing), with how far apart they are.
 * What a post shows of the person is theirs to switch: the weights lifted and the date are on; body
 * weight, measurements and their name are off until they turn them on (defaults()). A model made
 * with a switch off doesn't hold that fact at all, so the drawing can't show it by mistake.
 */
(function (G) {
  'use strict';
  const GH = G.GH || (G.GH = {});
  const B = () => GH.brain;
  const M = () => GH.moves;

  const LAYOUTS = [['workout', 'Workout'], ['week', 'My week'], ['milestone', 'Milestone'], ['photos', 'Before and after']];
  const SHAPES = { square: { w: 1080, h: 1080, name: 'Square' }, story: { w: 1080, h: 1920, name: 'Story' } };
  const LINE_MAX = 80;
  const WD = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
  const num = (v) => typeof v === 'number' && Number.isFinite(v);
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many || `${one}s`}`;

  // What a post shows unless the person changes it. Body weight, measurements and the name: off.
  const defaults = () => ({ weights: true, date: true, bodyWeight: false, measures: false, name: false, line: '' });
  const opts = (o) => {
    const d = defaults(), x = o || {};
    for (const k of Object.keys(d)) if (k !== 'line' && typeof x[k] === 'boolean') d[k] = x[k];
    d.line = cleanLine(x.line);
    return d;
  };
  // The person's own line: one line of plain words, 80 characters at most.
  function cleanLine(s) { return String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, LINE_MAX); }
  const firstName = (S) => ((((S && S.profile && S.profile.name) || '').trim().split(/\s+/)[0]) || '').slice(0, 30);
  const by = (S, o) => (o.name && firstName(S) ? `by ${firstName(S)}` : '');

  /* ---------------------------------------------------------------- numbers as words */
  const lb = (S) => !(S && S.profile && S.profile.units === 'kg');
  const unit = (S) => (lb(S) ? 'lb' : 'kg');
  const trim = (v, d) => { const p = 10 ** d; const r = Math.round(v * p) / p; return String(r % 1 ? r.toFixed(d) : r); };
  // A weight lifted, to the half unit: "25 lb", "12.5 kg".
  function load(S, kg) { const v = Math.round((lb(S) ? kg * B().LB_PER_KG : kg) * 2) / 2; return `${v % 1 ? v.toFixed(1) : v} ${unit(S)}`; }
  // Body weight, to a tenth: "150.2 lb".
  const body = (S, kg) => `${trim(lb(S) ? kg * B().LB_PER_KG : kg, 1)} ${unit(S)}`;
  const length = (S, cm) => (lb(S) ? `${trim(cm / 2.54, 1)} in` : `${trim(cm, 1)} cm`);
  // A large count stays short: 950, 1,240, 12.4k, 1.2M.
  function big(n) {
    const v = Math.round(Number(n) || 0);
    if (Math.abs(v) < 10000) return v.toLocaleString('en-US');
    if (Math.abs(v) < 1e6) return `${trim(v / 1000, v < 100000 ? 1 : 0)}k`;
    return `${trim(v / 1e6, 1)}M`;
  }
  // Minutes as a value and its unit: 24 min, 1 h 05, 12 h.
  function time(min) {
    const m = Math.max(0, Math.round(min));
    if (m < 100) return { value: String(m), unit: 'min' };
    const h = Math.floor(m / 60), r = m % 60;
    return h >= 10 ? { value: big(h), unit: 'h' } : { value: `${h}:${String(r).padStart(2, '0')}`, unit: 'h' };
  }
  const signed = (d, text) => `${d > 0 ? '+' : '−'}${text}`;
  // The change between two numbers as they're shown, to a tenth: 157.6 to 150.4 is 7.2 less.
  const tenth = (v) => Math.round(v * 10) / 10;
  const change = (a, b) => tenth(tenth(b) - tenth(a));
  const dayWords = (d, wd) => B().fmtDay(d, wd);
  const year = (d) => B().dayStr(d).slice(0, 4);
  const dated = (d) => `${dayWords(d, false)}, ${year(d)}`;
  // Two days as a stretch: "Dec 7 to 13", "Nov 30 to Dec 6".
  function span(a, b) {
    const x = dayWords(a, false), y = dayWords(b, false);
    return x.split(' ')[0] === y.split(' ')[0] ? `${x} to ${y.split(' ')[1]}` : `${x} to ${y}`;
  }
  function apart(a, b) {
    const n = Math.abs(b - a);
    if (n < 14) return plural(n, 'day');
    if (n < 84) return plural(Math.round(n / 7), 'week');
    return plural(Math.round(n / 30.4), 'month');
  }
  // The nearest weigh-in within `span` days of a day (the state's own, in kg), or null.
  function weightNear(S, day, span) {
    let best = null;
    for (const w of (S && S.weights) || []) if (w && num(w.day) && num(w.kg) && w.kg > 0 && Math.abs(w.day - day) <= span && (!best || Math.abs(w.day - day) < Math.abs(best.day - day))) best = w;
    return best ? best.kg : null;
  }
  function measureNear(S, day, key) {
    let best = null;
    for (const m of (S && S.measurements) || []) if (m && num(m.day) && num(m[key]) && m[key] > 0 && Math.abs(m.day - day) <= 7 && (!best || Math.abs(m.day - day) < Math.abs(best.day - day))) best = m;
    return best ? best[key] : null;
  }
  const streakOf = (S, day) => { try { return B().calendar(S, day).streak.current || 0; } catch (e) { return 0; } };
  const streakLine = (n) => (n >= 2 ? `${big(n)}-day streak` : '');

  /* ---------------------------------------------------------------- lists that fit */
  // At most `max` rows of a list: when there are more, the last row says how many ("+3 more").
  function cap(rows, max) {
    const list = Array.isArray(rows) ? rows : [];
    const n = Math.max(1, Math.floor(max) || 1);
    if (list.length <= n) return { rows: list.slice(), more: 0 };
    return { rows: list.slice(0, n - 1), more: list.length - (n - 1) };
  }

  /* ---------------------------------------------------------------- a workout */
  // The saved workouts with sets in them, newest last.
  const workouts = (S) => ((S && S.log) || []).filter((l) => l && l.type === 'workout' && num(l.day) && (l.doneSets || 0) > 0);
  const lastWorkout = (S, day) => { const w = workouts(S).filter((l) => day == null || l.day <= day); return w.length ? w[w.length - 1] : null; };
  const minutesOf = (l) => (l.startedAt && l.endedAt && l.endedAt > l.startedAt ? Math.max(1, Math.round(Math.min(180 * 60000, l.endedAt - l.startedAt) / 60000)) : null);
  // Each exercise of a saved workout as a row: its name, what was done ("3 x 12", "12, 10, 8", "3 x
  // 40 s", "each side"), and the weight when weights show.
  function exerciseRows(S, l, showWeights) {
    const out = [];
    for (const it of (l && l.items) || []) {
      if (!it || !Array.isArray(it.sets) || !it.sets.length) continue;
      const m = M() && M().MOVES ? M().MOVES[it.moveId] : null;
      const bySet = new Map();
      for (const x of it.sets) { if (!x || !num(x.amount)) continue; const prev = bySet.get(x.set); if (prev == null || x.amount > prev) bySet.set(x.set, x.amount); }
      const amounts = [...bySet.values()];
      if (!amounts.length) continue;
      const same = amounts.every((a) => a === amounts[0]);
      const s = it.timed ? ' s' : '';
      let detail = same ? `${amounts.length} × ${amounts[0]}${s}` : `${amounts.slice(0, 5).join(', ')}${amounts.length > 5 ? '…' : ''}${s || (amounts.length ? ' reps' : '')}`;
      if (it.uni) detail += ' each side';
      const loads = it.sets.map((x) => x && x.load).filter((x) => num(x) && x > 0);
      if (showWeights && loads.length) detail += ` · ${load(S, Math.max(...loads))}`;
      out.push({ name: m ? m.name : String(it.moveId || 'Exercise'), detail });
    }
    return out;
  }
  function workout(S, entry, o) {
    const x = opts(o);
    const l = entry || lastWorkout(S);
    if (!l) return null;
    const min = minutesOf(l);
    const streak = B().isDone(l) ? streakOf(S, l.day) : 0;
    const rows = exerciseRows(S, l, x.weights);
    const stats = [];
    if (min != null) stats.push(Object.assign(time(min), { label: 'Time' }));
    stats.push({ value: big(l.doneSets || 0), unit: (l.doneSets || 0) === 1 ? 'set' : 'sets', label: 'Done' });
    stats.push(streak >= 2 ? { value: big(streak), unit: 'days', label: 'Streak' } : { value: big(rows.length), unit: rows.length === 1 ? 'move' : 'moves', label: 'Exercises' });
    const kg = x.bodyWeight ? weightNear(S, l.day, 3) : null;
    return {
      layout: 'workout', eyebrow: 'Workout done', date: x.date ? dayWords(l.day) : '', title: l.title || 'Workout',
      stats, rows, streak: streakLine(streak), body: kg != null ? `Weight ${body(S, kg)}` : '', line: x.line, by: by(S, x),
      alt: `Workout recap: ${l.title || 'Workout'}${min != null ? `, ${min} minutes` : ''}, ${plural(rows.length, 'exercise')}.`,
      text: `I finished ${l.title ? `${l.title}` : 'a workout'} with Gradient Health.`,
    };
  }

  /* ---------------------------------------------------------------- a week */
  // The week `day` is in: workouts done of those planned, a mark for each day, minutes, sets, streak.
  function week(S, day, o) {
    const x = opts(o);
    const ws = B().weekStart(day);
    let cal = null;
    try { cal = B().calendar(S, Math.max(day, ws)); } catch (e) { cal = null; }
    const wk = cal && cal.weeks ? cal.weeks[ws] : null;
    const logs = workouts(S).filter((l) => l.day >= ws && l.day < ws + 7 && l.day <= day);
    const counted = logs.filter((l) => B().isDone(l));
    const planned = wk ? wk.sessions.filter((s) => !s.dropped || s.done).length : 0;
    const days = [];
    for (let d = ws; d < ws + 7; d++) {
      const i = cal && cal.days ? cal.days[d] : null;
      let state = 'rest';
      if (i && i.done) state = counted.some((l) => l.day === d) ? 'work' : 'light';
      else if (d > day) state = i && i.planned === 'workout' ? 'plan' : 'rest';
      else if (i && i.planned === 'workout') state = d === day ? 'plan' : 'miss';
      days.push({ letter: WD[d - ws], state, today: d === day });
    }
    const minutes = counted.reduce((a, l) => a + (minutesOf(l) || 0), 0);
    const sets = counted.reduce((a, l) => a + (l.doneSets || 0), 0);
    const streak = streakOf(S, day);
    const n = counted.length;
    const stats = [Object.assign(time(minutes), { label: 'Trained' }), { value: big(sets), unit: sets === 1 ? 'set' : 'sets', label: 'Done' }];
    if (streak >= 2) stats.push({ value: big(streak), unit: 'days', label: 'Streak' });
    const rows = counted.map((l) => ({ name: `${B().fmtDay(l.day).split(',')[0]} · ${l.title || 'Workout'}`, detail: minutesOf(l) != null ? `${minutesOf(l)} min` : plural(l.doneSets || 0, 'set') }));
    const kg = x.bodyWeight ? weightNear(S, Math.min(day, ws + 6), 7) : null;
    const light = days.filter((d) => d.state === 'light').length;
    return {
      layout: 'week', eyebrow: 'My week', date: x.date ? span(ws, ws + 6) : '',
      hero: big(n), title: n === 1 ? 'workout' : 'workouts', sub: planned > 0 ? `of ${planned} planned${light ? `, plus ${plural(light, 'light day')}` : ''}` : light ? `and ${plural(light, 'light day')}` : 'this week',
      done: n, planned, days, stats, rows, streak: streakLine(streak), body: kg != null ? `Weight ${body(S, kg)}` : '', line: x.line, by: by(S, x),
      alt: `Week recap: ${plural(n, 'workout')}${planned ? ` of ${planned} planned` : ''}, ${minutes} minutes.`,
      text: `My week with Gradient Health: ${plural(n, 'workout')}.`,
    };
  }
  // The latest week with a workout in it, this one or the one before: the day to make a week's post of.
  function weekDay(S, day) {
    const ws = B().weekStart(day);
    const has = (from) => workouts(S).some((l) => l.day >= from && l.day < from + 7 && B().isDone(l));
    return has(ws) ? day : has(ws - 7) ? ws - 1 : null;
  }

  /* ---------------------------------------------------------------- a milestone */
  const KIND = { pr: 'Personal best', level: 'Level up', weight: 'Heavier weight' };
  // The celebrations the workouts brought, the newest workout's first and a personal best before
  // the rest of its day: [{ day, kind, text, title (the session's) }].
  function milestones(S) {
    const out = [];
    for (const l of (S && S.log) || []) if (l && l.type === 'workout' && num(l.day)) for (const c of l.celebrate || []) if (c && KIND[c.kind] && typeof c.text === 'string' && c.text) out.push({ day: l.day, kind: c.kind, text: c.text, title: l.title || '', i: out.length });
    out.sort((a, b) => b.day - a.day || (a.kind === 'pr' ? 0 : 1) - (b.kind === 'pr' ? 0 : 1) || a.i - b.i);
    return out.map(({ i, ...x }) => x);
  }
  // A celebration's words without the weight in them: "Heavier: 25 lb goblet squat" becomes
  // "Heavier: goblet squat", "New best: bench press, 135 lb x 8" becomes "New best: bench press".
  function noLoad(text) {
    return String(text || '').replace(/,?\s*\d+(?:\.\d+)?\s?(?:lb|kg)\b(?:\s*(?:×|x)\s*\d+)?/gi, '').replace(/\s{2,}/g, ' ').replace(/:\s*,\s*/, ': ').trim();
  }
  function milestone(S, item, o) {
    const x = opts(o);
    const it = item || milestones(S)[0];
    if (!it || !KIND[it.kind]) return null;
    const words = (x.weights ? it.text : noLoad(it.text)).replace(/^(New best|Heavier):\s*/i, '');
    const streak = streakOf(S, it.day);
    return {
      layout: 'milestone', kind: it.kind, eyebrow: KIND[it.kind], date: x.date ? dated(it.day) : '',
      title: words.charAt(0).toUpperCase() + words.slice(1), sub: it.title || '', streak: streakLine(streak), line: x.line, by: by(S, x), body: '',
      alt: `${KIND[it.kind]}: ${words}.`,
      text: `${it.kind === 'pr' ? 'A new personal best' : it.kind === 'level' ? 'A level up' : 'A heavier weight'} with Gradient Health.`,
    };
  }

  /* ---------------------------------------------------------------- before and after */
  // Two photos (what src/photos.js knows of each: { id, day, pose }), the earlier one first.
  function photos(S, a, b, o) {
    const x = opts(o);
    if (!a || !b || !num(a.day) || !num(b.day)) return null;
    const [p, q] = a.day <= b.day ? [a, b] : [b, a];
    const facts = [];
    if (x.bodyWeight) {
      const w0 = weightNear(S, p.day, 3), w1 = weightNear(S, q.day, 3);
      if (w0 != null && w1 != null) { const k = lb(S) ? B().LB_PER_KG : 1, d = change(w0 * k, w1 * k); facts.push(d === 0 ? 'Same weight' : `${signed(d, `${trim(Math.abs(d), 1)} ${unit(S)}`)}`); }
    }
    if (x.measures) {
      for (const [k, name] of [['waist', 'Waist'], ['armL', 'Left arm'], ['armR', 'Right arm']]) {
        const m0 = measureNear(S, p.day, k), m1 = measureNear(S, q.day, k);
        if (m0 != null && m1 != null) { const k = lb(S) ? 1 / 2.54 : 1, d = change(m0 * k, m1 * k); facts.push(`${name} ${d === 0 ? 'the same' : signed(d, `${trim(Math.abs(d), 1)} ${lb(S) ? 'in' : 'cm'}`)}`); }
      }
    }
    const gap = p.day === q.day ? 'The same day' : apart(p.day, q.day);
    return {
      layout: 'photos', eyebrow: 'My progress', date: '', title: p.day === q.day ? gap : `${gap} apart`,
      before: { id: p.id, label: x.date ? `Before · ${dated(p.day)}` : 'Before' }, after: { id: q.id, label: x.date ? `After · ${dated(q.day)}` : 'After' },
      facts, body: facts.join(' · '), streak: '', line: x.line, by: by(S, x),
      alt: p.day === q.day ? 'Two photos from the same day.' : `Before and after photos, ${gap} apart.`,
      text: 'My progress, with Gradient Health.',
    };
  }

  /* ---------------------------------------------------------------- what can be made now */
  // The layouts there's something to make of, in the order to offer them for where the composer was
  // opened from ('workout': the finish screen; 'progress'; 'photos': compare). ctx: { entry } (the
  // workout just finished), pairs: whether two photos of one pose exist.
  function available(S, day, from, ctx) {
    const c = ctx || {};
    const has = { workout: !!(c.entry || lastWorkout(S, day)), week: weekDay(S, day) != null, milestone: milestones(S).length > 0, photos: !!c.pairs };
    const order = from === 'progress' ? ['week', 'workout', 'milestone', 'photos'] : from === 'photos' ? ['photos', 'week', 'workout', 'milestone'] : ['workout', 'week', 'milestone', 'photos'];
    return order.filter((k) => has[k]);
  }
  // The switches a layout has, in the order shown: [key, label].
  function switches(S, layout) {
    const out = [];
    const name = firstName(S);
    if (layout === 'workout' || layout === 'milestone') out.push(['weights', 'Show weights lifted']);
    out.push(['date', layout === 'photos' ? 'Show the dates' : 'Show the date']);
    if (layout !== 'milestone') out.push(['bodyWeight', layout === 'photos' ? 'Show my weight change' : 'Show my body weight']);
    if (layout === 'photos') out.push(['measures', 'Show my measurements']);
    if (name) out.push(['name', `Show my name (${name})`]);
    return out;
  }

  GH.posts = { LAYOUTS, SHAPES, LINE_MAX, defaults, cleanLine, cap, big, time, apart, noLoad, exerciseRows, workouts, lastWorkout, workout, week, weekDay, milestones, milestone, photos, available, switches };
})(typeof window !== 'undefined' ? window : globalThis);
