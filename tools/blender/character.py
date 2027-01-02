"""Builds the exercise figure: a realistic athlete in a training top, shorts and trainers, ready to take
the app's baked poses (posing.py).

  python character.py <human_base_meshes_bundle.blend> <out.blend>

The body is Blender Studio's "Realistic Male" human base mesh (CC0, see ASSETS.md), made the app
figure's segment lengths (rig.py) and given a skeleton with a bending spine, shoulder blades, twist
bones, toes and fingers. Clothes, shoes, hair, eyes and every material are made here (garments.py,
hair.py, looks.py).
"""
import json
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import garments  # noqa: E402
import hair  # noqa: E402
import looks  # noqa: E402
import posing  # noqa: E402
import shoes  # noqa: E402

BODY = 'GEO-body_male_realistic'


def verts(me):
    a = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get('co', a)
    return a.reshape(-1, 3)


def set_verts(me, a):
    me.vertices.foreach_set('co', np.asarray(a, dtype=np.float32).ravel())
    me.update()


def link(ob, col=None):
    (col or bpy.context.scene.collection).objects.link(ob)
    return ob


def load_body(bundle):
    with bpy.data.libraries.load(bundle) as (src, dst):
        dst.objects = [n for n in src.objects if n.startswith(BODY)]
    obs = {o.name[len(BODY):] or 'body': o for o in dst.objects}
    body = obs['body']
    out = [link(body)]
    off = body.location.copy()
    for k in ('.eye.L', '.eye.R'):
        out.append(link(obs[k]))
    for o in out:
        m = Matrix.Scale(posing.SIZE, 4) @ Matrix.Translation(-off) @ (Matrix.Translation(o.location) @ o.rotation_euler.to_matrix().to_4x4() @ Matrix.Diagonal((*o.scale, 1)))
        # The bundle's objects aren't rotated or scaled; only the body's size changes here.
        o.data.transform(m)
        o.parent = None
        o.matrix_parent_inverse.identity()
        o.location = (0, 0, 0)
        o.rotation_euler = (0, 0, 0)
        o.scale = (1, 1, 1)
    # The mesh is the same on both sides; make it exactly so.
    me = body.data
    co = verts(me)
    kd = KDTree(len(co))
    for i, p in enumerate(co):
        kd.insert(p, i)
    kd.balance()
    pair = np.array([kd.find((-p[0], p[1], p[2]))[1] for p in co])
    far = np.linalg.norm(co[pair] - co * (-1, 1, 1), axis=1)
    print(f'symmetry: {far.max() * 1000:.1f} mm at most, {(far > 0.001).sum()} points over 1 mm, {len(co) - len(set(pair))} paired twice')
    assert far.max() < 0.008 and len(co) - len(set(pair)) < 20
    m = co[pair] * (-1, 1, 1)
    set_verts(me, (co + m) / 2)
    return body, out[1:], pair


def build_rig(R, name='bones'):
    arm = bpy.data.armatures.new(name)
    ob = link(bpy.data.objects.new(name, arm))
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode='EDIT')
    for b, (h, t) in posing.bones(R).items():
        e = arm.edit_bones.new(b)
        e.head, e.tail = h, t
    bpy.ops.object.mode_set(mode='OBJECT')
    return ob


def heat_weights(body, rig, pair):
    """Skin weights by bone heat, tidied: the head and hands rigid, both sides the same, smoothed."""
    bpy.ops.object.select_all(action='DESELECT')
    body.select_set(True)
    rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    levels = [(m, m.show_viewport, m.show_render) for m in body.modifiers]
    for m, *_ in levels:
        m.show_viewport = False
    bpy.ops.object.parent_set(type='ARMATURE_AUTO')
    for m, v, r in levels:
        m.show_viewport, m.show_render = v, r
    names = [g.name for g in body.vertex_groups]
    W = np.zeros((len(body.data.vertices), len(names)))
    for v in body.data.vertices:
        for g in v.groups:
            W[v.index, g.group] = g.weight
    lost = np.where(W.sum(1) < 1e-4)[0]
    print('heat weights:', len(names), 'bones,', len(lost), 'points without')
    return names, W, lost


def neighbours(me):
    n = len(me.vertices)
    e = np.empty(len(me.edges) * 2, dtype=np.int64)
    me.edges.foreach_get('vertices', e)
    e = e.reshape(-1, 2)
    a = np.concatenate([e[:, 0], e[:, 1]])
    b = np.concatenate([e[:, 1], e[:, 0]])
    return a, b, np.bincount(a, minlength=n).astype(float)


