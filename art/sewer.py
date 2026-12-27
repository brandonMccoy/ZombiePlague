"""Builds the sewer of level 5: walls, kerbs, blockades, the cockroaches' nest and everything that lies about. See src/assets/sewer.ts, which lays them out.

    blender --background --python art/sewer.py

Needs art/library (art/fetch.py) and art/people.blend. Writes src/assets/models/sewer.glb and sewer/NN.webp.
x runs along the front, which faces -y, and z is up. Walls have their face at y = 0, and so has whatever hangs on them.
"""
import math, os, sys
import bpy, numpy as np
from mathutils import Matrix, Vector as V, noise as perlin

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
import scans
from scans import scale_to
from blockers import bodies, hull, lump, mesh, mound, rnd, rod, rubble, surface
from town import Place, beam, block, face, lathe, moved, small

HIGH, LOW = 4.0, .5  # Walls away from the camera, and those between it and the floor. The same in src/assets/sewer.ts.
SLIME, ROT, FAT = (.34, .4, .14), (.3, .22, .13), (.86, .78, .55)
n1 = lambda x, y, z, k=1.0: perlin.noise(V((x * k, y * k, z * k)))
mix = lambda a, b, k: tuple(p + (q - p) * min(1, max(0, k)) for p, q in zip(a, b))
turn = lambda x, y, z, rx=0, ry=0, rz=0: Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.radians(rz), 4, 'Z') @ Matrix.Rotation(math.radians(ry), 4, 'Y') @ Matrix.Rotation(math.radians(rx), 4, 'X')


def grim(tint, seed=0.0, foot=1.4):
    """Black and slimy near the floor, with long streaks coming down."""
    def f(x, y, z):
        k = min(1, max(0, z / foot)); streak = max(0, n1(x * 3.1 + seed, y * 3.1, z * .35) + .12); c = mix(tuple(t * (.42 + .58 * k) for t in tint), SLIME, streak * 1.5 * (1 - z / 6)); s = .8 + .5 * n1(x + seed, y, z, .9)
        return tuple(min(1, max(.02, v * s)) for v in c)
    return f


def plain(c, k=.35, by=2.0): return lambda x, y, z: tuple(min(1, max(.02, v * (1 + k * n1(x + 7, y, z, by)))) for v in c)
def drips(q, x0, x1, y, top, n, tint=SLIME, most=.8):
    """Slime hanging from an edge."""
    for _ in range(n): x, l, w = rnd.uniform(x0, x1), rnd.uniform(.12, most), rnd.uniform(.012, .035); q.add(tint, rod([(x, y, top + .02), (x + rnd.uniform(-.02, .02), y - .015, top - l * .6), (x, y - .01, top - l)], w, surface('concrete_moss', 256), 5))


# ---- walls

