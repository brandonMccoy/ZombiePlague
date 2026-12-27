"""The network's plaza at the end of level 6: the studio, light towers, the camera crane, the news desk and the gates. Made by art/city.py, put together in src/assets/plaza.ts.
Measured like PLAZA in src/data/anchor.ts: the middle of the studio window on the ground is the origin, its front faces -y."""
import math
import numpy as np
from mathutils import Matrix, Vector as V

from blockers import lump, mound, rnd, rod, surface
from town import beam, block, dirty, face, moved, pane, small
from citythings import CHROME, DARK, IRON, Thing, plate, rust

R, tau = math.radians, math.tau
RED = (.42, .03, .035)
wall = lambda: surface('concrete_tile_facade')


def studio():
    """The front from x -18 to 13.5, with the window from -5 to 5, and 5 m of studio behind it that has no ceiling."""
    q = Thing('studio1'); m = plate(); w = wall(); stone = surface('granite_tile_03'); x0, x1, z = -18, 13.5, 12; tint = dirty((.62, .62, .68), 0, 3, .6)
    q.bars(tint, w, (x0, -5.3, .3, 1.2, 0, z), (5.3, x1, .3, 1.2, 0, z), (-5.3, 5.3, .3, 1.2, 4.2, z)); q.bars(DARK, m, (-5.3, 5.3, 0, .5, 3.82, 4.2)); q.bars((.5, .48, .46), stone, (-5.4, 5.4, -.12, .4, 0, .5)); q.bars(CHROME, m, (-5.4, 5.4, -.15, .06, .44, .5), (-5.1, -4.98, -.06, .2, .5, 3.82), (4.98, 5.1, -.06, .2, .5, 3.82))
    # Glass on both sides, piers between it, and a band of the network's red along the top.
    for a, b in ((-17.6, -14.4), (-13.8, -10.2), (-9.6, -6), (6, 9.4), (10, 13.1)):
        kind = 'lit' if a in (-13.8, 6) else 'glazed'; q.add((1, 1, 1), face([(a, .2, .4), (b, .2, .4), (b, .2, 3.5), (a, .2, 3.5)], pane(kind), 4), face([(a, .2, 4.9), (b, .2, 4.9), (b, .2, 10.4), (a, .2, 10.4)], pane('glazed'), 4)); n = round((b - a) / 1.2)
        q.add(IRON, *[beam((x, .14, .4), (x, .14, 3.5), .07, .09, m) for x in np.linspace(a, b, n + 1)], *[beam((x, .14, 4.9), (x, .14, 10.4), .06, .08, m) for x in np.linspace(a, b, n + 1)], *[beam((a, .14, h), (b, .14, h), .08, .08, m) for h in (.4, 2.6, 3.5, 4.9, 6.7, 8.5, 10.4)])
    q.bars(dirty((.5, .48, .46), 0, 3, .6), stone, *[(c - .3, c + .3, -.1, .35, 0, 11.4) for c in (-17.7, -14.1, -9.9, -5.7, 5.7, 9.7, 13.2)]); q.bars(RED, m, (x0, -6.4, -.05, .35, 3.7, 4.6), (6.4, x1, -.05, .35, 3.7, 4.6), (x0, x1, -.16, .4, 11.2, 11.9)); q.bars(CHROME, m, (x0, -6.4, -.09, .35, 3.62, 3.7), (6.4, x1, -.09, .35, 3.62, 3.7), (x0, x1, -.2, .4, 11.12, 11.2), (x0, x1, -.2, .4, 11.9, 12.0))
    # The frame of the giant screen, and the arms that hold it out from the wall: its foot is 0.05 m from the front, its head 0.65 m.
    lean = lambda h: -.05 - .6 * (h - 4.0) / 5.4; q.add(DARK, *[beam((x, lean(4.0) + .12, 4.0), (x, lean(9.4) + .12, 9.45), .22, .3, m) for x in (-6.1, 6.1)], *[beam((-6.2, lean(h) + .12, h), (6.2, lean(h) + .12, h), .3, .16, m) for h in (3.96, 9.46)], face([(-6, lean(4) + .1, 4), (6, lean(4) + .1, 4), (6, lean(9.4) + .1, 9.4), (-6, lean(9.4) + .1, 9.4)], m)); q.add(IRON, *[beam((x, lean(9.2) + .2, 9.2), (x, .4, 10), .1, .1, m) for x in (-5, -1.7, 1.7, 5)])
    # The studio: a shining floor, a step, walls of dark felt, a rail with lamps and two dead cameras that look at him.
    q.add((.16, .15, .17), face([(-5.2, .05, .5), (5.2, .05, .5), (5.2, 5.2, .5), (-5.2, 5.2, .5)], surface('granite_tile'), 2.4)); q.bars((.1, .1, .14), surface('dirty_carpet'), (-5.3, -5.1, .4, 5.2, .5, 4.0), (5.1, 5.3, .4, 5.2, .5, 4.0), (-5.3, 5.3, 5.0, 5.2, .5, 4.0)); q.bars((.12, .12, .16), m, (-2.3, 2.3, .5, 2.9, .5, .58)); q.bars(CHROME, m, (-2.32, 2.32, .47, .52, .5, .58))
    q.add(DARK, rod([(-4.9, .7, .5), (-4.9, .7, 2.72), (4.9, .7, 2.72), (4.9, .7, .5)], .035, m, 7), *[rod([(x, .7, 2.72), (x, .7, 2.46)], .03, m, 6) for x in (-3.9, -1.5, 1.5, 3.9)])
    # His dressing table at the back: a mirror, brushes, and cans of hair spray, mostly empty.
    q.bars((.72, .7, .68), surface('concrete_wall_003', 256), (2.6, 4.7, 4.2, 4.9, 1.2, 1.27)); q.bars((.2, .16, .14), surface('plywood', 256), (2.65, 2.75, 4.25, 4.85, .5, 1.2), (4.55, 4.65, 4.25, 4.85, .5, 1.2)); q.bars((.62, .5, .24), m, (2.7, 4.6, 4.9, 4.97, 1.4, 2.7)); q.add((.55, .62, .7), face([(2.78, 4.89, 1.48), (4.52, 4.89, 1.48), (4.52, 4.89, 2.62), (2.78, 4.89, 2.62)], m))
    for i in range(9): x = 2.8 + i * .2; q.turned(((.75, .2, .5), (.8, .7, .3), (.6, .62, .66))[i % 3], x, 4.45 + .12 * math.sin(i * 2), [(1.27, .035), (1.45, .035), (1.48, .018), (1.51, .018), (1.51, 0)], 8)
    for i in range(12): q.tilted(((.75, .2, .5), (.8, .7, .3), (.6, .62, .66))[i % 3], m, (.2, .06, .06), (rnd.uniform(1.6, 4.8), rnd.uniform(3, 4.1), .53), (0, 0, rnd.uniform(0, 180)))
    for x, t in ((-4.0, 30), (4.2, -35)): q.turned(DARK, x, 1.7, [(.5, .3), (.56, .3), (.6, .06), (1.7, .05)], 10); q.tilted(DARK, m, (.3, .62, .34), (x, 1.75, 1.88), (0, 0, t)); q.tilted((.16, .16, .18), m, (.4, .3, .28), (x - math.sin(R(t)) * -.2, 2.1, 1.98), (0, 0, t))
    q.papers(16, 8, 3); q.parts[-1]['m'] = Matrix.Translation((0, 2.6, .5)); q.done()


