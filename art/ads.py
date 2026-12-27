"""Photographs the products on the LED screens and posters of the city center in level 6. Every brand is made up, see src/assets/ads.ts, which adds the lettering.

    blender --background --python art/ads.py [-- name ...]

Writes src/assets/models/ads/<name>.webp. Each picture fades to one colour at its edges, so that the game can set it into a frame of any shape.
"""
import math, os, sys
import bpy, bmesh, numpy as np
from mathutils import Matrix, Vector as V

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'src', 'assets', 'models', 'ads')
SIZE = 640
R = math.radians


# ---- materials

def mat(name, color=(.8, .8, .8), metal=0.0, rough=.3, glass=0.0, ior=1.45, coat=0.0, glow=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1); b.inputs['Metallic'].default_value = metal; b.inputs['Roughness'].default_value = rough
    b.inputs['Transmission Weight'].default_value = glass; b.inputs['IOR'].default_value = ior; b.inputs['Coat Weight'].default_value = coat
    if glow: b.inputs['Emission Color'].default_value = (*color, 1); b.inputs['Emission Strength'].default_value = glow
    return m


def bumpy(m, scale, strength, kind='NOISE'):
    """Grain of leather, or brushed metal."""
    t = m.node_tree; b = t.nodes['Principled BSDF']; tex = t.nodes.new('ShaderNodeTexNoise' if kind == 'NOISE' else 'ShaderNodeTexVoronoi'); tex.inputs['Scale'].default_value = scale
    bump = t.nodes.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = strength; bump.inputs['Distance'].default_value = .01
    t.links.new(tex.outputs[0], bump.inputs['Height']); t.links.new(bump.outputs[0], b.inputs['Normal']); return m


gold = lambda: mat('gold', (.95, .62, .26), 1, .2)
steel = lambda: mat('steel', (.78, .79, .81), 1, .17)
black = lambda: mat('black', (.008, .008, .009), 0, .12, coat=1)


# ---- shapes

def add(bm, m, name='o', smooth=True, bevel=0.0, sub=0, at=None):
    me = bpy.data.meshes.new(name); bm.normal_update(); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o); me.materials.append(m)
    if at is not None: o.matrix_world = at
    if bevel: b = o.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = 5; b.limit_method = 'ANGLE'; b.angle_limit = R(35)
    if sub: s = o.modifiers.new('s', 'SUBSURF'); s.levels = s.render_levels = sub
    if smooth: me.shade_auto_smooth(use_auto_smooth=True, angle=R(35)) if hasattr(me, 'shade_auto_smooth') else me.shade_smooth()
    return o


def box(w, d, h, m, at=(0, 0, 0), bevel=.01, rot=(0, 0, 0), taper=1.0):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts: k = taper if v.co.z > 0 else 1; v.co = V((v.co.x * w * k, v.co.y * d * k, v.co.z * h))
    return add(bm, m, 'box', True, bevel, at=place(at, rot))


def place(at=(0, 0, 0), rot=(0, 0, 0)): return Matrix.Translation(at) @ Matrix.Rotation(R(rot[2]), 4, 'Z') @ Matrix.Rotation(R(rot[1]), 4, 'Y') @ Matrix.Rotation(R(rot[0]), 4, 'X')


def lathe(profile, m, at=(0, 0, 0), rot=(0, 0, 0), sides=96, smooth=True, bevel=0.0):
    bm = bmesh.new(); rings = []
    for r, z in profile: rings.append([bm.verts.new((max(r, 1e-5) * math.cos(math.tau * i / sides), max(r, 1e-5) * math.sin(math.tau * i / sides), z)) for i in range(sides)])
    for a, b in zip(rings, rings[1:]):
        for i in range(sides): bm.faces.new((a[i], a[(i + 1) % sides], b[(i + 1) % sides], b[i]))
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return add(bm, m, 'lathe', smooth, bevel, at=place(at, rot))


def tube(points, r, m, closed=False, sides=16, at=(0, 0, 0), rot=(0, 0, 0)):
    c = bpy.data.curves.new('c', 'CURVE'); c.dimensions = '3D'; c.bevel_depth = r; c.bevel_resolution = sides // 4; s = c.splines.new('POLY'); s.points.add(len(points) - 1); s.use_cyclic_u = closed
    for p, q in zip(s.points, points): p.co = (*q, 1)
    s.use_smooth = True; o = bpy.data.objects.new('c', c); bpy.context.collection.objects.link(o); c.materials.append(m); o.matrix_world = place(at, rot); return o


