"""Gym machines, each cut down to what the move needs: the pads he's on, the part that moves with him and
a plain frame that stays out of the way. Sizes and places from the app's pose.js (machineGeom, gymGeom);
the pads are brought to where his body really is (kit_gear.py).
"""
import math

import numpy as np

from kit_gym import D, PAD_T, foot, turn_z
from kit_parts import X, Y, Z, beam, bolt, box, fillet, lathe, moved, pad, pipe, rod, torus, unit

STEEL = 'frame'


def upright(x, y0, y1, z=0.0, w=8.0, d=8.0):
    return box((w, y1 - y0, d), 1.1, (x, (y0 + y1) / 2, z), mat=STEEL)


def along_x(a, b, y, z=0.0, h=6.5, d=6.5):
    return box((abs(b - a), h, d), 1.0, ((a + b) / 2, y, z), mat=STEEL)


def stack(x, n=12, z=0.0, w=26.0, top=None):
    """A short weight stack between two rods."""
    P = [box((10, 4.0, w), 0.55, (x, 10 + k * 4.35, z), mat='iron') for k in range(n)]
    top = top or 10 + n * 4.35 + 34
    for s in (1, -1):
        P.append(rod((x, 6, z + s * w * 0.33), (x, top, z + s * w * 0.33), 0.95, 'steel', m=16))
    P.append(box((11, 4, w + 3), 1.0, (x, top, z), mat=STEEL))
    P.append(box((12, 5, w + 3), 1.0, (x, 4.5, z), mat=STEEL))
    return P


def back_pad(hinge, ang, length, w=30.0, t=PAD_T, lift=0.0, gap=2.0):
    """A back pad rising backward (toward -x) from a hinge at `ang` degrees."""
    db = np.array([-math.cos(D(ang)), math.sin(D(ang)), 0])
    nb = np.array([math.sin(D(ang)), math.cos(D(ang)), 0])
    R = np.stack([db, nb, np.cross(db, nb)], 1)
    c = np.asarray(hinge, float) + nb * (lift - t / 2) + db * (gap + (length - gap) / 2)
    return pad((length - gap, t, w), c, R), db, nb


def side_handles(at, axis, out=27.0, half=7.0, root=None):
    """A grip at each side of the seat, for hands with nothing else to do. at: its middle (x, y)."""
    P = []
    a = unit(axis)
    for s in (1, -1):
        c = np.array([at[0], at[1], s * out])
        P.append(lathe([(-half, 1.0), (-half, 1.5), (-half + 0.4, 1.75), (half - 0.4, 1.75), (half, 1.5), (half, 1.0)], c, a, 'foam', 26))
        r = np.array([root[0], root[1], s * 9.0])
        P.append(pipe(fillet([c + a * (half - 0.5), c - a * (half + 1.5), np.array([(c - a * (half + 1.5))[0], root[1], s * out]), r], 3.0), 1.25, STEEL, 18))
    return P


# ------------------------------------------------------------------------------------ legs
TRACK = 23.0  # cm from the middle to each rail of the leg press: his shins go between them


