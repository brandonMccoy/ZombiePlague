"""What stands and lies about in the streets of the great city. Made by art/city.py. Footprints match src/data/props.ts."""
import math
import numpy as np
from mathutils import Matrix, Vector as V, noise as perlin

from scans import piece, scale_to
from blockers import lump, mesh, mound, rnd, rod, surface
from town import Place, beam, block, dirty, face, moved, pane, small
from town import lathe as spin

R, tau = math.radians, math.tau
IRON, CHROME, DARK, WHITE = (.3, .3, .32), (.72, .73, .75), (.07, .07, .075), (.86, .86, .84)
plate = lambda: surface('metal_plate', 256)
rust = lambda: surface('rusty_metal_02', 256)
granite = lambda: surface('granite_tile_03')


class Thing(Place):
    def bars(self, tint, mat, *boxes): self.add(tint, *[m for b in boxes for m in block(*b, mat, under=True)])

    def turned(self, tint, x, y, profile, sides=16, mat=None):
        """A round thing standing at x, y out of (height, radius) pairs."""
        self.add(tint, moved(spin(profile[::-1], mat or plate(), sides), Matrix.Translation((x, y, 0)) @ Matrix.Rotation(R(-90), 4, 'Y')))

    def tilted(self, tint, mat, box, where, turn=(0, 0, 0)):
        """A box lying anywhere. `turn` in degrees about x, y and z."""
        M = Matrix.Translation(where) @ Matrix.Rotation(R(turn[2]), 4, 'Z') @ Matrix.Rotation(R(turn[1]), 4, 'Y') @ Matrix.Rotation(R(turn[0]), 4, 'X')
        w, d, h = box; self.add(tint, *[moved(m, M) for m in block(-w / 2, w / 2, -d / 2, d / 2, -h / 2, h / 2, mat, under=True)])

    def papers(self, n, w, d, tint=(.8, .78, .7)):
        self.add(tint, *[moved(face([(-.11, -.15, 0), (.11, -.15, 0), (.11, .15, .01), (-.11, .15, 0)], surface('concrete_wall_003', 256)), Matrix.Translation((rnd.uniform(-w / 2, w / 2), rnd.uniform(-d / 2, d / 2), .012 + rnd.random() * .01)) @ Matrix.Rotation(rnd.uniform(0, tau), 4, 'Z')) for _ in range(n)])


def openmanhole():
    """The way up. The cover lies beside it."""
    q = Thing('openmanhole1'); q.add((.01, .01, .012), face([(math.cos(a) * .44 - .3, math.sin(a) * .44, .012) for a in np.linspace(0, tau, 25)[:-1]], surface('concrete_wall_003', 256)))
    q.add((.34, .33, .32), *[beam((math.cos(a) * .47 - .3, math.sin(a) * .47, .015), (math.cos(a + .27) * .47 - .3, math.sin(a + .27) * .47, .015), .1, .05, rust()) for a in np.arange(0, tau, tau / 24)])
    lid = small('water_manhole_cover', 500); q.put(lid, .62, .16, .05, 24, scale_to(lid, .88, .88), (.7, .7, .7), (0, 4)); q.done()


def busstop(n):
    """A shelter of glass. The game puts paper ads in its end and its back."""
    q = Thing(f'busstop{n}'); m = plate(); y = .6
    for x in (-1.85, 0, 1.85): q.bars(IRON, m, (x - .05, x + .05, y - .05, y + .05, 0, 2.5))
    q.bars(IRON, m, (-1.9, -1.8, -.65, -.55, 0, 2.5), (-2, 2, -.8, .72, 2.5, 2.62), (-1.85, 1.85, y - .03, y + .03, .28, .36), (-1.85, 1.85, y - .03, y + .03, 2.36, 2.44)); q.bars((.62, .06, .05), m, (-2.02, 2.02, -.84, -.78, 2.44, 2.68))
    # The case for a paper ad, at the end nearest the player's way.
    q.bars(DARK, m, (1.78, 1.92, -.68, .55, .25, 2.35))
    glass = pane('glazed'); q.add((1, 1, 1), face([(-1.8, y, .36), (-.05, y, .36), (-.05, y, 2.36), (-1.8, y, 2.36)], glass, 4))
    if n == 1: q.add((1, 1, 1), face([(-1.85, .55, .36), (-1.85, -.55, .36), (-1.85, -.55, 2.36), (-1.85, .55, 2.36)], glass, 4))
    q.bars((.5, .5, .5), m, (-1.6, 1.5, .1, .5, .44, .49), (-1.3, -1.24, .2, .4, 0, .44), (1.1, 1.16, .2, .4, 0, .44)); q.add(CHROME, *[rod([(x, .12, .5), (x, .12, .68), (x, .46, .68), (x, .46, .5)], .015, m, 5) for x in (-.6, .5)])
    q.add((.45, .55, .53), *[moved(face([(0, 0, .015), (s, 0, .015), (s * .3, s * .8, .015)], m), Matrix.Translation((rnd.uniform(.1, 1.7), rnd.uniform(-.7, .5), 0)) @ Matrix.Rotation(rnd.uniform(0, tau), 4, 'Z')) for s in [rnd.uniform(.04, .16) for _ in range(30)]])
    q.put(small('trashbag', 260), -1.45, .1, 0, 40, .9); q.papers(4, 3.4, 1.2); q.done()


