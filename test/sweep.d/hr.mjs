// Sweep screens for live heart rate (1.17), with the scripted watch of test/hrfixture.mjs in the
// bridge: Settings' page with one connected, the sheet that connects one at its longest steps (a list
// with a long name, nothing found), What works, the number in the player on a step and in a rest (with
// how far it's down, and with the line for one far too high), an activity's tile, and a workout's
// graph in its day on Plan. Nothing is saved: the reload after each screen takes the watch away.
import { hrBridge } from '../hrfixture.mjs';

export async function screens({ page, settle, act, startAct }) {
  const watch = async (knobs) => {
    await page.evaluate((k) => { try { sessionStorage.removeItem('hr-fake'); } catch (e) { /* none */ } window.__hr = k; const GH = window.GH; GH.store.save = () => true; GH.store.saveSoon = () => {}; }, Object.assign({ allowed: 'granted', bpm: 128 }, knobs));
    await page.evaluate(hrBridge);
  };
  const train = async () => {
    await page.evaluate(() => window.GH.ui.open('settings', 'train'));
    await page.waitForSelector('#set-train-hr', { timeout: 15000 });
    await settle(1600);
    await page.evaluate(() => document.getElementById('set-train-hr').scrollIntoView({ block: 'start' }));
    await settle(300);
  };
  const workout = async () => { await page.evaluate(() => window.GH.ui.go('today')); await settle(); await act('startWorkout'); await settle(3500); };
  const rest = async () => {
    for (let i = 0; i < 60 && !(await page.$('.player .pl-rest .pl-timer')); i++) { await page.evaluate(() => window.GH.ui.player.command('next')); await settle(700); }
    await settle(2500);
  };
  return [
    ['settings-hr', async () => { await watch({ saved: 'COROS PACE Pro 4F2A19 long name' }); await train(); }],
    ['settings-hr-pick', async () => { await watch({ nearby: [{ name: 'COROS PACE Pro 4F2A19 long name', rssi: -50 }, { name: 'HRM-Pro:123456', rssi: -88 }] }); await train(); await act('hrConnect'); await settle(2500); }],
    ['settings-hr-nothing', async () => { await watch({ nearby: [] }); await train(); await act('hrConnect'); await settle(22000); }],
    ['settings-hr-works', async () => { await watch({}); await train(); await act('hrWorks'); await settle(900); }],
    ['player-hr', async () => { await watch({ saved: 'Polar H10', bpm: 176 }); await workout(); }],
    ['player-hr-rest', async () => { await watch({ saved: 'Polar H10', bpm: 158 }); await workout(); await rest(); await page.evaluate(() => { window.__hr.bpm = 146; }); await settle(3000); await page.evaluate(() => { window.__hr.bpm = 134; }); await settle(5000); }],
    ['player-hr-high', async () => { await watch({ saved: 'Polar H10', bpm: 212 }); await workout(); await rest(); await page.evaluate(() => { for (let i = 0; i < 4; i++) window.GH.ui.act.plMore(); }); await settle(36000); }],
    ...(startAct ? [['act-hr', async () => { await watch({ saved: 'Polar H10', bpm: 148 }); await startAct('run', { go: 3 * 60 * 1000 }); await settle(4000); }]] : []),
    ['plan-hr', async () => {
      await watch({ saved: 'Polar H10' });
      await page.evaluate(() => {
        const GH = window.GH, S = GH.ui.S, B = GH.brain, t0 = Date.now() - 1500000;
        B.startWorkout(S, GH.ui.today(), { now: t0 });
        for (let g = 0; S.active.idx < S.active.steps.length && g < 600; g++) { const st = S.active.steps[S.active.idx]; B.completeStep(S, st.kind === 'test' ? { value: 12 } : {}); if (st.askRir) B.setRir(S, st.item, '2'); }
        const l = B.finishWorkout(S, { rating: 'right', now: Date.now() }).entry;
        l.hr = { avg: 131, max: 168, hrMax: 191, live: true, zones: [240000, 420000, 380000, 90000, 10000], pts: Array.from({ length: 110 }, (_, i) => [i * 12, Math.round(128 + 30 * Math.sin(i / 7) * Math.sin(i / 29))]) };
        GH.ui.go('plan');
      });
      await page.waitForSelector('#screen .hr-work', { timeout: 15000 });
      await settle(900);
      await page.evaluate(() => { const e = document.querySelector('#screen .hr-work'); if (e) { const d = e.querySelector('details'); if (d) d.open = true; e.scrollIntoView({ block: 'center' }); } });
      await settle(500);
    }],
  ];
}