def words(text, size, m, at, rot=(90, 0, 0), deep=.004, font=None):
    c = bpy.data.curves.new('t', 'FONT'); c.body = text; c.size = size; c.extrude = deep; c.align_x = 'CENTER'; c.align_y = 'CENTER'
    path = os.path.join(os.environ.get('WINDIR', 'C:/Windows'), 'Fonts', font or 'georgia.ttf')
    if os.path.exists(path): c.font = bpy.data.fonts.load(path, check_existing=True)
    o = bpy.data.objects.new('t', c); bpy.context.collection.objects.link(o); c.materials.append(m); o.matrix_world = place(at, rot); return o


# ---- studio

def light(at, to, size, power, color=(1, 1, 1), tall=None):
    l = bpy.data.lights.new('l', 'AREA'); l.energy = power; l.color = color; l.shape = 'RECTANGLE'; l.size = size; l.size_y = tall or size
    o = bpy.data.objects.new('l', l); bpy.context.collection.objects.link(o); o.location = at; o.rotation_euler = (V(to) - V(at)).to_track_quat('-Z', 'Y').to_euler(); return o


def studio(back, floor=None, eye=(0, -4, .6), to=(0, 0, .5), lens=70, halo=None, wet=.12):
    """An endless backdrop of one colour, with a glow behind the product."""
    s = bpy.context.scene; w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (*[c * .35 for c in back], 1)
    m = bpy.data.materials.new('back'); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); out = t.nodes.new('ShaderNodeOutputMaterial'); e = t.nodes.new('ShaderNodeEmission'); t.links.new(e.outputs[0], out.inputs[0])
    tex = t.nodes.new('ShaderNodeTexGradient'); tex.gradient_type = 'SPHERICAL'; co = t.nodes.new('ShaderNodeTexCoord'); mp = t.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (.42, .42, .42); r = t.nodes.new('ShaderNodeValToRGB')
    t.links.new(co.outputs['Object'], mp.inputs[0]); t.links.new(mp.outputs[0], tex.inputs[0]); t.links.new(tex.outputs[0], r.inputs[0]); t.links.new(r.outputs[0], e.inputs[0])
    r.color_ramp.elements[0].color = (*back, 1); r.color_ramp.elements[1].color = (*(halo or [c * 3 + .02 for c in back]), 1); r.color_ramp.interpolation = 'EASE'
    bm = bmesh.new(); bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=14); add(bm, m, 'back', False, at=place((to[0], 4, to[2]), (90, 0, 0)))
    if floor is not None:
        bm = bmesh.new(); bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=14); add(bm, mat('floor', floor, 0, wet, coat=.6), 'floor', False)
    c = bpy.data.cameras.new('c'); o = bpy.data.objects.new('c', c); bpy.context.collection.objects.link(o); o.location = eye; o.rotation_euler = (V(to) - V(eye)).to_track_quat('-Z', 'Y').to_euler(); c.lens = lens; c.sensor_width = 36; s.camera = o
    c.dof.use_dof = True; c.dof.focus_distance = (V(to) - V(eye)).length; c.dof.aperture_fstop = 5.6


# ---- products

def perfume():
    studio((.030, .012, .004), (.02, .009, .004), (0, -4.6, .85), (0, 0, .62), 70, (.42, .16, .035))
    clear, juice, g = mat('glass', (1, .97, .92), 0, .01, 1, 1.48), mat('juice', (1, .46, .08), 0, 0, 1, 1.36), gold()
    box(.92, .4, 1.02, clear, (0, 0, .52), .085); box(.74, .24, .74, juice, (0, 0, .5), .06)
    lathe([(0, 1.0), (.17, 1.0), (.17, 1.09), (.12, 1.1), (.12, 1.16), (0, 1.16)], g, bevel=.008); box(.36, .3, .36, black(), (0, 0, 1.34), .03); box(.372, .312, .035, g, (0, 0, 1.18), .006)
    tube([(0, 0, .2), (.01, 0, .6), (0, 0, 1.05)], .012, mat('straw', (.9, .85, .8), 0, .1, .8))
    box(.46, .01, .3, mat('label', (.012, .01, .009), 0, .35), (0, -.205, .5), .004); words('VERANE', .085, g, (0, -.213, .53)); words("NUIT D'OR", .038, g, (0, -.213, .43))
    for x, z in ((-.24, .34), (.24, .34), (-.24, .66), (.24, .66)): pass
    light((-2.4, -1.4, 1.6), (0, 0, .7), .5, 90, (1, .82, .6), 2.6); light((2.4, -.8, 1.4), (0, 0, .7), .4, 120, (1, .7, .4), 2.6); light((0, 2.4, .9), (0, 0, .6), 1.8, 130, (1, .6, .25)); light((0, -1.5, 4), (0, 0, .8), 1.2, 60)


