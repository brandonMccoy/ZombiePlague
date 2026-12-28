"""Builds the zoo of level 8: the little train and its track, live fences, cages, walls, trees and everything that stands about. See src/data/props.ts, zoogear.ts and zoolevel.ts for sizes, src/assets/zooworld.ts for how it is put together.

    blender --background --python art/zooground.py [-- name ...]

Needs art/library (art/fetch.py). Writes src/assets/models/zoo.glb and zoo/NN.webp. With names it writes a file with only those, so run it once without afterwards.
Lettering and everything that shines is added by the game. The animals are in zoo.py and lion.py.
x runs along the front, which faces -y, and z is up. Pieces of walls and fences are 2 or 3 m long and get stretched by the game.
"""
import math, os, sys
import bpy, numpy as np
from mathutils import Matrix, Vector as V, noise as perlin

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
import scans
from blockers import lump, mesh, mound, rnd, rod, surface
from town import beam, block, face, moved, small
from scans import piece, scale_to
from funfair import BLOOD, CREAM, DARK, GOLD, GREEN, IRON, STEEL, YELLOW, Fair, R, aged, ball, both, cloth, drape, planks, plate, tau, to, tube, turn, wood

FOREST, RUST, BONE, ICE, SAND = (.09, .2, .13), (.42, .24, .14), (.74, .68, .52), (.72, .84, .9), (.66, .5, .34)
rust, old = lambda: surface('rusty_metal_02', 256), lambda: surface('weathered_planks')
rx = lambda a: Matrix.Rotation(R(a), 4, 'X')
ry = lambda a: Matrix.Rotation(R(a), 4, 'Y')


def wheel(r, wide=.09, n=14, spokes=True):
    """Upright, rolling along x, its middle at the origin."""
    g = [rod([(0, -wide / 2, 0), (0, wide / 2, 0)], r, plate(), n)]
    return g


def blood(q, w, d, n=3, z=.012):
    """Dried pools and smears on the floor."""
    for _ in range(n):
        x, y, a = rnd.uniform(-w / 2, w / 2), rnd.uniform(-d / 2, d / 2), rnd.uniform(.12, .4); k = 11
        q.add((.16, .02, .016), mesh([V((x + math.cos(tau * i / k) * a * rnd.uniform(.6, 1.2), y + math.sin(tau * i / k) * a * rnd.uniform(.5, 1.0), z)) for i in range(k)], [tuple(range(k))], plate()))


# ---- the train

def bogies(q, long):
    m = plate(); q.add(DARK, *[moved(g, to(x, y, .2)) for x in (-long * .32, long * .32) for y in (-.5, .5) for g in wheel(.2)]); q.add((.12, .1, .09), *[beam((-long * .44, y, .34), (long * .44, y, .34), .1, .12, m) for y in (-.42, .42)], *[beam((x, -.5, .2), (x, .5, .2), .06, .06, m) for x in (-long * .32, long * .32)])
    q.add((.1, .09, .09), *[beam((s * long * .5, 0, .34), (s * (long * .5 + .12), 0, .34), .1, .1, m) for s in (-1, 1)])


def engine():
    """4.6 m along x, nose at +x, built like an old steam engine. The driver lies over the throttle."""
    q = Fair('zooengine1'); rnd.seed(1); m = plate(); green, red, brass = aged(FOREST, .35, 1, 3), aged((.42, .05, .035), .35, 2, 3), aged((.6, .42, .16), .3, 3, 3)
    bogies(q, 4.4); q.add(red, *block(-2.25, 2.0, -.72, .72, .4, .56, m)); q.add(DARK, *[moved(g, to(x, y, .34)) for x in (.1, .85) for y in (-.6, .6) for g in wheel(.34, .1, 18)]); q.add(red, *[beam((.0, y, .34), (.95, y, .3), .05, .09, m) for y in (-.68, .68)])
    q.add(green, moved(rod([(-.55, 0, 0), (1.7, 0, 0)], .5, m, 22), to(0, 0, 1.08))); q.add(brass, *[moved(rod([(x, 0, 0), (x + .06, 0, 0)], .515, m, 22), to(0, 0, 1.08)) for x in (-.4, .35, 1.1, 1.62)])
    q.add(DARK, moved(rod([(1.7, 0, 0), (1.86, 0, 0)], .46, m, 22), to(0, 0, 1.08))); q.add(brass, moved(rod([(1.86, 0, 0), (1.9, 0, 0)], .16, m, 14), to(0, 0, 1.08)))
    q.turned(DARK, 1.35, 0, [(1.5, .13), (1.95, .12), (2.02, .22), (2.2, .26), (2.22, .2), (2.0, .1)], 16); q.turned(brass, .55, 0, [(1.5, .22), (1.72, .22), (1.85, .14), (1.88, 0)], 14); q.turned(brass, -.1, 0, [(1.5, .1), (1.75, .1), (1.8, .16), (1.83, 0)], 12)
    # Lamp on the smoke box, and the plough in front with what it has run over.
    q.add(DARK, *block(1.62, 1.92, -.17, .17, 1.52, 1.84, m)); q.add(brass, moved(rod([(1.92, 0, 0), (1.99, 0, 0)], .16, m, 16), to(0, 0, 1.68)))
    for i in range(9): y = -.64 + i * .16; q.add(red, beam((2.02, y * .9, .5), (2.42 - abs(y) * .45, y, .08), .045, .045, m))
    q.add(red, beam((2.0, -.66, .5), (2.0, .66, .5), .08, .08, m)); q.add((.22, .025, .02), *[moved(ball(rnd.uniform(.06, .16), rnd.uniform(.05, .12), rnd.uniform(.04, .1), cloth(), 7, 5), to(2.05 + rnd.random() * .3, rnd.uniform(-.6, .6), .18 + rnd.random() * .5)) for _ in range(9)]); q.add((.5, .4, .32), tube([(2.2, .25, .3), (2.34, .4, .5), (2.3, .52, .74)], (.05, .042, .03), cloth(), 7))
    q.add((.34, .03, .025), *[g for i in range(8) for g in both(moved(face([(0, 0, 0), (.0, rnd.uniform(.1, .3), .02), (.0, rnd.uniform(.05, .2), .3), (0, -.04, .26)], cloth()), to(1.905, rnd.uniform(-.35, .2), .75 + rnd.random() * .4)))])
    # The cab, open at the sides.
    q.add(red, *block(-2.2, -.6, -.72, -.64, .56, 1.2, m), *block(-2.2, -.6, .64, .72, .56, 1.2, m), *block(-.62, -.54, -.72, .72, .56, 1.45, m)); q.add(green, *[beam((x, y, 1.15), (x, y, 2.35), .08, .08, m) for x in (-2.14, -.62) for y in (-.66, .66)])
    n = 8; at = lambda i, e: (e, math.sin((i / n - .5) * 1.9) * .98, 2.18 + math.cos((i / n - .5) * 1.9) * .34); q.add(green, *[g for i in range(n) for g in both(face([at(i, -2.4), at(i, -.4), at(i + 1, -.4), at(i + 1, -2.4)], m))]); q.add((.2, .12, .08), *block(-2.05, -1.55, -.55, .55, .56, 1.0, planks()))
    q.add(brass, *[rod([(-.66, y, 1.0), (-.8, y, 1.34)], .02, m, 5) for y in (-.3, .05, .3)], moved(rod([(0, 0, 0), (.04, 0, 0)], .09, m, 12), to(-.68, -.05, 1.32)))
    shirt, skin, trousers = (.2, .27, .3), (.36, .4, .3), (.09, .1, .13); c = cloth()
    q.add(shirt, tube([(-1.62, 0, 1.02), (-1.45, .02, 1.28), (-1.12, .06, 1.44), (-.92, .08, 1.42)], (.19, .21, .2, .12), c, 10), tube([(-1.02, -.16, 1.42), (-.9, -.3, 1.2), (-.76, -.28, 1.3)], (.08, .06, .05), c, 7), tube([(-1.02, .26, 1.42), (-.98, .42, 1.12), (-.95, .46, .84)], (.08, .06, .045), c, 7))
    q.add(trousers, *[tube([(-1.66, s * .12, 1.02), (-1.22, s * .15, 1.04), (-1.16, s * .15, .62)], (.11, .09, .065), c, 7) for s in (-1, 1)]); q.add(skin, moved(ball(.12, .1, .13, c, 10, 8, .6), to(-.8, .1, 1.5) @ ry(60)), moved(ball(.045, .05, .04, c), to(-.74, -.27, 1.33)), moved(ball(.04, .04, .06, c), to(-.95, .46, .78))); q.add((.05, .07, .16), moved(ball(.135, .125, .06, c, 10, 5), to(-.78, .1, 1.6) @ ry(35)))
    q.add((.24, .02, .018), *[moved(ball(.12, .14, .02, c), to(-1.15 + i * .2, .1, 1.6 - i * .03)) for i in range(2)]); q.done()


