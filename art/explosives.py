"""Turns scanned drums, a gas bottle and switch cabinets (art/fetch.py gets them) into what src/data/props.ts lets explode, and the shells left over.

    blender --background --python art/explosives.py

Writes src/assets/models/explosives.glb and the pictures its models share, explosives/NN.webp and explosives/NN-r.webp. It takes seconds.
"""
import math, os, random, sys
import bmesh, bpy, numpy as np
from mathutils import Euler, Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True
from scans import at, cells, export, model, piece


def grey(p, bright):
    """Takes the colour out of a piece's paint, so that a tint can give it another. The dirt and scratches stay."""
    for m in p['parts']:
        for mat in m.materials:
            c = cells[mat.name]['color']; light = c[..., :3] @ np.array((.35, .45, .2), np.float32)
            c[..., :3] = np.clip(light / max(.05, float(np.median(light))) * bright, 0, 1)[..., None]
    return p


def grime(p, seed):
    """Dark blotches and fine specks where paint has worn off."""
    rnd = np.random.default_rng(seed)
    for m in p['parts']:
        for mat in m.materials:
            c = cells[mat.name]; n = c['size']; noise, at = np.zeros((n, n), np.float32), np.linspace(0, 1, n, endpoint=False)
            for cells_across, share in ((6, .4), (15, .3), (40, .2), (110, .1)):
                grid = rnd.random((cells_across + 1,) * 2).astype(np.float32); i = (at * cells_across).astype(int); f = at * cells_across - i; f = f * f * (3 - 2 * f)
                rows = grid[i] * (1 - f)[:, None] + grid[i + 1] * f[:, None]
                noise += share * (rows[:, i] * (1 - f) + rows[:, i + 1] * f)
            worn = np.clip((noise - .55) * 14, 0, 1)
            c['color'][..., :3] *= (1 - .78 * worn - .35 * np.clip((noise - .42) * 4, 0, 1) * (1 - worn))[..., None]
    return p


def ripped(p, base, petals, seed):
    """The same drum or tank after it went off: the lid gone and the wall torn into strips that curl outward above `base`, a share of its height."""
    rnd, tall, wide, parts = random.Random(seed), float(p['size'][2]), float(p['size'][0]) / 2, []
    z0, seams = base * tall, sorted(math.tau * (i + rnd.uniform(-.28, .28)) / petals for i in range(petals))
    curl, drop = [rnd.uniform(.7, 2.3) for _ in seams], [rnd.uniform(-.1, .12) * tall for _ in seams]
    petal = lambda co: (sum(math.atan2(co.y, co.x) % math.tau >= a for a in seams) - 1) % petals
    for source in p['parts']:
        m = source.copy()
        if 'custom_normal' in m.attributes: m.attributes.remove(m.attributes['custom_normal'])
        b = bmesh.new(); b.from_mesh(m)
        bmesh.ops.remove_doubles(b, verts=b.verts, dist=.0008)
        cut = lambda co, no: bmesh.ops.bisect_plane(b, geom=b.verts[:] + b.edges[:] + b.faces[:], dist=.0005, plane_co=co, plane_no=no)
        for i in range(7): cut((0, 0, z0 + (tall - z0) * i / 7), (0, 0, 1))
        for a in seams: cut((0, 0, 0), (math.sin(a), -math.cos(a), 0))
        # The lid, and whatever stood on it.
        gone = [f for f in b.faces if (c := f.calc_center_median()).z > z0 and (math.hypot(c.x, c.y) < wide * .8 or (c.z > tall * .8 and abs(f.normal.z) > .8))]
        bmesh.ops.delete(b, geom=gone, context='FACES')
        torn = [e for e in b.edges if min(v.co.z for v in e.verts) > z0 - .002 and any(all(abs(v.co.x * math.sin(a) - v.co.y * math.cos(a)) < .002 and v.co.x * math.cos(a) + v.co.y * math.sin(a) > 0 for v in e.verts) for a in seams)]
        bmesh.ops.split_edges(b, edges=torn)
        moved = {}
        for v in b.verts:
            c, h = v.co, v.co.z - z0
            if not v.link_faces: continue
            dent = 1 + .07 * math.sin(math.atan2(c.y, c.x) * 3 + seed) * math.sin(c.z / tall * 5) + rnd.uniform(-.012, .012)
            x, y, z = c.x * dent, c.y * dent, c.z
            if h > .001:
                k = petal(v.link_faces[0].calc_center_median()); t = h / (tall - z0); a = curl[k] * t; r = math.hypot(x, y) or .01
                # A strip bends evenly, so it follows part of a circle.
                bend = curl[k] / (tall - z0); out, up = (1 - math.cos(a)) / bend, math.sin(a) / bend
                x, y, z = x / r * (r + out), y / r * (r + out), z0 + up + drop[k] * t * t
            moved[v] = (x, y, z)
        for v, co in moved.items(): v.co = co
        b.to_mesh(m); b.free()
        o = bpy.data.objects.new('r', m); bpy.context.collection.objects.link(o)
        d = o.modifiers.new('s', 'SOLIDIFY'); d.thickness = .014; d.offset = -1
        for x in bpy.context.selected_objects: x.select_set(False)
        bpy.context.view_layer.objects.active = o; o.select_set(True); bpy.ops.object.modifier_apply(modifier='s')
        m = o.data; bpy.data.objects.remove(o)
        m.shade_smooth(); m.set_sharp_from_angle(angle=.6)
        parts.append(m)
    return dict(parts=parts, size=p['size'])


