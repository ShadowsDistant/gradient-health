"""What an entry is done with, and how he holds it: worked out once from the app's own joints, then read
off for any picture, by render.py to draw it and by kit_check.py to test it (with nothing rendered).

Gear(d, B, hands, skin) chooses the kit and, for every picture,
  source(i)  the spine source with each holding hand's wrist moved so its fist closes on what it holds
  hands[i]   the shape each hand takes
  parts(i)   every piece with its points where they are (centimetres, the app's axes)
It asks the posed body where its surface is: a bar lies on the back, not in it, and a pad is under him.
"""
import json
import math

import bpy
import numpy as np
from mathutils import Quaternion, Vector
from mathutils.bvhtree import BVHTree

import equipment
import garments
import kit_gym as gym
import kit_machines as gym_m
import kit_soft as soft
import posing
import render
from kit_parts import X, Y, Z, apart, lathe, lay, moved, rod, set_points, torus, unit

C3I = np.array(posing.C3I)
GRIP = np.array([0.0, *posing.GRIP])
CLOTH = 0.55  # cm his shirt and shorts stand off his skin
PALM = 1.37  # cm from the wrist's middle to the palm's surface
GIVE = 0.5  # cm a pad gives under him
TRAPS = 1.44 + CLOTH - 0.25  # cm from the middle of a bar to his back, when it lies on it

# A kettlebell to keep out of him, from the middle of its handle: the bell, and the handle's sides and top.
KB, KB_R = [[0, -12.8, 0], [6.3, -4.6, 0], [-6.3, -4.6, 0], [0, 0.3, 0]], [8.2, 1.8, 1.8, 1.7]
# The middle of its handle, from one side over the top to the other (equipment.kettlebell).
HANDLE = np.array([(-6.45, -4.6, 0), (-6.0, -2.0, 0), (-4.5, -0.4, 0), (-2.2, 0.2, 0), (0, 0.3, 0), (2.2, 0.2, 0), (4.5, -0.4, 0), (6.0, -2.0, 0), (6.45, -4.6, 0)])
HANDLE = np.stack([np.interp(np.linspace(0, 8, 81), range(9), v) for v in HANDLE.T], 1)
ROUND = ('situp',)  # the moves where his fingers go round that, and not round a straight handle


class Skin:
    """His skin and shoes posed without Blender's own (slower) way: points and triangles in the app's
    axes, cm. His feet are their shoes."""

    def __init__(self, body, shoes, B):
        names = [g.name for g in body.vertex_groups if g.name in set(B.names)]
        part = np.array([n.split('.')[0].rstrip('0123456789') for n in names])
        end = np.array([n[-1] for n in names])
        P, W, tri, at = [], [], [], 0
        for ob in (body, *shoes):
            me = ob.data
            col = {g.index: names.index(g.name) for g in ob.vertex_groups if g.name in names}
            co = np.empty(len(me.vertices) * 3)
            me.vertices.foreach_get('co', co)
            w = np.zeros((len(me.vertices), len(names)))
            for v in me.vertices:
                for g in v.groups:
                    if g.group in col:
                        w[v.index, col[g.group]] = g.weight
            t = np.array([(p.vertices[0], p.vertices[i], p.vertices[i + 1]) for p in me.polygons for i in range(1, len(p.vertices) - 1)])
            keep = np.ones(len(w), bool) if ob is not body else ~np.isin(part[w.argmax(1)], ['foot', 'toe'])
            new = np.cumsum(keep) - 1
            P.append(co.reshape(-1, 3)[keep])
            W.append(w[keep])
            tri.append(new[t[keep[t].all(1)]] + at)
            at += int(keep.sum())
        P, W = np.concatenate(P), np.concatenate(W)
        self.P, self.tri, self.names = np.c_[P, np.ones(len(P))], np.concatenate(tri), names
        self.W = W / np.maximum(W.sum(1, keepdims=True), 1e-9)
        self.part, self.side = part[self.W.argmax(1)], end[self.W.argmax(1)]
        top = self.part
        self.trunk = np.isin(top, ['pelvis', 'spine', 'ribs', 'clav', 'neck'])
        self.arm = np.isin(top, ['ua', 'fa'])
        self.hand = np.isin(top, ['hand', 'thumb', 'index', 'middle', 'ring', 'pinky'])
        self.leg = np.isin(top, ['th', 'sn'])
        self.foot = np.isin(top, ['foot', 'toe'])
        self.head = np.isin(top, ['head', 'neck'])

    @classmethod
    def of(cls, B):
        """Of the figure in the open file."""
        return cls(bpy.data.objects['body'], [bpy.data.objects[n] for n in ('shoe.L', 'shoe.R')], B)

    def at(self, S):
        M = np.array([[v for r in S[b] for v in r] for b in self.names])
        T = (self.W @ M).reshape(-1, 4, 4)[:, :3]  # each point's own blend of its bones' places
        return (T @ self.P[:, :, None])[:, :, 0] @ C3I.T * 100


class Piece:
    """One thing: parts that stay as they are and move as one (place), or are made anew for each picture
    (shape). see: 'him' when it's framed with him, 'in' when the frame must hold it, 'cut' if it may run out."""

    def __init__(self, name, parts=None, place=None, shape=None, see='in', holds=''):
        self.name, self.rest, self.place, self.shape, self.see, self.holds = name, parts, place, shape, see, holds

    def at(self, i):
        if self.shape:
            return self.shape(i)
        if self.place:
            R, t = self.place(i)
            return [moved(p, R, t) for p in self.rest]
        return self.rest


def mat3(R):
    from mathutils import Matrix
    return Matrix([[float(v) for v in r] for r in R])


def turn(a, b):
    """The smallest turn that takes direction a to direction b."""
    return np.array(Vector(a).rotation_difference(Vector(b)).to_matrix())


NEW = set(equipment.MOVING)
BAR = np.linspace(-44, 44, 41)[:, None] * Z  # along a bar, from its middle


def closing(B, r, y, z=None):
    """The finger bends of a hand closed on something round, its palm against it (posing.py's own hands
    sit a little off what they hold), or z out from the wrist."""
    was, posing.GRIP = posing.GRIP, (y, PALM + r if z is None else z)
    try:
        return B._grip(r)
    finally:
        posing.GRIP = was


def closed(T, n):
    """Triangles T with their open ends (where his arms came off) closed by a fan, so that what's inside
    is clear there too: the triangles, and for each new point (n, n + 1, …) the ones it's the middle of."""
    edges = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]])
    known = set(map(tuple, edges.tolist()))
    after = {a: b for a, b in map(tuple, edges.tolist()) if (b, a) not in known}
    tri, ends = T.tolist(), []
    while after:
        a, b = next(iter(after.items()))
        ring = [a]
        while ring[-1] in after:
            ring.append(after.pop(ring[-1]))
        tri += [[b, a, n + len(ends)] for a, b in zip(ring, ring[1:])]
        ends.append(ring[:-1])
    return tri, ends


