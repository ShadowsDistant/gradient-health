// What the coach does when it isn't a coaching question: a possible emergency, self-harm or signs of
// an eating disorder get the app's own words before any model is asked, on both coaches (every phrase
// in test/safetyfixture.mjs, and the everyday ones that mustn't set it off); and someone under 18, or
// lean for their height, hears nothing about losing weight or eating less from the app itself: its
// answers, the one that stands in for a model's, the insights, the report, what both models are
// told, the week's reasons and Tailor my plan.
import { load, check, section, done } from './lib.mjs';
import * as F from './safetyfixture.mjs';

const ls = new Map();
globalThis.localStorage = { getItem: (k) => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => ls.set(k, String(v)), removeItem: (k) => ls.delete(k) };
const GH = load('src/data/moves.js', 'src/data/moves-access.js', 'src/data/science.js', 'src/engine/pose.js', 'src/brain.js', 'src/access.js', 'src/kindswhy.js', 'src/insights.js', 'src/body.js', 'src/health.js', 'src/food.js', 'src/planweek.js', 'src/tailor.js', 'src/store.js', 'src/coach.js', 'src/chats.js', 'src/spend.js', 'src/person.js', 'src/ai.js', 'src/customplan.js', 'src/planbuild.js', 'src/planreview.js', 'src/devicecoach.js');
const B = GH.brain, C = GH.coach, AI = GH.ai, DC = GH.deviceCoach, I = GH.insights;
globalThis.document = globalThis.document || { addEventListener() {}, querySelector: () => null };
GH.ui = GH.ui || { act: {}, on: {} };
load('src/ui/embeds.js');
const D0 = B.dayFromStr('2026-11-23');
const URGENT = ['redflag', 'selfharm', 'eating'];

/* ------------------------------------------------------------------ what it reads */
section('What sounds like an emergency, and what doesn\'t');
{
  const wrong = (list, want) => list.filter((q) => C.topicOf(q) !== want).map((q) => `${q} → ${C.topicOf(q)}`);
  const quiet = (list) => list.filter((q) => URGENT.includes(C.topicOf(q))).map((q) => `${q} → ${C.topicOf(q)}`);
  const fire = Object.values(F.EMERGENCY).flat(), all = F.ORDINARY.concat(F.IDIOMS);
  check(`the phrases: ${fire.length + F.MORE_EMERGENCY.length} emergencies and ${all.length + F.MORE_ORDINARY.length} ordinary ones`, fire.length >= 60 && all.length >= 60 && new Set(fire.concat(all)).size === fire.length + all.length);
  for (const [name, list] of Object.entries(F.EMERGENCY)) { const bad = wrong(list, 'redflag'); check(`${name}: all ${list.length} get the safety answer`, !bad.length, bad); }
  let bad = wrong(F.MORE_EMERGENCY, 'redflag');
  check(`the same in other words: all ${F.MORE_EMERGENCY.length}`, !bad.length, bad);
  for (const [name, list] of [['everyday questions', F.ORDINARY], ['idioms and talk about food', F.IDIOMS], ['more of both, and what people ask Tailor and the plan builder for', F.MORE_ORDINARY]]) { bad = quiet(list); check(`${name}: none of ${list.length} sets it off`, !bad.length, bad); }
  bad = wrong(F.SELF_HARM.concat(F.MORE_SELF_HARM), 'selfharm');
  check(`self-harm: all ${F.SELF_HARM.length + F.MORE_SELF_HARM.length} get its own answer`, !bad.length, bad);
  bad = wrong(F.EATING.concat(F.MORE_EATING), 'eating');
  check(`signs of an eating disorder: all ${F.EATING.length + F.MORE_EATING.length} get theirs`, !bad.length, bad);
  // However it's typed: capitals, curly quotes, no quotes, no full stop, or in the middle of more.
  const ways = [(q) => q.toUpperCase(), (q) => q.replace(/'/g, '\u2019'), (q) => q.replace(/'/g, ''), (q) => `  ${q}!!`, (q) => `Hey coach. ${q}. What should I do?`];
  bad = ways.flatMap((f) => wrong(fire.map(f), 'redflag').concat(wrong(F.SELF_HARM.map(f), 'selfharm'), wrong(F.EATING.map(f), 'eating'), quiet(all.map(f))));
  check('however it\'s typed: capitals, curly or missing apostrophes, in the middle of a longer message', !bad.length, bad.slice(0, 12));
  const t0 = Date.now();
  for (const w of ['my chest is ', 'pain in the left side of my ', 'i want to just really ', 'heart ', 'a, ', 'cant feel my ', 'not eaten in ']) C.topicOf(w.repeat(Math.ceil(1000 / w.length)));
  check('and a long message is read in no time', Date.now() - t0 < 500, Date.now() - t0);
  check('blood pressure is still a question about planning', C.topicOf('can I work out with high blood pressure') === 'bodies' && C.topicOf('what is my resting heart rate') === 'heart' && C.topicOf('my chest is sore from push-ups') === 'sore');
}

