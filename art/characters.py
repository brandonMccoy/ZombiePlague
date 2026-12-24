"""Player and zombies: realistic proportions, sculpted from overlapping shapes by lib.figure.

They stand on y = 0 and face +z, about 1.78 m tall before `size`. src/assets/characters.ts turns the joints into bones.
"""
import math
import numpy as np
from mathutils import Vector
from lib import Part, BONE, figure, fresh, rnd

FLESH, BLOOD, TEETH, MAW = 0x6e2a24, 0x5a1310, 0xb8a878, 0x140807
SIN, COS = math.sin(math.radians(35)), math.cos(math.radians(35))
SHOULDER, HIP, KNEE = (.185, 1.43, -.015), (.095, .92, 0), (.112, .49, .008)


def along(m, d, z=0.0, side=0.0):
    """A point d metres down the raised arm on side m."""
    return (m * (SHOULDER[0] + SIN * d + COS * side), SHOULDER[1] - COS * d + SIN * side, SHOULDER[2] + z)


def joints():
    j = {'torso': (0, .96, 0), 'head': (0, 1.53, -.01)}
    for m, s in ((1, 'L'), (-1, 'R')):
        j['arm' + s], j['fore' + s], j['hand' + s] = along(m, 0), along(m, .285), along(m, .56, .02)
        j['leg' + s], j['shin' + s] = (m * HIP[0], *HIP[1:]), (m * KNEE[0], *KNEE[1:])
    return j


