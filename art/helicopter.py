"""Builds the army helicopter that takes the player off the roof of the garage, and its wreck in the field of level 3. See src/assets/helicopter.ts.

    blender --background --python art/helicopter.py            (about four minutes)
    QUICK=1 ...                                                (1024 dots instead of 4096, for a look at the shape)

Everything is modelled here from cross-sections and simple shapes, and painted here dot by dot; nothing is downloaded. The nose points to -y, x is
its left, and z = 0 is the ground under the wheels, with the mast at x = y = 0. Writes src/assets/models/heli/: heli.glb with the parts hull, glass, rotor, tailrotor,
mount, gun, and wreck, wrecktail, wreckglass, wreckblade; skin.webp (colour, and in alpha what shines by itself); and relief.webp
(height, roughness, metal). The wreck is the same model bent, so it wears the same pictures, and the game burns them.
"""
import math, os, random, sys
import bmesh, bpy
import numpy as np
from mathutils import Matrix, Vector, noise as mnoise

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'src', 'assets', 'models', 'heli')
QUICK = bool(os.environ.get('QUICK'))
SIZE = 1024 if QUICK else 4096
MAST = 4.95  # metres from the nose
rnd = random.Random(4)

# What a face is made of. The painter below knows each of them.
(PAINT, METAL, RUBBER, QUILT, FLOOR, CANVAS, PANEL, HOT, BLADE, LAMP, DECAL, STRAP, BRASS, CAN, TIP, RED, SCREEN) = range(17)
# How much of the picture a part gets for its size: what is seen from close by gets more.
FINE = {'hull': 1.0, 'cabin': 1.25, 'gun': 2.6, 'mount': 1.9, 'rotor': .5, 'tailrotor': .7, 'cockpit': 1.3}
parts = {}  # name -> list of objects


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def link(me, name='m'):
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o); return o


def mesh(verts, faces, name='m'):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in verts], [], faces); me.validate(); me.update(); return link(me, name)


def give(part, stuff, *objects, smooth=None):
    """Says which part an object belongs to and what it is made of."""
    for o in objects:
        me = o.data
        a = me.attributes.get('stuff') or me.attributes.new('stuff', 'INT', 'FACE')
        a.data.foreach_set('value', [stuff] * len(me.polygons))
        if smooth is not None: me.polygons.foreach_set('use_smooth', [smooth] * len(me.polygons))
        parts.setdefault(part, []).append(o)
    return objects[0]


def only(o):
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o


def apply(o, kind, **how):
    m = o.modifiers.new('m', kind)
    for k, v in how.items(): setattr(m, k, v)
    only(o); bpy.ops.object.modifier_apply(modifier='m'); return o


def box(w, d, h, at=(0, 0, 0), rot=(0, 0, 0), bevel=.012):
    x, y, z = w / 2, d / 2, h / 2
    o = mesh([(a, b, c) for a in (-x, x) for b in (-y, y) for c in (-z, z)], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)])
    if bevel: apply(o, 'BEVEL', width=min(bevel, x * .8, y * .8, z * .8), segments=2, limit_method='ANGLE')
    o.data.transform(Matrix.Translation(at) @ Matrix.Rotation(rot[2], 4, 'Z') @ Matrix.Rotation(rot[1], 4, 'Y') @ Matrix.Rotation(rot[0], 4, 'X'))
    return o


def rod(points, r, sides=10, cap=True):
    """A tube along a path. `r` is one radius, or one for each point."""
    pts = [Vector(p) for p in points]; rs = r if isinstance(r, (list, tuple)) else [r] * len(pts)
    verts, faces = [], []; side = None
    for i, p in enumerate(pts):
        d = ((pts[min(i + 1, len(pts) - 1)] - p).normalized() + (p - pts[max(i - 1, 0)]).normalized()).normalized()
        side = (side - d * side.dot(d)).normalized() if side else d.orthogonal().normalized()
        up = d.cross(side)
        verts += [p + (side * math.cos(a) + up * math.sin(a)) * rs[i] for a in (k * math.tau / sides for k in range(sides))]
    for i in range(len(pts) - 1): faces += [(i * sides + k, i * sides + (k + 1) % sides, (i + 1) * sides + (k + 1) % sides, (i + 1) * sides + k) for k in range(sides)]
    if cap: faces += [tuple(range(sides))[::-1], tuple(range((len(pts) - 1) * sides, len(pts) * sides))]
    return mesh(verts, faces)


def lathe(profile, at=(0, 0, 0), way=(0, 0, 1), sides=32):
    """`profile` is a list of (distance along, radius)."""
    q = Vector(way).to_track_quat('Z', 'Y').to_matrix().to_4x4(); verts, faces = [], []
    for h, r in profile: verts += [Matrix.Translation(at) @ q @ Vector((math.cos(a) * r, math.sin(a) * r, h)) for a in (k * math.tau / sides for k in range(sides))]
    for i in range(len(profile) - 1): faces += [(i * sides + k, i * sides + (k + 1) % sides, (i + 1) * sides + (k + 1) % sides, (i + 1) * sides + k) for k in range(sides)]
    o = mesh(verts, faces); b = bmesh.new(); b.from_mesh(o.data); bmesh.ops.remove_doubles(b, verts=b.verts, dist=1e-6); bmesh.ops.recalc_face_normals(b, faces=b.faces); b.to_mesh(o.data); b.free(); return o


def spline(xs, ys, x):
    """Through every point without overshooting."""
    xs, ys = np.asarray(xs, float), np.asarray(ys, float); h = np.diff(xs); d = np.diff(ys) / h; m = np.zeros(len(xs)); m[0], m[-1] = d[0], d[-1]
    for i in range(1, len(xs) - 1):
        if d[i - 1] * d[i] > 0: w1, w2 = 2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]; m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i])
    i = int(np.clip(np.searchsorted(xs, x) - 1, 0, len(h) - 1)); t = (x - xs[i]) / h[i]
    return (2 * t**3 - 3 * t**2 + 1) * ys[i] + (t**3 - 2 * t**2 + t) * h[i] * m[i] + (-2 * t**3 + 3 * t**2) * ys[i + 1] + (t**3 - t**2) * h[i] * m[i + 1]


def loft(rows, step=.12, around=56, close=True):
    """Skin over cross-sections. A row is (metres from the nose, half width, bottom, widest height, top, squareness above, below, x of its middle)."""
    rows = [r if len(r) == 8 else (*r, 0) for r in rows]; cols = list(zip(*rows)); s0, s1 = cols[0][0], cols[0][-1]
    n = max(2, round((s1 - s0) / step)); at = [s0 + (s1 - s0) * i / n for i in range(n + 1)]; verts, faces = [], []
    for s in at:
        w, zb, zm, zt, nt, nb, xm = (float(spline(cols[0], c, s)) for c in cols[1:])
        for k in range(around):
            a = k * math.tau / around; c, q = math.cos(a), math.sin(a); e = 2 / (nt if q >= 0 else nb)
            x, z = math.copysign(abs(c) ** e, c) * w, abs(q) ** e
            verts.append((xm + x, s - MAST, zm + z * (zt - zm) if q >= 0 else zm - z * (zm - zb)))
    for i in range(n): faces += [(i * around + k, (i + 1) * around + k, (i + 1) * around + (k + 1) % around, i * around + (k + 1) % around) for k in range(around)]
    if close: faces += [tuple(range(around)), tuple(range(n * around, (n + 1) * around))[::-1]]
    o = mesh(verts, faces); fix_normals(o); return o


def fix_normals(o):
    b = bmesh.new(); b.from_mesh(o.data); bmesh.ops.recalc_face_normals(b, faces=b.faces); b.to_mesh(o.data); b.free(); return o


def prism(outline, axis, a, b, round_=.06):
    """A cutter: an outline of (first, second) coordinates with rounded corners, drawn out along an axis from a to b. Along x the outline is (metres from the nose, height), along z it is (x, metres from the nose)."""
    pts = []; n = len(outline)
    for i in range(n):
        p, q, r = (Vector(outline[(i + d) % n]) for d in (-1, 0, 1)); u, v = (p - q), (r - q); cut = min(round_, u.length * .4, v.length * .4); u, v = q + u.normalized() * cut, q + v.normalized() * cut
        pts += [u * (1 - t) ** 2 + q * 2 * t * (1 - t) + v * t * t for t in (0, .25, .5, .75, 1)]
    place = (lambda p, e: (e, p[0] - MAST, p[1])) if axis == 'x' else (lambda p, e: (p[0], p[1] - MAST, e)) if axis == 'z' else (lambda p, e: (p[0], e - MAST, p[1]))
    m = len(pts); o = mesh([place(p, e) for e in (a, b) for p in pts], [tuple(range(m)), tuple(range(m, 2 * m))[::-1]] + [(k, m + k, m + (k + 1) % m, (k + 1) % m) for k in range(m)])
    return fix_normals(o)


