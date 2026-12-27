"""The rides of the amusement park, in the parts that move. Made by art/funfair.py, put together in src/assets/rides.ts. Sizes: src/data/park.ts.
x is to the right, -y toward the camera, z up."""
import math
import numpy as np
from mathutils import Matrix, Vector as V, noise as perlin

from blockers import lump, mesh, rnd, rod, surface
from town import beam, block, face, moved
from funfair import BLUE, CANDY, CREAM, DARK, GOLD, GREEN, IRON, PINK, RED, STEEL, TEAL, YELLOW, Fair, aged, ball, both, carousel_horse, cloth, coaster_car, drape, planks, plate, plush, spin, to, tube, turn, wood

R, tau = math.radians, math.tau
on = lambda t, r, z=0.0: V((math.cos(t) * r, math.sin(t) * r, z))
UP = Matrix.Rotation(R(-90), 4, 'Y')  # A profile of spin() along z.


def gate():
    """20 m wide, open from x -5 to 5, 1.6 deep, 8 high at the towers. The lettering and the bulbs are the game's."""
    q = Fair('fairgate1'); rnd.seed(1101); m = plate()
    for s in (-1, 1):
        cx = s * 6.2
        for i in range(12):
            a, b = tau * i / 12, tau * (i + 1) / 12; A, B = on(a, 1.15) + V((cx, 0, 0)), on(b, 1.15) + V((cx, 0, 0)); q.add(aged((RED, CREAM)[i % 2], .4, i, 6), *[g for z0, z1 in ((0, 3), (3, 6)) for g in [face([(A.x, A.y * .7, z0), (B.x, B.y * .7, z0), (B.x, B.y * .7, z1), (A.x, A.y * .7, z1)], wood())]])
        q.add(aged(GOLD), *[moved(rod([(math.cos(t) * 1.2, math.sin(t) * .86, 0) for t in np.linspace(0, tau, 25)], .07, m, 7), to(cx, 0, z)) for z in (.12, 3.0, 5.9)])
        for i in range(16): a, b = tau * i / 16, tau * (i + 1) / 16; P = lambda t, k, z: V((cx + math.cos(t) * k, math.sin(t) * k * .8, z)); q.add(aged((BLUE, YELLOW)[i % 2], .3, i, 9), face([P(a, 1.55, 5.95), P(b, 1.55, 5.95), P(b, .05, 8.0), P(a, .05, 8.0)], cloth()), *both(mesh([P(a, 1.55, 5.95), P(b, 1.55, 5.95), P((a + b) / 2, 1.58, 5.6)], [(0, 2, 1)], cloth())))
        q.add(IRON, rod([(cx, 0, 8), (cx, 0, 9.2)], .03, m, 6)); q.add(aged(RED), *both(drape((cx, 0, 8.6), (cx + .9, .05, 8.72), (cx + .05, 0, 9.15), (cx, 0, 9.15), 5, 2, cloth(), 0, .07)))
        # A side piece out to x 10, with a ticket window.
        a, b = sorted((s * 7.35, s * 10)); q.paint(TEAL, (a, b, -.5, .5, 0, 3.0)); q.paint(GOLD, (a, b, -.62, .62, 2.95, 3.15)); q.add((.02, .02, .025), face([(a + .6, -.51, 1.1), (b - .6, -.51, 1.1), (b - .6, -.51, 2.1), (a + .6, -.51, 2.1)], m)); q.add(aged((.5, .34, .2)), *block(a + .45, b - .45, -.78, -.5, 1.0, 1.08, planks(), under=True))
        # Turnstiles, all still.
        q.add(STEEL, *[rod([(s * x, 0, 0), (s * x, 0, 1.05)], .05, m, 8) for x in (4.75,)], *[rod([(s * 4.75, 0, .95), (s * 4.75 + math.cos(t) * .5, math.sin(t) * .5, .8)], .02, m, 6) for t in (.6, 2.7, 4.8)])
    # The arch: two curved girders with a board between them.
    top = lambda x: 6.6 - (x / 5.1) ** 2 * 1.1; xs = np.linspace(-5.1, 5.1, 15)
    for y in (-.55, .55): q.add(aged(IRON), *[beam((a, y, top(a) + h), (b, y, top(b) + h), .1, .1, m) for a, b in zip(xs, xs[1:]) for h in (0, 1.25)], *[beam((a, y, top(a)), (b, y, top(b) + 1.25), .05, .05, m) for a, b in zip(xs, xs[1:])])
    q.add(aged(RED, .3, 1, 9), *[g for a, b in zip(xs, xs[1:]) for g in (face([(a, -.62, top(a) + .02), (b, -.62, top(b) + .02), (b, -.62, top(b) + 1.23), (a, -.62, top(a) + 1.23)], wood()), face([(b, .62, top(b) + .02), (a, .62, top(a) + .02), (a, .62, top(a) + 1.23), (b, .62, top(b) + 1.23)], wood()))]); q.confetti(12, 3, 40); q.done()


