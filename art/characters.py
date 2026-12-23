"""Player and zombies. They stand on y = 0 and face +z. Limbs pivot at the shoulder or hip, as src/view/scene.ts expects."""
import random
from mathutils import Vector
from lib import Part, rot, finish, fresh

BLOOD, DRIED, BONE, MOUTH = 0x6e1513, 0x451210, 0xd8cda8, 0x2a0c0c
EYE = 0xffd84a


def leg(p, cloth, shoe, skin=None, hem=0.12, thin=1.0, torn=False):
    """A leg around x = 0 whose hip is at y = 0.86."""
    low = skin if hem > 0.2 else cloth
    p.rings([(0.12, .062 * thin, .066 * thin), (0.3, .082 * thin, .092 * thin, 0, -.012), (0.47, .078 * thin, .085 * thin)], low or cloth, sides=8, square=.85)
    p.rings([(max(hem, .4), .092 * thin, .098 * thin), (0.62, .1 * thin, .112 * thin), (0.8, .112 * thin, .128 * thin), (0.93, .1 * thin, .115 * thin)], cloth, sides=8, square=.85)
    if hem <= 0.2:
        p.rings([(hem - .02, .085 * thin, .095 * thin), (0.3, .09 * thin, .1 * thin, 0, -.008), (0.5, .088 * thin, .094 * thin)], cloth, sides=8, square=.85)
    if torn:
        p.ball(.05, .03, .5, .075, skin or BLOOD, scale=(1.1, 1.3, .6))
        p.ball(.03, .035, .5, .1, BLOOD, scale=(1.1, 1.4, .5))
    boot(p, shoe)


def boot(p, color, s=1.0, sole=0x1c1a19):
    p.box(.145 * s, .05, .31 * s, 0, .025, .045, sole, bevel=.012)
    p.box(.135 * s, .11, .29 * s, 0, .095, .045, color, taper=(.85, .55), shift=(0, -.05), bevel=.03)
    p.rings([(.08, .068 * s, .075 * s), (.2, .072 * s, .08 * s)], color, sides=8, square=.8)


def hand(p, x, y, z, color, s=1.0, claw=True):
    p.box(.09 * s, .1 * s, .055 * s, x, y, z, color, bevel=.018)
    for i in range(4):
        fx = x + (i - 1.5) * .024 * s
        bend = .012 * (i % 2)
        p.limb([(fx, y - .04 * s, z, .013 * s), (fx * 1.0, y - .09 * s, z + (.02 + bend) * s, .012 * s),
                (fx, y - .125 * s, z + ((.045 if claw else .03) + bend) * s, .007 * s)], color, sides=4)
    side = 1 if x < 0 else -1
    p.limb([(x + side * .04 * s, y + .02 * s, z, .015 * s), (x + side * .068 * s, y - .04 * s, z + .025 * s, .01 * s)], color, sides=4)


def face(p, y, z, skin, s=1.0, jaw=1.0):
    """Sunken glowing eyes, brow, and a hanging bloody jaw. y is eye height, z the front of the face."""
    dark = 0x2b2a22
    for m in (-1, 1):
        p.box(.085 * s, .07 * s, .03, m * .062 * s, y, z - .012, dark, bevel=.01)
        p.box(.048 * s, .04 * s, .03, m * .062 * s, y, z + .001, EYE, bevel=.008, slot='glow')
        p.box(.1 * s, .03 * s, .05, m * .06 * s, y + .047 * s, z - .002, skin, r=(12, 0, m * 14), bevel=.01)
    p.box(.04 * s, .07 * s, .045, 0, y - .045 * s, z + .008, skin, taper=.6, bevel=.01)
    p.box(.14 * s, .085 * s * jaw, .05, 0, y - .13 * s, z - .014, MOUTH, bevel=.012)
    p.box(.12 * s, .018, .03, 0, y - .1 * s, z + .008, BONE, bevel=0)
    p.box(.1 * s, .016, .03, 0, y - .158 * s * (.6 + .4 * jaw), z + .008, BONE, bevel=0)
    p.box(.13 * s, .035 * s, .09, 0, y - .19 * s * (.6 + .4 * jaw), z - .02, BLOOD, bevel=.012)


