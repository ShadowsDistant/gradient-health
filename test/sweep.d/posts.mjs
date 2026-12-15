// Sweep screens for progress photos and ready-made posts (1.16): the Photos page with a timeline, a
// photo's sheet, compare side by side and under the slider, the composer on a before and after and
// on the week, the camera's sheet where there's no camera (the sweep's browser has none, so it says
// what to do instead), and the Photos page before the first photo. Photos here are in the
// browser's database (the sweep's bridge has no photo files), which outlives a reload, so each
// screen starts by clearing them and the last ones leave none behind.
export async function screens({ page, settle }) {
  // n front photos, four weeks apart, drawn plainly (a figure on a wall); 0 clears them.
  const photos = (n) => page.evaluate(async (count) => {
    await window.GH.lazy('photos');
    const P = window.GH.photos, t = window.GH.ui.today();
    await P.clear();
    const blob = (w, h, i) => new Promise((ok) => { const o = document.createElement('canvas'); o.width = w; o.height = h; const c = o.getContext('2d'); c.fillStyle = `hsl(${30 + i * 25} 25% 78%)`; c.fillRect(0, 0, w, h); c.fillStyle = '#b98363'; c.fillRect(w * 0.32, h * 0.18, w * 0.36, h * 0.72); o.toBlob(ok, 'image/jpeg', 0.8); });
    for (let i = 0; i < count; i++) { const d = t - (count - 1 - i) * 28; await P.add({ day: d, pose: 'front', full: await blob(540, 720, i), thumb: await blob(240, 320, i), at: d * 86400000 + 9 * 3600000 + i }); }
    if (window.GH.ui.photoReset) window.GH.ui.photoReset();
  }, n);
  const openPhotos = async (n) => { await photos(n); await page.evaluate(() => window.GH.ui.open('photos')); await settle(1500); };
  return [
    ['photos-timeline', async () => { await openPhotos(4); }],
    ['sheet-photo', async () => { await openPhotos(4); await page.click('#screen .ph-cell'); await settle(1200); }],
    ['sheet-compare', async () => { await openPhotos(4); await page.evaluate(() => window.GH.ui.photoCompare()); await settle(1500); }],
    ['sheet-compare-slider', async () => { await openPhotos(4); await page.evaluate(() => window.GH.ui.photoCompare()); await settle(1200); await page.evaluate(() => document.querySelector('dialog.ph-cmp-sheet [data-on="phCmpMode"] input[value="slider"]').click()); await settle(1200); }],
    ['sheet-post-photos', async () => { await openPhotos(4); await page.evaluate(() => window.GH.ui.postCompose({ from: 'photos', layout: 'photos' })); await settle(2500); }],
    ['sheet-camera', async () => { await openPhotos(0); await page.evaluate(() => window.GH.ui.photoCamera('front')); await settle(1800); }],
    ['photos-empty', async () => { await openPhotos(0); }],
    ['sheet-post-week', async () => { await photos(0); await page.evaluate(() => window.GH.ui.postCompose({ from: 'progress' })); await settle(2500); }],
  ];
}
