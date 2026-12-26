"""The store of the gas station at the end of level 4, and the hole its pump leaves behind. art/town.py builds them along with the town, whose surfaces they share.

The pumps, the nozzle, the can and the doors are made by art/pumps.py. src/assets/station.ts puts it all together.
"""
import math
import numpy as np
from mathutils import Matrix, Vector as V, noise as perlin

from blockers import mesh, rnd, rod, surface
from town import CREAM, STEEL, Place, backside, beam, block, dirty, face, moved, pane, small

# The outline of the hole, from its middle. The same as PIT in src/assets/station.ts.
PIT = 3.1, 2.3
def rim(t, k=1.0):
    r = k * (1 + .1 * math.sin(3 * t + 1) + .06 * math.sin(5 * t + 2.2) + .035 * math.sin(9 * t)); return math.cos(t) * PIT[0] * r, -math.sin(t) * PIT[1] * r


def store():
    """30 by 8 m, with a doorway in the middle and the first metres of the shop behind it."""
    q = Place('station1'); rnd.seed(510); x0, x1, y0, y1, z = -14.9, 14.9, -4, 3.9, 3.3; brick, plate_ = surface('whitewashed_brick'), surface('metal_plate', 256); red = (.62, .1, .07)
    q.body(x0, x1, y0, y1, 0, z, brick, dirty((.86, .82, .72), 0, 2.2, .5, 51), {0: [(-12.0, .75, 3.8, 1.75, 'glazed', 'bars'), (-7.2, .75, 4.4, 1.75, 'lit', None), (-3.0, .75, 2.4, 1.75, 'open', None), (0, 0, 2.6, 2.42, 'gap', None), (3.2, .75, 2.6, 1.75, 'lit', None), (7.4, .75, 4.4, 1.75, 'glazed', None), (12.0, .75, 3.8, 1.75, None, 'ply')],
        1: [(0, 1.0, 1.6, 1.2, 'glazed', 'bars')], 3: [(-1.5, .06, 1.0, 2.1, 'door', (.3, .36, .4)), (1.4, 1.6, 1.0, .7, 'glazed', 'bars')], 2: [(-9, .06, 1.0, 2.1, 'door', (.4, .36, .32))]}, (.7, .68, .64))
    q.flat(x0, x1, y0, y1, z, .5); q.units([(-9, .6, 'ac'), (-4.5, 1.6, 'unit'), (5.5, .4, 'ac'), (10.5, 1.8, 'pipe'), (1.6, 1.2, 'pipe')], z)
    # Two stripes in the colours of the brand, and a band of tin over the windows that has come loose at one end.
    q.add(lambda x, y, k: tuple(c * (.8 + .5 * perlin.noise(V((x * .7, y, k * 2)))) for c in red), face([(x0, y0 - .03, .3), (-1.4, y0 - .03, .3), (-1.4, y0 - .03, .52), (x0, y0 - .03, .52)], brick), face([(1.4, y0 - .03, .3), (x1, y0 - .03, .3), (x1, y0 - .03, .52), (1.4, y0 - .03, .52)], brick))
    band = surface('worn_corrugated_iron'); q.add(red, face([(x0 - .1, y0 - .42, 2.62), (9, y0 - .42, 2.62), (9, y0 - .22, 3.86), (x0 - .1, y0 - .22, 3.86)], band, 2.4, cell=1.2), face([(9.05, y0 - .42, 2.6), (x1 + .1, y0 - .5, 2.3), (x1 + .1, y0 - .26, 3.6), (9.05, y0 - .22, 3.84)], band, 2.4, cell=1.2))
    q.add((.6, .56, .5), face([(x0 - .1, y0, 2.62), (x1 + .1, y0, 2.62), (x1 + .1, y0 - .42, 2.62), (x0 - .1, y0 - .42, 2.62)], plate_)); q.add((.8, .78, .7), face([(x0 - .1, y0 - .22, 3.86), (x1 + .1, y0 - .22, 3.86), (x1 + .1, y0 + .1, 3.86), (x0 - .1, y0 + .1, 3.86)], plate_))
    # Steel round the doors.
    q.add((.62, .62, .6), *[beam((x, y0 - .02, 0), (x, y0 - .02, 2.5), .12, .16, plate_) for x in (-1.37, 1.37)], beam((-1.44, y0 - .02, 2.48), (1.44, y0 - .02, 2.48), .14, .16, plate_))
    # What stands along the front, no deeper than half a metre.
    q.put(small('metal_trash_can', 400, 'metal_trash_can_rust'), -1.95, y0 - .35, 0); q.put(small('trashbag', 350), 9.6, y0 - .32, 0, 30); q.put(small('trashbag', 350), 10.2, y0 - .3, 0, 150, .9); q.put(small('old_tyre', 260), 14.2, y0 - .4, 0); q.put(small('plastic_monobloc_chair_01', 500), -10.2, y0 - .35, 0, 12); q.put(small('propane_tank', 500), 4.9, y0 - .3, 0, 40)
    backside(q, x0, x1, y1); q.done()
    # Inside, as far as anybody can see from the pumps. A model of its own, because the game lights it.
    q = Place('stationshop1'); rnd.seed(511)
    a, b, back, top = -3.4, 3.4, -.9, 2.62; wall = surface('damaged_plaster'); q.add((.62, .6, .54), face([(a, y0 + .05, .03), (b, y0 + .05, .03), (b, back, .03), (a, back, .03)], surface('rubber_tiles'), 1.8))
    q.add((.8, .76, .64), face([(a, back, 0), (b, back, 0), (b, back, top), (a, back, top)], wall), face([(b, back, 0), (b, y0 + .1, 0), (b, y0 + .1, top), (b, back, top)], wall), face([(a, y0 + .1, 0), (a, back, 0), (a, back, top), (a, y0 + .1, top)], wall))
    q.add((1, 1, 1), face([(-1.5, back - .05, .35), (1.5, back - .05, .35), (1.5, back - .05, 2.05), (-1.5, back - .05, 2.05)], pane('lit'), 4)); q.add((.3, .3, .3), *[beam((x, back - .08, .2), (x, back - .08, 2.15), .07, .08, plate_) for x in (-1.5, -.5, .5, 1.5)], *[beam((-1.54, back - .08, h), (1.54, back - .08, h), .08, .1, plate_) for h in (.3, 2.1)])
    q.add((.46, .3, .2), *block(1.75, 3.2, y0 + .9, y0 + 1.5, 0, .95, surface('weathered_planks'))); q.add((.5, .48, .44), *block(1.7, 3.25, y0 + .85, y0 + 1.55, .95, 1.0, plate_)); q.put(small('CashRegister_01', 900), 2.3, y0 + 1.2, 1.0, 20)
    for x, y, t in ((-2.6, y0 + 1.0, 90), (-2.3, y0 + 2.2, 80)): q.put(small('steel_frame_shelves_02', 900), x, y, 0, t)
    for x, y, t, n in ((-1.7, y0 + 1.1, 20, 'cardboard_box_01'), (-1.6, y0 + 2.3, 70, 'plastic_crate_02'), (1.5, y0 + 2.4, 130, 'cardboard_box_01')): q.put(small(n, 300), x, y, .03, t)
    q.done()


