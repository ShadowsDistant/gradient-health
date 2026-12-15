"""What the bake works out about a move before and after Blender solves it: the props' surfaces,
what's planted on them, where the rig strays from the app's picture, the corrections every move gets
(symmetry, balance, joint ranges, a weight held in both hands) and the ones its family asks for.
"""
import math

import bpy
from mathutils import Quaternion, Vector

from rig import LEN, LIMBS, LIMITS, SIDES, frame, to_b, x_of
from state import PARTS, State, Y, Z, arc

S = 16
UP = Vector((0, 1, 0))
# The shoe's sole in the foot's own axes (src/engine/figure3d.js FOOT_PROBES): toe tip, toe, ball,
# heel, back of the heel, and the ball's and heel's edges. The ankle is 8 above a flat sole.
FOOT_PROBES = [(0, 18.4, -6.2), (0, 16.5, -7.6), (0, 12, -8), (0, -4.5, -8), (0, -7.2, -5), (4.8, 11, -7.9), (-4.8, 11, -7.9), (3.8, -3, -7.9), (-3.8, -3, -7.9)]
BALL = Vector((0, 12, -8))
HEEL = Vector((0, -4.5, -8))
TOE = Vector((0, 16.5, -7.6))
TIP = Vector((0, 18.4, -6.2))
BACK_HEEL = Vector((0, -7.2, -5))
ANKLE_H = 8.0
PALM_H = 2.05      # a wrist above the surface its palm lies on
STILL = 2.0        # cm a planted point may wander in the app's picture and still count as planted
NEAR = 2.6         # cm above a surface that still counts as on it


# ---------------------------------------------------------------------- props
def props(E):
    """The surfaces a body can rest on: the floor, the tops of solid props, walls and bars. Also put
    them in the scene as simple shapes, so the .blend shows what the figure touches."""
    d = E.d
    E.tops = []
    for sd in d.get('solids', []):
        m, size = sd['m'], sd['size']
        xs, ys, zs = [], [], []
        for sx in (-0.5, 0.5):
            for sy in (-0.5, 0.5):
                for sz in (-0.5, 0.5):
                    lx, ly, lz = sx * size[0], sy * size[1], sz * size[2]
                    xs.append(m[0] * lx + m[4] * ly + m[8] * lz + m[12])
                    ys.append(m[1] * lx + m[5] * ly + m[9] * lz + m[13])
                    zs.append(m[2] * lx + m[6] * ly + m[10] * lz + m[14])
        E.tops.append({'x0': min(xs), 'x1': max(xs), 'y0': min(ys), 'y': max(ys), 'z0': min(zs), 'z1': max(zs)})
    E.walls = d.get('walls', [])
    E.bars = d.get('bars', [])
    scene = bpy.context.scene
    def box(name, x0, x1, y0, y1, z0, z1):
        me = bpy.data.meshes.new(name)
        v = [to_b((x, y, z)) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]
        me.from_pydata(v, [], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)])
        ob = bpy.data.objects.new(name, me)
        ob.display_type = 'WIRE'
        scene.collection.objects.link(ob)
    box('floor', -150, 150, -1, 0, -80, 80)
    for i, t in enumerate(E.tops):
        box('solid.%d' % i, t['x0'], t['x1'], t['y0'], t['y'], t['z0'], t['z1'])
    for i, w in enumerate(E.walls):
        box('wall.%d' % i, w['x'], w['x'] + 8 * w.get('side', 1), 0, 240, -75, 75)


def surface_under(E, p, margin=3.0):
    """The height of what's under a point: the floor, or a solid prop's top it stands over."""
    h = 0.0
    for t in E.tops:
        if t['x0'] - margin <= p.x <= t['x1'] + margin and t['z0'] - margin <= p.z <= t['z1'] + margin and p.y >= t['y'] - 4.0:
            h = max(h, t['y'])
    return h


def spread(pts):
    """How far a set of points wanders from its middle."""
    c = sum(pts, Vector((0, 0, 0))) / len(pts)
    return max((p - c).length for p in pts), c


def mean_q(qs):
    ref = qs[0]
    acc = [0.0, 0.0, 0.0, 0.0]
    for q in qs:
        sgn = 1.0 if (q.w * ref.w + q.x * ref.x + q.y * ref.y + q.z * ref.z) >= 0 else -1.0
        acc[0] += sgn * q.w; acc[1] += sgn * q.x; acc[2] += sgn * q.y; acc[3] += sgn * q.z
    out = Quaternion(acc)
    out.normalize()
    return out


