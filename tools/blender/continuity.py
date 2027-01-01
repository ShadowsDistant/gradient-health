"""Finds where the rendered figure would jump: every bone's path, picture to picture, for any number of
moves, with nothing rendered (all 310 in about 20 seconds).

  python continuity.py <entries dir> [name …] [--top=40]

A jump is a bone whose speed changes, from one picture to the next, by more than half the pace around
it (and by over 6 mm). Run it before a render, and after any change to posing.py, a spine source or a
bake; a move listed here needs its cause fixed first.
"""
import glob
import json
import os
import sys

import bpy  # noqa: F401  (mathutils comes with it)
import numpy as np
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import posing  # noqa: E402
import render  # noqa: E402

LIMIT = 1.5


class Entry:
    """What render.Stage needs of an entry to choose its hands, without a figure loaded."""

    def __init__(self, d):
        self.d = d


def worst(B, ends, d):
    """The worst jump in an entry's loop: (how bad, bone, picture, mm of change, speeds)."""
    render.ease_joints(d)
    hands = render.Stage._hands(Entry(d))
    S = [B.solve(u['j'], d['nRight'], d.get('spine'), u['pose'], hands[i], 0.0, render.feet_down(d, i)) for i, u in enumerate(d['unique'])]
    loop = [p['f'] for p in d['loop']]
    n, out = len(loop), (0.0,)
    for bone, pts in ends.items():
        X = np.array([[c for p in pts for c in S[i][bone] @ p] for i in loop]) * 1000
        v = np.roll(X, -1, 0) - X
        size = lambda a: np.linalg.norm(a.reshape(n, len(pts), 3), axis=2).max(1)
        change, speed = size(np.roll(v, -1, 0) - v), size(v)
        pace = np.maximum(4.0, 0.55 * np.maximum.reduce([np.roll(speed, 1), np.roll(speed, -1), np.roll(speed, 2), np.roll(speed, -2)]))
        bad = np.where(change > 6, change / pace, 0)
        t = int(bad.argmax())
        if bad[t] > out[0]:
            out = (float(bad[t]), bone, loop[(t + 1) % n], float(change[t]), float(speed[t]), float(speed[(t + 1) % n]))
    return out


def rows(src, names):
    """{name: worst()} for the moves that jump, and how many were looked at."""
    B = posing.Body()
    # Each bone by its far end and two points beside it, so a turn about its own length shows too.
    ends = {b: (t, t + Vector((0.06, 0, 0)), t + Vector((0, 0.06, 0))) for b, (h, t) in posing.bones(B.R).items()}
    out = {}
    for n in names:
        w = worst(B, ends, json.load(open(os.path.join(src, n + '.json'))))
        if w[0] > LIMIT:
            out[n] = w
    return out


def main(argv):
    pos = [a for a in argv if not a.startswith('--')]
    opt = dict(a[2:].split('=', 1) for a in argv if a.startswith('--'))
    names = pos[1:] or [os.path.basename(f)[:-5] for f in sorted(glob.glob(os.path.join(pos[0], '*.json')))]
    bad = sorted(((w, n) for n, w in rows(pos[0], names).items()), reverse=True)
    for w, n in bad[:int(opt.get('top', 40))]:
        print(f'{n:34s} {w[1]:10s} at picture {w[2]:3d}: {w[3]:5.0f} mm of change (speed {w[4]:.0f} to {w[5]:.0f} mm a picture)')
    print(f'{len(bad)} of {len(names)} moves jump')
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