def explosives():
    """What src/data/props.ts lets explode, and the shells left over."""
    barrel = piece('Barrel_01', tris=1300)
    model('barrel1', at(barrel, scale=1.1)); model('wreck.barrel', at(ripped(barrel, .42, 6, 3), scale=1.1, tint=(.05, .09, .085)))
    tank = grey(piece('propane_tank', tris=2200), .8)
    model('propane1', at(tank, scale=1.6, tint=(.86, .84, .78))); model('wreck.propane', at(ripped(tank, .34, 5, 8), scale=1.6, tint=(.13, .115, .1)))
    drum = grime(grey(piece('barrel_03', tris=1400), .85), 4)
    for m in drum['parts']:
        # Edges for the stripe to end on.
        b = bmesh.new(); b.from_mesh(m)
        for z in (.36, .57): bmesh.ops.bisect_plane(b, geom=b.verts[:] + b.edges[:] + b.faces[:], dist=.0005, plane_co=(0, 0, z), plane_no=(0, 0, 1))
        b.to_mesh(m); b.free()
    model('fueldrum1', at(drum, scale=(1.08, 1.08, 1.1), tint=lambda x, y, z: (.05, .05, .05) if .396 < z < .627 else (.95, .5, .04)))
    model('wreck.fueldrum', at(ripped(drum, .3, 7, 5), scale=(1.08, 1.08, 1.1), tint=(.085, .07, .06)))


# ---- the power unit

def stuff(name, color, rough, seed=0, speckle=0.):
    """A plain material made of numbers, for the few parts that no scan covers."""
    n = 64; rnd = np.random.default_rng(seed); c = np.ones((n, n, 4), np.float32)
    c[..., :3] = np.clip(np.array(color, np.float32) * (1 + speckle * (rnd.random((n, n, 1)) - .5)), 0, 1)
    cells[name] = dict(size=n, color=c, rough=np.full((n, n, 3), rough, np.float32))
    return bpy.data.materials.new(name)


def solid(mat, build):
    m = bpy.data.meshes.new(mat.name); b = bmesh.new(); build(b); bmesh.ops.recalc_face_normals(b, faces=b.faces); uv = b.loops.layers.uv.new('UVMap')
    for f in b.faces:
        for l in f.loops: l[uv].uv = (l.vert.co.x * .3 % 1 * .9 + .05, (l.vert.co.y + l.vert.co.z) * .3 % 1 * .9 + .05)
    b.to_mesh(m); b.free(); m.materials.append(mat); m.shade_smooth(); m.set_sharp_from_angle(angle=.7)
    return dict(parts=[m], size=np.array((1, 1, 1)))


def block(mat, x, y, z):
    """A box on the ground with its edges worn round."""
    def build(b):
        bmesh.ops.create_cube(b, size=1)
        for v in b.verts: v.co = (v.co.x * x, v.co.y * y, (v.co.z + .5) * z)
        bmesh.ops.bevel(b, geom=b.edges[:], offset=min(x, y, z) * .12, segments=1, affect='EDGES')
    return solid(mat, build)


def turned(mat, profile, sides=12):
    """Spins (radius, height) pairs around the upright axis."""
    def build(b):
        rings = [[b.verts.new((r * math.cos(math.tau * i / sides), r * math.sin(math.tau * i / sides), z)) for i in range(sides)] for r, z in profile]
        for a, c in zip(rings, rings[1:]):
            for i in range(sides): b.faces.new((a[i], a[(i + 1) % sides], c[(i + 1) % sides], c[i]))
        b.faces.new(rings[-1]); b.faces.new(rings[0][::-1])
    return solid(mat, build)