def carousel():
    """Platform and roof frame that turn, the middle that turns along, and one horse. Eight by eight horses ride at 4.6 and 3.1 m."""
    m = plate(); q = Fair('carouselfloor1'); rnd.seed(1110); n = 32
    for i in range(n): a, b = tau * i / n, tau * (i + 1) / n; q.add(aged((.5, .34, .2), .3, i), face([on(a, 1.3, .3), on(a, 5.6, .3), on(b, 5.6, .3), on(b, 1.3, .3)], planks())); q.add(aged((RED, CREAM)[i % 2], .3, i), face([on(a, 5.6, .02), on(b, 5.6, .02), on(b, 5.6, .32), on(a, 5.6, .32)], wood()))
    q.add(GOLD, rod([on(t, 5.58, .32) for t in np.linspace(0, tau, 65)], .04, m, 6)); g = 16
    for i in range(g):
        a, b = tau * i / g, tau * (i + 1) / g; c = (RED, CREAM)[i % 2]; q.add(aged((.5, .46, .4), .3, i), face([on(a, 1.3, .3), on(b, 1.3, .3), on(b, 1.3, 3.5), on(a, 1.3, 3.5)], wood())); q.add(GOLD, beam(on(a, 1.34, .3), on(a, 1.34, 3.5), .09, .09, m)); q.add((.35, .38, .4), face([on(a + .05, 1.33, 1.1), on(b - .05, 1.33, 1.1), on(b - .05, 1.33, 2.7), on(a + .05, 1.33, 2.7)], m))
        # The roof is a skeleton: most of its canvas has burnt or blown away.
        q.add(aged(GOLD), beam(on(a, .2, 5.0), on(a, 5.7, 3.7), .07, .1, m)); rim = [on(a, 5.75, 3.35), on(b, 5.75, 3.35), on(b, 5.75, 3.95), on((a + b) / 2, 5.75, 4.15), on(a, 5.75, 3.95)]; q.add(aged(c, .3, i, 6), *both(mesh(rim, [(0, 1, 2, 3, 4)], wood()))); q.add(GOLD, rod([on(a, 5.78, 3.35), on(b, 5.78, 3.35)], .035, m, 5))
        if i in (0, 1, 5, 6, 7, 11): q.add(aged(c, .5, i, 7), *both(drape(on(a, 5.6, 3.75), on(b, 5.6, 3.75), on(b, .4, 4.95), on(a, .4, 4.95), 2, 5, cloth(), .16, .04)))
        elif i in (3, 9, 13): q.add(aged(c, .6, i, 7), *both(drape(on(a, 3.4, 4.1), on(b, 2.8, 4.1), on(b, .4, 4.95), on(a, .4, 4.95), 5, 4, cloth(), .1, .05, .9, seed=i)))
        if i % 2 == 0: q.add(GOLD, rod([on(a, 5.35, .3), on(a, 5.35, 3.75)], .035, m, 7))
    q.turned(aged(GOLD), 0, 0, [(4.8, .5), (5.1, .42), (5.3, .15), (5.5, .2), (5.7, 0)], 14); q.done()
    for i, (coat, dress) in enumerate(((CREAM, RED), ((.32, .2, .12), TEAL), ((.12, .11, .12), GOLD), ((.7, .62, .55), BLUE)), 1): q = Fair(f'horse{i}'); carousel_horse(q, turn(90), coat, dress, 1100); q.add(GOLD, rod([(0, 0, -1.4), (0, 0, 2.6)], .026, m, 8)); q.done()


