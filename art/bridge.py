"""Builds the highway bridge of level 3 in pieces that fit together, and the undersides of cars. See src/assets/bridge.ts.

    blender --background --python art/bridge.py

Needs art/library (art/fetch.py). Writes src/assets/models/bridge.glb and bridge/NN.webp. The bridge leaves along +x, and the middle of its threshold is the origin.
Every piece is 30 m long. At both of its ends the main cable lies low and level, which is why they join in any order. The deck's surface is drawn by the game.
"""
import math, os, sys
import bpy, numpy as np
from mathutils import Euler, Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
import scans
from scans import coords, model, piece, scale_to
from blockers import box, made, mesh, rnd, rod, surface

LONG, W = 30, 9
LOW, TOP, OUT = 1.75, 18.4, W + 1.6
PAINT, CONCRETE, SOOT = (.42, .5, .44), (.6, .58, .54), (.13, .12, .115)


def beam(a, b, w, h, mat, metres=2.4):
    a, b = Vector(a), Vector(b); d = b - a; m = box(d.length, w, h, mat, metres); m.transform(Matrix.Translation((a + b) / 2) @ d.to_track_quat('X', 'Z').to_matrix().to_4x4()); return m


def slab(x0, x1, y0, y1, z0, z1, mat, metres=2.4):
    """A long box in pieces no longer than one picture."""
    out = []; n, k, q = (max(1, math.ceil(d / metres)) for d in (x1 - x0, y1 - y0, z1 - z0)); a, b, c = (x1 - x0) / n, (y1 - y0) / k, (z1 - z0) / q
    for i in range(n):
        for j in range(k):
            for l in range(q):
                m = box(a, b, c, mat, metres); m.transform(Matrix.Translation((x0 + a * (i + .5), y0 + b * (j + .5), z0 + c * (l + .5)))); out.append(m)
    return out


def part(meshes, tint): return dict(p=made(*meshes), m=Matrix(), tint=tint)


def sides(gone=None, warp=0.0):
    """Kerbs, rails, and the trusses that carry the deck. `gone` is where the north rail is torn out, `warp` how far heat has bent the rails."""
    steel, conc = surface('green_metal_rust'), surface('concrete_layers_02'); kerb, iron, bent = [], [], []
    for s in (-1, 1):
        y = s * (W + .35); hole = gone if s > 0 else None
        for x0, x1 in ((0, hole[0]), (hole[1], LONG)) if hole else ((0, LONG),): kerb += slab(x0, x1, y - .3, y + .3, -.02, .3, conc, 3)
        top = lambda x: Vector((x, y + math.sin(x * .9 + s) * warp * math.sin(math.pi * x / LONG), 1.22 - abs(math.sin(x * .5)) * warp * .5 * math.sin(math.pi * x / LONG)))
        for x in range(0, LONG, 3):
            if hole and hole[0] - .5 < x + 1.5 < hole[1] + .5: continue
            low = lambda x: Vector((x, y + (top(x).y - y) * .6, top(x).z - .44))
            iron += [beam((x, y, .3), top(x), .1, .1, steel), beam(top(x), top(x + 3), .12, .1, steel), beam(low(x), low(x + 3), .07, .05, steel)]
            iron += [beam((x + d, y, .3), (x + d, top(x + d).y, top(x + d).z), .025, .025, steel) for d in np.arange(.5, 3, .5)]
        y = s * (W + .3)
        for x in range(0, LONG, 3): iron += [beam((x, y, -.6), (x + 3, y, -.6), .4, .5, steel), beam((x, y, -3), (x + 3, y, -3), .3, .3, steel), beam((x, y, -3), (x + 1.5, y, -.6), .18, .18, steel), beam((x + 1.5, y, -.6), (x + 3, y, -3), .18, .18, steel)]
    if gone:  # What is left of the rail there, pushed out over the water.
        y = W + .35
        for x, out in ((gone[0], .5), (gone[1], .6)):
            d = 1 if x == gone[0] else -1; pts = [(x, y, 1.22), (x + d * .8, y + .12, 1.2), (x + d * 1.7, y + out, .85), (x + d * 2.3, y + out * 2.2, .1), (x + d * 2.5, y + out * 2.6, -.9)]
            bent += [rod(pts, .055, steel, 6), rod([(a, b, c - .44) for a, b, c in pts[:4]], .035, steel, 5), beam((x, y, .3), (x, y + .05, 1.22), .1, .1, steel)]
        for x in np.arange(gone[0] + 3, gone[1] - 1, 3): bent.append(rod([(x, y - .1, -.1), (x + .1, y + .3, .25), (x + .2, y + .9, .3), (x + .35, y + 1.3, .05)], .05, steel, 5))
        rust = surface('rust_coarse_01', 256)
        for i in range(26):
            x = rnd.uniform(gone[0] + .3, gone[1] - .3); reach = rnd.uniform(.25, .9); bent.append(rod([(x, W - .7, -.2), (x + rnd.uniform(-.1, .1), W + reach * .5, -.18), (x + rnd.uniform(-.3, .3), W + reach, -.2 - rnd.uniform(0, .5))], .014, rust, 4))
    return kerb, iron, bent


