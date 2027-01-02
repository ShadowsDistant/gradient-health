"""Finds the moves whose camera hides what they're for: how much of each working muscle the picture
shows, for any number of moves, with nothing rendered (a second or two each, ten and more with kit).

  python visible.py <figure.blend> <entries dir> [name …] [--json=<out.json>]

For a few pictures of each rep it counts the muscle's lit skin that faces the camera with nothing in the
way, neither his own limbs nor his kit, as the camera sees it (turned away counts less), beside the same
from every camera that still shows the move (within 55 degrees of its own side, either way round, at
three heights). It lists the moves whose main muscle, the first the app names, shows less than UNDER of
what it could, and the nearest camera that shows three quarters of the best. That one is a place to
start from: whether it makes the move readable is for a look to say.

It also frames every rep as render.py would and lists one where he comes closer to the top of the
picture than CLEAR of its height, or to another edge than a third of that, in any picture.
"""
import copy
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
import kit_check  # noqa: E402
import kit_gear  # noqa: E402
import muscles  # noqa: E402
import posing  # noqa: E402
import render  # noqa: E402

UNDER = 0.35  # the least a camera may show of what the best one does
AWAY = 55  # how far off a move's own side (or its back view) a camera may stand
CLEAR = 0.03
MANY = 300  # so many of a muscle's triangles are looked at, evenly spread over it


class Figure:
    """His skin, posed without Blender's own (slower) way: points, faces and bone weights."""

    def __init__(self, blend):
        self.kit = kit_check.Checker(blend)
        me = bpy.data.objects['body'].data
        ob = bpy.data.objects['body']
        self.B = self.kit.B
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
        # Fewer points that still bound him, his hair's with his head's, to frame him with.
        k = self.kit.skin
        hair = render.crown()
        on = np.zeros((len(hair), len(k.names)))
        on[:, k.names.index('head')] = 1
        few = self.few = copy.copy(k)
        few.P, few.W = np.concatenate([k.P[::9], np.c_[hair, np.ones(len(hair))]]), np.concatenate([k.W[::9], on])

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


def shown(X, ways, tri, lit, views):
    """The lit area (cm2) each view sees, over one pose. ways: what can be in the way."""
    t = np.nonzero(lit > 0.15)[0]
    each = max(1.0, len(t) / MANY)
    t = t[(np.arange(0, len(t), each)).astype(int)]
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
            if all(w.ray_cast(o, d, 3.0)[0] is None for w in ways):
                out[k] += face[i] * lit[t[i]]
    return out * 1e4 * each


def solid(parts):
    """Kit's parts (centimetres, the app's axes) as one thing to look past, or nothing."""
    P, F, at = [], [], 0
    for v, f, _ in parts:
        P.append(np.asarray(v, float))
        F += [tuple(int(k) + at for k in q) for q in f]
        at += len(v)
    return [BVHTree.FromPolygons([tuple(p) for p in np.concatenate(P) @ kit_gear.C3I * posing.CM], F)] if P else []


def row(fig, d, g, views):
    """What a move's camera shows of its muscles, and the camera that would show more; None for a move
    that lights none. g: its gear. views: views.json."""
    name, (az, el) = d['name'], render.default_view(d)
    which = muscles.working(d)
    if not which:
        return None
    near = [a for a in range(-180, 180, 15) if min(abs(a), 180 - abs(a)) <= AWAY]
    cams = [(float(az), float(el))] + [(float(a), float(e)) for e in sorted({9, 20, 40} | {el}) for a in near]
    way = [toward(*c) for c in cams]
    order, _ = render.drape_order(d)
    picks = sorted({order[int(round(k * (len(order) - 1)))] for k in (0.0, 0.5, 1.0)})
    seen = {m: np.zeros(len(cams)) for m in which}
    still = [q for _, parts in fig.kit.standing(d) for q in parts]
    for i in picks:
        S = g.pose(i)
        X = fig.posed(S)
        kit = still + [q for p in g.pieces for q in p.at(i)] + [q for _, parts in fig.kit.weights(g, S, i) for q in parts]
        past = [BVHTree.FromPolygons([tuple(p) for p in X], fig.faces)] + solid(kit)
        for m, sides in which.items():
            seen[m] += shown(X, past, fig.tri, fig.muscle(m, sides), way) / len(picks)
    out = {'name': name, 'title': d['title'], 'camera': [az, el], 'muscles': {}}
    for m in which:
        out['muscles'][m] = {'cm2': round(float(seen[m][0])), 'of best': round(float(seen[m][0] / max(seen[m].max(), 1e-6)), 2)}
    main_ = out['main'] = next(iter(which))
    # The nearest camera that shows three quarters of the main muscle's best, and the most of the others.
    turn = [abs((c[0] - az + 180) % 360 - 180) + 0.7 * abs(c[1] - el) for c in cams]
    good = [k for k in range(len(cams)) if seen[main_][k] >= 0.75 * seen[main_].max()]
    k = min(good, key=lambda k: turn[k])
    out['use'] = [int(cams[k][0]), int(cams[k][1])]
    out['then'] = {m: round(float(seen[m][k] / max(seen[m].max(), 1e-6)), 2) for m in which}
    out['close'], out['fit'] = crowded(fig, d, g, az, el)
    out['why'] = next((v[2] for v in (views.get(name), views.get(d['form'])) if v and len(v) > 2), None)
    return out