def swing():
    """The mast, the head that turns, and one chair with its chains, which hangs from the origin."""
    m = plate(); q = Fair('swingmast1'); q.turned(aged(IRON), 0, 0, [(0, 1.6), (.25, 1.6), (.3, 1.3), (.5, 1.25)], 24)
    for i in range(12):
        a, b = tau * i / 12, tau * (i + 1) / 12
        for z0, z1, r0, r1 in ((.5, 3.2, 1.0, .7), (3.2, 6.9, .7, .55)): q.add(aged((YELLOW, RED)[i % 2] if z0 < 1 else (BLUE, CREAM)[i % 2], .3, i, 6), face([on(a, r0, z0), on(b, r0, z0), on(b, r1, z1), on(a, r1, z1)], wood()))
    q.add(GOLD, *[rod([on(t, r, z) for t in np.linspace(0, tau, 33)], .06, m, 6) for r, z in ((1.02, .55), (.73, 3.2), (.6, 6.9))]); q.done()
    q = Fair('swinghead1'); n = 16
    for i in range(n):
        a, b = tau * i / n, tau * (i + 1) / n; c = (RED, CREAM)[i % 2]; q.add(aged(c, .35, i, 9), *([] if i in (4, 11) else both(face([on(a, 3.5, 0), on(b, 3.5, 0), on(b, .4, 1.0), on(a, .4, 1.0)], wood())))); q.add(aged(c, .35, i, 9), *both(mesh([on(a, 3.5, 0), on(b, 3.5, 0), on(b, 3.5, -.35), on((a + b) / 2, 3.52, -.55), on(a, 3.5, -.35)], [(0, 1, 2, 3, 4)], wood()))); q.add(IRON, beam(on(a, .4, -.1), on(a, 3.6, -.1), .06, .1, m))
    q.turned(aged(GOLD), 0, 0, [(-.3, .62), (.9, .5), (1.1, .5), (1.3, .2), (1.6, 0)], 14); q.done()
    for n, c in enumerate((RED, TEAL, YELLOW), 1):
        q = Fair(f'swingchair{n}'); z = -5.4; q.add(aged(c), *block(-.24, .24, -.22, .22, z, z + .05, wood(), under=True), *block(-.24, .24, .18, .23, z, z + .5, wood(), under=True)); q.add(IRON, *[rod([(s * .24, y, z + .02), (s * .2, 0, z + 1.3), (s * .06, 0, 0)], .01, m, 4) for s in (-1, 1) for y in (-.2, .2)], rod([(-.24, -.2, z + .32), (.24, -.2, z + .32)], .014, m, 5)); q.done()


def bumpers():
    """16 by 11 m of steel plate behind a kerb of rubber, and the poles with the net of wires are left out: they would hide the floor."""
    q = Fair('bumperfloor1'); rnd.seed(1120); m = surface('metal_plate'); x, y = 8, 5.5
    for i in range(8):
        for j in range(5): q.add(aged((.2, .21, .23), .5, i * 3 + j, .1), face([(-x + i * 2, -y + j * 2.2, .05), (-x + i * 2 + 2, -y + j * 2.2, .05), (-x + i * 2 + 2, -y + j * 2.2 + 2.2, .05), (-x + i * 2, -y + j * 2.2 + 2.2, .05)], m, 2.4, cell=.6))
    rub = surface('rubber_tiles', 256)
    for i in range(32): a = -x + i * .5; q.add(aged((RED, CREAM)[i % 2], .4, i, .6), *[k for s in (-1, 1) if not (s < 0 and 13 <= i < 19) for k in block(a, a + .5, s * y - .15, s * y + .15, 0, .3, rub)])
    for i in range(22): a = -y + i * .5; q.add(aged((RED, CREAM)[i % 2], .4, i, .6), *[k for s in (-1, 1) for k in block(s * x - .15, s * x + .15, a, a + .5, 0, .3, rub)])
    q.done()


WHEEL_R, HUB = 12.0, 14.2


