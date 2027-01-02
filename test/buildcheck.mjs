// The built page (dist/gradient-health.html, so run `npm run build` first): its size budget, that
// it's all ASCII, that every inline script compiles and every style sheet parses, that the content
// security policy lists exactly the inline scripts' hashes, that the parts loaded on demand are
// there (the Anthropic SDK among them, and not in the page), and that Refract is the vendored
// release, unmodified.
// Usage: node test/buildcheck.mjs
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import vm from 'node:vm';
import { transform } from 'esbuild';
import { root, check, section, done } from './lib.mjs';
import { APP_SCRIPTS, APP_CHUNKS, LAZY, asciiRegexps, figureId } from '../scripts/build.mjs';

// The page was 2,551,794 bytes before 1.6.0. The target was 1.6 MB; minifying and moving the
// Anthropic SDK to its own chunk brought it to 1,645,383 bytes (inline JS is most of it, and
// keepNames costs about 30 KB). 1.6.0's own features then add their code (the plan optimizer is
// about 80 KB), so while 1.6.0 is put together the budget is a ceiling that still catches an asset
// inlined by mistake. With the plan review, the motion and the new set-up merged, the page reached
// 2,012,805 bytes; the speed pass then moved set-up, the plan review, How it works and the share
// card into chunks of their own, and 1.6.0 shipped at 1,840,238 bytes, with a budget of that plus
// 5% (1,932,000) that held through 1.8.3 (1,930,412 bytes, with Refract 1.4 in). 1.8.4 adds the
// scroll diagnostics and the glass setting (11 KB) and ships at 1,941,415 bytes; the budget was that
// plus 2% (1,980,000), which held through 1.8.10 (1,975,240 bytes). 1.9.0 adds the 3D stills kept on
// the phone (src/ui/stills.js, about 5 KB), notifications' page part (about 10 KB: the hand-off to
// Android, Settings' rows and Today's card; the planner is a chunk of its own) and sealed badges (about
// 20 KB: the capsule, opening it in the reveal, and its CSS), which bring it to 2,015,732 bytes; the
// budget was that plus 1% (2,036,000). 1.10 adds Claude's model, thinking level and spending limits
// (src/spend.js, about 6 KB; Claude's page and its sheets are a chunk of their own), Improve for a
// plan of your own (about 5 KB), the 3D medals' page part (about 8 KB: the shelf, series and medal
// slots; the medals themselves are in the 3D chunk), toasts at the bottom and the quicker motion
// (about 6 KB) and its What's new, and ships at 2,060,195 bytes; the budget was that plus 1%
// (2,081,000), from 1.10.1's 2,053,038. 1.11 adds the saved chats and the chat's list of them (about
// 17 KB with their styles; the answers' Markdown and data cards are a chunk of their own), updates in
// the app (src/update.js and its CSS, about 17 KB: the check, Settings' rows, Today's cards and the
// update sheet), and the fades under sheets' headers and in the chat, the brand gradients and its
// What's new (about 9 KB), and ships at 2,096,798 bytes; the budget is that plus 1%. 1.12 moves the
// Food page and its sheets into a part of their own (the foodUi chunk, 33 KB), and adds Health's food
// section, meals by the clock, quicker tab taps and the sheets' sizes; it ships at 2,074,780 bytes,
// and the budget stays at 1.11's. 1.14 draws its own glyphs for the muscle groups, the warm-up's sun
// and its neighbours in colour with their gradients, and paces its toasts (about 10 KB), and the
// budget moves up by as much. 1.15 adds the personal plan engine at launch (weights judged for the
// person, the eating answer, the facts behind a plan: about 24 KB, after Why this plan moved into the
// setup and review parts), the plan code's styles and hooks and the motion's (about 3 KB) and the
// AI's safety checks (about 4 KB), and moves Build me a plan out of the page (about 16 KB less); it
// ships at 2,133,224 bytes and boots in 743 ms at 4x CPU, and the budget is 2,136,000. 1.16 drops
// the browser share page (5,003 bytes less) and adds parts of their own whose stand-ins, rows and
// privacy lines the page carries: the voice coach and lock-screen controls (the live chunk; 3,616
// bytes on the page), progress photos and posts (5,351), the widgets and the fixes (about 1,400);
// the workout player saying sides, counts and one cue in words and giving every one-sided move
// both sides (about 12,500; the how-to words load as a part of their own); and the other kinds of
// session at launch, as the calendar plans every week with them: src/kinds.js (about 46 KB), their
// 42 moves (about 24 KB) and their hooks in the engine, the screens and Tailor my plan (about 15 KB;
// their words and set-up's new screen are in the setup and review parts), and 1.16.0's What's new.
// It ships at 2,232,939. The kinds' moves posed for the 3D figure's review (a travelling backward
// walk, via steps for the heel digs, the march and the seated jacks, a true clam) add 2,204 bytes,
// and the other reviewed families' poses about 1,100. It ships at 2,236,274. Holding back what
// launch's first frame doesn't show until it's drawn, and the move library's quicker merge, add 511
// bytes, and the glass speed test's wait for a fling to stop 126 more: it ships at 2,236,911.
// 1.16.1's safety fixes add 3,812 bytes: no talk of losing weight to someone under 18 or lean (the
// rule, which the insights and the coach read at launch, and its answers), the lines both models are
// told about a crisis and health settings, and the hooks that read what's typed before a model is
// asked. What they read it with (src/safety.js, 22 KB) is a part of its own. Logging what was really
// done and how long it took (skips, walks stopped early, Finish now taken back) adds 5,126 more; and
// the plan's own safety rules, in the engine the calendar plans with at launch, 7,941: which weights
// are too heavy for a person, the moves that aren't for them yet, the weaker side and saved tests read
// again, and the order groups take turns in when a week is short.
// 1.17: live heart rate adds 3,200: half is the privacy policy's words, and the rest its places in the
// player, an activity and Plan, and the stand-ins for its part (src/hr.js and src/ui/hr.js, 27 KB,
// load only for someone with a watch or strap connected).
// 1.17's polish adds 4,562 more: one way to count and name every kind of session (src/tally.js, which
// Today and the capsule draw from), walks that start in the recorder and go on where they stopped, a
// new version fetched on Wi-Fi (and the privacy policy's words for it), the badge that's closest and
// the voice coach's one offer on a workout's finish. The old achievements and six unused actions are
// gone; a day from Progress's calendar, the week of food, the photos' lock and a route's post are in
// parts of their own.
// 1.17's sessions add 27,400: what a week holds and how it moves on (a knee bend and a pull every week,
// strength sessions with their own rests and lighter sets on the way up, strength as a circuit, a gym's
// own exercises, one dumbbell or a pair, easing back after a break), beside 1.16.1's rules, which the
// weeks before S.sessionsFrom still plan by. It's all in the engine the calendar plans today with, so
// it can't wait for a part of its own; the words behind it (src/kindswhy.js, science, set-up) are in
// theirs. The coach's answers moved out to a part that loads with the chat (coachQa), which took 22,600
// off. The Smith presses' bars going straight up and down took 300.
// The rendered clips add 2,000: what picks a clip, the live figure or the flat one for a box, and the
// pictures' way from a clip to a tile (src/ui/player.js, stills.js). Their player is a part of its own
// (figclip), and the clips are files beside the page.
// The corrected poses take 800: where the hands hold or rest on him, and two more for the slam, one on
// its way down and one on its way back up. The move library is what the engine plans and draws from.
// Steps that lift the foot and land it take 360: in the lunges and kneeling down the back foot has a pose
// where it has landed, before he goes down, and both knees have one more on the way.
const BUDGET = 2272460;

