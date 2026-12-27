"""Builds the amusement park of level 7: booths, stands, fronts of the attractions, rides and the big top. See src/assets/funfair.ts, and src/data/funfair.ts and props.ts for sizes.

    blender --background --python art/funfair.py [-- name ...]

Needs art/library (art/fetch.py). Writes src/assets/models/funfair.glb and funfair/NN.webp. With names it writes a file with only those, so run it once without afterwards.
Lettering, bulbs and everything that shines is added by the game. The rides are in fairrides.py, the circus in bigtop.py.
x runs along the front, which faces -y, and z is up.
"""
import math, os, sys
import bpy, numpy as np
from mathutils import Matrix, Vector as V, noise as perlin

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
import scans
from scans import piece, scale_to
from blockers import cells, lump, mesh, mound, rnd, rod, surface
from town import beam, block, dirty, face, moved, small
from town import lathe
from city import City
from citythings import Thing

R, tau = math.radians, math.tau
spin = lambda profile, *more: lathe(profile[::-1], *more)  # Its outside is seen when x grows along the profile.
RED, CREAM, TEAL, YELLOW, BLUE, PINK, GREEN = (.5, .045, .04), (.74, .66, .5), (.07, .34, .35), (.78, .5, .07), (.06, .16, .42), (.72, .22, .36), (.1, .34, .14)
GOLD, IRON, DARK, STEEL = (.62, .42, .14), (.26, .26, .28), (.06, .06, .065), (.5, .52, .55)
BLOOD, DIRTY = (.36, .05, .045), (.6, .5, .37)
CANDY = (RED, YELLOW, TEAL, PINK, BLUE, GREEN)


painted = sys.modules['blockers'].__dict__.setdefault('painted', set())  # This file is loaded twice, as the script and by fairrides.py.


def bright(name, size, want, gray, bold=1.0, scan=None):
    """A scan as bright as fresh paint, so that the colors laid over it come out as they are named."""
    if name not in painted:
        painted.add(name); surface(scan or name, size)
        if scan: cells[name] = cells.pop(scan)
        c = cells[name]['color'][..., :3]; mean = c.mean((0, 1)); lum = c.mean(2, keepdims=True); print('BRIGHT', name, mean)
        c[:] = np.clip((c / mean * (1 - gray) + lum / lum.mean() * gray - 1) * bold * want + want, 0, 1)
    return surface(name, size)


# The tools for round things in town.py ask for metal_plate by name, whose pattern of ribs belongs on floors. They get smooth painted metal.
plate = lambda: bright('metal_plate', 256, .84, .75, scan='green_metal_rust')
wood = lambda: bright('wood_peeling_paint_weathered', 512, .8, .6, .55)
cloth = lambda: surface('rough_linen', 256)
plush = lambda: surface('curly_teddy_natural', 256)
planks = lambda: surface('weathered_planks')
plate()
turn = lambda a: Matrix.Rotation(R(a), 4, 'Z')
to = lambda x, y, z=0.0: Matrix.Translation((x, y, z))


def aged(tint, much=.35, seed=0.0, high=3.0):
    """Paint that rain has run down, darkest at the ground."""
    def f(x, y, z):
        n = perlin.noise(V((x * .9 + seed, y * .9, z * .5))) * .6 + perlin.noise(V((x * 3.1, y * 3.1 + seed, z * 1.1))) * .4; k = 1 - much * (.5 + n) - .3 * max(0, 1 - z / (high * .4)) ** 2
        return tuple(min(1, max(.01, c * k + .02 * (1 - k))) for c in tint)
    return f


def ball(rx, ry, rz, mat, n=10, m=7, metres=1.2):
    """An egg round the origin."""
    v = [V((math.sin(math.pi * j / m) * math.cos(tau * i / n) * rx, math.sin(math.pi * j / m) * math.sin(tau * i / n) * ry, -math.cos(math.pi * j / m) * rz)) for j in range(m + 1) for i in range(n)]
    f = [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for j in range(1, m - 1) for i in range(n)] + [(i, n + (i + 1) % n, n + i) for i in range(n)] + [((m - 1) * n + i, (m - 1) * n + (i + 1) % n, m * n + i) for i in range(n)]
    g = mesh(v, f, mat, metres); g.shade_smooth(); return g


