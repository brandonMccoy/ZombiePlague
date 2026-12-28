"""Models the pistol after a Beretta 92FS and exports src/assets/models/pistol/: the shape, its colours and its relief.

    blender --background --python art/pistol.py [-- picture folder [size of the sheet] [clay] [views]]

Everything is measured in millimetres on a side view with the muzzle to the right: S(x, y) turns a point of the drawing below into
(forward, up), with the line between slide and frame at y = 352 and 217 mm from the tang to the muzzle. Shapes point along +z with +x to
the gun's left. The maker's name and badge are left out on purpose. ORIGIN and SIZE place it in the hand, and MUZZLE in
src/assets/characters.ts follows from them.
"""
import math, os, sys, time
import bpy, bmesh
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True

OUT = os.path.join(HERE, '..', 'src', 'assets', 'models', 'pistol')
ORIGIN, SIZE = (196, 392), 1.22
UP = .2925
ALONG = .2993
AXIS = 16.1     # height of the barrel's middle
FLAT = 14.3     # half the width of the slide

LOOKS = ['slide', 'frame', 'barrel', 'grip', 'checker', 'control', 'screw', 'red', 'white', 'bore']


BEGAN = time.time()


def told(*what): print(f'{time.time() - BEGAN:5.1f} s ', *what, flush=True)


def S(x, y): return ((x - 150) * ALONG, (352 - y) * UP)


def outline(points, steps=6):
    """Points of the drawing. Those marked 's' are passed in a smooth curve, the others are corners."""
    p = [Vector(S(q[0], q[1])) for q in points]
    soft, n, out = [len(q) > 2 for q in points], len(points), []
    for i in range(n):
        j = (i + 1) % n
        out.append(p[i])
        if not soft[i] and not soft[j]:
            continue
        a = (p[j] - p[i - 1]) / 2 if soft[i] else p[j] - p[i]
        b = (p[(j + 1) % n] - p[i]) / 2 if soft[j] else p[j] - p[i]
        d = (p[j] - p[i]).length
        a, b = a * min(1, d / max(a.length, 1e-6)), b * min(1, d / max(b.length, 1e-6))
        for k in range(1, steps):
            t = k / steps
            out.append(p[i] * (2 * t ** 3 - 3 * t * t + 1) + a * (t ** 3 - 2 * t * t + t) + p[j] * (3 * t * t - 2 * t ** 3) + b * (t ** 3 - t * t))
    return out


def thing(bm, look):
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    me = bpy.data.meshes.new(look)
    bm.to_mesh(me); bm.free()
    for l in LOOKS:
        me.materials.append(bpy.data.materials.get(l) or bpy.data.materials.new(l))
    for f in me.polygons:
        f.material_index = LOOKS.index(look)
    o = bpy.data.objects.new(look, me)
    bpy.context.scene.collection.objects.link(o)
    return o


def side(points, x0, x1, look, bevel=0, segs=3, only=None, raw=False):
    """A side view pushed out from x0 to x1. `only` rounds just the rim at that x."""
    pts, bm = points if raw else outline(points), bmesh.new()
    rims = []
    for x in (x0, x1):
        vs = [bm.verts.new((x, p[1], p[0])) for p in pts]
        rims.append(bm.faces.new(vs))
    a, b = list(rims[0].verts), list(rims[1].verts)
    for i in range(len(a)):
        j = (i + 1) % len(a)
        bm.faces.new((a[i], a[j], b[j], b[i]))
    if bevel:
        edges = [e for x, f in zip((x0, x1), rims) if only is None or x == only for e in f.edges]
        bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=segs, affect='EDGES', profile=.5, clamp_overlap=True)
        bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=1e-4)
    return thing(bm, look)


def disc(x, y, r, x0, x1, look, bevel=0, n=28, only=None, segs=2):
    c = S(x, y)
    return side([(c[0] + math.cos(math.tau * i / n) * r, c[1] + math.sin(math.tau * i / n) * r) for i in range(n)], x0, x1, look, bevel, segs, only, raw=True)


def front(points, z0, z1, look):
    """A front view of (x, up), pushed out along the barrel."""
    bm = bmesh.new()
    a, b = ([bm.verts.new((x, y, z)) for x, y in points] for z in (z0, z1))
    bm.faces.new(a); bm.faces.new(b)
    for i in range(len(a)):
        j = (i + 1) % len(a)
        bm.faces.new((a[i], a[j], b[j], b[i]))
    return thing(bm, look)


def lathe(rows, y, look, n=40):
    """Rows of (forward, radius) turned about a line along the barrel. Closed by itself."""
    bm, rings = bmesh.new(), []
    for z, r in rows:
        rings.append([bm.verts.new((math.cos(math.tau * i / n) * r, y + math.sin(math.tau * i / n) * r, z)) for i in range(n)])
    for lo, hi in zip(rings, rings[1:]):
        for i in range(n):
            bm.faces.new((lo[i], lo[(i + 1) % n], hi[(i + 1) % n], hi[i]))
    bm.faces.new(rings[0]); bm.faces.new(rings[-1])
    return thing(bm, look)


def box(x0, x1, y0, y1, z0, z1, look='frame'):
    return front([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], z0, z1, look)


def join(objects):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    if len(objects) > 1:
        bpy.ops.object.join()
    return objects[0]


def carve(o, others, how='DIFFERENCE'):
    for c in others:
        m = o.modifiers.new('cut', 'BOOLEAN')
        m.object, m.operation, m.solver = c, how, 'EXACT'
        done = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        o.modifiers.clear()
        if len(done.polygons) < 4:
            raise RuntimeError(f'Nothing left of {o.name}')
        o.data = done
        bpy.data.objects.remove(c)
    return o


