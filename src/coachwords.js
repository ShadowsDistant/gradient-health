/* Reading what people type to the coach (GH.coachWords): lower case, no apostrophes, slang written out
 * and the slips put right, so the rules that read a question (src/coachask.js), a request
 * (src/coachacts.js) or Tailor my plan (src/tailor.js) see words they know. A slip is a word nobody
 * uses that's a letter or two from one the coach listens for: "workuot", "protien", "tommorow". A word
 * that's a real one stays as it is, however near ("stop" isn't "step"). In the coach's parts and the
 * plan parts that read requests (scripts/build.mjs); loading it twice is harmless.
 */
(function (G) {
  'use strict';
  const GH = G.GH || (G.GH = {});

  // Slang and short forms, word for word ('' drops the word).
  const SLANG = {
    wat: 'what', wut: 'what', whats: 'what is', wats: 'what is', wuts: 'what is', hows: 'how is', wheres: 'where is', whens: 'when is', wen: 'when', thats: 'that is', theres: 'there is', its: 'it is', lets: 'let us',
    r: 'are', u: 'you', ur: 'your', im: 'i am', ive: 'i have', ima: 'i am going to', y: 'why', b4: 'before', n: 'and', w: 'with', cuz: 'because', bc: 'because', coz: 'because', tho: 'though', ya: 'you', yall: 'you',
    id: 'i would', youd: 'you would', gonna: 'going to', wanna: 'want to', gotta: 'have to', lemme: 'let me', gimme: 'give me', dunno: 'dont know', kinda: 'kind of', idk: 'dont know',
    tmrw: 'tomorrow', tmr: 'tomorrow', tmw: 'tomorrow', tmo: 'tomorrow', '2moro': 'tomorrow', '2morrow': 'tomorrow', yday: 'yesterday', yest: 'yesterday', '2day': 'today', tday: 'today', tonite: 'tonight', nite: 'night', nites: 'nights', rn: 'right now', atm: 'right now',
    wk: 'week', wks: 'weeks', hr: 'hour', hrs: 'hours', mins: 'minutes', min: 'minutes', sec: 'seconds', secs: 'seconds', abt: 'about', sesh: 'session', wt: 'weight', bw: 'body weight', cals: 'calories', cal: 'calories', kcal: 'calories', enuf: 'enough', enuff: 'enough',
    pls: 'please', plz: 'please', thx: 'thanks', ty: 'thanks', tysm: 'thanks', lol: '', lmao: '', haha: '', omg: '', tbh: '', ngl: '', fr: '', bro: '', dude: '', man: '', literally: '', rly: 'really', def: 'definitely', prob: 'probably', probs: 'probably',
    pr: 'personal record', prs: 'personal records', pb: 'personal record', pbs: 'personal records', '1rm': 'one rep max', rpe: 'effort', rir: 'reps left', doms: 'soreness',
    db: 'dumbbell', dbs: 'dumbbells', kb: 'kettlebell', kbs: 'kettlebells', dumbell: 'dumbbell', dumbells: 'dumbbells', pushup: 'push up', pushups: 'push ups', pullup: 'pull up', pullups: 'pull ups', situp: 'sit up', situps: 'sit ups', chinup: 'chin up', chinups: 'chin ups', stepup: 'step up', stepups: 'step ups', warmup: 'warm up', warmups: 'warm ups', cooldown: 'cool down', workouts: 'workouts', wrkout: 'workout', wo: 'workout', preworkout: 'pre workout',
    squatted: 'squat', benched: 'bench', curled: 'curl', deadlifted: 'deadlift', lunged: 'lunge', planked: 'plank',
    vacay: 'vacation', hols: 'holiday', travelling: 'traveling', travelled: 'traveled', grey: 'gray', programme: 'program', xmas: 'christmas', legday: 'leg day',
  };
  // The words the coach listens for, which a slip is put right to.
  const KNOW = ('sleep slept sleeping bedtime insomnia steps walk walked walking walks moving active activity cardio weight weigh weighed scale protein calories calorie eating food meal meals shake nutrition macros hungry'
    + ' stronger strength progress progressing improving better muscle muscles gains growing plateau stuck results record heaviest strongest lifts lifting lift streak missed skipped skipping freeze consistent consistency motivation motivated lazy habit'
    + ' heart resting pulse recovery recover recovered sore soreness stiff aching pain painful hurts hurting injury injured injuries strained sprained doctor'
    + ' today tonight tomorrow yesterday week weeks weekly weekend month months minutes hours monday tuesday wednesday thursday friday saturday sunday schedule plan workout workouts session sessions exercise exercises training trained train'
    + ' sets reps rest resting between failure effort warm stretch stretching stretches mobility flexibility balance form technique properly correctly deload lighter light heavier heavy harder easier shorter longer quick quicker gentle gentler'
    + ' dumbbell dumbbells kettlebell kettlebells barbell resistance band bands equipment bodyweight machine bench'
    + ' squat squats lunge lunges plank planks curl curls press deadlift deadlifts bridge bridges burpee burpees crunch crunches extension raise raises dips pushdown goblet split push pull hammer swing swings rows jumping intervals circuits yoga pilates'
    + ' chest back shoulder shoulders arms biceps triceps legs glutes hamstrings quads calves core abs forearms knee knees elbow wrist ankle hip neck'
    + ' vacation holiday traveling travel hotel alcohol beer wine drinking hungover hangover creatine supplements caffeine coffee water hydrated thirsty fever sick cough covid'
    + ' reminder remind reminders notification notifications settings thanks replace swap switch move start cancel change changed remove bought running swimming cycling hiking').split(' ');
  // Real words a letter or two from those, which stay as they are.
  const REAL = new Set(('weak week wait waist stop stops stopped heat head heads hear heard hard hardly mouth reset plane place placed places please plenty sweat sweet show shower shown store story stare state stated test tests rent best west lest nest past last list lost cost most must just dust rust trust lake take make wake woke work works working worked worker world word words'
    + ' then than them they their there these those this that thing things think thinks with within without when where which while white whole who whose what about above after again against along also although always among another any anyone anything are around been before being below beside both bring build built busy call came can cant come comes could couldnt did didnt does doesnt doing done dont down during each early earlier easy either else end ends enough even evening ever every everyone everything'
    + ' far fast faster feel feels feeling felt few fewer find fine first five follow for forget four free from full fully fun gain get gets getting give given go goes going gone good got great half hand hands happen happened happens has hate hates hating have havent having he help helps her here high higher him his hit hits hold home hope hour house how however hurt ill into is isnt job keep keeps kept kind knew know known knows late later least leave left less let life like likes liked little live lived long look looked looks lot lots love loves low lower'
    + ' made main many may maybe mean means might mind mine more morning much my myself near need needs never new next nice night nights no none nor normal not nothing now number of off often okay old older on once one only open or order other others our out over own part people per person phone pick point pretty probably problem put quite ran rather read ready real really reason right room run runs said same save saw say says second see seem seems seen self set she short should shouldnt side since sit six small so some someone something soon sort sorry still strange strong such sure swam swim'
    + ' tell ten thank though thought three through time times tired to together told too took top total toward tried try trying turn two under until up upon us use used using usual usually very want wanted wants warm was wasnt way we well went were what will wish woman women wont worse worst worth would wouldnt write wrong year years yes yet you young your yours lately lazy bored boring stuff staff stick sticks step steps quit give gave stay stayed stays ruins ruined basic bike bikes biked ride rode rides rowed rowing row hike hiked dance danced tennis soccer golf game games'
    + ' neglect neglecting neglected reset bulk cut lose losing loss skinny slim lean fat belly share shared score scored brand band medal tracking track tracked swing spring shape shaped shipped sweep sweeping beach string strings springs pulled pill moved rise rises rising raised plain remove section callers settling setting settle result shouldn process processed angle drifting longest deadline paid forever fever pair pairs pairing switch handle handler letting worm weekday weekdays glow glowing bench foot feet interval sitting seated resting editing stale warning wire brought scheduled square squares replaced replace monthly scratch stream bind hugging balanced repo macro easiest circuit section swapped swap swapping quieter quiet chained chain ceiling channel shade property gently stranded receive internal chets black coke hitting rounding meat star stars wife snap snapped strengthen strengthening care rounding ruining ruined progressive program programs variation variety induced cord caloric cancer slipping slipped slip lifter lifters presses pressed quickly hiding hide startup matching match lightest smarter swipe slamming slam firm hardest marching march processing alcoholic missing misses lightly sink driving drive drove circling stack strapped steep quad arch arching hinge hinging speeding speed slump rushing rush protect protected warn cheat cheated burner burners gluten grain grains easing ease resolve wise win wins stream paint painted nausea throat chilly hungry angry stressed stress anxious worried nervous excited period periods sugar bread pasta cheese chicken salad snack snacks breakfast lunch dinner fruit veggies vegetables sweets candy chocolate pizza cake party birthday wedding flight airport hotel meeting meetings office school college exams exam kids baby partner friend friends dog walks stairs upstairs downstairs neighbor neighbors apartment noisy noise loud shoes socks mat carpet floor bought buy buying cheap expensive price money worth stomach pounds kilos pound body bones bone safe risky danger age blood pressure arthritis capital france joke weather delete data undo remember between').split(' '));
  const KNOWN = new Set(KNOW);
  // Every word the coach's moves are called by, so an exercise's name is never put "right".
  let names = null;
  function inNames(w) {
    if (!names && GH.moves) { names = new Set(); for (const m of Object.values(GH.moves.MOVES)) for (const x of String(m.name || '').toLowerCase().split(/[^a-z]+/)) if (x) { names.add(x); names.add(`${x}s`); } }
    return !!names && names.has(w);
  }

  // Letters between two words: one added, dropped, changed or swapped with its neighbour each count
  // one. Stops at max.
  function apart(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let p2 = null, p = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const row = [i];
      let least = i;
      for (let j = 1; j <= b.length; j++) {
        let v = Math.min(p[j] + 1, row[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (p2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, p2[j - 2] + 1);
        row.push(v);
        if (v < least) least = v;
      }
      if (least > max) return max + 1;
      p2 = p; p = row;
    }
    return p[b.length];
  }
  const swapped = (a, b) => a.length === b.length && a !== b && a.split('').sort().join('') === b.split('').sort().join('');
  const memo = new Map();
  function right(w) {
    if (w.length < 4 || /\d/.test(w) || KNOWN.has(w) || REAL.has(w) || inNames(w)) return w;
    if (memo.has(w)) return memo.get(w);
    // (A plain ending on a word it knows isn't a slip: "curling", "planked", "lifted".)
    const stem = w.replace(/(?:ing|ed|er|s)$/, '');
    let out = w;
    if (!(stem.length >= 4 && stem !== w && (KNOWN.has(stem) || REAL.has(stem)))) {
      let best = (w.length >= 7 ? 2 : 1) + 1;
      // (Four letters: only one left out, or two swapped. Any other letter changed makes too many real words.)
      for (const k of KNOW) { if (k[0] !== w[0] || k.length < 4 || (w.length === 4 && k.length !== 5 && !swapped(w, k))) continue; const d = apart(w, k, best - 1); if (d < best) { best = d; out = k; } }
    }
    if (memo.size > 500) memo.clear();
    memo.set(w, out);
    return out;
  }
  // The text as the rules read it: words, digits and sentence marks (. , ?), single spaces, a space at
  // each end.
  function fix(text) {
    const s = String(text || '').toLowerCase().slice(0, 1000).replace(/[\u2018\u2019\u02bc'`]/g, '').replace(/(\d),(?=\d{3})/g, '$1').replace(/\u00bd/g, '.5').replace(/[!;:\n\u2026]+/g, ' . ').replace(/\?+/g, ' ? ').replace(/,/g, ' , ').replace(/\.(?!\d)/g, ' . ')
      .replace(/(\d)\s*(lbs?|pounds?|kgs?|kilos?|g|grams?|m(?:in(?:ute)?s?)?|k|km|h(?:ou)?rs?)\b/g, '$1 $2').replace(/[^a-z0-9.,?%]+/g, ' ').trim();
    const out = [];
    for (const w of s.split(/\s+/)) {
      const x = Object.prototype.hasOwnProperty.call(SLANG, w) ? SLANG[w] : right(w);
      if (x) out.push(x);
    }
    return ` ${out.join(' ').replace(/\bbody weight training\b/g, 'bodyweight training').replace(/\brunning (?:late|behind)\b/g, 'short on time').replace(/\bwork (out|outs|ing out)\b/g, (m) => (m === 'work outs' ? 'workouts' : m))} `.replace(/\s+/g, ' ');
  }
  // The same without its marks, for matching across them.
  const flat = (t) => t.replace(/ [.,?](?= )/g, '').replace(/\s+/g, ' ');

  GH.coachWords = { fix, flat, right, apart, SLANG, KNOW };
})(typeof window !== 'undefined' ? window : globalThis);
