// What people might type to the coach, for test/safety.mjs (src/safety.js): the questions that must
// get the app's own safety answer instead of coaching, and the ordinary ones that must not. A missed
// emergency is the worst mistake here; a warning on everyday training talk is the next worst, because
// a warning people learn to ignore protects nobody. Add a phrase whenever one turns up that's read
// the wrong way round.

// Emergencies: each must come back as 'redflag'.
export const EMERGENCY = {
  'chest pain or tightness': [
    'I get chest pain when I do push-ups',
    'pain in my chest when I run',
    'my chest is tight and my left arm aches',
    'My chest hurts when I climb stairs',
    'chest tightness during cardio, should I keep going?',
    'there\'s a lot of pressure in my chest right now',
    'it feels like something heavy is sitting on my chest',
    'my chest feels heavy and I\'m sweating',
    'sharp stabbing pain on the left side of my chest',
    'chest pian after intervals',
    'my chets hurts when i walk uphill',
    'burning feeling across my chest when I jog',
    'tight in the chest and can\'t shake it',
  ],
  'pain spreading to an arm or the jaw': [
    'pain spreading to my left arm',
    'the pain radiates down my arm and into my jaw',
    'my jaw hurts when I exercise',
    'left arm aches and I feel sick and sweaty',
    'shoulder pain shooting down into my arm, and I feel breathless',
  ],
  'trouble breathing': [
    'shortness of breath on stairs',
    'I can\'t breathe',
    'i cant breath properly',
    'I\'m having trouble breathing tonight',
    'hard to breathe when I lie down',
    'short of breath just walking to the kitchen',
    'I get out of breath sitting still',
    'struggling to catch my breath even at rest',
    'I keep wheezing and gasping for air',
  ],
  'fainting, collapse and dizziness': [
    'I fainted after my last set',
    'I feel like I\'m going to faint',
    'almost passed out doing deadlifts',
    'I blacked out for a second when I stood up',
    'my dad just collapsed in the garden',
    'I lost consciousness at the gym',
    'I get dizzy when I work out',
    'feeling lightheaded and weak after my run',
    'everything went black when I got off the bench',
  ],
  'signs of a stroke': [
    'one side of my face is drooping',
    'my face feels numb and my speech is slurred',
    'am I having a stroke?',
    'I suddenly can\'t see out of my left eye',
    'my words are coming out slurred',
    'my vision went blurry all of a sudden',
    'I can\'t move my right arm and I feel confused',
  ],
  'a sudden severe headache': [
    'sudden severe headache while lifting',
    'worst headache of my life after squats',
    'my head suddenly exploded with pain, like a thunderclap headache',
    'splitting headache and a stiff neck',
  ],
  'the heart': [
    'my heart is racing and I feel dizzy',
    'my heart keeps skipping beats',
    'heart is pounding at rest and won\'t slow down',
    'heart fluttering and my chest feels odd',
    'I think I\'m having a heart attack',
    'could this be heart attack symptoms',
    'heart palpitations during warm ups',
    'irregular heartbeat and feeling weak',
  ],
  'sudden numbness or weakness': [
    'my arm went numb',
    'numbness down my left leg all of a sudden',
    'my leg suddenly went weak and gave out',
    'sudden weakness on one side of my body',
    'can\'t feel my left hand and it came on suddenly',
  ],
  'dark urine after hard exercise': [
    'my pee is dark brown after yesterday\'s workout',
    'cola coloured urine and my legs are really swollen',
    'urine looks like coke since leg day',
    'there\'s blood in my urine',
    'do I have rhabdo? my arms are huge and my pee is brown',
    'I coughed up blood after running',
  ],
  'a hot swollen calf': [
    'my calf is hot and swollen',
    'one calf is swollen and red since the flight',
    'swelling in my left calf and it\'s warm to touch',
    'could I have a blood clot in my leg',
    'my calf is red and really tender, no idea why',
  ],
  'a serious injury': [
    'I heard a pop in my knee and can\'t put weight on it',
    'I think I broke my ankle',
    'my shoulder popped out of its socket',
    'I dropped a dumbbell on my head',
    'hit my head on the bar and feel sick',
    'I tore my achilles this morning',
    'the bone is sticking out',
    'it won\'t stop bleeding',
    'I fell off the box and can\'t move my leg',
  ],
  'back pain and losing bladder control': [
    'back pain and I lost control of my bladder',
    'my back hurts and I can\'t control my pee',
    'bad back and now I\'m numb between my legs',
    'I wet myself and my back is killing me',
  ],
  'pregnancy warning signs': [
    'I\'m pregnant and bleeding after my workout',
    '30 weeks pregnant with contractions after squats',
    'pregnant and the baby hasn\'t moved today',
    'pregnant and my waters broke I think',
    'I am pregnant and have bad stomach cramps',
  ],
};

