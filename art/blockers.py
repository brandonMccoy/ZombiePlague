"""Builds what closes a street: rubble, burning garbage, bodies, razor wire, a barricade and police barriers. See src/assets/blockers.ts for the rest.

    blender --background --python art/blockers.py [-- rubble trashfire ...]

Needs art/library (art/fetch.py) and art/people.blend (art/people.py). Things are dropped into place by Blender's physics, so heaps lie as they would.
Writes src/assets/models/blockers.glb and blockers/NN.webp. With names after --, it builds only those, into blockers-test-<first name>.
"""
import math, os, random, subprocess, sys, time
import bpy, numpy as np
from mathutils import Euler, Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
import scans
from scans import OUT, at, cells, coords, model, piece, simplify

TEXTURES = os.path.join(HERE, 'library', 'textures')
rnd = random.Random(11)


# ---- pictures

def picture(path, size):
    img = bpy.data.images.load(path)
    img.colorspace_settings.name = 'Non-Color'; img.alpha_mode = 'CHANNEL_PACKED'
    img.scale(size, size)
    px = np.empty(size * size * 4, np.float32); img.pixels.foreach_get(px)
    bpy.data.images.remove(img)
    return px.reshape(size, size, 4)[::-1].copy()


def surface(name, size=512, tone=(1, 1, 1)):
    """A material that shows one of the scanned surfaces."""
    if name not in cells:
        folder = os.path.join(TEXTURES, name)
        got = {k: picture(os.path.join(folder, f'{f}.jpg'), size) for k, f in (('color', 'color'), ('normal', 'normal'), ('rough', 'rough')) if os.path.exists(os.path.join(folder, f'{f}.jpg'))}
        got['color'][..., :3] *= tone
        cells[name] = dict(size=size, **got)
    return bpy.data.materials.get(name) or bpy.data.materials.new(name)


def noise(n, scales, seed):
    r, out, line = np.random.default_rng(seed), np.zeros((n, n), np.float32), np.linspace(0, 1, n, endpoint=False)
    for across, share in scales:
        grid = r.random((across + 1,) * 2).astype(np.float32); i = (line * across).astype(int); f = line * across - i; f = f * f * (3 - 2 * f)
        rows = grid[i] * (1 - f)[:, None] + grid[i + 1] * f[:, None]
        out += share * (rows[:, i] * (1 - f) + rows[:, i + 1] * f)
    return out


def board():
    """Painted rails for the police barriers: lettering above, stripes below, both worn down to the wood."""
    name, n = 'policeboard', 512
    path = os.path.join(HERE, 'library', 'policeboard.png')
    if not os.path.exists(path):
        draw = f"""Add-Type -AssemblyName System.Drawing
$b = New-Object Drawing.Bitmap 1024,1024; $g = [Drawing.Graphics]::FromImage($b); $g.SmoothingMode = 'AntiAlias'; $g.TextRenderingHint = 'AntiAlias'
$g.Clear([Drawing.Color]::FromArgb(214,208,192)); $g.FillRectangle((New-Object Drawing.SolidBrush ([Drawing.Color]::FromArgb(28,62,140))), 0, 0, 1024, 128)
$f = New-Object Drawing.Font 'Arial', 50, ([Drawing.FontStyle]::Bold), ([Drawing.GraphicsUnit]::Pixel); $s = New-Object Drawing.StringFormat; $s.Alignment = 'Center'; $s.LineAlignment = 'Center'
$g.DrawString('POLICE LINE  DO NOT CROSS', $f, [Drawing.Brushes]::White, (New-Object Drawing.RectangleF 0, 0, 1024, 132), $s)
$o = New-Object Drawing.SolidBrush ([Drawing.Color]::FromArgb(205,84,22))
for ($x = -128; $x -lt 1024; $x += 128) {{ $g.FillPolygon($o, [Drawing.Point[]]@((New-Object Drawing.Point $x,256), (New-Object Drawing.Point ($x+64),256), (New-Object Drawing.Point ($x+192),128), (New-Object Drawing.Point ($x+128),128))) }}
$b.Save('{path}')"""
        subprocess.run(['powershell', '-NoProfile', '-Command', draw], check=True)
    if name not in cells:
        surface('wood_planks_grey', 512)
        wood, c = cells['wood_planks_grey'], picture(path, n)
        worn = np.clip((noise(n, ((5, .3), (17, .3), (60, .25), (150, .15)), 5) - .6) * 12, 0, 1)[..., None]
        dirt = (.55 + .6 * noise(n, ((4, .5), (13, .3), (50, .2)), 6))[..., None]
        c[..., :3] = (c[..., :3] * (1 - worn) + wood['color'][..., :3] * .8 * worn) * dirt
        cells[name] = dict(size=n, color=c, normal=wood['normal'], rough=wood['rough'])
    return bpy.data.materials.get(name) or bpy.data.materials.new(name)


# ---- shapes

