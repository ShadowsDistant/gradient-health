// Builds the single self-contained app file: dist/gradient-health.html.
//
// - Generates Refract's tokens.css from vendor/refract/tokens.json (the design system ships
//   tokens as JSON only), with its fonts inlined as data URIs so the APK works offline.
// - Inlines Refract's bundle.css/bundle.js and the app's own CSS/JS into src/shell.html.
// - Minifies every inline script and style sheet on the way, written all in ASCII (MINIFY=0 turns
//   that off, to debug with readable code). Names are kept (keepNames), so a function's .name is
//   what the source says. Refract's bundle arrives minified and ships as it is.
// - Bundles the parts that load on demand into dist/lazy/ with esbuild (see LAZY): the Claude
//   requests with the Anthropic SDK, the 3D figure, the on-device model runtime and more.
import { readFileSync, writeFileSync, mkdirSync, rmSync, copyFileSync, statSync, existsSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, transform } from 'esbuild';
import { createHash } from 'node:crypto';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');
export const MINIFY = process.env.MINIFY !== '0';

// One file at a time, so the page keeps one <script> per source file (an error names its file).
// The target is the lazy chunks' (Chrome 100): esbuild only rewrites syntax newer than that.
// Each script is wrapped in an IIFE of its own (format), because keepNames adds two helpers at the
// top: unwrapped, they'd be globals with minified names, and every script would overwrite the last
// one's. (Every app script is an IIFE already and declares no globals of its own.)
const MIN_JS = { loader: 'js', format: 'iife', minify: true, keepNames: true, target: 'chrome100', legalComments: 'none', charset: 'ascii', logLevel: 'silent' };
// Style sheets lose only whitespace and comments. Full minifying also rewrites values (160ms to
// .16s, 0.5 to .5), custom properties included, and scripts read those (Refract's durations and
// easings, the lens sizes): this way they read exactly what's written, for about 1 KB more.
const MIN_CSS = { loader: 'css', minifyWhitespace: true, target: 'chrome100', legalComments: 'none', charset: 'ascii', logLevel: 'silent' };
export async function minJs(code, file) {
  if (!MINIFY) return code;
  return asciiRegexps((await transform(code, Object.assign({ sourcefile: file }, MIN_JS))).code.trim());
}
export async function minCss(code, file) {
  if (!MINIFY) return code;
  return (await transform(code, Object.assign({ sourcefile: file }, MIN_CSS))).code.trim();
}
// The page is all ASCII (charset above). With even a few other characters, the browser decodes
// the page into two-byte text and keeps its scripts that way; all ASCII, the first frame came 50 to
// 90 ms sooner at 4x CPU (decoding the page alone went from 61 to 16 ms). esbuild escapes strings,
// templates and names, and leaves regular expression literals as written: asciiRegexps finds those
// and writes their other characters as \u escapes, which match the same text with or without the u
// flag. A tagged template's text can't be escaped (String.raw would see the escape), so it stays as
// it is, and so does a whole script whose tokens this doesn't follow: test/buildcheck.mjs names
// what's left.
const REGEX_AFTER = new Set(['return', 'typeof', 'instanceof', 'in', 'new', 'delete', 'void', 'throw', 'case', 'do', 'else']);
export function asciiRegexps(code) {
  if (!/[^\x00-\x7f]/.test(code)) return code;
  const n = code.length;
  let out = '', i = 0;
  // The token before: 'value' or 'word' (a / after it divides), one of REGEX_AFTER, or a punctuator.
  let prev = '';
  const parens = []; // per open (: whether it's an if/while/for/with condition (a regex may follow its ))
  const subs = []; // per open ${ in a template: the brace depth it opened at
  let depth = 0;
  while (i < n) {
    const c = code[i];
    let j = i + 1;
    if (c === '`' || (c === '}' && subs.length && subs[subs.length - 1] === depth)) {
      // Template text, to its end or the next ${.
      if (c === '}') subs.pop();
      while (j < n && code[j] !== '`' && !(code[j] === '$' && code[j + 1] === '{')) j += code[j] === '\\' ? 2 : 1;
      if (j >= n) return code;
      if (code[j] === '`') { j++; prev = 'value'; } else { j += 2; subs.push(depth); prev = '('; }
    } else if (c === '"' || c === "'") {
      while (j < n && code[j] !== c && code[j] !== '\n') j += code[j] === '\\' ? 2 : 1;
      if (code[j] !== c) return code;
      j++; prev = 'value';
    } else if (c === '/' && code[j] === '/') {
      j = code.indexOf('\n', i); if (j < 0) j = n;
    } else if (c === '/' && code[j] === '*') {
      j = code.indexOf('*/', i + 2); if (j < 0) return code; j += 2;
    } else if (c === '/' && !['value', 'word', ')', ']'].includes(prev)) {
      // A regular expression: to the closing / (not one in a [...] class), then its flags.
      let cls = false;
      for (; j < n && code[j] !== '\n'; j++) {
        if (code[j] === '\\') j++;
        else if (code[j] === '[') cls = true;
        else if (code[j] === ']') cls = false;
        else if (code[j] === '/' && !cls) break;
      }
      if (code[j] !== '/') return code;
      j++;
      while (j < n && /[a-z]/.test(code[j])) j++;
      // An escaped character (\\→, an identity escape) becomes just the \u escape.
      out += code.slice(i, j).replace(/(\\*)([^\x00-\x7f])/g, (m, bs, ch) => `${bs.slice(bs.length % 2)}\\u${ch.charCodeAt(0).toString(16).padStart(4, '0')}`);
      i = j; prev = 'value';
      continue;
    } else if (/[\w$\\]/.test(c)) {
      // A name, keyword or number (esbuild writes other letters in names as \u escapes).
      j = i;
      while (j < n && /[\w$\\]/.test(code[j])) j = code[j] !== '\\' ? j + 1 : code[j + 2] === '{' ? code.indexOf('}', j) + 1 : j + 6;
      const w = code.slice(i, j);
      prev = prev !== '.' && REGEX_AFTER.has(w) ? w : prev !== '.' && /^(if|while|for|with)$/.test(w) ? `cond:${w}` : 'word';
    } else if (/\s/.test(c)) {
      // Nothing changes.
    } else {
      if (c === '(') parens.push(prev.startsWith('cond:'));
      else if (c === ')') { if (!parens.length) return code; }
      else if (c === '{') depth++;
      else if (c === '}') { if (!depth) return code; depth--; }
      if ((c === '+' || c === '-') && code[j] === c) {
        j++; // ++ or --: after a value (a++) a / still divides
        if (prev !== 'value' && prev !== 'word' && prev !== ')' && prev !== ']') prev = c;
      } else prev = c === ')' ? (parens.pop() ? '(' : ')') : c;
    }
    out += code.slice(i, j);
    i = j;
  }
  return subs.length || depth || parens.length ? code : out;
}

