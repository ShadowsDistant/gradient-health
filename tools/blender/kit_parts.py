"""Shapes the gym kit is built from, in the app's axes (centimetres, +Y up): boxes, tubes, pads, turned
pieces and straps, every edge rounded so it catches the light. A part is (points, faces, material);
equipment.mat() has the materials. No outside files: all of it is made here.
"""
import math

import bpy
import numpy as np

import equipment
from posing import C3, CM

X, Y, Z = np.eye(3)
_C3 = np.array(C3)


def unit(v):
    v = np.asarray(v, float)
    return v / max(1e-9, np.linalg.norm(v))


def basis(y, z=None):
    """A turn whose Y is y and whose Z is as near z as it can be (columns are the axes)."""
    y = unit(y)
    for g in (z, Z, X):
        if g is not None:
            k = np.asarray(g, float) - y * np.dot(g, y)
            if np.linalg.norm(k) > 1e-3:
                break
    k = unit(k)
    return np.stack([np.cross(y, k), y, k], 1)


def moved(part, R=None, t=(0, 0, 0)):
    v = np.asarray(part[0], float)
    return (v if R is None else v @ np.asarray(R).T) + np.asarray(t, float), *part[1:]


def grid(rows, closed=True, caps=(True, True)):
    """Rows of points joined into a skin. closed: each row is a ring."""
    rows = np.asarray(rows, float)
    n, m = rows.shape[:2]
    a = np.arange(n * m).reshape(n, m)
    b = np.roll(a, -1, 1) if closed else None
    if closed:
        f = np.stack([a[:-1], b[:-1], b[1:], a[1:]], -1).reshape(-1, 4)
    else:
        f = np.stack([a[:-1, :-1], a[:-1, 1:], a[1:, 1:], a[1:, :-1]], -1).reshape(-1, 4)
    f = [tuple(q) for q in f.tolist()]
    v = [rows.reshape(-1, 3)]
    at = n * m
    for c, i in zip(caps, (0, n - 1)):
        if c and closed:
            v.append(rows[i].mean(0)[None])
            r = a[i].tolist()
            f += [(r[j], r[(j + 1) % m], at) if i else (r[(j + 1) % m], r[j], at) for j in range(m)]
            at += 1
    return np.concatenate(v), f


def box(size, r, c=(0, 0, 0), R=None, mat='frame', n=5):
    """A box w (x), h (y), d (z) with rounded edges, its middle at c."""
    w, h, d = size
    r = min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3)
    t = np.linspace(0, math.pi / 2, n)
    lev = [(-h / 2 + r - r * math.cos(a), r * math.sin(a)) for a in t] + [(h / 2 - r + r * math.sin(a), r * math.cos(a)) for a in t]
    ring = []
    for qx, qz, a0 in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
        for a in np.radians(a0) + t:
            ring.append((qx * (w / 2 - r), qz * (d / 2 - r), math.cos(a), math.sin(a)))
    ring = np.array(ring)
    rows = [np.c_[ring[:, 0] + k * ring[:, 2], np.full(len(ring), y), ring[:, 1] + k * ring[:, 3]] for y, k in lev]
    v, f = grid(rows)
    return moved((v, f, mat), R, c)


def beam(a, b, w, d=None, r=0.9, mat='frame', side=Z, more=0.0):
    """A square tube from a to b, w across and d along `side`, running `more` past both ends."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    L = np.linalg.norm(b - a) + 2 * more
    return box((w, L, d or w), r, (a + b) / 2, basis(b - a, side), mat)


def lathe(profile, at=(0, 0, 0), axis=X, mat='steel', m=40, shape=None):
    """A solid of revolution about `axis` through `at`: profile [(along, radius)]. shape(angle) scales
    the radius."""
    axis = unit(axis)
    u = unit(np.cross(axis, Y if abs(axis[1]) < 0.9 else Z))
    w = np.cross(axis, u)
    t = np.linspace(0, 2 * math.pi, m, endpoint=False)
    k = np.array([shape(a) for a in t]) if shape else np.ones(m)
    ring = np.cos(t)[:, None] * u + np.sin(t)[:, None] * w
    rows = [np.asarray(at, float) + axis * x + ring * (r * k)[:, None] for x, r in profile]
    return (*grid(rows), mat)


def rod(a, b, r, mat='steel', edge=0.25, m=24):
    """A round bar from a to b with eased ends."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    L = np.linalg.norm(b - a)
    e = min(edge, r * 0.9, L / 2 - 1e-3)
    p = [(e - e * math.cos(t), r - e + e * math.sin(t)) for t in np.linspace(0, math.pi / 2, 4)]
    return lathe(p + [(L - x, k) for x, k in p[::-1]], a, b - a, mat, m)