def crowded(fig, d, g, az, el, aspect=4 / 3):
    """What of a rep comes too close to the picture's edge, or None. g: its gear."""
    n = len(d['unique'])
    world = lambda P: np.asarray(P, float) @ kit_gear.C3I * posing.CM
    standing = [world(v) for name, parts in fig.kit.standing(d) if name == 'chair' for v, _, _ in parts]
    lying = render.Stage._lying(kit_gear.Entry(d)) or any(p['type'] == 'mat' for p in d['props'])
    if lying:
        x0, x1, z0, z1 = render.mat_size(d)
        standing.append(world([(x, 0, z) for x in (x0, x1) for z in (z0, z1)]))
    him, rest, cut, heads = [], [], [], []
    for i in range(n):
        S = g.pose(i)
        held = [q[0] for _, parts in fig.kit.weights(g, S, i) for q in parts]
        him.append(np.concatenate([world(P) for P in [fig.few.at(S)] + held] + ([g.points(i, 'him')] if g.on else [])))
        heads.append(np.array(S['head'] @ fig.B.R.head_c))
        if g.on:
            rest.append(g.points(i, 'in'))
            cut.append(g.points(i, 'cut'))
    fit = render.framed(az, el, aspect, np.concatenate(him), np.concatenate(rest + standing or [np.empty((0, 3))]), np.concatenate(cut) if cut else None, np.array(heads), render.stands(d), -0.8 * posing.CM if lying else 0.0)
    _, _, _, _, h0, h1, v0, v1 = fit['frame']
    top, edge = (1 - v1) / 2, (1 - max(-h0, h1, -v0)) / 2
    fit['clear'], fit['middle'] = top, [(h0 + h1) / 2, (v0 + v1) / 2]
    if top < CLEAR - 1e-4:
        return f"his head comes within {top * 100:.1f}% of the top of the picture", fit
    return (f"he comes within {edge * 100:.1f}% of the picture's edge" if edge < CLEAR / 3 else None), fit


def load_views():
    return json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'views.json')))


def hidden(r):
    """Why a move's camera won't do, or None. (views.json can say why it has to: a third value.)"""
    m = r['muscles'][r['main']]
    if r['close']:
        return r['close']
    return None if m['of best'] >= UNDER or r['why'] else f"{r['main']} {m['of best'] * 100:.0f}% in view from {r['camera'][0]:g},{r['camera'][1]:g}; {r['then'][r['main']] * 100:.0f}% from {r['use'][0]},{r['use'][1]}"


def main(argv):
    pos = [a for a in argv if not a.startswith('--')]
    opt = dict(a[2:].split('=', 1) for a in argv if a.startswith('--'))
    names = pos[2:] or [os.path.basename(f)[:-5] for f in sorted(glob.glob(os.path.join(pos[1], '*.json')))]
    fig, views = Figure(pos[0]), load_views()
    moves = (json.load(open(os.path.join(pos[1], n + '.json'))) for n in names)
    got = [r for r in (row(fig, d, kit_gear.alone(d, fig.B, fig.kit.skin), views) for d in moves) if r]
    bad = sorted((r for r in got if hidden(r)), key=lambda r: r['muscles'][r['main']]['of best'])
    for r in bad:
        print(f"{r['name']:<24}{hidden(r)}")
    print(f'{len(bad)} of {len(got)} moves show less than {UNDER * 100:.0f}% of their main muscle')
    if 'json' in opt:
        json.dump(got, open(opt['json'], 'w'), indent=1, default=float)


if __name__ == '__main__':
    main(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:])
