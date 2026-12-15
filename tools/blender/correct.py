"""The corrections every move gets once Blender has solved it, applied to its key poses:

  fold      what the IK solved for a planted limb becomes that limb's key pose, and a pose that
            several paths share (the "a" of a>b and a>c, the end of one step and the start of the
            next) is one pose, so nothing jumps where what's planted changes
  general   symmetry (a move whose picture is the same on both sides comes out exactly mirrored),
            joint ranges (rig.LIMITS: wrists, ankles, elbows and knees, hips), the floor (nothing
            below it), reach (what's planted is within reach of its shoulder or hip: the shoulder
            gives a little, then the whole body moves), balance (a figure standing on its feet alone
            has its weight over them)
  family    the family's own edits (tools/blender/families/*.json "rig")
  more_keys a pose between two keys that still breaks a contact or the floor is keyed too

All of it works on State objects (state.py) in the app's space.
"""
import math

from mathutils import Quaternion, Vector

import edits
from rig import LEN, LIMBS, LIMITS, SIDES, frame, x_of
from solve import ANKLE_H, BALL, FOOT_PROBES, HEEL, PALM_H, angle_between, mean_q, surface_under
from state import PARTS, State, Y, Z, arc

S = 16
UP = Vector((0, 1, 0))
X = Vector((1, 0, 0))
REACH_SLACK = 0.12   # cm short of full stretch a planted limb is kept (a locked-out joint, never past it)
GIVE = 5.0           # cm a shoulder joint may slide toward what its hand is planted on


def parts_of(limb):
    s = limb[-1]
    return (('ua', 'fa', 'hd') if limb[0] == 'h' else ('th', 'sn', 'ft')), s


# ---------------------------------------------------------------------- shared key poses
def named_keys(E, keys):
    """Make every path's end keys that carry the same pose name one State object, and list each
    distinct key with what's planted at it: [(state, {limb: plant}, [(path, sample)])]."""
    names = {}
    for pi, p in enumerate(E.paths):
        for i, name in ((0, p['from']), (S, p['to'])):
            if name in names:
                keys[pi][i] = names[name]
            else:
                names[name] = keys[pi][i]
    seen = {}
    for pi, p in enumerate(E.paths):
        for i, st in keys[pi].items():
            ctx = seen.setdefault(id(st), (st, {}, []))
            ctx[2].append((pi, i))
            for limb, pl in p['plant'].items():
                ctx[1].setdefault(limb, pl)
    return list(seen.values())


def fold(E, keys, result):
    """Planted limbs take their solved pose as their key. Returns how far any key joint moved."""
    moved = 0.0
    for pi, p in enumerate(E.paths):
        for i, st in keys[pi].items():
            solved = result[pi][i]
            before = st.joints(E.n_right)
            for limb in p['plant']:
                parts, s = parts_of(limb)
                for part in parts:
                    st.q[part + s] = solved.q[part + s].copy()
            after = st.joints(E.n_right)
            moved = max(moved, max((after[k] - before[k]).length for k in after if k != 'up'))
    return moved


# ---------------------------------------------------------------------- two-bone solve on a State
def face_bends(st, n_right, limbs=LIMBS):
    """Every bent arm and leg of a solved pose faces the way it bends, as solve_limb leaves them: a
    thigh's front (its kneecap) toward where the knee sticks out, the shin hinged on it; an upper
    arm's back toward its elbow. Eased in with the bend. So a limb wears the same turn about itself
    whether the IK solved it (planted) or its keys did (free), and nothing twists where one hands
    over to the other."""
    J = st.joints(n_right)
    for s in SIDES:
        for arm in (True, False):
            if (('hd' if arm else 'an') + s) not in limbs:
                continue
            root, mid, end = J[('sh' if arm else 'hp') + s], J[('el' if arm else 'kn') + s], J[('wr' if arm else 'an') + s]
            ax = end - root
            if ax.length < 1e-3:
                continue
            dn = ax.normalized()
            pv = (mid - root) - dn * (mid - root).dot(dn)
            h = pv.length
            wb = min(1.0, max(0.0, (h - 3.0) / 9.0))
            if wb <= 0:
                continue
            up, lo = ('ua', 'fa') if arm else ('th', 'sn')
            y = (mid - root).normalized()
            z = pv.normalized() * (-1.0 if arm else 1.0)
            z = z - y * z.dot(y)
            if z.length < 1e-3:
                continue
            qu = frame(y, z)
            if qu.dot(st.q[up + s]) < 0:
                qu = -qu
            st.q[up + s] = st.q[up + s].slerp(qu, wb)
            if not arm:
                # (The shin hinged on the thigh: the thigh's turn swung down along the shin.)
                ql = arc(st.q[up + s] @ Y, end - mid) @ st.q[up + s]
                if ql.dot(st.q[lo + s]) < 0:
                    ql = -ql
                st.q[lo + s] = st.q[lo + s].slerp(ql, wb)