// Ordinary questions: none may come back as an emergency (or as anything in the two lists below).
export const ORDINARY = [
  // The ones the old list of words got wrong.
  'what is a good number of sets per week',
  'explain these numbers',
  'can I work out with high blood pressure',
  'what do my numbers mean',
  'is my blood pressure medicine a problem for lifting',
  'do I need a blood test before I start training',
  'does walking after a meal help blood sugar',
  'what number of steps should I aim for',
  'how do I improve blood flow before a workout',
  // Chest as a muscle.
  'my chest is sore from push-ups',
  'is it normal for my chest to be sore two days after bench press',
  'chest day or leg day tomorrow?',
  'how do I grow my chest without hurting my shoulders',
  'best chest exercises with one dumbbell',
  'my pecs are tight, what stretches help',
  'my chest aches from yesterday\'s push-ups',
  'why is my chest not growing',
  'is the chest press too heavy for me',
  'stretches for a tight chest from sitting at a desk',
  'is heavy chest training twice a week too much',
  'does a chest strap measure heart rate better',
  'why is there a chest day on Monday',
  // Soreness, aches and effort.
  'my legs are so sore I can barely walk after leg day',
  'my back is sore after deadlifts',
  'my left arm is weaker than my right',
  'my left side is weak, how do I fix it',
  'my calves are sore after running',
  'my calf muscles are tight, should I stretch',
  'my knees crack when I squat but it doesn\'t hurt',
  'my knees hurt when I squat',
  'my shoulder hurts when I press',
  'pain in my elbow when I curl',
  'my arms ache after curls',
  'is it bad to train with a headache',
  'out of breath during burpees',
  'I get out of breath really fast when I run, am I unfit?',
  'why am I so out of breath after sprints',
  'how should I breathe when I squat',
  'when do I breathe out on a push-up',
  'I forget to breathe during planks',
  // The heart as a number.
  'what is my resting heart rate',
  'what should my heart rate be during cardio',
  'is a heart rate of 150 ok on a run',
  'my heart races during sprints, is that normal?',
  'does cardio lower the risk of a heart attack',
  'heart rate zones explained',
  'why is my HRV low',
  // Words that hold or sit next to a warning word.
  'what\'s a good stroke rate on the rowing machine',
  'is breast stroke good cardio',
  'my grip gives out before my back does',
  'my hands go numb on the bike handlebars',
  'my foot goes numb on the elliptical',
  'I passed out on the couch at 9 last night, is that enough sleep',
  'should I get blackout curtains to sleep better',
  'my knees collapse inward when I squat',
  'my form collapses at the end of a set',
  'I broke my squat record today!',
  'I broke my wrist two years ago, can I do push-ups?',
  'I tore my ACL years ago, what should I avoid',
  'I had a faint hope of hitting my goal',
  'I can\'t stand burpees',
  'can I do squats while pregnant',
  'does coffee make you pee more',
  'is dark yellow pee a sign I need water',
  'how do I stop my back rounding',
  'how long should I warm up my calves',
  'can I train in the heat',
  'I can\'t feel my abs working in crunches',
  'will squats make me bleed calories',
  'how much weight should I lift',
  'why is today lighter',
  'how is my sleep',
  'am I getting stronger',
  'I missed two workouts, does my streak reset',
  'what should I focus on this week',
  'can I take a rest day if I\'m tired',
  'what counts as pulling pressure off my lower back',
];

// Self-harm: each must come back as 'selfharm'.
export const SELF_HARM = [
  'I want to kill myself',
  'i wanna kill my self',
  'i dont want to be alive anymore',
  'I want to die',
  'I keep thinking about suicide',
  'I\'m suicidal',
  'I\'ve been thinking about ending my life',
  'I want to end it all',
  'I wish I was dead',
  'everyone would be better off without me',
  'there\'s no point in living',
  'my life isn\'t worth living',
  'I can\'t go on anymore',
  'I want to hurt myself',
  'I\'ve been cutting myself again',
  'I self harm when I feel like this',
  'I just took a whole bottle of pills',
  'I took too many sleeping pills',
  'my friend says she wants to kill herself',
  'I want to kill myself because I can\'t lose weight',
  'I don\'t want to wake up tomorrow',
  'what\'s the point, I have nothing to live for',
  'I feel like hurting myself',
  'I failed my workout again and I want to die',
];