def Z(x): return S(x, 0)[0]
def Y(y): return S(0, y)[1]


def both(make):
    return [make(1), make(-1)]


# ---------------------------------------------------------------- the parts

def slide():
    body = side([(113, 351.4), (128, 312), (143, 283, 's'), (155, 271, 's'), (172, 267), (757, 267), (757, 351.4)], -20, 20, 'slide')
    # Flat flanks, shoulders that lean in, and a rounded top.
    half = [(0, Y(267)), (4, Y(267.6)), (7, Y(270)), (8.8, Y(274)), (10.2, Y(283)), (13.4, Y(305)), (FLAT, Y(308.5)), (FLAT, -.5)]
    section = front(half + [(-x, y) for x, y in half[:0:-1]], Z(90), Z(780), 'slide')
    carve(body, [section], 'INTERSECT')
    # The spring's housing under the muzzle.
    lug = lathe([(Z(703.8), 8.9), (Z(753), 8.9), (Z(757), 7.8)], -1.5, 'slide')
    lug2 = box(-8.9, 8.9, -1.5, 3, Z(703.8), Z(756), 'slide')
    carve(body, [lug, lug2], 'UNION')
    cuts = [side([(372, 240), (372, 290.5), (432, 291, 's'), (462, 300, 's'), (500, 301, 's'), (680, 301, 's'), (700, 297, 's'), (710, 284, 's'), (716, 262), (720, 240)], -20, 20, 'slide'),
            lathe([(Z(371), 8.1), (Z(712), 8.1), (Z(713), 7.35), (Z(770), 7.35)], AXIS, 'slide'),
            box(-8.1, 8.1, 3.5, AXIS, Z(371), Z(711), 'slide'),
            lathe([(Z(745), 5.4), (Z(770), 5.4)], -2.2, 'slide'),
            box(-4.7, 4.7, -3, Y(282), Z(90), Z(143), 'slide'),
            # The front end narrows.
            *both(lambda m: front([(m * 12.4, -20), (m * 20, -20), (m * 20, 30), (m * 12.4, 30)], Z(744), Z(770), 'slide'))]
    for m in (1, -1):
        # Slanted grooves to grab it by.
        for i in range(19):
            x = 230 + i * 7.1
            cuts.append(side([(x, 349.5), (x + 3.7, 349.5), (x + 13.7, 309.5), (x + 10, 309.5)], m * (FLAT - .55), m * 18, 'slide'))
        cuts.append(disc(180, 300, 7.1, m * 11.7, m * 20, 'slide'))
    # The bed of the extractor.
    cuts.append(side([(250, 277), (371, 277), (371, 291.5), (250, 291.5)], -20, -9.6, 'slide'))
    carve(body, cuts)
    made = [body, side([(254, 279), (366, 279), (369, 290), (262, 290), (254, 286)], -8, -10.5, 'control', .35, 2, only=-10.5), disc(228, 275, 1.3, -7, -9.4, 'control')]
    # Sights: a blade in front, a notch behind, and three white dots.
    made.append(side([(711, 270), (717, 258), (724, 252.5, 's'), (738, 252, 's'), (753, 268), (753, 270)], -1.6, 1.6, 'slide', .3, 2))
    rear = side([(174, 270), (181, 252), (197, 250.5), (207, 262), (209, 270)], -8.6, 8.6, 'control', .5, 2)
    carve(rear, [box(-1.7, 1.7, Y(261), Y(240), Z(160), Z(220), 'control')])
    made.append(rear)
    return made


def dots():
    """Paint on the sights, on faces that look back at the shooter."""
    def dot(x, y, at, r=.85, n=16):
        bm = bmesh.new()
        bm.faces.new([bm.verts.new((x + math.cos(math.tau * i / n) * r, y + math.sin(math.tau * i / n) * r, at((y + math.sin(math.tau * i / n) * r)))) for i in range(n)])
        o = thing(bm, 'white')
        if o.data.polygons[0].normal.z > 0:
            o.data.flip_normals()
        return o
    slope = lambda a, b: (lambda y: a[0] + (y - a[1]) / (b[1] - a[1]) * (b[0] - a[0]) - .06)
    back, blade = slope(S(174, 270), S(181, 252)), slope(S(711, 270), S(717, 258))
    return [dot(-4.4, Y(259.5), back), dot(4.4, Y(259.5), back), dot(0, Y(262.5), blade)]


def barrel():
    z = Z(787)
    tube = lathe([(Z(376), 6.9), (Z(700), 6.9), (Z(712), 7.1), (z - .9, 7.1), (z, 6.3)], AXIS, 'barrel', 48)
    chamber = side([(373.5, 330), (373.5, 269), (452, 269), (464, 274), (468, 330)], -9.4, 9.4, 'barrel')
    half = [(0, Y(268.4)), (4.5, Y(269.4)), (7.6, Y(273.5)), (9.2, Y(281)), (9.2, 0)]
    carve(chamber, [front(half + [(-x, y) for x, y in half[:0:-1]], Z(360), Z(480), 'barrel')], 'INTERSECT')
    carve(tube, [chamber], 'UNION')
    carve(tube, [lathe([(z - 45, 4.55), (z - 1.2, 4.55), (z + .5, 5.9)], AXIS, 'bore', 32)])
    rod = lathe([(Z(730), 4.7), (Z(756) - .5, 4.7), (Z(756), 4.2)], -2.2, 'control', 28)
    carve(rod, [lathe([(Z(745), 2.1), (Z(770), 2.1)], -2.2, 'bore', 20)])
    return [tube, rod]


