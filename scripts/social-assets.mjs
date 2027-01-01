// The pictures for sharing the app elsewhere, in docs/social/: one for a LinkedIn post (1200 x 627)
// and a square one (1080 x 1080), GitHub's link preview (1280 x 640, set by hand in the repository's
// settings: GitHub has no API for it), and the project page's own (docs/social/site/: a cover of
// three phones at 1600 x 1200 and four screens at 696 x 1392). The same look as the store's images
// (scripts/store-style.mjs), from the framed screenshots and the athlete's big still.
//
//   node scripts/screenshots.mjs && node scripts/frame-shots.mjs && node scripts/social-assets.mjs
//
// SOCIAL_OUT=<dir> writes them somewhere else, to look first; SHOTS_OUT=<dir> reads the shots from there.
import { mkdirSync, writeFileSync, mkdtempSync, rmSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { root, url, aurora, BASE, DOT } from './store-style.mjs';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')); }

const out = process.env.SOCIAL_OUT || join(root, 'docs/social');
const shots = process.env.SHOTS_OUT || join(root, 'docs/screenshots');
mkdirSync(join(out, 'site'), { recursive: true });
const tmp = mkdtempSync(join(tmpdir(), 'gh-social-'));
const ATHLETE = process.env.ATHLETE || join(root, 'docs/social/src/athlete.webp');
if (!existsSync(ATHLETE)) throw new Error(`No still of the athlete at ${ATHLETE}`);

// A framed shot is a phone with room for its shadow round it (scripts/frame-shots.mjs: 464 x 928, the
// phone 408 x 862 of it, at 28, 28). Placed by where its phone goes.
const F = { w: 464, h: 928, pad: 28, pw: 408 };
const phone = (name, x, y, w, turn = 0) => {
  const k = w / F.pw;
  return `<img src="${pathToFileURL(join(shots, 'framed', `${name}.png`)).href}" alt="" style="position:absolute;left:${x - F.pad * k}px;top:${y - F.pad * k}px;width:${F.w * k}px;transform:rotate(${turn}deg)">`;
};
const athlete = (css) => `<img src="${pathToFileURL(ATHLETE).href}" alt="" style="position:absolute;${process.env.ATHLETE_CSS || ''};${css}">`;
const brand = (px) => `<div class="brand" style="--b:${px}px"><img src="${url('docs/icon-512.png')}" alt=""><b>Gradient Health</b></div>`;
const LOOK = `${BASE}
.copy { position: absolute; }
.brand { display: flex; align-items: center; gap: calc(var(--b) * .26); }
.brand img { width: var(--b); height: var(--b); border-radius: 24%; box-shadow: 0 0 0 1.5px rgb(255 255 255 / .35), 0 10px 26px -8px rgb(0 0 0 / .6); }
.brand b { font-size: calc(var(--b) * .5); font-weight: 720; letter-spacing: -0.02em; }
h1 { font-weight: 780; letter-spacing: -0.035em; line-height: 1; text-wrap: balance; }
p { font-weight: 500; line-height: 1.35; color: rgb(232 238 255 / .78); text-wrap: pretty; }
.row { display: flex; flex-wrap: wrap; gap: 12px; }
.row .chip { position: static; }
.floor { position: absolute; border-radius: 50%; background: radial-gradient(closest-side, rgb(52 199 174 / .4), transparent); }
`;
const html = (w, h, css, body) => `<!doctype html><html><head><meta charset="utf-8"><style>${LOOK} body { width: ${w}px; height: ${h}px; ${css} }</style></head><body>${body}</body></html>`;
const chips = (list, px) => `<div class="row" style="font-size:${px}px;margin-top:${px * 1.3}px">${list.map(([t, c]) => `<span class="chip glass"><i style="background:${DOT[c]};color:${DOT[c]}"></i>${t}</span>`).join('')}</div>`;

/* ------------------------------------------------------------- wide: LinkedIn and GitHub */
const wide = (w, h, sub, tags) => html(w, h, `background: ${aurora([['blue', 4, 6, 60, 90, 0.5], ['mint', 80, 40, 46, 84, 0.42], ['green', 62, 110, 44, 60, 0.3], ['amber', 2, 106, 38, 50, 0.32]])};`, `
  <div class="copy" style="left:64px;top:0;bottom:0;width:${w * 0.46}px;display:flex;flex-direction:column;justify-content:center">
    ${brand(62)}
    <h1 style="font-size:${w * 0.0625}px;margin-top:34px">Workouts that <span class="hue">adapt to you</span></h1>
    <p style="font-size:25px;margin-top:22px">${sub}</p>
    ${tags ? chips(tags, 20) : ''}
  </div>
  ${phone('today-dark', w * 0.528, 46, 268, -5)}
  <div class="floor" style="left:${w * 0.68}px;top:${h - 92}px;width:400px;height:88px"></div>
  ${athlete(`height:${h * 0.86}px;right:${w * 0.012}px;top:${h * 0.085}px`)}
  <div class="grain"></div>`);

/* ------------------------------------------------------------------------- square */
const square = html(1080, 1080, `background: ${aurora([['blue', 14, 4, 74, 50, 0.52], ['mint', 92, 52, 56, 52, 0.44], ['green', 70, 106, 60, 40, 0.3], ['amber', 0, 96, 50, 38, 0.3]])};`, `
  <div class="copy" style="left:72px;top:66px;right:72px">
    ${brand(66)}
    <h1 style="font-size:96px;margin-top:34px">Workouts that<br><span class="hue">adapt to you</span></h1>
  </div>
  ${phone('today-dark', 96, 408, 372, -5)}
  <div class="floor" style="left:480px;top:960px;width:560px;height:110px"></div>
  ${athlete('height:740px;right:26px;top:318px')}
  <div class="grain"></div>`);

/* ------------------------------------------------------------------- the project page */
const cover = html(1600, 1200, 'background: linear-gradient(150deg, #1554cb 0%, #1b6fae 46%, #1a9a7c 100%);', `
  ${phone('today', 246, 84, 332)}${phone('workout', 613, 56, 374)}${phone('act-dark', 1022, 84, 332)}`);
const page = (name) => html(696, 1392, 'background: #dcebef;', phone(name, 38, 44, 620));

const browser = await chromium.launch();
async function render(body, name, width, height, quality) {
  const file = join(tmp, `${name.replace(/\W/g, '_')}.html`);
  writeFileSync(file, body);
  const p = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  await p.goto(pathToFileURL(file).href);
  await p.evaluate(() => document.fonts.ready);
  await p.waitForFunction(() => [...document.images].every((i) => i.complete && i.naturalWidth > 0));
  await p.waitForTimeout(150);
  await p.screenshot({ path: join(out, name), type: 'jpeg', quality });
  await p.close();
}
await render(wide(1200, 627, 'A plan for your body and your time, a coach that runs on your phone, and a form guide for every move.'), 'linkedin-1200x627.jpg', 1200, 627, 94);
await render(square, 'square-1080x1080.jpg', 1080, 1080, 94);
await render(wide(1280, 640, 'Training, food and health in one private Android app.', [['No account', 'blue'], ['No ads', 'mint'], ['Works offline', 'green']]), 'github-preview-1280x640.jpg', 1280, 640, 92);
await render(cover, 'site/gh-cover.jpg', 1600, 1200, 90);
for (const [name, as] of [['today', 'gh-today'], ['workout', 'gh-workout'], ['act-dark', 'gh-answer-dark'], ['progress', 'gh-progress']]) await render(page(name), `site/${as}.jpg`, 696, 1392, 90);
await browser.close();
rmSync(tmp, { recursive: true, force: true });
console.log(`social images in ${out}`);
process.exit(0);