def cables(height, ropes=True, skip=None):
    """The main cable on each side, `height` metres up at x, and a pair of ropes to the deck every 3 m."""
    steel = surface('green_metal_rust'); out = []
    for s in (-1, 1):
        y = s * OUT; out.append(rod([(x, y, height(x)) for x in range(0, LONG + 1, 2)], .17, steel, 7))
        for x in range(0, LONG, 3):
            if s > 0 and skip and skip[0] < x < skip[1]: continue
            out.append(box(.34, .44, .46, steel)); out[-1].transform(Matrix.Translation((x, y, height(x))))
            if ropes: out += [rod([(x + d, y, -.6), (x + d, y, height(x))], .028, steel, 4) for d in (-.09, .09)]
            out.append(beam((x, s * (W + .4), -.62), (x, s * (OUT + .25), -.62), .26, .3, steel))
    return out


def lamp(x, s):
    """Its arm hangs over the water, away from the deck."""
    steel = surface('metal_plate', 256); y = s * (W + .95)
    return [rod([(x, y, -.3), (x, y, 4), (x, y, 7.4), (x, y + s * .35, 7.95), (x, y + s * 1.5, 8.1)], .065, steel, 7), beam((x, y + s * 1.35, 8.1), (x, y + s * 2.0, 8.12), .26, .1, steel), beam((x, y, -.3), (x, y, .5), .24, .24, steel)]


def tower(x, conc, steel):
    foot, parts = [], []
    for s in (-1, 1):
        y = s * OUT
        foot += slab(x - 1.6, x + 1.6, y - 1.25, y + 1.25, -8.5, -.8, conc, 3) + slab(x - 1.2, x + 1.2, y - .75, y + .95, -.8, 1.75, conc, 3)
        for a in (-.75, .75):
            for d in (-.5, .5):
                for z in range(0, 16, 4): parts.append(beam((x + a * (1 - z * .012), y + d, 1.7 + z), (x + a * (1 - (z + 4) * .012), y + d, 5.7 + z), .3, .3, steel))
        for i in range(10):
            z = 1.9 + i * 1.58
            for d in (-.5, .5): parts += [beam((x - .72, y + d, z), (x + .72, y + d, z + 1.5), .1, .05, steel), beam((x + .72, y + d, z), (x - .72, y + d, z + 1.5), .1, .05, steel), beam((x - .72, y + d, z), (x + .72, y + d, z), .16, .12, steel)]
            for a in (-.72, .72): parts += [beam((x + a, y - .5, z), (x + a, y + .5, z + 1.5), .09, .05, steel), beam((x + a, y - .5, z), (x + a, y + .5, z), .14, .12, steel)]
        parts += [beam((x - .95, y, 17.8), (x + .95, y, 17.8), 1.5, .3, steel), beam((x - .5, y, 18.1), (x + .5, y, 18.1), .8, .5, steel)]
    for z in (12.5, 16.2):
        for a in (-.4, .4): parts += [beam((x + a, y, z), (x + a, y + 3.54, z), .22, .4, steel) for y in np.arange(-OUT, OUT - 1, 3.5333)]
    for i in range(6): y = -OUT + i * 3.5333; parts += [beam((x, y, 12.5), (x, y + 1.77, 16.2), .16, .16, steel), beam((x, y + 1.77, 16.2), (x, y + 3.53, 12.5), .16, .16, steel)]
    # Both feet stand on one long pier in the river, with a pointed end against the current.
    foot += slab(x - 2.2, x + 2.2, -OUT - 2.2, OUT + 2.2, -8.5, -5.2, conc, 3)
    for s in (-1, 1):
        y = s * (OUT + 2.2); v = [(x - 2.2, y, -8.5), (x + 2.2, y, -8.5), (x, y + s * 2.4, -8.5), (x - 2.2, y, -5.2), (x + 2.2, y, -5.2), (x, y + s * 2.4, -5.2)]
        f = [(0, 2, 5, 3), (1, 4, 5, 2), (3, 5, 4)]; foot.append(mesh([Vector(q) for q in v], f if s < 0 else [q[::-1] for q in f], conc, 4.7))
    return foot, parts