def newsstand(n):
    q = Thing(f'newsstand{n}'); m = plate(); green = ((.1, .24, .17), (.16, .17, .2))[n - 1]; tint = dirty(green, 0, 1.6, .6, n)
    q.bars(tint, m, (-1.4, 1.4, .8, .88, 0, 2.5), (-1.4, -1.32, -.5, .8, 0, 2.5), (1.32, 1.4, -.5, .8, 0, 2.5), (-1.32, 1.32, -.5, -.42, 0, .95), (-1.32, 1.32, -.95, -.1, .95, 1.02))
    q.add(green, face([(-1.6, -1.05, 2.42), (1.6, -1.05, 2.42), (1.5, 1, 2.72), (-1.5, 1, 2.72)], m), face([(-1.6, -1.05, 2.42), (-1.5, 1, 2.72), (1.5, 1, 2.72), (1.6, -1.05, 2.42)], m)); q.bars(green, m, (-1.62, 1.62, -1.08, -1.0, 2.3, 2.62)); q.bars((.95, .8, .5), m, (-.9, .9, -.2, -.1, 2.36, 2.4))
    # Magazines in rows, some gone, and drinks.
    ink = ((.7, .1, .1), (.85, .75, .2), (.15, .3, .6), (.8, .8, .78), (.1, .45, .4), (.7, .3, .5), (.08, .08, .09), (.85, .5, .15))
    for row in range(4):
        for i in range(9):
            if rnd.random() < .78: q.tilted(ink[rnd.randrange(8)], surface('plywood', 256), (.23, .02, .3), (-1.12 + i * .28, .74 - row * .02, 1.2 + row * .33), (-8, 0, rnd.uniform(-3, 3)))
    for i in range(8):
        if rnd.random() < .7: h = rnd.uniform(.03, .16); q.bars((.72, .7, .64), surface('concrete_wall_003', 256), (-1.2 + i * .31, -.95 + i * .31, -.86, -.5, 1.02, 1.02 + h))
    q.put(small('CashRegister_01', 500), .9, -.3, 1.02, 160, .8); q.papers(12, 2.9, 1.9); q.done()


def newsbox():
    q = Thing('newsbox1'); m = plate()
    for i, c in enumerate(((.62, .08, .06), (.07, .2, .46), (.75, .6, .08))):
        x = -.56 + i * .56; tint = dirty(c, 0, .9, .55, i); lean = (0, 0, -6)[i]
        q.tilted(tint, m, (.46, .42, .62), (x, 0, .8), (0, lean, rnd.uniform(-7, 7))); q.bars(DARK, m, (x - .05, x + .05, -.05, .05, 0, .5), (x - .2, x + .2, -.18, .18, 0, .05)); q.tilted((.78, .76, .7), surface('concrete_wall_003', 256), (.34, .02, .32), (x, -.215, .86), (0, lean, 0)); q.tilted(tint, m, (.3, .16, .2), (x - .04, .06, 1.18), (0, lean, 0))
    q.papers(6, 1.6, .9); q.done()


