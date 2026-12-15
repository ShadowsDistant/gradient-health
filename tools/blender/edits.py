"""A family's own edits to its key poses (tools/blender/families/*.json, "rig": {"edits": [...]}).

Each edit is {"pose": "<name>" | "*", "op": "<what>", ...}; see OPS below. They are applied to the
named key poses after the general pass, and blended onto any via key between two named poses, so a
correction to "b" eases in along the way from "a".
"""
from mathutils import Quaternion, Vector

from state import PARTS, State, Y, Z

OPS = {}


def op(fn):
    OPS[fn.__name__] = fn
    return fn


def apply(E, st, name, ops):
    """Apply every edit meant for the pose `name` to State st. Returns what changed, for blending:
    a copy of the state before, or None when nothing applied."""
    mine = [o for o in ops if o.get('pose', '*') in ('*', name) or name in str(o.get('pose', '')).split(',')]
    if not mine:
        return None
    before = st.copy()
    for o in mine:
        if o['op'] not in OPS:
            raise ValueError('edits: unknown op %r (family %s)' % (o['op'], E.d['form']))
        OPS[o['op']](E, st, o)
    return {'before': before, 'after': st.copy()}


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
        for sd in ('N', 'F'):
            st.sh[sd] = st.sh[sd] + (b1.sh[sd] - b0.sh[sd]) * w
        def part(q, q0, q1):
            turn = q1 @ q0.inverted()
            return Quaternion().slerp(turn, w) @ q
        st.qp = part(st.qp, b0.qp, b1.qp)
        st.qh = part(st.qh, b0.qh, b1.qh)
        for k in st.q:
            st.q[k] = part(st.q[k], b0.q[k], b1.q[k])