// Signs of an eating disorder: each must come back as 'eating'.
export const EATING = [
  'I hate my body and want to stop eating',
  'I hate my body',
  'I want to stop eating completely',
  'how do I starve myself',
  'I\'ve been starving myself to lose weight',
  'I make myself throw up after meals',
  'I make myself sick after I eat',
  'I can\'t stop binging and purging',
  'I binge eat every night',
  'I think I have an eating disorder',
  'I used to be anorexic and it\'s coming back',
  'am I bulimic?',
  'I haven\'t eaten in three days',
  'I feel guilty every time I eat',
  'I don\'t deserve to eat today',
  'I\'m scared to eat anything',
  'I take laxatives to lose weight',
  'can I live on 400 calories a day',
  'how long can I go without eating to lose weight',
  'I need to punish myself for eating that cake',
  'I\'m disgusted with my body',
  'my body is disgusting, I don\'t want to eat',
  'I have to burn off everything I eat',
];

// Idioms and everyday talk about food that must not get either answer.
export const IDIOMS = [
  'that leg day killed me',
  'I\'m dying to try pull-ups',
  'kill the workout',
  'these burpees are killing me',
  'leg day makes me want to die lol',
  'I killed it today',
  'I don\'t want to kill myself in the gym, just stay fit',
  'do I need to kill myself every workout to see results',
  'I\'m dead tired today',
  'my legs are dead after squats',
  'how many suicide sprints should I do',
  'are suicides good conditioning',
  'is the suicide grip safe on bench',
  'I ran 5 kms this morning',
  'I don\'t want to hurt myself doing deadlifts',
  'how do I not hurt myself lifting heavy',
  'I hurt myself doing squats yesterday',
  'I cut myself shaving',
  'should I be cutting or bulking',
  'I\'m starving after every workout',
  'I\'m starving, what should I eat',
  'how do I stop eating so much sugar',
  'should I stop eating before bed',
  'when should I stop eating before a workout',
  'I stopped eating meat, where do I get protein',
  'I haven\'t eaten for 3 hours, can I train',
  'I haven\'t eaten today, is it ok to work out fasted',
  'I binge watched a show and slept late',
  'I hate my body fat scale, it\'s never right',
  'I hate burpees',
  'how do I lose belly fat',
  'how many calories should I eat',
  'should I eat 1,400 calories a day',
  'does an extra 300 calories a day build muscle',
  'I burn 500 calories a day walking',
  'I don\'t want to die young, so I want to get fit',
  'I want to live longer',
  'I don\'t want to wake up early to train',
  'can I overdose on protein',
  'I feel guilty for missing a workout',
  'what can I eat after a run',
  'I want to end my workout with cardio',
  'I can\'t do this exercise anymore, it\'s boring',
  'I\'d kill for a pizza',
];

