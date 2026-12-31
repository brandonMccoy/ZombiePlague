"""Sculpts the undead dog out of code: a starved shepherd with mange, a torn flank and bare teeth.

    blender --background --python art/dog.py

Its body is one smooth distance field, so any spot on it can be asked for its height, slope and colour. That gives the mesh and
its pictures alike. Writes src/assets/models/dog/: dog.json (mesh, bones), coat1.webp and coat2.webp (colour, alpha for hair)
and relief.webp (bumps, roughness). gator.py and deer.py bring a body, paint and bones of their own to the same steps. Axes are the game's: x to its left, y up, z the way it faces. Metres.
"""
import base64, json, math, os
from concurrent.futures import ThreadPoolExecutor
import numpy as np
import bpy
import openvdb

HERE = os.path.dirname(os.path.abspath(__file__))
MODELS = os.path.join(HERE, '..', 'src', 'assets', 'models')
SIZE, BODY = 1024, .86  # the body fills this share of the picture from the top, hair and teeth the rest
TRIS = 8200
BLEND = .013  # how far apart two bones still share a corner
rng = np.random.default_rng(11)
V = lambda *a: np.array(a, np.float32)

# ---------------------------------------------------------------- bones: parent, where it turns, where it ends, how thick it is
BONES = {
    'hips': (None, (0, .61, -.30), (0, .61, -.42), .085),
    'spine': ('hips', (0, .62, -.24), (0, .60, -.10), .1),
    'chest': ('spine', (0, .60, -.04), (0, .57, .20), .13),
    'neck': ('chest', (0, .65, .27), (0, .78, .40), .08),
    'head': ('neck', (0, .81, .425), (0, .825, .64), .06),
    'jaw': ('head', (0, .795, .47), (0, .735, .61), .02),
    'tail1': ('hips', (0, .635, -.41), (0, .53, -.50), .024),
    'tail2': ('tail1', (0, .53, -.50), (0, .41, -.555), .02),
    'tail3': ('tail2', (0, .41, -.555), (0, .28, -.60), .012),
}
for s, m in (('L', 1), ('R', -1)):
    BONES |= {
        'scap' + s: ('chest', (m * .055, .67, .17), (m * .088, .54, .262), .05),
        'arm' + s: ('scap' + s, (m * .088, .54, .262), (m * .096, .435, .145), .05),
        'fore' + s: ('arm' + s, (m * .096, .435, .145), (m * .09, .19, .165), .032),
        'wrist' + s: ('fore' + s, (m * .09, .19, .165), (m * .09, .05, .185), .022),
        'fingers' + s: ('wrist' + s, (m * .09, .05, .185), (m * .09, .02, .245), .024),
        'thigh' + s: ('hips', (m * .068, .595, -.315), (m * .098, .415, -.235), .07),
        'shin' + s: ('thigh' + s, (m * .098, .415, -.235), (m * .092, .22, -.42), .032),
        'hock' + s: ('shin' + s, (m * .092, .22, -.42), (m * .092, .055, -.385), .02),
        'toes' + s: ('hock' + s, (m * .092, .055, -.385), (m * .092, .02, -.32), .024),
    }

# ---------------------------------------------------------------- noise
TABLE = rng.random((32, 32, 32), np.float32)


def noise(p):
    """Smooth noise from 0 to 1, one lump per unit."""
    i = np.floor(p).astype(np.int32)
    f = p - i
    f = f * f * (3 - 2 * f)
    i &= 31
    j = (i + 1) & 31
    x0, y0, z0, x1, y1, z1 = i[:, 0], i[:, 1], i[:, 2], j[:, 0], j[:, 1], j[:, 2]
    fx, fy, fz = f[:, 0], f[:, 1], f[:, 2]
    T = TABLE
    a = (T[x0, y0, z0] * (1 - fx) + T[x1, y0, z0] * fx) * (1 - fy) + (T[x0, y1, z0] * (1 - fx) + T[x1, y1, z0] * fx) * fy
    b = (T[x0, y0, z1] * (1 - fx) + T[x1, y0, z1] * fx) * (1 - fy) + (T[x0, y1, z1] * (1 - fx) + T[x1, y1, z1] * fx) * fy
    return a * (1 - fz) + b * fz


def cloud(p):
    return noise(p) * .55 + noise(p * 2.3 + 5) * .3 + noise(p * 5.1 + 9) * .15


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


# ---------------------------------------------------------------- shapes, each the distance to its surface
def cone(p, a, b, ra, rb):
    """A limb from a to b, as thick as ra and rb at its ends."""
    a, b = V(*a), V(*b)
    d = b - a
    t = np.clip((p - a) @ d / (d @ d), 0, 1)
    return np.linalg.norm(p - a - t[:, None] * d, axis=1) - (ra + (rb - ra) * t)


def egg(p, c, r, tilt=0):
    """An ellipsoid, tipped forward by `tilt` degrees."""
    q = p - V(*c)
    if tilt:
        s, k = math.sin(math.radians(tilt)), math.cos(math.radians(tilt))
        q = np.stack([q[:, 0], q[:, 1] * k + q[:, 2] * s, q[:, 2] * k - q[:, 1] * s], 1)
    r = V(*r)
    k0, k1 = np.linalg.norm(q / r, axis=1), np.linalg.norm(q / (r * r), axis=1)
    return k0 * (k0 - 1) / np.maximum(k1, 1e-6)


def join(a, b, k):
    h = np.clip(.5 + .5 * (b - a) / k, 0, 1)
    return b * (1 - h) + a * h - k * h * (1 - h)


def cut(a, b, k):
    return -join(-a, b, k)


# The torn flank is on its left, the torn cheek on its right.
FLANK, CHEEK = (.115, .555, -.03), (-.045, .79, .555)
RIBS = [(.085 - i * .043, 1) for i in range(6)]


def flank(p):
    q = (p - V(*FLANK)) / V(.075, .088, .125)
    return np.linalg.norm(q, axis=1) - 1 + (cloud(p * 26) - .5) * .5