def carve(o, cutter, how='DIFFERENCE', keep=True):
    m = o.modifiers.new('c', 'BOOLEAN'); m.object = cutter; m.operation = how; m.solver = 'EXACT'
    only(o); bpy.ops.object.modifier_apply(modifier='c')
    if not keep: bpy.data.objects.remove(cutter)
    return o


def copy(o):
    c = o.copy(); c.data = o.data.copy(); bpy.context.collection.objects.link(c); return c


# ---------------------------------------------------------------- the body

#        s     w     zb    zm    zt    nt   nb
BODY = [(.02, .10, 1.00, 1.10, 1.20, 2.0, 2.0), (.14, .36, .82, 1.10, 1.36, 2.1, 2.1), (.45, .66, .64, 1.10, 1.50, 2.3, 2.3), (.95, .92, .50, 1.12, 1.60, 2.6, 2.7), (1.35, 1.04, .45, 1.15, 1.72, 2.8, 3.2),
        (1.85, 1.12, .43, 1.20, 2.06, 3.0, 3.8), (2.3, 1.16, .42, 1.25, 2.30, 3.4, 4.4), (2.9, 1.18, .42, 1.30, 2.40, 4.2, 5.0), (6.7, 1.18, .42, 1.30, 2.40, 4.4, 5.0), (7.4, 1.10, .52, 1.36, 2.38, 3.6, 3.8),
        (8.2, .88, .78, 1.46, 2.32, 3.0, 3.0), (9.1, .60, 1.06, 1.60, 2.24, 2.6, 2.6), (10.2, .42, 1.24, 1.68, 2.16, 2.4, 2.4), (12.0, .33, 1.38, 1.72, 2.08, 2.3, 2.3), (13.9, .25, 1.50, 1.74, 2.00, 2.2, 2.2), (14.5, .16, 1.62, 1.78, 1.96, 2.1, 2.1)]
DOOR = [(3.78, .64), (3.78, 2.02), (5.95, 2.02), (5.95, .64)]
PILOT = [(1.80, 1.32), (2.12, 2.02), (2.92, 2.10), (2.92, 1.24)]
LOOKOUT = [(3.12, 1.30), (3.12, 2.02), (3.62, 2.02), (3.62, 1.30)]
SHIELD = [[(-.40, 1.52), (-.40, 2.14), (.40, 2.14), (.40, 1.52)], [(.47, 1.52), (.47, 2.14), (.94, 2.14), (1.0, 1.66)], [(-.47, 1.52), (-1.0, 1.66), (-.94, 2.14), (-.47, 2.14)]]
CHIN = [[(.20, .52), (.24, 1.08), (.72, 1.12), (.58, .62)], [(-.20, .52), (-.58, .62), (-.72, 1.12), (-.24, 1.08)]]


def body():
    skin = loft(BODY, .10)
    cuts = [prism(o, 'z', 1.45, 2.6, .05) for o in SHIELD] + [prism(o, 'z', .2, 1.05, .05) for o in CHIN]
    for m in (-1, 1): cuts += [prism(PILOT, 'x', m * .7, m * 1.5, .07), prism(LOOKOUT, 'x', m * .7, m * 1.5, .05)]
    doors = [prism(DOOR, 'x', m * .7, m * 1.5, .10) for m in (-1, 1)]
    glass = []
    for c in cuts:
        g = copy(skin); b = bmesh.new(); b.from_mesh(g.data)
        # Only the skin itself, without the flat ends, so that a pane comes out as one curved sheet.
        bmesh.ops.delete(b, geom=[f for f in b.faces if len(f.verts) > 4], context='FACES'); b.to_mesh(g.data); b.free()
        apply(g, 'SOLIDIFY', thickness=.012, offset=-1); carve(g, c, 'INTERSECT'); glass.append(g)
    b = bmesh.new(); b.from_mesh(skin.data); bmesh.ops.delete(b, geom=[f for f in b.faces if len(f.verts) > 4], context='FACES'); b.to_mesh(skin.data); b.free()
    apply(skin, 'SOLIDIFY', thickness=.055, offset=-1, use_quality_normals=True)
    for c in cuts + doors: carve(skin, c)
    give('hull', PAINT, skin); smooth_by_angle(skin, 34)
    # Inside, it is padded.
    me = skin.data; stuff = me.attributes['stuff'].data
    for f in me.polygons:
        c = f.center; s = c.y + MAST
        if 1.2 < s < 8 and Vector((c.x, 0, c.z - 1.35)).dot(Vector((f.normal.x, 0, f.normal.z))) < -.02: stuff[f.index].value = QUILT
    give('glass', PAINT, *glass, smooth=True)
    # Rubber round the panes.
    for c in cuts:
        r = copy(c); apply(r, 'SOLIDIFY', thickness=.024, offset=-1); shell = loft([(s, w + .004, zb - .004, zm, zt + .004, nt, nb) for s, w, zb, zm, zt, nt, nb in BODY], .10); hollow = loft([(s, max(.02, w - .03), zb + .03, zm, zt - .03, nt, nb) for s, w, zb, zm, zt, nt, nb in BODY], .10)
        b = bmesh.new(); b.from_mesh(r.data); bmesh.ops.delete(b, geom=[f for f in b.faces if len(f.verts) > 8], context='FACES'); b.to_mesh(r.data); b.free()
        carve(r, shell, 'INTERSECT', False); carve(r, hollow, 'DIFFERENCE', False)
        if len(r.data.polygons): give('hull', RUBBER, r, smooth=False)
    for c in cuts + doors: bpy.data.objects.remove(c)


def smooth_by_angle(o, degrees):
    only(o); bpy.ops.object.shade_smooth_by_angle(angle=math.radians(degrees), keep_sharp_edges=True)


def cowl():
    """What sits on the roof: the gearbox under its hump, an engine on either side of it, and their exhausts."""
    hump = loft([(2.75, .22, 2.30, 2.36, 2.42, 2, 2), (3.1, .46, 2.28, 2.40, 2.66, 2.6, 2), (3.8, .56, 2.28, 2.45, 2.92, 3, 2), (5.6, .58, 2.28, 2.48, 2.98, 3, 2), (7.0, .52, 2.28, 2.46, 2.86, 2.8, 2), (8.2, .34, 2.20, 2.34, 2.56, 2.3, 2), (9.0, .16, 2.10, 2.20, 2.30, 2, 2)], .14, 40)
    give('hull', PAINT, hump); smooth_by_angle(hump, 34)
    for m in (-1, 1):
        x = m * .80
        pod = loft([(4.85, .27, 2.36, 2.62, 2.88, 2.6, 2.6, x), (5.1, .33, 2.30, 2.62, 2.94, 2.8, 2.8, x), (6.6, .34, 2.28, 2.62, 2.95, 2.8, 2.8, x), (7.3, .30, 2.32, 2.62, 2.92, 2.6, 2.6, x), (7.6, .25, 2.38, 2.62, 2.88, 2.4, 2.4, x)], .12, 32)
        hole = loft([(4.80, .21, 2.42, 2.62, 2.82, 2.4, 2.4, x), (5.25, .15, 2.48, 2.62, 2.76, 2, 2, x)], .1, 24); carve(pod, hole, keep=False)
        give('hull', PAINT, pod); smooth_by_angle(pod, 40)
        spinner = lathe([(0, .012), (.05, .07), (.2, .10), (.26, .13)], (x, 4.98 - MAST, 2.62), (0, 1, 0), 16); give('hull', METAL, spinner, smooth=True)
        for k in range(12):
            a = k * math.tau / 12; give('hull', METAL, box(.10, .012, .05, (x + math.cos(a) * .12, 5.22 - MAST, 2.62 + math.sin(a) * .12), (0, -a, 0), 0))
        # The exhaust turns outward and is boxed in, so that its heat does not show.
        duct = loft([(7.45, .24, 2.40, 2.62, 2.86, 2.6, 2.6, x), (7.9, .27, 2.36, 2.60, 2.86, 3.5, 3.5, x + m * .06), (8.55, .24, 2.34, 2.56, 2.80, 4, 4, x + m * .22)], .1, 32)
        mouth = loft([(8.0, .19, 2.42, 2.59, 2.78, 3, 3, x + m * .10), (8.7, .20, 2.38, 2.56, 2.76, 4, 4, x + m * .24)], .1, 24); carve(duct, mouth, keep=False); give('hull', HOT, duct); smooth_by_angle(duct, 40)
        for k in range(4): give('hull', HOT, box(.40, .10, .012, (x + m * .2, 8.45 - MAST, 2.44 + k * .08), (.25, 0, m * -.3), 0))
        # Struts between the engine and the roof, a grille and latches.
        for s in (5.4, 6.3, 7.0): give('hull', PAINT, box(.26, .10, .16, (m * .60, s - MAST, 2.40)))
        for k in range(7): give('hull', METAL, box(.012, .30, .018, (m * 1.142, 5.9 - MAST, 2.50 + k * .036), (0, m * .1, 0), 0))
    # Oil cooler vents at the back of the hump.
    for k in range(6): give('hull', METAL, box(.5 - k * .03, .022, .05, (0, 7.75 + k * .1 - MAST, 2.70 - k * .055), (.6, 0, 0), .004))


