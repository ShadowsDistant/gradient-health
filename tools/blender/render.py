"""Renders the exercise figure's pictures.

  python render.py <figure.blend> <entry.json> <out dir> [--frames=a-b] [--size=960x720] [--samples=48]
                   [--threads=0] [--view=az,el] [--pick=i,j,…] [--drape=<drape.npz>] [--quick]
                   [--focus=head:0.30]   (a close-up: a bone of posing.bones and how much to see, metres)
                   [--rim=1]             (light from behind, times this: more for a still on a dark picture)

entry.json comes from frames.mjs. Writes one EXR per distinct picture, <out>/<index>.exr, with every
layer compose.mjs and pack-figure.mjs need, and skips the ones already there, so a run can stop and go
on, and many machines can share an entry by frame range. The clothes are draped for every picture
first (drape.npz in <out>), always in the same order, so each machine gets the same folds.
"""
import hashlib
import json
import math
import os
import resource
import sys
import time

import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import character  # noqa: E402
import equipment  # noqa: E402
import garments  # noqa: E402
import looks  # noqa: E402
import muscles  # noqa: E402
import posing  # noqa: E402
import resting  # noqa: E402

CM = posing.CM
VIEWS = {'side': (30, 11), 'front': (20, 13), 'top': (26, 52)}
LENS = 72.0
LINE, SMOOTH = 0.006, 60  # the top is this far over or under the shorts either side of the line it goes in along (m), and that is eased this long
FOLDED_IN = -0.5  # from here in (meet()'s side) the top is well under the shorts
SLEEVE = 0.02  # how far a fold of a sleeve may turn before it's ironed (1 - cos)
ON_THIGH = 0.007  # with his hip bent the leg of the shorts stands off the front of his thigh no more than this (m)
SINK = 0.020  # shorts further out than this over the top are on a leg folded up against it, not bunched under it (m)
APART = 0.12  # parts of the top and the shorts further apart than this as he stands never cover each other (m)
PIT = 0.022  # bare skin this far back past a sleeve's hem is inside the sleeve (m)


def iron(m, X, waist=None, sleeves=None, passes=8):
    """Cloth that folded over on itself, opened out: a fold tighter than the points can draw is a dark
    nick with what's under it showing through. Only there, and more the tighter it is, so the folds that
    can be drawn stay as they fell. Over the waistband of the shorts behind him (waist, 0..1 a point) even
    a low step goes: the band keeps flat to him, and the top runs on over it without a ridge. So do the
    small folds of a sleeve (sleeves, 0..1), which at the edge of his arm are notches. m: the garment's garments.Mesh; X: its points."""
    unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=1, keepdims=True), 1e-9)
    X = X.copy()
    least = 0.35 if sleeves is None else 0.35 - (0.35 - SLEEVE) * sleeves
    for _ in range(passes):
        N = unit(m.normals(X))
        over = 1 - (N * unit(m.smooth(N, 10))).sum(1)
        over[m.rim] = 0
        k = np.clip((over - least) / (least + 0.15), 0, 1)
        if not k.any():
            break
        k = np.clip(2.2 * m.smooth(k, 5), 0, 1)[:, None]
        for _ in range(12):
            X += 0.5 * k * (m.mean(X) - X)
    if waist is not None:
        for _ in range(passes):
            N = unit(m.normals(X))
            k = waist * np.clip(((1 - (N * unit(m.smooth(N, 24))).sum(1)) - 0.015) / 0.05, 0, 1)
            if not k.any():
                break
            k = np.minimum(waist, np.clip(2.5 * m.smooth(k, 10), 0, 1))[:, None]
            for _ in range(20):
                X += 0.5 * k * (m.mean(X) - X)
    return X


def meet(m, x, skirt, shorts, worn, off, far):
    """Where the top goes in under the shorts, in the fold of a bent hip, the line they meet along is a
    smooth one: which of the two is outside is evened out along the cloth, which fills narrow gaps too.
    m, x: the top and its points; skirt: which of those can reach the shorts; shorts, worn: the shorts and
    theirs; off: the faces of the shorts that don't count (their edges, and the band that's always inside);
    far: how far apart points of the top and faces of the shorts are as he stands.
    Gives the top's points and, for each, 1 (outside) to -1 (inside)."""
    tree = BVHTree.FromPolygons([tuple(p) for p in worn], [tuple(t) for t in shorts.tri])
    N = shorts.smooth(shorts.normals(worn), 4)[shorts.tri].mean(1)
    N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
    j = np.nonzero(skirt)[0]
    x = x.copy()

    def over():
        at, _, f = garments.nearest(tree, x[j])
        d, n = x[j] - at, N[f]
        h = np.copysign(np.linalg.norm(d, axis=1), (d * n).sum(1))
        way = (m.smooth(m.normals(x), 6)[j] * n).sum(1)
        # (Belly and thigh face each other in the fold, and what's in front can't be what covers his back.)
        return h, n, (way > 0.1) & ~off[f] & (far(j, f) < APART)

    h, _, ok = over()
    side, count = np.ones(len(x)), np.zeros(len(x))
    side[j] = np.clip((h + 0.026) / 0.006, -1, 1)
    count[j] = ok
    if not (side[j][ok] < 0).any():
        return x, np.ones(len(x))
    near = m.smooth(count, SMOOTH)
    side = m.smooth(side * count, SMOOTH) / np.maximum(near, 1e-9)
    side[near < 0.05] = 1
    # Either side of that line the top lies smoothly along the shorts, going through them at a low angle:
    # it doesn't drop into the fold from one point to the next.
    by_line = np.clip((1 - np.abs(side)) / 0.3, 0, 1) * np.clip(4 * m.smooth((side < 0).astype(float), 16), 0, 1)  # (no inside, no line)
    by_line *= np.clip((near - 0.05) / 0.2, 0, 1)  # (nor away from the shorts)
    to = np.clip(2.5 * side[j], -1, 1) * LINE
    for _ in range(4):
        x = x + by_line[:, None] * (m.smooth(x, 8) - x)
        h, n, ok = over()
        ok = ok & (np.abs(h) < 0.06)
        go, know = np.zeros_like(x), np.zeros(len(x))
        go[j], know[j] = ((to - h) * ok)[:, None] * n, ok
        near = m.smooth(go, 4) / np.maximum(m.smooth(know, 4), 0.05)[:, None]
        x = x + by_line[:, None] * np.where(know[:, None] > 0, go, near)
    return x, side


def spread_over(P, N, g, reach):
    """A glow (0..1) at points P (raw, cm) softened over `reach` cm of the surface that faces the same
    way, and brought back to full over the brightest muscle."""
    if g.max() < 0.01:
        return g
    from scipy.spatial import cKDTree
    area = np.maximum(1e-3, cKDTree(P).query(P, k=7)[0][:, 1:].mean(1)) ** 2  # a dense patch of points counts no more
    lit = np.clip(1.5 * g, 0, 1)
    out = np.zeros(len(P))
    for i, near in enumerate(cKDTree(P).query_ball_point(P, 2.6 * reach)):
        near = np.array(near)
        w = np.exp(-0.5 * ((P[near] - P[i]) ** 2).sum(1) / reach ** 2) * np.clip(N[near] @ N[i], 0, 1) * area[near]
        out[i] = (w @ lit[near]) / w.sum()
    # A lone small muscle would fade to little: each keeps its light, and a big one doesn't flood.
    return np.clip(out / max(0.35, np.percentile(out[out > 0.02], 96)), 0, 1)