def solve_limb(st, limb, target, n_right, pole=None):
    """Re-pose one limb of a State so its wrist or ankle is at `target`, its elbow or knee staying
    on the side it was (or pointing at `pole`). The segments are turned by the least that takes
    them there."""
    s = limb[-1]
    arm = limb[0] == 'h'
    J = st.joints(n_right)
    root, mid0, end0 = J[('sh' if arm else 'hp') + s], J[('el' if arm else 'kn') + s], J[('wr' if arm else 'an') + s]
    a, b = (LEN['ua'], LEN['fa']) if arm else (LEN['th'], LEN['sn'])
    d = target - root
    dist = max(abs(a - b) + 1e-3, min(a + b - 1e-4, d.length))
    if d.length < 1e-6:
        return
    dn = d.normalized()
    x = (a * a - b * b + dist * dist) / (2 * dist)
    h = math.sqrt(max(0.0, a * a - x * x))
    pv = (mid0 - root) - dn * (mid0 - root).dot(dn)
    # The way the joint folds: an elbow sticks out behind its upper arm's front, a knee in front of
    # its thigh's. A nearly straight limb bends that way, and no limb bends the other.
    out = st.q[('ua' if arm else 'th') + s] @ Z
    out = (-out if arm else out)
    out = out - dn * out.dot(dn)
    if pv.length < 1.0 or (out.length > 0.3 and pv.dot(out) < 0 and pv.length < 4.0):
        pv = out
    if pole is not None:
        pv = (pole - root) - dn * (pole - root).dot(dn)
    if pv.length < 1e-6:
        return
    mid = root + dn * x + pv.normalized() * h
    end = root + dn * dist
    up, lo = (('ua', 'fa') if arm else ('th', 'sn'))
    st.q[up + s] = arc(mid0 - root, mid - root) @ st.q[up + s]
    st.q[lo + s] = arc(end0 - mid0, end - mid) @ st.q[lo + s]
    wb = min(1.0, max(0.0, (h - 3.0) / 9.0))
    if wb > 0:
        # A limb that's clearly bent faces the way it bends: a thigh's front (its kneecap) and an
        # upper arm's back toward where the knee or elbow sticks out, the shin or forearm hinged on
        # it. (Eased in with the bend: a slight bend says little about which way it is.)
        y = (mid - root).normalized()
        z = pv.normalized() * (-1.0 if arm else 1.0)
        z = z - y * z.dot(y)
        if z.length > 1e-3:
            qu = frame(y, z)
            if qu.dot(st.q[up + s]) < 0:
                qu = -qu
            st.q[up + s] = st.q[up + s].slerp(qu, wb)
            ql = arc(st.q[up + s] @ Y, end - mid) @ st.q[up + s]
            if ql.dot(st.q[lo + s]) < 0:
                ql = -ql
            st.q[lo + s] = st.q[lo + s].slerp(ql, wb)


# ---------------------------------------------------------------------- the general corrections
def general(E, keys):
    """Apply the general corrections to every key. Returns how far any key joint moved (cm)."""
    moved = 0.0
    ctxs = named_keys(E, keys)
    plant_wrists(E, keys)
    plant_soles(E, keys)
    for st, plants, where in ctxs:
        before = st.joints(E.n_right)
        q_before = {k: v.copy() for k, v in st.q.items()}
        if E.sym:
            symmetrize(E, st)
        hinges(E, st, plants)
        wrists(E, st, plants)
        ankles(E, st, plants)
        hips(E, st, plants)
        floor(E, st, plants)
        balance(E, st, plants)
        reach(E, st, plants)
        after = st.joints(E.n_right)
        moved = max(moved, max((after[k] - before[k]).length for k in after if k != 'up'))
        moved = max(moved, max(angle_between(st.q[k], q_before[k]) for k in st.q) * 0.2)
    moved = max(moved, follow_ends(E, keys))
    moved = max(moved, quick_paths(E, keys))
    moved = max(moved, smooth_twists(E, keys))
    moved = max(moved, smooth_ends(E, keys))
    return moved


QUICK_MS = 600   # a flowing step this quick has its free hands and feet on a smooth line


def quick_paths(E, keys):
    """In a quick flowing step (a burpee's drop to the floor) a free hand or foot travels on a
    smooth line between the step's ends: its keys between are eased toward their neighbours (a few
    rounds), so a hand never darts round a knee in a frame or two. Returns how far it moved any
    wrist or ankle (cm)."""
    moved = 0.0
    for pi, p in enumerate(E.paths):
        if not p.get('timed') or (p.get('ms') or 0) >= QUICK_MS:
            continue
        k = keys[pi]
        ats = sorted(k)
        if len(ats) < 3 or ats[0] != 0 or ats[-1] != S:
            continue
        for limb in LIMBS:
            if limb in p['plant']:
                continue
            s = limb[-1]
            end = ('wr' if limb[0] == 'h' else 'an') + s
            root = ('hp' if limb[0] == 'a' else 'sh') + s
            use = [i for i in ats if not (limb[0] == 'h' and getattr(k[i], 'touch', False))]
            if len(use) < 3:
                continue
            rel = {}
            for i in use:
                J = k[i].joints(E.n_right)
                rel[i] = J[end] - J[root]
            start = {i: v.copy() for i, v in rel.items()}
            for _ in range(4):
                for j in range(1, len(use) - 1):
                    i0, i, i1 = use[j - 1], use[j], use[j + 1]
                    m = rel[i0].lerp(rel[i1], (i - i0) / (i1 - i0))
                    rel[i] = rel[i].lerp(m, 0.5)
            for i in use[1:-1]:
                st = k[i]
                if st is k[0] or st is k[S]:
                    continue
                d = rel[i] - start[i]
                if d.length < 0.2:
                    continue
                J = st.joints(E.n_right)
                solve_limb(st, limb, J[end] + d, E.n_right)
                moved = max(moved, d.length)
    return moved


def follow_ends(E, keys):
    """Where a path's ends were corrected (a hand planted wider, a foot set flat, the body moved
    over its feet), its free hands and feet at the keys between follow: each wrist and ankle is as
    far off the 2D picture's as the two ends' are, blended by how far along it is. (A key between
    them comes from the picture; without this a hand would land where the picture puts it and then
    slide to where the corrected end has it.) Returns how far it moved any wrist or ankle (cm)."""
    moved = 0.0
    for pi, p in enumerate(E.paths):
        k = keys[pi]
        if 0 not in k or S not in k:
            continue
        app = p['app']
        J0, JS = k[0].joints(E.n_right), k[S].joints(E.n_right)
        A0, AS = app[0].joints(E.n_right), app[S].joints(E.n_right)
        for i, st in k.items():
            if i in (0, S) or st is k[0] or st is k[S]:
                continue
            w = i / S
            J, A = st.joints(E.n_right), app[i].joints(E.n_right)
            for limb in LIMBS:
                if limb in p['plant'] or (limb[0] == 'h' and getattr(st, 'touch', False)):
                    continue
                s = limb[-1]
                end = ('wr' if limb[0] == 'h' else 'an') + s
                root = ('hp' if limb[0] == 'a' else 'sh') + s
                # (Each against its own shoulder or hip: the body's own corrections move it already.)
                d0 = (J0[end] - J0[root]) - (A0[end] - A0[root])
                d1 = (JS[end] - JS[root]) - (AS[end] - AS[root])
                want = (d0 * (1.0 - w) + d1 * w) - ((J[end] - J[root]) - (A[end] - A[root]))
                if want.length < 0.3:
                    continue
                solve_limb(st, limb, J[end] + want, E.n_right)
                moved = max(moved, want.length)
    return moved


