"""Rests him on the floor. The bakes' figure is thin: its trunk lies on the mat where his would be sunk
5 cm into it, and its hands are slabs that lie on edge. `settle(d)` raises what his own skin has under
the floor, joint by joint, and lays a hand that comes down to the floor flat on it. render.py's
ease_joints calls it, so the renders and every check see the same man.
"""
import os

import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector

import posing

SINK = 0.8  # cm: how far flesh may be under the mat's top before he's raised (it gives as much, lying down)
SHOE = 1.0  # and a shoe's sole
STEP = 5  # every how manieth point of his skin is looked at
few = {}  # the figure's: {file: (points, weights, names, joint, side)}

up = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))


def points():
    """A part of the open figure's skin, each point with the joint that raises it."""
    key = (bpy.data.filepath, os.path.getmtime(bpy.data.filepath))
    if key not in few:
        import kit_gear  # (which has render.py, which has this)
        B = posing.Body()
        skin, R = kit_gear.Skin.of(B), B.R
        P, W, part = skin.P[::STEP], skin.W[::STEP], skin.part[::STEP]
        side = np.where(np.isin(part, ['pelvis', 'spine', 'ribs', 'neck', 'head']), '', skin.side[::STEP])
        joint = np.array(['head' if p == 'head' else 'wr' if p in ('hand', *posing.FINGERS) else 'an' for p in part])
        trunk = np.isin(part, ['pelvis', 'spine', 'ribs', 'clav', 'neck'])
        mid = (R.spine[0].z + R.spine[5].z) / 2
        joint[trunk] = np.where(P[trunk, 2] < mid, 'hip', 'neck')
        for p, a, b, far in (('ua', 'shoulder', 'elbow', 'sh el'), ('fa', 'elbow', 'wrist', 'el wr'), ('th', 'hip', 'knee', 'hip kn'), ('sn', 'knee', 'ankle', 'kn an')):
            for s in posing.SIDES:
                at = (part == p) & (side == s)
                u, v = np.array(R.J[f'{a}.{s}']), np.array(R.J[f'{b}.{s}'])
                t = (P[at, :3] - u) @ (v - u) / ((v - u) @ (v - u))
                joint[at] = np.where(t < 0.5, *far.split())
        few.clear()
        few[key] = (B, P, W, skin.names, joint, side)
    return few[key]


def heights(d, B, j, i, hands, feet):
    """How high (cm) each joint's lowest skin is."""
    return lowest(d, B.solve(j, d['nRight'], d.get('spine'), d['unique'][i]['pose'], hands, 0.0, feet))


def lowest(d, S):
    """The same of him as he's posed."""
    _, P, W, names, joint, side = points()
    M = np.array([S[b][2] for b in names])
    z = np.einsum('ij,ij->i', W @ M, P) * 100
    near = {'L': 'N', 'R': 'F'} if not d['nRight'] else {'R': 'N', 'L': 'F'}
    out = {}
    for k in np.unique(joint):
        for s in ('L', 'R') if k not in ('head', 'neck', 'hip') else ('',):
            at = (joint == k) & ((side == s) if s else True)
            out[k + near.get(s, '')] = float(z[at].min())
    return out


def raised(j, L, held):
    """The joints with each raised by L (cm): the trunk takes his head and his free arms along, a hand
    or a foot that's on something stays, and elbows and knees go where their bones let them."""
    j = {**j, 'q': dict(j['q'])}
    p = lambda k: Vector(j[k])
    lift = lambda k, by: j.update({k: [j[k][0], j[k][1] + by, j[k][2]]}) if abs(by) > 1e-9 else None
    hip, neck = L.get('hip', 0), L.get('neck', 0)
    lift('hip', hip)
    lift('neck', neck)
    lift('head', neck + L.get('head', 0))
    for s in 'NF':
        sh, el, wr = p('sh' + s), p('el' + s), p('wr' + s)
        lift('sh' + s, neck + L.get('sh' + s, 0))
        if 'hd' + s in held:
            j['el' + s] = list(posing.Body.follows(sh, el, wr, p('sh' + s), wr, posing.LEN['ua'], posing.LEN['fa']))
            lift('el' + s, L.get('el' + s, 0))
        else:
            # An arm that lies on the floor stays there as his chest comes up.
            lift('el' + s, neck * up(4, 9, el.y) + L.get('el' + s, 0))
            lift('wr' + s, neck * up(3, 7, wr.y) + L.get('wr' + s, 0))
        hp, kn, an = p('hp' + s), p('kn' + s), p('an' + s)
        lift('hp' + s, hip)
        lift('an' + s, L.get('an' + s, 0))
        j['kn' + s] = list(posing.Body.follows(hp, kn, an, p('hp' + s), p('an' + s), posing.LEN['th'], posing.LEN['sn']))
        lift('kn' + s, L.get('kn' + s, 0))
    return j


