# The 3D figure's motion, authored in Blender

Every move's 3D figure plays keyframes solved here in Blender, headless, on a rig with the app
figure's own joints and segment lengths. The 2D poses in `src/data/moves.js` (and
`moves-access.js`) still say what a move is; the bake turns them into real 3D motion with planted
contacts, joint ranges, balance and each family's own corrections, and the app plays that
(`src/engine/motion.js`, from the data in `src/engine/motion-data.js`, inside the lazy 3D chunk).
A move without a bake (a kit swap no bake knows, a move added later) is lifted from the 2D picture
as before.

## Install Blender (once)

Either of these:

- **bpy from PyPI** (no Blender window, nothing else to install): Python 3.11 and
  `pip install bpy` (5.x). Use a virtual environment outside the repo, for example
  `python3.11 -m venv ~/.venvs/bpy && ~/.venvs/bpy/bin/pip install bpy`, then point the bake at it
  with `BLENDER_PYTHON=~/.venvs/bpy/bin/python`.
- **A full Blender** from blender.org (4.4 or newer; the bake is tested on 5.0): set
  `BLENDER=/path/to/blender`. The bake runs it with `-b --factory-startup --python`.

Blender, its venv and its caches stay out of the repo (`.gitignore` here keeps `__pycache__` and
`.blend` files out too).

## Rebake: one command

```sh
BLENDER_PYTHON=~/.venvs/bpy/bin/python npm run bake          # everything (about 3 minutes on 4 cores)
BLENDER_PYTHON=… node tools/blender/bake.mjs curl1,split     # only these families or entries
npm run build && npm test                                    # test/form.mjs is in npm test
```

`npm run bake` runs `tools/blender/bake.mjs`, which does three steps:

1. `export.mjs`: every bake entry (one per distinct motion source among the moves and their kit
   swaps: `curl1`, `kbCrunch@db`, `sitStandHands:sq_sts_hands_power`, …) as the app lifts it now,
   17 samples per path between two poses, into `build/blender/in/`.
2. `bake.py` in Blender (`--jobs=N` processes): builds the rig (`rig.py`), keys the poses, finds
   what's planted (`solve.py`), adds keys where the rig strays from the picture, then corrects the
   keys in rounds (`correct.py`, the family's `edits.py` edits) and solves again until nothing
   moves. Writes `build/blender/out/`. `--blend=<dir>` also saves each entry's `.blend` to open
   in Blender and look at.
3. `pack.mjs`: the app's data. Keys each path's poses as joint turns against their parents,
   quantised (1/16 cm, 0.03°) and stored as each key's change from the one before in a character or
   two, plus whatever more of the 17 solved poses it takes for playback to stay
   within 0.5 cm and 3°, into `src/engine/motion-data.js`, and what each bake was made from into
   `tools/blender/baked.json`.

CI has no Blender, so the baked data is committed. `test/form.mjs` fails when a bake is older than
what it was made from: the move's pose source, its family's `rig` and `cam` here, `limits.json`,
or the bake's own code (every character of `TOOL_FILES` in `lib.mjs`). Change any of them and
rebake before you commit.

## The rig

`rig.py`: pelvis (the root, at the hip centre), chest (turns about its own length only: the app's
trunk is one rigid piece that twists), head, shoulder joints that slide a few centimetres, upper
arm 29, forearm 25, hand, thigh 43, shin 42, foot, as `src/engine/pose.js` and
`src/engine/figure3d.js` have them. IK chains of two on the forearm and shin with pole targets for
the elbows and knees; elbows and knees are hinges between straight and 150°. A planted hand or
foot is held by its pivot ("piv.hdN"…) and copies its turn. Joint ranges: `limits.json` (the
bake keeps them, `test/form.mjs` checks them).

## What every bake gets (`correct.py`, `solve.py`)

- Contacts: a foot or hand that stays on the floor, a seat, a wall, a bar or the kit through a path
  is planted on one point (flat sole, ball or heel, palm, grip), the same point in every path that
  holds it, and never slides.
- Symmetric moves come out exactly mirrored; elbows and knees bend one way; wrists, ankles and hips
  stay in range; nothing goes through the floor; what's planted stays within reach; a figure
  standing on its feet alone keeps its weight over them.
- Smooth motion: a planted limb bends the same way all through a move; at the keys between two
  poses, free hands and feet turn evenly (no flip in the last frames), knees point the way the two
  ends' do, a foot that steps lifts straight off and comes straight down (no scuff), what was
  corrected at a path's ends carries into the keys between, and a quick flowing step (a burpee's
  drop) moves its hands and feet on a smooth line.

