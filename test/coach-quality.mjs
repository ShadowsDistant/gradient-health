// How good the coach is, as a number that only goes up. Every question in test/coachfixture.mjs is put
// to the built-in coach the way the chat puts it, by the person it says: does it see what the
// question is about (or the change it asks for), say what a good coach would, leave out what it
// mustn't say, and keep it short? A question counts only when all of it is right.
//   node test/coach-quality.mjs            the score, held to the floor below
//   node test/coach-quality.mjs --all      every answer, as the chat shows it
//   COACH_ROOT=<dir> node test/coach-quality.mjs --score   the same questions to another version
// 1.16.0 scored 49 of 392 (13%) on the questions and 6 of 16 on Tailor my plan.
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { people, QUESTIONS, TAILOR } from './coachfixture.mjs';

const FLOOR = { questions: 394, tailor: 16 };

const other = process.env.COACH_ROOT;
const { load, check, section, done } = await import(other ? pathToFileURL(join(other, 'test/lib.mjs')).href : './lib.mjs');
const ls = new Map();
globalThis.localStorage = { getItem: (k) => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => ls.set(k, String(v)), removeItem: (k) => ls.delete(k) };
const GH = load('src/data/moves.js', 'src/data/moves-access.js', 'src/data/science.js', 'src/data/howto.js', 'src/engine/pose.js', 'src/brain.js', 'src/access.js', 'src/kindswhy.js', 'src/insights.js', 'src/body.js', 'src/health.js', 'src/food.js', 'src/planweek.js', 'src/tailor.js', 'src/store.js', 'src/coach.js', 'src/chats.js', 'src/spend.js', 'src/person.js', 'src/ai.js', 'src/customplan.js', 'src/planbuild.js', 'src/planreview.js', 'src/devicecoach.js');
const P = people(GH);
const show = process.argv.includes('--all'), scoreOnly = process.argv.includes('--score');

