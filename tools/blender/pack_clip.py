"""Packs an entry's rendered pictures into the clip the app plays: the neutral color beside its masks.

  python pack_clip.py <pictures dir> <entry.json> <out.mp4> [--crf=27] [--codec=h264|vp9|av1] [--still=<picture>]

Each video frame holds six tiles of a W x H picture (960 x 720 makes an ordinary 1920 x 1080 frame):

  +-----------+-----------+   color   the figure lit in its neutral skin and grey top, on black
  |   color   |  outline  |   outline how much it covers, its soft floor shadow included (black there)
  +-----+-----+-----+-----+   skin, top, glow   half size: what takes the skin tone, the top's color,
  | skin| top | glow| shine|                    the working muscles
  +-----+-----+-----+-----+   shine   half size: light reflected off the surface, which no tint changes

One picture per frame of the loop, in order; a hold repeats its picture and costs next to nothing.
compose.mjs (and the app) put the look together from this.
"""
import json
import math
import os
import subprocess
import sys

import numpy as np
import OpenEXR

HEADROOM = 0.80  # color and shine are stored this much darker, so highlights keep their shape


def to_srgb(x):
    x = np.clip(x, 0, 1)
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * np.power(np.maximum(x, 1e-9), 1 / 2.4) - 0.055)


def layers(path):
    ch = {}
    for part in OpenEXR.File(path).parts:
        for k, c in part.channels.items():
            ch[k.split('.', 1)[1]] = c.pixels.astype(np.float32)
    return ch


def blur(x, r):
    """A small box blur (the shine isn't denoised by the renderer)."""
    p = np.pad(x, r, mode='edge')
    k = 2 * r + 1
    c = np.cumsum(np.cumsum(np.pad(p, ((1, 0), (1, 0))), 0), 1)
    return (c[k:, k:] - c[:-k, k:] - c[k:, :-k] + c[:-k, :-k]) / (k * k)


def soften(x, s=0.62):
    """A very small Gaussian: coverage from a dozen samples, as an even edge."""
    k = np.exp(-0.5 * (np.arange(-2, 3) / s) ** 2)
    k /= k.sum()
    p = np.pad(x, 2, mode='edge')
    p = sum(k[i] * p[i:p.shape[0] - 4 + i, :] for i in range(5))
    return sum(k[i] * p[:, i:p.shape[1] - 4 + i] for i in range(5))


def inside(x, solid, grow=4):
    """What's drawn (x, already times its coverage) as the surface's own value, carried a few pixels out
    past the outline. The renderer's denoiser sharpens color right at the edge, where it then disagrees
    with the coverage and looks like teeth; taken from just inside, the outline alone makes the edge."""
    x = x if x.ndim == 3 else x[..., None]
    full = (solid > 0.985).astype(np.float32)
    # A surface point with some unsure neighbors still counts less: its color may be sharpened too.
    sure = full * (0.02 + 0.98 * (blur(full, 1) > 0.995))
    val = x * sure[..., None]
    wgt = sure.copy()
    part = solid > 0.02
    for _ in range(grow):
        bv = np.stack([soften(val[..., i], 1.0) for i in range(val.shape[-1])], -1)
        bw = soften(wgt, 1.0)
        new = (wgt < 0.5) & (bw > 1e-4)
        val[new] = bv[new] / bw[new][:, None]
        wgt[new] = 1.0
    # Things thinner than that (a lace, a strand of hair): their own color over their own coverage.
    thin = part & (wgt < 0.5)
    val[thin] = x[thin] / np.maximum(solid[thin], 0.05)[:, None]
    return val


def spread(x, s):
    """A wide Gaussian blur, both ways."""
    r = int(3 * s)
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / s) ** 2)
    k /= k.sum()
    for axis in (0, 1):
        x = np.apply_along_axis(lambda v: np.convolve(v, k, mode='same'), axis, x)
    return x


def warm(glow, kinds, solid, s):
    """The last of the glow's crispness off, within the material it's in, so a chest's glow doesn't land on
    the arm in front of it. (Its softness is the surface's own, render.py: a wider blur here would spill.)"""
    if not (glow > 0.01).any():
        return glow
    out = np.zeros_like(glow)
    for m in kinds:
        w = m * solid
        out += m * spread(glow * w, s) / np.maximum(spread(w, s), 1e-3)
    return np.clip(out * 1.06, 0, 1)


def half(x):
    return (x[0::2, 0::2] + x[1::2, 0::2] + x[0::2, 1::2] + x[1::2, 1::2]) / 4


