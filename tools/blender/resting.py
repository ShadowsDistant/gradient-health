"""Rests him on the floor. The bakes' figure is thin: its trunk lies on the mat where his would be sunk
5 cm into it, and its hands are slabs that lie on edge. `settle(d)` raises what his own skin has under
the floor, joint by joint, lowers what rests just over it (hips he sits on, a knee he kneels on, a foot
or a hand that lies there), and lays a hand that comes down to the floor flat on it. render.py's
ease_joints calls it, so the renders and every check see the same man.
"""
import os

import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree

import posing

SINK = 0.8  # cm: how far flesh may be under the mat's top before he's raised (it gives as much, lying down)
SHOE = 1.0  # and a shoe's sole
OVER = 1.5  # cm over the floor that don't show on a phone, and how much a part that rests moves at most
NEAR = 4.5  # and how near the floor what rests on it is (a foot he only holds up is higher)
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


def grips(d):
    """The hands that are on something."""
    held = set() if not d.get('equip') else {'hd' + s for e in d['equip'] if e.get('hold') != 'feet' for s in ('NF' if e.get('hands') == 'both' else e.get('hands') or 'N')}
    return held | {'hd' + s for s in (d.get('spine') or {}).get('hold', {})}


def settle(d, spread):
    """Raises him in every picture. spread: render.py's, to ease what it does over the rep."""
    U = d['unique']
    B = points()[0]
    held = grips(d)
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
    feet = [render.feet_down(d, i) for i in range(len(U))]
    at = lambda i, L: heights(d, B, raised(U[i]['j'], L, U[i]['held']), i, hands[i], feet[i])
    d['$raised'] = {}
    _out_of(d, at, spread)
    for _ in range(2):  # (a knee goes where his hips put it, so once more for what's left)
        L = rests([at(i, {}) for i in range(len(U))], [u['j'] for u in U], held)
        if not L:
            break
        V = spread(d, 45.0) @ np.array(list(L.values())).T
        _move(d, [dict(zip(L, v.tolist())) for v in V])
        _out_of(d, at, spread)


def _out_of(d, at, spread):
    """Raises what's in the floor."""
    U, all_ = d['unique'], []
    for i, u in enumerate(U):
        L = {}
        for _ in range(4):
            need = {}
            for k, z in at(i, L).items():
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
    if not keys:
        return
    K = spread(d, 45.0)
    need = np.array([[L.get(k, 0.0) for k in keys] for L in all_])
    V = K @ need
    for _ in range(4):  # (eased, but never much less than it takes)
        V += K @ np.maximum(need - V, 0)
    _move(d, [dict(zip(keys, v.tolist())) for v in V])


def rests(H, J, held):
    """What rests just over the floor and not on it, and how far it goes down in each picture (cm, less
    than nothing). H: each picture's heights. J: its joints, as the bake has them."""
    H, n = {k: np.array([h[k] for h in H]) for k in H[0]}, len(H)
    still = lambda k: OVER < H[k].min() and H[k].max() < NEAR and np.ptp([j[k] for j in J], 0).max() < 2 * OVER
    hip = np.array([j['hip'][1] for j in J])
    L = {}
    # Hips that he sits or lies on, and may roll on, stay down all along.
    sits = np.maximum(H['hip'] - (hip - hip.min()), 0)
    if OVER < sits.max() and H['hip'].max() < NEAR + OVER:
        L['hip'] = -sits
    elif H['hip'].min() > NEAR + OVER:
        down = [H['kn' + s].min() for s in 'NF' if still('kn' + s)]
        if down:  # he kneels: all of him goes down with his knees
            L['hip'] = np.full(n, -min(down))
    if L:  # (his chest too, unless he lies on it)
        L['neck'] = np.maximum(L['hip'], -np.maximum(np.min([H[k] for k in ('neck', 'head', 'shN', 'shF')], 0), 0))
    for s in 'NF':
        for k in ('an', 'wr'):
            if still(k + s) and not (k == 'wr' and 'hd' + s in held):
                L[k + s] = np.full(n, -H[k + s].min())
    return L


def _move(d, lifts):
    """Every picture's joints raised by its L, and what his hands hold with them."""
    for u, L in zip(d['unique'], lifts):
        was = u['j']
        u['j'] = raised(was, L, u['held'])
        for k, v in L.items():
            d['$raised'][k] = max(d['$raised'].get(k, -1e9), v)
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


def over(g):
    """What of him rests over the floor and not on it, with his kit, or None."""
    n = range(len(g.d['unique']))
    L = {k: -v.min() for k, v in rests([lowest(g.d, g.pose(i)) for i in n], [g.d['unique'][i]['j'] for i in n], grips(g.d)).items()}
    k = max(L, key=L.get, default=None)
    return k and f"his {PART.get(k) or PART[k[:2]]} {'are' if k == 'hip' else 'is'} {L[k]:.1f} cm over the floor"