def cars():
    """3.6 m along x, benches across, a striped roof. 1 is whole, 2 lost its roof, 3 carries what is left of its riders."""
    for n, tint in ((1, (.45, .06, .04)), (2, (.62, .42, .1)), (3, (.08, .26, .3))):
        q = Fair(f'zoocar{n}'); rnd.seed(10 + n); m = plate(); c = aged(tint, .4, n, 3); bogies(q, 3.5); q.add(aged((.3, .2, .13), .3), *block(-1.75, 1.75, -.74, .74, .42, .52, planks()))
        q.add(c, *[g for y in (-.74, .7) for g in block(-1.75, 1.75, y, y + .04, .52, .82, m)], *[g for x in (-1.75, 1.71) for g in block(x, x + .04, -.74, .74, .52, 1.12, m)]); q.add(aged(GOLD), *[beam((-1.75, y, .84), (1.75, y, .84), .05, .04, m) for y in (-.74, .74)])
        for x in (-1.25, -.4, .45, 1.3): q.add(aged((.34, .2, .1), .4, x), *block(x - .2, x + .2, -.66, .66, .82, .88, planks()), *block(x - .24, x - .18, -.66, .66, .88, 1.32, planks())); q.add(IRON, *[beam((x - .1, y, .52), (x - .1, y, .82), .05, .05, m) for y in (-.6, .6)])
        if n != 2:
            q.add(c, *[beam((x, y, .82), (x, y, 2.2), .05, .05, m) for x in (-1.7, 0, 1.7) for y in (-.7, .7)]); k = 10
            for i in range(k):
                if n == 3 and i in (6, 7): continue
                a, b = -1.95 + i * .39, -1.56 + i * .39; q.add(aged((tint, CREAM)[i % 2], .45, i, 4), *[g for s in (-1, 1) for g in both(face([(a, s * .95, 2.12), (b, s * .95, 2.12), (b, 0, 2.42), (a, 0, 2.42)], cloth()))], *[g for s in (-1, 1) for g in both(face([(a, s * .95, 2.12), (b, s * .95, 2.12), (b, s * .95, 1.98), (a, s * .95, 1.98)], cloth()))])
        else: q.add(c, *[beam((x, y, .82), (x + rnd.uniform(-.2, .2), y, rnd.uniform(1.0, 2.0)), .05, .05, m) for x in (-1.7, 0, 1.7) for y in (-.7, .7)])
        if n == 3:
            d = cloth(); q.add((.3, .12, .1), tube([(.45, -.3, .95), (.5, -.35, 1.3), (.72, -.4, 1.52)], (.16, .17, .1), d, 9)); q.add((.34, .37, .28), moved(ball(.1, .1, .12, d, 9, 7), to(.86, -.42, 1.56)), tube([(.62, -.55, 1.42), (.6, -.82, 1.1), (.62, -.88, .74)], (.05, .04, .03), d, 6)); q.add((.12, .13, .2), tube([(.45, -.25, .95), (.9, -.2, .92), (.95, -.2, .56)], (.1, .08, .06), d, 7))
        q.add((.2, .02, .018), *[moved(ball(.2, .12, .012, cloth()), to(rnd.uniform(-1.5, 1.5), rnd.uniform(-.5, .5), .53)) for _ in range(4)]); q.done()


def tracks():
    """2 m of track along x, its rails at z 0.12. The game lays them round the zoo."""
    m = rust(); q = Fair('zootrack1'); rnd.seed(21); q.add(aged((.34, .3, .26), .4), mound(2.3, 2.1, .1, surface('tarred_gravel'), seed=5, skirt=.3))
    q.add((.3, .22, .15), *[moved(block(-.09, .09, -.78, .78, .02, .1, old())[i], to(x, rnd.uniform(-.04, .04), 0)) for x in (-.8, -.4, 0, .4, .8) for i in range(5)]); q.add((.42, .36, .32), *[g for y in (-.5, .5) for g in (*block(-1.02, 1.02, y - .06, y + .06, .09, .1, m), *block(-1.02, 1.02, y - .025, y + .025, .1, .18, m))]); q.done()
    q = Fair('zoobridge1'); q.add((.3, .22, .15), *[g for x in (-.8, -.4, 0, .4, .8) for g in block(x - .09, x + .09, -.95, .95, -.02, .08, old(), under=True)], *[beam((-1.03, y, -.2), (1.03, y, -.2), .16, .32, old()) for y in (-.6, .6)]); q.add((.42, .36, .32), *[g for y in (-.5, .5) for g in block(-1.02, 1.02, y - .025, y + .025, .08, .16, m)]); q.add((.34, .25, .17), *[beam((-1.03, y, .85), (1.03, y, .85), .06, .08, old()) for y in (-1, 1)], *[beam((0, y, -.1), (0, y, .85), .07, .07, old()) for y in (-1, 1)]); q.done()
    # A frame of posts across the track, 1 m high from the ground up to the bridge. The game makes it as tall as it needs.
    q = Fair('zootrestle1'); q.add((.3, .22, .15), *[beam((0, s * .7, 1), (0, s * 1.25, 0), .24, .24, old()) for s in (-1, 1)], beam((0, -1.05, .5), (0, 1.05, .5), .1, .04, old()), beam((0, -1.2, .06), (0, .8, .94), .08, .04, old()), beam((0, 1.2, .06), (0, -.8, .94), .08, .04, old())); q.done()
    q = Fair('zoocrossplanks1'); q.add((.36, .27, .18), *[g for i in range(6) for g in block(-1.48, 1.48, -.42 + i * .145, -.29 + i * .145, .03, .15 + rnd.random() * .015, old())], *[g for s in (-1, 1) for g in block(-1.48, 1.48, s * .78 - .2, s * .78 + .2, .0, .14, old())]); q.done()


# ---- fences and walls