def angle_between(a, b):
    """Degrees between two rotations (0..180)."""
    d = abs(a.w * b.w + a.x * b.x + a.y * b.y + a.z * b.z)
    return math.degrees(2 * math.acos(min(1.0, d)))


def turned(qs):
    """The most (degrees) any of these rotations differs from the first."""
    return max(angle_between(q, qs[0]) for q in qs)


# ---------------------------------------------------------------------- contacts
def find_plants(E):
    """Per path: which hands and feet stay on something from its start to its end, where, and how
    (a flat sole, the ball of the foot, the heel, a palm, a grip)."""
    off = (E.fam.get('rig') or {}).get('free', [])
    for p in E.paths:
        p['plant'] = {}
        Js = [st.joints(E.n_right) for st in p['app']]
        for limb in LIMBS:
            if limb in off:
                continue
            s = limb[-1]
            pl = plant_foot(E, p, Js, s) if limb[0] == 'a' else plant_hand(E, p, Js, s, limb)
            if pl:
                pl['tgt'] = p['holds'].get(limb + '@')
                p['plant'][limb] = pl
    # The same contact in several paths is one point: a foot doesn't shuffle between two steps. (A
    # hand or foot the 2D pose holds on the same target in both is on the same point, even where the
    # lift drew it a few centimetres apart.)
    def same(a, b):
        d = (Vector(a['at']) - Vector(b['at'])).length
        return a['mode'] == b['mode'] and (d < 2.5 or (d < 6.0 and a.get('tgt') is not None and a.get('tgt') == b.get('tgt')))
    for limb in LIMBS:
        found = [p['plant'][limb] for p in E.paths if limb in p['plant']]
        groups = []
        for pl in found:
            for g in groups:
                if same(g[0], pl):
                    g.append(pl)
                    break
            else:
                groups.append([pl])
        for g in groups:
            at = sum((Vector(pl['at']) for pl in g), Vector((0, 0, 0))) / len(g)
            q = mean_q([pl['q'] for pl in g]) if g[0]['q'] is not None else None
            for pl in g:
                pl['at'] = at.copy()
                pl['q'] = q.copy() if q is not None else None
    # A foot that rolls onto its ball or heel in one path and stands flat in the next (sharing a
    # pose) turns about the point of the flat sole that's on the floor: the two contacts agree, so
    # the foot doesn't shift where one path hands over to the other.
    for limb in ('anN', 'anF'):
        for p in E.paths:
            pl = p['plant'].get(limb)
            if not pl or pl['mode'] not in ('ball', 'heel'):
                continue
            for p2 in E.paths:
                fl = p2['plant'].get(limb)
                if fl is None or fl['mode'] != 'flat' or not ({p['from'], p['to']} & {p2['from'], p2['to']}):
                    continue
                at = Vector(fl['at']) + fl['q'] @ Vector(pl['local'])
                if (at - Vector(pl['at'])).length < 6.0:
                    pl['at'] = Vector((at.x, pl['at'][1], at.z))
                break