## Each family's source (`families/*.json`)

```json
"curl1": {
  "source": "NSCA Essentials of Strength Training and Conditioning 4th ed., ch. 15: …",
  "rules": [ { "say": "The elbow stays at the ribs", "m": "elbowOff.N", "hi": 6 }, … ],
  "rig": { "edits": [ { "op": "aim", "part": "uaN", "dir": [0.07, -1, 0.09], "pose": "*" }, … ] },
  "cam": [30, 12],
  "reviewed": "2026-12-15: side, front and three-quarter sheets at the start, middle and end",
  "notes": "what was wrong and what was fixed"
}
```

- `rules`: the form, measurable: a measure of `form.mjs` (`MEASURES`, `.N` or `.F` for a side)
  between `lo` and `hi`, in every frame (`when` left out), at a pose (`"when": "b"`), or as its
  `range`, `max` or `min` over the rep. Angles in degrees, lengths in cm. `"for": "imp_stamp"` keeps a
  rule to the one move of the family that's done that way. `footDrag.N` is how far a foot is drawn
  along the floor over the whole rep: give it to a move that steps. `source` names the coaching reference the
  rules come from.
- `rig.edits`: corrections to the family's key poses before the general pass (`edits.py` lists
  them: `aim`, `bend`, `wrist`, `ankle`, `turn`, `copy`, `hold`, `lean`, `head`, `move`, `sit`,
  `feet`, `reach`). `rig.free`: hands or feet never planted. `rig.smooth`: limb parts eased
  between their keys like the hands are.
- `cam`: the default camera `[azimuth, elevation]` in degrees, where the app's own pick doesn't
  show the movement best.
- `reviewed`: set only after looking at the family's before and after sheets against its rules.
- `open` (written by the ledger, `open.json` for families not reviewed yet): the general rules a
  family still breaks, which `test/form.mjs` allows until it's fixed.

Where a move breaks a rule, fix the motion here (an edit, or the general pass), not the rule.

`test/poses.mjs` holds the bakes to the drawings as well: a joint that moves more than 10 cm in the
drawing moves at least 45% as far in the bake, and at every hold no joint is more than 22 cm from
where the drawing has it. What a drawing says only with foreshortening (`sc`) doesn't reach the bake, so
a knee that should drop to the floor can stay up with every other rule kept. Say it with an edit here.
Where the bake is right and the drawing can't show it, name the joints there with the reason.

A foot that steps back onto its toes (a lunge, kneeling down) needs three things in the drawing: a pose on
the way with the foot lifted and its toes up, one where it has landed while the hips are still high, and
`fd` (the way the foot points: 90 is flat, 0 straight down) where it stands on its toes. `a` turns it
against the shin, which is level by then, so the toes end up behind him in the air. The stiff foot stands on
its tip: at 90 - `fd` = t degrees the ankle is 18.4 sin t + 6.2 cos t above the floor, and 18.4 cos t - 6.2
sin t behind the tip. Use those for both poses and the toes stay on one spot.

## Looking at it

```sh
node tools/blender/measure.mjs curl1 [elbowFlex.N,…] [--lift]   # every measure at each pose, the rules
npm run build && node tools/blender/sheets.mjs curl1,split --views=side,front,three-quarter --size=200x200 --per=2 --out=build/fig3d/review
node test/form.mjs [family,…] [--all]
node test/figure3d.mjs [move,…] --motion                         # the motion checks in Chromium
```

`sheets.mjs` draws each entry before (lifted from the 2D picture) and after (its bake), from each
view at the start, the middle and the end of its first step.

## Adding a family or a move