def fences():
    m = plate(); q = Fair('livefence1'); rnd.seed(31); q.add(aged((.34, .27, .2), .4), *[tube([(x, 0, -.1), (x + rnd.uniform(-.04, .04), 0, 2.05)], (.09, .07), old(), 9) for x in (-1.5, 0)])
    q.add((.62, .6, .54), *[rod([(-1.5, -.1, z), (-.75, -.1, z - .025), (0, -.1, z), (.75, -.1, z - .03), (1.5, -.1, z)], .012, m, 4) for z in (.25, .55, .85, 1.15, 1.45, 1.75)]); q.add((.86, .84, .76), *[moved(ball(.045, .06, .05, m, 8, 5), to(x, -.075, z)) for x in (-1.5, 0) for z in (.25, .55, .85, 1.15, 1.45, 1.75)])
    q.add((.5, .47, .42), *[rod([(-1.5 + i * .3, -.1, .1), (-1.5 + i * .3, -.1, 1.8)], .006, m, 3) for i in range(1, 10) if i != 5]); q.done()
    q = Fair('liveburn1'); q.add((.05, .035, .03), tube([(-.3, 0, .9), (0, -.05, 1.2), (.25, 0, 1.42)], (.12, .16, .1), cloth(), 8), moved(ball(.11, .1, .13, cloth()), to(.32, -.05, 1.55)), *[tube([(.15, -.05, 1.35), (.4 * s, -.12, 1.5), (.62 * s, -.12, 1.74)], (.05, .04, .025), cloth(), 6) for s in (-1, 1)], *[tube([(-.3, 0, .95), (-.36 + s * .12, .08, .5), (-.4 + s * .16, .02, .06)], (.08, .06, .045), cloth(), 6) for s in (-1, 1)]); q.done()
    q = Fair('zoorail1'); q.add(aged(FOREST, .4), *[rod([(x, 0, 0), (x, 0, 1.08)], .03, m, 6) for x in (-1.5, -.02)], *[rod([(-1.5, 0, z), (1.5, 0, z)], .022, m, 5) for z in (.14, 1.05)]); q.add((.34, .38, .34), *[rod([(-1.5 + i * .15, 0, .14), (-1.5 + i * .15, 0, 1.05)], .007, m, 3) for i in range(1, 20)], *[rod([(-1.5, 0, z), (1.5, 0, z)], .006, m, 3) for z in (.36, .58, .8)]); q.done()
    q = Fair('trackgate1'); q.add(aged((.6, .58, .52), .5), *[beam((-1.9, 0, z), (1.9, 0, z), .06, .1, m) for z in (.2, .6, 1.0)], *[beam((x, 0, .2), (x, 0, 1.0), .06, .08, m) for x in (-1.9, 0, 1.9)], beam((-1.9, 0, .2), (0, 0, 1.0), .04, .06, m)); q.add((.6, .06, .04), *[g for x in (-1.2, 1.0) for g in block(x - .3, x + .3, -.05, -.035, .45, .75, m)]); q.done()


def walls():
    m = plate(); rnd.seed(41)
    # 2 m long, 3 m high, 0.36 thick. Tiles below, paint above, and a stain or two.
    for n in (1, 2, 3):
        q = Fair(f'blockwall{n}'); q.add(aged((.62, .66, .52), .5, n * 3, 5), *block(-1.0, 1.0, -.16, .16, 0, 2.94, surface('rough_block_wall'))); q.add(aged((.3, .42, .33), .45, n, 3), *[g for s in (-1, 1) for g in block(-1.0, 1.0, min(s * .16, s * .19), max(s * .16, s * .19), 0, 1.05, surface('rectangular_facade_tiles'))]); q.add(aged((.3, .3, .28), .3), *block(-1.0, 1.0, -.2, .2, 2.94, 3.0, surface('concrete_layers_02')))
        if n == 2: q.add((.2, .025, .02), *[g for s in (-1, 1) for i in range(4) for x in (-.6 + i * .11,) for h in (rnd.uniform(.2, .7),) for g in both(face([(x, s * .2, 1.5 - h), (x + .05, s * .2, 1.5 - h), (x + .07, s * .2, 1.55), (x - .01, s * .2, 1.52)], m))], *[moved(ball(.2, .008, .1, m, 10, 6), to(-.42, s * .195, 1.55)) for s in (-1, 1)])
        if n == 3: q.add((.4, .38, .34), rod([(-1, -.24, 2.5), (1, -.24, 2.5)], .045, m, 7), rod([(-1, .24, 2.3), (1, .24, 2.3)], .035, m, 7)); q.add((.09, .15, .06), *[moved(ball(rnd.uniform(.1, .24), .02, rnd.uniform(.08, .2), surface('curly_teddy_natural', 256), 8, 5), to(rnd.uniform(-.8, .8), s * .17, rnd.uniform(1.2, 2.6))) for s in (-1, 1) for _ in range(3)])
        q.done()
    for n in (1, 2):
        q = Fair(f'adobewall{n}'); rnd.seed(50 + n); k, h = 10, 9; v = []
        for s in (-1, 1): v += [V((-1 + 2 * i / k, s * (.17 + .035 * (perlin.noise(V((i * .9 + n * 7, j * .8, s))) if 0 < i < k else 0) + .05 * (1 - j / h) ** 2), 2.95 * j / h)) for j in range(h + 1) for i in range(k + 1)]
        w = k + 1; f = [(j * w + i, j * w + i + 1, (j + 1) * w + i + 1, (j + 1) * w + i) for j in range(h) for i in range(k)]; o = w * (h + 1); f += [(o + a, o + d, o + c, o + b) for a, b, c, d in f] + [(h * w + i, h * w + i + 1, o + h * w + i + 1, o + h * w + i) for i in range(k)]; g = mesh(v, f, surface('worn_mossy_plasterwall' if n == 1 else 'large_sandstone_blocks_01')); g.shade_smooth()
        q.add(aged((.74, .5, .32), .5, n * 5, 5), g); q.add(aged((.5, .3, .18), .4), *[moved(g, to(0, 0, z)) for z in (0,) for g in block(-1, 1, -.24, .24, 0, .22, surface('large_sandstone_blocks_01'))]); q.done()
    for n in (1, 2):
        # Thick glass in a steel frame. The panes are the game's. 2 is broken: teeth of glass are left in the frame.
        q = Fair(f'glassframe{n}'); rnd.seed(60 + n); c = aged((.14, .17, .15), .3, n, 4); q.add(c, *block(-1, 1, -.17, .17, 0, .5, surface('concrete_layers_02')), *[beam((-1, 0, z), (1, 0, z), .12, .12, m) for z in (.54, 2.94)], beam((-1, 0, .5), (-1, 0, 2.98), .12, .1, m), beam((1, 0, .5), (1, 0, 2.98), .12, .1, m))
        if n == 2:
            for i in range(12): x = -.95 + i * .165; u = rnd.random() < .5; h = rnd.uniform(.15, .6); a, b = (.6, .6 + h) if u else (2.88, 2.88 - h); q.add((.62, .74, .7), *both(mesh([V((x, 0, a)), V((x + .16, 0, a)), V((x + rnd.uniform(0, .16), 0, b))], [(0, 1, 2)], m)))
        q.done()
    q = Fair('cagebars1'); c = aged((.3, .29, .27), .4, 2, 4); q.add(c, *[rod([(-1 + (i + .5) / 6, 0, .1), (-1 + (i + .5) / 6, 0, 2.95)], .022, rust(), 6) for i in range(12)], *[beam((-1, 0, z), (1, 0, z), .07, .07, rust()) for z in (.1, 1.5, 2.94)], beam((-1, 0, 0), (-1, 0, 3), .1, .1, rust()), beam((1, 0, 0), (1, 0, 3), .1, .1, rust())); q.add(aged((.4, .39, .36), .4), *block(-1, 1, -.17, .17, 0, .12, surface('concrete_layers_02'))); q.done()
    q = Fair('cagegate1'); q.add(aged((.5, .34, .08), .5, 4, 4), *[beam((-1, 0, z), (1, 0, z), .08, .1, m) for z in (.12, 1.1, 2.0, 2.86)], *[beam((x, 0, .1), (x, 0, 2.88), .1, .08, m) for x in (-.96, .96)]); q.add((.36, .33, .3), *[rod([(-.96 + i * .16, 0, .1), (-.96 + i * .16, 0, 2.86)], .02, m, 5) for i in range(1, 12)]); q.add((.12, .12, .12), *block(-.16, .16, -.1, .1, 1.1, 1.36, m)); q.done()
    q = Fair('lionbars1'); q.add(aged((.28, .25, .23), .4, 4, 4), *[rod([(-1.85 + i * .24, 0, 0), (-1.85 + i * .24, 0, 2.9)], .032, rust(), 7) for i in range(16)], *[beam((-1.95, 0, z), (1.95, 0, z), .1, .12, rust()) for z in (.3, 1.5, 2.7)]); q.done()
    q = Fair('lionbarsbent1'); rnd.seed(66)
    for i in range(16):
        x = -1.85 + i * .24; k = max(0, 1 - abs(x) / 1.6); q.add(aged((.28, .25, .23), .4, 4, 4), tube([(x, 0, 0), (x * (1 + .5 * k), -.9 * k, .5 + .4 * k), (x * (1 + 1.0 * k), -1.5 * k, 1.2 - .5 * k), (x * (1 + .4 * k), -.5 * k, 2.4), (x, 0, 2.9)], .032, rust(), 7) if i % 5 else rod([(x, 0, 2.1), (x, 0, 2.9)], .032, rust(), 7))
    q.add(aged((.28, .25, .23), .4), beam((-1.95, 0, 2.7), (1.95, 0, 2.7), .1, .12, rust())); q.done()
    # The wall that gives way, 5.4 by 3 m, and what is left of it.
    bricks = surface('worn_brick_wall'); q = Fair('weakwall1'); q.add(aged((.62, .44, .36), .4, 2, 5), *block(-2.7, 2.7, -.2, .2, 0, 3.0, bricks)); rnd.seed(68)
    for a in range(9): p = V((rnd.uniform(-.3, .3), -.215, 1.35)); d = tau * a / 9; pts = [p]; [pts.append(pts[-1] + V((math.cos(d + rnd.uniform(-.5, .5)), 0, math.sin(d + rnd.uniform(-.5, .5)))) * .42) for _ in range(3)]; q.add((.05, .04, .035), *[beam(u, v, .02, .05 - .012 * i, m) for i, (u, v) in enumerate(zip(pts, pts[1:]))])
    q.add((.1, .07, .06), *[moved(g, to(rnd.uniform(-1.4, 1.4), 0, rnd.uniform(.4, 2.3))) for _ in range(9) for g in block(-.13, .13, -.215, -.19, -.04, .04, bricks)]); q.done()
    q = Fair('weakrubble1'); rnd.seed(69); q.add(aged((.62, .44, .36), .4, 2, 5), *block(-2.7, -2.2, -.2, .2, 0, 2.4, bricks), *block(2.3, 2.7, -.2, .2, 0, 2.8, bricks), *block(-2.2, -1.9, -.2, .2, 0, 1.1, bricks), *block(2.05, 2.3, -.2, .2, 0, .9, bricks)); q.add((.56, .4, .33), *[moved(lump(rnd.uniform(.2, .6), rnd.uniform(.2, .5), rnd.uniform(.12, .32), bricks), to(rnd.uniform(-2.2, 2.2), rnd.uniform(-1.5, 2.6), .08) @ turn(rnd.uniform(0, 360))) for _ in range(46)]); q.done()


