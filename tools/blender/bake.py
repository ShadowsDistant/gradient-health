"""Step 2 of the bake: solve every move's motion in Blender.

Reads build/blender/in/<name>.json (tools/blender/export.mjs: the move as the app lifts it now) and
writes build/blender/out/<name>.json: each path between two poses as 17 solved poses, what's planted
along it, and a report of what had to be corrected.

For each entry it builds the rig (rig.py) and keys it:

  1. Key poses. The app's lifted pose at each end of a path becomes a keyframe on the rig's bones
     (forward kinematics: limbs then travel in arcs about their joints between the keys).
  2. Contacts. A foot or a hand that stays on the floor, a seat, a wall or a bar through a path is
     planted: its limb is switched to IK, and its pivot is one fixed point for the whole path, with
     the sole or palm flat on the surface. Nothing slides.
  3. Via keys. Where the rig's way between two keys leaves what the app shows by more than a few
     centimetres (an arm that circles, a foot that steps), the app's pose there is keyed too, so
     nothing changes by accident.
  4. The family's own corrections (tools/blender/families/*.json, "rig"), and the general ones:
     symmetry, joint ranges, balance, hands on a shared weight.

Then every path is sampled and written out. tools/blender/pack.mjs turns that into the app's data.

Usage: python tools/blender/bake.py [--only name,name] [--shard i/n] [--blend dir]
"""
import json
import math
import os
import sys
import time

import bpy
from mathutils import Matrix, Quaternion, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from rig import LEN, LIMBS, LIMITS, SIDES, C3, C3I, Rig, frame, q_out, to_a, to_b, x_of  # noqa: E402
from state import OFF, PARTS, SIZE, State, Y, Z, arc  # noqa: E402
import solve  # noqa: E402
import correct  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(HERE))
IN = os.path.join(ROOT, 'build/blender/in')
OUT = os.path.join(ROOT, 'build/blender/out')
S = 16            # intervals per path (17 samples)
GAP = 40          # frames between two paths' ranges
MS_PER_FRAME = 1.0  # a flowing rep is keyed at its real times, a frame a millisecond
VIA_TOL = 3.0     # cm a joint may leave the app's picture before the app's pose is keyed there
VIA_ROT = 25.0    # degrees a hand or foot may turn away from it
VIA_MAX = 5       # via keys per path at most
VIA_MIN_MS = 240  # no via keys in a flowing step quicker than this
LAST = LAST_KEYS = None
FIX_MAX = 8       # rounds of corrections at most


# ---------------------------------------------------------------------- animation data
class Anim:
    """Keyframes collected per channel, then written as one Action with a slot per object."""

    def __init__(self):
        self.ch = {}   # (object, data_path, index) -> [(frame, value, kind)]

    def key(self, ob, path, index, frame, value, kind='via'):
        self.ch.setdefault((ob, path, index), []).append((frame, value, kind))

    def vec(self, ob, path, frame, v, kind='via'):
        for i, x in enumerate(v):
            self.key(ob, path, i, frame, x, kind)

    def write(self):
        action = bpy.data.actions.new('rep')
        layer = action.layers.new('Layer')
        strip = layer.strips.new(type='KEYFRAME')
        slots = {}
        for (ob, path, index), keys in self.ch.items():
            if ob not in slots:
                slot = action.slots.new(id_type='OBJECT', name=ob.name)
                slots[ob] = slot
                ob.animation_data_create()
                ob.animation_data.action = action
                ob.animation_data.action_slot = slot
            bag = strip.channelbag(slots[ob], ensure=True)
            fc = bag.fcurves.new(path, index=index)
            keys.sort(key=lambda k: k[0])
            fc.keyframe_points.add(len(keys))
            for kp, (f, v, kind) in zip(fc.keyframe_points, keys):
                kp.co = (f, v)
                kp.interpolation = 'CONSTANT' if kind == 'step' else 'BEZIER'
                kp.handle_left_type = kp.handle_right_type = 'VECTOR'
            fc.update()
            # Between keys the curve is a cubic with these slopes, which is exactly how the app
            # blends the same keys (src/engine/motion.js): at a path's end ('end') straight toward
            # the next key; at a key the motion passes through ('via') the slope between its two
            # neighbours; where the rep stops ('stop') flat. Controls ('lin') go in straight lines.
            for i, (kp, (f, v, kind)) in enumerate(zip(fc.keyframe_points, keys)):
                if kind not in ('via', 'stop'):
                    continue
                prev = keys[i - 1] if i else None
                nxt = keys[i + 1] if i + 1 < len(keys) else None
                m = 0.0
                if kind == 'via':
                    a, b2 = prev or keys[i], nxt or keys[i]
                    if b2[0] - a[0] > 1e-9:
                        m = (b2[1] - a[1]) / (b2[0] - a[0])
                dl = (f - prev[0]) / 3.0 if prev else 1.0
                dr = (nxt[0] - f) / 3.0 if nxt else 1.0
                kp.handle_left_type = kp.handle_right_type = 'FREE'
                kp.handle_left = (f - dl, v - m * dl)
                kp.handle_right = (f + dr, v + m * dr)
        return action


