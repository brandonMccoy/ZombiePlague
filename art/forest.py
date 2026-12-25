"""Builds the woods: firs, pines, dead and burning trees, undergrowth, rocks, and the entrance of the highway bridge. See src/assets/woods.ts.

    blender --background --python art/forest.py

Needs art/library (art/fetch.py). Leaves are pictures taken here of whole scanned plants, a fir sapling for each branch of a fir, on flat cards.
The blue channel of a leaf's second picture says where it is see-through, which for everything else is how rough it is.
Writes src/assets/models/forest.glb and forest/NN.webp. The first pictures are whole sheets of ground, in the order of GROUND.
"""
import math, os, sys
import bpy, numpy as np
from mathutils import Euler, Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
import scans
from scans import LIB, at, cells, model, scale_to
from blockers import box, lump, made, picture, rnd, rod, scatter, still, surface

GROUND = 'burned_ground_01', 'forrest_ground_01', 'river_small_rocks'


def piece(*args, **more):
    """Parts of the same scan share its picture, though each is loaded by itself."""
    p = scans.piece(*args, **more)
    for m in p['parts']:
        for i, mat in enumerate(m.materials):
            name = mat.name.rsplit('.', 1)[0]
            if name != mat.name and name in cells: cells.pop(mat.name, None); m.materials[i] = bpy.data.materials[name]
    return p


# ---- pictures of plants

def widen(px, clear, by):
    """Spreads colour outward from the leaves, so that no edge shows what lay behind."""
    px, known = px * clear[..., None], clear.astype(np.float32)
    for _ in range(by):
        p, k = np.pad(px, ((1, 1), (1, 1), (0, 0))), np.pad(known, 1)
        s = sum(p[1 + y:p.shape[0] - 1 + y, 1 + x:p.shape[1] - 1 + x] for x in (-1, 0, 1) for y in (-1, 0, 1)); n = sum(k[1 + y:k.shape[0] - 1 + y, 1 + x:k.shape[1] - 1 + x] for x in (-1, 0, 1) for y in (-1, 0, 1))
        new = (known == 0) & (n > 0); px[new] = s[new] / n[new][:, None]; known[new] = 1
    px[known == 0] = px[known > 0].mean(0)
    return px


def grow(mask):
    p = np.pad(mask, 1)
    return np.max([p[1 + y:p.shape[0] - 1 + y, 1 + x:p.shape[1] - 1 + x] for x, y in ((0, 0), (1, 0), (-1, 0), (0, 1), (0, -1))], 0)