def drape_order(d):
    """The pictures in the order the body passes through them: from one pose to the other where a rep
    has two (so the way there and the way back are one way), else once round the loop, which closes."""
    U = d['unique']
    names = sorted({k for u in U for k in u['pose']})
    if len(names) <= 2:
        return sorted(range(len(U)), key=lambda i: U[i]['pose'].get(names[-1], 0.0)), False
    seq = []
    for p in d['loop']:
        if not seq or seq[-1] != p['f']:
            seq.append(p['f'])
    return (seq[:-1] if seq[0] == seq[-1] else seq), True


def feet_down(d, i):
    """For each foot: 1 while it's planted, 0.99 when it only steps (posing.py eases it off the floor
    by its height), 0 when the move never plants it; and whether it's one that rests on its top."""
    U = d['unique']
    ever = d.setdefault('$ever', {k for u in U for k in u['held']})
    rests = lambda u, s: u['j']['an' + s][1] < 10 and posing._rb(u['j']['q']['ft' + s]).col[2].z < -0.6
    lies = d.setdefault('$lies', {s for s in 'NF' if any(rests(u, s) for u in U)})
    now = U[i]['held']
    return {s: (1.0 if 'an' + s in now else 0.99 if 'an' + s in ever else 0.0, s in lies) for s in 'NF'}


def ways(d):
    """The stretches the body goes along in a rep, each as [(where, picture), ...] with where in pictures of
    its slowest pass. A way down and the way up it comes back by are one stretch."""
    U, at, links = d['unique'], {}, {}
    X = np.array([[c for k, v in u['j'].items() if isinstance(v, list) and len(v) == 3 and isinstance(v[0], (int, float)) for c in v] for u in U])
    steps = {}
    for p in d['loop']:
        steps.setdefault(p['step'], []).append(p['f'])
    steps = list(steps.values())
    top = lambda i: max(U[i]['pose'], key=U[i]['pose'].get)
    for s, then in zip(steps, steps[1:] + steps[:1]):
        fr, to = top(s[0]), top(then[0])
        # How far along each is, by its poses (the joints go from one to the next as half a cosine does).
        far = lambda i: math.acos(1 - 2 * min(1.0, max(0.0, U[i]['pose'].get(to, 0.0)))) / math.pi if fr != to else 0.0
        long = sum(a != b for a, b in zip(s, s[1:] + then[:1]))
        if s[-1] != then[0]:
            if far(then[0]) > far(s[-1]) + 1e-3:
                s = s + then[:1]  # it ends where the next begins
            else:
                links[frozenset((s[-1], then[0]))] = [(0.0, s[-1]), (1.0, then[0])]  # the same pose, in two pictures
        # (A picture borrowed from another way, where its poses say nothing of this one: by its time.)
        there = next((k for k, i in enumerate(s) if U[i]['pose'].get(to, 0) > 0.999), len(s) - 1)
        along = lambda i: far(i) if fr == to or U[i]['pose'].get(fr, 0) + U[i]['pose'].get(to, 0) > 0.99 else min(1.0, s.index(i) / max(1, there))
        run = sorted({(1 - along(i) if fr > to else along(i), i) for i in s})
        same = at.setdefault(frozenset((fr, to)), [])
        for w in same:
            # The same way, or another between the same two poses (a foot that steps out and slides back)?
            have = [v for v, _ in w['run']]
            q = np.array([np.interp([v for v, _ in run], have, c) for c in X[[i for _, i in w['run']]].T]).T
            if np.linalg.norm((q - X[[i for _, i in run]]).reshape(len(run), -1, 3), axis=2).max() < 2.0:
                w['run'], w['long'] = sorted(set(w['run']) | set(run)), max(w['long'], long)
                break
        else:
            same.append({'run': run, 'long': long})
    return [[(v * w['long'], i) for v, i in w['run']] for s in at.values() for w in s] + list(links.values())


def spread(d, ms):
    """How much of each picture goes into each other one (rows add up to 1) when something is eased over
    this many milliseconds along the way the body goes, as heat spreads along a wire: a picture the rep
    passes twice stays one picture, both ways over the same ground ease alike, nothing overshoots, and
    the longer he holds still in a picture, the less it gives."""
    n = len(d['unique'])
    flow, room = np.zeros((n, n)), np.full(n, 1e-3)
    for p, q in zip(d['loop'], d['loop'][1:]):
        room[p['f']] += 0.25 * (p['f'] == q['f'])
    for way in ways(d):
        # Two pictures of one place, one on each way: each with what's before and after it, not with the
        # other, as their ways may part there (one ends where his hands land, one where they leave).
        places = []
        for at, i in way:
            if places and at - places[-1][0] < 0.05:
                places[-1][1].add(i)
            else:
                places.append((at, {i}))
        for (a, I), (b, J) in zip(places, places[1:]):
            gap, pairs = b - a, len(I) * len(J)
            for i in I:
                for j in J - {i}:
                    flow[[i, j], [j, i]] -= 1 / gap / pairs
                    flow[[i, j], [i, j]] += 1 / gap / pairs
            for X in (I, J):
                room[list(X)] += gap / 2 / len(X)
    w, V = np.linalg.eigh(flow / np.sqrt(np.outer(room, room)))
    K = (V * np.exp(-0.5 * (ms * d['fps'] / 1000) ** 2 * w)) @ V.T * np.sqrt(room / room[:, None])
    K /= K.sum(1, keepdims=True)
    return K


def ease_joints(d):
    """What the bakes' joints need before he's posed by them: each eased, him raised until he rests on the
    floor and not in it, and where his limbs' twists are counted from."""
    if d.get('$eased'):
        return
    d['$eased'] = True
    U = d['unique']
    if len(U) > 5:
        eased(d)
    resting.settle(d, spread)
    turn = posing.Body().turns([u['j'] for u in U], [p['f'] for p in d['loop']], d['nRight'])
    for u in U:
        u['j']['turn'] = turn