// Refract's bundle arrives minified (vendor/refract/SOURCE.md), its manifest comment (@ds-bundle: the
// components it has) first: it ships as it is. Minifying it again only wraps it once more and adds
// keepNames' helpers (about 4 KB, for nothing).
async function refractJs() {
  return read('vendor/refract/bundle.js').trim();
}
// Refract's style sheet, without the rules for its demo landscapes (.rf-art, .rf-scene: six pictures
// as data URIs, about 49 KB the app never uses). A rule goes when every selector in its list names one
// of them outside :is() and the like, so a rule shared with other parts (:is(.rf-art, .rf-media) > x)
// stays, and an at-rule left empty goes too.
const DEMO_ART = /\.rf-(?:art|scene)(?![\w-])/;
export function pruneCss(css, drop = DEMO_ART) {
  let i = 0;
  const n = css.length;
  // Past a quoted string or a url(...) at i, which may hold braces or commas.
  const skipToken = () => {
    const c = css[i];
    if (c === '"' || c === '\'') {
      i++;
      while (i < n && css[i] !== c) i += css[i] === '\\' ? 2 : 1;
      i++;
      return true;
    }
    if (css.startsWith('url(', i)) {
      i += 4;
      while (i < n && /\s/.test(css[i])) i++;
      if (css[i] === '"' || css[i] === '\'') skipToken();
      while (i < n && css[i] !== ')') i++;
      i++;
      return true;
    }
    return false;
  };
  // The body of a block (after its {), up to and past its }.
  const skipBlock = () => {
    let depth = 1;
    while (i < n && depth) {
      if (skipToken()) continue;
      if (css[i] === '{') depth++;
      else if (css[i] === '}') depth--;
      i++;
    }
  };
  // A selector list split at its top-level commas.
  const selectors = (s) => {
    const out = [];
    let depth = 0, start = 0;
    for (let j = 0; j < s.length; j++) {
      if (s[j] === '(' || s[j] === '[') depth++;
      else if (s[j] === ')' || s[j] === ']') depth--;
      else if (s[j] === ',' && !depth) { out.push(s.slice(start, j)); start = j + 1; }
    }
    out.push(s.slice(start));
    return out;
  };
  // What a selector names outside its functional pseudo-classes.
  const outside = (s) => {
    let out = '', depth = 0;
    for (const c of s) {
      if (c === '(') depth++;
      else if (c === ')') depth--;
      else if (!depth) out += c;
    }
    return out;
  };
  const NESTING = /^@(media|layer|supports|container|scope|starting-style|document)\b/;
  function rules() {
    let out = '';
    while (i < n) {
      if (css[i] === '}') { i++; return out; }
      const start = i;
      while (i < n && css[i] !== '{' && css[i] !== ';' && css[i] !== '}') if (!skipToken()) i++;
      const prelude = css.slice(start, i);
      if (i >= n || css[i] === '}') { out += prelude; continue; }
      if (css[i] === ';') { out += `${prelude};`; i++; continue; }
      i++; // past {
      const head = prelude.trim();
      if (NESTING.test(head)) {
        const inner = rules();
        if (inner.trim()) out += `${prelude}{${inner}}`;
      } else if (head.startsWith('@')) {
        const from = i;
        skipBlock();
        out += `${prelude}{${css.slice(from, i - 1)}}`;
      } else {
        const from = i;
        skipBlock();
        const keep = selectors(prelude).filter((s) => !drop.test(outside(s)));
        if (keep.length) out += `${keep.join(',')}{${css.slice(from, i - 1)}}`;
      }
    }
    return out;
  }
  return rules();
}
// The app's styles: src/styles.css, then each file in src/styles/ in name order (one per area).
const appCss = () => [read('src/styles.css')].concat(existsSync(join(root, 'src/styles'))
  ? readdirSync(join(root, 'src/styles')).filter((f) => f.endsWith('.css')).sort().map((f) => `/* src/styles/${f} */\n${read(`src/styles/${f}`)}`)
  : []).join('\n');