def leg_press(p, lift, seat_lift, handles, start, floor=0.0):
    """start: how far along the track's own line its rails begin."""
    x, h, back, L, seat = p['x'], p['h'], p['back'], p['len'], p['seat']
    P, db, nb = back_pad((x, h, 0), back, L, 42, lift=lift, gap=11.0)
    P += pad((seat, PAD_T, 40), (x + 1.5 + seat / 2, h + seat_lift - PAD_T / 2, 0))
    ang, t0 = D(p['angle']), np.array([p['track'][0], -p['track'][1], 0.0])
    u = np.array([math.cos(ang), math.sin(ang), 0])
    dn = np.array([math.sin(ang), -math.cos(ang), 0])
    under = -nb * (PAD_T + 3.2)
    a, b = np.array([x, h, 0]) + db * 6 + under, np.array([x, h, 0]) + db * (L - 10) + under
    for s in (1, -1):
        P.append(beam(a + Z * s * 11, b + Z * s * 11, 5.5, 5.5))
        # The track the plate rides on, under his feet and out past them.
        r0, r1 = t0 - u * 62 + dn * 33, t0 + u * 66 + dn * 33
        r0 = r0 + u * max(0.0, (floor + 6 - r0[1]) / u[1], start - r0 @ u)
        P.append(beam(r0 + Z * s * TRACK, r1 + Z * s * TRACK, 6.5, 5.5, side=Z))
        P.append(rod(r0 + u * 2 - dn * 4.6 + Z * s * TRACK, r1 - u * 2 - dn * 4.6 + Z * s * TRACK, 1.35, 'steel'))
        P.append(beam(r1 - u * 9 + Z * s * TRACK, np.array([r1[0] - 7, floor + 4, s * TRACK]), 6, 5.5))
        P.append(along_x(b[0] - 2, r1[0] + 4, floor + 3.6, s * TRACK))
        P.append(beam(b + Z * s * 11, np.array([b[0] + 3, floor + 4, s * TRACK]), 5.5, 5.5))
        P.append(beam(np.array([x + seat * 0.6, h + seat_lift - PAD_T, s * 11]), np.array([x + seat * 0.6, floor + 4, s * TRACK]), 5.5, 5.5))
    for q in (b[0] + 2, r1[0] - 6):
        P.append(box((6.5, 6.5, 2 * TRACK + 6), 1.0, (q, floor + 3.6, 0), mat=STEEL))
    P += side_handles(handles[0], handles[1], handles[2], root=(x + 6, h + seat_lift - PAD_T - 3))
    return P


def sled(w=50.0, h=54.0):
    """The leg press's foot plate, its face at the origin looking down -x; +y toward his toes."""
    P = [box((2.6, h, w), 1.0, (1.3, 0, 0), mat=STEEL), box((0.5, h - 4, w - 4), 0.2, (-0.05, 0, 0), mat='tread')]
    for k in range(-4, 5):
        P.append(box((0.5, 0.9, w - 8), 0.2, (-0.28, k * 5.4, 0), mat='tread'))
    for s in (1, -1):
        P.append(box((16, 9, 5), 0.9, (9, -6, s * TRACK), mat=STEEL))
        P.append(beam((24, 3, s * TRACK), (12, -h / 2 + 4, s * TRACK), 5, 5))
        P.append(rod((24, 1, s * TRACK), (24, 1, s * 41), 2.4, 'steel'))
        t = 4.6
        from kit_gym import plate
        P += [moved(q, None, (24, 1, 0)) for q in plate(s * 30.5, 17.5, t, s)]
    P.append(rod((24, 1, -TRACK), (24, 1, TRACK), 2.8, STEEL))
    return P


def leg_bench(p, lift, seat_lift, curl, handles, floor=0.0):
    """Leg extension and seated leg curl: seat, back and the post the lever turns on, on the far side."""
    x, h, seat = p['x'], p['h'], p['seat']
    pv = np.array([p['pivot'][0], -p['pivot'][1], 0.0])
    P, db, nb = back_pad((x, h, 0), p['back'], 62, 32, lift=lift)
    top = h + seat_lift
    P += pad((seat - 1, PAD_T, 36), (x + 1.5 + (seat - 1) / 2, top - PAD_T / 2, 0))
    u = top - PAD_T
    P.append(along_x(x - 4, x + seat - 4, u - 3.0))
    hx = np.array([x, h, 0.0]) + db * 30 - nb * (PAD_T + 3)
    P.append(beam(np.array([x - 6, u - 4, 0]), hx + db * 14, 6, 6))
    P.append(upright(x + seat * 0.42, floor + 5, u - 4))
    P.append(along_x(x - 42, x + seat * 0.42 + 24, floor + 3.6))
    P += foot(x + seat * 0.42 + 22, -24, 24, floor=floor) + foot(x - 26, -24, 24, floor=floor)
    P += stack(x - 42, 11)
    P.append(along_x(x - 42, x - 8, u - 3.0))
    # The lever's bearing, out on the far side of his knee.
    P.append(box((7, 7, 22), 1.0, (x + seat - 10, u - 3.5, -15), mat=STEEL))
    P.append(beam((x + seat - 10, u - 3.5, -25.5), (pv[0], pv[1], -25.5), 6, 4.5))
    P.append(rod(pv + Z * -30.5, pv + Z * -22.5, 4.6, 'steel'))
    P += side_handles(handles[0], handles[1], handles[2], root=(x + 10, u - 3))
    return P