def dome():
    """What stands round the aviary, 2.1 m of it along x, its outside at +y, and an arch over the way in."""
    m = plate(); q = Fair('domewall1'); rnd.seed(71); q.add(aged((.5, .48, .42), .5, 2, 2), *block(-1.07, 1.07, -.2, .2, 0, .72, surface('mossy_brick'))); q.add(aged((.4, .39, .36), .4), *block(-1.07, 1.07, -.26, .26, .72, .8, surface('concrete_layers_02'))); q.add(aged((.24, .32, .27), .4), *[rod([(-1 + i * .2, 0, .8), (-1 + i * .2, 0, 1.42)], .012, m, 4) for i in range(11)], rod([(-1.06, 0, 1.42), (1.06, 0, 1.42)], .03, m, 6)); q.done()


# ---- the plains

def plains():
    bark = surface('bark_brown_02')
    for n in (1, 2):
        q = Fair(f'acacia{n}'); rnd.seed(80 + n); dead = n == 2; g = [tube([(0, 0, -.1), (.12, .05, 1.1), (.05, -.05, 2.2)], (.34, .25, .21), bark, 11)]; tips = []
        for i in range(5):
            a = tau * i / 5 + rnd.uniform(-.3, .3); r = rnd.uniform(1.5, 2.3); p = (math.cos(a) * r, math.sin(a) * r, 3.7 + rnd.uniform(-.2, .3)); g.append(tube([(.05, -.05, 2.05), (math.cos(a) * r * .4, math.sin(a) * r * .4, 2.9), p], (.15, .1, .05), bark, 7)); tips.append(p)
            for _ in range(3): e = V(p) + V((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(.1, .5))); g.append(tube([V(p) * .8 + V((0, 0, .74)), e], (.05, .018), bark, 5)); tips.append(tuple(e))
        q.add((.6, .5, .4), *g)
        if not dead:
            crown = piece('island_tree_02', tris=300, leaves=1500)
            for x, y, z in tips[::3]: q.put(crown, x, y, z - .9, rnd.uniform(0, 360), scale_to(crown, 2.5, 2.5, 1.35), (.62, .6, .34))
        else: q.put(small('dry_branches_medium_01', 500), .8, -.7, 0, 40, 1.4)
        q.done()
    def spire(x, y, r, h, seed):
        # Mud, brought up mouthful by mouthful: ribs that run up, holes, and a leaning tip.
        g = ball(1, 1, 1, soil, 26, 22)
        for v in g.vertices:
            p = v.co; up = max(0, min(1, p.z * .5 + .5)); a = math.atan2(p.y, p.x); w = (1 - up ** 1.5) * 1.05 + .13
            k = 1 + .28 * math.sin(a * 5 + seed + up * 3) * (1 - up * .4) + .75 * perlin.noise(V((p.x * 2.4 + seed, p.y * 2.4, p.z * 3.2))) + .3 * perlin.noise(V((p.x * 7, p.y * 7 + seed, p.z * 8)))
            c, n = math.cos(a), math.sin(a); v.co = (x + c * r * w * k + up * up * .22 * math.sin(seed), y + n * r * w * k + up * up * .2 * math.cos(seed), up * h * (1 + .12 * perlin.noise(V((p.x * 3, p.y * 3, seed)))) - .04)
        return g
    q = Fair('termites1'); rnd.seed(85); soil = surface('park_dirt'); q.add(aged((.40, .27, .185), .6, 3, 6), *[spire(*k) for k in ((0, 0, .5, 1.95, 1), (.42, .2, .34, 1.25, 2.2), (-.42, .12, .32, 1.0, 3.7), (-.08, -.42, .32, .8, 5), (.34, -.34, .24, .62, 6.1))]); g = q.parts[-1]['p']['parts']
    for me in g:
        for v in me.vertices: v.co += v.normal * perlin.noise(v.co * 3.1) * .12
    q.done()
    q = Fair('haybale1'); q.add((.66, .53, .26), *block(-.72, .72, -.5, .5, 0, .72, surface('withered_grass'), 1.2)); q.add((.2, .2, .22), *[beam((x, -.51, .36), (x, .51, .36), .012, .74, cloth()) for x in (-.35, .35)]); q.done()
    q = Fair('haystack1'); rnd.seed(87); hay = surface('withered_grass'); q.add((.68, .54, .27), *[moved(m_, to(x, y, z) @ turn(rnd.uniform(-5, 5))) for z in (0, .7, 1.4) for x in ((-1.05, 0, 1.05) if z < 1.4 else (-.4, .6)) for y in (-.52, .52) for m_ in block(-.51, .51, -.48, .48, 0, .68, hay, 1.2)]); q.done()
    q = Fair('trough1'); tin = surface('worn_corrugated_iron'); q.add((.5, .47, .42), *block(-1.25, 1.25, -.45, -.4, .1, .6, tin), *block(-1.25, 1.25, .4, .45, .1, .6, tin), *block(-1.25, -1.2, -.4, .4, .1, .6, tin), *block(1.2, 1.25, -.4, .4, .1, .6, tin)); q.add((.05, .06, .035), face([(-1.2, -.4, .46), (1.2, -.4, .46), (1.2, .4, .46), (-1.2, .4, .46)], plate())); q.add((.3, .22, .15), *[beam((x, -.5, .05), (x, .5, .05), .12, .1, old()) for x in (-1, 1)]); q.done()
    for n in (1, 2):
        # Ribs, a spine and what the flies have left on them.
        q = Fair(f'carcass{n}'); rnd.seed(90 + n); c = plate(); bone = aged(BONE, .4, n, 1); s = 1 if n == 1 else .8; q.add(bone, tube([(-1.1, 0, .34), (-.4, 0, .46), (.4, 0, .44), (.95, .06, .3)], (.05, .06, .06, .04), c, 7)); q.add(bone, *[tube([(x, 0, .44), (x, e * .42 * k, .42), (x + .04, e * .5 * k, .16), (x + .06, e * .34 * k, .02)], (.024, .026, .022, .014), c, 5) for x in np.arange(-.7, .6, .17) for k in (math.sin((x + 1.1) * 1.6) * .5 + .62,) for e in (-1, 1) if rnd.random() > .16])
        q.add((.24, .035, .025), moved(ball(.62, .4, .16, cloth(), 12, 7), to(-.15, .05, .14)), *[tube([(rnd.uniform(-.6, .4), rnd.uniform(-.3, .3), .2), (rnd.uniform(-.8, .6), rnd.uniform(-.7, .7), .03)], .035, cloth(), 5) for _ in range(6)]); q.add((.32, .24, .15), *both(drape((-.9, .5, .02), (.5, .62, .02), (.4, .1, .46), (-.8, .1, .46), 7, 3, cloth(), .06, .05, .2, seed=n)))
        q.add(bone, moved(ball(.2, .13, .14, c, 11, 8), to(1.12, .1, .17)), moved(ball(.2, .075, .08, c, 9, 7), to(1.34, .12, .1)), *[tube([(1.06, .1 + e * .1, .26), (1.0, .1 + e * .36, .4), (1.12, .1 + e * .5, .66)], (.035, .025, .006), c, 6) for e in (-1, 1)]); blood(q, 2.6, 1.6, 4); q.done()
    # An open safari truck, striped like a zebra, 5.2 by 2.1 m.
    q = Fair('safaritruck1'); rnd.seed(95); m = plate(); c = aged((.72, .66, .5), .45, 3, 3); q.add(c, *block(-2.5, 1.0, -.95, .95, .62, 1.12, m), *block(1.0, 2.5, -.88, .88, .62, 1.22, m), *block(.92, 1.0, -.92, .92, 1.12, 1.5, m)); q.add(DARK, *block(-2.4, 2.4, -.6, .6, .38, .62, m), *block(2.5, 2.6, -.9, .9, .5, .72, m))
    q.add((.06, .055, .05), *[moved(face([(0, 0, 0), (.16, 0, 0), (.3, 0, .24), (.2, 0, .48), (.04, 0, .48), (.12, 0, .24)], m), to(-2.4 + i * .42, -.958, .63)) for i in range(11) if not 7 < i < 9], *[moved(face([(0, 0, 0), (.16, 0, 0), (.3, 0, .24), (.2, 0, .48), (.04, 0, .48), (.12, 0, .24)], m), to(-2.4 + i * .42 + .3, .958, .63) @ turn(180)) for i in range(11)], *[moved(face([(0, -.8, 0), (.14, -.8, 0), (.24, 0, 0), (.14, .8, 0), (0, .8, 0), (.1, 0, 0)], m), to(1.15 + i * .36, 0, 1.226)) for i in range(4)])
    tyre = small('old_tyre', 420); [q.put(tyre, x, y, .4, 0, scale_to(tyre, .8, .8), (.5, .5, .5), (90, 0)) if tyre['size'][2] < tyre['size'][0] * .6 else q.put(tyre, x, y, 0, 0, scale_to(tyre, z=.8), (.5, .5, .5)) for x in (-1.6, 1.65) for y in (-.86, .86)]
    q.add(DARK, *[beam((x, y, 1.1), (x, y, 2.35), .06, .06, m) for x in (-2.4, -.8, .9) for y in (-.88, .88)]); q.add(aged((.5, .47, .36), .5, 5, 5), *both(drape((-2.5, -.98, 2.35), (.95, -.98, 2.32), (.95, .98, 2.32), (-2.5, .98, 2.35), 8, 5, cloth(), .12, .02))); q.add((.2, .14, .09), *[g for x in (-1.9, -1.0, .1) for g in (*block(x - .22, x + .22, -.8, .8, 1.12, 1.38, cloth()), *block(x - .3, x - .2, -.8, .8, 1.38, 1.85, cloth()))])
    q.add((.62, .64, .62), beam((.93, -.86, 2.05), (.93, .86, 2.05), .04, .04, m)); q.add((.7, .68, .55), *[moved(rod([(0, 0, 0), (.05, 0, 0)], .13, m, 14), to(2.5, y, .98)) for y in (-.6, .6)]); q.add((.24, .03, .024), *[moved(ball(.3, .02, .2, m, 10, 6), to(rnd.uniform(-2, .6), s * .96, .9)) for s in (-1, 1)], moved(ball(.34, .3, .015, m, 10, 6), to(1.8, .1, 1.232))); q.done()
    q = Fair('zoogenerator1'); m = plate(); c = aged((.62, .44, .06), .5, 4, 2); q.add((.4, .39, .36), *block(-1.4, 1.4, -.75, .75, 0, .14, surface('concrete_layers_02'))); q.add(c, *block(-1.25, .75, -.55, .55, .14, 1.5, m)); q.add(DARK, *[beam((-1.1 + i * .16, -.56, .9), (-1.1 + i * .16, -.56, 1.35), .05, .02, m) for i in range(7)], *block(.1, .65, -.58, -.54, .75, 1.4, m), rod([(-.8, .1, 1.5), (-.8, .1, 1.95), (-.62, .1, 2.02)], .06, m, 8)); b = piece('power_box_01', 'power_box_01_box', tris=900); q.put(b, 1.05, .05, .14, 0, scale_to(b, z=1.35), (.85, .84, .78))
    q.add((.04, .04, .045), *[tube([(1.05, .2, .3), (1.3, .5 + i * .06, .05), (1.4, .75, .02)], .03, m, 6) for i in range(3)]); q.done()


