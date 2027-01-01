// The plans of 1.17, as a coach would read them. First, that someone from before keeps the weeks
// 1.16.1 planned for them until the Monday after they update, to the set and the rep. Then one check
// for each thing 1.17 set out to put right (the numbers are the release plan's, 2.B), each of which
// fails on 1.16.1. Then sixty people of every kind trained for twelve weeks, doing what they're
// asked, falling short or missing workouts, with every week held to what a coach would expect of it
// and Why this plan held to the week (test/coachrules.mjs, which test/combos.mjs holds over its grid
// of every combination of answers too).
//
// Usage: node test/plans.mjs [--only=id,id] [--quick]
import { before17, load, check, section, done } from './lib.mjs';
import { PEOPLE, RECORDED, V1161, MON, FULL, SMALL, kit, start, train, record } from './plansfixture.mjs';
import { readWeek, readWhy, KNEE, PULL, HOUSEHOLD, CRUNCH } from './coachrules.mjs';

const GH = load('src/data/moves.js', 'src/data/moves-access.js', 'src/data/science.js', 'src/data/howto.js', 'src/engine/pose.js', 'src/brain.js', 'src/access.js', 'src/store.js', 'src/customplan.js', 'src/kindswhy.js', 'src/planweek.js', 'src/notify.js');
const B = GH.brain, M = GH.moves.MOVES, K = GH.kinds, O = GH.optimizer;
const args = process.argv.slice(2);
const ONLY = ((args.find((a) => a.startsWith('--only=')) || '').split('=')[1] || '').split(',').filter(Boolean);
const QUICK = args.includes('--quick');
const LB = B.LB_PER_KG;
const lb = (it) => (it.load && it.load.kg != null ? Math.round(it.load.kg * LB) : null);
// One of the numbered things: fn returns what's wrong (nothing, or an empty list, when it holds).
const item = (n, what, fn) => { let bad; try { bad = fn(); } catch (e) { bad = e.stack.split('\n').slice(0, 2).join(' '); } check(`${n}. ${what}`, !bad || (Array.isArray(bad) && !bad.length), Array.isArray(bad) ? bad.slice(0, 5) : bad); };
const person = (p) => start(GH, p);
const played = new Map();
// Twelve weeks of one of the people, each played once.
function weeks(id, o) { const k = id + JSON.stringify(o || {}); if (!played.has(k)) { const S = person(PEOPLE[id].p); played.set(k, train(GH, S, 12, o)); } return played.get(k); }
const strength = (r) => r.sessions.filter((x) => x.s && !x.s.kind && !x.s.light);
const moves = (x) => x.s.items.filter((it) => it.kind === 'move' && !it.skill);
const inWeek = (r, w) => r.sessions.filter((x) => x.week === w && x.s);
const WEEKS = Array.from({ length: 12 }, (_, i) => i + 1);

/* ------------------------------------------------------------------ nobody's week shifts */
section('Someone from before keeps the weeks they had');
for (const id of Object.keys(RECORDED)) {
  const now = record(GH, id, { old: true }), was = V1161[id];
  const at = was.findIndex((l, i) => l !== now[i]);
  check(`${id}: ${RECORDED[id]} weeks as 1.16.1 planned them, set for set, and what it said after each`, at < 0 && now.length === was.length, at < 0 ? [now.length, was.length] : [was[at], now[at]]);
}
{
  // Updated in the third week: that week ends as it was, and the new sessions start on the Monday.
  const S = start(GH, PEOPLE.vet_gym.p, { old: true, from: MON + 14 });
  const r = train(GH, S, 3);
  const lines = V1161.vet_gym.filter((l) => /^w[12] /.test(l) && !/light:/.test(l)).length;
  const early = r.sessions.filter((x) => x.week < 3), late = r.sessions.filter((x) => x.week === 3);
  check('and the new sessions start on the Monday they were due', early.length === lines && !early.some((x) => x.s.items.some((it) => it.heavy || it.ramp)) && late.some((x) => x.s.items.some((it) => it.heavy)), [early.length, lines, late.map((x) => x.s.items.filter((it) => it.heavy).length)]);
  // A state saved by 1.16.1 has no start date: loading it sets next Monday.
  const old = before17(B, PEOPLE.vet_gym.p, null, MON - 21); delete old.sessionsFrom;
  const real = Date.now;
  Date.now = () => (MON + 2) * B.DAY_MS + 12 * 3600000;
  for (const fn of GH.migrations || []) fn(old);
  Date.now = real;
  check('a saved plan from before starts them the Monday after its first day on 1.17', B.from17(old, MON + 2) === false && B.from17(old, MON + 7) === true && old.sessionsFrom === MON + 7, old.sessionsFrom);
  const neu = person(PEOPLE.vet_gym.p);
  check('and someone new has them at once', B.from17(neu, MON) === true && neu.sessionsFrom === MON, neu.sessionsFrom);
}

