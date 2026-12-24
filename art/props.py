"""Vehicles, street furniture, pickups and building parts. Footprints match src/data/props.ts."""
import math
from mathutils import Vector, noise
from lib import Part, finish, fresh, rnd

TIRE, GLASS, CHROME, RUST = 0x1d1e21, 0x31454f, 0x9aa0a4, 0x74452b
W = 0xffffff
# Which surface each colour stands for, unless a call says otherwise.
MATS = {}
for name, colors in {
    'glass': (GLASS, 0x9db0b6, 0x222a30, 0x17191b, 0x1f2a30, 0x25323b, 0x7f98a2, 0x101012, 0xe9e2c8, 0xf0e8cc, 0xa02a22),
    'rubber': (TIRE, 0x26272b, 0x18191b, 0x17181a, 0x1a1b1e, 0x151618, 0x202226, 0x2c2d30, 0x282b31, 0x33363d, 0x24272c, 0x33373d, 0x141414, 0x0f1012, 0x0c0d0e, 0x141518),
    'gun': (CHROME, 0xc8ccd0, 0xa8aaac, 0x33383c, 0x33363a, 0x7c8080, 0x8d9191, 0xb8bcbc, 0x55595a),
    'rust': (RUST, 0x4a3229, 0x5e3a28, 0x4a3a32, 0x3a3532),
    'gore': (0x6e1513, 0x451210),
    'wood': (0x8c6a42, 0x94713f, 0x94683e, 0xa57c4a, 0x74552f, 0x8a673c, 0x8a6242, 0x4a4038, 0x5c4632, 0x5a5148, 0x5a4236, 0x2e211a),
    'cloth': (0xb0a078, 0xa3926a, 0xbcae86, 0xb8763a, 0x4b6070, 0x4d483c),
    'concrete': (0xb6b1a5, 0x8a867c, 0x55534e, 0x8a8378, 0x57534c, 0x69645b, 0x8a857a),
    'leaf': (0x5f7238, 0x74843f, 0x8a7230, 0xa0863a),
    'plain': (0xe4dcc4, 0x6a6458, 0xd8d4c0, 0xa58458, 0x94764c, 0xd8d0b8, 0xe8e4d4),
    'leather': (0x7a4a30,),
}.items():
    MATS.update(dict.fromkeys(colors, name))


def Piece():
    p = Part()
    p.mat, p.mats = 'metal', MATS
    return p
BLOOD, DRIED = 0x6e1513, 0x451210


def out(p, name, c, **kw):
    return finish(p, name, c, reach=kw.pop('reach', .9), ground=kw.pop('ground', 0), **kw)


def sandbag(p, x, y, z, turn, color, seed):
    """Half full, slumped, with a stitched mouth at one end."""
    off = Vector((seed * 2.7, seed, 0))

    def slump(v):
        sq = lambda c, k: math.copysign(abs(c) ** k, c)
        q = Vector((sq(v.x, .62) * .33, sq(v.y, .75) * .125, sq(v.z, .6) * .2))
        q.y *= 1 - .45 * abs(v.x) ** 5
        q.y -= .025 * (1 - min(1, abs(v.x))) * max(0, v.y)
        return q + Vector((noise.noise(q * 7 + off) * .025, noise.noise(q * 9 - off) * .03, noise.noise(q * 8 + off * 2) * .022))
    p.lump(slump, color, (x, y, z), (rnd.uniform(-4, 4), turn, rnd.uniform(-4, 4)), sub=3, mat='cloth')
    a = math.radians(turn)
    p.box(.07, .025, .27, x + math.cos(a) * .335, y - .01, z - math.sin(a) * .335, color, r=(0, turn, rnd.uniform(-20, 5)), bevel=.008, taper=(1, 1.25), mat='cloth')


def binbag(p, x, z, r, color, seed, y=0):
    """Thin plastic, pulled into creases by the knot at the top."""
    off = Vector((seed * 3.3, 0, seed))

    def sag(v):
        a = math.atan2(v.z, v.x)
        up = max(0, v.y)
        crease = abs(math.sin(a * 4.5 + noise.noise(v * 2 + off) * 3)) * (.05 + .13 * up * up)
        k = 1 - crease + noise.noise(v * 2.2 + off) * .22 + abs(noise.noise(v * 6 + off)) * .1
        q = Vector((v.x * k, v.y * .8, v.z * k)) * r
        pinch = max(0, v.y - .72) / .28
        q.x *= 1 - pinch * .75
        q.z *= 1 - pinch * .75
        q.y = max(q.y + pinch * .1 * r, -.62 * r)
        return q
    p.lump(sag, color, (x, y + r * .62, z), sub=3, mat='rubber')
    for i in range(3):
        t = i * 2.1 + seed
        p.limb([(x, y + r * 1.42, z, .018), (x + math.cos(t) * .04, y + r * 1.55, z + math.sin(t) * .04, .02), (x + math.cos(t) * .1, y + r * 1.56, z + math.sin(t) * .1, .008)], color, sides=5, mat='rubber')