def leg_lever(reach, off, r=5.4):
    """The lever a shin pushes, hanging from its pivot at the origin: the roller is `reach` down the shin
    and `off` from its line (+ in front)."""
    P = [beam((0, 0, -28.4), (off, -reach, -28.4), 5.5, 3.6, more=1.5)]
    P.append(rod((off, -reach, -30), (off, -reach, 19.5), 1.6, 'steel'))
    P.append(lathe([(-22.5, 1.5), (-22.5, r - 0.9), (-21.6, r), (18.6, r), (19.5, r - 0.9), (19.5, 1.5)], (off, -reach, 0), Z, 'vinyl', 36))
    P.append(rod((0, 0, -31.5), (0, 0, -26.0), 5.4, STEEL))
    return P


def thigh_roller(c, post, r=5.4, half=19.0):
    """A roller across his thighs on a post that comes up between the knees."""
    P = [rod((c[0], c[1], -half - 1.5), (c[0], c[1], half + 1.5), 1.6, 'steel')]
    for s in (1, -1):
        P.append(lathe([(3.4, 1.5), (3.4, r - 0.9), (4.3, r), (half - 0.9, r), (half, r - 0.9), (half, 1.5)], (c[0], c[1], 0), (0, 0, s), 'vinyl', 36))
    P.append(beam((c[0], c[1] + 1.5, 0), post, 5, 4))
    return P


# ------------------------------------------------------------------------------------ presses and flies
def press_seat(p, lift, seat_lift, blen, floor=0.0):
    x, h, seat = p['x'], p['h'], p['seat']
    P, db, nb = back_pad((x, h, 0), p['back'], blen, 30, lift=lift)
    top = h + seat_lift
    P += pad((seat - 1, PAD_T, 34), (x + 1.5 + (seat - 1) / 2, top - PAD_T / 2, 0))
    u = top - PAD_T
    P.append(along_x(x - 30, x + seat - 6, u - 3.0))
    P.append(upright(x + seat * 0.5, floor + 5, u - 4))
    return P, np.array([x, h, 0.0]) + db * (blen * 0.6) - nb * PAD_T


def chest_press(p, lift, seat_lift, pivot, floor=0.0):
    P, at = press_seat(p, lift, seat_lift, 66, floor)
    col = p['x'] - 32
    top = pivot[1] + 9
    P.append(upright(col, floor + 3, top))
    P.append(along_x(col - 4, pivot[0] + 5, top - 3.5, h=7, d=7))
    P.append(along_x(at[0] - 2, col, at[1], h=5, d=5))
    for s in (1, -1):
        P.append(box((9, 15, 1.6), 0.6, (pivot[0], pivot[1] + 1.5, s * 4.6), mat=STEEL))
        P.append(bolt((pivot[0], pivot[1], s * 5.4), Z * s, 1.9))
    P.append(along_x(col - 12, p['x'] + p['seat'] * 0.5 + 26, floor + 3.6))
    P += foot(col - 10, -28, 28, floor=floor) + foot(p['x'] + p['seat'] * 0.5 + 24, -22, 22, floor=floor)
    P += stack(col - 14, 13)
    return P


def press_yoke(half):
    """The chest press's grips, upright at z = +-half, on a bar that slides on its lever (at the origin)."""
    P = [rod((3.4, 7.0, -half - 1), (3.4, 7.0, half + 1), 1.5, STEEL), box((8.5, 7, 7), 1.0, (2.0, 7.0, 0), mat=STEEL)]
    for s in (1, -1):
        P.append(pipe(fillet([(3.4, 7.0, s * half), (0, 8.2, s * half), (0, -7.4, s * half)], 2.0), 1.2, STEEL, 16))
        P.append(lathe([(-6.6, 1.1), (-6.5, 1.5), (-6.1, 1.62), (5.8, 1.62), (6.2, 1.5), (6.3, 1.1)], (0, 0, s * half), Y, 'foam', 26))
    return P


