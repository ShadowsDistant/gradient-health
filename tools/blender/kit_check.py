"""Checks every move's kit against him, with nothing rendered: it's modelled, his hands are on what they
hold, his planted feet are on something, and nothing goes through him or the floor.

  python kit_check.py <figure.blend> <entries dir> [name …] [--all]     (--all lists the good ones too)

For a few pictures of each rep it takes the kit as render.py would draw it (kit_gear.py and equipment.py)
and his skin and shoes posed the same way, and measures, in cm:
  hand   from the palm of each holding hand to the nearest of the kit      (HAND at most)
  foot   from each planted foot to the floor or the kit under it           (FOOT at most)
  deep   how far any of the kit is inside him, or he in it, his hands aside   (DEEP at most)
  sunk   how far any of the kit is under the floor                         (SUNK at most)
  flush  how much (cm2) of two parts' flat faces lie in one plane, looking the same way: it renders
         black, as each face shades the other                              (FLUSH at most)
"""
import glob
import json
import os
import sys

import bpy
import numpy as np

from mathutils.bvhtree import BVHTree
from scipy.spatial import cKDTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import character  # noqa: E402
import equipment  # noqa: E402
import garments  # noqa: E402
import kit_gear  # noqa: E402
import kit_parts  # noqa: E402
import posing  # noqa: E402
import render  # noqa: E402

HAND, FOOT, DEEP, SUNK, FLUSH = 1.3, 1.5, 1.6, 1.2, 0.5
SOFT = {'vinyl': 1.2, 'fabric': 1.2, 'foam': 0.8, 'mat': 0.8, 'wood': 1.0}  # these give, or he does where he sits: this much more is fine
STEP = 2.2  # cm between the points looked at on a surface
PICTURES = 7


def fans(faces):
    return np.array([(q[0], q[a], q[a + 1]) for q in faces for a in range(1, len(q) - 1)])


def spread(part):
    """Points all over a part's surface, STEP apart at most."""
    v, f, _ = part
    v = np.asarray(v, float)
    t = fans(f)
    A, B, C = v[t[:, 0]], v[t[:, 1]], v[t[:, 2]]
    # Each triangle from its longest side to the corner across from it.
    L = np.stack([np.linalg.norm(B - C, axis=1), np.linalg.norm(C - A, axis=1), np.linalg.norm(A - B, axis=1)], 1)
    k, T = L.argmax(1), np.stack([A, B, C], 1)
    r = np.arange(len(t))
    top, p, q = T[r, k], T[r, (k + 1) % 3], T[r, (k + 2) % 3]
    w = L[r, k]
    h = np.linalg.norm(np.cross(p - top, q - top), axis=1) / np.maximum(w, 1e-9)
    n, m = np.ceil(w / STEP).astype(int).clip(1), np.ceil(h / STEP).astype(int).clip(1)
    out = [v]
    for a, b in {(int(x), int(y)) for x, y in zip(n, m) if x > 1 or y > 1}:
        s = (n == a) & (m == b)
        for i in range(b):
            y = (i + 0.5) / b
            for j in range(a + 1):
                x = j / a
                base = p[s] + (q[s] - p[s]) * x
                out.append(base + (top[s] - base) * y)
            out.append(p[s] + (q[s] - p[s]) * (i + 0.5) / b)
    return np.concatenate(out)


def inside(X, P, tri):
    """Which points the surface closes round: the turns it makes about each, all its triangles' angles."""
    out = np.zeros(len(X))
    for a in range(0, len(X), 16):
        A, B, C = (P[tri[:, k]][None] - X[a:a + 16, None] for k in range(3))
        la, lb, lc = (np.linalg.norm(v, axis=2) for v in (A, B, C))
        det = (A * np.cross(B, C)).sum(2)
        out[a:a + 16] = 2 * np.arctan2(det, la * lb * lc + (A * B).sum(2) * lc + (B * C).sum(2) * la + (C * A).sum(2) * lb).sum(1)
    return np.abs(out) / (4 * np.pi) > 0.5


def parts_of(ob):
    """A maker's object back as parts, in the app's axes."""
    P = character.verts(ob.data) @ kit_gear.C3I.T * 100
    keys = [m.name for m in ob.data.materials] or ['']
    out = []
    for k, name in enumerate(keys):
        f = [tuple(p.vertices) for p in ob.data.polygons if p.material_index == k]
        if f:
            out.append((P, f, name.replace('kit ', '')))
    return out