def tower():
    """A light tower, 8.5 m: a slim mast of steel with lamps on every side. The lamps' glass is the game's."""
    q = Thing('lighttower1'); m = plate(); grey = (.5, .52, .54); s = .2
    q.add(grey, *[rod([(a * s, b * s, .1), (a * s * .8, b * s * .8, 8.3)], .032, m, 6) for a in (-1, 1) for b in (-1, 1)]); h = .2; i = 0
    while h < 7.6:
        k = s * (1 - .2 * h / 8.3); c = [(-k, -k), (k, -k), (k, k), (-k, k)]
        q.add(grey, *[rod([(*c[j], h), (*c[(j + 1) % 4], h + .62 if (i + j) % 2 else h)], .016, m, 4) for j in range(4)], *[rod([(*c[(j + 1) % 4], h), (*c[j], h + .62)], .016, m, 4) for j in range(4) if (i + j) % 2 == 0]); h += .62; i += 1
    q.bars(DARK, m, (-.55, .55, -.55, .55, 0, .12)); q.add(DARK, *[beam((a * .5, b * .5, .1), (a * .18, b * .18, 1.1), .06, .06, m) for a in (-1, 1) for b in (-1, 1)]); q.bars((.62, .06, .06), m, (-.3, .3, -.3, .3, .12, .5)); q.bars(IRON, m, (-1.0, 1.0, -.05, .05, 7.35, 7.45), (-1.0, 1.0, -.05, .05, 8.2, 8.3), (-.05, .05, -.6, .6, 7.35, 7.45))
    for x in (-.68, 0, .68):
        for z in (7.62, 8.12): q.tilted(DARK, m, (.6, .22, .42), (x, -.18, z), (14, 0, 0)); q.tilted(DARK, m, (.6, .22, .42), (x, .18, z), (-14, 0, 0))
    q.add(DARK, rod([(.16, .16, 7.4), (.2, .2, 4), (.16, .2, .4), (.7, .6, .04)], .022, m, 5)); q.done()
    p = Thing('towerstump1'); p.bars(DARK, m, (-.55, .55, -.55, .55, 0, .12)); p.add(grey, *[rod([(a * s, b * s, .1), (a * s * .97, b * s * .97, .5 + .3 * rnd.random()), (a * s + rnd.uniform(-.1, .2), b * s + rnd.uniform(-.1, .1), 1.0 + rnd.random() * .3)], .032, m, 6) for a in (-1, 1) for b in (-1, 1)]); p.add(DARK, *[beam((a * .5, b * .5, .1), (a * .2, b * .2, .8), .06, .06, m) for a in (-1, 1) for b in (-1, 1)]); p.done()