def frame():
    body = side([(118, 352.3), (702.5, 352.3), (702.5, 391), (640, 393, 's'), (565, 397, 's'), (524, 402, 's'), (504, 411, 's'), (492, 419), (290, 419), (118, 400)], -13.7, 13.7, 'frame', 2.6, 4)
    # Square shoulders under the slide, where the bevel would leave a gap.
    rail = box(-13.7, 13.7, Y(366), Y(352.3), Z(119), Z(702.5))
    guard = side([(512, 404), (500, 414, 's'), (487, 436, 's'), (480, 466, 's'), (478.5, 497), (470, 503.5, 's'), (440, 512, 's'), (395, 519, 's'), (345, 517, 's'), (312, 510, 's'), (286, 506), (270, 500), (270, 404)], -6.6, 6.6, 'frame', 1.7, 3)
    handle = side([(140, 354), (300, 354), (301, 420, 's'), (297, 470, 's'), (287, 512, 's'), (270, 575, 's'), (257, 640, 's'), (250, 704), (96, 704), (76, 697, 's'), (67, 672, 's'), (71, 638, 's'), (90, 583, 's'), (116, 520, 's'), (131, 468, 's'), (134, 432, 's'), (128, 412)], -12.9, 12.9, 'frame', 5.2, 5)
    tang = side([(113, 353), (108, 364, 's'), (92, 374, 's'), (72, 379, 's'), (62, 387, 's'), (71, 396.5, 's'), (96, 400, 's'), (120, 411, 's'), (134, 432), (170, 440), (170, 353)], -10.4, 10.4, 'frame', 2.6, 4)
    carve(body, [rail, guard, handle, tang], 'UNION')
    # The rounded tip of the tang, the trigger's opening, and room for the hammer.
    cuts = [side([(322, 419), (452, 415.5, 's'), (465, 432, 's'), (469, 463, 's'), (463, 489, 's'), (438, 503, 's'), (392, 510, 's'), (346, 508, 's'), (315, 497, 's'), (301, 472, 's'), (299, 444, 's'), (306, 424, 's')], -20, 20, 'frame'),
            box(-4.7, 4.7, Y(392), Y(340), Z(100), Z(146)), box(-3.9, 3.9, Y(422), Y(396), Z(338), Z(392))]
    for m in (1, -1):
        cuts.append(disc(270, 493, 6.6, m * 10.6, m * 20, 'frame'))
    # A shallow step where the spring housing meets the frame.
    cuts.append(side([(296, 374), (322, 369, 's'), (330, 359, 's'), (346, 356, 's'), (382, 357, 's'), (394, 370, 's'), (390, 391, 's'), (370, 394), (330, 394), (320, 390), (296, 392)], -20, -12.9, 'frame'))
    carve(body, cuts)
    loop = disc(88, 706, 4.3, -3.2, 3.2, 'frame', .9)
    carve(loop, [disc(88, 707.5, 2.2, -9, 9, 'frame')])
    base = side([(106, 703.5), (250, 703.5), (252.5, 719), (246, 727), (112, 724), (106, 719)], -12.4, 12.4, 'grip', 1.3, 3)
    return [body, loop, base]


PANEL = [(122, 358), (307, 358), (305, 392, 's'), (296, 432, 's'), (283, 468, 's'), (266, 515, 's'), (244, 600, 's'), (222, 695), (86, 693, 's'), (77, 672, 's'), (81, 640, 's'), (100, 583, 's'), (126, 520, 's'), (141, 468, 's'), (144, 432, 's'), (136, 408, 's'), (122, 388, 's')]
FIELD = [(181, 405), (270, 405), (259, 440, 's'), (247, 474), (240, 484, 's'), (236, 502, 's'), (238, 516), (222, 590, 's'), (203, 679), (92, 676, 's'), (90, 648, 's'), (110, 586, 's'), (139, 514, 's'), (155, 455, 's'), (166, 422, 's')]


def grips():
    made = []
    for m in (1, -1):
        panel = side(PANEL, m * 11.5, m * 17.1, 'grip', 2.1, 4, only=m * 17.1)
        carve(panel, [disc(270, 493, 7.7, m * 9, m * 20, 'grip')])
        field = side(FIELD, m * 16.5, m * 17.3, 'checker', .25, 1, only=m * 17.3)
        carve(field, [disc(x, y, r, m * 15, m * 20, 'grip') for x, y, r in ((207, 446, 4.7), (152, 647, 4.7), (186, 517, 11.3))])
        badge = disc(186, 517, 10.7, m * 16.5, m * 17.5, 'grip', .4, 44, only=m * 17.5)
        carve(badge, [disc(186, 517, 9.5, m * 17.2, m * 19, 'grip', n=44)])
        made += [panel, field, badge]
        for x, y, turn in ((207, 446, 20 * m), (152, 647, -65 * m)):
            screw = disc(x, y, 4, m * 16.5, m * 17.75, 'screw', .5, 32, only=m * 17.75, segs=3)
            c, s = S(x, y), (math.cos(math.radians(turn)), math.sin(math.radians(turn)))
            slot = [(c[0] + s[0] * a - s[1] * b, c[1] + s[1] * a + s[0] * b) for a, b in ((-6, -.5), (6, -.5), (6, .5), (-6, .5))]
            carve(screw, [side(slot, m * 17.05, m * 20, 'bore', raw=True)])
            made.append(screw)
    return made