def portrait(name, scan, only, size=512, above=False, thicker=1, row=None):
    """Takes a picture of one plant from the side, or from above, stretched to fill a square, and keeps it as the material leaf_<name>."""
    for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
    folder = os.path.join(LIB, scan)
    bpy.ops.import_scene.gltf(filepath=os.path.join(folder, scan + '.gltf')); bpy.context.view_layer.update()
    keep = [o for o in bpy.data.objects if o.type == 'MESH' and o.name.split('.')[0] in only.split()]
    assert keep, [o.name for o in bpy.data.objects]
    mats = {m for o in keep for m in o.data.materials}
    meshes = []
    for o in keep:
        m = o.data.copy(); m.transform(o.matrix_world); m.transform(Matrix.Translation(-Vector([(a + b) / 2 for a, b in zip(np.min([v.co for v in m.vertices], 0), np.max([v.co for v in m.vertices], 0))])) if len(keep) > 1 else Matrix()); meshes.append(m)
    for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
    if row:  # Many side by side, `row` metres wide and high.
        rnd.seed(3); sown = []
        for i in range(13):
            m = rnd.choice(meshes).copy(); low = scans.coords(m)[:, 2].min(); m.transform(Matrix.Translation(((i / 12 - .5) * row[0] * .72, rnd.uniform(-.1, .1), 0)) @ Matrix.Rotation(rnd.uniform(0, 6.28), 4, 'Z') @ Matrix.Scale(rnd.uniform(.7, 1.25), 4) @ Matrix.Translation((0, 0, -low))); sown.append(m)
        meshes = sown
    co = np.concatenate([scans.coords(m) for m in meshes]); lo, hi = co.min(0), co.max(0)
    if row: lo[0], hi[0], lo[2], hi[2] = -row[0] / 2, row[0] / 2, 0, row[1]
    mid = (lo + hi) / 2; i, j = (0, 1) if above else (0, 2)
    fit = [1, 1, 1]; fit[i], fit[j] = 1 / (hi[i] - lo[i]), 1 / (hi[j] - lo[j])
    for m in meshes:
        m.transform(Matrix.Diagonal((*fit, 1)) @ Matrix.Translation(-Vector(mid.tolist())))
        bpy.context.collection.objects.link(bpy.data.objects.new('p', m))
    cam = bpy.data.cameras.new('c'); cam.type, cam.ortho_scale = 'ORTHO', 1.02
    eye = bpy.data.objects.new('c', cam); bpy.context.collection.objects.link(eye)
    eye.location, eye.rotation_euler = ((0, 0, 9), (0, 0, 0)) if above else ((0, -9, 0), (math.pi / 2, 0, 0))
    s = bpy.context.scene; s.camera = eye; s.render.engine, s.cycles.samples, s.cycles.use_denoising = 'CYCLES', 24, False
    s.render.resolution_x = s.render.resolution_y = size; s.render.resolution_percentage = 100; s.render.film_transparent = True
    s.view_settings.view_transform, s.render.dither_intensity = 'Raw', 0; s.cycles.transparent_max_bounces = 64; s.cycles.max_bounces = 64
    s.render.image_settings.file_format, s.render.image_settings.color_mode = 'PNG', 'RGBA'
    clear = next((os.path.join(folder, f) for f in os.listdir(folder) if f.startswith('alpha')), None)
    shots = []
    for normal in (False, True):
        for m in mats:
            face = scans.images(m)['color'] if not normal else None
            t = m.node_tree; pic = m.get('pic') or (face and face.name); m['pic'] = pic
            t.nodes.clear(); new, link = t.nodes.new, t.links.new
            image = bpy.data.images[pic]; image.colorspace_settings.name = 'Non-Color'
            tex, glow, out = new('ShaderNodeTexImage'), new('ShaderNodeEmission'), new('ShaderNodeOutputMaterial'); tex.image = image; last = glow.outputs[0]
            if normal:
                geo, cut, put = new('ShaderNodeNewGeometry'), new('ShaderNodeSeparateXYZ'), new('ShaderNodeCombineXYZ'); link(geo.outputs['Normal'], cut.inputs[0])
                for k, (axis, sign) in enumerate(((0, 1), (1, 1), (2, 1)) if above else ((0, 1), (2, 1), (1, -1))):
                    half = new('ShaderNodeMath'); half.operation = 'MULTIPLY_ADD'; half.inputs[1].default_value, half.inputs[2].default_value = sign * .5, .5
                    link(cut.outputs[axis], half.inputs[0]); link(half.outputs[0], put.inputs[k])
                link(put.outputs[0], glow.inputs[0])
            else: link(tex.outputs[0], glow.inputs[0])
            if clear and 'bark' not in m.name:
                hole, mix, a = new('ShaderNodeBsdfTransparent'), new('ShaderNodeMixShader'), new('ShaderNodeTexImage')
                a.image = bpy.data.images.load(clear, check_existing=True); a.image.colorspace_settings.name = 'Non-Color'
                link(a.outputs[0], mix.inputs[0]); link(hole.outputs[0], mix.inputs[1]); link(glow.outputs[0], mix.inputs[2]); last = mix.outputs[0]
            link(last, out.inputs[0])
        s.render.filepath = os.path.join(bpy.app.tempdir, f'{name}{int(normal)}.png'); bpy.ops.render.render(write_still=True)
        shots.append(picture(s.render.filepath, size))
    for m in mats: m.name = 'was' + m.name
    color, relief = shots; mask = color[..., 3]; there = mask > .4
    for _ in range(thicker): mask = grow(mask)
    cells['leaf_' + name] = dict(size=size, color=np.concatenate([widen(color[..., :3], there, 24), np.ones((size, size, 1), np.float32)], -1),
                                 normal=widen(relief[..., :3], there, 24), rough=np.repeat(mask[..., None], 3, 2))
    print('PLANT', name, 'covers', round(float(there.mean()), 2), flush=True)


def leaf(name): return bpy.data.materials.get('leaf_' + name) or bpy.data.materials.new('leaf_' + name)


class Cards:
    """Leafy strips gathered into one mesh. Each can say which way it is lit from, so a crown shades like one soft body."""
    def __init__(self, name): self.name, self.v, self.f, self.uv, self.n = name, [], [], [], []

    def strip(self, root, way, side, long, wide, droop=0.0, bits=2, out=None, u=(0, 1), v=(0, 1), narrow=1.0):
        way, side = Vector(way).normalized(), Vector(side).normalized(); first = len(self.v)
        for i in range(bits + 1):
            t = i / bits; mid = Vector(root) + way * long * t + Vector((0, 0, -droop * long * t * t)); w = wide * (1 + (narrow - 1) * (1 - t))
            for s in (-.5, .5): self.v.append(mid + side * w * s); self.uv.append((u[0] + (u[1] - u[0]) * (s + .5), v[0] + (v[1] - v[0]) * t)); self.n.append((out or side.cross(way)).normalized())
            if i: a = first + i * 2; self.f.append((a - 2, a - 1, a + 1, a))

    def mesh(self):
        m = bpy.data.meshes.new('cards'); m.from_pydata(self.v, [], self.f); m.materials.append(leaf(self.name))
        layer = m.uv_layers.new(name='UVMap').data
        for l in m.loops: layer[l.index].uv = self.uv[l.vertex_index]
        m.shade_smooth(); m.normals_split_custom_set_from_vertices(self.n)
        return m


# ---- trees