def cheek(p):
    q = (p - V(*CHEEK)) / V(.03, .022, .05)
    return np.linalg.norm(q, axis=1) - 1 + (cloud(p * 60 + 7) - .5) * .5


def bones_bare(p):
    """Ribs seen through the hole in the flank."""
    d = np.full(len(p), 9., np.float32)
    for z, _ in RIBS:
        # Each rib is an arc round the chest, slanting back as it goes down.
        c = np.stack([np.zeros(len(p)), np.full(len(p), .56), z - (.66 - p[:, 1]) * .32], 1)
        q = p - c
        ring = np.sqrt((q[:, 0] / .094) ** 2 + (q[:, 1] / .138) ** 2)
        d = np.minimum(d, np.sqrt(((ring - 1) * .1) ** 2 + q[:, 2] ** 2) - .0085)
    return np.maximum(d, -p[:, 0])


def mouth(p):
    m = np.stack([np.abs(p[:, 0]), p[:, 1], p[:, 2]], 1)
    # A wedge that opens toward the front.
    top = p[:, 1] - (.787 + (p[:, 2] - .47) * .02)
    low = (.782 - (p[:, 2] - .47) * .33) - p[:, 1]
    return np.maximum.reduce([top, low, .478 - p[:, 2], m[:, 0] - .06])


def body(p, fine=True):
    m = np.stack([np.abs(p[:, 0]), p[:, 1], p[:, 2]], 1)
    d = egg(m, (0, .545, .12), (.108, .165, .185), -8)                    # chest
    d = join(d, egg(m, (0, .565, -.03), (.103, .135, .18), 10), .05)      # ribs
    d = join(d, egg(m, (0, .615, -.19), (.064, .068, .15), 6), .06)       # starved belly
    d = join(d, cone(m, (0, .69, .17), (0, .672, -.28), .03, .032), .05)  # back
    d = join(d, egg(m, (.034, .615, -.32), (.055, .072, .11), 14), .05)   # croup
    d = join(d, egg(m, (.045, .665, -.27), (.014, .016, .03)), .025)      # hip bones
    d = join(d, cone(m, (0, .45, .27), (0, .42, .08), .035, .03), .06)    # breastbone
    d = join(d, cone(m, (0, .625, .22), (0, .775, .4), .098, .066), .06)  # neck
    d = join(d, cone(m, (0, .56, .28), (0, .735, .425), .05, .035), .05)  # throat
    # Front legs.
    d = join(d, cone(m, (.05, .675, .165), (.082, .545, .255), .035, .047), .045)
    d = join(d, cone(m, (.057, .69, .15), (.093, .56, .24), .008, .008), .02)
    d = join(d, egg(m, (.082, .53, .185), (.034, .075, .06), 30), .035)
    leg = cone(m, (.09, .535, .255), (.096, .44, .15), .044, .036)
    leg = join(leg, cone(m, (.096, .435, .135), (.096, .455, .115), .02, .013), .02)   # elbow
    leg = join(leg, cone(m, (.096, .43, .15), (.091, .3, .162), .034, .023), .025)
    leg = join(leg, cone(m, (.091, .3, .162), (.09, .2, .166), .021, .0195), .015)
    leg = join(leg, egg(m, (.09, .19, .168), (.0225, .027, .0235)), .012)
    leg = join(leg, cone(m, (.09, .19, .165), (.09, .06, .18), .018, .02), .012)
    leg = join(leg, egg(m, (.09, .152, .143), (.009, .012, .01)), .01)                  # carpal pad
    d = join(d, leg, .03)
    # Hind legs.
    leg = join(cone(m, (.062, .59, -.31), (.092, .44, -.245), .078, .05), egg(m, (.075, .53, -.36), (.04, .09, .052), -20), .04)
    leg = join(leg, egg(m, (.1, .425, -.222), (.034, .038, .034)), .025)                 # knee
    leg = join(leg, cone(m, (.097, .41, -.255), (.093, .3, -.35), .042, .024), .03)
    leg = join(leg, cone(m, (.093, .3, -.35), (.092, .225, -.418), .02, .017), .015)
    leg = join(leg, cone(m, (.093, .35, -.365), (.092, .235, -.44), .007, .0095), .014)  # the tendon to the heel
    leg = join(leg, cone(m, (.092, .24, -.44), (.092, .2, -.415), .016, .019), .012)
    leg = join(leg, cone(m, (.092, .21, -.418), (.092, .06, -.385), .0175, .0185), .012)
    d = join(d, leg, .035)
    # Paws: a pad and four toes with knuckles.
    for x, z in ((.09, .19), (.092, -.38)):
        paw = egg(m, (x, .036, z + .012), (.03, .03, .036))
        for i, (tx, tz) in enumerate(((-.026, .036), (-.0095, .052), (.0095, .052), (.026, .036))):
            paw = join(paw, cone(m, (x + tx * .8, .04, z + .012), (x + tx * 1.08, .02, z + tz), .0135, .0125), .006)
        d = join(d, paw, .012)
    # Tail.
    d = join(d, cone(m, (0, .635, -.4), (0, .53, -.5), .03, .02), .03)
    d = join(d, cone(m, (0, .53, -.5), (0, .41, -.555), .02, .015), .01)
    d = join(d, cone(m, (0, .41, -.555), (0, .28, -.6), .015, .007), .01)
    # Head.
    h = egg(m, (0, .842, .468), (.062, .056, .08), -6)
    h = join(h, cone(m, (0, .895, .43), (0, .888, .485), .012, .01), .03)                # crest
    h = join(h, egg(m, (.044, .822, .47), (.028, .04, .044)), .025)                      # chewing muscles
    h = join(h, cone(m, (0, .838, .525), (0, .822, .645), .039, .0265), .03)              # muzzle
    h = join(h, cone(m, (.018, .812, .53), (.0145, .803, .635), .024, .0165), .015)       # lips
    h = join(h, egg(m, (.036, .872, .522), (.013, .008, .02), 0), .014)                  # brows
    h = join(h, egg(m, (0, .834, .667), (.0165, .013, .013)), .008)                      # nose
    d = join(d, h, .035)
    jaw = join(cone(m, (.026, .782, .475), (.012, .738, .605), .0145, .0105), cone(m, (0, .772, .5), (0, .737, .61), .014, .0115), .018)
    d = np.minimum(d, join(d, jaw, .012))
    d = cut(d, mouth(p), .006)
    tongue = egg(m, (0, .768, .555), (.0165, .006, .06), -19)
    d = np.minimum(d, tongue)
    d = cut(d, egg(m, (.0385, .857, .531), (.0125, .0105, .011)), .006)                  # eye sockets
    d = cut(d, egg(m, (.0085, .834, .681), (.004, .0035, .006)), .003)                   # nostrils
    # Ears stand up, one of them torn off halfway.
    e = m - V(.046, .885, .44)
    e = np.stack([e[:, 0] - e[:, 1] * .28, e[:, 1], e[:, 2] + e[:, 1] * .12], 1)
    along = np.clip(e[:, 1] / .088, 0, 1)
    ear = np.sqrt((e[:, 0] / (1.02 - along * .9)) ** 2 + (e[:, 2] * 2.4 / (1.02 - along * .7)) ** 2 + (np.maximum(0, np.abs(e[:, 1] - .04) - .046) * 3) ** 2) - .027
    ear = cut(ear * .5, egg(e, (0, .042, .017), (.018, .048, .0125)), .004)
    ragged = (p[:, 1] - .925 - (cloud(p * 70) - .5) * .045) * .7
    ear = np.where(p[:, 0] < 0, np.maximum(ear, ragged), ear)
    d = join(d, ear, .012)
    if fine:
        # Skin hung over bones: ribs, the ridge of the back, sinews.
        side = step(.03, .075, m[:, 0]) * step(.40, .47, p[:, 1]) * step(.70, .64, p[:, 1]) * step(-.17, -.09, p[:, 2]) * step(.15, .08, p[:, 2])
        wave = np.cos((p[:, 2] + (.66 - p[:, 1]) * .32 - .085) / .043 * 2 * math.pi)
        d = d - side * (wave * .0052 - .001)
        ridge = np.exp(-(m[:, 0] / .012) ** 2) * step(.64, .67, p[:, 1]) * step(.24, .16, p[:, 2]) * step(-.4, -.34, p[:, 2])
        d = d - ridge * (.003 + .0035 * np.cos(p[:, 2] / .032 * 2 * math.pi))
        d = d - (cloud(p * 22) - .5) * .007
        # The wounds.
        f = flank(p)
        d = cut(d, np.maximum(f * .07, -(egg(m, (0, .555, .0), (.088, .128, .25)))), .006)
        d = np.where(f < .25, np.minimum(d, np.maximum(bones_bare(p), (f - .12) * .07)), d)
        d = d + step(.15, -.3, cheek(p)) * .006
    return d


