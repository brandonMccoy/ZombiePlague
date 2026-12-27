"""The big top of level 7: ring, stands with their dead, walls, poles, the cannon, the magic boxes. Made by art/funfair.py, put together in src/assets/bigtop.ts.
Sizes are those of BIGTOP in src/data/ringmaster.ts. The middle of the ring is the origin and -y is toward the camera."""
import math
import numpy as np
from mathutils import Matrix, Vector as V, noise as perlin

from blockers import LIMBS, mesh, person, rnd, rod, surface
from town import beam, block, face, moved
from funfair import BLOOD, BLUE, CREAM, DARK, DIRTY, GOLD, IRON, RED, STEEL, TEAL, YELLOW, Fair, aged, ball, both, cloth, drape, planks, plate, plush, spin, to, tube, turn, wood

R, tau = math.radians, math.tau
on = lambda t, r, z=0.0: V((math.cos(t) * r, math.sin(t) * r, z))
RING, CURB_H, CURB = 14.0, .5, .6
SOUTH, NORTH = -math.pi / 2, math.pi / 2


def ring():
    """Sawdust, and the kerb with its gaps for the way in (5.2 m) and the curtain (6.4 m)."""
    q = Fair('ringfloor1'); rnd.seed(1201); dust = surface('playground_sand'); n = 48
    lie = lambda t, r: on(t, r, .03 + .035 * (perlin.noise(V((math.cos(t) * r * .8, math.sin(t) * r * .8, 0))) + .4) * min(1, (RING + .2 - r) / 2 if r < RING else 1))
    for j, (a, b) in enumerate(zip((0, 1.5, 3, 4.5, 6, 7.5, 9, 10.5, 12, 13, 14.1, 16, 18, 20, 23), (1.5, 3, 4.5, 6, 7.5, 9, 10.5, 12, 13, 14.1, 16, 18, 20, 23, 26.6))):
        for i in range(n):
            s, e = tau * i / n, tau * (i + 1) / n; p = [lie(s, a), lie(s, b), lie(e, b), lie(e, a)] if a else [V((0, 0, .04)), lie(s, b), lie(e, b)]
            # Trodden dark along the kerb, where the horses ran, and stained in the middle.
            def tint(x, y, z): r = math.hypot(x, y); k = perlin.noise(V((x * .35, y * .35, 4))) * .5 + perlin.noise(V((x * 1.3, y * 1.3, 2))) * .3; run = math.exp(-((r - 11.6) / 1.2) ** 2) * .25; gore = max(0, perlin.noise(V((x * .28 + 7, y * .28, 9))) - .28) * 2.2; s_ = (.95 if r < 14 else .55) * (1 - run + k * .5); return tuple(max(.02, c * s_ * (1 - gore) + b_ * gore) for c, b_ in zip((.78, .6, .38), (.22, .03, .02)))
            q.add(tint, face(p, dust, 2.4, cell=1.2))
    q.done(); q = Fair('ringcurb1'); N = 72; v = surface('velour_velvet', 256)
    for i in range(N):
        a, b = tau * i / N, tau * (i + 1) / N; mid = (a + b) / 2; x, y = math.cos(mid) * RING, math.sin(mid) * RING
        if (y < 0 and abs(x) < 2.6) or (y > 0 and abs(x) < 3.2): continue
        i0, o0 = RING, RING + CURB; c = aged((RED, DIRTY)[i // 2 % 2], .4, i, .8); q.add(c, face([on(b, i0), on(a, i0), on(a, i0, CURB_H - .06), on(b, i0, CURB_H - .06)], wood()), face([on(a, o0), on(b, o0), on(b, o0, CURB_H - .06), on(a, o0, CURB_H - .06)], wood())); q.add(aged((.5, .04, .05), .35, i, .8), face([on(a, i0 - .05, CURB_H - .06), on(a, o0 + .05, CURB_H - .06), on(b, o0 + .05, CURB_H - .06), on(b, i0 - .05, CURB_H - .06)][::1], v), *[face([on(a, i0 - .05, CURB_H - .06), on(a, i0 + .05, CURB_H), on(b, i0 + .05, CURB_H), on(b, i0 - .05, CURB_H - .06)], v)], face([on(a, i0 + .05, CURB_H), on(a, o0, CURB_H), on(b, o0, CURB_H), on(b, i0 + .05, CURB_H)], v))
        if i % 4 == 1: M = to(*on(mid, i0 - .012, .24)) @ turn(math.degrees(mid) - 90); q.add(GOLD, moved(face([(math.cos(t) * .15 * (1 if k % 2 else .42), 0, math.sin(t) * .15 * (1 if k % 2 else .42)) for k, t in enumerate(np.linspace(math.pi / 2 + tau / 10, math.pi / 2 + tau * 1.1, 10, endpoint=False))], plate()), M))
    q.done()


ROWS, DEEP, RISE = 7, 1.25, .62


def stands():
    """One slice of the stands, 10 degrees wide round the x axis, with 1 to 7 rows. The seats of row k are at 16.55 + 1.25 k, .45 + .62 k high."""
    m = plate(); half = R(5)
    for n in range(1, ROWS + 1):
        q = Fair(f'stand{n}'); rnd.seed(1210 + n)
        for k in range(n):
            r, z = 16 + k * DEEP, .08 + k * RISE; P = lambda s, rr, h: on(s * half, rr, h); q.add(aged((.4, .3, .2), .45, k), face([P(-1, r, z), P(-1, r + DEEP, z), P(1, r + DEEP, z), P(1, r, z)][::1], planks())); q.add(aged((.46, .07, .06) if k % 2 else (.5, .42, .28), .45, k), face([P(1, r, z - RISE if k else 0), P(-1, r, z - RISE if k else 0), P(-1, r, z), P(1, r, z)][::1], wood()))
            q.add(aged((.42, .3, .18), .4, k + 3), *[g for a, b in ((-.96, 0), (0, .96)) for g in [beam(P(a, r + .62, z + .39), P(b, r + .62, z + .39), .36, .06, planks())]]); q.add(IRON, *[beam(P(s, r + .62, z), P(s, r + .62, z + .37), .08, .06, m) for s in (-.8, 0, .8)])
        z, r = .08 + (n - 1) * RISE, 16 + n * DEEP; q.add(aged((.2, .15, .12)), face([on(-half, r, 0), on(half, r, 0), on(half, r, z), on(-half, r, z)], planks())); q.add(IRON, rod([on(-half, r - .04, z + .75), on(half, r - .04, z + .75)], .03, m, 6), rod([on(-half, r - .04, z), on(-half, r - .04, z + .75)], .03, m, 6)); q.done()


def walls():
    """Gores of the round wall, 7.5 degrees at radius 26.6, 6 m high with a torn rim: rednn and creamnn in three versions, and stumps 1 m high."""
    half = R(3.75); r = 26.6; m = plate()
    for c, tint in (('red', BLOOD), ('cream', DIRTY)):
        for n in (1, 2, 3):
            q = Fair(f'tent{c}{n}'); rnd.seed(1220 + n); g = drape(on(half, r, 0), on(-half, r, 0), on(-half, r, 6), on(half, r, 6), 5, 7, cloth(), 0, .14, 0, 1.2, n); q.add(aged(tint, .5, n * 2, 5), *both(g)); q.add(aged((.42, .32, .22)), rod([on(half, r + .1, 0), on(half, r + .1, 6.2)], .07, wood(), 7))
            # What is left of the roof hangs inward from the rim.
            reach = (2.6, 1.5, 3.4)[n - 1]; q.add(aged(tint, .6, n, 8), *both(drape(on(-half * .9, r - reach, 6.0 + reach * .32), on(half * .9, r - reach * .8, 5.9 + reach * .3), on(half, r, 6), on(-half, r, 6), 6, 5, cloth(), .3, .08, 1.0, 1.2, n))); q.done()
        q = Fair(f'tent{c}low1'); v = drape(on(half, r, 0), on(-half, r, 0), on(-half, r, 1.0), on(half, r, .8), 6, 3, cloth(), 0, .12, 0, 1.2, 3); q.add(aged(tint, .6, 1, 1.5), *both(v)); q.done()


def curtain():
    """The frame of the performers' door, 6.4 m wide and 4.8 high. One half of the curtain hangs by itself from x 0 to 3.3, to be drawn toward +x."""
    q = Fair('curtainframe1'); m = plate(); y = 0; q.paint(RED, (-4.1, -3.3, -.35, .35, 0, 5.4), (3.3, 4.1, -.35, .35, 0, 5.4)); q.paint(GOLD, *[(s * 3.7 - .5, s * 3.7 + .5, -.42, .42, z, z + .22) for s in (-1, 1) for z in (0, 5.3)], *[(s * 3.7 - .22, s * 3.7 + .22, -.38, -.35, .5, 5.1) for s in (-1, 1)]); q.paint(RED, (-4.1, 4.1, -.3, .3, 4.9, 6.1)); q.paint(GOLD, (-4.2, 4.2, -.38, .38, 6.0, 6.2), (-4.2, 4.2, -.38, .38, 4.82, 4.98)); q.add(GOLD, *[moved(ball(.26, .26, .32, m), to(s * 3.7, 0, 5.8)) for s in (-1, 1)])
    v = surface('velour_velvet', 256); q.add((.34, .02, .05), *[g for i in range(6) for a in (-3.3 + i * 1.1,) for g in both(mesh([V((a, -.4, 4.85))] + [V((a + 1.1 * k / 6, -.42, 4.85 - .75 * math.sin(math.pi * k / 6))) for k in range(7)] + [V((a + 1.1, -.4, 4.85))], [tuple(range(9))], v))]); q.done()
    q = Fair('curtainhalf1'); rnd.seed(1230); nx, nz = 33, 8; q.add((.4, .02, .05), *both((lambda g: (g.shade_smooth(), g)[1])(mesh([V((3.3 * i / nx, .13 * math.sin(i * 1.55) * (.6 + .4 * (1 - j / nz)), .04 + 4.75 * j / nz + (.05 * perlin.noise(V((i * .4, 0, 0))) if j == 0 else 0))) for j in range(nz + 1) for i in range(nx + 1)], [(j * (nx + 1) + i, j * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i) for j in range(nz) for i in range(nx)], v)))); q.add(GOLD, *both(mesh([V((3.3 * i / nx, .135 * math.sin(i * 1.55) - .01, z)) for z in (.06, .26) for i in range(nx + 1)], [(i, i + 1, nx + 2 + i, nx + 1 + i) for i in range(nx)], m))); q.done()


def poles():
    q = Fair('mainpole1'); m = plate(); q.turned(aged((.5, .4, .28), .4, 2, 3), 0, 0, [(0, .42), (.5, .38), (12, .33), (12.02, 0)], 14); q.add(aged(RED, .4), tube([on(t, .375, .8 + t * .24) for t in np.linspace(0, 44, 240)], .035, cloth(), 4)); q.turned(aged(IRON), 0, 0, [(0, .6), (.08, .6), (.12, .45)], 16); q.add(aged((.6, .5, .36)), *[rod([on(t, .4, z) for t in np.linspace(0, tau * 3, 40)], .03, cloth(), 5) for z in (2.1,)]); q.done()
    q = Fair('tentpole1'); q.turned(aged((.5, .4, .28), .4, 5, 3), 0, 0, [(0, .28), (.4, .26), (11, .21), (11.02, 0)], 12); q.add(aged(TEAL, .4), tube([on(t, .25, .6 + t * .2) for t in np.linspace(0, 48, 220)], .025, cloth(), 4)); q.turned(aged(IRON), 0, 0, [(0, .42), (.06, .42), (.1, .3)], 14); q.add(aged((.55, .46, .34)), *[rod([on(a, .22, 10.6), on(a + .2, .5, 9.2), on(a + .3, .42, 8.0 - i * .4)], .025, cloth(), 5) for i, a in enumerate((.4, 2.4, 4.4))]); q.done()


def cannon():
    """The barrel turns about the origin and looks along -y, its mouth 2.2 m out, its bore .75 wide. The carriage stands on the ground, the trunnions 1.25 m up. Together 3.6 m long."""
    m = plate(); M = turn(-90); q = Fair('cannonbarrel1'); lay = lambda p, sides=28: moved(spin(p, m, sides), M)
    q.add(aged(RED, .3, 1, 1), lay([(-1.0, .5), (-.6, .57), (0, .56), (1.0, .5), (1.75, .46), (2.0, .47)])); q.add(aged(GOLD, .25, 1, 1), *[lay([(a, r - .02), (a + .01, r + .035), (a + w, r + .035), (a + w + .01, r - .02)]) for a, w, r in ((-.75, .16, .56), (-.05, .12, .56), (.85, .1, .51), (1.55, .1, .47))], lay([(1.96, .46), (2.02, .56), (2.14, .57), (2.2, .5), (2.2, .375)]), lay([(-1.32, 0), (-1.3, .1), (-1.22, .14), (-1.14, .1), (-1.1, .3), (-1.0, .51)]))
    q.add((.035, .03, .03), moved(spin([(2.2, .375), (.2, .375), (.18, 0)], m, 24), M)); q.add(GOLD, *[moved(face([(math.cos(t) * .16 * (1 if k % 2 else .42), math.sin(t) * .16 * (1 if k % 2 else .42), 0) for k, t in enumerate(np.linspace(0, tau, 10, endpoint=False))], m), Matrix.Rotation(R(a), 4, 'Y') @ to(0, -y, r)) for a in range(0, 360, 60) for y, r in ((.45, .555), (1.3, .5))]); q.add(IRON, rod([(-.72, 0, 0), (.72, 0, 0)], .1, m, 12)); q.turned(IRON, 0, .82, [(.5, .06), (.62, .06), (.62, .03)], 10); q.done()
    q = Fair('cannoncarriage1'); q.add(aged(BLUE, .3, 1, 1), *[g for s in (-1, 1) for g in both(mesh([V((s * .62, y, z)) for y, z in ((-.7, .55), (-.62, 1.08), (-.2, 1.34), (.2, 1.34), (.7, .95), (1.35, .3), (1.3, .12), (.9, .2), (.2, .6))], [tuple(range(9))], wood()))]); q.add(aged(BLUE, .3, 1, 1), *block(-.62, .62, .85, 1.0, .25, .5, wood(), under=True), *block(-.62, .62, -.6, -.48, .55, .8, wood(), under=True)); q.add(GOLD, *[rod([(s * .64, y, z) for y, z in ((-.7, .55), (-.62, 1.08), (-.2, 1.34), (.2, 1.34), (.7, .95), (1.35, .3))], .03, m, 6) for s in (-1, 1)]); q.add(IRON, rod([(-.85, 0, .72), (.85, 0, .72)], .06, m, 10))
    for s in (-1, 1): c = V((s * .76, 0, .72)); q.add(aged(YELLOW, .3, s, 1), *[rod([c + V((0, math.cos(t) * r, math.sin(t) * r)) for t in np.linspace(0, tau, 33)], w, wood(), 7) for r, w in ((.66, .055),)], *[rod([c, c + V((0, math.cos(t) * .66, math.sin(t) * .66))], .032, wood(), 6) for t in np.linspace(0, tau, 12, endpoint=False)]); q.add(IRON, rod([c + V((0, math.cos(t) * .71, math.sin(t) * .71)) for t in np.linspace(0, tau, 33)], .022, m, 5), moved(ball(.09, .13, .13, m), to(*c)))
    q.done()


def boxes():
    """A magician's box, 1.6 x 1.6 x 2.7. One leaf of its door hangs by itself, hinged at x 0. The lid of the trapdoor lies flat."""
    m = plate(); deep = (.1, .05, .22); q = Fair('magicbox1'); h = .78; q.paint(deep, (-h, h, h - .06, h, .12, 2.4), (-h, -h + .06, -h, h, .12, 2.4), (h - .06, h, -h, h, .12, 2.4), (-h, h, -h, h, 2.36, 2.46)); q.paint(GOLD, (-.8, .8, -.8, .8, 0, .14), (-.8, .8, -.8, .8, 2.42, 2.52), *[(s * h - .05, s * h + .05, t * h - .05, t * h + .05, .1, 2.44) for s in (-1, 1) for t in (-1, 1)]); q.add((.012, .01, .015), *both(face([(-.72, .7, .14), (.72, .7, .14), (.72, .7, 2.36), (-.72, .7, 2.36)], cloth()))[:1]); q.add(aged(deep, .2, 1, 2), moved(spin([(0, .78), (.1, .6), (.2, .2), (.24, 0)], m, 4), to(0, 0, 2.5) @ Matrix.Rotation(R(-90), 4, 'Y') @ Matrix.Rotation(R(45), 4, 'X')))
    star = lambda r: [(math.cos(t) * r * (1 if k % 2 else .42), 0, math.sin(t) * r * (1 if k % 2 else .42)) for k, t in enumerate(np.linspace(math.pi / 2 + tau / 10, math.pi / 2 + tau * 1.1, 10, endpoint=False))]; q.add(GOLD, *[moved(face(star(r), m), turn(a) @ to(x, -.785, z)) for a in (90, 180, 270) for x, z, r in ((0, 1.35, .42), (-.5, 2.0, .14), (.5, 2.05, .1), (.48, .6, .15), (-.46, .5, .1))], moved(ball(.09, .09, .1, m), to(0, 0, 2.8))); q.done()
    q = Fair('magicdoor1'); q.paint(deep, (0, .74, -.03, .03, .16, 2.34)); q.paint(GOLD, (0, .05, -.045, .045, .16, 2.34), (.69, .74, -.045, .045, .16, 2.34), (0, .74, -.045, .045, .16, .22), (0, .74, -.045, .045, 2.28, 2.34)); q.add(GOLD, moved(face(star(.24), m), to(.37, -.035, 1.55)), moved(face(star(.1), m), to(.37, -.035, .8)), moved(ball(.035, .035, .035, m), to(.66, -.06, 1.25))); q.done()
    q = Fair('trapdoor1'); q.paint((.16, .11, .08), (-.95, .95, -.95, .95, .02, .07), mat=planks()); q.paint(GOLD, (-1, 1, -1, -.93, .02, .09), (-1, 1, .93, 1, .02, .09), (-1, -.93, -.93, .93, .02, .09), (.93, 1, -.93, .93, .02, .09)); q.done()
    q = Fair('hoop1'); q.add(IRON, rod([(math.cos(t) * 1.35, 0, 1.35 + .06 + math.sin(t) * 1.35) for t in np.linspace(0, tau, 49)], .05, m, 8)); q.add((.2, .14, .1), *[tube([(math.cos(t + d) * 1.35, 0, 1.41 + math.sin(t + d) * 1.35) for d in np.linspace(-.1, .1, 5)], (.06, .1, .11, .1, .06), cloth(), 7) for t in np.linspace(0, tau, 12, endpoint=False)]); q.done()


def fallen():
    """Four heaps of scorched canvas, 4.7 m round and at most half a metre high."""
    for n in range(1, 5):
        q = Fair(f'fallencanvas{n}'); rnd.seed(1250 + n); G = 14; rings = np.linspace(.0, 1, 10)
        hill = lambda x, y: .04 + .40 * max(0, .35 + perlin.noise(V((x * .75, y * .75, n * 5))) * .9 + .3 * math.sin(x * 2.3 + y * 1.4 + n + 2 * perlin.noise(V((x * .5, y * .5, n))))) * (1 - (math.hypot(x, y) / 5.2) ** 4)
        edge = lambda t: 4.7 * (.84 + .3 * perlin.noise(V((math.cos(t) * 1.7, math.sin(t) * 1.7, n * 3))) + .08 * math.sin(t * 9 + n))
        for i in range(G):
            a, b = tau * i / G, tau * (i + 1) / G; cut = 4; v = []
            for k in rings:
                for j in range(cut + 1): t = a + (b - a) * j / cut; r = edge(t) * k; x, y = math.cos(t) * r, math.sin(t) * r; z = min(.5, hill(x, y)) if k < .99 else .025; v.append(V((x, y, z)))
            g = mesh(v, [(k * (cut + 1) + j, (k + 1) * (cut + 1) + j, (k + 1) * (cut + 1) + j + 1, k * (cut + 1) + j + 1) for k in range(len(rings) - 1) for j in range(cut)], cloth(), 1.2); g.shade_smooth(); base = (BLOOD, DIRTY)[i % 2]
            def burnt(x, y, z, base=base): r = math.hypot(x, y) / 4.7; k = min(1, max(0, (perlin.noise(V((x * .9, y * .9, n + 20))) + r * 1.1 - .62) * 2.2)); return tuple(c * (.75 + .4 * perlin.noise(V((x, y, 3)))) * (1 - k) + .018 * k for c in base)
            q.add(burnt, g)
        q.add(aged((.4, .32, .24)), *[rod([(rnd.uniform(-3, 3), rnd.uniform(-3, 3), .32), (rnd.uniform(-1, 1), rnd.uniform(-1, 1), .5), (rnd.uniform(-3, 3), rnd.uniform(-3, 3), .12)], .03, cloth(), 5) for _ in range(3)]); q.done()


CROWD = ('walker1', 'walker2', 'walker3', 'walker5', 'runner1', 'walker7')


def crowd():
    """Six of the dead who sit, their hips at the origin and looking along -y. Their arms are models of their own and turn about the shoulders, whose height src/assets/bigtop.ts reads from `spectatorNN.joint.arm`."""
    import bpy, scans
    for n, name in enumerate(CROWD, 1):
        who = person(name, 420); J, names = who['joints'], list(LIMBS); one = Matrix(); go = {k: one for k in names}; rnd.seed(1260 + n); hips = J['hips']
        bend = lambda at, rot: Matrix.Translation(at) @ rot @ Matrix.Translation(-at); lean = bend(hips, Matrix.Rotation(R((8, -4, 14, 4, 10, 0)[n - 1]), 4, 'X') @ Matrix.Rotation(R((3, -5, 0, 6, -3, 2)[n - 1]), 4, 'Y'))
        go['chest'] = lean; go['head'] = lean @ bend(J['head'], Matrix.Rotation(R((-6, 6, -12, 0, -10, 4)[n - 1]), 4, 'X') @ Matrix.Rotation(R((8, -14, 5, -6, 12, -9)[n - 1]), 4, 'Y'))
        for s, e in (('L', 1), ('R', -1)):
            swing = lambda a, b, want: (b - a).normalized().rotation_difference(V(want).normalized()).to_matrix().to_4x4()
            T = bend(J['thigh' + s], swing(J['thigh' + s], J['calf' + s], (math.copysign(.2, J['thigh' + s].x), -1, -.04))); knee = T @ J['calf' + s]; shin = T @ J['foot' + s]; go['thigh' + s] = T; go['calf' + s] = Matrix.Translation(knee) @ swing(knee, shin, (0, .12, -1)) @ Matrix.Translation(-knee) @ T
            side = math.copysign(1, J['arm' + s].x); hand = J.get('grip' + s, J['fore' + s]); A = lean @ bend(J['arm' + s], swing(J['arm' + s], J['fore' + s], (side * .28, -.38, -.9))); elbow, wrist = A @ J['fore' + s], A @ hand; go['arm' + s] = A; go['fore' + s] = Matrix.Translation(elbow) @ swing(elbow, wrist, (-side * .3, -1, -.12)) @ Matrix.Translation(-elbow) @ A
        co = np.concatenate([who['co'], np.ones((len(who['co']), 1), np.float32)], 1); mats = np.array([np.array(go[k]) for k in names]); lie = np.einsum('vl,lij,vj->vi', who['w'], mats, co)[:, :3] - np.array(hips); arm = sum(who['w'][:, names.index(k + s)] for k in ('arm', 'fore') for s in 'LR')
        for part in ('', 'arms'):
            import bmesh; m = who['mesh'].copy(); m.vertices.foreach_set('co', lie.astype(np.float32).ravel()); m.update()
            if 'custom_normal' in m.attributes: m.attributes.remove(m.attributes['custom_normal'])
            b = bmesh.new(); b.from_mesh(m); b.verts.ensure_lookup_table(); away = [f for f in b.faces if (np.mean([arm[v.index] for v in f.verts]) > .5) != (part == 'arms')]; bmesh.ops.delete(b, geom=away, context='FACES'); b.to_mesh(m); b.free(); m.shade_smooth()
            q = Fair(f'spectator{n}{part}'); q.parts.append(dict(p=dict(parts=[m], size=np.ptp(lie, 0)), m=Matrix(), tint=(.8, .8, .8), fine=False)); q.done()
        a = (lean @ ((J['armL'] + J['armR']) / 2)) - hips; print('AD shoulders', n, [round(x, 3) for x in a], 'sole', round(float(lie[:, 2].min()), 3))


PIECES = dict(ring=ring, stands=stands, walls=walls, curtain=curtain, tentpoles=poles, cannon=cannon, boxes=boxes, fallen=fallen, crowd=crowd)