def trashcan():
    q = Thing('trashcan1'); q.turned((.1, .2, .15), 0, 0, [(0, .24), (.04, .3), (.88, .33), (.94, .36), (.98, .33), (.98, .26), (.7, .25)]); q.add((.08, .15, .12), *[rod([(math.cos(a) * .315, math.sin(a) * .315, .1), (math.cos(a) * .345, math.sin(a) * .345, .86)], .016, plate(), 4) for a in np.arange(0, tau, tau / 14)]); q.put(small('trashbag', 260), 0, 0, .66, 20, .62); q.put(small('plastic_bottle_gallon', 160), .3, -.32, .08, 60, .8, (1, 1, 1), (90, 0)); q.papers(4, .9, .9); q.done()


def planter():
    q = Thing('planter1'); q.bars(dirty((.72, .7, .68), 0, .6, .6), granite(), (-1, 1, -.5, .5, 0, .55)); q.bars((.12, .09, .07), surface('brown_mud'), (-.88, .88, -.38, .38, .5, .57))
    for x, t in ((-.6, 0), (-.05, 120), (.55, 220)): q.put(small('shrub_03', 600), x, 0, .5, t, .62, (.75, .72, .5))
    q.put(small('can_rusted', 120), .85, -.4, .55); q.done()


def subway():
    """Stairs down behind railings, chained shut. The sign is the game's."""
    q = Thing('subway1'); m = plate(); green = dirty((.1, .26, .18), 0, 1.2, .6); q.bars((.55, .53, .5), granite(), (-2.5, 2.5, 1.1, 1.3, 0, .32), (-2.5, 2.5, -1.3, -1.1, 0, .32), (-2.5, -2.3, -1.1, 1.1, 0, .32))
    q.add((.01, .01, .012), face([(-2.3, -1.1, .02), (2.4, -1.1, .02), (2.4, 1.1, .02), (-2.3, 1.1, .02)], surface('concrete_wall_003', 256)))
    for i in range(6): q.bars(tuple(.42 * (1 - i * .16) for _ in range(3)), surface('concrete_wall_003', 256), (2.4 - (i + 1) * .34, 2.4 - i * .34, -1.1, 1.1, .02, .035))
    for y in (-1.2, 1.2): q.add(green, *[rod([(x, y, .3), (x, y, 1.15)], .018, m, 4) for x in np.arange(-2.4, 2.45, .16)], beam((-2.45, y, 1.17), (2.45, y, 1.17), .07, .06, m), beam((-2.45, y, .42), (2.45, y, .42), .05, .04, m))
    q.add(green, *[rod([(-2.4, y, .3), (-2.4, y, 1.15)], .018, m, 4) for y in np.arange(-1.1, 1.15, .16)], beam((-2.4, -1.2, 1.17), (-2.4, 1.2, 1.17), .07, .06, m)); q.bars(green, m, *[(2.36, 2.52, y - .08, y + .08, 0, 2.7) for y in (-1.2, 1.2)], (2.36, 2.5, -1.3, 1.3, 2.25, 2.8))
    for y in (-1.2, 1.2): q.turned((.95, .8, .45), 2.44, y, [(2.7, .05), (2.74, .15), (2.86, .19), (2.98, .15), (3.03, .02)], 12)
    q.add((.42, .4, .38), *[rod([(2.42, y, .1), (2.42, y, 2.2)], .016, rust(), 4) for y in np.arange(-1.05, 1.1, .14)], *[beam((2.42, -1.1, z), (2.42, 1.1, z), .04, .04, rust()) for z in (.12, 1.1, 2.2)]); q.put(small('trashbag', 260), 2.1, -.5, 0, 0, .9); q.papers(8, 4, 1.8); q.done()


def adkiosk():
    q = Thing('adkiosk1'); m = plate(); q.bars(DARK, m, (-.62, .62, -.16, .16, .18, 2.62), (-.5, .5, -.12, .12, 0, .18)); q.bars(CHROME, m, (-.65, .65, -.19, .19, 2.62, 2.7), (-.65, .65, -.19, .19, .14, .2)); q.done()


def steampipe():
    q = Thing('steampipe1'); q.turned(lambda x, y, z: (.85, .3, .06) if int(z / .32) % 2 else (.84, .82, .78), 0, 0, [(0, .42), (.06, .42), (.08, .3), *[(z, .3) for z in np.arange(.16, 2.2, .16)], (2.2, .33), (2.28, .33), (2.28, .26), (1.9, .25)], 18); q.add((.02, .02, .02), face([(math.cos(a) * .25, math.sin(a) * .25, 2.0) for a in np.linspace(0, tau, 13)[:-1]], plate())); q.put(small('trashbag', 260), .1, .5, 0, 80, .6); q.done()