class Body:
    def __init__(self, seed, bulk=1.0, belly=0.0):
        self.soft, self.hard = Part(), Part()
        self.seed, self.k, self.belly = seed, bulk, belly
        self.blood, self.carve = [], []
        self.tears, self.under = [], 0
        rnd.seed(seed)

    def on(self, bone, mat, slot='paint'):
        self.soft.bone, self.soft.mat, self.soft.slot = BONE[bone], mat, slot
        return self.soft

    def rig(self, bone, mat):
        self.hard.bone, self.hard.mat = BONE[bone], mat
        return self.hard

    def head(self, skin, gaunt=1.0, jaw=.012, eyes=0xd8dca0, mouth=True, bite=0):
        p = self.on('head', 'skin')
        p.limb([(0, 1.44, -.02, .062), (0, 1.5, -.012, .054), (0, 1.58, 0, .052)], skin, sides=12)
        for m in (-1, 1):  # the cords of the neck, and the muscle down to the shoulder
            p.limb([(m * .06, 1.625, -.015, .014), (m * .045, 1.54, .022, .016), (m * .018, 1.462, .045, .014)], skin, sides=8)
            p.limb([(m * .03, 1.57, -.04, .03), (m * .07, 1.5, -.04, .034), (m * .14, 1.452, -.03, .032)], skin, sides=8)
        p.ball(.1, 0, 1.69, -.012, skin, scale=(.8, .98, .98), sub=3)
        p.rings([(1.545 - jaw, .03, .025, 0, .062), (1.565 - jaw, .05, .05, 0, .04), (1.61, .064, .07, 0, .018), (1.66, .07, .08, 0, .005)], skin, sides=14, square=.9)
        for m in (-1, 1):
            p.ball(.024, m * .045, 1.647, .062, skin, scale=(1.1, .7, .9), sub=2)              # cheekbones
            p.box(.045, .016, .03, m * .034, 1.698, .08, skin, r=(0, m * 14, -m * 6), bevel=.006)  # brow
            p.ball(.02, m * .08, 1.665, -.008, skin, scale=(.45, 1.35, .8), sub=2)               # ears
            self.carve += [(m * .078, 1.7, .045, .032, .007 * gaunt), (m * .034, 1.674, .09, .027, .019), (m * .055, 1.61, .055, .035, .011 * gaunt)]
            if eyes:
                p.ball(.0115, m * .034, 1.673, .073, eyes, sub=2, slot='glow', mat='glass')
        p.limb([(-.024, 1.6235, .083, .008), (0, 1.626, .092, .009), (.024, 1.6235, .083, .008)], skin, sides=6)       # upper lip
        p.limb([(0, 1.69, .084, .009), (0, 1.655, .102, .013), (0, 1.643, .092, .013)], skin, sides=8)
        if mouth:
            p.ball(.026, 0, 1.6 - jaw * .5, .078, MAW, scale=(1.05, .55 + jaw * 22, .55), sub=2, mat='gore')
            p.box(.036, .009, .012, 0, 1.612, .088, TEETH, bevel=0, mat='plain')
            p.box(.032, .009, .012, 0, 1.588 - jaw * 1.2, .084, TEETH, bevel=0, mat='plain')
            self.blood.append((0, 1.575, .085, .05))
        if bite:  # torn cheek and scalp
            self.carve.append((bite * .06, 1.62, .06, .045, .016))
            self.blood += [(bite * .062, 1.615, .055, .06), (-bite * .05, 1.76, 0, .055)]

    def hair(self, color, long=0.0, thin=False):
        p = self.on('head', 'leaf')
        p.ball(.106, 0, 1.704, -.024, color, scale=(.82, .93, .94), sub=3)
        if long:
            for i in range(7):
                a = math.radians(-120 + i * 40 + 180)
                x, z = math.sin(a) * .078, math.cos(a) * .085 - .02
                if z < .045:
                    p.limb([(x, 1.7, z, .028), (x * 1.12, 1.6, z * 1.1 - .006, .024), (x * 1.2, 1.6 - long, z * 1.2 - .012, .01)], color, sides=6)

    def torso(self, color, mat='cloth', slot='paint', hem=.86, open_neck=None, skin=0x8a8a72):
        k, b = self.k, self.belly
        if open_neck is not None:
            self.on('torso', 'skin').rings([(1.2, .13 * k, .09 * k), (1.38, .15 * k, .09), (1.465, .075, .068, 0, -.015)], skin, sides=14)
        p = self.on('root', mat, slot)
        p.rings([(hem, .163 * k, .118 * k), (.97, .16 * k, (.116 + b * .7) * k, 0, b * .5)], color, sides=16, square=.9)
        p = self.on('torso', mat, slot)
        p.rings([(.95, .16 * k, (.115 + b * .7) * k, 0, b * .5), (1.08, .15 * k + b * .4, (.108 + b) * k, 0, b * .7), (1.22, .17 * k, (.12 + b * .4) * k, 0, .004),
                 (1.33, .183 * k, .122 * k, 0, -.006), (1.41, .17 * min(k, 1.22), .1 * k, 0, -.018), (1.45, .11 * k, .078, 0, -.018), (1.475, .066, .062, 0, -.014)], color, sides=16, square=.88)
        for m in (-1, 1):
            p.limb([(m * .05, 1.45, -.02, .05), (m * .13 * min(k, 1.15), 1.435 - .06 * max(0, k - 1.1), -.018, .058 * k), (m * .185 * min(k, 1.12), 1.41 - .14 * max(0, k - 1.1), -.015, .062 * k)], color, sides=10)
            p.ball(.085 * k, m * .085 * k, 1.325, .062 + b * .2, color, scale=(1, .8, .62), sub=2)                    # chest
            p.ball(.085 * k, m * .095 * k, 1.33, -.075, color, scale=(.9, 1.15, .55), sub=2)                          # shoulder blade
        for m in (-1, 1):
            self.on('root', mat, slot).ball(.09 * k, m * .075, .915, -.055, color, scale=(1, .95, .8), sub=2)

    def arm(self, m, sleeve, skin, length='long', mat='cloth', slot='paint', glove=None, stump=False):
        side, k = 'L' if m > 0 else 'R', self.k
        P = lambda d, r, z=0.0: (*along(m, d, z), r * k)
        end = {'long': .52, 'short': .17, 'none': -.1, 'torn': .33}[length]
        p = self.on('arm' + side, 'skin')
        p.limb([P(0, .054), P(.06, .056), P(.13, .05, .006), P(.21, .042, .004), P(.285, .036)], skin, sides=12)
        p.ball(.055 * k, *along(m, .015), skin, sub=2)
        if stump:
            g = self.on('fore' + side, 'skin')
            g.limb([P(.27, .038), P(.35, .042), P(.41, .036)], skin, sides=10)
            g = self.on('fore' + side, 'gore')
            g.ball(.036 * k, *along(m, .42), FLESH, rough=.2, sub=2)
            g.limb([P(.4, .013), P(.47, .012), P(.5, .008)], TEETH, sides=7, mat='plain')
            self.blood.append((*along(m, .41), .08))
        else:
            p = self.on('fore' + side, 'skin')
            p.limb([P(.265, .036), P(.31, .043, -.002), P(.36, .045), P(.44, .035, .008), P(.53, .025, .016), P(.56, .024, .018)], skin, sides=12)
            hand, hm = (glove, 'leather') if glove else (skin, 'skin')
            p = self.on('fore' + side, hm)
            p.limb([P(.54, .025, .017), P(.58, .034, .02), P(.625, .034, .022), P(.645, .025, .024)], hand, sides=10)
            for i in range(4):
                s = (i - 1.5) * .019
                curl = .012 + .01 * ((i * 7 + self.seed) % 3)
                p.limb([(*along(m, .63, .022 + s * .9, 0), .0125), (*along(m, .675, .03 + s * 1.15 + curl * .4, -m * 0), .011), (*along(m, .715, .034 + s * 1.2 + curl, 0), .008)], hand, sides=6)
            p.limb([(*along(m, .575, .045), .013), (*along(m, .615, .07), .011), (*along(m, .645, .08), .008)], hand, sides=6)
        if end > 0:
            p = self.on('arm' + side, mat, slot)
            cuts = [d for d in (0, .1, .2, .285) if d < end]
            wide = lambda d: float(np.interp(d, (0, .07, .15, .22, .29), (.063, .067, .06, .053, .056)))
            p.limb([P(d, wide(d)) for d in cuts] + [P(min(end, .3), wide(end) + .004)], sleeve, sides=12)
            p.ball(.064 * k, *along(m, .01), sleeve, sub=2)
            if end > .3:
                p = self.on('fore' + side, mat, slot)
                p.limb([P(.25, .054), P(.3, .057, -.004), P(.36, .053, .002), P(min(end, .45), .044, .01), P(end - .02, .038, .015), P(end, .041, .016)], sleeve, sides=12)
            if length != 'long' or rnd.random() < .5:  # rags at the cuff
                bone = 'fore' if end > .3 else 'arm'
                p = self.on(bone + side, mat, slot)
                for i in range(5):
                    a = i * 1.26 + self.seed
                    r = (wide(end) if end < .3 else .04) * k
                    dx, dz, d2 = math.cos(a) * r, math.sin(a) * r, end + rnd.uniform(.03, .075)
                    p.limb([(*along(m, end - .03, dz, dx), .015), (*along(m, d2, dz * 1.05, dx * 1.05), .007)], sleeve, sides=5)

    def legs(self, cloth, skin, shoe, length='long', mat='cloth', torn=0, boots=False, barefoot=False):
        k = 1 + (self.k - 1) * .8
        for m, side in ((1, 'L'), (-1, 'R')):
            X = lambda y: m * (HIP[0] + (.92 - y) * .042)
            P = lambda y, r, z=0.0: (X(y), y, z, r * k)
            if length != 'long' or torn == m:
                p = self.on('shin' + side, 'skin')
                p.limb([P(.52, .054), P(.46, .05, .004), P(.36, .054, -.014), P(.22, .04, -.012), P(.09, .034, -.012)], skin, sides=12)
            p = self.on('leg' + side, mat)
            p.limb([P(.96, .084), P(.87, .097, -.006), P(.74, .088, .008), P(.6, .07, .01), P(.5, .063, .014)], cloth, sides=14)
            if length == 'long':
                low = .27 if torn == m else .085
                p = self.on('shin' + side, mat)
                p.limb([P(.53, .064, .014), P(.45, .062, .006), P(.34, .066, -.016)] + ([P(.2, .056, -.014), P(.13, .06, -.01), P(low, .063, -.006)] if low < .2 else [P(low, .06, -.012)]), cloth, sides=14)
                if low > .2:
                    for i in range(6):
                        a = i * 1.05
                        p.limb([(X(.3) + math.cos(a) * .052, .29, math.sin(a) * .052 - .012, .015), (X(.2) + math.cos(a) * .054, rnd.uniform(.17, .23), math.sin(a) * .054 - .012, .007)], cloth, sides=5)
                    self.carve.append((X(.4), .4, .05, .06, .014))
                    self.blood.append((X(.38), .38, .05, .1))
            p = self.on('shin' + side, 'skin' if barefoot else 'leather')
            x = X(.05)
            if boots:
                p.limb([P(.27, .054, -.01), P(.16, .05, -.012), P(.08, .048, -.01)], shoe, sides=12)
            p.rings([(0, .046, .128, x + m * .006, .042), (.028, .047, .13, x + m * .006, .042), (.062, .043, .108, x, .028), (.1, .036, .055, x, -.012), (.125, .034, .046, x, -.014)], shoe, sides=14, square=.85)

    def build(self, name, size=1.0, tris=7000, folds=1.0, c=None, extra=()):
        c = c or fresh(name)
        ob = figure(name, c, self.soft, self.hard, joints(), self.blood, self.carve, size, tris=tris, folds=folds, seed=self.seed, tears=self.tears, under=self.under)
        return ob