def controls():
    made = []
    for m in (1, -1):
        # Safety, on both sides, with the red dot that says it is off.
        made.append(disc(180, 300, 6.4, m * 11, m * 13.7, 'control', .5, 32, only=m * 13.7))
        made.append(side([(165, 294, 's'), (176, 286, 's'), (190, 288, 's'), (206, 296, 's'), (222, 299, 's'), (227, 306, 's'), (221, 313, 's'), (204, 314, 's'), (182, 314, 's'), (168, 307, 's')], m * 13, m * 17.4, 'control', 1.2, 3, only=m * 17.4))
        made.append(side([(200, 298), (222, 300, 's'), (226, 306, 's'), (221, 312, 's'), (200, 312)], m * 16, m * 19, 'control', .9, 3, only=m * 19))
        made.append(disc(182, 337, 1.45, m * 13.5, m * (FLAT + .05), 'red', 0, 20))
        made.append(disc(363, 401, 1.9, m * 12, m * 14, 'control', .3, 20, only=m * 14))
        # Magazine release.
        made.append(disc(270, 493, 5.2 if m > 0 else 4.6, m * 8, m * (17.8 if m > 0 else 15.8), 'control', .7, 32, only=m * (17.8 if m > 0 else 15.8)))
        if m > 0:
            made.append(disc(270, 493, 3.1, 17, 18.2, 'control', .4, 24, only=18.2))
    # Right: trigger bar, takedown button and the end of the takedown pin.
    made.append(side([(296, 377), (324, 372, 's'), (333, 361, 's'), (347, 358.5, 's'), (380, 359.5, 's'), (391, 371, 's'), (387, 388, 's'), (369, 391), (331, 391), (321, 387), (296, 389)], -12, -14.3, 'control', .5, 2, only=-14.3))
    made.append(disc(449, 367, 3.9, -12, -15.2, 'control', 1.2, 32, only=-15.2, segs=4))
    made.append(side([(452, 388, 's'), (466, 386.5, 's'), (480, 388, 's'), (483, 395, 's'), (480, 402, 's'), (466, 403.5, 's'), (452, 402, 's'), (448, 395, 's')], -12, -14.2, 'control', .5, 2, only=-14.2))
    # Left: slide stop with its thumb pad, and the takedown lever.
    made.append(side([(392, 357), (390, 372, 's'), (374, 381, 's'), (350, 377, 's'), (322, 369, 's'), (298, 364.5), (250, 364.5), (246, 353.5), (300, 353.5), (340, 354.5)], 13, 15.5, 'control', .5, 2, only=15.5))
    pad = side([(248, 350), (290, 350), (296, 356), (292, 363), (250, 363)], 15, 19, 'control', .6, 2, only=19)
    carve(pad, [side([(x, 347), (x + 2.4, 347), (x + 2.4, 366), (x, 366)], 18.5, 21, 'control') for x in range(255, 290, 6)])
    made.append(pad)
    made.append(side([(404, 358), (468, 357), (482, 363, 's'), (490, 376, 's'), (487, 389, 's'), (475, 390, 's'), (467, 379, 's'), (456, 371), (404, 371)], 13, 16, 'control', .7, 2, only=16))
    made.append(disc(479, 381, 2.6, 15, 18, 'control', .7, 24, only=18))
    # Trigger and hammer.
    made.append(side([(343, 408), (375, 408), (377, 430, 's'), (385, 455, 's'), (397, 477, 's'), (409.5, 492, 's'), (406, 497.5, 's'), (390, 490, 's'), (371, 471, 's'), (357, 445, 's'), (349, 425, 's')], -3.4, 3.4, 'control', 1.1, 3))
    hammer = side([(107, 285, 's'), (112, 276, 's'), (125, 274, 's'), (137, 281, 's'), (150, 300), (152, 345), (133, 345), (124, 306, 's'), (112, 297, 's')], -3.9, 3.9, 'control', .6, 2)
    carve(hammer, [disc(121, 286, 2.1, -9, 9, 'control', n=20)] + [box(-9, 9, -.35, .35, -9, 9, 'control') for _ in range(0)])
    made.append(hammer)
    return made


# ---------------------------------------------------------------- colours and relief

def nodes(m):
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    return t


def card():
    """Works on the graphics card where there is one."""
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    for kind in os.environ.get('CARD', 'CUDA OPTIX').split():
        try:
            prefs.compute_device_type = kind
            prefs.get_devices()
        except TypeError:
            continue
        if any(d.type == kind for d in prefs.devices):
            for d in prefs.devices: d.use = d.type == kind
            scene.cycles.device = 'GPU'
            return told('on', kind)