def skull(p, skin, y=1.46, s=1.0, x=0, z=0):
    """Head with the chin at `y` + 0.02."""
    p.rings([(y - .06, .068 * s, .07 * s, x, z - .02), (y + .06, .07 * s, .075 * s, x, z - .02)], skin)
    p.rings([(y + .015 * s, .07 * s, .08 * s, x, z + .045 * s), (y + .08 * s, .115 * s, .128 * s, x, z + .02 * s), (y + .2 * s, .146 * s, .155 * s, x, z),
             (y + .31 * s, .15 * s, .165 * s, x, z - .008 * s), (y + .39 * s, .12 * s, .13 * s, x, z - .015 * s), (y + .435 * s, .055 * s, .06 * s, x, z - .015 * s)],
            skin, sides=10, square=.88)
    for m in (-1, 1):
        p.box(.03 * s, .07 * s, .05 * s, x + m * .152 * s, y + .2 * s, z - .01, skin, bevel=.012)


def hair_cap(p, color, y=1.46, s=1.0, back=.05, z=0):
    p.rings([(y + .2 * s, .155 * s, .13 * s, 0, z - .05 * s), (y + .3 * s, .163 * s, .163 * s, 0, z - .025 * s), (y + .4 * s, .137 * s, .145 * s, 0, z - .02 * s), (y + .46 * s, .06 * s, .065 * s, 0, z - .02 * s)],
            color, sides=10, square=.9, var=.12)
    if back:
        p.box(.24 * s, back + .14, .07 * s, 0, y + .22 * s - back / 2, z - .15 * s, color, bevel=.03)


def trunk(p, color, thin=1.0, belly=0.0, hunch=.03, hem=.86, slot='paint', neck=True):
    """Shirt from hip to collar."""
    p.rings([(hem, .19 * thin, .135 * thin), (1.0, (.18 + belly) * thin, (.128 + belly) * thin, 0, belly * .5), (1.2, .222 * thin, .152 * thin, 0, .005),
             (1.34, .268 * thin, .158 * thin, 0, -hunch), (1.435, .25 * thin, .125 * thin, 0, -hunch), (1.495, .11, .095, 0, -hunch * .6)],
            color, sides=10, square=.82, slot=slot)


def wound(p, x, y, z, s=1.0, ribs=False):
    p.ball(.075 * s, x, y, z, DRIED, scale=(1.15, 1.2, .35), rough=.12)
    p.ball(.055 * s, x, y, z + .014, BLOOD, scale=(1.1, 1.2, .4), rough=.15)
    if ribs:
        for i in range(3):
            p.limb([(x - .06 * s, y + (.045 - i * .042) * s, z + .012, .009), (x, y + (.038 - i * .042) * s, z + .042, .011), (x + .06 * s, y + (.045 - i * .042) * s, z + .012, .009)], BONE, sides=4)


def arm(p, m, sleeve, skin, armx=.32, thin=1.0, short=False, slot='paint', bloody=True, stump=False):
    """Hanging arm. Forearm bends forward, so it reaches up when the game lifts it."""
    x = m * armx
    p.limb([(x - m * .02, 1.45, 0, .06 * thin), (x + m * .012, 1.39, 0, .084 * thin), (x + m * .012, 1.27, -.005, .074 * thin), (x + m * .008, 1.13 if short else 1.1, -.01, .07 * thin)], sleeve, sides=8, slot=slot)
    end = skin if short else sleeve
    p.limb([(x + m * .008, 1.18, -.008, .055 * thin), (x + m * .008, 1.09, -.005, .056 * thin), (x + m * .004, .98, .02, .052 * thin), (x, .85, .05, .038 * thin)], end, sides=7, slot='paint' if short else slot)
    if stump:
        p.ball(.05, x, .85, .05, BLOOD, rough=.2)
        p.limb([(x, .87, .045, .018), (x + .005, .77, .06, .014)], BONE, sides=5)
        return
    p.limb([(x, .9, .04, .04 * thin), (x, .82, .055, .034 * thin)], skin, sides=6)
    hand(p, x, .775, .06, BLOOD if bloody else skin, 1.05)


