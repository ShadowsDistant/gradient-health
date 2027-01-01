"""The rendered character's skeleton, and how it takes the app's baked poses.

The bakes (rig.py) give a pelvis, a rigid trunk, a head and four two-piece limbs. The character has
more: a spine of five bones, a neck of two, shoulder blades, twist bones in the arms and thighs, toes
and all fingers. This file says where his joints are in the mesh he's built from (JOINTS, before the
fit), and turns the app's joints for one picture (frames.mjs) into how far every bone moves the skin
from rest (`solve`). No bone hangs from another: each gets its own matrix, so a hand or a foot is
exactly where the bake puts it.

Blender space: metres, +Z up, facing -Y, his left at +X. The app's: centimetres, +Y up, facing +Z.
"""
import json
import math
import os

from mathutils import Matrix, Quaternion, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
CM = 0.01
LEN = {'torso': 50.0, 'ua': 29.0, 'fa': 25.0, 'th': 43.0, 'sn': 42.0, 'shoulder': 18.0, 'hip': 8.5}
C3 = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0)))  # app -> Blender
C3I = C3.inverted()
SIDES = ('L', 'R')
FINGERS = ('thumb', 'index', 'middle', 'ring', 'pinky')

# The joints in the base mesh (Blender Studio's realistic male body), centimetres, his left side.
# Fingers and the wrist come from the mesh's own face sets; the rest from its cross-sections.
SIZE = 1.03  # the whole body is made this much bigger first: 177 cm in his shoes
JOINTS = {
    'hip': (8.8, -0.6, 87.0), 'knee': (13.5, 0.9, 45.6), 'ankle': (17.0, 5.6, 7.9), 'ball': (21.9, -5.2, 2.0), 'toe': (24.4, -12.0, 1.6), 'heel': (16.6, 9.6, 2.0),
    'shoulder': (18.3, 1.0, 134.8), 'elbow': (29.5, 0.8, 108.9), 'wrist': (37.5, -6.2, 88.0), 'sc': (2.4, -4.6, 136.5), 'acromion': (17.6, 1.6, 139.0),
    'thumb': ((37.6, -8.2, 87.0), (36.8, -12.6, 84.3), (36.95, -15.5, 82.1), (36.9, -18.0, 80.8)),
    'index': ((39.9, -12.0, 82.2), (41.9, -14.6, 78.4), (42.0, -15.95, 76.1), (42.1, -17.3, 74.2)),
    'middle': ((40.9, -9.9, 81.2), (42.9, -12.2, 77.0), (43.2, -13.5, 74.1), (43.3, -15.0, 71.8)),
    'ring': ((40.8, -7.9, 80.6), (43.0, -9.7, 76.1), (42.8, -10.55, 73.5), (42.9, -11.7, 71.3)),
    'pinky': ((40.3, -5.9, 80.2), (42.1, -6.3, 75.9), (42.35, -6.25, 74.1), (42.6, -6.2, 72.1)),
}
# The spine's line through the middle of the body (x = 0): sacrum, lumbar, mid-back, upper back, the
# neck's base, mid-neck, the base of the skull, the crown.
SPINE = [(2.2, 92.0), (1.2, 101.0), (2.0, 109.5), (3.6, 118.5), (3.6, 128.5), (1.8, 138.6), (-0.4, 146.0), (-2.4, 152.5), (-4.0, 168.0)]
PALM_DIP = 8.0  # degrees: a flat palm's knuckles sit this much lower than its wrist
HIP_HAND = (22.6, 12.0, -5.5)  # cm from between his hips, out, up and forward: the wrist of a hand on a hip
PALM_UP = 0.9  # cm: a flat palm carries its wrist this much higher than the bakes' thin hand
GRIP = (7.9, 2.95)  # cm from the wrist along the hand and out of the palm: a held handle's middle
HEAD_C = (-4.3, 157.0)  # the head's middle (y, z): what the bakes call the head's centre


def frame(y, z):
    """A rotation matrix whose +Y is y and whose +Z is as near z as it can be (rig.py's frame)."""
    Y = Vector(y).normalized()
    Z = Vector(z) - Y * Vector(z).dot(Y)
    if Z.length < 1e-6:
        Z = Vector((1, 0, 0)) if abs(Y.x) < 0.9 else Vector((0, 1, 0))
        Z = Z - Y * Z.dot(Y)
    Z.normalize()
    X = Y.cross(Z)
    return Matrix((X, Y, Z)).transposed()


def at(rot, p):
    m = rot.to_4x4()
    m.translation = Vector(p)
    return m


def mirror(v):
    return Vector((-v[0], v[1], v[2]))


