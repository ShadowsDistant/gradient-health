"""The athlete's trainers, modelled here: a knit upper with a padded collar and tongue, laces, a foam
midsole and a rubber outsole. Built in the foot's axes around the ankle (centimetres: +x outward, +y
toward the toes, +z up; the floor is at -8 as in the app's figure), so a planted foot stands exactly
where the bake holds it. They bend at the ball of the foot with the toe bone.
"""
import math

import bpy
import numpy as np
from mathutils import Matrix, Vector

CM = 0.01


def curve(xs, ys):
    """A smooth function through points (monotone cubic)."""
    xs, ys = np.array(xs, float), np.array(ys, float)
    d = np.diff(ys) / np.diff(xs)
    m = np.r_[d[0], [0 if a * b <= 0 else 2 * a * b / (a + b) for a, b in zip(d[:-1], d[1:])], d[-1]]

    def f(x):
        x = np.clip(x, xs[0], xs[-1])
        i = np.clip(np.searchsorted(xs, x) - 1, 0, len(xs) - 2)
        h = xs[i + 1] - xs[i]
        t = (x - xs[i]) / h
        return ((2 * t**3 - 3 * t**2 + 1) * ys[i] + (t**3 - 2 * t**2 + t) * h * m[i] + (-2 * t**3 + 3 * t**2) * ys[i + 1] + (t**3 - t**2) * h * m[i + 1])
    return f


Y = [-7.6, -6.9, -5.4, -2.5, 1.0, 5.0, 8.5, 11.5, 14.2, 16.6, 18.4, 19.3]
OUT = curve(Y, [0.7, 2.1, 3.2, 3.75, 3.95, 4.45, 5.05, 5.3, 5.0, 4.1, 2.6, 1.0])       # outer edge
IN = curve(Y, [-0.7, -2.1, -3.15, -3.5, -3.3, -3.55, -4.35, -4.85, -4.85, -4.3, -3.0, -1.4])  # inner edge
MID = curve(Y, [-4.4, -4.5, -4.75, -5.0, -5.2, -5.45, -5.75, -5.95, -5.95, -5.75, -5.45, -5.2])  # top of the midsole
LOW = curve([-7.6, -6.2, -3.5, 13.0, 16.5, 19.3], [-7.35, -7.85, -8.0, -8.0, -7.75, -6.85])   # the sole's underside
TOP = curve([4.0, 6.0, 8.5, 11.5, 14.2, 16.6, 18.4, 19.3], [0.75, -0.25, -1.9, -3.25, -4.0, -4.4, -4.8, -5.15])  # the upper's ridge
COLLAR = curve([-7.6, -6.4, -4.5, -1.5, 2.0, 4.4], [1.9, 1.6, 0.2, -0.75, -0.2, 0.75])  # the collar's edge
HEEL = 0.7  # how far the heel rounds out behind its first row
OPEN = curve([-7.6, -6.4, -4.5, -1.5, 1.5, 4.4], [1.5, 2.3, 3.2, 3.75, 3.7, 3.0])  # half the collar's width


def grid(rows, close_u=False, caps=(False, False)):
    """A quad mesh from equal rows of points."""
    n, m = len(rows), len(rows[0])
    v = [tuple(p) for r in rows for p in r]
    f = []
    for i in range(n - 1):
        for j in range(m if close_u else m - 1):
            a, b = i * m + j, i * m + (j + 1) % m
            f.append((a, b, b + m, a + m))
    for c, i in zip(caps, (0, n - 1)):
        if c:
            k = len(v)
            v.append(tuple(np.mean(rows[i], axis=0)))
            for j in range(m):
                a, b = i * m + j, i * m + (j + 1) % m
                f.append((a, b, k) if i else (b, a, k))
    return v, f