def chunks(f, p, n=400000):
    return np.concatenate([f(p[i:i + n]) for i in range(0, len(p), n)])


def slope(f, p, e=.0012):
    g = np.stack([f(p + V(*o)) - f(p - V(*o)) for o in ((e, 0, 0), (0, e, 0), (0, 0, e))], 1)
    return g / np.maximum(1e-9, np.linalg.norm(g, axis=1, keepdims=True))


# ---------------------------------------------------------------- fur, skin and gore
def strands(p, scale=1.):
    """Hair lying along the body, as noise drawn out lengthwise. 0 to 1."""
    leg = step(.46, .36, p[:, 1])[:, None]
    face = step(.47, .53, p[:, 2])[:, None] * (1 - leg)
    tail = step(-.43, -.47, p[:, 2])[:, None] * step(.3, .34, p[:, 1])[:, None] * step(.05, .03, np.abs(p[:, 0]))[:, None]
    out = 0
    for w, way in ((leg, (0, -1, .05)), (tail, (0, -.85, -.5)), (face * (1 - tail), (0, .2, -1)), ((1 - leg) * (1 - face) * (1 - tail), (0, -.5, -.87))):
        f = V(*way); f = f / np.linalg.norm(f)
        s = np.cross(f, V(1, 0, 0)); s = s / np.linalg.norm(s)
        bend = (noise(p * 14)[:, None] - .5) * .02
        q = np.stack([p @ f * 26, (p @ s + bend[:, 0]) * 210, (p[:, 0] + bend[:, 0]) * 210], 1) * scale
        out = out + w[:, 0] * (noise(q) * .6 + noise(q * V(1.7, 2.3, 2.3) + 11) * .4)
    return out


COATS = {
    # back, sides, legs and face, in linear light
    'coat1': (V(.012, .010, .009), V(.105, .062, .032), V(.135, .085, .048)),
    'coat2': (V(.050, .043, .036), V(.092, .078, .064), V(.120, .105, .088)),
}


def bald(p):
    """Where mange took the hair, 0 to 1."""
    return step(.565, .62, cloud(p * 9 + 40) + .05 * step(.0, -.35, p[:, 2]) - .06 * step(.62, .7, p[:, 1]))