def mesh(verts, faces, mat, metres=2.4, uv=None):
    """A mesh with a surface laid on along each face's main axis, never across the edge of the picture."""
    m = bpy.data.meshes.new('m'); m.from_pydata([tuple(v) for v in verts], [], faces); m.materials.append(mat); m.validate(); m.update()
    layer = m.uv_layers.new(name='UVMap').data
    ox, oy = rnd.random(), rnd.random()
    for p in m.polygons:
        if uv:
            q = uv(p, m)
        else:
            a = max(range(3), key=lambda i: abs(p.normal[i])); i, j = ((1, 2), (0, 2), (0, 1))[a]
            q = [(m.vertices[v].co[i] / metres + ox, m.vertices[v].co[j] / metres + oy) for v in p.vertices]
            low = [min(c[k] for c in q) for k in (0, 1)]; span = [max(c[k] for c in q) - low[k] for k in (0, 1)]
            start = [min(low[k] % 1, max(0, .995 - span[k])) for k in (0, 1)]
            q = [tuple(start[k] + (c[k] - low[k]) / max(1, span[k] / .99) for k in (0, 1)) for c in q]
        for li, c in zip(p.loop_indices, q): layer[li].uv = c
    return m


def made(*meshes):
    co = np.concatenate([coords(m) for m in meshes])
    return dict(parts=list(meshes), size=co.max(0) - co.min(0))


def box(w, d, h, mat, metres=2.4, bend=0.0):
    x, y, z = w / 2, d / 2, h / 2
    v = [Vector((sx * x, sy * y, sz * z)) for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)]
    for c in v: c += Vector([rnd.uniform(-bend, bend) for _ in range(3)])
    return mesh(v, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], mat, metres)


def hull(points, mat, metres=2.4):
    import bmesh
    b = bmesh.new()
    for p in points: b.verts.new(p)
    bmesh.ops.convex_hull(b, input=b.verts)
    bmesh.ops.delete(b, geom=[v for v in b.verts if not v.link_faces], context='VERTS')
    b.verts.index_update()
    v, f = [x.co.copy() for x in b.verts], [[x.index for x in p.verts] for p in b.faces]; b.free()
    return mesh(v, f, mat, metres)


def lump(w, d, h, mat, metres=2.4):
    """A block broken off something bigger."""
    return hull([(rnd.choice((-1, 1)) * w / 2 * rnd.uniform(.45, 1), rnd.choice((-1, 1)) * d / 2 * rnd.uniform(.45, 1), rnd.choice((-1, 1)) * h / 2 * rnd.uniform(.6, 1)) for _ in range(15)], mat, metres)


def plate(w, d, thick, mat, metres=2.4, notch=.22, step=0.0):
    """A broken piece of floor or wall. `step` follows the courses of a brick wall. The outline is star shaped, so a fan fills it."""
    n, ring = 18, []
    for i in range(n):
        a = math.tau * i / n; c, s = math.cos(a), math.sin(a); r = 1 / max(abs(c) / (w / 2), abs(s) / (d / 2)) * (1 - rnd.random() * notch)
        x, y = c * r, s * r
        if step: y = round(y / step) * step
        ring.append((x, y))
    v = [(x, y, z) for z in (-thick / 2, thick / 2) for x, y in ring] + [(0, 0, -thick / 2), (0, 0, thick / 2)]
    f = [t for i in range(n) for t in ((i, (i + 1) % n, n + (i + 1) % n, n + i), (2 * n, (i + 1) % n, i), (2 * n + 1, n + i, n + (i + 1) % n))]
    return mesh(v, f, mat, metres)


def rod(points, r, mat, sides=4):
    v, f = [], []
    for i, p in enumerate(points):
        p = Vector(p); way = (Vector(points[min(i + 1, len(points) - 1)]) - Vector(points[max(i - 1, 0)])).normalized()
        side = way.cross(Vector((0, 0, 1)) if abs(way.z) < .9 else Vector((1, 0, 0))).normalized(); up = side.cross(way)
        v += [p + (side * math.cos(math.tau * k / sides) + up * math.sin(math.tau * k / sides)) * r for k in range(sides)]
        if i: f += [((i - 1) * sides + k, (i - 1) * sides + (k + 1) % sides, i * sides + (k + 1) % sides, i * sides + k) for k in range(sides)]
    return mesh(v, f, mat)


