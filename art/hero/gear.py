"""Everything hard the hero wears: sunglasses, bandolier with shells and holster, tooled belt, boots, buttons.

    blender --background --python art/hero/gear.py [-- boots]

Run it with `boots` first, because the jeans hang on them: that writes boots.blend. Then, after cloth.py, without: that writes art/library/hero/gear.blend, one object to each piece. The bandolier (names that
start with band.) and the sunglasses (shades.) stay pieces of their own, up to and in the game. Every material name is what paint.py paints there.
"""
import json, math, os, sys
import bpy, bmesh
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import tessellate_polygon

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
from cloth import J, LIB, step, told
from kit import Strap, V, apply, block, buckle, join, outward, polish, smooth, thing, tree_of, tube, turned

RIVET = [(.0036, -.001), (.0036, .0006), (.0026, .0016), (.0011, .0021)]


def ear_top():
    """Where the ear meets the head on top."""
    co = np.array([v.co for v in bpy.data.objects['body'].data.vertices]); e = co[(co[:, 0] > .072) & (co[:, 2] > 1.60) & (co[:, 2] < 1.76) & (co[:, 1] > -.10)]
    top = e[e[:, 2] > e[:, 2].max() - .006].mean(0); return V((top[0] - .008, top[1], top[2] - .002))


def shades():
    """Black plastic with straight tops. They sit on the nose, and the arms run back over the ears."""
    eye = V((0, -.1475, 1.6745)); wide = .0725
    # Half of the front, seen from before him: x outward, y up from the middle of the eyes.
    rim = [(0, .0160), (.012, .0168), (.030, .0196), (.050, .0208), (.066, .0208), (.0735, .0185), (.0735, .0105), (.0708, -.001), (.0680, -.0145), (.061, -.0238), (.046, -.0268), (.029, -.0258), (.0185, -.0185), (.0125, -.0060), (.0085, .0025), (.004, .0050), (0, .0055)]
    glass = [(.0165, .0085), (.030, .0128), (.047, .0150), (.0600, .0145), (.0640, .0085), (.0630, -.0030), (.0600, -.0135), (.0525, -.0195), (.0410, -.0214), (.0295, -.0200), (.0222, -.0135), (.0172, -.0020)]
    spot = lambda x, y, z: eye + V((x, -.0165 + .0125 * (abs(x) / wide) ** 2.2 - z - y * .10, y))
    half = [tuple(p) for p in smooth(rim, 60)]; outer = half + [(-x, y) for x, y in half[-2:0:-1]]
    hole = [tuple(p) for p in smooth(glass, 44, True)]; loops = [outer, hole, [(-x, y) for x, y in hole][::-1]]
    flat = [V((x, y, 0)) for l in loops for x, y in l]; tris = tessellate_polygon([[V((x, y, 0)) for x, y in l] for l in loops]); n = len(flat)
    vs = [spot(p.x, p.y, z) for z in (.0024, -.0024) for p in flat]; fs = [tuple(t) for t in tris] + [tuple(i + n for i in t[::-1]) for t in tris]; k = 0
    for l in loops: fs += [(k + i, k + (i + 1) % len(l), k + n + (i + 1) % len(l), k + n + i) for i in range(len(l))]; k += len(l)
    thing('shades.front', 'plastic', vs, fs, .0009, 2)
    ear = ear_top()
    for s, l in zip((1, -1), loops[1:]):
        # Lenses bulge a little and reach into the groove of the rim.
        side = 'LR'[s < 0]; c = np.mean(l, 0); m = len(l); rings = [(1.03, 0), (.7, .0010), (.35, .0016)]
        vs = [spot(*(c + (np.array(p) - c) * r), .0002 + z) for r, z in rings for p in l] + [spot(*c, .0020)]
        o = thing('shades.lens' + side, 'lens', vs, [(a * m + i, a * m + (i + 1) % m, a * m + m + (i + 1) % m, a * m + m + i) for a in (0, 1) for i in range(m)] + [(2 * m + i, 2 * m + (i + 1) % m, 3 * m) for i in range(m)])
        if sum(p.normal.y for p in o.data.polygons) > 0: o.data.flip_normals()
        a = spot(s * .0715, .0155, -.002)
        line = smooth([a, V((s * (ear.x + .0045), (a.y + ear.y) / 2, a.z - .001)), V((s * (ear.x + .003), ear.y - .004, ear.z + .004)), V((s * ear.x, ear.y + .020, ear.z - .010)), V((s * (ear.x - .002), ear.y + .034, ear.z - .030))], 26); vs = []
        for i, p in enumerate(line):
            d = V(line[min(i + 1, 25)] - line[max(i - 1, 0)]).normalized(); out = V((s, 0, 0)); up = out.cross(d).normalized(); up = up if up.z > -.2 else -up; h, w = .0066 - .0024 * math.sin(math.pi * min(1, i / 25 * 1.35)), .0021
            vs += [V(p) + up * h + out * w, V(p) + up * h - out * w, V(p) - up * h - out * w, V(p) - up * h + out * w]
        thing('shades.arm' + side, 'plastic', vs, [(i * 4 + q, i * 4 + (q + 1) % 4, i * 4 + 4 + (q + 1) % 4, i * 4 + 4 + q) for i in range(25) for q in range(4)] + [(3, 2, 1, 0), (100, 101, 102, 103)], .0009, 2)
        turned('shades.rivet' + side, 'nickel', [(.0017, -.0005), (.0017, .0004), (.0010, .0008)], Matrix.Translation(spot(s * .0672, .0165, .0024)) @ Matrix.Rotation(math.pi / 2, 4, 'X'), 10)
        turned('shades.pin' + side, 'nickel', [(.0014, -.0004), (.0014, .0003), (.0008, .0007)], Matrix.Translation(V(line[3]) + V((s * .0021, 0, .001))) @ Matrix.Rotation(s * math.pi / 2, 4, 'Y'), 10)