def bridge():
    rnd.seed(8); steel, conc = surface('green_metal_rust'), surface('concrete_layers_02')
    flat = lambda x: LOW
    # From the top of a tower down to where the next piece takes over, and the same the other way round.
    down = lambda span: lambda x: LOW + (TOP - LOW) * max(0, 1 - x / span) ** 2
    kerb, iron, _ = sides(); model('bridgeplain1', part(kerb, CONCRETE), part(iron + cables(flat), PAINT), part(lamp(7.5, 1) + lamp(22.5, -1), (.5, .52, .5)))
    kerb, iron, _ = sides(); foot, legs = tower(15, conc, steel); hang = lambda x: LOW + (TOP - LOW) * max(0, 1 - abs(x - 15) / 15) ** 2
    model('bridgetower1', part(kerb + foot, CONCRETE), part(iron + legs + cables(hang), PAINT))
    gone = (9, 21); kerb, iron, bent = sides(gone); model('bridgebroken1', part(kerb, CONCRETE), part(iron + bent + cables(flat, skip=(10, 19)), PAINT), part(lamp(4.5, -1), (.5, .52, .5)))
    kerb, iron, _ = sides(warp=.55); dark = lambda a, b: lambda x, y, z: tuple(p + (q - p) * min(1, max(0, 1.5 - abs(x - 15) / 8)) for p, q in zip(a, b))
    model('bridgeburnt1', part(kerb, dark(CONCRETE, SOOT)), part(iron + cables(flat), dark(PAINT, (.2, .13, .1))), part(lamp(3, 1) + lamp(27, 1), (.5, .52, .5)))
    # The entrance, and the far end when turned about: a tower on each bank, whose cable runs back to an anchor in the ground.
    kerb, iron, _ = sides(); foot, legs = tower(0, conc, steel); back = []
    for s in (-1, 1): back.append(rod([(-24, s * OUT, .8), (-12, s * OUT, 8.8), (0, s * OUT, TOP)], .17, steel, 6)); foot += slab(-26, -22.6, s * OUT - 1, s * OUT + 1, -.4, 1.5, conc, 3)
    model('bridgeend1', part(kerb + foot, CONCRETE), part(iron + legs + back + cables(down(LONG)), PAINT), part(slab(-1, .3, -W - 4, W + 4, -7.5, -.6, conc, 3), (.5, .48, .44)))


def under(name, long, wide, drop):
    """The underside of a scanned car, cut out of it, to go beneath those that were made without one."""
    car = piece('covered_car', tris=9000); size = car['size']; to = Matrix.Rotation(math.radians(90), 4, 'Z') @ Matrix.Diagonal((*scale_to(car, 1.88, 4.3, 1.45), 1)); parts = []
    import bmesh
    for m in car['parts']:
        me = m.copy(); me.transform(to); b = bmesh.new(); b.from_mesh(me)
        wheels = lambda c: min(abs(c.x - 1.3), abs(c.x + 1.3)) < .42 and abs(c.y) > .5
        bmesh.ops.delete(b, geom=[f for f in b.faces if f.calc_center_median().z > .5 or abs(f.calc_center_median().y) > .78 or wheels(f.calc_center_median()) or f.normal.z > .5], context='FACES')
        b.to_mesh(me); b.free()
        if len(me.polygons): parts.append(me)
    co = np.concatenate([coords(m) for m in parts]); print('UNDER z', np.percentile(co[:, 2], (0, 5, 25, 50, 75, 95, 100)).round(3), 'x', co[:, 0].min(), co[:, 0].max(), 'y', co[:, 1].min(), co[:, 1].max())
    model(name, dict(p=dict(parts=parts, size=co.max(0) - co.min(0)), m=Matrix.Translation((0, 0, drop + .17)) @ Matrix.Diagonal((long, wide, .34, 1)) @ Matrix.Translation((0, 0, -.17)), tint=(.8, .74, .68)))


if __name__ == '__main__':
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bridge(); under('underbody1', 1, 1, 0); under('underbody2', 1.28, 1.08, .12)
    for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
    scans.export('bridge')