def ferris():
    """The wheel turns about y. Its middle is the origin, its rims have a radius of 12 m and stand 3.4 m apart. The gondolas hang from their own."""
    m = plate(); n = 16; q = Fair('ferriswheel1'); r = WHEEL_R; rim = lambda k, y, N=64: [V((math.cos(t) * k, y, math.sin(t) * k)) for t in np.linspace(0, tau, N + 1)]; P = lambda i, k, y: V((math.cos(tau * i / n) * k, y, math.sin(tau * i / n) * k)); white = aged((.7, .68, .62), .45, 1, 1)
    for y in (-1.7, 1.7):
        q.add(white, rod(rim(r, y), .13, m, 7), rod(rim(r * .84, y), .08, m, 6), rod(rim(r * .4, y, 32), .06, m, 5)); q.add(aged(RED, .4, 2, 1), *[beam(P(i, .5, y * .55), P(i, r, y), .13, .13, m) for i in range(n)]); q.add(white, *[rod([P(i, r * .84, y), P(i + .5, r, y), P(i + 1, r * .84, y)], .045, m, 5) for i in range(n)], *[rod([P(i, r * .4, y * .75), P(i + 1, r * .84, y)], .025, m, 4) for i in range(n)])
    q.add(white, *[rod([P(i, r, -1.7), P(i, r, 1.7)], .08, m, 6) for i in range(n)], *[rod([P(i, r * .84, -1.7), P(i, r * .84, 1.7)], .05, m, 5) for i in range(n)], *[rod([P(i, r * .84, -1.7), P(i + 1, r * .84, 1.7)], .03, m, 4) for i in range(n)])
    q.add(aged(GOLD), *[moved(spin([(0, 1.5), (.12, 1.5), (.2, 1.1), (.34, .9), (.36, 0)], m, 24), turn(s * 90) @ to(1.2, 0, 0)) for s in (-1, 1)]); q.add(IRON, rod([(0, -2.6, 0), (0, 2.6, 0)], .34, m, 12)); q.done()
    # The axle, torn out of its stand, with what it dragged along: 6 m to each side.
    q = Fair('ferrisaxle1'); rnd.seed(1131); q.add(aged((.4, .3, .24), .5), *[tube([(0, s * 1.2, 0), (.1, s * 4, .06), (-.1, s * 6.0, -.1)], (.34, .3, .24), m, 12) for s in (-1, 1)])
    for s in (-1, 1):
        for i in range(10):
            y = s * rnd.uniform(2.6, 5.9); t = rnd.uniform(0, tau); L = rnd.uniform(3.0, 9.5); mid = V((math.cos(t) * L * .55, y + rnd.uniform(-.4, .4), math.sin(t) * L * .55)); end = V((math.cos(t + rnd.uniform(-.35, .35)) * L, max(-5.9, min(5.9, y + rnd.uniform(-1, 1))), math.sin(t + .2) * L)); q.add(aged((.62, .6, .55) if i % 3 else RED, .5, i), beam((0, y, 0), mid, .2, .2, m), beam(mid, end, .18, .18, m)); q.add(IRON, rod([mid, mid.lerp(end, .6) + V((rnd.uniform(-.8, .8), rnd.uniform(-.3, .3), rnd.uniform(-.8, .8)))], .04, m, 5))
        q.add(IRON, *[rod([(0, s * rnd.uniform(3, 5.8), 0), V((rnd.uniform(-6, 6), s * rnd.uniform(3.4, 5.9), rnd.uniform(-6, 6))), V((rnd.uniform(-9, 9), s * rnd.uniform(3.4, 5.9), rnd.uniform(-7, 7)))], .035, m, 5) for _ in range(5)])
    q.done()
    q = Fair('ferrisstand1'); foot = lambda s, e: V((e * 7.2, s * 4.2, 0)); hub = lambda s: V((0, s * 2.6, HUB))
    for s in (-1, 1):
        q.add(aged(BLUE, .4, s, 9), *[beam(foot(s, e), hub(s), .42, .42, m) for e in (-1, 1)], *[beam(foot(s, -1).lerp(hub(s), k), foot(s, 1).lerp(hub(s), k), .2, .2, m) for k in (.22, .5, .74)], *[beam(foot(s, e).lerp(hub(s), a), foot(s, -e).lerp(hub(s), b), .1, .1, m) for e in (-1, 1) for a, b in ((.22, .5), (.5, .74))]); q.add(aged((.5, .48, .44)), *[k for e in (-1, 1) for k in block(e * 7.2 - .7, e * 7.2 + .7, s * 4.2 - .7, s * 4.2 + .7, 0, .4, surface('concrete_wall_003'))]); q.add(IRON, moved(rod([(0, -.4, 0), (0, .4, 0)], .55, m, 14), to(*hub(s))))
    q.done()
    for n_, c in enumerate(CANDY[:4], 1):
        q = Fair(f'gondola{n_}'); q.add(aged(c, .35, n_, 1), *[g for i in range(12) for a, b in [(tau * i / 12, tau * (i + 1) / 12)] for g in both(face([on(a, .95, -2.0), on(b, .95, -2.0), on(b, 1.05, -1.2), on(a, 1.05, -1.2)], m))], face([on(t, .95, -1.95) for t in np.linspace(0, tau, 12, endpoint=False)], m)); q.add(CREAM, rod([on(t, 1.06, -1.2) for t in np.linspace(0, tau, 21)], .05, m, 6)); q.add(IRON, *[rod([on(t, 1.0, -1.2), on(t, .95, -.35)], .025, m, 5) for t in (.8, 2.4, 3.9, 5.5)], rod([(0, -1.0, 0), (0, 1.0, 0)], .06, m, 7), rod([(0, 0, 0), (0, 0, -.3)], .05, m, 6))
        for i in range(12): a, b = tau * i / 12, tau * (i + 1) / 12; q.add(aged((c, CREAM)[i % 2], .35, i, 1), *both(face([on(a, 1.2, -.4), on(b, 1.2, -.4), on(b, .05, -.02), on(a, .05, -.02)], cloth())))
        q.done()


