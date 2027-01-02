"""Finds where his clothes would look wrong in a move's pictures, with nothing rendered: skin that shows
where there should be cloth, and a top that's spiked, stands off his neck or is folded through itself.

  python clothes.py <figure.blend> <entries dir> [name …] [--frames=<dir of renders>] [--poses=4]
                    [--every] [--all] [--json=<out.json>]

It sets up each picture just as render.py does (the same body, drape and camera) and looks at it from the
clip's own camera, so what it counts is what the picture's skin mask will hold. Where a move's clothes are
already worked out (<frames>/<name>/drape.npz), or with --every, which works them out, it looks at every
picture as the clip will have it; otherwise at a few poses across the rep, which finds what's wrong with a
pose but not every picture of it. Run it before a move's pictures are rendered: the clothes cost a tenth of
them. It looks for

  skin     more than SKIN pixels (of the clip's 960 by 720) of skin that belongs under the top or the shorts
           and isn't seen past an edge of them or in through one, or pressed into the mat. (A leg of the
           shorts rides up as the hip bends, as real ones do: bare thigh right past its hem, up to SLID, is
           the hem being a little higher, not a hole. Nobody can tell it in the picture. It's counted by
           itself, as hem, and isn't held against the move. Only where it goes on from the rest of his leg,
           though: a patch with cloth all round it is a hole.)
  hole     more than HOLE pixels where skin should show and isn't drawn (character.hide_covered), which is
           black: in through a leg of the shorts that stands off a bent thigh
  gray     more than GRAY pixels of the shorts showing through the top, in a gap with the top all round it
           (what's seen of it in through a leg of the shorts doesn't count as round it)
  corner   the top's outline turning a corner sharper than CORNER degrees within a couple of centimetres,
           away from its edges: something under it pushes one fold out
  collar   the back of the collar standing more than COLLAR mm off the neck, a dark gap behind it
  spike    a hem that comes to a point sharper than SPIKE degrees over 2.5 cm
  folded   more than FOLDED points of cloth turned inside out, after render.py's iron()
           (the last two only where the top is outside: what of it is folded in under the shorts isn't seen)

How far the cloth is stretched is in the numbers too (torn, hidden, loose, sleeve), to read beside these: a
knit top does stretch round an arm that goes up, and it's a fault only where something shows through it.
"""
import glob
import json
import math
import os
import sys
import tempfile

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from scipy.ndimage import binary_closing, binary_dilation, convolve, label

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import character  # noqa: E402
import garments  # noqa: E402
import render  # noqa: E402

SKIN = 24  # pixels of the clip
GRAY = 60  # pixels
HOLE = 12  # pixels
CORNER = 145  # degrees: a straight outline is 180
COLLAR, SPIKE, FOLDED = 13, 30, 15
W, H, STEP = 960, 720, 2  # the clip's picture, and how many of its pixels apart the looks at it are
EDGE = 0.006  # skin this close to an edge of the cloth may show at it (m)
SLID = 0.03  # bare thigh within this of the hem of a leg of the shorts is just past it (m)
THROUGH = 0.04  # shorts this near in front of the top have come through it; a thigh is further (m)


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def openings(m):
    """A garment's edges, each a loop of points in order."""
    nxt = {}
    for a, b in zip(m.ra, m.rb):
        nxt.setdefault(int(a), []).append(int(b))
    left, loops = set(nxt), []
    while left:
        at = min(left)
        left.discard(at)
        loop = [at]
        while True:
            on = [b for b in nxt[at] if b in left]
            if not on:
                break
            at = on[0]
            left.discard(at)
            loop.append(at)
        if len(loop) > 20:
            loops.append(np.array(loop))
    return loops