def trunk(points, radii, mat, sides=7, metres=1.7):
    """A tapered stem. Bark runs along it without a seam between its rings."""
    v, f, uv = [], [], []
    for i in range(len(points) - 1):
        for e in (0, 1):
            p, r = Vector(points[i + e]), radii[i + e]
            a, b = Vector(points[max(0, i + e - 1)]), Vector(points[min(len(points) - 1, i + e + 1)]); way = (b - a).normalized()
            x = way.cross(Vector((0, 1, 0)) if abs(way.y) < .9 else Vector((1, 0, 0))).normalized(); y = way.cross(x)
            for k in range(sides + 1): c = math.tau * k / sides; v.append(p + (x * math.cos(c) + y * math.sin(c)) * r); uv.append((k / sides * max(1, round(r * 6.28 / metres)) % 1.0001, e))
        for k in range(sides): n = len(v) - 2 * (sides + 1) + k; f.append((n, n + 1, n + sides + 2, n + sides + 1))
    m = bpy.data.meshes.new('trunk'); m.from_pydata(v, [], f); m.materials.append(mat); layer = m.uv_layers.new(name='UVMap').data
    for l in m.loops: layer[l.index].uv = uv[l.vertex_index]
    m.shade_smooth(); return m


def stem(h, r, lean=.02, bits=6):
    a = rnd.uniform(0, 6.28); bend = [rnd.uniform(-1, 1) * .012 * h for _ in range(bits + 1)]
    pts = [(math.cos(a) * lean * h * t * t + bend[i] * t, math.sin(a) * lean * h * t * t, h * t - .3 * (i == 0)) for i in range(bits + 1) for t in [i / bits]]
    return pts, [r * (1.35 if i == 0 else 1 - .93 * i / bits) for i in range(bits + 1)]


def along(pts, z):
    for a, b in zip(pts, pts[1:]):
        if z <= b[2]: t = max(0, (z - a[2]) / (b[2] - a[2])); return Vector([p + (q - p) * t for p, q in zip(a, b)])
    return Vector(pts[-1])


def fir(name, h, spread, seed, low=.07, bare=0.0, tint=(1, 1, 1), step=.42, each=7):
    rnd.seed(seed); pts, radii = stem(h, .011 * h + .06); a, b = Cards('fir1'), Cards('fir2'); z, turn = h * low, 0
    while z < h * .985:
        t = z / h; long = spread * (1 - t) ** .8 * rnd.uniform(.85, 1.1) + .22; n = max(4, round(each * (1 - t * .45)))
        for k in range(n):
            if rnd.random() < bare * (1 - t): continue
            c = turn + math.tau * (k + rnd.uniform(-.25, .25)) / n; r = Vector((math.cos(c), math.sin(c), 0)); up = math.tan(math.radians(-14 + 62 * t ** 1.6 + rnd.uniform(-9, 9)))
            side = Vector((-r.y, r.x, rnd.uniform(-.45, .45))); l = long * rnd.uniform(.75, 1.12)
            rnd.choice((a, b)).strip(along(pts, z + rnd.uniform(-.12, .12)), r + Vector((0, 0, up)), side, l, l * .56 + .12, .16 * (1 - t), 2, r * .75 + Vector((0, 0, .8)))
        z += step * (1 - t * .45) * h / 11; turn += 1.1
    # The very tip is a small tree of its own.
    for c in (0, 1.57): a.strip(along(pts, h * .93), (0, 0, 1), (math.cos(c), math.sin(c), 0), h * .1 + .15, .35, 0, 1, Vector((0, 0, 1)))
    # Needles near the stem get no light.
    shade = lambda x, y, z: tuple(k * (.3 + .7 * min(1, (math.hypot(x, y) / (spread * max(.12, 1 - z / h) ** .8 + .2)) ** 1.1)) for k in tint)
    model(name, dict(p=made(trunk(pts, radii, surface('pine_bark'))), m=Matrix(), tint=(.5, .46, .42)), dict(p=made(*[c.mesh() for c in (a, b) if c.v]), m=Matrix(), tint=shade))