def smooth_field(nb, X, rounds, k=0.5, mask=None):
    a, b, deg = nb
    for _ in range(rounds):
        s = np.zeros_like(X)
        np.add.at(s, a, X[b])
        Y = s / deg.reshape(-1, *([1] * (X.ndim - 1)))
        kk = k if mask is None else k * mask.reshape(-1, *([1] * (X.ndim - 1)))
        X = X * (1 - kk) + Y * kk
    return X


def tidy(body, names, W, lost, pair, R):
    me = body.data
    co = verts(me)
    nb = neighbours(me)
    ix = {n: i for i, n in enumerate(names)}
    # Points the heat missed take their neighbours'.
    bad = np.zeros(len(co), bool)
    bad[lost] = True
    for _ in range(60):
        if not bad.any():
            break
        s = np.zeros_like(W)
        np.add.at(s, nb[0], W[nb[1]])
        ok = bad & (s.sum(1) > 1e-4)
        W[ok] = s[ok] / s[ok].sum(1, keepdims=True)
        bad &= ~ok
    # The skull, the face and the ears move as one.
    zc = R.spine[6].z
    jaw = np.clip((co[:, 2] - (zc - 0.004)) / 0.022, 0, 1)
    ahead = np.clip((-co[:, 1] - 0.02) / 0.05, 0, 1)
    skull = np.clip((co[:, 2] - (R.spine[7].z - 0.012)) / 0.03, 0, 1)
    w = np.maximum(skull, jaw * ahead)
    w = w * w * (3 - 2 * w)
    w[np.abs(co[:, 0]) > 0.11 * posing.SIZE] = 0
    W = W * (1 - w[:, None])
    W[:, ix['head']] += w
    # A hand moves its palm as one piece; the arm's last bit follows it smoothly.
    W = smooth_field(nb, W, 3, 0.5)
    # Both sides the same.
    swap = [ix[n[:-1] + ('R' if n[-1] == 'L' else 'L')] if n[-2:] in ('.L', '.R') else ix[n] for n in names]
    W = (W + W[pair][:, swap]) / 2
    W[W < 0.004] = 0
    W /= W.sum(1, keepdims=True)
    return W


CREASE = math.radians(35)  # how steeply the crease of the hip runs down from front to back


def shoulders(co, names, W, R):
    """What's trunk and what's arm round the shoulder. Bone heat lets the chest's and the back's own skin
    follow the arm as far down as the ribs, so with the arms up he'd swell like a balloon. Here the arm
    takes over across a band a few centimeters wide at the armpit; the skin beside it goes partly with
    the shoulder blade, which comes up with the arm, and the rest stays on the ribs."""
    ix = {n: i for i, n in enumerate(names)}
    W = W.copy()
    step = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
    for s, sg in (('.L', 1), ('.R', -1)):
        x, y, z = co[:, 0] * sg, co[:, 1], co[:, 2]
        top, pit, el = R.J['shoulder' + s], R.J['shoulder' + s] + Vector((-0.016 * sg, 0, -0.085)), R.J['elbow' + s]
        # Where trunk meets arm, as the arms hang: up from the armpit to the shoulder's tip, and down
        # from it in the gap between the ribs and the arm.
        slope = 0.55 * (abs(el.x) - abs(top.x)) / (top.z - el.z)
        line = np.where(z > pit.z, abs(pit.x) + (z - pit.z) * (abs(top.x) - 0.004 - abs(pit.x)) / (top.z - pit.z), abs(pit.x) + (pit.z - z) * slope)
        wide = np.interp(z, [pit.z - 0.12, pit.z, top.z, top.z + 0.05], [0.014, 0.024, 0.034, 0.04])
        most = step(-1, 1, (x - line) / wide)
        arms = [ix[f'ua{k}{s}'] for k in (1, 2, 3)]
        have = W[:, arms].sum(1)
        keep = np.minimum(have, most)
        W[:, arms] *= (keep / np.maximum(have, 1e-9))[:, None]
        loose = have - keep
        # The blade's share: whatever's near the armpit, more behind (the blade itself) than in front.
        near = step(0.13, 0.0, line - x) * step(pit.z - 0.13, pit.z + 0.02, z)
        blade = loose * near * np.interp(y, [-0.08, 0.02, 0.10], [0.45, 0.5, 0.75])
        W[:, ix['clav' + s]] += blade
        W[:, ix['ribs']] += loose - blade
    return W / W.sum(1, keepdims=True)