def paint(p, n, coat, detail=True):
    """Colour, roughness and height of the surface at p."""
    back, side, pale = COATS[coat]
    m = np.abs(p[:, 0])
    big, small, tiny = cloud(p * 7 + 3), cloud(p * 34), cloud(p * 110 + 2)
    hair = strands(p) if detail else np.full(len(p), .5, np.float32)
    # A dark saddle and mask, light legs and belly.
    height = p[:, 1] + (big - .5) * .16
    saddle = step(.56, .64, height) * step(.46, .36, p[:, 2])
    mask = step(.54, .60, p[:, 2] + (big - .5) * .06) + step(.9, .92, p[:, 1]) * step(.38, .42, p[:, 2])
    low = np.clip(step(.45, .33, p[:, 1]) + step(.5, .43, p[:, 1]) * step(.09, .05, m), 0, 1)
    c = side * (1 - low[:, None]) + pale * low[:, None]
    c = c * (1 - saddle[:, None]) + back * saddle[:, None]
    mask = np.clip(mask, 0, 1)[:, None] * .85
    c = c * (1 - mask) + back * mask
    c = c * (.35 + 1.15 * hair)[:, None] * (.7 + .6 * small)[:, None]
    rough, h = .86 - hair * .12, hair * .0016
    # Mud and old rain.
    dirt = np.clip(step(.5, .7, small * .5 + big * .5 + step(.3, .02, p[:, 1]) * .28), 0, 1)[:, None] * .6
    c = c * (1 - dirt) + V(.035, .028, .02) * dirt
    # Mange: grey, cracked, sore skin with a few hairs left.
    b = bald(p) * (.75 + .25 * step(.35, .6, 1 - hair))
    skin = V(.088, .062, .054) * (.55 + .8 * small)[:, None]
    vein = 1 - step(0, .03, np.abs(cloud(p * 16 + 21) - .5))
    skin = skin * (1 - vein[:, None] * V(.5, .55, .35))
    sore = step(.56, .66, cloud(p * 30 + 60))[:, None]
    skin = skin * (1 - sore) + V(.06, .009, .007) * (.4 + small)[:, None] * sore
    crust = step(.62, .7, tiny)[:, None] * .5
    skin = skin * (1 - crust) + V(.06, .045, .03) * crust
    c = c * (1 - b[:, None]) + skin * b[:, None]
    rough = rough * (1 - b) + (.62 - sore[:, 0] * .25) * b
    h = h * (1 - b * .85) + (tiny - .5) * .0014 * b - b * .0012
    # Nose, eyelids, lips.
    nose = step(.022, .014, np.linalg.norm((p - V(0, .834, .672)) * V(1, 1.2, 1), axis=1))
    lid = step(.021, .014, np.linalg.norm(np.stack([m, p[:, 1], p[:, 2]], 1) - V(.0385, .857, .528), axis=1))
    lip = step(.0055, .001, np.abs(mouth(p))) * step(.485, .5, p[:, 2])
    for w, col, r in ((nose, V(.012, .011, .011), .3), (lid, V(.03, .01, .009), .4), (lip, V(.016, .009, .009), .38)):
        c = c * (1 - w[:, None]) + col * w[:, None]
        rough = rough * (1 - w) + r * w
    # Inside the mouth, and blood all round it.
    q = np.stack([m, p[:, 1], p[:, 2]], 1)
    within = step(.004, -.001, mouth(p)) * step(.03, .02, m) * step(.485, .495, p[:, 2])
    gums = V(.12, .018, .016) * (.45 + small)[:, None]
    c = c * (1 - within[:, None]) + gums * within[:, None]
    rough = rough * (1 - within) + .25 * within
    torn = step(.12, -.05, cheek(p))
    meat = V(.115, .010, .008) * (.35 + 1.1 * cloud(p * V(60, 150, 60)))[:, None]
    c = c * (1 - torn[:, None]) + meat * torn[:, None]
    rough = rough * (1 - torn) + .28 * torn
    # The flank: a ragged edge, wet meat, brown ribs, black behind them.
    f = flank(p)
    rim, hole = step(.45, .12, f), step(.13, .05, f)
    deep = step(.0, .02, body_plain(p) * -1) if detail else np.zeros(len(p))
    rib = step(.003, .0005, bones_bare(p))
    gore = meat * (1 - deep[:, None] * .8)
    gore = gore * (1 - rib[:, None]) + V(.24, .16, .09) * (.45 + .7 * small)[:, None] * rib[:, None]
    gore = gore * (1 - step(.5, .62, small)[:, None] * .55 * V(.4, 1, 1))
    c = c * (1 - rim[:, None] * .9) + V(.05, .005, .004) * rim[:, None] * .9
    c = c * (1 - hole[:, None]) + gore * hole[:, None]
    rough = rough * (1 - rim) + (.33 + rib * .15) * rim
    h = h * (1 - rim) + tiny * .0016 * rim
    # What it ate, dried down its chin, throat, chest and front paws, and blood run from the flank.
    v = p - V(0, .77, .6)
    fed = step(.2, .03, np.linalg.norm(v * V(1.3, np.float32(1), 1) * np.where(v[:, 1:2] < 0, .62, 1.7), axis=1) + (small - .5) * .13)
    fed = np.maximum(fed, step(.17, .04, np.linalg.norm((p - V(0, .53, .3)) * V(1.3, .8, 1.4), axis=1) + (small - .5) * .16) * .9)
    fed = np.maximum(fed, step(.16, .03, p[:, 1] + (small - .5) * .2) * step(.05, .12, p[:, 2]) * .85)
    run = step(.62, .5, noise(np.stack([p[:, 2] * 75, p[:, 1] * 4, p[:, 0] * 8], 1)) + np.clip((.5 - p[:, 1]) * 1.6, 0, 1)) * step(.02, .05, p[:, 0]) * step(.13, .08, np.abs(p[:, 2] + .03)) * step(.56, .5, p[:, 1])
    fed = np.maximum(fed, run * .9)
    fed = np.maximum(fed, step(.63, .69, cloud(p * 11 + 90)) * .8) * (1 - hole) * (1 - within)
    blood = V(.045, .0042, .003) * (.35 + .9 * hair)[:, None]
    c = c * (1 - fed[:, None] * .92) + blood * fed[:, None] * .92
    rough = rough - fed * .28
    return np.clip(c, 0, 1), np.clip(rough, .12, 1), h


def body_plain(p):
    """How far below the unhurt skin p lies, negative inside."""
    return body(p, False)


# ---------------------------------------------------------------- meshes
BOX = .004, V(-.17, -.02, -.65), V(.17, 1.02, .72)


# (which places are seen from close by, how many times as fine the picture is there), or None.
ZOOM = None


def delicate(co):
    """The corners that keep more triangles: head, paws and wound."""
    return (co[:, 2] > .44) & (co[:, 1] > .7) | (co[:, 1] < .08) | (flank(co) < .3)


# (how high it starts, size of its cells, lowest and highest corner, triangles): everything above that height is made by itself, of finer cells. Or None.
HEAD = None


