"""Builds the docks of level 9: containers with doors, cranes, stalls of the fish market, wrecks on the bank, the quay, and the old trawler. See src/data/props.ts, docksgear.ts and dockslevel.ts for sizes, src/assets/docksworld.ts and trawler.ts for how it is put together.

    blender --background --python art/dockground.py [-- name ...]

Needs art/library (art/fetch.py). Writes src/assets/models/docks.glb and docks/NN.webp. With names it writes a file with only those, so run it once without afterwards.
Lettering and everything that shines is added by the game. The dead are in dockfolk.py, the orca in orca.py.
x runs along the front, which faces -y, and z is up. Pieces of walls, quay and jetty are 2 or 4 m long and get stretched by the game.
"""
import math, os, sys
import bpy
from mathutils import Matrix, Vector as V, noise as perlin

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
import scans
from blockers import lump, mesh, mound, rnd, rod, surface
from town import beam, block, face, moved, small
from scans import piece, scale_to
from funfair import DARK, IRON, STEEL, Fair, R, aged, ball, both, cloth, drape, plate, tau, to, tube, turn

RUST, FISH, ICE, ROPE = (.3, .13, .06), (.42, .46, .5), (.74, .84, .9), (.5, .4, .24)
rust, old, tin = lambda: surface('rusty_metal_02', 256), lambda: surface('weathered_planks'), lambda: surface('worn_corrugated_iron')
rx = lambda a: Matrix.Rotation(R(a), 4, 'X')
ry = lambda a: Matrix.Rotation(R(a), 4, 'Y')


def rusty(tint, much=.45, seed=0.0, low=0.0, tall=3.0):
    """Paint with rust breaking through it, more of it near the bottom and in long runs."""
    def f(x, y, z):
        n = perlin.noise(V((x * .8 + seed, y * .8, z * .5))) * .55 + perlin.noise(V((x * 3.3, y * 3.3 + seed, z * .7))) * .5 + perlin.noise(V((x * 8, y * 8, z * 5 + seed))) * .2
        k = max(0, min(1, (n + much - .35 + .35 * max(0, 1 - (z - low) / tall) ** 2) * 3.2)); d = .8 + .2 * n
        return tuple(max(.008, (c * (1 - k) + r * k) * d) for c, r in zip(tint, RUST))
    return f


def blood(q, w, d, n=3, z=.012):
    for _ in range(n):
        x, y, a = rnd.uniform(-w / 2, w / 2), rnd.uniform(-d / 2, d / 2), rnd.uniform(.12, .4); k = 11
        q.add((.16, .02, .016), mesh([V((x + math.cos(tau * i / k) * a * rnd.uniform(.6, 1.2), y + math.sin(tau * i / k) * a * rnd.uniform(.5, 1.0), z)) for i in range(k)], [tuple(range(k))], plate()))


def fish(L=.5, bend=0.0):
    """On its side along x, its head at +x."""
    c = cloth(); g = [moved(tube([(-L * .42, bend * .5, 0), (-L * .2, bend * .15, 0), (L * .1, 0, 0), (L * .34, bend * .1, 0), (L * .48, bend * .2, 0)], (L * .022, L * .075, L * .115, L * .09, L * .03), c, 8), Matrix.Diagonal((1, 1.25, .55, 1)))]
    g += both(mesh([V((-L * .4, bend * .5, 0)), V((-L * .56, bend * .7 + L * .13, .01)), V((-L * .5, bend * .6, 0)), V((-L * .56, bend * .7 - L * .13, .01))], [(0, 1, 2), (0, 2, 3)], c))
    return g


def catch(q, x0, x1, y0, y1, z, n, L=(.28, .6), tip=0):
    """Fish that lay on ice for too long."""
    for _ in range(n):
        s = rnd.uniform(*L); t = rnd.choice(((.36, .4, .44), (.5, .52, .5), (.3, .34, .3), (.52, .3, .26), (.26, .3, .36))); M = to(rnd.uniform(x0, x1), rnd.uniform(y0, y1), z + rnd.random() * .06) @ turn(rnd.gauss(80, 25)) @ rx(tip)
        q.add(aged(t, .3, rnd.random() * 9), *[moved(g, M) for g in fish(s, rnd.uniform(-.06, .06))])


def corrugated(L, z0, z1, y, out, mat, pitch=.28, deep=.045):
    """A pressed wall along x."""
    x, pts = -L / 2, []
    while x < L / 2 - .01: pts += [(x, 0), (x + pitch * .27, 0), (x + pitch * .5, -deep), (x + pitch * .77, -deep)]; x += pitch
    pts = [(min(a, L / 2), d) for a, d in pts] + [(L / 2, 0)]; v = [V((a, y + out * d, z)) for z in (z0, (z0 + z1) / 2, z1) for a, d in pts]; n = len(pts)
    return mesh(v, [((j * n + i, j * n + i + 1, (j + 1) * n + i + 1, (j + 1) * n + i) if out < 0 else (j * n + i + 1, j * n + i, (j + 1) * n + i, (j + 1) * n + i + 1)) for j in range(2) for i in range(n - 1)], mat)


# ---- containers

def shut():
    """6.1 by 2.5 m, open at +x and black inside. The game tints it and hangs the two leaves of dockdoor1 on it."""
    m = plate(); q = Fair('dockbox1'); rnd.seed(1); w = rusty((.86, .86, .86), .28, 2)
    q.add(w, corrugated(5.9, .16, 2.44, -1.2, -1, m), corrugated(5.9, .16, 2.44, 1.2, 1, m), moved(corrugated(2.36, .16, 2.44, 0, 1, m), to(-2.95, 0, 0) @ turn(90)), *block(-3.0, 3.0, -1.2, 1.2, 2.44, 2.5, m))
    q.add(w, *[beam((-3.0, s * 1.19, z), (3.0, s * 1.19, z), .12, .14, m) for s in (-1, 1) for z in (.08, 2.5)], *[beam((x, s * 1.19, 0), (x, s * 1.19, 2.56), .14, .14, m) for s in (-1, 1) for x in (-2.98, 2.98)], *[beam((x, -1.2, z), (x, 1.2, z), .12, .12, m) for x in (-2.98, 2.98) for z in (.08, 2.52)])
    d = (.012, .011, .01); q.add(d, face([(-2.8, -1.1, .14), (2.96, -1.1, .14), (2.96, 1.1, .14), (-2.8, 1.1, .14)], old()), face([(-2.8, 1.12, .1), (2.9, 1.12, .1), (2.9, 1.12, 2.42), (-2.8, 1.12, 2.42)], m), face([(2.9, -1.12, .1), (-2.8, -1.12, .1), (-2.8, -1.12, 2.42), (2.9, -1.12, 2.42)], m), face([(-2.7, 1.1, .1), (-2.7, -1.1, .1), (-2.7, -1.1, 2.42), (-2.7, 1.1, 2.42)], m), face([(2.9, -1.1, 2.4), (-2.8, -1.1, 2.4), (-2.8, 1.1, 2.4), (2.9, 1.1, 2.4)], m)); q.done()
    # One leaf, hinged at the origin and running along +y, seen from +x. Fists have dented it from inside.
    q = Fair('dockdoor1'); k = 10; h = 12; v = [V((.03 + .09 * max(0, perlin.noise(V((i * .5, j * .45, 3)))) * (0 < i < k and 0 < j < h), 1.12 * i / k, .14 + 2.32 * j / h)) for j in range(h + 1) for i in range(k + 1)]; f = [(j * (k + 1) + i, j * (k + 1) + i + 1, (j + 1) * (k + 1) + i + 1, (j + 1) * (k + 1) + i) for j in range(h) for i in range(k)]
    q.add(w, *both(mesh(v, f, m))); q.add((.46, .46, .46), *[rod([(.09, y, .16), (.09, y, 2.44)], .02, m, 6) for y in (.32, .82)], *[g for y in (.32, .82) for z in (.3, 1.2, 2.2) for g in block(.05, .12, y - .05, y + .05, z - .04, z + .04, m)], *[rod([(.1, y, 1.12), (.13, y - .24, 1.06)], .014, m, 5) for y in (.32, .82)])
    blood(q, .1, .1, 0); q.done()


