/* Why a week holds the kinds it does, in plain words (GH.kindsWhy), 1.16.
 *
 * src/kinds.js predicts the week from set-up's answers as rules (the decision table of the 1.16
 * research, B5, and its conflict order, B6) and notes each rule it used (wk.rules). This turns those
 * notes into lines that name the answer behind each choice ("Walks on your off days because you
 * chose Lose fat and said you'd rather keep it comfortable", B7), and says what a week under 45
 * minutes can't do and the one change that would add most (R18). Set-up's reveal shows them, Why
 * this plan lists them (GH.optimizer.personalFacts), and the coaches read them as facts.
 *
 * It loads with set-up, the review, the person's facts and the plan builder (scripts/build.mjs), not
 * with the page: nothing the first frame needs. Loading it twice is harmless.
 *
 * Claims stay modest where the research's confidence is Low: these lines say what the plan does and
 * which answer chose it, not what it will achieve.
 */
(function (G) {
  'use strict';
  const GH = G.GH || (G.GH = {});
  const K = () => GH.kinds;
  const B = () => GH.brain;

  const GOAL = { muscle: 'Build muscle', strength: 'Get stronger', fat: 'Lose fat', fitter: 'Get fitter', mobility: 'Move better', consistent: 'Stay consistent' };
  const DOING = { muscle: 'building muscle', strength: 'getting stronger', fat: 'losing fat', fitter: 'getting fitter', mobility: 'moving better', consistent: 'staying consistent' };
  const NAME = { I: 'interval session', W: 'walk', F: 'mobility flow', C: 'core session', B: 'balance session' };
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const joinList = (a) => (a.length <= 1 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
  const MINUTES = [10, 15, 20, 30, 45, 60];

  // The week's mix in words: "2 strength workouts, an interval session and a walk".
  function mixWords(wk) {
    const n = {};
    for (const s of wk.slots) n[s.kind] = (n[s.kind] || 0) + 1;
    const parts = [plural(n.S || 0, 'strength workout')];
    for (const k of ['I', 'W', 'F', 'C', 'B']) if (n[k]) parts.push(n[k] === 1 ? `${k === 'I' ? 'an' : 'a'} ${NAME[k]}` : plural(n[k], NAME[k]));
    return joinList(parts);
  }

  // R18: under 45 minutes a week, what the plan can't do and the one change that adds most. null
  // otherwise. (The one change: a day more, or the next step up the minutes scale, whichever adds
  // more minutes a week; the coach offers it after two kept weeks.)
  function limits(wk) {
    if (!wk || !wk.tiny) return null;
    const D = wk.chosen ? wk.chosen.days : wk.D, Mn = wk.chosen ? wk.chosen.minutes : wk.M;
    const total = D * Mn;
    const what = {
      fat: `With ${total} minutes a week, this plan keeps your muscle and strength while you lose weight. The fat loss itself will come mostly from food and from the walks on your other days.`,
      muscle: `${total} minutes a week sits at the bottom of what builds muscle, so expect slow progress.`,
      strength: `${total} minutes a week keeps your strength coming, slowly.`,
      fitter: `${total} minutes a week keeps your fitness from slipping. The walks on your other days are what build it.`,
      mobility: `${total} minutes a week is a start, and too little to change much yet.`,
      consistent: `${total} minutes a week is a start that keeps the habit going.`,
    }[wk.row] || `${total} minutes a week is a start.`;
    const next = MINUTES.find((m) => m > Mn);
    const addDay = D < 6 ? Mn : 0;
    const addMin = next ? (next - Mn) * D : 0;
    const ord = ['', '', 'second', 'third', 'fourth', 'fifth', 'sixth'];
    const change = addDay >= addMin && addDay > 0 ? `A ${ord[D + 1]} day would help most` : addMin > 0 ? `${next - Mn} more minutes a session would help most` : null;
    return change ? `${what} ${change}.` : what;
  }

  // lines(wk, p): the week's choices with the answer behind each, as { id, fields, text }: fields
  // name the answers (src/person.js keeps a model to the ones it may use).
  // (Under 18, or lean for their height, nothing about losing weight, GH.health.noLoss: a Lose fat goal
  // is "your goal".)
  function lines(wk0, p) {
    if (!wk0) return [];
    const wk = wk0.row === 'fat' && GH.health && GH.health.noLoss({ profile: p || {} }) ? Object.assign({}, wk0, { row: 'yours' }) : wk0;
    const r = new Set(wk.rules || []);
    const q = K().answers(p || {});
    const out = [];
    const add = (id, fields, text) => out.push({ id: `kinds-${id}`, fields, text });
    const ks = wk.slots.filter((s) => s.kind !== 'S');
    // The goal's mix (B5 step 3). (A balance session is there for their age or a condition.)
    if (ks.length) add('mix', ['goals', 'days'].concat(ks.some((s) => s.kind === 'B') ? ['age', 'conditions'] : []), `Your week: ${mixWords(wk)}, ${GOAL[wk.row] ? `because you chose ${GOAL[wk.row]}` : 'for your goal'}.`);
    // R2, P8: the strength floor.
    if (r.has('P8')) {
      const lite = wk.slots.some((s) => s.addon && s.addon.lite);
      if (wk.dense || lite) add('floor', ['likes'], `You didn't pick strength workouts, so strength comes ${wk.dense ? 'as circuits with short rests' : 'as a shorter part with what you like after it'}. Two a week stay whatever you pick: they keep muscle and bone.`);
      else add('floor', ['likes', 'goals'], `You didn't pick strength workouts, but ${DOING[wk.row] || 'your goal'} needs them, so your workout days stay strength. What you like fills the days between.`);
    }
    else if (r.has('floor')) add('floor', ['goals'], 'Strength stays twice a week whatever else is in your week: it keeps muscle and bone.');
    // Size (Z1 to Z4).
    if (r.has('Z1')) add('size', ['sure'], `A smaller start, ${plural(wk.D, 'day')} of ${wk.M} minutes, because you're not sure about two workouts next week. Your ${wk.chosen.days} days of ${wk.chosen.minutes} minutes come back after two weeks done as planned, or with one tap.`);
    if (r.has('Z2')) add('time', ['blocker'], 'Every session has a 10-minute version on Today, and exercise snacks are on, because time is what gets in the way.');
    if (r.has('Z4')) { const s = wk.slots.find((x) => x.addon && x.addon.min === 10); if (s) add('addon', ['minutes'], `Your ${wk.M} minutes are about ${s.budget} of strength, then 10 of ${s.addon.t === 'M-2' ? 'stretching for your hips and back' : 'steady cardio'}. Shorter blocks are easier to keep up.`); }
    // The breath answer (P1 to P3) and the gates on intervals.
    if (r.has('P1')) add('breath', ['breath', 'goals'], wk.row === 'fitter' ? 'Interval walks at a brisk pace instead of circuits, because you\'d rather keep it comfortable. You can switch circuits on later in Your answers.' : `Walks at your own pace instead of intervals, because you'd rather keep it comfortable.${wk.row === 'fat' ? ' Walks and intervals take off the same fat; walks just take a little longer.' : ''}`);
    else if (r.has('P3')) add('breath', ['breath', 'experience'], 'Harder intervals, 30 seconds on and 30 easy, because you like pushing hard.');
    else if (r.has('P3:first')) add('breath', ['breath'], 'Low-impact circuits for your first two weeks, then harder intervals, because you like pushing hard.');
    else if (r.has('P2') && ks.some((s) => s.kind === 'I')) add('breath', ['breath'], 'Short low-impact circuits, 20 seconds on and 40 easy to start, because you\'re fine with short bursts.');
    if (r.has('gate:wait') || (wk.gate && wk.gate.intervals.max == null && ks.some((s) => s.kind === 'W'))) add('wait', ['conditions'], 'Intervals wait until you\'ve done 4 weeks of sessions: walks till then.');
    else if (wk.gate && wk.gate.intervals.max === 'I-3' && (wk.gate.rows || []).length) add('gentle', ['conditions', 'age'], 'Interval walks instead of circuits: nothing harder than a brisk pace for you.');
    // Likes (P4 to P7), boredom, soreness, breaks (P9 to P11).
    if (r.has('P4') && !r.has('P8')) add('circuits', ['likes'], wk.dense ? 'Your strength workouts run as circuits with short rests, because you\'d look forward to fast circuits. They still count as strength.' : 'A circuit day, because you\'d look forward to fast circuits.');
    if (r.has('P5')) add('walks', ['likes'], `Your light days start with a walk, because you'd look forward to walks.${ks.some((s) => s.tier === 'W-2') && (wk.row === 'fat' || wk.row === 'fitter') ? ' One interval session is an interval walk for the same reason.' : ''}`);
    if (r.has('P6')) add('flows', ['likes'], 'Your light days have a standing flow, because you\'d look forward to stretching and flows.');
    if (r.has('P7')) add('snacks', ['likes', 'blocker'], `Exercise snacks on days without a workout, a minute or two twice a day, because ${q.likes.includes('bursts') ? 'you\'d look forward to short bursts' : q.blocker === 'time' ? 'time is what gets in the way' : 'your week is short'}.`);
    if (r.has('P9')) add('bored', ['blocker'], 'The days that aren\'t strength change kind each week, because you get bored. Your strength moves stay the same so you can see them improve.');
    if (r.has('P10')) add('sore', ['blocker'], 'An easier start: 4 weeks of lighter sessions, because it can feel too hard or too sore.');
    if (r.has('P11')) add('restart', ['blocker'], 'Miss a workout and the next day offers a 4-minute strength snack, because a break can be hard to come back from.');
    // Age and health (step 4).
    if (r.has('O1') || r.has('O3')) add('balance', ['age', 'conditions'], `Balance practice on 3 days${r.has('O3') ? ', always next to a counter or a sturdy chair' : ''}. Balance work cuts falls.`);
    if (r.has('O4')) add('diabetes', ['conditions'], 'Sessions spread out so no more than 2 days pass without one, and your light-day walks come after your main meal.');
    if (r.has('O5')) add('back', ['conditions'], 'At least 3 walks a week, as walking helps keep low back pain from coming back.');
    if (r.has('O8')) add('bare', ['equipment', 'goals'], 'Longer stretching on your light days: training with body weight alone does less for how far you can move.');
    // What the first weeks changed (T1).
    for (const id of wk.rules || []) { const m = /^T1:(\w)>(\w)$/.exec(id); if (m) add(`swap-${m[1]}`, [], `The ${NAME[m[1]] || 'session'} became a ${NAME[m[2]] || 'session'} after you skipped it two weeks running.`); }
    const lim = limits(wk);
    if (lim) add('limits', ['days', 'minutes'], lim);
    return out;
  }

  // facts(S, day): the same for a person's week (personalFacts), nothing before the kinds start.
  function facts(S, day) {
    const k = K();
    if (!k || !S || !S.profile || !k.on(S, day)) return [];
    return lines(k.week(S, B().weekStart(day)), S.profile);
  }

  // The predicted week, day by day, for set-up's reveal: [{ wd, kind, title }] for a state's week.
  function days(S, ws) {
    const b = B();
    return b.weekTemplate(S, ws).map((t) => ({ wd: t.offset, kind: t.kind || 'S', title: t.title || b.templateTitle(t.units) }));
  }

  GH.kindsWhy = { lines, facts, limits, mixWords, days };
})(typeof window !== 'undefined' ? window : globalThis);