A new move whose motion source matches an existing bake plays it at once. A new pose, form or kit
swap has no bake until `npm run bake`, and `test/form.mjs` says so (until then the app lifts it).
Give the family a source with its rules here, rebake, measure, look at its sheets, then mark it
`reviewed`.

## The rendered figure

A realistic athlete, rendered with Cycles from the same bakes: his hands and feet are exactly where the
motion above puts them. What he's made of, with every licence, is in `ASSETS.md`.

```sh
python3.13 -m venv ~/.venvs/figure && ~/.venvs/figure/bin/pip install bpy==5.3.1 numpy scipy OpenEXR
export BLENDER_PYTHON=~/.venvs/figure/bin/python
# Once: his body (CC0, 50 MB; ASSETS.md has its checksum), then the character (a minute).
$BLENDER_PYTHON tools/blender/character.py human_base_meshes_bundle.blend build/figure/figure.blend
# Per move: the joints at every distinct picture, the pictures, the clip, and a look at it.
node tools/blender/frames.mjs curl1 --out=build/figure/in
$BLENDER_PYTHON tools/blender/render.py build/figure/figure.blend build/figure/in/curl1.json build/figure/out/curl1 --samples=8
$BLENDER_PYTHON tools/blender/pack_clip.py build/figure/out/curl1 build/figure/in/curl1.json build/figure/curl1.mp4
node tools/blender/compose.mjs clip build/figure/curl1.mp4 build/figure/in/curl1.json curl1-dark.mp4 --dark --skin=umber --shirt='#c92a2a'
node tools/blender/contact.mjs build/figure/figure.blend build/figure/in build/figure/sheets curl1 build/figure/sheets
```

`render.py` skips the pictures it finds, and `--frames=a-b` takes a range, so a run can stop and go on
and many machines can share the work. Everything needed is in the command: no window, no graphics card.
The same sources always build the same `figure.blend`. Make `drape.npz` once per move (any short run
does), and hand it to machines that share that move: it's most of a run's set-up time.

Everyone who stands is rendered at one size with his head at one height (`STAND`, `HEAD_Y` in
`render.py`), so he doesn't change size from one move to the next. Moves that reach overhead, and moves on
the floor, fit the frame on their own.

For a still to lay over another picture: `render.py --size=3840x2880 --pick=59 --rim=1.9` (more light from
behind, for a dark one), then `compose.mjs still … out.webp --clear`.

- **`frames.mjs`** asks the app's own figure for its joints at 30 pictures a second and keeps each
  distinct one once: the way up mostly shows the way down's pictures, and a hold is one picture.
- **`posing.py`** is his skeleton: where his joints are in the mesh, the fit to the app's segment
  lengths, and how one baked pose moves every bone. It adds what the bakes' stiff figure can't do: a
  bending spine and neck, shoulder blades, twist along the arms and thighs, toes that bend, palms and
  kneeling feet that lie flat, and fingers that close on a handle until they touch it.
- **`spine/*.json`** says how the back moves in a family: `pelvis` and `ribs` curl away from the bake's
  straight trunk at each pose (`floor.json` explains every number), a hand can rest on a chair
  (`hold`, `kit`), or stay where the bake has it and only take a shape (`hold` with just a `hand`, as
  round his own leg) or go on his hip (`"on": "hips"`). A source under an entry's own name (`kbBridge@db`) is for
  that entry alone. A family without one keeps a natural straight back.
- **`garments.py`** cuts the top and the shorts from his own surface and drapes them for every picture.
  The drape depends only on the poses, so loops close and the way back can reuse pictures.
  Every picture's cloth is settled by itself and then eased along the rep: settled on from the picture
  before, one bad fold is handed on to the rest.
  Skin more than `UNDER` inside an edge of the clothes isn't drawn (`character.hide_covered`; up the legs of
  the shorts, `UP_LEG`), and with an arm up `render.py` hides what of the bare arm folds back under the
  sleeve, whose hem stays a ring round it and never stands further off it than `SNUG`.
  In the fold of the hip the top lies over whatever is only just above it (`into_crease`).