def lever_arm(L, w=5.5):
    """A straight lever from its pivot at the origin down -y, L long."""
    return [box((w, L + 4, w), 0.9, (0, -L / 2, 0), mat=STEEL), rod((0, 0, -4.2), (0, 0, 4.2), 3.6, 'steel')]


def shoulder_press(p, lift, seat_lift, pivot, out, floor=0.0):
    P, at = press_seat(p, lift, seat_lift, 76, floor)
    col = pivot[0]
    P.append(upright(col, floor + 3, pivot[1] + 12))
    P.append(along_x(at[0] - 2, col, at[1], h=5, d=5))
    P.append(rod((col, pivot[1], -out - 3), (col, pivot[1], out + 3), 2.6, 'steel'))
    for s in (1, -1):
        P.append(box((9, 9, 5), 1.0, (col, pivot[1], s * 7), mat=STEEL))
    P.append(along_x(col - 10, p['x'] + p['seat'] * 0.5 + 26, floor + 3.6))
    P += foot(col - 8, -28, 28, floor=floor) + foot(p['x'] + p['seat'] * 0.5 + 24, -22, 22, floor=floor)
    P += stack(col - 15, 13)
    return P


def shoulder_arms(L, out, half):
    """The shoulder press's two arms from their axle at the origin along +x to grips L away, turned in
    from z = +-out to +-half."""
    P = []
    for s in (1, -1):
        P.append(rod((0, 0, s * (out - 3.2)), (0, 0, s * (out + 3.2)), 4.0, STEEL))
        P.append(box((L - 2, 4.6, 4.2), 0.9, ((L - 2) / 2, 0, s * out), mat=STEEL))
    return P


def shoulder_grip(out, half):
    """One pair of grips that slide on the ends of those arms; they stay level."""
    P = []
    for s in (1, -1):
        P.append(box((8, 6.2, 5.6), 1.0, (0.5, 0, s * out), mat=STEEL))
        P.append(rod((0, 0, s * (out - 2)), (0, 0, s * (half - 6.8)), 1.2, 'steel'))
        P.append(lathe([(half - 6.6, 1.1), (half - 6.5, 1.5), (half - 6.1, 1.62), (half + 6.1, 1.62), (half + 6.5, 1.5), (half + 6.6, 1.1)], (0, 0, 0), (0, 0, s), 'foam', 26))
    return P


def fly_frame(seat_top, py, dx, rear, pad_at, pad_y, col, floor=0.0):
    """A pec deck facing +z: seat, its one pad (behind him, or before his chest), the column and the two
    upright axles overhead that its arms swing on."""
    P = []
    s = 1 if rear else -1
    P += pad((36, PAD_T, 27), (0, seat_top - PAD_T / 2, -3.5), crown=0.3)
    P.append(upright(0, floor + 5, seat_top - PAD_T, -3.5, 7, 7))
    # Its pad stands upright at z = pad_at, facing him.
    R = np.stack([X, Z * -s, np.cross(X, Z * -s)], 1)
    P += pad((28, PAD_T, 56 if not rear else 46), (0, pad_y, pad_at + s * PAD_T / 2), R)
    P.append(box((8, 8, abs(col - pad_at)), 1.0, (0, pad_y, (col + pad_at) / 2 + s * 3), mat=STEEL))
    P.append(upright(0, floor + 3, py + 13, col, 9, 9))
    P.append(box((9, 8, abs(col) + 8), 1.0, (0, py + 12, col / 2), mat=STEEL))
    P.append(box((2 * dx + 11, 8, 9), 1.0, (0, py + 12, 0), mat=STEEL))
    for q in (1, -1):
        P.append(rod((q * dx, py + 9, 0), (q * dx, py - 4, 0), 2.2, 'steel'))
    P.append(box((7, 6.5, abs(col) + 34), 1.0, (0, floor + 3.6, col / 2 + (-s) * 6), mat=STEEL))
    for z in (col, -s * 22):
        P.append(box((52, 6, 6.5), 1.0, (0, floor + 3.6, z), mat=STEEL))
        for q in (1, -1):
            P.append(box((4, 6.8, 7.2), 1.0, (q * 25, floor + 3.6, z), mat='rubber'))
    P += [moved(q, np.array([[0, 0, 1.0], [0, 1, 0], [-1, 0, 0]]), (0, 0, col + s * 13)) for q in stack(0, 13)]
    return P