def hips(co, names, W, R):
    """What's trunk and what's thigh round the hip. Bone heat lets the side of the hip follow the thigh up
    to the waist; in a deep bend that skin swings back into the seat and crumples, and everything worn
    over it with it. Here the thigh takes over at the crease: high in front where it folds, across the
    hip joint at the side, and down at the seat's lower edge behind, where it stretches over a hand's
    breadth."""
    ix = {n: i for i, n in enumerate(names)}
    W = W.copy()
    step = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
    for s, sg in (('.L', 1), ('.R', -1)):
        h = np.array(R.J['hip' + s])
        x, y, z = (co[:, 0] - h[0]) * sg, co[:, 1] - h[1], co[:, 2] - h[2]
        # How far below the crease, which slopes down toward the back.
        under = -z * math.cos(CREASE) - y * math.sin(CREASE)
        behind = step(-0.05, 0.06, y)
        most = step(-0.030 - 0.040 * behind, 0.035 + 0.060 * behind, under)
        legs = [ix[f'th{k}{s}'] for k in (1, 2)]
        have = W[:, legs].sum(1)
        both = have + W[:, ix['pelvis']]
        # Between the legs, where left meets right, it's as it was.
        mine = step(0.01, 0.04, co[:, 0] * sg)
        want = have + (both * most - have) * mine * (z < 0.25) * (z > -0.25)
        k = want / np.maximum(have, 1e-9)
        W[:, legs] = np.where((have > 0.02)[:, None], W[:, legs] * k[:, None], W[:, legs])
        W[:, ix['th1' + s]] += np.where(have > 0.02, 0, want - have)
        W[:, ix['pelvis']] += have - want
    W = np.maximum(W, 0)
    return W / W.sum(1, keepdims=True)


def write_weights(ob, names, W):
    for g in list(ob.vertex_groups):
        ob.vertex_groups.remove(g)
    for i, n in enumerate(names):
        g = ob.vertex_groups.new(name=n)
        col = W[:, i]
        nz = np.nonzero(col)[0]
        q = np.round(col[nz], 4)
        for val in np.unique(q):
            g.add([int(x) for x in nz[q == val]], float(val), 'REPLACE')


def fit(co, names, W, R):
    """The mesh moved to the app's segment lengths: each point by its bones' fit, blended."""
    P = np.c_[co, np.ones(len(co))]
    out = np.zeros_like(co)
    for i, n in enumerate(names):
        m = np.array(posing.fit_map(R, n))[:3]
        out += W[:, i:i + 1] * (P @ m.T)
    return out


def skin_modifiers(ob, rig, smooth=True):
    """Armature (volume kept round the twists), with a pass that eases the creases it leaves."""
    m = ob.modifiers.new('bones', 'ARMATURE')
    m.object = rig
    m.use_deform_preserve_volume = True
    return m


def attribute(me, name, v):
    v = np.asarray(v, dtype=np.float32)
    kind = 'FLOAT_VECTOR' if v.ndim == 2 else 'FLOAT'
    a = me.attributes.get(name) or me.attributes.new(name, kind, 'POINT')
    a.data.foreach_set('vector' if v.ndim == 2 else 'value', v.ravel())


def read(me, name, vector=False):
    a = np.empty(len(me.vertices) * (3 if vector else 1), np.float32)
    me.attributes[name].data.foreach_get('vector' if vector else 'value', a)
    return a.reshape(-1, 3).astype(float) if vector else a.astype(float)


def rest_surface(body, names, level):
    """The body's surface at rest, subdivided: points, faces, bone weights, raw points, normals."""
    keep = [(m, m.show_viewport) for m in body.modifiers]
    lv = None
    for m, _ in keep:
        m.show_viewport = m.type == 'MULTIRES'
        if m.type == 'MULTIRES':
            lv = (m, m.levels)
            m.levels = level
    bpy.context.view_layer.update()
    ev = body.evaluated_get(bpy.context.evaluated_depsgraph_get())
    me = ev.to_mesh()
    P = verts(me)
    F = [tuple(p.vertices) for p in me.polygons]
    W = np.zeros((len(P), len(names)))
    for v in me.vertices:
        for g in v.groups:
            if g.group < len(names):
                W[v.index, g.group] = g.weight
    W /= W.sum(1, keepdims=True)
    raw = read(me, 'raw', True)
    n = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get('normal', n)
    ev.to_mesh_clear()
    for m, v in keep:
        m.show_viewport = v
    lv[0].levels = lv[1]
    return P, F, W, raw, n.reshape(-1, 3)