# ---------------------------------------------------------------- player

def player(name='player'):
    c = fresh(name)
    jacket, dark, skin, denim = 0xd06f2e, 0x2b3038, 0xd9a27c, 0x465675
    strap, pack, cap = 0x39322a, 0x5f6a3c, 0x96332c

    t = Part((0, .86, 0))
    trunk(t, jacket, 1.06, hunch=.01, hem=.9)
    t.rings([(.84, .19, .14), (.95, .198, .148)], dark, sides=10, square=.82)
    t.box(.07, .06, .03, 0, .9, .145, 0xb9a26a, bevel=.01)
    t.rings([(1.43, .155, .14), (1.53, .125, .125, 0, -.01)], 0x8f4a1e, sides=10)          # collar
    t.box(.03, .5, .02, 0, 1.2, .163, 0x5a3014, bevel=0)                                      # zip
    t.box(.36, .2, .05, 0, 1.13, .15, 0x3b4540, bevel=.02)                                    # chest rig
    for x in (-.11, 0, .11):
        t.box(.09, .13, .055, x, 1.11, .185, 0x4a5650, bevel=.014)
        t.box(.094, .035, .06, x, 1.165, .187, 0x313a36, bevel=.01)
    for m in (-1, 1):
        t.box(.06, .4, .03, m * .13, 1.29, .15, strap, r=(-8, 0, m * 4), bevel=.01)
        t.box(.06, .03, .3, m * .13, 1.475, 0, strap, r=(0, 0, -m * 16), bevel=.01)
    t.cyl(.024, .024, .11, .135, 1.37, .185, 0x22262b, r=(90, 0, 0), sides=8)                 # chest torch
    t.cyl(.022, .022, .012, .135, 1.37, .243, 0xfff2cc, r=(90, 0, 0), sides=8, slot='glow')
    t.box(.36, .42, .19, 0, 1.2, -.24, pack, bevel=.045, taper=(.9, .85), shift=(0, .02))      # backpack
    t.box(.38, .13, .2, 0, 1.41, -.225, 0x4c5630, bevel=.04)
    t.box(.25, .19, .07, 0, 1.1, -.35, 0x545e34, bevel=.025)
    for m in (-1, 1):
        t.box(.035, .34, .02, m * .09, 1.26, -.345, strap, bevel=0)
        t.box(.07, .2, .13, m * .205, 1.1, -.24, 0x545e34, bevel=.025)
    t.cyl(.075, .075, .46, 0, 1.535, -.235, 0xa08c58, r=(0, 0, 90), sides=9)                   # bedroll
    for m in (-1, 1):
        t.cyl(.08, .08, .03, m * .13, 1.535, -.235, strap, r=(0, 0, 90), sides=9)
        t.cyl(.045, .045, .008, m * .231, 1.535, -.235, 0x7d6c42, r=(0, 0, 90), sides=9)
    t.box(.06, .16, .1, .225, .9, .02, 0x33302c, bevel=.02)                                   # pouch
    finish(t, f'{name}.torso', c)

    h = Part((0, 1.5, 0))
    skull(h, skin, 1.5, 1.06)
    for m in (-1, 1):
        h.box(.045, .03, .02, m * .06, 1.7, .158, 0x201812, bevel=.005)
        h.box(.075, .02, .03, m * .06, 1.733, .157, 0x3a2a20, bevel=.005)
    h.box(.04, .07, .05, 0, 1.665, .17, skin, taper=.6, bevel=.012)
    h.rings([(1.51, .085, .095, 0, .045), (1.57, .128, .14, 0, .025), (1.64, .152, .13, 0, 0)], 0x3a2a20, sides=10, square=.88)  # beard
    h.box(.075, .018, .02, 0, 1.598, .163, 0x8a4c40, bevel=0)
    h.box(.27, .16, .08, 0, 1.67, -.13, 0x3a2a20, bevel=.03)
    h.rings([(1.755, .172, .185, 0, -.012), (1.85, .17, .182, 0, -.015), (1.935, .137, .147, 0, -.018), (1.985, .055, .06, 0, -.018)], cap, sides=10, square=.92)
    h.box(.24, .024, .17, 0, 1.785, .225, 0x7e2a24, r=(10, 0, 0), taper=(1, 1), bevel=.01)
    h.box(.11, .075, .02, 0, 1.845, .16, 0xe8dcc0, r=(-10, 0, 0), bevel=.01)
    h.ball(.018, 0, 1.99, -.018, 0x7e2a24)
    finish(h, f'{name}.head', c)

    # Arms are built already holding the gun, then turned back into the pose the game applies.
    def held(m, wrist, elbow, tag):
        a = Part((m * .34, 1.4, 0), pose=rot(-1.45 * 57.29578, -m * .42 * 57.29578, 0))
        s, e, w = Vector((m * .285, 1.4, 0)), Vector(elbow), Vector(wrist)
        k = lambda u, v, t: tuple(u.lerp(v, t))
        a.ball(.098, *s, jacket, sub=1)
        a.limb([(*s, .09), (*k(s, e, .5), .085), (*e, .072)], jacket, sides=8)
        a.ball(.074, *e, jacket)
        a.limb([(*e, .072), (*k(e, w, .45), .066), (*k(e, w, .82), .055)], jacket, sides=8)
        a.limb([(*k(e, w, .78), .06), (*k(e, w, .86), .06)], 0x8f4a1e, sides=8)
        a.limb([(*k(e, w, .84), .046), (*w, .045)], dark, sides=7)
        a.box(.085, .075, .1, *w, dark, bevel=.025)
        finish(a, f'{name}.{tag}', c)
    held(-1, (-.015, 1.21, .47), (-.33, 1.2, .25), 'armR')
    held(1, (.02, 1.2, .53), (.34, 1.2, .27), 'armL')
    held(1, (.01, 1.225, .8), (.3, 1.2, .42), 'armLong')
    for m, tag in ((1, 'legL'), (-1, 'legR')):
        g = Part((0, .86, 0))
        g.flip = m
        leg(g, denim, 0x5a4030, hem=.18)
        g.box(.13, .15, .05, 0, .47, .085, 0x2f343b, bevel=.025)
        if m < 0:
            g.box(.05, .2, .12, .125, .7, .0, 0x2c2723, bevel=.018)
            g.box(.045, .07, .06, .13, .82, -.01, 0x1f2226, bevel=.012)
            g.rings([(.64, .114, .125), (.68, .116, .128)], 0x2c2723, sides=8, square=.85)
        ob = finish(g, f'{name}.{tag}', c)
        ob.location.x = m * .13
    return c