def outline(n, pad=0.0, shift=0.0):
    """The footprint as a closed loop of n points, evenly spread round it: (x, y)."""
    ys = np.linspace(-7.6, 19.3, 400)
    o = np.c_[OUT(ys), ys]
    i = np.c_[IN(ys), ys][::-1]
    P = np.r_[o, i]
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(np.r_[P, P[:1]], axis=0), axis=1))]
    t = np.linspace(0, d[-1], n, endpoint=False)
    P2 = np.r_[P, P[:1]]
    Q = np.c_[np.interp(t, d, P2[:, 0]), np.interp(t, d, P2[:, 1])]
    for _ in range(6):
        Q = (Q + np.roll(Q, 1, 0) * 0.5 + np.roll(Q, -1, 0) * 0.5) / 2
    if pad:
        T = np.roll(Q, -1, 0) - np.roll(Q, 1, 0)
        N = np.c_[T[:, 1], -T[:, 0]] / np.linalg.norm(T, axis=1, keepdims=True)
        c = Q.mean(0)
        if ((Q - c) * N).sum() < 0:
            N = -N
        Q = Q + N * pad
    return Q


def sole():
    """Midsole (foam, a groove round it) and outsole as one loop stacked up: rows from under to top."""
    n = 96
    rows = []
    mats = []
    # (outline pad, where between the underside (0) and the midsole's top (1), offset in cm)
    prof = [(-1.2, 0, 0.02, 1), (-0.25, 0, 0.0, 1), (0.02, 0, 0.10, 1), (0.10, 0, 0.42, 1), (0.13, 0, 0.50, 0), (0.30, 0, 0.72, 0), (0.38, 0.45, 0, 0), (0.30, 0.60, 0, 0), (0.22, 0.64, 0, 0), (0.30, 0.68, 0, 0), (0.30, 0.90, 0, 0), (0.10, 1.0, 0, 0), (-0.35, 1.0, 0.03, 0), (-1.4, 1.0, 0.0, 0)]
    for pad, k, off, m in prof:
        q = outline(n, pad)
        lo, hi = LOW(q[:, 1]), MID(q[:, 1])
        rows.append(np.c_[q, lo + (hi - lo) * k + off])
        mats.append(m)
    v, f = grid(rows, close_u=True, caps=(True, True))
    fm = []
    for i in range(len(prof) - 1):
        fm += [1 if mats[i] and mats[i + 1] else 0] * n
    fm += [1] * n + [0] * n
    return v, f, fm


