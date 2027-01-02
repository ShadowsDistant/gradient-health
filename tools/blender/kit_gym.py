"""The big kit, as parts (kit_parts.py) at the sizes the app's figure uses (pose.js gymGeom, figure3d.js
Props): boxes, benches, bars, racks, the Smith machine, cable towers and doors. Everything stands where
the motion's own numbers put it, so a back lands on its pad and a foot on its step.
"""
import math

import numpy as np

from kit_parts import X, Y, Z, beam, bolt, box, fillet, lathe, moved, pad, pipe, rod, torus

D = math.radians
TURN = np.diag([-1.0, 1.0, -1.0])  # half a turn on the floor


def turn_z(deg):
    c, s = math.cos(D(deg)), math.sin(D(deg))
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1.0]])


def turn_y(deg):
    c, s = math.cos(D(deg)), math.sin(D(deg))
    return np.array([[c, 0, s], [0, 1.0, 0], [-s, 0, c]])


def foot(x, z0, z1, w=6, h=5, floor=0.0, mat='frame'):
    """A cross tube on the floor with rubber ends."""
    a, b = min(z0, z1), max(z0, z1)
    return [box((w, h, b - a), 1.0, (x, floor + h / 2 + 0.4, (a + b) / 2), mat=mat),
            box((w + 0.7, h + 0.8, 4.0), 0.9, (x, floor + h / 2 + 0.4, a + 1.6), mat='rubber'),
            box((w + 0.7, h + 0.8, 4.0), 0.9, (x, floor + h / 2 + 0.4, b - 1.6), mat='rubber')]


# ------------------------------------------------------------------------------------ boxes
def couch(x, w, h, d=58, legs=10.0, floor=0.0):
    """The edge of a couch: a firm seat on a plain base and short wooden legs."""
    P = []
    cx, top = x + w / 2, h
    P.append(box((w - 1.6, h - legs - 15.0, d - 1.6), 1.6, (cx, (legs + h - 15.5) / 2, 0), mat='fabric'))
    P += pad((w, 16.0, d), (cx, top - 8.0, 0), mat='fabric', crown=0.0, r=3.4)
    for sx in (1, -1):
        for sz in (1, -1):
            lx, lz = cx + sx * (w / 2 - 7), sz * (d / 2 - 7)
            P.append(lathe([(0, 1.5), (0.3, 1.7), (legs - floor + 0.5, 2.5)], (lx, floor, lz), Y, 'wood', 20))
    return P


def plyo(x, w, h, d=52, floor=0.0):
    """A wooden step-up box with a hand hole in its near and far sides."""
    cx = x + w / 2
    P = [box((w, h - floor, d), 1.1, (cx, (h + floor) / 2, 0), mat='ply')]
    for s in (1, -1):
        P.append(box((12.5, 4.2, 0.5), 2.05, (cx, h - 11, s * (d / 2 + 0.02)), mat='hole'))
    P.append(box((w - 3.0, 0.35, d - 3.0), 0.15, (cx, h - 0.1, 0), mat='grip'))
    return P


def step(x, w, h, d=56, floor=0.0):
    """A low calf block: wood with a ribbed rubber top."""
    cx = x + w / 2
    P = [box((w, h - 1.4, d), 1.0, (cx, (h - 1.4) / 2, 0), mat='ply'), box((w, 1.6, d), 0.7, (cx, h - 0.8, 0), mat='rubber')]
    for k in np.linspace(-w / 2 + 3.5, w / 2 - 3.5, 7):
        P.append(box((1.1, 0.5, d - 5), 0.22, (cx + k, h - 0.12, 0), mat='rubber'))
    return P


# ------------------------------------------------------------------------------------ benches
PAD_T, PAD_W = 7.5, 29.0


def bench_flat(x, w, h, floor=0.0, posts=None):
    """A flat bench: its pad from x to x + w, its top at h. posts (x, z): its front stands on two round
    legs there, for hands to hold."""
    P = pad((w, PAD_T, PAD_W), (x + w / 2, h - PAD_T / 2, 0))
    under = h - PAD_T
    P.append(box((w - 16, 6.0, 6.0), 0.9, (x + w / 2, under - 3.0, 0), mat='frame'))
    for s, fx in ((1, x + 15), (-1, x + w - 15)):
        if posts and s < 0:
            px, pz = posts
            P.append(box((6, 5, 2 * pz + 5), 0.9, (px, under - 2.6, 0), mat='frame'))
            for q in (1, -1):
                P.append(rod((px, floor + 4, q * pz), (px, under - 2, q * pz), 2.3, 'frame'))
            P += foot(px, -pz - 7, pz + 7, floor=floor)
            continue
        P.append(beam((fx, under - 4.5, 0), (fx - s * 4.5, floor + 3, 0), 6.0, 6.0))
        P += foot(fx - s * 5, -22, 22, floor=floor)
        P.append(box((9, 0.9, 9), 0.3, (fx, under - 0.5, 0), mat='frame'))
    return P