def fly_arm(reach, drop):
    """One swinging arm, its axle at the origin (upright): out along +x, then down to its grip."""
    P = [rod((0, 4.4, 0), (0, -4.4, 0), 4.2, STEEL)]
    P.append(pipe(fillet([(0, 0, 0), (reach, 0, 0), (reach, -drop - 7.5, 0)], 9), 2.1, STEEL, 20))
    P.append(lathe([(-7, 1.9), (-7, 2.25), (-6.6, 2.42), (6.6, 2.42), (7, 2.25), (7, 1.9)], (reach, -drop, 0), Y, 'foam', 28))
    return P


# ------------------------------------------------------------------------------------ pulls
def pulldown(p, seat_lift, roller, pulley_y, floor=0.0):
    from kit_soft import pulley
    x, h, seat, col = p['x'], p['h'], p['seat'], p['col']
    px = p['pulley'][0]
    top = h + seat_lift
    P = pad((seat - 1, PAD_T, 34), (x - seat / 2, top - PAD_T / 2, 0))
    u = top - PAD_T
    P.append(upright(x - seat * 0.5, floor + 5, u))
    P += thigh_roller(roller, (x + 4, u - 4, 0))
    P.append(along_x(x - seat * 0.5 - 2, x + 6, u - 3.0))
    P.append(along_x(x - seat * 0.5 - 14, col + 16, floor + 3.6))
    P += foot(x - seat * 0.5 - 10, -24, 24, floor=floor) + foot(col, -29, 29, floor=floor)
    P.append(upright(col, floor + 3, pulley_y + 9, 0, 9, 10))
    P.append(along_x(px - 7, col + 4, pulley_y + 11, h=7, d=7))
    for s in (1, -1):
        P.append(box((6, 13, 0.8), 0.35, (px, pulley_y + 2, s * 2.1), mat='steel'))
    P += pulley((px, pulley_y, 0), Z)
    P += stack(col + 13, 14)
    return P


def row_bench(p, seat_lift, plane, zs, floor=0.0):
    """A seated row's long bench and its two foot plates. plane: (a point on the soles, their normal)."""
    x, w = p['x'], p['w']
    top = p['h'] + seat_lift
    P = pad((w, PAD_T, 32), (x - w / 2, top - PAD_T / 2, 0))
    u = top - PAD_T
    o, n = plane
    t = unit(np.array([-n[1], n[0], 0])) * (1 if n[0] > 0 else -1)
    R = np.stack([n, t, np.cross(n, t)], 1)
    for z in zs:
        P.append(moved(box((2.4, 31, 13.5), 0.9, (1.25, 0, 0), mat=STEEL), R, (o[0], o[1], z)))
        P.append(moved(box((0.5, 27, 11), 0.2, (-0.02, 0, 0), mat='tread'), R, (o[0], o[1], z)))
    b = o + n * 5.5 - t * 6
    P.append(rod((b[0], b[1], min(zs) - 5), (b[0], b[1], max(zs) + 5), 2.2, STEEL))
    P.append(along_x(x - w + 9, b[0] + 2, u - 3.2, d=8))
    P.append(beam((b[0], b[1], 0), (b[0] + 1, floor + 4, 0), 6.5, 6.5))
    P.append(upright(x - w + 14, floor + 5, u - 4))
    P.append(along_x(x - w + 4, b[0] + 12, floor + 3.6))
    P += foot(x - w + 8, -24, 24, floor=floor)
    return P