def bake(o, size, samples):
    """What each texel of the sheet lies on: where, which way it faces, what it is, and how deep or exposed it is."""
    scene = bpy.context.scene
    scene.render.bake.margin = 6
    scene.render.bake.use_clear = True
    got = {}
    for what in ('at', 'way', 'look', 'open', 'edge', 'relief'):
        img = bpy.data.images.new(what, size, size, alpha=True, float_buffer=True)
        img.colorspace_settings.name = 'Non-Color'
        for i, look in enumerate(LOOKS):
            t = nodes(bpy.data.materials[look])
            new, link = t.nodes.new, t.links.new
            out, pic = new('ShaderNodeOutputMaterial'), new('ShaderNodeTexImage')
            pic.image = img
            t.nodes.active = pic
            if what == 'relief':
                bsdf, bevel = new('ShaderNodeBsdfDiffuse'), new('ShaderNodeBevel')
                bevel.samples, bevel.inputs['Radius'].default_value = 12, .5 if look != 'checker' else .15
                link(bevel.outputs[0], bsdf.inputs['Normal']); link(bsdf.outputs[0], out.inputs[0])
                continue
            glow = new('ShaderNodeEmission')
            link(glow.outputs[0], out.inputs[0])
            if what in ('at', 'way'):
                link(new('ShaderNodeNewGeometry').outputs['Position' if what == 'at' else 'Normal'], glow.inputs[0])
            elif what == 'look':
                glow.inputs[0].default_value = (i / 10, 0, 1, 1)
            else:
                ao = new('ShaderNodeAmbientOcclusion')
                ao.samples, ao.inside = 16, what == 'edge'
                ao.inputs['Distance'].default_value = 7 if what == 'open' else .9
                ao.only_local = True
                link(ao.outputs['AO'], glow.inputs[0])
        scene.cycles.samples = {'at': 1, 'way': 1, 'look': 1}.get(what, samples)
        bpy.ops.object.bake(type='NORMAL' if what == 'relief' else 'EMIT')
        px = np.empty(size * size * 4, np.float32)
        img.pixels.foreach_get(px)
        got[what] = px.reshape(size, size, 4)
        told('baked', what)
    return got


def lettering(lines, dots=24):
    """Lines of (text, height in mm, x, y in mm), as a picture with `dots` texels to a millimetre. Gives the picture and its corner."""
    tris = []
    for text, tall, x, y in lines:
        c = bpy.data.curves.new('t', 'FONT')
        c.body, c.size, c.space_character = text, tall * 1.38, 1.08
        o = bpy.data.objects.new('t', c)
        bpy.context.scene.collection.objects.link(o)
        me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        me.calc_loop_triangles()
        tris += [[(me.vertices[v].co.x + x, me.vertices[v].co.y + y) for v in t.vertices] for t in me.loop_triangles]
        bpy.data.objects.remove(o)
    t = np.array(tris) * dots
    lo, hi = t.min((0, 1)) - 4, t.max((0, 1)) + 4
    w, h = np.ceil(hi - lo).astype(int)
    pic = np.zeros((h, w), np.float32)
    for a, b, c in t - lo:
        x0, y0 = np.floor(np.minimum(np.minimum(a, b), c)).astype(int)
        x1, y1 = np.ceil(np.maximum(np.maximum(a, b), c)).astype(int) + 1
        gx, gy = np.meshgrid(np.arange(x0, x1) + .5, np.arange(y0, y1) + .5)
        e = [(q[0] - p[0]) * (gy - p[1]) - (q[1] - p[1]) * (gx - p[0]) for p, q in ((a, b), (b, c), (c, a))]
        inside = ((e[0] >= 0) & (e[1] >= 0) & (e[2] >= 0)) | ((e[0] <= 0) & (e[1] <= 0) & (e[2] <= 0))
        pic[y0:y1, x0:x1][inside] = 1
    return pic, lo / dots, dots


def printed(sheet, x, y):
    pic, lo, dots = sheet
    u, v = (x - lo[0]) * dots, (y - lo[1]) * dots
    ok = (u > 1) & (v > 1) & (u < pic.shape[1] - 2) & (v < pic.shape[0] - 2)
    out = np.zeros_like(x)
    a, b = u[ok].astype(int), v[ok].astype(int)
    out[ok] = (pic[b, a] + pic[b + 1, a] + pic[b, a + 1] + pic[b - 1, a] + pic[b, a - 1]) / 5
    return out


def hashed(i, j, k):
    n = (i.astype(np.int64) * 374761393 + j.astype(np.int64) * 668265263 + k.astype(np.int64) * 2147483647) & 0xffffffff
    n = ((n ^ (n >> 13)) * 1274126177) & 0xffffffff
    return ((n ^ (n >> 16)) & 0xffff).astype(np.float32) / 65535


def lumps(p, scale):
    """Smooth noise in space, 0 to 1."""
    q = p * scale
    i = np.floor(q).astype(np.int32)
    f = q - i
    f = f * f * (3 - 2 * f)
    out = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1):
                w = (f[..., 0] if a else 1 - f[..., 0]) * (f[..., 1] if b else 1 - f[..., 1]) * (f[..., 2] if c else 1 - f[..., 2])
                out = out + w * hashed(i[..., 0] + a, i[..., 1] + b, i[..., 2] + c)
    return out


