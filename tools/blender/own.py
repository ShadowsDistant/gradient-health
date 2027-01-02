"""His hands on himself, checked without rendering: nothing else looks at them. A hand that should hold his
shin can hang in the air beside it, and one on his thigh can be in it to the wrist.

  python own.py <figure.blend> <entries dir> [name …] [--all]

own.json names the moves where a hand rests on or holds his own body, by entry or by family, and what each
hand is on: {"N": ["thigh", "N"]} is his near hand on his near thigh (N and F as in the entries; ""
for what has none). Wherever the rep stops, such a hand is

  on it   less than OFF cm from that skin
  not in  no more than SUNK of it deeper than DEEP cm in him

A third value there says why one of them has to be otherwise, and that hand is only measured. --all
measures every hand of every move, those that hang or hold something too. gates.py runs this.
"""
import glob
import json
import os
import sys

import bpy  # noqa: F401  (it brings mathutils)
import numpy as np
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import garments  # noqa: E402
import kit_check  # noqa: E402
import kit_gear  # noqa: E402
import render  # noqa: E402

OFF, DEEP, SUNK = 3.0, 1.0, 0.25
# What a hand can be on: the parts of his skin (posing.py's bones).
ON = {'thigh': ('th',), 'shin': ('sn',), 'leg': ('th', 'sn'), 'foot': ('foot', 'toe'), 'arm': ('ua', 'fa'), 'belly': ('spine', 'ribs'),
      'trunk': ('pelvis', 'spine', 'ribs', 'clav', 'neck'), 'head': ('head', 'neck'), 'back of head': ('head', 'neck')}
FINGERS = ('index', 'middle', 'ring', 'pinky')


def behind(skin):
    """What of his skin is behind the middle of his head as he stands: his chin isn't the back of it."""
    y = skin.P[:, 1]  # (the figure's own axes: he looks along -y)
    head = y[skin.part == 'head']
    return y > (head.min() + head.max()) / 2


def load_own():
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'own.json')) as f:
        return json.load(f)


def stops(d):
    """The pictures the rep holds, and its first."""
    L = [q['f'] for q in d['loop']]
    return sorted({L[0]} | {a for a, b, c in zip(L, L[1:], L[2:]) if a == b == c})


def measure(d, g, skin, on=None):
    """{'N': (off, sunk, the pictures they're worst at), 'F': …}. on: {'N': [part, side]}, of what it's on."""
    out = {}
    for i in stops(d):
        P = skin.at(g.pose(i))
        for s in on or 'NF':
            mine = skin.hand & (skin.side == g.side(s))
            X = near = P[mine]
            part, side = (on or {}).get(s, (None, None))[:2]
            if part == 'hand':  # (on his other one)
                to = skin.hand & (skin.side == g.side(side))
            elif part:
                to = np.isin(skin.part, ON[part]) & (skin.side == g.side(side) if side else True)
                if part == 'back of head':
                    to &= behind(skin)
                    near = P[mine & np.isin(skin.part, FINGERS)]  # (the heel of a hand under his chin is near it too)
            else:
                to = ~(skin.hand | skin.arm)
            _tri = skin.tri[to[skin.tri].all(1)]
            loc, _, _ = garments.nearest(BVHTree.FromPolygons(P.tolist(), _tri.tolist()), near)
            body = skin.tri[~((skin.hand | skin.arm) & (skin.side == g.side(s)))[skin.tri].any(1)]
            at, nor, _ = garments.nearest(BVHTree.FromPolygons(P.tolist(), body.tolist()), X)
            k = -((X - at) * nor).sum(1)
            deep = np.nonzero(k > DEEP)[0]
            if len(deep):  # (the nearest skin can face away in a fold and not have the point inside it)
                k[deep[~kit_check.inside(X[deep], P, skin.tri[~(skin.hand & (skin.side == g.side(s)))[skin.tri].any(1)])]] = -9
            off, sunk = float(np.linalg.norm(near - loc, axis=1).min()), float((k > DEEP).mean())
            a = out.get(s, (-1, -1, {}))
            out[s] = (max(a[0], off), max(a[1], sunk), {'off': i if off > a[0] else a[2]['off'], 'sunk': i if sunk > a[1] else a[2]['sunk']})
    return out


def wrong(d, g, skin, known):
    """What's wrong with the hands own.json says are on him, in words, or nothing. known: load_own()."""
    on = known.get(d['name']) or known.get(d['form'])
    if not on:
        return ''
    said = []
    for s, (off, sunk, at) in measure(d, g, skin, on).items():
        if len(on[s]) > 2:
            continue
        who, what = 'near' if s == 'N' else 'far', on[s][0]
        if off >= OFF:
            said.append(f"{who} hand {off:.1f} cm off his {what} (picture {at['off']})")
        if sunk > SUNK:
            said.append(f"{who} hand {sunk * 100:.0f}% in him (picture {at['sunk']})")
    return '; '.join(said)


def main(argv):
    pos, every = [a for a in argv if not a.startswith('--')], '--all' in argv
    c, known = kit_check.Checker(pos[0]), load_own()
    for n in pos[2:] or [os.path.basename(f)[:-5] for f in sorted(glob.glob(os.path.join(pos[1], '*.json')))]:
        d = json.load(open(os.path.join(pos[1], n + '.json')))
        if render.kit_missing(d):
            continue
        on = known.get(d['name']) or known.get(d['form'])
        if not (on or every):
            continue
        m = measure(d, kit_gear.alone(d, c.B, c.skin), c.skin, None if every else on)
        print(f"{n:<24}" + '  '.join(f"{s} off {o:5.1f} sunk {k * 100:3.0f}% at {w['off']}, {w['sunk']}" for s, (o, k, w) in m.items()), flush=True)


if __name__ == '__main__':
    main(sys.argv[1:])