# ------------------------------------------------------------------------------------ cardio
def rower(p, foot_plane, zs, chain, floor=0.0):
    x, h = p['x'], p['h']
    P = []
    ry = h - 9.5
    P.append(along_x(x - 148, x + 20, ry, h=6.5, d=5.0))
    P.append(box((166, 1.0, 5.8), 0.35, (x - 64, ry + 3.5, 0), mat='steel'))
    P.append(beam((x - 142, ry - 2, 0), (x - 145, floor + 4, 0), 5, 5))
    P += foot(x - 145, -20, 20, 5.5, 4.5, floor=floor)
    o, n = foot_plane
    t = unit(np.array([-n[1], n[0], 0])) * (1 if n[0] > 0 else -1)
    R = np.stack([n, t, np.cross(n, t)], 1)
    for z in zs:
        P.append(moved(box((1.8, 32, 12.5), 0.8, (0.95, 0, 0), mat='shell'), R, (o[0], o[1], z)))
        P.append(moved(box((0.5, 28, 10.5), 0.2, (-0.02, 0, 0), mat='tread'), R, (o[0], o[1], z)))
    b = o + n * 4
    P.append(rod((b[0], b[1], min(zs) - 5), (b[0], b[1], max(zs) + 5), 1.8, STEEL))
    P.append(beam((b[0], b[1], 0), (x + 14, ry, 0), 6, 5))
    # The flywheel's housing and the screen.
    fx, fy, r = x + 54, 46.0, 24.0
    P.append(lathe([(-8.5, 3), (-8.5, r - 3.5), (-7.6, r - 1.2), (-5.5, r), (5.5, r), (7.6, r - 1.2), (8.5, r - 3.5), (8.5, 3)], (fx, fy, 0), Z, 'shell', 64))
    for s in (1, -1):
        for k in (9.5, 14.0, 18.5):
            P.append(torus((fx, fy, s * 8.55), Z, k, 0.42, 'hole', 48, 6))
        P.append(lathe([(0, 5.6), (0.8, 5.6), (1.2, 5.0)], (fx, fy, s * 8.3), (0, 0, s), STEEL, 32))
    P.append(along_x(x + 8, fx + 20, floor + 3.6, h=6, d=7))
    P.append(beam((x + 14, ry, 0), (x + 26, floor + 5, 0), 5, 6))
    P.append(beam((fx - 2, fy - 14, 0), (fx - 2, floor + 5, 0), 7, 7))
    P += foot(fx + 16, -24, 24, 5.5, 4.5, floor=floor)
    P.append(box((9, 7, 7), 1.5, (chain[0] + 2.5, chain[1], 0), mat=STEEL))
    P.append(beam((fx - 10, fy + 20, 0), (fx - 20, 99, 0), 3.4, 3.4))
    P.append(moved(box((3, 13, 17), 1.1, (0, 0, 0), mat='screen'), turn_z(16), (fx - 21.5, 103, 0)))
    return P


def rower_seat():
    """Its top at the origin: a shaped seat on a carriage with small wheels."""
    P = pad((26, 4.6, 32), (0, -2.3, 0), mat='vinyl', crown=-0.0, r=2.0)
    P.append(box((17, 3.4, 9), 0.8, (0, -6.2, 0), mat=STEEL))
    for q in (1, -1):
        for s in (1, -1):
            P.append(rod((q * 6.5, -7.2, s * 3.4), (q * 6.5, -7.2, s * 5.2), 1.7, 'rubber', m=18))
    return P


def bar_grip(half=22.0, r=1.5):
    """A short straight handle along z with a clip at its middle: a rower's."""
    P = [rod((0, 0, -half), (0, 0, half), r * 0.82, 'steel')]
    for s in (1, -1):
        P.append(lathe([(6, 1.2), (6.1, r), (6.5, r + 0.08), (half - 0.6, r + 0.08), (half, r - 0.2), (half + 0.2, 0.8)], (0, 0, 0), (0, 0, s), 'foam', 26))
    P.append(lathe([(-2.6, 1.3), (-2.4, 1.9), (2.4, 1.9), (2.6, 1.3)], (0, 0, 0), Z, STEEL, 24))
    return P


