"""A pose as the app stores it (src/engine/motion.js: 72 numbers in groups), for the Blender side.

Lengths are centimetres in the app's space (+Y up). Rotations are mathutils Quaternions that take a
part's own axes (+Y along the bone, +Z its front) to the app's space.
"""
from mathutils import Vector, Quaternion
from rig import LEN, SIDES, q_app, q_out, frame, x_of

GROUPS = [('hip', 3), ('qp', 4), ('tw', 1), ('tl', 1), ('head', 3), ('qh', 4), ('shN', 3), ('shF', 3),
          ('uaN', 4), ('uaF', 4), ('faN', 4), ('faF', 4), ('hdN', 4), ('hdF', 4),
          ('thN', 4), ('thF', 4), ('snN', 4), ('snF', 4), ('ftN', 4), ('ftF', 4), ('curlN', 1), ('curlF', 1)]
OFF = {}
_n = 0
for _k, _l in GROUPS:
    OFF[_k] = _n
    _n += _l
SIZE = _n
PARTS = ('ua', 'fa', 'hd', 'th', 'sn', 'ft')
Y = Vector((0, 1, 0))
Z = Vector((0, 0, 1))


class State:
    def __init__(self, a=None):
        if a is None:
            return
        g = lambda k, n: a[OFF[k]:OFF[k] + n]
        self.hip = Vector(g('hip', 3))
        self.qp = q_app(g('qp', 4))
        self.tw = a[OFF['tw']]
        self.tl = a[OFF['tl']]
        self.head = Vector(g('head', 3))
        self.qh = q_app(g('qh', 4))
        self.sh = {s: Vector(g('sh' + s, 3)) for s in SIDES}
        self.q = {p + s: q_app(g(p + s, 4)) for p in PARTS for s in SIDES}
        self.curl = {s: a[OFF['curl' + s]] for s in SIDES}

    def copy(self):
        o = State()
        o.hip = self.hip.copy(); o.qp = self.qp.copy(); o.tw = self.tw; o.tl = self.tl
        o.head = self.head.copy(); o.qh = self.qh.copy()
        o.sh = {s: v.copy() for s, v in self.sh.items()}
        o.q = {k: v.copy() for k, v in self.q.items()}
        o.curl = dict(self.curl)
        if hasattr(self, 'balanced_by'):
            o.balanced_by = self.balanced_by
        return o

    @property
    def qc(self):
        return self.qp @ Quaternion(Y, self.tw)

    def array(self):
        a = [0.0] * SIZE
        def put(k, v):
            for i, x in enumerate(v):
                a[OFF[k] + i] = x
        put('hip', self.hip); put('qp', q_out(self.qp)); put('tw', [self.tw]); put('tl', [self.tl])
        put('head', self.head); put('qh', q_out(self.qh))
        for s in SIDES:
            put('sh' + s, self.sh[s])
            for p in PARTS:
                put(p + s, q_out(self.q[p + s]))
            put('curl' + s, [self.curl[s]])
        return [round(x, 5) for x in a]

    def joints(self, n_right):
        """Every joint as a Vector in the app's space."""
        J = {'hip': self.hip.copy()}
        qc = self.qc
        J['up'] = self.qp @ Y
        J['neck'] = self.hip + J['up'] * self.tl
        J['head'] = self.hip + qc @ self.head
        for s in SIDES:
            sh = self.hip + qc @ self.sh[s]
            el = sh + self.q['ua' + s] @ (Y * LEN['ua'])
            wr = el + self.q['fa' + s] @ (Y * LEN['fa'])
            hp = self.hip + self.qp @ Vector((x_of(s, n_right) * LEN['hip'], 0, 0))
            kn = hp + self.q['th' + s] @ (Y * LEN['th'])
            an = kn + self.q['sn' + s] @ (Y * LEN['sn'])
            J.update({'sh' + s: sh, 'el' + s: el, 'wr' + s: wr, 'hp' + s: hp, 'kn' + s: kn, 'an' + s: an})
        return J


def arc(a, b):
    """The shortest turn taking direction a to direction b."""
    return Vector(a).normalized().rotation_difference(Vector(b).normalized())
