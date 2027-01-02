"""The athlete's training top and shorts: cut from his own body's surface, eased off it, and draped.

The drape is a small cloth solver of its own, made for loops: for each picture it starts from the cloth
as skinned to the body and from the picture before, then settles it (threads that don't stretch,
bending, gravity, a pull toward the skinned place, and the body underneath). The result depends only
on the poses, so a loop closes on itself, the way back up can show the way down's pictures, and no
motion can blow it up.
"""
import math

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree


def arr(me, name='co'):
    a = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get(name, a)
    return a.reshape(-1, 3)


def polys(me):
    return [tuple(p.vertices) for p in me.polygons]


# ---------------------------------------------------------------------------- cutting
def cut(points, faces, W, names, keep, cuts, name, bow=None):
    """A piece of the body's surface as a mesh: faces whose weight is on the bones `keep`, trimmed by
    planes. cuts: (bones, point, normal): on faces held by those bones, drop what's past the plane.
    Returns the mesh object and, for each point, the body point it came from (by position)."""
    ix = {n: i for i, n in enumerate(names)}
    hold = lambda bones: W[:, [ix[b] for b in bones if b in ix]].sum(1)
    K = hold(keep)
    bm = bmesh.new()
    vs = [bm.verts.new(p) for p in points]
    bm.verts.ensure_lookup_table()
    for f in faces:
        if all(K[i] > 0.02 for i in f) and sum(K[i] for i in f) / len(f) > 0.3:
            bm.faces.new([vs[i] for i in f])
    loose = [v for v in bm.verts if not v.link_faces]
    bmesh.ops.delete(bm, geom=loose, context='VERTS')
    w_of = {}
    layer = bm.verts.layers.float.new('hold')
    from mathutils.kdtree import KDTree
    kd = KDTree(len(points))
    for i, p in enumerate(points):
        kd.insert(p, i)
    kd.balance()
    for c, (bones, p, n) in enumerate(cuts):
        # bow: this cut's index, and how much higher it runs toward the sides (a neckline).
        curve = (lambda v: bow[1] * min(abs(v.co.x), bow[2]) ** 2) if bow and bow[0] == c else None
        H = hold(bones)
        for v in bm.verts:
            v[layer] = H[kd.find(v.co)[1]]
        if curve:
            for v in bm.verts:
                v.co.z -= curve(v)
        fs = [f for f in bm.faces if sum(v[layer] for v in f.verts) / len(f.verts) > 0.5]
        # (In order, not from a set: a build must give the same clothes every time, on any machine.)
        geom = list(dict.fromkeys(v for f in fs for v in f.verts)) + list(dict.fromkeys(e for f in fs for e in f.edges)) + fs
        bmesh.ops.bisect_plane(bm, geom=geom, plane_co=p, plane_no=n, clear_outer=True, dist=1e-5)
        if curve:
            for v in bm.verts:
                v.co.z += curve(v)
    # Only the largest piece (a cut leaves scraps).
    seen, best = set(), []
    bm.verts.ensure_lookup_table()
    for v in bm.verts:
        if v in seen:
            continue
        stack, isl = [v], []
        seen.add(v)
        while stack:
            a = stack.pop()
            isl.append(a)
            for e in a.link_edges:
                b = e.other_vert(a)
                if b not in seen:
                    seen.add(b)
                    stack.append(b)
        if len(isl) > len(best):
            best = isl
    best = set(best)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v not in best], context='VERTS')
    # No slivers along the hems.
    edge = {v for e in bm.edges if e.is_boundary for v in e.verts}
    short = [e for e in bm.edges if e.calc_length() < 0.0045 and (e.verts[0] in edge or e.verts[1] in edge)]
    for e in short:
        if e.is_valid and e.calc_length() < 0.0045:
            a, b = e.verts
            at = a.co if a in edge and b not in edge else b.co if b in edge and a not in edge else (a.co + b.co) / 2
            bmesh.ops.pointmerge(bm, verts=[a, b], merge_co=at.copy())
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.verts.layers.float.remove(layer)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    for p in me.polygons:
        p.use_smooth = True
    return ob


class Mesh:
    """Topology helpers over a mesh that won't change: edges, normals, smoothing, hems."""

    def __init__(self, faces, n):
        self.n = n
        tri, e = [], set()
        for f in faces:
            k = len(f)
            for i in range(1, k - 1):
                tri.append((f[0], f[i], f[i + 1]))
            for i in range(k):
                a, b = f[i], f[(i + 1) % k]
                e.add((min(a, b), max(a, b)))
        self.tri = np.array(tri)
        self.edges = np.array(sorted(e))
        count = {}
        for f in faces:
            for i in range(len(f)):
                a, b = f[i], f[(i + 1) % len(f)]
                k = (min(a, b), max(a, b))
                count[k] = count.get(k, 0) + 1
        self.rim = np.zeros(n, bool)
        for (a, b), c in count.items():
            if c == 1:
                self.rim[a] = self.rim[b] = True
        self.rim_edges = np.array([k for k, c in count.items() if c == 1])
        a = np.r_[self.edges[:, 0], self.edges[:, 1]]
        b = np.r_[self.edges[:, 1], self.edges[:, 0]]
        self.a, self.b = a, b
        self.deg = np.bincount(a, minlength=n).astype(float)
        ra = np.r_[self.rim_edges[:, 0], self.rim_edges[:, 1]] if len(self.rim_edges) else np.zeros(0, int)
        rb = np.r_[self.rim_edges[:, 1], self.rim_edges[:, 0]] if len(self.rim_edges) else np.zeros(0, int)
        self.ra, self.rb = ra, rb
        self.rdeg = np.maximum(1, np.bincount(ra, minlength=n)).astype(float)

    def mean(self, X):
        """Each point's neighbours' mean; a hem point only looks along the hem."""
        def avg(a, b, deg):
            return np.stack([np.bincount(a, X[b, k], self.n) for k in range(X.shape[1])], 1) / np.maximum(deg, 1)[:, None]
        m = avg(self.a, self.b, self.deg)
        if self.rim.any():
            r = avg(self.ra, self.rb, self.rdeg)
            m[self.rim] = r[self.rim]
        return m

    def smooth(self, X, rounds, k=0.5):
        one = X.ndim == 1
        X = X[:, None] if one else X
        for _ in range(rounds):
            X = X + k * (self.mean(X) - X)
        return X[:, 0] if one else X

    def normals(self, P):
        t = P[self.tri]
        fn = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])
        N = np.zeros_like(P)
        for c in range(3):
            for k in range(3):
                N[:, k] += np.bincount(self.tri[:, c], fn[:, k], self.n)
        return N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)