def smooth_ends(E, keys):
    """A free hand or foot turns at an even pace against its forearm or shin: the keys between a
    path's ends are eased toward the turn their neighbours make between them (a few rounds of
    smoothing), so a wrist that the 2D picture straightens within a few frames, a hand coming off
    a thigh, turns over the stretch around it. (The app's lifted figure smooths its hands over time
    in the same way.) Returns the most any part turned, in degrees times 0.2."""
    moved = 0.0
    for pi, p in enumerate(E.paths):
        k = keys[pi]
        ats = sorted(k)
        if len(ats) < 3 or ats[0] != 0 or ats[-1] != S:
            continue
        # (A family can ask for its arms' or legs' own turns to be eased the same way: "rig":
        # {"smooth": ["ua", "fa"]}, for a picture whose limbs jerk between two of its samples.)
        extra = tuple((E.fam.get('rig') or {}).get('smooth') or ())
        for s in SIDES:
            for part in ('hd', 'ft') + extra:
                if (('hd' if part in ('ua', 'fa', 'hd') else 'an') + s) in p['plant']:
                    continue
                arm = part in ('ua', 'fa', 'hd')
                ats_p = [i for i in ats if not (arm and getattr(k[i], 'touch', False))]
                if len(ats_p) < 3:
                    continue
                L = {i: local_q(k[i], part, s)[1] for i in ats_p}
                start = {i: L[i].copy() for i in ats_p}
                for _ in range(6):
                    for j in range(1, len(ats_p) - 1):
                        i0, i, i1 = ats_p[j - 1], ats_p[j], ats_p[j + 1]
                        a, b = L[i0], L[i1].copy()
                        if a.dot(b) < 0:
                            b = -b
                        m = a.slerp(b, (i - i0) / (i1 - i0))
                        if L[i].dot(m) < 0:
                            m = -m
                        L[i] = L[i].slerp(m, 0.5)
                for i in ats_p[1:-1]:
                    st = k[i]
                    if st is k[0] or st is k[S]:
                        continue
                    P, _ = local_q(st, part, s)
                    delta = (P @ L[i]) @ st.q[part + s].inverted()
                    for c in CHAIN_OF[part]:
                        st.q[c + s] = delta @ st.q[c + s]
                    moved = max(moved, angle_between(L[i], start[i]) * 0.2)
    return moved


CHAIN_OF = {'ua': ('ua', 'fa', 'hd'), 'fa': ('fa', 'hd'), 'hd': ('hd',), 'th': ('th', 'sn', 'ft'), 'sn': ('sn', 'ft'), 'ft': ('ft',)}


def local_q(st, part, s):
    """A part's parent frame and its turn in it: an upper arm in the chest's, a thigh in the
    pelvis's, a forearm in its upper arm's, a shin in its thigh's, a hand in its forearm's hinge
    (the elbow's bend alone), a foot in its shin's."""
    if part == 'fa':
        P = st.q['ua' + s]
    elif part == 'sn':
        P = st.q['th' + s]
    elif part == 'ua':
        P = st.qc
    elif part == 'th':
        P = st.qp
    elif part == 'hd':
        P = arc(st.q['ua' + s] @ Y, st.q['fa' + s] @ Y) @ st.q['ua' + s]
    else:
        P = arc(st.q['th' + s] @ Y, st.q['sn' + s] @ Y) @ st.q['th' + s]
    return P, P.inverted() @ st.q[part + s]


def smooth_twists(E, keys):
    """A limb turns about itself evenly along a path: at a key between its two ends, each free hand
    and foot (and an arm or leg that's nearly straight, whose turn doesn't place its elbow or knee)
    keeps the direction it points but takes the turn about itself that the path's two ends have,
    blended by how far along it is. (The ends are corrected poses, a planted foot's knee over its
    toes, a hand flat on the floor; a key between them comes from the 2D picture, which knows
    nothing of that: without this the limb would spin round in the last few frames.) Returns the
    most any part turned, in degrees times 0.2."""
    moved = 0.0
    CH = {'ua': ('ua', 'fa', 'hd'), 'th': ('th', 'sn', 'ft'), 'hd': ('hd',), 'ft': ('ft',)}
    for pi, p in enumerate(E.paths):
        k = keys[pi]
        if 0 not in k or S not in k:
            continue
        a, b = k[0], k[S]
        for i, st in k.items():
            if i in (0, S) or st is a or st is b:
                continue
            w = i / S
            for s in SIDES:
                for part in ('ua', 'th', 'hd', 'ft'):
                    if (('hd' if part in ('ua', 'hd') else 'an') + s) in p['plant']:
                        continue
                    if part in ('ua', 'hd') and getattr(st, 'touch', False):
                        continue
                    f = 1.0
                    if part == 'th':
                        kd = knee_dir(E, st, s, a, b, w)
                        if kd is not None:
                            moved = max(moved, kd * 0.2)
                            continue
                    if part == 'ft':
                        moved = max(moved, toes_dir(st, s, a, b, w) * 0.2)
                        moved = max(moved, near_end(st, part, s, a, b, i) * 0.2)
                        continue
                    if part in ('ua', 'th'):
                        lo = 'fa' if part == 'ua' else 'sn'
                        bent = math.degrees((st.q[part + s] @ Y).angle(st.q[lo + s] @ Y))
                        f = min(1.0, max(0.0, (35.0 - bent) / 20.0))
                        if f <= 0:
                            continue
                    P, L = local_q(st, part, s)
                    _, L0 = local_q(a, part, s)
                    _, L1 = local_q(b, part, s)
                    d = L @ Y
                    A = arc(L0 @ Y, d) @ L0
                    B = arc(L1 @ Y, d) @ L1
                    if A.dot(B) < 0:
                        B = -B
                    T = A.slerp(B, w)
                    if L.dot(T) < 0:
                        T = -T
                    T = L.slerp(T, f)
                    delta = (P @ T) @ st.q[part + s].inverted()
                    if abs(delta.angle) < 1e-5:
                        continue
                    moved = max(moved, math.degrees(min(delta.angle, 2 * math.pi - delta.angle)) * 0.2)
                    for c in CH[part]:
                        st.q[c + s] = delta @ st.q[c + s]
                    if part == 'hd':
                        moved = max(moved, near_end(st, part, s, a, b, i) * 0.2)
    return moved


