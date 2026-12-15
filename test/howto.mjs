// How to do each move, in words (GH.howto, src/data/howto.js): every move in the library reads in
// the same three beats (where to start, the move, where it ends), has its one common mistake with
// what to do instead, says how to breathe and, for strength moves and stretches, where it should be
// felt; and the moments its three stills are taken at. Also the content checks of the 1.16
// research's checklist that are about a move's words (C11, K1 to K11): a set-up, a movement and a
// finish line, a mistake with a positive fix, a breathing line, three cues at most, none of them a
// "don't", none longer than a line someone can take in mid-set.
import { load, check, section, done } from './lib.mjs';

const GH = load('src/data/moves.js', 'src/data/moves-access.js', 'src/engine/pose.js', 'src/data/howto.js');
const M = GH.moves, H = GH.howto, P = GH.pose;
const ids = Object.keys(M.MOVES);
const words = (s) => String(s).split(/\s+/).filter(Boolean).length;
const sentence = (s) => typeof s === 'string' && /^[A-Z0-9]/.test(s) && /[.]$/.test(s) && !/[–—!]/.test(s) && !/\s{2,}/.test(s);

section('Every move reads in three beats');
{
  const bad = [];
  const seen = new Map();
  for (const id of ids) {
    const m = M.MOVES[id], h = H.of(m);
    if (!h) { bad.push(`${id}: no how-to`); continue; }
    for (const k of ['start', 'move', 'finish']) {
      if (!sentence(h[k])) bad.push(`${id} ${k}: "${h[k]}"`);
      // A beat is one or two short sentences: read before the set, not during it.
      else if (words(h[k]) > 20 || words(h[k]) < 2) bad.push(`${id} ${k}: ${words(h[k])} words`);
    }
    if (h.start === h.move || h.move === h.finish || h.start === h.finish) bad.push(`${id}: two beats say the same`);
    // K1: the set-up says a position, a grip or a place: not a pace, not a count.
    if (/slow \d count|as fast as you can|Half rep|That is one/.test(h.start)) bad.push(`${id}: its start is a pace ("${h.start}")`);
    const key = [h.start, h.move, h.finish].join('|');
    // (Versions of one move share their beats; two different moves shouldn't read exactly alike.)
    const twin = seen.get(key);
    if (twin && M.MOVES[twin].form !== m.form && H.LIKE[id] !== twin && H.LIKE[twin] !== id && (H.LIKE[id] || id) !== (H.LIKE[twin] || twin)) bad.push(`${id} reads exactly like ${twin}`);
    seen.set(key, id);
  }
  check(`K1-K3: a start, a move and a finish for each of the ${ids.length} moves, a sentence or two each`, ids.length >= 302 && !bad.length, bad.slice(0, 15));
  // A slower, paused or faster version has its plain version's beats and its own pace.
  const likeBad = [];
  for (const [id, base] of Object.entries(H.LIKE)) {
    const a = H.of(M.MOVES[id]), b = M.MOVES[base] && H.of(M.MOVES[base]);
    if (!M.MOVES[id] || !b) { likeBad.push(`${id}: ${base}`); continue; }
    if (a.start !== b.start || a.move !== b.move || a.finish !== b.finish) likeBad.push(`${id}: not ${base}'s beats`);
    if (!a.tempo) likeBad.push(`${id}: no pace line`);
  }
  check(`a tempo version reads as its plain version plus its pace (${Object.keys(H.LIKE).length})`, !likeBad.length, likeBad);
  check('"Curl, 3-sec lowering": the curl\'s beats, then "Lower for a slow 3 count."', H.of(M.MOVES.curl_slow).start === H.of(M.MOVES.curl_std).start && H.of(M.MOVES.curl_slow).tempo === 'Lower for a slow 3 count.' && H.of(M.MOVES.curl_std).tempo === '');
  check('every written entry is for a move that exists', Object.keys(H.HOW).concat(Object.keys(H.LIKE)).every((id) => M.MOVES[id]), Object.keys(H.HOW).concat(Object.keys(H.LIKE)).filter((id) => !M.MOVES[id]));
  // A few read in full, so a change to the generator shows.
  const swing = H.of(M.MOVES.wu_legswing);
  check('leg swings: hold on, swing one leg, and the screen says when to switch', swing.start === 'Stand side-on to a wall or chair and hold it for balance.' && swing.move === 'Swing one leg forward and back, easy.' && /switch legs/.test(swing.finish), swing);
  const sq = H.of(M.MOVES.sq_bw);
  check('a squat: from the move\'s own cues where they say it', sq.move === M.MOVES.sq_bw.cues[1] && sq.finish === M.MOVES.sq_bw.cues[2] && /^Stand with your feet shoulder-width apart/.test(sq.start), sq);
  // A move nobody wrote an entry for gets its cues, and a finish from how its rep goes.
  const made = H.of({ id: 'new_move', name: 'New move', cues: ['Stand tall, hands on hips.', 'Bend your knees a little.', 'Chest up.'], rep: [{ to: 'b', ms: 1000, ph: 'ecc' }, { to: 'a', ms: 1000, ph: 'con' }], mistake: 'Something nobody wrote a fix for.', group: 'legs', muscles: ['quads'] });
  check('a new move with no entry: its cues, and a finish made from its rep', made.start === 'Stand tall, hands on hips.' && made.move === 'Bend your knees a little.' && made.finish === 'Come back up to where you started.' && made.fix === '' && /front of your thighs/.test(made.feel), made);
}

