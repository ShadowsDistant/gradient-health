"""The exercise figure's rig in Blender: the same joints and segment lengths as the app's figure
(src/engine/pose.js L, src/engine/figure3d.js SH_W and HIP_W), so a pose solved here is a pose the
app can draw.

Bones (N and F are the app's near and far limbs; +Y runs along each bone, +Z is its front):

  pelvis          the root, at the hip centre
  chest           the trunk from the hip centre to the neck. It turns about its own length only (the
                  app's trunk is one rigid piece that twists between pelvis and chest)
  head            the head's centre, from the chest
  clav.N/F        the shoulder joints; they slide a few centimetres (the shoulder blade's give)
  ua, fa, hd      upper arm (29), forearm (25), hand
  th, sn, ft      thigh (43), shin (42), foot

Each arm and leg has an IK constraint on its second bone (chain of two) with a pole target for the
elbow or knee, and a control ("ik.hdN", "ik.anN"...) under a pivot ("piv.hdN"...) that a planted hand
or foot turns about. The hand or foot copies the pivot's rotation while its limb is planted. Elbows
and knees are hinges: they bend about one axis only, between straight and 150 degrees. The ranges of
the other joints are in LIMITS (degrees); bake.py measures every solved pose against them.

The app's space is centimetres with +Y up; Blender's is +Z up: (x, y, z) -> (x, -z, y).
"""
import json
import math
import os

import bpy
from mathutils import Matrix, Vector, Quaternion

LEN = {'torso': 50.0, 'ua': 29.0, 'fa': 25.0, 'hand': 7.0, 'th': 43.0, 'sn': 42.0, 'foot': 16.0, 'shoulder': 18.0, 'hip': 8.5}
SIDES = ('N', 'F')
LIMBS = ('hdN', 'hdF', 'anN', 'anF')

# Normal ranges of motion (degrees): tools/blender/limits.json, which test/form.mjs reads too.
LIMITS = {k: v for k, v in json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'limits.json'))).items() if not k.startswith('$')}

C3 = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0)))  # app -> Blender
C3I = C3.inverted()


def to_b(v):
    return Vector((v[0], -v[2], v[1]))


def to_a(v):
    return (v[0], v[2], -v[1])


def q_app(q):
    """An app quaternion [x, y, z, w] as a mathutils Quaternion."""
    return Quaternion((q[3], q[0], q[1], q[2]))


def q_out(q):
    return [q.x, q.y, q.z, q.w]


def mat_b(p_app, q):
    """Blender world matrix of a part at app point p with app rotation q (a mathutils Quaternion)."""
    m = (C3 @ q.to_matrix()).to_4x4()
    m.translation = to_b(p_app)
    return m


def frame(y, z):
    """Rotation whose +Y is y and whose +Z is as near z as it can be (the app's frameQ)."""
    Y = Vector(y).normalized()
    Z = Vector(z) - Y * Vector(z).dot(Y)
    if Z.length < 1e-6:
        Z = Vector((1, 0, 0)) if abs(Y.x) < 0.9 else Vector((0, 1, 0))
        Z = Z - Y * Z.dot(Y)
    Z.normalize()
    X = Y.cross(Z)
    return Matrix((X, Y, Z)).transposed().to_quaternion()


# Rest frames in the app's space (the figure stands facing +Z, its left at +X).
Q_ID = Quaternion((1, 0, 0, 0))
Q_DOWN = frame((0, -1, 0), (0, 0, 1))   # arms and legs hang
Q_FOOT = frame((0, 0, 1), (0, 1, 0))    # toes forward, the foot's top up
HIP0 = (0.0, 93.0, 0.0)
HEAD0 = (0.0, 67.5, 0.8)                # the head's centre from the hip, in the chest's axes


def x_of(side, n_right):
    """Which side of the body (+1: the figure's left, the meshes' +X) limb N or F is on."""
    left = (side == 'N') != bool(n_right)
    return 1.0 if left else -1.0


