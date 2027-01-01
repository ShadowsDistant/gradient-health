// Shared test helpers: load the app's plain scripts into this process and a tiny checklist.
import { createRequire } from 'node:module';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);

export function load(...files) {
  for (const f of files) {
    // How a request's words are read (src/coachwords.js) goes with Tailor and the coach's answers.
    if (f === 'src/tailor.js' || f === 'src/coach.js') require(join(root, 'src/coachwords.js'));
    require(join(root, f));
    // The plan engine's optimizer goes with the brain, so tests that load brain.js get both.
    // (With Why this plan's words, src/explain.js, which the app loads with set-up and the review.)
    // (And 1.16's other kinds of session, src/kinds.js, and how a session is counted and named,
    // src/tally.js, which the page loads with the brain.)
    if (f === 'src/brain.js') { require(join(root, 'src/optimizer.js')); require(join(root, 'src/explain.js')); require(join(root, 'src/kinds.js')); require(join(root, 'src/tally.js')); }
    // And the plan code (its move numbers, then its reader and writer) with the plans: in the app
    // it's in the plan builder's part, which decode() waits for. What sharing needs beyond the link
    // (src/planshare.js) is in that part too.
    if (f === 'src/customplan.js') { require(join(root, 'src/data/plancode-moves.js')); require(join(root, 'src/plancode.js')); require(join(root, 'src/planshare.js')); }
    // The coach's answers, its actions and the week in words (src/coachask.js, src/coachacts.js,
    // src/coachweek.js) go with the coach: in the app they load with the chat.
    if (f === 'src/coach.js') for (const x of ['src/coachwords.js', 'src/tailor.js', 'src/coachweek.js', 'src/coachacts.js', 'src/coachask.js']) require(join(root, x));
    if (f === 'src/person.js') require(join(root, 'src/coachweek.js'));
    // What's an emergency (src/safety.js) goes with the coach, as in the page.
    if (f === 'src/coach.js' || f === 'src/ai.js' || f === 'src/devicecoach.js') require(join(root, 'src/safety.js'));
    // 1.16's moves for the other kinds of session come with the library, as in the page.
    if (f === 'src/data/moves-access.js') require(join(root, 'src/data/moves-kinds.js'));
  }
  return globalThis.GH;
}

// A state as it was made before 1.17's sessions (S.sessionsFrom, src/brain.js from17): its ladders
// started, and its weeks planned and moved on, as 1.16.1 had them. Until `from` (never, if not given).
export function before17(B, profile, baseline, day, from) {
  const S = B.newState(Object.assign({}, profile, { plan16: true }), baseline, day);
  delete S.profile.plan16;
  S.sessionsFrom = from != null ? from : B.weekStart(day) + 7000;
  return S;
}

let failures = 0;
let passes = 0;
export function check(name, ok, detail) {
  if (ok) { passes++; console.log(`  ✓ ${name}`); }
  else { failures++; console.log(`  ✗ ${name}${detail != null ? `\n      ${typeof detail === 'string' ? detail : JSON.stringify(detail)}` : ''}`); }
  return ok;
}
export function section(title) { console.log(`\n${title}`); }
export function done() {
  console.log(`\n${passes} passed, ${failures} failed`);
  if (failures) process.exit(1);
}

// Serves dist/ over http on a free port, like the app's asset host (file:// can't fetch .wasm), with
// Range requests (the on-device model is read in slices). extra maps more paths to files on disk.
// The rendered clips are left out of the page it serves, whether the build has them or not, so what a
// suite sees doesn't depend on them: every figure is the live one. clips: a folder of them to put in, or
// true for the build's own (test/ui-figclip.mjs, scripts/screenshots.mjs). GH_CLIPS=1: the same, for a suite.
export async function serveDist(extra = {}, { clips } = {}) {
  const { createServer } = await import('node:http');
  const { createHash } = await import('node:crypto');
  const { statSync, createReadStream, existsSync, readFileSync, readdirSync } = await import('node:fs');
  const { extname, normalize, sep } = await import('node:path');
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.mp4': 'video/mp4' };
  // (GH_DIST: another copy of the build to serve, so a suite can run on while the build is made again.)
  const base = process.env.GH_DIST || join(root, 'dist');
  const own = clips === true || (!!process.env.GH_CLIPS && !clips);
  if (own) clips = null;
  const id = clips ? JSON.parse(readFileSync(join(clips, 'manifest.json'), 'utf8')).id : '';
  if (clips) extra = Object.assign(Object.fromEntries(readdirSync(clips).map((f) => [`/media/figure/${f}`, join(clips, f)])), extra);
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if ((path === '/' || path === '/gradient-health.html') && !extra[path] && !own) {
      let page = readFileSync(join(base, 'gradient-health.html'), 'utf8');
      // (The script that names them, and its hash in the page's security policy.)
      const was = /<script>(\(window\.GH = [^<]*window\.GH\.FIGURE = "\w+";)([^<]*)<\/script>/.exec(page), sha = (x) => createHash('sha256').update(x).digest('base64');
      if (was) { const now = was[1] + (id ? ` window.GH.CLIPS = "${id}";` : ''); page = page.replace(was[0], () => `<script>${now}</script>`).replace(sha(was[1] + was[2]), () => sha(now)); }
      res.writeHead(200, { 'content-type': 'text/html', 'content-length': Buffer.byteLength(page), 'cache-control': 'no-store' }); res.end(page);
      return;
    }
    const file = extra[path] || join(base, normalize(path === '/' ? 'gradient-health.html' : path).replace(/^[/\\]+/, ''));
    if (!extra[path] && !file.startsWith(base + sep)) { res.writeHead(403); res.end(); return; }
    if (!existsSync(file) || !statSync(file).isFile()) { res.writeHead(404); res.end(); return; }
    const size = statSync(file).size;
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    let start = 0, end = size - 1, status = 200;
    if (m && (m[1] || m[2])) {
      if (m[1]) { start = Number(m[1]); end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1; } else start = Math.max(0, size - Number(m[2]));
      if (start >= size || start > end) { res.writeHead(416, { 'content-range': `bytes */${size}` }); res.end(); return; }
      status = 206;
    }
    const headers = { 'content-type': types[extname(file)] || 'application/octet-stream', 'content-length': end - start + 1, 'accept-ranges': 'bytes', 'cache-control': 'no-store' };
    if (status === 206) headers['content-range'] = `bytes ${start}-${end}/${size}`;
    res.writeHead(status, headers);
    if (req.method === 'HEAD') { res.end(); return; }
    createReadStream(file, { start, end }).pipe(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${server.address().port}/gradient-health.html`, close: () => new Promise((r) => server.close(r)) };
}