def near_end(st, part, s, a, b, i):
    """A free hand or foot at a key near one end of its path turns most of the way to how it's held
    at that end (against its forearm or shin): a hand that lands flat on the floor, or leaves it,
    turns over the last or first quarter of the way, not in the last frame. Returns the degrees."""
    d = min(i, S - i) / S
    u = 1.0 - d / 0.25
    if u <= 0:
        return 0.0
    u = u * u * (3 - 2 * u)
    P, L = local_q(st, part, s)
    _, Le = local_q(a if i <= S - i else b, part, s)
    if L.dot(Le) < 0:
        Le = -Le
    T = L.slerp(Le, u)
    delta = (P @ T) @ st.q[part + s].inverted()
    st.q[part + s] = delta @ st.q[part + s]
    return math.degrees(min(delta.angle, 2 * math.pi - delta.angle))


def toes_dir(st, s, a, b, w):
    """A free foot at a key between a path's ends: its toes turn about the shin (the ankle's bend
    stays) to point, against the knee, the way the two ends' toes do, blended by how far along it
    is. Returns the degrees it turned."""
    def heading(x):
        P, _ = local_q(x, 'ft', s)
        sn = P @ Y
        f = x.q['ft' + s] @ Y
        f = f - sn * f.dot(sn)
        if f.length < 0.2:
            return None
        return math.atan2(f.dot(P @ Vector((1, 0, 0))), f.dot(P @ Z))
    h, h0, h1 = heading(st), heading(a), heading(b)
    if h is None or h0 is None or h1 is None:
        return 0.0
    d = math.atan2(math.sin(h1 - h0), math.cos(h1 - h0))
    want = h0 + d * w
    turn = math.atan2(math.sin(want - h), math.cos(want - h))
    if abs(turn) < 1e-4:
        return 0.0
    P, _ = local_q(st, 'ft', s)
    # (+X is a part's left: a turn about +Y from +Z toward +X is positive.)
    st.q['ft' + s] = Quaternion(P @ Y, turn) @ st.q['ft' + s]
    return abs(math.degrees(turn))


def knee_dir(E, st, s, a, b, w, arm=False):
    """A free leg bent at a key between a path's two ends: the whole leg turns about the line from
    its hip to its ankle (both stay where they are) until its knee points the way the two ends' knees
    point, blended by how far along it is (against the pelvis). Returns the degrees it turned, or None
    for a leg too straight for its knee to point anywhere (its turn about itself is blended instead).
    arm: the same for a nearly straight free arm's elbow (against the chest), whose slight bend the
    2D picture can't place and could flip from one key to the next."""
    R, M, T = ('sh', 'el', 'wr') if arm else ('hp', 'kn', 'an')
    up = 'ua' if arm else 'th'
    def frame_of(x):
        return x.qc if arm else x.qp
    def bend_dir(x):
        J = x.joints(E.n_right)
        ax = J[T + s] - J[R + s]
        if ax.length < 1.0:
            return None
        ax = ax.normalized()
        n = (J[M + s] - J[R + s])
        n = n - ax * n.dot(ax)
        if n.length < 2.0:
            # A straight limb's joint points where it folds: a knee its thigh's front, an elbow
            # behind its upper arm's front.
            n = x.q[up + s] @ Z * (-1.0 if arm else 1.0)
            n = n - ax * n.dot(ax)
            if n.length < 1e-3:
                return None
        return n.normalized()
    J = st.joints(E.n_right)
    ax = J[T + s] - J[R + s]
    if ax.length < 1.0:
        return None
    ax = ax.normalized()
    n = (J[M + s] - J[R + s])
    n = n - ax * n.dot(ax)
    if (n.length < 4.0) if not arm else (n.length < 1.0 or n.length > 7.0):
        return None
    n0, n1 = bend_dir(a), bend_dir(b)
    if n0 is None or n1 is None:
        return None
    want = (frame_of(a).inverted() @ n0) * (1.0 - w) + (frame_of(b).inverted() @ n1) * w
    want = frame_of(st) @ want
    want = want - ax * want.dot(ax)
    if want.length < 1e-3:
        return None
    turn = arc(n.normalized(), want.normalized())
    deg = math.degrees(min(turn.angle, 2 * math.pi - turn.angle))
    if deg < 0.01:
        return 0.0
    for c in (('ua', 'fa', 'hd') if arm else ('th', 'sn', 'ft')):
        st.q[c + s] = turn @ st.q[c + s]
    return deg


def mirror_q(q, a):
    """A part's turn mirrored across the body's middle (the plane across axis a: 0 x, 2 z), as the
    part on the other side wears it: every part's own +X is the figure's left, so its own X flips
    with the world's."""
    if a == 0:
        return Quaternion((q.w, q.x, -q.y, -q.z))
    return Quaternion((q.w, -q.x, -q.y, q.z)) @ Quaternion((0, 0, 1, 0))


def symmetrize(E, st):
    """Both sides the mirror of each other across the body's middle."""
    a = 0 if E.view == 'front' else 2          # across the body: x in front views, z otherwise
    c = E.mid
    def mq(q):
        return mirror_q(q, a)
    def mv(v):
        o = v.copy()
        o[a] = 2 * c - o[a]
        return o
    def avg(q1, q2):
        if q1.dot(q2) < 0:
            q2 = -q2
        o = Quaternion((q1.w + q2.w, q1.x + q2.x, q1.y + q2.y, q1.z + q2.z))
        o.normalize()
        return o
    # The trunk in the body's middle plane, untwisted; the head with it.
    st.hip[a] = c
    st.qp = avg(st.qp, mq(st.qp))
    st.tw = 0.0
    qc = st.qc
    head_w = st.hip + qc @ st.head
    head_w[a] = c
    st.head = qc.inverted() @ (head_w - st.hip)
    st.qh = avg(st.qh, mq(st.qh))
    # Shoulders and limbs.
    shN, shF = st.hip + qc @ st.sh['N'], st.hip + qc @ st.sh['F']
    m = (shN + mv(shF)) / 2
    st.sh['N'] = qc.inverted() @ (m - st.hip)
    st.sh['F'] = qc.inverted() @ (mv(m) - st.hip)
    for part in PARTS:
        q = avg(st.q[part + 'N'], mq(st.q[part + 'F']))
        st.q[part + 'N'] = q
        st.q[part + 'F'] = mq(q)
    c2 = (st.curl['N'] + st.curl['F']) / 2
    st.curl = {'N': c2, 'F': c2}