const THEMES = ['light', 'dark', 'light-contrast', 'dark-contrast'];

export function tokensCss(tokens, { inlineFonts = true } = {}) {
  const out = [];
  if (inlineFonts) {
    for (const f of tokens.type.fonts) {
      const data = readFileSync(join(root, 'vendor/refract', f.file)).toString('base64');
      out.push(`@font-face{font-family:"${f.family}";src:url(data:font/woff2;base64,${data}) format("woff2");font-weight:${f.weight};font-style:${f.style};font-display:swap}`);
    }
  }
  const flat = [`--font-sans:${tokens.type.families.sans}`, `--font-mono:${tokens.type.families.mono}`];
  const themed = Object.fromEntries(THEMES.map((t) => [t, []]));
  const groups = ['color', 'spacing', 'radius', 'shadow', 'material', 'size', 'opacity', 'zIndex', 'duration', 'easing'];
  for (const g of groups) {
    for (const tok of tokens[g].tokens) {
      if (tok.value && typeof tok.value === 'object') {
        for (const t of THEMES) themed[t].push(`--${tok.name}:${tok.value[t]}`);
      } else {
        flat.push(`--${tok.name}:${tok.value}`);
      }
    }
  }
  out.push(`:root{${flat.join(';')}}`);
  const scheme = (t) => (t.startsWith('dark') ? 'dark' : 'light');
  out.push(`:root,[data-theme="light"]{color-scheme:light;${themed.light.join(';')}}`);
  for (const t of THEMES.slice(1)) out.push(`[data-theme="${t}"]{color-scheme:${scheme(t)};${themed[t].join(';')}}`);
  // Before Refract.theme.auto() runs, follow the OS so the first paint is right.
  out.push(`@media (prefers-color-scheme:dark){:root:not([data-theme]){color-scheme:dark;${themed.dark.join(';')}}}`);
  const kebab = (s) => s.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());
  for (const group of tokens.type.groups) {
    const family = `var(--font-${group.family})`;
    for (const s of group.styles) {
      const decl = [`font-family:${family}`];
      for (const [k, v] of Object.entries(s)) {
        if (['name', 'sample', 'usage'].includes(k)) continue;
        decl.push(`${kebab(k)}:${v}`);
      }
      out.push(`.${s.name}{${decl.join(';')}}`);
    }
  }
  return out.join('\n');
}