def pine(name, h, seed, tint=(1, 1, 1)):
    """Bare below, with a loose crown on top."""
    rnd.seed(seed); pts, radii = stem(h, .012 * h + .05, .05); c = Cards('pine'); limbs = []
    for i in range(34):
        t = .5 + .48 * (i / 33) ** .9; a = i * 2.4 + rnd.uniform(-.3, .3); r = Vector((math.cos(a), math.sin(a), 0)); long = (1.0 - (t - .5) * 1.35) * rnd.uniform(1.4, 2.3)
        root = along(pts, h * t); tip = root + r * long + Vector((0, 0, long * rnd.uniform(.05, .45))); mid = root.lerp(tip, .5) + Vector((0, 0, -.08 * long))
        if i % 2 == 0: limbs.append(rod([root, mid, tip], .035 + .02 * (1 - t), surface('pine_bark'), 3))
        for k in range(4):
            q = root.lerp(tip, .45 + .55 * k / 3); w = (r + Vector((rnd.uniform(-.9, .9), rnd.uniform(-.9, .9), rnd.uniform(.0, .8)))).normalized(); s = w.cross(Vector((0, 0, 1))) + Vector((0, 0, rnd.uniform(-.4, .4)))
            c.strip(q, w, s, rnd.uniform(.9, 1.35), rnd.uniform(.7, .95), .1, 1, r * .6 + Vector((0, 0, .8)))
    for i in range(7):  # Broken stubs lower down.
        z, a = h * rnd.uniform(.15, .5), rnd.uniform(0, 6.28); p = along(pts, z); limbs.append(rod([p, p + Vector((math.cos(a), math.sin(a), rnd.uniform(-.3, .2))) * rnd.uniform(.4, .9)], .025, surface('pine_bark'), 3))
    top = h * .75
    shade = lambda x, y, z: tuple(k * (.38 + .62 * min(1, math.sqrt(x * x + y * y + ((z - top) * .7) ** 2) / 2.1)) for k in tint)
    model(name, dict(p=made(trunk(pts, radii, surface('pine_bark')), *limbs), m=Matrix(), tint=(.55, .48, .42)), dict(p=made(c.mesh()), m=Matrix(), tint=shade))


def dead(name, h, seed, tone, broken=False):
    rnd.seed(seed); bark = surface('pine_bark'); pts, radii = stem(h, .012 * h + .07, .04); parts = []
    if broken: radii[-1] = radii[1] * .5
    parts.append(trunk(pts, radii, bark))
    if broken:  # Splinters where the top snapped off.
        for k in range(6): a = k * 1.05; p = Vector(pts[-1]) + Vector((math.cos(a), math.sin(a), 0)) * radii[-1] * .7; parts.append(rod([p - Vector((0, 0, .2)), p + Vector((0, 0, rnd.uniform(.2, .7)))], .035, bark, 3))
    for i in range(24 if not broken else 13):
        t = rnd.uniform(.2, .96); a = i * 2.4; r = Vector((math.cos(a), math.sin(a), rnd.uniform(-.1, .5))); long = (1.1 - t) * rnd.uniform(1.2, 2.6) + .3; root = along(pts, h * t)
        knee = root + r * long * .5 + Vector((0, 0, rnd.uniform(-.1, .15))); tip = knee + (r + Vector((rnd.uniform(-.5, .5), rnd.uniform(-.5, .5), rnd.uniform(-.2, .5)))) * long * .5
        parts.append(rod([root, knee, tip], .016 + .028 * (1 - t), bark, 3))
        for _ in range(2):
            s = root.lerp(knee, rnd.uniform(.4, 1)); parts.append(rod([s, s + (r + Vector([rnd.uniform(-1, 1) for _ in range(3)])) * long * .28], .012, bark, 3))
    model(name, dict(p=made(*parts), m=Matrix(), tint=tone))


# ---- undergrowth

def fern(name, seed, n, tint, size=1.0):
    """Fronds cut straight from the scan's own picture, where they lie side by side."""
    rnd.seed(seed); c = Cards('fern'); fronds = ((.09, .245, .09, .92), (.33, .455, .22, .985), (.52, .67, .5, .985), (.725, .86, .12, .93), (.505, .63, .03, .5))
    for i in range(n):
        a = math.tau * (i + rnd.uniform(-.3, .3)) / n * (1 if i < n * .6 else 1.7); lift = .55 if i < n * .6 else 1.2; r = Vector((math.cos(a), math.sin(a), 0)); u0, u1, v0, v1 = fronds[i % 5]; long = size * rnd.uniform(.6, .85) * (1 if v1 - v0 > .6 else .7)
        c.strip(r * .03, r + Vector((0, 0, lift)), (-r.y, r.x, rnd.uniform(-.2, .2)), long, long * (u1 - u0) / (v1 - v0) * 1.25, .5, 3, r * .4 + Vector((0, 0, .9)), (u0, u1), (v0, v1))
    model(name, dict(p=made(c.mesh()), m=Matrix(), tint=lambda x, y, z: tuple(k * (.35 + .65 * min(1, math.hypot(x, y) / (size * .4))) for k in tint)))


def bush(name, plant, seed, n, w, h, tint, long=.8, wide=.6, twigs=5):
    rnd.seed(seed); c = Cards(plant); sticks = []
    for i in range(n):
        a, k = i * 2.4, math.sqrt((i + .5) / n); r = Vector((math.cos(a), math.sin(a), 0)); p = Vector((r.x * k * w * .32, r.y * k * w * .32, h * rnd.uniform(.05, .5) * (1.25 - k)))
        way = r * (.3 + k * .7) + Vector((0, 0, 1.15 - k * .55)); l = long * rnd.uniform(.75, 1.2)
        c.strip(p, way, Vector((-r.y, r.x, 0)) + Vector([rnd.uniform(-.5, .5) for _ in range(3)]), l, wide * rnd.uniform(.8, 1.2), .15, 1, r * .55 + Vector((0, 0, .8)))
    for i in range(twigs): a = rnd.uniform(0, 6.28); sticks.append(rod([(0, 0, 0), (math.cos(a) * w * .25, math.sin(a) * w * .25, h * .55), (math.cos(a) * w * .42, math.sin(a) * w * .42, h * .8)], .012, surface('pine_bark'), 3))
    placed = [dict(p=made(c.mesh()), m=Matrix(), tint=lambda x, y, z: tuple(q * (.28 + .72 * min(1, max(z / h, math.hypot(x, y) / (w * .5)))) for q in tint))]
    if sticks: placed.append(dict(p=made(*sticks), m=Matrix(), tint=(.45, .38, .33)))
    model(name, *placed)
    return placed