def plant_foot(E, p, Js, s):
    qs = [st.q['ft' + s] for st in p['app']]
    an = [J['an' + s] for J in Js]
    hp = [J['hp' + s] for J in Js]
    def probe(local):
        return [an[i] + qs[i] @ Vector(local) for i in range(len(an))]
    def low(pts):
        return max(pt.y - surface_under(E, pt) for pt in pts)
    ball, heel = probe(BALL), probe(HEEL)
    ball_still, ball_c = spread(ball)
    heel_still, heel_c = spread(heel)
    an_still, an_c = spread(an)
    ball_on, heel_on = low(ball) < NEAR, low(heel) < NEAR
    if an_still < STILL and ball_on and heel_on and turned(qs) < 12:
        h = surface_under(E, an_c)
        fwd = sum((q @ Y for q in qs), Vector((0, 0, 0)))
        fwd.y = 0
        if fwd.length < 1e-3:
            fwd = Vector((1, 0, 0))
        return {'mode': 'flat', 'on': 'floor' if h == 0 else 'top', 'at': Vector((an_c.x, h + ANKLE_H, an_c.z)), 'local': Vector((0, 0, 0)), 'q': frame(fwd, UP)}
    # A whole leg that doesn't move needs no contact to hold it.
    moving = spread(hp)[0] > 0.5 or an_still > 0.5 or turned(qs) > 2
    if not moving:
        return None
    # A foot that rocks on its front or on its heel: it turns about the point of its sole that
    # stays put best (the ball, the toes or the toe tip; the heel or its back edge).
    # (The point to turn about: the one that would lift the rest of the sole least off the floor to
    # keep it all above it, as the foot tips; then the stillest.)
    best = None
    for mode, pts in (('ball', (BALL, TOE, TIP)), ('heel', (HEEL, BACK_HEEL))):
        for local in pts:
            w = probe(local)
            still, c = spread(w)
            if still >= STILL or low(w) >= NEAR:
                continue
            sink = max(0.0, -min((q @ (Vector(pr) - Vector(local))).y for q in qs for pr in FOOT_PROBES) - 0.15)
            score = (round(sink, 1), still)
            if best is None or score < best[0]:
                best = (score, mode, local, c)
    if best is None and p['holds'].get('an' + s) == 'fixed' and an_still < STILL and an_c.y < 30.0:
        # A foot the 2D pose holds by its ankle, drawn a little off the floor with its heel up (a
        # back foot on its toes): it stands on its toes, and turns about them instead.
        heel_up = sum((q @ Y).y for q in qs) / len(qs) < -0.25
        if heel_up:
            pitch = sum(math.degrees(math.asin(max(-1.0, min(1.0, -(q @ Y).y)))) for q in qs) / len(qs)
            local = TIP if pitch > 50 else TOE
            w = probe(local)
            if low(w) < 20.0:
                best = ((0, 0), 'ball', local, spread(w)[1])
    if best is None:
        return None
    _, mode, local, c = best
    h = surface_under(E, c)
    return {'mode': mode, 'on': 'floor' if h == 0 else 'top', 'at': Vector((c.x, h, c.z)), 'local': Vector(local), 'q': None, 'h': h}


def plant_hand(E, p, Js, s, limb):
    held = p['holds'].get(limb)
    if held == 'body':
        return None
    qs = [st.q['hd' + s] for st in p['app']]
    wr = [J['wr' + s] for J in Js]
    sh = [J['sh' + s] for J in Js]
    still, c = spread(wr)
    if still >= STILL:
        return None
    grip = [Vector(sm['grip'][s]) for sm in p['samples']]
    g = sum(grip, Vector((0, 0, 0))) / len(grip)
    h = surface_under(E, c)
    palm_down = min((q @ Z).dot(-UP) for q in qs)
    if c.y - h < 6.0 and palm_down > 0.6 and turned(qs) < 20:
        fwd = sum((q @ Y for q in qs), Vector((0, 0, 0)))
        fwd.y = 0
        if fwd.length < 1e-3:
            fwd = Vector((1, 0, 0))
        return {'mode': 'palm', 'on': 'floor' if h == 0 else 'top', 'at': Vector((c.x, h + PALM_H, c.z)), 'local': Vector((0, 0, 0)), 'q': frame(fwd, -UP)}
    for b in E.bars:
        if abs(g.y - b['y']) < 6 and (b['dip'] or abs(g.x - b['x']) < 6):
            return {'mode': 'grip', 'on': 'bar', 'at': c.copy(), 'local': Vector((0, 0, 0)), 'q': mean_q(qs)}
    for w in E.walls:
        if abs(c.x - w['x']) < 9 and c.y > 30:
            return {'mode': 'wall', 'on': 'wall', 'at': c.copy(), 'local': Vector((0, 0, 0)), 'q': mean_q(qs)}
    # Held on something the 2D pose names (a chair's edge, a table, the other knee), or simply still
    # while its shoulder travels: something is holding it.
    if held == 'fixed' or spread(sh)[0] > 3.0:
        return {'mode': 'hold', 'on': 'kit', 'at': c.copy(), 'local': Vector((0, 0, 0)), 'q': mean_q(qs)}
    return None


def hinge_refs(E, keys):
    """For each planted hand or foot, the way its elbow or knee points (against the chest or the
    pelvis) at the key where that limb is bent most, if it's clearly bent anywhere."""
    out = {}
    for limb in LIMBS:
        s = limb[-1]
        arm = limb[0] == 'h'
        best = 6.0
        for pi, p in enumerate(E.paths):
            if limb not in p['plant']:
                continue
            for st in keys[pi].values():
                J = st.joints(E.n_right)
                root, mid, end = J[('sh' if arm else 'hp') + s], J[('el' if arm else 'kn') + s], J[('wr' if arm else 'an') + s]
                ax = end - root
                if ax.length < 1e-3:
                    continue
                ax.normalize()
                n = (mid - root) - ax * (mid - root).dot(ax)
                if n.length > best:
                    best = n.length
                    out[limb] = (st.qc if arm else st.qp).inverted() @ n.normalized()
    return out