class Rimless:
    """A garment as something to lie on: its raw edge doesn't push (its normals mean nothing there)."""

    def __init__(self, points, faces, rim):
        self.t = BVHTree.FromPolygons([tuple(p) for p in points], faces)
        self.edge = [any(rim[v] for v in f) for f in faces]

    def find_nearest(self, p):
        loc, nor, f, d = self.t.find_nearest(p)
        if self.edge[f] or d > 0.03:
            return loc, Vector((0, 0, 0)), f, d
        return loc, nor, f, d


def nearest(bvh, P):
    """Nearest surface points: (points, normals, face index)."""
    L = np.empty((len(P), 3))
    N = np.empty((len(P), 3))
    F = np.empty(len(P), int)
    for i, p in enumerate(P):
        loc, nor, f, _ = bvh.find_nearest(p)
        L[i], N[i], F[i] = loc, nor, f
    return L, N, F


# ---------------------------------------------------------------------------- the solver
def colour_edges(E, n):
    """Edges split into groups where no point appears twice, so each group can move at once."""
    used = [set() for _ in range(n)]
    col = np.empty(len(E), int)
    for i, (a, b) in enumerate(E):
        c = 0
        while c in used[a] or c in used[b]:
            c += 1
        used[a].add(c)
        used[b].add(c)
        col[i] = c
    return [np.nonzero(col == c)[0] for c in range(col.max() + 1)]


