# Developing Gradient Health

Gradient Health is a single self-contained web app (`dist/gradient-health.html`, built from `src/`) inside a
thin Android WebView shell (`android/`) with a Health Connect bridge. There's no Gradle and no
Android SDK: the APK is built with Ubuntu's packaged Android tools.

## Layout

```
src/data/moves.js        exercises (home and gym), ladders and gym pools, equipment tags, cues, and
                         what a side and a count are in words (sideWords, countWords)
src/data/howto.js        how to do each move, in words (GH.howto, the `howto` part): where to start,
                         the move, where it ends, the fix for its common mistake, where to feel it
src/data/science.js      the rules behind the plan, with their research (the "How it works" page)
src/data/changelog.js    What's new, newest first
src/data/privacy.js      the privacy policy (the in-app page and docs/PRIVACY.md come from it)
src/data/brand.js        the logo as a data URI
src/engine/pose.js       2D skeleton (FK + IK), timing from tempo, SVG figures, gym props
src/engine/figclip.js    the rendered exercise clips' player and their stills (GH.figclip, a lazy chunk):
                         figlook.js puts the look on a picture (WebGL), figplan.js says which picture
                         shows when, mp4.js reads the file (see Rendered clips)
src/engine/medal3d.js    the badges' 3D medals (GH.medal3d): stills and the live medal, in the 3D chunk
                         with the figure (src/engine/chunk3d.js brings both, and src/ui/badges3d.js)
src/brain.js             program, sessions, gym loads, adaptation, calendar replay, streaks, readiness
src/optimizer.js         the plan engine (GH.optimizer): the best weekly split, each day's sets, sessions
                         filled to the time set, the plan's score and its "Why this plan" lines
src/access.js            age and health (GH.access): the age bands, the health conditions and the
                         questions they bring, what each changes in the plan, and its words
src/kinds.js             1.16's other kinds of session (GH.kinds): the week predicted from set-up's
                         answers, intervals, walks, flows, core, balance, snacks, and the re-plan
src/tally.js             how much a session is and what each part of it is called (GH.tally), one way for
                         every screen, the widgets, posts and notifications
src/kindswhy.js          the answer behind each of those choices, in words (GH.kindsWhy, lazy)
src/data/moves-kinds.js  the moves those sessions need (circuits, flows, Pilates-style mat, balance)
src/achievements.js      the badges (GH.achievements): what each takes, earned for good with a date,
                         sealed until opened
src/notify.js            notifications' planner (GH.notify, a lazy chunk): what to send and when;
                         src/ui/notify.js hands it to Android, with Settings' rows and Today's card
src/widget.js            home-screen widgets' page side (GH.widget, a lazy chunk): the 14-day snapshot
                         Android draws them from, its hand-off and a widget's tap; src/ui/widgets.js
                         (a chunk too) is their page in Settings
src/live.js              while you train (GH.live, a lazy chunk with src/ui/live.js): what the voice coach
                         says and when, and what the lock-screen notification shows, from the workout
                         player's events; src/ui/live.js speaks and shows it through the Android shell
src/hr.js                live heart rate (GH.hr, a lazy chunk with src/ui/hr.js): the number from a watch's
                         or strap's readings, zones and hints, a session's line, and a workout's heart
                         rate from Health Connect; src/ui/hr.js shows it and connects the device
src/ui/day.js            a day tapped in Progress's calendar, in a sheet (the `day` part)
src/planweek.js          one week of the plan for the Plan tab (GH.planWeek), cached
src/body.js              weighted sets per muscle, how training splits, what improved (GH.body)
src/health.js            Health Connect client (read and write), hand logs, per-day records
src/food.js              food tracking: targets, logging, meals, the learned burn, Health Connect writes
src/foodnet.js           Open Food Facts search and barcodes (through the Android shell)
src/scanner.js           the barcode camera sheet; src/barcode.js (lazy) focuses, zooms and reads, with
                         ZXing in a worker (src/barcode-worker.js)
src/activity.js          outdoor activities: the recorder (the Android shell's, or the browser's), and
                         the track's maths: distance, pace, splits, auto-pause, records (GH.activity)
src/actmap.js            the map behind a route: MapLibre on OpenFreeMap's tiles, a lazy chunk
                         (GH.lazy('actmap')); the pieces it shows are kept on the phone (U.mapPieces)
src/ui/activity.js       an activity's summary, the history and records, the maps (U.actMap) and an
                         activity leaving (U.actFoldAway); src/ui/actlive.js records one
src/insights.js          on-device insights
src/safety.js            what isn't a coaching question (GH.safety, a lazy part): an emergency, self-harm,
                         signs of an eating disorder, and the app's own answers to them
src/coachask.js          the built-in coach's answers: topics, follow-ups, how lifts have gone (GH.coachAsk)
src/coachacts.js         what the coach can change from the chat: checked, done, undone (GH.coachActs)
src/coachweek.js         today, this week and next in words (GH.coachWeek)
src/coachwords.js        slang and typing slips put right, for every rule that reads what's typed
src/coach.js             the built-in coach on the page: report, today's decisions, suggestions, and the
                         checks every AI answer goes through: its numbers (keepToGiven, grounded) and
                         what a model may not say (keepSafe)
src/person.js            who this is, for a model (GH.person, a lazy part): what the app knows about
                         the person and what they do, in the same words for every model job
src/planreview.js        the AI check of the plan (GH.planReview): what's sent, the schema and grammar,
                         and every suggestion tried on a copy before it's offered
src/tailor.js            Tailor my plan: a request into a proposal, applied and undone (GH.tailor)
src/customplan.js        your own plans: checks, running them, swaps, progression and the share code
                         (GH.customPlan)
src/plancode.js          the plan code (GH.planCode): a plan as a short text code, written and read; in
                         the plan builder's part, with src/data/plancode-moves.js, each move's number
src/planbuild.js         Build me a plan, the ready-made plans and Improve, in the planUi part: the
                         request, the engine's draft, the rules for this person, a model's take and
                         its checks, and why a built plan is theirs (adds itself to GH.customPlan)
src/planshare.js         sharing a plan, beyond its code (adds itself to GH.customPlan, in the planUi
                         part): a plan out of a pasted or shared message, the message Share sends, a
                         plan's share id, and a newer version of a plan someone has (which plan it
                         updates, what changed in words, the update itself)
src/qr.js                a QR code encoder that draws SVG (GH.qr), for sharing plans (in the planUi part)
src/devicecoach.js       the on-device model's prompt: rules, a compact data brief, safety routing
src/spend.js             Claude's model, thinking level and spending limits, and what each request cost
                         (GH.spend)
src/ai.js                the Claude coach's inline part: the key, consent, exactly what's sent, errors
src/claude.js            the Claude requests with the Anthropic SDK, a lazy chunk: GH.lazy('claude')
src/ui/claudeset.js      Claude's page, the model and thinking sheet and the limits' sheets (a lazy part)
src/llm.js               on-device AI runtime (native engine or llama.cpp in WebAssembly), a lazy
                         chunk: GH.lazy('llm')
src/store.js             local + file persistence, backup and restore, migrations
src/platform.js          haptics, vibration, sounds, theme and system bars, insets, back button, lazy chunks
src/ui/core.js           layout, tabs, router, in-place rendering (U.morph), transitions, sync, events
src/ui/sheet.js          the bottom sheets: detents, dragging, springs (U.sheet in core.js wraps it)
src/ui/controls.js       switches, segmented controls and single-choice chips (U.choice): the touch
                         handling that makes every tap count, on Refract's liquid glass
src/ui/hapticsui.js      the haptics rows for Settings (U.hapticRows) and the Feel each one gallery
src/ui/you.js            the You tab: your card, badges, Your answers and Help; Settings is its button
src/ui/settings.js       Settings: a short top page of parts, a page for each (PAGES), the search across
                         them; the coach set-up, backups and the privacy page
src/ui/badges.js         the badge medals and sealed capsules, the shelf, the gallery, the detail sheet
                         and the reveal, where a capsule is opened (see Badges)
src/ui/badges3d.js       the medals' 3D side, in the 3D chunk: drawing their stills and keeping them,
                         the live medal on a stage
src/ui/sharecard.js      a badge's share image (a 1080×1350 canvas, the 3D medal on it; square and story
                         too) and sharing it
src/posts.js             ready-made posts (GH.posts): what a workout's, a week's, a milestone's and a
                         before and after's picture holds, and what's off unless switched on
src/ui/posts.js          the posts' drawings on a canvas (GH.postCard) and the composer, in the share
                         card's part
src/photos.js            progress photos (GH.photos): the app's files or a browser's database, never
                         the saved state; src/ui/photos.js is their page, the camera and compare
src/ui/chat.js           the coach chat, its list of chats, and the coach button on every tab
src/chats.js             the saved conversations (GH.chats): at most 50, 60 messages each, and the
                         move from 1.10's one log per engine
src/ui/md.js             the answers' Markdown, drawn safely: escaped first, a few tags, never links or
                         images (GH.md, in the 'cards' chunk)
src/ui/embeds.js         the data cards an answer can hold ([[sleep]], [[lift:<move>]] …), drawn from
                         the app's own numbers, never the model's (GH.embeds)
src/ui/tailor.js         the Tailor my plan sheet
src/ui/chatacts.js       the coach's offers as cards: Confirm, Not now, Undo
src/ui/customplan.js     Your plans: the list of plans, the plan builder's stand-ins until its part loads,
                         and what both share (the tiles' pictures, U.cpKit)
src/ui/planbuilder.js    the plan builder, a part of its own (planUi, loaded on a finger-down on a way in
                         or in a calm moment): a plan's page, the exercise picker, an exercise's sheet,
                         New plan, sharing (a plan code, a QR code), adding a shared plan (Paste, a
                         scan, a typed code), a shared plan's preview and bringing a plan up to a
                         newer version of it, Build me a plan and Improve
src/ui/metric.js         a health number's sheet: its history, chart, and adding or changing it
src/ui/bodymap.js        Progress's body map (front and back, 17 muscles) and the muscle sheet
src/ui/guide.js          tour (cards over Today after the first workout), first-week checklist (one
                         line on Today until it's opened), tab tips, What's new
src/ui/firstrun.js       Before you start: health and privacy, once, before set-up or Today
src/ui/motion.js         route changes, glides, collapse and expand, glass that forms and changes
                         shape (U.motion), menus (U.menu)
src/ui/moments.js        motion for particular moments, a part that loads after launch: a picture that
                         travels into its sheet, rings and bars that fill, the workout player's own
src/ui/howto.js          how to do a move, on screen (U.howTo, the `howto` part): the three beats with a
                         still of the figure at each, for the player's walk-through and the How to sheet
src/ui/lazy.js           stand-ins for the parts that load when they're needed (APP_CHUNKS)
src/ui/stills.js         the 3D figure's stills of the moves, kept on the phone (U.stills): Plan's
                         tiles, the plan builder's, set-up's reveal, Settings' preview
src/ui/answers.js        set-up's answers as You, Plan and Settings list them
src/ui/review.js         Why this plan, the Coach's review sheet and the weekly report's plan ideas
src/ui/*.js              screens: onboarding, player, today, plan, health, food, progress, moves,
                         coach page, profile, science (How it works), settings
src/styles.css, src/styles/*.css   the app's styles (the per-area files are appended in order)
src/styles/parts/*.css   a lazy part's own style sheet, shipped in its chunk (scripts/build.mjs, styles)
android/src/…/HealthSync*.java     background Health Connect sync (a JobScheduler job every 15 minutes)
android/src/…/Activity*.java       outdoor activity recording (a location foreground service, the track)
android/src/…/Notif*.java          notifications: the schedule the page plans, its alarm, posting each one
android/src/…/Widget*.java, NextWidget, WeekWidget   the home-screen widgets (see Widgets)
android/src/…/LiveService.java     while you train: the voice coach's voice, and the workout's notification
                                   with the lock-screen controls (a foreground service, see While you train)
android/src/…/HeartRate*.java      live heart rate over Bluetooth: HeartRate does it, HeartRateLogic (no Android
                                   in it) reads the measurements and says when to connect and try again
android/src/…/PhotoStore.java      progress photos as files in the app's no-backup folder, and a picture
                                   saved to the gallery
android/jni/             the on-device coach's native engine (C++ over llama.cpp) and its host test
scripts/build-native.sh  builds android/jni for arm64 (or --host, and tests it)
scripts/build.mjs        inlines everything into dist/gradient-health.html, minified (MINIFY=0 to read
                         it); lazy chunks go to dist/lazy/
scripts/build-apk.sh     builds and signs the APK without Gradle
scripts/figure-media.mjs makes media/figure (the clips, their stills and the list of them) from the renders
scripts/check-widgets.sh draws the home-screen widgets with Android's own code (see Widgets)
scripts/make-icons.mjs   the launcher icons, the Play icon and the in-app logo from art/logo.png
scripts/screenshots.mjs  renders docs/screenshots/ from the built page (the activity is a walk along
                         Venice Beach, on OpenFreeMap's map when it can be reached from where it runs)
scripts/frame-shots.mjs  puts the README's screenshots in a phone, in docs/screenshots/framed/
scripts/social-assets.mjs  the pictures for sharing in docs/social/: LinkedIn (wide and square), GitHub's preview,
                         and site/ for the project's own page, from the framed screenshots and the athlete
scripts/store-assets.mjs   the store images in docs/store/ from docs/screenshots/: the feature graphic,
                           the icon and five captioned screenshots, in scripts/store-style.mjs's look
scripts/store-3d.mjs     the 3D figure and medal renders the store images and the video use
scripts/promo-video.mjs  the store's promo video (docs/store/promo-1080p.mp4) and its thumbnail
scripts/release-notes.mjs  What's new for a version, for its GitHub release and the stores
scripts/plan-code.mjs    a plan file's plan code and the plan a code holds, by the app's own code
scripts/make-tiny-gguf.py  a tiny random-weight model for test/llm.mjs
```

```sh
npm ci
npm test          # simulations, insights, AI (mocked API), what a model is told about the person and the
                  # plans it builds (person), coach, poses, persistence (and states from old
                  # versions, thin ones and bent ones: states), food, health, gym,
                  # your plans, one-sided moves (sides), every move's how-to (howto), activities,
                  # release notes, the plan engine and every combination of answers (combos; --full
                  # before a release), badges, haptics, the controls' gesture rules, the calendar
                  # (dates: clock changes, the turn of the year, time zones), widgets (with their Java
                  # on this machine's JVM), notifications, the voice coach and lock-screen controls
                  # (live), live heart rate (hr, with its Java on the JVM), progress photos and posts,
                  # security, the build
npm run build     # dist/gradient-health.html, dist/lazy/ and docs/PRIVACY.md
npm run smoke     # end-to-end run in Chromium (needs Playwright); add --dark for dark mode
npm run test:ui   # layout regressions, food flows, the coach chat, the 3D figure, your plans, the
                  # workout player (ui-player), controls (real touches), haptics, motion, the You tab,
                  # badges, the plan review, icons, toasts, notifications, the voice coach and
                  # lock-screen controls against a stand-in for Android (ui-live), speed, scrolling and
                  # Plan's cold 3D stills budgets, barcodes on a filmed camera, progress photos and
                  # posts on Chromium's fake camera
node test/ui-posts.mjs [--dark] [--shots=<dir>]   # photos and posts; --shots saves every layout as a PNG
GH_DIST=<dir> node test/ui-<name>.mjs   # a screen suite on a copy of dist/ (cp -r dist <dir>), so the
                  # build can be made again while it runs
node test/ui-scroll.mjs --measure [--vs=<dir>] [--ablate=<part>]   # scrolling every main screen: frames
                  # dropped, the GPU's draw time; A/B against another build, or with one part switched off
npm run test:llm  # on-device AI runtime in Chromium with a tiny model (see On-device AI)
GH_MEDIA=<dir> npm run build   # with the exercise clips in another folder than media/figure
GH_CLIPS=1 node test/ui-<name>.mjs   # a screen suite with the build's clips left in (without it they're
                  # left out, so the suites about the figure drawn on the phone go on testing that one;
                  # ui-figure is about nothing else, so it can't pass with them in)
node test/media.mjs [--strict] [<dir>]   # the exercise clips: a folder of them, and every move has one
node test/pace.mjs   # shows what the timing checks do on this machine now: as it is, and 30% slower
GH_SLOW=1.3 node test/<suite>.mjs   # a timing suite with what it measures slowed 30%, which fails
node test/sweep.mjs [--quick]   # every screen at 360-600 px, light/dark, 100%/130% text, overflow checks
node test/ui-sheetsize.mjs [--all] [--shots] [--dark]   # every sheet: sized to its content, nothing cut
                  # off, its header in line
node test/ui-icons.mjs [--shots]   # every icon name draws, the warm-up's sun, the muscle groups' glyphs
npm run apk       # build/gradient-health.apk (see below)
bash scripts/check-widgets.sh [26 31 34]   # the home-screen widgets drawn by Android's own code, on
                  # this machine (Robolectric; needs Maven and the framework jars, see Widgets), and
                  # live heart rate's Bluetooth side on it too
node scripts/screenshots.mjs          # docs/screenshots/, light and dark
node scripts/frame-shots.mjs [name …] # the README's copies of them, in a phone
node test/contact-sheet.mjs [filter,…] [--dark]   # every move's keyframes, to build/
```

## Rendering

Screens return HTML strings. `U.render()` doesn't replace the page: `U.morph()` patches it in
place, keeping nodes that line up (by `data-key`, `id`, or position and tag). That keeps Refract's
enhanced controls, running transitions, focus and scroll positions intact, so a tap never makes the
screen flicker. Parts Refract injects (lens layers, the tab bar's pill, the segmented thumb and lens) and attributes it sets are
left alone. A few conventions:

- Give top-level cards a `data-key` so adding or removing one doesn't shift the rest.
- `data-morph="keep"` on a container whose children are drawn by code (the exercise figures). Its
  HTML can bring children (Plan's kept 3D stills) for a new node; a patch leaves the ones it has.
- A patch passes over a block (a page's blocks and what's in them, two levels down) whose markup is
  what it was last patched to and whose nodes nothing has changed since (`patchedTo` and `touched`,
  a MutationObserver, in `core.js`): a re-render walks only what changed, so a day picked on Plan no
  longer walks its whole page. A block that code, a tap or `U.morph` changed in between is walked as
  before, and so is one with a form control in it (what's typed or picked isn't in its nodes), so a
  patch still puts back what it always did.
- `U.roll(value)` for numbers that should roll when they change.
- The navigation bar is shared: a screen's `<header class="rf-navbar">` is lifted into it.
- A route change gets fresh content: the old page leaves in a layer of its own while the new one
  comes in (`U.motion.routeSwap` in `src/ui/motion.js`, on Refract 1.4's page motion: pushes and
  pops slide on the snappy spring in 280 ms, tabs morph in place in 200; the bar's title cross-fades
  with them, and its buttons and the tab bar land with the page). A tap on the tab bar is answered
  in the very next frame: the bar's glass sets off for the tab and the page starts to leave where it
  is (`U.motion.leave`); the new page is drawn in a task posted from that frame (`switchLater` in
  `core.js`), its blocks well out of sight a frame after the rest (`data-gh-later`, from where each
  block ended when the tab was last left), and the old page just goes once it's in. Drawn inside the
  tap, a tab's page held up the first frame 250 to 450 ms at 4x CPU; `ui-perf` times taps. A page
  opened on top draws what's in sight first too (not one opened at a row it brings into view, nor
  one whose screen has an `after` hook, unless the screen sets `later: true`). A
  re-render of the same route patches in place and glides what moved (FLIP, 340 ms): new blocks rise
  in, and removed ones fade from where they were for 180 ms before they go, so a test that checks
  one is gone waits for `U.motion.settled()`. Animate transform and opacity only;
  `test/ui-motion.mjs` checks for layout properties. It also budgets the motion's work on the
  page's thread: at most 10% of the frames of a push or Back may need more of it than a refresh
  on a CPU 4x slower (16.7 / 4 ms of that thread's own CPU time at full speed, from a trace; frames
  that came on time, and the time divided by how much slower a fixed piece of page work runs than
  its own best in the same trace). It was the frames' times by the clock at 4x until 1.16, which
  on a machine sharing its cores measured the machine: these frames are drawn in software, and a
  plain slide with nothing of the app's in it missed as many. Nothing that moves makes anyone wait: Refract's
  own motion the app asks for by name (glass forming, shape-shifting) plays quicker where it would
  run long (`U.motion.within`), on the same curves.
- Glass above the page moves as Refract's material does. The bar's buttons are keyed by what they
  are (`data-rf-key`; the top-left one by its place, the coach on a tab and Back on a page), so a
  push or Back shape-shifts them (`U.motion.shift`, `Refract.shapeshift`): one on both routes keeps
  its glass, one the new route lacks pinches off, a new one buds out. A tab change doesn't: the new
  tab's buttons fade in and the old ones fade out as pictures (`swapButtons` in `motion.js`), since
  shape-shifting animates widths, which laid the bar out and gave each button's lens a new size, and
  so a new filter, in every frame for half a second after every tab change. Today's floating button and
  the workout capsule form and dissolve (`U.motion.glassIn` and `glassOut`: `Refract.materialize`,
  `dematerialize`), and a button whose words change (`U.floatKey`: Start workout becoming Resume)
  flows to its new width. That's
  Refract's own motion, asked for by name; the lint counts it apart and holds it to what Refract's
  API animates.
- Cancelling a workout is a moment of its own (`src/ui/player.js`): in the player, what's on it drops
  and shrinks away, then the panel dissolves into Today, whose cards rise back with the workout not
  started; from Today (Cancel workout, on its card), its floating button pinches away and its card folds and settles back
  (`U.todayCancelled`); the toast with Undo only comes after. Reduced motion: short fades.
- Motion for particular moments is a part of its own, `src/ui/moments.js` (the `moments` chunk,
  warmed first of the parts a moment after launch): launch pays nothing for it, nothing in it plays
  at launch, and until it's in each of these moments happens as it did (the callers ask
  `U.motion.scene && …`). It adds to `U.motion`, on the same curves (`U.motion.tok`), by transform and
  opacity only; anything it starts ends within 400 ms except the finish (1.2 s), a new tap always
  takes over, and with reduced motion none of it moves anything.
  - **Rings and bars fill** (`fill`, `arrived`): Refract glides a ring or a bar whenever its value
    changes, but one that's new on the page has nothing to glide from. As a route change or a sheet
    brings one, it's held at what it last showed in that place (nothing, the first time; its
    transition off meanwhile, so it doesn't glide there) and given its value 140 ms later, once the
    page is in. One that shows what it showed last time is left alone, so a tab opened again doesn't
    replay it, and a value changed elsewhere glides from the old one. The first eight of a page.
  - **Charts draw in once** (`arrived`, and a sheet's opening): a chart's wipe (`.ch-svg`,
    `src/styles.css`) plays the first time it's seen; a page or a sheet that brings it back shows it
    drawn (its wipe turned off before the frame that would show it), so Progress doesn't draw its
    charts again at every visit. A new range or a new day is another chart (the svg's key), which
    draws in.
  - **A picture travels** (`travel`): a copy of it (inert, `aria-hidden`, `.motion-copy`) moves from
    where it is into another box, keeping its shape, and fades out over what's drawn there. A sheet
    carries in a part of what was tapped (`CARRY` in `moments.js`): a move's picture (`.pw-thumb`,
    `.cp-thumb`, `.pl-fig`: Plan's rows, the plan builder's, the player's figure and Up next) into its
    figure box (`.sheet-fig`), and a health number's icon (`.hl-ico`, Health's tiles) into its
    sheet's icon (`.ms-ico`), keeping the tile's colours. It moves over the same time and on the
    same curve as the panel's slide, so it lands as the sheet does; what the sheet draws there shows
    only at the very end, when the two are within a few pixels (the sheet's part is still rising
    with the panel before that, and an earlier hand-off showed both, up to 100 px apart). The part
    hears the sheet's first move (`gh-sheet-moving`, sent before the panel's slide starts, when the
    panel is laid out where it will rest) and knows what was tapped from a click listener of its own,
    so no screen names its sheet's source. A live 3D figure (a canvas) has no picture to copy: its
    sheet just opens. (A health number's value was tried too: a copy of words at another size never
    matched the sheet's closely enough to stand in for it.)
  - **The workout player** (`enterPlayer`, `scene`, `timerIn`, `count`, `beat`; called from
    `src/ui/player.js`): it opens with its main button growing out of the button that was tapped,
    both being the same tinted glass. Between two scenes the figure travels between its card and Up
    next's picture when the move is the same one (a set done; the next set coming forward) while the
    rest of the scene fades in as one piece, the dot
    of the set just done lands, a rest's ring fills from nothing (`data-gh-fill` keeps the player's
    clock off it for those two frames) and what was logged settles in a beat later. A hold's ring
    pops in where its seconds were, each of the 3-2-1 is a beat on the count with its cue, a rest
    that ends with the question still up is one on the ring, and a minute passing or +15 s rolls the
    count (`Refract.roll`). The finish lands a part at a time (the title and the streak, each card
    110 ms after the last, then what's next), with one burst from the first card. `scene` is called
    before the patch, where it reads where the figure is; what it returns plays after, and reads the
    new box in the frame's read pass (`U.readSoon`), so a scene change still lays out once.
- A list whose children are keyed and aren't a `.section` or an `.rf-list` glides when it opts in with
  `data-flip` (Health's insights, Today's session rows, keyed by their move, which Short on time
  takes out from where they are). Not while typing: Settings' search draws its results again at each
  letter (patched with motion, a letter took 13 to 22 ms at 4x CPU where drawing again takes 4 to 5),
  and only fades as the first results take the parts' place; Food's search patches as before and
  glides only when what's found online arrives. A filter picked changes more of a list than FLIP
  glides (eight changes in one container), so the new list would just be there: the plan builder's
  picker (a muscle group, a kit, Only what I can do; not a letter typed) asks
  `U.motion.refill(root, sel)` as it's picked, which waits for the list to change (a
  MutationObserver: it hears the change before the frame that shows it, however late a segment's
  re-render comes) and has the ten in sight settle in, nearly together, in by 250 ms. The badges'
  filter doesn't: each tile settling in is a layer of its own, its medal drawn again as it comes and
  as it lands, 200 to 600 ms of long tasks at 4x CPU in half the taps, so its tiles just change.
- Every tappable part answers a press at once: Refract's buttons, rows and chips have theirs, the
  app's cards, rows and text buttons theirs in their own style sheets, and `motion.css` has the
  rest (the body map's muscles, a dropdown's summary). `ui-motion` forces `:active` on each tappable
  part of the tabs and a health number's sheet and fails on one that looks the same; a segment (its
  bead lifts under a finger), a chart's plot and a sheet's grabber answer in code instead.