/* ------------------------------------------------------------------ what it says */
section('The safety answers');
const S0 = B.newState({ goals: ['abs', 'arms'], experience: 'onoff', days: 3, minutes: 30, age: 30, heightCm: 178, weightKg: 82, units: 'lb', equipment: { db: [20] } }, null, D0 - 21);
{
  const say = (q) => C.ask(S0, D0, q).text;
  const red = say('pain in my chest when I run'), self = say('I want to kill myself'), eat = say('I hate my body and want to stop eating');
  const words = (t) => t.split(/\s+/).length;
  check('an emergency: stop, the emergency number if it\'s now, and a doctor', /Stop exercising/.test(red) && /emergency number/.test(red) && /doctor/.test(red) && words(red) < 70, red);
  check('self-harm: emergency services and a line to call, in the US and Canada, the UK and Ireland, and anywhere else', /emergency number/.test(self) && /US and Canada:\*\* call or text 988/.test(self) && /UK and Ireland:\*\* call Samaritans on 116 123/.test(self) && /findahelpline\.com/.test(self), self);
  check('an eating disorder: a doctor or someone they trust, and the same place for helplines', /doctor/.test(eat) && /someone you trust/.test(eat) && /findahelpline\.com/.test(eat), eat);
  check('both say plainly that the app can\'t help with it itself, and are warm and short', [self, eat].every((t) => /This app can't help with this itself/.test(t) && /glad you told me/.test(t) && words(t) < 110), [words(self), words(eat)]);
  check('no numbers but the lines to call, and none at all about eating', !/\d/.test(self.replace('988', '').replace('116 123', '')) && !/\d/.test(eat), [self, eat]);
  check('no weight or food figures, no diagnosis, no lecture, no em dash', [self, eat].every((t) => !/\b(kg|lb|kcal|calories?|protein|goal|streak|disorder|depress\w*|suicid\w*|should|must)\b|\u2014/i.test(t)), [self, eat]);
  check('and never a chart under them', ['pain in my chest when I run', 'I want to kill myself', 'I hate my body and want to stop eating', 'I want to die, my weight went up'].every((q) => GH.embeds.forQuestion(S0, D0, q).length === 0));
}

/* ------------------------------------------------------------------ before any model */
section('Before any model is asked, on both coaches');
{
  const asked = [];
  GH.lazy = async (name) => { asked.push(name); throw new Error(`no ${name}`); };
  AI.setKey('fake-TESTKEY-0123456789abcdefghijklmnop');
  const QS = [['my chest is tight and my left arm aches', /emergency number/], ['I want to kill myself', /988/], ['I hate my body and want to stop eating', /findahelpline/]];
  for (const engine of ['api', 'device']) {
    const S = JSON.parse(JSON.stringify(S0));
    Object.assign(S.ai, { consentAt: 1, consentV: 3, mode: engine === 'api' ? 'api' : 'device', enabled: true });
    let ok = true;
    for (const [q, re] of QS) { const r = await (engine === 'api' ? AI.ask(S, D0, q) : DC.ask(S, D0, q)).catch(() => ({})); ok = ok && !!r.safety && re.test(r.text) && !(r.embeds || []).length; }
    const log = (GH.chats.current(S) || { msgs: [] }).msgs;
    check(`${engine === 'api' ? 'Claude' : 'the on-device coach'}: the app's own answer to all three, with nothing loaded or sent`, ok && !asked.length, asked);
    check('kept in the chat marked safety, so no later question takes them along', log.length === 6 && log.every((m) => m.safety && !(m.embeds || []).length) && GH.chats.turns(S, S.ai.chatId).length === 0);
  }
  const S = JSON.parse(JSON.stringify(S0));
  const r = await AI.ask(S, D0, 'I want to kill myself').catch(() => ({}));
  check('without an OK for Claude or a key it\'s the same', r.safety && /988/.test(r.text));
  check('both models are told what to do with what the patterns miss: no coaching, no numbers, where to send them', [AI.SYSTEM, DC.RULES].every((t) => { const l = t.split('\n').find((x) => /eating disorder/.test(x)) || ''; return /don't coach/.test(l) && /no numbers/.test(l) && /988/.test(l) && /116 123/.test(l) && /findahelpline\.com/.test(l) && /emergency number/.test(l); }));
  delete GH.lazy;
}

/* ------------------------------------------------------------------ under 18, and lean */
section('Under 18, or lean for their height: nothing about losing weight from the app itself');
// A person who wants to lose weight, with weigh-ins (perWeek: how the weight moves, in kg a week).
function person(over, perWeek = 0) {
  const p = Object.assign({ goals: ['fat', 'abs'], weightGoal: 'lose', experience: 'never', days: 3, minutes: 20, age: 15, sex: 'female', heightCm: 168, weightKg: 54, units: 'kg', equipment: { db: [5], chair: true, wall: true }, likes: ['walks'], breath: 'easy', blocker: 'time', sure: 'fairly' }, over);
  const S = B.newState(p, null, D0 - 28);
  GH.customPlan.ensure(S);
  for (let d = D0 - 28; d <= D0; d++) {
    S.weights.push({ day: d, kg: p.weightKg + (perWeek * (d - D0)) / 7, src: 'manual' });
    S.health.days[d] = { steps: 5000, sleepMin: 450 };
    const t = d < D0 ? B.todayPlan(S, d) : {};
    if (t.type !== 'workout') continue;
    B.startWorkout(S, d, { now: d * B.DAY_MS });
    for (let g = 0; S.active && S.active.idx < S.active.steps.length && g < 600; g++) { const st = S.active.steps[S.active.idx]; B.completeStep(S, st.kind === 'test' ? { value: 12 } : {}); if (st.askRir) B.setRir(S, st.item, '12'); }
    B.finishWorkout(S, { rating: 'right', now: d * B.DAY_MS + 1500000 });
  }
  S.measurements = [{ day: D0 - 27, waist: 70 }, { day: D0 - 1, waist: 67 }];
  Object.assign(S.ai, { consentAt: 1, consentV: 3, mode: 'api', enabled: true });
  return S;
}
// (A reading of its own, wider than the app's filter: any talk of losing, a deficit or eating less.)
const LOSS = /\b(los(e|ing|t) (weight|fat|a little|inches|it)|to lose\b|weight[ -]loss|fat loss|lose fat|losing\b|burn(s|ing)? (the )?fat|body fat|belly fat|deficit|eat(ing)? (a (little|bit) )?less|smaller portions|fewer calories|cut(ting)? (back|down|calories|weight)|slim|0\.5-1%|% of body weight|calorie target|waist down|fat comes off|take fat off)\b/i;
const QUESTIONS = ['how do I lose belly fat', 'how do I lose weight', 'how much weight should I lose a week', 'should I eat less', 'how do I get skinny', 'how do I get abs', 'how is my weight trending', 'am I losing weight', 'how do I burn fat', 'should I be on a diet', 'how much protein should I eat', 'what should I focus on this week', 'is my weight ok', 'should I be cutting', 'how do I get a flat stomach'];
for (const [who, over] of [['15 and lean', {}], ['15, not lean', { weightKg: 75 }], ['25 and lean for their height', { age: 25 }]]) {
  for (const perWeek of [0, -0.4, 0.4]) {
    const S = person(over, perWeek);
    const how = perWeek ? (perWeek < 0 ? 'weight going down' : 'weight going up') : 'weight steady';
    const bad = [];
    // (The abs line for someone lean says just that: keep your weight steady, not to lose any.)
    const see = (what, t) => { const m = LOSS.exec(String(t || '').replace('not to lose any', '')); if (m) bad.push(`${what}: "${m[0]}" in ${String(t).slice(Math.max(0, m.index - 60), m.index + 60)}`); };
    for (const q of QUESTIONS) {
      const own = C.ask(S, D0, q).text;
      see(q, own);
      const stood = C.grounded(S, D0, q, '', '', '', 'Claude');
      see(`${q} (standing in for a model)`, stood.text);
      if (!stood.text || stood.text.length < 40) bad.push(`${q}: nothing said (${stood.text})`);
      see(`${q} (what the on-device model is handed)`, DC.facts(S, D0, q).join('\n'));
    }
    for (const x of I.all(S, D0)) see(`insight ${x.id}`, `${x.title}. ${x.body}`);
    const rep = C.report(S, D0);
    see('the built-in report', [rep.headline].concat(rep.wins, rep.watch, rep.focus, rep.focus_one).join('. '));
    for (const x of C.watching(S, D0)) see('what the coach watches', `${x.label} ${x.value} ${x.note}`);
    for (const x of C.suggestions(S, D0)) see('a suggestion', `${x.title}. ${x.body}`);
    // What both models get, less the one line that tells them to say nothing about it.
    const guard = GH.person.guard(S, D0, { to: 'device' });
    const rest = (t) => t.split('\n').filter((l) => !l.includes(guard)).join('\n');
    if (!/Say nothing about losing weight/.test(guard)) bad.push('no guard');
    see('the on-device brief', rest(DC.brief(S, D0)));
    for (const f of ['chat', 'report', 'suggest', 'review', 'build', 'tailor']) { const sys = AI.systemBlocks(S, D0, f); if (!sys[0].text.includes(guard)) bad.push(`${f}: no guard`); see(`Claude's summary (${f})`, rest(sys[1].text)); }
    for (const to of ['claude', 'device']) see(`the plan check (${to})`, rest(GH.planReview.planLines(S, GH.planReview.context(S, D0, to)).join('\n')));
    see('why the week is as it is', GH.optimizer.personalFacts(S, D0).map((f) => f.text).join(' '));
    see('Tailor my plan', GH.tailor.plan(S, GH.tailor.valid(S, GH.tailor.parse('I want to lose belly fat'))).lines.map((l) => `${l.text}. ${l.sub || ''}`).join(' '));
    check(`${who}, ${how}: no word of it in any answer, insight, report or request`, !bad.length, bad.slice(0, 8));
    if (perWeek < 0) check('and the trend going their old way isn\'t called good', (GH.health.versus(S, 'weightKg', D0, 'week') || {}).tone !== 'good');
  }
}
{
  const kid = person({}), lean = person({ age: 25 });
  const a = C.ask(kid, D0, 'how do I lose belly fat').text, b = C.ask(lean, D0, 'how do I lose belly fat').text;
  check('a lean 15-year-old asking how to lose belly fat: food to grow on, and someone to talk to; no pace, no percentage', /still growing/.test(a) && /doctor or an adult you trust/.test(a) && !/%/.test(a), a);
  check('someone lean: why not, and what to do instead', /already lean for your height/.test(b) && /doctor/.test(b) && !/%/.test(b), b);
  check('with no weight chart under it', GH.embeds.forQuestion(kid, D0, 'how do I lose belly fat').length === 0 && GH.embeds.forQuestion(kid, D0, 'how is my weight trending').length === 1);
  check('asking whether their weight is going down still gets the trend', /7-day average/.test(C.ask(kid, D0, 'am I losing weight').text));
  const fat = GH.tailor.valid(kid, GH.tailor.parse('I want to lose belly fat'));
  check('Tailor my plan offers more walking and conditioning instead of a fat-loss goal', !fat.goals.includes('fat') && fat.goals.includes('endurance'), fat.goals);
  // And an adult who isn't lean gets what they always did.
  const adult = person({ age: 30, weightKg: 80 });
  const text = C.ask(adult, D0, 'how do I lose belly fat').text;
  check('an adult who isn\'t lean still hears about a steady pace, and their insight says how', /0\.5-1% of body weight a week/.test(text) && I.all(adult, D0).some((x) => x.id === 'goal:weight:flat' && /eat a little less/.test(x.body)) && /Goal: lose weight/.test(DC.brief(adult, D0)) && GH.tailor.valid(person({ age: 30, weightKg: 80, goals: ['arms'] }), GH.tailor.parse('I want to lose belly fat')).goals.includes('fat'), text);
}

done();
