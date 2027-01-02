"""The gym kit, modelled here at the sizes the app's figure uses (figure3d.js eqGeos and Props), so a
grip lands on the handle and a seat is where the body sits. Each maker returns an object built around
its own origin in the app's axes (centimetres, +Y up) and turned into Blender's, in metres.
"""
import math

import bpy
import numpy as np
from mathutils import Matrix, Vector

import looks
from posing import C3, CM
from shoes import grid, tube

_M = {}


def mat(k):
    if k in _M:
        try:
            _M[k].name
            return _M[k]
        except ReferenceError:
            pass
    P = looks.plain
    _M[k] = {
        'rubber': lambda: P('kit rubber', (0.030, 0.032, 0.036), 0.62, bump=(900, 0.0002, 0.35)),
        'iron': lambda: P('kit iron', (0.040, 0.043, 0.050), 0.48, metal=0.25, bump=(420, 0.0004, 0.5)),
        'steel': lambda: P('kit steel', (0.40, 0.41, 0.43), 0.34, metal=1.0),
        'knurl': knurl,
        'frame': lambda: P('kit frame', (0.135, 0.140, 0.152), 0.42, metal=0.25, coat=0.12),
        'wood': wood,
        'fabric': lambda: P('kit fabric', (0.20, 0.21, 0.23), 0.9, sheen=0.3, bump=(700, 0.0004, 0.5)),
        'vinyl': lambda: P('kit vinyl', (0.046, 0.048, 0.054), 0.42, spec=0.45, bump=(520, 0.0003, 0.35), sheen=0.12),
        'foam': lambda: P('kit foam', (0.040, 0.042, 0.047), 0.78, spec=0.3, bump=(900, 0.0003, 0.4), sheen=0.1),
        'grip': lambda: P('kit grip', (0.036, 0.038, 0.043), 0.68, spec=0.35, sheen=0.1),
        'ply': ply,
        'hole': lambda: P('kit hole', (0.006, 0.006, 0.007), 0.9, spec=0.1),
        'shell': lambda: P('kit shell', (0.27, 0.28, 0.30), 0.40, coat=0.15),
        'screen': lambda: P('kit screen', (0.010, 0.011, 0.014), 0.12, coat=0.6),
        'belt': lambda: P('kit belt', (0.035, 0.036, 0.040), 0.75, spec=0.3, bump=(1400, 0.0002, 0.4)),
        'tread': lambda: P('kit tread', (0.055, 0.057, 0.063), 0.72, spec=0.3, bump=(1100, 0.0003, 0.5)),
        'ball': lambda: P('kit ball', (0.050, 0.053, 0.060), 0.58, spec=0.4, bump=(380, 0.0005, 0.45)),
        'door': lambda: P('kit door', (0.50, 0.505, 0.52), 0.42, spec=0.35),
        'trim': lambda: P('kit trim', (0.40, 0.405, 0.42), 0.45, spec=0.35),
        'groove': lambda: P('kit groove', (0.34, 0.345, 0.36), 0.5, spec=0.3),
        # What stretches moves through its own space, so it has no grain to swim over it.
        'band': lambda: P('kit band', (0.220, 0.226, 0.242), 0.50, spec=0.4, sheen=0.15),
        'strap': lambda: P('kit strap', (0.060, 0.062, 0.070), 0.80, spec=0.25, sheen=0.3),
        'rope': lambda: P('kit rope', (0.085, 0.085, 0.090), 0.85, spec=0.25, sheen=0.5),
        'cable': lambda: P('kit cable', (0.022, 0.023, 0.026), 0.35, spec=0.5, coat=0.2),
        'towel': lambda: P('kit towel', (0.235, 0.24, 0.255), 0.95, spec=0.15, sheen=0.4),
        'mat': mat_foam,
        'wall': lambda: P('kit wall', (0.62, 0.63, 0.65), 0.95, spec=0.2, bump=(60, 0.0006, 0.25)),
    }[k]()
    return _M[k]


