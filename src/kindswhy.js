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
  // (A seated plan's walk is cardio in the chair. Interval walks are told from plain ones.)
  function mixWords(wk, seated, all) {
    // (all: a person's week as its sessions are, where a balance day with no balance move for them is
    // a flow.)
    const n = {}, of = Object.fromEntries(Object.entries(K().KIND_OF).map(([k, v]) => [v, k]));
    for (const k of all ? all.map((s) => of[s.kind] || 'S') : wk.slots.map((s) => s.kind)) n[k] = (n[k] || 0) + 1;
    const parts = n.S ? [plural(n.S, 'strength workout')] : [];
    const name = (k) => (k === 'W' && seated ? 'seated cardio session' : NAME[k]);
    for (const k of ['I', 'W', 'F', 'C', 'B']) if (n[k]) parts.push(n[k] === 1 ? `${k === 'I' ? 'an' : 'a'} ${name(k)}` : plural(n[k], name(k)));
    return joinList(parts);
  }

  // R18: under 45 minutes a week, what the plan can't do and the one change that adds most. null
  // otherwise. (The one change: a day more, or the next step up the minutes scale, whichever adds
  // more minutes a week; the coach offers it after two kept weeks.)
  function limits(wk, p) {
    if (!wk || !wk.tiny) return null;
    // (The week as it's planned: a smaller start's own days and minutes, which come back by themselves.)
    const D = wk.D, Mn = wk.M;
    const total = D * Mn;
    const off = !p || p.lightDays !== false ? (seatedOf(p) ? 'the seated cardio on your other days' : 'the walks on your other days') : null;
    const what = {
      fat: `With ${total} minutes a week, this plan keeps your muscle and strength while you lose weight. The fat loss itself will come mostly from food${off ? ` and from ${off}` : ''}.`,
      muscle: `${total} minutes a week sits at the bottom of what builds muscle, so expect slow progress.`,
      strength: `${total} minutes a week keeps your strength coming, slowly.`,
      fitter: `${total} minutes a week keeps your fitness from slipping.${off ? ` ${cap(off)} ${seatedOf(p) ? 'is' : 'are'} what build${seatedOf(p) ? 's' : ''} it.` : ''}`,
      mobility: `${total} minutes a week is a start, and too little to change much yet.`,
      consistent: `${total} minutes a week is a start that keeps the habit going.`,
    }[wk.row] || `${total} minutes a week is a start.`;
    if (wk.shrunk) return what;
    const next = MINUTES.find((m) => m > Mn);
    const addDay = D < 6 ? Mn : 0;
    const addMin = next ? (next - Mn) * D : 0;
    const ord = ['', '', 'second', 'third', 'fourth', 'fifth', 'sixth'];
    const change = addDay >= addMin && addDay > 0 ? `A ${ord[D + 1]} day would help most` : addMin > 0 ? `${next - Mn} more minutes a session would help most` : null;
    return change ? `${what} ${change}.` : what;
  }
  const cap = (t) => t[0].toUpperCase() + t.slice(1);
  const seatedOf = (p) => !!(B() && B().seatedPlan && B().seatedPlan(p));

  // lines(wk, p, x): the week's choices with the answer behind each, as { id, fields, text }: fields
  // name the answers (src/person.js keeps a model to the ones it may use). x, for a person's own week:
  // { S, day, sessions (its strength sessions, built) }; without it (set-up) the week is the one the
  // answers predict, from the start.
  // Every line says only what the week holds: each claim is checked here against the week it
  // describes, and test/plans.mjs reads them against the sessions, for hundreds of people.
  // (Under 18, or lean for their height, nothing about losing weight, GH.health.noLoss: a Lose fat goal
  // is "your goal".)
  function lines(wk0, p, x) {
    if (!wk0) return [];
    const wk = wk0.row === 'fat' && GH.health && GH.health.noLoss({ profile: p || {} }) ? Object.assign({}, wk0, { row: 'yours' }) : wk0;
    const r = new Set(wk.rules || []);
    const q = K().answers(p || {});
    const seated = seatedOf(p);
    const o = x || {};
    const out = [];
    // (A line in a seated plan's words says that it's one, so it's a line about a condition: src/
    // person.js keeps those on the phone.)
    const add = (id, fields, text) => out.push({ id: `kinds-${id}`, fields: seated && !fields.includes('conditions') ? fields.concat('conditions') : fields, text });
    const ks = wk.slots.filter((s) => s.kind !== 'S');
    const gate = wk.gate || null, I = gate ? gate.intervals : { max: 'I-2', top: 2 };
    const now17 = !o.S || B().from17(o.S, o.day);
    const lightOn = !p || p.lightDays !== false, lightDays = lightOn && wk.slots.length < 7;
    const circuits = ks.some((s) => s.kind === 'I');
    // The goal's mix (B5 step 3). (A balance session is there for their age or a condition.)
    if (ks.length) add('mix', ['goals', 'days'].concat(ks.some((s) => s.kind === 'B') ? ['age', 'conditions'] : []), `${GOAL[wk.row] ? `Your goal is ${GOAL[wk.row]}` : 'For your goal'}, ${GOAL[wk.row] ? 'so ' : ''}your week has ${mixWords(wk, seated, o.all)}.`);
    // R2, P8: the strength floor. (dense: as a circuit, which 1.17's sessions are: src/brain.js.)
    const ring = (o.sessions || []).filter((s) => s.circuit).length, strength = (o.sessions || []).length;
    const dense = wk.dense && (!p || !p.prefs || p.prefs.supersets !== false);
    const asCircuits = !dense ? null : !now17 ? 'later' : !o.S || ring === strength ? 'all' : ring ? 'some' : 'none';
    if (r.has('P8')) {
      const lite = wk.slots.some((s) => s.addon && s.addon.lite);
      if (asCircuits === 'all' || asCircuits === 'some') add('floor', ['likes'], `You didn't pick strength workouts, so strength comes as circuits with short rests${asCircuits === 'some' ? ' on the days with enough exercises for one' : ''}. Two a week stay whatever you pick: they keep muscle and bone.`);
      else if (lite) add('floor', ['likes'], 'You didn\'t pick strength workouts, so strength comes as a shorter part with what you like after it. Two a week stay whatever you pick: they keep muscle and bone.');
      else add('floor', ['likes', 'goals'], `You didn't pick strength workouts, but ${DOING[wk.row] || 'your goal'} needs them, so ${ks.length ? 'two or more stay in your week' : 'your workout days stay strength'}.`);
    }
    else if (r.has('floor')) add('floor', ['goals'], 'Strength stays twice a week whatever else is in your week: it keeps muscle and bone.');
    // Size (Z1 to Z4).
    if (r.has('Z1')) add('size', ['sure'], `A smaller start, ${plural(wk.D, 'day')} of ${wk.M} minutes, because you're not sure about two workouts next week. Your ${wk.chosen.days} days of ${wk.chosen.minutes} minutes come back after two weeks done as planned, or with one tap.`);
    if (r.has('Z2')) add('time', ['blocker'], `Every workout has a shorter version on Today${wk.snacks && wk.snacks.on && !r.has('P7') ? ', and exercise snacks are on,' : ''} because time is what gets in the way.`);
    if (r.has('Z4')) {
      const s = wk.slots.find((y) => y.addon && !y.addon.lite && (y.addon.t === 'M-2' || y.addon.t === 'W-3'));
      if (s && (!o.sessions || o.sessions.some((y) => (y.mobility || []).some((mb) => mb.addon || mb.addonSec)))) add('addon', ['minutes'], `Your ${wk.M} minutes are about ${s.budget} of strength, then ${s.addon.min} of ${s.addon.t === 'W-3' ? 'steady cardio' : seated || (gate && gate.flow.standing) ? 'easy stretching' : 'stretching for your hips and back'}.${s.addon.min >= 10 ? ' Shorter blocks are easier to keep up.' : ''}`);
    }
    // The breath answer (P1 to P3) and the gates on intervals. The ladder's step as it stands.
    const step = o.S ? Math.max(0, Math.min(I.top == null ? 2 : I.top, ((o.S.kindProg || {}).i || {}).step || 0)) : 0;
    const [work, easy] = K().LADDER[step];
    const walks = seated ? 'Seated cardio' : 'Walks';
    if (r.has('P1')) add('breath', ['breath', 'goals'], wk.row === 'fitter' && !seated ? 'Interval walks at a brisk pace instead of circuits, because you\'d rather keep it comfortable. You can switch circuits on later in Your answers.' : `${walks} at your own pace instead of intervals, because you'd rather keep it comfortable.${wk.row === 'fat' && !seated ? ' Walks and intervals take off the same fat; walks just take a little longer.' : ''}`);
    else if (r.has('P3')) add('breath', ['breath', 'experience'], `Harder intervals, ${step >= 2 ? '40 seconds on and 20' : '30 seconds on and 30'} easy, because you like pushing hard.`);
    else if (r.has('P3:first') && circuits) add('breath', ['breath'], I.max === 'I-2' && ['lt1', '1to3', '3plus'].includes((p || {}).experience) && !(wk.x && wk.x.kweeks >= 2) ? 'Low-impact circuits for your first two weeks, then harder intervals, because you like pushing hard.' : `Low-impact circuits, ${work} seconds on and ${easy} easy, as the way in to pushing hard.`);
    else if (r.has('P2') && circuits) add('breath', ['breath'], `Short low-impact circuits, ${work} seconds on and ${easy} easy${step ? '' : ' to start'}, because you're fine with short bursts.`);
    if (r.has('gate:wait')) add('wait', ['conditions'], `Intervals wait until you've done 4 weeks of sessions: ${seated ? 'seated cardio' : 'walks'} till then.`);
    else if (I.max === 'I-3' && !r.has('P1') && ks.some((s) => s.tier === 'W-2') && !r.has('P5:walk') && !seated) add('gentle', ['conditions', 'age'], `Interval walks instead of circuits: ${I.effort === 'brisk' ? 'nothing harder than a brisk pace for you' : 'walking is the impact that suits you'}.`);
    // Likes (P4 to P7), boredom, soreness, breaks (P9 to P11).
    if (r.has('P4') && !r.has('P8')) {
      if (asCircuits) {
        const heavy = (o.sessions || []).some((s) => s.items.some((it) => it.heavy));
        add('circuits', ['likes'], asCircuits === 'later' ? 'From Monday your strength workouts run as circuits with short rests, because you\'d look forward to fast circuits.'
          : asCircuits === 'none' ? 'You\'d look forward to fast circuits: your strength workouts are too short for one yet, so their exercises go in pairs, back to back.'
            : `Your strength workouts run as circuits with short rests${heavy ? ' once the main lifts are done' : ''}${asCircuits === 'some' ? ', on the days with enough exercises for one' : ''}, because you'd look forward to fast circuits. They still count as strength.`);
      } else if (ks.some((s) => s.tier === 'I-1' || s.tier === 'I-2')) add('circuits', ['likes'], 'A circuit day, because you\'d look forward to fast circuits.');
    }
    if (r.has('P5') && (lightDays || (r.has('P5:walk') && !seated && ks.some((s) => s.tier === 'W-2')))) add('walks', ['likes'], [lightDays ? `Your light days start with ${seated ? 'seated cardio' : 'a walk'}, because you'd look forward to ${seated ? 'easy cardio' : 'walks'}.` : '', r.has('P5:walk') && !seated && ks.some((s) => s.tier === 'W-2') ? `${r.has('P1') ? 'One workout-day walk has quicker minutes in it, at a pace that suits you' : 'One interval session is an interval walk'}${lightDays ? ', for the same reason' : ', because you\'d look forward to walks'}.` : ''].filter(Boolean).join(' '));
    const by = (wk.light && wk.light.by) || {};
    const plainLight = [0, 1, 2, 3, 4, 5, 6].filter((d) => !wk.slots.some((s) => s.wd === d) && !(by[d] && by[d].flow)).length;
    if (r.has('P6') && lightOn && plainLight) add('flows', ['likes'], `${Object.values(by).some((y) => y.flow) ? 'Most of your' : 'Your'} light days have ${seated ? 'seated stretches' : 'a standing flow'}, because you'd look forward to stretching and flows.`);
    if (r.has('P7')) add('snacks', ['likes', 'blocker'], `Exercise snacks on days without a workout, a minute or two twice a day, because ${q.likes.includes('bursts') ? 'you\'d look forward to short bursts' : q.blocker === 'time' ? 'time is what gets in the way' : 'your week is short'}.`);
    // (The optional day turns where its row has one and there are kinds to turn through; the second
    // exercises from 1.17's sessions on.)
    if (r.has('P9')) {
      const turns = [...r].some((id) => /^pick:/.test(id));
      const what = [turns ? `${now17 ? 'the' : 'The'} day that isn't strength` : '', now17 ? 'your second exercises' : ''].filter(Boolean);
      if (what.length) add('bored', ['blocker'], `${cap(joinList(what))} change${what.length === 1 && turns ? 's' : ''} each week, because you get bored. Your main exercises stay the same so you can see them improve.`);
    }
    if (r.has('P10') && !((wk.x && wk.x.weeks) >= 4)) add('sore', ['blocker'], 'An easier start: 4 weeks of lighter sessions, because it can feel too hard or too sore.');
    if (r.has('P11')) add('restart', ['blocker'], `Miss a workout and the next day offers ${wk.snacks && wk.snacks.tiers.includes('S-3') ? 'a 4-minute strength snack' : 'a one-minute exercise snack'}, because a break can be hard to come back from.`);
    // Age and health (step 4).
    if (r.has('O1') || r.has('O3')) {
      // (A person's week is counted off its sessions: what a balance day could hold isn't always there.)
      const fams = (s) => (s.items || []).concat(s.mobility || []).some((it) => it.fam === 'balance' || ((GH.moves.MOVES[it.moveId] || {}).family === 'balance'));
      const n = (o.all ? o.all.filter((s) => s.kind === 'balance' || (s.tiers || []).includes('B-1') || fams(s)) : wk.slots.filter((s) => s.kind === 'B' || s.bal || (s.addon && s.addon.t === 'B-1'))).length + (lightOn ? Object.values(by).filter((y) => y.flow === 'B-1').length : 0);
      if (n) add('balance', ['age', 'conditions'], `Balance practice ${n === 1 ? 'once a week' : `on ${n} days`}${r.has('O3') ? `, always ${seated ? 'sitting down' : 'next to a counter or a sturdy chair'}` : ''}.${seated ? '' : ' Balance work cuts falls.'}`);
    }
    if (r.has('O4')) add('diabetes', ['conditions'], lightDays ? `Strength on 3 days at most, with something lighter on the days between, and your light-day ${seated ? 'cardio' : 'walks'} come${seated ? 's' : ''} after your main meal.` : 'Strength on 3 days at most, spread through the week.');
    if (r.has('O5')) {
      const n = (lightOn ? 7 - wk.slots.length : 0) + wk.slots.filter((s) => s.kind === 'W' || (s.addon && s.addon.t === 'W-1')).length;
      if (n >= 2) add('back', ['conditions'], `${n === 2 ? 'Two' : 'At least 3'} ${seated ? 'sessions of easy cardio' : 'walks'} a week${seated ? '.' : ', as walking helps keep low back pain from coming back.'}`);
    }
    if (r.has('O8') && lightOn && wk.light && wk.light.flow === 'M-2' && plainLight) add('bare', ['equipment', 'goals'], 'Longer stretching on your light days: training with body weight alone does less for how far you can move.');
    // What the first weeks changed (T1).
    for (const id of wk.rules || []) { const m = /^T1:(\w)>(\w)$/.exec(id); if (m && ks.some((s) => s.kind === m[2])) add(`swap-${m[1]}`, [], `The ${NAME[m[1]] || 'session'} became a ${m[2] === 'W' && seated ? 'seated cardio session' : NAME[m[2]] || 'session'} after you skipped it two weeks running.`); }
    const lim = limits(wk, p);
    if (lim) add('limits', ['days', 'minutes'], lim);
    return out;
  }

  // facts(S, day, sessions): the same for a person's week (personalFacts), nothing before the kinds
  // start. sessions: the week's, built, where the caller has them.
  function facts(S, day, sessions) {
    const k = K(), b = B();
    if (!k || !S || !S.profile || !k.on(S, day)) return [];
    const ws = b.weekStart(day);
    let list = sessions;
    if (!list) { const cal = b.calendar(S, day), w = cal.weeks[ws]; list = w ? w.sessions.filter((x) => !x.dropped && x.day != null).map((x) => b.buildSession(S, x.day, x.tpl, { cal, noReadiness: true })) : []; }
    return lines(k.week(S, ws), S.profile, { S, day, all: list, sessions: list.filter((s) => !s.kind && !s.flare && !s.light) });
  }

  // The predicted week, day by day, for set-up's reveal: [{ wd, kind, title }] for a state's week.
  function days(S, ws) {
    const b = B();
    return b.weekTemplate(S, ws).map((t) => ({ wd: t.offset, kind: t.kind || 'S', title: t.title || b.templateTitle(t.units) }));
  }

  GH.kindsWhy = { lines, facts, limits, mixWords, days };
})(typeof window !== 'undefined' ? window : globalThis);