def shell(name, box, side):
    """The distance field within `box` as a mesh. `side(p)` is below zero where it belongs to this piece."""
    vox, lo, hi = box
    dims = np.ceil((hi - lo) / vox).astype(int)
    field = np.empty(dims, np.float32)
    y, z = np.meshgrid(np.arange(dims[1]), np.arange(dims[2]), indexing='ij')

    def slab(i):
        n = min(4, dims[0] - i)
        p = np.stack([np.repeat(np.arange(i, i + n), y.size), np.tile(y.ravel(), n), np.tile(z.ravel(), n)], 1).astype(np.float32) * vox + lo
        d = side(p) if side else None
        out = np.empty(len(p), np.float32)
        near = np.ones(len(p), bool) if d is None else d < .012
        out[~near] = d[~near] if d is not None else 0
        if near.any():
            out[near] = body(p[near]) if d is None else np.maximum(body(p[near]), d[near])
        field[i:i + n] = out.reshape(n, *y.shape)

    with ThreadPoolExecutor(6) as pool:
        list(pool.map(slab, range(0, dims[0], 4)))
    grid = openvdb.FloatGrid(1.)
    grid.copyFromArray(field)
    pts, quads = grid.convertToQuads(0.)
    pts = np.asarray(pts, np.float32) * vox + lo
    me = bpy.data.meshes.new(name)
    me.from_pydata(pts.tolist(), [], np.asarray(quads)[:, ::-1].tolist())
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    return ob


def fewer(ob, wants, sparing):
    """With few enough triangles for the game: evenly at first, then `sparing` what is delicate."""
    fine = ob.vertex_groups.new(name='fine')
    co = np.array([v.co for v in ob.data.vertices], np.float32)
    fine.add(np.nonzero(delicate(co))[0].tolist(), 1, 'REPLACE')
    for want in wants:
        ob.data.calc_loop_triangles()
        d = ob.modifiers.new('fewer', 'DECIMATE')
        d.ratio, d.use_collapse_triangulate = min(1, want / len(ob.data.loop_triangles)), True
        if want == wants[-1]:
            d.vertex_group, d.invert_vertex_group, d.vertex_group_factor = 'fine', True, sparing
        bpy.ops.object.modifier_apply(modifier='fewer')