def clear_anim(rig):
    for ob in [rig.ob] + [o for c in rig.ctl.values() for o in (c['piv'], c['ik'], c['pole'])]:
        if ob.animation_data:
            ob.animation_data_clear()
    for a in list(bpy.data.actions):
        bpy.data.actions.remove(a)


# ---------------------------------------------------------------------- an entry
class Entry:
    def __init__(self, data, fam):
        self.d = data
        self.fam = fam or {}
        self.n_right = bool(data['nRight'])
        self.view = data['view']
        self.paths = data['paths']
        self.timed = bool(data['flow'])
        for p in self.paths:
            p['app'] = [State(s['pose']) for s in p['samples']]
        self.report = {'via': 0, 'notes': []}
        self.sym = bool(data.get('sym'))
        # The body's middle, across it (x in front views, z otherwise).
        a = 0 if self.view == 'front' else 2
        hips = [st.hip[a] for p in self.paths for st in p['app']]
        self.mid = sum(hips) / len(hips)
        self.balanced = False

    def note(self, text):
        if text not in self.report['notes'] and len(self.report['notes']) < 40:
            self.report['notes'].append(text)

    # Frames: a path sampled along its way gets its own stretch of the timeline; a flowing rep is
    # keyed at its real times.
    def frame(self, pi, i):
        p = self.paths[pi]
        if not self.timed:
            return pi * GAP + i
        return (self.t0(p['step']) + (i / S) * p['ms']) / MS_PER_FRAME

    def t0(self, step):
        return sum(r['ms'] + r['hold'] for r in self.d['rep'][:step])


def set_frame(f):
    i = math.floor(f)
    bpy.context.scene.frame_set(int(i), subframe=float(f - i))


def read_state(rig, like):
    """The rig's solved pose as a State (app space). `like`: the app's State there, for what the rig
    doesn't carry (the trunk's length, the hands' curl)."""
    dg = bpy.context.evaluated_depsgraph_get()
    pb = rig.ob.evaluated_get(dg).pose.bones
    st = State()
    def rot(name):
        return (C3I @ pb[name].matrix.to_3x3()).to_quaternion()
    def pos(name):
        return Vector(to_a(pb[name].matrix.translation))
    st.hip = pos('pelvis')
    st.qp = rot('pelvis')
    qc = rot('chest')
    rel = st.qp.inverted() @ qc
    st.tw = 2 * math.atan2(rel.y, rel.w)
    if st.tw > math.pi:
        st.tw -= 2 * math.pi
    if st.tw < -math.pi:
        st.tw += 2 * math.pi
    st.tl = like.tl
    qci = st.qc.inverted()
    st.head = qci @ (pos('head') - st.hip)
    st.qh = rot('head')
    st.sh = {s: qci @ (pos('clav.' + s) - st.hip) for s in SIDES}
    st.q = {}
    for s in SIDES:
        for p in PARTS:
            st.q[p + s] = rot(p + '.' + s)
    st.curl = dict(like.curl)
    return st


