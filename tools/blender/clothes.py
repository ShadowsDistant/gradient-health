"""Finds where the top would look wrong: torn, spiked, standing off his neck or folded through itself,
for any number of moves, with nothing rendered.

  python clothes.py <figure.blend> <entries dir> [name …] [--frames=<dir of renders>] [--poses=4]
                    [--all] [--json=<out.json>]

Where a move's clothes are already worked out (<frames>/<name>/drape.npz) it measures every picture of
them; otherwise it settles the top over a few poses across the rep (about 20 seconds a move), which
finds what's wrong with a pose but not every picture of it. Run it before a move's pictures are
rendered: the clothes cost a tenth of them. It looks for

  torn     a stitch that shows pulled past TORN mm, or over 1.8 times its length: LOOSE of them on the belly and
           the back, or SLEEVE of them round the sleeves and armpits, where a knit top does stretch
           when the arms go up. They're counted apart so a stretched sleeve can't hide a torn belly.
  collar   the back of the collar standing more than COLLAR mm off the neck, a dark gap behind it
  spike    a hem that comes to a point sharper than SPIKE degrees over 2.5 cm
  folded   more than FOLDED points of cloth turned inside out, after render.py's iron()
"""
import glob
import json
import os
import sys

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import character  # noqa: E402
import garments  # noqa: E402
import render  # noqa: E402
from visible import Figure  # noqa: E402
from continuity import Entry  # noqa: E402

TORN, LOOSE, SLEEVE, COLLAR, SPIKE, FOLDED = 45, 150, 1500, 13, 30, 15


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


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
        # Each edge of the cloth as a loop of points in order: the hem is the lowest at rest.
        nxt = {}
        for a, b in zip(m.ra, m.rb):
            nxt.setdefault(int(a), []).append(int(b))
        left, loops = set(nxt), []
        while left:
            at = left.pop()
            loop = [at]
            while True:
                on = [b for b in nxt[at] if b in left]
                if not on:
                    break
                at = on[0]
                left.discard(at)
                loop.append(at)
            loops.append(np.array(loop))
        # The bottom hem and the two sleeves' (the neck's edge is the one within reach of from_neck).
        self.hems = [lp for lp in loops if len(lp) > 20 and not np.isin(lp, self.neck).all()]

    def measure(self, X, body, faces):
        X = render.iron(self.m, X)
        L = np.linalg.norm(X[self.E[:, 0]] - X[self.E[:, 1]], axis=1)
        bvh = BVHTree.FromPolygons([tuple(p) for p in body], faces)
        # Only the part of a long stitch that's outside him shows: in the crease of a deep bend the cloth
        # folds in between belly and thigh.
        whole = L.max()
        for k in np.nonzero(L * 1000 > TORN / 2)[0]:
            a, b = X[self.E[k]]
            hits = [(p, *bvh.find_nearest(Vector(p))[:2]) for p in a + (b - a) * np.linspace(0, 1, 9)[:, None]]
            L[k] *= np.mean([(Vector(p) - at).dot(n) > -0.003 for p, at, n in hits])
        c = X[self.neck].mean(0)
        gap = []
        for p in X[self.neck][self.back]:
            hit = bvh.ray_cast(Vector(p), Vector(unit(c - p)), 0.3)[3]
            gap.append(0.3 if hit is None else hit)
        sharp = 180.0
        for hem in self.hems:
            H = X[hem]
            arc = np.r_[0, np.cumsum(np.linalg.norm(np.roll(H, -1, 0) - H, axis=1))]
            at = lambda s: np.stack([np.interp(s % arc[-1], arc, np.r_[H[:, k], H[:1, k]]) for k in range(3)], 1)
            a, b = unit(at(arc[:-1] - 0.025) - H), unit(at(arc[:-1] + 0.025) - H)
            sharp = min(sharp, float(np.degrees(np.arccos(np.clip((a * b).sum(1), -1, 1))).min()))
        loose = L / self.L > 1.8
        N = unit(self.m.normals(X))
        over = 1 - (N * unit(self.m.smooth(N, 10))).sum(1)
        over[self.m.rim] = 0
        return {
            'torn': float(L.max() * 1000), 'hidden': float(whole * 1000), 'loose': int((loose & ~self.sleeves).sum()), 'sleeve': int((loose & self.sleeves).sum()),
            'collar': float(np.percentile(gap, 90) * 1000),
            'spike': sharp, 'folded': int((over > 1).sum()),
        }