def surface():
    """The distance field as a mesh, then with few enough triangles for the game."""
    head = None
    if HEAD:
        from_, vox, lo, hi, tris = HEAD
        head = loose(shell('head', (vox, lo, hi), lambda p: from_ - p[:, 1]))
        fewer(head, (tris * 3, tris), .5)
        head.hide_set(True)
        bpy.ops.object.select_all(action='DESELECT')
    # They overlap a little where they meet.
    ob = shell('dog', BOX, (lambda p: p[:, 1] - from_ - .004) if head else None)
    ob = loose(ob)
    me = ob.data
    fewer(ob, (max(22000, TRIS * 8 // 5), TRIS), .5)
    if head:
        head.hide_set(False)
        head.select_set(True)
        bpy.ops.object.join()
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.normals_make_consistent(inside=False)
    if ZOOM:
        # What is seen from close by gets pieces of its own, and more of the picture.
        mask, times = ZOOM
        bpy.ops.object.mode_set(mode='OBJECT')
        me = ob.data
        near = mask(np.array([p.center for p in me.polygons], np.float32))
        for on in (near, ~near):
            me.polygons.foreach_set('select', on)
            bpy.ops.object.mode_set(mode='EDIT')
            bpy.ops.uv.smart_project(angle_limit=math.radians(70), island_margin=.004, area_weight=.3)
            bpy.ops.object.mode_set(mode='OBJECT')
        big = lambda on: math.sqrt(sum(p.area for p, k in zip(me.polygons, on) if k))
        spots = np.array([d.uv for d in me.uv_layers[0].data], np.float32)
        of = np.zeros(len(spots), bool)
        for p, k in zip(me.polygons, near):
            of[p.loop_start:p.loop_start + p.loop_total] = k
        spots[of] *= times * big(near) / big(~near)
        me.uv_layers[0].data.foreach_set('uv', spots.ravel())
        me.polygons.foreach_set('select', np.ones(len(me.polygons), bool))
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
    else:
        bpy.ops.uv.smart_project(angle_limit=math.radians(70), island_margin=.004, area_weight=.3)
    bpy.ops.uv.pack_islands(rotate=True, margin=.003, shape_method='CONCAVE')
    bpy.ops.object.mode_set(mode='OBJECT')
    me = ob.data
    me.calc_loop_triangles()
    co = np.array([v.co for v in me.vertices], np.float32)
    nor = np.array([v.normal for v in me.vertices], np.float32)
    tri = np.array([t.vertices for t in me.loop_triangles])
    uv = np.array([d.uv for d in me.uv_layers[0].data], np.float32)[np.array([t.loops for t in me.loop_triangles])]
    # From the top left, squeezed into the body's share of the picture.
    uv = np.stack([uv[..., 0], (1 - uv[..., 1]) * BODY], -1)
    print('DOG mesh', len(co), 'corners', len(tri), 'triangles', 'low', co.min(0), 'high', co.max(0))
    return co, nor, tri, uv


def loose(ob):
    """Drops crumbs that touch nothing."""
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.separate(type='LOOSE')
    bpy.ops.object.mode_set(mode='OBJECT')
    parts = sorted(bpy.context.selected_objects, key=lambda o: len(o.data.vertices))
    big = parts[-1]
    for o in parts[:-1]:
        if len(o.data.vertices) < 150:
            bpy.data.objects.remove(o, do_unlink=True)
    bpy.ops.object.select_all(action='DESELECT')
    for o in [o for o in bpy.data.objects if o.type == 'MESH' and o.visible_get()]:
        o.select_set(True)
    bpy.context.view_layer.objects.active = big
    if len(bpy.context.selected_objects) > 1:
        bpy.ops.object.join()
    return big


def raster(co, nor, tri, uv):
    """For every pixel of the body's share: which triangle is there, and where on it."""
    H = int(SIZE * BODY)
    who, bary = np.full((SIZE, SIZE), -1, np.int32), np.zeros((SIZE, SIZE, 3), np.float32)
    px = uv * SIZE
    for t in range(len(tri)):
        a, b, c = px[t]
        x0, y0 = np.maximum(0, np.floor(np.minimum(np.minimum(a, b), c) - 1.5)).astype(int)
        x1, y1 = np.minimum([SIZE - 1, H - 1], np.ceil(np.maximum(np.maximum(a, b), c) + 1.5)).astype(int)
        if x1 < x0 or y1 < y0:
            continue
        gx, gy = np.meshgrid(np.arange(x0, x1 + 1) + .5, np.arange(y0, y1 + 1) + .5)
        det = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(det) < 1e-9:
            continue
        v = ((gx - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (gy - a[1])) / det
        w = ((b[0] - a[0]) * (gy - a[1]) - (gx - a[0]) * (b[1] - a[1])) / det
        u = 1 - v - w
        edge = np.minimum(np.minimum(u, v), w)
        old = who[y0:y1 + 1, x0:x1 + 1]
        # Paint a little past the edge, but never over a neighbour.
        size = 1.6 / max(1e-3, math.sqrt(abs(det)))
        hit = (edge >= -1e-4) | ((edge > -size) & (old < 0))
        old[hit] = t
        bary[y0:y1 + 1, x0:x1 + 1][hit] = np.stack([u, v, w], -1)[hit]
    return who, bary


def bake(co, nor, tri, uv):
    who, bary = raster(co, nor, tri, uv)
    ys, xs = np.nonzero(who >= 0)
    t, b = who[ys, xs], bary[ys, xs]
    p = (co[tri[t]] * b[..., None]).sum(1).astype(np.float32)
    n = (nor[tri[t]] * b[..., None]).sum(1)
    n /= np.linalg.norm(n, axis=1, keepdims=True)
    print('DOG pixels', len(p))

    def work(i):
        q, low = p[i], n[i]
        for _ in range(2):
            q = q - slope(body, q) * np.clip(body(q), -.006, .006)[:, None]
        # Coarser than the mesh details, or the fur would flicker.
        true = slope(body, q, .0018)
        flip = (true * low).sum(1) < 0
        true[flip] = low[flip]
        cols = [paint(q, true, c) for c in COATS]
        h0, e = cols[0][2], .0011
        gh = np.stack([paint(q + V(*o), true, 'coat1')[2] - h0 for o in ((e, 0, 0), (0, e, 0), (0, 0, e))], 1) / e
        gh -= true * (gh * true).sum(1, keepdims=True)
        full = true - gh * .55
        full /= np.linalg.norm(full, axis=1, keepdims=True)
        shade = np.ones(len(q), np.float32)
        for d, k in ((.012, 14), (.035, 6), (.08, 2.2)):
            shade -= np.clip(d - body(q + true * d), 0, d) * k
        return [c[0] for c in cols], cols[0][1], full, np.clip(shade, .22, 1)

    with ThreadPoolExecutor(6) as pool:
        parts = list(pool.map(work, [slice(i, i + 40000) for i in range(0, len(p), 40000)]))
    colors = [np.concatenate([a[0][k] for a in parts]) for k in range(len(COATS))]
    rough, full, shade = (np.concatenate([a[k] for a in parts]) for k in (1, 2, 3))
    # Tilt against each triangle's own axes, the way three.js reads a normal map (v runs down the picture here).
    P, U = co[tri], uv[..., :]
    e1, e2 = P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]
    d1, d2 = U[:, 1] - U[:, 0], U[:, 2] - U[:, 0]
    det = d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1]
    det = np.where(np.abs(det) < 1e-12, 1e-12, det)[:, None]
    T = (e1 * d2[:, 1:2] - e2 * d1[:, 1:2]) / det
    B = -(e2 * d1[:, 0:1] - e1 * d2[:, 0:1]) / det
    T, B = T[t], B[t]
    T = T - n * (T * n).sum(1, keepdims=True); T /= np.maximum(1e-9, np.linalg.norm(T, axis=1, keepdims=True))
    B = B - n * (B * n).sum(1, keepdims=True); B /= np.maximum(1e-9, np.linalg.norm(B, axis=1, keepdims=True))
    tx, ty, tz = (full * T).sum(1), (full * B).sum(1), np.maximum(.25, (full * n).sum(1))
    k = np.sqrt(tx * tx + ty * ty + tz * tz)
    sheets = [np.zeros((SIZE, SIZE, 4), np.float32) for _ in COATS]
    for s, c in zip(sheets, colors):
        s[..., :3] = c.mean(0)
        s[..., 3] = 1
        s[ys, xs, :3] = c * shade[:, None]
    relief = np.zeros((SIZE, SIZE, 3), np.float32)
    relief[:] = (.5, .5, .8)
    relief[ys, xs] = np.stack([tx / k * .5 + .5, ty / k * .5 + .5, rough], 1)
    return sheets, relief


# ---------------------------------------------------------------- hair, teeth and claws
TUFTS = 8


def draw_hair(sheets, relief):
    """A row of tufts along the bottom of the picture. Roots at the lower edge."""
    y0, h, w = int(SIZE * BODY) + 6, SIZE - int(SIZE * BODY) - 6, 96
    for t in range(TUFTS):
        a, lum = np.zeros((h, w), np.float32), np.full((h, w), .55, np.float32)
        yy = np.arange(h)[::-1] / h  # 0 at the root
        xx = np.arange(w)
        for _ in range(46):
            x, bend, long, thick = rng.uniform(.14, .86) * w, rng.uniform(-.2, .2) * w, rng.uniform(.5, 1), rng.uniform(1.1, 2.1)
            tone = rng.uniform(.45, 1.15)
            mid = x + (x - w / 2) * yy * .25 + bend * yy ** 2
            half = thick * np.clip(1 - yy / long, 0, 1) ** .6
            cover = np.clip(half[:, None] - np.abs(xx[None] - mid[:, None]) + .5, 0, 1)
            lum = np.where(cover > .3, tone * (.5 + .6 * yy[:, None]), lum)
            a = np.maximum(a, cover)
        at = np.s_[y0:y0 + h, t * w:t * w + w]
        for s in sheets:
            s[at][..., :3] = lum[..., None]
            s[at][..., 3] = a
        relief[at] = (.5, .5, .72)
    # Teeth, then claws.
    for i, c in enumerate((V(.42, .33, .17), V(.03, .026, .022))):
        x = TUFTS * w + 40 + i * 100
        for s in sheets:
            s[y0:, x - 30:x + 60, :3] = c
            s[y0:, x - 30:x + 60, 3] = 1
            if i == 0:
                s[y0 + h // 2:, x - 30:x + 60, :3] = V(.17, .06, .03)
        relief[y0:, x - 30:x + 60] = (.5, .5, .3)


def tooth(at, tip, r, patch):
    """A five sided spike."""
    a, b = V(*at), V(*tip)
    d = (b - a) / np.linalg.norm(b - a)
    s = np.cross(d, V(1, .1, .2)); s /= np.linalg.norm(s); u = np.cross(d, s)
    ring = [a + (s * math.cos(k * 2 * math.pi / 5) + u * math.sin(k * 2 * math.pi / 5)) * r for k in range(5)]
    x = (TUFTS * 96 + 55 + patch * 100) / SIZE
    pts, nor, uv = ring + [b], [(q - a) / r for q in ring] + [d], [(x, 1 - .02)] * 5 + [(x, BODY + .025)]
    return pts, nor, uv, [(k, (k + 1) % 5, 5) for k in range(5)]


def hard_parts():
    """What is not part of the body's field: a bone (or one for each corner), a mesh, and sometimes a tone for each corner."""
    out = []
    for m in (-1, 1):
        out.append(('head', tooth((m * .0165, .800, .628), (m * .0185, .767, .634), .0052, 0)))
        out.append(('jaw', tooth((m * .0135, .744, .605), (m * .017, .777, .617), .0047, 0)))
        for i in range(6):
            z = .605 - i * .019
            out.append(('head', tooth((m * (.0175 + i * .0022), .796, z), (m * (.0185 + i * .0022), .781 - (i == 3) * .006, z), .006, 0)))
            out.append(('jaw', tooth((m * (.0145 + i * .0026), .747 + i * .0062, z - .012), (m * (.016 + i * .0026), .763 + i * .006, z - .011), .0052, 0)))
        for i in range(3):
            out.append(('head', tooth((m * (.0035 + i * .0045), .802, .645 - i * .003), (m * (.0035 + i * .0045), .788, .648 - i * .003), .0025, 0)))
            out.append(('jaw', tooth((m * (.003 + i * .004), .741, .615 - i * .002), (m * (.003 + i * .004), .753, .619 - i * .002), .0022, 0)))
        S = 'L' if m > 0 else 'R'
        for x, z, bone in ((.09, .19, 'fingers' + S), (.092, -.38, 'toes' + S)):
            for tx, tz in ((-.026, .036), (-.0095, .052), (.0095, .052), (.026, .036)):
                out.append((bone, tooth((m * (x + tx * 1.08), .022, z + tz + .008), (m * (x + tx * 1.12), .004, z + tz + .027), .0052, 1)))
    return out


def hairy(mid):
    """How thick the hair stands at each spot."""
    m = np.abs(mid[:, 0])
    want = np.full(len(mid), .16)
    want += 2.6 * step(.6, .66, mid[:, 1]) * step(.05, .02, m) * step(.42, .36, mid[:, 2])                 # crest of the back
    want += 1.7 * step(.12, .22, mid[:, 2]) * step(.44, .36, mid[:, 2]) * step(.5, .6, mid[:, 1])          # ruff
    want += .8 * step(-.26, -.34, mid[:, 2]) * step(.36, .42, mid[:, 1])                                   # haunches
    want += 3.2 * step(-.44, -.47, mid[:, 2]) * step(.27, .3, mid[:, 1]) * (m < .04)                       # tail
    want += 1. * step(.45, .4, mid[:, 1]) * step(.38, .41, mid[:, 1]) * (m < .06)                          # belly
    return want * ((mid[:, 1] > .3) & ~((mid[:, 2] > .43) & (mid[:, 1] > .7)) & (flank(mid) > .5) & (bald(mid) < .4))


def tufts(co, nor, tri):
    """Cards of hair standing off the back, neck, haunches and tail, lit as if they were the skin below."""
    P = co[tri]
    area = np.linalg.norm(np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]), axis=1)
    mid = P.mean(1)
    want = hairy(mid)
    pick = rng.choice(len(tri), 620, p=area * want / (area * want).sum())
    out = []
    for t in pick:
        w = rng.dirichlet((1, 1, 1))
        a, n = (P[t] * w[:, None]).sum(0), (nor[tri[t]] * w[:, None]).sum(0)
        n /= np.linalg.norm(n)
        tail = a[2] < -.44 and abs(a[0]) < .04
        flow = V(0, -.75, -.65) if tail else V(0, -.12, -1) if a[1] > .6 else V(0, -.7, -.7)
        flow = flow + V(*rng.normal(0, .22, 3))
        flow -= n * (flow @ n); flow /= max(1e-6, np.linalg.norm(flow))
        side = np.cross(flow, n)
        lift = rng.uniform(.3, .62)
        d = flow * math.cos(lift) + n * math.sin(lift)
        ruff = .12 < a[2] < .44 and a[1] > .55
        long, wide = rng.uniform(.04, .062) * (1.35 if ruff or tail else 1), rng.uniform(.03, .045)
        k = rng.integers(TUFTS)
        # Some lie flat and some stand on edge, so they show from every side.
        s = side if rng.random() < .55 else (side * .4 + n * .9)
        root, end = a - n * .004, a + d * long
        end = end - V(0, .008, 0)
        pts = [root - s * wide / 2, root + s * wide / 2, end + s * wide * .55, end - s * wide * .55]
        u0, u1 = (k * 96 + 2) / SIZE, (k * 96 + 94) / SIZE
        v0, v1 = 1 - .5 / SIZE, (int(SIZE * BODY) + 7) / SIZE
        out.append((a, n, pts, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]))
    return out


