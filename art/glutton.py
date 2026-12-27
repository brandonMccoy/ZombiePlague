"""Sculpts the glutton of the sewers out of code: a mountain of a man who sat down in the filth and never got up, and what grew in his belly.

    PART=whole|burst|tentacle blender --background --python art/glutton.py

`whole` is he as he is found, `burst` the same man with his belly torn open from inside, and `tentacle` one of the things that live in it, lying
along +z. The steps are those of dog.py. Writes src/assets/models/glutton_whole/, glutton_burst/ and tentacle/.
"""
import math, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import dog as D
from dog import V, cloud, cone, cut, egg, join, noise, step, tooth

PART = os.environ.get('PART', 'whole')
OPEN = PART == 'burst'
rng = np.random.default_rng(23)
mix = lambda a, b, k: a * (1 - k[:, None]) + b * k[:, None]

# ---------------------------------------------------------------- the man
HOLE = V(0, .80, .74)
BONES = {
    'hips': (None, (0, .40, -.10), (0, .60, .0), .60),
    'chest': ('hips', (0, 1.02, -.12), (0, 1.40, -.08), .42),
    'neck': ('chest', (0, 1.50, .0), (0, 1.62, .05), .22),
    'head': ('neck', (0, 1.68, .06), (0, 1.88, .10), .16),
    'jaw': ('head', (0, 1.715, .10), (0, 1.655, .25), .06),
}
for s, m in (('L', 1), ('R', -1)):
    BONES |= {
        'arm' + s: ('chest', (m * .58, 1.42, -.10), (m * .86, .92, -.06), .17),
        'fore' + s: ('arm' + s, (m * .88, .86, -.05), (m * .95, .26, .10), .12),
        'hand' + s: ('fore' + s, (m * .955, .18, .12), (m * .97, .05, .30), .07),
        'leg' + s: ('hips', (m * .62, .26, .60), (m * .86, .17, 1.30), .16),
        'foot' + s: ('leg' + s, (m * .875, .16, 1.36), (m * .90, .27, 1.44), .08),
    }
MOUTH = V(0, 1.690, .268)
EYE = V(.066, 1.822, .232)


def rolls(p):
    """Great folds of fat, one hanging over the next: how deep in the crease between two of them a spot is."""
    m = np.abs(p[:, 0])
    wob = (cloud(p * 1.9 + 3) - .5) * .10
    out = np.zeros(len(p), np.float32)
    # Height of each crease in the middle, how much it climbs to the sides, and how deep it is.
    for y, climb, deep in ((1.085, .16, 1.), (.50, .20, .9), (1.34, -.10, .35), (.80, .10, .28 if not OPEN else .15), (1.565, .05, .8)):
        at = y + climb * m * m * 2.2 + wob
        out = np.maximum(out, deep * np.exp(-((p[:, 1] - at) / .034) ** 2))
    return out


def tear(p):
    """Below zero where the belly has burst."""
    q = p - HOLE
    a = np.arctan2(q[:, 1], q[:, 0])
    r = np.hypot(q[:, 0] / .92, q[:, 1])
    jag = (cloud(p * 5 + 17) - .5) * .13 + (np.abs(np.sin(a * 4.5 + 1.1)) - .5) * .085 + (noise(p * 31) - .5) * .022
    return np.maximum(r - .36 - jag, -(q[:, 2] + .72))


def hollow(p):
    """The cave behind it."""
    d = egg(p, (0, .77, .30), (.50, .42, .54))
    return d + (cloud(p * 7 + 40) - .5) * .10


FLAPS = []
for i, (a, long, wide) in enumerate(((18, .25, .15), (62, .20, .12), (104, .24, .14), (150, .28, .16), (196, .22, .13), (238, .33, .17), (278, .40, .20), (322, .30, .16))):
    FLAPS.append((math.radians(a), long, wide, .5 + .35 * math.sin(i * 2.4)))


def flaps(p):
    """Belly skin turned inside out in rags all round the hole, the lower ones hanging."""
    d = np.full(len(p), 9., np.float32)
    for a, long, wide, curl in FLAPS:
        u, t = V(math.cos(a), math.sin(a), 0), V(-math.sin(a), math.cos(a), 0)
        rim = HOLE + u * V(.35, .37, 0) + V(0, 0, -.045 - .10 * abs(math.cos(a)) - .06 * max(0, math.sin(a)))
        q = p - rim
        s, x, z = q @ u, q @ t, q[:, 2]
        k = np.clip(s / long, 0, 1)
        rise = .11 * np.sin(k * 2.3) * (.6 + curl) - .05 * k + np.sin(x * 22 + a) * .010
        w = wide * (1 - k ** 1.6 * .82) + (noise(p * 24 + a) - .5) * .05
        thick = .024 * (1 - k * .55)
        d = np.minimum(d, np.maximum.reduce([np.abs(z - rise) - thick, np.abs(x) - w, s - long, -s - .07]) * .8)
    return d