MEASURES = ('torn', 'hidden', 'loose', 'sleeve', 'collar', 'spike', 'folded')  # hidden: the longest stitch, seen or not


def table(got):
    """The numbers behind the verdicts, a line a move, so that another limit can be tried on them."""
    return ''.join(f"{n},{','.join(f'{r[k]:.0f}' for k in MEASURES)}\n" for n, r in got.items())


def faults(r):
    out = []
    if r['torn'] > TORN or r['loose'] > LOOSE or r['sleeve'] > SLEEVE:
        out.append(f"torn ({r['torn']:.0f} mm, {r['loose']} loose, {r['sleeve']} at the sleeves)")
    if r['collar'] > COLLAR:
        out.append(f"collar ({r['collar']:.0f} mm)")
    if r['spike'] < SPIKE:
        out.append(f"spike ({r['spike']:.0f} deg)")
    if r['folded'] > FOLDED:
        out.append(f"folded ({r['folded']})")
    return out


def rows(fig, src, names, frames=None, poses=4):
    """Each move's worst picture for everything faults() looks at."""
    top = Top()
    wardrobe = garments.Wardrobe(fig.P[:, :3], bpy.data.objects['shirt'], bpy.data.objects['shorts'], fig.names, fig.W, fig.faces, fig.B.R.hip_mid)
    for name in names:
        d = json.load(open(os.path.join(src, name + '.json')))
        cache = os.path.join(frames or '', name, 'drape.npz')
        X = np.load(cache)['shirt'].astype(float) if frames and os.path.exists(cache) else None
        render.ease_joints(d)
        hands, lying = render.Stage._hands(Entry(d)), render.Stage._lying(Entry(d))
        order, ring = render.drape_order(d)
        picks = range(len(d['unique'])) if X is not None else list(dict.fromkeys(order[int(j * (len(order) - 1) / max(poses - 1 + ring, 1))] for j in range(poses)))
        wardrobe.was = {}
        worst, at = {}, {}
        for i in picks:
            S = fig.B.solve(d['unique'][i]['j'], d['nRight'], d.get('spine'), d['unique'][i]['pose'], hands[i], 0.0, render.feet_down(d, i))
            P = fig.posed(S)
            x = X[i] if X is not None else wardrobe.drape(S, P, rounds=90, first=160, floor=0.002 if lying else None)['shirt']
            for key, v in top.measure(x, P, fig.faces).items():
                bad = -v if key == 'spike' else v
                if key not in worst or bad > worst[key]:
                    worst[key], at[key] = bad, i
        worst['spike'] = -worst['spike']
        yield name, {**worst, 'at': at, 'pictures': len(picks)}


def main(argv):
    pos = [a for a in argv if not a.startswith('--')]
    opt = dict(a[2:].split('=', 1) if '=' in a else (a[2:], '1') for a in argv if a.startswith('--'))
    names = pos[2:] or [os.path.basename(f)[:-5] for f in sorted(glob.glob(os.path.join(pos[1], '*.json')))]
    got = {}
    for name, r in rows(Figure(pos[0]), pos[1], names, opt.get('frames'), int(opt.get('poses', 4))):
        got[name] = r
        bad = faults(r)
        if bad or 'all' in opt:
            print(f"{name:<24}{'; '.join(bad) or 'fine'}", *([{k: round(v) for k, v in r.items() if k not in ('at', 'pictures')}] if 'all' in opt else []), flush=True)
        if 'json' in opt:
            json.dump(got, open(opt['json'], 'w'), indent=1)
    bad = sum(bool(faults(r)) for r in got.values())
    print(f'{bad} of {len(got)} moves need their top looked at')
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]))