def knurl():
    m = looks.material('kit knurl')
    n = looks.N(m)
    o = n.node('TexCoord').outputs['Object']
    a = []
    for d in ((1, 1), (1, -1)):
        x, y, z = n.sep(o)
        ang = n.math('ARCTAN2', y, z)
        v = n.add(n.mul(x, 2400 * d[0]), n.mul(ang, 22.0 * d[1]))
        a.append(n.math('SINE', v))
    h = n.add(a[0], a[1])
    n.principled(Base_Color=(0.34, 0.35, 0.37), Metallic=1.0, Roughness=0.42, Normal=n.bump(h, 0.0003, 0.5))
    return m


def wood():
    m = looks.material('kit wood')
    n = looks.N(m)
    o = n.node('TexCoord').outputs['Object']
    s = n.node('Mapping')
    n.put(s.inputs[0], o)
    s.inputs['Scale'].default_value = (1.2, 7, 7)
    g = n.noise(s.outputs[0], 3.0, 2.0, 0.5)
    n.principled(Base_Color=n.mix(n.ramp(g, 0.3, 0.7), (0.46, 0.31, 0.18), (0.56, 0.39, 0.24)), Roughness=0.45, Coat_Weight=0.25, Coat_Roughness=0.3)
    return m


def ply():
    """Birch plywood: pale and close-grained."""
    m = looks.material('kit ply')
    n = looks.N(m)
    o = n.node('TexCoord').outputs['Object']
    s = n.node('Mapping')
    n.put(s.inputs[0], o)
    s.inputs['Scale'].default_value = (3, 3, 16)
    g = n.noise(s.outputs[0], 2.4, 3.0, 0.55)
    n.principled(Base_Color=n.mix(n.ramp(g, 0.3, 0.7), (0.47, 0.36, 0.24), (0.56, 0.44, 0.31)), Roughness=0.55, Specular_IOR_Level=0.35)
    return m


def mat_foam():
    m = looks.material('kit mat')
    n = looks.N(m)
    o = n.node('TexCoord').outputs['Object']
    w = [n.node('TexWave', wave_type='BANDS', bands_direction=d) for d in 'XY']
    for q in w:
        n.put(q.inputs[0], o)
        q.inputs['Scale'].default_value = 26
    h = n.mul(w[0].outputs[1], w[1].outputs[1])
    n.principled(Base_Color=(0.070, 0.130, 0.155), Roughness=0.82, Sheen_Weight=0.25, Specular_IOR_Level=0.3, Normal=n.bump(h, 0.0006, 0.35))
    return m


def piece(name, parts):
    """An object from parts [(verts cm in app axes, faces, material key, smooth)]."""
    V, F, K, S = [], [], [], []
    keys = []
    for v, f, k, *s in parts:
        if k not in keys:
            keys.append(k)
        b = len(V)
        V += [C3 @ Vector(p) * CM for p in v]
        F += [tuple(i + b for i in q) for q in f]
        K += [keys.index(k)] * len(f)
        S += [s[0] if s else True] * len(f)
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(p) for p in V], [], F)
    for k in keys:
        me.materials.append(mat(k))
    me.polygons.foreach_set('material_index', K)
    me.polygons.foreach_set('use_smooth', S)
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


def turned(profile, n=48, axis='x', shape=None):
    """A solid of revolution about X: profile [(x, r)]; shape(angle) scales the radius (a hexagon)."""
    rows = []
    for x, r in profile:
        row = []
        for a in np.linspace(0, 2 * math.pi, n, endpoint=False):
            k = r * (shape(a) if shape else 1)
            row.append((x, k * math.cos(a), k * math.sin(a)))
        rows.append(row)
    return grid(rows, close_u=True, caps=(True, True))


def hexa(a, soft=14):
    """A hexagon with rounded corners, flat side down; 1 at the middle of a face's corner radius."""
    k = [max(0.0, math.cos(a - math.radians(60 * i + 30))) for i in range(6)]
    return 0.94 / (sum(c ** soft for c in k) ** (1 / soft))