def hold(d, co, names):
    """Settles which side of the bite a corner is on."""
    head = (co[:, 2] > .478) & (co[:, 1] > .7)
    upper = co[:, 1] > np.where(co[:, 2] > .478, .7845 - (co[:, 2] - .47) * .16, 0)
    d[head & upper, names.index('jaw')] += .2
    d[head & ~upper, names.index('head')] += .2
    d[~head, names.index('jaw')] += .05


def weights(co, bones):
    """How much each bone moves each corner: whichever are nearest, counting how thick the limb is."""
    d = np.stack([cone(co, a, b, r, r) for _, a, b, r in bones.values()], 1)
    names = list(bones)
    for i, n in enumerate(names):
        if n[-1] in 'LR':
            d[(co[:, 0] < 0) == (n[-1] == 'L'), i] += .2
    hold(d, co, names)
    w = np.exp(-(d - d.min(1, keepdims=True)) / BLEND)
    keep = np.sort(w, 1)[:, -4][:, None]
    w = np.where(w >= np.maximum(keep, .02), w, 0)
    return w / w.sum(1, keepdims=True)


def save(path, px, quality, light=False):
    h, w, d = px.shape
    img = bpy.data.images.new('out', w, h, alpha=d == 4)
    img.colorspace_settings.name = 'Non-Color'
    img.alpha_mode = 'CHANNEL_PACKED'
    full = np.ones((h, w, 4), np.float32)
    full[..., :d] = np.clip(px, 0, 1)
    if light:
        full[..., :3] = np.where(full[..., :3] < .0031308, full[..., :3] * 12.92, 1.055 * full[..., :3] ** (1 / 2.4) - .055)
    img.pixels.foreach_set(full[::-1].ravel())
    img.filepath_raw, img.file_format = path, 'WEBP'
    img.save(quality=quality)
    bpy.data.images.remove(img)
    return os.path.getsize(path)