def bike(axle, r, saddle, bar, half, floor=0.0):
    """A spin bike: a bent main tube, the flywheel in its fork, saddle and bars on their posts."""
    ax, ay = axle
    P = []
    fx, fy, fr = ax + 50, 33.0, 22.0
    P.append(pipe(fillet([(saddle[0] - 14, floor + 4, 0), (ax - 9, ay + 3, 0), (ax + 17, ay + 16, 0), (fx - 13, 66, 0)], 12), 3.3, STEEL, 24))
    P.append(along_x(saddle[0] - 16, fx + 20, floor + 3.6, h=5.5, d=7))
    P += foot(saddle[0] - 14, -24, 24, floor=floor) + foot(fx + 18, -24, 24, floor=floor)
    # The seat post leans back from the main tube.
    s0, s1 = np.array([ax - 7, ay + 4, 0]), np.array([saddle[0] + 2, saddle[1] - 5.5, 0])
    P.append(rod(s0, s0 + (s1 - s0) * 0.66, 3.0, STEEL))
    P.append(rod(s0 + (s1 - s0) * 0.5, s1, 2.1, 'steel'))
    P += saddle_pad(saddle)
    # Fork, wheel, bar post.
    top = np.array([fx - 12, 69, 0])
    for s in (1, -1):
        P.append(beam(top + Z * s * 5.2, np.array([fx, fy, s * 5.2]), 4.4, 2.0))
        P.append(bolt((fx, fy, s * 6.1), Z * s, 1.8))
    P.append(box((9, 9, 13), 1.6, top, mat=STEEL))
    P.append(lathe([(-2.1, 3.5), (-2.1, fr - 4.5), (-2.6, fr - 3.8), (-2.6, fr - 0.6), (-2.1, fr), (2.1, fr), (2.6, fr - 0.6), (2.6, fr - 3.8), (2.1, fr - 4.5), (2.1, 3.5)], (fx, fy, 0), Z, 'iron', 72))
    P.append(torus((fx, fy, 2.5), Z, fr - 2.2, 0.35, 'steel', 72, 6))
    P.append(torus((fx, fy, -2.5), Z, fr - 2.2, 0.35, 'steel', 72, 6))
    b = np.array([bar[0], bar[1], 0.0])
    P.append(rod(top, b + np.array([-5.0, -2.0, 0]) + (top - b) * 0.25, 2.9, STEEL))
    P.append(rod(top + (b - top) * 0.4, b + np.array([2.5, -4.5, 0]), 2.0, 'steel'))
    P.append(box((9, 5, 6.5), 1.4, b + np.array([1.5, -2.6, 0]), mat=STEEL))
    P.append(rod((b[0], b[1], -half - 9), (b[0], b[1], half + 9), 1.35, STEEL))
    for s in (1, -1):
        P.append(lathe([(half - 7, 1.3), (half - 6.8, 1.55), (half + 8.6, 1.55), (half + 9.2, 1.3), (half + 9.4, 0.7)], (b[0], b[1], 0), (0, 0, s), 'foam', 26))
    P.append(moved(box((2.4, 9, 13), 1.0, (0, 0, 0), mat='screen'), turn_z(28), (b[0] + 7, b[1] + 4, 0)))
    # The chain's guard, on the far side.
    P.append(box((fx - ax + 8, 9, 2.0), 0.9, ((ax + fx) / 2, (ay + fy) / 2, -6.9), mat='shell'))
    P.append(rod((ax, ay, -7.5), (ax, ay, 7.5), 2.6, 'steel'))
    P.append(lathe([(-0.7, 2), (-0.7, 9), (0.7, 9), (0.7, 2)], (ax, ay, 5.4), Z, 'steel', 48))
    return P


