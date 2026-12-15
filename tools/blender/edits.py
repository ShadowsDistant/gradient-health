"""A family's own edits to its key poses (tools/blender/families/*.json, "rig": {"edits": [...]}).

Each edit is {"op": "<what>", "pose": "<name>" | "a,b" | "*", ...}. They are applied in order to the
named key poses before the general pass; a via key between two named poses gets both ends' edits,
blended, so a correction to "b" eases in along the way from "a".

Parts: "ua", "fa", "hd" (upper arm, forearm, hand), "th", "sn", "ft" (thigh, shin, foot), each with
a side "N" or "F" ("uaN"), or "*" for both ("ua*"); "arm*" and "leg*" mean the whole limb.
Directions are given against the trunk as [fwd, up, out]: forward of the chest, up along the trunk,
and out to that limb's own side (so one edit serves both sides of a symmetric move).

  copy    part, from             the part's turn against its parent, as in pose `from` (with what
                                 hangs from it carried along): {"op":"copy","part":"uaN","from":"a","pose":"b"}
                                 keeps a curl's upper arm where it was at the bottom
  hold    part, from             the part turned in space as in pose `from`, whatever the trunk does
  aim     part, dir, [space]     point the part along [fwd, up, out]; what hangs from it comes along
                                 (space "world": dir is [x, y, z] in the figure's space, +Y up)
  twist   deg                    turn the chest about the trunk against the pelvis (+ toward the N
                                 side: the chest opens toward the near arm); the arms come along
  turn    part, about, deg       turn the part (and what hangs from it) about "fwd", "up", "out" or
                                 its own "x", "y", "z"
  bend    joint (el/kn + side), deg    set an elbow's or knee's bend
  ankle   side, deg              a foot against its shin: deg toward the shin (+) or pointed (-)
  wrist   side, [deg]            the hand in line with the forearm (or bent back by deg), its palm
                                 facing as it did
  move    by [fwd, up, side]     move the whole body (cm, against the way the pelvis faces)
  lean    deg, [carry]           tip the trunk forward (+) or back about the hips; the arms come along
                                 unless "carry": false; planted feet and hands stay
  head    like "trunk" | deg     the head in line with the trunk, or nodded by deg from it
  sit     -                      a seated figure's legs: thighs along the seat, shins upright, feet
                                 flat under the knees, hip-width apart (the planted feet move there)
  feet    [width], [toes], [ahead]   planted feet: half their spacing (cm), how far the toes turn out
                                 (deg), how far in front of the hips (cm)
  reach   limb, at | by          a planted hand's or foot's spot: moved to [x, y, z] or by [fwd, up, side]
  free    limb                   don't plant this hand or foot (in "rig": {"free": ["hdN"]})
"""
import math

from mathutils import Quaternion, Vector

from rig import LEN, SIDES, frame, x_of
from state import PARTS, State, Y, Z, arc

X = Vector((1, 0, 0))
UP = Vector((0, 1, 0))
OPS = {}
CHAIN = {'ua': ('ua', 'fa', 'hd'), 'fa': ('fa', 'hd'), 'hd': ('hd',), 'th': ('th', 'sn', 'ft'), 'sn': ('sn', 'ft'), 'ft': ('ft',), 'arm': ('ua', 'fa', 'hd'), 'leg': ('th', 'sn', 'ft')}
PARENT = {'ua': None, 'fa': 'ua', 'hd': 'fa', 'th': None, 'sn': 'th', 'ft': 'sn'}


def op(fn):
    OPS[fn.__name__.rstrip('_')] = fn
    return fn


def sides_of(part):
    """("ua", ["N", "F"]) for "ua*", ("ua", ["N"]) for "uaN"."""
    base, s = part[:-1], part[-1]
    return base, (list(SIDES) if s == '*' else [s])


def parent_q(st, base, s):
    if base in ('ua', 'arm'):
        return st.qc
    if base in ('th', 'leg'):
        return st.qp
    return st.q[PARENT[base] + s]


def carry(st, base, s, turn):
    """Turn a part and everything hanging from it by the same world rotation."""
    for p in CHAIN[base]:
        st.q[p + s] = turn @ st.q[p + s]


def trunk_dir(st, s, v, n_right, chest=True):
    """[fwd, up, out] against the trunk, as a direction in the figure's space."""
    q = st.qc if chest else st.qp
    return (q @ Z) * v[0] + (q @ Y) * v[1] + (q @ X) * (x_of(s, n_right) * v[2])


@op
def copy(E, st, o, orig):
    src = orig[o['from']]
    base, sides = sides_of(o['part'])
    first = CHAIN[base][0]
    for s in sides:
        rel = parent_q(src, first, s).inverted() @ src.q[first + s]
        want = parent_q(st, first, s) @ rel
        carry(st, base, s, want @ st.q[first + s].inverted())


@op
def hold(E, st, o, orig):
    """The part (and what hangs from it) turned in space exactly as in pose `from`, whatever the
    trunk does: arms that stay lying on the floor while the hips curl up."""
    src = orig[o['from']]
    base, sides = sides_of(o['part'])
    for s in sides:
        for p in CHAIN[base]:
            st.q[p + s] = src.q[p + s].copy()