{
  // Why this plan in the week someone updates, which is 1.16.1's still: true of that week too.
  const wrong = [];
  for (const id of Object.keys(PEOPLE)) {
    const S = start(GH, PEOPLE[id].p, { old: true, from: MON + 7 }), cal = B.calendar(S, MON);
    const live = cal.weeks[MON].sessions.filter((x) => !x.dropped && x.day != null), days = live.map((x) => x.day);
    const built = live.map((x) => B.buildSession(S, x.day, x.tpl, { cal, noReadiness: true }));
    const light = S.profile.lightDays === false ? [] : [0, 1, 2, 3, 4, 5, 6].map((i) => MON + i).filter((d) => !days.includes(d)).map((day) => ({ day, plan: B.lightPlan(S, day) }));
    const why = O.explain(S, MON);
    readWhy(GH, S, MON, built, [why.headline].concat(why.reasons), id, (rule, d) => wrong.push(d), light);
  }
  check('and Why this plan is true of the week they\'re in until then', !wrong.length, wrong.slice(0, 8));
}

/* ------------------------------------------------------------------ one by one */
section('What 1.17 put right');
item(1, 'doing exactly what\'s asked brings a harder version at home, more weight at a gym and longer holds', () => {
  const bad = [];
  const push = weeks('push10'), rungs = GH.moves.LADDERS.push.rungs;
  const seen = [...new Set(strength(push).flatMap(moves).filter((it) => it.fam === 'push').map((it) => it.moveId))];
  if (seen.length < 2 || rungs.indexOf(seen[seen.length - 1]) <= rungs.indexOf(seen[0])) bad.push(`push-ups at home stay at ${seen}`);
  const ups = (id) => weeks(id).sessions.flatMap((x) => x.lines.map((l) => l.text)).filter((t) => /→/.test(t)).length;
  const levels = (id) => Object.entries(weeks(id).S.prog).filter(([, v]) => v.level || v.best).length;
  for (const id of ['push10', 'm82_right', 'onoff_gym', 'nokit']) if (ups(id) < 15) bad.push(`${id}: ${ups(id)} steps up in 12 weeks, over ${levels(id)} ladders`);
  const gym = strength(weeks('onoff_gym')).flatMap(moves).filter((it) => it.load && it.load.key === 'bb');
  const first = {}, last = {};
  for (const it of gym) { first[it.moveId] = first[it.moveId] || lb(it); last[it.moveId] = lb(it); }
  for (const id of Object.keys(first)) if (gym.filter((it) => it.moveId === id).length >= 8 && !(last[id] > first[id] * 1.1)) bad.push(`${id} ${first[id]} → ${last[id]} lb`);
  const holds = strength(weeks('nokit')).flatMap(moves).filter((it) => it.timed && it.group === 'abs');
  if (holds.length > 6 && !(new Set(holds.map((it) => `${it.moveId}${it.target}`)).size > 3)) bad.push(`holds: ${[...new Set(holds.map((it) => `${it.moveId} ${it.target}`))]}`);
  return bad;
});
item(1, 'and the interval sessions too: "1 or 2 left" twice moves them on', () => {
  const r = weeks('fat_i');
  const steps = r.sessions.filter((x) => x.s.kind === 'intervals').map((x) => (x.steps.find((st) => st.kind === 'interval' && st.item.group === 'conditioning') || {}).work);
  return Math.max(...steps) > steps[0] ? null : `seconds on: ${steps}`;
});
item(2, 'twelve perfect weeks of a barbell squat climb: never "stalled", never swapped', () => {
  const bad = [];
  for (const id of ['str_nov', 'str_gym460', 'vet_gym', 'str_gym345']) {
    const r = weeks(id), all = strength(r).flatMap((x) => moves(x).map((it) => Object.assign({ w: x.week }, it)));
    const sq = all.filter((it) => it.fam === 'squatG'), ids = [...new Set(sq.map((it) => it.moveId))];
    const main = sq.filter((it) => it.moveId === ids[0]);
    if (!sq.length) { bad.push(`${id}: no squat`); continue; }
    if (sq[sq.length - 1].moveId !== ids[0] || main.length < sq.length * 0.9) bad.push(`${id}: ${ids}`);
    const perc = lb(main[main.length - 1]) / lb(main[0]);
    if (!(perc >= 1.12)) bad.push(`${id}: ${main[0].moveId} ${lb(main[0])} → ${lb(main[main.length - 1])} lb`);
    const stuck = r.sessions.flatMap((x) => x.lines).filter((l) => /no progress/.test(l.why || ''));
    if (stuck.length) bad.push(`${id}: ${stuck.map((l) => l.text)}`);
  }
  return bad;
});
item(3, '"+1 set a week" is only said when the week has it', () => {
  const bad = []; let said = 0, kept = 0;
  for (const id of ['m82_right', 'owner', 'w58_right', 'never30_gym', 'hotel_legs', 'push10', 'legR', 'one_db', 'full_arms', 'str_gym460']) {
    const done = {};
    const count = (list, gs) => list.filter((it) => gs.includes(it.group) && it.kind === 'move' && !it.skill).reduce((a, it) => a + it.sets, 0);
    const S = person(PEOPLE[id].p);
    const r = train(GH, S, 11, { each: (St, day, s) => { done[day] = s.items.map((it) => ({ group: it.group, sets: it.sets, kind: it.kind, skill: it.skill })); }, after: (St, day, lines) => {
      for (const l of lines) {
        const m = /^(.+?):? \+(\d) set/.exec(l.text);
        if (!m) continue;
        const ws = B.weekStart(day), week = (w) => Object.keys(done).map(Number).filter((d) => d >= w && d < w + 7).flatMap((d) => done[d]);
        const cal = B.calendar(St, day), rest = cal.weeks[ws].sessions.filter((x) => !x.dropped && x.day > day).flatMap((x) => B.buildSession(St, x.day, x.tpl, { cal, noReadiness: true }).items);
        for (const name of m[1].split(/, | and /)) {
          const g = /^arms$/i.test(name) ? ['biceps', 'triceps'] : B.GROUPS.filter((q) => B.GROUP_NAME[q].toLowerCase() === name.toLowerCase());
          if (!g.length) continue;
          said++;
          const was = count(week(ws - 7), g), now = count(week(ws).concat(rest), g);
          if (!(now > was)) bad.push(`${id} ${B.dayStr(day)}: "${l.text}", ${was} sets last week, ${now} this`);
          else kept++;
        }
      }
    } });
    if (!r.sessions.length) bad.push(`${id}: no sessions`);
  }
  if (!said) bad.push('never said at all');
  return bad.length ? bad.concat(`${kept} of ${said} true`) : bad;
});
item(4, 'every reason matches the answer it was given', () => {
  const bad = [];
  for (const id of ['push10', 'm82_right', 'onoff_gym', 'owner', 'w58_right', 'vet_gym', 'seated_50s']) for (const x of weeks(id).sessions) for (const l of x.lines) if (/3 or more left|plenty left|more to spare/.test(l.why || '') && ![...x.answers.values()].some((a) => a === '3' || a === '4')) bad.push(`${id}: ${l.text}, ${l.why}`);
  return bad;
});
item(5, 'ten crunches in a core session move nobody\'s ladder', () => {
  const bad = [];
  const core = weeks('fat_hard').sessions.filter((x) => (x.s.tiers || []).includes('C-2'));
  if (!core.length) bad.push('no session with the core ten');
  // (Where ten is fewer than they do of it: ten of what they do ten of is a set like any other.)
  const levels = new Map();
  train(GH, person(PEOPLE.fat_hard.p), 12, { each: (S, day) => levels.set(day, JSON.parse(JSON.stringify(S.prog))) });
  for (const x of core) for (const it of x.s.items.filter((y) => y.group === 'abs' && y.target <= 10)) { const st = (levels.get(x.day) || {})[M[it.moveId].family]; if (st && st.reps > it.target) for (const l of x.lines) if (l.text.startsWith(it.name)) bad.push(`w${x.week}: 10 of them at a level of ${st.reps}, and "${l.text}"`); }
  return bad;
});
item(6, 'strength at a gym, 4 days of 60 minutes: main lifts on their own, 2.5 minutes\' rest, two sets on the way up, no long finish', () => {
  const r = weeks('str_gym460'), bad = [];
  for (const x of strength(r).filter((y) => y.week % 5)) { // (every fifth week is a lighter one)
    const main = moves(x).filter((it) => it.heavy);
    if (!main.length) { bad.push(`w${x.week}: no main lift in ${x.s.items.map((it) => it.moveId)}`); continue; }
    if (main.some((it) => it.superset)) bad.push(`w${x.week}: ${main.find((it) => it.superset).moveId} paired`);
    if (main[0].rest < 150) bad.push(`w${x.week}: ${main[0].moveId} rests ${main[0].rest} s`);
    const up = x.steps.filter((st) => st.lift != null || (st.item && st.item.lift != null)).length;
    if (!(up >= 2)) bad.push(`w${x.week}: ${up} lighter sets before ${main[0].moveId}`);
    const cardio = (x.s.mobility || []).filter((m) => m.cardio).reduce((a, m) => a + m.target, 0) / 60;
    if (cardio > 8.01 && x.s.budget - x.s.estimateMin < 5 && !(x.s.phase && x.s.phase.mult < 1) && x.week > 2 && x.week % 5) bad.push(`w${x.week}: ${cardio} min of cardio after it`);
    if (x.s.finisher) bad.push(`w${x.week}: a finisher`);
  }
  return bad;
});
item(6, 'and those lifts get more sets than the rest of the session', () => {
  const x = strength(weeks('vet_gym')).filter((y) => y.week === 4), main = x.flatMap(moves).filter((it) => it.heavy).reduce((a, it) => a + it.sets, 0), all = x.flatMap(moves).reduce((a, it) => a + it.sets, 0);
  return main >= all * 0.45 ? null : `${main} of ${all} sets`;
});
item(7, 'a full gym gives its own exercises, not a towel or a chair', () => ['full_arms', 'women_gym', 'onoff_gym', 'str_gym460'].flatMap((id) => [...new Set(strength(weeks(id)).flatMap(moves).filter((it) => HOUSEHOLD.test(it.moveId)).map((it) => `${id}: ${it.moveId}`))]));
item(8, 'legs as a goal at a hotel gym: a knee bend every week, with a weight', () => {
  const bad = [];
  for (const id of ['hotel_legs', 'hotel_legs_w']) for (const w of WEEKS) { const legs = inWeek(weeks(id), w).flatMap((x) => x.s.items).filter((it) => KNEE.test(it.moveId)); if (!legs.length) bad.push(`${id} w${w}: none`); else if (!legs.some((it) => it.load && it.load.kg > 0)) bad.push(`${id} w${w}: ${legs.map((it) => it.moveId)}, no weight`); }
  return bad;
});
item(9, 'everyone pulls every week, a light pair of dumbbells or none', () => {
  const bad = [];
  for (const id of ['light_back', 'owner', 'w60_10s', 'nokit', 'light_chest', 'push10']) { const miss = WEEKS.filter((w) => !inWeek(weeks(id), w).some((x) => x.s.items.some((it) => /^(row_(?!prone|superman)|pull)/.test(it.moveId)))); if (miss.length) bad.push(`${id}: none in weeks ${miss}`); }
  const eight = strength(weeks('light_back')).flatMap(moves).filter((it) => it.group === 'back');
  if (!eight.some((it) => /^row_door/.test(it.moveId) || (/^row/.test(it.moveId) && B.weightFit(weeks('light_back').S, it.moveId, MON) && B.weightFit(weeks('light_back').S, it.moveId, MON).fit !== 'light'))) bad.push(`8 lb dumbbells: ${[...new Set(eight.map((it) => it.moveId))]}`);
  return bad;
});
item(10, 'from 60: fast reps are their own 2 sets of 5 or 6, and the squat beside them climbs', () => {
  const bad = [];
  for (const id of ['sixty2', 'sixtyseven']) {
    const all = strength(weeks(id)).flatMap((x) => x.s.items);
    const fast = all.filter((it) => it.power), squat = all.filter((it) => it.fam === 'squat' && !it.power && !it.skill);
    const odd = fast.filter((it) => it.sets > 2 || it.target > 6);
    if (!fast.length) bad.push(`${id}: no fast reps`);
    if (odd.length) bad.push(`${id}: ${odd[0].moveId} ${odd[0].sets}x${odd[0].target}`);
    if (!squat.length) { bad.push(`${id}: no squat at its usual pace`); continue; }
    const a = squat[0], z = squat[squat.length - 1];
    if (a.moveId === z.moveId && !(z.target > a.target || lb(z) > lb(a))) bad.push(`${id}: ${a.moveId} ${a.target} → ${z.target}`);
  }
  return bad;
});
item(11, 'back pain that keeps coming back: bird dogs and side planks, no crunches', () => {
  const bad = [];
  for (const id of ['backpain', 'backpain2']) {
    const r = weeks(id), all = strength(r).flatMap((x) => x.s.items);
    const c = [...new Set(all.filter((it) => CRUNCH.test(it.moveId)).map((it) => it.moveId))];
    if (c.length) bad.push(`${id}: ${c}`);
    for (const w of WEEKS) { const week = strength(r).filter((x) => x.week === w), ids = week.flatMap((x) => x.s.items.concat(x.s.warmup || [], x.s.mobility || [])).map((it) => it.moveId); if (!ids.some((x) => /birddog/.test(x))) bad.push(`${id} w${w}: no bird dogs`); if (!ids.some((x) => /^side_/.test(x)) && !WEEKS.slice(w - 1, w + 1).some((v) => strength(r).filter((x) => x.week === v).some((x) => x.s.items.some((it) => /^side_/.test(it.moveId))))) bad.push(`${id} w${w}: no side planks for two weeks`); }
  }
  return bad;
});
item(12, 'in a wheelchair: weights from the first session, and seated cardio wherever others walk', () => {
  const bad = [];
  const r = weeks('wheel_arms'), first = strength(r)[0].s.items.concat(strength(r)[1].s.items).filter((it) => it.group === 'biceps' || it.group === 'triceps');
  if (!first.some((it) => it.load && it.load.kg > 0)) bad.push(`first sessions: ${first.map((it) => it.moveId)}`);
  for (const id of ['wheel_arms', 'wheel_band', 'seated_50s']) for (const x of weeks(id).light) for (const t of [x.plan.title, x.plan.walkTitle]) if (/walk/i.test(t)) bad.push(`${id}: "${t}"`);
  const says = (id, day, kind) => { const w = GH.notify && GH.notify.words ? GH.notify.words(weeks(id).S, day, kind) : null; return w ? `${w.title} ${w.body}` : ''; };
  for (const k of ['light', 'rest']) if (/walk/i.test(says('wheel_arms', MON, k))) bad.push(says('wheel_arms', MON, k));
  const steady = weeks('wheel_band').sessions.filter((x) => x.s.kind === 'walk');
  for (const x of steady) if (/walk/i.test(x.s.title)) bad.push(x.s.title);
  return [...new Set(bad)];
});
item(12, 'and a line that says someone plans seated is marked as about a condition, which never leaves the phone', () => ['wheel_arms', 'wheel_band', 'seated_50s'].flatMap((id) => O.personalFacts(weeks(id).S, MON + 70).filter((f) => /seat|chair|sitting/i.test(f.text) && !f.fields.includes('conditions')).map((f) => `${id}: ${f.text}`)));
item(13, 'single-leg exercises start on the weight that suits them, not the lightest in the house', () => {
  const bad = [], first = (id, re) => strength(weeks(id)).flatMap(moves).find((it) => re.test(it.moveId) && it.load && it.load.kg != null);
  // 83 kg, trained for years, 20 and 35 lb: a single-leg deadlift on 20 lb is a warm-up.
  for (const [id, least] of [['m82_right', 25], ['knee_heavy', 25]]) { const it = first(id, /^hg_sldl/); if (!it) bad.push(`${id}: no single-leg deadlift in 12 weeks`); else if (lb(it) < least) bad.push(`${id}: ${it.moveId} starts at ${lb(it)} lb of ${PEOPLE[id].p.equipment.db}`); }
  return bad;
});
item(13, 'a flow repeats nothing and ends lying down; twelve weeks of intervals are never the same twice running', () => {
  const bad = [];
  for (const x of weeks('mob_flow').sessions.filter((y) => y.s.kind === 'flow')) {
    const ids = x.s.items.map((it) => it.moveId), twice = ids.filter((id, i) => ids.indexOf(id) !== i);
    if (twice.length) bad.push(`w${x.week} twice: ${twice}`);
    const steps = x.steps.filter((st) => st.kind === 'interval').map((st) => st.item.moveId), br = steps.findIndex((id) => /breathe/.test(id));
    if (br >= 0 && steps.slice(br).some((id) => !/breathe/.test(id))) bad.push(`w${x.week}: ${steps.slice(br)}`);
  }
  const ints = weeks('fat_i').sessions.filter((x) => x.s.kind === 'intervals').map((x) => x.s.items.filter((it) => it.group === 'conditioning').map((it) => it.moveId).join());
  ints.forEach((t, i) => { if (i && t === ints[i - 1]) bad.push(`intervals ${i} and ${i + 1}: ${t}`); });
  if (new Set(ints).size < ints.length / 2) bad.push(`${new Set(ints).size} different interval sessions of ${ints.length}`);
  return bad;
});
item(14, 'weights that suit: home exercises at a gym, a heavy bell beside lighter dumbbells, women and men', () => {
  const bad = [];
  // A goblet squat off a hotel gym's rack isn't 5 lb for an 86 kg man who has trained for years.
  const sq = strength(weeks('hotel_legs')).flatMap(moves).find((it) => /^sq_goblet/.test(it.moveId));
  if (sq && lb(sq) < 15) bad.push(`goblet squat at a hotel gym: ${lb(sq)} lb`);
  const bell = [...new Set(strength(weeks('bell_db')).slice(0, 6).flatMap(moves).filter((it) => it.load && it.load.kg != null).map((it) => it.load.key))];
  if (!bell.includes('db')) bad.push(`53 lb bell and 10 to 20 lb dumbbells: ${bell}`);
  const arms = strength(weeks('bell_db')).slice(0, 6).flatMap(moves).filter((it) => it.group === 'biceps' && it.load && it.load.kg != null);
  if (!arms.length) bad.push('and no curl with any of them');
  // The same answers but for sex: her starting weights are lower.
  const at = (sex) => { const S = person({ sex, weightKg: 70, where: 'gym', gym: FULL, goals: ['chest', 'legs'], experience: 'onoff', days: 3, minutes: 45 }); return Object.fromEntries(['bench_bb', 'squat_bb', 'pulldown', 'leg_press'].map((id) => [id, (B.loadInfo(S, M[id], MON, M[id].family) || {}).kg])); };
  const w = at('female'), m = at('male');
  for (const id of Object.keys(w)) if (!(w[id] <= m[id]) ) bad.push(`${id} ${w[id]} vs ${m[id]}`);
  if (!Object.keys(w).some((id) => w[id] < m[id])) bad.push(`the same for both: ${JSON.stringify(w)}`);
  // Careful knees at home with real weights: something loaded for the legs every week.
  for (const wk of WEEKS) if (!inWeek(weeks('knee_heavy'), wk).some((x) => x.s.items.some((it) => it.group === 'legs' && it.load && it.load.kg > 0))) bad.push(`careful knees w${wk}: no weight for the legs`);
  return bad;
});
item(15, 'someone who looks forward to circuits trains strength as one, the heavy lifts done first', () => {
  const bad = [];
  for (const id of ['circ_muscle', 'circ_gym']) for (const x of strength(weeks(id))) {
    const c = x.s.items.filter((it) => it.circuit), sets = x.steps.filter((st) => st.kind === 'set' && c.some((it) => it.moveId === st.item.moveId));
    if (c.length < 3) { if (moves(x).filter((it) => !it.heavy).length >= 3) bad.push(`${id} w${x.week}: no circuit of ${moves(x).map((it) => it.moveId)}`); continue; }
    const order = sets.filter((st) => !st.side || st.first).map((st) => st.item.moveId);
    if (new Set(order.slice(0, c.length)).size !== c.length) bad.push(`${id} w${x.week}: ${order.slice(0, 6)}`);
  }
  return bad;
});
item(16, 'very sore on its own eases the day', () => {
  const S = person(PEOPLE.m82_right.p);
  const day = MON, before = B.buildSession(S, day, 0, {});
  S.feel = S.feel || {};
  const r0 = B.readiness(S, day);
  const set = (v) => { S.readiness = S.readiness || {}; S.ready = S.ready || {}; if (S.checkins) S.checkins[day] = { sore: v }; S.feel[day] = { sore: v }; };
  set('very');
  const r = B.readiness(S, day), s = B.buildSession(S, day, 0, {});
  const n = (x) => x.items.filter((it) => !it.skill).reduce((a, it) => a + it.sets, 0);
  return n(s) < n(before) && !s.finisher ? null : `sets ${n(before)} → ${n(s)}, ${JSON.stringify(r)} was ${JSON.stringify(r0)}`;
});
item(16, 'bored: the second exercises change from the first weeks, the main ones stay', () => {
  const of = (blocker) => {
    const r = train(GH, person({ goals: ['chest', 'back'], days: 3, minutes: 45, likes: ['strength'], breath: 'bursts', blocker, sure: 'very', where: 'gym', gym: FULL, experience: '1to3', sex: 'male', weightKg: 80 }), 4);
    return [1, 2, 3, 4].map((w) => r.sessions.filter((x) => x.week === w && !x.s.kind).flatMap(moves).map((it) => it.moveId));
  };
  const bored = of('bored'), not = of('new'), kinds = (ws) => new Set(ws.flat()).size;
  const every = (ws) => [...new Set(ws.flat())].filter((id) => ws.every((w) => w.includes(id))).length;
  return kinds(bored) >= kinds(not) + 3 && every(bored) >= 3 && bored[0].join() !== bored[1].join() ? null : `${kinds(bored)} exercises in four weeks, ${kinds(not)} for someone who isn't; ${every(bored)} in every week`;
});
item(16, 'after two weeks off, home exercises come back gently too, with a line that says so', () => {
  const r = weeks('push10', { off: [30, 44] }), back = strength(r).find((x) => x.day >= MON + 44), last = strength(r).filter((x) => x.day < MON + 30);
  const bad = [];
  const note = (back.s.notes || []).find((n) => /off|back after/i.test(n.text));
  if (!note) bad.push(`notes: ${JSON.stringify((back.s.notes || []).map((n) => n.text))}`);
  let eased = 0;
  for (const it of moves(back)) { const prev = last.flatMap(moves).filter((y) => y.moveId === it.moveId).pop(); if (prev && it.target < prev.target) eased++; else if (prev && it.target > prev.target) bad.push(`${it.moveId} ${prev.target} → ${it.target}`); }
  if (!eased) bad.push(`none eased: ${moves(back).map((it) => `${it.moveId} ${it.target}`)}`);
  return bad;
});
item(17, 'a walk from Health Connect finishes a walk day; ten minutes doesn\'t finish forty-five', () => {
  const day0 = (min) => {
    const S = person(PEOPLE.cons_walk.p);
    let day = MON; while (day < MON + 21 && !((t) => t.type === 'workout' && K.owns(t.tpl) && B.buildSession(S, day, t.tpl, {}).kind === 'walk')(B.todayPlan(S, day))) { const t = B.todayPlan(S, day); if (t.type === 'workout') { B.startWorkout(S, day, { now: day * 864e5 }); while (S.active.idx < S.active.steps.length) B.completeStep(S, {}); B.finishWorkout(S, { rating: 'right', now: day * 864e5 + 36e5 }); } day++; }
    const plan = B.todayPlan(S, day);
    if (plan.type !== 'workout') return 'no walk day';
    K.logWalk(S, day, min, 'health-walk');
    return B.todayPlan(S, day).type === 'done' || (S.log || []).some((l) => l.type === 'workout' && l.day === day);
  };
  const ten = day0(10), long = day0(45);
  return ten === false && long === true ? null : `10 minutes: ${ten}, 45 minutes: ${long}`;
});
item(19, 'a weight picked during a set at home: the weights owned are the choices, and the exercise goes on from it', () => {
  const S = person({ goals: ['arms', 'chest'], sex: 'male', weightKg: 80, equipment: kit({ db: [10, 15, 20, 25] }), experience: '1to3', days: 3, minutes: 30 });
  B.startWorkout(S, MON, { now: MON * 864e5 });
  const it = S.active.session.items.find((x) => x.load && x.load.key === 'db' && x.kind === 'move' && !x.skill);
  const picks = B.loadChoices(S, it, MON).map((c) => c.label);
  if (picks.length !== 4 || !/^10 lb dumbbell/.test(picks[0])) return `choices: ${picks}`;
  const other = B.loadChoices(S, it, MON).find((c) => Math.abs(c.kg - it.load.kg) > 1);
  B.setItemLoad(S, it, other.kg);
  while (S.active && S.active.idx < S.active.steps.length) { const st = S.active.steps[S.active.idx]; B.completeStep(S, st.item === it ? { load: other.kg } : {}); if (st.askRir) B.setRir(S, st.item, '0'); }
  B.finishWorkout(S, { rating: 'right', now: MON * 864e5 + 36e5 });
  const now = B.loadInfo(S, M[it.moveId], MON + 2, it.fam);
  return now && Math.abs(now.kg - other.kg) < 0.01 ? null : `${it.moveId}: picked ${other.label}, next time ${now && now.label}`;
});
item(20, 'one dumbbell: no exercise that needs two, and every word says one', () => {
  const r = weeks('one_db'), bad = [];
  const all = r.sessions.flatMap((x) => x.s.items.concat(x.s.extras || [], x.s.warmup || []));
  if (!all.some((it) => it.load && it.load.key === 'db')) bad.push('nothing with the dumbbell');
  for (const it of all) if (it.load && /dumbbells/.test(it.load.label || '')) bad.push(`${it.name}: ${it.load.label}`);
  for (const it of all) if (it.load && it.load.key === 'db' && /^(press_db|chest_press|chest_fly|row_db|raise|raise_slow|curl_std|tri_skull|rear_fly)$/.test(it.moveId)) bad.push(`${it.moveId} needs two`);
  for (const x of r.sessions) for (const l of x.lines) if (/dumbbells/.test(l.text)) bad.push(l.text);
  for (const it of all.filter((y) => y.load && y.load.key === 'db')) { const h = GH.howto.of(M[it.moveId], 'db', r.S.profile.equipment); if (h && /each hand|both dumbbells|dumbbells/i.test([h.start, h.move, h.finish].join(' '))) bad.push(`${it.moveId}: ${h.start}`); }
  return [...new Set(bad)];
});
item(20, 'and the figure holds one, in both hands, where a pair would be one in each', () => {
  const bad = [], one = kit({ db: [15], pair: false }), two = kit({ db: [15], pair: true });
  const db = (id, eq) => (GH.moves.forPerson(M[id], eq, 'db').equip || []).filter((e) => e.type === 'db');
  for (const id of ['hg_deadlift', 'hg_rdl']) { if (!db(id, one).some((e) => e.one)) bad.push(`${id} with one: ${JSON.stringify(db(id, one))}`); if (db(id, two).some((e) => e.one) || !db(id, two).length) bad.push(`${id} with a pair: ${JSON.stringify(db(id, two))}`); }
  return bad;
});
item(20, 'and a plan that was never asked stays as it was', () => {
  const a = person(Object.assign({}, PEOPLE.w58_right.p, { equipment: Object.assign({}, PEOPLE.w58_right.p.equipment, { pair: true }) })), b = person(PEOPLE.w58_right.p);
  const t = (S) => train(GH, S, 3).sessions.map((x) => x.s.items.map((it) => `${it.moveId} ${it.sets}x${it.target} ${it.load ? it.load.label : ''}`).join()).join('\n');
  return t(a) === t(b) ? null : 'a pair and no answer differ';
});

