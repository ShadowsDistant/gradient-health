/* Tailor my plan: someone says what they want ("more legs", "my knee hurts", "20-minute workouts",
 * "no jumping", "I got 25 lb dumbbells", "Monday, Wednesday and Saturday") and the coach turns it into
 * a few plain changes to look over before anything changes. The rules below understand most requests
 * on their own; the on-device model (held to a JSON grammar) or Claude read the words the rules didn't
 * use (left). Changes go through the same levers as the questionnaire (brain.reprogram), are listed in
 * the Coach timeline, and can be undone. The chat's changes to a plan go through it too
 * (src/coachacts.js).
 *
 * A proposal: { focus: [groups], muscles: [muscles], goals: [goal ids], minutes, days, weekdays: [0-6],
 * today: { minutes, easier } (today alone, never the plan), avoid_joints: [joints], avoid_moves: [move
 * ids], no_jumping, gentle, harder, add_equipment: [kit], weights: { db, kb } (new ones, in their
 * units), likes, breath, blocker, sure (set-up's "How you like to train"), note }. Missing is "no
 * change". focus puts a group's goal first ("more legs"); muscles leans the plan toward single muscles
 * ("calves", "rear delts": profile.focus, up to 4 at a time). FIELDS, at the end, is the one list of
 * what a model may fill in: Claude's schema, the on-device grammar and both asks are made from it.
 *
 * A part of its own (the coach's, and the plan parts that read requests: scripts/build.mjs APP_CHUNKS).
 */
