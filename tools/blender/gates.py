"""What has to be right about a move before its pictures are worth rendering, checked without rendering.

  python gates.py <figure.blend> <entries dir> <out.json> [name …] [--clothes[=every]] [--jobs=4]

  kit      all the kit it uses is modelled (equipment.py)
  hold     his hands are on what they hold, his feet on something, and no kit is in him (kit_check.py)
  own      a hand on his own body is on it and not in it (own.py, for the moves own.json names)
  floor    he rests on the floor, not in it or over it, and his feet stand where they are (resting.py)
  jump     nothing of him jumps from one picture to the next (continuity.py)
  camera   the camera shows the muscle the move is for, and all of him (visible.py)
  clothes  his top isn't torn, spiked, folded through itself or off his neck (clothes.py; slow, so
           only with --clothes, over a few poses, or --clothes=every, at every picture as the clip will have
           it. render_entry.py does that too, before it renders one)

Writes {name: {gate: what's wrong}} with a line for every move, empty for one that's ready, and with
--clothes the cloth's own numbers beside it (<out.json>.csv: the move, then clothes.py's MEASURES).
render-set.json's "force" renders a move whatever this says.
"""
import json
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))


def check(blend, src, names, clothes_too, numbers):
    sys.path.insert(0, HERE)
    import clothes
    import continuity
    import kit_gear
    import own
    import render
    import resting
    import visible
    out = {n: {} for n in names}
    fig, views, hands = visible.Figure(blend), visible.load_views(), own.load_own()
    tips = continuity.ends(fig.B)
    for n in names:
        d = json.load(open(os.path.join(src, n + '.json')))
        missing = render.kit_missing(d)
        if missing:
            out[n]['kit'] = 'not modelled: ' + ', '.join(missing)
            continue
        g = kit_gear.alone(d, fig.B, fig.kit.skin)  # (worked out once for all of them)
        for gate, said in (('floor', resting.sunk(g) or resting.over(g) or resting.stands(g, fig.kit)), ('jump', continuity.jump(g, tips))):
            if said:
                out[n][gate] = said
        wrong, _ = fig.kit.look(d, g)
        if wrong:
            out[n]['hold'] = '; '.join(wrong.values())
        said = own.wrong(d, g, fig.kit.skin, hands)
        if said:
            out[n]['own'] = said
        seen = visible.row(fig, d, g, views)
        if seen and visible.hidden(seen):
            out[n]['camera'] = visible.hidden(seen)
    if clothes_too:
        got = dict(clothes.rows(blend, src, names, every=clothes_too == 'every'))
        for n, r in got.items():
            if clothes.faults(r):
                out[n]['clothes'] = '; '.join(clothes.faults(r)) + f" ({len(r['failing'])} of {r['pictures']} pictures)"
            if r['hem'] > clothes.SKIN:  # (not a fault, but not to be lost sight of either: clothes.SLID)
                print(f"{n}: {r['hem']:.0f} pixels of thigh past the hem of the shorts, picture {r['at']['hem']}", flush=True)
        with open(numbers, 'w') as f:
            f.write(clothes.table(got))
    return out


def main(argv):
    pos = [a for a in argv if not a.startswith('--')]
    opt = dict(a[2:].split('=', 1) if '=' in a else (a[2:], '1') for a in argv if a.startswith('--'))
    blend, src, dest = pos[:3]
    names = pos[3:] or sorted(f[:-5] for f in os.listdir(src) if f.endswith('.json'))
    jobs = min(int(opt.get('jobs', 1)), len(names))
    if jobs <= 1:
        got = check(blend, src, names, opt.get('clothes'), dest + '.csv')
    else:
        env = {**os.environ, 'OMP_NUM_THREADS': '1', 'OPENBLAS_NUM_THREADS': '1'}
        # Blender holds on to some of every move it has looked at, so each run takes 40 at most.
        sets = [names[k::jobs] for k in range(jobs)]
        sets = [s[i:i + 40] for i in range(0, max(map(len, sets)), 40) for s in sets if s[i:]]
        parts = [f'{dest}.{k}' for k in range(len(sets))]
        for i in range(0, len(sets), jobs):
            runs = [subprocess.Popen([sys.executable, os.path.abspath(__file__), blend, src, part, *s, *([f"--clothes={opt['clothes']}"] if 'clothes' in opt else [])], env=env) for part, s in zip(parts[i:i + jobs], sets[i:i + jobs])]
            if any([r.wait() for r in runs]):  # (a list, so every one is waited for)
                raise SystemExit('gates.py: a part of the checks failed')
        got = {}
        for f in parts:
            got.update(json.load(open(f)))
            os.remove(f)
        if 'clothes' in opt:
            with open(dest + '.csv', 'w') as f:
                for p in parts:
                    f.write(open(p + '.csv').read())
                    os.remove(p + '.csv')
    lost = [n for n in names if n not in got]
    if lost:
        raise SystemExit(f'gates.py: no answer for {", ".join(lost)}')
    with open(dest, 'w') as f:
        json.dump({n: got[n] for n in names}, f, indent=1)
    if jobs > 1 or 'jobs' not in opt:
        bad = {n: g for n, g in got.items() if g}
        print(f'{len(names) - len(bad)} of {len(names)} moves pass' + ''.join(f'; {sum(k in g for g in bad.values())} fail {k}' for k in ('kit', 'hold', 'own', 'floor', 'jump', 'camera', 'clothes')))


if __name__ == '__main__':
    main(sys.argv[1:])