# ---- the cranes

def crane():
    m = plate(); c = rusty((.62, .36, .04), .3, 5, 0, 9); r = rusty((.4, .4, .4), .4, 3)
    q = Fair('dockcrane1'); rnd.seed(10); q.add(aged((.46, .45, .42), .4), *block(-.8, .8, -.8, .8, 0, .5, surface('concrete_layers_02')))
    P = [(-.62, -.62), (.62, -.62), (.62, .62), (-.62, .62)]
    q.add(c, *[beam((x, y, .5), (x * .82, y * .82, 9.0), .2, .2, m) for x, y in P])
    for i in range(7):
        z, u = .6 + i * 1.18, 1.78 + i * 1.18; e, g = 1 - .18 * z / 9, 1 - .18 * u / 9
        for k in range(4): a, b = P[k], P[(k + 1) % 4]; q.add(c, beam((a[0] * e, a[1] * e, z), (b[0] * g, b[1] * g, u), .07, .07, m), beam((a[0] * g, a[1] * g, u), (b[0] * g, b[1] * g, u), .08, .08, m))
    q.add(r, *[rod([(s * .2, -.72, .5), (s * .2, -.6, 8.9)], .025, m, 5) for s in (-1, 1)], *[rod([(-.2, -.72 + .12 * z / 9, z), (.2, -.72 + .12 * z / 9, z)], .018, m, 4) for z in [.8 + .42 * i for i in range(19)]])
    q.add(r, moved(rod([(0, 0, 8.95), (0, 0, 9.35)], 1.15, m, 18), to(0, 0, 0)))
    # The house on top, its cab at the front, seen mostly from above.
    q.add(c, *block(-2.6, 1.0, -1.05, 1.05, 9.35, 11.1, m), *block(-3.5, -2.6, -.95, .95, 9.5, 10.7, m)); q.add((.05, .05, .05), *[g for x in (-2.2, -1.6, -1.0) for g in block(x, x + .4, -1.08, -1.04, 9.8, 10.5, m)]); q.add(aged((.4, .39, .35), .3), *block(1.0, 2.3, -1.0, .1, 9.5, 11.0, m)); q.add((.03, .04, .05), *block(1.06, 2.33, -1.03, .13, 10.05, 10.8, m))
    q.add(r, *[beam((-1.6, s * .6, 11.1), (-.4, s * .25, 13.6), .14, .14, m) for s in (-1, 1)], *[beam((.4, s * .6, 11.1), (-.4, s * .25, 13.6), .12, .12, m) for s in (-1, 1)], *[rod([(x, s * 1.0, 11.1), (x, s * 1.0, 11.9)], .02, m, 4) for x in (-2.5, -1.2, 0, .9) for s in (-1, 1)], *[rod([(-2.5, s * 1.0, 11.88), (.9, s * 1.0, 11.88)], .02, m, 4) for s in (-1, 1)]); q.done()
    # 2 m of its arm along x. The game lays as many in a row as it needs.
    q = Fair('dockboom1'); C = [(-.45, 0), (.45, 0), (0, .8)]; q.add(c, *[beam((-1, y, z), (1, y, z), .1, .1, m) for y, z in C], *[beam((-1, *C[k]), (1, *C[(k + 1) % 3]), .045, .045, m) for k in range(3)], *[beam((-1, *C[k]), (-1, *C[(k + 1) % 3]), .05, .05, m) for k in range(3)]); q.done()
    # What holds a container, the hook over it at z 1.6.
    q = Fair('dockspreader1'); y = rusty((.6, .4, .05), .3, 8); q.add(y, *[beam((-2.95, s * 1.1, .12), (2.95, s * 1.1, .12), .14, .2, m) for s in (-1, 1)], *[beam((x, -1.1, .14), (x, 1.1, .14), .16, .2, m) for x in (-2.95, -.7, .7, 2.95)]); q.add((.1, .1, .1), *[rod([(x, s * 1.0, .2), (0, 0, 1.5)], .02, m, 5) for x in (-2.6, 2.6) for s in (-1, 1)]); q.add(r, *block(-.22, .22, -.16, .16, 1.4, 1.95, m), rod([(0, 0, 1.95), (0, 0, 2.2)], .09, m, 8)); q.done()
    q = Fair('dockrelease1'); q.add(r, rod([(0, .04, 0), (0, .04, 1.05)], .05, m, 8), *block(-.2, .2, -.16, .24, 0, .05, m)); q.add(rusty((.7, .46, .03), .2, 4), *block(-.26, .26, -.14, .16, .9, 1.62, m)); q.add((.03, .03, .03), *block(-.2, .2, -.16, -.13, .98, 1.54, m)); q.add((.55, .04, .03), rod([(.0, -.16, 1.12), (.0, -.3, 1.3)], .025, m, 6), moved(ball(.05, .05, .05, m), to(0, -.32, 1.33)))
    q.add((.05, .05, .05), tube([(0, .15, 1.0), (.1, .4, .3), (.05, .9, .03), (-.3, 1.6, .02)], .025, cloth(), 6)); q.done()