# ---------------------------------------------------------------- player

def player():
    b = Body(3, 1.06)
    jacket, black, skin, strap = 0x4a4f3e, 0x23252a, 0xb98a68, 0x2e2a22
    b.head(skin, .5, 0, eyes=None, mouth=False)
    p = b.on('head', 'leaf')
    p.rings([(1.538, .04, .04, 0, .056), (1.565, .062, .06, 0, .036), (1.62, .074, .07, 0, .012), (1.645, .078, .05, 0, -.015)], 0x2a1d14, sides=14)      # beard
    p.ball(.104, 0, 1.69, -.026, 0x2a1d14, scale=(.83, .85, .92), sub=3)
    p = b.on('head', 'cloth')
    p.rings([(1.708, .094, .112, 0, -.012), (1.75, .094, .112, 0, -.014), (1.79, .078, .092, 0, -.016), (1.812, .035, .04, 0, -.016)], 0x2a2d28, sides=16)  # worn cap
    p.box(.135, .015, .1, 0, 1.722, .125, 0x24261f, r=(12, 0, 0), bevel=.006)
    b.torso(jacket, 'leather')
    p = b.on('torso', 'cloth')
    p.rings([(1.42, .1, .085, 0, -.02), (1.475, .088, .084, 0, -.012), (1.515, .076, .078, 0, -.008)], 0x3e3a34, sides=14)          # scarf
    p.limb([(.05, 1.47, .06, .024), (.06, 1.36, .118, .026), (.045, 1.24, .13, .018)], 0x3e3a34, sides=8)
    for m in (-1, 1):
        b.arm(m, jacket, skin, 'long', 'leather', glove=black)
    b.legs(0x3a4250, skin, 0x2e2620, boots=True)
    b.blood = [(.14, 1.0, .1, .07), (-.12, .6, .06, .07)]

    h = b.rig('torso', 'cloth')
    h.box(.3, .2, .035, 0, 1.17, .135, 0x33372f, bevel=.012)                                                                           # chest rig
    for x in (-.095, 0, .095):
        h.box(.08, .13, .045, x, 1.15, .162, 0x3f4437, bevel=.012)
        h.box(.084, .04, .05, x, 1.205, .165, 0x2c3028, bevel=.008)
        h.box(.016, .03, .006, x, 1.18, .192, 0x15161a, bevel=0, mat='rubber')
    for m in (-1, 1):
        h.limb([(m * .09, 1.25, .142, .017), (m * .1, 1.4, .112, .017), (m * .1, 1.487, .0, .017), (m * .1, 1.42, -.13, .017)], strap, sides=5)
        h.limb([(m * .14, 1.12, .125, .014), (m * .185, 1.08, 0, .014), (m * .13, 1.08, -.13, .014)], strap, sides=5)
    h.box(.29, .38, .15, 0, 1.22, -.215, 0x434732, bevel=.04, taper=(.86, .8), shift=(0, .02), segs=3)                                  # pack
    h.box(.27, .1, .17, 0, 1.415, -.2, 0x3a3e2c, bevel=.035, segs=3)
    h.box(.2, .17, .06, 0, 1.14, -.31, 0x3a3e2c, bevel=.022)
    for m in (-1, 1):
        h.box(.055, .17, .1, m * .165, 1.13, -.21, 0x3a3e2c, bevel=.02)
        h.box(.022, .33, .012, m * .07, 1.25, -.3, strap, bevel=0)
    h.cyl(.058, .058, .37, 0, 1.51, -.195, 0x5e5540, r=(0, 0, 90), sides=14)
    for m in (-1, 1):
        h.cyl(.061, .061, .02, m * .1, 1.51, -.195, strap, r=(0, 0, 90), sides=14)
    h.cyl(.021, .021, .1, .1, 1.36, .15, 0x16181b, r=(90, 0, 0), sides=12, mat='gun')                                                     # torch
    h.cyl(.026, .023, .025, .1, 1.36, .205, 0x16181b, r=(90, 0, 0), sides=12, mat='gun')
    h.cyl(.02, .02, .004, .1, 1.36, .219, 0xfff2cc, r=(90, 0, 0), sides=12, slot='glow', mat='glass')
    h.box(.055, .1, .03, -.1, 1.36, .13, 0x1b1d20, bevel=.006, mat='rubber')                                                              # radio
    h.limb([(-.12, 1.4, .13, .005), (-.125, 1.52, .125, .004)], 0x1b1d20, sides=5, mat='rubber')
    h = b.rig('root', 'leather')
    h.rings([(.915, .178, .135), (.955, .176, .135)], 0x2b221a, sides=18, square=.9)
    h.box(.05, .045, .015, 0, .935, .137, 0x8a8478, bevel=.005, mat='gun')
    for x, z in ((.165, .06), (.175, -.04), (-.13, -.1)):
        h.box(.05, .09, .07, x, .91, z, 0x2f2b22, bevel=.014)
    h = b.rig('legR', 'leather')
    h.box(.035, .16, .08, -.195, .77, .01, 0x211c17, bevel=.012)
    h.box(.03, .06, .045, -.198, .875, 0, 0x17191c, r=(14, 0, 0), bevel=.008, mat='gun')
    h.rings([(.72, .101, .101, -.105, .004), (.745, .102, .102, -.105, .004)], 0x211c17, sides=14)
    for m, s in ((1, 'L'), (-1, 'R')):
        h = b.rig('shin' + s, 'rubber')
        h.box(.095, .13, .035, m * .114, .49, .07, 0x1f2124, bevel=.016)
    return b.build('player', tris=11000)


# ---------------------------------------------------------------- walkers and runners

BRUTE_SKIN = 0x7d7560  # they stand in the torchlight, where paler skin looks like chalk
SKINS = (0x7d8468, 0x6f7a72, 0x8f8a74, 0x6b6f5c, 0x9a9484, 0x5e5a4e)


