/* Set-up's answers as other screens show them: the detailed screens "Your answers" opens, and a short
 * line with the current answers for each (You, Plan and Settings list them). Set-up itself
 * (src/ui/onboarding.js) is a part that loads when it's needed (src/ui/lazy.js); this is what the
 * screens drawn without it read, and set-up reads it too (U.answers).
 */
(function (G) {
  'use strict';
  const GH = G.GH || (G.GH = {});
  const U = GH.ui = GH.ui || {};
  const B = () => GH.brain;
  const A = () => GH.access;

  const GOALS = [['abs', 'Visible abs'], ['arms', 'Bigger arms'], ['chest', 'Bigger chest'], ['legs', 'Legs and glutes'], ['back', 'Back and posture'], ['shoulders', 'Shoulders'], ['fat', 'Lose fat'], ['strength', 'Overall strength'], ['endurance', 'Endurance'], ['mobility', 'Mobility'], ['consistency', 'Consistency']];
  const JOINTS = [['knee', 'Knees'], ['shoulder', 'Shoulders'], ['back', 'Lower back'], ['wrist', 'Wrists'], ['elbow', 'Elbows'], ['hip', 'Hips'], ['ankle', 'Ankles'], ['neck', 'Neck']];
  // What food tracking the answers have: 'off', 'protein' or 'full'.
  const foodMode = (p) => (p.food && p.food.mode) || (p.protein && p.protein.track === false ? 'off' : 'protein');

  // Your answers: every detailed screen, one at a time from You or Settings, or all of them in a row.
  // workout: only when workouts are on. when(p): only when it applies to these answers.
  const STEPS = [
    { id: 'about', title: 'About you', section: 'About you' },
    { id: 'conditions', title: 'Anything to plan around?', section: 'About you', workout: true },
    { id: 'goals', title: 'Goals', section: 'Training', workout: true },
    { id: 'experience', title: 'Experience', section: 'Training', workout: true },
    { id: 'schedule', title: 'Schedule', section: 'Training', workout: true },
    { id: 'train', title: 'How you like to train', section: 'Training', workout: true },
    { id: 'equipment', title: 'Equipment', section: 'Training', workout: true },
    { id: 'body', title: 'Joints and sides', section: 'Training', workout: true },
    { id: 'nutrition', title: 'Weight and protein', section: 'Food', when: (p) => foodMode(p) !== 'full' },
    { id: 'food', title: 'Food', section: 'Food', when: (p) => foodMode(p) === 'full' },
    { id: 'plan', title: 'Your plan', section: 'Your plan' },
  ];
  // 1.15: how often meals hold protein-rich food, and fruit or vegetables (profile.eats).
  const EATS = [['low', 'Rarely'], ['some', 'Some meals'], ['most', 'Most meals']];
  // "Protein rarely · fruit and vegetables most meals", or '' with neither answered.
  const eatsWords = (p) => {
    const e = (p && p.eats) || {};
    const w = (v) => (EATS.find((x) => x[0] === v) || [])[1];
    return [w(e.protein) ? `Protein ${w(e.protein).toLowerCase()}` : null, w(e.produce) ? `${w(e.protein) ? 'fruit' : 'Fruit'} and vegetables ${w(e.produce).toLowerCase()}` : null].filter(Boolean).join(' · ');
  };
  // 1.16: "How you like to train", the four one-tap questions of its research (B4, R15), word for
  // word. Each has a default and can be skipped; src/kinds.js plans from them.
  const TRAIN = [
    { key: 'likes', q: 'Which of these would you look forward to?', multi: true, def: 'auto', opts: [['strength', 'Strength workouts'], ['circuits', 'Fast circuits that get you sweating'], ['walks', 'Walks'], ['flows', 'Stretching and yoga-style flows'], ['bursts', 'Short bursts through the day, 1 to 5 minutes'], ['auto', 'You choose for me']] },
    { key: 'breath', q: 'How do you feel about getting out of breath?', def: 'bursts', opts: [['hard', 'I like pushing hard'], ['bursts', 'Fine in short bursts'], ['easy', 'I\'d rather keep it comfortable']] },
    { key: 'blocker', q: 'What usually gets in the way?', def: 'new', opts: [['time', 'Not enough time'], ['bored', 'I get bored'], ['hard', 'It feels too hard, or I get too sore'], ['restart', 'I stop after a break and don\'t restart'], ['new', 'Nothing yet, I\'m new to this']] },
    { key: 'sure', q: 'How sure are you that you\'ll do two workouts next week?', def: 'fairly', opts: [['very', 'Very sure'], ['fairly', 'Fairly sure'], ['not', 'Not sure']] },
  ];
  U.answers = { GOALS, JOINTS, STEPS, foodMode, EATS, eatsWords, TRAIN };

  // The screens You and Settings list under "Your answers" for this person.
  U.editableSteps = () => {
    const p = U.S && U.S.profile;
    return STEPS.filter((s) => !s.modes && s.id !== 'plan' && (!s.workout || !p || p.workouts !== false) && (!s.when || !p || s.when(p)));
  };
  // Every piece of equipment the person has ticked (each weight counts once).
  U.equipCount = (eq) => (eq.db || []).length + (eq.kb || []).length + ['ball', 'band', 'bar', 'table'].filter((k) => eq[k]).length;
  // "Home · 5 items", "Gym · 14 items", "Home and gym": what the Equipment rows show.
  U.equipSummary = (p) => {
    const home = U.equipCount(p.equipment || {});
    const g = p.gym || {};
    const gymN = Object.entries(g).filter(([k, v]) => k !== 'dbMax' && k !== 'bar' && v === true).length + (g.dbMax > 0 ? 1 : 0);
    const w = p.where || 'home';
    if (w === 'gym') return gymN ? `Gym · ${U.plural(gymN, 'item')}` : 'Gym';
    if (w === 'both') return 'Home and gym';
    return home ? U.plural(home, 'item') : 'Bodyweight only';
  };
  const EXP = { never: 'Never really trained', onoff: 'Now and then', lt1: 'Under a year, steadily', '1to3': '1 to 3 years', '3plus': 'More than 3 years' };
  // A short line with the current answers on one set-up screen, for the "Your answers" list.
  U.answerSummary = (id, p) => {
    const w = p.weightKg ? U.fmtW(p.weightKg, 0) : null;
    const names = Object.fromEntries(GOALS);
    const pr = p.protein || {};
    // One sentence-case line: a list's later items in lower case ("Visible abs, bigger arms").
    const listed = (a) => a.map((s, i) => (i ? s.toLowerCase() : s)).join(', ');
    switch (id) {
      case 'about': return [p.age ? `${p.age} years` : null, w, p.heightCm ? (U.lb() ? `${Math.floor(p.heightCm / 30.48)} ft ${Math.round(p.heightCm / 2.54 % 12)} in` : `${p.heightCm} cm`) : null, eatsWords(p) || null].filter(Boolean).join(' · ') || 'Age, weight and height';
      case 'conditions': { const list = (p.conditions || []).map((c) => (A().CONDITIONS.find((x) => x.id === c) || {}).name).filter(Boolean); return list.length ? listed(list) : 'Nothing to plan around'; }
      case 'goals': return listed((p.goals || []).map((g) => names[g] || g)) || 'Consistency';
      case 'experience': return EXP[p.experience] || 'How long you\'ve trained';
      case 'schedule': return `${p.days} days a week · ${p.minutes} min`;
      case 'train': {
        // "Walks, flows · fine in short bursts", or what the questions are when none is answered.
        const q = GH.kinds ? GH.kinds.answers(p) : null;
        if (!q || !q.asked) return 'What you like, and what gets in the way';
        const w = (k, v) => ((TRAIN.find((x) => x.key === k).opts.find((o) => o[0] === v) || [])[1] || '');
        const likes = q.likes[0] === 'auto' ? 'You choose for me' : listed(q.likes.map((v) => w('likes', v).replace(/ that .*|, 1 to 5.*| workouts$/, '')));
        return `${likes} · ${w('breath', q.breath).toLowerCase()}`;
      }
      case 'equipment': return U.equipSummary(p);
      case 'body': return (p.careful || []).length ? `Careful with ${(p.careful || []).map((j) => (JOINTS.find((x) => x[0] === j) || [j, j])[1].toLowerCase()).join(', ')}` : 'Injuries, stronger side, jumping';
      case 'nutrition': return `${GH.food.goalOf(p) === 'lose' ? 'Lose' : p.weightGoal === 'gain' ? 'Gain' : 'Maintain'} weight · ${pr.track === false ? 'protein goal off' : proteinWords(p)}`;
      case 'food': return `${GH.food.goalOf(p) === 'lose' ? 'Lose' : p.weightGoal === 'gain' ? 'Gain' : 'Maintain'} weight · calories and macros`;
      default: return '';
    }
  };
  // "About 120 g of protein a day" from the weight and the amount per weight picked.
  function proteinWords(p) {
    const kg = p.weightKg;
    const per = (p.protein && p.protein.perLb) || 0.8;
    return kg ? `about ${Math.round(per * kg * B().LB_PER_KG / 5) * 5} g of protein a day` : 'a protein goal';
  }
})(typeof window !== 'undefined' ? window : globalThis);
