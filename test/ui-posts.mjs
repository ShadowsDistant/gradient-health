// Progress photos and ready-made posts, in Chromium at phone size with a fake camera (Chromium's own
// test pattern: --use-fake-device-for-media-stream) and a stand-in for the Android app's photo files:
// Progress's row and Photos' empty page; taking one (the pose, the marks, the 3-second count, the
// photo to keep, on to the other pose), the camera off whenever its sheet is; the last photo's
// outline to line up with, or the photo itself; one from the gallery with its date; the timeline; a
// photo's sheet with the weight and measurements of its day; compare side by side and under the
// slider; deleting one and all; the weekly reminder (off until asked for); and the composer, from
// the workout's finish, Progress, compare and a badge: each layout in both shapes and looks, the
// picture's size, what's off unless switched on, and that no word of any layout leaves its box,
// with long names, twenty exercises and large numbers. Then a browser without the app: photos in a
// database of their own, kept across a reload and gone with Reset everything.
// Usage: node test/ui-posts.mjs [--dark] [--shots=<dir>]
//   --shots  saves the screens and an example of every layout (square and story, light and dark,
//            plain, with everything on, and stretched) as PNGs in that folder
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { check, section, done, serveDist } from './lib.mjs';
import { seedBridge, seedState } from './fixtures.mjs';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')); }

const dark = process.argv.includes('--dark');
const SHOTS = (process.argv.find((a) => a.startsWith('--shots=')) || '').slice(8) || null;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

/* ---------------------------------------------------------------- stand-ins (run in the page) */
// The app's photo files (PhotoStore.java) as a Map, with its rules, and the gallery it saves to;
// every camera the page opens, so the suite can see each one stopped.
function photoBridge() {
  const files = window.__photoFiles = new Map();
  window.__savedImages = [];
  window.__photoCalls = [];
  const ID = /^[0-9a-z]{8,32}$/;
  const jpeg = (b64) => typeof b64 === 'string' && b64.startsWith('/9j/');
  const add = () => {
    const b = window.AndroidBridge;
    if (!b || b.photoSave) return !!b;
    b.photoSave = (id, full, thumb) => { window.__photoCalls.push(['save', id]); if (!ID.test(id) || !jpeg(full) || !jpeg(thumb) || full.length > 5600000) return false; files.set(`${id}.t.jpg`, thumb); files.set(`${id}.jpg`, full); return true; };
    b.photoRead = (id, thumb) => (ID.test(id) && (!lock.on || lock.open) && files.get(`${id}${thumb ? '.t' : ''}.jpg`)) || '';
    // PhotoLock.java: no picture while it's on and not opened; either change needs them open.
    const lock = window.__photoLock = { can: true, on: false, open: false, asks: [], yes: true };
    const state = () => ({ can: lock.can, on: lock.on, open: lock.open || !lock.on });
    const say = (ok) => setTimeout(() => window.__gh.onPhotoLock(JSON.stringify(Object.assign(state(), { ok }))), 30);
    b.photoLockState = () => JSON.stringify(state());
    b.photoLockAsk = (title, why) => { lock.asks.push([title, why]); const ok = lock.can && lock.yes; if (ok) lock.open = true; say(ok); };
    b.photoLockSet = (on) => { const ok = on ? lock.can && lock.open : lock.open || !lock.on; if (ok) { lock.on = on; lock.open = on; } say(ok); };
    b.photoLockClose = () => { lock.open = false; };
    b.photoList = () => JSON.stringify([...files.keys()].filter((n) => !n.endsWith('.t.jpg')).map((n) => n.slice(0, -4)).sort());
    b.photoDelete = (id) => { window.__photoCalls.push(['delete', id]); files.delete(`${id}.jpg`); files.delete(`${id}.t.jpg`); return true; };
    b.photoClear = () => { window.__photoCalls.push(['clear']); files.clear(); return true; };
    b.imageSaveSupported = () => true;
    b.imageSave = (b64, name) => { window.__savedImages.push({ b64, name }); return true; };
    return true;
  };
  if (!add()) { const t = setInterval(() => { if (add()) clearInterval(t); }, 1); }
}
function watchCameras() {
  window.__cams = [];
  const md = navigator.mediaDevices;
  if (!md || !md.getUserMedia) return;
  const real = md.getUserMedia.bind(md);
  md.getUserMedia = async (c) => { const s = await real(c); window.__cams.push({ asked: c, stream: s }); return s; };
}
// A person in a room, drawn: `t` from 0 to 1 takes them from softer to leaner, so a before and
// after shows a change. Returns a canvas 1080 x 1440.
function person(pose, t) {
  const cv = document.createElement('canvas'); cv.width = 1080; cv.height = 1440;
  const c = cv.getContext('2d');
  const wall = c.createLinearGradient(0, 0, 0, 1440); wall.addColorStop(0, '#dcd6cb'); wall.addColorStop(0.74, '#cdc5b7'); wall.addColorStop(0.74, '#8b7459'); wall.addColorStop(1, '#6d5943');
  c.fillStyle = wall; c.fillRect(0, 0, 1080, 1440);
  c.fillStyle = '#b8b0a2'; c.fillRect(770, 170, 230, 580); c.fillStyle = '#e9eff3'; c.fillRect(790, 190, 190, 540);
  c.fillStyle = 'rgba(40,30,20,0.18)'; c.beginPath(); c.ellipse(540, 1372, 230, 26, 0, 0, Math.PI * 2); c.fill();
  const skin = c.createLinearGradient(300, 0, 780, 0); skin.addColorStop(0, '#b97f5d'); skin.addColorStop(0.5, '#d39a76'); skin.addColorStop(1, '#b97f5d');
  const side = pose === 'side';
  const cx = 540, waist = (side ? 128 : 178) - t * 30, chest = (side ? 140 : 205) + t * 18, hip = (side ? 132 : 172) - t * 10;
  c.fillStyle = skin;
  c.beginPath(); c.ellipse(cx + (side ? 14 : 0), 268, 72, 88, 0, 0, Math.PI * 2); c.fill();
  c.beginPath(); c.roundRect(cx - 30, 340, 60, 70, 18); c.fill();
  c.beginPath(); c.moveTo(cx - chest, 430); c.quadraticCurveTo(cx, 388, cx + chest, 430); c.quadraticCurveTo(cx + chest + 8, 560, cx + waist, 700); c.lineTo(cx + hip, 800); c.lineTo(cx - hip, 800); c.lineTo(cx - waist, 700); c.quadraticCurveTo(cx - chest - 8, 560, cx - chest, 430); c.closePath(); c.fill();
  const arm = 54 + t * 8;
  if (!side) { c.beginPath(); c.roundRect(cx - chest - arm - 6, 432, arm, 400, 26); c.fill(); c.beginPath(); c.roundRect(cx + chest + 6, 432, arm, 400, 26); c.fill(); } else { c.beginPath(); c.roundRect(cx - 34, 440, arm + 12, 400, 30); c.fillStyle = '#c58c69'; c.fill(); c.fillStyle = skin; }
  c.fillStyle = '#243049'; c.beginPath(); c.roundRect(cx - hip - 8, 780, hip * 2 + 16, 200, 22); c.fill();
  c.fillStyle = skin;
  if (side) { c.beginPath(); c.roundRect(cx - 78, 970, 150, 400, 30); c.fill(); } else { c.beginPath(); c.roundRect(cx - hip + 2, 970, hip - 20, 400, 30); c.fill(); c.beginPath(); c.roundRect(cx + 18, 970, hip - 20, 400, 30); c.fill(); }
  return cv;
}

/* ---------------------------------------------------------------- the page */
const server = await serveDist();
const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
const errors = [];
async function open(o = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: dark ? 'dark' : 'light', permissions: ['camera'] });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  if (o.app !== false) await page.addInitScript(seedBridge);
  else await page.addInitScript(() => { try { localStorage.setItem('gh.disclaimer', '1'); } catch (e) { /* no storage */ } });
  if (o.app !== false) await page.addInitScript(photoBridge);
  await page.addInitScript(watchCameras);
  await page.addInitScript(`window.__person = ${person.toString()};`);
  await page.goto(server.url);
  await page.waitForSelector('.onboard:not([hidden])');
  await page.evaluate(seedState);
  await page.reload();
  await page.waitForSelector('#screen[data-view="today"] .session');
  return { ctx, page };
}
const { ctx, page } = await open();
const S = (fn, arg) => page.evaluate(fn, arg);
const settle = (ms = 600) => page.waitForTimeout(ms);
const until = async (fn, tries = 60, arg) => { for (let i = 0; i < tries; i++) { if (await page.evaluate(fn, arg)) return true; await page.waitForTimeout(100); } return false; };
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: join(SHOTS, `screen-${name}${dark ? '-dark' : ''}.png`) }); };
const toasts = () => S(() => [...document.querySelectorAll('.rf-toast:not([data-leaving])')].map((t) => t.textContent.replace(/\s+/g, ' ').trim()));
const closeAll = async () => { await S(() => window.GH.ui.closeSheets()); await settle(700); };
const dims = (b64) => { const b = Buffer.from(b64, 'base64'); return b.slice(1, 4).toString() === 'PNG' ? { type: 'png', w: b.readUInt32BE(16), h: b.readUInt32BE(20), bytes: b.length } : b[0] === 0xff && b[1] === 0xd8 ? { type: 'jpeg', bytes: b.length } : { type: '?', bytes: b.length }; };
const today = await S(() => window.GH.ui.today());
const camerasOff = () => S(() => window.__cams.every((c) => c.stream.getTracks().every((t) => t.readyState === 'ended')));
// What the state, the saved text and localStorage hold of photos: their ids, or a picture's bytes.
const leaks = () => S(() => {
  const ids = [...window.__photoFiles.keys()].map((n) => n.replace(/(\.t)?\.jpg$/, ''));
  const has = (s) => ids.some((id) => s.includes(id)) || /\/9j\/[A-Za-z0-9+/]{40}|data:image\/jpeg/.test(s);
  window.GH.store.flush();
  const out = [];
  if (has(JSON.stringify(window.GH.ui.S))) out.push('the state');
  if (has(window.AndroidBridge.load() || '')) out.push('the saved file');
  if (has(window.GH.store.exportJson(window.GH.ui.S))) out.push('Copy my data');
  for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (has(k) || has(localStorage.getItem(k) || '')) out.push(`localStorage ${k}`); }
  for (let i = 0; i < sessionStorage.length; i++) { const k = sessionStorage.key(i); if (has(k) || has(sessionStorage.getItem(k) || '')) out.push(`sessionStorage ${k}`); }
  return out;
});