def tree(p, seed, bark, leaf_colors, count):
    """Grown branch by branch. Most of the leaves have gone."""
    rnd.seed(seed)
    tips = []

    def grow(at, way, length, radius, level):
        points, here, d = [(*at, radius)], Vector(at), Vector(way).normalized()
        steps = 4 if level < 2 else 3
        for i in range(steps):
            d = (d + Vector((rnd.uniform(-1, 1), rnd.uniform(-.35, .6), rnd.uniform(-1, 1))) * (.16 + level * .06)).normalized()
            here = here + d * length / steps
            points.append((*here, radius * (1 - (i + 1) / steps * (.42 if level < 3 else .8))))
            if level >= 2:
                tips.append(here.copy())
            if level < 3 and i >= (1 if level else 2) - 1:
                for _ in range(2 if level else 1):
                    out = Vector((rnd.uniform(-1, 1), rnd.uniform(.1, .7), rnd.uniform(-1, 1))).normalized()
                    grow(here, d * .55 + out, length * rnd.uniform(.5, .68), radius * (1 - (i + 1) / steps * .4) * .55, level + 1)
        p.limb(points, bark, sides=(12, 7, 5, 3)[level], mat='wood')
        if level < 2:
            grow(here, d, length * .62, points[-1][3] * .95, level + 1)
    grow((0, -.05, 0), (.06, 1, .03), 2.1, .15, 0)
    for i in range(6):  # roots
        a = i * 1.05 + seed
        p.limb([(0, .3, 0, .1), (math.cos(a) * .17, .1, math.sin(a) * .17, .06), (math.cos(a) * .42, -.02, math.sin(a) * .42, .025)], bark, sides=6, mat='wood')
    spots = [[], []]
    for i in range(count):
        t = rnd.choice(tips)
        spots[i % 2].append((t + Vector((rnd.gauss(0, .13), rnd.gauss(-.03, .1), rnd.gauss(0, .13))), rnd.uniform(.09, .17)))
    for some, color in zip(spots, leaf_colors):
        p.leaves(some, color, var=.25, mat='leaf')