def fillet(P, rad, n=7):
    """A path with its corners rounded: rad one radius or one for each inner point."""
    P = [np.asarray(p, float) for p in P]
    out = [P[0]]
    for i in range(1, len(P) - 1):
        r = rad[i - 1] if hasattr(rad, '__len__') else rad
        a, b = unit(P[i - 1] - P[i]), unit(P[i + 1] - P[i])
        ang = math.acos(max(-1, min(1, float(a @ b))))
        if math.pi - ang < 0.03:
            out.append(P[i])
            continue
        k = min(r / math.tan(ang / 2), 0.49 * np.linalg.norm(P[i - 1] - P[i]), 0.49 * np.linalg.norm(P[i + 1] - P[i]))
        r = k * math.tan(ang / 2)
        c = P[i] + unit(a + b) * r / math.sin(ang / 2)
        p0, p1 = P[i] + a * k - c, P[i] + b * k - c
        turn = math.pi - ang
        out += [c + (p0 * math.sin((1 - t) * turn) + p1 * math.sin(t * turn)) / math.sin(turn) for t in np.linspace(0, 1, n)]
    return np.array(out + [P[-1]])


def frames(P, first=None):
    """Two directions square to the path at each point, turning as little as they can."""
    P = np.asarray(P, float)
    T = np.gradient(P, axis=0)
    T /= np.maximum(np.linalg.norm(T, axis=1, keepdims=True), 1e-9)
    u = np.zeros_like(P)
    g = first if first is not None else (Z if abs(T[0] @ Z) < 0.9 else X)
    g = np.asarray(g, float)
    for i, t in enumerate(T):
        k = g - t * (g @ t)
        u[i] = g = k / max(1e-9, np.linalg.norm(k))
    return T, u, np.cross(T, u)


def sweep(P, sec, first=None, twist=None):
    """A cross-section carried along a path. sec: (m, 2) for all of it, or (n, m, 2), in the two
    directions of frames(). The same numbers in give the same points out, in the same order."""
    _, u, w = frames(P, first)
    sec = np.asarray(sec, float)
    if sec.ndim == 2:
        sec = np.broadcast_to(sec, (len(P), *sec.shape))
    if twist is not None:
        c, s = np.cos(twist)[:, None], np.sin(twist)[:, None]
        sec = np.stack([sec[..., 0] * c - sec[..., 1] * s, sec[..., 0] * s + sec[..., 1] * c], -1)
    return np.asarray(P, float)[:, None] + sec[..., :1] * u[:, None] + sec[..., 1:] * w[:, None]


def disc(m):
    t = np.linspace(0, 2 * math.pi, m, endpoint=False)
    return np.c_[np.cos(t), np.sin(t)]


def strap_section(w, t, m=6):
    """A flat strap's cross-section: w wide, t thick, its edges round."""
    a = np.linspace(-math.pi / 2, math.pi / 2, m)
    r = t / 2
    e = np.c_[w / 2 - r + r * np.cos(a), r * np.sin(a)]
    return np.r_[e, -e]


def pipe(P, r, mat='frame', m=18, round=None, caps=True):
    """A round tube along a path; round: how wide its corners bend."""
    if round:
        P = fillet(P, round)
    rows = sweep(P, disc(m) * r)
    if caps:
        # The ends ease in, like cut and deburred tube.
        T, _, _ = frames(P)
        e = min(0.25, r * 0.3)
        lo = rows[0].mean(0) + (rows[0] - rows[0].mean(0)) * (1 - e / r) - T[0] * e
        hi = rows[-1].mean(0) + (rows[-1] - rows[-1].mean(0)) * (1 - e / r) + T[-1] * e
        rows = np.concatenate([lo[None], rows, hi[None]])
    return (*grid(rows), mat)


def torus(c, axis, R, r, mat='steel', m=36, k=10):
    axis = unit(axis)
    u = unit(np.cross(axis, Y if abs(axis[1]) < 0.9 else Z))
    w = np.cross(axis, u)
    s = disc(k) * r
    rows = [np.asarray(c, float) + (u * math.cos(t) + w * math.sin(t)) * (R + s[:, :1]) + axis * s[:, 1:] for t in np.linspace(0, 2 * math.pi, m, endpoint=False)]
    v, f = grid(rows + [rows[0]], caps=(False, False))
    return v, f, mat