def train():
    m = plate(); q = Fair('traincar1'); coaster_car(q, RED, Matrix()); q.done(); q = Fair('traincar2'); coaster_car(q, BLUE, Matrix()); q.done()
    # In front of the first car: a devil's grin with teeth.
    q = Fair('trainnose1'); coaster_car(q, (.12, .11, .12), Matrix()); q.add(aged(RED, .3), moved(ball(.62, .72, .46, m, 20, 12), to(1.42, 0, .62))); q.add((.02, .01, .01), moved(ball(.12, .52, .2, m, 14, 8), to(1.95, 0, .48))); q.add((.85, .8, .62), *[mesh([V((2.05 - abs(y) * .24, y - .05, z)), V((2.05 - abs(y) * .24, y + .05, z)), V((2.1 - abs(y) * .24, y, z - s * .15)), V((1.95 - abs(y) * .24, y, z))], [(0, 1, 2), (1, 0, 2), (1, 3, 2), (3, 0, 2)], m) for s, z in ((1, .62), (-1, .34)) for y in np.linspace(-.4, .4, 8)]); q.add((.7, .6, .2), *[tube([(1.35, s * .4, .95), (1.4, s * .62, 1.2), (1.6, s * .6, 1.42)], (.12, .08, .01), m, 9) for s in (-1, 1)]); q.done()


def galleryparts():
    m = plate(); q = Fair('galleryduck1'); q.add(aged(YELLOW, .3), moved(ball(.34, .035, .22, m, 14, 8), to(0, 0, .02)), moved(ball(.17, .04, .17, m, 12, 8), to(.26, 0, .28)), moved(ball(.12, .03, .1, m), to(-.34, 0, .12))); q.add((.8, .25, .03), moved(ball(.1, .03, .045, m), to(.46, 0, .26))); q.add((.02, .02, .02), moved(ball(.03, .05, .03, m), to(.3, 0, .33))); q.add(RED, moved(rod([(0, -.045, 0), (0, -.036, 0)], .1, m, 14), to(-.02, 0, .02))); q.add(CREAM, moved(rod([(0, -.052, 0), (0, -.044, 0)], .055, m, 12), to(-.02, 0, .02))); q.add(IRON, rod([(0, 0, -.2), (0, 0, -.5)], .02, m, 5)); q.done()