def fin(rows, thick=.13, part='hull', stuff=PAINT):
    """A tapering wing. A row is (leading edge as a point, chord toward the tail, thickness as a share of it)."""
    prof = [(1, 0), (.86, .018), (.62, .046), (.36, .062), (.16, .054), (.05, .034), (0, 0), (.05, -.034), (.16, -.054), (.36, -.062), (.62, -.046), (.86, -.018)]; n = len(prof); verts, faces = [], []
    way = (Vector(rows[-1][0]) - Vector(rows[0][0])).normalized(); out = way.cross(Vector((0, 1, 0))).normalized()
    for lead, chord, k in rows: verts += [Vector(lead) + Vector((0, chord * a, 0)) + out * (chord * b * k / .062 * thick / 2) for a, b in prof]
    for i in range(len(rows) - 1): faces += [(i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k) for k in range(n)]
    faces += [tuple(range(n)), tuple(range((len(rows) - 1) * n, len(rows) * n))]
    o = fix_normals(mesh(verts, faces)); give(part, stuff, o); smooth_by_angle(o, 30); return o


def tail():
    Y = lambda s: s - MAST
    fin([((0, Y(12.9), 1.86), 1.75, .12), ((0, Y(13.75), 2.6), 1.12, .15), ((0, Y(14.55), 3.62), .80, .17), ((0, Y(14.68), 3.80), .62, .14)], 1.7)
    for m in (-1, 1): fin([((0, Y(13.75), 1.60), 1.10, .1), ((m * 1.1, Y(13.80), 1.60), 1.02, .1), ((m * 2.12, Y(13.88), 1.60), .90, .1), ((m * 2.20, Y(13.98), 1.60), .72, .07)], 1.5)
    # The shaft along the top of the boom, under covers, and the gearbox of the tail rotor.
    for i in range(6): give('hull', PAINT, box(.20, .80, .11, (0, Y(9.35 + i * .84), 2.24 - i * .030), (-.035, 0, 0), .03))
    pod = lathe([(-.30, .05), (-.26, .13), (-.05, .17), (.18, .16), (.26, .10)], (.02, Y(14.98), 3.50), (-1, 0, 0), 20); give('hull', PAINT, pod, smooth=True)
    give('hull', METAL, rod([(-.2, Y(14.98), 3.5), (-.44, Y(14.98), 3.5)], .045, 12))
    # Wheel, skid and strut.
    give('hull', METAL, rod([(0, Y(12.9), 1.45), (0, Y(13.25), .62)], .055, 10), rod([(0, Y(12.35), 1.42), (0, Y(13.2), .60)], .035, 8), rod([(0, Y(13.24), .64), (0, Y(13.42), .24)], .045, 8))
    wheel((0, Y(13.42), .23), .23, .15)


def wheel(at, r, wide):
    x, y, z = at
    give('hull', RUBBER, lathe([(-wide * .5, r * .55), (-wide * .52, r * .80), (-wide * .40, r * .94), (-wide * .2, r), (wide * .2, r), (wide * .40, r * .94), (wide * .52, r * .80), (wide * .5, r * .55)], at, (1, 0, 0), 32), smooth=True)
    give('hull', PAINT, lathe([(-wide * .42, .0), (-wide * .42, r * .20), (-wide * .30, r * .30), (-wide * .36, r * .5), (-wide * .5, r * .57), (wide * .5, r * .57), (wide * .36, r * .5), (wide * .30, r * .30), (wide * .42, r * .20), (wide * .42, 0)], at, (1, 0, 0), 24))
    for k in range(6):
        a = k * math.tau / 6
        for m in (-1, 1): give('hull', METAL, lathe([(0, .013), (.018, .013), (.02, 0)], (x + m * wide * .32, y + math.cos(a) * r * .38, z + math.sin(a) * r * .38), (m, 0, 0), 6))


def gear():
    Y = lambda s: s - MAST
    for m in (-1, 1):
        hub = (m * 1.42, Y(3.45), .34)
        wheel(hub, .34, .24)
        give('hull', METAL, rod([(m * 1.10, Y(2.55), .98), (m * 1.26, Y(3.0), .62), (m * 1.27, Y(3.45), .34)], [.07, .06, .06], 12), rod([(m * 1.20, Y(3.45), .34), (m * 1.48, Y(3.45), .34)], .045, 10))
        give('hull', METAL, rod([(m * 1.14, Y(3.40), 1.62), (m * 1.25, Y(3.44), .98)], .062, 12), rod([(m * 1.24, Y(3.43), 1.02), (m * 1.27, Y(3.45), .40)], .038, 12))
        give('hull', PAINT, box(.16, .30, .22, (m * 1.13, Y(3.40), 1.62), bevel=.05), box(.14, .34, .20, (m * 1.09, Y(2.55), .98), bevel=.05))
        give('hull', RUBBER, rod([(m * 1.2, Y(3.36), 1.55), (m * 1.33, Y(3.30), 1.1), (m * 1.31, Y(3.36), .62), (m * 1.30, Y(3.42), .42)], .009, 6))
        # A step below the pilot's door, and one below the cabin.
        give('hull', PAINT, box(.10, .34, .03, (m * 1.17, Y(2.1), .66)))


def doors():
    """Slid back along the outside, on their rails."""
    Y = lambda s: s - MAST
    for m in (-1, 1):
        shell = loft([(s, w + .075, zb - .03, zm, zt + .03, nt, nb) for s, w, zb, zm, zt, nt, nb in BODY if s < 9], .12, 56); b = bmesh.new(); b.from_mesh(shell.data); bmesh.ops.delete(b, geom=[f for f in b.faces if len(f.verts) > 4], context='FACES'); b.to_mesh(shell.data); b.free()
        apply(shell, 'SOLIDIFY', thickness=.045, offset=-1); pane = [(6.05, .62), (6.05, 2.05), (7.45, 2.05), (7.45, .62)]
        c = prism(pane, 'x', m * .8, m * 1.6, .10); carve(shell, c, 'INTERSECT', False)
        for x0 in (6.18, 6.80):
            c = prism([(x0, 1.28), (x0, 1.92), (x0 + .52, 1.92), (x0 + .52, 1.28)], 'x', m * .8, m * 1.6, .07); carve(shell, c, keep=False)
            give('hull', RUBBER, rod([(m * (1.235 - .02 * abs(z - 1.5)), Y(s), z) for s, z in [(x0, 1.28), (x0, 1.92), (x0 + .52, 1.92), (x0 + .52, 1.28), (x0, 1.28)]], .011, 6))
        give('hull', PAINT, shell); smooth_by_angle(shell, 34)
        for z in (.66, 2.13): give('hull', METAL, rod([(m * (1.21 if z < 1 else 1.13), Y(3.8), z), (m * (1.21 if z < 1 else 1.13), Y(7.3), z)], .016, 6))
        give('hull', METAL, box(.03, .17, .035, (m * 1.29, Y(6.15), 1.18)))


