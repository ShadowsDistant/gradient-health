"""Finds the moves whose camera hides what they're for: how much of each working muscle the picture
shows, for any number of moves, with nothing rendered (a second or two each).

  python visible.py <figure.blend> <entries dir> [name …] [--json=<out.json>]

For a few pictures of each rep it counts the muscle's lit skin that faces the camera with nothing of
his in the way, as the camera sees it (turned away counts less), beside the same from every camera that
still shows the move (within 55 degrees of its own side, either way round, at three heights). It lists
the moves whose main muscle, the first the app names, shows less than UNDER of what it could, and the
nearest camera that shows three quarters of the best. Kit isn't in the way here, so a move with a bench,
a wall or a machine needs a look before its camera changes: they're marked.
"""
import glob
import json
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import character  # noqa: E402
import muscles  # noqa: E402
import posing  # noqa: E402
import render  # noqa: E402
from continuity import Entry  # noqa: E402

UNDER = 0.35  # the least a camera may show of what the best one does
AWAY = 55  # how far off a move's own side (or its back view) a camera may stand


class Figure:
    """His skin, posed without Blender's own (slower) way: points, faces and bone weights."""

    def __init__(self, blend):
        bpy.ops.wm.open_mainfile(filepath=blend)
        me = bpy.data.objects['body'].data
        ob = bpy.data.objects['body']
        self.B = posing.Body()
        self.names = [g.name for g in ob.vertex_groups if g.name in set(self.B.names)]
        col = {g.index: self.names.index(g.name) for g in ob.vertex_groups if g.name in self.names}
        self.P = np.c_[character.verts(me), np.ones(len(me.vertices))]
        self.W = np.zeros((len(self.P), len(self.names)))
        for v in me.vertices:
            for g in v.groups:
                if g.group in col:
                    self.W[v.index, col[g.group]] = g.weight
        self.W /= np.maximum(self.W.sum(1, keepdims=True), 1e-9)
        self.faces = [tuple(p.vertices) for p in me.polygons]
        self.tri = np.array([(f[0], f[i], f[i + 1]) for f in self.faces for i in range(1, len(f) - 1)])
        self.raw = character.read(me, 'raw', True)
        n = np.empty(len(me.vertices) * 3)
        me.vertices.foreach_get('normal', n)
        self.n = n.reshape(-1, 3)
        self.known = {}

    def muscle(self, name, sides):
        """How lit each triangle is by one muscle."""
        if (name, sides) not in self.known:
            self.known[name, sides] = muscles.masks(self.raw, self.n, {name: sides})[0][self.tri].mean(1)
        return self.known[name, sides]

    def posed(self, S):
        M = np.array([[list(r) for r in S[b]] for b in self.names])
        return np.einsum('vb,bij,vj->vi', self.W, M, self.P)[:, :3]


def toward(az, el):
    a, e = math.radians(az), math.radians(el)
    return np.array([math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)])


def shown(X, bvh, tri, lit, views):
    """The lit area (cm2) each view sees, over one pose."""
    t = np.nonzero(lit > 0.15)[0]
    a, b, c = X[tri[t, 0]], X[tri[t, 1]], X[tri[t, 2]]
    n = np.cross(b - a, c - a) / 2  # as long as the triangle's area
    mid = (a + b + c) / 3
    out = np.zeros(len(views))
    size = np.linalg.norm(n, axis=1) + 1e-12
    for k, v in enumerate(views):
        face = n @ v
        see = np.nonzero(face > 0.05 * size)[0]
        d = Vector(v)
        for i in see:
            o = Vector(mid[i] + n[i] / size[i] * 0.004)
            if bvh.ray_cast(o, d, 3.0)[0] is None:
                out[k] += face[i] * lit[t[i]]
    return out * 1e4


def rows(fig, src, names):
    """What each move's camera shows of its muscles, and the camera that would show more."""
    views = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'views.json')))
    why = {k: v[2] for k, v in views.items() if isinstance(v, list) and len(v) > 2}
    for name in names:
        d = json.load(open(os.path.join(src, name + '.json')))
        az, el = render.default_view(d)
        which = muscles.working(d)
        if not which:
            continue
        near = [a for a in range(-180, 180, 15) if min(abs(a), 180 - abs(a)) <= AWAY]
        cams = [(float(az), float(el))] + [(float(a), float(e)) for e in sorted({9, 20, 40} | {el}) for a in near]
        views = [toward(*c) for c in cams]
        order, _ = render.drape_order(d)
        picks = sorted({order[int(round(k * (len(order) - 1)))] for k in (0.0, 0.5, 1.0)})
        hands = render.Stage._hands(Entry(d))
        seen = {m: np.zeros(len(cams)) for m in which}
        for i in picks:
            u = d['unique'][i]
            X = fig.posed(fig.B.solve(u['j'], d['nRight'], d.get('spine'), u['pose'], hands[i], 0.0, render.feet_down(d, i)))
            bvh = BVHTree.FromPolygons([tuple(p) for p in X], fig.faces)
            for m, sides in which.items():
                seen[m] += shown(X, bvh, fig.tri, fig.muscle(m, sides), views) / len(picks)
        row = {'name': name, 'title': d['title'], 'camera': [az, el], 'kit': sorted({p['type'] for p in d['props'] if p['type'] != 'mat'}), 'muscles': {}}
        for m in which:
            row['muscles'][m] = {'cm2': round(float(seen[m][0])), 'of best': round(float(seen[m][0] / max(seen[m].max(), 1e-6)), 2)}
        main_ = next(iter(which))
        row['main'] = main_
        # The nearest camera that shows three quarters of the main muscle's best, and the most of the others.
        turn = [abs((c[0] - az + 180) % 360 - 180) + 0.7 * abs(c[1] - el) for c in cams]
        good = [k for k in range(len(cams)) if seen[main_][k] >= 0.75 * seen[main_].max()]
        k = min(good, key=lambda k: turn[k])
        row['use'] = [int(cams[k][0]), int(cams[k][1])]
        row['then'] = {m: round(float(seen[m][k] / max(seen[m].max(), 1e-6)), 2) for m in which}
        row['why'] = why.get(name) or why.get(d['form'])
        yield row


def hidden(r):
    """Why a move's camera won't do, or None. (views.json can say why it has to: a third value.)"""
    m = r['muscles'][r['main']]
    return None if m['of best'] >= UNDER or r['why'] else f"{r['main']} {m['of best'] * 100:.0f}% in view from {r['camera'][0]:g},{r['camera'][1]:g}; {r['then'][r['main']] * 100:.0f}% from {r['use'][0]},{r['use'][1]}{' (look first: ' + ', '.join(r['kit']) + ')' if r['kit'] else ''}"


def main(argv):
    pos = [a for a in argv if not a.startswith('--')]
    opt = dict(a[2:].split('=', 1) for a in argv if a.startswith('--'))
    names = pos[2:] or [os.path.basename(f)[:-5] for f in sorted(glob.glob(os.path.join(pos[1], '*.json')))]
    got = list(rows(Figure(pos[0]), pos[1], names))
    bad = sorted((r for r in got if hidden(r)), key=lambda r: r['muscles'][r['main']]['of best'])
    for r in bad:
        print(f"{r['name']:<24}{hidden(r)}")
    print(f'{len(bad)} of {len(got)} moves show less than {UNDER * 100:.0f}% of their main muscle')
    if 'json' in opt:
        json.dump(got, open(opt['json'], 'w'), indent=1)


if __name__ == '__main__':
    main(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:])