def clowncar():
    """2.6 m along x, its nose at +x, 1.5 wide, 1.6 high. The door is on the side of -y, 0.7 m wide around x -0.1, its sill 0.35 m up."""
    m = plate()
    def shell(q, c, d, wreck):
        dent = (lambda v: V((v.x, v.y, v.z * (.82 if v.z > .9 and v.x < .2 else 1)))) if wreck else (lambda v: v); part = lambda tint, g, seed=1: (setattr(q, '_', 0), [setattr(v, 'co', dent(v.co)) for v in g.vertices], q.add(aged(tint, .6 if wreck else .3, seed), g))
        part(c, moved(ball(.78, .66, .52, m, 24, 14), to(-.4, 0, .82))); part(c, moved(ball(.66, .56, .36, m, 20, 12), to(.68, 0, .66))); part(d, moved(ball(.6, .57, .42, m, 22, 12), to(-.38, 0, 1.17)), 2); part(d, moved(ball(1.22, .64, .16, m, 24, 8), to(0, 0, .46)), 2)
        q.add((.03, .035, .045), *[moved(ball(.47, .02, .19, m, 16, 8), to(-.36, s * .555, 1.2) @ Matrix.Rotation(R(s * -14), 4, 'X')) for s in (-1, 1)], moved(ball(.06, .4, .2, m, 8, 12), to(.17, 0, 1.18) @ Matrix.Rotation(R(-28), 4, 'Y')))
        for x in (-.78, .74):
            for s in (-1, 1): lost = wreck and x > 0 and s < 0; q.add((.045, .045, .05), moved(rod([(0, -.11, 0), (0, .11, 0)], .31, surface('rubber_tiles', 256), 18), to(x, s * .64, .31) if not lost else to(1.0, -.95, .12) @ Matrix.Rotation(R(82), 4, 'X'))); (q.add(YELLOW, moved(ball(.17, .05, .17, m, 12, 7), to(x, s * .74, .31))) if not lost else None); q.add(aged(d), tube([(x + math.cos(t) * .4, s * .66, .3 + math.sin(t) * .4) for t in np.linspace(.1, math.pi - .1, 11)], .055, m, 7))
        q.add((.7, .04, .03), moved(ball(.16, .16, .16, m, 12, 9), to(1.36, 0, .7))); q.add((.86, .82, .6), *[moved(ball(.1, .13, .13, m, 12, 8), to(1.12, s * .36, .86)) for s in (-1, 1)]); q.add(STEEL, rod([(1.12, -.6, .36), (1.3, -.3, .36), (1.34, 0, .36), (1.3, .3, .36), (1.12, .6, .36)], .05, m, 8), rod([(-1.02, -.5, .36), (-1.22, 0, .36), (-1.02, .5, .36)], .05, m, 8))
        q.add(GOLD, moved(tube([(-.2, 0, 0), (.05, 0, 0), (.24, 0, 0)], (.03, .035, .12), m, 12), to(.3, -.5, 1.02) @ turn(-10))); q.add((.03, .03, .03), moved(ball(.08, .07, .07, m), to(.06, -.46, 1.02))); q.add(CREAM, *[moved(ball(.09, .015, .09, m, 10, 6), to(x, s * y, z)) for s in (-1, 1) for x, y, z in ((-.95, .5, .9), (.55, .55, .72), (.95, .46, .7))])
        if not wreck: q.add((.02, .015, .02), *block(-.44, .24, -.66, -.5, .36, 1.02, m)); q.add((.3, .06, .1), *block(-.7, .1, -.45, .45, .45, .6, surface('velour_velvet', 256)))
    q = Fair('clowncar1'); shell(q, YELLOW, RED, False); q.done(); q = Fair('clowncarwreck1'); shell(q, (.2, .15, .06), (.16, .05, .04), True); q.done()
    d = Fair('clowncardoor1'); g = [V((x, -.03 - .05 * math.sin(math.pi * (z - .36) / .7), z)) for z in np.linspace(.36, 1.04, 6) for x in (-.7, -.35, 0)]; g = [V((v.x, v.y, v.z)) for v in g]; d.add(aged(TEAL, .3), *both(mesh(g, [(j * 3 + i, j * 3 + i + 1, j * 3 + i + 4, j * 3 + i + 3) for j in range(5) for i in (0, 1)], m))); d.add(STEEL, rod([(-.62, -.1, .78), (-.5, -.1, .78)], .018, m, 6)); d.done()


