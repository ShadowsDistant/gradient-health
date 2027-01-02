/* What a move's motion is drawn from, and the short hash it's found by: a move's bake (motion.js) and its
 * rendered clip (figclip.js) have the same one.
 */
// Everything of a move that decides how its figure moves (not its words, dosing or tempo). A rep
// that flows through its keyframes is drawn from its timing too: the path bends with it.
export function sourceOf(m) {
  const rep = m.rep || [];
  const flowing = !!m.flow || rep.some((s) => s.through);
  return {
    view: m.view || 'side', pin: m.pin || null, poses: m.poses, bend: m.bend || null, props: m.props || [], equip: (m.equip || []).map((e) => { if (!e.one) return e; const o = Object.assign({}, e); delete o.one; return o; }), // (one dumbbell or two, the motion's the same)
    form: m.form || null, uni: !!m.uni, lead: m.leadLimbs || null, chin: /chin/.test(m.id || ''),
    // The muscles only where the lift reads them: a curl's palms-up grip, and which way up a figure
    // seen from above lies.
    mus: (m.view === 'top' ? m.muscles || [] : (m.muscles || [])[0] === 'biceps' ? 1 : 0),
    flow: flowing ? [m.flow ? 1 : 0].concat(rep.map((s) => [s.to, s.ms, s.hold || 0, s.through ? 1 : 0])) : null,
  };
}
// A short hash of plain data (53 bits, in base 36): cyrb53 over its JSON.
export function hash(o) {
  const s = typeof o === 'string' ? o : JSON.stringify(o);
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}
export const hashOf = (m) => hash(sourceOf(m));