def street():
    c = fresh('street')
    rnd.seed(4)
    p = Piece()
    side = [(-.3, .0), (-.3, .07), (-.285, .1), (-.155, .31), (-.14, .35), (-.095, .84), (-.075, .86), (.075, .86), (.095, .84), (.14, .35), (.155, .31), (.285, .1), (.3, .07), (.3, .0)]
    chips = [(rnd.uniform(-1.2, 1.2), rnd.choice((.84, .84, .3, .05)), rnd.choice((-1, 1)), rnd.uniform(.05, .14)) for _ in range(12)]

    def broken(x, z, y):
        q = Vector((x, y, z))
        for a, b, m, r in chips:
            k = (q - Vector((a, b, m * (.09 if b > .5 else .2)))).length / r
            if k < 1:
                q = q.lerp(Vector((a * .97, .4, 0)), (1 - k) * .16)
        return q
    xs = [-1.2, -1.185] + [-1.1 + i * .1 for i in range(23)] + [1.185, 1.2]
    p.sheet([[broken(x, z * (.96 if abs(x) == 1.2 else 1), y) for z, y in side] for x in xs], (0xa8a398, 'concrete', None), away=lambda q: Vector((0, q.y - .3, q.z)))
    for m in (-1, 1):
        p.sheet([[Vector((m * 1.2, y, z * .96)) for z, y in side], [Vector((m * 1.2, .35, 0))] * len(side)], (0xa8a398, 'concrete', None), away=lambda q: Vector((m, 0, 0)))
        for x in (-.8, 0, .8):
            p.box(.42, .16, .006, x, .6, m * .1185, 0x9a5224, r=(-m * 5.5, 0, 0), bevel=0, mat='plain')
        p.limb([(m * .5, .85, 0, .013), (m * .5, .93, 0, .013), (m * .32, .93, 0, .013), (m * .32, .85, 0, .013)], RUST, sides=6, mat='rust')
    for x in (-.7, .7):
        p.box(.34, .09, .61, x, .035, 0, 0x26251f, bevel=0)
    out(p, 'barrier1', c)

    for v in (1, 2):
        p = Piece()
        for row in range(3 + v % 2):
            for i in range(4 - row % 2):
                for z in ((-.17, .17) if row < 2 else (0,)):
                    if row == 3 and i == 1:
                        continue
                    sandbag(p, -.9 + i * .59 + (row % 2) * .3 + rnd.uniform(-.03, .03), .12 + row * .195, z + rnd.uniform(-.02, .02), rnd.uniform(-9, 9) + (180 if rnd.random() < .5 else 0),
                            rnd.choice((0xb0a078, 0xa3926a, 0x968660)), row * 10 + i + z * 3 + v * 50)
        if v == 2:
            p.box(.4, .2, .22, .6, .72, 0, 0x5b6a35, r=(0, 20, 0), bevel=.012)
            p.box(.41, .03, .23, .6, .8, 0, 0x4f5c2e, r=(0, 20, 0), bevel=.008)
            for i in range(9):
                p.cyl(.011, .011, .055, -.5 + i * .09, .66, rnd.uniform(-.12, .12), 0xb08a3a, r=(90, rnd.uniform(0, 180), 0), sides=8, mat='gun')
        out(p, f'sandbags{v}', c, reach=.35)

    p = Piece()
    green = 0x3f7350
    p.prism([(-.58, .16), (.58, .16), (.66, 1.28), (-.66, 1.12)], 2.1, green, r=(0, -90, 0), bevel=.03, segs=2)
    for x in (-.75, -.25, .25, .75):
        for m in (-1, 1):
            p.box(.08, .85, .06, x, .68, m * .635, 0x4b8460, r=(m * 4, 0, 0), bevel=.012)
    for m in (-1, 1):
        p.box(.1, .12, .8, m * 1.1, .8, 0, 0x2e5440, bevel=.02)
        for z in (-.45, .45):
            p.cyl(.08, .08, .06, m * .9, .08, z, 0x202226, r=(0, 0, 90), sides=8)
    p.box(1.06, .05, 1.36, -.54, 1.25, 0, 0x2b352f, r=(-7, 0, 0), bevel=.015)
    p.box(1.04, .05, 1.36, .54, 1.56, -.42, 0x2b352f, r=(-62, 0, 0), bevel=.015)
    p.box(.95, .05, 1.1, .54, 1.12, 0, 0x17191a, bevel=0)
    for i in range(4):
        binbag(p, .25 + i * .2, rnd.uniform(-.25, .3), .27, 0x16181b, i + 40, 1.05)
    p.box(.5, .3, .02, -.5, .75, .66, 0xd8d4c0, r=(4, 0, 0), bevel=0)
    out(p, 'dumpster1', c)

    p = Piece()
    for i in range(4):
        p.box(1.95, .045, .1, 0, .46, -.16 + i * .125, 0x94683e, bevel=.012, var=.08)
    for i in range(3):
        if i != 1:
            p.box(1.95, .1, .04, 0, .62 + i * .14, -.24 - i * .03, 0x94683e, r=(-12, 0, 0), bevel=.012, var=.08)
        else:
            p.box(1.1, .1, .04, -.42, .76, -.27, 0x94683e, r=(-12, 0, 5), bevel=.012)
    for x in (-.78, .78):
        p.limb([(x, 0, .22, .028), (x, .43, .2, .028), (x, .44, -.22, .028), (x, .95, -.34, .025)], 0x33383c, sides=5)
        p.limb([(x, 0, -.26, .028), (x, .44, -.2, .028)], 0x33383c, sides=5)
        p.limb([(x, .44, .2, .022), (x, .66, .2, .022), (x, .68, -.26, .022)], 0x33383c, sides=5)
    out(p, 'bench1', c)

    p = Piece()
    p.box(1.08, 1.08, 1.08, 0, .58, 0, 0x8a673c, bevel=0)
    for m in (-1, 1):
        for i in range(5):
            y = .15 + i * .215
            p.box(1.1, .19, .05, 0, y, m * .55, 0xa57c4a, bevel=.01, var=.1)
            p.box(.05, .19, 1.1, m * .55, y, 0, 0xa57c4a, bevel=.01, var=.1)
        for n in (-1, 1):
            p.box(.13, 1.14, .13, m * .54, .58, n * .54, 0x74552f, bevel=.015)
        p.box(.1, 1.3, .04, 0, .58, m * .585, 0x74552f, r=(0, 0, 45), bevel=.01)
        p.box(1.2, .07, .13, 0, 1.12, m * .53, 0x74552f, bevel=.012)
    for i in range(5):
        p.box(1.1, .04, .19, 0, 1.12, -.44 + i * .22, 0xa57c4a, bevel=.01, var=.1)
    p.box(.34, .006, .34, .1, 1.145, .05, 0x2c2a26, bevel=0)
    out(p, 'crate1', c, reach=.4)

    p = Piece()
    pole = 0x3a4248
    p.box(.44, .05, .44, 0, .025, 0, 0x2c3236, bevel=.01)
    for x in (-.17, .17):
        for z in (-.17, .17):
            p.cyl(.022, .022, .04, x, .065, z, 0x7a7c7e, sides=6, mat='gun')
    p.rings([(.04, .17, .17), (.08, .17, .17), (.11, .14, .14), (.62, .125, .125), (.66, .135, .135), (.69, .12, .12), (.74, .088, .088), (2.6, .074, .074), (4.62, .056, .056), (4.66, .062, .062), (4.72, .062, .062), (4.75, .05, .05)], pole, sides=16)
    p.box(.11, .24, .02, 0, .34, .128, 0x30373c, bevel=.008)
    p.limb([(0, 4.6, 0, .05), (0, 4.82, .05, .046), (0, 4.98, .2, .042), (0, 5.06, .48, .038), (0, 5.09, .85, .036), (0, 5.08, 1.2, .036)], pole, sides=10)
    p.limb([(0, 4.35, .05, .014), (0, 4.75, .35, .014), (0, 5.03, .75, .014)], pole, sides=6)
    p.lump(lambda v: Vector((math.copysign(abs(v.x) ** .8, v.x) * .165, max(v.y, -.25) * .11, math.copysign(abs(v.z) ** .75, v.z) * .4)), 0x50585d, (0, 5.07, 1.42))    # cobra head
    p.lump(lambda v: Vector((v.x * .125, min(v.y, .1) * .075, v.z * .25)), 0xffe2a4, (0, 5.045, 1.48), sub=2, slot='glow')
    p.cyl(.035, .035, .06, 0, 5.2, 1.3, 0x1c1e20, sides=8, mat='rubber')
    p.box(.3, .4, .008, 0, 1.6, .092, 0xc8c0a8, r=(0, 0, 4), bevel=0)                      # missing poster
    p.box(.2, .18, .01, 0, 1.65, .094, 0x4a463e, r=(0, 0, 4), bevel=0)
    for y in (1.35, 1.85):
        p.rings([(y, .086, .086), (y + .025, .086, .086)], 0x8a8a84, sides=16, mat='plain')
    out(p, 'lamp1', c)

    p = Piece()
    red = 0x8a2a20
    p.lathe([(0, .19), (.03, .2), (.055, .19), (.06, .13), (.1, .118), (.4, .112), (.44, .125), (.455, .165), (.485, .17), (.5, .16), (.51, .13), (.56, .128), (.62, .112), (.66, .085), (.69, .05), (.7, .034), (.75, .034), (.755, .03)], red, axis='y', sides=24)
    for i in range(8):
        a = i * math.tau / 8
        for y, r in ((.065, .165), (.5, .148)):
            p.cyl(.014, .014, .025, math.cos(a) * r, y, math.sin(a) * r, 0x5a4a3a, sides=6, mat='rust')
    for m in (-1, 1):
        p.lathe([(m * .08, .055), (m * .15, .055), (m * .155, .072), (m * .2, .072), (m * .21, .055), (m * .215, .026), (m * .25, .024)], red, (0, .37, 0), axis='x', sides=16)
    p.lathe([(.08, .078), (.15, .078), (.155, .1), (.205, .1), (.22, .08), (.225, .03), (.262, .028)], red, (0, .33, 0), sides=20)
    p.limb([(.02, .3, .24, .006), (.09, .22, .23, .006), (.13, .3, .13, .006)], 0x3a3532, sides=5, mat='rust')
    out(p, 'hydrant1', c, reach=.3)

    for v, leaf, count in ((1, (0x4a5630, 0x5c5a30), 750), (2, (0x6a5426, 0x7a4a24), 420)):
        p = Piece()
        tree(p, v + 5, 0x4a3d30, leaf, count)
        out(p, f'tree{v}', c, reach=.5, strength=.6)
    rnd.seed(8)

    p = Piece()
    p.mat = 'rust'
    p.rings([(0, .36, .36), (.03, .38, .38), (.3, .37, .37), (.32, .395, .395), (.36, .395, .395), (.38, .37, .37), (.62, .37, .37), (.64, .395, .395), (.68, .395, .395), (.7, .37, .37), (.92, .38, .38), (.95, .395, .395)], RUST, sides=28)
    p.cyl(.355, .355, .02, 0, .953, 0, 0x120c0a, sides=28)
    for i in range(6):
        a = i * 1.05
        p.box(.1, .08, .42, math.sin(a) * .1, .98 + (i % 2) * .04, math.cos(a) * .1, 0x2e211a, r=(rnd.uniform(-25, 25), math.degrees(a), 0), bevel=.01)
        p.ball(.09, math.sin(a + .5) * .19, .97, math.cos(a + .5) * .19, 0xff8a2c if i % 2 else 0xffb84a, scale=(1, .5, 1), rough=.2, slot='glow')
        p.box(.06, .1, .02, math.sin(a) * .372, .17, math.cos(a) * .372, 0xff8a2c, r=(0, math.degrees(a), 0), bevel=0, slot='glow')
    out(p, 'firebarrel1', c, reach=.35)

    p = Piece()
    iron = 0x36423f
    for i in range(16):
        x = -2.8 + i * .373
        if i != 10:
            p.box(.035, .95, .035, x, .52, 0, iron, bevel=0)
            p.rings([(.99, .03, .03), (1.03, .04, .04), (1.13, .003, .003)], iron, at=(x, 0, 0), sides=4)
    for y in (.2, .88):
        p.box(5.95, .05, .05, 0, y, 0, iron, bevel=.008)
    for x in (-3, 0, 3):
        p.box(.12, 1.15, .12, x, .575, 0, 0x2b3533, bevel=.015)
        p.ball(.085, x, 1.2, 0, 0x2b3533)
    out(p, 'fence1', c, reach=.3)

    for v in (1, 2, 3):
        p = Piece()
        for i in range(3 + v % 2):
            a = i * 1.9 + v
            r = rnd.uniform(.26, .36)
            binbag(p, math.sin(a) * .32, math.cos(a) * .3, r, rnd.choice((0x16181b, 0x1c1e22, 0x2a2824)), i + v * 5)
        p.box(.46, .32, .38, .36, .16, .32, 0xa58458, r=(0, 30 * v, 0), bevel=.012)
        p.box(.24, .015, .36, .52, .33, .42, 0x94764c, r=(0, 30 * v, 25), bevel=0)
        for i in range(5):
            p.cyl(.035, .035, .13, rnd.uniform(-.55, .55), .035, rnd.uniform(-.55, .55), rnd.choice((0xb8342a, 0x4a86a8, 0xc8ccd0, 0x5a8a4a)), r=(90, rnd.uniform(0, 180), 0), sides=6)
        p.box(.3, .01, .22, -.4, .008, .3, 0xd8d0b8, r=(0, 25, 0), bevel=0)
        out(p, f'trash{v}', c, reach=.4)