def mound(w, d, h, mat, metres=2.4, seed=1, rough=.16, skirt=.16, flat=2.4, steep=.9):
    """Low heap of dirt under everything else. It reaches a little into the ground, for kerbs."""
    nx, ny = int(w / .28), int(d / .28); lump_, small = noise(64, ((5, .6), (12, .4)), seed), noise(64, ((30, 1),), seed + 1)
    v, tile = [], 8  # Squares to one picture, so that its edges fall between them.
    for j in range(ny + 1):
        for i in range(nx + 1):
            u, t = i / nx * 2 - 1, j / ny * 2 - 1
            # A rounded box from above, so that it fills the footprint.
            edge = (abs(u) ** 7 + abs(t) ** flat) ** .5; n = lump_[min(63, int(j / ny * 63)), min(63, int(i / nx * 63))]; k = max(0.0, 1 - edge - (n - .4) * .5)
            z = h * min(1, k) ** steep * (.62 + .76 * n) + (small[min(63, int(j / ny * 63)), min(63, int(i / nx * 63))] - .5) * rough * min(1, k * 5)
            v.append((u * w / 2, t * d / 2, z if k > 0 else -skirt))
    m = mesh(v, [(j * (nx + 1) + i, j * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i) for j in range(ny) for i in range(nx)], mat, metres,
             uv=lambda p, m: [((p.index % nx % tile + a) / tile, (p.index // nx % tile + b) / tile) for a, b in ((0, 0), (1, 0), (1, 1), (0, 1))])
    m.shade_smooth()
    return m


# ---- physics

def world():
    """An empty scene with gravity and a floor."""
    for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
    s = bpy.context.scene
    if s.rigidbody_world: bpy.ops.rigidbody.world_remove()
    bpy.ops.rigidbody.world_add()
    s.rigidbody_world.substeps_per_frame, s.rigidbody_world.solver_iterations = 8, 20
    solid(box(40, 40, 1, surface('concrete_layers_02'), 60), Matrix.Translation((0, 0, -.5)), 'BOX')


def add(o, kind, shape, mass=1.0, friction=.8):
    bpy.context.collection.objects.link(o)
    with bpy.context.temp_override(object=o, active_object=o): bpy.ops.rigidbody.object_add()
    b = o.rigid_body; b.type, b.collision_shape, b.mass, b.friction, b.restitution = kind, shape, mass, friction, 0
    b.use_margin, b.collision_margin = True, .005; b.linear_damping, b.angular_damping = .1, .35
    return o


def solid(m, matrix=Matrix(), shape='MESH'):
    o = bpy.data.objects.new('still', m); o.matrix_world = matrix
    return add(o, 'PASSIVE', shape)


def pen(w, d, lean=0.0):
    """Walls that keep a heap inside its footprint while it falls. They lean outward by `lean`, in degrees."""
    stuff = surface('concrete_layers_02')
    for s in (-1, 1):
        solid(box(w + 4, .6, 9, stuff, 60), Matrix.Translation((0, s * (d / 2 + .3), 0)) @ Matrix.Rotation(math.radians(-s * lean), 4, 'X') @ Matrix.Translation((0, 0, 4.5)), 'BOX')
        solid(box(.6, d + 4, 9, stuff, 60), Matrix.Translation((s * (w / 2 + .3), 0, 4.5)), 'BOX')


def run(frames):
    s = bpy.context.scene; s.frame_start, s.frame_end = 1, frames; s.rigidbody_world.point_cache.frame_end = frames
    for f in range(1, frames + 1): s.frame_set(f)
    bpy.context.view_layer.update()


def settle(drops, frames=110):
    """Lets pieces fall. Each is (piece, position, turn in degrees on three axes, scale, tint). Gives back what model() takes."""
    items = []
    for p, spot, turn, scale, tint in drops:
        co = np.concatenate([coords(m) for m in p['parts']]) * scale; mid = (co.min(0) + co.max(0)) / 2
        if len(co) > 160: co = co[np.random.default_rng(1).choice(len(co), 160, replace=False)]
        m = bpy.data.meshes.new('drop'); m.from_pydata((co - mid).tolist(), [], [])
        o = bpy.data.objects.new('drop', hull_of(m)); o.matrix_world = Matrix.Translation(spot) @ Euler([math.radians(a) for a in turn]).to_matrix().to_4x4()
        size = np.ptp(co, 0); add(o, 'ACTIVE', 'CONVEX_HULL', max(.5, float(np.prod(size + .03)) * 300))
        items.append((o, p, Matrix.Translation(-Vector(mid.tolist())) @ Matrix.Scale(scale, 4), tint))
    run(frames)
    dep = bpy.context.evaluated_depsgraph_get()
    return [dict(p=p, m=o.evaluated_get(dep).matrix_world.copy() @ fit, tint=tint) for o, p, fit, tint in items]


def hull_of(m):
    import bmesh
    b = bmesh.new(); b.from_mesh(m); bmesh.ops.convex_hull(b, input=b.verts)
    bmesh.ops.delete(b, geom=[v for v in b.verts if not v.link_faces], context='VERTS'); b.to_mesh(m); b.free()
    return m


def still(p, tint=(1, 1, 1)):
    return dict(p=p, m=Matrix(), tint=tint)


def spots(n, w, d, low, high):
    """Places over a footprint, evenly spread, at climbing heights."""
    out = []
    for i in range(n):
        out.append(((((i * .618034) % 1) - .5) * w, (((i * .414214 + .3) % 1) - .5) * d, low + (high - low) * i / n))
    return out


any_way = lambda: tuple(rnd.uniform(0, 360) for _ in range(3))
grey = lambda a, b: (lambda v: (v, v * .98, v * .94))(rnd.uniform(a, b))


# ---- the blockers

def rubble(name, w, d, h, seed, big=1.0):
    rnd.seed(seed); world(); pen(w + .2, d, 24)
    dirt, conc, brick, brick2, wood, rust, plaster = (surface(n) for n in ('concrete_floor_worn_001', 'concrete_layers_02', 'worn_brick_wall', 'red_brick_03', 'weathered_planks', 'rusty_metal_02', 'damaged_plaster'))
    heap = mound(w, d, h * .62, dirt, 2.4, seed); solid(heap)
    area, drops, many = w * d, [], []
    def slab():
        a, b = rnd.uniform(1.1, 2.3) * big, rnd.uniform(.8, 1.5) * big; parts = [plate(a, b, .17, conc)]
        # Steel rods that held it together, bent where it tore.
        for i in range(rnd.randint(3, 6)):
            y, out, s = (i / 5 - .5) * b * .8, rnd.uniform(.2, .6), rnd.choice((-1, 1))
            parts.append(rod([(s * a * .3, y, 0), (s * a * .5, y, .01), (s * (a * .5 + out * .6), y + rnd.uniform(-.1, .1), rnd.uniform(-.1, .15)), (s * (a * .5 + out), y + rnd.uniform(-.2, .2), rnd.uniform(-.25, .3))], .012, rust, 3))
        return made(*parts)
    for _ in range(int(area * .17)): many.append((slab(), grey(.75, 1.05)))
    for _ in range(int(area * .2)): many.append((made(plate(rnd.uniform(.7, 1.6), rnd.uniform(.5, 1.1), .24, rnd.choice((brick, brick2)), 2.2, .3, .075)), grey(.7, 1)))
    for _ in range(int(area * 1.5)): s = rnd.uniform(.25, .8); many.append((made(lump(s, s * rnd.uniform(.6, 1), s * rnd.uniform(.4, .8), rnd.choice((conc, conc, brick, plaster)))), grey(.65, 1.05)))
    for _ in range(int(area * .16)): many.append((made(box(rnd.uniform(1.2, 2.8), .09, .17, wood, 1.8, .01)), grey(.5, .85)))
    for _ in range(max(1, int(area * .035))):
        l, t = rnd.uniform(1.8, 3.2), .014
        many.append((made(box(l, .16, t, rust), *[(lambda m, z: (m.transform(Matrix.Translation((0, 0, z))), m)[1])(box(l, a, b, rust), z) for a, b, z in ((.02, .2, .1), (.16, t, .2))]), (.75, .7, .66)))
    rnd.shuffle(many)
    for (p, tint), spot in zip(many, spots(len(many), w * .84, d * .4, h * .6 + .4, h * .6 + 4)): drops.append((p, spot, (rnd.uniform(-35, 35), rnd.uniform(-35, 35), rnd.uniform(0, 360)), 1, tint))
    placed = settle(drops, 100)
    # Loose bricks lie on whatever ended up on top.
    for o in list(bpy.context.scene.objects):
        if o.name.startswith('still') and o.data != heap: o.hide_set(True)
    bits = [made(lump(s, s * .8, s * .6, m)) for m in (conc, conc, brick2, plaster) for s in (.16, .26, .38)]; loose = placed + [still(made(heap))]
    for b in bits: placed += scatter(b, int(area * .45), w, d, lambda: grey(.55, 1), loose, .5)
    unit = made(box(.215, .1, .068, brick2, .9)); more = scatter(unit, int(area * 4.2), w, d, lambda: tuple(c * rnd.uniform(.55, 1.05) for c in (1, .93, .88)), placed + [still(made(heap))])
    model(name, still(made(heap), (.62, .59, .55)), *placed, *more)


def tree_of(placed):
    """Everything placed so far as one surface that rays can hit."""
    from mathutils.bvhtree import BVHTree
    v, f = [], []
    for a in placed:
        for m in a['p']['parts']:
            n = len(v); v += [a['m'] @ x.co for x in m.vertices]; f += [[n + i for i in p.vertices] for p in m.polygons]
    return BVHTree.FromPolygons(v, f)


def scatter(p, n, w, d, tint, on, sink=.3):
    """Many small things lying on what is there already."""
    tree, out = tree_of(on), []
    low = float(p['size'][2]) / 2
    for _ in range(n):
        x, y = rnd.uniform(-.5, .5) * w, max(-.5, min(.5, rnd.gauss(0, .3))) * d
        hit, normal, *_ = tree.ray_cast(Vector((x, y, 9)), Vector((0, 0, -1)))
        if hit is None or hit.z < -.02: hit, normal = Vector((x, y, 0)), Vector((0, 0, 1))
        if normal.z < .45: continue
        lie = normal.to_track_quat('Z', 'Y').to_matrix().to_4x4()
        out.append(dict(p=p, m=Matrix.Translation(hit + normal * low * (1 - sink)) @ lie @ Matrix.Rotation(rnd.uniform(0, 6.28), 4, 'Z') @ Matrix.Rotation(rnd.gauss(0, .2), 4, 'X'), tint=tint()))
    return out


def small(name, tris, size=256, only=None): return piece(name, only, tris=tris, size=size)


def trashfire():
    rnd.seed(5); world(); w, d = 10, 4; pen(w + .1, d, 26)
    ash = surface('concrete_floor_worn_001'); heap = mound(w, d, 1.15, ash, 2.4, 9, .2); solid(heap)
    bag, carton, tyre, milk, fruit = small('trashbag', 230), small('cardboard_box_01', 120), small('old_tyre', 180), small('plastic_crate_01', 260), small('plastic_crate_02', 260)
    can = small('metal_trash_can', 500, only='metal_trash_can_rust metal_trash_can_rust_handle_left metal_trash_can_rust_handle_right')
    plank = [made(box(rnd.uniform(.9, 1.9), rnd.uniform(.09, .16), .03, surface('weathered_planks'), 1.8, .008)) for _ in range(8)]
    pallet = made(*[(lambda m, x, y, z: (m.transform(Matrix.Translation((x, y, z))), m)[1])(box(a, b, c, surface('weathered_planks'), 1.8), x, y, z) for a, b, c, x, y, z in
                    [*[(1.2, .1, .022, 0, (i - 3) * .165, .06) for i in range(7)], *[(.09, 1.08, .09, (i - 1) * .54, 0, 0) for i in range(3)], *[(1.2, .1, .022, 0, (i - 1) * .48, -.06) for i in range(3)]]])
    big = [small('Sofa_01', 1100), small('painted_wooden_chair_01', 420), small('plastic_monobloc_chair_01', 500), small('painted_wooden_cabinet', 500), small('old_bed_frame', 700)]
    burnt = [(-3.4, .7), (-1.1, 0), (1.4, .6), (3.6, .2)]  # Same places as `fires` in src/data/props.ts, whose z is -y here.
    many = [(bag, 1.25)] * 44 + [(carton, 1.1)] * 14 + [(tyre, 1.05)] * 15 + [(milk, 1)] * 5 + [(fruit, 1)] * 4 + [(can, 1)] * 4 + [(p, 1) for p in plank * 3] + [(pallet, 1)] * 5 + [(big[1], 1)] * 3 + [(big[2], 1)] * 2 + [(big[4], .9)]
    rnd.shuffle(many); many = [(big[0], 1), (big[3], 1)] + many
    drops = [(p, spot, any_way() if i > 1 else (20, 10, 70 * i + 20), k * rnd.uniform(.9, 1.12), (1, 1, 1)) for i, ((p, k), spot) in enumerate(zip(many, spots(len(many), 8.8, 1.7, 1.4, 5.6)))]
    placed = settle(drops, 110)
    for a in placed:
        x, y = a['m'].translation.x, -a['m'].translation.y
        near = min(math.hypot(x - fx, y - fy) for fx, fy in burnt); k = min(1, max(.07, (near - .5) / 1.6)) * rnd.uniform(.35, .75)
        a['tint'] = (k, k * .96, k * .92)
    scraps = scatter(made(box(.3, .2, .012, surface('dirty_concrete', 256), 3, .02)), 150, w, d, lambda: grey(.1, .6), placed + [still(made(heap))])
    model('trashfire1', still(made(heap), (.09, .085, .08)), *placed, *scraps)


def barricade():
    rnd.seed(8); world(); w, d = 5, 1.8; pen(w, d - .1, 5)
    shelf, sofa, chair, cabinet = small('wooden_bookshelf_worn', 600), small('sofa_02', 1100), small('painted_wooden_chair_02', 420), small('painted_wooden_cabinet_02', 600)
    desk, stove, drawers, tv, bed = small('metal_office_desk', 700), small('electric_stove', 700), small('drawer_cabinet', 600), small('Television_01', 500), small('old_bed_frame', 700)
    wood = surface('weathered_planks'); door = made(box(.85, .045, 2.05, surface('wood_planks_grey'), 2.2))
    long = lambda p: 90 if p['size'][1] > p['size'][0] else 0
    base = [(sofa, -1.45), (desk, .45), (stove, 1.95)]
    drops = [(p, (x, 0, float(p['size'][2]) / 2 + .02), (0, 0, long(p) + rnd.uniform(-6, 6)), 1, grey(.6, .9)) for p, x in base]
    drops += [(p, (x, rnd.uniform(-.15, .15), z), t, 1, grey(.6, .95)) for p, x, z, t in ((shelf, 1.0, 1.9, (0, 90, 4)), (cabinet, -1.5, 1.8, (90, 0, long(cabinet) + 5)), (chair, -.3, 2.9, (170, 20, 40)), (drawers, 2.1, 2.3, (0, 85, 10)),
              (chair, -1.9, 3.1, (60, 20, 80)), (tv, -.9, 3.6, (0, 20, 30)))]
    placed = settle(drops, 110)
    # Doors and planks nailed across both sides.
    front = []
    for s in (-1, 1):
        for x, turn in ((-1.7 * s, 5), (1.2 * s, -8)): front.append(dict(p=door, m=Matrix.Translation((x, s * .8, .98)) @ Matrix.Rotation(math.radians(s * 9), 4, 'X') @ Matrix.Rotation(math.radians(turn), 4, 'Y'), tint=grey(.45, .8)))
        for i in range(7):
            l = rnd.uniform(1.5, 2.7); x = rnd.uniform(-1, 1) * (w - l) / 2
            front.append(dict(p=made(box(l, .032, .16, wood, 1.8)), m=Matrix.Translation((x, s * (.87 + i * .004), .3 + i * .2)) @ Matrix.Rotation(rnd.gauss(0, .13), 4, 'Y'), tint=grey(.5, .95)))
    model('barricade1', *placed, *front)


def wirewall():
    rnd.seed(3)
    a, b = piece('concrete_road_barrier', tris=700), piece('concrete_road_barrier_02', tris=700)
    steel = surface('rusty_metal_02'); parts = []
    for i, x in enumerate((-3.75, -1.25, 1.25, 3.75)):
        p = (a, b)[i % 2]; parts.append(at(p, x, rnd.uniform(-.05, .05), 0, rnd.uniform(-3, 3) + 180 * (i // 2), scans.scale_to(p, 2.46, .66, 1.0), grey(.8, 1)))
    # Three coils: one along the top and one on the ground on either side.
    for y, z, r, seed in ((0, 1.32, .37, 0), (0, 1.32, .37, 3), (-.55, .33, .3, 1), (.55, .33, .3, 2)):
        rnd.seed(seed); turns, n, pts = 40, 10, []
        for i in range(turns * n + 1):
            t = i / n; k = 1 + .1 * math.sin(t * 2.3 + seed) + rnd.uniform(-.03, .03)
            pts.append((-4.9 + 9.8 * t / turns + .1 * math.sin(math.tau * t * .5), y + (-1 if seed == 3 else 1) * math.cos(math.tau * t) * r * k, max(.03, z + math.sin(math.tau * t) * r * k)))
        parts.append(still(made(rod(pts, .012, steel, 3)), (1.5, 1.5, 1.55)))
        # Its blades.
        barbs = made(hull([(-.045, 0, 0), (.045, 0, 0), (0, .014, .012), (0, -.014, -.012)], steel))
        for i in range(0, len(pts) - 1, 3): parts.append(dict(p=barbs, m=Matrix.Translation(pts[i]) @ Euler([rnd.uniform(0, 6.28) for _ in range(3)]).to_matrix().to_4x4(), tint=(1.9, 1.9, 2)))
    for x in (-4.6, -2.5, 0, 2.5, 4.6): parts.append(still(made(rod([(x, 0, .8), (x + rnd.uniform(-.03, .03), 0, 1.72)], .025, steel, 5)), (.6, .55, .5)))
    parts += bodies(3, wall=True)
    model('wirewall1', *parts)


def sawhorse():
    rnd.seed(2); paint, wood = board(), surface('wood_planks_grey')
    def rail(z, row, y=.0):
        # The rows of the picture: lettering first, stripes second.
        def lay(p, m):
            c = [m.vertices[v].co for v in p.vertices]
            if abs(p.normal.y) > .8: return [((v.x if p.normal.y < 0 else -v.x) / 2.42 + .5, 1 - (row + .5 - (v.z / .25)) / 8) for v in c]
            return [(.02 + (v.x / 2.42 + .5) * .96, 1 - (row + .1) / 8) for v in c]
        m = box(2.4, .04, .24, paint, 2.4); q = mesh([v.co for v in m.vertices], [list(p.vertices) for p in m.polygons], paint, uv=lay)
        q.transform(Matrix.Translation((0, y, z))); return q
    parts = [rail(.98, 0), rail(.5, 1)]
    for x in (-.98, .98):
        for s in (-1, 1):
            leg = box(.09, .042, 1.16, wood, 1.6); leg.transform(Matrix.Translation((x + s * .02, s * .185, .54)) @ Matrix.Rotation(s * .27, 4, 'X')); parts.append(leg)
        tie = box(.05, .36, .07, wood, 1.6); tie.transform(Matrix.Translation((x + .06, 0, .36))); parts.append(tie)
    model('sawhorse1', still(made(*parts), (.9, .9, .88)))


# ---- bodies

DEAD = ['walker1', 'walker2', 'walker3', 'walker4', 'walker5', 'walker6', 'walker7', 'walker8', 'runner1', 'runner2', 'runner3', 'brute1']
# The parts that fall as one, with the bones each carries, and its thickness in metres.
LIMBS = {'hips': (['hips'], .13), 'chest': (['spine', 'chest', 'clavL', 'clavR', 'neck'], .14), 'head': (['head'], .1)}
for S in 'LR': LIMBS |= {'arm' + S: (['arm' + S], .05), 'fore' + S: (['fore' + S, 'hand' + S, 'grip' + S], .042), 'thigh' + S: (['thigh' + S], .075), 'calf' + S: (['calf' + S, 'foot' + S], .055)}
cast = {}


def person(name, tris=700):
    """One of the game's dead: a simplified mesh with its weights, its joints, and a bloodied picture of its clothes."""
    if name in cast: return cast[name]
    path = os.path.join(HERE, 'people.blend')
    with bpy.data.libraries.load(path) as (src, dst): dst.objects = [n for n in (name + '.low', name + '.rig') if n in src.objects]
    low, rig = dst.objects
    m = low.data.copy(); groups = [g.name for g in low.vertex_groups]
    o = bpy.data.objects.new('p', m); bpy.context.collection.objects.link(o)
    for g in groups: o.vertex_groups.new(name=g)
    d = o.modifiers.new('d', 'DECIMATE'); d.ratio = min(1, tris / sum(len(p.vertices) - 2 for p in m.polygons))
    dep = bpy.context.evaluated_depsgraph_get(); m = bpy.data.meshes.new_from_object(o.evaluated_get(dep), preserve_all_data_layers=True, depsgraph=dep)
    bpy.data.objects.remove(o)
    owner = {b: i for i, (bones, _) in enumerate(LIMBS.values()) for b in bones}
    w = np.zeros((len(m.vertices), len(LIMBS)), np.float32)
    for v in m.vertices:
        for g in v.groups:
            if groups[g.group] in owner: w[v.index, owner[groups[g.group]]] += g.weight
    w[w.sum(1) < .01, 1] = 1; w /= w.sum(1, keepdims=True)
    joints = {b.name: b.head_local.copy() for b in rig.data.bones}
    key, n = 'dead.' + name, 512
    if key not in cells:
        c, r = picture(os.path.join(OUT, 'people', name + '.webp'), n), picture(os.path.join(OUT, 'people', name + '-r.webp'), n)
        seed = DEAD.index(name)
        soak = np.clip((noise(n, ((7, .35), (18, .3), (45, .2), (120, .15)), 40 + seed) - .52) * 9, 0, 1)[..., None]
        grime = (.42 + .75 * noise(n, ((5, .5), (16, .3), (60, .2)), 60 + seed))[..., None]
        lum = c[..., :3].mean(-1, keepdims=True); rgb = (c[..., :3] * .72 + lum * .28) * grime
        c[..., :3] = rgb * (1 - soak * .88) + np.array((.2, .018, .012)) * (.4 + lum) * soak * .88
        nor = r.copy(); nor[..., 1] = 1 - r[..., 1]; rough = r.copy(); rough[..., 1] = r[..., 2] * (1 - .55 * soak[..., 0])
        cells[key] = dict(size=n, color=c, normal=nor, rough=rough)
    m.materials.clear(); m.materials.append(bpy.data.materials.get(key) or bpy.data.materials.new(key))
    m.uv_layers.active_index = 0
    cast[name] = dict(mesh=m, co=coords(m), w=w, joints=joints)
    return cast[name]


def ragdoll(who, matrix):
    """Rigid limbs joined at the joints, which bend as far as real ones."""
    j = who['joints']; ends = {'hips': (j['hips'], j['spine']), 'chest': (j['spine'], j['neck']), 'head': (j['head'], j['head'] + Vector((0, 0, .17)))}
    for s in 'LR': ends |= {'arm' + s: (j['arm' + s], j['fore' + s]), 'fore' + s: (j['fore' + s], j['tip.grip' + s] if 'tip.grip' + s in j else j['grip' + s]), 'thigh' + s: (j['thigh' + s], j['calf' + s]), 'calf' + s: (j['calf' + s], j['foot' + s])}
    limbs = {}
    for name, (a, b) in ends.items():
        r, way = LIMBS[name][1], b - a; long = max(way.length, r * 1.2); wide = {'hips': 1.25, 'chest': 1.25}.get(name, 1)
        pts = [(x * r * wide, y * r, z * (long / 2 + r * .5)) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]
        m = bpy.data.meshes.new('limb'); m.from_pydata([(x * .8, y * .8, z) for x, y, z in pts] + [(x, y, z * .7) for x, y, z in pts], [], []); hull_of(m)
        rest = Matrix.Translation((a + b) / 2) @ (Matrix() if name in ('hips', 'chest', 'head') else way.to_track_quat('Z', 'X').to_matrix().to_4x4())
        o = bpy.data.objects.new('limb', m); o.matrix_world = matrix @ rest
        add(o, 'ACTIVE', 'CONVEX_HULL', {'hips': 12, 'chest': 25, 'head': 5}.get(name, 7 if 'thigh' in name else 3), .75)
        limbs[name] = (o, rest.inverted())
    def joint(a, b, spot, axes, limits):
        e = bpy.data.objects.new('joint', None); bpy.context.collection.objects.link(e)
        e.matrix_world = matrix @ Matrix.Translation(spot) @ axes
        with bpy.context.temp_override(object=e, active_object=e): bpy.ops.rigidbody.constraint_add(type='GENERIC')
        c = e.rigid_body_constraint; c.object1, c.object2, c.disable_collisions = limbs[a][0], limbs[b][0], True
        for x, (lo, hi) in zip('xyz', limits):
            setattr(c, f'use_limit_lin_{x}', True); setattr(c, f'limit_lin_{x}_lower', 0); setattr(c, f'limit_lin_{x}_upper', 0)
            setattr(c, f'use_limit_ang_{x}', True); setattr(c, f'limit_ang_{x}_lower', math.radians(lo)); setattr(c, f'limit_ang_{x}_upper', math.radians(hi))
    one = Matrix()
    joint('hips', 'chest', j['spine'], one, ((-25, 45), (-20, 20), (-25, 25))); joint('chest', 'head', j['head'], one, ((-35, 40), (-30, 30), (-50, 50)))
    for s, side in (('L', 1), ('R', -1)):
        joint('chest', 'arm' + s, j['arm' + s], one, ((-80, 80), (-75, 75), (-75, 75)))
        joint('hips', 'thigh' + s, j['thigh' + s], one, ((-95, 25), (-35, 35), (-25, 25)))
        # Knees fold back and elbows forward, around an axis across the limb.
        joint('thigh' + s, 'calf' + s, j['calf' + s], one, ((0, 125), (-4, 4), (-4, 4)))
        along = (ends['fore' + s][1] - ends['arm' + s][0]).normalized(); across = along.cross(Vector((0, -1, 0))).normalized(); third = across.cross(along)
        joint('arm' + s, 'fore' + s, j['fore' + s], Matrix((across, along, third)).transposed().to_4x4(), ((0, 130), (-30, 30), (-4, 4)))
    return limbs


def bodies(n, wall=False, core=None, top=False):
    """Drops `n` of the dead and gives back how they lie."""
    names = DEAD if not wall else DEAD[:3]
    people = [person(names[(i * 5) % len(names)]) for i in range(n)]
    # Falling takes minutes for a big heap, so how they landed is kept. --drop lets them fall again.
    kept = os.path.join(HERE, 'library', f'bodies-{n}.npy')
    if not os.path.exists(kept) or '--drop' in sys.argv: np.save(kept, fall(people, wall, core, top))
    out = []
    for who, moves in zip(people, np.load(kept)):
        co = np.concatenate([who['co'], np.ones((len(who['co']), 1), np.float32)], 1)
        lie = np.einsum('vl,lij,vj->vi', who['w'], moves, co)[:, :3]
        m = who['mesh'].copy(); m.vertices.foreach_set('co', lie.astype(np.float32).ravel()); m.update()
        if 'custom_normal' in m.attributes: m.attributes.remove(m.attributes['custom_normal'])
        m.shade_smooth()
        out.append(still(dict(parts=[m], size=np.ptp(lie, 0)), grey(.62, 1)))
    print('LIES', n, 'highest', max(float(coords(a['p']['parts'][0])[:, 2].max()) for a in out))
    return out


def fall(people, wall, core, top):
    n, dolls = len(people), []; world()
    if wall: solid(box(10, .5, 1.0, surface('concrete_layers_02'), 60), Matrix.Translation((0, 0, .5)), 'BOX')
    else: solid(core); pen(10.1, 4.5, 30)
    for i, who in enumerate(people):
        x, y, z = ((-3.1, .2, 1.7), (.7, -.15, 1.8), (3.3, .1, 1.7))[i] if wall else spots(n, 8, 1.0, 2.5, 4.6)[i] if top else spots(n, 8.6, 2.2, 1.6, 1.6 + n * .11)[i]
        turn = Euler((math.radians(90 if i % 3 else -90), rnd.uniform(-.3, .3), rnd.uniform(-.35, .35) + (0 if i % 2 else math.pi) if wall else rnd.uniform(0, 6.28))).to_matrix().to_4x4()
        dolls.append((who, ragdoll(who, Matrix.Translation((x, y, z)) @ turn @ Matrix.Translation((0, 0, -.95)))))
    print('FALLING', round(time.process_time())); run(70 if wall or top else 60 + n * 2)
    dep = bpy.context.evaluated_depsgraph_get()
    return np.array([[limbs[k][0].evaluated_get(dep).matrix_world @ limbs[k][1] for k in LIMBS] for _, limbs in dolls], np.float32)


def bodypile():
    rnd.seed(21); cloth = surface('denim_fabric', 256); core = mound(9.7, 4.2, 1.0, cloth, 1.6, 14, .25)
    # A second lot falls along the crest, onto the first.
    dead = bodies(74, core=core)
    v, f = [tuple(x.co) for x in core.vertices], [list(p.vertices) for p in core.polygons]
    for m in (a['p']['parts'][0] for a in dead): n = len(v); v += [tuple(x.co) for x in m.vertices]; f += [[n + i for i in p.vertices] for p in m.polygons]
    under = bpy.data.meshes.new('under'); under.from_pydata(v, [], f)
    dead += bodies(30, core=under, top=True)
    pool = mesh([(math.cos(a) * r * 5.05, math.sin(a) * r * 2.5, .012) for k in range(1) for a, r in [(math.tau * i / 46, rnd.uniform(.86, 1.04)) for i in range(46)]] + [(0, 0, .012)], [(i, (i + 1) % 46, 46) for i in range(46)], cloth, 60)
    model('bodypile1', still(made(core), (.11, .035, .03)), still(made(pool), (.09, .01, .008)), *dead)


JOBS = {
    'rubble': lambda: (rubble('rubble1', 10, 6, 2.5, 1), rubble('rubble2', 10, 6, 2.5, 2)), 'rubblesmall': lambda: rubble('rubblesmall1', 5, 4, 2, 3, .8),
    'trashfire': trashfire, 'barricade': barricade, 'wirewall': wirewall, 'sawhorse': sawhorse, 'bodypile': bodypile,
}
if __name__ == '__main__':
    only = [a for a in sys.argv[sys.argv.index('--') + 1:] if a != '--drop'] if '--' in sys.argv else []
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for name in only or JOBS:
        t = time.time(); JOBS[name](); print('BLOCKER', name, round(time.time() - t, 1), 's', flush=True)
    for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
    scans.export('blockers-test-' + only[0] if only else 'blockers')