def bench_end(x, w, h, length=112, floor=0.0):
    """The same bench from its end: it runs across the picture, x to x + w its width."""
    cx = x + w / 2
    P = bench_flat(-length / 2, length, h, floor)
    return [moved(moved(p, np.diag([1, 1, w / PAD_W])), turn_y(90), (cx, 0, 0)) for p in P]


def bench_up(p, lift=0.0, seat_lift=0.0, floor=0.0, gap=2.0):
    """An adjustable bench: seat, a back pad raised `incline` degrees from its hinge, and the strut that
    holds it. lift: the back pad this much further out along its own normal, cm; gap: how far up from the
    hinge the pad starts."""
    h, inc, back, seat, w = p['h'], p['incline'], p.get('back', -1), p.get('seat', 36), p['w']
    x0, x1 = p['x'], p['x'] + w
    hx = x1 - seat if back < 0 else x0 + seat
    sd = -back
    P = []
    L = w - seat
    db = np.array([back * math.cos(D(inc)), math.sin(D(inc)), 0])
    nb = np.array([-back * math.sin(D(inc)), math.cos(D(inc)), 0])
    top = h + seat_lift
    hinge = np.array([hx, h, 0.0]) + nb * lift
    under = top - PAD_T
    # Seat and back.
    free = 1.5 if back < 0 else 7.0  # (chest down on it, his thighs pass between the seat and the back)
    P += pad((seat - free, PAD_T, PAD_W), (hx + sd * (free + (seat - free) / 2), top - PAD_T / 2, 0))
    R = np.stack([db, nb, np.cross(db, nb)], 1)
    P += pad((L - gap, PAD_T, PAD_W), hinge + db * (gap + (L - gap) / 2) - nb * PAD_T / 2, R)
    # A spine on two feet, a post under the seat, the back's own rail and its strut.
    tail = hx + back * max(26.0, L * math.cos(D(inc)) * 0.72 + 8)
    nose = hx + sd * (seat - (9 if back < 0 else 23))  # (chest down on it, his feet are back there)
    P.append(box((abs(tail - nose), 6.5, 6.5), 0.9, ((tail + nose) / 2, floor + 9.5, 0), mat='frame'))
    P += foot(tail, -26, 26, floor=floor) + foot(nose, *((-17, 17) if back < 0 else (-7, 7)), floor=floor)
    for fx in (tail, nose):
        P.append(box((6.5, 6, 6.5), 0.8, (fx, floor + 7.5, 0), mat='frame'))
    P.append(beam((hx + sd * 8, floor + 10, 0), (hx + sd * 8, under - 1, 0), 7.0, 7.0))
    P.append(box((seat - 12, 4.5, 6), 0.8, (hx + sd * (seat / 2), under - 2.2, 0), mat='frame'))
    rail = -nb * (PAD_T + 2.3)
    P.append(beam(hinge + db * 6 + rail, hinge + db * (L - 12) + rail, 4.6, 7.0, side=Z))
    P.append(beam(hinge + db * 8 + rail, (hx + sd * 8, under - 4, 0), 4.6, 6.0))
    a = hinge + db * (L * 0.52) + rail - nb * 1.5
    b = np.array([hx + back * max(15.0, L * math.cos(D(inc)) * 0.52), floor + 12, 0])
    for s in (1, -1):
        P.append(beam(a + Z * s * 4.4, b + Z * s * 4.4, 4.2, 1.2, r=0.5))
        P.append(bolt(a + Z * s * 5.0, Z * s, 1.3))
        P.append(bolt(b + Z * s * 5.0, Z * s, 1.3))
    return P