def tuft(name, seed, n, h, tint, spread=.16):
    rnd.seed(seed); c = Cards('grass')
    for i in range(n):
        # Narrow, upright and turned any way: broad ones that lean out look like the petals of a flower from above.
        a, b, k, u, tall = i * 2.4 + rnd.uniform(-.3, .3), rnd.uniform(0, 6.28), math.sqrt((i + .5) / n) * spread, rnd.uniform(.1, .56), h * rnd.uniform(.6, 1.2); r = Vector((math.cos(a), math.sin(a), 0))
        c.strip(r * k, r * rnd.uniform(-.1, .28) + Vector((0, 0, 1)), (math.cos(b), math.sin(b), 0), tall, tall * rnd.uniform(.6, .85), .08, 1, r * .3 + Vector((0, 0, 1)), u=(u, u + .34))
    model(name, dict(p=made(c.mesh()), m=Matrix(), tint=lambda x, y, z: tuple(q * (.3 + .7 * min(1, z / h)) for q in tint)))


# ---- what blocks the way

def fallen():
    rnd.seed(5); bark = surface('pine_bark'); pts = [(-3.9, 0, .5), (-2.5, .05, .52), (-1, .08, .5), (.5, .02, .46), (2, -.05, .4), (3.4, -.08, .34), (4.6, -.05, .28)]
    parts, c, d = [trunk(pts, [.46, .4, .36, .31, .25, .18, .07], bark)], Cards('fir1'), Cards('fir2')
    for i in range(70):
        x = -1.2 + 5.6 * (i + rnd.random()) / 70; r = Vector((rnd.uniform(.35, .9), rnd.uniform(-1, 1), rnd.uniform(-.25, 1.1))).normalized(); long = min(1.55, (5 - x) * .5 + .3) * rnd.uniform(.7, 1.1)
        if r.z < 0: r.y = math.copysign(1, r.y)
        side = r.cross(Vector((rnd.uniform(-.4, .4), rnd.uniform(-.3, .3), 1)))
        rnd.choice((c, d)).strip((x, 0, .45), r, side, long, long * .6, .22, 2, Vector((0, r.y * .7, .8)))
    roots = piece('root_cluster_01', tris=2600)
    placed = [dict(p=made(*parts), m=Matrix(), tint=(.55, .5, .46)), dict(p=made(c.mesh(), d.mesh()), m=Matrix(), tint=(.62, .56, .34)), at(roots, -4.0, 0, .02, 90, scale_to(roots, 1.9, 1.1, 1.5), (.55, .5, .45))]
    # The earth it tore out.
    dirt = surface('brown_mud', 256)
    for i in range(9): s = rnd.uniform(.35, .8); placed.append(at(made(lump(s, s * .8, s * .6, dirt)), -4.1 + rnd.uniform(-.3, .5), rnd.uniform(-.7, .7), rnd.uniform(.1, .8), rnd.uniform(0, 360), 1, (.6, .52, .45)))
    model('fallentree1', *placed)


def brushfire():
    for v in (1, 2):
        rnd.seed(30 + v); bark, parts = surface('pine_bark'), []
        for i in range(16):
            x, y, l = rnd.uniform(-2.9, 2.9), rnd.uniform(-.8, .8), rnd.uniform(1.8, 3.6); a, up, r = rnd.uniform(-.5, .5) + (1.57 if i % 4 == 0 else 0), rnd.uniform(-.3, .35), rnd.uniform(.09, .24); z = .16 + 1.0 * (i / 16) * (1 - (abs(x) / 4.4) ** 2)
            if i % 4 == 0: l = min(l, 2.4)
            e = Vector((math.cos(a), math.sin(a), up)) * l / 2; p = Vector((max(-4 + abs(e.x), min(4 - abs(e.x), x)), max(-1.4 + abs(e.y), min(1.4 - abs(e.y), y)), z + abs(e.z) * .5)); parts.append(trunk([p - e, p + e * .1 + Vector((0, 0, .04)), p + e], [r, r * .9, r * .7], bark, 7))
        for i in range(110):
            p = Vector((rnd.uniform(-3.7, 3.7), rnd.gauss(0, .55), rnd.uniform(.05, .9))); p.z *= 1 - (abs(p.x) / 4.3) ** 2; w = Vector((rnd.uniform(-1, 1), rnd.uniform(-.7, .7), rnd.uniform(-.1, .8))) * rnd.uniform(.4, .9)
            parts.append(rod([p, p + w * .5 + Vector((0, 0, .06)), p + w], rnd.uniform(.012, .04), bark, 3))
        ash = still(made(heap(7.8, 2.9, .45, surface('burned_ground_01', 1024), v)), (.3, .3, .3))
        model(f'brushfire{v}', ash, dict(p=made(*parts), m=Matrix(), tint=(.13, .115, .105)))