def hole():
    """What is left of the pump and the manhole: a crater through asphalt, gravel and clay into the sewer. Its middle is at the origin, the street at 0 and the bottom at -4."""
    q = Place('sewerhole1'); rnd.seed(520); n = 44; T = [math.tau * i / n for i in range(n)]; rag = lambda t, h, s: s * perlin.noise(V((math.cos(t) * 2.4, math.sin(t) * 2.4, h * 1.7)))
    def ring(k, h, s=0.0): return [V((*rim(t, k + rag(t, h, s)), h + (rag(t, h + 9, s) * 1.6 if h < -.3 else 0))) for t in T]
    def band(rows, mat, tint, metres=2.4):
        v = [p for r in rows for p in r]; q.add(tint, mesh(v, [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j)[::-1] for i in range(len(rows) - 1) for j in range(n)], mat, metres))
    # Seen from inside, so everything faces the middle. Each layer juts out over the one below.
    band([ring(1.012, .012), ring(.985, .004), ring(.97, -.2)], surface('worn_asphalt'), (.62, .6, .58)); band([ring(.97, -.2), ring(1.07, -.24)], surface('worn_asphalt'), (.2, .2, .2))
    band([ring(1.05, -.2), ring(1.0, -.45, .08), ring(1.05, -.62, .08)], surface('rocks_ground_02'), (.62, .56, .5), 1.4)
    band([ring(1.05, -.6, .08), ring(1.0, -.95, .14), ring(1.05, -1.3, .14), ring(1.1, -1.65, .1)], surface('brown_mud'), lambda x, y, z: tuple(c * (1 + z * .1) for c in (.86, .62, .44)), 1.8)
    # The sewer runs from left to right below: brick walls, two ledges and the water between them, which the game draws.
    # It lies further back than the hole, because the camera looks in at a slant.
    brick, stone = surface('mixed_brick_wall'), surface('concrete_layers_02'); L, W, F, B, R, U = 6.4, 2.0, -4.0, 2.05, .85, -1.5; wet = lambda x, y, z: tuple(c * (.55 + .45 * min(1, max(0, (z - F) / 1.2))) for c in (.72, .68, .58))
    q.add(wet, face([(-L, B + W, F), (L, B + W, F), (L, B + W, U), (-L, B + W, U)], brick, 2.0, cell=.7), face([(L, B - W - .6, F), (-L, B - W - .6, F), (-L, B - W - .6, U), (L, B - W - .6, U)], brick, 2.0, cell=.7))
    q.add((.03, .03, .03), *[face([(s * L, B + s * W * 1.4, F - .5), (s * L, B - s * W * 1.4, F - .5), (s * L, B - s * W * 1.4, U), (s * L, B + s * W * 1.4, U)], stone) for s in (1, -1)])
    q.add((.95, .92, .82), face([(-L, B + R, F), (L, B + R, F), (L, B + W, F), (-L, B + W, F)], stone, cell=1.2), face([(-L, B - W - .6, F), (L, B - W - .6, F), (L, B - R, F), (-L, B - R, F)], stone, cell=1.2)); q.add((.5, .52, .42), face([(-L, B + R, F - .5), (L, B + R, F - .5), (L, B + R, F), (-L, B + R, F)], stone), face([(-L, B - R, F - .55), (L, B - R, F - .55), (L, B + R, F - .55), (-L, B + R, F - .55)], stone))
    # Slabs of the street, all of them on the bottom: on the ledges, against the back wall and in the water. Nothing may hang over the hole.
    tar, iron = surface('worn_asphalt'), surface('rusty_metal_02', 256)
    def slab(x, y, z, w, d, rx, ry, rz, h=.2):
        c = [(-w / 2, -d / 2), (w * .4, -d / 2 * 1.1), (w / 2, d * .3), (-w * .1, d / 2), (-w / 2 * 1.1, d * .2)]; m = [face([(*p, h / 2) for p in c], tar, 2.4), face([(*p, -h / 2) for p in c[::-1]], stone, 2.4)] + [face([(*c[i], -h / 2), (*c[(i + 1) % 5], -h / 2), (*c[(i + 1) % 5], h / 2), (*c[i], h / 2)], stone) for i in range(5)]
        M = Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.radians(rz), 4, 'Z') @ Matrix.Rotation(math.radians(ry), 4, 'Y') @ Matrix.Rotation(math.radians(rx), 4, 'X'); q.add((.62, .6, .57), *[moved(k, M) for k in m])
    for s in ((-2.7, .4, -3.85, 1.3, 1.1, 6, 5, 10), (2.3, 3.5, -3.82, 1.2, 1.1, -8, 7, -20), (-.5, 3.72, -3.62, 1.5, .9, 58, 0, 4), (-1.9, 3.3, -3.8, 1.3, 1.0, 14, 10, 40), (2.6, .7, -3.8, 1.3, 1.1, -10, 9, 110), (.9, 1.5, -4.1, 1.2, .8, 12, -24, 70)): slab(*s)
    q.add((.55, .3, .18), *[rod([(*rim(t, 1.0), -.12), (*rim(t, .9), -.14 + rnd.uniform(-.05, .1)), (*rim(t, rnd.uniform(.72, .82)), -.3 - rnd.uniform(0, .5))], .013, iron, 5) for t in np.arange(.1, 6.2, .37)])
    # The pump's feed line, torn off, a drain that still drips, and the rungs that led down from the manhole.
    q.add((.5, .48, .44), rod([(-3.3, .3, -.75), (-2.5, .2, -.78), (-1.95, .15, -1.05)], .07, iron, 9), rod([(-3.3, -.2, -.85), (-2.6, -.2, -.88)], .05, iron, 8)); q.add((.6, .46, .4), rod([(2.0, 2.6, -1.05), (1.9, 1.75, -1.1)], .2, stone, 12)); q.add((.02, .02, .02), rod([(1.9, 1.76, -1.1), (1.9, 1.74, -1.1)], .165, stone, 12))
    q.add((.5, .3, .2), *[rod([(1.35, B + W, z), (1.35, B + W - .2, z), (1.8, B + W - .2, z), (1.8, B + W, z)], .025, iron, 5) for z in np.arange(-3.8, -1.6, .3)])
    for x, y, r in [(rnd.uniform(-3, 3), rnd.uniform(.2, 3.9), rnd.uniform(.1, .28)) for _ in range(30)]:
        from town import lumped
        q.add((.6, .55, .5), moved(lumped(x, y, r), Matrix.Translation((0, 0, F - (.45 if abs(y - B) < R else 0)))))
    q.done()


def build(): store(); hole()
