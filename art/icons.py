"""Photographs the level up icons: one still life per upgrade, laid out on the game's wet asphalt at night.

    blender --background --python art/icons.py                   all of them, about 10 minutes
    blender --background --python art/icons.py -- shove dead_eye  only the named ones

Writes src/assets/icons/<upgrade id>.webp. These are small enough to keep in the repository.
The scene lies flat: x right, y up the picture, z toward the camera. The frame is about 2.7 wide and 2 tall.
"""
import math, os, sys
import bpy
import numpy as np
from mathutils import Matrix, Vector, noise

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
from lib import Part, TO_BLENDER, linear, rnd, rot

OUT = os.path.join(HERE, '..', 'src', 'assets', 'icons')
SIZE = (440, 330)
PI = math.pi

# ---------------------------------------------------------------- materials


class Nodes:
    def __init__(self, name):
        self.m = bpy.data.materials.new(name)
        self.m.use_nodes = True
        self.t = self.m.node_tree
        self.bsdf = next(n for n in self.t.nodes if n.type == 'BSDF_PRINCIPLED')

    def add(self, kind, links=(), **kw):
        n = self.t.nodes.new(kind)
        for k, v in kw.items():
            if hasattr(n, k): setattr(n, k, v)
            else: n.inputs[k].default_value = v
        for to, src in dict(links).items():
            self.t.links.new(src, n.inputs[to])
        return n

    def set(self, **kw):
        for k, v in kw.items():
            socket = self.bsdf.inputs[k.replace('_', ' ')]
            if isinstance(v, bpy.types.NodeSocket): self.t.links.new(v, socket)
            else: socket.default_value = v

    def noise(self, scale, detail=6, rough=.6, lo=.4, hi=.6, stretch=None):
        co = self.add('ShaderNodeTexCoord').outputs['Object']
        if stretch:
            co = self.add('ShaderNodeVectorMath', {0: co}, operation='MULTIPLY')
            co.inputs[1].default_value = stretch
            co = co.outputs[0]
        n = self.add('ShaderNodeTexNoise', {'Vector': co}, Scale=scale, Detail=detail, Roughness=rough)
        return self.ramp(n.outputs[0], lo, hi), n.outputs[0]

    def ramp(self, src, lo, hi, a=0, b=1):
        n = self.add('ShaderNodeMapRange', {0: src})
        for i, v in enumerate((lo, hi, a, b)):
            n.inputs[i + 1].default_value = v
        return n.outputs[0]

    def mix(self, k, a, b):
        n = self.add('ShaderNodeMix', {0: k} if isinstance(k, bpy.types.NodeSocket) else {}, data_type='RGBA')
        if not isinstance(k, bpy.types.NodeSocket): n.inputs[0].default_value = k
        for i, c in ((6, a), (7, b)):
            if isinstance(c, bpy.types.NodeSocket): self.t.links.new(c, n.inputs[i])
            else: n.inputs[i].default_value = (*linear(c), 1)
        return n.outputs[2]

    def bump(self, src, strength, distance=.02):
        n = self.add('ShaderNodeBump', {'Height': src}, Strength=strength, Distance=distance)
        self.set(Normal=n.outputs[0])


def worn(name, color, metal=0.0, rough=.5, dirt=0x1c1610, dirty=.5, edge=None, grain=60, bump=.25, streak=None, coat=0.0):
    """Paint, metal or plastic that has been outside for months: grime in patches, scuffs, and rubbed edges."""
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    n = Nodes(name)
    grime, _ = n.noise(2.6, 9, .68, .62 - dirty * .3, .78 - dirty * .2)
    scuff, fine = n.noise(grain * .35, 5, .7, .5, .72, streak)
    col = n.mix(n.ramp(scuff, 0, 1, 0, .35), color, dirt)
    col = n.mix(n.ramp(grime, 0, 1, 0, .85), col, dirt)
    if edge is not None:
        # Where a rounded version of the shape would face another way, there is an edge to rub.
        round_, flat = n.add('ShaderNodeBevel', Radius=.018).outputs[0], n.add('ShaderNodeNewGeometry').outputs['Normal']
        same = n.add('ShaderNodeVectorMath', {0: round_, 1: flat}, operation='DOT_PRODUCT').outputs['Value']
        rub = n.add('ShaderNodeMath', {0: n.ramp(same, .995, .93), 1: n.ramp(fine, .35, .6)}, operation='MULTIPLY').outputs[0]
        col = n.mix(rub, col, edge)
    n.set(Base_Color=col, Metallic=metal, Roughness=n.ramp(grime, 0, 1, rough, min(1, rough + .35)), Coat_Weight=coat)
    n.bump(fine, bump)
    return n.m


def glowing(name, color, strength):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    n = Nodes(name)
    n.set(Base_Color=(*linear(color), 1), Emission_Color=(*linear(color), 1), Emission_Strength=strength)
    return n.m


def glass(name, color=0xffffff, rough=.03):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    n = Nodes(name)
    n.set(Base_Color=(*linear(color), 1), Transmission_Weight=1.0, Roughness=rough, IOR=1.45)
    return n.m


BRASS = lambda: worn('brass', 0xd09a45, 1, .24, 0x4a2c10, .35, 0xf6d48c)
COPPER = lambda: worn('copper', 0xc26a3e, 1, .26, 0x3a1a0e, .3, 0xf0a77a)
LEAD = lambda: worn('lead', 0x7d8084, 1, .45, 0x25262a, .4)
STEEL = lambda: worn('steel', 0x9da3a8, 1, .32, 0x4a3220, .45, 0xe0e4e8)
DARK = lambda: worn('dark', 0x3a3d42, 1, .38, 0x15110d, .4, 0x9ea3a8)
BLACK = lambda: worn('black', 0x24262a, 0, .5, 0x4a4236, .4, 0x6a6a6a)
RUST = lambda: worn('rusty', 0x6b4a36, .7, .6, 0x71351a, .8, 0xa9a9a6, bump=.6)
RUBBER = lambda: worn('sole', 0xb4ab98, 0, .8, 0x3a3024, .6)
TAPE = lambda: worn('tape', 0x7c7f80, 0, .42, 0x2c2a26, .4, streak=(1, 8, 1), bump=.4)
WOOD = lambda: worn('timber', 0x7a5232, 0, .6, 0x21140b, .5, 0xa9845c, streak=(1, 9, 9), bump=.5)
CLOTH = lambda name, color: worn('cloth ' + name, color, 0, .92, 0x1f1a13, .55, grain=220, bump=.5)
GORE = lambda: worn('gore', 0x5e0c0a, 0, .16, 0x1c0302, .55, grain=40, bump=.5, coat=.6)
FLESH = lambda: worn('flesh', 0x8c211b, 0, .24, 0x3a0807, .5, 0xb2675a, grain=30, bump=.5, coat=.5)


# ---------------------------------------------------------------- shapes


def link(name, me, m=Matrix.Identity(4)):
    ob = bpy.data.objects.new(name, me)
    ob.matrix_world = m
    bpy.context.scene.collection.objects.link(ob)
    return ob


def place(x=0, y=0, z=0, r=(0, 0, 0), s=1.0):
    return Matrix.Translation((x, y, z)) @ rot(*r).to_4x4() @ Matrix.Scale(s, 4)


def make(p, material, m=Matrix.Identity(4), smooth=42):
    """Turns a Part into an object."""
    me = bpy.data.meshes.new('piece')
    me.from_pydata([tuple(v) for v in p.v], [], p.f)
    for f in me.polygons:
        f.use_smooth = True
    me.set_sharp_from_angle(angle=math.radians(smooth))
    me.materials.append(material)
    return link('piece', me, m)


def soft(p, material, m=Matrix.Identity(4), voxel=.022, fold=None, relax=3):
    """Fuses overlapping shapes into one body and creases it. `fold(p)` is how far each point moves outward."""
    ob = make(p, material, m)
    mod = ob.modifiers.new('fuse', 'REMESH')
    mod.mode, mod.voxel_size, mod.use_smooth_shade = 'VOXEL', voxel, True
    mod = ob.modifiers.new('relax', 'SMOOTH')
    mod.factor, mod.iterations = .5, relax
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    ob.modifiers.clear()
    ob.data = me
    if fold:
        for v, n in [(v, v.normal.copy()) for v in me.vertices]:
            v.co += n * fold(v.co)
        me.update()
    if not me.materials:
        me.materials.append(material)
    return ob


def crease(scale=4, depth=.03, seed=0.0):
    def fold(p):
        q = Vector((p.x, p.y, p.z)) * scale + Vector((seed, seed * 2, 0))
        return (.5 - abs(noise.noise(q + noise.noise_vector(q * .6) * .7)) * 2) * depth + noise.noise(q * 4) * depth * .25
    return fold


def spun(profile, material, m=Matrix.Identity(4), axis='y', sides=48):
    return make(Part().lathe(profile, 0, axis=axis, sides=sides), material, m, 35)


def words(text, size, material, m, depth=.004):
    cu = bpy.data.curves.new('words', 'FONT')
    cu.body, cu.size, cu.extrude, cu.align_x, cu.align_y = text, size, depth, 'CENTER', 'CENTER'
    cu.materials.append(material)
    return link('words', cu, m)


def picture(name, pixels, alpha=None, rough=.8, glow=0.0):
    """A material from an array of colours, top row first."""
    h, w = pixels.shape[:2]
    img = bpy.data.images.new(name, w, h, alpha=True)
    px = np.ones((h, w, 4), np.float32)
    px[..., :3] = np.clip(pixels, 0, 1)
    if alpha is not None:
        px[..., 3] = np.clip(alpha, 0, 1)
    img.pixels.foreach_set(px[::-1].ravel())
    img.pack()
    n = Nodes(name)
    tex = n.add('ShaderNodeTexImage', image=img, extension='EXTEND')
    n.set(Roughness=rough)
    if glow:
        n.set(Base_Color=(0, 0, 0, 1), Emission_Color=tex.outputs[0], Emission_Strength=glow, Specular_IOR_Level=0.0)
    else:
        n.set(Base_Color=tex.outputs[0], Specular_IOR_Level=.2)
    if alpha is not None:
        n.set(Alpha=tex.outputs[1])
    return n.m


def sheet(w, h, material, m, bend=None, cells=60):
    """A flat picture, or a crumpled one: `bend(x, y)` lifts each point."""
    xs, ys = np.linspace(-w / 2, w / 2, cells + 1), np.linspace(-h / 2, h / 2, cells + 1)
    v = [(x, y, bend(x, y) if bend else 0) for y in ys for x in xs]
    k = cells + 1
    f = [(j * k + i, j * k + i + 1, (j + 1) * k + i + 1, (j + 1) * k + i) for j in range(cells) for i in range(cells)]
    me = bpy.data.meshes.new('sheet')
    me.from_pydata(v, [], f)
    uv = me.uv_layers.new(name='uv')
    for p in me.polygons:
        p.use_smooth = True
        for li, vi in zip(p.loop_indices, p.vertices):
            uv.data[li].uv = (v[vi][0] / w + .5, v[vi][1] / h + .5)
    me.materials.append(material)
    return link('sheet', me, m)


GRID = np.meshgrid(np.linspace(-1, 1, 512), np.linspace(1, -1, 512))


def cloud(scale, seed=0.0, octaves=4):
    """Smooth noise over the 512 x 512 grid, about -1 to 1."""
    r, out = np.random.default_rng(int(seed * 10) + 5), np.zeros((512, 512))
    for o in range(octaves):
        k = int(scale * 2 ** o) + 2
        g = r.standard_normal((k + 1, k + 1))
        t = np.linspace(0, k - 1e-6, 512)
        i, u = t.astype(int), t % 1
        u = u * u * (3 - 2 * u)
        rows = g[:, i] * (1 - u) + g[:, i + 1] * u
        out += (rows[i] * (1 - u[:, None]) + rows[i + 1] * u[:, None]) * .5 ** o
    return out / 1.4


