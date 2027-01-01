// Sweep screens 1.17 added: a day from Progress's calendar (a workout's, with its heart rate graph, and
// a light day's), the week of food, locked photos, a workout's finish with the voice coach's offer and
// the closest badge, and a route's post. Nothing here is saved (the next screen starts from a reload).
export async function screens({ page, settle, seedActs }) {
  const unsaved = () => page.evaluate(() => { const G = window.GH; G.store.save = () => true; G.store.saveSoon = () => {}; });
  const openDay = async (type) => {
    await unsaved();
    await page.evaluate((t) => {
      const U = window.GH.ui, S = U.S, l = [...S.log].reverse().find((x) => x.type === t);
      if (t === 'workout') l.hr = { avg: 118, max: 149, live: true, pts: Array.from({ length: 48 }, (_, i) => [i * 30, Math.round(105 + 24 * Math.sin(i / 6) + i / 3)]), zones: [300, 500, 420, 220, 0], hrMax: 190 };
      U.go('progress');
      return U.act.dayOpen({ dataset: { arg: String(l.day) } });
    }, type);
    await page.waitForSelector('dialog.day[open]', { timeout: 15000 });
    await settle(1200);
  };
  return [
    ['day-workout', () => openDay('workout')],
    ['day-light', () => openDay('light')],
    ['food-week', async () => {
      await unsaved();
      await page.evaluate(() => {
        const G = window.GH, U = G.ui, S = U.S, F = G.food, t = U.today();
        F.setMode(S, 'full');
        for (let d = t - 6; d <= t; d++) for (const [h, name, kcal, p] of [[8, 'Greek yogurt with berries', 260, 22], [13, 'Chicken burrito bowl', 720, 42], [19, 'Salmon, rice and greens', 640, 38]]) F.add(S, d, { name, kcal, p, c: 40, f: 12, fiber: 6, src: 'quick' }, d * G.brain.DAY_MS + (h + 4) * 3600000);
        U.open('food');
      });
      await page.waitForSelector('#screen [data-on="foodView"]', { timeout: 15000 });
      await page.click('#screen [data-on="foodView"] [data-arg="week"]');
      await settle(900);
    }],
    ['photos-locked', async () => {
      await page.evaluate(() => { const b = window.AndroidBridge, k = { can: true, on: true, open: false }; b.photoLockState = () => JSON.stringify(k); b.photoLockAsk = () => {}; b.photoLockSet = () => {}; b.photoLockClose = () => {}; window.GH.ui.open('photos'); });
      await settle(1500);
    }],
    ['finish-offers', async () => {
      await unsaved();
      await page.evaluate(() => {
        const G = window.GH, B = G.brain, U = G.ui, S = U.S, b = window.AndroidBridge;
        b.liveSay = () => true; b.liveCard = () => true;
        B.startWorkout(S, U.today(), { now: Date.now() - 26 * 60000 });
        for (let g = 0; S.active && S.active.idx < S.active.steps.length && g < 400; g++) { const st = S.active.steps[S.active.idx]; B.completeStep(S, st.kind === 'test' ? { value: 12 } : {}); if (st.askRir) B.setRir(S, st.item, '2'); }
        U.openPlayer();
      });
      await page.waitForSelector('#player [data-act="plSaveCheckin"]', { timeout: 15000 });
      await settle(600);
      await page.click('#player [data-act="plSaveCheckin"]');
      await settle(1600);
      await page.evaluate(() => { const s = document.querySelector('#player .pl-scroll'); s.scrollTop = s.scrollHeight; });
    }],
    ['route-post', async () => {
      await seedActs();
      await page.evaluate(() => { const U = window.GH.ui; U.open('activity', U.S.activities.find((a) => a.route).id); });
      await settle(900);
      await page.click('.rf-navbar [data-act="actShare"]');
      await page.waitForSelector('dialog.po-sheet[open] canvas[data-layout="route"]', { timeout: 15000 });
      await settle(600);
    }],
  ];
}
