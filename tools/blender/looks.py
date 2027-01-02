"""Materials, lights and camera for the exercise figure, and what each picture is rendered as.

Every material is procedural (no image from anywhere). The skin and the top are drawn in one neutral
tone each and marked in masks, so the app colours them (compose.mjs): the render itself never changes.
"""
import math

import bpy
import numpy as np
from mathutils import Matrix, Vector

import posing

SKIN = (0.694, 0.397, 0.223)  # #d9a982 in linear light: the tone the render is made in
SHIRT = 0.20                  # the top's neutral grey in linear light (dark: nothing pale shows at a mask's edge)
HAIR = (0.020, 0.0125, 0.0085)


class N:
    """A material's nodes, written as expressions."""

    def __init__(self, mat):
        self.mark = not mat.name.startswith('studio')
        self.t = mat.node_tree
        self.t.nodes.clear()
        self.out = self.t.nodes.new('ShaderNodeOutputMaterial')

    def node(self, kind, **kw):
        n = self.t.nodes.new('ShaderNode' + kind)
        for k, v in kw.items():
            setattr(n, k, v)
        return n

    def put(self, sock, v):
        if v is None:
            return
        if isinstance(v, bpy.types.NodeSocket):
            self.t.links.new(v, sock)
        elif hasattr(v, '__len__') and len(v) == 3 and sock.type == 'RGBA':
            sock.default_value = (*v, 1)
        else:
            sock.default_value = v

    def math(self, op, a, b=None, c=None, clamp=False):
        n = self.node('Math', operation=op, use_clamp=clamp)
        for i, v in enumerate((a, b, c)):
            if v is not None:
                self.put(n.inputs[i], v)
        return n.outputs[0]

    def mul(self, a, b): return self.math('MULTIPLY', a, b)
    def add(self, a, b): return self.math('ADD', a, b)
    def sub(self, a, b): return self.math('SUBTRACT', a, b)

    def ramp(self, x, a, b, lo=0.0, hi=1.0):
        n = self.node('MapRange', interpolation_type='SMOOTHSTEP')
        for i, v in enumerate((x, a, b, lo, hi)):
            self.put(n.inputs[i], v)
        return n.outputs[0]

    def mix(self, k, a, b, mode='MIX'):
        n = self.node('Mix', data_type='RGBA', blend_type=mode)
        self.put(n.inputs[0], k)
        self.put(n.inputs[6], a)
        self.put(n.inputs[7], b)
        return n.outputs[2]

    def attr(self, name, vector=False):
        n = self.node('Attribute', attribute_name=name)
        return n.outputs['Vector'] if vector else n.outputs['Fac']

    def noise(self, vec, scale, detail=2.0, rough=0.5):
        n = self.node('TexNoise')
        self.put(n.inputs['Vector'], vec)
        n.inputs['Scale'].default_value = scale
        n.inputs['Detail'].default_value = detail
        n.inputs['Roughness'].default_value = rough
        return n.outputs['Fac'] if 'Fac' in n.outputs else n.outputs[0]

    def bump(self, height, dist, strength=1.0):
        n = self.node('Bump')
        self.put(n.inputs['Height'], height)
        n.inputs['Distance'].default_value = dist
        n.inputs['Strength'].default_value = strength
        return n.outputs[0]

    def sep(self, v):
        n = self.node('SeparateXYZ')
        self.put(n.inputs[0], v)
        return n.outputs

    def principled(self, **kw):
        n = self.node('BsdfPrincipled')
        for k, v in kw.items():
            self.put(n.inputs[k.replace('_', ' ')], v)
        self.t.links.new(n.outputs[0], self.out.inputs['Surface'])
        if self.mark:
            self.aov('solid', 1.0)  # the figure and its kit: everything but the floor's shadow
        return n

    def aov(self, name, v):
        n = self.node('OutputAOV', aov_name=name)
        self.put(n.inputs['Value'], v)


def material(name):
    m = bpy.data.materials.get(name)
    if m:
        bpy.data.materials.remove(m)
    return bpy.data.materials.new(name)


