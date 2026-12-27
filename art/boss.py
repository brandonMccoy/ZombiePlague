"""Sculpts the boss of the bridge out of code: an alligator the size of a house with three rotting heads.

    blender --background --python art/boss.py -- body top middle bottom stump     (or only some of them)

The steps are those of dog.py. Every part is a mesh with pictures of its own in src/assets/models/boss_<part>/, so that a head can
burst and leave the neck behind. Shapes are written in metres and shrunk by S, because the steps work at the size of a dog. The body stands
with its front feet at z = 0 and faces +z. Heads and the stump start at the joint where they hang on their neck.
"""
import math, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import dog as D
from dog import V, cloud, cone, cut, egg, join, noise, step

S = 5.
rng = np.random.default_rng(7)
TAU = 2 * math.pi

# ---------------------------------------------------------------- the skeleton, metres. src/assets/boss.ts holds the same numbers
# Where each neck leaves the body, bends twice and ends. 'top' is the left one, which is farther up on the screen.
NECKS = {
    'top': [(4.3, 3.2, .6), (5.5, 5.4, 1.5), (5.9, 5.75, 3.4), (5.6, 3.0, 5.0)],
    'middle': [(0, 3.5, .8), (.1, 6.0, 1.7), (.05, 6.4, 3.6), (0, 3.6, 5.2)],
    'bottom': [(-4.3, 3.2, .6), (-5.5, 5.1, 1.6), (-5.9, 5.3, 3.5), (-5.6, 2.75, 5.0)],
}
THICK = [1.7, 1.38, 1.2, 1.1]
BONES = {
    'hips': (None, (0, 3.0, -8.), (0, 3.0, -15), 3.),
    'spine': ('hips', (0, 3.2, -5.5), (0, 3.2, -3.), 3.),
    'chest': ('spine', (0, 3.2, -2.5), (0, 3.2, .4), 2.4),
}
for n, k in NECKS.items():
    for i in range(3):
        BONES[f'{n}{i + 1}'] = ('chest' if i == 0 else f'{n}{i}', k[i], k[i + 1], THICK[i] * .8)
for s, m in (('L', 1), ('R', -1)):
    BONES |= {
        'arm' + s: ('chest', (m * 4.1, 3.2, -.7), (m * 7.0, 3.0, -1.8), 1.),
        'fore' + s: ('arm' + s, (m * 7.0, 3.0, -1.8), (m * 6.4, .85, -.3), .8),
        'hand' + s: ('fore' + s, (m * 6.4, .85, -.3), (m * 6.4, .2, .9), .5),
    }
HEAD = {
    'head': (None, (0, .3, 0), (0, .55, 3.9), .5),
    'jaw': ('head', (0, -.05, .45), (0, -.75, 3.7), .3),
    'tongue': ('jaw', (0, -.3, 1.3), (0, -.5, 3.1), .1),
}
STUMP = {'head': (None, (0, 0, 0), (0, 0, 1), .5)}


def mirrored(p):
    return np.stack([np.abs(p[:, 0]), p[:, 1], p[:, 2]], 1)


def lump(p, c, r, f, rough=.55, seed=0.):
    """A ragged blob, about the distance to it in metres."""
    r = V(*r)
    return (np.linalg.norm((p - V(*c)) / r, axis=1) - 1 + (cloud(p * f + seed) - .5) * rough) * r.min()


def pebbles(a, b):
    """Scales in staggered rows. 0 in the creases, 1 on top."""
    q = np.stack([a + np.floor(b) * .5, b], 1) % 1 * 2 - 1
    return np.clip(1.12 - np.sum(q ** 2, 1), 0, 1) ** .7


def folds(p, f, seed):
    return 1 - np.abs(cloud(p * f + seed) - .5) * 2


# ---------------------------------------------------------------- the heads
# Holes in the hide of each head as (middle, radii), and what sets it apart.
KINDS = {
    # Half of its face is bare skull.
    'top': dict(torn=[((-.55, .85, 2.3), (.75, .75, 1.75)), ((-.95, .5, .8), (.6, .75, .8)), ((.75, .2, 3.4), (.35, .4, .6)), ((.5, 1.2, -.1), (.5, .4, .5))], blind=-1, seed=0.),
    # Split open along the skull, the biggest teeth.
    'middle': dict(torn=[((.12, 1.35, .55), (.5, .6, 1.1)), ((.05, .95, 3.0), (.4, .4, .9)), ((.95, .1, 1.7), (.45, .55, .9)), ((-1.0, .1, .9), (.4, .6, .6))], blind=0, seed=13.),
    # Swollen with boils, lips and cheeks gone.
    'bottom': dict(torn=[((.8, .15, 2.4), (.5, .55, 1.4)), ((-.8, .15, 2.4), (.5, .5, 1.3)), ((.3, .9, 4.1), (.6, .5, .55)), ((-.4, 1.35, .7), (.5, .4, .6))], blind=1, seed=29.),
}
KIND = KINDS['top']


def maw(p):
    """The gap between the jaws, wider toward the front, negative inside."""
    m, z = np.abs(p[:, 0]), p[:, 2]
    top = p[:, 1] - (.12 + .075 * np.cos((z - 1.4) * 2.5) + .05 * step(3.4, 4.3, z))
    low = -.02 - (z - .5) * .115 + .05 * np.cos((z - .8) * 2.5) - p[:, 1]
    gape = np.maximum.reduce([top, low, .55 - z, m - 1.6])
    return gape


def throat(p):
    return egg(p, (0, .02, .45), (.62, .36, 1.0))