- **What `render.py` does to the cloth of each picture as it's posed** (so a change here doesn't cost a new
  drape): folds too tight to draw are opened out, in the sleeves (`SLEEVE`) and where the top crosses the
  waistband behind him sooner than elsewhere (`iron`); the leg of the shorts lies on a thigh that's up against
  him instead of standing up in the fold as a corner (`lay_legs`, `ON_THIGH`); where the top goes in under
  the shorts the two meet along an even line (`meet`), and past that line it isn't drawn (`fold_away`); and
  shorts or skin that come out through the top go back under it (`tuck`), the shorts only as far as his thigh.
  Parts of the two that are more than `APART` from each other as he stands never count as covering each
  other: folded double, the front of his shorts comes near his back.
- **`render.py`'s `ease_joints`** gets one move's joints ready for him, for everything that poses him (the
  checks and the kit too). The bakes' limbs snap: one that locks straight stops dead a few pictures before
  the body, a foot lands from 10 cm up in one picture. Each joint is eased over 45 ms along the way the body
  goes (`ways`, `spread`): a picture the rep passes twice stays one picture, a planted foot stays down, and a
  limb that's nearly straight stretches a few millimetres instead of whipping its knee or elbow round.
- **`resting.py`** then lifts him until his own skin rests on the floor and not in it (he has more chest,
  thigh and hand than the bakes' figure: face down he was 5 cm deep), and lowers what should rest there and
  hangs over it: the hips he sits or lies on, the knees he kneels on, a foot or a free hand that stays put
  (`OVER`, `NEAR`). A hand that comes down there is laid flat, palm down.
- **Checks.** Nobody looks at every picture of 310 moves at full size; these do, without rendering, on him
  as he'll be drawn with his kit in his hands. `gates.py` runs them all, and a move that fails isn't rendered.
  - **`continuity.py figure.blend in [name …]`**: the moves where a bone jumps from one picture to the next.
    Fix the cause (here, or in the bake). Its limits are what shows at phone size (`SEEN`); a move that was
    looked at picture by picture and doesn't show goes in `LOOKED`, with how much it may change and why.
  - **`resting.py`'s `sunk` and `over`**: the moves where more than 1.5 cm of him is under the floor, or what
    should rest on it is more than 1.5 cm over it.
  - **`stands`**, in the same gate: wherever the rep stops him, each foot and its ball are within 1.5 cm of the
    floor or the kit under it, and no foot slides more than 2 cm while it's down. `UP` and `ALONG` name the
    moves whose feet are meant to be up, or to go along the floor, and why; `LOOKED` the ones left as they
    are, each with its own limit. A new move that holds a foot up, or slides one, belongs in there.
  - **`own.py figure.blend in [name …]`**: his hands on himself. `own.json` names every move where a hand rests
    on or holds his own body, and what it's on (his thigh, his head, his other arm): wherever the rep stops it
    has to be within 3 cm of that skin, with at most a quarter of it more than 1 cm in him. On the back of his
    head it's his fingers that count: with his hand under his chin, the heel of it is near enough. A move whose
    cue puts a hand on him belongs in there. A third value excuses a hand and says why. `--all` measures every
    hand of every move, those that only hang or swing too.
  - **`visible.py figure.blend in [name …]`**: the moves whose camera hides the muscle they're for, behind
    him or his kit, with a better camera to put in `views.json`; and those where his head comes within 3% of
    the top of the picture, or any of him within 1% of another edge.
  - **`clothes.py`**: the moves where skin or shorts would show through the top, where its outline turns a
    sharp corner, and where it's spiked, folded through itself or off his neck. It casts the clip camera's
    own rays, so its counts are in pixels of the clip. On its own it looks at four poses of a move; with
    `--every` it works the clothes out as the clip has them and looks at every picture, which is what finds
    a fault that only comes as he drops or folds quickly.
    **The hem rule** (`SLID`): bare thigh within 3 cm of the hem of a leg of the shorts doesn't count as skin
    through the cloth. A leg of the shorts rides up as the hip bends, as real ones do, so what's bare there
    is a hem that sits a little higher, and in the picture that's all it looks like. It's still counted by
    itself, as `hem`, and `gates.py` prints it. It has to go on from the skin of his leg in the picture: a
    patch of its own with cloth all round it, or with no hem near it, is skin through the cloth, and has the
    same limit as ever. **A hole** is the other way round: skin that should show in at the leg of the shorts
    and isn't drawn (`UP_LEG`), which leaves a black notch at the hem.
- **`views.json`**: `"family or move": [azimuth, elevation, "why"]`. 0 is in front of a front-view move and
  his right side in a side-view one (90 his front, -90 his back). Alike moves get alike cameras. The third
  value is only for a camera that can't show the muscle and shouldn't try (a step-touch works the side of
  the hip, but it's the step that has to be seen): it says so, and the check lets it be.
- **`muscles.py`** has the app's muscles in their real shapes; `render.py` lights the move's own.
- **`looks.py`** has the materials, the lights and the layers.
- **`pack_clip.py`** puts the neutral color beside its masks in one H.264 clip, and **`compose.mjs`**
  (`shade`) is the sum that gives it a skin tone, a shirt color, a theme and the glow. The app does the
  same sum per pixel. The glow is amber light added over cloth that darkens under it (blue first), so
  it never turns mauve or grey on the way out; its color and strength need no new render.

### The packed clip

What a player needs to know. `compose` and `shade` in `compose.mjs` are the reference: a player that gives
the same pixels is right.

**One frame** is six tiles, each a view of the same W x H picture (960 x 720, so the video is 1920 x 1080).
With u, v from 0 to 1 across the picture, y down:

| Tile | Where in the frame (0 to 1) | What it holds |
| --- | --- | --- |
| color | (u / 2, 2v / 3) | him lit, in neutral skin and a grey top, times his outline; stored 0.8 as bright |
| outline | (1/2 + u / 2, 2v / 3) | his coverage, and his shadow on the floor (where color is black) |
| skin, top, glow, shine | ((i + u) / 4, 2/3 + v / 3), i = 0 to 3 | half size: what takes the skin tone, the top's color, the working muscles; light reflected off the surface, stored 0.8 as bright |

The masks are grey: read the green channel, as it comes. Color and shine are sRGB-encoded: decode them,
then divide by 0.8. Keep every sample half a pixel inside its own tile, or the next one bleeds in. The
video is BT.709, limited range, 4:2:0, 30 frames a second, no sound.

**Before the sum** (`compose`): outline = clamp((a - 0.01) / 0.98), and where it's 0 there is nothing to
draw. Skin and top go through `crisp` (their edges back to the color's sharpness), skin also through
`skinAt` at its rim; top = top * (1 - skin); glow below 0.02 is 0. **The sum** (`shade`) is in linear light
and per pixel. It takes the skin and top as ratios to what they were rendered in (`BASE`, `lookOf`), adds
the glow, eases the highlights, and lays the result over the background. Encode as sRGB at the end.
To draw on a transparent canvas use `cutout`: the same over black, divided by the outline.

**Time.** Frame n of the clip is `loop[n]` of the move's `entry.json`: `step`, which step of the move's rep
it belongs to (`GH.pose.timeline`), and `g`, how hard the muscles work then, which is `level` in `shade`.
A step has round(ms x 30 / 1000) frames of moving, then round(hold x 30 / 1000) of holding. The clip is
one rep and closes on itself: play it round. A held position is one picture repeated. To slow down or
speed up a step, move through its frames at another pace; to dim the glow, lower `level`. Neither needs
another clip.

**Which clip.** A clip is a bake entry (`lib.mjs` `entries`), so several moves share one: `ids` in
`entry.json` lists them, with `@kit` for a kit swap, and `hash` is the motion it was made from
(`GH.motion.hashOf`). If the app's hash differs, the clip is out of date: draw the live figure.
The other side (`mirrored`) is the same clip flipped left to right.

**The camera** is in `scene.json`, for anything that has to sit exactly over the clip. In the app's space
(centimeters, x to the right of the screen, y up, z toward us):

```
target  T = 100 * (target[0], target[2], -target[1])      (scene.json has Blender's axes, in meters)
azimuth a, elevation e = view, in degrees; D = 100 * distance
camera  T + D * (sin a cos e, sin e, cos a cos e), looking at T, y up
lens    vertical field of view 2 * atan(18 / lens * H / W) = 21.24 degrees at 4:3
```

Mirrored: negate a and T's x. The whole picture is the whole frame, with nothing cropped, and every
standing move has the same D (542) and his head at the same height. `reach` is the part of the frame, from the
bottom left, that was rendered; the rest is empty.

### Kit

Everything he uses is made in code, at the sizes and places the app's own figure has it (`figure3d.js`,
`pose.js`): the hands and feet were baked against those.

- `equipment.py`: the materials, the dumbbell, kettlebell, chair and wall, and the tables `render.py`
  reads (`MAKERS`, `PROPS`, `MOVING`) by the app's type names.
- `kit_parts.py`: the shapes the rest is made of (rounded boxes and beams, lathed parts, pipes, pads).
  `kit_gym.py`, `kit_machines.py` and `kit_soft.py` build the kit from them.
- `kit_gear.py`: `Gear(d, …)` works out one move's kit for all its pictures before any is drawn. Bodies and
  hands differ a little from the app's figure, so it measures his own skin: his fists close on the bar
  (through the same `hold` a spine source uses), a pad comes to where his back is, a bar lies on his chest
  and not in it, a dumbbell goes past his hip and not through it, a taut band goes round him. Every picture
  has its own answer, eased along the way he moves. In the moves `ROUND` names, the fingers of both hands
  follow the turn of a kettlebell's handle; the others close as round a straight one.

A new type needs a `hold_<type>` or `prop_<type>` there (`machine_<kind>` for a machine), a maker in one
of the files above, and its name in `equipment.MOVING`. Each `Piece` says how the camera treats it: `him`
is framed with him, `in` stays inside the picture, `cut` may run out of it. Big kit stands behind him or is
cut down to what the move needs.

    python tools/blender/kit_check.py figure.blend in [name …] --all

measures every move with nothing rendered: how far each palm is from what it holds and each planted foot
from what it stands on, how deep any kit is inside him, or he in it, or under the floor, and whether
two of its flat faces lie in one plane (they'd render black; `kit_parts.apart` makes one of the two a
millimetre thinner). `gates.py` runs it, so a move that fails isn't rendered.

### Rendering on GitHub

The full set takes days on one machine, so GitHub's runners do it: `.github/workflows/render-figure.yml`,
started by pushing a change to `render-set.json` on a `claude/**` branch. `render-set.mjs` explains the
settings: which moves to check, which to render, how many samples, how many machines (20 at most).

1. **prep** builds the figure once, so every machine draws the same one, and runs `gates.py` on the moves
   to render: is their kit modelled and properly in his hands, are his hands on him where they should be, is he
   on the floor, not in it or over it, does anything jump, does the camera show the muscle. A move that fails
   is skipped and listed, unless `force` names it. The rest are shared out by how long they should take.
2. **render**: each machine takes its moves one at a time (`render_entry.py`): the clothes first, checked
   at every picture, then the pictures, then the clip. Each finished move is uploaded at once as
   `move-<name>`: a near-lossless `master.mp4` to encode the app's clips from, `rest.png` and `peak.png`,
   `strip.jpg` to look at, the camera and the timings. Running the failed jobs again skips what's uploaded.
3. **check** runs every gate over the moves in `check`, on 15 machines, with the clothes looked at in every
   picture, and **summary** writes what finished, what didn't and why, with the sizes, on the run's page and
   in `report-<label>`.

The same tools run here: `render_entry.py figure.blend in/curl1.json out/curl1` is one move from start to
finish, and `gates.py figure.blend in gates.json --clothes=every --jobs=4` every check.

`test/figureclip.mjs` checks the exporter, the spine sources, the cameras and `shade`, without Blender.
To change how he looks, change `looks.py`, `hair.py` or `garments.py` and build him again. To fix how a
move looks, change its `spine` source or camera here, or its bake above.