# ---------------------------------------------------------------------------- the face's paint
def face_paint(size=1024):
    """Lips, warmth, stubble and the skin under the brows, painted straight on from the front.
    Raw head coordinates: x -13..13, z 145..171 cm."""
    v = (np.arange(size) + 0.5) / size * 26
    X, Z = np.meshgrid(v - 13, v + 145)
    A = np.abs(X)
    s = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
    g = lambda x, z, rx, rz: np.exp(-((A - x) / rx) ** 2 - ((Z - z) / rz) ** 2)
    hi = np.interp(A, [0, 0.45, 0.85, 1.6, 2.4, 3.05], [150.72, 150.90, 150.97, 150.80, 150.48, 150.12])
    lo = np.interp(A, [0, 1.0, 2.0, 2.7, 3.05], [149.22, 149.28, 149.58, 149.92, 150.10])
    lips = s(0, 0.16, hi - Z) * s(0, 0.18, Z - lo) * s(3.15, 2.7, A)
    warm = 0.8 * g(4.6, 154.6, 1.9, 1.5) + 0.75 * g(0, 154.0, 1.5, 1.2) + 0.25 * g(0, 147.2, 1.6, 1.0) + 0.9 * s(7.2, 7.9, A) * s(152, 153, Z) * s(159, 158, Z)
    cheek = np.interp(A, [0, 2.6, 3.4, 5.0, 6.4, 7.2], [152.3, 152.2, 151.2, 151.6, 153.4, 156.0])
    beard = s(1.5, -1.5, Z - cheek) * s(144.2, 146.0, Z) * (1 - 0.95 * s(0.0, 0.3, np.minimum(hi - Z + 0.12, Z - lo + 0.14)) * s(3.2, 2.7, A))
    beard *= 1 - 0.55 * s(2.0, 1.1, A) * s(149.1, 148.9, Z) * s(148.0, 148.4, Z)
    import hair
    brow = np.exp(-((Z - np.interp(A, *hair.BROW)) / 0.42) ** 2) * s(1.0, 1.6, A) * s(6.1, 5.3, A)
    shade = np.maximum(0.9 * brow, 0.35 * g(3.3, 156.6, 1.3, 0.35) + 0.5 * np.exp(-((A - 3.35) / 1.5) ** 2 - ((Z - 157.9) / 0.35) ** 2))
    px = np.stack([lips, np.clip(warm, 0, 1), np.clip(beard, 0, 1), np.clip(shade, 0, 1)], -1).astype(np.float32)
    im = bpy.data.images.get('face') or bpy.data.images.new('face', size, size, alpha=True, float_buffer=True)
    im.colorspace_settings.name = 'Non-Color'
    im.alpha_mode = 'CHANNEL_PACKED'
    im.pixels.foreach_set(px.ravel())
    im.pack()
    return im


def skin():
    m = material('skin')
    n = N(m)
    raw = n.attr('raw', True)
    im = n.node('TexImage', image=face_paint(), extension='EXTEND', interpolation='Cubic')
    x, y, z = n.sep(raw)
    co = n.node('CombineXYZ')
    n.put(co.inputs[0], n.math('DIVIDE', n.add(x, 13.0), 26.0))
    n.put(co.inputs[1], n.math('DIVIDE', n.sub(z, 145.0), 26.0))
    n.put(im.inputs[0], co.outputs[0])
    front = n.mul(n.attr('face'), 1.0)
    rgb = n.node('SeparateColor')
    n.put(rgb.inputs[0], im.outputs[0])
    lips, warm, beard = (n.mul(o, front) for o in rgb.outputs[:3])
    shade = n.mul(im.outputs[1], front)
    blotch = n.noise(raw, 0.16, 3.0, 0.6)
    fine = n.noise(raw, 2.2, 3.0, 0.6)
    col = n.mix(n.ramp(blotch, 0.35, 0.68), tuple(c * k for c, k in zip(SKIN, (0.94, 0.86, 0.82))), tuple(c * k for c, k in zip(SKIN, (1.05, 1.08, 1.10))))
    warmth = n.math('MAXIMUM', n.attr('warm'), warm)
    col = n.mix(n.mul(warmth, 0.62), col, n.mix(1.0, col, (1.03, 0.68, 0.60), 'MULTIPLY'))
    stub = n.mul(beard, n.ramp(n.noise(raw, 9.0, 1.0), 0.30, 0.75, 0.22, 0.46))
    col = n.mix(stub, col, n.mix(1.0, col, (0.40, 0.42, 0.46), 'MULTIPLY'))
    col = n.mix(n.mul(shade, 0.42), col, n.mix(1.0, col, (0.30, 0.25, 0.22), 'MULTIPLY'))
    col = n.mix(n.mul(lips, 0.66), col, tuple(c * k for c, k in zip(SKIN, (0.70, 0.49, 0.50))))
    col = n.mix(n.mul(n.math('POWER', n.attr('scalp'), 1.7), 0.80), col, tuple(c * 2.2 for c in HAIR))
    col = n.mix(n.mul(n.attr('nail'), 0.6), col, tuple(c * k for c, k in zip(SKIN, (1.12, 1.08, 1.12))))
    rough = n.add(n.ramp(fine, 0.2, 0.8, 0.43, 0.56), n.add(n.mul(lips, -0.10), n.mul(n.attr('nail'), -0.14)))
    h = n.add(n.mul(n.noise(raw, 14.0, 2.0, 0.6), 0.5), n.mul(fine, 0.5))
    # Seen edge on, skin mirrors the lamps behind him almost white. That's the light which shapes his
    # arms, shoulders and legs, but on a face it reads as a stain: there the gloss goes as it turns away.
    edge = n.node('LayerWeight')
    edge.inputs[0].default_value = 0.5
    matte = n.sub(1.0, n.mul(n.ramp(n.math('DIVIDE', z, 200.0), 0.695, 0.72), n.ramp(edge.outputs[1], 0.25, 0.55)))
    n.principled(Base_Color=col, Roughness=rough, Specular_IOR_Level=n.mul(matte, 0.42), Subsurface_Weight=0.30, Subsurface_Radius=(1.0, 0.32, 0.16), Subsurface_Scale=0.010,
                 Coat_Weight=n.mul(matte, 0.05), Coat_Roughness=0.35, Normal=n.bump(h, 0.0004, 0.35))
    n.aov('skin', n.sub(1.0, n.mul(n.attr('scalp'), 0.75)))
    glow(n)
    return m