// A </script> inside inlined JS would end the script element early.
const safeJs = (js) => js.replace(/<\/script/gi, '<\\/script');
const safeCss = (css) => css.replace(/<\/style/gi, '<\\/style');

export const APP_SCRIPTS = [
  'src/data/brand.js',
  'src/data/privacy.js',
  'src/data/moves.js',
  'src/data/moves-access.js',
  'src/data/moves-kinds.js', // 1.16's moves for the other kinds of session (src/kinds.js)
  'src/data/changelog.js',
  'src/engine/pose.js',
  'src/brain.js',
  'src/access.js',
  'src/optimizer.js',
  'src/kinds.js', // 1.16's other kinds of session and the week predicted from set-up (the calendar plans with it)
  'src/tally.js', // what a session holds and how much of it is done, in words
  'src/planweek.js',
  'src/insights.js',
  'src/body.js',
  'src/health.js',
  'src/activity.js',
  'src/food.js',
  'src/achievements.js',
  'src/store.js',
  'src/platform.js',
  'src/foodnet.js',
  'src/coach.js',
  'src/chats.js', // the coach's conversations, kept on the phone (chat history)
  'src/customplan.js',
  'src/devicecoach.js',
  'src/spend.js', // Claude's model, thinking level and spending limits (the chunk asks it before each request)
  'src/ai.js', // the Claude coach's inline part; its requests are the lazy 'claude' chunk
  'src/ui/core.js',
  'src/ui/lazy.js', // stand-ins for the parts in APP_CHUNKS below
  'src/ui/controls.js',
  'src/ui/motion.js',
  'src/ui/sheet.js',
  'src/ui/hapticsui.js',
  'src/tracesum.js', // a WebView trace recording summed up, for the scroll diagnostics
  'src/ui/diag.js', // scroll diagnostics (Settings, About)
  'src/ui/charts.js',
  'src/ui/guide.js',
  'src/ui/answers.js', // set-up's answers as You, Plan and Settings list them
  'src/ui/player.js',
  'src/ui/stills.js', // the 3D figure's stills, kept on the phone
  'src/ui/today.js',
  'src/ui/plan.js',
  'src/ui/healthtab.js',
  'src/ui/metric.js',
  'src/ui/chat.js',
  'src/ui/customplan.js',
  'src/ui/food.js',
  'src/scanner.js',
  'src/ui/bodymap.js',
  'src/ui/progress.js',
  'src/ui/activity.js',
  'src/ui/actlive.js',
  'src/ui/moves.js',
  'src/ui/profile.js',
  'src/ui/you.js',
  'src/ui/badges.js',
  'src/ui/coachpage.js',
  'src/ui/settings.js',
  'src/ui/firstrun.js', // Before you start: health and privacy, once, before anything else
  'src/ui/notify.js', // notifications: the hand-off to Android, Settings' rows and Today's card
  'src/update.js', // updates from the GitHub release: the check, Settings' rows, Today's card, the sheet
];