class Gear:
    def __init__(self, d, B, hands, skin, floor=0.0):
        self.d, self.B, self.skin = d, B, skin
        self.kinds = [e['type'] for e in d['equip']] + [p['type'] for p in d['props']]
        self.hands = hands
        self.pieces, self.hold = [], [{} for _ in d['unique']]
        self.on = bool(set(self.kinds) & NEW)
        self._skins, self._solids, self._eases = {}, {}, {}
        self.n = len(d['unique'])
        if not self.on:
            return
        self.hands = [{s: dict(h[s]) for s in 'NF'} for h in hands]
        self.floor = floor  # what the kit stands on: under a mat's top where there is one
        self.props = {}
        for p in d['props']:
            self.props.setdefault(p['type'], []).append(p)
        self.middle = {}  # where the middle of what each shape holds is, in the hand's own axes
        for k, r, y in (('bar', 1.4, 7.9), ('rod', 2.0, 7.9), ('foam', 2.35, 7.9), ('cup', 3.5, 7.9), ('ball', 10.0, 6.6), ('bell', 8.1, 6.6), ('edge', 1.75, 7.9)):
            self.middle[k] = np.array([0.0, y, PALM + r])
            if k not in B.HANDS:
                B.HANDS[k] = closing(B, r, y)
        for e in d['equip']:
            if e['type'] in ('bb', 'ez', 'latbar', 'rope', 'handle', 'band', 'towel'):
                for s in self.who(e):
                    self.shape(s, {'bb': 'bar', 'ez': 'bar', 'latbar': 'bar'}.get(e['type'], 'grip'))
        # Where his hands close with nothing in them yet.
        self.raw = [self.pose(i) for i in range(self.n)]
        self.grips = [{s: self.grip(S, s) for s in 'NF'} for S in self.raw]
        for e in d['equip']:
            f = getattr(self, 'hold_' + e['type'], None)
            if f:
                f(e)
        for p in d['props']:
            f = getattr(self, 'prop_' + p['type'], None)
            if f:
                f(p)
        # Nothing flush with its neighbour: what stands still all together, what moves each on its own.
        still = [p for p in self.pieces if not p.shape and not p.place]
        whole = iter(apart([q for p in still for q in p.rest]))
        for p in still:
            p.rest = [next(whole) for _ in p.rest]
        for p in self.pieces:
            if p.place:
                p.rest = apart(p.rest)

    def points(self, i, *see):
        """The points at picture i of the pieces framed as `see` ('him', 'in', 'cut'), in Blender's metres."""
        P = [q[0] for p in self.pieces if p.see in see for q in p.at(i)]
        return np.concatenate(P) @ C3I * posing.CM if P else np.empty((0, 3))

    # ---------------------------------------------------------------- him
    def who(self, e):
        return ('N', 'F') if e.get('hands') == 'both' else (e.get('hands') or 'N',)

    def shape(self, s, name):
        for h in self.hands:
            h[s] = {name: 1.0}

    def source(self, i):
        sp = self.d.get('spine')
        if not self.on or not self.hold[i]:
            return sp
        sp = dict(sp or {'poses': {}})
        sp['hold'] = {**sp.get('hold', {}), **self.hold[i]}
        return sp

    def pose(self, i):
        u = self.d['unique'][i]
        return self.B.solve(u['j'], self.d['nRight'], self.source(i), u['pose'], self.hands[i], 0.0, render.feet_down(self.d, i))

    def side(self, s):
        return ('R' if self.d['nRight'] else 'L') if s == 'N' else ('L' if self.d['nRight'] else 'R')

    def grip(self, S, s):
        """The middle of what hand s would hold, and the hand's axes: thumb, fingers, out of the palm."""
        H = S['hand.' + self.side(s)] @ self.B.R.F['hand.' + self.side(s)]
        R = C3I @ np.array(H.to_3x3())
        return C3I @ np.array(H.translation) * 100 + R @ GRIP, R

    def body(self, i):
        """His surface at picture i, as he's posed so far."""
        k = (i, json.dumps(self.hold[i], sort_keys=True), json.dumps(self.hands[i], sort_keys=True))
        if self._skins.get(i, (None,))[0] != k:
            self._skins[i] = (k, self.skin.at(self.pose(i)))
        return self._skins[i][1]

    def joint(self, i, k):
        return np.array(self.d['unique'][i]['j'][k], float)

    # ---------------------------------------------------------------- hands
    def close(self, i, s, at, axis=None, R=None, much=1.0, turned=None):
        """Hand s closes on a handle through `at` running along `axis`. R: how the hand is turned, if not
        as the motion has it."""
        R = self.grips[i][s][1] if R is None else R
        if axis is not None:
            a = unit(axis)
            if a @ R[:, 0] < 0:
                a = -a
            R = turn(R[:, 0], a) @ R
        k = max(self.hands[i][s], key=self.hands[i][s].get)
        w = np.asarray(at, float) - R @ self.middle.get(k, GRIP)
        turned = much if turned is None else turned
        if min(much, turned) < 1:
            # On its way to or from what it holds, its turn (turned) ahead of it.
            p, R0 = self.grips[i][s]
            qa, qb = (mat3(m).to_quaternion() for m in (R0, R))
            R = np.array(qa.slerp(qb, turned).to_matrix())
            w = (1 - much) * (p - R0 @ GRIP) + much * w
        self.hold[i][s] = {'at': [float(v) for v in w], 'fingers': [float(v) for v in R[:, 1]], 'palm': [float(v) for v in R[:, 2]], 'hand': self.hands[i][s]}

    def out(self, s):
        """Which way along z is away from him, for hand s."""
        return math.copysign(1, self.joint(0, 'sh' + s)[2] - self.joint(0, 'hip')[2])

    def thumb(self, s):
        """+1 when the hand's own X runs out at its thumb, -1 at its little finger."""
        return 1 if self.side(s) == 'R' else -1

    def mean_grip(self, i, sides='NF'):
        return np.mean([self.grips[i][s][0] for s in sides], 0)

    # ---------------------------------------------------------------- against him
    @staticmethod
    def near2(P, c):
        """The nearest of the points to c in the (x, y) plane: (distance, direction away from it)."""
        v = c[:2] - P[:, :2]
        d = np.linalg.norm(v, axis=1)
        k = int(d.argmin())
        return float(d[k]), v[k] / max(d[k], 1e-6)

    def solid(self, i):
        """All of him but his arms at picture i, to measure from: inside is less than nothing."""
        if i not in self._solids:
            if not hasattr(self, 'rest_of'):
                T = self.skin.tri[~(self.skin.arm | self.skin.hand)[self.skin.tri].any(1)]
                self.rest_of, self.ends = closed(T, len(self.skin.P))
                self.rest_tri = np.array(self.rest_of)
            P = self.body(i)
            P = np.concatenate([P, [P[e].mean(0) for e in self.ends]])
            A, B, C = (P[self.rest_tri[:, k]] for k in range(3))
            N = np.zeros_like(P)
            for k in range(3):
                np.add.at(N, self.rest_tri[:, k], np.cross(B - A, C - A))
            self._solids[i] = (BVHTree.FromPolygons(P.tolist(), self.rest_of), P, N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9))
        return self._solids[i]

    def depth(self, i, X):
        """How far outside him each point is (inside is less than nothing), and the way out."""
        tree, P, N = self.solid(i)
        loc, _, f = garments.nearest(tree, X)
        t = self.rest_tri[f]
        # His surface's own smooth normal there: a fold's two sides don't argue about which is out.
        w = np.stack([np.linalg.norm(np.cross(P[t[:, (k + 1) % 3]] - loc, P[t[:, (k + 2) % 3]] - loc), axis=1) for k in range(3)], 1)
        nor = (N[t] * w[:, :, None]).sum(1)
        nor /= np.maximum(np.linalg.norm(nor, axis=1, keepdims=True), 1e-9)
        v = X - loc
        out = np.where((v * nor).sum(1) < 0, -1.0, 1.0)
        d = np.linalg.norm(v, axis=1)
        # In a crease (between two toes) that normal can face the wrong way: what it calls deep inside has
        # to be, by his surface being left once more than it's entered on the way out.
        for k in np.where((out < 0) & (d > 1.0))[0]:
            if not self.within(tree, X[k]):
                out[k] = 1.0
        return d * out, np.where((d < 0.3)[:, None], nor, v * (out / np.maximum(d, 1e-6))[:, None])

    @staticmethod
    def within(tree, p, way=Vector((0.31, 0.17, 0.935)).normalized()):
        p, left = Vector([float(v) for v in p]), 0
        while (hit := tree.ray_cast(p, way))[0] is not None:
            left += 1 if hit[1].dot(way) > 0 else -1
            p = hit[0] + way * 1e-3
        return left > 0

    def push(self, i, X, r, flat=False, steps=40):
        """The least move that takes all the points X out of him (his arms aside) and clear by r.
        flat: only within the plane across z."""
        X, r, t = np.asarray(X, float), np.broadcast_to(r, len(X)), np.zeros(3)
        for _ in range(steps):
            sd, way = self.depth(i, X + t)
            k = int((sd - r).argmin())
            if sd[k] - r[k] >= -1e-3:
                break
            t = t - unit(way[k] * (1, 1, 0) if flat else way[k]) * (sd[k] - r[k]) * 0.7
        return t

    def way_round(self, X, r, q=0):
        """Moves, one for each picture, that keep what he holds (points X[i], clear by r) out of him along
        one path: what passes his hip goes round it, and doesn't hop from behind it to above it.
        q: the side it may go out to (+1 or -1 along z); 0 keeps it in the middle."""
        ways = [unit(np.array([x, y, z * q], float)) for x in (-1, 0, 1) for y in (-1, 0, 1) for z in ((0, 0.6, 2.0) if q else (0,)) if x or y or z]
        order, ring = render.drape_order(self.d)
        r, can = np.broadcast_to(r, len(X[0])), {}
        for i in set(order):
            P, got = np.asarray(X[i], float), []
            short = lambda t: float((r - self.depth(i, P + t)[0]).max())
            if short(0) <= 0.05:
                got = [np.zeros(3)]
            for w in ways if not got else ():
                t = 0.0
                while t < 26 and (lack := short(w * t)) > 0.05:
                    t += max(0.2, lack)
                if t < 26:
                    got.append(w * t)
            can[i] = np.array(got or [np.zeros(3)])
        seq = order * 3 if ring else order
        cost, back = np.linalg.norm(can[seq[0]], axis=1), []
        for a, b in zip(seq, seq[1:]):
            step = cost[:, None] + 0.6 * ((can[a][:, None] - can[b][None]) ** 2).sum(-1)
            back.append(step.argmin(0))
            cost = step.min(0) + np.linalg.norm(can[b], axis=1)
        k, pick = int(cost.argmin()), []
        for j in range(len(seq) - 1, -1, -1):
            pick.append(k)
            k = int(back[j - 1][k]) if j else k
        pick = pick[::-1][len(order):2 * len(order)] if ring else pick[::-1]
        T = np.zeros((self.n, 3))
        for i, k in zip(order, pick):
            T[i] = can[i][k]
        return self.clear(T, X, r, w=2.5, reach=3)

    def off(self, i, c, r, half=44.0):
        """Where a bar along z through c (or a ball, half 0) goes to be out of him and clear by r."""
        return np.asarray(c, float) + self.push(i, c + BAR * (half / 44), r, flat=half > 0)

    def room(self, sides, end, both=False, lead=(4.0, 7.0, 10.0)):
        """Hands whose handles would be in his legs or chest, moved out: {side: a move for each picture}.
        end(i, s, p): where what hangs from the handle goes."""
        out = {}
        for s in sides:
            X, rs = [], [1.9 + CLOTH] * 5 + [1.2 + CLOTH] * len(lead)
            for i in range(self.n):
                p, R = self.grips[i][s]
                if both:
                    p = (p + self.grips[i]['F'][0]) / 2
                a, w = R[:, 0], unit(end(i, s, p) - p)
                X.append([p + a * k for k in (-6.8, -3.4, 0, 3.4, 6.8)] + [p + w * k for k in lead])
            if both or self.d['view'] != 'side':
                out[s] = self.smooth(np.array([self.push(i, X[i], rs) for i in range(self.n)]), 1.5)
            else:
                out[s] = self.way_round(X, rs, self.out(s))
        return out

    def rest_on(self, origin, n, half, span, which=None, press=GIVE, pictures=None):
        """How far along n a pad's face (through `origin`, `span` along its length direction and `half`
        each side of z = 0) must come for him to lie on it with `press` of give: + toward him."""
        n = unit(n)
        u = unit(np.cross(Z, n))
        got = []
        for i in pictures if pictures is not None else range(self.n):
            P = self.body(i) - origin
            a = P @ u
            m = (np.abs(P[:, 2]) < half) & (a > min(span)) & (a < max(span)) & (which if which is not None else ~(self.skin.arm | self.skin.hand))
            if m.any():
                got.append((P[m] @ n).min())
        return float(np.median(got)) + press if got else 0.0

    # ---------------------------------------------------------------- bars he holds
    def hold_bb(self, e):
        r, where = e.get('r', 22.5), e.get('hold')
        rail = self.props.get('smith')
        C = []
        for i in range(self.n):
            c = self.mean_grip(i)
            if where:
                c = self.bar_on(i, where)
            elif rail:
                c[0] = rail[0]['x']
            c[2] = 0.0
            if rail and not where:
                c = self.off(i, c, 1.44 + CLOTH)
                c[0] = rail[0]['x']
            C.append(c)
        if where and rail:
            # The bar only goes up and down its rods: they stand where it lies on him, and it comes down to him.
            x = self.rail = float(np.mean(C, 0)[0])
            C = [self.slide(self.trunk_near(i), np.array([x, c[1] + 14, 0.0]), -Y, TRAPS) for i, c in enumerate(C)]
        C = self.smooth(np.array(C))
        if not rail and not where:
            # Round his knees, not now over them and now under.
            C += self.way_round(C[:, None] + np.linspace(-44, 44, 41)[:, None] * Z, 1.44 + CLOTH)
        self.bar = C
        for i in range(self.n):
            for s in self.who(e):
                self.close(i, s, [C[i][0], C[i][1], self.grips[i][s][0][2]], Z)
        r = min(r, float(C[:, 1].min()) - self.floor)  # (it starts on the floor, not in it)
        self.pieces.append(Piece('barbell', gym.barbell(r, 17 if where == 'lap' else 0), lambda i: (np.eye(3), C[i]), see='him', holds='NF'))

    def trunk_near(self, i, legs=False):
        P = self.body(i)
        return P[(np.abs(P[:, 2]) < 17) & (self.skin.trunk | (self.skin.leg if legs else False))]

    def slide(self, T, c, way, want):
        """A bar along z coming from c along `way` until it lies on the points T."""
        for _ in range(300):
            if self.near2(T, c)[0] <= want:
                break
            c = c + way * 0.2
        return c

    def bar_on(self, i, where):
        """Where a bar on his upper back, or in the crease of his hips, lies."""
        up, hip = unit(self.joint(i, 'neck') - self.joint(i, 'hip')), self.joint(i, 'hip')
        if where == 'traps':
            f = C3I @ np.array(posing._rb(self.d['unique'][i]['j']['q']['chest']).col[2])
            return self.slide(self.trunk_near(i), self.joint(i, 'neck') - 3 * up - 20 * f, f, TRAPS)
        th = unit((self.joint(i, 'knN') + self.joint(i, 'knF')) / 2 * (1, 1, 0) - hip)
        out = unit(np.cross(Z, th) + np.cross(Z, -up))
        out = out if out[1] > 0 else -out
        return self.slide(self.trunk_near(i, True), hip + 34 * out, -out, 3.3)

    def smooth(self, A, w=1.2):
        """A path eased along the way he goes, over about w pictures (render.spread)."""
        A = np.asarray(A, float)
        if w not in self._eases:
            self._eases[w] = render.spread(self.d, 1000 * w / self.d['fps'])
        return (self._eases[w] @ A.reshape(len(A), -1)).reshape(A.shape)

    def hold_ez(self, e):
        at = float(np.mean([abs(self.grips[i][s][0][2]) for i in range(self.n) for s in 'NF']))
        r = e.get('r', 12)
        line = gym.ez_curve(at, 27 if not r else 46)
        k = np.argsort(line[:, 2])
        h = float(np.interp(at, line[k, 2], line[k, 1]))
        place = []
        for i in range(self.n):
            g = self.grips[i]
            up = -(g['N'][1][:, 1] + g['F'][1][:, 1])
            up = unit(up - Z * (up @ Z))
            R = np.stack([np.cross(up, Z), up, Z], 1)
            c = self.mean_grip(i) - up * h
            c[2] = 0
            place.append((R, c))
        C = np.array([c for _, c in place])
        C += self.clear([self.off(i, c, 1.44 + CLOTH + 0.5) - c for i, c in enumerate(C)], C[:, None] + BAR, 1.44 + CLOTH, flat=True)
        place, m = [(R, c) for (R, _), c in zip(place, C)], math.tan(math.radians(gym.EZ_RISE))
        for i, (R, c) in enumerate(place):
            g = self.grips[i]
            for s in 'NF':
                sz = math.copysign(1, g[s][0][2])
                self.close(i, s, c + R @ np.array([0, h, sz * at]), R @ np.array([0, m * sz, 1.0]))
        self.ez = place
        self.pieces.append(Piece('ez bar', gym.ez_bar(r, at), lambda i: place[i], see='him', holds='NF'))

    def hold_latbar(self, e):
        at = float(np.mean([abs(self.grips[i][s][0][2]) for i in range(self.n) for s in 'NF']))
        line = gym.lat_curve()
        k = line[:, 2] > 0
        h, h2 = (float(np.interp(z, line[k, 2], line[k, 1])) for z in (at, at + 1))
        C = np.array([(self.mean_grip(i) - Y * h) * (1, 1, 0) for i in range(self.n)])
        C += self.clear([self.off(i, c, 1.4 + CLOTH) - c for i, c in enumerate(C)], C[:, None] + BAR, 1.4 + CLOTH, flat=True)
        place = [(np.eye(3), c) for c in C]
        for i, c in enumerate(C):
            for s in 'NF':
                q = math.copysign(1, self.grips[i][s][0][2])
                self.close(i, s, c + [0, h, q * at], [0, (h2 - h) * q, 1])
        self.bar = np.array([c for _, c in place])
        self.clip = [c + Y * 4.4 for _, c in place]
        self.pieces.append(Piece('lat bar', gym.lat_bar(), lambda i: place[i], see='him', holds='NF'))

    # ---------------------------------------------------------------- dumbbells and kettlebells
    def hold_db(self, e):
        """Beside him, not in him: his legs are thicker than the app's figure's, so a hand at his side
        is moved out until its dumbbell is clear."""
        if e.get('hold') == 'feet':
            return self.between_feet(e)
        if e.get('hold') in ('hip', 'chest'):
            return None if e.get('hands') else self.lie(e, [[k, 0, 0] for k in (-11, -8, -4, 0, 4, 8, 11)], [6.2, 6.2, 1.7, 1.7, 1.7, 6.2, 6.2])
        for s in self.who(e):
            X = [[p + R[:, 0] * k for k in (-11, -8, -4, 0, 4, 8, 11)] for p, R in (self.grips[i][s] for i in range(self.n))]
            self.shift(s, self.way_round(X, [5.5, 5.5, 1.7, 1.7, 1.7, 5.5, 5.5], self.out(s)))

    def between_feet(self, e):
        """A dumbbell he squeezes between his feet: along his shins, its handle between the insteps, one head
        against his soles and the other in front of his ankles."""
        F, sole, out = [], [], []
        for i in range(self.n):
            an, kn = (np.mean([self.joint(i, k + s) for s in 'NF'], 0) * (1, 1, 0) for k in ('an', 'kn'))
            P, u = self.body(i), unit(kn - an)
            t = (P[self.skin.foot].mean(0) - an) * (1, 1, 0)
            t = unit(t - u * (t @ u))
            F.append((an, u, t))
            Q = (P[self.skin.foot | self.skin.leg] - an) @ np.stack([u, t, Z], 1)
            q = Q[(np.abs(Q[:, 1] - 8) < 5) & (np.abs(Q[:, 2]) < 9) & (Q[:, 0] < 4)]
            sole.append(float(q[:, 0].min()))
            # How far toward his toes the head by his ankles has to be to clear them.
            q = Q[(Q[:, 0] > sole[-1] + 12.5) & (Q[:, 0] < sole[-1] + 18.5) & (np.abs(Q[:, 2]) < 5.8)]
            out.append(float((q[:, 1] + np.sqrt(5.8 ** 2 - q[:, 2] ** 2)).max()) if len(q) else 6.0)
        h, k = float(np.median(sole)) + 6.4, float(np.max(out))
        for i, (an, u, t) in enumerate(F):
            x = next(x for x in self.d['unique'][i]['j']['eq'] if x['type'] == e['type'])
            q = mat3(np.stack([u, t, np.cross(u, t)], 1)).to_quaternion()
            x['p'], x['q'] = [float(v) for v in an + u * h + t * k], [q.x, q.y, q.z, q.w]

    def lie(self, e, X, r):
        """A weight that lies on him and isn't held: on him, not in him."""
        eq = [[x for x in u['j']['eq'] if x['type'] == e['type']] for u in self.d['unique']]
        for k in range(len(eq[0])):
            at = [np.array(q['p'], float) + np.array(X, float) @ np.array(Quaternion((q['q'][3], *q['q'][:3])).to_matrix()).T for q in (x[k] for x in eq)]
            T = self.clear([self.push(i, at[i], r) for i in range(self.n)], at, r)
            for i in range(self.n):
                eq[i][k]['p'] = [float(v) for v in np.array(eq[i][k]['p'], float) + T[i]]

    def hold_kb(self, e):
        if e.get('hold') in ('hip', 'chest') and not e.get('hands'):
            self.lie(e, KB, KB_R)
            # It rests on his hips, a hand on each side of it.
            for i in range(self.n):
                q = next(x for x in self.d['unique'][i]['j']['eq'] if x['type'] == 'kb')
                c = np.array(q['p'], float) + np.array(Quaternion((q['q'][3], *q['q'][:3])).to_matrix()) @ [0, -12.8, 0]
                f = unit(self.joint(i, 'hip') - self.joint(i, 'neck'))
                for s, z in (('N', 1), ('F', -1)):
                    n = np.array([0, 0, -float(z)])
                    self.hands[i][s] = {'bell': 1.0}
                    self.close(i, s, c, R=np.stack([np.cross(f, n), f, n], 1))
            return
        if not e.get('hands'):
            return
        sides = self.who(e)
        eq = [next(x for x in u['j']['eq'] if x['type'] == 'kb') for u in self.d['unique']]
        R = [np.array(Quaternion((q['q'][3], *q['q'][:3])).to_matrix()) for q in eq]
        p = np.array([q['p'] for q in eq], float)
        if e['hold'] != 'rack':
            # In his hands wherever they are; two of them side by side on the handle, or one on each horn.
            horns = e['hold'] == 'horns'
            at = np.array([0, -6.0, 0]) if horns else np.array([0, 0.0, 0]) if e['hold'] == 'arm' else np.array([0, -0.9, 0.3])
            p = np.array([self.mean_grip(i, sides) - R[i] @ at for i in range(self.n)])
            if len(sides) > 1:
                way = np.sign(np.mean([(R[i].T @ (self.grips[i]['N'][0] - self.grips[i]['F'][0]))[0] for i in range(self.n)]))
                for i in range(self.n):
                    for s, k in (('N', way), ('F', -way)):
                        self.grips[i][s] = (p[i] + R[i] @ (at + [k * (7.0 if horns else 2.8), 0, 0]), self.grips[i][s][1])
                        self.close(i, s, self.grips[i][s][0])
        if e['hold'] in ('rack', 'hang'):
            level, R = R, self.tilt(p, R, sides)
            if self.d['form'] in ROUND:
                p = p + np.array([(a - b) @ at for a, b in zip(level, R)])  # (the handle stays in his fingers as it tilts)
                self.round_handle(p, R, sides)
        # (A swing goes back between his legs, not past the outside of one.)
        swing = self.d['form'].startswith('swing')
        q = 0 if len(sides) > 1 else -self.out(sides[0]) if swing else self.out(sides[0])
        T = self.shift(sides, self.way_round([p[i] + np.array(KB) @ R[i].T for i in range(self.n)], KB_R, q)) if e['hold'] in ('arm', 'hang') else None
        for i, x in enumerate(eq):
            k = Quaternion(mat3(R[i]).to_quaternion())
            x['p'], x['q'] = [float(v) for v in (p[i] if T is None else p[i] + T[i])], [k.x, k.y, k.z, k.w]

    def round_handle(self, p, R, sides):
        """Two hands on one kettlebell: its handle turns down toward the bell under their outer fingers, so
        each finger closes on it where that finger meets it."""
        F = self.B.R.F['hand.L'].to_3x3()
        for s in sides:
            m = self.thumb(s)  # (the left hand's own axes; the right is its mirror image)
            H = np.mean([((p[i] + HANDLE @ R[i].T - self.grips[i][s][0]) @ self.grips[i][s][1] + GRIP) * (-m, 1, 1) for i in range(self.n)], 0)
            H = H[::1 if H[0, 0] < H[-1, 0] else -1]  # from his first finger's side
            shape = dict(self.B.HANDS['hook'])
            for f in posing.FINGERS[1:]:
                x = (F.transposed() @ (self.B.R.J[f + '.L'][0] - self.B.R.J['wrist.L'])).x * 100
                _, y, z = H[np.argmax(H[:, 0] >= min(x, H[:, 0].max()))]
                shape[f] = closing(self.B, 1.62, y, z)[f]
            self.B.HANDS[k := 'handle ' + str(shape)] = shape
            self.shape(s, k)
            for i in range(self.n):
                self.close(i, s, self.grips[i][s][0])

    def tilt(self, p, R, sides):
        """A kettlebell turned about its handle, the same way round all along, until it's off his forearms."""
        A = []
        for i in range(self.n):
            P = self.body(i)[(self.skin.part == 'fa') & np.isin(self.skin.side, [self.side(s) for s in sides])]
            near = lambda a: np.linalg.norm(P - p[i] - R[i] @ [0, -12.8 * math.cos(a), -12.8 * math.sin(a)], axis=1).min()
            A.append([next((a for a in np.radians(np.arange(0, 80, 2)) * q if near(a) >= 8.0), 1.4 * q) for q in (1, -1)])
        A = np.array(A)
        A = self.smooth(A[:, [int(np.abs(A).sum(0).argmin())]], 1.5)[:, 0]
        return [r @ np.array([[1, 0, 0], [0, math.cos(a), -math.sin(a)], [0, math.sin(a), math.cos(a)]]) for r, a in zip(R, A)]

    def shift(self, sides, T):
        """Hands moved by T at each picture, eased along the way; nothing if they were clear all along."""
        if np.linalg.norm(T, axis=1).max() < 0.4:
            return None
        for i in range(self.n):
            for s in sides:
                self.close(i, s, self.grips[i][s][0] + T[i])
        return T

    def clear(self, T, X=None, r=0, w=1.5, reach=2, flat=False):
        """Moves that keep something (X[i], clear by r) out of him, eased along the way, and still whole
        where it was deepest."""
        order, ring = render.drape_order(self.d)
        q, m, out = np.asarray(T, float), len(order), np.array(T, float)
        for a, i in enumerate(order):
            near = [order[(a + k) % m if ring else min(max(a + k, 0), m - 1)] for k in range(-reach, reach + 1)]
            k = max(near, key=lambda n: float(np.linalg.norm(q[n])))
            if np.linalg.norm(q[k]) > np.linalg.norm(out[i]):
                out[i] = q[k]
        out = self.smooth(out, w)
        for _ in range(3 if X is not None else 0):
            # What the easing put back in him comes out again.
            more = np.array([self.push(i, np.asarray(X[i], float) + out[i], r, flat) for i in range(self.n)])
            if np.linalg.norm(more, axis=1).max() < 0.3:
                break
            out += self.smooth(more, 1.0)
        return out

    # ---------------------------------------------------------------- balls
    def hold_ball(self, e):
        """Between his palms, off his chest and legs; where the app has it when it's in the air."""
        r = (e.get('r') or 8) * 1.25
        C, held = [], []
        for i in range(self.n):
            q = next(x for x in self.d['unique'][i]['j']['eq'] if x['type'] == 'ball')
            c = np.array(q['p'], float)
            held.append(float(np.linalg.norm(c - (self.joint(i, 'hdN') + self.joint(i, 'hdF')) / 2)))
            # With his hands while he has it (the spine's source may have moved them); free in the air.
            k = held[i] = 1 - posing.smoothstep(13.0, 19.0, held[i])
            if k > 0:
                c = (1 - k) * c + k * np.mean([self.grips[i][s][0] + 0.8 * self.grips[i][s][1][:, 1] for s in 'NF'], 0)
            C.append(c)
        C = np.array(C)
        C = self.smooth(C, 0.6) + self.clear([self.push(i, [c], r + CLOTH) for i, c in enumerate(C)], C[:, None], r + CLOTH)
        C[:, 1] = np.maximum(C[:, 1], r + 0.1)
        self.held = held
        # A hand turns to it a few pictures before it's there.
        soon = self.clear(np.array(held)[:, None], w=1.5)[:, 0]
        for i in range(self.n):
            g = self.grips[i]
            if soon[i] <= 0.01:
                continue
            across = unit(g['N'][0] - g['F'][0]) if np.linalg.norm(g['N'][0] - g['F'][0]) > 2 else unit(self.joint(i, 'shN') - self.joint(i, 'shF'))
            wr = (self.joint(i, 'wrN') + self.joint(i, 'wrF')) / 2
            back = wr - C[i]
            back = unit(back - across * (back @ across))
            for s, q in (('N', 1), ('F', -1)):
                out = unit(across * q + back * 0.38)
                f = -back + 0.8 * g[s][1][:, 1]
                f = unit(f - out * (f @ out))
                self.hands[i][s] = {'ball': 1.0}
                self.close(i, s, C[i], R=np.stack([np.cross(f, -out), f, -out], 1), much=held[i], turned=max(held[i], soon[i]))
                # (A ball that's leaving doesn't pull his arms longer after it.)
                w, sh = np.array(self.hold[i][s]['at']), self.joint(i, 'sh' + s)
                self.hold[i][s]['at'] = [float(v) for v in w - unit(w - sh) * self.longer(i, s) * min(1, 5 * (1 - held[i]))]
        self.pieces.append(Piece('ball', gym.ball(r), lambda i: (self.roll[i], C[i]), see='him', holds='NF'))
        self.roll = []
        for i in range(self.n):
            a = unit(C[i] - (self.joint(i, 'wrN') + self.joint(i, 'wrF')) / 2)
            L = self.joint(i, 'shN') - self.joint(i, 'shF')
            L = unit(L - a * (L @ a))
            self.roll.append(np.stack([L, a, np.cross(L, a)], 1))

    # ---------------------------------------------------------------- bands, ropes, towels, cables
    def around(self, i, skip='NF', arms=True):
        keep = ~self.skin.hand if arms else ~(self.skin.hand | self.skin.arm)
        return soft.Around(self.body(i), self.skin.tri, keep)

    def under(self, i, s, at=6.0, r=0.7):
        """Where a band goes under the sole of foot s: its outer and inner edge, and the sole's middle."""
        side = self.side(s)
        H = self.pose(i)['foot.' + side] @ self.B.R.F['foot.' + side]
        R = C3I @ np.array(H.to_3x3())
        o = C3I @ np.array(H.translation) * 100
        if not hasattr(self, 'sole'):
            self.sole = {}
        if s not in self.sole:
            P = (self.body(i) - o) @ R
            m = self.skin.foot & (self.skin.side == side) & (np.abs(P[:, 1] - at) < 1.6)
            low = P[m, 2].min()
            q = P[m][P[m, 2] < low + 3.0]
            self.sole[s] = (q[:, 0].min(), q[:, 0].max(), low)
        lo, hi, low = self.sole[s]
        mid = self.joint(i, 'hip')
        a, b = (o + R @ np.array([x, at, low + r + 0.15]) for x in (lo - r - 0.25, hi + r + 0.25))
        if abs(a[2 if self.d['view'] == 'side' else 0] - mid[2 if self.d['view'] == 'side' else 0]) < abs(b[2 if self.d['view'] == 'side' else 0] - mid[2 if self.d['view'] == 'side' else 0]):
            a, b = b, a
        return a, b, o + R @ np.array([(lo + hi) / 2, at, low + r + 0.15]), R

    def clasp(self, i, at):
        """Both hands on one handle: N closes on it, F closes over N's fist."""
        if not hasattr(self, 'between'):
            # Which way round each fist is on it is one thing for the whole move. It's upright where the
            # cable pulls across him; else it turns slowly, and where the two fists don't agree on it, it's
            # as it was before and after.
            X = np.array([[q[s][1][:, 0] for s in 'NF'] for q in self.grips])
            way = lambda a, b: 1 if (a * b).sum(1).mean() > 0 else -1
            up = self.d['form'] in ('pallof', 'seatPallof')
            A = np.tile(Y, (self.n, 1)) if up else self.smooth(X[:, 0] + X[:, 1] * way(X[:, 0], X[:, 1]), 5.0)
            self.between = [(unit(a), {s: way(X[:, k], A) for k, s in enumerate('NF')}) for a in A]
        axis, sg = self.between[i]
        R = {s: turn(self.grips[i][s][1][:, 0], axis * sg[s]) @ self.grips[i][s][1] for s in 'NF'}
        self.hands[i]['F'] = {'cup': 1.0}
        for s in 'NF':
            self.close(i, s, at, R=R[s])
        at = at - unit(at - (self.joint(i, 'shN') + self.joint(i, 'shF')) / 2) * max(self.longer(i, s) for s in 'NF')
        for s in 'NF':
            self.close(i, s, at, R=R[s])
        return at, axis

    def longer(self, i, s):
        """How much longer an arm hand s, as it's now closed, wants than he has it: an elbow that locks for
        a picture or two lets go with a jerk."""
        p, R = self.grips[i][s]
        was, now = p - R @ GRIP, np.array(self.hold[i][s]['at'])
        return max(0.0, float(np.linalg.norm(now - self.joint(i, 'sh' + s)) - np.linalg.norm(was - self.joint(i, 'sh' + s))))

    def lean(self, i, s, sign, way, most=32.0):
        """Hand s turned a little so that what it holds runs out of it toward `way`. sign: at which end of
        the fist (+1 along the hand's X), the same in every picture, or the hand would turn over."""
        R = self.grips[i][s][1]
        a = R[:, 0] * sign
        q = Vector(a).rotation_difference(Vector(unit(way)))
        k = min(1.0, math.radians(most) / max(q.angle, 1e-6))
        return np.array(Quaternion((1, 0, 0, 0)).slerp(q, k).to_matrix()) @ R

    def grasp(self, i, s, sign, tail=7.0):
        """A strap's way through fist s, from the side it comes in at to its hanging end."""
        p, R = self.grip(self.pose(i), s)
        a = R[:, 0] * sign
        down = -Y * 0.9 - a * 0.55
        return p + a * 4.6, [p + a * 2.4, p, p - a * 2.4, p - a * 4.6, p - a * 5.4 + down * 1.6, p - a * 5.8 + down * tail * 0.55, p - a * 5.9 + down * tail]

    def hold_band(self, e):
        form = self.d['form']
        if e.get('between'):
            return self.stretched(e, 'band')
        if form == 'bandGM':
            return self.band_back(e)
        if form == 'seatLegPress':
            return self.band_sole(e)
        both = form in ('bandOhExt', 'pallof', 'seatPallof')
        src = e['from']
        if 'door' in self.props:
            src = [self.door_at(), src[1]]
        feet = isinstance(src, str)
        r = 0.72
        N1, N2, N3 = 52, 9, 9
        for s in 'NF':
            self.shape(s, 'grip')
        data = []

        def end_of(i, s, p):
            if feet:
                return self.under(i, s)[0]
            return np.array([src[0], -src[1], 0.0 if len(src) < 3 else math.copysign(src[2], p[2])])
        move = self.room('N' if both else 'NF', end_of, both) if e.get('route') != 'back' else None
        for i in range(self.n):
            at = {}
            if both:
                g = self.grips[i]
                c, a = self.clasp(i, at=(g['N'][0] + g['F'][0]) / 2 + (move['N'][i] if move else 0))
                at = {'N': (c, a)}
            elif move:
                for s in 'NF':
                    if np.abs(move[s]).max() > 0.05:
                        self.close(i, s, self.grips[i][s][0] + move[s][i])
            S = self.pose(i)
            for s in 'NF':
                if s not in at:
                    p, R = self.grip(S, s)
                    at[s] = at['N'] if both else (p, R[:, 0])
            A = self.around(i)
            lines = {}
            for k, s in enumerate('NF'):
                p, a = at[s]
                if feet:
                    end = self.under(i, s)[0]
                else:
                    x, y = src[0], -src[1]
                    q = math.copysign(1, self.grips[i][s][0][2 if self.d['view'] == 'side' else 1]) if not both else (1 if s == 'N' else -1)
                    end = np.array([x - 2.2 * math.copysign(1, x), y, 0.0]) + (Z if self.d['view'] == 'side' else Y) * q * 0.9
                    if len(src) > 2:
                        end = np.array([x, y, q * src[2]])
                way = [p, *self.via(i, e, s, p, end), end]
                L = soft.taut(way, A, r + CLOTH + 0.25, N1 + 8, free=3.0)
                lines[s] = (p, a, L)
            data.append((at, lines, [self.under(i, s) for s in 'NF'] if feet else None))
        # Eased along the way he moves, like the rest of him.
        for s in 'NF':
            Q = self.smooth(np.array([np.concatenate([d[1][s][0][None], d[1][s][1][None], d[1][s][2]]) for d in data]), 0.9)
            for i, d in enumerate(data):
                d[1][s] = (d[1][s][0], d[1][s][1], Q[i][2:])

        def shape(i):
            _, lines, un = data[i]
            P, run = [], {}
            for s in 'NF':
                p, a, L = lines[s]
                d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(L, axis=0), axis=1))]
                k = np.stack([np.interp(9.6, d, L[:, j]) for j in range(3)])
                run[s] = (k, soft.along(np.concatenate([k[None], L[d > 9.9]]), N1))
                if both and s == 'F':
                    continue
                X0 = unit(a)
                Rg = np.stack([X0, *self.square(X0, k - p)], 1)
                P += [moved(q, Rg, p) for q in soft.handle_grip()]
                P.append(soft.sling(p - X0 * 6.75, p + X0 * 6.75, k))
                P += soft.knot(k, run[s][1][3] - k, r)
            rad = lambda L: np.clip(r * math.sqrt(70 / max(40.0, soft.length(L))), 0.58, 0.86)
            if feet:
                (oN, iN, mN, _), (oF, iF, mF, _) = un
                A, B = run['N'][1], run['F'][1]
                under = [soft.along([oN, mN, iN], N2)[1:], soft.along([iN, iF], N3)[1:-1], soft.along([iF, mF, oF], N2)]
                L = np.concatenate([A, *under, B[::-1][1:]])
                for _ in range(2):
                    L[1:-1] = 0.25 * L[:-2] + 0.5 * L[1:-1] + 0.25 * L[2:]
                P.append(soft.tube(L, (rad(A) + rad(B)) / 2))
            else:
                L = np.concatenate([run['N'][1], run['F'][1][::-1]]) if not (len(src) > 2) else None
                if L is None:
                    # Round the chair's back, from one post to the other.
                    A, B = run['N'][1], run['F'][1]
                    back = soft.along([A[-1], A[-1] + [-5.5, 0, -1], B[-1] + [-5.5, 0, 1], B[-1]], 22)[1:-1]
                    L = np.concatenate([A, back, B[::-1]])
                    for _ in range(3):
                        L[1:-1] = 0.25 * L[:-2] + 0.5 * L[1:-1] + 0.25 * L[2:]
                P.append(soft.tube(L, (rad(run['N'][1]) + rad(run['F'][1])) / 2))
            return P
        self.pieces.append(Piece('band', shape=shape, see='him', holds='N' if both else 'NF'))
        if not feet and len(src) == 2:
            self.anchor = (src[0], -src[1])

    @staticmethod
    def square(a, toward):
        y = toward - a * (toward @ a)
        y = unit(y) if np.linalg.norm(y) > 1e-3 else unit(np.cross(a, Z + 0.3 * X))
        return y, np.cross(a, y)

    def via(self, i, e, s, p, end):
        """Points that say which way round him a band goes."""
        j, q = (lambda k: self.joint(i, k)), (1 if s == 'N' else -1)
        lat = unit(j('shN') - j('shF')) * q
        f = C3I @ np.array(posing._rb(self.d['unique'][i]['j']['q']['chest']).col[2])
        if e.get('route') == 'back':
            return [j('neck') - 15 * f + 5 * lat, j('hip') - 19 * f + 8 * lat, j('hip') * 0.5 + end * 0.5 - 12 * f]
        if e.get('route') == 'arms':
            return [j('sh' + s) - 13 * Y - 2 * f]
        if self.d['form'] == 'bandPress':
            # Up the outside of the arm, behind it.
            return [j('el' + s) - 6 * f + 5 * lat, j('hp' + s) + 13 * lat]
        return []

    def stretched(self, e, kind):
        """Held by its two ends and pulled apart."""
        sg = {s: self.thumb(s) for s in 'NF'}
        for s in 'NF':
            self.shape(s, 'grip' if kind == 'band' else 'rod')
        lines = []
        for i in range(self.n):
            g = self.grips[i]
            for s, t in (('N', 'F'), ('F', 'N')):
                self.close(i, s, g[s][0], R=self.lean(i, s, sg[s], g[t][0] - g[s][0]))
            a, ta = self.grasp(i, 'N', sg['N'], 9 if kind == 'towel' else 7)
            b, tb = self.grasp(i, 'F', sg['F'], 9 if kind == 'towel' else 7)
            A = self.around(i)
            L = soft.taut([a, b], A, (0.35 if kind == 'band' else 1.3) + CLOTH, 60, free=4.0)
            lines.append(np.concatenate([soft.along(ta, 22)[::-1], L, soft.along(tb, 22)]))
        lines = list(self.smooth(np.array(lines), 0.8))
        n = len(lines[0])
        hand = np.zeros(n)
        hand[:22] = hand[-22:] = 1
        for _ in range(12):
            hand[1:-1] = 0.25 * hand[:-2] + 0.5 * hand[1:-1] + 0.25 * hand[2:]

        def shape(i):
            L = lines[i].copy()
            for _ in range(3):
                L[1:-1] = 0.25 * L[:-2] + 0.5 * L[1:-1] + 0.25 * L[2:]
            if kind == 'towel':
                return [soft.towel(L, 3.9 - 0.5 * hand, 3.1 - 0.1 * hand)]
            return [soft.ribbon(L, Y * 1.0 + 0.15 * Z, 4.2 - 1.9 * hand, 0.32 + 0.9 * hand)]
        self.pieces.append(Piece(kind, shape=shape, see='him', holds='NF'))

    def band_back(self, e):
        """A loop band: under both feet, up to his hands and across the top of his back."""
        for s in 'NF':
            self.shape(s, 'grip')
        # His hands come forward until what's between them lies on the top of his back.
        T = []
        for i in range(self.n):
            f = C3I @ np.array(posing._rb(self.d['unique'][i]['j']['q']['chest']).col[2])
            a, b = (self.grips[i][s][0] for s in 'NF')
            line = a + (b - a) * np.linspace(0.25, 0.75, 15)[:, None]
            k = 0.0
            while k < 24 and self.depth(i, line + f * k)[0].min() >= 0.5 + CLOTH:
                k += 0.4
            T.append(f * k)
        self.shift('NF', self.clear(T, w=3.5))
        lines, ups = [], []
        for i in range(self.n):
            A = self.around(i, arms=False)
            g = {s: self.grip(self.pose(i), s)[0] for s in 'NF'}
            j = lambda k: self.joint(i, k)
            f = C3I @ np.array(posing._rb(self.d['unique'][i]['j']['q']['chest']).col[2])
            up = unit(j('neck') - j('hip'))
            top = soft.taut([g['N'], j('neck') - 13 * f + 2 * up + 8 * Z, j('neck') - 13 * f + 2 * up - 8 * Z, g['F']], A, 0.3 + CLOTH, 50)
            # Down the outside of his arms.
            S = self.pose(i)
            legs = {}
            for s, q in (('N', 1), ('F', -1)):
                e = C3I @ np.array(S['fa1.' + self.side(s)] @ posing.bones(self.B.R)['fa1.' + self.side(s)][0]) * 100
                legs[s] = soft.taut([g[s], (g[s] + e) / 2 + Z * q * 8, e + Z * q * 9, self.under(i, s)[0]], self.around(i), 1.5 + CLOTH, 40, free=5.0)
            (oN, iN, mN, _), (oF, iF, mF, _) = (self.under(i, s, r=0.3) for s in 'NF')
            under = [soft.along([oN, mN, iN], 9)[1:], soft.along([iN, iF], 9)[1:-1], soft.along([iF, mF, oF], 9)]
            L = np.concatenate([top, legs['F'][1:], under[2][::-1][1:], under[1][::-1], under[0][::-1], legs['N'][::-1][1:]])
            lines.append(L)
            d, k = A.tree.query(L)
            n = A.n[k] * np.clip(1 - (d - 2) / 6, 0, 1)[:, None] + 0.25 * f
            n[50:] = X
            a, b = 50 + 39, 50 + 39 + len(np.concatenate(under)) - 1
            n[a:b] = Y
            ups.append(n)
        lines = list(self.smooth(np.array(lines), 0.9))
        ups = list(self.smooth(np.array(ups), 0.9))

        def shape(i):
            L, U = lines[i].copy(), ups[i].copy()
            for _ in range(3):
                L = 0.25 * np.roll(L, 1, 0) + 0.5 * L + 0.25 * np.roll(L, -1, 0)
            for _ in range(10):
                U = 0.25 * np.roll(U, 1, 0) + 0.5 * U + 0.25 * np.roll(U, -1, 0)
            return [soft.ribbon(np.concatenate([L, L[:1]]), np.concatenate([U, U[:1]]), 3.0, 0.4)]
        self.pieces.append(Piece('band', shape=shape, see='him', holds='NF'))

    def band_sole(self, e, kind='band'):
        """Round the sole of his N foot, an end in each hand."""
        for s in 'NF':
            self.shape(s, 'grip' if kind == 'band' else 'rod')
        F = [self.under(i, 'N', 7.5 if kind == 'band' else 6.0, 0.3 if kind == 'band' else 1.0) for i in range(self.n)]
        sg = {}
        for s in 'NF':
            v = [self.grips[i][s][1][:, 0] @ unit(F[i][2] - self.grips[i][s][0]) for i in range(self.n)]
            sg[s] = 1 if np.mean(v) > 0 else -1
        if kind == 'towel' or abs(np.mean(v)) < 0.5:
            sg = {s: -self.thumb(s) for s in 'NF'}
        lines, ups = [], []
        for i in range(self.n):
            o, n, m, R = F[i]
            g = self.grips[i]
            for s, t in (('N', o), ('F', n)):
                self.close(i, s, g[s][0], R=self.lean(i, s, sg[s], t - g[s][0]))
            a, ta = self.grasp(i, 'N', sg['N'])
            b, tb = self.grasp(i, 'F', sg['F'])
            A = self.around(i)
            gap = (0.3 if kind == 'band' else 1.3) + CLOTH
            LN = soft.taut([a, o], A, gap, 46, free=4.0)
            LF = soft.taut([b, n], A, gap, 46, free=4.0)
            L = np.concatenate([soft.along(ta, 22)[::-1], LN, soft.along([o, m, n], 12)[1:-1], LF[::-1], soft.along(tb, 22)])
            lines.append(L)
            U = np.broadcast_to(R[:, 1], L.shape).copy()
            ups.append(U)
        lines, ups = list(self.smooth(np.array(lines), 0.9)), list(self.smooth(np.array(ups), 0.9))
        hand = np.zeros(len(lines[0]))
        hand[:22] = hand[-22:] = 1
        for _ in range(12):
            hand[1:-1] = 0.25 * hand[:-2] + 0.5 * hand[1:-1] + 0.25 * hand[2:]

        def shape(i):
            L = lines[i].copy()
            for _ in range(3):
                L[1:-1] = 0.25 * L[:-2] + 0.5 * L[1:-1] + 0.25 * L[2:]
            if kind == 'towel':
                return [soft.towel(L, 3.9 - 0.5 * hand, 3.1 - 0.1 * hand)]
            return [soft.ribbon(L, ups[i], 3.6 - 1.4 * hand, 0.35 + 0.85 * hand)]
        self.pieces.append(Piece(kind, shape=shape, see='him', holds='NF'))

    def hold_towel(self, e):
        if e.get('between'):
            return self.stretched(e, 'towel')
        if isinstance(e['from'], str):
            return self.band_sole(e, 'towel')
        # Round a door's handle, an end in each hand.
        x = self.door_at()
        for s in 'NF':
            self.shape(s, 'rod')
        sg = {s: self.thumb(s) for s in 'NF'}
        ring = np.array([x - 5.6, 100.0, 0.0])
        self.lever = ring
        lines = []
        for i in range(self.n):
            g = self.grips[i]
            for s in 'NF':
                self.close(i, s, g[s][0], R=self.lean(i, s, sg[s], ring - g[s][0], 40))
            a, ta = self.grasp(i, 'N', sg['N'], 10)
            b, tb = self.grasp(i, 'F', sg['F'], 10)
            mid = [ring + [-0.5, 0.6, 3.0], ring + [1.0, 2.2, 1.6], ring + [1.6, 2.6, 0], ring + [1.0, 2.2, -1.6], ring + [-0.5, 0.6, -3.0]]
            lines.append(np.concatenate([soft.along(ta, 22)[::-1], soft.along([a, *mid, b], 60), soft.along(tb, 22)]))
        lines = list(self.smooth(np.array(lines), 0.9))

        def shape(i):
            L = lines[i].copy()
            for _ in range(5):
                L[1:-1] = 0.25 * L[:-2] + 0.5 * L[1:-1] + 0.25 * L[2:]
            return [soft.towel(L, 3.6, 3.0)]
        self.pieces.append(Piece('towel', shape=shape, see='him', holds='NF'))

    def pulley_for(self, s):
        """The pulley the cable in hand s runs from: its middle, and which way its tower faces."""
        for p in self.props.get('cable', []):
            if p.get('to', 'both') == 'both' or p['to'][-1] == s:
                return np.array([p['x'], -p['y'], 0.0]), p.get('face') or (-1 if p['x'] > 0 else 1)
        return None, 1

    def run(self, c, clip, r=3.95):
        """Where a cable to `clip` leaves the wheel at c."""
        u = unit(clip - c)
        n = np.cross(Z, u)
        n = unit(n) * (1 if (n[1] > 0) == (u[1] < 0.1) else -1)
        return c + n * r

    def hold_handle(self, e):
        if self.d['form'] == 'rowCable':
            return self.hold_vbar(e)
        both = e.get('hands') == 'both' and e.get('shared')
        sides = 'N' if both or e.get('hands') == 'N' else 'NF'
        for s in sides:
            self.shape(s, 'grip')
        got = []
        move = self.room(sides, lambda i, s, p: self.pulley_for(s)[0], both)
        for i in range(self.n):
            at = {}
            if both:
                g = self.grips[i]
                at['N'] = self.clasp(i, at=(g['N'][0] + g['F'][0]) / 2 + move['N'][i])
            else:
                for s in sides:
                    if np.abs(move[s]).max() > 0.05:
                        self.close(i, s, self.grips[i][s][0] + move[s][i])
            S = self.pose(i)
            A = self.around(i)
            for s in sides:
                p, a = at.get(s) or (lambda g: (g[0], g[1][:, 0]))(self.grip(S, s))
                c, _ = self.pulley_for(s)
                L = soft.taut([p, self.run(c, p)], A, 1.1 + CLOTH, 40, free=3.0)
                at[s] = (p, unit(a), L)
            got.append(at)
        for s in sides:
            Q = self.smooth(np.array([g[s][2] for g in got]), 0.9)
            for i in range(self.n):
                got[i][s] = (*got[i][s][:2], Q[i])

        def shape(i):
            P = []
            for s in sides:
                p, a, L = got[i][s]
                d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(L, axis=0), axis=1))]
                k = np.stack([np.interp(9.4, d, L[:, j]) for j in range(3)])
                Rg = np.stack([a, *self.square(a, k - p)], 1)
                P += [moved(q, Rg, p) for q in soft.handle_grip()]
                w = unit(k - p)
                P.append(soft.sling(p - a * 6.75, p + a * 6.75, k, w=2.6, t=0.32))
                P.append(torus(k + w * 0.3, np.cross(w, a), 1.2, 0.32, 'steel', 24, 8))
                P.append(lathe([(0, 0.5), (0.1, 0.85), (2.4, 0.85), (2.9, 0.4)], k + w * 1.4, w, 'steel', 18))
                P.append(soft.tube(soft.along(np.concatenate([(k + w * 3.6)[None], L[d > 14]]), 40), 0.33, 'cable', 10))
            return P
        self.pieces.append(Piece('handle and cable', shape=shape, see='him', holds=sides))

    def hold_vbar(self, e):
        """A close row handle: two upright grips joined ahead of his hands."""
        half = 5.4
        for s in 'NF':
            self.shape(s, 'grip')
        C, c = [], self.pulley_for('N')[0]
        for i in range(self.n):
            m = self.mean_grip(i)
            m[2] = 0
            C.append(m)
        C = self.smooth(np.array(C), 0.9)
        turnR = []
        for i in range(self.n):
            u = unit(c - C[i])
            up = unit(np.cross(Z, u))
            up = up if up[1] > 0 else -up
            R = np.stack([np.cross(up, Z), up, Z], 1)
            turnR.append(R)
            for s, q in (('N', 1), ('F', -1)):
                g = self.grips[i][s][1]
                f = g[:, 1] - Z * g[2, 1] * 0.8
                f = unit(f - up * (f @ up))
                xx = up * (1 if g[:, 0] @ up > 0 else -1)
                self.close(i, s, C[i] + Z * q * half, R=np.stack([xx, f, np.cross(xx, f)], 1))
        parts = gym.vbar(half)
        sgx = math.copysign(1, (c - C[0])[0])
        nose = [C[i] + unit(c - C[i]) * 13.5 for i in range(self.n)]
        self.pieces.append(Piece('row handle', parts, lambda i: (turnR[i] @ np.diag([sgx * math.copysign(1, turnR[i][0, 0]), 1, 1]), C[i]), see='him', holds='NF'))
        self.pieces.append(Piece('cable', shape=lambda i: [soft.cable(nose[i], self.run(c, nose[i]), 0.33)], see='him'))

    def hold_rope(self, e):
        """A rope in both hands, doubled over its clip, a knob past each fist."""
        c, _ = self.pulley_for('N')
        for s in 'NF':
            self.shape(s, 'grip')
        move = self.room('NF', lambda i, s, p: c, lead=())
        for i in range(self.n):
            for s in 'NF':
                self.grips[i][s] = (self.grips[i][s][0] + move[s][i], self.grips[i][s][1])
        mids = [self.mean_grip(i) for i in range(self.n)]
        sg = {}
        for s in 'NF':
            v = [self.grips[i][s][1][:, 0] * self.thumb(s) @ unit(c - self.grips[i][s][0]) for i in range(self.n)]
            sg[s] = self.thumb(s) * (1 if np.mean(v) > -0.25 else -1)
        # The clip is clear of him, and the rope's two halves are as long in every picture.
        ahead, apart = [], []
        for i in range(self.n):
            w = unit(c - mids[i])
            q = mids[i] + w * np.arange(0, 40, 1.0)[:, None]
            bad = np.nonzero(self.depth(i, q[:23])[0] < 3.4)[0]
            ahead.append(max(13.0, bad.max() + 1.0 if len(bad) else 0.0))
            v = (self.grips[i]['N'][0] - self.grips[i]['F'][0]) / 2
            apart.append(np.linalg.norm(v - w * (v @ w)))
        long = max(math.hypot(a, b) for a, b in zip(ahead, apart))
        ahead = self.smooth(np.array([math.sqrt(max(a * a, long ** 2 - b * b)) for a, b in zip(ahead, apart)])[:, None])[:, 0]
        got = []
        for i in range(self.n):
            g = self.grips[i]
            clip = mids[i] + unit(c - mids[i]) * ahead[i]
            clip = clip + self.push(i, [clip], 3.4)
            for s in 'NF':
                p, R = g[s][0], self.lean(i, s, sg[s], clip - g[s][0], 35)
                self.close(i, s, p, R=R)
                self.close(i, s, p - unit(p - self.joint(i, 'sh' + s)) * self.longer(i, s), R=R)
            S = self.pose(i)
            A = self.around(i)
            H = {s: self.grip(S, s) for s in 'NF'}
            L0 = soft.taut([clip, self.run(c, clip)], A, 1.6 + CLOTH, 50, free=2.0)
            d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(L0, axis=0), axis=1))]
            way = unit(np.stack([np.interp(5.0, d, L0[:, j]) for j in range(3)]) - clip)
            row = {}
            for s in 'NF':
                p, R = H[s]
                a = R[:, 0] * sg[s]
                side = unit(p - clip - way * ((p - clip) @ way) + 1e-6 * Z)
                T = soft.taut([clip + side * 0.9, p + a * 4.8], A, 1.3 + CLOTH, 34, free=4.0)
                row[s] = np.concatenate([T, soft.along([p + a * 3.6, p - a * 5.6], 16)])
            got.append((clip, way, row['N'], row['F'], soft.along(np.concatenate([(clip + way * 4.6)[None], L0[d > 5.2]]), 40)))
        got = [self.smooth(np.array([x[k] for x in got]), 0.9) for k in range(5)]

        def shape(i):
            clip, way, P = got[0][i], unit(got[1][i]), []
            for L in (got[2][i], got[3][i]):
                L = L.copy()
                for _ in range(4):
                    L[1:-1] = 0.25 * L[:-2] + 0.5 * L[1:-1] + 0.25 * L[2:]
                P.append(soft.rope(soft.along(L, 64)))
                end = unit(L[-1] - L[-3])
                P.append(lathe([(-0.9, 1.3), (-0.7, 2.0), (0.0, 2.35), (1.6, 2.35), (2.4, 2.0), (2.7, 1.2)], L[-1], end, 'rubber', 28))
            P.append(lathe([(-1.6, 1.3), (-1.5, 2.5), (1.5, 2.5), (1.8, 1.9), (2.4, 0.8)], clip, way, 'steel', 30))
            P.append(torus(clip + way * 3.4, np.cross(way, Z), 1.15, 0.32, 'steel', 24, 8))
            P.append(soft.tube(got[4][i], 0.33, 'cable', 10))
            return P
        self.pieces.append(Piece('rope and cable', shape=shape, see='him', holds='NF'))

    # ---------------------------------------------------------------- what he's on
    def trim(self, x, w, h, soft, half=30.0, most=9.0):
        """A box (or a bench's end) cut back where its edge would be in his shins or his back: its x and width."""
        lo = hi = 0.0
        for i in range(self.n):
            P = self.body(i)[~(self.skin.arm | self.skin.hand | self.skin.foot)]
            P = P[(P[:, 1] < h - 1.0 - soft) & (np.abs(P[:, 2]) < half)]
            l, r = P[:, 0] - x, x + w - P[:, 0]
            a, b = l[(l > 0) & (l < most)], r[(r > 0) & (r < most)]
            lo, hi = max(lo, a.max() if len(a) else 0), max(hi, b.max() if len(b) else 0)
        lo, hi = max(0.0, lo - soft + 0.1) if lo else 0.0, max(0.0, hi - soft + 0.1) if hi else 0.0
        return x + lo, w - lo - hi

    def prop_box(self, p):
        x, w, h = p['x'], p['w'], p['h']
        # Its top meets the soles of the feet that are on it.
        low, tips = [], []
        for i in range(self.n):
            for s in 'NF':
                F = self.body(i)[self.skin.foot & (self.skin.side == self.side(s))]
                P = F[(F[:, 0] > x + 1) & (F[:, 0] < x + w - 1)]
                if len(P) > 40 and abs(P[:, 1].min() - h) < 4:
                    low.append(P[:, 1].min() - h)
                    tips.append((self.joint(i, 'an' + s)[1], F[F[:, 1] < P[:, 1].min() + 0.8][:, 0].min()))
        if low:
            h += float(np.percentile(low, 30)) + 0.3
            if h < 14:
                # A step for his calves reaches back under the balls of his feet, where they are when he's highest.
                edge = min(x, max(tips)[1])
                x, w = edge, w + x - edge
        else:
            h += min(0.0, self.rest_on(np.array([x + w / 2, h, 0]), Y, 30, (6 - w / 2, w / 2 - 6), self.skin.trunk, press=1.0))
        if h >= 14:
            x, w = self.trim(x, w, h, 0.3 if self.d['form'] == 'stepUp' else 0.8)
        if h < 14:
            parts = gym.step(x, w, h, floor=self.floor)
        elif self.d['form'] == 'stepUp':
            parts = gym.plyo(x, w, h, floor=self.floor)
        else:
            parts = gym.couch(x, w, h, floor=self.floor)
        self.pieces.append(Piece('box', parts))

    def prop_bench(self, p):
        if p.get('end'):
            lift = self.rest_on(np.array([p['x'] + p['w'] / 2, p['h'], 0]), Y, 30, (-p['w'] / 2, p['w'] / 2), self.skin.trunk)
            parts = gym.bench_end(p['x'], p['w'], p['h'] + lift, floor=self.floor)
        elif not p.get('incline'):
            lift = self.rest_on(np.array([p['x'] + p['w'] / 2, p['h'], 0]), Y, 14, (-p['w'] / 2, p['w'] / 2))
            posts = None
            if all('hdN' in u['held'] for u in self.d['unique']):
                # Lying face down he holds its front legs.
                for s in 'NF':
                    self.shape(s, 'foam')
                x, y, z = np.mean([self.grips[i][s][0] * (1, 1, q) for i in range(self.n) for s, q in (('N', 1), ('F', -1))], 0)
                posts = (x, max(13.5, z - 1.5))
                for i in range(self.n):
                    for s, q in (('N', 1), ('F', -1)):
                        self.close(i, s, [x, y, q * posts[1]], Y)
            parts = gym.bench_flat(p['x'], p['w'], p['h'] + lift, self.floor, posts)
        else:
            inc, back, seat = math.radians(p['incline']), p.get('back', -1), p.get('seat', 36)
            hx = p['x'] + p['w'] - seat if back < 0 else p['x'] + seat
            nb = np.array([-back * math.sin(inc), math.cos(inc), 0])
            db = np.array([back * math.cos(inc), math.sin(inc), 0])
            o = np.array([hx, p['h'], 0.0])
            L = p['w'] - seat
            u = unit(np.cross(Z, nb))
            sg = math.copysign(1, u @ db)
            lift = self.rest_on(o, nb, 14, (sg * 14, sg * (L - 2)), self.skin.trunk)
            sd = -back
            us = unit(np.cross(Z, Y))
            sg2 = math.copysign(1, us[0] * sd)
            low = self.rest_on(o, Y, 14, (sg2 * 4, sg2 * (seat - 1)), self.skin.trunk | self.skin.leg) if back < 0 else 0.0
            # Chest down on it, his thighs pass the pad's lower end: it starts above them.
            gap = 2.0
            if back > 0:
                for i in range(self.n):
                    P = self.body(i)[self.skin.leg] - o
                    P = P[(np.abs(P[:, 2]) < 17) & (P @ nb < lift) & (P @ nb > lift - 8)]
                    a = P @ db
                    gap = max([gap, *(a[(a > -4) & (a < L / 2)] + 1.0)])
            parts = gym.bench_up(p, lift, low, self.floor, gap)
        self.lift = lift
        self.pieces.append(Piece('bench', parts))

    def prop_rack(self, p):
        x, h = p['x'], p['h']
        if p.get('d') == 0:
            # A bench station: behind his head, hooks toward his feet.
            self.pieces.append(Piece('rack', gym.stands(x, h, p.get('top', h + 24), 1, floor=self.floor)))
        else:
            # He has stepped back from it: far enough that it stands clear of him in the picture.
            x = max(x, 84)
            self.pieces.append(Piece('rack', gym.stands(x, h, min(p.get('top', 205), 172), -1, floor=self.floor)))

    def prop_smith(self, p):
        p = {**p, 'x': getattr(self, 'rail', p['x'])}
        top = p.get('top') or min(210, max(p['h'] + 48, 172))
        # Seen from behind him, its frame is ahead of him.
        C, ahead = self.bar, render.default_view(self.d)[0] < 0
        if ahead:
            top = max(top, 10 + max(float(self.body(i)[:, 1].max()) for i in range(self.n)))
        self.pieces.append(Piece('smith', gym.smith(p['x'], p['h'], top, floor=self.floor, ahead=ahead)))
        self.pieces.append(Piece('smith ride', gym.smith_ride(), lambda i: (gym.TURN if ahead else np.eye(3), C[i])))

    def prop_bar(self, p):
        """He hangs from it: one bar that stays where it is, where his hands close on average."""
        G = np.array([self.grips[i][s][0] for i in range(self.n) for s in 'NF'])
        x, y = float(G[:, 0].mean()), float(G[:, 1].mean())
        for s in 'NF':
            self.shape(s, 'grip')
        for i in range(self.n):
            for s in 'NF':
                self.close(i, s, [x, y, self.grips[i][s][0][2]], Z)
        self.pieces.append(Piece('pull-up bar', gym.pullup(x, y, floor=self.floor)))

    def prop_dip(self, p):
        """His weight is on the heels of his hands: palms down on the bars, fingers over their outside."""
        W = [self.grips[i][s][0] - self.grips[i][s][1] @ GRIP for i in range(self.n) for s in 'NF']
        x, y, z = (float(np.mean(v)) for v in np.abs(np.array(W)).T)
        x = float(np.mean([w[0] for w in W]))
        for s in 'NF':
            self.shape(s, 'foam')
        a = math.radians(38)
        bar = np.array([x, y, z]) + np.array([0, -math.sin(a), math.cos(a)]) * 7.9 - np.array([0, math.cos(a), math.sin(a)]) * (PALM + 2.35)
        for i in range(self.n):
            for s in 'NF':
                q = math.copysign(1, self.grips[i][s][0][2])
                f, n = np.array([0, -math.sin(a), q * math.cos(a)]), np.array([0, -math.cos(a), -q * math.sin(a)])
                self.close(i, s, bar * (1, 1, q), R=np.stack([np.cross(f, n), f, n], 1))
        self.pieces.append(Piece('dip bars', gym.dips(p['x'], bar[1], bar[2], floor=self.floor)))

    # ---------------------------------------------------------------- what stands by him
    def prop_cable(self, p):
        x, y = p['x'], -p['y']
        face = p.get('face') or (-1 if x > 0 else 1)
        top = p.get('top') or (y + 17 if y > 150 else 150 if y > 100 else 112)
        self.pieces.append(Piece('cable tower', gym.tower(x, y, face, top, self.floor, arm=self.set_back(-face, abs(x)))))
        if self.d['form'] == 'curlCable':
            c = np.array([x, y, 0.0])
            k = [self.ez[i][1] + self.ez[i][0] @ np.array([0, 0.35, 0]) for i in range(self.n)]

            def shape(i):
                w = unit(self.run(c, k[i]) - k[i])
                return [torus(k[i] + w * 2.9, np.cross(w, Z), 1.25, 0.34, 'steel', 24, 8), lathe([(0, 0.5), (0.1, 0.85), (2.4, 0.85), (2.9, 0.4)], k[i] + w * 4.0, w, 'steel', 18), soft.cable(k[i] + w * 6.4, self.run(c, k[i]), 0.33)]
            self.pieces.append(Piece('cable', shape=shape, see='him'))

    def set_back(self, q, x):
        """How much further back a column behind a pulley at x (on his q side) stands so as not to hide
        him, when it's nearer the camera than he is."""
        a = math.radians(render.default_view(self.d)[0])
        c, s = math.cos(a), math.sin(a)
        if q * s <= 0:
            return 0.0
        k = self.skin.trunk | self.skin.head | self.skin.leg
        him = max(float((q * (P[:, 0] * c - P[:, 2] * s)).max()) for P in (self.body(i)[k] for i in range(0, self.n, 3)))
        return float(np.clip((him + 2 + 5.5 * abs(s)) / c + 4 - (x + 15), 0, 24))

    def door_at(self):
        """Where the door stands: where the app has it, or just past whatever of him reaches furthest."""
        p = self.props['door'][0]
        q = math.copysign(1, p['x'])
        far = max((self.body(i)[:, 0] * q).max() for i in range(0, self.n, 3))
        return q * max(abs(p['x']), far + 3.0)

    def prop_door(self, p):
        form = self.d['form']
        if form == 'doorRow':
            return self.door_frame(p)
        x = self.door_at()
        if form == 'towelRow':
            parts = gym.door(x, 8.5, -74, lever_at=False) + gym.lever(x, 100, 5.5, -1)
        else:
            ay = self.anchor[1]
            high = ay > 185
            parts = gym.door(abs(x), 14 if high else 0.0, -68 if high else -80, lever_at=not high)
            parts += gym.door_anchor(abs(x), ay, high)
            if x < 0:
                parts = [moved(q, np.diag([-1.0, 1, 1])) for q in parts]
        # Sitting, he'd be small beside a whole one: it runs out of the picture unless the band hangs from its top.
        self.pieces.append(Piece('door', parts, see='cut' if form in ('seatRow', 'seatPallof') else 'in'))

    def door_frame(self, p):
        """He stands in a doorway and holds one side of its frame, a hand on each edge."""
        x, half = p['x'] + 0.8, 6.0
        for s in 'NF':
            self.shape(s, 'edge')
        ys = np.mean([self.joint(i, 'wrN')[1] for i in range(self.n)])
        for i in range(self.n):
            for s, q in (('N', 1), ('F', -1)):
                f = unit([1, 0.0, -0.10 * q])
                xx = Y * (1 if self.side(s) == 'R' else -1)
                n = np.cross(xx, f)
                self.close(i, s, [x + 1.75, ys, q * (half - 1.75)], R=np.stack([xx, f, n], 1))
        self.pieces.append(Piece('doorway', gym.doorway(x)))

    def prop_table(self, p):
        """He hangs from its edge: fingers over the top, thumbs under."""
        for s in 'NF':
            self.shape(s, 'edge')
        t = 3.5
        x, y = p['x'], p['h']
        for i in range(self.n):
            for s in 'NF':
                self.close(i, s, [x + 1.75, y - t / 2, self.grips[i][s][0][2]], Z)
        self.pieces.append(Piece('table', gym.table(x, p['w'], y, t=t, floor=self.floor)))


    # ---------------------------------------------------------------- machines
    def prop_machine(self, p):
        getattr(self, 'machine_' + p['kind'])(p)

    def seat_fit(self, p, blen, half=14):
        """How far the back pad and the seat of a machine come to meet him."""
        a = math.radians(p['back'])
        o = np.array([p['x'], p['h'], 0.0])
        nb, db = np.array([math.sin(a), math.cos(a), 0]), np.array([-math.cos(a), math.sin(a), 0])
        sg = math.copysign(1, unit(np.cross(Z, nb)) @ db)
        lift = self.rest_on(o, nb, half, (sg * 12, sg * (blen - 2)), self.skin.trunk)
        sg = math.copysign(1, unit(np.cross(Z, Y))[0])
        low = self.rest_on(o, Y, half + 2, (sg * 3, sg * (p['seat'] - 2)), self.skin.trunk | self.skin.leg)
        return lift, low

    def hands_on_sides(self, at, axis, out=27.0, fingers=(0, -1, 0)):
        """Hands that have nothing to do hold the grips beside the seat."""
        for s in 'NF':
            self.shape(s, 'grip')
        a = unit(axis)
        f = np.asarray(fingers, float)
        f = unit(f - a * (f @ a))
        for i in range(self.n):
            for s, q in (('N', 1), ('F', -1)):
                # The palm faces in, so the hand's own X (fingers across palm) follows.
                n = np.array([0, 0, -float(q)])
                self.close(i, s, [at[0], at[1], q * out], R=np.stack([np.cross(f, n), f, n], 1))

    def sole_plane(self, pictures=None, side='N'):
        """The plane under his soles, in the picture's plane: a point at the middle of them and the way out
        of the sole. From the feet's own turn, touching the skin."""
        got = []
        for i in pictures if pictures is not None else range(self.n):
            S = self.pose(i)
            for s in 'NF':
                F = S['foot.' + self.side(s)] @ self.B.R.F['foot.' + self.side(s)]
                R = C3I @ np.array(F.to_3x3())
                n = -R[:, 2]
                n = unit(n - Z * n[2])
                P = self.body(i)[self.skin.foot & (self.skin.side == self.side(s))]
                o = C3I @ np.array(F.translation) * 100 + R[:, 1] * 5.5
                o = o + n * ((P @ n).max() - o @ n)
                got.append(np.r_[o[:2], 0, n, abs(o[2])])
        g = np.median(np.array(got), 0)
        return g[:3], unit(g[3:6]), float(g[6])

    def machine_legPress(self, p):
        lift, low = self.seat_fit(p, p['len'], 17)
        at = np.array([p['x'] + 3.0, p['h'] + 19.0])
        ax = unit([-0.35, 0.94, 0])
        self.hands_on_sides(at, ax, 29.0, fingers=(0.94, 0.35, 0))
        a = math.radians(p['angle'])
        u, v = np.array([math.cos(a), math.sin(a), 0]), np.array([-math.sin(a), math.cos(a), 0])
        R = np.stack([u, v, Z], 1)
        reach, mid = [], []
        for i in range(self.n):
            P = self.body(i)[self.skin.foot]
            reach.append((P @ u).max() - 0.15)
            mid.append((self.joint(i, 'anN') + self.joint(i, 'anF')) / 2 @ v)
        # Feet whole on the plate, or for a calf raise only the balls of them on its lower edge.
        c = float(np.mean(mid)) + (30.5 if p.get('calf') else 6.0)
        reach = self.smooth(np.array(reach)[:, None], 0.8)[:, 0]
        # Its track starts just short of where the plate comes lowest: any more would hide his legs.
        self.pieces.append(Piece('leg press', gym_m.leg_press(p, lift, low, (at, ax, 29.0), float(reach.min()) - 5, self.floor)))
        self.pieces.append(Piece('sled', gym_m.sled(), lambda i: (R, u * reach[i] + v * c)))

    def leg_machine(self, p, curl):
        lift, low = self.seat_fit(p, 62, 15)
        at, ax = np.array([p['x'] + 26.0, p['h'] + 15.0]), unit([1, 0.12, 0])
        self.hands_on_sides(at, ax, 27.0, fingers=(0.12, -1, 0))
        pv = np.array([p['pivot'][0], -p['pivot'][1], 0.0])
        self.pieces.append(Piece('leg machine', gym_m.leg_bench(p, lift, low, curl, (at, ax, 27.0), self.floor)))
        # The roller rides on the shin: as far down and as far off its line as keeps it touching.
        T, off, r, reach = [], [], 5.4, 30.0
        for i in range(self.n):
            d = (self.joint(i, 'anN') + self.joint(i, 'anF')) / 2 - pv
            d = unit(d - Z * d[2])
            T.append(np.stack([np.cross(-d, Z), -d, Z], 1))
            P = (self.body(i) - pv) @ T[-1]
            m = (self.skin.leg | self.skin.foot) & (np.abs(P[:, 2]) < 19) & (np.abs(P[:, 1] + reach) < r + 3)
            q = P[m]
            sg = -1 if curl else 1
            # How far the roller's middle must be from the line for its edge to touch.
            h = np.sqrt(np.maximum(0, r * r - (q[:, 1] + reach) ** 2))
            k = np.abs(q[:, 1] + reach) < r
            off.append((q[k, 0] * sg + h[k]).max())
        off = (1 if not curl else -1) * (float(np.median(off)) - 0.5)
        self.pieces.append(Piece('lever', gym_m.leg_lever(reach, off, r), lambda i: (T[i], pv)))
        if curl:
            c = self.roller(pv[0] - 15, 5.0)
            self.pieces.append(Piece('thigh pad', gym_m.thigh_roller(c, (c[0] + 2.0, p['h'] - 11, 0), 5.0)))

    def roller(self, x, r):
        """Where a roller across his thighs at x rests on them."""
        y = []
        for i in range(self.n):
            P = self.body(i)
            m = self.skin.leg & (np.abs(P[:, 0] - x) < r) & (np.abs(P[:, 2]) < 19)
            y.append((P[m, 1] + np.sqrt(r * r - (P[m, 0] - x) ** 2)).max())
        return np.array([x, float(np.median(y)) + CLOTH - 0.4, 0.0])

    def machine_legCurl(self, p):
        self.leg_machine(p, True)

    def machine_legExt(self, p):
        self.leg_machine(p, False)

    def grips_even(self):
        """The grips' middle in each picture, and how far each hand is from it across."""
        C = self.smooth(np.array([self.mean_grip(i) for i in range(self.n)]), 1.0)
        C[:, 2] = 0
        return C, float(np.mean([abs(self.grips[i][s][0][2]) for i in range(self.n) for s in 'NF']))

    def machine_chestPress(self, p):
        lift, low = self.seat_fit(p, 66)
        for s in 'NF':
            self.shape(s, 'grip')
        C, half = self.grips_even()
        half = max(half, 15.5)
        pv = np.array([(C[:, 0].min() + C[:, 0].max()) / 2, 166.0, 0.0])
        T = []
        for i in range(self.n):
            v = unit(pv - C[i])
            T.append(np.stack([np.cross(v, Z), v, Z], 1))
            for s, q in (('N', 1), ('F', -1)):
                self.close(i, s, C[i] + Z * q * half, v)
        L = max(np.linalg.norm(C - pv, axis=1)) + 3
        self.pieces.append(Piece('chest press', gym_m.chest_press(p, lift, low, pv, self.floor)))
        self.pieces.append(Piece('lever', [moved(q, None, (3.4, 0, 0)) for q in gym_m.lever_arm(L - 6)], lambda i: (T[i], pv)))
        self.pieces.append(Piece('grips', gym_m.press_yoke(half), lambda i: (T[i], C[i]), holds='NF'))

    def machine_shoulderPress(self, p):
        lift, low = self.seat_fit(p, 76)
        for s in 'NF':
            self.shape(s, 'grip')
        C, half = self.grips_even()
        half = max(half, 18.0)
        out = half + 10.0
        pv = np.array([p['pivot'][0] - 12.0, (C[:, 1].min() + C[:, 1].max()) / 2, 0.0])
        T = []
        for i in range(self.n):
            v = unit(C[i] - pv)
            T.append(np.stack([v, np.cross(Z, v), Z], 1))
            for s, q in (('N', 1), ('F', -1)):
                self.close(i, s, C[i] + Z * q * half, Z)
        L = max(np.linalg.norm(C - pv, axis=1)) + 4
        self.pieces.append(Piece('shoulder press', gym_m.shoulder_press(p, lift, low, pv, out, self.floor)))
        self.pieces.append(Piece('arms', gym_m.shoulder_arms(L, out, half), lambda i: (T[i], pv)))
        self.pieces.append(Piece('grips', gym_m.shoulder_grip(out, half), lambda i: (T[i], C[i]), holds='NF'))

    def machine_pecDeck(self, p):
        rear = bool(p.get('rear'))
        for s in 'NF':
            self.shape(s, 'foam')
        # Each arm swings on an upright axle: the one the hand's own path goes round.
        G = {s: self.smooth(np.array([self.grips[i][s][0] for i in range(self.n)]), 1.0) for s in 'NF'}
        y = float(np.mean([G[s][:, 1].mean() for s in 'NF']))
        q = {s: math.copysign(1, G[s][:, 0].mean()) for s in 'NF'}
        flat = np.concatenate([np.c_[G[s][:, 0] * q[s], G[s][:, 2]] for s in 'NF'])
        # The circle through the path: |p - c| = r.
        A = np.c_[2 * flat, np.ones(len(flat))]
        cx, cz, k = np.linalg.lstsq(A, (flat ** 2).sum(1), rcond=None)[0]
        r = math.sqrt(k + cx * cx + cz * cz)
        self.axle = (cx, cz, r)
        py = p['top'] - 12
        seat = []
        for i in range(0, self.n, 4):
            P = self.body(i)
            m = (np.abs(P[:, 0]) < 16) & (np.abs(P[:, 2] + 3.5) < 12) & (self.skin.trunk | self.skin.leg)
            seat.append(P[m, 1].min())
        sg = 1 if rear else -1
        pad_y, tall = (104.0 if rear else 92.0), (23 if rear else 28)
        face = []
        for i in range(self.n):
            P = self.body(i)
            m = (np.abs(P[:, 0]) < 14) & (np.abs(P[:, 1] - pad_y) < tall - 2) & self.skin.trunk
            face.append((P[m, 2] * sg).max())
        at = sg * (float(np.median(face)) + CLOTH - GIVE)
        T = {}
        for s in 'NF':
            T[s] = []
            for i in range(self.n):
                v = G[s][i] - np.array([q[s] * cx, 0, cz])
                v = unit([v[0], 0, v[2]])
                T[s].append((np.stack([v, Y, np.cross(v, Y)], 1), np.array([q[s] * cx, py, cz])))
                self.close(i, s, np.array([q[s] * cx, y, cz]) + v * r, Y)
        # (The column stands beyond his toes when he faces it: his feet are either side of its base bar.)
        toes = max(float(self.body(i)[self.skin.foot][:, 2].max()) for i in range(self.n)) if rear else 0
        fr = gym_m.fly_frame(float(np.median(seat)) + GIVE, py, cx, rear, at, pad_y, sg * max(abs(at) + 24, toes + 7), self.floor)
        self.pieces.append(Piece('pec deck', fr))
        for s in 'NF':
            self.pieces.append(Piece('arm ' + s, gym_m.fly_arm(r, py - y), lambda i, s=s: T[s][i], holds=s))

    def machine_pulldown(self, p):
        low = self.rest_on(np.array([p['x'] - p['seat'] / 2, p['h'], 0]), Y, 15, (-p['seat'] / 2 + 2, p['seat'] / 2 - 2), self.skin.trunk | self.skin.leg)
        c = self.roller(p['pad'][0], 5.4)
        y = -p['pulley'][1] - 4
        self.pieces.append(Piece('pulldown', gym_m.pulldown(p, low, c, y, self.floor)))
        o = np.array([p['pulley'][0], y, 0.0])

        def shape(i):
            w = unit(self.run(o, self.clip[i]) - self.clip[i])
            k = self.clip[i]
            return [torus(k + w * 0.6, Z, 1.25, 0.34, 'steel', 24, 8), lathe([(0, 0.5), (0.1, 0.85), (2.4, 0.85), (2.9, 0.4)], k + w * 1.7, w, 'steel', 18), soft.cable(k + w * 4.2, self.run(o, k), 0.33)]
        self.pieces.append(Piece('cable', shape=shape, see='him'))

    def machine_rowSeat(self, p):
        low = self.rest_on(np.array([p['x'] - p['w'] / 2, p['h'], 0]), Y, 15, (-p['w'] / 2 + 2, p['w'] / 2 - 2), self.skin.trunk | self.skin.leg)
        o, n, z = self.sole_plane()
        self.pieces.append(Piece('row bench', gym_m.row_bench(p, low, (o + n * -0.15, n), (z, -z), self.floor)))

    def level_hands(self, C, half, name='grip'):
        """Palms down on a bar along z at C, thumbs inward."""
        for s in 'NF':
            self.shape(s, name)
        for i in range(self.n):
            for s, q in (('N', 1), ('F', -1)):
                f = self.grips[i][s][1][:, 1].copy()
                f[2] = 0
                f = unit(f)
                xx = -Z * q * self.thumb(s)
                self.close(i, s, C[i] + Z * q * half, R=np.stack([xx, f, np.cross(xx, f)], 1))

    def prop_rower(self, p):
        o, n, z = self.sole_plane()
        C, half = self.grips_even()
        self.level_hands(C, half)
        # Over his knees, never through them.
        C = self.smooth(C, 0.8)
        C = C + self.way_round(C[:, None] + BAR * 23 / 44, 1.6 + CLOTH)
        self.level_hands(C, half)
        chain = np.array([p['x'] + 29, 54.0, 0.0])
        self.pieces.append(Piece('rower', gym_m.rower(p, (o - n * 0.15, n), (z, -z), chain, self.floor)))
        seat = []
        for i in range(self.n):
            h = self.joint(i, 'hip')
            P = self.body(i)
            m = (np.abs(P[:, 0] - h[0]) < 11) & (np.abs(P[:, 2]) < 14) & (self.skin.trunk | self.skin.leg)
            seat.append([h[0] + 0.5, P[m, 1].min() + GIVE, 0])
        y = float(np.percentile([q[1] for q in seat], 25))
        self.pieces.append(Piece('seat', gym_m.rower_seat(), lambda i: (np.eye(3), np.array([seat[i][0], y, 0.0]))))
        self.pieces.append(Piece('handle', gym_m.bar_grip(half + 7), lambda i: (np.eye(3), C[i]), holds='NF'))
        # (Painted, not bright: a mirror this thin is lost against a white page.)
        self.pieces.append(Piece('chain', shape=lambda i: [soft.tube(soft.along([C[i] + unit(chain - C[i]) * 1.8, chain], 8), 0.42, 'frame', 10)]))

    def prop_bike(self, p):
        ball = {}
        for s in 'NF':
            got = []
            for i in range(self.n):
                S = self.pose(i)
                F = S['foot.' + self.side(s)] @ self.B.R.F['foot.' + self.side(s)]
                R = C3I @ np.array(F.to_3x3())
                o = C3I @ np.array(F.translation) * 100 + R[:, 1] * 9.5
                P = self.body(i)[self.skin.foot & (self.skin.side == self.side(s))]
                n = -R[:, 2]
                near = np.abs((P - o) @ R[:, 1]) < 3.5
                got.append((o + n * ((P[near] @ n).max() - o @ n + 1.15), R))
            ball[s] = got
        flat = np.array([b[0][:2] for s in 'NF' for b in ball[s]])
        A = np.c_[2 * flat, np.ones(len(flat))]
        ax, ay, k = np.linalg.lstsq(A, (flat ** 2).sum(1), rcond=None)[0]
        r = math.sqrt(k + ax * ax + ay * ay)
        self.axle = (ax, ay, r)
        low = self.rest_on(np.array([p['sx'], p['h'], 0]), Y, 7, (-10, 8), self.skin.trunk | self.skin.leg, press=1.0)
        C, half = self.grips_even()
        c = C.mean(0)
        C = np.repeat(c[None], self.n, 0)
        self.level_hands(C, half)
        self.pieces.append(Piece('bike', gym_m.bike((ax, ay), r, (p['sx'], p['h'] + low), c, half, self.floor), holds='NF'))
        for s, q in (('N', 1), ('F', -1)):
            def arm(i, s=s):
                v = ball[s][i][0] - np.array([ax, ay, 0])
                v[2] = 0
                L = np.linalg.norm(v)
                d = v / L
                return np.stack([np.cross(-d, Z), -d, Z], 1) @ np.diag([1, L, 1]), np.array([ax, ay, 0.0])
            self.pieces.append(Piece('crank ' + s, shape=lambda i, s=s, q=q, arm=arm: [moved(x, *arm(i)) for x in gym_m.crank(q)] + [rod(ball[s][i][0] * (1, 1, 0) + Z * q * 6.6, ball[s][i][0] * (1, 1, 0) + Z * q * 8.6, 1.9, 'steel')]))

            def tread(i, s=s):
                R = ball[s][i][1]
                f = unit(R[:, 1] * (1, 1, 0))
                return np.stack([f, np.cross(Z, f), Z], 1), ball[s][i][0] * (1, 1, 0)
            self.pieces.append(Piece('pedal ' + s, gym_m.pedal(q), tread))

    def prop_treadmill(self, p):
        a = math.radians(p.get('incline', 0))
        n = np.array([-math.sin(a), math.cos(a), 0])
        o = np.array([p['x'], p['h'], 0.0])
        low = [((self.body(i)[self.skin.foot] - o) @ n).min() for i in range(self.n)]
        # The foot that's down is on the belt.
        self.pieces.append(Piece('treadmill', gym_m.treadmill(p, float(np.percentile(low, 35)), self.floor)))