def outfit():
    """Aerials, lights, wire cutters, a hoist, handles: what makes it look used."""
    Y = lambda s: s - MAST
    give('hull', PAINT, fin([((0, Y(9.9), 2.18), .32, .06), ((0, Y(10.08), 2.52), .18, .05)], 1.4)); parts['hull'].pop()
    give('hull', METAL, rod([(0, Y(2.55), 2.36), (0, Y(2.30), 2.86)], [.03, .012], 8), rod([(0, Y(.72), .58), (0, Y(.40), .18)], [.03, .012], 8))
    for m in (-1, 1):
        give('hull', METAL, rod([(m * .92, Y(2.62), 2.34), (m * .98, Y(2.50), 2.46), (m * .98, Y(2.12), 2.48)], [.02, .016, .010], 8))
        give('hull', METAL, rod([(m * 1.10, Y(8.7), 1.0), (m * .78, Y(10.6), 1.16), (m * .5, Y(12.6), 1.44)], .010, 6))
        give('hull', LAMP, lathe([(0, .035), (.03, .03), (.045, 0)], (m * 1.18, Y(2.96), 2.24), (m, 0, .3), 12))
        # Wipers, and grips beside the door.
        give('hull', RUBBER, rod([(m * .24, Y(1.50), 1.80), (m * .60, Y(1.72), 1.985)], .009, 6))
        for s in (3.70, 6.02): give('hull', STRAP, rod([(m * 1.13, Y(s), 1.05), (m * 1.21, Y(s), 1.10), (m * 1.21, Y(s), 1.45), (m * 1.13, Y(s), 1.50)], .012, 8))
    # The searchlight under the nose, in a ring.
    give('hull', METAL, lathe([(-.10, .05), (-.08, .12), (.05, .135), (.07, .125)], (0, Y(1.75), .30), (0, -1, -.25), 24)); give('hull', LAMP, lathe([(0, .118), (.012, .08), (.02, 0)], (0, Y(1.75) - .05, .29), (0, -1, -.25), 24))
    give('hull', METAL, rod([(0, Y(1.80), .30), (0, Y(1.80), .48)], .04, 10))
    # The sight ball on the nose.
    give('hull', PAINT, lathe([(-.17, 0), (-.15, .09), (-.05, .16), (.06, .165), (.15, .09), (.17, 0)], (0, Y(.38), .60), (0, 0, 1), 24), smooth=True); give('hull', LAMP, lathe([(0, .055), (.01, 0)], (.045, Y(.225), .60), (.15, -1, 0), 14))
    # Hoist over the right door.
    give('hull', PAINT, rod([(-.98, Y(4.2), 2.40), (-1.30, Y(4.3), 2.44)], .07, 12), lathe([(-.22, .05), (-.2, .10), (.2, .10), (.22, .05)], (-1.36, Y(4.3), 2.42), (0, 1, 0), 18))
    for s in (6.9, 11.4): give('hull', PAINT, fin([((.0, Y(s), .46 if s < 9 else 1.36), .26, .06), ((.0, Y(s + .1), .22 if s < 9 else 1.08), .16, .05)], 1.3)); parts['hull'].pop()
    for s, z in ((7.6, 2.62), (12.6, 2.14)): give('hull', LAMP, lathe([(0, .05), (.05, .045), (.075, 0)], (0, Y(s) + .8 * (s < 9), z - .02), (0, 0, 1), 14))


# ---------------------------------------------------------------- inside

def seat(x, s, armour):
    Y = lambda v: v - MAST
    give('cockpit', CANVAS, box(.48, .46, .11, (x, Y(s), 1.02), (.06, 0, 0), .045), box(.46, .11, .74, (x, Y(s + .27), 1.40), (-.14, 0, 0), .045), box(.25, .09, .20, (x, Y(s + .36), 1.86), (-.14, 0, 0), .04))
    give('cockpit', METAL, *[rod([(x + a, Y(s - .16), .62), (x + a, Y(s + .28), 1.75)], .016, 6) for a in (-.22, .22)])
    if armour: give('cockpit', PAINT, *[box(.035, .50, .52, (x + a, Y(s + .14), 1.28), (-.08, 0, 0), .015) for a in (-.29, .29)])
    for a in (-.10, .10): give('cockpit', STRAP, box(.045, .012, .60, (x + a, Y(s + .20), 1.42), (-.14, 0, 0), .002))


def cockpit():
    Y = lambda s: s - MAST
    give('cockpit', PANEL, box(1.72, .10, .52, (0, Y(1.52), 1.28), (-.30, 0, 0), .03), box(.42, 1.0, .10, (0, Y(2.12), .92), (-.05, 0, 0), .02), box(.42, .70, .09, (0, Y(2.45), 2.22), (0, 0, 0), .02))
    give('cockpit', RUBBER, box(1.84, .30, .035, (0, Y(1.44), 1.565), (.12, 0, 0), .015))
    # Four screens, small dials between them, and rows of switches overhead.
    f = Matrix.Translation((0, Y(1.52), 1.28)) @ Matrix.Rotation(-.30, 4, 'X')
    def on(o): o.data.transform(f); return o
    for x in (-.66, -.38, .38, .66): give('cockpit', SCREEN, on(box(.235, .012, .20, (x, .055, .06), bevel=.004)))
    for x in (-.12, .0, .12):
        for z in (-.02, .10): give('cockpit', SCREEN, on(lathe([(0, .044), (.006, .042), (.008, 0)], (x, .052, z), (0, 1, 0), 18)))
    for x in np.linspace(-.76, .76, 20): give('cockpit', METAL, on(box(.012, .022, .02, (x, .058, -.13 - .05 * (int(x * 50) % 2)), bevel=0)))
    for i in range(6):
        for j in range(5): give('cockpit', METAL if (i + j) % 4 else RED, box(.014, .014, .03, (-.16 + i * .064, Y(2.20 + j * .11), 2.165), (.3, 0, 0), 0))
    for i in range(5):
        for j in range(3): give('cockpit', METAL, box(.05, .03, .014, (-.13 + j * .13, Y(1.78 + i * .14), .985 - i * .007), bevel=.003))
    for x in (-.52, .52):
        seat(x, 2.32, True)
        give('cockpit', METAL, rod([(x, Y(1.90), .66), (x, Y(1.92), 1.05), (x, Y(2.0), 1.22)], .016, 8), rod([(x + .30, Y(2.45), .72), (x + .30, Y(2.05), 1.02)], .015, 8)); give('cockpit', RUBBER, rod([(x, Y(1.99), 1.20), (x, Y(2.02), 1.34)], .024, 10))
        for a in (-.10, .10): give('cockpit', METAL, box(.12, .03, .10, (x + a, Y(1.46), .78), (.5, 0, 0), .008))


def cabin():
    Y = lambda s: s - MAST
    give('cabin', FLOOR, box(2.02, 4.75, .05, (0, Y(4.80), .60), bevel=.01), box(1.36, 1.2, .05, (0, Y(1.9), .60), bevel=.01))
    # The wall behind the cabin with its hatch, and the frame behind the pilots.
    give('cabin', QUILT, box(2.10, .05, 1.42, (0, Y(7.15), 1.33), bevel=.01)); give('cabin', PAINT, box(.62, .04, .92, (0, Y(7.11), 1.24), bevel=.05))
    for m in (-1, 1): give('cabin', PAINT, box(.10, .10, 1.44, (m * .98, Y(3.02), 1.34), bevel=.02), box(.09, .09, 1.44, (m * 1.03, Y(3.70), 1.34), bevel=.02), box(.09, .09, 1.44, (m * 1.03, Y(6.03), 1.34), bevel=.02))
    # Frames overhead, pipes and cables along them.
    for s in (3.05, 3.75, 4.6, 5.4, 6.1): give('cabin', PAINT, box(2.0, .08, .09, (0, Y(s), 2.24), bevel=.02))
    for x, r, st in ((-.62, .022, METAL), (-.54, .014, STRAP), (.50, .028, METAL), (.60, .016, RUBBER), (.66, .012, RED), (.06, .035, PAINT)): give('cabin', st, rod([(x, Y(3.0), 2.17), (x + .01, Y(4.3), 2.155), (x - .01, Y(5.6), 2.17), (x, Y(7.1), 2.16)], r, 8))
    # Troop seats: a row across the back, and one looking out behind the gunner. Canvas over frames, held to the roof by straps.
    def bench(x, s, way):
        c, q = math.cos(way), math.sin(way); T = Matrix.Translation((x, Y(s), 0)) @ Matrix.Rotation(way, 4, 'Z')
        def on(*os):
            for o in os: o.data.transform(T)
            return os
        give('cabin', CANVAS, *on(box(.46, .42, .035, (0, 0, 1.02), (.05, 0, 0), .015), box(.46, .03, .60, (0, .21, 1.40), (-.05, 0, 0), .012)))
        give('cabin', METAL, *on(*[rod([(a, -.21, .63), (a, -.21, 1.02), (a, .21, 1.0), (a, .245, 1.74)], .013, 7) for a in (-.24, .24)], rod([(-.24, -.21, 1.02), (.24, -.21, 1.02)], .013, 7), rod([(-.24, .245, 1.74), (.24, .245, 1.74)], .013, 7)))
        give('cabin', STRAP, *on(*[box(.032, .004, .46, (a, .25, 1.96), bevel=0) for a in (-.2, .2)], *[box(.042, .008, .52, (a, .185, 1.44), (-.05, 0, .1 * a), .002) for a in (-.1, .1)], box(.44, .042, .008, (0, .02, 1.05), bevel=.002)))
    for x in (-.72, -.24, .24, .72): bench(x, 6.78, 0)
    for x in (-.24, .24): bench(x, 3.42, math.pi)
    # Ammunition boxes, a medical bag, a litter pole, a fire bottle.
    give('cabin', CAN, box(.30, .17, .24, (.62, Y(4.55), .75), bevel=.01), box(.30, .17, .24, (.62, Y(4.76), .75), bevel=.01), box(.30, .17, .24, (.60, Y(4.65), .99), (0, 0, .2), .01)); give('cabin', CANVAS, box(.40, .28, .24, (-.70, Y(4.0), .75), (0, 0, .3), .07))
    give('cabin', RED, lathe([(0, .07), (.34, .07), (.40, .03)], (-.92, Y(6.2), .66), (0, 0, 1), 16)); give('cabin', METAL, rod([(-.92, Y(6.2), 1.06), (-.92, Y(6.2), 1.12), (-.86, Y(6.16), 1.12)], .012, 6))
    for y in np.arange(3.9, 6.8, .58):
        for x in (-.8, -.3, .3, .8): give('cabin', METAL, lathe([(0, .036), (.007, .036), (.007, .026), (0, .024)], (x, Y(y), .625), (0, 0, 1), 12))
    # Grab straps from the roof beside the door.
    for m in (-1, 1):
        for s in (4.7, 5.3, 5.8): give('cabin', STRAP, box(.03, .005, .26, (m * .86, Y(s), 2.05), (.05, 0, 0), 0), rod([(m * .86 + math.cos(a) * .05, Y(s), 1.89 + math.sin(a) * .06) for a in np.linspace(0, math.tau, 11)], .007, 5, False))
    give('cabin', LAMP, box(.16, .10, .03, (0, Y(5.0), 2.19), bevel=.01), box(.10, .10, .03, (0, Y(3.3), 2.19), bevel=.01))