def zombie(name, seed, skin, pants, shoe, top=0xffffff, slot='tint', sleeve='long', legs='long', hair=0x1e1814, long_hair=0.0, bulk=1.0, belly=0.0,
           torn=1, bite=1, jaw=.012, ribs=False, stump=0, bare=False, extra=None, size=1.0, mat='cloth', boots=False, tris=7000, blood=()):
    b = Body(seed, bulk, belly)
    b.head(skin, 1.2, jaw, bite=bite)
    if hair is not None:
        b.hair(hair, long_hair)
    if bare:
        b.torso(skin, 'skin', hem=.94)
    else:
        b.torso(top, mat, slot, open_neck=True, skin=skin)
    for m in (-1, 1):
        b.arm(m, top, skin, 'none' if bare else ('torn' if sleeve == 'long' and m == bite else sleeve), mat, slot, stump=stump == m)
    b.legs(pants, skin, shoe, legs, torn=torn if legs == 'long' else 0, boots=boots)
    # An open wound in the belly or ribs, and what it did to the clothes below it.
    x = .05 * bite
    b.carve.append((x, 1.12, .12 * bulk + belly, .085, .034))
    b.blood += [(x, 1.12, .12 * bulk + belly, .13), (x, .95, .11, .1), (0, 1.42, .08, .1), (-x * 2, 1.36, -.12, .1), (*along(1, .62), .1), (*along(-1, .6), .085), *blood]
    p = b.on('torso', 'gore')
    p.ball(.05, x, 1.1, .085 * bulk + belly, FLESH, rough=.25, sub=2)
    if ribs:
        for i in range(4):
            for m in (-1, 1):
                p.limb([(m * .02, 1.32 - i * .045, .112 * bulk, .008), (m * .075, 1.31 - i * .047, .105 * bulk, .0095), (m * .13, 1.33 - i * .045, .06 * bulk, .008)], 0x8f8468, sides=6, mat='skin')
        b.blood.append((-.06, 1.27, .1, .09))
    if extra:
        extra(b)
    return b.build(name, size, tris)


def walkers():
    def office(b):
        p = b.on('torso', 'cloth')
        p.limb([(0, 1.45, .066, .014), (.012, 1.35, .125, .017), (.03, 1.2, .134, .02), (.045, 1.05, .13, .012)], 0x3a1518, sides=6)
        h = b.rig('root', 'leather')
        h.rings([(.92, .17, .126), (.95, .169, .126)], 0x1c1612, sides=16, square=.9)
    zombie('walker1', 11, SKINS[0], 0x24272e, 0x17130f, hair=None, belly=.02, extra=office)

    def dress(b):
        p = b.on('root', 'cloth')
        p.rings([(.6, .2, .165), (.72, .192, .152), (.86, .172, .128), (.98, .15, .112)], 0x2c2830, sides=18)
        for i in range(9):
            a = i * .7
            p.limb([(math.sin(a) * .185, .62, math.cos(a) * .15, .018), (math.sin(a) * .2, rnd.uniform(.48, .56), math.cos(a) * .165, .008)], 0x2c2830, sides=5)
    zombie('walker2', 12, SKINS[2], 0x2c2830, 0x2a1a18, sleeve='short', legs='short', long_hair=.16, bulk=.9, hair=0x241812, extra=dress, size=.96, bite=-1)

    def hood(b):
        p = b.on('torso', 'cloth', 'tint')
        p.rings([(1.4, .12, .06, 0, -.09), (1.46, .12, .07, 0, -.1), (1.54, .09, .045, 0, -.12)], 0xffffff, sides=14)
        p.box(.2, .12, .03, 0, 1.0, .118, 0xffffff, taper=(.7, 1), bevel=.01)
    zombie('walker3', 13, SKINS[1], 0x2b2c30, 0x4a4844, torn=-1, extra=hood, ribs=True)

    def worker(b):
        p = b.on('torso', 'cloth')
        p.rings([(.99, .18, .138), (1.2, .19, .142), (1.33, .197, .138, 0, -.006), (1.42, .165, .11, 0, -.018), (1.455, .1, .085, 0, -.018)], 0x8f8a2c, sides=16, square=.88)
        for y in (1.06, 1.2):
            p.rings([(y - .022, .194, .148), (y + .022, .196, .149)], 0x8a8a80, sides=16, square=.88, mat='plain')
        h = b.rig('head', 'rubber')
        h.rings([(1.722, .122, .145, 0, -.005), (1.732, .122, .143, 0, -.006), (1.736, .1, .118, 0, -.012), (1.79, .092, .108, 0, -.014), (1.828, .06, .072, 0, -.016), (1.84, .02, .025, 0, -.016)], 0x9a7a24, sides=20)
        h.box(.026, .016, .2, 0, 1.832, -.016, 0x8a6c1e, bevel=.006)
    zombie('walker4', 14, SKINS[3], 0x2c3440, 0x4a3420, 0x39434e, 'paint', extra=worker, boots=True, bulk=1.05)

    def nurse(b):
        b.on('head', 'leaf').ball(.042, 0, 1.76, -.105, 0x3c2114, rough=.1, sub=2)
        h = b.rig('torso', 'rubber')
        h.limb([(-.07, 1.46, .02, .007), (-.075, 1.36, .115, .007), (0, 1.25, .137, .007), (.06, 1.32, .13, .007), (.07, 1.46, .02, .007)], 0x15161a, sides=6)
        h.box(.05, .035, .006, .08, 1.3, .13, 0xb8b4a8, bevel=0, mat='plain')
    zombie('walker5', 15, SKINS[4], 0x4a6e6c, 0x9a968a, 0x4a6e6c, 'paint', sleeve='short', hair=0x3c2114, stump=-1, bulk=.94, extra=nurse, size=.97, torn=0, blood=((0, 1.2, .12, .13),))

    def overalls(b):
        p = b.on('torso', 'cloth')
        p.rings([(.95, .178, .15, 0, .02), (1.06, .182, .16, 0, .03), (1.12, .18, .15, 0, .02)], 0x2e3c50, sides=16, square=.9)
        p.box(.2, .2, .03, 0, 1.2, .135, 0x2e3c50, bevel=.01)
        for m in (-1, 1):
            p.limb([(m * .085, 1.29, .134, .014), (m * .1, 1.44, .05, .014), (m * .09, 1.42, -.115, .014), (m * .04, 1.1, -.13, .014)], 0x2e3c50, sides=6)
        p = b.on('head', 'leaf')
        p.rings([(1.5, .035, .03, 0, .065), (1.56, .06, .055, 0, .04), (1.62, .073, .065, 0, .012)], 0x4a4640, sides=12)
        p = b.on('head', 'cloth')
        p.rings([(1.715, .093, .11, 0, -.012), (1.76, .09, .106, 0, -.014), (1.805, .045, .05, 0, -.016)], 0x39422e, sides=16)
        p.box(.125, .014, .09, .02, 1.728, .115, 0x2e3626, r=(10, 14, 0), bevel=.005)
    zombie('walker6', 16, SKINS[5], 0x2e3c50, 0x33271c, 0x5a2c26, 'paint', belly=.04, bulk=1.08, extra=overalls, boots=True)