// Parts of the app itself that the first screen doesn't need, each a chunk of its own in dist/lazy/:
// the files' scripts minified as the page's are, one after another, then GH[name] set (to what the
// part set there itself, or true) so GH.lazy(name) knows it's in. Their style sheets stay in the
// page (other screens share their classes), except a part's own sheet that nothing else uses
// (styles: files in src/styles/parts/, which the page doesn't inline): it comes with the part, which
// puts it in the page as it loads. src/ui/lazy.js has the small stand-ins that load a part the first
// time it's used, and warms the likely ones once the first frame is drawn.
export const APP_CHUNKS = [
  // Motion for particular moments (a picture travelling into its sheet, rings filling, the workout
  // player's set, rest and finish): nothing the first frame needs, and nothing of it plays at launch.
  { name: 'moments', scripts: ['src/ui/moments.js'] },
  // How to do each move: the walk-through a move gets the first time someone meets it in the workout
  // player, and the How to sheet's steps (its words for every move, then how they're drawn). Asked for
  // as the player or a move's sheet opens, and warmed after launch.
  { name: 'howto', scripts: ['src/data/howto.js', 'src/ui/howto.js'] },
  // Set-up: only someone who isn't set up yet, or who edits their answers, needs it.
  // (Why this plan's words, src/explain.js, come with it and with the review: either loads them.
  // So do 1.16's words for the other kinds of session, src/kindswhy.js, which the person's facts
  // load too.)
  { name: 'setup', scripts: ['src/explain.js', 'src/kindswhy.js', 'src/ui/onboarding.js'] },
  // The AI check of the plan, and Why this plan.
  { name: 'review', scripts: ['src/explain.js', 'src/kindswhy.js', 'src/coachwords.js', 'src/tailor.js', 'src/planreview.js', 'src/ui/review.js'] },
  // How it works: the rules behind the plan and their research.
  { name: 'science', scripts: ['src/data/science.js', 'src/ui/science.js'] },
  // A badge's share image, and the ready-made posts built on it (a workout, a week, a milestone, a
  // before and after): what each holds (src/posts.js), their drawings and the composer.
  { name: 'shareCard', scripts: ['src/ui/sharecard.js', 'src/posts.js', 'src/ui/posts.js'], styles: ['src/styles/parts/posts.css'] },
  // Progress photos: where they're kept (src/photos.js), their page, the camera and compare.
  { name: 'photos', scripts: ['src/photos.js', 'src/ui/photos.js'], styles: ['src/styles/parts/photos.css'] },
  // Claude's page and pickers: the model and thinking level, the spending limits and the usage, for
  // someone who added an API key.
  { name: 'claudeUi', scripts: ['src/ui/claudeset.js'] },
  // A day from Progress's calendar: what was done on it, in a sheet.
  { name: 'day', scripts: ['src/ui/day.js'] },
  // What notifications to send and when (GH.notify): planned as the app is left or opened, only for
  // someone who turned them on (src/ui/notify.js loads it).
  { name: 'notify', scripts: ['src/notify.js'] },
  // The coach's answers as cards: their Markdown and the data embeds drawn from the app's numbers,
  // loaded as the chat is about to open (src/ui/chat.js).
  // The built-in coach: what a question is about and its answer from the person's own numbers, the
  // changes it can offer as cards, the week in words, and Tailor my plan with its sheet. In as the chat is
  // about to open, or Tailor. (How words are read, src/coachwords.js, and Tailor's rules, src/tailor.js,
  // come with Build me a plan and the review too, which read a request the same way: whichever loads
  // first brings them. So does the week in words, src/coachweek.js, with who this is for a model.)
  { name: 'coachQa', scripts: ['src/coachwords.js', 'src/coachweek.js', 'src/tailor.js', 'src/coachacts.js', 'src/coachask.js', 'src/ui/tailor.js', 'src/ui/chatacts.js'] },
  { name: 'cards', scripts: ['src/ui/md.js', 'src/ui/embeds.js'] },
  // The Food page and food's sheets (adding, portions, starting, meal times): Today's card and
  // Health's food section are in the page (src/ui/food.js), which loads this ahead of time for
  // someone tracking calories.
  { name: 'foodUi', scripts: ['src/ui/foodpage.js'] },
  // Your plans' screens and sheets: the Plans page, a plan's page, the exercise picker, New plan,
  // sharing and Build me a plan. The Plan tab's banner, the move pictures and links to a shared plan
  // are in the page (src/ui/customplan.js), with the stand-ins that load this, or warm it after launch.
  // The plan code comes with it (its move numbers, then its reader and writer): GH.customPlan.decode()
  // loads this part before it reads one. Build me a plan's logic (src/planbuild.js) too, and what
  // sharing needs beyond the link itself (src/planshare.js: a plan out of a pasted or shared
  // message, and a newer version of a plan someone has), with the QR encoder the share sheet draws
  // a plan's code with (src/qr.js).
  { name: 'planUi', scripts: ['src/data/plancode-moves.js', 'src/plancode.js', 'src/planshare.js', 'src/coachwords.js', 'src/tailor.js', 'src/planbuild.js', 'src/qr.js', 'src/ui/planbuilder.js'] },
  // Who this is, for a model (GH.person): what the app knows about the person and what they do, in
  // words, for Claude's summary, the on-device coach's brief, the plan review and Build me a plan.
  // Each loads it before it writes a request (GH.ai.who), and it warms after launch.
  { name: 'person', scripts: ['src/kindswhy.js', 'src/coachweek.js', 'src/person.js'] },
  // What isn't a coaching question (GH.safety): an emergency, self-harm, signs of an eating disorder, and
  // the app's own answers to them. In before anything typed goes to a model (GH.coach.urgent), which is
  // never asked without it; it loads as the chat opens, and warms after launch.
  { name: 'safety', scripts: ['src/safety.js'] },
  // Home-screen widgets (GH.widget): what they show, worked out a moment after launch and after each
  // saved change, and handed to the Android app (src/ui/lazy.js loads it there, nowhere else).
  { name: 'widget', scripts: ['src/widget.js'] },
  // Their page in Settings (the look, adding one), when it's opened.
  { name: 'widgetUi', scripts: ['src/ui/widgets.js'] },
  // While you train: what the voice coach says and what the lock-screen notification shows, worked
  // out from the workout player's events (src/live.js), and the page's side of both with Settings'
  // page for them (src/ui/live.js). U.live in src/ui/core.js loads it at a workout's first event, for
  // someone who turned either on.
  { name: 'live', scripts: ['src/live.js', 'src/ui/live.js'] },
  // Live heart rate from a watch or a chest strap: what's made of its readings (src/hr.js), and the
  // number in the workout player and on an activity, a workout's graph and connecting one
  // (src/ui/hr.js). Loaded for someone with a device as a workout or an activity opens, by Settings'
  // While you train, and where a workout has a heart rate to show or to fetch (src/ui/lazy.js).
  { name: 'hr', scripts: ['src/hr.js', 'src/ui/hr.js'], styles: ['src/styles/parts/hr.css'] },
];