class Cloth:
    """One garment's drape. P0: its rest shape; goal: how strongly each point keeps to its skinned
    place (0..1 a pass); slack: how much longer its threads are than the shape (folds)."""

    def __init__(self, faces, P0, goal, slack=1.02, long=0.0, bend=0.12, gap=0.0035, gravity=0.00004, stiff=0.10):
        self.m = Mesh(faces, len(P0))
        E = self.m.edges
        # Shear threads across every quad, and bending threads two points apart.
        sh = [(f[0], f[2]) for f in faces if len(f) == 4] + [(f[1], f[3]) for f in faces if len(f) == 4]
        nb = [[] for _ in range(len(P0))]
        for a, b in E:
            nb[a].append(b)
            nb[b].append(a)
        far = set()
        for v, ns in enumerate(nb):
            for i, a in enumerate(ns):
                da = P0[a] - P0[v]
                da = da / (np.linalg.norm(da) + 1e-12)
                best, bc = -0.8, None
                for b in ns:
                    db = P0[b] - P0[v]
                    c = -float(da @ db) / (np.linalg.norm(db) + 1e-12)
                    if b != a and c > 0.8 and c > best:
                        best, bc = c, b
                if bc is not None:
                    far.add((min(a, bc), max(a, bc)))
        L = lambda e: np.linalg.norm(P0[e[:, 0]] - P0[e[:, 1]], axis=1)
        sl = slack if np.ndim(slack) else np.full(len(P0), slack)
        # long: extra length down the garment only (up and down threads), which gathers into folds
        # across it when he bends; slack is the same both ways.
        lg = long if np.ndim(long) else np.full(len(P0), long)
        dirn = lambda e: (lambda v: v[:, 2] ** 2 / np.maximum((v * v).sum(1), 1e-12))(P0[e[:, 0]] - P0[e[:, 1]])
        K = lambda e: (sl[e[:, 0]] + sl[e[:, 1]]) / 2 + (lg[e[:, 0]] + lg[e[:, 1]]) / 2 * dirn(e)
        sh, far = np.array(sorted(sh)), np.array(sorted(far))
        self.sets, self.threads = [], []
        for e, k in ((E, 1.0), (sh, 0.45), (far, bend)):
            more = K(e)
            for g in colour_edges(e, len(P0)):
                self.threads.append((e[g, 0], e[g, 1], more[g], k))
        self.recut(P0)
        self.goal, self.gap, self.g, self.stiff = goal, gap, gravity, stiff
        self.x = None

    def recut(self, P0, worn=None, give=None):
        """Its threads as long as they are in this rest shape. A knit gives: where `give` (0..1 a point)
        says, a thread that's longer as he wears it takes that share of the difference."""
        self.sets = []
        for a, b, more, k in self.threads:
            rest = np.linalg.norm(P0[a] - P0[b], axis=1) * more
            if worn is not None:
                rest = rest + (give[a] + give[b]) / 2 * np.maximum(0, np.linalg.norm(worn[a] - worn[b], axis=1) - rest)
            self.sets.append((a, b, rest, k))

    def settle(self, skinned, bvh, hide=None, rounds=60, look=4, floor=None, start=None):
        """The cloth over one picture's body. skinned: where the skin weights put it; bvh: the body
        under it (or a list, one per group of points: [(bvh, mask)])."""
        x = skinned.copy() if start is None else start.copy()
        goal = self.goal[:, None]
        groups = [(*g, *(self.gap, None)[len(g) - 2:]) for g in (bvh if isinstance(bvh, list) else [(bvh, np.ones(len(x), bool))])]
        every = max(1, rounds // look)
        near = None
        # Which way each point of the cloth faces (under() needs it).
        self.way = self.m.smooth(self.m.normals(skinned), 6)
        v = np.zeros_like(x)
        for r in range(rounds):
            if r % every == 0:
                near = self.under(x, groups)
            v = v * 0.86
            v[:, 2] -= self.g
            x = x + v
            x0 = x.copy()
            x = x + (skinned - x) * goal
            # Fabric resists tight creases: each point eases toward its neighbours' mean.
            x = x + self.stiff * (self.m.mean(x) - x)
            for a, b, rest, k in (self.sets if r % 2 else self.sets[::-1]):
                d = x[b] - x[a]
                n = np.sqrt((d * d).sum(1)) + 1e-12
                m = (0.5 * k * (n - rest) / n)[:, None] * d
                x[a] += m
                x[b] -= m
            self.push(x, near)
            if floor is not None:
                x[:, 2] = np.maximum(x[:, 2], floor)
            v += (x - x0) * 0.12
            lim = np.linalg.norm(v, axis=1, keepdims=True)
            v *= np.minimum(1, 0.004 / np.maximum(lim, 1e-9))
        self.groups = groups
        return x

    def under(self, x, groups):
        """What's nearest under each point: [(points, place, normal, gap, how much)]. Only a surface that
        faces about as the cloth does is under it. A group is (surface, its points, gap, (how much each of
        its faces counts, how far it has turned away from the cloth over it: that one has to face more the
        way the cloth does))."""
        near = []
        for tree, mask, gap, count in groups:
            i = np.nonzero(mask)[0]
            L, N, f = nearest(tree, x[i])
            much, turned = (1.0, 0.0) if count is None else (count[0][f], count[1][f])
            t = np.clip(((N * self.way[i]).sum(1) + 0.35 - 0.7 * turned) / 0.35, 0, 1)
            near.append((i, L, N, np.broadcast_to(gap, len(x))[i], t * t * (3 - 2 * t) * much))
        return near

    @staticmethod
    def push(x, near):
        """Points that came through what's under them, back out to their gap."""
        for i, L, N, gap, much in near:
            h = ((x[i] - L) * N).sum(1)
            low = (h < gap) & (np.abs(N).sum(1) > 0)
            j = i[low]
            x[j] += (much[low] * (gap[low] - h[low]))[:, None] * N[low]

    def finish(self, x, soft, rounds=8):
        """Ease the folds where `soft` says, and leave every point outside what it covers."""
        for r in range(rounds):
            x = x + soft[:, None] * (self.m.mean(x) - x)
            if r % 3 == 2 or r == rounds - 1:
                self.push(x, self.under(x, self.groups))
        return x


# ---------------------------------------------------------------------------- the two garments
def weights_from(points, body, W, rounds, mesh, take=6):
    """Each garment point's bone weights, from the body under it, smoothed so sleeves and legs follow
    without pinching."""
    from mathutils.kdtree import KDTree
    kd = KDTree(len(body))
    for i, p in enumerate(body):
        kd.insert(p, i)
    kd.balance()
    out = np.zeros((len(points), W.shape[1]))
    for i, p in enumerate(points):
        hits = kd.find_n(p, take)
        k = np.array([1 / (d + 0.004) for _, _, d in hits])
        out[i] = (W[[h[1] for h in hits]] * k[:, None]).sum(0) / k.sum()
    out = mesh.smooth(out, rounds, 0.5)
    out[out < 0.01] = 0
    return out / out.sum(1, keepdims=True)


def ease_off(m, P, bvh, rounds, gap, keep=None):
    """The cut surface pulled taut and lifted off the body: it bridges the hollows a fabric would."""
    X = P.copy()
    for r in range(rounds):
        Y = X + 0.55 * (m.mean(X) - X)
        if keep is not None:
            Y[keep] = X[keep]
        X = Y
        if r % 4 == 3 or r == rounds - 1:
            L, N, _ = nearest(bvh, X)
            h = ((X - L) * N).sum(1)
            low = h < gap
            X[low] += (gap - h[low])[:, None] * N[low]
    return X


def sleeve_cut(R, s, t):
    a, b = R.J['shoulder.' + s], R.J['elbow.' + s]
    d = (b - a).normalized()
    return a + (b - a) * t, d


GIVE = 0.6  # how much of a raised arm's pull the knit takes up at the armpit
LIFT = 0.035  # at the fold of his hip the top lies over what comes this far or less above it (m)
THIGH = 0.06  # with a thigh up against his belly, the top lies over no more than this much of it, from the hip joint (m)
LINE, SMOOTH = 0.006, 60  # the top is this far over or under the shorts either side of the line it goes in along (m), and that is eased this long
RING = 0.3  # how firmly a sleeve's hem keeps its place round the arm
SLEEVE = 0.385  # how far down the upper arm the sleeves come
NECK_BOW = 4.2  # the neckline rises this much (1/m) toward the sides


def make_shirt(body, faces, W, names, R):
    """A fitted crew-neck training top: short sleeves, a hem over the shorts' waist."""
    arms = lambda s: [f'ua{i}.{s}' for i in (1, 2, 3)] + [f'fa{i}.{s}' for i in (1, 2, 3)]
    trunk = ['pelvis', 'spine1', 'spine2', 'spine3', 'spine4', 'ribs', 'clav.L', 'clav.R', 'neck1', 'th1.L', 'th1.R']
    neck = R.spine[5]
    front, back = neck + Vector((0, -0.097, -0.020)), neck + Vector((0, 0.050, 0.024))
    up = (back - front).cross(Vector((-1, 0, 0))).normalized()
    hem = R.hip_mid.z + 0.005
    cuts = [(arms(s), *sleeve_cut(R, s, SLEEVE)) for s in 'LR']
    cuts += [(trunk + ['neck2', 'head'], front, up), (trunk, Vector((0, 0, hem)), Vector((0, 0.05, -1)).normalized())]
    ob = cut(body, faces, W, names, trunk + [b for s in 'LR' for b in arms(s)[:4]] + ['neck2'], cuts, 'shirt', bow=(2, NECK_BOW, 0.13))
    me = ob.data
    P = arr(me)
    fs = polys(me)
    m = Mesh(fs, len(P))
    bvh = BVHTree.FromPolygons([tuple(p) for p in body], faces)
    above = -((P - np.array(front)) @ np.array(up)) + NECK_BOW * np.minimum(np.abs(P[:, 0]), 0.13) ** 2 * up.z
    X = ease_off(m, P + m.normals(P) * 0.004, bvh, 360, 0.0045, keep=np.abs(above) < 0.004)
    w = weights_from(P, body, W, 14, m)
    ix = {n: i for i, n in enumerate(names)}
    # Its hem hangs from the hips: it doesn't swing with a thigh.
    for s in 'LR':
        for b in (f'th1.{s}', f'th2.{s}'):
            w[:, ix['pelvis']] += w[:, ix[b]]
            w[:, ix[b]] = 0
    w = m.smooth(w, 6)
    # The collar goes just as the neck inside it does.
    k = np.clip(1.5 - above / 0.03, 0, 1)[:, None]
    w = w * (1 - k) + weights_from(P, body, W, 2, m) * k
    # A sleeve is a tube sewn round the arm: near its hem every side of it goes with the arm, the
    # underside too, which is a hand's breadth from the ribs while the arms hang and would stay there.
    for s in 'LR':
        p, d = sleeve_cut(R, s, SLEEVE)
        own = [ix[b] for b in arms(s)]
        share = w[:, own].sum(1)
        up_it = -((P - np.array(p)) @ np.array(d))
        off = np.linalg.norm(P - np.array(p) + up_it[:, None] * np.array(d), axis=1)
        t = np.clip((0.062 - up_it) / 0.045, 0, 1) * np.clip((0.130 - off) / 0.03, 0, 1) * (share > 0.25)
        k = m.smooth(t * t * (3 - 2 * t), 2)
        want = np.zeros_like(w)
        want[:, own] = w[:, own] / np.maximum(share, 1e-6)[:, None]
        w = w * (1 - k)[:, None] + want * k[:, None] * (share > 1e-6)[:, None]
    w /= w.sum(1, keepdims=True)
    arm = w[:, [ix[b] for s in 'LR' for b in arms(s)]].sum(1)
    # Room in it: none at the chest, a little at the waist and the hem, a little round the sleeves.
    N = m.smooth(m.normals(X), 10)
    z = (X[:, 2] - hem) / (R.sh_mid.z - hem)
    belly = np.clip((0.80 - z) / 0.35, 0, 1)
    room = 0.0060 * belly * belly * (3 - 2 * belly) * (1 - arm)
    for s in 'LR':
        a, b = R.J['shoulder.' + s], R.J['elbow.' + s]
        d = np.array((b - a).normalized())
        t = ((X - np.array(a)) @ d) / (b - a).length
        room = np.maximum(room, 0.0065 * np.clip((t - 0.12) / 0.30, 0, 1) * (arm > 0.5) * (np.sign(X[:, 0]) == (1 if s == 'L' else -1)))
    X = X + N * m.smooth(room, 8)[:, None]
    # How far each point is from the neck's edge, a sleeve's hem and the bottom hem (for the seams).
    from_neck = -((P - np.array(front)) @ np.array(up)) + NECK_BOW * np.minimum(np.abs(P[:, 0]), 0.13) ** 2 * up.z
    hem_d = X[:, 2] - hem
    sl = np.full(len(X), 1.0)
    for s in 'LR':
        p, d = sleeve_cut(R, s, SLEEVE)
        side = np.sign(X[:, 0]) == (1 if s == 'L' else -1)
        dist = -((P - np.array(p)) @ np.array(d))
        sl = np.where(side & (arm > 0.45), np.minimum(sl, dist), sl)
    me.vertices.foreach_set('co', X.astype(np.float32).ravel())
    me.update()
    for k, v in (('from_neck', from_neck), ('from_hem', np.minimum(hem_d, sl)), ('arm', arm)):
        at = me.attributes.new(k, 'FLOAT', 'POINT')
        at.data.foreach_set('value', v.astype(np.float32))
    # It's held at the neck and over the shoulders, and hangs freer the lower it gets.
    hold = np.clip(1 - from_neck / 0.05, 0, 1) * 0.5
    top = np.clip((X[:, 2] - (R.sh_mid.z - 0.05)) / 0.06, 0, 1) * 0.12
    goal = np.maximum(hold, top) + 0.008 + 0.016 * np.clip((arm - 0.3) / 0.4, 0, 1)
    me.attributes.new('pin', 'FLOAT', 'POINT').data.foreach_set('value', goal.astype(np.float32))
    return ob, w


def make_shorts(body, faces, W, names, R, length=0.53):
    """Running shorts to mid-thigh, loose in the leg."""
    legs = lambda s: [f'th1.{s}', f'th2.{s}', f'sn.{s}']
    trunk = ['pelvis', 'spine1', 'spine2', 'spine3']
    waist = R.hip_mid.z + 0.120
    cuts = [(trunk + [b for s in 'LR' for b in legs(s)], Vector((0, 0, waist)), Vector((0, 0.10, 1)).normalized())]
    for s in 'LR':
        a, b = R.J['hip.' + s], R.J['knee.' + s]
        d = (b - a).normalized()
        cuts.append((legs(s), a + (b - a) * length, (d + Vector((0, 0.10, 0))).normalized()))
    ob = cut(body, faces, W, names, trunk + [b for s in 'LR' for b in legs(s)[:2]], cuts, 'shorts')
    me = ob.data
    P = arr(me)
    fs = polys(me)
    m = Mesh(fs, len(P))
    bvh = BVHTree.FromPolygons([tuple(p) for p in body], faces)
    X = ease_off(m, P + m.normals(P) * 0.004, bvh, 200, 0.005)
    w = weights_from(P, body, W, 16, m)
    N = m.smooth(m.normals(X), 14)
    room = np.zeros(len(X))
    hem = np.full(len(X), 1.0)
    for s in 'LR':
        a, b = R.J['hip.' + s], R.J['knee.' + s]
        d = np.array((b - a).normalized())
        t = ((X - np.array(a)) @ d) / (b - a).length
        side = np.sign(X[:, 0]) == (1 if s == 'L' else -1)
        room = np.where(side, 0.004 + 0.0175 * np.clip((t + 0.12) / 0.6, 0, 1), room)
        hem = np.where(side, (length - t) * (b - a).length, hem)
    X = X + N * m.smooth(room, 10)[:, None]
    me.vertices.foreach_set('co', X.astype(np.float32).ravel())
    me.update()
    for k, v in (('from_hem', hem), ('from_waist', waist - X[:, 2])):
        at = me.attributes.new(k, 'FLOAT', 'POINT')
        at.data.foreach_set('value', v.astype(np.float32))
    top = np.clip(1 - (waist - X[:, 2]) / 0.05, 0, 1) * 0.5
    me.attributes.new('pin', 'FLOAT', 'POINT').data.foreach_set('value', np.maximum(top, 0.02).astype(np.float32))
    return ob, w


def make_sock(body, faces, W, names, R, side):
    """An ankle sock: what shows above the shoe."""
    an = R.J['ankle.' + side]
    bones = [f'sn.{side}', f'foot.{side}']
    up = (R.J['knee.' + side] - an).normalized()
    toe = R.F['foot.' + side].to_3x3().col[1]
    ob = cut(body, faces, W, names, bones, [(bones, an + up * 0.062, up), (bones, an - Vector((0, 0, 0.030)), Vector((0, 0, -1)))], 'sock.' + side)
    me = ob.data
    P = arr(me)
    m = Mesh(polys(me), len(P))
    d = (P - np.array(an)) @ np.array(up)
    top = 0.062 - d
    X = m.smooth(P, 2) + m.normals(P) * (0.0022 + 0.0008 * (top < 0.011))[:, None]
    # It slims into the shoe: behind the tongue, inside the collar.
    import shoes
    F = np.array(R.F['foot.' + side])
    q = (X - F[:3, 3]) @ F[:3, :3] * 100
    tz = [t[1] for t in shoes.TONGUE]
    front = np.interp(q[:, 2], tz + [4.2], [t[0] - 0.5 for t in shoes.TONGUE] + [6.0])
    q[:, 1] = np.minimum(q[:, 1], front)
    half = shoes.OPEN(np.clip(q[:, 1], -7, 4.4)) - 0.55 + np.clip((q[:, 2] - 1.5) * 0.8, 0, 9)
    q[:, 0] = np.clip(q[:, 0], -half, half)
    X = m.smooth(q / 100 @ F[:3, :3].T + F[:3, 3], 8)
    w = weights_from(P, body, W, 2, m)
    me.vertices.foreach_set('co', X.astype(np.float32).ravel())
    me.update()
    me.attributes.new('from_hem', 'FLOAT', 'POINT').data.foreach_set('value', top.astype(np.float32))
    return ob, w


def bends(S):
    """How far each hip is bent (degrees), and how nearly the thigh lies against his belly (0..1)."""
    down = Vector((0, 0, -1))
    v = {s: math.degrees((S['pelvis'].to_3x3().transposed() @ S['th2.' + s].to_3x3() @ down).angle(down)) for s in 'LR'}
    return v, {s: min(1, max(0, (a - 115) / 20)) for s, a in v.items()}


def meet(m, x, skirt, shorts, worn, off):
    """Where the top goes in under the shorts, in the fold of a bent hip, the line they meet along is a
    smooth one: which of the two is outside is evened out along the cloth, which fills narrow gaps too.
    m, x: the top and its points; skirt: which of those can reach the shorts; shorts, worn: the shorts and
    theirs; off: the faces of the shorts that don't count (their edges, and the band that's always inside).
    Gives the top's points and, for each, 1 (outside) to -1 (inside)."""
    tree = BVHTree.FromPolygons([tuple(p) for p in worn], [tuple(t) for t in shorts.tri])
    N = shorts.smooth(shorts.normals(worn), 4)[shorts.tri].mean(1)
    N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
    j = np.nonzero(skirt)[0]
    x = x.copy()

    def over():
        at, _, f = nearest(tree, x[j])
        d, n = x[j] - at, N[f]
        h = np.copysign(np.linalg.norm(d, axis=1), (d * n).sum(1))
        way = (m.smooth(m.normals(x), 6)[j] * n).sum(1)
        return h, n, (way > 0.1) & ~off[f]  # (belly and thigh face each other in the fold)

    h, _, ok = over()
    side, count = np.ones(len(x)), np.zeros(len(x))
    side[j] = np.clip((h + 0.026) / 0.006, -1, 1)
    count[j] = ok
    if not (side[j][ok] < 0).any():
        return x, np.ones(len(x))
    side = m.smooth(side * count, SMOOTH) / np.maximum(m.smooth(count, SMOOTH), 1e-9)
    side[m.smooth(count, SMOOTH) < 1e-3] = 1
    # Either side of that line the top lies smoothly along the shorts, going through them at a low angle:
    # it doesn't drop into the fold from one point to the next.
    by_line = np.clip((1 - np.abs(side)) / 0.3, 0, 1)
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


class Wardrobe:
    """Both garments draped over the posed body, picture after picture."""

    def __init__(self, body, shirt, shorts, names, body_w, faces, R):
        ix = {n: i for i, n in enumerate(names)}
        col = lambda bones: body_w[:, [ix[b] for b in bones if b in ix]].sum(1)
        arm = lambda s, a=1: col([f'ua{i}.{s}' for i in range(a, 4)] + [f'fa{i}.{s}' for i in (1, 2, 3)] + [f'hand.{s}'] + [n for n in names if n[-2:] == '.' + s and n[:-3] in ('thumb', 'index', 'middle', 'ring', 'pinky')])
        leg = lambda s: col([f'th1.{s}', f'th2.{s}', f'sn.{s}', f'foot.{s}', f'toe.{s}'])
        f = lambda w, test: [q for q in faces if test(sum(w[i] for i in q) / len(q))]
        both = arm('L', 2) + arm('R', 2)
        self.parts = {'trunk': f(both, lambda v: v < 0.35)}
        # How much each face of his trunk, and of the shorts, goes with a thigh. Belly and thigh overlap
        # in a deep bend, and cloth pushed out of the thigh would end up on the outside of his leg: the
        # further he bends there, the less the top rests on the front and the inside of that thigh, which
        # just cover the hem. It still lies over the outside of the hip and the seat.
        mean = lambda w, fs: np.array([sum(w[i] for i in q) / len(q) for q in fs])

        def tucks(pts, fs):
            """1 for the faces on the front and the inside of his legs as he stands, 0 outside and behind."""
            m = Mesh(fs, len(pts))
            n = m.smooth(m.normals(pts), 12)
            n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
            t = m.smooth(1 - np.clip((np.maximum(n[:, 0] * np.sign(pts[:, 0]), n[:, 1]) - 0.30) / 0.4, 0, 1), 4)
            return mean(t, fs)

        self.swing = {'trunk': {s: np.clip(mean(leg(s), self.parts['trunk']), 0, 1) for s in 'LR'}}
        self.tucks = {'trunk': tucks(body, self.parts['trunk'])}
        for s in 'LR':
            self.parts['arm' + s] = f(arm(s), lambda v: v > 0.35)
            self.parts['leg' + s] = f(leg('R' if s == 'L' else 'L') + both, lambda v: v < 0.35)
        self.cloths = {}
        for ob, kind in ((shirt, 'shirt'), (shorts, 'shorts')):
            me = ob.data
            P, n = arr(me), len(me.vertices)
            get = lambda k: self._attr(me, k)
            slack = np.full(n, 1.0)
            if kind == 'shirt':
                a = get('arm')
                down = get('from_neck')
                slack = 1.008 + 0.009 * np.clip((down - 0.10) / 0.2, 0, 1)
                hump = lambda x, at, w: np.exp(-((x - at) / w) ** 2)
                side = np.clip((np.abs(P[:, 0]) - 0.07) / 0.06, 0, 1)
                # To spare at the waist, over the hips, and where a sleeve meets the side.
                # Less of it in front, where it would hang like a belly.
                front = np.clip((-P[:, 1] - 0.02) / 0.08, 0, 1) * np.clip(1.4 - np.abs(P[:, 0]) / 0.10, 0, 1)
                long = (0.040 * hump(get('from_hem'), 0.13, 0.07) + 0.025 * hump(get('from_hem'), 0.03, 0.05)) * (a < 0.3) * (1 - 0.8 * np.minimum(1, front)) + 0.045 * hump(down, 0.20, 0.07) * side
                masks = [('trunk', a <= 0.5), ('armL', (a > 0.5) & (P[:, 0] > 0)), ('armR', (a > 0.5) & (P[:, 0] < 0))]
                c = Cloth(polys(me), P, get('pin'), slack, long, bend=0.12, stiff=0.11)
            else:
                masks = [('legL', P[:, 0] >= 0), ('legR', P[:, 0] < 0)]
                c = Cloth(polys(me), P, get('pin'), 1.018, 0.02, bend=0.16)
            w = np.zeros((n, len(names)))
            for v in me.vertices:
                for g in v.groups:
                    w[v.index, ix[ob.vertex_groups[g.group].name]] = g.weight
            self.cloths[kind] = (c, P, w, masks)
        self.names = names
        self.turn = np.array(R.hip_mid)
        self.hips = {s: R.J['hip.' + s] for s in 'LR'}
        self.was = {}
        a = self._attr(shirt.data, 'arm')
        P = self.cloths['shirt'][1]
        # How much of a thigh's rise each point of the top goes up by: all of it at the hem in front,
        # none behind the hip joint, less the higher up the top.
        x, y = P[:, 0], P[:, 1]
        low, ahead = P[:, 2] - P[:, 2].min(), y - P[P[:, 2] < P[:, 2].min() + 0.05][:, 1].mean()
        amount = np.clip(1 - low / 0.42, 0, 1) ** 1.5 * np.clip((0.065 - ahead) / 0.125, 0, 1)
        amount = self.cloths['shirt'][0].m.smooth(amount, 12)
        half = np.clip(0.5 + x / 0.06, 0, 1)
        self.rise = {'L': amount * half, 'R': amount * (1 - half)}
        q = self.cloths['shorts'][1]
        self.at_leg = np.nonzero(self._attr(shorts.data, 'from_hem') < 0.03)[0]
        self.leg_half = {'L': q[:, 0] > 0, 'R': q[:, 0] < 0}
        self.top_at_rest = BVHTree.FromPolygons([tuple(p) for p in P], [tuple(t) for t in self.cloths['shirt'][0].m.tri])
        self.pit = self.cloths['shirt'][0].m.smooth(np.clip(1 - np.abs(a - 0.5) / 0.42, 0, 1) * np.clip((self._attr(shirt.data, 'from_neck') - 0.13) / 0.04, 0, 1), 4)
        self.shorts_faces = polys(shorts.data)
        rim = self.cloths['shorts'][0].m.rim
        # The waistband doesn't lift it: that goes under the top, however it's bunched (render.py's tuck()).
        w = self._attr(shorts.data, 'from_waist')
        self.band = np.array([min(w[v] for v in q) < 0.11 for q in self.shorts_faces])
        self.shorts_edge = np.array([any(rim[v] for v in q) for q in self.shorts_faces])
        # Over the hip joint, where the leg of the shorts turns about one spot and its folds meet.
        q = self.cloths['shorts'][1]
        out_ = np.abs(q[:, 0]) > 0.6 * np.abs(q[:, 0]).max()
        at = np.array([self.turn[1], self.turn[2]])
        self.hub = self.cloths['shorts'][0].m.smooth(out_ * np.exp(-(np.linalg.norm(q[:, 1:] - at, axis=1) / 0.055) ** 2), 4)
        w = self.cloths['shorts'][2]
        self.swing['shorts'] = {s: np.clip(mean(w[:, [ix[f'th1.{s}'], ix[f'th2.{s}']]].sum(1), self.shorts_faces), 0, 1) for s in 'LR'}
        # And what of each is well down a thigh. Up against his belly, the top goes in between the two before that.
        below = lambda pts, fs: {s: np.array([np.clip((self.hips[s].z - THIGH - pts[list(q), 2].mean()) / 0.02, 0, 1) * (pts[list(q), 0].mean() * (1 if s == 'L' else -1) > 0) for q in fs]) for s in 'LR'}
        self.down_leg = {'trunk': below(body, self.parts['trunk']), 'shorts': below(self.cloths['shorts'][1], self.shorts_faces)}
        self.tucks['shorts'] = tucks(self.cloths['shorts'][1], self.shorts_faces)
        # How much finish() eases each point: most in the armpits and over the hip joints, where the folds
        # meet, and along the hems, so that they run smoothly.
        self.ease = {'shirt': np.minimum(0.62, 0.12 + 0.5 * self.pit + 0.5 * (self._attr(shirt.data, 'from_hem') < 0.012)), 'shorts': 0.12 + 0.5 * self.hub}
        waist = arr(shorts.data)[:, 2].max()
        self.collar = np.clip(1.4 - self._attr(shirt.data, 'from_neck') / 0.035, 0, 1)
        # The top eases out to the shorts' waistband instead of stepping over it.
        self.over_waist = self.cloths['shirt'][0].gap + 0.007 * np.exp(-((self.cloths['shirt'][1][:, 2] - waist) / 0.04) ** 2) * (self._attr(shirt.data, 'arm') < 0.3)
        # Round the armpits and down the sides the top stretches when an arm goes up.
        q = self.cloths['shirt'][1]
        pit = np.array([0.19, 0.01, q[self._attr(shirt.data, 'arm') > 0.5][:, 2].min() + 0.01])
        self.give = GIVE * np.exp(-(np.linalg.norm((np.abs(q[:, :1]) * (1, 0, 0) + q * (0, 1, 1) - pit) / (1, 1.2, 1.3), axis=1) / 0.11) ** 2)
        self.low = (self.cloths['shirt'][1][:, 2] < waist + 0.01) & (self._attr(shirt.data, 'arm') < 0.3)
        self.skirt = (self._attr(shirt.data, 'from_hem') < 0.32) & (self._attr(shirt.data, 'arm') < 0.3)
        # His arms past the sleeves, which can press into his chest as they come across it.
        mid = {s: np.array([body[list(q)].mean(0) for q in self.parts['arm' + s]]) for s in 'LR'}
        in_sleeve = {s: np.array([self.top_at_rest.find_nearest(tuple(p), 0.03)[0] is not None for p in v]) for s, v in mid.items()}
        self.bare = [q for s in 'LR' for q, k in zip(self.parts['arm' + s], in_sleeve[s]) if not k]
        self.chest = self._attr(shirt.data, 'arm') < 0.5
        # The hem of a sleeve stays a ring round his arm, its underside too: pulled down by the side of
        # the top it would end up inside the fold of the armpit, with the bare arm coming out under it.
        c = self.cloths['shirt'][0]
        k = np.clip(1.3 - self._attr(shirt.data, 'from_hem') / 0.03, 0, 1) * (a > 0.5)
        k = np.clip(1.5 * c.m.smooth(k, 6), 0, 1)
        self.cuffs = c.m.rim & (a > 0.5)
        self.at_hem = {s: np.nonzero((a > 0.5) & (self._attr(shirt.data, 'from_hem') < 0.03) & (P[:, 0] * sg > 0))[0] for s, sg in (('L', 1), ('R', -1))}
        c.goal = np.maximum(c.goal, RING * k)

    @staticmethod
    def _attr(me, k):
        a = np.empty(len(me.vertices))
        me.attributes[k].data.foreach_get('value', a)
        return a

    def skinned(self, kind, S):
        c, P, w, _ = self.cloths[kind]
        H = np.c_[P, np.ones(len(P))]
        out = np.zeros_like(P)
        for i, n in enumerate(self.names):
            k = w[:, i]
            j = np.nonzero(k)[0]
            if len(j):
                out[j] += k[j, None] * (H[j] @ np.array(S[n])[:3].T)
        return out

    def ride_up(self, crease):
        """How a top with its hem below the hips sits as the thighs come up: the front and the sides of
        it ride up to the crease of the hip, gathering at the waist, and the back stays where it is.
        crease: how far up its crease is on each side (m). Gives each point's place along the top's own surface: (three points, shares)."""
        P = self.cloths['shirt'][1]
        up = sum(self.rise[s] * v for s, v in crease.items())
        if not np.any(up > 1e-4):
            return None
        tri = self.cloths['shirt'][0].m.tri
        L, _, f = nearest(self.top_at_rest, P + np.c_[np.zeros((len(P), 2)), up])
        a, b, c = (P[tri[f, k]] for k in range(3))
        u, v, w = b - a, c - a, L - a
        uu, uv, vv, wu, wv = (np.einsum('ij,ij->i', *q) for q in ((u, u), (u, v), (v, v), (w, u), (w, v)))
        den = np.maximum(uu * vv - uv * uv, 1e-18)
        s, t = (vv * wu - uv * wv) / den, (uu * wv - uv * wu) / den
        return tri[f], np.c_[1 - s - t, s, t]

    def into_crease(self, x, worn, skin, shut):
        """In a deep bend the top goes from lying over his hip into the fold of it, between belly and thigh.
        It lies over whatever is only just above it, the shorts bunched there too, and where it does go in
        it crosses them along a clean line, not in and out from one point of the cloth to the next."""
        m = self.cloths['shirt'][0].m
        j = np.nonzero(self.skirt)[0]
        over = [(BVHTree.FromPolygons([tuple(p) for p in worn], self.shorts_faces), self.shorts_edge, 'shorts'), (skin, None, 'trunk')]
        for _ in range(3):
            h, N = np.full(len(j), 1.0), np.zeros((len(j), 3))
            k = np.ones(len(j))
            for tree, edge, what in over:
                at, n, f = nearest(tree, x[j])
                d = x[j] - at
                up = (d * n).sum(1)
                # (Past the shorts' own edge the nearest of them is off to one side.)
                b = (up < h) & (np.linalg.norm(d, axis=1) < 2 * LIFT)
                if edge is not None:
                    b &= (~edge[f] | (np.linalg.norm(d - up[:, None] * n, axis=1) < 0.004)) & ~self.band[f]
                h[b], N[b] = up[b], n[b]
                k[b] = 1 - sum(self.down_leg[what][s][f[b]] * shut[s] for s in 'LR')
            # (Only out of what faces the way it does: belly and thigh face each other in the fold.)
            way = m.smooth(m.normals(x), 6)[j]
            same = np.clip(((way * N).sum(1) + 0.1) / 0.3, 0, 1)
            lift = np.zeros_like(x)
            lift[j] = (k * same * np.clip((h + LIFT + 0.006) / 0.012, 0, 1) * np.maximum(0, 0.005 - h))[:, None] * N
            x = x + m.smooth(lift, 3)
        deep = np.zeros(len(x))
        deep[j] = (h < -LIFT) & (h > -2 * LIFT)
        k = np.clip(2.5 * m.smooth(deep, 8), 0, 1)[:, None]
        for _ in range(40):
            x = x + 0.5 * k * (m.mean(x) - x)
        # What went in under a leg of the shorts stays in there: it lies on his thigh, and doesn't come out with it.
        at, n, _ = nearest(over[0][0], x[j])
        under = np.clip(-((x[j] - at) * n).sum(1) / 0.004, 0, 1) * (np.linalg.norm(x[j] - at, axis=1) < 0.05)
        at, n, f = nearest(skin, x[j])
        d = x[j] - at
        k = under * sum(self.down_leg['trunk'][s][f] * shut[s] for s in 'LR') * (np.linalg.norm(d, axis=1) < 0.05)
        x[j] -= (k * np.maximum(0, (d * n).sum(1) + 0.008))[:, None] * n
        return x

    def under_arms(self, x, arms):
        """An arm drawn across his chest presses into it, and the top with it: where the top would lie over
        the outside of the bare arm, it goes under it."""
        m = self.cloths['shirt'][0].m
        j = np.nonzero(self.chest)[0]
        near = np.array([arms.find_nearest(tuple(p), 2 * LIFT)[0] is not None for p in x[j]])
        j, hit = j[near], np.zeros(len(x))
        for go in range(5):
            if go == 3:  # (its folds there eased, and under the arm again)
                k = np.clip(2.5 * m.smooth(hit, 8), 0, 1)[:, None]
                for _ in range(15):
                    x = x + 0.5 * k * (m.mean(x) - x)
            if not len(j):
                break
            at, n, _ = nearest(arms, x[j])
            d = x[j] - at
            up = (d * n).sum(1)
            way = (m.smooth(m.normals(x), 4)[j] * n).sum(1)
            # (Each part of this comes and goes over a few pictures, as the arm does.)
            over = np.clip((way - 0.05) / 0.3, 0, 1) * np.clip((LIFT - up) / 0.012, 0, 1) * np.clip(1.5 - np.linalg.norm(d - up[:, None] * n, axis=1) / 0.004, 0, 1)
            sink = np.zeros_like(x)
            sink[j] = (over * np.maximum(0, up + 0.007))[:, None] * n
            hit[j] = np.maximum(hit[j], np.clip(np.linalg.norm(sink[j], axis=1) / 0.01, 0, 1))
            x = x - np.where(np.abs(sink).max(1, keepdims=True) > 0, sink, m.smooth(sink, 3))
        return x

    def drape(self, S, body_points, rounds=45, first=220, floor=None):
        """The garments over this picture's body: {'shirt': points, 'shorts': points}."""
        if floor is not None:  # lying down, he's pressed flat where he touches the mat, and so is what he wears
            body_points = np.c_[body_points[:, :2], np.maximum(body_points[:, 2], floor + 0.003)]
        tree = {k: BVHTree.FromPolygons([tuple(p) for p in body_points], f) for k, f in self.parts.items()}
        out = {}
        bent, shut = bends(S)
        # The crease of the hip climbs as the thigh does: the thigh is about 9 cm thick there.
        crease = {s: 0.25 * math.tanh(max(0, 0.088 * math.tan(math.radians(min(v, 150)) / 2) - 0.02) / 0.25) for s, v in bent.items()}
        bent = {s: min(1, max(0, (v - 35) / 40)) for s, v in bent.items()}
        turned = {k: np.minimum(1, sum(w[s] * bent[s] for s in 'LR')) for k, w in self.swing.items()}
        count = {k: ((1 - t * self.tucks[k]) * (1 - sum(self.down_leg[k][s] * shut[s] for s in 'LR')), t) for k, t in turned.items()}
        # The shorts first; the top then hangs over them as well as over the body.
        for kind in ('shorts', 'shirt'):
            c, P, w, masks = self.cloths[kind]
            sk = self.skinned(kind, S)
            over, gap = [], c.gap
            slid = self.ride_up(crease) if kind == 'shirt' else None
            if kind == 'shirt':
                at = lambda X: X if slid is None else np.einsum('ij,ijk->ik', slid[1], X[slid[0]])
                sk = at(sk)
                c.recut(at(P), sk, self.give)
            if kind == 'shirt':
                worn = out['shorts']
                tree['shorts'] = Rimless(worn, self.shorts_faces, self.cloths['shorts'][0].m.rim)
                over = [(tree['shorts'], self.low, 0.0065, count['shorts'])]
                gap = self.over_waist
            start, n = None, first
            if kind in self.was:
                x0, sk0 = self.was[kind]
                start, n = x0 + (sk - sk0), rounds
            x = c.settle(sk, [(tree[k], m, gap, count['trunk'] if (kind, k) == ('shirt', 'trunk') else None) for k, m in masks] + over, rounds=n, start=start, floor=floor)
            self.was[kind] = (x, sk)
            # The cloth bunched in the armpits is eased most, so its folds don't cut into each other.
            x = c.finish(x, self.ease[kind], 8 if kind == 'shirt' else 14)
            if kind == 'shirt':  # a collar is ribbed: it keeps to his neck when he looks down
                j = np.nonzero(self.collar > 0)[0]
                L, N, _ = nearest(tree['trunk'], x[j])
                pull = np.zeros_like(x)
                pull[j] = L + N * 0.004 - x[j]
                x = x + c.m.smooth(pull * self.collar[:, None], 2)
                if max(bent.values()) > 0:
                    x = self.into_crease(x, worn, tree['trunk'], shut)
                x = self.under_arms(x, BVHTree.FromPolygons([tuple(p) for p in body_points], self.bare))
                for _ in range(3):  # the sleeves' hems run smoothly, however they're pulled
                    x = np.where(self.cuffs[:, None], (x + c.m.mean(x)) / 2, x)
                # (And over the arm, for as far as they go: it isn't round.)
                way = c.m.smooth(c.m.normals(x), 2)
                for s, j in self.at_hem.items():
                    at, n, _ = nearest(tree['arm' + s], x[j])
                    up = ((x[j] - at) * n).sum(1)
                    x[j] += (((way[j] * n).sum(1) > 0) * np.clip(0.004 - up, 0, 0.012))[:, None] * n
            else:  # (the legs' hems over the thighs, which aren't round when they're bent)
                way, j = c.m.smooth(c.m.normals(x), 2), self.at_leg
                for s in 'LR':
                    at, n, _ = nearest(tree['leg' + s], x[j])
                    up = ((x[j] - at) * n).sum(1)
                    near = np.linalg.norm(x[j] - at, axis=1) < 0.013
                    x[j] += (near * ((way[j] * n).sum(1) > 0) * np.clip(0.003 - up, 0, 0.012) * self.leg_half[s][j])[:, None] * n
            out[kind] = x
        return out