GUTS = [
    [(.10, .55, .55), (.16, .50, .78), (.08, .42, .93), (-.04, .44, .95), (-.12, .50, .84), (-.03, .53, .74), (.09, .47, .84), (.18, .40, .93), (.11, .33, .99), (-.01, .35, 1.0)],
    [(-.20, .55, .58), (-.26, .48, .80), (-.22, .38, .92), (-.11, .37, .98), (-.15, .29, 1.02), (-.27, .28, .99), (-.31, .20, 1.03), (-.20, .16, 1.08), (-.08, .20, 1.07), (.03, .24, 1.05)],
    [(.24, .55, .60), (.31, .47, .80), (.27, .36, .93), (.19, .28, 1.01), (.09, .21, 1.07), (.15, .11, 1.12), (.25, .055, 1.16)],
]


def guts(p):
    d = np.full(len(p), 9., np.float32)
    near = (p[:, 2] > .4) & (p[:, 1] < .75) & (np.abs(p[:, 0]) < .5)
    if not near.any():
        return d
    q = p[near]
    e = np.full(len(q), 9., np.float32)
    for line in GUTS:
        for a, b in zip(line, line[1:]):
            e = join(e, cone(q, a, b, .034, .034), .012)
    pinch = np.sin((q[:, 0] + q[:, 1] * 1.3 + q[:, 2]) * 62 + (noise(q * 9) - .5) * 5) * .006
    d[near] = e - pinch
    return d


def limbs(m):
    arm = egg(m, (.565, 1.385, -.08), (.225, .225, .225))
    arm = join(arm, cone(m, (.62, 1.36, -.09), (.87, .88, -.06), .185, .150), .08)
    arm = join(arm, egg(m, (.78, 1.02, -.12), (.15, .20, .15)), .08)              # what hangs from the upper arm
    arm = join(arm, cone(m, (.88, .86, -.05), (.945, .30, .09), .140, .082), .05)
    hand = egg(m, (.965, .085, .195), (.090, .062, .120), -8)
    for i, (x, z, long) in enumerate(((.905, .27, .11), (.948, .30, .13), (.992, .29, .125), (1.032, .255, .10))):
        hand = join(hand, cone(m, (x, .055, z), (x + (i - 1.3) * .014, .030, z + long), .031, .022), .018)
    hand = join(hand, cone(m, (.885, .075, .18), (.835, .036, .255), .034, .026), .025)
    arm = join(arm, join(hand, cone(m, (.945, .30, .09), (.96, .12, .15), .080, .070), .04), .04)
    leg = cone(m, (.34, .30, .0), (.68, .265, .70), .315, .225)
    leg = join(leg, cone(m, (.68, .265, .70), (.85, .165, 1.30), .205, .115), .08)
    leg = join(leg, egg(m, (.76, .19, .98), (.165, .145, .22)), .08)              # calf spread on the floor
    # Bare feet, soles toward whoever comes.
    foot = join(egg(m, (.875, .115, 1.385), (.078, .092, .085)), cone(m, (.878, .13, 1.40), (.905, .285, 1.425), .070, .072), .05)
    for i, (x, y, r) in enumerate(((.850, .378, .034), (.893, .385, .026), (.926, .372, .024), (.955, .350, .022), (.978, .322, .021))):
        foot = join(foot, cone(m, (x + (.915 - x) * .35, .315, 1.425), (x, y, 1.418), r * .95, r), .014)
    return arm, join(leg, foot, .05)


