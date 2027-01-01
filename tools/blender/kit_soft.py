"""Kit that changes shape: bands, towels, ropes and cables. Each is drawn along a taut line from what it's
fixed to, round his body where he's in the way, to the hand that holds it, made anew for every picture
with the same points in the same order.
"""
import math

import numpy as np

from kit_parts import Y, Z, box, disc, frames, grid, lathe, moved, strap_section, sweep, torus, unit


def along(P, n):
    """n points evenly along a path."""
    P = np.asarray(P, float)
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    t = np.linspace(0, d[-1], n)
    return np.stack([np.interp(t, d, P[:, k]) for k in range(3)], 1)


def length(P):
    return float(np.linalg.norm(np.diff(P, axis=0), axis=1).sum())


class Around:
    """His surface as something a taut line can't go through."""

    def __init__(self, P, tri, keep):
        from scipy.spatial import cKDTree
        t = tri[keep[tri].all(1)]
        a, b, c = P[t[:, 0]], P[t[:, 1]], P[t[:, 2]]
        n = np.cross(b - a, c - a)
        m = (a + b + c) / 3
        ln = np.linalg.norm(n, axis=1, keepdims=True)
        ok = ln[:, 0] > 1e-6
        self.m, self.n = m[ok], (n / np.maximum(ln, 1e-9))[ok]
        self.tree = cKDTree(self.m)

    def clear(self, X, gap):
        """How far each point must move, and which way, to be `gap` off the surface."""
        d, k = self.tree.query(X, k=6)
        w = 1 / (d + 0.15) ** 2
        w /= w.sum(1, keepdims=True)
        n = (self.n[k] * w[..., None]).sum(1)
        n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
        h = (((X[:, None] - self.m[k]) * n[:, None]).sum(2) * w).sum(1)
        # Far from it, or so deep that it's the other side's surface: leave it.
        need = np.where((d[:, 0] < 9) & (h > -12), np.maximum(0, gap - h), 0)
        return n * need[:, None], need


def taut(pts, around=None, gap=1.2, n=56, free=0.0):
    """The shortest way along pts that stays off his body: the first and last points hold, those between
    only say which way round it goes. free: this much at each end ignores the body (a hand, a foot)."""
    a, b = np.array(pts[0], float), np.array(pts[-1], float)

    def push(X, soft=1.0):
        v, need = around.clear(X[1:-1], gap)
        if free:
            e = np.minimum(np.linalg.norm(X[1:-1] - a, axis=1), np.linalg.norm(X[1:-1] - b, axis=1))
            v = v * np.clip((e - free) / 2.0, 0, 1)[:, None]
        X[1:-1] += v * soft
        return float(np.linalg.norm(v, axis=1).max())
    X = along([a, b], n)
    if around is None or push(X.copy()) < 1e-3:
        return X
    X = np.asarray(pts, float)
    # Roughly first, then finer: the slack goes out of a few points quickly.
    for m, turns in ((14, 70), (28, 50), (n, 36)):
        X = along(X, m)
        for k in range(turns):
            X[1:-1] = (X[:-2] + X[2:]) / 2
            push(X)
            if k % 12 == 11:
                X = along(X, m)
    for _ in range(3):
        X[1:-1] = 0.25 * X[:-2] + 0.5 * X[1:-1] + 0.25 * X[2:]
    return along(X, n)


def tube(P, r, mat='band', m=14, caps=True):
    """A round tube of radius r (one, or one a point)."""
    r = np.broadcast_to(np.asarray(r, float), (len(P),))
    rows = sweep(P, disc(m)[None] * r[:, None, None])
    return (*grid(rows, caps=(caps, caps)), mat)


def ribbon(P, up, w, t, mat='band', m=6):
    """A flat strap along P, its face toward `up` (one way or one a point)."""
    P = np.asarray(P, float)
    T = np.gradient(P, axis=0)
    T /= np.maximum(np.linalg.norm(T, axis=1, keepdims=True), 1e-9)
    N = np.broadcast_to(np.asarray(up, float), P.shape)
    N = N - T * (N * T).sum(1, keepdims=True)
    N = N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
    B = np.cross(T, N)
    w = np.broadcast_to(np.asarray(w, float), (len(P),))
    t = np.broadcast_to(np.asarray(t, float), (len(P),))
    rows = []
    for i in range(len(P)):
        s = strap_section(w[i], t[i], m)
        rows.append(P[i] + s[:, :1] * B[i] + s[:, 1:] * N[i])
    return (*grid(rows), mat)