def hinge_ref(E, st, limb):
    """hinge_refs' direction for a limb, in the figure's space for this pose (or None)."""
    d = getattr(E, 'hinge', {}).get(limb)
    if d is None:
        return None
    return (st.qc if limb[0] == 'h' else st.qp) @ d


def pole_point(root, mid, end, st, limb, pl=None, ref=None):
    """Where a limb's pole target goes: out from the limb, the way its elbow or knee points. A knee
    over a planted foot points where the foot does: it tracks over the toes all the way down. ref: the
    way this planted limb bends where it's clearly bent (hinge_refs), which a nearly straight one
    takes."""
    s = limb[-1]
    arm = limb[0] == 'h'
    axis = end - root
    n = (mid - root) - axis * ((mid - root).dot(axis) / max(axis.length_squared, 1e-9))
    # The way the joint folds anyway: a knee points where its thigh's front does, an elbow away
    # from its upper arm's front. A nearly straight limb says little about where its joint points
    # (a centimetre off its line, any way round), so there that decides; and where a limb is just
    # bent, the two are blended, so the pole never swings about as a limb straightens.
    front = natural_front(st, limb)
    out = -front if arm else front
    if pl is not None and not arm and pl['mode'] in ('flat', 'ball'):
        # Over a planted foot the kneecap faces where the toes point.
        toes = (pl['q'] if pl['q'] is not None else st.q['ft' + s]) @ Y
        toes.y = 0
        if toes.length > 0.5:
            out = toes.normalized()
    a = axis.normalized() if axis.length > 1e-6 else Vector((0, -1, 0))
    out = out - a * out.dot(a)
    if out.length < 1e-4:
        out = Vector((0, 0, 1)) - a * a.z
    out.normalize()
    w = min(1.0, max(0.0, (n.length - 1.5) / 3.0))
    if n.length > 1e-6 and n.normalized().dot(out) < -0.2 and n.length < 6.0:
        w = 0.0                     # a slight bend the wrong way round is noise, not a pose
    if ref is not None:
        # (A planted limb bends the same way against the trunk all through the move.)
        r = ref - a * ref.dot(a)
        if r.length > 1e-3:
            out = r.normalized()
            w = 0.0
    d = out * (1.0 - w) + (n.normalized() * w if n.length > 1e-6 else Vector((0, 0, 0)))
    if d.length < 1e-4:
        d = out
    d.normalize()
    if pl is not None and not arm and pl['mode'] in ('flat', 'ball'):
        # A knee standing over its planted foot tracks over the toes: the more it bends, the more
        # that decides (a straight leg's knee has nowhere to go).
        q = pl['q'] if pl['q'] is not None else st.q['ft' + s]
        ankle = Vector(pl['at']) - q @ Vector(pl['local'])
        k = knee_over_foot(root, ankle, q @ Y, mid)
        if k is not None and (k - mid).length < 10.0 and mid.y > ankle.y + 15.0:
            c = root + (ankle - root) * ((k - root).dot(ankle - root) / max((ankle - root).length_squared, 1e-9))
            h = (k - c).length
            w2 = min(1.0, max(0.0, (h - 3.0) / 5.0))
            d = d * (1.0 - w2) + (k - c).normalized() * w2
            if d.length < 1e-4:
                d = out
            d.normalize()
    return mid + d * 60.0


def natural_front(st, limb):
    """Where a limb's front faces when nothing says otherwise: the trunk's forward, swung along
    with the limb from where it hangs (not turned about itself). It doesn't depend on how the limb
    itself is turned, so it stays put while the IK decides that."""
    s = limb[-1]
    arm = limb[0] == 'h'
    q = st.qc if arm else st.qp
    down, fwd = -(q @ Y), q @ Z
    u = st.q[('ua' if arm else 'th') + s] @ Y
    c = u.dot(down)
    if c < -0.85:
        return fwd                      # pointing up along the trunk: the swing says nothing
    f = down.rotation_difference(u) @ fwd
    if c < -0.3:
        w = (-0.3 - c) / 0.55
        f = (f * (1 - w) + fwd * w)
    f = f - u * f.dot(u)
    return f.normalized() if f.length > 1e-4 else fwd