# ---------------------------------------------------------------- the gun in the left door

PIVOT = Vector((1.16, 4.22 - MAST, 1.42))


def gun():
    """A fifty calibre machine gun. It is made round its pivot, pointing to -y."""
    Y = lambda s: s - MAST
    give('mount', METAL, rod([(.86, Y(4.22), .62), (.86, Y(4.22), 1.12), (1.0, Y(4.22), 1.24), tuple(PIVOT - Vector((0, 0, .16)))], [.045, .04, .038, .034], 12), rod([(.72, Y(4.52), .63), (.86, Y(4.24), 1.02)], .02, 8), rod([(.72, Y(3.94), .63), (.86, Y(4.20), 1.02)], .02, 8))
    give('mount', METAL, lathe([(-.05, .055), (.03, .055), (.04, .04)], tuple(PIVOT - Vector((0, 0, .16))), (0, 0, 1), 18), box(.26, .20, .02, (.86, Y(4.22), .635), bevel=.005))
    G = lambda *o: give('gun', METAL, *o)
    for m in (-1, 1): G(box(.014, .13, .20, (m * .072, .0, -.05), bevel=.004))
    G(box(.16, .13, .02, (0, 0, -.145), bevel=.004), rod([(-.09, 0, .0), (.09, 0, .0)], .016, 10))
    G(box(.118, .70, .148, (0, .14, .025), bevel=.012), box(.126, .30, .05, (0, .02, .122), bevel=.014), box(.10, .34, .034, (0, .33, .112), bevel=.01), box(.02, .05, .035, (0, .38, .145), bevel=.004))
    # The barrel in its jacket full of holes, and the flash hider.
    G(lathe([(-.21, .046), (-.24, .05), (-.62, .043), (-.63, .032)], (0, 0, .02), (0, 1, 0), 24), rod([(0, -.2, .02), (0, -1.28, .02)], [.023, .0185], 16), lathe([(1.26, .0185), (1.28, .027), (1.44, .034), (1.44, .022), (1.30, .014)], (0, 0, .02), (0, -1, 0), 16))
    for i in range(6):
        for k in range(8):
            a = k * math.tau / 8 + i * .39; give('gun', RUBBER, lathe([(0, .0115), (.0016, .0115), (.0018, 0)], (math.cos(a) * (.0482 - i * .001), -.28 - i * .058, .02 + math.sin(a) * (.0482 - i * .001)), (math.cos(a), 0, math.sin(a)), 8))
    G(rod([(0, -.60, .055), (0, -.60, .105)], .006, 6), rod([(.0, -.60, .105), (0, -.585, .105)], .012, 8))
    # Two upright grips at the back, with the trigger between them, and a charging handle.
    for m in (-1, 1):
        G(rod([(m * .02, .49, .06), (m * .07, .53, .075), (m * .078, .56, .07)], .011, 8), rod([(m * .02, .49, -.03), (m * .07, .53, -.05), (m * .078, .56, -.05)], .011, 8)); give('gun', RUBBER, rod([(m * .078, .56, .08), (m * .078, .565, .01), (m * .078, .56, -.06)], [.018, .020, .018], 12))
    G(box(.05, .02, .05, (0, .50, .02), bevel=.004), rod([(-.06, .12, .045), (-.11, .12, .045), (-.115, .12, .02)], .010, 8))
    # The box beside it, and the belt that climbs out of it.
    give('gun', CAN, box(.17, .36, .25, (-.215, .06, -.055), bevel=.012)); G(box(.05, .22, .02, (-.12, .04, .05), (0, .4, 0), .004))
    for i in range(11):
        t = i / 10; a = Vector((-.215, .04, .05)).lerp(Vector((-.05, .04, .085)), t); a.z += math.sin(t * math.pi) * .075
        turn = math.atan2(.035 + math.cos(t * math.pi) * .23, .165)
        o = lathe([(-.055, .0125), (.035, .0125), (.045, .008), (.075, .0075), (.105, .001)], (0, 0, 0), (0, -1, 0), 8); o.data.transform(Matrix.Translation(a)); give('gun', BRASS, o, smooth=True); give('gun', METAL, box(.030, .022, .028, tuple(a), (0, -turn, 0), .004))


# ---------------------------------------------------------------- what turns

def blade(length, chord, root, part, tip=.35, thick=.06, sweep=.3, twist=.14, tilt=0.0):
    prof = [(.75, 0), (.55, .02), (.25, .045), (0, .055), (-.17, .045), (-.25, 0), (-.17, -.03), (0, -.038), (.25, -.03), (.55, -.014)]; n = len(prof); verts, faces, xs = [], [], [root, root + .25, root + .7] + [root + (length - root) * t for t in (.25, .4, .55, .7, .85)] + [length - tip, length - tip * .5, length]
    for x in xs:
        k = 1 if x > root + .3 else .55; back = max(0, x - (length - tip)) * sweep; c = chord * k * (1 - .35 * max(0, (x - length + tip) / tip) ** 2); a = twist * (1 - x / length) + tilt; z = .00045 * x * x * (length / 8)
        for u, v in prof: y, w = u * c - .25 * c + back, v * chord * thick / .055 * (1 if k == 1 else 1.6); verts.append((x, y * math.cos(a) - w * math.sin(a), y * math.sin(a) + w * math.cos(a) + z))
    for i in range(len(xs) - 1): faces += [(i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k) for k in range(n)]
    faces += [tuple(range(n)), tuple(range((len(xs) - 1) * n, len(xs) * n))]; o = fix_normals(mesh(verts, faces)); give(part, BLADE, o); smooth_by_angle(o, 40)
    st = o.data.attributes['stuff'].data
    for f in o.data.polygons:
        if f.center.x > length - tip * .8: st[f.index].value = TIP
    return o


HUB = 3.62


def rotor():
    """Both rotors are made round their own middles. The big one turns about z, the small one about x."""
    R = lambda *o: give('rotor', METAL, *o)
    give('hull', METAL, rod([(0, 0, 2.90), (0, 0, HUB - .12)], [.12, .09], 20), lathe([(2.90, .30), (2.98, .27), (3.02, .14)], (0, 0, 0), (0, 0, 1), 28), lathe([(3.16, .11), (3.17, .26), (3.23, .26), (3.24, .11)], (0, 0, 0), (0, 0, 1), 28))
    R(lathe([(-.14, .10), (-.10, .20), (.06, .22), (.10, .14), (.17, .12), (.20, 0)], (0, 0, 0), (0, 0, 1), 28))
    for k in range(4):
        q = Matrix.Rotation(k * math.pi / 2, 4, 'Z'); made = [box(.72, .22, .13, (.42, 0, .0), bevel=.03), rod([(.6, 0, 0), (.98, 0, .0)], [.085, .06], 12), box(.26, .16, .05, (1.02, 0, .0), bevel=.012), rod([(.36, .20, .02), (.86, .20, .0)], .035, 10), rod([(.62, -.20, -.05), (.42, -.24, -.40)], .016, 8)]
        for o in made: o.data.transform(q)
        R(*made); b = blade(8.18, .53, .95, 'rotor'); b.data.transform(q)
    for k in range(4):
        q = Matrix.Rotation(k * math.pi / 2, 4, 'X') @ Matrix.Rotation(-math.pi / 2, 4, 'Y'); b = blade(1.68, .24, .16, 'tailrotor', tip=.12, sweep=0, twist=.12, tilt=.10); b.data.transform(q); arm = rod([(0, 0, .0), (0, 0, .34)], .04, 8); arm.data.transform(Matrix.Rotation(k * math.pi / 2, 4, 'X')); give('tailrotor', METAL, arm)
    give('tailrotor', METAL, lathe([(-.06, .10), (.05, .10), (.08, .05)], (0, 0, 0), (-1, 0, 0), 18))