def cable(mat, points, thick=.022, sides=5):
    def build(b):
        rings = []
        for i, p in enumerate(points):
            way = (Vector(points[min(i + 1, len(points) - 1)]) - Vector(points[max(i - 1, 0)])).normalized(); side = way.cross(Vector((.3, .5, .81))).normalized(); up = way.cross(side)
            rings.append([b.verts.new(Vector(p) + (side * math.cos(math.tau * k / sides) + up * math.sin(math.tau * k / sides)) * thick) for k in range(sides)])
        for a, c in zip(rings, rings[1:]):
            for k in range(sides): b.faces.new((a[k], a[(k + 1) % sides], c[(k + 1) % sides], c[k]))
    return solid(mat, build)


def hang(a, c, drop, n=9):
    return [tuple(a[k] + (c[k] - a[k]) * t + (-drop * math.sin(math.pi * t) if k == 2 else 0) for k in range(3)) for t in (i / (n - 1) for i in range(n))]


def cutout(p, keep, thick=0., dent=0., seed=0):
    """The faces of a piece whose middle and normal pass `keep`, given a thickness if they are to stand by themselves, and beaten out of shape."""
    parts, rnd = [], np.random.default_rng(seed)
    for source in p['parts']:
        m = source.copy()
        if 'custom_normal' in m.attributes: m.attributes.remove(m.attributes['custom_normal'])
        b = bmesh.new(); b.from_mesh(m); bmesh.ops.remove_doubles(b, verts=b.verts, dist=.0006)
        for axis in (0, 2):
            low, high = min(v.co[axis] for v in b.verts), max(v.co[axis] for v in b.verts)
            for i in range(1, 9):
                co, no = [0, 0, 0], [0, 0, 0]; co[axis] = low + (high - low) * i / 9; no[axis] = 1
                bmesh.ops.bisect_plane(b, geom=b.verts[:] + b.edges[:] + b.faces[:], dist=.0004, plane_co=co, plane_no=no)
        bmesh.ops.delete(b, geom=[f for f in b.faces if not keep(f.calc_center_median(), f.normal)], context='FACES')
        a = rnd.random(6) * 6.28
        for v in b.verts:
            c = v.co; v.co = (c.x + dent * math.sin(c.z * 9 + a[0]) * math.sin(c.y * 7 + a[1]), c.y + dent * math.sin(c.x * 8 + a[2]) * math.sin(c.z * 6 + a[3]), c.z + dent * math.sin(c.x * 7 + a[4]) * .5)
        b.to_mesh(m); b.free()
        if thick:
            o = bpy.data.objects.new('c', m); bpy.context.collection.objects.link(o)
            d = o.modifiers.new('s', 'SOLIDIFY'); d.thickness = thick; d.offset = -1
            for x in bpy.context.selected_objects: x.select_set(False)
            bpy.context.view_layer.objects.active = o; o.select_set(True); bpy.ops.object.modifier_apply(modifier='s')
            m = o.data; bpy.data.objects.remove(o)
        m.shade_smooth(); m.set_sharp_from_angle(angle=.5); parts.append(m)
    return dict(parts=parts, size=p['size'])


