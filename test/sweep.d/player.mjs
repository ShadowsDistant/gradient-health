// Sweep screens for the workout player (src/ui/player.js). Reps left: a set whose line names its aim
// (a top goal's 1-2 when there is one), and "How many more could you have done?" with its four
// answers (0, 1-2, 3, 4+). And the step screen at its longest (1.16): a one-sided move on its second
// side (the side, which one that is, Switch sides), Did fewer? opened, the changeover between sides,
// a timer paused, rest before a one-sided move, the first of a pair (Then straight into), the
// walk-through for a new move (the longest ones), and How to on the move's sheet.
// Nothing is saved, so the reload after each screen leaves no workout going.
export async function screens({ page, settle, act }) {
  const start = async () => {
    await page.evaluate(() => { const GH = window.GH; GH.store.save = () => true; GH.store.saveSoon = () => {}; GH.ui.go('today'); });
    await settle();
    await act('startWorkout');
    await settle(1500);
  };
  // Today's workout with its session swapped for the moves given (ids, or [id, changes]), opened on
  // the first step that fits `pred`. `fresh` names the moves met for the first time.
  const craft = async (list, pred, fresh) => {
    await start();
    await page.evaluate(([items, src, firstTime]) => {
      const GH = window.GH, U = GH.ui, B = GH.brain, M = GH.moves, S = U.S, A = S.active, s = A.session;
      const it = (x, k) => { const [id, o] = Array.isArray(x) ? x : [x, {}]; const m = M.MOVES[id]; return Object.assign({ kind: 'move', uid: 'i' + k, fam: m.family, moveId: id, name: m.name, group: m.group, sets: 2, target: m.start, timed: !!m.timed, uni: !!m.uni, rest: 75, load: B.loadInfo(S, m, A.day), superset: null }, o); };
      s.warmup = []; s.tests = []; s.extras = []; s.finisher = null; s.mobility = [];
      s.items = items.map(it);
      for (const x of s.items) x.effort = B.effortFor(S, x, s.phase, A.day);
      A.steps = B.steps(S, s);
      A.logs = s.items.map((x) => ({ fam: x.fam, moveId: x.moveId, kind: x.kind, target: x.target, sets: [], rir: null, aim: x.effort ? x.effort.key : null, timed: x.timed, group: x.group, uni: x.uni }));
      A.idx = 0;
      const i = A.steps.findIndex(new Function('st', `return ${src}`));
      while (A.idx < i) B.completeStep(S, {});
      for (const id of firstTime || []) { delete S.seen.howto[id]; S.log.forEach((l) => { if (l.items) l.items = l.items.filter((x) => x.moveId !== id); }); }
      U.openMobility(); // (a fresh player: its own state isn't the workout's)
      U.openPlayer();
    }, [list, pred || 'true', fresh || null]);
    await settle(900);
  };
  const steps = () => [
    ['player-side', async () => { await craft(['hg_sldl_slow'], 'st.first === false'); }],
    ['player-fewer', async () => { await craft(['hg_sldl_slow'], 'st.first === false'); await act('plFewer'); }],
    // The changeover, held on screen (a real one is 5 or 8 seconds).
    ['player-switch', async () => {
      await craft(['tri_self'], 'st.first === true');
      await page.evaluate(() => { window.GH.brain.switchSecs = () => 40; });
      await act('plStartTimer');
      await settle(3300);
      for (let i = 0; i < 40 && !(await page.$('#player [data-act="plGo"]')); i++) { await page.clock.fastForward(1000); await page.waitForTimeout(60); }
    }],
    ['player-paused', async () => { await craft([['tri_self', { target: 60 }]], 'st.first === true'); await act('plStartTimer'); await settle(3300); await act('plPause'); }],
    ['player-rest-side', async () => { await craft(['sq_sts_hands_power', 'hg_sldl_slow'], 'st.set === 1'); await act('plDone'); }],
    ['player-pair', async () => { await craft([['tr_seat_oh_slow', { superset: 'A1' }], ['sq_sts_hands_power', { superset: 'A2' }]]); }],
    ['player-pair-rest', async () => { await craft([['tr_seat_oh_slow', { superset: 'A1' }], ['sq_sts_hands_power', { superset: 'A2' }]]); await act('plDone'); }],
    ['player-howto', async () => { await craft(['sq_sts_hands_power'], 'true', ['sq_sts_hands_power']); await settle(1200); }],
    ['player-howto-side', async () => { await craft(['tri_oh1'], 'true', ['tri_oh1']); await settle(1200); }],
    ['sheet-move-how', async () => { await page.evaluate(() => window.GH.ui.moveSheet('row_half')); await settle(1500); await page.evaluate(() => { const t = window.GH.ui.topSheet(); if (t && t.detent) t.detent('large'); }); }],
  ];
  return [
    ['player-aim', async () => {
      await start();
      await page.evaluate(() => {
        const U = window.GH.ui, a = U.S.active;
        const sets = a.steps.map((st, i) => [st, i]).filter(([st]) => st.kind === 'set' && !st.item.timed && !st.leadOnly);
        const pick = sets.find(([st]) => st.item.effort && st.item.effort.why === 'size') || sets[0];
        a.idx = pick[1];
        U.openPlayer();
      });
    }],
    ['player-reps-left', async () => {
      await start();
      await page.evaluate(() => {
        const U = window.GH.ui, a = U.S.active;
        a.idx = a.steps.findIndex((st) => st.kind === 'set' && st.askRir && !st.item.timed);
        U.act.plDone();
        U.act.plSkipRest();
      });
    }],
    ...steps(),
  ];
}