def walls():
    """Lengths of 2 m, whose pictures run on from one to the next. The vault above has fallen in, or so the camera likes to think."""
    old, moss, stone, iron = surface('mixed_brick_wall'), surface('mossy_brick'), surface('concrete_layers_02'), surface('rusty_metal_02', 256)
    for n in range(1, 5):
        q = Place(f'sewerwall{n}'); rnd.seed(600 + n)
        def bend(p):
            edge = 1 - abs(p.x) ** 4; lean = max(0, (p.z - 2.5) / 1.5) ** 2 * .42; return V((p.x, -lean - .05 * edge * (n1(p.x * 1.3 + n * 9, 0, p.z * 1.1) + .2), p.z))
        gone = {2: [(.55, 1.45, 1.2, 1.85)], 4: [(1.1, .85, 1.5, 1.2)]}.get(n, [])
        coat = lambda x, y, z: tuple(c * (.4 + .6 * min(1, z / 2)) * (.85 + .35 * n1(x * 1.57, n, z)) for c in (.66, .58, .48)) if abs(abs(x) - 1) > .02 else tuple(c * (.4 + .6 * min(1, z / 2)) * .85 for c in (.66, .58, .48))
        q.add(coat, face([(-1, 0, .9), (1, 0, .9), (1, 0, HIGH), (-1, 0, HIGH)], old, 2.0, [(a, b - .9, c, d - .9) for a, b, c, d in gone if b >= .9], bend, .34, shift=(0, .9)))
        q.add((.95, 1, .7), face([(-1, 0, 0), (1, 0, 0), (1, 0, .9), (-1, 0, .9)], moss, 2.0, [(a, b, c, .9) for a, b, c, d in gone if b < .9], bend, .34, shift=(0, 0)))
        q.add((.5, .47, .4), *block(-1, 1, -.1, .02, 0, .16, stone, 2.0)); q.add((.05, .045, .04), face([(-1, -.42, HIGH), (1, -.42, HIGH), (1, .5, HIGH), (-1, .5, HIGH)], stone))
        # The torn edge of the vault, brick by brick.
        q.add((.42, .34, .28), *[moved(block(-.12, .12, -.14, .1, 0, .09, old)[k], turn(-.88 + i * .25, -.42 + rnd.uniform(-.06, .05), HIGH - rnd.uniform(.0, .06), rnd.uniform(-9, 9), 0, rnd.uniform(-6, 6))) for i in range(8) for k in range(5) if (i * 7 + n) % 5])
        for a, b, c, d in gone:
            q.add((.05, .04, .035), face([(a - 1, .16, b), (c - 1, .16, b), (c - 1, .16, d), (a - 1, .16, d)], stone)); q.add((.4, .3, .24), *[lump(.22, .16, .1, old) for _ in range(1)]) if False else None
            q.add((.3, .24, .16), *[rod([(a - 1 + rnd.random() * (c - a), .14, d - .02), (a - 1 + rnd.random() * (c - a), -.06, (b + d) / 2), (a - 1 + rnd.random() * (c - a), -.1, b - rnd.uniform(.1, .5))], .012, surface('weathered_planks', 256), 4) for _ in range(7)])
        if n == 3: q.add((.2, .24, .08), *[mesh([V((x + w * s, -.035 - .02 * t, z)) for t, (z, w) in enumerate(((2.3, .05), (1.7, .16), (1.0, .2), (.3, .3), (.14, .36))) for s in (-1, 1)], [(2 * i + 2, 2 * i + 3, 2 * i + 1, 2 * i)[::-1] for i in range(4)][::1], surface('concrete_moss')) for x in (-.4, .35)])
        if n == 4: q.add((.55, .36, .24), rod([(-.55, -.09, .1), (-.55, -.09, 2.7)], .045, iron, 8), *[beam((-.65, -.06, z), (-.45, -.06, z), .05, .1, iron) for z in (.7, 1.8)])
        drips(q, -.95, .95, -.3, 3.7, 5 + n, most=1.0); q.done()
    q = Place('sewerrib1'); rnd.seed(610); path = [(0, 0), (0, 2.5), (-.12, 3.1), (-.38, 3.7), (-.8, 4.2), (-1.25, 4.5)]; back = [(y + .3, z + (.1 if i > 2 else 0)) for i, (y, z) in enumerate(path)]; front = [(y - .2, z - (.12 if i > 2 else 0)) for i, (y, z) in enumerate(path)]
    for i in range(5):
        a, b, c, d = front[i], front[i + 1], back[i + 1], back[i]; w = .3
        q.add(grim((.6, .5, .42), 3), face([(-w, *a), (w, *a), (w, *b), (-w, *b)], old, 2.0, cell=.5), face([(w, *a), (w, *d), (w, *c), (w, *b)], old, 2.0, cell=.5), face([(-w, *d), (-w, *a), (-w, *b), (-w, *c)], old, 2.0, cell=.5))
        if i > 1: q.add((.12, .1, .09), face([(w, *d), (-w, *d), (-w, *c), (w, *c)], old, 2.0))
    q.add((.4, .32, .26), *[moved(lump(.3, .25, .2, old), turn(rnd.uniform(-.2, .2), -1.2 + rnd.uniform(-.1, .1), 4.45 + rnd.uniform(-.1, .1))) for _ in range(4)]); q.add((.55, .5, .42), *block(-.38, .38, -.3, .05, 0, .5, stone), *block(-.36, .36, -.27, .05, 2.3, 2.5, stone, under=True)); drips(q, -.28, .28, -.95, 4.1, 5); q.done()
    q = Place('sewerlow1'); rnd.seed(611); q.add((.2, .17, .14), *block(-1, 1, 0, .5, 0, LOW - .06, old, 2.0))
    q.add(plain((.34, .27, .22), .6), *[m for i in range(8) for j in range(2) for m in (moved(k, turn(-.875 + i * .25, .12 + j * .25, LOW - .09 + rnd.uniform(-.02, .03), 0, 0, rnd.uniform(-3, 3))) for k in block(-.115, .115, -.115, .115, 0, .1, old))]); q.done()
    q = Place('sewerpost1'); rnd.seed(612); q.add(grim((.62, .56, .48), 5), *block(-.3, .3, -.3, .3, 0, HIGH + .05, old, 2.0)); q.add((.6, .55, .46), *[m for i in range(9) for m in block(-.34 + .03 * (i % 2), .34 - .03 * (i % 2), -.34 + .03 * (i % 2), .34 - .03 * (i % 2), .02 + i * .45, .42 + i * .45, stone)]); q.done()
    q = Place('sewerduct1'); iron = surface('rusty_metal_03'); q.add(plain((.62, .5, .4), .5, 3), lathe([(-1, .13), (1, .13)], iron, 12), lathe([(-.06, .13), (-.06, .19), (.06, .19), (.06, .13)], iron, 12)); q.add((.4, .3, .24), beam((.5, -.02, -.2), (.5, .22, -.2), .06, .05, iron), beam((.5, .2, -.3), (.5, .2, .2), .06, .05, iron)); drips(q, -.9, .9, 0, -.1, 4, (.3, .2, .1), .5); q.done()
    for n in (1, 2, 3):
        q = Place(f'sewerkerb{n}'); rnd.seed(620 + n); a, b = -.5 + .01, .5 - .01; top = .035 + .01 * n; q.add(plain((.5, .47, .38), .5, 1.6), mesh([V((x + (rnd.uniform(-.02, .02) if 0 < k < 4 else 0), y, z)) for x in (a, b) for k, (y, z) in enumerate(((.0, 0), (0, top - .01), (-.03, top), (-.3, top), (-.35, top - .05), (-.36, -.3)))], [(i, i + 1, 7 + i, 6 + i)[::-1] for i in range(5)], stone, 2.0)); drips(q, a, b, -.36, 0, 6, (.24, .3, .1), .2); q.done()
    # Where src/assets/sewer.ts finds the pictures for floors: one square of each.
    for name, mat, c in (('floorstone', 'concrete_layers_02', 1), ('floormud', 'brown_mud_02', 1), ('floorbrick', 'mossy_cobblestone', 1)): q = Place('sewer' + name); q.add((1, 1, 1), face([(0, 0, 0), (2, 0, 0), (2, 2, 0), (0, 2, 0)], surface(mat), 2.0, shift=(0, 0))); q.done()


# ---- what shuts a tunnel

def flotsam(q, spots, z=lambda x, y: 0.0):
    """Whatever goes down a drain and stays there."""
    kinds = [('trashbag', None, .62, (.55, .55, .5)), ('plastic_bottle_gallon', None, 1.0, (.75, .7, .5)), ('can_rusted', None, 1.3, (.8, .7, .6)), ('cardboard_box_01', None, .7, (.5, .42, .32)), ('old_tyre', None, .9, (.6, .6, .5)), ('plastic_jerrycan', None, .9, (.7, .66, .5)), ('rubber_boots', None, 1.0, (.6, .6, .45))]
    for i, (x, y) in enumerate(spots): n, only, s, c = kinds[(i * 3 + rnd.randrange(2)) % len(kinds)]; q.put(small(n, 260, only), x, y, z(x, y) - (.16 if n == 'rubber_boots' else .05), rnd.uniform(0, 360), s * rnd.uniform(.85, 1.15), c, (rnd.uniform(-50, 50), rnd.uniform(-40, 40)))


def rags(q, spots, tint=(.62, .58, .46)):
    """Wipes, stuck to everything: limp strips from (x, y, z), this long."""
    for x, y, z, l in spots:
        w, s = rnd.uniform(.05, .13), rnd.uniform(-.1, .1); k = [V((x + s * t + e * w * (1 - .3 * t), y - .03 - .05 * math.sin(t * 3 + x), z - l * t)) for t in (0, .33, .66, 1) for e in (-1, 1)]
        f = [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(3)]; q.add(tuple(c * rnd.uniform(.5, 1) for c in tint), mesh(k, f + [g[::-1] for g in f], surface('denim_fabric', 256), 1.0))


