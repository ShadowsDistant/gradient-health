"""One move from its entry to what the app's clips are made from: clothes, pictures, clip, stills.

  python render_entry.py <figure.blend> <entry.json> <out dir> [--work=<dir>] [--samples=8]
                         [--size=960x720] [--crf=12] [--force]

Leaves in <out dir> (made only once everything in it is ready):
  master.mp4   the packed clip (pack_clip.py) close to lossless, to encode the app's own from
  rest.png     the first picture, packed the same way, and the one furthest from it: the app's small
  peak.png     pictures of a move
  strip.jpg    six moments of the rep, light above and dark below, for a person to look at
  scene.json   the camera and the framing (README.md, The packed clip)
  entry.json   the loop, the glow and the kit, as frames.mjs wrote them, without the joints
  meta.json    pictures, seconds, sizes

The clothes are checked at every picture before one is rendered (clothes.py): with a fault and no
--force it stops there, with exit code 3 and the fault in <out dir>/skipped.json.
"""
import json
import os
import re
import shutil
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))


def run(*cmd, ok=(0,)):
    """A step's output, passed on without the renderer's chatter."""
    p = subprocess.run([str(c) for c in cmd], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    lines = [s for s in p.stdout.splitlines() if s.strip() and not re.search(r'Saved|^Info|mismatch|Read blend|CUEW', s)]
    print('\n'.join(lines), flush=True)
    if p.returncode not in ok:
        raise SystemExit(f'{os.path.basename(str(cmd[1]))} failed ({p.returncode})')
    return p.returncode, lines


def peak(d):
    """The picture whose joints are furthest from the first's."""
    points = [k for k, v in d['unique'][0]['j'].items() if isinstance(v, list) and len(v) == 3 and all(isinstance(x, (int, float)) for x in v)]
    first = d['unique'][d['loop'][0]['f']]['j']
    far = lambda i: sum(sum((a - b) ** 2 for a, b in zip(d['unique'][i]['j'][k], first[k])) for k in points)
    return max(range(len(d['unique'])), key=far)


def main(argv):
    pos = [a for a in argv if not a.startswith('--')]
    opt = dict(a[2:].split('=', 1) if '=' in a else (a[2:], '1') for a in argv if a.startswith('--'))
    blend, entry, out = (os.path.abspath(p) for p in pos)
    d = json.load(open(entry))
    name = os.path.basename(entry)[:-5]
    work = os.path.join(os.path.abspath(opt.get('work', os.path.join(out, '..', 'work'))), name)
    os.makedirs(work, exist_ok=True)
    py, tool = sys.executable, lambda f: os.path.join(HERE, f)
    t0 = time.time()
    shutil.rmtree(out, ignore_errors=True)

    def finish(files):
        os.makedirs(os.path.dirname(out), exist_ok=True)
        os.replace(files, out)
        shutil.rmtree(work, ignore_errors=True)

    _, said = run(py, tool('render.py'), blend, entry, work, '--clothes')
    drape = next((int(m[1]) for m in (re.search(r'clothes (\d+) s', s) for s in said) if m), 0)
    bad, said = run(py, tool('clothes.py'), blend, os.path.dirname(entry), name, f'--frames={os.path.dirname(work)}', ok=(0, 1))
    wrong = said[0].split(None, 1)[1] if bad else None
    done = os.path.join(work, 'done')
    os.makedirs(done, exist_ok=True)
    if wrong and 'force' not in opt:
        json.dump({'name': name, 'why': {'clothes': wrong}}, open(os.path.join(done, 'skipped.json'), 'w'))
        finish(done)
        sys.exit(3)

    _, said = run(py, tool('render.py'), blend, entry, work, f"--samples={opt.get('samples', 8)}", f"--size={opt.get('size', '960x720')}")
    each = [(float(m[1]), float(m[2])) for m in (re.match(r'picture \d+ ([\d.]+) s, processor ([\d.]+) s', s) for s in said) if m]
    master = os.path.join(done, 'master.mp4')
    run(py, tool('pack_clip.py'), work, entry, master, f"--crf={opt.get('crf', 12)}")
    rest, far = d['loop'][0]['f'], peak(d)
    for kind, i in (('rest', rest), ('peak', far)):
        run(py, tool('pack_clip.py'), work, entry, os.path.join(done, kind + '.png'), f'--still={i}')
    run('node', tool('compose.mjs'), 'strip', master, entry, os.path.join(done, 'strip.jpg'))
    shutil.copy(os.path.join(work, 'scene.json'), done)
    light = {k: v for k, v in d.items() if k != 'unique'}
    light['unique'] = [{k: u[k] for k in ('t', 'pose', 'held')} for u in d['unique']]
    json.dump(light, open(os.path.join(done, 'entry.json'), 'w'))
    n = max(1, len(each))
    json.dump({
        'name': name, 'hash': d['hash'], 'samples': int(opt.get('samples', 8)), 'size': opt.get('size', '960x720'),
        'loop': len(d['loop']), 'pictures': len(d['unique']), 'rendered': len(each), 'rest': rest, 'peak': far,
        'seconds': {'clothes': drape, 'picture': round(sum(e[0] for e in each) / n, 2), 'processor': round(sum(e[1] for e in each) / n, 2), 'all': round(time.time() - t0)},
        'forced': wrong, 'bytes': {f: os.path.getsize(os.path.join(done, f)) for f in sorted(os.listdir(done))},
    }, open(os.path.join(done, 'meta.json'), 'w'), indent=1)
    finish(done)
    print(f'{name}: done in {time.time() - t0:.0f} s', flush=True)


if __name__ == '__main__':
    main(sys.argv[1:])