def yard():
    m = plate(); rnd.seed(20)
    q = Fair('floodtower1'); q.add(rusty((.42, .43, .42), .3, 1), *[beam((x, y, 0), (x * .5, y * .5, 7.0), .06, .06, m) for x, y in ((-.24, -.2), (.24, -.2), (0, .26))], *[beam((-.24 * (1 - z / 14), -.2 * (1 - z / 14), z), (.24 * (1 - z / 14), -.2 * (1 - z / 14), z + .5), .03, .03, m) for z in (.4, 1.3, 2.2, 3.1, 4.0, 4.9, 5.8)], beam((-.8, -.05, 7.0), (.8, -.05, 7.0), .08, .08, m)); q.add(aged((.4, .39, .36), .3), *block(-.34, .34, -.3, .36, 0, .22, surface('concrete_layers_02'))); q.add(DARK, *[moved(g, to(x, -.1, 7.1) @ rx(38)) for x in (-.6, 0, .6) for g in block(-.24, .24, -.1, .1, -.18, .18, m)]); q.done()
    q = Fair('forklift1'); y = rusty((.66, .38, .03), .3, 7, 0, 1); q.add(y, *block(-1.3, .5, -.55, .55, .3, .95, m), *block(-1.4, -.8, -.55, .55, .95, 1.25, m)); q.add(DARK, *[rod([(x, s * .42, .3), (x, s * .62, .3)], .3, m, 14) for x in (-.95, .25) for s in (-1, 1)], *[beam((.62, s * .3, .1), (.62, s * .3, 2.1), .1, .1, m) for s in (-1, 1)], beam((.62, -.3, 2.05), (.62, .3, 2.05), .08, .08, m), *block(-.55, -.1, -.28, .28, .95, 1.08, cloth()), *block(-.66, -.55, -.28, .28, .95, 1.5, cloth()))
    q.add(rust and (.22, .2, .19), *[beam((.66, s * .22, .14), (1.55, s * .22, .1), .12, .04, m) for s in (-1, 1)]); q.add(y, *[beam((x, s * .5, .95), (x + d, s * .46, 2.15), .06, .06, m) for x, d in ((-.85, .1), (.42, -.12)) for s in (-1, 1)], *block(-.8, .34, -.5, .5, 2.13, 2.18, m)); q.add((.04, .04, .04), rod([(.32, 0, .95), (.14, 0, 1.35)], .03, m, 6), moved(tube([(math.cos(tau * i / 12) * .17, math.sin(tau * i / 12) * .17, 0) for i in range(13)], .018, m, 5), to(.13, 0, 1.36) @ ry(-28))); blood(q, 1, .6, 2, .97); q.done()
    for n in (1, 2):
        q = Fair(f'pallets{n}'); rnd.seed(24 + n); w = old()
        for i in range(5 if n == 1 else 3): M = to(rnd.uniform(-.05, .05), rnd.uniform(-.05, .05), i * .15) @ turn(rnd.uniform(-6, 6)); t = aged((.5, .38, .25), .45, i); q.add(t, *[moved(g, M) for x in (-.55, -.28, 0, .28, .55) for g in block(x - .06, x + .06, -.52, .52, .11, .135, w)], *[moved(g, M) for y in (-.46, 0, .46) for g in block(-.62, .62, y - .05, y + .05, .0, .11, w)])
        if n == 2: s = small('cement_bag', 300); [q.put(s, x, y, .45, a, scale_to(s, .55), (.6, .56, .5)) for x, y, a in ((-.3, .1, 5), (.3, -.1, 95))]
        q.done()
    q = Fair('bollard1'); q.turned(rusty((.1, .1, .1), .35, 3), 0, 0, [(0, .26), (.06, .26), (.1, .17), (.42, .16), (.5, .28), (.6, .28), (.66, .18), (.67, 0)], 16, m); q.add(ROPE, *[tube([(math.cos(tau * i / 14) * .2, math.sin(tau * i / 14) * .2, z + .01 * i / 14) for i in range(15)], .03, cloth(), 6) for z in (.22, .28, .34)]); q.done()
    q = Fair('ropecoil1'); q.add(aged(ROPE, .4), tube([(math.cos(i * .42) * (.3 + .012 * (i % 15)) * (1.1 if i % 3 else 1), math.sin(i * .42) * (.3 + .012 * (i % 15)), .03 + .002 * i) for i in range(75)], .03, cloth(), 5), tube([(.35, 0, .04), (.6, .2, .03), (.9, .05, .03), (1.0, -.4, .03)], .03, cloth(), 5)); q.done()
    for n in (1, 2):
        q = Fair(f'netheap{n}'); rnd.seed(30 + n); g = mound(2.3, 1.5, .55, surface('dirty_carpet'), .6, n * 7, rough=.3, skirt=.1); q.add(aged(((.1, .22, .16), (.2, .16, .1))[n - 1], .5, n, 1), g)
        c = cloth(); q.add(((.14, .32, .24), (.34, .27, .15))[n - 1], *[tube([(rnd.uniform(-1, 1), rnd.uniform(-.6, .6), rnd.uniform(.1, .3)), (rnd.uniform(-.5, .5), rnd.uniform(-.3, .3), rnd.uniform(.45, .62)), (rnd.uniform(-1, 1), rnd.uniform(-.6, .6), rnd.uniform(.05, .3))], .012, c, 4) for _ in range(46)]); q.add(aged((.62, .22, .05), .4), *[moved(ball(.1, .1, .09, m, 9, 6), to(rnd.uniform(-.8, .8), rnd.uniform(-.5, .5), rnd.uniform(.25, .55))) for _ in range(7)]); catch(q, -.7, .7, -.4, .4, .4, 5); q.done()

    def pot(M, tilt=0):
        c = rust(); r = [((-.42, -.42), (.42, -.42)), ((.42, -.42), (.42, .42)), ((.42, .42), (-.42, .42)), ((-.42, .42), (-.42, -.42))]
        g = [beam((*a, z), (*b, z), .025, .025, c) for a, b in r for z in (0, .38)] + [beam((*a, 0), (*a, .38), .025, .025, c) for a, _ in r]; n = [rod([(*[p + (e - p) * t for p, e in zip(a, b)], 0), (*[p + (e - p) * t for p, e in zip(a, b)], .38)], .006, cloth(), 3) for a, b in r for t in (.14, .28, .42, .57, .71, .86)] + [rod([(*a, z), (*b, z)], .006, cloth(), 3) for a, b in r for z in (.09, .19, .28)] + [rod([(-.42 + i * .12, -.42, .38), (-.42 + i * .12, .42, .38)], .006, cloth(), 3) for i in range(1, 7)] + [rod([(-.42, -.42 + i * .12, .38), (.42, -.42 + i * .12, .38)], .006, cloth(), 3) for i in range(1, 7)]
        return [moved(x, M) for x in g], [moved(x, M) for x in n]
    for n in (1, 2):
        q = Fair(f'crabpots{n}'); rnd.seed(34 + n)
        for x, y, z in ((-.75, 0, 0), (.15, .03, 0), (-.72, .02, .4), (.18, 0, .4), (-.35, 0, .8)) + (((.2, -.02, .8), (-.3, 0, 1.2)) if n == 2 else ((.85, -.1, 0),)): a, b = pot(to(x, y, z) @ turn(rnd.uniform(-7, 7))); q.add(aged((.36, .24, .16), .3), *a); q.add((.16, .3, .22), *b)
        q.add(aged((.66, .2, .04), .3), *[moved(ball(.12, .12, .16, m, 10, 7), to(x, -.5, z)) for x, z in ((-.6, .5), (.3, .15))]); q.done()
    # Many traps in one, burst open: the nest of the crabs. Its hole is in front.
    q = Fair('crabtrap1'); rnd.seed(39); a, b = [], []
    for x, y, z, t, k in ((-.5, .3, 0, 8, 0), (.45, .35, 0, -12, 6), (0, .3, .42, 30, -9), (-.62, -.42, 0, 40, 14), (.62, -.4, 0, 64, -12), (-.25, .25, .84, 12, 20)): p = pot(to(x, y, z) @ turn(t) @ rx(k)); a += p[0]; b += p[1]
    q.add(aged((.34, .2, .13), .4), *a); q.add((.13, .24, .18), *b); q.add(aged((.16, .12, .07), .4), mound(1.9, 1.7, .5, surface('brown_mud_02'), 1.2, 9, rough=.4)); q.add((.3, .035, .03), *[tube([(rnd.uniform(-.6, .6), rnd.uniform(-.7, .1), .3), (rnd.uniform(-.7, .7), rnd.uniform(-.95, -.4), .16), (rnd.uniform(-.9, .9), rnd.uniform(-1.1, -.6), .03)], .035, cloth(), 6) for _ in range(7)])
    q.add((.4, .12, .06), *[moved(ball(.1, .075, .035, m, 9, 5), to(rnd.uniform(-.8, .8), rnd.uniform(-.8, .5), rnd.uniform(.35, .6))) for _ in range(12)]); q.add((.02, .015, .012), moved(ball(.36, .1, .22, cloth()), to(0, -.72, .22))); q.done()