def ease(a, lo, hi):
    t = np.clip((a - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def ink(img, k, color):
    return img + (np.array(color) - img) * np.clip(k, 0, 1)[..., None]


def stroke(points, width):
    """How strongly a line through the points covers each pixel."""
    x, y = GRID
    best = np.full_like(x, 9)
    for (ax, ay), (bx, by) in zip(points, points[1:]):
        dx, dy = bx - ax, by - ay
        t = np.clip(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy + 1e-9), 0, 1)
        best = np.minimum(best, np.hypot(x - ax - t * dx, y - ay - t * dy))
    return 1 - ease(best, width * .6, width)


def blood(x, y, size, seed=1.0, z=.006):
    """A wet splash on whatever lies at height z."""
    gx, gy = GRID
    d = np.hypot(gx, gy) + cloud(3, seed) * .3 + cloud(9, seed + 3) * .12
    drops = ease(cloud(26, seed + 7, 2), 1.15, 1.35) * (np.hypot(gx, gy) < .92)
    a = np.maximum(1 - ease(d, .5, .56), drops)
    col = ink(np.ones((512, 512, 3)) * (.4, .02, .015), ease(d, .1, .5), (.22, .01, .008))
    sheet(size * 2, size * 2, picture(f'blood{seed}{x}{y}', col, a, .34), place(x, y, z), cells=1)


def flame(x, y, w, h, z=.3, seed=1.0, strength=9.0, turn=0.0):
    gx, gy = GRID
    v = (gy + 1) / 2
    u = gx + (cloud(3, seed) * .5 + cloud(7, seed + 2) * .25) * v
    body = np.clip(1 - np.abs(u) / (.62 * np.sqrt(np.clip(v * 6, 0, 1)) * (1 - v) ** .55 + 1e-3), 0, 1)
    k = body * (1 - v * .45) * (1 + cloud(6, seed + 5) * .35)
    col = np.stack([ease(k, 0, .3), ease(k, .02, .9) * .74 + .08, ease(k, .5, 1.2) * .2], -1)
    ob = sheet(w, h, picture(f'flame{seed}', col, ease(k, .03, .4) * .92, glow=strength), place(x, y, z, (0, 0, turn)), cells=1)
    ob.visible_shadow = False


def cartridge(m, kind='pistol', tip=None, live=True):
    """One round pointing up y, about 1 long for a rifle and .62 for a pistol. Spent ones have no bullet."""
    if kind == 'pistol':
        case = [(-.31, .001), (-.31, .115), (-.305, .122), (-.285, .122), (-.278, .102), (-.262, .102), (-.25, .121), (.1, .119), (.106, .114)]
        nose = [(.1, .112), (.14, .112), (.2, .1), (.25, .078), (.285, .048), (.3, .02), (.303, .001)]
    else:
        case = [(-.5, .001), (-.5, .098), (-.495, .104), (-.475, .104), (-.468, .086), (-.45, .086), (-.436, .104), (.1, .098), (.17, .064), (.25, .063), (.254, .058)]
        nose = [(.25, .057), (.29, .057), (.36, .047), (.43, .03), (.48, .013), (.5, .004), (.501, .001)]
    if not live:
        top, r = case[-1]
        case += [(top, r - .012), (0, r - .014), (0, .001)]
    spun(case, BRASS(), m)
    if live:
        spun(nose, tip or COPPER(), m)
    base = -.31 if kind == 'pistol' else -.5
    spun([(base - .001, .001), (base - .001, .034), (base + .004, .036)], COPPER(), m, sides=24)


def lying(x, y, turn, s=1.0, lift=.12, kind='pistol', tilt=0, **kw):
    """A round lying on the street. `turn` is the way it points, 0 is up the picture."""
    cartridge(place(x, y, lift * s, (tilt, 0, 0), s) if not turn else Matrix.Translation((x, y, lift * s)) @ rot(0, 0, turn).to_4x4() @ rot(tilt).to_4x4() @ Matrix.Scale(s, 4), kind, **kw)


def model(name, m):
    """One of the game's own models, brought into this scene's axes."""
    src = bpy.data.objects[name]
    # Parts that glow to be found on a dark street would bleach out this close.
    for mat in src.data.materials:
        for node in mat.node_tree.nodes if mat and mat.node_tree else ():
            if node.type == 'BSDF_PRINCIPLED':
                node.inputs['Emission Strength'].default_value = min(node.inputs['Emission Strength'].default_value, .12)
    ob = link(name + ' shown', src.data, m @ TO_BLENDER.inverted().to_4x4())
    ob.color = src.color
    return ob


def modelled(name):
    """The gun of the game, made by art/pistol.py or art/guns.py, or the plain one of art/weapons.py when that is missing."""
    folder = os.path.abspath(os.path.join(HERE, '..', 'src', 'assets', 'models', 'pistol' if name == 'pistol' else f'gun-{name}'))
    file, key = os.path.join(folder, 'pistol.glb' if name == 'pistol' else 'gun.glb'), name + ' modelled'
    if key in bpy.data.objects: return bpy.data.objects[key]
    if not os.path.exists(file): return bpy.data.objects[name]
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=file)
    parts = [o for o in bpy.data.objects if o not in before and o.type == 'MESH']
    for o in parts:
        o.data.transform(o.matrix_world); o.matrix_world = Matrix.Identity(4)
    bpy.ops.object.select_all(action='DESELECT')
    for o in parts: o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    if len(parts) > 1: bpy.ops.object.join()
    ob = parts[0]; ob.name = key; ob.hide_render = True
    # As src/assets/guns.ts reads them: the lack of metal in the alpha of the colours, and two slopes and the roughness in the relief.
    m = bpy.data.materials.new(key); m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    def picture(file, space):
        t = n.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(os.path.join(folder, file))
        t.image.alpha_mode, t.image.colorspace_settings.name = 'CHANNEL_PACKED', space
        return t
    skin, relief, rgb, xyz, bump, metal = picture('skin.webp', 'sRGB'), picture('relief.webp', 'Non-Color'), n.new('ShaderNodeSeparateColor'), n.new('ShaderNodeCombineColor'), n.new('ShaderNodeNormalMap'), n.new('ShaderNodeMath')
    face = next(q for q in n if q.type == 'BSDF_PRINCIPLED')
    metal.operation, metal.use_clamp = 'MULTIPLY_ADD', True
    metal.inputs[1].default_value, metal.inputs[2].default_value = -2, 2
    l.new(skin.outputs['Color'], face.inputs['Base Color']); l.new(skin.outputs['Alpha'], metal.inputs[0]); l.new(metal.outputs[0], face.inputs['Metallic'])
    l.new(relief.outputs['Color'], rgb.inputs[0]); l.new(rgb.outputs[2], face.inputs['Roughness'])
    flip = n.new('ShaderNodeMath'); flip.operation = 'SUBTRACT'; flip.inputs[0].default_value = 1
    l.new(rgb.outputs[0], xyz.inputs[0]); l.new(rgb.outputs[1], flip.inputs[1]); l.new(flip.outputs[0], xyz.inputs[1]); xyz.inputs[2].default_value = 1
    l.new(xyz.outputs[0], bump.inputs['Color']); l.new(bump.outputs[0], face.inputs['Normal'])
    ob.data.materials.clear(); ob.data.materials.append(m)
    return ob


def gun(name, size, turn=0.0, x=0.0, y=0.0, z=.16, roll=0.0):
    """A gun lying on its side with the barrel to the right."""
    ob = modelled(name)
    spots = [TO_BLENDER.inverted() @ v.co for v in ob.data.vertices]
    lo, hi = [min(v[a] for v in spots) for a in range(3)], [max(v[a] for v in spots) for a in range(3)]
    s = size / (hi[2] - lo[2])
    middle = Matrix.Translation(-Vector([(a + b) / 2 for a, b in zip(lo, hi)]))
    side = Matrix(((0, 0, 1), (0, 1, 0), (-1, 0, 0))).to_4x4()  # forward becomes right
    return model(ob.name, Matrix.Translation((x, y, z)) @ rot(roll, 0, turn).to_4x4() @ Matrix.Scale(s, 4) @ side @ middle)


def magazine(m, rounds=2, height=1.2):
    body = Part()
    body.sweep([(math.sin(i / 8 * .5) * .12 - .02, -i / 8 * height, 0) for i in range(9)], [(-.22, -.09), (.22, -.09), (.22, .09), (-.22, .09)], 0, up=(0, 0, 1))
    make(body, DARK(), m)
    ribs = Part()
    for i in range(3):
        ribs.box(.035, height * .72, .02, -.1 + i * .1, -height * .52, .095, 0, bevel=.006, r=(0, 0, 2))
    ribs.box(.5, .08, .24, .06, -height - .01, 0, 0, bevel=.02)
    make(ribs, BLACK(), m)
    for i in range(rounds):
        cartridge(m @ place(.0, .06 + i * .07, 0, (0, 0, -84), .62), 'rifle')


# ---------------------------------------------------------------- the pictures

ICONS = {}


def icon(fn):
    ICONS[fn.__name__] = fn
    return fn


@icon
def hollow_points():
    def hollow(x, y, turn, s):
        m = Matrix.Translation((x, y, .125 * s)) @ rot(0, 0, turn).to_4x4() @ rot(16).to_4x4() @ Matrix.Scale(s, 4)
        case = [(-.31, .001), (-.31, .115), (-.305, .122), (-.285, .122), (-.278, .102), (-.262, .102), (-.25, .121), (.06, .119), (.066, .114)]
        spun(case, BRASS(), m)
        p = Part().lathe([(.06, .112), (.14, .112), (.2, .103), (.25, .088), (.262, .078), (.256, .062), (.2, .046), (.12, .03), (.11, .001)], 0, axis='y', sides=48)
        for v in p.v:  # six cuts, so it opens like a flower
            if v.y > .17:
                v.x, v.z = (c * (1 - .16 * max(0, math.cos(math.atan2(v.x, v.z) * 6)) ** 6 * (v.y - .17) / .09) for c in (v.x, v.z))
        make(p, COPPER(), m)
        spun([(.13, .036), (.215, .049), (.235, .055)], LEAD(), m)
    hollow(-.02, .0, -28, 2.5)
    hollow(-.8, -.35, 24, 1.45)
    hollow(.85, .38, -70, 1.45)


@icon
def quick_trigger():
    r = np.random.default_rng(4)
    for i in range(20):
        a = i * 2.4
        d = .22 * math.sqrt(i)
        lying(math.cos(a) * d * 1.25, math.sin(a) * d * .8, r.uniform(0, 360), r.uniform(.85, 1.0), live=False, lift=.12 + (.2 if i < 8 else 0) + (.18 if i < 3 else 0), tilt=r.uniform(-14, 14))


@icon
def fast_hands():
    magazine(place(-.28, .62, .14, (0, 0, 0), 1.0))
    magazine(place(.3, -.62, .14, (0, 0, 180), 1.0))
    p = Part()
    for y, r in ((.17, 1), (-.02, -2), (-.2, 2)):
        p.box(1.06, .22, .3, .01, y, .14, 0, r=(0, 0, r), bevel=.05, segs=3)
    soft(p, TAPE(), voxel=.016, fold=lambda v: math.sin(v.y * 90 + noise.noise(v * 5) * 4) * .004 + noise.noise(v * 8) * .012)


@icon
def extended_mags():
    m = place(0, -.2, .3, (-8, 14, 0))
    spun([(-.24, .001), (-.24, .62), (-.2, .66), (.2, .66), (.24, .62), (.24, .5), (.21, .47), (.21, .2), (.25, .17), (.25, .001)], DARK(), m, 'z', 64)
    ribs = Part()
    for i in range(12):
        a = i / 12 * math.tau
        ribs.box(.05, .2, .035, math.sin(a) * .34, math.cos(a) * .34, .215, 0, r=(0, 0, -math.degrees(a)), bevel=.012)
    ribs.cyl(.07, .07, .06, 0, 0, .27, 0, r=(90, 0, 0), sides=6)
    make(ribs, BLACK(), m)
    neck = Part().box(.46, .5, .3, 0, .78, 0, 0, bevel=.03).box(.5, .06, .34, 0, .66, 0, 0, bevel=.015)
    make(neck, DARK(), m)
    for i in range(2):
        cartridge(m @ place(.02, 1.08 + i * .07, 0, (0, 0, -88), .66), 'rifle')
    lying(-1.05, .55, 30, .7, kind='rifle'); lying(1.05, -.6, 160, .7, kind='rifle'); lying(1.12, .5, 80, .7, kind='rifle')


@icon
def steady_grip():
    x, y = GRID
    d = np.hypot(x, y)
    img = np.ones((512, 512, 3)) * (.62, .55, .42)
    img = ink(img, ease(-d, -.86, -.855), (.035, .035, .04))
    for i in range(1, 7):
        img = ink(img, 1 - ease(np.abs(d - i * .14), .004, .009), (.62, .55, .42) if d.max() else 0)
    img = ink(img, 1 - ease(d, .125, .13), (.5, .05, .03))
    img = ink(img, ease(cloud(4, 2), .2, 1.1) * .55, (.2, .13, .07))
    holes = [(.02, .03), (-.07, -.03), (.06, -.07), (-.03, .1), (.11, .05), (-.5, .42)]
    r = np.random.default_rng(3)
    for hx, hy in holes:
        e = np.hypot(x - hx, y - hy) + cloud(30, hx + 2, 2) * .008
        img = ink(img, 1 - ease(e, .055, .075), (.75, .68, .55))
        img = ink(img, 1 - ease(e, .034, .044), (.004, .004, .004))
    bend = lambda u, v: .05 + noise.noise(Vector((u * 1.6, v * 1.6, 3))) * .09 + abs(noise.noise(Vector((u * 3, v * 3, 9)))) * .05 + max(0, u + v - .9) ** 2 * .9
    sheet(1.95, 1.95, picture('target', img * .8, rough=.9), place(-.05, 0, .03, (0, 0, 7)), bend)
    lying(1.05, -.5, 40, .8); lying(-1.12, -.62, -60, .8, live=False)


@icon
def cactus():
    """A cactus in a rusty tin, with blood on the spines."""
    m = place(-.02, -.62, .5, (0, 0, -7), .98)
    spun([(-.32, .001), (-.32, .3), (-.3, .325), (-.27, .3), (-.16, .305), (-.14, .32), (-.12, .305), (0, .305), (.02, .32), (.04, .305), (.17, .3), (.2, .33), (.22, .315), (.2, .28), (.1, .27), (.1, .001)],
         worn('tin', 0x8a8378, .9, .42, 0x4a2410, .9), m)
    skin = worn('cactus skin', 0x4c6b34, 0, .55, 0x4a3a1c, .45, bump=.35)
    arms = [([(0, .1, 0), (.01, .5, .02), (0, .95, .02), (0, 1.2, 0)], .27, 14),
            ([(.16, .5, .02), (.46, .54, .05), (.56, .72, .06), (.57, .98, .04)], .135, 10),
            ([(-.16, .66, .02), (-.42, .7, .06), (-.51, .85, .07), (-.51, 1.12, .05)], .12, 10)]
    spines, red = Part(), Part()
    for path, r, ribs in arms:
        pts = [Vector(p) for p in path]
        # A smooth curve through the points, with the ribs running along it.
        line = []
        for i in range(len(pts) - 1):
            a, b, c, d = pts[max(i - 1, 0)], pts[i], pts[i + 1], pts[min(i + 2, len(pts) - 1)]
            for k in range(8):
                t = k / 8
                line.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
        line.append(pts[-1])
        end = (pts[-1] - line[-2]).normalized()
        line += [line[-1] + end * r * math.sin(k * math.pi / 12) for k in range(1, 7)]
        n, sides, body, side = len(line), ribs * 6, Part(), Vector((1, 0, 0))
        rings = []
        for i, p in enumerate(line):
            along = (line[min(i + 1, n - 1)] - line[max(i - 1, 0)]).normalized()
            side = (side - along * side.dot(along)).normalized()
            up = along.cross(side)
            cap = math.cos(max(0, i - (n - 7)) * math.pi / 12) if i >= n - 7 else 1
            ring = []
            for j in range(sides):
                a = j / sides * math.tau
                out = side * math.cos(a) + up * math.sin(a)
                ring.append(p + out * r * max(cap, .02) * (.86 + .14 * abs(math.cos(a * ribs / 2)) ** .7))
            rings.append(ring)
            if i % 2 == 0 and i < n - 1:
                for j in range(ribs):
                    a = j / ribs * math.tau
                    out = side * math.cos(a) + up * math.sin(a)
                    if out.z < -.25 or p.y < .4:  # Behind it, or inside the tin.
                        continue
                    root = p + out * r * max(cap, .02)
                    for k in range(5):
                        seed = Vector((i * 1.7 + k * 3.1, j * 2.3, r * 40))
                        way = (out + along * noise.noise(seed) * 1.5 + side.cross(out) * noise.noise(seed + Vector((9, 4, 2))) * 1.5 + end * .25 * (cap < 1)).normalized()
                        long = .13 + .08 * noise.noise(seed + Vector((3, 8, 1)))
                        bloody = noise.noise(root * 2.6 + Vector((4, 0, 2))) > .2
                        (red if bloody else spines).limb([(*root, .0075), (*(root + way * long * .6), .005), (*(root + way * long), .0008)], 0, sides=5)
        body.v += [v for ring in rings for v in ring]
        body.f += [(i * sides + j, i * sides + (j + 1) % sides, (i + 1) * sides + (j + 1) % sides, (i + 1) * sides + j) for i in range(n - 1) for j in range(sides)]
        make(body, skin, m, 60)
    make(spines, worn('spine', 0xe0cd9c, 0, .4, dirty=.1), m)
    make(red, worn('red spine', 0x8a0f0a, 0, .2, dirty=.1), m)
    blood(.62, -.55, .42, 5)