# ------------------------------------------------------------------------------------ racks and bars
def hook(x, y, z, face):
    """A J-hook on an upright, its cup under a bar at (x, y): steel, lined with rubber."""
    P = [box((10.5, 1.3, 5.2), 0.5, (x - face * 0.6, y - 2.5, z), mat='frame')]
    P.append(box((1.3, 5.2, 5.2), 0.5, (x + face * 4.2, y - 0.4, z), mat='frame'))
    P.append(box((8.0, 0.5, 4.4), 0.2, (x - face * 0.4, y - 1.68, z), mat='rubber'))
    P.append(box((1.4, 12, 6.8), 0.5, (x - face * 5.4, y - 5.5, z), mat='frame'))
    return P


def holes(x, z, y0, y1, face):
    """The holes up a rack's upright, as dark dots on its face."""
    return [lathe([(-0.2, 1.15), (0.06, 1.15)], (x, y, z), (face, 0, 0), 'hole', 14) for y in np.arange(y0, y1, 10)]


def stands(x, h, top, face, half=62, floor=0.0, tie=True):
    """Two uprights with hooks that hold a bar at height h, joined along the floor behind them. face:
    which way (x) the hooks open. The bar hangs at x."""
    P = []
    ux = x - face * 9.4
    for s in (1, -1):
        z = s * half
        P.append(box((6.5, top - 4, 6.5), 0.8, (ux, (top + 4) / 2, z), mat='frame'))
        P.append(box((7.0, 1.2, 7.0), 0.5, (ux, top + 0.4, z), mat='rubber'))
        P += holes(ux + face * 3.26, z, 36, top - 6, face)
        P += hook(x, h, z, face)
        P.append(box((56, 5.5, 6.5), 1.0, (ux + face * 6, floor + 3.2, z), mat='frame'))
        for e in (1, -1):
            P.append(box((4, 6.3, 7.2), 0.9, (ux + face * 6 + e * 26.5, floor + 3.2, z), mat='rubber'))
        P.append(beam((ux - face * 0, 26, z), (ux - face * 17, floor + 5, z), 4.5, 4.5))
    if tie:
        P.append(beam((ux - face * 15, floor + 3.4, -half), (ux - face * 15, floor + 3.4, half), 5.5, 5.5))
    return P


def pullup(x, y, r=1.6, half=72, floor=0.0):
    """A pull-up bar on a plain frame: an upright and a foot at each end."""
    P = [rod((x, y, -half), (x, y, half), r, 'steel')]
    for s in (1, -1):
        z = s * half
        P.append(box((7, y + 6 - 4, 7), 0.9, (x, (y + 6 + 4) / 2, z), mat='frame'))
        P.append(box((7.4, 1.2, 7.4), 0.5, (x, y + 6.4, z), mat='rubber'))
        P.append(lathe([(0, 3.1), (0.9, 3.1), (1.2, 2.6)], (x, y, z - s * 3.3), (0, 0, -s), 'frame', 28))
        P.append(box((74, 6, 7), 1.1, (x, floor + 3.4, z), mat='frame'))
        for e in (1, -1):
            P.append(box((4.5, 6.8, 7.7), 1.0, (x + e * 35.5, floor + 3.4, z), mat='rubber'))
            P.append(beam((x + e * 1.5, 34, z), (x + e * 24, floor + 6, z), 4.5, 4.5))
    return P


def smith(x, h, top, half=62, floor=0.0, ahead=False):
    """A Smith machine cut down to its two guide rods, their frame and the catches. The frame is behind
    him, or ahead of him with nothing across the floor, where his step is."""
    P = []
    bx = x - 9.0
    for s in (1, -1):
        z = s * half
        P.append(rod((x, floor + 5, z), (x, top - 3, z), 1.5, 'steel'))
        P.append(box((7, top - 3, 6), 0.9, (bx - 3, (top + 3) / 2, z), mat='frame'))
        P.append(box((20, 6, 6), 0.9, (x - 4.5, top - 3.0, z), mat='frame'))
        P.append(box((64, 6, 6), 1.0, (x - 2, floor + 3.4, z), mat='frame'))
        for e in (1, -1):
            P.append(box((4.5, 6.8, 6.7), 1.0, (x - 2 + e * 30.5, floor + 3.4, z), mat='rubber'))
        for y in np.arange(40, top - 14, 12):
            P.append(rod((bx + 0.3, y, z), (bx + 4.4, y, z), 0.9, 'steel', m=14))
    P.append(beam((bx - 3, top - 3, -half), (bx - 3, top - 3, half), 6, 6))
    if ahead:
        return [moved(p, TURN, (2 * x, 0, 0)) for p in P]
    P.append(beam((bx - 3, floor + 3.4, -half), (bx - 3, floor + 3.4, half), 6, 6))
    return P


