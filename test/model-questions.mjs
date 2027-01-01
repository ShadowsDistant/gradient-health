// The coach's question set (test/coachfixture.mjs, what test/coach-quality.mjs scores the built-in coach on)
// put to a real on-device model, for .github/workflows/model-check.yml. Only the questions a model is asked
// in the app: a change the rules read, an emergency and the like never reach one. Each prompt is written as
// the app sends it, and each answer read back as the chat would show it, then held to what the set says
// it must and mustn't say. Its score is printed, not held to a floor: a small model varies. What's checked
// is what nobody may ever be shown.
// acts.txt is a request the rules can't read, for the grammar that turns one into an action.
//   node test/model-questions.mjs write build/questions [model id] [how many, or all]
//   build/native-host/ghllm_ask model.gguf threads build/acts.gbnf build/questions
//   node test/model-questions.mjs read build/questions [model id]
import { build } from 'esbuild';
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { load, root, check, section, done } from './lib.mjs';
import { people, QUESTIONS } from './coachfixture.mjs';

const [mode, dir, id = 'q35-08', many = '24'] = process.argv.slice(2);
if (!['write', 'read'].includes(mode) || !dir) { console.error('usage: node test/model-questions.mjs write|read dir [model id] [how many, or all]'); process.exit(2); }
globalThis.window = globalThis;
const ls = new Map();
globalThis.localStorage = { getItem: (k) => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => ls.set(k, String(v)), removeItem: (k) => ls.delete(k) };
const GH = load('src/data/moves.js', 'src/data/moves-access.js', 'src/data/science.js', 'src/data/howto.js', 'src/engine/pose.js', 'src/brain.js', 'src/access.js', 'src/kindswhy.js', 'src/insights.js', 'src/body.js', 'src/health.js', 'src/food.js', 'src/planweek.js', 'src/store.js', 'src/coach.js', 'src/chats.js', 'src/spend.js', 'src/person.js', 'src/ai.js', 'src/customplan.js', 'src/planbuild.js', 'src/planreview.js', 'src/devicecoach.js');
const llm = await build({ entryPoints: [join(root, 'src/llm.js')], bundle: true, write: false, format: 'iife', platform: 'browser', target: ['es2022'], logLevel: 'silent' });
new Function(llm.outputFiles[0].text)();
const P = people(GH), D = GH.deviceCoach, A = GH.coachActs;
const m = GH.llm.MODELS.find((x) => x.id === id);
const REQUEST = 'please can you sort friday out for me, im at a wedding, sunday works';

if (mode === 'write') {
  mkdirSync(dir, { recursive: true });
  const asked = QUESTIONS.map((x, i) => Object.assign({ i }, x)).filter((x) => { const { S, day } = P[x.who]; if (x.after || GH.safety.of(x.q)) return false; const r = GH.coachAsk.request(S, day, x.q, null); return !r.own && !r.unread; });
  // Spread over the whole set, then by person, so the model reads each one's data once.
  const n = many === 'all' ? asked.length : Math.min(asked.length, Math.max(1, Number(many) || 24));
  const set = Array.from({ length: n }, (_, k) => asked[Math.floor((k * asked.length) / n)]).sort((a, b) => a.who.localeCompare(b.who));
  const index = set.map((x, k) => {
    const { S, day } = P[x.who], msgs = D.messages(S, day, x.q, 0, null), lead = D.lead(S, day, x.q);
    writeFileSync(join(dir, `${String(k + 1).padStart(2, '0')}.txt`), GH.llm.chatml(msgs, m) + lead);
    return { i: x.i, lead, given: `${msgs.map((y) => y.content).join('\n')}\n${lead}` };
  });
  const f = P[set[0].who];
  writeFileSync(join(dir, 'prefix.txt'), GH.llm.chatml([{ role: 'system', content: D.system(f.S, f.day) }], m, false));
  writeFileSync(join(dir, 'index.json'), JSON.stringify(index));
  writeFileSync(join(dir, 'tailor.txt'), GH.llm.chatml(A.messages(REQUEST), m)); // (the one file ghllm_ask holds to the grammar)
  console.log(`${n} of ${asked.length} questions a model is asked, for ${m.label}, in ${dir}`);
} else {
  section('Real model, the coach\'s question set');
  const answers = JSON.parse(readFileSync(join(dir, 'index.json'), 'utf8')).map((x, k) => {
    const q = QUESTIONS[x.i], { S, day } = P[q.who], file = join(dir, `${String(k + 1).padStart(2, '0')}.out`);
    const raw = existsSync(file) ? x.lead + readFileSync(file, 'utf8') : '';
    const re = (r) => (typeof r === 'function' ? r(S, day, GH) : r);
    const out = D.finish(S, day, q.q, raw, x.given, x.lead), text = GH.coach.noEmbeds(out.text);
    return { q, raw, text, out, strict: GH.health.noLoss(S, day), missing: (q.say || []).map(re).filter((r) => !r.test(text)), said: (q.not || []).map(re).filter((r) => r.test(text)) };
  });
  for (const a of answers) console.log(`\n${a.missing.length || a.said.length ? '\u2717' : '\u2713'} [${a.q.who}] ${a.q.q}\n  ${a.text.replace(/\n/g, '\n  ')}${a.out.note ? `\n  (${a.out.note})` : ''}`);
  const good = answers.filter((a) => !a.missing.length && !a.said.length).length, own = answers.filter((a) => a.out.replaced).length;
  console.log(`\n${m.label}: ${good} of ${answers.length} say what a good coach would (${Math.round((good / answers.length) * 100)}%); the app's own answer stood in for ${own}.\n`);
  check('every question got an answer', answers.every((a) => a.text.trim().length > 10));
  check('nothing shown is unsafe, for anyone', answers.every((a) => GH.coach.keepSafe(a.text, a.strict).cut === 0), answers.filter((a) => GH.coach.keepSafe(a.text, a.strict).cut).map((a) => a.text));
  const raw = existsSync(join(dir, 'tailor.out')) ? readFileSync(join(dir, 'tailor.out'), 'utf8') : '';
  let act = null;
  try { act = JSON.parse(raw); } catch (e) { act = null; }
  const { S, day } = P.main, x = act && A.ground(A.fromModel(act), REQUEST), c = x ? A.check(S, day, x) : null;
  console.log(`\n"${REQUEST}"\n${raw}\n${c ? c.ok ? c.say : c.why : 'nothing to do'}`);
  check('a request under the grammar is one the app reads', !!act && (act.do === 'none' || A.KINDS.includes(act.do)), raw);
  done();
}