def knee_over_foot(hip, ankle, toes, near):
    """The knee of a leg whose foot is planted, placed over the line of its foot (heel to toes), so
    the knee tracks over the toes. Of the two such points, the one nearer `near`. None when the foot
    points nearly straight up or down, the leg is straight, or no knee can be over that line."""
    ahead = Vector((toes.x, 0.0, toes.z))
    if ahead.length < 0.5:
        return None
    ahead.normalize()
    side = Vector((-ahead.z, 0.0, ahead.x))   # across the foot, level
    axis = ankle - hip
    d = axis.length
    a, b = LEN['th'], LEN['sn']
    if d < 1e-3 or d > a + b - 0.05 or d < abs(a - b) + 0.05:
        return None
    dn = axis / d
    x = (a * a - b * b + d * d) / (2 * d)
    h = math.sqrt(max(0.0, a * a - x * x))
    if h < 1.5:
        return None
    c = hip + dn * x
    u = dn.orthogonal().normalized()
    v = dn.cross(u)
    # Points on the knee's circle: c + h (cos t u + sin t v); over the foot's line: (k - ankle) . side = 0.
    A, B, Cc = h * u.dot(side), h * v.dot(side), (ankle - c).dot(side)
    r = math.hypot(A, B)
    if r < 1e-6 or abs(Cc) > r:
        return None
    base, spread_ = math.atan2(B, A), math.acos(max(-1.0, min(1.0, Cc / r)))
    # Of the two, the one in front of the leg's line (toward the toes); a knee never folds backward.
    best = None
    for t in (base + spread_, base - spread_):
        k = c + (u * math.cos(t) + v * math.sin(t)) * h
        score = (k - c).dot(ahead)
        if best is None or score > best[0]:
            best = (score, k)
    return best[1] if best[0] > 0 else None


def forearm_follows_hand(st):
    """A forearm turns about itself with its palm, as the app's does (as if the wrist were straight);
    the rig's forearm bone is only the elbow's hinge."""
    for s in SIDES:
        fa_y = st.q['fa' + s] @ Y
        hd = st.q['hd' + s]
        z = arc(hd @ Y, fa_y) @ (hd @ Z)
        st.q['fa' + s] = frame(fa_y, z)


# ---------------------------------------------------------------------- how far from the app's picture
JOINTS = ['hip', 'neck', 'head', 'shN', 'shF', 'elN', 'elF', 'wrN', 'wrF', 'knN', 'knF', 'anN', 'anF']


def stray(E, p, st, app):
    """How far a solved pose is from the app's there: (cm, which joint). What's planted is meant to
    differ (it no longer slides), so it doesn't count."""
    a, b = st.joints(E.n_right), app.joints(E.n_right)
    skip = set()
    for limb in p['plant']:
        s = limb[-1]
        skip.update((['el' + s, 'wr' + s] if limb[0] == 'h' else ['kn' + s, 'an' + s]))
    worst, what = 0.0, ''
    for k in JOINTS:
        if k in skip:
            continue
        d = (a[k] - b[k]).length
        if d > worst:
            worst, what = d, k
    return worst, what


def worst_stray(E, pi, row, tol, rot_tol, have):
    """The sample of a path where the rig is furthest from the app's picture, if that's too far
    (and it isn't a key already)."""
    p = E.paths[pi]
    best, at = 0.0, None
    for i in range(1, S):
        if i in have:
            continue
        d, _ = stray(E, p, row[i], p['app'][i])
        for s in SIDES:
            for part, limb in (('hd', 'hd' + s), ('ft', 'an' + s)):
                if limb in p['plant']:
                    continue
                d = max(d, tol * angle_between(row[i].q[part + s], p['app'][i].q[part + s]) / rot_tol)
        if d > best:
            best, at = d, i
    return at if best > tol else None


# ---------------------------------------------------------------------- the report
def measure(E, result):
    rep = E.report
    worst, where = 0.0, ''
    slide = 0.0
    for pi, p in enumerate(E.paths):
        for i, st in enumerate(result[pi]):
            d, what = stray(E, p, st, p['app'][i])
            if d > worst:
                worst, where = d, '%s@%d %s' % (p['key'], i, what)
            J = st.joints(E.n_right)
            for limb, pl in p['plant'].items():
                s = limb[-1]
                arm = limb[0] == 'h'
                end = J[('wr' if arm else 'an') + s]
                q = st.q[('hd' if arm else 'ft') + s]
                slide = max(slide, (end + q @ Vector(pl['local']) - Vector(pl['at'])).length)
    rep['stray'] = round(worst, 2)
    rep['strayAt'] = where
    rep['plantErr'] = round(slide, 3)
    rep['plants'] = {p['key']: {l: pl['mode'] for l, pl in p['plant'].items()} for p in E.paths}
