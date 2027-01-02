"""The athlete's hair, brows and lashes: real strands, grown here from his own scalp.

Short on the sides and back, a few centimetres on top, combed up and back. Everything is placed in the
base mesh's own head coordinates (centimetres; `raw`), where the landmarks are easy to read off.
"""
import math

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

import posing

K = posing.SIZE * posing.CM


def to_raw(R, p):
    c = np.array(R.head_c)
    return (np.asarray(p) - c) / K + np.array([0, *posing.HEAD_C])


def from_raw(R, q):
    return (np.asarray(q) - np.array([0, *posing.HEAD_C])) * K + np.array(R.head_c)


smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))


def hairline(az):
    """The height of the hair's edge (cm) by the way round the head, 0 the face, 180 the back."""
    a = np.abs(az)
    xs = [0, 7, 15, 24, 32, 40, 48, 58, 66, 73, 80, 88, 97, 108, 116, 126, 140, 160, 180]
    zs = [164.3, 164.4, 164.6, 164.8, 164.7, 164.2, 163.0, 161.2, 159.1, 156.4, 155.4, 158.6, 159.0, 158.7, 156.6, 153.6, 151.6, 150.9, 150.7]
    return np.interp(a, xs, zs) + uneven(az) * np.interp(a, [0, 62, 74], [1, 1, 0])


def uneven(az):
    """Nobody's hairline is a clean line: up and down by a few millimetres, never the same twice."""
    return 0.20 * np.sin(az * 0.23 + 1.1) + 0.17 * np.sin(az * 0.57 + 4.0) + 0.14 * np.sin(az * 1.31 + 0.4) + 0.10 * np.sin(az * 2.9 + 2.2)


def azimuth(q):
    return np.degrees(np.arctan2(q[..., 0], -(q[..., 1] + 4.6)))


def scalp(q):
    """How much hair grows at a raw point (0..1), thinning out over the last bit of the edge."""
    az = azimuth(q)
    d = q[..., 2] - hairline(az)
    edge = np.interp(np.abs(az), [0, 20, 32, 60, 75], [0.85, 1.0, 1.1, 1.0, 1.5])
    ear = (np.abs(q[..., 0]) > 7.75) & (q[..., 2] < 158.3) & (q[..., 1] > -5.6) & (q[..., 1] < -1.3)
    return np.where(ear, 0, np.clip(d / edge, 0, 1) ** 1.35)


def strands(name, pts, radii, mat):
    """pts: (n, k, 3) metres; radii: (n, k)."""
    n, k, _ = pts.shape
    cu = bpy.data.hair_curves.new(name)
    cu.add_curves([k] * n)
    cu.attributes['position'].data.foreach_set('vector', pts.astype(np.float32).ravel())
    r = cu.attributes.get('radius') or cu.attributes.new('radius', 'FLOAT', 'POINT')
    r.data.foreach_set('value', radii.astype(np.float32).ravel())
    cu.materials.append(mat)
    ob = bpy.data.objects.new(name, cu)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def sample(P, tris, weight, n, rng):
    a, b, c = P[tris[:, 0]], P[tris[:, 1]], P[tris[:, 2]]
    area = np.linalg.norm(np.cross(b - a, c - a), axis=1) * weight
    i = rng.choice(len(tris), n, p=area / area.sum())
    u, v = rng.random(n), rng.random(n)
    f = u + v > 1
    u[f], v[f] = 1 - u[f], 1 - v[f]
    return i, a[i] + u[:, None] * (b[i] - a[i]) + v[:, None] * (c[i] - a[i])


def grow(R, P, tris, N, mat, count=46000, seed=7):
    """The hair of the head. P, N: the skin's points and normals at rest (metres)."""
    rng = np.random.default_rng(seed)
    q = to_raw(R, P)
    w = scalp(q)
    tw = w[tris].mean(1)
    i, p = sample(P, tris, tw * (to_raw(R, P[tris[:, 0]])[:, 2] > 149), count, rng)
    n = N[tris[i]].mean(1)
    n /= np.linalg.norm(n, axis=1, keepdims=True)
    r = to_raw(R, p)
    az = azimuth(r)
    s = scalp(r)
    up = smooth(161.0, 165.2, r[:, 2])             # 0 on the sides, 1 on top
    front = smooth(-7.5, -11.5, r[:, 1]) * up
    side = np.interp(r[:, 2], [150.5, 154, 158, 161, 163.5], [0.22, 0.38, 0.75, 1.35, 2.1])
    length = side * (1 - up) + (2.9 + 0.8 * front) * up
    length *= 0.34 + 0.66 * np.minimum(1, s * 1.3)
    length *= rng.uniform(0.80, 1.05, count)
    # The way it's combed: back along the top, down the sides and the nape, a little to his right.
    flow = np.stack([-0.10 * up + 0 * az, 0.35 + 0.75 * up, -(1 - up) * 1.05 - 0.05], 1)
    back = smooth(1.0, 4.5, r[:, 1])
    flow[:, 2] -= back * 0.9
    flow[:, 1] *= 1 - 0.8 * back
    flow += rng.normal(0, 0.09, flow.shape)
    flow -= n * (flow * n).sum(1, keepdims=True)
    flow /= np.linalg.norm(flow, axis=1, keepdims=True) + 1e-9
    lift = 0.30 * (1 - up) + (0.72 + 0.70 * front) * up
    d = n * lift[:, None] + flow
    d += rng.normal(0, 0.055, d.shape)
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    k = 8
    pts = np.empty((count, k, 3))
    pts[:, 0] = p - n * 0.0006
    step = (length * K / (k - 1))[:, None]
    for j in range(1, k):
        t = j / (k - 1)
        pts[:, j] = pts[:, j - 1] + d * step
        d = d + flow * (0.14 + 0.40 * t) * (0.45 + up[:, None]) - n * 0.07 + np.array([0, 0, -0.05])
        d /= np.linalg.norm(d, axis=1, keepdims=True)
    # Locks: tips gather toward a few hundred leaders, which gives the top its texture.
    lead = rng.choice(np.nonzero(up > 0.35)[0], 620, replace=False)
    from scipy.spatial import cKDTree
    near = lead[cKDTree(p[lead]).query(p)[1]]
    pull = (np.linspace(0, 1, k) ** 1.4)[None, :, None] * (0.50 * up)[:, None, None]
    same = np.linalg.norm(p - p[near], axis=1) < 0.010
    pull = pull * same[:, None, None]
    pts = pts * (1 - pull) + (pts[near] + (p - p[near])[:, None] * 0.35) * pull
    # None of it inside the head.
    bvh = BVHTree.FromPolygons([tuple(x) for x in P], [tuple(int(v) for v in t) for t in tris])
    rad = np.linspace(1, 0.35, k)[None, :] * (np.where(up > 0.4, 0.000085, 0.000072) * (0.6 + 0.4 * s))[:, None]
    ok = np.ones(count, bool)
    for a in np.nonzero(up < 0.9)[0]:
        for j in (3, 7):
            loc, nor, _, dist = bvh.find_nearest(pts[a, j])
            h = (Vector(pts[a, j]) - loc).dot(nor)
            if h < 0.0004:
                pts[a, j:] += np.array(nor) * (0.0006 - h)
    return strands('hair', pts[ok], rad[ok], mat)