class Rig:
    def __init__(self, n_right):
        self.n_right = bool(n_right)
        self.rest = {}       # bone -> rest matrix (Blender, armature space)
        self.parent = {}
        self.ob = None
        self.ctl = {}        # limb -> {'piv', 'ik', 'pole'}
        self._build()

    # ------------------------------------------------------------------ building
    def _bone(self, eb, name, p_app, q, length, parent=None, connect=False):
        b = eb.new(name)
        head = to_b(p_app)
        y = C3 @ (q @ Vector((0, 1, 0)))
        z = C3 @ (q @ Vector((0, 0, 1)))
        b.head = head
        b.tail = head + y * length
        b.align_roll(z)
        if parent:
            b.parent = eb[parent]
            b.use_connect = connect
        self.parent[name] = parent
        return b

    def _build(self):
        scene = bpy.context.scene
        arm = bpy.data.armatures.new('figure')
        ob = bpy.data.objects.new('figure', arm)
        scene.collection.objects.link(ob)
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.mode_set(mode='EDIT')
        eb = arm.edit_bones
        hip = Vector(HIP0)
        self._bone(eb, 'pelvis', hip, Q_ID, 12)
        self._bone(eb, 'chest', hip, Q_ID, LEN['torso'], 'pelvis')
        self._bone(eb, 'head', hip + Vector(HEAD0), Q_ID, 10, 'chest')
        for s in SIDES:
            x = x_of(s, self.n_right)
            sh = hip + Vector((x * LEN['shoulder'], LEN['torso'], 0))
            self._bone(eb, 'clav.' + s, sh, Q_ID, 4, 'chest')
            self._bone(eb, 'ua.' + s, sh, Q_DOWN, LEN['ua'], 'clav.' + s)
            el = sh + Vector((0, -LEN['ua'], 0))
            self._bone(eb, 'fa.' + s, el, Q_DOWN, LEN['fa'], 'ua.' + s, True)
            wr = el + Vector((0, -LEN['fa'], 0))
            self._bone(eb, 'hd.' + s, wr, Q_DOWN, LEN['hand'], 'fa.' + s, True)
            hp = hip + Vector((x * LEN['hip'], 0, 0))
            self._bone(eb, 'th.' + s, hp, Q_DOWN, LEN['th'], 'pelvis')
            kn = hp + Vector((0, -LEN['th'], 0))
            self._bone(eb, 'sn.' + s, kn, Q_DOWN, LEN['sn'], 'th.' + s, True)
            an = kn + Vector((0, -LEN['sn'], 0))
            self._bone(eb, 'ft.' + s, an, Q_FOOT, LEN['foot'], 'sn.' + s)
        bpy.ops.object.mode_set(mode='POSE')
        self.ob = ob
        for b in arm.bones:
            self.rest[b.name] = b.matrix_local.copy()
        for pb in ob.pose.bones:
            pb.rotation_mode = 'QUATERNION'
        # The trunk twists about its own length only; the shoulder joints only slide.
        chest = ob.pose.bones['chest']
        chest.lock_rotation[0] = chest.lock_rotation[2] = True
        tw = chest.constraints.new('LIMIT_ROTATION')
        tw.owner_space = 'LOCAL'
        tw.use_limit_y = True
        tw.min_y, tw.max_y = -math.radians(LIMITS['trunk_twist']), math.radians(LIMITS['trunk_twist'])
        tw.use_limit_x = tw.use_limit_z = True
        tw.min_x = tw.max_x = tw.min_z = tw.max_z = 0.0
        for s in SIDES:
            give = ob.pose.bones['clav.' + s].constraints.new('LIMIT_LOCATION')
            give.owner_space = 'LOCAL'
            for ax in 'xyz':
                setattr(give, 'use_min_' + ax, True)
                setattr(give, 'use_max_' + ax, True)
                setattr(give, 'min_' + ax, -6.0)
                setattr(give, 'max_' + ax, 6.0)
        # Arms and legs: a hinge in the middle, IK with a pole target, the end copying its pivot.
        for limb in LIMBS:
            s = limb[-1]
            arm_limb = limb[0] == 'h'
            mid = ob.pose.bones[('fa.' if arm_limb else 'sn.') + s]
            end = ob.pose.bones[('hd.' if arm_limb else 'ft.') + s]
            mid.lock_ik_y = mid.lock_ik_z = True
            mid.use_ik_limit_x = True
            lo, hi = LIMITS['elbow'] if arm_limb else LIMITS['knee']
            # An elbow folds toward the upper arm's front (+X turn), a knee toward the thigh's back.
            mid.ik_min_x, mid.ik_max_x = (math.radians(lo), math.radians(hi)) if arm_limb else (-math.radians(hi), -math.radians(lo))
            piv = bpy.data.objects.new('piv.' + limb, None)
            ik = bpy.data.objects.new('ik.' + limb, None)
            pole = bpy.data.objects.new('pole.' + limb, None)
            for o in (piv, ik, pole):
                scene.collection.objects.link(o)
                o.empty_display_size = 4
            piv.rotation_mode = 'QUATERNION'
            ik.parent = piv
            c = mid.constraints.new('IK')
            c.name = 'IK'
            c.target = ik
            c.pole_target = pole
            c.chain_count = 2
            c.iterations = 500
            c.use_stretch = False
            c.influence = 0.0
            r = end.constraints.new('COPY_ROTATION')
            r.name = 'Planted'
            r.target = piv
            r.influence = 0.0
            # With these bone rolls an elbow faces its pole target at -90 degrees, a knee at +90.
            c.pole_angle = math.radians(-90 if arm_limb else 90)
            self.ctl[limb] = {'piv': piv, 'ik': ik, 'pole': pole, 'ikc': c, 'rot': r, 'mid': mid, 'end': end}

    # ------------------------------------------------------------------ a pose from the app's numbers
    def world(self, st):
        """World matrices (Blender) of every bone for a pose `st` (state.py State)."""
        out = {}
        hip = Vector(st.hip)
        qp, qc = st.qp, st.qc
        out['pelvis'] = mat_b(hip, qp)
        out['chest'] = mat_b(hip, qc)
        out['head'] = mat_b(hip + qc @ Vector(st.head), st.qh)
        for s in SIDES:
            sh = hip + qc @ Vector(st.sh[s])
            out['clav.' + s] = mat_b(sh, qc)
            out['ua.' + s] = mat_b(sh, st.q['ua' + s])
            el = sh + st.q['ua' + s] @ Vector((0, LEN['ua'], 0))
            # The forearm bone is the elbow's hinge alone: the upper arm's axes swung to the forearm's
            # line. (How the forearm is turned about itself comes from the hand: bake.py's export.)
            fa_y = st.q['fa' + s] @ Vector((0, 1, 0))
            hinge = (st.q['ua' + s] @ Vector((0, 1, 0))).rotation_difference(fa_y) @ st.q['ua' + s]
            out['fa.' + s] = mat_b(el, hinge)
            wr = el + fa_y * LEN['fa']
            out['hd.' + s] = mat_b(wr, st.q['hd' + s])
            hp = hip + qp @ Vector((x_of(s, self.n_right) * LEN['hip'], 0, 0))
            out['th.' + s] = mat_b(hp, st.q['th' + s])
            kn = hp + st.q['th' + s] @ Vector((0, LEN['th'], 0))
            sn_y = st.q['sn' + s] @ Vector((0, 1, 0))
            hinge = (st.q['th' + s] @ Vector((0, 1, 0))).rotation_difference(sn_y) @ st.q['th' + s]
            out['sn.' + s] = mat_b(kn, hinge)
            an = kn + sn_y * LEN['sn']
            out['ft.' + s] = mat_b(an, st.q['ft' + s])
        return out

    def basis(self, world):
        """Each bone's own channels (location, rotation) for those world matrices."""
        out = {}
        for name, m in world.items():
            par = self.parent[name]
            if par:
                b = (world[par] @ self.rest[par].inverted() @ self.rest[name]).inverted() @ m
            else:
                b = self.rest[name].inverted() @ m
            out[name] = (b.translation.copy(), b.to_quaternion())
        return out