def heap(w, d, h, mat, seed):
    from blockers import mound
    return mound(w, d, h, mat, 2.4, seed, .1, .1)


def rocks():
    a = [piece('rock_moss_set_01', f'rock_moss_set_01_rock0{i}', tris=900) for i in range(1, 7)]
    b = [piece('rock_moss_set_02', f'rock_moss_set_02_rock{i}', tris=500) for i in ('09', '12', '10', '11')]
    grey = (.72, .72, .68)
    def fit(p, *size): return scale_to(p, *size)
    model('boulders1', at(a[0], -1.15, .1, -.15, 80, fit(a[0], 2.4, 2.9, 2.0), grey), at(a[4], 1.2, .25, -.15, 100, fit(a[4], 2.5, 2.7, 1.7), grey), at(a[3], .1, -.75, -.12, 20, .85, grey), at(b[0], -1.9, -1.1, -.08, 40, .8, grey), at(b[1], 1.7, -1.15, -.08, 130, .8, grey))
    model('boulders2', at(a[1], .9, .2, -.15, 95, fit(a[1], 2.6, 3.0, 2.1), grey), at(a[2], -1.35, -.1, -.12, 30, fit(a[2], 2.1, 2.2, 1.5), grey), at(a[5], -.2, .9, -.1, 200, .75, grey), at(b[2], -.35, -1.2, -.08, 75, .75, grey), at(b[3], 1.9, -1.1, -.12, 10, .62, grey))
    model('boulder1', at(a[2], 0, 0, -.12, 0, fit(a[2], 2.15, 1.85, 1.35), grey)); model('boulder2', at(a[3], 0, 0, -.12, 90, fit(a[3], 1.85, 2.15, 1.5), grey)); model('boulder3', at(a[5], 0, 0, -.12, 90, fit(a[5], 1.8, 2.2, 1.2), grey))
    for i, p in enumerate(b[:3]): model(f'rock{i + 1}', at(p, 0, 0, -.1, i * 50, .55, grey))


def lying():
    s1, s2 = piece('tree_stump_01', tris=1300), piece('tree_stump_02', tris=1300, size=256)
    model('stump1', at(s1, 0, 0, -.05, 0, scale_to(s1, 1.05, 1.05, .62), (.7, .64, .58))); model('stump2', at(s2, 0, 0, -.05, 70, scale_to(s2, 1.05, 1.05, .55), (.7, .64, .58)))
    long, long2 = piece('dead_tree_trunk_02', tris=1500), piece('dead_tree_trunk', tris=1200)
    k = long['size']; model('log1', at(long, 0, 0, -.06, 0 if k[0] > k[1] else 90, scale_to(long, *((4, .85) if k[0] > k[1] else (.85, 4)), .72), (.6, .56, .52)))
    k = long2['size']; model('log2', at(long2, 0, 0, -.06, 0 if k[0] > k[1] else 90, scale_to(long2, *((4, .85) if k[0] > k[1] else (.85, 4)), .68), (.55, .5, .46)))
    dry = [piece('dry_branches_medium_01', f'dry_branches_medium_01_{c}', tris=420, size=256) for c in 'abc']
    # Scanned standing up, so tip them over.
    model('deadwood1', at(dry[0], -.6, 0, .12, 0, 1.1, (.5, .45, .4), (0, 84)), at(dry[1], -.4, .2, .1, 40, 1, (.5, .45, .4), (0, 86)), at(dry[2], -.3, -.3, .1, -30, 1.1, (.55, .5, .44), (0, 82)))
    model('deadwood2', at(dry[1], -.5, .1, .1, 15, 1.2, (.42, .38, .34), (0, 86)), at(dry[2], .3, .3, .1, 200, 1, (.45, .4, .36), (0, 85)))


# ---- the bridge. It leaves along +x, and the middle of its threshold is the origin.

def beam(a, b, w, h, mat, metres=2.4):
    a, b = Vector(a), Vector(b); d = b - a; m = box(d.length, w, h, mat, metres); m.transform(Matrix.Translation((a + b) / 2) @ d.to_track_quat('X', 'Z').to_matrix().to_4x4()); return m