def face_rays(R, P, tris):
    bvh = BVHTree.FromPolygons([tuple(x) for x in P], [tuple(int(v) for v in t) for t in tris])

    def hit(x, z):
        """The face's surface straight ahead of raw (x, z): (point in metres, normal)."""
        o = Vector(from_raw(R, (x, -25.0, z)))
        loc, nor, _, _ = bvh.ray_cast(o, Vector((0, 1, 0)), 0.3)
        return (np.array(loc), np.array(nor)) if loc else (None, None)
    return hit


BROW = ([1.35, 2.2, 3.3, 4.4, 5.2, 5.75], [158.72, 159.00, 159.28, 159.38, 159.12, 158.72])  # its middle line


def brows(R, hit, mat, n=560, seed=3):
    rng = np.random.default_rng(seed)
    out = []
    for sg in (1, -1):
        for _ in range(n):
            t = rng.beta(1.0, 1.15)
            x = 1.25 + t * 4.45
            half = np.interp(t, [0, 0.15, 0.55, 0.85, 1], [0.40, 0.52, 0.44, 0.27, 0.08])
            o = rng.uniform(-1, 1)
            z = np.interp(x, *BROW) + o * half
            p, nor = hit(sg * x, z)
            if p is None:
                continue
            rise = np.interp(t, [0, 0.12, 0.45, 0.75, 1], [1.5, 0.85, 0.18, -0.20, -0.45]) - 0.45 * o
            d = np.array([sg * 1.0, 0.0, rise]) + rng.normal(0, 0.12, 3)
            d -= nor * (d @ nor)
            d /= np.linalg.norm(d)
            L = np.interp(t, [0, 0.3, 1], [0.55, 0.78, 0.55]) * rng.uniform(0.7, 1.1) * K
            row = []
            dd = d + nor * 0.28
            for j in range(5):
                row.append(p + nor * 0.0002 + dd * L * j / 4 - nor * 0.06 * L * (j / 4) ** 2 * 3)
            out.append(row)
    pts = np.array(out)
    rad = np.linspace(1, 0.3, 5)[None, :] * np.full((len(pts), 1), 0.000062)
    return strands('brows', pts, rad, mat)


def lid(R, hit, eye, side, upper, xs):
    """The edge of an eyelid: for each x, the last place the face's surface is in front of the eyeball."""
    c, r = eye
    out = []
    for x in xs:
        zs = np.linspace(157.35, 158.6, 60) if upper else np.linspace(157.35, 156.2, 60)
        for z in zs:
            p, n = hit(side * x, z)
            if p is not None and p[1] < c[1] - math.sqrt(max(0, r * r - (p[0] - c[0]) ** 2 - (p[2] - c[2]) ** 2)) + 0.0004 and np.linalg.norm(p - c) < r * 1.35:
                out.append(p)
                break
    return np.array(out)


def lashes(R, hit, eyes, mat, seed=5):
    rng = np.random.default_rng(seed)
    rows = []
    for sg, eye in eyes:
        for upper, n, L0 in ((True, 95, 0.42), (False, 44, 0.20)):
            edge = lid(R, hit, eye, sg, upper, np.linspace(2.05, 4.75, 60))
            if len(edge) < 8:
                continue
            for a in rng.uniform(0.06, 1, n):
                f = a * (len(edge) - 1)
                i = int(f)
                p = edge[i] + (edge[min(i + 1, len(edge) - 1)] - edge[i]) * (f - i)
                fan = (a - 0.42) * 1.5 * sg
                d = np.array([fan, -1.0, 0.25 if upper else -0.45])
                d /= np.linalg.norm(d)
                L = L0 * rng.uniform(0.75, 1.1) * (0.7 + 0.4 * a) * K
                bend = np.array([0, 0.1, 0.95 if upper else -0.35])
                rows.append([p + d * L * t + bend * L * 0.55 * t * t for t in np.linspace(0, 1, 5)])
    pts = np.array(rows)
    rad = np.linspace(1, 0.25, 5)[None, :] * np.full((len(pts), 1), 0.00006)
    return strands('lashes', pts, rad, mat)