def power_unit():
    """Two switch cabinets back to back on a slab, with three insulators on top: whole, shot open, and what the blast leaves."""
    slab, clay, copper = stuff('pu.slab', (.62, .6, .56), .9, 1, .25), stuff('pu.clay', (.34, .17, .12), .22), stuff('pu.copper', (.5, .33, .2), .4, 2, .3)
    rubber, soot = stuff('pu.rubber', (.07, .07, .075), .6), stuff('pu.soot', (.05, .047, .045), .95, 3, .6)
    box, k = piece('utility_box_02', tris=1800), 1.4; tall, deep = float(box['size'][2]) * k, float(box['size'][1]) * k; roof = .14 + tall
    base = block(slab, 1.55, 1.42, .16)
    ribs = [(.05, 0)] + [q for i in range(5) for q in ((.052, .05 + i * .07), (.112 - i * .007, .066 + i * .07), (.1 - i * .007, .088 + i * .07), (.05, .1 + i * .07))] + [(.045, .42)]
    pot, cap = turned(clay, ribs), turned(copper, [(.05, 0), (.055, .03), (.03, .05), (.03, .11), (.012, .13)], 8)
    spots = [(-.42, .08), (0, -.08), (.42, .08)]
    pots = lambda tint=(1, 1, 1): [a for x, y in spots for a in (at(pot, x, y, roof - .05, tint=tint), at(cap, x, y, roof + .36, tint=tint))]
    wires = lambda ends: [at(cable(rubber, hang((*a, roof + .42), (*c, roof + .42), .1))) for a, c in ends]
    stripe = lambda x, y, z: (1.25, .95, .12) if int((x + y + 9) / .16) % 2 else (.14, .13, .12)
    curb = block(slab, 1.6, 1.47, .07)
    model('powerunit1', at(base), at(curb, tint=stripe), at(box, 0, -deep / 2, .14, 0, k), at(box, 0, deep / 2, .14, 180, k), *pots(), *wires([(spots[0], spots[1]), (spots[1], spots[2])]))

    # Shot open: one door hangs off, the other lies on the ground, and the switches spit out of the hole.
    front = -float(box['size'][1]) / 2; w = float(box['size'][0]) / 2; high = float(box['size'][2])
    door = lambda side: lambda c, n: n.y < -.6 and .2 < c.z < high * .9 and abs(c.x) < w * .93 and c.x * side > 0
    either = lambda c, n: door(1)(c, n) or door(-1)(c, n)
    # What sticks out of the doors, such as handles, goes along with them.
    shell = cutout(box, lambda c, n: not either(c, n) and not (c.y < front * .9 and .2 < c.z < high * .9 and abs(c.x) < w * .9), dent=.012, seed=4)
    right, left = cutout(box, door(1), .012, .03, 5), cutout(box, door(-1), .012, .05, 6)
    burnt = lambda x, y, z: tuple(v * max(.12, min(1, abs(z - .62) * 1.5 + abs(x) * .5 - .1)) for v in (.95, .95, .95))
    dark, inside = block(soot, 1.16, .24, 1.2), piece('power_box_01', 'power_box_01_box', tris=900)
    lost = [at(cable(rubber, [(x, -.36, z), (x * 1.1, -.62, z - .06), (x * 1.4 + .06, -.74, z - .32), (x * 1.6, -.82, .28), (x * 2, -.98, .2)], .018)) for x, z in ((-.2, .9), (.08, 1.0), (.26, .74))]
    # Turned about its hinge.
    swing = at(right, scale=k); swing['m'] = Matrix.Translation((w * k, -deep + .02, .1)) @ Euler((.1, .12, math.radians(112))).to_matrix().to_4x4() @ Matrix.Translation((-w * k, -front * k, 0)) @ swing['m']
    model('powerunit.hurt', at(base), at(curb, tint=stripe), at(shell, 0, -deep / 2, .14, 0, k, burnt), at(box, 0, deep / 2, .14, 180, k, burnt), at(dark, 0, -.13, .3), at(inside, 0, -.42, .4, 0, (2.1, .75, 1.75), (.8, .78, .76)),
          swing, at(left, -.25, -1.95, -.26, 20, k, (.7, .68, .66), tip=(-84, 0)), *lost,
          at(pot, *spots[0], roof - .05), at(cap, *spots[0], roof + .36), at(pot, *spots[1], roof - .07, tip=(14, 9)), at(cap, .06, -.18, roof + .32, tip=(14, 9)), at(pot, *spots[2], roof - .05, tint=(.35, .3, .3)), *wires([(spots[0], (.06, -.2))]),
          at(cable(rubber, [(.42, .08, roof + .36), (.55, .02, roof + .5), (.72, -.1, roof + .42), (.8, -.2, roof + .2)])))

    # What is left standing, and the roof that flies off.
    ragged = lambda level, seed: lambda c, n: c.z < level + .13 * math.sin(c.x * 11 + seed) + .08 * math.sin(c.x * 23 + c.y * 9)
    black = (.034, .03, .028); half = [cutout(box, ragged(.36, s), .014, .035, s) for s in (1, 5)]
    model('powerunit.stump', at(base, tint=(.3, .28, .26)), at(half[0], 0, -deep / 2 - .02, .14, 0, k, black), at(half[1], 0, deep / 2 + .02, .14, 180, k, black), at(block(soot, 1.1, 1.0, .2), 0, 0, .15), at(inside, .2, .1, .1, 70, 1.2, black, tip=(-60, 0)),
          at(pot, -.3, .2, .42, 40, tint=(.5, .45, .42), tip=(70, 0)), at(cable(rubber, [(.1, 0, .3), (.2, -.3, .75), (.42, -.7, .6), (.6, -1.0, .2)])), at(cable(rubber, [(-.3, .1, .3), (-.42, .3, .85), (-.7, .4, .5), (-.95, .5, .19)])))
    lid = cutout(box, lambda c, n: not ragged(.72, 2)(c, n), .014, .05, 9)
    model('wreck.powerunit', at(lid, 0, 0, -.5, 0, k, black), at(pot, -.42, 0, .98, tint=(.4, .35, .33)), at(pot, .1, 0, .94, tint=(.4, .35, .33), tip=(20, 0)))


if __name__ == '__main__':
    bpy.ops.wm.read_factory_settings(use_empty=True)
    explosives()
    power_unit()
    export('explosives')