/* ------------------------------------------------------------------ twelve weeks of everyone */
const viol = {};
let watching = null;
const bad = (rule, detail) => { const v = viol[rule] || (viol[rule] = { n: 0, ex: [] }); v.n++; if (v.ex.length < 6) v.ex.push(detail); if (watching) watching.push(rule); };
const ids = Object.keys(PEOPLE).filter((id) => !ONLY.length || ONLY.includes(id)).filter((id, i) => !QUICK || i % 4 === 0);
const seen = { people: 0, sessions: 0, weeks: 0, lines: 0 };
function read(id, how) {
  const S = person(PEOPLE[id].p), label = `${id} ${how}`;
  const r = { sessions: [], light: [] };
  // Each week is read as it stands on its Monday, before anything in it is done.
  for (let w = 0; w < 12; w++) {
    const ws = MON + w * 7, cal = B.calendar(S, ws), week = cal.weeks[ws];
    const live = week.sessions.filter((x) => !x.dropped && x.day != null);
    if (S.profile.where === 'both') for (let d = ws; d < ws + 7; d++) B.setPlace(S, d, w % 2 ? 'home' : 'gym');
    const built = live.map((x) => B.buildSession(S, x.day, x.tpl, { cal, noReadiness: true }));
    const turns = !!O.weekPlan(S, ws, { phase: week.phase }).parity;
    readWeek(GH, S, ws, built, `${label} w${w + 1}`, bad, { turns });
    const days = live.map((x) => x.day);
    const light = S.profile.lightDays === false ? [] : [0, 1, 2, 3, 4, 5, 6].map((i) => ws + i).filter((d) => !days.includes(d)).map((day) => ({ day, plan: B.lightPlan(S, day) }));
    const why = O.explain(S, ws);
    seen.weeks++; seen.lines += why.reasons.length;
    readWhy(GH, S, ws, built, [why.headline].concat(why.reasons), `${label} w${w + 1}`, bad, light);
    playWeek(S, ws, how, r);
  }
  seen.people++; seen.sessions += r.sessions.length;
  progress(id, how, S, r);
}
let nth = 0;
function playWeek(S, ws, how, r) {
  for (let day = ws; day < ws + 7; day++) {
    const plan = B.todayPlan(S, day);
    if (plan.type !== 'workout') { B.logLight(S, day, 'walk', true); B.logLight(S, day, 'mobility', true); continue; }
    nth++;
    if (how === 'skips' && nth % 4 === 0) continue;
    const st0 = B.startWorkout(S, day, { now: day * 864e5 + 17 * 36e5 });
    if (st0.error) { bad('a workout starts', `${st0.error}`); continue; }
    const A = S.active, answers = new Map(), shown = st0.session.items.map((it) => ({ id: it.moveId, name: it.name, fam: it.fam, group: it.group, kg: it.load && it.load.kg, target: it.target, sets: it.sets, skill: it.skill, power: it.power, kind: it.kind, capped: it.capped, timed: it.timed }));
    for (let g = 0; S.active && A.idx < A.steps.length && g < 1200; g++) {
      const st = A.steps[A.idx], it = st.item;
      let res = {};
      if (st.kind === 'test') res = { value: 12 };
      else if (st.kind === 'set' && how === 'short' && nth % 3 === 0 && !it.skill) { const t = Math.max(1, Math.round(B.currentTarget(A, st, S) * 0.8)); res = it.timed ? { secs: t } : { reps: t }; }
      B.completeStep(S, res);
      if (st.askRir) { const a = how === 'short' && nth % 3 === 0 ? '0' : it.effort && it.effort.key === '34' ? '3' : '12'; answers.set(it.moveId, a); B.setRir(S, it, a); }
    }
    const fin = B.finishWorkout(S, { rating: 'right', complicated: false, pain: [], now: day * 864e5 + 18 * 36e5 });
    r.sessions.push({ week: Math.floor((ws - MON) / 7) + 1, day, kind: st0.session.kind, items: shown, lines: fin.lines || [], answers });
  }
}
// What they were told after each workout, and where twelve weeks took them.
function progress(id, how, S, r) {
  for (const x of r.sessions) for (const l of x.lines) {
    const why = l.why || '';
    if (/—|undefined|NaN/.test(`${l.text} ${why}`)) bad('what it says after a workout reads right', `${id} ${how}: ${l.text}, ${why}`);
    if (/3 or more left/.test(why) && ![...x.answers.values()].some((a) => a === '3' || a === '4')) bad('a reason matches the answer', `${id} ${how} w${x.week}: ${l.text}, ${why}`);
    if (how === 'asked' && /no progress in three/.test(why)) bad('someone who does everything asked never "stalls"', `${id} w${x.week}: ${l.text}`);
  }
  if (how !== 'asked') return;
  // Nothing asked for the same again and again of someone who does it all: eight times running is a
  // month with nothing to work towards. (Practice, fast reps and the easy sets of a core session
  // aside, and an exercise at the top of everything they have.)
  const run = {};
  for (const x of r.sessions) { if (x.kind) continue; for (const it of x.items) { if (it.skill || it.power || it.kind !== 'move' || it.capped) continue; const v = `${it.target}|${it.kg == null ? '' : it.kg.toFixed(1)}`, k = run[it.id]; if (k && k.v === v) k.n++; else run[it.id] = { v, n: 1, most: k ? k.most : 0 }; run[it.id].most = Math.max(run[it.id].most || 0, run[it.id].n); } }
  for (const [mv, k] of Object.entries(run)) if (k.most > 8 && !(k.v.split('|')[0] >= (M[mv].timed ? 45 : 15))) bad('no exercise stands still for more than eight workouts', `${id}: ${mv} ${k.v} ${k.most} times`);
}
section(`${ids.length} people, twelve weeks each, read week by week`);
for (const id of ids) read(id, 'asked');
for (const id of ids.filter((x, i) => ONLY.length || i % 3 === 0)) read(id, 'short');
for (const id of ids.filter((x, i) => ONLY.length || i % 3 === 1)) read(id, 'skips');
const RULES = ['1.17: nothing built for the young and trained from 60', '1.17: a session is named for what it trains', '1.17: something that bends the knees every week', '1.17: a pull for the back every week', '1.17: at a gym, the gym\'s exercises', '1.17: no crunches with ongoing back pain', '1.17: a strength goal\'s main lifts are never paired', '1.17: main lifts rest 2 minutes or more',
  '1.17: the first main lift has lighter sets on the way up', '1.17: a circuit is three exercises or more', '1.17: from 60 fast reps are an exercise of their own', '1.17: with one dumbbell, the words say one', '1.17: with one dumbbell, no exercise that needs two',
  '1.17: a seated plan never says walk', '1.17: both sides do the same rounds', '1.17: a flow doesn\'t repeat itself', '1.17: lying-down breathing ends a flow', '1.17: every line of Why this plan is true of the week',
  'a reason matches the answer', 'someone who does everything asked never "stalls"', 'no exercise stands still for more than eight workouts', 'what it says after a workout reads right', 'a workout starts'];
for (const rule of RULES.concat(Object.keys(viol).filter((k) => !RULES.includes(k)))) { const v = viol[rule]; check(`${rule.replace('1.17: ', '')}${v ? ` (${v.n})` : ''}`, !v, v && v.ex); }
console.log(`  (${seen.people} runs, ${seen.weeks} weeks, ${seen.sessions} workouts, ${seen.lines} lines of Why this plan)`);
done();