def signs():
    m = plate(); post = lambda x, h: tube([(x, 0, -.05), (x + .03, 0, h)], (.085, .07), old(), 9); brown = (.4, .27, .16)
    q = Fair('zoosign1'); q.add(brown, post(0, 2.5)); q.add(aged((.3, .2, .12), .3), *[g for z, s in ((2.05, 1), (1.68, -1), (1.31, 1)) for g in block(-.75 + s * .2, .75 + s * .2, -.13, -.09, z - .15, z + .15, old())]); q.done()
    q = Fair('zooboard1'); q.add(brown, post(-1.2, 2.4), post(1.2, 2.4)); q.add(aged((.3, .2, .12), .3), *block(-1.25, 1.25, -.05, .05, .75, 2.15, old())); q.add((.32, .3, .27), *[face(p, surface('grey_roof_01')) for p in ([(-1.5, -.45, 2.35), (1.5, -.45, 2.35), (1.5, 0, 2.65), (-1.5, 0, 2.65)], [(1.5, .45, 2.35), (-1.5, .45, 2.35), (-1.5, 0, 2.65), (1.5, 0, 2.65)])]); q.done()
    q = Fair('zoocrossing1'); q.add(aged((.7, .7, .66), .4, 2, 3), rod([(0, 0, 0), (0, 0, 2.7)], .055, m, 9)); q.add(aged((.82, .8, .72), .3, 1, 9), *[moved(b, to(0, -.08, 2.45) @ ry(a)) for a in (45, -45) for b in block(-.62, .62, -.015, .015, -.09, .09, m)]); q.add(DARK, beam((-.42, -.05, 1.85), (.42, -.05, 1.85), .05, .06, m), *[moved(rod([(0, -.05, 0), (0, .02, 0)], .17, m, 16), to(x, -.07, 1.85)) for x in (-.34, .34)]); q.done()
    q = Fair('zoolamp1'); q.add(aged(FOREST, .4, 2, 4), rod([(0, 0, 0), (0, 0, 3.4), (0, -.2, 3.72), (0, -.62, 3.78)], .055, m, 8)); q.turned(aged(FOREST, .4), 0, 0, [(0, .16), (.35, .13), (.42, .07)], 12); q.add(aged(FOREST, .3), moved(ball(.26, .26, .12, m, 14, 6), to(0, -.62, 3.76))); q.done()
    q = Fair('cagebox1'); q.add((.4, .4, .38), rod([(0, .02, 0), (0, .02, 1.0)], .045, m, 7)); q.add(aged((.72, .5, .05), .4, 2, 3), *block(-.23, .23, -.12, .14, .95, 1.6, m)); q.add((.04, .04, .04), *block(-.17, .17, -.14, -.12, 1.0, 1.55, m)); q.add((.55, .05, .03), rod([(.0, -.15, 1.2), (.0, -.28, 1.38)], .022, m, 6), moved(ball(.05, .05, .05, m), to(0, -.3, 1.42))); q.done()