def eased(d, ms=45.0):
    """The bakes' limbs snap: one that locks straight stops dead a few pictures before the body does, a
    foot is on the floor the picture after it was a hand's breadth over it. Every joint eased over a few
    hundredths of a second takes that out (`spread`: a foot never goes through the floor, and what stays
    still isn't moved)."""
    U = d['unique']
    K, slow = spread(d, ms), spread(d, min(2 * ms, max(ms, 0.05 * 1000 * len(d['loop']) / d['fps'])))  # (longer: not in a rep that's over in a second)
    old = [u['j'] for u in U]
    pts = [k for k, v in old[0].items() if isinstance(v, list) and len(v) == 3 and isinstance(v[0], (int, float))]
    unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=1, keepdims=True), 1e-9)

    def eased_turn(q):
        return unit((K * np.sign(q @ q.T)) @ q)
    raw = {k: np.array([j[k] for j in old], float) for k in pts}
    P = {k: K @ v for k, v in raw.items()}
    Q = {k: eased_turn(np.array([j['q'][k] for j in old], float)) for k in old[0]['q']}
    off = {}
    for a, b, c, far, up, low in (('sh', 'el', 'wr', 'hd', posing.LEN['ua'], posing.LEN['fa']), ('hp', 'kn', 'an', 'an', posing.LEN['th'], posing.LEN['sn'])):
        for s in 'NF':
            # A limb that swings fast would cut across its own arc and come out short. One that's free is
            # eased in which way it points and how far it reaches; a planted one, or one about to be, keeps
            # its hand or foot.
            free = np.maximum(0, 1 - 2 * K @ np.array([far + s in u['held'] for u in U], float)[:, None])
            v = raw[c + s] - raw[a + s]
            out = P[a + s] + unit(K @ unit(v)) * (K @ np.linalg.norm(v, axis=1, keepdims=True))
            off[s] = free * (out - P[c + s])
            P[c + s] = P[c + s] + off[s]
            P[b + s] = P[b + s] + off[s] * up / (up + low)
            mid = P[b + s] + slow @ raw[b + s] - K @ raw[b + s]
            for _ in range(3):  # the elbow or knee, toward its bones' lengths
                P[b + s] = (P[a + s] + up * unit(P[b + s] - P[a + s]) + P[c + s] + low * unit(P[b + s] - P[c + s])) / 2
            # One that locks straight, or unlocks, moves centimetres for the last millimetres of the
            # limb's reach: there it's eased as it moved and over
            # longer, and the limb stretches those millimetres.
            far_ = np.linalg.norm(P[c + s] - P[a + s], axis=1, keepdims=True) / (up + low)
            P[b + s] += (mid - P[b + s]) * np.clip((far_ - 0.90) / 0.09, 0, 1)
        if far == 'hd':
            hands = dict(off)
    for s in 'NF':
        P['hd' + s] = P['hd' + s] + hands[s]
    eq = [dict(e) for e in old[0].get('eq') or []]
    kit = []
    for k, e in enumerate(eq):
        # What he holds goes with his hands.
        by = [hands[s] for s in (e['part'] if e['part'] in ('N', 'F') else 'NF' if e.get('hands') == 'both' else e.get('hands') or '')]
        p = K @ np.array([j['eq'][k]['p'] for j in old], float) + (sum(by) / len(by) if by else 0)
        kit.append((p, eased_turn(np.array([j['eq'][k]['q'] for j in old], float))))
    for i, u in enumerate(U):
        u['j'] = {**old[i], **{k: P[k][i].tolist() for k in pts}, 'q': {k: v[i].tolist() for k, v in Q.items()}}
        if eq:
            u['j']['eq'] = [{**old[i]['eq'][k], 'p': p[i].tolist(), 'q': q[i].tolist()} for k, (p, q) in enumerate(kit)]


# Kit comes from equipment.py's tables, by the app's own type names:
#   MAKERS  {type: make()}               what he holds; the bake says where it is in every picture
#   PROPS   {type: make(p, d)}           what stands in the room: p the move's prop, d the whole entry
#   MOVING  {type: make(spec, d, stage)} what stretches or travels (bands, ropes, cables): returns
#                                        update(stage, i), called once he's posed in picture i
STANDING = {'chair': lambda p, d: equipment.chair(p), 'wall': lambda p, d: equipment.wall(p, d['view'] == 'front'), 'mat': lambda p, d: None}


def standing_kit():
    return {**STANDING, **getattr(equipment, 'PROPS', {})}


def mat_size(d):
    """The mat he needs (x0, x1, z0, z1; cm, the app's axes): under all of him that's down there over the
    rep, and under what he holds just off it: legs lifted from the floor have their mat under them."""
    lo = []
    for u in d['unique']:
        j = u['j']
        lo += [j[k] for k in ('head', 'hip', 'anN', 'anF', 'knN', 'knF', 'wrN', 'wrF') if j[k][1] < (30 if k[0] == 'w' else 75)]
        if j['head'][1] < 17:
            lo += [[j['head'][0] + s * 25, 0, j['head'][2]] for s in (1, -1)]  # his head is higher up than the bakes' figure's
        # Fingertips and toes, past the wrists and ankles.
        for k, q, n in (('wrN', 'hdN', 19), ('wrF', 'hdF', 19), ('anN', 'ftN', 20), ('anF', 'ftF', 20), ('anN', 'ftN', -8), ('anF', 'ftF', -8)):
            if j[k][1] < 20:
                v = Quaternion((j['q'][q][3], *j['q'][q][:3])) @ Vector((0, n, 0))
                lo.append([j[k][0] + v.x, 0, j[k][2] + v.z])
    x0, x1 = min(p[0] for p in lo), max(p[0] for p in lo)
    z0, z1 = min(p[2] for p in lo), max(p[2] for p in lo)
    cz, half, pad = (z0 + z1) / 2, max(30.0, (z1 - z0) / 2 + 4), 3
    return x0 - pad, x1 + pad, cz - half, cz + half


def kit_missing(d):
    """The types of kit a move uses that nobody has modelled yet."""
    moving = getattr(equipment, 'MOVING', {})
    return sorted({e['type'] for e in d['equip'] if e['type'] not in equipment.MAKERS and e['type'] not in moving}
                  | {p['type'] for p in d['props'] if p['type'] not in standing_kit() and p['type'] not in moving})