def face(p, m):
    """Bald and glum, and nobody in particular."""
    h = egg(m, (0, 1.850, .065), (.150, .158, .178))
    h = join(h, egg(m, (0, 1.745, .110), (.158, .120, .145)), .06)
    h = join(h, egg(m, (.105, 1.720, .150), (.082, .090, .092)), .04)                # jowls
    h = join(h, egg(m, (0, 1.625, .130), (.185, .080, .130)), .04)                   # chins
    h = join(h, cone(m, (.022, 1.868, .228), (.095, 1.852, .200), .022, .018), .025)
    h = join(h, cone(m, (0, 1.835, .235), (0, 1.775, .285), .018, .026), .02)
    h = join(h, egg(m, (.026, 1.768, .268), (.020, .016, .022)), .012)
    h = join(h, egg(m, (.068, 1.792, .225), (.036, .017, .020)), .015)               # bags under his eyes
    h = join(h, egg(m, (.160, 1.80, .045), (.018, .048, .030)), .012)
    h = join(h, cone(m, (0, 1.703, .262), (.048, 1.688, .240), .015, .010), .010)    # lips, drawn down
    h = join(h, cone(m, (0, 1.677, .258), (.044, 1.668, .238), .017, .010), .010)
    line = np.maximum(np.abs(p[:, 1] - 1.692 + m[:, 0] * m[:, 0] * 7) - .0045, np.maximum(m[:, 0] - .054, .247 - m[:, 0] * .55 - p[:, 2]))
    h = cut(h, line, .005)
    h = cut(h, (np.linalg.norm((m - EYE) / V(.026, .0125, .03), axis=1) - 1) * .012, .006)
    h = np.minimum(h, np.linalg.norm(m - EYE + V(0, 0, .020), axis=1) - .020)
    return h


def trunk(p, m):
    d = egg(m, (0, .42, -.12), (.72, .46, .62))
    d = join(d, egg(m, (0, .80, .13), (.765, .56, .665)), .10)
    d = join(d, egg(m, (0, .42, .34), (.66, .34, .56)), .10)
    d = join(d, egg(m, (0, 1.26, -.05), (.60, .38, .42)), .10)
    d = join(d, egg(m, (.275, 1.19, .235), (.275, .185, .215), 12), .06)              # chest
    d = join(d, egg(m, (.62, .72, -.02), (.20, .24, .42)), .08)                       # over the hips
    d = join(d, cone(m, (0, 1.50, -.10), (0, 1.62, .04), .30, .235), .10)
    return d


def body(p, fine=True):
    m = np.stack([np.abs(p[:, 0]), p[:, 1], p[:, 2]], 1)
    d = trunk(p, m)
    arm, leg = limbs(m)
    d = join(d, leg, .07)
    d = d + rolls(p) * .062 * step(.62, .40, m[:, 0] - (p[:, 1] < .7) * .35)
    d = join(d, arm, .045 + .06 * step(1.15, 1.40, p[:, 1]))
    d = join(d, face(p, m), .035)
    if fine:
        near = step(.06, .02, np.abs(d))
        q = p * 1.0
        d = d - ((cloud(q * 4.5 + 8) - .5) * .034 + (cloud(q * 13) - .5) * .011) * near * step(1.75, 1.62, p[:, 1])
        d = d - (cloud(q * 24) - .5) * .004 * near
        # Dimpled fat on his thighs, belly and flanks.
        cell = np.abs(cloud(q * 8.5 + 70) - .5)
        d = d + step(.05, .0, cell) * .008 * near * step(1.4, 1.2, p[:, 1])
        if not OPEN:
            # Whatever is in there leans against the skin.
            coil = np.abs(np.sin((p[:, 1] + .55 * np.sin(p[:, 0] * 5.2) * .3) * 15 + (cloud(q * 2.4) - .5) * 5))
            d = d - coil * .020 * step(.50, .18, np.linalg.norm((p - HOLE - V(0, -.03, 0)) * V(.9, 1, .6), axis=1)) * near
    if OPEN:
        cave = tear(p)
        # Everything in front of the cave goes, and the cave itself.
        d = cut(d, np.minimum(np.maximum(cave, .15 - p[:, 2]), hollow(p)), .015)
        d = np.minimum(d, flaps(p))
        d = np.minimum(d, guts(p))
    return np.maximum(d, .012 - p[:, 1])


def cloth(p, m):
    """What is left of his drawers."""
    return step(.05, .02, (np.maximum.reduce([p[:, 1] - .40 - .04 * np.sin(p[:, 0] * 14), p[:, 2] - .50 - (cloud(p * 7) - .5) * .22])) * 1.0) * step(.62, .55, m[:, 0] + (cloud(p * 9 + 4) - .5) * .12)