def edge_fade(h, w, reach):
    """The shadow eases out before the rendered region ends."""
    x = (np.arange(w) + 0.5) / w
    y = 1 - (np.arange(h) + 0.5) / h
    s = lambda t: np.clip(t, 0, 1) ** 2 * (3 - 2 * np.clip(t, 0, 1))
    fx = s((x - reach[0]) / 0.15) * s((reach[2] - x) / 0.15)
    fy = s((y - reach[1]) / 0.06)
    return fy[:, None] * fx[None, :]


def frame(path, scene):
    """One packed picture, uint8 (1.5 H, 2 W)."""
    c = layers(path)
    rgba = c['Combined']
    h, w = rgba.shape[:2]
    rgb, a = np.maximum(rgba[..., :3], 0), np.clip(rgba[..., 3], 0, 1)
    solid = np.clip(c['solid.X'], 0, 1) if 'solid.X' in c else np.clip((a - 0.5) * 2, 0, 1)
    # Where there's only shadow: lighter overall, and gone by the region's edge.
    shadow = np.clip((a - solid) / np.maximum(1 - solid, 1e-3), 0, 1)
    # The room's own dimness under him fades to nothing with no rim to see; the contact stays dark.
    shadow = 0.95 * shadow * shadow / (shadow + 0.085) * edge_fade(h, w, scene['reach'])
    own = inside(rgb, solid)
    edge = soften(solid)
    rgb = own * edge[..., None]
    a2 = edge + (1 - edge) * soften(shadow, 1.0)
    shine = (c['Glossy Color'] * (c['Glossy Direct'] + c['Glossy Indirect'])).mean(-1)
    shine = np.minimum(blur(np.minimum(shine, 2.0), 1), rgb.mean(-1)) * edge
    marks = inside(np.stack([c['skin.X'], c['shirt.X'], c['glow.X']], -1), solid)
    sk, sh = np.clip(marks[..., 0], 0, 1), np.clip(marks[..., 1], 0, 1)
    marks[..., 2] = warm(marks[..., 2], (sk, sh, np.clip(1 - sk - sh, 0, 1)), solid, 2.6 * h / 720)
    out = np.zeros((h * 3 // 2, w * 2, 3), np.float32)
    out[:h, :w] = to_srgb(rgb * HEADROOM)
    out[:h, w:] = a2[..., None]
    for i, t in enumerate((marks[..., 0], marks[..., 1], marks[..., 2], to_srgb(shine * HEADROOM))):
        out[h:, i * w // 2:(i + 1) * w // 2] = half(np.clip(t, 0, 1))[..., None]
    return (out * 255 + 0.5).astype(np.uint8)


CODECS = {
    'h264': lambda crf, n: ['-c:v', 'libx264', '-preset', 'veryslow', '-crf', str(crf), '-g', str(n), '-bf', '6', '-refs', '5', '-x264-params', 'aq-mode=3:deblock=0,0', '-movflags', '+faststart'],
    'vp9': lambda crf, n: ['-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', str(crf), '-g', str(n), '-row-mt', '1', '-cpu-used', '1', '-deadline', 'good'],
    'av1': lambda crf, n: ['-c:v', 'libsvtav1', '-preset', '4', '-crf', str(crf), '-g', str(n)],
}


def main(argv):
    pos = [a for a in argv if not a.startswith('--')]
    opt = dict(a[2:].split('=', 1) for a in argv if a.startswith('--'))
    src, entry, out = pos
    d = json.load(open(entry))
    scene = json.load(open(os.path.join(src, 'scene.json')))
    if 'still' in opt:
        # One picture, packed the same way, as a PNG.
        i = int(opt['still'])
        f = frame(os.path.join(src, f'{i:03d}.exr'), scene)
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{f.shape[1]}x{f.shape[0]}', '-i', '-', '-frames:v', '1', '-update', '1', out], input=f.tobytes(), check=True)
        return
    cache = {}
    for i in sorted({p['f'] for p in d['loop']}):
        cache[i] = frame(os.path.join(src, f'{i:03d}.exr'), scene)
    h, w = cache[0].shape[:2]
    codec = opt.get('codec', 'h264')
    cmd = ['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{w}x{h}', '-r', str(d['fps']), '-i', '-',
           '-vf', 'scale=out_color_matrix=bt709:out_range=tv', '-pix_fmt', 'yuv420p', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-color_range', 'tv',
           *CODECS[codec](opt.get('crf', 27), len(d['loop'])), '-an', out]
    p = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    for q in d['loop']:
        p.stdin.write(cache[q['f']].tobytes())
    p.stdin.close()
    if p.wait():
        raise SystemExit('ffmpeg failed')
    print(f'{d["name"]}: {len(d["loop"])} frames, {len(cache)} distinct, {w}x{h}, {os.path.getsize(out) / 1000:.0f} kB')


if __name__ == '__main__':
    main(sys.argv[1:])