def bake_entry(data, fam, blend_dir=None):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps, scene.render.fps_base = 240, 0.24  # 1000 frames a second
    rig = Rig(data['nRight'])
    E = Entry(data, fam)
    solve.props(E)
    # 1 + 2: key poses and contacts.
    solve.find_plants(E)
    keys = [{0: p['app'][0].copy(), S: p['app'][S].copy()} for p in E.paths]
    result = None
    for it in range(VIA_MAX + 1):
        clear_anim(rig)
        write_keys(rig, E, keys)
        result = sample_all(rig, E)
        # 3: via keys where the rig strays from the app's picture.
        added = 0
        if it < VIA_MAX:
            for pi, p in enumerate(E.paths):
                # (A step over in a few frames shows no detail between its ends: keys there would
                # only make its hands and feet flick.)
                if E.timed and p['ms'] < VIA_MIN_MS:
                    continue
                worst = solve.worst_stray(E, pi, result[pi], VIA_TOL, VIA_ROT, keys[pi])
                if worst is not None:
                    keys[pi][worst] = p['app'][worst].copy()
                    added += 1
        E.report['via'] += added
        if not added:
            break
    # 4: corrections. Each round: what the IK solved goes into the keys, the family's edits and the
    # general corrections are applied to them, and the rig is solved again, until nothing moves.
    if E.sym:
        correct.symmetric_plants(E)
    # Which way each planted elbow and knee bends where it's clearly bent: where it's nearly straight
    # it bends that way too, so it never swings round as the limb straightens.
    E.hinge = solve.hinge_refs(E, keys)
    # Balance is for a figure that stands on its feet alone through the whole rep: nothing to lean
    # on, nothing thrown about, and no stepping (a walk's balance is in its momentum).
    feet = [tuple(sorted(l for l in p['plant'] if l[0] == 'a')) for p in E.paths]
    E.balanced = not data.get('dynamic') and not data.get('props') and all(f == feet[0] for f in feet) and bool(feet[0])
    # (A foot that isn't planted but comes down on the floor at some pose is stepping.)
    for p in E.paths:
        for s in SIDES:
            if ('an' + s) in p['plant']:
                continue
            for i in (0, S):
                if min(pt[1] for pt in p['samples'][i]['sole'][s]) < 3.0:
                    E.balanced = False
    for it in range(FIX_MAX):
        moved = correct.fold(E, keys, result)
        if it == 0:
            moved = max(moved, correct.family(E, keys))
        moved = max(moved, correct.general(E, keys))
        # Feet that step come straight down and lift straight off.
        moved = max(moved, correct.touchdown(E, keys, result))
        added = correct.more_keys(E, keys, result) if it else 0
        E.report['fix'] = it + 1
        if moved < 0.02 and not added:
            break
        clear_anim(rig)
        write_keys(rig, E, keys)
        result = sample_all(rig, E)
    solve.measure(E, result)
    global LAST, LAST_KEYS
    LAST, LAST_KEYS = E, keys     # for looking at a bake from a debugging session
    if blend_dir:
        os.makedirs(blend_dir, exist_ok=True)
        scene.frame_start = 0
        scene.frame_end = int(max(E.frame(len(E.paths) - 1, S), 1))
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(blend_dir, data['name'].replace(':', '_') + '.blend'))
    out = {
        'name': data['name'], 'hash': data['hash'], 'form': data['form'], 'kit': data['kit'], 'ids': data['ids'],
        'view': data['view'], 'nRight': data['nRight'],
        'cam': (fam or {}).get('cam'),
        'paths': [{
            'key': p['key'], 'timed': p['timed'],
            'poses': [st.array() for st in result[pi]],
            'plant': {l: {'at': [round(x, 4) for x in pl['at']], 'local': [round(x, 4) for x in pl['local']], 'q': q_out(pl['q']) if pl['q'] is not None else None, 'mode': pl['mode'], 'on': pl['on']} for l, pl in p['plant'].items()},
            'keys': sorted(keys[pi].keys()),
        } for pi, p in enumerate(E.paths)],
        'report': E.report,
    }
    return out