def paint(p, n, coat, detail=True):
    m = np.stack([np.abs(p[:, 0]), p[:, 1], p[:, 2]], 1)
    big, mid, small, tiny = cloud(p * 1.7 + 3), cloud(p * 5.5 + 11), cloud(p * 14), cloud(p * 48 + 2)
    c = V(.335, .365, .385) * (.58 + .50 * mid)[:, None] * (.80 + .40 * tiny)[:, None]
    # Blood sank to whatever lies lowest, and rot marbles the rest.
    c = mix(c, V(.155, .115, .165) + 0 * c, step(.55, .10, p[:, 1] + (big - .5) * .55) * .62)
    c = mix(c, V(.215, .235, .165) + 0 * c, step(.52, .68, big * .6 + mid * .4) * .55)
    c = mix(c, V(.245, .150, .165) + 0 * c, step(.55, .68, cloud(p * 7 + 60)) * .45)
    vein = np.maximum(1 - step(0, .020, np.abs(cloud(p * 3.6 + 21) - .5)), (1 - step(0, .016, np.abs(cloud(p * 8 + 71) - .5))) * .6)
    c = c * (1 - vein[:, None] * V(.55, .42, .25))
    # Skin that split as it stretched.
    mark = step(.10, .02, np.abs(np.sin(p[:, 0] * 46 + (cloud(p * V(5, 2, 5)) - .5) * 14))) * step(.45, .60, cloud(p * V(9, 3, 9) + 33)) * step(1.05, .95, p[:, 1]) * step(.45, .55, p[:, 1])
    c = mix(c, V(.26, .13, .16) + 0 * c, mark * .6)
    fold = np.clip(rolls(p) * step(.70, .45, m[:, 0]) * (1.0 + .5 * mid), 0, 1)
    sore = step(.35, .75, fold + (small - .5) * .5)
    c = mix(c, V(.110, .024, .020) * (.5 + small)[:, None], sore * .8)
    # Filth: up to the waist in it for weeks, and it ran down him.
    dirt = np.clip(step(.30, .02, p[:, 1] + (mid - .5) * .30) * .92 + step(.50, .66, big * .4 + small * .6) * .52, 0, .94)
    sole = step(.12, .30, n[:, 2]) * step(1.36, 1.40, p[:, 2])
    dirt = np.maximum(dirt, sole * (.55 + .5 * small))
    dirt = np.maximum(dirt, step(.70, .85, m[:, 0]) * step(.34, .16, p[:, 1]) * .8)
    c = mix(c, V(.036, .031, .018) * (.4 + 1.0 * small)[:, None], np.clip(dirt, 0, .95))
    run = step(.55, .64, noise(np.stack([p[:, 0] * 20, p[:, 1] * 1.5, p[:, 2] * 20], 1)))
    c = c * (1 - run[:, None] * V(.42, .46, .58) * .8)
    c = mix(c, V(.085, .075, .050) * (.4 + .9 * small)[:, None], cloth(p, m) * .9)
    rough = .50 - .18 * step(.45, .7, mid) + dirt * .1 - run * .12
    # His face: hollow eyes, one of them gone white, and black lips.
    e = np.linalg.norm((m - EYE) / V(.040, .026, .05), axis=1)
    c = mix(c, V(.075, .040, .050) + 0 * c, step(1.5, .7, e) * .85)
    ball = step(.002, .0, np.linalg.norm(m - EYE + V(0, 0, .020), axis=1) - .0205)
    c = mix(c, np.where((p[:, 0] > 0)[:, None], V(.42, .42, .36), V(.16, .13, .09)), ball)
    rough = rough * (1 - ball) + .1 * ball
    lip = step(.034, .012, np.linalg.norm((p - MOUTH) * V(.45, 1.1, .6), axis=1))
    c = mix(c, V(.080, .034, .040) * (.6 + small)[:, None], lip * .85)
    # It came up out of him, and dried on his chins and chest.
    v = (p - MOUTH) * np.where((p[:, 1] < MOUTH[1])[:, None], V(1.1, .30, .5), V(1.6, 2.6, .8))
    fed = step(.17, .03, np.linalg.norm(v, axis=1) + (small - .5) * .10 + (noise(np.stack([p[:, 0] * 30, p[:, 1] * 3, p[:, 2] * 9], 1)) - .5) * .13) * step(.12, .2, p[:, 2])
    bile = V(.060, .040, .012) * (.4 + small)[:, None]
    c = mix(c, bile, fed * .85)
    rough = rough - fed * .2
    if not OPEN:
        # A great bruise over what moves in there.
        b = step(.55, .10, np.linalg.norm((p - HOLE) * V(.85, .9, .4), axis=1) + (mid - .5) * .30)
        c = mix(c, V(.115, .040, .085) * (.5 + .9 * mid)[:, None], b * .72)
        c = c * (1 - (1 - step(0, .030, np.abs(cloud(p * 6 + 5) - .5)))[:, None] * b[:, None] * V(.6, .8, .5))
    else:
        t, f, g, h = tear(p), flaps(p), guts(p), hollow(p)
        meat = V(.120, .011, .009) * (.30 + 1.2 * cloud(p * V(24, 60, 24)))[:, None]
        fat = V(.200, .118, .042) * (.45 + .8 * small)[:, None]
        edge = step(.075, .0, t + (small - .5) * .05) * step(.1, .2, p[:, 2])
        c = mix(c, V(.075, .008, .006) * (.4 + small)[:, None], edge * .9)
        inner = (h < .02) | ((t < .004) & (p[:, 2] < .74))
        deep = step(.62, .10, p[:, 2])
        c = np.where(inner[:, None], np.where((step(.0, .06, np.abs(t)) < .55)[:, None], fat, meat) * (1 - deep * .85)[:, None], c)
        on = f < .006
        # Flaps show their inside: a skin of fat over torn meat.
        back = on & (n[:, 2] > .05)
        c = np.where(back[:, None], fat * step(.45, .66, cloud(p * 11 + 5))[:, None] + meat * (1 - step(.45, .66, cloud(p * 11 + 5)))[:, None], c)
        gut = g < .005
        c = np.where(gut[:, None], mix(V(.115, .026, .022) * (.35 + 1.1 * small)[:, None], V(.045, .004, .004) + 0 * c, step(.42, .60, cloud(p * 9 + 77))) * (1 - .55 * (1 - step(0, .03, np.abs(cloud(p * 15) - .5))))[:, None], c)
        wet = (inner | back | gut).astype(np.float32)
        rough = rough * (1 - wet) + .20 * wet
        # Blood down his lap and between his legs.
        lap = step(.52, .20, np.linalg.norm((p - V(0, .42, .84)) * V(1.15, .75, .55), axis=1) + (small - .5) * .22 + (noise(np.stack([p[:, 0] * 22, p[:, 1] * 2, p[:, 2] * 4], 1)) - .5) * .22) * (1 - wet)
        c = mix(c, V(.048, .0040, .0030) * (.35 + 1.1 * small)[:, None], lap * .92)
        rough = rough - lap * .25
    return np.clip(c, 0, 1), np.clip(rough, .08, 1), (tiny - .5) * .004