class Entry:
    """What render.Stage needs of an entry to choose its hands, without a figure loaded."""

    def __init__(self, d):
        self.d = d


def alone(d, B, skin):
    """An entry's gear with nothing rendered, for the checks: its pose(i) is him in picture i as render.py
    would have him, his hands on what they hold. B: a posing.Body. skin: a Skin of his."""
    render.ease_joints(d)
    st = Entry(d)
    return Gear(d, B, render.Stage._hands(st), skin, -0.8 if render.Stage._lying(st) else 0.0)


def on_stage(d, st):
    """Builds an entry's gear in the render's scene (render.Stage) and returns what moves it. All of it is
    made the first time one of its kinds is asked for."""
    if getattr(st, 'gear', None):
        return lambda st, i: None
    g = st.gear = Gear(d, st.B, st.hands, Skin.of(st.B), -0.8 if st.lying else 0.0)
    st.hands = g.hands
    obs = [(p, lay(p.name, p.shape(0) if p.shape else p.rest)) for p in g.pieces]

    def update(st, i):
        for p, ob in obs:
            if p.shape:
                set_points(ob, p.shape(i))
            elif p.place:
                ob.location, ob.rotation_quaternion = to_blender(*p.place(i))
    return update


def to_blender(R, t):
    """A turn and a place in the app's axes (cm) as Blender's location and quaternion."""
    from mathutils import Matrix
    Rb = posing.C3 @ Matrix([list(map(float, r)) for r in R]) @ posing.C3.inverted()
    return posing.C3 @ Vector([float(v) for v in t]) * posing.CM, Rb.to_quaternion()