def ramp(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def paint(got, dense):
    """Colour with half of the lack of metal in its alpha, and relief: two slopes and the roughness. `dense` is texels to a millimetre."""
    look = np.rint(got['look'][..., 0] * 10).astype(int)
    drawn = got['look'][..., 2] > .5
    # Blender's axes to the gun's: x left, y up, z forward.
    b = got['at'][..., :3]
    p = np.stack([b[..., 0], b[..., 2], -b[..., 1]], -1)
    n = np.stack([got['way'][..., 0], got['way'][..., 2], -got['way'][..., 1]], -1)
    is_ = lambda *names: np.isin(look, [LOOKS.index(x) for x in names])
    fine, mid, big = lumps(p, 2.6), lumps(p, .7), lumps(p, .13)
    grain = lumps(p, 5.5)
    opened, edge = got['open'][..., 0], 1 - got['edge'][..., 0]

    #            colour                 roughness metal
    finish = {'slide': ((.026, .027, .030), .36, 0), 'frame': ((.030, .031, .033), .54, 0), 'barrel': ((.034, .034, .036), .30, .2), 'grip': ((.016, .016, .017), .50, 0),
              'checker': ((.014, .014, .015), .60, 0), 'control': ((.022, .022, .024), .40, 0), 'screw': ((.045, .045, .048), .34, .5), 'red': ((.50, .012, .008), .45, 0),
              'white': ((.62, .62, .56), .55, 0), 'bore': ((.006, .006, .006), .8, 0)}
    c = np.zeros((*look.shape, 3), np.float32); r = np.ones(look.shape, np.float32); m = np.zeros(look.shape, np.float32)
    for name, (col, rough, metal) in finish.items():
        at = look == LOOKS.index(name)
        c[at], r[at], m[at] = col, rough, metal
    height = np.zeros(look.shape, np.float32)
    steel = is_('slide', 'frame', 'barrel', 'control', 'screw')

    # Blasted alloy, and flanks polished lengthways.
    height += np.where(is_('frame'), (grain - .5) * .035, 0) + np.where(is_('grip'), (grain - .5) * .03, 0)
    flank = is_('slide') & (np.abs(n[..., 0]) > .95)
    along = lumps(p * np.array([1, 1, .03]), 7.)
    height += np.where(flank, (along - .5) * .008, 0)
    r += np.where(flank, (along - .5) * .10 - .04, 0) + (mid - .5) * .10 + (fine - .5) * .05

    # Pyramids cut into the grips.
    a, b2, pitch = p[..., 2] * .5 + p[..., 1] * .866, p[..., 2] * .5 - p[..., 1] * .866, 1.35
    tri = lambda t: 1 - np.abs((t / pitch) % 1 * 2 - 1)
    cut = np.minimum(tri(a), tri(b2))
    checks = is_('checker') & (np.abs(n[..., 0]) > .6)
    height += np.where(checks, ramp(0, .75, cut) * .34, 0)
    c *= np.where(checks, .55 + .75 * ramp(0, .6, cut), 1)[..., None]
    r += np.where(checks, -.10 * ramp(.5, .9, cut), 0)

    # Grooves down the front of the grip and across the front of the trigger guard.
    strap = is_('frame') & (n[..., 2] > .55) & (p[..., 1] < Y(520)) & (p[..., 1] > Y(690)) & (np.abs(p[..., 0]) < 8)
    height += np.where(strap, -.28 * ramp(.55, .95, np.abs((p[..., 0] / 1.9) % 1 * 2 - 1)), 0)
    guard = is_('frame') & (n[..., 2] > .7) & (p[..., 1] < Y(434)) & (p[..., 1] > Y(494)) & (p[..., 2] > Z(470)) & (np.abs(p[..., 0]) < 5.4)
    height += np.where(guard, -.26 * ramp(.5, .95, np.abs((p[..., 1] / 1.5) % 1 * 2 - 1)), 0)

    # What is stamped into it.
    right = lettering([('MOD. 92  CAL. 9 PARABELLUM', 1.75, Z(436), Y(328)), ('MADE FOR DUTY - KEEP CLEAN AND DRY', 1.05, Z(454), Y(338))])
    under = lettering([('READ MANUAL BEFORE USE', 1.5, Z(556), Y(367)), ])
    left = lettering([('9 mm PARABELLUM  -  15 ROUNDS', 1.75, -Z(640), Y(331))])
    serial = lettering([('K 92 40713 Z', 2., -Z(676), Y(374))])
    stamp = np.zeros(look.shape, np.float32)
    for sheet, way, where in ((right, -1, is_('slide')), (under, -1, is_('frame')), (left, 1, is_('slide')), (serial, 1, is_('frame'))):
        at = where & (n[..., 0] * way > .9)
        stamp[at] = np.maximum(stamp[at], printed(sheet, p[..., 2][at] * -way, p[..., 1][at]))
    height -= stamp * .16
    c = c * (1 - stamp[..., None] * .35) + stamp[..., None] * .055
    r += stamp * .25

    # Months of use: bright metal where the finish has rubbed off, scratches, dust in the corners and dried blood.
    holster = np.where(is_('slide', 'barrel'), ramp(Z(560), Z(760), p[..., 2]), 0) * .35 + np.where(is_('control'), .22, 0)
    worn = ramp(.50, .80, edge * 1.05 + holster * .5 * ramp(.2, .4, edge) + (mid - .5) * .55 + (fine - .5) * .28) * steel
    worn = np.maximum(worn, ramp(.62, .95, big * .45 + lumps(p, .32) * .3 + holster * .6) * .10 * steel)
    way = p @ np.array([.31, .55, 1.])
    lines = lambda k, slant: ramp(.90, .97, lumps(np.stack([p[..., 2] * .045 + p[..., 1] * slant + k, p[..., 1] * 4.6 - p[..., 2] * slant * 4, p[..., 0] * .3], -1), 1.))
    scratch = np.maximum(lines(3., .06), lines(19., -.16)) * ramp(.42, .62, big * .6 + mid * .4) * steel
    worn = np.clip(worn + scratch * .14, 0, 1)
    bare = np.where(is_('frame')[..., None], np.array([.42, .42, .43]), np.array([.34, .33, .32])).astype(np.float32)
    c = c * (1 - worn[..., None]) + bare * worn[..., None]
    m = np.maximum(m, worn)
    r = r * (1 - worn) + (.34 + fine * .16) * worn
    height -= scratch * .02
    rubbed = is_('grip', 'checker') * ramp(.35, .8, edge + (mid - .5) * .4)
    c += rubbed[..., None] * .02
    dust = ramp(.75, .25, opened) * ramp(.30, .70, mid * .6 + big * .4) * ~is_('bore', 'white', 'red')
    c = c * (1 - dust[..., None] * .5) + np.array([.055, .045, .034]) * dust[..., None] * .5
    r += dust * .22
    q = p + 5 * np.stack([lumps(p + k, .22) for k in (3., 17., 41.)], -1)
    blood = ramp(.68, .74, lumps(q, .10) * .62 + lumps(q, .27) * .26 + mid * .06 + fine * .06) * ramp(Z(330), Z(200), p[..., 2]) * .8
    c = c * (1 - blood[..., None]) + np.array([.040, .0035, .0025]) * blood[..., None] * (.6 + .6 * fine[..., None])
    m *= 1 - blood
    r = r * (1 - blood) + (.38 + .3 * fine) * blood
    c *= (.35 + .65 * np.clip(opened * 1.15, 0, 1))[..., None]

    # Slopes of the relief, on top of the rounded edges. Islands end where the height of the next one begins.
    def slope(axis):
        d = (np.roll(height, -1, axis) - np.roll(height, 1, axis)) / 2 * dense
        same = drawn & np.roll(drawn, -1, axis) & np.roll(drawn, 1, axis) & (np.linalg.norm(np.roll(p, -1, axis) - np.roll(p, 1, axis), axis=-1) < 4 / dense)
        return np.where(same, d, 0)
    base = got['relief'][..., :3] * 2 - 1
    base[~drawn] = (0, 0, 1)
    z = np.maximum(base[..., 2], .2)
    # The first row of a Blender picture is the bottom one, so both slopes run along u and v.
    nx, ny = base[..., 0] / z - slope(1), base[..., 1] / z - slope(0)
    k = 1 / np.sqrt(nx * nx + ny * ny + 1)
    srgb = lambda x: np.where(x < .0031308, x * 12.92, 1.055 * np.maximum(x, 1e-6) ** (1 / 2.4) - .055)
    skin = np.dstack([srgb(np.clip(c, 0, 1)), 1 - np.clip(m, 0, 1) / 2])  # WebP throws the colour away where alpha is 0.
    relief = np.dstack([nx * k * .5 + .5, ny * k * .5 + .5, np.clip(r, .08, 1)])
    return skin, relief


def save(path, px, quality):
    h, w, d = px.shape
    img = bpy.data.images.new('out', w, h, alpha=d == 4)
    img.colorspace_settings.name, img.alpha_mode = 'Non-Color', 'CHANNEL_PACKED'
    full = np.ones((h, w, 4), np.float32)
    full[..., :d] = px
    img.pixels.foreach_set(full.ravel())
    img.filepath_raw, img.file_format = path, 'WEBP'
    img.save(quality=quality)
    bpy.data.images.remove(img)
    print(os.path.basename(path), os.path.getsize(path) // 1024, 'KB')


# ---------------------------------------------------------------- pictures to judge it by

def photograph(o, folder, clay, views):
    scene = bpy.context.scene
    m = bpy.data.materials.new('worn')
    t = nodes(m)
    new, link = t.nodes.new, t.links.new
    out, bsdf = new('ShaderNodeOutputMaterial'), new('ShaderNodeBsdfPrincipled')
    link(bsdf.outputs[0], out.inputs[0])
    if not clay:
        skin, relief = new('ShaderNodeTexImage'), new('ShaderNodeTexImage')
        skin.image, relief.image = bpy.data.images.load(os.path.join(OUT, 'skin.webp')), bpy.data.images.load(os.path.join(OUT, 'relief.webp'))
        skin.image.alpha_mode, relief.image.colorspace_settings.name = 'CHANNEL_PACKED', 'Non-Color'
        apart, whole, bump = new('ShaderNodeSeparateColor'), new('ShaderNodeCombineColor'), new('ShaderNodeNormalMap')
        link(skin.outputs['Color'], bsdf.inputs['Base Color']); shine = new('ShaderNodeMapRange'); shine.inputs[1].default_value, shine.inputs[2].default_value = 1, .5; link(skin.outputs['Alpha'], shine.inputs[0]); link(shine.outputs[0], bsdf.inputs['Metallic'])
        link(relief.outputs['Color'], apart.inputs[0]); link(apart.outputs[2], bsdf.inputs['Roughness'])
        link(apart.outputs[0], whole.inputs[0]); link(apart.outputs[1], whole.inputs[1]); whole.inputs[2].default_value = 1
        link(whole.outputs[0], bump.inputs['Color']); link(bump.outputs[0], bsdf.inputs['Normal'])
    if clay:
        bevel = new('ShaderNodeBevel')
        bevel.samples, bevel.inputs['Radius'].default_value = 4, .5
        link(bevel.outputs[0], bsdf.inputs['Normal'])
        bsdf.inputs['Base Color'].default_value, bsdf.inputs['Roughness'].default_value = (.3, .3, .3, 1), .45
    o.data.materials.clear(); o.data.materials.append(m)
    world = bpy.data.worlds.new('w'); scene.world = world
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = (.075, .085, .10, 1)
    mid = Vector((0, -Z(425), Y(470)))
    def lamp(at, size, power, color=(1, 1, 1)):
        l = bpy.data.lights.new('l', 'AREA')
        l.size, l.energy, l.color = size, power, color
        q = bpy.data.objects.new('l', l)
        q.location = mid + Vector(at)
        q.rotation_euler = (-Vector(at)).to_track_quat('-Z', 'Y').to_euler()
        scene.collection.objects.link(q)
    for s in (1, -1):
        lamp((s * 330, 120, 260), 200, 1.6e6, (1, .95, .88)); lamp((s * 260, -330, 90), 120, 1.1e6, (.8, .9, 1))
    lamp((0, 60, 420), 300, 1.3e6)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    scene.collection.objects.link(cam)
    scene.camera, cam.data.clip_end = cam, 5000
    scene.cycles.samples, scene.cycles.use_denoising = 24, True
    scene.render.resolution_x, scene.render.resolution_y = 1400, 960
    scene.render.image_settings.file_format = 'JPEG'
    scene.view_settings.view_transform = 'AgX'
    # Blender's own light here is measured in metres, and this gun is 217 of them long.
    for name, at, look, lens in (('right', (-620, 0, 0), (0, 0, 0), 85), ('left', (620, 0, 0), (0, 0, 0), 85), ('threequarter', (-400, -390, 190), (0, 0, 0), 85), ('back', (330, 420, 210), (0, 20, 10), 85), ('close', (-300, 120, 70), (0, 62, 20), 85)):
        if views and name not in views: continue
        cam.data.lens = lens
        cam.location = mid + Vector(at)
        cam.rotation_euler = (Vector(look) - Vector(at)).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = os.path.join(folder, name + '.jpg')
        bpy.ops.render.render(write_still=True)
        told('photographed', name)


def main():
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    clay = 'clay' in args
    size = next((int(a) for a in args if a.isdigit()), 2048)
    views = [a for a in args[1:] if a != 'clay' and not a.isdigit()]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    # What slides back when it fires, and the rest.
    halves = [join(slide() + dots()), join(barrel() + frame() + grips() + controls())]
    for i, h in enumerate(halves): h.data.attributes.new('part', 'INT', 'FACE').data.foreach_set('value', [i] * len(h.data.polygons))
    o = join(halves)
    o.name = o.data.name = 'pistol'
    told('modelled')
    # To Blender's axes, z up.
    o.data.transform(Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1))))
    bm = bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=.004)
    bmesh.ops.dissolve_degenerate(bm, edges=list(bm.edges), dist=.004)
    bmesh.ops.triangulate(bm, faces=list(bm.faces), ngon_method='EAR_CLIP')
    bm.to_mesh(o.data); bm.free()
    for f in o.data.polygons:
        f.use_smooth = True
    o.data.set_sharp_from_angle(angle=math.radians(32))
    card()
    if clay:
        told(len(o.data.polygons), 'triangles')
        os.makedirs(args[0], exist_ok=True)
        return photograph(o, args[0], True, views)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=.0015, area_weight=0, correct_aspect=True)
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(margin=.0022, rotate=True, shape_method='CONCAVE')
    bpy.ops.object.mode_set(mode='OBJECT')
    # Texels to a millimetre.
    uv, flat, real = o.data.uv_layers.active.data, 0, 0
    for f in o.data.polygons:
        a, b, c = (uv[i].uv for i in f.loop_indices)
        flat += abs((b - a).cross(c - a)) / 2; real += f.area
    dense = size * math.sqrt(flat / real)
    told(len(o.data.polygons), 'triangles,', round(flat * 100), '% of the sheet used,', round(dense, 1), 'texels to a millimetre')
    # To try other colours on the same shape, KEEP=file.npz saves what was baked, and reads it the next time.
    keep = os.environ.get('KEEP')
    if keep and os.path.exists(keep):
        got = dict(np.load(keep))
    else:
        got = bake(o, size, 4)
        if keep: np.savez(keep, **{k: v.astype(np.float32) for k, v in got.items()})
    skin, relief = paint(got, dense)
    told('painted')
    os.makedirs(OUT, exist_ok=True)
    save(os.path.join(OUT, 'skin.webp'), skin, 90)
    save(os.path.join(OUT, 'relief.webp'), relief, 92)
    # In the game: metres, the hand at the origin, and one material that the game replaces.
    z, y = S(*ORIGIN)
    k = SIZE / 1000
    place = Matrix.Scale(k, 4) @ Matrix.Translation((0, z, -y))
    print('muzzle at', round((Z(787) - z) * k, 4), 'height', round((AXIS - y) * k, 4))
    mats = list(o.data.materials)
    o.data.transform(place)
    kept = [f.material_index for f in o.data.polygons]
    for f in o.data.polygons: f.material_index = 0
    o.data.materials.clear(); o.data.materials.append(bpy.data.materials.new('gun'))
    part = np.zeros(len(o.data.polygons), int); o.data.attributes['part'].data.foreach_get('value', part)
    bpy.ops.object.select_all(action='DESELECT')
    for i, name in enumerate(('action', 'gun')):
        q = o.copy(); q.data = o.data.copy(); q.name = q.data.name = name + '.out'
        bpy.context.scene.collection.objects.link(q)
        bm = bmesh.new(); bm.from_mesh(q.data); bm.faces.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[bm.faces[j] for j in np.flatnonzero(part != i)], context='FACES')
        bm.to_mesh(q.data); bm.free()
        q.data.attributes.remove(q.data.attributes['part'])
        q.hide_render = True; q.select_set(True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'pistol.glb'), export_format='GLB', use_selection=True, export_yup=True, export_texcoords=True, export_normals=True,
                              export_animations=False, export_skins=False, export_morph=False, export_extras=False, export_cameras=False, export_lights=False)
    print('pistol.glb', os.path.getsize(os.path.join(OUT, 'pistol.glb')) // 1024, 'KB')
    o.data.transform(place.inverted())
    if args:
        os.makedirs(args[0], exist_ok=True)
        photograph(o, args[0], False, views)


if __name__ == '__main__':
    main()