def face(p):
    """The head with whole skin, without its mouth."""
    m = mirrored(p)
    d = cone(m, (0, 0, -.7), (0, .12, .5), 1.1, 1.12)                          # the end of the neck
    d = join(d, egg(m, (0, .5, .75), (1.22, .8, 1.25)), .3)
    d = join(d, egg(m, (.82, .02, .5), (.55, .72, .85)), .3)                    # chewing muscles
    d = join(d, egg(m, (0, .42, 2.5), (.98, .5, 2.05)), .3)                     # snout
    d = join(d, egg(m, (0, .46, 4.05), (.84, .47, .68)), .22)
    d = join(d, egg(m, (.55, .28, 3.1), (.45, .32, .6)), .2)                    # bulges over the big teeth
    d = join(d, cone(m, (.42, .98, 1.3), (.27, .82, 3.8), .13, .1), .2)         # ridges
    d = join(d, cone(m, (.35, 1.2, .3), (.62, 1.22, 1.0), .16, .2), .2)
    d = join(d, egg(m, (.66, 1.13, 1.22), (.33, .33, .5)), .16)                 # brows
    d = join(d, egg(m, (.24, .86, 4.22), (.24, .2, .3)), .14)                   # nostrils
    jaw = join(egg(m, (0, -.42, 2.0), (1.05, .4, 2.05)), egg(m, (0, -.55, 3.75), (.74, .33, .62)), .25)
    jaw = join(jaw, cone(m, (.85, -.1, .5), (.62, -.55, 3.2), .32, .2), .2)
    return join(d, jaw, .12)


def boils(p, seed=0.):
    """Clusters of blisters: how far they stand out, 0 to 1, one roundish lump in each cell."""
    q = p * 3.1 + (cloud(p * 1.3 + seed)[:, None] - .5) * 1.6
    i = np.floor(q)
    f = q - i - .5
    r = noise(i * 7.31 + 3.7 + seed)
    return np.clip(1 - np.linalg.norm(f, axis=1) / (.22 + .26 * r), 0, 1) ** .6 * step(.56, .66, cloud(p * .85 + 50 + seed))


def torn(p):
    d = np.full(len(p), 9., np.float32)
    for i, (c, r) in enumerate(KIND['torn']):
        d = np.minimum(d, lump(p, c, r, 2.6, .75, KIND['seed'] + i * 5))
    return np.minimum(d, .1 + (.70 - cloud(p * 1.5 + 33 + KIND['seed'])) * 1.6)


def skull(p, d):
    """Bone under the skin, given how deep a spot lies."""
    m = mirrored(p)
    b = d + .10 + (cloud(p * 5 + 80) - .5) * .05 + step(.47, .60, cloud(p * 1.7 + 17 + KIND['seed'])) * .25
    crack = np.abs(cloud(p * 1.9 + 61) - .5)
    b = b + step(.018, .004, crack) * .05
    # Openings: cheek, temple and nose.
    b = cut(b, egg(m, (.88, .55, .55), (.5, .28, .38)), .05)
    b = cut(b, egg(m, (.55, 1.28, .45), (.24, .4, .27)), .05)
    return cut(b, egg(m, (.2, .95, 4.1), (.17, .4, .28)), .04)


def head(p, fine=True):
    d = face(p)
    if fine:
        m, whole = mirrored(p), d
        t = torn(p)
        hide = np.clip(t / .3, 0, 1)
        scale = pebbles(p[:, 0] / .27, p[:, 2] / .24) * step(.35, .8, p[:, 1]) + pebbles(p[:, 1] / .2, p[:, 2] / .22) * step(.8, .35, p[:, 1]) * .7
        keel = pebbles(p[:, 0] / .55 + .5, p[:, 2] / .5) * step(.8, .5, p[:, 2]) * step(.4, .8, p[:, 1])
        d = d - (scale - .4) * .035 * hide - keel * .11 * hide - (cloud(p * 2.2 + KIND['seed']) - .5) * .13 - (cloud(p * 9) - .5) * .03
        d = d - boils(p, KIND['seed']) * .13 * (1.5 if KIND is KINDS['bottom'] else .8)
        # Wrinkles behind the jaws and on the snout.
        d = d + folds(p * V(.6, .8, 1.6), 2.4, 9) ** 8 * .05 * hide
        d = d + step(.0, .12, t) * step(.4, .12, t) * -.05                      # the skin curls up at the edge of a hole
        d = cut(d, np.maximum(t, -(whole + .24)), .03)
        d = d + step(.05, -.08, t) * (noise(p * V(7, 7, 2) + 2) - .5) * .12
        d = np.minimum(d, np.maximum(skull(p, whole), t - .12))
    else:
        m = mirrored(p)
    d = cut(d, maw(p), .05)
    d = cut(d, throat(p), .1)
    if fine:
        # Ridged gums and roof of the mouth.
        d = d + step(.1, .0, np.abs(maw(p))) * step(.8, 1.1, p[:, 2]) * np.cos(p[:, 2] * TAU / .17) * .014
    tongue = egg(p, (.05, -.33 - .02, 2.1), (.5, .13, 1.25), 5) + (cloud(p * 5 + 3) - .5) * .06 + np.exp(-(p[:, 0] / .05) ** 2) * .05
    d = np.minimum(d, np.maximum(tongue, -lump(p, (.32, -.4, 2.95), (.24, .4, .5), 4, .7)))
    d = cut(d, egg(m, (.80, 1.14, 1.32), (.25, .19, .27)), .04)                 # eye sockets, turned out and up
    d = cut(d, egg(m, (.25, 1.03, 4.33), (.085, .16, .13)), .03)
    # Behind the joint it is an open, ragged tube that hides the end of the neck.
    end = -.45 - p[:, 2] + (cloud(p * 2.8 + 70) - .5) * .75
    return cut(np.maximum(d, end * .8), cone(p, (0, 0, -1.6), (0, .04, -.05), 1.0, .8), .04)