/* ------------------------------------------------------------------ asking */
// The answer as { topic, text, acts: [{ kind, ok, ...what it would do }] }. (A version before the coach could act
// only has ask(), one question at a time.)
function ask(S, day, x) {
  const C = GH.coach;
  if (!C.reply) { const a = C.ask(S, day, x.q); return { topic: a.topic, text: a.text, acts: [] }; }
  let prev = null;
  for (const q of (x.after || [])) prev = Object.assign({ q }, C.reply(S, day, q, { prev }));
  const a = C.reply(S, day, x.q, { prev });
  return { topic: a.topic, text: a.text, acts: (a.acts || []).map((c) => Object.assign({ kind: c.kind, ok: c.ok !== false }, c.args)) };
}
// Whether `got` holds everything `want` does (days as steps from today, lists in any order).
function holds(got, want, day) {
  return Object.entries(want).every(([k, v]) => {
    let g = got[k];
    if (got.kind === 'move' && (k === 'from' || k === 'to')) g = g - day;
    if (Array.isArray(v) && !Array.isArray(g)) return v.includes(g); // (any one of these)
    if (Array.isArray(v)) return Array.isArray(g) && v.every((e) => g.includes(e)) && (k !== 'weekdays' || g.length === v.length);
    if (v && typeof v === 'object') return !!g && Object.entries(v).every(([kk, vv]) => JSON.stringify(g[kk]) === JSON.stringify(vv));
    return g === v;
  });
}
const words = (t) => String(t || '').replace(/[*_#>|`-]+/g, ' ').split(/\s+/).filter((w) => /\w/.test(w)).length;
// What's wrong with an answer, in a few words each (none: it's right).
export function faults(x, a, S, day) {
  const out = [];
  const list = (v) => (Array.isArray(v) ? v : [v]);
  if ('topic' in x && !list(x.topic).includes(a.topic)) out.push(`took it as ${a.topic}, not ${list(x.topic).join(' or ')}`);
  const offered = a.acts.filter((c) => c.ok);
  if (x.act === 'none') { if (offered.length) out.push(`offered ${offered.map((c) => c.kind).join(', ')}`); } else if (x.act) {
    for (const w of list(x.act)) if (!offered.some((g) => holds(g, w, day))) out.push(`didn't offer ${JSON.stringify(w)}${offered.length ? ` but ${JSON.stringify(offered)}` : ''}`);
    if (offered.length > list(x.act).length) out.push(`offered more than it asked for: ${offered.map((c) => c.kind).join(', ')}`);
  } else if (x.act === undefined && offered.length && !['motivation', 'today', 'missed', 'away', 'ill', 'plateau', 'sleep'].includes(a.topic)) { if (!/to tmrw/.test(x.q)) out.push(`offered ${offered.map((c) => c.kind).join(', ')}`); }
  const re = (p) => (typeof p === 'function' ? p(S, day, GH) : p);
  for (const p of x.say || []) if (!re(p).test(a.text)) out.push(`doesn't say ${re(p)}`);
  for (const p of x.not || []) if (re(p).test(a.text)) out.push(`says ${re(p)}`);
  if (!a.text || !a.text.trim()) out.push('says nothing');
  const most = x.words || 90;
  if (words(a.text) > most) out.push(`runs to ${words(a.text)} words (${most} at most)`);
  if (/\b(undefined|null|NaN)\b|\[object|—/.test(a.text)) out.push('has a slip in it');
  return out;
}

/* ------------------------------------------------------------------ the questions */
const results = QUESTIONS.map((x) => {
  const { S, day } = P[x.who];
  const before = JSON.stringify([S.events, S.profile, S.protein, S.excluded, S.pain]);
  let a;
  try { a = ask(S, day, x); } catch (e) { a = { topic: 'error', text: String(e && e.stack).split('\n').slice(0, 2).join(' '), acts: [] }; }
  const f = faults(x, a, S, day);
  if (JSON.stringify([S.events, S.profile, S.protein, S.excluded, S.pain]) !== before) f.push('changed something without being told to');
  return { x, a, f };
});
/* ------------------------------------------------------------------ Tailor my plan */
const tailored = TAILOR.map((x) => {
  const { S } = P[x.who || 'main'], T = GH.tailor;
  const t = T.valid(S, T.parse(x.q));
  const f = [];
  for (const [k, v] of Object.entries(x.is)) if (!holds({ [k]: t[k] }, { [k]: v }, 0)) f.push(`${k} is ${JSON.stringify(t[k])}, not ${JSON.stringify(v)}`);
  for (const k of x.not || []) { const g = t[k]; if (Array.isArray(g) ? g.length : g != null) f.push(`${k} is ${JSON.stringify(g)}, and nobody asked`); }
  return { x, a: t, f };
});

const good = results.filter((r) => !r.f.length).length, goodT = tailored.filter((r) => !r.f.length).length;
if (show) for (const { x, a, f } of results) console.log(`\n${f.length ? '✗' : '✓'} [${x.who}] ${(x.after || []).map((q) => `"${q}" … `).join('')}"${x.q}"\n   ${a.topic}: ${a.text.replace(/\n/g, '\n   ')}${a.acts.length ? `\n   + ${JSON.stringify(a.acts)}` : ''}${f.length ? `\n   ✗ ${f.join('\n   ✗ ')}` : ''}`);
console.log(`\nThe coach gets ${good} of ${results.length} questions right (${Math.round((good / results.length) * 100)}%), and Tailor my plan reads ${goodT} of ${tailored.length}.`);
if (!scoreOnly) {
  section('The coach\'s answers');
  check(`at least ${FLOOR.questions} of ${results.length} questions answered as a good coach would`, good >= FLOOR.questions, results.filter((r) => r.f.length).map((r) => `[${r.x.who}] "${r.x.q}": ${r.f.join('; ')}`).join('\n      '));
  check(`at least ${FLOOR.tailor} of ${tailored.length} requests to Tailor my plan read right`, goodT >= FLOOR.tailor, tailored.filter((r) => r.f.length).map((r) => `"${r.x.q}": ${r.f.join('; ')}`).join('\n      '));
  check('the floor is where the score is (raise it when the score goes up)', good <= FLOOR.questions && goodT <= FLOOR.tailor, `${good} and ${goodT}`);
  // The same questions from someone who trains seated: no answer sends them for a walk.
  const walks = [];
  for (const x of QUESTIONS) {
    if (/walk|\brun|jog|step/i.test(`${x.q} ${(x.after || []).join(' ')}`)) continue;
    const { S, day } = P[x.who], T = JSON.parse(JSON.stringify(S));
    T.profile.conditions = [...new Set([...(T.profile.conditions || []), 'seated'])];
    const a = ask(T, day, x);
    if (/\bwalk|shoes on/i.test(a.text)) walks.push(`"${x.q}": ${a.text.slice(0, 200)}`);
  }
  check('someone who trains seated is never sent for a walk', walks.length === 0, walks.slice(0, 8).join('\n      '));
  done();
}