def pickups():
    """Centred on the origin, because they float."""
    c = fresh('pickups')
    p = Piece()
    p.box(.7, .42, .44, 0, 0, 0, 0xf4f1ea, bevel=.06)
    p.box(.72, .03, .46, 0, .05, 0, 0xb8b4a8, bevel=.006)
    for z in (-1, 1):
        p.box(.26, .085, .03, 0, -.03, z * .215, 0xff4238, bevel=0, slot='glow')
        p.box(.085, .26, .03, 0, -.03, z * .216, 0xff4238, bevel=0, slot='glow')
    p.box(.32, .02, .1, 0, .207, .0, 0xff4238, bevel=0, slot='glow')
    p.box(.1, .022, .32, 0, .207, .0, 0xff4238, bevel=0, slot='glow')
    p.limb([(-.12, .2, -.17, .016), (-.1, .29, -.17, .018), (.1, .29, -.17, .018), (.12, .2, -.17, .016)], 0x3a3d42, sides=5)
    for x in (-.22, .22):
        p.box(.08, .09, .04, x, .05, .225, 0x8a8d92, bevel=.01)
    finish(p, 'medkit', c, reach=.2)

    p = Piece()
    blue, deep = 0x4579b4, 0x2f5684
    p.rings([(-.34, .27, .15), (-.1, .26, .16), (.12, .3, .165), (.24, .25, .13)], blue, sides=10, square=.75)
    for m in (-1, 1):
        p.box(.13, .2, .3, m * .18, .3, 0, deep, r=(0, 0, m * 12), bevel=.03)
        p.box(.05, .3, .26, m * .28, -.1, 0, deep, bevel=.02)
    p.box(.38, .3, .06, 0, .04, .155, 0x8cbcec, bevel=.03)
    p.box(.38, .3, .06, 0, .04, -.155, 0x8cbcec, bevel=.03)
    for x in (-.15, 0, .15):
        p.box(.12, .13, .07, x, -.21, .165, deep, bevel=.015)
    p.box(.2, .06, .02, 0, .1, .19, 0xf0f0e8, bevel=0)
    finish(p, 'armor', c, reach=.25)

    p = Piece()
    olive = 0x66763c
    p.box(.66, .36, .4, 0, -.02, 0, olive, bevel=.02)
    p.box(.7, .05, .44, 0, -.17, 0, 0x4f5c2e, bevel=.012)
    p.box(.68, .38, .04, 0, .3, -.27, 0x5a6934, r=(-22, 0, 0), bevel=.015)
    p.box(.58, .02, .33, 0, .155, 0, 0x24261c, bevel=0)
    for i in range(6):
        for z in (-.09, .05):
            p.rings([(0, .034, .034), (.13, .034, .034), (.15, .026, .026)], 0xe0b04a, at=(-.24 + i * .096, .13, z), sides=6)
            p.rings([(.15, .024, .024), (.2, .018, .018), (.23, .003, .003)], 0xb8683a, at=(-.24 + i * .096, .13, z), sides=6)
    p.box(.34, .12, .02, 0, .0, .205, 0xe8dc9a, bevel=0)
    p.box(.24, .03, .024, 0, .0, .206, 0x4f5c2e, bevel=0)
    for m in (-1, 1):
        p.limb([(m * .33, .02, -.09, .014), (m * .385, .0, -.07, .014), (m * .385, .0, .07, .014), (m * .33, .02, .09, .014)], 0x33381f, sides=4)
    finish(p, 'ammo', c, reach=.2)