def trafficlight():
    """The arm reaches along +x. The lamps are the game's."""
    q = Thing('trafficlight1'); m = plate(); steel = (.24, .26, .25); q.turned(steel, 0, 0, [(0, .17), (.35, .17), (.42, .09), (5.4, .07)], 10); q.add(steel, rod([(0, 0, 5.0), (1.2, 0, 5.35), (3.4, 0, 5.45)], .045, m, 7)); yellow = (.72, .5, .06)
    for x, z, y in ((2.9, 4.45, 0), (0, 2.5, -.2)): q.bars(yellow, m, (x - .17, x + .17, y - .13, y + .13, z, z + .95)); q.add(DARK, *[moved(spin([(0, .13), (.16, .13)], m, 10), Matrix.Translation((x, y - .13, z + .16 + i * .31)) @ Matrix.Rotation(R(-90), 4, 'Z')) for i in range(3)])
    q.bars((.5, .5, .48), m, (-.13, .13, -.3, -.12, 1.1, 1.5)); q.done()


def cafeset():
    q = Thing('cafeset1'); s = piece('outdoor_table_chair_set_01', tris=1400, size=256); k = .86 / s['size'][2]; q.put(s, 0, 0, 0, 0, (k, k, k)); m = surface('dirty_carpet'); q.add((.5, .07, .06), *[face([(math.cos(a) * .95 + .5, math.sin(a) * .95 + .45, .1 + .5 * max(0, math.sin(a))), (math.cos(b) * .95 + .5, math.sin(b) * .95 + .45, .1 + .5 * max(0, math.sin(b))), (.5, .45, .55)], m) for a, b in [(tau * i / 8, tau * (i + 1) / 8) for i in range(8)]]); q.add((.6, .5, .36), rod([(.5, .45, .55), (-.2, .9, 1.1)], .025, plate(), 6)); q.done()


def luggage():
    q = Thing('luggage1'); case = small('vintage_suitcase', 500); q.put(case, -.4, .15, 0, 25, 1.1); q.put(case, .1, -.3, .0, 100, .95, (.6, .7, .9)); hard = plate()
    for (x, y, t), c in zip(((.5, .25, 30), (.62, -.32, -50)), ((.08, .24, .3), (.55, .12, .1))): q.tilted(c, hard, (.44, .68, .26), (x, y, .14), (0, 0, t)); q.tilted(CHROME, hard, (.3, .3, .02), (x + math.sin(R(-t)) * .45, y + math.cos(R(t)) * .45, .14), (0, 0, t))
    cloth = surface('dirty_carpet', 256)
    for i, c in enumerate(((.5, .12, .12), (.16, .24, .44), (.7, .66, .58), (.2, .2, .22))): q.add(c, moved(mound(.6, .4, .1, cloth, .8, i + 3), Matrix.Translation((rnd.uniform(-.6, .5), rnd.uniform(-.5, .4), .01)) @ Matrix.Rotation(rnd.uniform(0, 6), 4, 'Z')))
    q.done()


def shoppingbags():
    q = Thing('shoppingbags1'); m = surface('concrete_wall_003', 256)
    for (x, y, t, tip), c in zip(((-.25, .1, 10, 0), (.1, .2, -20, 0), (.3, -.15, 40, 90), (-.1, -.25, 75, 90)), ((.05, .05, .055), (.03, .3, .28), (.75, .42, .1), (.86, .84, .8))):
        h = rnd.uniform(.34, .46); M = Matrix.Translation((x, y, 0 if not tip else .09)) @ Matrix.Rotation(R(t), 4, 'Z') @ Matrix.Rotation(R(tip), 4, 'X'); w = .17; d = .08
        q.add(c, *[moved(k, M) for a, b in (((-w, -d), (w, -d)), ((w, -d), (w, d)), ((w, d), (-w, d)), ((-w, d), (-w, -d))) for k in (face([(*a, 0), (*b, 0), (*b, h), (*a, h)], m), face([(*a, h), (*b, h), (*b, 0), (*a, 0)], m))]); q.add(c, *[moved(rod([(-.07, s, h - .02), (-.04, s, h + .14), (.04, s, h + .14), (.07, s, h - .02)], .007, m, 4), M) for s in (-d, d)])
    q.add((.86, .8, .82), *[moved(lump(.2, .16, .1, m), Matrix.Translation((rnd.uniform(-.4, .4), rnd.uniform(-.3, .3), .01))) for i in range(4)]); q.done()