def skin_details(body):
    """What the skin's material reads: where the face is, warmer spots, the scalp, the nails."""
    me = body.data
    raw = read(me, 'raw', True)
    n = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get('normal', n)
    n = n.reshape(-1, 3)
    nb = neighbours(me)
    st = hair.smooth
    face = st(0.25, -0.15, n[:, 1]) * st(143.5, 145.5, raw[:, 2]) * (np.abs(raw[:, 0]) < 11) * (raw[:, 1] < -2)
    warm = np.zeros(len(raw))
    for k, r in (('elbow', 5.0), ('knee', 7.0)):
        c = np.array(posing.JOINTS[k]) + (0, 4.0 if k == 'elbow' else -5.0, 0)
        for sg in (1, -1):
            warm = np.maximum(warm, 0.80 * np.exp(-(np.linalg.norm(raw - c * (sg, 1, 1), axis=1) / r) ** 2))
    for f in posing.FINGERS:
        for i, p in enumerate(posing.JOINTS[f]):
            for sg in (1, -1):
                d = np.linalg.norm(raw - np.array(p) * (sg, 1, 1), axis=1)
                warm = np.maximum(warm, (0.95 if i == 0 else 0.75 if i == 1 else 0.85 if i == 3 else 0.5) * np.exp(-(d / 1.3) ** 2))
    ids = np.zeros(len(me.polygons), int)
    me.attributes['.sculpt_face_set'].data.foreach_get('value', ids)
    nail = np.zeros(len(raw))
    sizes = {s: (ids == s).sum() for s in np.unique(ids)}
    for p, s in zip(me.polygons, ids):
        if sizes[s] <= 9 and raw[p.vertices[0], 2] > 60:
            nail[list(p.vertices)] = 1
    sc = hair.scalp(raw) * (raw[:, 2] > 149) * (np.abs(raw[:, 0]) < 9.5)
    for k, v in (('face', face), ('warm', smooth_field(nb, warm, 1)), ('nail', smooth_field(nb, nail, 1, 0.3)), ('scalp', smooth_field(nb, sc, 1)), ('glow', 0 * sc), ('fibre', 0 * sc), ('along', 0 * sc)):
        attribute(me, k, v)


def dress(body, eyes, rig, R):
    """Clothes, shoes, hair and every material."""
    names = [g.name for g in body.vertex_groups if g.name != 'tuck']
    P, F, W, raw, N = rest_surface(body, names, 2)
    skin_details(body)
    body.data.materials.clear()
    body.data.materials.append(looks.skin())
    made = {}
    shirt, w = garments.make_shirt(P, F, W, names, R)
    write_weights(shirt, names, w)
    shorts, w2 = garments.make_shorts(P, F, W, names, R)
    write_weights(shorts, names, w2)
    for ob, mat in ((shirt, looks.cloth('shirt', (looks.SHIRT,) * 3, aov='shirt', collar=True, sheen=0.22)), (shorts, looks.cloth('shorts', (0.040, 0.043, 0.050), hem=0.018))):
        attribute(ob.data, 'cut', verts(ob.data))
        for k in ('glow', 'fibre', 'along'):
            attribute(ob.data, k, np.zeros(len(ob.data.vertices)))
        ob.data.materials.append(mat)
        t = ob.modifiers.new('hem', 'SOLIDIFY')
        t.thickness, t.offset = 0.0016, -1
        t.show_viewport = False
        s = ob.modifiers.new('fine', 'SUBSURF')
        s.levels, s.render_levels = 0, 1
        s.show_viewport = False
    M = looks.shoe_materials()
    for s in 'LR':
        so, w3 = garments.make_sock(P, F, W, names, R, s)
        write_weights(so, names, w3)
        attribute(so.data, 'cut', verts(so.data))
        so.data.materials.append(bpy.data.materials.get('sock') or looks.sock())
        skin_modifiers(so, rig)
        sh = shoes.build(R, s, M)
        skin_modifiers(sh, rig)
        q = sh.modifiers.new('fine', 'SUBSURF')
        q.levels, q.render_levels = 0, 1
    # Head: hair, brows, lashes, eyes.
    T = np.array([(f[0], f[i], f[i + 1]) for f in F for i in range(1, len(f) - 1)])
    head = raw[T[:, 0], 2] > 144.5
    th = T[head & (np.abs(raw[T[:, 0], 0]) < 12)]
    used = np.unique(th)
    re = np.full(len(P), -1)
    re[used] = np.arange(len(used))
    hp, ht, hn = P[used], re[th], N[used]
    hm = looks.hair_material()
    parts = [hair.grow(R, hp, ht, hn, hm)]
    hit = hair.face_rays(R, hp, ht)
    parts.append(hair.brows(R, hit, hm))
    em = looks.eye()
    sides = []
    for e in eyes:
        co = verts(e.data)
        lo, hi = co.min(0), co.max(0)
        c, r = (lo + hi) / 2, (hi - lo).mean() / 2
        attribute(e.data, 'eye', (co - c) / r * (1, -1, 1))
        for p in e.data.polygons:
            p.use_smooth = True
        e.data.materials.clear()
        e.data.materials.append(em)
        q = e.modifiers.new('fine', 'SUBSURF')
        q.levels, q.render_levels = 0, 2
        sides.append((1 if c[0] > 0 else -1, (c, r)))
        # The eyes turn in the head (render.py), so they ride it rather than being skinned to it.
        for m in [m for m in e.modifiers if m.type == 'ARMATURE']:
            e.modifiers.remove(m)
        e['eye'] = [float(v) for v in c]
        parts.append(e)
    parts.append(hair.lashes(R, hit, sides, hm))
    for o in parts:
        o.rotation_mode = 'QUATERNION'
        o['rides'] = 'head'
    hide_covered(body, shirt, shorts, R)