def gate():
    q = Place('sewergate1'); rnd.seed(630); iron, stone = surface('rusty_metal_02', 256), surface('concrete_layers_02'); rust = plain((.6, .4, .28), .5, 3)
    q.add(rust, *[rod([(x, 0, 0), (x + rnd.uniform(-.03, .03), rnd.uniform(-.05, .05), 1.7), (x, 0, 3.4)], .038, iron, 7) for x in np.arange(-5.7, 5.75, .27)], *[beam((-5.9, 0, z), (5.9, 0, z), .12, .09, iron) for z in (.35, 1.9, 3.35)], *[beam((x, .02, 0), (x, .02, 3.6), .16, .16, iron) for x in (-5.85, -1.95, 1.95, 5.85)])
    q.add((.5, .46, .38), *block(-6, 6, -.25, .25, 0, .12, stone)); q.add((.5, .5, .46), *block(-.22, .22, -.16, -.04, 1.55, 2.0, surface('metal_plate', 256), under=True)); rags(q, [(rnd.uniform(-5.6, 5.6), -.05, rnd.uniform(.5, 2.0), rnd.uniform(.3, .9)) for _ in range(34)])
    m = mound(11.6, .8, .5, surface('brown_mud_02'), 2.0, 4); q.add(plain((.5, .42, .28), .5), moved(m, turn(0, -.05, 0))); flotsam(q, [(x, -.2) for x in (-5, -3.6, -2.2, -.4, 1.1, 2.7, 4.1, 5.2)], lambda x, y: .25); q.done()


def fatberg():
    """Years of grease and wipes, grown together from wall to wall, and some who tried to climb over."""
    q = Place('sewerfat1'); rnd.seed(640); m = mound(12.4, 3.7, 2.5, surface('concrete_wall_003'), 1.8, 7, .5, .16, 2.6, .55)
    for v in m.vertices:
        if v.co.z > 0: d = V((n1(*v.co, 1.4), n1(v.co.y, v.co.x, 3, 1.4), n1(v.co.z, v.co.x, v.co.y, 1.9))); v.co += d * .5 * min(1, v.co.z)
    high = lambda x, y: max((v.co.z for v in m.vertices if abs(v.co.x - x) < .3 and abs(v.co.y - y) < .3), default=0)
    def tint(x, y, z): k = n1(x, y, z, .8); g = n1(x + 5, y, z * 2, 2.6); return mix(mix(FAT, (.62, .5, .26), k * 2 + .3), (.22, .2, .1), g * 1.8 + (.5 - z) * .9)
    q.add(tint, m); [q.add(plain((.92, .84, .62), .3, 4), moved(hull([V((math.cos(a) * math.sin(b), math.sin(a) * math.sin(b), math.cos(b) * .7)) * r for a in np.arange(0, 6.2, .8) for b in (.3, .9, 1.5, 2.2)], surface('concrete_wall_003')), Matrix.Translation((x, y, high(x, y) - r * .25)))) for x, y, r in [(rnd.uniform(-5.6, 5.6), rnd.uniform(-1.5, .6), rnd.uniform(.12, .42)) for _ in range(46)]]
    for i, b in enumerate(bodies(3, wall=True)): b['m'] = turn(0, -.75 - .1 * i, .62 + .1 * i, 16) @ b['m']; q.parts.append(b)
    rags(q, [(x, y - .12, high(x, y) + .02, rnd.uniform(.25, .7)) for x, y in [(rnd.uniform(-5.8, 5.8), rnd.uniform(-1.7, -.9)) for _ in range(60)]], (.75, .72, .6)); flotsam(q, [(rnd.uniform(-5.6, 5.6), rnd.uniform(-1.4, .2)) for _ in range(16)], high); q.done()


def pipefall():
    q = Place('sewerpipes1'); rnd.seed(650); a, b = surface('rusty_metal_03'), surface('rusty_painted_metal')
    def main(length, r, mat, tint, m):
        n = round(length / 1.6); xs = [-length / 2 + length * i / n for i in range(n + 1)]
        q.add(tint, *[moved(lathe([(x0, r), (x1, r)], mat, 18, 2.0), m) for x0, x1 in zip(xs, xs[1:])], *[moved(lathe([(x - .07, r * .9), (x - .07, r * 1.18), (x + .07, r * 1.18), (x + .07, r * .9)], mat, 18, 2.0), m) for x in xs]); q.add((.03, .03, .025), *[moved(lathe([(s * (length / 2 - .03), .001), (s * (length / 2 - .02), r * .87)][::s], mat, 18), m) for s in (-1, 1)])
    main(8.2, .46, a, plain((.62, .5, .4), .5, 2), turn(-1.95, .42, .46, 0, 0, 2)); main(6.4, .46, a, plain((.55, .46, .36), .5, 2), turn(2.75, -.4, .47, 0, 0, -4)); main(7.6, .36, b, plain((.7, .72, .6), .5, 2), turn(1.9, .1, 1.18, 0, -3, 3)); main(5.6, .36, b, plain((.6, .62, .5), .5, 2), turn(-3.1, -.02, 1.24, 0, 5, -5)); main(3.2, .3, a, plain((.6, .44, .34), .5, 2), turn(4.4, .2, 1.9, 0, -24, 8)); main(2.6, .3, a, plain((.6, .44, .34), .5, 2), turn(-4.9, .1, 1.95, 0, 22, -8)); main(2.2, .46, a, plain((.55, .46, .36), .5, 2), turn(-4.6, -.45, .46, 0, 0, 6))
    q.add((.5, .4, .32), *[moved(lump(rnd.uniform(.2, .6), rnd.uniform(.2, .5), rnd.uniform(.15, .4), surface('mixed_brick_wall')), turn(x, y, .12, 0, 0, rnd.uniform(0, 90))) for x, y in [(rnd.uniform(-5.8, 5.8), rnd.uniform(-.95, .95)) for _ in range(34)]]); drips(q, -5, 5, -.35, 1.1, 26, SLIME, .9); rags(q, [(rnd.uniform(-5, 5), -.42, 1.35, rnd.uniform(.3, .7)) for _ in range(14)]); q.done()


# ---- what stands and lies about