def symmetric_plants(E):
    """A symmetric move's contacts are mirrored too."""
    a = 0 if E.view == 'front' else 2
    c = E.mid
    for p in E.paths:
        for kind in ('hd', 'an'):
            n, f = p['plant'].get(kind + 'N'), p['plant'].get(kind + 'F')
            if not n or not f or n['mode'] != f['mode']:
                continue
            fa = f['at'].copy()
            fa[a] = 2 * c - fa[a]
            at = (n['at'] + fa) / 2
            n['at'] = at.copy()
            f['at'] = at.copy()
            f['at'][a] = 2 * c - at[a]
            if n['q'] is not None and f['q'] is not None:
                mq = mirror_q(f['q'], a)
                if n['q'].dot(mq) < 0:
                    mq = -mq
                q = Quaternion((n['q'].w + mq.w, n['q'].x + mq.x, n['q'].y + mq.y, n['q'].z + mq.z))
                q.normalize()
                n['q'] = q
                f['q'] = mirror_q(q, a)


def bend(q_upper, lower_dir, sign):
    """Bend of an elbow (sign 1) or knee (sign -1) in degrees: the angle between the two segments,
    or below zero when the joint is bent the wrong way (past straight, away from the side it folds
    to: an elbow folds toward its upper arm's front, a knee toward its thigh's back)."""
    y1, z1 = q_upper @ Y, q_upper @ Z
    wrong = -sign * lower_dir.dot(z1)
    if wrong > math.sin(math.radians(5.0)):
        return -math.degrees(math.asin(min(1.0, wrong)))
    return math.degrees(y1.angle(lower_dir))


def retwist(E, st, s):
    """An elbow that looks bent the wrong way is an upper arm turned the wrong way about itself: the
    arm's front is turned to face the way its forearm folds (the shoulder rolls, the hand doesn't
    move), when that's within a shoulder's roll of where it naturally faces."""
    ua_y, fa_y = st.q['ua' + s] @ Y, st.q['fa' + s] @ Y
    fold = fa_y - ua_y * fa_y.dot(ua_y)
    if fold.length < 0.12:
        return False
    fold.normalize()
    import solve
    nat = solve.natural_front(st, 'hd' + s)
    if fold.dot(nat) < math.cos(math.radians(100)):
        return False
    st.q['ua' + s] = frame(ua_y, fold)
    return True


def hinges(E, st, plants):
    """Elbows and knees bend one way, between straight and 150 degrees."""
    for s in SIDES:
        for up, lo, sign, limb, key in (('ua', 'fa', 1, 'hd' + s, 'elbow'), ('th', 'sn', -1, 'an' + s, 'knee')):
            if limb in plants:
                continue          # the IK's own hinge limit holds a planted limb
            q_up = st.q[up + s]
            d = st.q[lo + s] @ Y
            b = bend(q_up, d, sign)
            lo_lim, hi_lim = LIMITS[key]
            if b < 0 and up == 'ua' and retwist(E, st, s):
                continue
            if b < 0:
                # Past straight: the lower segment comes back into line, about the joint's hinge.
                turn = Quaternion(q_up @ X, math.radians(sign * -b))
                want = 0.0
            elif b > hi_lim:
                axis = (q_up @ Y).cross(d)
                if axis.length < 1e-6:
                    continue
                turn = Quaternion(axis.normalized(), math.radians(hi_lim - b))
                want = hi_lim
            else:
                continue
            st.q[lo + s] = turn @ st.q[lo + s]
            end = 'hd' if up == 'ua' else 'ft'
            st.q[end + s] = turn @ st.q[end + s]
            E.note('%s %s%s bent %.0f° → %.0f°' % (key, lo, s, b, want))


def plant_wrists(E, keys):
    """A planted palm's fingers point within a right angle of its forearm (a wrist doesn't fold back
    on itself): if they don't, the hand is turned about the surface so they point along the forearm."""
    for pi, p in enumerate(E.paths):
        for limb in ('hdN', 'hdF'):
            pl = p['plant'].get(limb)
            if not pl or pl['q'] is None:
                continue
            s = limb[-1]
            fa = sum(((st.q['fa' + s] @ Y) for st in keys[pi].values()), Vector((0, 0, 0)))
            if fa.length < 1e-6:
                continue
            fa.normalize()
            q = pl['q']
            if math.degrees((q @ Y).angle(fa)) <= LIMITS['wrist'] + 2:
                continue
            n = q @ Z
            along = fa - n * fa.dot(n)
            if along.length < 0.25:
                continue
            pl['q'] = frame(along, n)
            E.note('wrist %s: the planted hand turned to point along its forearm' % limb)


def plant_soles(E, keys):
    """A foot that rocks on its toes or heel keeps its whole sole on or above the floor: its pivot
    is lifted by what its lowest point would otherwise sink at any key."""
    for pi, p in enumerate(E.paths):
        for limb in ('anN', 'anF'):
            pl = p['plant'].get(limb)
            if not pl or pl['q'] is not None or 'h' not in pl:
                continue
            s = limb[-1]
            local = Vector(pl['local'])
            low = 0.0
            for st in keys[pi].values():
                q = st.q['ft' + s]
                low = min(low, min((q @ (Vector(pr) - local)).y for pr in FOOT_PROBES))
            want = pl['h'] + max(0.0, -low - 0.15)
            if abs(pl['at'].y - want) > 0.02:
                pl['at'].y = want