def bank():
    m = plate(); rnd.seed(50); w = surface('wood_peeling_paint_weathered')
    for n in (1, 2, 3):
        # A rowing boat with its side stove in. 3 lies on its face.
        q = Fair(f'wreckboat{n}'); rnd.seed(50 + n); L, B, H = 2.4, .82, .75; k, r = 18, 9; c = rusty(((.08, .2, .26), (.44, .42, .36), (.32, .07, .05))[n - 1], .2, n)
        def at(i, j):
            u = -1 + 2 * i / k; a = -math.pi / 2 + math.pi * j / r; e = max(.02, 1 - abs(u) ** 2.4) if u > 0 else 1 - .45 * abs(u) ** 2; return V((u * L, math.sin(a) * B * e, H - math.cos(a) ** .7 * H * (.75 + .25 * e) + .16 * u * u))
        v = [at(i, j) for i in range(k + 1) for j in range(r + 1)]; hole = lambda i, j: (n != 3 and 5 < i < 10 and j > 5 and (i + j) % 7 != 0) or (n == 3 and 8 < i < 13 and 3 < j < 7 and (i * j) % 5 != 0); f = [(i * (r + 1) + j, (i + 1) * (r + 1) + j, (i + 1) * (r + 1) + j + 1, i * (r + 1) + j + 1) for i in range(k) for j in range(r) if not hole(i, j)]
        g = both(mesh(v, f, w)) + both(mesh([at(0, j) for j in range(r + 1)], [tuple(range(r + 1))], w)); rib = [tube([at(i, j) * .985 + V((0, 0, .02)) for j in range(r + 1)], .03, old(), 5) for i in (3, 6, 8, 11, 14)]; gun = [tube([at(i, j) for i in range(k + 1)], .04, old(), 5) for j in (0, r)]; seat = [beam((x, -.7, .5), (x, .7, .5), .22, .04, old()) for x in ((-1.3, .9) if n != 3 else ())]
        M = to(0, 0, -.08) @ turn(0) @ rx((14, -17, 0)[n - 1]) if n != 3 else to(0, 0, .82) @ rx(176) @ ry(5)
        q.add(c, *[moved(x, M) for x in g]); q.add(aged((.36, .27, .18), .4), *[moved(x, M) for x in rib + gun + seat]); q.add(aged((.09, .065, .04), .3), mound(4.9, 2.1, .16, surface('brown_mud'), 1.4, n, rough=.3)); q.done()
    for n in (1, 2, 3):
        q = Fair(f'pierpile{n}'); rnd.seed(60 + n); h = (2.6, 1.5, 3.3)[n - 1]; b = surface('bark_brown_02'); q.add(aged((.3, .24, .18), .5, n, 1.4), tube([(0, 0, -.2), (.03, .02, h * .5), (.05 * n - .1, .03, h)], (.24, .21, .19), old(), 11)); q.add((.05, .07, .035), *[moved(ball(.26, .26, .3, surface('low_tide_rocks'), 11, 6), to(0, 0, .16))]); q.add(aged((.3, .24, .18), .4), *([beam((-.9, 0, h - .1), (1.1, .05, h - .3), .2, .24, old())] if n != 2 else [])); q.add(IRON, moved(rod([(-.32, 0, 0), (.32, 0, 0)], .03, rust(), 6), to(0, 0, h - .3))); q.done()
    for n in (1, 2, 3):
        # What the flood took along from the zoo: a sign, a cage, plush toys.
        q = Fair(f'zoojunk{n}'); rnd.seed(65 + n); g = (.09, .2, .13)
        if n == 1: q.add(aged((.36, .25, .15), .4), *[moved(b, to(0, 0, .16) @ rx(-14) @ turn(8)) for b in block(-.95, .95, -.4, .4, 0, .06, old())], *[moved(rod([(x, .3, 0), (x, 1.0, .02)], .06, old(), 8), to(0, 0, .12)) for x in (-.7, .7)]); q.teddy(.6, -.5, .02, .8, 40, (.5, .36, .22), (0, 20))
        elif n == 2: q.add(rusty((.3, .3, .3), .4, 3), *[moved(rod([(-.8 + i * .16, -.5, 0), (-.8 + i * .16, -.5, 1.1)], .016, m, 5), rx(70 if i % 4 == 1 else 0)) for i in range(11)], *[beam((-.85, y, z), (.85, y, z), .05, .05, m) for y in (-.5, .5) for z in (.03, 1.1)], *[beam((x, -.5, z), (x, .5, z), .05, .05, m) for x in (-.85, .85) for z in (.03, 1.1)], *[rod([(-.8 + i * .16, .5, 0), (-.8 + i * .16, .5, 1.1)], .016, m, 5) for i in range(11)]); q.add((.24, .16, .08), mound(1.4, .8, .22, surface('withered_grass'), 1, 4))
        else: t = small('trashbag', 300); q.put(t, -.4, .1, 0, 30, .9); q.put(small('plastic_crate_01', 300), .4, 0, 0, 20, 1); q.teddy(.3, -.35, .02, 1.0, -30, (.4, .4, .38), (10, -14)); q.add(aged((.6, .12, .06), .4), *[g for i in range(3) for g in both(drape((-.7, -.6 + i * .03, .05), (.1, -.65, .03), (.2, -.3, .16), (-.6, -.2, .1), 4, 3, cloth(), .03, .05, seed=i))])
        q.add(aged((.09, .065, .04), .3), mound(1.8, 1.3, .1, surface('brown_mud'), 1.4, n, rough=.3)); q.done()


# ---- the market