def watch():
    studio((.004, .009, .02), None, (.5, -4.2, .5), (0, 0, 0), 47, (.03, .085, .19)); s, g = steel(), gold(); dial = mat('dial', (.006, .03, .095), .85, .28); face = (90, 0, 0)
    # Everything is made lying flat and tipped up to face the camera.
    O = []
    n = len(bpy.data.objects); before = set(bpy.data.objects)
    lathe([(0, -.13), (.74, -.13), (.82, -.09), (.84, 0), (.82, .06), (.77, .1), (.735, .105), (.72, .075), (0, .075)], s, sides=128, bevel=.006)
    lathe([(.735, .1), (.765, .125), (.80, .105), (.82, .06)], g, sides=128); lathe([(0, .078), (.715, .078)], dial, sides=128)
    for i in range(60):
        a = math.tau * i / 60; big = i % 5 == 0
        if i % 15 == 0 and i != 0: continue
        box(.03 if big else .008, .13 if big else .035, .02 if big else .006, g if big else s, (math.sin(a) * (.60 if big else .665), math.cos(a) * (.60 if big else .665), .088), .003, (0, 0, -math.degrees(a)))
    for x, y in ((.33, 0), (-.33, 0), (0, -.33)):
        lathe([(.165, .079), (.17, .086), (.178, .086), (.183, .079)], s, (x, y, 0), sides=64); lathe([(0, .0795), (.163, .0795)], mat('sub', (.004, .014, .04), .6, .4), (x, y, 0), sides=64)
        for i in range(12): a = math.tau * i / 12; box(.006, .03, .004, s, (x + math.sin(a) * .14, y + math.cos(a) * .14, .083), 0, (0, 0, -math.degrees(a)))
        a = 1.1 + x * 5; box(.01, .14, .006, g, (x + math.sin(a) * .05, y + math.cos(a) * .05, .09), .002, (0, 0, -math.degrees(a)))
    words('AUREL & FILS', .062, g, (0, .3, .082), (0, 0, 0), .002); words('AUTOMATIQUE', .026, s, (0, .235, .082), (0, 0, 0), .001)
    for deg, long, wide in ((-52, .36, .036), (62, .54, .026)): a = R(deg); box(wide, long, .014, g, (math.sin(a) * long * .42, math.cos(a) * long * .42, .105), .004, (0, 0, -deg))
    box(.007, .72, .006, mat('red', (.7, .03, .01), 0, .3), (math.sin(3.6) * .2, math.cos(3.6) * .2, .118), 0, (0, 0, -math.degrees(3.6))); lathe([(0, .125), (.035, .125), (.04, .1)], g, sides=32)
    lathe([(0, .0), (.075, 0), (.08, .02), (.08, .1), (.07, .12), (0, .12)], g, (.83, 0, 0), (0, 90, 0), 40, bevel=.004)
    for y in (.3, -.3): lathe([(0, 0), (.05, 0), (.05, .09), (0, .09)], s, (.79, y * .98, 0), (0, 90, 21 if y > 0 else -21), 32, bevel=.006)
    for side in (1, -1):
        for x in (-.4, .4): box(.17, .42, .15, s, (x, side * .78, -.03), .03, (side * -14, 0, 0))
        for k in range(9):
            t = k * .19; y, z = .93 + .165 * k - .05 * (k / 4) ** 2, -.07 - .035 * k ** 1.7 / 2.2; tilt = -side * min(70, 6 + 6.5 * k)
            for x, w, m in ((-.27, .17, s), (0, .34, g if k % 1 == 0 else s), (.27, .17, s)): box(w - .012, .165, .09, m if x else s, (x, side * y, z), .022, (tilt, 0, 0))
            for x in (-.175, .175): box(.03, .15, .085, g, (x, side * y, z), .012, (tilt, 0, 0))
    for o in set(bpy.data.objects) - before: o.matrix_world = place((0, 0, .02), (82, 14, 0)) @ o.matrix_world
    light((-2.6, -2, 2.4), (0, 0, 0), .8, 170, (.85, .93, 1), 3); light((2.8, -1.6, 0), (0, 0, 0), .4, 90, (1, .85, .65), 3); light((0, -2.4, -2.8), (0, 0, 0), 2, 40, (.6, .75, 1)); light((0, -1, 3.4), (0, 0, 0), 1, 110)


