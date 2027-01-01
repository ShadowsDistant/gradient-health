/* What a session holds and how much of it is done, in words (GH.tally): one place to count and name
 * it, for Today, Plan, the workout capsule, the player, the widgets, posts and notifications.
 *
 * Strength training goes by its sets and its exercises. 1.16's other kinds of session
 * (src/kinds.js) have no sets worth counting: a walk, intervals, a flow, core and balance go by
 * their minutes, and hold moves (a walk holds parts). A flare day, which has no sets either, goes by
 * its moves. Nothing here touches the page or changes the state.
 */
(function (G) {
  'use strict';
  const GH = G.GH || (G.GH = {});
  const B = () => GH.brain;
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many || `${one}s`}`;

  // How long, as the player says it: seconds, and minutes from two minutes up ("40 s", "21 min",
  // "2:30 min").
  function secs(v) {
    const n = Math.max(0, Math.round(Number(v) || 0));
    if (n < 120) return `${n} s`;
    return n % 60 ? `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')} min` : `${n / 60} min`;
  }
  // A step's amount: "12 reps", "40 s", "21 min".
  function amount(it, v) {
    const n = v == null ? it.target : v;
    return it.timed ? secs(n) : plural(n, 'rep');
  }

  const isWalk = (s) => !!(s && s.kind === 'walk' && (s.items || []).every((it) => it.cardio));
  // A walk at one pace, which the GPS recorder can keep as well as a timer (one with faster parts
  // needs the timer: it says when each begins).
  const steadyWalk = (s) => !!(s && s.kind === 'walk' && !s.flare && /^W-[14]$/.test(s.tier || ''));
  // How much of a workout is done: { done, total, pct, unit ('set' | 'min' | 'move'), text ("3 of 12
  // sets", "8 of 25 min", "2 of 6 moves"), say (the same, with "minutes") }. A: S.active; cut: the
  // seconds run on the step on screen (brain.doneOf, which the check-in goes by too).
  function done(A, cut) {
    let d, o;
    // (One kept by an older version, or cut short by a crash, may be short of a list: it has done none.)
    try { d = B().doneOf(A, cut); } catch (e) { d = { planned: (A.steps || []).length, doneSets: 0, pct: 0 }; }
    if (d.of != null) o = { done: d.min, total: d.of, pct: d.pct, unit: 'min' };
    else if (d.planned) o = { done: d.doneSets, total: d.planned, pct: d.pct, unit: 'set' };
    else {
      // (Both sides of a one-sided move are one move.)
      const own = (list) => list.filter((x) => x.first !== false);
      const total = own(A.steps).length, n = own(A.steps.slice(0, A.idx)).filter((x) => !x.skipped).length;
      o = { done: n, total, pct: total ? n / total : 0, unit: 'move' };
    }
    const many = o.total === 1 ? '' : 's';
    o.text = `${o.done} of ${o.total} ${o.unit === 'min' ? 'min' : o.unit + many}`;
    o.say = `${o.done} of ${o.total} ${o.unit === 'min' ? 'minute' : o.unit}${many}`;
    return o;
  }

  // What a session holds, next to its minutes: "6 exercises", "10 moves" (of another kind, or a flare
  // day's), '' for a walk, whose minutes say it all.
  function holds(s) {
    if (!s || isWalk(s)) return '';
    const ids = (list) => new Set((list || []).filter((x) => !x.cardio).map((x) => x.moveId)).size;
    if (s.kind) return plural(ids(s.items), 'move');
    const n = (s.items || []).length + (s.tests || []).length + (s.finisher ? 1 : 0);
    return n ? plural(n, 'exercise') : plural(ids(s.mobility), 'move');
  }
  // What its list is called ("See the exercises").
  const listName = (s) => (isWalk(s) ? 'parts' : s && (s.kind || !(s.items || []).length) ? 'moves' : 'exercises');

  // One of a session's items: { sets: how many times over, or null when saying it once is enough;
  // text: the amount each time }. "3 × 12 reps", "5 × 3 min", "21 min"; a walk's easy start and end:
  // "2 min at the start and at the end".
  function item(s, it) {
    const text = amount(it);
    if (!s || !s.kind) return { sets: it.sets, text };
    const order = s.order || [], i = (s.items || []).indexOf(it);
    if (it.cardio && it.sets === 2 && order.length > 2 && order[0][0] === i && order[order.length - 1][0] === i) return { sets: null, text: `${text} at the start and at the end` };
    return { sets: it.sets > 1 ? it.sets : null, text };
  }
  const itemText = (s, it) => { const x = item(s, it); return `${x.sets != null ? `${x.sets} × ` : ''}${x.text}`; };

  // A saved workout's exercises with what was done of each: [{ it (the log's own item), moveId, name,
  // amounts (one a set, the better side's), text ("3 × 12", "12, 10, 8 reps", "3 × 40 s") }]. Of
  // another kind of session a move comes once however often it came round, and a walk is the minutes
  // walked ("25 min"). reps: the word after a list of counts that are all the same, too.
  function logged(l, reps) {
    const MV = (GH.moves && GH.moves.MOVES) || {};
    const out = [], by = new Map();
    for (const it of (l && l.items) || []) {
      if (!it || !Array.isArray(it.sets)) continue;
      const bySet = new Map();
      for (const x of it.sets) { if (!x || typeof x.amount !== 'number' || !isFinite(x.amount)) continue; const prev = bySet.get(x.set); if (prev == null || x.amount > prev) bySet.set(x.set, x.amount); }
      if (!bySet.size) continue;
      const own = l.kind ? by.get(it.moveId) : null;
      if (own) { own.amounts.push(...bySet.values()); continue; }
      const m = MV[it.moveId], row = { it, moveId: it.moveId, name: m ? m.name : String(it.moveId || 'Exercise'), amounts: [...bySet.values()] };
      by.set(it.moveId, row);
      out.push(row);
    }
    for (const r of out) {
      const a = r.amounts, t = r.it.timed, same = a.every((x) => x === a[0]);
      const each = t ? secs(a[0]) : `${a[0]}${reps ? ' reps' : ''}`;
      r.text = l.kind && a.some((x) => x >= 120) ? secs(a.reduce((x, y) => x + y, 0))
        : same ? (l.kind && a.length === 1 ? each : `${a.length} × ${each}`)
          : `${a.slice(0, 5).join(', ')}${a.length > 5 ? '…' : ''} ${t ? 's' : 'reps'}`;
    }
    return out;
  }

  // Where a timed round of another kind of session is in its block: { label ("Circuit", "Floor
  // flow"), word ('round', 'part' of a walk, 'move' of a flow, core or balance), n, of }. The two
  // sides of a one-sided move are one move. (A finisher's rounds are its own: st.round, st.of.)
  function place(steps, st) {
    const it = st.item;
    if (!it || it.kind !== 'kind') return { label: 'Finisher', word: 'round', n: st.round + 1, of: st.of };
    const label = st.label || '';
    const own = (steps || []).filter((x) => x.kind === 'interval' && x.label === label && x.item.kind === 'kind');
    const word = it.cardio ? 'part' : it.group === 'conditioning' ? 'round' : 'move';
    const at = own.indexOf(st);
    return { label, word, n: Math.max(1, own.slice(0, at + 1).filter((x) => x.first !== false).length), of: Math.max(1, own.filter((x) => x.first !== false).length) };
  }

  // A light day, as Today, Plan, the widgets and a notification name it: brain.lightPlan's words
  // ({ title, walkTitle, flowTitle, walkMin, seated }) with flow (its moves), moves and mins (how long the
  // player's flow runs, its count-ins with it) and say ("a 20 minute walk and a standing flow").
  function light(S, day) {
    const b = B(), lp = b.lightPlan(S, day);
    const flow = b.mobilityFlow(S, day);
    let sec = 0;
    for (const st of b.mobilitySteps(S, day, flow)) sec += (st.target || 30) + (st.first === false ? b.switchSecs(st.item) : 3);
    const k = lp.kinds, t = k ? k.walk.t : null, f = k ? k.flow : null;
    const walk = lp.seated ? `${lp.walkMin} minutes of seated cardio${t === 'W-4' ? ' after your main meal' : ''}` : t === 'W-2' ? `an interval walk of ${Math.max(15, lp.walkMin)} minutes` : `a ${lp.walkMin} minute walk${t === 'W-4' ? ' after your main meal' : ''}`;
    const then = f === 'B-1' ? 'ten minutes of balance' : f && f !== 'M-1' && lp.flowTitle !== 'Mobility flow' ? `a ${lp.flowTitle.toLowerCase().replace(/^hips and back$/, 'hips and back flow')}` : 'a few minutes of mobility';
    return Object.assign({}, lp, { flow, moves: flow.length, mins: Math.max(1, Math.round(sec / 60)), say: `${walk} and ${then}` });
  }

  GH.tally = { secs, amount, isWalk, steadyWalk, done, holds, listName, item, itemText, logged, place, light };
})(typeof window !== 'undefined' ? window : globalThis);