def handle_grip(r=1.62, half=6.3):
    """A band's or cable's handle, along X: a foam grip on a core that shows at its ends."""
    p = [(-half - 0.55, 0.5), (-half - 0.5, r * 0.98), (-half - 0.2, r * 1.12), (-half + 0.35, r * 1.12), (-half + 0.6, r)]
    p = p + [(-x, k) for x, k in p[::-1]]
    return [lathe(p, mat='foam', m=28)]


def sling(a, b, k, mat='strap', w=2.2, t=0.28):
    """A webbing strap from one end of a handle round a ring at k to the other end."""
    a, b, k = (np.asarray(v, float) for v in (a, b, k))
    d = unit(k - (a + b) / 2)
    side = unit(np.cross(d, b - a))
    q = unit(b - a)
    path = np.array([a - d * 0.2, a + d * 0.9, k - d * 1.3 - q * 0.75, k - q * 0.45, k + d * 0.35, k + q * 0.45, k - d * 1.3 + q * 0.75, b + d * 0.9, b - d * 0.2])
    from scipy.interpolate import PchipInterpolator
    s = np.r_[0, np.cumsum(np.maximum(1e-4, np.linalg.norm(np.diff(path, axis=0), axis=1)))]
    X = PchipInterpolator(s, path)(np.linspace(0, s[-1], 40))
    T = np.gradient(X, axis=0)
    N = np.cross(T, side)
    return ribbon(X, N, w, t, mat)


def knot(at, way, r, mat='strap'):
    """Where a tube is clamped to its ring: a short sleeve and the ring itself."""
    way = unit(way)
    return [lathe([(0.2, r * 1.0), (0.3, r * 1.75), (2.6, r * 1.75), (2.8, r * 1.0)], np.asarray(at) + way * 0.9, way, 'rubber', 18),
            torus(np.asarray(at) + way * 0.2, np.cross(way, Y if abs(way[1]) < 0.9 else Z), 1.05, 0.28, 'steel', 22, 8)]


def towel(P, w=4.6, t=2.4, mat='towel', fold=0.0):
    """A hand towel rolled lengthwise: a soft, slightly flat roll with the fold of its edge along it."""
    P = np.asarray(P, float)
    n = len(P)
    m = 26
    a = np.linspace(0, 2 * math.pi, m, endpoint=False)
    w = np.broadcast_to(np.asarray(w, float), (n,))
    t = np.broadcast_to(np.asarray(t, float), (n,))
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    sec = np.zeros((n, m, 2))
    for i in range(n):
        # Two long folds where the layers meet, turning slowly along it as a rolled towel's do.
        k = 1 - 0.10 * np.exp(-((np.angle(np.exp(1j * (a - 0.9 - s[i] * 0.035)))) / 0.20) ** 2) - 0.08 * np.exp(-((np.angle(np.exp(1j * (a - 3.9 - s[i] * 0.035)))) / 0.22) ** 2)
        k = k * (1 + 0.012 * np.sin(s[i] * 0.9 + 2 * a))
        sec[i] = np.c_[np.cos(a) * w[i] / 2 * k, np.sin(a) * t[i] / 2 * k]
    rows = sweep(P, sec)
    return (*grid(rows), mat)


def rope(P, r=1.25, mat='rope', m=20, lay=5.5):
    """A three-strand rope: the strands show as ridges that wind along it."""
    P = np.asarray(P, float)
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    a = np.linspace(0, 2 * math.pi, m, endpoint=False)
    sec = np.zeros((len(P), m, 2))
    for i in range(len(P)):
        k = r * (0.90 + 0.13 * np.abs(np.cos(1.5 * (a - 2 * math.pi * s[i] / (3 * lay)))))
        sec[i] = np.c_[np.cos(a) * k, np.sin(a) * k]
    return (*grid(sweep(P, sec)), mat)


def pulley(c, axis, r=4.6):
    """A grooved wheel, its axle along `axis`."""
    g = [(-1.15, 1.2), (-1.15, r - 0.25), (-0.95, r), (-0.6, r), (-0.3, r - 0.65), (0.3, r - 0.65), (0.6, r), (0.95, r), (1.15, r - 0.25), (1.15, 1.2)]
    return [lathe(g, c, axis, 'rubber', 40), lathe([(-1.6, 1.3), (1.6, 1.3), (1.9, 1.0)], c, axis, 'steel', 24)]


def cable(a, b, r=0.32, n=6):
    return tube(along([a, b], n), r, 'cable', 10)