def frames(q, x0, x1, y0, y1, levels, M=Matrix(), decks=True, bent=0.0):
    """Scaffolding between x0 and x1."""
    m, wood = plate(), surface('weathered_planks'); xs = np.linspace(x0, x1, max(2, round((x1 - x0) / 2) + 1)); top = levels * 2 + 1; j = lambda: rnd.uniform(-bent, bent); tubes = []
    for x in xs:
        for y in (y0, y1): tubes.append(rod([(x, y, 0), (x + j(), y + j(), top / 2), (x + j(), y + j(), top)], .03, m, 6))
        tubes += [rod([(x, y0, z), (x, y1, z)], .025, m, 5) for z in np.arange(2, top, 2)]
    for z in np.arange(2, top + .1, 1): tubes += [rod([(x0, y, z), (x1, y, z)], .025, m, 5) for y in ((y0, y1) if z % 2 == 0 else (y1,) if z > 2 else ())]
    tubes += [rod([(xs[i], y1, k * 2 + .1), (xs[i + 1], y1, k * 2 + 2)], .022, m, 5) for k in range(levels) for i in range(len(xs) - 1) if (i + k) % 2 == 0]; q.add((.55, .55, .54), *[moved(t, M) for t in tubes])
    if decks: q.add((.7, .62, .5), *[moved(k, M) for l in range(1, levels + 1) for i in range(3) for k in block(x0 - .15, x1 + .15 - rnd.choice((0, 0, 1.4)), y0 + .05 + i * (y1 - y0) / 3, y0 + (i + .92) * (y1 - y0) / 3, l * 2 + .03, l * 2 + .08, wood, under=True)])


def scaffold():
    from city import net
    q = Thing('scaffold1'); frames(q, -2.9, 2.9, -.8, .8, 3); q.add((1, 1, 1), face([(-2.9, .84, 2.2), (.9, .84, 2.2), (.9, .84, 6.8), (-2.9, .84, 6.8)], net(), 2.4, cell=.6, bend=lambda p: p + V((0, .16 * math.sin(p.x * 2) * math.sin(p.z * 1.3), 0)))); lad = small('ladder_sectioned_01', 400); q.put(lad, 2.2, -.55, .0, 0, scale_to(lad, None, None, 4.2), (1, 1, 1), (-6, 0))
    for x, z in ((-1.6, 2.1), (.4, 4.1)): q.put(small('wooden_bucket_01', 200), x, 0, z)
    q.put(small('cement_bag', 300), -.6, .1, 2.09, 30); q.done()


def hoarding():
    q = Thing('hoarding1'); osb = surface('oriented_strand_board'); tint = dirty((.16, .32, .5), 0, 2, .6)
    q.bars(tint, osb, *[(x - .995, x + .995, -.03, .01, .06, 2.5) for x in (-2, 0, 2)]); q.add((.6, .48, .32), *[beam((-3, .07, z), (3, .07, z), .1, .06, surface('weathered_planks')) for z in (.5, 2.1)], *[beam((x, .08, 0), (x, .08, 2.6), .09, .09, surface('weathered_planks')) for x in (-2.95, -1, 1, 2.95)]); q.done()


def ibeams():
    q = Thing('ibeams1'); m = rust()
    for i, (y, z, t) in enumerate(((-.45, .16, 0), (0, .16, 1), (.45, .16, -1), (-.2, .5, 2), (.28, .5, -3))):
        M = Matrix.Translation((0, y, z)) @ Matrix.Rotation(R(t), 4, 'Z'); q.add((.62, .3, .18), *[moved(k, M) for b in ((-2.45, 2.45, -.15, .15, -.15, -.12), (-2.45, 2.45, -.15, .15, .12, .15), (-2.45, 2.45, -.015, .015, -.12, .12)) for k in block(*b, m, under=True)])
    q.add((.6, .5, .36), *[beam((x, -.65, .0), (x, .65, .0), .12, .1, surface('weathered_planks')) for x in (-1.6, 1.6)]); q.done()