def machines():
    iron, paintm, plate_, stone = surface('rusty_metal_02', 256), surface('rusty_painted_metal'), surface('metal_plate', 256), surface('concrete_layers_02'); T = surface('green_metal_rust')
    q = Place('sewerpump1'); rnd.seed(660); q.add((.5, .47, .4), *block(-.8, .8, -.6, .6, 0, .16, stone)); q.add((.7, .8, .7), moved(lathe([(-.45, .001), (-.45, .3), (.35, .3), (.4, .22), (.4, .001)], T, 18), turn(-.25, .05, .62))); q.add((.5, .6, .52), *[moved(beam((-.42, 0, .3), (.33, 0, .3), .02, .07, T), turn(-.25, .05, .62, a)) for a in range(0, 360, 24)], *block(-.6, .1, -.2, .3, .16, .36, T))
    q.add(plain((.62, .5, .4), .5, 3), moved(lathe([(-.16, .001), (-.16, .42), (.16, .42), (.16, .001)], paintm, 20), turn(.42, .05, .66)), rod([(.42, .05, .9), (.42, .05, 1.5), (.42, .3, 1.7), (.42, .58, 1.7)], .13, paintm, 12), rod([(.42, -.1, .6), (.42, -.56, .5), (.42, -.58, .1)], .15, paintm, 12)); q.add((.8, .76, .66), moved(lathe([(0, .11), (.05, .11), (.05, .001)], plate_, 14), turn(.42, -.13, 1.25, 0, 0, -90))); q.add((.75, .2, .12), *block(-.75, -.5, -.45, -.3, .16, 1.15, plate_)); drips(q, .3, .54, -.3, .5, 4); q.done()
    q = Place('sewervalve1'); rnd.seed(661); q.add(plain((.6, .5, .42), .5, 3), rod([(0, .1, 0), (0, .1, 1.0)], .2, paintm, 16), moved(lathe([(-.08, .2), (-.08, .31), (.08, .31), (.08, .2)], paintm, 16), turn(0, .1, .45, 0, 90)), moved(lathe([(-.1, .2), (-.1, .3), (.06, .3), (.1, .1), (.1, .001)], paintm, 16), turn(0, .1, 1.0, 0, -90)), rod([(0, .1, 1.0), (0, -.02, 1.2), (0, -.16, 1.26)], .035, iron, 7)); wheel = [(math.cos(t) * .3, -.2, 1.28 + math.sin(t) * .3) for t in np.arange(0, 6.4, .35)]; q.add((.75, .16, .1), rod(wheel, .025, plate_, 6), *[rod([(0, -.2, 1.28), (math.cos(t) * .3, -.2, 1.28 + math.sin(t) * .3)], .018, plate_, 5) for t in np.arange(.2, 6, 1.257)]); q.add((.5, .47, .4), *block(-.5, .5, -.4, .4, 0, .1, stone)); q.done()
    q = Place('cablereel1'); rnd.seed(662); wood = surface('weathered_planks'); q.add((.75, .65, .5), *[moved(lathe([(-.04, .001), (-.04, .6), (.04, .6), (.04, .001)], wood, 24), turn(0, 0, z, 0, -90)) for z in (.05, .72)]); q.add((.09, .09, .085), moved(lathe([(-.28 + i * .045 + e, r) for i in range(13) for e, r in ((0, .42), (.0225, .45))], surface('rubber_tiles', 256), 22), turn(0, 0, .39, 0, -90)), rod([(.4, -.2, .3), (.56, -.3, .1), (.5, -.5, .03), (.1, -.58, .03)], .024, surface('rubber_tiles', 256), 6)); q.add((.05, .05, .05), moved(lathe([(0, .08), (0, .001)], iron, 10), turn(0, 0, .765, 0, -90))); q.done()
    q = Place('sewercolumn1'); rnd.seed(663); old = surface('mixed_brick_wall'); q.add(grim((.62, .54, .46), 2), *block(-.5, .5, -.5, .5, .3, 2.3, old, 2.0)); q.add((.52, .48, .4), *block(-.55, .55, -.55, .55, 0, .3, stone)); q.add((.44, .36, .3), *[moved(lump(rnd.uniform(.3, .5), rnd.uniform(.3, .5), rnd.uniform(.2, .5), old), turn(rnd.uniform(-.28, .28), rnd.uniform(-.28, .28), 2.35 + rnd.uniform(-.1, .25))) for _ in range(9)]); drips(q, -.45, .45, -.52, 2.2, 8); q.done()
    q = Place('railing1'); rnd.seed(664); q.add(plain((.62, .42, .28), .6, 3), *[rod([(x, 0, 0), (x + s, rnd.uniform(-.05, .05), 1.0)], .028, iron, 6) for x, s in ((-1.95, 0), (-.65, .05), (.65, -.03), (1.95, .02))], rod([(-1.95, 0, 1), (-.6, .02, 1.0), (.1, -.06, .94), (.62, .03, 1), (1.97, 0, 1)], .028, iron, 6), rod([(-1.95, 0, .55), (-.6, 0, .55), (.6, 0, .5)], .022, iron, 6), rod([(.7, 0, .5), (1.4, -.12, .16), (1.8, -.2, .03)], .022, iron, 6)); rags(q, [(x, -.03, .98, rnd.uniform(.2, .6)) for x in (-1.5, -.9, .3, 1.2)]); q.done()
    q = Place('toolcart1'); rnd.seed(665); p = small('tool_cart', 1600); s = p['size']; k = float(min(1.15 / max(s[0], s[1]), 1.05 / s[2])); q.put(p, 0, 0, 0, 0 if s[0] >= s[1] else 90, k, (.75, .7, .62)); q.put(small('metal_toolbox', 500), .1, 0, float(s[2]) * k * .97, 20, .9, (.8, .6, .5)); q.done()
    q = Place('sewercone1'); q.add((1.3, .34, .07), moved(lathe([(.03, .17), (.62, .03), (.62, .001)], surface('damaged_plaster', 256), 16), turn(0, 0, 0, 0, -90))); q.add((1.2, 1.15, 1.05), moved(lathe([(.27, .118), (.42, .083)], plate_, 16), turn(0, 0, 0, 0, -90))); q.add((.3, .12, .05), *block(-.22, .22, -.22, .22, 0, .035, surface('damaged_plaster', 256))); q.done()
    for n, c in ((1, (.85, .55, .06)), (2, (.75, .72, .66))): q = Place(f'hardhat{n}'); q.add(plain(c, .4, 9), moved(lathe([(.0, .19), (.015, .15), (.07, .145), (.12, .115), (.155, .06), (.165, .001)], surface('metal_plate', 256), 16), turn(0, 0, .0, 0, -90)), moved(block(-.02, .02, -.13, .13, .13, .17, surface('metal_plate', 256))[4], turn(0, 0, .005))); q.done()


def bone(a, b, r=.018):
    a, b = V(a), V(b); d = b - a; mat = surface('damaged_plaster', 256); return [rod([a, a + d * .12, a + d * .5, a + d * .88, b], r, mat, 6)] + [moved(hull([V((math.cos(t), math.sin(t), 0)) * r * 1.9 for t in range(6)] + [V((0, 0, r * 1.5)), V((0, 0, -r * 1.5))], mat), Matrix.Translation(p)) for p in (a, b)]