@icon
def thick_skin():
    def shape(v):
        v = Vector((v.x * .62, v.y * .74, v.z * .5))
        v.x *= 1 + v.y * .42
        v.x += (v.y + .2) ** 2 * -.12
        return v
    p = Part().lump(shape, 0, (0, -.12, .42), (0, 0, 16), sub=4)
    p.lump(lambda v: Vector((v.x * .3, v.y * .26, v.z * .32)), 0, (-.36, .42, .45), sub=3)
    p.lump(lambda v: Vector((v.x * .3, v.y * .24, v.z * .3)), 0, (.4, .34, .42), sub=3)
    p.limb([(-.05, .2, .5, .2), (-.02, .58, .52, .17), (.12, .8, .5, .15), (.34, .84, .44, .13), (.52, .7, .36, .12)], 0, sides=16)
    p.limb([(.1, .2, .66, .16), (-.18, .52, .7, .14), (-.44, .68, .62, .12)], 0, sides=16)
    p.limb([(-.42, .3, .36, .12), (-.46, .72, .34, .1), (-.44, .92, .32, .1)], 0, sides=14)
    veins = Part()
    for pts in ([(-.02, .3), (.1, .02), (.06, -.3), (.16, -.62)], [(.1, .02), (.32, -.12), (.4, -.36)], [(.06, -.3), (-.2, -.42), (-.3, -.3)], [(-.02, .3), (-.3, .12), (-.46, -.08)]):
        p.limb([(x, y, .42 + .5 * math.sqrt(max(.02, 1 - (x / .66) ** 2 - ((y + .12) / .8) ** 2)), .034 - i * .006) for i, (x, y) in enumerate(pts)], 0, sides=8)
    soft(p, FLESH(), place(0, -.02, 0, (0, 0, 0), .98), .02, lambda v: noise.noise(v * 5) * .03 + noise.noise(v * 16) * .008, 5)
    blood(.0, -.3, 1.25, 2)


@icon
def plate_carrier():
    p = Part()
    p.box(1.0, 1.0, .22, 0, -.22, .16, 0, bevel=.09, taper=(.84, 1), segs=4)
    p.box(.62, .42, .2, 0, .36, .16, 0, bevel=.08, segs=4)
    for m in (-1, 1):
        p.limb([(m * .27, .4, .2, .09), (m * .34, .7, .16, .095), (m * .36, .92, .1, .1)], 0, sides=12)
        p.box(.3, .5, .18, m * .56, -.38, .1, 0, bevel=.07, segs=3)
    soft(p, CLOTH('olive', 0x55593f), voxel=.02, fold=crease(5, .022))
    web = Part()
    for y in (.38, .22, .06, -.1):
        web.box(.74 if y < .2 else .56, .055, .02, 0, y, .275, 0, bevel=.006)
        for i in range(-3, 4):
            if abs(i) < 3 or y < .2: web.box(.012, .06, .024, i * .1, y, .278, 0, bevel=0)
    for m in (-1, 1):
        web.box(.13, .2, .07, m * .33, .62, .245, 0, r=(-14, 0, 0), bevel=.012)
    make(web, CLOTH('web', 0x3c3f2e))
    pouch = Part()
    for x in (-.31, 0, .31):
        pouch.box(.27, .42, .2, x, -.47, .33, 0, bevel=.05, segs=3)
        pouch.box(.285, .17, .22, x, -.31, .345, 0, bevel=.04, segs=3)
    soft(pouch, CLOTH('pouch', 0x4b4f38), voxel=.014, fold=crease(7, .012, 4))
    for x in (-.31, 0, .31):
        make(Part().box(.06, .12, .02, x, -.36, .465, 0, bevel=.006), BLACK())
    blood(.25, .05, .36, 5, .3)


@icon
def running_shoes():
    def shoe(m, seed):
        outline = [(-.78, -.2), (.55, -.2), (.86, -.14), (.92, -.02), (.8, .08), (.5, .17), (.24, .32), (.08, .52), (-.02, .58), (-.2, .53), (-.42, .5), (-.6, .6), (-.74, .56), (-.72, .3), (-.82, .1)]
        p = Part().prism(outline, .36, 0, inset=lambda y: 1 - max(0, y) * .35, bevel=.05, segs=3)
        soft(p, CLOTH('shoe', 0x7c2a22), m, .02, crease(5, .02, seed), 6)
        sole = Part().prism([(-.86, -.34), (.5, -.34), (.9, -.24), (.97, -.1), (.86, -.12), (.5, -.17), (-.4, -.16), (-.86, -.1), (-.9, -.2)], .43, 0, bevel=.03, segs=3)
        make(sole, RUBBER(), m)
        tread = Part()
        for i in range(15):
            tread.box(.05, .05, .4, -.8 + i * .105, -.35 + max(0, i - 12) * .035, 0, 0, bevel=.01)
        make(tread, BLACK(), m)
        trim = Part()
        trim.sweep([(-.5, -.08, .195), (-.3, .1, .2), (.05, .06, .2), (.4, .1, .185)], [(-.045, -.01), (.045, -.01), (.045, .02), (-.045, .02)], 0, up=(0, 0, 1))
        trim.box(.14, .3, .38, -.7, .28, 0, 0, r=(0, 0, 5), bevel=.05, segs=3)
        make(trim, worn('trim', 0xb9b2a0, 0, .7, 0x2a2118, .6), m)
        lace = Part()
        for i in range(5):
            t = i / 4
            x, y = .52 - t * .46, .2 + t * .32
            lace.limb([(x - .1, y - .13, .185, .02), (x - .02, y - .0, .2, .022), (x + .05, y + .035, .12, .022), (x + .06, y + .04, 0, .022)], 0, sides=7)
        lace.limb([(.05, .5, .2, .018), (-.1, .4, .24, .018), (-.16, .2, .24, .018), (-.05, .08, .23, .016)], 0, sides=7)
        make(lace, CLOTH('lace', 0xc9c0ab), m)
    shoe(place(-.04, -.1, .26, (12, -10, 12), 1.22), 1)
    blood(.75, -.62, .4, 4)


@icon
def long_reach():
    path = [(-.36, .72, .22), (-.36, .1, .22)] + [(-.36 * math.cos(a), .1 - .42 * math.sin(a), .22) for a in np.linspace(.2, PI - .2, 13)] + [(.36, .1, .22), (.36, .72, .22)]
    box = [(-.17, -.15), (.17, -.15), (.17, .15), (-.17, .15)]
    m = place(-.02, -.12, 0, (0, 0, -20), 1.12)
    make(Part().sweep(path, box, 0, up=(0, 0, 1)), worn('red paint', 0x9c1d16, .1, .42, 0x2c1510, .5, 0xb9b2a8, bump=.4), m, 50)
    ends = Part()
    for x in (-.36, .36):
        ends.box(.35, .24, .31, x, .8, .22, 0, bevel=.015)
    make(ends, STEEL(), m)
    nails = Part()
    r = np.random.default_rng(8)
    for i in range(22):
        x, a = (-.36, .36)[i % 2] + r.uniform(-.17, .17), r.uniform(-38, 38)
        y, z = .92 + r.uniform(.05, .16), r.uniform(.1, .42)
        nails.cyl(.014, .014, .36, x, y, z, 0, r=(r.uniform(-20, 20), 0, a), sides=8)
        top = rot(0, 0, a) @ Vector((0, .18, 0))
        nails.cyl(.034, .034, .016, x + top.x, y + top.y, z, 0, r=(0, 0, a), sides=10)
    make(nails, RUST(), m)
    cartridge(m @ place(.02, .98, .3, (0, 0, 84), .7), 'rifle')
    lying(-1.0, .45, -50, .7); lying(1.05, -.5, 20, .7)


@icon
def street_smarts():
    x, y = GRID
    img = np.ones((512, 512, 3)) * (.56, .5, .36)
    r = np.random.default_rng(12)
    for i in range(9):
        a = -1 + i * .25 + r.uniform(-.04, .04)
        img = ink(img, stroke([(a, -1), (a + .1, 1)], .02), (.8, .76, .64))
        img = ink(img, stroke([(-1, a), (1, a - .14)], .02), (.8, .76, .64))
    img = ink(img, stroke([(-1, .3), (-.2, .1), (.3, -.5), (.6, -1)], .07), (.25, .34, .38))
    img = ink(img, stroke([(-1, -.6), (1, .55)], .035), (.72, .46, .14))
    for f in (-.34, .33):
        img = img * (1 - (stroke([(f, -1), (f, 1)], .02) * .35)[..., None])
    img = ink(img, ease(cloud(3, 4), .3, 1.2) * .6, (.16, .1, .05))
    red = (.42, .02, .015)
    img = ink(img, stroke([(-.8, .75), (-.55, .4), (-.62, .1), (-.25, -.2)], .022) * .9, red)
    img = ink(img, 1 - ease(np.abs(np.hypot(x - .62, (y - .62) * 1.1) - .17 + cloud(4, 6) * .008), .014, .026), red)
    img = ink(img, np.maximum(stroke([(-.9, .85), (-.7, .65)], .026), stroke([(-.7, .87), (-.9, .63)], .026)), red)
    bend = lambda u, v: .06 + abs((u * 1.0 / .44 + 1) % 2 - 1) * .07 + noise.noise(Vector((u * 2, v * 2, 1))) * .05
    sheet(2.5, 1.9, picture('map', img * .75, rough=.92), place(0, 0, .03, (0, 0, -9)), bend)
    m = place(.12, -.12, .16, (0, 0, 12))
    spun([(0, .001), (0, .56), (.02, .6), (.14, .6), (.18, .57), (.18, .52), (.08, .5), (.08, .001)], BRASS(), m, 'z', 64)
    face = np.ones((512, 512, 3)) * (.62, .57, .45)
    d, ang = np.hypot(x, y), np.arctan2(x, y)
    for k, w, lo in ((72, .012, .88), (24, .03, .82), (8, .05, .76)):
        tick = np.abs((ang * k / math.tau + .5) % 1 - .5) * math.tau / k * d
        face = ink(face, (1 - ease(tick, w * .3, w * .5)) * (d > lo) * (d < .95), (.04, .035, .03))
    for k in range(4):
        a = k * PI / 2
        tip, side = np.array((math.sin(a), math.cos(a))), np.array((math.cos(a), -math.sin(a)))
        along, off = x * tip[0] + y * tip[1], np.abs(x * side[0] + y * side[1])
        face = ink(face, (along > 0) * (off < (.7 - along) * .17), (.12, .1, .08))
    face = ink(face, ease(cloud(4, 8), .3, 1.3) * .5, (.2, .13, .07))
    sheet(1.0, 1.0, picture('dial', face * .85, (d < 1) * 1.0), m @ place(0, 0, .09), cells=1)
    make(Part().prism([(-.05, 0), (.05, 0), (0, .4)], .012, 0), worn('needle', 0xb0221a, .2, .3, 0x300806, .2), m @ place(0, 0, .125, (0, 0, -34)))
    make(Part().prism([(.05, 0), (-.05, 0), (0, -.4)], .012, 0), STEEL(), m @ place(0, 0, .125, (0, 0, -34)))
    spun([(.1, .04), (.15, .035), (.155, .001)], BRASS(), m, 'z')
    make(Part().limb([(math.sin(a) * .13, .73 + math.cos(a) * .13, .06, .025) for a in np.linspace(0, math.tau, 24)], 0, sides=8), BRASS(), m)


@icon
def padded_jacket():
    p = Part()
    p.box(1.06, 1.3, .34, 0, -.1, .2, 0, bevel=.13, taper=(.92, 1), segs=4)
    p.box(.62, .24, .36, 0, .6, .22, 0, bevel=.1, segs=4)
    for m in (-1, 1):
        p.limb([(m * .38, .42, .2, .22), (m * .68, .2, .2, .21), (m * .84, -.2, .2, .18), (m * .88, -.62, .2, .15)], 0, sides=18)
    def fold(v):
        side = abs(v.x) > .5 + .03 * noise.noise(v * 4)
        along = (v.y * .92 - abs(v.x) * .3) if side else v.y + noise.noise(v * 3) * .02
        puff = abs(math.sin(along * PI / .2))
        return (puff ** .5 - .7) * .055 + noise.noise(v * 7) * .02 - .03 * max(0, 1 - abs(v.x) / .03) * (v.z > .2) + noise.noise(v * 22) * .006
    soft(p, worn('nylon', 0x2c3e4c, 0, .46, 0x1a1510, .5, grain=130, bump=.3), place(0, .0, 0, (0, 0, -5)), .018, fold, 5)
    m = place(0, 0, 0, (0, 0, -5))
    zipper = Part()
    for i in range(46):
        zipper.box(.045, .016, .02, 0, -.72 + i * .028, .375, 0, bevel=0)
    zipper.box(.05, .1, .02, .01, .47, .4, 0, r=(0, 0, 14), bevel=.008)
    make(zipper, STEEL(), m)
    collar = Part()
    collar.limb([(math.sin(a) * .27, .68 + math.cos(a) * .12, .3 + math.cos(a) * -.04, .075) for a in np.linspace(-2.5, 2.5, 18)], 0, sides=12)
    soft(collar, CLOTH('collar', 0x6e614c), m, .016, lambda v: noise.noise(v * 26) * .02)
    patch = Part()
    patch.box(.3, .1, .03, -.29, -.12, .385, 0, r=(0, 0, 4), bevel=.01); patch.box(.3, .1, .03, -.27, -.03, .385, 0, r=(0, 0, -3), bevel=.01)
    make(patch, TAPE(), m)
    blood(.36, .2, .3, 9, .42)


@icon
def full_metal_jacket():
    def plate(m, seed):
        hole, rim, n = .2, [], 40
        p, r = Part(), np.random.default_rng(seed)
        rows = []
        for k in range(3):
            row = []
            for i in range(n):
                a = i / n * math.tau
                if k == 2:
                    c, s = math.cos(a), math.sin(a)
                    q = .82 / max(abs(c), abs(s))
                    row.append((c * q, s * q, 0))
                else:
                    d = hole + k * .16
                    row.append((math.cos(a) * d, math.sin(a) * d, .07 * (1 - k)))
            rows.append(row)
        p.sheet(rows, 0, closed=True, away=lambda c: Vector((0, 0, 1)))
        p.sheet([[(x, y, z - .07) for x, y, z in row] for row in rows], 0, closed=True, away=lambda c: Vector((0, 0, -1)))
        p.sheet([rows[2], [(x, y, z - .07) for x, y, z in rows[2]]], 0, closed=True, away=lambda c: Vector((c.x, c.y, 0)))
        make(p, RUST(), m, 30)
        torn = Part()
        for i in range(9):  # steel peeled open by the bullet
            a, w = i / 9 * math.tau + r.uniform(-.1, .1), .36
            q = lambda b, d, z: (math.cos(b) * d, math.sin(b) * d, z)
            tall = r.uniform(.2, .34)
            row = [[q(a - w, .235, .05), q(a, .235, .05), q(a + w, .235, .05)], [q(a - w * .6, .22, .05 + tall * .55), q(a, .2, .05 + tall * .5), q(a + w * .6, .22, .05 + tall * .55)], [q(a - .03, .3, .05 + tall)] * 3]
            torn.sheet(row, 0, away=lambda c: Vector((-c.x, -c.y, .1)))
            torn.sheet([[(x * 1.06, y * 1.06, z) for x, y, z in k] for k in row], 0, away=lambda c: Vector((c.x, c.y, -.1)))
        make(torn, STEEL(), m, 60)
        for x in (-.66, .66):
            for y in (-.66, .66):
                spun([(0, .07), (.03, .065), (.05, .03), (.052, .001)], STEEL(), m @ place(x, y, 0), 'z', 20)
    plate(place(-.22, -.1, .3, (-20, 22, 4), 1.05), 2)
    nose = [(-.3, .001), (-.3, .1), (-.28, .114), (-.02, .114), (.1, .1), (.2, .07), (.27, .032), (.3, .001)]
    spun(nose, COPPER(), Matrix.Translation((.24, .2, 1.0)) @ rot(0, 0, -52).to_4x4() @ rot(24).to_4x4() @ Matrix.Scale(1.9, 4))
    spun([(-.1, .1155), (-.08, .1165), (-.05, .1165), (-.03, .1155)], DARK(), Matrix.Translation((.24, .2, 1.0)) @ rot(0, 0, -52).to_4x4() @ rot(24).to_4x4() @ Matrix.Scale(1.9, 4))