// Heavy parts that load only when they're used (the 3D figure, the on-device model runtime, the
// barcode reader). Each is bundled or copied into dist/lazy/, which the APK serves next to the page
// and GH.lazy(name) loads on demand. Entries: { name, entry?, assets?: [[from, to]] }.
export const LAZY = [
  // The Claude coach's requests and the Anthropic SDK (src/claude.js), loaded the first time someone
  // who allowed Claude asks it something. Its small inline part is src/ai.js.
  { name: 'claude', entry: 'src/claude.js' },
  // The barcode reader: a scan's focus, zoom, reading and hints (src/barcode.js), and ZXing in
  // WebAssembly in a worker of its own (src/barcode-worker.js, started from the app's origin), with
  // its .wasm next to it.
  { name: 'barcode', entry: 'src/barcode.js' },
  { name: 'barcode-worker', entry: 'src/barcode-worker.js', assets: [['node_modules/zxing-wasm/dist/reader/zxing_reader.wasm', 'zxing_reader.wasm']] },
  // On-device AI: llama.cpp compiled to WebAssembly (@wllama/wllama). v3 ships one wasm for every mode.
  { name: 'llm', entry: 'src/llm.js', assets: [['node_modules/@wllama/wllama/esm/wasm/wllama.wasm', 'wllama/wllama.wasm']] },
  // The built-in food list (USDA SR28), loaded the first time someone searches for a food.
  { name: 'foods', entry: 'src/data/foods.js' },
  // The rendered exercise clips' player and the stills cut from them (media/figure), loaded as a move is
  // about to show. Nothing uses it when the clips aren't there.
  { name: 'figclip', entry: 'src/engine/figclip.js' },
  // The live 3D exercise figure and the badges' 3D medals (three.js, once), loaded the first time either
  // is drawn.
  { name: 'figure3d', entry: 'src/engine/chunk3d.js' },
  // Activity maps (an activity's route, and following you as you record): MapLibre GL JS on
  // OpenFreeMap's tiles, loaded only when a map is about to show. Its web worker is a chunk of its
  // own, started from the app's origin.
  { name: 'actmap', entry: 'src/actmap.js' },
  { name: 'actmap-worker', entry: 'node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs' },
];

// An app chunk's file: its own style sheet if it has one (put in the page before its scripts run),
// its scripts (each minified, so each its own wrapper), then the mark GH.lazy waits for.
export async function appChunk(c) {
  const parts = await Promise.all(c.scripts.map((p) => minJs(read(p), p)));
  const key = JSON.stringify(c.name);
  const css = c.styles ? await minCss(c.styles.map((p) => `/* ${p} */\n${read(p)}`).join('\n'), c.styles[0]) : '';
  const sheet = css ? `(function (d) { var s = d.createElement('style'); s.setAttribute('data-gh-part', ${key}); s.textContent = ${JSON.stringify(css)}; d.head.appendChild(s); })(document);\n` : '';
  return `${sheet}${parts.map((code, i) => `/* ${c.scripts[i]} */\n${code}`).join('\n')}\n(window.GH = window.GH || {})[${key}] = window.GH[${key}] || true;\n`;
}