# ---------------------------------------------------------------- the body
WOUNDS = [
    ((.35, 5.2, -3.0), (1.25, 1.3, 3.3)),        # the spine laid bare
    ((-3.9, 4.3, -4.4), (2.0, 1.7, 2.3)),        # ribs
    ((4.4, 4.6, -.7), (1.25, 1.1, 1.35)),         # shoulder blade
    ((5.6, 6.9, 2.7), (.85, .8, 1.2)), ((-6.6, 5.6, 2.4), (.9, 1.1, .9)), ((-5.7, 5.6, 4.6), (.7, .8, .6)),
    ((-.5, 7.4, 2.9), (.8, .8, .95)), ((.8, 6.0, 4.4), (.6, .9, .6)),
    ((-7.4, 3.7, -1.8), (.8, .8, .8)), ((7.5, 2.2, -1.2), (.7, 1.1, .7)), ((2.4, 4.4, 1.1), (.8, .8, .7)), ((4.2, 4.2, -8.5), (1.9, 1.4, 2.0)), ((-2.6, 4.9, -11.), (1.6, 1.2, 1.8)),
]


def wounds(p):
    d = np.full(len(p), 9., np.float32)
    for i, (c, r) in enumerate(WOUNDS):
        d = np.minimum(d, lump(p, c, r, 1.35, .8, i * 3.))
    return np.minimum(d, .12 + (.705 - cloud(p * .8 + 133)) * 3)


def along(p):
    """For each spot: how far it is off the middle line of its neck or back, and the height of that line."""
    x, y = np.zeros(len(p)), np.full(len(p), 3.2)
    best = np.where(p[:, 2] < 1.6, 0, 99.)
    for k in NECKS.values():
        k = np.array(k)
        cx, cy = np.interp(p[:, 2], k[:, 2], k[:, 0]), np.interp(p[:, 2], k[:, 2], k[:, 1])
        off = np.abs(p[:, 0] - cx)
        hit = off < best
        x, y, best = np.where(hit, cx, x), np.where(hit, cy, y), np.where(hit, off, best)
    return p[:, 0] - x, y


def flesh(p):
    m = mirrored(p)
    d = egg(p, (0, 3.0, -7.6), (5.7, 2.15, 10.2))
    d = join(d, egg(m, (2.2, 1.9, -7), (3.3, 1.4, 8.)), .8)                    # the belly drags
    d = join(d, egg(m, (3.2, 3.4, -1.2), (2.7, 1.9, 2.6)), .7)                   # shoulders
    d = join(d, egg(m, (0, 3.3, .3), (4.2, 1.65, 1.7)), .7)
    for k in NECKS.values():
        n = cone(p, k[0], k[1], THICK[0], THICK[1])
        n = join(n, cone(p, k[1], k[2], THICK[1], THICK[2]), .3)
        e = V(*k[3]) + V(0, -.05, .1)
        n = join(n, cone(p, k[2], e, THICK[2], 1.0), .3)
        # A throat that hangs, where the acid is kept.
        n = join(n, egg(p, (k[2][0], k[2][1] - 1.35, k[2][2] + .1), (.8, .95, .8)), .4)
        d = join(d, n, .55)
    leg = join(cone(m, (4.0, 3.3, -.7), (6.9, 3.0, -1.7), 1.5, 1.12), cone(m, (6.95, 3.0, -1.7), (6.4, .95, -.3), 1.1, .72), .4)
    leg = join(leg, egg(m, (7.05, 3.1, -2.05), (.62, .62, .6)), .3)              # elbow
    leg = join(leg, egg(m, (6.4, .5, .05), (1.05, .5, 1.15)), .35)
    for i in range(5):
        a = math.radians(-40 + i * 21)
        s, c = math.sin(a), math.cos(a)
        toe = join(cone(m, (6.4 + s * .55, .5, .15 + c * .6), (6.4 + s * 1.35, .42, .15 + c * 1.4), .34, .29), cone(m, (6.4 + s * 1.35, .42, .15 + c * 1.4), (6.4 + s * 1.85, .2, .15 + c * 1.9), .28, .2), .1)
        leg = join(leg, toe, .16)
    return join(d, leg, .6)


def frame(p):
    """Its bones: spine, ribs, shoulder blades, and the vertebrae of the necks."""
    m = mirrored(p)
    z = p[:, 2]
    # The spine has a tall process on every vertebra.
    k = (z / .62) % 1 - .5
    d = np.sqrt((p[:, 0] - .1) ** 2 + (p[:, 1] - 4.45) ** 2) - (.27 + .09 * np.cos(k * TAU))
    fin = np.maximum.reduce([np.abs(p[:, 0] - .1) - .055 - .05 * step(4.95, 5.08, p[:, 1]), np.abs(k) * .62 - .17, p[:, 1] - 5.12, 4.4 - p[:, 1]])
    wing = np.maximum.reduce([np.abs(p[:, 1] - 4.55) - .07, np.abs(k) * .62 - .13, m[:, 0] - .85])
    d = np.minimum(np.minimum(d, fin), wing)
    d = np.where(z < .6, d, 9.)
    # Ribs arch from the spine over the sides, each a little askew.
    s = z + (4.9 - p[:, 1]) * .28
    i = np.floor(s / .62)
    near = (s / .62 - i - .5) * .62 + (noise(np.stack([i * 3.7, i * 0 + 2, i * 0], 1)) - .5) * .14
    ring = np.sqrt((p[:, 0] / 5.35) ** 2 + ((p[:, 1] - 2.9) / 1.98) ** 2 + (np.minimum(0, z + 7.6) / 9.8) ** 2)
    rib = np.sqrt(((ring - 1) * 2.4) ** 2 + near ** 2) - .13 - .03 * noise(p * 4)
    rib = np.maximum(rib, z + 1.2)
    # A broken one.
    rib = np.where(i == -8, np.maximum(rib, .35 - np.abs(p[:, 0] + 3.7)), rib)
    d = np.minimum(d, rib)
    d = np.minimum(d, np.maximum(egg(m, (4.2, 4.35, -.8), (1.6, .28, 1.5), 0), -egg(m, (4.4, 4.6, -.6), (.5, .3, .35))))
    d = np.minimum(d, cone(m, (4.7, 3.6, -.8), (7.1, 3.3, -1.8), .34, .3))
    d = np.minimum(d, cone(m, (7.15, 2.9, -1.7), (6.6, 1.0, -.4), .25, .2))
    for n in NECKS.values():
        for a, b, lift in zip(n, n[1:], (.75, .72, .55)):
            a, b = V(*a) + V(0, lift, 0), V(*b) + V(0, lift * .85, 0)
            t = (p - a) @ (b - a) / np.linalg.norm(b - a)
            q = (t / .4) % 1 - .5
            v = cone(p, a, b, .22, .2) - .085 * np.cos(q * TAU)
            spike = np.maximum(cone(p, a + V(0, .3, 0), b + V(0, .3, 0), .1, .1), np.abs(q) * .4 - .08)
            d = np.minimum(d, np.minimum(v, spike))
    return d + (cloud(p * 6) - .5) * .03