UNDER = 0.025  # skin further than this inside the top's hem, its collar or a sleeve's end isn't drawn (m)
UP_LEG = (0.060, 0.160)  # nor this far up a leg of the shorts, in front and behind: it stands off a bent thigh, and you can see in (m)


def hide_covered(body, shirt, shorts, R):
    """The skin well inside the clothes and shoes isn't drawn: nothing can show through a fold."""
    me = body.data
    co = verts(me)
    far = np.zeros(len(co))
    for ob in (shirt, shorts):
        g = ob.data
        bvh = BVHTree.FromPolygons([tuple(p) for p in verts(g)], [tuple(p.vertices) for p in g.polygons])
        edge = np.minimum(read(g, 'from_hem'), read(g, 'from_neck')) if 'from_neck' in g.attributes else np.minimum(read(g, 'from_hem'), read(g, 'from_waist') + 1)
        for i, p in enumerate(co):
            loc, nor, f, d = bvh.find_nearest(p, 0.045)
            if loc is None:
                continue
            e = np.mean([edge[v] for v in g.polygons[f].vertices])
            if (Vector(p) - loc).dot(nor) < 0.001 and e > (UNDER if ob is shirt else UP_LEG[0] + (UP_LEG[1] - UP_LEG[0]) * min(1, max(0, p[1] / 0.04 + 0.5))):
                far[i] = 1
    # Where the top and the shorts meet his skin is all there: the two can part as he bends.
    far[(co[:, 2] > R.hip_mid.z + 0.03) & (co[:, 2] < R.hip_mid.z + 0.15)] = 0
    for s in 'LR':
        an = np.array(R.J['ankle.' + s])
        d = co - an
        far[(np.linalg.norm(d[:, :2], axis=1) < 0.25) & (d[:, 2] < 0.046)] = 1
    g = body.vertex_groups.new(name='covered')
    g.add([int(i) for i in np.nonzero(far)[0]], 1.0, 'REPLACE')
    m = body.modifiers.new('covered', 'MASK')
    m.vertex_group = 'covered'
    m.invert_vertex_group = True
    m.threshold = 0.99
    m.show_viewport = False
    print('covered by clothes:', int(far.sum()), 'of', len(co), 'points')


