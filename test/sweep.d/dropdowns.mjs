// Sweep screens with what's a tap away opened (1.16): Today's exercises, Progress's longer lists
// (levels, moments) and Coach notes' earlier changes. Shut, a dropdown's insides aren't on screen
// (sweep.mjs leaves them out of its bottom check); open, their last row must clear the tab bar too.
export async function screens({ page, settle }) {
  const opened = (go) => async () => {
    await page.evaluate(go);
    await settle();
    await page.evaluate(() => { for (const d of document.querySelectorAll('#screen details.gh-more')) d.open = true; });
    // (A dropdown grows open with a CSS transition, which runs on real time rather than the test clock.)
    await page.waitForTimeout(500);
  };
  return [
    ['today-open', opened(() => window.GH.ui.go('today'))],
    ['progress-open', opened(() => window.GH.ui.go('progress'))],
    ['coach-open', opened(() => window.GH.ui.open('coach'))],
  ];
}
