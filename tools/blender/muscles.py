"""Where each of the app's muscles (figure3d.js MUSCLES) is on the character, in its real shape.

Limb muscles are bellies: a line from origin to insertion just under the skin, with a radius along it.
Trunk muscles are sheets: an outline seen from the front, the back or the side, on the skin that faces
that way. Coordinates are the base mesh's own (centimetres, his left side; x outward, y back, z up),
so they sit on the anatomy that's modelled there.
"""
import numpy as np

# name: [(points, radii)], the radius being how far from the line the skin over the belly still is
BELLIES = {
    'biceps': [([(19.6, -3.0, 129.5), (22.2, -3.0, 124.0), (24.8, -2.9, 118.0), (27.0, -2.7, 113.4), (28.6, -2.6, 110.6)], [1.3, 3.0, 3.35, 2.5, 1.2])],
    'triceps': [([(19.8, 5.2, 131.0), (23.0, 5.0, 124.5), (26.0, 4.3, 117.5), (28.6, 3.8, 111.8)], [1.6, 3.1, 3.0, 1.5]),
                ([(22.8, 3.2, 129.0), (25.4, 2.6, 122.5), (27.4, 2.8, 116.5)], [1.4, 2.8, 1.7])],
    'forearms': [([(29.6, -1.6, 112.0), (32.0, -1.8, 106.0), (34.2, -2.6, 99.5), (36.3, -4.6, 92.5)], [1.5, 3.1, 2.9, 1.5]),
                 ([(27.8, -0.8, 108.5), (30.0, -2.8, 103.0), (32.8, -4.6, 97.0), (35.6, -6.0, 91.5)], [1.4, 2.9, 2.5, 1.4])],
    'frontDelts': [([(15.2, -2.8, 138.0), (19.0, -3.4, 134.4), (22.4, -2.6, 129.6), (24.6, -1.0, 124.8)], [1.5, 2.9, 2.6, 1.1])],
    'sideDelts': [([(18.2, 1.0, 140.0), (22.4, 1.0, 135.0), (24.4, 0.8, 130.0), (25.6, 0.6, 124.6)], [1.6, 3.2, 3.0, 1.1])],
    'rearDelts': [([(14.6, 6.4, 137.5), (18.8, 6.0, 134.2), (22.4, 4.4, 129.6), (24.8, 2.4, 124.8)], [1.5, 3.0, 2.7, 1.1])],
    'quads': [([(9.6, -7.4, 85.0), (10.4, -8.4, 76.0), (11.5, -7.8, 66.5), (12.6, -5.8, 56.0)], [1.8, 3.9, 3.8, 1.6]),
              ([(14.4, -3.2, 82.0), (15.8, -3.9, 73.0), (16.3, -3.8, 64.0), (15.9, -3.0, 54.5)], [1.8, 4.1, 3.8, 1.6]),
              ([(8.9, -5.8, 67.0), (9.7, -5.5, 60.0), (10.5, -4.2, 54.0), (11.3, -3.2, 50.5)], [1.3, 2.9, 3.0, 1.4])],
    'hamstrings': [([(9.2, 7.0, 76.5), (11.4, 8.0, 67.0), (14.2, 7.4, 57.0), (16.2, 5.6, 47.5)], [1.8, 3.7, 3.5, 1.5]),
                   ([(6.4, 6.0, 75.0), (8.2, 7.6, 66.0), (9.9, 7.2, 56.0), (10.9, 5.2, 47.0)], [1.8, 3.6, 3.3, 1.4])],
    'calves': [([(12.2, 7.0, 43.5), (12.6, 8.6, 37.5), (13.8, 8.6, 31.0), (15.6, 7.0, 24.5)], [1.5, 3.5, 3.5, 1.5]),
               ([(16.6, 6.6, 43.5), (18.0, 7.6, 38.0), (18.2, 7.4, 32.5), (17.4, 7.0, 26.0)], [1.5, 3.2, 3.1, 1.4])],
}
# name: [(facing, outline, soft edge, fibres)]: outline in (x, z); facing is the way that skin looks;
# fibres: ('fan', x, z) spread from a point, or ('line', dx, dz) along a direction
F, B = (0.15, -1, 0.1), (0.1, 1, 0.1)
SHEETS = {
    'chest': [(F, [(0.9, 134.0), (3.5, 136.0), (9.5, 136.2), (14.5, 134.2), (18.0, 130.6), (17.8, 127.4), (15.6, 122.6), (12.6, 119.2), (8.4, 117.7), (4.2, 118.3), (1.1, 121.0)], 0.9, ('fan', 20.5, 128.0))],
    'abs': [(F, [(0.55, 117.0), (4.6, 116.6), (6.3, 115.4), (6.3, 112.9), (0.55, 112.5)], 0.5, ('line', 0, 1)), (F, [(0.55, 111.5), (6.3, 111.9), (6.4, 107.3), (0.55, 106.9)], 0.5, ('line', 0, 1)),
            (F, [(0.55, 105.9), (6.4, 106.3), (6.2, 101.9), (0.55, 101.5)], 0.5, ('line', 0, 1)), (F, [(0.55, 99.9), (6.0, 100.7), (5.2, 92.0), (3.2, 83.5), (0.55, 82.0)], 0.6, ('line', 0, 1))],
    'obliques': [((0.75, -0.65, 0), [(7.4, 115.0), (11.0, 114.0), (14.4, 109.0), (15.0, 101.0), (14.8, 95.5), (10.0, 91.0), (7.0, 94.5), (7.2, 104.0)], 1.0, ('line', 0.7, 0.7))],
    'upperBack': [(B, [(0.3, 149.5), (2.8, 148.0), (5.0, 144.4), (10.0, 141.6), (15.5, 139.6), (16.0, 138.0), (11.5, 135.5), (8.2, 130.5), (5.2, 123.0), (2.0, 114.5), (0.3, 111.5)], 0.8, ('fan', 15.5, 138.5))],
    'lats': [((0.35, 1, 0), [(1.3, 113.0), (3.6, 117.5), (6.6, 124.0), (9.2, 128.0), (14.5, 130.0), (18.0, 128.0), (17.2, 121.0), (14.8, 112.0), (10.5, 103.0), (5.0, 97.5), (1.3, 96.0)], 0.9, ('fan', 20.0, 133.0))],
    'lowerBack': [(B, [(0.45, 113.0), (3.4, 112.0), (4.8, 105.0), (4.7, 97.5), (3.0, 92.5), (0.45, 90.5)], 0.7, ('line', 0, 1))],
    'glutes': [((0.25, 1, 0), [(0.7, 90.5), (3.6, 94.8), (9.0, 97.0), (14.0, 94.6), (17.0, 88.5), (16.6, 82.0), (13.0, 77.0), (7.0, 75.3), (2.0, 76.6), (0.7, 81.0)], 1.0, ('line', 0.75, -0.65))],
    'hipFlexors': [(F, [(4.4, 91.5), (8.5, 94.0), (12.8, 92.5), (14.0, 88.0), (11.8, 81.5), (8.5, 76.5), (6.2, 79.0), (4.6, 85.0)], 1.1, ('line', -0.35, 0.95))],
}
NAMES = list(SHEETS) + list(BELLIES)
CORE = {'chest', 'abs', 'obliques', 'upperBack', 'lats', 'lowerBack', 'glutes', 'hipFlexors'}