def smith_ride(half=62):
    """What rides the guide rods with the bar: a bushing and a catch at each side."""
    P = []
    for s in (1, -1):
        P.append(rod((0, -5, s * half), (0, 5, s * half), 2.7, 'frame'))
        P.append(rod((-1, 0, s * (half - 3.4)), (-1, 0, s * (half + 3.4)), 3.3, 'frame'))
        P.append(box((9, 1.8, 2.2), 0.6, (-4.5, 1.2, s * (half - 3.6)), mat='frame'))
    return P


def dips(x, h, half=27, length=58, r=2.0, floor=0.0):
    """Parallel bars along x at height h, a frame at each end of them behind and ahead of him."""
    P = []
    a, b = x - length / 2, x + length / 2
    for s in (1, -1):
        z = s * half
        P.append(pipe(fillet([(a, floor + 5, z), (a, h, z), (b + 4, h, z)], 8), r, 'frame', 22))
        P.append(lathe([(0, r), (0, r + 0.3), (0.3, r + 0.42), (29.7, r + 0.42), (30, r + 0.3), (30, r)], (x - 15, h, z), X, 'foam', 28))
        P.append(lathe([(-0.2, r + 0.2), (1.2, r + 0.2), (1.5, r)], (b + 3.2, h, z), X, 'rubber', 24))
        P.append(box((length + 34, 6, 6.5), 1.0, (x, floor + 3.4, z), mat='frame'))
        for e in (1, -1):
            P.append(box((4.5, 6.8, 7.2), 1.0, (x + e * (length / 2 + 15), floor + 3.4, z), mat='rubber'))
        P.append(beam((a, 44, z), (a + 26, floor + 6, z), 4.2, 4.2))
    P.append(beam((a, 62, -half), (a, 62, half), 5, 5))
    P.append(beam((a, floor + 3.4, -half), (a, floor + 3.4, half), 6, 6))
    return P


# ------------------------------------------------------------------------------------ plates and bars
def plate(z, r, t, out, mat='rubber'):
    """A weight plate centred at z on a bar along z, its face toward `out` (+1, -1)."""
    a = t / 2
    prof = [(-a + 0.2, 2.6), (-a, 2.8), (-a, r - 1.0), (-a + 0.35, r - 0.35), (-a + 1.0, r), (a - 1.0, r), (a - 0.35, r - 0.35), (a, r - 1.0),
            (a, r - 3.0), (a - 0.55, r - 3.5), (a - 0.75, r * 0.50), (a - 0.1, r * 0.44), (a - 0.05, 5.6)]
    P = [lathe(prof, (0, 0, z), (0, 0, out), mat, 72)]
    P.append(lathe([(-a - 0.15, 2.7), (-a - 0.15, 5.0), (a + 0.05, 5.5), (a + 0.25, 5.3), (a + 0.25, 2.7)], (0, 0, z), (0, 0, out), 'steel', 48))
    return P


PLATES = {22.5: 5.6, 20: 5.0, 17: 4.4, 14: 3.4, 12: 3.0}


def barbell(r, pad_half=0.0):
    """A straight bar along z, its middle at the origin: knurled shaft, steel sleeves, a plate and a
    clamp each side. pad_half: half the length of a foam pad round its middle."""
    P = []
    for s in (1, -1):
        out = (0, 0, s)
        P.append(lathe([(0, 1.35), (57.5, 1.35), (57.5, 1.4), (65, 1.4)], (0, 0, 0), out, 'steel', 28))
        P.append(lathe([(13, 1.36), (13.1, 1.44), (43, 1.44), (43.1, 1.36)], (0, 0, 0), out, 'knurl', 28))
        P.append(lathe([(45, 1.36), (45.1, 1.44), (57.4, 1.44), (57.5, 1.36)], (0, 0, 0), out, 'knurl', 28))
        P.append(lathe([(65.2, 1.4), (65.2, 3.4), (65.5, 3.7), (67.2, 3.7), (67.5, 3.4), (67.6, 2.6), (68, 2.5), (108.6, 2.5), (109, 2.2), (109, 0.9), (108.6, 0.8)], (0, 0, 0), out, 'steel', 36))
        t = PLATES[min(PLATES, key=lambda k: abs(k - r))]
        z = 67.7 + t / 2
        P += [p for p in plate(s * z, r, t, s)]
        P.append(lathe([(0, 2.6), (0, 3.7), (0.4, 4.1), (3.2, 4.1), (3.6, 3.7), (3.6, 2.6)], (0, 0, s * (67.7 + t + 0.35)), out, 'rubber', 32))
        P.append(box((1.5, 4.6, 2.2), 0.6, (0, 4.8, s * (67.7 + t + 2.1)), mat='rubber'))
    if pad_half:
        P.append(lathe([(-pad_half, 1.6), (-pad_half, 3.6), (-pad_half + 0.6, 4.2), (pad_half - 0.6, 4.2), (pad_half, 3.6), (pad_half, 1.6)], (0, 0, 0), Z, 'foam', 32))
    return P