# ---------------------------------------------------------------- walkers and runners

SKINS = (0x93ad7a, 0x7f9a80, 0xa0a884, 0x86a08f)


def person(name, skin, top, pants, shoe=0x2a2522, thin=1.0, tint=False, short=False, belly=0.0, build=None, headgear=None,
           bald=False, hair=0x2a2320, long_hair=False, stump=None, shorts=False, jaw=1.0, ribs=False, skirt=None):
    c = fresh(name)
    slot = 'tint' if tint else 'paint'
    shirt = 0xffffff if tint else top
    t = Part((0, .86, 0))
    trunk(t, shirt, thin, belly, slot=slot)
    t.rings([(.82, .182 * thin, .132 * thin), (.92, .19 * thin, .14 * thin)], skirt or pants, sides=10, square=.82)
    wound(t, .07, 1.2, .15 * thin, 1.25, ribs)
    wound(t, -.12 * thin, 1.02, .115 * thin + belly, .8)
    t.ball(.08, -.13, 1.4, -.09, DRIED, scale=(1.2, .6, .8), rough=.15)
    if skirt:
        t.rings([(.55, .25, .215), (.72, .225, .18), (.9, .18, .13)], skirt, sides=10, square=.9)
    if build:
        build(t)
    finish(t, f'{name}.torso', c)

    h = Part((0, 1.46, 0))
    skull(h, skin, 1.46, 1.06)
    face(h, 1.68, .162, skin, 1.06, jaw)
    if not bald:
        hair_cap(h, hair, 1.46, 1.06, back=.22 if long_hair else .02)
        if long_hair:
            for m in (-1, 1):
                h.limb([(m * .14, 1.76, .02, .045), (m * .165, 1.6, .03, .04), (m * .15, 1.44, .06, .016)], hair, sides=5)
    else:
        h.box(.3, .08, .1, 0, 1.68, -.13, hair, bevel=.03)
        h.ball(.05, .08, 1.87, .03, BLOOD, scale=(1.2, .5, 1), rough=.2)
    if headgear:
        headgear(h)
    finish(h, f'{name}.head', c)

    for m, tag in ((1, 'armL'), (-1, 'armR')):
        a = Part((m * .32 * thin, 1.4, 0))
        arm(a, m, shirt, skin, .32 * thin, thin, short or (m > 0 and not tint), slot, bloody=m > 0, stump=stump == tag)
        finish(a, f'{name}.{tag}', c)
    for m, tag in ((1, 'legL'), (-1, 'legR')):
        g = Part((0, .86, 0))
        g.flip = m
        if shorts or skirt:
            leg(g, skin if skirt else pants, shoe, skin, hem=.45, thin=thin)
        else:
            leg(g, pants, shoe, skin, thin=thin, torn=m > 0)
        ob = finish(g, f'{name}.{tag}', c)
        ob.location.x = m * .13
    return c