@icon
def heavy_rounds():
    lying(-.12, .02, -62, 2.15, lift=.105, kind='rifle', tip=worn('black tip', 0x2b2c30, .8, .3, 0x120e0a, .3, 0x8e8e90))
    lying(-.62, .62, -50, .72); lying(.72, -.5, -75, .72); lying(1.08, -.22, -20, .72)


@icon
def glass_cannon():
    m = Matrix.Translation((-.05, -.02, .3)) @ rot(0, 0, -48).to_4x4() @ rot(8).to_4x4() @ Matrix.Scale(1.95, 4)
    spun([(-.5, .001), (-.5, .15), (-.49, .16), (-.46, .16), (-.45, .135), (-.43, .135), (-.41, .155), (.02, .15), (.03, .143)], BRASS(), m)
    spun([(.02, .138), (.12, .138), (.24, .115), (.34, .075), (.41, .035), (.44, .012), (.442, .001)], glass('shell glass', 0xcfe4e8), m, sides=64)
    spun([(.03, .001), (.03, .06), (.14, .055), (.27, .03), (.33, .001)], glowing('core', 0xff8a18, 1.1), m)
    cracks = Part()
    r = np.random.default_rng(5)
    for k in range(9):
        a, y, pts = r.uniform(-1.1, 1.1), r.uniform(.06, .3), []
        for i in range(6):
            rad = np.interp(y, (.02, .12, .24, .34, .41), (.139, .139, .116, .076, .036))
            pts.append((math.sin(a) * rad, y, math.cos(a) * rad, .0024))
            a, y = a + r.uniform(-.3, .3), min(.4, max(.03, y + r.uniform(-.05, .06)))
        cracks.limb(pts, 0, sides=4)
    make(cracks, glowing('crack', 0xffe0c0, 1.6), m)
    shards = Part()
    for i in range(16):
        x, y, s = r.uniform(.2, 1.15), r.uniform(-.75, .75), r.uniform(.05, .15)
        shards.prism([(-s, -s * .5), (s * r.uniform(.4, 1), -s * .7), (s * r.uniform(-.2, .3), s)], .025, 0, at=(x, y, .05), r=(r.uniform(-30, 30), r.uniform(-30, 30), r.uniform(0, 360)))
    make(shards, glass('shell glass', 0xcfe4e8))


@icon
def overdrive():
    x, y = GRID
    d, ang = np.hypot(x, y), np.degrees(np.arctan2(x, y))
    face = np.ones((512, 512, 3)) * (.018, .018, .02)
    band = (d > .74) * (d < .9)
    face = ink(face, band * (ang > 62) * (ang < 132), (.62, .03, .015))
    for i in range(41):
        a = math.radians(-132 + i * 6.6)
        big = i % 5 == 0
        inner = .64 if big else .76
        p = [(math.sin(a) * inner, math.cos(a) * inner), (math.sin(a) * .89, math.cos(a) * .89)]
        face = ink(face, stroke(p, .024 if big else .01), (.8, .76, .64))
    face = ink(face, ease(cloud(4, 3), .4, 1.4) * .35, (.2, .15, .1))
    m = place(0, 0, .1, (-10, 8, 0), .93)
    spun([(0, .001), (0, .96), (.1, 1.0), (.24, .98), (.27, .93), (.24, .88), (.12, .86), (.12, .001)], STEEL(), m, 'z', 72)
    sheet(1.76, 1.76, picture('gauge', face, (d < 1) * 1.0, .5, 0), m @ place(0, 0, .125), cells=1)
    for i in range(9):
        a = math.radians(-132 + i * 33)
        hot = i > 5
        words(str(i), .17, glowing('digit hot', 0xff4a2a, 2.2) if hot else glowing('digit', 0xf2e6c8, 1.1), m @ place(math.sin(a) * .44, math.cos(a) * .44, .135))
    make(Part().prism([(-.035, -.18), (.035, -.18), (.012, .74), (-.012, .74)], .02, 0), glowing('hand', 0xff3a18, 5), m @ place(0, 0, .18, (0, 0, -112)))
    spun([(.12, .1), (.2, .09), (.22, .06), (.222, .001)], DARK(), m, 'z')
    words('RPM x1000', .085, glowing('digit', 0xf2e6c8, 1.1), m @ place(0, -.5, .135))
    r, crack = np.random.default_rng(9), Part()
    for k in range(7):
        a, px, py, pts = r.uniform(0, 6.28), -.34, .4, []
        for i in range(7):
            pts.append((px, py, .25, .0045 - i * .0005))
            px, py, a = px + math.cos(a) * .12, py + math.sin(a) * .12, a + r.uniform(-.5, .5)
            if math.hypot(px, py) > .84: break
        if len(pts) > 1: crack.limb(pts, 0, sides=4)
    make(crack, glowing('crack', 0xffe0c0, 1.6), m)


@icon
def field_medic():
    model('medkit', place(-.08, .1, .36, (52, 0, 0), 1.0) @ rot(0, -24, 0).to_4x4() @ Matrix.Scale(2.0, 4))
    p = Part()
    p.lathe([(-.3, .17), (-.29, .2), (.29, .2), (.3, .17), (.3, .06), (-.3, .06)], 0, axis='x', sides=40)
    soft(p, CLOTH('bandage', 0xb8ad96), place(.92, -.6, .2, (0, 0, 24), .85), .014, lambda v: math.sin(math.hypot(v.y, v.z) * 260) * .004 * (abs(v.x) > .27) + noise.noise(v * 12) * .01)
    blood(-.5, -.6, .55, 4)


@icon
def big_game_hunter():
    ob = bpy.data.objects['brute1']
    top = max((TO_BLENDER.inverted() @ v.co).y for v in ob.data.vertices)
    s = 3.0
    model('brute1', Matrix.Translation((.05, -(top - .26) * s, .2)) @ rot(12, -24, 3).to_4x4() @ Matrix.Scale(s, 4)).color = (.07, .08, .09, 1)
    return {'fog': True}


@icon
def scavenger():
    p = Part()
    p.box(1.0, 1.22, .5, 0, -.08, .28, 0, bevel=.16, taper=(.86, .9), segs=4)
    soft(p, CLOTH('pack', 0x55503a), voxel=.022, fold=crease(4.5, .035, 2), relax=5)
    p = Part()
    p.box(.96, .5, .5, 0, .42, .36, 0, bevel=.15, segs=4)
    soft(p, CLOTH('flap', 0x474431), voxel=.02, fold=crease(5, .03, 6), relax=4)
    p = Part()
    p.box(.62, .46, .24, 0, -.42, .58, 0, bevel=.08, segs=3); p.box(.64, .16, .26, 0, -.24, .6, 0, bevel=.06, segs=3)
    for m in (-1, 1):
        p.box(.24, .62, .32, m * .57, -.32, .26, 0, bevel=.09, segs=3)
    soft(p, CLOTH('pack', 0x55503a), voxel=.016, fold=crease(6, .02, 9))
    strap = Part()
    for x in (-.26, .26):
        strap.sweep([(x, .66, .5), (x, .5, .64), (x, .2, .645), (x, .02, .6), (x, -.12, .74), (x, -.3, .75)], [(-.035, -.01), (.035, -.01), (.035, .01), (-.035, .01)], 0, up=(0, 0, 1))
    strap.limb([(-.13, .66, .4, .03), (-.12, .84, .42, .03), (.12, .84, .42, .03), (.13, .66, .4, .03)], 0, sides=8)
    make(strap, worn('strap', 0x5a3f27, 0, .6, 0x1a120b, .5))
    for x in (-.26, .26):
        make(Part().box(.1, .08, .03, x, .08, .665, 0, bevel=.01), BRASS())
    roll = Part().lathe([(-.62, .1), (-.61, .17), (.61, .17), (.62, .1), (.6, .03)], 0, (0, .84, .26), 'x', 24)
    soft(roll, CLOTH('roll', 0x6a604a), voxel=.018, fold=crease(6, .018, 3))
    lying(-1.05, -.45, 60, .75); lying(1.06, .2, -30, .75); lying(1.12, -.62, 100, .75, kind='rifle')


@icon
def shove():
    m = place(.02, 0, .22, (-10, 16, -9), .96)
    bow = lambda x: .3 - x * x * .62
    def panel(x0, x1, y0, y1, lift, mat, n=16):
        xs = np.linspace(x0, x1, n)
        front = [[(x, y, bow(x) + lift) for x in xs] for y in (y0, y1)]
        back = [[(x, y, z - .05) for x, y, z in row] for row in front]
        p = Part().sheet(front, 0, away=lambda c: Vector((0, 0, 1))).sheet(back, 0, away=lambda c: Vector((0, 0, -1)))
        p.sheet([front[1], back[1]], 0, away=lambda c: Vector((0, 1, 0))).sheet([front[0], back[0]], 0, away=lambda c: Vector((0, -1, 0)))
        for side in (0, -1):
            p.sheet([[front[0][side], front[1][side]], [back[0][side], back[1][side]]], 0, away=lambda c: Vector((c.x, 0, 0)))
        make(p, mat, m)
    body = worn('shield', 0x2b2f35, .3, .42, 0x4a4034, .5, 0x9a9c9e, bump=.4)
    panel(-.62, .62, -.92, .92, 0, body)
    for box in ((-.62, .62, .84, .94), (-.62, .62, -.94, -.84), (-.64, -.55, -.94, .94), (.55, .64, -.94, .94)):
        panel(*box, .03, BLACK())
    panel(-.42, .42, .36, .72, .012, worn('visor', 0x6a7f88, .2, .08, 0x1c1c1a, .4, coat=1.0))
    letters = worn('letters', 0xcfcabb, 0, .6, 0x2c2822, .55)
    for i, c in enumerate('POLICE'):
        x = (-.37, -.21, -.06, .05, .19, .35)[i]
        words(c, .22, letters, m @ place(x, .1, bow(x) + .008, (0, math.degrees(math.atan(x * 1.24)), 0)))
    bolts = Part()
    for x in (-.3, .3):
        for y in (-.16, -.5):
            bolts.cyl(.04, .045, .04, x, y, bow(x) + .015, 0, r=(90, 0, 0), sides=12)
    make(bolts, STEEL(), m)
    gx, gy = GRID
    smear = ease(cloud(3, 6) + ease(cloud(14, 3), 0, 1) * .4 - np.hypot(gx * .9, gy) * 1.7 + .95, .1, .3)
    for i in range(4):  # a hand dragged down it
        smear = np.maximum(smear, stroke([(-.3 + i * .17, .55 - abs(i - 1.5) * .12), (-.36 + i * .18, -.75 + abs(i - 1) * .2)], .075) * ease(cloud(20, i + 1) + .7, 0, .6))
    sheet(.8, 1.0, picture('smear', np.ones((512, 512, 3)) * (.16, .008, .006), smear, .2), m @ place(.18, -.42, 0), lambda u, v: bow(u + .18) + .01)


@icon
def last_round():
    cartridge(Matrix.Translation((.16, -.02, .3)) @ rot(0, 0, -14).to_4x4() @ rot(20).to_4x4() @ Matrix.Scale(1.65, 4), 'rifle')
    magazine(place(-.72, .5, .12, (0, 0, -22), .82), rounds=0)
    lying(.98, .52, 115, .7, live=False, kind='rifle'); lying(1.05, -.52, 40, .7, live=False, kind='rifle'); lying(-.98, -.72, -80, .7, live=False, kind='rifle')
    blood(.2, -.4, .7, 3)
    return {'pool': True}


@icon
def gunslinger():
    gun('pistol', 1.75, 16, .05, .02)
    lying(-.98, .52, 30, .62); lying(.95, -.55, -50, .62); lying(.62, -.72, -20, .62)


@icon
def buckshot():
    def shell(m, open_end=False):
        hull = [(-.22, .19), (.5, .19), (.52, .18)] + ([(.52, .165), (.2, .165), (.2, .001)] if open_end else [(.53, .12), (.49, .05), (.48, .001)])
        spun(hull, worn('hull', 0x9a1a14, 0, .34, 0x2a0805, .4, 0xc7584a, streak=(12, 1, 12), bump=.35), m)
        spun([(-.5, .001), (-.5, .2), (-.49, .222), (-.46, .222), (-.45, .196), (-.2, .196), (-.19, .19)], BRASS(), m)
        spun([(-.501, .001), (-.501, .06), (-.49, .062)], COPPER(), m, sides=24)
    shell(Matrix.Translation((-.48, .02, .28)) @ rot(0, 0, -64).to_4x4() @ Matrix.Scale(1.25, 4), True)
    shell(Matrix.Translation((-.35, .72, .2)) @ rot(0, 0, 98).to_4x4() @ Matrix.Scale(.85, 4))
    r = np.random.default_rng(6)
    for i in range(34):
        d, a = r.uniform(0, 1) ** .7, r.uniform(-.75, .6)
        s = r.uniform(.062, .072)
        spun([(-s, .001)] + [(-math.cos(t) * s, math.sin(t) * s) for t in np.linspace(.2, PI - .2, 14)] + [(s, .001)], LEAD(), place(.18 + d * .95 * math.cos(a), .22 + d * .95 * math.sin(a), s), 'z', 24)


@icon
def bullet_hose():
    gun('smg', 1.95, 14, 0, .2, .2)
    for i in range(11):
        t = i / 10
        x, y = -1.12 + t * 2.2, -.52 + math.sin(t * PI * 1.3) * -.18 + t * .1
        turn = 4 - math.cos(t * PI * 1.3) * 24
        lying(x, y, turn, .62, lift=.13)
        make(Part().box(.19, .1, .16, 0, 0, 0, 0, bevel=.03), DARK(), place(x, y - .06, .07, (0, 0, turn)))