def bandolier(tree):
    top, hip = V((.128, -.012, 1.49)), V((-.186, -.012, 1.00)); a = (top - hip).normalized(); b = V((0, -1, 0)); b = (b - a * b.dot(a)).normalized()
    # From the left shoulder down the front to the right hip, and up again behind.
    s = Strap(tree, (top + hip) / 2, a, b, .056, .0025); hip_s = s.nearest(hip)
    if (s.at(0, 0, .1) - s.at(0)).dot(a) < 0: s.flip = -1
    told('strap', round(s.length, 3), 'shoulder', [round(x, 3) for x in s.at(0)], 'hip', round(hip_s, 3), [round(x, 3) for x in s.at(hip_s)])
    on = lambda x, z: min(np.linspace(0, hip_s, 300), key=lambda q: (s.at(q).x - x) ** 2 + (s.at(q).z - z) ** 2)
    buck, patch, low, shell0, shell1 = on(.092, 1.428), on(.080, 1.41), on(.0, 1.30), on(-.055, 1.225), on(-.150, 1.075)
    s.band('band.back', 'strap', hip_s + .02 - s.length, buck + .012, .027, .0032)
    s.band('band.front', 'strap', buck - .012, hip_s + .01, .0275, .0032, .0012)
    s.band('band.patch', 'strap', patch, low, .0275, .0028, .0042, ends=.012)
    s.band('band.keeper', 'strap', buck + .017, buck + .029, .030, .0024, .0046)
    buckle('band.buckle', 'nickel', s.matrix(buck, 0, .0068), .034, .066, .0030, .007)
    for i, t in enumerate(np.linspace(.22, .92, 6)):
        for x in (-.0165, .0165): turned(f'band.rivet{i}{x > 0}', 'nickel', RIVET, s.matrix(patch + (low - patch) * t + (.004 if x > 0 else -.004), x, .0070), 10)
    turned('band.rivetx', 'nickel', RIVET, s.matrix(patch + (low - patch) * .36, 0, .0070), 10)
    # On the back a patch joins two lengths of leather.
    b0 = s.nearest(V((.052, .10, 1.36))) - s.length; s.band('band.join', 'strap', b0 - .030, b0 + .030, .0275, .0026, .0032, ends=.004)
    for x in (-.017, .017):
        for d in (-.020, .020): turned(f'band.stud{x}{d}', 'nickel', RIVET, s.matrix(b0 + d, x, .0058), 10)
    # Shells stand across the strap in loops on a wider plate.
    s.band('band.plate', 'strap', shell0 - .012, shell1 + .012, .036, .0028, .0042, ends=.004); count, lie = 10, Matrix.Rotation(-math.pi / 2, 4, 'X')
    for i in range(count):
        m = s.matrix(shell0 + (shell1 - shell0) * i / (count - 1), .002, .0148)
        turned(f'band.shell{i}', 'shell', [(.0066, -.031), (.0072, -.030), (.0072, .021)], m @ lie, 14)
        turned(f'band.head{i}', 'nickel', [(.0074, .0205), (.0074, .0318), (.0083, .0320), (.0083, .0338), (.0074, .0342), (.0035, .0342), (.0030, .0336)], m @ lie, 14)
        turned(f'band.tip{i}', 'nickel', [(.0050, -.0325), (.0070, -.0318), (.0074, -.0300), (.0074, -.0262)], m @ lie, 14)
        arc = 10; k = arc + 1; vs = [m @ V((math.cos(math.pi * c / arc) * r, w, math.sin(math.pi * c / arc) * r - (.0072 if c in (0, arc) else 0))) for w in (-.0125, .0105) for r in (.0076, .0094) for c in range(k)]
        fs = [f for c in range(arc) for f in ((c, c + 1, k + c + 1, k + c), (2 * k + c, 3 * k + c, 3 * k + c + 1, 2 * k + c + 1), (k + c, k + c + 1, 3 * k + c + 1, 3 * k + c), (c, 2 * k + c, 2 * k + c + 1, c + 1))]
        thing(f'band.loop{i}', 'strap', vs, fs)
    for n_, q in (('band.edge', shell0 - .018), ('band.edge2', shell1 + .009)): s.band(n_, 'strap', q, q + .009, .0375, .0030, .0062)
    holster(s, hip_s, shell1 + .018, tree)