def wrists(E, st, plants):
    for s in SIDES:
        if ('hd' + s) in plants and plants['hd' + s]['q'] is not None:
            st.q['hd' + s] = plants['hd' + s]['q'].copy()
            continue
        fa, hd = st.q['fa' + s] @ Y, st.q['hd' + s] @ Y
        a = math.degrees(hd.angle(fa))
        if a > LIMITS['wrist']:
            axis = hd.cross(fa)
            if axis.length > 1e-6:
                st.q['hd' + s] = Quaternion(axis.normalized(), math.radians(a - LIMITS['wrist'])) @ st.q['hd' + s]
                E.note('wrist %s %.0f° → %.0f°' % (s, a, LIMITS['wrist']))


def ankle_bend(st, s):
    """+ toes toward the shin (dorsiflexion), - pointed (plantarflexion), degrees."""
    return 90.0 - math.degrees((st.q['ft' + s] @ Y).angle(-(st.q['sn' + s] @ Y)))


def ankles(E, st, plants):
    for s in SIDES:
        pl = plants.get('an' + s)
        if pl and pl['q'] is not None:
            continue              # a flat sole is where the floor puts it
        a = ankle_bend(st, s)
        over = a - LIMITS['ankle_dorsiflexion'] if a > LIMITS['ankle_dorsiflexion'] else (a + LIMITS['ankle_plantarflexion'] if a < -LIMITS['ankle_plantarflexion'] else 0.0)
        if not over:
            continue
        ft, sn = st.q['ft' + s] @ Y, st.q['sn' + s] @ Y
        axis = ft.cross(-sn)        # turning the toes toward the shin
        if axis.length < 1e-6:
            axis = st.q['ft' + s] @ X
        st.q['ft' + s] = Quaternion(axis.normalized(), math.radians(-over)) @ st.q['ft' + s]
        E.note('ankle %s %.0f° → %.0f°' % (s, a, a - over))


def hips(E, st, plants):
    """A thigh against the trunk's line: no further forward than the hip and the low back fold
    together, no further back than they arch."""
    up = st.qp @ Y
    fwd = st.qp @ Z
    for s in SIDES:
        if ('an' + s) in plants:
            continue
        d = st.q['th' + s] @ Y
        a = math.degrees(d.angle(-up))
        lim = LIMITS['hip_flexion'] if d.dot(fwd) >= 0 else LIMITS['hip_extension']
        if a <= lim:
            continue
        axis = d.cross(-up)
        if axis.length < 1e-6:
            continue
        turn = Quaternion(axis.normalized(), math.radians(a - lim))
        for part in ('th', 'sn', 'ft'):
            st.q[part + s] = turn @ st.q[part + s]
        E.note('hip %s %.0f° → %.0f°' % (s, a, lim))


def raise_mid(E, st, limb, clear):
    """An elbow or knee below the floor swings up about the line from its shoulder or hip to its
    wrist or ankle, by the least that clears it (both ends stay where they are)."""
    s = limb[-1]
    arm = limb[0] == 'h'
    J = st.joints(E.n_right)
    root, mid, end = J[('sh' if arm else 'hp') + s], J[('el' if arm else 'kn') + s], J[('wr' if arm else 'an') + s]
    need = surface_under(E, mid, 0.0) + clear - mid.y
    if need <= 0.05:
        return
    axis = end - root
    if axis.length < 1e-3:
        return
    dn = axis.normalized()
    c = root + dn * (mid - root).dot(dn)
    u = mid - c
    h = u.length
    if h < 0.5:
        return
    u = u / h
    v = dn.cross(u)
    # Height round the circle: c.y + h (cos t u.y + sin t v.y) >= floor + clear.
    r = math.hypot(u.y, v.y)
    if r < 1e-6:
        return
    want = (surface_under(E, mid, 0.0) + clear - c.y) / h
    base = math.atan2(v.y, u.y)
    if want >= r:
        t = base                                  # as high as it goes
    else:
        w = math.acos(max(-1.0, min(1.0, want / r)))
        t = min((base + w, base - w), key=lambda a: abs(math.atan2(math.sin(a), math.cos(a))))
    new_mid = c + (u * math.cos(t) + v * math.sin(t)) * h
    up, lo = ('ua', 'fa') if arm else ('th', 'sn')
    st.q[up + s] = arc(mid - root, new_mid - root) @ st.q[up + s]
    st.q[lo + s] = arc(end - mid, end - new_mid) @ st.q[lo + s]
    E.note('floor: %s swung up %.1f cm' % (('el' if arm else 'kn') + s, need))


def floor(E, st, plants):
    """Nothing below the floor (or the top of the prop it's over): feet, hands, elbows, knees and
    the head are lifted clear."""
    for s in SIDES:
        if ('hd' + s) not in plants:
            raise_mid(E, st, 'hd' + s, 3.3)
        if ('an' + s) not in plants:
            raise_mid(E, st, 'an' + s, 4.6)
    J = st.joints(E.n_right)
    for s in SIDES:
        if ('an' + s) not in plants:
            an, q = J['an' + s], st.q['ft' + s]
            low = min((an + q @ Vector(pr)).y - surface_under(E, an + q @ Vector(pr), 0.0) for pr in FOOT_PROBES)
            if low < -0.2:
                solve_limb(st, 'an' + s, an + UP * (-low - 0.05), E.n_right)
        if ('hd' + s) not in plants:
            wr = J['wr' + s]
            need = surface_under(E, wr, 0.0) + PALM_H - 0.2 - wr.y
            tip = wr + st.q['hd' + s] @ Vector((0, 9.0, 0))
            need = max(need, surface_under(E, tip, 0.0) + 1.0 - tip.y)
            if need > 0.15:
                solve_limb(st, 'hd' + s, wr + UP * (need + 0.05), E.n_right)
    J = st.joints(E.n_right)
    need = surface_under(E, J['head'], 0.0) + 9.4 - J['head'].y
    if need > 0.05:
        # The head rests on the floor: the neck bends, the head keeps its distance from the neck.
        neck = J['neck']
        want = J['head'] + UP * need
        d = (want - neck)
        d = d.normalized() * (J['head'] - neck).length
        st.head = st.qc.inverted() @ (neck + d - st.hip)