def plates(p):
    """Rows of keeled plates over the back and necks. 0 in the creases, 1 on the keels."""
    off, y = along(p)
    a, b = off / .62 + .5, p[:, 2] / .66
    u, v = a % 1 * 2 - 1, b % 1 * 2 - 1
    gone = noise(np.stack([np.floor(a) * 5.3 + 9, np.floor(b) * 3.1, np.zeros(len(p))], 1))
    big = np.clip(1.2 - np.abs(u) ** 2.2, 0, 1) * np.clip(1.1 - np.abs(v) ** 3, 0, 1) * (.35 + .65 * np.exp(-(u / .2) ** 2) * (1 - v) * .6)
    up = step(.35, .95, (p[:, 1] - y) / 1.1) * step(4.4, 3.2, np.abs(off))
    return big * up * step(.22, .3, gone), pebbles(p[:, 1] / .25, p[:, 2] / .28) * (1 - up)


def body(p, fine=True):
    d = flesh(p)
    if fine:
        whole, t = d, wounds(p)
        hide = np.clip(t / .5, 0, 1)
        big, small = plates(p)
        d = d - big * .24 * hide - (small - .4) * .05 * hide - (cloud(p * .9) - .5) * .3 - (cloud(p * 4) - .5) * .07
        d = d - boils(p * .8, 3.) * .2 * hide
        # Heavy folds where necks and legs join the body, and starved between the ribs.
        d = d + folds(p * V(.8, .8, 1.5), .9, 4) ** 9 * .13 * hide
        side = step(1.5, 3., np.abs(p[:, 0])) * step(-1.5, -2.4, p[:, 2]) * step(1.6, 2.4, p[:, 1])
        d = d - side * np.cos((p[:, 2] + (4.9 - p[:, 1]) * .28 - .31) / .62 * TAU) * .07
        d = d - step(.0, .15, t) * step(.6, .15, t) * .08
        d = cut(d, np.maximum(t, -(whole + .75)), .06)
        inside = step(.1, -.2, t)
        d = d + inside * ((noise(p * V(3.4, 3.4, .9) + 2) - .5) * .34 + (cloud(p * 2.6 + 20) - .5) * .3)
        d = np.minimum(d, np.maximum(frame(p), t - .25))
    return d


# ---------------------------------------------------------------- what is left of a neck
def stump(p, fine=True):
    r = np.sqrt(p[:, 0] ** 2 + p[:, 1] ** 2)
    a = np.arctan2(p[:, 1], p[:, 0])
    rag = noise(np.stack([np.cos(a) * 2.6 + 5, np.sin(a) * 2.6 + 5, np.zeros(len(p))], 1))
    # A sleeve of skin torn into flaps, meat inside it, and the neck bone sticking out.
    skin = np.maximum(np.abs(r - 1.13 - step(-.2, .7, p[:, 2]) * .16 * (rag * 2 - .6)) - .06, np.maximum(-.75 - p[:, 2], p[:, 2] + .28 - rag ** 1.6 * 1.25))
    meat = np.maximum(r - 1.1, p[:, 2] - .34 - (cloud(p * V(2.4, 2.4, .7) + 3) - .45) * 1.5)
    meat = np.maximum(meat, -.7 - p[:, 2])
    for x, y, q in ((-.45, .2, .3), (.5, .1, .27), (.25, -.55, .3), (-.35, -.5, .25), (.05, .75, .2)):
        # Bundles of muscle pulled out lengthwise.
        end = .6 + noise(np.array([[x * 9, y * 9, 1.]]))[0] * .75
        meat = join(meat, cone(p, (x, y, -.3), (x * 1.15, y * 1.1 - .08, end), q, q * .45), .12)
    pipe = np.maximum(np.abs(np.sqrt((p[:, 0] - .08) ** 2 + (p[:, 1] + .2) ** 2) - .25) - .05, p[:, 2] - .95 - (cloud(p * 3) - .5) * .5)
    meat = np.minimum(cut(meat, cone(p, (.08, -.2, -.5), (.08, -.2, 2), .25, .25), .04), np.maximum(pipe, -.5 - p[:, 2]))
    d = np.minimum(skin, meat)
    if fine:
        d = d + (cloud(p * 5) - .5) * .09 + (noise(p * V(14, 14, 2.5)) - .5) * .045
    return np.minimum(d, vertebra(p))


def vertebra(p):
    q = p - V(-.03, .36, 0)
    k = (p[:, 2] / .42) % 1 - .5
    d = np.sqrt(q[:, 0] ** 2 + q[:, 1] ** 2) - .2 - .07 * np.cos(k * TAU)
    d = np.minimum(d, np.maximum.reduce([np.abs(q[:, 0]) - .07, np.abs(k) * .42 - .1, q[:, 1] - .62, -q[:, 1]]))
    d = np.minimum(d, np.maximum.reduce([np.abs(q[:, 1]) - .07, np.abs(k) * .42 - .1, np.abs(q[:, 0]) - .48]))
    d = np.maximum(d, np.maximum(-.6 - p[:, 2], p[:, 2] - 1.62 - (cloud(p * 5) - .5) * .5))
    return cut(d, cone(p, (-.03, .36, 1.1), (-.03, .36, 2.4), .09, .1), .02) + (cloud(p * 7) - .5) * .03


# ---------------------------------------------------------------- colour
def mix(c, to, w):
    return c * (1 - w[:, None]) + to * w[:, None]