@op
def aim(E, st, o, orig):
    base, sides = sides_of(o['part'])
    first = CHAIN[base][0]
    for s in sides:
        d = Vector(o['dir']) if o.get('space') == 'world' else trunk_dir(st, s, o['dir'], E.n_right, first in ('ua', 'fa', 'hd'))
        if d.length < 1e-6:
            continue
        carry(st, base, s, arc(st.q[first + s] @ Y, d))


@op
def turn(E, st, o, orig):
    base, sides = sides_of(o['part'])
    first = CHAIN[base][0]
    for s in sides:
        about = o['about']
        if about in ('x', 'y', 'z'):
            axis = st.q[first + s] @ {'x': X, 'y': Y, 'z': Z}[about]
            deg = o['deg']
        else:
            axis = trunk_dir(st, s, {'fwd': (1, 0, 0), 'up': (0, 1, 0), 'out': (0, 0, 1)}[about], E.n_right, first in ('ua', 'fa', 'hd'))
            # About "fwd" and "up" a positive turn is the same sense on both sides of the body (the
            # limb moves out or forward), so it flips with the side.
            deg = o['deg'] * (x_of(s, E.n_right) if about in ('fwd', 'up') else 1.0)
        carry(st, base, s, Quaternion(axis.normalized(), math.radians(deg)))


@op
def bend(E, st, o, orig):
    joint, sides = sides_of(o['joint'])
    up, lo, sign = ('ua', 'fa', 1) if joint == 'el' else ('th', 'sn', -1)
    for s in sides:
        q_up = st.q[up + s]
        d = st.q[lo + s] @ Y
        now = math.degrees((q_up @ Y).angle(d))
        axis = (q_up @ Y).cross(d)
        if axis.length < 1e-4:
            axis = (q_up @ X) * sign
        carry(st, lo, s, Quaternion(axis.normalized(), math.radians(o['deg'] - now)))


@op
def wrist(E, st, o, orig):
    for s in (list(SIDES) if o.get('side', '*') == '*' else [o['side']]):
        fa, hd = st.q['fa' + s] @ Y, st.q['hd' + s] @ Y
        st.q['hd' + s] = arc(hd, fa) @ st.q['hd' + s]
        if o.get('deg'):
            # Bent back: toward the back of the hand (away from the palm, the hand's +Z).
            axis = (st.q['hd' + s] @ X)
            st.q['hd' + s] = Quaternion(axis, math.radians(-o['deg'])) @ st.q['hd' + s]


@op
def ankle(E, st, o, orig):
    """Set a foot against its shin: deg toward the shin (+) or pointed (-); 0 is square to it."""
    for s in (list(SIDES) if o.get('side', '*') == '*' else [o['side']]):
        ft, sn = st.q['ft' + s] @ Y, st.q['sn' + s] @ Y
        now = 90.0 - math.degrees(ft.angle(-sn))
        axis = ft.cross(-sn)
        if axis.length < 1e-6:
            axis = st.q['ft' + s] @ X
        st.q['ft' + s] = Quaternion(axis.normalized(), math.radians(o['deg'] - now)) @ st.q['ft' + s]


@op
def twist(E, st, o, orig):
    qc0 = st.qc
    st.tw -= math.radians(o['deg']) * (1.0 if E.n_right else -1.0) * (-1.0 if E.view == 'front' else 1.0)
    t = st.qc @ qc0.inverted()
    # The head and shoulders keep their place on the chest; the arms turn with it.
    st.qh = t @ st.qh
    for s in SIDES:
        carry(st, 'ua', s, t)


@op
def move(E, st, o, orig):
    f = st.qp @ Z
    f.y = 0
    f = f.normalized() if f.length > 0.3 else Vector((1, 0, 0))
    side = UP.cross(f)
    by = o['by']
    st.hip = st.hip + f * by[0] + UP * by[1] + side * by[2]


@op
def lean(E, st, o, orig):
    axis = st.qp @ X            # the figure's left: a positive turn about it tips the trunk forward
    t = Quaternion(axis, math.radians(o['deg']))
    st.qp = t @ st.qp
    st.qh = t @ st.qh
    # The head and shoulders keep their place on the trunk; the arms come along unless told not to.
    if o.get('carry', True):
        for s in SIDES:
            carry(st, 'ua', s, t)


@op
def head(E, st, o, orig):
    deg = 0.0 if o.get('like') == 'trunk' else float(o.get('deg', 0))
    qc = st.qc
    st.qh = qc @ Quaternion(X, math.radians(deg))
    neck = Vector((0, st.tl, 0))
    d = Quaternion(X, math.radians(deg)) @ Vector((0, 1, 0))
    st.head = neck + d * (st.head - neck).length