def holster(s, hip_s, start, tree):
    """The strap ends in a wide frog of leather that carries the holster on the right hip, with a gun in it."""
    s.band('band.frog', 'strap', start, hip_s + .016, lambda t: .030 + .010 * t, .0034, .0044, ends=.006)
    side = tree.ray_cast(V((-.6, .006, .96)), V((1, 0, 0)))[0]; tilt = Matrix.Translation(V((side.x - .023, .008, .985))) @ Matrix.Rotation(math.radians(-9), 4, 'X') @ Matrix.Rotation(math.radians(3), 4, 'Y')
    T = lambda x, y, z: tilt @ Matrix.Translation((x, y, z)); out = Matrix.Rotation(-math.pi / 2, 4, 'Y')
    # Along z, with -y to the front and -x away from the body.
    rows, vs, n = [(.052, .066, .0265), (.030, .066, .027), (.0, .058, .0265), (-.040, .046, .0225), (-.080, .036, .0185), (-.100, .031, .0165)], [], 20
    for z, w, d in rows:
        for i in range(n): f = lambda x: math.copysign(abs(x) ** .55, x); t = math.tau * i / n; vs.append(tilt @ V((f(math.cos(t)) * d / 2 * 1.15, f(math.sin(t)) * w / 2 + (.004 if z > 0 else 0), z)))
    thing('band.holster', 'strap', vs, [(a * n + i, a * n + n + i, a * n + n + (i + 1) % n, a * n + (i + 1) % n) for a in range(len(rows) - 1) for i in range(n)] + [tuple(range(n))[::-1], tuple(range((len(rows) - 1) * n, len(rows) * n))], .0015, 2)
    block('band.hang', 'strap', (.005, .078, .150), T(.0165, 0, 0), .002); block('band.welt', 'strap', (.007, .008, .128), T(0, .0335, -.008) @ Matrix.Rotation(math.radians(-7), 4, 'X'), .002)
    block('band.catch', 'strap', (.0034, .021, .086), T(-.0185, .010, .054) @ Matrix.Rotation(math.radians(8), 4, 'Y'), .0012); turned('band.snap', 'nickel', [(.0058, 0), (.0058, .0014), (.004, .0026), (.0015, .0030)], T(-.0188, .010, .028) @ out, 14)
    block('band.pouch', 'strap', (.017, .040, .047), T(-.022, -.012, .002), .004, 3); block('band.flap', 'strap', (.020, .043, .016), T(-.0228, -.012, .022), .004, 3); turned('band.snap2', 'nickel', [(.0045, 0), (.0045, .0012), (.002, .0022)], T(-.0330, -.012, .020) @ out, 12)
    # The gun: a revolver, its butt up and to the front, and the end of its barrel out of the open toe.
    vs, m = [], 12
    for i, p in enumerate(smooth([(0, .010, .046), (0, .004, .066), (0, -.010, .086), (0, -.022, .104), (0, -.026, .112)], 9)):
        w, d = .0125 + .003 * math.sin(math.pi * i / 8), .0175 + .006 * i / 8 - (.004 if i == 8 else 0)
        for k in range(m): a = math.tau * k / m; vs.append(tilt @ (V(p) + V((math.cos(a) * w, math.sin(a) * d * .94, math.sin(a) * d * .35))))
    thing('band.grip', 'gungrip', vs, [(i * m + k, i * m + (k + 1) % m, i * m + m + (k + 1) % m, i * m + m + k) for i in range(8) for k in range(m)] + [tuple(range(m))[::-1], tuple(range(8 * m, 9 * m))], .002, 2)
    block('band.frame', 'gunmetal', (.017, .046, .030), T(0, .006, .058), .003); block('band.hammer', 'gunmetal', (.006, .010, .022), T(0, .030, .078) @ Matrix.Rotation(math.radians(-24), 4, 'X'), .0015)
    turned('band.barrel', 'gunmetal', [(.0098, .0), (.0098, -.030), (.0088, -.032), (.0055, -.032), (.0050, -.026)], T(0, 0, -.092), 16)
    for i, z in enumerate((-.030, -.046, -.062)): turned(f'band.screw{i}', 'nickel', [(.0048, 0), (.0048, .0016), (.0034, .0026)], T(-.0142 + .0016 * i, .004, z) @ out, 10)