def glow(n):
    """How much of a working muscle is under this spot, for the masks: its shape (an attribute, set
    per move), fine fibres along it, and a little less where the surface turns away."""
    g = n.attr('glow')
    fib = n.node('TexNoise')
    fib.noise_dimensions = '2D'
    v = n.node('CombineXYZ')
    n.put(v.inputs[0], n.mul(n.attr('fibre'), 1.0))
    n.put(v.inputs[1], n.mul(n.attr('along'), 1.0))
    n.put(fib.inputs['Vector'], v.outputs[0])
    fib.inputs['Scale'].default_value = 1.0
    fib.inputs['Detail'].default_value = 2.0
    f = n.ramp(fib.outputs[0], 0.30, 0.70, 0.86, 1.0)
    face = n.node('LayerWeight')
    face.inputs[0].default_value = 0.35
    n.aov('glow', n.mul(n.mul(g, f), n.sub(1.0, n.mul(face.outputs['Facing'], 0.35))))


def cloth(name, colour, aov=None, hem=0.016, collar=False, sheen=0.35):
    m = material(name)
    n = N(m)
    co = n.node('TexCoord').outputs['Generated'] if False else n.attr('cut', True)
    # A melange knit: yarns a little lighter and darker, loops you can just about see, and a soft
    # unevenness that keeps big areas from looking like plastic.
    yarn = n.noise(co, 420.0, 2.0, 0.7)
    yarn.node.name = 'yarn'
    soft = n.noise(co, 38.0, 3.0)
    x, y, z = n.sep(co)
    loops = n.mul(n.math('SINE', n.mul(z, 1900.0)), n.math('SINE', n.mul(n.add(x, n.mul(y, 0.8)), 1500.0)))
    edge = n.attr('from_hem')
    line = lambda d, at, w: n.sub(1.0, n.ramp(n.math('ABSOLUTE', n.sub(d, at)), 0.0, w))
    seam = line(edge, hem, 0.0016)
    loops = n.mul(loops, 0.16)
    loops.node.name = 'loops'
    h = n.add(n.add(loops, n.mul(yarn, 0.55)), n.mul(soft, 0.5))
    h = n.sub(h, n.mul(seam, 1.0))
    if collar:
        neck = n.attr('from_neck')
        rib = n.ramp(neck, 0.0195, 0.0185)
        seam2 = line(neck, 0.0190, 0.0020)
        h = n.add(n.sub(h, n.mul(seam2, 1.6)), n.mul(rib, 1.3))
        seam = n.math('MAXIMUM', seam, seam2)
    col = n.mix(n.mul(seam, 0.28), colour, tuple(c * 0.45 for c in colour))
    tone = n.add(n.ramp(yarn, 0.28, 0.72, 0.80, 1.20), n.ramp(soft, 0.3, 0.7, -0.05, 0.05))
    grey = n.node('CombineColor')
    for i in range(3):
        n.put(grey.inputs[i], tone)
    col = n.mix(1.0, col, grey.outputs[0], 'MULTIPLY')
    n.principled(Base_Color=col, Roughness=0.95, Specular_IOR_Level=0.10, Sheen_Weight=sheen, Sheen_Roughness=0.55, Sheen_Tint=(1, 1, 1), Normal=n.bump(h, 0.0009, 0.6))
    if aov:
        n.aov(aov, 1.0)
    glow(n)
    return m


