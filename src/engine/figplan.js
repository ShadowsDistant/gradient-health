/* Which picture of a clip shows at which moment of a move's own rep (figclip.js): plain sums, so Node
 * can check every move's (test/media.mjs).
 */
const G = typeof window !== 'undefined' ? window : globalThis;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const ease = (u) => 0.5 - 0.5 * Math.cos(Math.PI * u), uneased = (s) => Math.acos(clamp(1 - 2 * s, -1, 1)) / Math.PI;
// How far from pose a to pose b a pose is (0..1), or null if it isn't on the way. 'a~b~0.5' is halfway.
function along(pose, a, b) {
  if (pose === a) return 0;
  if (pose === b) return 1;
  const [p, q, f] = pose.split('~');
  return p === a && q === b ? Number(f) : p === b && q === a ? 1 - Number(f) : null;
}
// How a move's rep runs through its clip's pictures: for each of its steps, the clip's step that goes
// the same way, or part of it, or one that goes the other way, backwards. null: the clip can't show it.
// at(t): which place of the rep shows t ms in, and so which picture (c.f).
export function planOf(move, c) {
  const tl = move.$tl || G.GH.pose.timeline(move), rep = move.rep, n = tl.steps.length;
  const starts = [], all = c.steps.reduce((a, s) => { starts.push(a); return a + s[1] + s[2]; }, 0);
  const from = (list, i) => list[(i - 1 + list.length) % list.length];
  const steps = [];
  for (let i = 0; i < n; i++) {
    const a = from(rep, i).to, b = rep[i].to;
    let best = null;
    c.steps.forEach((s, j) => {
      const A = from(c.steps, j)[0], p = along(a, A, s[0]), q = A === s[0] && p === 0 && a === b ? 1 : along(b, A, s[0]);
      if (p == null || q == null) return;
      const score = (j === i ? 4 : 0) + (q > p ? 2 : 0) + Math.abs(q - p);
      if (!best || score > best.score) best = { score, p, q, at: starts[j], nf: s[1] };
    });
    if (!best) return null;
    steps.push(best);
  }
  const at = (t) => {
    let r = ((t % tl.total) + tl.total) % tl.total;
    for (let i = 0; i < n; i++) {
      const s = tl.steps[i], k = steps[i];
      if (r < s.ms) { const u = r / s.ms; return (k.at + Math.round((k.p === 0 && k.q === 1 ? u : uneased(k.p + (k.q - k.p) * ease(u))) * k.nf)) % all; }
      r -= s.ms;
      if (r < s.hold) return (k.at + Math.round(uneased(k.q) * k.nf)) % all;
      r -= s.hold;
    }
    return 0;
  };
  return { at, n: all };
}

// The pose a move is known by, as a moment of its rep.
export function keyTime(move, tl) {
  const key = move.key || move.rep[0].to;
  let t = 0;
  for (let i = 0; i < tl.steps.length; i++) { t += tl.steps[i].ms; if (move.rep[i].to === key) return t % tl.total; t += tl.steps[i].hold; }
  return 0;
}
