/* The workout's live side, worked out (GH.live; the 'live' part, with src/ui/live.js): what the voice
 * coach says and when, and what the lock-screen notification shows, both from the events the workout
 * player sends (U.live in src/ui/core.js; the events are listed in docs/DEVELOPING.md, "While you
 * train"). Nothing here touches the page or the phone, so test/live.mjs runs whole scripted workouts
 * through it.
 *
 * - coach(o) follows the events: event(type, data, t) takes one, next(t) is the mouth (the one line
 *   to say now, or when to ask again), done(t, key) says a line has ended, card(t) is the
 *   notification. Times are milliseconds on any one clock.
 * - The rules of the mouth: one line at a time; a line that couldn't start in its time is dropped,
 *   not said late; each new moment (a step, a rest, a pause) drops what was still waiting from the
 *   last; nothing is said twice.
 * - script(events, o) plays a list of events through a coach with a mouth that takes est(text) to say
 *   each line: what was said and when, and each notification.
 */
(function (G) {
  'use strict';
  const GH = G.GH || (G.GH = {});

  /* ---------------------------------------------------------------- settings */
  // S.profile.prefs.live, whatever is in it: both parts off until they're turned on, and everything
  // the voice says on until one is turned off.
  function prefs(S) {
    const p = S && S.profile && S.profile.prefs && S.profile.prefs.live;
    const o = p && typeof p === 'object' ? p : {};
    return { voice: o.voice === true, moves: o.moves !== false, counts: o.counts !== false, cues: o.cues !== false, lock: o.lock === true };
  }

  /* ---------------------------------------------------------------- words */
  const plural = (n, one) => `${n} ${n === 1 ? one : `${one}s`}`;
  // Seconds as a person says them: "45 seconds", "1 minute", "90 seconds", "2 and a half minutes".
  function secs(n) {
    const s = Math.max(0, Math.round(Number(n) || 0));
    if (s === 60) return '1 minute';
    if (s <= 90) return plural(s, 'second');
    const m = Math.floor(s / 60), r = s % 60;
    return !r ? plural(m, 'minute') : r === 30 ? `${m} and a half minutes` : `${plural(m, 'minute')} ${plural(r, 'second')}`;
  }
  // A step's time as the notification writes it: "30 s", "30 min" (not 1800 s), "2:30".
  const short = (s) => (s < 120 ? `${s} s` : s % 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${s / 60} min`);
  // 0:45, 1:30 (the notification's "left" while paused).
  const clock = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  // What the screen writes, as it's said: "25 lb" is "25 pounds", "10 lb dumbbells" is "10 pound
  // dumbbells" (a weight before what it weighs), "30 s" is "30 seconds", and signs a voice would
  // spell out or trip on are words or pauses.
  function clean(text) {
    const unit = (u, one) => (u === 'lb' ? 'pound' : u === 'kg' ? 'kilogram' : u === 's' ? 'second' : 'minute') + (one ? '' : 's');
    return String(text == null ? '' : text)
      .replace(/(\d+(?:\.\d+)?)(½?)\s?(lb|kg|s|min)\b(\s+[A-Za-z])?/g, (m, n, half, u, noun) => `${n}${half ? ' and a half' : ''} ${unit(u, (Number(n) === 1 && !half) || (!!noun && (u === 'lb' || u === 'kg')))}${noun || ''}`)
      .replace(/½/g, ' and a half')
      .replace(/(\d)\s?[x×]\s?(?=\d)/g, '$1 times ')
      .replace(/(\d)\/(?=\d)/g, '$1 ')
      .replace(/\s*[·–—|→]\s*/g, ', ')
      .replace(/&/g, ' and ')
      .replace(/[‘’]/g, '\'')
      .replace(/[^\p{L}\p{N}\s.,'!?:;()%+-]/gu, ' ')
      .replace(/\s+/g, ' ')
      .replace(/\s+([.,!?:;])/g, '$1')
      .trim();
  }
  // A name inside a sentence: "Next: incline push-up" (an all-capitals name keeps its capitals).
  const inline = (name) => { const n = clean(name); return /^[A-Z][a-z]/.test(n) ? n[0].toLowerCase() + n.slice(1) : n; };
  const sideWord = (s) => (s === 'R' ? 'right' : s === 'L' ? 'left' : '');
  const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
  // "left arm", "right leg", "left side".
  const sideOf = (s, limb) => (sideWord(s) ? `${sideWord(s)} ${limb || 'side'}` : '');
  // "12 reps", "1 rep", "30 seconds"; a test has no number.
  function amount(s) {
    if (s.secs) return secs(s.secs);
    if (s.reps) return plural(s.reps, 'rep');
    return s.kind === 'test' ? 'as many good reps as you can' : '';
  }
  const stop = (line) => (line ? `${line.replace(/[.,;:\s]+$/, '')}.` : '');
  // A step as it's said. The first time a move comes: "Single-arm curl, left arm, 12 reps." The same
  // move again says less: "Set 2, left arm, 12 reps.", and its other side only "Right arm, 12 reps."
  function intro(s, last, limb) {
    const same = !!last && last.name === s.name;
    const parts = [];
    if (!same) parts.push(clean(s.name));
    else if (s.set && last.set !== s.set) { const w = s.kind === 'interval' ? s.word || 'round' : 'set'; parts.push(s.of > 1 && s.set === s.of ? `Last ${w}` : `${cap(w)} ${s.set}`); }
    if (s.side) parts.push(sideOf(s.side, limb));
    const a = amount(s);
    if (a) parts.push(a);
    if (s.load && !(same && last.load === s.load)) parts.push(clean(s.load));
    return stop(cap(parts.filter(Boolean).join(', ')));
  }
  // "Rest 45 seconds. Next: incline push-up." When the same move is next, nothing about it, or only
  // its side when that changes ("Next: right side.").
  function restLine(d, cur, limb) {
    const side = d.nextSide ? sideOf(d.nextSide, limb) : '';
    const same = !!cur && cur.name === d.next;
    const next = !d.next ? '' : !same ? `Next: ${inline(d.next)}${side ? `, ${side}` : ''}.` : side && cur.side !== d.nextSide ? `Next: ${side}.` : '';
    return `${d.secs > 0 ? `Rest ${secs(d.secs)}.` : 'Rest.'}${next ? ` ${next}` : ''}`;
  }
  // "Workout done. 24 minutes. Nice work."
  function finishLine(d) {
    const m = Math.round(Number(d && d.minutes) || 0);
    return `Workout done.${m > 0 ? ` ${plural(m, 'minute')}.` : ''} Nice work.`;
  }
  // About how long a line takes to say, in ms: what the plan leaves for it before the next one.
  const est = (text) => { const t = String(text || ''); return 280 + t.length * 62 + (t.match(/[.,:;]/g) || []).length * 160; };
  const SAMPLE = 'Single-arm curl, left arm, 12 reps.';

  /* ---------------------------------------------------------------- the moves */
  // A step's move, by its id if the player gives one, else by its name as the screen shows it.
  const LEG_FAMS = ['squat', 'hinge', 'glute'];
  function moveOf(s) {
    const M = GH.moves && GH.moves.MOVES;
    if (!M || !s) return null;
    if (s.id && M[s.id]) return M[s.id];
    for (const id of Object.keys(M)) if (M[id].name === s.name) return M[id];
    return null;
  }
  // How long one rep takes, in ms, where the move has a tempo (a way down and a way up: the same
  // moves the screen shows "Control 2 s · Drive 1 s" for); null for holds and flowing moves. It's
  // the figure's own pace. (Dead bugs and twists count each side, as the brain's times do.)
  function tempoOf(s) {
    if (s && s.tempo > 0) return Math.round(Math.max(1.2, Math.min(12, Number(s.tempo))) * 1000);
    const m = moveOf(s);
    const rep = (m && m.rep) || [];
    if (rep.length < 2 || rep.some((x) => x.ph !== 'con' && x.ph !== 'ecc') || !rep.some((x) => x.ph === 'con') || !rep.some((x) => x.ph === 'ecc')) return null;
    let ms = rep.reduce((a, x) => a + (x.ms || 0) + (x.hold || 0), 0);
    if (/^ab_deadbug/.test(m.id) || m.id === 'rot_russian') ms /= 2;
    return Math.round(Math.max(1200, Math.min(12000, ms)));
  }
  // The limb a side is named by, as the player names it: an arm or a leg for a set, a side for a
  // stretch, a warm-up or a finisher round (and for a move this doesn't know).
  function limbOf(s) {
    const m = moveOf(s);
    if (!m || !s || (s.kind !== 'set' && s.kind !== 'test')) return 'side';
    return LEG_FAMS.includes(m.family) ? 'leg' : 'arm';
  }

  /* ---------------------------------------------------------------- the coach */
  // How long a line stays worth saying after its time, in ms. A count that can't start in half a
  // second is skipped (the next one is on its way); a move's line waits for the one before it.
  const KEEP = { line: 6000, cue: 8000, count: 600, go: 1500, half: 2000, ten: 1500, tick: 450, status: 2500, finish: 10000 };
  const LEAD = 2500; // after the move is said, before the first rep is counted: time to get set
  const GAP = 350; // a breath between two lines
  const COUNT_MAX = 50;
  const num = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : null; };
  const str = (v, max) => (typeof v === 'string' && v ? v.slice(0, max || 80) : null);
  function stepOf(d) {
    const side = d.side === 'L' || d.side === 'R' ? d.side : null;
    return {
      i: Number.isInteger(d.i) && d.i >= 0 ? d.i : null, kind: ['set', 'warmup', 'cooldown', 'interval', 'test'].includes(d.kind) ? d.kind : 'set',
      name: str(d.name) || 'Next move', side, reps: num(d.reps) ? Math.round(num(d.reps)) : null, secs: num(d.secs) ? Math.round(num(d.secs)) : null,
      set: num(d.set) ? Math.round(num(d.set)) : null, of: num(d.of) ? Math.round(num(d.of)) : null, load: str(d.load, 40), cue: str(d.cue, 160),
      first: d.first === true, next: str(d.next), id: str(d.id, 40), tempo: num(d.tempo),
      word: ['round', 'part', 'move'].includes(d.word) ? d.word : null, label: str(d.label, 40), // (a timed round's block and what it counts)
    };
  }

  function coach(o) {
    const opt = o || {};
    const P = () => Object.assign({ voice: false, moves: true, counts: true, cues: true, lock: false }, typeof opt.prefs === 'function' ? opt.prefs() : opt.prefs);
    const tempo = opt.tempo || tempoOf, limb = opt.limb || limbOf;
    const st = {
      open: false, title: '', steps: 0,
      step: null, last: null, // the step on screen, and the one before it (for a shorter line)
      phase: 'idle', // idle | step | timed (its clock runs) | switch | rest | between (a rest over) | done
      paused: false, stuck: false,
      timer: null, // { n, kind: 'step' | 'rest' | 'switch', of, end, left (while paused) }
      rest: null, sw: null,
      plan: [], // what's still to say, soonest first: { key, at, text, keep, kind, k, name }
      said: new Set(), cued: new Set(),
      speaking: null, // { key, until: when it's given up on }
      hush: false, // what's being said should stop (a pause, the player closing)
      count: null, // { ms, set: the counts follow the real end of the move's line }
      n: 0,
    };
    const add = (key, at, text, keep, kind, more) => {
      if (!text || st.said.has(key) || st.plan.some((x) => x.key === key)) return;
      st.plan.push(Object.assign({ key, at, text, keep, kind }, more));
      st.plan.sort((a, b) => a.at - b.at);
    };
    const drop = (kind) => { st.plan = kind ? st.plan.filter((x) => x.kind !== kind) : []; if (!kind || kind === 'count') st.count = null; };
    const sid = (s) => `${s.i == null ? st.n : s.i}:${s.name}:${s.side || ''}:${s.set || ''}`;

    // A step's lines: the move and the amount, its one cue the first time, then the reps counted at
    // the move's pace. turn: the same move's other side, come straight after the first with no
    // changeover of its own (a player that has one sends switch, and that says it). told: Android
    // said this step's name a moment ago, as its rest ran out with the page asleep (see ended), so
    // the line leaves the name out.
    function planStep(s, t, p, turn, told) {
      let at = t;
      if (p.moves) { const line = `${turn ? 'Switch sides. ' : ''}${intro(s, told ? { name: s.name, set: s.set, load: null } : st.last, limb(s))}`; add(`intro:${sid(s)}`, at, line, KEEP.line, 'line'); at += est(line) + GAP; }
      if (p.cues && s.cue && s.first && !st.cued.has(s.name)) { const cue = stop(clean(s.cue)); add(`cue:${s.name}`, at, cue, KEEP.cue, 'cue', { name: s.name }); at += est(cue) + GAP; }
      const ms = p.counts && s.reps && !s.secs ? tempo(s) : null;
      if (!ms) return;
      st.count = { ms, set: at === t };
      for (let k = 1; k <= Math.min(s.reps, COUNT_MAX); k++) add(`count:${sid(s)}:${k}`, at + LEAD + k * ms, String(k), KEEP.count, 'count', { k });
    }
    // The counts start from when the move's line really ended (a voice is quicker or slower than est).
    function anchor(t) {
      if (!st.count || st.count.set || st.plan.some((x) => x.kind === 'line' || x.kind === 'cue')) return;
      st.count.set = true;
      for (const x of st.plan) if (x.kind === 'count') x.at = t + LEAD + x.k * st.count.ms;
    }
    // A clock's marks, from where its end is now: go, halfway, 10 seconds and 3-2-1 on a hold or a
    // timed step; 10 seconds before a rest ends.
    function planMarks(t, first) {
      const tm = st.timer, s = st.step;
      drop('mark');
      if (!tm || st.paused) return;
      const mark = (key, at, text, keep) => { if (at >= t - 300) add(key, Math.max(at, t), text, keep, 'mark'); };
      if (tm.kind === 'rest') { if (tm.of >= 20) mark(`ten:rest:${tm.n}:${tm.of}`, tm.end - 10000, '10 seconds', KEEP.ten); return; }
      if (tm.kind !== 'step' || !s) return;
      const id = sid(s);
      if (first && tm.of >= 5 && tm.end - t >= 3500) add(`go:${id}`, t, 'Go', KEEP.go, 'mark');
      if (tm.of >= 28) mark(`half:${id}`, tm.end - tm.of * 500, 'Halfway', KEEP.half);
      if (tm.of >= 20) mark(`ten:${id}:${tm.of}`, tm.end - 10000, '10 seconds', KEEP.ten);
      if (tm.of >= 8) for (const k of [3, 2, 1]) mark(`tick:${id}:${tm.of}:${k}`, tm.end - k * 1000, String(k), KEEP.tick);
    }
    const timerOf = (kind, s, t) => (s > 0 ? { n: ++st.n, kind, of: Math.round(s), end: t + Math.round(s) * 1000 } : null);

    function event(type, data, t) {
      const d = data && typeof data === 'object' ? data : {};
      const p = P();
      if (type === 'start') {
        const title = str(d.title) || '';
        if (title !== st.title) st.cued.clear();
        drop();
        Object.assign(st, { open: true, title, steps: num(d.steps) || 0, step: null, last: null, phase: 'idle', paused: false, stuck: false, timer: null, rest: null, sw: null });
        st.said.clear();
      } else if (type === 'step') {
        drop();
        const s = stepOf(d);
        const turn = (st.phase === 'step' || st.phase === 'timed') && !!st.last && st.last.name === s.name && !!s.side && !!st.last.side && st.last.side !== s.side;
        const told = !!st.told && st.told.name === s.name && t - st.told.at < 30000;
        Object.assign(st, { open: true, step: s, phase: 'step', paused: false, stuck: false, timer: null, rest: null, sw: null, told: null });
        if (p.voice) planStep(s, t, p, turn, told);
        st.last = s;
      } else if (type === 'count') {
        if (!st.open || st.paused) return;
        const left = Math.max(0, Math.round(Number(d.left) || 0));
        const of = Math.max(left, Math.round(Number(d.of) || 0));
        const kind = d.rest ? 'rest' : st.phase === 'switch' ? 'switch' : 'step';
        if (d.rest && st.phase !== 'rest') { st.phase = 'rest'; st.rest = st.rest || { next: null, nextSide: null }; }
        if (!d.rest && st.phase === 'step') st.phase = 'timed';
        const end = t + left * 1000;
        const tm = st.timer;
        // (A clock of a few seconds before the real one is a get-ready count: the real one is a first.)
        const first = !tm || tm.kind !== kind || (kind === 'step' && tm.of < 5 && of >= 5);
        // The same clock while its end holds within a second and a half; time added or taken off
        // (or a new clock) starts from this count. Of counts that agree, the earliest end is right:
        // a count can come late, never early.
        if (first || tm.of !== of || Math.abs(end - tm.end) > 1500) st.timer = { n: first ? ++st.n : tm.n, kind, of, end };
        else tm.end = Math.min(tm.end, end);
        if (p.voice && p.counts) planMarks(t, first);
      } else if (type === 'rest') {
        drop();
        const s = num(d.secs) || 0;
        Object.assign(st, { open: true, phase: 'rest', paused: false, stuck: false, timer: timerOf('rest', s, t), rest: { next: str(d.next), nextSide: d.nextSide === 'L' || d.nextSide === 'R' ? d.nextSide : null }, sw: null });
        if (p.voice && p.moves) add(`rest:${++st.n}`, t, restLine({ secs: s, next: st.rest.next, nextSide: st.rest.nextSide }, st.step, 'side'), KEEP.line, 'line');
        if (p.voice && p.counts) planMarks(t, false);
      } else if (type === 'restEnd') {
        drop();
        if (st.phase === 'rest') st.phase = 'between';
        st.timer = null;
      } else if (type === 'switch') {
        drop();
        const side = d.side === 'L' || d.side === 'R' ? d.side : null;
        Object.assign(st, { open: true, phase: 'switch', paused: false, stuck: false, timer: timerOf('switch', num(d.secs) || 0, t), sw: { side } });
        if (p.voice && p.moves) add(`switch:${++st.n}`, t, 'Switch sides', KEEP.line, 'line');
      } else if (type === 'pause') {
        if (!st.open || st.paused) return;
        drop();
        st.paused = true;
        st.hush = true;
        if (st.timer) st.timer.left = Math.max(0, st.timer.end - t);
        if (p.voice && p.moves) add(`pause:${++st.n}`, t, 'Paused', KEEP.status, 'line');
      } else if (type === 'resume') {
        if (!st.open || !st.paused) return;
        drop();
        st.paused = false;
        if (st.timer) { st.timer.end = t + (st.timer.left || 0); delete st.timer.left; }
        if (p.voice && p.moves) add(`resume:${++st.n}`, t, 'Back to it', KEEP.status, 'line');
        if (p.voice && p.counts) planMarks(t, false);
      } else if (type === 'done') {
        drop();
        Object.assign(st, { open: false, phase: 'done', paused: false, timer: null, step: null });
        if (p.voice && p.moves) add('done', t, finishLine(d), KEEP.finish, 'line');
      } else if (type === 'close') {
        if (st.phase === 'done') return; // (finished already: its last line is left to end)
        drop();
        Object.assign(st, { open: false, phase: 'idle', paused: false, timer: null, step: null });
        st.hush = true;
      }
    }

    // The mouth. { say: { key, text, hold }, wake, hush }: a line to say now (hold: how long after
    // it the next one comes, when that's soon: the music stays down till then), else when to ask
    // again (null: at the next event), and whether what's being said should stop first.
    function next(t) {
      const out = { say: null, wake: null, hush: false };
      if (st.hush) { st.hush = false; st.speaking = null; out.hush = true; }
      if (!P().voice) {
        if (st.speaking) out.hush = true;
        st.speaking = null;
        drop();
        return out;
      }
      if (st.speaking && t >= st.speaking.until) st.speaking = null;
      st.plan = st.plan.filter((x) => t <= x.at + x.keep);
      const head = st.plan[0];
      if (!head) return out;
      if (st.speaking) { out.wake = st.speaking.until; return out; }
      if (head.at > t) { out.wake = head.at; return out; }
      st.plan.shift();
      st.said.add(head.key);
      if (head.kind === 'cue') st.cued.add(head.name);
      const ms = est(head.text);
      st.speaking = { key: head.key, until: t + ms * 2 + 1500 };
      // (Between two counts the music stays down, up to five seconds; otherwise only when the next
      // line follows within a second and a half.)
      const nx = st.plan[0];
      const after = nx ? nx.at - (t + ms) : Infinity;
      out.say = { key: head.key, text: head.text, hold: nx && after <= (head.kind === 'count' && nx.kind === 'count' ? 5000 : 1500) ? Math.max(0, Math.round(after)) + 300 : 0 };
      return out;
    }
    function done(t, key) {
      if (!st.speaking || (key && st.speaking.key !== key)) return;
      st.speaking = null;
      anchor(t);
    }
    // A button's command didn't apply (the player is somewhere the events don't say, a check-in):
    // the notification says to open the app, until the next event.
    function refused() { if (st.open) st.stuck = true; }
    // Android said a rest's end itself, with the name of what's next (the card's end.say): the step's
    // own line, when the page catches up, doesn't say the name again.
    function ended(t) { if (st.open && st.phase === 'rest' && st.rest && st.rest.next) st.told = { name: st.rest.next, at: t }; }

    // The notification at time t, or null when there's none to show: { title, text, sub, endAt (0:
    // no countdown), paused, main ('Done' | 'Next' | 'Skip rest' | null), pause ('pause' |
    // 'resume'), end: what to say and show if the countdown ends and nothing new has come ({ say,
    // title, text }) }. A countdown that ran out most of a second ago shows that end itself.
    function card(t) {
      const p = P();
      if (!p.lock || !st.open) return null;
      const s = st.step, tm = st.timer;
      const over = !!tm && !st.paused && t != null && t > tm.end + 800;
      const running = !!tm && !st.paused && !over;
      const c = { title: st.title || 'Workout', text: '', sub: s && s.i != null && st.steps ? `${s.i + 1} of ${st.steps}` : '', endAt: running ? Math.round(tm.end / 100) * 100 : 0, paused: st.paused, main: 'Next', pause: st.paused ? 'resume' : 'pause', end: null };
      let end = null;
      if (st.phase === 'rest' || st.phase === 'between') {
        const r = st.rest || {};
        const next = r.next ? `${r.next}${r.nextSide ? `, ${sideWord(r.nextSide)} side` : ''}` : '';
        if (st.phase === 'rest') {
          c.title = 'Rest';
          c.text = next ? `Next: ${next}` : '';
          c.main = 'Skip rest';
          end = { say: p.voice && p.moves ? `Rest over.${r.next ? ` ${stop(clean(r.next))}` : ''}` : '', title: r.next || 'Rest over', text: 'Rest over' };
        } else { c.title = r.next || 'Rest over'; c.text = 'Rest over'; }
      } else if (st.phase === 'switch') {
        c.title = 'Switch sides';
        c.text = st.sw && st.sw.side ? `${cap(sideOf(st.sw.side, s ? limb(s) : 'side'))} next` : '';
      } else if (s) {
        const timed = st.phase === 'timed';
        const parts = [];
        if (s.set && s.of > 1) parts.push(`${s.kind === 'interval' ? cap(s.word || 'round') : 'Set'} ${s.set} of ${s.of}`);
        else if (s.kind !== 'set') parts.push({ warmup: 'Warm-up', cooldown: 'Cool-down', interval: s.label || 'Finisher', test: 'Left and right test' }[s.kind]);
        if (!timed || st.paused) parts.push(s.secs ? short(s.secs) : s.reps ? plural(s.reps, 'rep') : '');
        if (s.side) parts.push(cap(sideOf(s.side, limb(s))));
        if (s.load) parts.push(s.load);
        c.title = s.name;
        c.text = parts.filter(Boolean).join(' · ');
        c.main = s.reps && !s.secs ? 'Done' : 'Next';
        if (timed) end = { say: p.voice && p.counts ? 'Time' : '', title: s.name, text: 'Time is up' };
      }
      if (running) c.end = end;
      else if (over && end) { c.title = end.title; c.text = end.text; c.main = 'Next'; }
      if (st.paused) c.text = `Paused${tm && tm.left > 0 ? ` · ${clock(tm.left)} left` : ''}`;
      if (st.stuck) { c.text = 'Open the app to go on'; c.main = null; c.end = null; }
      return c;
    }
    return { event, next, done, card, refused, ended, state: st };
  }

  /* ---------------------------------------------------------------- a whole run */
  // events: [{ t, type, data }] in order. o: coach's options, plus pace (how long the voice takes,
  // against est: 1 by default) and tail (ms played on after the last event). Returns { said: [{ at,
  // text, key, cut }], cards: [{ at, card }] }: each line as it started (cut: stopped short), and
  // each change of the notification.
  function script(events, o) {
    const opt = o || {};
    const c = coach(opt);
    const said = [], cards = [];
    let t = events.length ? events[0].t : 0;
    let speak = null; // { key, end }
    let shown;
    const play = (until) => {
      for (let guard = 0; guard < 100000; guard++) {
        const r = c.next(t);
        if (r.hush && speak) { if (speak.end > t) said[said.length - 1].cut = true; speak = null; }
        if (r.say) { said.push({ at: t, text: r.say.text, key: r.say.key }); speak = { key: r.say.key, end: t + Math.round(est(r.say.text) * (opt.pace || 1)) }; continue; }
        const at = speak ? speak.end : r.wake;
        if (at == null || at > until) return;
        t = Math.max(t, at);
        if (speak && t >= speak.end) { const k = speak.key; speak = null; c.done(t, k); }
      }
    };
    const note = () => { const k = c.card(t); const j = JSON.stringify(k); if (j !== shown) { shown = j; cards.push({ at: t, card: k }); } };
    for (const e of events) {
      play(e.t);
      t = Math.max(t, e.t);
      c.event(e.type, e.data, t);
      note();
    }
    play(t + (opt.tail != null ? opt.tail : 120000));
    return { said, cards };
  }

  GH.live = { prefs, coach, script, est, secs, clean, intro, restLine, finishLine, tempoOf, limbOf, KEEP, LEAD, SAMPLE };
})(typeof window !== 'undefined' ? window : globalThis);