def walkers():
    def office(t):
        t.prism([(-.035, 1.12), (0, 1.07), (.035, 1.12), (.022, 1.42), (-.022, 1.42)], .03, 0x7a2430, at=(-.01, 0, .163), r=(0, 0, 3))
        for m in (-1, 1):
            t.box(.09, .05, .05, m * .06, 1.45, .09, 0xffffff, r=(20, 0, m * -25), bevel=.01, slot='tint')
        t.box(.36, .035, .27, 0, .93, 0, 0x2a2018, bevel=.012)
    person('walker1', SKINS[0], 0, 0x343a48, tint=True, bald=True, hair=0x57452f, belly=.02, build=office)

    def blouse(t):
        t.box(.1, .03, .28, 0, 1.47, 0, 0xffffff, bevel=.01, slot='tint')
        t.limb([(-.2, 1.44, -.09, .018), (0, 1.25, .165, .018), (.19, .98, .13, .018)], 0x3a2a20, sides=4)
        t.box(.09, .2, .24, .24, .88, .02, 0x5a3a28, bevel=.03)
    person('walker2', SKINS[2], 0, 0x3a3340, tint=True, thin=.92, short=True, hair=0x4a3020, long_hair=True, skirt=0x3a3340, build=blouse)

    def hoodie(t):
        t.rings([(1.4, .19, .1, 0, -.1), (1.48, .2, .12, 0, -.13), (1.56, .14, .07, 0, -.17)], 0xffffff, sides=10, slot='tint')
        t.box(.27, .13, .05, 0, 1.0, .145, 0xe0e0e0, taper=(.75, 1), bevel=.02, slot='tint')
        for m in (-1, 1):
            t.limb([(m * .04, 1.44, .13, .008), (m * .045, 1.27, .168, .008)], 0xe8e2d0, sides=4)
    person('walker3', SKINS[1], 0, 0x4a4238, tint=True, hair=0x2a2320, build=hoodie, shoe=0x8a8478)

    def hivis(t):
        trunk(t, 0xc8d43a, 1.05, hem=.93)
        for y, w, d in ((1.05, .2, .15), (1.22, .24, .167)):
            t.rings([(y - .025, w, d, 0, .003), (y + .025, w, d, 0, .003)], 0xe6e6da, sides=10, square=.82)
        for m in (-1, 1):
            t.box(.05, .34, .02, m * .12, 1.33, .155, 0xe6e6da, bevel=0)
            t.box(.05, .4, .02, m * .12, 1.28, -.2, 0xe6e6da, bevel=0)
        wound(t, .05, 1.14, .172, 1.4)

    def hardhat(h):
        h.rings([(1.8, .215, .235), (1.825, .21, .23), (1.83, .18, .2), (1.92, .16, .175), (1.985, .08, .09)], 0xe3b52c, sides=12)
        h.box(.05, .05, .33, 0, 1.955, 0, 0xc99b1e, bevel=.02)
    person('walker4', SKINS[3], 0x4a5a6a, 0x3a4658, shoe=0x7a5a34, build=hivis, headgear=hardhat)

    def scrubs(t):
        t.box(.12, .02, .27, 0, 1.475, 0, 0x9fd0c8, bevel=0)
        t.box(.1, .1, .02, .11, 1.29, .16, 0x5f9a94, bevel=.008)
        t.box(.07, .05, .02, -.1, 1.32, .16, 0xf0ece0, bevel=.006)
        t.limb([(-.09, 1.47, .03, .012), (-.1, 1.33, .165, .012), (0, 1.24, .178, .012), (.09, 1.36, .165, .012), (.09, 1.47, .03, .012)], 0x26282c, sides=4)

    def bun(h):
        h.ball(.075, 0, 1.87, -.16, 0x8a4a28, rough=.06)
    person('walker5', SKINS[2], 0x6fada6, 0x6fada6, shoe=0xd8d4c8, short=True, thin=.95, hair=0x8a4a28, build=scrubs, headgear=bun, stump='armR')

    def bib(t):
        t.rings([(.84, .2, .15), (1.02, .2, .152), (1.12, .215, .16)], 0x3d5578, sides=10, square=.82)
        t.box(.26, .2, .03, 0, 1.2, .16, 0x3d5578, bevel=.012)
        t.box(.13, .09, .02, 0, 1.21, .18, 0x4c668c, bevel=.008)
        for m in (-1, 1):
            t.limb([(m * .11, 1.29, .165, .018), (m * .13, 1.46, .05, .018), (m * .1, 1.42, -.17, .018), (m * .05, 1.1, -.165, .018)], 0x3d5578, sides=4)
            t.ball(.02, m * .11, 1.28, .18, 0xc9a85a)

    def beard(h):
        h.rings([(1.8, .175, .185, 0, -.01), (1.88, .172, .182, 0, -.015), (1.95, .11, .12, 0, -.02)], 0x4f6b45, sides=10)
        h.box(.23, .022, .16, .03, 1.815, .22, 0x40583a, r=(8, 14, 0), bevel=.01)
    person('walker6', SKINS[1], 0x8c4238, 0x3d5578, shoe=0x4a3626, belly=.045, hair=0x6e6a62, build=bib, headgear=beard)