def main(name='dog', **own):
    """`own` takes the place of what is up here under the same names, for another animal."""
    globals().update(own)
    if os.environ.get('QUICK'):  # a rough look at it, in a quarter of the time
        globals().update(BOX=(BOX[0] * 1.5, *BOX[1:]), SIZE=512, TUFTS=3)
    out = os.path.join(MODELS, name)
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    co, nor, tri, uv = surface()
    sheets, relief = bake(co, nor, tri, uv)
    draw_hair(sheets, relief)
    names = list(BONES)
    w = weights(co, BONES)
    # Corners split where the picture has a seam.
    flat = np.concatenate([tri.reshape(-1, 1).astype(np.float64), np.round(uv.reshape(-1, 2), 6)], 1)
    uniq, index = np.unique(flat, axis=0, return_inverse=True)
    v = uniq[:, 0].astype(int)
    pos, normal, spot, share, faces = [co[v]], [nor[v]], [uniq[:, 1:]], [w[v]], [index.reshape(-1, 3)]
    colors = [[np.ones((len(v), 3))] for _ in COATS]
    base = len(v)

    def add(p, n, u, s, f, c):
        nonlocal base
        pos.append(np.array(p)); normal.append(np.array(n)); spot.append(np.array(u)); share.append(np.array(s)); faces.append(np.array(f) + base)
        for k in range(len(COATS)):
            colors[k].append(np.array(c[k]))
        base += len(p)

    for bone, (p, n, u, f), *tone in hard_parts():
        add(p, n, u, bone if isinstance(bone, np.ndarray) else np.eye(len(names))[[names.index(b) for b in ([bone] * len(p) if isinstance(bone, str) else bone)]], f, [tone[0] if tone else np.ones((len(p), 3))] * len(COATS))
    hair = tufts(co, nor, tri)
    if not hair:
        # A card nobody sees, so that the lines below have something to work on.
        hair = [(co[0], nor[0], [co[0]] * 4, [(0, 1)] * 4)]
    roots, up = np.array([h[0] for h in hair], np.float32), np.array([h[1] for h in hair], np.float32)
    ws, tones = weights(roots, BONES), [np.clip(paint(roots, up, c, False)[0] * 1.55, 0, 1) for c in COATS]
    for i, (_, n, p, u) in enumerate(hair):
        add(p, [n] * 4, u, [ws[i]] * 4, [(0, 1, 2), (0, 2, 3)], [np.tile(t[i], (4, 1)) for t in tones])
    pos, normal, spot, share, faces = (np.concatenate(x) for x in (pos, normal, spot, share, faces))
    top = np.argsort(-share, 1)[:, :4]
    part = np.take_along_axis(share, top, 1)
    part = np.round(part / part.sum(1, keepdims=True) * 255).astype(int)
    part[:, 0] += 255 - part.sum(1)
    pack = lambda a, t: base64.b64encode(np.ascontiguousarray(a).astype(t).tobytes()).decode()
    normal = normal / np.linalg.norm(normal, axis=1, keepdims=True)
    data = {
        'bones': {n: {'parent': p, 'at': [round(x, 4) for x in a], 'tip': [round(x, 4) for x in b]} for n, (p, a, b, _) in BONES.items()},
        'count': len(pos), 'position': pack(pos, '<f4'), 'normal': pack(np.round(normal * 32767), '<i2'), 'uv': pack(np.round(spot * 65535), '<u2'),
        # Square roots, or a byte is too coarse for dark fur.
        **{c: pack(np.round(np.sqrt(np.concatenate(colors[k])) * 255), 'u1') for k, c in enumerate(COATS)},
        'joints': pack(top, 'u1'), 'weights': pack(part, 'u1'), 'index': pack(faces, '<u2'),
    }
    os.makedirs(out, exist_ok=True)
    with open(os.path.join(out, f'{name}.json'), 'w') as f:
        json.dump(data, f)
    sizes = [save(os.path.join(out, f'{c}.webp'), s, 88, True) for c, s in zip(COATS, sheets)] + [save(os.path.join(out, 'relief.webp'), relief, 88)]
    print('DOG done', len(pos), 'corners', len(faces), 'triangles, bytes', os.path.getsize(os.path.join(out, f'{name}.json')), sizes)


if __name__ == '__main__':
    main()