def skin(p, scale, top):
    """Wet black hide, coming off, over grey rot."""
    big, small, tiny = cloud(p * .7 + 3), cloud(p * 3.6), cloud(p * 13 + 2)
    c = mix(V(.030, .032, .019) + 0 * p, V(.012, .014, .009), top)
    c = mix(c, V(.10, .082, .05), step(.35, .9, np.sin(p[:, 2] * 2.6 + big * 7)) * .32 * (1 - top * .5))
    c = c * (.38 + 1. * scale)[:, None] * (.6 + .8 * small)[:, None]
    rough = .58 - scale * .1 + (tiny - .5) * .22
    slime = step(.52, .64, cloud(p * 1.5 + 31)) * (.35 + .5 * top)
    c = mix(c, V(.022, .034, .009) * (.4 + small)[:, None], slime * .8)
    rough = rough * (1 - slime) + .24 * slime
    rot = step(.51, .60, cloud(p * 1.05 + 70))
    dead = V(.115, .102, .075) * (.4 + .85 * small)[:, None]
    vein = 1 - step(0, .04, np.abs(cloud(p * 2.4 + 21) - .5))
    dead = dead * (1 - vein[:, None] * V(.65, .75, .5))
    sore = step(.52, .62, cloud(p * 3.8 + 60))
    dead = mix(dead, V(.10, .012, .008) * (.35 + small)[:, None], sore)
    c = mix(c, dead, rot * .88)
    rough = rough * (1 - rot) + (.4 - sore * .15) * rot
    return c, rough, small, tiny


def butcher(p, depth, bone, t, small, tiny, reach):
    """Colours inside a hole by how deep it is under the skin: a yellow seam of fat, wet meat, then darkness, and bone wherever it is."""
    grain = cloud(p * V(9, 9, 3.2) + 4)
    meat = V(.125, .013, .009) * (.2 + 1.3 * grain)[:, None]
    # Most of it is old: brown and grey, with green at the edges.
    meat = mix(meat, V(.085, .052, .034) * (.3 + 1.1 * grain)[:, None], step(.44, .6, cloud(p * 1.3 + 55)) * .85)
    meat = mix(meat, V(.045, .055, .022) * (.4 + small)[:, None], step(.55, .66, cloud(p * 1.9 + 66)) * .7)
    meat = mix(meat, V(.05, .006, .012), step(.5, .66, cloud(p * 2.1 + 44)) * .8)
    # Sinews.
    meat = mix(meat, V(.30, .19, .13), step(.62, .72, noise(p * V(11, 11, 2.2) + 8)) * .55)
    fat = step(.03, .06, depth) * step(.17, .10, depth) * step(.3, .5, cloud(p * 5 + 11))
    c = mix(meat, V(.38, .25, .085) * (.5 + .7 * small)[:, None], fat * .8)
    c = c * (1 - step(reach * .45, reach, depth) * .8)[:, None]
    ivory = V(.40, .29, .165) * (.35 + .85 * small)[:, None]
    ivory = mix(ivory, V(.10, .045, .02), step(.5, .68, cloud(p * 4.4 + 90)) * .75)
    ivory = mix(ivory, V(.12, .010, .007), step(.52, .66, cloud(p * 2.8 + 12)) * .75)
    pores = step(.62, .72, tiny)
    c = mix(c, ivory * (1 - pores * .5)[:, None], bone)
    return c, .26 + bone * .24 + tiny * .12 + step(.44, .6, cloud(p * 1.3 + 55)) * .16


def bloody(c, rough, p, where):
    w = np.clip(where, 0, 1) * step(.30, .46, cloud(p * 6.1 + 41))
    fresh = step(.35, .7, cloud(p * 2.2 + 17))[:, None]
    return mix(c, (V(.060, .005, .004) * fresh + V(.018, .0050, .0035) * (1 - fresh)) * (.4 + .9 * cloud(p * 8))[:, None], w * .88), rough * (1 - w) + (.22 + .34 * (1 - fresh[:, 0])) * w


def runs(p, below, f=2.6):
    """Streaks that ran down."""
    return step(.6, .48, noise(np.stack([p[:, 2] * f * 2.4, p[:, 1] * .5, p[:, 0] * f * 2.4], 1)) + np.clip(below, 0, 1))


def paint_head(p, n, coat, detail=True):
    whole, t = face(p), torn(p)
    scale = np.maximum(pebbles(p[:, 0] / .27, p[:, 2] / .24) * step(.35, .8, p[:, 1]), pebbles(p[:, 1] / .2, p[:, 2] / .22) * step(.8, .35, p[:, 1]))
    c, rough, small, tiny = skin(p, scale, step(.2, .9, p[:, 1]))
    h = (cloud(p * 9) - .5) * .05 + scale * .02 + tiny * .012
    blister = boils(p, KIND['seed'])
    c = mix(c, V(.34, .30, .07) * (.4 + blister)[:, None], step(.35, .8, blister) * .75)
    c = mix(c, V(.16, .03, .015), step(.0, .25, blister) * step(.6, .3, blister) * .8)
    rough = rough - step(.3, .7, blister) * .25
    # Inside the mouth.
    gape, gullet = maw(p), throat(p)
    within = np.maximum(step(.05, -.01, gape) * step(.5, .7, p[:, 2]), step(.05, .0, gullet))
    gums = V(.24, .06, .045) * (.35 + .9 * small)[:, None]
    gums = mix(gums, V(.035, .012, .014), step(.47, .6, cloud(p * 2.7 + 5)))
    gums = gums * (.25 + .75 * step(.7, 2.0, p[:, 2]))[:, None]
    lip = step(.13, .03, np.abs(gape)) * step(.55, .8, p[:, 2])
    c = mix(c, V(.075, .010, .008) * (.4 + small)[:, None], lip * .85)
    c = mix(c, gums, within)
    rough = rough * (1 - within) + .2 * within
    # Holes in the hide.
    hole, rim = step(.06, -.02, t) * (1 - within), step(.42, .04, t) * (1 - within)
    bone = step(.03, .004, skull(p, whole) if detail else np.full(len(p), 9.))
    gore, wet = butcher(p, -whole, bone, t, small, tiny, .5)
    c = mix(c, V(.055, .007, .005) * (.4 + small)[:, None], rim * .85)
    c = mix(c, gore, hole)
    rough = rough * (1 - hole) + wet * hole
    h = h * (1 - hole) + (noise(p * V(11, 11, 3)) * .035 * (1 - bone) + tiny * .02) * hole
    # Round the mouth, and down from every hole. The open end behind is raw as well.
    fed = step(.42, .06, np.abs(gape) + (small - .5) * .7) * step(1.0, 2.2, p[:, 2]) * .9 + step(.70, .77, cloud(p * 1.3 + 90)) * .6
    fed = fed + step(1.1, .2, t) * runs(p, t * .8) * step(1.1, .5, p[:, 1]) * .8
    raw = step(-.1, -.45, p[:, 2] + (small - .5) * .4)
    c, rough = bloody(c, rough, p, np.maximum(fed * (1 - hole * .75) * (1 - within * .6), raw * .7))
    return np.clip(c, 0, 1), np.clip(rough, .1, 1), h / S