def pad(size, c=(0, 0, 0), R=None, mat='vinyl', crown=0.5, r=2.6, piping=True):
    """An upholstered pad: w along x, t thick (y), d along z, its top (+y) a little domed, with the
    seam's piping round its edge."""
    w, t, d = size
    v, f, _ = box((w, t, d), min(r, t * 0.46), mat=mat, n=7)
    k = np.clip(1 - (2 * v[:, 0] / w) ** 2, 0, 1) * np.clip(1 - (2 * v[:, 2] / d) ** 2, 0, 1)
    up = np.clip(v[:, 1] / (t / 2), 0, 1)
    v[:, 1] += (crown * np.sqrt(k) - crown) * up
    parts = [moved((v, f, mat), R, c)]
    if piping:
        q = min(r, t * 0.46)
        ring = []
        for sx, sz, a0 in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
            for a in np.radians(a0 + np.linspace(0, 90, 6)):
                ring.append((sx * (w / 2 - q) + q * math.cos(a), t * 0.10, sz * (d / 2 - q) + q * math.sin(a)))
        ring.append(ring[0])
        # Evenly along the straight sides too, or its frames would twist.
        rows = sweep(np.array(ring), disc(6) * 0.22, first=Y)
        rows[-1] = rows[0]
        parts.append(moved((*grid(rows, caps=(False, False)), mat), R, c))
    return parts


def bolt(c, axis, r=0.9, mat='steel'):
    return lathe([(-0.1, r), (0.25, r), (0.45, r * 0.8), (0.5, r * 0.3)], c, axis, mat, 18)


def lay(name, parts):
    """The parts as one Blender object, its points where they are (metres, Blender's axes)."""
    V, F, K, keys, at = [], [], [], [], 0
    for v, f, k in parts:
        if k not in keys:
            keys.append(k)
        V.append(np.asarray(v, float))
        F += [tuple(i + at for i in q) for q in f]
        K += [keys.index(k)] * len(f)
        at += len(v)
    V = np.concatenate(V) @ _C3.T * CM
    me = bpy.data.meshes.new(name)
    me.from_pydata(V.tolist(), [], F)
    for k in keys:
        me.materials.append(equipment.mat(k))
    me.polygons.foreach_set('material_index', K)
    me.polygons.foreach_set('use_smooth', [True] * len(F))
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    ob.rotation_mode = 'QUATERNION'
    bpy.context.scene.collection.objects.link(ob)
    return ob


def set_points(ob, parts):
    """New places for the points of an object lay() made, from the same parts reshaped."""
    V = np.concatenate([np.asarray(p[0], float) for p in parts]) @ _C3.T * CM
    ob.data.vertices.foreach_set('co', V.astype(np.float32).ravel())
    ob.data.update()


# ------------------------------------------------------------------------------------ flush faces
def flats(v, f):
    """A part's flat faces of a square centimetre or more that could be seen: (corners, normal)."""
    v = np.asarray(v, float)
    for q in f:
        p = v[list(q)]
        n = np.cross(p - p[0], np.roll(p, -1, 0) - p[0]).sum(0) / 2
        a = np.linalg.norm(n)
        if a >= 1 and n[1] > -0.95 * a:
            yield p, n / a


def shared(p, q, n):
    """How much of face p (corners in turn round its normal n) face q covers: p cut by q's sides."""
    for a, b in zip(q, np.roll(q, -1, 0)):
        side = (p - a) @ np.cross(n, b - a)
        out = []
        for k in range(len(p)):
            x, y, s, t = p[k - 1], p[k], side[k - 1], side[k]
            if (s > 0) != (t > 0):
                out.append(x + (y - x) * s / (s - t))
            if t > 0:
                out.append(y)
        if len(out) < 3:
            return 0.0
        p = np.array(out)
    return float(np.linalg.norm(np.cross(p - p[0], np.roll(p, -1, 0) - p[0]).sum(0)) / 2)


def flush(parts, least=0.3):
    """Where two parts have faces in one plane, both looking the same way, which would render black (each
    shades the other): (cm2 they share, one part, the other, the way they look)."""
    F = [(k, p, n) for k, (v, f, _) in enumerate(parts) for p, n in flats(v, f)]
    who, N = np.array([k for k, _, _ in F]), np.array([n for _, _, n in F])
    off, out = np.array([p.mean(0) @ n for _, p, n in F]), []
    for a in range(len(F)):
        for b in np.nonzero((who > who[a]) & (N @ N[a] > 0.9999) & (np.abs(off - off[a]) < 0.02))[0]:
            k = shared(F[a][1], F[b][1], N[a])
            if k > least:
                out.append((k, int(who[a]), int(who[b]), N[a]))
    return out


def apart(parts):
    """The parts with none flush: where two are, the second is made thinner by a millimetre or so."""
    parts = list(parts)
    for _ in range(8):
        thin = {}
        for _, a, b, n in flush(parts):
            thin.setdefault((b, tuple(np.abs(n).round(2))), n)
        for (b, _), n in thin.items():
            v, f, m = parts[b]
            v = np.asarray(v, float)
            t = v @ n
            mid, half = (t.max() + t.min()) / 2, (t.max() - t.min()) / 2
            parts[b] = (v - np.outer((t - mid) / half * 0.07, n), f, m)
        if not thin:
            break
    return parts