def belt(tree):
    s = Strap(tree, V((0, -.028, 1.012)), V((0, -1, .06)).normalized(), V((1, 0, 0)), .036, .0015); told('belt', round(s.length, 3), 'to his left', s.at(.05).x > 0)
    if (s.at(0, 0, .1) - s.at(0)).y > 0: s.flip = -1
    # From the buckle round him to the buckle, and the free end lies on top toward his left.
    s.band('belt.main', 'belt', .012, s.length + .012, .0185, .0036); s.band('belt.tip', 'belt', -.010, .150, .0180, .0034, .0040, ends=.017)
    buckle('belt.buckle', 'steel', s.matrix(-.004, 0, .0062), .050, .052, .0034, .009); s.band('belt.keeper', 'belt', .050, .062, .0205, .0022, .0078)
    for i, q in enumerate((-.082, .088, -.27, .27, s.length / 2)):
        # Denim loops, over the belt, sewn on above and below.
        vs, uv = [], []; high = .004 if 0 < q < .15 else 0
        for z, o in ((-.030, .0002), (-.0245, .0030), (-.0195, .0100), (0, .0112), (.0195, .0100), (.0235, .0030), (.027, .0002)):
            for x in (-.0065, 0, .0065): vs.append(s.at(q + x, z, o + (high if o > .005 else 0))); uv.append((x, z))
        o = thing(f'jeans.loop{i}', 'loop', vs, [(a * 3 + k, a * 3 + k + 1, a * 3 + k + 4, a * 3 + k + 3) for a in range(6) for k in range(2)], uv=uv); m = o.modifiers.new('t', 'SOLIDIFY'); m.thickness, m.offset = .0018, 0; apply(o); outward(o)