def dumbbell():
    parts = []
    v, f = turned([(-6.6, 1.38), (-5.6, 1.42), (-3, 1.56), (0, 1.62), (3, 1.56), (5.6, 1.42), (6.6, 1.38)], 32)
    parts.append((v, f, 'knurl'))
    for s in (1, -1):
        v, f = turned([(s * 5.9, 1.9), (s * 5.95, 2.35), (s * 6.15, 2.5), (s * 6.75, 2.5)], 36)
        parts.append((v, f, 'steel'))
        v, f = turned([(s * 6.5, 2.6), (s * 6.55, 4.6), (s * 6.75, 5.15), (s * 7.25, 5.65), (s * 7.9, 5.85), (s * 10.6, 5.85), (s * 11.25, 5.65), (s * 11.75, 5.15), (s * 11.95, 4.6), (s * 11.98, 3.75), (s * 11.80, 3.62), (s * 11.78, 1.0)], 72, shape=hexa)
        parts.append((v, f, 'rubber'))
    return piece('dumbbell', parts)


def kettlebell():
    rows = []
    for t in np.linspace(0, math.pi, 30):
        y, r = math.cos(t), math.sin(t)
        # A little wider than tall, with a flat base.
        Y = max(y * 7.9, -7.2)
        rows.append([(8.25 * r * math.cos(a), -12.8 + Y, 8.25 * r * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 48, endpoint=False)])
    parts = [(*grid(rows, close_u=True), 'iron')]
    P = [(-5.2, -10.2, 0), (-6.15, -7.4, 0), (-6.45, -4.6, 0), (-6.0, -2.0, 0), (-4.5, -0.4, 0), (-2.2, 0.2, 0), (0, 0.3, 0)]
    P = P + [(-x, y, z) for x, y, z in P[-2::-1]]
    d = np.r_[0, np.cumsum([math.dist(a, b) for a, b in zip(P, P[1:])])]
    from scipy.interpolate import CubicSpline
    s = np.linspace(0, d[-1], 46)
    path = CubicSpline(d, np.array(P))(s)
    e = np.abs(s / d[-1] * 2 - 1)
    parts.append((*tube([tuple(p) for p in path], [1.62 + 0.75 * max(0, (k - 0.78) / 0.22) ** 2 for k in e], 20), 'iron'))
    return piece('kettlebell', parts)


def rbox(w, h, d, r, c, n=6):
    """A box with rounded edges, centred on c: (verts, faces)."""
    r = min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3)
    rows = []
    for k, (y, inset) in enumerate([(-h / 2, r)] + [(-h / 2 + r - r * math.cos(t), r - r * math.sin(t)) for t in np.linspace(0, math.pi / 2, n)][1:] + [(h / 2 - r + r * math.sin(t), r - r * math.cos(t)) for t in np.linspace(0, math.pi / 2, n)]):
        row = []
        for qx, qz, a0 in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
            for t in np.linspace(0, 90, n):
                a = math.radians(a0 + t)
                row.append((c[0] + qx * (w / 2 - r) + (r - inset) * math.cos(a), c[1] + y, c[2] + qz * (d / 2 - r) + (r - inset) * math.sin(a)))
        rows.append(row)
    return grid(rows, close_u=True, caps=(True, True))


def leg(x0, y0, z0, x1, y1, z1, r0=1.7, r1=1.25):
    return tube([(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, z0 + (z1 - z0) * t) for t in np.linspace(0, 1, 6)], [r0 + (r1 - r0) * t for t in np.linspace(0, 1, 6)], 16)