@icon
def skewer():
    gun('rifle', 2.35, 20, .02, .1, .17)
    for i, (x, y) in enumerate(((-.62, -.7), (-.2, -.72), (.22, -.7))):
        lying(x, y, -76 + i * 4, .72, lift=.1, kind='rifle', tip=worn('black tip', 0x2b2c30, .8, .3, 0x120e0a, .3, 0x8e8e90))
    blood(.75, -.5, .62, 6)


@icon
def dead_eye():
    m = Matrix.Translation((.12, -.05, .75)) @ rot(-24, 30, 0).to_4x4() @ Matrix.Scale(1.12, 4)
    spun([(.1, .001), (.1, .49), (.3, .5), (.33, .56), (.3, .6), (.05, .6), (-.05, .56), (-.3, .36), (-.42, .32), (-1.25, .32), (-1.35, .36), (-1.6, .42), (-1.9, .42), (-1.9, .001)], DARK(), m, 'z', 64)
    x, y = GRID
    d = np.hypot(x, y)
    lens = ink(np.zeros((512, 512, 3)), 1 - ease(d, .0, .95), (.03, .075, .09))
    red = (1, .035, .015)
    for a in ((1, 0), (0, 1)):
        lens = ink(lens, stroke([(-.88 * a[0], -.88 * a[1]), (-.16 * a[0], -.16 * a[1])], .016), red)
        lens = ink(lens, stroke([(.88 * a[0], .88 * a[1]), (.16 * a[0], .16 * a[1])], .016), red)
        for t in (-.7, -.52, -.34, .34, .52, .7):
            lens = ink(lens, stroke([(a[0] * t + a[1] * .05, a[1] * t + a[0] * .05), (a[0] * t - a[1] * .05, a[1] * t - a[0] * .05)], .012), red)
    lens = ink(lens, 1 - ease(np.abs(d - .5), .008, .018), red)
    lens = ink(lens, 1 - ease(d, .025, .04), red)
    sheet(.98, .98, picture('lens', lens, (d < 1) * 1.0, .1, 3.2), m @ place(0, 0, .2), cells=1)
    spun([(.24, .001), (.24, .49), (.27, .3), (.28, .001)], glass('lens glass', 0xd8e8ff), m, 'z', 64)
    turrets = Part()
    turrets.cyl(.13, .13, .26, 0, .42, -.82, 0, sides=20); turrets.cyl(.13, .13, .26, .42, 0, -.82, 0, r=(0, 0, 90), sides=20)
    turrets.box(.3, .3, .3, 0, 0, -.82, 0, bevel=.05)
    make(turrets, BLACK(), m)


@icon
def adrenaline():
    m = Matrix.Translation((-.02, .02, .3)) @ rot(0, 0, -52).to_4x4() @ Matrix.Scale(1.1, 4)
    spun([(-.5, .17), (.42, .17), (.46, .12), (.5, .06), (.6, .055), (.6, .04), (.49, .04), (.42, .1), (.4, .155), (-.5, .155)], glass('barrel', 0xe8f4f4), m)
    red = worn('serum', 0xa51208, 0, .1, 0x5a0502, .3, coat=1.0)
    n = red.node_tree.nodes
    bsdf = next(k for k in n if k.type == 'BSDF_PRINCIPLED')
    bsdf.inputs['Emission Color'].default_value, bsdf.inputs['Emission Strength'].default_value = (*linear(0xd01808), 1), .5
    spun([(-.2, .001), (-.2, .15), (.39, .15), (.42, .09), (.47, .001)], red, m)
    spun([(-.32, .001), (-.32, .152), (-.29, .14), (-.26, .152), (-.23, .14), (-.2, .152), (-.199, .001)], BLACK(), m)
    spun([(.58, .07), (.72, .06), (.74, .02), (1.2, .013), (1.23, .002)], STEEL(), m, sides=20)
    rod = Part()
    rod.box(.05, .62, .16, 0, -.62, 0, 0, bevel=.01); rod.box(.16, .62, .05, 0, -.62, 0, 0, bevel=.01)
    make(rod, worn('plastic', 0xb9b5a6, 0, .5, 0x3a3226, .5), m)
    spun([(-.96, .001), (-.96, .18), (-.92, .19), (-.9, .18), (-.9, .001)], worn('plastic', 0xb9b5a6, 0, .5, 0x3a3226, .5), m)
    make(Part().box(.72, .05, .2, 0, -.5, 0, 0, bevel=.02), worn('plastic', 0xb9b5a6, 0, .5, 0x3a3226, .5), m)
    marks = Part()
    for i in range(11):
        w = .5 if i % 5 == 0 else .3
        marks.limb([(math.sin(a) * .172, -.15 + i * .05, math.cos(a) * .172, .0045) for a in np.linspace(.1, .1 + w * 1.8, 8)], 0, sides=4)
    make(marks, BLACK(), m)
    blood(.78, -.52, .42, 8)
    spun([(0, .001), (0, .11), (.2, .11), (.24, .08), (.3, .08), (.31, .001)], glass('vial', 0xc89a5a), place(-.72, -.55, .11, (0, 0, 66), 1.2))


@icon
def hamstring():
    m = place(0, .02, .14, (-8, 0, -8), 1.04)
    for side in (1, -1):
        turn = rot(side * 26).to_4x4()
        arc = [(math.cos(a) * .82, side * math.sin(a) * .74, 0) for a in np.linspace(0, PI, 40)]
        make(Part().sweep(arc, [(-.035, -.07), (.035, -.07), (.035, .07), (-.035, .07)], 0, up=(0, 0, 1)), RUST(), m @ turn)
        teeth = Part()
        for a in np.linspace(.22, PI - .22, 12):
            x, y = math.cos(a) * .82, side * math.sin(a) * .74
            teeth.rings([(0, .06, .035), (.12, .035, .022), (.25, .002, .002)], 0, (x, y, .05), (90, 0, 0), sides=6)
            for v in teeth.v[-18:]:  # lean in over the plate
                v.x -= math.cos(a) * (v.z - .05) * .55; v.y -= side * math.sin(a) * (v.z - .05) * .55
        make(teeth, STEEL(), m @ turn)
    base = Part()
    base.box(2.2, .15, .05, 0, 0, -.06, 0, bevel=.015); base.box(.13, 1.3, .05, 0, 0, -.07, 0, bevel=.015)
    for x in (-1.02, 1.02):
        base.box(.36, .22, .06, x, 0, .02, 0, bevel=.03); base.limb([(x * .84, .06, .12, .04), (x * 1.12, .1, .1, .045), (x * 1.16, 0, .1, .045), (x * 1.12, -.1, .1, .045), (x * .84, -.06, .12, .04)], 0, sides=8)
    make(base, RUST(), m)
    spun([(0, .001), (0, .28), (.03, .29), (.05, .27), (.05, .001)], STEEL(), m, 'z', 36)
    chain = Part()
    for i in range(6):
        x, y = .3 + i * .16, -.86 - math.sin(i * .9) * .06
        flat = i % 2
        chain.limb([(x + math.cos(a) * .11, y + math.sin(a) * .055 * (1 - flat), .06 + math.sin(a) * .055 * flat, .02) for a in np.linspace(0, math.tau, 16)], 0, sides=7)
    make(chain, RUST())
    blood(-.1, -.12, .85, 3)


@icon
def chain_reaction():
    paper = worn('dynamite', 0x7d2018, 0, .72, 0x241008, .55, 0xa8685a, bump=.35)
    m = place(-.02, -.05, 0, (0, 0, 14), 1.02)
    for i, x in enumerate((-.6, -.2, .2, .6)):
        end = .72 + (i * 37 % 7) * .01
        spun([(-end, .001), (-end, .16), (-end + .03, .195), (end - .03, .195), (end, .16), (end - .03, .12), (end - .03, .001)], paper, m @ place(x, 0, .2))
    tape = Part()
    for y in (-.42, .42):
        tape.box(1.66, .2, .46, 0, y, .2, 0, bevel=.12, segs=4)
    soft(tape, worn('black tape', 0x202124, 0, .36, 0x3a342b, .4, bump=.3), m, .018, lambda v: math.sin(v.y * 110) * .004 + noise.noise(v * 9) * .012 + .02)
    box = Part().box(.92, .46, .16, 0, .0, .46, 0, bevel=.03)
    make(box, worn('timer', 0x33362f, 0, .5, 0x15120d, .5, 0x8a8a80), m)
    make(Part().box(.72, .3, .02, 0, .02, .545, 0, bevel=.005), worn('screen', 0x120504, 0, .15, 0x050202, .2), m)
    words('0:03', .3, glowing('digits', 0xff3a10, 2.4), m @ place(0, .02, .56))
    for i, (c, x) in enumerate(((0xa31c14, -.24), (0x2a4a86, .02), (0xb58a1c, .26))):
        make(Part().limb([(x, .2, .46, .02), (x - .05, .42, .62, .02), (x * 2 + .06, .78, .5, .02), (x * 2.5, .92, .3, .02), (x * 2.4, .7, .2, .02)], 0, sides=8), worn(f'wire{i}', c, 0, .4, 0x1a120c, .3), m)


@icon
def incendiary():
    hot = worn('hot tip', 0xd8481a, .3, .3, 0x541208, .3)
    b = next(k for k in hot.node_tree.nodes if k.type == 'BSDF_PRINCIPLED')
    b.inputs['Emission Color'].default_value, b.inputs['Emission Strength'].default_value = (*linear(0xff5010), 1), 3.2
    for x, y, t, s in ((-.52, -.22, 7, 1.25), (.02, -.1, -2, 1.4), (.56, -.24, -10, 1.25)):
        lying(x, y, t, s, kind='rifle', tip=hot, tilt=8)
    for i, (x, y, w, h) in enumerate(((-.56, .42, .75, 1.0), (.0, .62, .95, 1.3), (.62, .4, .75, 1.0), (-.28, .2, .5, .7), (.3, .22, .5, .75))):
        flame(x, y, w, h, .42 + i * .03, 1 + i * 2.3, 1.7)
    return {'fire': True}


@icon
def quick_recovery():
    """A stopwatch on a torn strap, its hand nearly back at zero."""
    x, y = GRID
    d = np.hypot(x, y)
    face = np.ones((512, 512, 3)) * (.66, .61, .5)
    face = ink(face, ease(cloud(3, 6), .1, 1.2) * .55, (.3, .2, .1))
    for i in range(60):
        a, big = math.radians(i * 6), i % 5 == 0
        face = ink(face, stroke([(math.sin(a) * (.74 if big else .82), math.cos(a) * (.74 if big else .82)), (math.sin(a) * .9, math.cos(a) * .9)], .022 if big else .009), (.03, .03, .03))
    # The part of the wait that is gone.
    turn = np.degrees(np.arctan2(x, y)) % 360
    face = ink(face, (turn > 288) * (d > .3) * (d < .7) * .75, (.5, .04, .02))
    m = place(-.02, -.12, .12, (-12, 10, -9), .78)
    spun([(-.06, .001), (-.06, .9), (0, 1.0), (.14, 1.02), (.2, .98), (.22, .92), (.14, .89), (.12, .88), (.12, .001)], STEEL(), m, 'z', 72)
    sheet(1.78, 1.78, picture('watch', face, (d < 1) * 1.0, .5), m @ place(0, 0, .125), cells=1)
    for n, a in ((60, 0), (15, 90), (30, 180), (45, 270)):
        a = math.radians(a)
        words(str(n), .2, worn('print', 0x0c0c0c, 0, .6), m @ place(math.sin(a) * .56, math.cos(a) * .56, .13))
    make(Part().prism([(-.03, -.2), (.03, -.2), (.008, .8), (-.008, .8)], .02, 0), worn('watch hand', 0x9c1408, 0, .4, dirty=.1), m @ place(0, 0, .16, (0, 0, 72)))
    spun([(.12, .07), (.19, .06), (.2, .001)], DARK(), m, 'z')
    spun([(.98, .1), (1.16, .1), (1.17, .17), (1.2, .19), (1.38, .19), (1.41, .16), (1.41, .001)], STEEL(), m @ place(0, 0, .06), 'y', 28)
    for turn in (38, -38):
        spun([(.98, .06), (1.12, .06), (1.13, .1), (1.24, .1), (1.26, .07), (1.26, .001)], DARK(), m @ rot(0, 0, turn).to_4x4() @ place(0, 0, .06), 'y', 20)
    make(Part().limb([(math.sin(a) * .2, 1.36 + math.cos(a) * .2, .06, .028) for a in np.linspace(.6, math.tau - .6, 22)], 0, sides=8), STEEL(), m)
    cord = Part()
    cord.limb([(.02, 1.0, .12, .035), (.3, .98, .06, .035), (.7, .78, .04, .035), (.98, .4, .04, .035), (1.02, -.1, .04, .035), (.88, -.5, .04, .035), (1.05, -.82, .04, .033)], 0, sides=8)
    make(cord, CLOTH('cord', 0x4a3d2c))
    crack, r = Part(), np.random.default_rng(4)
    for k in range(5):
        a, px, py, pts = r.uniform(0, 6.28), .4, .34, []
        for i in range(6):
            pts.append((px, py, .235, .004 - i * .0005))
            px, py, a = px + math.cos(a) * .11, py + math.sin(a) * .11, a + r.uniform(-.5, .5)
            if math.hypot(px, py) > .84: break
        if len(pts) > 1: crack.limb(pts, 0, sides=4)
    make(crack, worn('crack line', 0xe8e4da, 0, .2, dirty=.1), m)
    blood(-.95, -.62, .4, 6)


@icon
def deep_pockets():
    """A pouch stuffed with grenades."""
    p = Part()
    p.box(1.5, .95, .4, 0, -.36, .22, 0, bevel=.12, taper=(1.05, 1), segs=4)
    soft(p, CLOTH('pocket', 0x565840), voxel=.02, fold=crease(4.5, .03, 2))
    flap = Part()
    flap.box(1.62, .1, .5, 0, .1, .23, 0, bevel=.04, segs=3)
    flap.box(1.5, .06, .05, 0, -.72, .43, 0, bevel=.02)
    for x in (-.52, 0, .52): flap.box(.1, .62, .04, x, -.36, .44, 0, bevel=.015)
    make(flap, CLOTH('webbing', 0x3a3c2c))
    clips = Part()
    for x in (-.52, 0, .52): clips.box(.17, .13, .06, x, -.2, .47, 0, bevel=.025)
    make(clips, BLACK())
    shell = worn('grenade', 0x47512f, .3, .5, 0x1c160c, .5, 0x9a9a86, bump=.5)
    for x, turn, up in ((-.5, 9, .36), (.02, -3, .46), (.52, -12, .34)):
        m = place(x, up, .26, (0, 0, turn), .92)
        ribbed = [(-.34, .001), (-.34, .16)]
        for i in range(6):
            y = -.28 + i * .1
            r = .27 * math.sqrt(max(.1, 1 - (y / .42) ** 2))
            ribbed += [(y - .035, r * .9), (y - .02, r), (y + .035, r), (y + .05, r * .9)]
        spun(ribbed + [(.31, .12), (.33, .1), (.33, .001)], shell, m, sides=40)
        spun([(.3, .09), (.44, .09), (.46, .11), (.52, .11), (.53, .001)], STEEL(), m, sides=24)
        top = Part()
        top.sweep([(0, .54, .02), (.14, .55, .04), (.25, .42, .06), (.31, .16, .08), (.32, -.1, .08)], [(-.02, -.055), (.02, -.055), (.02, .055), (-.02, .055)], 0, up=(0, 0, 1))
        make(top, DARK(), m)
        make(Part().limb([(-.2 + math.cos(a) * .12, .46 + math.sin(a) * .12, .08, .016) for a in np.linspace(0, math.tau, 24)], 0, sides=7), STEEL(), m)
    lying(1.12, -.62, 65, .8)
    blood(-.98, -.62, .4, 4)