def crane():
    """A camera crane: its foot, and its arm by itself, with the joint in the origin and the camera 6.4 m along -y."""
    q = Thing('cranefoot1'); m = plate(); q.bars(DARK, m, (-.7, .7, -.7, .7, .18, .32), (-.35, .35, -.35, .35, .32, .7)); q.add((.55, .56, .58), rod([(0, 0, .6), (0, 0, 6)], .1, m, 10), *[rod([(a * .62, b * .62, .3), (0, 0, 2.2)], .035, m, 6) for a in (-1, 1) for b in (-1, 1)])
    for a in (-1, 1):
        for b in (-1, 1): q.add((.1, .1, .1), moved(rod([(-.07, 0, 0), (.07, 0, 0)], .17, surface('tarred_gravel', 256), 12), Matrix.Translation((a * .72, b * .62, .17))))
    q.done(); q = Thing('cranearm1'); steel = (.6, .61, .63); k = .13
    q.add(steel, *[rod([(a * k, 1.5, b * k), (a * k * .5, -6.1, b * k * .5)], .025, m, 6) for a in (-1, 1) for b in (-1, 1)], *[rod([(a * k * f(y), y, -k * f(y)), (a * k * f(y - .55), y - .55, k * f(y - .55))], .012, m, 4) for f in (lambda y: .5 + .5 * (y + 6.1) / 7.6,) for a in (-1, 1) for y in np.arange(1.4, -5.6, -.55)]); q.bars(DARK, m, (-.35, .35, 1.2, 1.75, -.42, .2), (-.16, .16, -.16, .16, -.2, .2))
    q.add(DARK, rod([(0, -6.1, 0), (0, -6.3, -.2)], .05, m, 8)); q.bars((.07, .07, .08), m, (-.17, .17, -6.75, -6.05, -.6, -.24)); q.add((.03, .03, .04), rod([(0, -6.75, -.42), (0, -7.1, -.42)], .12, m, 14)); q.bars((.12, .12, .13), m, (-.2, .2, -7.16, -7.02, -.56, -.28)); q.add((.5, .06, .06), rod([(.1, 1.2, .16), (.12, -3, .12), (.08, -6.1, -.2)], .014, m, 4)); q.done()