class Top:
    """What the top is like at rest, to measure it against."""

    def __init__(self):
        me = bpy.data.objects['shirt'].data
        self.rest = character.verts(me)
        m = self.m = garments.Mesh(garments.polys(me), len(self.rest))
        self.E = m.edges
        self.L = np.maximum(np.linalg.norm(self.rest[self.E[:, 0]] - self.rest[self.E[:, 1]], axis=1), 0.003)
        # The sleeves, and the sides down to a hand's breadth below the armpits.
        arm, z = character.read(me, 'arm'), self.rest[:, 2]
        near = (arm >= 0.25) | (z > z[arm > 0.5].min() - 0.09)
        self.sleeves = near[self.E].any(1)
        neck = m.rim & (character.read(me, 'from_neck') < 0.012)
        self.neck = np.nonzero(neck)[0]
        self.back = self.rest[self.neck][:, 1] > self.rest[self.neck][:, 1].mean()
        # The bottom hem and the two sleeves' (the neck's edge is the one within reach of from_neck).
        self.hems = [lp for lp in openings(m) if not np.isin(lp, self.neck).all()]

    def measure(self, X, bvh, side=None):
        """X: the top's points, ironed; bvh: his whole skin under it; side: below 0 for what of it is
        folded in under the shorts, so that nobody sees it (render.meet())."""
        seen = np.ones(len(X), bool) if side is None else side > -0.3
        L = np.linalg.norm(X[self.E[:, 0]] - X[self.E[:, 1]], axis=1)
        # Only the part of a long stitch that's outside him shows: in the crease of a deep bend the cloth
        # folds in between belly and thigh.
        whole = L.max()
        for k in np.nonzero(L > 0.022)[0]:
            a, b = X[self.E[k]]
            hits = [(p, *bvh.find_nearest(Vector(p))[:2]) for p in a + (b - a) * np.linspace(0, 1, 9)[:, None]]
            L[k] *= np.mean([(Vector(p) - at).dot(n) > -0.003 for p, at, n in hits])
        # (To the nearest skin: with his neck bent, straight in across the collar runs along it instead.)
        gap = [bvh.find_nearest(Vector(p))[3] for p in X[self.neck][self.back]]
        sharp = 180.0
        for hem in self.hems:
            P = X[hem]
            arc = np.r_[0, np.cumsum(np.linalg.norm(np.roll(P, -1, 0) - P, axis=1))]
            at = lambda s: np.stack([np.interp(s % arc[-1], arc, np.r_[P[:, k], P[:1, k]]) for k in range(3)], 1)
            a, b = unit(at(arc[:-1] - 0.025) - P), unit(at(arc[:-1] + 0.025) - P)
            turn = np.degrees(np.arccos(np.clip((a * b).sum(1), -1, 1)))[seen[hem]]
            sharp = min(sharp, float(turn.min()) if len(turn) else 180.0)
        loose = L / self.L > 1.8
        N = unit(self.m.normals(X))
        over = 1 - (N * unit(self.m.smooth(N, 10))).sum(1)
        over[self.m.rim] = 0
        return {
            'torn': float(L.max() * 1000), 'hidden': float(whole * 1000), 'loose': int((loose & ~self.sleeves).sum()), 'sleeve': int((loose & self.sleeves).sum()),
            'collar': float(np.percentile(gap, 90) * 1000),
            'spike': sharp, 'folded': int((over[seen] > 1).sum()),
        }


def triangles(me):
    me.calc_loop_triangles()
    t = np.empty(len(me.loop_triangles) * 3, int)
    me.loop_triangles.foreach_get('vertices', t)
    return t.reshape(-1, 3)