def furniture():
    m = plate(); rnd.seed(120)
    q = Fair('zookiosk1'); q.paint((.16, .3, .18), (-1.5, 1.5, .9, 1.0, 0, 2.3), (-1.5, -1.4, -1.0, .9, 0, 2.3), (1.4, 1.5, -1.0, .9, 0, 2.3), (-1.5, 1.5, -1.05, -.95, 0, 1.0)); q.add((.5, .38, .24), *block(-1.6, 1.6, -1.3, -.8, 1.0, 1.06, planks())); q.add((.62, .5, .26), *[face(p, surface('withered_grass'), 1.2) for p in ([(-2, -1.6, 2.2), (2, -1.6, 2.2), (1.0, 0, 3.0), (-1.0, 0, 3.0)], [(2, 1.5, 2.2), (-2, 1.5, 2.2), (-1.0, 0, 3.0), (1.0, 0, 3.0)], [(2, -1.6, 2.2), (2, 1.5, 2.2), (1.0, 0, 3.0)], [(-2, 1.5, 2.2), (-2, -1.6, 2.2), (-1.0, 0, 3.0)])]); [q.teddy(-1.1 + i * .5, -1.05, 1.06, .55, rnd.uniform(-20, 20), t, low=True) for i, t in enumerate(((.62, .42, .24), (.55, .55, .55), (.75, .6, .3), (.1, .1, .1), (.62, .42, .24)))]; q.done()
    q = Fair('zoobench1'); q.add(aged((.4, .26, .14), .4), *[beam((-.92, y, z), (.92, y, z), w, h, planks()) for y, z, w, h in ((-.24, .45, .12, .04), (-.1, .46, .12, .04), (.04, .46, .12, .04), (.2, .64, .04, .12), (.24, .82, .04, .12))]); q.add(aged(FOREST), *[g for x in (-.75, .75) for g in (beam((x, -.24, 0), (x, -.24, .44), .06, .06, m), beam((x, .14, 0), (x, .26, .9), .06, .06, m), beam((x, -.26, .42), (x, .16, .42), .05, .05, m))]); q.done()
    q = Fair('zoobin1'); q.turned(aged(FOREST, .4), 0, 0, [(0, .3), (.8, .34), (.86, .36), (.88, .2), (.7, .18)], 14); q.put(small('trashbag', 300), .05, 0, .5, 0, .6); [q.put(small('can_rusted', 90), rnd.uniform(-.6, .6), rnd.uniform(-.6, .2), 0, rnd.uniform(0, 360)) for _ in range(4)]; q.done()
    q = Fair('stroller1'); q.add(DARK, *[moved(g, to(x, y, .11)) for x in (-.32, .3) for y in (-.24, .24) for g in wheel(.11, .04, 10)], *[tube([(-.32, y, .12), (.0, y, .5), (.42, y, .98)], .014, m, 5) for y in (-.22, .22)], *[tube([(.3, y, .12), (-.05, y, .52)], .014, m, 5) for y in (-.22, .22)], rod([(.42, -.24, .98), (.42, .24, .98)], .018, m, 6)); q.add((.2, .3, .42), *both(drape((-.4, -.2, .42), (-.4, .2, .42), (.18, .2, .36), (.18, -.2, .36), 3, 4, cloth(), .08)), *both(drape((.18, -.2, .36), (.18, .2, .36), (.32, .2, .82), (.32, -.2, .82), 3, 4, cloth(), .02)), *both(drape((.32, -.22, .82), (.32, .22, .82), (-.12, .22, .94), (-.12, -.22, .94), 3, 4, cloth(), -.05))); q.add((.2, .02, .018), moved(ball(.14, .12, .02, cloth()), to(-.05, 0, .37))); q.teddy(-.62, -.3, 0, .4, 40, (.6, .55, .5), (80, 0), True); q.done()
    q = Fair('keepercart1'); c = aged((.5, .52, .42), .45, 3, 2); q.add(c, *block(-1.3, .2, -.62, .62, .4, .52, m), *block(-1.3, .2, -.64, -.6, .52, .85, m), *block(-1.3, .2, .6, .64, .52, .85, m), *block(-1.32, -1.28, -.62, .62, .52, .85, m), *block(.3, 1.3, -.6, .6, .36, .7, m)); q.add(DARK, *[moved(g, to(x, y, .24)) for x in (-.85, .95) for y in (-.6, .6) for g in wheel(.24, .16, 14)], *[beam((x, y, .7), (x, y, 1.85), .04, .04, m) for x in (.28, 1.2) for y in (-.56, .56)], *block(.35, .8, -.5, .5, .7, .86, cloth())); q.add(c, *block(.2, 1.3, -.64, .64, 1.85, 1.9, m)); q.add((.34, .05, .04), *[moved(ball(rnd.uniform(.1, .2), .12, .09, cloth(), 8, 6), to(rnd.uniform(-1.1, 0), rnd.uniform(-.4, .4), .62)) for _ in range(9)]); b = small('wooden_bucket_01', 260); q.put(b, -.1, .3, .52, 0, .8); q.done()
    q = Fair('feedbarrow1'); q.add(aged((.1, .28, .2), .4), *both(drape((-.55, -.32, .72), (.5, -.32, .72), (.3, 0, .32), (-.35, 0, .32), 3, 3, m)), *both(drape((.5, .32, .72), (-.55, .32, .72), (-.35, 0, .32), (.3, 0, .32), 3, 3, m))); q.add((.36, .05, .04), *[moved(ball(.16, .13, .1, cloth(), 8, 6), to(-.35 + i * .17, rnd.uniform(-.1, .1), .62)) for i in range(5)]); q.add(DARK, *[moved(g, to(.52, 0, .17)) for g in wheel(.17, .07, 12)], *[tube([(.5, y * .4, .17), (-.4, y, .5), (-.95, y, .62)], .018, m, 5) for y in (-.28, .28)], *[rod([(-.4, y, .48), (-.45, y, 0)], .016, m, 4) for y in (-.26, .26)]); q.done()


