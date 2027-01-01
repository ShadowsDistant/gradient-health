/* The coach's offers in the chat, as cards (GH.coachActs has what each one does): what will change, Confirm
 * and Not now, then what was done and Undo. A card keeps its answer with its message, so it reads the same when
 * the chat is opened again. Nothing changes until Confirm is tapped, and it's checked again then: a day later,
 * or after another change, it may not be possible any more, and says so.
 *
 * With the built-in coach's part ('coachQa'); src/ui/chat.js puts the cards under their message.
 */
(function (G) {
  'use strict';
  const GH = G.GH || (G.GH = {});
  const U = GH.ui = GH.ui || {};
  U.act = U.act || {};
  const A = () => GH.coachActs;
  const ICON = { shorter: 'timer', easier: 'leaf', move: 'calendar', swap: 'shuffle', start: 'play', protein: 'food', log: 'check-circle', lighter: 'leaf', tailor: 'sliders' };
  const TONE = { shorter: 'sky', easier: 'green', move: 'indigo', swap: 'violet', start: 'green', protein: 'amber', log: 'teal', lighter: 'green', tailor: 'violet' };

  // A card under its message: i (the message's place in the chat), k (the card's in the message).
  U.actCard = (c, i, k) => {
    const at = `data-arg="${i}.${k}"`;
    const st = c.state || '';
    const ico = `<span class="rf-list-icon" data-tone="${TONE[c.kind] || 'violet'}">${U.icon(ICON[c.kind] || 'sliders')}</span>`;
    if (st) {
      const undo = st === 'done' && c.undo ? `<button type="button" class="rf-btn" data-variant="plain" data-size="sm" data-act="actUndo" ${at}>Undo</button>` : '';
      const say = st === 'done' ? c.done || 'Done.' : st === 'undone' ? 'Undone. It\'s back to how it was.' : st === 'failed' ? c.why : 'Left as it was.';
      return `<div class="act-card card is-closed" data-key="act-${i}-${k}" data-state="${st}">${st === 'done' ? `<span class="act-tick" aria-hidden="true">${U.icon('check-circle')}</span>` : ''}<p class="act-said t-callout" role="status"><b>${U.esc(c.title)}</b><span>${U.esc(say || '')}</span></p>${undo}</div>`;
    }
    const lines = (c.lines || []).map((l) => `<li data-tone="${U.esc(l.tone || 'accent')}">${U.icon(l.icon || 'info', 'sm')}<span><span class="act-line">${U.esc(l.text)}</span>${l.sub ? `<span class="act-sub">${U.esc(l.sub)}</span>` : ''}</span></li>`).join('');
    return `<div class="act-card card" role="group" aria-label="${U.esc(c.title)}" data-key="act-${i}-${k}">
      <div class="act-head">${ico}<p class="t-headline">${U.esc(c.title)}</p></div>
      ${lines ? `<ul class="act-lines">${lines}</ul>` : ''}
      <div class="act-btns"><button type="button" class="rf-btn rf-glass" data-variant="tinted" data-act="actYes" ${at}>${U.esc(c.yes || 'Confirm')}</button><button type="button" class="rf-btn" data-act="actNo" ${at}>Not now</button></div>
    </div>`;
  };

  // The card a button is on: { m, c }, or null.
  function at(el) {
    const [i, k] = String(el.dataset.arg || '').split('.').map(Number);
    const c0 = GH.chats.current(U.S), m = c0 && c0.msgs[i], c = m && m.acts && m.acts[k];
    return c ? { m, c } : null;
  }
  let busy = false; // (one tap at a time: a part may still be on its way)
  U.act.actYes = async (el) => {
    const x = at(el);
    if (!x || x.c.state || busy) return;
    busy = true;
    try {
      await GH.coachAsk.ready();
      const r = A().run(U.S, U.today(), x.c);
      if (!r.ok) { x.c.state = 'failed'; x.c.why = r.why; U.save(true); U.haptic('deny'); U.refreshChat(); return; }
      x.c.state = 'done';
      x.c.done = r.done;
      if (r.undo) x.c.undo = r.undo;
      U.commit();
      U.haptic('success');
      if (r.open === 'player') { U.closeSheets(); setTimeout(() => { if (U.S.active) U.openPlayer(); }, 260); return; }
      U.refreshChat();
    } finally { busy = false; }
  };
  U.act.actNo = (el) => {
    const x = at(el);
    if (!x || x.c.state) return;
    x.c.state = 'no';
    U.save(true);
    U.haptic('tap');
    U.refreshChat();
  };
  U.act.actUndo = (el) => {
    const x = at(el);
    if (!x || x.c.state !== 'done' || !x.c.undo) return;
    const ok = A().undo(U.S, U.today(), x.c.kind, x.c.undo);
    delete x.c.undo;
    if (!ok) { U.save(true); U.haptic('deny'); U.toast('Too late to undo', 'caution', 'Something has changed since.'); U.refreshChat(); return; }
    x.c.state = 'undone';
    U.commit();
    U.haptic('undo');
    U.refreshChat();
  };
})(typeof window !== 'undefined' ? window : globalThis);