def smoothstep(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def about(p, rot):
    """The turn `rot` (3x3) about the point p, as a 4x4."""
    p = Vector(p)
    return Matrix.Translation(p) @ rot.to_4x4() @ Matrix.Translation(-p)


def twist_of(rot, axis):
    """How far `rot` (3x3) turns about the unit axis (its twist), radians in (-pi, pi]."""
    q = rot.to_quaternion()
    d = q.x * axis.x + q.y * axis.y + q.z * axis.z
    a = 2 * math.atan2(d, q.w)
    return (a + math.pi) % (2 * math.pi) - math.pi


def slerp_rot(a, b, t):
    qa, qb = a.to_quaternion(), b.to_quaternion()
    if qa.dot(qb) < 0:
        qb.negate()
    return qa.slerp(qb, t).to_matrix()


class Rest:
    """Where every joint is at rest and which way every bone faces there. Built from the base mesh's
    joints, before (fit=False) or after the fit to the app's segment lengths."""

    def __init__(self, fit):
        s = SIZE * CM
        J = {}
        for k, v in JOINTS.items():
            if isinstance(v[0], tuple):
                J[k + '.L'] = [Vector(p) * s for p in v]
                J[k + '.R'] = [mirror(p) for p in J[k + '.L']]
            else:
                J[k + '.L'] = Vector(v) * s
                J[k + '.R'] = mirror(J[k + '.L'])
        self.spine = [Vector((0, y, z)) * s for y, z in SPINE]
        self.head_c = Vector((0, HEAD_C[0], HEAD_C[1])) * s
        self.J = J
        self.maps = {}
        if fit:
            self._fit()
        self._frames()

    def _fit(self):
        """Move the joints to the app's segment lengths, keeping every bone's direction. Each bone's
        way from the old rest to the new (self.maps) is what reshapes the mesh."""
        J = self.J
        mid = lambda k: (J[k + '.L'] + J[k + '.R']) / 2
        hip0, sh0 = mid('hip'), mid('shoulder')
        up = (sh0 - hip0).normalized()
        k_t = LEN['torso'] * CM / (sh0 - hip0).length
        # The trunk: stretched along its own line from the hips; widths to the rig's joints.
        ku = Matrix.Identity(3) + (k_t - 1) * Matrix([[up[i] * up[j] for j in range(3)] for i in range(3)])
        trunk = lambda p: hip0 + ku @ (Vector(p) - hip0)
        for s in SIDES:
            sg = 1 if s == 'L' else -1
            old = {k: J[k + '.' + s].copy() for k in ('hip', 'knee', 'ankle', 'shoulder', 'elbow', 'wrist')}
            new = {}
            new['hip'] = hip0 + Vector((sg * LEN['hip'] * CM, 0, 0))
            new['knee'] = new['hip'] + (old['knee'] - old['hip']).normalized() * LEN['th'] * CM
            new['ankle'] = new['knee'] + (old['ankle'] - old['knee']).normalized() * LEN['sn'] * CM
            new['shoulder'] = trunk(sh0) + Vector((sg * LEN['shoulder'] * CM, 0, 0))
            new['elbow'] = new['shoulder'] + (old['elbow'] - old['shoulder']).normalized() * LEN['ua'] * CM
            new['wrist'] = new['elbow'] + (old['wrist'] - old['elbow']).normalized() * LEN['fa'] * CM

            def seg(a, b, a2, b2):
                d = (b - a).normalized()
                k = (b2 - a2).length / (b - a).length
                S = Matrix.Identity(3) + (k - 1) * Matrix([[d[i] * d[j] for j in range(3)] for i in range(3)])
                m = S.to_4x4()
                m.translation = a2 - S @ a
                return m
            self.maps['ua.' + s] = seg(old['shoulder'], old['elbow'], new['shoulder'], new['elbow'])
            self.maps['fa.' + s] = seg(old['elbow'], old['wrist'], new['elbow'], new['wrist'])
            self.maps['th.' + s] = seg(old['hip'], old['knee'], new['hip'], new['knee'])
            self.maps['sn.' + s] = seg(old['knee'], old['ankle'], new['knee'], new['ankle'])
            self.maps['hand.' + s] = Matrix.Translation(new['wrist'] - old['wrist'])
            self.maps['foot.' + s] = Matrix.Translation(new['ankle'] - old['ankle'])
            m = ku.to_4x4()
            m.translation = hip0 - ku @ hip0
            m2 = m.copy()
            m2.translation += new['shoulder'] - m @ old['shoulder']
            self.maps['clav.' + s] = m2
            for k in ('sc', 'acromion'):
                J[k + '.' + s] = (m if k == 'sc' else m2) @ J[k + '.' + s]
            for f in FINGERS:
                J[f + '.' + s] = [p + new['wrist'] - old['wrist'] for p in J[f + '.' + s]]
            for k in ('ball', 'toe', 'heel'):
                J[k + '.' + s] = J[k + '.' + s] + new['ankle'] - old['ankle']
            for k, v in new.items():
                J[k + '.' + s] = v
        self.maps['trunk'] = ku.to_4x4()
        self.maps['trunk'].translation = hip0 - ku @ hip0
        neck_old = self.spine[5]
        neck_new = self.maps['trunk'] @ neck_old
        self.maps['head'] = Matrix.Translation(neck_new - neck_old)
        self.spine = [self.maps['trunk'] @ p for p in self.spine[:6]] + [p + neck_new - neck_old for p in self.spine[6:]]
        self.head_c = self.head_c + neck_new - neck_old

    def _frames(self):
        J, F = self.J, {}
        mid = lambda k: (J[k + '.L'] + J[k + '.R']) / 2
        front = Vector((0, -1, 0))
        self.hip_mid, self.sh_mid = mid('hip'), mid('shoulder')
        trunk = frame(self.sh_mid - self.hip_mid, front)
        F['pelvis'] = at(trunk, self.hip_mid)
        F['ribs'] = at(trunk, self.sh_mid)
        F['head'] = at(frame((0, 0, 1), front), self.head_c)
        for s in SIDES:
            sg = 1 if s == 'L' else -1
            sh, el, wr = (J[k + '.' + s] for k in ('shoulder', 'elbow', 'wrist'))
            ua = (el - sh).normalized()
            fa = (wr - el).normalized()
            # The elbow's front: the way the forearm already bends at rest.
            uz = (fa - ua * fa.dot(ua)).normalized()
            F['ua.' + s] = at(frame(ua, uz), sh)
            hinge = ua.rotation_difference(fa).to_matrix() @ F['ua.' + s].to_3x3()
            F['el.' + s] = at(hinge, el)
            kn = [J[f + '.' + s][0] for f in FINGERS]
            hy = (kn[2] - wr).normalized()
            thumbward = (kn[1] - kn[4]).normalized()
            palm = hy.cross(thumbward) * sg
            F['hand.' + s] = at(frame(hy, palm), wr)
            hp, k, an = (J[q + '.' + s] for q in ('hip', 'knee', 'ankle'))
            th = (k - hp).normalized()
            sn = (an - k).normalized()
            out = math.radians(9) * sg
            kz = Vector((math.sin(out), -math.cos(out), 0))
            F['th.' + s] = at(frame(th, kz), hp)
            F['sn.' + s] = at(frame(sn, kz), k)
            fd = J['toe.' + s] - J['heel.' + s]
            fd.z = 0
            F['foot.' + s] = at(frame(fd, (0, 0, 1)), an)
        self.F = F
        self.inv = {k: m.inverted() for k, m in F.items()}
        # Forearm twist at rest: the palm's turn about the forearm, from the elbow's hinge.
        self.tw = {s: self.palm_twist(F['el.' + s].to_3x3(), F['hand.' + s].to_3x3()) for s in SIDES}
        # Where each spine bone sits between the pelvis (0) and the ribs (1), for the blend.
        self.w = [0.0, 0.30, 0.56, 0.82, 1.0]

    @staticmethod
    def palm_twist(hinge, hand):
        """The palm's turn about the forearm from the elbow's front, the hand first bent straight."""
        fy = hinge.col[1]
        hy, hz = hand.col[1], hand.col[2]
        z = hy.rotation_difference(fy) @ hz
        a = hinge.col[2]
        return math.atan2(fy.dot(a.cross(z)), a.dot(z))


# The bones that move the skin: name -> (head, tail) at rest, for the armature and its weights.
def bones(R):
    J, out = R.J, {}
    lerp = lambda a, b, t: a + (b - a) * t
    sp = R.spine
    out['pelvis'] = (sp[0] + Vector((0, 0, -0.05)), sp[0])
    for i in range(1, 5):
        out[f'spine{i}'] = (sp[i - 1], sp[i])
    out['ribs'] = (sp[4], sp[5])
    out['neck1'] = (sp[5], sp[6])
    out['neck2'] = (sp[6], sp[7])
    out['head'] = (sp[7], sp[8])
    for s in SIDES:
        d = '.' + s
        out['clav' + d] = (J['sc' + d], J['acromion' + d])
        for k, a, b, n in (('ua', 'shoulder', 'elbow', 3), ('fa', 'elbow', 'wrist', 3), ('th', 'hip', 'knee', 2)):
            for i in range(n):
                out[f'{k}{i + 1}{d}'] = (lerp(J[a + d], J[b + d], i / n), lerp(J[a + d], J[b + d], (i + 1) / n))
        out['sn' + d] = (J['knee' + d], J['ankle' + d])
        out['foot' + d] = (J['ankle' + d], J['ball' + d])
        out['toe' + d] = (J['ball' + d], J['toe' + d])
        out['hand' + d] = (J['wrist' + d], lerp(J['wrist' + d], J['middle' + d][0], 0.92))
        for f in FINGERS:
            p = J[f + d]
            for i in range(3):
                out[f'{f}{i + 1}{d}'] = (p[i], p[i + 1])
    return out


# Which part's fit map reshapes which bone's skin.
def fit_map(R, bone):
    s = bone[-1]
    k = bone[:-2].rstrip('123') if bone[-2] == '.' else bone
    if k in ('ua', 'fa', 'th', 'sn', 'clav', 'hand', 'foot'):
        return R.maps[k + '.' + s]
    if k == 'toe':
        return R.maps['foot.' + s]
    if k in FINGERS:
        return R.maps['hand.' + s]
    return R.maps['head'] if bone in ('head', 'neck2') else R.maps['trunk']


# ---------------------------------------------------------------------------- one picture's pose
def _rb(q):
    """An app quaternion [x, y, z, w] as a rotation in Blender's space (the part's axes as columns)."""
    return C3 @ Quaternion((q[3], q[0], q[1], q[2])).to_matrix()


def _pb(p):
    return Vector((p[0], -p[2], p[1])) * CM


def spine_at(src, pose):
    """The family's spine source at a moment: each number blended between the poses it's given for."""
    if not src:
        return {}
    keys = {k for p in src.get('poses', {}).values() for k in p if not k.startswith('$')}
    return {k: sum(w * src['poses'].get(name, {}).get(k, 0.0) for name, w in pose.items()) for k in keys}


class Body:
    """Poses the fitted character: `solve(j, ...)` gives each bone's move from rest (4x4)."""

    def __init__(self):
        self.R = Rest(True)
        self.names = list(bones(self.R))
        R = self.R
        self.c7 = R.spine[5]
        self.turned = {}  # _finger's answers
        self.HANDS = dict(self.HANDS, flat=self._flat(), grip=self._grip(1.58), hook=self._grip(1.68), fist=self._grip(0.7))

    def _grip(self, r):
        """A hand closing on a round handle of radius r (cm) at GRIP: each finger bends at each joint in
        turn until that piece touches the handle, as a hand does."""
        F = self.R.F['hand.L'].to_3x3()
        wr = self.R.J['wrist.L']
        cy, cz = GRIP
        out = {'thumb': (46, 42, 30, 45, 1)}
        for f in FINGERS[1:]:
            p = [F.transposed() @ (q - wr) * 100 for q in self.R.J[f + '.L']]
            n = [math.hypot(b.y - a.y, b.z - a.z) for a, b in zip(p, p[1:])]
            rest = [math.atan2(b.z - a.z, b.y - a.y) for a, b in zip(p, p[1:])]
            y, z, turn, a = p[0].y, p[0].z, 0.0, []
            for i, thick in enumerate((0.92, 0.80, 0.70)):
                best = None
                for deg in range(0, 116):
                    t = rest[i] + turn + math.radians(deg)
                    dy, dz = math.cos(t), math.sin(t)
                    k = max(0.0, min(n[i], (cy - y) * dy + (cz - z) * dz))
                    if math.hypot(y + dy * k - cy, z + dz * k - cz) <= r + thick - 0.10:
                        best = deg
                        break
                best = best if best is not None else (70, 100, 60)[i]
                turn += math.radians(best)
                a.append(best)
                t = rest[i] + turn
                y, z = y + n[i] * math.cos(t), z + n[i] * math.sin(t)
            out[f] = (*a, {'index': -3, 'ring': -2, 'pinky': -5}.get(f, 0))
        return out

    def _flat(self):
        """The bends that lay every finger and the thumb on the plane the palm is pressed on."""
        F = self.R.F['hand.L'].to_3x3()
        dip = math.radians(PALM_DIP)
        wr, palm = self.R.J['wrist.L'], F.col[2] * math.cos(dip) + F.col[1] * math.sin(dip)
        floor = 2.1 + PALM_UP  # cm from the wrist to what it's pressed on
        out = {}
        for f in FINGERS:
            p = [(q - wr) for q in self.R.J[f + '.L']]
            z = [q.dot(palm) * 100 for q in p]
            thick = (1.15, 1.0, 0.75) if f == 'thumb' else (0.95, 0.8, 0.6)
            goal = [z[0]] + [floor - t for t in thick]
            a, was = [], 0.0
            for i in range(3):
                n = (p[i + 1] - p[i]).length * 100
                pitch = math.degrees(math.asin((z[i + 1] - z[i]) / n))
                need = math.degrees(math.asin(max(-0.95, min(0.95, (goal[i + 1] - goal[i]) / n))))
                a.append(need - pitch - was)
                was += a[-1]
            out[f] = (0, a[0], a[1], a[2], 0) if f == 'thumb' else (*a, {'index': 2, 'pinky': 3}.get(f, 0))
        return out

    # ------------------------------------------------------------------ the whole body
    # Forearms turn from about 140 degrees one way to well past a half turn the other (from rest): the
    # count starts over where no arm goes.
    CUT = -math.radians(140)

    def turns(self, pictures, loop, n_right):
        """Where a move's twists are counted from, for a limb whose count would start over on the way (a
        halo's forearms, an arm that opens all the way behind him), which spins its skin once round
        between two pictures: {bone: ...} for solve, which takes it in j['turn'].
        pictures: each picture's joints. loop: their order."""
        R, out = self.R, {}
        side = {'R' if n_right else 'L': 'N', 'L' if n_right else 'R': 'F'}
        for s in SIDES:
            fa, ua = [], []
            F0 = R.F['ua.' + s].to_3x3()
            for j in pictures:
                q, n = j['q'], side[s]
                Rua = _rb(q['ua' + n])
                fy = (_pb(j['wr' + n]) - _pb(j['el' + n])).normalized()
                tw = R.palm_twist(Rua.col[1].rotation_difference(fy).to_matrix() @ Rua, _rb(q['hd' + n])) - R.tw[s]
                fa.append((tw * (1 if s == 'L' else -1) - self.CUT) % (2 * math.pi) + self.CUT)
                rel = (_rb(q['chest']) @ R.F['ribs'].to_3x3().transposed()).transposed() @ Rua @ F0.transposed()
                ax = F0.col[1]
                ua.append((twist_of(rel, ax), twist_of(self._reach(ax, s).transposed() @ rel, ax), math.degrees((rel @ ax).angle(ax))))
            goes = list(zip(loop, loop[1:] + loop[:1]))
            if any(abs(fa[a] - fa[b]) > math.pi for a, b in goes):
                # From the middle of the widest stretch it never turns through, the way round that
                # twists it less.
                v = sorted(fa)
                gap, a = max((b - a, a) for a, b in zip(v, v[1:] + [v[0] + 2 * math.pi]))
                cut = a + gap / 2 - 2 * math.pi
                mean = sum((t - cut) % (2 * math.pi) + cut for t in v) / len(v)
                out['fa' + s] = cut - 2 * math.pi * round(mean / (2 * math.pi))
            # An upper arm: counted from one that hangs, or, where that starts over, from one held out in
            # front and to the side. An arm that goes over the top of both turns as one on its way there.
            over = [min(ua[a][2], ua[b][2]) for a, b in goes if abs(ua[a][0] - ua[b][0]) > math.pi]
            if over and min(over) < 145:
                out['ua' + s] = min(over) if any(abs(ua[a][1] - ua[b][1]) > math.pi for a, b in goes) else 'reach'
        return out

    @staticmethod
    def _reach(ax, s):
        """The turn from an upper arm that hangs to one held out in front and to the side. No arm goes
        opposite that, so a twist counted from it has an answer wherever the arm is."""
        return ax.rotation_difference(Vector((0.55 if s == 'L' else -0.55, -0.6, -0.58))).to_matrix()

    def solve(self, j, n_right, spine=None, pose=None, hands=None, floor=0.0, feet=None):
        R, F, inv = self.R, self.R.F, self.R.inv
        side = {'R' if n_right else 'L': 'N', 'L' if n_right else 'R': 'F'}
        S = {}
        sp = spine_at(spine, pose or {})
        rad = math.radians
        q = j['q']
        low = sp.get('drop', 0)
        if low:
            # He goes this much lower (cm) than the bake, on the same feet.
            j = dict(j, **{k: [j[k][0], j[k][1] - low, j[k][2]] for k in ('hip', 'neck', 'head', 'shN', 'shF', 'elN', 'elF', 'wrN', 'wrF', 'hpN', 'hpF')})
        hip = _pb(j['hip'])
        Rp, Rc = _rb(q['pelvis']), _rb(q['chest'])
        sh = {s: _pb(j['sh' + side[s]]) for s in SIDES}
        shm = (sh['L'] + sh['R']) / 2
        # The spine source: how much the pelvis and the ribs turn from the bake's straight trunk.
        # round: + curls that end toward the belly; side: + toward his left; (degrees)
        lat, fwd = Rc.col[0], Rc.col[2]
        turn = lambda deg, ax: Matrix.Rotation(rad(deg), 3, ax) if abs(deg) > 1e-6 else Matrix.Identity(3)
        Rp2 = turn(-sp.get('pelvis', 0), Rp.col[0]) @ Rp
        Rc2 = turn(sp.get('side', 0), fwd) @ turn(sp.get('ribs', 0), lat) @ Rc
        SP = at(Rp2, hip) @ inv['pelvis']
        w = R.w
        if spine and spine.get('free') == 'shoulders':
            # The shoulders aren't held by anything: the ribs go where a back of this length takes
            # them from the pelvis, and the arms go with them.
            rot0, rot1 = SP.to_3x3(), (Rc2 @ F['ribs'].to_3x3().transposed())
            p = SP @ R.spine[0]
            for i in range(4):
                p = p + slerp_rot(rot0, rot1, (w[i] + w[i + 1]) / 2) @ (R.spine[i + 1] - R.spine[i])
            SC = rot1.to_4x4()
            SC.translation = p - rot1 @ R.spine[4]
            lift = sp.get('lift', 0) * CM
            SC.translation.z += lift
            shm2 = SC @ R.sh_mid
        else:
            shm2 = shm
            SC = at(Rc2, shm) @ inv['ribs']
        carry = Rc2 @ Rc.transposed()  # what the ribs' turn does to free arms
        free = bool(spine and spine.get('free') == 'shoulders')
        S['pelvis'], S['ribs'] = SP, SC
        for i in range(1, 5):
            t = (w[i - 1] + w[i]) / 2
            S[f'spine{i}'] = self._between(SP, SC, t, (R.spine[i - 1] + R.spine[i]) / 2)
        # The head: the bake's own turn; its place from the neck's base along the bake's neck line.
        u = Vector(C3 @ (Quaternion((q['chest'][3], *q['chest'][:3])).to_matrix().transposed() @ Vector([a - b for a, b in zip(j['head'], j['hip'])])))  # in chest axes, still app order
        u = C3I @ u
        u = Vector((u[0], u[1] - LEN['torso'], u[2]))
        u0 = Vector((0.0, 17.5, 0.8))
        nod = u0.rotation_difference(u).to_matrix()
        Rh = carry @ _rb(q['head']) if free else _rb(q['head'])
        Rh = turn(sp.get('nod', 0), Rh.col[0]) @ Rh
        rest_off = F['ribs'].to_3x3().transposed() @ (R.head_c - self.c7)
        reach = max(0.92, min(1.06, u.length / u0.length))
        hc = SC @ self.c7 + Rc2 @ (nod @ rest_off) * reach
        hc += Rc2 @ Vector((0, 0, sp.get('chin', 0) * CM))
        # On his back with his head down in the bake, it rests on the floor (it sits further forward on
        # his neck than the bakes' figure's, which would leave it hanging over the mat). It gets there over
        # the last of its way down, and leaves it as slowly.
        over = j['head'][1] - 12.8
        hc.z += (floor + 0.101 - hc.z + max(0.0, over) * CM) * smoothstep(18, 0, over) * smoothstep(0.45, 0.8, Rh.col[2].z)
        SH = at(Rh, hc) @ inv['head']
        S['head'] = SH
        S['neck1'] = self._between(SC, SH, 0.30, (R.spine[5] + R.spine[6]) / 2)
        S['neck2'] = self._between(SC, SH, 0.72, (R.spine[6] + R.spine[7]) / 2)
        self.info = {}
        for s in SIDES:
            n, d = side[s], '.' + s
            sg = 1 if s == 'L' else -1
            Rua, Rhd = _rb(q['ua' + n]), _rb(q['hd' + n])
            p_sh, p_el, p_wr = sh[s], _pb(j['el' + n]), _pb(j['wr' + n])
            if free:
                off = shm2 + carry @ (p_sh - shm) - p_sh
                p_el = p_sh + carry @ (p_el - p_sh) + off
                p_wr = p_sh + carry @ (p_wr - p_sh) + off
                p_sh = p_sh + off
                Rua, Rhd = carry @ Rua, carry @ Rhd
                # arms: the upper arms swung toward the hips, the elbows as they were.
                sw = turn(sp.get('arms', 0), Rc2.col[0])
                fl = Matrix.Rotation(rad(sp.get('elbows', 0)), 3, Rua.col[0])
                p_el, mid = p_sh + sw @ (p_el - p_sh), p_el
                p_wr = p_el + sw @ (fl @ (p_wr - mid))
                Rua, Rhd = sw @ Rua, sw @ fl @ Rhd
            hold = (spine or {}).get('hold', {}).get(n)
            if hold and hold.get('on') == 'hips':
                # A hand on his hip, where the pelvis takes it; the elbow out to the side and back.
                Q = SP @ F['pelvis']
                side3 = lambda v: Q.to_3x3() @ Vector((v[0] * sg, v[1], v[2]))
                p_wr = Q @ (Vector((HIP_HAND[0] * sg, HIP_HAND[1], HIP_HAND[2])) * CM)
                Rhd = frame(side3((-0.24, -0.36, 0.90)), side3((-0.93, -0.20, -0.32)))
                e2 = self._mid(p_sh, p_sh + side3((0.55, -0.55, -0.42)), p_wr, LEN['ua'] * CM, LEN['fa'] * CM)
                Rua = frame(e2 - p_sh, (p_wr - e2) - (e2 - p_sh) * ((p_wr - e2).dot(e2 - p_sh) / (e2 - p_sh).length_squared))
                p_el = e2
            elif hold:
                # This hand rests on something that stays put (a chair's back): wrist, fingers, palm.
                was, p_wr = p_wr, _pb(hold['at'])
                Rhd = C3 @ frame(hold['fingers'], hold['palm'])
                # His elbow bends the way it did, seen along the arm: one that's nearly straight would swing.
                way = p_sh + (was - p_sh).rotation_difference(p_wr - p_sh) @ (p_el - p_sh)
                e2 = self._mid(p_sh, way, p_wr, LEN['ua'] * CM, LEN['fa'] * CM)
                Rua = (p_el - p_sh).rotation_difference(e2 - p_sh).to_matrix() @ Rua
                p_el = e2
            mix = (hands or {}).get(n, {})
            if not hold and mix.get('loose', 0) > 0:
                # An arm just hanging isn't straight: the elbow gives a little and the hand comes forward.
                down = smoothstep(0.90, 0.985, -(p_el - p_sh).normalized().z)
                flex = math.degrees(Rua.col[1].angle((p_wr - p_el).normalized()))
                w_r = down * smoothstep(30, 14, flex) * min(1.0, mix['loose'] / 0.85)
                if w_r > 0:
                    back = Matrix.Rotation(rad(-5 * w_r), 3, Rua.col[0])
                    out3 = Matrix.Rotation(rad(3.5 * w_r) * sg, 3, Rc2.col[2])
                    give = out3 @ back
                    p_wr = p_sh + give @ (p_wr - p_sh)
                    p_el2 = p_sh + give @ (p_el - p_sh)
                    Rua, Rhd = give @ Rua, give @ Rhd
                    bend = Matrix.Rotation(rad(15 * w_r), 3, Rua.col[0])
                    p_wr = p_el2 + bend @ (p_wr - p_el2)
                    Rhd = bend @ Rhd
                    p_el = p_el2
            # The shoulder blade: aimed at the shoulder from the breastbone's joint, tipped up as the
            # arm rises past 30 degrees (a third of the way the arm goes).
            sc = SC @ R.J['sc' + d]
            a0 = SC.to_3x3() @ (R.J['shoulder' + d] - R.J['sc' + d])
            a1 = p_sh - sc
            aim = a0.rotation_difference(a1).to_matrix()
            arm = (p_el - p_sh).normalized()
            rise = math.degrees(math.acos(max(-1, min(1, -arm.dot(Rc2.col[1])))))
            tip = rad(max(0.0, rise - 30) * 0.22) * sg
            blade = aim @ Matrix.Rotation(-tip, 3, Rc2.col[2]) @ SC.to_3x3()
            m = blade.to_4x4()
            m.translation = p_sh - blade @ R.J['shoulder' + d]
            S['clav' + d] = self._between(at(aim @ SC.to_3x3(), sc - (aim @ SC.to_3x3()) @ R.J['sc' + d]), m, 0.6, R.J['acromion' + d])
            # Upper arm: the twist comes in along its length.
            full = Rua @ F['ua' + d].to_3x3().transposed()
            base = S['clav' + d].to_3x3()
            if (hands or {}).get(n, {}).get('flat', 0) > 0:
                # Pressed flat: the wrist a palm's thickness higher, the elbow giving a little.
                # (As the hand comes to it, not all at once.)
                flat = hands[n]['flat']
                w2 = p_wr - Rhd.col[2] * flat * PALM_UP * CM
                e2 = p_el.lerp(self._mid(p_sh, p_el, w2, LEN['ua'] * CM, LEN['fa'] * CM, -Rua.col[2], 0.016 * flat * flat), smoothstep(0, 0.5, flat))
                Rua = (p_el - p_sh).rotation_difference(e2 - p_sh).to_matrix() @ Rua
                full = Rua @ F['ua' + d].to_3x3().transposed()
                p_el, p_wr = e2, w2
            self._twisted(S, 'ua', d, full, base, F['ua' + d], p_sh, p_el, (0.35, 0.72, 1.0), j.get('turn', {}).get('ua' + s))
            fy = (p_wr - p_el).normalized()
            hinge = Rua.col[1].rotation_difference(fy).to_matrix() @ Rua
            tw = R.palm_twist(hinge, Rhd) - R.tw[s]
            cut = j.get('turn', {}).get('fa' + s, self.CUT)
            tw = ((tw * sg - cut) % (2 * math.pi) + cut) * sg
            fs = hinge @ F['el' + d].to_3x3().transposed()
            for i, k in enumerate((0.18, 0.55, 0.92)):
                r = Matrix.Rotation(tw * k, 3, fy) @ fs
                m = r.to_4x4()
                m.translation = p_el - r @ R.J['elbow' + d]
                S[f'fa{i + 1}{d}'] = m
            if (hands or {}).get(n, {}).get('flat', 0) > 0:
                Rhd = Rhd @ Matrix.Rotation(rad(PALM_DIP) * hands[n]['flat'], 3, 'X')
            S['hand' + d] = at(Rhd, p_wr) @ inv['hand' + d]
            self._fingers(S, s, (hands or {}).get(n) or {'open': 1.0}, j['curl'][n])
            self.info['elbow' + d] = Rua.col[1].angle(fy)
            self.info['rise' + d] = rad(rise)
            # Legs.
            Rth, Rsn, Rft = _rb(q['th' + n]), _rb(q['sh' + n]), _rb(q['ft' + n])
            p_hp, p_kn, p_an = _pb(j['hp' + n]), _pb(j['kn' + n]), _pb(j['an' + n])
            Rth = Rth.col[1].rotation_difference(p_kn - p_hp).to_matrix() @ Rth
            Rsn = Rsn.col[1].rotation_difference(p_an - p_kn).to_matrix() @ Rsn
            Rft, toe, p_an2 = self._toes(Rft, p_an, p_hp, floor, *((1.0, True) if feet is None else feet[n]))
            moved = (p_an2 - p_an).length
            if low or moved > 1e-5:
                p_kn2 = self._knee(p_hp, p_kn, p_an2, Rth.col[2]) if low else self.follows(p_hp, p_kn, p_an, p_hp, p_an2, LEN['th'] * CM, LEN['sn'] * CM)
                Rth = (p_kn - p_hp).rotation_difference(p_kn2 - p_hp).to_matrix() @ Rth
                Rsn = (p_an - p_kn).rotation_difference(p_an2 - p_kn2).to_matrix() @ Rsn
                p_kn, p_an = p_kn2, p_an2
            full = Rth @ F['th' + d].to_3x3().transposed()
            self._twisted(S, 'th', d, full, SP.to_3x3(), F['th' + d], p_hp, p_kn, (0.5, 1.0))
            r = Rsn @ F['sn' + d].to_3x3().transposed()
            m = r.to_4x4()
            m.translation = p_kn - r @ R.J['knee' + d]
            S['sn' + d] = m
            S['foot' + d] = at(Rft, p_an) @ inv['foot' + d]
            ball = self._ball(s)
            S['toe' + d] = S['foot' + d] @ about(ball, Matrix.Rotation(toe, 3, F['foot' + d].to_3x3().col[0]))
            self.info['knee' + d] = Rth.col[1].angle((p_an - p_kn).normalized())
            self.info['hip' + d] = math.acos(max(-1, min(1, -Rth.col[1].dot(Rp2.col[1]))))
        return S

    @staticmethod
    def _between(A, B, t, p):
        """A bone partway from A's move to B's: turned partway, its middle p partway along."""
        r = slerp_rot(A.to_3x3(), B.to_3x3(), t)
        m = r.to_4x4()
        m.translation = (A @ p).lerp(B @ p, t) - r @ p
        return m

    def _twisted(self, S, name, d, full, base, F0, a, b, parts, turn=None):
        """A limb's pieces: all swung the same way, each given its share of the twist about the limb.
        turn: what turns() says of this limb in this move."""
        ax = F0.to_3x3().col[1]
        rel = base.transposed() @ full
        out = self._reach(ax, d[1]) if turn == 'reach' else Matrix.Identity(3)
        tw = twist_of(out.transposed() @ rel, ax)
        top = turn if isinstance(turn, float) else 160
        # Swung nearly all the way over (arms overhead), how much of that is twist has no answer: the
        # whole limb then turns as one.
        far = smoothstep(top - 35, top, math.degrees((rel @ ax).angle(out @ ax)))
        for i, k in enumerate(parts):
            k = k + (1 - k) * far
            r = base @ rel @ Matrix.Rotation(-tw * (1 - k), 3, ax)
            # The piece still points from joint to joint.
            r = (r @ ax).rotation_difference(b - a).to_matrix() @ r
            m = r.to_4x4()
            m.translation = a - r @ F0.translation
            S[f'{name}{i + 1}{d}'] = m

    # ------------------------------------------------------------------ eyes
    def gaze(self, S, c):
        """An eye's turn about its middle c (at rest): he looks ahead, at the floor in front of him when
        he faces down, at the ceiling on his back. Eyes only go so far from where the head points."""
        H = S['head'].to_3x3()
        f = H @ Vector((0, -1, 0))
        eye = S['head'] @ c
        if f.z < -0.35:
            flat = Vector((f.x, f.y, 0))
            crown = H @ Vector((0, 0, 1))
            flat = flat if flat.length > 0.3 else Vector((crown.x, crown.y, 0))
            want = Vector((eye.x, eye.y, 0)) + flat.normalized() * 0.42 - eye
        elif f.z > 0.6:
            want = f
        else:
            want = Vector((f.x, f.y, 0)).normalized() + Vector((0, 0, -0.07))
        turn = f.rotation_difference(want.normalized())
        ang = turn.angle
        if ang > math.radians(16):
            turn = Quaternion(turn.axis, math.radians(16))
        R = H.transposed() @ turn.to_matrix() @ H
        return about(c, R)

    # ------------------------------------------------------------------ toes
    BALL, TIP, SOLE = 11.3 * CM, 18.4 * CM, 7.9 * CM
    GIVE = 3.6 * CM  # how far an ankle may settle so its toes lie down
    POINT = math.radians(40)  # how far a loose foot points

    def _ball(self, s):
        m = self.R.F['foot.' + s]
        return m @ Vector((0, self.BALL, -self.SOLE + 0.012))

    def _toes(self, Rft, an, hp, floor, down=1.0, lies=True):
        """A foot up on its toes: the bakes' stiff shoe stands on its tip. Lay the toes down: bend the
        shoe at the ball and bring the ankle back onto a foot that stands on it. Returns the foot's
        turn, the toes' bend (radians) and the ankle. down: 1 for a foot that's planted, 0 for one that
        never is (a swinging leg only passes the floor), between as a stepping foot leaves it. lies: it's
        one that rests on its top somewhere in the move."""
        x, y, z = Rft.col[0], Rft.col[1], Rft.col[2]
        # Its top toward the floor and the ankle low: it lies there (more and more, as it gets there).
        # Only a foot that lies in this move: one under a lunge or a climber hangs as low, and doesn't.
        lie = smoothstep(-0.30, -0.62, z.z) * smoothstep(0.40, 0.14, an.z - floor) if lies else 0.0
        r, toe, an2 = self._tiptoe(Rft, an, floor, down * (1 - smoothstep(0.4, 0.75, abs(x.z))))
        if lie > 0:
            return slerp_rot(r, self._laid(Rft, an, floor), lie), toe * (1 - lie), an2.lerp(an, lie)
        return r, toe, an2

    def _tiptoe(self, Rft, an, floor, down):
        """What _toes does with a foot that's up on its toes."""
        x, y, z = Rft.col[0], Rft.col[1], Rft.col[2]
        tip = an + y * self.TIP - z * (self.SOLE - 0.012)
        pitch = math.atan2(-y.z, z.z)  # heel up: +, and past a right angle when it's over its toes
        if down < 1:
            down *= 1 - smoothstep(0.004, 0.06, tip.z - floor - 0.0125)
        down *= smoothstep(6, 22, math.degrees(pitch))
        if down <= 1e-3:
            return Rft, 0.0, an
        # The way his toes point along the floor, however far the foot has tipped over them.
        flat = y * z.z - z * y.z
        flat = Vector((flat.x, flat.y, 0)).normalized()
        L = self.TIP - self.BALL
        # `tip` runs through the middle of the sole's front: it lies half a sole above the floor.
        tip = Vector((tip.x, tip.y, max(tip.z, floor + 0.0125)))
        arm = Vector((0, self.BALL, -self.SOLE + 0.012))  # ankle -> ball, foot axes

        def lay(g):
            """The toes at slope g: how far the ankle has to come, the ball, the ankle."""
            ball = tip - flat * L * math.cos(g) + Vector((0, 0, L * math.sin(g)))
            d = an - ball
            d -= x * d.dot(x)
            an2 = ball + d.normalized() * arm.length
            return (an2 - an).length, ball, an2
        # As flat as they go with the ankle coming no further than GIVE (found smoothly: two pictures
        # next to each other get toes next to each other), and bent no further than toes do: less and
        # less as the foot goes over them, onto its top.
        most = math.radians(86) * (1 - smoothstep(math.radians(95), math.radians(160), pitch))
        lo = max(math.radians(4), pitch - most)
        hi = max(pitch, lo)
        if lay(lo)[0] > self.GIVE:
            for _ in range(24):
                m = (lo + hi) / 2
                if lay(m)[0] > self.GIVE:
                    lo = m
                else:
                    hi = m
            g = hi
        else:
            g = lo
        miss, ball, an2 = lay(g)
        # The foot from its ball to the ankle.
        r = (Rft @ arm).rotation_difference(ball - an2).to_matrix() @ Rft
        bend = max(0.0, math.atan2(-r.col[1].z, r.col[2].z) - g)
        if down < 1:
            return slerp_rot(Rft, r, down), bend * down, an.lerp(an2, down)
        return r, bend, an2

    def _laid(self, Rft, an, floor):
        """Kneeling or face down: the foot's top rests on the floor, its toes down where they touch. One
        too high up to touch just points, as far as a loose foot does (POINT)."""
        y, z = Rft.col[1].z, Rft.col[2].z
        turn = self.POINT
        for a, b in ((18.6, -5.3), (15.0, -4.3), (11.5, -3.3)):
            # This point's height, the foot bent down by t: an.z + c cos t + s sin t. When it comes to the floor:
            c, s = (y * a + z * b) * CM, (z * a - y * b) * CM
            r = math.hypot(c, s)
            low = math.atan2(-s, -c)  # the bend that has it lowest
            turn = min(turn, low - math.acos(max(-1.0, min(1.0, (an.z - floor - 0.001) / r))))
        return Rft @ Matrix.Rotation(max(turn, -0.5), 3, 'X')

    @staticmethod
    def _knee(hp, kn, an, front):
        """The knee on the side it was, with the ankle moved."""
        return Body._mid(hp, kn, an, LEN['th'] * CM, LEN['sn'] * CM, front)

    @staticmethod
    def follows(a, b, c, a2, c2, up, low):
        """Where a limb's knee or elbow (b) goes when its ends move from a and c to a2 and c2: where the
        bones put it; or, in a limb as good as straight, which has no bend to find, half as far as both
        ends (the limb stretches the millimetres that leaves)."""
        straight = smoothstep(0.915, 0.975, max((c2 - a2).length, (c - a).length) / (up + low))
        return Body._mid(a2, b + (a2 - a + c2 - c) / 2, c2, up, low, near=0).lerp(b + (a2 - a + c2 - c) / 2, straight)

    @staticmethod
    def _mid(hp, kn, an, a, b, front=None, near=0.016):
        v = an - hp
        # Near straight, a millimetre of reach is centimetres of knee: the last bit of it comes in softly.
        full = a + b
        dist = min(v.length, full)
        if near > 1e-9 and dist > full - near:
            dist = full - near * math.exp(-(dist - (full - near)) / near)
        n = v.normalized()
        off = (kn - hp) - n * (kn - hp).dot(n)
        if front is not None:
            # A limb as good as straight: its knee (or elbow) still points to its front (or back), not
            # wherever a hair's breadth of offset says.
            f = front - n * front.dot(n)
            if f.length > 1e-4:
                off = off + f.normalized() * 0.01 * (1 - smoothstep(0.003, 0.018, off.length))
        x = (a * a - b * b + dist * dist) / (2 * dist)
        h = math.sqrt(max(0.0, a * a - x * x))
        return hp + n * x + (off.normalized() * h if off.length > 1e-6 else Vector())

    # ------------------------------------------------------------------ fingers
    # Bends in degrees: each finger's three joints, its spread (+ away from the middle finger); the
    # thumb's root across the palm and toward it, its two joints, and whether those fold it over a handle
    # (1) or toward the palm (0). From the mesh's own rest.
    HANDS = {
        'rest': {f: (0, 0, 0, 0) for f in FINGERS},
        # Held out straight. (Flat on the floor or a wall is 'flat': solved from the palm, below.)
        'open': {'thumb': (4, -8, -6, -10, 0), 'index': (-6, -10, -5, 0), 'middle': (-10, -12, -6, 0), 'ring': (-12, -12, -6, 0), 'pinky': (-8, -8, -5, 2)},
        # Hanging loose.
        'loose': {'thumb': (14, 8, 8, 14, 0), 'index': (20, 22, 10, -4), 'middle': (25, 28, 14, 0), 'ring': (30, 32, 15, -3), 'pinky': (34, 30, 14, -6)},
        # On his own hips: fingers together along the front, the thumb behind.
        'hips': {'thumb': (-14, -10, 4, 8, 0), 'index': (4, 10, 4, -4), 'middle': (8, 14, 6, 0), 'ring': (11, 16, 8, -4), 'pinky': (14, 18, 8, -8)},
        # 'grip', 'hook' (a kettlebell's handle) and 'fist' are solved: _grip.
    }

    def _fingers(self, S, s, mix, curl):
        """Every finger's pieces, each joint turned partway between the hand's shapes."""
        R, d = self.R, '.' + s
        for f in FINGERS:
            shapes = [(w, self._finger(s, f, k)) for k, w in mix.items()]
            m = S['hand' + d]
            for i in range(3):
                q = Quaternion((0, 0, 0, 0))
                for w, turns in shapes:
                    q += turns[i] * (w if turns[i].w >= 0 else -w)
                m = m @ about(R.J[f + d][i], q.normalized().to_matrix())
                S[f'{f}{i + 1}{d}'] = m

    def _finger(self, s, f, shape):
        """How each of a finger's three joints turns in one of the hand's shapes."""
        got = self.turned.get((s, f, shape))
        if got:
            return got
        R, rad = self.R, math.radians
        F = R.F['hand.' + s].to_3x3()
        sg = 1 if s == 'L' else -1
        palm, along = F.col[2], F.col[1]
        a, p = self.HANDS[shape][f], R.J[f + '.' + s]
        rot = lambda deg, ax: Matrix.Rotation(rad(deg), 3, ax)
        if f == 'thumb' and shape == 'flat':
            # Pressed down with the palm: every joint about the axis that moves it to the floor.
            out = [rot(a[i + 1], self._bend_axis(p, i, palm)) for i in range(3)]
        elif f == 'thumb':
            # Root: swing across the palm (about the hand's length) and bend toward the fingers.
            out = [rot(a[0] * sg, along) @ rot(a[1], self._bend_axis(p, 0, palm))]
            out += [rot(a[i + 1], self._thumb_axis(p, i, palm, along, a[4])) for i in (1, 2)]
        else:
            ax = (p[1] - p[0]).normalized().cross(palm).normalized()
            spread = rot(a[3] * sg * (-1 if f in ('ring', 'pinky') else 1), palm)
            out = [spread @ rot(a[0], ax), rot(a[1], ax), rot(a[2], ax)]
        self.turned[(s, f, shape)] = out = [m.to_quaternion() for m in out]
        return out

    @staticmethod
    def _bend_axis(p, i, palm):
        d = (p[i + 1] - p[i]).normalized()
        return d.cross(palm).normalized()

    @staticmethod
    def _thumb_axis(p, i, palm, along, over):
        """Which way the thumb's own joints bend it: toward the palm, or (over = 1) over what the hand
        holds, toward the fingers."""
        d = (p[i + 1] - p[i]).normalized()
        return d.cross(palm * (1 - over) + along * over).normalized()