def bag():
    studio((.026, .004, .006), (.03, .004, .006), (.75, -4.9, 1.25), (0, 0, .68), 66, (.27, .035, .045)); g = gold(); skin = bumpy(mat('leather', (.11, .006, .01), 0, .32, coat=.35), 180, .25, 'VORONOI')
    # Diamond quilting, pressed into a body that is fuller at the bottom.
    def quilt(w, h, z0, y, bulge, cell=.165, top=1.0, cut=None):
        bm = bmesh.new(); nx, nz = 150, 110; grid = []
        for j in range(nz + 1):
            row = []
            for i in range(nx + 1):
                u, v = i / nx * 2 - 1, j / nz; x = u * w / 2 * (1 - (1 - top) * v); z = z0 + v * h
                if cut: z = z0 + h - (1 - v) * h * cut(u)
                a, b = (x + z) / cell, (x - z) / cell; q = min(abs(a - round(a)), abs(b - round(b))) * 2; puff = (1 - (1 - min(1, q * 1.6)) ** 2.2) * .028; edge = (1 - abs(u) ** 8) * (1 - abs(2 * v - 1) ** 10)
                row.append(bm.verts.new((x, y - bulge * edge - puff * min(1, edge * 2), z)))
            grid.append(row)
        for j in range(nz):
            for i in range(nx): bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
        add(bm, skin, 'quilt')
    box(1.5, .42, .98, skin, (0, 0, .52), .07, taper=.93); quilt(1.46, .94, .05, -.2, .05, top=.93); quilt(1.45, .62, .43, -.245, .055, top=.97, cut=lambda u: 1 - .28 * abs(u) ** 2.5); box(1.42, .46, .06, skin, (0, 0, 1.02), .028)
    tube([(-.72 + 1.44 * i / 60, -.312, .43 + .62 * .28 * abs(i / 30 - 1) ** 2.5) for i in range(61)], .011, g)
    box(.2, .03, .14, g, (0, -.325, .5), .02); lathe([(.028, 0), (.05, .012), (.028, .024)], g, (0, -.34, .5), (90, 0, 0), 40); words('V', .11, black(), (0, -.343, .5), deep=.003, font='georgiab.ttf')
    # A chain, link by link.
    path = [V((-.62 + 1.24 * t, .0 - .05 * math.sin(math.pi * t), 1.03 + .74 * math.sin(math.pi * t) ** .8)) for t in np.linspace(0, 1, 400)]; run, last, k = 0, path[0], 0
    ring = [(math.cos(a) * .046, math.sin(a) * .03, 0) for a in np.linspace(0, math.tau, 24, endpoint=False)]
    for p, q in zip(path, path[1:]):
        run += (q - p).length
        if run > .066:
            run = 0; k += 1; o = tube(ring, .0115, g, True, 12); o.matrix_world = Matrix.Translation(p) @ (q - p).to_track_quat('X', 'Y').to_matrix().to_4x4() @ Matrix.Rotation(R(90 * (k % 2) + 20), 4, 'X')
    light((-2.6, -2.4, 2.6), (0, 0, .7), 1.2, 210, (1, .9, .82)); light((2.6, -1.2, 1.6), (0, 0, .7), .5, 130, (1, .75, .7), 2.4); light((0, 1.8, 3), (0, 0, .9), 1.6, 150, (1, .7, .7))