def desk():
    """The news desk, 2.6 by 1.05 by 1 m, and what is left when it has hit the ground. The sign on its front is the game's."""
    q = Thing('newsdesk1'); m = plate(); wood = surface('plywood', 256); pts = [(-1.3, .5), (-1.3, -.2), (-.95, -.46), (.95, -.46), (1.3, -.2), (1.3, .5)]; navy = (.07, .09, .2)
    q.add(navy, *[face([(*a, .06), (*b, .06), (*b, .96), (*a, .96)], m) for a, b in zip(pts, pts[1:])], *[face([(*b, .06), (*a, .06), (*a, .96), (*b, .96)], wood) for a, b in zip(pts, pts[1:])])
    top = [(x * 1.03, y * 1.06) for x, y in pts]; q.add((.74, .76, .8), face([(*p, 1.05) for p in top], m), face([(*p, .96) for p in top[::-1]], m), *[face([(*a, .96), (*b, .96), (*b, 1.05), (*a, 1.05)], m) for a, b in zip(top, top[1:] + top[:1])]); q.add(CHROME, *[beam((*a, h), (*b, h), .03, .05, m) for a, b in zip(pts, pts[1:]) for h in (.1, .9)])
    q.tilted(DARK, m, (.5, .03, .32), (-.75, .12, 1.24), (14, 0, 20)); q.bars(DARK, m, (-.85, -.65, .1, .25, 1.05, 1.08)); q.turned((.8, .8, .82), .8, .1, [(1.05, .045), (1.15, .048), (1.15, .035), (1.07, .03)], 10); q.add((.86, .86, .84), *[moved(face([(-.1, -.14, 0), (.1, -.14, 0), (.1, .14, 0), (-.1, .14, 0)], surface('concrete_wall_003', 256)), Matrix.Translation((.1 + i * .05, .05, 1.056 + i * .003)) @ Matrix.Rotation(i * .3, 4, 'Z')) for i in range(4)]); q.done()
    q = Thing('newsdeskbroken1')
    for x, y, t, a, w, tint in ((-.85, .1, 28, 8, 1.1, navy), (.7, -.2, -40, -6, 1.2, navy), (0, .35, 80, 14, .8, navy), (-.2, -.4, 10, 4, 1.3, (.74, .76, .8)), (.9, .4, 130, 18, .7, (.74, .76, .8))): q.tilted(tint, wood if tint == navy else m, (w, rnd.uniform(.4, .8), .06), (x, y, .1 + abs(a) * .012), (a, a * .6, t))
    q.add((.5, .4, .28), *[moved(k, Matrix.Translation((rnd.uniform(-1.2, 1.2), rnd.uniform(-.6, .6), .05)) @ Matrix.Rotation(rnd.uniform(0, 3), 4, 'Z')) for _ in range(12) for k in block(-.18, .18, -.03, .03, -.02, .02, wood)]); q.papers(10, 2.6, 1.6); q.tilted(DARK, m, (.5, .3, .03), (.4, -.6, .06), (6, 0, 50)); q.done()