def portaloo(n):
    q = Thing(f'portaloo{n}'); m = plate(); c = ((.08, .3, .42), (.12, .4, .3))[n - 1]; tint = dirty(c, 0, 1.4, .6, n); q.bars(tint, m, (-.55, .55, -.5, .55, .1, 2.15)); q.bars(DARK, m, (-.6, .6, -.6, .6, 0, .12)); q.bars((.82, .84, .84), m, (-.6, .6, -.57, .6, 2.15, 2.24), (-.45, .45, -.42, .45, 2.24, 2.36)); q.bars(tuple(v * 1.25 for v in c), m, (-.4, .4, -.54, -.5, .2, 2.05)); q.bars(DARK, m, (.24, .34, -.57, -.54, 1.05, 1.25), (-.3, .3, -.545, -.54, 1.8, 1.95)); q.turned((.6, .62, .6), .42, .42, [(2.2, .05), (2.7, .05), (2.72, .08)], 8); q.done()


def bricks():
    q = Thing('bricks1'); m = surface('red_brick_03'); q.add((.6, .48, .34), *[beam((x, -.5, .07), (x, .5, .07), .1, .12, surface('weathered_planks')) for x in (-.6, 0, .6)]); q.bars((.86, .74, .68), m, (-.7, .7, -.5, .5, .13, .75), (-.7, .2, -.5, .5, .75, .95))
    q.add((.7, .34, .24), *[moved(k, Matrix.Translation((rnd.uniform(-.75, .75), rnd.choice((-1, 1)) * rnd.uniform(.5, .62), .05)) @ Matrix.Rotation(rnd.uniform(0, 3), 4, 'Z')) for _ in range(9) for k in block(-.11, .11, -.05, .05, -.04, .04, m)]); q.done()


def cone():
    q = Thing('cone1'); q.bars((.78, .24, .06), plate(), (-.21, .21, -.21, .21, 0, .04)); q.turned(lambda x, y, z: (.86, .84, .8) if .3 < z < .46 else (.86, .26, .05), 0, 0, [(.04, .16), (.29, .11), (.31, .106), (.45, .08), (.47, .076), (.7, .03), (.7, .0)], 14); q.done()


def floodlight():
    """Its lamps look along -y. What shines is the game's."""
    q = Thing('floodlight1'); m = plate(); yellow = (.7, .48, .06); gen = small('portable_generator', 900); q.put(gen, 0, .15, 0, 0, scale_to(gen, .95)); q.add(DARK, *[rod([(0, 0, .5), (math.cos(a) * .55, math.sin(a) * .55, .02)], .025, m, 5) for a in (.5, 2.6, 4.7)]); q.turned(yellow, 0, 0, [(.4, .05), (2.2, .05), (2.2, .035), (3.9, .035)], 8); q.bars(yellow, m, (-.75, .75, -.04, .04, 3.86, 3.94), (-.75, .75, -.04, .04, 3.36, 3.42))
    for x in (-.4, .4):
        for z in (3.45, 4.0): q.tilted(DARK, m, (.62, .16, .42), (x, -.12, z), (12, 0, 0))
    q.add(DARK, rod([(.05, .05, 3.6), (.2, .1, 2), (.1, .2, .5)], .012, m, 4)); q.done()


def quarantine():
    """A tent of the health service that was no help."""
    q = Thing('quarantine1'); cloth = surface('dirty_carpet'); m = plate(); white = dirty((.84, .85, .82), 0, 1.8, .55); x0, x1, y0, y1 = -2.4, 2.4, -1.9, 1.9; q.add(CHROME, *[rod([(x, y, 0), (x, y, 2.1), (x, 0, 3.0)], .035, m, 6) for x in (x0, 0, x1) for y in (y0, y1)], rod([(x0, 0, 3.0), (x1, 0, 3.0)], .035, m, 6))
    sag = lambda p: p + V((0, 0, -.13 * abs(math.sin(p.x * 1.31)) * (1 if p.z > 2 else 0) + perlin.noise(p) * .05)); q.add(white, *[face([(x0, s * y1, 2.1), (x1, s * y1, 2.1), (x1, 0, 3.05), (x0, 0, 3.05)][::s], cloth, cell=.5, bend=sag) for s in (1, -1)], *[face([(x0, s * y1, 2.1), (x1, s * y1, 2.1), (x1, 0, 3.0), (x0, 0, 3.0)][::-s], cloth) for s in (1, -1)])
    wave = lambda p: p + V((perlin.noise(p * 1.4) * .12, perlin.noise(p * 1.4 + V((5, 0, 0))) * .12, 0))
    for a, b in (((x0, y1), (x1, y1)), ((x1, y1), (x1, y0)), ((x0, y0), (x0, y1)), ((x0, y0), (-.9, y0))): q.add(white, face([(*a, 0), (*b, 0), (*b, 2.12), (*a, 2.12)], cloth, cell=.5, bend=wave), face([(*b, 0), (*a, 0), (*a, 2.12), (*b, 2.12)], cloth, cell=.5, bend=wave))
    for s in (x0, x1): q.add(white, face([(s, y0, 2.1), (s, y1, 2.1), (s, 0, 3.0)], cloth), face([(s, 0, 3.0), (s, y1, 2.1), (s, y0, 2.1)], cloth))
    bed = small('old_bed_frame', 700); q.put(bed, .9, -.6, 0, 90, scale_to(bed, None, 1.9), (.9, .9, .95)); q.put(small('medical_box', 300), -.4, -1.5, 0, 20); q.put(small('plastic_crate_01', 300), 1.9, -1.6, 0, 8); q.papers(10, 4, 3.4); q.done()