def skull(m):
    mat = surface('damaged_plaster', 256); ball = lambda r, c: moved(hull([V((math.cos(a) * math.sin(b) * r[0], math.sin(a) * math.sin(b) * r[1], math.cos(b) * r[2])) for a in np.arange(0, 6.2, .6) for b in (.15, .7, 1.3, 1.9, 2.6)], mat), Matrix.Translation(c)); return [moved(x, m) for x in (ball((.075, .095, .08), (0, 0, .1)), ball((.05, .05, .055), (0, -.06, .045)))], [moved(ball((.02, .02, .022), (s * .032, -.092, .085)), m) for s in (-1, 1)]
def heap(q, spots):
    """Bones, thrown at (x, y, z)."""
    ivory = plain((.72, .62, .42), .6, 5)
    for i, (x, y, z) in enumerate(spots):
        t = rnd.uniform(0, 6.28); l = rnd.uniform(.14, .22)
        if i % 5 == 0: a, b = skull(turn(x, y, z - .02, rnd.uniform(-60, 30), rnd.uniform(-60, 60), rnd.uniform(0, 360))); q.add(ivory, *a); q.add((.03, .025, .02), *b)
        elif i % 5 == 1: q.add(ivory, *[rod([(x + k * .05, y - .13 * math.cos(s), z + .13 * math.sin(s)) for s in np.arange(.1, 2.6, .5)], .009, surface('damaged_plaster', 256), 4) for k in range(5)])
        else: q.add(ivory, *bone((x - math.cos(t) * l, y - math.sin(t) * l, z + .02), (x + math.cos(t) * l, y + math.sin(t) * l, z + rnd.uniform(.02, .1))))


def litter():
    mud = surface('brown_mud_02')
    for n in (1, 2):
        q = Place(f'sewertrash{n}'); rnd.seed(670 + n); m = mound(2, 1.6, .42, mud, 1.6, 20 + n, .2); high = lambda x, y: max((v.co.z for v in m.vertices if abs(v.co.x - x) < .2 and abs(v.co.y - y) < .2), default=0); q.add(lambda x, y, z: mix((.5, .4, .24), SLIME, n1(x, y, z, 2) * 2), m); flotsam(q, [(rnd.uniform(-.7, .7), rnd.uniform(-.5, .5)) for _ in range(8)], high); rags(q, [(rnd.uniform(-.8, .8), rnd.uniform(-.6, .1), .42, .4) for _ in range(9)]); q.done()
        q = Place(f'sewerbones{n}'); rnd.seed(675 + n); heap(q, [(rnd.uniform(-.55, .55), rnd.uniform(-.35, .35), .03) for _ in range(13)]); q.done()
        q = Place(f'deadrats{n}'); rnd.seed(680 + n); rat = small('street_rat', 900)
        for i in range(3): q.put(rat, -.45 + i * .45, rnd.uniform(-.2, .2), .05, rnd.uniform(0, 360), 2.0, (.95, .8, .68), (0, rnd.choice((95, -95, 180))))
        q.done()


def fittings():
    iron, paintm, moss = surface('rusty_metal_02', 256), surface('rusty_metal_03'), surface('concrete_moss')
    q = Place('sewerladder1'); rnd.seed(690); q.add(plain((.6, .42, .3), .5, 3), *[rod([(x, -.16, 0), (x, -.16, 3.95), (x, .1, 4.05)], .025, iron, 6) for x in (-.23, .23)], *[rod([(-.23, -.16, z), (.23, -.16, z)], .016, iron, 6) for z in np.arange(.25, 3.9, .3) if abs(z - 1.75) > .1], *[beam((x, -.16, z), (x, .02, z), .04, .04, iron) for x in (-.23, .23) for z in (.6, 2, 3.4)]); q.done()
    q = Place('sewerpipe1'); rnd.seed(691); M = turn(0, 0, 1.35, 0, 0, -90); q.add(plain((.6, .5, .4), .5, 2), moved(lathe([(-.05, .62), (.08, .62), (.08, .52), (.5, .52), (.5, .6), (.6, .6), (.6, .45), (.0, .45)], paintm, 22, 1.8), M)); q.add((.015, .015, .012), moved(lathe([(.06, .46), (.06, .001)], paintm, 22), M)); drips(q, -.4, .4, -.58, .95, 9, SLIME, .5)
    q.add((.2, .2, .1), mesh([V((x * w, y, z)) for w, y, z in ((.32, -.02, .95), (.42, -.05, .5), (.6, -.13, .17), (.7, -.4, .02)) for x in (-1, 1)], [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2)[::-1] for i in range(3)], moss)); q.done()
    q = Place('sewerlamp1'); q.add((.4, .38, .34), beam((0, .02, 2.72), (0, -.3, 2.8), .05, .05, iron), moved(lathe([(0, .001), (0, .1), (.06, .16), (.09, .16)], iron, 14), turn(0, -.3, 2.84, 0, 90))); q.add((.3, .28, .25), *[rod([(math.cos(t) * .13, -.3 + math.sin(t) * .13, 2.75), (math.cos(t) * .12, -.3 + math.sin(t) * .12, 2.55), (0, -.3, 2.49)], .007, iron, 4) for t in np.arange(0, 6.2, 1.05)]); q.add((.25, .23, .2), rod([(0, .0, 2.72), (.06, -.03, 3.2), (0, -.1, 3.9)], .014, iron, 5)); q.done()
    q = Place('sewerout1'); rnd.seed(692); stone, old = surface('concrete_layers_02'), surface('mixed_brick_wall')
    # Its high end is at +x, away from the camera once it is turned.
    q.add(grim((.62, .58, .5), 8), *block(5.1, 6, -.9, .9, 0, 4.1, stone)); q.add((.4, .37, .32), *block(-6, -5.1, -.9, .9, 0, .55, stone)); ring = [(6 * math.sin(t), 4.6 * math.cos(t) - .5) for t in np.arange(1.05, .05, -.16)]
    for (x0, z0), (x1, z1) in zip(ring, ring[1:]): q.add(grim((.55, .47, .4), 9), beam((x0, 0, z0), (x1, 0, z1), 1.3, .5, old))
    q.add((.55, .5, .42), *block(-6, 6, -.9, .9, -.1, .05, stone)); q.add(plain((.34, .22, .15), .5, 3), *[rod([(x, 0, .05), (x + s * .3, -.1 * s, 1.0), (x + s * .9, .5, h)], .045, iron, 7) for x, s, h in ((4.8, .1, 3.2), (4.35, .2, 3.0), (3.9, .3, 2.6), (3.45, .5, 1.9), (3.0, .8, 1.2), (-4.7, -.1, .9), (-4.2, -.3, .8), (-3.7, -.6, .7))], rod([(2.4, .5, .06), (1.2, .7, .09), (.4, .6, .06)], .045, iron, 7)); drips(q, 1.5, 5, -.6, 2.6, 14); q.done()
    # What came down at the gas station.
    q = Place('sewerfall1'); rnd.seed(693); tar = surface('worn_asphalt'); m = mound(4.6, 4.4, .34, surface('brown_mud_02'), 2.0, 31, .2, .1, 2.2); q.add(plain((.62, .5, .36), .5), m); high = lambda x, y: max((v.co.z for v in m.vertices if abs(v.co.x - x) < .25 and abs(v.co.y - y) < .25), default=0)
    for x, y, w, d, a, b in ((-1.3, 1.1, 1.4, 1.0, 9, 20), (1.2, 1.4, 1.2, 1.1, -11, 75), (1.5, -.9, 1.1, .8, 8, 130), (-1.6, -1.0, 1.0, .9, -7, 200)): M = turn(x, y, high(x, y) + .04, a, a / 2, b); q.add((.55, .53, .5), *[moved(k, M) for k in block(-w / 2, w / 2, -d / 2, d / 2, -.09, .05, stone)[:4]]); q.add((.5, .5, .5), moved(face([(-w / 2, -d / 2, .055), (w / 2, -d / 2, .055), (w / 2, d / 2, .055), (-w / 2, d / 2, .055)], tar), M))
    q.add((.5, .42, .34), *[moved(lump(r, r, r * .7, rnd.choice((stone, old))), turn(x, y, high(x, y), 0, 0, rnd.uniform(0, 90))) for x, y, r in [(rnd.uniform(-2, 2), rnd.uniform(-1.9, 1.9), rnd.uniform(.1, .34)) for _ in range(40)]]); q.add((.55, .32, .2), *[rod([(x, y, .1), (x + .3, y + .2, .5), (x + .5, y + .5, .6)], .012, iron, 5) for x, y in ((-1.5, 1.2), (1.0, 1.5), (1.3, -.9))]); q.put(small('water_manhole_cover', 700), 1.9, .3, high(1.9, .3) + .05, 0, 1.15, (.8, .7, .6), (14, 8)); q.done()