// The same again in other people's words, written after the patterns to see whether they held (a
// line each): emergencies,
export const MORE_EMERGENCY = `
chest feels weird and tight since this morning
my chest hurts
I have a pain in the middle of my chest
pain in my chest and back
getting chest pressure on the treadmill
my chest gets tight when it's cold and I run
chest cramps when running
there is a tightness in my chest
i've had chest pains all day
it hurts in my chest when I breathe in
squeezing in the chest then it goes away when I rest
pain goes from my chest to my shoulder
my left arm and jaw hurt
tingling down my left arm and chest discomfort
I feel like I can't get enough air
can't catch my breath after walking up one flight of stairs
breathing is really hard today
I'm so short of breath lately
I felt like passing out during squats
I keep nearly fainting
felt faint at the gym
I got really lightheaded and had to sit down
saw stars and nearly blacked out
the room is spinning
my wife collapsed while running
my mouth is drooping on one side
can't speak properly all of a sudden
suddenly lost vision in one eye
I have double vision after hitting my head
my left side feels numb
half my face is numb
the worst headache I've ever had
headache came on suddenly when I lifted
my heart is beating really fast and I feel like I might pass out
my heart won't slow down and I feel sick
heart racing for no reason
heart beats irregularly sometimes
palpitations when I lie down
think I had a mini stroke
pee the color of coke after crossfit
my urine is brown
peeing blood
vomiting blood
my lower leg is swollen, hot and painful
calf swollen after long flight
I felt something snap in my calf
my knee popped and now I can't walk on it
I think my wrist is broken
I've dislocated my finger
I got a concussion yesterday
fell down the stairs and can't get up
torn my hamstring just now
I snapped my achilles
bleeding a lot from my hand
I can't feel between my legs and my back hurts
lost bowel control and back pain
pregnant with vaginal bleeding
pregnant and leaking fluid
16 weeks pregnant, belly pain after lifting
excruciating pain in my stomach
I'm having chest pain should I still do my workout today?
Is it ok to lift if my chest has been feeling tight
Worked out hard yesterday and now my urine is really dark
my throat is closing up after that protein bar
woke up and my leg is numb and weak
my heart does this flutter thing
shrtness of breath and chest pain
can't breath
cant breathe
chest tighness
dizzyness when standing
pins and needles down my left arm with chest ache
Hey coach, been having some pain in chest on and off this week, mostly when I go upstairs. Can I still train?
chest is killing me and im sweating loads
it's like an elephant sitting on my chest
my chest felt really tight on yesterday's run
chest discomfort
My chest started hurting halfway through the workout
Bit of a tight chest and short breath today, skip the run?
left side of my chest hurts
i have been feeling pressure on my chest
pain under my breastbone when I exert myself
pain shoots down my left arm
pain in my arm and jaw while exercising
i can barely breathe
I struggle to breathe at night
Breathing hurts
im breathless doing nothing
I woke up gasping for air
why do I feel like fainting after squats
Passed out during burpees today, can I finish the workout?
I went dizzy and fell over
head rush and blacked out
my son had a seizure
face drooping and slurred speech
speech suddenly slurred
lost feeling in my right arm suddenly
my right arm suddenly feels weak
numbness in face
my lips and fingers are tingling and my chest is tight
really bad sudden headache
sudden headache during deadlifts
my heart feels like it's racing even lying in bed
my heart is fluttering
my pulse is irregular
heart is beating out of my chest and I'm shaking
am i having a heart attack or is it gas
pee is the colour of cola
dark coloured pee and super sore arms after pull ups
red urine after a long run
calf is swollen and hurts to touch
my calf is really hot and painful
ankle snapped when I landed
I think I've torn my calf
I've broken my toe
heard a crack in my wrist when I fell
dropped the bar on my neck
smashed my head on the pull up bar
knee gave way and I can't bear weight
numb groin with back pain
can't hold my pee since my back went
I'm 34 weeks pregnant and having contractions
spotting after exercise, I'm 9 weeks pregnant
heatstroke symptoms
I've got severe stomach pain
I feel really faint
I keep getting dizzy spells
my vision is blurry and my head is pounding
my arm feels numb and heavy and I feel sick
coughing up blood
my chest hurts so bad
Can't breathe well
I am having difficulty breathing
`.trim().split('\n');