class Checker:
    def __init__(self, blend):
        bpy.ops.wm.open_mainfile(filepath=blend)
        self.B = posing.Body()
        self.skin = kit_gear.Skin.of(self.B)
        part = self.skin.part[self.skin.tri]
        hand = np.isin(part, ['hand', 'thumb', 'index', 'middle', 'ring', 'pinky'])
        self.hand_face = hand.any(1)
        self.held = {}

    def maker(self, kind):
        if kind not in self.held:
            ob = equipment.MAKERS[kind]()
            self.held[kind] = parts_of(ob)
            bpy.data.objects.remove(ob)
        return self.held[kind]

    def standing(self, d):
        """What stands in the room that kit_gear.py doesn't make: (name, parts)."""
        for p in d['props'] + (d.get('spine') or {}).get('kit', []):
            if p['type'] in ('chair', 'wall'):
                ob = render.standing_kit()[p['type']](p, d)
                yield p['type'], parts_of(ob)
                bpy.data.objects.remove(ob)

    def weights(self, g, S, i):
        """The weights he holds at picture i, where they are: (name, its parts)."""
        for e in g.d['unique'][i]['j'].get('eq') or []:
            if e['type'] in equipment.MAKERS:
                R, t = self.place(g, S, e)
                yield e['type'], [(v @ R.T + t, f, m) for v, f, m in self.maker(e['type'])]

    def look(self, d, g=None):
        """What's wrong with a move's kit: {what: why}, and the measures it's judged by. g: its gear."""
        miss = render.kit_missing(d)
        if miss:
            return {'kit': 'not modelled: ' + ', '.join(miss)}, {}
        g = g or kit_gear.alone(d, self.B, self.skin)
        order, ring = render.drape_order(d)
        at = np.linspace(0, len(order) - 1, PICTURES + 2 * ring).round().astype(int)
        picks = sorted({order[a] for a in at})
        rigid = []  # (name, parts, points on them, place or None)
        for p in g.pieces:
            if not p.shape:
                rigid.append((p.name, p.rest, [spread(q) for q in p.rest], p.place))
        for name, q in self.standing(d):
            rigid.append((name, q, [spread(x) for x in q], None))
        worst = {'hand': (0.0, '', 0), 'foot': (0.0, '', 0), 'deep': (-9.0, '', 0), 'sunk': (0.0, '', 0), 'flush': (0.0, '', 0)}

        def note(k, v, what, i):
            if v > worst[k][0]:
                worst[k] = (float(v), what, i)
        for name, parts in [(n, q) for n, q, _, at in rigid if at] + [('kit', [x for _, q, _, at in rigid if not at for x in q])]:
            for k, a, b, n in kit_parts.flush(parts):
                note('flush', k, f'{name}: {parts[a][2]} and {parts[b][2]} at ' + ', '.join(f'{v:.0f}' for v in np.mean(parts[b][0], 0)), picks[0])
        for i in picks:
            S = g.pose(i)
            P = self.skin.at(S)
            now = []
            for name, parts, pts, place in rigid:
                R, t = place(i) if place else (np.eye(3), np.zeros(3))
                now += [(name, k, x @ np.asarray(R).T + t) for (_, _, k), x in zip(parts, pts)]
            for p in g.pieces:
                if p.shape:
                    now += [(p.name, q[2], spread(q)) for q in p.at(i)]
            for name, q in self.weights(g, S, i):
                now += [(name, p[2], spread(p)) for p in q]
            if not now:
                continue
            every = cKDTree(np.concatenate([x for _, _, x in now]))
            for name, m, x in now:
                note('sunk', -x[:, 1].min(), f'{name} ({m})', i)
            # His hands.
            for s in 'NF':
                hold = g.hold[i].get(s) if g.on else None
                h = g.hands[i][s]
                mine = [e for e in d['equip'] if e['type'] in equipment.MAKERS and e.get('hold') not in ('feet', 'hip', 'chest') and s in (('N', 'F') if e.get('hands') == 'both' else (e.get('hands') or 'N',))]
                if not hold and not mine or hold and getattr(g, 'held', [1] * g.n)[i] < 0.95:
                    continue
                _, R = g.grip(S, s)
                H = S['hand.' + g.side(s)] @ self.B.R.F['hand.' + g.side(s)]
                k = max(h, key=h.get)
                y = g.middle[k][1] if g.on and k in g.middle else posing.GRIP[0]
                deep = kit_gear.PALM + (2.0 if k == 'cup' else 0.0)  # (past the fist it cups)
                palm = kit_gear.C3I @ np.array(H.translation) * 100 + R @ [0, y, deep]
                note('hand', every.query(palm)[0], s, i)
            # His planted feet.
            for s in 'NF':
                if 'an' + s in d['unique'][i]['held']:
                    F = P[self.skin.foot & (self.skin.side == g.side(s))]
                    note('foot', min(max(0.0, F[:, 1].min()), every.query(F)[0].min()), s, i)
            # What's inside him.
            bvh = BVHTree.FromPolygons([tuple(p) for p in P], [tuple(t) for t in self.skin.tri.tolist()])
            near = cKDTree(P)
            for name, m, x in now:
                x = x[near.query(x)[0] < 13]
                if not len(x):
                    continue
                loc, nor, f = garments.nearest(bvh, x)
                k = -((x - loc) * nor).sum(1)
                k[self.hand_face[f]] = -9
                # The nearest skin can face away in a fold and not have the point inside it: count what's around it.
                far = np.nonzero(k > DEEP + SOFT.get(m, 0))[0]
                if len(far):
                    far = far[np.argsort(-k[far])][:80]
                    k[far[~inside(x[far], P, self.skin.tri)]] = -9
                j = int(k.argmax())
                note('deep', k[j] - SOFT.get(m, 0), f'{name} ({m}) in his {self.skin.part[self.skin.tri[f[j]][0]]} at ' + ', '.join(f'{v:.0f}' for v in x[j]), i)
            # And what of him is inside the kit: a foot can be whole in a box whose sides are clear of it.
            body = P[~self.skin.hand]
            for name, parts, pts, place in rigid:
                R, t = place(i) if place else (np.eye(3), np.zeros(3))
                X = (body - t) @ np.asarray(R)
                for (v, f, m), x in zip(parts, pts):
                    lo, hi = np.min(v, 0), np.max(v, 0)
                    near = X[((X > lo) & (X < hi)).all(1)] if (hi - lo).min() > 2 * DEEP else X[:0]
                    if len(near):
                        k = cKDTree(x).query(near)[0] - SOFT.get(m, 0)
                        k[~inside(near, np.asarray(v, float), fans(f))] = -9
                        note('deep', k.max(), f'he is in the {name} ({m}) at ' + ', '.join(f'{c:.0f}' for c in np.asarray(R) @ near[k.argmax()] + t), i)
        bad = {}
        if worst['hand'][0] > HAND:
            bad['hand'] = f'hand {worst["hand"][1]} is {worst["hand"][0]:.1f} cm off what it holds at picture {worst["hand"][2]}'
        if worst['foot'][0] > FOOT:
            bad['foot'] = f'foot {worst["foot"][1]} is {worst["foot"][0]:.1f} cm off anything at picture {worst["foot"][2]}'
        if worst['deep'][0] > DEEP:
            bad['deep'] = f'{worst["deep"][1]}, {worst["deep"][0]:.1f} cm at picture {worst["deep"][2]}'
        if worst['sunk'][0] > SUNK:
            bad['sunk'] = f'{worst["sunk"][1]} is {worst["sunk"][0]:.1f} cm under the floor at picture {worst["sunk"][2]}'
        if worst['flush'][0] > FLUSH:
            bad['flush'] = f'{worst["flush"][1]} share {worst["flush"][0]:.1f} cm2 of one plane'
        return bad, worst

    def place(self, g, S, e):
        """Where render.Stage._hold puts a held weight."""
        from mathutils import Quaternion
        s, q = e.get('part'), e['q']
        if e['type'] == 'db' and s in ('N', 'F') and e.get('hold') != 'feet':
            return (lambda p, R: (R, p))(*g.grip(S, s))
        return np.array(Quaternion((q[3], *q[:3])).to_matrix()), np.array(e['p'], float)


def rows(blend, src, names):
    c = Checker(blend)
    for n in names:
        yield n, *c.look(json.load(open(os.path.join(src, n + '.json'))))


def main(argv):
    pos = [a for a in argv if not a.startswith('--')]
    names = pos[2:] or [os.path.basename(f)[:-5] for f in sorted(glob.glob(os.path.join(pos[1], '*.json')))]
    bad = 0
    for n, wrong, m in rows(pos[0], pos[1], names):
        bad += bool(wrong)
        if wrong or '--all' in argv:
            nums = '  '.join(f'{k} {v[0]:.1f}' for k, v in m.items())
            print(f'{n:30s} {nums:36s} {"; ".join(wrong.values())}' + ('' if wrong or not m else m['deep'][1]), flush=True)
    print(f'{bad} of {len(names)} moves have kit that is wrong')
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