EZ_RISE = 12.5  # degrees: how far an EZ bar's grips lean from its own line


def ez_curve(at, half):
    """The EZ bar's line along z, bent in y: the grips, `at` from the middle, climb outward."""
    k = math.tan(D(EZ_RISE))
    a, b = at - 6.2, at + 6.2
    lo, hi = -6.2 * k, 6.2 * k
    q = max(1.5, a - (0 - lo) / math.tan(D(24)))
    side = [(q, 0.35), (a, lo), (b, hi), (b + 6.0, 0.35), (half, 0.35)]
    pts = [(0, h, -z) for z, h in side[::-1]] + [(0, h, z) for z, h in side]
    return fillet(pts, 3.2, 6)


def ez_bar(r, at):
    """A curl bar with a plate each side (r: their size; 0 for a cable attachment, with its eye)."""
    if not r:
        P = [pipe(ez_curve(at, 27), 1.4, 'knurl', 22)]
        for s in (1, -1):
            P.append(lathe([(0, 1.45), (0.1, 1.9), (1.6, 1.9), (2.0, 1.5)], (0, 0.35, s * 26.2), (0, 0, s), 'rubber', 24))
        P.append(rod((0, 0.35, -2.4), (0, 0.35, 2.4), 2.1, 'steel'))
        return P
    P = [pipe(ez_curve(at, 46), 1.4, 'knurl', 22)]
    for s in (1, -1):
        out, c = (0, 0, s), (0, 0.35, 0)
        t = PLATES[r]
        P.append(lathe([(45, 1.4), (45, 3.0), (45.3, 3.3), (46.5, 3.3), (46.8, 3.0), (46.8, 2.5), (65, 2.5), (65.3, 2.2), (65.3, 0.8)], c, out, 'steel', 32))
        P += [moved(p, None, c) for p in plate(s * (47 + t / 2), r, t, s)]
        P.append(moved(lathe([(0, 2.6), (0, 3.7), (0.4, 4.1), (3.0, 4.1), (3.4, 3.7), (3.4, 2.6)], (0, 0, s * (47 + t + 0.3)), out, 'rubber', 32), None, c))
    return P


def lat_curve(half=60, bend=23.0, drop=15.0):
    """A pulldown bar's line along z: level between the hands, its ends sloping down."""
    k = math.tan(D(drop))
    return fillet([(0, -(half - bend) * k, -half), (0, 0, -bend), (0, 0, 0), (0, 0, bend), (0, -(half - bend) * k, half)], [9, 1, 9], 9)


def lat_bar():
    c = lat_curve()
    P = [pipe(c, 1.32, 'steel', 22)]
    from kit_soft import along
    for s in (1, -1):
        k = np.argsort(c[:, 2] * s)
        q = c[k]
        m = (q[:, 2] * s > 25) & (q[:, 2] * s < 60.1)
        g = along(np.concatenate([[np.array([0, np.interp(26, q[:, 2] * s, q[:, 1]), 26 * s])], q[m & (q[:, 2] * s > 26.5)]]), 12)
        P.append(pipe(g, 1.46, 'foam', 22))
    P.append(rod((0, 0, -3.2), (0, 0, 3.2), 1.9, 'steel'))
    P.append(box((1.0, 3.4, 2.6), 0.4, (0, 2.6, 0), mat='steel'))
    return P