def runners():
    """Lean, torn open and in dark red, so the fast ones still stand out."""
    zombie('runner1', 21, SKINS[0], 0x1c1e24, 0x5a3424, 0x6e1c18, 'paint', sleeve='short', legs='short', bulk=.88, jaw=.026, ribs=True, blood=((.1, 1.3, .08, .13),))

    def hoodie(b):
        p = b.on('head', 'cloth')
        p.rings([(1.5, .085, .07, 0, -.03), (1.58, .108, .1, 0, -.028), (1.68, .112, .112, 0, -.03), (1.77, .096, .102, 0, -.034), (1.82, .05, .055, 0, -.045)], 0x5e1a17, sides=16)

    zombie('runner2', 22, SKINS[1], 0x25272d, 0x55524a, 0x5e1a17, 'paint', bulk=.9, jaw=.026, hair=None, extra=hoodie, torn=-1)
    zombie('runner3', 23, SKINS[3], 0x2a2e36, 0x1e1a17, bare=True, hair=0x3c1a12, bulk=.86, jaw=.03, ribs=True, blood=((0, 1.35, .1, .2), (0, 1.2, -.1, .2), (.1, 1.45, -.05, .13)))


# ---------------------------------------------------------------- brutes

def brutes():
    """Swollen giants, about 2.3 m tall."""
    def swell(b, skin):
        p = b.on('torso', 'skin')
        for m in (-1, 1):  # a neck as wide as the head
            p.limb([(m * .03, 1.6, -.03, .06), (m * .08, 1.5, -.035, .08), (m * .17, 1.42, -.03, .085)], skin, sides=12)
        p.ball(.12, .1, 1.42, -.1, skin, scale=(1.3, 1, 1), rough=.06, sub=3)          # hump
        for i in range(7):
            a, y = i * 2.1, 1.15 + (i * 37 % 30) / 100
            p.ball(rnd.uniform(.025, .05), math.sin(a) * .2, y, math.cos(a) * .15, 0x7a5a48, rough=.1, sub=2)
        for i in range(6):
            p.ball(.024, 0, 1.02 + i * .075, -.165 - .02 * math.sin(i * .6), 0x8f8468, sub=2)
        for m, s in ((1, 'L'), (-1, 'R')):
            q = b.on('fore' + s, 'skin')
            q.limb([(*along(m, .26), .066), (*along(m, .36), .095 if m > 0 else .078), (*along(m, .5, .015), .065), (*along(m, .58, .02), .066), (*along(m, .64, .02), .058)], skin, sides=12)
            q = b.on('arm' + s, 'skin')
            q.limb([(*along(m, -.03), .1), (*along(m, .09), .096), (*along(m, .2), .082), (*along(m, .29), .068)], skin, sides=12)
            b.blood.append((*along(m, .66), .13))

    def rags(b):
        swell(b, SKINS[0])
        p = b.on('torso', 'cloth', 'tint')
        p.rings([(.98, .235, .235, 0, .045), (1.12, .255, .25, 0, .05), (1.24, .245, .2, 0, .02)], 0xffffff, sides=18)
        p.limb([(.15, 1.22, .15, .04), (.17, 1.42, .06, .045), (.13, 1.44, -.12, .045), (.08, 1.2, -.16, .04)], 0xffffff, sides=8)
        b.carve.append((-.08, 1.12, .27, .13, .06))
        b.blood.append((-.08, 1.1, .27, .2))
    zombie('brute1', 31, BRUTE_SKIN, 0x26282c, 0x1f1a16, bare=True, hair=None, bulk=1.42, belly=.075, extra=rags, size=1.3, jaw=.02, tris=9000, boots=True)

    def riot(b):
        swell(b, SKINS[1])
        p = b.on('torso', 'rubber')
        p.rings([(1.0, .24, .235, 0, .04), (1.15, .25, .235, 0, .04), (1.32, .272, .195), (1.42, .24, .16, 0, -.015)], 0x1c2026, sides=18, square=.85)
        h = b.rig('torso', 'rubber')
        h.box(.34, .22, .05, 0, 1.27, .215, 0x22272e, r=(-8, 0, 0), bevel=.022, segs=3)
        h.box(.24, .055, .012, 0, 1.3, .243, 0x8a8c8c, r=(-8, 0, 0), bevel=0, mat='plain')
        h.box(.3, .13, .05, 0, 1.08, .285, 0x22272e, bevel=.022, segs=3)
        for m, s in ((1, 'L'), (-1, 'R')):
            h = b.rig('arm' + s, 'rubber')
            h.box(.2, .05, .21, m * .245, 1.475, -.015, 0x22272e, r=(0, 0, -m * 34), bevel=.026, segs=3)
        h = b.rig('head', 'rubber')
        h.rings([(1.69, .115, .13, 0, -.02), (1.75, .112, .128, 0, -.02), (1.805, .08, .092, 0, -.02), (1.825, .03, .035, 0, -.02)], 0x181b20, sides=20)
        h.box(.17, .05, .02, 0, 1.755, .115, 0x4a5a62, r=(-35, 0, 0), bevel=.008, mat='glass')
    zombie('brute2', 32, BRUTE_SKIN, 0x1a1d22, 0x15140f, bare=True, hair=None, bulk=1.42, belly=.06, extra=riot, size=1.3, jaw=.02, tris=9000, boots=True, torn=-1)

    def butcher(b):
        swell(b, SKINS[4])
        h = b.on('torso', 'leather')
        h.box(.34, .46, .04, 0, 1.1, .2, 0x7a705e, r=(-9, 0, 0), taper=(.6, 1), bevel=.012)
        for m in (-1, 1):
            h.limb([(m * .1, 1.31, .185, .015), (m * .11, 1.46, .05, .015), (m * .09, 1.44, -.12, .015)], 0x4a4234, sides=6)
        h.rings([(1.0, .232, .232, 0, .042), (1.03, .234, .234, 0, .042)], 0x4a4234, sides=18)
        h = b.on('root', 'leather')
        h.box(.36, .36, .03, 0, .78, .2, 0x7a705e, r=(3, 0, 0), bevel=.01)
        b.blood += [(.05, 1.05, .25, .24), (-.05, .78, .22, .2), (0, 1.3, .2, .12)]
    zombie('brute3', 33, BRUTE_SKIN, 0x2c2a26, 0x1c1814, bare=True, hair=None, bulk=1.45, belly=.08, extra=butcher, size=1.3, jaw=.024, tris=9000, boots=True)