def crowdfence():
    q = Thing('crowdfence1'); m = plate(); q.add((.6, .61, .62), rod([(-1.15, 0, .1), (-1.15, 0, 1.0), (-1.05, 0, 1.08), (1.05, 0, 1.08), (1.15, 0, 1.0), (1.15, 0, .1)], .022, m, 6), rod([(-1.15, 0, .2), (1.15, 0, .2)], .02, m, 6), *[rod([(x, 0, .2), (x, 0, 1.08)], .009, m, 4) for x in np.linspace(-1.0, 1.0, 15)], *[rod([(x, -.24, .02), (x, 0, .12), (x, .24, .02)], .02, m, 5) for x in (-.85, .85)]); q.done()


def ticketbooth():
    q = Thing('ticketbooth1'); m = plate(); gold = (.72, .5, .2); coat = dirty((.4, .04, .05), 0, 1, .6); pts = [(-1.1, .9), (-1.1, -.4), (-.6, -.95), (.6, -.95), (1.1, -.4), (1.1, .9)]
    for a, b in zip(pts, pts[1:] + pts[:1]): q.add(coat, face([(*a, 0), (*b, 0), (*b, 1.05), (*a, 1.05)], m)); q.add((1, 1, 1), face([(*a, 1.05), (*b, 1.05), (*b, 2.25), (*a, 2.25)], pane('lit' if a[1] < 0 or b[1] < 0 else 'glazed'), 4)); q.add(gold, *[beam((*a, z), (*b, z), .1, .1, m) for z in (.05, 1.05, 2.25)], beam((*a, 0), (*a, 2.3), .09, .09, m))
    grow = [(x * 1.12, y * 1.12) for x, y in pts]; q.add(coat, *[face([(*a, 2.3), (*b, 2.3), (*b, 2.75), (*a, 2.75)], m) for a, b in zip(grow, grow[1:] + grow[:1])], face([(*p, 2.75) for p in grow], m)); q.turned(gold, 0, 0, [(2.75, .7), (2.85, .6), (3.05, .35), (3.2, .08), (3.4, .04), (3.45, 0)], 12); q.papers(14, 2.6, 2.4, (.85, .6, .5)); q.done()