class Stage:
    """The figure, its clothes and its kit, ready to take any picture of one entry."""

    def __init__(self, blend, entry):
        bpy.ops.wm.open_mainfile(filepath=blend)
        equipment._M.clear()
        self.d = d = entry
        ease_joints(d)
        self.rig = bpy.data.objects['bones']
        self.body = bpy.data.objects['body']
        self.B = posing.Body()
        self.names = [n for n in (g.name for g in self.body.vertex_groups) if n in set(self.B.names)]
        self.shirt, self.shorts = bpy.data.objects['shirt'], bpy.data.objects['shorts']
        self.rides = [o for o in bpy.data.objects if o.get('rides')]
        self.lying = self._lying()
        self.hands = self._hands()
        self.floor_z = 0.0
        self._kit()
        self._glow()
        self.wardrobe = None
        self.pits = self._armpits()
        self.cloth = {}

    # ---------------------------------------------------------------- what this entry needs
    def _lying(self):
        """On the floor: the trunk near level, or hands or knees down. It gets a mat."""
        u = self.d['unique'][0]['j']
        low = max(u['shN'][1], u['hip'][1]) < 75
        raised = {'bench', 'box', 'chair', 'machine', 'rower', 'bike', 'treadmill'} & {p['type'] for p in self.d['props']}
        return low and (not raised or u['hip'][1] < 20)

    def _hands(self):
        """What each hand does in each picture: a mix of posing.Body.HANDS shapes."""
        held = {}
        for e in self.d['equip']:
            if e.get('hold') == 'feet' or (e.get('hold') in ('hip', 'chest') and not e.get('hands')):
                continue
            for s in ('N', 'F') if e.get('hands') == 'both' else (e.get('hands') or 'N',):
                held[s] = 'hook' if e['type'] in ('kb', 'band', 'towel') else 'loose' if e['type'] == 'ball' else 'grip'
        # A hand that lets go in the rep is flat on the floor or a seat, palm down. At his side or over a
        # chair's back it stays loose: its fingers would straighten for nothing, and fast.
        always = {s: all('hd' + s in u['held'] for u in self.d['unique']) for s in 'NF'}
        out = []
        for u in self.d['unique']:
            h = {}
            for s in 'NF':
                if s in held:
                    h[s] = {held[s]: 1.0}
                    continue
                hold = (self.d.get('spine') or {}).get('hold', {}).get(s)
                if hold:
                    h[s] = hold['hand']
                    continue
                q = u['j']['q']['hd' + s]
                flat = 'hd' + s in u['held'] and (always[s] or posing._rb(q).col[2].z < -0.7)
                curl = min(1, max(0, u['j']['curl'][s]))
                lay = 1.0 if flat else u['j'].get('lay', {}).get(s, 0.0)  # (resting.py's: on its way to the floor)
                h[s] = {k: w for k, w in (('flat', lay), ('loose', (0.85 + 0.15 * curl) * (1 - lay)), ('open', 0.15 * (1 - curl) * (1 - lay))) if w > 0}
            out.append(h)
        # A hand opens and closes over a few pictures, never between two.
        if all(h == out[0] for h in out):
            return out
        K = spread(self.d, 75.0)
        eased = [{'N': {}, 'F': {}} for _ in out]
        for i, h in enumerate(eased):
            for s in 'NF':
                for shape in sorted({k for o in out for k in o[s]}):
                    v = float(sum(K[i, k] * o[s].get(shape, 0.0) for k, o in enumerate(out)))
                    if v > 1e-3:
                        h[s][shape] = v
        return eased

    def _kit(self):
        d = self.d
        self.kit, self.gear = [], None
        for i, e in enumerate(d['unique'][0]['j'].get('eq') or []):
            make = equipment.MAKERS.get(e['type'])
            if make:
                self.kit.append((i, make()))
        props = d['props'] + (d.get('spine') or {}).get('kit', [])
        for p in props:
            make = standing_kit().get(p['type'])
            if make:
                make(p, d)
        moving = getattr(equipment, 'MOVING', {})
        self.moving = [moving[e['type']](e, d, self) for e in d['equip'] + props if e['type'] in moving]
        if self.lying or any(p['type'] == 'mat' for p in d['props']):
            equipment.floor_mat(*mat_size(d))
            self.floor_z = -0.8 * CM

    def _glow(self):
        which = muscles.working(self.d)
        me = self.body.data
        raw = character.read(me, 'raw', True)
        n = np.empty(len(me.vertices) * 3)
        me.vertices.foreach_get('normal', n)
        n = n.reshape(-1, 3)
        g = muscles.masks(raw, n, which)
        for k, v in zip(('glow', 'fibre', 'along'), g):
            character.attribute(me, k, v)
        # The clothes light where the muscle under them is.
        for ob in (self.shirt, self.shorts):
            P = character.verts(ob.data)
            bvh = BVHTree.FromPolygons([tuple(p) for p in character.verts(me)], [tuple(p.vertices) for p in me.polygons])
            loc, nor, f = garments.nearest(bvh, P)
            q = self._raw_at(me, raw, loc, f)
            m = garments.Mesh(garments.polys(ob.data), len(P))
            # The top lights for the trunk and shoulders, the shorts for the hips and legs. An arm's
            # muscles show on the arm, below the sleeve: through it they'd be a stray patch.
            low, arms = {'glutes', 'quads', 'hamstrings', 'hipFlexors'}, {'biceps', 'triceps', 'forearms'}
            mine = {k: v for k, v in which.items() if k not in arms and (k in low) == (ob is self.shorts)}
            q4, n4 = m.smooth(q, 4), m.smooth(nor, 4)
            _, fibre, along = muscles.masks(q4, n4, mine)
            # Cloth spreads the light: neighbors (chest and front shoulder) run into one soft shape, bright
            # in the middle. It's spread over the cloth itself, not over the picture, so it never lands on
            # what's behind. (The shorts hold big muscles side by side: spread as wide, they'd only look
            # tan. There each keeps its own full light, or a buttock would drown the hamstring beside it.)
            if ob is self.shirt:
                g = spread_over(q, n4, muscles.masks(q4, n4, mine)[0], 3.4) ** 1.25
            else:
                g = np.max([spread_over(q, n4, muscles.masks(q4, n4, {k: v})[0], 2.0) for k, v in mine.items()] or [np.zeros(len(P))], axis=0) ** 1.9
                g = m.smooth(g, 14)  # (the body's faces are a few centimeters wide there, and would show)
            # It eases off at the edges, all the way at the neck and the waistband. At a hem some of it
            # stays: the muscle goes on below, and an unlit band there reads as a dark ring.
            for e, gone in (('from_hem', 0.35 if ob is self.shirt else 0.72), ('from_neck', 0.0), ('from_waist', 0.0)):
                if e in ob.data.attributes:
                    t = np.clip((character.read(ob.data, e) - 0.002) / 0.034, 0, 1)
                    g = g * (gone + (1 - gone) * t * t * (3 - 2 * t))
            for k, v in (('glow', g), ('fibre', fibre), ('along', along)):
                character.attribute(ob.data, k, v)

    @staticmethod
    def _raw_at(me, raw, loc, faces):
        """The raw coordinates at surface points, blended over the face each is on."""
        co = character.verts(me)
        out = np.empty_like(loc)
        for i, (p, f) in enumerate(zip(loc, faces)):
            v = list(me.polygons[int(f)].vertices)
            w = 1 / (np.linalg.norm(co[v] - p, axis=1) + 1e-5)
            out[i] = (raw[v] * w[:, None]).sum(0) / w.sum()
        return out

    # ---------------------------------------------------------------- posing
    def solve(self, i):
        u = self.d['unique'][i]
        spine = self.gear.source(i) if self.gear else self.d.get('spine')
        return self.B.solve(u['j'], self.d['nRight'], spine, u['pose'], self.hands[i], 0.0, feet_down(self.d, i))

    def body_now(self, normals=False):
        ev = self.body.evaluated_get(bpy.context.evaluated_depsgraph_get())
        me = ev.to_mesh()
        P = character.verts(me)
        if normals:
            n = np.empty(len(me.vertices) * 3)
            me.vertices.foreach_get('normal', n)
            ev.to_mesh_clear()
            return P, n.reshape(-1, 3)
        F = W = None
        if self.wardrobe is None:
            F = [tuple(p.vertices) for p in me.polygons]
            ix = {n: k for k, n in enumerate(self.names)}
            gi = {g.index: ix[g.name] for g in self.body.vertex_groups if g.name in ix}
            W = np.zeros((len(P), len(self.names)))
            for v in me.vertices:
                for g in v.groups:
                    if g.group in gi:
                        W[v.index, gi[g.group]] = g.weight
        ev.to_mesh_clear()
        return P, F, W

    def drape(self, i, S, **kw):
        if self.wardrobe is None:
            character.pose_rig(self.rig, {n: Matrix.Identity(4) for n in self.B.names})
            bpy.context.view_layer.update()
            P, F, W = self.body_now()
            self.wardrobe = garments.Wardrobe(P, self.shirt, self.shorts, self.names, W, F, self.B.R)
            character.pose_rig(self.rig, S)
            bpy.context.view_layer.update()
        P, _, _ = self.body_now()
        self.cloth[i] = self.wardrobe.drape(S, P, floor=0.002 if self.lying else None, **kw)
        return self.cloth[i]

    def pose(self, i, drape=True):
        """Everything at picture i: body, clothes, hair, kit."""
        S = self.S = self.solve(i)
        character.pose_rig(self.rig, S)
        bpy.context.view_layer.update()
        if drape:
            c = self.cloth.get(i)
            if c is None:
                if self.wardrobe:
                    self.wardrobe.was = {}
                c = self.drape(i, S)
            if not c.get('ironed'):
                if not hasattr(self, 'top'):
                    self.top = garments.Mesh(garments.polys(self.shirt.data), len(c['shirt']))
                    self.under = garments.Mesh(garments.polys(self.shorts.data), len(c['shorts']))
                    e, w = (character.read(self.shirt.data, k) for k in ('from_hem', 'arm'))
                    self.skirt = (e < 0.32) & (w < 0.3)
                    self.band = character.read(self.shorts.data, 'from_waist')
                    # As he stands: how far points of the top are from faces of the shorts, and which points of
                    # the shorts are far from given faces of the top's back.
                    X, Y = character.verts(self.shirt.data), character.verts(self.shorts.data)
                    faces = [list(p.vertices) for p in self.shirt.data.polygons]
                    mid = np.array([X[f].mean(0) for f in faces])
                    back = (mid[:, 1] > 0.03) & np.array([e[f].min() > 0.06 for f in faces])
                    Z = Y[self.under.tri].mean(1)
                    self.apart = lambda j, f: np.linalg.norm(X[j] - Z[f], axis=1)
                    self.through = lambda f: back[f] & (np.linalg.norm(Y - mid[f], axis=1) > APART)
                    # Where the top crosses the waistband behind him and at his sides.
                    at = Y[(self.band < 0.02) & (Y[:, 1] > 0.05), 2].mean()
                    self.waist = np.exp(-((X[:, 2] - at) / 0.05) ** 2) * np.clip((X[:, 1] + 0.01) / 0.03, 0, 1) * (w < 0.3) * np.clip(e / 0.03, 0, 1)
                    self.waist = np.where(self.waist < 0.05, 0, self.waist)
                    self.sleeves = np.clip((w - 0.4) / 0.2, 0, 1)
                    # The front of each leg of the shorts down by its hem, and the thigh it goes on.
                    front = np.clip((0.02 - Y[:, 1]) / 0.05, 0, 1) * np.clip(1.5 - character.read(self.shorts.data, 'from_hem') / 0.06, 0, 1)
                    self.thigh = {}
                    for s, sign in (('L', 1), ('R', -1)):
                        on = {g.index for g in self.body.vertex_groups if g.name in (f'th1.{s}', f'th2.{s}', f'sn.{s}')}
                        w = np.array([sum(g.weight for g in v.groups if g.group in on) for v in self.body.data.vertices])
                        self.thigh[s] = front * (Y[:, 0] * sign > 0), [tuple(p.vertices) for p in self.body.data.polygons if w[list(p.vertices)].mean() > 0.5]
                    self.off = (self.under.rim | (self.band < 0.11))[self.under.tri].any(1)
                c = {**c, 'shorts': self.lay_legs(iron(self.under, c['shorts']), S)}
                x, side = meet(self.top, iron(self.top, c['shirt'], self.waist, self.sleeves), self.skirt, self.under, c['shorts'], self.off, self.apart)
                c = self.cloth[i] = {**c, 'shirt': x, 'side': side, 'ironed': True}
            character.set_verts(self.shirt.data, c['shirt'])
            character.set_verts(self.shorts.data, c['shorts'])
            self.fold_away(c['side'] < FOLDED_IN)
            self.tuck(c)
        for o in self.rides:
            m = S[o['rides']]
            if o.get('eye'):
                m = m @ self.B.gaze(S, Vector(o['eye']))
            o.location, o.rotation_quaternion = m.to_translation(), m.to_quaternion()
        eq = self.d['unique'][i]['j'].get('eq') or []
        for k, ob in self.kit:
            self._hold(ob, eq[k])
        for update in self.moving:
            update(self, i)
        return S

    def lay_legs(self, X, S):
        """The leg of the shorts lies on the front of a thigh that's up against him, where it would stand up
        in the fold of his hip as a corner over his top."""
        bent = {s: np.clip((a - 70) / 30, 0, 1) for s, a in garments.bends(S)[0].items()}
        if not max(bent.values()):
            return X
        B, pull = self.body_now()[0].tolist(), np.zeros_like(X)
        for s, (k, faces) in self.thigh.items():
            j = np.nonzero(k * bent[s] > 0)[0]
            if len(j):
                at, n, _ = garments.nearest(BVHTree.FromPolygons(B, faces), X[j])
                d = X[j] - at
                far = np.linalg.norm(d, axis=1)
                pull[j] = (bent[s] * k[j] * ((d * n).sum(1) > 0) * np.maximum(0, far - ON_THIGH) / np.maximum(far, 1e-9))[:, None] * d
        return X - self.under.smooth(pull, 4)

    def fold_away(self, gone):
        """What of the top is folded in under the shorts isn't drawn: it can't come out through them, or
        show between a thigh and the leg of the shorts."""
        if 'folded' not in self.shirt.vertex_groups:
            self.shirt.vertex_groups.new(name='folded')
            m = self.shirt.modifiers.new('folded', 'MASK')
            m.vertex_group, m.invert_vertex_group = 'folded', True
            self.shirt.modifiers.move(len(self.shirt.modifiers) - 1, 0)
        self.gone = gone
        g = self.shirt.vertex_groups['folded']
        g.remove(range(len(gone)))
        if gone.any():
            g.add([int(v) for v in np.nonzero(gone)[0]], 1.0, 'REPLACE')

    def tuck(self, c):
        """Nothing worn or grown under the top shows through it: shorts and skin that surface inside its
        edges go back under."""
        me = self.shirt.data
        if not hasattr(self, 'edge'):
            e = np.minimum(character.read(me, 'from_hem'), character.read(me, 'from_neck'))
            self.faces = [tuple(p.vertices) for p in me.polygons]
            self.edge = np.array([min(e[v] for v in f) for f in self.faces])
            raw = character.read(self.body.data, 'raw', True)
            self.trunk = np.nonzero((raw[:, 2] > 86) & (raw[:, 2] < 146) & (np.abs(raw[:, 0]) < 24))[0]
            self.trunk = np.union1d(self.trunk, np.concatenate([cuff for *_, cuff in self.pits.values()]))
        bvh = BVHTree.FromPolygons([tuple(p) for p in c['shirt']], self.faces)

        # Which of the two is outside where they meet (meet()).
        side = np.array([c['side'][list(f)].mean() for f in self.faces])

        def above(P, N, near, always=None, within=False, far=False, cuff=None, shorts=False):
            loc, nor, f = garments.nearest(bvh, P)
            h = ((P - loc) * nor).sum(1)
            d = np.linalg.norm(P - loc, axis=1)
            # Only what faces the same way as the top there: a thigh folded against the belly is over it.
            # (The waistband is always under it, however it's bunched. What of the shorts is further down is
            # only where the top goes well on past it: in the fold of the hip, where they bunch up.)
            way = (nor * N).sum(1) > 0.25
            if always is not None:
                way |= always
            reach, out, on = 0.032, None, -0.013
            if shorts:  # (bunched in the fold of his hips, their front can come right out through his back)
                # (Where his thigh's well out there too, pulled up beside him, they only go as far as that.)
                out, on = self.through(f), np.full(len(P), -0.013)
                thigh = ((garments.nearest(skin, P[out])[0] - loc[out]) * nor[out]).sum(1)
                on[out] = np.maximum(-0.013, np.minimum(thigh, 2.75 * (thigh - 0.008) - 0.013))
                way, near = way | out, near | out
                reach = np.where(out, 0.05, reach)
            if cuff is not None:  # (right up to the hem of a sleeve, if there's cloth over it and not just near it)
                within = within | cuff & (np.linalg.norm(P - loc - h[:, None] * nor, axis=1) < 0.001)
            return loc, nor, np.where(near & ((self.edge[f] > np.where(far, 0.03, 0.006)) | within) & (d < reach) & (h > -0.007) & way, np.maximum(0, h - on - 0.004), 0), f, out
        m, P, band = self.under, c['shorts'].copy(), self.band
        skin = BVHTree.FromPolygons(self.body_now()[0].tolist(), [tuple(p.vertices) for p in self.body.data.polygons])
        for _ in range(3):
            loc, nor, k, f, out = above(P, m.smooth(m.normals(P), 2), band < 0.30, band < 0.105, far=band > 0.135, shorts=True)
            k = k * np.where((band < 0.105) | out, 1, np.clip(0.5 + side[f] / 0.1, 0, 1) * np.clip((SINK - k) / 0.008, 0, 1))
            if not k.any():
                break
            # Its neighbors give a little too, so the band goes under as a whole.
            P -= nor * np.maximum(k, 0.8 * m.smooth(k, 2))[:, None]
        character.set_verts(self.shorts.data, P)
        B, N = self.body_now(normals=True)
        # With an arm up, the bare skin just past the underside of the sleeve folds back into the armpit:
        # what ends up on the top's side of the sleeve's hem is under it, and isn't drawn further in.
        g = self.body.vertex_groups['covered']
        within, cuffs = (np.zeros(len(self.body.data.vertices), bool) for _ in range(2))
        for s, (ring, skin, near, cuff) in self.pits.items():
            H = c['shirt'][ring]
            mid = H.mean(0)
            n = np.linalg.svd(H - mid)[2][2]
            arm = self.S['ua2.' + s].to_3x3() @ (self.B.R.J['elbow.' + s] - self.B.R.J['shoulder.' + s])
            n = n * np.sign(n @ np.array(arm))
            past = (B[skin] - mid) @ n
            cuffs[cuff] = True
            within[skin] = past < -0.003
            deep = past < np.where(near, -PIT / 3, -PIT)
            g.add([int(v) for v in skin[deep]], 1.0, 'REPLACE')
            g.add([int(v) for v in skin[~deep]], 0.0, 'REPLACE')
        _, _, k, *_ = above(B[self.trunk], N[self.trunk], np.ones(len(self.trunk), bool), within[self.trunk], within[self.trunk], cuff=cuffs[self.trunk])
        g = self.body.vertex_groups['tuck']
        g.remove(range(len(self.body.data.vertices)))
        for v, w in zip(self.trunk, k):
            if w > 0:
                g.add([int(v)], float(min(1, w * 1.15 / 0.02)), 'REPLACE')
        self.body.data.update_tag()

    def _armpits(self):
        """For each arm: the points of its sleeve's hem, and the bare skin within reach of the
        underside of it, which of that is right at it, and all the skin round the hem."""
        me, out = self.shirt.data, {}
        X, arm = character.verts(me), character.read(me, 'arm')
        rim = garments.Mesh(garments.polys(me), len(X)).rim & (arm > 0.5) & (character.read(me, 'from_hem') < 0.03)
        P = character.read(self.body.data, 'raw', True) * posing.SIZE * CM
        gi = self.body.vertex_groups['covered'].index
        covered = np.array([any(g.group == gi and g.weight > 0.5 for g in v.groups) for v in self.body.data.vertices])
        for s, sg in (('L', 1), ('R', -1)):
            ring = np.nonzero(rim & (X[:, 0] * sg > 0))[0]
            inner = X[ring][np.abs(X[ring][:, 0]).argmin()]
            far = np.linalg.norm(P - inner, axis=1)
            skin = np.nonzero(~covered & (far < 0.14))[0]
            mid = X[ring].mean(0)
            n = np.linalg.svd(X[ring] - mid)[2][2]
            past = (P - mid) @ (n * np.sign(n[0] * sg))
            cuff = np.nonzero((np.linalg.norm(P - mid, axis=1) < 0.11) & (P[:, 0] * sg > inner[0] * sg - 0.01) & (np.abs(past) < 0.04))[0]
            out[s] = ring, skin, far[skin] < 0.08, cuff
        return out

    def _hold(self, ob, e):
        """A held weight goes with the hand that holds it (which the spine's source may have moved)."""
        p, q = e['p'], e['q']
        equipment.place(ob, p, q)
        s = e.get('part')
        if e['type'] == 'db' and s in ('N', 'F') and e.get('hold') != 'feet':
            side = ('R' if self.d['nRight'] else 'L') if s == 'N' else ('L' if self.d['nRight'] else 'R')
            H = self.S['hand.' + side] @ self.B.R.F['hand.' + side]
            ob.location = H @ (Vector((0, *posing.GRIP)) * CM)
            R = H.to_3x3() @ posing.C3.inverted()
            ob.rotation_quaternion = R.to_quaternion()

    # ---------------------------------------------------------------- framing
    def points(self, i):
        """Points that bound the picture: the posed body's surface and the kit."""
        P, _, _ = self.body_now() if self.wardrobe else (self.body_now()[0], None, None)
        out = [P[::7], crown() @ np.array(self.S['head'])[:3, :3].T + np.array(self.S['head'])[:3, 3]]
        for _, ob in self.kit:
            m = np.array(ob.matrix_world)
            co = character.verts(ob.data)
            out.append((np.c_[co, np.ones(len(co))] @ m.T)[:, :3])
        if self.gear:
            out.append(self.gear.points(i, 'him'))
        return np.concatenate(out)

    def fit(self, az, el, aspect, every=6):
        """A camera at (az, el) that holds the whole rep: (target, distance)."""
        U = self.d['unique']
        ends = {max(range(len(U)), key=lambda i: U[i]['pose'].get(k, 0)) for u in U for k in u['pose']}  # where he's furthest
        idx = sorted(set(range(0, len(U), every)) | {len(U) - 1} | ends)
        him, rest, heads, cut = [], [], [], []
        for i in idx:
            S = self.pose(i, drape=False)
            bpy.context.view_layer.update()
            him.append(self.points(i))
            heads.append(np.array(S['head'] @ self.B.R.head_c))
            if self.gear:
                rest.append(self.gear.points(i, 'in'))
                cut.append(self.gear.points(i, 'cut'))
        for n in ('chair', 'mat'):
            if n in bpy.data.objects:
                rest.append(character.verts(bpy.data.objects[n].data))
        him, rest = np.concatenate(him), np.concatenate(rest) if rest else np.empty((0, 3))
        got = framed(az, el, aspect, him, rest, np.concatenate(cut) if cut else None, np.array(heads), stands(self.d), self.floor_z)
        if got['own']:
            print(f'{self.d["name"]}: too big for the shared standing frame, so it has its own')
        self.fills, self.frame, self.reach = got['fills'], got['frame'], got['reach']
        return Vector(got['target']), got['dist']