def plain(name, colour, rough=0.6, metal=0.0, spec=0.5, bump=None, coat=0.0, sheen=0.0):
    m = material(name)
    n = N(m)
    kw = dict(Base_Color=colour, Roughness=rough, Metallic=metal, Specular_IOR_Level=spec, Coat_Weight=coat, Sheen_Weight=sheen)
    if bump:
        scale, dist, k = bump
        o = n.node('TexCoord').outputs['Object']
        kw['Normal'] = n.bump(n.noise(o, scale, 2.0), dist, k)
    n.principled(**kw)
    return m


def shoe_materials():
    M = {}
    m = material('shoe knit')
    n = N(m)
    p = n.attr('foot', True)
    x, y, z = n.sep(p)
    w = n.node('TexWave', wave_type='BANDS', bands_direction='DIAGONAL')
    n.put(w.inputs[0], p)
    w.inputs['Scale'].default_value = 0.9
    w.inputs['Distortion'].default_value = 0.4
    # A smoother overlay round the heel and up the eyelets; the knit shows between.
    heel = n.ramp(y, -1.2, -2.6)
    eye = n.mul(n.ramp(n.math('ABSOLUTE', n.sub(n.math('ABSOLUTE', n.add(x, 0.3)), 2.0)), 0.75, 0.55), n.mul(n.ramp(y, 11.4, 10.6), n.ramp(y, 4.4, 5.2)))
    toe = n.ramp(n.add(z, n.mul(y, 0.11)), -2.95, -3.35)
    toe = n.mul(toe, n.ramp(y, 11.0, 13.5))
    over = n.math('MAXIMUM', heel, n.math('MAXIMUM', eye, toe))
    col = n.mix(over, (0.050, 0.055, 0.066), (0.105, 0.115, 0.135))
    n.principled(Base_Color=col, Roughness=n.ramp(over, 0, 1, 0.9, 0.55), Specular_IOR_Level=0.3, Sheen_Weight=0.2, Normal=n.bump(n.add(n.mul(w.outputs[1], n.mul(n.sub(1.0, over), 0.35)), n.mul(over, 1.1)), 0.0008, 0.4))
    M['knit'] = m
    M['foam'] = plain('shoe foam', (0.78, 0.78, 0.77), 0.55, bump=(220, 0.0003, 0.3))
    M['rubber'] = plain('shoe rubber', (0.030, 0.031, 0.034), 0.7)
    M['lace'] = plain('shoe lace', (0.62, 0.63, 0.65), 0.85, sheen=0.3)
    M['lining'] = plain('shoe lining', (0.05, 0.055, 0.065), 0.9)
    return M


def sock():
    m = material('sock')
    n = N(m)
    w = n.node('TexWave', wave_type='BANDS', bands_direction='Z')
    n.put(w.inputs[0], n.attr('cut', True))
    e = n.attr('from_hem')
    rib = n.node('TexWave', wave_type='RINGS')
    cuff = n.ramp(e, 0.0125, 0.0105)
    n.principled(Base_Color=n.mix(cuff, (0.74, 0.74, 0.74), (0.80, 0.80, 0.80)), Roughness=0.95, Sheen_Weight=0.4, Specular_IOR_Level=0.2, Normal=n.bump(n.mul(cuff, 1.0), 0.0012, 0.6))
    return m


def hair_material():
    m = material('hair')
    n = N(m)
    info = n.node('HairInfo')
    ran = info.outputs['Random']
    col = n.mix(n.ramp(ran, 0, 1), tuple(c * 0.75 for c in HAIR), tuple(c * 1.9 for c in HAIR))
    n.principled(Base_Color=col, Roughness=0.52, Specular_IOR_Level=0.22)
    return m