def runners():
    """Lean and always red, so they stand out as the fast ones."""
    def number(t):
        t.box(.17, .14, .02, -.03, 1.1, .145, 0xe8e2d2, r=(0, 0, 5), bevel=.004)
        t.box(.09, .05, .025, -.03, 1.1, .147, 0x26282c, r=(0, 0, 5), bevel=0)

    def band(h):
        h.rings([(1.775, .168, .178, 0, -.01), (1.82, .168, .178, 0, -.01)], 0xe8dcc8, sides=10, square=.9)
    person('runner1', SKINS[0], 0xc4362c, 0x262a34, thin=.84, short=True, shorts=True, shoe=0xd86a2a, build=number, headgear=band, ribs=True, jaw=1.3)

    def hood(h):
        h.rings([(1.5, .16, .13, 0, -.05), (1.65, .195, .17, 0, -.045), (1.82, .19, .19, 0, -.03), (1.93, .13, .14, 0, -.04), (1.97, .04, .05, 0, -.06)], 0xa82c26, sides=10, square=.92)
        face(h, 1.68, .172, SKINS[1], 1.06, 1.3)

    def track(t):
        t.box(.03, .5, .02, 0, 1.2, .14, 0xe8dcc8, bevel=0)
    person('runner2', SKINS[1], 0xb8302a, 0x3a3f4a, thin=.86, build=track, headgear=hood, shoe=0xb8b2a4, jaw=1.3)

    def tank(t):
        for m in (-1, 1):
            t.ball(.08, m * .19, 1.42, -.03, SKINS[3], scale=(1, .8, .9))
        for i in range(4):
            t.ball(.028, 0, 1.12 + i * .08, -.155 - (.02 if i > 1 else 0), 0x7f1f1c)

    def mohawk(h):
        for i in range(6):
            a = -.13 + i * .055
            h.box(.045, .13 - abs(i - 2.5) * .012, .06, 0, 1.94 - abs(i - 2) * .022, a, 0xd8482e, taper=(.4, .7), r=(-20 + i * 7, 0, 0), bevel=.01)
    person('runner3', SKINS[3], 0xcf4030, 0x47505e, thin=.82, short=True, bald=True, hair=0x55604e, build=tank, headgear=mohawk, ribs=True, jaw=1.4)