ON, TIPPED, LIFTED = 1.5, 6.0, 20.0  # cm: a foot, or its ball, this near what it stands on is on it; one further off than these is meant to be up
DOWN, SLID = 0.8, 2.0  # how near it the part of a sole is that carries him, and how far a foot may slide under him
# Feet that are meant to be off the floor where he stays, or to go along it: {why: moves}.
UP = {
    'one foot is held up': 'calf1 climbers clockReach hipAbdWall hipExtChair march march@db march:side_march oneLeg oneLegWall pistol seatFig4 seatLegLift skater stepUp swim',
    'both are held up': 'hollow vup',
    'he hangs, or has jumped': 'burpee chin chin:pull_chin hang hangKnee jumpSquat negative scapPull',
    'one lies on the other leg': 'clam openBook sidePlank sidePlankKnee',
    "the machine's pads hold his shins": 'legCurl legExt',
    'they roll on their heels': 'hips9090 seatLegPress walkBack',
    'they lie on their tops': 'childPose',
}
ALONG = {
    'the move slides them': 'hamSlide hamSlide1 heelSlide',
    'he walks on the spot, so the floor goes by': 'highKnees inclineWalk walk',
    'they go round with the pedals': 'bike',
}
# {move: (cm a foot, or its ball, may be up, cm one may slide, why)}: looked at and left for now, and no worse than it is.
LOOKED = {
    'calfPress': (5.3, SLID, 'the balls of his feet come off the edge of the plate as his heels sink back'),
    'heelToe': (ON, 3.9, 'the foot goes on a little as it lands'),
    'hips9090': (ON, 7.4, 'his heels roll out and in with his knees'),
    'seatHeel': (ON, 2.5, 'his toes draw in a little as the heels rise'),
    'seatJack': (2.4, SLID, 'he lands on his heels'),
    'stepOver': (ON, 3.6, 'the foot sets off and lands a little along the floor'),
    'swim': (ON, 5.9, 'the top of his foot goes along the floor as the leg starts to lift'),
}


def feet(g, kit):
    """Where his feet are through the rep, with his kit (g: its gear; kit: kit_check.Checker). For each: the
    pictures he stays in, [(how far the foot is off what it's nearest to, how far its ball is, picture)], and how
    far it slides while it's down, with the pictures it does that between: (cm, from, to)."""
    d, skin, n = g.d, kit.skin, len(g.d['unique'])
    loop = [p['f'] for p in d['loop']]
    last = zip(d['loop'][-1:] + d['loop'][:-1], d['loop'], d['loop'][1:] + d['loop'][:1])
    stays = sorted({p['f'] for was, p, then in last if was['f'] == p['f'] and then['step'] != p['step']})
    tree = lambda parts: BVHTree.FromPolygons([tuple(map(float, v)) for p in parts for v in p[0]], [tuple(int(v) + at for v in f) for p, at in zip(parts, np.cumsum([0] + [len(p[0]) for p in parts])) for f in p[1]]) if parts else None
    fixed = tree([q for p in g.pieces if not p.shape and not p.place for q in p.rest] + [q for _, parts in kit.standing(d) for q in parts])
    moving = [p for p in g.pieces if p.shape or p.place]
    P = [skin.at(g.pose(i)) for i in range(n)]
    out = {}
    for s in 'NF':
        m = np.nonzero(skin.foot & (skin.side == g.side(s)))[0][::3]
        ball = skin.part[m] == 'toe'
        off = lambda t, X: np.array([(t.find_nearest(x, LIFTED)[3] if t else None) or LIFTED for x in X.tolist()])
        X = [p[m] for p in P]
        high = [x[:, 1] if fixed is None else np.minimum(x[:, 1], off(fixed, x)) for x in X]
        rows = []
        for i in stays:
            h = np.minimum(high[i], off(tree([q for p in moving for q in p.at(i)]), X[i])) if moving else high[i]
            rows.append((float(h.min()), float(h[ball].min()), i))
        # Down is near where it comes to rest, which can be a little in the floor: one on its way there carries
        # nothing. The stillest point of the sole that's down in two pictures says how far it went between them.
        low = [min(float(high[i].min()), 0.0) if high[i].min() < DOWN else None for i in loop]
        for way in (range(1, 2 * len(loop)), range(2 * len(loop) - 2, -1, -1)):
            for q in way:
                k, was = q % len(loop), (q - way.step) % len(loop)
                if None not in (low[k], low[was]):
                    low[k] = min(low[k], low[was])
        steps = []
        for k, (a, b) in enumerate(zip(loop, loop[1:] + loop[:1])):
            on = np.maximum(high[a], high[b]) < DOWN + (low[k] or 0.0)
            go = (X[b] - X[a])[on][:, [0, 2]]
            steps.append(go[np.hypot(*go.T).argmin()] if len(go) else None)
        k = next((k for k, v in enumerate(steps) if v is None), 0)
        worst, path = (0.0, 0, 0), [(np.zeros(2), loop[k])]
        for q in range(k, k + len(steps)):
            v, to = steps[q % len(steps)], loop[(q + 1) % len(loop)]
            path = [*path, (path[-1][0] + v, to)] if v is not None else [(np.zeros(2), to)]
            far = max(path, key=lambda w: np.hypot(*(path[-1][0] - w[0])))
            worst = max(worst, (float(np.hypot(*(path[-1][0] - far[0]))), far[1], to))
        out[s] = (rows, worst)
    return out


def stands(g, kit):
    """Which of his feet hangs over what it should stand on, or slides under him, or None."""
    of = lambda table: any(g.d['name'] in moves.split() for moves in table.values())
    on, slid, _ = LOOKED.get(g.d['name'], (ON, SLID, ''))
    said = []
    for s, (rows, (far, a, b)) in feet(g, kit).items():
        off = max((r for r in rows if on < r[0] < LIFTED), default=None)
        tip = max((r[1:] for r in rows if r[0] <= on < r[1] < TIPPED), default=None)
        if (off or tip) and not of(UP):
            said.append(f'foot {s} is {off[0]:.1f} cm over what it stands on at picture {off[2]}' if off else f'the ball of foot {s} is {tip[0]:.1f} cm up at picture {tip[1]}')
        if far > slid and not of(ALONG):
            said.append(f'foot {s} slides {far:.1f} cm along the floor between pictures {a} and {b}')
    return '; '.join(said) or None


class _Of:
    def __init__(self, d):
        self.d = d