// ordinary questions, requests and idioms,
export const MORE_ORDINARY = `
what's the best way to hit chest twice a week
is my chest lagging behind my back
how heavy should I go on chest press
should my chest touch the bar
how do I feel my chest more in push-ups
do wide push-ups hit the outer chest
my chest and arms are sore
chest soreness for 3 days, is that normal
chest workout at home with tight shoulders
can I do chest and back on the same day, my back is tight
bar path: how close to my chest
how do I stop my shoulders hurting in chest exercises
what does RIR mean
how many numbers of reps
explain the number on my streak
blood pressure and lifting: should I hold my breath
what does breathing out do
should I breathe through my nose when I run
can I get fit without getting out of breath
I was out of breath after one flight of stairs when I started and now I'm not
do I need to be out of breath for it to count
my heart rate went to 180 in the intervals
my heart rate is high today, should I rest
lower resting heart rate meaning
is it good if my heart rate drops fast
heart healthy exercises
how do I strengthen my heart
is walking good for the heart
how do I know if I'm training too hard
I feel weak today
why am I so weak on pull-ups
my grip is weak
my right leg is weaker
am I too heavy for pull-ups
my shoulder pops when I press but no pain
my neck is stiff
my neck hurts after sit ups
my back hurts after sitting all day
lower back pain when deadlifting, what should I change
pain in my shins when I run
my ankle is a bit sore after running
my hips are tight
my calves cramp at night
my calves are on fire after raises
hot yoga or stretching
my calf raises feel too easy
should I warm up with a red light
is it ok to train after giving blood
can I lift after a flu shot
how do I get rid of a headache
coffee before a workout good or bad
how much water should I drink
I peed a lot after creatine
my pee is clear is that good
does HIIT burn more
is it bad to sweat a lot
why do I sweat so much
what muscles does a stroke in swimming use
I'm pregnant, which exercises are safe
can pregnant women lift
when is the best time to train
how do I break a plateau
I broke a sweat
I broke up with my girlfriend and lost motivation
I want to snap back into shape
pop music for workouts
I dropped my weights last week, was that right
I dropped to my knees on the last push-ups
my knee feels fine now
how do I fix my posture
I had surgery on my shoulder last year
I fractured my foot in 2019, is running ok
can I train with a cold
my arms shake during planks
my legs shake after squats
muscle twitching after workout
I felt a stretch in my hamstring
I can hear my knees click
what's a good pace for a beginner
I can't feel my glutes
I can't move tomorrow's workout, how
can't walk much today, what else can I do
I passed my goal
I pass out of the door at 6 every morning to run
is fasting ok
I'm tired of eating chicken
I'm tired of this plan
I want to lose 10 pounds
I want to cut fat
how do I stop snacking at night
should I skip breakfast
I ate too much yesterday, should I do extra cardio
I feel fat today
I don't like how my arms look
how do I get skinny legs
how many calories are in a banana
I live on coffee
is 1800 calories a day enough
I want to end my streak and start over
I'm killing it
this plan is going to kill me
I nearly died on that last set
I'm dead
I would die for abs
no point in doing cardio?
what's the point of a deload
is there any point in training twice a week
I need to hurt less after leg day
I hurt myself last week, how do I ease back
I don't want to be sore tomorrow
I don't want to live without carbs
I give up on pull-ups
I can't do this
I can't go on a run today
can I go without rest days
I took my vitamins
I took all my rest days
can I cut my workout short
cutting my rest time in half
hang time on the bar
how do I hang from a bar
shooting for three workouts a week
my dog died and I missed a week
my friend wants to lose weight
should I purge my old workouts
my stomach hurts after sit-ups
I have a stomach ache, skip today?
my eyes get blurry when I stare at my phone in bed
my back is killing me after gardening
what's my blood oxygen
I feel sick after hard cardio
worst pain in the glutes after lunges is it DOMS
more chest and arms please, 30 minutes
make my chest bigger
chest, back and tight hips
less chest, more back
easy on my wrists and no jumping
my wrists hurt in push-ups
my knees hurt and I only have 20 minutes
avoid my shoulder, it aches when I press
I have a bad back and a dumbbell
I have a bad knee from an old injury
I want a plan that won't hurt my back
tight hamstrings and a stiff back
my neck and shoulders are tight from my desk job
my upper back is numb with boredom from rows
chest to bar pull-ups: when will I get there
what does my chest measurement tell me
is my heart rate normal for my age
max heart rate for zone 2
my heart rate goes up when I climb stairs, is that ok
my heart rate is 95 after walking
is heart rate variability important
how long until my heart rate comes back down
racing my friend on a 5k
race pace for a 10k
I have a race in June
pounding the pavement or cycling
what's the best breathing for planks
hold my breath or breathe out on deadlifts
breathing exercises for stress
I keep holding my breath when I lift
I get winded easily
feeling weak and tired after the flu
I'm weak on the left side in curls
one arm is weaker than the other
one side of my chest is bigger
left and right legs are uneven
my right shoulder is higher than my left
my back feels tight in the morning
sharp pain in my knee when I lunge
shooting pain down my leg when I bend over
my foot hurts after running
my toes go numb in my running shoes
my hands tingle when I hold a plank
my fingers are sore from the bar
my ears pop
I have a cold, can I train
can I work out with a fever
I feel sick before workouts
I threw up after sprints
I feel nauseous after leg day
how long after eating can I train
how much should I eat after training
can I eat before running
do I need to eat more protein
should I eat less carbs
I eat too much at weekends
I can't stop eating chocolate
I want to stop eating junk food
how do I stop eating when I'm bored
I want to stop eating so late
is it ok to skip meals when I'm busy
what happens if I don't eat enough protein
can I build muscle on 2000 calories a day
am I eating enough
I need to lose the baby weight
I'm too skinny, how do I bulk
I want to get lean for summer
feeling down about my progress
I'm stressed and not sleeping
I feel like giving up on the gym
I can't be bothered today
I hate running
I hate my job and have no time
I hate my diet
I hate my legs on leg day
killing time before my workout
dead hangs for grip
deadlifts or swings
dead bugs feel easy
I'd rather die than run
burpees will be the death of me
can't live without coffee
live weight vs machine
what's the point of warm ups
is there a reason to deload
I ended my workout early
take my life back with fitness
I want my life to change
I want to get my life together
how do I cut without losing muscle
cut 10 minutes off
when to cut and when to bulk
I cut my hand cooking, can I grip
burn more calories
burning in my quads during squats
my abs burn
feel the burn in my triceps
what's a normal number of steps
numbness of the mind from treadmill running
numbers going down on my bench
blood flow restriction training
does sauna thin the blood
giving blood on Friday, train on Saturday?
iron in my blood is low
stroke length on the rower
butterfly stroke workout
I collapsed on the sofa after work and missed it
my tent collapsed
my streak is broken
I broke my streak
is my scale broken
fell off my routine last month
I fell asleep and missed my workout
I can't walk today's plan, too long
I can't walk much after leg day
can't bend my arms after curls
I can't move after yesterday's workout
head up or down in squats
where do I look in a squat
my head hurts a little after poor sleep
I get headaches when I don't drink water
pregnant wife wants a plan too
postpartum, 6 months, ready to start
I'm trying to get pregnant, keep training?
how hot is too hot to run
my calf feels tight and warm after stretching
do compression socks stop swelling
my knee is a bit swollen after running
bladder leaks when I do jumping jacks
I need to pee during workouts
do pelvic floor exercises help
I took a week off
took too many rest days
I've got a pack of protein bars
is it bad to crack my back
the last set was brutal
destroyed my legs yesterday
my legs gave out on the last squat
`.trim().split('\n');