def primates():
    m = plate(); rope = lambda pts, r=.03: tube(pts, r, surface('rough_linen', 256), 6); trunk = surface('bark_brown_02'); log = (.52, .42, .33)
    q = Fair('climbframe1'); rnd.seed(140); P = [(-2.1, -1.4), (2.1, -1.4), (2.1, 1.4), (-2.1, 1.4)]; q.add(log, *[tube([(x, y, -.1), (x * .97, y * .97, 3.7 + rnd.uniform(-.2, .3))], (.13, .1), trunk, 9) for x, y in P], *[tube([(*P[i], 3.1 + .15 * (i % 2)), (*P[(i + 1) % 4], 3.0)], (.085, .075), trunk, 8) for i in range(4)], tube([(-2.1, -1.4, 1.4), (0, 0, 2.3), (2.1, 1.4, 3.05)], (.09, .08, .07), trunk, 8))
    q.add((.46, .37, .26), *block(-1.2, .9, -.6, .8, 3.08, 3.15, old(), under=True)); q.add((.55, .45, .3), rope([(-2, -1.3, 3.1), (-1.2, -1.45, 2.3), (-.2, -1.45, 2.0), (1, -1.42, 2.4), (2, -1.3, 3.0)]), rope([(.4, .4, 3.1), (.45, .42, 1.6), (.4, .4, .7)]), rope([(-1.2, 1.35, 3.0), (-1.15, 1.3, 1.2)]), *[rope([(-2 + i * .5, 1.38, 3.05), (-1.9 + i * .5, 1.4, 1.5)], .014) for i in range(8)], *[rope([(-2, 1.4, 1.5 + i * .4), (1.6, 1.4, 1.5 + i * .4)], .014) for i in range(4)])
    t = small('old_tyre', 420); q.put(t, .4, .1, .35, 90, scale_to(t, z=.62) if t['size'][2] > t['size'][0] * .6 else .9, (.5, .5, .5), (0, 0) if t['size'][2] > t['size'][0] * .6 else (90, 0)); q.add((.24, .03, .02), moved(ball(.4, .3, .015, m, 10, 6), to(-.3, 0, 3.16))); q.done()
    q = Fair('tirepile1'); t = small('old_tyre', 420); flat = (0, 0) if t['size'][2] < t['size'][0] * .6 else (90, 0); low = .2; [q.put(t, x, y, z + (0 if flat == (0, 0) else .3), rnd.uniform(0, 360), .9, (.55, .52, .5), flat) for x, y, z in ((-.35, -.1, 0), (.4, .15, 0), (-.3, -.05, low), (.1, .1, low * 2))]; q.done()
    q = Fair('glassshards1'); rnd.seed(145); q.add((.6, .74, .7), *[moved(g, to(rnd.gauss(0, .5), rnd.gauss(0, .36), .012 + rnd.random() * .02) @ turn(rnd.uniform(0, 360)) @ rx(rnd.uniform(-9, 9))) for _ in range(60) for s in (rnd.uniform(.05, .24),) for g in both(mesh([V((0, 0, 0)), V((s, s * .2, 0)), V((s * .3, s * rnd.uniform(.4, 1), 0))], [(0, 1, 2)], m))]); blood(q, 1.2, .9, 2, .008); q.done()


def reptiles():
    m = plate(); fern = piece('fern_02', tris=500, size=256, leaves=500)
    for n in (1, 2):
        # 3 by 1.3 m: a stone base, sand and dead branches behind glass, whose pane is the game's. 2 is broken.
        q = Fair(f'terrarium{n}'); rnd.seed(150 + n); q.add(aged((.6, .4, .26), .5, n, 3), *block(-1.5, 1.5, -.62, .62, 0, .8, surface('large_sandstone_blocks_01')), *block(-1.5, 1.5, .5, .62, .8, 2.3, surface('worn_mossy_plasterwall'))); q.add(aged((.13, .13, .12), .3), *[beam((x, y, .8), (x, y, 2.3), .07, .07, m) for x in (-1.47, 1.47) for y in (-.59, .56)], *[beam((-1.5, y, z), (1.5, y, z), .07, .07, m) for y in (-.59, .56) for z in (.82, 2.3)], *block(-1.5, 1.5, -.62, .62, 2.3, 2.42, m)); q.add(SAND, face([(-1.45, -.55, .86), (1.45, -.55, .86), (1.45, .5, 1.0), (-1.45, .5, 1.0)], surface('playground_sand')))
        d = small('dry_branches_medium_01', 500); q.put(d, -.4, .1, .9, 20, scale_to(d, 1.6), (.8, .7, .55)); q.put(fern, .9, .15, .92, 0, .5, (.6, .62, .36)); q.add((.42, .36, .3), moved(lump(.6, .5, .4, surface('low_tide_rocks')), to(.35, .1, 1.0)))
        if n == 2: q.add((.6, .74, .7), *[g for i in range(16) for x in (-1.4 + i * .175,) for h in (rnd.uniform(.1, .6),) for g in both(mesh([V((x, -.59, .86)), V((x + .17, -.59, .86)), V((x + rnd.uniform(0, .17), -.59, .86 + h))], [(0, 1, 2)], m))])
        q.done()
    q = Fair('heatlamp1'); q.add(DARK, rod([(0, .1, 0), (0, .1, 2.35), (0, -.1, 2.6), (0, -.4, 2.6)], .03, m, 6), moved(rod([(0, 0, 0), (0, 0, .04)], .2, m, 12), to(0, .1, 0))); q.turned((.42, .16, .1), 0, -.42, [(2.3, .24), (2.5, .16), (2.62, .06), (2.62, 0)], 14); q.done()
    q = Fair('vineplanter1'); rnd.seed(155); q.add(aged((.5, .34, .22), .5, 2, 2), *block(-1.3, 1.3, -.6, -.45, 0, .5, surface('mossy_cobblestone')), *block(-1.3, 1.3, .45, .6, 0, .5, surface('mossy_cobblestone')), *block(-1.3, -1.15, -.45, .45, 0, .5, surface('mossy_cobblestone')), *block(1.15, 1.3, -.45, .45, 0, .5, surface('mossy_cobblestone'))); q.add((.3, .22, .15), face([(-1.15, -.45, .42), (1.15, -.45, .42), (1.15, .45, .42), (-1.15, .45, .42)], surface('park_dirt')))
    sh = piece('shrub_03', tris=500, size=256, leaves=700); [q.put(fern, x, rnd.uniform(-.2, .2), .38, rnd.uniform(0, 360), rnd.uniform(.7, 1.1), (.5, .55, .28)) for x in (-.9, -.3, .4, .95)]; q.put(sh, 0, .1, .38, 0, scale_to(sh, z=.9), (.55, .55, .32)); q.done()