def paint_body(p, n, coat, detail=True):
    whole, t = flesh(p), wounds(p)
    big, small_ = plates(p)
    off, y = along(p)
    c, rough, small, tiny = skin(p, np.maximum(big, small_ * .8), step(-.2, .9, p[:, 1] - y))
    h = (cloud(p * 5) - .5) * .09 + tiny * .02
    blister = boils(p * .8, 3.)
    c = mix(c, V(.34, .30, .07) * (.4 + blister)[:, None], step(.35, .8, blister) * .7)
    c = mix(c, V(.16, .03, .015), step(.0, .25, blister) * step(.6, .3, blister) * .8)
    mud = step(1.4, .1, p[:, 1] + (small - .5) * 1.4) * .75
    c = mix(c, V(.030, .023, .015) * (.5 + small)[:, None], mud)
    hole, rim = step(.1, -.04, t), step(.75, .05, t)
    bone = step(.05, .008, frame(p) if detail else np.full(len(p), 9.))
    gore, wet = butcher(p, -whole, bone, t, small, tiny, 1.2)
    c = mix(c, V(.055, .007, .005) * (.4 + small)[:, None], rim * .85)
    c = mix(c, gore, hole)
    rough = rough * (1 - hole) + wet * hole
    h = h * (1 - hole) + (noise(p * V(7, 7, 2)) * .06 * (1 - bone) + tiny * .03) * hole
    fed = step(2.2, .3, t) * runs(p, t * .22, 1.4) * step(5.2, 4.2, p[:, 1]) + step(.66, .74, cloud(p * .7 + 90)) * .75
    # The necks are soaked toward the heads.
    fed = fed + step(4.4, 5.5, p[:, 2] + (small - .5) * 2.2) * .7
    c, rough = bloody(c, rough, p, fed * (1 - hole * .7))
    return np.clip(c, 0, 1), np.clip(rough, .1, 1), h / S


def paint_stump(p, n, coat, detail=True):
    small, tiny = cloud(p * 3.6), cloud(p * 13 + 2)
    r = np.sqrt(p[:, 0] ** 2 + p[:, 1] ** 2)
    c, rough, *_ = skin(p, pebbles(p[:, 1] / .2, p[:, 2] / .22), np.full(len(p), .5))
    inner = step(1.17, 1.08, r)
    gore, wet = butcher(p, np.full(len(p), .35) + (small - .5) * .5, step(.03, .004, vertebra(p)), 0, small, tiny, 2.)
    c = mix(c, gore * 1.15, inner)
    rough = rough * (1 - inner) + wet * inner
    c, rough = bloody(c, rough, p, step(.52, .66, cloud(p * 1.7 + 3)) * .6 + (1 - inner) * .6)
    return np.clip(c, 0, 1), np.clip(rough, .1, 1), noise(p * V(11, 11, 3)) * .05 / S


# ---------------------------------------------------------------- teeth, claws, spikes, and what hangs off it
def horn(path, radii, sides, patch):
    """A bent spike or string along a few points, from its root to its tip."""
    path = [V(*q) for q in path]
    pts, nor, uv, faces = [], [], [], []
    x = (D.TUFTS * 96 + 55 + patch * 100) / D.SIZE
    long = len(path) - 1
    for i, (q, r) in enumerate(zip(path, radii)):
        d = path[min(i + 1, long)] - path[max(i - 1, 0)]
        d = d / max(1e-6, np.linalg.norm(d))
        s = np.cross(d, V(.31, .2, .93) if abs(d[2]) < .8 else V(1, .1, 0)); s /= np.linalg.norm(s); u = np.cross(d, s)
        for k in range(sides):
            o = s * math.cos(k * TAU / sides) + u * math.sin(k * TAU / sides)
            pts.append((q + o * r) / S); nor.append(o + d * .15); uv.append((x, 1 - .02 - (1 - .02 - D.BODY - .025) * i / long))
        if i:
            a, b = (i - 1) * sides, i * sides
            faces += [f for k in range(sides) for f in ((a + k, a + (k + 1) % sides, b + (k + 1) % sides), (a + k, b + (k + 1) % sides, b + k))]
    return pts, nor, uv, faces


def fang(at, way, long, r, lean):
    """A curved tooth. `way` is 1 down and -1 up, `lean` bends its tip inward and back."""
    a = V(*at)
    q = [a + V(lean[0] * t * t, -way * long * t, lean[1] * t * t) for t in (-.25, .15, .5, .8, 1)]
    return horn(q, [r * .95, r, r * .74, r * .4, r * .06], 7, 0)


def tones(part, root, tip, sides):
    n = len(part[0]) // sides
    return np.concatenate([np.tile(V(*root) + (V(*tip) - V(*root)) * (i / (n - 1)), (sides, 1)) for i in range(n)])