# ---------------------------------------------------------------- bloaters

PUS = 0xa8c038


def bloaters():
    """Fat, green and full of gas, about 2 m tall. The torch bleaches them, so the greens are deeper than they look in the game."""
    def swell(b, skin, pants, lean=0.0):
        for m, s in ((1, 'L'), (-1, 'R')):  # thighs that rub
            b.on('leg' + s, 'skin' if pants == skin else 'cloth').limb([(m * .115, .93, 0, .135), (m * .125, .78, .005, .13), (m * .125, .62, .008, .1)], pants, sides=14)
        p = b.on('torso', 'skin')
        p.ball(.3, lean, 1.1, .13, skin, scale=(1.08, .98, 1.02), sub=4)                     # the belly, tight as a drum
        p.ball(.21, -lean, 1.14, -.09, skin, scale=(1.25, .9, .8), sub=3)
        for m in (-1, 1):
            p.ball(.13, m * .12, 1.31, .13, skin, scale=(1.05, .8, .85), sub=3)               # sagging chest
            p.ball(.12, m * .22, 1.0, .02, skin, scale=(.8, .8, 1.15), sub=3)                 # rolls over the belt
            p.limb([(m * .03, 1.58, -.03, .065), (m * .09, 1.5, -.035, .085), (m * .17, 1.42, -.03, .09)], skin, sides=12)
        b.on('root', 'skin').ball(.27, lean, .97, .1, skin, scale=(1.05, .55, 1), sub=3)      # the part that hangs
        h = b.on('head', 'skin')
        h.ball(.088, 0, 1.565, .035, skin, scale=(1.12, .55, .85), sub=3)                      # chins
        for m in (-1, 1):
            h.ball(.042, m * .058, 1.625, .042, skin, sub=2)
        # Boils, thickest where the skin is stretched most. Some are lit from inside.
        for i in range(26):
            front = i < 19
            a, y = rnd.uniform(-1.5, 1.5) if front else rnd.uniform(1.7, 4.5), rnd.uniform(.95, 1.33)
            r = math.sqrt(max(.1, 1 - ((y - 1.1) / .3) ** 2 * .8))
            at = (lean + math.sin(a) * .315 * r, y, .13 + math.cos(a) * .295 * r) if front else (math.sin(a) * .25 * r, y, -.09 + math.cos(a) * .15 * r)
            lit = i % 3 == 0
            b.on('torso', 'glass' if lit else 'skin', 'glow' if lit else 'paint').ball(rnd.uniform(.016, .036), *at, PUS if lit else 0x5a6a14, sub=2)
        # Skin split by the pressure, wet inside.
        for x, y, r in ((.1, 1.2, .07), (-.12, 1.04, .085), (.02, 1.0, .06)):
            z = .13 + .3 * math.sqrt(max(0, 1 - (x / .32) ** 2 - ((y - 1.1) / .3) ** 2))
            b.carve.append((x + lean, y, z, r, .03))
            b.blood.append((x + lean, y, z, r * .7))

    def shirt(b):
        """Pulled up by the belly, and torn open over it."""
        swell(b, 0x33620a, 0x2a2c32)
        p = b.on('torso', 'cloth', 'tint')
        p.rings([(1.2, .315, .27, 0, .06), (1.3, .29, .25, 0, .045), (1.4, .23, .15, 0, -.01), (1.455, .13, .1, 0, -.02)], 0xffffff, sides=20)
        for i in range(11):
            a = i * .571
            p.limb([(math.sin(a) * .31, 1.23, .06 + math.cos(a) * .27, .02), (math.sin(a) * .335, rnd.uniform(1.1, 1.18), .08 + math.cos(a) * .3, .008)], 0xffffff, sides=5)
    zombie('bloater1', 41, 0x33620a, 0x2a2c32, 0x1c1814, sleeve='short', bulk=1.3, belly=.1, hair=None, extra=shirt, size=1.12, jaw=.026, tris=9000)

    def braces(b):
        swell(b, 0x42680e, 0x34302a, .02)
        h = b.on('torso', 'leather')
        for m in (-1, 1):
            h.limb([(m * .17, 1.0, .37, .016), (m * .17, 1.16, .4, .016), (m * .14, 1.36, .25, .016), (m * .13, 1.475, .02, .016), (m * .12, 1.38, -.18, .016), (m * .1, 1.05, -.27, .016)], 0x3a2018, sides=6)
    zombie('bloater2', 42, 0x42680e, 0x34302a, 0x241c16, bare=True, bulk=1.34, belly=.1, hair=0x1c1a12, extra=braces, size=1.1, jaw=.03, tris=9000, boots=True, torn=-1)

    def gown(b):
        """A hospital gown that no longer closes."""
        swell(b, 0x2c5a12, 0x2c5a12, -.02)
        p = b.on('torso', 'cloth')
        p.rings([(1.08, .34, .3, 0, .04), (1.22, .325, .285, 0, .045), (1.33, .28, .225, 0, .03), (1.42, .21, .13, 0, -.015), (1.46, .12, .09, 0, -.02)], 0x4e5a56, sides=20)
        q = b.on('root', 'cloth')
        q.rings([(.62, .3, .28, 0, .03), (.8, .315, .3, 0, .04), (1.0, .33, .31, 0, .045), (1.1, .335, .3, 0, .042)], 0x4e5a56, sides=20)
        b.blood += [(.05, 1.12, .34, .16), (-.12, .8, .3, .12)]
    zombie('bloater3', 43, 0x2c5a12, 0x2c5a12, 0x2c5a12, bare=True, legs='short', bulk=1.3, belly=.1, hair=None, extra=gown, size=1.12, jaw=.022, tris=9000, bite=-1)


# ---------------------------------------------------------------- matrons and the crawlers inside them