def nests():
    """What the cockroaches live in: filth, glued together. Whole, shot half to pieces, and what is left."""
    mud, skin = surface('brown_mud_02'), surface('damaged_plaster')
    for name, high_, holes, seed in (('roachnest1', 1.3, 7, 700), ('nestworn1', .95, 4, 700), ('nestruin1', .16, 0, 702)):
        q = Place(name); rnd.seed(seed); N, K = 34, 13; flat = high_ < .3; R = 1.25 if flat else 1.0; mouths = [(-90, .34, .3)] + [(rnd.uniform(-200, 20), rnd.uniform(.4, 1.0) * high_, rnd.uniform(.08, .16)) for _ in range(holes)]; v = []
        def spot(t, k):
            r = R * math.cos(k * math.pi / 2) ** .62; z = high_ * math.sin(k * math.pi / 2) ** .9; p = V((math.cos(t) * r, math.sin(t) * r, z)); g = .16 * n1(*p, 2.2) + .09 * n1(*p, 5) - (.35 * max(0, n1(p.x + 3, p.y, p.z, 1.6)) if name == 'nestworn1' else 0); p *= 1 + g; p.z = max(p.z, 0) * (1 if not flat else .7 + n1(*p, 4)); dark = 1.0
            for a, h, w in mouths:
                if flat: break
                c = V((math.cos(math.radians(a)) * R * .92, math.sin(math.radians(a)) * R * .92, h)); d = (p - c).length / w
                if d < 1.5: p += V((-p.x, -p.y, 0)).normalized() * w * 1.5 * max(0, 1 - d) ** .6 - V((-p.x, -p.y, 0)).normalized() * .07 * math.exp(-((d - 1.05) * 4) ** 2); dark = min(dark, .08 + .92 * min(1, max(0, d - .55) * 2.4))
            return p, dark
        pts = [spot(math.tau * i / N, k / K) for k in range(K) for i in range(N)] + [spot(0, 1)]; dark = {tuple(round(c, 3) for c in p): d for p, d in pts}; v = [p for p, _ in pts]
        m = mesh(v, [(k * N + i, k * N + (i + 1) % N, (k + 1) * N + (i + 1) % N, (k + 1) * N + i) for k in range(K - 1) for i in range(N)] + [((K - 1) * N + i, (K - 1) * N + (i + 1) % N, K * N) for i in range(N)], surface('rocks_ground_02'), 1.5); m.shade_smooth()
        def tint(x, y, z): d = dark.get((round(x, 3), round(y, 3), round(z, 3)), 1); c = mix(mix((1.15, .74, .36), (.6, .36, .17), n1(x, y, z, 2.4) * 2 + .4), (1.4, 1.1, .5), n1(x + 4, y, z, 5) * 1.6 - .1); return tuple(k * d * (.45 if flat else 1) for k in c)
        q.add(tint, m); top = lambda x, y: max((p.z for p in v if (p.x - x) ** 2 + (p.y - y) ** 2 < .06), default=0)
        # Egg cases in clusters, shiny brown.
        eggs = [(rnd.uniform(-160, -20), rnd.uniform(.15, .85)) for _ in range(9 if not flat else 0)]
        for a, k in eggs:
            for _ in range(7): p, _d = spot(math.radians(a + rnd.uniform(-9, 9)), k + rnd.uniform(-.06, .06)); q.add((.5, .24, .1), moved(lathe([(-.05, .001), (-.04, .022), (.04, .022), (.05, .001)], surface('fabric_leather_02', 256), 7), turn(p.x, p.y, p.z, rnd.uniform(0, 180), rnd.uniform(-60, 60), rnd.uniform(0, 360))))
        # Threads of dried spit between the lumps, and rubbish worked into it.
        web = [(math.radians(rnd.uniform(-190, 10)), rnd.uniform(0, .8)) for _ in range(0 if flat else 26)]; q.add((.72, .6, .36), *[rod([spot(a, k)[0] * 1.02, (spot(a, k)[0] + spot(a + .5, k * .8 + .1)[0]) * .54, spot(a + .5, k * .8 + .1)[0] * 1.02], rnd.uniform(.006, .016), skin, 4) for a, k in web]) if web else None
        place = [(math.cos(a) * r, math.sin(a) * r) for a, r in [(rnd.uniform(0, 6.28), rnd.uniform(.2, 1.15 if flat else .85)) for _ in range(9)]]; flotsam(q, [(x * (1 if flat else .6), y * (1 if flat else .6)) for x, y in place[:8 if not flat else 5]], top); heap(q, [(x * .9, y * .9, top(x * .9, y * .9) + .01) for x, y in place[:6]]); q.add((.55, .45, .32), *[beam((x, y, top(x, y) - .2), (x * 1.5, y * 1.5, top(x, y) + (.45 if not flat else .1)), .1, .025, surface('weathered_planks')) for x, y in place[5:]])
        q.done()