EPS = 0.25  # frames: a path's last key sits this far before the next path's first (Blender merges keys nearer than 0.01)


def write_keys(rig, E, keys):
    """Key the rig: every key pose on the bones, and the controls of whatever is planted."""
    A = Anim()
    ob = rig.ob
    # (frame, path, sample, bones?) in time order. In a flowing rep one step's last key is the next
    # one's first: the bones are keyed there once, the controls for each (what's planted may change).
    recs = []
    for pi in range(len(E.paths)):
        for i in sorted(keys[pi].keys()):
            f = E.frame(pi, i)
            if E.timed and i == S and not E.d['rep'][E.paths[pi]['step']]['hold']:
                recs.append((f - EPS, pi, i, False))
            else:
                recs.append((f, pi, i, True))
    if E.timed:
        # The rep loops: the keys of its last step come before its start too, and those of its
        # first step after its end, so the curve through the seam is as smooth as anywhere.
        total = E.t0(len(E.d['rep'])) / MS_PER_FRAME
        n = len(E.paths)
        recs += [(f - total, pi, i, b) for (f, pi, i, b) in recs if pi == n - 1] + [(f + total, pi, i, b) for (f, pi, i, b) in recs if pi == 0]
    recs.sort(key=lambda r: (r[0], r[1]))
    last_q = {}

    def qkey(owner, path, f, q, kind, tag):
        # Neighbouring keys on the same side of the sphere, so the turn between them is the short one.
        prev = last_q.get(tag)
        if prev is not None and (prev.w * q.w + prev.x * q.x + prev.y * q.y + prev.z * q.z) < 0:
            q = Quaternion((-q.w, -q.x, -q.y, -q.z))
        last_q[tag] = q
        A.vec(owner, path, f, (q.w, q.x, q.y, q.z), kind)

    seen = set()
    # What's planted at each key in any path it's in: a limb planted on one side of a key and free
    # on the other is posed on its contact in both, so the two paths meet in one pose.
    at_key = {id(st): pls for st, pls, _ in correct.named_keys(E, keys)}
    for f, pi, i, bones in recs:
        p = E.paths[pi]
        st = keys[pi][i]
        if E.timed:
            r = E.d['rep'][p['step']]
            prev = E.d['rep'][p['step'] - 1]
            # A flowing rep glides through its keys; it stops where a step holds, or where a step
            # that isn't `through` ends (unless the whole move flows).
            flow_all = bool(E.d.get('flowAll'))
            stop_end = r['hold'] > 0 or not (r['through'] or flow_all)
            stop_start = prev['hold'] > 0 or not (prev['through'] or flow_all)
            kind = 'stop' if (i == S and stop_end) or (i == 0 and stop_start) else 'via'
        else:
            kind = 'end' if i in (0, S) else 'via'
        # One bone key per moment: where two steps meet, the later step's start is the same pose.
        fk = round(f, 4)
        if (bones or not E.timed) and fk not in seen:
            seen.add(fk)
            # A planted limb's own key is posed on its contact already (two bones, solved exactly),
            # so the IK starts from the answer: a straight limb pointing at a nearer target would
            # otherwise have no way to start folding.
            posed = st
            plants = dict(at_key.get(id(st), {}))
            plants.update(p['plant'])
            if plants:
                posed = st.copy()
                for limb, pl in plants.items():
                    s = limb[-1]
                    arm = limb[0] == 'h'
                    Jp = posed.joints(E.n_right)
                    q = pl['q'] if pl['q'] is not None else posed.q[('hd' if arm else 'ft') + s]
                    posed.q[('hd' if arm else 'ft') + s] = q.copy()
                    target = Vector(pl['at']) - q @ Vector(pl['local'])
                    pole = solve.pole_point(Jp[('sh' if arm else 'hp') + s], Jp[('el' if arm else 'kn') + s], Jp[('wr' if arm else 'an') + s], posed, limb, pl, solve.hinge_ref(E, posed, limb))
                    correct.solve_limb(posed, limb, target, E.n_right, pole)
            basis = rig.basis(rig.world(posed))
            for name, (loc, q) in basis.items():
                bp = 'pose.bones["%s"]' % name
                if name in ('pelvis', 'head') or name.startswith('clav'):
                    A.vec(ob, bp + '.location', f, loc, kind)
                if not name.startswith('clav'):
                    qkey(ob, bp + '.rotation_quaternion', f, q, kind, name)
        J = st.joints(E.n_right)
        for limb in LIMBS:
            s = limb[-1]
            arm = limb[0] == 'h'
            c = rig.ctl[limb]
            pl = p['plant'].get(limb)
            end_q = st.q[('hd' if arm else 'ft') + s]
            root, mid, end = J[('sh' if arm else 'hp') + s], J[('el' if arm else 'kn') + s], J[('wr' if arm else 'an') + s]
            if pl:
                q = pl['q'] if pl['q'] is not None else end_q
                at, local = Vector(pl['at']), Vector(pl['local'])
            else:
                q, at, local = end_q, end, Vector((0, 0, 0))
            A.vec(c['piv'], 'location', f, to_b(at), 'lin')
            qkey(c['piv'], 'rotation_quaternion', f, (C3 @ q.to_matrix()).to_quaternion(), 'lin', 'piv' + limb)
            # The wrist or ankle sits where the planted point puts it, in the pivot's axes.
            A.vec(c['ik'], 'location', f, -local, 'step')
            A.vec(c['pole'], 'location', f, to_b(solve.pole_point(root, mid, end, st, limb, pl, solve.hinge_ref(E, st, limb) if pl else None)), 'lin')
            on = 1.0 if pl else 0.0
            A.key(ob, 'pose.bones["%s"].constraints["IK"].influence' % c['mid'].name, 0, f, on, 'step')
            A.key(ob, 'pose.bones["%s"].constraints["Planted"].influence' % c['end'].name, 0, f, on, 'step')
    A.write()