section('Progress: one row, Photos');
await page.click('.rf-tab[data-tab="progress"]');
await settle(1200);
{
  const r = await S(() => { const rows = [...document.querySelectorAll('#screen [data-act="openPhotos"]')]; const row = rows[0]; return { n: rows.length, title: row && row.querySelector('.rf-list-title').textContent, sub: row && row.querySelector('.rf-list-sub').textContent, lists: document.querySelectorAll('#screen [data-key="photos"] li').length, part: !!document.querySelector('style[data-gh-part="photos"]') }; });
  check('one row, "Photos", saying they\'re private and on this phone', r.n === 1 && r.lists === 1 && r.title === 'Photos' && /private/i.test(r.sub) && /this phone/.test(r.sub), r);
  await S(() => document.querySelector('#screen [data-act="openPhotos"]').scrollIntoView({ block: 'center' }));
  await settle(300);
  await page.click('#screen [data-act="openPhotos"]');
  await until(() => window.GH.ui.route.view === 'photos' && !!document.querySelector('#screen .gh-empty'));
  await settle(500);
  const e = await S(() => ({ view: window.GH.ui.route.view, text: document.querySelector('#screen').textContent.replace(/\s+/g, ' '), sheet: !!document.querySelector('style[data-gh-part="photos"]'), btn: !!document.querySelector('#screen .gh-empty [data-act="phTake"]'), more: !!document.querySelector('.rf-navbar [data-act="phMenu"]') }));
  check('it opens the Photos page: none yet, one way to start', e.view === 'photos' && /No photos yet/.test(e.text) && e.btn && !e.more, e.text.slice(0, 160));
  check('which says where photos are kept: on this phone, out of backups, unseen by any coach', /stay on this phone/.test(e.text) && /aren't in backups or Copy my data/.test(e.text) && /no coach sees them/.test(e.text) && /share or save/.test(e.text));
  check('the page\'s styles came with its part, not with the app\'s page', e.sheet && !r.part);
  await shot('photos-empty');
}

section('Taking a photo');
await page.click('#screen [data-act="phTake"]');
await until(() => { const v = document.querySelector('dialog.ph-cam-sheet[open] .ph-video'); return !!v && v.videoWidth > 0 && !document.querySelector('.ph-shutter').disabled; });
await settle(400);
{
  const c = await S(() => {
    const d = document.querySelector('dialog.ph-cam-sheet[open]'), v = d.querySelector('.ph-video'), box = d.querySelector('.ph-view').getBoundingClientRect();
    const pose = d.querySelector('.ph-cam-pose [aria-checked="true"], .ph-cam-pose input:checked');
    return { live: v.videoWidth > 0 && !v.paused, ratio: box.width / box.height, wide: box.width, poses: [...d.querySelectorAll('.ph-cam-pose [data-arg]')].map((x) => x.getAttribute('data-arg')), pose: pose && (pose.getAttribute('data-arg') || pose.value), marks: getComputedStyle(d.querySelector('.ph-marks')).display !== 'none', outline: d.querySelector('.ph-outline').hidden, guidePill: d.querySelector('[data-act="phGuide"]').hidden, timer: d.querySelector('[data-act="phTimer"]').textContent.trim(), msg: d.querySelector('.ph-msg').textContent, facing: d.querySelector('.ph-view').dataset.facing, asked: window.__cams[0].asked.video.facingMode.ideal, audio: window.__cams[0].asked.audio };
  });
  check('the camera is live in a 3:4 viewfinder, the front one first, with no sound asked for', c.live && Math.abs(c.ratio - 0.75) < 0.01 && c.wide > 250 && c.asked === 'user' && c.audio === false, c);
  check('front, side and back to pick from, and a flexed arm for someone whose goal is arms', c.poses.join() === 'front,side,back,flex' && c.pose === 'front', c);
  check('no photo to line up with yet: marks for head and feet, and it says so', c.marks && c.outline && c.guidePill && /whole body fits between the marks/.test(c.msg), c.msg);
  check('a 3-second timer, so the phone can be propped up', c.timer === '3 s');
  await shot('camera');
  // The shutter: 3, 2, 1, then the photo to keep or take again.
  const t0 = Date.now();
  await page.click('dialog.ph-cam-sheet .ph-shutter');
  await settle(350);
  const counting = await S(() => { const d = document.querySelector('dialog.ph-cam-sheet'); return { phase: d.querySelector('.ph-view').dataset.phase, n: d.querySelector('.ph-count').textContent, shown: !d.querySelector('.ph-count').hidden, side: [...d.querySelectorAll('.ph-side')].every((b) => b.disabled), msg: d.querySelector('.ph-msg').textContent }; });
  check('it counts down from 3 before it takes the photo', counting.phase === 'count' && counting.n === '3' && counting.shown && counting.side && /hold still/.test(counting.msg), counting);
  await until(() => document.querySelector('dialog.ph-cam-sheet .ph-view').dataset.phase === 'review', 60);
  const took = Date.now() - t0;
  const r = await S(() => { const d = document.querySelector('dialog.ph-cam-sheet'); const i = d.querySelector('.ph-shot'); return { shot: !i.hidden && /^blob:/.test(i.src), w: i.naturalWidth, h: i.naturalHeight, use: !d.querySelector('.ph-review').hidden, live: d.querySelector('.ph-live').hidden, when: d.querySelector('.ph-when').hidden, files: window.__photoFiles.size }; });
  check('after about three seconds', took > 2700 && took < 6000, took);
  check('then shows the photo, to use or take again; nothing is kept yet', r.shot && r.use && r.live && r.when && r.files === 0, r);
  check('the camera is off while it\'s looked at', await camerasOff());
  await shot('camera-review');
  await page.click('dialog.ph-cam-sheet [data-act="phUse"]');
  await until(() => window.__photoFiles.size === 2);
  await settle(900);
  const kept = await S(async () => {
    const names = [...window.__photoFiles.keys()].sort();
    const id = names[0].replace('.jpg', '');
    const size = async (b64) => { const i = new Image(); i.src = `data:image/jpeg;base64,${b64}`; await i.decode(); return [i.naturalWidth, i.naturalHeight]; };
    const d = document.querySelector('dialog.ph-cam-sheet[open]');
    const pose = d && d.querySelector('.ph-cam-pose [aria-checked="true"], .ph-cam-pose input:checked');
    return { names, meta: window.GH.photos.parse(id), full: await size(window.__photoFiles.get(names[0])), thumb: await size(window.__photoFiles.get(names[1])), bytes: Math.round(window.__photoFiles.get(names[0]).length * 0.75), open: !!d, pose: pose && (pose.getAttribute('data-arg') || pose.value), phase: d && d.querySelector('.ph-view').dataset.phase };
  });
  check('Use photo keeps it: a JPEG and a small copy, named by its day and pose', kept.names.length === 2 && /^\d{5}f[0-9a-z]+\.jpg$/.test(kept.names[0]) && kept.names[1] === kept.names[0].replace('.jpg', '.t.jpg') && kept.meta.day === today && kept.meta.pose === 'front', kept.names);
  check('downscaled for a phone and a post: 3:4, 1080 x 1440 at most, the small one 320 high', kept.full[0] <= 1080 && kept.full[1] <= 1440 && Math.abs(kept.full[0] / kept.full[1] - 0.75) < 0.01 && kept.full[1] >= 960 && kept.thumb[1] === 320 && kept.bytes < 1500000, kept);
  check('a toast says it\'s kept, and the camera moves on to the side', (await toasts()).some((t) => /Front photo kept/.test(t) && /Now your side/.test(t)) && kept.open && kept.pose === 'side' && kept.phase === 'live', await toasts());
  check('nothing of it is in the state, the saved file, Copy my data or the browser\'s storage', (await leaks()).length === 0, await leaks());
}
{
  // The timer: 3 s, 10 s, none. A tap while it counts calls it off.
  await until(() => !document.querySelector('dialog.ph-cam-sheet .ph-shutter').disabled);
  await page.click('dialog.ph-cam-sheet .ph-shutter');
  await settle(500);
  await page.click('dialog.ph-cam-sheet .ph-shutter');
  await settle(300);
  const off = await S(() => ({ phase: document.querySelector('dialog.ph-cam-sheet .ph-view').dataset.phase, files: window.__photoFiles.size }));
  await settle(3200);
  check('a tap during the count calls it off: no photo', off.phase === 'live' && off.files === 2 && (await S(() => document.querySelector('dialog.ph-cam-sheet .ph-view').dataset.phase)) === 'live', off);
  await page.click('dialog.ph-cam-sheet [data-act="phTimer"]');
  const ten = await S(() => document.querySelector('dialog.ph-cam-sheet [data-act="phTimer"]').textContent.trim());
  await page.click('dialog.ph-cam-sheet [data-act="phTimer"]');
  const none = await S(() => document.querySelector('dialog.ph-cam-sheet [data-act="phTimer"]').textContent.trim());
  check('the timer goes 3 s, 10 s, none', ten === '10 s' && none === 'No timer', [ten, none]);
  const t0 = Date.now();
  await page.click('dialog.ph-cam-sheet .ph-shutter');
  await until(() => document.querySelector('dialog.ph-cam-sheet .ph-view').dataset.phase === 'review', 30);
  check('with none, the photo is taken at once', Date.now() - t0 < 2000, Date.now() - t0);
  await page.click('dialog.ph-cam-sheet [data-act="phRetake"]');
  await until(() => { const v = document.querySelector('dialog.ph-cam-sheet .ph-video'); return document.querySelector('dialog.ph-cam-sheet .ph-view').dataset.phase === 'live' && v.videoWidth > 0 && !document.querySelector('.ph-shutter').disabled; });
  check('Take again goes back to the camera, keeping nothing', (await S(() => window.__photoFiles.size)) === 2);
  // Flip: the other camera, not mirrored.
  await page.click('dialog.ph-cam-sheet [data-act="phFlip"]');
  await until(() => window.__cams.length >= 2 && window.__cams[window.__cams.length - 1].asked.video.facingMode.ideal === 'environment' && !document.querySelector('.ph-shutter').disabled);
  const flip = await S(() => ({ asked: window.__cams[window.__cams.length - 1].asked.video.facingMode.ideal, facing: document.querySelector('dialog.ph-cam-sheet .ph-view').dataset.facing, earlier: window.__cams.slice(0, -1).every((c) => c.stream.getTracks().every((t) => t.readyState === 'ended')), mirror: getComputedStyle(document.querySelector('dialog.ph-cam-sheet .ph-video')).transform }));
  check('Flip asks for the back camera, shown as it is (the front one is a mirror), and stops the other', flip.asked === 'environment' && flip.facing === 'environment' && flip.earlier && (flip.mirror === 'none' || /matrix\(1, 0, 0, 1/.test(flip.mirror)), flip);
  await page.click('dialog.ph-cam-sheet .ph-shutter');
  await until(() => document.querySelector('dialog.ph-cam-sheet .ph-view').dataset.phase === 'review', 30);
  await page.click('dialog.ph-cam-sheet [data-act="phUse"]');
  await until(() => window.__photoFiles.size === 4 && !document.querySelector('dialog.ph-cam-sheet[open]'), 60);
  await settle(900);
  const done2 = await S(() => ({ files: window.__photoFiles.size, open: !!document.querySelector('dialog.ph-cam-sheet[open]'), cells: document.querySelectorAll('#screen .ph-cell').length, pose: (document.querySelector('#screen [data-on="phPose"] [aria-checked="true"]') || {}).value, loaded: [...document.querySelectorAll('#screen .ph-cell img')].every((i) => i.naturalWidth > 0), more: !!document.querySelector('.rf-navbar [data-act="phMenu"]') }));
  check('with front and side taken today, the camera closes on the page: the side photo, in its timeline', done2.files === 4 && !done2.open && done2.cells === 1 && done2.pose === 'side' && done2.loaded && done2.more, done2);
  check('and the camera is off', await camerasOff());
  await shot('photos-first');
}

section('Lining up with the last photo');
{
  await S(() => { document.querySelector('#screen [data-on="phPose"] [data-arg="front"]').click(); });
  await settle(700);
  await page.click('#screen [data-act="phTake"]');
  await until(() => { const c = document.querySelector('dialog.ph-cam-sheet[open] .ph-outline'); return !!c && !c.hidden && !!c.dataset.of; });
  await settle(300);
  const g = await S(() => {
    const d = document.querySelector('dialog.ph-cam-sheet'), c = d.querySelector('.ph-outline');
    const px = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let lit = 0, clear = 0, white = true;
    for (let i = 0; i < px.length; i += 4) { if (px[i + 3] > 60) { lit++; if (px[i] < 250 || px[i + 1] < 250 || px[i + 2] < 250) white = false; } else if (px[i + 3] < 8) clear++; }
    const last = window.GH.photos.last(window.GH.photos.now(), 'front');
    const box = c.getBoundingClientRect(), view = d.querySelector('.ph-view').getBoundingClientRect();
    return { of: c.dataset.of, last: last.id, lit: lit / (c.width * c.height), clear: clear / (c.width * c.height), white, covers: Math.abs(box.width - view.width) < 2 && Math.abs(box.height - view.height) < 2, pill: d.querySelector('[data-act="phGuide"]').textContent.trim(), pillShown: !d.querySelector('[data-act="phGuide"]').hidden, marks: getComputedStyle(d.querySelector('.ph-marks')).display, ghost: d.querySelector('.ph-ghost').hidden, opacity: Number(getComputedStyle(c).opacity), msg: d.querySelector('.ph-msg').textContent, live: d.querySelector('.ph-video').videoWidth > 0 };
  });
  check('the camera shows the outline of the last front photo over the live picture', g.of === g.last && g.pillShown && g.pill === 'Outline' && g.covers && g.live && g.marks === 'none', g);
  check('an outline: its edges in white, clear everywhere else, and faint', g.white && g.lit > 0.004 && g.lit < 0.2 && g.clear > 0.7 && g.opacity < 1, { lit: g.lit, clear: g.clear, opacity: g.opacity });
  check('and says which photo it is', /Line up with your front photo from/.test(g.msg), g.msg);
  await shot('camera-outline');
  await page.click('dialog.ph-cam-sheet [data-act="phGuide"]');
  await until(() => { const i = document.querySelector('dialog.ph-cam-sheet .ph-ghost'); return !i.hidden && i.naturalWidth > 0; });
  const ghost = await S(() => { const d = document.querySelector('dialog.ph-cam-sheet'); return { pill: d.querySelector('[data-act="phGuide"]').textContent.trim(), outline: d.querySelector('.ph-outline').hidden, opacity: Number(getComputedStyle(d.querySelector('.ph-ghost')).opacity) }; });
  check('or the last photo itself, faint', ghost.pill === 'Last photo' && ghost.outline && ghost.opacity > 0.2 && ghost.opacity < 0.5, ghost);
  await page.click('dialog.ph-cam-sheet [data-act="phGuide"]');
  await settle(300);
  const none = await S(() => { const d = document.querySelector('dialog.ph-cam-sheet'); return { pill: d.querySelector('[data-act="phGuide"]').textContent.trim(), outline: d.querySelector('.ph-outline').hidden, ghost: d.querySelector('.ph-ghost').hidden, marks: getComputedStyle(d.querySelector('.ph-marks')).display }; });
  check('or nothing but the marks', none.pill === 'No guide' && none.outline && none.ghost && none.marks !== 'none', none);
  await page.click('dialog.ph-cam-sheet [data-act="phGuide"]');
  await S(() => { document.querySelector('dialog.ph-cam-sheet .ph-cam-pose [data-arg="back"]').click(); });
  await settle(500);
  const back = await S(() => { const d = document.querySelector('dialog.ph-cam-sheet'); return { outline: d.querySelector('.ph-outline').hidden, pill: d.querySelector('[data-act="phGuide"]').hidden, msg: d.querySelector('.ph-msg').textContent }; });
  check('a pose with no photo yet has no outline', back.outline && back.pill && /Your back/.test(back.msg), back);
  // Leaving the app stops the camera; coming back starts it again.
  await S(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
  await settle(300);
  const hidden = await camerasOff();
  await S(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' }); document.dispatchEvent(new Event('visibilitychange')); });
  await until(() => { const v = document.querySelector('dialog.ph-cam-sheet[open] .ph-video'); return !!v && v.videoWidth > 0 && !v.paused && !document.querySelector('.ph-shutter').disabled; });
  check('the camera stops when the app is left, with its sheet kept, and starts again on the way back', hidden && (await S(() => !!document.querySelector('dialog.ph-cam-sheet[open]'))));
  await S(() => { delete document.visibilityState; });
}

section('A photo from the gallery');
{
  const png = Buffer.from(await S(() => { const cv = window.__person('front', 0); const wide = document.createElement('canvas'); wide.width = 1600; wide.height = 1200; const c = wide.getContext('2d'); c.fillStyle = '#334'; c.fillRect(0, 0, 1600, 1200); c.drawImage(cv, 350, 0, 900, 1200); return wide.toDataURL('image/png').split(',')[1]; }), 'base64');
  await S(() => { document.querySelector('dialog.ph-cam-sheet .ph-cam-pose [data-arg="front"]').click(); });
  const input = await S(() => { const i = document.querySelector('dialog.ph-cam-sheet .ph-file'); return { accept: i.accept, multiple: i.multiple, capture: i.hasAttribute('capture') }; });
  check('Gallery asks for one picture, of any kind of image', input.accept === 'image/*' && !input.multiple && !input.capture, input);
  await page.setInputFiles('dialog.ph-cam-sheet .ph-file', { name: 'old-photo.png', mimeType: 'image/png', buffer: png });
  await until(() => document.querySelector('dialog.ph-cam-sheet .ph-view').dataset.phase === 'review', 60);
  const r = await S(() => { const d = document.querySelector('dialog.ph-cam-sheet'), i = d.querySelector('.ph-shot'), day = d.querySelector('#phDay'); return { w: i.naturalWidth, h: i.naturalHeight, when: !d.querySelector('.ph-when').hidden, day: day.value, max: day.max, min: day.min }; });
  check('it comes down to size, keeping its middle when it\'s wider than 3:4', Math.abs(r.w / r.h - 0.75) < 0.01 && r.h <= 1440 && r.w <= 1080, r);
  check('with the day it\'s from, which can be changed, up to today', r.when && r.day === await S(() => window.GH.brain.dayStr(window.GH.ui.today())) && r.max === r.day && r.min === '2000-01-01', r);
  const old = await S((d) => window.GH.brain.dayStr(d), today - 56);
  await page.fill('dialog.ph-cam-sheet #phDay', old);
  await page.click('dialog.ph-cam-sheet [data-act="phUse"]');
  await until(() => window.__photoFiles.size === 6 && !document.querySelector('dialog.ph-cam-sheet[open]'), 60);
  await settle(800);
  const got = await S(() => window.GH.photos.byPose(window.GH.photos.now(), 'front').map((m) => m.day));
  check('and is kept under that day, as a JPEG like the rest', got.length === 2 && got[0] === today - 56 && got[1] === today && (await S(() => [...window.__photoFiles.values()].every((b) => b.startsWith('/9j/')))), got);
  check('the camera is off once its sheet has closed', await camerasOff());
  check('still nothing of them in the state or the browser\'s storage', (await leaks()).length === 0, await leaks());
}

section('The timeline');
{
  // More weeks of front and side photos (a person in a room, drawn), with a weigh-in and
  // measurements at the start to compare with.
  await S(async (t) => {
    const P = window.GH.photos, U = window.GH.ui;
    const blob = (cv, w, h) => new Promise((ok) => { const o = document.createElement('canvas'); o.width = w; o.height = h; o.getContext('2d').drawImage(cv, 0, 0, w, h); o.toBlob(ok, 'image/jpeg', 0.86); });
    await P.clear();
    const days = [t - 84, t - 56, t - 28, t - 14, t];
    for (const [i, d] of days.entries()) for (const pose of ['front', 'side']) { const cv = window.__person(pose, i / (days.length - 1)); await P.add({ day: d, pose, full: await blob(cv, 1080, 1440), thumb: await blob(cv, 240, 320), at: d * 86400000 + 9.25 * 3600000 + i }); }
    U.S.weights.push({ day: t - 84, kg: 71.2, src: 'manual' });
    U.S.measurements.push({ day: t - 83, waist: 84.2, armL: 30.1, armR: 31.0 });
    U.save();
    U.photoReset();
    U.render();
  }, today);
  await until(() => document.querySelectorAll('#screen .ph-cell').length === 5 && [...document.querySelectorAll('#screen .ph-cell img')].every((i) => i.naturalWidth > 0));
  await settle(400);
  const tl = await S(() => ({ dates: [...document.querySelectorAll('#screen .ph-cell .ph-date')].map((x) => x.textContent), labels: [...document.querySelectorAll('#screen .ph-cell')].map((x) => x.getAttribute('aria-label')), count: document.querySelector('#screen [data-key="count"]').textContent, cols: getComputedStyle(document.querySelector('#screen .ph-grid')).gridTemplateColumns.split(' ').length, ratio: (() => { const b = document.querySelector('#screen .ph-cell').getBoundingClientRect(); return b.width / b.height; })(), compare: !document.querySelector('#screen [data-act="phCompare"]').disabled, over: document.documentElement.scrollWidth > window.innerWidth }));
  const fmt = (d) => S((x) => window.GH.brain.fmtDay(x, false), d);
  check('one pose at a time, newest first, each with its date', tl.dates.length === 5 && tl.dates[0].startsWith(await fmt(today)) && tl.dates[4].startsWith(await fmt(today - 84)) && tl.labels.every((l) => /^Front photo, \w+ \d+, \d{4}$/.test(l)), tl.dates);
  check('three to a row, 3:4, with how many there are and over how long', tl.cols === 3 && Math.abs(tl.ratio - 0.75) < 0.02 && /^5 front photos over 3 months\.$/.test(tl.count) && tl.compare && !tl.over, tl);
  await S(() => { document.querySelector('#screen [data-on="phPose"] [data-arg="back"]').click(); });
  await settle(700);
  const none = await S(() => ({ cells: document.querySelectorAll('#screen .ph-cell').length, text: (document.querySelector('#screen .ph-none') || {}).textContent, compare: document.querySelector('#screen [data-act="phCompare"]').disabled }));
  check('a pose with none says so, and has nothing to compare', none.cells === 0 && /No back photos yet/.test(none.text) && none.compare, none);
  await S(() => { document.querySelector('#screen [data-on="phPose"] [data-arg="front"]').click(); });
  await settle(700);
  await shot('photos');
}

section('A photo, with its day\'s weight and measurements');
{
  await page.click('#screen .ph-cell >> nth=4');
  await until(() => { const i = document.querySelector('dialog.ph-sheet[open] .ph-one-img'); return !!i && i.naturalWidth > 0; });
  await settle(500);
  const one = await S(() => { const d = document.querySelector('dialog.ph-sheet[open]'); return { title: d.querySelector('.rf-sheet-title').textContent, w: d.querySelector('.ph-one-img').naturalWidth, facts: [...d.querySelectorAll('.ph-facts > div')].map((x) => `${x.querySelector('dt').textContent} ${x.querySelector('dd').textContent.replace(/\u00a0/g, ' ')}`), note: (d.querySelector('.ph-facts-note') || {}).textContent, acts: [...d.querySelectorAll('.ph-one-acts .rf-btn')].map((b) => b.textContent.trim()), over: d.querySelector('.rf-sheet-body').scrollWidth > d.querySelector('.rf-sheet-body').clientWidth + 1 }; });
  check('its sheet: the photo whole, its pose and date', /^Front · \w+ \d+, \d{4}$/.test(one.title) && one.w === 1080 && !one.over, one);
  check('with the weight and measurements logged near that day', one.facts.join('|') === 'Weight 157.0 lb|Waist 33.1 in|Arms 11.9 / 12.2 in' && /nearest you logged/.test(one.note), one.facts);
  check('Compare, Save a copy and Delete', one.acts.join() === 'Compare,Save a copy,Delete', one.acts);
  await shot('photo');
  await page.click('dialog.ph-sheet [data-act="phSaveCopy"]');
  await until(() => window.__savedImages.length === 1);
  const sv = await S(() => window.__savedImages[0]);
  check('Save a copy hands that one JPEG to the gallery, named by its pose and day', dims(sv.b64).type === 'jpeg' && /^gradient-health-front-\d{4}-\d{2}-\d{2}\.jpg$/.test(sv.name) && (await toasts()).some((t) => /Saved to your gallery/.test(t)), sv.name);
}

section('Compare: side by side, and with a slider');
{
  await page.click('dialog.ph-sheet [data-act="phCompare"]');
  await until(() => { const d = document.querySelector('dialog.ph-cmp-sheet[open]'); return !!d && [...d.querySelectorAll('.ph-pair-img')].length === 2 && [...d.querySelectorAll('.ph-pair-img')].every((i) => i.naturalWidth > 0); });
  await settle(700);
  const view = () => S(() => { const d = document.querySelector('dialog.ph-cmp-sheet[open]'); const body = d.querySelector('.rf-sheet-body'); return { title: d.querySelector('.rf-sheet-title').textContent, tags: [...d.querySelectorAll('.ph-tag')].map((x) => x.textContent), gap: d.querySelector('.ph-cmp-gap').textContent, rows: [...d.querySelectorAll('.ph-table tbody tr')].map((r) => [...r.children].map((c) => c.textContent.replace(/ /g, ' ')).join(' | ')), a: (d.querySelector('[data-on="phCmpA"] [aria-checked="true"]') || {}).value, b: (d.querySelector('[data-on="phCmpB"] [aria-checked="true"]') || {}).value, chips: d.querySelectorAll('[data-on="phCmpA"] [role="radio"]').length, old: !!document.querySelector('dialog.ph-sheet[open]'), over: body.scrollWidth > body.clientWidth + 1 }; });
  const v = await view();
  const ids = await S(() => window.GH.photos.byPose(window.GH.photos.now(), 'front').map((m) => m.id));
  check('from the first photo, compare opens on the first and the last of that pose', v.title === 'Compare · Front' && v.a === ids[0] && v.b === ids[4] && v.chips === 5 && !v.old, v);
  check('two dates side by side, marked Before and After', v.tags.length === 2 && /^Before · /.test(v.tags[0]) && /^After · /.test(v.tags[1]) && v.gap === '3 months apart', v.tags);
  // (Each change is between the two numbers as shown: 157.0 to 149.8 is 7.2.)
  check('with the weight and measurements of each, and what changed', v.rows.join(' / ') === 'Weight | 157.0 lb | 149.8 lb | −7.2 lb / Waist | 33.1 in | 31.7 in | −1.4 in / Left arm | 11.9 in | 12.2 in | +0.3 in / Right arm | 12.2 in | 12.5 in | +0.3 in' && !v.over, v.rows);
  await shot('compare');
  // Another pair: the earlier of the two is always Before.
  await S((id) => { document.querySelector(`dialog.ph-cmp-sheet [data-on="phCmpB"] [data-arg="${id}"]`).click(); }, ids[2]);
  await settle(700);
  const v2 = await view();
  check('another date picked: the pictures and the numbers follow', v2.b === ids[2] && v2.gap === '8 weeks apart' && v2.rows.length === 4 && v2.rows[0] !== v.rows[0] && /^Weight \| 157\.0 lb \| /.test(v2.rows[0]) && (await S(() => [...document.querySelectorAll('dialog.ph-cmp-sheet .ph-pair-img')].map((i) => i.getAttribute('data-ph')))).join() === [ids[0], ids[2]].join(), v2);
  await S((id) => { document.querySelector(`dialog.ph-cmp-sheet [data-on="phCmpA"] [data-arg="${id}"]`).click(); }, ids[4]);
  await settle(700);
  const v3 = await view();
  check('a Before later than the After swaps them', v3.a === ids[2] && v3.b === ids[4] && v3.gap === '4 weeks apart', v3);
  await S((id) => { document.querySelector(`dialog.ph-cmp-sheet [data-on="phCmpA"] [data-arg="${id}"]`).click(); }, ids[0]);
  await settle(600);
  // The slider.
  await S(() => { document.querySelector('dialog.ph-cmp-sheet [data-on="phCmpMode"] input[value="slider"]').click(); });
  await until(() => { const d = document.querySelector('dialog.ph-cmp-sheet'); const s = d.querySelector('.ph-slide'); return !!s && [...s.querySelectorAll('.ph-slide-img')].every((i) => i.naturalWidth > 0); });
  await settle(500);
  const slide = () => S(() => { const s = document.querySelector('dialog.ph-cmp-sheet .ph-slide'); const b = s.getBoundingClientRect(), bar = s.querySelector('.ph-slide-bar').getBoundingClientRect(); return { now: Number(s.getAttribute('aria-valuenow')), clip: getComputedStyle(s.querySelector('.ph-slide-top')).clipPath, bar: (bar.left + bar.width / 2 - b.left) / b.width, box: [b.left, b.top, b.width, b.height], imgs: [...s.querySelectorAll('.ph-slide-img')].map((i) => i.getAttribute('data-ph')), role: s.getAttribute('role'), tags: [...s.querySelectorAll('.ph-tag')].map((x) => x.textContent) }; });
  const s0 = await slide();
  check('one picture over the other, split down the middle by a line', s0.imgs.length === 2 && s0.imgs[0] === ids[4] && s0.imgs[1] === ids[0] && s0.now === 50 && Math.abs(s0.bar - 0.5) < 0.01 && s0.role === 'slider' && s0.tags.length === 2, s0);
  const [bx, by, bw, bh] = s0.box;
  await page.mouse.move(bx + bw * 0.5, by + bh * 0.5);
  await page.mouse.down();
  await page.mouse.move(bx + bw * 0.25, by + bh * 0.45, { steps: 6 });
  const mid = await slide();
  await page.mouse.up();
  check('a finger on it drags the line: a quarter of the way shows a quarter of Before', Math.abs(mid.now - 25) <= 1 && Math.abs(mid.bar - 0.25) < 0.02 && /inset\(0(px)? 7[45](\.\d+)?%/.test(mid.clip), mid);
  await S(() => document.querySelector('dialog.ph-cmp-sheet .ph-slide').focus());
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  const key = await slide();
  await page.keyboard.press('End');
  const end = await slide();
  check('and the arrow keys move it too, to either end', key.now === mid.now + 10 && end.now === 100, [mid.now, key.now, end.now]);
  await shot('compare-slider');
  // Short, so it fits a small phone with large text (the composer it opens says "Before and after").
  check('a button there makes a post of the two', await S(() => { const b = document.querySelector('dialog.ph-cmp-sheet [data-act="phPost"]'); return !!b && b.textContent.trim() === 'Make a post'; }));
  await closeAll();
}

section('The weekly reminder: off until asked for');
{
  const row = () => S(() => { const i = document.querySelector('#screen [data-on="phRemind"]'); return i ? { on: i.checked, sub: i.closest('label').querySelector('.rf-list-sub').textContent } : null; });
  const r0 = await row();
  const n0 = await S(() => Object.assign({}, window.GH.ui.S.profile.prefs.notify));
  check('a switch on the Photos page, off', r0 && r0.on === false && /day and time of your last photo/.test(r0.sub) && n0.photo === false && n0.on === false && !n0.photoAt, [r0, n0]);
  await S(() => { window.__notify.schedules.length = 0; });
  await page.click('#screen [data-on="phRemind"] ~ .rf-switch-thumb, #screen label:has([data-on="phRemind"]) .rf-switch-track');
  await until(() => window.GH.ui.S.profile.prefs.notify.photo === true && window.__notify.schedules.length > 0, 80);
  await settle(900);
  const n1 = await S(() => Object.assign({}, window.GH.ui.S.profile.prefs.notify));
  const sched = await S(() => window.__notify.schedules[window.__notify.schedules.length - 1]);
  const r1 = await row();
  const wd = await S(() => (new Date(window.GH.photos.last(window.GH.photos.now()).at).getDay() + 6) % 7);
  check('turned on there, notifications come on for this one kind: Android asks once, the others stay off', n1.on === true && n1.photo === true && ['workout', 'move', 'badge', 'sleep', 'comeback'].every((k) => n1[k] === false) && (await S(() => window.__notify.asked)) === 1, n1);
  check('on the weekday and at the time of the last photo taken: same day, same light', n1.photoAt && n1.photoAt.wd === wd && n1.photoAt.min === 9 * 60 + 15 && r1.on && /s at 9:15 am: same day, same light$/.test(r1.sub), [n1.photoAt, r1]);
  const item = sched.items.find((x) => x.kind === 'photo');
  check('Android gets it in the schedule: next week\'s (this week has its photo), opening Photos', sched.on && sched.items.length === 1 && !!item && item.route === 'photos' && item.title === 'Photo day' && Math.round((item.at - Date.now()) / 86400000) >= 6, sched.items.map((x) => `${x.kind} ${new Date(x.at).toString().slice(0, 21)}`));
  check('a toast says when', (await toasts()).some((t) => /Weekly reminder on/.test(t) && /9:15 am/.test(t)), await toasts());
  // A tap on that reminder opens Photos, from anywhere.
  await S(() => { window.GH.ui.back(); });
  await settle(700);
  await S(() => window.__gh.onNotifyTap(JSON.stringify({ route: 'photos', kind: 'photo', id: 'photo:1' })));
  await until(() => window.GH.ui.route.view === 'photos' && document.querySelectorAll('#screen .ph-cell').length > 0);
  check('a tap on the reminder opens the Photos page', await S(() => window.GH.ui.route.view === 'photos'));
  // Settings lists it with the other kinds, on, with its day and time.
  await S(() => window.GH.ui.open('settings', 'notify'));
  await settle(1000);
  const set = await S(() => { const i = document.querySelector('#screen [data-on="notifyKind"][data-k="photo"]'); return i ? { on: i.checked, title: i.closest('label').querySelector('.rf-list-title').textContent, sub: i.closest('label').querySelector('.rf-list-sub').textContent, others: [...document.querySelectorAll('#screen [data-on="notifyKind"]')].filter((x) => x.dataset.k !== 'photo').map((x) => x.checked) } : null; });
  check('Settings shows it with the other kinds: Progress photos, on, with its day and time', set && set.on && set.title === 'Progress photos' && /s at 9:15 am/.test(set.sub) && set.others.length >= 4 && set.others.every((x) => x === false), set);
  await S(() => { window.GH.ui.back(); });
  await settle(700);
  await page.click('#screen label:has([data-on="phRemind"]) .rf-switch-track');
  await until(() => window.GH.ui.S.profile.prefs.notify.photo === false, 60);
  await settle(700);
  const off = await S(() => window.__notify.schedules[window.__notify.schedules.length - 1]);
  check('and off again takes it out of the schedule', off.items.every((x) => x.kind !== 'photo') && (await row()).on === false, off.items.map((x) => x.kind));
}

section('The lock: off until asked for, then the phone\'s own unlock');
{
  const lock = () => S(() => { const k = window.__photoLock; return { on: k.on, open: k.open, asks: k.asks.length }; });
  const pics = () => S(() => [...document.querySelectorAll('#screen .ph-img')].filter((i) => i.src).length);
  const locked = () => S(() => !!document.querySelector('#screen [data-key="locked"]'));
  const row = '#screen [data-on="phLock"]';
  check('a switch for it, off, saying what it does', await S((r) => { const x = document.querySelector(r); return !!x && !x.checked && /fingerprint, face or PIN/.test(x.closest('li, label').textContent); }, row));
  const flip = async () => { await S((r) => document.querySelector(r).closest('label').scrollIntoView({ block: 'center' }), row); await settle(300); await page.click(`${row} >> xpath=ancestor::label[1]`); await settle(1100); };
  // Not confirmed: it stays off.
  await S(() => { window.__photoLock.yes = false; });
  await flip();
  check('turning it on asks first, and a no leaves it off', !(await lock()).on && (await lock()).asks === 1 && !(await S((r) => document.querySelector(r).checked, row)), await lock());
  await S(() => { window.__photoLock.yes = true; });
  await flip();
  check('confirmed, it\'s on, with the photos still open', (await lock()).on && (await pics()) > 0 && !(await locked()), await lock());
  // Left: locked again, and nothing to see until it's opened.
  await S(() => { window.__photoLock.yes = false; window.GH.ui.back(); });
  await settle(900);
  check('leaving the page locks them', !(await lock()).open, await lock());
  await S(() => window.GH.ui.open('photos'));
  await settle(1200);
  const n = (await lock()).asks;
  check('opening it asks, and until then no picture is on the page or can be read', (await locked()) && (await pics()) === 0 && n === 3 && await S(async () => { const l = await window.GH.photos.list(); return (await window.GH.photos.blob(l[0].id, true)) === null; }), { n });
  await shot('photos-locked');
  await S(() => { window.__photoLock.yes = true; });
  await page.click('#screen [data-act="phUnlock"]');
  await settle(1200);
  check('Unlock opens them', !(await locked()) && (await pics()) > 0);
  // Away long enough for the app to lock them: an open photo's sheet goes too.
  await S(() => document.querySelector('#screen .ph-cell').click());
  await settle(900);
  await S(() => { window.__photoLock.open = false; window.__photoLock.yes = false; window.__gh.onPause(); window.__gh.onResume(); });
  await settle(1400);
  check('back after a while away: the photo\'s sheet is gone and the page is locked', (await locked()) && !(await S(() => !!document.querySelector('dialog[open].ph-sheet'))));
  // A before and after to share asks as well, and locks them again once it's closed.
  await S(() => { const U = window.GH.ui; U.back(); U.go('progress'); });
  await settle(900);
  await S(() => { window.__photoLock.yes = true; window.__photoLock.asks.length = 0; });
  await S(() => window.GH.ui.postCompose ? window.GH.ui.postCompose({ from: 'progress', layout: 'photos' }) : window.GH.ui.act.postOpen({ dataset: { arg: 'progress' } }));
  await settle(2200);
  const asked = (await lock()).asks;
  await closeAll();
  check('a before and after asks for them too, and locks them again after', asked === 1 && !(await lock()).open, { asked, after: await lock() });
  // Off again, from the page.
  await S(() => window.GH.ui.open('photos'));
  await settle(1400);
  await flip();
  check('turned off from there: no more questions', !(await lock()).on && (await pics()) > 0, await lock());
}

section('Deleting');
{
  const ids = await S(() => window.GH.photos.byPose(window.GH.photos.now(), 'front').map((m) => m.id));
  await page.click('#screen .ph-cell >> nth=0');
  await until(() => !!document.querySelector('dialog.ph-sheet[open] [data-act="phDelete"]'));
  await settle(500);
  await page.click('dialog.ph-sheet [data-act="phDelete"]');
  await until(() => !!document.querySelector('.rf-dialog[open], dialog.rf-dialog'));
  await settle(300);
  const ask = await S(() => { const d = [...document.querySelectorAll('dialog[open]')].pop(); return d.textContent.replace(/\s+/g, ' '); });
  check('Delete asks first, saying which photo and that it\'s for good', /Delete this photo\?/.test(ask) && /front photo from/.test(ask) && /for good/.test(ask), ask.slice(0, 160));
  await S(() => { const d = [...document.querySelectorAll('dialog[open]')].pop(); [...d.querySelectorAll('button')].find((b) => /^Cancel$/.test(b.textContent.trim())).click(); });
  await settle(500);
  check('Cancel keeps it', (await S(() => window.__photoFiles.size)) === 20 && (await S(() => !!document.querySelector('dialog.ph-sheet[open]'))));
  // Android's Back answers the question on top; the photo under it stays. Then Back closes the photo.
  await page.click('dialog.ph-sheet [data-act="phDelete"]');
  await until(() => !!document.querySelector('dialog.rf-dialog[open]'));
  await settle(300);
  await S(() => window.__gh.back());
  await settle(700);
  const left = await S(() => ({ ask: !!document.querySelector('dialog.rf-dialog[open]'), photo: !!document.querySelector('dialog.ph-sheet[open]'), files: window.__photoFiles.size }));
  check('Back closes the question, not the photo under it', !left.ask && left.photo && left.files === 20, left);
  await page.click('dialog.ph-sheet [data-act="phDelete"]');
  await settle(400);
  await S(() => { const d = [...document.querySelectorAll('dialog[open]')].pop(); [...d.querySelectorAll('button')].find((b) => /^Delete$/.test(b.textContent.trim())).click(); });
  await until((id) => !window.__photoFiles.has(`${id}.jpg`), 60, ids[4]);
  await settle(900);
  const after = await S((id) => ({ files: window.__photoFiles.size, thumb: window.__photoFiles.has(`${id}.t.jpg`), cells: document.querySelectorAll('#screen .ph-cell').length, sheet: !!document.querySelector('dialog.ph-sheet[open]'), shown: [...document.querySelectorAll('#screen .ph-cell')].map((c) => c.getAttribute('data-arg')) }), ids[4]);
  check('one photo: both its files are gone, its sheet closes and the timeline no longer has it', after.files === 18 && !after.thumb && after.cells === 4 && !after.sheet && !after.shown.includes(ids[4]), after);
  // All of them, from the page's menu.
  await page.click('.rf-navbar [data-act="phMenu"]');
  await settle(500);
  const menu = await S(() => [...document.querySelectorAll('.rf-menu [role="menuitem"]')].map((b) => b.textContent.trim()));
  await page.click('.rf-menu [data-act="phDeleteAll"]');
  await settle(500);
  const askAll = await S(() => { const d = [...document.querySelectorAll('dialog[open]')].pop(); return d.textContent.replace(/\s+/g, ' '); });
  check('Delete all photos, in the page\'s menu, asks first with how many', menu.join() === 'Delete all photos' && /Delete all 9 photos\?/.test(askAll) && /for good/.test(askAll), [menu, askAll.slice(0, 120)]);
  await S(() => { const d = [...document.querySelectorAll('dialog[open]')].pop(); [...d.querySelectorAll('button')].find((b) => /^Delete all$/.test(b.textContent.trim())).click(); });
  await until(() => window.__photoFiles.size === 0 && !!document.querySelector('#screen .gh-empty'), 60);
  check('and then none is left: no file, and the page as it was before the first photo', (await S(() => window.__photoFiles.size)) === 0 && (await S(() => /No photos yet/.test(document.querySelector('#screen').textContent))) && (await S(() => window.__photoCalls.some(([k]) => k === 'clear'))));
  // Reset everything takes them with it (the files' own call, whether or not the photos' part is in).
  await S(async (t) => { const blob = (cv) => new Promise((ok) => cv.toBlob(ok, 'image/jpeg', 0.8)); const cv = window.__person('front', 0); const small = document.createElement('canvas'); small.width = 240; small.height = 320; small.getContext('2d').drawImage(cv, 0, 0, 240, 320); await window.GH.photos.add({ day: t, pose: 'front', full: await blob(cv), thumb: await blob(small) }); }, today);
  const n = await S(() => window.__photoFiles.size);
  await S(() => window.GH.store.clear());
  check('Reset everything deletes them too', n === 2 && (await S(() => window.__photoFiles.size)) === 0);
}
await ctx.close();

/* ------------------------------------------------------------------ posts */
const { ctx: ctx2, page: p2 } = await open();
const T = (fn, arg) => p2.evaluate(fn, arg);
const wait2 = (ms = 600) => p2.waitForTimeout(ms);
const until2 = async (fn, tries = 80, arg) => { for (let i = 0; i < tries; i++) { if (await p2.evaluate(fn, arg)) return true; await p2.waitForTimeout(100); } return false; };
const shot2 = async (name) => { if (SHOTS) await p2.screenshot({ path: join(SHOTS, `screen-${name}${dark ? '-dark' : ''}.png`) }); };
// The composer as it stands: its canvas, what it drew and the boxes its words took.
const composer = () => T(() => {
  const d = document.querySelector('dialog.po-sheet[open]');
  if (!d) return null;
  const cv = d.querySelector('.po-canvas');
  const sw = (k) => { const i = d.querySelector(`[data-on="poOpt"][data-k="${k}"]`); return i ? i.checked : null; };
  const boxes = cv.ghBoxes || [];
  const picked = (name) => { const g = d.querySelector(`[data-on="${name}"]`); const x = g && (g.querySelector('[aria-checked="true"]') || g.querySelector('input:checked')); return x ? x.value : null; };
  return { w: cv.width, h: cv.height, layout: cv.dataset.layout, shape: cv.dataset.shape, theme: cv.dataset.theme, alt: cv.getAttribute('aria-label'), words: boxes.map((b) => b.text), boxes, layouts: [...d.querySelectorAll('[data-on="poLayout"] [data-arg]')].map((x) => x.getAttribute('data-arg')), pick: picked('poLayout'), shapes: [...d.querySelectorAll('[data-on="poShape"] [data-arg]')].map((x) => x.getAttribute('data-arg')), sw: { weights: sw('weights'), date: sw('date'), bodyWeight: sw('bodyWeight'), measures: sw('measures'), name: sw('name'), ends: sw('ends'), place: sw('place') }, labels: [...d.querySelectorAll('.po-opts .rf-list-title')].map((x) => x.textContent), line: d.querySelector('#poLine').value, max: d.querySelector('#poLine').maxLength, note: d.querySelector('.po-note').textContent, acts: [...d.querySelectorAll('.po-actions .rf-btn')].map((b) => b.textContent.trim()), shown: (() => { const b = cv.getBoundingClientRect(); return [Math.round(b.width), Math.round(b.height)]; })() };
});
const drawn = (layout, shape) => until2(([l, s]) => { const cv = document.querySelector('dialog.po-sheet[open] .po-canvas'); return !!cv && cv.dataset.layout === l && (!s || cv.dataset.shape === s) && (cv.ghBoxes || []).length > 2; }, 80, [layout, shape]);
// Every word within the picture and within the width it was given, and none over the app's name.
const fits = (c) => { const bad = []; for (const b of c.boxes) { if (b.w > b.maxW + 1) bad.push(`"${b.text}" is ${Math.round(b.w)} wide in ${Math.round(b.maxW)}`); if (b.x < 0 || b.x + b.w > c.w + 0.5 || b.y < 0 || b.y + b.h > c.h + 0.5) bad.push(`"${b.text}" leaves the picture`); } return bad; };
const set = async (k, on) => { await T(([key, v]) => { const i = document.querySelector(`dialog.po-sheet [data-on="poOpt"][data-k="${key}"]`); if (i.checked !== v) i.click(); }, [k, on]); await wait2(700); };

section('From a workout\'s finish: Share, a quiet second button');
{
  // Today's workout, done in the player up to its check-in.
  await T(() => { const B = window.GH.brain, S = window.GH.ui.S, day = window.GH.ui.today(); B.startWorkout(S, day, { now: Date.now() - 26 * 60000 }); let g = 0; while (S.active && S.active.idx < S.active.steps.length && g++ < 400) { const st = S.active.steps[S.active.idx]; B.completeStep(S, st.kind === 'test' ? { value: 14 } : {}); if (st.askRir) B.setRir(S, st.item, '12'); } window.GH.ui.openPlayer(); });
  await until2(() => !!document.querySelector('#player [data-act="plSaveCheckin"]'));
  await wait2(600);
  const before = await T(() => !!document.querySelector('#player [data-act="postOpen"]'));
  await p2.click('#player [data-act="plSaveCheckin"]');
  await until2(() => !!document.querySelector('#player [data-act="plClose"]'));
  await wait2(1600);
  const fin = await T(() => { const acts = [...document.querySelectorAll('#player .pl-actions > .rf-btn')]; const sh = acts[1]; const a = acts[0].getBoundingClientRect(), b = sh ? sh.getBoundingClientRect() : null; return { labels: acts.map((x) => x.textContent.trim()), variants: acts.map((x) => x.getAttribute('data-variant')), glass: acts.map((x) => x.classList.contains('rf-glass')), below: b && b.top >= a.bottom - 1, tall: b && b.height >= 44, inView: b && b.bottom <= window.innerHeight + 1 }; });
  check('the finish screen has Done, and Share under it as a plain second button', !before && fin.labels.join() === 'Done,Share' && fin.variants.join() === 'tinted,plain' && fin.glass.join() === 'true,false' && fin.below && fin.tall && fin.inView, fin);
  await shot2('finish');
  await T(() => { window.__sharedImages = []; });
  await p2.click('#player [data-act="postOpen"]');
  await drawn('workout', 'square');
  await wait2(600);
  const c = await composer();
  const entry = await T(() => { const l = window.GH.posts.lastWorkout(window.GH.ui.S); return { title: l.title, day: l.day, sets: l.doneSets, n: l.items.filter((it) => it.sets.length).length }; });
  check('it opens the composer on that workout\'s recap, a square 1080 x 1080', c && c.layout === 'workout' && c.pick === 'workout' && c.w === 1080 && c.h === 1080 && c.layouts[0] === 'workout' && c.layouts.includes('week') && entry.day === today, c && { layout: c.layout, w: c.w, h: c.h, layouts: c.layouts });
  check('the recap: the session\'s name, its minutes and sets, its exercises, the streak', c.words.includes('WORKOUT DONE') && c.words.join(' ').includes(entry.title.split(' ')[0]) && c.words.includes('TIME') && c.words.includes('min') && c.words.includes(String(entry.sets)) && c.words.includes('STREAK') && c.words.some((w) => /^\d+ × \d+/.test(w)) && c.words.includes('Gradient Health'), c.words);
  check('the weights lifted and the date are on; body weight and the name are off', c.sw.weights === true && c.sw.date === true && c.sw.bodyWeight === false && c.sw.name === false && c.labels.join('|') === 'Show weights lifted|Show the date|Show my body weight|Show my name (Alex)', c.sw);
  check('so the picture has no name and no body weight on it', !c.words.some((w) => /Alex|^Weight /.test(w)), c.words.filter((w) => /Alex|Weight/.test(w)));
  check('square or story, light or dark, a line of your own, then Save and Share', c.shapes.join() === 'square,story' && c.max === 80 && c.line === '' && c.acts.join() === 'Save,Share' && /only when you tap Share or Save/.test(c.note) && /stay off unless you turn them on/.test(c.note), c);
  check('no word leaves its place', fits(c).length === 0, fits(c));
  check('nothing has been shared or saved by opening it', (await T(() => window.__sharedImages.length + window.__savedImages.length)) === 0);
  await shot2('composer');
  // Switches redraw the picture.
  await set('name', true);
  await set('bodyWeight', true);
  const c2 = await composer();
  check('the name and body weight show once they\'re switched on', c2.words.includes('by Alex') && c2.words.some((w) => /^Weight \d+(\.\d)? lb$/.test(w)), c2.words.filter((w) => /Alex|Weight/.test(w)));
  await set('weights', false);
  await set('date', false);
  const c3 = await composer();
  check('weights and the date go when they\'re switched off', c.words.some((w) => / lb$/.test(w) && /×/.test(w)) && !c3.words.some((w) => /×.* (lb|kg)$/.test(w)) && c.words.some((w) => /^\w{3}, \w{3} \d+$/.test(w)) && !c3.words.some((w) => /^\w{3}, \w{3} \d+$/.test(w)), c3.words);
  await set('name', false); await set('bodyWeight', false); await set('weights', true); await set('date', true);
  await p2.fill('dialog.po-sheet #poLine', 'Felt strong today');
  await until2(() => (document.querySelector('dialog.po-sheet .po-canvas').ghBoxes || []).some((b) => /Felt strong today/.test(b.text)));
  const c4 = await composer();
  check('a line of your own goes on it, in quotes', c4.words.some((w) => w === '“Felt strong today”') && fits(c4).length === 0, c4.words.slice(-4));
  // The shape and the look.
  await T(() => { document.querySelector('dialog.po-sheet [data-on="poShape"] input[value="story"]').click(); });
  await drawn('workout', 'story');
  await wait2(500);
  const st = await composer();
  check('Story is 1080 x 1920, its words clear of the top and bottom a story\'s app covers', st.w === 1080 && st.h === 1920 && st.boxes.every((b) => b.y >= 240 && b.y + b.h <= 1670) && fits(st).length === 0 && Math.abs(st.shown[0] / st.shown[1] - 9 / 16) < 0.01, { w: st.w, h: st.h, top: Math.min(...st.boxes.map((b) => b.y)), bottom: Math.max(...st.boxes.map((b) => b.y + b.h)) });
  const px = () => T(() => { const cv = document.querySelector('dialog.po-sheet .po-canvas'); const p = cv.getContext('2d').getImageData(8, 8, 1, 1).data; return (p[0] + p[1] + p[2]) / 3; });
  // The picture starts in the app's own look, and the other is a tap away.
  const mine = dark ? 'dark' : 'light', other = dark ? 'light' : 'dark';
  const startPx = await px(), startTheme = (await composer()).theme;
  await T((t) => { document.querySelector(`dialog.po-sheet [data-on="poTheme"] input[value="${t}"]`).click(); }, other);
  await until2((t) => document.querySelector('dialog.po-sheet .po-canvas').dataset.theme === t, 80, other);
  await wait2(300);
  const otherPx = await px();
  await T((t) => { document.querySelector(`dialog.po-sheet [data-on="poTheme"] input[value="${t}"]`).click(); }, mine);
  await until2((t) => document.querySelector('dialog.po-sheet .po-canvas').dataset.theme === t, 80, mine);
  const [lightPx, darkPx] = dark ? [otherPx, startPx] : [startPx, otherPx];
  check('light or dark: the app\'s own look to start with, the other on a tap', startTheme === mine && lightPx > 190 && darkPx < 60, [startTheme, lightPx, darkPx]);
  await shot2('composer-story');
  // Save, then Share.
  await p2.click('dialog.po-sheet [data-act="poSave"]');
  await until2(() => window.__savedImages.length === 1);
  const saved = await T(() => window.__savedImages[0]);
  check('Save keeps exactly that picture in the gallery: a PNG, 1080 x 1920', dims(saved.b64).type === 'png' && dims(saved.b64).w === 1080 && dims(saved.b64).h === 1920 && saved.name === 'gradient-health-workout-story.png' && (await T(() => !!document.querySelector('dialog.po-sheet[open]'))), [dims(saved.b64), saved.name]);
  await T(() => { document.querySelector('dialog.po-sheet [data-on="poShape"] input[value="square"]').click(); });
  await drawn('workout', 'square');
  await wait2(400);
  await p2.click('dialog.po-sheet [data-act="poShare"]');
  await until2(() => window.__sharedImages.length === 1);
  await wait2(900);
  const sent = await T(() => window.__sharedImages[0]);
  check('Share hands Android\'s share sheet that picture and a line, with no name in it', dims(sent.b64).type === 'png' && dims(sent.b64).w === 1080 && dims(sent.b64).h === 1080 && dims(sent.b64).bytes > 40000 && sent.text === `I finished ${entry.title} with Gradient Health.` && !/Alex/.test(sent.text), [dims(sent.b64), sent.text]);
  check('and the composer closes, with the finish screen still there', await T(() => !document.querySelector('dialog.po-sheet[open]') && !!document.querySelector('#player [data-act="plClose"]')));
  if (SHOTS) writeFileSync(join(SHOTS, `shared-workout-square${dark ? '-dark' : ''}.png`), Buffer.from(sent.b64, 'base64'));
  await p2.click('#player [data-act="plClose"]');
  await wait2(900);
}

section('From Progress, and the other layouts');
{
  await p2.click('.rf-tab[data-tab="progress"]');
  await wait2(1200);
  const bar = await T(() => { const b = document.querySelector('.rf-navbar [data-act="postOpen"]'); return b ? { label: b.getAttribute('aria-label'), arg: b.dataset.arg } : null; });
  check('Progress has a Share button in its bar', bar && bar.label === 'Share your progress' && bar.arg === 'progress', bar);
  await p2.click('.rf-navbar [data-act="postOpen"]');
  await drawn('week', 'square');
  await wait2(500);
  const w = await composer();
  check('it opens on the week: workouts done, each day\'s mark, minutes, sets and the streak', w.pick === 'week' && w.layouts.join() === 'week,workout,milestone' && w.words.includes('MY WEEK') && w.words.some((x) => /^workouts?$/.test(x)) && ['M', 'T', 'W', 'F', 'S'].every((l) => w.words.includes(l)) && w.words.includes('TRAINED') && w.words.includes('STREAK') && w.words.some((x) => /^\w{3} \d+ to (\w{3} )?\d+$/.test(x)), w.words);
  check('with its own switches: no weights to show, body weight and the name off', w.labels.join('|') === 'Show the date|Show my body weight|Show my name (Alex)' && w.sw.bodyWeight === false && w.sw.name === false && fits(w).length === 0, w.labels);
  await shot2('composer-week');
  await T(() => { document.querySelector('dialog.po-sheet [data-on="poLayout"] [data-arg="milestone"]').click(); });
  await drawn('milestone', 'square');
  await wait2(400);
  const m = await composer();
  check('a milestone: a personal best, a level up or a heavier weight, with its day', m.pick === 'milestone' && ['PERSONAL BEST', 'LEVEL UP', 'HEAVIER WEIGHT'].some((x) => m.words.includes(x)) && m.words.some((x) => /^\w{3} \d+, \d{4}$/.test(x)) && m.labels.join('|') === 'Show weights lifted|Show the date|Show my name (Alex)' && fits(m).length === 0, m.words);
  check('no photos yet, so no before and after to offer', !m.layouts.includes('photos'));
  await T(() => window.GH.ui.closeSheets());
  await wait2(700);
  check('closing the composer shares nothing', (await T(() => window.__sharedImages.length)) === 1 && (await T(() => window.__savedImages.length)) === 1);
}

section('A before and after, from compare');
{
  await T(async (t) => {
    await window.GH.lazy('photos');
    const P = window.GH.photos, U = window.GH.ui;
    const blob = (cv, w, h) => new Promise((ok) => { const o = document.createElement('canvas'); o.width = w; o.height = h; o.getContext('2d').drawImage(cv, 0, 0, w, h); o.toBlob(ok, 'image/jpeg', 0.86); });
    const days = [t - 84, t - 42, t];
    for (const [i, d] of days.entries()) for (const pose of ['front', 'side']) { const cv = window.__person(pose, i / 2); await P.add({ day: d, pose, full: await blob(cv, 1080, 1440), thumb: await blob(cv, 240, 320), at: d * 86400000 + 9 * 3600000 + i }); }
    U.S.weights.push({ day: t - 84, kg: 71.2, src: 'manual' });
    U.S.measurements.push({ day: t - 83, waist: 84.2, armL: 30.1, armR: 31.0 });
    U.save();
    U.open('photos');
  }, today);
  await until2(() => document.querySelectorAll('#screen .ph-cell').length === 3);
  await p2.click('#screen [data-act="phCompare"]');
  await until2(() => !!document.querySelector('dialog.ph-cmp-sheet[open] [data-act="phPost"]'));
  await wait2(700);
  await p2.click('dialog.ph-cmp-sheet [data-act="phPost"]');
  await drawn('photos', 'square');
  await wait2(700);
  const c = await composer();
  check('it opens on a before and after of the two photos compared, with their dates', c.pick === 'photos' && c.layouts[0] === 'photos' && c.words.includes('MY PROGRESS') && c.words.some((x) => /^Before · \w{3} \d+, \d{4}$/.test(x)) && c.words.some((x) => /^After · \w{3} \d+, \d{4}$/.test(x)) && c.words.includes('3 months apart'), c.words);
  check('weight change and measurements are there to switch on, and off', c.labels.join('|') === 'Show the dates|Show my weight change|Show my measurements|Show my name (Alex)' && c.sw.bodyWeight === false && c.sw.measures === false && c.sw.name === false && !c.words.some((x) => /lb|Waist|arm/i.test(x)), c.labels);
  const pic = await T(() => { const cv = document.querySelector('dialog.po-sheet .po-canvas'), g = cv.getContext('2d'); const tones = (x, y) => { const d = g.getImageData(x, y, 300, 300).data; const s = new Set(); for (let i = 0; i < d.length; i += 4 * 53) s.add(`${d[i] >> 3},${d[i + 1] >> 3},${d[i + 2] >> 3}`); return s.size; }; return [tones(150, 250), tones(630, 250)]; });
  check('both photos are on the picture', pic[0] > 12 && pic[1] > 12 && fits(c).length === 0, pic);
  await shot2('composer-photos');
  await set('bodyWeight', true);
  await set('measures', true);
  const c2 = await composer();
  check('switched on, they show as changes: weight, waist and arms', c2.words.some((x) => /^−\d+(\.\d)? lb · Waist −\d+(\.\d)? in · Left arm \+\d+(\.\d)? in · Right arm \+\d+(\.\d)? in$/.test(x)) && fits(c2).length === 0, c2.words.filter((x) => /lb|Waist/.test(x)));
  await set('date', false);
  const c3 = await composer();
  check('and the dates go when they\'re off', c3.words.includes('Before') && c3.words.includes('After') && !c3.words.some((x) => /\d{4}/.test(x)), c3.words);
  await T(() => { window.__sharedImages = []; });
  await p2.click('dialog.po-sheet [data-act="poShare"]');
  await until2(() => window.__sharedImages.length === 1);
  await wait2(800);
  const sent = await T(() => window.__sharedImages[0]);
  check('Share sends the one picture, as a PNG, with words that say nothing of weight', dims(sent.b64).type === 'png' && dims(sent.b64).w === 1080 && dims(sent.b64).bytes < 10 * 1024 * 1024 && sent.text === 'My progress, with Gradient Health.', [dims(sent.b64), sent.text]);
  check('the photos themselves are where they were: on the phone, nowhere in the state', (await T(() => window.__photoFiles.size)) === 12 && (await T(() => { const ids = [...window.__photoFiles.keys()].map((n) => n.replace(/(\.t)?\.jpg$/, '')); window.GH.store.flush(); const s = JSON.stringify(window.GH.ui.S) + (window.AndroidBridge.load() || ''); return !ids.some((id) => s.includes(id)) && !/\/9j\//.test(s); })));
  await T(() => window.GH.ui.closeSheets());
  await wait2(800);
  // From Progress now, a before and after is offered too (the longest stretch of a pose).
  await T(() => window.GH.ui.postCompose({ from: 'progress' }));
  await drawn('week');
  await until2(() => [...document.querySelectorAll('dialog.po-sheet [data-on="poLayout"] [data-arg]')].some((x) => x.getAttribute('data-arg') === 'photos'));
  check('and from Progress, with photos on the phone, a before and after is offered last', (await composer()).layouts.join() === 'week,workout,milestone,photos');
  await T(() => window.GH.ui.closeSheets());
  await wait2(800);
  // A small phone with the text turned up: four layouts and a row of dates are wider than the
  // sheet. Their rows scroll sideways by themselves, the sheet never does, and the one picked shows.
  await p2.setViewportSize({ width: 360, height: 740 });
  const bigText = () => { for (const e of document.querySelectorAll('dialog[open] *')) { if (e.closest('svg')) continue; const f = parseFloat(getComputedStyle(e).fontSize); if (f) e.dataset.f = f; } for (const e of document.querySelectorAll('dialog[open] [data-f]')) e.style.setProperty('font-size', `${e.dataset.f * 1.3}px`, 'important'); window.dispatchEvent(new Event('resize')); };
  const rails = (sel) => T((q) => {
    const d = document.querySelector(q), body = d.querySelector('.rf-sheet-body');
    return { body: [body.scrollWidth, body.clientWidth], rails: [...d.querySelectorAll('.gh-chipseg[data-hscroll]')].map((r) => { const b = r.getBoundingClientRect(), c = r.querySelector('[aria-checked="true"]').getBoundingClientRect(); return { left: Math.round(b.left), right: Math.round(b.right), wide: r.scrollWidth > r.clientWidth + 1, ox: getComputedStyle(r).overflowX, seen: c.left >= b.left - 1 && c.right <= b.right + 1 }; }) };
  }, sel);
  await T(() => window.GH.ui.postCompose({ from: 'progress', layout: 'photos' }));
  await drawn('photos');
  await wait2(600);
  const n1 = await rails('dialog.po-sheet');
  await T(bigText);
  await wait2(300);
  const n2 = await rails('dialog.po-sheet');
  check('on a small phone the composer doesn\'t scroll sideways: the layouts\' row does, with the one picked in sight', n1.body[0] <= n1.body[1] + 1 && n1.rails.length === 1 && n1.rails[0].wide && n1.rails[0].ox === 'auto' && n1.rails[0].left >= 0 && n1.rails[0].right <= 360 && n1.rails[0].seen, n1);
  check('nor with the text turned up to 130%', n2.body[0] <= n2.body[1] + 1 && n2.rails[0].wide && n2.rails[0].left >= 0 && n2.rails[0].right <= 360, n2);
  await T(() => window.GH.ui.closeSheets());
  await wait2(800);
  // Seven back photos, ten days apart: more dates than fit across.
  const extra = await T(async (t) => {
    const P = window.GH.photos, ids = [];
    const blob = (cv, w, h) => new Promise((ok) => { const o = document.createElement('canvas'); o.width = w; o.height = h; o.getContext('2d').drawImage(cv, 0, 0, w, h); o.toBlob(ok, 'image/jpeg', 0.8); });
    for (let i = 0; i < 7; i++) { const cv = window.__person('front', i / 6); const m = await P.add({ day: t - 60 + i * 10, pose: 'back', full: await blob(cv, 540, 720), thumb: await blob(cv, 240, 320), at: (t - 60 + i * 10) * 86400000 + 9 * 3600000 + i }); ids.push(m.id); }
    window.GH.ui.photoReset();
    window.GH.ui.open('photos');
    return ids;
  }, today);
  // Compare opens once the page has read the new photos (until then it opens nothing).
  await until2((id) => !!document.querySelector('dialog.ph-cmp-sheet[open]') || !!window.GH.ui.photoCompare(id), 80, extra[6]);
  await until2(() => document.querySelectorAll('dialog.ph-cmp-sheet[open] .ph-pick [role="radio"]').length === 14);
  await wait2(600);
  const n3 = await rails('dialog.ph-cmp-sheet');
  await T(bigText);
  await wait2(300);
  const n4 = await rails('dialog.ph-cmp-sheet');
  check('nor does compare: its Before and After dates each scroll in their own row, the first and the last picked in sight', [n3, n4].every((n) => n.body[0] <= n.body[1] + 1 && n.rails.length === 2 && n.rails.every((r) => r.wide && r.ox === 'auto' && r.left >= 0 && r.right <= 360)) && n3.rails.every((r) => r.seen), [n3, n4]);
  await shot2('compare-narrow');
  await T(() => window.GH.ui.closeSheets());
  await wait2(800);
  await T(async (ids) => { for (const id of ids) await window.GH.photos.remove(id); window.GH.ui.photoReset(); window.GH.ui.open('photos'); }, extra);
  await p2.setViewportSize({ width: 390, height: 844 });
  await until2(() => document.querySelectorAll('#screen .ph-cell').length === 3);
  check('and the photos are as they were', (await T(() => window.__photoFiles.size)) === 12);
}

section('From an activity: its route as a line, never a map');
{
  // A walk from a door, with a name that says where; its summary has Share in the bar.
  await T(() => {
    const G = window.GH, S = G.ui.S, A = G.activity, LAT = 40.7812, LON = -73.9665, M1 = 111195, ML = M1 * Math.cos((LAT * Math.PI) / 180), start = Date.now() - 50 * 60000;
    const at = (q) => { const w = (q / 400) * 2 * Math.PI, r = 420 + 90 * Math.sin(3 * w); return [LAT + (r * Math.sin(w)) / M1, LON + (1.5 * r * Math.cos(w)) / ML]; };
    const points = Array.from({ length: 2000 }, (_, i) => { const [a, b] = at(i / 5); return [start + i * 1100, a, b, null, 5, 1.5, 0]; });
    const a = A.build(S, { id: 'post-walk', type: 'walk', title: 'Maple Street loop', start, end: start + 2200000, points, movingMs: 2200000, steps: 4100 });
    S.activities = (S.activities || []).concat([a]); G.store.save(S);
    G.ui.open('activity', 'post-walk');
  });
  await wait2(1200);
  const label = await T(() => { const b = document.querySelector('.rf-navbar [data-act="actShare"]'); return b && b.getAttribute('aria-label'); });
  check('an activity with a route has Share in its bar', label === 'Share this walk as a picture', label);
  await p2.click('.rf-navbar [data-act="actShare"]');
  await drawn('route', 'square');
  await wait2(500);
  const r = await composer();
  check('it opens on the route: distance, time and pace, with a name that gives no place away', r.pick === 'route' && ['DISTANCE', 'TIME', 'PACE'].every((x) => r.words.includes(x)) && r.words.some((x) => / walk$/.test(x)) && !r.words.some((x) => /Maple/.test(x)) && fits(r).length === 0, r.words);
  check('its switches: where it starts and ends hidden, its name off', r.labels.join('|') === 'Hide where it starts and ends|Use its name (Maple Street loop)|Show the date|Show my name (Alex)' && r.sw.ends === true && r.sw.place === false, r.labels);
  const note = () => T(() => document.querySelector('dialog.po-sheet .po-note').textContent);
  check('and says there\'s no map or place name on it', /no map and no place name/.test(await note()) && /where you live/.test(await note()), await note());
  await shot2('composer-route');
  await set('place', true);
  check('its name only when it\'s switched on', (await composer()).words.some((x) => /Maple/.test(x)) && !/no place name/.test(await note()));
  // Nothing on the way to the picture asks for a map.
  await T(() => window.GH.ui.closeSheets());
  await wait2(700);
  await T(() => window.GH.ui.act.back());
  await wait2(700);
}

section('From a badge: its card, in three shapes');
{
  await T(() => window.GH.ui.shareBadge('first'));
  await until2(() => { const c = document.querySelector('dialog.sc-sheet[open] .sc-canvas'); return !!c && !!c.dataset.medal; }, 150);
  await wait2(500);
  const b = () => T(() => { const d = document.querySelector('dialog.sc-sheet[open]'), cv = d.querySelector('.sc-canvas'); const box = cv.getBoundingClientRect(); return { w: cv.width, h: cv.height, shapes: [...d.querySelectorAll('[data-on="scShape"] [data-arg]')].map((x) => x.getAttribute('data-arg')), acts: [...d.querySelectorAll('.bdg-actions .rf-btn')].map((x) => x.textContent.trim()), ratio: box.width / box.height }; });
  const b0 = await b();
  check('a badge\'s share sheet keeps its 4:5 card, and offers a square and a story', b0.w === 1080 && b0.h === 1350 && b0.shapes.join() === 'portrait,square,story' && b0.acts.join() === 'Save,Share', b0);
  await T(() => { document.querySelector('dialog.sc-sheet [data-on="scShape"] input[value="square"]').click(); });
  await until2(() => document.querySelector('dialog.sc-sheet .sc-canvas').height === 1080, 100);
  await wait2(400);
  const b1 = await b();
  await T(() => { document.querySelector('dialog.sc-sheet [data-on="scShape"] input[value="story"]').click(); });
  await until2(() => document.querySelector('dialog.sc-sheet .sc-canvas').height === 1920, 100);
  await wait2(400);
  const b2 = await b();
  check('each drawn at its own size and shown in its own shape', b1.w === 1080 && b1.h === 1080 && Math.abs(b1.ratio - 1) < 0.01 && b2.w === 1080 && b2.h === 1920 && Math.abs(b2.ratio - 9 / 16) < 0.01, [b1, b2]);
  const medal = await T(() => { const cv = document.querySelector('dialog.sc-sheet .sc-canvas'); const p = cv.getContext('2d').getImageData(540, 285 + 400, 1, 1).data; return Math.max(p[0], p[1], p[2]) - Math.min(p[0], p[1], p[2]); });
  check('the story has the medal in its middle', medal > 40, medal);
  if (SHOTS) for (const shape of ['portrait', 'square', 'story']) { await T((s) => { document.querySelector(`dialog.sc-sheet [data-on="scShape"] input[value="${s}"]`).click(); }, shape); await wait2(1200); writeFileSync(join(SHOTS, `badge-${shape}${dark ? '-dark' : '-light'}.png`), Buffer.from(await T(() => document.querySelector('dialog.sc-sheet .sc-canvas').toDataURL('image/png').split(',')[1]), 'base64')); }
  await T(() => { window.__savedImages = []; });
  await p2.click('dialog.sc-sheet [data-act="scSave"]');
  await until2(() => window.__savedImages.length === 1);
  check('and Save keeps it in the gallery', dims((await T(() => window.__savedImages[0])).b64).type === 'png' && (await T(() => window.__savedImages[0].name)) === 'gradient-health-first.png');
  await T(() => window.GH.ui.closeSheets());
  await wait2(800);
}

section('Every layout, both shapes and looks: the right size, and nothing overflows');
{
  // Each layout as it comes, with everything switched on, and stretched: very long names, twenty
  // exercises, numbers in the millions, the longest line allowed.
  const made = await T(async (shots) => {
    const G = window.GH, S = G.ui.S, day = G.ui.today();
    const front = G.photos.byPose(await G.photos.list(), 'front');
    const pics = { before: await G.ui.photoImage(front[0].id), after: await G.ui.photoImage(front[front.length - 1].id) };
    const all = { weights: true, date: true, bodyWeight: true, measures: true, name: true, line: 'Twelve weeks in. Slow and steady wins.' };
    const LONG = 'Wwwwwwww mmmmmmmm Wwwwwwww mmmmmmmm Wwwwwwww mmmmmmmm Wwwwwwww mmmmmmmm Wwwwwwww';
    const NAME = 'Single-arm overhead extension with a three-second lowering, paused at the bottom';
    const stretch = (m) => {
      const x = JSON.parse(JSON.stringify(m));
      x.title = x.layout === 'week' ? 'workouts and then some more' : `${NAME} and ${NAME}`;
      x.date = 'Wednesday, September 30, 2026 to Wednesday, October 7, 2026';
      x.eyebrow = 'A very long label for this kind of post, longer than any the app writes';
      x.line = LONG; x.by = 'by Maximiliana-Alexandrina Wolfeschlegelsteinhausen';
      x.body = 'Weight 1,234,567.8 lb · Waist −123.4 in · Left arm +123.4 in · Right arm +123.4 in · and more';
      x.streak = '1,234,567-day streak'; x.sub = `${NAME}, ${NAME}`;
      if (x.stats) x.stats = x.stats.map((s) => ({ value: '1,234,567', unit: 'minutes', label: 'A long label here' }));
      if (x.rows) x.rows = Array.from({ length: 20 }, (_, i) => ({ name: `${i + 1}. ${NAME}`, detail: '12, 10, 8, 8, 6… reps each side · 1,112.5 lb' }));
      if (x.hero) x.hero = '1,234';
      if (x.before) { x.before.label = `Before · ${NAME}`; x.after.label = `After · ${NAME}`; }
      return x;
    };
    const base = {
      workout: (o) => G.posts.workout(S, null, o), week: (o) => G.posts.week(S, G.posts.weekDay(S, day), o),
      milestone: (o) => G.posts.milestone(S, null, o), photos: (o) => G.posts.photos(S, front[0], front[front.length - 1], o),
      route: (o) => G.posts.route(S, G.activity.get(S, 'post-walk'), o),
    };
    const out = [];
    for (const [layout, make] of Object.entries(base)) {
      const variants = { plain: make({}), full: make(all), stretched: stretch(make(all)) };
      // A milestone of each kind.
      if (layout === 'milestone') for (const kind of ['level', 'weight']) variants[kind] = G.posts.milestone(S, { day, kind, text: kind === 'level' ? 'Push-ups: level 4 of 9' : 'Heavier: 25 lb goblet squat', title: 'Chest, arms and abs' }, {});
      for (const [variant, m] of Object.entries(variants)) for (const shape of ['square', 'story']) for (const theme of ['light', 'dark']) {
        const cv = await G.postCard.draw(m, { shape, theme, pics });
        const px = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
        const tones = new Set();
        for (let i = 0; i < px.length; i += 4 * 1009) tones.add(`${px[i] >> 4},${px[i + 1] >> 4},${px[i + 2] >> 4}`);
        const name = (cv.ghBoxes.find((b) => b.text === 'Gradient Health') || null);
        out.push({ layout, variant, shape, theme, w: cv.width, h: cv.height, boxes: cv.ghBoxes, tones: tones.size, corner: (px[0] + px[1] + px[2]) / 3, foot: name ? name.y : null, rows: (m.rows || []).length, png: shots ? cv.toDataURL('image/png').split(',')[1] : null });
      }
    }
    return out;
  }, !!SHOTS);
  const size = { square: [1080, 1080], story: [1080, 1920] };
  check(`${made.length} pictures: five layouts, plain, with everything on and stretched, square and story, light and dark`, made.length === (3 * 5 + 2) * 4 && ['workout', 'week', 'milestone', 'photos', 'route'].every((l) => made.some((x) => x.layout === l)), made.length);
  check('each exactly its shape\'s size: 1080 x 1080 or 1080 x 1920', made.every((x) => x.w === size[x.shape][0] && x.h === size[x.shape][1]), made.filter((x) => x.w !== size[x.shape][0] || x.h !== size[x.shape][1]).map((x) => `${x.layout} ${x.shape} ${x.w}x${x.h}`));
  check('each drawn in its look: light on a pale ground, dark on a dark one, and not blank', made.every((x) => x.tones > 12 && (x.theme === 'light' ? x.corner > 180 : x.corner < 70)), made.filter((x) => !(x.tones > 12 && (x.theme === 'light' ? x.corner > 180 : x.corner < 70))).map((x) => `${x.layout} ${x.variant} ${x.shape} ${x.theme}: ${x.tones} tones, ${Math.round(x.corner)}`));
  const over = [];
  for (const x of made) for (const bad of fits(x)) over.push(`${x.layout} ${x.variant} ${x.shape}: ${bad}`);
  check('no word is wider than the room it was given, or off the picture, in any of them', over.length === 0, over.slice(0, 8));
  // No two words on top of each other, and nothing over the app's name at the foot.
  const clash = [];
  for (const x of made) {
    const b = x.boxes;
    for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) {
      const ox = Math.min(b[i].x + b[i].w, b[j].x + b[j].w) - Math.max(b[i].x, b[j].x), oy = Math.min(b[i].y + b[i].h, b[j].y + b[j].h) - Math.max(b[i].y, b[j].y);
      if (ox > 2 && oy > Math.min(b[i].h, b[j].h) * 0.3) clash.push(`${x.layout} ${x.variant} ${x.shape}: "${b[i].text}" over "${b[j].text}"`);
    }
    if (x.foot == null) clash.push(`${x.layout} ${x.variant} ${x.shape}: no app name`);
    else for (const w of b) if (w.text !== 'Gradient Health' && !/^by /.test(w.text) && w.y + w.h > x.foot - 6) clash.push(`${x.layout} ${x.variant} ${x.shape}: "${w.text}" reaches the foot`);
  }
  check('no two words overlap, and nothing reaches the app\'s name at the foot', clash.length === 0, clash.slice(0, 8));
  const stretched = made.filter((x) => x.variant === 'stretched');
  check('what doesn\'t fit is made smaller, then cut with an ellipsis', stretched.every((x) => x.boxes.some((b) => b.cut && /…$/.test(b.text))) && made.filter((x) => x.variant === 'plain').every((x) => !x.boxes.some((b) => b.cut)), made.filter((x) => x.variant === 'plain' && x.boxes.some((b) => b.cut)).map((x) => `${x.layout} ${x.shape}: ${x.boxes.filter((b) => b.cut).map((b) => b.text).join(' / ')}`));
  check('a number is never cut short: it gets smaller instead', stretched.filter((x) => x.layout === 'workout' || x.layout === 'week').every((x) => x.boxes.filter((b) => b.text === '1,234,567' && !b.cut).length === 3), stretched.filter((x) => x.layout === 'workout').map((x) => x.boxes.filter((b) => /^1,2/.test(b.text)).map((b) => b.text)));
  const lists = stretched.filter((x) => x.layout === 'workout');
  const shownRows = (x) => x.boxes.filter((b) => /^\d+\. /.test(b.text)).length;
  check('twenty exercises: the ones there\'s room for, then "+N more" for the rest', lists.length === 4 && lists.every((x) => { const n = shownRows(x); const more = x.boxes.find((b) => /^\+\d+ more$/.test(b.text)); return n >= 1 && n < 20 && more && Number(more.text.match(/\d+/)[0]) === 20 - n; }), lists.map((x) => `${x.shape}: ${shownRows(x)} rows, ${(x.boxes.find((b) => /more$/.test(b.text)) || {}).text}`));
  check('a story has room for more of them than a square', shownRows(lists.find((x) => x.shape === 'story')) > shownRows(lists.find((x) => x.shape === 'square')));
  const plainW = made.find((x) => x.layout === 'workout' && x.variant === 'plain' && x.shape === 'story');
  check('a workout that fits shows every exercise, with nothing more to say', plainW.boxes.filter((b) => /×|reps|\d s$/.test(b.text)).length === plainW.rows && !plainW.boxes.some((b) => /more$/.test(b.text)), plainW.rows);
  if (SHOTS) for (const x of made) writeFileSync(join(SHOTS, `post-${x.layout}-${x.variant}-${x.shape}-${x.theme}.png`), Buffer.from(x.png, 'base64'));
}
await ctx2.close();

/* ------------------------------------------------------------------ a plain browser */
section('In a browser, without the app: a database of their own');
{
  const { ctx: c3, page: p3 } = await open({ app: false });
  const kind = await p3.evaluate(async () => { await window.GH.lazy('photos'); return window.GH.photos.kind(); });
  await p3.evaluate(async (t) => {
    const P = window.GH.photos;
    const blob = (cv, w, h) => new Promise((ok) => { const o = document.createElement('canvas'); o.width = w; o.height = h; o.getContext('2d').drawImage(cv, 0, 0, w, h); o.toBlob(ok, 'image/jpeg', 0.86); });
    for (const [i, d] of [t - 7, t].entries()) { const cv = window.__person('front', i); await P.add({ day: d, pose: 'front', full: await blob(cv, 1080, 1440), thumb: await blob(cv, 240, 320) }); }
    window.GH.store.flush();
  }, today);
  await p3.reload();
  await p3.waitForSelector('#screen[data-view="today"] .session');
  const back = await p3.evaluate(async () => { await window.GH.lazy('photos'); const l = await window.GH.photos.list(); const b = await window.GH.photos.blob(l[0].id, false); const dbs = indexedDB.databases ? (await indexedDB.databases()).map((d) => d.name) : ['gh-photos']; let ls = ''; for (let i = 0; i < localStorage.length; i++) ls += localStorage.key(i) + localStorage.getItem(localStorage.key(i)); return { n: l.length, bytes: b && b.size, type: b && b.type, dbs, inLs: l.some((m) => ls.includes(m.id)) || /\/9j\/|data:image\/jpeg/.test(ls) }; });
  check('photos are kept in a database of this site\'s own, and are there after a reload', kind === 'browser' && back.n === 2 && back.bytes > 5000 && back.type === 'image/jpeg' && back.dbs.includes('gh-photos'), back);
  check('never in localStorage, where the state is in a browser', back.inLs === false);
  await p3.evaluate(() => window.GH.ui.open('photos'));
  await p3.waitForFunction(() => document.querySelectorAll('#screen .ph-cell').length === 2 && [...document.querySelectorAll('#screen .ph-cell img')].every((i) => i.naturalWidth > 0));
  const page3 = await p3.evaluate(() => ({ remind: !!document.querySelector('#screen [data-on="phRemind"]'), cells: document.querySelectorAll('#screen .ph-cell').length }));
  check('the page shows them; with nothing to post reminders, it offers none', page3.cells === 2 && !page3.remind, page3);
  // Save in a browser is a download.
  await p3.click('#screen .ph-cell >> nth=0');
  await p3.waitForSelector('dialog.ph-sheet[open] [data-act="phSaveCopy"]');
  await p3.waitForTimeout(600);
  const [dl] = await Promise.all([p3.waitForEvent('download', { timeout: 20000 }).catch(() => null), p3.click('dialog.ph-sheet [data-act="phSaveCopy"]')]);
  check('Save a copy downloads the photo', !!dl && /^gradient-health-front-\d{4}-\d{2}-\d{2}\.jpg$/.test(dl.suggestedFilename()), dl && dl.suggestedFilename());
  await p3.evaluate(() => { window.GH.ui.closeSheets(); window.GH.store.clear(); });
  await p3.waitForTimeout(800);
  await p3.reload();
  await p3.waitForSelector('.onboard:not([hidden])');
  const gone = await p3.evaluate(async () => { await window.GH.lazy('photos'); return (await window.GH.photos.list()).length; });
  check('Reset everything deletes them there too', gone === 0, gone);
  await c3.close();
}

section('No errors');
check('nothing was logged as an error', errors.length === 0, errors.slice(0, 5));

await browser.close();
await server.close();
done();