def lock(rng, root, way, out, long, wide, bend, tone, falls=.34):
    """A lock of hair or a feather: a ribbon of four pieces that falls, with the hair of the picture on it. Comes with its tones."""
    k = rng.integers(8); side = np.cross(way, out); side /= max(1e-6, np.linalg.norm(side)); side = side * math.cos(bend) + out * math.sin(bend); pts, nor, uv = [], [], []; at, w = V(*root), V(*way)
    for i in range(5):
        t = i / 4; r = wide * (1 - .45 * t) / 2; v = (1 - .5 / D.SIZE) + ((int(D.SIZE * D.BODY) + 7) / D.SIZE - (1 - .5 / D.SIZE)) * t
        pts += [(at - side * r) / S, (at + side * r) / S]; nor += [out, out]; uv += [((k * 96 + 3) / D.SIZE, v), ((k * 96 + 93) / D.SIZE, v)]; w = w + V(0, -falls, 0); w /= np.linalg.norm(w); at = at + w * long / 4
    return (pts, nor, uv, [f for i in range(4) for a in (i * 2,) for f in ((a, a + 1, a + 3), (a, a + 3, a + 2))]), np.array([tone * (.55 + .16 * i) for i in range(5) for _ in range(2)])


MEAT, HUNG = (.30, .035, .025), (.11, .010, .008)


def string(a, b, r, sag=.0):
    """A strand of flesh from a to b."""
    a, b = V(*a), V(*b)
    q = [a + (b - a) * t + V(0, -sag * math.sin(t * math.pi), 0) for t in np.linspace(0, 1, 5)]
    return horn(q, [r, r * .55, r * .4, r * .5, r * .95 if sag >= 0 else r * .1], 5, 0)


def head_parts():
    out, seed = [], int(KIND['seed'])
    for m in (-1, 1):
        for i in range(17):
            z = 1.05 + i * .2 + rng.uniform(-.03, .03)
            wide = np.interp(z, [.8, 1.8, 2.7, 3.2, 3.9, 4.4], [1.0, .93, .84, .9, .74, .5])
            large = i in (3, 4, 10, 11, 12) or (KIND is KINDS['middle'] and i in (14, 15))
            if (i * 7 + seed + (m > 0) * 3) % 13 != 4:
                long = (.62 if large else .34) * rng.uniform(.75, 1.15) * (1 if rng.random() > .12 else .4)
                out.append(('head', fang((m * wide, .16, z), 1, long, .105 if large else .075, (m * .05 + rng.uniform(-.05, .05), -.08))))
            low = -.05 - (z - .5) * .115
            if (i * 5 + seed + (m > 0) * 4) % 12 != 7:
                long = (.55 if i in (1, 2, 13, 14) else .3) * rng.uniform(.75, 1.15)
                out.append(('jaw', fang((m * (wide - .13), low - .05, z - .08), -1, long, .09 if long > .4 else .068, (m * .09 + rng.uniform(-.05, .05), -.06))))
        for i in range(3):
            out.append(('head', fang((m * (.1 + i * .15), .2, 4.55 - i * .05), 1, .36 * rng.uniform(.8, 1.2), .07, (0, -.06))))
            out.append(('jaw', fang((m * (.08 + i * .13), -.5, 4.2 - i * .04), -1, .33 * rng.uniform(.8, 1.2), .062, (0, .02))))
    # Strings of flesh that still hold the jaws together. One end follows each jaw.
    for i in range(9):
        m, z = (-1) ** i, rng.uniform(.75, 2.1)
        g = string((m * rng.uniform(.8, 1.02), .22, z), (m * rng.uniform(.75, .98), -.2 - (z - .5) * .115, z + rng.uniform(-.2, .2)), rng.uniform(.03, .07))
        out.append((['head'] * 10 + ['jaw'] * 15, g, tones(g, MEAT, MEAT, 5)))
    # Rags of skin and drool under the chin.
    for i in range(15):
        a, z = rng.uniform(-1, 1), rng.uniform(.4, 3.9)
        x = a * (.8 - .08 * z)
        q = [(x, -.68 - .02 * z, z), (x * 1.03, -.95, z - .02), (x * 1.05, -1.0 - rng.uniform(.1, .7), z - rng.uniform(.0, .2))]
        g = horn(q, [.1, .055, .01], 5, 0)
        out.append(('jaw', g, tones(g, HUNG, MEAT, 5)))
    # Spikes at the back of the skull.
    for m in (-1, 1):
        for i in range(4):
            x, z = m * (.3 + i * .27), .05 - i * .03
            y = 1.12 - i * .12
            g = horn([(x, y - .1, z), (x * 1.08, y + .16, z - .16), (x * 1.16, y + .3 + rng.uniform(0, .14), z - .46)], [.17, .1, .012], 6, 0)
            out.append(('head', g, tones(g, (.10, .085, .07), (.75, .7, .6), 6)))
    return out