def _belly(P, pts, rad):
    pts, rad = np.array(pts, float), np.array(rad, float)
    d = np.full(len(P), np.inf)
    fib, along = np.zeros(len(P)), np.zeros(len(P))
    L = 0.0
    ax = pts[-1] - pts[0]
    ax /= np.linalg.norm(ax)
    u = np.cross(ax, [0, 1, 0])
    u /= np.linalg.norm(u)
    w = np.cross(ax, u)
    for a, b, ra, rb in zip(pts[:-1], pts[1:], rad[:-1], rad[1:]):
        ab = b - a
        n = np.linalg.norm(ab)
        t = np.clip(((P - a) @ ab) / (n * n), 0, 1)
        q = P - (a + t[:, None] * ab)
        r = ra + (rb - ra) * t
        k = np.linalg.norm(q, axis=1) / r
        m = k < d
        d[m] = k[m]
        fib[m] = (np.arctan2(q[m] @ u, q[m] @ w) * 3.4)
        along[m] = L + t[m] * n
        L += n
    # Brightest over the middle of the belly, easing off all round it and to nothing at its tendons.
    top = min(1.0, np.partition(d, 8)[8])
    s = np.clip((1.42 - d) / (1.42 - top), 0, 1)
    t = along / L
    ends = np.clip(t / 0.34, 0, 1) * np.clip((1 - t) / 0.34, 0, 1)
    return s ** 1.6 * (0.25 + 0.75 * ends * (2 - ends)), fib * 1.5, along * 0.16