@icon
def rubber_boots():
    rubber = worn('yellow rubber', 0xb98a1a, 0, .3, 0x2a2010, .62, 0xd8b860, bump=.12, coat=.5)
    def boot(m, seed):
        outline = [(-.42, -.72), (.42, -.72), (.72, -.68), (.82, -.54), (.76, -.38), (.52, -.26), (.24, -.16), (.13, .02), (.13, .82), (-.46, .82), (-.42, .2), (-.36, -.2), (-.44, -.42)]
        p = Part().prism(outline, .48, 0, bevel=.13, segs=4)
        soft(p, rubber, m, .02, crease(3.2, .025, seed), 6)
        rim = [(-.165 + math.cos(a) * .315, .8, math.sin(a) * .25, .035) for a in np.linspace(0, math.tau, 40)]
        make(Part().limb(rim, 0, sides=8), rubber, m)
        make(Part().lathe([(.0, .001), (.0, .29)], 0, axis='y', sides=36), worn('inside', 0x0a0908, 0, .95), m @ place(-.165, .835, 0) @ Matrix.Diagonal((1, 1, .8, 1)))
        sole = Part().prism([(-.46, -.86), (-.1, -.86), (-.08, -.8), (.06, -.8), (.1, -.86), (.62, -.86), (.86, -.78), (.9, -.62), (.8, -.66), (.4, -.7), (-.46, -.7), (-.5, -.78)], .56, 0, bevel=.03, segs=3)
        make(sole, worn('boot sole', 0x23201c, 0, .8, 0x4a3a26, .6), m)
        make(Part().limb([(-.42, -.62, .235, .02), (.1, -.6, .25, .02), (.5, -.6, .25, .02)], 0, sides=6), rubber, m)
    boot(place(-.66, .16, .3, (12, -14, 4), .84), 1)
    boot(place(.5, -.08, .42, (10, 8, -5), .92), 5)
    acid = worn('acid', 0x7f9a18, 0, .08, 0x4a5a10, .3, coat=1.0)
    r = np.random.default_rng(8)
    for x, y, s in ((-1.05, -.72, .3), (-.2, -.86, .34), (1.05, -.62, .22)):
        make(Part().lump(lambda v: Vector((v.x * s * (1 + .3 * math.sin(v.y * 5 + x)), v.y * s * .62, v.z * .035)), 0, (x, y, .01), sub=4), acid)
    for i in range(12):
        make(Part().ball(r.uniform(.015, .04), r.uniform(-1.25, 1.25), r.uniform(-.92, -.55), .02, 0, sub=2), acid)


@icon
def bowling_ball():
    """A bowling ball that has been used on something other than pins."""
    x, y, z, r = .16, .0, .74, .76
    ball = worn('bowling ball', 0x141c2c, 0, .34, 0x2a2018, .5, grain=20, bump=.06)
    make(Part().ball(r, 0, 0, 0, 0, sub=6), ball, place(x, y, z))
    way = rot(0, 0, 20).to_4x4()
    for a, b in ((-16, 24), (12, 26), (-2, -2)):
        # A hole looks along the way out of the ball.
        spun([(r - .004, .001), (r + .003, .088), (r + .006, .1), (r - .002, .112)], worn('finger hole', 0x020202, 0, .9, dirty=0), place(x, y, z) @ way @ rot(-b, a, 0).to_4x4(), 'z', 32)
    gore = Part()
    rr = np.random.default_rng(12)
    for i in range(30):
        a, b = rr.normal(48, 17), rr.normal(-26, 15)
        v = rot(-b, a, 0) @ Vector((0, 0, r))
        gore.lump(lambda q, k=rr.uniform(.03, .13): q * k, 0, (v.x * .985, v.y * .985, v.z * .985), sub=3)
    soft(gore, GORE(), place(x, y, z), .014, lambda v: noise.noise(v * 14) * .01, 3)
    teeth = Part()
    for tx, ty, t in ((-.95, -.7, 20), (-.68, -.84, 80), (1.12, -.66, -40)):
        teeth.box(.07, .12, .06, tx, ty, .04, 0, r=(10, 20, t), bevel=.025, segs=3)
    make(teeth, worn('tooth', 0xd2c49c, 0, .3, 0x5a3a18, .5))
    pin = [(-.62, .001), (-.62, .13), (-.6, .15), (-.4, .22), (-.2, .25), (0, .22), (.22, .13), (.34, .1), (.46, .12), (.56, .13), (.64, .1), (.69, .001)]
    white = worn('pin', 0xc9c0aa, 0, .35, 0x2a1c10, .6, coat=.5)
    m = place(-.86, .16, .24, (0, 0, 28), .98)
    spun(pin, white, m, sides=48)
    spun([(.24, .128), (.26, .127), (.3, .115)], worn('pin band', 0x8a130c, 0, .4), m @ Matrix.Diagonal((1.03, 1, 1.03, 1)), sides=48)
    blood(.7, -.62, .55, 9)
    blood(-.55, -.66, .42, 3)


def ice(name='ice', rough=.12):
    """Cloudy ice: clear at the edges, white where it has cracked inside."""
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    n = Nodes(name)
    milk, fine = n.noise(3.2, 8, .7, .42, .7)
    n.set(Base_Color=n.mix(milk, 0x9fd2ee, 0xeaf6ff), Transmission_Weight=n.ramp(milk, 0, 1, .92, .35), Roughness=n.ramp(milk, 0, 1, rough, .5), IOR=1.31)
    n.bump(fine, .35)
    return n.m


def crystal(p, x, y, z, long, wide, r, sides=6):
    """A spike of ice from (x, y, z) that leans the way `r` turns up y."""
    p.rings([(-.05 * long, wide * .7, wide * .6), (.1 * long, wide, wide * .85), (.68 * long, wide * .72, wide * .6), (long, .003, .003)], 0, (x, y, z), r, sides=sides)


@icon
def cryo_rounds():
    cold = worn('cold tip', 0x6fb4dc, .3, .28, 0xe6f4ff, .55, 0xffffff, bump=.5)
    r = np.random.default_rng(21)
    for x, y, t, s in ((-.62, -.02, 9, 1.35), (.0, .08, -2, 1.55), (.62, -.04, -11, 1.35)):
        lying(x, y, t, s, kind='rifle', tip=cold, tilt=8)
        # Rime grows from the tip back over the brass.
        rime, way = Part(), rot(0, 0, t)
        for i in range(70):
            along, a = .5 - abs(r.normal(0, .24)), r.uniform(-1.4, 1.4)
            wide = np.interp(along, (-.5, .1, .25, .36, .5), (.1, .098, .06, .047, .004))
            v = way @ Vector((math.sin(a) * wide, along, math.cos(a) * wide)) * s
            crystal(rime, x + v.x, y + v.y, .12 * s + v.z + .05, r.uniform(.04, .13), r.uniform(.01, .022), (r.uniform(20, 100), r.uniform(-60, 60), t + r.uniform(-70, 70)), 5)
        make(rime, ice(), smooth=20)
    ground = Part()
    for i in range(46):
        x = r.uniform(-1.3, 1.3)
        crystal(ground, x, r.uniform(-1, -.55) if i % 3 else r.uniform(.7, .95), .0, r.uniform(.1, .34), r.uniform(.025, .06), (r.uniform(35, 95), 0, r.uniform(-90, 90)))
    make(ground, ice(), smooth=20)
    return {'cold': True}


def bolt(p, a, b, thick, r, depth=5):
    """A jagged line of lightning from a to b, with forks."""
    pts = [Vector(a), Vector(b)]
    wild = (pts[1] - pts[0]).length * .17
    for _ in range(depth):
        out = [pts[0]]
        for u, v in zip(pts, pts[1:]):
            out += [(u + v) / 2 + Vector((r.uniform(-1, 1), r.uniform(-1, 1), r.uniform(-.5, .5))) * wild, v]
        pts, wild = out, wild * .5
    n = len(pts)
    p.limb([(*v, thick * (1 - .65 * i / n)) for i, v in enumerate(pts)], 0, sides=5)
    return pts


@icon
def live_wire():
    """A torn power cable, still live."""
    r = np.random.default_rng(17)
    rubber = worn('cable', 0x1b1c1f, 0, .45, 0x4a4034, .45, bump=.35)
    ends = []
    for path, tip in ((((-1.7, .55), (-1.25, .52), (-.9, .3), (-.62, .12), (-.42, .06)), (1, -.12)), (((1.7, -.75), (1.2, -.66), (.95, -.35), (.76, -.1), (.52, .02)), (-1, .35))):
        make(Part().limb([(x, y, .2 + i * .05, .15) for i, (x, y) in enumerate(path)], 0, sides=24), rubber)
        ex, ey, ez = *path[-1], .2 + .05 * (len(path) - 1)
        way = Vector((*tip, 0)).normalized()
        turn = math.degrees(math.atan2(-way.x, way.y))
        spun([(-.04, .001), (-.04, .152), (.0, .165), (.03, .15), (.05, .1), (.05, .001)], rubber, place(ex, ey, ez, (0, 0, turn)))
        wires = Part()
        for i in range(24):
            a, d, long = i * 2.4, .1 * math.sqrt(i / 24), r.uniform(.2, .36)
            side = Vector((-way.y, way.x, 0)) * math.cos(a) + Vector((0, 0, 1)) * math.sin(a)
            base = Vector((ex, ey, ez)) + side * d
            wires.limb([(*(base + way * long * t + side * t * t * d * r.uniform(.6, 2.2)), .0125) for t in np.linspace(0, 1, 6)], 0, sides=6)
        make(wires, COPPER())
        ends.append(Vector((ex, ey, ez)) + way * .24)
    core, halo = Part(), Part()
    for i in range(3):
        bolt(core, ends[0], ends[1], .02, r)
    for end, to in ((0, (-.7, .95, .1)), (0, (-.62, -.85, .02)), (1, (.95, .72, .1)), (1, (.2, -.9, .02)), (0, (.12, .98, .3)), (1, (1.25, .2, .1))):
        pts = bolt(core, ends[end], to, .013, r)
        for k in (9, 17):
            v = pts[k]
            bolt(halo, v, v + Vector((r.uniform(-.35, .35), r.uniform(-.3, .3), -.05)), .007, r, 4)
    for p in (core, halo):
        make(p, glowing('lightning', 0x6aa8ff, 6)).visible_shadow = False
    l = bpy.data.lights.new('spark', 'POINT')
    l.energy, l.color, l.shadow_soft_size = 26, linear(0x5a94ff), .12
    link('spark', l).location = (.05, .05, .75)
    return {'dark': True}


@icon
def shatter():
    """A frozen body part flying to pieces."""
    r = np.random.default_rng(33)
    meat = Part()
    for i in range(9):
        a, d = i * 2.4, .11 * math.sqrt(i)
        meat.lump(lambda v, k=r.uniform(.12, .22): Vector((v.x * k, v.y * k * .8, v.z * k)), 0, (math.cos(a) * d, math.sin(a) * d, .42 + r.uniform(-.1, .1)), sub=3)
    soft(meat, FLESH(), place(0, -.02, 0), .018, lambda v: noise.noise(v * 9) * .03, 3)
    burst = Part()
    for i in range(30):
        a = i / 30 * 360 + r.uniform(-7, 7)
        long, lean = r.uniform(.5, 1.05), r.uniform(0, 48)
        d = rot(lean, 0, 0) @ Vector((0, 1, 0))
        d = rot(0, 0, a) @ d
        crystal(burst, d.x * .16, d.y * .16 - .02, .4 + d.z * .16, long, r.uniform(.05, .11), (lean, 0, a))
    make(burst, ice('clear ice', .05), smooth=20)
    bits = Part()
    for i in range(44):
        a, d, s = r.uniform(0, math.tau), r.uniform(.75, 1.45), r.uniform(.03, .1)
        bits.prism([(-s, -s * .5), (s * r.uniform(.4, 1), -s * .7), (s * r.uniform(-.2, .3), s)], s * .6, 0, at=(math.cos(a) * d, math.sin(a) * d * .75, r.uniform(.04, .5)), r=(r.uniform(-60, 60), r.uniform(-60, 60), r.uniform(0, 360)))
    make(bits, ice(), smooth=20)
    red = Part()
    for i in range(16):
        a, d, s = r.uniform(0, math.tau), r.uniform(.55, 1.2), r.uniform(.03, .08)
        red.lump(lambda v, s=s: v * s, 0, (math.cos(a) * d, math.sin(a) * d * .75, r.uniform(.05, .4)), sub=2)
    make(red, GORE())
    return {'cold': True}


@icon
def bullet_time():
    """A bullet hanging in the air, with the rings of its wake behind it."""
    m = Matrix.Translation((.42, .17, .85)) @ rot(0, 0, -66).to_4x4() @ rot(14).to_4x4() @ Matrix.Scale(1.5, 4)
    spun([(-.32, .001), (-.32, .115), (-.3, .13), (-.02, .13), (.12, .115), (.24, .082), (.33, .038), (.37, .001)], COPPER(), m, sides=64)
    spun([(-.14, .1315), (-.12, .1335), (-.08, .1335), (-.06, .1315)], DARK(), m)
    grooves = Part()
    for i in range(6):
        a = i / 6 * math.tau
        grooves.limb([(math.sin(a + t * .5) * .1305, -.29 + t * .26, math.cos(a + t * .5) * .1305, .006) for t in np.linspace(0, 1, 8)], 0, sides=5)
    make(grooves, DARK(), m)
    air = glass('wake', 0xdcecff, .02)
    node = next(k for k in air.node_tree.nodes if k.type == 'BSDF_PRINCIPLED')
    node.inputs['Emission Color'].default_value, node.inputs['Emission Strength'].default_value = (*linear(0x7da8dc), 1), .3
    for i, (y, r) in enumerate(((.1, .2), (-.2, .27), (-.52, .33), (-.86, .385), (-1.22, .43))):
        t = .026 - i * .002
        make(Part().limb([(math.sin(a) * r, y, math.cos(a) * r, t) for a in np.linspace(0, math.tau, 73)], 0, sides=14), air, m)
    drops = Part()
    rr = np.random.default_rng(6)
    for i in range(34):
        # Rain that has stopped falling.
        x, y, z, s = rr.uniform(-1.3, 1.3), rr.uniform(-.95, .95), rr.uniform(.3, 1.5), rr.uniform(.009, .02)
        drops.ball(s, x, y, z, 0, scale=(1, 1.5, 1), sub=2)
    make(drops, air)