def body_parts():
    out = []
    names = list(BONES)
    ends = [(np.array(BONES[n][1]), np.array(BONES[n][2]), BONES[n][3]) for n in names]

    def near(q):
        return names[int(np.argmin([cone(V(*q)[None], a, b, r, r)[0] for a, b, r in ends]))]

    # Rows of spikes on the plates. They sit wherever the skin is there.
    spots = [(n, x, z) for n in (*NECKS, 'back') for x in ((-.62, 0, .62) if n != 'back' else (-3.1, -2.48, -1.86, -1.24, -.62, .62, 1.24, 1.86, 2.48, 3.1)) for z in np.arange(1.98 if n != 'back' else -16.5, 4.6 if n != 'back' else 1.4, .66)]
    for n, x, z in spots:
        cx, y0 = 0, 7.
        if n != 'back':
            k = np.array(NECKS[n])
            cx = np.interp(z, k[:, 2], k[:, 0])
        ys = np.linspace(8.2, 2.5, 140)
        column = np.stack([np.full(140, cx + x), ys, np.full(140, z)], 1).astype(np.float32)
        inside = np.nonzero(body(column) < 0)[0]
        if not len(inside) or wounds(column[inside[:1]])[0] < .25 or rng.random() < .16:
            continue
        y = ys[inside[0]]
        tall = rng.uniform(.3, .55) * (1.25 if x == 0 else .85) * (1 if rng.random() > .2 else .45)
        lean = (x * .16, -.55)
        g = horn([(cx + x, y - .16, z + .18), (cx + x + lean[0] * .4, y + tall * .55, z - .06), (cx + x + lean[0], y + tall, z + lean[1])], [.24, .13, .015], 6, 0)
        out.append((near((cx + x, y, z)), g, tones(g, (.10, .085, .07), (.6, .54, .44), 6)))
    for m in (-1, 1):
        for i in range(5):
            a = math.radians(-40 + i * 21)
            s, c = math.sin(a), math.cos(a)
            q = [(m * (6.4 + s * r), h, .15 + c * r) for r, h in ((1.75, .3), (2.05, .36), (2.35, .22), (2.55, .03))]
            g = horn(q, [.19, .17, .1, .015], 7, 0)
            out.append(('hand' + ('L' if m > 0 else 'R'), g, tones(g, (.07, .055, .04), (.42, .33, .22), 7)))
    # Rags of flesh under the necks, in front of the chest and off the legs.
    for i in range(46):
        n = list(NECKS)[i % 3]
        k = np.array(NECKS[n])
        z = rng.uniform(1.6, 4.9)
        x = np.interp(z, k[:, 2], k[:, 0]) + rng.uniform(-.75, .75)
        ys = np.linspace(.3, 7, 150)
        column = np.stack([np.full(150, x), ys, np.full(150, z)], 1).astype(np.float32)
        inside = np.nonzero(body(column) < 0)[0]
        if not len(inside):
            continue
        y, long = ys[inside[0]], rng.uniform(.3, 1.25)
        q = [(x, y + .15, z), (x + rng.uniform(-.06, .06), y - long * .4, z), (x + rng.uniform(-.1, .1), y - long, z - rng.uniform(0, .2))]
        w = rng.uniform(.07, .17)
        g = horn(q, [w, w * .6, .012], 5, 0)
        out.append((near((x, y + .2, z)), g, tones(g, HUNG, MEAT, 5)))
    return out


def stump_parts():
    out = []
    for i in range(20):
        a, r = rng.uniform(0, TAU), rng.uniform(.5, 1.15)
        x, y, z = math.cos(a) * r, math.sin(a) * r, rng.uniform(.1, .6)
        long = rng.uniform(.4, 1.1)
        q = [(x, y, z - .3), (x * 1.08, y * 1.05 - .1, z + .15), (x * 1.12, y * 1.05 - .15 - long * .5, z + .3), (x * 1.13, y * 1.05 - long, z + .3)]
        g = horn(q, [rng.uniform(.06, .12), .06, .04, .01], 5, 0)
        out.append(('head', g, tones(g, MEAT, HUNG, 5)))
    return out


def hold_head(d, co, names):
    z, y = co[:, 2] * S, co[:, 1] * S
    front, upper = z > .5, y > .02 - np.maximum(0, z - .5) * .05
    tongue = front & (z > 1.0) & (egg(co * S, (.05, -.35, 2.1), (.56, .19, 1.35), 5) < 0)
    jaw, head, lick = names.index('jaw'), names.index('head'), names.index('tongue')
    d[:, lick] += np.where(tongue, -1, 9)
    d[front & upper & ~tongue, jaw] += 2
    d[front & ~upper & ~tongue, head] += 2
    d[~front, jaw] += np.where(y[~front] < -.1, .02, .3)


def shrunk(bones):
    out = {n: (p, tuple(x / S for x in a), tuple(x / S for x in b), r / S) for n, (p, a, b, r) in bones.items()}
    # The steps want four at least.
    return out | {f'none{i}': (None, (0, -90, 0), (0, -90, 1), .1) for i in range(4 - len(out))}


def make(part):
    global KIND
    own = dict(COATS={'coat1': None}, tufts=lambda *_: [])
    small = lambda f: lambda p, fine=True: f(p * S, fine) / S
    look = lambda f: lambda p, n, coat, detail=True: f(p * S, n, coat, detail)
    if part == 'body':
        own |= dict(BONES=shrunk(BONES), body=small(body), paint=look(paint_body), hard_parts=body_parts, hold=lambda *_: None, BOX=(.055 / S, V(-9.2, -.15, -18.4) / S, V(9.2, 8.3, 6.4) / S),
                    TRIS=34000, BLEND=.32 / S, SIZE=2048, delicate=lambda co: (co[:, 2] * S > 1) | (wounds(co * S) < .4) | (co[:, 1] * S < .9))
    elif part == 'stump':
        own |= dict(BONES=shrunk(STUMP), body=small(stump), paint=look(paint_stump), hard_parts=stump_parts, hold=lambda *_: None, BOX=(.022 / S, V(-1.6, -1.6, -1) / S, V(1.6, 1.6, 2.1) / S), TRIS=8000, BLEND=.1, SIZE=1024, delicate=lambda co: co[:, 2] > 0)
    else:
        KIND = KINDS[part]
        own |= dict(BONES=shrunk(HEAD), body=small(head), paint=look(paint_head), hard_parts=head_parts, hold=hold_head, BOX=(.027 / S, V(-1.8, -1.6, -1.3) / S, V(1.8, 2., 5.2) / S),
                    TRIS=17000, BLEND=.12 / S, SIZE=1536, delicate=lambda co: (torn(co * S) < .2) | (np.abs(maw(co * S)) < .12))
    if os.environ.get('DRAFT'):
        own['SIZE'], own['BOX'] = 1024, (own['BOX'][0] * 1.6, *own['BOX'][1:])
    D.main('boss_' + part, **own)


if __name__ == '__main__':
    for name in sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ('body', *KINDS, 'stump'):
        make(name)