def _sheet(P, N, facing, poly, soft, fib):
    poly = np.array(poly, float)
    x, z = P[:, 0], P[:, 2]
    inside = np.zeros(len(P), bool)
    d = np.full(len(P), np.inf)
    for (ax, az), (bx, bz) in zip(poly, np.roll(poly, -1, 0)):
        cross = ((az > z) != (bz > z)) & (x < (bx - ax) * (z - az) / ((bz - az) or 1e-9) + ax)
        inside ^= cross
        e = np.array([bx - ax, bz - az])
        t = np.clip(((x - ax) * e[0] + (z - az) * e[1]) / (e @ e), 0, 1)
        d = np.minimum(d, np.hypot(x - ax - t * e[0], z - az - t * e[1]))
    sd = np.where(inside, d, -d)
    # From nothing at the outline to full well inside it: as deep as the sheet allows.
    deep = min(soft * 3.4, max(np.percentile(sd[inside], 92), 0.5)) if inside.any() else soft
    s = np.clip((sd + 0.25 * soft) / (deep + 0.25 * soft), 0, 1)
    f = np.array(facing, float)
    g = np.clip((N @ (f / np.linalg.norm(f)) - 0.02) / 0.25, 0, 1)
    if fib[0] == 'fan':
        dx, dz = x - fib[1], z - fib[2]
        fc, al = np.degrees(np.arctan2(dz, dx)) * 0.26, np.hypot(dx, dz) * 0.16
    else:
        k = np.hypot(fib[1], fib[2])
        fc, al = (x * fib[2] - z * fib[1]) / k * 1.7, (x * fib[1] + z * fib[2]) / k * 0.16
    return s * s * (3 - 2 * s) * g, fc, al


def masks(P, N, which):
    """For the working muscles: glow (0..1), fibre and along coordinates at every point.
    which: {muscle: 'both' | 'L' | 'R'}; P: raw points (cm), N: normals."""
    glow, fib, along = np.zeros(len(P)), np.zeros(len(P)), np.zeros(len(P))
    for name, sides in which.items():
        for s in ('L', 'R'):
            if sides not in ('both', s):
                continue
            k = np.array([1, 1, 1]) if s == 'L' else np.array([-1, 1, 1])
            Q, M = P * k, N * k
            parts = [_belly(Q, *b) for b in BELLIES.get(name, [])] + [_sheet(Q, M, *b) for b in SHEETS.get(name, [])]
            side = np.clip((Q[:, 0] + 0.2) / 0.4, 0, 1)
            for g, f, a in parts:
                g = g * side
                m = g > glow
                glow[m], fib[m], along[m] = g[m], f[m] + (40 if s == 'R' else 0), a[m]
    return glow, fib, along


def working(d):
    """Which muscles glow on which side, as the app lights them (figure3d.js setGlow): one-sided
    moves light the working limb's muscles on its side; the trunk's muscles light on both."""
    side = {'N': 'R' if d['nRight'] else 'L', 'F': 'L' if d['nRight'] else 'R'}[d['work']]
    # The forearms grip in every pull and curl: they light only where they're what the move is for.
    return {m: 'both' if not d['uni'] or m in CORE or m in (d.get('bilateral') or []) else side for m in d['muscles'] if m in NAMES and not (m == 'forearms' and d['muscles'][0] != m)}