def slab(x0, x1, y0, y1, z0, z1, mat, metres=2.4):
    """A long box in pieces no longer than one picture."""
    out = []; n = max(1, math.ceil((x1 - x0) / metres)); k = max(1, math.ceil((y1 - y0) / metres)); q = max(1, math.ceil((z1 - z0) / metres))
    for i in range(n):
        for j in range(k):
            for l in range(q):
                a, b = (x1 - x0) / n, (y1 - y0) / k; c = (z1 - z0) / q; m = box(a, b, c, mat, metres); m.transform(Matrix.Translation((x0 + a * (i + .5), y0 + b * (j + .5), z0 + c * (l + .5)))); out.append(m)
    return out


def bridge():
    rnd.seed(8); steel, conc, road = surface('green_metal_rust'), surface('concrete_layers_02'), surface('asphalt_04', 256)
    W, paint = 9, (.42, .5, .44)
    for name, s in (('bridgetower1', -1), ('bridgetower2', 1)):
        y = s * (W + 1.6); parts, foot = [], slab(-1.6, 1.6, y - 1.25, y + 1.25, -7.5, 1.3, conc, 3) + slab(-1.2, 1.2, y - .95, y + .95, 1.3, 1.75, conc, 3)
        for x in (-.75, .75):
            for d in (-.5, .5):
                for z in range(0, 16, 4): parts.append(beam((x * (1 - z * .012), y + d, 1.7 + z), (x * (1 - (z + 4) * .012), y + d, 5.7 + z), .3, .3, steel))
        for i in range(10):
            z = 1.9 + i * 1.58
            for d in (-.5, .5):
                parts.append(beam((-.72, y + d, z), (.72, y + d, z + 1.5), .1, .05, steel)); parts.append(beam((.72, y + d, z), (-.72, y + d, z + 1.5), .1, .05, steel)); parts.append(beam((-.72, y + d, z), (.72, y + d, z), .16, .12, steel))
            for x in (-.72, .72): parts.append(beam((x, y - .5, z), (x, y + .5, z + 1.5), .09, .05, steel)); parts.append(beam((x, y - .5, z), (x, y + .5, z), .14, .12, steel))
        parts += [beam((-.95, y, 17.8), (.95, y, 17.8), 1.5, .3, steel), beam((-.5, y, 18.1), (.5, y, 18.1), .8, .5, steel)]
        # The main cable: down to an anchor on land, and in a long sag over the river, with a rope to the deck every 3 m.
        cable = [(-24, y, .8), (-12, y, 8.8), (0, y, 18.4)] + [(x, y, 18.4 * (1 - x / 62) ** 2 + 1.2) for x in range(6, 43, 6)]
        parts.append(rod(cable, .17, steel, 6))
        for x in range(3, 42, 3): parts.append(rod([(x, y, 0), (x, y, 18.4 * (1 - x / 62) ** 2 + 1.2)], .035, steel, 4))
        foot += slab(-26, -22.6, y - 1, y + 1, -.4, 1.5, conc, 3)
        model(name, dict(p=made(*foot), m=Matrix(), tint=(.62, .6, .56)), dict(p=made(*parts), m=Matrix(), tint=paint))
    # The high beams that join the towers.
    parts = []
    for z in (12.5, 16.2):
        parts += [beam((-.4, y, z), (-.4, y + 3.55, z), .22, .4, steel) for y in np.arange(-W - 1.6, W + 1, 3.55)] + [beam((.4, y, z), (.4, y + 3.55, z), .22, .4, steel) for y in np.arange(-W - 1.6, W + 1, 3.55)]
    for i in range(6): y = -W - 1.6 + i * 3.55; parts += [beam((0, y, 12.5), (0, y + 1.77, 16.2), .16, .16, steel), beam((0, y + 1.77, 16.2), (0, y + 3.55, 12.5), .16, .16, steel)]
    model('bridgeportal1', dict(p=made(*parts), m=Matrix(), tint=paint))
    # 42 m of deck, more than the camera can see from its threshold.
    top = slab(0, 42, -W - .6, W + .6, -.55, -.02, road, 4.7); sides, iron = [], []
    for s in (-1, 1):
        y = s * (W + .35); sides += slab(0, 42, y - .3, y + .3, -.02, .3, conc, 3)
        for x in np.arange(0, 42, 3): iron += [beam((x, y, .3), (x, y, 1.25), .1, .1, steel), beam((x, y, 1.22), (x + 3, y, 1.22), .12, .1, steel), beam((x, y, .78), (x + 3, y, .78), .07, .05, steel)]
        for x in np.arange(0, 42, 3): iron += [beam((x, s * (W + .3), -.6), (x + 3, s * (W + .3), -.6), .4, .5, steel), beam((x, s * (W + .3), -3), (x + 3, s * (W + .3), -3), .3, .3, steel), beam((x, s * (W + .3), -3), (x + 1.5, s * (W + .3), -.6), .18, .18, steel), beam((x + 1.5, s * (W + .3), -.6), (x + 3, s * (W + .3), -3), .18, .18, steel)]
    # A steel comb where the bridge begins, so that it can grow in the heat.
    comb = slab(-.25, .25, -W, W, -.2, .012, steel, 2.4)
    # Its lines go on from the road's.
    lines = lambda ys, wide, xs: sum((slab(a, b, y - wide, y + wide, -.03, -.012, conc, 3) for y in ys for a, b in xs), [])
    white = lines((-W + .75, W - .75), .07, [(.25, 42)]) + lines((-W / 2, W / 2), .065, [(x, x + 3.06) for x in range(8, 40, 9)]); gold = lines((-.13, .13), .06, [(.25, 42)])
    model('bridgedeck1', dict(p=made(*top), m=Matrix(), tint=(.36, .36, .37)), dict(p=made(*sides), m=Matrix(), tint=(.6, .58, .54)), dict(p=made(*iron), m=Matrix(), tint=paint), dict(p=made(*comb), m=Matrix(), tint=(.2, .2, .21)), dict(p=made(*white), m=Matrix(), tint=(.85, .83, .78)), dict(p=made(*gold), m=Matrix(), tint=(.85, .5, .08)))
    # What holds up the land beside it.
    model('bridgebank1', dict(p=made(*slab(-1, .3, -W - 4, W + 4, -7.5, -.6, conc, 3)), m=Matrix(), tint=(.5, .48, .44)))
    # 4 m of guard rail, along x.
    guard, zinc = [], surface('metal_plate', 256)
    for z, w in ((.72, .05), (.58, .09), (.44, .05)): guard.append(beam((-2, -w, z), (2, -w, z), .035, .17, zinc))
    model('guardrail1', dict(p=made(*guard, *[beam((x, .08, -.2), (x, .08, .82), .12, .12, zinc) for x in (-1, 1)]), m=Matrix(), tint=(.6, .6, .58)))