def crown():
    """A few hundred points of the hair of the figure in the open file, as it is at rest: it rides on his
    head, and stands higher than his skin."""
    out = []
    for o in bpy.data.objects:
        if o.get('rides') == 'head' and not o.get('eye') and o.type == 'CURVES':
            P = np.empty(len(o.data.points) * 3)
            o.data.attributes['position'].data.foreach_get('vector', P)
            out.append(P.reshape(-1, 3))
    P = np.concatenate(out)
    return P[::max(1, len(P) // 400)]


FILL = 0.885  # how much of the frame's height or width he takes at his largest
TOP = 0.94  # how far up he may come: 3% of the height stays clear above him (the edges are at 1)
EDGE = 0.975  # and all else, any way
# Everyone who stands is as big, with his head as high in the frame (the middle of it, -1..1 up), so
# he doesn't change size from one move to the next. STAND: how far the camera is, at any angle.
STAND, HEAD_Y = 5.42, 0.76


def stands(d):
    """Whether he starts a move on his feet, upright, with nothing to lie or sit on."""
    u = d['unique'][0]['j']
    return u['hip'][1] > 72 and u['head'][1] - u['hip'][1] > 45 and not any(p['type'] in ('bench', 'machine') for p in d['props'])


def lens(az, el, aspect):
    """What a camera at this angle sees: seen(points, target, distance) gives left, right, bottom and top
    in the frame (-1..1), and the frame's right and up with how wide and high it is a metre away."""
    a, e = math.radians(az), math.radians(el)
    back = np.array([math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)])
    right = np.array([math.cos(a), math.sin(a), 0.0])
    up = np.cross(back, right)
    tx = 18.0 / LENS
    ty = tx / aspect

    def seen(X, t, D):
        q = X - t
        z = D - q @ back
        x, y = (q @ right) / (z * tx), (q @ up) / (z * ty)
        return x.min(), x.max(), y.min(), y.max()
    return seen, right * tx, up * ty


def framed(az, el, aspect, him, rest, cut, heads, standing, floor_z):
    """The camera that holds a whole rep. He (`him`: all the points of him and what he holds, over the
    rep) fills FILL of the frame one way and is in the middle of it, as far as his mat, his chair, his
    shadow and what he's on (`rest`) leave room. cut: kit that may run out of the frame."""
    seen, right, up = lens(az, el, aspect)
    a = math.radians(az)
    shade = lambda X: X[X[:, 2] < 0.32] * (1, 1, 0) + (0.09 * math.sin(a), -0.09 * math.cos(a), floor_z)
    P = him
    Q = np.concatenate([P, rest, shade(P)])  # (room for the shadow under whatever is near the floor)
    t, D = (Q.min(0) + Q.max(0)) / 2, 5.0
    for _ in range(40):
        x0, x1, y0, y1 = seen(Q, t, D)
        h0, h1, v0, v1 = seen(P, t, D)
        k = max((h1 - h0) / 2 / FILL, (v1 - v0) / 2 / FILL, (x1 - x0) / 2 / EDGE, (y1 - y0) / 2 / EDGE, (v1 - y0) / (TOP + EDGE))
        x = min(max((h0 + h1) / 2, x1 - EDGE * k), x0 + EDGE * k)
        y = min(max((v0 + v1) / 2, y1 - EDGE * k, v1 - TOP * k), y0 + EDGE * k)
        t = t + right * x * D + up * y * D
        D *= k
    own = False
    if standing and D < STAND * 1.12:
        # (Arms or a bar overhead need more room than that: those keep their own fit.)
        top, mine = heads[int(np.argmax(heads[:, 2]))], (t, D)
        D = STAND
        for _ in range(12):
            x0, x1, _, _ = seen(Q, t, D)
            h = seen(top[None], t, D)[2]
            t = t + right * (x0 + x1) / 2 * D + up * (h - HEAD_Y) * D
        h0, h1, v0, v1 = seen(P, t, D)
        if max(-h0, h1, -v0) > 0.98 or v1 > TOP or cut is not None and max(abs(v) for v in seen(Q, t, D)) > 0.995:
            own, (t, D) = True, mine  # never cut off
    h0, h1, v0, v1 = seen(P, t, D)
    x0, x1, y0, y1 = seen(Q, t, D)
    out = {'target': t, 'dist': D, 'own': own, 'fills': [(h1 - h0) / 2, (v1 - v0) / 2], 'frame': [float(v) for v in (x0, x1, y0, y1, h0, h1, v0, v1)]}
    if cut is not None:
        # Kit that runs out of the frame, and the shadow of what stands on the floor.
        Q = np.concatenate([Q, cut])
        x0, x1, y0, y1 = seen(np.concatenate([Q, shade(Q)]), t, D)
    # What of the frame he and his shadow can reach (0..1, from the bottom left).
    out['reach'] = [float(max(0.0, (x0 + 1) / 2 - 0.13)), float(max(0.0, (y0 + 1) / 2 - 0.05)), float(min(1.0, (x1 + 1) / 2 + 0.13)), float(min(1.0, (y1 + 1) / 2 + 0.03))]
    return out


def default_view(d):
    v = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'views.json')))
    for k in (d['name'], d['form']):
        if k in v:
            return v[k][:2]
    if d.get('cam'):
        return d['cam']
    # As the app picks it (figure3d.js View): lying moves from higher up, a wall in front of him from
    # behind it, seated and face-down front views from further round, back moves from the back.
    j = d['unique'][0]['j']
    az, el = VIEWS.get(d['view'], VIEWS['side'])
    low, face_down = max(j['shN'][1], j['hip'][1]), posing._rb(j['q']['chest']).col[2].z < -0.5
    if d['view'] == 'side':
        if low < 75:
            el = 20
        if any(p['type'] in ('wall', 'door') and p['x'] > j['hip'][0] + 8 for p in d['props']):
            az = -32
    elif d['view'] == 'front':
        if face_down:
            return [40, 30]
        if j['hip'][1] < 70:
            return [52, 16]
        if d['muscles'] and set(d['muscles']) <= {'rearDelts', 'upperBack', 'lats', 'lowerBack'}:
            az = 152
    return [az, el]