def boots():
    """A plain derby boot: levels from the welt up, each an outline around the foot."""
    foot = np.array([v.co for v in bpy.data.objects['body'].data.vertices if v.co.z < .10 and v.co.x > 0]); low = foot[foot[:, 2] < .045]
    c = low[:, :2].mean(0); u = np.linalg.svd(low[:, :2] - c)[2][0]; u = u if u[1] < 0 else -u; w = np.array([-u[1], u[0]]); w = w if w[0] > 0 else -w
    a, b = (low[:, :2] - c) @ u, (low[:, :2] - c) @ w; told('foot', a.min().round(3), a.max().round(3), b.min().round(3), b.max().round(3), 'toes', u.round(2))
    heel, L = a.min() - .013, np.ptp(a) + .029; place = lambda p: V((*(c + u * (heel + p[0] * L) + w * p[1]), p[2])); middle = (b.max() + b.min()) / 2
    # Outline of the sole: how far along, half widths to the outside and to the inside.
    along = [0, .04, .12, .25, .42, .58, .72, .84, .93, .98, 1]; outw = [0, .022, .033, .036, .038, .046, .051, .046, .033, .018, 0]; inw = [0, .022, .032, .033, .031, .038, .046, .044, .034, .020, 0]
    n = 72; sole = smooth([(x, y) for x, y in zip(along, outw)] + [(x, -y) for x, y in zip(along[-2:0:-1], inw[-2:0:-1])], n, True); sole[:, 1] += middle
    # At every height: where the upper begins behind, where it ends in front, and how wide it is.
    levels = [(.030, .000, 1.000, 1.0), (.036, -.004, 1.004, 1.02), (.046, -.004, 1.006, 1.03), (.058, .000, 1.000, 1.02), (.068, .006, .985, .985), (.076, .010, .945, .94), (.082, .013, .885, .90), (.088, .016, .800, .87), (.095, .019, .710, .84), (.104, .022, .630, .81), (.115, .024, .560, .78), (.128, .024, .505, .755), (.142, .022, .465, .74), (.156, .018, .435, .74), (.170, .014, .415, .75)]
    vs, m = [], len(levels)
    for z, h, f, wide in levels:
        r = float(step(.09, .15, z)); half = .5 * (f - h); mid = h + half
        for x, y in sole:
            q, y0 = h + x * (f - h), y - middle; ang = math.atan2(y0 / .036, (q - mid) / half)   # farther up, the ankle is round
            vs.append(place(((q * (1 - r) + (mid + math.cos(ang) * half) * r), middle + y0 * wide * (1 - r) + math.sin(ang) * .043 * r, z)))
    walls = lambda g: [(q * n + i, q * n + (i + 1) % n, q * n + n + (i + 1) % n, q * n + n + i) for q in range(g - 1) for i in range(n)]
    o = thing('boot.upper', 'boot', vs, walls(m)); o.modifiers.new('s', 'SUBSURF').levels = 1; apply(o); d = o.modifiers.new('d', 'DECIMATE'); d.ratio = .38; apply(o); parts = [o]
    tr = BVHTree.FromPolygons([v.co for v in o.data.vertices], [p.vertices for p in o.data.polygons])
    ring = lambda k, z: [place((.5 + (x - .5) * (1 + k * .5), middle + (y - middle) * (1 + k), z(x) if callable(z) else z)) for x, y in sole]
    stack = lambda name, look, rings, bevel: parts.append(thing(name, look, [p for r in rings for p in r], walls(len(rings)) + [tuple(range(n))[::-1], tuple(range((len(rings) - 1) * n, len(rings) * n))], bevel, 1))
    stack('boot.welt', 'welt', [ring(.115, .0265), ring(.115, .0315)], .0012)
    # The sole has a heel with an arch in front of it, and notches all around.
    arch = lambda x: .0135 * float(step(.29, .31, x) * (1 - step(.40, .50, x))) + .0045 * float(step(.88, 1, x)); lug = lambda i: 1 - .035 * (i % 4 == 0)
    cleat = lambda low_: [place((.5 + (x - .5) * 1.045 * lug(i), middle + (y - middle) * 1.10 * lug(i), max(low_, arch(x) + low_ * .15))) for i, (x, y) in enumerate(sole)]
    stack('boot.sole', 'sole', [cleat(0), cleat(.0065), ring(.10, lambda x: max(.0075, arch(x) + .002)), ring(.10, .0265)], 0)
    # Laces cross over the tongue and go up under the jeans.
    eyes = []
    for q in (.595, .550, .512, .480, .455):
        row = []
        for y in (-.0165, .0165):
            hit, no, _, _ = tr.find_nearest(place((q, middle + y, np.interp(q, [.435, .465, .505, .56, .63], [.156, .142, .128, .115, .104])))); row.append(hit)
            parts.append(turned('boot.eyelet', 'eyelet', [(.0030, -.0008), (.0030, .0008), (.0022, .0014), (.0016, .0004)], Matrix.Translation(hit) @ no.to_track_quat('Z', 'Y').to_matrix().to_4x4(), 10))
        eyes.append(row)
    def lace(p0, p1, lift):
        path = []
        for t in np.linspace(0, 1, 9): hit, no, _, _ = tr.find_nearest(p0.lerp(p1, t)); path.append(hit + no * (.0012 + lift * math.sin(math.pi * t)))
        parts.append(tube('boot.lace', 'lace', path, .0017, 6))
    lace(*eyes[0], .003)
    for k in range(4): lace(eyes[k][0], eyes[k + 1][1], .0036); lace(eyes[k][1], eyes[k + 1][0], .0056)
    json.dump({'c': c.tolist(), 'u': u.tolist(), 'w': w.tolist(), 'heel': float(heel), 'L': float(L), 'middle': float(middle)}, open(os.path.join(LIB, 'boot.json'), 'w'))
    left = join(parts, 'bootL'); right = left.copy(); right.data = left.data.copy(); right.name = right.data.name = 'bootR'; bpy.context.scene.collection.objects.link(right)
    right.data.transform(Matrix.Scale(-1, 4, (1, 0, 0))); right.data.flip_normals()


def main():
    bpy.ops.wm.open_mainfile(filepath=os.path.join(LIB, 'body.blend'))
    only = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['shades', 'belt', 'band']
    for n, file in (('shirt', 'shirt'), ('jeans', 'jeans'), ('bootL', 'boots'), ('bootR', 'boots')) if only != ['boots'] else ():
        with bpy.data.libraries.load(os.path.join(LIB, file + '.blend')) as (had, get): get.objects = [n]
        bpy.context.scene.collection.objects.link(get.objects[0])
    if 'shades' in only: shades()
    if 'belt' in only: belt(tree_of(['shirt', 'jeans']))
    if 'band' in only: bandolier(tree_of(['shirt', 'jeans'] + [o.name for o in bpy.data.objects if o.name.startswith('belt.')]))
    if 'boots' in only: boots()
    told('triangles', {k: sum(len(p.vertices) - 2 for o in bpy.data.objects if o.name.startswith(k) for p in o.data.polygons) for k in ('shades', 'band', 'belt', 'boot', 'jeans.')})
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(LIB, 'boots.blend' if only == ['boots'] else 'gear.blend'), compress=True)


if __name__ == '__main__': main()