def aviary():
    q = Fair('birdtree1'); rnd.seed(160); a = piece('dead_tree_trunk', tris=1200); bark = surface('bark_brown_02'); g = [tube([(0, 0, -.1), (.2, .1, 1.6), (0, -.1, 3.3), (.25, 0, 4.6)], (.5, .36, .27, .14), bark, 12)]
    for i in range(9):
        z, t, r = rnd.uniform(2.2, 4.4), tau * i / 9 + rnd.random(), rnd.uniform(1.3, 2.6); e = V((math.cos(t) * r, math.sin(t) * r, z + rnd.uniform(.3, 1.1))); g.append(tube([(.08, 0, z), (e.x * .5, e.y * .5, z + .5), e], (.13, .08, .03), bark, 7)); g += [tube([e * .7 + V((0, 0, z * .28)), e + V((rnd.uniform(-.7, .7), rnd.uniform(-.7, .7), rnd.uniform(0, .6)))], (.04, .012), bark, 5) for _ in range(2)]
    q.add((.55, .5, .44), *g); q.add((.8, .78, .7), *[moved(ball(.09, .07, .012, plate()), to(rnd.uniform(-1.4, 1.4), rnd.uniform(-1.4, 1.4), .01)) for _ in range(26)], *[g for i in range(6) for g in both(moved(face([(0, 0, 0), (.07, 0, .3), (0, 0, .9), (-.05, 0, .3)], cloth()), to(rnd.uniform(-.2, .2), -.42, 1.2 + rnd.random()) @ ry(180)))])
    q.add((.42, .34, .22), *[moved(ball(.42, .42, .16, surface('withered_grass'), 12, 6), to(.15, 0, 4.55))]); q.done()
    q = Fair('birdbath1'); q.turned(aged((.56, .54, .48), .5, 1, 2), 0, 0, [(0, 1.6), (.42, 1.62), (.46, 1.7), (.5, 1.66), (.48, 1.45), (.3, 1.4)], 28, surface('concrete_layers_02')); q.turned((.05, .07, .045), 0, 0, [(.36, 1.45), (.361, 0)], 28); q.turned(aged((.56, .54, .48), .5, 1, 3), 0, 0, [(.3, .28), (1.0, .18), (1.2, .5), (1.3, .72), (1.26, .6), (1.22, 0)], 20, surface('concrete_layers_02')); q.done()
    q = Fair('perchpole1'); q.add((.45, .36, .27), tube([(0, 0, -.1), (.04, 0, 3.0)], (.11, .08), old(), 9), tube([(-.8, 0, 2.7), (.85, .05, 2.86)], .05, old(), 7), tube([(0, -.6, 2.2), (0, .6, 2.3)], .045, old(), 7)); q.add((.55, .45, .3), tube([(.7, .04, 2.84), (.72, .04, 1.9)], .012, cloth(), 5)); q.add((.4, .06, .05), moved(ball(.1, .09, .2, cloth(), 9, 7), to(.72, .04, 1.75))); q.done()


def polar():
    """Icebergs of painted plaster on wire mesh. Where it has cracked off, the mesh shows."""
    ice = surface('worn_plaster_wall')
    for n in (1, 2):
        q = Fair(f'iceberg{n}'); rnd.seed(170 + n); tint = lambda x, y, z: tuple(min(1, c * (.72 + .1 * z + .22 * perlin.noise(V((x * 1.3, y * 1.3, z * 1.7 + n))))) * (1 if z > .25 else .6) for c in ICE)
        for x, y, w, d, h in (((-1.1, .1, 2.4, 2.6, 2.5), (.9, .3, 2.6, 2.4, 3.4), (.1, -.8, 2.8, 1.5, 1.5)) if n == 1 else ((-.9, .3, 2.8, 2.4, 3.1), (1.2, 0, 2.4, 2.6, 1.9), (0, -.9, 3.0, 1.4, 1.1))): q.add(tint, moved(lump(w * 1.35, d * 1.3, h * 1.5, ice), to(x, y, h * .3) @ turn(rnd.uniform(-20, 20))))
        q.add((.32, .24, .18), *[rod([(-.3 + i * .12, -1.62 + i * .02, .5), (-.25 + i * .12, -1.5, 1.1)], .008, plate(), 3) for i in range(6)]); q.done()
    q = Fair('iceblock1'); rnd.seed(175); q.add(lambda x, y, z: tuple(c * (.6 + .3 * z) for c in ICE), *[moved(lump(w, w * .8, h, ice), to(x, y, h * .3) @ turn(t)) for x, y, w, h, t in ((-.4, 0, 1.3, .9, 10), (.5, .2, 1.1, .7, 50), (.2, -.4, .8, .5, 80))]); q.done()
    q = Fair('fishcrate1'); c = small('plastic_crate_01', 300); q.put(c, -.1, .1, 0, 12, scale_to(c, .8)); q.put(c, .1, .05, .32, -8, scale_to(c, .8)); fish = lambda: tube([(-.17, 0, 0), (-.05, 0, .01), (.08, 0, 0), (.17, 0, 0), (.24, 0, .0)], (.012, .045, .035, .012, .045), plate(), 8); rnd.seed(176); q.add((.42, .48, .52), *[moved(fish(), to(rnd.uniform(-.3, .3), rnd.uniform(-.2, .3), .62 + rnd.random() * .06) @ turn(rnd.uniform(0, 360))) for _ in range(9)], *[moved(fish(), to(rnd.uniform(-.6, .6), rnd.uniform(-.6, -.3), .04) @ turn(rnd.uniform(0, 360))) for _ in range(5)]); q.done()


PIECES = dict(engine=engine, cars=cars, tracks=tracks, fences=fences, walls=walls, dome=dome, plains=plains, signs=signs, furniture=furniture, primates=primates, reptiles=reptiles, aviary=aviary, polar=polar)

if __name__ == '__main__':
    bpy.ops.wm.read_factory_settings(use_empty=True)
    plate()
    only = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else None
    wrong = []
    for name, make in PIECES.items():
        if only and name not in only: continue
        print('ZG', name, flush=True)
        try: make()
        except Exception: import traceback; traceback.print_exc(); wrong.append(name)
    if wrong: sys.exit('ZG wrong: ' + ' '.join(wrong))
    print('ZG made', len(scans.made), flush=True); [bpy.data.objects.remove(o, do_unlink=True) for o in list(bpy.data.objects)]; scans.export('zoo')