def ring():
    studio((.0025, .013, .009), (.003, .011, .008), (.35, -4.4, 1.25), (0, 0, .78), 72, (.012, .10, .065), .06); g = mat('white gold', (.9, .89, .87), 1, .08); stone = mat('diamond', (1, 1, 1), 0, 0, 1, 2.3)
    tube([(math.sin(a) * .5, 0, .55 - math.cos(a) * .5) for a in np.linspace(0, math.tau, 160, endpoint=False)], .042, g, True, 24)
    def diamond(r, at, tip=(0, 0, 0)):
        bm = bmesh.new(); ring_ = lambda rr, z, n, off=0: [bm.verts.new((rr * r * math.cos(math.tau * (i + off) / n), rr * r * math.sin(math.tau * (i + off) / n), z * r)) for i in range(n)]
        ring_(.56, .33, 8); ring_(.82, .2, 8, .5); ring_(1, .02, 16); ring_(1, -.02, 16); ring_(.52, -.46, 8, .5); ring_(.02, -.86, 8); bmesh.ops.convex_hull(bm, input=bm.verts); return add(bm, stone, 'gem', False, at=place(at, tip))
    diamond(.27, (0, 0, 1.3), (8, 0, 12))
    for i in range(6): a = math.tau * i / 6 + .3; tube([(math.cos(a) * .06, math.sin(a) * .06, 1.05), (math.cos(a) * .2, math.sin(a) * .2, 1.18), (math.cos(a) * .262, math.sin(a) * .262, 1.3), (math.cos(a) * .235, math.sin(a) * .235, 1.335)], .016, g)
    for s in (-1, 1):
        for k in range(1, 8): a = math.pi - s * (.16 + .135 * k); diamond(.052, (math.sin(a) * .553, 0, .55 - math.cos(a) * .553), (0, s * math.degrees(.16 + .135 * k), 0))
    for x, y, z, sx, p in ((-1.6, -2, 2.6, .35, 80), (1.7, -1.8, 2.4, .3, 80), (0, -.8, 3.4, .5, 100), (-2.2, .6, 1.6, .25, 70), (2.2, .8, 1.4, .25, 70), (.4, -3, 2.0, .2, 40), (-.5, -3, .4, .3, 30), (-1.1, -3.4, 3.2, .5, 60), (1.3, -3.6, 1.2, .4, 50), (-.7, 2.2, 2.7, .7, 90), (.8, 2.2, 2.2, .5, 70)): light((x, y, z), (0, 0, .9), sx, p, (.95, 1, .98), sx * 3)


def lipstick():
    studio((.17, .004, .010), (.12, .003, .008), (.5, -4.8, 1.0), (.12, 0, .74), 74, (.60, .012, .03)); g = gold(); wax = mat('wax', (.62, .004, .014), 0, .24, coat=.5); k = black()
    lathe([(0, 0), (.2, 0), (.2, .62), (0, .62)], k, bevel=.012); lathe([(.205, .56), (.212, .565), (.212, .64), (.205, .645), (.16, .645)], g); lathe([(0, .62), (.165, .62), (.165, .95), (.15, .955), (0, .955)], g, bevel=.006)
    bm = bmesh.new(); n, rows = 72, []
    for j in range(40):
        t = j / 39; row = []
        for i in range(n):
            a = math.tau * i / n; x, y = math.cos(a) * .137, math.sin(a) * .137; top = 1.42 + x * 1.35 - .02; z = .9 + t * (top - .9); near = max(0, t - .86) / .14; s = 1 - .10 * near ** 2; row.append(bm.verts.new((x * s, y * s, z - .012 * near ** 3)))
        rows.append(row)
    for a, b in zip(rows, rows[1:]):
        for i in range(n): bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    bm.faces.new(rows[-1]); add(bm, wax, 'wax')
    cap = [(0, 0), (.212, 0), (.212, .84), (0, .84)]; lathe(cap, k, (.72, .1, .213), (0, -90, -24), bevel=.014); lathe([(.214, 0), (.218, .004), (.218, .05), (.214, .054)], g, (.72, .1, .213), (0, -90, -24))
    words('M', .13, g, (0, -.2, .3), deep=.004, font='georgiab.ttf')
    light((-2.2, -2, 2), (0, 0, .7), .5, 130, tall=2.6); light((2.4, -1.4, 1.8), (.2, 0, .7), .5, 130, (1, .85, .8), 2.4); light((0, 2, 2.6), (0, 0, .8), 1.6, 110, (1, .5, .5))