# ---------------------------------------------------------------- brutes

def brute(name, skin, cloth, pants, kind):
    c = fresh(name)
    t = Part((0, .9, 0))
    t.rings([(.84, .36, .3), (1.0, .43, .4, 0, .06), (1.25, .5, .43, 0, .06), (1.52, .6, .41, 0, 0), (1.76, .58, .36, 0, -.05), (1.92, .36, .28, 0, -.08), (2.0, .17, .17, 0, -.05)],
            skin, sides=12, square=.85)
    t.rings([(.8, .37, .31), (.98, .415, .37, 0, .03)], pants, sides=12, square=.85)
    for m in (-1, 1):
        t.ball(.2, m * .4, 1.88, -.06, skin, scale=(1.25, .85, 1.1))
        if kind != 'riot':
            t.ball(.2, m * .23, 1.62, .3, skin, scale=(1.15, .8, .6))
    for i in range(5):  # spine
        t.ball(.055, 0, 1.3 + i * .15, -.38 + abs(i - 2.5) * .02, BONE if i % 2 else skin, scale=(1, .8, 1))
    if kind == 'torn':
        t.rings([(.95, .45, .4, 0, .05), (1.25, .525, .455, 0, .055), (1.5, .62, .425), (1.66, .625, .4, 0, -.03)], cloth, sides=12, square=.85, slot='tint')
        t.box(.12, .5, .4, .4, 1.75, -.02, 0xffffff, r=(0, 0, 14), bevel=.04, slot='tint')
        wound(t, -.2, 1.28, .47, 2.6, True)
    elif kind == 'riot':
        t.rings([(1.0, .47, .44, 0, .06), (1.3, .565, .49, 0, .05), (1.55, .65, .46), (1.8, .6, .42, 0, -.05), (1.93, .4, .31, 0, -.07)], 0x2b323c, sides=12, square=.8)
        t.box(.7, .42, .1, 0, 1.5, .43, 0x39424e, r=(-6, 0, 0), bevel=.05)
        t.box(.5, .12, .03, 0, 1.56, .49, 0xd8dade, r=(-6, 0, 0), bevel=.01)
        t.box(.6, .22, .1, 0, 1.18, .47, 0x39424e, bevel=.05)
        for m in (-1, 1):
            t.box(.36, .13, .42, m * .52, 2.0, -.05, 0x39424e, r=(0, 0, -m * 22), bevel=.05)
        wound(t, .24, 1.3, .53, 1.7)
    else:
        t.box(.72, .8, .06, 0, 1.22, .47, 0xcfc6b0, r=(-4, 0, 0), taper=(.72, 1), bevel=.025)
        t.rings([(1.05, .455, .425, 0, .055), (1.11, .465, .435, 0, .055)], 0x8a7a5e, sides=12, square=.85)
        t.ball(.2, .08, 1.3, .5, BLOOD, scale=(1.1, 1.3, .2), rough=.2)
        t.ball(.13, -.17, 1.02, .5, DRIED, scale=(1, 1.3, .25), rough=.2)
        for m in (-1, 1):
            t.limb([(m * .24, 1.6, .44, .03), (m * .28, 1.9, .16, .03), (m * .24, 1.98, -.14, .03)], 0x8a7a5e, sides=5)
    finish(t, f'{name}.torso', c, reach=.8)

    h = Part((0, 1.92, 0))
    skull(h, skin, 1.9, 1.12, z=.07)
    face(h, 2.13, .245, skin, 1.2, 1.2)
    if kind == 'riot':
        h.rings([(2.12, .2, .2, 0, .03), (2.22, .215, .225, 0, .05), (2.33, .19, .2, 0, .05), (2.42, .09, .1, 0, .04)], 0x2b323c, sides=12)
        h.box(.34, .07, .05, 0, 2.26, .27, 0x9fb4c4, r=(-25, 0, 0), bevel=.015)
    elif kind == 'torn':
        h.box(.3, .06, .22, 0, 2.38, .03, 0x2a2620, taper=.7, bevel=.02, var=.1)
        h.ball(.07, .12, 2.32, .1, BLOOD, scale=(1, .8, 1), rough=.2)
    else:
        h.rings([(2.28, .185, .195, 0, .06), (2.36, .19, .2, 0, .06), (2.42, .15, .16, 0, .06)], 0xcfc6b0, sides=12)
    finish(h, f'{name}.head', c)

    for m, tag in ((1, 'armL'), (-1, 'armR')):
        a = Part((m * .72, 1.78, 0))
        x = m * .72
        big = 1.12 if m > 0 else 1.0  # one arm is swollen
        a.ball(.25 * big, x, 1.76, 0, skin, scale=(1, 1, .95))
        a.limb([(x, 1.76, 0, .2 * big), (x + m * .04, 1.55, -.01, .19 * big), (x + m * .03, 1.33, 0, .145 * big)], skin, sides=9)
        a.limb([(x + m * .03, 1.36, 0, .15 * big), (x + m * .02, 1.16, .04, .19 * big), (x, .95, .08, .14 * big)], skin, sides=9)
        if kind == 'riot':
            a.box(.42 * big, .3, .42 * big, x + m * .02, 1.14, .05, 0x39424e, taper=.95, bevel=.05)
        elif kind == 'torn':
            a.limb([(x, 1.82, 0, .235 * big), (x + m * .04, 1.6, -.01, .225 * big)], 0xffffff, sides=9, slot='tint')
        else:
            a.limb([(x + m * .02, 1.14, .04, .2 * big), (x + m * .01, 1.04, .06, .18 * big)], 0x8a7a5e, sides=9)
        for i in range(3):
            a.ball(.045, x + m * .15, 1.5 - i * .12, .08 - i * .04, 0xb0a868, rough=.1)
        a.box(.27 * big, .24, .24 * big, x, .85, .09, BLOOD, bevel=.06)
        for i in range(4):
            a.box(.06, .15, .1, x + (i - 1.5) * .068, .72, .15, DRIED if i % 2 else BLOOD, r=(-25, 0, 0), bevel=.02)
        finish(a, f'{name}.{tag}', c, reach=.8)
    for m, tag in ((1, 'legL'), (-1, 'legR')):
        g = Part((0, .9, 0))
        g.flip = m
        g.rings([(.1, .125, .135), (.3, .155, .165, 0, -.01), (.5, .15, .165), (.75, .19, .205), (.96, .185, .2)], pants, sides=9, square=.85)
        g.ball(.09, .02, .5, .13, skin, scale=(1, 1.1, .5))
        boot(g, 0x2f2823, 1.9)
        ob = finish(g, f'{name}.{tag}', c)
        ob.location.x = m * .27
    return c


def brutes():
    brute('brute1', 0x8ea877, 0xffffff, 0x3b3f48, 'torn')
    brute('brute2', 0x7f9a80, 0, 0x262b34, 'riot')
    brute('brute3', 0xa3a487, 0, 0x4a4238, 'butcher')
