/* How to do a move, on screen (the `howto` chunk, with its words in src/data/howto.js): the three
 * beats of a move, each with a still of the figure at that moment and one sentence, then its one
 * common mistake and what to do instead. The workout player shows it the first time someone meets a
 * move (its walk-through, src/ui/player.js), and a move's How to sheet has it under the moving
 * figure (src/ui/moves.js).
 *
 * U.howTo.html(moveId, o)       the beats and the mistake, as markup. o.more: also where the move
 *                               should be felt and how to breathe (the sheet); o.load: the kit it's
 *                               done with ('db', 'kb'), for its words.
 * U.howTo.stills(root, id, side)  draws the stills into html()'s markup under root: from the move's
 *                               rendered clip if it has one; else the flat figure at once, the 3D
 *                               figure's still over it when 3D is the setting.
 */
(function (G) {
  'use strict';
  const GH = G.GH || (G.GH = {});
  const U = GH.ui = GH.ui || {};
  const M = () => GH.moves;
  const BEATS = ['Start', 'Move', 'Finish'];

  function html(moveId, o) {
    const opt = o || {};
    const m = M().MOVES[moveId], h = m && GH.howto ? GH.howto.of(m, opt.load, opt.kit || GH.brain.eqFor(U.S, U.today())) : null;
    if (!h) return '';
    const at = GH.howto.times(m);
    const rows = [h.start, h.move, h.finish].map((text, i) => `<li class="how-step"><span class="how-pic" data-how-t="${Math.round(at[i])}" data-morph="keep" aria-hidden="true"></span><span class="how-text"><b class="how-beat">${BEATS[i]}</b><span class="t-callout">${U.esc(text)}</span></span></li>`).join('');
    // The mistake is named as one before it's read (R25), then what to do instead.
    const mistake = h.mistake ? `<div class="how-mistake"><p class="how-label t-footnote">${U.icon('alert', 'sm')}Common mistake</p><p class="t-callout">${U.esc(h.mistake)}</p>${h.fix ? `<p class="t-callout how-fix"><b>Instead:</b> ${U.esc(h.fix)}</p>` : ''}</div>` : '';
    const more = opt.more ? [h.feel, h.breathe].filter(Boolean).map((x) => `<p class="t-callout rf-muted how-more">${U.esc(x)}</p>`).join('') : '';
    return `<div class="how" data-key="how-${U.esc(moveId)}-${opt.side || ''}"><ol class="how-steps">${rows}</ol>${h.tempo ? `<p class="how-tempo t-callout"><b>Pace:</b> ${U.esc(h.tempo)}</p>` : ''}${mistake}${more}</div>`;
  }

  function stills(root, moveId, side) {
    const look = U.figLook ? U.figLook(moveId, side) : null;
    if (!root || !look || !GH.pose) return;
    const { m, o } = look;
    const pics = Array.from(root.querySelectorAll('.how-pic[data-how-t]'));
    const clips = GH.CLIPS && U.figure3dOk && U.figure3dOk() && U.loadClips;
    if (!clips) { drawn(pics, m, o); return; }
    U.loadClips().then((f) => {
      if (!f || !f.has(m)) { drawn(pics, m, o); return; }
      for (const host of pics) {
        if (host.firstChild) continue;
        f.still(m, Object.assign({}, o, { crop: PX(), t: Number(host.dataset.howT) || 0 })).then((b) => { if (b) { if (!host.firstChild) put(host, URL.createObjectURL(b)); } else drawn([host], m, o); }).catch(() => drawn([host], m, o));
      }
    });
  }
  const PX = () => Math.round(84 * Math.min(3, G.devicePixelRatio || 2));
  function put(host, url) {
    const img = document.createElement('img');
    img.alt = '';
    if (url.startsWith('blob:')) img.onload = img.onerror = () => URL.revokeObjectURL(url);
    img.src = url;
    host.textContent = '';
    host.appendChild(img);
  }
  // The figure drawn here.
  function drawn(pics, m, o) {
    for (const host of pics) {
      if (host.firstChild) continue; // drawn already (a re-render keeps it)
      const t = Number(host.dataset.howT) || 0;
      // The flat figure at that moment, at once.
      try { GH.pose.mount(host, m, Object.assign({}, o, { reducedMotion: true })).seek(t); } catch (e) { /* no picture: the sentence stands */ }
    }
    if (!(U.figure3dOk && U.figure3dOk()) || !U.loadFigure) return;
    // The 3D figure's still over it, cropped to the figure, once the 3D part is in and warm.
    U.loadFigure().then((f) => {
      if (!f || !f.stillAsync || !f.supported()) return null;
      return f.warm && !f.warm() && f.preload ? f.preload().then(() => f) : f;
    }).then((f) => {
      if (!f) return;
      const px = PX();
      pics.reduce((p, host) => p.then(() => {
        if (!host.isConnected) return null;
        const t = Number(host.dataset.howT) || 0;
        return f.stillAsync(m, Object.assign({}, o, { crop: px, t, mirrored: !!o.mirrored })).then((url) => {
          if (!url || !host.isConnected) return;
          put(host, url);
        });
      }).catch(() => {}), Promise.resolve());
    }).catch(() => {});
  }

  U.howTo = { html, stills };
})(typeof window !== 'undefined' ? window : globalThis);
