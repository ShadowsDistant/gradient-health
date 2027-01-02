"""Finds where the rendered figure would jump: every bone's path, picture to picture, for any number of
moves, with nothing rendered (a second each, and some ten for one with kit).

  python continuity.py <figure.blend> <entries dir> [name …] [--top=40]

A jump is a bone whose speed changes, from one picture to the next, by more than half the pace around
it, and by more than can be seen (SEEN). The pace is the most it moves in the two pictures before and
the two after, not the step itself: a limb that leaps once and stops has no pace to hide in. He's posed
as render.py poses him, his hands on his kit. Run it before a render, and after any change to posing.py,
a spine source or a bake; a move listed here needs its cause fixed first. One that was looked at,
picture by picture, and can't be seen to jump may go in LOOKED with the reason.
"""
import glob
import json
import os
import sys

import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit_gear  # noqa: E402
from kit_gear import Entry  # noqa: E402, F401  (clothes.py takes it from here)
import posing  # noqa: E402

LIMIT = 1.5
# mm a picture. On a phone he stands some 210 points tall, so a point is 8.6 mm of him. A speed that
# changes by 12 puts the bone 6 off an even path, two thirds of a point, for a thirtieth of a second. A
# finger or a toe has fewer points to show it by, so it may be a whole one off.
SEEN = 12.0
SEEN_SMALL = 16.0
SMALL = ('thumb', 'index', 'middle', 'ring', 'pinky', 'toe')
# {move: (mm, why)}: moves that may change by that much, and no more.
LOOKED = {
    'birdDog': (13, 'the arm stops a picture sooner than the leg at the top, less than two points of a phone'),
    'march': (74, 'he stamps: the foot hits the floor at speed and stops dead there, and it comes toward the camera'),
    'heelDig': (24, 'a quick step: the knee that unlocks starts at once, three points of a phone in its first picture'),
    'heelToe': (24, 'the knee that unlocks starts at once, three points of a phone in its first picture, and goes on as fast'),
    'slam': (24, 'he reaches back with the ball and settles 2 cm forward as he stops, then throws it down'),
    'thruster': (27, 'the fingertips start down from overhead with the hands, which turn over as they go'),
    'hamWalk': (20, 'small quick steps on the heels: each foot stops where it lands'),
    'sitStandHands:sq_sts_hands_power': (18, 'he pushes off the seat fast, and the thumbs leave it last'),
    'standKneeCrunch': (16, 'the knee locks as the foot comes down, two points of a phone in its last picture'),
}


def ends(B):
    """Each bone by its far end and two points beside it, so a turn about its own length shows too."""
    return {b: (t, t + Vector((0.06, 0, 0)), t + Vector((0, 0.06, 0))) for b, (h, t) in posing.bones(B.R).items()}


def worst(g, tips):
    """The worst jump in a move's loop: (how bad, bone, picture, mm of change, speeds). g: its gear."""
    d = g.d
    S = [g.pose(i) for i in range(len(d['unique']))]
    loop = [p['f'] for p in d['loop']]
    n, out, looked = len(loop), (0.0,), LOOKED.get(d['name'], (0,))[0]
    for bone, pts in tips.items():
        seen = max(looked, SEEN_SMALL if bone.startswith(SMALL) else SEEN)
        X = np.array([[c for p in pts for c in S[i][bone] @ p] for i in loop]) * 1000
        v = np.roll(X, -1, 0) - X
        size = lambda a: np.linalg.norm(a.reshape(n, len(pts), 3), axis=2).max(1)
        change, speed = size(np.roll(v, -1, 0) - v), size(v)
        pace = np.maximum(4.0, 0.55 * np.maximum.reduce([np.roll(speed, 1), np.roll(speed, -1), np.roll(speed, 2), np.roll(speed, -2)]))
        bad = np.where(change > seen, change / pace, 0)
        t = int(bad.argmax())
        if bad[t] > out[0]:
            out = (float(bad[t]), bone, loop[(t + 1) % n], float(change[t]), float(speed[t]), float(speed[(t + 1) % n]))
    return out


def jump(g, tips):
    """What's wrong with a move, or None."""
    w = worst(g, tips)
    return f'{w[1]} by {w[3]:.0f} mm at picture {w[2]}' if w[0] > LIMIT else None


def main(argv):
    pos = [a for a in argv if not a.startswith('--')]
    opt = dict(a[2:].split('=', 1) for a in argv if a.startswith('--'))
    names = pos[2:] or [os.path.basename(f)[:-5] for f in sorted(glob.glob(os.path.join(pos[1], '*.json')))]
    bpy.ops.wm.open_mainfile(filepath=pos[0])
    B = posing.Body()
    skin, tips = kit_gear.Skin.of(B), ends(B)
    got = ((worst(kit_gear.alone(json.load(open(os.path.join(pos[1], n + '.json'))), B, skin), tips), n) for n in names)
    bad = sorted((w for w in got if w[0][0] > LIMIT), reverse=True)
    for w, n in bad[:int(opt.get('top', 40))]:
        print(f'{n:34s} {w[1]:10s} at picture {w[2]:3d}: {w[3]:5.0f} mm of change (speed {w[4]:.0f} to {w[5]:.0f} mm a picture)')
    print(f'{len(bad)} of {len(names)} moves jump')
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