def chair(p):
    h, d, w = p.get('h', 45), 44, p['w']
    x, zc, tall = p['x'], p.get('z', 0), p.get('tall', 45)
    parts = [(*rbox(w, 4.5, d, 1.9, (x + w / 2, h - 2.25, zc)), 'wood')]
    for lx, lz in ((3.5, 1), (w - 3.5, 1), (3.5, -1), (w - 3.5, -1)):
        out = -1.2 if lx < w / 2 else 1.2
        parts.append((*leg(x + lx, h - 4, zc + lz * (d / 2 - 4), x + lx + out, 0, zc + lz * (d / 2 - 2.6)), 'wood'))
    if p.get('back'):
        s = 1 if p['back'] > 0 else -1
        bx = x + w - 2.4 if s > 0 else x + 2.4
        for lz in (1, -1):
            parts.append((*leg(bx, h - 2, zc + lz * (d / 2 - 3.4), bx + s * 4.5, h + tall, zc + lz * (d / 2 - 3.4), 1.6, 1.3), 'wood'))
        v, f = rbox(2.6, 13, d - 3, 1.2, (bx + s * 3.6, h + tall - 7.5, zc))
        parts.append((v, f, 'wood'))
    return piece('chair', parts)


def chair_for(p, d):
    """The chair under him. When his thighs slope down from the seat (a leg stretched out) he sits on its
    front edge, so the chair stands that much further back."""
    a, h, back = (2 if d['view'] == 'front' else 0), p.get('h', 45), 0.0
    for u in d['unique']:
        j = u['j']
        hip = j['hip']
        front = 22 if a == 2 else p['x'] + p['w']
        if not (48 < hip[1] < 60 and p['x'] < hip[0] < p['x'] + p['w']):
            continue
        for k in ('knN', 'knF'):
            drop = (hip[1] - j[k][1]) / max(j[k][a] - hip[a], 1.0)  # cm down for each cm ahead
            if drop > 0.15:
                back = max(back, front - hip[a] - (hip[1] - 9.8 - (h - 1.0)) / drop)
    back = min(back, 19.0)
    # One hand on it, a weight hanging from the other: it stands on the free hand's side.
    down = {k for u in d['unique'] for k in u['held'] if k in ('hdN', 'hdF')}
    if len(down) == 1 and a == 0 and 'z' not in p and p['x'] < d['unique'][0]['j'][min(down)][0] < p['x'] + p['w']:
        p = {**p, 'z': d['unique'][0]['j'][min(down)][2]}
    return chair({**p, 'z': p.get('z', 0) - back} if a == 2 else {**p, 'x': p['x'] - back})


def wall(p, front):
    s = 1 if p.get('side', 1) > 0 else -1
    return piece('wall', [(*rbox(8, 236, 190, 0.8, (p['x'] + s * 4, 118, -20)), 'wall')])


def floor_mat(x0, x1, z0, z1, top=0.0, thick=0.8):
    return piece('mat', [(*rbox(x1 - x0, thick, z1 - z0, 0.38, ((x0 + x1) / 2, top - thick / 2, (z0 + z1) / 2), 5), 'mat')])


def place(ob, p, q):
    """Put a piece where the app's figure has it: p (cm) and q [x, y, z, w], in the app's space."""
    from mathutils import Quaternion
    ob.location = C3 @ Vector(p) * CM
    R = C3 @ Quaternion((q[3], q[0], q[1], q[2])).to_matrix() @ C3.inverted()
    ob.rotation_quaternion = R.to_quaternion()


def gear(spec, d, stage):
    import kit_gear
    return kit_gear.on_stage(d, stage)


MAKERS = {'db': dumbbell, 'kb': kettlebell}
PROPS = {'chair': chair_for}
# Everything he holds on to, lies on or pulls at is worked out together, for the whole move (kit_gear.py).
MOVING = {k: gear for k in ('db', 'kb', 'bb', 'ez', 'bar', 'dip', 'rack', 'smith', 'bench', 'box', 'table', 'door', 'band', 'towel', 'cable', 'rope', 'handle', 'latbar', 'machine', 'ball', 'bike', 'rower', 'treadmill')}