def eye():
    """Eyeball: white, iris, pupil and a wet clear coat. Attribute `eye`: the point in the eye's own
    axes, radii of the eyeball (y forward)."""
    m = material('eye')
    n = N(m)
    x, y, z = n.sep(n.attr('eye', True))
    r = n.math('SQRT', n.add(n.mul(x, x), n.mul(z, z)))
    ang = n.math('ARCTAN2', x, z)
    v = n.node('CombineXYZ')
    n.put(v.inputs[0], n.mul(ang, 3.0))
    n.put(v.inputs[1], n.mul(r, 1.2))
    streak = n.noise(v.outputs[0], 2.6, 3.0)
    iris = n.mix(n.ramp(streak, 0.3, 0.7), (0.030, 0.014, 0.006), (0.085, 0.040, 0.016))
    iris = n.mix(n.ramp(r, 0.36, 0.48), iris, (0.012, 0.007, 0.005))
    iris = n.mix(n.ramp(r, 0.175, 0.155), iris, (0.001, 0.001, 0.001))
    # No brighter than the face round it: whiter than that, he'd stare.
    white = n.mix(n.ramp(r, 0.55, 1.0), (0.40, 0.34, 0.29), (0.30, 0.20, 0.165))
    col = n.mix(n.ramp(r, 0.475, 0.510), iris, white)
    # The catchlight, where a soft key from up and to one side would sit on the cornea.
    spot = n.math('SQRT', n.add(n.math('POWER', n.add(x, 0.13), 2.0), n.math('POWER', n.sub(z, 0.17), 2.0)))
    n.principled(Base_Color=col, Roughness=0.4, Specular_IOR_Level=0.35, Coat_Weight=0.4, Coat_Roughness=0.03, Coat_IOR=1.36, Emission_Color=(1, 1, 1), Emission_Strength=n.ramp(spot, 0.070, 0.035, 0.0, 0.45))
    return m


def fabric_detail(px_per_cm):
    """The knit as fine as the picture can hold: close up its loops, from across the room only the
    yarns' unevenness. Anything finer than two pixels would crawl as he moves."""
    for k in ('shirt', 'shorts'):
        t = bpy.data.materials[k].node_tree.nodes
        t['yarn'].inputs['Scale'].default_value = min(420.0, max(120.0, 40.0 * px_per_cm))
        t['loops'].inputs[1].default_value = 0.16 if px_per_cm > 12 else 0.0