section('The common mistake, and what to do instead');
{
  const bad = [];
  for (const id of ids) {
    const m = M.MOVES[id], h = H.of(m);
    if (!m.mistake || h.mistake !== m.mistake) bad.push(`${id}: no mistake`);
    else if (!sentence(h.fix)) bad.push(`${id}: no fix for "${m.mistake}"`);
    // R25: the fix is an action, said as what to do.
    else if (/\b(don't|do not|avoid|never|stop \w+ing)\b/i.test(h.fix)) bad.push(`${id}: its fix is a don't ("${h.fix}")`);
    else if (words(h.fix) > 14) bad.push(`${id}: its fix runs to ${words(h.fix)} words`);
    else if (h.fix === h.mistake) bad.push(`${id}: its fix is its mistake`);
  }
  check('K4: one common mistake for every move, each with a fix worded as what to do', !bad.length, bad.slice(0, 15));
  check('every fix written is for a mistake some move has', Object.keys(H.FIX).every((k) => ids.some((id) => M.MOVES[id].mistake === k)), Object.keys(H.FIX).filter((k) => !ids.some((id) => M.MOVES[id].mistake === k)));
  // (A fix is shared by every move with that mistake: it mustn't tell someone sitting to stand, or
  // just repeat a beat they've read a moment before.)
  const odd = ids.filter((id) => { const m = M.MOVES[id], h = H.of(m); return (/^Stand\b/.test(h.fix) && m.pos !== 'stand') || [h.start, h.move, h.finish].includes(h.fix); });
  check('each move\'s fix fits how it\'s done (no "Stand tall" for a seated curl) and says something its beats don\'t', !odd.length, odd);
}

section('Where it should be felt, and how to breathe');
{
  const noFeel = ids.filter((id) => { const m = M.MOVES[id]; return !H.of(m).feel && !['conditioning', 'impact', 'balance'].includes(m.group) && id !== 'walk' && (m.group !== 'mobility' || (m.mobFor || []).length); });
  check('K5: every strength move says where to feel it, every stretch where it stretches', !noFeel.length, noFeel);
  check('a curl: the front of your upper arms; a one-arm curl: of your upper arm; a stretch: a gentle stretch', H.of(M.MOVES.curl_std).feel === 'You should feel it in the front of your upper arms.' && H.of(M.MOVES.curl_1arm).feel === 'You should feel it in the front of your upper arm.' && /^You should feel a gentle stretch in /.test(H.of(M.MOVES.mob_hipflexor).feel), [H.of(M.MOVES.curl_std).feel, H.of(M.MOVES.mob_hipflexor).feel]);
  check('intervals, impact and balance work are felt all over: no line', ['fin_jacks', 'imp_heel', 'bal_one', 'walk'].every((id) => H.of(M.MOVES[id]).feel === ''));
  check('K6: a breathing line for every move', ids.every((id) => sentence(H.of(M.MOVES[id]).breathe)), ids.filter((id) => !sentence(H.of(M.MOVES[id]).breathe)));
}

section('The cues on a step\'s screen');
{
  // The six fast-rep moves' first cue is a rule of its own (up fast, down slow, stop while quick:
  // test/simulate.mjs holds its words), so it's as long as it needs to be.
  const POWER = /as fast as you can/;
  const bad = [], long = [];
  let over8 = 0, all = 0;
  for (const id of ids) {
    const m = M.MOVES[id];
    if (!Array.isArray(m.cues) || m.cues.length !== 3) { bad.push(`${id}: ${m.cues ? m.cues.length : 0} cues`); continue; }
    for (const c of m.cues) {
      all++;
      if (/\b(don't|do not|avoid|never)\b/i.test(c)) bad.push(`${id}: "${c}"`);
      if (POWER.test(c)) continue;
      if (words(c) > 8) over8++;
      if (words(c) > 12) long.push(`${id} (${words(c)}): "${c}"`);
    }
  }
  check('K11: three cues a move, none of them a "don\'t" or an "avoid"', !bad.length, bad.slice(0, 12));
  check(`K11: no cue longer than 12 words (${over8} of ${all} run past the 8 the research suggests)`, !long.length && over8 < all * 0.2, long.slice(0, 12));
}

section('Words that match what the figure shows (1.16\'s review of the 3D figure)');
{
  // Every word a move has on screen: its cues (for each kit it has words for) and its how-to beats.
  const said = (id, load) => { const m = M.MOVES[id], h = H.of(m, load); return [...M.cuesFor(m, load), h.start, h.move, h.finish].join(' '); };
  check('world\'s greatest stretch: the back knee stays up off the floor', !/knee down/i.test(said('mob_wgs')) && /knee (up )?off the floor/.test(said('mob_wgs')), said('mob_wgs'));
  check('child\'s pose: knees hip-width, hips back toward the heels (not wide, not sitting on them)', !/knees wide|sit back on your heels/i.test(said('mob_child')) && /hip-width/.test(said('mob_child')), said('mob_child'));
  check('wall angels: "a wall" you bring, whether or not one is drawn', !/\bthe wall\b/.test(said('wu_angels')) && /against a wall/.test(said('wu_angels')), said('wu_angels'));
  check('arm circles: one size, one way round, standing or seated', ['wu_circles', 'wu_seat_circles'].every((id) => !/bigger|direction|other way/i.test(said(id)) && !M.MOVES[id].half), said('wu_circles'));
  check('cat-cow: says what the head and the tailbone do', /chin/.test(said('mob_catcow')) && /tail/.test(said('mob_catcow')) && !/Round up, then let your belly drop/.test(said('mob_catcow')), said('mob_catcow'));
  const goblets = ['sq_goblet', 'sq_goblet_pause', 'sq_goblet_power', 'abl_kb', 'abl_kb_slow'];
  check('with dumbbells, a goblet squat and a weighted crunch hold one in each hand, in the cues and the how-to', goblets.every((id) => /a dumbbell in each hand/.test(said(id, 'db')) && !/the weight/.test(said(id, 'db'))), goblets.map((id) => said(id, 'db')));
  check('and with a kettlebell, "the weight" as before', goblets.every((id) => /the weight/.test(said(id, 'kb')) && !/dumbbell/.test(said(id, 'kb'))), goblets.map((id) => said(id, 'kb')));
}

section('When the stills are taken');
{
  const bad = [];
  for (const id of ids) {
    const m = M.MOVES[id], t = H.times(m), total = P.timeline(m).total;
    if (t.length !== 3 || t[0] !== 0 || t[2] !== 0 || !(t[1] > 0 && t[1] < total)) bad.push(`${id}: ${t} of ${total}`);
  }
  check('K8: start and finish at the rep\'s start, the move at a moment inside the rep, for every move', !bad.length, bad.slice(0, 10));
  // The middle still is the far end of the rep: the pose the move is known by.
  const far = (id) => { const m = M.MOVES[id], t = H.times(m)[1]; let at = 0; for (const s of m.rep) { at += s.ms; if (Math.abs(at - t) < 1) return s.to; at += s.hold || 0; } return null; };
  check('the move\'s still is its far end: the top of a curl, the bottom of a squat, a lunge at its lowest', far('curl_std') === 'b' && far('sq_bw') === 'b' && far('sq_lunge') === 'b' && far('ab_deadbug') === 'b', [far('curl_std'), far('sq_bw'), far('sq_lunge')]);
  // The poses at those moments draw (the flat figure, which the 3D one is lifted from).
  let drew = 0;
  const cant = [];
  for (const id of ids) { try { for (const t of H.times(M.MOVES[id])) { const pts = P.frameAt(M.MOVES[id], t); if (pts && pts.hip) drew++; } } catch (e) { cant.push(`${id}: ${e.message}`); } }
  check(`each of them poses the figure (${drew} stills)`, !cant.length && drew === ids.length * 3, cant.slice(0, 5));
}

done();
