/* Settings, Widgets (a part that loads when the page opens, 'widgetUi'): how the home-screen
 * widgets look, and adding one. The widgets themselves are Android's (android/src/.../Widgets.java),
 * drawn from what src/widget.js hands over; this is only their page in Settings, in the Android app.
 *  - Look: Frosted, Clear or Solid (profile.prefs.widgetLook). It goes out with the next hand-over,
 *    which is at once: the widgets on the home screen change as the control lands.
 *  - Next workout and This week: what each shows, whether it's on the home screen, and Add, where
 *    the home screen can be asked (AndroidBridge.widgetPin: it shows its own sheet to place it).
 *    Anywhere else the footer says how it's done by hand.
 */
(function (G) {
  'use strict';
  const GH = G.GH || (G.GH = {});
  const U = GH.ui = GH.ui || {};
  U.act = U.act || {}; U.on = U.on || {};
  const W = () => GH.widget;
  const bridge = () => G.AndroidBridge || null;

  const LOOKS = [['frosted', 'Frosted'], ['clear', 'Clear'], ['solid', 'Solid']];
  const LOOK_SUB = {
    frosted: 'See-through, like frosted glass',
    clear: 'Only the words, over your wallpaper',
    solid: 'A plain card, easy to read on any wallpaper',
  };
  const KINDS = [
    ['next', 'clock', 'sky', 'Next workout', 'When it is and what it is, with Start on the day'],
    ['week', 'calendar', 'green', 'This week', 'Your seven days and your streak'],
  ];
  const BY_HAND = 'touch and hold an empty spot on your home screen, tap Widgets and pick Gradient Health';
  const state = () => (W() && W().state ? W().state() : { pin: false, next: 0, week: 0 });
  const lookOf = (S) => (W() ? W().look(S) : 'frosted');

  // The page's rows, for src/ui/settings.js to put in its lists: { look, add, foot }.
  U.widgetRows = (S) => {
    const st = state();
    const v = lookOf(S);
    const look = `<li data-key="wg-look" data-keywords="widget look style glass frosted clear solid transparent see-through wallpaper"><div class="rf-list-row set-stack"><span class="rf-list-text"><span class="rf-list-title">Look</span><span class="rf-list-sub">${U.esc(LOOK_SUB[v])}</span></span>${U.seg('wgLook', LOOKS, v, 'Widget look', ' data-on="widgetLook"')}</div></li>`;
    const add = KINDS.map(([kind, icon, tone, title, sub]) => {
      const n = Number(st[kind]) || 0;
      const line = n ? `On your home screen${n > 1 ? `, ${n} times` : ''}` : sub;
      const btn = st.pin ? `<button type="button" class="rf-btn" data-size="sm" data-act="widgetAdd" data-arg="${kind}" aria-label="Add ${U.esc(title)} to your home screen">${n ? 'Add another' : 'Add'}</button>` : '';
      return `<li data-key="wg-${kind}" data-keywords="widget home screen add pin ${kind === 'next' ? 'next workout start today tomorrow' : 'week days streak'}"><div class="rf-list-row"><span class="rf-list-icon" data-tone="${tone}">${U.icon(icon)}</span><span class="rf-list-text"><span class="rf-list-title">${U.esc(title)}</span><span class="rf-list-sub">${U.esc(line)}</span></span>${btn}</div></li>`;
    }).join('');
    const how = st.pin ? `Or ${BY_HAND}.` : `To add one, ${BY_HAND}.`;
    return { look, add, foot: `${how} Touch and hold a widget to resize it. They follow your plan and your phone's light or dark theme by themselves, and anyone who sees your home screen can read them.` };
  };

  U.on.widgetLook = (el, ev, v) => {
    const S = U.S;
    if (!S || !LOOKS.some(([k]) => k === v) || lookOf(S) === v) return;
    S.profile.prefs.widgetLook = v;
    U.save();
    // The widgets take the look now, not at the next hand-over.
    if (W() && W().flush) W().flush();
    U.render();
  };

  U.act.widgetAdd = (el) => {
    const kind = el && el.dataset ? el.dataset.arg : '';
    if (!KINDS.some(([k]) => k === kind)) return;
    // What it shows is up to date before it's placed.
    if (W() && W().flush) W().flush();
    let ok = false;
    try { const b = bridge(); ok = !!(b && typeof b.widgetPin === 'function' && b.widgetPin(kind)); } catch (e) { ok = false; }
    if (!ok) U.toast('Your home screen didn\'t take it', 'caution', `You can still add it by hand: ${BY_HAND}.`);
  };
})(typeof window !== 'undefined' ? window : globalThis);
