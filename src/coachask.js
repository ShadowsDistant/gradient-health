/* The built-in coach's answers (GH.coachAsk, and the questions' half of GH.coach): what a question is
 * about, and what a good coach would say to it from this person's own numbers and plan, worked out on
 * the phone with no model and no connection. It answers in the chat on its own ("Built-in"), stands
 * in when Claude or the on-device model can't, and is what the on-device model is given to word.
 *
 * - Reading: src/coachwords.js puts slang and slips right, TOPICS scores the words, and what the last
 *   answer was about carries over ("and last month?", "why?", "what about legs").
 * - Requests ("move tomorrow's to Saturday") go to src/coachacts.js first, which answers with a card.
 * - Answers are short: the answer first with its number in bold, then at most a sentence or two. Only
 *   what the phone knows; when it's thin, they say so and what to track.
 *
 * An emergency, self-harm and signs of an eating disorder come before all of it (src/safety.js), and
 * nobody under 18 or lean for their height is told how to lose weight (GH.health.noLoss).
 * A part of its own ('coachQa', scripts/build.mjs APP_CHUNKS), with Tailor and the actions. To change an
 * answer, add how it was asked to test/coachfixture.mjs first: test/coach-quality.mjs keeps the score.
 */
(function (G) {
  'use strict';
  const GH = G.GH || (G.GH = {});
  const C = GH.coach = GH.coach || {};
  const B = () => GH.brain;
  const H = () => GH.health;
  const M = () => GH.moves;
  const W = () => GH.coachWords;
  const WK = () => GH.coachWeek;
  const ACT = () => GH.coachActs;

  const WD = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const int = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const pct = (x) => `${Math.round(Math.abs(x) * 100)}%`;
  const hrs = (m) => B().fmtMin(Math.round(m));
  const list = (a) => WK().list(a);
  const low = (s) => WK().low(s);
  const cap = (s) => s.replace(/^(\*\*)?(.)/, (m, a, c) => (a || '') + c.toUpperCase());
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const days = (n) => (n === 7 ? 'a week' : n === 14 ? '2 weeks' : n % 7 === 0 && n > 7 ? `${n / 7} weeks` : plural(n, 'day'));
  const lbOf = (S) => (S.profile.units === 'kg' ? 'kg' : 'lb');
  const round = (v, d) => { const f = Math.pow(10, d || 0); return Math.round(v * f) / f; };
  const weight = (S, kg) => `${(S.profile.units === 'kg' ? kg : kg * B().LB_PER_KG).toFixed(1)} ${lbOf(S)}`;
  const kgText = (S, kg) => `${round(B().toUnit(kg, lbOf(S)) * 2) / 2} ${lbOf(S)}`;

  /* ================================================================== what it's about */
  const MUSCLE = { legs: /\b(legs?|thighs?|lower body|squats?)\b/, glutes: /\b(glutes?|butt|booty)\b/, chest: /\b(chest|pecs?)\b/, back: /\b(my back|back (?:muscles?|sets?|exercises?|work)|of back|upper back|lats?)\b/, shoulders: /\b(shoulders?|delts?)\b/, biceps: /\bbiceps?\b/, triceps: /\btriceps?\b/, arms: /\barms?\b/, abs: /\b(abs?|core|stomach)\b/, calves: /\bcalves|calf\b/ };
  const GROUP = { glutes: 'legs', calves: 'legs' };
  const ANYM = '(?:legs?|glutes?|chest|back|shoulders?|biceps?|triceps?|arms?|abs?|core|calves|muscles?)';
  const LIFT = '(?:lifts?|weights?|bench|squats?|curls?|deadlifts?|press(?:es)?|push ups?|pull ups?|rows?|planks?|lunges?|reps?|exercises?|bridges?|raises?|dips?)';
  // [topic, [[pattern, how strongly it points there]...]]: the topic with the most points answers; on a
  // tie, the first. Read against the words as src/coachwords.js writes them.
  const TOPICS = [
    ['works', [[/\b(?:what|which) (?:muscles?|muscle groups?|parts?)\b.*\b(?:work|works|train|trains|use|uses|hit|hits|target|targets|do|does)\b/, 14], [new RegExp(`\\b(?:do|does|will|is|are) (?!i\\b|my\\b|we\\b)(?:\\w+ ){1,4}(?:work|train|hit|target|good for|use)\\b.*\\b${ANYM}\\b`), 13]]],
    ['tired', [[/\b(?:feel|feeling|felt|am i|im|i am|so|always|why) (?:\w+ ){0,3}(?:tired|weak|drained|sluggish|exhausted|flat|worn out|run down|knackered|wiped)\b/, 14], [/\b(?:no|low|zero) energy\b/, 10]]],
    ['ill', [[/\b(?:a|the|my|this|got|bad|head|chest|have) (?:\w+ )?cold\b|\b(flu|fever|sick|ill|covid|virus|infection|cough(?:ing)?|sore throat|stomach bug|unwell|under the weather|throwing up|nauseous)\b/, 9]]],
    ['alcohol', [[/\b(beers?|wine|alcohol|drunk|hungover|hangover|booze|drinks|drinking|cocktails?|vodka|whisky|whiskey|pints?)\b/, 9], [/\b(?:a|one|two|few|couple of|any) drinks?\b/, 9]]],
    ['supps', [[/\b(creatine|supplements?|pre ?workout|vitamins?|bcaas?|fat burners?|steroids?|collagen|omega|magnesium|ashwagandha|protein powder)\b/, 9], [/\b(caffeine|coffee|energy drinks?|espresso|red bull)\b/, 9]]],
    ['bodies', [[/\b(arthritis|rheumat\w*|osteopor\w*|bone density|blood pressure|hypertension|wheelchair|diabet\w*|heart condition|heart disease|health conditions?|pregnan\w*|flare)\b/, 10], [/\b(my bones?|my age|too old|older|at \d\d)\b/, 7], [/\bsafe for\b/, 4]]],
    ['pain', [[/\b(hurts?|hurting|pain|pains|painful|injur\w*|killing me|tweaked|sprain\w*|strain\w*|pulled (?:a|my)|twinge|acting up)\b/, 7], [/\b(knees?|elbows?|wrists?|ankles?|hips?|neck|joints?|shoulders?|back)\b(?=.*\b(?:hurt|pain|ache|kill|sore|stiff|act))/, 3], [/\b(?:knees?|elbows?|wrists?|ankles?|hips?|neck|joints?|shoulders?|back)\b.*\b(?:feels?|feeling|is|are|felt) (?:\w+ )?(?:off|weird|funny|wrong|bad|dodgy|tweaky|clicky|clicking|unstable)\b/, 9]]],
    ['sore', [[/\b(sore|soreness|stiff|ach(?:e|es|ing|y))\b/, 8], [/\btight(?:ness)?\b/, 8], [/\b(?:legs?|arms?|abs|chest|glutes?|quads?|hamstrings?|calves|thighs?|muscles?|biceps?|triceps?|lats?|everything|body)\b.*\b(?:killing me|dead|jelly|wrecked|on fire|destroyed)\b/, 12]]],
    ['settings', [[/\b(remind(?:er|ers)?|notifications?|alarms?|dark mode|light mode|backup|export|password|account|log ?in|widgets?|haptics|vibration|sounds?)\b/, 9], [/\bdelete (?:all )?(?:my|the) (?:data|account|history|everything)\b|\breset (?:the app|everything|my data)\b/, 12], [/\bhow (?:do|can|to) (?:i |you )?(?:change|move|turn|set|delete|edit|switch|add|log|connect|share|undo|swap|cancel|start|skip|hide)\b(?! up\b)/, 9], [/\bwhere (?:is|are|do i|can i)\b/, 5], [/\bturn (?:on|off)\b/, 6]]],
    ['abs', [[/\bsix ?pack\b/, 10], [/\b(?:get|have|want|see|show|visible) (?:my |some |a )?(?:abs|six ?pack|flat (?:belly|stomach))\b/, 9], [/\b(abs|belly)\b/, 7], [/\bstomach\b/, 4]]],
    ['motivation', [[/\bmotivat\w*|\blazy\b/, 9], [/\b(?:dont|do not|not|cant|really dont) (?:really )?(?:feel like|feel up to|want to|be bothered|wanna)\b/, 9], [/\b(?:give up|giving up|whats the point|what is the point|discouraged|cant be bothered|hate working out)\b/, 8]]],
    ['plateau', [[new RegExp(`\\bwhy\\b.*\\b${ANYM}\\b.*\\b(?:arent|isnt|not|wont|dont|never) (?:\\w+ )?(?:grow\\w*|get\\w*|chang\\w*|improv\\w*|big\\w*)\\b|\\bwhy\\b.*\\b(?:arent|isnt|wont|dont|not)\\b.*\\b${ANYM}\\b.*\\b(?:grow\\w*|get\\w*|big\\w*|chang\\w*)\\b`), 14], [/\b(plateau\w*|stalled|stalling|stagnat\w*)\b/, 10], [/\bstuck\b/, 8], [new RegExp(`\\b${LIFT}\\b.*\\b(?:havent|hasnt|have not|not|wont|arent|isnt|never) (?:really )?(?:gone|going|go|went|moved|moving|move|changed|improved|budged?) ?(?:up|anywhere)?\\b|\\bsame weights?\\b.*\\b(?:weeks|ages|forever|months)\\b`), 14], [/\b(?:no|not (?:seeing|making|getting)|stopped|havent (?:seen|made)|cant see) (?:any |much |more )*(?:progress\w*|gains|results|stronger|anywhere|improv\w*|growing)\b/, 11]]],
    ['grow', [[new RegExp(`\\b(?:how|best way|tips?)\\b.*\\b(?:grow|build|bigger|tone|toned|get|strengthen|stronger|work|train|target)\\b.*\\b${ANYM}\\b`), 9], [new RegExp(`\\bbest (?:\\w+ )?(?:exercises?|moves?|workouts?) for\\b|\\b(?:exercises?|moves?) for (?:my |the |bigger |stronger )?${ANYM}\\b`), 10], [/\bhow (?:do|can|to) (?:i )?(?:build|gain|get|put on) (?:more |some )?(?:muscle|stronger|bigger|size|mass)\b/, 10]]],
    ['results', [[/\b(?:how long|when)\b.*\b(?:see|notice|get|look|take|results?|difference|change)\b.*\b(?:results?|difference|muscles?|change|abs|gains|bigger|stronger|show)\b/, 12], [/\bhow long (?:till|until|before|does it take)\b/, 5]]],
    ['harder', [[/\b(?:should|do) (?:i|we) (?:make|go|do|need|train|push)\b.*\b(?:harder|more|tougher)\b/, 9], [/\b(?:too easy|hard enough|challenging enough|harder plan)\b/, 7]]],
    ['missed', [[/\b(?:been|im|i am|were) (?:off|away|out|gone)\b.*\b(?:for|since) .*\b(?:weeks?|days|months?|while)\b/, 11], [/\b(?:missed|skipped|skip|skipping|miss|missing)\b/, 6], [/\bif i (?:miss|skip|dont|cant)\b/, 6], [/\b(?:havent|have not|didnt|not) (?:worked out|trained|exercised|lifted|been (?:training|working out|to the gym)|gone (?:to the gym|for a while|all week))\b/, 10], [/\b(?:forgot|failed|didnt manage|didnt get) (?:to|round to|around to) (?:work ?out|train|exercise|lift|do)\b|\bforgot (?:my|the|yesterdays|todays) (?:workout|session)\b/, 11], [/\bstart (?:all )?over\b|\bfell off\b|\boff track\b|\bbeen (?:off|away|gone|slacking)\b|\bback (?:after|from)\b|\b(?:get|getting|got|ease|easing|come|coming) back (?:into|to|in)\b|\bafter (?:a|my|the) (?:\w+ )?(?:break|layoff|gap|time off)\b/, 9]]],
    ['away', [[/\b(?:im|i am|we are|were) (?:off|going|flying|heading|away) (?:to|for|in) \w+.*\b(?:week|weekend|month|tomorrow|days?|monday|friday|saturday|sunday)\b/, 10], [/\b(vacation|holidays?|traveling|travel|trip|hotel|camping|cruise|festival|abroad|going away|on the road)\b/, 9], [/\b(?:week|weeks|days|month|fortnight|some time) off\b|\btak(?:e|ing) (?:a |some |the )?(?:\w+ )?(?:break|time off|week off)\b/, 12]]],
    ['streak', [[/\bstreak\b/, 10], [/\bfreeze\b/, 8], [/\bhabit\b/, 5]]],
    ['deload', [[/\bdeload\w*\b/, 11], [/\b(?:light|lighter|easy|easier|rest|recovery) week\b/, 9]]],
    ['sides', [[/\b(?:left|right) (?:arm|leg|side|bicep|hand|one)\b/, 7], [/\b(?:left|right) (?:arm|leg|side|bicep)\b.*\b(?:weaker|stronger|smaller|bigger|behind)\b|\b(?:weaker|stronger|smaller|bigger)\b.*\b(?:left|right)\b/, 10], [/\b(?:one|either|which|an?) (?:of my )?(?:arm|leg|side)s? (?:\w+ )?(?:weaker|stronger|smaller|bigger|behind)\b|\b(?:weaker|stronger) (?:side|arm|leg)\b|\bimbalance\w*|\buneven\b|\blopsided\b|\barm gap\b/, 10], [/\bgap\b/, 3]]],
    ['effort', [[/\b(?:cant|cannot|couldnt|didnt|dont|fail\w*) (?:to )?(?:quite )?(?:finish|complete|hit|reach|do|get|manage)\b.*\b(?:sets?|reps?|target)\b/, 13], [/\bto failure\b|\bfailure\b/, 9], [/\breps? left\b|\breps in reserve\b|\bin the tank\b/, 11], [/\bhow hard\b/, 9], [/\beffort\b/, 6], [/\b(?:burn|burns|burning)\b(?!.*\b(?:fat|calories)\b)/, 9], [/\bpush (?:myself|it|harder)\b/, 5]]],
    ['rest', [[/\b(?:rest|wait|break)\b.*\bbetween\b|\bbetween (?:sets|exercises|moves|rounds)\b/, 12], [/\bhow long\b.*\brest\b|\brest (?:time|times|period|periods|timer|longer|shorter|more|less|enough)\b/, 10]]],
    ['warmup', [[/\bwarm(?:ing)? ups?\b/, 11], [/\bcool downs?\b/, 9], [/\bstretch(?:es|ing)?\b/, 8], [/\bmobility\b/, 5]]],
    ['time', [[/\b(?:train|work ?out|exercise|lift|workout|gym)\w*\b.*\b(?:before bed|late|at night|in the (?:morning|evening)|empty stomach|fasted|before (?:breakfast|work)|after work)\b/, 10], [/\b(?:best|good|right|ideal|better) time\b/, 10], [/\bmornings?\b.*\b(?:evenings?|nights?|afternoons?)\b|\b(?:evenings?|nights?)\b.*\bmornings?\b/, 9], [/\bwhat time\b.*\b(?:work ?out|train|lift|exercise)\b/, 9], [/\bhow long should (?:my |a |i )?(?:workouts?|sessions?|work ?out|train)\b/, 9]]],
    ['best', [[/\bpersonal (?:records?|bests?)\b|\brecords?\b/, 10], [/\bone rep max\b|\bmax(?:es)?\b/, 8], [/\b(?:heaviest|strongest)\b/, 8], [/\bmost\b.*\bever\b/, 9], [new RegExp(`\\b(?:best|most) ${LIFT}\\b|\\bbest \\w+ ${LIFT}\\b`), 9], [/\bmy best\b/, 7], [/\bhow (?:much|many|heavy) (?!steps|sets|hours|days|calories|protein|workouts|minutes)(?:\w+ ){0,2}(?:can|could) i (?:\w+ )?(?:lift|bench|squat|curl|deadlift|press|row|do|hold)\b/, 9]]],
    ['load', [[/\b(?:i|we) (?:only |just )*(?:have|got|own)(?: only| just)? (?:\w+ ){0,3}(?:dumbbells?|kettlebells?|weights?)\b/, 9], [/\b\d{1,3}s\b.*\b(?:or|instead)\b|\b(?:use|lift|grab|take) the \d{1,3}s\b/, 10], [new RegExp(`\\b(?:go|use|lift|try|be|lifting|going) (?:heavier|lighter|up|down)\\b`), 9], [new RegExp(`\\bhow heavy\\b|\\b(?:right|best|good|correct|what|which) weights?\\b.*\\b(?:for|on)\\b|\\b(?:lift|use|go) heavy\\b`), 10], [/\b(?:what|which|how much|how many) (?:weight|weights|pounds|lbs|kg|kilos)\b(?=.*\b(?:use|lift|start|pick|choose|should|for|curl|squat|press|row)\b)/, 11], [/\b(?:go|going|move|moving|went|gone|move) up (?:in|a)? ?(?:weights?)?\b/, 6], [/\bup in weight\b|\b(?:increase|add|raise|up) (?:the |my |more )?weights?\b/, 10], [/\b(?:heavier|lighter) (?:dumbbells?|weights?|kettlebells?|ones?)\b/, 9], [/\btoo (?:light|heavy)\b/, 9], [/\bmy weights\b/, 7], [/\b(?:buy|need|get|invest in) (?:\w+ )?(?:dumbbells?|kettlebells?|weights|equipment|a bench)\b/, 9]]],
    ['changes', [[/\bwhy (?:did|have|are|do) my (?:weights?|reps?|sets?) (?:go|gone|going|change\w*)\b/, 6], [/\bwhat (?:did|have|has) (?:you|the app|the coach) (?:\w+ )?(?:chang\w*|do|done|adjust\w*|swap\w*)\b/, 11], [/\b(?:what|whats|anything) (?:has |have |is |was |else )?(?:chang\w*|different|new)\b/, 9], [/\bwhy (?:did|have|has|do|does) (?:you|the app|it|the plan|the coach|my (?:weights?|reps?|sets?|plan|workouts?|exercises?))\b/, 12], [/\b(?:you|the app|it) (?:changed|moved|swapped|added|dropped|removed|took)\b/, 7]]],
    ['sets', [[/\bhow many sets\b|\bsets\b.*\b(?:week|muscle|do i need|enough)\b/, 11], [new RegExp(`\\b(?:train|training|work|working|hit|hitting|doing|do|get|getting)\\b.*\\b${ANYM}\\b.*\\b(?:enough|too (?:much|little)|often)\\b|\\benough ${ANYM}\\b`), 11], [/\bneglect\w*|\bignor\w*|\bbehind on\b|\bundertrain\w*|\bwhich muscles?\b|\bwhat muscles?\b/, 10], [new RegExp(`\\b(?:few|many|much|little|no|less|more) ${ANYM}\\b`), 7], [new RegExp(`\\bwhen\\b.*\\b(?:work|working|train|training|hit|do|doing)\\b.*\\b${ANYM}\\b`), 12], [/\bsets\b|\bvolume\b/, 5]]],
    ['strength', [[/\bstronger\b/, 9], [/\b(?:numbers|stats|lifts|weights)\b.*\b(?:up|down|improv\w*|better|worse)\b/, 9], [new RegExp(`\\b(?:how is|how are|hows|is|are|has|have) (?:my |the )?(?:\\w+ ){0,2}${LIFT}\\b.*\\b(?:coming (?:along|on)|doing|going|looking|getting on|improved?|progressed)\\b`), 10], [/\b(?:strength|progress\w*|improv\w*|getting better|gains)\b/, 7], [new RegExp(`\\b${LIFT}\\b.*\\b(?:going up|gone up|better|improv\\w*|up|down|worse|weaker)\\b|\\b(?:up|down|worse|weaker|dropped)\\b.*\\b${LIFT}\\b`), 8], [/\b(?:is|are) (?:it|this|these|any of this)\b.*\bwork(?:ing)?\b/, 9], [/\b(?:muscles?|bigger|grow(?:ing)?)\b/, 3], [/\blost? (?:strength|muscle)\b|\bweaker\b/, 9]]],
    ['week', [[/\b(?:how many|any) (?:workouts?|sessions?|more)?\b.*\b(?:left|remaining|to go|still to)\b/, 15], [/\b(?:did|have) i (?:miss(?:ed)?|skip(?:ped)?)\b.*\b(?:any|workouts?|sessions?|month|week)\b/, 16], [/\bhow (?:am|are) (?:i|we|things) (?:doing|going|getting on)\b|\bhow is (?:it|everything|my training|training|the plan) going\b|\bhow (?:was|is|did) my (?:week|training|month)\b/, 11], [/\bhow many (?:workouts?|sessions?|times|days)\b.*\b(?:done|did|have i|do i|week|month|missed|trained|worked|so far)\b/, 12], [/\b(?:was|am|were|have) i (?:been )?(?:\w+ )?(?:late|behind|on track|on time|keeping up)\b/, 11], [/\bcompletion\b|\bcompliance\b|\battendance\b|\bworkout (?:rate|score|stats?)\b/, 10], [/\bconsisten\w*|\b(?:week|month) so far\b|\b(?:summary|overview|recap|report card)\b/, 9], [/\bdone this week\b/, 7]]],
    ['cardio', [[/\b(?:running|run|jogging|walking|walk|cycling|swimming|hiit|intervals)\b.*\b(?:better|or|vs|versus|instead|than)\b.*\b(?:running|run|jogging|walking|walk|cycling|swimming|hiit|weights|lifting)\b/, 13], [/\bactive minutes?\b/, 11], [/\b(?:cardio|aerobic|zone 2)\b/, 8]]],
    ['kinds', [[/\b(?:why|what are|what is|whats)\b.*\b(?:intervals?|hiit|circuits?|flows?|exercise snacks?|walks?)\b/, 9]]],
    ['today', [[/\b(?:today|workout|session|it|that)\b.*\b(?:was|felt) (?:\w+ )?(?:hard|tough|brutal|easy|rough|a killer)\b/, 11], [/\b(?:is|was) (?:it|today|this) (?:meant to be |supposed to be )?(?:an? |my )?(?:rest|light|easy|off|free) day\b/, 14], [/\b(?:how come|why)\b.*\b(?:only|just|fewer|less)\b.*\b(?:sets?|exercises?|reps?|minutes)\b/, 13], [/\bwhy\b.*\b(?:today|todays|so|it|this|workout|session)\b.*\b(?:light|lighter|easy|easier|short|shorter|small|smaller|less|fewer|different|little)\b|\bwhy so (?:short|light|easy|few)\b/, 11], [/\b(?:is|was) (?:today|this)\b.*\b(?:light|lighter|easy|easier|short|rest)\b/, 9], [/\b(?:take|took|taken|taking|cut|drop|dropped|remove|removed|less|fewer)\b.*\bsets?\b/, 13], [/\b(?:what|whats)\b.*\b(?:today|todays|tonight|right now|do first|start with)\b/, 9], [/\bwhy (?:this|these|am i doing|do i have|are we doing)\b/, 7], [/\btodays?\b/, 5], [/\b(?:do|should) i (?:have to |need to |still )?(?:work ?out|train|exercise|lift)\b/, 4], [/\bfeel check\b|\breadiness\b/, 8]]],
    ['next', [[/\b(?:rest|light|off|free|easy) days?\b/, 9], [/\bdays? off\b/, 7], [/\btomorrows?\b/, 8], [/\bnext (?:workouts?|sessions?|training|one|time|up)\b|\b(?:what|whats)(?: is)? next\b|\b(?:upcoming|coming up)\b/, 11], [/\bday after\b/, 9], [/\bnext weeks?\b/, 7], [/\b(?:this|rest of (?:the|my)) weeks?\b/, 3], [/\b(?:my|the) (?:plan|schedule|week|split|routine|program)\b/, 4], [/\bwhen (?:do|am|is|will|should)\b.*\b(?:work ?out|workout|train|training|next|lift|session)\b/, 9], [/\b(?:work(?:ing)? ?out|training|train|workout|on|for|doing) (?:\w+ )?(?:on )?(?:mon|tues|wednes|thurs|fri|satur|sun)days?\b/, 8], [/\b(?:mon|tues|wednes|thurs|fri|satur|sun)days?\b/, 4]]],
    ['sleep', [[/\b(?:wak(?:e|es|ing)|woke|awake|toss\w*|restless|lie in|nightmares?)\b/, 9], [/\bcant (?:fall asleep|switch off)\b/, 9], [/\b(?:sleep|slept|sleeping|bedtime|insomnia|naps?)\b/, 9], [/\blast night\b/, 3], [/\b(?:tired|exhausted|fatigued?)\b/, 4], [/\b(?:7|8|seven|eight) hours\b/, 6]]],
    ['steps', [[/\bsteps?\b(?! ups?\b)/, 9], [/\bmov(?:e|ing) (?:enough|more)\b|\bactive enough\b|\bwalk(?:ed|ing)? (?:enough|more|much|a lot)\b|\bhow (?:much|far) (?:\w+ ){0,3}walk(?:ed|ing)?\b/, 9], [/\b(?:walk|walking|walks)\b/, 5]]],
    ['water', [[/\b(?:water|hydrat\w*|thirsty|dehydrat\w*)\b/, 9]]],
    ['protein', [[/\bprotein\b/, 10], [/\bshakes?\b/, 6]]],
    ['food', [[/\b(?:calories?|macros?|nutrition|diet|carbs?)\b/, 9], [/\b(?:eat|eating|food|meals?|hungry|snacks?)\b/, 7], [/\b(?:breakfast|lunch|dinner|supper|brunch|recipes?|dessert|sugar|pizza|chocolate|junk)\b/, 9]]],
    ['weight', [[/\bhow much do i weigh\b|\b(?:weigh|weighed|scale)\b/, 9], [/\bmy (?:body )?weight\b(?!s)/, 8], [/\bweight (?:going|trend\w*|down|up|loss|gain|goal|this|since)\b/, 7], [/\b(?:lose|losing|lost|gain|gaining)\b.*\b(?:weight|fat|pounds|lbs|kg|kilos)\b/, 9], [/\b(?:bulk|bulking|cut|cutting)\b(?! sets?)/, 6], [/\b(?:fat|waist|slim|skinny|lean)\b/, 5], [/\bweight\b/, 4]]],
    ['heart', [[/\bheart(?: ?rate)?\b|\bpulse\b|\bbpm\b/, 8], [/\bhrv\b/, 11], [/\bresting\b/, 4], [/\brecover(?:y|ed|ing)?\b/, 5]]],
    ['focus', [[/\bfocus\b/, 9], [/\bwhat should i\b.*\b(?:work on|improve|do better|change)\b/, 9], [/\b(?:advice|tips?)\b/, 6], [/\bwhat should i do\b/, 3], [/\bbetter\b/, 2]]],
    ['help', [[/^ (?:no|nah|nope|never mind|nevermind|not now|no thanks|all good|im good|leave it)(?: thanks| thank you| its fine| for now)? $/, 12], [/^ (?:hi|hey|hello|yo|sup|hiya|morning|good (?:morning|evening|afternoon))\b(?= *$| (?:there|coach|again))/, 9], [/\bwhat can (?:you|i)\b(?: (?:do|ask|help))?/, 9], [/\bwho (?:are|made|built|is) (?:you|this)\b|\bare you (?:a|an|real|human|ai|chatgpt|claude|gemini|siri|\w*gpt|alexa)\b|\bwhat (?:ai|model) are you\b|\bhow (?:do|does) (?:you|this) work\b/, 9], [/^ (?:great |ok |okay |cool |nice )*(?:thanks|thank you|cheers|cool|nice|great|awesome|perfect|ok|okay|got it|good to know|love it)\b(?: \w+){0,3} *$/, 9], [/^ help(?: me)? *$/, 9]]],
  ];
  const ONLY_SMALL = 4; // fewer points than this isn't about anything
  function score(t) {
    let best = null, top = 0;
    for (const [id, rules] of TOPICS) {
      let s = 0;
      for (const [re, w] of rules) if (re.test(t)) s += w;
      if (s > top) { top = s; best = id; }
    }
    return { topic: top >= ONLY_SMALL ? best : null, s: top };
  }

  /* ---------------------------------------------------------------- an exercise by name */
  const one = (w) => (/(?:ches|shes|xes)$/.test(w) ? w.slice(0, -2) : /(?:ss|us)$/.test(w) ? w : w.replace(/s$/, ''));
  const joined = (s) => s.replace(/\b(push|pull|chin|sit|step) ups?\b/g, '$1up').replace(/\bdead ?lifts?\b/g, 'deadlift').replace(/\b(high|good) (knee|morning)s?\b/g, '$1$2');
  const tokens = (s) => joined(String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ')).split(' ').filter(Boolean).map(one);
  const DULL = new Set(['door', 'belly', 'body', 'muscle', 'a', 'an', 'the', 'on', 'in', 'of', 'with', 'to', 'and', 'for', 'at', 'up', 'down', 'sec', '3', '2', '1', '5', 'no', 'weight', 'weighted', 'hand', 'bent', 'straight', 'extended', 'apart', 'seat', 'couch', 'wall', 'chair', 'top', 'raised', 'dumbbell', 'kettlebell', 'barbell', 'band', 'machine', 'cable', 'loaded', 'lowering', 'return', 'hold', 'set', 'step', 'body', 'arm', 'leg', 'single', 'one', 'two', 'side', 'back', 'chest', 'shoulder', 'knee', 'hip', 'overhead', 'lying', 'standing', 'walk', 'easy', 'slow', 'rest', 'test', 'foot', 'feet', 'high', 'low', 'row', 'lift', 'press', 'fast', 'incline', 'both', 'test']);
  let INDEX = null;
  function index() {
    if (INDEX) return INDEX;
    const seen = {};
    INDEX = Object.values(M().MOVES).filter((m) => m.name && m.id !== 'walk').map((m) => {
      const [base, ...more] = m.name.split(',');
      const b = tokens(base), x = tokens(more.join(' '));
      for (const w of new Set(b)) seen[w] = (seen[w] || 0) + 1;
      return { id: m.id, base: b, more: x, head: b[b.length - 1] };
    });
    INDEX.seen = seen;
    return INDEX;
  }
  // The exercises some words name, the closest first: "lunges" is every lunge, "close grip push ups"
  // the close-grip ones. [] when they name none ("legs", "the chair").
  function movesIn(text) {
    const t = new Set(tokens(text));
    const out = [];
    for (const m of index()) {
      const hit = m.base.filter((w) => t.has(w));
      if (!hit.length) continue;
      const head = t.has(m.head);
      const telling = hit.filter((w) => !DULL.has(w));
      const plain = (t.has('bench') && m.base.includes('bench') && m.base.includes('press')) || (t.has('squat') && m.base.includes('squat'));
      // Its last word ("curl", "bridge"), unless that says little on its own ("row", "hold"); or a word
      // only a few exercises have ("goblet").
      if (!(head && (!DULL.has(m.head) || ((m.head === 'row' || m.head === 'press') && t.has(m.head)) || hit.length > 1)) && !plain && !telling.some((w) => INDEX.seen[w] <= 6 && w.length > 3)) continue;
      const s = hit.length * 2 + (head ? 2 : 0) - (m.base.length - hit.length) * 0.4 - m.more.filter((w) => !t.has(w)).length * 0.25 + m.more.filter((w) => t.has(w) && !DULL.has(w)).length;
      out.push({ id: m.id, s });
    }
    if (!out.length) return [];
    const top = Math.max(...out.map((x) => x.s));
    // ("Curls" is every curl; "single-leg bridge" only the single-leg bridges.)
    const wide = t.size && [...t].filter((w) => index().seen[w]).length <= 1;
    return out.filter((x) => x.s >= (wide ? Math.min(2, top) : top - 1.3)).sort((a, b) => b.s - a.s).map((x) => x.id);
  }
  // Of several, the one this person knows: in the plan this week or next, else where they are on its
  // ladder, else the plainest.
  const PLAIN = { plank: 'core_plank', squat: 'sq_bw', lunge: 'sq_lunge', curl: 'curl_std', deadlift: 'hg_sldl', bench: 'bench_bb', crunch: 'abl_crunch' };
  function mine(S, day, ids, t) {
    if (!ids.length) return null;
    // ("How do I do a push-up" is the push-up, whichever version the plan is on.)
    if (t) { const w = new Set(tokens(t)), x = index().find((m) => m.id === ids[0]); if (x && !x.more.length && x.base.every((q) => w.has(q))) return ids[0]; }
    const plan = ACT() ? ACT().planned(S, day).map((x) => x.it.moveId) : [];
    const at = Object.values(S.prog || {}).map((st) => st && st.rung);
    return ids.find((id) => plan.includes(id)) || (t && Object.keys(PLAIN).filter((k) => new Set(tokens(t)).has(k)).map((k) => PLAIN[k]).find((id) => M().MOVES[id])) || ids.find((id) => at.includes(id)) || ids[0];
  }

  /* ---------------------------------------------------------------- over what time */
  const SPANS = [
    ['yesterday', /\byesterdays?\b|\blast night\b/], ['today', /\btoday\b|\btonight\b/], ['lastweek', /\b(?:last|previous) week\b|\bweek before\b/],
    ['month', /\b(?:last|this|past|a|the|over the) (?:\w+ )?months?\b|\b(?:4|four|3|three) weeks\b|\b(?:30|28) days\b|\bmonthly\b/], ['quarter', /\b(?:2|3|two|three|few|several|6|six) months\b|\bthis year\b|\bso far this year\b|\b90 days\b/],
  ];
  const spanOf = (t) => (SPANS.find(([, re]) => re.test(t)) || [null])[0];
  // [from, to, in words, its usual to compare with] for a span (null: the last 7 days).
  function window7(day, span) {
    if (span === 'lastweek') { const ws = B().weekStart(day); return [ws - 7, ws - 1, 'last week', [ws - 35, ws - 8]]; }
    if (span === 'month') return [day - 27, day, 'over the last 4 weeks', [day - 55, day - 28]];
    if (span === 'quarter') return [day - 89, day, 'over the last 3 months', null];
    return [day - 6, day, 'over the last 7 days', [day - 34, day - 7]];
  }

  /* ---------------------------------------------------------------- reading a question */
  const FOLLOW = /^ (?:and|what about|how about|but|ok|okay|so|why|how come|really|is (?:that|it|this)|are those|since|over|last|this|compared|versus|vs|yesterday|today|tomorrow|tell me more|more|go on|what else|then|same for|the day)\b/;
  // prev: what was said just before ({ q, topic, span, about }), for a follow-up.
  function read(S, day, q, prev) {
    const raw = ` ${String(q || '').toLowerCase().replace(/[^a-z0-9.]+/g, ' ').trim()} `;
    let t = W().flat(W().fix(q)), r = score(t);
    // (A word that's spelled right but near one the coach knows may have been "put right" too far: the
    // words as typed have their say when they say more.)
    const r0 = score(raw);
    if (r0.s > r.s + 3) { t = raw; r = r0; }
    const n = t.trim().split(/\s+/).filter(Boolean).length;
    let span = spanOf(t), topic = r.topic;
    const muscle = Object.keys(MUSCLE).find((k) => MUSCLE[k].test(t)) || null;
    const HOW = /\b(?:how (?:do|to|should|can|does)(?: (?:i|you|one|we))?|show me|form|technique|properly|correctly|right|what is an?|what are|what is|explain|demo)\b/;
    const ids = topic === 'pain' || topic === 'sore' ? [] : movesIn(t);
    // "How do I do a split squat", "what's a goblet squat", "am I doing planks right": the move itself.
    if (ids.length && HOW.test(t) && !['best', 'rest', 'load', 'sets', 'settings', 'effort', 'plateau', 'strength', 'missed', 'changes'].includes(topic) && !/\b(?:how many|how much|how long|how often|better)\b/.test(t)) topic = 'how';
    else if (ids.length && /\bhow (?:do|to|should|can)\b.*\bdo\b/.test(t) && topic !== 'rest') topic = 'how';
    const about = { move: ids, muscle: muscle || (prev && ['sets', 'strength', 'grow'].includes(prev.topic) && n <= 4 && /\bback\b/.test(t) ? 'back' : null) };
    let follow = false;
    const P = prev && prev.topic ? prev : null;
    // ("How do I keep it", "why does that matter": it's whatever was last talked about.)
    const it = /\b(?:it|that|this|them|those|these)\b/.test(t) && !/\btoday\b/.test(t);
    if (P && (FOLLOW.test(t) || n <= 3 || it) && n <= 8 && !GH.safety.of(q)) {
      const why = /^ (?:but |and |ok |so )*(?:why|how come)\b/.test(t) || /\bmatter\b/.test(t);
      const own = topic && r.s >= 7 && !(why && (topic === P.topic || (it && /\bmatter\b/.test(t))));
      // A day or a span on its own isn't a subject ("and yesterday?", "since last month?").
      const timeOnly = ['today', 'next', 'sleep'].includes(topic) && r.s < 12 && !/\b(?:sleep|slept|workout|train|plan|session)\b/.test(t) && P.topic !== 'next' && P.topic !== 'today';
      if (P.topic === 'how' && ids.length) { topic = 'how'; follow = true; } else if (P.topic === 'next' && /\b(?:day after|then|after that|tomorrow|(?:mon|tues|wednes|thurs|fri|satur|sun)day)\b/.test(t)) { topic = 'next'; follow = true; } else if (!own || timeOnly) {
        topic = P.topic; follow = true;
        if (!span && !about.muscle) span = P.span || null;
        if (!ids.length && !about.muscle && P.about) Object.assign(about, { move: P.about.move || [], muscle: P.about.muscle || null });
      }
      if (follow) { about.why = why || /\bwhat for\b/.test(t); about.good = /\b(?:is|are) (?:that|it|this|those|these)(?: \w+)? (?:good|ok|okay|bad|normal|enough|healthy|fine|alright)\b|^ (?:good|normal|enough) $/.test(t); about.more = /\b(?:more|go on|what else)\b/.test(t); about.after = P.about && P.about.day != null ? P.about.day : null; }
    }
    return { q: String(q || ''), t, topic, s: r.s, span, about, follow, n };
  }
  function topicOf(q) {
    const first = GH.safety ? GH.safety.of(q) : null;
    return first || read(null, 0, q, null).topic;
  }
  const YES_NO = /^ (?:so |and |but |ok )*(?:am|is|are|do|does|did|have|has|was|were|will|should|can|could)\b/;
  // "Yes." or "No." in front, when the question was one to answer that way round.
  const yn = (t, yes) => (YES_NO.test(t) ? (yes ? 'Yes. ' : 'No. ') : '');

  /* ================================================================== how lifts have gone */
  // Each lift's best in the last two weeks against its best about a month before (or in the first two
  // weeks, for someone newer): the estimated max where it has a weight, else the reps or seconds.
  // { rose, held, fell: [{ fam, id, group, name, text, r }], since (in words), thin (too early) }.
  function lifts(S, day) {
    const logs = (S.log || []).filter((l) => l.type === 'workout' && l.checkedIn && l.day <= day && (l.items || []).length);
    const out = { rose: [], held: [], fell: [], since: '', thin: false, n: 0 };
    if (!logs.length) return Object.assign(out, { thin: true });
    const first = Math.min(...logs.map((l) => l.day));
    const from = day - 13, to = Math.min(from - 1, Math.max(day - 28, first + 13)), back = to - 27;
    if (day - first < 17) return Object.assign(out, { thin: true });
    out.since = day - 28 >= first + 13 ? 'a month ago' : 'your first two weeks';
    const best = (a, z) => {
      const m = {};
      for (const l of logs) {
        if (l.day < a || l.day > z) continue;
        for (const it of l.items) {
          const mv = M().MOVES[it.moveId];
          const fam = it.fam && M().LADDERS[it.fam] ? it.fam : mv && mv.family;
          if (!mv || !fam || !M().LADDERS[fam] || it.kind === 'extra' || mv.group === 'mobility') continue;
          for (const s of it.sets || []) {
            if (!(s && s.amount > 0)) continue;
            const kg = s.load > 0 ? s.load : 0, v = kg ? kg * (1 + Math.min(30, s.amount) / 30) : s.amount;
            const k = `${fam}:${it.moveId}`;
            if (!m[k] || v > m[k].v) m[k] = { fam, id: it.moveId, mv, v, kg, n: s.amount };
          }
        }
      }
      return Object.values(m);
    };
    const now = best(from, day), then = best(back, to);
    const rung = (x) => { const r = M().LADDERS[x.fam].rungs, i = r.indexOf(x.id); return i >= 0 ? i : r.findIndex((id) => (M().ONE_ARM15 || {})[id] === x.id); };
    for (const fam of new Set(now.map((x) => x.fam))) {
      const a = then.filter((x) => x.fam === fam), z = now.filter((x) => x.fam === fam);
      if (!a.length) continue;
      const lad = M().LADDERS[fam], unit = (x) => (x.mv.timed ? 's' : 'reps');
      const row = (x, text, r) => ({ fam, id: x.id, group: x.mv.group, name: low(x.mv.name), text, r });
      const same = z.filter((x) => a.some((y) => y.id === x.id && (y.kg > 0) === (x.kg > 0))).sort((x, y) => y.v - x.v)[0];
      if (same) {
        const was = a.find((y) => y.id === same.id), r = same.v / was.v;
        const u = (kg) => round(B().toUnit(kg, lbOf(S)));
        const text = same.kg ? (Math.abs(same.kg - was.kg) < 0.05 ? `${low(same.mv.name)} ${was.n} to ${same.n} reps` : lad.gym ? `${low(same.mv.name)} ${u(was.v)} to ${u(same.v)} ${lbOf(S)} (estimated max)` : `${low(same.mv.name)} ${u(was.kg)} to ${u(same.kg)} ${lbOf(S)}`) : `${low(same.mv.name)} ${was.n} to ${same.n} ${unit(same)}`;
        (r > 1.03 ? out.rose : r < 0.97 ? out.fell : out.held).push(row(same, text, r));
      } else if (!lad.gym) {
        // A harder version since: that's a rise, whatever the reps.
        const x = z.sort((p, q) => rung(q) - rung(p))[0], y = a.sort((p, q) => rung(q) - rung(p))[0];
        if (rung(x) > rung(y)) out.rose.push(row(x, `${low(y.mv.name)} up to ${low(x.mv.name)}`, 1.2));
      }
    }
    for (const k of ['rose', 'held', 'fell']) out[k].sort((x, y) => (k === 'fell' ? x.r - y.r : y.r - x.r));
    out.n = out.rose.length + out.held.length + out.fell.length;
    return out;
  }
  // How they've gone in a word or two: what the answer opens with, and the on-device model's.
  const gist = (up, same, down) => (up && up >= (up + same + down) / 2 ? 'Yes' : up ? (same > down ? 'Mostly steady' : 'Mixed') : down > same ? 'Not right now' : 'Not yet');
  // The best ever for a move: { kg, n, day, max (estimated, a gym lift's) } or null.
  function bestOf(S, day, id) {
    let b = null;
    for (const l of S.log || []) {
      if (l.type !== 'workout' || !l.checkedIn || l.day > day) continue;
      for (const it of l.items || []) {
        if (it.moveId !== id) continue;
        for (const s of it.sets || []) { if (!(s && s.amount > 0)) continue; const kg = s.load > 0 ? s.load : 0; if (!b || kg > b.kg + 0.01 || (Math.abs(kg - b.kg) < 0.01 && s.amount > b.n)) b = { kg, n: s.amount, day: l.day }; }
      }
    }
    if (b && b.kg) { const st = Object.values(S.prog || {}).find((x) => x && x.e1rm && x.e1rm[id]); const h = st && (st.e1rm[id].hist || []); if (h && h.length) b.max = Math.max(...h.map((x) => x[1])); }
    return b;
  }
  const bestText = (S, id, b) => { const m = M().MOVES[id]; return `${low(m.name)} ${b.kg ? `${kgText(S, b.kg)} for ${b.n}` : `${b.n}${m.timed ? ' s' : ' reps'}`}${b.max ? ` (about ${round(B().toUnit(b.max, lbOf(S)))} ${lbOf(S)} for one)` : ''}`; };

  /* ================================================================== the answers */
  const thinking = (S) => S.profile.workouts === false;
  const OFF = 'Workouts are turned off, so there\'s no plan to talk about. Turn them on in Settings and I\'ll build one around your goals.';
  const yet = (S, day) => B().tally(S, day, B().weekStart(day));
  const month = (S, day) => B().tally(S, day, day - 28);
  const groupOf = (k) => GROUP[k] || k;
  // The rows of a comparison someone asked about: the exercise they named, else its ladder; else the
  // muscle; else all.
  const chosen = (L, ids, k) => {
    if (!ids.length) return (a) => (k ? a.filter(inGroup(k)) : a);
    const all = L.rose.concat(L.held, L.fell), exact = all.some((r) => ids.includes(r.id)), fam = new Set(ids.slice(0, 4).map((id) => (M().MOVES[id] || {}).family));
    return (a) => a.filter((r) => (exact ? ids.includes(r.id) : fam.has(r.fam)));
  };
  const inGroup = (k) => (x) => (k === 'arms' ? ['biceps', 'triceps'].includes(x.group) : x.group === groupOf(k));
  // A day's workout in a sentence's worth of words: "**arms and legs**, about 25 min".
  const named = (x) => `**${low(x.title)}**${x.minutes ? `, about ${x.minutes} min` : ''}`;
  const movesText = (x, n) => { const m = [...new Set(x.moves.map(WK().move))]; return list(m.slice(0, n || 4)) + (m.length > (n || 4) ? ' and more' : ''); };
  const nextText = (S, day, lead) => { const w = WK().week(S, day); return w && w.next ? `${lead || 'Next'} is **${low(w.next.title)}** ${WK().when(day, w.next.day)}${w.next.minutes ? `, about ${w.next.minutes} min` : ''}.` : ''; };
  // The session for the next workout (today's when there is one): what "my weights", "my rest" mean.
  function soon(S, day) { const w = WK().week(S, day); const x = w && (w.left[0] || w.nextWeek[0]); return x ? x.session : null; }
  // Why today's session is smaller, each reason in a few words. [] when it's the full one.
  function lighter(S, s) {
    const out = [], r = s.readiness || {}, why = (k) => (r.reasons || []).find((x) => x.kind === k);
    const ask = B().askedOf(S, s.day);
    if (why('sleep')) { const m = (S.health.days[s.day] || {}).sleepMin; out.push(`one set less on each exercise, because you slept ${m != null ? hrs(m) : 'under 5 hours'}`); } else if (r.minus && r.low) out.push(`one set less on each exercise: ${low(((r.reasons || []).find((x) => ['rhr', 'hrv', 'feel'].includes(x.kind)) || {}).text || 'your body needs it').replace(/\.$/, '')}`);
    else if (why('asked')) out.push('one set less on each exercise, as you asked');
    if (why('exercise')) out.push(`easier on your legs after ${low(why('exercise').text.split(' logged')[0])}`);
    if (ask && ask.minutes) out.push(`cut to about ${ask.minutes} minutes, as you asked`);
    if (s.phase && s.phase.deload) out.push('a lighter week, about 40% fewer sets, so you come back fresher');
    if (s.comeback && s.items.some((it) => it.load && it.load.kg != null && B().isGymFam(it.fam) && !it.load.guess)) out.push(`weights about ${Math.round((1 - s.comeback.mult) * 100)}% lighter after ${days(s.comeback.days)} off`);
    if (s.phase && s.phase.onramp) out.push(s.phase.idle ? `about ${Math.round((1 - s.phase.mult) * 100)}% fewer sets this week while you ease back in${s.comeback ? ` after ${days(s.comeback.days)} off` : ''}` : 'fewer sets while your first weeks build up');
    return out;
  }
  // When each muscle group of a session last trained, in words, the longest ago first.
  function since(S, day, s) {
    const last = {};
    for (const l of S.log) if (l.type === 'workout' && l.checkedIn && l.day < day) for (const it of l.items || []) if (it.sets && it.sets.length) { const g = it.group || (M().MOVES[it.moveId] || {}).group; if (g) last[g] = Math.max(last[g] || 0, l.day); }
    const gs = [...new Set((s.items || []).filter((it) => !it.skill).map((it) => it.group))].filter((g) => last[g] && B().GROUP_NAME[g]).sort((a, b) => last[a] - last[b]);
    const g = gs[0];
    return g ? `${cap(String(B().GROUP_NAME[g]).toLowerCase())} last trained ${day - last[g] === 1 ? 'yesterday' : `${day - last[g]} days ago`}.` : '';
  }
  const KIND_WHY = {
    intervals: 'Intervals build your fitness in less time than steady cardio: short efforts with easy breaks between.', walk: 'Walks build your base fitness and your heart without tiring you out for strength days.',
    flow: 'A flow loosens what strength work and sitting tighten, and it\'s easy enough to do any day.', core: 'A core session trains your middle on a day your other muscles rest.', balance: 'Balance work keeps you steady on your feet.',
  };
  const GOALWORD = { endurance: 'getting fitter', fat: 'your goal', strength: 'getting stronger', mobility: 'moving better', consistency: 'staying consistent', abs: 'your abs', arms: 'your arms', chest: 'your chest', legs: 'your legs', back: 'your back' };
  const topGoal = (S) => GOALWORD[(S.profile.goals || [])[0]] || 'your goals';

  // A muscle as its name in a sentence; a move's, the ones it's for first.
  const muscleName = (m) => String((GH.body && GH.body.NAME[m]) || m).toLowerCase();
  const ANSWER = {
    works(S, day, x) {
      const id = mine(S, day, x.about.move || [], x.t), m = id && M().MOVES[id];
      if (!m) return ANSWER.sets(S, day, x);
      const k = x.about.muscle || (/\bback\b/.test(x.t) ? 'back' : null), ms = m.muscles || [], of = GH.body ? GH.body.GROUP_OF : {};
      const hit = k && ms.find((u) => u === k || of[u] === groupOf(k) || (k === 'arms' && ['biceps', 'triceps'].includes(of[u])));
      const main = ms.slice(0, 2).map(muscleName), rest = ms.slice(2, 4).map(muscleName), nm = WK().move(m.name);
      const what = `${cap(nm)}${/s$/.test(nm) ? '' : 's'} mainly work your **${list(main)}**${rest.length ? `, with your ${list(rest)} helping` : ''}.`;
      return `${k && YES_NO.test(x.t) ? (!hit ? 'No. ' : ms.indexOf(hit) < 2 ? 'Yes. ' : 'A bit. ') : ''}${what}${k && !hit ? ` Say "more ${k}" and I'll give ${/s$/.test(k) ? 'them' : 'it'} more work.` : ''}`;
    },
    // Low on energy: what their own numbers say about it, the likeliest first.
    tired(S, day, x) {
      const h = H(), f = GH.coach.facts(S, day), b = B(), last = h.value(S, 'sleepMin', day), out = [];
      const short7 = f.sleep7.n >= 3 && f.sleep7.avg < 420;
      if (last != null && last < 360) out.push(`you slept **${hrs(last)}** last night`);
      if (short7) out.push(`you average ${hrs(f.sleep7.avg)} a night this week`);
      if (f.rhr7.n && f.rhrBase.n >= 7 && f.rhr7.avg - f.rhrBase.avg >= 5) out.push(`your resting heart rate is ${Math.round(f.rhr7.avg - f.rhrBase.avg)} above your usual, which can mean a bug coming on`);
      if (f.goal && f.proteinDays >= 3 && f.proteinHit < f.proteinDays / 3) out.push('you\'ve been eating less protein than your goal');
      const t = thinking(S) ? null : WK().day(S, day, day);
      const go = t && t.kind === 'workout' ? ' Start your workout and see how the first exercise feels, or ask me to make today easier.' : '';
      if (out.length) return `${/\bsleep\b/.test(x.t) ? (short7 || (last != null && last < 360) ? 'Probably, yes: ' : 'Partly: ') : 'Likely why: '}${list(out.slice(0, 2))}.${go}`;
      const slept = f.sleep7.n ? `you average **${hrs(f.sleep7.avg)}** of sleep this week` : '';
      return `${/\bsleep\b/.test(x.t) ? 'Probably not: ' : 'Your numbers don\'t show why: '}${[slept, f.rhr7.n ? `your resting heart rate is normal at ${Math.round(f.rhr7.avg)}` : ''].filter(Boolean).join(' and ') || 'I don\'t have your sleep or heart rate to go by'}. Food, stress and a run of hard days do it too.${go} If it goes on for weeks, see a doctor.`;
    },
    today(S, day, x) {
      if (thinking(S)) return OFF;
      if (/\b(?:was|felt) (?:\w+ )?(?:hard|tough|brutal|easy|rough|a killer)\b/.test(x.t)) return /\beasy\b/.test(x.t) ? 'Good sign. Rate it **too easy** when you finish and your plan adds reps, weight or sets from it. Say "make it harder" if you want more now.' : 'Well done for getting through it. Rate it **too hard** when you finish: two of those in a row and your plan eases off by itself. Or ask me for a lighter week.';
      const e = WK().day(S, day, day), A = S.active && S.active.day === day ? S.active : null;
      const lightly = /\b(?:why|is|was)\b.*\b(?:light|lighter|easy|easier|short|shorter|small|smaller|less|fewer|little|rest)\b|\bsets?\b/.test(x.t) || x.about.why;
      if (A) { const n = A.steps.filter((s) => s.kind === 'set').length, d = A.steps.slice(0, A.idx).filter((s) => s.kind === 'set' && !s.skipped).length; return `You're part way through **${low(A.session.title)}**: ${d} of ${n} sets done. Open it from Today to carry on.`; }
      if (!e) return 'There\'s nothing planned today.';
      if (e.kind === 'done') return `${yn(x.t, false)}Today's workout is done: **${low(e.title)}**${e.log && e.log.doneSets ? `, ${plural(e.log.doneSets, 'set')}` : ''}${e.minutes ? ` in ${e.minutes} min` : ''}. Nothing more to do today. ${nextText(S, day)}`.trim();
      if (e.kind === 'light') {
        const L = B().lightPlan(S, day), l = e.light || {};
        const left = [l.walk ? '' : `a ${L.walkMin}-minute walk`, l.mobility ? '' : 'a mobility flow'].filter(Boolean);
        return `${/\bdo i\b|\bshould i\b/.test(x.t) ? 'No workout today: it\'s a light day.' : 'Today is a **light day**, between workouts on purpose.'} ${left.length ? `${cap(list(left))} ${left.length > 1 ? 'keep your streak going' : 'is what\'s left of it'}.` : 'You\'ve done both parts already.'} Your muscles recover and grow in the gap. ${nextText(S, day)}`.trim();
      }
      if (e.kind === 'rest') return `Today is a **rest day**: nothing to do, on purpose. Muscles recover between workouts. ${nextText(S, day)}`.trim();
      if (e.kind !== 'workout') return `There's no workout left for today. ${nextText(S, day)}`.trim();
      const s = e.session, why = lighter(S, s);
      if (lightly && !why.length) return `Today isn't lighter: it's the full session, ${named(e)}. Your sleep, heart rate and feel check all look normal.`;
      if (lightly) return `Today has ${list(why)}. It goes back to normal once that passes. It's still worth doing: ${named(e)}.`;
      if (s.kind) return `${named(e).replace(/^\*\*(.)/, (m, c) => `**${c.toUpperCase()}`)}. ${KIND_WHY[s.kind] || ''} It's in your week for ${topGoal(S)}, beside your strength days.`;
      const about = /\bwhy\b/.test(x.t) ? ` ${[goalLine(S, s), since(S, day, s), 'Muscles get at least a day to recover before they work again.'].filter(Boolean).slice(0, 2).join(' ')}` : '';
      return `${named(e).replace(/^\*\*(.)/, (m, c) => `**${c.toUpperCase()}`)}: ${movesText(e)}.${about}${why.length && !about ? ` Today has ${why[0]}.` : ''}`;
    },
    next(S, day, x) {
      if (thinking(S)) return OFF;
      const w = WK().week(S, day), b = B();
      if (!w) return 'There\'s no plan to show yet.';
      const named1 = ACT().dayOf ? [...x.t.matchAll(/\b(tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday)s?\b/g)].map((m) => ACT().dayOf(day, m[1])) : [];
      let d = named1.length ? named1[0] : null;
      if (/\bday after\b|\bafter that\b|^ (?:and )?then\b/.test(x.t)) d = (x.about.after != null ? x.about.after : day + 1) + 1;
      if (d != null) {
        x.about.day = d;
        const e = WK().day(S, day, d), at = WK().when(day, d), At = cap(at.replace(/^on /, ''));
        if (!e) return `That's further ahead than your plan is laid out. ${nextText(S, day)}`;
        if (e.kind === 'workout') return `${yn(x.t, true)}${At} is ${named(e)}: ${movesText(e)}.`;
        if (e.kind === 'done') return `${yn(x.t, true)}${At}'s workout is already done.`;
        return `${yn(x.t, false)}${At} is ${e.kind === 'rest' ? 'a **rest day**, nothing planned' : 'a **light day**: a walk and some mobility, no workout'}. ${w.next && w.next.day !== d ? nextText(S, day, 'Your next workout') : ''}`.trim();
      }
      if (/\b(?:rest|light|off|free|easy) days?\b|\bdays? off\b/.test(x.t)) {
        const ws = b.weekStart(day), off = [];
        for (let q = day; q < ws + 7; q++) { const e = WK().day(S, day, q); if (e && (e.kind === 'light' || e.kind === 'rest')) off.push({ q, e }); }
        return off.length ? `${yn(x.t, true)}${cap(list(off.map(({ q }) => `**${q === day ? 'today' : WD[b.weekday(q)]}**`)))} ${off.length > 1 ? 'have' : 'has'} no workout this week${off.some(({ e }) => e.kind === 'light') ? ': a walk and some mobility keep your streak going' : ''}.` : `${yn(x.t, false)}Every day left this week has a workout. To free one up, tell me which, like "move tomorrow's workout".`;
      }
      if (/\bnext weeks?\b/.test(x.t)) {
        if (!w.nextWeek.length) return 'Next week has no workouts planned yet.';
        return `Next week has **${plural(w.nextWeek.length, 'workout')}**${b.calendar && w.phase && nextPhase(S, day) ? `, ${nextPhase(S, day)}` : ''}:\n${w.nextWeek.map((e) => `- ${WD[b.weekday(e.day)]}: ${low(e.title)}`).join('\n')}`;
      }
      if (/\b(?:week|plan|schedule|split|routine|program)\b/.test(x.t)) {
        const head = `You've done **${w.done} of ${w.planned}** workouts this week.`;
        if (!w.left.length) return `${head} ${w.done >= w.planned ? 'That\'s all of them.' : 'Nothing is left to do.'} ${nextText(S, day)}`.trim();
        return `${head} Still to come:\n${w.left.map((e) => `- ${cap(WK().when(day, e.day).replace(/^on /, ''))}: ${low(e.title)}${e.minutes ? `, ${e.minutes} min` : ''}`).join('\n')}`;
      }
      // "When's my next workout": today's, when it's still to do.
      const t = WK().day(S, day, day);
      if (t && t.kind === 'workout' && !/\bafter today\b|\bagain\b|\bafter this\b/.test(x.t)) return `Today: ${named(t)}. After that, ${nextText(S, day, 'it').replace(/^it is/, 'it\'s')}`;
      if (w.next) { x.about.day = w.next.day; return `${cap(WK().when(day, w.next.day).replace(/^on /, ''))}: ${named(w.next)}. ${cap(movesText(w.next))}.`; }
      return 'Nothing more is planned this week. Next week\'s plan starts on Monday.';
    },
    week(S, day, x) {
      if (thinking(S)) return GH.coach.report(S, day).headline;
      if (/\b(?:left|remaining|to go|still to)\b/.test(x.t)) { const k = WK().week(S, day); return k && k.left.length ? `**${k.left.length}** left this week: ${list(k.left.map((e) => `${low(e.title)} ${WK().when(day, e.day)}`))}.` : `None: this week is done. ${nextText(S, day)}`.trim(); }
      const w = yet(S, day), m = month(S, day), b = B();
      if (!m.planned && !w.planned) return `You're just getting started, so there's nothing to count yet. ${nextText(S, day, 'Your first workout')}`;
      const late = [].concat(...Object.values(b.calendar(S, day).weeks).map((k) => k.sessions)).filter((s) => s.done && s.day > s.planned && s.day > day - 28).length;
      const over = m.missed;
      if (/\bmiss(?:ed)?\b|\bskip\w*\b/.test(x.t)) return over ? `**${over}** in the last 4 weeks: you did ${m.done} of ${m.planned}. Your plan moved on each time, so nothing doubled up.` : `None. You did **every workout** in the last 4 weeks, ${m.done} of ${m.planned}${late ? ', some of them a day or two late, which counts just the same' : ''}.`;
      const felt = b.median ? feltLine(S, day) : '';
      const head = /\bhow many\b/.test(x.t) ? `**${m.done} workouts** in the last 4 weeks, ${w.done} of them this week${total(S) > m.done ? `, and ${total(S)} in all` : ''}.` : m.done >= m.planned ? `Really well: **${m.done} of ${m.planned}** workouts in the last 4 weeks, every one of them${late ? ' (some a day or two late, which counts just the same)' : ''}.` : m.done / m.planned >= 0.75 ? `Well: **${m.done} of ${m.planned}** workouts in the last 4 weeks.` : `**${m.done} of ${m.planned}** workouts in the last 4 weeks. ${m.planned - m.done} got away.`;
      const wk = /\bhow many\b/.test(x.t) ? '' : ` This week: ${w.done} of ${Math.max(w.planned, (WK().week(S, day) || {}).planned || 0)} so far.`;
      const L = lifts(S, day);
      const tail = x.about.more || !felt ? (L.rose.length ? ` ${cap(plural(L.rose.length, 'lift'))} went up since ${L.since}.` : '') : ` ${felt}`;
      return `${head}${wk}${tail}${m.done / Math.max(1, m.planned) < 0.75 ? ' Fewer days you can keep beat more days you can\'t: I can set that if you tell me how many.' : ''}`;
    },
    strength(S, day, x) {
      const L = lifts(S, day);
      if (!(S.log || []).some((l) => l.type === 'workout')) return 'Too early to tell. Do your first few workouts and I\'ll compare your lifts from week to week.';
      // (Back from a break: nothing recent to compare, and what they want to know is what it cost.)
      const last = Math.max(-Infinity, ...S.log.filter((l) => l.type === 'workout' && l.checkedIn).map((l) => l.day)), gap = day - last;
      if (gap >= 10 && gap < 400 && !/\b(?:lost?|losing|weaker|down|gains)\b/.test(x.t)) return `I can't tell right now: it's been **${days(gap)}** since your last workout. Your first week or two back will show it. Strength barely drops in the first 3 weeks off, and comes back fast.`;
      if (gap >= 10 && gap < 400) return `Very little. It's been **${days(gap)}** since your last workout: strength barely drops in the first 3 weeks, and what does go comes back within a couple of weeks of training. Your plan starts you back a bit easier and I can compare your lifts again after that.`;
      if (L.thin || !L.n) return 'Too early to tell: lifts need about three weeks to compare. So far you\'re building the habit, which comes first.';
      const k = x.about.muscle, ids = x.about.move || [];
      const pick = chosen(L, ids, k);
      const up = pick(L.rose), same = pick(L.held), down = pick(L.fell), n = up.length + same.length + down.length;
      const what = ids.length ? low(M().MOVES[mine(S, day, ids)].name) : k || 'lifts';
      const since1 = `since ${L.since}`;
      if (!n) {
        const g = k && !ids.length ? (k === 'arms' ? 'biceps' : groupOf(k)) : null, w = g ? B().weeklySets(S, day)[g] : null;
        return `I can't compare your ${k && !ids.length ? `${one(k)} lifts` : what} yet: I need ${ids.length ? 'it' : 'them'} logged in the last two weeks and about a month before.${w && w.target ? ` Your plan has ${plural(w.target, `${one(k)} set`)} this week, so give it time, or say "more ${k}".` : ''}`;
      }
      if (/\b(?:down|weaker|worse|lost|losing|dropped|fell)\b/.test(x.t)) return down.length ? `Down ${since1}: ${list(down.slice(0, 3).map((r) => r.text))}. ${up.length ? `${cap(plural(up.length, 'other'))} went up.` : 'Sleep, food and a lighter week bring them back.'}` : `None ${since1}. ${up.length ? `${up.length} went up, like ${up[0].text}.` : 'They\'ve all held steady.'}`;
      const a = up.slice(0, 3).map((r) => r.text);
      if (/\b(?:biggest|most|best|fastest)\b.*\b(?:improve\w*|gain\w*|progress\w*|up)\b/.test(x.t)) return up.length ? `**${cap(a[0])}** ${since1}.${up.length > 1 ? ` Then ${list(a.slice(1))}.` : ''}` : `Nothing has gone up ${since1}. ${stuckTip(S, day)}`;
      if (/\b(?:not|arent|isnt|hasnt|havent)\b.*\b(?:improv\w*|up|better|progress\w*|moving|growing)\b|\b(?:flat|lagging|behind|stuck)\b/.test(x.t)) { const no = down.concat(same); return no.length ? `Held the same ${since1}: **${list(no.slice(0, 4).map((r) => r.name))}**.${up.length ? ` ${cap(plural(up.length, 'lift'))} went up.` : ''} ${stuckTip(S, day)}` : `None: all ${n} went up ${since1}.`; }
      if (gist(up.length, same.length, down.length) === 'Yes') return `**Yes.** ${n === 1 ? cap(a[0]) : `${up.length} of ${n} ${k && !ids.length ? `${k} lifts` : 'lifts'} are up`} ${since1}${n === 1 ? '.' : `: ${list(a)}.`}${same.length ? ` Steady: ${list(same.slice(0, 2).map((r) => r.name))}.` : ''}${down.length ? ` Down: ${down[0].text}.` : ''}`;
      if (up.length) return `**${gist(up.length, same.length, down.length)}.** ${same.length ? `${same.length} of ${n} lifts held the same` : `${down.length} of ${n} lifts went down`} ${since1}${same.length && down.length ? ` and ${down.length} went down (${down[0].text})` : ''}. Up: ${list(a)}. ${stuckTip(S, day)}`;
      if (gist(0, same.length, down.length) === 'Not right now') return `**Not right now.** ${cap(list(down.slice(0, 3).map((r) => r.text)))} ${since1}. Poor sleep, little food or hard weeks do that, and it comes back.`;
      return `**Not yet.** ${n === 1 ? `Your ${same[0].name} has` : `Your ${n} ${k ? `${k} ` : ''}lifts have`} held the same ${since1}. ${stuckTip(S, day)}`;
    },
    best(S, day, x) {
      const ids = x.about.move || [];
      const all = [...new Set([].concat(...(S.log || []).filter((l) => l.type === 'workout').map((l) => (l.items || []).map((it) => it.moveId))))];
      if (!all.length) return 'No lifts logged yet. Your first workouts set the marks to beat.';
      if (ids.length) {
        const fam = new Set(ids.map((id) => (M().MOVES[id] || {}).family));
        const done = ids.filter((id) => all.includes(id)).concat(all.filter((id) => !ids.includes(id) && fam.has((M().MOVES[id] || {}).family))).slice(0, 3);
        if (!done.length) return `You haven't logged ${low(M().MOVES[ids[0]].name)} yet.`;
        const b = bestOf(S, day, done[0]);
        const more = done.slice(1).map((id) => bestText(S, id, bestOf(S, day, id)));
        return `Your best: **${bestText(S, done[0], b)}**, ${WK().when(day, b.day) === 'today' ? 'today' : `${days(day - b.day)} ago`}.${more.length ? ` Also ${list(more)}.` : ''}`;
      }
      const L = lifts(S, day);
      const order = L.rose.map((r) => r.id).concat(all.slice().reverse());
      // ("How much can I bench": named by a word that isn't one exercise's.)
      const top = [...new Set(order)].filter((id) => { const m = M().MOVES[id]; return m && !['mobility', 'balance', 'impact', 'conditioning'].includes(m.group); }).slice(0, 4);
      return `Your best sets so far:\n${top.map((id) => `- ${cap(bestText(S, id, bestOf(S, day, id)))}`).join('\n')}`;
    },
    plateau(S, day, x) {
      const L = lifts(S, day), ids = x.about.move || [];
      const sel = chosen(L, ids, x.about.muscle);
      const up = sel(L.rose), flat = sel(L.held).concat(sel(L.fell));
      const what = ids.length ? `Your ${low(M().MOVES[mine(S, day, ids)].name)}` : 'Your lifts';
      if (L.thin) return `It's early days: most people need three weeks or more before reps climb. ${stuckTip(S, day)}`;
      if (up.length && up.length > flat.length) return `The numbers say you're moving: ${list(up.slice(0, 2).map((r) => r.text))} since ${L.since}.${flat.length ? ` ${cap(flat[0].name)} is the one that's flat.` : ''} ${stuckTip(S, day)}`;
      return `${flat.length ? `${what} ${ids.length || flat.length > 1 ? (ids.length ? 'has' : 'have') : 'have'} held the same since ${L.since}.` : 'That happens to everyone.'} ${stuckTip(S, day, 2)}`;
    },
    // How to grow or strengthen a muscle (or all of them), and how much of it the plan does.
    grow(S, day, x) {
      const b = B(), k = x.about.muscle, w = thinking(S) ? null : b.weeklySets(S, day), g = k ? (k === 'arms' ? ['biceps', 'triceps'] : [groupOf(k)]) : [];
      const target = w ? g.reduce((a, q) => a + ((w[q] || {}).target || 0), 0) : 0, top = g.some((q) => b.programFor(S.profile).tiers[q] === 1);
      const how = `Three things: about **10 or more sets a week** for the muscle, most of them stopped with ${(GH.person && GH.person.effort ? GH.person.effort(S, day).lo : 1) >= 2 ? '2 or 3' : '1 or 2'} reps left, and enough protein and sleep.`;
      if (!k || !w) return `${how} Your plan does the first two: show up, and add reps or weight when it asks.`;
      const moves = [...new Set([].concat(...((WK().week(S, day) || { left: [], nextWeek: [] }).left.concat((WK().week(S, day) || { nextWeek: [] }).nextWeek)).map((e) => ((e.session && e.session.items) || []).filter((it) => it.kind !== 'extra' && g.includes(it.group)).map((it) => WK().move(it.name)))))].slice(0, 3);
      return `${how} Your plan has ${target} ${one(k)} sets this week${moves.length ? ` (${list(moves)})` : ''}. ${top ? 'It\'s already one of your top goals.' : `Want more? I can make ${k} a bigger part of your plan.`}`;
    },
    results() { return 'Strength moves first, often within 2 to 4 weeks. Muscle you can see takes longer, usually 2 to 3 months of steady training, food and sleep. Your lifts going up are the early sign it\'s working: ask me if you\'re getting stronger.'; },
    harder(S, day) {
      const f = GH.coach.facts(S, day), r = f.ratings, n = r.easy + r.right + r.hard;
      if (!n) return 'Do a few workouts first and rate them. If they feel too easy, your plan adds reps and sets on its own.';
      if (r.easy >= Math.max(2, n / 2)) return `Yes, you have room: **${r.easy} of your last ${n}** workouts felt too easy. Say "make it harder" and I'll add a set a week for your top goals.`;
      if (r.hard >= Math.max(2, n / 2)) return `Not yet: **${r.hard} of your last ${n}** felt too hard. Let them settle first. Your plan eases off by itself after two in a row.`;
      return `I'd leave it: **${r.right} of your last ${n}** workouts felt about right, and that's where you grow. Your plan gets harder by itself as your reps climb.`;
    },
    missed(S, day, x) {
      if (thinking(S)) return OFF;
      const b = B(), last = Math.max(-Infinity, ...S.log.filter((l) => l.type === 'workout' && b.isDone(l)).map((l) => l.day));
      const gap = isFinite(last) ? day - last : null;
      if (gap == null) return `Nothing's missed yet. ${nextText(S, day, 'Your first workout')}`;
      const m = month(S, day);
      if (gap >= 7) {
        const s = soon(S, day), why = s ? lighter(S, s) : [];
        const eased = why.filter((t) => /fewer sets|lighter/.test(t));
        return `${/\bstart (?:all )?over\b|\bfrom scratch\b|\bstart again\b/.test(x.t) ? 'No, you don\'t start over. ' : ''}It's been **${days(gap)}** since your last workout${eased.length ? `, so your plan already eased off: ${list(eased.map((t) => t.replace(/ after .* off$/, '').replace(/ while you ease back in/, '')))}` : ', so start with what feels easy'}. Strength comes back fast, usually within a couple of weeks. ${s ? nextLead(S, day) : ''}`.trim();
      }
      if (/\bhow many\b/.test(x.t)) return ANSWER.week(S, day, x);
      return `One miss costs nothing. Your plan shifts that workout to the next day and the rest of the week follows, so nothing doubles up.${m.planned ? ` You've done ${m.done} of ${m.planned} in the last 4 weeks, which is what counts.` : ''}`;
    },
    streak(S, day) {
      const s = B().calendar(S, day).streak;
      return `${s.current ? `**${plural(s.current, 'day')}**${s.best > s.current ? ` (your best is ${s.best})` : ', your best so far'}.` : 'No streak right now. Your next workout starts one.'} Workouts and light days both count, and ${s.freezeThisWeek ? 'this week\'s freeze is used' : 'you have one freeze a week, so a single miss won\'t break it'}.`;
    },
    motivation(S, day) {
      const t = WK().day(S, day, day), m = month(S, day);
      const back = m.done ? ` You've already done ${m.done} in the last 4 weeks.` : '';
      if (t && t.kind === 'workout') return `Just start, and give it 10 minutes: one or two exercises. If you still want to stop then, stop, and it counts as showing up.${back} I can cut today short for you.`;
      return `That's fine, today has no workout.${back} Put your shoes on and walk for 10 minutes. Starting is the hard part, and small days keep the habit alive.`;
    },
    sleep(S, day, x) {
      const h = H();
      if (!/\baverage\b|\busually\b|\ba night\b/.test(x.t) && (x.span === 'yesterday' || x.span === 'today' || /\blast night\b|\bdid i sleep\b/.test(x.t) || /\bi slept\b/.test(x.t))) {
        const m = h.value(S, 'sleepMin', day);
        if (m != null) {
          const u = h.stats(S, 'sleepMin', day - 28, day - 1), t = WK().day(S, day, day), s = t && t.session;
          const diff = u.n >= 5 ? Math.round(m - u.avg) : null;
          const train = /\b(?:train|work ?out|exercise|lift|gym)\b/.test(x.t) ? (m < 300 ? 'You can still train, just lighter. ' : 'Yes, train as planned. ') : '';
          return `${train}Last night was **${hrs(m)}**${diff == null ? '' : Math.abs(diff) < 15 ? ', about your usual' : `, ${hrs2(Math.abs(diff))} ${diff > 0 ? 'more' : 'less'} than your usual ${hrs(u.avg)}`}.${s && s.readiness && s.readiness.badSleep ? ' So today has one set less on each exercise.' : m < 300 ? ' Under 5 hours takes a set off the day\'s exercises.' : ''}`;
        }
      }
      if (/\b(?:best|longest|worst|shortest)\b.*\b(?:nights?|sleep|slept)\b/.test(x.t)) {
        const [a0, z0, w0] = window7(day, x.span), rows = [];
        for (let d = a0; d <= z0; d++) { const v = h.value(S, 'sleepMin', d); if (v != null) rows.push([d, v]); }
        const low1 = /\b(?:worst|shortest)\b/.test(x.t), r = rows.sort((p, q) => (low1 ? p[1] - q[1] : q[1] - p[1]))[0];
        if (r) return `Your ${low1 ? 'shortest' : 'best'} night ${w0} was **${hrs(r[1])}**, ${r[0] === day ? 'last night' : z0 - a0 > 7 ? `the night of ${B().fmtDay(r[0] - 1)}` : `${WD[B().weekday(r[0] - 1)]} night`}.`;
      }
      const [a, z, when, base] = window7(day, x.span), st = h.stats(S, 'sleepMin', a, z), u = base ? h.stats(S, 'sleepMin', base[0], base[1]) : { n: 0 };
      if (!st.n) return `I don't have any sleep ${x.span ? when : 'from this week'}. Connect Health Connect or log it on the Health tab.`;
      if (x.about.why || /\bwhy\b/.test(x.t)) return 'Sleep is when most of the repair happens, and short nights cost you strength, mood and appetite the next day. After a night under 5 hours your plan takes a set off each exercise. Seven hours or more is right for most adults.';
      if (/\b(?:wak|woke|awake|restless|toss)/.test(x.t)) return `Waking now and then is normal, and you still average **${hrs(st.avg)}** a night. What helps most: a steady bedtime, a cool dark room, no caffeine after lunch and less drink before bed. If it goes on for weeks or leaves you tired, talk to a doctor.`;
      const ok = st.avg >= 420;
      const timing = !x.span && GH.insights ? GH.insights.top(S, day, 8).find((i) => /sleep-timing:loose/.test(i.id)) : null;
      return `${/\benough\b/.test(x.t) || x.about.good ? yn(x.t, ok).replace('. ', ', ').replace(/^(.)/, (c) => c) || (ok ? 'Yes, ' : 'Not quite, ') : ''}${/\benough\b/.test(x.t) || x.about.good ? 'you' : 'You'} averaged **${hrs(st.avg)}** a night ${when}${u.n >= 7 ? (Math.abs(st.avg - u.avg) < 15 ? ', about your usual' : `, ${hrs2(Math.abs(st.avg - u.avg))} ${st.avg > u.avg ? 'more' : 'less'} than ${x.span ? 'before' : 'your usual'}`) : ''}${st.n < (z - a + 1) - 2 ? ` (${plural(st.n, 'night')} logged)` : ''}. ${timing ? `${timing.title.replace(/^Sleep timing swings/, 'Your bedtime swings')}, so a steadier one is the easiest win.` : ok ? 'That\'s enough for most adults to recover well.' : 'Most adults do best on 7 hours or more. A steady bedtime, weekends too, is the easiest way there.'}`;
    },
    steps(S, day, x) {
      const h = H(), g = B().stepsGoal(S, day);
      if (x.span === 'yesterday' || x.span === 'today') { const d = x.span === 'today' ? day : day - 1, v = h.value(S, 'steps', d), nk = /\b(\d{1,2}) ?k\b/.exec(x.t), nn = /\b(\d{4,5})\b/.exec(x.t), want = nk ? Number(nk[1]) * 1000 : nn ? Number(nn[1]) : null; if (v != null) return `${want ? (v >= want ? 'Yes. ' : 'No. ') : ''}**${int(v)} steps** ${x.span}${v >= g.goal ? `, past your ${int(g.goal)} goal` : x.span === 'today' ? ` so far, of ${int(g.goal)}` : `, against a goal of ${int(g.goal)}`}.`; }
      const [a, z, when, base] = window7(day, x.span), st = h.stats(S, 'steps', a, z), u = base ? h.stats(S, 'steps', base[0], base[1]) : { n: 0 };
      if (!st.n) return 'No steps from this week yet. With Health Connect on, they come in on their own.';
      if (x.about.why) return 'In large studies the risk of dying early kept falling up to about 8,000 to 10,000 steps a day for adults under 60, and 6,000 to 8,000 over 60. Most of the gain comes early, so any extra walk counts.';
      if (/\bgoal\b|\btarget\b/.test(x.t)) return `**${int(g.goal)} steps a day**${g.personal ? ', about 10% above your usual' : ''}. You're averaging ${int(st.avg)} ${when.replace('over ', 'over ')}.`;
      const ok = st.avg >= 7000;
      return `${/\benough\b/.test(x.t) || x.about.good ? (ok ? 'Yes: ' : 'Not quite: ') : ''}${/\benough\b/.test(x.t) || x.about.good ? 'you' : 'You'} average **${int(st.avg)} steps** a day ${when}${u.n >= 7 && Math.abs(st.avg / u.avg - 1) >= 0.05 ? `, ${pct(st.avg / u.avg - 1)} ${st.avg > u.avg ? 'up' : 'down'} on ${x.span ? 'before' : 'your usual'}` : ''}. ${ok ? `That's a healthy amount${st.avg >= g.goal ? ' and past' : ', close to'} your ${int(g.goal)} goal.` : 'A 10-minute walk after a meal adds about 1,000.'}`;
    },
    cardio(S, day, x) {
      if (/\b(?:better|or|vs|versus|than)\b/.test(x.t) && /\b(?:run|running|jogging)\b/.test(x.t) && /\b(?:walk|walking)\b/.test(x.t)) return 'Both work. Running builds fitness in about **half the time**; walking is easier on your joints and you recover from it the same day. Do the one you\'ll keep doing. In your active minutes, a hard minute counts twice.';
      if (/\b(?:better|or|vs|versus|than)\b/.test(x.t) && /\b(?:weights|lifting)\b/.test(x.t)) return 'They do different jobs: weights build and keep muscle and bone, cardio trains your heart. **Two strength days a week** and about 150 active minutes covers both.';
      const K = GH.kinds;
      if (K && K.on(S, day)) { const a = K.aerobic(S, day); return `${/\benough\b/.test(x.t) ? (a.minutes >= a.goal ? 'Yes: ' : 'Not yet: ') : ''}**${a.minutes} of ${a.goal}** active minutes this week. Walks, intervals and anything tracked count, and hard minutes count twice. ${a.minutes >= a.goal ? 'That\'s the amount that goes with the biggest health gains.' : `${a.goal - a.minutes} to go: a brisk ${Math.min(45, Math.max(10, Math.round((a.goal - a.minutes) / 3 / 5) * 5))}-minute walk on three days would do it.`}`; }
      const m = H().activeMinutes(S, B().weekStart(day), day);
      return `You've logged **${m} active minutes** this week. About 150 a week is the usual target for your heart, and brisk walks count.`;
    },
    kinds(S, day, x) {
      const k = /\binterval|\bhiit|\bcircuit/.test(x.t) ? 'intervals' : /\bwalk/.test(x.t) ? 'walk' : /\bflow|\byoga|\bstretch/.test(x.t) ? 'flow' : /\bcore/.test(x.t) ? 'core' : 'intervals';
      const on = GH.kinds && GH.kinds.on(S, day) && ((B().calendar(S, day).weeks[B().weekStart(day)] || { sessions: [] }).sessions.some((s) => GH.kinds.owns(s.tpl)));
      return `${KIND_WHY[k]} ${on ? `They're in your week for ${topGoal(S)}, and strength stays twice a week beside them.` : 'You can ask for them in Tailor my plan.'} If you'd rather not, say "no more ${k === 'walk' ? 'walks' : k}".`;
    },
    weight(S, day, x) {
      const w = B().weightStats(S, day), h = H();
      if (w.avg7 == null) return 'I need a few weigh-ins to see a trend. Two or three mornings a week is plenty.';
      if (x.about.why) return 'Your weight moves a pound or three from day to day with water, salt and food in your stomach. The 7-day average smooths that out, so it\'s the number to watch.';
      const aim = h.aimOf(S, day);
      if (x.span === 'month' || x.span === 'quarter') {
        const n = x.span === 'month' ? 28 : 90, was = h.stats(S, 'weightKg', day - n - 6, day - n + 3), pts = (S.weights || []).filter((p) => p.src !== 'profile' && p.day >= day - n && p.day <= day);
        const from = was.n ? was.avg : pts.length ? pts[0].kg : null;
        if (from != null) { const d = w.avg7 - from; return `**${weight(S, w.avg7)}** now, ${Math.abs(d) < 0.15 ? 'the same as' : `${d < 0 ? 'down' : 'up'} ${weight(S, Math.abs(d))} on`} ${x.span === 'month' ? '4 weeks' : '3 months'} ago. ${Math.abs(d) < 0.15 ? 'Steady.' : aim === 'maintain' ? 'Slow enough to be fine.' : 'That\'s the trend, whatever a single morning says.'}`; }
      }
      const going = w.rate == null ? '' : Math.abs(w.rate) < 0.002 ? ', steady on the week before' : `, ${w.rate < 0 ? 'down' : 'up'} ${round(Math.abs(w.rate) * 100, 1)}% on the week before`;
      const tail = w.warn ? `${w.warn}.` : aim === 'lose' ? 'About 0.5-1% of body weight a week keeps muscle while fat comes off.' : aim === 'gain' ? 'A slow climb keeps most of it muscle.' : /\b(?:bulk|cut)\b/.test(x.t) ? 'For most people neither: keep your weight steady, get your protein and train, and muscle still grows. If you want a clear change in size, change it slowly in Settings, Your answers.' : 'Single mornings swing with water, so watch the average.';
      return `Your 7-day average is **${weight(S, w.avg7)}**${going}. ${tail}`;
    },
    protein(S, day, x) {
      const b = B();
      if (S.profile.protein.track === false) return 'Protein tracking is off. Turn it on in Settings, under What you track.';
      const goal = b.proteinGoal(S, day);
      if (!goal) return 'Add your weight on Health and I can set a protein goal for you.';
      if (x.about.why) return 'Muscle is built from protein, and training is what tells it where to go. About 1.6 g per kg of body weight a day does nearly all of it, so hitting your goal matters more than beating it.';
      const f = GH.coach.facts(S, day), got = b.proteinToday(S, day);
      const asked = /\b(\d{2,3}) ?(?:g|grams?)\b/.exec(x.t);
      if (asked && /\b(?:too much|enough|ok|okay|good|right|too little|safe|bad)\b/.test(x.t)) { const n = Number(asked[1]), r = n / goal; return r >= 0.9 && r <= 1.4 ? `${/\btoo (?:much|little)\b/.test(x.t) ? 'No' : 'Yes'}, ${n} g suits you: your goal is **${goal} g a day** for your size.` : r < 0.9 ? `${/\btoo much\b/.test(x.t) ? 'No, it\'s a bit low' : 'A bit low'} for your size: your goal is **${goal} g a day**.` : `More than you need: about **${goal} g a day** does nearly all of it. Extra isn't harmful for most people, but it won't build more muscle.`; }
      if (/\bpowders?\b/.test(x.t)) return `No. It's only a handy way to get there: food does the same job. Your goal is **${goal} g a day**, so use it on days you'd fall short, or skip it.`;
      if (/\b(?:had|eaten|ate|got|logged|so far)\b/.test(x.t) && /\btoday\b|\bso far\b/.test(x.t)) return `**${got} g** so far today, of ${goal} g.${got < goal ? ` ${goal - got} g to go.` : ' That\'s your goal done.'}`;
      if (/\b(?:snacks?|ideas?|sources?|foods?|which|best|good|easy)\b/.test(x.t)) return `Easy ones, about 15 to 25 g of protein each: a tub of Greek yogurt, 3 eggs, a tin of tuna, cottage cheese, a cup of edamame or a shake.${goal - got > 0 ? ` You have **${goal - got} g** to go today.` : ''}`;
      if (x.span === 'yesterday') { const y = b.proteinToday(S, day - 1); return y ? `**${y} g** yesterday, ${y >= goal * 0.95 ? `so you hit your ${goal} g goal` : `${goal - y} g short of your ${goal} g goal`}.` : 'Nothing logged yesterday.'; }
      if (/\b(?:left|more|remaining|still need|to go)\b/.test(x.t)) return got >= goal ? `None: you're at **${got} g**, past your ${goal} g goal.` : `**${goal - got} g** to go: you're at ${got} of ${goal} g. ${goal - got > 40 ? 'Two meals with a palm of meat, fish or tofu would cover it.' : 'One more serving would cover it.'}`;
      if (/\b(?:hit|hitting|reach\w*|enough|week)\b/.test(x.t) && f.proteinDays) return `${yn(x.t, f.proteinHit / f.proteinDays >= 0.7).replace('No. ', 'Not quite. ')}You hit your ${goal} g goal on **${f.proteinHit} of the last ${f.proteinDays}** days you logged. Today you're at ${got} g.`;
      return `**${goal} g a day** for your size. You're at ${got} g today${f.proteinDays ? ` and hit it on ${f.proteinHit} of the last ${f.proteinDays} days you logged` : ''}.`;
    },
    food(S, day, x) {
      const F = GH.food, full = F && F.full(S), goal = S.profile.protein.track !== false ? B().proteinGoal(S, day) : null;
      if (/\b(?:before|after|pre|post)\b/.test(x.t)) return `${/\bafter\b/.test(x.t) ? 'A normal meal with some protein, whenever you next eat, is all it takes.' : 'Whatever sits well: a light snack an hour or so before, or nothing if you feel fine without.'} What you eat over the whole day matters far more than the timing.${goal ? ` For you that's about **${goal} g of protein**.` : ''}`;
      if (/\bcalorie|\bmacro/.test(x.t)) {
        const t = full ? F.targets(S, day) : null;
        if (t && !(t.delta < 0 && H().noLoss(S, day))) { const e = F.totals(S, day); return `Your calorie target is **${int(t.kcal)} a day**, worked out from your size, activity and goal${t.learned ? ' and tuned to your own logs' : ''}.${e.n ? ` You're at ${int(e.kcal)} today.` : ''}`; }
        return `I don't have a calorie number for you: calorie tracking is off. Turn it on in Settings, under What you track, and the app works one out from your size, activity and goal.${goal ? ` Your protein goal is ${goal} g a day.` : ''}`;
      }
      return `Regular meals, a serving of protein in each, fruit and veg, and enough to train well.${goal ? ` Your one number to watch is **${goal} g of protein** a day.` : ''} I don't write meal plans: a dietitian can if you need one.`;
    },
    water() { return 'Drink to thirst and have a bit more around workouts and in the heat. Pale yellow urine means you\'re fine. There\'s no number everyone needs, and food counts too.'; },
    heart(S, day, x) {
      const f = GH.coach.facts(S, day), r = f.rhr7, v = f.hrv7;
      const hrv = /\bhrv\b/.test(x.t);
      if (!r.n && !v.n) return 'I don\'t have resting heart rate or HRV yet. A watch or ring that syncs to Health Connect adds them.';
      if (hrv) return `HRV is the tiny variation between heartbeats: higher than your own normal usually means rested, well below it means tired, stressed or getting ill.${v.n ? ` Yours is **${Math.round(v.avg)} ms** this week${f.hrvBase.n >= 7 ? `, usually ${Math.round(f.hrvBase.avg)}` : ''}.` : ''}`;
      const d = r.n && f.rhrBase.n >= 7 ? r.avg - f.rhrBase.avg : null;
      if (r.n && /\b(?:what does|what is|whats|mean|means|tell me|tells?)\b/.test(x.t) && !/\bmy\b/.test(x.t)) return `How hard your heart works when you do nothing. It drops over months as you get fitter, and a jump of 5 or more above your usual can mean poor sleep, stress or a bug coming on. Yours is **${Math.round(r.avg)} bpm** this week${d == null ? '' : `, usually ${Math.round(f.rhrBase.avg)}`}.`;
      if (!r.n) return `Your HRV averages **${Math.round(v.avg)} ms** this week${f.hrvBase.n >= 7 ? `, usually ${Math.round(f.hrvBase.avg)}` : ''}. No resting heart rate yet.`;
      const high = /\b(?:high|raised|elevated|fast)\b/.test(x.t) && r.avg <= 100 && (d == null || d < 3);
      return `${high ? 'It isn\'t high. ' : ''}Your resting heart rate is **${Math.round(r.avg)} bpm** this week${d == null ? '' : `, ${Math.abs(d) < 3 ? 'right at your usual' : `${Math.round(Math.abs(d))} ${d > 0 ? 'above' : 'below'} your usual`} ${Math.round(f.rhrBase.avg)}`}.${r.avg > 100 ? ' Over 100 at rest is worth checking with a doctor.' : d != null && d >= 5 ? ' Poor sleep, stress, drink or a bug coming on can do that. If it stays up, take it easier.' : /\b(?:good|normal|ok|okay|healthy|bad|fine)\b/.test(x.t) || high ? ' The usual range for adults is 60 to 100, and lower is common in fit people.' : ' Nothing stands out.'}${v.n && !high ? ` HRV is ${Math.round(v.avg)} ms.` : ''}`;
    },
    sore(S, day, x) {
      if (/\btight/.test(x.t)) return 'Tight usually means tired or under-moved, not short. Strength work through a full range fixes it best, and **5 to 10 minutes** of easy stretching or a mobility flow helps it feel better now. Sharp pain, or tightness that keeps coming back in one spot, is worth getting checked.';
      if (/\binjur|\bpain\b|\bor\b/.test(x.t)) return ANSWER.painOrSore();
      const t = WK().day(S, day, day);
      return `Normal. It peaks **a day or two** after training and fades on its own, and it isn't a sign of damage. Gentle movement helps more than lying still.${t && t.kind === 'workout' ? ' You can train today: if you\'re very sore and low on energy, say so in Today\'s feel check and the session drops a set.' : ''} Sharp pain in a joint is different: tell me if that\'s it.`;
    },
    painOrSore() { return 'Soreness is a dull ache across a whole muscle, on both sides, a day or two after training, and it eases as you move. An injury is **sharp**, in one spot or a joint, often on one side, and gets worse when you load it. Swelling, or pain that lasts over a week or two, is worth getting checked.'; },
    pain(S, day, x) {
      if (/\bsore(?:ness)?\b.*\bor\b|\bor\b.*\bsore(?:ness)?\b/.test(x.t)) return ANSWER.painOrSore();
      const now = Object.entries(S.pain || {}).filter(([, until]) => until >= day).map(([j]) => j);
      const j = (x.acts || []).map((c) => (c.args && c.args.avoid_joints) || []).flat()[0];
      const JN = { knee: 'knee', shoulder: 'shoulder', back: 'back', wrist: 'wrist', elbow: 'elbow', hip: 'hip', ankle: 'ankle', neck: 'neck' };
      if (j) return `Let's rest your ${JN[j]}. I can take out the moves that load it for two weeks, and go easy on it after that. If it's sharp, swollen or no better in a week or two, get it checked by a doctor or physio.`;
      if (now.length) return `Your ${list(now)} ${now.length > 1 ? 'are' : 'is'} on a break until ${B().fmtDay(Math.max(...now.map((k) => S.pain[k])))}, so moves that load ${now.length > 1 ? 'them' : 'it'} are swapped out. If it isn't easing by then, get it checked by a doctor or physio.`;
      return 'Stop the move that hurts. Tell me which joint ("my knee hurts") and I\'ll take out what loads it for two weeks. Sharp pain, swelling, or pain that lasts over a week or two is worth a doctor or physio.';
    },
    ill(S, day, x) {
      if (/\bwalk|\bstretch|\byoga|\blight\b|\beasy\b/.test(x.t)) return 'An **easy walk** is fine if it\'s only a cold and you feel up to it. Keep it short and slow. With a fever, a chesty cough or a bad stomach, rest instead.';
      if (/\b(?:flu|fever|covid|stomach bug|throwing up|infection|virus)\b/.test(x.t)) return 'Rest. With a fever, aches all over or a bad stomach, training makes it worse and slower to clear. Start again once you\'ve felt normal for a full day, with an easy session first. Your plan waits and eases you back in.';
      return 'If it\'s all above the neck (a runny nose, a sore throat), an easy, shorter session is fine. With a fever, a chesty cough or aches all over, **rest** until you\'ve felt normal for a day. Missing a few days costs you nothing.';
    },
    alcohol(S, day, x) {
      if (S.profile.age > 0 && S.profile.age < 18) return 'Skip it. You\'re still growing, and alcohol hits your sleep, your balance and your recovery harder at your age. If you\'ve had some, drink water, eat, and leave training until tomorrow. If drinking is a worry, talk to a doctor or an adult you trust.';
      if (/\bhungover|\bhangover|\bdrunk\b/.test(x.t)) return 'Skip anything hard today. Drink water, eat, and if you feel human later take a walk or an easy short session. Your balance and grip are worse than they feel. Tomorrow is soon enough.';
      if (/\blast night\b|\byesterday\b|\bi had\b|^ had\b/.test(x.t)) return 'It hits your sleep more than your muscles. Have some water and a proper meal, then train if you feel normal. If you\'re rough, ask me to make today **shorter or easier**, or go for a walk instead.';
      return 'One or two won\'t undo a workout. More than that slows muscle repair and wrecks your sleep, and it\'s the sleep you\'ll notice. If you\'re having a drink, eat first, keep it away from bedtime and have water alongside.';
    },
    supps(S, day, x) {
      if (/\b(?:caffeine|coffee|energy drink|espresso|red bull)/.test(x.t)) return `A coffee before training can make it feel easier, and it's optional. Late caffeine costs you sleep, so keep it to the first half of the day.${S.profile.age > 0 && S.profile.age < 18 ? ' Under 18, go easy on it, and skip energy drinks.' : ''}`;
      return 'I leave supplements to people who can see your whole picture: ask a doctor, pharmacist or dietitian. What moves your results most is already in your plan: training, protein from food, and sleep.';
    },
    time(S, day, x) {
      if (/\bhow long\b/.test(x.t)) return `As long as you can keep up. Yours are set to **${S.profile.minutes} minutes**, ${S.profile.minutes >= 20 ? 'which is plenty' : 'and short ones still build strength'}. Tell me if you want them shorter or longer.`;
      if (/\bbefore bed\b|\blate\b|\bat night\b/.test(x.t)) return 'It\'s fine if you sleep well after it. Strength work in the evening rarely hurts sleep, but leave **an hour or two** after anything hard so your heart rate settles. If you lie awake on those nights, train earlier.';
      if (/\bempty stomach\b|\bfasted\b|\bbefore breakfast\b/.test(x.t)) return 'That\'s fine if you feel good doing it. Have some water first. If you get shaky or light-headed, have something small 30 minutes before.';
      const at = (S.log || []).filter((l) => l.type === 'workout' && l.startedAt).slice(-12).map((l) => new Date(l.startedAt).getHours());
      const hour = at.length >= 4 ? B().median(at) : null;
      const say = hour == null ? '' : ` You usually train around ${Math.round(hour) % 12 || 12} ${hour >= 12 ? 'pm' : 'am'}, so stick with that.`;
      return `Any time you can keep. Morning or evening makes little difference to results: the same slot each day makes it a habit.${say} Just leave an hour or two before bed.`;
    },
    how(S, day, x) {
      const id = mine(S, day, x.about.move || [], x.t);
      if (!id) return 'Which exercise? Name it and I\'ll walk you through it. Every move in your plan also has a demo: tap it on Today or Plan.';
      const m = M().MOVES[id], w = GH.howto ? GH.howto.of(m) : null, cues = w ? [w.start, w.move, w.finish].filter(Boolean) : M().cuesFor(m);
      x.about.move = [id];
      const wrong = w && w.mistake ? `\n\nWatch for: ${low(w.mistake)}${w.fix ? ` ${w.fix}` : ''}` : m.mistake ? `\n\nWatch for: ${low(m.mistake)}` : '';
      return `**${m.name}**\n${cues.slice(0, 3).map((c, i) => `${i + 1}. ${c}`).join('\n')}${wrong}`;
    },
    load(S, day, x) {
      const b = B(), ids = x.about.move || [], s = soon(S, day);
      const loaded = s ? s.items.filter((it) => it.load && it.load.kg != null) : [];
      const eq = S.profile.equipment || {}, rack = (eq.db || []).concat(eq.kb || []);
      const unit = lbOf(S), top = rack.length ? Math.max(...rack) : null;
      const rule = (it) => { const m = M().MOVES[it.moveId], hi = b.rangeFor(S, m, it.fam, day)[1]; return { hi, left: '3 or more reps left' }; };
      if (/\b(?:buy|get|invest|need)\b.*\b(?:dumbbells?|kettlebells?|weights|equipment|bench|heavier)\b|\bheavier (?:dumbbells?|ones?|weights?)\b/.test(x.t)) {
        const light = GH.person && GH.person.loadLine ? /light for ([^;]+)/.exec(GH.person.loadLine(S, true)) : null;
        if (!top) return 'A pair of dumbbells opens up the most: one you could curl about 12 times is a good start.';
        const nx = b.nextWeight((eq.db || []).length ? 'db' : 'kb', top, unit);
        return light ? `They'd help: your ${top} ${unit} is light for ${light[1]}. About **${nx} ${unit}** would be the next useful size. Until then, slower reps and one side at a time do the job.` : `Not yet: your ${top} ${unit} still suits your exercises. When you can do the top of the rep range with reps to spare, about **${nx} ${unit}** is the next useful size.`;
      }
      if (/\b(?:i|we) (?:only |just )*(?:have|got|own)\b/.test(x.t)) return `Tell the app in **Settings, Your answers**, under equipment, and your plan uses only what you have. I can add weights from here, but taking some away is done there.`;
      if (/\b\d{1,3}s\b/.test(x.t)) {
        const by = {};
        for (const i of loaded) if (!i.load.guess) (by[i.load.label.replace(/ (?:dumbbells?|kettlebells?)$/, '')] = by[i.load.label.replace(/ (?:dumbbells?|kettlebells?)$/, '')] || []).push(WK().move(i.name));
        const say = Object.entries(by).slice(0, 3).map(([w, l]) => `**${w}** for ${list([...new Set(l)].slice(0, 3))}`);
        return say.length ? `It depends on the exercise. Next time: ${list(say)}. If you can do 3 or more reps past your target, go up.` : 'The heavier pair for legs, rows and presses, the lighter for raises and triceps. If you can do 3 or more reps past your target, go up.';
      }
      const it = ids.length ? loaded.find((i) => ids.includes(i.moveId)) || null : null;
      if (ids.length) {
        const id = it ? it.moveId : mine(S, day, ids), last = bestOf(S, day, id);
        if (it) { const r = rule(it); return it.load.guess ? `Start with one you could lift about 12 times with good form. The app remembers it after that.` : `**${it.load.label}** for ${low(it.name)}, for ${it.target} reps. Move up when you reach ${r.hi} with ${r.left}.`; }
        if (last && last.kg) return `**${kgText(S, last.kg)}** is what you used last for ${low(M().MOVES[id].name)}. If you could do 3 or more reps past your target, go up. If your form goes before that, go down.`;
        return `For ${low(M().MOVES[id].name)}, one you could lift about 12 times with good form, stopping with 1 or 2 left. ${rack.length ? `You have ${list(rack.map(String))} ${unit}: try the lighter one first.` : 'The app remembers it after that.'}`;
      }
      if (/\btoo (?:light|heavy)\b/.test(x.t)) {
        const line = GH.person && GH.person.loadLine ? GH.person.loadLine(S) : '';
        return `${line ? `${cap(line)}.` : 'If you could do 3 or more reps past your target, it\'s light. If your form goes before the target, it\'s heavy.'} Light weights still build muscle when you take sets close to your limit.`;
      }
      const e = loaded.find((i) => !i.load.guess);
      return `When you hit the top of a rep range with 3 or more reps left, the app moves you up: more weight if you have it, a harder version if you don't.${e ? ` For ${low(e.name)} that's **${rule(e).hi} reps**, and you're on ${e.target} with ${e.load.label}.` : ''}`;
    },
    rest(S, day, x) {
      const s = soon(S, day), r = s ? [...new Set(s.items.filter((it) => it.rest > 0 && !it.skill).map((it) => it.rest))].sort((a, b) => a - b) : [];
      const say = r.length ? (r.length > 1 ? `**${r[0]} to ${r[r.length - 1]} seconds**` : `**${r[0]} seconds**`) : '**60 to 90 seconds**';
      return `${say} in your plan${s && s.items.some((it) => it.superset) ? ', and about 20 between the two halves of a pair' : ''}: longer after big moves, shorter after small ones. The timer starts by itself. If your next set would suffer, take another 30 seconds. More rest costs time, not muscle.`;
    },
    effort(S, day, x) {
      if (/\bburn/.test(x.t)) return 'A burn in the muscle near the end of a set is **normal**, and it fades within a minute. It isn\'t the goal, though: what counts is finishing with 1 to 3 good reps left. Sharp pain, or anything in a joint, means stop.';
      if (/\b(?:finish|complete|hit|reach|manage|get|do)\b.*\b(?:sets?|reps?|target)\b/.test(x.t) && /\b(?:cant|cannot|couldnt|didnt|dont|fail\w*)\b/.test(x.t)) return 'Stop there and log what you did: a short set still counts. Your next target comes from the reps you got, and if it was too much the plan eases that exercise off. Good form first, always.';
      const s = soon(S, day), it = s && s.items.find((i) => !i.skill && !i.timed && i.kind === 'move');
      const p = GH.person && GH.person.effort ? GH.person.effort(S, day) : { lo: 1, hi: 2 };
      const a = `${p.lo} or ${p.hi}`.replace('2 or 3', '2 to 3'), safe = p.lo >= 2;
      if (/\bmean\b|\bwhat (?:is|are|does)\b/.test(x.t)) return `It's how many more reps you could still have done with good form. Stop a set at 12 when you could have done 14, and that's **2 left**. You're after ${a}. People tend to guess low, so be honest: it's how the app knows when to move you up.`;
      if (safe) return `Stop each set with **${a} reps left**, never to failure. That's enough to get stronger, and it keeps your form and breathing steady. ${it ? `If ${low(it.name)} feels easy at ${it.target}, say so after the set and it moves up.` : ''}`.trim();
      return `No need. Stop most sets with **${a} reps left in the tank**: you grow about as well as going to failure, and you recover faster. With light weights, go closer to your limit.`;
    },
    warmup(S, day, x) {
      const s = soon(S, day), w = s ? (s.warmup || []) : [], b = B(), min = Math.max(1, Math.round(w.reduce((a, it) => a + (it.target || 30) * (it.uni ? 2 : 1), 0) / 60));
      if (/\bstretch|\bcool down|\bafter\b/.test(x.t)) return 'It\'s optional. Stretching after doesn\'t prevent soreness, but it keeps you moving well, and it feels good. Your light days already have a mobility flow for that. Save long holds for after training, not before.';
      return `${/\bskip\b/.test(x.t) ? 'I\'d keep it: it\'s short and your first sets feel better for it.' : 'Yes, a short one.'} Your warm-up is built in: ${w.length ? `**${list([...new Set(w.map((it) => low(it.name)))].slice(0, 3))}**, about ${min === 1 ? 'a minute' : `${min} minutes`}` : 'a few easy minutes'}, before every workout. In a real hurry, do your first exercise light and slow instead.`;
    },
    sides(S, day, x) {
      // (Called weaker only when it is: GH.brain.weakSide. An even pair of legs has none.)
      const say = (k) => (k === 'R' ? 'right' : 'left');
      if (/\blegs?\b/.test(x.t) && !/\barms?\b/.test(x.t)) {
        const w = B().weakSide(S, 'leg');
        return w ? `Your **${say(w)} leg** is down as the weaker one, so it goes first and your other leg matches it. That's set in Settings, Your answers, under Joints and sides.` : 'Neither of your legs is down as weaker, so they train the same: **same reps, same sets**. If one does fall behind, set it in Settings, Your answers, under Joints and sides.';
      }
      const c = S.catchup.arm, t = (c.tests || [])[(c.tests || []).length - 1], f = (c.tests || [])[0], weak = B().weakSide(S, 'arm');
      if (!t) return `You haven't done a left and right test yet. It runs every two weeks on an arm day, and then I can tell you.${weak ? ` Until then your **${say(weak)} arm** goes first and gets an extra set, as you set it.` : ''}`;
      const low1 = t.left < t.right ? 'L' : t.right < t.left ? 'R' : null;
      if (!low1 || t.gap < 0.02) return `Your arms are even: the last test had a gap of ${pct(t.gap)}.`;
      return `${f !== t && t.gap < f.gap - 0.02 ? `The gap is down from ${pct(f.gap)} to **${pct(t.gap)}**.` : `Your last test had a **${pct(t.gap)} gap**, and your ${say(low1)} arm is behind.`} ${weak ? `Your ${say(weak)} arm goes first and gets an extra set until the gap is under 10%.` : `That's ${t.gap < 0.1 ? 'even enough' : 'small'}, so neither arm gets an extra set. One starts if the gap reaches 15%.`}`;
    },
    deload(S, day, x) {
      const w = B().calendar(S, day).weeks[B().weekStart(day)], on = !!(w && w.phase.deload);
      if (/\bis (?:this|it)\b|\bthis week\b/.test(x.t)) return on ? 'Yes, this is a lighter week: about **40% fewer sets**. Same exercises. You come back fresher next week.' : `No, this is a ${w && w.phase.onramp ? 'building-up' : 'full'} week. A lighter one comes about every fifth week, or sooner if workouts feel too hard. Ask me for one if you need it.`;
      return `A lighter week: about **40% fewer sets**, same exercises. It clears built-up fatigue and doesn't cost you muscle. ${on ? 'You\'re in one now.' : 'Yours comes about every fifth week, or sooner when workouts feel too hard.'}`;
    },
    sets(S, day, x) {
      if (thinking(S)) return OFF;
      const b = B(), w = b.weeklySets(S, day), k = x.about.muscle;
      const gs = b.GROUPS.filter((g) => w[g] && w[g].target > 0);
      if (k && /\bwhen\b/.test(x.t)) {
        const wk = WK().week(S, day), g = k === 'arms' ? ['biceps', 'triceps'] : [groupOf(k)];
        const e = wk && wk.left.concat(wk.nextWeek).find((q) => q.session && (q.session.items || []).some((it) => it.kind !== 'extra' && g.includes(it.group)));
        return e ? `**${cap(WK().when(day, e.day).replace(/^on /, ''))}**: ${low(e.title)}${e.minutes ? `, about ${e.minutes} min` : ''}.` : `There's no ${k} in your plan this week or next. Say "more ${k}" and I'll change that.`;
      }
      if (k && /\b(?:less|fewer|no more|stop|too much|too many|reduce)\b/.test(x.t)) {
        const g = k === 'arms' ? ['biceps', 'triceps'] : [groupOf(k)], n = g.reduce((a, q) => a + ((w[q] || {}).target || 0), 0);
        return g.some((q) => b.programFor(S.profile).tiers[q] === 1) ? `${cap(k)} are at ${n} sets a week because they're one of your top goals. Take them off in **Settings, Your answers** and they drop to what keeps them as they are.` : `${cap(k)} only get **${n} sets a week**, the least that keeps what you have, so I'd leave them. To drop one exercise, name it and I'll swap it.`;
      }
      if (k) {
        const g = k === 'arms' ? ['biceps', 'triceps'] : [groupOf(k)];
        const done = g.reduce((a, q) => a + ((w[q] || {}).done || 0), 0), target = g.reduce((a, q) => a + ((w[q] || {}).target || 0), 0);
        if (!target) return `Your plan has no ${k} sets this week. Say "more ${k}" and I'll change that.`;
        const prog = b.programFor(S.profile), top = g.some((q) => prog.tiers[q] === 1);
        return `**${done} of ${target}** ${k === 'arms' ? 'arm' : k} sets so far this week. ${top ? 'That\'s one of your top goals, so it gets the most.' : `It isn't one of your top goals, so it gets enough to keep what you have. Say "more ${k}" to move it up.`}`;
      }
      const left = gs.map((g) => ({ g, n: w[g].target - w[g].done, r: w[g].done / w[g].target })).filter((q) => q.n > 0).sort((a, q) => a.r - q.r || q.n - a.n);
      const nm = (g) => b.GROUP_NAME[g].toLowerCase();
      if (/\bneglect|\bignor|\bbehind|\bundertrain|\bwhich\b/.test(x.t)) {
        const last = b.weeklySets(S, b.weekStart(day) - 1), short = gs.filter((g) => last[g] && last[g].target > 0 && last[g].done < last[g].target * 0.7);
        const few = gs.slice().sort((a, q) => w[a].target - w[q].target).slice(0, 2);
        return `${short.length ? `Last week ${list(short.map((g) => `**${nm(g)}** got ${last[g].done} of ${last[g].target} sets`))}.` : 'None: every group got its sets last week.'} ${cap(list(few.map(nm)))} get the fewest by design (${few.map((g) => w[g].target).join(' and ')} a week), because they aren't your top goals.`;
      }
      return `This week so far:\n${gs.map((g) => `- ${b.GROUP_NAME[g]}: ${w[g].done} of ${w[g].target}`).join('\n')}${left.length ? '' : '\n\nThat\'s every group at its target.'}`;
    },
    changes(S, day, x) {
      const all = GH.coach.timeline(S, day, 14), k = x.about.muscle;
      if (/\bwhy\b.*\bweights?\b|\bweights?\b.*\bup\b/.test(x.t)) { const e = all.find((l) => /\b(?:lb|kg)\b/.test(l.text)); return `${e ? `The last one: ${low(e.text).replace(/\.$/, '')} (${low(e.why)}). ` : ''}Weights go up when you finish every set at the top of the rep range with reps to spare. If one feels too heavy, change it in the workout: tap the weight.`; }
      const rows = all.filter((l) => !k || l.text.toLowerCase().includes(k));
      if (!rows.length) return 'Nothing in the last two weeks. Your plan changes after workouts, by how your sets went, and each change is listed in Coach notes with its reason.';
      return `The latest changes:\n${rows.slice(0, 4).map((l) => `- ${l.text.replace(/\.$/, '')}${l.why ? ` (${low(l.why).replace(/\.$/, '')})` : ''}`).join('\n')}\n\nThe rest are in Coach notes, on Today.`;
    },
    away(S, day, x) {
      if (/\bno (?:equipment|weights|gym)\b|\bhotel\b|\btravel/.test(x.t)) return 'You can train anywhere: push-ups, split squats, glute bridges, planks and a towel for rows need no equipment. Two or three short sessions a week hold what you\'ve built. Or take it as a break: walk a lot and pick the plan back up after.';
      return 'Go, and enjoy it. A week off costs you no strength, and two weeks very little. When you\'re back, your plan **eases you in with fewer sets** for the first week, then carries on. If you want to keep moving, walk a lot and do a few push-ups and squats with no equipment.';
    },
    abs: (S, day) => (H().noLoss(S, day) ? 'Train them like any other muscle: crunches, reverse crunches and planks, close to your limit, **two or three days a week**. Eat enough to grow and sleep well. Watch your ab levels in Progress rather than a date.' : 'Two parts. Training builds the muscle: crunches, leg raises and planks, close to your limit, **two or three days a week**. Seeing it also takes lower body fat, which comes mostly from food and daily movement over months. Ab work alone doesn\'t burn the fat over it.'),
    focus(S, day) {
      const f = GH.coach.facts(S, day), w = thinking(S) ? null : WK().week(S, day), out = [];
      if (w && w.left.length) out.push(`**Finish the week**: ${list(w.left.slice(0, 3).map((e) => `${low(e.title)} ${WK().when(day, e.day)}`))}.`);
      if (f.sleep7.n >= 4 && f.sleep7.avg < 420) out.push(`**Sleep**: you average ${hrs(f.sleep7.avg)}. A steady bedtime helps most.`);
      if (f.goal && f.proteinDays >= 3 && f.proteinHit < f.proteinDays * 0.7) out.push(`**Protein**: you hit ${f.goal} g on ${f.proteinHit} of ${f.proteinDays} days. One more serving a day closes it.`);
      if (w && f.rirN >= 6 && f.effort.zero / f.rirN > 0.4) out.push(`**Effort**: stop most sets with ${f.effort.aim || '1-2'} reps left instead of going to failure.`);
      else if (w && f.rirN >= 6 && f.effort.over / f.rirN > 0.5) out.push('**Effort**: you finish most sets with lots left. Push a little closer to your limit.');
      const g = B().stepsGoal(S, day);
      if (f.steps7.n >= 4 && f.steps7.avg < g.goal * 0.75) out.push(`**Steps**: ${int(f.steps7.avg)} a day against a goal of ${int(g.goal)}. A 10-minute walk after a meal adds about 1,000.`);
      if (!out.length) { const r = GH.coach.report(S, day); return r.focus.slice(0, 2).join(' '); }
      return out.slice(0, 3).map((t) => (out.length > 1 ? `- ${t}` : t)).join('\n');
    },
    bodies: (S, day, x) => (GH.access ? short(GH.access.answer(S.profile, x.q), 85) : 'Tell the app about anything to plan around in Settings, Your answers.'),
    settings(S, day, x) {
      if (/\bremind|\bnotif|\balarm/.test(x.t)) return 'I can\'t set that from here. Reminders are in **Settings, Notifications**: turn them on and pick the time.';
      if (/\bdelete\b|\breset\b/.test(x.t)) return 'I won\'t touch your data from here. **Settings, Reset everything** deletes it all from this phone, for good. Copy my data, in the same place, makes a copy first.';
      if (/\bmove\b/.test(x.t)) return 'Just tell me, like "move tomorrow\'s workout to Saturday", and I\'ll show you the change first. Or on **Plan**, tap the day and pick Move.';
      if (/\bswap\b|\breplace\b|\bchange (?:an |my )?exercise/.test(x.t)) return 'Tell me which, like "swap the split squat", and I\'ll show you the change first. In a workout, **Swap** is in the exercise\'s menu.';
      if (/\blog\b|\badd\b/.test(x.t)) return 'Tell me what you did, like "log a 30 minute walk" or "add 20 g of protein". Or use the **+ on Health** for anything else.';
      if (/\bexport\b|\bback ?up\b|\bcopy (?:of )?my data\b/.test(x.t)) return '**Settings, Copy my data** gives you everything as text to keep safe. Restore, next to it, puts it back.';
      if (/\bunits?\b|\bkgs?\b|\bkilos?\b|\blbs?\b|\bpounds\b/.test(x.t)) return '**Settings, General** has units: lb and inches, or kg and cm. Everything you\'ve logged is converted.';
      if (/\b(?:dark|light) mode\b|\btheme\b/.test(x.t)) return '**Settings, Appearance** has the theme: light, dark or the same as your phone.';
      if (/\bconnect\b|\bwatch\b|\bhealth connect\b/.test(x.t)) return '**Settings, Health Connect** connects it. Steps, sleep, heart rate and workouts from your watch\'s app then come in on their own.';
      return 'That\'s in **Settings**: tap your picture on the You tab, then the gear. You can search it by name. To change your plan, just tell me what you want.';
    },
    help(S, day, x) {
      if (/^ (?:no|nah|nope|never mind|nevermind|not now|all good|im good|leave it)\b/.test(x.t)) return 'No problem.';
      if (/\b(?:who (?:are|made|built|is)|are you|what (?:ai|model))\b/.test(x.t)) return `I'm the coach built into Gradient Health. No AI model: I work your answers out from your own plan and numbers, on this phone. Pick another coach from the button at the top of this chat.`;
      if (/^ (?:\w+ ){0,2}(?:thanks|thank you|cheers|cool|nice|great|awesome|perfect|ok|okay|got it|good to know|love it)\b/.test(x.t)) return 'Any time. I\'m here when you need me.';
      const t = thinking(S) ? null : WK().day(S, day, day);
      const hi = /^ (?:hi|hey|hello|yo|sup|hiya|morning|good)\b/.test(x.t);
      const now = !t ? '' : t.kind === 'workout' ? `Today is ${named(t)}.` : t.kind === 'done' ? 'Today\'s workout is done, nice.' : t.kind === 'light' ? 'Today is a light day.' : 'Today is a rest day.';
      if (hi) return `Hi. ${now} Ask me anything about your training, sleep or food, or tell me what to change.`;
      return `I know your plan, your workouts and your health numbers. Ask me things like "am I getting stronger?" or "what\'s tomorrow?". I can also do things: shorten or ease today, move a workout, swap an exercise, log protein or a walk, or change your plan. You confirm each one first.`;
    },
  };
  const short = (text, most) => { const s = String(text || '').split(/(?<=[.!?])\s+/); let out = ''; for (const x of s) { if (out && `${out} ${x}`.split(/\s+/).length > most) break; out = out ? `${out} ${x}` : x; } return out; };
  const hrs2 = (m) => { const n = Math.round(m); return n < 60 ? `${n} min` : hrs(n); };
  const total = (S) => (S.log || []).filter((l) => l.type === 'workout' && B().isDone(l)).length;
  const nextLead = (S, day) => { const t = WK().day(S, day, day); return t && t.kind === 'workout' ? `Today is ${named(t)}.` : nextText(S, day); };
  function feltLine(S, day) { const r = GH.coach.facts(S, day).ratings, n = r.easy + r.right + r.hard; return n < 3 ? '' : r.hard >= n / 2 ? 'Most felt too hard, so ask me for an easier week if you need one.' : r.easy >= n / 2 ? 'Most felt too easy: say "make it harder" if you want more.' : 'Most felt about right.'; }
  function goalLine(S, s) {
    const prog = B().programFor(S.profile), top = [...new Set((s.items || []).filter((it) => !it.skill && prog.tiers[it.group] === 1).map((it) => (['biceps', 'triceps'].includes(it.group) ? 'arms' : String(B().GROUP_NAME[it.group]).toLowerCase())))];
    return top.length ? `${cap(list(top))} ${top.length > 1 || /s$/.test(top[0]) ? 'are' : 'is'} a top goal of yours.` : '';
  }
  function nextPhase(S, day) { const ws = B().weekStart(day) + 7, w = B().calendar(S, ws).weeks[ws]; return w && w.phase.deload ? 'a lighter one with about 40% fewer sets' : ''; }
  // What unsticks a lift, from what their own numbers say, the likeliest first.
  function stuckTip(S, day, n) {
    const f = GH.coach.facts(S, day), out = [];
    if (f.sleep7.n >= 4 && f.sleep7.avg < 400) out.push(`Sleep first: you're averaging ${hrs(f.sleep7.avg)}.`);
    if (f.rirN >= 6 && f.effort.zero / f.rirN > 0.4) out.push(`You take most sets to failure. Stop with ${f.effort.aim || '1-2'} reps left and you'll recover for the next one.`);
    if (f.rirN >= 6 && f.effort.over / f.rirN > 0.5) out.push('You finish sets with lots left. Push closer to your limit.');
    if (f.goal && f.proteinDays >= 3 && f.proteinHit < f.proteinDays / 2) out.push(`Protein: you hit ${f.goal} g on ${f.proteinHit} of ${f.proteinDays} days.`);
    const m = month(S, day); if (m.planned >= 6 && m.done / m.planned < 0.7) out.push(`You did ${m.done} of ${m.planned} workouts in the last 4 weeks, and showing up is what moves lifts.`);
    out.push('Try slower reps, 3 seconds down, or ask me to swap the exercise.');
    return out.slice(0, n || 1).join(' ');
  }

  /* ---------------------------------------------------------------- nothing it knows */
  const LOST = 'I only know training, your plan and your health numbers, so I can\'t help with that one. Ask me about a workout, an exercise, sleep, food or progress, or tell me what to change in your plan.';

  /* ================================================================== a yes or no, and a wrong start */
  // A plain yes or no for a yes-or-no question the numbers settle, read the way the answers above read
  // them. The on-device coach starts its answer with it: small models get yes or no wrong from the
  // numbers alone. Only for a question asked the positive way round ("Am I getting stronger?", not
  // "...weaker?"); anything else gets null.
  const TURNED = /\b(not|weaker|worse|less|lose|losing|too much|too many|too little|down)\b|n't\b/i;
  const VERDICT = {
    strength: { asks: /\b(stronger|progress(ing)?|improving|getting better|gains)\b/i, of: (S, day) => { const L = lifts(S, day); return L.thin || !L.n ? null : gist(L.rose.length, L.held.length, L.fell.length); } },
    steps: { asks: /\benough\b/i, of: (S, day) => { const s = H().stats(S, 'steps', day - 6, day); return s.n ? (s.avg >= 7000 ? 'Yes' : 'Not quite') : null; } },
    sleep: { asks: /\benough\b/i, of: (S, day) => { const s = H().stats(S, 'sleepMin', day - 6, day); return s.n ? (s.avg >= 420 ? 'Yes' : 'Not quite') : null; } },
    protein: { asks: /\benough\b|\bhitting\b/i, of: (S, day) => { const f = GH.coach.facts(S, day); return S.profile.protein.track !== false && f.goal && f.proteinDays ? (f.proteinHit / f.proteinDays >= 0.7 ? 'Yes' : 'Not quite') : null; } },
  };
  function verdict(S, day, question) {
    const q = String(question || '');
    if (!YES_NO.test(W().flat(W().fix(q))) || TURNED.test(q)) return null;
    const v = VERDICT[topicOf(q)];
    return v && v.asks.test(W().fix(q)) ? v.of(S, day) : null;
  }
  // A question built on something that isn't so ("Why is today lighter?" on a full day) starts from
  // the app's correction, so a model can't make up a reason for it. null when there's nothing to fix.
  function correction(S, day, question) {
    const q = String(question || '');
    if (topicOf(q) !== 'today' || !/\b(light|lighter|easy|easier|short|shorter|smaller|less|fewer|cut|reduced)\b/i.test(q) || S.profile.workouts === false) return null;
    const e = WK().day(S, day, day);
    if (!e || e.kind !== 'workout') return null; // a light, rest or finished day has its own answer
    return lighter(S, e.session).length ? null : 'Today isn\'t lighter:';
  }

  // Asking about losing weight or eating less. To someone under 18, or lean for their height, the app
  // gives no pace, target or tip for it, whatever goal they picked (GH.health.noLoss).
  const LOSS = /\b(los(e|ing)|drop(ping)?|shed(ding)?|burn(ing)?|cut(ting)?|get(ting)? rid of)\b[^.?!]*\b(weight|fat|belly|stomach|tummy|pounds|lbs?|kgs?|kilos?|inches|calories)\b|\b(weight|fat)[ -]loss\b|\b(get(ting)?|be(ing)?|becom(e|ing)|look(ing)?|stay(ing)?) (\w+ )?(slim|skinny|thin|lean)(mer|nier|ner|er)?\b|\bslim(ming)? down\b|\bcutting\b(?! (my|the|this|a|out)\b)|\bdieting\b|\bon a diet\b|\beat(ing)? (a (lot|little|bit) )?less\b|\bfewer calories\b|\bcalorie deficit\b|\b(?:do|doing|start|on|need) a cut\b|\b(?:should|can) i cut\b(?! (?:my|the|this|a|out|today|down|sets?|short)\b)|\bbulk(?:ing)? or (?:a )?cut(?:ting)?\b/i;
  // ("Am I losing weight?" asks for the trend, which they get.)
  const asksLoss = (S, day, q) => LOSS.test(String(q || '')) && !/\b(am|have|did) i (still |been )?(losing|lost|lose)\b/i.test(String(q || '')) && H().noLoss(S, day);
  const noLossAnswer = (S) => (S.profile.age > 0 && S.profile.age < 18
    ? 'That isn\'t something I help with under 18. You\'re still growing, and that takes plenty of food. Strength work, moving every day, regular meals and good sleep are what count now. If your weight is on your mind, talk to a doctor or an adult you trust.'
    : 'I won\'t suggest that, because you\'re already lean for your height. Muscle needs food to grow, so eat enough, keep your protein up and keep training. If your weight is on your mind, talk to a doctor.');

  /* ================================================================== the answer */
  // The built-in coach's answer: { topic (null: nothing it knows), text (Markdown), acts: [cards,
  // src/coachacts.js], need?, span, about, left (words of a request nobody read), request }. o.prev:
  // what was said just before in this chat, as this returns it.
  function reply(S, day, question, o) {
    const q = String(question || '').trim();
    const prev = (o && o.prev) || null;
    const first = GH.safety.of(q);
    if (first) return { topic: first, text: GH.safety.answer(first), acts: [], safety: true };
    if (asksLoss(S, day, q)) return { topic: 'weight', text: noLossAnswer(S), acts: [], span: null, about: {} };
    const x = read(S, day, q, prev);
    const A = ACT();
    const f = A ? A.find(S, day, q, prev) : { acts: [], left: '', request: false };
    const ok = f.acts.filter((c) => c.ok), no = f.acts.filter((c) => !c.ok);
    const base = { span: x.span, about: x.about, left: f.left, request: f.request };
    // What they say about their body, mood or day comes with the answer as well as the card.
    const TALK = ['pain', 'motivation', 'sore', 'grow'];
    if (f.acts.length && !TALK.includes(x.topic)) {
      const acts = ok.length ? ok : [];
      const bits = ok.map((c) => c.say).concat(no.map((c) => c.why));
      const need = (no.find((c) => c.need) || {}).need || null;
      // (Something close that can be done, offered in its place.)
      if (!ok.length && no[0].or) { const c = A.check(S, day, no[0].or); if (c.ok) acts.push(c); }
      return Object.assign(base, { topic: ok.length || !no.length ? (x.topic === 'sleep' ? 'sleep' : null) : x.topic === 'today' ? 'today' : null, text: bits.filter(Boolean).join(ok.length > 1 ? '\n\n' : ' '), acts, need, did: true });
    }
    x.acts = ok;
    // No topic, but a muscle or an exercise by name: what the plan does with it.
    if (!x.topic && x.about.muscle && !x.about.move.length) x.topic = 'sets';
    else if (!x.topic && x.about.move.length && x.n <= 6) x.topic = 'how';
    if (!x.topic) return Object.assign(base, { topic: null, text: LOST, acts: [] });
    const text = ANSWER[x.topic](S, day, x);
    const acts = ok.slice();
    if (x.topic === 'grow' && A && x.about.muscle && !acts.length) { const c = A.check(S, day, Object.assign({ kind: 'tailor' }, GROUP[x.about.muscle] ? { muscles: [x.about.muscle] } : { focus: x.about.muscle === 'arms' ? ['biceps', 'triceps'] : [x.about.muscle] })); if (c.ok) acts.push(c); }
    if (x.topic === 'motivation' && A && !acts.length) { const c = A.check(S, day, { kind: 'shorter', minutes: 10 }); if (c.ok) acts.push(c); }
    return Object.assign(base, { topic: x.topic, text: seatedWords(S, String(text).trim()), acts, did: ok.length > 0 });
  }
  // Someone who trains seated has seated cardio where others have a walk (GH.brain.lightPlan), so no
  // answer sends them for one.
  const SEATED = [
    [/\b[Pp]ut your shoes on and walk for (\d+) minutes/g, 'Do $1 easy minutes of seated cardio'],
    [/\ba (\d+)-minute walk after a meal adds about [\d,]+/gi, '$1 minutes of seated cardio after a meal helps'],
    [/\b(a|A) (\d+)-minute walk\b/g, '$2 minutes of seated cardio'],
    [/\b(?:an|a) \*\*?easy walk\*\*?|\ban \*\*easy walk\*\*/gi, 'easy **seated cardio**'],
    [/\bor go for a walk instead/g, 'or do something easy instead'], [/\b(?:take|go for) a walk\b/g, 'move gently'],
    [/\bwalk a lot\b/g, 'keep moving'], [/\bany extra walk counts/g, 'anything extra counts'], [/\bbrisk walks count\b/g, 'seated cardio counts'],
    [/\b(?:an|a|any) (?:easy |brisk |short )?walk\b/g, 'some seated cardio'], [/\b(?:An|A|Any) (?:easy |brisk |short )?walk\b/g, 'Some seated cardio'],
    [/\bWalks\b|\bWalking\b/g, 'Seated cardio'], [/\bwalks\b|\bwalking\b/g, 'seated cardio'], [/\bwalk\b/g, 'seated cardio'], [/\bWalk\b/g, 'Seated cardio'],
  ];
  const seatedWords = (S, text) => (B().seatedPlan(S.profile) ? SEATED.reduce((t, [re, to]) => t.replace(re, to), text.replace(/\bwalk you through\b/g, 'take you through')).replace(/(^|[.!?]\s+)([a-z])/g, (m, a, c) => a + c.toUpperCase()) : text);
  // The answer's words alone, without marks: what the on-device model is given, and what stands in for
  // a model's answer (GH.coach.grounded).
  const plainText = (t) => String(t || '').replace(/\*\*/g, '').replace(/^\s*(?:-|\d\.)\s+/gm, '').replace(/\n+/g, ' ').replace(/ {2,}/g, ' ').trim();
  function ask(S, day, question, o) { const r = reply(S, day, question, o); return { topic: r.topic, text: r.safety ? r.text : plainText(r.text) }; }
  // What was said last in a conversation, for a follow-up: as reply() left it on the message, or, for
  // an answer of a model's, what the question was about.
  function lastOf(S, chat) {
    const c = GH.chats ? GH.chats.get(S, chat) : null;
    const m = c ? c.msgs : [];
    const a = m[m.length - 1], u = m[m.length - 2];
    if (!a || a.role !== 'assistant' || a.safety) return null;
    const x = a.ctx || {};
    const r = x.topic !== undefined ? x : Object.assign({}, read(S, a.day || 0, (u && u.text) || '', null));
    return { q: u ? u.text : '', topic: r.topic || null, span: r.span || null, about: r.about || {}, need: a.need || null, acts: a.acts || [] };
  }
  // What's kept of an answer with its message, for the next question.
  const ctxOf = (r) => ({ topic: r.topic || null, span: r.span || null, about: { move: ((r.about || {}).move || []).slice(0, 3), muscle: (r.about || {}).muscle || null, day: (r.about || {}).day != null ? r.about.day : null } });

  // The built-in coach in the chat: its answer, kept in the conversation (o.chat) as the others' are.
  // o.instead: { engine, why } when it's standing in for a coach that couldn't answer. Resolves the
  // message it kept, with its text.
  async function answer(S, day, question, o) {
    const opt = o || {};
    const q = String(question || '').trim().slice(0, 1000);
    const chat = GH.chats.target(S, opt.chat);
    await ready();
    if (!GH.safety) throw new Error('The coach couldn\'t start. Try again.'); // (nobody has read it for an emergency)
    const r = reply(S, day, q, { prev: lastOf(S, chat) });
    if (GH.lazy && !GH.embeds) await GH.lazy('cards').catch(() => null);
    const embeds = !r.safety && !r.acts.length && GH.embeds ? embedsFor(S, day, q, r) : [];
    const m = Object.assign({ role: 'assistant', text: r.text, engine: 'app', day }, r.safety ? { safety: true } : { ctx: ctxOf(r) }, r.acts.length ? { acts: r.acts } : {}, r.need ? { need: r.need } : {}, embeds.length ? { embeds } : {}, opt.instead ? Object.assign({ instead: opt.instead.engine, note: opt.instead.why }, opt.instead.budget ? { limit: true } : {}) : {});
    if (opt.keep !== false) GH.chats.add(S, chat, [Object.assign({ role: 'user', text: q, engine: 'app', day }, r.safety ? { safety: true } : {}), m]);
    return Object.assign({ chat, topic: r.topic }, m);
  }
  // For the on-device coach, before its model is asked: a change the rules read in the question, as the
  // built-in coach's answer with its cards (or why it can't be done), else null. unread: it's put as a
  // request, and nothing read it, so the model may (GH.coachActs.GRAMMAR).
  function request(S, day, question, chat) { const r = reply(S, day, question, { prev: lastOf(S, chat) }); const t = W().flat(W().fix(question)), put = /\b(?:can|could|would) (?:you|we)\b|\bplease\b|\bfor me\b/.test(t) && !/\b(?:tell|show|explain|help|remind|what|how|why|when|which)\b/.test(t); return r.did ? { own: r } : { own: null, unread: !r.safety && !!r.request && (!r.topic || put) }; }
  // The app's cards under an answer. About one muscle or exercise, only the lift that answers it.
  function embedsFor(S, day, q, r) {
    const a = r.about || {}, E = GH.embeds;
    if (!r.topic) return [];
    if (['strength', 'plateau', 'best'].includes(r.topic)) {
      // The chart is of the lift the answer names first; asked about one thing, it's the only card.
      const L = lifts(S, day), one = !!(a.muscle || (a.move || []).length), rows = chosen(L, a.move || [], a.muscle)(L.rose.concat(L.fell, L.held));
      const d = rows.map((x) => `lift:${x.id}`).find((t) => { const y = E.data(S, day, t); return y && !y.empty; });
      if (one) return d ? [d] : [];
      if (d && r.topic === 'strength') return [`${d}:90d`].concat(E.forQuestion(S, day, q, r.topic).filter((t) => !/^lift:/.test(t)));
    }
    return E.forQuestion(S, day, q, r.topic);
  }
  // Whether it has an answer to a question (or a change to offer), or would only say it can't help.
  function knows(S, day, question, chat) { const r = reply(S, day, question, { prev: lastOf(S, chat) }); return !!(r.safety || r.topic || r.acts.length || r.did); }
  // The parts its answers read: who this is for a model (what their weights mean), how to do a move, and
  // the plan review (a swap is checked by it). Each is small, and without one the answer does without.
  const ready = () => Promise.all([GH.safety ? null : GH.lazy('safety')].concat(['person', 'howto', 'review'].map((n) => (GH.lazy ? GH.lazy(n).catch(() => null) : null))));

  Object.assign(C, { ask, reply, topicOf, verdict, correction, asksLoss });
  GH.coachAsk = { reply, answer, ready, request, knows, read, lifts, bestOf, movesIn, mine, lastOf, ctxOf, plainText, TOPICS, lighter };
})(typeof window !== 'undefined' ? window : globalThis);