def market():
    m = plate(); rnd.seed(70); wood = lambda: surface('wood_peeling_paint_weathered')
    tints = ((.07, .26, .32), (.46, .07, .05), (.5, .46, .36), (.08, .2, .12))
    for n in range(1, 5):
        # 3.6 by 1.4 m, low enough to shoot over: a sloping bed of ice with what is left of the last catch.
        q = Fair(f'fishstall{n}'); rnd.seed(70 + n); c = aged(tints[n - 1], .5, n, 1.4); q.add(c, *block(-1.75, 1.75, -.62, -.56, .06, .78, wood()), *block(-1.75, -1.69, -.62, .62, .06, .9, wood()), *block(1.69, 1.75, -.62, .62, .06, .9, wood())); q.add(aged((.4, .3, .2), .4), *[beam((x, y, 0), (x, y, 1.0 if y > 0 else .8), .09, .09, old()) for x in (-1.7, 0, 1.7) for y in (-.58, .58)])
        q.add((.5, .52, .54), face([(-1.72, -.66, .78), (1.72, -.66, .78), (1.72, .62, .98), (-1.72, .62, .98)], m)); q.add(STEEL, beam((-1.76, -.67, .82), (1.76, -.67, .82), .03, .1, m))
        ice = mound(3.3, 1.15, .14, surface('worn_plaster_wall'), .8, n * 3, rough=.5, skirt=.1); q.add(ICE, moved(ice, to(0, -.02, .86) @ rx(8.6)))
        if n != 3: catch(q, -1.5, 1.5, -.42, .42, .99, 17, (.3, .62), 9)
        else: q.add((.44, .13, .06), *[moved(ball(.1, .08, .04, m, 9, 5), to(rnd.uniform(-1.5, 1.5), rnd.uniform(-.4, .4), 1.0)) for _ in range(30)]); catch(q, -1.4, 1.4, -.4, .4, 1.0, 5)
        if n in (2, 4):
            # Half of its awning is still up, at the back.
            q.add(IRON, *[rod([(x, .6, .9), (x, .6, 2.1)], .025, m, 6) for x in (-1.7, 1.7)]); a, b = tints[n - 1], (.56, .52, .42)
            for i in range(7): x = -1.75 + i * .5; q.add(aged((a, b)[i % 2], .5, i, 4), *both(drape((x, .1, 1.75 - .25 * (i in (2, 3))), (x + .5, .1, 1.75 - .25 * (i in (1, 2))), (x + .5, .65, 2.1), (x, .65, 2.1), 2, 4, cloth(), .06, .02, seed=i)))
        sc = small('CashRegister_01', 500) if n == 1 else None
        if sc: q.put(sc, 1.3, .2, .98, 20, scale_to(sc, .4), (.7, .7, .7))
        q.add((.28, .025, .02), *[g for i in range(3) for x in (rnd.uniform(-1.5, 1.4),) for g in both(face([(x, -.668, .3 + rnd.random() * .3), (x + .06, -.668, .25), (x + .09, -.668, .78), (x - .02, -.668, .78)], cloth()))]); blood(q, 3, 1.8, 2); q.done()
    for n in (1, 2, 3):
        # A bar on two posts with large fish on hooks, tails down.
        q = Fair(f'hangfish{n}'); rnd.seed(80 + n); q.add(rusty((.3, .31, .32), .35, n), *[beam((x, 0, 0), (x, 0, 2.15), .08, .08, m) for x in (-1.45, 1.45)], beam((-1.5, 0, 2.12), (1.5, 0, 2.12), .07, .09, m), *[beam((x, -.3, .03), (x, .3, .03), .1, .06, m) for x in (-1.45, 1.45)])
        for i in range(6):
            x, L = -1.15 + i * .46 + rnd.uniform(-.05, .05), rnd.uniform(.85, 1.45)
            if n == 3 and i in (2, 3):
                if i == 2: continue
                # And one that was no fish.
                q.add((.4, .3, .24), tube([(x, 0, 2.0), (x + .02, 0, 1.5), (x, -.05, 1.12), (x + .03, -.12, 1.0)], (.05, .085, .1, .05), cloth(), 9)); q.add((.28, .03, .02), moved(ball(.09, .08, .05, cloth()), to(x, 0, 2.0))); continue
            q.add(STEEL, tube([(x, 0, 2.1), (x + .03, 0, 1.98), (x, .02, 1.92), (x - .03, 0, 1.97)], .01, m, 5)); M = to(x, 0, 2.0 - L * .5) @ turn(rnd.uniform(-40, 40)) @ ry(-90) @ rx(90); q.add(aged(rnd.choice(((.34, .4, .46), (.48, .5, .5), (.3, .36, .32))), .3, i, 1), *[moved(g, M @ Matrix.Diagonal((1, 1, 1.5, 1))) for g in fish(L)]); q.add((.34, .04, .03), moved(ball(.05, .06, .13, cloth(), 8, 6), to(x, -.07, 2.0 - L * .55)))
        blood(q, 2.6, .7, 4); q.done()
    for n in (1, 2):
        q = Fair(f'icebin{n}'); rnd.seed(85 + n); c = aged(((.2, .34, .46), (.5, .5, .46))[n - 1], .4, n, 1); q.add(c, *block(-.98, .98, -.63, -.56, .1, .84, m), *block(-.98, .98, .56, .63, .1, .84, m), *block(-.98, -.91, -.56, .56, .1, .84, m), *block(.91, .98, -.56, .56, .1, .84, m)); q.add(DARK, *[g for x in (-.7, .7) for g in block(x - .14, x + .14, -.6, .6, 0, .1, m)]); q.add(ICE, moved(mound(1.85, 1.15, .2, surface('worn_plaster_wall'), .7, n, rough=.6, skirt=.05), to(0, 0, .68))); catch(q, -.7, .7, -.35, .35, .84, 7, (.4, .75)); q.add((.3, .24, .18), beam((.3, -.2, .8), (.75, -.75, 1.35), .035, .035, old())); q.done()
    q = Fair('marketlamp1'); q.add(rusty((.16, .24, .24), .3, 3), rod([(0, 0, 0), (0, 0, 3.0), (0, -.25, 3.25), (0, -.6, 3.2)], .045, m, 8), *block(-.14, .14, -.14, .14, 0, .1, m)); q.turned(aged((.12, .3, .3), .3), 0, -.62, [(2.95, .26), (3.02, .22), (3.16, .08), (3.22, .05)], 14); q.add((.04, .04, .04), *[tube([(s * .06, -.6, 3.2), (s * 1.1, -.1, 2.85), (s * 2.0, .3, 3.0)], .012, cloth(), 4) for s in (-1, 1)]); q.done()
    # Its walls: 2 m of corrugated iron on a frame, 3 m high, and what came down from the roof.
    for n in (1, 2):
        q = Fair(f'tinwall{n}'); rnd.seed(90 + n); t = tin(); c = rusty(((.5, .5, .48), (.2, .34, .36))[n - 1], .4, n * 4); q.add(c, corrugated(2.0, 0, 2.95, -.09, -1, t, .2, .035), corrugated(2.0, 0, 2.95, .09, 1, t, .2, .035)); q.add(aged((.34, .26, .18), .4), *[beam((-1, 0, z), (1, 0, z), .16, .1, old()) for z in (.05, 1.5, 2.95)], beam((-.98, 0, 0), (-.98, 0, 3.0), .14, .14, old())); q.done()
    for n in (1, 2):
        q = Fair(f'fallentin{n}'); rnd.seed(94 + n); t = tin()
        for i in range(4): g = corrugated(2.2, -.6, .6, 0, -1, t, .2, .035); M = to(rnd.uniform(-1, 1), rnd.uniform(-.4, .4), .05 + i * .05) @ turn(rnd.uniform(0, 360)) @ rx(90 + rnd.uniform(-7, 7)); q.add(rusty((.44, .44, .42), .5, i), *both(moved(g, M)))
        q.add(aged((.3, .22, .15), .4), *[beam((-1.6, .2, .08), (1.4, -.5, .22), .12, .14, old()), beam((-.8, -.8, .06), (.9, .7, .3), .1, .12, old())]); q.done()


# ---- the edge of the water