def matrons():
    """Very obese women, long dead, about 1.9 m tall, in what is left of a hospital gown or a house dress.

    The clothes are the outside of the body, not a layer over it: chest, hips and lap have no shape or detail of their own.
    Tears only ever open over the shoulders, the flanks of the belly and the hem.
    """
    def matron(name, seed, skin, hair, w, cloth, side):
        b = Body(seed, 1.12)
        b.under = skin
        b.head(skin, .35, .006)
        h = b.on('head', 'skin')
        for m in (-1, 1):  # full cheeks, and a soft jaw that runs into the neck
            h.ball(.046, m * .044, 1.632, .036, skin, scale=(1, 1.05, .9), sub=3)
            h.limb([(m * .03, 1.6, -.02, .058), (m * .045, 1.52, -.02, .066), (m * .1, 1.455, -.022, .066)], skin, sides=14)
            h.ball(.0165, m * .034, 1.683, .07, skin, scale=(1.15, .55, .7), sub=2)                 # heavy lids, half closed
        h.limb([(-.02, 1.605, .087, .006), (0, 1.602, .094, .009), (.02, 1.605, .087, .006)], 0x6e4a46, sides=7)     # lower lip
        h.ball(.074, 0, 1.572, .03, skin, scale=(1.05, .6, .9), sub=3)
        h.ball(.07, 0, 1.532, .012, skin, scale=(1.15, .6, .9), sub=3)

        # One loose garment from the shoulders to the knees, resting on the belly and hanging straight below it.
        b.on('torso', 'skin').rings([(1.38, .17, .11, 0, -.014), (1.46, .1, .085, 0, -.016), (1.5, .075, .07, 0, -.014)], skin, sides=20)
        p = b.on('torso', 'cloth')
        p.rings([(.93, .362 * w, .325, 0, .075), (1.02, .358 * w, .325, 0, .08), (1.11, .335 * w, .3, 0, .06), (1.2, .305 * w, .26, 0, .035), (1.29, .275 * w, .205, 0, .012),
                 (1.37, .235, .155, 0, -.008), (1.43, .175, .115, 0, -.016), (1.458, .125, .098, 0, -.016)], cloth, sides=28, square=.96)
        p.ball(.2, 0, 1.2, .1, cloth, scale=(1.3, .85, .85), sub=3)
        q = b.on('root', 'cloth')
        q.rings([(.56, .335 * w, .285, 0, .045), (.7, .345 * w, .3, 0, .055), (.84, .357 * w, .32, 0, .07), (.95, .362 * w, .325, 0, .075)], cloth, sides=28, square=.96)
        for i in range(17):  # folds, and a hem in rags
            a = (i + rnd.uniform(-.25, .25)) / 17 * math.tau
            x, z = math.sin(a), math.cos(a)
            at = lambda y, rx, rz, cz, r: (x * rx * w, y, cz + z * rz, r)
            q.limb([at(.93, .35, .31, .075, .016), at(.75, .345, .3, .058, .026), at(.57, .338, .288, .045, .03)], cloth, sides=8)
            q.limb([at(.6, .33, .28, .045, .034), at(rnd.uniform(.5, .54), .335, .285, .045, .026), at(rnd.uniform(.4, .5), .335, .285, .045, .01)], cloth, sides=7)

        for m, s in ((1, 'L'), (-1, 'R')):
            b.on('torso', 'cloth').limb([(m * .07, 1.44, -.02, .06), (m * .14, 1.42, -.02, .083), (m * .19, 1.39, -.015, .088)], cloth, sides=14)
        b.legs(skin, skin, skin, 'short', mat='skin', barefoot=True)
        for m, s in ((1, 'L'), (-1, 'R')):
            b.on('leg' + s, 'skin').limb([(m * .146, .68, .004, .136), (m * .138, .57, .008, .11), (m * .132, .5, .01, .09)], skin, sides=18)
            q = b.on('shin' + s, 'skin')
            q.limb([(m * .132, .51, .01, .09), (m * .131, .43, 0, .086), (m * .13, .33, -.014, .09), (m * .13, .2, -.012, .07), (m * .13, .1, -.01, .054)], skin, sides=16)
            for i in range(5):  # toes
                q.ball(.0165 - i * .0015, m * (.108 + i * .0175), .017, .166 - i * i * .0032, skin, scale=(.9, .8, 1.3), sub=2)
            b.arm(m, skin, skin, 'none', 'skin')
            b.on('arm' + s, 'skin').limb([(*along(m, -.01), .083), (*along(m, .08, -.006), .09), (*along(m, .17, -.01), .083), (*along(m, .25, -.004), .064), (*along(m, .29), .054)], skin, sides=16)
            b.on('fore' + s, 'skin').limb([(*along(m, .27), .054), (*along(m, .34), .061), (*along(m, .43, .006), .051), (*along(m, .53, .015), .034)], skin, sides=14)
            # Short wide sleeves, one of them hanging in strips.
            end = .1 if m == side else .17
            q = b.on('arm' + s, 'cloth')
            q.limb([(*along(m, -.05), .085), (*along(m, .02), .095), (*along(m, .08, -.004), .1), (*along(m, end, -.008), .1)], cloth, sides=16)
            for i in range(7):
                a = i / 7 * math.tau
                q.limb([(*along(m, end - .03, math.sin(a) * .092, math.cos(a) * .092), .02), (*along(m, end + rnd.uniform(.02, .09 if m == side else .04), math.sin(a) * .098, math.cos(a) * .098), .009)], cloth, sides=6)

        # Thin hair in strings, stuck to the head and down to the shoulders, away from the face.
        p = b.on('head', 'leaf')
        p.ball(.104, 0, 1.712, -.036, hair, scale=(.83, .9, .9), sub=3)
        for i in range(17):
            a = math.radians(74 + i * 212 / 16)
            x, z, low = math.sin(a), math.cos(a), rnd.uniform(1.4, 1.5)
            p.limb([(x * .02, 1.795, z * .02 - .03, .016), (x * .07, 1.765, z * .075 - .03, .019), (x * .09, 1.68, z * .092 - .02, .019), (x * .1, 1.58, z * .1 - .024, .017)], hair, sides=7)
            b.on('torso', 'leaf').limb([(x * .1, 1.6, z * .1 - .024, .017), (x * .125, 1.51, z * .118 - .028, .016), (x * .16, low, z * .135 - .03, .009)], hair, sides=7)
            p.bone = BONE['head']

        b.tears = [*((m * rnd.uniform(.25, .36) * w, rnd.uniform(.54, .64), z, rnd.uniform(.05, .075)) for m in (-1, 1) for z in (-.16, .2)), (side * .4 * w, 1.0, -.08, .09), (0, 1.3, -.2, .075),
                   (-side * .33 * w, 1.03, .16, .13), (side * .2, 1.44, .02, .085), (-side * .2, 1.12, -.24, .1), (side * .3 * w, .6, .16, .12), (-side * .24 * w, .56, -.16, .1)]
        # Down the front from the mouth, wiped on the belly, soaked up from the hem.
        b.blood = [(0, 1.585, .09, .05), (0, 1.42, .1, .11), (.01, 1.35, .17, .11), (.03, 1.28, .22, .15), (.02, 1.19, .3, .15), (-.02, 1.1, .36, .16), (.03 * side, 1.02, .4, .15), (side * .16, .95, .38, .15), (-side * .33 * w, 1.03, .16, .17), (side * .2, 1.42, .03, .1),
                   (side * .16, .84, .39, .11), (side * .12, .62, .33, .17), (-side * .2, .54, .25, .12), (0, .58, -.24, .16), (-side * .15, 1.2, -.2, .13), (*along(1, .63, .03), .08), (*along(-1, .64, .03), .07), (.13, .4, .09, .06)]
        return b.build(name, 1.07, 15000)

    matron('matron1', 51, 0x8f7a6c, 0x1a100a, 1.16, 0x7f9896, 1)     # hospital gown
    matron('matron2', 52, 0x86796f, 0x2c1c10, 1.08, 0x8a7a5c, -1)    # house dress


