/* Where a moment of a rep is, and how hard the working muscles glow then: the same for the live 3D
 * figure (figure3d.js) and the rendered clips (figclip.js), so one can take over from the other.
 */
const G = typeof window !== 'undefined' ? window : globalThis;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Where time t sits in the rep: ph is 'con' (lifting), 'ecc' (lowering) or 'hold'. A via point (a
// `through` step with no hold) and the step it leads on to in the same phase are one stretch of it:
// t runs over both and i names the step it ends at, so the glow doesn't start over at the via.
export function phaseAt(move, t) {
  const tl = move.$tl || G.GH.pose.timeline(move);
  let r = ((t % tl.total) + tl.total) % tl.total;
  const n = tl.steps.length;
  const phOf = (i) => (move.rep[i] && move.rep[i].ph) || 'move';
  const joined = (i) => i + 1 < n && tl.steps[i].through && !tl.steps[i].hold && phOf(i + 1) === phOf(i);
  for (let i = 0; i < n; i++) {
    const s = tl.steps[i];
    const raw = phOf(i);
    if (r < s.ms) {
      let j = i, before = 0, all = s.ms;
      for (let q = i - 1; q >= 0 && joined(q); q--) { before += tl.steps[q].ms; all += tl.steps[q].ms; }
      while (joined(j)) { j++; all += tl.steps[j].ms; }
      return { ph: raw === 'ecc' ? 'ecc' : raw === 'iso' ? 'hold' : 'con', step: raw, i: j, t: all ? (before + r) / all : 1 };
    }
    r -= s.ms;
    if (r < s.hold) return { ph: 'hold', step: raw, i, t: s.hold ? r / s.hold : 1, after: raw };
    r -= s.hold;
  }
  return { ph: 'hold', step: 'iso', i: 0, t: 0 };
}
// Glow strength for a phase: bright while lifting, dim while lowering.
export function glowFor(p, T) {
  if (p.step === 'iso') return 0.62 + 0.14 * Math.sin((T / 900) * Math.PI);
  if (p.ph === 'con') return p.step === 'move' ? 0.55 : 0.5 + 0.5 * smooth(0, 0.6, p.t);
  if (p.ph === 'ecc') return 0.72 - 0.34 * smooth(0, 0.8, p.t);
  if (p.after === 'con') return 0.95 + 0.05 * Math.sin((T / 180) * Math.PI);
  if (p.after === 'ecc') return 0.38;
  return 0.55;
}