const file = join(root, 'dist/gradient-health.html');
if (!existsSync(file)) { console.error('No dist/gradient-health.html: run npm run build first.'); process.exit(1); }
const html = readFileSync(file, 'utf8');
const bytes = statSync(file).size;

section('Size');
check(`the page is ${bytes} bytes, within ${BUDGET}`, bytes <= BUDGET, `${bytes - BUDGET} bytes over`);

section('All ASCII');
// Any other character makes the browser decode the page into two-byte text and keep its scripts
// that way, which cost the first frame 50 to 90 ms at 4x CPU (see asciiRegexps in scripts/build.mjs).
const wide = [];
for (let i = 0; i < html.length && wide.length < 5; i++) {
  if (html.charCodeAt(i) > 0x7f) {
    const at = html.lastIndexOf('<script>/* ', i);
    wide.push(`${at >= 0 ? html.slice(at + 11, html.indexOf(' */', at)) : 'the page'}: ...${html.slice(Math.max(0, i - 30), i + 10)}... (write it as a \\u escape)`);
  }
}
check('the page is all ASCII', wide.length === 0, wide);
// The escaping of regular expressions, on cases a minifier's output can have: each function must give
// the same answers once escaped.
const RX = [
  [(s) => s.replace(/[’']/g, '-'), ['it’s', 'its']],
  [(s) => /\→/.test(s), ['a→b', 'ab']],
  [(s) => /[😀]/u.test(s), ['x😀', 'x\ud83d']],
  [(s) => /^😀+$/.test(s), ['😀😀', 'x']],
  [(s) => { let r = 0; if (s) /→/.test(s) && (r = 1); return r; }, ['→', 'x']],
  [(s) => `<${s.replace(/→/g, '>')}>`, ['a→b']],
  [(s) => s.replace(/['"`]→/g, ''), ['"→x', 'x']],
  [(s) => { let i = 4; const a = i++ / 2; return [a, /→/.test(s), i]; }, ['→']],
  [(s) => { const o = { return: 4 }; return [o.return / 2, /→/.test(s)]; }, ['→']],
  [(s) => [String.raw`→`.length, 6 / 2 / 3, /→/.test(s)], ['→']],
  [(s) => { for (const x of [1]) /→/g.test(s + x); return s.split(/[·•]/); }, ['a·b•c']],
];
const rxBad = [];
for (const [fn, inputs] of RX) {
  const src = `(${fn})`;
  const out = asciiRegexps(src);
  let same = false;
  try { const g = vm.runInNewContext(out); same = JSON.stringify(inputs.map(fn)) === JSON.stringify(inputs.map(g)); } catch (e) { same = false; }
  const left = out.replace(/String\.raw`[^`]*`/g, '');
  if (!same || /[^\x00-\x7f]/.test(left)) rxBad.push(out);
}
check('regular expressions are written in ASCII and match the same (tagged templates are left alone)', rxBad.length === 0, rxBad);

section('Scripts');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
check('only plain inline <script> tags (no src, type or nonce)', !/<script\s[^>]*>/i.test(html));
check('one script per app file, plus Refract and the version', scripts.length === APP_SCRIPTS.length + 2, `${scripts.length} vs ${APP_SCRIPTS.length + 2}`);
const named = APP_SCRIPTS.filter((p) => scripts.some((s) => s.startsWith(`/* ${p} */`)));
check('each app file is its own script, named in a comment at its top', named.length === APP_SCRIPTS.length, APP_SCRIPTS.filter((p) => !named.includes(p)));
const broken = [];
scripts.forEach((s, i) => { try { new vm.Script(s, { filename: `inline-${i}.js` }); } catch (e) { broken.push(`${(s.match(/^\/\* (\S+)/) || [])[1] || `#${i}`}: ${e.message}`); } });
check('every inline script compiles', broken.length === 0, broken);
check('none of them is cut short by a "</script" inside it', scripts.every((s) => !/<\/script/i.test(s)));
const appScripts = scripts.filter((s) => /^\/\* src\//.test(s));
check('minified, each in a wrapper of its own (MINIFY=0 is for debugging only)', appScripts.length === APP_SCRIPTS.length && appScripts.every((s) => /^\/\* \S+ \*\/\n\(\(\)=>\{/.test(s)), appScripts.filter((s) => !/^\/\* \S+ \*\/\n\(\(\)=>\{/.test(s)).map((s) => s.slice(0, 40)));

section('Style sheets');
const styles = [...html.matchAll(/<style>([\s\S]*?)<\/style>/g)].map((m) => m[1]);
const cssErrors = [];
for (const [i, css] of styles.entries()) {
  try { const r = await transform(css, { loader: 'css', logLevel: 'silent' }); if (r.warnings.length) cssErrors.push(`#${i}: ${r.warnings[0].text}`); } catch (e) { cssErrors.push(`#${i}: ${e.message.split('\n')[0]}`); }
}
check('three style sheets (tokens, Refract, the app), each of which parses', styles.length === 3 && cssErrors.length === 0, cssErrors.concat(styles.length !== 3 ? [`${styles.length} sheets`] : []));
check('the fonts are inline', /@font-face\{[^}]*url\(data:font\/woff2;base64,/.test(styles[0] || ''));

section('Content security policy');
const meta = /<meta http-equiv="Content-Security-Policy" content="([^"]+)">/.exec(html);
const csp = meta ? meta[1] : '';
const listed = new Set([...csp.matchAll(/'sha256-([^']+)'/g)].map((m) => m[1]));
const hashes = scripts.map((s) => createHash('sha256').update(s, 'utf8').digest('base64'));
check('there is a policy, without unsafe-inline or unsafe-eval for scripts', !!csp && /script-src 'self'/.test(csp) && !/script-src[^;]*'unsafe-(inline|eval)'/.test(csp), csp.slice(0, 120));
check('it lists the hash of every inline script', hashes.every((h) => listed.has(h)), hashes.filter((h) => !listed.has(h)).length);
check('and nothing else', listed.size === hashes.length, `${listed.size} hashes for ${hashes.length} scripts`);

section('Parts loaded on demand');
const missing = LAZY.filter((c) => c.entry && !existsSync(join(root, 'dist/lazy', `${c.name}.js`))).map((c) => c.name);
check('every chunk is in dist/lazy/', missing.length === 0, missing);
const claude = existsSync(join(root, 'dist/lazy/claude.js')) ? readFileSync(join(root, 'dist/lazy/claude.js'), 'utf8') : '';
check('the Anthropic SDK is in the claude chunk', /anthropic-dangerous-direct-browser-access/.test(claude) && /GH\.claude|\.claude=/.test(claude));
check('and not in the page', !/anthropic-dangerous-direct-browser-access/.test(html));

// The app's own parts (APP_CHUNKS: set-up, the plan review, How it works, the share card): each in
// dist/lazy/ as its scripts minified, which compiles, is all ASCII and sets its mark for GH.lazy; and
// none of that code is in the page any more (src/ui/lazy.js stands in for it there).
const inPage = APP_SCRIPTS.filter((p) => APP_CHUNKS.some((c) => c.scripts.includes(p)));
check('no script of an app part is also inline in the page', inPage.length === 0, inPage);
for (const c of APP_CHUNKS) {
  const f = join(root, 'dist/lazy', `${c.name}.js`);
  const text = existsSync(f) ? readFileSync(f, 'utf8') : '';
  let compiles = true;
  try { new vm.Script(text, { filename: `${c.name}.js` }); } catch (e) { compiles = false; }
  const mark = `(window.GH = window.GH || {})[${JSON.stringify(c.name)}]`;
  const ok = !!text && compiles && !/[^\x00-\x7f]/.test(text) && c.scripts.every((p) => text.includes(`/* ${p} */\n(()=>{`)) && text.includes(mark);
  check(`the ${c.name} part (${c.scripts.join(', ')}) is in dist/lazy/${c.name}.js, minified, all ASCII, and compiles`, ok, { exists: !!text, compiles });
  const bodies = text.split(/\n\/\* src\/\S+ \*\/\n/).map((s) => s.replace(/^\/\* src\/\S+ \*\/\n/, '').trim()).filter((s) => s.startsWith('(()=>{'));
  const kept = bodies.filter((b) => html.includes(b.slice(0, 2000)));
  check(`and none of its code is in the page`, bodies.length === c.scripts.length && kept.length === 0, `${kept.length} of ${bodies.length} still inline`);
}
// A part's own style sheet (styles on its APP_CHUNKS entry: files in src/styles/parts/, for classes
// nothing else uses) ships at the head of its chunk, which puts it in the page as it loads; the page
// itself doesn't carry it, so the launch never parses it.
for (const c of APP_CHUNKS.filter((x) => x.styles)) {
  const f = join(root, 'dist/lazy', `${c.name}.js`);
  const text = existsSync(f) ? readFileSync(f, 'utf8') : '';
  const sheet = (/^\(function \(d\) \{ var s = d\.createElement\('style'\); s\.setAttribute\('data-gh-part', "[\w-]+"\); s\.textContent = ("(?:[^"\\]|\\.)*"); d\.head\.appendChild\(s\); \}\)\(document\);\n/.exec(text) || [])[1];
  const css = sheet ? JSON.parse(sheet) : '';
  const classes = [...new Set(c.styles.flatMap((p) => [...readFileSync(join(root, p), 'utf8').matchAll(/^\.([a-z][\w-]*)/gm)].map((m) => m[1])))];
  let parses = !!css;
  try { if (css) parses = (await transform(css, { loader: 'css', logLevel: 'silent' })).warnings.length === 0; } catch (e) { parses = false; }
  check(`the ${c.name} part brings its own style sheet (${c.styles.join(', ')}), which parses`, parses && classes.length > 2 && classes.every((k) => css.includes(`.${k}`)), { sheet: !!sheet, classes: classes.filter((k) => !css.includes(`.${k}`)) });
  check('and the page doesn\'t carry it', !!css && !html.includes(css.slice(0, 300)) && c.styles.every((p) => p.startsWith('src/styles/parts/')), c.styles);
}
check('the stand-ins for them are in the page (src/ui/lazy.js)', scripts.some((s) => s.startsWith('/* src/ui/lazy.js */')));
// Every action a button in the page's own code names (data-act, or a row's act) is there at launch:
// defined by inline code, or stood in for by src/ui/lazy.js until its part loads. An action that
// only exists in a part would do nothing until that part happened to load.
{
  const inline = APP_SCRIPTS.filter((p) => p.endsWith('.js') && !APP_CHUNKS.some((c) => c.scripts.includes(p)));
  const named = new Map(), defined = new Set();
  for (const p of inline) {
    const src = readFileSync(join(root, p), 'utf8');
    for (const m of src.matchAll(/data-act=\\?"([A-Za-z_]\w*)\\?"|\bact: '([A-Za-z_]\w*)'/g)) { const a = m[1] || m[2]; if (!named.has(a)) named.set(a, p); }
    for (const m of src.matchAll(/\bact\.([A-Za-z_]\w*)\s*=(?!=)|stand\(U\.act, '(\w+)'/g)) defined.add(m[1] || m[2]);
  }
  const none = [...named].filter(([a]) => !defined.has(a)).map(([a, p]) => `${a} (${p})`);
  check(`every action the page's buttons name is there at launch (${named.size} actions)`, named.size > 100 && none.length === 0, none);
}

section('The 3D figure\'s id');
// GH.FIGURE (figureId in scripts/build.mjs): the 3D stills kept on the phone are drawn again when it
// changes, so it changes with the code that draws the figure, and not with a comment, a function of
// its own nothing calls, or a module bundled into the same chunk (the medals); the moves' data isn't
// in it (each still is kept under what its own move is drawn from, src/ui/stills.js).
{
  const id = await figureId();
  const shipped = (html.match(/window\.GH\.FIGURE = "([0-9a-f]+)"/) || [])[1];
  check('the page carries it', shipped === id, { shipped, id });
  const src = (p) => readFileSync(join(root, p), 'utf8');
  const changed = (file, fn) => figureId((p) => (p === file ? fn(src(p)) : src(p)));
  check('a comment in the figure or the pose engine leaves it as it is', await changed('src/engine/figure3d.js', (s) => `${s}\n// A note.\n`) === id && await changed('src/engine/pose.js', (s) => `/* A note. */\n${s}`) === id);
  check('so does a function of the figure\'s that nothing calls (another module in its chunk may)', await changed('src/engine/figure3d.js', (s) => `${s}\nexport function medalLight() { return 42; }\n`) === id);
  check('a change to how it draws changes it', await changed('src/engine/figure3d.js', (s) => s.replace("sand: '#d9a982'", "sand: '#d9a983'")) !== id && await changed('src/engine/pose.js', (s) => s.replace('torso: 50,', 'torso: 51,')) !== id);
  const fig = LAZY.find((c) => c.name === 'figure3d'), entry = fig.entry;
  fig.entry = 'src/engine/medals.js'; // (a chunk of the figure and the medals: never built here)
  const other = await figureId();
  fig.entry = entry;
  check('the 3D chunk bundling another module with the figure leaves it as it is', other === id, other);
  check('so does a move\'s cue reworded', await changed('src/data/moves.js', (s) => s.replace("'Elbows pinned to your sides.'", "'Keep your elbows in.'")) === id);
}

section('Refract, as vendored');
// vendor/refract holds Refract 1.4.0 exactly as its design system ships it (SOURCE.md): minified, so
// the app no longer patches it. Its files' hashes are written in SOURCE.md, so an edited or swapped
// file shows up here.
const source = readFileSync(join(root, 'vendor/refract/SOURCE.md'), 'utf8');
const hashed = [...source.matchAll(/^\| ([\w.]+) \| ([0-9a-f]{64}) \|$/gm)].map((m) => [m[1], m[2]]);
const changed = hashed.filter(([f, h]) => createHash('sha256').update(readFileSync(join(root, 'vendor/refract', f))).digest('hex') !== h).map(([f]) => f);
check(`the vendored files match their hashes in SOURCE.md (${hashed.map(([f]) => f).join(', ')})`, hashed.length === 4 && changed.length === 0, changed);
const bundleJs = readFileSync(join(root, 'vendor/refract/bundle.js'), 'utf8');
check('it is Refract 1.4', /"1\.4\.\d+"/.test(bundleJs) && bundleJs.includes('liquidLens'));
check('the page ships the bundle as it is (not minified again)', html.includes(bundleJs.trim().slice(0, 400)));
// The demo landscapes' rules are dropped from the page (scripts/build.mjs pruneCss), and the app never
// uses them.
const pageCss = [...html.matchAll(/<style>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n');
check('no rule for Refract\'s demo landscapes (.rf-art, .rf-scene) ships', !/\.rf-(?:art|scene)(?![\w-])/.test(pageCss.replace(/:is\([^)]*\)/g, '')));
const appUses = [...APP_SCRIPTS, ...APP_CHUNKS.flatMap((c) => c.scripts)].filter((p) => /rf-(?:art|scene)\b/.test(readFileSync(join(root, p), 'utf8')));
check('the app uses none of them', appUses.length === 0, appUses);

done();
