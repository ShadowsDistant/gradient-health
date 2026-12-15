// Sweep screens for While you train (1.16): Settings' page as a plain browser shows it (the sweep's
// stand-in for Android has no live methods), the same in the app with both off, and with both on and
// notifications turned off in Android (What it says, and the row that opens Android's settings);
// then the workout player's menu with its two rows. Nothing here is saved: the next screen starts
// from a reload, which also takes the stand-in's live methods away.
export async function screens({ page, settle }) {
  // The bridge's live methods (LiveService.java, through Bridge.java), as the app has them.
  const android = (notifications) => page.evaluate((n) => {
    const b = window.AndroidBridge;
    b.liveState = () => JSON.stringify({ voice: 'ready', volume: 1, notifications: n });
    b.liveVoice = () => {};
    b.liveSay = () => true;
    b.liveHush = () => {};
    b.liveCard = () => true;
    b.liveWake = () => {};
  }, notifications);
  const unsaved = (live) => page.evaluate((l) => {
    const GH = window.GH, S = GH.ui.S;
    GH.store.save = () => true; GH.store.saveSoon = () => {};
    if (l) S.profile.prefs.live = l;
  }, live);
  // (Its lists are the 'live' part's, drawn once that has loaded.)
  const train = async () => {
    await page.evaluate(() => window.GH.ui.open('settings', 'train'));
    await page.waitForSelector('#screen .set-page[data-page="train"] ul.rf-list', { timeout: 15000 });
    await settle(600);
  };
  return [
    ['settings-train-browser', train],
    ['settings-train', async () => { await android('granted'); await train(); }],
    ['settings-train-on', async () => {
      await android('denied');
      await unsaved({ voice: true, lock: true });
      await train();
      await page.evaluate(() => { const s = document.getElementById('screen'), r = s.querySelector('[data-key="lv-perm"]'); if (r) s.scrollTop = r.getBoundingClientRect().top + s.scrollTop - 200; });
    }],
    ['player-menu-live', async () => {
      await android('granted');
      await unsaved({ voice: true, lock: false });
      await page.evaluate(() => window.GH.ui.go('today'));
      await settle();
      await page.evaluate(() => window.GH.ui.act.startWorkout());
      await settle(2000);
      await page.click('.player [data-act="plMenu"]');
      await settle(900);
      await page.waitForSelector('.gh-menu [data-act="liveToggle"]', { timeout: 15000 });
    }],
  ];
}