def shades():
    studio((.42, .20, .055), (.44, .23, .08), (.42, -4.4, 1.05), (0, 0, .38), 74, (1.0, .58, .22), .22); k = mat('acetate', (.014, .006, .004), 0, .08, coat=1); g = gold(); lens = mat('lens', (.05, .022, .012), .35, .02, .35, coat=1)
    def rim(cx, s): return [(cx + s * (.40 * math.copysign(abs(math.cos(a)) ** .72, math.cos(a)) + .05 * math.sin(a)), -.03 * math.cos(a) * s * 0, .42 + .30 * math.copysign(abs(math.sin(a)) ** .8, math.sin(a))) for a in np.linspace(0, math.tau, 90, endpoint=False)]
    for s in (-1, 1):
        pts = rim(s * .5, s); tube(pts, .05, k, True, 24); bm = bmesh.new(); bm.faces.new([bm.verts.new((x, y - .012, z)) for x, y, z in pts]); add(bm, lens, 'lens', False)
        tube([(s * .93, 0, .6), (s * 1.0, .06, .6), (s * 1.0, .3, .59), (s * .97, 1.2, .5), (s * .95, 1.45, .3)], .038, k); box(.05, .02, .09, g, (s * .95, -.045, .6), .008)
    tube([(-.12, 0, .54), (0, -.02, .6), (.12, 0, .54)], .045, k)
    light((-3, -2, 3.4), (0, 0, .3), .7, 420, (1, .86, .66)); light((2.4, -2.6, 1.6), (0, 0, .4), 1.6, 60, (1, .9, .8)); light((0, 1.6, 3), (0, 0, .4), 2.4, 160, (1, .75, .5))


def champagne():
    studio((.012, .010, .006), (.012, .009, .005), (0, -5.4, 1.2), (0, 0, 1.0), 74, (.20, .15, .06)); g = gold(); green = mat('bottle', (.008, .028, .012), 0, .04, .25, 1.5, 1); foil = bumpy(mat('foil', (.93, .66, .28), 1, .26), 26, .5)
    lathe([(0, 0), (.27, 0), (.3, .03), (.302, .95), (.285, 1.1), (.2, 1.32), (.12, 1.5), (.1, 1.62), (.1, 1.94)], green, (-.42, 0, 0)); lathe([(.128, 1.46), (.115, 1.6), (.106, 1.9), (.122, 1.93), (.122, 2.0), (.1, 2.06), (0, 2.09)], foil, (-.42, 0, 0))
    bm = bmesh.new(); a0, a1, n = R(-90 - 62), R(-90 + 62), 40; lo, hi = [], []
    for i in range(n + 1): a = a0 + (a1 - a0) * i / n; lo.append(bm.verts.new((math.cos(a) * .3045 - .42, math.sin(a) * .3045, .3))); hi.append(bm.verts.new((math.cos(a) * .3045 - .42, math.sin(a) * .3045, .82)))
    for i in range(n): bm.faces.new((lo[i], lo[i + 1], hi[i + 1], hi[i]))
    add(bm, mat('paper', (.86, .80, .66), 0, .5), 'label'); words('Delmare', .105, mat('ink', (.03, .02, .01), 0, .5), (-.42, -.312, .6), deep=.001, font='georgiai.ttf'); words('BRUT  1968', .04, gold(), (-.42, -.312, .46), deep=.001)
    clear, wine = mat('flute', (1, 1, 1), 0, 0, 1, 1.45), mat('wine', (1, .72, .26), 0, 0, 1, 1.33)
    for x, y in ((.28, -.15), (.66, .12)):
        lathe([(0, .012), (.2, .006), (.21, .012), (.05, .03), (.016, .06), (.014, .6), (.05, .7), (.115, .86), (.13, 1.1), (.115, 1.42), (.109, 1.42), (.122, 1.1), (.106, .87), (.04, .72), (0, .7)], clear, (x, y, 0)); lathe([(0, .71), (.038, .725), (.104, .87), (.119, 1.1), (.114, 1.24), (0, 1.24)], wine, (x, y, 0)); rng = np.random.default_rng(int(x * 10))
        for _ in range(46): a, r, z = rng.uniform(0, 6.28), rng.uniform(0, .08), rng.uniform(.8, 1.23); bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=10, v_segments=8, radius=rng.uniform(.004, .009)); add(bm, mat('bubble', (1, .9, .7), 0, .05, glow=.6), 'b', at=place((x + math.cos(a) * r, y + math.sin(a) * r, z)))
    light((-2.6, -1.4, 1.6), (-.3, 0, 1), .35, 130, (1, .92, .8), 3.2); light((2.6, -1.0, 1.6), (.3, 0, 1), .35, 120, (1, .85, .6), 3.2); light((0, 2.6, 1.6), (0, 0, 1), 2, 170, (1, .75, .35)); light((0, -3, 3.6), (0, 0, 1), 1, 60)


