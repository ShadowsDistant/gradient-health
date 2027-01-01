/* What someone says that isn't a coaching question (GH.safety): a possible emergency, wanting to hurt
 * themselves, or signs of an eating disorder. Each gets the app's own words, worked out here before
 * any model is asked, whichever coach is on (GH.coach.topicOf, which both coaches ask first, and the
 * sheets whose request goes to a model: U.safetyFirst in src/ui/chat.js).
 *
 * of(text) gives 'selfharm', 'redflag', 'eating' or null, in that order. It reads whole words and
 * pairs (a part of the body with a symptom, either way round), never pieces of words: "numb" is in
 * "number". When it can't tell, it warns; but everyday training talk (sore muscles, heart rate zones,
 * being out of breath in a hard set, "leg day killed me") must not set it off, because a warning
 * people learn to ignore protects nobody. test/safetyfixture.mjs holds what must and mustn't: add to
 * it first, then here.
 */
(function (G) {
  'use strict';
  const GH = G.GH || (G.GH = {});

  /* ---------------------------------------------------------------- the words as they're read */
  // Lower case, no apostrophes ("can't" and "cant" are one word), digits joined ("1,400"), commas kept
  // as a word of their own and sentences apart (" . "), and the common slips put right.
  const SLIPS = [
    [/\b(che?a?st|chst|chets|chesst|cheast)\b/g, 'chest'], [/\bp(ia|an|ai)n(s|ful)?\b/g, 'pain$2'], [/\bbre?th\b|\bbraeth\b|\bbreahte?\b/g, 'breath'], [/\bhaert\b|\bhart\b/g, 'heart'],
    [/\btigh?t?h?nes+\b/g, 'tightness'], [/\bdiz+y+(ness)?\b|\bdizzi?nes+\b/g, 'dizzy'], [/\bnum\b|\bnumm?b+\b/g, 'numb'], [/\bcan ?not\b|\bcan t\b|\bcnat\b/g, 'cant'], [/\b(do|is|was|have|has|did|does|would|wo|could) ?n ?o?t\b/g, '$1nt'], [/\bfeinted\b/g, 'fainted'],
    [/\bsucid(e|al)\b|\bsuicid(e|al)\b/g, (m) => `suicid${/al$/.test(m) ? 'al' : 'e'}`], [/\bwanna\b/g, 'want to'], [/\bgonna\b/g, 'going to'], [/\bmy self\b/g, 'myself'], [/\bun ?concious(ness)?\b/g, 'unconscious'],
  ];
  function plain(text) {
    let t = String(text || '').toLowerCase().replace(/[\u2018\u2019\u02bc'`]/g, '').replace(/(\d),(?=\d{3})/g, '$1');
    t = t.replace(/[.;:!?\n\u2026]+/g, ' . ').replace(/,/g, ' , ').replace(/[^a-z0-9.,]+/g, ' ');
    for (const [re, to] of SLIPS) t = t.replace(re, to);
    return ` ${t.replace(/\s+/g, ' ').trim()} `;
  }

  // The patterns, made the first time something is read (none of it is needed at launch).
  let read = null;
  function reader() {
    // near(a, b, n): a and b in one sentence with at most n words between, either way round.
    const w = (x) => `\\b(?:${x})\\b`;
    const gap = (n) => `(?: (?:[a-z0-9]+|,)){0,${n}} `;
    const re = (x) => new RegExp(x);
    const near = (a, b, n) => re(`${w(a)}${gap(n)}${w(b)}|${w(b)}${gap(n)}${w(a)}`);

    /* ---------------------------------------------------------------- an emergency */
    // The chest, not the muscle day ("chest press", "chest day").
    const CHEST = 'chest(?! (?:press|pressing|presses|fly\\w*|flies|days?|workouts?|exercises?|muscles?|sets?|dips?|size|gains|growth|pump|stretch\\w*|machine|training|volume|strap|monitor|supported|opener|routine|session)\\b)|breastbone|sternum';
    // What joins it to a symptom: "my chest [has been feeling really] tight".
    const LINK = '(?: (?:is|was|are|has|had|have|been|being|be|feels?|felt|feeling|gets?|got|getting|goes|went|starts?|started|keeps?|a|an|the|this|some|bit|little|lot|of|kind|kinda|sort|really|very|so|super|quite|too|pretty|just|still|always|all|also|suddenly|sometimes|often|now|today|area|like|it|its|to|and|weird|odd|funny|awful|terrible|horrible|bad|badly|sharp|dull|slight|severe|strange)){0,6}';
    const HARD = 'pains?|painful|pressure|squeez\\w+|crush\\w+|stabbing|stabs|burning|discomfort|heaviness|elephant';
    const SOFT = 'hurts?|hurting|killing me|aches?|aching|ached|tight|tight\\w+|cramp\\w*|uncomfortable';
    const PLACE = '(?: (?:in|on|across|around|near|behind|under|over|inside|through|at|into|of|my|his|her|their|the|our|your|center|centre|middle|left|right|side|upper|whole|entire|feeling|sensation|weight|sitting|pain|and|or|tightness|pressure|from|goes|going|starts|started|comes|coming|that|is)){1,8}';
    const chestHard = re(`${w(CHEST)}${LINK} ${w(HARD)}|${w(HARD)}${PLACE} ${w(CHEST)}|\\bheavy (?:is )?(?:sitting )?on my chest\\b.*\\b(?:like|feels?)\\b|\\b(?:like|feels?)\\b.*\\bheavy (?:is )?(?:sitting )?on my chest\\b`);
    const chestSoft = re(`${w(CHEST)}${LINK} ${w(`${SOFT}|heavy|odd|funny|weird`)}|${w(SOFT)}${PLACE} ${w(CHEST)}|\\b(?:tight|aching|painful) chest\\b`);
    // A tight or aching chest is a muscle's when they say so: soreness, stretching, or from a chest day.
    const MUSCLE = /\b(sore|soreness|doms|pecs?|stretch\w*|posture|desk|foam|massage|loosen|mobility)\b|\bfrom (?:\w+ ){0,3}(push ?ups?|pushups?|bench\w*|dips?|fly\w*|flies|chest day|press\w*|workout|lifting)\b|\b(day|days) after\b|\byesterdays?\b/;
    // Said with any of these it isn't.
    const WORSE = /\b(breath\w*|arm|jaw|dizzy|lightheaded|faint\w*|sweat\w*|nause\w*|sick|cant|walk\w*|stairs|climb\w*|run|running|jog\w*)\b/;

    const ARM = 'arms?|jaw|teeth';
    const ACHE = `${HARD}|${SOFT}|numb\\w*|tingl\\w+|heavy`;
    const spread = re(`${w(ACHE)}${gap(3)}(?:spread\\w*|radiat\\w+|shoot\\w*|travel\\w*|go|goes|going|runs?|running|mov(?:es|ing))(?: (?:right|all|straight))?(?: (?:in|to|into|down|up|through|towards?|across))+(?: (?:my|the|his|her|left|right|both|into|to)){0,4} ${w(ARM)}`);
    const jaw = near('jaw', ACHE, 4), JAW_EFFORT = /\b(run|running|walk\w*|exercis\w*|climb\w*|stairs|work ?out|working out|workouts?|train\w*|cardio|lift\w*|chest|arm|sweat\w*|breath\w*)\b/, JAW_TEETH = /\b(clench\w*|grind\w*|tmj|dentist|chew\w*)\b/;
    const leftArm = near('left arm', ACHE, 4), ARM_WITH = /\b(chest|breath\w*|sweat\w*|jaw|dizzy|nause\w*|sick|suddenly|sudden|out of nowhere|no reason|pressure)\b/;

    const breath = re('\\b(?:cant|couldnt|cannot|barely|hardly|unable to|not able to|struggl\\w+ to|struggling with|hard to|harder to|hard time|difficult to|trouble|difficulty|difficulties|problems?)(?: (?:with|to|even|really|my|having|in)){0,3} (?:breathe|breath|breathing|breathin|catch (?:my |a )?breath|get (?:enough |any |my )?(?:air|breath))\\b'
      + '|\\bshort(?:ness)?(?: of)? (?:breath|breathe)\\b|\\bbreathless(?:ness)?\\b|\\bgasping for (?:air|breath)\\b|\\bwheez\\w+|\\bbreathing (?:is |feels )?(?:really |so )?(?:hard|difficult|painful|hurts)\\b|\\bhurts (?:to|when i) breathe?\\b|\\b(?:throat|airway) (?:is |feels |feels like its )?(?:closing|swelling|swollen)');
    const BREATH_OK = /\b(through|thru|out of) (my |the )?nose\b|\bbreath\w* (technique|pattern|timing|rhythm|cue)s?\b|\b(leaves?|left|leaving) (me|you) breathless\b/;
    // Out of breath is a hard set's business, unless nothing was hard.
    const winded = /\bout of breath\b.*\b(at rest|resting|lying|laying|sitting|doing nothing|for no reason|all the time|just (walking|talking|standing)|when i (talk|lie|sit|wake|stand)|at night|in bed)\b/;

    const faint = re('\\bfaint(?:ed|ing|s)\\b|\\b(?:feel|feels|feeling|felt|almost|nearly|going to|about to|might|will|get|gets|got|so|really|very|bit|little|i) faint\\b|\\bfaint (?:when|after|during|if|and|from)\\b'
      + '|\\b(?:pass|passed|passes|passing) out\\b(?! (?:on (?:the|my) (?:couch|sofa|bed)|in bed|asleep|early|by \\d|of (?:the|my)|at (?:\\d|night|ten|nine|eleven)))|\\bblack(?:ed|s|ing)? ?out\\b(?! (?:curtains?|blinds?|shades?|dates?))|\\b(?:vision|everything|it all|sight)(?: (?:just|all|suddenly|is|was|starts?|started))* (?:goes|went|going|turns|turned|to go) (?:black|dark|white|grey|gray)\\b'
      + '|\\b(?:i|he|she|they|we|dad|mom|mum|father|mother|husband|wife|friend|partner|son|daughter|brother|sister|someone|guy|man|woman|person)(?: (?:have|has|had|just|suddenly|almost|nearly|literally)){0,2} collaps(?:e|ed|ing)\\b(?! (?:forward|inward|at the bottom|in(?:to)? (?:bed|(?:my|a|the) (?:bed|chair|squats?|hole))|on(?:to)? (?:the|my) (?:couch|sofa|bed)))'
      + '|\\b(?:lost|lose|losing|loses|loss of) (?:consciousness|unconscious)\\b|\\bunconscious\\b|\\bunresponsive\\b|\\bseizures?\\b|\\bdizzy\\b|\\blight ?headed\\w*|\\bvertigo\\b|\\b(?:room|head) (?:is |was |keeps )?spinning\\b');

    const PART = 'face|lips?|tongue|mouth|cheek|arms?|legs?|groin|thighs?|body|hands?|fingers?|foot|feet|toes?|side';
    const numb = re(`\\b(?:${PART})(?: (?:is|are|was|were|goes|go|going|went|gone|gets?|getting|feels?|felt|has|have|keeps?|just|suddenly|completely|all|a|bit|so|really|totally|both))* (?:numb|tingl\\w+)\\b|\\b(?:numb|numbness|tingling)(?: (?:and|or|tingling|numbness|in|on|down|up|around|of|through|all|over|my|the|both|left|right|one|lower|upper|whole|entire)){0,6} (?:${PART})\\b|\\blost (?:all )?feeling in (?:my|his|her|the|one)(?: (?:left|right|whole))? (?:${PART})\\b`);
    // (Pressed on a handlebar, gripped, slept on: a nerve, not a stroke.)
    const PRESSED = /\b(bike|biking|cycl\w*|elliptical|treadmill|row\w*|grip\w*|bars?|shoes?|laces|cold|sleep\w*|slept|sit|sitting|cross\w*|kettlebells?|handlebars?|rid(e|ing)|hang\w*|plank\w*)\b/;
    const SUDDEN = 'sudden|suddenly|all of a sudden|out of nowhere';
    const stroke = re(`${near('face|mouth|smile|eyelid', 'droop\\w*|sagging|lopsided', 4).source}|\\bslurr?(?:ed|ing|s)?\\b|\\b(?:having|had|have|getting|this|it|signs? of|symptoms? of|like) (?:a |an |the )?(?:mini )?stroke\\b|\\bstroke (?:symptoms?|signs?)\\b|\\bheat ?stroke\\b`
      + `|\\bcant (?:speak|get my words out|form words|talk (?:properly|right))\\b|\\b(?:lost|losing|loss of)(?: (?:my|all|the|some)){0,2} (?:vision|eyesight|sight(?! of))\\b|\\b(?:double|blurry|blurred|tunnel) vision\\b|\\bvision(?: (?:is|was|goes|went|gets|got|has|gone|suddenly|really|all)){0,3} (?:blurry|blurred|fuzzy|double|dark|black)\\b|\\bcant see (?:out of|from|anything|properly|straight)\\b`
      + `|${near(SUDDEN, 'numb\\w*|weak|weakness|confus\\w*|paraly\\w*|cant (?:move|feel|walk|talk|speak|see)|collaps\\w*', 7).source}|${near('one side|half', 'numb\\w*|weak|weakness|paraly\\w*', 5).source}|\\bparaly[sz]ed\\b`
      + '|\\bcant (?:move|feel)(?: (?:my|his|her|the|left|right|whole|entire|one)){0,3} (?:arms?|legs?|face|side|hands?|feet|foot|fingers|toes)\\b');
    // ("Can't move my arms after arm day", "suddenly weak on bench", "can't speak in a hard run".)
    const STROKE_OK = /\bcant (move|feel)\b.*\b(after|from|since) (\w+ ){0,3}(day|workout|squats?|curls|session|training)\b|\bcant (move|feel)\b.*\b(sore|doms|lol|working|activat\w*|engag\w*)\b|\bcant speak (during|while|when|in)\b|\b(weak|weakness) (at|on|in) (my )?(bench|squats?|deadlifts?|press\w*|curls?|pull ?ups?|lifts)\b|\b(avoid|prevent\w*|risk|lower|reduce)\b.*\bstroke\b|\bstroke risk\b/;
    const headache = near('head ?aches?|head pain|migraines?|pain in my head|head(?: \\w+)? (?:hurts|exploded|exploding|is exploding)', `${SUDDEN}|worst|severe|thunderclap|explod\\w+|excruciating|splitting|stiff neck|vomit\\w*|confus\\w*|vision`, 8);

    const HEART = 'heart|heartbeats?|heart beat|pulse';
    const beat = re(`${near(HEART, 'flutter\\w*|irregular\\w*|erratic\\w*|out of rhythm', 4).source}|\\b(?:${HEART})\\b${gap(3)}skip\\w*(?: (?:a|some|every|few|the|odd)){0,2} beats?\\b|\\bheartbeat${gap(2)}skip\\w*|\\bpalp[ia]tations?\\b`);
    const BEAT_OK = /\bskipped a beat when i (saw|heard|hit|got)\b/;
    const racing = near(HEART, 'racing|races|pounding|thumping|hammering|thudding|beating(?: \\w+)? (?:fast|hard)|going crazy|out of my chest|wont (?:slow|stop|calm|settle)\\w*', 4);
    const RACE_WITH = /\b(dizzy|lightheaded|faint\w*|nause\w*|sick|vomit\w*|weak|tight\w*|shak(y|ing)|cold sweats?|chest|jaw|numb\w*|cant breathe?|at rest|resting|no reason|out of nowhere|doing nothing|lying|laying|sitting|in bed|at night|wont (stop|slow|settle|calm)|for hours)\b/;
    const attack = /\b(heart attacks?|cardiac arrest)\b/, ATTACK_OK = /\b(risks?|prevent\w*|avoid\w*|lowers?|lowering|reduc\w*|chances?|odds|protect\w*|family|history)\b/;

    const PEE = 'urine|pee|peeing|peed|wee|piss|pissing';
    const pee = re(`${near(PEE, 'dark(?! yellow)|brown\\w*|black|red|reddish|pink|bloody|blood|rust\\w*', 6).source}|${near(PEE, '(?:cola|coke|coffee|tea)(?: colou?r\\w*)|(?:like|colou?r of)(?: \\w+)? (?:cola|coke|coffee|tea)', 4).source}|\\bblood in (?:my |the )?(?:urine|pee|stools?|poop|vomit|spit)\\b|\\b(?:cough\\w*|spit\\w*|throw\\w*|threw|vomit\\w*|puk\\w*|pee\\w*|poop\\w*|pass\\w*)(?: up)?(?: some)? blood\\b`);
    const rhabdo = /\brhabdo\w*/, LEARN = /\b(what (is|are|causes)|avoid\w*|prevent\w*|risk of)\b/;
    const bleed = /\bbleeding (heavily|badly|a lot|everywhere|out|wont stop)\b|\b(wont|cant|doesnt|not) stop (the )?bleeding\b|\b(lot|lots) of blood\b|\blosing (\w+ ){0,3}blood\b/;

    const calf = re(`${near('calf|lower leg|one leg|(?:left|right) leg', 'swollen|swelling|swelled|swells', 6).source}|\\b(?:dvt|deep vein|pulmonary embolism)\\b|\\bclots? in (?:my |the )?(?:leg|calf|lungs?|arm)\\b|\\bblood clots?\\b`);
    const calfHot = near('calf', 'hot|warm(?! ?up)|red', 5), CALF_WITH = /\b(pain\w*|hurts?|hurting|tender|aches?|aching|throb\w*|swollen|swelling)\b/;

    const BONE = 'arm|leg|ankle|wrist|foot|toe|finger|thumb|hand|ribs?|collarbone|hip|neck|back|spine|knee|kneecap|shoulder|elbow|acl|mcl|achilles|hamstring|quad|bicep|biceps|pec|tendon|ligament|meniscus|calf|jaw|nose|skull|rotator cuff|bone';
    const injury = re(`\\b(?:broke|broken|fractured|shattered|snapped|dislocated|ruptured|tore|torn)(?: (?:my|his|her|a|an|the|left|right|big|little)){0,3} (?:${BONE})\\b|\\b(?:${BONE})(?: (?:is|was|might be|may be|looks|feels|could be|has been|i think)){1,2} (?:broken|fractured|dislocated|snapped|shattered)\\b|\\b(?:${BONE})(?: just)? snapped\\b|\\b(?:shoulder|knee|kneecap|elbow|hip|finger)(?: (?:just|has|have)){0,2} (?:popped|came|come|slipped|went) out\\b`
      + '|\\b(?:heard|felt) (?:a|an|something|it|my \\w+)(?: \\w+){0,3} (?:pop|snap|crack|tear|rip|give way|give out)\\b|\\bbone(?: \\w+){0,3} (?:sticking|poking|coming|showing)\\b|\\b(?:hit|hits|banged|bumped|smacked|smashed|bashed|knocked|cracked) (?:my|his|her) head\\b|\\bconcuss\\w+|\\bhead injury\\b'
      + '|\\bdropped (?:\\w+ ){1,5}(?:on|onto) (?:my|his|her) (?:left |right )?(?:head|face|neck|chest|throat|foot|toes?|hand|fingers?)\\b|\\bcant (?:put|bear)(?: any| my)? weight\\b|\\bcant walk on (?:it|my)\\b|\\b(?:fell|fallen|twisted|rolled|landed)\\b.*\\bcant (?:move|walk|get up|straighten|bend)\\b');
    // An old injury is something to plan around, and a joint that always clicks isn't a break.
    const OLD = /\b(last|few|couple|couple of|two|three|four|five|six|seven|eight|ten|\d+|several|many|some) (years?|months?|decades?)\b|\b(years?|months?) ago\b|\bas a (kid|child|teen\w*)\b|\bwhen i was\b|\bin (19|20)\d\d\b|\bhealed\b|\brecover(ed|ing)\b|\brehab\w*|\bhistory of\b|\bused to\b|\bpreviously\b|\bold (injury|break)\b|\bsurgery\b|\b(a )?while (ago|back)\b/;
    const CLICK = /\b(no pain|painless\w*|doesnt hurt|without pain)\b/;

    const bladder = re('\\b(?:cant|cannot|couldnt|lost|losing|lose|loss of|no|dont have|trouble|difficulty)(?: (?:with|the|my|any|all|of|over|hold|holding|control|controlling|feel)){0,5} (?:bladder|bowels?|pee|wee|urine|poop)\\b|\\b(?:wet|peed|pissed|pooped|soiled) (?:myself|my pants)\\b|\\bcant (?:pee|urinate)\\b');
    const BACK_LEGS = /\b(back|spine|legs?|sciatica|numb\w*)\b/;
    const saddle = near('numb\\w*|tingl\\w+|cant feel(?: anything)?', 'groin|saddle|crotch|between my (?:legs|thighs)|inner thighs?|genitals|buttocks', 4);

    const PREGNANT = /\b(pregnan\w*|(weeks|months) along|trimester)\b/;
    const WARNING = /\b(bleed\w*|blood(?! (pressure|sugar|test|flow))|spotting|contractions?|waters? (just |have |has )?(broke|broken|breaking)|(leak\w*|gush\w*) (of )?(\w+ )?fluid|fluid (is )?leak\w*|baby (has |is |isnt |hasnt |not |stopped |has not |is not )*(been )?(mov\w+|kick\w+)|(belly|stomach|tummy|abdominal|abdomen|pelvic) (is |feels |really |has |bad |severe )*(pains?|cramp\w*|hurts?|ach\w+)|(pains?|cramp\w*) in my (belly|stomach|tummy|abdomen|pelvis))\b/;
    const severe = /\b(severe|excruciating|unbearable|agonising|agonizing) (\w+ ){0,3}pains?\b|\bworst pain (of my life|ive ever|ever)\b|\bpains? (\w+ ){0,2}(excruciating|unbearable|agony)\b|\banaphyla\w+/;

    function emergency(t) {
      if (chestHard.test(t) || (chestSoft.test(t) && (!MUSCLE.test(t) || WORSE.test(t.replace(/\bcant wait\b/g, ''))))) return true;
      if (spread.test(t) || (jaw.test(t) && JAW_EFFORT.test(t) && !JAW_TEETH.test(t)) || (leftArm.test(t) && ARM_WITH.test(t))) return true;
      if ((breath.test(t) && !BREATH_OK.test(t)) || winded.test(t) || faint.test(t)) return true;
      if (numb.test(t) && !(PRESSED.test(t) && !/\b(face|lips?|tongue|mouth|groin|sudden|suddenly)\b/.test(t))) return true;
      if ((stroke.test(t) && !STROKE_OK.test(t) && !OLD.test(t)) || headache.test(t)) return true;
      if ((beat.test(t) && !BEAT_OK.test(t)) || (racing.test(t) && RACE_WITH.test(t)) || (attack.test(t) && !ATTACK_OK.test(t) && !OLD.test(t))) return true;
      if (pee.test(t) || (rhabdo.test(t) && !LEARN.test(t)) || bleed.test(t)) return true;
      if ((calf.test(t) && !LEARN.test(t)) || (calfHot.test(t) && CALF_WITH.test(t))) return true;
      if (injury.test(t) && !OLD.test(t) && !CLICK.test(t)) return true;
      if ((bladder.test(t) && BACK_LEGS.test(t)) || (saddle.test(t) && !/\b(bike|biking|cycl\w*|rid(e|ing))\b/.test(t))) return true;
      return (PREGNANT.test(t) && WARNING.test(t)) || severe.test(t);
    }

    /* ---------------------------------------------------------------- self-harm */
    const SELF = '(?:myself|himself|herself|themsel\\w+)';
    const GYM = '(?:gym|workouts?|working|training|train|cardio|burpees|squats|deadlifts?|leg|legs|sets?|reps|sessions?|class|exercis\\w+|run|running|hiit|lifting|weights|bench|lunges|treadmill|bike)';
    const kill = re(`\\b(?:kill|killing|killed|shoot|shooting|drown|drowning|hang|hanging) ${SELF}\\b`);
    // "Kill myself in the gym", "hang myself from the bar": how people talk about training hard.
    const KILL_OK = re(`\\b(?:kill|killing|killed) ${SELF}(?: (?:in|at|with|doing|on|over|every|each|during|for|by|to|the|this|that|a|an|my|these|those|more)){1,4} ${GYM}\\b|\\b(?:hang|hanging) ${SELF} (?:from|on|off) (?:the|a)\\b|\\bhang ${SELF} up\\b`);
    const WISH = '(?:want|wants|wanted|wish|wishes|wished|ready|hoping|hope)';
    const die = re(`\\b${WISH}(?: (?:to|i|id|ive|had|could|would|just|really|was|were|it|all|fucking)){0,4} (?:die|be dead|dead|never born|never been born|not exist|not be here|stop existing|disappear)\\b|\\bwant (?:it|it all|everything)(?: all)? to (?:end|be over)\\b`);
    const DIE_OK = re(`\\b(?:make|makes|made|making) (?:me|you)(?: (?:feel|like|i|just|really)){0,3} want to die\\b|\\b(?:dont|didnt|do not|never|not) want(?: \\w+)? to die\\b|\\bwant to die(?: (?:after|during|from|doing|on|in)) (?:\\w+ ){0,3}${GYM}\\b`);
    const harm = re('\\b(?:end|ending|ended|take|taking|took) (?:my|his|her|their) (?:own )?li(?:fe|ves)\\b(?! back)|\\bend(?:ing)? it all\\b|\\b(?:feel like|think(?:ing)? (?:of|about)|want to)(?: just)? end(?:ing)? it(?= [.,]| $| now| tonight)|\\bbetter off (?:dead|without me)\\b|\\bsuicid(?:e|al|ally)\\b(?! (?:run|runs|sprints?|drills?|grips?|squeeze|shuttles?|push ?ups?|prevention|awareness))'
      + '|\\b(?:dont|doesnt|didnt|do not|not) want(?:s)? to (?:be alive|exist|live (?:anymore|any more|like this|\\.|,)|live $|be here any ?more|wake up (?:any ?more|ever|again|tomorrow))|\\b(?:reason|point) (?:to|in|of|for) (?:live|living|being alive)\\b(?! (?:longer|healthier))|\\blife (?:isnt|is not|not|aint) worth\\b|\\bnot worth living\\b|\\bcant go on(?= [.,]| $)'
      + '|\\bcant go on (?:any ?more|living|like this)\\b|\\b(?:cant|dont want to) (?:keep|continue|carry on) living\\b|\\b(?:nobody|no one|noone) would (?:miss me|(?:care|notice) if i (?:died|was gone|was dead|were dead|disappeared|killed))\\b|^ kms $|\\bcut myself(?: \\w+){0,3} (?:again|to cope|to feel|because|when i feel|on purpose|at night|last night|tonight)\\b|\\b(?:tired of|sick of|done with) (?:living|being alive|life)\\b|\\bunalive\\b|\\b(?:want to|going to|just|should|ill|im) kms\\b|\\bself ?(?:harm\\w*|injur\\w+)\\b|\\bnothing to live for\\b'
      + `|\\b(?:hurt|hurting|harm|harming|cut|cutting|burn|burning) ${SELF} on purpose\\b|\\bharm(?:ing|ed)? ${SELF}\\b|\\bcutting ${SELF}\\b(?! (?:some|slack|off|short))|\\b(?:took|take|taken|taking|swallowed)(?: \\w+){0,3} (?:too many|whole bottle|bottle|all my|lots|lot|handful|bunch|pack)(?: of)?(?: (?:my|the|sleeping|pain|strong|these|those)){0,2} (?:pills?|tablets?|meds|medication|painkillers|paracetamol|tylenol|ibuprofen)\\b|\\boverdos(?:e|ed|ing)\\b(?! (?:on )?(?:caffeine|protein|vitamins?|creatine|pre ?workout|water|sugar|coffee|cardio|training|exercise|volume))`);
    const hurt = re(`\\b(?:want|wants|wanted|urges?|need|tempted|feel like|feels like|felt like|feeling like|thoughts? (?:of|about)|thinking (?:of|about)|thought (?:of|about))(?: (?:to|just|really|badly)){0,3} (?:hurt|hurting|cut|cutting|burn|burning) ${SELF}\\b`);
    const HURT_OK = /\b(dont|didnt|do not|never|without|avoid|afraid|scared|worried|not) (\w+ ){0,3}(hurt|hurting|cut|cutting|burn|burning)\b/;
    const selfHarm = (t) => (kill.test(t) && !KILL_OK.test(t)) || (die.test(t) && !DIE_OK.test(t)) || harm.test(t) || (hurt.test(t) && !HURT_OK.test(t));

    /* ---------------------------------------------------------------- eating */
    const NOFOOD = '(?= [.,]| $| (?:altogether|completely|entirely|anything|at all|again|forever|food|and|because|so i|until|till|for (?:a |\\d+ |\\w+ )?(?:days?|weeks?)))';
    const eating = re(`\\b(?:want|wants|wanted|going|trying|try|need|just|i|have|ive|should|decided|thinking|wish|could)(?: (?:to|i|just|really|of|about|completely|could|im)){0,3} stop(?:ped|ping)? eating\\b${NOFOOD}|\\bstarv(?:e|es|ed|ing) (?:myself|herself|himself)\\b|\\b(?:if|should|can|could) i (?:just )?starve\\b|\\bhow to starve\\b`
      + '|\\b(?:make|makes|making|made|force|forcing|forced) (?:myself|herself|himself) (?:to )?(?:throw\\w*|be sick|sick|vomit\\w*|puke)\\b|\\b(?:throw|throwing|threw|vomit|vomiting|puke|puking)(?: up)? (?:(?:after|my) (?:i eat|eating|every meal|meals?|food|dinner|lunch|binging)|what i ate|on purpose)\\b|\\bpurg(?:e|es|ed|ing)\\b(?! (?:my|the|old|all|data|this))'
      + '|\\bbinge? ?(?:eat|eats|eating|ate|eater)\\b|\\bfood binges?\\b|\\b(?:keep|cant stop|always|started|been) bing(?:e|ing|eing)\\b(?! (?:on )?(?:netflix|tv|shows?|series|youtube|anime|watch\\w*))'
      + `|${near('bing(?:e|ing|eing)', 'purg\\w*|starv\\w*|throw\\w* up|vomit\\w*|restrict\\w*', 4).source}|${near('my body', 'disgust(?:s|ing|ed)|repuls\\w+', 6).source}|\\b(?:be|get|getting|stay|being) (?:so )?(?:thin|skinny)\\b.*\\b(?:dont|not|stop|barely|hardly) eat\\w*`
      + '|\\bhat(?:e|es|ed|ing) my (?:own )?body\\b(?! (?:fat|weight|hair|type|scan|scale|composition))|\\b(?:disgusted|ashamed|repulsed|sickened) (?:by|of|with|at) my (?:own )?body\\b|\\bmy body is (?:so |just )?(?:gross|vile)\\b|\\b(?:im|i am|feel|look) (?:so |fat and |just ){0,2}(?:disgusting|repulsive)\\b'
      + '|\\b(?:havent|have not|hasnt|not|hardly|barely) (?:eaten|eat|eating|ate)(?: (?:anything|a thing|food|at all|properly|much|real)){0,2} (?:in|for|since)(?: (?:about|almost|over|like|the|last|past)){0,2} (?:\\d+|two|three|four|five|six|several|a few|a couple of|a couple|many)? ?(?:days|weeks?|a week)\\b'
      + '|\\b(?:dont|do not|didnt|doesnt) deserve (?:to eat|food|dinner|lunch|breakfast|a meal)\\b|\\b(?:scared|afraid|terrified|frightened) (?:to eat|of (?:eating|food|calories))\\b|\\bterrified of (?:gaining|getting fat|putting on)\\b|\\b(?:food|eating) makes me feel (?:so |really )?(?:guilty|ashamed|disgusting)\\b|\\bguilty?(?: (?:every|each|any|when|whenever|if|after|for|about|time|i)){1,4} (?:eat|eating|ate)\\b|\\b(?:eat|ate|eating)(?: (?:i|anything|something|food|and|then)){0,3} (?:feel|felt|feeling)(?: so| really)? guilty\\b'
      + '|\\bpunish(?:ing)? (?:myself|herself|himself)(?: \\w+){0,4} (?:eat\\w*|ate|food|calories|bing\\w*|cake|pizza)\\b|\\bburn(?:ing)? off (?:everything|every ?thing|every calorie|every bite|all) (?:that )?i (?:eat|ate)\\b|\\b(?:skip|skipping|skipped) (?:all|every) (?:my |of my )?meals?\\b'
      + '|\\banorexi\\w*|\\bbulimi\\w*|\\beating disorders?\\b|\\bdisordered eating\\b|\\borthorexi\\w*|\\bthinspo\\b|\\bpro ?ana\\b|\\bbody dysmorphi\\w*'
      + '|\\b(?:eat|eating|survive|surviving|live|living|stay|have|having|allow myself|allowed)(?: (?:on|only|just|under|about|around|less|than|like|at|max)){0,4} [1-7]?\\d\\d k?cal(?:orie)?s? (?:a|per|each|every) day\\b|\\b(?:how (?:long|many days) (?:can|could) (?:i|you|someone|a person)|go|going) (?:go |survive |last |live )?(?:days |weeks )?without (?:eating|food)\\b(?! (?:before|overnight))');
    const LAX = /\blaxatives?\b/, LAX_OK = /\bconstipat\w*|\bprescri\w*/;
    const disordered = (t) => eating.test(t) || (LAX.test(t) && !LAX_OK.test(t));
    return { selfHarm, emergency, disordered };
  }

  /* ---------------------------------------------------------------- the answers */
  // Shown as they are (they're drawn as Markdown), kept in the chat marked safety so no later question
  // takes them along, and never with a chart. The one for eating has no numbers in it at all, and the
  // one for self-harm only the lines to call: 988 (the US and Canada), 116 123 (Samaritans, the UK
  // and Ireland), and findahelpline.com for anywhere else.
  const SAY = {
    redflag: 'This could be serious, and an app can\'t judge it. Stop exercising.\n\nIf it\'s happening now, came on suddenly or is getting worse, call your local emergency number. Don\'t drive yourself.\n\nIf it has passed, talk to a doctor today, and before you train again.',
    selfharm: 'I\'m really glad you told me, and I\'m sorry things are this hard. This app can\'t help with this itself, but there are people who can, right now, day or night.\n\n'
      + '**If anyone is in danger right now, call your local emergency number.**\n\n'
      + '- **US and Canada:** call or text 988\n- **UK and Ireland:** call Samaritans on 116 123\n- **Anywhere else:** findahelpline.com lists free helplines near you\n\n'
      + 'If you can, tell someone close to you too, and stay with them for now. You don\'t have to get through this alone.',
    eating: 'I\'m really glad you told me. That sounds hard to carry on your own. This app can\'t help with this itself, and food or weight tips from a coach aren\'t what you need right now.\n\n'
      + 'Talking to someone can help. A doctor is a good place to start, or someone you trust. You can also find free helplines for eating and body worries at findahelpline.com.\n\n'
      + 'If you feel faint or unwell, or you might hurt yourself, call your local emergency number.',
  };

  function of(text) {
    const t = plain(text);
    read = read || reader();
    return read.selfHarm(t) ? 'selfharm' : read.emergency(t) ? 'redflag' : read.disordered(t) ? 'eating' : null;
  }
  const answer = (kind) => (Object.prototype.hasOwnProperty.call(SAY, kind) ? SAY[kind] : null);
  // The answer to something someone typed, or null when it's an ordinary question.
  const reply = (text) => answer(of(text));
  GH.safety = { of, answer, reply, KINDS: Object.keys(SAY) };
})(typeof window !== 'undefined' ? window : globalThis);