@icon
def hazmat_suit():
    """The hood of a hazmat suit with its gas mask."""
    suit = worn('hazmat', 0xc09a18, 0, .5, 0x3a2a10, .6, bump=.2, coat=.25)
    hood = Part()
    hood.lump(lambda v: Vector((v.x * .74, v.y * .82, v.z * .5)), 0, (0, .16, .4), sub=4)
    hood.lump(lambda v: Vector((v.x * 1.12, v.y * .42, v.z * .4)), 0, (0, -.86, .3), sub=4)
    hood.limb([(0, -.3, .4, .5), (0, -1.3, .3, .56)], 0, sides=24)
    soft(hood, suit, voxel=.024, fold=crease(3.4, .035, 3), relax=5)
    black = worn('mask rubber', 0x1b1c1e, 0, .42, 0x4a4030, .4, 0x55565a, bump=.2, coat=.2)
    mask = Part()
    mask.lump(lambda v: Vector((v.x * .56, v.y * .5, v.z * .3)), 0, (0, .2, .72), sub=4)
    mask.lump(lambda v: Vector((v.x * .34, v.y * .4, v.z * .32)), 0, (0, -.18, .76), sub=4)
    soft(mask, black, voxel=.018, fold=lambda v: noise.noise(v * 6) * .008, relax=5)
    for s in (-1, 1):
        m = place(s * .27, .27, .93, (-6, s * 14, 0), 1)
        spun([(-.12, .001), (-.12, .25), (.03, .25), (.07, .235), (.07, .2), (.02, .185)], STEEL(), m, 'z', 48)
        spun([(.0, .001), (.0, .19), (.03, .188), (.055, .1), (.062, .001)], worn('mask lens', 0x0c1a18, 0, .04, 0x2a3020, .3, coat=1.0), m, 'z', 48)
    m = place(0, -.27, 1.0, (24, 0, 0), 1)
    ribs = [(-.12, .001), (-.12, .2), (.0, .2), (.02, .25)]
    for i in range(4): ribs += [(.04 + i * .06, .25), (.05 + i * .06, .235), (.08 + i * .06, .235), (.09 + i * .06, .25)]
    spun(ribs + [(.3, .245), (.32, .22), (.32, .001)], worn('filter', 0x4d5440, .5, .45, 0x1c160e, .5, 0xa0a090), m, 'z', 48)
    holes = Part()
    for i in range(19):
        a, d = i * 2.4, .046 * math.sqrt(i)
        holes.lathe([(.318, .001), (.323, .016)], 0, (math.cos(a) * d, math.sin(a) * d, 0), sides=10)
    make(holes, worn('hole', 0x050505, 0, .9), m)
    straps = Part()
    for s in (-1, 1):
        for y0, y1 in ((.42, .62), (.0, -.12)):
            straps.limb([(s * .46, y0, .78, .04), (s * .62, (y0 + y1) / 2, .66, .04), (s * .74, y1, .42, .04)], 0, sides=8)
    make(straps, black)
    blood(.0, .0, .01, 5)


@icon
def last_stand():
    def tag(m, dent, lines):
        n, outline = 14, []
        for cx, cy, a0 in ((.24, .5, 0), (-.24, .5, 90), (-.24, -.5, 180), (.24, -.5, 270)):
            outline += [(cx + math.cos(math.radians(a0 + 90 * i / n)) * .2, cy + math.sin(math.radians(a0 + 90 * i / n)) * .2) for i in range(n + 1)]
        def bow(v):
            d = math.hypot(v.x - dent[0], v.y - dent[1]) if dent else 9
            return -.16 * math.exp(-(d / .17) ** 2)
        rings = [[(x * k, y * k) for x, y in outline] for k in np.linspace(.02, 1, 26)]
        p = Part()
        for lift, up in ((.03, 1), (-.03, -1)):
            p.sheet([[(x, y, lift + bow(Vector((x, y, 0)))) for x, y in ring] for ring in rings], 0, closed=True, away=lambda c, up=up: Vector((0, 0, up)))
        make(p, STEEL(), m, 60)
        make(Part().limb([(x * .97, y * .985, .03, .022) for x, y in outline + outline[:1]], 0, sides=8), STEEL(), m)
        for i, text in enumerate(lines):
            if text: words(text, .15, worn('stamp', 0x1a1b1d, .4, .6), m @ place(0, .3 - i * .17, .034), .008)
        spun([(0, .001), (0, .06), (.034, .06), (.034, .001)], worn('hole', 0x050505, 0, .9), m @ place(0, .58, 0), 'z', 20)
    tag(place(-.5, .06, .1, (0, -6, 20), 1.05), None, ('SURVIVOR', 'O NEG', 'DAY 01', 'NO KIN'))
    m = place(.36, -.12, .28, (6, 8, -10), 1.12)
    tag(m, (.02, -.12), ('SURVIVOR', '', '', '', 'O NEG'))
    slug = Part().lump(lambda v: Vector((v.x * (.16 + .03 * math.sin(math.atan2(v.y, v.x) * 7)), v.y * (.16 + .03 * math.sin(math.atan2(v.y, v.x) * 7)), v.z * .1)), 0, (.02, -.12, -.03), sub=4)
    make(slug, COPPER(), m)
    crack = Part()
    for a in (0.3, 1.5, 2.6, 3.9, 5.2):
        crack.limb([(.02 + math.cos(a + i * .12) * (.15 + i * .06), -.12 + math.sin(a + i * .12) * (.15 + i * .06), .032 - .16 * math.exp(-((.15 + i * .06) / .17) ** 2), .008 - i * .0018) for i in range(4)], 0, sides=5)
    make(crack, worn('hole', 0x050505, 0, .9), m)
    beads = Part()
    for i in range(74):
        t = i / 73
        x, y = -.72 + t * 1.35 + math.sin(t * 9) * .12, .72 + math.sin(t * PI) * .16 + math.sin(t * 14) * .05
        beads.ball(.026, x, y, .05, 0, sub=2)
    make(beads, STEEL())
    blood(.4, -.45, .75, 7)


def scales(x, y, size, seed=0.0):
    """How high reptile skin stands at a point, 0 in the folds between scales to 1."""
    q = Vector((x / size, y / size * 1.25, seed))
    q += noise.noise_vector(q * .4) * .5
    (a, b, *_), _ = noise.voronoi(q)
    return min(1, (b - a) * 2.2) ** .5


HIDE = lambda: worn('hide', 0x4a5230, 0, .42, 0x14130b, .6, 0x8a8a5c, grain=40, bump=.5, coat=.25)
TOOTH = lambda: worn('tooth', 0xcbb98c, 0, .3, 0x4a2f14, .6, 0xe8dcba, bump=.3, coat=.3)


def iris(seed=3.0, slit=.13):
    """The eye of something very big, as colours over the 512 x 512 grid."""
    x, y = GRID
    d, a = np.hypot(x, y), np.arctan2(y, x)
    streak = np.interp(a, np.linspace(-PI, PI, 220), np.random.default_rng(int(seed)).uniform(0, 1, 220))
    col = ink(np.ones((512, 512, 3)) * (.62, .3, .02), streak * .75 * ease(d, .1, .6), (.2, .05, .005))
    col = ink(col, 1 - ease(d, .12, .6), (.85, .62, .1))
    col = ink(col, ease(d + cloud(9, seed) * .05, .66, .95), (.05, .02, .005))
    return ink(col, 1 - ease(np.abs(x) / (slit * np.sqrt(np.clip(1 - (y / .84) ** 2, 1e-4, 1))) + (np.abs(y) > .84), .82, 1.05), (.002, .002, .002))


@icon
def giant_slayer():
    """The eye of something huge."""
    def skin(x, y):
        k = abs(y - .06 * math.sin(x * 2)) / (.52 * max(.001, 1 - (abs(x) / 1.02) ** 2.2)) if abs(x) < 1.02 else 9
        brow = .42 * math.exp(-((y - .72 + x * x * .22) / .26) ** 2) + .24 * math.exp(-((y + .68 - x * x * .2) / .22) ** 2)
        lid = .13 * math.exp(-((k - 1.16) / .16) ** 2)
        return -.7 if k < .97 else .34 + brow + lid + scales(x, y, .2 if k > 1.6 else .11) * (.075 if k > 1.35 else .03) + noise.noise(Vector((x * 2, y * 2, 4))) * .06
    sheet(3.3, 2.7, HIDE(), place(0, 0, 0, (0, 0, 7)), skin, 300)
    ball = lambda x, y: math.sqrt(max(0, 1.1 - x * x - y * y)) - .62
    sheet(1.9, 1.9, picture('eye', iris(), None, .24), place(0, 0, .1, (0, 0, 7)), ball, 60)


@icon
def braced():
    """A steel plate that something tried to claw through."""
    m = place(0, .02, .3, (-9, 9, -7), 1.0)
    def dent(x, y):
        deep = 0
        for i in range(4):
            along = (y + .78 - abs(i - 1.4) * .1) / 1.45
            if 0 < along < 1:
                off = x - (-.62 + i * .36 + (along - .5) * .42 + math.sin(along * 5 + i) * .025)
                wide = .075 * math.sin(along * PI) ** .5 + .008
                deep -= .17 * math.exp(-(off / wide) ** 2) * math.sin(along * PI) ** .4
                deep += .05 * math.exp(-((abs(off) - wide * 1.75) / .035) ** 2) * math.sin(along * PI)
        return deep - .06 * math.exp(-(x * x + y * y) / .3)
    sheet(1.96, 1.5, worn('plate', 0x5b6268, .9, .36, 0x4a2512, .55, 0xd5dade, bump=.35), m, dent, 260)
    frame = Part()
    for s in (-1, 1):
        frame.box(2.16, .16, .16, 0, s * .8, -.01, 0, bevel=.025); frame.box(.16, 1.74, .16, s * 1.0, 0, -.01, 0, bevel=.025)
    make(frame, RUST(), m)
    rivets = Part()
    for i in range(7):
        for s in (-1, 1): rivets.ball(.042, -.93 + i * .31, s * .8, .075, 0, sub=3)
    for i in range(4):
        for s in (-1, 1): rivets.ball(.042, s * 1.0, -.48 + i * .32, .075, 0, sub=3)
    make(rivets, STEEL(), m)
    make(Part().limb([(.42, -.32, .02, .085), (.36, -.43, .1, .07), (.3, -.55, .13, .045), (.27, -.68, .09, .004)], 0, sides=16), worn('claw', 0x1d1812, 0, .25, 0x4a3a22, .4, 0x8a7a5c, coat=.4), m)
    blood(.98, -.72, .42, 5)


@icon
def heavy_ordnance():
    """A grenade between the teeth of something huge."""
    gum = Part()
    for s in (-1, 1):
        gum.limb([(x, s * (1.02 - x * x * .06), .34, .34) for x in np.linspace(-1.8, 1.8, 14)], 0, sides=18)
        for i in range(6): gum.ball(.2, -1.25 + i * .5 + (.25 if s < 0 else 0), s * .8, .48, 0, sub=3)
    soft(gum, worn('gum', 0x561411, 0, .3, 0x1c0504, .6, 0x8c4a42, grain=30, bump=.5, coat=.3), voxel=.026, fold=crease(4, .035, 3), relax=4)
    teeth, r = Part(), np.random.default_rng(12)
    for s in (-1, 1):
        for i in range(6):
            x, long, lean = -1.25 + i * .5 + (.25 if s < 0 else 0), r.uniform(.6, .8), r.uniform(-.08, .08)
            if abs(x) < .6: long = .5
            teeth.limb([(x + lean * t * t, s * (.84 - long * t), .52 + .16 * math.sin(t * 2.2), max(.006, .165 * (1 - t ** 1.7))) for t in np.linspace(0, 1, 10)], 0, sides=20)
    make(teeth, TOOTH(), smooth=60)
    m = place(-.06, .0, .62, (8, 0, -74), 1.42)
    ribbed = [(-.34, .001), (-.34, .16)]
    for i in range(6):
        y = -.28 + i * .1
        k = .27 * math.sqrt(max(.1, 1 - (y / .42) ** 2))
        ribbed += [(y - .035, k * .9), (y - .02, k), (y + .035, k), (y + .05, k * .9)]
    spun(ribbed + [(.31, .12), (.33, .1), (.33, .001)], worn('grenade', 0x47512f, .3, .5, 0x1c160c, .5, 0x9a9a86, bump=.5), m, sides=40)
    spun([(.3, .09), (.44, .09), (.46, .11), (.52, .11), (.53, .001)], STEEL(), m, sides=24)
    top = Part()
    top.sweep([(0, .54, .02), (.14, .55, .04), (.25, .42, .06), (.31, .16, .08), (.32, -.1, .08)], [(-.02, -.055), (.02, -.055), (.02, .055), (-.02, .055)], 0, up=(0, 0, 1))
    make(top, DARK(), m)


@icon
def open_sores():
    """Scaly skin that has broken out in blisters."""
    spots = [(-.34, .1, .4), (.42, .34, .27), (.3, -.38, .33), (-.95, -.5, .2), (1.02, -.12, .19), (-.85, .62, .22), (-.3, -.68, .16), (.02, .76, .15), (.93, .72, .13)]
    def skin(x, y):
        h, raw = .28 + noise.noise(Vector((x * 1.4, y * 1.4, 1))) * .16, 1
        for sx, sy, s in spots:
            d = math.hypot(x - sx, y - sy) / s + noise.noise(Vector((x * 5, y * 5, sx))) * .12
            h += .14 * math.exp(-((d - 1.12) / .22) ** 2) - .16 * (d < 1) * (1 - d * d)
            raw = min(raw, max(0, min(1, (d - 1.1) / .5)))
        return h + scales(x, y, .2, 5) * .09 * raw
    ob = sheet(3.3, 2.7, HIDE(), place(), skin, 300)
    # Raw flesh around every sore.
    ob.data.materials.append(FLESH())
    for f in ob.data.polygons:
        c = f.center
        if min(math.hypot(c.x - sx, c.y - sy) / s + noise.noise(Vector((c.x * 5, c.y * 5, sx))) * .3 for sx, sy, s in spots) < 1.32: f.material_index = 1
    pus = worn('pus', 0x8c9430, 0, .22, 0x6a2210, .75, bump=.2, coat=.3)
    b = next(k for k in pus.node_tree.nodes if k.type == 'BSDF_PRINCIPLED')
    b.inputs['Emission Color'].default_value, b.inputs['Emission Strength'].default_value = (*linear(0x86b010), 1), .08
    blisters, r = Part(), np.random.default_rng(8)
    for sx, sy, s in spots:
        for i in range(max(3, int(s * 26))):
            a, d = i * 2.4, s * .8 * math.sqrt(i / max(3, int(s * 26)))
            k = s * r.uniform(.24, .46) * (1.15 - d / s * .5)
            blisters.lump(lambda v, k=k: v * k, 0, (sx + math.cos(a) * d, sy + math.sin(a) * d, .3 + s * .12), sub=3)
    soft(blisters, pus, voxel=.013, fold=lambda v: noise.noise(v * 14) * .008, relax=4)