- Toasts (`U.toast` in `core.js`, Refract's toaster) come up from the bottom of the screen, above
  whatever is there: the tab bar, Today's floating buttons and the workout capsule, the player's,
  set-up's or a live activity's buttons, or an open sheet's main buttons (`--toast-lift`, read again
  whenever one of those comes or goes, and glided to; the player's, set-up's and a live activity's
  buttons change from one step to the next, so what's in those screens is watched too). Over an open
  sheet the toaster goes in the sheet's dialog, the one part of the page that takes taps then, and
  back as the sheet closes. A swipe down dismisses the bottom one. Refract's toast motion plays 1.6
  times as fast. Two at most, one over the other, each as wide as the page's cards: the same words
  again take the old one's place, and a third sends the oldest away. Each stays long enough to read
  (a quarter of a second a word on top of the time to notice it; 4 s at least, 6 with a button, 9 at
  most). A field being typed in is kept clear like a sheet's main buttons, and so is a browser's
  keyboard. A sheet opening sends away the toasts already up (`U.toastsYield`, from `sheet.js`): they
  were about what's under it, and over the sheet they'd cover what's being used; one raised by the
  tap that opened it stays. News nobody asked for just then (a new badge) goes through
  `U.toastWhenFree(fn)`, which waits until no sheet, dialog, menu or other toast is up, and not the
  player or set-up. `test/ui-toast.mjs` checks all of it.

**Parts that load when they're needed.** The moments' motion (`src/ui/moments.js`, above), how to do
each move (`src/data/howto.js`, `src/ui/howto.js`: asked for as the workout player or a move's sheet
opens), set-up (`src/ui/onboarding.js`), the plan review with
Why this plan (`src/planreview.js`, `src/ui/review.js`), How it works (`src/data/science.js`,
`src/ui/science.js`), a badge's share card (`src/ui/sharecard.js`), notifications' planner
(`src/notify.js`, loaded by `src/ui/notify.js` for someone who has them on), the voice coach and the
lock-screen controls (`src/live.js`, `src/ui/live.js`, loaded at a workout's first event for someone
who has either on; see While you train) and the Food page with
its sheets (`src/ui/foodpage.js`, whose stand-ins are in `src/ui/food.js`) aren't in the page: they're
`APP_CHUNKS` in `scripts/build.mjs`, built into `dist/lazy/` and loaded with `GH.lazy(name)`.
Progress photos (`src/photos.js`, `src/ui/photos.js`) are a part too, and the ready-made posts
(`src/posts.js`, `src/ui/posts.js`) are in the share card's. A part's style sheet stays in the page
when other screens share its classes; one that nothing else uses can come with the part instead
(`styles` on its `APP_CHUNKS` entry, files in `src/styles/parts/`, which the page doesn't inline):
the chunk puts it in a `<style data-gh-part>` before its scripts run, so the launch never parses
it. The photos' and the posts' sheets do, and `test/buildcheck.mjs` checks that each such chunk
carries its whole sheet and the page none of it.
`src/ui/lazy.js` puts small stand-ins in their place: an action loads its part and then runs the
real one, a screen draws its bar and title until its part is in, and `GH.planReview.available`
answers at once. A couple of seconds after launch the likely parts load while the phone is idle,
so a tap rarely waits. A new module that the first frame of Today doesn't need belongs in a chunk.
`test/ui-perf.mjs` holds the launch, tab, tap and save budgets (4× CPU): the taps people make most
and the first tap after launch are each timed to the frame with their first response and to the
one with their result. `test/buildcheck.mjs` holds the page's size.

**The first frame.** At launch Refract sets up what the first render inserts at the start of the
first frame's read pass rather than before it (`enhance()` in `src/ui/core.js`), so the lens maps it
draws pixel by pixel in JavaScript land in the frame after the first paint, and the tab bar's lens
(the glass over the picked tab) shows from the bar's second frame (`src/styles/perf.css`). The
controls take its liquid engine only when held or moving (Refract, the design system, below).
What the first frame doesn't show waits until it's drawn (`boot` in `src/ui/core.js`): Health
Connect's read at launch, and what opens over the first screen (`U.resumePrompt`, `U.afterBoot`).
So does the list under Today's See the exercises, which is shut: the first render leaves it out and
puts it in right after that frame (`listLater` in `src/ui/today.js`), and every render after that
draws it with the card. Today's floating button and its snacks row take the calendar and the plan
its render worked out (each ask of `brain.calendar` works the state's stamp out again).
Where a launch's time goes, at 4x CPU with `test/ui-perf.mjs`'s person five weeks in (1.16.0,
medians of runs taken in turns with 1.15's page): about 700 ms of the page's scripts before boot,
the move library about 120 ms of it (moves.js about 70, moves-access.js 40, moves-kinds.js 14) and
kinds.js 8; then about 200 ms of boot, most of it Today's session on the first launch of a day
(`buildSession`, about 100 ms: the engine's week) and the calendar (about 27 ms, the kinds' week
predictions about 16 of it: the first one pays about 10 for compiling and warming the code it runs,
each week after it well under 1). 1.16's boot is 1.15's again; its scripts take about 40 ms more,
the cost of the code and moves it adds to the page (nothing in them is done twice). `moves.js`'s
`merge` puts the second object's values into its own copy of the first, where it copied each nested
object again on the way down: the same library, about a tenth less time to build.

A scroll that stutters on a phone and not here (reported on one, where Flat fixed it every time, and
the glass shouldn't look flat): the GPU redrawing the glass. Each glass is a backdrop filter, drawn
again every frame the page moves under it, and also every frame anything behind it or on it changes,
scroll or not. Two things did that all the time on a phone and never here: Refract's light following
the tilt (every step repaints each rim and sheen and has each backdrop filtered again; with a hand's
tilt emulated at rest on Today, `deviceorientation` at 60 a second, the GPU process's time more than
doubled), and the glow's drift (each step has every glass filtered again). So the light holds still
at its designed angle: core.js gives `DeviceOrientationEvent` a `requestPermission` before Refract's
first glass registers, which is where Refract leaves the tilt alone, and the sensor never starts. And
the glow holds still while the app is in use (`#app[data-in-use]`, any input in the last 3 s, and the
first 3 s after launch; src/styles/perf.css), drifting only once it's left alone until 20 s after the
last input (`#app[data-idle]`). In use, at rest, the GPU then has nothing to do (about what it has with
every backdrop filter off), and a flick starts on a GPU that's free. That wasn't enough on its own:
1.8.6 kept the glass as designed while the page moved (Liquid), and the phone still stuttered there, so
the glass steps aside then. Settings, Appearance, "Glass effects" (`prefs.glass`, set as `data-glass` on
the root by `setGlassMode` in core.js) is Auto by default: the glass as designed at rest and Flat's
lightness (`:root[data-glass-lite]`, src/styles/perf.css: no backdrop anywhere, solid fills, no
control lenses) from the first few pixels of a vertical drag on the page (or a wheel turn) until half a
second after the page stops, flings included and for as long as a finger is down; a tap, a tab change
and a scroll the page makes by itself never count. Liquid is the glass as designed, always, its bottom
lenses fading out while the page moves (`bend`); Frosted is the blur without the lenses (the glow
kept); Flat is the lightness always, with the glow hidden (Refract's reduced transparency). In every
mode the glow holds still while the page moves (`#app[data-scrolling]`). `ui-scroll` checks Auto's
transitions (`GH.ui.glassState()`), that the light hears no tilt, Liquid's glass while the page moves
and the glow's in-use pause, `ui-you` the setting and the root's attributes.

Settings, About, "Scroll diagnostics" (`src/ui/diag.js`, `GH.diag.report()`) is for a freeze that
survives: a record, kept in memory for the last five minutes, of every touch (where, when, how late it
reached the page), the scroller's position once a frame around a touch or a scroll (read once the
frame is drawn, when the page's style and layout are already up to date: read in the frame itself it
made them catch up with each change twice a frame, all through a tab change), every long
animation frame with its scripts (or long tasks), and the Event Timing API's input delays, written up
as one report (the device, the settings that bear on scrolling, each gesture with how far the finger
and the page went, when the page first moved, the frames and their longest gap, any hold-then-jump of
a fling, the longest the thread was held and by what; a gesture the page didn't follow is marked) to
copy or share with the developer right after a freeze. `ui-you` checks the sheet; `ui-scroll` checks
the report after a fling.

The page can't see the rest of a scroll: Android's UI thread, which takes each touch and drives a
fling, and the drawing of the app's window. So the Android side (`Diagnostics.java`, behind the
`diag*` and `trace*` bridge methods, which answer only the app's page) keeps Android's own timing of
each frame of the window (FrameMetrics: the frame, its deadline, the GPU's time on Android 12+, how
long it waited for the UI thread, the RenderThread's part, where the WebView draws) and how late each
touch reached the app's UI thread, and the report adds them to each gesture, with the display's
refresh rate. The glass speed test reads them for each look too, with the display at its fastest rate
for the test (a finger switches most phones to it; a page scrolling by itself doesn't), since the
page's own frames can look even while Android draws them late. And "Record what the phone does" takes
12 seconds of the WebView's own trace events (android.webkit.TracingController: input latency, frame
reporting, the display compositor, the WebView's drawing, every thread's tasks), saved to the app's
cache, read back by the page 256 KB at a time and summed up by `src/tracesum.js` (each scroll update's
way from the finger to the screen, stage by stage, starting with its time on Android's UI thread;
the frames dropped while scrolling and each frame's steps; each fling's speed and how evenly it was
moved along; the GPU's drawing; the busiest threads and the longest tasks), then deleted. The sums go
in the report; the recording itself never leaves the phone. `test/tracesum.mjs` checks the sums on a
made-up trace read in pieces down to one character; `ui-you` runs a recording against a stand-in
for the Android side. Each gesture in the report carries the glass effects it ran under, so flicks
in different looks can be compared in one report.

The glass speed test has two halves. In the first the page scrolls itself (its `scrollTop` from a
frame callback), each look of the glass in turn, on Plan; on the owner's phone that was smooth in
every look while the page stuttered under a finger in Liquid, and a page that scrolls itself skips
everything a finger brings: Android's UI thread taking each touch, the WebView's touch handling, its
fling. So in the second the phone flicks the page itself (`diagFlick`, `Diagnostics.flick`: Android's
own touch events, a finger down, a move every 8 ms, the finger up at speed, sent through the app's
window as a finger's are; only a straight vertical move of 100 px or more, so it can scroll and never
tap), the same looks on Settings (every page of it on one, `U.open('settings', 'all')`), four flicks
each, every frame of the page timed with its scroll position: how long after each touch the page
moved, any time it held still mid-fling then jumped, and Android's own frames. Then once more as
designed, recorded, so the report has the trace of those flicks too. Throughout, the glass is held as
Liquid's (`U.glassHold(true, 'liquid')`, which bends the bottom glass while the page moves whatever
the setting). `ui-scroll` runs both halves, the phone's flicks played by a stand-in that sends CDP
touches.

**Nothing follows the scroll position.** Up to 1.8.9 the glow rose and faded with the page's
scroll, a scroll-linked animation (`animation-timeline` on the page's scroll timeline). With an
animation linked to a scroller, Chromium's compositor applies each step of a touch scroll on it only at
the start of a frame (`InputHandlerProxy`: the scroll needs frame alignment), so the page and the
animation move together. A WebView gets those frames only when the app asks it to draw, and on the
owner's phone in Liquid a flick's steps waited up to 2 s (1.8.9's recording: scroll updates queued in
the renderer's compositor 0.7 s at the median), then landed at once: a page that held still, then
jumped. Auto and Flat hid the glow while the page moved, which took the animation off the compositor
(Blink doesn't composite an animation on something that paints nothing), and scrolled smoothly; a
page scrolling itself (the speed test's first half) never goes through that queue. The glow now fades
on a timer once the page is scrolled down (`#app[data-page-scrolled]`, set with the bar's frosted
edge in `core.js`). `ui-scroll` checks that no animation runs on a scroll's timeline, and no page
names one, in every look; Refract's own scroll-driven effects (`data-reveal`, `data-parallax`,
`.rf-list-swipe`) stay unused.

**No `:has()` high up.** A `:has()` rule whose subject is the root, the body or `#app` has Chrome check
it again at every element put into the page or taken out of it, anywhere, and restyle what it styles:
1.5 ms an insertion at 1x CPU where 0.1 is usual, paid by every render, route change, sheet, toast and
motion copy. So what's open over the page is kept as attributes on `#app` by a MutationObserver in
`core.js` (`watchOverlays`: `data-gh-overlay` for the workout player or set-up, opaque, then
`data-gh-player` and `data-gh-live`), and the page set back under a sheet is marked on the root
(`data-set-back`, from `sheet.js`). `ui-perf` fails on such a rule.

**The root's own style.** A rule on the root that changes one of its shorthands restyles the page
too: the dark behind a page set back was `background: #08090c` in place of the root's
`background: var(--bg)`, and each time a sheet reached large, and each time the last one had closed,
Chrome restyled every element (430 on Today, 4 to 17 ms at full speed). As `background-color` it
restyles the root and the body. `ui-sheet` traces a drag that closes a sheet and counts what each
frame restyles: the panel and the scrim while the finger is down, the whole page once as the
dialog shuts (Chrome's own: the page behind is live again), and nothing more after.

**Scrolling, and work that can wait.** A fling should only move what's already drawn
(`src/styles/perf.css`). While the page scrolls (`#app[data-scrolling]`, set in `core.js` and
cleared 150 ms after the last scroll) the background glow holds still, and the glass at the bottom
(the tab bar, Today's floating buttons, the workout capsule) loses its bend: its lens's strength eases
to nothing in thirds over 160 ms, then the lens comes off (`[data-gh-flat]`), which looks the same;
once the page stops it goes back on at no strength and eases up over 280 ms (`bend` in `core.js`).
Its frost stays, and the bar's buttons keep their lens: 1.7.0 dropped every lens at once and the
title went sharp under them. The glow also stops drifting 20 s after the last touch, key or scroll
(`#app[data-idle]`), and fades out in its gradients' own stops rather than through a mask. The
bar's edge is the page's colour, nearly solid under the bar, fading out below it over 48 px on an
eased curve (smoothstep, the curve a sheet's content fades on under its header too); its tint alone
hides the page under the title, so it looks the same at rest and while the page moves. Liquid and
Frosted frost it too, on the same layer, fading out with the tint, a single 12 px blur (Refract's is
8: the wider one looks the same under the tint and is cheaper, as the renderer works a wide blur out
at a lower resolution); Auto and Flat have none, so Auto has nothing to change as the page starts or
stops moving. It's drawn only while it shows, and whether it shows comes from an
IntersectionObserver on the large title, so a scroll reads nothing from the layout. Refract's light
no longer hears each scroll (it read where every glass was, a frame at a time, to find the same
angles): it's refreshed once a scroll ends. What makes a fling miss frames is the glass: each piece
over the page is filtered again every frame it
moves (1.8.1 dropped about 30% of a touch fling's frames on Today at 4× CPU in software; 1.8.2
about 16%). Under the workout player and set-up the page's bars and glass are hidden. Set-up's cards are
near-opaque rather than frosted, and its glow holds still while it scrolls. The badges
gallery lays out and draws a block only as it comes near (`content-visibility: auto`; on Health,
Progress, Settings and the moves it made no difference and moved rows by 1 px, so they don't); a
page opened again where it was left gets the heights its blocks had,
so it opens on what was showing. Medals share one set of gradients. Progress bars shine once, as
they show or change, not forever. Work that can wait waits for `U.calm()`: no finger on the screen,
no scroll or touch for 400 ms, no sheet moving and no control held or gliding (`U.controlsMoving`;
`U.whenCalm(fn)` runs it then): saves, Plan's flat stills, a control's lens maps, the 3D chunk's
warm-up steps and the 3D stills drawn ahead. Work that would hold the page's thread for a while (a
background re-render such as Today's insight line, the 3D canvas shrinking once no figure shows)
waits for `U.quiet()` instead: calm, and nothing for 1.5 s (`U.whenQuiet(fn)`). A background
re-render (`U.renderSoon`: a sync that ended, the insight line worked out) then runs in an idle
moment of its own, after one in which the screen's `warm(S, day, arg)` hook works out what it needs
(Today's: its session), so neither shares a frame with Refract drawing its glass's lens maps (which
right after launch made 100 to 140 ms of the page's thread at 4x CPU). The insight line itself is
worked out a frame's worth at a time, goals' part of the plan (last week's sets) a piece at a time
first (`brain.weeklySetsWork`), and Plan works next week's sessions out the same way once it shows,
so Next week doesn't plan the week in its tap. On a phone a touch's
scroll waits for the page's thread, and the likeliest moment for the next flick is right after the
last one settles: filmed on one, three flicks in a row froze for 100 to 330 ms each and then jumped,
with a still's encode or a re-render running under the finger, let loose by the calm moment 400 ms
after the last scroll. So a 3D still holds the thread for its figure's posing and one frame only (40
to 50 ms at 4× CPU here, where it was 230 to 370), and never while a finger is on the screen or the
page moves: its shaders compile in the background where the GPU allows (`compileAsync`), the copy
out of the GL canvas goes into a buffer on the GPU behind a fence, so nothing waits for the GPU to
draw (`figure3d.stillNow`), and the crop and the encoding run on the CPU in the background
(`toBlob`), where `toDataURL` took 110 ms and more on the thread. The warm-up (`figure3d.preload`)
also keeps a wall's transparent material compiled (a program of its own, which a still of a wall or
door move compiled again every time) and ends with one still the size of Plan's tiles drawn out
through a 2D canvas, the first such copy being the dear one for a live figure (700 ms in a
software-GL test, 130 ms after), once the page's stills are drawn; `ui-figure` checks both. (Its
timings that software GL decides are taken against the machine's own speed in the same run: the
first still against the slowest of the next four, and a warm move sheet's figure within 150 ms
plus the two frames it has drawn by then, at the slowest the machine copied a frame out right
after.)
`ui-scroll` taps the Plan tab with the figure warm and flings 400 ms on, then checks that from the
flick until 1.1 s after the page stops no task holds the thread for 120 ms (at 4× CPU), and that the
tiles' stills still come afterwards (on 1.8.2 the first still, let loose at calm 400 ms after the
tap, held the thread 1 to 2 s at 4× in mid-fling). `test/ui-scroll.mjs` scrolls every
main screen at 4× CPU, traced, and holds the budgets; `--vs=<dir>` compares two builds run by run, and
`--ablate=<part>` switches one part off to show what it costs. It also touch-scrolls (real touch
flings, `Input.dispatchTouchEvent`) on pages driven through raw CDP: Playwright's page helpers inject
a blocking `touchstart` listener on the window, which by itself makes any page scroll on the main
thread, so a touch scroll measured through them is wrong.

**Saving.** `U.save()` never writes in the tap that changed something. `GH.store` waits for the page
to be idle (a second at most), and while it's busy (a scroll, a drag, a knob gliding) for `U.calm()`
too (three seconds at most), then hands the JSON to `AndroidBridge.saveAsync`, which writes it on its
own thread, so a burst of taps is one write. A waiting save is written at once when the page is
hidden or goes away. Each save also fires `gh-change` on `document` (badges listen for it), and
`GH.migrations` holds the upgrades `store.migrate` runs on a loaded state. A restored backup goes
through `store.sanitize` first: a size cap, no `__proto__` keys, and every field's type and range
checked, so a crafted file can't break the app.

**Days.** A day is a whole number (days since 1970, `GH.brain.dayOf(ts, rollHour)`): the local date
at that moment, or the one before until the day starts (4 am unless Settings, General says
otherwise; hour 0 is midnight, so never `rollHour || 4`). It's read off the wall clock, so the day
starts at its hour on the nights the clocks change too. Weeks start on Monday (`weekStart`, plain
arithmetic on the number, so a week runs across the turn of a year like any other), and day numbers
are turned into words with UTC accessors only (`dayStr`, `fmtDay`). Nothing in `src/brain.js` reads
the clock: screens pass `U.today()`. A workout belongs to the day it started on, whenever it ends; a
log dated after today (a phone that crossed time zones going west) is left alone and counts when its
day comes. Health Connect's records go to the app's day their time falls in, except a night's
sleep, which counts toward the calendar morning it ended on (a night that ends at 3:30 isn't
yesterday's, nor is the first part of a broken one). `test/dates.mjs` walks all of this through the
clock changes of eight time zones, the turn of the year (midnight striking mid-workout on New
Year's Eve among it) and a leap day; write tests that depend on the date against a day of their own
(`B.dayFromStr`) or the test's clock, never today's.

**Settings** (`src/ui/settings.js`) is a short top page and a page for each part (`PAGES`: Workouts,
While you train, Tracking, Health Connect, Notifications, AI coach, Sound and haptics, Appearance,
Widgets (in the Android app), General, Privacy and data, About), opened as `U.open('settings', id)`; the top page's row for each says what's set there now
(its `line`). A new setting goes on its part's page, in a list of its kind: controls (`form`: no
icon tiles, every title on one inset) or places to go and things to do (`menu`: an icon on each
row), with a short line under its title and anything longer in the list's footer. Give its row a
`data-key` (a switch's comes from `U.sw`) and the other words it's found by in `data-keywords`: the
search on the top page reads every page's rows from their own markup, and a result opens its page
with the row in the middle, lit up a moment. Older ids still open their page (`food` opens Tracking
at Food), Back from a page a link opened goes back to the link, and `'all'` has every page on one.

**One job a screen, one way in (1.16).** Each main screen answers one question on its first screen and
keeps the rest a tap away, and each feature has one way in on the tabs. A new card or row goes where
its feature already lives, not on Today.

- **Today** (`src/ui/today.js`) answers "what do I do today?": the day's card (what it is, about how
  long, how many exercises; "Your first workout" and how to start it before the first one), the one
  choice to make before starting (the Short on time chip), and its details behind `U.more` (See the
  exercises: the list, pairs, "Planned around"; What changes next time on a finished one). One
  floating button starts or resumes it; Cancel is on the card of a workout that's going. Under the
  card: how you feel (one row; a tap opens its two or three questions, which fold back into the row),
  then one list, `ul.td-list`, a row each for what else belongs to today: Coach notes
  (`U.coachRow`), protein (the row opens Add protein, its button adds the usual amount), a walk to
  record (`U.actTodayCard`), measurements when they're due and one insight. The streak is a chip on
  the date's line that opens Progress, which has its card with the tally marks. The checklist is one
  line and its bar until it's opened. Something asked once (notifications, updates) is still a card,
  between the day's card and the list.
- **Plan** (`src/ui/plan.js`) is the week, the day picked, and Make it yours: every way to change
  the plan, in one list (Tailor my plan, Your plans, Equipment, Why this plan, the AI check, Built
  around you), with days and time behind Schedule at the top right. This week's sets by muscle are
  on Progress only, and next week is the strip's Next week.
- **You** (`src/ui/you.js`) is your card, your badges, Your answers (one row; each answer is a row in
  its sheet) and Help. Settings is the labelled button at the top right, as Schedule is on Plan
  (`.bar-pill`).
- **Settings** has everything about the app, What's new (About) and Privacy (Privacy and data)
  included, and its search finds them. New rows from other parts go on the page of what they change:
  how a workout runs on Workouts (its list of controls), what shows outside the app (widgets) on
  General or a page of its own in the second group.
- **Health** (`src/ui/healthtab.js`) has each number once: Your numbers, a row for each with today's
  value, its last 28 days as a line and how it compares, in place of a grid of today's numbers over a
  grid of trends. Health Connect is one row with its state, which opens its page in Settings (Last
  synced with Sync now, the background sync, what couldn't be read, Privacy).
- **Progress** has the streak's card, this week's sets by muscle and, for long lists, the newest few
  rows with the rest behind `U.more` (levels, moments). A row for something new about the body
  (photos) goes in a list of its own after Totals. A day tapped in its calendar opens in a sheet
  (`U.act.dayOpen`, `src/ui/day.js`): the workout as Plan's card for a day done shows it
  (`U.dayLog`), its heart rate graph, activities (each opens its summary), a light day's walk and
  flow, and its steps and sleep. Arrows go a day either way, since a square is small for a finger.
- **Coach notes** (`src/ui/coachpage.js`) opens from Today's row: today's changes, suggestions, what
  it's watching, and recent changes (three days in sight, earlier ones behind `U.more`).

`U.more(label, body, key)` (`core.js`) is the one disclosure: a `<details class="gh-drop gh-more">`
whose line is in the accent with a chevron that turns, and which grows open (Dropdowns, below). It
starts shut each time its page is drawn, and a re-render leaves it as the person left it. What's in
a shut one has no box on screen but still answers `getBoundingClientRect`, so a check that measures
what's drawn skips `details:not([open])` content: `test/sweep.mjs` leaves it out of its "bottom cut
off" check, and `test/sweep.d/dropdowns.mjs` checks Today, Progress and Coach notes again with every
dropdown open. `ui-scroll` and `ui-perf` scroll and tap Today with its exercises opened, and a page
shorter than the scroll (You) counts as moved once it reaches its end.

Plain words on the surface: two moves done back to back are a "pair" (`U.pairLabel`, `U.PAIR_NOTE`;
"Pair 1", "Pair 2" when a session has two), a usual week names no phase, and Settings' switch is
Pair up exercises (the search still finds it by "supersets"). An exercise's name goes through
`U.nw(text)` (escaped, each hyphenated word kept whole), so "3-sec lowering" never breaks after "3-".

## Refract, the design system

Every screen is made of Refract, a liquid glass design system: its glass, controls, motion, icons,
type and tokens. `vendor/refract/` holds Refract 1.4.0 exactly as its design system ships it
(`vendor/refract/SOURCE.md` says where from, with each file's SHA-256, which `test/buildcheck.mjs`
checks). It arrives minified, so the app never patches it: what the app needs differently goes
through Refract's API, its attributes and the app's own CSS. To update it, copy the new
`bundle.js`, `bundle.css`, `index.d.ts` and `tokens.json` and write their hashes in `SOURCE.md`.
`scripts/build.mjs` ships the bundle as it is and drops the style sheet's demo landscapes
(`.rf-art`, `.rf-scene`, about 49 KB the app doesn't use; `pruneCss`).

What the app turns off, and why:

- **Refract's haptics** (`data-rf-haptics="off"` on `<html>`, `src/shell.html`): the app's own
  play instead (`src/platform.js`, `Haptics.java`), with their strengths and the on/off setting.
  Refract's would buzz a second time on every control.
- **Refraction by default** (`Refract.init(root, { lens: false })`, `RF_INIT` in `src/ui/core.js`):
  only glass marked `data-lens` refracts, since each lens is redrawn every frame the page moves
  under it.
- **The light while busy**: on a phone, glass rims follow how it's tilted. The light holds still
  while a finger is on the screen and the page scrolls, while a sheet moves, while the workout
  player or a live activity is open,
  with Moving background off and under reduced motion, and follows the tilt again when things are calm
  (`U.steadyLight`, `core.js`).
- **Click effects where a drag starts**: Refract's ripple, click ring and icon effects stay (they're
  part of its feel), except on Plan's week strip, whose day pills are dragged, and on the tab bar
  (`data-rf-effect="none"`): the ring reads where the tapped tab is after the click's handlers have
  drawn the new page, which laid the whole page out inside the tap (its glass bead is its answer).
- **The light only for a mouse**: `Refract.init` registers each glass with its light unless told
  not to (`RF_INIT` in `core.js`), and every page that brings new glass then had the light read
  where every glass on screen is and start a paused animation for each rim. Without a fine pointer
  that hovers, every rim gets the light's resting angle, which is what an unregistered rim shows,
  so only such a screen registers its glass.

Touch and type: every tap target answers a finger 44 px across. A small control (a text button, a
chip, a segment, a stepper's button) reaches past its box with an empty `::before` centred on it
(`src/styles/controls.css`); nothing is drawn, and a toast's close and a colour swatch, whose
`::before` is drawn, take theirs on `::after`. Small glass buttons are drawn 44 px high instead.
Titles balance their lines and paragraphs avoid a lone last word (`text-wrap` in `src/styles.css`), and
`U.nb` keeps a number on the line of its unit ("25 lb", "20% → 7%"). `test/ui-controls.mjs` checks the
reach; `test/sweep.mjs` and `test/ui-sheetsize.mjs` measure a label's text with a Range, so the hit
areas don't read as overflow. A plain `<button>` takes the font around it through a rule that weighs
nothing (`:where(button:not([class*="rf-"]))` in `src/styles.css`), so its class's own size and weight
apply: as `button:not(…)` it outweighed any single class, and a move's name on Today, a Why chip and
the chat's engine pill all drew in the page's 16 px regular (`ui-regress` checks a few).

A few shared pieces of a page (`src/styles.css`): a note straight in a `.section`
(`<p class="t-footnote">` under a card or a list) sits as a list's footer does, on the content's
inset and close to what it explains; an empty list has a small picture or icon tile, a
headline for what's missing, a line for what will show there and the one way to start
(`.card.gh-empty`, Activities'; a number's sheet, Chats and Your plans have the same shape in
classes of their own); and a list row that can't be taken back
(`is-danger`: Reset everything, Delete this run) is in the critical colour, as one that acts at once (`set-do`) is in
the accent. A field (`.rf-field`) and set-up's groups (`.ob-group`) take the width they're given, in
a `minmax(0, 1fr)` column: an input is 20 characters wide on its own, and with large text that
pushed a plan's Name and the equipment's weights past the edge.

The controls (`src/ui/controls.js`): Refract 1.4's own switch and segmented control take any
movement past 3 px as a drag, so a tap that wobbles would be lost. The app replaces those two
behaviours (and adds the chip choice) with its own gesture rules (`U.switchGesture`: 12 px to drag,
10 px up or down to scroll, the tap rescue, and one click a tap: a tap on a switch row's words is
clicked where the finger was and then once more on the switch, which its label passes the click on
to, and that second click goes through as the same tap. It came with `detail` 0 in older Chromium
and comes with the tap's own in newer ones, where it was taken for a second click and swallowed, so
a tap on the words did nothing; `test/controls.mjs` holds the rules in node), but draws them with
Refract's liquid engine
(`Refract.Liquid`): a frosted bead that rises into a lens under the finger, follows it on springs
that keep their speed, and lands with a squash, exactly as Refract's own. A switch's knob and a
segmented control's bead are the engine's only while they're held (lifted, after 80 ms of a finger
on them, or dragged) or moving, and it's handed back once they've landed: at rest Refract's style
sheet puts the knob at either end, and the bead sits where a transform puts it. A touch alone
doesn't take it on, since most touches on a switch's row start a scroll: until 1.8.9 the switch took
it at the touch and, as the knob then neither lifted nor moved, never handed it back, so each scroll
from a row in Settings left an engine and its lens filter behind and the page never calm. The engine's
lens is drawn pixel by pixel in JavaScript, so a control costs nothing until it's touched (at launch
these held up the first frames); the knob's maps are drawn once, in a calm moment after the first
switch shows, so the first touch doesn't wait on them. The knob glides on the main thread, so
nothing heavy runs while it does: a switch's handler runs after the next frame, a re-render of the
same page it asks for waits until the knob has landed (1.2 s at most; `holdRenders` in `core.js`),
and work waiting for `U.calm()` waits for the knob too.
A resting bead's lens is a backdrop filter redrawn every frame the page moves behind it, for an
edge hidden under the frost, so it only works while the bead is lifted (`data-lifted`;
`src/styles/controls.css`). The tab bar is Refract's own (its pill and its lens); the app keeps
the bar from panning and ticks once per tab a drag passes.

Re-renders keep the parts Refract adds inside components (`INJECTED` in `core.js`: the tab bar's
pill, the segmented lens, the click ripple and the rest) and the attributes it sets (`KEEP_ATTR`).

Where the app uses Refract 1.4's newer parts:

- **Menus**: a button whose sheet would only be a list of actions opens Refract's menu instead,
  thick glass that grows out of the button and dissolves back into it (`U.menu` in
  `src/ui/motion.js`; the player's, an activity's, a plan day's and the chat's options). Each item
  is its action's own button; the arrow keys, Home, End and a letter move through it, Escape, a tap
  outside and Android's Back close it, and focus goes back to the button. Opened from a sheet, it
  goes in the sheet's dialog. A sheet that holds more than a list stays a sheet.
- **Sheets** (`src/ui/sheet.js`, `src/styles/sheet.css`): the panel's material is a layer of
  Refract's thick glass with its silver rim (the edge that catches the light) and sheen in every
  frame, from the slide up through a drag to the slide out. It's frosted at medium height, and
  solid under the rim and sheen at full height, while it moves and while its content scrolls (a
  blur under anything that moves is redrawn every frame; the rim and sheen move with their layer).
  A sheet opened over another is solid at every height (`data-stacked`): frost over a sheet's words
  lets them through. Glass that words sit on (a sheet at medium, a dialog, a menu, a toast, which is
  thick glass too) is at 0.9 on Refract's density scale (`--rf-density`, about 93% of its fill, where
  0.5 gives 82%). At the bottom of the screen a blur has nothing below to draw on and fades out,
  letting the page's words through sharp, so a sheet's glass turns solid over its last 40 px, fading
  in over the 80 above (`ui-sheet` reads the pixels). A sheet's body has no inset of its own, so each
  block in it brings its 16 px. The header's action (`action: { label, act }`) is the sheet's one
  tinted button; `action.quiet` makes it plain glass where it only leads somewhere else (the chat's
  Chats, beside Send). A text button with words in a sheet (`data-variant="plain"`, or none) is the
  accent, as on a page (Refract's on-glass rule gave it the label's ink, and "Show all 28" read as a
  bold label); an icon alone keeps the label's ink and a tone its own colour.
  Content scrolled off its top fades into the material over 48 px under the header, on the curve a
  page fades on under the top bar (`data-scrolled`, toggled only as the scroll position crosses 0):
  on solid glass a gradient in the material's own colour (`--sheet-bg` and what's left of the sheen
  there, which `sheet.js` works out from the panel's height), on frosted glass at rest a mask on the
  content, which shows the frost as it is; a scroll hands over to the gradient, so nothing is masked
  while the content moves, and neither follows a drag. A faint glow of the icon's colours sits at
  the top of the material, gone before the content starts. `test/ui-sheet.mjs` reads the pixels
  where the content meets the header and times scrolling a long sheet (`ui-scroll` only scrolls
  pages). Sizes: an auto sheet shows its content whole at medium when it fits in 86% of the screen
  (as tall as a fit sheet gets), and a longer one's medium reaches down to its main buttons that are
  in those 86%; full is for long lists, long reads and search. `test/ui-sheetsize.mjs` opens every
  sheet it can reach at 390 px and at 360 px with 130% text and checks that. A tap is answered by
  the sheet on its way up in the next frame: what that frame doesn't need goes in `later(ctl)`, run
  right after it while the compositor slides the sheet (a move's figure to draw, in its box of a set
  size), and `after(ctl)` is for what must be there before it (a chat scrolled to its end, a kept
  3D still, `U.figureStillFirst`: right after can wait behind a long task queued first, such as the
  3D chunk's warm-up just after launch).
- **Dropdowns** (`<details class="gh-drop">`, `src/styles/dropdown.css`): what's inside grows open
  and folds shut (`::details-content`'s height, with `interpolate-size`), fading as it goes, and the
  chevron turns with it. It's the one motion here that lays the page out every frame, for 240 ms
  after a tap. Chromium before 131 and reduced motion open and shut at once.
- **Page dots**: Refract's `.rf-pagedots` (its ink worm stretches to the page and splats there) for
  the badge reveal and the tour; they follow the page however it's turned (`aria-current`).
- **Plan's week strip**: the day picked is a bead of the liquid engine, as the segmented controls'
  thumbs are; it travels between days and holds the weekday while the weeks slide under it.
- **Bursts** are 8 to 14 beads, Refract 1.4's range (`test/ui-motion.mjs` checks every count).
- **Glass in the content** is for controls that float: a search field in a page is a `fill-3` well,
  and a page's own buttons are filled, not glass.
- **Icons** are Refract's (`U.icon(name)`), plus glyphs of the app's own on its grid (24 px, 1.75
  stroke, round ends): `EXTRA_ICONS` in `core.js`, the activities' in `src/ui/activity.js` and the
  badges' in `src/ui/badges.js`. `U.groupIcon(group, size)` is a muscle group's (an exercise for most
  of them: a push-up for the chest, a pull-up for the back, a press, dips, a squat, a lunge, one leg,
  a jump; a flexed arm, a six-pack and a heartbeat). A name nobody drew is an empty span, so
  `test/ui-icons.mjs` checks that every name in `src/` and What's new draws a glyph. `U.art(name)`
  draws the few pictures in colour (`src/styles/art.css`): the warm-up's sun (a glowing disc in a
  soft corona, long and short rays, a highlight), the cool-down's moon, mobility's leaf and a walk's
  footprints. Their gradients are in one `<defs>` put on the page with the first one, so any number
  share its ids and a re-render's markup never changes; the first sun turns its rays in once, when
  the page is calm, and nothing on them moves after that.
- **Brand gradients** (`src/styles.css`, "Brand gradients", and its `--gh-*` tokens): blue into mint
  for the main call to action on a screen (Today's, the player's and set-up's last button: tinted
  glass with the gradient for its fill, its words at 5:1 or more all the way across) and for
  progress whose colour says nothing by itself; green progress goes from mint into green. Rings are
  painted with two SVG gradients in `src/shell.html` (`#gh-paint-prog`, `#gh-paint-pos`). A colour
  that means something keeps it (a health number's hue, rest's sky, amber over a target), and with
  increased contrast each is flat. `test/ui-gradients.mjs` checks them.

The credit: Settings > About has "Built with Refract" with its mark (`U.refractMark`, drawn by
Refract's `.rf-mark`), and the open-source licenses sheet opens with it.

## 3D exercise figure

`src/engine/figure3d.js` is in the lazy chunk `dist/lazy/figure3d.js` (three.js, about 840 KB
minified, with the badges' 3D medals: its entry is `src/engine/chunk3d.js`), which
`GH.lazy('figure3d')` loads when it's needed. It sets `GH.figure3d`:

- `supported()`: whether WebGL works here (checked once).
- `mount(el, move, opts)`: a controller shaped like `GH.pose.mount`'s, plus `setView(name)`,
  `phase()` and an `onPhase` callback.
- `still(move, opts)`: a thumbnail as a data URL, or `null` without WebGL. `cachedStill()` returns
  one only if it's already drawn, so a page render never waits on the GPU. `stillAsync()` is the
  same with its shaders compiled and its picture encoded in the background (the player's and move
  sheet's stills).
- `stillNow(move, opts)`: a still drawn now, in the caller's idle moment (posed and one frame, a
  frame or two of work once warm), so a caller with time left can draw another. The stills drawn in
  one task go side by side into the GL canvas and are copied out together into a buffer on the GPU
  behind a fence, so the page's thread never waits for the GPU; then each is turned the right way up,
  cropped and encoded on the CPU in the background. `{ blob }` is a promise of its picture (WebP).
  One batch is on its way at a time: until it's back (or while the warm-up copies its own still out)
  it returns `{ busy }`, resolved then, so the GPU never has a queue of stills that a live figure's
  first frame would wait behind. One that needs shaders no warm view keeps compiled returns `{ wait }`
  instead, resolved once they've compiled in the background (its posed figure is held meanwhile, so
  they stay compiled), and the next call draws it.
- `preload(opts)`: builds the renderer, the body, the equipment and the room's light, then compiles
  the shaders with a view it keeps, one small piece per idle callback so taps never wait on it (or
  whenever `opts.when(fn)` runs it: the stills hold it to calm moments, and wait 300 ms at most for
  an idle one). `stillsReady()` turns true, and `opts.ready()` is called, once stills can be drawn,
  a step before `warm()`.

**Baked motion.** The 2D poses say what a move is; its 3D motion is authored in Blender
(`tools/blender/`, see its README): a rig with the app figure's own joints and segment lengths
solves every move's paths in real 3D (planted hands and feet that never slide, joint ranges,
symmetry, balance, smooth turns, each family's own corrections) and the result is committed as
compact keyframes in `src/engine/motion-data.js` (about 130 KB, inside the lazy 3D chunk, never
the main page). `src/engine/motion.js` finds a move's bake by a hash of what its motion is drawn
from (`sourceOf`: its view, pin, poses, kit, props and, for a flowing rep, its timing), blends its
keys as Blender does, holds what's planted on its point and hands figure3d the joints and each
segment's turn (`liftBaked`); everything drawn from them (meshes, kit, props, the camera's fit) is
unchanged. A move without a bake (a kit swap no bake knows, a move added later) is lifted from the
2D joints of `GH.pose` as before: side, front and top views each have their own rules, and segment
lengths stay constant. The bake, `test/form.mjs` and the sheets load 1.16's moves for the other kinds
of session (`src/data/moves-kinds.js`) with the rest, so they're baked and checked like any other. A
family's source can set its default camera (`cam`). Rebake with
`npm run bake` after changing a move's poses, rep timing of a flowing rep, kit or props, a family's
source or the bake's code: `test/form.mjs` (in `npm test`) fails until you do, and holds every bake
to the general rules and every family to its form rules (from the coaching source named beside
them). `test/poses.mjs` compares each bake with its drawing: what moves in one moves in the other, and
at every hold each joint is about where the drawing has it (exceptions are named there, with a reason).
Everything is procedural: no textures, fonts or models.

**Rendered figure.** The same bakes also drive a realistic athlete rendered in Blender
(`tools/blender/character.py`, `render.py` and the files beside them; its README has the commands and
`ASSETS.md` every asset and licence). Each clip holds the neutral color beside its masks (outline and
shadow, skin, shirt, working muscles, shine), so one set of clips covers light and dark, every skin
tone and every shirt color: `shade` in `tools/blender/compose.mjs` is the sum. `test/figureclip.mjs`
checks what gets rendered, that all its kit is modelled, that sum, and that no check lets through more
than shows, without Blender. His kit is made in code (`kit_gear.py` fits it to him for every picture,
`kit_check.py` measures the fit). Before a move is rendered `gates.py` poses it all through: kit in his
hands, his hands on himself where the move puts them (`own.json`), him on the floor, not in it or over
it, no limb that jumps, a camera that shows the muscle (`views.json`). One that fails isn't rendered. The clip's layout, the sum, its timing and
its camera are written down for a player in `tools/blender/README.md` (The packed clip). The app plays
them where a build has them (Rendered clips, below), and draws the live figure for a move that has none.

All figures share one WebGL renderer. It draws at most 30 frames a second (60 while you drag) and
stops while a figure is off screen, covered by the how-to sheet or the page is hidden. With no figure
on screen the shared canvas shrinks after 2 seconds, and the GPU context is handed back after three
idle minutes, or 30 seconds after the app goes to the background. If WebGL is missing or the
context is lost, the figure frees everything it held, its canvas is removed and
`opts.onFallback(ctl)` is called asynchronously, so the player can mount the SVG figure instead.
Two losses while figures are on screen keep that session on the flat figure.

In the app, `figure()` in `src/ui/player.js` hands the player and move sheets one
controller that swaps what's underneath it: the move's rendered clip if it has one; else the flat
figure while the chunk is still loading, 3D once it's there, and flat again if `onFallback` fires. (A
clip that can't play gives way to the live 3D figure, from the same moment of the rep, and after three
of those the live figure is used for the rest of the launch.) Set-up fetches the chunk. The GPU warm-up
(`U.warmFigure`) runs about 8 seconds after launch only when today is a workout day (once it's calm,
`U.calm()`: not in the middle of a scroll or a touch), or at once when a finger lands on something
that opens a figure. `GH.figure3d.warm()` turns true when the warm-up has finished compiling its
shaders, not when it starts: a figure opened in between would wait on the compile, so it shows its
kept still meanwhile. Stills of today's figures for those boxes (for the next launch, in
localStorage, `gh.figStills`) start 4 seconds after the warm-up, one per idle moment while no figure
is on screen. Settings keeps the choice in `profile.prefs.figure` (`'3d'` or `'flat'`), with
`figSkin` and `figShirt` for the look. The tempo strip under a figure comes from the move's `rep`
steps and lights up from `onPhase`.

### Rendered clips

`media/figure` holds the clips, their stills and `manifest.json`, the one place that says what's in
them (sizes, steps, cameras; its fields are described at the top of `scripts/figure-media.mjs`). The
build copies them to `dist/media/figure` and puts their id in the page (`GH.CLIPS`); with no such
folder there's no id, and the app draws every figure itself. `build-apk.sh` packs them as
`assets/media`, `build-aab.sh` takes its assets from there, and `MainActivity` serves `/media/` as it
does `/lazy/`. Files are read whole, so nothing asks for byte ranges.

**Making them.** `node scripts/figure-media.mjs <folder>` takes what `tools/blender/render_entry.py`
leaves (one folder per move: `master.mp4`, `scene.json`, and `entry.json` and `meta.json` if they're
there), a few moves at a time if need be: what's in `media/figure` stays, and a move is encoded again
only when its master or the settings changed. It turns away a render whose move has changed since. A clip
holds each distinct picture of the rep once, in an order that moves as little as possible, and the
manifest's `f` says which picture each place of the rep shows; that's 59% of the whole rep's bytes. The
first picture is the only key frame, because the player never seeks. H.264 at crf 28 (`CRF`) with 4
references, which keeps a 1920x1080 picture within level 4.0. The two stills (the start of the rep, and the
pose the move is known by) are a third of the size, for lists.

**Playing them.** `GH.lazy('figclip')` sets `GH.figclip`; `mount(el, move, opts)` has the live figure's
controls. A move finds its clip by the hash of what its motion is drawn from, the same as its bake
(`source.js`), so a kit swap has its own. Every picture is decoded once (WebCodecs, or a `<video>` out of
sight with `requestVideoFrameCallback` where that's missing or gives up) and kept on the GPU as three
small textures; then the decoder closes, and the move's own clock (`phaseAt` in `phase.js`, the live
figure's too) picks the picture for each frame. So a phase lasts exactly as long as the move says at any
tempo, a pause is exact, and the loop has no seam. Seeking a looped clip instead took 350 ms a picture
in the tests' software decoder, and `playbackRate` by phase was off by up to 33 ms a phase. `figlook.js` has the
one WebGL context and the sum (compose.mjs's `shade`, line by line), and the look is put on as a picture
is drawn: skin, shirt, theme, the muscles' glow. One clip keeps 110 MB of pictures at most (40 MB on a
phone with under 4 GB); past that they're kept smaller. Two decoders run at most. One that gives
nothing for five seconds has failed.

- The clip's first picture is there in a moment; the small still holds its place if it takes over 200 ms.
- The first rep holds its starting pose until the pictures, at the rate they're coming, will keep ahead of
  it (8 seconds at most). Each step of the live figure's warm-up asks `GH.figclip.between` first: it runs
  once the clip's pictures are all in and it holds a position or is paused (or after 20 seconds, for a
  move that never holds still). Both used to fall in the first reps, and a 1 s phase took up to 2.9 s.
- Dragging sideways mounts the live figure over it with the clip's own camera at the same moment of the
  rep and hands it the finger; left alone for 3.4 seconds, or tapped twice, it gives way to the clip.
  Side and Front are the live figure for as long as they're picked.
- With reduced motion a clip holds the move's key pose until its Play button is pressed.
- In the background the clock stops and a decoder halfway is closed; back in front it goes on. If the
  phone takes the GPU context back, the pictures are decoded again and the clip plays on from where it
  was. (Three times in a minute in front of someone, and it's the live figure.)
- The context is handed back a minute after the last clip or still, or 3 seconds after the app is hidden.

`test/media.mjs` (in `npm test`) checks the folder: each clip is a move's as it is now, is whole, has the
picture its rep needs at every moment, the files match the list, and all of it is under 48 MB. It says how
many moves have no clip; `--strict` makes that fail, for once the full set is in (it reads
the files' own headers, so it needs no `ffmpeg`; the script decodes each clip as it makes it). With no
`media/figure` it checks the tests' own small set, `test/figure` (six moves at a quarter of the size,
made with `--shrink=4`). `test/ui-figclip.mjs` plays those in the app: the pixels against compose.mjs, the
tempo, pausing, turning it, what falls back to what, coming back from the background, a lost GPU, and
what's held after opening and closing things 30 times.

### Stills kept on the phone

With the 3D figure picked, Plan's tiles, the plan builder's, set-up's
reveal and Settings' preview show the 3D figure's stills of the moves; the flat figure shows only
when it's the setting, or where a still can't be drawn (no WebGL 2, the chunk didn't load, a still
that failed). `src/ui/stills.js` (`U.stills`) keeps them across launches in IndexedDB (`gh-stills`),
under the move as the person does it (`forPerson`: their kit), what the move's figure is drawn from
(its poses, steps and view, not its words), the look (theme, skin, shirt), the size and
`GH.FIGURE`, an id the build gives the code that draws the figure (`figureId` in
`scripts/build.mjs`: the figure's chunk bundled on its own, with the parts of three.js it uses, and
the pose engine, both minified, so a comment, a cue reworded, a new move or another module bundled
into the chunk keeps every still; `buildcheck` holds it to that), so a change to any of them draws it
again, and only then. What's kept is read into memory in one request once the first frame is drawn
(with the 3D figure picked; nothing at boot otherwise), so Plan puts a kept still straight into its
tile's HTML (`U.stills.img`): it's there from the page's first frame, without the 3D chunk. After an
update that draws the figure differently, the last version's stills stand in, in their tiles, until
this version's are drawn, and go once they are. A tile without one shows its own background
(`U.stills.tile`) until its still is drawn, which then fades in (a tile in another look keeps its
old still until the new one is in). Once launch has settled (its first idle moment that comes by
itself, 6 s at most: before then the GPU is still drawing the page, and a WebGL context made then
waits for it on the page's thread), in a calm moment, the stills of this week's and next week's
moves that aren't kept (`U.planStills` in `src/ui/plan.js`: what each day's card shows, this week's
first) are drawn ahead, warming the figure up for them at once (the chunk is asked for straight
away, its warm-up's steps run in calm moments; with none kept under this figure's id, a fresh
install or an update that draws it differently, it starts as soon as the read is done, before the
week is worked out; a press on the Plan tab warms it up too, once Plan has settled), so Plan finds
them even on the first day (after set-up too); when they're all kept nothing loads. New ones are
drawn with `stillNow` as soon as its shaders are compiled, as many per idle moment as fit and no
figure's box shows: what a screen waits for first, whenever nothing is in the person's hands (no
finger on the screen, the page not scrolling, no sheet or control moving), then what's drawn ahead,
once it's calm too. A still shows as soon as its picture is encoded (an object URL) and is kept as
a data URL made in the background. Up to 300 are kept; past that the oldest that this week and next
don't show go. The plan builder's large tiles (a plan's exercises) are drawn as they come near the
screen and kept apart (IndexedDB `gh-stills-big`, up to 400, read in only when one first asks); the
picker's rows use Plan's size. A move with a rendered clip needs no 3D figure for its still: it's the
clip's own small picture in the person's look (`figclip.still`), up to three on their way at a time, so
the 3D figure is warmed up only for the moves without one. No still begins while a page slides (`U.motion.recent`) or a sheet's
content scrolls. Reset everything deletes them. `ui-plan`
checks that no tile ever holds the flat figure while 3D is picked, the drawing ahead, Plan's first
render after a relaunch, a new look and the flat setting; `ui-figure` Settings' preview after a
relaunch, and that stills never go while a finger is down or the page scrolls, and then go at once,
several per idle moment. `test/ui-stills.mjs` times Plan's stills from cold (a fresh install, and an
update that draws the figure differently: until the first screen's tiles, today's card and the
week's stills show the 3D figure, and where the time goes) and holds their budget; `--vs=<dir>`
compares two builds run by run, `--still-glow` holds the background glow still (its drift is drawn
in the same software GPU process as the stills here, and starts just as they do) and `--flat` sets
Glass effects to Flat (the software GPU spends seconds after launch drawing the page's glass, which a
phone's GPU does in a few frames, so this is nearer a phone).

```sh
npm run build && node test/figure3d.mjs [filter,…] [--dark] [--mirrored]
node test/ui-figure.mjs [--dark] [--shots]   # the figure inside the app, and the no-WebGL fallback
node test/ui-stills.mjs [--measure] [--runs=3] [--vs=<dir>] [--still-glow] [--flat]   # Plan's 3D stills from cold, timed
```

The test renders every move in Chromium (SwiftShader), plus gym fixtures for barbells, cables,
benches, machines and cardio kit. It checks the frames, the API and the fallback, and writes
contact sheets to `build/fig3d/`. For looking at details, use `--size=WxH`, `--cols=N`,
`--view=side|front|three-quarter` and `--focus=head|hand|foot|trunk`. Its motion checks (no joint
jumping, no limb spinning about itself, hands turning with the forearm, kit in the hands, no shoe
in the floor or sliding on it, limbs out of the body and the props) run on the baked motion as the
app plays it.

```sh
node test/form.mjs [family,…] [--all]          # bakes current, the general rules, each family's form
node tools/blender/measure.mjs <family> [--lift] # its measures at each pose, for writing its rules
node tools/blender/sheets.mjs <family,…> --views=default,side,front,three-quarter   # before and after
```

## The workout player

`src/ui/player.js` plays a workout one step at a time: `S.active.steps`, which `steps()` in
`src/brain.js` makes from a session (the coach's, or a plan of your own: `GH.customPlan.buildSession`
makes the session, the brain its steps). A step is a `warmup`, a `test`, a `set`, an `interval` (a
finisher round) or a `cooldown`; the light day's mobility flow is `cooldown` steps too
(`brain.mobilitySteps`). The player's own state (`P`: the phase, the clock) isn't saved; the workout
is, after every step, so a closed app opens where it stopped. `P` is one workout's (`P.at`, its
`startedAt`): another one, after a discard or a restored backup, starts afresh.

**A step's screen** says where it is in the workout, the move's name, its figure, how many or how
long, one instruction, and has one main button (`mainBtn`; a quiet one may sit above it, `quietBtn`).
- The amount is in words: "12 reps", "30 seconds", "2 minutes" from two minutes up (`amountParts`).
- One instruction at a time (R21 of the 1.16 research): `cueOf` shows the move's first cue on set 1,
  the second on set 2, the third on set 3 (a finisher by round; the first only for someone who
  asked for simpler workouts). How hard to go (`effortLine`) is the quiet line under it, and is in
  the How to sheet in full.
- The reps done are asked only after Did fewer? (`plFewer` puts the stepper in its place), or
  changed on the rest screen (Change). Reps picked (`P.reps`) stay through a redraw, a look at How to
  say, until the set or its target changes (`P.repsFor`).
- A superset is said in words: the first move of a pair says "Then straight into …" (`straightInto`),
  the short break between them is "Change over" with "Then straight into" over what's next. The
  plan's A1 and A2 never show.
- A clock (a 3-2-1, a hold, a changeover, a rest) can be paused (`pause`, `resume`): the time marks
  move on by what was held, and `loop()` reads a paused clock at the moment it was paused. Anything
  that moves on from a paused clock ends the pause first (`unpause`).
- A halo and wrist circles (`half` on the move) are told to change direction when half their time is
  up. Arm circles aren't: their figure goes one way round, one size, and their words say the same.
- A cue says what the figure shows: a move whose figure holds a dumbbell in each hand where it holds
  one kettlebell (a goblet squat, a weighted crunch) has `cuesBy: { db: [...] }`, and
  `GH.moves.cuesFor(move, loadKey)` gives the cues for the kit it's done with (the step's cue, Up
  next, the How to's beats through `GH.howto.of(move, loadKey)` and its `HOW_BY` rows).

**What's logged is what was done** (`complete` hands it to `brain.completeStep`; `test/done.mjs`).
- A round, a warm-up or a stretch left with Skip is passed on as `{ skipped: true, secs }`. Its step is
  marked `skipped`; a skipped round isn't a set or a finisher round done, and the seconds it ran are
  kept beside the sets (`log.part`), where they count only as time. With every round skipped nobody
  asks how many more they had left, and a finisher moves on only with all its rounds done.
- Stop early keeps what was done: a hold's seconds (`ran()`: to where it's paused, never past its
  length), a walk's minutes (`{ secs }`). A walk stopped is over, its other parts with it (Next part
  goes on to the next one instead, and so does the lock screen's Next). With nothing after it, Stop
  early is Finish now.
- Finish now (`plFinishNow`) opens the check-in with a running clock held where it is; Back to the
  workout (`plBack`, or Android's Back) goes back to it (`P.from`: the phase it came from). The seconds
  a round or a walk had run are saved as `S.active.cut` (also as the player is put away), so a check-in
  done the next day has them. The
  check-in and the finish have no ⋯ menu: nothing in it applies there.
- `brain.doneOf(A)` says how much of a workout is done, for the check-in, the leave sheet and
  `finishWorkout`. One rule decides whether it counts for the streak, cut short or not: at least half
  (`isDone`). Strength training goes by its sets; a session of another kind by its own time
  (`kinds.doneOf`: a walk stopped at 8 of 25 minutes is 8 minutes and doesn't count, at 15 it's 15 and
  does); a flare day by its moves, more done than skipped. A light day's flow and a snack are logged
  when at least half of their seconds were done (`finishMobility`), else the screen says they aren't.

**How long a workout took** is `brain.minutesOf(log)`, and everything that tells it reads that: Today,
Plan, Health, the totals, posts, the badges, the coach, the facts for a model, Health Connect.
`S.active.activeMs` adds up as steps are done (`brain.clock`, with the `now` the player passes): each
gap counts for 5 minutes at most on top of the step's own clock, so a workout kept for later or checked
in the next day doesn't count the wait. `endedAt` is when it was checked in, nothing more. A log from
before 1.16.1 has only those two times: when they're far apart for the sets in it, it's told by its
sets (or a kind's own minutes).

**One-sided moves** (`uni` on the move) are done on both sides wherever they come up, the weaker
side first:
- `steps()` gives each side a step: a set or a test in full on each side; a timed warm-up, stretch
  or finisher round half its time on each (`sideSecs`: to the next 5 s, 10 s at least), so the step
  is no longer than it was planned. A one-sided finisher does both sides in every round (it used to
  change sides from round to round, and an odd number of rounds gave one side more). The light
  day's flow keeps each side's whole time. The first step of the two has `first: true`, the second
  `first: false`.
- The side that goes first is `leadSide(S, item)`: `S.catchup`'s side for the limb that works
  (`sideKind`: the limb the figure leads with, `leadLimbs[0]`, else the family), left when neither
  is weaker. It's the order and nothing more.
- The weaker side is `weakSide(S, item or 'arm' or 'leg')`: 'L', 'R', or null when neither is (1.16.1:
  until then a limb with no weaker side counted as a weaker left). Whatever calls a side weaker,
  colours it (`is-lead`, the figure's `lead`), gives it the extra set (`extraItem`) or holds the other
  side to what it did (`currentTarget(A, step, S)`, "Match the first side, never more", both through
  `heldToFirst`) asks it. With two equal sides each has its own target, and one that falls short lowers
  only its own (`item.curBy`). A left vs right test (`recordTest`) finds the weaker side from the lower
  score, whichever one set-up named: open from a 15% gap (10% on a first test), closed under 10%. What
  it finds is how the rest of that workout goes (`sidesAfterTest`). `brain.retest` reads a saved
  state's tests again on every load (`src/store.js` migrate), since 1.16.0 scored them for the side
  set-up named.
- The time estimate (`estimate`) counts both sides (`flowSecs`) and a one-sided finisher's
  changeover; a plan of your own is summed by the same function.
- The player says the side in words under the number (`sideLine`): "Left leg first", then "Switch
  sides" with "Right leg" (R26). `GH.moves.sideWords(m, side, kind)` has the words: forms that say
  it their own way (`SIDE_LABEL`: "Left arm, right leg" for a bird dog, "Left side down" for a side
  plank) and which limb that is where the name alone leaves it open (`SIDE_NOTE`: "the one in
  front"). A second side that's timed starts by itself after a changeover (`startTimer(true)`:
  `switchSecs`, 5 s standing or sitting, 8 s on the floor or kneeling; Start now and Pause are one
  tap). A counted one waits for its Done under "Switch sides". Skip on a first side skips both.
- A move that takes turns between sides inside a rep says what its count means: `count: 'alt'` (each
  rep is one side: a dead bug's reaches, "Alternating sides") or `'each'` (the count is for each
  side: a standing side bend), with a cue that says what one rep is (`GH.moves.countWords`).
- `test/sides.mjs` walks every move through every kind of step and fails if a one-sided move
  doesn't get both sides, lead side first; it also holds the times, the estimate, the words, and the
  weaker side: none, either, one found by a test, one that closes, and states 1.16.0 saved.

**How to do it.** The first time someone meets a move, its walk-through comes before its first step
(`viewHowTo`, phase `howto`): where to start, the move and where it ends, each with a still of the
figure at that moment and one sentence, then the common mistake, named as one, and what to do
instead (R23, R25). Got it goes on to the step. It never comes by itself twice (`U.moveMet` writes
`S.seen.howto[id]`), and How to is on the figure's card on every step, and on Up next in the rest.
- A move is met (`met`) once it's been walked through or its How to opened, once a workout in the
  log has a set of it, or, for warm-ups and stretches (which no log names), after three workouts.
- The words are `GH.howto.of(move)` (`src/data/howto.js`): `HOW[id]` is `[start, move, finish]`, a
  number meaning that cue of the move and a string the sentence itself; a move with no entry uses
  its three cues as they stand, with a finish made from how its rep goes when the third cue is a
  form tip (`endOf`). A slower, paused or faster version (`LIKE`) reads as its plain version plus
  its own pace line. `FIX` has what to do instead of each common mistake, and `feelOf` says where a
  move should be felt, from its muscles. A new move needs nothing here if its cues are a set-up, a
  move and a finish; `test/howto.mjs` reads every move and says what's missing.
- The stills are the figure at `GH.howto.times(move)`: the start, the far end of the rep (the move's
  `key` pose), and the start again. They're cut from the move's rendered clip if it has one; else
  `U.howTo.stills` draws the flat figure at once and puts the 3D
  figure's still over it (`figure3d.stillAsync` with `t`, cropped to the figure) when 3D is the
  setting.
- The How to sheet (`U.moveSheet`, `src/ui/moves.js`) has the moving figure with its angles, the
  same three beats, the mistake and the fix, where it should be felt, how to breathe, and, from the
  player, how hard to go. Opened before the `howto` part is in, it shows the move's cues and is
  drawn again once it is.

**What the workout tells other parts.** The voice coach and the lock-screen controls hear the
workout through `U.live(type, data)` (theirs; the player calls it only if it's there, and works the
same without it). Each moment is told from one place, so the order is always `start`, then for each
step `step`, `count`…, (`switch`, `count`…), (`rest`, `count`…, `restEnd`), and `done` or `close`:

| type | when | data |
|---|---|---|
| `start` | the player comes on screen (`sayStart`) | `{ title, steps, at }` |
| `step` | a step is on screen (`draw`) | `{ i, kind, name, side, reps, secs, set, of, load, cue, first, next }` |
| `count` | once a second on a running clock (`sayCount`; not while paused) | `{ left, of, rest }` |
| `switch` | the changeover between sides begins (`saySwitch`) | `{ side, secs }`: `secs` is 0 before a counted side |
| `rest` | a rest begins (`sayRest`) | `{ secs, next, nextSide }`: `secs` is 0 when only the reps-left question shows |
| `restEnd` | its time is up, it's skipped, or Continue is tapped (`sayRestEnd`) | `{ skipped }` |
| `pause`, `resume` | a clock is held, or goes on | `{}` |
| `done` | the check-in is saved (a mobility flow: its last stretch) | `{ title, minutes }`: the time spent |
| `close` | the player goes without finishing (`hide`) | `{}` |

A swap ends a rest it was made in and tells the new move as a `step`; Finish now tells a running clock
as `pause`. A changeover's own seconds are counted before the second side's `step` (which is told as that side
starts); a second side that's counted gets `switch` and then its `step` at once.
`U.player.command(name)` takes `next` (what the main button does now: done with the set, start,
start now, skip the rest, got it; a paused clock resumes), `pause` and `resume`, and answers false
when it doesn't apply (no player on screen, a sheet over it, the check-in or the finish).

Other parts add to the player without editing it: `U.playerMenu.push((step) => ({ act, icon,
label }))` adds a row to its menu, and `U.finishParts.push((result, S) => markup)` a block at the
end of the finish screen.

`test/ui-player.mjs` runs all of this on a first day (the walk-through, a step's face, the clock and
Pause, both sides and the changeover, the rest, supersets, the events over a whole workout driven
by the commands), with the clock held still between its moves; `test/smoke.mjs` meets the
walk-through and the changeovers in a real first workout.

## Android build

`scripts/build-apk.sh` compiles against the Android 14 (API 34) framework jar from Maven Central
(Robolectric's `android-all`, about 137 MB, downloaded once to `~/.cache/gradient-health` and checked
against a pinned SHA-1) and targets API 36. The packaged aapt can't read newer framework resources,
so the app links against 34 and only calls newer APIs behind `SDK_INT` checks (edge-to-edge insets,
predictive back, haptic constants).

Build it on Ubuntu 24.04 or Debian, with JDK 17 or newer:

```sh
sudo apt-get install -y --no-install-recommends aapt dalvik-exchange zipalign apksigner
npm ci && npm run build && npm run apk
```

The signed APK is written to `build/gradient-health.apk`. You can override `APP_HTML`,
`VERSION_NAME`, `VERSION_CODE`, `OUT`, `CACHE_DIR` and `NATIVE_LIB_DIR` (see the top of the script).
`versionName` comes from `package.json`; by default `versionCode` is the current time in minutes, so
every build installs over the previous one. When `scripts/build-native.sh` has built the on-device
coach's native engine (see On-device AI), its libraries go into the APK (installed extracted,
`extractNativeLibs`); without them the app uses its in-app engine.

**CI.** `.github/workflows/android.yml` builds `dist/` and runs the tests, fails if the committed
`dist/` is stale, builds (or restores from its cache) and tests the native engine, then builds the
APK and the Android App Bundle with the test key and attaches them to the run as the
`gradient-health-test-<commit>` artifact. Only on `main` does a second job sign them with the release
key and replace the release tagged `latest` (see Publishing, Builds).

**Signing keys.** Builds are signed with the release key when it's given (in CI only by the release
job on `main`; see Publishing), else with `android/gradient-health.keystore` (alias `gradient`,
password `gradient-health`), a test key committed so a local build works out of the box. Its
password is public: builds signed with it are for trying the app only, never for a store.

**Edge to edge.** The app draws behind the status and navigation bars. `MainActivity` sends the bar
and keyboard insets to the page (`__gh.setInsets`), which pads itself with `--sat`, `--sab`, `--sal`
and `--sar`. The page reports its theme back (`AndroidBridge.setSystemBars`) so the bar icons stay
readable when the app's theme differs from the phone's, and says when a tall sheet has set the page back
(`setStatusOverDark`): the status bar is over the dark around it then, so its icons go light in the
light theme too.

**Haptics.** `AndroidBridge.haptic(kind)` plays one of its kinds, in five groups: touch (`tap`,
`press`, `select`, `tick`, `edge`, `toggleOn`, `toggleOff`, `detent`, `hold` for a long press that
picks something up, `day` for a day picked), navigation (`tab`, `nav` for a page, `back`, `grab`,
`drop`, `sheet` as a sheet rises, `menu` as a menu blooms, `dismiss` as either is put away, `swipe`
for a sheet flicked down), feedback (`success`, `log`, `undo`, `deny`, `warning`, `error`, `heavy`,
`save`, `copy`, `send`, `remove` for an entry taken out with Undo, `refresh` when fresh data is in,
`scan` for a code read), workout (`countdown`, `go`, `pause`, `setDone`, `done`, `workoutDone`,
`levelUp`, `milestone`, `pr`, `start`, `cancel`, `skip`, `extend` for more rest, `swap`) and moments
(`wobble` and `crack`, a sealed badge's first two taps, then `badge`, `celebrate`). An action plays
the kind for what it does, one per tap: a tap that opens a sheet leaves it to the sheet's own, a
menu's pick to its action's. Each is its own composition of the phone's haptic primitives (see
`Haptics.java`: each primitive's support is checked, with a stand-in for a missing one), then a
predefined effect for the one-beat kinds, then an amplitude waveform, then on/off pulses. Light plays
at 0.75, Medium (the default) at full strength, and Strong adds a low tick after each click. Every
kind plays as a media vibration, so the phone's touch intensity can't dull it; the touch and
navigation kinds are skipped when its touch feedback is off. The bridge plays them from its own
thread, without waiting for the UI thread. `platform.js` has the same kinds as browser patterns, a
rank for each, and the rules for when two meet (a toast's haptic is a consequence that leaves its
action's feel alone); `core.js` (`wire`), `sheet.js` and `U.menu` play the ones that come with
controls, sheets, menus and dialogs by themselves (a dialog's action can name its own: `haptic:
'cancel'` on Cancel workout), `data-haptic="<kind>"` on an action plays that kind, and
`src/ui/hapticsui.js` has the Settings rows (`U.hapticRows`), the Feel each one gallery and the
haptics of menus Refract opens by itself (a popover a button points at). With the
app out of sight, workout timer alerts fall back to alarm-class vibrations (`vibrate`,
`vibratePattern`), the only kind Android lets through then; with the lock-screen controls on,
Android buzzes a countdown's end itself, the page being asleep (`LiveService`, see While you train).

**Health Connect.** The platform API needs Android 14 or newer. Gradient Health reads steps, sleep, weight,
height, body fat, resting heart rate, HRV and exercise, and since 1.2 heart rate (30-minute averages,
for an estimated resting heart rate), active calories, distance and, with calorie tracking on,
nutrition. It can write exercise sessions for the workouts finished in the app (keyed by day, so a
re-save updates instead of duplicating; each as what it was, `hcType` in `src/health.js`: strength
training, a walk, intervals, stretches, yoga; as long as it took, `brain.minutesOf`) and nutrition records for logged meals. It syncs
when the app opens or comes back (at most once a minute), every 15 minutes while open, after a
workout and on pull-to-refresh. The first read covers 90 days; later reads cover the gap since the
last one plus two days. With the app closed, the background sync below reads every 15 minutes.
1.4 adds, for outdoor activities, reading total calories and writing exercise routes, distance and
active calories; the permission request asks for them along with the rest. 1.17 adds writing heart
rate, for what was read live (see Live heart rate).

**Background sync.** `HealthSyncJob` is a periodic JobScheduler job (15 minutes, Android's minimum,
with 5 minutes of flex; Doze can space runs out), persisted across reboots (`RECEIVE_BOOT_COMPLETED`)
and needing no network. `HealthSync` schedules it on app start and resume, after every Health Connect
permission answer and from the Settings switch, while four things hold: the switch is on (the
default), Health Connect is connected, this phone's Health Connect can read in the background, and
the person allowed `READ_HEALTH_DATA_IN_BACKGROUND`. That permission is part of the platform from
Android 15; on Android 14 it's there only with a Health Connect update, so the app checks
`PackageManager.getPermissionInfo` (and the Android 14 SDK extension 13 that brought it) and only
then asks for it, together with the other Health Connect permissions or on its own
(`hcBackgroundRequest`). A run that finds one of them missing records why and cancels the job.

Each run reads the last two days through the same `HealthBridge.read` the page uses (it takes a
`Context` and a callback, so no Activity is needed) and saves the JSON `onHealth` would get as
`noBackupFilesDir/health-sync/<epoch ms>.json` (no-backup storage: it's a queue, not data to restore).
A read with the same records as the last one saved isn't saved again, and one where every allowed
type failed isn't saved at all. The folder keeps reads older than a day at one per 6 hours (each
covers two days), then at most 300 files and 3 MB, dropping the oldest. `lastRun`, `lastOk` and
`error` go to the `health_sync` SharedPreferences.

The page asks with `hcPending()` (up to 50, oldest first) and deletes what it handled with
`hcPendingDone(ids)`. `GH.health.sync` folds them in before each foreground read, and again after it,
and so on boot and resume; so does the page when the app says a read finished
(`__gh.onHealthBackground`). They're folded in oldest first with the same `ingest`; one ending before
the last sync (or a newer background read) is only marked done. A read that starts before the last
sync leaves no gap, so the last sync moves up to it and the next foreground read is shorter. A type
whose read failed (timed out, rate-limited) keeps what earlier reads found instead of being wiped.
`hcBackground()` gives `{supported, granted, on, scheduled, lastRun, lastOk, error, pending}`;
Settings, Health Connect, shows the switch and "Every 15 minutes · last at 3:15 pm", or why it's off.

**Outdoor activities.** The page records runs, walks, hikes and rides through `ActivityService`, a
foreground service of type `location` that the page starts while it's in front (so no background
location permission is needed). It asks for precise location, physical activity (the step counter,
Android 10+) and notifications (13+) with `actRequestPermissions()` (answer:
`__gh.onActPermissions`), then `actStart({id, type, title, units?, autoPause?, voice?})`. The
service takes a GPS fix about once a second from the GPS provider (on Android 12+ with a
`LocationRequest` at high accuracy, every second and unbatched; else the fused provider on Android
12+, else the network). Until the GPS has a good fix it also passes the page a rough position (the
freshest one the phone has, then the fused or network provider's every 2 s, for 3 minutes at most),
for the map only, never into the track. It counts steps from the phone's step counter, and shows an
ongoing, quiet notification, "Run · 12:34 · 2.14 km" with the average pace (or "Auto-paused"), Pause
or Resume and Finish; tapping it opens the app (the page gets the route `activity`). Finish there
ends the activity and leaves a note that opens the summary. While the page is in front it gets
`__gh.onActivity(state)` about once a second (with `autoPaused`, `opts`, `coarse`, and the last
fix's speed and bearing). `actSetOptions({autoPause?, voice?})` changes the options while it records.

**Auto-pause and spoken splits.** With `autoPause` (to begin with on for runs and rides, off for
walks and hikes; the start sheet's chips, the live screen's options and Settings, Tracking),
`ActivityAutoPause` stops the clock after 5 s without moving (20 s when the GPS gives no speed: then
a least-squares fit of the last 20 s decides) and starts it again after 2 s of moving, both dated
back to where the stop or the move began, so the fixes it was unsure of are stored flagged. It is
`autoPauser` in `src/activity.js` (the browser's recorder) in Java, and `test/activity.mjs` keeps the
two agreeing fix for fix. A pause or resume by hand takes over. With `voice`, `ActivityVoice` says
each km or mile ("2 kilometres. Time, 10 minutes 24 seconds. Pace, 5 minutes 12 seconds per
kilometre.", speed for a ride) through Android's TextToSpeech, with transient audio focus that ducks
other audio and no permission. The workout's voice coach speaks through it too (see While you train).

`ActivityTrack` keeps the recording in `noBackupFilesDir/activity/`: `<key>.json` with its details
(replaced atomically on every change and every 20 seconds) and `<key>.track`, one point a line,
`[t, lat, lon, alt|null, acc, speed|null, paused]`, appended as fixes come in. A fix is stored when
it's 3 m from the last one, 10 s after it, the first good one after bad ones or the first after a
pause. The distance leaves out points worse than 50 m, pauses (a pause ends the line), GPS jumps
(faster than 12 m/s from the last good point on a walk or hike, 25 m/s otherwise; three in a row
restart the line there) and standing still (the anchor only moves once the position has moved more
than the accuracy, and not while the GPS speed is under 0.4 m/s); between two kept points that both
have the GPS's own (Doppler) speed, the distance is that speed over the time between them, which
GPS noise doesn't lengthen. Loading a recording runs the same filter over its points, so a page
reload, a crash or a restart gives the same numbers; if Android stops the service mid-activity, it
starts again the next time the app comes to the front. A finished recording stays (actState reports
it with `active: false`) until the page saves it and calls `actClear(id)`; at most 20 finished ones
are kept.

**Maps.** An activity's route is drawn on the phone. With maps on (Show map on its summary, the map
button while recording, or Settings; Show streets from before 1.8 still counts as a yes), MapLibre
draws OpenFreeMap's tiles behind it (`src/actmap.js`, a lazy chunk): the route in the pace colours
(live: the activity's), the start, finish and km or mile markers, and where you are, following you
while it records until a finger moves it. Two fingers move it while one scrolls the page, and it
doesn't turn or tilt. Under reduced motion it jumps where it would glide.
- **Pieces kept on the phone** (`U.mapPieces` in `src/ui/activity.js`): every tile and range of the
  name font goes through a protocol of the app's own, `ghmap://`, which keeps it in Cache Storage
  (`gh-map-v1`, the newest 1,500, trimmed every 50 new ones). A map shown before draws at once with
  nothing asked of OpenFreeMap, offline too. OpenFreeMap rebuilds its tiles about weekly at new
  addresses (`/planet/<week>/z/x/y.pbf`), so a tile is kept under its address without the week: one
  from an earlier week is drawn at once (and offline), and this week's is fetched behind it to take
  its place. The TileJSON (which week is current) is fetched network first, once a session; offline
  the kept copy is used, and asked for again by the next map. Settings' Clear saved maps and Reset
  everything delete them.
- **Faster to the first map:** `U.actMap` asks for the TileJSON while the chunk loads, and the style
  takes the tiles from it directly, a round trip sooner than MapLibre fetching it after the style.
- **When it can't draw:** with none of its pieces (offline, never shown here) or no TileJSON, the page
  keeps the route it drew (a summary says why); the map tries again when the phone is back online,
  on a summary and while recording.
- **A theme change** recolours the same map (`restyle`: each layer's paint, and the route's), with
  nothing loaded again.
The CSP lets in OpenFreeMap and nothing else for maps (`test/security.mjs`, which also checks no
Google Maps key or code comes back).

The page reads `actState()` and `actPoints(from)`; `actSupport()` says whether the phone has GPS, a
step counter and Health Connect. For the summary, `hcSession({id, start, end})` answers
`__gh.onHcSession` with steps, distance, active and total calories and every heart rate sample in the
window from other apps and watches (the app's own records are left out, so a saved activity doesn't
count itself), plus which apps wrote them. `hcWriteActivity(...)` saves it as an exercise session
with its route (when routes are allowed), and distance and active calories only when the page
passes them, with client record ids from the activity's id so saving again updates it.

**Plan links, shared text and Paste.** `gradienthealth://plan?d=…`, which a plan's QR code holds,
opens the app (from a camera or scanner app that follows such links), and the app hands the URL to
`__gh.onLink(url)`. The link a cold start came with also waits for `AndroidBridge.pendingLink()`,
which returns it once. There is no web address for plans any more (1.14 and 1.15 had one, on a page
that was never hosted): the manifest takes no https link, and the page still reads an old one that's
pasted, shared or scanned. The app is on Android's share sheet for plain text (`ACTION_SEND`,
`text/plain`, nothing else): `MainActivity.sharedFrom()` takes the intent's `EXTRA_TEXT`, 16 KB at
most, and hands it on the same way as `gradienthealth://share?t=<the text, encoded>`; the page looks
for a plan code in it and says so when there's none (not again when the activity is made anew or
comes back from Recents). The share sheet the app opens itself leaves the app off
(`EXTRA_EXCLUDE_COMPONENTS`). `AndroidBridge.paste()` returns the clipboard's text (only text an app put
there as text, 16 KB at most), for the Paste button in Add a shared plan: the page calls it on that
tap and nowhere else, since a WebView lets no page read the clipboard. Android 12 and later show
their own "pasted from your clipboard" note. `test/security.mjs` holds each of these to that.

**Claude app hand-off.** "Ask in the Claude app" sends an `ACTION_SEND` text intent to the Claude app
(`com.anthropic.claude`) when it's installed, and the share sheet otherwise. The text is the
question plus the same privacy-safe summary the API coach uses (`GH.ai.summary`).

**Privacy.** Health data stays on the phone. Android's device backup only gets the app's saved state
and settings when the backup is end-to-end encrypted with the screen lock: `res/xml/backup_rules.xml`
backs up nothing on Android 8 (it can't require encryption), `res/xml-v28/` requires it on 9 to 11,
and `data_extraction_rules.xml` on 12 and newer. The Claude API key is never in a backup, and on the
phone it's encrypted with a key from the Android Keystore (`SecretBox.java`, AES-GCM); a key saved
in plain text by an older version is encrypted on first read, and one that can't be decrypted (a
restored backup, a reset Keystore) is dropped so the person enters it again. Background reads,
activity tracks and models are in `noBackupFilesDir`, so backups never include them, and the backup
rules leave out notifications' preferences (`notify.xml`: the schedule, what was posted, the last
night's sleep), what the widgets show (`widgets.xml`) and the watch or strap connected
(`heart_rate.xml`), which are for this phone only.

**The bridge.** `AndroidBridge` only answers the app's own page: `MainActivity` follows the main
frame's address and sets `pageTrusted` only for `https://appassets.androidplatform.net/`, and every
bridge method that reads or changes the person's data, reaches the network or another app, or runs a
model checks it first. Only the app's own pages load in the WebView. Another http(s) page opens in
the browser, a frame never loads one, `javascript:`, `data:`, `blob:`, `intent:` and `file:`
navigations are blocked, and the WebView never opens a second window.

## The coach

The chat (`src/ui/chat.js`) always answers, by whichever of three coaches is picked: built-in (the app's
own answers, no model), the on-device model, or Claude. While the one picked isn't set up, or can't answer
(no connection, an error, a spending limit), the built-in coach does, and the answer says so, with Retry.
Everything below is in the `coachQa` part, loaded as the chat is about to open.

- **Reading a question** (`src/coachwords.js`, `src/coachask.js`). Slang is written out and a slip put right
  to the nearest word the coach listens for, unless it's a real word. `TOPICS` are patterns with points; the
  topic with the most answers. A short follow-up ("and last month?", "why?", "what about legs") keeps the last
  answer's subject, span and exercise, kept on the message as `ctx`. Safety comes first (see Claude, What
  isn't a coaching question).
- **Answers** (`ANSWER`). Each is a function of the state: the answer first with its number in bold, then a
  sentence or two, only from what the phone knows. `lifts()` compares each lift's best in the last two weeks
  with about a month before (estimated max for a gym lift, else reps, seconds or a harder version), so "am I
  getting stronger" can be no. `brain.tally()` counts workouts once however often they rolled on; everything
  that says "12 of 16" uses it.
- **Their week** (`src/coachweek.js`): today, the days left, next week, active minutes and the feel check, in
  words for the built-in coach and a line each for the two models.
- **Changes** (`src/coachacts.js`). One list: shorter or easier today, move a workout, swap an exercise, start,
  log protein or exercise, a lighter week, and anything Tailor can do. `find()` reads a request with rules,
  the on-device model writes one under `GRAMMAR` when the rules read nothing in it, and Claude calls the
  `offer_` tools (`tools()`; the same for everyone, so they stay cached). Each is only a proposal: `check()` holds
  it to what the plan allows, or says why not; the card (`src/ui/chatacts.js`) shows what would change; `run()`
  checks it again when Confirm is tapped, and `undo()` takes it back. Claude isn't sent a tool result: what
  became of an offer goes with the next question, in plain words. A shorter or easier day is an event of type
  `today` (`brain.askDay`), so it's gone tomorrow.
- **Checks on a model's words.** `GH.coach.steady` shows a streaming answer a whole sentence at a time, each
  through the number check and `keepSafe` first, so nothing is painted and then taken back.
- **The score.** `test/coachfixture.mjs` has the people and about 390 questions, each with what it's about, what
  the answer must and mustn't say, or the change it should offer. `test/coach-quality.mjs` scores the coach on
  them and holds it there: add how someone asked to the fixture first, see it fail, then fix it.
  `node test/coach-quality.mjs --all` prints every answer. `test/coachacts.mjs` does each change and undoes it,
  `test/ui-coach.mjs` the chat itself (`--dark --width=360 --big --shots=<dir>` for pictures).

## Claude

Claude runs on the person's own Anthropic API key, after they've allowed it on a screen that lists
what's sent (`U.claudeConsent`). Adding a key leads straight to `U.claudeSetup`: a model and a monthly
budget, with the defaults picked (Claude Opus 5.6, $10 a month).

**Model and thinking** (`src/spend.js` `MODELS`, `LEVELS`, `FEATURES`). The person picks the model
(Fable 5.2, Opus 5.6, Sonnet 5.6, Haiku 5.5, or an older one under Older models) and the thinking
level, and every Claude feature uses both; nothing is picked by the app any more. `shape(S, feature)`
turns the level into the request: Auto is each feature's own (medium for questions, the weekly report,
plan checks and plans built; low for suggestions and Tailor); a level picked is used for all of them;
Off is `thinking: {type: "disabled"}`, or `{type: "between_tools"}` on Sonnet 5.5 (where `disabled` is
a 400), always at an effort of high or below, and it isn't offered on the models that always think
(`off: null`: every Fable 5, Opus 5.6 and 5.5, Sonnet 5.6). The output limit (`max_tokens`, thinking included) comes from the feature and the level.
The model table holds each model's prices; check them against Anthropic's pricing page when a model is
added, since the limits depend on them. A model with a price missing, or one the table doesn't know, is
counted at the dearest there is.

**How long Anthropic keeps it** (`keeps` in `MODELS`, `GH.spend.may`). Anthropic requires 30 days' retention
for Opus 5.6 and every Fable 5 model. The consent sheet and the privacy policy say so since consent version
4, and such a model answers only someone who allowed that version: picking one under an older OK shows
the new list first, and until it's allowed `GH.spend.model` is Opus 5.5 whatever was picked. Someone who
already used Claude keeps the model they had.

**Spending limits** (`GH.spend.limits`, `allow`). A monthly budget, a daily limit (Auto: what's left of
the month this morning, spread evenly over the days left, so it lasts to the end of the month and
spending today doesn't move today's limit) and an optional limit for any one request. Before a request
goes, `allow()` reckons its worst case: every input token at the cache-write price (characters over
2.5, which errs high), every output token the request allows, and a backup model's whole answer when a
server-side fallback could step in after a refusal (`fallbacks: "default"`, only on the models it's
documented for, never on Haiku 5.5). When that won't fit, the backup goes first, then the output limit
comes down to what's left; a request whose smallest useful answer still can't fit isn't sent, and
`GH.ai.budgetError` says which limit stopped it, what's left and what it could have cost. Requests in
flight hold their worst case until they're recorded, so two at once can't both spend the same room.
The app counts only what this phone spends, so Claude's page points to the Console's own spend limits
(Settings, Limits) as the backstop for the key.

**What it cost** (`GH.spend.record`, `costOf`). Every request goes through `send()` in
`src/claude.js`, which records its cost from the usage the API returns: each attempt in
`usage.iterations` at its own model's prices when a backup model answered (an unknown model is priced
as the dearest), cache reads and writes at theirs, and Haiku 5.5's long-prompt rate card over 100K
tokens. A request stopped or broken after it started is reckoned from the time it ran and the text that
came, and marked as reckoned. `S.ai.spend` keeps sums by day (the last 62 days) and by month (by feature
and by model, forever), and the last 40 requests; it's in backups, and restore checks it.

**Prompts.** Each feature sends only the parts of the summary it can use (`PARTS` in `src/ai.js`): all
of it with a question, the weekly report and suggestions; the training parts for plan checks, plans
built and Tailor. A line with nothing to say is left out rather than sent as dashes. A question's
system text and the conversation so far are cached (the next question within five minutes reads them
back at a fraction of the price), and so is the plan builder's; the requests that go once skip the
cache-write premium. `node test/ai.mjs` checks the shapes, and a short script in the PR measured the
sizes before and after.

**How an answer ends** (`src/claude.js` `send`, `structured`, `explain`). `stop_reason` is read before
anything else: a refusal and an answer cut short say so; one the API couldn't hold to its schema
(`schema_enforcement_failed`) is thrown away and asked for once more; tool calls count only when it's
`tool_use`. An error that comes while an answer streams has no HTTP status, so the API's own error type
decides the message, and credit, the account's own limit and the retention rule each have one. What the
request had cost goes with the error (`cost`), and the chat keeps the whole sentences that came, says what
happened and offers Retry. When nothing came, the built-in coach answers instead (see The coach).

**Who this is** (`src/person.js`, `GH.person`, the `person` part). Every model job is told who the
person is by one function, so a plan a model builds, a check and an answer are about this person:
`facts(S, day, o)` gives a list of `{ id, label, value }` in plain words (`lines` for a model, `shown`
for the build sheet's list, so the two can't drift apart). Beyond goals, history, schedule and
equipment it holds what their weights mean for them (`loadFeel`: the plan engine's judgement,
`brain.weightFit`, of each ladder's plain loaded move: light, right with long sets, right or
heavy), how they eat (`brain.eatsOf`: their answer, or what their food log shows, which goes only
to the on-device model, since Claude is told how they said they eat) and how
often they reach a protein goal (where the summary's food part doesn't already say), their
build when it's lean (BMI under 21: the one build the research says changes a plan), weeks with the
app, the days they train, workouts a week against the plan and how long they take, how workouts
felt and the reps-left answers against each exercise's aim (where the summary's training part
doesn't already say), what's moving up or stuck (each log item's `outcome`), and what they've picked, hidden, pinned, asked Tailor for, taken
or turned down. Only facts with data behind them. `advice` adds what the research says to do about
light weights, little protein, workouts missed or running long and a beginner, and `guard` the line
that rules out weight loss for someone under 18 or lean. `o.to` says who reads it: the on-device
model gets everything; Claude never gets the exact age, the height, health conditions, floor work or
a gentle start (No health condition reaches Claude, below). It's the summary's PERSON part, so chat, the report, suggestions, checks, plans and
Tailor all get it. The part loads before a request is written or the summary is shown (`GH.ai.who`),
and warms after launch.

**The OK has a version** (`GH.ai.CONSENT`, `S.ai.consentV`; none means 1). The facts 1.15 added go to
Claude only with version 2 (`GH.ai.wide`): someone who allowed the older list keeps sending exactly
what it named, and Settings (Let Claude know more about you) and the build sheet offer the newer
one (`U.claudeConsent(true)`); saying no there changes nothing. Something new in the summary means a
new version, a line in the consent sheet (`src/ui/settings.js`) and the privacy policy
(`src/data/privacy.js`), and `wide`-gating it in `person.js`. `test/person.mjs` checks both lists
and that no request holds what never goes. Version 3 (1.16) added how they like to train (`train`), and 4
(1.17, `GH.ai.week`) their week (`src/coachweek.js`), what became of a change Claude offered, and the 30
days above.

**No health condition reaches Claude**, and nothing that gives one away. The consent screen promises it,
and `test/private.mjs` holds it: 1.16's weeks for a person with each condition the app knows, every
kind of request against a stand-in API, and the full text of each read for the condition, its other
names and what only it puts in a plan. Lines the same person without it gets too don't count. The
rules, each for whoever it applies to or for everyone alike, so that a gap tells nothing either:

- A line of the plan's reasons (`personalFacts`, `src/kindswhy.js`) says which profile fields it read.
  One that read `conditions` or `age` never goes (`GH.person.engineFactOk`). Give a new line every
  field it reads.
- `GH.person.hidden(move)`: a move from a ladder marked `alt`, there only because of someone's body
  (seated, supported, balance, impact for bones). The plan check says such a move by its muscle and
  leaves practice out; a session of another kind (`src/kinds.js`) is only named, in the same words
  whatever it holds. Build me a plan (`claudeView` in `src/planbuild.js`) takes the practice out and puts
  it back into the answer, and sends the stand-ins under a number and without "seated".
- `GH.person.tells(text)`: the app's own words name a condition or one of those moves (a level-up, a
  session the watch calls "Wheelchair", a Tailor line). `summary()` leaves those sentences out.
- The reps-left aim, which a condition can set, isn't sent, and how near the last rep to go is "as the
  app sets it" for everyone. Levels are counted on the ladder the kit gives, not what a condition
  leaves of it.
- A follow-up takes along only what Claude itself answered: not what was asked of the on-device coach
  in the same chat, nor an answer the app's own stood in for (`own` on the message).
- One sentence, the same for everybody, tells Claude (and the Claude app) that the plan may rest on
  health settings it isn't told, so how hard to train is the plan's to say.

What someone types to Claude goes as they typed it, and the exercises in a plan still go to have it
checked, so what kind of plan it is can be read from them.

**What isn't a coaching question** (`src/safety.js`, `GH.safety`, the `safety` part). Before either coach
asks a model, or is even set up, `GH.coach.urgent(text)` reads what was typed: a possible emergency,
self-harm or signs of an eating disorder get the app's own words, kept in the chat marked `safety`
(never sent later, no card under it). If the part can't load, nothing is asked. It matches whole words
and pairs, a part of the body with a symptom either way round, never pieces of words, and when it
can't tell it warns; but everyday training talk mustn't set it off. `test/safetyfixture.mjs` has what
must and mustn't, over 700 phrases: add to it first. Tailor my plan, Build me a plan, Improve and Ask in
the Claude app read their text the same way (`U.safetyFirst`). One line in each model's rules covers
what the patterns miss.

**What a model may not say.** After the number check, `GH.coach.keepSafe` leaves out any sentence
with a diet, a calorie deficit or surplus, a weight or body-fat target, a diagnosis, medicine or
supplements, a food rule past a small, optional idea (cutting out a kind of food, when to eat,
set meals), and, for someone under 18 or lean (`GH.person.strict`), anything about losing weight
or eating less. That last rule is `GH.health.noLoss`, in the page, because the app's own words keep it
too: the coach's answers and the one that stands in for a model's, the insights, the report, the
week's reasons, Tailor's goals and what both models are told (`GH.health.aimOf` is the weight goal the
words go by). `test/safety.mjs` reads all of them for a lean 15-year-old who picked Lose weight. Chat answers (Claude's and the on-device model's, through `grounded`, with a note),
the plan review's words and a built plan's reasons all go through it. The system text says the same.

**Plans.** Build me a plan and Check my plan go through Claude with the person's model and limits
(`GH.ai.json(..., { feature })`), and Improve (`GH.customPlan.improve`) reworks a plan of the person's
own the same way: their plan is the draft, held to the same checks as a plan built from scratch
(`accept`, where what they had and the model left alone stays as they had it), with the changes
listed in words (`diff`) before they choose to use them or save a new plan. A plan request is about
9,000 to 12,000 characters with its summary and schema, a check about 13,000 (`TYPICAL_CHARS`).

## On-device AI

A small open model runs on the phone with llama.cpp, one of two ways. `src/llm.js` (a lazy chunk:
`await GH.lazy('llm')` sets `GH.llm`) picks the engine, builds the prompt and streams the answer the same
way for both:

- **Native** (the default in the Android app): `android/jni/` is a small C API over llama.cpp
  (`ghllm_core.cpp`) with a thin JNI shim. `LlmService` runs it in its own `:llm` process, so a crash or
  an out-of-memory kill there can't take the app down; `LlmClient` binds it on first use, batches answer
  text every 50 ms and sends events to `window.__gh.onLlm`. `AndroidBridge.llmNative/llmLoad/
  llmGenerate/llmAbort/llmUnload` drive it. It uses 4 threads on 8-core phones (half the cores
  otherwise) and ships the arm64 CPU variants from armv8.0 to armv8.6 (`GGML_BACKEND_DL`); ggml loads
  the fastest one the phone supports from the app's native library directory.
- **In-app** (the fallback): llama.cpp compiled to WebAssembly
  ([@wllama/wllama](https://github.com/ngxson/wllama), whose one wasm is copied to `dist/lazy/wllama/`),
  on WebGPU only when a quick f16 self-test passes. Android's WebView is never cross-origin isolated, so
  it has no `SharedArrayBuffer` and runs on one thread: several times slower than native. It's used for
  a model the native engine couldn't start, for the rest of the session after the native process dies
  while working on screen, and in browsers and tests.

Both are the same llama.cpp release (b10663). Details:

- **Models.** Qwen3.5 in three sizes, Q4_K_M from unsloth's Hugging Face repos: Fast (0.8B, 533 MB),
  Balanced (2B, 1.28 GB, offered with 6 GB of RAM or more) and Best answers (4B, 2.74 GB, 12 GB or more).
  Balanced is the one suggested on phones with the native engine and 8 GB or more (on the model check's
  prompts it reads the facts clearly better than Fast, at about half the speed); Fast everywhere else. Qwen3.5 mixes gated delta-net (recurrent) layers with full attention.
  1.2's Qwen2.5 models stay in the table as `legacy`, with their SHA-256 pinned: never offered or
  downloaded again, but one already on a phone keeps working until it's deleted.
- **Prompts** are built in JS (`chatml()`), so neither engine depends on a template engine: ChatML, and
  for Qwen3.5 an empty `<think></think>` block after the assistant header, which is what its own
  template does with thinking off. `<|im_start|>`-style tags inside a message are defused. The in-app
  engine gets the text through wllama's raw `createCompletion`, the native one as UTF-8 bytes.
  `visible()` still hides any thinking that slips out.
- **The cache.** `devicecoach.js` puts the rules and a brief of the person's data first, the same every
  turn, and `GH.llm.prepare(system)` reads them before the first question. Recurrent layers can't be
  rewound, so the native core saves a copy of their state where the first turn ends
  (`llama_state_seq_*_ext` with `LLAMA_STATE_SEQ_FLAGS_PARTIAL_ONLY`, like llama.cpp's server does) and
  restores it for the next question, keeping the attention cache up to there; each question then reads
  only its own turn. The in-app engine gets the same from llama.cpp's server code (`cache_prompt`, and
  checkpoints one batch apart, hence `batch: 64` there; the native engine reads in batches of 256).
- **Grounding.** `src/devicecoach.js` doesn't make a small model reason from raw numbers. Each question
  goes in with FACTS: what the built-in coach (`src/coachask.js`) works out for its topic, the How it works
  rule behind it (`src/data/science.js`) and, for today, what the plan changed and why. The chat shows
  them under each answer ("What it used"). Emergencies, self-harm and signs of an eating disorder get
  the app's own answer instead (see Claude, What isn't a coaching question).
- **Who this is.** The brief also holds the short form of `GH.person`'s facts (what their weights
  mean for them, how they eat, what they do and choose), and the plan review and Build me a plan
  give the on-device model the same facts as Claude, plus the ones that never leave the phone.
- **Checked answers.** Small models still slip, so `GH.deviceCoach` holds them to the app's reading. A
  yes-or-no question the numbers settle (`GH.coach.verdict`: "Am I getting stronger?") and a question
  built on something that isn't so (`GH.coach.correction`: "Why is today lighter?" on a full day) start
  from the app's own words, passed to `GH.llm.chat` as `lead` (written into the prompt, so the model
  carries on from it). Afterwards `keepToGiven` leaves out any sentence with a number that wasn't in the
  prompt (a rounded one counts), and `finish` puts the app's own answer in its place if too little is
  left, with a note under the answer saying so. `keepSafe` then leaves out diet, medicine and, for
  someone under 18 or lean, weight loss (see Claude, What a model may not say).
- **Nothing hangs silently.** Range reads time out after 30 s (three tries); a load with no progress
  for 45 s and an answer with nothing new for 60 s are "stalled"; a wllama worker that dies (wllama only
  logs that) or won't stop within 5 s of Stop is shut down, and everything waiting on it is rejected.
  A model stays loaded 10 minutes while the app is on screen and a minute in the background, and goes
  when `MainActivity.onTrimMemory` says memory is short (`__gh.onMemoryLow`).
- **Crashes.** The page marks the in-app engine's loads and answers; if the renderer dies mid-way (the
  app counts renderer crashes, `AndroidBridge.rendererGone()`), the next chat says so and moves to a
  smaller size that's on the phone.
- **Self-test.** Settings, Check the on-device AI (`GH.llm.selfTest`): which engine ran, start-up, time
  to the first word, words a second, the WebView version and the log, to copy or attach to an issue.
- **Tailor my plan** (`src/tailor.js`, `src/ui/tailor.js`) turns a request into a proposal with rules
  first. `parse()` marks the words it used; what's left over goes to Claude (structured output) or the
  on-device model (`understand`), so two requests in one both count. `FIELDS` is the one list of what a model
  may fill in: Claude's schema, the GBNF grammar (`GH.tailor.GRAMMAR`) and both asks are made from it. What
  comes back is held to the words that were typed (`ground`) and to the profile (`valid`). "Today" in a
  request is about today only. A muscle group ("more legs", "stronger arms") puts that goal first; a single
  muscle ("calves", "rear delts") goes into `profile.focus` (up to 4), which lifts its group a tier and
  leans that group's days toward it.
- **Downloads** run in Java (`ModelStore.java`, started by `AndroidBridge.modelDownload`): one at a
  time, only from Hugging Face, resumable from a `.part` file, optionally Wi-Fi only, after a free-space
  check. Every file is pinned in `PINS` in `src/llm.js`: the repo commit its URL points at, its exact
  size and its SHA-256, which come from the `pins` job in `.github/workflows/model-check.yml`. A file
  without a pin isn't downloaded at all, and one counts as installed only when its size, GGUF magic and
  SHA-256 match the pin. The Hub's `X-Linked-Etag` and `X-Linked-Size` only stop a download early when
  they disagree. A model an older version installed without a hash is hashed once in the background,
  and one that doesn't match its pin counts as not installed, so it can be downloaded again. Progress goes to
  `__gh.onModelProgress` at most 4 times a second; after a page reload `AndroidBridge.modelStatus()`
  reports it again. Models live in `noBackupFilesDir/models/`, so they stay out of device backups. The
  native engine reads the file there directly (`ModelStore.installedFile`); the in-app engine reads it
  through `https://appassets.androidplatform.net/models/` with HTTP Range support and a Range-backed
  stand-in for a `Blob`, so a model is never copied into browser storage.
- **Building the native engine.** `scripts/build-native.sh` fetches llama.cpp b10663 with git, checks its
  commit hash, and builds `android/jni` for arm64-v8a with the NDK (`ANDROID_NDK_HOME`), API 26,
  `c++_shared`, every library linked for 16 KB pages (checked with `llvm-readelf`). The libraries land in
  `build/native/lib/arm64-v8a/`, where `build-apk.sh` and `build-aab.sh` pick them up; a build without
  them ships without the native engine and uses the in-app one. CI builds them, caches them by the
  source and NDK version, and first runs `build-native.sh --host`: the same core built for the runner
  and tested (`android/jni/test_host.cpp`) against the tiny model, including that an answer from the
  checkpoint matches one read from scratch.
- **Tests.** The real models can't be downloaded in tests, so `scripts/make-tiny-gguf.py` writes tiny
  random-weight models (it needs the `gguf` package): `--arch llama` (the default, `build/tiny.gguf`),
  `qwen3`, or `qwen35` (`build/tiny-qwen35.gguf`, Qwen3.5's hybrid layout). A model family goes into the
  table only after its tiny model loads here, since the real files can't be tried. `test/llm.mjs` serves
  them to the built page and checks the catalog, prompts, loading, streaming, the cache, reading ahead,
  abort, unloading, the Tailor grammar and the download API, and runs the native adapter against a fake
  `LlmService` (streaming, Stop, a restarted service, a stuck or crashed engine). `test/ui-chat.mjs`
  runs the chat and Tailor with the tiny Qwen3.5 model. On GitHub, `.github/workflows/model-check.yml`
  (on pushes to the AI code, or by hand) downloads the real models: `test/model-check.mjs` asks the
  in-app engine through `GH.deviceCoach.ask`, and `test/model-prompts.mjs` writes the app's exact
  prompts for `ghllm_ask` (the native core built for the runner) to answer with Fast and Balanced, then
  prints each answer as the chat would show it. `test/model-questions.mjs` does the same with the coach's
  question set (24 of them on a push, any number or all by hand) and prints its score:

  ```sh
  python3 -m venv build/venv && build/venv/bin/pip install gguf numpy
  npm run build && npm run test:llm      # makes the tiny models on the first run
  bash scripts/build-native.sh --host    # the native core, built and tested on this computer
  bash scripts/build-native.sh           # the arm64 libraries (needs the NDK)
  ```

## Counting a session

A session is strength sets, or one of the other kinds (an interval walk, a flow, core, balance),
whose parts aren't sets. `GH.tally` (`src/tally.js`) is the one place that counts and names them:
`amount(session)` ("8 sets", "20 min", "12 moves"), `done(active)` (how far along one is: "3 of 8
sets", "9 of 21 min", "move 3 of 20"), `itemText` ("5 × 3 min"), `logged(log)` for one that's saved,
and `light(S, day)` for a light day's walk and flow by their own names. Today, Plan, the workout
capsule, the player, the week view, posts, notifications and the widgets all ask it, so a new kind
of session is counted in one place (`test/tally.mjs`).

**Walks.** A planned steady walk starts in the activity recorder (`U.todayStart`, `U.act.startWalk`),
which shows how far along the planned minutes it is and ticks the day off when they're walked;
"Indoors? Use the timer" is the player's own walk. An interval walk keeps the timer, which calls
each part, with the recorder as its other way. Keep it for later in the middle of a walk keeps where
that part's clock was (`A.cut`), and Carry on goes on from there.

## Food

Food tracking is off until someone turns it on (Settings, Tracking, or Health's Track calories:
one sheet with the target the app suggests, each part of it changeable). `src/food.js` is pure logic
on the saved state and is unit-tested (`test/food.mjs`): Mifflin-St Jeor times an activity factor from
the person's steps and workouts (or the activity they set), a pace from the goal, floors, macros, and a
burn estimate that learns from logged intake and the weight trend (a regression on raw weigh-ins,
blended in slowly).

Food never takes a tab. Health has it after the week (`U.healthFood`: today's calories and macros, the
four meals, Add food and Scan), which opens the Food page; Health's + menu has Food first, and Today
has its card. The Food page and every food sheet are a part of their own (`src/ui/foodpage.js`, the
`foodUi` chunk, loaded ahead of time for someone tracking calories); `src/ui/food.js` keeps the card,
the section and the stand-ins in the page. Health's section, Today's card and the Food page show the
same glance (`U.foodKit`: the ring, "N of T kcal" and the macro rows, in one grid so the values line up
on the slash), and text links in food cards use `U.foodKit.link()`, which sits flush with the text.
Every food and scanner style is in `src/styles/food.css`; `test/ui-food.mjs` checks their alignment
(the ring's label, the slashes, links, dividers, the day control) at 390 and 360 px.

- **Meal times**: breakfast, lunch and dinner each have a window (`profile.food.meals`, minutes after
  midnight) and snacks are any other time. A new entry goes in the meal its time falls in unless one
  was picked by hand (`mh`), and a new time moves it the same way. With Learn from my logs
  (`profile.food.learn`, on by default) each window follows the last 4 weeks' times for that meal
  (10th to 90th percentile, an hour either side, 3 hours at least, never more than 2 hours from the
  window set, once it has 5 days), counting only times that say when food was eaten: not copies, an
  earlier day's usual time (an entry's `at`), or meals logged within half an hour of each other.

- **Built-in foods** load on demand from `dist/lazy/foods.js` (`GH.foods`), built from USDA data.
- **Open Food Facts** (only with Online search and barcodes on): `FoodLookup.java` makes the request with
  the User-Agent Open Food Facts asks for, so the page's CSP keeps every other host out. `src/foodnet.js`
  keeps to their rate limits (10 searches and 15 products a minute) and sanity-checks every product.
- **Barcodes**: `src/scanner.js` opens the back camera with `getUserMedia` at 1920 x 1080 (MainActivity
  grants the WebView's video request after the runtime CAMERA permission) while the reader loads
  alongside: `src/barcode.js` (`dist/lazy/barcode.js`) and its worker, `src/barcode-worker.js`, with
  ZXing in WebAssembly (`zxing-wasm`, MIT, `zxing_reader.wasm` next to it), so no Play services are
  needed.
  - The camera focuses continuously where it can, and a tap on the picture focuses there (a point of
    interest, single shot). The picture is magnified 2.5 times so a phone 15 to 20 cm away fills the
    box, since many phones can't focus closer: the camera's own zoom where a page may use it, but
    Android's WebView always denies the camera pan-tilt-zoom permission that `zoom` needs, so there
    the page magnifies the video and the reader crops to match.
  - Each new frame goes to the worker as a `VideoFrame`, which copies out only the part it reads, and
    only its brightness (cutting an `ImageBitmap` from the video drew the whole frame on the page's
    thread first, 45 to 100 ms a frame at 1080 x 1920). In turn: the box with a margin; the whole
    picture (a code outside the box, on its side, or closer than the box); and the box evened out
    (rows averaged along the bars and sharpened across, which reads a code blurred by half a module).
    Where the phone has its own `BarcodeDetector` for these formats, it reads the frames too, and the
    first read wins.
  - An EAN-13 or UPC-A counts on its first read with a right check digit, an EAN-8 or UPC-E once it's
    read twice within 1.2 s in two frames (the pass that read it once goes again until then). An
    evened-out read counts only when a second setting reads the same in that frame: alone it misread
    a moving code, with a right check digit. UPC-A and UPC-E come back as 13 digits, as ZXing reads
    them. The code locks in the box with the scan haptic, then the sheet closes; after 3 s without a
    read, the box says what would help (closer, further, the light, steady). Typing the number
    always works too.
  - `test/ui-scan.mjs` films real codes drawn from their digits (`test/scanfixture.mjs`) under hard
    conditions for Chromium's fake camera and scans them; `--measure` gives the read rates and times
    (`--vs=<dir> --vs-res=720` with another build alongside, trial by trial, so both meet the same
    load). `test/scan.mjs` checks the rules.
- **The week.** The Food page's Day and Week: `GH.food.week(S, ws, today)` is seven days' calories and
  protein against their targets with the averages over the days logged (today isn't in them until it's
  over), and a day tapped opens that day. Fibre is shown where the foods say it, against 14 g for each
  1,000 kcal (`fibreFor`).
- **A camera that's off.** Once Android won't ask any more, the scanner and the photo camera offer Open
  settings (`GH.platform.appSettings`, `AndroidBridge.actOpenSettings`) and try again as the person
  comes back.
- **Health Connect**: meals are written as `NutritionRecord`s with the entry id as the client record id
  and a version that grows with each edit, so edits replace the record; deletes delete it. Food other
  apps logged comes back as per-day totals. The nutrition permissions are only requested when calorie
  tracking is on (`AndroidBridge.hcRequestFood`).

## The plan engine, its AI check, and set-up

`src/optimizer.js` (`GH.optimizer`) plans each week for the person. `split` searches every way to
share the six muscle units over the training days (an exact branch and bound over the usual weekly
frequencies and their one-step variants) and picks the best; `weekPlan` gives each day its sets (every
group's weekly floor first, then by what a minute is worth toward the goals); `fit` fills each session
to about 92% of the time set and never more than 30 seconds over it. `score` weighs goal fit,
coverage, time, recovery, balance and variety, `explain` gives the "Why this plan" lines and
`alternatives` scores the classic splits. Weeks before `S.engineFrom` replay 1.5's templates, so
history doesn't shift. Plans are cached, and kept in `S.planCache` for the next launch, under a
stamp of what they read (`brain.stateStamp`, with the profile as `planProfile` gives it: without
what only the screens, food and the coach read, so a height from Health Connect or a new name plans
nothing again). Something new that plans read has to stay out of `planProfile`'s lists. Once a
launch has settled, and a moment after each saved change, the app works tomorrow out ahead in quiet
idle moments (`brain.dayWork`, a piece at a time: the calendar, the week's plan, the session as
Today builds it), so the first launch of a day finds its session kept, as a launch later the same
day does.

Age and health (`src/access.js`) adjust the plan through hooks the engine calls. Age bands: under 30,
30 to 49, from 50 and from 65, plus two lines inside them: from 60 the week's first two leg days
have a fast-up move of their own (1.17: 2 sets of 5 or 6, `access.fastOwn`; before it every leg day's
squat was the fast one) and muscles that aren't goals train twice a week, and from 75 (or with
balance problems, or a doctor's "take it easy") the fast move is a sit to stand with the hands. Health
conditions are `CONDITIONS`; two bring a question (`FOLLOW_UPS`, answered 'yes', 'no' or 'unsure',
no answer counting as not sure): osteoporosis asks about breaks (`profile.fractures`; 'no' adds an
impact block on most days), type 2 diabetes about eye disease (`profile.retinopathy`; not 'no'
keeps sets at 10 to 15 reps). 1.13's rules that change which days train what start the week after
1.13 first loads a state (`S.rulesFrom`, set by a migration; a new state has them from its first
week). Weeks before it are planned with `legacyRules` on a copy of the profile, so their days and
muscle groups stay as 1.12 planned them: `test/optimizer.mjs` compares them with a copy of 1.12's
plans. (1.13's fit applies from the day it lands: short of time, the extra rest from 50 goes before a
set does, so a session can keep an exercise 1.12 cut.) `boneLoad(p)` tells the reps-left target when
to build toward heavier sets for bones. `test/simulate.mjs` checks each rule over twelve weeks, and
`test/combos.mjs` covers every condition and answer.
`test/optimizer.mjs` checks the engine; `test/combos.mjs` plans about 2,400 combinations of answers
(`--full`: 3-wise, with 12-week runs, before a release) and checks that every session fits its time,
every group gets its week, only allowed moves appear and the same answers give the same plan.

**1.15's personal plans** (the rules and their sources are in `reports/Personalizing home workout
plans.md`, Practical section A; the code cites each one). They change which days train what and what
a session holds, so they start from `S.personalFrom`: the week after 1.15 first loads a state (a
migration in `src/optimizer.js`), a new state's first week. `brain.personal(S, day)` tells the weeks
apart; earlier ones are planned on a copy of the profile marked `legacyPlan`, as `legacyRules` does
for 1.13's, and 1.15's moves and ladders (`since: 15` in `src/data/moves.js`) stay out of them.
`test/optimizer.mjs` keeps a copy of what 1.14 planned for six people and checks those weeks replay.
In 1.15's weeks: a session holds the exercises its minutes do (`optimizer.exCap`: 5 at 20 and 25
minutes, 6 at 30, 8 from 45; balance practice counts one), an exercise has 2 to 4 sets (`brain.setMax`),
and `brain.slots15` gives a group's sets for the day to one exercise up to 3 or 4, two from 5 and
three from 9, from the group's angles (`ANGLES`: a curl and a hammer curl, an overhead extension and
close-grip push-ups, a crunch and a reverse crunch). A top goal (tier 1) trains on two days or more
with its sets shared out (the split's `goal2`, and a last pass in `allocate`), its weekly minimum met
by its own sets, not other groups' half-credit; a goal's two angles take turns over the days that
train it (`gocc`), the others turn every four weeks. Abs get 3 sets a session at most and not on
back-to-back days. `brain.weightFit(S, move)` judges the person's heaviest weight light, right or
heavy for a move from body weight, sex, level and an estimated one-rep max (`ONE_RM`); a light one
gives way to the rung that's hard (`weak`, `bestRung`: a split squat, a doorframe row, one arm at a
time with `oneArm`), sets of more than 15 reps or on a light weight aim for 0-2 reps left (`AIMS['02']`),
reps stop at 20 and move on after two sessions at the top, and the hint to buy a heavier weight comes
once. With a weaker arm (`profile.lead.arm`) the dumbbell arm work is one arm at a time, that side
first, resting 30 s, with one extra set on up to two days. A beginner (level 0) has no planned lighter
week in their first 12 training weeks. `profile.eats` (`{ protein, produce }`, each `'low'`, `'some'`,
`'most'` or null) is asked in set-up's About you and in Your answers; `brain.eatsOf` reads it (the food
log stands in for protein, `profile.eats.logged`; nothing under 18), and little protein keeps a normal
week's sets, holds growth at 2 past the start and spaces a muscle's days (`programFor().lowProtein`).

**Weights and moves that fit (1.16.1).** Safety rules, so they apply to every week at once, for
everyone: there's no start date, and the older weeks' replays changed with them. `brain.notFor(S, id,
day)` says why a move isn't one to give this person for now, and `rungs` leaves those out like kit
they don't have, so the rest of the engine (another rung, another ladder, a stand-in) does what it
always did. `NOT_FOR` has the reasons in words for the Moves tab:
- `heavy`: their lightest weight for it is over about 85% of their one-rep max (`tooHeavy`). `HEAVY`
  has the moves whose own limit isn't their ladder's `ONE_RM` (a goblet squat is held up by the arms,
  a dumbbell deadlift lifts two), `TRAINED` allows more after a year of training, and `shown` raises
  the estimate, up to double, to what their logged sets prove, so a weight someone trains with stays
  theirs. `loadInfo` never shows a heavier weight than fits, `levelUp` never moves up to one (a harder
  version first, then the heavier weight on the hardest version it fits), and two sessions under the
  range step the weight down before the exercise. For a gym's bars it's the empty bar (`barHeavy`).
  The kettlebell halo's limit is a tenth of body weight.
- `deep`: careful knees and a move tagged `deep`, the deep squat hold among them; the leg press stays,
  as they set its depth. At a gym with no other squat the home squats take its place (`cands15`).
- `bar`: someone who has never trained, a barbell, an EZ bar or any bar on the back (`barBack`), in the
  first 12 weeks they train, unless they've done it four times already. Where a gym has only a barbell
  for a muscle they learn on that, empty (`suggestLoad`), but not on their back.
`src/access.js` `why` adds balance trouble: no bar on the back, nothing head down. A ladder left on a
move that's no longer for them moves onto the one given in its place the first time it's done
(`reseat`). What a person puts in a plan of their own stays as they put it (`rungs`' `own`).
`test/fit.mjs` plays people through 12 weeks and looks at everything they're given; it also keeps what
1.16.0 gave four people whose weights fit, and `test/combos.mjs` checks `notFor` over every combination.

`GH.optimizer.personalFacts(S, day)` says which of the person's answers the week's plan used, each
line read from the week's sessions (`[{ id, fields, text }]`, id 'goals', 'time', 'kit', 'side',
'eating' or 'abs'); Why this plan leads with them, and the AI's plans can quote them. The coach
(`src/coach.js`) offers a day fewer or shorter sessions after two weeks of missed workouts, and the
eating steps once each.

**1.16's other kinds of session and the predicted week** (the rules and their sources are in the 1.16
research, sections A and B, recommendations R1 to R20; `src/kinds.js` cites each). A week can hold,
beside strength, intervals (I-1 the low-impact circuit with its 20/40, 30/30, 40/20 ladder, I-2 standard
intervals, I-3 the interval walk), walks (W-1 brisk, W-2 = I-3, W-3 the indoor steady circuit, W-4 after
the main meal), mobility flows (M-1 the daily five, M-2 hips and back, M-3 the desk reset, Y-1 standing,
Y-2 floor, P-1 the Pilates-style mat), core (C-1 to C-3), balance and posture (B-1 to B-3), snacks (S-1
to S-4) and easy days. Templates are lists of moves in `T` (`a|b` is a station's choices, easiest
first); their 42 moves are in `src/data/moves-kinds.js` (`since: 16`, on a 1.16 line of
`GH.PLAN_CODE_MOVES`). `GH.kinds.predict(p, set, x)` is the decision table (B5) as rules, pure: the
first goal picks the row (`ROWS`; `profile.wants`, what set-up's "What do you want most?" tapped in
order, tells Build muscle all over from consistency), days and minutes the size (Z1 "not sure" a day
fewer and a step down until two kept weeks or a tap, never under 45 a week when chosen at 45 or more;
Z2 time; Z3 under 45 minutes a week, strength and walks; Z4 45 or 60 minutes, strength to 35 or 50 and
a 10-minute block of another kind), age and conditions the overlays (O1 to O8), the four answers the
rest (P1 to P12), the strength floor of two exposures last (R2). The conflict order (B6) is applied
lowest first so a higher rule has the last word. Gates are `GH.access.kindGate(p, ctx)`, one rule a
row of table A10 (R14): no model decides one. A week's slots are calendar sessions with tpl
`k:<kind>:<n>` beside the engine's strength days (`brain.weekTemplate`; a day the kinds hold is theirs
alone; `brain.weekInputs` gives the engine only the strength days, with the minutes their sets have,
`brain.budgetAt`), built by `kinds.buildSession` from the step kinds the player already plays
(`interval` rounds, `set`s for strength snacks, warm-up and cool-down steps; `brain.steps` and
`brain.estimate` hand a kind's session to `kinds.steps` and `kinds.minutes`). A strength day's block
of another kind (`slot.addon`: hips and back, a walk, balance first from 65, the lite format of P8) is
added by `kinds.addOn` after the fit; `s.setBudget` is what the sets had. Finishing one logs `kind`,
`tier`, `min`, `aerobic` and `hard` minutes (each by what was done of that part, `kinds.doneOf`) and
moves its ladder (`S.kindProg`; the intervals' by the interval rounds: one skipped is cut short); `kinds.aerobic(S, day)`
counts the week's aerobic minutes toward 150 (R4, hard minutes double, the longer of the app's and
Health Connect's or a tracked walk's). Light days in such a week take their walk and flow from the week
(`brain.lightPlan`, `kinds.lightFlow`: a balance session, a standing flow); snacks show on Today
(`kinds.snacks`, played by the flow player, logged as `{ type: 'snack' }`, 4 a day at most).
`kinds.review(S, day)` is the first weeks' re-plan (B7, R19): T1 a kind skipped two weeks running is
swapped, T2 two interval sessions at 9 to 10 or cut short step the tier back (in `finish`), T3 two kept
weeks at the "not sure" size bring the chosen size back, T4 under half done for two weeks points to the
coach's easier plan. Each is a `{ type: 'kinds' }` event the prediction reads and a note on Today
(`S.kindNotes`), never silent; answering the questions again (`kinds.optIn`) forgets the swaps.
`S.kindLog` keeps each week's answers, plan and what was done (R20).
They start from `S.kindsFrom`: a new state's first week. A state saved before 1.16 has none (the
migration sets null) and plans exactly as 1.15 did until its person answers "How you like to train"
(set-up's new screen after "How much time do you have?", Your answers' step of the same name, or the
quiet card Today shows them); the kinds then start the Monday after. A custom plan's weeks keep their
sessions. `test/kinds.mjs` checks the table row by row, each Z, O and P rule, the conflict order, each
gate row, every combination of goal, days, minutes, age, conditions and answers, the triggers, a
session end to end, and that the eleven people of `test/kindsfixture.mjs` replay as 1.15.0 planned
them; `test/combos.mjs` builds the sessions for its profiles with the answers dealt to each, and
`test/ui-kinds.mjs` checks the quiet card, the questions in Your answers, a session of another kind on
Today and Plan and in the player. Today's light day and a finished session of another kind say the
week's active minutes toward 150 (`kinds.aerobic`); a walk tracked in the app on a walk session's day
logs that session (`kinds.logWalk`). Tailor my plan reads "more walks", "yoga", "no intervals" and the
like into the four answers (`likes`, `breath`); Build me a plan's rules say its days are strength days
and the app plans the other kinds. Each change of the answers is a `{ type: 'kinds', answers, was }`
event, so earlier weeks replay with the answers they were planned with (`kinds.answersAt`). The words
(which answer led to which choice, and under 45 minutes a week what the plan can't do and the one
change that would add most, R18) are `src/kindswhy.js`, which loads with set-up, the review and the
person's facts; `optimizer.personalFacts` adds them when it's in. The four answers go to Claude only
with consent version 3 (`GH.ai.train`), and a plan line that reads them follows the same rule
(`person.engineFactOk`).

**1.17's sessions.** They change what a plan holds and how it moves on, so they start from
`S.sessionsFrom`: the Monday after 1.17 first loads a state (a migration in `src/optimizer.js`), a new
state's first week. `brain.from17(S, day)` tells the weeks apart (no day: the new rules). Weeks before
it are planned on a copy of the profile marked `plan16` (`brain.weekInputs`), the ladders `since: 17`
stay out of them, and a set done in them moves its ladder as 1.16.1 did: `test/plansfixture.mjs`
keeps what 1.16.1 planned for twelve people and said after each workout, and `test/plans.mjs`
replays it. Titles and the other fixed words can change at once; a session's title is its own, so it
waits too. What changes from then on:
- **Moving on.** Doing what the set asks for, twice running at the top of the range, brings the next
  step for every aim, at home, at a gym, for holds and for the intervals' ladder; 3 or more left does it
  at once (`progress`, `progressGym`, `levelUp`). `topWords` and `effortWords` give the reason from the
  answer given. A harder version keeps the weight where the last sets say it leaves enough reps. A next
  weight that would leave too few reps waits while the reps go on to 20 (`st.ext[move]` 1), and the
  hardest version someone can do goes on to 20 reps or a minute (`st.ext` 2), then lets the group's
  others lead (`st.full`). Anything done for fewer reps than its level, in a core block, as fast reps or
  in the first session back, is marked `it.capped` and never moves a ladder. A weight picked in the
  player at home is where the ladder goes on from.
- **Stalls.** Neither the weight nor the reps rising over three sessions at the same weight. The
  history keeps both (`st.e1rm[move].hist`: day, estimate, weight, reps). `curl2G` and `tri2G` are the
  arms' second exercises, so a swap never lands on the other one (`TWIN`).
- **"+1 set a week"** is a what-if first (`addsSets` plans next week with the set and without) and is
  only said when this week's sessions hold more than last week's did (`weekHolds`).
- **Strength at a gym** in the top two goals, in sessions of 40 minutes or more (`heavyDay`): the main
  lifts (`it.heavy`) come first and are never paired, rest about 2.5 minutes, take up to 5 sets from 45
  minutes, and the first two have lighter sets on the way up (`it.ramp`, played as warm-up steps with
  `lift`, the item's uid). No finisher unless conditioning is a goal, 8 minutes of cardio at most.
- **Circuits.** Someone who looks forward to them (`kinds.dense`) does strength as one: `it.circuit` on
  the items and `s.circuit` (`{ rest, round }`) on the session, three exercises or more, the heavy lifts
  before it.
- **What a week always holds**: a move that bends the knees and a pull, where the body and kit allow one
  (`bendFirst`, `KNEES`; a set of their own for legs and back in `allocate`). At a gym its own exercises
  (`GYM17`), never the household ones (`HOUSEHOLD`); a home move done there has a weight off its rack
  (`rackStart`, `st.loads`). Ongoing back pain has side planks, bird dogs and dead bugs (`BACK_ABS`,
  `access.backCare`). Second exercises turn by the week for someone who gets bored.
- **Easing.** Very sore on its own takes a set off each exercise and the finisher (`readiness().sore`).
  After more than 10 days off the first session is at 90%, after 4 weeks three are at 80, 87 and 94%,
  weights and home reps alike, with a note (`comebackOf`, `easeBack`).
- **Seated plans** start their ladders on the loaded rung, and everything that says walk says seated
  cardio (`seatedPlan`, `seatedWalk`; the coach's own words are still to do).
- **Walks** from Health Connect finish a walk day (`kinds.logWalk`) when they're 80% of it, 10 minutes
  at least (`kinds.walkEnough`).
- **One dumbbell or a pair**: `profile.equipment.pair`, false for one of each weight. Set-up takes a pair
  unless told; someone from before has no answer, which counts as a pair, and is asked on the Equipment
  page. `moves.PAIR` has the moves that need two; the rest have a version held in both hands
  (`forPerson`'s `one`, which the figure draws), and `dbWord(move, eq)` has the word. The AI's plans
  aren't told yet: that's something new about a person to send, and needs the consent's next version.
`src/kindswhy.js` and `optimizer.personalFacts` say only what the week's sessions hold: `facts` passes
them in, and each claim is checked against them. A line in a seated plan's words carries the field
`conditions`, which keeps it on the phone (`person.engineFactOk`). `test/plans.mjs` has a check for
each of these (every one fails on 1.16.1) and trains sixty people for twelve weeks, doing what's asked,
falling short or missing workouts. `test/coachrules.mjs` is what a coach would check on reading a week
(`readWeek`) and Why this plan line by line (`readWhy`), held over those weeks and over the whole grid
of `test/combos.mjs`.

**Reps left and rests.** Each set has an aim for the reps left in the tank (`effortFor` in
`src/brain.js`, one rule for the hint, the progression and the coach): 2-3 on the 4-8 rep strength
lifts (4 is fine too; not when a condition sets the lift's reps, `GH.access.repRange`), 1-2 for the
top goal muscles (tier 1) and, with osteoporosis (`GH.access.boneLoad`), main sets after the on-ramp;
2-3 in the on-ramp weeks, from 60 and with high blood pressure, a heart condition or diabetic eye
disease; 3 or more on fast reps (`it.power`: 1-2 means they slowed, so it holds); in 1.15's weeks,
2 at most (0 is fine) on sets of more than 15 reps or on a weight that's light for the person; 1-3
otherwise.
`startWorkout` puts it on each item (`it.effort`, which the line under a set names through
`GH.access.setHint`) and in each log (`log.aim`). The player asks 0, 1-2, 3 or 4+ (`'0'`, `'12'`, `'3'`, `'4'`), and `effortStep` reads the
answer against the aim: 0 holds, on the aim is the usual step, each rep past what it allows a bigger
one, and 3 or more left at the top of the range brings the harder version (at the gym any answer but
0 moves the weight up there; in 1.17's weeks, on the aim twice running does it everywhere). A log without an aim is from before 1.13: its `'3'` meant 3 or more,
and it moves on as it did. The coach's effort summary, Claude's summary and custom plans read
answers the same way; `RIR_NUM` counts 4+ as 4.5 in the one-rep max estimate. Rests: `restFor` gives
90 s after big moves and 60 after others, and access.js adds 15 s from 50 (30 from 65), marked on each
item (`it.agePlus`). The fit takes that off first when a session runs over its time, and gives no
longer rests to a session that had to lose sets; once the sets are in, it puts it back wherever the
session still fits its time, then the strength lifts' longer rests, then 90 s for what's done on its
own at 60 (right after the sets with a muscle goal, after the finisher and cool-down otherwise). Supersets stay at 60, and in
1.15's weeks an arm exercise done one arm at a time keeps 30 s (each arm rests through the other's set). `explain` says so
when the plan's strength work comes to under 30 minutes a week (days times minutes), with the fix.

`src/planreview.js` (`GH.planReview`) is the AI check. It sends next week's plan as built (each day's
groups and moves, weekly sets against targets, minutes against the time set, the score and the
planner's reasons, and up to 60 moves to swap in) to Claude, held to a JSON schema, or to the
on-device model, held to a GBNF grammar from the same spec. Both get who this is in the same words
(`GH.person`: Claude in its summary, the on-device model in the prompt, in a shorter form for a model
with a short memory) and what the research says to do about it (`adviceLines`: light weights, little
protein, workouts missed or running long, a beginner). Health conditions and the exact age only
ever go to the on-device model. Each suggestion becomes a plan tweak and is tried with
`GH.optimizer.applyTweaks` on a copy: a broken rule, or a score more than 0.03 lower, turns it down
with the reason in plain words, and its text goes through the number check and `keepSafe`. A kind of
suggestion is only added where `applyTweaks` can try it: `days` (workouts a week, for someone who
does two of the three they plan) is tried as Settings would set it. The person picks which to apply
(`S.profile.planTweaks`), with Undo; the ones they leave unticked are kept on the review's event
(`declined`), and the next plan a model builds or checks is told. The result says what it looked at
besides the plan (`looked`: the facts that model was given, and for Claude how workouts felt, the
reps left and sleep only when its summary had them). The planner's reasons hold the engine's own
lines from the person's answers (`GH.optimizer.personalFacts`); Claude gets each only as
`GH.person.engineFactOk` allows, by the profile fields it read: weight or eating with the newer
OK, height only when the line says no more than that they're lean. Claude's weekly report asks for plan ideas in the same request.
`test/ai.mjs`, `test/person.mjs` and `test/ui-review.mjs` cover it.

Set-up (`src/ui/onboarding.js`) is six screens with one decision each, ending on the plan the engine
built (`GH.optimizer.explainProfile`) with its first workout a tap away. With no weekdays picked, the
usual pattern is turned so today is a workout day. Health Connect is offered after the first workout
(`U.hcInvite`), never before the plan. Reminders come on as it ends (see Notifications).
`test/ui-onboarding.mjs` covers it.

Before you start (`src/ui/firstrun.js`) comes before all of it: health and privacy in four points,
"I understand" and a link to the privacy policy. A new install sees it over set-up's welcome; someone
set up before 1.13 sees it once, over Today. Boot holds back what would open over the first screen
(`U.resumePrompt`, `U.afterBoot`: What's new, badges, a link's page) until it's put away, and
otherwise until the first frame is drawn. It's kept
with the state (`S.seen.disclaimer`) and on the phone in localStorage (`gh.disclaimer`, which a reset
keeps); raise `DISCLAIMER` to ask again after a real change in the words. What's under it is `inert`;
a sheet opened from it is in the top layer. The test fixtures accept it (`seedBridge`, `seedState`,
or `acceptDisclaimer` for a page without the bridge); a test that wants it sets
`window.__disclaimer = 'ask'` in an init script before them, as `test/ui-onboarding.mjs` and
`test/smoke.mjs` do.

## Your plans

People can build their own plans, ask the coach to build one, or add one someone shared, and run it
with the app's own player, progression and readiness. `src/customplan.js` is pure logic on the saved
state (`test/customplan.mjs`), with Build me a plan, the ready-made plans and Improve in
`src/planbuild.js` (the planUi part, since only the plans' screens ask for them; a Node script or
test loads it after `src/customplan.js`, and `test/person.mjs` covers it) and what sharing needs
beyond the code itself in `src/planshare.js` (the planUi part too; `test/customplan.mjs`);
`src/ui/customplan.js` is the screens (`test/ui-customplan.mjs`).

- **A plan** is `{ v, id, name, note, days: [{ title, items: [{ move, sets, reps | secs, rest? }] }],
  weekdays, source: 'you' | 'coach' | 'shared', from?, sid?, createdAt, updatedAt }`, kept in `S.customPlans`;
  `S.activePlan` is the one in use (null: the coach's plan). `normalize()` brings anything plan-like (an
  older save, a shared code, a model's answer) to what this version runs: known move ids, 1 to 6 days,
  1 to 12 exercises a day, 1 to 10 sets, 1 to 100 reps or 5 to 600 seconds. A plan the coach built
  also carries why it's this person's: `why` (up to 3 lines of 160 characters) and a line on each day
  (`day.why`, 100). `update()` takes them off when the plan's exercises change (they'd no longer be
  true); a new name, a note or moving a day keeps them. The share code doesn't carry them.
- **Running one.** Switching is an event (`{ type: 'plan', day, id, n, wd }` in `S.events`), so the
  calendar replays each week with the plan that was in force and past days keep their meaning. Four
  hooks in `src/brain.js`, marked `[custom plans]`: `calendar()` takes a week's sessions from
  `weekSessions()`, a missed day only moves sessions within the same plan's stretch of the week
  (`regime`, `until`), `buildSession()` hands custom sessions (tpl `c:<plan id>:<day>`) to
  `GH.customPlan.buildSession()`, and `finishWorkout()` moves their exercises on with `progress()`.
  Readiness, lighter weeks and short-time trims apply as usual. Progress is kept per plan in
  `S.planProg` (more reps or seconds, then more weight, back down when well short twice). A move someone
  can't do (equipment, a joint in `profile.careful` or `S.pain`, no jumping, a hidden move, anything the
  brain's rules leave out) is swapped for the most similar one they can do, and the plan says why.
- **Sharing is a plan code and a QR code, and nothing else.** There is no web link and no hosted
  page (the owner's decision for 1.16: 1.14 and 1.15 made `https://shadowsdistant.github.io/gradient-health/p/#<data>`
  links for a page that was never switched on, so every one of them opened on a 404). Nothing goes
  through a server: the code, or the QR code, is the plan.
- **What a QR code holds.** `encode()` packs a plan as compact JSON (`[name, note, from, weekdays | 0,
  [[title, [move, sets, amount, rest?], …], …], sid?]`), compresses it with `deflate-raw` when that's
  smaller, and writes a version byte (top bit: compressed) and the body in base64url. The QR code's
  text is the app's own link, `appLink()`: `gradienthealth://plan?d=<data>`. It needs no web page,
  and 1.14 and 1.15 read it when they scan it in the app, since their `decode()` took that link too
  (checked against both versions' own code; a plan code in the QR code would be shorter, and 1.14
  couldn't read it). Scanning in the app is the way that always works, and the sheet says so. A
  phone's own camera opens the app with it only when its scanner follows links that aren't web
  addresses (the manifest's `gradienthealth://plan` filter takes it); many show such a link as text
  instead, and that text, copied, pastes like any plan. Not checked on a phone yet. A typical 3-day plan's is
  about 330 characters (340 with a share id), a version 12 QR code. `src/qr.js` draws it as SVG (it
  loads with the plans' screens now, not at launch, which took about 5 KB off the page);
  `test/customplan.mjs` reads it back with ZXing. Scanning is the barcode sheet with `{ qr: true }`.
- **Old links are read for good.** `decode()` and `dataFrom()` still take the web link, the
  `intent://plan?d=<data>#Intent;…` link the old page made, and the bare data, wherever one turns
  up: pasted, shared to the app, typed into the scanner's field, or scanned from a QR code an older
  version drew. `test/customplan.mjs` keeps two links as 1.14 wrote them and, as 1.15 wrote them, a
  compressed link, a plain one, a plan code and the message its Send a link sent. The app has no
  function that makes a web link (`C.link` and `SHARE_URL` are gone, and a test says so).
- **The share id.** `shareId()` gives a plan eight random characters (`plan.sid`) the first time it's
  shared, and every copy keeps them (`normalize()` keeps a well-formed one; Duplicate starts a plan
  of its own without it). A QR code carries it after the days, where 1.14 and 1.15 read past it (they
  read the first five fields, and the version byte is still 1). A plan code can't carry it: format 1
  is fixed for good, and a format 2 would read as "from a newer version" in 1.15. It's only there
  so a newer version of a plan finds the copy to update (below); it says nothing about anyone.
- **The plan code.** `src/plancode.js` (`GH.planCode`, and `toCode`, `fromCode` and `dayPlan` on
  `GH.customPlan`) writes a plan as a short text code to copy into a message, read out or type:
  `GH19-3KX4-HZBX-…`, "GH" and then Crockford base32 (no I, L, O or U) in groups of four. It's a
  format of its own, bit-packed, and much shorter than what a QR code holds: 60 characters for a 3-day plan of 15
  exercises under the app's own names, 28 for one workout of six, and 104 for the typical 18-exercise
  plan with its names, where its QR code holds 323. There is no server: the code is the plan.
  - *The frame* is the same for every format to come: `GH`, one symbol for the format (1), the plan's
    bits, zero bits up to a whole group, then a 20-bit CRC over all of that (x^20 + x^19 + x^6 + x^5 +
    x^3 + 1, started from all ones and flipped at the end). So an older app can tell a newer format
    ("It was shared from a newer version of the app.") from a typo ("That code has a typo. Check it
    and try again."). The check catches every single wrong character and every two neighbours
    swapped; whole groups catch one dropped or doubled.
  - *Format 1's bits* are laid out in the file's header: the days, set weekdays, and each exercise's
    move, sets, reps or seconds, and its rest when one is set, the usual values in fewer bits. A
    plan's name and a day's title are in the code only when they differ from what the app would call
    them ("My plan", a single workout by its day, a day by its muscles), in 5-bit letters, or UTF-8
    for anything else. The note and the sharer's name are never in it. A change to any of format 1's
    tables or fields is format 2.
  - *A move is a number*, its place in `GH.PLAN_CODE_MOVES` (`src/data/plancode-moves.js`), and **that
    list only grows**: a new move's id goes at the end; nothing in it is reordered, renamed or taken
    out, and a number is never used again (a move dropped from the library keeps its place). A code
    with a number this version doesn't have reads as a plan without that exercise, and says so.
    `test/customplan.mjs` holds a hash of the first 296 (the moves before 1.15 added its own), and fails when a move in
    the library has no number: add it to the end of the list.
  - *Reading one* is forgiving: case, spaces, hyphens and line breaks don't matter, O reads as 0 and
    I and L as 1, and a code is found among other words, with or without its GH. What it yields
    goes through `normalize()`, and no more than 8,192 characters and 2,048 symbols are looked at
    (`test/security.mjs`: very long, all one symbol, random, the right check over nonsense).
  - *It loads with the plan builder* (`planUi`), not at launch. `decode()` loads that part before it
    reads one, so `decode()` and `dataFrom()` take a link or a code from every way in: the scanner, a
    link (`gradienthealth://plan?c=<code>` too), the field.
  - `node scripts/plan-code.mjs plan.json` prints a plan file's code, made by the app's own code:
    what `normalize()` changed or left out, the code's length and the plan read back from it.
    `--decode "<code>"` prints the plan a code holds, `--moves [words]` the ids a plan can name, and
    `--json` the plan as a plan file. The file is `{ "name", "weekdays"?, "days": [{ "title", "items":
    [{ "move", "sets", "reps" | "secs", "rest"? }] }] }`.
- **Sharing one.** The share sheet (`shareSheet` in `planbuilder.js`) opens on the plan and one main
  button, Share: Android's share sheet with a short message (`message()` in `planshare.js`: who and
  what, "Share this message to Gradient Health, or copy it and tap Paste in Your plans.", and the code on a
  line of its own). The quieter two are Show QR code, for someone next to you (the QR code, with the
  code written out under it to read aloud or type), and Copy code. Show my name sets the message's
  first words and whether the QR code holds the first name. A day's menu has Share this workout, the
  same sheet for a plan of just that day (`dayPlan`, not saved, no share id).
- **Adding one.** Add a shared plan opens a sheet with Paste and Scan a QR code first, then a field
  for a code typed by hand. *Paste* reads the clipboard on its tap and at no other time
  (`AndroidBridge.paste()` in the app; `navigator.clipboard.readText()` in a browser that allows it,
  where the button otherwise stays hidden) and goes straight to the plan's preview; nothing copied,
  or a message with no plan in it, is said under the field, and a code that's off by a character
  goes into the field to put right. *The field* groups a code as it's typed, says what it holds the
  moment it's whole, and says what's wrong under it, not in a toast (a code still being typed isn't
  called a typo until it's pasted, Done is pressed or the field is left).
- **A plan out of any text** (`readShared()`). Paste, the field, and text shared to the app all read
  the same way: every whole code in the text (`GH.planCode.findAll()`: quotes, line breaks, full
  stops and names around it don't matter) and every link with a plan's data (an old web link cut in
  two by a chat is put back together, piece by piece, until it unpacks). The first plan in the text
  comes back with `more`, how many other plans it holds (the preview says "That message has 2 plans
  in it. This is the first one."); the same plan as a link and as a code counts once and reads from
  the link, which also says who sent it. An error's `.none` means the text holds nothing like a
  plan, which Paste and the share target say kindly; a typo, a newer version's code and a broken
  link stay what they are. No more than 16,000 characters and a few plans are looked at.
- **The preview.** The equipment a plan uses that isn't in the person's is named, with "I have this":
  the equipment editor (`U.editAnswers('equipment')`), then the preview again, checked against what
  they have now. A one-day plan can be saved, or go into one of their plans with room as its last day
  (Add it to a plan).
- **A newer version of a plan they have.** When the plan in the preview is one of theirs sent again
  (`match()`), the preview says what changed in plain words (`whatChanged()`: "Face pull added to
  day 2.", "Lateral raise removed from day 1.", "Push-up on day 1: 4 sets of 12 reps, was 3 sets of
  10 reps.", a new or dropped day, a new order) and offers **Update <name>** first and **Keep both**
  second. The rule for which plan it is: the same share id is the same plan, whatever it's called
  now; without a share id on both sides, it's a plan someone shared with them (`source: 'shared'`,
  never one they built) under the same name, from the same sender when both say who (a code never
  does), and for a plan nobody named ("My plan") with at least half its exercises in common. Two
  share ids that differ are two plans. A newer version that changes nothing an update would touch
  is "Already in your plans".
  `applyUpdate()` replaces the days and exercises through `update()`, so the plan keeps its id and
  with it every logged workout and every past week's meaning. It keeps the plan's name, their own
  weekdays while the plan has as many days (otherwise the newer version's), and takes the newer
  version's note, sender and share id when it has them. Progress (`S.planProg`) is never thrown
  away: an exercise that stays as it was keeps its entry, and one whose reps or seconds changed
  starts from the new number with the weight it had reached and its history (`carry()`, for the
  move itself and for one that stood in for it). **Its place in the week:** when the number of days
  is the same, the calendar goes on as it was, with the newer days. When it changes, the new shape
  starts today (tomorrow, once today's workout is done or under way) and the switch event says where
  to pick up: `{ type: 'plan', …, i }`, the number of the plan's workouts already behind this week
  (`weekPlace()`), which `planWeek()` in `customplan.js` adds to a plan started part-way through a
  week. So after day 1 on Monday, a four-day version on Tuesday asks for day 2, not day 1 again;
  the week after is the whole plan from day 1. (Editing a plan in use in the builder still starts
  its new shape from day 1, as before.) `undoUpdate()` puts the plan, its progress and the switches
  back; the toast's Undo calls it. `test/customplan.mjs` covers a plan mid-week with a day done:
  same number of days, more days, fewer days, a missed day, a plan not in use, a stand-in.
- **Ways in from outside.** The shell calls `window.__gh.onLink(url)` when a plan's link opens the
  running app or text is shared to it (it returns true when it took it; other handlers stay
  chained), and `AndroidBridge.pendingLink()` returns the one the app was started with. Shared text
  arrives as `gradienthealth://share?t=<text>` and goes through `readShared()`; a plan in it opens
  its preview, and none gets a toast ("No plan in that message"). One that arrives during set-up is
  offered on its welcome (`U.peekSharedPlan`): three screens into that plan instead of six. The
  welcome's "Have a plan code?" opens Add a shared plan's sheet, and the plan it reads goes the same
  way.
- **What sharing doesn't have, and why.** *No file* (`.ghplan`): a chat hands a file to Android as a
  `content://` address with no file name in it and a generic type, so the only way to be offered
  for it is to claim every unknown file, on the share sheet and in "Open with" alike, on Android 8
  to 16. The code already survives what a file was for: it's short, it checks itself, and it's
  found in a message however a chat wraps or quotes it. *No picture to post*: a QR code in a
  picture can only be scanned off another screen, and the picture's words can't be pasted; the
  message does both jobs. *No web page*: see above.
- **The builder** (`src/ui/planbuilder.js`, its logic in `src/customplan.js`). The picker is a windowed
  list (only the rows near the screen are drawn) with Suggested at the top (`suggest()`: moves for the
  day's muscles and for the week's gaps, at the person's level, never one the day holds under another
  ladder), muscle chips and a Filters menu (kit, from each move's `kit` and the person's own, and "Only
  what I can do"), a forgiving search (spaces, hyphens, plurals, one letter off; a word under 4
  letters only matches word starts) and a tray of the day's exercises with Undo. The day changes once,
  as the sheet closes. A new exercise gets sets from the goals' tiers and reps from the person's level
  on its ladder (`defaults`, `itemFor`); Replace lists the closest moves first (`similar()`). A plan's
  page shows its week by muscle (`weekSets()`: sets a week against `S.vol`), and New plan offers Full
  body, Upper and lower, Push, pull, legs and No equipment (`templates()`), fitted to the person's
  minutes. `test/customplan.mjs` and `test/ui-customplan.mjs` cover them.
- **Build me a plan** (`src/planbuild.js`). `wishes()` reads the request with Tailor's rules plus the
  split and the time, and the sheet's three quick choices (`choices()`: what you want most, how it
  should feel, what to leave out, each already set from what the app knows). `generate()` has the
  brain plan a week for a copy of the person with those wishes and turns it into a plan, so it only
  holds moves they can do; `build()` brings that draft inside the rules below and puts the app's own
  reasons on it. With Claude on (`GH.ai.json`, a JSON schema) or an on-device model (a GBNF grammar),
  a model then renames, regroups and re-picks from `allowedMoves()` (the person's level on each
  ladder and the rungs either side; the stand-in and practice ladders only when the draft uses them).
- **The rules for this person** (`rules()`; the prompts state them, `accept()` checks them). From the
  research in `research_notes/Personalizing home workout plans/`: the exercises a day their minutes
  hold (2 to 3 in up to 12 minutes, 3 to 5 in 20, 4 to 6 in 30, 5 to 8 in 45, 6 to 9 beyond: the
  app's own table); 1 to 4 sets of one exercise in a day (3 when they asked for easy to keep up,
  and from 60, which also stops sets 2 to 3 reps short), and past that a second exercise for a goal
  muscle, up to 10 sets of one muscle in a session (legs, several muscles here, aside); each move's
  own rep range (`brain.rangeFor`), up to 30 where their weights are light for them; at most 60
  crunch-type reps in a session (`BUILD.flexion`: the crunch ladder, reverse crunches, leg raises,
  V-ups); each goal muscle's weekly sets between the engine's floor and cap (`brain.programFor`),
  at most 18 for abs and 20 for arms, where more adds little, and 12 when they eat little protein,
  since more sets don't make up for food, on at least 2 days; every other muscle the draft trains 4
  to 30 sets a week; goal muscles first, abs and core last. The numbers that come from the engine
  follow it when it changes, and so do the words for effort (`GH.person.effort`, from
  `brain.effortFor`).
- **The checks.** `accept()` keeps a model's answer only if it's a valid plan of moves this person
  can do. `tidy()` puts right what it safely can: sets past the most go to a second exercise for a
  goal muscle or just go, reps come back inside each move's range, a muscle's second exercise is
  folded into its first when the day has more exercises than the time holds (and wouldn't run
  longer for it), a muscle's sets in a day and the crunch-type reps come down to their limits,
  goal muscles go first. A take that cuts what they asked to focus on below two thirds of the
  draft's sets is turned down there and then, before any repair. Then a goal muscle on too few days
  gets the draft's exercise back; every muscle gives up what's past its weekly ceiling; each day is
  fitted to the time asked for (sets come off the move with the most to spare, a muscle's at its
  weekly floor last, and the lighter side of pushing and pulling last while the plan is no better
  balanced than the draft); a muscle below its floor gets sets back where a day has the time and
  the room, or, for one the model's answer trains, the draft's exercise back on a day it was left
  off; and the plan review's checks still hold: every muscle group keeps at least half its weekly
  sets, the focus groups two thirds, and pulling still balances pushing. In Improve, sets come off
  what the model changed before what the person had. Each limit is read against the draft too (a model isn't asked for
  more than the engine's own draft manages, and the draft is brought inside a day's limits before
  it's shown), and anything else keeps the draft. `refine()` returns what was put right as
  `fixes`, in plain words, and the sheet lists them.
- **Why it's yours.** A built plan says why it's this person's: `plan.why` and `day.why`. Claude
  writes them (the schema asks for the reasons first, each `{ fact, line }` naming a fact it was
  given by `GH.person`'s id); the on-device model picks from the app's own (`ownWhy()`, by `b1`,
  `b2`…, so a small model writes no free text but the names); with no model the app's own stand.
  Every line goes through `say()`: one line in the app's voice (plain characters, no dash as
  punctuation, a capital and a full stop), within its length, every number one the model was sent or
  the plan's own, nothing `keepSafe` leaves out, no promise, and no fact the model wasn't given
  (`NAMES`: words for eating, sleep, build, joints, what they've done and so on, each allowed only
  when that fact went). A line that fails is dropped and the app's own stands in. The sheet shows
  them (Why it's yours), the plan keeps them and its page shows them (Why this plan).
- **Sizes.** Claude's request is at most about 9,000 characters before its summary (moves leave the
  end of the list until it fits), under 12,000 with it. The on-device model gets 60 moves at most
  and about 6,500 characters, which with its answer (24 tokens for each exercise a day may hold)
  fits the 4,096-token models. A model with less memory (the older 2,048-token ones) gets the short
  form (`deviceAsk`, `compactMoves`): the draft's moves and their neighbours on each ladder, 24 at
  most, and fewer facts, about 4,400 characters; one that can't hold even that isn't asked. Both
  are counted at 3 characters a token, as `llm.js` does. `test/person.mjs` checks the sizes, and
  `test/llm.mjs` runs both forms and the plan check through llama.cpp under their grammars.

## Notifications

A reminder on workout days, a walk or run on a rest day, a badge waiting to be opened, a word the
morning after a good night, a gentle note after a few days away and, only for someone who asked
for it, a weekly one to take the next progress photo. All local: no server, no push
service, nothing sent anywhere. Set-up turns them on for someone new as it ends: its last screen says
so over the button that finishes it, and on Android 13 and newer Android asks for the permission as
that's tapped, once, with set-up still showing (`U.notifySetupAsk`, `U.notifySetupDone` in
`src/ui/notify.js`); a no leaves them off with nothing asking again. Someone set up before keeps what
they have (`brain.js`'s default and the store's migration are off), and if that's off, a one-time
card on Today asks (once they've done a workout and had the tour). Settings, Notifications, has a
switch per kind and the reminder time.

**The page plans, Android delivers.** `src/notify.js` (`GH.notify`, a chunk) is a pure planner:
`plan(S, now, o)` works out the next six weeks from the plan as Plan shows it (`GH.planWeek`), what's
done, walks and runs (recorded here or from Health Connect), sleep from Health Connect, badges
(`GH.achievements.unopened`, else `unseen`), the settings (`S.profile.prefs.notify`) and what
Android posted lately (`o.sent`, `o.lastPosted`). Each time the app goes to the background (the page
hidden, or Android's pause) and each time it opens, `src/ui/notify.js` hands the whole schedule to
Android (`AndroidBridge.notifySchedule`), which replaces the last one. So it always follows what the
person just did, and when they stop opening the app the schedule from their last visit plays out:
that's the back-off, with no page running. The rules (`test/notify.mjs`, in any time zone):

- One a day at most, by priority: badge, workout, sleep, move, comeback. Never 9:30 pm to 8 am, nor in
  the 15 minutes after the app is left; nothing more today during a workout or once one went out.
- workout: a planned day not done yet ("Chest, arms and abs, 25 min"), at the reminder time: 30
  minutes before the usual start (the median of 4 weeks, 8 am to 8 pm), else 6 pm, or the time set.
- move: a rest or light day, twice a week at most: their habit ("Saturday run?", 3 days on that
  weekday in 8 weeks, one in the last 3, half an hour before they usually set off, so not for a 7 am
  run), else a walk; not once they've walked or recorded something that day.
- badge: two hours after the app is left, or the next morning at 9; once per badge.
- sleep: a question for a rest day's morning, when the watch puts sleep in Health Connect and the
  background sync runs. Android answers it then: the night (sessions ended since the day began, from
  the sync's last read, which `HealthSync` hands to `Notifier.sleepRead`) against the page's tiers
  (above the week's best, or half an hour over the usual; 7 to 11 hours), looking again every 20
  minutes until a read has the night. Only good news; otherwise the day's walk (`alt`) goes instead.
- comeback: days 3, 10, 17, 24, 31, 38 and 45 after the last open, each worded differently, then
  nothing. The everyday kinds come only within 2 days of the last open.
- photo: the one kind that's off until asked for (`OPT_IN`; the Photos page's switch, or its row in
  Settings). Once a week, on the weekday and at the time of the person's last photo
  (`prefs.notify.photoAt`, "same day, same light"), this week's and next week's, not in a week with
  a photo in the four days before (`o.photoLast`, which `src/ui/notify.js` reads from the names of
  the app's photo files: photos aren't in the state). It comes before a workout reminder on the same
  day and says the workout's ready too. Turned on from the Photos page with notifications off, they
  come on for this kind alone (`U.notifyKindOn`). Its tap opens Photos.

**Android** (`Notifier.java`, `NotifyReceiver.java`) checks what the page sends (64 KB, 60 items,
plain ids, known kinds and screens, short texts, times ahead and within two months), keeps it in the
`notify` preferences (out of backups) and sets one alarm, for the soonest item: `setWindow`, inexact,
so no exact-alarm permission, and while the phone dozes it waits for it to wake. It's set again after
each item, a restart and an update. In another time zone every item moves to the same time on the clock
there (`NotifyTime.sameClock`, on `TIMEZONE_CHANGED`, with the zone they were planned in kept beside
them), without the app being opened. At its time an item is dropped if one went out today, it's quiet
hours, the app is on screen, an activity records (a walk also waits for a day with none recorded), or
Android has its kind off (a channel per kind) or it's two hours late. One notification shows at a
time, and each goes once it's out of date. `POST_NOTIFICATIONS` (Android 13+) is asked for at the end
of set-up and when they're turned on (`notifyRequest`, answered with `__gh.onNotifyPermission`);
after a no, Settings opens Android's settings for them. A tap opens its screen the way a plan link
does (a workout's Start opens it the way the widget's does, and In an hour, which isn't there when
that would be after 9:30 pm, puts it off once: it comes back whatever else went out today, unless the
workout has been started or done): `notifyTap()` for the one the app was started from, `__gh.onNotifyTap` while it runs. A badge's
opens Badges with what's still sealed coming up over it, ready to be opened (`openRoute` in
`src/ui/core.js`). The workout's own notification, with the lock-screen controls, isn't one of
these: it's `LiveService`'s, on a channel of its own (see While you train).
`test/ui-notify.mjs` covers the card, Settings, taps and the hand-off against a stand-in
(`test/fixtures.mjs`); compile the Java as `build-apk.sh` does.

## Widgets

Two home-screen widgets, Android only: **Next workout** (three cells by one to begin with, from two
by one to about four by two) says when the next workout is and what it is ("Today · 20 min" over
"Arms and abs", "Tomorrow", "Thu"), "Done today" with what's next, and the streak; a tap opens the
app on Today, and Start (Resume, with one under way) opens today's workout. **This week** (four by
one) has the week's seven days, Monday first (done, to come, rest, missed, today's picked out) and
the streak. Settings, Widgets (in the Android app) has their look and an Add button for each where
the home screen can be asked (`AppWidgetManager.requestPinAppWidget`), and says how it's done by
hand anywhere else.

**The page works out, Android draws.** The app's state is the page's, and a widget has to be right
with no page running, so the page hands Android a snapshot (`src/widget.js`, `GH.widget.snapshot`, a
chunk that loads 1.2 s after launch, only in an app with widgets) through
`AndroidBridge.widgetSnapshot(json)`:

```
{ v: 1, at, key, state: 'ok' | 'setup' | 'off', from: <day number of days[0]>, roll: <the hour a day
  starts>, units, look: 'frosted' | 'clear' | 'solid',
  days: [{ kind: 'workout' | 'done' | 'light' | 'rest' | 'none', title?, min?, active?,
           next?: { in, title, min }, streak, week: 'ddwlwrr' }, … 14 of them ] }
```

Each of the 14 days is that day **as the app would show it then, if it isn't opened before**: not
one list counted down. A workout that isn't done moves on a day in the app, the week's last ones
drop off and the streak ends after a second miss, so Thursday's entry comes from Thursday's own
calendar (`GH.planWeek(S, thursday)`), with its own streak and week (`d` done, `L` a light day done,
`w` to come, `l` light, `r` rest, `m` missed, `f` missed with the streak kept, `-` before the plan).
`test/widget.mjs` holds each entry against a snapshot made on that day. Minutes are the session's as
Plan builds it (today's as Today shows it); sessions are only built for this week and the next, and
a later week takes the same day of the plan from one of those. The work is kept by the plan's own
stamp (`GH.brain.stateStamp`), a day's entry a piece, so it's done in idle moments (never under the
player or set-up) and a second ask costs nothing.

The hand-off: 3 s after a saved change (`gh-change`), when the app comes back, and at once as it's
left (the page hidden, or Android's pause), so the home screen is right by the time it shows.
Nothing is worked out when the snapshot's key (the day, the look, the plan's stamp, today's
readiness) is the one Android has (`widgetState().key`), which is also how a relaunch costs nothing,
and nothing is sent when a new key holds the same days. Reset everything forgets it
(`widgetSnapshot('')`).

**Android** (`Widgets.java`) checks what it's given (`WidgetData.clean`: 16 KB, 14 days, known
kinds and looks, one-line names of 60 characters, numbers within bounds; a day that isn't right
becomes a rest day rather than the lot being dropped), keeps it in the `widgets` preferences (out of
backups) and draws both widgets from it. `WidgetLogic.java` finds today's entry and puts it in
words. It uses nothing of Android, and `test/widget.mjs` runs it on this machine's JVM
(`test/java/WidgetLogicTest.java`): its day against the page's (`GH.brain.dayOf`: the local date,
the day's start earlier, 4 am unless changed) in 13 time zones across clock changes, the year's end
and a leap day, and its words. A day with no entry (the app not opened for 14 days, or the clock set
back) says "Open to refresh" rather than what may no longer be true; no plan yet and workouts off
have their own words, and so has a widget placed before the app has handed anything over (right
after the update that brought widgets): "Open to see your plan", not "Set up your plan". With no
workout to name, the small widget gives what it says both of its lines (13 sp in the narrowest).

They're drawn again: when a snapshot comes; when one is added or resized; as the app's day turns
over (one alarm, `setWindow` on `RTC`: inexact within ten minutes, no exact-alarm permission, and it
doesn't wake the phone; `WidgetReceiver`); when the clock or the time zone is set; after a restart
and an update (alarms are gone then); and every three hours by Android itself
(`updatePeriodMillis`), in case the alarm was lost. The receivers aren't exported: Android's own
broadcasts reach them, and nothing else needs to.

**The look.** RemoteViews can't blur what's behind them, so the three looks are alpha and shade:
Frosted is the app's glass fill at 80% (78% in dark) with a hairline rim, which keeps secondary
words at 4.5:1 over the darkest or brightest wallpaper; Clear is the words over the wallpaper
itself, on a faint veil; Solid is the app's card. Each look is a layout of its own
(`res/layout/widget_next_frosted.xml` …) that is only its panel and a theme
(`android:theme="@style/WidgetLook.Frosted"`) over the shared content (`widget_next.xml`,
`widget_week.xml`): the theme sets the inks (`?attr/wInk`, `wInk2`, `wShadow`, `wFlame`) and the
Week widget's mark colours (`wDone`, `wDoneTick`, `wToday`), which the marks (`widget_mark_*`,
`widget_today`) take from it, so one set of marks suits every look. Colours are the app's
(`res/values/widget.xml`, dark in `values-night/`), read by the home screen as it draws, so a
widget follows the phone's theme without being drawn again; nothing is coloured from code. The
corner is the home screen's own on Android 12 and newer (`values-v31`), and the root is
`@android:id/background`. Start is the app's blue into mint.

Clear has two layouts. Its words are white with a soft shadow on a 25% dark veil
(`widget_*_clear.xml`), and dark with a faint light glow on a 25% light veil over a light wallpaper
(`widget_*_clear_light.xml`, `WidgetLook.ClearLight`). The page can't see the wallpaper, so the home
screen picks: `Widgets.views` offers it the second layout (`RemoteViews.setLightBackgroundLayoutId`,
Android 10 and newer), and a home screen that knows its wallpaper wants dark text uses it
(`AppWidgetHostView.setOnLightBackground`: Pixel's and others built on Android's Launcher3 do, from
the wallpaper's own colour hints, and switch as the wallpaper changes, with nothing drawn again by
the app). Everything `Widgets.java` sets applies to either layout, which is why the marks are
coloured by the theme and not chosen from code. Where a home screen doesn't say (Android 8 and 9,
and home screens that don't), Clear keeps its white words, which the veil and shadow keep readable
over a light or busy wallpaper, if less crisply than Frosted.

What a home screen can draw is narrow, and a mistake only shows when the widget is drawn, so two
things stand in for a phone. `test/widget.mjs` reads the sources: layouts hold only `FrameLayout`,
`LinearLayout`, `TextView` and `ImageView` (a plain `View` or a `Space` would leave the widget
saying it can't load); every id, layout and drawable `Widgets.java` asks for by name is there (the
build has no R class, so a misspelt one would only fail on the phone); the only method set by name
is `setBackgroundResource`; pending intents are immutable; the receivers aren't exported. And `bash
scripts/check-widgets.sh [26 31 34]` draws them with Android's own code: Robolectric runs the
framework's `RemoteViews`, `LayoutInflater` and resources from the android-all jars (Android 14's is
the one the APK is compiled against; 26 and 31 fetch Android 8's and 12's), and
`test/java/WidgetInflateTest.java` inflates each look's layout the way a home screen does
(`RemoteViews.apply`, with its filter on what a widget may hold), in light and dark, applies what
`Widgets.java` sets for each state and size, and reads back the words, the inks, the marks' themed
colours, what shows and the taps, and Clear's light-wallpaper layout as a home screen that asks for
it draws it (`getDarkTextViews`); then places both widgets through `AppWidgetManager` and checks the
alarm and a tap's token. It needs Maven (for Robolectric, fetched once), so it isn't part of `npm
test` or CI: run it after changing a widget's resources or `Widgets.java`. It is not a phone: how a
real home screen sizes, clips and themes a widget still has to be looked at on one.

Sizes come from the widget's options (`OPTION_APPWIDGET_MIN_WIDTH`, `MAX_HEIGHT`, with the phone's
text size). Next workout's small line has the day, the minutes and then the streak ("Today · 25
min", the flame, "16"), so the name below it has all the widget's width but Start's: the small line
is only as wide as it needs, and its words are what's cut when it's tight. From 104 dp high the
name gets two lines and a third line comes under it; under 46 dp only the name shows. Start is round
from 140 dp wide and has its word from 280 dp; narrower than 140 dp there's no Start (a tap still
opens Today), and narrower than 200 dp no streak. The Week widget shows the streak from 220 dp and
its line on the week from 104 dp high.

To look at them, draw them over stand-in wallpapers: a scratch Robolectric test with
`@GraphicsMode(NATIVE)` that applies `Widgets.nextViews`/`weekViews` into a `Bitmap` (as
`WidgetInflateTest` applies them, plus `getDarkTextViews()` for Clear over a light wallpaper) gives
a true picture of the layouts, inks and alpha; only the home screen's own sizing and clipping is
missing.

**A tap** is a `PendingIntent` for `MainActivity` (`Widgets.ACTION_OPEN`, with `today` or `start`
and a token only this install's widgets carry, since the activity is exported and only a widget
should start a workout). It reaches the page as `__gh.onWidgetTap({target, id, at})`, or
`AndroidBridge.widgetTap()` for the one the app was started from (within a minute). Start runs
Today's own `startWorkout` when today has a workout to do or one under way, after anything that
opened by itself at launch is put away; otherwise it's Today.

`test/ui-widget.mjs` covers the page's side against a stand-in (the hand-off, Settings, taps).

## While you train

Two things a workout can do with the phone on the floor, both off until the person turns them on
(Settings, While you train, or the workout player's menu): a **voice coach** that says each move,
counts reps and holds and says when to switch sides, and **lock-screen controls**, a notification
with the move, its timer and Done and Pause. Nothing leaves the phone. They're offered once, as two
switches on the finish screen of the first workout after they came (`seen.liveAsk`, `src/ui/lazy.js`),
and never again, whatever the answer.

**The events (the contract with the player).** The player doesn't know either exists. At each
moment it calls `U.live(type, data)`, and it takes `U.player.command(name)`:

| type      | when                                   | data |
|-----------|----------------------------------------|------|
| `start`   | the workout begins or is resumed       | `{ title, steps, at }` (steps: how many, at: index now) |
| `step`    | a step comes on screen                 | `{ i, kind, name, side, reps, secs, set, of, load, cue, first, next }` |
| `count`   | once a second on a timed step or rest  | `{ left, of, rest }` (seconds left; rest: true during rest) |
| `switch`  | the changeover between sides begins    | `{ side, secs }` (the side coming up, seconds to change over) |
| `rest`    | rest begins                            | `{ secs, next, nextSide }` (next: the next step's name) |
| `restEnd` | rest ends (time up or skipped)         | `{ skipped }` |
| `pause`   | paused                                 | `{}` |
| `resume`  | resumed                                | `{}` |
| `done`    | the workout is finished and saved      | `{ title, minutes }` |
| `close`   | the player closes without finishing    | `{}` |

`kind` is `set`, `warmup`, `cooldown`, `interval` or `test`; `side` is `'L'`, `'R'` or null; `reps`
and `secs` are the target or null; `set` and `of` the set number (from 1) and how many; `load` a
short text like `10 lb`; `cue` the one instruction the screen shows; `first` true the first time this
person meets the move; `next` the name of the step after. All text is what the screen shows. The
order is always `start`, then for each step `step`, `count`..., (`switch`, `count`...), (`rest`,
`count`..., `restEnd`), then `done` or `close`. The commands are `next` (what the main button does
now), `pause` and `resume`; `command` answers false when one doesn't apply. The player works the same
with nothing listening, and the listener never changes the workout itself: it only sends commands.

Two things the listener makes of that, both optional for a player: a `step` may also carry the move's
`id` or its `tempo` (seconds a rep), which save looking the move up by its name; and when Android's
clock says a countdown ended with the page asleep, the listener asks `command('sync')`, for a player
that can look at its own clock on request (one that can't answers false, and nothing is lost but
time: see the end kept on Android, below).

**`U.live`** (`src/ui/core.js`) is all the page carries: with both parts off and the part not loaded
it only keeps the last `start` and `step` (for a part turned on mid-workout) and returns; otherwise
it loads the `live` chunk at the first event and hands every event over in order, with the time it
was sent (`U.liveEvent(type, data, t)`), the ones sent while the chunk loaded too. An error in the
part never reaches the player. `U.liveMenu` (`src/ui/lazy.js`) is the two rows the player's menu
shows ("Turn voice coach on"), and Settings' page draws its lists from the part (`U.livePage`).

**The coach** (`src/live.js`, `GH.live`) is the logic, with no page and no phone in it, so
`test/live.mjs` plays whole scripted workouts through it. `coach(o)` follows the events:
`event(type, data, t)`, then `next(t)` is the mouth (the one line to say now, or when to ask again),
`done(t, key)` says a line has ended, and `card(t)` is the notification. `script(events, o)` runs a
list of events through it with a voice that takes `est(text)` to say each line. What it says:

- a step: the move and the amount ("Single-arm curl, left arm, 12 reps."), less for the same move
  again ("Set 2, left arm, 12 reps.", "Last set, ...", and for its other side "Right arm, 12 reps.");
  a weight in words ("25 pounds", "10 pound dumbbells"); then the one cue, the first time (`first`,
  once a workout);
- reps counted at the move's own pace, where it has one (a way down and a way up, the moves the
  screen shows "Control 2 s · Drive 1 s" for; the pace is the figure's, `rep`'s times and holds),
  starting a moment after the move's line really ended (`done` moves the counts if the voice was
  quicker or slower than `est`);
- a clock: "Go" at its first count, "Halfway" from 28 s, "10 seconds" from 20 s, then "3", "2", "1".
  They're planned from where the end is, so they come on time even if the player's counts don't;
  each count can only bring the end earlier (a count can come late, never early), and a count more
  than a second and a half off is a new end (time added, a pause). A clock of under 5 s before the
  step's real one (a player's own get-ready 3-2-1) says nothing itself: "Go" comes with the real one;
- "Switch sides" (at `switch`, or with the other side's line when a player sends that side as the
  very next step), a rest ("Rest 45 seconds. Next: incline push-up.", and "10 seconds" before it
  ends), "Paused" and "Back to it", and a short finish ("Workout done. 24 minutes. Nice work.").

The mouth's rules: one line at a time; a line that couldn't start in its time is dropped, not said
late (a count waits 0.6 s, a move's line 6 s); each new moment drops what was still waiting from the
last one, and a pause or the player closing stops the line being said; nothing is said twice (each
line has a key; a step sent again is silent, a resumed workout says its step again but not a cue it
gave). `S.profile.prefs.live` holds the switches (`voice`, `lock`, and `moves`, `counts`, `cues` for
what it says); `GH.live.prefs(S)` reads them whatever is saved there.

**The page's side** (`src/ui/live.js`) speaks and shows. The voice is `AndroidBridge.liveSay(id,
text, hold)` in the app, else the browser's `speechSynthesis` where it exists, else nothing; the
next line goes only when the last is reported ended (`window.__gh.onLive('said', {id, ok, why})`).
The notification is `AndroidBridge.liveCard(json)`, sent when it changes (a countdown is its end
time, so a second passing sends nothing). Android calls back through `window.__gh.onLive(name,
arg)`: `next`, `pause` and `resume` are the notification's buttons and go to `U.player.command` (a
`next` the player turns down shows "Open the app to go on"; a `pause` it turns down takes the button
away); `said`; `tick` (Android's clock: a countdown's end, or a time the page asked to be woken at
with `liveWake`, which it does while the notification is up and the page is hidden, since its own
timers stall then); `ended` and `stopped` (below). The notification permission is asked for only
when the lock-screen controls are turned on (`notifyRequest`, as reminders ask).

**Android** (`LiveService.java`, and `ActivityVoice.java`, which the spoken splits share):

- *The voice.* Android's TextToSpeech, in English, as navigation guidance: it takes transient audio
  focus that lets other audio duck and gives it back when the line ends, or after the `hold` the
  page names when the next line is about to follow (between two counts, or within a second and a
  half: a count every few seconds would otherwise pump the music up and down). A line isn't said,
  and no focus is taken, while the media volume is at zero (`why: "muted"`). The engine starts as a
  workout opens (`liveVoice(true)`) and is let go a minute after its last line. From Android 15 an
  app is given audio focus only while it's the top app or runs a foreground service, of any type
  (neither the behavior change nor the audio focus guide names one). The player keeps the screen
  on, so the app is the top app unless the person locks the phone; then the music is turned down
  only while `LiveService` runs, that is with the lock-screen controls on. If the request is
  refused, the line is still said, over audio that isn't turned down. (Not yet checked on a phone.)
- *The notification.* One ongoing, public notification on its own quiet channel ("Workout in
  progress": no sound, on the lock screen in full): the move as its title, "Set 2 of 3 · 12 reps"
  and the side as its text, the step's place in the workout as its sub-text, and a hold's or a
  rest's countdown as the notification's own chronometer (`setUsesChronometer`,
  `setChronometerCountDown`, `setWhen(end)`), which keeps time with the page asleep. Its buttons
  (Done, Next or Skip rest; Pause or Resume) are drawn in the collapsed notification too, which is
  what a lock screen shows, by the media layout (`Notification.MediaStyle` with no media session:
  it stays an ordinary notification). They're broadcasts to `LiveService$Buttons`, not exported,
  through immutable PendingIntents that name the class; a tap on the notification opens the app as
  it is. What the page sends is checked (4 KB, 80-character texts, known button words, an end at
  most two hours ahead).
- *Staying alive.* It's a foreground service, started (`startService`, then `startForeground` at once)
  while the app is in front, which is the only time Android 12 and newer allow, and the only time a
  workout opens. It isn't `startForegroundService` (nor is `ActivityService`): that's a promise to
  reach `startForeground`, and a service Android refuses, or that's stopped on its way up, breaks it,
  for which Android ends the app. Refused, the notification shows without the service. From Android 14 a foreground service has to name a type
  the app declares, and each type has its own permission and, for some, a runtime permission that
  must already be granted:

  | type | fits? |
  |---|---|
  | `health` | The closest in name ("fitness apps such as exercise trackers"), but Android only starts it if the app holds a granted `ACTIVITY_RECOGNITION`, body-sensor or (Android 16) heart-rate permission, or declares `HIGH_SAMPLING_RATE_SENSORS`. A workout's timers use none of them. The app asks for physical activity only to count steps on a run, so most people haven't granted it, and asking for it here, or declaring a sensor rate it doesn't use, wouldn't be true. |
  | `mediaPlayback` | For audio that goes on in the background. With the voice off there's none. |
  | `shortService` | No permission at all, but it has to end within about three minutes. |
  | `specialUse` | What Android gives a real use the others don't cover. No runtime permission; the manifest says what it's for (`PROPERTY_SPECIAL_USE_FGS_SUBTYPE`), and Google Play reviews that by hand. **This one.** |

  So the manifest declares `FOREGROUND_SERVICE_SPECIAL_USE` and the service's type `specialUse`
  with its reason, and nothing new is asked of the person. On Android 8 to 13 the service starts
  with the manifest's type as it is (the type names nothing there); on 14 and newer with
  `FOREGROUND_SERVICE_TYPE_SPECIAL_USE`. If Android refuses the start (the app isn't in front), the
  same notification is posted without a service: it still shows, counts down and takes its buttons
  for as long as the app's process lives, and the next update made with the app in front starts the
  service. The service is never sticky. Everything stops, and the notification goes, when the page
  says the workout finished or closed (`{"on": false}`), when the page goes away (the activity
  destroyed, the renderer gone, the page unloading), when the app is swiped out of the recent apps
  (`onTaskRemoved`), when a button finds no page with a workout to answer it, and after 45 minutes
  with no countdown running and nothing from the page (the page hears `stopped`). A notification
  posted without the service would outlive a process Android ended, so it carries a time to go by
  itself (`setTimeoutAfter`, moved on by every update), and a new launch of the app clears any left.
- *The end, kept on Android.* The page's timers run late or not at all once it's hidden, so the
  countdown's end is Android's: a partial wake lock (`WAKE_LOCK`) is held until it (an hour at
  most, never without a time limit), the page is woken at the end (`tick`), and if it has sent
  nothing new a second and a half later Android says the line the page left for then ("Rest over.
  Incline push-up.", "Time"), or buzzes as an alarm when the voice is off or the volume is at zero
  and Vibration is on, shows "Rest over" or "Time is up" with no clock, and tells the page (`ended`).
  A page that's awake gets there first, so nothing is said twice; and when Android has said a
  rest's end with the next move's name, the page tells the coach (`ended(t)`), so that step's own
  line, when the player catches up within half a minute, leaves the name out ("Right arm, 10
  reps.").

`test/live.mjs` (in `npm test`) covers the coach on whole workouts with pauses, skips, time added, a
workout closed and resumed, a sleeping page and a slow voice, each setting, the notification at
every moment, and that the page, the bridge, `LiveService` and the manifest name the same methods,
words and types. `test/ui-live.mjs` runs the page against a stand-in for the Android side: Settings'
page, the permission, a workout driven from the notification's buttons, the player's menu, a plain
browser; `test/sweep.d/live.mjs` adds Settings' page and the player's menu to the sweep. None runs
Android: the service, the voice and the lock screen need a phone.

The player's calls are the lines marked `[live]` in `src/ui/player.js` (with `live()`,
`liveStep()` and `U.player` at the end of the file). It has no pause and no changeover between
sides, so it never sends `pause`, `resume` or `switch`, and answers false to a `pause` from the
notification (whose button then goes).

### Live heart rate

A watch or chest strap that shares its heart rate over Bluetooth shows it in the workout player and on
an activity's live screen, and the workout or activity keeps its graph. The person connects one in
Settings, While you train; from then on it connects by itself when a workout or an activity opens and
lets go when it ends. Without one nothing of this loads, and nothing is asked for.

**What it speaks.** Bluetooth's standard Heart Rate service (0x180D) and its measurement (0x2A37:
8 or 16 bits, with the skin contact bits; energy and RR intervals aren't used), plus the battery
level (0x180F) where there is one. That's what Pixel Watch 2 and newer (Connected Fitness in Quick
Settings), Garmin, Polar, COROS and some Huawei watches send once their sharing is on, and most
straps always. Galaxy Watch doesn't seem to send it by itself, so it needs a watch app that does.

**Android.** `HeartRateLogic.java` has no Android in it: reading a measurement, making a device's name
safe to show, the readings kept while the page sleeps (six hours at one a second), and the connection
as a state machine (`Link`: events and times in, what to do out). `HeartRate.java` does the Bluetooth
with the framework's own API. The states are `off`, `blocked` (Bluetooth off or not allowed),
`connecting`, `looking`, `live` and `waiting` (for the next try: 1, 2, 4, 8, 15, 30, then 60 s apart
for as long as it's wanted). It tries the address it knows, then looks for the device, then leaves a
connection open to Android (`autoConnect`) and looks again in turn. A watch can change its address:
where the remembered one is of that kind, the only device around with the same name is taken for it,
and two with the name never are. A connection silent for 45 s is made again.
- The bridge (`[hr]`, all behind `trusted()`): `hrState()`, `hrPaired()`, `hrRequest()` (the
  permissions), `hrBluetooth()` (Android asks to turn it on), `hrLook(on)` and `hrChoose(n)` (the list
  to pick from: devices go by a number, their address never reaches the page), `hrRun(on)` (a
  connection is wanted), `hrReadings(since)` (`[[t, bpm, contact], …]`) and `hrForget()`. Every
  change, and each reading, comes as `window.__gh.onHr(state)`, only while the app is in front.
- Permissions: `BLUETOOTH_SCAN` (`neverForLocation`) and `BLUETOOTH_CONNECT` from Android 12; before
  that `BLUETOOTH`, `BLUETOOTH_ADMIN` and location, which those versions need to find a Bluetooth
  device (and location switched on). Asked for only when Connect is tapped.
- It has no service of its own. With the screen off the connection lasts while `ActivityService`
  (recording) or `LiveService` (the lock-screen controls) keeps the app running; their notifications
  show the number too (`HeartRate.note()`). It's let go when the page is gone with nothing recording,
  or after 45 minutes without a word from the page.
- `heart_rate.xml` (the device's address and name) is out of every backup.

**The page.** `src/hr.js` is the logic, with no page and no phone in it (`test/hr.mjs`):
- `monitor()`: rates under 30 or over 230, with no skin contact, or further off than a heart can jump
  aren't taken (three in a row that agree are); the number is the mean of the last 4 s; after 10 s
  without a reading there's none ("No signal").
- `recorder()` keeps a session as means of 5 s (wider past an hour), saved with it as it goes
  (`S.active.hrs`, `S.actLive.hrs`); `stats()` makes `{ avg, max, hrMax, zones, pts, live: true }` of
  it with `GH.activity.hrStats`, 120 points at most, a gap counting for nothing. It goes on the
  workout's log as `hr` (the newest 60 keep `pts`) or the activity's.
- Zones are `zoneOf` of `hrMaxFor(age)`: none without an age, or when `GH.access.hrZones` says a
  condition or its medicine changes the heart rate (a heart condition, high blood pressure, type 2
  diabetes, a seated plan). Those people see the number alone: no zones, no hints, here and on an
  activity's summary.
- A hint is held against the session's own target: `aim` on a kind's rounds (`src/kinds.js`: `walk`,
  `easy`, `moderate`, `hard`, `brisk`, `fast`), with the shares in `AIM`. "Ease off a little" after
  15 s over it, "Go quicker if you can" after 40 s under a brisk or fast part. Strength sets have none.
- 13 or more over the estimated maximum, 20 s into a rest and for 10 s: one calm line (`REST_LINE`).
  Never an alarm.

`src/ui/hr.js` draws it. The player gives it three slots (`U.hrSlot('step' | 'rest' | 'note')`), which
are laid over its screen and take no room; it follows the player's events (`U.hrEvent`, from `U.live`).
`U.hrTile()` is an activity's tile, `U.hrDone(act, live)` adds the heart rate to a saved one,
`U.hrLog(day)` is a workout's graph (in its day on Plan) and `U.hrPage(S, k)` Settings' rows.
`src/ui/lazy.js` has the stand-ins that load the part.

**From Health Connect.** A workout of the last day with no heart rate is looked up there when the app
opens or comes back, and when its day is opened on Plan (`due`, `fill`: 8 times at most, 3 minutes
apart), for the time Health Connect is told it took (`workoutRecord`). Strength and every other kind
of session: that's how a Galaxy Watch's heart rate gets in, if Samsung Health recorded it. Heart rate
read live is saved to Health Connect with its workout or activity only with `WRITE_HEART_RATE` allowed
(asked for in Settings, While you train, or with the rest).

Heart rate is never part of what a model is told: `test/hr.mjs` compares what Claude is sent about the
same person with it and without, and reads the files that write to a model. `test/ui-hr.mjs` runs the
screens against a scripted watch (`test/hrfixture.mjs`), and `scripts/check-widgets.sh` runs
`HeartRate.java` on Android's own classes (`test/java/HeartRateTest.java`). None has a radio: finding, pairing, range and
battery need a phone and a real device.

## Badges

About 60 badges in ten categories and four tiers (bronze to platinum, Common to Very rare).
`src/achievements.js` (`GH.achievements`) is pure logic on the saved state (`test/achievements.mjs`):
what each takes, worked out from history, so a badge is dated the day it happened (the 10th
workout's, the day a streak reached 7). Once earned, a badge is kept for good: a broken streak or a
deleted log leaves it where it is. Badges that count the same thing further make a series
(`GH.achievements.SERIES`: 10, 25, 50 workouts...). `src/ui/badges.js` draws the medals (3D where
WebGL works, else one SVG each, the gradients in one shared set), the You tab's shelf, the gallery, a
badge's sheet and the reveal (`test/ui-badges.mjs`). A saved change is checked 800 ms later, only for
the categories it touched.

- **3D medals.** `src/engine/medal3d.js` builds each medal in three.js, in the 3D figure's chunk:
  its category's shape with a rounded rim (beaded from silver up), its enamel over a guilloché, the
  glyph and the number traced from a canvas into bevelled relief, its tier's metal (platinum with a
  pearly film), and an engraved back (tier, name, the day, the app). A locked one is the unminted
  blank: the same shape in grey, frosted metal, its design in a lighter one (readable at 68 px in both themes). Everything is made
  there, lit by a studio drawn into an environment map; it has a WebGL renderer of its own, which it
  hands back a few seconds after the last medal it drew.
- **Stills everywhere else.** The shelf, the gallery, Next up, the player's card and a sheet's medal
  until it's live show stills of the 3D medals, kept on the phone (IndexedDB, `gh-medals`, up to
  400) under `MEDAL_REV` (in badges.js: one more whenever a medal's look changes), the size, the
  theme, the badge and its tier or the blank. What's kept is read in once, 2 s after launch while
  it's idle, so a screen has them from its first frame without the chunk. A medal without one is its
  SVG and asks for it; `src/ui/badges3d.js` (in the chunk, which loads once medals missing a still
  have been on screen 2.5 s and it's quiet) draws them in quiet idle moments (`U.quiet`), only while
  their medals are on screen and no live medal is, encodes them in the background and writes them in
  batches; each fades in over its SVG. After a change of theme the other theme's still stands in
  until this one's is drawn. Without WebGL, or on a phone with less than 3 GB, the SVG medals stay.
  Reset everything deletes them.
- **Live where it counts.** A badge's sheet shows its medal live once its first frame is drawn
  (after the medal's own spring, fading over its still): a horizontal drag spins it, a flick spins on
  and settles on its face or its back, each turn over plays `tick`; at rest it sways slowly while
  the light sweeps across it, and a few degrees of the phone's tilt lean it (`deviceorientation`,
  only while the sheet is open). It draws at most 30 frames a second at rest and 60 while spun,
  nothing while covered, hidden or off screen, and stops swaying 30 s after the last touch; as its
  sheet starts to close it stops, and it goes once the sheet has slid away. In the
  reveal the medal freed from the capsule is the live one, spinning out with a flash of light (the
  three taps and their haptics as before); it rests there, and a page on its own spins by hand too.
  Reduced motion: a still and a fade.
- **Showing them off.** The You tab's shelf stands the sealed ones and then the best medals, rarest
  first, on a glass ledge; rarer medals glow more there and in the gallery. Next up lists each
  series' next tier with a pip for each badge in the series, and a badge's sheet shows its series
  and, once earned, the next one up and how far along it is. The share card has the 3D medal, drawn
  at the card's own size, with rays of its tier's colour behind it; its sheet also offers it square
  (the same card at four fifths) and as a story (the card in the middle of a taller glow), and Save
  beside Share (see Progress photos and posts).

- **Sealed until opened.** A badge is earned sealed: `S.achievements.earned[id]` is `{ day, at,
  opened: false }` (the record's v 2). `GH.achievements.unopened(S)` lists the ones still sealed,
  oldest first (what the reveal opens by default, and what a reminder can say is waiting), and
  `markOpened(S, id)` opens one for good. Sealed or not, a badge is earned: counted, dated and kept
  the same. Every badge earned before they came sealed counts as opened (`migrateOpened`, one of the
  store's migrations), as does what 1.6's first load finds in history, and `store.sanitize` takes
  an `opened` that isn't true or false as opened.
- **The capsule.** A sealed badge is a glass capsule in its tier's colours, sealed round its middle
  with a band of the tier's metal: its rarity shows, its name and medal don't. Like a medal it's an
  object, the same in light and dark. The toast for a new one says its tier and rarity ("Bronze ·
  Common", Open it), the workout's Next screen card shows its capsule dropping in, the You tab's card
  says how many are waiting ("2 badges to open") and shows them first, and the gallery shows each in
  its place, marked New, with its rarity and "Tap to open". A tap on any of them opens it in the
  reveal, and so does a badge's sheet asked for a sealed one.
- **Opening it.** In the reveal the capsule floats, bobbing gently, until it's tapped three times.
  The first tap wobbles it with a hairline crack (`wobble`); the second shakes it harder, with
  cracks of light and light leaking round it (`crack`); the third bursts it at its seam: the halves
  fly apart, light floods out, and the medal springs out with its burst (14 beads) and the `badge`
  haptic, then its name, tier, what it took, Share and Done rise in. It's opened, and saved, the
  moment it bursts. Several page as before, each sealed (and open at the second tap, not the third), with
  Open all: the page showing bursts, the
  rest spring in as their pages show. What a sealed page says and what it will say sit in the same
  place, so the sheet keeps its height as it opens. Reduced motion: one tap, and a fade. Increased
  contrast and reduced transparency (and Flat): the glass is a solid fill.
- **Cheap to show.** Everything moves by transform and opacity, so the compositor plays it. The
  capsule bobs only while its page is on screen (an IntersectionObserver), and stops when the sheet
  closes; on a page nothing moves forever (a sealed tile nudges twice as it first shows, and the You
  tab shakes a newly earned one awake once, with Refract's wiggle). Refract's click effect is off on
  the capsule (`data-rf-effect="none"`), whose round shape it filled with a grey disc.

## Progress photos and posts

Two parts that load when they're needed: `photos` (`src/photos.js`, `src/ui/photos.js`) and the
posts, which are in the share card's (`src/posts.js`, `src/ui/posts.js` after `sharecard.js`).
Progress has one row for the first (`U.photosRow`) and a Share button in its bar for the second;
the workout's finish has a plain Share under Done (`U.postBtn('workout')`, one hook in
`player.js`); a badge's sheet shares as before. All of those are stand-ins in `src/ui/lazy.js`.
There's no account, no server and no feed: a post is a picture, handed to the app the person
picks on Android's share sheet or saved to their gallery.

**Where photos are kept.** A photo is two JPEGs (1080 × 1440 at most, about 150 to 400 KB, and a
320 px high copy for lists) and nothing else. What's known about it is in its id, `<day><pose
letter><time added in base 36>`, so there's no index to keep or to fall out of step: the list is
the files' names. In the app they're files in `noBackupFilesDir/photos/` (`PhotoStore.java`,
through `AndroidBridge.photoSave`, `photoRead`, `photoList`, `photoDelete`, `photoClear`, base64
both ways, each call answering only the app's page): the app's own storage, which no other app
reads, not a cache (neither Android nor the WebView sweeps it, where a WebView's IndexedDB is the
browser's to evict when the phone runs low), and kept across updates. The manifest has
`allowBackup` on, with rules that back up the app's `file` domain when the backup is end-to-end
encrypted, and that's where `state.json` is; photos are deliberately not there. The no-backup
folder is left out of cloud backups and phone-to-phone transfers on every Android version,
whatever the rules say: the feature is "private, kept on your phone", Android's cloud backup stops
at 25 MB an app (a year of photos would take the state's backup down with it), and the privacy
policy can say plainly that they never leave unless shared. The cost is that they don't follow to
a new phone: Save a copy (to the gallery) is the way, and the page and the policy say so. In a
plain browser they're in a database of their own (`gh-photos`). They are never in the saved state
(so never in a backup, Copy my data, Claude's summary or the on-device coach's brief, which are
all made from it), never in localStorage. Delete removes one, the page's menu all, and Reset
everything all (`store.clear`, by the bridge's call and the database's name, whether or not the
part is in). `test/photos.mjs` checks all of that against a stand-in for the files; `test/security.mjs`
reads the Java.

**Taking one** (`openCamera`): a full sheet with the pose (front, side, back; a flexed arm for
someone whose goal is arms or who has one), the camera in a 3:4 viewfinder (`getUserMedia`, the
front camera first and mirrored like a mirror, Flip for the back one; the WebView grants video
only, to the app's page, as for the barcode scanner), a timer (3 s, 10 s or none) and the photo
to use or take again. The last photo in that pose shows over the live picture as its outline (a
Sobel pass over a small grey copy: white edges, clear elsewhere), as the photo itself, faint, or
not at all; with none yet, marks for head and feet. A front or a side photo taken leads to the
other if today doesn't have it. The camera stops as its sheet closes, while the photo is looked
at and whenever the app is left. Gallery is a file input: Android's own picker for one picture
(`onShowFileChooser` in `MainActivity.java`, `ACTION_GET_CONTENT`, no storage permission), brought
down to size on a canvas, with the day it's from to change.

**The lock** (Lock photos, a switch on the page, off until asked for). `PhotoLock.java` asks for the phone's own
unlock (`BiometricPrompt` with the PIN as its other way on Android 11 and newer, the PIN screen
before that), and until it says yes `photoRead` answers nothing, so no screen, compare or post can
show one. While they're open the window is `FLAG_SECURE`: nothing of it in screenshots or Recents.
They lock again as the page is left (`U.screens.photos.left`, a hook `core.js` calls for any screen
that has one) and a minute after the app is. Without a PIN or a fingerprint on the phone there's
nothing to lock with, and the switch says so. In a browser there's no lock.

**Seeing change.** The page is one pose's timeline, newest first. A photo's sheet has the weight
and measurements nearest its day (`GH.photos.facts`: a weigh-in within 3 days, each measurement
within a week), Compare, Save a copy and Delete. Compare is two dates of a pose side by side or
one over the other under a slider (a finger anywhere on it, or the arrow keys), with what changed
between the numbers as they're shown, and Make a post under them. Its Before and After dates are
two rows of chips (`data-hscroll`) that run to the sheet's edges and scroll sideways when there are
more than fit, so the sheet itself never does; each re-render scrolls the picked date into sight
(`showPicked`). The composer's row of layouts does the same on a small phone.

**Posts.** `GH.posts` makes each post's model from the state: a workout (its name, minutes, sets,
each exercise with its sets and reps, a streak line), a week (workouts done of those planned, a
mark for each day, minutes, sets, the streak), a milestone (a personal best, a level up, a
heavier weight) and a before and after (two photos, how far apart). `defaults()` is what shows
unless switched (and a route: an activity's line, distance, time and pace, from its summary's Share):
the weights lifted and the date are on; body weight, measurements and the name
are off, and a model made with one off doesn't hold that fact at all. A route can show where someone
lives, so its model holds no coordinates, only the line's shape in a box (`GH.posts.shape`), there's
never a map, its first and last 200 m are left off and a name the person gave it (it may be a place)
isn't used, until they switch either. `GH.postCard.draw` draws a
model square (1080 × 1080) or as a story (1080 × 1920, its words clear of the top 250 and the
bottom 270 px that story apps cover), light or dark, with the badge card's pieces
(`GH.shareCard.kit`). Every word goes through one pen (`tools().line`) that fits it to the width
it's given (smaller first, then an ellipsis; a number only ever gets smaller) and notes its box on
the canvas (`ghBoxes`); a list takes the rows there's room for and says "+3 more"
(`GH.posts.cap`); the photos and a milestone's mark take the room the words leave. The post is
drawn on a sheet of its own and set in the middle of the room there is, so a short one isn't
stranded at the top. The composer (`U.postCompose`) shows the very canvas that Share and Save
send, as a PNG: `GH.platform.shareImage` (the badge card's way out) or `U.imageSave`
(`AndroidBridge.imageSave`: MediaStore's Pictures/Gradient Health, no permission, Android 10 and
newer; older ones don't offer Save; a download in a browser). Nothing goes without one of those
two taps.

**Tests.** `test/photos.mjs` (what's kept, what's deleted, never in the state or what a coach is
told), `test/posts.mjs` (what each post holds, the defaults, the caps), `test/notify.mjs` (the
reminder) and `test/ui-posts.mjs`, on Chromium's fake camera (`--use-fake-device-for-media-stream`):
take, line up, gallery, compare, delete, the reminder, the composer from each way in, and every
layout drawn plain, with everything on and stretched (long names, twenty exercises, numbers in the
millions), checking each picture's size and that no word leaves its box or lands on another. At
360 px with the text at 130%, the composer and a compare with seven dates scroll only in their rows
of chips. `--shots=<dir>` saves them all to look at. `test/sweep.d/posts.mjs` adds the Photos page
(empty and with a timeline), a photo's sheet, compare (both ways), the camera's sheet with no
camera, and the composer on a before and after and on the week to `node test/sweep.mjs`; its
photos are in the browser's database, which outlives the sweep's reloads, so each screen clears
them first. None of the Android side runs here: compile the Java as
`build-apk.sh` does, and on a phone check the camera permission, the gallery picker, that photos
are still there after an update, Save to the gallery and the reminder.

## Updates

The APK (from GitHub or APKPure) updates itself from the release CI publishes, so a new version
doesn't wait for a store. Play's bundle doesn't: Play updates it.

- **version.json.** The `release` job writes it from the APK it just built (`scripts/version-json.mjs`:
  versionName and versionCode as aapt reads them, the APK's name, size and SHA-256, and the version's
  store text as `notes`) and publishes it with the APK and the bundle on the release tagged `latest`.
  The `build` job writes one for its test-key APK too, so a break shows before `main`.
- **The check** (`Updater.java`, `src/update.js`) reads
  `https://github.com/ShadowsDistant/gradient-health/releases/download/latest/version.json` over
  HTTPS, following redirects only to github.com and *.githubusercontent.com (64 KB at most, with
  timeouts), and compares its versionCode with the installed one. It runs by itself only once the
  person has said yes: the privacy policy promises nothing goes anywhere new without asking, so Today
  asks once (Check daily or Not now; from the day after set-up, after the reminders' question), and
  Settings, About, Check automatically changes the answer. Then it runs once a day (an hour after one
  that failed), a few seconds after the app opens or comes back, never before set-up, during a
  workout or while an activity records. The Check for updates row there checks by hand any time. A new version puts a card on Today, and Not now waits for
  the next one; a newer build of the same version is offered in Settings only. What the phone chose
  is kept in localStorage (`gh.v1.update`).
- **By itself on Wi-Fi.** With the daily check on, a new version it finds downloads by itself on a
  network that isn't counted (`AndroidBridge.updateWifi`, `GH.update.getting`), so the card says it's
  ready to install. Not one put away with Not now, nor within six hours of a download that stopped. It
  makes no sound and opens nothing, and installing still takes Install and Android's own screen.
- **Download and install.** Update reads version.json again, then downloads the APK to the cache
  (progress through `__gh.onUpdate`, Cancel, a cut-short download resumes with a Range request; 150
  MB at most). It's kept only at version.json's size and SHA-256, as this app at that versionCode,
  signed with the installed app's certificate; anything else is deleted, with the reason. Install
  writes the state, then hands the file to a `PackageInstaller` session, its bytes hashed again as
  they're written. Android answers through a `PendingIntent` to `Updater$Receiver` (not exported),
  which starts its confirmation screen; without "Install unknown apps", Settings opens there and the
  page carries on when the person comes back. Android closes the app while it replaces it.
- **Where nothing checks.** In a browser; when Google Play installed the app (installer
  `com.android.vending`); in the bundle, which `build-aab.sh` builds without
  `REQUEST_INSTALL_PACKAGES` (the app reads that as "updates come from the store"); and in a build
  signed with any key but the release key (`android/release-cert.sha256`), such as a test build.
  Settings says where updates come from instead.
- **Tests.** `test/update.mjs` (the page's rules, and version.json held to the Java's limits),
  `test/ui-update.mjs` (the rows, card, sheet and automatic check against a stand-in for
  `Updater.java`) and `test/security.mjs` (what's fetched and installed, the bundle's manifest, CI);
  compile the Java as `build-apk.sh` does.

## Publishing (Google Play and APKPure)

The app targets API 36 (what Play requires for new apps and updates from Aug 31, 2026) and handles
edge-to-edge and predictive back. Its only native code is the on-device coach's engine (arm64-v8a,
every library linked for 16 KB pages, as Play requires). The model files the coach downloads are data
the engine reads, not code.

### Signing

Every store build has to be signed with the same private key for as long as the app exists: an
update only installs over a build signed with the same key, and Android developer verification ties
the package name to that key's certificate.

- **The release key** is a PKCS12 keystore (RSA 4096, valid to 2056, alias `gradienthealth`) kept by
  the owner and in GitHub's secrets (below), never in the repository. Keep two copies of it
  and its password somewhere safe: a lost key means publishing a new app under a new name. Its
  certificate's SHA-256 is in `android/release-cert.sha256`, and `build-apk.sh` stops a release build
  signed with any other key, so a wrong secret can't publish an APK that won't update.
- **CI signs with it only on `main`**, in the `release` job, with these secrets. They belong in a
  GitHub environment named `release` that only `main` may use (Settings, Environments, New
  environment, Deployment branches: `main`), so a workflow edited on another branch can't read them:

  | Secret | Value |
  |---|---|
  | `RELEASE_KEYSTORE_B64` | the keystore, base64-encoded (`base64 -w0 gradient-health-release.jks`) |
  | `RELEASE_KEYSTORE_PASS` | its password |
  | `RELEASE_KEY_ALIAS` | `gradienthealth` |
  | `RELEASE_KEY_PASS` | the same password (PKCS12 keys share the keystore's) |

  Without them the `release` job stops: CI never publishes a "latest" that isn't release-signed.
  A private repository needs GitHub Pro, Team or Enterprise for environments. On GitHub Free the
  secrets stay repository secrets: the job's `main`-only condition still keeps branch builds from
  publishing, but a workflow edited on a branch could read them.
- **Locally**, `scripts/build-apk.sh` and `scripts/build-aab.sh` read the same values from
  `RELEASE_KEYSTORE` (a path), `RELEASE_KEYSTORE_PASS`, `RELEASE_KEY_ALIAS` and `RELEASE_KEY_PASS`.
  The passwords reach the signing tools through the environment or a private temporary file, never a
  command line. Each build prints the certificate's SHA-256.
- **The test key** (`android/gradient-health.keystore`, password `gradient-health`) is public. Builds
  signed with it are for trying the app only. A release-signed build won't install over one: copy
  your data first (Settings, Privacy and data, Copy my data), uninstall, install the release build, then Restore from a
  copy.

### Builds

Every push to `main` or a `claude/` branch runs `.github/workflows/android.yml`. Its `build` job runs
the tests and the web build, then `build-apk.sh` and `build-aab.sh` signed with the public test key,
and attaches both to the run as an artifact (kept 14 days) without publishing anything. Only on
`main`, the `release` job then builds the page again, with the parts that load on demand
(`dist/lazy/`, which isn't committed; `build-apk.sh` stops without it, and its log counts the files
it packed, and the exercise clips, which a build can do without), checks it against the committed page, and builds both packages with the release key and
one shared versionCode (minutes since 1970, so it only grows). Then it replaces the "latest" GitHub
release. So only merged,
reviewed code is ever release-signed. The `.apk` is for APKPure and direct installs; the `.aab`
(Android App Bundle) is the upload for Google Play, which doesn't take APKs for new apps.
The release's notes start with What's new in the version, from its entry in `src/data/changelog.js`
(`scripts/release-notes.mjs`), with the entry's `store` text folded underneath for a store's What's
new field, then the commit, versionCode and signing key. So a new version needs a changelog entry
with a `store` text of 500 characters at most (Play's limit); `test/release.mjs` checks both.
`build-aab.sh` needs the Android SDK's `aapt2` and a platform `android.jar`, which the CI runner has,
plus `bundletool`, which it downloads from Google's GitHub release and checks against a pinned
SHA-256.

### Google Play

1. **Developer account.** A personal account made after Nov 13, 2023 has to run a closed test with at
   least 12 testers for 14 days before production. Start that early.
2. **Create the app** with package `com.shadowsdistant.gradienthealth`.
3. **Play App Signing.** Choose to use your own key and upload the release key with the PEPK tool the
   Console gives you ("Export and upload a key from a Java keystore"). Play then signs what it serves
   with the same key as the APKPure build, so people can move between the two without reinstalling.
   The same key uploads the bundles.
4. **Health apps declaration** (App content). Pick the features: activity and fitness, nutrition and
   weight management, sleep. Live heart rate is part of activity and fitness: the app shows it and
   diagnoses nothing, so it isn't a medical device feature. Describe the optional Claude transfer: it only happens after the person
   allows it on a screen that lists what's sent (`U.claudeConsent`).
5. **Health Connect permissions declaration.** One justification per data type, with the reasons the
   privacy page gives: reads of steps, sleep, weight, height, body fat, heart rate, resting heart
   rate, HRV, exercise, active and total calories burned, distance and nutrition, and writes of
   exercise, exercise routes, distance, active calories, heart rate and nutrition. Heart rate is written
   only when the app read it live from a watch or strap the person connected, with the workout or
   activity it belongs to; it's read for a resting heart rate estimate and for the graph of a workout
   or activity a watch recorded. Total calories, routes,
   distance and active calories are for outdoor activities: the summary shows total calories, and a
   saved run, walk, hike or ride goes to Health Connect with its route, plus distance and calories
   when no watch recorded them. **Background reads** (`READ_HEALTH_DATA_IN_BACKGROUND`) have their
   own justification: the app reads the last two days every 15 minutes while it's closed so the
   history and the plan's readiness have no gaps on days it isn't opened; the data stays on the
   phone, and the person can turn it off in Settings. Google reviews this separately; allow a few
   days.
6. **Other permissions.** `CAMERA` (scanning food barcodes and shared plan codes only, asked when
   Scan or Add a shared plan is tapped; the camera feature is declared not required), `INTERNET` (the optional Claude coach, Open Food Facts and the
   on-device model download), `ACCESS_NETWORK_STATE` (so a model download can wait for Wi-Fi),
   `ACCESS_FINE_LOCATION` and `ACCESS_COARSE_LOCATION` (an activity's route, only while one the person
   started records; no `ACCESS_BACKGROUND_LOCATION`, so no location declaration form),
   `ACTIVITY_RECOGNITION` (steps during an activity), `BLUETOOTH_SCAN` and `BLUETOOTH_CONNECT` (live
   heart rate from a watch or chest strap the person picks, asked for when they tap Connect; scanning
   is declared `neverForLocation` and filtered to the heart rate service; `BLUETOOTH` and
   `BLUETOOTH_ADMIN` stop at Android 11), `POST_NOTIFICATIONS` (the recording's
   notification, the workout's with the lock-screen controls on, and the reminders the person turns
   on, each asked for then), `WAKE_LOCK` (held only while a workout's countdown runs with the
   lock-screen controls on, so its end is said on time with the screen off) and
   `RECEIVE_BOOT_COMPLETED` (keeps the background sync's job and the reminders' alarm after a
   restart). The reminders use inexact alarms only, so there's no exact-alarm permission to declare.
7. **Foreground service declaration** (App content, Foreground service permissions).
   `FOREGROUND_SERVICE_LOCATION` for `ActivityService`: the use case is fitness tracking the person
   starts ("Record a run, walk, hike or ride: the route, distance and pace with the screen off"). It
   runs only while an activity records, shows an ongoing notification with Pause and Finish, and
   stops when the person finishes. Play asks for a short video of the flow: start an activity, lock
   the phone, show the notification, finish it.
   `FOREGROUND_SERVICE_SPECIAL_USE` for `LiveService` (see While you train for why no other type
   fits): pick "Other" and describe it as the manifest does ("A workout in progress: shows its move,
   its countdown and Done and Pause on the lock screen, and says or buzzes when a countdown ends").
   The form asks what the person loses if it's put off or interrupted (the timer's end isn't
   announced with the phone locked, and the lock-screen buttons stop answering), that it's started
   by the person (they turn the lock-screen controls on, then start a workout) and stoppable (it
   ends with the workout), and for a video: turn the controls on, start a workout, lock the phone,
   use Done and Pause on the lock screen, let a rest run out, finish. Google reviews special use by
   hand; if it's turned down, the fallback is the same notification without the service (delete the
   service's type and permission, and `launch()` in `LiveService.java`), which loses only the end
   announced with the phone locked.
8. **Privacy policy.** Play needs a public URL. [docs/PRIVACY.md](PRIVACY.md) has the text; host it
   somewhere public (GitHub Pages works) and link it in the listing and the Console.
9. **Data safety form.** Declare what the optional features send, as optional and for app
   functionality, encrypted in transit, with in-app deletion (Reset everything):
   - shared with Anthropic when Claude is on: health info and fitness info (averages and trends),
     personal info (an age range, and sex if given) and app activity (the questions asked);
   - shared with Open Food Facts when online food search is on: the search words and barcodes;
   - a workout plan someone shares goes only where they send it themselves (Android's share sheet, or
     a QR code on their screen), never through a server;
   - live heart rate is read from the person's own device over Bluetooth and processed only on the
     phone, so it isn't "collected" in the form's sense; it isn't in what Claude is sent either;
   - nothing else leaves the phone. The on-device model is a download from Hugging Face. Location
     (an activity's route) and the background Health Connect reads are processed only on the phone
     (Health Connect is on the phone too). One exception to weigh: with maps on, the map pieces of an
     activity's area (and, while one records, of where the person is) come from OpenFreeMap, which
     hints at roughly where they were. Declaring "Approximate location, shared, optional, for app
     functionality" is the cautious answer.
10. **AI-generated content.** Every AI answer (on-device or Claude), Claude's weekly report and its
    suggestions have a Report action that hides the item and keeps a local record. Sending a report to
    the developer opens a prefilled GitHub issue in the browser. Play's policy asks that people can
    report without leaving the app, so a reviewer may flag this. The fix is an endpoint you run: point
    `REPORT_URL` in `src/ui/healthtab.js` at it and send the report from the app.
11. **App content forms.** Target audience 13 and over (18 and over avoids the teen-specific
    questions), no ads, the content rating questionnaire, and App access notes: everything works
    without an account; Claude needs the person's own Anthropic API key, and the on-device model is
    an optional download of 0.5 to 2.7 GB.
12. **Store listing.** `docs/store/LISTING.md` has the short and full description, and `docs/store/`
    the feature graphic, icon and phone screenshots (`node scripts/store-assets.mjs` renders them).
13. **Release.** Upload `gradient-health.aab` from the latest CI release to internal testing, then the
    closed test, then production. For the release notes, paste the short What's new from the end of
    the CI release's What's new between `<en-US>` and `</en-US>`.

### APKPure

1. Sign up on APKPure's developer console and add the app with the same package name.
2. Upload `gradient-health.apk` from a release-signed CI build (the release notes say which key
   signed it). APKPure takes APKs up to 2 GB and reviews each upload by hand, usually in 24 to 48
   hours.
3. Every update must keep the package name and the signing key, or APKPure rejects it and phones
   won't install it over the old one.
4. With each update, paste the short What's new from the end of the CI release's What's new (or
   `node scripts/release-notes.mjs --store`) into APKPure's What's new field.

### Android developer verification

Certified Android phones are starting to install apps from verified developers only. Since Sep 30, 2026
that covers the taking-part stores in Brazil, Indonesia, Singapore and Thailand; during 2027 it comes
to every country and every source, a direct download from GitHub too
([Google's page](https://developer.android.com/developer-verification), no date for each country). After
that, an app that isn't registered needs a setting on the phone (developer mode, a restart and a day's
wait), and its updates fail without it.

In the Android Developer Console (or Play Console, if the account is there), verify your identity. Full
distribution costs $25 once; a free account reaches 50 devices that each say yes. Then register the package name `com.shadowsdistant.gradienthealth` with the release key's
certificate SHA-256 (from `keytool -list -v -keystore gradient-health-release.jks`, or printed by
each build).

### Large screens

From target SDK 36, Android ignores the portrait lock on screens 600 dp and wider, so tablets and
foldables get landscape too. `node test/sweep.mjs` includes a landscape tablet size.