def build(bundle):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    body, eyes, pair = load_body(bundle)
    R0 = posing.Rest(False)
    rig0 = build_rig(R0, 'bones0')
    names, W, lost = heat_weights(body, rig0, pair)
    body.parent = None
    for m in [m for m in body.modifiers if m.type == 'ARMATURE']:
        body.modifiers.remove(m)
    bpy.data.objects.remove(rig0)
    W = tidy(body, names, W, lost, pair, R0)
    R = posing.Rest(True)
    raw = verts(body.data) / (posing.SIZE * posing.CM)
    attribute(body.data, 'raw', raw)
    # A friendly mouth: its corners a little up and out, the cheeks with them.
    q = raw.copy()
    for sg in (1, -1):
        d = np.linalg.norm((raw - (sg * 3.15, -13.6, 150.1)) / (1.5, 2.6, 1.15), axis=1)
        k = np.exp(-d ** 2)[:, None]
        q += k * np.array([sg * 0.14, 0.10, 0.27])
        d = np.linalg.norm((raw - (sg * 4.1, -12.6, 153.6)) / (1.7, 3.0, 1.5), axis=1)
        q += np.exp(-d ** 2)[:, None] * np.array([sg * 0.05, -0.10, 0.12])
    # Calm and focused: the brows a little lower and closer, the lids relaxed over the eyes.
    for sg in (1, -1):
        for at, size, move in (((1.7, -13.9, 158.9), (1.5, 2.5, 1.0), (-0.07, 0.03, -0.17)), ((3.9, -13.0, 159.5), (1.7, 2.5, 0.9), (0, 0.02, -0.07)),
                               ((3.35, -13.1, 158.0), (1.7, 1.6, 0.42), (0, -0.01, -0.17)), ((3.3, -13.0, 156.75), (1.6, 1.6, 0.42), (0, -0.01, 0.055))):
            d = np.linalg.norm((raw - np.array(at) * (sg, 1, 1)) / size, axis=1)
            q += np.exp(-d ** 2)[:, None] * np.array(move) * (sg, 1, 1)
    set_verts(body.data, q * (posing.SIZE * posing.CM))
    # Under the shorts he's smooth, as if in a liner.
    g = np.clip(1.25 - np.linalg.norm((raw - (0, -7.5, 78.5)) / (7.5, 8.5, 8.0), axis=1), 0, 1)
    set_verts(body.data, smooth_field(neighbours(body.data), verts(body.data), 60, 0.6, mask=np.minimum(1, g * 2)))
    set_verts(body.data, fit(verts(body.data), names, W, R))
    for e in eyes:
        m = R.maps['head']
        e.data.transform(m)
    near = neighbours(body.data)
    co = verts(body.data)
    W = smooth_field(near, hips(co, names, W, R), 6, 0.5, mask=np.clip((R.hip_mid.z + 0.22 - co[:, 2]) / 0.04, 0, 1) * np.clip((co[:, 2] - R.hip_mid.z + 0.26) / 0.04, 0, 1))
    write_weights(body, names, smooth_field(near, shoulders(co, names, W, R), 2, 0.5))
    rig = build_rig(R)
    body.name = 'body'
    a = skin_modifiers(body, rig)
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.modifier_move_to_index(modifier=a.name, index=0)
    c = body.modifiers.new('ease', 'CORRECTIVE_SMOOTH')
    c.iterations = 12
    c.factor = 0.5
    c.use_only_smooth = False
    c.rest_source = 'ORCO'
    bpy.ops.object.modifier_move_to_index(modifier=c.name, index=1)
    # Skin that would show through the top is drawn a little deeper (render.py sets where, per picture).
    body.vertex_groups.new(name='tuck')
    t = body.modifiers.new('tuck', 'DISPLACE')
    t.direction, t.mid_level, t.strength = 'NORMAL', 0.0, -0.02
    t.vertex_group = 'tuck'
    t.show_viewport = False
    bpy.ops.object.modifier_move_to_index(modifier=t.name, index=2)
    for m in body.modifiers:
        if m.type == 'MULTIRES':
            m.levels = 1
            m.render_levels = 2
    for p in body.data.polygons:
        p.use_smooth = True
    for e in eyes:
        e.name = 'eye' + e.name[-2:]
        g = e.vertex_groups.new(name='head')
        g.add(range(len(e.data.vertices)), 1.0, 'REPLACE')
        skin_modifiers(e, rig)
    dress(body, eyes, rig, R)
    return body, eyes, rig, R


def pose_rig(rig, S):
    """Put the rig's bones where posing.Body.solve says."""
    for n, m in S.items():
        pb = rig.pose.bones[n]
        pb.rotation_mode = 'QUATERNION'
        rest = pb.bone.matrix_local
        pb.matrix_basis = rest.inverted() @ m @ rest


if __name__ == '__main__':
    a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    build(a[0])
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(a[1]), compress=True)