def hold(d, co, names):
    q = co - MOUTH
    face_ = (co[:, 2] > .13) & (co[:, 1] > 1.55)
    low = face_ & (q[:, 1] < .002 - np.abs(q[:, 0]) ** 2 * 7)
    d[low, names.index('jaw')] -= .06
    d[~low, names.index('jaw')] += .3
    m = np.abs(co[:, 0])
    for i, n in enumerate(names):
        if n[:-1] in ('fore', 'hand'):
            d[m < .74, i] += .3
        if n[:-1] in ('leg', 'foot'):
            d[co[:, 1] > .5, i] += .4
    if OPEN:
        loose = (flaps(co) < .01) | (guts(co) < .01) | (hollow(co) < .03)
        for i, n in enumerate(names):
            if n != 'hips':
                d[loose, i] += 1


def hard_parts():
    out = []
    if OPEN:
        # Broken ribs in the upper edge of the hole.
        for x, a in ((-.24, -.5), (-.13, -.2), (.03, .1), (.16, .35), (.27, .6)):
            at = HOLE + V(x, .30 - abs(x) * .35, -.16)
            g = tooth(at, at + V(math.sin(a) * .07, -.17 * rng.uniform(.6, 1.1), .10), .022, 0)
            out.append(('hips', g, np.tile(np.array((.62, .52, .40)), (len(g[0]), 1))))
    return out


# ---------------------------------------------------------------- the things in his belly
LONG, LINKS = 3.0, 16
ARM = {f't{i}': (f't{i - 1}' if i else None, (0, 0, i * LONG / LINKS), (0, 0, (i + 1) * LONG / LINKS), .05) for i in range(LINKS)}


def girth(z):
    k = np.clip(z / LONG, 0, 1)
    return .098 * (1 - k) ** .75 + .017 + .030 * np.exp(-((k - .915) / .045) ** 2)


def suckers(p):
    """Two rows along the underside: distance to the rim of the nearest, and how far in its bowl."""
    k = np.clip(p[:, 2] / LONG, 0, 1)
    r = girth(p[:, 2])
    gap = .092 - .045 * k
    row = np.floor(p[:, 2] / gap)
    z = (row + .5) * gap
    x = np.abs(p[:, 0]) - r * .50
    y = p[:, 1] + r * .84
    return np.sqrt(x * x + (y * .8) ** 2 + (p[:, 2] - z) ** 2), r * .36