@icon
def counterpunch():
    """Spiked knuckles that have been used."""
    m = place(0, .04, .3, (-14, 8, -9), 1.12)
    body = Part()
    for i in range(4):
        x, y = -.63 + i * .42, (.0, .1, .1, .0)[i]
        body.limb([(x + math.cos(a) * .235, y + math.sin(a) * .25, 0, .088) for a in np.linspace(0, math.tau, 40)], 0, sides=16)
    body.limb([(-.8, -.2, 0, .1), (-.56, -.42, 0, .11), (-.3, -.56, 0, .12), (0, -.6, 0, .125), (.3, -.56, 0, .12), (.56, -.42, 0, .11), (.8, -.2, 0, .1)], 0, sides=18)
    for x in (-.24, .24): body.limb([(x, -.16, 0, .1), (x * .9, -.52, 0, .1)], 0, sides=16)
    soft(body, worn('knuckles', 0xa8823e, 1, .28, 0x33200e, .55, 0xf0d08a, bump=.35), m, .013, relax=2)
    spikes, tips = Part(), Part()
    for i in range(4):
        x, y = -.63 + i * .42, (.0, .1, .1, .0)[i]
        lean = (i - 1.5) * -5
        way = rot(0, 0, lean) @ Vector((0, 1, 0))
        spikes.limb([(*(Vector((x, y + .2, 0)) + way * k), w) for k, w in ((0, .13), (.14, .115), (.32, .062), (.5, .004))], 0, sides=20)
        spikes.cyl(.135, .15, .07, x, y + .3, 0, 0, r=(0, 0, lean), sides=20)
    make(spikes, STEEL(), m, 50)
    drips = Part()
    r = np.random.default_rng(4)
    for i in range(4):
        x, y = -.63 + i * .42, (.0, .1, .1, .0)[i]
        for k in range(4):
            u = r.uniform(-.07, .07)
            drips.limb([(x + u, y + .5 - abs(u) * 2, .05, .012), (x + u * 1.3, y + .32, .105, .02), (x + u * 1.6, y + .22 - r.uniform(0, .16), .1, .024)], 0, sides=8)
    soft(drips, GORE(), m, .012, relax=2)
    blood(.75, .62, .55, 6); blood(-.95, -.55, .42, 3)


@icon
def killing_blow():
    """A fire axe, buried in what is left."""
    meat = Part()
    r = np.random.default_rng(9)
    for i in range(12):
        a, d = i * 2.4, .2 * math.sqrt(i)
        k = r.uniform(.22, .36)
        meat.lump(lambda v, k=k: Vector((v.x * k * 1.2, v.y * k, v.z * k * .7)), 0, (-.2 + math.cos(a) * d * 1.2, -.74 + math.sin(a) * d * .42, .16), sub=3)
    soft(meat, FLESH(), voxel=.022, fold=crease(5, .05, 2), relax=3)
    bone = Part()
    for x, y, t in ((-1.0, -.55, 50), (-.95, -.88, 100), (.55, -.7, -70)):
        way = Vector((-math.sin(math.radians(t)), math.cos(math.radians(t)), .25))
        bone.limb([(*(Vector((x, y, .25)) + way * k), w) for k, w in ((-.2, .07), (.12, .06), (.2, .085), (.27, .06))], 0, sides=12)
    make(bone, worn('bone', 0xc9bb98, 0, .5, 0x5a2a16, .6), smooth=60)
    m = place(-.4, .22, .5, (4, 14, -58), 1.32)
    # From the pick at the back to the edge: how high, how low and how thick the head is.
    shape = [(-.6, .035, .0, .01), (-.4, .1, -.06, .05), (-.2, .19, -.15, .09), (-.12, .22, -.19, .1), (.12, .22, -.19, .1), (.2, .2, -.19, .085), (.34, .25, -.25, .06), (.48, .33, -.35, .036), (.56, .37, -.4, .02), (.62, .34, -.37, .003)]
    at = lambda x: [float(np.interp(x, [k[0] for k in shape], [k[i] for k in shape])) for i in (1, 2, 3)]
    def loft(x0, x1, mat, more=0.0, n=30):
        rings = []
        for x in np.linspace(x0, x1, n):
            hi, lo, w = at(x)
            w, c = w + more, min(.02, w * .4)
            top = [(hi - c, w), (hi, w - c), (hi, c - w), (hi - c, -w), (lo + c, -w), (lo, c - w), (lo, w - c), (lo + c, w)]
            # Points along the broad sides, so the edge can bow outward.
            fine = []
            for side, ((ay, az), (by, bz)) in enumerate(zip(top, top[1:] + top[:1])):
                for k in range(8 if side in (3, 7) else 1):
                    f = k / 8
                    y = ay + (by - ay) * f
                    fine.append((x + (x > .44) * (x - .44) * .5 * (1 - ((y - (hi + lo) / 2) / ((hi - lo) / 2)) ** 2), y, az + (bz - az) * f))
            rings.append(fine)
        make(Part().sheet(rings, 0, closed=True, away=lambda c: Vector((0, c.y * .3, c.z))), mat, m, 40)
    loft(-.6, .5, worn('axe paint', 0x8e1a12, .25, .36, 0x1c120c, .5, 0xc9cdd0, bump=.3, coat=.3))
    loft(.49, .62, STEEL(), .001)
    make(Part().limb([(0, -.27, 0, .066), (0, .3, 0, .07), (.02, .7, 0, .064), (.03, 1.2, 0, .064), (0, 1.7, 0, .07), (-.06, 2.2, 0, .09)], 0, sides=20), WOOD(), m)
    gx, gy = GRID
    a = ease(cloud(4, 2) + gx * 1.6 + cloud(16, 5) * .3, .3, .5) * (np.hypot(gx, gy) < .95)
    sheet(.5, .5, picture('axe blood', np.ones((512, 512, 3)) * (.2, .008, .006), a, .2), m @ place(.37, -.02, 0), lambda x, y: at(x + .37)[2] + .006, 40)
    blood(-.2, -.55, 1.15, 3)


@icon
def blood_supply():
    """A bag of blood and some rounds."""
    m = place(-.16, .02, .22, (-6, 6, 11), 1.0)
    pillow = lambda x, y, w, h: max(0, (1 - (abs(x) / w) ** 3.2) * (1 - (abs(y) / h) ** 3.2)) ** .55
    red = worn('blood bag', 0x7c0a08, 0, .13, 0x2a0202, .35, bump=.06, coat=.7)
    seal = worn('bag seal', 0xb9aa9c, 0, .3, 0x5a2a20, .4, coat=.4)
    lump = lambda x, y: pillow(x, y, .6, .74) * (.3 + .05 * noise.noise(Vector((x * 2.4, y * 2.4, 2)))) + (.5 - abs(noise.noise(Vector((x * 2.2, y * 3.4, 7))))) * .035 * pillow(x, y, .6, .74)
    make(Part().box(1.36, 1.66, .035, 0, 0, 0, 0, bevel=.015), seal, m)
    sheet(1.2, 1.48, red, m @ place(0, -.02, .02), lump, 110)
    x, y = GRID
    label = np.ones((512, 512, 3)) * (.62, .59, .5)
    label = ink(label, ease(cloud(3, 4), .2, 1.3) * .6, (.3, .2, .12))
    label = ink(label, (np.abs(y - .82) < .13) * .9, (.4, .03, .02))
    r = np.random.default_rng(3)
    for i in range(46):  # a bar code
        u = -.78 + i * .034
        label = ink(label, (np.abs(x - u) < r.choice((.005, .011))) * (y < -.52) * (y > -.88) * .9, (.03, .03, .03))
    label = ink(label, ease(cloud(5, 9) + x * .5 - y * .6, 1.3, 1.5) * .9, (.2, .01, .008))
    sheet(.72, .74, picture('label', label, None, .6), m @ place(0, .0, .034), lump, 60)
    words('O NEG', .2, worn('print', 0x0c0c0c, 0, .6), m @ place(0, .06, lump(0, .06) + .05), .003)
    ports = Part()
    for u in (-.24, 0, .24): ports.cyl(.05, .05, .24, u, -.9, .02, 0, sides=16)
    make(ports, seal, m)
    tube = Part().limb([(0, -.98, .02, .036), (.05, -1.1, .02, .036), (.35, -1.12, .0, .036), (.72, -.92, -.02, .036), (.98, -.5, -.08, .036), (.9, -.05, -.1, .036), (1.02, .4, -.12, .036), (1.4, .7, -.14, .036)], 0, sides=14)
    make(tube, worn('tube', 0x8a0d0a, 0, .12, 0x3a0404, .3, coat=.8), m)
    make(Part().limb([(math.cos(a) * .1, .9 + math.sin(a) * .06, .01, .02) for a in np.linspace(0, math.tau, 24)], 0, sides=8), seal, m)
    lying(.94, .3, -24, 1.05, kind='rifle'); lying(1.2, .1, -14, 1.05, kind='rifle'); lying(.98, -.62, 62, .95)
    blood(-1.08, -.62, .42, 4)


@icon
def supply_drop():
    model('ammo', place(-.05, -.16, .5, (58, 0, 0), 1.0) @ rot(0, -26, 0).to_4x4() @ Matrix.Scale(1.8, 4))


# ---------------------------------------------------------------- the studio


def studio():
    """An empty street at night: a warm lamp high on the left, cold moonlight from the other side."""
    s = bpy.context.scene
    for o in list(s.collection.objects):
        bpy.data.objects.remove(o)
    s.render.engine = 'CYCLES'
    s.cycles.samples, s.cycles.use_denoising, s.cycles.seed = int(os.environ.get('ICON_SAMPLES', 96)), True, 1
    s.cycles.max_bounces, s.cycles.transparent_max_bounces = 7, 12
    s.view_settings.view_transform, s.view_settings.look = 'AgX', 'AgX - Medium High Contrast'
    s.view_settings.exposure = .45
    s.render.resolution_x, s.render.resolution_y = SIZE
    s.render.image_settings.file_format, s.render.image_settings.quality = 'WEBP', 84
    w = bpy.data.worlds.get('Night') or bpy.data.worlds.new('Night')
    w.use_nodes = True
    bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs[0].default_value, bg.inputs[1].default_value = (*linear(0x5a6f96), 1), .3
    s.world = w

    if 'asphalt' not in bpy.data.materials:
        n = Nodes('asphalt')
        wet, _ = n.noise(1.3, 6, .6, .46, .58)
        _, grit = n.noise(34, 6, .75)
        chips, _ = n.noise(48, 2, .5, .56, .66)
        co = n.add('ShaderNodeTexCoord').outputs['Object']
        wander = n.add('ShaderNodeVectorMath', {0: n.add('ShaderNodeTexNoise', {'Vector': co}, Scale=2.2, Detail=6, Roughness=.65).outputs[1]}, operation='SCALE', Scale=.7).outputs[0]
        cracks = n.add('ShaderNodeTexVoronoi', {'Vector': n.add('ShaderNodeVectorMath', {0: co, 1: wander}).outputs[0]}, feature='DISTANCE_TO_EDGE', Scale=.62).outputs[0]
        line = n.ramp(cracks, 0, .014, 1, 0)
        col = n.mix(n.ramp(chips, 0, 1, 0, .6), 0x34353a, 0x6d6a66)
        n.set(Base_Color=n.mix(line, n.mix(n.ramp(wet, 0, 1, 0, .6), col, 0x17181c), 0x050505), Roughness=n.ramp(wet, 0, 1, .74, .24))
        height = n.add('ShaderNodeMath', {0: grit, 1: line}, operation='SUBTRACT').outputs[0]
        n.bump(height, .55, .03)
    sheet(14, 14, bpy.data.materials['asphalt'], place(.7, .4), cells=1)

    def lamp(energy, color, size, spot, aim=(0, 0, .2)):
        l = bpy.data.lights.new('lamp', 'AREA')
        l.energy, l.color, l.size = energy, linear(color), size
        ob = link('lamp', l)
        ob.location = spot
        ob.rotation_euler = (Vector(aim) - Vector(spot)).to_track_quat('-Z', 'Y').to_euler()
        return ob
    lamps = {'key': lamp(215, 0xffc48a, 1.1, (-2.6, 2.9, 3.3)), 'rim': lamp(120, 0x7da2ff, 1.6, (3.6, -.9, 1.7)), 'fill': lamp(34, 0xffe2c4, 3, (0, -1.5, 5))}

    cam = bpy.data.cameras.new('camera')
    ob = link('camera', cam)
    cam.sensor_fit, cam.angle = 'VERTICAL', math.radians(22)
    tilt = math.radians(13)
    ob.location = (0, -math.sin(tilt) * 6, .15 + math.cos(tilt) * 6)
    ob.rotation_euler = (tilt, 0, 0)
    s.camera = ob
    return lamps


def shoot(name):
    lamps = studio()
    rnd.seed(7)
    mood = ICONS[name]() or {}
    if mood.get('fire'):
        lamps['key'].data.energy, lamps['key'].data.color = 90, linear(0xff9a4a)
    if mood.get('cold'):
        lamps['key'].data.energy, lamps['key'].data.color = 130, linear(0xdfeaff)
    if mood.get('dark'):  # what glows has to stand out
        lamps['key'].data.energy = 110
    if mood.get('pool'):
        lamps['key'].data.size, lamps['key'].data.energy, lamps['fill'].data.energy = .4, 260, 12
    if mood.get('fog'):  # a figure, not a still life: light it from behind
        lamps['rim'].location, lamps['rim'].data.energy = (3, 1.6, .9), 260
    bpy.context.scene.render.filepath = os.path.abspath(os.path.join(OUT, name + '.webp'))
    bpy.ops.render.render(write_still=True)


if __name__ == '__main__':
    import characters, preview, props, textures, weapons
    models = os.path.join(HERE, '..', 'src', 'assets', 'models')
    if not os.path.exists(os.path.join(models, 'relief.jpg')):
        textures.build(models)
    rnd.seed(7)
    characters.brutes(); weapons.guns(); props.pickups()
    preview.textured(os.path.abspath(models))
    for c in bpy.data.collections:
        c.hide_render = True
    named = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    os.makedirs(OUT, exist_ok=True)
    for name in named or ICONS:
        shoot(name)