def edges():
    m = plate(); rnd.seed(100); con = surface('concrete_layers_02')
    # 4 m along x, the river in front of it, its top at 0. The face goes down to -3.
    for n in (1, 2):
        q = Fair(f'quayedge{n}'); rnd.seed(100 + n); dirt = lambda x, y, z: tuple(c * (1 - .55 * min(1, max(0, (-z - .9) / 1.1 + .4 * perlin.noise(V((x, y, z * 2 + n)))))) * k for c, k in zip((.36, .35, .32), (1, 1.02, .95)))
        q.add(dirt, *[face([(-2 + i * .5, -.0, z), (-1.5 + i * .5, -.0, z), (-1.5 + i * .5, -.0, z + .5), (-2 + i * .5, -.0, z + .5)], con) for i in range(8) for z in (-3, -2.5, -2, -1.5, -1, -.5)]); q.add(aged((.42, .4, .36), .4), *block(-2, 2, -.12, .42, -.3, .09, con)); q.add(rusty((.62, .4, .03), .3, n), *block(-2, 2, -.14, -.02, .0, .105, m))
        t = small('old_tyre', 420); flat = t['size'][2] < t['size'][0] * .6; q.put(t, (-1, .9)[n - 1], -.22 if flat else -.3, -1.0 if flat else -1.4, 0 if flat else 90, .95, (.4, .4, .4), (90, 0) if flat else (0, 0)); q.add((.12, .11, .1), rod([((-1, .9)[n - 1], -.16, -.6), ((-1, .9)[n - 1], -.1, .06)], .02, rust(), 5))
        if n == 2: q.add(rusty((.4, .4, .4), .5), *[rod([(x, -.2, -3), (x, -.2, .1)], .025, m, 5) for x in (-1.2, -.8)], *[rod([(-1.2, -.2, z), (-.8, -.2, z)], .02, m, 4) for z in [-2.9 + .3 * i for i in range(10)]])
        q.done()
    # 2 m of the jetty along x, 8 m deep: planks on piles.
    for n in (1, 2, 3):
        q = Fair(f'jetty{n}'); rnd.seed(105 + n); q.add(aged((.4, .32, .24), .45, n * 2, 1), *[g for i in range(9) if not (n == 3 and i == 4) for x in (-1 + i * .2222,) for d in (rnd.uniform(-.06, .08),) for g in block(x + .008, x + .214, -4 + d, 4 + d * .5, -.09, rnd.uniform(-.008, .012), old())]); q.add(aged((.28, .22, .16), .4), *[beam((-1, y, -.24), (1, y, -.24), .2, .3, old()) for y in (-3.7, -1.2, 1.2, 3.7)], *[beam((-1, y, .1), (1, y, .1), .22, .2, old()) for y in (-3.88, 3.88) if not (n == 3 and y > 0)])
        if n == 1: q.add(aged((.26, .2, .15), .5, 2, 2), *[tube([(0, y, -3.2), (0, y, -.1)], (.2, .19), old(), 10) for y in (-3.7, 0, 3.7)])
        q.done()
    q = Fair('gangway1'); q.add(aged((.46, .36, .25), .4), *[g for i in range(7) for x in (-1.5 + i * .43,) for g in block(x, x + .4, -.75, .75, -.02, .04, old())]); q.add(aged((.4, .3, .2), .3), *[beam((-1.52, y, .06), (1.52, y, .06), .06, .06, old()) for y in (-.55, .55)]); q.done()
    # The gate to the market, 8.4 m wide, and how a container leaves it.
    c = rusty((.3, .34, .33), .35, 6); q = Fair('dockgate1'); mk = lambda M: [moved(g, M) for g in ([beam((-2.05, 0, z), (2.05, 0, z), .08, .1, m) for z in (.12, 1.5, 2.9)] + [beam((x, 0, .1), (x, 0, 2.92), .1, .08, m) for x in (-2.05, 2.05)] + [beam((-2.05, 0, .12), (2.05, 0, 1.5), .06, .06, m)] + [rod([(-2.0 + i * .26, 0, .1), (-2.0 + i * .26, 0, 2.9)], .017, m, 5) for i in range(1, 16)])]
    q.add(c, *mk(to(-2.1, 0, 0)), *mk(to(2.1, 0, 0))); q.add((.4, .4, .42), *[tube([(-.2, -.06, 1.3 + .1 * i), (0, -.12, 1.2 + .1 * i), (.2, -.06, 1.3 + .1 * i)], .025, m, 6) for i in range(3)]); q.add(rusty((.62, .46, .05), .3), *[g for x in (-1.6, 2.2) for g in block(x - .5, x + .5, -.07, -.05, 1.6, 2.3, m)]); q.done()
    q = Fair('dockgatebroken1'); q.add(c, *mk(to(-3.6, -1.1, 0) @ turn(-64) @ rx(-9)), *mk(to(3.5, 1.7, .2) @ turn(24) @ rx(-80))); q.done()


# ---- the boat

L0, L1 = -11.0, 11.0
def half(x, z=0.0):
    """Half its width at a height. Deck height is 0, the water is at -2.2."""
    t = max(0, (x - 5.2) / 5.8); b = 3.3 * max(0, 1 - t ** 2.1) ** .72; s = max(0, (-x - 7.5) / 3.5); b *= 1 - .13 * s * s
    if z >= 0: return b * (1 + .05 * z)
    d = min(1, -z / 3.5); return b * (1 - .1 * d - .62 * d ** 3 - .25 * d * t)