def gates():
    """One leaf of the park's gate, 3.5 m, hinged at x 0. Then its two pillars, and the fence that rolls shut behind the player, 12 m."""
    q = Thing('parkgate1'); m = plate(); iron = (.09, .1, .1); top = lambda x: 2.6 + .8 * (x / 3.45) ** 1.6
    q.add(iron, *[rod([(x, 0, .12), (x, 0, top(x))], .018, m, 5) for x in np.arange(.2, 3.4, .16)], *[rod([(x, 0, top(x)), (x, 0, top(x) + .14)], .03, m, 4) for x in np.arange(.2, 3.4, .32)], beam((.05, 0, .1), (.05, 0, 2.75), .08, .08, m), beam((3.42, 0, .1), (3.42, 0, 3.5), .07, .07, m), *[beam((.05, 0, h), (3.42, 0, h), .05, .07, m) for h in (.14, 1.1, 1.3)], rod([(x, 0, top(x) - .1) for x in np.linspace(.05, 3.42, 12)], .03, m, 5))
    q.add((.62, .45, .18), *[rod([(cx + math.cos(a) * r, -.02, 1.95 + math.sin(a) * r) for a, r in [(t, .34 - .02 * t) for t in np.linspace(0, 9, 26)]], .016, m, 4) for cx in (.95, 2.45)]); q.done()
    q = Thing('parkpillars1'); stone = surface('large_sandstone_blocks_01'); tint = (.74, .7, .64)
    for x in (13.05, 20.95): q.bars(tint, stone, (x - .4, x + .4, -.4, .4, 0, 3.9), (x - .52, x + .52, -.52, .52, 3.9, 4.1), (x - .5, x + .5, -.5, .5, 0, .4)); q.turned((.7, .66, .6), x, 0, [(4.1, .3), (4.2, .2), (4.3, .16), (4.42, .34), (4.65, .42), (4.9, .32), (5.05, .1), (5.08, 0)], 14)
    q.add(iron, rod([(13.4, 0, 4.0), (15.2, 0, 4.7), (17, 0, 4.95), (18.8, 0, 4.7), (20.6, 0, 4.0)], .05, m, 6), rod([(13.4, 0, 3.7), (15.2, 0, 4.1), (17, 0, 4.25), (18.8, 0, 4.1), (20.6, 0, 3.7)], .035, m, 6)); q.bars(tint, stone, (21.35, 22.2, -.2, .2, 0, 3.2)); q.done()
    q = Thing('rollgate1'); steel = (.5, .52, .54); q.add(steel, *[rod([(x, 0, .22), (x, 0, 2.2)], .016, m, 4) for x in np.arange(-5.9, 5.95, .2)], *[beam((-6, 0, h), (6, 0, h), .06, .08, m) for h in (.2, 1.2, 2.2)], *[beam((x, 0, .1), (x, 0, 2.3), .08, .08, m) for x in (-6, -3, 0, 3, 6)]); q.add(DARK, *[moved(rod([(0, -.04, 0), (0, .04, 0)], .1, m, 10), Matrix.Translation((x, 0, .1))) for x in (-5.6, -3, 0, 3, 5.6)]); q.bars((.72, .5, .05), m, (-6, 6, -.03, .03, .24, .5)); q.done()


def cables():
    """What lies on the ground of the plaza. Nothing here is higher than 6 cm."""
    q = Thing('plazacables1'); m = plate(); black = (.035, .035, .04)
    for i, (a, b) in enumerate((((-12, -19), (-6, -.4)), ((-11, -19.2), (-13.3, -5)), ((12, -19), (5.6, -.4)), ((11, -19), (10.8, -5.4)), ((18.9, -10), (9, -.6)), ((18.9, -11), (16.8, -16)), ((-13, -16), (-8.6, -2.4)), ((-7.6, -1.8), (-5.4, -.3)))):
        A, B = V((*a, 0)), V((*b, 0)); n = (B - A).cross(V((0, 0, 1))).normalized()
        for k in range(2 + i % 2): q.add(((.35, .03, .03) if k == 2 else black), rod([A.lerp(B, t) + n * (math.sin(t * 7 + i + k * .4) * .55 * math.sin(math.pi * t) + k * .09) + V((0, 0, .03)) for t in np.linspace(0, 1, 18)], .026, m, 5))
    for x, y in ((-6, -9), (4, -13), (9.5, -9.6)): q.add(black, *[rod([(x + math.cos(t) * r, y + math.sin(t) * r, .03 + r * .03) for t in np.linspace(0, tau, 18)], .026, m, 5) for r in (.36, .44, .52)])
    q.papers(46, 34, 18); q.parts[-1]['m'] = Matrix.Translation((2, -11, .02)); yellow = (.75, .6, .08); q.add(yellow, *[moved(k, Matrix.Translation((x, y, .012)) @ Matrix.Rotation(R(t), 4, 'Z')) for x, y in ((0, -6), (-4, -12), (6, -14)) for t in (45, -45) for k in block(-.4, .4, -.03, .03, 0, .006, m)]); q.done()


PIECES = dict(studio=studio, lighttower=tower, camcrane=crane, newsdesk=desk, plazagates=gates, plazacables=cables)