def sample_all(rig, E):
    out = []
    for pi, p in enumerate(E.paths):
        row = []
        for i in range(S + 1):
            f = E.frame(pi, i)
            # A flowing step is read just inside its own stretch at its end: what's planted may
            # change where the next step starts.
            if E.timed and i == S:
                f -= EPS
            set_frame(f)
            st = read_state(rig, p['app'][i])
            # (A planted limb as the IK left it wears the turn about itself its keys would give it.)
            correct.face_bends(st, E.n_right, tuple(p['plant']))
            solve.forearm_follows_hand(st)
            row.append(st)
        out.append(row)
    return out


def main():
    # (Under `blender -b --python bake.py -- …` the script's own arguments come after the "--".)
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    def opt(name):
        for i, a in enumerate(args):
            if a == '--' + name and i + 1 < len(args):
                return args[i + 1]
            if a.startswith('--' + name + '='):
                return a.split('=', 1)[1]
        return None
    only = set(filter(None, (opt('only') or '').split(',')))
    shard = opt('shard')
    blend_dir = opt('blend')
    index = json.load(open(os.path.join(IN, 'index.json')))
    names = [e for e in index if not only or e['name'] in only or e['form'] in only]
    if shard:
        i, n = [int(x) for x in shard.split('/')]
        names = [e for k, e in enumerate(names) if k % n == i]
    os.makedirs(OUT, exist_ok=True)
    t0 = time.time()
    failed = []
    for e in names:
        data = json.load(open(os.path.join(IN, e['file'])))
        try:
            out = bake_entry(data, data.get('family'), blend_dir)
        except Exception as err:  # one move failing shouldn't lose the rest of a long bake
            import traceback
            traceback.print_exc()
            failed.append(e['name'])
            continue
        json.dump(out, open(os.path.join(OUT, e['file']), 'w'))
    print('bake: %d entries in %.1f s%s' % (len(names) - len(failed), time.time() - t0, (', FAILED: ' + ', '.join(failed)) if failed else ''))
    if failed:
        sys.exit(1)


if __name__ == '__main__':
    main()