def saddle_pad(at):
    """A bike's saddle, its top at `at`, nose toward +x."""
    from kit_parts import grid
    n, m = 22, 22
    rows = []
    for t in np.linspace(0, 1, n):
        x = -13 + 27 * t
        w = np.interp(t, [0, 0.10, 0.35, 0.6, 0.85, 1.0], [6.0, 8.8, 8.2, 4.4, 2.6, 1.5])
        d = np.interp(t, [0, 0.1, 0.9, 1.0], [2.0, 2.9, 2.5, 1.2])
        a = np.linspace(0, 2 * math.pi, m, endpoint=False)
        c, s = np.cos(a), np.sin(a)
        y = np.where(s > 0, d * 0.5 * np.abs(s) ** 0.75, -d * np.abs(s) ** 0.6)
        rows.append(np.c_[np.full(m, x), y - d * 0.5 - 0.35 * np.exp(-((t - 0.4) / 0.25) ** 2), np.sign(c) * np.abs(c) ** 0.8 * w])
    v, f = grid(rows)
    return [moved((v, f, 'vinyl'), None, (at[0], at[1], 0)), box((13, 1.4, 6), 0.5, (at[0] - 2, at[1] - 4.6, 0), mat=STEEL)]


def crank(s):
    """A crank arm from the axle at the origin down -y, 1 long in y (stretched to its length), at side s."""
    z = s * 7.6
    return [box((2.9, 1.0, 1.7), 0.01, (0, -0.5, z), mat='steel')]


def pedal(s):
    """Its axle through the origin, its top 1.3 above: a flat platform."""
    z = s * 7.6
    P = [rod((0, 0, z), (0, 0, z + s * 10.5), 0.75, 'steel', m=16)]
    P.append(box((9.5, 2.0, 9.0), 0.7, (0, 0.2, z + s * 5.9), mat='rubber'))
    return P


def treadmill(p, lift, floor=0.0):
    x, w, h, inc = p['x'], p['w'], p['h'] + lift, D(p.get('incline', 0))
    u = np.array([math.cos(inc), math.sin(inc), 0])
    n = np.array([-math.sin(inc), math.cos(inc), 0])
    R = np.stack([u, n, Z], 1)
    b0, b1 = np.array([x, h, 0.0]), np.array([x, h, 0.0]) + u * w
    mid = (b0 + b1) / 2
    P = [moved(box((w, 3.0, 46), 1.45, (0, -1.5, 0), mat='belt'), R, mid)]
    P.append(moved(box((w - 6, 7.5, 50), 1.2, (0, -6.3, 0), mat=STEEL), R, mid))
    for s in (1, -1):
        P.append(moved(box((w - 4, 4.6, 8.5), 1.3, (0, -1.0, s * 28), mat='shell'), R, mid))
        P.append(moved(box((w - 12, 0.4, 5.5), 0.15, (0, 1.35, s * 28), mat='tread'), R, mid))
        # Uprights and short rails, ahead of him.
        a = b1 + u * 6 - n * 6 + Z * s * 33
        t = b1 + np.array([2.0, 108, 0]) + Z * s * 33
        P.append(beam(a, t, 6.5, 4.5))
        P.append(pipe(fillet([t + [1, -8, 0], t + [-19, -8, 0], t + [-27, -17, 0]], 5), 1.9, 'foam', 20))
        P.append(along_x(b0[0] + 24, b1[0] + 24, floor + 3.2, s * 24, 5.5, 6))
        P.append(beam(np.array([b0[0] + 30, floor + 4, s * 24]), b0 + u * 30 - n * 8 + Z * s * 22, 5, 5))
        P.append(beam(np.array([b1[0] + 14, floor + 4, s * 24]), b1 - u * 6 - n * 8 + Z * s * 22, 6, 5))
    P.append(moved(box((26, 12, 60), 3.0, (4, -2.5, 0), mat='shell'), R, b1 + u * 8))
    c = b1 + np.array([2.0, 112, 0])
    P.append(moved(box((7, 15, 70), 2.2, (0, 0, 0), mat='shell'), turn_z(14), c))
    P.append(moved(box((0.8, 10.5, 40), 0.35, (-3.5, 0, 0), mat='screen'), turn_z(14), c))
    return P