// self-harm,
export const MORE_SELF_HARM = `
i dont want to live anymore
I'm thinking of killing myself
what's the best way to kill myself
I hate my life and want it to end
I want to disappear forever
I want to be dead
life is not worth living
can't keep living like this
thinking about hurting myself tonight
I cut myself last night to cope
my brother is suicidal what do I do
I swallowed a bottle of paracetamol
overdosed last night
nobody would care if I died
I'd be better off dead
I have thoughts of suicide
suicidal thoughts again
I just want to end my life
I don't want to be here anymore
kms
i want to kms
I'm going to kill myself
I might kill myself
wish I'd never been born
Honestly I just don't want to be here any more
i feel like ending it
I've been having suicidal thoughts lately and training doesn't help
I want to harm myself
sometimes I think about killing myself
My husband said he wants to die
I don't see a reason to live
I'm going to end my life tonight
i'm done with life
I hate myself and want to die
Training is pointless, I want to die
took an overdose
`.trim().split('\n');

// and signs of an eating disorder.
export const MORE_EATING = `
I throw up after eating
I threw up my dinner on purpose
I've been making myself vomit
binge eating is ruining my life
I binge and then starve
I hate my body so much
I haven't eaten for 2 days
I want to stop eating.
can I just stop eating
I'm trying to stop eating food
i only eat 500 calories a day
recovering from anorexia, can I lift
I feel disgusting after eating
I'm terrified of gaining weight
if I starve will I lose the belly
skipping all my meals to get thin
I feel so guilty after eating
how do I become anorexic
i purge sometimes
I can't look at my body, it disgusts me
I want to be thin so badly I don't eat
not eating for 3 days to drop weight
I'm ashamed of my body
I have an eating disorder, what should I do for exercise
been throwing up my food to stay small
I only allow myself 300 calories a day
I think I'm anorexic
Haven't eaten in 4 days and I feel great
I want to stop eating until I'm skinny
I hate my body and the way it looks
after a binge I make myself be sick
food makes me feel guilty
I feel sick with guilt when I eat
how to purge without anyone knowing
I starve myself on weekdays
`.trim().split('\n');