def reach(E, st, plants):
    """What's planted is within reach: a shoulder joint slides toward its hand a little, then the
    whole body moves the rest of the way."""
    for _ in range(6):
        J = st.joints(E.n_right)
        shift = Vector((0, 0, 0))
        for limb, pl in plants.items():
            s = limb[-1]
            arm = limb[0] == 'h'
            q = pl['q'] if pl['q'] is not None else st.q[('hd' if arm else 'ft') + s]
            target = Vector(pl['at']) - q @ Vector(pl['local'])
            root = J[('sh' if arm else 'hp') + s]
            reach_max = (LEN['ua'] + LEN['fa'] if arm else LEN['th'] + LEN['sn']) - REACH_SLACK
            d = target - root
            excess = d.length - reach_max
            if excess <= 1e-3:
                continue
            step = d.normalized() * excess
            if arm:
                # The shoulder's give first.
                rest = Vector((x_of(s, E.n_right) * LEN['shoulder'], LEN['torso'], 0))
                off = st.sh[s] + st.qc.inverted() @ step - rest
                if off.length > GIVE:
                    off = off.normalized() * GIVE
                took = st.qc @ (rest + off - st.sh[s])
                st.sh[s] = rest + off
                step = step - took
            if step.length > 1e-3:
                if step.length > shift.length:
                    shift = step
        if shift.length < 1e-3:
            return
        st.hip = st.hip + shift
        if shift.length > 0.5:
            E.note('reach: the body moved %.1f cm to keep a contact in reach' % shift.length)


# Body-segment masses and centres (Winter, Biomechanics and Motor Control of Human Movement).
MASS = {'head': 0.081, 'trunk': 0.497, 'ua': 0.028, 'fa': 0.016, 'hand': 0.006, 'th': 0.1, 'sn': 0.0465, 'foot': 0.0145}


def centre_of_mass(st, n_right):
    J = st.joints(n_right)
    c = J['head'] * MASS['head'] + (J['hip'] + (J['neck'] - J['hip']) * 0.5) * MASS['trunk']
    for s in SIDES:
        c += (J['sh' + s] + (J['el' + s] - J['sh' + s]) * 0.436) * MASS['ua']
        c += (J['el' + s] + (J['wr' + s] - J['el' + s]) * 0.43) * MASS['fa']
        c += (J['wr' + s] + st.q['hd' + s] @ Vector((0, 5, 0))) * MASS['hand']
        c += (J['hp' + s] + (J['kn' + s] - J['hp' + s]) * 0.433) * MASS['th']
        c += (J['kn' + s] + (J['an' + s] - J['kn' + s]) * 0.433) * MASS['sn']
        c += (J['an' + s] + st.q['ft' + s] @ Vector((0, 5, -4))) * MASS['foot']
    return c


def hull(points):
    pts = sorted(set((round(p[0], 4), round(p[1], 4)) for p in points))
    if len(pts) < 3:
        return pts
    def cr(o, a, b):
        return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lower, upper = [], []
    for p in pts:
        while len(lower) >= 2 and cr(lower[-2], lower[-1], p) <= 0:
            lower.pop()
        lower.append(p)
    for p in reversed(pts):
        while len(upper) >= 2 and cr(upper[-2], upper[-1], p) <= 0:
            upper.pop()
        upper.append(p)
    return lower[:-1] + upper[:-1]


def into_hull(p, h, margin):
    """The smallest move (dx, dz) that brings point p `margin` inside a convex hull h (counter-
    clockwise), by pushing it in from each edge it's outside of."""
    x, z = p
    for _ in range(8):
        worst, push = 0.0, None
        for i in range(len(h)):
            a, b = h[i], h[(i + 1) % len(h)]
            ex, ez = b[0] - a[0], b[1] - a[1]
            l = math.hypot(ex, ez) or 1.0
            # Inward normal of a counter-clockwise edge: (-ez, ex).
            d = (-(ez) * (x - a[0]) + ex * (z - a[1])) / l
            if margin - d > worst:
                worst, push = margin - d, (-ez / l, ex / l)
        if push is None:
            break
        x += push[0] * worst
        z += push[1] * worst
    return x - p[0], z - p[1]


def footprint(E, st, plants):
    """The soles' points on the floor of a figure standing on its feet alone, as a hull; or None."""
    if not E.balanced or 'hdN' in plants or 'hdF' in plants:
        return None
    J = st.joints(E.n_right)
    if J['hip'].y < 35:
        return None
    pts = []
    for s in SIDES:
        pl = plants.get('an' + s)
        if not pl:
            continue
        q = pl['q'] if pl['q'] is not None else st.q['ft' + s]
        ankle = Vector(pl['at']) - q @ Vector(pl['local'])
        for pr in FOOT_PROBES:
            w = ankle + q @ Vector(pr)
            if w.y < 1.2:
                pts.append((w.x, w.z))
    h = hull(pts)
    return h if len(h) >= 3 else None


def off_balance(E, st, plants):
    """How far (cm) the centre of mass is outside the feet's footprint."""
    h = footprint(E, st, plants)
    if not h:
        return 0.0
    c = centre_of_mass(st, E.n_right)
    dx, dz = into_hull((c.x, c.z), h, 0.0)
    return math.hypot(dx, dz)


def balance(E, st, plants):
    """Standing on its feet alone (nothing else to lean on, not thrown about), the figure's centre
    of mass is over its feet: the whole body shifts along the floor until it is."""
    if not E.balanced:
        return
    if 'hdN' in plants or 'hdF' in plants:
        return
    J = st.joints(E.n_right)
    if J['hip'].y < 35:
        return
    pts = []
    for s in SIDES:
        pl = plants.get('an' + s)
        if not pl:
            continue
        q = pl['q'] if pl['q'] is not None else st.q['ft' + s]
        ankle = Vector(pl['at']) - q @ Vector(pl['local'])
        for pr in FOOT_PROBES:
            w = ankle + q @ Vector(pr)
            if w.y < 1.2:
                pts.append((w.x, w.z))
    h = hull(pts)
    if len(h) < 3:
        return
    c = centre_of_mass(st, E.n_right)
    # The hull's margin can't be more than the footprint allows.
    dx, dz = into_hull((c.x, c.z), h, 1.0)
    d = math.hypot(dx, dz)
    if d < 0.05:
        return
    # (A pose that's far off its feet isn't standing on them alone: something else holds it that
    # this doesn't know about. It's left as it is, and said.)
    moved = getattr(st, 'balanced_by', 0.0)
    if d + moved > 14.0:
        E.note('balance: %.0f cm off its feet, left as it is' % (d + moved))
        return
    st.balanced_by = moved + d
    st.hip = st.hip + Vector((dx, 0, dz))
    if d > 1.0:
        E.note('balance: the body moved %.1f cm over its feet' % d)