def upper():
    """The upper: rows across the shoe from outside to inside over the top; behind the instep the rows
    dip into the shoe, which makes the collar and its lining."""
    ys = np.r_[-7.42, -7.2, np.linspace(-6.7, 3.4, 15), 3.9, 4.3, 4.8, np.linspace(5.6, 18.2, 19), 18.75, 19.05]
    m = 44
    u = np.linspace(-1, 1, m)
    rows, tone = [], []
    for y in ys:
        o, i = float(OUT(y)) - 0.12, float(IN(y)) + 0.12
        base = float(MID(y)) - 0.35
        cx, hw = (o + i) / 2, (o - i) / 2
        row = []
        if y > 4.6:
            h = float(TOP(y)) - base
            e = 2.35 if y < 15 else 2.1
            for t in u:
                a = (t + 1) / 2 * math.pi
                c, s = math.cos(a), math.sin(a)
                x = cx + hw * math.copysign(abs(c) ** (2 / e), c)
                # The ridge runs a little inside the middle, over the big toe's side.
                x += -0.5 * s * (1 if y < 16 else 0.4)
                row.append((x, y, base + h * s ** (2 / (e + 0.1))))
        else:
            top = float(COLLAR(y))
            col = float(OPEN(y))
            for t in u:
                sg = 1 if t < 0 else -1
                a = abs(t)
                w = hw
                if a > 0.42:  # up the outside
                    k = (1 - a) / 0.58
                    z = base + (top - base) * k
                    bulge = 0.28 * math.sin(k * math.pi)
                    x = w + (col - w) * k ** 1.6 + bulge
                elif a > 0.26:  # over the padded edge
                    k = (0.42 - a) / 0.16
                    z = top + 0.34 * math.sin(k * math.pi)
                    x = col - 0.62 * k
                else:  # down the lining
                    k = (0.26 - a) / 0.26
                    z = top - 3.2 * k
                    x = (col - 0.62) * (1 - 0.95 * k)
                yy = y
                if y < 0:
                    # The heel's back wall leans in toward the collar.
                    yy = y + max(0.0, z - base) * 0.33 * (min(1, -y / 7.4)) ** 2
                row.append((cx + sg * x, yy, z))
        rows.append(row)
    v, f = grid(rows)
    # Round the back of the heel, from the outer side of its first row to the inner one: wall, padded
    # edge and lining.
    back = 9
    old = list(range(m // 2)), [m - 1 - j for j in range(m // 2)]
    ids = []
    for a, b in zip(*old):
        (xa, ya, za), (xb, yb, zb), k = v[a], v[b], abs(u[a])
        deep = HEEL * (min(1, 0.2 + 3 * (1 - k)) if k > 0.42 else 0.45 + 0.55 * max(0, (k - 0.26) / 0.16))  # (the foam's under its foot)
        line = [a]
        for j in range(1, back):
            q = j / back
            line.append(len(v))
            v.append((xa + (xb - xa) * q, ya + (yb - ya) * q - deep * abs(xa - xb) / 3 * math.sin(q * math.pi) ** 0.8, za + (zb - za) * q))
        ids.append(line + [b])
    for p, q in zip(ids, ids[1:]):
        f += [(p[j], q[j], q[j + 1], p[j + 1]) for j in range(back)]
    return v, f


def tube(path, r, n=8):
    """A round cord along a path of points, r its radius (or one per point)."""
    path = [Vector(p) for p in path]
    rows = []
    prev = None
    for i, p in enumerate(path):
        t = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
        a = prev - t * prev.dot(t) if prev else t.orthogonal()
        a.normalize()
        prev = a
        b = t.cross(a)
        rr = r[i] if hasattr(r, '__len__') else r
        rows.append([p + (a * math.cos(q) + b * math.sin(q)) * rr for q in np.linspace(0, 2 * math.pi, n, endpoint=False)])
    return grid(rows, close_u=True, caps=(True, True))


def over(y, t):
    """A point on the upper's surface at y, t from -1 (outer) to 1 (inner) across its top."""
    o, i = float(OUT(y)) - 0.12, float(IN(y)) + 0.12
    base = float(MID(y)) - 0.35
    a = (t + 1) / 2 * math.pi
    c, s = math.cos(a), math.sin(a)
    e = 2.35
    h = float(TOP(y)) - base
    return Vector(((o + i) / 2 + (o - i) / 2 * math.copysign(abs(c) ** (2 / e), c) - 0.5 * s, y, base + h * s ** (2 / (e + 0.1))))


def laces():
    parts = []
    eye = [5.3, 6.5, 7.7, 8.9, 10.1]
    for k, y in enumerate(eye):
        w = 0.30 - 0.018 * k
        y2 = eye[min(k + 1, len(eye) - 1)]
        pts = []
        for j in range(13):
            t = -w + 2 * w * j / 12
            p = over(y + 0.10 * math.cos(j / 12 * math.pi), t)
            p.z += 0.16 + 0.10 * math.sin(j / 12 * math.pi)
            pts.append(p)
        pts[0].z -= 0.18
        pts[-1].z -= 0.18
        parts.append(tube(pts, 0.17))
    # The bow: two short loops and two ends at the top of the tongue.
    c = over(5.0, 0.0) + Vector((0, 0.1, 0.32))
    for sx in (1, -1):
        pts = []
        for j in range(15):
            a = j / 14 * 2 * math.pi
            pts.append(c + Vector((sx * (1.25 - 1.25 * math.cos(a)) * 0.95, 0.75 * math.sin(a) + 0.35 * (1 - math.cos(a)), 0.18 * math.sin(a / 2) - 0.34 * (1 - math.cos(a)) * 0.9)))
        parts.append(tube(pts, 0.14))
        pts = [c + Vector((sx * (0.25 + 1.5 * q), 0.5 + 1.7 * q, 0.10 - 1.35 * q ** 1.4)) for q in np.linspace(0, 1, 8)]
        parts.append(tube(pts, 0.13))
    return parts


TONGUE = ((7.4, -1.15, 1.9, 0.20), (6.5, -0.45, 2.1, 0.28), (5.7, 0.45, 2.25, 0.36), (5.0, 1.35, 2.3, 0.42), (4.45, 2.2, 2.2, 0.42), (4.15, 2.75, 1.9, 0.30))


def tongue():
    rows = []
    for y, z, w, th in TONGUE:
        row = []
        for a in np.linspace(0, 2 * math.pi, 24, endpoint=False):
            c, s = math.cos(a), math.sin(a)
            x = w * math.copysign(abs(c) ** 0.7, c)
            sag = -0.35 * (x / 2.2) ** 2
            # thickness across the tongue's slope
            row.append((x - 0.35, y + s * th * 0.7, z + s * th * 0.75 + sag))
        rows.append(row)
    return grid(rows, close_u=True, caps=(True, True))


def build(R, side, mats):
    """One shoe as an object in the character's rest pose, weighted to the foot and toe bones.
    mats: {'knit', 'foam', 'rubber', 'lace', 'lining'} materials."""
    sg = 1 if side == 'L' else -1
    V, F, M = [], [], []
    order = ['knit', 'foam', 'rubber', 'lace', 'lining']

    def add(v, f, m):
        k = len(V)
        V.extend(v)
        F.extend([tuple(i + k for i in q) for q in f])
        M.extend(m if isinstance(m, list) else [order.index(m)] * len(f))
    v, f, fm = sole()
    add(v, f, [order.index('rubber') if q else order.index('foam') for q in fm])
    v, f = upper()
    add(v, f, 'knit')
    v, f = tongue()
    add(v, f, 'knit')
    for v, f in laces():
        add(v, f, 'lace')
    V = np.array(V, float)
    V[:, 0] *= sg
    if sg < 0:
        F = [q[::-1] for q in F]
    # The foot's axes at rest: +x there is the foot's own X, which points outward for one foot only.
    FR = R.F['foot.' + side]
    x_out = FR.to_3x3().col[0] * (1 if FR.to_3x3().col[0].x * sg > 0 else -1) * sg
    B = Matrix((x_out, FR.to_3x3().col[1], FR.to_3x3().col[2])).transposed()
    W = np.array([tuple(FR.translation + B @ (Vector(p) * CM)) for p in V])
    me = bpy.data.meshes.new('shoe.' + side)
    me.from_pydata([tuple(p) for p in W], [], F)
    for k in order:
        me.materials.append(mats.get(k))
    me.polygons.foreach_set('material_index', M)
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    at = me.attributes.new('foot', 'FLOAT_VECTOR', 'POINT')
    at.data.foreach_set('vector', (V * (sg, 1, 1)).astype(np.float32).ravel())
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new('shoe.' + side, me)
    bpy.context.scene.collection.objects.link(ob)
    toe = ob.vertex_groups.new(name='toe.' + side)
    foot = ob.vertex_groups.new(name='foot.' + side)
    t = np.clip((V[:, 1] - 9.3) / 4.2, 0, 1)
    t = t * t * (3 - 2 * t)
    for i, w in enumerate(t):
        if w > 0:
            toe.add([i], float(w), 'REPLACE')
        if w < 1:
            foot.add([i], float(1 - w), 'REPLACE')
    return ob