(function (G) {
  'use strict';
  const GH = G.GH || (G.GH = {});
  const B = () => GH.brain;
  const M = () => GH.moves;

  const GROUP_GOAL = { legs: 'legs', chest: 'chest', back: 'back', shoulders: 'shoulders', biceps: 'arms', triceps: 'arms', abs: 'abs' };
  const EXTRA_GOALS = ['fat', 'strength', 'endurance', 'mobility'];
  const GOAL_TEXT = { fat: 'Losing fat: more walking and short finishers', strength: 'Strength: heavier, lower-rep work', endurance: 'Endurance: more walking and conditioning', mobility: 'Mobility: more stretching after workouts' };
  const KIT = ['band', 'bar', 'ball', 'table', 'door', 'chair', 'wall', 'towel'];
  const KIT_NAME = { band: 'a resistance band', bar: 'a pull-up bar', ball: 'a medicine ball', table: 'a sturdy table', door: 'a door anchor', chair: 'a chair', wall: 'a wall', towel: 'a towel' };
  const JOINT_NAME = { knee: 'knees', shoulder: 'shoulders', back: 'back', wrist: 'wrists', elbow: 'elbows', hip: 'hips', ankle: 'ankles', neck: 'neck' };

  /* ---------------------------------------------------------------- understanding a request */
  const NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, ten: 10, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fortyfive: 45, 'forty five': 45, fifty: 50, sixty: 60 };
  const num = (w) => (/^\d+(\.\d+)?$/.test(w) ? Number(w) : NUM[w] || null);
  const JOINT_WORDS = { knee: 'knee', knees: 'knee', shoulder: 'shoulder', shoulders: 'shoulder', back: 'back', 'lower back': 'back', wrist: 'wrist', wrists: 'wrist', elbow: 'elbow', elbows: 'elbow', hip: 'hip', hips: 'hip', ankle: 'ankle', ankles: 'ankle', neck: 'neck' };
  const HURT = '(?:hurts?|hurting|pains?|painful|sore|injur(?:ed|y)|bad|aches?|aching|achy|tweak(?:ed)?|twinge|problems?|issues?|careful|weak|surgery|kill(?:s|ing) me|(?:acting|playing|flaring) up|messed up|busted|giving me trouble|swollen|tender|went out|sprained|strained|pulled|(?:feels?|feeling|felt|is|are)(?: a bit| a little| kind of| really| so)? (?:off|weird|funny|dodgy|clicky|clicking|unstable))';
  const JOINT_RE = '(knees?|shoulders?|lower back|back|wrists?|elbows?|hips?|ankles?|neck)';
  const GROUP_WORDS = [
    ['legs', /\b(legs?|thighs?|lower body|leg day)\b/],
    ['chest', /\b(chest|pecs?|pectorals?)\b/],
    // ("Getting back into it" isn't about the back.)
    ['back', /\b(?<!\b(?:get|getting|got|go|going|come|coming|came|am|be|ease|easing|bring|switch|change) )(back|posture|pull ?ups?)\b(?! (?:to|in|into|on|from|off|at|home|then|now)\b)/],
    ['shoulders', /\b(shoulders?|delts?|deltoids?)\b/],
    ['biceps', /\b(biceps?|arms?|guns)\b/],
    ['triceps', /\b(triceps?|arms?)\b/],
    ['abs', /\b(abs|core|stomach|belly|six.?pack|waist)\b/],
  ];
  // Single muscles, looked for before the groups (so "upper back" or "rear delts" isn't also the
  // whole back or shoulders).
  const MUSCLE_WORDS = [
    ['calves', /\b(calf|calves)\b/],
    ['hamstrings', /\b(hamstrings?|hammies)\b/],
    ['glutes', /\b(glutes?|butt|booty|bum)\b/],
    ['quads', /\b(quads?|quadriceps)\b/],
    ['rearDelts', /\b(rear delts?|back of (?:my )?shoulders?)\b/],
    ['sideDelts', /\b(side delts?|wider shoulders|shoulder width)\b/],
    ['obliques', /\b(obliques?|love handles)\b/],
    ['forearms', /\b(forearms?|grip)\b/],
    ['lats', /\b(lats?|wider back|v ?taper)\b/],
    ['upperBack', /\b(upper back|traps?)\b/],
    ['lowerBack', /\blower back\b/],
  ];
  const MORE = /\b(more|bigger|stronger|strengthen|grow|build|focus|work on|train|prioriti[sz]e|improve|extra|tone|toned|sculpt|want|larger|thicker|fuller)\b/;
  const WD_WORDS = [/\bmon(?:day)?s?\b/, /\btue(?:s|sday)?s?\b/, /\bwed(?:s|nesday)?s?\b/, /\bthu(?:r|rs|rsday)?s?\b/, /\bfri(?:day)?s?\b/, /\bsat(?:urday)?s?\b/, /\bsun(?:day)?s?\b/];
  const DAY_RE = '(?:mon(?:day)?s?|tue(?:s|sday)?s?|wed(?:s|nesday)?s?|thu(?:r|rs|rsday)?s?|fri(?:day)?s?|sat(?:urday)?s?|sun(?:day)?s?)';
  const wdOf = (w) => WD_WORDS.findIndex((re) => re.test(w));
  const TODAY = /\b(today|tonight|right now|this (?:morning|afternoon|evening)|just now|now)\b/;
  const ALWAYS = /\b(always|from now on|every|each|usually|normally|workouts|sessions|a week|per week|these days|anymore|any more)\b/;
  const blank = () => ({ focus: [], muscles: [], goals: [], minutes: null, days: null, weekdays: null, today: null, avoid_joints: [], avoid_moves: [], no_jumping: null, gentle: null, harder: null, add_equipment: [], weights: null, likes: [], breath: null, blocker: null, sure: null, note: '' });
  // Words that say nothing about what to change, when what's left of a request is looked at.
  const SMALL = new Set(('a an the i me my mine you your we us it its is am are was be been do does did done doing can cant could would should will wont shall may might must have has had having get gets getting got gotten give gives make makes making made let want wants wanted need needs like likes love loves please thanks hi hey hello ok okay so but and or if then than too also just really very much many lot lots more most less fewer least some any all no not dont didnt doesnt isnt of in on at to for from with without by about into onto up down out off over as this that these those there here when what which who how why because since now today week weeks day days time times workout workouts session sessions exercise exercises plan training train trained work working please maybe kind sort bit little only still even again always ever never new good better best bad thing things stuff something anything everything think feel feeling know try trying use using'
    + ' coach app change changes changed switch add start put keep instead body own same other another way go going goes come back each every per one two three four five six next last').split(' '));

  // The request as the rules read it (src/coachwords.js: slang and slips put right).
  const clean = (text) => (GH.coachWords ? GH.coachWords.flat(GH.coachWords.fix(text)) : ` ${String(text || '').toLowerCase().replace(/[’'`]/g, '').replace(/[^a-z0-9.]+/g, ' ').trim()} `);

  // What the rules make of a request. Only what's clearly asked for is filled in. left: the words that
  // say something and no rule used (for a model to read), '' when there are none.
  function parse(text) {
    const marked = GH.coachWords ? GH.coachWords.fix(text) : clean(text);
    let t = marked.replace(/ \? /g, ' . ');
    const out = blank();
    const used = []; // [from, to] in t, whose letters never move: a matched part is blanked with "_"
    const mark = (m, at) => { used.push([at, at + m.length]); return m; };
    const hit = (re) => { const m = re.exec(t); if (m) mark(m[0], m.index); return m; };
    const any = (re) => { let ok = false; for (const m of t.matchAll(new RegExp(re.source, 'g'))) { mark(m[0], m.index); ok = true; } return ok; };
    const wipe = (re, fn) => { t = t.replace(re, (m, ...a) => { const r = fn(m, ...a); if (r === false) return m; const at = a.find((x) => typeof x === 'number'); mark(m, at); return m.replace(/[a-z0-9]/g, '_'); }); };

    // Joints first ("my back hurts" is about the back, not training it), then take them out.
    const hurt = new RegExp(`\\b${JOINT_RE}\\b[^.,]{0,40}?\\b${HURT}\\b|\\b${HURT}\\b[^.,]{0,30}?\\b(?:my |in my |on my )?${JOINT_RE}\\b|\\b(?:easy|gentle|careful) on (?:my )?${JOINT_RE}\\b`, 'g');
    wipe(hurt, (m, a, b, c) => {
      const j = JOINT_WORDS[a || b || c];
      // ("Bad" and "weak" need the joint to be theirs: "bad back", not "I want my weak back stronger".)
      if (!j || (/\bweak\b/.test(m) && /\b(stronger|bigger|train|build)\b/.test(t))) return false;
      if (!out.avoid_joints.includes(j)) out.avoid_joints.push(j);
      return true;
    });
    // Jumping and impact.
    if (hit(/\b(no|without|avoid|stop|skip|hate|scared of|afraid of|worried about|nervous about|cant do|less|fewer|quiet|quieter|downstairs|upstairs|neighbou?rs?|apartment)\b[^.,]{0,30}\b(jump\w*|plyo\w*|impact|hops?|hopping|noise|noisy)\b/)
      || hit(/\b(jump\w*|impact)\b[^.,]{0,20}\b(hurts?|kills?|too loud|annoys?)\b/) || hit(/\b(too loud|be quiet|keep it quiet|wake the baby)\b/)) { out.no_jumping = true; any(/\b(live )?(upstairs|downstairs|neighbou?rs?|apartment)\b/); }
    // Moves to leave out: "no burpees", "hate lunges", "skip the plank".
    const moves = M() ? Object.entries(M().MOVES) : [];
    for (const m of [...t.matchAll(/\b(?:no|no more|without|avoid|skip|hate|hating|drop|remove|ditch|not|cant do|cant stand|dont like|dont want|stop|get rid of|take out)\s+(?:the |doing |any |those |these )?([a-z]{4,}(?: [a-z]{2,})?(?: [a-z]{3,})?)/g)]) {
      const words = m[1].split(' ');
      for (let n = words.length; n >= 1; n--) {
        const w = words.slice(0, n).map((x) => x.replace(/s$/, '')).join(' ');
        if (/^(jump|impact|plyo|hop|day|week|minute|more|less|equipment|weight|leg|arm|back|time|rest|workout|session|interval|cardio|hiit|circuit|them|this|that|anymore)/.test(w)) break;
        const found = moves.filter(([, mv]) => mv.name && ` ${mv.name.toLowerCase().replace(/[-,]/g, ' ').replace(/\s+/g, ' ')}`.includes(` ${w}`));
        if (found.length && found.length <= 12) { mark(m[0], m.index); for (const [id] of found) if (!out.avoid_moves.includes(id)) out.avoid_moves.push(id); break; }
      }
    }
    // The weights they've got: "I got 25 lb dumbbells", "a 35 lb kettlebell", "15 and 25 lb dumbbells".
    wipe(/\b(\d{1,3}(?:\.\d)?(?:(?: (?:lbs?|pounds?|kgs?|kilos?))?(?: (?:,|and|or|to))? \d{1,3}(?:\.\d)?){0,4}) ?(lbs?|pounds?|kgs?|kilos?)? (?:pairs? of |adjustable )?(dumbbells?|kettlebells?)\b/g, (m, list, unit, what) => {
      if (!/\b(got|get|getting|bought|buy|have|own|new|picked up|ordered|christmas|birthday|use|using|now)\b/.test(t)) return false;
      const k = /^k/.test(what) ? 'kb' : 'db';
      const v = (list.match(/\d+(?:\.\d)?/g) || []).map(Number).filter((n) => n > 0 && n <= 250);
      if (!v.length) return false;
      out.weights = Object.assign(out.weights || {}, { [k]: [...new Set(((out.weights || {})[k] || []).concat(v))] });
      if (unit) out.unit = /^k/.test(unit) ? 'kg' : 'lb';
      return true;
    });
    if (out.weights) any(/\b(got|bought|ordered|picked up|for (?:christmas|my birthday))\b/);
    // The days they train: "Monday, Wednesday and Saturday", "not Fridays", "Saturday instead of Friday".
    const swap = hit(new RegExp(`\\b(${DAY_RE}) instead of (${DAY_RE})\\b`));
    const not = [...t.matchAll(new RegExp(`\\b(?:cant|cannot|dont|not|no|never|stop|except|busy|without)\\b[^.,]{0,24}?\\b((?:${DAY_RE})(?:(?: ,)?(?: and| or)? (?:${DAY_RE}))*)\\b`, 'g'))].filter((m) => !swap || !m[0].includes(swap[0]));
    const daysIn = (s) => s.split(' ').map(wdOf).filter((x) => x >= 0);
    if (swap) out.weekday_swap = [wdOf(swap[2]), wdOf(swap[1])];
    else if (not.length) { out.weekdays_off = [...new Set([].concat(...not.map((m) => { mark(m[0], m.index); return daysIn(m[1]); })))]; }
    else {
      const named = [...t.matchAll(new RegExp(`\\b${DAY_RE}\\b`, 'g'))];
      const set = [...new Set(named.map((m) => wdOf(m[0])))].filter((x) => x >= 0);
      if (set.length >= 2 && !/\b(move|swap|switch)\b/.test(t)) { out.weekdays = set.sort((a, b) => a - b); for (const m of named) mark(m[0], m.index); }
      else if (hit(/\b(?:only |just )?(?:on )?(?:the )?weekends?(?: only)?\b/)) { if (/\b(no|not|cant|never|except)\b/.test(t)) out.weekdays_off = [5, 6]; else out.weekdays = [5, 6]; }
    }
    // Time and days. What's about today alone isn't the plan's.
    const now = TODAY.test(t) && !/\b(from|starting) (?:today|now)\b|\bfrom now on\b/.test(t);
    if (now) any(TODAY);
    const mins = hit(/\b(\d{1,2}|ten|fifteen|twenty|thirty|forty(?: ?five)?|fifty|sixty) ?(?:minutes?|minute)\b/) || (/\bhalf (?:an |a )?hour\b/.test(t) && hit(/\bhalf (?:an |a )?hour\b/)) || (/\b(?:an|one|1) hour\b/.test(t) && hit(/\b(?:an|one|1) hour\b/));
    const nMin = mins ? (/half/.test(mins[0]) ? 30 : /hour/.test(mins[0]) ? 60 : num(mins[1])) : null;
    const short = hit(/\b(shorter|quicker|quick one|quickie|less time|too long|busy|(?:do|doing) less(?= today)|less today|cut (?:it |this |today |todays |the |my )*(?:workout |session )?(?:in half|short|down(?! to))|half (?:the |a )?(?:workout|session)|no time|short on time|not much time|(?:keep|make) (?:it|them|this) (?:short|quick)|short (?:workout|session|one)|quick (?:workout|session))\b/);
    const long = !short && hit(/\b(longer|more time)\b/);
    if (now && (nMin || short)) out.today = Object.assign(out.today || {}, nMin ? { minutes: nMin } : { shorter: true });
    else if (nMin) out.minutes = nMin;
    else if (short) out.minutes_by = -10;
    else if (long) out.minutes_by = 10;
    const days = hit(/\b(\d|two|three|four|five|six) ?(?:days?|times|sessions?|workouts?|x) ?(?:a|per|each|every) ?week\b/) || hit(/\b(\d|two|three|four|five|six) (?:days?|times)\b(?! off)/) || hit(/\b(\d)x\b/);
    if (days) out.days = num(days[1]);
    else if (/\b(?:an?|my|one more|do an?|another) (?:third|fourth|fifth|sixth) (?:day|workout|session)\b/.test(t)) out.days = { third: 3, fourth: 4, fifth: 5, sixth: 6 }[hit(/\b(?:add |do )?(?:an?|my|one more|another) (third|fourth|fifth|sixth) (?:day|workout|session)\b/)[1]];
    else if (hit(/\b(fewer days|less days|less often|fewer workouts|less workouts|train less often|one day less|a day less|drop a day|one less day)\b/)) out.days_by = -1;
    else if (hit(/\b(more days|more often|more workouts|another day|an extra day|one more day|add a day|a day more)\b/)) out.days_by = 1;
    // How hard. Easier today is today's; "make it harder" is the plan's.
    const tired = /\b(exhausted|wiped|tired|knackered|drained|beat|burn(?:ed|t)? out|no energy|low energy|worn out)\b/;
    if (hit(/\b(gentler|gentle|easier|easy on me|go easy|go light|(?:light|lighter) (?:session|workout|one|day)|feeling? rough|take it easy|too hard|too much|too intense|recovering|getting back|out of shape|sore all the time|ease (?:up|off)|tone it down|dial it (?:back|down))\b/) || (!now && hit(tired)) || (now && hit(tired))) { any(tired); if (now && !ALWAYS.test(t)) out.today = Object.assign(out.today || {}, { easier: true }); else out.gentle = true; }
    else if (hit(/\b(harder|tougher|more intense|push me(?: more| harder)?|too easy|challenge me(?: more)?|more challenging|not (?:hard )?enough|step it up|crank it up|level (?:it|me) up|kick my butt|more of a challenge)\b/)) { out.gentle = false; out.harder = true; any(/\bmake it\b/); }
    // 1.16: the other kinds of session, through set-up's "How you like to train" (src/kinds.js): a
    // kind they'd like more of, how they feel about getting out of breath, and what gets in the way.
    // Only what's said.
    const noBreath = hit(/\b(no|less|fewer|hate|dont like|not into|skip|stop|without|too much)\b[^.,]{0,24}\b(hiit|intervals?|circuits?|out of breath|breathless|puffed|gasping)\b/) || hit(/\b(keep it|something) (comfortable|easy|gentle)\b/);
    if (noBreath) out.breath = 'easy';
    else if (hit(/\b(more|harder|push|love|like)\b[^.,]{0,20}\b(hiit|intervals?|sprints?)\b/)) out.breath = 'hard';
    const likeIt = (re) => { const no = new RegExp(`\\b(no|less|fewer|hate|dont like|skip|stop|without)\\b[^.,]{0,20}${re.source}`).test(t); if (!re.test(t) || no) return false; any(re); return true; };
    if (likeIt(/\b(walks?|walking)\b/)) out.likes.push('walks');
    if (likeIt(/\b(yoga|pilates|flows?)\b/)) out.likes.push('flows');
    if (!noBreath && likeIt(/\b(hiit|circuits?|intervals?)\b/)) out.likes.push('circuits');
    if (likeIt(/\b(snacks?|short bursts|micro ?workouts?|exercise breaks?)\b/) && !/\b(protein|eat|food|healthy)\b/.test(t)) out.likes.push('bursts');
    if (hit(/\b(?:get|gets|getting|got|am|is|so|too|it) (?:\w+ )?(?:bored|boring|repetitive|samey)\b|\b(?:bored|same (?:stuff|thing|old|exercises|workouts)|more variety|mix it up|switch it up)\b/)) { out.blocker = 'bored'; any(/\b(bored|boring|same (?:stuff|thing|old|exercises|workouts))\b/); }
    // Goals. ("Stronger arms" is about the arms: strength for the whole plan only when no muscle is named.)
    if (hit(/\b(lose|losing|burn|burning|drop|dropping|cut|shed)\b[^.,]{0,20}\b(fat|weight|pounds|lbs|kilos|kg|belly)\b/) || hit(/\blean(?:er)?\b/)) out.goals.push('fat');
    const muscle = GROUP_WORDS.some(([, re]) => re.test(t)) || MUSCLE_WORDS.some(([, re]) => re.test(t));
    if (/\b(stronger|strength|strong)\b/.test(t) ? !muscle : false) { hit(/\b(stronger|strength|strong)\b/); out.goals.push('strength'); } else if (hit(/\b(lift heavier|heavier weights|lift heavy)\b/)) out.goals.push('strength');
    if (!noBreath && hit(/\b(endurance|stamina|cardio|run(?:ning)?|fitter|out of breath)\b/)) out.goals.push('endurance');
    if (hit(/\b(flexib\w+|mobility|stretch\w*|stiff|tight)\b/)) out.goals.push('mobility');
    // Kit they've got now.
    if (hit(/\b(got|have|bought|own|use|using|with|new)\b[^.,]{0,25}\b(?:resistance )?bands?\b/)) out.add_equipment.push('band');
    if (hit(/\b(?:got |bought |have )?(?:an? |the )?(pull ?up|chin ?up) bar\b/)) out.add_equipment.push('bar');
    if (hit(/\b(?:got |bought |have )?(?:an? |the )?(medicine|slam|med) ball\b/)) out.add_equipment.push('ball');
    // Muscles to train more ("more legs", "bigger arms", "focus on my back").
    const wantsMore = MORE.test(t) || /^\s*[a-z]+(?: and [a-z]+)?\s*$/.test(t);
    if (wantsMore) {
      // "less arms", "no leg day" aren't asks for more; nor is a muscle an exercise is named by ("chest
      // press").
      const asked = (m) => !/\b(less|fewer|no|not|skip|without|stop|hate)\b[^a-z]*(?:[a-z]+ )?$/.test(t.slice(Math.max(0, m.index - 14), m.index));
      const taken = [];
      for (const [mu, re] of MUSCLE_WORDS) {
        const m = re.exec(t);
        if (!m || !asked(m)) continue;
        taken.push([m.index, m.index + m[0].length]);
        mark(m[0], m.index);
        if (!out.muscles.includes(mu)) out.muscles.push(mu);
      }
      for (const [g, re] of GROUP_WORDS) {
        const m = re.exec(t);
        if (!m || !asked(m) || taken.some(([a, b]) => m.index >= a && m.index < b)) continue;
        mark(m[0], m.index);
        if (!out.focus.includes(g)) out.focus.push(g);
      }
      if (out.focus.length || out.muscles.length) any(MORE);
    }
    out.goals = [...new Set(out.goals)];
    // What no rule used, less the words that say nothing.
    let rest = '';
    for (let i = 0; i < t.length; i++) rest += used.some(([a, b]) => i >= a && i < b) ? ' ' : t[i];
    out.left = rest.split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !SMALL.has(w) && !/^\d+$/.test(w)).join(' ');
    return out;
  }

  /* ---------------------------------------------------------------- keeping it to what's possible */
  const clampDays = (w) => [...new Set((w || []).map(Number).filter((x) => Number.isInteger(x) && x >= 0 && x <= 6))].sort((a, b) => a - b).slice(0, 6);
  const round5 = (x) => Math.max(10, Math.min(60, Math.round(x / 5) * 5));
  // Clamps a proposal (from the rules or a model) to changes this person's plan can make. Relative
  // minutes and days (-10, +1) become absolute here.
  function valid(S, raw) {
    const b = B(), p = S.profile;
    const t = raw && typeof raw === 'object' ? raw : {};
    const list = (x) => (Array.isArray(x) ? x : x == null || x === '' ? [] : [x]).map((v) => String(v).trim()).filter(Boolean);
    const out = blank();
    // A group name is a group; any other of the plan's 17 muscles ("calves", "upperBack"), named in
    // focus by a model or in muscles, is a muscle to lean toward.
    const MG = b.MUSCLE_GROUP || {};
    const had = b.focusOf ? b.focusOf(p) : [];
    const asMuscle = list(t.muscles).concat(list(t.focus).filter((x) => !b.GROUPS.includes(x) && MG[x]));
    for (const mu of asMuscle) if (MG[mu] && !had.includes(mu) && !out.muscles.includes(mu) && out.muscles.length < 2) out.muscles.push(mu);
    // Two goals can come first (arms counts once, for biceps and triceps).
    for (const g of list(t.focus).map((x) => (b.GROUPS.includes(x) ? x : x === 'arms' ? 'biceps' : null))) {
      if (!g || out.focus.includes(g)) continue;
      const goals = new Set(out.focus.concat([g]).map((x) => GROUP_GOAL[x]));
      if (goals.size <= 2) out.focus.push(g);
    }
    if (p.workouts === false) { out.focus = []; out.muscles = []; }
    // (Losing fat is no goal for someone under 18 or lean for their height: more walking and
    // conditioning is what it would have brought.)
    for (const g of list(t.goals).map((x) => (x === 'fat' && GH.health && GH.health.noLoss(S) ? 'endurance' : x))) if (EXTRA_GOALS.includes(g) && !(p.goals || []).includes(g) && !out.goals.includes(g)) out.goals.push(g);
    // Minutes and days: a number, or a step from now ("shorter" is minutes_by -10).
    const mins = t.minutes != null ? Number(t.minutes) : t.minutes_by ? p.minutes + Number(t.minutes_by) : NaN;
    if (Number.isFinite(mins) && mins > 0) { const v = round5(mins); if (v !== p.minutes) out.minutes = v; }
    const days = t.days != null ? Number(t.days) : t.days_by ? p.days + Number(t.days_by) : NaN;
    if (Number.isFinite(days) && days > 0) {
      const v = Math.max(2, Math.min(6, Math.round(days)));
      if (v !== p.days) out.days = v;
    }
    // The days themselves: a list, a day swapped for another, or days they can't do, each moved to the
    // nearest free one so the week keeps its workouts.
    const on = b.weekdaysFor(p).slice().sort((x, y) => x - y);
    let wd = Array.isArray(t.weekdays) ? clampDays(t.weekdays.map((x) => (typeof x === 'string' && !/^\d$/.test(x) ? wdOf(x.toLowerCase()) : x))) : null;
    const move = (from, to) => clampDays(on.filter((x) => x !== from).concat([to]));
    if (Array.isArray(t.weekday_swap)) { const [from, to] = t.weekday_swap; if (on.includes(from) && !on.includes(to) && to >= 0) wd = move(from, to); }
    if (Array.isArray(t.weekdays_off)) {
      const off = clampDays(t.weekdays_off);
      let w = on.slice();
      for (const d of off.filter((x) => on.includes(x))) { w = w.filter((x) => x !== d); const free = [1, -1, 2, -2, 3, -3].map((k) => (d + k + 7) % 7).find((x) => !on.includes(x) && !off.includes(x) && !w.includes(x)); if (free != null) w.push(free); }
      wd = clampDays(w);
    }
    if (wd && wd.length >= 2 && JSON.stringify(wd) !== JSON.stringify(on)) { out.weekdays = wd; out.days = null; }
    for (const j of list(t.avoid_joints)) if (b.JOINTS.includes(j) && !((p.careful || []).includes(j) && S.pain && S.pain[j] > 0) && !out.avoid_joints.includes(j)) out.avoid_joints.push(j);
    const moves = M() ? M().MOVES : {};
    for (const id of list(t.avoid_moves)) if (moves[id] && !(S.excluded || []).includes(id) && !out.avoid_moves.includes(id)) out.avoid_moves.push(id);
    out.avoid_moves = out.avoid_moves.slice(0, 12);
    if (t.no_jumping === true && b.programFor(p).impactOk) out.no_jumping = true;
    // (Harder than a gentle plan is the full one; harder than that is another set for the top goals.)
    if (t.gentle === true && !p.gentle) out.gentle = true;
    else if (t.gentle === false || t.harder === true) { if (p.gentle) out.gentle = false; else if (p.workouts !== false) out.harder = true; }
    for (const k of list(t.add_equipment)) if (KIT.includes(k) && !p.equipment[k] && !out.add_equipment.includes(k)) out.add_equipment.push(k);
    // New weights, in their units, the ones they don't have yet.
    const W = t.weights && typeof t.weights === 'object' ? t.weights : {};
    const unit = p.units === 'kg' ? 'kg' : 'lb';
    for (const [k, v] of [['db', W.db || t.dumbbells], ['kb', W.kb || t.kettlebells]]) {
      const own = (p.equipment[k] || []);
      const fresh = [...new Set((Array.isArray(v) ? v : []).map(Number).filter((n) => Number.isFinite(n) && n > 0).map((n) => (t.unit && t.unit !== unit ? (unit === 'kg' ? n / b.LB_PER_KG : n * b.LB_PER_KG) : n)).map((n) => Math.round(n * 2) / 2))].filter((n) => n >= 1 && n <= (unit === 'kg' ? 70 : 150) && !own.includes(n)).slice(0, 6);
      if (fresh.length) out.weights = Object.assign(out.weights || {}, { [k]: fresh.sort((x, y) => x - y) });
    }
    // Today alone: { minutes } (10 to 60), { easier }.
    const now = t.today && typeof t.today === 'object' ? t.today : null;
    if (now && p.workouts !== false) {
      const m = Number(now.minutes) > 0 ? Math.max(8, Math.min(60, Math.round(Number(now.minutes)))) : now.shorter ? Math.max(8, Math.min(15, p.minutes - 5)) : null;
      if (m || now.easier) out.today = Object.assign({}, m ? { minutes: m } : null, now.easier ? { easier: true } : null);
    }
    // (The kinds: what's new against the answers they have; nothing with workouts off.)
    const q = GH.kinds && p.workouts !== false ? GH.kinds.answers(p) : null;
    if (q) {
      for (const k of list(t.likes)) if (GH.kinds.LIKES.includes(k) && !(q.asked && q.likes.includes(k)) && !out.likes.includes(k)) out.likes.push(k);
      for (const [k, of] of [['breath', GH.kinds.BREATH], ['blocker', GH.kinds.BLOCKER], ['sure', GH.kinds.SURE]]) if (of.includes(t[k]) && t[k] !== (q.asked ? q[k] : null)) out[k] = t[k];
      // ("No intervals" is about the kind of session, not about leaving out each interval move.)
      if (out.breath === 'easy') out.avoid_moves = out.avoid_moves.filter((id) => moves[id].group !== 'conditioning');
    }
    out.note = String(t.note || '').replace(/\s+/g, ' ').trim().slice(0, 200);
    return out;
  }
  // What a model read into a request, kept only where the request says something about it: a small
  // model sometimes fills a field nobody asked about ("2 workouts a week" for "I only have 20
  // minutes"). Muscles aren't filtered (reading "chicken legs" as legs is what the model is for), and
  // the person still sees every change before it's made.
  const ABOUT = {
    minutes: /\b(mins?|minutes?|hours?|time|short|shorter|long|longer|quick|quicker|busy)\b/,
    days: /\b(days?|week|weekly|times|sessions?|often|workouts)\b/,
    weekdays: new RegExp(`\\b(${DAY_RE}|weekends?|weekdays?)\\b`),
    today: TODAY,
    no_jumping: /\b(jump\w*|impact|hop\w*|plyo\w*|noise|noisy|quiet|downstairs|upstairs|neighbou?rs?|apartment|loud|stomp\w*|bang\w*)\b/,
    gentle: /\b(easy|easier|gentle|gentler|hard|harder|tired|exhausted|intense|intensity|push|challenge|challenging|recover\w*|burn\w* out|out of shape|too much|tough\w*|soft\w*|brutal|cake|breeze)\b/,
    breath: /\b(breath\w*|hiit|intervals?|circuits?|sprints?|puff\w*|gasp\w*|sweat\w*|cardio)\b/,
    blocker: /\b(bor\w*|same|variety|time|busy|hard|sore|break|stop\w*|restart\w*|new|quit\w*)\b/,
    sure: /\b(sure|unsure|doubt\w*|confident|stick|keep up|realistic\w*|promise|commit\w*)\b/,
    dumbbells: /\b(dumb ?bells?|weights?|dbs?)\b/, kettlebells: /\b(kettle ?bells?|weights?|kbs?)\b/,
  };
  const GOAL_ABOUT = { fat: /\b(fat|weight|lean\w*|lose|slim\w*|belly|cut)\b/, strength: /\b(strong\w*|strength|heav\w*|lift\w*)\b/, endurance: /\b(endurance|stamina|cardio|run\w*|fit\w*|breath\w*)\b/, mobility: /\b(flexib\w*|mobil\w*|stretch\w*|stiff|tight)\b/ };
  function ground(t, text) {
    if (!t || typeof t !== 'object') return t;
    const s = clean(text);
    const out = Object.assign({}, t);
    for (const [k, re] of Object.entries(ABOUT)) if (out[k] != null && !re.test(s)) out[k] = Array.isArray(out[k]) ? [] : null;
    if (out.harder != null && !ABOUT.gentle.test(s)) out.harder = null;
    // Kit only when it's named ("band", "door anchor"), and weights only the ones in the request.
    if (Array.isArray(out.add_equipment)) out.add_equipment = out.add_equipment.filter((k) => new RegExp(`\\b${k}s?\\b`).test(s));
    for (const k of ['dumbbells', 'kettlebells']) if (Array.isArray(out[k])) out[k] = out[k].filter((n) => new RegExp(`\\b${String(n).replace('.', '\\.')}\\b`).test(s));
    if (Array.isArray(out.goals)) out.goals = out.goals.filter((g) => GOAL_ABOUT[g] && GOAL_ABOUT[g].test(s));
    // The joints it names; if it names none but something hurts ("my leg hurts"), the model's reading.
    if (Array.isArray(out.avoid_joints) && out.avoid_joints.length) {
      const named = out.avoid_joints.filter((j) => Object.keys(JOINT_WORDS).some((w) => JOINT_WORDS[w] === j && s.includes(` ${w}`)));
      out.avoid_joints = named.length ? named : new RegExp(`\\b${HURT}\\b`).test(s) ? out.avoid_joints : [];
    }
    return out;
  }
  const LISTS = ['focus', 'muscles', 'goals', 'avoid_joints', 'avoid_moves', 'add_equipment', 'likes'];
  const ONES = ['minutes', 'days', 'weekdays', 'today', 'no_jumping', 'gentle', 'harder', 'weights', 'breath', 'blocker', 'sure'];
  const empty = (t) => !t || (!LISTS.some((k) => (t[k] || []).length) && ONES.every((k) => t[k] == null));
  // A model's reading adds to the rules' (the rules win where both say something).
  function merge(a, b) {
    if (!b) return a;
    const out = Object.assign({}, a);
    for (const k of LISTS) out[k] = [...new Set((a[k] || []).concat(b[k] || []))];
    for (const k of ONES) out[k] = a[k] != null ? a[k] : b[k] != null ? b[k] : null;
    out.note = a.note || b.note || '';
    return out;
  }

  /* ---------------------------------------------------------------- what it would change */
  // The profile patch, and the changes in plain words (with the muscles that get less, when putting
  // one first means another moves down).
  function plan(S, t) {
    const b = B(), p = S.profile;
    const patch = {};
    const lines = [];
    let vol = null;
    if (t.focus.length) {
      const first = [...new Set(t.focus.map((g) => GROUP_GOAL[g]))];
      patch.goals = first.concat((p.goals || []).filter((g) => !first.includes(g)));
    }
    if (t.goals.length) patch.goals = (patch.goals || p.goals || []).filter((g) => g !== 'consistency').concat(t.goals);
    // Muscles to lean toward, newest first, four at most.
    const had = b.focusOf ? b.focusOf(p) : [];
    const muscles = t.muscles || [];
    if (muscles.length) patch.focus = [...new Set(muscles.concat(had))].slice(0, 4);
    if (t.minutes != null) patch.minutes = t.minutes;
    // A new count keeps the days picked, adding or dropping one (brain.setWorkoutDays).
    if (t.days != null) {
      patch.days = t.days;
      const picked = Array.isArray(p.weekdays) && p.weekdays.length >= 2 && b.setWorkoutDays ? b.setWorkoutDays(p.weekdays, t.days).weekdays : [];
      patch.weekdays = picked.length ? picked.slice().sort((x, y) => x - y) : null;
    }
    if (t.weekdays) { patch.weekdays = t.weekdays.slice(); patch.days = t.weekdays.length; }
    if (t.avoid_joints.length) patch.careful = [...new Set((p.careful || []).concat(t.avoid_joints))];
    if (t.no_jumping) patch.impactOk = false;
    if (t.gentle != null) patch.gentle = t.gentle;
    if (t.add_equipment.length || t.weights) {
      patch.equipment = Object.assign({}, p.equipment, Object.fromEntries(t.add_equipment.map((k) => [k, true])));
      for (const [k, v] of Object.entries(t.weights || {})) patch.equipment[k] = [...new Set((p.equipment[k] || []).concat(v))].sort((x, y) => x - y);
    }
    // Harder: another set a week for the muscles of the top goals, where the plan allows one; where it
    // doesn't, a little more time, which is what it's short of.
    if (t.harder) {
      const prog = b.programFor(Object.assign({}, p, patch));
      const up = b.GROUPS.filter((g) => prog.tiers[g] === 1 && S.vol[g] < prog.cap[g]);
      if (up.length) vol = Object.fromEntries(up.map((g) => [g, S.vol[g] + 1]));
      else if (patch.minutes == null && p.minutes < 60) patch.minutes = round5(p.minutes + 10);
    }
    // 1.16: the answers the week is predicted from (src/kinds.js); strength stays twice a week.
    const q = GH.kinds ? GH.kinds.answers(p) : null;
    if (q && (t.likes || []).length) patch.likes = [...new Set((q.asked && q.likes[0] !== 'auto' ? q.likes : []).concat(t.likes))];
    if (q) for (const k of ['breath', 'blocker', 'sure']) if (t[k]) patch[k] = t[k];
    // What moving a muscle up (or another down to make room) means: how often it's trained and how
    // many weekly sets it builds to. Arms (biceps and triceps) move together.
    if (patch.goals || patch.gentle != null || patch.focus) {
      const before = b.programFor(p), after = b.programFor(Object.assign({}, p, patch));
      const unitOf = (g) => (g === 'biceps' || g === 'triceps' ? 'arms' : g);
      const units = [...new Set(b.GROUPS.map(unitOf))];
      const name = (u) => (u === 'arms' ? 'Arms' : b.GROUP_NAME[u]);
      const cap = (prog, u) => Math.max(...b.GROUPS.filter((g) => unitOf(g) === u).map((g) => prog.cap[g]));
      const tier = (prog, u) => Math.min(...b.GROUPS.filter((g) => unitOf(g) === u).map((g) => prog.tiers[g]));
      const sub = (u) => `${after.freq[u]} ${after.freq[u] === 1 ? 'day' : 'days'} a week, building to ${cap(after, u)} sets (was ${before.freq[u]} ${before.freq[u] === 1 ? 'day' : 'days'}, ${cap(before, u)} sets)`;
      const up = units.filter((u) => tier(after, u) < tier(before, u));
      const down = units.filter((u) => tier(after, u) > tier(before, u));
      for (const u of up) lines.push({ icon: 'plus-circle', tone: 'positive', text: `${name(u)}: more each week`, sub: sub(u) });
      for (const u of down) lines.push({ icon: 'minus', tone: 'neutral', text: `${name(u)}: a little less, to make room`, sub: sub(u) });
      if (t.focus.length && !up.length && !muscles.length) lines.push({ icon: 'check-circle', tone: 'neutral', text: `${[...new Set(t.focus.map(unitOf))].map(name).join(' and ')} already get the most work`, sub: 'Nothing to move' });
    }
    const muscleName = (mu) => (GH.body && GH.body.NAME && GH.body.NAME[mu]) || mu;
    const DAY_OF = { legs: 'Leg', chest: 'Chest', back: 'Back', shoulders: 'Shoulder', biceps: 'Arm', triceps: 'Arm', abs: 'Core' };
    for (const mu of muscles) lines.push({ icon: 'plus-circle', tone: 'positive', text: `${muscleName(mu)}: more of the work`, sub: `${DAY_OF[b.MUSCLE_GROUP[mu]] || b.GROUP_NAME[b.MUSCLE_GROUP[mu]]} days lean toward them` });
    if (patch.focus) for (const mu of had.filter((x) => !patch.focus.includes(x))) lines.push({ icon: 'minus', tone: 'neutral', text: `${muscleName(mu)}: back to the usual`, sub: 'Four muscles can be a focus at a time' });
    for (const g of t.goals) lines.push({ icon: 'star', tone: 'accent', text: GOAL_TEXT[g] });
    if (t.today) {
      if (t.today.minutes) lines.push({ icon: 'clock', tone: 'accent', text: `About ${t.today.minutes} minutes today`, sub: 'Today only. Your plan stays as it is' });
      if (t.today.easier) lines.push({ icon: 'leaf', tone: 'positive', text: 'One set less on each exercise today', sub: 'Today only. Your plan stays as it is' });
    }
    if (vol) lines.push({ icon: 'plus-circle', tone: 'positive', text: `One more set a week for ${list([...new Set(Object.keys(vol).map(unitName))])}`, sub: 'Your top goals. More come on their own when workouts feel easy' });
    else if (t.harder) lines.push(patch.minutes && t.minutes == null ? { icon: 'timer', tone: 'accent', text: `Workouts of about ${patch.minutes} minutes`, sub: `Now ${p.minutes}. Your top goals have all the sets that fit` } : { icon: 'check-circle', tone: 'neutral', text: 'Your plan is already as full as it goes', sub: 'Harder exercises come as your reps climb' });
    if (t.minutes != null) lines.push({ icon: 'timer', tone: 'accent', text: `Workouts of about ${t.minutes} minutes`, sub: `Now ${p.minutes}` });
    if (t.weekdays) lines.push({ icon: 'calendar', tone: 'accent', text: `Workouts on ${list(t.weekdays.map((d) => WD3[d]))}`, sub: `Now ${list(b.weekdaysFor(p).slice().sort((x, y) => x - y).map((d) => WD3[d]))}` });
    else if (t.days != null) lines.push({ icon: 'calendar', tone: 'accent', text: `${t.days} workouts a week`, sub: `Now ${p.days}` });
    if (t.avoid_joints.length) lines.push({ icon: 'heart', tone: 'caution', text: `Easy on your ${t.avoid_joints.map((j) => JOINT_NAME[j]).join(' and ')}`, sub: 'Two weeks off moves that load them, then no hard or jumping versions' });
    if (t.no_jumping) lines.push({ icon: 'volume-low', tone: 'accent', text: 'No jumping', sub: 'Quiet, low-impact moves instead' });
    if (t.gentle === true) lines.push({ icon: 'leaf', tone: 'positive', text: 'A gentler plan', sub: 'Fewer sets to start, building up over two weeks' });
    if (t.gentle === false) lines.push({ icon: 'bolt', tone: 'accent', text: 'Back to the full plan', sub: 'The usual number of sets' });
    if (t.avoid_moves.length) {
      const names = [...new Set(t.avoid_moves.map((id) => M().MOVES[id].name))];
      lines.push({ icon: 'x-circle', tone: 'neutral', text: `Leaves out ${names.slice(0, 3).join(', ')}${names.length > 3 ? ` and ${names.length - 3} more` : ''}`, sub: 'Something similar takes its place' });
    }
    for (const [k, v] of Object.entries(t.weights || {})) lines.push({ icon: 'dumbbell', tone: 'accent', text: `Uses your ${list(v.map(String))} ${p.units === 'kg' ? 'kg' : 'lb'} ${k === 'kb' ? 'kettlebell' : 'dumbbells'}${k === 'kb' && v.length > 1 ? 's' : ''}`, sub: Math.max(...v) > Math.max(0, ...(p.equipment[k] || [])) ? 'Reps drop a little at first, then climb' : 'A step between the weights you have' });
    for (const k of t.add_equipment) lines.push({ icon: 'plus', tone: 'accent', text: `Uses ${KIT_NAME[k]}`, sub: 'More exercises to choose from' });
    const LIKE_TEXT = { walks: 'Walks', flows: 'Stretching and yoga-style flows', circuits: 'Fast circuits', bursts: 'Exercise snacks', strength: 'Strength workouts' };
    const when = S.kindsFrom == null ? 'From next Monday, where' : 'Where';
    for (const k of t.likes || []) lines.push({ icon: 'sparkle', tone: 'accent', text: `${LIKE_TEXT[k] || k} in your week`, sub: `${when} your goal leaves room. Strength stays twice a week` });
    if (t.breath === 'easy') lines.push({ icon: 'leaf', tone: 'positive', text: 'No hard intervals', sub: 'Walks at your own pace instead; intervals can come back later' });
    if (t.breath === 'hard') lines.push({ icon: 'bolt', tone: 'accent', text: 'Harder intervals', sub: 'Once your body\'s rules allow them' });
    if (t.blocker) lines.push({ icon: 'shuffle', tone: 'accent', text: { bored: 'More variety in your week', time: 'Shorter options when time is tight', hard: 'An easier start, building up over 4 weeks', restart: 'Small sessions to come back to after a break', new: 'The usual mix' }[t.blocker], sub: `${when === 'Where' ? 'From this week' : 'From next Monday'}. Your main lifts stay, so you can see them grow` });
    if (t.sure) lines.push({ icon: 'flag', tone: 'accent', text: { very: 'The full size you set', fairly: 'The full size you set', not: 'A smaller week to start' }[t.sure], sub: t.sure === 'not' ? 'It grows back once two weeks are done' : 'As many days and minutes as you picked' });
    return { patch, lines, vol };
  }
  const WD3 = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const list = (a) => (a.length <= 1 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
  const unitName = (g) => (g === 'biceps' || g === 'triceps' ? 'arms' : String(B().GROUP_NAME[g] || g).toLowerCase());

  const KEEP = ['goals', 'focus', 'minutes', 'days', 'weekdays', 'careful', 'impactOk', 'gentle', 'equipment', 'likes', 'breath', 'blocker', 'sure'];
  // Where each ladder stands (a heavier weight takes it back a step: brain.setEquipment), to put back.
  const rungsNow = (S) => Object.fromEntries(Object.entries(S.prog || {}).map(([f, st]) => [f, [st.rung, st.reps, st.w || 0, !!st.maxed]]));
  const copy = (x) => JSON.parse(JSON.stringify(x));
  // Makes the changes: the plan is rebuilt around them, and the old settings are kept for Undo.
  function apply(S, day, t) {
    const b = B();
    const { patch, lines, vol } = plan(S, t);
    if (!lines.length) return null;
    const stood = patch.equipment ? rungsNow(S) : null;
    // (focus is kept as a list, even when it wasn't set, so Undo clears one that was added.)
    const before = { profile: copy(Object.fromEntries(KEEP.map((k) => [k, k === 'focus' ? S.profile.focus || [] : S.profile[k]]))), excluded: (S.excluded || []).slice(), vol: Object.assign({}, S.vol) };
    if (Object.keys(patch).length) b.reprogram(S, patch, day);
    // (A kind asked for: the kinds start the Monday after for a plan from before 1.16.)
    if ((patch.likes || patch.breath || patch.blocker || patch.sure) && GH.kinds) GH.kinds.optIn(S, day, before.profile);
    if (vol) Object.assign(S.vol, vol);
    if (stood) {
      const now = rungsNow(S);
      for (const f of Object.keys(now)) if (stood[f] && JSON.stringify(stood[f]) !== JSON.stringify(now[f])) (before.prog = before.prog || {})[f] = { was: stood[f], set: now[f] };
    }
    if (t.today) before.today = B().askDay(S, day, t.today).at;
    if (t.avoid_moves.length) S.excluded = [...new Set((S.excluded || []).concat(t.avoid_moves))];
    // A joint that hurts gets the same two-week break as one ticked after a workout: every move
    // that loads it is swapped out (careful alone only drops the hard and jumping versions).
    if (t.avoid_joints.length) {
      S.pain = S.pain || {};
      before.pain = {};
      before.painSet = {};
      for (const j of t.avoid_joints) {
        before.pain[j] = S.pain[j] != null ? S.pain[j] : null;
        S.pain[j] = before.painSet[j] = Math.max(S.pain[j] || 0, day + 14);
      }
    }
    S.events = S.events || [];
    S.events.push({ type: 'tailor', day, at: Date.now(), lines: lines.map((l) => l.text), before });
    return lines;
  }
  // The last tailoring that can still be undone.
  const last = (S) => { const e = (S.events || []).filter((x) => x.type === 'tailor' && !x.undone).pop(); return e || null; };
  // at: only if the last one was made then (a card in the chat takes back its own).
  function undo(S, day, at) {
    const e = last(S);
    if (!e || (at != null && e.at !== at)) return false;
    // (An answer there wasn't before, like 1.16's likes or breath, goes again: saved, it had no key.)
    const prev = copy(e.before.profile);
    for (const k of KEEP) if (!(k in prev)) prev[k] = undefined;
    B().reprogram(S, prev, day);
    S.excluded = e.before.excluded.slice();
    S.vol = Object.assign({}, S.vol, e.before.vol);
    // The breaks it started end, unless something since (a sore joint ticked after a workout)
    // moved them on.
    for (const [j, was] of Object.entries(e.before.pain || {})) {
      if (!S.pain || S.pain[j] !== e.before.painSet[j]) continue;
      if (was == null) delete S.pain[j]; else S.pain[j] = was;
    }
    // The ladders a heavier weight set back, unless a workout has moved them since; and today's ask.
    for (const [f, x] of Object.entries(e.before.prog || {})) { const st = S.prog[f]; if (st && JSON.stringify([st.rung, st.reps, st.w || 0, !!st.maxed]) === JSON.stringify(x.set)) { [st.rung, st.reps, st.w, st.maxed] = x.was; } }
    if (e.before.today != null) B().unaskDay(S, e.day, null, e.before.today);
    e.undone = true;
    return true;
  }

  /* ---------------------------------------------------------------- for the models */
  // What a model may fill in, once: Claude's JSON schema (schema), the on-device model's grammar
  // (GRAMMAR) and what both are told (asks) are made from this list. kind: 'list' (up to max of the
  // values), 'pick' (one of them), 'int' (one of the numbers), 'nums' (weights), 'yes' (true or
  // nothing), 'flag' (true, false or nothing). GH.kinds' values are 1.16's answers.
  const WDS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
  const FIELDS = [
    { k: 'focus', kind: 'list', max: 2, of: ['biceps', 'triceps', 'abs', 'chest', 'legs', 'back', 'shoulders'], ask: 'muscle groups to train more' },
    { k: 'muscles', kind: 'list', max: 2, of: ['glutes', 'quads', 'hamstrings', 'calves', 'obliques', 'forearms', 'lats', 'upperBack', 'lowerBack', 'rearDelts', 'sideDelts', 'frontDelts', 'hipFlexors'], ask: 'single muscles to lean toward, when they name one' },
    { k: 'goals', kind: 'list', max: 3, of: EXTRA_GOALS, ask: 'goals to add for the whole plan (not "stronger arms": that\'s focus)' },
    { k: 'minutes', kind: 'int', of: [10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60], ask: 'minutes per workout from now on' },
    { k: 'days', kind: 'int', of: [2, 3, 4, 5, 6], ask: 'workouts a week' },
    { k: 'weekdays', kind: 'list', max: 6, of: WDS, ask: 'the days they want to train, all of them, when they name days' },
    { k: 'today', kind: 'pick', of: ['shorter', 'easier'], ask: 'only when it\'s about today alone' },
    { k: 'today_minutes', kind: 'int', of: [10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60], ask: 'minutes they have today, when it\'s about today alone' },
    { k: 'avoid_joints', kind: 'list', max: 3, of: ['knee', 'shoulder', 'back', 'wrist', 'elbow', 'hip', 'ankle', 'neck'], ask: 'joints that hurt or to go easy on' },
    { k: 'no_jumping', kind: 'yes', ask: 'true for no jumping or a quiet workout' },
    { k: 'gentle', kind: 'flag', ask: 'true for an easier plan, false for a harder one' },
    { k: 'add_equipment', kind: 'list', max: 3, of: KIT, ask: 'kit they have now' },
    { k: 'dumbbells', kind: 'nums', max: 4, ask: 'dumbbell weights they\'ve got, in their units' },
    { k: 'kettlebells', kind: 'nums', max: 4, ask: 'kettlebell weights they\'ve got' },
    { k: 'likes', kind: 'list', max: 2, of: ['strength', 'circuits', 'walks', 'flows', 'bursts'], ask: 'kinds of session they\'d like more of (bursts: a minute or two through the day)' },
    { k: 'breath', kind: 'pick', of: ['hard', 'bursts', 'easy'], ask: 'how they feel about getting out of breath' },
    { k: 'blocker', kind: 'pick', of: ['time', 'bored', 'hard', 'restart', 'new'], ask: 'what gets in the way of training' },
    { k: 'sure', kind: 'pick', of: ['very', 'fairly', 'not'], ask: 'how sure they are they\'ll train' },
  ];
  const NOTE = 'note: one short, friendly sentence on what will change, without numbers you weren\'t given.';
  // (For Claude, whose schema says yes and no where the phone's grammar says true and false.)
  const askOf = (f) => f.ask.replace(/\btrue\b/, 'yes').replace(/\bfalse\b/, 'no');
  const asks = () => FIELDS.map((f) => `${f.k}: ${askOf(f)}${f.kind === 'list' ? ` (up to ${f.max})` : ''}.`);
  // Claude's: every field there, with 'none' (0 for a number, an empty list) where it isn't asked about.
  // (Not null: a schema may only hold so many either-or types, and fewer on some models.)
  function schema() {
    const of = (f) => {
      if (f.kind === 'list') return { type: 'array', items: { type: 'string', enum: f.of } };
      if (f.kind === 'nums') return { type: 'array', items: { type: 'number' } };
      if (f.kind === 'int') return { type: 'integer', enum: [0].concat(f.of) };
      return { type: 'string', enum: (f.kind === 'pick' ? f.of : f.kind === 'yes' ? ['yes'] : ['yes', 'no']).concat('none') };
    };
    const props = Object.fromEntries(FIELDS.map((f) => [f.k, of(f)]));
    props.note = { type: 'string' };
    return { type: 'object', properties: props, required: Object.keys(props), additionalProperties: false };
  }
  // The on-device model's: only the fields it wants, in this order, then the note (so an answer stays
  // short, and one cut off can still be read). Rule names hold no underscores (GBNF).
  const lit = (x) => JSON.stringify(x);
  const GRAMMAR = (() => {
    const name = (f) => `f-${f.k.replace(/_/g, '-')}`;
    const val = (v) => lit(typeof v === 'number' ? String(v) : JSON.stringify(v));
    const rules = FIELDS.map((f) => {
      const head = lit(`"${f.k}":`);
      const one = f.of ? `(${f.of.map(val).join(' | ')})` : '';
      const body = f.kind === 'list' ? `"[" ${one} ("," ${one}){0,${f.max - 1}} "]"` : f.kind === 'nums' ? `"[" weight ("," weight){0,${f.max - 1}} "]"` : f.kind === 'yes' ? '"true"' : f.kind === 'flag' ? '("true" | "false")' : one;
      return `${name(f)} ::= ${head} ${body} ","`;
    });
    return [`root ::= "{" ${FIELDS.map((f) => `${name(f)}?`).join(' ')} ${lit('"note":')} note "}"`, ...rules, 'weight ::= [1-9] [0-9]{0,2}', 'note ::= "\\"" [a-zA-Z0-9 ,.\'!?-]{0,100} "\\""'].join('\n');
  })();
  const SYSTEM = ['You turn a request about a workout plan into JSON. Only include what the person asked for; leave every other field out.', ...FIELDS.map((f) => `${f.k}: ${f.ask}${f.of ? `. From: ${f.of.join(', ')}` : ''}.`), NOTE].join('\n');
  const EXAMPLES = [
    ['I want bigger arms but my elbow hurts', '{"focus":["biceps","triceps"],"avoid_joints":["elbow"],"note":"More arm work, and easy on your elbow."}'],
    ['I only have half an hour three times a week and I want to get leaner', '{"goals":["fat"],"minutes":30,"days":3,"note":"Three 30-minute workouts with more walking to help you get leaner."}'],
    ['it is a breeze lately, and today I have to be out the door in 15', '{"today":"shorter","today_minutes":15,"gentle":false,"note":"A short one today, and a harder plan from your next workout."}'],
  ];
  function messages(text) {
    const out = [{ role: 'system', content: SYSTEM }];
    for (const [q, a] of EXAMPLES) out.push({ role: 'user', content: q }, { role: 'assistant', content: a });
    out.push({ role: 'user', content: String(text || '').slice(0, 400) });
    return out;
  }
  // A model's fields as a proposal: today's two become one, and what it left out is no change.
  function fromModel(x) {
    if (!x || typeof x !== 'object' || Array.isArray(x)) return null;
    const out = Object.assign(blank(), x);
    // ('none', 0 and 'yes'/'no': how Claude's schema writes them.)
    for (const f of FIELDS) { const v = out[f.k]; if (v === 'none' || v === 0) out[f.k] = null; else if (f.kind === 'yes' || f.kind === 'flag') out[f.k] = v === true || v === 'yes' ? true : f.kind === 'flag' && (v === false || v === 'no') ? false : null; }
    x = Object.assign({}, x, { today: out.today, today_minutes: out.today_minutes });
    for (const k of LISTS) if (!Array.isArray(out[k])) out[k] = [];
    const m = Number(x.today_minutes) > 0 ? Number(x.today_minutes) : null;
    out.today = x.today || m ? Object.assign({}, m ? { minutes: m } : x.today === 'shorter' ? { shorter: true } : null, x.today === 'easier' ? { easier: true } : null) : null;
    if (Array.isArray(x.weekdays)) out.weekdays = x.weekdays.length ? x.weekdays : null;
    return out;
  }
  // The on-device model's reading of a request, or null (not installed, or it didn't work out).
  async function ask(S, text, signal) {
    try {
      const llm = await GH.lazy('llm');
      if (!llm.available().ok || !GH.deviceCoach) return null;
      const id = GH.deviceCoach.pick(S, await llm.installed());
      if (!id) return null;
      await llm.load(id);
      const raw = await llm.chat(messages(text), { grammar: GRAMMAR, maxTokens: 240, temperature: 0.2, signal });
      return read(raw);
    } catch (e) { return null; }
  }
  // The grammar's JSON as a proposal, or null. The note comes last, so an answer cut off by the token
  // limit can still be read: its note is closed off.
  function read(raw) {
    const s = String(raw || '').trim();
    for (const tail of ['', '"}', '}', '"note":""}']) { try { return fromModel(JSON.parse(s + tail)); } catch (e) { /* try the next */ } }
    return null;
  }
  // A request read by the rules, and the words they didn't use by a model (more(text): resolves its
  // fields, or null): a request with two things in it gets both. Resolves { t, note, by } (by: whether
  // a model had a say).
  async function understand(S, text, more) {
    const raw = parse(text);
    const t = valid(S, raw);
    if (!more || (!empty(t) && !raw.left)) return { t, note: '', by: false };
    const got = await Promise.resolve(more(text)).catch(() => null);
    if (!got) return { t, note: '', by: false };
    const both = valid(S, merge(Object.assign({}, raw, { minutes: raw.minutes != null ? raw.minutes : raw.minutes_by ? (S.profile.minutes || 25) + raw.minutes_by : null, days: raw.days != null ? raw.days : raw.days_by ? S.profile.days + raw.days_by : null }), ground(got, text)));
    return { t: both, note: String(got.note || '').trim(), by: true };
  }

  GH.tailor = { parse, valid, empty, merge, plan, apply, undo, last, ask, read, fromModel, understand, FIELDS, asks, askOf, NOTE, schema, GRAMMAR, SYSTEM, messages, ground, blank };
})(typeof window !== 'undefined' ? window : globalThis);