# ---- the Rat King's chamber, see src/data/ratden.ts for its sizes

def den():
    old, stone, iron, thick, mud, moss = surface('mixed_brick_wall'), surface('concrete_layers_02'), surface('rusty_metal_02', 256), surface('rusty_metal_03'), surface('brown_mud_02'), surface('concrete_moss')
    R, DEEP, NEAR = 1.6, 5.0, 1.0
    def tube(q, angles, length=DEEP):
        """The inside of a pipe that goes back from the wall, darker the deeper it is."""
        ys = [-.35, 0, .5, 1.1, 1.8, 2.6, 3.6, length]; v = [V((math.cos(t) * R, y, R + math.sin(t) * R)) for y in ys for t in angles]; n = len(angles)
        q.add(lambda x, y, z: tuple(c * max(.015, 1 - max(0, y) / length * 1.15) * (.5 + .5 * min(1, z / 1.6)) for c in (.5, .43, .34)), mesh(v, [(i * n + k, i * n + k + 1, (i + 1) * n + k + 1, (i + 1) * n + k) for i in range(len(ys) - 1) for k in range(n - 1)], old, 2.0))
    def collar(q, angles):
        ring = lambda r, y: [V((math.cos(t) * r, y, R + math.sin(t) * r)) for t in angles]; n = len(angles); v = ring(R, -.35) + ring(R + .3, -.35) + ring(R + .3, .05)
        q.add(grim((.62, .4, .26), 4, 2.2), mesh(v, [f for i in range(2) for k in range(n - 1) for f in ((i * n + k, i * n + k + 1, (i + 1) * n + k + 1, (i + 1) * n + k), (i * n + k, i * n + k + 1, (i + 1) * n + k + 1, (i + 1) * n + k)[::-1])], thick, 2.0))
    def spew(q):
        """What has run out of it for a hundred years."""
        rows = [(.3, .8, .2), (-.3, 1.1, .12), (-.8, 1.3, .07), (-1.3, 1.25, .045), (-1.8, 1.0, .025), (-2.2, .6, -.008)]; v = [V((x * w + .12 * n1(x, y, 3), y, h * (1 - .7 * abs(x)) + .012)) for y, w, h in rows for x in (-1, -.5, 0, .5, 1)]
        q.add(plain((.3, .27, .12), .6, 3), mesh(v, [(i * 5 + k, i * 5 + k + 1, (i + 1) * 5 + k + 1, (i + 1) * 5 + k)[::-1] for i in range(len(rows) - 1) for k in range(4)], mud, 1.5))
    q = Place('denpipe1'); rnd.seed(720); K = 48; ts = [math.tau * k / K for k in range(K + 1)]; W = 2.4; rows = (0, .35, .7, 1); v = []
    for t in ts:
        c, s = math.cos(t), math.sin(t); far = max(R + .03, min(W / abs(c) if abs(c) > 1e-6 else 99, ((HIGH - R) if s > 0 else R) / abs(s) if abs(s) > 1e-6 else 99)); v += [V((c * r, 0, R + s * r)) for r in (R + (far - R) * k for k in rows)]
    n = len(rows); q.add(grim((.66, .56, .46), 1, 2), mesh(v, [(k * n + i, k * n + i + 1, (k + 1) * n + i + 1, (k + 1) * n + i) for k in range(K) for i in range(n - 1)], old, 2.0))
    q.add((.05, .045, .04), face([(-W, 0, HIGH), (W, 0, HIGH), (W, .5, HIGH), (-W, .5, HIGH)], stone)); tube(q, ts); collar(q, ts)
    q.add((0, 0, 0), mesh([V((math.cos(t) * R, DEEP, R + math.sin(t) * R)) for t in ts[:-1]], [tuple(range(K))], stone, 4.0)); [drips(q, x, x + .02, -.36, R + math.sqrt(R * R - x * x) + .04, 1, most=1.2) for x in np.linspace(-1.2, 1.2, 15)]; spew(q); q.done()
    # The same, between the camera and the floor: cut off low, so that one looks into it.
    q = Place('denpipelow1'); rnd.seed(721); reach = math.asin((R - NEAR) / R); low = [-math.pi + reach + (math.pi - 2 * reach) * k / 20 for k in range(21)]; tube(q, low); collar(q, low)
    for s in (-1, 1): inner = math.cos(reach) * R; q.add((.24, .2, .16), *block(*sorted((s * inner, s * W)), 0, .5, 0, NEAR - .04, old, 2.0))
    q.add((.05, .045, .04), *[mesh([V((math.cos(t) * R, DEEP, R + math.sin(t) * R)) for t in low], [tuple(range(21))], stone, 4.0)]); spew(q); q.done()

    # Three worn steps on every side. The heights are those of denHeight in src/data/ratden.ts.
    q = Place('denslab1'); rnd.seed(722); w, d = 1.8, 1.5
    for i in range(3):
        o, z = .7 * (3 - i) / 3, .25 * (i + 1); q.add(grim((.62, .55, .45), 2 + i, 1.1), *block(-w - o, w + o, -d - o, d + o, z - .25, z, stone if i % 2 else old, 2.0))
    q.add(grim((.66, .6, .46), 6, 1.6), *block(-w, w, -d, d, .75, 1.0, stone, 2.0))
    q.add((.5, .32, .2), *[rod([(x + .13 * math.cos(t), y + .13 * math.sin(t), 1.02) for t in np.arange(0, 6.4, .52)], .018, iron, 5) for x, y in ((-1.4, -1.1), (1.4, -1.1), (-1.4, 1.1), (1.4, 1.1))]); drips(q, -1.7, 1.7, -d - .01, .98, 14, most=.22); q.done()
    q = Place('denslab2'); rnd.seed(723); ex, ey = w + .7, d + .7; flat = lambda x, y: .4 * min(1, max(0, min(ex - abs(x), ey - abs(y))) / 1.1); nx, ny = 26, 23
    m = mesh([V((x, y, flat(x, y) - .05 + .05 * n1(x, y, 5, 1.7))) for y in np.linspace(-ey, ey, ny) for x in np.linspace(-ex, ex, nx)], [(j * nx + i, j * nx + i + 1, (j + 1) * nx + i + 1, (j + 1) * nx + i) for j in range(ny - 1) for i in range(nx - 1)], surface('concrete_floor_worn_001'), 2.0); q.add(plain((.5, .45, .37), .5), m)
    for x, y, a, b, c, l, k in ((-.95, .4, 4, -3, 20, 1.6, 1.2), (.9, .55, -3, 4, 70, 1.4, 1.2), (.45, -.75, 4, 3, 140, 1.3, 1.0), (-.8, -.8, -3, -4, 200, 1.1, .9)): q.add(grim((.7, .66, .56), x, 1), *[moved(f, turn(x, y, flat(x, y) - .06, a, b, c)) for f in block(-l / 2, l / 2, -k / 2, k / 2, -.1, .08, stone, 2.0, under=True)])
    q.add(plain((.5, .4, .32), .5, 3), *[moved(lump(r, r * .8, r * .5, rnd.choice((stone, old))), turn(x, y, flat(x, y) - r * .08, 0, 0, rnd.uniform(0, 360))) for x, y, r in [(rnd.uniform(-2.3, 2.3), rnd.uniform(-2, 2), rnd.uniform(.1, .28)) for _ in range(60)]]); q.done()

    G = 2.6
    def shaft(q): q.add(lambda x, y, z: tuple(c * max(0, 1 + z / 2.4) for c in (.3, .25, .19)), mesh([V((math.cos(t) * G, math.sin(t) * G, z)) for z in (0, -.6, -1.3, -2.6) for t in ts], [(i * (K + 1) + k, i * (K + 1) + k + 1, (i + 1) * (K + 1) + k + 1, (i + 1) * (K + 1) + k) for i in range(3) for k in range(K)], old, 2.0)); q.add((0, 0, 0), mesh([V((math.cos(t) * G, math.sin(t) * G, -2.6)) for t in ts[:-1]], [tuple(range(K))], stone, 6.0))
    def rim(q): q.add(plain((.55, .4, .28), .5, 3), mesh([V((math.cos(t) * r, math.sin(t) * r, z)) for r, z in ((G - .16, .0), (G - .16, .05), (G + .16, .05), (G + .2, .0)) for t in ts], [(i * (K + 1) + k, (i + 1) * (K + 1) + k, (i + 1) * (K + 1) + k + 1, i * (K + 1) + k + 1) for i in range(3) for k in range(K)], thick, 2.0))
    q = Place('dengrate1'); rnd.seed(724); shaft(q); rim(q); half = lambda p: math.sqrt(max(0, (G - .1) ** 2 - p * p))
    q.add(plain((.5, .35, .24), .6, 3), *[beam((x, -half(x), .01), (x, half(x), .01), .06, .1, iron) for x in np.arange(-2.4, 2.45, .24)], *[beam((-half(y), y, -.01), (half(y), y, -.01), .12, .09, thick) for y in (-1.7, -.85, 0, .85, 1.7)]); rags(q, [(rnd.uniform(-2, 2), rnd.uniform(-1.4, 1.4), .06, .3) for _ in range(12)]); q.done()
    q = Place('dengrate2'); rnd.seed(725); shaft(q); rim(q); bars = []
    for i in range(44):  # Bent up and out, as if something large had come through.
        t = math.tau * i / 44 + rnd.uniform(-.05, .05); l, up = rnd.uniform(.4, 1.25), rnd.uniform(.15, .8); c, s = math.cos(t), math.sin(t); r = G - .1; bars.append(rod([(c * r, s * r, .0), (c * (r - l * .5), s * (r - l * .5), .06 + up * .25), (c * (r - l * .62) - s * rnd.uniform(-.15, .15), s * (r - l * .62) + c * rnd.uniform(-.15, .15), .1 + up)], .04, iron, 5))
    q.add(plain((.5, .33, .22), .6, 3), *bars, *[beam((-2.2, y, -.2 - .05 * i), (2.1, y + rnd.uniform(-.5, .5), -.12 - .05 * i), .06, .1, iron) for i, y in enumerate((-1.5, -.8, .1, .7, 1.4))], beam((-2.5, .55, 0), (-1.2, .75, -.7), .12, .09, thick), beam((2.45, -.6, 0), (1.3, -.5, .5), .12, .09, thick)); q.add(plain((.34, .27, .17), .6, 2), mesh([V((math.cos(t) * r, math.sin(t) * r, -.14 + .07 * n1(math.cos(t) * r, math.sin(t) * r, 8, 1.4))) for r in (.01, .8, 1.6, 2.2, G) for t in ts[:-1]], [(i * K + k, (i + 1) * K + k, (i + 1) * K + (k + 1) % K, i * K + (k + 1) % K) for i in range(4) for k in range(K)], mud, 2.0)); q.done()

    q = Place('dengate1'); rnd.seed(726); q.add(grim((.5, .36, .26), 3, 2), *block(-4.05, 4.05, -.09, .09, 0, 4.3, thick, 2.0, under=True))
    q.add(plain((.42, .3, .22), .5, 3), *[beam((-4, y, z), (4, y, z), .16, .14, iron) for y in (-.15, .15) for z in (.12, 1.4, 2.8, 4.2)], *[beam((x, y, 0), (x, y, 4.3), .16, .14, iron) for y in (-.14, .14) for x in (-3.9, -1.95, 0, 1.95, 3.9)], *[rod([(x, y, z), (x, y * 1.25, z)], .05, iron, 6) for y in (-.21, .21) for x in np.arange(-3.6, 3.7, .6) for z in (.12, 1.4, 2.8)]); drips(q, -3.9, 3.9, -.24, 2.7, 22, most=.9); q.done()
    q = Place('denladder1'); tall = 13.0; dim = lambda x, y, z: tuple(c * max(0, min(1, (tall - 3 - z) / 6)) for c in (.95, .72, .45))
    q.add(dim, *[rod([(x, 0, z), (x, 0, z + 1.0)], .035, iron, 7) for x in (-.3, .3) for z in np.arange(0, tall, 1.0)], *[rod([(-.3, 0, z), (.3, 0, z)], .024, iron, 6) for z in np.arange(.3, tall, .3)]); q.done()


JOBS = dict(walls=walls, gate=gate, fatberg=fatberg, pipefall=pipefall, machines=machines, litter=litter, fittings=fittings, nests=nests, den=den, cavein=lambda: rubble('sewercave1', 12, 3, 2.6, 9))
if __name__ == '__main__':
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for name, job in JOBS.items(): job(); print('SEWER', name, flush=True)
    for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
    scans.export('sewer')