if __name__ == '__main__':
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for g in GROUND: surface(g, 1024)
    portrait('fir1', 'fir_sapling', 'fir_sapling_a'); portrait('fir2', 'fir_sapling', 'fir_sapling_b'); portrait('pine', 'pine_sapling_small', 'pine_sapling_small_a')
    portrait('shrub', 'shrub_04', 'shrub_04', thicker=0); portrait('nettle', 'nettle_plant', 'nettle_plant_tall_a_LOD0'); portrait('grass', 'grass_medium_02', 'grass_medium_02_c grass_medium_02_d grass_medium_02_e', thicker=0, row=(.8, .42))
    fern_folder = os.path.join(LIB, 'fern_02'); a, tex = picture(os.path.join(fern_folder, next(f for f in os.listdir(fern_folder) if f.startswith('alpha'))), 512), os.path.join(fern_folder, 'textures', 'fern_02_')
    cells['leaf_fern'] = dict(size=512, color=picture(tex + 'diff_1k.jpg', 512), normal=picture(tex + 'nor_gl_1k.jpg', 512), rough=a)
    for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)

    fir('fir1', 12, 2.5, 1, tint=(.62, .72, .6)); fir('fir2', 10.5, 2.1, 2, tint=(.66, .7, .52)); fir('fir3', 13.5, 2.7, 3, .16, .25, (.55, .66, .58)); fir('sapling1', 3, 1.0, 4, .06, 0, (.7, .8, .6), 1.0, 6); fir('sapling2', 4.6, 1.3, 5, .06, .1, (.66, .74, .55), .75, 6)
    pine('pine1', 12, 6, (.75, .82, .6)); pine('pine2', 10.5, 7, (.72, .76, .55))
    dead('deadtree1', 9.5, 8, (.5, .47, .44)); dead('deadtree2', 5.2, 9, (.42, .39, .36), True)
    dead('firetree1', 10.5, 10, (.1, .09, .085)); dead('firetree2', 6.5, 11, (.1, .09, .085), True)
    fern('fern1', 12, 11, (.62, .74, .5)); fern('fern2', 13, 9, (.78, .62, .36), .9); fern('fern3', 14, 12, (.5, .64, .42), 1.2)
    bush('bush1', 'shrub', 15, 22, 1.7, 1.1, (.6, .62, .42)); bush('bush2', 'nettle', 16, 26, 1.5, 1.0, (.55, .7, .42), .85, .42, 0); bush('bush3', 'shrub', 17, 18, 1.4, .9, (.66, .5, .34))
    thick = []
    for i, (x, y, z) in enumerate(((-1.7, .1, 0), (-.6, -.2, .15), (.5, .2, .1), (1.6, -.1, 0), (-1.1, .35, .5), (1.0, .3, .45), (0, 0, .55))):
        for q in scans.made[-1 - i % 3][1]: thick.append(dict(q, m=Matrix.Translation((x, y, z)) @ Euler((0, 0, i * 1.3)).to_matrix().to_4x4() @ Matrix.Scale(1.05, 4)))
    model('thicket1', *thick)
    tuft('grass1', 18, 11, .55, (1, .84, .5), .42); tuft('grass2', 19, 10, .68, (.95, .84, .48), .34); tuft('grass3', 20, 8, .38, (.55, .62, .36), .24)
    fallen(); brushfire(); rocks(); lying(); bridge()
    for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
    scans.export('forest')