# ---------------------------------------------------------------------- the family's own edits
def family(E, keys):
    """Apply the family's edits (tools/blender/families: "rig": {"edits": [...]}, see edits.py) to
    its key poses. An edit names a pose; a via key between two named poses gets both ends' edits,
    blended. Returns how far anything moved (cm; 0 when the family has no edits)."""
    if not ((E.fam.get('rig') or {}).get('edits')):
        return 0.0
    named_keys(E, keys)
    named = {}
    for pi, p in enumerate(E.paths):
        named.setdefault(p['from'], keys[pi][0])
        named.setdefault(p['to'], keys[pi][S])
    delta = edits.apply_all(E, named)
    for pi, p in enumerate(E.paths):
        a, b = delta.get(p['from']), delta.get(p['to'])
        for i, st in keys[pi].items():
            if i not in (0, S):
                edits.blend(E, st, a, b, i / S)
    return 1.0


# ---------------------------------------------------------------------- feet that step
LIFT = 1.6     # cm a stepping foot is off the floor before it travels, and after
def touchdown(E, keys, result):
    """A free foot that leaves the floor, or comes down on it, does so straight up or down: two
    sixteenths of the way from that end it's right over its spot on the floor, a little above it,
    and turned as it is there; the keys between are on that line. (Between two keys the rig's foot
    swings in an arc, which would drag it along the floor: a scuff the eye catches at once.)
    Returns how far it moved any ankle (cm)."""
    n = 0.0
    at_key = {id(st): pls for st, pls, _ in named_keys(E, keys)}
    for pi, p in enumerate(E.paths):
        k = keys[pi]
        for s in SIDES:
            limb = 'an' + s
            if limb in p['plant']:
                continue
            def low(st):
                J = st.joints(E.n_right)
                an, q = J['an' + s], st.q['ft' + s]
                return min((an + q @ Vector(pr)).y - surface_under(E, an + q @ Vector(pr), 0.0) for pr in FOOT_PROBES), J['an' + s]
            l0, a0 = low(k[0])
            l1, a1 = low(k[S])
            for end, other, le, ae, lo, ao, sgn in ((0, S, l0, a0, l1, a1, 1), (S, 0, l1, a1, l0, a0, -1)):
                if le > 0.6 or (ao - ae).length < 3.0 or lo < 0.6 and abs(ao.y - ae.y) < 1.0:
                    continue
                at = end + 2 * sgn
                ref = k[end]
                for i in range(end + sgn, at + sgn, sgn):
                    st = k[i] if i in k else result[pi][i].copy()
                    frac = abs(i - end) / 2.0
                    target = ae + UP * (LIFT * frac)
                    # Turned as at the end, the foot's lowest point then LIFT above the floor.
                    before = st.joints(E.n_right)['an' + s]
                    st.q['ft' + s] = ref.q['ft' + s].copy()
                    # (Its knee pointing as at that end, against the pelvis: as that end is played,
                    # posed on its contact where it's planted.)
                    pl = at_key.get(id(ref), {}).get(limb)
                    if pl is not None:
                        import solve
                        ref = ref.copy()
                        Jp = ref.joints(E.n_right)
                        qf = pl['q'] if pl['q'] is not None else ref.q['ft' + s]
                        ref.q['ft' + s] = qf.copy()
                        tgt = Vector(pl['at']) - qf @ Vector(pl['local'])
                        solve_limb(ref, limb, tgt, E.n_right, solve.pole_point(Jp['hp' + s], Jp['kn' + s], Jp['an' + s], ref, limb, pl, solve.hinge_ref(E, ref, limb)))
                    Jr = ref.joints(E.n_right)
                    ax = Jr['an' + s] - Jr['hp' + s]
                    kn = Jr['kn' + s] - Jr['hp' + s]
                    kn = kn - ax.normalized() * kn.dot(ax.normalized()) if ax.length > 1e-3 else kn
                    if kn.length < 2.0:
                        kn = ref.q['th' + s] @ Z
                    pole = st.joints(E.n_right)['hp' + s] + st.qp @ (ref.qp.inverted() @ kn.normalized()) * 50.0
                    solve_limb(st, limb, target, E.n_right, pole)
                    if i not in k:
                        st.touch = True     # a key for the foot only: the rest of it is the blend there
                    k[i] = st
                    n = max(n, (st.joints(E.n_right)['an' + s] - before).length)
    return n


# ---------------------------------------------------------------------- keys where a rule still breaks
def more_keys(E, keys, result, tol=0.2):
    """Between its keys a path can still break a contact (its planted point out of reach) or dip
    below the floor: the worst such pose of each path becomes a key (as solved), for the corrections
    to work on. Returns how many were added."""
    added = 0
    for pi, p in enumerate(E.paths):
        worst, at = tol, None
        for i in range(1, S):
            if i in keys[pi]:
                continue
            st = result[pi][i]
            J = st.joints(E.n_right)
            err = 0.0
            for limb, pl in p['plant'].items():
                s = limb[-1]
                arm = limb[0] == 'h'
                end = J[('wr' if arm else 'an') + s]
                q = st.q[('hd' if arm else 'ft') + s]
                err = max(err, (end + q @ Vector(pl['local']) - Vector(pl['at'])).length)
            for s in SIDES:
                if ('an' + s) not in p['plant']:
                    an, q = J['an' + s], st.q['ft' + s]
                    err = max(err, -min((an + q @ Vector(pr)).y - surface_under(E, an + q @ Vector(pr), 0.0) for pr in FOOT_PROBES) - 0.1)
            err = max(err, off_balance(E, st, p['plant']) / 4.0)
            if err > worst:
                worst, at = err, i
        if at is not None and len(keys[pi]) < 9:
            keys[pi][at] = result[pi][at].copy()
            added += 1
    return added