def words(text, size, at, way, mirror=False):
    """Stencilled on, in black that hardly shows. Laid on the skin with a shrinkwrap."""
    c = bpy.data.curves.new('t', 'FONT'); c.body, c.size, c.align_x, c.align_y, c.space_character = text, size, 'CENTER', 'CENTER', 1.12; o = link(c); only(o); bpy.ops.object.convert(target='MESH'); o = bpy.context.active_object
    # Letters are read from outside: along the tail on the left side the text runs from nose to tail.
    m = way; o.data.transform(Matrix.Translation(at) @ Matrix(((0, 0, m, 0), (m, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1))))
    apply(o, 'REMESH', mode='SHARP', octree_depth=7) if False else None
    s = o.modifiers.new('s', 'SHRINKWRAP'); s.target = SKIN; s.wrap_method = 'PROJECT'; s.use_project_x = True; s.use_positive_direction = s.use_negative_direction = True; s.offset = .003; only(o); bpy.ops.object.modifier_apply(modifier='s')
    give('hull', DECAL, o, smooth=False)


SKIN = None


# ---------------------------------------------------------------- pictures

def join(objects, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects:
        if not o.data.attributes.get('stuff'): raise RuntimeError(name)
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]; bpy.ops.object.join(); o = bpy.context.active_object; o.name = o.data.name = name; return o


def unwrap(whole):
    """One sheet for everything but the glass. Every face knows its part by a number."""
    only(whole); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=0, area_weight=.2, scale_to_bounds=False)
    bpy.ops.uv.average_islands_scale(); bpy.ops.object.mode_set(mode='OBJECT')
    me = whole.data; n = len(me.loops); uv = np.empty(n * 2, np.float32); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
    which = np.empty(len(me.polygons), np.int32); me.attributes['part'].data.foreach_get('value', which); count = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('loop_total', count)
    uv *= np.repeat(np.array([FINE[p] for p in ORDER])[which], count)[:, None]; me.uv_layers[0].data.foreach_set('uv', uv.ravel())
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(rotate=True, margin_method='FRACTION', margin=.0009, shape_method='AABB'); bpy.ops.object.mode_set(mode='OBJECT')


def bake(whole):
    """Where on the machine each dot of the sheet is, which way it faces, what it is made of, and how shut in it is."""
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'GPU'; sc.cycles.samples = 1
    prefs = bpy.context.preferences.addons['cycles'].preferences
    for kind in ('OPTIX', 'CUDA'):
        try: prefs.compute_device_type = kind; prefs.get_devices(); break
        except Exception: pass
    for d in prefs.devices: d.use = True
    mat = bpy.data.materials.new('bake'); mat.use_nodes = True; t = mat.node_tree; t.nodes.clear(); whole.data.materials.clear(); whole.data.materials.append(mat); whole.data.polygons.foreach_set('material_index', [0] * len(whole.data.polygons))
    out, emit, geo, tex = (t.nodes.new(k) for k in ('ShaderNodeOutputMaterial', 'ShaderNodeEmission', 'ShaderNodeNewGeometry', 'ShaderNodeTexImage')); stuff, part, both = t.nodes.new('ShaderNodeAttribute'), t.nodes.new('ShaderNodeAttribute'), t.nodes.new('ShaderNodeCombineXYZ')
    stuff.attribute_name, part.attribute_name = 'stuff', 'part'; t.links.new(stuff.outputs['Fac'], both.inputs[0]); t.links.new(part.outputs['Fac'], both.inputs[1]); both.inputs[2].default_value = 1; t.links.new(emit.outputs[0], out.inputs[0])
    sc.render.bake.margin = 0; got = {}
    def take(name, socket, kind='EMIT', samples=1):
        img = bpy.data.images.new(name, SIZE, SIZE, alpha=False, float_buffer=True); img.colorspace_settings.name = 'Non-Color'; tex.image = img; t.nodes.active = tex; sc.cycles.samples = samples
        if socket: t.links.new(socket, emit.inputs[0])
        only(whole); bpy.ops.object.bake(type=kind); px = np.empty(SIZE * SIZE * 4, np.float32); img.pixels.foreach_get(px); got[name] = px.reshape(SIZE, SIZE, 4)[..., :3].copy(); bpy.data.images.remove(img)
    take('at', geo.outputs['Position']); take('way', geo.outputs['Normal']); take('what', both.outputs[0])
    sc.world = bpy.data.worlds.new('w'); sc.world.light_settings.distance = 1.1; take('shut', None, 'AO', 8 if QUICK else 48)
    return got