async function buildLazy(chunks) {
  const dir = join(root, 'dist/lazy');
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const sizes = [];
  APP_CHUNKS.forEach((c, i) => {
    writeFileSync(join(dir, `${c.name}.js`), chunks[i]);
    sizes.push(`${c.name}.js ${(chunks[i].length / 1024).toFixed(0)} KB`);
  });
  for (const c of LAZY) {
    if (c.entry) {
      const result = await build({
        entryPoints: [join(root, c.entry)], bundle: true, write: false, format: 'iife', platform: 'browser',
        target: ['chrome100'], minify: MINIFY, legalComments: 'eof', logLevel: 'silent',
      });
      writeFileSync(join(dir, `${c.name}.js`), result.outputFiles[0].text);
      sizes.push(`${c.name}.js ${(result.outputFiles[0].text.length / 1024).toFixed(0)} KB`);
    }
    for (const [from, to] of c.assets || []) {
      mkdirSync(dirname(join(dir, to)), { recursive: true });
      copyFileSync(join(root, from), join(dir, to));
      sizes.push(`${to} ${(statSync(join(dir, to)).size / 1024).toFixed(0)} KB`);
    }
  }
  return sizes;
}

// The page's content security policy allows exactly the inline scripts the build put in (by their
// SHA-256), not 'unsafe-inline': anything injected into the page later can't run.
function allowOnlyOurScripts(html) {
  const hashes = [];
  for (const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) hashes.push(`'sha256-${createHash('sha256').update(m[1], 'utf8').digest('base64')}'`);
  if (/<script\s[^>]*>(?!<\/script>)/.test(html)) throw new Error('build: inline scripts must be plain <script> tags so they can be hashed');
  const csp = "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'";
  if (!html.includes(csp)) throw new Error('build: the CSP in src/shell.html changed; update allowOnlyOurScripts');
  return html.replace(csp, `script-src 'self' 'wasm-unsafe-eval' ${hashes.join(' ')}`);
}

// An id of the 3D figure as it draws (GH.FIGURE). The 3D stills kept on the phone (src/ui/stills.js)
// are kept under it, so they're drawn again when the figure could look different, and only then. It
// hashes the code that draws the figure, minified, so a comment or a blank line doesn't count: the 3D
// chunk's figure (src/engine/figure3d.js with the parts of three.js it uses, bundled on its own, so
// another module the chunk bundles with it, such as the medals, leaves it as it is, and so does
// anything of its own nothing calls) and the pose engine it lifts its poses from. The moves' data
// isn't in it: each still is also kept under what its move is drawn from (its poses and steps, not
// its words), so a new move or a cue reworded keeps every still. src(path): a source file's text.
export async function figureId(src = read) {
  const own = { name: 'figure-src', setup(b) { b.onLoad({ filter: /src[\\/]engine[\\/]figure3d\.js$/ }, () => ({ contents: src('src/engine/figure3d.js'), loader: 'js' })); } };
  const fig = await build({
    stdin: { contents: "import './src/engine/figure3d.js';", resolveDir: root, sourcefile: 'figure-id.js' },
    bundle: true, write: false, format: 'iife', platform: 'browser', target: ['chrome100'], minify: true, legalComments: 'none', charset: 'ascii', logLevel: 'silent', plugins: [own],
  });
  const pose = await transform(src('src/engine/pose.js'), { loader: 'js', minify: true, target: 'chrome100', legalComments: 'none', charset: 'ascii', logLevel: 'silent' });
  return createHash('sha256').update(fig.outputFiles[0].text).update('\n').update(pose.code).digest('hex').slice(0, 8);
}