def crawlers():
    """Undead infants with the build of a real one: a big head, short limbs, a round trunk. Always in a diaper, and with no detail under it.

    Modelled standing. The game puts them on hands and knees.
    """
    up, sin, cos = (.108, .66, -.005), SIN, COS

    def crawler(name, seed, skin, jaw, cloth, hair=None):
        b = Body(seed)
        P = lambda m, d, r, z=0.0: (m * (up[0] + sin * d), up[1] - cos * d, up[2] + z, r)
        at = {'torso': (0, .37, 0), 'head': (0, .715, -.01)}
        for m, s in ((1, 'L'), (-1, 'R')):
            at['arm' + s], at['fore' + s], at['hand' + s] = P(m, 0, 0)[:3], P(m, .155, 0)[:3], P(m, .3, 0)[:3]
            at['leg' + s], at['shin' + s] = (m * .068, .355, 0), (m * .08, .19, .006)
        p = b.on('head', 'skin')
        p.limb([(0, .66, -.012, .05), (0, .74, -.006, .048)], skin, sides=12)
        p.ball(.13, 0, .885, -.028, skin, scale=(.92, .93, 1.06), sub=4)                      # skull
        p.ball(.09, 0, .8, .026, skin, scale=(1.02, .72, .92), sub=3)                         # face and jaw
        p.ball(.03, 0, .757, .082, skin, scale=(1.1, .8, .8), sub=2)                          # chin
        p.ball(.0155, 0, .815, .114, skin, scale=(1.1, .85, 1), sub=2)                        # nose
        for m in (-1, 1):
            p.ball(.043, m * .046, .798, .062, skin, scale=(1, .95, .85), sub=3)              # cheeks
            p.ball(.026, m * .118, .835, -.02, skin, scale=(.4, 1.2, .8), sub=2)              # ears
            b.carve.append((m * .042, .85, .096, .03, .014))
            p.ball(.0115, m * .041, .848, .087, 0xd8dca0, sub=2, slot='glow', mat='glass')
        p.ball(.02, 0, .782 - jaw, .102, MAW, scale=(1.25, .45 + jaw * 25, .5), sub=2, mat='gore')
        if hair:
            b.on('head', 'leaf').ball(.131, 0, .892, -.036, hair, scale=(.91, .92, 1.03), sub=3)
        p = b.on('torso', 'skin')
        p.rings([(.36, .098, .088, 0, .004), (.44, .112, .104, 0, .014), (.52, .11, .098, 0, .01), (.6, .104, .08, 0, 0), (.66, .088, .064, 0, -.008), (.7, .052, .046, 0, -.01)], skin, sides=18, square=.96)
        for m in (-1, 1):  # round shoulders
            p.limb([(m * .03, .7, -.012, .034), (m * .075, .682, -.01, .038), (m * .108, .658, -.006, .04)], skin, sides=12)
            b.on('arm' + ('L' if m > 0 else 'R'), 'skin').ball(.044, m * .11, .657, -.005, skin, sub=3)
        b.on('root', 'skin').rings([(.31, .08, .08), (.37, .1, .092, 0, .002)], skin, sides=16)
        for m, s in ((1, 'L'), (-1, 'R')):
            b.on('arm' + s, 'skin').limb([P(m, -.012, .042), P(m, .05, .042), P(m, .11, .037), P(m, .155, .031)], skin, sides=12)
            q = b.on('fore' + s, 'skin')
            q.limb([P(m, .145, .031), P(m, .2, .035), P(m, .26, .028), P(m, .295, .022)], skin, sides=12)
            q.limb([P(m, .29, .022), P(m, .325, .026, .004), P(m, .345, .02, .006)], skin, sides=10)
            for f in range(4):  # fingers and thumb
                z = (f - 1.5) * .0125
                q.limb([P(m, .335, .009, z + .004), P(m, .36, .0085, z * 1.3 + .006), P(m, .378, .006, z * 1.35 + .01)], skin, sides=6)
            q.limb([P(m, .31, .01, .022), P(m, .332, .009, .036), P(m, .345, .006, .04)], skin, sides=6)
            b.on('leg' + s, 'skin').limb([(m * .068, .36, 0, .062), (m * .074, .28, .003, .057), (m * .08, .2, .006, .043)], skin, sides=14)
            q = b.on('shin' + s, 'skin')
            q.limb([(m * .08, .2, .006, .043), (m * .081, .13, -.003, .043), (m * .081, .06, -.008, .029)], skin, sides=12)
            q.rings([(0, .023, .05, m * .083, .018), (.022, .026, .051, m * .083, .017), (.05, .023, .033, m * .082, -.002)], skin, sides=12)
        # The diaper: thick, sagging and filthy, closed between the legs.
        p = b.on('root', 'cloth')
        p.rings([(.29, .078, .092, 0, 0), (.325, .126, .126, 0, 0), (.39, .14, .136, 0, .004), (.45, .134, .13, 0, .012), (.49, .128, .122, 0, .013)], cloth, sides=20, square=.94)
        p.ball(.098, 0, .325, -.025, cloth, scale=(1.08, .8, 1.3), sub=3)
        for m in (-1, 1):
            p.box(.045, .035, .012, m * .075, .46, .122, cloth, r=(0, m * 30, 0), bevel=.004)
        b.blood = [(0, .775, .1, .035), *[(*P(m, .33, 0)[:3], .045) for m in (-1, 1)], (.05, .36, .11, .05), (-.07, .5, .08, .045)]
        return figure(name, fresh(name), b.soft, b.hard, at, b.blood, b.carve, .8, tris=3000, seed=seed, folds=.6, voxel=.0075)

    crawler('crawler1', 61, 0x94807a, .004, 0x2c4250)
    crawler('crawler2', 62, 0x858078, .008, 0x30463a, 0x0e0a07)
    crawler('crawler3', 63, 0x8c7870, .006, 0x36405a, 0x140d08)


def everything():
    player(); walkers(); runners(); brutes(); bloaters(); matrons(); crawlers()