def vbar(half=5.4):
    """A close row handle, its grips upright at z = +-half, its eye ahead along +x."""
    P = []
    for s in (1, -1):
        z = s * half
        P.append(rod((0, -6.4, z), (0, 6.4, z), 1.55, 'foam', edge=0.4))
        for e in (1, -1):
            P.append(pipe(fillet([(0, e * 6.6, z), (4.6, e * 6.6, z), (10.0, e * 1.2, s * 1.0)], 2.2), 0.62, 'steel', 14))
            P.append(rod((0, e * 6.1, z), (0, e * 7.2, z), 1.25, 'steel'))
    P.append(rod((10.4, -2.6, 0), (10.4, 2.6, 0), 1.5, 'steel'))
    P.append(torus((12.6, 0, 0), Z, 1.2, 0.34, 'steel', 24, 8))
    return P


def ball(r):
    """A medicine ball: panels with a shallow seam between them."""
    from kit_parts import grid
    n, m = 56, 84
    rows = []
    for t in np.linspace(0, math.pi, n):
        ph = np.linspace(0, 2 * math.pi, m, endpoint=False)
        v = np.stack([np.sin(t) * np.cos(ph), np.full(m, np.cos(t)), np.sin(t) * np.sin(ph)], 1)
        # Three great circles make eight panels; each seam dips.
        k = np.min(np.abs(v), 1)
        rows.append(v * (r - 0.34 * np.exp(-(k * r / 0.34) ** 2))[:, None])
    return [(*grid(rows), 'ball')]


# ------------------------------------------------------------------------------------ cable towers
def tower(x, y, face, top, floor=0.0, z=0.0, arm=0.0):
    """A cable column cut down to what the move needs: an upright behind its pulley (centred at x, y;
    the cable leaves toward `face`), the carriage it rides on and a short stack of plates. arm: how much
    further than usual the pulley reaches out from it."""
    from kit_soft import pulley
    P = []
    cx = x - face * (15.0 + arm)
    P.append(box((8, top - 3, 11), 1.1, (cx, (top + 3) / 2, z), mat='frame'))
    P.append(box((8.8, 1.6, 11.8), 0.7, (cx, top + 0.6, z), mat='rubber'))
    P += holes(cx + face * 4.02, z, 24, top - 10, face)
    P.append(box((46, 6, 9), 1.2, (cx - face * 2, floor + 3.4, z), mat='frame'))
    P.append(box((9, 6, 58), 1.2, (cx - face * 14, floor + 3.4, z), mat='frame'))
    for s in (1, -1):
        P.append(box((9.8, 6.8, 4.5), 1.0, (cx - face * 14, floor + 3.4, z + s * 27.5), mat='rubber'))
    P.append(box((4.5, 6.8, 9.8), 1.0, (cx + face * 19.5, floor + 3.4, z), mat='rubber'))
    # The stack, behind the column.
    sx, n = cx - face * 11.5, 13
    for k in range(n):
        P.append(box((9.5, 3.9, 25), 0.55, (sx, 11 + k * 4.25, z), mat='iron'))
    P.append(rod((sx, 9 + n * 4.25, z - 8), (sx, top - 14, z - 8), 0.9, 'steel', m=14))
    P.append(rod((sx, 9 + n * 4.25, z + 8), (sx, top - 14, z + 8), 0.9, 'steel', m=14))
    P.append(box((21, 5, 25), 1.0, (cx - face * 7.5, top - 12, z), mat='frame'))
    # The carriage and the pulley in its fork.
    P.append(box((12, 13, 15), 1.2, (cx + face * 0.6, y, z), mat='shell'))
    P.append(rod((cx, y + 2.5, z + 7), (cx, y + 2.5, z + 10.5), 1.3, 'steel'))
    for s in (1, -1):
        P.append(box((10.5 + arm, 4.2, 0.7), 0.3, (cx + face * (10.5 + arm / 2), y, z + s * 1.95), mat='steel'))
    P += pulley((x, y, z), Z)
    return P