class Look:
    """What the clip's camera sees of the skin his clothes cover."""

    def __init__(self, st):
        self.st = st
        az, el = render.default_view(st.d)
        target, dist = st.fit(az, el, W / H)
        a, e = math.radians(az), math.radians(el)
        back = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))
        right = Vector((math.cos(a), math.sin(a), 0))
        self.eye = np.array(Vector(target) + back * dist)
        self.axes = np.array([right, back.cross(right), back])
        self.wide = 18 / render.LENS
        # Each garment: its triangles, and the points round each of its openings, with those next to them.
        self.worn = []
        e = character.read(st.shirt.data, 'from_hem')
        self.hem = np.minimum(e, character.read(st.shirt.data, 'from_neck'))[garments.Mesh(garments.polys(st.shirt.data), len(e)).tri].min(1)
        self.leg_edge = character.read(st.shorts.data, 'from_hem') < EDGE
        self.leg = character.read(st.shorts.data, 'from_hem')[garments.Mesh(garments.polys(st.shorts.data), len(st.shorts.data.vertices)).tri].min(1)
        for ob in (st.shirt, st.shorts):
            rest = character.verts(ob.data)
            m = garments.Mesh(garments.polys(ob.data), len(rest))
            loops = []
            for lp in openings(m):
                at = np.zeros(len(rest))
                at[lp] = 1
                by = m.smooth(at, 10) > 0.01
                by[lp] = False
                loops.append((lp, np.nonzero(by)[0]))
            self.worn.append((ob, m.tri, loops))
        # How far inside an edge of each his skin is as he stands: 0 where nothing covers it.
        raw = character.read(st.body.data, 'raw', True) * render.posing.SIZE * render.CM
        for k, (ob, tri, _) in enumerate(self.worn):
            edge = np.minimum(character.read(ob.data, 'from_hem'), character.read(ob.data, 'from_waist' if k else 'from_neck'))
            bvh = BVHTree.FromPolygons(character.verts(ob.data).tolist(), tri.tolist())
            inside = np.zeros(len(raw))
            for v, p in enumerate(raw):
                at, n, f, _ = bvh.find_nearest(Vector(p), 0.05)
                if at is not None and (Vector(p) - at).dot(n) < 0.002:
                    inside[v] = max(0, edge[tri[f]].min())
            if k == 0:  # and the bare skin by the armpits, which an arm overhead folds in under the sleeve
                for _, skin, *_ in st.pits.values():
                    inside[skin] = np.maximum(inside[skin], 2 * EDGE)
            character.attribute(st.body.data, f'under{k}', inside)

    def shown(self):
        """The garments as they're drawn now: what of the top is folded in under the shorts isn't."""
        (ob, t, loops), shorts = self.worn
        gone = getattr(self.st, 'gone', None)
        self.drawn = np.arange(len(t)) if gone is None else np.nonzero(~gone[t].any(1))[0]
        return (ob, t[self.drawn], loops), shorts

    def rays(self, px, py):
        d = -self.axes[2] + self.axes[0] * (px[:, None] * 2 / W - 1) * self.wide + self.axes[1] * (1 - py[:, None] * 2 / H) * self.wide * H / W
        return unit(d)

    def around(self, X):
        """The pixels round some points."""
        q = (X - self.eye) @ self.axes.T
        x, y = q[:, 0] / -q[:, 2] / self.wide, q[:, 1] / -q[:, 2] / self.wide * W / H
        x0, x1 = (np.clip([x.min(), x.max()], -1, 1) * 0.5 + 0.5) * W
        y0, y1 = (0.5 - np.clip([y.max(), y.min()], -1, 1) * 0.5) * H
        return np.arange(x0 // STEP, x1 // STEP + 1) * STEP + STEP / 2, np.arange(y0 // STEP, y1 // STEP + 1) * STEP + STEP / 2

    def see(self, save=None):
        """Of the picture that's set up in the stage now, in pixels of the clip: the biggest patch of skin
        that shows where there should be cloth, of the shorts showing through the top, and of the inside
        of the cloth; and the sharpest corner of the top's outline (degrees)."""
        st = self.st
        mods = [st.body.modifiers['tuck'], st.body.modifiers['covered']]
        mods[0].show_viewport = True
        bpy.context.view_layer.update()
        ev = st.body.evaluated_get(bpy.context.evaluated_depsgraph_get())
        me = ev.to_mesh()
        # (Cut into the same triangles as what's drawn of him: a bent quad has two surfaces to choose from.)
        whole = BVHTree.FromPolygons(character.verts(me).tolist(), triangles(me).tolist())
        ev.to_mesh_clear()
        mods[1].show_viewport = True
        bpy.context.view_layer.update()
        ev = st.body.evaluated_get(bpy.context.evaluated_depsgraph_get())
        me = ev.to_mesh()
        tri = triangles(me)
        body = BVHTree.FromPolygons(character.verts(me).tolist(), tri.tolist())
        under = [character.read(me, f'under{k}')[tri].min(1) for k in (0, 1)]
        ev.to_mesh_clear()
        for m in mods:
            m.show_viewport = False
        cloth, fans, outs = [], [], []
        for ob, t, loops in self.shown():
            X = character.verts(ob.data)
            cloth.append(BVHTree.FromPolygons(X.tolist(), t.tolist()))
            P, F, out, legs = [], [], [], []
            for lp, by in loops:
                ring = X[lp]
                mid = ring.mean(0)
                n = np.linalg.svd(ring - mid)[2][2]
                n = n * (np.sign(n @ (mid - X[by].mean(0))) or 1)  # away from the cloth next to the edge
                out.append((Vector(mid), Vector(n), np.linalg.norm(ring - mid, axis=1).max() + 0.14))
                b = len(P)
                P += [*ring.tolist(), mid.tolist()]
                F += [(b + i, b + (i + 1) % len(lp), b + len(lp)) for i in range(len(lp))]
                legs += [ob is st.shorts and self.leg_edge[lp[0]]] * len(lp)
            fans.append(BVHTree.FromPolygons(P, F))
            outs.append(out)
        xs, ys = self.around(np.concatenate([character.verts(ob.data) for ob, *_ in self.worn]))
        gx, gy = np.meshgrid(xs, ys)
        o = Vector(self.eye)
        bare, gray, lining, hem, hole = (np.zeros(gx.size, bool) for _ in range(5))
        leg = BVHTree.FromPolygons(P, [f for f, q in zip(F, legs) if q])  # (the shorts come last)
        kind, edge, worn, outer = np.zeros(gx.size, int), np.zeros(gx.size), np.zeros(gx.size, bool), np.zeros(gx.size, bool)
        for i, d in enumerate(self.rays(gx.ravel(), gy.ravel()).tolist()):
            d = Vector(d)
            at, _, f, far = body.ray_cast(o, d)
            hits = [c.ray_cast(o, d) for c in cloth]
            first = min((h[3] for h in hits if h[0] is not None), default=1e9)
            # Skin under the shorts that isn't drawn (character.hide_covered), with nothing in front of it: a
            # black patch. (Up a sleeve it's dark anyway.)
            in_w, _, _, far_w = whole.ray_cast(o, d)
            if in_w is not None and far_w < min(first, far if at is not None else 1e9) - 0.002 and cloth[1].find_nearest(in_w)[3] < min(0.06, cloth[0].find_nearest(in_w)[3]):
                hole[i] = min(((h[3], h[1].dot(d) > 0) for h in hits if h[0] is not None), default=(0, True))[1]
            if at is not None and far < first:
                kind[i] = 1
                if st.lying and at.z < 0.002:  # (pressed into the mat)
                    continue
                worn[i] = under[1][f] > EDGE
                for k in (0, 1):
                    if under[k][f] > EDGE and not any((at - mid).dot(n) > -EDGE and (at - mid).length < r for mid, n, r in outs[k]):
                        through = fans[k].ray_cast(o, d, far)[0] or leg.ray_cast(o, d, far)[0]
                        if through is None:
                            _, _, g, off = cloth[1].find_nearest(at)
                            hem[i] |= off < SLID and self.leg[g] < EDGE
                        bare[i] |= through is None
            elif first < 1e9:
                top, k = hits[0], 0 if hits[0][0] is not None and hits[0][3] == first else 1
                # (What's seen of the top in through a leg of the shorts isn't the top round a gap in it.)
                kind[i] = 4 if k == 0 and leg.ray_cast(o, d, first)[0] is not None else 2 + k
                outer[i] = hits[k][1].dot(d) < 0
                lining[i] = hits[k][1].dot(d) > 0 and fans[k].ray_cast(o, d, first)[0] is None
                if top[0] is not None:
                    edge[i] = self.hem[self.drawn[top[2]]]
                # Shorts with the outside of the top just behind them, well in from its edge.
                gray[i] = k == 1 and top[0] is not None and top[3] - first < THROUGH and top[1].dot(d) < 0 and edge[i] > 0.025
        # Past the hem is where it goes on from the rest of his leg. A patch of its own is a hole.
        n, _ = label((kind == 1).reshape(gx.shape), np.ones((3, 3)))
        n = n.ravel()
        # (And so is a patch of what the shorts cover with the outside of cloth all round it, whatever opening
        # is behind it.)
        grid = lambda a: a.reshape(gx.shape)
        for q in np.nonzero(np.bincount(n, worn) > 0.9 * np.maximum(np.bincount(n), 1))[0]:
            if q:
                round_ = binary_dilation(grid(n == q), np.ones((3, 3))) & ~grid(n == q)
                if grid(outer)[round_].mean() > 0.9:
                    bare |= n == q
        hem &= bare & (np.bincount(n, ~bare)[n] * STEP * STEP > 4 * SKIN)
        bare &= ~hem
        kind, edge = (np.pad(a.reshape(gx.shape), 8) for a in (kind, edge))
        y, x = np.mgrid[-7:8, -7:8]
        # (In a slit or a notch of the top: a thigh that comes up against it is in front of it too.)
        gray = gray.reshape(gx.shape) & binary_closing(kind == 2, x * x + y * y <= 49)[8:-8, 8:-8]
        out = []
        for m in (bare, gray, lining, hem, hole):
            n, c = label(m.reshape(gx.shape), np.ones((3, 3)))
            out.append(int(np.bincount(n.ravel())[1:].max()) * STEP * STEP if c else 0)
        # How much of a circle round a point of the outline he fills says how sharp it is there: half where
        # it's straight. (Where the top itself meets the background, away from its edges.)
        y, x = np.mgrid[-6:7, -6:7]
        disc = (x * x + y * y <= 36).astype(float)
        full, none = convolve((kind > 0).astype(float), disc) / disc.sum(), convolve((kind == 0).astype(float), np.ones((3, 3)))
        rim = (kind == 2) & (none > 0) & (edge > 0.03) & (convolve((kind == 1).astype(float), disc) == 0)
        corner = float(360 * full[rim].min()) if rim.any() else 180.0
        if save:
            sharp = (rim & (360 * full < CORNER + 15))[8:-8, 8:-8]
            np.savez(save, bare=bare.reshape(gx.shape), gray=gray.reshape(gx.shape), lining=lining.reshape(gx.shape), hole=hole.reshape(gx.shape), sharp=sharp, x=xs, y=ys)
        return dict(zip(('skin', 'gray', 'lining', 'hem', 'hole', 'corner'), [*out, corner]))


# hidden: the longest stitch, seen or not; lining: the biggest patch of the inside of the cloth that shows;
# hem: of bare thigh right past the hem of the shorts, which isn't held against them (SLID).
MEASURES = ('skin', 'hem', 'hole', 'gray', 'corner', 'lining', 'torn', 'hidden', 'loose', 'sleeve', 'collar', 'spike', 'folded')


def table(got):
    """The numbers behind the verdicts, a line a move, so that another limit can be tried on them."""
    return ''.join(f"{n},{','.join(f'{r[k]:.0f}' for k in MEASURES)}\n" for n, r in got.items())


def faults(r):
    out = []
    if r['skin'] > SKIN:
        out.append(f"skin through the cloth ({r['skin']:.0f} pixels, picture {r['at']['skin']})")
    if r['hole'] > HOLE:
        out.append(f"a hole where skin isn't drawn ({r['hole']:.0f} pixels, picture {r['at']['hole']})")
    if r['gray'] > GRAY:
        out.append(f"shorts through the top ({r['gray']:.0f} pixels, picture {r['at']['gray']})")
    if r['corner'] < CORNER:
        out.append(f"a corner in the top's outline ({r['corner']:.0f} deg, picture {r['at']['corner']})")
    if r['collar'] > COLLAR:
        out.append(f"collar ({r['collar']:.0f} mm)")
    if r['spike'] < SPIKE:
        out.append(f"spike ({r['spike']:.0f} deg)")
    if r['folded'] > FOLDED:
        out.append(f"folded ({r['folded']})")
    return out


def skin_faces(st):
    """The faces of all his skin, hidden or not."""
    ev = st.body.evaluated_get(bpy.context.evaluated_depsgraph_get())
    F = [tuple(p.vertices) for p in ev.to_mesh().polygons]
    ev.to_mesh_clear()
    return F


def rows(blend, src, names, frames=None, poses=4, every=False):
    """Each move's worst picture for everything faults() looks at, and which pictures it finds fault with."""
    for name in names:
        d = json.load(open(os.path.join(src, name + '.json')))
        st = render.Stage(blend, d)
        top, look = Top(), Look(st)
        order, ring = render.drape_order(d)
        if frames and os.path.exists(os.path.join(frames, name, 'drape.npz')):
            render.drape_all(st, os.path.join(frames, name))
            picks = range(len(d['unique']))
        elif every:
            with tempfile.TemporaryDirectory() as tmp:
                render.drape_all(st, tmp)
            picks = range(len(d['unique']))
        else:
            picks = list(dict.fromkeys(order[int(j * (len(order) - 1) / max(poses - 1 + ring, 1))] for j in range(poses)))
        worst, at, bad_at = {}, {}, []
        for i in picks:
            st.pose(i)
            bpy.context.view_layer.update()
            P, _, _ = st.body_now()
            r = top.measure(character.verts(st.shirt.data), BVHTree.FromPolygons(P.tolist(), skin_faces(st)), st.cloth[i].get('side'))
            r.update(look.see())
            if faults({**r, 'at': dict.fromkeys(r, i)}):
                bad_at.append(i)
            for key, v in r.items():
                bad = -v if key in ('spike', 'corner') else v
                if key not in worst or bad > worst[key]:
                    worst[key], at[key] = bad, i
        worst['spike'], worst['corner'] = -worst['spike'], -worst['corner']
        yield name, {**worst, 'at': at, 'pictures': len(picks), 'failing': bad_at}


def main(argv):
    pos = [a for a in argv if not a.startswith('--')]
    opt = dict(a[2:].split('=', 1) if '=' in a else (a[2:], '1') for a in argv if a.startswith('--'))
    names = pos[2:] or [os.path.basename(f)[:-5] for f in sorted(glob.glob(os.path.join(pos[1], '*.json')))]
    got = {}
    for name, r in rows(pos[0], pos[1], names, opt.get('frames'), int(opt.get('poses', 4)), 'every' in opt):
        got[name] = r
        bad = faults(r)
        if bad or 'all' in opt:
            often = f" ({len(r['failing'])} of {r['pictures']} pictures)" if bad else ''
            print(f"{name:<24}{'; '.join(bad) or 'fine'}{often}", *([{k: round(r[k]) for k in MEASURES}] if 'all' in opt else []), flush=True)
        if 'json' in opt:
            json.dump(got, open(opt['json'], 'w'), indent=1)
    bad = sum(bool(faults(r)) for r in got.values())
    print(f'{bad} of {len(got)} moves need their top looked at')
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]))
