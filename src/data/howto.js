/* How to do each move, in words (GH.howto): the walk-through a move gets the first time someone
 * meets it, and its How to sheet afterwards. A part of its own (the `howto` chunk, with
 * src/ui/howto.js): nothing on the first screen needs it.
 *
 * Every move reads in the same three beats (the 1.16 research, R21 and R23): where to start (the
 * position, what to hold, where feet and hands go), the move itself, and where it ends. Then its one
 * common mistake with what to do instead (R25), where it should be felt (R22) and how to breathe.
 *
 * The words come from the move's own data where that says it well: a number in HOW is one of the
 * move's three cues (src/data/moves.js), and a move not listed uses its cues as they stand (set-up,
 * move, finish, which is how most are written). A sentence is written out here where the cues are
 * form tips and don't say where to stand or how the rep ends. A slower, paused or faster version of
 * a move (LIKE) is its plain version's three beats plus its own tempo line.
 */
(function (G) {
  'use strict';
  const GH = G.GH || (G.GH = {});
  const M = () => GH.moves;

  // Finishes many moves share.
  const PUSH_UP = 'Push back up until your arms are straight.';
  const ARMS_LONG = 'Lower all the way until your arms are straight.';
  const BRIDGE_END = 'Squeeze at the top, then lower slowly.';
  const HOLD_END = 'Hold until the time is up, then lower gently.';
  const KEEP_ON = 'Keep a steady pace until the timer says rest.';
  const REACH_BACK = 'Let your arms reach forward again slowly.';
  const HALFWAY = 'Change direction halfway, when the screen says so.';
  const SWING_START = 'Stand with feet wider than your hips, the weight held in both hands.';
  const HINGE_ROW = 'Hold a weight in each hand and hinge forward with a flat back, arms hanging.';
  const BRIDGE_START = 'Lie on your back, knees bent, feet flat and close to your hips.';
  const BRIDGE1_START = 'Lie on your back with one foot planted and the other leg straight.';
  const BIRD = ['Get on hands and knees, hands under shoulders, knees under hips.', 'Reach one arm forward and the opposite leg back, hips level.', 'Hold a second, then bring them back down.'];
  const WALL_HOLD = 'Stand side-on to a wall, fingertips on it.';
  const FACE_WALL = 'Stand facing a wall, fingertips on it.';
  const SELF_UP = 'Push up into it, firm and steady, until the time is up.';
  const SELF_DOWN = 'Push down into it, firm and steady, until the time is up.';
  const MACHINE_PAD = 'Sit in the machine, knees in line with its pivot, the pad on your lower shins.';

  // id: [start, move, finish]. A number is that cue of the move; a string is the sentence.
  const HOW = {
    /* Curls */
    curl_towel: ['Sit down, step on the middle of a towel and hold its ends, elbows bent to 90.', 'Pull up hard against your foot. Nothing moves.', 'Keep pulling until the time is up.'],
    curl_band: ['Stand on the band, an end in each hand, palms forward.', 'Curl your hands up to your shoulders, elbows pinned to your sides.', ARMS_LONG],
    curl_hammer: ['Stand tall, a dumbbell in each hand, thumbs up, palms facing in.', 'Curl both weights up to your shoulders, elbows pinned to your sides.', 2],
    curl_std: ['Stand tall, a dumbbell in each hand, palms facing forward.', 'Curl both weights up to your shoulders, elbows pinned to your sides.', ARMS_LONG],
    curl_1arm: ['Stand tall with a dumbbell in one hand, palm facing forward.', 'Curl it up to your shoulder, elbow pinned to your side.', 'Lower all the way until your arm is straight.'],
    hammer_1arm: ['Stand tall with a dumbbell in one hand, thumb up, palm facing in.', 'Curl it up to your shoulder, elbow pinned to your side.', 2],
    curl_conc: ['Sit on a chair, lean forward and brace your elbow on your inner thigh.', 'Curl the weight up to your shoulder.', 2],
    /* Triceps */
    tri_skull: ['Lie on your back, knees bent, weights held straight up over your chest.', 'Bend your elbows to lower the weights beside your head.', 'Straighten your arms again without locking hard.'],
    tri_oh: ['Stand tall and hold the weight overhead in both hands, arms straight.', 'Bend your elbows to lower it behind your head, elbows pointing up.', 'Straighten your arms back overhead.'],
    tri_band: ['Anchor the band at the top of a door and face it, elbows bent at your sides.', 1, 2],
    tri_band_oh: [0, 'Straighten your arms overhead, elbows close to your head.', 'Lower your hands behind your head slowly.'],
    tri_dip_bent: ['Sit on the edge of a sturdy chair, hands beside your hips, and slide your hips off, knees bent.', 'Bend your elbows to lower your hips until your elbows reach 90.', PUSH_UP],
    tri_dip: ['Sit on the edge of a sturdy chair, hands beside your hips, and slide your hips off, legs straight.', 'Bend your elbows to lower your hips until your elbows reach 90.', PUSH_UP],
    tri_diamond: ['Get into a push-up position with your hands close, thumbs and fingers touching.', 'Lower your chest to your hands, elbows brushing your ribs.', PUSH_UP],
    tri_oh_one: ['Stand tall and hold one dumbbell overhead, arm straight, your other hand on that elbow.', 'Bend your elbow to lower the weight behind your head.', 'Straighten your arm back overhead.'],
    tri_close_incline: ['Put your hands on the couch edge, a hand\'s width apart, and step your feet back.', 'Lower your chest to the edge, elbows brushing your ribs.', PUSH_UP],
    tri_close_knee: ['Kneel and walk your hands forward, a hand\'s width apart, hips in line with your back.', 'Lower your chest to the floor, elbows brushing your ribs.', PUSH_UP],
    /* Chest */
    push_wall: ['Stand an arm\'s length from a wall, hands on it at shoulder height.', 'Bend your elbows and lean in until your nose nearly touches.', 'Push back until your arms are straight.'],
    push_incline: ['Put your hands on the couch edge, shoulder-width apart, and step your feet back.', 'Lower your chest to the edge, body straight.', PUSH_UP],
    push_knee: ['Kneel and walk your hands forward until your hips line up with your back.', 1, PUSH_UP],
    push_std: ['Hands under your shoulders, legs long, body in one straight line.', 1, PUSH_UP],
    push_decline: ['Hands on the floor, toes up on the couch, body straight.', 1, PUSH_UP],
    push_archer: ['Get into a push-up position with your hands wide.', 'Shift over one arm and lower. The other arm stays nearly straight.', 'Push back up to the middle.'],
    chest_press: ['Lie on your back, knees bent, a dumbbell in each hand held straight up.', 1, 2],
    chest_fly: ['Lie on your back, knees bent, weights held up over your chest, elbows soft.', 'Open your arms wide until they touch the floor.', 2],
    chest_press1: ['Lie on your back, knees bent, one dumbbell held straight up, the other arm on the floor.', 'Lower until your upper arm touches the floor, hips level.', 'Press straight up again.'],
    /* Legs: squats and lunges */
    sq_bw: ['Stand with your feet shoulder-width apart, toes slightly out.', 1, 2],
    sq_goblet: ['Stand with your feet shoulder-width apart and hold the weight at your chest.', 1, 2],
    sq_goblet_lunge: ['Stand tall and hold the weight at your chest.', 'Step one foot back and lower straight down.', 2],
    sq_split: ['Take a long stance, one foot in front, both feet pointing forward.', 1, 'Push through your front heel to stand back up.'],
    sq_lunge: ['Stand tall, feet hip-width apart.', 'Step one foot back and lower straight down.', 2],
    sq_bulgarian: ['Stand a big step in front of the couch and rest your back foot on it, laces down.', 1, 2],
    sq_pistol: [0, 1, 'Touch the chair lightly, then stand up without rocking.'],
    sq_wallsit: ['Lean your back flat on a wall and walk your feet out.', 'Slide down until your thighs are level, knees over your ankles, and hold.', 'Hold until the time is up, then slide back up.'],
    sq_jump: ['Stand with your feet shoulder-width apart.', 'Dip into a quarter squat, then jump straight up.', 'Land softly on the balls of your feet and sink into the next one.'],
    /* Legs: hinges and bridges */
    hg_bridge: [BRIDGE_START, 1, BRIDGE_END],
    hg_bridge1: [BRIDGE1_START, 'Drive your hips up, keeping them level.', BRIDGE_END],
    hg_deadlift: ['Stand tall holding the weight in front of you, feet hip-width apart.', 'Push your hips back and lower the weight between your feet, back flat.', 2],
    hg_swing: [SWING_START, 'Hike it back between your legs, then snap your hips forward so it floats to chest height.', 'Let it swing back down between your legs for the next one.'],
    hg_rdl: ['Stand holding the weight, one foot a step back on its toes like a kickstand.', 'Push your hips back and lower the weight down your front leg.', 'Stop at a hamstring stretch, then stand tall again.'],
    hg_sldl: ['Stand on one leg, knee soft, holding the weight.', 'Tip forward from your hips as your back leg rises behind you.', 'Stand back up tall, hips square to the floor.'],
    hg_swing1: ['Stand with feet wider than your hips, the weight in one hand.', 'Hike it back between your legs, then snap your hips forward so it floats to chest height.', 'Let it swing back down between your legs for the next one.'],
    gl_bridge: [BRIDGE_START, 'Drive through your heels to lift your hips.', BRIDGE_END],
    gl_kbbridge: ['Lie on your back, knees bent, feet flat, the weight held on your hips.', 'Drive through your heels to lift your hips.', BRIDGE_END],
    gl_thrust: ['Sit on the floor with your upper back against the couch edge, the weight on your hips.', 'Drive your hips up until your thighs are level, chin tucked.', 'Lower your hips slowly.'],
    gl_bridge1: [BRIDGE1_START, 'Drive your hips up, keeping them level.', BRIDGE_END],
    gl_thrust1: ['Upper back on the couch edge, one foot planted, the other leg lifted.', 'Drive your hips up, keeping them level.', 'Lower your hips slowly.'],
    /* Legs: calves and hamstrings */
    calf_wall_slow: [FACE_WALL, 'Rise high onto the balls of your feet and hold a second.', 'Lower your heels all the way down.'],
    calf_load: ['Stand tall holding the weight with long arms.', 'Rise as high as you can onto the balls of your feet.', 2],
    ham_walkout: ['Lie on your back, knees bent, and lift into a glute bridge.', 1, 2],
    ham_slide: ['Lie on your back, heels on a towel on a smooth floor, hips lifted.', 'Slide your heels out slowly until your legs are nearly straight.', 2],
    ham_band_gm: ['Stand on the band and loop it across your upper back.', 'Soft knees, push your hips back and tip forward with a flat back.', 'Stand tall and squeeze your glutes.'],
    ham_slide1: ['Lie on your back, one heel on the towel, the other leg lifted, hips up.', 'Slide that heel out slowly.', 2],
    /* Back */
    row_superman: ['Lie face down, arms long overhead, chest and arms lifted.', 1, 2],
    row_door: ['Grip a doorframe at chest height, toes close to it, and lean back on straight arms.', 2, 'Lower back slowly until your arms are straight.'],
    row_band_high: ['Anchor the band at the top of a closed door and hold an end in each hand, arms long.', 1, REACH_BACK],
    row_towel: ['Loop a towel round a sturdy door handle, hold both ends and lean back on straight arms.', 2, 'Lower back slowly until your arms are straight.'],
    row_table: ['Lie under a sturdy table and grip its edge, body straight from heels to head.', 2, 'Lower slowly until your arms are straight.'],
    row_band: ['Anchor the band at chest height, hold an end in each hand and step back until it is taut.', 1, REACH_BACK],
    row_db: [HINGE_ROW, 'Pull your elbows back to your hips and squeeze your shoulder blades.', 'Lower until your arms hang straight.'],
    row_chair: ['Put your free hand on the chair seat, back flat, the weight hanging from your other hand.', 1, 'Lower until your arm hangs straight.'],
    pull_hang: ['Grip the bar with your hands shoulder-width apart and hang with straight arms.', 'Pull your shoulders down a little, away from your ears, and hang still.', 'Hold until the time is up, then step down.'],
    pull_scap: [0, 'Pull your shoulder blades down and back. Your body rises an inch.', 'Relax back into the hang.'],
    pull_neg: ['Jump or step up so your chin is over the bar.', 1, 'At the bottom, let go, reset and go again.'],
    pull_chin: ['Hang from the bar with your palms facing you, arms straight.', 1, 2],
    pull_up: ['Hang from the bar with your palms facing away, arms straight.', 'Pull up until your chin clears the bar, elbows down to your ribs.', 2],
    rear_towel: ['Stand tall and hold a towel taut in front of you, arms straight.', 1, 'Keep pulling until the time is up.'],
    rear_band: ['Stand tall and hold the band in front of you, arms straight at shoulder height.', 'Pull it apart until it touches your chest.', 'Let your hands come back together slowly.'],
    rear_ytw: ['Lie face down, forehead on a towel, arms overhead.', 1, 'Lower your arms and go again.'],
    rear_face_band: ['Anchor the band high on a closed door and hold an end in each hand, arms long.', 1, 2],
    rear_high_pull: [SWING_START, 'Hike it back, snap your hips and pull it to your chest, elbows high and wide.', 'Let it swing back down between your legs.'],
    rear_fly: [HINGE_ROW, 'Open your arms out to the sides, leading with your elbows.', 'Lower slowly until your arms hang down.'],
    back_birddog: BIRD,
    back_superman: [0, 'Lift your arms, chest and legs together and hold.', HOLD_END],
    /* Shoulders */
    press_pike_incline: ['Put your hands on the couch edge and walk your feet in until your hips are high.', 1, 2],
    press_db: ['Stand tall with a dumbbell at each shoulder, palms forward.', 1, 'Lower back to your shoulders slowly.'],
    press_pike: ['Hands and feet on the floor, hips high, body in an upside-down V.', 1, PUSH_UP],
    press_1arm: ['Stand tall with the weight at one shoulder, forearm straight up.', 1, 'Lower back to your shoulder slowly.'],
    press_pike_decline: ['Hands on the floor, toes up on the couch, hips over your shoulders.', 1, 'Press the floor away until your arms are straight.'],
    raise_wall_iso: [0, 1, 'Keep pushing until the time is up.'],
    raise: ['Stand tall, a dumbbell in each hand at your sides, elbows slightly bent.', 1, 2],
    raise_band: ['Stand on the band, an end in each hand at your sides.', 1, 2],
    raise_lean: ['Hold the wall with one hand and lean away, a dumbbell in the other hand.', 1, 'Lower slowly to your side.'],
    /* Abs */
    ab_deadbug: ['Lie on your back, arms straight up, knees bent over your hips, lower back pressed down.', 1, 'Bring them back, then the other side.'],
    ab_revcrunch: ['Lie on your back, knees bent over your hips, hands by your sides.', 1, 2],
    ab_legraise: ['Lie on your back, legs straight, lower back pressed down.', 1, 2],
    ab_hollow: ['Lie on your back, arms overhead, lower back glued to the floor.', 'Lift your shoulders and legs off the floor and reach long.', HOLD_END],
    ab_vup: ['Lie flat on your back, arms overhead, legs straight.', 1, 2],
    abl_crunch: ['Lie on your back, knees bent, hands by your temples, elbows wide.', 1, 2],
    abl_kb: ['Lie on your back, knees bent, the weight held on your chest.', 1, 2],
    abl_kb_arms: ['Lie on your back, knees bent, the weight held above your chest on straight arms.', 1, 2],
    abl_situp: ['Lie on your back, feet tucked under the couch, the weight at your chest.', 'Sit all the way up.', 2],
    rot_russian: ['Sit with your knees bent and feet down, lean back a little, chest tall.', 'Turn your ribs and touch beside one hip, then the other.', 'Keep turning from side to side. Each touch counts.'],
    rot_chop: ['Stand with your feet wide and hold the weight high over one shoulder.', 'Chop down across to the other hip, pivoting your back foot.', 'Bring it back up the same path.'],
    rot_russian_up: ['Sit and lean back a little, knees bent, feet off the floor.', 'Turn your ribs to one side, then the other.', 'Keep turning from side to side. Each turn counts.'],
    rot_kneel_chop: ['Kneel on one knee, hips square, the weight held high on that side.', 1, 'Bring it back up the same path.'],
    rot_toss: ['Stand tall, holding the ball at your chest.', 'Dip, then drive up and toss it a foot above your hands.', 2],
    side_knee: ['Lie on your side, elbow under your shoulder, knees bent.', 'Lift your hips into a straight line from knees to head and hold.', HOLD_END],
    side_carry: ['Stand tall with the weight in one hand at your side.', 'Walk in short, steady steps, shoulders level.', 'Keep walking until the time is up.'],
    side_plank: ['Lie on your side, elbow under your shoulder, feet stacked.', 'Lift your hips into a straight line from feet to head and hold.', HOLD_END],
    side_march: ['Stand tall with the weight in one hand at your side.', 'March on the spot, driving each knee to hip height.', 'Keep marching until the time is up.'],
    side_star: ['Get into a side plank, elbow under your shoulder, hips high.', 1, HOLD_END],
    /* Conditioning */
    fin_swing: [SWING_START, 'Hike it back, then snap your hips forward so it floats up.', 'Keep swinging until the timer says rest.'],
    fin_swing1: ['Stand with feet wider than your hips, the weight in one hand.', 'Hike it back, then snap your hips forward so it floats up.', 'Keep swinging until the screen says to switch hands.'],
    fin_slam: ['Stand tall and reach the ball overhead.', 'Slam it down in front of your feet, then hinge to pick it up.', KEEP_ON],
    fin_toss: ['Stand tall, holding the ball at your chest.', 'Dip, drive up and toss it a little way, then catch it softly.', KEEP_ON],
    fin_march: ['Stand tall.', 'March on the spot, knees to hip height, arms pumping.', KEEP_ON],
    fin_pulse: ['Stand with your feet shoulder-width apart and sit into a squat.', 'Stay low and pulse up and down a few inches.', KEEP_ON],
    fin_jacks: ['Stand tall, feet together, arms by your sides.', 'Jump your feet wide as your arms go all the way up, then jump back.', KEEP_ON],
    fin_climbers: ['Get into a push-up position, hands under your shoulders.', 'Drive one knee toward your chest, then the other, hips low.', KEEP_ON],
    fin_step_jacks: ['Stand tall, feet together, arms by your sides.', 'Step one foot out as your arms go up, step back in, then the other side.', KEEP_ON],
    fin_squat_thrust: ['Stand tall.', 'Squat, put your hands on the floor and step back to a plank, one foot at a time.', 'Step back in and stand tall, then go again.'],
    fin_burpee: ['Stand tall.', 'Put your hands down, jump your feet back, then jump them in.', 'Jump up, land soft, and go again.'],
    /* Warm-up and mobility */
    wu_halo: ['Stand tall and hold the bell upside down by the horns, at your chest.', 1, HALFWAY],
    wu_circles: ['Stand tall with your arms straight out to the sides.', 'Make small, steady circles with your hands.', 'Keep circling until the time is up, shoulders down.'],
    wu_squat: ['Stand with your feet shoulder-width apart, toes slightly out.', 1, 2],
    wu_angels: ['Stand with your back flat against a wall, arms up like a goalpost.', 'Slide your arms up overhead and back down, elbows and wrists back.', 'Keep going until the time is up.'],
    wu_legswing: ['Stand side-on to a wall or chair and hold it for balance.', 1, 'Let the swings grow bigger until the screen says to switch legs.'],
    wu_scap: ['Get into a push-up position on straight arms.', 1, 2],
    wu_pullapart: ['Stand tall and hold the band in front of you, arms straight at shoulder height.', 'Pull it apart until it touches your chest.', 'Let your hands come back together, at an easy pace.'],
    mob_catcow: ['Get on hands and knees, hands under shoulders, knees under hips.', 'Tuck your chin and your tailbone under as your back rounds up.', 'Then lift your head and tailbone as your belly sinks. Move with your breath.'],
    mob_wgs: ['Step into a long lunge, back knee off the floor, on the ball of your back foot.', 'Bring your elbow down to your front instep.', 'Then turn and reach that arm to the ceiling.'],
    mob_hipflexor: ['Kneel on one knee, on a towel, your other foot in front.', 1, 'Reach the arm on the kneeling side up, and hold the stretch.'],
    mob_squat: ['Stand with your feet a little wider than your hips.', 'Sit as low as you comfortably can, elbows pushing your knees out.', 'Hold, heels down if you can, until the time is up.'],
    mob_child: ['Kneel with your knees hip-width apart and sink your hips back toward your heels.', 'Reach your arms long along the floor and let your forehead rest.', 'Breathe slowly until the time is up.'],
    mob_9090: ['Sit tall, knees bent, feet wide, hands on the floor behind you.', 1, 2],
    mob_calf: [0, 'Press your back heel down, knee straight, and lean in until you feel your calf.', 'Hold the stretch until the time is up.'],
    mob_chest: ['Stand tall and clasp your hands behind your back.', 1, 'Ease off, then lift again, chest up.'],
    mob_ankle: ['Kneel on one knee with your front foot flat.', 1, 2],
    walk: ['Head outside, or anywhere you can walk.', 'Walk at an easy pace you can talk at, arms swinging.', 'Keep going for 10 to 15 minutes.'],
    /* Impact for bones */
    imp_heel: [FACE_WALL, 'Rise onto your toes, then let your heels drop to the floor with a firm thud.', 'Do 10, walk for 15 seconds, and go again until the time is up.'],
    imp_stamp: ['Stand tall near a wall or counter.', 'Lift one knee and stamp that foot down firmly. Swap feet each time.', 'Do 10, walk for 15 seconds, and go again until the time is up.'],
    imp_jog: ['Stand tall, arms relaxed.', 'Jog on the spot with light, quick steps, letting each heel touch down.', 'Do 20 steps, walk for 15 seconds, and go again until the time is up.'],
    /* Gym */
    bench_bb: ['Lie on the bench, eyes under the bar, feet planted, and lift the bar off.', 1, 2],
    bench_db: ['Lie on the bench with a dumbbell over each shoulder, palms forward.', 1, 2],
    press_machine: ['Sit with your back on the pad, handles level with your mid-chest.', 1, 2],
    bench_smith: ['Lie on the bench so the bar lands on your lower chest, and turn it off the hooks.', 'Lower the bar to your lower chest with control.', 2],
    incline_db: ['Set the bench at 30 to 45 degrees and lie back, a dumbbell over each shoulder.', 1, 2],
    incline_bb: ['Set the bench at 30 to 45 degrees, lie back and lift the bar off.', 1, 2],
    incline_smith: ['Set the bench so the bar lands on your upper chest, and turn it off the hooks.', 'Lower it to your upper chest, elbows under the bar.', 2],
    fly_cable: ['Set both pulleys high, take a handle in each hand and step forward, arms wide.', 1, 2],
    fly_pec: ['Sit with your back on the pad, the handles at chest height.', 1, 2],
    fly_db: ['Lie on the bench, dumbbells held over your chest, palms facing, elbows slightly bent.', 1, 2],
    squat_bb: ['Set the bar on your upper back, step out of the rack, feet shoulder-width apart.', 1, 2],
    squat_smith: ['Set the bar on your upper back, feet a little in front of it, and turn it off the hooks.', 1, 2],
    leg_press: ['Sit in the leg press with your feet shoulder-width apart, flat on the plate.', 1, 2],
    rdl_bb: ['Stand tall holding the bar against your thighs, knees soft.', 1, 2],
    deadlift_bb: ['Stand with the bar over your mid-foot, bend down and grip it, shins touching it.', 'Flat back, push the floor away and stand up tall.', 'Lower it the same way, back flat.'],
    rdl_db: ['Stand tall with a dumbbell in each hand at your sides, knees soft.', 1, 2],
    thrust_bb: ['Sit with your upper back on the bench, the padded bar over your hips, feet flat.', 1, BRIDGE_END],
    leg_curl: [MACHINE_PAD, 1, 'Straighten slowly and set the stack down gently.'],
    leg_ext: [MACHINE_PAD, 1, 2],
    split_db: ['Take a long stance, one foot in front, a dumbbell in each hand.', 1, 'Push through your front heel to stand back up.'],
    leg_curl_db: ['Lie face down on a bench, knees just off the end, a dumbbell squeezed between your feet.', 'Curl your heels up toward you.', 'Lower slowly until your legs are straight.'],
    calf_smith: ['Stand with the balls of your feet on a plate or step, the bar on your shoulders.', 1, 2],
    calf_db: ['Stand with the balls of your feet on a plate or step, a dumbbell in each hand.', 1, 2],
    calf_press: ['Sit in the leg press, the balls of your feet on the bottom edge of the plate, legs nearly straight.', 'Push the plate away through your toes.', 2],
    pulldown: ['Sit with your thighs under the pad and grip the bar a bit wider than your shoulders.', 1, 2],
    row_cable: ['Sit tall, feet on the plate, knees soft, and take the handle with straight arms.', 1, 2],
    row_bb: ['Hold the bar and hinge forward until your back is at about 45 degrees, arms straight.', 1, 2],
    row_chest: ['Lie chest-down on the incline pad, feet planted, a dumbbell hanging from each hand.', 1, 2],
    face_pull: ['Set the pulley at face height, take the rope in an overhand grip and step back.', 1, 2],
    rev_fly_machine: ['Sit facing the pad, handles at shoulder height, arms out in front.', 1, 2],
    ohp_db: ['Sit on an upright bench, back flat against it, a dumbbell at each shoulder.', 1, 2],
    ohp_bb: ['Stand with the bar on your front shoulders, hands just outside them.', 'Press straight up, moving your head back and then through.', 'Lock out overhead, then lower to your shoulders.'],
    press_shoulder_machine: ['Sit with your back on the pad, the handles at shoulder height.', 1, 2],
    raise_cable: ['Stand side-on to a low pulley and hold the handle in your far hand, the cable in front of you.', 1, 2],
    curl_bb: ['Stand tall holding the bar, hands shoulder-width apart, palms up.', 1, 2],
    curl_incline: ['Lie back on a 45 to 60 degree incline, arms hanging straight down, palms forward.', 'Curl both weights up, elbows staying back.', 'Lower until your arms hang straight.'],
    curl_cable: ['Set the pulley low, stand close to it and hold the bar, palms up.', 1, 2],
    pushdown_cable: ['Stand facing a high pulley and hold the rope, elbows pinned to your sides.', 1, 2],
    oh_ext_cable: ['Face away from the cable with the rope behind your head, upper arms by your ears.', 'Straighten your arms up and forward.', 2],
    skull_ez: ['Lie on the bench with the bar held over your chest, upper arms tilted slightly back.', 1, 2],
    cg_bench: ['Lie on the bench, hands shoulder-width on the bar, and lift it off.', 1, 2],
    dip_bar: ['Grip the bars and lock your arms out, shoulders down.', 1, 2],
    cable_crunch: [0, 1, 'Roll back up slowly, hips still.'],
    pallof: ['Stand side-on to the anchor and hold the handle at your chest with both hands.', 1, 2],
    rower_int: ['Sit on the rower, feet strapped in, and take the handle.', 'Push with your legs, lean back, then pull the handle to your ribs.', 'Arms out, lean forward, slide in. Row hard until the timer says rest.'],
    bike_int: ['Set the seat at hip height, so your knee stays slightly bent at the bottom.', 1, 'When the timer says rest, spin easy.'],
    incline_walk: ['Set a steep incline and a brisk walking pace.', 'Walk tall with your arms swinging, hands off the rails.', 'Keep going until the time is up.'],
    /* Seated and gentle */
    ls_march: [0, 1, 'Keep marching until the time is up.'],
    ls_lift: ['Sit tall and straighten one leg, heel on the floor.', 1, 2],
    ls_heel: ['Sit tall, feet flat, hands on your thighs.', 1, 2],
    ls_press: ['Sit tall, loop the band round one foot and hold its ends, knee bent.', 1, 2],
    hp_seat_hinge: ['Sit tall, arms crossed, back straight.', 1, 2],
    cu_seat_band: ['Sit tall, the band under your feet, an end in each hand.', 'Curl your hands up to your shoulders, elbows pinned to your sides.', 'Lower slowly until your arms are straight.'],
    cu_seat: ['Sit tall, a dumbbell in each hand, elbows by your sides.', 'Curl both weights up to your shoulders.', ARMS_LONG],
    cu_seat_hammer: ['Sit tall, a dumbbell in each hand, thumbs up, palms facing in.', 'Curl both weights up to your shoulders, elbows by your sides.', 2],
    tr_seat_oh: ['Sit tall with a dumbbell in each hand, arms straight overhead.', 1, 2],
    tr_seat_kick: ['Sit and tip forward from your hips, a dumbbell in each hand, elbows bent at your sides.', 'Straighten your elbows back, upper arms still.', 2],
    bk_seat_row: ['Sit tall facing the door, the band anchored at chest height, an end in each hand.', 1, REACH_BACK],
    bk_seat_db_row: ['Sit and tip forward from your hips, back flat, a dumbbell hanging from each hand.', 1, 2],
    bk_seat_pulldown: ['Sit under the band, anchored high on the door, an end in each hand, arms up.', 1, 2],
    fin_seat_march: [0, 1, KEEP_ON],
    fin_seat_box: [0, 1, KEEP_ON],
    wu_seat_march: [0, 'Lift one knee, then the other, arms swinging.', 'Keep marching until the time is up.'],
    mob_wrist: [0, 'Circle your wrists slowly.', HALFWAY],
    mob_ankle_circles: ['Sit tall and straighten one leg out in front.', 1, 2],
    mob_seat_ham: ['Sit near the front of the chair, one leg straight, heel on the floor.', 1, 2],
    sh_seat_hold: [0, 1, 'Hold still until the time is up.'],
    bk_seat_apart: ['Sit tall and hold the band at chest height, arms straight out in front.', 1, 'Let your hands come back together slowly.'],
    cu_self: [0, 1, SELF_UP],
    tr_self: [0, 1, SELF_DOWN],
    ch_seat_squeeze: ['Sit tall, elbows bent, forearms up in front of you.', 1, 'Keep pressing, and breathing, until the time is up.'],
    ch_seat_band: ['Sit tall with the band round the chair back and under your arms, an end in each hand.', 1, 'Let your hands come back slowly.'],
    co_seat_pallof: ['Sit side-on to the door, the band anchored at chest height, both hands holding it at your chest.', 1, 'Bring your hands back to your chest.'],
    wu_seat_circles: [0, 'Make small, steady circles with your hands.', 'Keep circling until the time is up, shoulders down.'],
    mob_seat_twist: [0, 1, 'Keep turning gently from side to side, hips facing forward.'],
    sq_sts_slow: ['Sit near the front of the chair, arms reaching forward.', 'Nose over toes, then stand up tall.', 'Sit back down, touch the seat lightly, and stand again.'],
    lg_heel_wall: [FACE_WALL, 1, 2],
    hp_ext_chair: [0, 1, 'Bring it back down slowly, back straight.'],
    hp_abd_wall: [0, 1, 'Lower slowly, toes pointing forward.'],
    co_wall_plank: ['Put your forearms on a wall and step your feet back a little.', 'Make one straight line from head to heels, tighten your belly and hold.', 'Hold until the time is up, then step in.'],
    co_birddog: BIRD,
    bal_tandem_wall: [WALL_HOLD, 1, 'Stand tall and hold until the time is up.'],
    bal_tandem: [0, 1, 'Stand tall, arms relaxed, and hold until the time is up.'],
    bal_one_wall: [WALL_HOLD, 1, 'Stand tall and hold until the time is up.'],
    bal_walk: [0, 1, 'Keep going, looking ahead, until the time is up.'],
    bal_one: [0, 1, 'Hold still, eyes ahead, until the time is up.'],
    bal_clock: [0, 1, 'Come back to the middle. All three reaches make one rep.'],
    fin_march_easy: [0, 1, KEEP_ON],
    fin_step: ['Stand tall with room to step sideways.', 'Step out to one side and bring the other foot in, then step the other way.', KEEP_ON],
    wu_march: [0, 1, 'Start easy, then a little higher, until the time is up.'],
    wu_heel: [FACE_WALL, 1, 2],
    mob_quad: ['Stand side-on to a wall, one hand on it.', 'Bend your other knee and hold that foot behind you, knees together.', 'Stand tall and hold the stretch until the time is up.'],
    curl_self: [0, 1, SELF_UP],
    tri_self: [0, 1, SELF_DOWN],
    chest_palm: [0, 1, 'Keep pressing, and breathing, until the time is up.'],
    // (Their third cue holds or slows the way back: it is the finish as it stands.)
    row_prone_w: [0, 1, 2], bk_squeeze: [0, 1, 2], co_prone_lift: [0, 1, 2], raise_bw: [0, 1, 2], press_reach: [0, 1, 2], bk_stand_squeeze: [0, 1, 2],
  };

  // Rows for the kit a move is done with, where the figure holds it differently: with dumbbells, a
  // goblet squat and a weighted crunch hold one in each hand (src/data/moves.js, cuesBy).
  const HOW_BY = {
    db: {
      sq_goblet: ['Stand with your feet shoulder-width apart, a dumbbell in each hand at your chest.', 1, 2],
      abl_kb: ['Lie on your back, knees bent, a dumbbell in each hand on your chest.', 1, 2],
    },
  };

  // A slower, paused, 1.5-rep or faster version: its plain version's beats, with its own tempo cue.
  const LIKE = {
    curl_slow: 'curl_std', curl_half: 'curl_std', curl_hammer_slow: 'curl_hammer', tri_oh_slow: 'tri_oh', tri_oh1: 'tri_oh_one',
    push_slow: 'push_std', push_pause: 'push_std', chest_press_slow: 'chest_press', chest_press_half: 'chest_press',
    sq_goblet_pause: 'sq_goblet', sq_split_slow: 'sq_split', hg_sldl_slow: 'hg_sldl', gl_thrust_pause: 'gl_thrust',
    row_door_slow: 'row_door', row_slow: 'row_db', row_pause: 'row_db', row_half: 'row_db', row_chair_half: 'row_chair', pull_slow: 'pull_up',
    rear_ytw_hold: 'rear_ytw', rear_fly_slow: 'rear_fly', rear_fly_pause: 'rear_fly', back_ext_pause: 'back_ext', press_db_slow: 'press_db',
    raise_slow: 'raise', raise_half: 'raise', raise_pause: 'raise', abl_kb_slow: 'abl_kb',
    ls_ext_hold: 'ls_ext', cu_seat_slow: 'cu_seat', tr_seat_oh_slow: 'tr_seat_oh', ch_seat_band_slow: 'ch_seat_band',
    sq_sts_power: 'sq_sts', sq_bw_power: 'sq_bw', sq_goblet_power: 'sq_goblet', sq_sts_hands_power: 'sq_sts_hands', sq_stepup_power: 'sq_stepup', leg_press_power: 'leg_press',
  };
  // The cue of a move that sets its pace (the first that reads as one).
  const TEMPO = /slow [34] count|for a full second|hold a second at the top|Half rep, back down|an inch off the floor|Hold two seconds|hold for two seconds|Hold each letter|as fast as you can/i;
  const tempoOf = (m) => (m.cues || []).find((c) => TEMPO.test(c)) || '';

  // What to do instead of each common mistake (R25: the fix as an action).
  const FIX = {
    'Letting the pull fade halfway.': 'Pull as hard at the end as at the start.',
    'Swinging the weight up with your back.': 'Keep your back still and move only your forearms.',
    'Letting the elbows flare wide.': 'Keep your elbows pointing the same way from start to finish.',
    'Letting your elbows flare wide.': 'Keep your elbows pointing the same way from start to finish.',
    'Dropping so low your shoulders roll forward.': 'Stop when your elbows reach 90, chest up.',
    'Hips sagging toward the floor.': 'Squeeze your glutes to keep a straight line.',
    'Hips sagging or piking up.': 'Squeeze your glutes to keep a straight line.',
    'Twisting your hips to one side.': 'Keep both hips facing the floor.',
    'Letting the weights drift over your face.': 'Keep the weights over your chest, wrists over elbows.',
    'Knees caving in on the way up.': 'Push your knees out over your toes.',
    'Pushing off the floor with your back foot.': 'Let the foot on the step do the work.',
    'Front knee drifting inward.': 'Keep your front knee over your middle toes.',
    'Dropping onto the chair instead of lowering.': 'Lower slowly until you just touch the seat.',
    'Sliding up the wall when it burns.': 'Stay at the same height. Stop early if you must.',
    'Landing with straight, locked knees.': 'Land with soft, bent knees.',
    'Arching your lower back instead of using your glutes.': 'Tuck your ribs down and squeeze your glutes.',
    'Letting one hip drop.': 'Keep both hips level, like a tray of drinks.',
    'Rounding your lower back.': 'Chest proud and back flat, hinging at the hips.',
    'Squatting the swing or lifting with your arms.': 'Hinge at the hips and let them throw the weight.',
    'Opening your hips toward the ceiling.': 'Point both hips at the floor.',
    'Arching your lower back at the top.': 'Tuck your ribs down and stop when your hips are level.',
    'Bouncing at the bottom instead of lowering slowly.': 'Lower your heels slowly, all the way down.',
    'Pushing off the wall with your hands.': 'Fingertips only. Your calf lifts you.',
    'Letting your hips sag as your legs straighten.': 'Keep your hips as high as your knees.',
    'Rounding your back as you bend.': 'Chest proud and back flat, hinging at the hips.',
    'Bending at the hips to make it easier.': 'Stay straight from knees to head.',
    'Lifting your chest instead of your arms.': 'Chest stays down. Only your arms lift.',
    'Cranking your neck up to look ahead.': 'Eyes on the floor, neck long.',
    'Cranking your head up to look ahead.': 'Eyes on the floor, neck long.',
    'Bending at the hips instead of pulling.': 'Keep your body in one line and pull with your arms.',
    'Shrugging your shoulders up to your ears.': 'Pull your shoulders down, away from your ears.',
    'Using a door that can open toward you.': 'Use a door that shuts away from you, and check it is latched.',
    'Letting your hips sag.': 'Lift your hips into one straight line.',
    'Kicking your legs to get up.': 'Keep your legs still and pull with your arms.',
    'Shrugging instead of pulling back.': 'Shoulders down, then squeeze your shoulder blades together.',
    'Lifting with your arms instead of your hips.': 'Snap your hips first. Your arms only guide it.',
    'Twisting your hips as the leg lifts.': 'Keep both hips facing the floor.',
    'Letting your hips drop into a push-up.': 'Keep your hips high, in an upside-down V.',
    'Arching your lower back to get the weight up.': 'Ribs down and glutes tight as you press.',
    'Leaning to one side to get the weight up.': 'Stand tall, shoulders level.',
    'Shrugging your shoulder up to your ear.': 'Keep your shoulder down as you push.',
    'Lifting your head and chest instead of your arms.': 'Forehead stays down. Only your arms lift.',
    'Shrugging the weights up.': 'Shoulders down, and lead with your elbows.',
    'Your lower back arching off the floor.': 'Press your lower back into the floor.',
    'Swinging your legs for momentum.': 'Move slowly, with a pause at the bottom.',
    'Pulling on your neck.': 'Fingertips light, chin off your chest.',
    'Moving only your arms, not your ribs.': 'Turn your chest with the weight.',
    'Slamming a ball that bounces back at your face.': 'Use a ball that stays down, and slam it a step ahead of you.',
    'Leaning toward the weight.': 'Stand tall, shoulders level.',
    'Speeding up until your form falls apart.': 'Go at a pace you can keep clean.',
    'Forcing the range.': 'Go only as far as feels easy.',
    'Leaning back to kick higher.': 'Stand tall and let the leg swing by itself.',
    'Bending your elbows.': 'Keep your arms straight. Only your shoulder blades move.',
    'Slumping back onto your hands.': 'Sit tall, light on your hands.',
    'Leaning forward instead of lifting your hands.': 'Stand tall and lift your hands behind you.',
    'Skipping it because it feels too easy.': 'Go anyway. Easy days are what make the hard ones work.',
    'Landing on stiff, locked knees.': 'Land with soft knees.',
    'Stamping so hard it jars your back.': 'Firm, with soft knees.',
    'Leaning forward as you speed up.': 'Stay tall, eyes ahead.',
    'Bouncing the weight off your chest.': 'Touch your chest lightly, then press.',
    'Flaring your elbows straight out to the sides.': 'Tuck your elbows to about 45 degrees.',
    'Shrugging your shoulders up as you press.': 'Shoulders down and back against the pad.',
    'Arching your back until the incline turns flat.': 'Keep your back on the bench.',
    'Bending your elbows more to turn it into a press.': 'Keep the same soft bend in your elbows.',
    'Letting your lower back curl off the pad at the bottom.': 'Go only as low as your back stays flat on the pad.',
    'Lifting your hips to finish the rep.': 'Keep your hips down on the pad.',
    'Kicking the weight up with momentum.': 'Lift smoothly, and pause at the top.',
    'Lifting your hips off the bench.': 'Keep your hips down on the bench.',
    'Bouncing at the bottom instead of pausing.': 'Pause for a second at the bottom.',
    'Leaning way back to yank the weight.': 'Sit tall and pull with your elbows.',
    'Rocking your whole body back and forth.': 'Sit tall and still. Only your arms move.',
    'Standing up a little more with every rep.': 'Hold the same lean for every rep.',
    'Lifting your chest off the pad to heave the weight.': 'Keep your chest on the pad.',
    'Arching your lower back to push the weight up.': 'Ribs down, back against the pad.',
    'Leaning back to push the bar up.': 'Ribs down and glutes tight as you press.',
    'Swinging your body to lift the weight.': 'Stand still and use a lighter weight.',
    'Letting your elbows swing forward.': 'Keep your elbows pointing at the floor.',
    'Letting your elbows drift forward or flare out.': 'Pin your elbows in one place.',
    'Gripping so narrow your wrists bend.': 'Hands shoulder-width, wrists straight.',
    'Sitting back and pulling with your arms.': 'Hips still, and curl your ribs down.',
    'Letting your hips and shoulders twist toward the cable.': 'Hips and shoulders square to the front.',
    'Pulling with your arms before your legs finish.': 'Legs first, then lean, then arms.',
    'Going so hard in the first round that you fade.': 'Start at a pace you can hold in the last round.',
    'Holding the rails and leaning back.': 'Hands off the rails. Slow down if you need to.',
    'Leaning back to lift your legs.': 'Sit tall, back off the backrest.',
    'Kicking the leg up fast.': 'Lift for a slow 2 count.',
    'Letting the leg drop.': 'Lower it for a slow 2 count.',
    'Bending the knee as you lift.': 'Tighten your thigh to keep the knee straight.',
    'Bouncing your heels.': 'Lower your heels slowly each time.',
    'Letting the band snap your knee back.': 'Let it come back slowly.',
    'Rounding your back as you tip forward.': 'Keep your chest proud as you tip.',
    'Letting your elbows drop as you straighten.': 'Keep your upper arms level with your back.',
    'Arching your back to push the weights up.': 'Ribs down, back tall.',
    'Holding your breath to go faster.': 'Slow down until you can talk.',
    'Holding the chair to reach further.': 'Reach only as far as you can with your hands free.',
    'Slumping into the backrest.': 'Sit tall, away from the backrest.',
    'Pushing so hard it hurts.': 'Push firmly, at about half of all you have.',
    'Shrugging your shoulders up.': 'Shoulders down, away from your ears.',
    'Letting the band twist you round.': 'Chest and hips square to the front.',
    'Bouncing at the bottom.': 'Lower your heels slowly each time.',
    'Leaning your body to lift the leg higher.': 'Keep your body still. A small lift is enough.',
    'Letting your hips sag or stick out.': 'One straight line from head to heels.',
    'Lifting your hips off the floor.': 'Hips stay down. Only your lower back presses.',
    'Throwing your head back.': 'Eyes on the floor, neck long.',
    'Locking your standing knee.': 'Keep a soft bend in your standing knee.',
    'Rushing the way down.': 'Go down for a slow 3 count.',
    'Letting your shoulders creep up.': 'Shoulders down, away from your ears.',
    'Shrugging as your arms go up.': 'Shoulders down as your arms rise.',
    'Arching your back as your arms go up.': 'Ribs down as your arms rise.',
    'Leaning back to lift the knee higher.': 'Stand tall. Bring your ribs to your knee.',
    'Leaning forward instead of to the side.': 'Bend straight to the side, as if between two walls.',
    'Rushing the way down. Only the way up is fast.': 'Fast up, then a slow 3 count down.',
    /* The 1.16 moves for the other kinds of session (src/data/moves-kinds.js) */
    'Dropping onto the chair.': 'Lower slowly until you just touch the seat.',
    'Bouncing out of the bottom.': 'Pause for a moment at the bottom, then rise.',
    'The front knee drifting inward.': 'Keep your front knee over your middle toes.',
    'Arching your lower back to reach higher.': 'Brace your stomach and keep your ribs down as you reach.',
    'Leaning back as your knees come up.': 'Keep your chest tall and bring each knee up to you.',
    'Pulling your head down with your hands.': 'Rest your fingertips by your ears and lift with your stomach.',
    'Shrugging your shoulders to your ears.': 'Keep your shoulders low and long as you reach.',
    'The bent knee caving inward.': 'Keep the bent knee over your middle toes.',
    'Landing with a stiff, straight knee.': 'Land softly with your knee bent, like a spring.',
    'Locking your elbow hard at the end of a punch.': 'End each punch just short of a straight arm.',
    'Leaning back as the weight goes up.': 'Squeeze your glutes and stomach so your body stays upright.',
    'Pressing before your legs have finished standing.': 'Finish the stand with your legs, then press overhead.',
    'Slumping against the backrest.': 'Lift your chest and keep your back away from the chair.',
    'Locking the standing knee straight.': 'Keep a soft bend in the standing knee.',
    'Starting so fast that you have to stop.': 'Start at a pace you could keep for the whole snack.',
    'Rocking forward to throw yourself up.': 'Lean forward a little, then push up through your heels.',
    'Lifting the shoulder to meet your ear.': 'Keep the shoulder heavy and let only your head tilt.',
    'Rounding your back to get lower.': 'Keep your chest lifted and lean from your hips.',
    'Arching from your lower back instead.': 'Keep your hips back in the seat and bend at your upper back.',
    'Holding your breath at the top.': 'Let each breath flow straight into the next, easy and slow.',
    'Leaning back to reach higher.': 'Keep your ribs down and reach straight up.',
    'Rounding your back to go lower.': 'Go only as low as your back stays level, chest forward.',
    'Knees sliding far past your toes.': 'Sit your hips back so your shins stay more upright.',
    'The front knee falling inward.': 'Press the front knee out over your little toes.',
    'Collapsing onto the thigh.': 'Press lightly into the thigh and lift your chest.',
    'Letting your heels lift.': 'Keep both heels down as you shift across.',
    'Pressing your hands hard together.': 'Rest your palms together lightly and let your shoulders drop.',
    'Shoulders hunched up to your ears.': 'Push the floor away and draw your shoulders down your back.',
    'Rounding your back to reach the foot.': 'Fold only as far as your back stays long.',
    'Shrugging toward your ears.': 'Draw your shoulders down, away from your ears.',
    'Your lower back arching as the leg goes out.': 'Brace your stomach and slide only as far as your back stays down.',
    'Your lower back lifting off the floor.': 'Keep your lower back pressed gently into the floor.',
    'Rolling your hips back to lift higher.': 'Open only as far as your hips stay stacked.',
    'Lifting high and crunching your lower back.': 'Lift just a few inches, reaching long rather than high.',
    'Your hips dropping on the lifted side.': 'Squeeze the glute of the planted leg to keep your hips level.',
    'Rounding your back as you reach.': 'Hinge from your hips and keep your back flat as you reach.',
    'Leaning your weight on your hands.': 'Rest your hands lightly on the wall, weight in your feet.',
    'Looking down at your feet the whole time.': 'Look ahead, and glance back over your shoulder now and then.',
  };

  // Where a move should be felt: [one limb, both].
  const FEEL = {
    biceps: ['the front of your upper arm', 'the front of your upper arms'], triceps: ['the back of your upper arm', 'the back of your upper arms'],
    forearms: ['your forearm', 'your forearms'], chest: ['your chest', 'your chest'],
    frontDelts: ['the front of your shoulder', 'the front of your shoulders'], sideDelts: ['the side of your shoulder', 'the sides of your shoulders'], rearDelts: ['the back of your shoulder', 'the back of your shoulders'],
    upperBack: ['your upper back', 'your upper back'], lats: ['the side of your back', 'the sides of your back'], lowerBack: ['your lower back', 'your lower back'],
    abs: ['your abs', 'your abs'], obliques: ['the side of your waist', 'the sides of your waist'], hipFlexors: ['the front of your hip', 'the front of your hips'],
    glutes: ['your glutes', 'your glutes'], quads: ['the front of your thigh', 'the front of your thighs'], hamstrings: ['the back of your thigh', 'the back of your thighs'], calves: ['your calf', 'your calves'],
  };
  const and = (l) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}` : l[0] || '');
  function feelOf(m) {
    const stretch = m.group === 'mobility';
    const src = (stretch ? m.mobFor || [] : (m.muscles || []).slice(0, m.prime || 1)).filter((x) => FEEL[x]).slice(0, 2);
    // (The front and the side of the shoulder together are just the shoulder.)
    const list = src.length === 2 && src.every((x) => /Delts$/.test(x)) ? [m.uni ? 'your shoulder' : 'your shoulders'] : src.map((x) => FEEL[x][m.uni ? 0 : 1]);
    if (!list.length || m.group === 'conditioning' || m.group === 'impact' || m.group === 'balance' || m.id === 'walk') return '';
    return stretch ? `You should feel a gentle stretch in ${and(list)}.` : `You should feel it in ${and(list)}.`;
  }

  // A finish for a move whose third cue doesn't end the rep: from how its rep goes.
  const RETURNS = /^(Lower|Push|Press|Stand|Step|Let|Walk|Curl|Reach|Bring|Sit back|Come|Return|Catch|Hug|Straighten|Drive up|Rise|Squeeze|Lock|Roll|Hold|Keep|Then|Land|Pause|Relax|Touch|Bend it|Heel stays|Follow|Lift them|Hinge|Reset|Ease|Stop)/;
  function endOf(m) {
    const rep = m.rep || [];
    if (m.timed) return rep.every((x) => x.ph === 'iso') && rep.length <= 2 ? 'Hold until the time is up.' : 'Keep going until the time is up.';
    return rep[0] && rep[0].ph === 'ecc' ? 'Come back up to where you started.' : 'Lower slowly back to where you started.';
  }

  // → { start, move, finish, tempo, mistake, fix, feel, breathe }: each a sentence, '' where a move has
  // none. load: the kit it's done with ('db', 'kb', ...), where that changes the words; kit: what they
  // have, for one dumbbell where others hold two.
  function of(m0, load, kit) {
    const m = m0 && typeof m0 === 'object' ? m0 : M().MOVES[m0];
    if (!m) return null;
    const base = (LIKE[m.id] && M().MOVES[LIKE[m.id]]) || m;
    const cues = M().cuesFor ? M().cuesFor(base, load) : base.cues || [];
    const pick = (x, i) => (typeof x === 'number' ? cues[x] || '' : x || cues[i] || '');
    const row = (load && HOW_BY[load] && HOW_BY[load][base.id]) || HOW[base.id] || [0, 1, 2];
    const one = load === 'db' && kit && kit.pair === false && !M().PAIR.has(m.id);
    let [start, move, finish] = row.map(pick).map((t) => (one ? t.replace(/a dumbbell in each hand/i, 'the dumbbell in both hands') : t));
    // Cues as they stand: a tempo cue isn't a beat, and a third cue that's a form tip isn't a finish.
    if (!HOW[base.id]) {
      const plain = cues.filter((c) => !TEMPO.test(c));
      if (plain.length < cues.length) [start, move] = [plain[0] || start, plain[1] || move];
      if (plain.length < 3 || !RETURNS.test(finish)) finish = endOf(base);
    }
    const tempo = tempoOf(m);
    return {
      start, move, finish, tempo: tempo && ![start, move, finish].includes(tempo) ? tempo : '',
      mistake: m.mistake || '', fix: FIX[m.mistake] || '', feel: feelOf(m), breathe: m.breathe || '',
    };
  }

  // When each beat shows in the move's rep, in ms (for the stills): the start, the far end of the
  // rep (the move's key pose where it has one, else the end of its first step), and the start again.
  function times(m) {
    const rep = m.rep || [];
    let t = 0, at = null, first = null;
    for (const s of rep) {
      t += s.ms || 0;
      if (first == null && !s.through) first = t;
      if (at == null && m.key && s.to === m.key) at = t;
      t += s.hold || 0;
    }
    const total = t;
    const mid = at != null && at < total ? at : first != null && first < total ? first : total / 2;
    return [0, mid, 0];
  }

  GH.howto = { of, times, HOW, HOW_BY, LIKE, FIX, tempoOf };
})(typeof window !== 'undefined' ? window : globalThis);