def tube(points, radii, mat, sides=8):
    """Like rod(), but thicker in some places than in others."""
    m = rod(points, 1, mat, sides); P = [V(p) for p in points]
    for i, v in enumerate(m.vertices): c = P[min(len(P) - 1, i // sides)]; r = radii if isinstance(radii, (int, float)) else radii[min(len(P) - 1, i // sides)]; v.co = c + (v.co - c) * r
    m.shade_smooth(); return m


def drape(p0, p1, p2, p3, nu, nv, mat, sag=0.0, wave=0.0, rag=0.0, metres=1.2, seed=0.0):
    """A sheet of cloth between four corners, p0 to p1 along its lower edge. `rag` tears the lower edge."""
    P = [V(p) for p in (p0, p1, p2, p3)]; n = (P[1] - P[0]).cross(P[3] - P[0]).normalized(); v = []
    for j in range(nv + 1):
        for i in range(nu + 1):
            a, b = i / nu, j / nv; q = P[0].lerp(P[1], a).lerp(P[3].lerp(P[2], a), b); q.z -= sag * 4 * b * (1 - b); q += n * wave * math.sin(a * nu * 1.9 + seed + b * 2)
            if j == 0 and rag: q += (P[3] - P[0]).normalized() * rag * max(0, perlin.noise(V((a * 6 + seed, seed, 0))) + .25) * 1.4
            v.append(q)
    g = mesh(v, [(j * (nu + 1) + i, j * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i) for j in range(nv) for i in range(nu)], mat, metres); g.shade_smooth(); return g


def both(m):
    """The same with a back to it."""
    b = m.copy(); b.flip_normals(); return [m, b]


class Fair(City, Thing):
    def paint(self, tint, *boxes, mat=None, much=.35): self.bars(aged(tint, much, rnd.random() * 9), mat or wood(), *boxes)

    def awning(self, x0, x1, y0, y1, low, high, a, b, stripes=None, drop=.28, sag=.05, torn=()):
        """Striped cloth from the back at y1, `high`, down to the front at y0, `low`, with a scalloped edge."""
        n = stripes or max(4, round((x1 - x0) / .5)); w = (x1 - x0) / n
        for i in range(n):
            if i in torn: continue
            l, r, tint = x0 + i * w, x0 + (i + 1) * w, aged((a, b)[i % 2], .4, i, 6); self.add(tint, *both(drape((l, y0, low), (r, y0, low), (r, y1, high), (l, y1, high), 2, 5, cloth(), sag, seed=i)))
            k = 5; edge = [V((l, y0, low))] + [V((l + w * j / k, y0 - .01, low - drop * (.45 + .55 * math.sin(math.pi * j / k)))) for j in range(k + 1)] + [V((r, y0, low))]; self.add(tint, *both(mesh(edge, [tuple(range(len(edge)))], cloth(), 1.2)))
        for x in (x0, x1): self.add(aged(a, .4, 3, 6), *both(mesh([V((x, y0, low - drop * .5)), V((x, y1, high - drop)), V((x, y1, high)), V((x, y0, low))], [(0, 1, 2, 3)], cloth(), 1.2)))

    def tent(self, x, y, r, wall, peak, a, b, gores=16, sides=True, open_=(), over=.18, flag=True, flat=1.0):
        """A round tent. `open_` are the gores without a wall."""
        for i in range(gores):
            p, q = tau * i / gores, tau * (i + 1) / gores; at = lambda t, k, z: V((x + math.cos(t) * r * k, y + math.sin(t) * r * k * flat, z)); tint = aged((a, b)[i % 2], .4, i * .7, 7)
            self.add(tint, *both(drape(at(p, 1 + over, wall), at(q, 1 + over, wall), at(q, .03, peak), at(p, .03, peak), 2, 6, cloth(), (peak - wall) * .13, seed=i)))
            e = [at(p, 1 + over, wall)] + [at(p + (q - p) * j / 4, 1 + over, wall - .28 * (.4 + .6 * math.sin(math.pi * j / 4))) for j in range(5)] + [at(q, 1 + over, wall)]; self.add(tint, *both(mesh(e, [tuple(range(7))], cloth(), 1.2)))
            if sides and i not in open_: self.add(tint, *both(drape(at(p, 1, 0), at(q, 1, 0), at(q, 1, wall + .1), at(p, 1, wall + .1), 3, 3, cloth(), 0, .03, .1, seed=i)))
        self.add(GOLD, moved(ball(.09, .09, .12, plate()), to(x, y, peak + .1)))
        if flag: self.add(IRON, rod([(x, y, peak), (x, y, peak + .9)], .02, plate(), 5)); self.add(aged(a, .3), *both(drape((x, y, peak + .55), (x + .55, y, peak + .66), (x + .02, y, peak + .88), (x, y, peak + .88), 4, 2, cloth(), 0, .05)))

    def teddy(self, x, y, z, s=1.0, way=0, tint=(.62, .42, .24), tip=(0, 0), low=False, belly=None):
        """A stuffed bear that sits. About .62 m high at s 1."""
        n, m = (6, 4) if low else (9, 6); M = to(x, y, z) @ turn(way) @ Matrix.Rotation(R(tip[0]), 4, 'X') @ Matrix.Rotation(R(tip[1]), 4, 'Y') @ Matrix.Diagonal((s, s, s, 1)); f = plush()
        egg = lambda a, b, c, px, py, pz, mat=f: moved(ball(a, b, c, mat, n, m, .6), M @ to(px, py, pz)); d = tuple(c * .75 for c in tint)
        self.add(tint, egg(.17, .15, .19, 0, 0, .18), egg(.145, .135, .13, 0, -.02, .45), *[egg(.05, .03, .055, e * .11, 0, .56) for e in (-1, 1)], *[egg(.06, .15, .062, e * .12, -.18, .06) for e in (-1, 1)], *[egg(.05, .06, .12, e * .18, -.05, .23) for e in (-1, 1)])
        self.add(belly or tuple(min(1, c * 1.35 + .06) for c in tint), egg(.115, .06, .13, 0, -.105, .18), egg(.062, .06, .05, 0, -.13, .42), *[egg(.045, .015, .045, e * .12, -.325, .07) for e in (-1, 1)])
        self.add((.015, .013, .013), egg(.022, .018, .017, 0, -.187, .44, plate()), *[egg(.016, .012, .018, e * .052, -.138, .49, plate()) for e in (-1, 1)])

    def rabbit(self, x, y, z, s=1.0, way=0, tint=PINK, tip=(0, 0)):
        self.teddy(x, y, z, s, way, tint, tip, True); M = to(x, y, z) @ turn(way) @ Matrix.Rotation(R(tip[0]), 4, 'X') @ Matrix.Rotation(R(tip[1]), 4, 'Y') @ Matrix.Diagonal((s, s, s, 1)); self.add(tint, *[moved(ball(.045, .025, .16, plush(), 7, 5, .6), M @ to(e * .07, .02, .66) @ Matrix.Rotation(R(e * 12), 4, 'Y')) for e in (-1, 1)])

    def toys(self, x0, x1, y, z, n, s=.6, deep=.05, tip=0):
        """A row of prizes on a shelf."""
        for i in range(n):
            x = x0 + (x1 - x0) * (i + .5) / n + rnd.uniform(-.04, .04); k = rnd.random(); way = rnd.uniform(-20, 20); t = (tip + rnd.uniform(-6, 6), rnd.uniform(-10, 10)); q = s * rnd.uniform(.85, 1.1); tint = rnd.choice(((.62, .42, .24), PINK, (.2, .42, .62), (.7, .62, .5), YELLOW, (.36, .22, .5), (.8, .78, .74)))
            if k < .55: self.teddy(x, y + rnd.uniform(-deep, deep), z, q, way, tint, t, True)
            elif k < .85: self.rabbit(x, y + rnd.uniform(-deep, deep), z, q * .95, way, tint, t)
            else: self.put(duck(), x, y, z, way - 90, scale_to(duck(), z=.42 * q), (1, 1, 1))

    def confetti(self, w, d, n=26, z=.012):
        for c in CANDY: self.add(c, *[moved(face([(-.03, -.018, 0), (.03, -.018, 0), (.03, .018, .006), (-.03, .018, 0)], cloth(), 1.2), to(rnd.uniform(-w / 2, w / 2), rnd.uniform(-d / 2, d / 2), z + rnd.random() * .01) @ turn(rnd.uniform(0, 360))) for _ in range(n // 6)])


def duck(): return piece('rubber_duck_toy', tris=260, size=128)
def horse(tris=1500): return piece('horse_statue_01', tris=tris, size=256)


# ---- booths and stands
def gamebooth(n):
    """5 by 3 m. 1 ring toss, 2 darts and balloons, 3 ducks in a trough, 4 cans to knock down."""
    q = Fair(f'gamebooth{n}'); rnd.seed(900 + n); a, b = ((RED, CREAM), (BLUE, CREAM), (TEAL, YELLOW), (PINK, CREAM))[n - 1]; m = plate(); x = 2.4
    q.paint(tuple(c * .8 for c in b), (-x, x, 1.3, 1.42, 0, 2.7)); q.paint(a, (-x, -x + .1, .1, 1.42, 0, 2.5), (x - .1, x, .1, 1.42, 0, 2.5)); q.add((.3, .24, .18), face([(-x, -1.2, .06), (x, -1.2, .06), (x, 1.3, .06), (-x, 1.3, .06)], planks()))
    q.paint(a, (-x, x, -1.35, -1.25, 0, .92)); q.paint(b, *[(-x + .16 + i * .8, -x + .72 + i * .8, -1.38, -1.35, .14, .78) for i in range(6)]); q.paint((.4, .28, .17), (-x - .06, x + .06, -1.45, -1.0, .92, .99), mat=planks())
    q.add(aged(b, .3), *[beam((s * x, -1.3, 0), (s * x, -1.3, 2.35), .1, .1, wood()) for s in (-1, 1)]); q.awning(-x - .1, x + .1, -.75, 1.4, 2.42, 3.0, a, b, 11, torn=(() if n % 2 else (7,)))
    q.paint(a, (-x, x, 1.2, 1.36, 2.95, 3.5)); q.add(IRON, rod([(-x, -1.3, 2.35), (x, -1.3, 2.35)], .03, m, 6))
    for z in (1.35, 1.95): q.paint((.4, .28, .17), (-x + .1, x - .1, .95, 1.3, z - .05, z), mat=planks()); q.toys(-x + .2, x - .2, 1.1, z, 6, .72)
    for s in (-1, 1): q.teddy(s * 2.05, -1.18, 2.35 - .82, .62, s * 14, rnd.choice((PINK, (.62, .42, .24))), (0, 0), True); q.add(IRON, rod([(s * 2.05, -1.2, 1.95), (s * 2.05, -1.28, 2.35)], .008, m, 4))
    if n == 1:
        for i in range(24): bx, by = -1.5 + (i % 8) * .42, -.5 + (i // 8) * .4; q.turned((GREEN, (.5, .3, .1), (.3, .42, .3))[i % 3], bx, by, [(.06, .06), (.32, .062), (.42, .022), (.52, .024), (.52, 0)], 7)
        for i in range(9): c = V((rnd.uniform(-1.7, 1.7), rnd.uniform(-1.3, .4), 1.0 if i < 3 else .1)); c.y = -1.2 if i < 3 else c.y; q.add(CANDY[i % 6], rod([c + V((math.cos(t) * .09, math.sin(t) * .09, 0)) for t in np.linspace(0, tau, 13)], .012, m, 5))
    if n == 2:
        q.paint((.16, .1, .08), (-1.9, 1.9, 1.0, 1.08, .3, 1.28)); q.add((.8, .3, .3), *[])
        for i in range(27):
            if i % 7 == 3: continue
            q.add(CANDY[(i * 5 + i // 9) % 6], moved(ball(.1, .1, .12, m, 9, 6), to(-1.7 + (i % 9) * .42, .92, .46 + (i // 9) * .3)))
        for i in range(8): x0 = -1.6 + i * .3; q.add(CANDY[i % 6], rod([(x0, -1.2, 1.0), (x0 + .04, -1.05, 1.0)], .008, m, 4))
    if n == 3:
        q.paint((.1, .3, .4), (-2, 2, -.9, -.8, .06, .72), (-2, 2, .3, .4, .06, .72), (-2, -1.9, -.8, .3, .06, .72), (1.9, 2, -.8, .3, .06, .72)); q.add((.04, .1, .08), face([(-1.9, -.8, .58), (1.9, -.8, .58), (1.9, .3, .58), (-1.9, .3, .58)], m, 2.4))
        for i in range(13): q.put(duck(), -1.7 + i * .28, -.25 + .28 * math.sin(i * 1.9), .55, rnd.uniform(0, 360), scale_to(duck(), z=.24), (1, 1, 1), (0, 0) if i % 5 else (160, 0))
    if n == 4:
        for cx in (-1.4, 0, 1.4):
            q.turned((.5, .34, .2), cx, .35, [(.06, .28), (.9, .28), (.92, .3), (.96, .3), (.96, 0)], 12)
            if cx: [q.turned((STEEL, RED)[(i + j) % 2], cx - .2 + .2 * i + .1 * j, .35, [(.96 + .17 * j, .055), (1.12 + .17 * j, .055), (1.12 + .17 * j, 0)], 8) for j in range(3) for i in range(3 - j)]
        for i in range(6): q.add((.6, .56, .48), moved(ball(.045, .045, .045, m, 7, 5), to(-.9 + i * .13, -1.2, 1.04)))
        for i in range(5): q.add(STEEL, moved(rod([(-.08, 0, 0), (.08, 0, 0)], .055, m, 8), to(rnd.uniform(-1, 1), rnd.uniform(-.8, .3), .12) @ turn(rnd.uniform(0, 180))))
    q.done()


def foodstand(n):
    """4 by 2.6 m. 1 candy floss, 2 hot dogs, 3 popcorn, 4 caramel apples and drinks."""
    q = Fair(f'foodstand{n}'); rnd.seed(930 + n); a, b = ((PINK, CREAM), (RED, YELLOW), (YELLOW, CREAM), (GREEN, CREAM))[n - 1]; m = plate(); x, y = 1.95, 1.2
    q.paint(b, (-x, x, y - .1, y, 0, 2.6), (-x, -x + .1, -y, y, 0, 2.6), (x - .1, x, -y, y, 0, 2.6), (-x, x, -y, -y + .1, 0, 1.0), (-x, x, -y, -y + .1, 2.3, 2.6)); q.paint(a, (-x - .02, x + .02, -y - .03, -y, 0, .3), (-x - .02, x + .02, -y - .03, -y, .82, .98), (-x - .02, x + .02, -y - .03, -y, 2.32, 2.6))
    q.add((.62, .64, .66), *block(-x + .1, x - .1, -y - .22, -y + .35, .98, 1.04, m)); q.add((.05, .045, .04), face([(-x + .1, y - .12, 1), (x - .1, y - .12, 1), (x - .1, y - .12, 2.4), (-x + .1, y - .12, 2.4)], m)); q.add((.5, .46, .4), face([(-x, -y, 2.6), (x, -y, 2.6), (x, y, 2.6), (-x, y, 2.6)], surface('bitumen', 256)))
    q.awning(-x - .15, x + .15, -y - .55, y + .1, 2.62, 3.05, a, b, 9, torn=((2,) if n == 3 else ()))
    if n == 1:
        q.turned(STEEL, -.9, -.75, [(1.04, .3), (1.1, .42), (1.26, .44), (1.28, .4), (1.12, .3), (1.12, 0)], 16); q.add((.85, .42, .6), moved(ball(.3, .3, .14, plush()), to(-.9, -.75, 1.22)))
        for i in range(7): px = .1 + i * .26; q.add((.8, .76, .66), rod([(px, -1.12, 1.04), (px, -1.12, 1.4)], .01, m, 4)); q.add(((.85, .42, .6), (.4, .66, .82))[i % 2], moved(ball(.12, .12, .17, plush(), 9, 6), to(px, -1.12, 1.52)))
    if n == 2:
        q.add(STEEL, *block(-1.4, .2, -1.2, -.6, 1.04, 1.16, m)); [q.add((.34, .1, .05), moved(tube([(-.2, 0, 0), (0, 0, .015), (.2, 0, 0)], .026, m, 7), to(-1.1 + (i % 3) * .46, -1.1 + (i // 3) * .1, 1.19) @ turn(rnd.uniform(-8, 8)))) for i in range(12)]
        for i, c in enumerate((RED, YELLOW)): q.turned(c, .7 + i * .18, -1.15, [(1.04, .045), (1.2, .045), (1.24, .012), (1.3, .006)], 8)
        q.add((.55, .2, .08), moved(tube([(-1.1, 0, .05), (-.5, 0, -.04), (.5, 0, -.04), (1.1, 0, .05)], .17, m, 10), to(0, -.4, 3.42))); q.add((.72, .5, .26), *[moved(ball(1.05, .22, .2, plush(), 14, 7), to(0, -.4 + s * .2, 3.28)) for s in (-1, 1)]); q.add(IRON, *[rod([(s * .6, -.4, 2.8), (s * .6, -.4, 3.2)], .03, m, 5) for s in (-1, 1)])
    if n == 3:
        q.add(aged(RED), *block(-1.2, .1, -1.15, -.5, 1.04, 1.3, m), *block(-1.2, .1, -1.15, -.5, 2.0, 2.14, m)); q.add(GOLD, *[rod([(px, py, 1.3), (px, py, 2.0)], .02, m, 5) for px in (-1.18, .08) for py in (-1.13, -.52)]); q.add((.85, .74, .45), moved(ball(.58, .28, .26, plush(), 14, 6, .5), to(-.55, -.82, 1.38)))
        for i in range(6): px = .45 + i * .2; q.add((RED, CREAM)[i % 2], *block(px - .06, px + .06, -1.24, -1.12, 1.04, 1.24, cloth())); q.add((.85, .74, .45), moved(ball(.07, .07, .05, plush(), 7, 5, .5), to(px, -1.18, 1.26)))
    if n == 4:
        for i in range(10): px = -1.5 + i * .19; q.add((.42, .04, .02), moved(ball(.075, .075, .07, m, 9, 6), to(px, -1.12 + (i % 2) * .16, 1.12))); q.add((.75, .66, .5), rod([(px, -1.12 + (i % 2) * .16, 1.18), (px, -1.12 + (i % 2) * .16, 1.34)], .008, m, 4))
        for i, c in enumerate((RED, (.8, .5, .1), GREEN)): q.turned(c, .8 + i * .34, -1.0, [(1.04, .13), (1.5, .13), (1.52, .15), (1.6, .15), (1.6, 0)], 12)
    for i in range(3): q.put(small('can_rusted', 90), rnd.uniform(-1.8, 1.8), -y - .3 - rnd.random() * .3, 0, rnd.uniform(0, 360), 1, (1, 1, 1))
    q.confetti(4, 2.6); q.done()


def shootgallery():
    """14 by 3 m. The targets and the prize are the game's, see galleryparts() in fairrides.py."""
    q = Fair('shootgallery1'); rnd.seed(940); m = plate(); x = 6.9
    q.paint((.1, .2, .3), (-x, x, 1.2, 1.4, 0, 3.4)); q.paint(RED, (-x, -x + .15, -1.4, 1.4, 0, 3.2), (x - .15, x, -1.4, 1.4, 0, 3.2), (-x, x, -1.4, -1.25, 0, .85)); q.paint(YELLOW, *[(-x + .3 + i * 1.15, -x + 1.05 + i * 1.15, -1.44, -1.4, .15, .68) for i in range(12)]); q.paint((.4, .28, .17), (-x, x, -1.5, -.95, .85, .93), mat=planks())
    # Painted hills in three rows, each lower than the one behind it.
    for k, (y, h, c) in enumerate(((.95, 2.1, (.08, .2, .22)), (.55, 1.5, (.12, .28, .12)), (.1, 1.0, (.3, .26, .08)))):
        top = lambda t: h + .22 * math.sin(t * (1.1 + k * .4) + k) + .1 * math.sin(t * 2.7 + k * 2); xs = np.linspace(-6.7, 6.7, 40); q.add(aged(c, .3), mesh([V((t, y, 0)) for t in xs] + [V((t, y, top(t))) for t in xs], [(i, i + 1, 41 + i, 40 + i) for i in range(39)], wood()))
    q.add(STEEL, *[rod([(-6.6, y, z), (6.6, y, z)], .025, m, 6) for y, z in ((.36, 1.42), (.76, 1.98))])
    q.add(aged((.8, .74, .5), .2), moved(rod([(0, -.03, 0), (0, .03, 0)], .42, m, 20), to(4.9, 1.14, 2.75)))
    q.awning(-x - .1, x + .1, -.5, 1.4, 3.0, 3.6, RED, CREAM, 26, torn=(8, 19))
    for i in range(5): gx = -5.2 + i * 2.6; q.add((.2, .12, .06), moved(tube([(0, .3, 0), (0, .05, .02), (0, -.12, -.06)], (.024, .034, .03), wood(), 7), to(gx, -1.2, .99) @ turn(rnd.uniform(-30, 30)))); q.add(DARK, moved(rod([(0, .02, .03), (0, .72, .03)], .014, m, 6), to(gx, -1.2, .99) @ turn(rnd.uniform(-30, 30))))
    q.toys(-6.6, -4.6, -.6, .06, 3, .9); q.confetti(13, 3, 60); q.done()


def dollbooth():
    """6 by 3 m. Only the box with its shelves: the clown dolls are doll1."""
    q = Fair('dollbooth1'); rnd.seed(950); x = 2.9; q.paint((.34, .05, .1), (-x, x, 1.25, 1.4, 0, 3.0), (-x, -x + .14, -1.4, 1.4, 0, 2.9), (x - .14, x, -1.4, 1.4, 0, 2.9), (-x, x, -1.4, -1.28, 0, .5)); q.paint(GOLD, (-x - .05, x + .05, -1.48, -1.3, .5, .58), (-x, x, -1.44, -1.4, .08, .14))
    for i, (y, z) in enumerate(((-.6, .7), (.15, 1.15), (.85, 1.6))): q.paint((.26, .15, .1), (-x + .14, x - .14, y - .35, y + .38, z - .5, z), mat=planks())
    q.awning(-x - .1, x + .1, -.1, 1.4, 2.95, 3.3, (.34, .05, .1), CREAM, 12); [q.add((.5, .03, .06), *both(drape((s * 2.75, -1.25, .6), (s * 2.1, -1.2, .6), (s * 2.6, -1.0, 2.8), (s * 2.8, -1.0, 2.8), 5, 5, surface('velour_velvet', 256), 0, .05))) for s in (-1, 1)]; q.done()
    d = Fair('doll1'); skin, m = (.82, .78, .72), plate(); velvet = surface('velour_velvet', 256)
    d.add((.5, .04, .06), moved(ball(.17, .14, .2, velvet), to(0, 0, .19)), *[moved(ball(.06, .17, .06, velvet), to(s * .1, -.2, .06)) for s in (-1, 1)], *[moved(ball(.05, .05, .14, velvet), to(s * .19, -.05, .24) @ Matrix.Rotation(R(s * 18), 4, 'Y')) for s in (-1, 1)])
    d.add(CREAM, *both(mesh([V((math.cos(t) * r, math.sin(t) * r * .9, .38 + (.02 if k % 2 else -.02))) for r in (.06, .2) for k, t in enumerate(np.linspace(0, tau, 24, endpoint=False))], [(i, (i + 1) % 24, 24 + (i + 1) % 24, 24 + i) for i in range(24)], cloth())), *[moved(ball(.05, .05, .05, plush(), 7, 5), to(0, -.14, z)) for z in (.16, .27)], *[moved(ball(.045, .07, .04, m, 7, 5), to(s * .1, -.38, .06)) for s in (-1, 1)])
    d.add(skin, moved(ball(.135, .125, .15, m, 14, 10), to(0, -.01, .53)), *[moved(ball(.035, .035, .04, m, 7, 5), to(s * .22, -.1, .12)) for s in (-1, 1)]); d.add((.75, .2, .03), *[moved(ball(.075, .075, .085, plush(), 8, 6, .4), to(s * .135, .02, .56 + k * .07)) for s in (-1, 1) for k in (0, 1)])
    d.add((.6, .01, .01), moved(ball(.03, .03, .03, m, 9, 7), to(0, -.14, .53)), tube([(-.075, -.108, .5), (-.05, -.122, .465), (0, -.128, .452), (.05, -.122, .465), (.075, -.108, .5)], (.006, .012, .014, .012, .006), m, 6))
    d.add((.01, .01, .012), *[moved(ball(.024, .01, .034, m, 8, 6), to(s * .05, -.122, .575)) for s in (-1, 1)]); d.add((.9, .88, .7), *[moved(ball(.008, .006, .01, m, 6, 5), to(s * .05, -.131, .58)) for s in (-1, 1)]); d.add((.05, .1, .3), moved(tube([(0, 0, .66), (0, 0, .7), (.03, 0, .86)], (.08, .07, .01), velvet, 10), Matrix())); d.done()


def highstriker():
    """The tower with its scale, and the pad. The puck and the bell move and are the game's: strikerpuck1, strikerbell1."""
    q = Fair('highstriker1'); m = plate(); q.paint((.3, .2, .12), (-1.1, 1.1, -1.1, 1.1, 0, .14), mat=planks()); q.paint(RED, (-.42, .42, .5, .68, .14, 5.7)); q.paint(CREAM, (-.3, .3, .47, .5, .5, 5.5)); q.paint(YELLOW, (-.5, -.4, .44, .72, .14, 5.8), (.4, .5, .44, .72, .14, 5.8), (-.5, .5, .44, .72, 5.7, 5.86))
    q.add(STEEL, *[rod([(s * .07, .45, .5), (s * .07, .45, 5.45)], .014, m, 5) for s in (-1, 1)]); q.add((.04, .04, .04), *[k for i in range(20) for k in block(-.28, -.28 + (.16 if i % 5 else .3), .46, .47, .7 + i * .24, .73 + i * .24, m)]); q.add(IRON, *[beam((s * .4, .68, 2.6), (s * .95, 1.05, .14), .08, .08, m) for s in (-1, 1)])
    q.add((.1, .1, .1), *block(-.3, .3, -.75, .0, .14, .3, surface('rubber_tiles', 256))); q.turned(RED, 0, -.4, [(.3, .17), (.4, .17), (.42, .15), (.42, 0)], 14); q.add((.4, .26, .14), rod([(.55, -.6, .2), (.95, .3, 1.05)], .025, wood(), 7)); q.add(aged((.3, .2, .14)), moved(rod([(-.17, 0, 0), (.17, 0, 0)], .11, wood(), 12), to(.53, -.64, .27) @ turn(60)))
    M = to(0, .5, 6.5); q.add(aged((.82, .78, .72), .2), moved(ball(.5, .16, .56, m, 18, 10), M)); q.add((.7, .02, .02), moved(ball(.11, .1, .11, m), to(0, .3, 6.5)), tube([(-.28, .37, 6.4), (-.16, .33, 6.26), (0, .32, 6.2), (.16, .33, 6.26), (.28, .37, 6.4)], (.02, .05, .06, .05, .02), m, 7)); q.add((.75, .24, .03), *[moved(ball(.2, .16, .24, plush(), 9, 7, .6), to(s * .52, .55, 6.62)) for s in (-1, 1)]); q.add((.02, .02, .02), *[moved(ball(.08, .04, .12, m, 9, 7), to(s * .19, .35, 6.68)) for s in (-1, 1)]); q.done()
    p = Fair('strikerpuck1'); p.add((.75, .1, .04), *block(-.1, .1, -.06, .04, -.06, .06, m)); p.done(); b = Fair('strikerbell1'); b.turned(GOLD, 0, 0, [(-.12, .19), (-.09, .18), (.02, .13), (.09, .08), (.11, 0)], 16); b.add(IRON, moved(ball(.035, .035, .035, m, 7, 5), to(0, 0, -.12))); b.done()


def ticketkiosk():
    q = Fair('ticketkiosk1'); rnd.seed(955); r, n = .95, 8; m = plate(); at = lambda i, k=1.0: (math.cos(tau * (i + .5) / n) * r * k, math.sin(tau * (i + .5) / n) * r * k)
    for i in range(n):
        a, b = at(i), at(i + 1); c = (RED, CREAM)[i % 2]; q.add(aged(c), face([(*a, 0), (*b, 0), (*b, 1.0), (*a, 1.0)], wood()), face([(*a, 2.1), (*b, 2.1), (*b, 2.5), (*a, 2.5)], wood())); q.add(aged(GOLD), beam((*a, 0), (*a, 2.5), .09, .09, m))
        q.add((.02, .02, .025), face([(*a, 1.0), (*b, 1.0), (*b, 2.1), (*a, 2.1)], m))
    q.add(aged((.5, .34, .2)), *[face([(*at(i, 1.12), 1.02) for i in range(n)], planks())]); q.tent(0, 0, 1.02, 2.5, 3.5, RED, CREAM, 16, False); q.confetti(2.4, 2.4, 18); q.done()


def smalltent(n):
    q = Fair(f'smalltent{n}'); rnd.seed(960 + n); a, b = ((RED, CREAM), ((.24, .1, .32), (.62, .46, .12)), (TEAL, CREAM))[n - 1]; g = 16; q.tent(0, 0, 2.15, 2.1, 4.0, a, b, g, True, (12, 11))
    q.add((.03, .025, .03), *[drape((-.8, -1.7, .02), (.8, -1.7, .02), (.6, -1.6, 2.1), (-.6, -1.6, 2.1), 2, 2, cloth())]); q.add(IRON, *[rod([(math.cos(t) * 2.45, math.sin(t) * 2.45, 2.05), (math.cos(t) * 2.5, math.sin(t) * 2.5, .02)], .01, plate(), 4) for t in np.linspace(0, tau, 8, endpoint=False) + .2])
    for s in (-1, 1): q.add(a, *both(drape((s * .55, -2.2, .05), (s * 1.0, -2.0, .05), (s * .85, -2.05, 2.1), (s * .3, -2.2, 2.1), 4, 4, cloth(), 0, .06)))
    q.done()


def popcorncart():
    q = Fair('popcorncart1'); m = plate(); q.paint(RED, (-.7, .7, -.35, .35, .55, 1.0), mat=m); q.add(GOLD, *[rod([(x, y, 1.0), (x, y, 1.75)], .02, m, 6) for x in (-.68, .68) for y in (-.33, .33)]); q.paint(RED, (-.78, .78, -.43, .43, 1.75, 1.86), mat=m); q.add(aged(RED), *[moved(ball(.7, .38, .2, m, 14, 7), to(0, 0, 1.86))])
    q.add((.85, .72, .42), moved(ball(.62, .3, .2, plush(), 14, 6, .5), to(0, 0, 1.06))); q.add(STEEL, moved(spin([(0, .15), (.22, .17), (.24, 0)], m, 12), to(.1, 0, 1.4) @ Matrix.Rotation(R(-90), 4, 'Y')))
    for y in (-.42, .42): c = V((-.45, y, .45)); q.add(aged((.6, .1, .08)), rod([c + V((math.cos(t) * .43, 0, math.sin(t) * .43)) for t in np.linspace(0, tau, 21)], .025, m, 6), *[rod([c, c + V((math.cos(t) * .43, 0, math.sin(t) * .43))], .012, m, 4) for t in np.linspace(0, tau, 10, endpoint=False)])
    q.add(IRON, rod([(.6, -.3, 0), (.6, -.3, .6)], .025, m, 5), rod([(.6, .3, 0), (.6, .3, .6)], .025, m, 5), rod([(.7, -.3, .92), (1.0, -.3, 1.0), (1.0, .3, 1.0), (.7, .3, .92)], .02, m, 6)); q.add((.85, .72, .42), *[moved(ball(.03, .028, .025, plush(), 6, 4, .3), to(rnd.gauss(.1, .5), -.5 + rnd.gauss(0, .2), .02)) for _ in range(26)]); q.done()


# ---- small things
def prizeheap(n):
    q = Fair(f'prizeheap{n}'); rnd.seed(970 + n)
    for i in range(24):
        k = i / 24; x, y = rnd.gauss(0, .62) * (1 - k * .5), rnd.gauss(0, .26) * (1 - k * .5); z = .5 * k * max(0, 1 - (x / 1.4) ** 2); s = rnd.uniform(.5, 1.0); t = (rnd.uniform(-90, 60), rnd.uniform(-60, 60)); x = max(-1.2, min(1.2, x)); y = max(-.45, min(.45, y)); c = rnd.choice(((.62, .42, .24), PINK, (.2, .42, .62), (.7, .62, .5), YELLOW, (.36, .22, .5)))
        (q.teddy if i % 3 else q.rabbit)(x, y, z + .08, s, rnd.uniform(0, 360), c, t, *((True,) if i % 3 else ()))
    if n == 2: q.teddy(0, .15, .35, 1.7, 8, (.55, .36, .2), (-8, 6))
    q.done()


def prizebox():
    q = Fair('prizebox1'); rnd.seed(975); q.paint(PINK, (-.55, .55, -.45, .45, .02, .7)); q.paint(YELLOW, *[(x - .05, x + .05, -.48, .48, .02, .72) for x in (-.5, 0, .5)], (-.58, .58, -.48, -.45, .02, .12), (-.58, .58, -.48, -.45, .6, .72))
    q.tilted(aged(PINK), wood(), (1.16, .96, .05), (.04, .12, .86), (14, 0, 6)); q.toys(-.45, .45, -.2, .52, 3, .6, .08, -20); q.done()


def clownbin():
    """A litter bin with a clown's head for a lid. Its mouth is the hole."""
    q = Fair('clownbin1'); m = plate(); q.turned(aged(BLUE), 0, 0, [(0, .33), (.04, .35), (.7, .37), (.72, .39), (.78, .39)], 18); q.add(YELLOW, *[moved(face([(math.cos(t) * .06 * (1 if k % 2 else .45), 0, math.sin(t) * .06 * (1 if k % 2 else .45)) for k, t in enumerate(np.linspace(0, tau, 10, endpoint=False))], m), turn(a) @ to(0, -.372, z)) for a in range(0, 360, 45) for z in (.25, .52)])
    q.add(aged((.8, .77, .72), .25), moved(ball(.37, .36, .36, m, 18, 12), to(0, 0, .95))); q.add((.6, .02, .02), moved(ball(.075, .07, .075, m), to(0, -.37, 1.0)), tube([(math.cos(t) * .17, -.33 + abs(math.sin(t)) * -.01, .84 + math.sin(t) * .1) for t in np.linspace(0, tau, 21)], .03, m, 7)); q.add((.01, .01, .01), moved(ball(.16, .05, .09, m, 14, 8), to(0, -.31, .84)), *[moved(ball(.045, .02, .07, m, 9, 7), to(s * .13, -.33, 1.1)) for s in (-1, 1)])
    q.add((.75, .24, .03), *[moved(ball(.14, .13, .16, plush(), 9, 7, .5), to(s * .36, .03, 1.02)) for s in (-1, 1)]); q.turned(RED, 0, 0, [(1.24, .19), (1.27, .2), (1.29, .13), (1.42, .11), (1.44, 0)], 12); q.done()


def poles():
    q = Fair('bulbpole1'); m = plate(); r = .055
    q.turned(aged(GREEN), 0, 0, [(0, .17), (.12, .16), (.16, .1), (.5, .08), (.55, .06), (4.5, .05), (4.55, .09), (4.62, .09), (4.7, .03), (4.8, .06), (4.92, 0)], 12); q.add(CREAM, rod([(math.cos(t) * .075, math.sin(t) * .075, .7 + t * .19) for t in np.linspace(0, 19, 90)], .013, m, 4)); q.done()
    p = Fair('loudhorn1'); p.turned(aged(IRON), 0, 0, [(0, .16), (.1, .15), (.14, .07), (4.0, .05), (4.1, 0)], 10); horn = small('Megaphone_01', 500)
    for a in (-90, 30, 150): p.add(aged((.55, .55, .5)), moved(spin([(0, .05), (.12, .06), (.3, .12), (.44, .21), (.46, .22), (.44, .2), (.2, .05)], m, 14), turn(a) @ to(.06, 0, 3.8) @ Matrix.Rotation(R(8), 4, 'Y')))
    p.done()
    c = Fair('crossinglight1'); c.turned(aged(STEEL), 0, 0, [(0, .17), (.14, .16), (.18, .06), (2.9, .05), (2.95, .08), (3.0, 0)], 10); c.add(aged((.85, .84, .8)), *[moved(beam((-.62, 0, 0), (.62, 0, 0), .03, .17, m), to(0, -.09, 2.6) @ Matrix.Rotation(R(s * 38), 4, 'Y')) for s in (-1, 1)])
    c.bars(DARK, m, (-.5, .5, -.12, -.04, 1.86, 2.14)); c.add(DARK, *[moved(rod([(0, -.1, 0), (0, -.13, 0)], .2, m, 16), to(s * .3, 0, 2.0)) for s in (-1, 1)], *[tube([(s * .3 + math.cos(t) * .13, -.28, 2.0 + math.sin(t) * .13) for t in np.linspace(.2, 2.94, 9)], .012, m, 5) for s in (-1, 1)]); c.turned(GOLD, 0, 0, [(2.95, .15), (3.0, .15), (3.08, .1), (3.12, 0)], 12); c.done()


def benches():
    q = Fair('parkbench1'); m = plate(); q.add(aged(GREEN), *[beam((-.9, y, z), (.9, y, z), w, h, wood()) for y, z, w, h in ((-.24, .45, .1, .035), (-.12, .46, .1, .035), (0, .46, .1, .035), (.12, .47, .1, .035), (.2, .62, .03, .1), (.23, .76, .03, .1), (.26, .9, .03, .1))]); q.add(IRON, *[rod([(s * .78, -.3, 0), (s * .78, -.26, .42), (s * .78, .14, .43), (s * .78, .28, .95)], .024, m, 6) for s in (-1, 1)], *[rod([(s * .78, .26, 0), (s * .78, .12, .42)], .024, m, 6) for s in (-1, 1)]); q.done()
    q = Fair('picnicset1'); rnd.seed(981); q.put(small('wooden_picnic_table', 700), 0, 0, 0, 0, scale_to(small('wooden_picnic_table', 700), 1.9, 1.7, .76)); q.turned(RED, .3, .1, [(.77, .04), (.9, .05), (.9, .04), (.8, .03)], 9); q.add((.8, .75, .6), *block(-.5, -.2, -.1, .12, .77, .8, cloth())); q.add((.72, .5, .26), moved(ball(.09, .05, .03, plush(), 8, 5), to(-.35, 0, .82))); q.done()
    q = Fair('whitefence1'); rnd.seed(982); q.add(aged((.8, .77, .7), .4, 1, 1.2), *[beam((-1.5, .02, z), (1.5, .02, z), .035, .08, wood()) for z in (.3, .72)], *[mesh([V((x - .05, -.03, .06)), V((x + .05, -.03, .06)), V((x + .05, -.03, .88)), V((x, -.03, .98)), V((x - .05, -.03, .88)), V((x - .05, .0, .06)), V((x + .05, .0, .06)), V((x + .05, .0, .88)), V((x, .0, .98)), V((x - .05, .0, .88))], [(0, 1, 2, 3, 4), (9, 8, 7, 6, 5), (1, 0, 5, 6), (2, 1, 6, 7), (3, 2, 7, 8), (4, 3, 8, 9), (0, 4, 9, 5)], wood()) for i, x in enumerate(np.arange(-1.4, 1.45, .2)) if i != 9], *[beam((x, .06, 0), (x, .06, 1.0), .09, .09, wood()) for x in (-1.45, 1.45)]); q.done()


def cars():
    """A tea cup, a horse that has come off the carousel, a coaster car, a bumper car, and the switch of a ride."""
    m = plate(); q = Fair('teacup1'); c = (.62, .24, .34); q.turned(aged(CREAM), 0, 0, [(0, .7), (.06, 1.05), (.14, 1.08), (.16, 1.0), (.12, .55), (.2, .5)], 24); q.turned(aged(c), 0, 0, [(.14, .5), (.22, .72), (.5, .95), (.86, 1.02), (.92, 1.05), (.92, .96), (.8, .92), (.42, .8), (.34, 0)], 24); q.turned(GOLD, 0, 0, [(.6, .985), (.62, 1.0), (.68, 1.005), (.7, .995)], 24); q.turned(GOLD, 0, 0, [(.34, .05), (.85, .05), (.87, .28), (.9, .28), (.9, 0)], 14); q.add(aged(c), tube([(1.0, 0, .78), (1.3, 0, .8), (1.36, 0, .58), (1.2, 0, .4), (.9, 0, .4)], .055, m, 8)); q.done()
    q = Fair('fallenhorse1'); carousel_horse(q, to(0, .1, .28) @ Matrix.Rotation(R(84), 4, 'X') @ turn(0) @ to(0, 0, -.55), CREAM, RED); q.add(GOLD, rod([(-.05, -.9 + .5, .26), (.02, .42, .34)], .028, m, 8)); q.done()
    q = Fair('coastercar1'); coaster_car(q, RED, Matrix(), False); q.done()
    for n, c in enumerate(CANDY[:4], 1): q = Fair(f'bumpercar{n}'); bumper_car(q, c); q.done()
    q = Fair('rideswitch1'); q.paint(YELLOW, (-.28, .28, -.18, .2, 0, .82), mat=m); q.bars(DARK, m, (-.22, .22, -.2, -.18, .3, .76), (-.33, .33, -.23, .25, 0, .05)); q.add((.6, .03, .02), moved(ball(.075, .05, .075, m), to(.1, -.22, .62))); q.add((.05, .3, .08), moved(ball(.05, .035, .05, m), to(-.12, -.21, .62))); q.add(STEEL, rod([(0, .02, .8), (0, -.1, 1.12)], .02, m, 6)); q.add((.6, .03, .02), moved(ball(.055, .055, .055, m), to(0, -.1, 1.14))); q.done()


def carousel_horse(q, M, coat, cloth_, tris=1500):
    """The scanned horse without its stand, leveled to a gallop, 1.5 m long. M sets the middle of its belly."""
    p = horse(tris); k = 1.5 / p['size'][2]; cut = p['size'][2] * .1; parts = []
    for g in p['parts']:
        g = g.copy(); import bmesh; b = bmesh.new(); b.from_mesh(g); bmesh.ops.delete(b, geom=[f for f in b.faces if f.calc_center_median().z < cut], context='FACES'); b.to_mesh(g); b.free(); parts.append(g)
    q.horse_way = p['size']; N = M @ Matrix.Rotation(R(HORSE_TIP), 4, 'Y') @ Matrix.Diagonal((k, k, k, 1)) @ to(0, 0, -p['size'][2] * .52)
    q.parts.append(dict(p=dict(parts=parts, size=p['size']), m=N, tint=coat, fine=False)); v = surface('velour_velvet', 256)
    q.add(cloth_, moved(ball(.24, .19, .1, v, 12, 7), M @ to(-.04, 0, .2))); q.add(GOLD, moved(tube([(-.2, 0, .0), (-.24, 0, .1), (-.17, 0, .15)], .04, plate(), 7), M @ to(-.06, 0, .2)))


HORSE_TIP = 38


def coaster_car(q, c, M, bar=True):
    """One car of the train, 3 m along x, 1.5 wide, its wheels on z 0."""
    m = plate(); prof = [(-1.35, .25), (-1.4, .75), (-1.28, .98), (-.2, .72), (.7, .76), (1.25, .68), (1.42, .45), (1.35, .25)]
    for s in (-1, 1): side = [V((x, s * .7, z)) for x, z in prof]; q.add(aged(c, .3), *both(moved(mesh(side, [tuple(range(8)) if s < 0 else tuple(range(8))[::-1]], m), M)))
    q.add(aged(c, .3), *[moved(face([(a[0], -.7, a[1]), (b[0], -.7, b[1]), (b[0], .7, b[1]), (a[0], .7, a[1])][::-1], m), M) for a, b in ((prof[0], prof[1]), (prof[1], prof[2]), (prof[4], prof[5]), (prof[5], prof[6]), (prof[6], prof[7]))]); q.add((.05, .045, .045), moved(face([(-1.3, -.68, .34), (1.2, -.68, .34), (1.2, .68, .34), (-1.3, .68, .34)], m), M))
    leather = surface('fabric_leather_02', 256)
    for x in (-.95, .15): q.add((.12, .03, .03), *[moved(k, M) for k in block(x - .3, x + .3, -.62, .62, .36, .56, leather, under=True)], *[moved(k, M @ to(x - .3, 0, .78) @ Matrix.Rotation(R(-12), 4, 'Y')) for k in block(-.07, .07, -.62, .62, -.3, .36, leather, under=True)]); q.add(STEEL, moved(rod([(x + .42, -.66, .7), (x + .36, -.5, .92 if bar else 1.2), (x + .36, .5, .92 if bar else 1.2), (x + .42, .66, .7)], .028, m, 7), M))
    q.add(GOLD, *[moved(rod([(*[p[0]], s * .71, p[1]) for p in prof[1:7]], .02, m, 5), M) for s in (-1, 1)]); q.add(DARK, *[moved(rod([(x, s * .56, .13), (x, s * .7, .13)], .13, m, 12), M) for x in (-.9, .9) for s in (-1, 1)], moved(beam((-1.5, 0, .22), (1.5, 0, .22), .14, .1, m), M))


def bumper_car(q, c):
    m = plate(); ring = lambda k, z, n=20: [V((math.copysign(abs(math.cos(t)) ** .7, math.cos(t)) * .9 * k, math.copysign(abs(math.sin(t)) ** .7, math.sin(t)) * .56 * k, z)) for t in np.linspace(0, tau, n, endpoint=False)]
    band = lambda *rows, mat=m: (lambda g: (g.shade_smooth(), g)[1])(mesh([v for r in rows for v in r], [(j * 20 + i, j * 20 + (i + 1) % 20, (j + 1) * 20 + (i + 1) % 20, (j + 1) * 20 + i) for j in range(len(rows) - 1) for i in range(20)], mat))
    q.add((.045, .045, .05), band(ring(.96, .1), ring(1.04, .14), ring(1.04, .3), ring(.96, .34), mat=surface('rubber_tiles', 256))); q.add(aged(c, .3), band(ring(.95, .32), ring(.93, .5), ring(.84, .62), ring(.7, .64), ring(.66, .55))); q.add((.05, .045, .045), face(ring(.68, .4), m)); q.add((.14, .03, .03), *block(-.5, -.1, -.34, .34, .38, .52, surface('fabric_leather_02', 256)), *block(-.58, -.44, -.34, .34, .4, .86, surface('fabric_leather_02', 256)))
    q.add(aged(c, .3), moved(ball(.34, .4, .16, m, 14, 7), to(.55, 0, .58))); q.add(STEEL, rod([(.3, 0, .6), (.16, 0, .8)], .02, m, 5), rod([V((.14, math.cos(t) * .14, .82 + math.sin(t) * .1)) for t in np.linspace(0, tau, 15)], .015, m, 5)); q.add(IRON, rod([(-.72, 0, .5), (-.74, 0, 2.5)], .022, m, 6)); q.add((.85, .8, .6), *[moved(ball(.05, .07, .06, m, 9, 6), to(.84, s * .26, .52)) for s in (-1, 1)]); q.add(CREAM, moved(face([(-.4, -.09, 0), (.4, -.09, 0), (.4, .09, 0), (-.4, .09, 0)], m), to(.4, 0, .75)) if False else moved(ball(.3, .06, .02, m), to(.55, 0, .74)))


def haunts():
    q = Fair('hauntcoffin1'); rnd.seed(990); w = surface('weathered_planks'); shape = [(-1.0, -.22), (-.45, -.4), (1.0, -.2), (1.0, .2), (-.45, .4), (-1.0, .22)]; q.add(aged((.24, .13, .08)), *[g for a, b in zip(shape, shape[1:] + shape[:1]) for g in both(face([(*a, 0), (*b, 0), (*b, .46), (*a, .46)], w))]); q.add((.3, .02, .05), face([(*p, .2) for p in shape], surface('velour_velvet', 256), 1.2)); M = to(.1, .2, .5) @ Matrix.Rotation(R(-16), 4, 'X') @ turn(7); q.add(aged((.24, .13, .08)), moved(face([(*p, .04) for p in shape], w), M), moved(face([(*p, 0) for p in shape[::-1]], w), M), *[moved(face([(*a, 0), (*b, 0), (*b, .04), (*a, .04)], w), M) for a, b in zip(shape, shape[1:] + shape[:1])]); q.add(GOLD, moved(beam((-.75, 0, .055), (.1, 0, .055), .05, .02, plate()), M), moved(beam((-.42, -.2, .055), (-.42, .2, .055), .05, .02, plate()), M)); q.done()
    for n in (1, 2): q = Fair(f'hauntstone{n}'); s = surface('concrete_moss'); pts = [(-.4, 0), (.4, 0), (.4, .62)] + ([(math.cos(t) * .4, .62 + math.sin(t) * .3) for t in np.linspace(.3, 2.84, 7)] if n == 1 else [(.2, .74), (.2, .9), (-.2, .9), (-.2, .74)]) + [(-.4, .62)]; L = Matrix.Rotation(R(5 * n - 8), 4, 'Y') @ Matrix.Rotation(R(-6), 4, 'X'); q.add((.5, .52, .47), *[moved(g, L) for g in [mesh([V((x, y, z)) for y in (-.08, .08) for x, z in pts], [tuple(range(len(pts))), tuple(range(2 * len(pts) - 1, len(pts) - 1, -1))] + [((i + 1) % len(pts), i, len(pts) + i, len(pts) + (i + 1) % len(pts)) for i in range(len(pts))], s)]]); q.done()


def blockades():
    m = plate(); q = Fair('tentfall1'); rnd.seed(1001); g = 18
    # A tent that lies over its own broken poles.
    top = lambda x, y: max(0, 1.5 * math.exp(-((x + 1.6) / 1.7) ** 2 - (y / 1.7) ** 2) + 1.05 * math.exp(-((x - 2.3) / 1.4) ** 2 - ((y - .3) / 1.5) ** 2) + .3 * perlin.noise(V((x * .9, y * .9, 3))) + .14 * perlin.noise(V((x * 2.3, y * 2.3, 1))) + .35 * (1 - (x / 5) ** 2) * (1 - (y / 2.5) ** 2))
    for i in range(g):
        x0, x1 = -4.9 + i * 9.8 / g, -4.9 + (i + 1) * 9.8 / g; ns, v = 14, []
        for j in range(ns + 1):
            for x in (x0, (x0 + x1) / 2, x1): e = 2.35 * (1 - (abs(x) / 5.4) ** 4) + .2 * perlin.noise(V((x, 7, 0))); y = -e + 2 * e * j / ns; h = top(x, y); v.append(V((x + .25 * perlin.noise(V((x * .5, y * .6, 9))), y, .03 if j in (0, ns) else .04 + h)))
        s = mesh(v, [(j * 3 + i_, j * 3 + i_ + 1, j * 3 + i_ + 4, j * 3 + i_ + 3) for j in range(ns) for i_ in (0, 1)], cloth(), 1.2); s.shade_smooth(); q.add(aged((RED, CREAM)[i % 2], .55, i, .8), s)
    q.add(aged((.5, .4, .3)), rod([(-1.7, .2, .2), (-1.5, .1, 2.5)], .06, wood(), 8), rod([(2.4, .4, .2), (3.3, -.3, 2.0)], .06, wood(), 8), rod([(-4.4, -1.6, .25), (.2, -2.2, .7)], .05, wood(), 7)); q.toys(-3.6, -1.6, -2.2, .1, 3, .8); q.confetti(10, 5, 40); q.done()
    q = Fair('toyslide1'); rnd.seed(1003); L = to(1.6, .5, 1.24) @ turn(8) @ Matrix.Rotation(R(90), 4, 'X'); shell = lambda *b: [moved(k, L) for k in block(*b, m, under=True)]
    q.add(aged(TEAL, .5, 2, 2), *shell(-3.2, 3.0, -1.15, -1.1, -1.2, 1.2), *shell(-3.2, 3.0, 1.1, 1.15, -1.2, 1.2), *shell(2.95, 3.0, -1.15, 1.15, -1.2, 1.2), *shell(-3.2, 3.0, -1.15, 1.15, 1.15, 1.2)); q.add((.1, .1, .1), *shell(-3.2, 3.0, -1.15, 1.15, -1.25, -1.2), *[moved(rod([(x, y, -1.5), (x, y + .3, -1.5)], .42, surface('rubber_tiles', 256), 14), L) for x in (1.3, 2.3) for y in (-1.0, .7)])
    for i in range(46): k = rnd.random(); x, y = -4.6 + k * 4.6, rnd.uniform(-2.0, 2.0) * (1 - k * .3); z = max(.06, .95 * math.exp(-((x + 1.4) / 1.6) ** 2 - (y / 1.3) ** 2) * rnd.uniform(.5, 1)); (q.teddy if i % 3 else q.rabbit)(x, y, z, rnd.uniform(.7, 1.3), rnd.uniform(0, 360), rnd.choice(((.62, .42, .24), PINK, (.2, .42, .62), (.7, .62, .5), YELLOW, (.36, .22, .5), (.8, .78, .74))), (rnd.uniform(-90, 60), rnd.uniform(-60, 60)), *((True,) if i % 3 else ()))
    q.add((.5, .36, .22), moved(mound(5, 3.4, .7, plush(), 1.2, 5), to(-1.7, 0, -.05))); q.done()
    q = Fair('swingfall1'); rnd.seed(1005); L = to(-4.2, .4, .8) @ Matrix.Rotation(R(84), 4, 'Y') @ turn(20); q.add(aged(YELLOW, .5), moved(spin([(0, .55), (.3, .5), (4.6, .4), (5.0, .5)], m, 14), L @ Matrix.Rotation(R(-90), 4, 'Y')))
    H = to(2.0, .3, 1.35) @ Matrix.Rotation(R(76), 4, 'Y') @ turn(10)
    for i in range(16): p, r = tau * i / 16, tau * (i + 1) / 16; at = lambda t, k, z: H @ V((math.cos(t) * k, math.sin(t) * k, z)); q.add(aged((RED, CREAM)[i % 2], .45, i), *both(drape(at(p, 2.3, 0), at(r, 2.3, 0), at(r, .4, .9), at(p, .4, .9), 2, 3, wood())), *both(mesh([at(p, 2.3, 0), at(r, 2.3, 0), at(r, 2.3, -.4), at(p, 2.3, -.4)], [(0, 1, 2, 3)], wood())))
    for v in [v for p in q.parts for g_ in p['p']['parts'] for v in g_.vertices]: v.co.z = max(.02, v.co.z)
    for i in range(9): x, y = rnd.uniform(-4, 4.4), rnd.uniform(-2.1, 2.1); q.add(aged(CANDY[i % 6]), *[moved(k, to(x, y, .3) @ turn(rnd.uniform(0, 360)) @ Matrix.Rotation(R(rnd.uniform(-60, 60)), 4, 'X')) for k in block(-.24, .24, -.2, .2, -.03, .03, wood(), under=True) + block(-.24, .24, .17, .22, 0, .5, wood(), under=True)]); q.add(IRON, rod([(x, y, .3), (x + rnd.uniform(-.8, .8), y + rnd.uniform(-.5, .5), .05), (x + rnd.uniform(-1.5, 1.5), min(2.3, y + .8), .04)], .012, m, 4))
    q.done()
    q = Fair('trailerjam1'); rnd.seed(1007)
    for cx, cy, a, c, d in ((-2.6, .2, 12, RED, CREAM), (2.6, .1, -16, TEAL, YELLOW)):
        M = to(cx, cy, 0) @ turn(a); q.add(aged(c, .45, cx), *[moved(k, M) for k in block(-2.2, 2.2, -1, 1, .55, 1.4, m)]); q.add(aged(d, .45, cx), *[moved(k, M) for k in block(-2.2, 2.2, -1, 1, 1.4, 2.5, m)]); q.add(aged(c, .4), *[moved(k, M) for k in block(-2.3, 2.3, -1.1, 1.1, 2.5, 2.62, m)]); q.add((.03, .03, .035), moved(face([(-1.6, -1.01, 1.45), (.6, -1.01, 1.45), (.6, -1.01, 2.3), (-1.6, -1.01, 2.3)], m), M)); q.add(DARK, *[moved(rod([(x, s * .75, .4), (x, s * 1.0, .4)], .38, surface('rubber_tiles', 256), 14), M) for x in (-.5, .4) for s in (-1, 1)], moved(beam((2.2, 0, .5), (3.0, 0, .45), .1, .1, m), M))
    q.toys(-1, 1, -1.9, .02, 4, .9); q.confetti(10, 5, 30); q.done()


# ---- buildings
def arcade(n):
    q = Fair(f'arcade{n}'); rnd.seed(1020 + n); x0, x1, f, y1, z = -7, 7, -3.2, 4, 6.2; c, d = ((BLUE, YELLOW), ((.3, .06, .3), TEAL))[n - 1]; m = plate(); wall = surface('painted_brick')
    q.shell(x0, x1, f, y1, z, wall, aged(tuple(k * 1.1 for k in c), .4, n, 6), {0: [(-4.6, .1, 3.2, 2.8, 'lit', 3, 1), (0, 0, 3.4, 2.9, 'lit', 3, 1), (4.6, .1, 3.2, 2.8, 'lit' if n == 1 else 'open', 3, 1)]}, GOLD); q.paint(d, (x0, x1, f - .5, f, 3.2, 5.6)); q.paint(RED, (x0 - .05, x1 + .05, f - .58, f, 3.1, 3.3), (x0 - .05, x1 + .05, f - .58, f, 5.5, 5.75))
    for i in range(14): a = x0 + .5 + i; q.add(aged(GOLD), moved(spin([(0, .5), (.12, .5), (.12, 0)], m, 14), to(a, f - .1, 5.75) @ Matrix.Rotation(R(90), 4, 'Z') @ Matrix.Rotation(R(180), 4, 'Z')))
    for i in range(4): a = -6.6 + i * .8 if i < 2 else 2.0 + i * 1.5; q.paint((RED, BLUE, GREEN, PINK)[i], (a - .32, a + .32, f - .75, f - .1, 0, 1.0), (a - .32, a + .32, f - .5, f - .1, 1.0, 1.9)); q.add((.02, .03, .05), face([(a - .26, f - .52, 1.1), (a + .26, f - .52, 1.1), (a + .26, f - .52, 1.6), (a - .26, f - .52, 1.6)], m))
    q.flat(x0, x1, f, y1, z, .4); q.units([(-4, 1, 'ac'), (3, 2, 'unit')], z); q.glassfall(4.6, f - .3, 3); q.done()


def sideshow(n):
    """A stage, and behind it four painted banners that the game draws."""
    q = Fair(f'sideshow{n}'); rnd.seed(1030 + n); c = (RED, (.22, .1, .3))[n - 1]; m = plate(); x = 5.9
    q.paint((.3, .2, .13), (-x, x, -3.4, -.6, 0, .8), mat=planks()); q.paint(c, (-x, x, -3.46, -3.4, 0, .8)); q.paint(tuple(k * .5 for k in c), (-x, x, -.6, 3.4, 0, 4.4)); q.paint(GOLD, (-x - .1, x + .1, -.75, -.6, 4.3, 4.55), (-x, x, -3.5, -3.44, .7, .82)); q.awning(-x - .1, x + .1, -1.9, .3, 4.5, 5.6, c, CREAM, 22, torn=(5, 14)); q.awning(-x - .1, x + .1, 3.4, .3, 4.5, 5.6, c, CREAM, 22)
    q.add(aged((.6, .55, .45)), *[rod([(a, -1.7, .8), (a, -1.7, 4.5)], .05, wood(), 7) for a in (-5.8, -2, 2, 5.8)]); q.paint(GOLD, (-.45, .45, -2.9, -2.4, .8, 1.75)); q.add(DARK, rod([(1.2, -2.8, .8), (1.2, -2.8, 2.2), (1.2, -3.0, 2.3)], .02, m, 6)); q.done()


def tunnel(q, f, y1, h, tint):
    """The way through a front, 3 m wide, from wall to wall."""
    m = surface('weathered_planks'); q.add(tint, face([(-1.5, y1, 0), (-1.5, f, 0), (-1.5, f, h), (-1.5, y1, h)][::-1], m), face([(1.5, f, 0), (1.5, y1, 0), (1.5, y1, h), (1.5, f, h)][::-1], m), face([(-1.5, f, h), (-1.5, y1, h), (1.5, y1, h), (1.5, f, h)], m)); q.add((.3, .24, .18), face([(-1.5, f, .03), (1.5, f, .03), (1.5, y1, .03), (-1.5, y1, .03)], m))


def funfront():
    """The clown whose mouth is the door, 3 m wide and 2.7 high. x -1.5 to 1.5."""
    q = Fair('funfront1'); rnd.seed(1040); x0, x1, f, y1, z = -8, 8, -2.6, 4, 6; m = plate(); skin = aged((.8, .76, .7), .3, 2, 7)
    q.shell(x0, x1, f, y1, z, wood(), aged(YELLOW, .4, 1, 6), {0: [(0, 0, 3.0, 2.75, 'gap', 1, 1)], 2: [(0, 0, 3.0, 2.75, 'gap', 1, 1)]}, GOLD)
    for i in range(16): q.paint((TEAL, PINK)[i % 2] if i % 4 else BLUE, (x0 + i, x0 + i + .5, f - .06, f, 0 if abs(i - 7.5) > 3 else 4.6, 6)); tunnel(q, f, y1, 2.75, (.12, .05, .05))
    # The face: a flattened egg with the mouth cut out of its lower half.
    n, k = 44, 10; v = []; cx, cz = 0, 4.0
    for j in range(k + 1):
        t = j / k
        for i in range(n):
            a = tau * i / n; mx, mz = math.cos(a) * 1.55, (1.55 + math.sin(a) * 1.25) if math.sin(a) > 0 else max(0, 1.55 + math.sin(a) * 1.7); ox, oz = math.cos(a) * 3.3, max(0, cz + math.sin(a) * 4.0); x, zz = mx + (ox - mx) * t, mz + (oz - mz) * t; v.append(V((x, f - .1 - 1.15 * math.sin(math.pi * min(1, .28 + t * .72)) ** .8 * (.55 + .45 * min(1, zz / 3)), zz)))
    g = mesh(v, [(j * n + i, (j + 1) * n + i, (j + 1) * n + (i + 1) % n, j * n + (i + 1) % n) for j in range(k) for i in range(n)], m); g.shade_smooth(); q.add(skin, g)
    q.add((.55, .02, .02), tube([(math.cos(a) * 1.72, f - 1.0 - .2 * abs(math.sin(a)), 1.6 + math.sin(a) * 1.4) for a in np.linspace(-.35, math.pi + .35, 25)], [.12 + .12 * math.sin(math.pi * i / 24) for i in range(25)], m, 9)); q.add((.82, .76, .55), *[moved(k_, to(math.cos(a) * 1.42, f - .85, 1.55 + math.sin(a) * 1.18) @ Matrix.Rotation(-(a - math.pi / 2), 4, 'Y')) for a in np.linspace(.35, math.pi - .35, 9) for k_ in block(-.17, .17, -.1, .1, -.32, .05, m, under=True)])
    q.add((.62, .02, .02), moved(ball(.55, .5, .52, m, 18, 12), to(0, f - 1.5, 4.0))); q.add((.86, .84, .78), *[moved(ball(.52, .2, .74, m, 16, 10), to(s * 1.15, f - 1.1, 5.2)) for s in (-1, 1)]); q.add((.25, .02, .02), *[moved(ball(.22, .1, .3, m, 12, 8), to(s * 1.08, f - 1.26, 5.05)) for s in (-1, 1)]); q.add((.05, .2, .45), *[tube([(s * (.5 + t * 1.35), f - 1.15 + t * .1, 6.05 + .5 * math.sin(t * math.pi)) for t in np.linspace(0, 1, 9)], [.03 + .13 * math.sin(math.pi * i / 8) for i in range(9)], m, 7) for s in (-1, 1)])
    q.add((.6, .03, .06), *[moved(ball(.6, .14, .42, m, 14, 8), to(s * 2.3, f - .85, 3.4)) for s in (-1, 1)]); q.add((.72, .22, .02), *[moved(ball(r, .7, r * 1.05, plush(), 12, 8, .8), to(s * x, f - .3, zz)) for s in (-1, 1) for x, zz, r in ((3.4, 4.2, 1.0), (3.75, 5.4, 1.05), (3.2, 6.5, 1.0), (4.1, 4.7, .7))]); q.add(aged((.08, .3, .34), .3), moved(tube([(0, 0, 0), (.1, 0, .9), (.5, 0, 2.0)], (1.15, .8, .08), surface('velour_velvet', 256), 18), to(.2, f - .2, 7.5))); q.add((.85, .8, .7), moved(ball(.3, .3, .3, plush()), to(.72, f - .2, 9.5)))
    q.flat(x0, x1, f, y1, z, .3); q.done()


def hauntfront():
    """A crooked old house with a way through it, 3 m wide like that of the fun house."""
    q = Fair('hauntfront1'); rnd.seed(1050); x0, x1, f, y1, z = -8, 8, -3, 4, 6.2; w = surface('weathered_peeling_timber'); tint = aged((.3, .27, .33), .5, 4, 6); m = plate()
    q.shell(x0, x1, f, y1, z, w, tint, {2: [(0, 0, 3.0, 3.0, 'gap', 1, 1)], 0: [(0, 0, 3.0, 3.0, 'gap', 1, 1), (-5.5, 1.2, 1.6, 2.0, 'open', 2, 2), (5.5, 1.2, 1.6, 2.0, 'lit', 2, 2), (-5.4, 4.0, 1.3, 1.5, 'lit', 2, 2), (0, 4.0, 1.6, 1.5, 'lit', 2, 2), (5.4, 4.0, 1.3, 1.5, 'open', 2, 2)]}, (.12, .1, .12)); tunnel(q, f, y1, 3.0, (.05, .04, .06))
    slate = surface('grey_roof_01')
    for cx, wd, top in ((-5.4, 2.6, 9.3), (0, 3.2, 8.7), (5.4, 2.6, 9.0)):
        k = .35 if cx > 0 else -.25; q.add(tint, face([(cx - wd / 2, f, z), (cx + wd / 2, f, z), (cx + k, f, top - .5)], w)); q.add((.2, .19, .24), *[g for s in (-1, 1) for g in both(face([(cx + s * (wd / 2 + .3), f - .35, z - .25), (cx + s * (wd / 2 + .3), f + 3, z - .25), (cx + k, f + 3, top), (cx + k, f - .35, top)], slate))]); q.add((.1, .09, .11), *[beam((cx + s * (wd / 2 + .3), f - .36, z - .25), (cx + k, f - .36, top), .1, .2, w) for s in (-1, 1)], rod([(cx + k, f - .3, top - .1), (cx + k + .06, f - .3, top + .7)], .03, m, 5))
    q.add((.2, .19, .24), face([(x0 - .2, f, z), (x1 + .2, f, z), (x1 + .2, y1, z + .8), (x0 - .2, y1, z + .8)], slate)); q.add((.12, .1, .12), *[beam((s * 1.65, f - .1, 0), (s * 1.65, f - .1, 3.1), .3, .3, w) for s in (-1, 1)], beam((-1.9, f - .1, 3.2), (1.9, f - .1, 3.1), .3, .35, w)); q.paint((.26, .22, .28), *[(a - .1, a + .1, f - .12, f - .03, h, h + 1.6) for a in (-6.6, -4.4, 4.4, 6.6) for h in (1.3,)])
    # Bats of sheet metal and a skull over the door.
    q.add((.02, .02, .025), *[moved(mesh([V((s * a, 0, b)) for a, b in ((0, 0), (.25, .18), (.7, .3), (.6, .02), (.42, .08), (.3, -.12), (.12, -.02))], [tuple(range(7)) if s > 0 else tuple(range(7))[::-1]], m), to(bx, f - .4, bz)) for bx, bz in ((-3.0, 5.4), (2.8, 5.7), (3.9, 7.3)) for s in (-1, 1)]); q.add(aged((.7, .66, .52), .3), moved(ball(.52, .4, .55, m, 16, 10), to(0, f - .35, 3.75)), moved(ball(.34, .3, .24, m, 12, 7), to(0, f - .42, 3.28))); q.add((.01, .01, .01), *[moved(ball(.14, .08, .16, m, 10, 7), to(s * .2, f - .7, 3.75)) for s in (-1, 1)], moved(ball(.06, .06, .09, m, 8, 6), to(0, f - .74, 3.5))); q.done()


def backs():
    """Booths and sheds from behind, for the side of the way that the camera looks over. All under 3.8 m."""
    for n in (1, 2, 3):
        q = Fair(f'boothrow{n}'); rnd.seed(1060 + n); x = -7
        for i, w in enumerate(((4.6, 5.2, 4.2), (5.4, 3.6, 5.0), (4.0, 5.0, 5.0))[n - 1]):
            a, b = rnd.sample((RED, BLUE, TEAL, PINK, GREEN), 1)[0], (CREAM, YELLOW)[i % 2]; q.paint(a, (x + .1, x + w - .1, -1.7, 1.9, 0, 2.5)); q.awning(x, x + w, -2.1, .1, 2.6, 3.4, a, b); q.awning(x, x + w, 2.15, .1, 2.6, 3.4, a, b, torn=((2,) if i == n - 1 else ())); x += w
        for _ in range(5): q.put(small('cardboard_box_01', 160), rnd.uniform(-6, 6), -2.05, 0, rnd.uniform(-20, 20)); q.put(small('trashbag', 260), rnd.uniform(-6, 6), 2.0, 0, rnd.uniform(0, 360))
        q.done()
    for n in (1, 2):
        q = Fair(f'fairback{n}'); rnd.seed(1070 + n); q.shell(-6, 6, -2.5, 2.5, 3.3, surface('worn_corrugated_iron'), aged((TEAL, (.42, .34, .24))[n - 1], .4, n, 3), {0: [(-2.6, 0, 2.6, 2.5, 'dark', 2, 1), (2.6, 1.1, 2, 1.2, 'lit', 2, 1)]}, IRON); q.flat(-6, 6, -2.5, 2.5, 3.3, .35); q.units([(-3, .4, 'ac'), (2.4, -.4, 'unit'), (4.6, .8, 'pipe')], 3.32); q.litter(3.8, 5.8, -2.6, 2); q.done()
    for n in (1, 2, 3):
        q = Fair(f'boardwall{n}'); rnd.seed(1080 + n); a, b = ((RED, CREAM), (TEAL, CREAM), (BLUE, YELLOW))[n - 1]
        for i in range(16): t = -4 + i * .5; h = 2.85 + .03 * math.sin(i * 3.1); q.paint((a, b)[i % 2], (t + .008, t + .492, -.08 + rnd.uniform(-.015, .015), .02, .03, h), much=.5)
        q.add((.3, .24, .18), *[beam((-4, .07, z), (4, .07, z), .06, .12, planks()) for z in (.5, 2.4)], *[beam((x, .16, 0), (x, .16, 2.8), .12, .12, planks()) for x in (-3.9, -1.3, 1.3, 3.9)], *[beam((x, .16, 2.0), (x, .48, .05), .08, .08, planks()) for x in (-1.3, 1.3)]); q.done()


def many(make, n): return lambda: [make(i) for i in range(1, n + 1)]


PIECES = dict(gamebooth=many(gamebooth, 4), foodstand=many(foodstand, 4), shootgallery=shootgallery, dollbooth=dollbooth, highstriker=highstriker, ticketkiosk=ticketkiosk, smalltent=many(smalltent, 3), popcorncart=popcorncart, prizeheap=many(prizeheap, 2), prizebox=prizebox, clownbin=clownbin,
              poles=poles, benches=benches, cars=cars, haunts=haunts, blockades=blockades, arcade=many(arcade, 2), sideshow=many(sideshow, 2), funfront=funfront, hauntfront=hauntfront, backs=backs)

if __name__ == '__main__':
    sys.modules['funfair'] = sys.modules['__main__']
    bpy.ops.wm.read_factory_settings(use_empty=True)
    only = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else None
    rides = {}
    for name in ('fairrides', 'bigtop'):
        if os.path.exists(os.path.join(HERE, name + '.py')): rides.update(__import__(name).PIECES)
    for name, make in {**PIECES, **rides}.items():
        if not only or name in only: print('AD', name, flush=True); make()
    print('AD made', len(scans.made), flush=True); [bpy.data.objects.remove(o, do_unlink=True) for o in list(bpy.data.objects)]; scans.export('funfair')