def fract(x): return x - np.floor(x)
def ramp(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def lumps(p, seed=0):
    i = np.floor(p); f = (p - i).astype(np.float32); f = f * f * (3 - 2 * f); i = i.astype(np.int64); out = np.zeros(len(p), np.float32)
    for c in range(8):
        o = (c & 1, c >> 1 & 1, c >> 2); h = (i[:, 0] + o[0]) * 73856093 ^ (i[:, 1] + o[1]) * 19349663 ^ (i[:, 2] + o[2]) * 83492791 ^ seed * 2654435; h = (h * 1103515245 + 12345) & 0x7fffffff; h = (h ^ h >> 13) * 1274126177 & 0x7fffffff
        out += (h / 0x7fffffff).astype(np.float32) * np.prod([f[:, k] if o[k] else 1 - f[:, k] for k in range(3)], 0)
    return out


def cloud(p, seed=0): return lumps(p, seed) * .54 + lumps(p * 2.1, seed + 1) * .29 + lumps(p * 4.4, seed + 2) * .17


# Where plates meet, in metres from the nose, and up from the ground.
RIBS = np.array([.62, 1.22, 1.72, 2.36, 3.06, 3.72, 6.02, 6.62, 7.5, 8.35, 9.2, 10.05, 10.9, 11.75, 12.6, 13.4, 14.1])
LINES = np.array([.72, 1.16, 1.98, 2.52, 2.78, 3.1])


def paint(got):
    on = got['what'][..., 2] > .5; p, n = got['at'][on], got['way'][on]; what = np.rint(got['what'][on][:, 0]).astype(int); shut = got['shut'][on][:, 0]
    m = len(p); c, h, r, metal, glow = np.zeros((m, 3), np.float32), np.full(m, .5, np.float32), np.full(m, .7, np.float32), np.zeros(m, np.float32), np.zeros(m, np.float32)
    big, mid, tiny = cloud(p * 1.7, 1), cloud(p * 9, 2), cloud(p * 60, 3); drip = cloud(p * np.array((22, 22, 1.3), np.float32), 4); s = p[:, 1] + MAST; side = np.abs(n[:, 0]) > .55; top = n[:, 2] > .55

    def fill(k, colour, rough, how=None, met=0.):
        a = what == k
        if not a.any(): return a
        c[a] = np.array(colour, np.float32) * (.72 + .56 * mid[a])[:, None]; r[a] = rough + (tiny[a] - .5) * .2; metal[a] = met
        return a

    a = fill(PAINT, (.105, .118, .078), .62)
    # Sun and wind have bleached what faces up, dust lies low, and hands have worn the edges of the doors.
    q = lambda v: v[a]; bleach = ramp(.35, .75, q(big)) * (.35 + .5 * q(top)); c[a] = c[a] * (1 - bleach[:, None]) + np.array((.175, .185, .135)) * bleach[:, None]
    ribs = np.abs(q(s)[:, None] - RIBS).min(1); lines = np.abs(q(p)[:, 2][:, None] - LINES).min(1); gap = np.where(q(side) | (q(s) > 8.4), np.minimum(ribs, lines), ribs)
    seam = ramp(.0075, .0035, gap); c[a] *= (1 - .62 * seam)[:, None]; h[a] -= .30 * seam
    def rivets(across, along, pitch=.055):
        d = np.hypot(np.abs(across - .026), (fract(along / pitch) - .5) * pitch); return ramp(.0075, .0045, d), ramp(.013, .0075, d)
    around = np.where(q(side), q(p)[:, 2], q(p)[:, 0]); r1, e1 = rivets(ribs, around); r2, e2 = rivets(lines, q(s)); r2, e2 = r2 * q(side), e2 * q(side); dot, edge = np.maximum(r1, r2), np.maximum(e1, e2)
    h[a] += .22 * dot; c[a] *= (1 - .30 * (edge - dot))[:, None]; bare = dot * ramp(.5, .66, q(mid)); c[a] = c[a] * (1 - bare[:, None] * .7) + np.array((.34, .34, .32)) * bare[:, None] * .7
    # Water and oil run down from the seams.
    run = ramp(.55, .74, q(drip)) * q(side) * ramp(.2, .9, q(mid) + .25); c[a] *= (1 - .50 * run)[:, None]; r[a] -= .12 * run
    oil = ramp(3.0, 2.2, q(p)[:, 2]) * ramp(.50, .72, cloud(q(p) * np.array((9, 2, 1.1), np.float32), 8)) * ramp(5.0, 5.6, q(s)) * ramp(9.6, 7.0, q(s)) * q(side); c[a] = c[a] * (1 - .62 * oil[:, None]); r[a] -= .30 * oil
    soot = ramp(8.1, 8.8, q(s)) * ramp(14.4, 9.5, q(s)) * ramp(1.35, 2.05, q(p)[:, 2]) * (.45 + .8 * q(big)); c[a] *= (1 - .75 * np.clip(soot, 0, 1))[:, None]; r[a] += .15 * soot
    dust = ramp(1.05, .45, q(p)[:, 2] + (q(mid) - .5) * .6) * .55; c[a] = c[a] * (1 - dust[:, None]) + np.array((.20, .165, .115)) * dust[:, None]; r[a] += dust * .2
    scuff = ramp(.68, .74, cloud(q(p) * np.array((6, 30, 30), np.float32), 9)) * ramp(.45, .12, np.maximum(np.abs(q(s) - 4.9) - 1.1, 0)) * ramp(1.2, .62, q(p)[:, 2]); c[a] = c[a] * (1 - .8 * scuff[:, None]) + np.array((.36, .36, .34)) * .8 * scuff[:, None]; metal[a] = .6 * np.maximum(scuff, bare)
    # Walkways on top, rough as sandpaper.
    walk = (np.abs(q(p)[:, 0]) < .95) & (np.abs(q(p)[:, 0]) > .58) & q(top) & (q(p)[:, 2] < 2.5) & (q(s) > 2.9) & (q(s) < 7.2); c[a] = np.where(walk[:, None], (.045 + .03 * q(tiny))[:, None], c[a]); r[a] = np.where(walk, .95, r[a])

    a = fill(METAL, (.075, .076, .078), .40, met=.75); worn = ramp(.65, .76, tiny[a] * .5 + mid[a] * .5); c[a] = c[a] * (1 - worn[:, None]) + .30 * worn[:, None]; grease = ramp(.55, .7, big[a]); c[a] *= (1 - .4 * grease)[:, None]
    a = fill(RUBBER, (.028, .028, .029), .78); dust = ramp(.42, .7, mid[a]) * .5 * (p[a][:, 2] < .7); c[a] = c[a] * (1 - dust[:, None]) + np.array((.13, .11, .08)) * dust[:, None]
    a = what == QUILT  # sewn in diamonds
    if a.any():
        u, v = np.where(np.abs(n[a][:, 2]) > .6, p[a][:, 0], p[a][:, 2]), np.where(np.abs(n[a][:, 1]) > .6, p[a][:, 0], p[a][:, 1]); d = np.minimum(np.abs(fract((u + v) * 5.2) - .5), np.abs(fract((u - v) * 5.2) - .5)) * 2; puff = np.sqrt(np.clip(1 - (1 - d) ** 2, 0, 1)); stitch = ramp(.10, .0, d)
        c[a] = np.array((.155, .165, .135)) * (.70 + .5 * mid[a] - .42 * stitch)[:, None]; h[a] = .2 + .6 * puff; r[a] = .82; stain = ramp(.56, .7, big[a]); c[a] *= (1 - .45 * stain)[:, None]
    a = fill(FLOOR, (.080, .084, .078), .82); scr = ramp(.66, .73, cloud(p[a] * np.array((40, 5, 9), np.float32), 11)); c[a] = c[a] * (1 - .8 * scr[:, None]) + .30 * .8 * scr[:, None]; metal[a] = .5 * scr; h[a] += (tiny[a] - .5) * .5; mud = ramp(.52, .68, mid[a]); c[a] = c[a] * (1 - .7 * mud[:, None]) + np.array((.085, .066, .042)) * .7 * mud[:, None]
    old = ramp(.60, .68, cloud(p[a] * 3.1, 21)); c[a] = c[a] * (1 - .8 * old[:, None]) + np.array((.055, .010, .008)) * .8 * old[:, None]; r[a] -= .3 * old
    a = fill(CANVAS, (.185, .165, .105), .93); weave = np.sin(p[a][:, 0] * 900) * np.sin((p[a][:, 1] + p[a][:, 2]) * 900); h[a] += .12 * weave; grime = ramp(.45, .7, big[a] * .5 + mid[a] * .5); c[a] *= (1 - .55 * grime)[:, None]
    a = fill(PANEL, (.040, .042, .044), .6); u, v = p[a][:, 0], p[a][:, 1] + p[a][:, 2]; line = np.maximum(ramp(.004, .002, np.abs(fract(u / .14) - .5) * .14), ramp(.004, .002, np.abs(fract(v / .12) - .5) * .12)); c[a] *= (1 - .5 * line)[:, None]; h[a] -= .2 * line; mark = (tiny[a] > .74) & (fract(u / .035) > .3); c[a] = np.where(mark[:, None], .32, c[a])
    a = what == SCREEN
    if a.any():
        x, z = p[a][:, 0], p[a][:, 2]; w = fract((x + 3) / .28) - .5; grid = np.maximum(ramp(.0022, .001, np.abs(fract(x / .034) - .5) * .034), ramp(.0022, .001, np.abs(fract(z / .030) - .5) * .030)); up = z - 1.335 - .22 * w * (x < 0) + .02; sky = np.where(up[:, None] > 0, np.array((.02, .09, .16)), np.array((.10, .055, .02))); green = np.array((.10, .62, .22)); mapped = np.abs(x) > .5
        col = np.where(mapped[:, None], np.array((.004, .02, .012)) + green * (grid * .5 + (tiny[a] > .70) * .8)[:, None], sky + green * (ramp(.003, .001, np.abs(up)) + (fract(z / .02) < .16) * (np.abs(w) < .12))[:, None]); small = np.abs(x) < .2; col = np.where(small[:, None], .02 + green * (tiny[a] > .6)[:, None] * .7, col); c[a] = col; glow[a] = 1; r[a] = .12
    a = fill(HOT, (.085, .070, .060), .55, met=.5); burnt = ramp(.4, .7, big[a]); c[a] *= (1 - .5 * burnt)[:, None]; blue = ramp(.5, .7, mid[a]); c[a] += np.array((.0, .008, .03)) * blue[:, None]
    a = fill(BLADE, (.040, .041, .042), .72); lead = ramp(.62, .75, cloud(p[a] * 14, 14)); c[a] = c[a] * (1 - .5 * lead[:, None]) + .15 * .5 * lead[:, None]
    a = fill(TIP, (.46, .32, .035), .6)
    a = fill(LAMP, (.9, .88, .80), .12); glow[a] = 1
    fill(DECAL, (.018, .019, .018), .75)
    a = fill(STRAP, (.34, .27, .07), .9); h[a] += .1 * np.sin(p[a].sum(1) * 700)
    fill(RED, (.42, .030, .022), .45); fill(BRASS, (.52, .36, .13), .28, met=.9)
    a = fill(CAN, (.095, .105, .062), .5); chip = ramp(.68, .75, mid[a]); c[a] = c[a] * (1 - .7 * chip[:, None]) + .22 * .7 * chip[:, None]
    open_ = np.where(glow > .5, 1, .28 + .72 * shut ** .8); c *= open_[:, None]
    # Dirt gathers where little light gets in.
    grime = np.clip((.55 - shut) * 1.3, 0, 1) * (glow < .5); c = c * (1 - .5 * grime[:, None]) + np.array((.030, .025, .018)) * .5 * grime[:, None]; r += grime * .15
    skin, relief = np.zeros((SIZE, SIZE, 4), np.float32), np.zeros((SIZE, SIZE, 3), np.float32); skin[..., :3] = .05; relief[...] = (.5, .8, 0)
    skin[on] = np.concatenate([np.clip(c, 0, 1), glow[:, None]], 1); relief[on] = np.stack([np.clip(h, 0, 1), np.clip(r, .08, 1), np.clip(metal, 0, 1)], 1)
    # A few dots past every edge, or seams show from afar.
    known = on.copy()
    for _ in range(6 if not QUICK else 2):
        for ax, d in ((0, 1), (0, -1), (1, 1), (1, -1)):
            near = np.roll(known, d, ax) & ~known; skin[near] = np.roll(skin, d, ax)[near]; relief[near] = np.roll(relief, d, ax)[near]; known |= near
    return skin, relief


def save(name, px, light):
    """`px` has its bottom row first, as Blender does. Alpha holds a number here, so it must not thin out the colours."""
    n = px.shape[0]; full = np.ones((n, n, 4), np.float32); full[..., :px.shape[2]] = px
    if light: full[..., :3] = np.where(full[..., :3] <= .0031308, full[..., :3] * 12.92, 1.055 * np.maximum(full[..., :3], 1e-6) ** (1 / 2.4) - .055)
    if light: full[..., 3] = 1 - .5 * full[..., 3]  # Half see-through means that it shines. All of it would lose its colour.
    img = bpy.data.images.new(name, n, n, alpha=True); img.colorspace_settings.name = 'Non-Color'; img.alpha_mode = 'CHANNEL_PACKED'; img.pixels.foreach_set(full.ravel())
    st = bpy.context.scene.render.image_settings; st.file_format = 'WEBP'; st.color_mode = 'RGBA' if light else 'RGB'; st.quality = 88; bpy.context.scene.view_settings.view_transform = 'Raw'
    path = os.path.join(OUT, name + '.webp'); img.save_render(path); print('PICTURE', name, os.path.getsize(path))


# ---------------------------------------------------------------- the wreck

def crumple(o, tail_only=None):
    """Bends the finished model as if it had come down on its nose and right side and slid. `tail_only` keeps what is behind the break, or before it."""
    b = bmesh.new(); b.from_mesh(o.data); BREAK = 9.9 - MAST
    torn = lambda v: v.y - BREAK + .22 * mnoise.noise(Vector((v.x * 3.1, v.z * 3.7, 2)))
    if tail_only is not None: bmesh.ops.delete(b, geom=[v for v in b.verts if (torn(v.co) < 0) == tail_only], context='VERTS')
    for v in b.verts:
        p = v.co; s = p.y + MAST; q = Vector((p.x * .9, p.y * .9, p.z * .9)); w = mnoise.noise_vector(q * .55) * .10 + mnoise.noise_vector(q * 2.3 + Vector((5, 1, 3))) * .012
        d = mnoise.voronoi(q * 1.7)[0]; inward = Vector((p.x, .2 * math.sin(p.y * 3), (p.z - 1.35) * .8)); inward = inward / max(.5, inward.length); w -= inward * (.05 * max(0, 1 - (d[1] - d[0]) * 3.2))  # sheet metal folds along lines
        if tail_only: p += w * .8; continue
        # Its belly is flat now, its nose pushed in, and its roof has sagged.
        low = max(0, 1 - p.z / 1.1); squash = .46 * low * low; nose = max(0, 1 - s / 2.2)
        p.y += nose * .75; p.z += squash * .5 + nose * .10 * math.sin(p.x * 4); sag = max(0, (p.z - 1.7) / 1.3) * math.exp(-((s - 5) / 2.4) ** 2); p.z -= sag * .5; p.x += sag * -.34
        p += w * (1 + .5 * nose + .6 * sag)
    b.to_mesh(o.data); b.free(); o.data.update()


def main():
    global SKIN
    reset(); os.makedirs(OUT, exist_ok=True)
    body(); SKIN = parts['hull'][0]; cowl(); tail(); gear(); doors(); outfit(); cockpit(); cabin(); gun(); rotor()
    for m in (-1, 1): words('UNITED STATES ARMY', .22, (m * 2, 10.9 - MAST, 1.76), m); words('0-26417', .13, (m * 2, 12.55 - MAST, 1.80), m)
    for m in (-1, 1): words('RESCUE', .085, (m * 2, 3.40 - MAST, 2.13), m)
    for o in parts['hull'] + parts['glass']:
        if not o.data.attributes.get('stuff'): raise RuntimeError('no stuff')
    glass = join(parts.pop('glass'), 'glass'); made = []
    for i, name in enumerate(ORDER):
        o = join(parts[name], name); a = o.data.attributes.new('part', 'INT', 'FACE'); a.data.foreach_set('value', [i] * len(o.data.polygons)); apply(o, 'TRIANGULATE'); made.append(o); print('PART', name, len(o.data.polygons))
    # Moving parts lie where they cannot shade the rest while the pictures are taken.
    away = {'rotor': Vector((0, 0, 40)), 'tailrotor': Vector((0, 0, 60)), 'gun': Vector((0, 0, 80))}
    for o in made:
        if o.name in away: o.data.transform(Matrix.Translation(away[o.name]))
    whole = join(made, 'whole'); only(whole); unwrap(whole)
    got = bake(whole)
    for k in away.values(): z = got['at'][..., 2]; z[np.abs(z - k.z) < 9.9] -= k.z
    skin, relief = paint(got); save('skin', skin, True); save('relief', relief, False)
    # Apart again.
    out = {}
    for i, name in enumerate(ORDER):
        o = copy(whole); b = bmesh.new(); b.from_mesh(o.data); l = b.faces.layers.int['part']; bmesh.ops.delete(b, geom=[f for f in b.faces if f[l] != i], context='FACES'); b.to_mesh(o.data); b.free(); o.name = o.data.name = name
        if name in away: o.data.transform(Matrix.Translation(-away[name]))
        out[name] = o
    bpy.data.objects.remove(whole)
    hull = join([out['hull'], out['cabin'], out['cockpit']], 'hull'); out = {'hull': hull, 'glass': glass, **{k: out[k] for k in ('mount', 'gun', 'rotor', 'tailrotor')}}
    front, back, panes = copy(hull), copy(hull), copy(glass); crumple(front, False); crumple(back, True); crumple(panes)
    b = bmesh.new(); b.from_mesh(panes.data)  # Most of the glass is gone.
    seen = set(); lose = []
    for f in b.faces:
        if f in seen: continue
        isle, todo = [], [f]
        while todo:
            g = todo.pop()
            if g in seen: continue
            seen.add(g); isle.append(g); todo += [x for e in g.edges for x in e.link_faces if x not in seen]
        lose += isle if rnd.random() < .6 else [g for g in isle if mnoise.noise(g.calc_center_median() * 5) > .02]
    bmesh.ops.delete(b, geom=lose, context='FACES'); b.to_mesh(panes.data); b.free()
    # One blade is left whole enough to lie about, bent where it struck the ground.
    bent = copy(out['rotor']); b = bmesh.new(); b.from_mesh(bent.data); bmesh.ops.delete(b, geom=[v for v in b.verts if v.co.x < .9 or abs(v.co.y) > .9], context='VERTS')
    for v in b.verts: x = v.co.x; v.co.z += .10 * math.sin(x * 1.1) - .05 * max(0, x - 5.2) ** 2 + .10 * mnoise.noise(v.co * 1.3); v.co.y += .035 * max(0, x - 4) ** 2
    b.to_mesh(bent.data); b.free()
    stub = copy(out['rotor']); b = bmesh.new(); b.from_mesh(stub.data); torn = {0: 1.9, 1: 4.6, 2: 1.2, 3: 3.1}
    def keep(v): x, y = v.co.x, v.co.y; k = (0 if x > 0 else 2) if abs(x) > abs(y) else (1 if y > 0 else 3); return max(abs(x), abs(y)) < torn[k] + .3 * mnoise.noise(v.co * 4)
    bmesh.ops.delete(b, geom=[v for v in b.verts if not keep(v)], context='VERTS')
    for v in b.verts: d = v.co.to_2d().length; v.co.z -= .055 * max(0, d - .8) ** 2 + .1 * mnoise.noise(v.co * .9) * d * .3
    b.to_mesh(stub.data); b.free()
    out |= {'wreck': front, 'wrecktail': back, 'wreckglass': panes, 'wreckblade': bent, 'wreckhub': stub}
    mat = bpy.data.materials.new('heli'); bpy.ops.object.select_all(action='DESELECT')
    for name, o in out.items():
        o.name = o.data.name = name; o.data.materials.clear(); o.data.materials.append(mat)
        for key in ('stuff', 'part'):
            if o.data.attributes.get(key): o.data.attributes.remove(o.data.attributes[key])
        o.select_set(True); print('MADE', name, len(o.data.polygons))
    path = os.path.join(OUT, 'heli.glb'); bpy.ops.export_scene.gltf(filepath=path, use_selection=True, export_format='GLB', export_materials='NONE', export_yup=True, export_normals=True, export_texcoords=True, export_apply=False); print('HELI', os.path.getsize(path))
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, 'renders', 'heli.blend'))


ORDER = ('hull', 'cabin', 'cockpit', 'mount', 'gun', 'rotor', 'tailrotor')
if __name__ == '__main__': main()
