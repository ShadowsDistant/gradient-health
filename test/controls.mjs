// The controls' gesture rules (GH.ui.switchGesture, src/ui/controls.js), without a browser: which
// clicks of a tap go through. test/ui-controls.mjs plays the same rules with real touches.
import { check, section, done, load } from './lib.mjs';

const SG = load('src/ui/controls.js').ui.switchGesture;
const tap = (T, id, t) => { T.down({ id, x: 0, y: 0, t }); T.up({ id, x: 2, y: 1, t: t + 60 }); return t + 60; };

section('A tap on a switch row\'s words');
{
  // The click lands on the words (control: false); the row's label then passes it on to the switch as
  // a second click with the same time. Newer Chromium gives that one the tap's detail (1), older ones 0.
  const T = SG.tracker();
  let t = tap(T, 1, 100);
  const words = T.click({ t, detail: 1, control: false });
  const passedOn = T.click({ t, detail: 1, control: true });
  check('the click on the words goes through, and so does the one its label passes on to the switch', words === 'allow' && passedOn === 'allow', [words, passedOn]);
  check('only once: another click on the switch for the same tap is swallowed', T.click({ t, detail: 1, control: true }) === 'swallow');

  t = tap(T, 2, 400);
  const old = [T.click({ t, detail: 1, control: false }), T.click({ t, detail: 0, control: true })];
  check('passed on with detail 0 (older Chromium), it goes through as before', old[0] === 'allow' && old[1] === 'allow', old);

  t = tap(T, 3, 700);
  T.click({ t, detail: 1, control: false });
  T.passed();
  check('a click on the switch that comes later isn\'t the one passed on: swallowed', T.click({ t: t + 30, detail: 1, control: true }) === 'swallow');
}

section('A tap on the switch itself');
{
  const T = SG.tracker();
  const t = tap(T, 1, 100);
  const first = T.click({ t, detail: 1, control: true });
  const second = T.click({ t, detail: 1, control: true });
  check('its click goes through once; nothing is passed on, so a second is swallowed', first === 'allow' && second === 'swallow', [first, second]);
}

section('What was never the tap\'s own click');
{
  const T = SG.tracker();
  let t = tap(T, 1, 100);
  check('a rescued tap\'s late click on the words is swallowed (so nothing is passed on)', T.rescue() && T.click({ t, detail: 1, control: false }) === 'swallow');
  check('and so is one on the switch', T.click({ t, detail: 1, control: true }) === 'swallow');

  T.down({ id: 2, x: 0, y: 0, t: 400 });
  T.move({ id: 2, x: 20, y: 0, t: 430 });
  T.up({ id: 2, x: 30, y: 0, t: 460 });
  const drag = [T.click({ t: 460, detail: 1, control: false }), T.click({ t: 460, detail: 1, control: true })];
  check('a drag\'s click is swallowed, on the words and on the switch', drag.every((x) => x === 'swallow'), drag);

  T.down({ id: 3, x: 0, y: 0, t: 700 });
  check('a click older than the gesture in progress is swallowed, wherever it lands', T.click({ t: 460, detail: 1, control: false }) === 'swallow' && T.click({ t: 460, detail: 1, control: true }) === 'swallow');
  T.up({ id: 3, x: 1, y: 0, t: 740 });
  check('a control with no label (a chip) is as it was: one click a tap', T.click({ t: 740, detail: 1 }) === 'allow' && T.click({ t: 740, detail: 1 }) === 'swallow');
}

done();