# ---------------------------------------------------------------------------- studio
def studio(az, el, target, size, floor=0.0, rim=1.0):
    """Soft key, fill and two rims set round the camera (az, el in degrees as the app's: 0 looks at
    his face, 90 at his left), sized to what they light, over a floor that only catches shadow.
    rim: more light from behind, for a still that only ever sits on something dark."""
    sc = bpy.context.scene
    for o in [o for o in bpy.data.objects if o.name.startswith('studio')]:
        bpy.data.objects.remove(o)

    def area(name, daz, de, dist, w, h, power, colour):
        a, e = math.radians(az + daz), math.radians(de)
        d = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))
        L = bpy.data.lights.new('studio ' + name, 'AREA')
        L.shape = 'RECTANGLE'
        k = size / 1.0
        L.size, L.size_y = w * k, h * k
        L.energy = power * k * k
        L.color = colour
        o = bpy.data.objects.new('studio ' + name, L)
        o.location = Vector(target) + d * dist * k
        o.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
        sc.collection.objects.link(o)
        o.visible_camera = False
        return o
    # The key is two lamps in one place. One goes through the shorts: alone, the other draws a dark ring
    # on the thigh where the hem stands off it.
    area('key', -50, 44, 2.6, 1.3, 1.3, 34, (1.0, 0.955, 0.90))
    soft = area('key through', -50, 44, 2.6, 1.3, 1.3, 58, (1.0, 0.955, 0.90))
    area('fill', 48, 14, 3.0, 2.2, 2.0, 9, (0.90, 0.95, 1.0))
    area('rim', 152, 34, 2.6, 0.7, 1.7, 28 * rim, (0.93, 0.96, 1.0))
    area('rim2', -150, 30, 2.8, 0.7, 1.6, 19 * rim, (1.0, 0.97, 0.93))
    w = sc.world or bpy.data.worlds.new('world')
    sc.world = w
    t = w.node_tree
    bg = next((n for n in t.nodes if n.type == 'BACKGROUND'), None)
    bg.inputs[0].default_value = (0.90, 0.94, 1.0, 1)
    bg.inputs[1].default_value = 0.19
    me = bpy.data.meshes.new('studio floor')
    s = 6.0
    me.from_pydata([(-s, -s, 0), (s, -s, 0), (s, s, 0), (-s, s, 0)], [], [(0, 1, 2, 3)])
    fl = bpy.data.objects.new('studio floor', me)
    fl.location = (target[0], target[1], floor)
    fl.is_shadow_catcher = True
    sc.collection.objects.link(fl)
    me.materials.append(plain('studio floor', (0.5, 0.5, 0.5), 1.0, spec=0.0))
    # The floor only sees a broad light overhead (and the room), so its shadow stays soft and under
    # him; the figure never sees that light.
    top = area('top', 0, 88, 2.9, 1.9, 1.9, 60, (1, 1, 1))
    on_floor = bpy.data.collections.get('studio floor only') or bpy.data.collections.new('studio floor only')
    for o in list(on_floor.objects):
        on_floor.objects.unlink(o)
    on_floor.objects.link(fl)
    top.light_linking.receiver_collection = on_floor
    rest = bpy.data.collections.get('studio figure only') or bpy.data.collections.new('studio figure only')
    for o in list(rest.objects):
        rest.objects.unlink(o)
    rest.objects.link(fl)
    rest.collection_objects[0].light_linking.link_state = 'EXCLUDE'
    for o in bpy.data.objects:
        if o.name.startswith('studio') and o.type == 'LIGHT' and o is not top:
            o.light_linking.receiver_collection = rest
    hems = bpy.data.collections.get('studio no hem shadow') or bpy.data.collections.new('studio no hem shadow')
    if 'shorts' in bpy.data.objects:
        if not hems.objects:
            hems.objects.link(bpy.data.objects['shorts'])
        hems.collection_objects[0].light_linking.link_state = 'EXCLUDE'
        soft.light_linking.blocker_collection = hems


def camera(az, el, target, dist, lens=72.0):
    sc = bpy.context.scene
    cam = bpy.data.objects.get('camera')
    if not cam:
        cam = bpy.data.objects.new('camera', bpy.data.cameras.new('camera'))
        sc.collection.objects.link(cam)
    a, e = math.radians(az), math.radians(el)
    d = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))
    cam.data.lens = lens
    cam.data.sensor_width = 36
    cam.data.sensor_fit = 'HORIZONTAL'
    cam.data.clip_start, cam.data.clip_end = 0.05, 60
    cam.location = Vector(target) + d * dist
    cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
    sc.camera = cam
    return cam


def engine(samples=48, threads=0):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    c = sc.cycles
    c.device = 'CPU'
    c.samples = samples
    c.use_adaptive_sampling = True
    c.adaptive_threshold = 0.02
    c.use_denoising = True
    c.denoiser = 'OPENIMAGEDENOISE'
    c.denoising_input_passes = 'RGB_ALBEDO_NORMAL'
    c.denoising_prefilter = 'FAST'
    c.seed = 0
    c.max_bounces = 5
    c.diffuse_bounces = 2
    c.glossy_bounces = 2
    c.transmission_bounces = 2
    c.transparent_max_bounces = 4
    c.caustics_reflective = c.caustics_refractive = False
    c.sample_clamp_indirect = 3.0
    c.pixel_filter_type = 'BLACKMAN_HARRIS'
    sc.render.film_transparent = True
    sc.render.use_persistent_data = True
    if threads:
        sc.render.threads_mode = 'FIXED'
        sc.render.threads = threads
    v = sc.view_settings
    v.view_transform = 'Standard'
    v.look = 'None'
    v.exposure, v.gamma = 0.0, 1.0
    vl = bpy.context.view_layer
    for a in ('skin', 'shirt', 'glow', 'solid'):
        if a not in [x.name for x in vl.aovs]:
            x = vl.aovs.add()
            x.name = a
            x.type = 'VALUE'
    vl.use_pass_glossy_direct = vl.use_pass_glossy_indirect = vl.use_pass_glossy_color = True