def scaffoldfall():
    """Scaffolding that came down across the whole street."""
    q = Thing('scaffoldfall1'); T = lambda x, y, z, rx, ry, rz: Matrix.Translation((x, y, z)) @ Matrix.Rotation(R(rz), 4, 'Z') @ Matrix.Rotation(R(ry), 4, 'Y') @ Matrix.Rotation(R(rx), 4, 'X')
    frames(q, -2.4, 2.4, -.7, .7, 2, T(-4.6, .6, 0, 0, 58, 8), bent=.12); frames(q, -2, 2, -.7, .7, 2, T(4.7, 1.0, 0, 0, -62, -10), bent=.12); frames(q, -2, 2, -.6, .6, 1, T(.2, .4, .1, 74, 0, 4), bent=.1)
    wood = surface('weathered_planks'); q.add((.72, .6, .45), *[beam((x, y, .1 + rnd.random() * .5), (x + rnd.uniform(-2.4, 2.4), y + rnd.uniform(-1.6, 1.6), .2 + rnd.random() * 1.2), .24, .05, wood) for x, y in [(rnd.uniform(-4, 4), rnd.uniform(-1.6, 1.6)) for _ in range(20)]])
    q.add((.6, .58, .55), moved(mound(9.4, 4.2, 1.1, surface('rocks_ground_02'), 1.6, 5), Matrix.Translation((0, .2, 0)))); conc = surface('concrete_wall_006'); q.add((.62, .6, .57), *[moved(lump(rnd.uniform(.5, 1.5), rnd.uniform(.4, 1.1), rnd.uniform(.25, .6), conc), Matrix.Translation((rnd.uniform(-4.3, 4.3), rnd.uniform(-1.6, 1.6), rnd.uniform(.4, .9)))) for _ in range(18)])
    for _ in range(6): q.put(small('cement_bag', 260), rnd.uniform(-4, 4), rnd.uniform(-2.1, -1.4), .08, rnd.uniform(0, 180))
    from city import net
    q.add((1, 1, 1), face([(-3.4, -2.0, .15), (2.6, -2.2, .15), (3.2, .6, 1.7), (-2.8, .4, 1.9)], net(), 2.4, cell=.5, bend=lambda p: p + V((0, 0, perlin.noise(p * .9) * .5)))); q.done()


def screenfall():
    """A giant LED screen face up on the rubble. The game puts the picture on the plate (see src/assets/city.ts): its middle is at (0, -.3, 1.45), 8.4 by 3.6 m, tipped 52 degrees."""
    q = Thing('screenfall1'); m = plate(); q.tilted(DARK, m, (8.8, 4.0, .3), (0, -.18, 1.32), (52, 0, 0)); q.tilted(IRON, m, (9.0, .14, .36), (0, -1.42, -.24 + .1), (52, 0, 0))
    steel = rust(); q.add((.4, .3, .26), *[beam((x, .4, 0), (x + rnd.uniform(-.5, .5), 1.0, 2.7), .14, .14, steel) for x in (-3.8, -1.4, 1.2, 3.6)], *[beam((rnd.uniform(-4.6, 4.6), rnd.uniform(-.2, 1.7), .1), (rnd.uniform(-4.6, 4.6), rnd.uniform(.6, 1.7), rnd.uniform(.4, 1.6)), .12, .12, steel) for _ in range(12)])
    q.add((.6, .58, .55), moved(mound(9.6, 3.2, 1.0, surface('rocks_ground_02'), 1.6, 8), Matrix.Translation((0, .55, 0)))); conc = surface('concrete_wall_006'); q.add((.62, .6, .57), *[moved(lump(rnd.uniform(.4, 1.3), rnd.uniform(.4, .9), rnd.uniform(.25, .6), conc), Matrix.Translation((x, y, .25))) for x, y in [(rnd.choice((-1, 1)) * rnd.uniform(3.9, 4.6), rnd.uniform(-1.2, 1.4)) for _ in range(9)] + [(rnd.uniform(-4, 4), rnd.uniform(1.1, 1.7)) for _ in range(9)]])
    q.add(DARK, *[rod([(x, .6, 2.5), (x + .3, 1.2, 1.5), (x + rnd.uniform(-.8, .8), 1.7, .05)], .03, m, 5) for x in (-3, -2.6, .4, 2.8)]); q.add((.05, .05, .06), *[moved(k, Matrix.Translation((rnd.uniform(-4.4, 4.4), rnd.uniform(-1.95, -1.6), .06)) @ Matrix.Rotation(rnd.uniform(0, 3), 4, 'Z')) for _ in range(10) for k in block(-.2, .2, -.14, .14, -.03, .03, m)]); q.done()


def both(make, n=2): return lambda: [make(i) for i in range(1, n + 1)]


THINGS = dict(openmanhole=openmanhole, busstop=both(busstop), newsstand=both(newsstand), newsbox=newsbox, trashcan=trashcan, planter=planter, subway=subway, adkiosk=adkiosk, steampipe=steampipe, trafficlight=trafficlight, cafeset=cafeset, luggage=luggage, shoppingbags=shoppingbags,
              scaffold=scaffold, hoarding=hoarding, ibeams=ibeams, portaloo=both(portaloo), bricks=bricks, cone=cone, floodlight=floodlight, quarantine=quarantine, crowdfence=crowdfence, ticketbooth=ticketbooth, scaffoldfall=scaffoldfall, screenfall=screenfall)