def haunting():
    """The cart of the ghost ride, and three figures that jump out: a skeleton, a ghoul in a sheet, and a jack in the box."""
    m = plate(); q = Fair('hauntcart1'); q.paint((.16, .06, .2), (-.65, .65, -.55, .55, .22, .5)); q.add(aged((.16, .06, .2)), *both(drape((-.68, -.56, .5), (-.68, .56, .5), (-.8, .56, 1.3), (-.8, -.56, 1.3), 6, 3, wood())), *[face([(-.66, s * .55, .22), (.66, s * .55, .22), (.7, s * .55, .72), (-.7, s * .55, .95)][::-s], wood()) for s in (-1, 1)], *[face([(.65, -.55, .22), (.65, .55, .22), (.7, .55, .72), (.7, -.55, .72)], wood())]); q.add((.3, .03, .05), *block(-.6, -.05, -.5, .5, .5, .62, surface('velour_velvet', 256))); q.add(GOLD, rod([(.4, -.55, .9), (.4, .55, .9)], .025, m, 6)); q.add(aged((.7, .66, .52)), moved(ball(.2, .19, .23, m, 12, 9), to(.78, 0, .62))); q.add((.01, .01, .01), *[moved(ball(.05, .05, .06, m, 8, 6), to(.94, s * .08, .66)) for s in (-1, 1)]); q.add(DARK, *[moved(rod([(x, s * .3, .1), (x, s * .4, .1)], .12, m, 10), Matrix()) for x in (-.4, .4) for s in (-1, 1)]); q.done()
    bone = aged((.72, .67, .52), .3, 5); q = Fair('hauntfigure1'); q.add(bone, moved(ball(.12, .14, .15, m, 12, 9), to(0, -.02, 1.72)), moved(ball(.075, .08, .05, m), to(0, -.07, 1.58)), tube([(0, .02, .95), (0, .05, 1.2), (0, .02, 1.55)], .03, m, 6), *[tube([(s * .02, .04, z), (s * (.15 - abs(z - 1.3) * .2), -.02, z - .02), (s * .06, -.12, z - .05)], .014, m, 5) for s in (-1, 1) for z in (1.14, 1.21, 1.28, 1.35, 1.42)], *[tube(p, .024, m, 6) for s in (-1, 1) for p in ([(s * .19, .02, 1.48), (s * .38, -.12, 1.35), (s * .36, -.5, 1.6)], [(s * .09, .02, .92), (s * .12, -.06, .5), (s * .11, 0, .05)])], *[rod([(s * .36, -.5, 1.6), (s * (.36 + k * .04), -.62, 1.68)], .01, m, 4) for s in (-1, 1) for k in (-1, 0, 1)], moved(ball(.15, .08, .07, m), to(0, .02, .95))); q.add((.02, .0, .0), *[moved(ball(.032, .03, .035, m, 8, 6), to(s * .05, -.135, 1.74)) for s in (-1, 1)]); q.done()
    q = Fair('hauntfigure2'); rnd.seed(1141); N, K = 20, 10; prof = [(0, .52), (.3, .46), (.7, .36), (1.1, .28), (1.4, .27), (1.55, .16), (1.68, .15), (1.8, .13), (1.88, .07), (1.9, .005)]; g = mesh([V((math.cos(tau * i / N) * r * (1 + .1 * math.sin(i * 2.5) * max(0, 1 - z / 1.3)), math.sin(tau * i / N) * r * .8 * (1 + .1 * math.sin(i * 2.5) * max(0, 1 - z / 1.3)), z + (.1 * perlin.noise(V((i, 0, 1))) if z == 0 else 0))) for z, r in prof for i in range(N)], [(j * N + i, j * N + (i + 1) % N, (j + 1) * N + (i + 1) % N, (j + 1) * N + i) for j in range(len(prof) - 1) for i in range(N)], cloth(), 1.2); g.shade_smooth(); q.add(aged((.6, .58, .5), .5), g, *[moved(tube([(0, 0, 0), (.02, -.3, .08), (0, -.52, .02)], (.1, .08, .05), cloth(), 8), to(s * .22, 0, 1.36)) for s in (-1, 1)]); q.add((.01, .01, .01), *[moved(ball(.035, .03, .055, m, 8, 6), to(s * .055, -.115, 1.73)) for s in (-1, 1)], moved(ball(.045, .03, .07, m, 8, 6), to(0, -.125, 1.6))); q.done()
    q = Fair('hauntfigure3'); q.paint(BLUE, (-.4, .4, -.4, .4, 0, .7)); q.paint(YELLOW, *[(a - .04, a + .04, -.43, .43, 0, .72) for a in (-.38, .38)]); q.add(STEEL, rod([(math.cos(t) * .13, math.sin(t) * .13, .6 + t * .022) for t in np.linspace(0, 32, 110)], .014, m, 4)); q.add(aged((.82, .78, .7)), moved(ball(.2, .18, .22, m, 14, 10), to(0, 0, 1.5))); q.add((.7, .02, .02), moved(ball(.05, .05, .05, m), to(0, -.2, 1.5)), tube([(-.11, -.15, 1.46), (0, -.19, 1.38), (.11, -.15, 1.46)], (.012, .024, .012), m, 6)); q.add((.02, .02, .02), *[moved(ball(.035, .02, .05, m, 8, 6), to(s * .07, -.165, 1.57)) for s in (-1, 1)]); q.add((RED), *[tube([(0, 0, 1.65), (s * .25, 0, 1.8), (s * .4, 0, 1.6)], (.12, .08, .02), cloth(), 9) for s in (-1, 1)]); q.done()