def phone():
    studio((.010, .012, .03), None, (0, -4.6, .2), (0, 0, 0), 62, (.09, .11, .30)); s = mat('frame', (.5, .5, .54), 1, .22); glassy = black()
    before = set(bpy.data.objects)
    for y, turn, front in ((0, -18, True), (.55, 24, False)):
        n = set(bpy.data.objects); box(.86, .085, 1.78, s, bevel=.04); box(.84, .092, 1.76, glassy, bevel=.045)
        if front:
            m = bpy.data.materials.new('screen'); m.use_nodes = True; t = m.node_tree; b = t.nodes['Principled BSDF']; w = t.nodes.new('ShaderNodeTexWave'); w.inputs['Scale'].default_value = .9; w.inputs['Distortion'].default_value = 7; w.inputs['Detail'].default_value = 1.2; r = t.nodes.new('ShaderNodeValToRGB'); co = t.nodes.new('ShaderNodeTexCoord')
            t.links.new(co.outputs['Object'], w.inputs[0]); t.links.new(w.outputs[0], r.inputs[0]); t.links.new(r.outputs[0], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = 1.5; b.inputs['Base Color'].default_value = (0, 0, 0, 1); b.inputs['Roughness'].default_value = .06
            e = r.color_ramp.elements; e[0].color = (.02, .01, .12, 1); e[1].color = (1, .35, .12, 1); q = e.new(.45); q.color = (.35, .02, .45, 1); q = e.new(.75); q.color = (.95, .08, .25, 1)
            box(.78, .01, 1.68, m, (0, -.045, 0), .004); box(.2, .012, .045, glassy, (0, -.047, .77), .02)
        else:
            box(.4, .03, .4, glassy, (.17, -.055, .62), .06)
            for x, z in ((.08, .71), (.27, .71), (.08, .53)): lathe([(0, .02), (.05, .02), (.062, .03), (.075, .03), (.078, 0)], s, (x, -.06, z), (90, 0, 0), 48); lathe([(0, .024), (.05, .024)], mat('eye', (.02, .02, .06), .4, .02, coat=1), (x, -.06, z), (90, 0, 0), 48)
        for o in set(bpy.data.objects) - n: o.matrix_world = place((-.3 if front else .42, y, -.02 if front else .05), (0, 9 if front else 14, turn)) @ o.matrix_world
    light((-2.8, -1.6, 1.4), (0, 0, 0), .4, 90, (.8, .85, 1), 3); light((2.8, -.6, .8), (0, 0, 0), .4, 150, (1, .6, .8), 3); light((0, 2.6, 2), (0, 0, 0), 1.6, 130, (.5, .6, 1))


EXPOSURE = dict(perfume=-2.5, watch=-1.0, bag=-1.0, ring=-.5, lipstick=-1.5, shades=-1.9, champagne=-1.9, phone=-1.6)
ALL = dict(perfume=perfume, watch=watch, bag=bag, ring=ring, lipstick=lipstick, shades=shades, champagne=champagne, phone=phone)

if __name__ == '__main__':
    only = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else None
    os.makedirs(OUT, exist_ok=True)
    for name, make in ALL.items():
        if only and name not in only: continue
        bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene; make()
        s.render.engine = 'CYCLES'; s.view_settings.exposure = EXPOSURE[name]; s.cycles.samples = 192; s.cycles.use_denoising = True; s.cycles.max_bounces = 14; s.cycles.transmission_bounces = 12; s.cycles.sample_clamp_indirect = 6; s.cycles.caustics_refractive = False
        prefs = bpy.context.preferences.addons['cycles'].preferences
        for kind in ('OPTIX', 'CUDA'):
            try: prefs.compute_device_type = kind; prefs.get_devices(); [setattr(d, 'use', d.type == kind) for d in prefs.devices]; s.cycles.device = 'GPU'; break
            except TypeError: pass
        s.render.resolution_x = s.render.resolution_y = SIZE; s.view_settings.view_transform = 'AgX'; s.view_settings.look = 'AgX - Medium High Contrast'
        s.render.image_settings.file_format = 'WEBP'; s.render.image_settings.quality = 90; s.render.filepath = os.path.join(OUT, name + '.webp'); bpy.ops.render.render(write_still=True)
        print('AD', name, os.path.getsize(s.render.filepath))