def trawler():
    """22 by 6.6 m, its bow at +x: built in the early seventies, painted often and not lately."""
    q = Fair('docktrawler1'); rnd.seed(200); m = plate(); wood = surface('wood_peeling_paint_weathered'); deck = old(); n = 74
    rake = lambda x, z: x + (.09 * (z + 1) if x > 0 else -.02 * z) * max(0, abs(x) / 11) ** 3 * 4; top = lambda x: .86 + .85 * max(0, (x - 3.5) / 7.5) ** 2; blue, white, red = (.055, .19, .24), (.52, .5, .43), (.3, .055, .035)
    def coat(x, y, z):
        k = perlin.noise(V((x * .7, y, z * .5))) * .5 + perlin.noise(V((x * 3.4, y * 2, z * .8))) * .55 + perlin.noise(V((x * 9, y * 9, z * 4))) * .25; base = white if z > .52 + .4 * max(0, (x - 3.5) / 7.5) ** 2 else blue if z > -1.75 else red; r = max(0, min(1, (k + .1 + .16 * (z < -1.2)) * 3)); g = .85 + .25 * k
        c = [b * (1 - r) + a * r for b, a in zip(base, RUST)]; s = max(0, min(1, (-1.5 - z) * 1.6 + k)); return tuple(max(.006, v * g * (1 - .45 * s)) for v in c)
    lv = [1, .62, .3, 0, -.35, -.75, -1.15, -1.55, -1.9, -2.3, -2.8, -3.4]; xs = [L0 + (L1 - L0) * i / n for i in range(n + 1)]
    def ring(x, s): return [V((rake(x, z), s * half(x, z), z)) for z in [top(x) * k if k > 0 else k for k in lv]]
    for s in (-1, 1):
        v = [p for x in xs for p in ring(x, s)]; w = len(lv); f = [(i * w + j, (i + 1) * w + j, (i + 1) * w + j + 1, i * w + j + 1) for i in range(n) for j in range(w - 1) if not (s > 0 and j < 3 and -1.15 < xs[i] and xs[i + 1] < 2.15)]; q.add(coat, *both(mesh(v, f, m)))
        q.add(aged((.3, .22, .14), .4), *[tube([V((rake(x, top(x)), s * half(x, top(x)), top(x))) for x in run], .07, deck, 6) for run in ([xs[::2]] if s < 0 else [[x for x in xs if x < -1.0], [x for x in xs if x > 2.0]])]); q.add(rusty((.1, .1, .1), .4), tube([V((rake(x, -.1), s * (half(x, -.1) + .04), -.1)) for x in xs[::2]], .09, m, 6))
        # Ribs inside the bulwark, scuppers and tyres along the side.
        q.add(aged((.34, .33, .29), .5), *[beam((x, s * (half(x) - .02), 0), (x, s * (half(x, .8) - .04), top(x)), .06, .1, m) for x in [-10.4 + i * 1.15 for i in range(16)] if s < 0 or not -1.1 < x < 2.1]); q.add((.02, .02, .02), *[g for x in (-8, -5, -1.9, 2.4, 4.6) for g in both(face([(x, s * (half(x, .1) + .01), .02), (x + .5, s * (half(x, .1) + .01), .02), (x + .5, s * (half(x, .1) + .01), .14), (x, s * (half(x, .1) + .01), .14)], m))])
        t = small('old_tyre', 380); fl = t['size'][2] < t['size'][0] * .6
        for x in ((-8.6, -4.4, -.6, 3.4) if s < 0 else (-8.6, -4.4, 3.4)): q.put(t, x, s * (half(x, -.8) + (.14 if fl else .1)), -.75 if fl else -1.15, 0 if fl else 90, .85, (.34, .34, .34), (90, 0) if fl else (0, 0)); q.add(ROPE, rod([(x, s * (half(x, -.4) + .1), -.4), (x, s * half(x, top(x)), top(x))], .018, cloth(), 4))
    back = ring(L0, -1) + ring(L0, 1)[::-1]; q.add(coat, *both(mesh(back, [tuple(range(len(back)))], m)))
    # The deck: planks from end to end, worn pale down the middle, stained where the catch was gutted.
    for i in range(30):
        y0, y1 = -3.3 + i * .22, -3.3 + (i + 1) * .22; g = []; x = L0
        while x < 10.6:
            e = min(10.6, x + rnd.uniform(1.6, 3.2)); a = max(abs(y0), abs(y1))
            while e > x + .2 and half(e) < a: e -= .15
            if half(x) > a - .2 and e > x + .25: g.append(face([(x + .01, y0 + .008, 0), (e - .01, y0 + .008, 0), (e - .01, y1 - .008, 0), (x + .01, y1 - .008, 0)], deck, 2.4))
            x = max(e, x + .3)
        if g: k = rnd.uniform(.8, 1.1); q.add(lambda x, y, z, k=k: tuple(c * k * (.75 + .4 * perlin.noise(V((x * .6, y * .9, 4))) + .25 * perlin.noise(V((x * 2.6, y * 3, 1)))) for c in (.42, .345, .26)), *g)
    q.add((.035, .028, .022), mesh([V((x, s * (half(x) - .02), -.02)) for s in (-1, 1) for x in (xs[1:-1] if s < 0 else xs[1:-1][::-1])], [tuple(range(2 * (n - 1)))], deck))
    blood(q, 9, 4, 7, .012); q.add(aged((.36, .28, .2), .4), *block(.6, 3.2, -.9, .9, .0, .05, deck)); q.add(rusty((.3, .3, .3), .5), *[beam((.6, y, .055), (3.2, y, .055), .06, .02, m) for y in (-.88, .88)], *[beam((x, -.9, .055), (x, .9, .055), .06, .02, m) for x in (.62, 1.9, 3.18)])
    # The wheelhouse: planks under a hundred coats of paint, its windows toward the bow.
    a0, a1, b, h = -9.0, -4.8, 1.65, 2.42; wall = lambda x, y, z: tuple(c * (.8 + .3 * perlin.noise(V((x * 2, y * 2, z)))) for c in ((.5, .48, .4) if perlin.noise(V((x * 1.7, y * 1.7 + 3, z * 1.1))) + .5 * perlin.noise(V((x * 6, y * 6, z * 3))) < .2 else (.24, .18, .12)))
    cell = .35
    def side(p, u, wide, holes):
        i = 0
        while i * cell < wide - .01:
            j = 0
            while j * cell < h - .01:
                l, r, lo, hi = i * cell, min(wide, (i + 1) * cell), j * cell, min(h, (j + 1) * cell); c = ((l + r) / 2, (lo + hi) / 2)
                if not any(x0 < c[0] < x1 and z0 < c[1] < z1 for x0, x1, z0, z1 in holes): q.add(wall, *both(face([tuple(V(p) + V(u) * k + V((0, 0, z))) for k, z in ((l, lo), (r, lo), (r, hi), (l, hi))], wood)))
                j += 1
            i += 1
        for x0, x1, z0, z1 in holes:
            q.add((.014, .018, .022), *both(face([tuple(V(p) + V(u) * k + V((-.04 * u[1], .04 * u[0], z)) * 1) for k, z in ((x0, z0), (x1, z0), (x1, z1), (x0, z1))], m))); q.add(aged((.12, .26, .28), .4), *[beam(tuple(V(p) + V(u) * k0 + V((0, 0, zz0))), tuple(V(p) + V(u) * k1 + V((0, 0, zz1))), .07, .07, wood) for k0, zz0, k1, zz1 in ((x0, z0, x1, z0), (x0, z1, x1, z1), (x0, z0, x0, z1), (x1, z0, x1, z1))])
    side((a0, -b, 0), (1, 0, 0), a1 - a0, [(2.45, 3.85, 1.4, 2.1), (.7, 1.4, 0, 2.1)]); side((a1, b, 0), (-1, 0, 0), a1 - a0, [(.35, 1.75, 1.4, 2.1)]); side((a1, -b, 0), (0, 1, 0), 2 * b, [(.35, 1.4, 1.4, 2.1), (1.75, 2.8, 1.4, 2.1)]); side((a0, b, 0), (0, -1, 0), 2 * b, [])
    q.add(rusty((.36, .37, .36), .4, 2), *block(a0 - .2, a1 + .35, -b - .2, b + .2, h, h + .1, m)); q.add(aged((.12, .26, .28), .4), *[beam((a0 - .2, s * (b + .2), h + .05), (a1 + .35, s * (b + .2), h + .05), .06, .16, wood) for s in (-1, 1)], beam((a1 + .35, -b - .2, h + .05), (a1 + .35, b + .2, h + .05), .06, .16, wood))
    # On its roof: the exhaust, a raft in its drum, a radar, a searchlight, and the mast with its wires.
    q.add(rusty((.06, .06, .06), .4, 1), rod([(-8.2, -.9, h), (-8.2, -.9, h + 1.7), (-8.35, -.9, h + 1.95)], .15, m, 10)); q.add(aged((.5, .48, .42), .4), moved(rod([(-.55, 0, 0), (.55, 0, 0)], .32, m, 14), to(-7.3, .8, h + .42))); q.add((.05, .05, .05), *[moved(rod([(x, 0, 0), (x + .06, 0, 0)], .33, m, 14), to(-7.3, .8, h + .42)) for x in (-.3, .25)])
    q.add(STEEL, rod([(-5.6, .7, h), (-5.6, .7, h + .6)], .05, m, 7), beam((-6.0, .4, h + .66), (-5.2, 1.0, h + .66), .16, .1, m)); q.add(DARK, moved(rod([(-.12, 0, 0), (.16, 0, 0)], .17, m, 12), to(-4.8, -.9, h + .42)), rod([(-4.8, -.9, h), (-4.8, -.9, h + .3)], .03, m, 6))
    mast = rusty((.55, .42, .2), .35, 4); q.add(mast, rod([(-6.4, 0, h), (-6.4, 0, 7.6)], .1, m, 9), beam((-6.4, -1.3, 5.6), (-6.4, 1.3, 5.6), .08, .08, m)); q.add((.06, .06, .06), *[rod([(-6.4, 0, 7.5), p], .012, cloth(), 3) for p in ((10.4, 0, 1.5), (-10.8, 0, .9), (-3.6, 3.1, 3.8), (-3.6, -3.1, 3.8))])
    # The gantry over the winch, whose drum has more rust than wire on it.
    q.add(mast, *[beam((-3.6, s * 3.12, 0), (-3.6, s * 3.0, 3.8), .2, .2, m) for s in (-1, 1)], beam((-3.6, -3.05, 3.8), (-3.6, 3.05, 3.8), .2, .22, m), *[beam((-3.6, s * 2.2, 3.75), (-3.6, s * 3.0, 2.9), .1, .1, m) for s in (-1, 1)]); q.add(rusty((.2, .3, .28), .4, 7), *block(-4.0, -3.2, -.42, .42, .0, .18, m), *[moved(rod([(0, 0, 0), (0, .05, 0)], .42, m, 18), to(-3.6, y, .56)) for y in (-.42, .37)]); q.add((.16, .12, .09), moved(rod([(0, -.37, 0), (0, .37, 0)], .27, cloth(), 16), to(-3.6, 0, .56))); q.add(DARK, *block(-3.95, -3.6, .44, .75, .1, .7, m))
    # At the bow the windlass, and at the stern a heap of net.
    q.add(rusty((.12, .12, .12), .45, 3), moved(rod([(0, -.45, 0), (0, .45, 0)], .16, m, 12), to(10.0, 0, .42)), *block(9.8, 10.2, -.35, .35, 0, .3, m)); q.add((.15, .13, .12), *[moved(tube([(math.cos(tau * i / 8) * .07, math.sin(tau * i / 8) * .045, 0) for i in range(9)], .016, m, 5), to(10.2 + k * .075, 0, .5 + k * .11) @ rx(90 * (k % 2)) @ ry(-50)) for k in range(6)])
    g = mound(1.1, 3.6, .42, surface('dirty_carpet'), .6, 5, rough=.3, skirt=.1); q.add(aged((.1, .22, .16), .5), moved(g, to(-9.95, 0, 0))); q.add((.6, .2, .04), *[moved(ball(.1, .1, .1, m, 9, 6), to(-9.95 + rnd.uniform(-.3, .3), rnd.uniform(-1.4, 1.4), .36)) for _ in range(8)]); q.done()
    # The piece of the rail where one comes aboard, amidships of its own on the port side.
    q = Fair('deckgate1'); q.add(coat, *both(mesh([V((x, half(x + .5, z), z)) for x in (-1.6, -.8, 0, .8, 1.6) for z in (.86, .5, 0)], [(i * 3 + j, i * 3 + 3 + j, i * 3 + 4 + j, i * 3 + 1 + j) for i in range(4) for j in range(2)], m))); q.add(aged((.3, .22, .14), .4), beam((-1.6, half(.5, .86), .86), (1.6, half(.5, .86), .86), .12, .1, deck)); q.add(rusty((.3, .3, .3), .4), *[beam((x, 3.24, 0), (x, 3.3, .84), .07, .1, m) for x in (-1.5, 0, 1.5)]); q.done()
    # A loose crate, 1.04 m wide, and the net full of fish that hangs from the boom, its hook at the origin.
    q = Fair('deckcrate1'); q.add(aged((.44, .32, .2), .45, 2, 1), *[g for s in (-1, 1) for i in range(4) for g in (*block(-.46, .46, s * .46 - .02, s * .46 + .02, .06 + i * .2, .23 + i * .2, old()), *block(s * .46 - .02, s * .46 + .02, -.46, .46, .06 + i * .2, .23 + i * .2, old()))], *[g for i in range(4) for g in block(-.48 + i * .24, -.27 + i * .24, -.48, .48, .84, .88, old())]); q.add(aged((.34, .24, .15), .4), *[beam((x, y, 0), (x, y, .88), .08, .08, old()) for x in (-.45, .45) for y in (-.45, .45)], *[beam((-.46, s * .49, .1), (.46, s * .49, .82), .09, .03, old()) for s in (-1, 1)]); q.add(rusty((.3, .3, .3), .5), *[g for x in (-.3, .3) for g in block(x - .02, x + .02, -.5, .5, .88, .89, m)]); q.done()
    q = Fair('decknet1'); rnd.seed(210); c = cloth(); prof = [(-.0, .04), (-.5, .16), (-1.0, .62), (-1.6, .95), (-2.2, .86), (-2.6, .4)]; P = lambda i, a: V((math.cos(a) * prof[i][1], math.sin(a) * prof[i][1], prof[i][0]))
    q.add((.12, .3, .22), *[tube([P(i, a + i * .14 * s) for i in range(6)], .017, c, 4) for a in [tau * k / 16 for k in range(16)] for s in (-1, 1)], *[tube([P(i, tau * k / 16) for k in range(17)], .02, c, 4) for i in range(2, 6)])
    for _ in range(46): z = rnd.uniform(-2.35, -1.2); r_ = rnd.uniform(.1, .72); a = rnd.random() * tau; q.add(aged(rnd.choice(((.36, .4, .44), (.5, .52, .5), (.3, .34, .3))), .3, rnd.random()), *[moved(g, to(math.cos(a) * r_, math.sin(a) * r_, z) @ turn(rnd.uniform(0, 360)) @ rx(rnd.uniform(-60, 60))) for g in fish(rnd.uniform(.5, .8))])
    q.add((.3, .2, .16), tube([(.5, -.5, -1.7), (.7, -.7, -1.9), (.95, -.72, -1.95)], (.06, .05, .03), c, 7)); q.add(STEEL, rod([(0, 0, 0), (0, 0, .3)], .05, m, 8)); q.done()
    q = Fair('decklever1'); q.add(rusty((.5, .34, .04), .3), *block(-.16, .16, -.12, .12, 0, 1.0, m)); q.add((.5, .04, .03), rod([(0, -.06, .95), (.05, -.12, 1.38)], .025, m, 6), moved(ball(.055, .055, .055, m), to(.05, -.12, 1.42))); q.done()