# ------------------------------------------------------------------------------------ doors
def door(x, edge, far, h=200.0, floor=0.0, lever_at=True):
    """A closed door in its frame, its face at x toward him, between z = edge (the side that opens) and
    z = far."""
    P = []
    lo, hi = min(edge, far), max(edge, far)
    w = hi - lo
    c = (lo + hi) / 2
    s = 1 if edge > far else -1
    P.append(box((4.2, h - 1.2, w - 0.6), 0.35, (x + 2.1, (h + 1.2) / 2, c), mat='door'))
    # Two panels pressed into it: a groove round each and its raised middle.
    for y0, y1 in ((14, 88), (100, h - 14)):
        py, ph, pw = (y0 + y1) / 2, y1 - y0, w - 24
        for dy in (1, -1):
            P.append(box((0.5, 1.5, pw), 0.24, (x - 0.02, py + dy * ph / 2, c), mat='groove'))
        for dz in (1, -1):
            P.append(box((0.5, ph, 1.5), 0.24, (x - 0.02, py, c + dz * pw / 2), mat='groove'))
        P.append(box((1.2, ph - 7, pw - 7), 0.5, (x + 0.1, py, c), mat='door'))
    # The frame round it.
    for z in (hi + 3.6, lo - 3.6):
        P.append(box((11, h + 6.5, 6.6), 0.5, (x + 3.6, (h + 6.5) / 2, z), mat='trim'))
    P.append(box((11, 6.6, w + 13.8), 0.5, (x + 3.6, h + 3.9, c), mat='trim'))
    if lever_at:
        kz = edge - s * 6.5
        P += lever(x, 100, kz, -s)
    return P


def lever(x, y, z, s, reach=11.5):
    """A lever handle on a door's face: a rose, its neck, and the lever along z toward s."""
    path = fillet([(x, y, z), (x - 5.6, y, z), (x - 5.6, y, z + s * reach)], 1.6)
    return [lathe([(0, 2.7), (0.7, 2.7), (0.95, 2.4)], (x + 0.1, y, z), (-1, 0, 0), 'steel', 36), pipe(path, 0.95, 'steel', 20)]


def door_anchor(x, ay, high):
    """A webbing loop shut in the door (its face at x), over its top or at its edge, that a band runs
    through at height ay."""
    from kit_soft import ribbon
    e = np.array([x - 2.2, ay, 0.0])
    P = []
    if high:
        path = [(x + 2, 201.0, 0), (x - 0.35, 200.6, 0), (x - 0.5, 199, 0), (e[0] + 1.6, ay + 2.0, 0), (e[0] - 0.7, ay + 1.3, 0), (e[0] - 1.2, ay - 0.2, 0), (e[0] - 0.6, ay - 1.5, 0), (e[0] + 1.6, ay - 0.6, 0), (x - 0.5, ay + 0.2, 0)]
        P.append(ribbon(fillet(path, 1.0, 5), side_normals(fillet(path, 1.0, 5), Z), 3.0, 0.3, 'strap'))
    else:
        path = [(x + 2, ay, 0.35), (x - 0.35, ay, 0.35), (e[0] + 1.2, ay, 1.6), (e[0] - 0.6, ay, 1.5), (e[0] - 1.3, ay, 0.0), (e[0] - 0.6, ay, -1.5), (e[0] + 1.2, ay, -1.2), (x - 0.4, ay, 0.0)]
        P.append(ribbon(fillet(path, 0.9, 5), side_normals(fillet(path, 0.9, 5), Y), 3.0, 0.3, 'strap'))
    return P


def side_normals(P, axis):
    T = np.gradient(np.asarray(P, float), axis=0)
    return np.cross(T, axis)


def doorway(x, floor=0.0, wide=82.0, h=203.0, deep=12.0, thick=3.4):
    """An empty door frame he stands in, one side of it at x in front of him, the other behind him."""
    P = []
    for a in (x + thick / 2, x - wide - thick / 2):
        P.append(box((thick, h + thick, deep), 0.45, (a, (h + thick) / 2, 0), mat='trim'))
    P.append(box((wide + 2 * thick, thick, deep), 0.45, (x - wide / 2, h + thick / 2, 0), mat='trim'))
    return P


def table(x, w, h, d=86, t=3.6, floor=0.0):
    """A sturdy wooden table, x to x + w."""
    cx = x + w / 2
    P = [box((w, t, d), 1.0, (cx, h - t / 2, 0), mat='wood')]
    for s in (1, -1):
        P.append(box((w - 16, 7.5, 2.4), 0.4, (cx, h - t - 3.7, s * (d / 2 - 7)), mat='wood'))
        P.append(box((2.4, 7.5, d - 16), 0.4, (cx + s * (w / 2 - 7), h - t - 3.7, 0), mat='wood'))
        for q in (1, -1):
            P.append(box((6.2, h - t, 6.2), 0.9, (cx + s * (w / 2 - 6.5), (h - t) / 2, q * (d / 2 - 6.5)), mat='wood'))
    return P