def fences():
    """The end of the promenade: boards 12 m wide, and what the wheel leaves of them."""
    m = plate(); q = Fair('fenceend1'); rnd.seed(1150)
    for i in range(24): t = -6 + i * .5; q.paint((RED, CREAM)[i % 2], (t + .01, t + .49, -.1, .02, .04, 3.1 + .05 * math.sin(i * 2)), much=.5)
    q.add((.3, .24, .18), *[beam((-6, .08, z), (6, .08, z), .08, .16, planks()) for z in (.5, 1.6, 2.7)], *[beam((x, .2, 0), (x, .2, 3.1), .16, .16, planks()) for x in (-5.9, -3, 0, 3, 5.9)], *[beam((x, .2, 2.2), (x, .95, .05), .1, .1, planks()) for x in (-3, 0, 3)]); q.done()
    q = Fair('fenceendbroken1')
    for i in range(24):
        t = -6 + i * .5; h = max(0, rnd.uniform(.1, .7) + max(0, abs(t + .25) - 4.4) * 1.6)
        if h > .15: q.paint((RED, CREAM)[i % 2], (t + .01, t + .49, -.1, .02, .04, min(3.1, h)), much=.5)
    for i in range(20): q.add(aged((RED, CREAM)[i % 2], .5, i), *[moved(k, to(rnd.uniform(-5, 5), rnd.uniform(.6, 4.5), .06 + rnd.random() * .12) @ turn(rnd.uniform(0, 180)) @ Matrix.Rotation(R(rnd.uniform(-8, 8)), 4, 'X')) for k in block(-.24, .24, -rnd.uniform(.5, 1.5), .6, -.02, .02, wood(), under=True)])
    q.add((.3, .24, .18), *[beam((s * 5.9, .2, 0), (s * 5.9, .2, 3.1), .16, .16, planks()) for s in (-1, 1)], *[beam((rnd.uniform(-5, 0), rnd.uniform(.5, 3), .1), (rnd.uniform(0, 5), rnd.uniform(.5, 3), .2), .12, .12, planks()) for _ in range(5)]); q.done()


PIECES = dict(fairgate=gate, carousel=carousel, swing=swing, bumpers=bumpers, ferris=ferris, train=train, galleryparts=galleryparts, clowncar=clowncar, haunting=haunting, fences=fences)