def tentacle(p, fine=True):
    r = girth(p[:, 2])
    d = np.sqrt((p[:, 0] * 1.0) ** 2 + (p[:, 1] * 1.12) ** 2) - r
    d = np.maximum(d, np.maximum(-p[:, 2] - .02, p[:, 2] - LONG))
    c, big = suckers(p)
    on = step(LONG * .97, LONG * .93, p[:, 2])
    d = join(d, np.abs(c - big * .72) - big * .34 + (1 - on) * .1, .012)
    d = cut(d, c - big * .55 + (1 - on) * .1, .006)
    if fine:
        ring = np.abs(np.sin(p[:, 2] * 70 + (cloud(p * 8) - .5) * 7))
        d = d + step(.5, .0, ring) * .0045 * step(-.2, .5, p[:, 1] / r) - (cloud(p * 15) - .5) * .020 * (r / .1) - (cloud(p * 42) - .5) * .005
    return d * .9


def tentacle_paint(p, n, coat, detail=True):
    big, small, tiny = cloud(p * 5 + 3), cloud(p * 17), cloud(p * 60)
    r = girth(p[:, 2])
    c = V(.120, .030, .038) * (.35 + 1.0 * small)[:, None]
    c = mix(c, V(.040, .012, .030) + 0 * c, step(-.1, .9, p[:, 1] / r + (big - .5)) * .8)
    c = mix(c, V(.230, .120, .100) * (.5 + .7 * small)[:, None], step(.2, -.6, p[:, 1] / r) * .75)
    vein = 1 - step(0, .03, np.abs(cloud(p * 11 + 21) - .5))
    c = c * (1 - vein[:, None] * V(.3, .7, .5))
    s, w = suckers(p)
    rim, bowl = step(.45, .1, np.abs(s / w - .75)), step(.6, .4, s / w)
    c = mix(c, V(.300, .185, .150) * (.5 + .7 * small)[:, None], rim * .85)
    c = mix(c, V(.030, .004, .006) + 0 * c, bowl)
    slime = step(.5, .62, cloud(p * V(9, 9, 4) + 9))
    c = mix(c, V(.075, .070, .022) + 0 * c, slime * .30)
    return np.clip(c, 0, 1), np.clip(.24 + (tiny - .5) * .2 - slime * .10, .08, 1), (tiny - .5) * .003


def barbs():
    out = []
    # A claw of bone at the end, and hooks up both sides of the club.
    def bone(at, tip, r):
        g = tooth(at, tip, r, 0)
        i = min(LINKS - 1, int(at[2] / LONG * LINKS))
        out.append((f't{i}', g, np.tile(np.array((.80, .66, .46)) * rng.uniform(.7, 1.1), (len(g[0]), 1)).clip(0, 1)))
    bone((0, .004, LONG - .03), (0, -.045, LONG + .15), .017)
    for i in range(9):
        z = LONG * (.80 + i * .021); r = float(girth(np.array([z]))[0])
        for m in (-1, 1):
            bone((m * r * .85, -.2 * r, z), (m * (r + .040), -.25 * r - .012, z + .030), .009)
    return out


if __name__ == '__main__':
    if PART == 'tentacle':
        D.main('tentacle', BONES=ARM, body=tentacle, paint=tentacle_paint, hard_parts=barbs, tufts=lambda *_: [], hold=lambda *_: None, COATS={'coat1': None}, BLEND=.05,
               BOX=(.0058, V(-.17, -.17, -.05), V(.17, .17, LONG + .03)), TRIS=3400, SIZE=1024, delicate=lambda co: co[:, 2] > LONG * .8)
    else:
        D.main('glutton_' + PART, BONES=BONES, body=body, paint=paint, hard_parts=hard_parts, tufts=lambda *_: [], hold=hold, COATS={'coat1': None}, BLEND=.055,
               BOX=(.0105, V(-1.16, -.03, -.80), V(1.16, 2.06, 1.55)), TRIS=13000 if not OPEN else 16000, SIZE=1024,
               delicate=lambda co: (co[:, 1] > 1.58) & (co[:, 2] > .05) | (co[:, 1] < .14) & (np.abs(co[:, 0]) > .8) | (co[:, 2] > 1.38) | (OPEN & (tear(co) < .12) & (co[:, 2] > .2)))