def near_floor(j, s):
    """How low (cm) a free hand gets: its wrist, or, where it hangs straight down from a low one, half
    a hand's length over its fingertips."""
    wr = j['wr' + s][1]
    return wr + min(0.0, 18 * _turn(j, s).col[1].y + 9) * up(20, 13, wr)


def _turn(j, s):
    q = j['q']['hd' + s]
    return Quaternion((q[3], *q[:3])).to_matrix()


def lands(j, s):
    """How flat on the floor (0..1) a free hand should be, from how near it is: flat before it gets there,
    as a hand that lands is. One with its palm up lies on its back as it is."""
    return float(up(13.0, 6.0, near_floor(j, s)) * up(0.5, 0.0, _turn(j, s).col[2].y))


def laid(j, s, w):
    """A hand's turn (the app's), w of the way to flat on the floor: palm down, pointing where it and
    his forearm point."""
    q, M = j['q']['hd' + s], _turn(j, s)
    fa = (Vector(j['wr' + s]) - Vector(j['el' + s])).normalized()
    y = Vector((M.col[1].x + 0.6 * fa.x, 0, M.col[1].z + 0.6 * fa.z)).normalized()
    z = Vector((0, -1, 0))
    flat = Matrix((y.cross(z), y, z)).transposed().to_quaternion()
    a = Quaternion((q[3], *q[:3]))
    a = a.slerp(flat if a.dot(flat) > 0 else -flat, w)
    return [a.x, a.y, a.z, a.w]


def settle(d, spread):
    """Raises him in every picture. spread: render.py's, to ease what it does over the rep."""
    U = d['unique']
    B = points()[0]
    held = set() if not d.get('equip') else {'hd' + s for e in d['equip'] if e.get('hold') != 'feet' for s in ('NF' if e.get('hands') == 'both' else e.get('hands') or 'N')}
    held |= {'hd' + s for s in (d.get('spine') or {}).get('hold', {})}
    import render
    # Only hands that come all the way down: one at his temple, lying face down, stays there.
    down = {s for s in 'NF' if 'hd' + s not in held and min(near_floor(u['j'], s) for u in U) < 5.5}
    for s in down:
        w = np.array([1.0 if 'hd' + s in u['held'] else lands(u['j'], s) for u in U])
        for u, v in zip(U, spread(d, 75.0) @ w if len(U) > 5 else w):
            if 'hd' + s not in u['held'] and v > 1e-3:
                u['j'].setdefault('lay', {})[s], u['j']['q']['hd' + s] = float(v), laid(u['j'], s, float(v))
    # (Gear decides what a hand on a bar does, later.)
    hands = render.Stage._hands(_Of(d))
    all_ = []
    for i, u in enumerate(U):
        L = {}
        feet = render.feet_down(d, i)
        for _ in range(4):
            got = heights(d, B, raised(u['j'], L, u['held']), i, hands[i], feet)
            need = {}
            for k, z in got.items():
                by = -z - (SHOE if k[:2] == 'an' else SINK)
                if by > 0.02 and not (k[:2] == 'wr' and 'hd' + k[2] in u['held']):
                    need[k] = by
            if not need:
                break
            # The trunk first: it may be all that the rest needs.
            first = {k: v for k, v in need.items() if k in ('hip', 'neck')}
            for k, v in (first if first and max(first.values()) > 0.3 else need).items():
                L[k] = L.get(k, 0) + v
        all_.append(L)
    keys = sorted({k for L in all_ for k in L})
    d['$raised'] = {k: max(L.get(k, 0) for L in all_) for k in keys}
    if not keys:
        return
    K = spread(d, 45.0)
    need = np.array([[L.get(k, 0.0) for k in keys] for L in all_])
    V = K @ need
    for _ in range(4):  # (eased, but never much less than it takes)
        V += K @ np.maximum(need - V, 0)
    for u, v in zip(U, V):
        was = u['j']
        u['j'] = raised(was, dict(zip(keys, v.tolist())), u['held'])
        for e, old in zip(u['j'].get('eq') or [], was.get('eq') or []):
            by = [u['j']['wr' + s][1] - was['wr' + s][1] for s in (e['part'] if e.get('part') in ('N', 'F') else 'NF' if e.get('hands') == 'both' else e.get('hands') or '')]
            if by:
                e['p'] = [e['p'][0], e['p'][1] + sum(by) / len(by), e['p'][2]]


DEEP = 1.5  # cm of him that may be under the floor: what settle leaves, which a mat gives
PART = {'hip': 'hips', 'neck': 'chest', 'head': 'head', 'sh': 'shoulder', 'el': 'elbow', 'wr': 'hand', 'kn': 'knee', 'an': 'foot'}


def sunk(g):
    """What of him is in the floor, with his kit (g: its gear), or None."""
    worst = min((z, k, i) for i in range(len(g.d['unique'])) for k, z in lowest(g.d, g.pose(i)).items())
    return f"his {PART[worst[1].rstrip('NF')]} is {-worst[0]:.1f} cm in the floor at picture {worst[2]}" if worst[0] < -DEEP else None


class _Of:
    def __init__(self, d):
        self.d = d