def drape_all(st, out, f=None):
    """The clothes at every picture, kept beside the pictures."""
    f = f or os.path.join(out, 'drape.npz')
    n = len(st.d['unique'])
    # Only for this motion on this figure (a rebuilt one has other clothes), with this spine and code.
    gear = [st.gear.hold, st.gear.hands] if st.gear else []
    key = hashlib.sha256(json.dumps([st.d['hash'], st.d.get('spine'), *gear, 'each alone'], sort_keys=True).encode())
    for code in ('posing.py', 'garments.py'):
        key.update(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), code), 'rb').read())
    for ob in (st.body, st.shirt, st.shorts):
        key.update(character.verts(ob.data).astype(np.float32).tobytes())
    key = key.hexdigest()
    if os.path.exists(f):
        z = np.load(f)
        if str(z['key']) == key:
            st.cloth = {i: {'shirt': z['shirt'][i].astype(float), 'shorts': z['shorts'][i].astype(float)} for i in range(n)}
            return 0.0
    t = time.time()
    order, ring = drape_order(st.d)
    got, skin = [None] * n, [None] * n
    for i in dict.fromkeys(order):
        S = st.solve(i)
        character.pose_rig(st.rig, S)
        bpy.context.view_layer.update()
        if st.wardrobe:  # each from how the cloth hangs, not from the last: a bad fold isn't handed on
            st.wardrobe.was = {}
        c = st.drape(i, S)
        skin[i] = {k: st.wardrobe.was[k][1] for k in c}
        got[i] = {k: c[k] - skin[i][k] for k in c}
    # How the cloth lies off its skinned place, eased along the way the body moves: folds grow and go
    # smoothly, and a picture looks the same whichever way the rep passes it.
    for k in ('shirt', 'shorts'):
        off = np.stack([got[i][k] for i in range(n)])
        seq = off[order]
        r = 4
        w = np.exp(-0.5 * (np.arange(-r, r + 1) / 1.7) ** 2)
        m = len(order)
        out_seq = np.zeros_like(seq)
        tot = np.zeros(m)
        for j, wj in zip(range(-r, r + 1), w):
            q = np.arange(m) + j
            ok = np.ones(m, bool) if ring else (q >= 0) & (q < m)
            out_seq[ok] += wj * seq[q[ok] % m]
            tot[ok] += wj
        out_seq /= tot[:, None, None]
        new = np.zeros_like(off)
        count = np.zeros(n)
        for at, i in enumerate(order):
            new[i] += out_seq[at]
            count[i] += 1
        for i in range(n):
            st.cloth[i][k] = skin[i][k] + new[i] / count[i]
    np.savez_compressed(f + '.tmp.npz', key=key, **{k: np.stack([st.cloth[i][k] for i in range(n)]).astype(np.float32) for k in ('shirt', 'shorts')})
    os.replace(f + '.tmp.npz', f)
    return time.time() - t