@op
def sit(E, st, o, orig):
    """Feet flat under the knees, thighs along the seat."""
    f = st.qp @ Z
    f.y = 0
    f = f.normalized() if f.length > 0.3 else Vector((1, 0, 0))
    J = st.joints(E.n_right)
    toes = math.radians(o.get('toes', 8.0))
    for s in (list(SIDES) if o.get('side', '*') == '*' else [o['side']]):
        if not all(('an' + s) in p['plant'] and p['plant']['an' + s]['mode'] == 'flat' for p in E.paths):
            continue
        out = (st.qp @ X) * x_of(s, E.n_right)
        out.y = 0
        out = out.normalized() if out.length > 0.3 else UP.cross(f)
        hp = J['hp' + s]
        floor_y = min(p['plant']['an' + s]['at'].y for p in E.paths) - 8.0
        knee_y = floor_y + 8.0 + LEN['sn']
        drop = hp.y - knee_y
        ahead = math.sqrt(max(1.0, LEN['th'] ** 2 - drop ** 2)) if abs(drop) < LEN['th'] else 1.0
        spread = o.get('spread', 4.0)
        ankle = Vector((hp.x, floor_y + 8.0, hp.z)) + f * (ahead + o.get('ahead', 0.0)) + out * spread
        heading = (f * math.cos(toes) + out * math.sin(toes)).normalized()
        for p in E.paths:
            pl = p['plant']['an' + s]
            pl['at'] = ankle.copy()
            pl['q'] = frame(heading, UP)
        # The leg posed there (the IK will hold it).
        knee = ankle + UP * LEN['sn']
        # (Spread makes the thigh a touch long for the knee to be exactly over the ankle: the two-bone
        # solve settles it.)
        st.q['th' + s] = frame(knee - hp, UP)
        st.q['sn' + s] = frame(Vector((0, -1, 0)), f)
        st.q['ft' + s] = frame(heading, UP)


@op
def feet(E, st, o, orig):
    f = st.qp @ Z
    f.y = 0
    f = f.normalized() if f.length > 0.3 else Vector((1, 0, 0))
    J = st.joints(E.n_right)
    for s in SIDES:
        key = 'an' + s
        if not all(key in p['plant'] and p['plant'][key]['mode'] == 'flat' for p in E.paths):
            continue
        out = (st.qp @ X) * x_of(s, E.n_right)
        out.y = 0
        out = out.normalized() if out.length > 0.3 else UP.cross(f)
        for p in E.paths:
            pl = p['plant'][key]
            at = pl['at']
            hip = Vector((E.hip0.x, at.y, E.hip0.z))
            rel = at - hip
            fwd_d, out_d = rel.dot(f), rel.dot(out)
            if 'width' in o:
                out_d = o['width']
            if 'ahead' in o:
                fwd_d = o['ahead']
            pl['at'] = hip + f * fwd_d + out * out_d
            if 'toes' in o:
                a = math.radians(o['toes'])
                pl['q'] = frame(f * math.cos(a) + out * math.sin(a), UP)
        _ = J


@op
def reach(E, st, o, orig):
    limb = o['limb']
    f = st.qp @ Z
    f.y = 0
    f = f.normalized() if f.length > 0.3 else Vector((1, 0, 0))
    side = UP.cross(f)
    for p in E.paths:
        pl = p['plant'].get(limb)
        if not pl or pl.get('$reached') == id(o):
            continue
        if 'at' in o:
            pl['at'] = Vector(o['at'])
        else:
            by = o['by']
            pl['at'] = pl['at'] + f * by[0] + UP * by[1] + side * by[2]
        pl['$reached'] = id(o)


def apply_all(E, named):
    """Apply the family's edits to its named key poses: named is {pose name: State}. Returns
    {name: {'before': State, 'after': State}} for the poses that changed."""
    ops = (E.fam.get('rig') or {}).get('edits') or []
    if not ops:
        return {}
    orig = {n: st.copy() for n, st in named.items()}
    hips = [st.hip for st in named.values()]
    E.hip0 = sum(hips, Vector((0, 0, 0))) / len(hips)
    for o in ops:
        if o['op'] not in OPS:
            raise ValueError('edits: unknown op %r (family %s)' % (o['op'], E.d['form']))
        want = str(o.get('pose', '*'))
        for name, st in named.items():
            if want == '*' or name in want.split(','):
                # (An edit that reads another pose, "from", reads it as edited so far.)
                OPS[o['op']](E, st, o, named)
    return {n: {'before': orig[n], 'after': st.copy()} for n, st in named.items()}


def blend(E, st, a, b, s):
    """A via key s of the way between two named poses takes their edits, blended: each joint's
    change at the two ends, applied by 1 - s and s."""
    for d, w in ((a, 1.0 - s), (b, s)):
        if not d or w <= 0:
            continue
        b0, b1 = d['before'], d['after']
        st.hip = st.hip + (b1.hip - b0.hip) * w
        st.head = st.head + (b1.head - b0.head) * w
        st.tw += (b1.tw - b0.tw) * w
        for sd in SIDES:
            st.sh[sd] = st.sh[sd] + (b1.sh[sd] - b0.sh[sd]) * w

        def part(q, q0, q1):
            return Quaternion().slerp(q1 @ q0.inverted(), w) @ q
        st.qp = part(st.qp, b0.qp, b1.qp)
        st.qh = part(st.qh, b0.qh, b1.qh)
        for k in st.q:
            st.q[k] = part(st.q[k], b0.q[k], b1.q[k])