def buildings():
    """Pieces the game repeats along each wall. The wall is at z = 0, facing +z. `tint` parts take the building's trim."""
    c = fresh('buildings')
    frame, sill = 0x4a463f, 0x8a8378

    def window(name, pane, slot='paint', extra=None):
        p = Piece()
        for m in (-1, 1):
            p.box(.16, 1.7, .16, m * .62, 0, .02, frame, bevel=.012)
            p.box(1.4, .16, .16, 0, m * .77, .02, frame, bevel=.012)
            p.box(.035, 1.4, .04, m * .525, 0, .06, 0x2c2a26, bevel=.006)
            p.box(1.08, .035, .04, 0, m * .675, .06, 0x2c2a26, bevel=.006)
        p.box(1.1, 1.4, .05, 0, 0, .0, pane, bevel=0, slot=slot)
        p.box(.035, 1.38, .035, 0, 0, .035, frame, bevel=.006)
        p.box(1.08, .06, .06, 0, .05, .045, frame, bevel=.01)
        p.box(1.6, .1, .28, 0, -.89, .09, sill, bevel=.02, r=(4, 0, 0))
        for m in (-1, 1):
            p.box(.12, .12, .16, m * .62, -.98, .05, sill, bevel=.015)
        p.prism([(-.8, -.09), (.8, -.09), (.88, .11), (-.88, .11)], .2, sill, at=(0, .92, .05), bevel=.012)
        p.prism([(-.09, -.11), (.09, -.11), (.13, .15), (-.13, .15)], .26, sill, at=(0, .93, .05), bevel=.012)
        if extra:
            extra(p)
        finish(p, name, c, reach=.4)
    window('window.dark', 0x25323b)

    def broken(p):
        for x, y, r in ((-.35, -.45, 10), (.3, .5, 200), (.4, -.35, -20), (-.4, .4, 140)):
            p.prism([(-.16, -.16), (.18, -.14), (-.06, .2)], .02, 0x7f98a2, at=(x, y, .07), r=(0, 0, r))
    window('window.broken', 0x0f1012, extra=broken)

    def boards(p):
        for i, (y, a) in enumerate(((-.45, 5), (0, -7), (.45, 3))):
            p.box(1.6, .26, .05, 0, y, .12 + i * .012, 0x94713f, r=(0, 0, a), bevel=.012, var=.1)
            for x in (-.68, .68):
                p.box(.03, .03, .02, x, y + x * math.tan(math.radians(a)), .16 + i * .012, 0x2a2a2a, bevel=0)
    window('window.boarded', 0x141414, extra=boards)

    def curtain(p):
        for m in (-1, 1):
            p.box(.2, 1.36, .02, m * .43, 0, .07, 0x7a5228, bevel=0, slot='glow')
    window('window.lit', 0xb98a45, 'glow', curtain)

    def ac(p):
        p.box(.8, .5, .5, 0, -.45, .22, 0xa8aaa6, bevel=.03)
        for i in range(4):
            p.box(.6, .03, .02, 0, -.6 + i * .1, .475, 0x55585a, bevel=0)
    window('window.ac', 0x25323b, extra=ac)

    # Shopfront bays are one metre wide and get stretched to fit.
    def bay(name, pane, slot='paint', extra=None):
        p = Piece()
        p.box(1, .5, .12, 0, .3, .02, W, bevel=0, slot='tint')
        for a, b, w, h in ((0, .5, .8, .035), (0, .12, .8, .035), (-.4, .31, .035, .41), (.4, .31, .035, .41)):
            p.box(w, h, .04, a, b, .09, W, bevel=.008, slot='tint')
        p.box(1, 1.85, .05, 0, 1.5, .02, pane, bevel=0, slot=slot)
        p.box(1, .08, .12, 0, .58, .05, 0x3a3733, bevel=0)
        p.box(1, .1, .12, 0, 2.45, .05, 0x3a3733, bevel=0)
        for x in (-.485, .485):
            p.box(.05, 1.9, .12, x, 1.5, .05, 0x3a3733, bevel=0)
        if extra:
            extra(p)
        finish(p, name, c, reach=.4)
    bay('bay.dark', 0x1f2a30)
    bay('bay.lit', 0x5a4a2c, 'glow', lambda p: [p.box(.8, .04, .03, 0, y, .055, 0x2a2016, bevel=0) for y in (1.05, 1.5, 1.95)] + [p.box(.12, .2, .03, x, y + .12, .055, 0x2a2016, bevel=0) for x, y in ((-.25, 1.05), (.1, 1.5), (.3, 1.05), (-.15, 1.95))])

    def nailed(p):
        for i in range(4):
            p.box(1.04, .28, .05, 0, .85 + i * .43, .13 + (i % 2) * .02, 0x94713f, r=(0, 0, (-5, 4, -2, 6)[i]), bevel=.012, var=.1)
    bay('bay.boarded', 0x141414, extra=nailed)

    def smashed(p):
        for x, y, r in ((-.3, .75, 0), (.32, .8, 30), (.3, 2.2, 190), (-.32, 2.15, 160)):
            p.prism([(-.17, -.17), (.2, -.15), (-.08, .28)], .02, 0x7f98a2, at=(x, y, .06), r=(0, 0, r))
    bay('bay.smashed', 0x0c0d0e, extra=smashed)

    p = Piece()
    p.box(1.7, 2.65, .14, 0, 1.32, .04, 0x3a3733, bevel=.02)
    for m in (-1, 1):
        p.box(.68, 2.3, .06, m * .36, 1.2, .1, W, slot='tint', bevel=.015)
        p.box(.48, 1.3, .04, m * .36, 1.45, .125, 0x1f2a30, bevel=0)
        p.box(.04, .34, .06, m * .08, 1.1, .16, 0xb8a060, bevel=.01)
    p.box(1.5, .14, .5, 0, .07, .3, 0x8a857a, bevel=.02)
    p.box(1.5, .14, .06, .02, 1.75, .19, 0x94713f, r=(0, 0, 12), bevel=.012)
    p.box(1.5, .14, .06, -.02, 1.0, .19, 0x94713f, r=(0, 0, -9), bevel=.012)
    finish(p, 'door', c, reach=.4)

    p = Piece()  # one metre of striped awning, tiled
    def cloth(x, t):  # sags between its ribs, and hangs in scallops
        dip = abs(math.sin(math.pi * (x + .5) * 2))
        if t <= 1:
            return Vector((x, .05 - .42 * t - .07 * dip * math.sin(math.pi * t) - .03 * math.sin(math.pi * t), 1.05 * t))
        return Vector((x, -.37 - (t - 1) * (.13 + .08 * dip), 1.06 + .015 * math.sin(x * 25)))
    xs = [-.5 + i / 16 for i in range(17)]
    ts = (0, .2, .4, .6, .8, 1, 1.5, 2)
    stripes = lambda i, j: (W, 'cloth', 'tint') if (j // 4) % 2 else (0xb8ae98, 'cloth', 'paint')
    p.sheet([[cloth(x, t) for x in xs] for t in ts], stripes, away=lambda q: Vector((0, 1, .6)))
    p.sheet([[cloth(x, t) - Vector((0, .008, .008)) for x in xs] for t in ts], (0x3a3630, 'cloth', 'paint'), away=lambda q: Vector((0, -1, -.6)))
    p.limb([(-.5, -.375, 1.04, .014), (.5, -.375, 1.04, .014)], 0x33363a, sides=6)
    finish(p, 'awning', c, reach=.4, strength=.5)

    p = Piece()  # cornice, stretched along a wall
    step = [(0, .0), (.33, .0), (.35, -.03), (.35, -.09), (.31, -.13), (.26, -.15), (.22, -.21), (.2, -.24), (.13, -.25), (.12, -.38), (.09, -.41), (.05, -.58), (.09, -.6), (.09, -.66), (0, -.67)]
    p.sheet([[Vector((x, y, z)) for z, y in step] for x in (-.5, .5)], (0x5e5a52, 'concrete', None), away=lambda q: Vector((0, .15 if q.y > -.02 else -.02, 1)))
    for i in range(5):
        p.box(.1, .1, .08, -.4 + i * .2, -.31, .16, 0x69645b, bevel=.008)
    finish(p, 'cornice', c, reach=.3)
    p = Piece()
    p.box(.16, .34, .2, 0, -.46, .1, 0x69645b, bevel=.03, taper=(1, 1.4))
    finish(p, 'corbel', c, reach=.3)
    p = Piece()  # pilaster, one metre tall and stretched up
    p.box(.55, 1, .14, 0, .5, .05, 0xd8d8d8, bevel=0, slot='tint')
    finish(p, 'pilaster', c, reach=.3, strength=.3)

    # Rooftop
    p = Piece()
    p.box(1.6, .85, 1.25, 0, .55, 0, 0x9a9f9f, bevel=.04)
    for i in range(5):
        p.box(1.3, .05, .03, 0, .3 + i * .12, .63, 0x55595a, bevel=0)
    p.cyl(.44, .44, .08, 0, 1.0, 0, 0x33383c, sides=12)
    for i in range(4):
        p.box(.74, .02, .12, 0, 1.045, 0, 0x7a7f80, r=(0, i * 45, 0), bevel=0)
    for x in (-.6, .6):
        p.box(.12, .14, 1.1, x, .07, 0, 0x4a4d4e, bevel=0)
    p.limb([(.8, .3, .3, .05), (1.15, .3, .3, .05), (1.2, 0, .3, .05)], 0x7a7f80, sides=6)
    out(p, 'roof.ac', c, reach=.6)

    p = Piece()
    p.cyl(.2, .2, .9, 0, .45, 0, 0x7c8080, sides=9)
    p.cyl(.02, .34, .22, 0, 1.08, 0, 0x8d9191, sides=9)
    p.cyl(.27, .27, .08, 0, .05, 0, 0x55595a, sides=9)
    out(p, 'roof.vent', c, reach=.5)

    p = Piece()
    for x in (-.7, .7):
        for z in (-.7, .7):
            p.limb([(x * 1.15, 0, z * 1.15, .06), (x, 1.5, z, .06)], 0x4a4038, sides=5)
    for m in (-1, 1):
        p.limb([(-.8, .1, m * .8, .03), (.72, 1.4, m * .72, .03)], 0x4a4038, sides=4)
        p.limb([(m * .8, .1, -.8, .03), (m * .72, 1.4, .72, .03)], 0x4a4038, sides=4)
    p.cyl(1.15, 1.15, .1, 0, 1.52, 0, 0x4a4038, sides=14)
    p.cyl(1.05, 1.1, 1.8, 0, 2.45, 0, 0x8a6242, sides=14, var=.12)
    for y in (1.75, 2.4, 3.05):
        p.cyl(1.12, 1.12, .06, 0, y, 0, 0x33363a, sides=14)
    p.cyl(.05, 1.25, .7, 0, 3.7, 0, 0x5a5148, sides=14, var=.06)
    out(p, 'roof.tank', c, reach=1)

    p = Piece()
    p.box(2.2, 2.1, 1.9, 0, 1.05, 0, W, slot='tint', bevel=0)
    p.box(2.4, .14, 2.1, 0, 2.15, 0, 0x57534c, bevel=.02)
    p.box(.9, 1.7, .06, 0, .9, .96, 0x5a4236, bevel=.015)
    p.ball(.03, .3, .9, 1.02, 0xb8a060)
    p.box(.24, .1, .12, 0, 1.92, 1.0, 0xffd890, bevel=.02, slot='glow')
    out(p, 'roof.stairs', c, reach=.8)

    p = Piece()
    p.cyl(.04, .05, 1.0, 0, .5, 0, 0x7c8080, sides=6)
    p.rings([(0, .05, .05), (.1, .3, .3), (.2, .48, .48), (.21, .46, .46), (.12, .27, .27)], 0xb8bcbc, at=(0, 1.0, 0), r=(50, 0, 0), sides=12)
    p.limb([(0, 1.05, .05, .012), (0, 1.35, .5, .012)], 0x55595a, sides=4)
    out(p, 'roof.dish', c, reach=.4)

    p = Piece()  # survivors' camp on a roof
    p.prism([(-1.1, 0), (1.1, 0), (0, 1.25)], 2.2, 0xb8763a, bevel=0)
    p.prism([(-.55, 0), (.55, 0), (0, .95)], .03, 0x1c1814, at=(0, .01, 1.1))
    p.box(.9, .4, .5, 1.7, .2, .5, 0x4a7aa0, bevel=.04)
    p.box(.5, .4, .5, 1.7, .2, -.4, 0xa57c4a, bevel=.015)
    out(p, 'roof.camp', c, reach=.6)

    p = Piece()  # fire escape, two storeys of 2.7
    iron = 0x3a3634
    for k in range(2):
        y = k * 2.7
        p.box(2.6, .05, 1.0, 0, y, .55, iron, bevel=0)
        for x in (-1.28, 1.28):
            p.box(.04, .04, 1.0, x, y + .9, .55, iron, bevel=0)
            p.box(.05, .95, .05, x, y + .45, 1.02, iron, bevel=0)
            p.limb([(x, y - .6, .05, .025), (x, y, .95, .025)], iron, sides=4)
        for h in (.45, .9):
            p.box(2.6, .04, .04, 0, y + h, 1.04, iron, bevel=0)
        for i in range(8):
            p.box(.025, .9, .025, -1.0 + i * .3, y + .45, 1.04, iron, bevel=0)
    for m in (-.22, .22):
        p.limb([(-.95, 0, .55 + m, .03), (.95, 2.7, .55 + m, .03)], iron, sides=4)
        p.limb([(.8 + m, -1.7, .85, .025), (.8 + m, 0, .85, .025)], iron, sides=4)
    for i in range(9):
        p.box(.2, .03, .44, -.85 + i * .213, .25 + i * .3, .55, iron, bevel=0)
    for i in range(6):
        p.box(.44, .03, .03, .8, -1.55 + i * .28, .85, iron, bevel=0)
    finish(p, 'fireescape', c, reach=.4, strength=.4)


def everything():
    street(); pickups(); buildings()