# ---- what stands about: boxes of catch, a reel of cable, a cone somebody drove over

def more():
    m = plate(); w = old(); rnd.seed(300)
    for n in (1, 2):
        q = Fair(f'catchbox{n}'); c = aged(((.16, .28, .42), (.52, .30, .07))[n - 1], .4, n, 1); boxes = ((0, 0, 0, 6), (.05, .02, .30, -9)) if n == 1 else ((-.04, 0, 0, -4), (.0, .03, .30, 7), (.03, -.02, .60, -15))
        for x, y, z, a in boxes:
            M = to(x, y, z) @ turn(a); q.add(c, *[moved(g, M) for g in (*block(-.55, .55, -.38, .38, 0, .035, m), *block(-.55, .55, -.40, -.365, 0, .28, m), *block(-.55, .55, .365, .40, 0, .28, m), *block(-.57, -.535, -.38, .38, 0, .28, m), *block(.535, .57, -.38, .38, 0, .28, m), *block(-.59, .59, -.42, .42, .245, .28, m)[:0])])
        x, y, z, a = boxes[-1]; q.add((.62, .68, .70), *[moved(g, to(x, y, z) @ turn(a)) for g in block(-.53, .53, -.36, .36, .03, .17, m)]); catch(q, x - .38, x + .38, y - .2, y + .2, z + .18, 9, (.25, .42)); q.done()
    q = Fair('dockreel1'); q.add(aged((.42, .33, .22), .5, 3, 1), *[rod([(0, 0, z0), (0, 0, z0 + .07)], .62, w, 26) for z0 in (.0, .70)]); q.add((.05, .055, .06), *[tube([(math.cos(a) * r, math.sin(a) * r, z) for a in [tau * k / 22 for k in range(23)]], .03, cloth(), 6) for z, r in ((.11, .44), (.17, .47), (.23, .44), (.29, .47), (.35, .44), (.41, .47), (.47, .44), (.53, .47), (.59, .44), (.65, .47))]); q.add(aged((.42, .33, .22), .5), rod([(0, 0, .05), (0, 0, .72)], .40, w, 18)); q.done()
    q = Fair('dockcone1'); o = aged((.72, .18, .03), .35, 5, 1); q.add(o, *block(-.19, .19, -.19, .19, 0, .035, m), tube([(0, 0, .03), (.01, 0, .25), (.05, .02, .45), (.13, .05, .60)], (.135, .095, .06, .03), m, 14)); q.add((.66, .65, .60), tube([(.012, 0, .27), (.035, .012, .38)], (.0935, .074), m, 14)); q.done()


PIECES = dict(more=more, shut=shut, crane=crane, yard=yard, bank=bank, market=market, edges=edges, trawler=trawler)

if __name__ == '__main__':
    bpy.ops.wm.read_factory_settings(use_empty=True)
    plate()
    only = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else None
    wrong = []
    for name, make in PIECES.items():
        if only and name not in only: continue
        print('DG', name, flush=True)
        try: make()
        except Exception: import traceback; traceback.print_exc(); wrong.append(name)
    if wrong: sys.exit('DG wrong: ' + ' '.join(wrong))
    print('DG made', len(scans.made), flush=True); [bpy.data.objects.remove(o, do_unlink=True) for o in list(bpy.data.objects)]; scans.export('docks')
