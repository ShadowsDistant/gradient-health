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
  `range`, `max` or `min` over the rep. Angles in degrees, lengths in cm. `source` names the
  coaching reference the rules come from.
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