// The rendered exercise clips (media/figure, or another folder: GH_MEDIA=<dir>), put next to the page in
// dist/media/figure. Returns what they're known by (their manifest's id: GH.CLIPS), or '' when there are
// none, and then the app draws every figure itself, as it does a move that has no clip.
const MEDIA = process.env.GH_MEDIA || 'media/figure';
export function buildMedia(from = MEDIA) {
  const dir = resolve(root, from), to = join(root, 'dist/media/figure');
  rmSync(join(root, 'dist/media'), { recursive: true, force: true });
  if (!existsSync(join(dir, 'manifest.json'))) return '';
  const m = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')), clips = Object.values(m.clips);
  mkdirSync(to, { recursive: true });
  for (const f of ['manifest.json', ...clips.flatMap((c) => [c.c, c.r, c.p])]) copyFileSync(join(dir, f), join(to, f));
  console.log(`dist/media/figure  ${clips.length} clips and their stills, ${(m.bytes / 1e6).toFixed(1)} MB`);
  return m.id;
}

async function main() {
  const tokens = JSON.parse(read('vendor/refract/tokens.json'));
  const shell = read('src/shell.html');
  const version = JSON.parse(read('package.json')).version || '0.0.0';
  const appJs = await Promise.all(APP_SCRIPTS.map((p) => minJs(read(p), p)));
  const chunks = await Promise.all(APP_CHUNKS.map(appChunk));
  // The app's version, for Profile, What's new and the web build (the APK also reports its own), and
  // an id of this build's code (its chunks' too), for things kept across launches that a code change
  // should drop.
  const buildId = createHash('sha256').update(appJs.concat(chunks).join('\n')).digest('hex').slice(0, 12);
  // And an id of the 3D figure as it draws (figureId, above).
  const figure = await figureId();
  // And the rendered clips' (GH.CLIPS), if they're there.
  const media = buildMedia();
  const scripts = [`<script>(window.GH = window.GH || {}).VERSION = ${JSON.stringify(version)}; window.GH.BUILD = ${JSON.stringify(buildId)}; window.GH.FIGURE = ${JSON.stringify(figure)};${media ? ` window.GH.CLIPS = ${JSON.stringify(media)};` : ''}</script>`];
  APP_SCRIPTS.forEach((p, i) => scripts.push(`<script>/* ${p} */\n${safeJs(appJs[i])}</script>`));
  const [tokensMin, refractCss, appCssMin, refractMin] = await Promise.all([
    // The app's lowest layer, app-base, is named first so it sorts before Refract's (layers order by
    // first appearance): its defaults lose to anything Refract's or the app's other rules set.
    minCss(`@layer app-base;\n${tokensCss(tokens)}`, 'tokens.css'), minCss(pruneCss(read('vendor/refract/bundle.css')), 'vendor/refract/bundle.css'), minCss(appCss(), 'src/styles.css'), refractJs(),
  ]);
  let html = shell
    .replace('<!--@TOKENS-->', () => `<style>${safeCss(tokensMin)}</style>`)
    .replace('<!--@REFRACT_CSS-->', () => `<style>${safeCss(refractCss)}</style>`)
    .replace('<!--@APP_CSS-->', () => `<style>${safeCss(appCssMin)}</style>`)
    .replace('<!--@REFRACT_JS-->', () => `<script>${safeJs(refractMin)}</script>`)
    .replace('<!--@APP_JS-->', () => scripts.join('\n'));
  for (const marker of ['<!--@TOKENS-->', '<!--@REFRACT_CSS-->', '<!--@APP_CSS-->', '<!--@REFRACT_JS-->', '<!--@APP_JS-->']) {
    if (html.includes(marker)) throw new Error(`build: marker ${marker} was not replaced`);
  }
  // The scripts' hashes go into the CSP here, after minifying: they're of the exact text shipped.
  html = allowOnlyOurScripts(html);
  mkdirSync(join(root, 'dist'), { recursive: true });
  writeFileSync(join(root, 'dist/gradient-health.html'), html);
  const bytes = Buffer.byteLength(html, 'utf8');
  console.log(`dist/gradient-health.html  ${bytes} bytes (${(bytes / 1024).toFixed(0)} KB)${MINIFY ? '' : ', not minified (MINIFY=0)'}`);
  // The public privacy policy is generated from the same text the app shows.
  globalThis.GH = globalThis.GH || {};
  new Function(read('src/data/privacy.js'))();
  writeFileSync(join(root, 'docs/PRIVACY.md'), globalThis.GH.PRIVACY.markdown());
  const lazy = await buildLazy(chunks);
  if (lazy.length) console.log(`dist/lazy/  ${lazy.join(', ')}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