def write_exr(path):
    s = bpy.context.scene.render.image_settings
    if hasattr(s, 'media_type'):
        s.media_type = 'MULTI_LAYER_IMAGE'
    s.file_format = 'OPEN_EXR_MULTILAYER'
    s.color_depth = '16'
    s.exr_codec = 'DWAA'
    bpy.context.scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def main(argv):
    pos = [a for a in argv if not a.startswith('--')]
    opt = dict(a[2:].split('=', 1) if '=' in a else (a[2:], '1') for a in argv if a.startswith('--'))
    blend, entry, out = pos
    d = json.load(open(entry))
    os.makedirs(out, exist_ok=True)
    w, h = (int(v) for v in opt.get('size', '960x720').split('x'))
    if w % 4 or h % 4:
        raise SystemExit(f'--size={w}x{h}: both sides must divide by 4 (the clip has half-size masks)')
    n = len(d['unique'])
    a, b = (int(v) for v in opt['frames'].split('-')) if 'frames' in opt else (0, n - 1)
    want = [int(v) for v in opt['pick'].split(',')] if 'pick' in opt else range(a, min(b, n - 1) + 1)
    todo = [i for i in want if not os.path.exists(os.path.join(out, f'{i:03d}.exr'))]
    if not todo:
        print('nothing to do')
        return
    t0 = time.time()
    st = Stage(blend, d)
    az, el = (float(v) for v in opt['view'].split(',')) if 'view' in opt else default_view(d)
    target, dist = st.fit(az, el, w / h)
    for ob in filter(None, opt.get('without', '').split(',')):  # --without=shirt: a look at what's under it
        bpy.data.objects[ob].hide_render = True
    # --quick drapes only what's asked for, each from scratch: for a look at one picture.
    td = 0.0 if 'quick' in opt else drape_all(st, out, opt.get('drape'))
    if 'clothes' in opt:  # just the clothes, for clothes.py to look at before any picture is made
        print(f'{d["name"]}: clothes {td:.0f} s', flush=True)
        return
    looks.engine(int(opt.get('samples', 48)), int(opt.get('threads', 0)))
    looks.camera(az, el, target, dist, LENS)
    looks.studio(az, el, target, 1.0, st.floor_z, float(opt.get('rim', 1)))
    wide = float(opt['focus'].split(':')[1]) if 'focus' in opt else dist * 36.0 / LENS
    looks.fabric_detail(w / (wide * 100))
    r = bpy.context.scene.render
    r.resolution_x, r.resolution_y, r.resolution_percentage = w, h, 100
    if 'focus' in opt:
        bone, wide = opt['focus'].split(':')
        st.pose(todo[0])
        at = st.S[bone] @ (st.B.R.head_c if bone == 'head' else posing.bones(st.B.R)[bone][0] if not bone.startswith('hand') else st.B.R.F[bone] @ Vector((0, 0.085, 0.02)))
        looks.camera(az, el, at, float(wide) * LENS / 36.0, LENS)
        st.reach = [0.0, 0.0, 1.0, 1.0]
    r.use_border, r.use_crop_to_border = True, False
    r.border_min_x, r.border_min_y, r.border_max_x, r.border_max_y = st.reach
    with open(os.path.join(out, 'scene.json'), 'w') as f:
        json.dump({'name': d['name'], 'hash': d['hash'], 'size': [w, h], 'view': [az, el], 'target': list(target), 'distance': dist, 'lens': LENS, 'reach': st.reach, 'fills': [float(v) for v in st.fills], 'frame': st.frame, 'samples': int(opt.get('samples', 48))}, f)
    print(f'{d["name"]}: {len(todo)} pictures to render, set up in {time.time() - t0:.0f} s (clothes {td:.0f} s)', flush=True)
    for i in todo:
        t, c = time.time(), resource.getrusage(resource.RUSAGE_SELF)
        st.pose(i)
        tmp = os.path.join(out, f'tmp-{os.getpid()}.exr')
        write_exr(tmp)
        os.replace(tmp, os.path.join(out, f'{i:03d}.exr'))
        c2 = resource.getrusage(resource.RUSAGE_SELF)
        # Processor seconds too: they don't depend on what else the machine is doing.
        print(f'picture {i} {time.time() - t:.1f} s, processor {c2.ru_utime + c2.ru_stime - c.ru_utime - c.ru_stime:.1f} s', flush=True)


if __name__ == '__main__':
    main(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:])
