"""Sculpts the undead sewer rat out of code: as big as a dog, half bald, its back open to the spine and its belly full of sores.

    blender --background --python art/rat.py

The steps are those of dog.py, with a body, paint and bones of its own. Writes src/assets/models/rat/.
"""
import math, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import dog as D
from dog import V, cloud, cone, cut, egg, join, noise, step, tooth

rng = np.random.default_rng(31)
BONES = {
    'hips': (None, (0, .25, -.20), (0, .24, -.34), .105),
    'spine': ('hips', (0, .28, -.10), (0, .27, .03), .105),
    'chest': ('spine', (0, .24, .08), (0, .22, .22), .085),
    'neck': ('chest', (0, .23, .26), (0, .23, .34), .065),
    'head': ('neck', (0, .235, .37), (0, .19, .58), .045),
    'jaw': ('head', (0, .195, .42), (0, .163, .53), .016),
    'tail1': ('hips', (0, .195, -.40), (0, .11, -.53), .030),
    'tail2': ('tail1', (0, .11, -.53), (0, .055, -.69), .024),
    'tail3': ('tail2', (0, .055, -.69), (0, .032, -.87), .019),
    'tail4': ('tail3', (0, .032, -.87), (0, .026, -1.05), .014),
    'tail5': ('tail4', (0, .026, -1.05), (0, .022, -1.24), .008),
}
for s, m in (('L', 1), ('R', -1)):
    BONES |= {
        'arm' + s: ('chest', (m * .070, .205, .20), (m * .095, .125, .14), .035),
        'fore' + s: ('arm' + s, (m * .095, .125, .14), (m * .095, .055, .185), .022),
        'wrist' + s: ('fore' + s, (m * .095, .055, .185), (m * .097, .025, .215), .018),
        'fingers' + s: ('wrist' + s, (m * .097, .025, .215), (m * .100, .012, .265), .014),
        'thigh' + s: ('hips', (m * .080, .24, -.22), (m * .125, .135, -.10), .060),
        'shin' + s: ('thigh' + s, (m * .125, .135, -.10), (m * .125, .060, -.245), .032),
        'foot' + s: ('shin' + s, (m * .125, .060, -.245), (m * .130, .020, -.11), .019),
        'toes' + s: ('foot' + s, (m * .130, .020, -.11), (m * .135, .012, -.045), .015),
    }

BACK, SIDE, CHEEK = (.018, .375, -.085), (-.115, .235, .035), (.040, .200, .470)


def back(p):
    """The hole over its spine."""
    q = (p - V(*BACK)) / V(.052, .055, .115)
    return np.linalg.norm(q, axis=1) - 1 + (cloud(p * 30) - .5) * .6


def side(p):
    q = (p - V(*SIDE)) / V(.045, .050, .060)
    return np.linalg.norm(q, axis=1) - 1 + (cloud(p * 38 + 4) - .5) * .6


def cheek(p):
    q = (p - V(*CHEEK)) / V(.026, .020, .045)
    return np.linalg.norm(q, axis=1) - 1 + (cloud(p * 60 + 7) - .5) * .5


LUMPS = [((.105, .30, -.22), .034), ((.085, .335, -.17), .024), ((-.10, .315, -.27), .028), ((-.060, .275, .20), .022), ((.075, .160, .075), .026), ((-.115, .16, -.05), .021), ((.045, .275, .395), .013)]


def growths(p):
    """Boils and tumours: distance to the nearest."""
    return np.min([np.linalg.norm(p - V(*c), axis=1) - r for c, r in LUMPS], 0)


def spine_bare(p):
    """Knobs of its backbone and the roots of its ribs."""
    y = .352 - 1.6 * (p[:, 2] + .10) ** 2
    near = (p[:, 2] + .30) % .034 - .017
    knob = np.sqrt(p[:, 0] ** 2 + (p[:, 1] - y) ** 2 + (near * .9) ** 2) - .0135
    spike = np.maximum(np.sqrt((p[:, 0] * 1.6) ** 2 + (near * 1.2) ** 2) - .006, np.abs(p[:, 1] - y - .014) - .014)
    ring = np.sqrt((p[:, 0] / .092) ** 2 + ((p[:, 1] - .255) / .088) ** 2)
    rib = np.sqrt(((ring - 1) * .088) ** 2 + near ** 2) - .0056
    return np.minimum(np.minimum(knob, spike), rib)


def mouth(p):
    m = np.abs(p[:, 0])
    top = p[:, 1] - (.193 - (p[:, 2] - .43) * .16)
    low = (.187 - (p[:, 2] - .43) * .42) - p[:, 1]
    return np.maximum.reduce([top, low, .432 - p[:, 2], m - .05])


def body(p, fine=True):
    m = np.stack([np.abs(p[:, 0]), p[:, 1], p[:, 2]], 1)
    d = egg(m, (0, .245, -.20), (.128, .135, .20), 6)                     # a heavy rump
    d = join(d, egg(m, (0, .255, -.03), (.108, .118, .19)), .06)
    d = join(d, egg(m, (0, .225, .14), (.090, .100, .15), 8), .05)
    d = join(d, egg(m, (0, .165, -.08), (.095, .070, .20)), .05)          # belly near the ground
    d = join(d, cone(m, (0, .235, .20), (0, .24, .36), .078, .056), .05)
    # Front legs, thin and pink.
    leg = join(egg(m, (.068, .19, .185), (.040, .060, .048)), cone(m, (.075, .19, .19), (.095, .125, .14), .034, .022), .03)
    leg = join(leg, cone(m, (.095, .125, .14), (.095, .055, .185), .021, .0135), .015)
    hand = egg(m, (.096, .028, .205), (.018, .015, .024))
    for i in range(4):
        a = math.radians(-30 + i * 22)
        hand = join(hand, cone(m, (.097, .024, .212), (.097 + math.sin(a) * .050, .010, .212 + math.cos(a) * .050), .0088, .0062), .006)
    leg = join(leg, hand, .012)
    d = join(d, leg, .03)
    # Hind legs: big thighs and long flat feet.
    leg = join(egg(m, (.098, .205, -.185), (.055, .090, .100), -18), cone(m, (.105, .17, -.15), (.125, .13, -.10), .050, .034), .04)
    leg = join(leg, cone(m, (.125, .13, -.10), (.125, .062, -.24), .032, .016), .025)
    foot = join(cone(m, (.125, .040, -.245), (.130, .022, -.12), .0165, .016), egg(m, (.130, .020, -.115), (.022, .014, .026)), .012)
    for i in range(5):
        a = math.radians(-26 + i * 14)
        foot = join(foot, cone(m, (.130, .018, -.115), (.130 + math.sin(a) * .075, .010, -.115 + math.cos(a) * .072), .0092, .0066), .006)
    leg = join(leg, foot, .015)
    d = join(d, leg, .03)
    # A tail like a worm.
    t = cone(m, (0, .215, -.36), (0, .11, -.53), .046, .027)
    t = join(t, cone(m, (0, .11, -.53), (0, .055, -.69), .027, .022), .01)
    t = join(t, cone(m, (0, .055, -.69), (0, .032, -.87), .022, .017), .01)
    t = join(t, cone(m, (0, .032, -.87), (0, .026, -1.05), .017, .012), .01)
    t = join(t, cone(m, (0, .026, -1.05), (0, .022, -1.24), .012, .005), .01)
    d = join(d, t, .03)
    # Head: a wedge.
    h = egg(m, (0, .245, .395), (.058, .052, .075), 8)
    h = join(h, egg(m, (.034, .222, .405), (.030, .036, .045)), .02)
    h = join(h, cone(m, (0, .232, .445), (0, .196, .575), .041, .0195), .025)
    h = join(h, egg(m, (.017, .188, .550), (.017, .015, .026)), .012)     # whisker pads
    h = join(h, egg(m, (0, .197, .592), (.0125, .011, .012)), .006)
    h = join(h, egg(m, (.034, .262, .440), (.013, .009, .020)), .012)
    d = join(d, h, .03)
    jaw = join(cone(m, (.022, .190, .42), (.010, .160, .515), .015, .010), egg(m, (0, .163, .50), (.014, .010, .032)), .012)
    d = np.minimum(d, join(d, jaw, .010))
    d = cut(d, mouth(p), .005)
    d = np.minimum(d, egg(m, (0, .172, .48), (.011, .005, .045), -15))
    d = cut(d, egg(m, (.0405, .248, .455), (.011, .0095, .011)), .005)
    d = cut(d, egg(m, (.007, .198, .603), (.0032, .003, .005)), .002)
    # Naked round ears, one chewed down to a rag.
    e = m - V(.052, .285, .375)
    e = np.stack([e[:, 0] * .86 - e[:, 1] * .50, e[:, 1] * .86 + e[:, 0] * .50, e[:, 2] + e[:, 1] * .25], 1)
    ear = np.sqrt((np.sqrt(e[:, 0] ** 2 + (e[:, 1] - .018) ** 2) / 1) ** 2 + (e[:, 2] * 3.4) ** 2) - .036
    ear = cut(ear * .5, egg(e, (0, .020, .012), (.027, .028, .010)), .003)
    ragged = (p[:, 1] - .288 - (cloud(p * 90) - .5) * .040) * .7
    ear = np.where(p[:, 0] < 0, np.maximum(ear, ragged), ear)
    d = join(d, ear, .008)
    g = growths(p)
    d = join(d, g, .012)
    if fine:
        d = d - (cloud(p * 24) - .5) * .010 * step(.02, .06, p[:, 1])
        rings = np.abs(np.sin(p[:, 2] * 210)) * step(-.44, -.50, p[:, 2])
        d = d - rings * .0016
        f = back(p)
        d = cut(d, np.maximum(f * .05, -egg(m, (0, .255, -.08), (.085, .080, .20))), .005)
        d = np.where(f < .3, np.minimum(d, np.maximum(spine_bare(p), (f - .15) * .05)), d)
        s = side(p)
        d = d + step(.15, -.3, s) * .010 + step(.15, -.3, cheek(p)) * .005
    return d


def strands(p):
    """Wet hair that has clotted into points."""
    bend = (noise(p * 16)[:, None] - .5) * .02
    head = step(.38, .44, p[:, 2])
    f = np.stack([0 * head, -.42 * (1 - head) + .25 * head, -.9 + 0 * head], 1); f /= np.linalg.norm(f, axis=1, keepdims=True)
    along = (p * f).sum(1)
    q = np.stack([along * 30, (p[:, 1] + bend[:, 0]) * 190, (p[:, 0] + bend[:, 0]) * 190], 1)
    r = np.stack([along * 17, (p[:, 1] + bend[:, 0]) * 62, (p[:, 0] + bend[:, 0]) * 62], 1)
    return noise(q) * .45 + noise(r + 7) * .55


COATS = {
    'coat1': (V(.014, .012, .010), V(.052, .040, .028), V(.075, .062, .048)),
    'coat2': (V(.030, .027, .024), V(.070, .062, .054), V(.095, .085, .072)),
}


def bald(p):
    naked = np.maximum.reduce([step(-.395, -.43, p[:, 2]), step(.105, .070, p[:, 1]) * step(.05, .07, np.abs(p[:, 0])), step(.565, .590, p[:, 2]),
                               step(.292, .300, p[:, 1]) * step(.34, .36, p[:, 2])])
    return np.maximum(naked, step(.565, .615, cloud(p * 10 + 40) + .06 * step(-.05, -.25, p[:, 2]) - .08 * step(.36, .42, p[:, 2])))


def paint(p, n, coat, detail=True):
    dark, flank, pale = COATS[coat]
    m = np.stack([np.abs(p[:, 0]), p[:, 1], p[:, 2]], 1)
    big, small, tiny = cloud(p * 8 + 3), cloud(p * 38), cloud(p * 120 + 2)
    hair = strands(p) if detail else np.full(len(p), .5, np.float32)
    high = step(.22, .32, p[:, 1] + (big - .5) * .10)[:, None]
    low = step(.17, .11, p[:, 1] + (big - .5) * .05)[:, None]
    c = (flank * (1 - high) + dark * high) * (1 - low) + pale * low
    c = c * (.25 + 1.35 * hair)[:, None] * (.7 + .6 * small)[:, None]
    rough, h = .62 - hair * .22, hair * .0030
    grease = step(.48, .66, big * .5 + small * .5 + step(.16, .03, p[:, 1]) * .2)[:, None] * .7
    c = c * (1 - grease) + V(.020, .018, .009) * (.4 + small)[:, None] * grease
    # Bare skin: grey pink, scabbed, cracked and infected.
    b = bald(p) * (.8 + .2 * step(.35, .6, 1 - hair))
    skin = V(.165, .098, .086) * (.45 + .95 * small)[:, None]
    skin = skin * (1 - (1 - step(0, .03, np.abs(cloud(p * 18 + 21) - .5)))[:, None] * V(.45, .6, .4))
    sore = step(.53, .64, cloud(p * 26 + 60))[:, None]
    skin = skin * (1 - sore) + V(.085, .012, .009) * (.4 + small)[:, None] * sore
    crust = step(.60, .7, tiny)[:, None] * .5
    skin = skin * (1 - crust) + V(.065, .050, .022) * crust
    filth = step(.10, .01, p[:, 1] + (small - .5) * .06)[:, None] * .62
    skin = skin * (1 - filth) + V(.022, .019, .012) * filth
    c = c * (1 - b[:, None]) + skin * b[:, None]
    rough = rough * (1 - b) + (.46 - sore[:, 0] * .2) * b
    h = h * (1 - b * .9) + (tiny - .5) * .0014 * b
    # Boils: tight, red at the foot, yellow on top.
    g = growths(p)
    lump = step(.012, -.002, g)
    top = step(.45, .65, cloud(p * 30 + 12)) * lump
    tight = V(.170, .045, .035) * (.5 + .8 * small)[:, None]
    tight = tight * (1 - top[:, None]) + V(.26, .20, .050) * top[:, None]
    c = c * (1 - lump[:, None] * .92) + tight * lump[:, None] * .92
    rough = rough * (1 - lump) + .22 * lump
    h = h * (1 - lump)
    lid = step(.022, .013, np.linalg.norm(m - V(.0405, .248, .452), axis=1))
    lip = step(.005, .001, np.abs(mouth(p))) * step(.438, .45, p[:, 2])
    nose = step(.018, .011, np.linalg.norm(p - V(0, .198, .596), axis=1))
    for w, col, r in ((lid, V(.055, .009, .008), .3), (lip, V(.060, .014, .012), .3), (nose, V(.085, .035, .032), .25)):
        c = c * (1 - w[:, None]) + col * w[:, None]; rough = rough * (1 - w) + r * w
    within = step(.003, -.001, mouth(p)) * step(.036, .026, m[:, 0]) * step(.440, .45, p[:, 2])
    c = c * (1 - within[:, None]) + V(.14, .020, .018) * (.4 + small)[:, None] * within[:, None]
    meat = V(.125, .011, .009) * (.30 + 1.2 * cloud(p * V(80, 80, 170)))[:, None]
    f = back(p)
    rib = step(.0025, .0004, spine_bare(p)) * step(.28, .18, f)
    for w in (step(.35, -.05, f), step(.15, -.1, side(p)), step(.15, -.1, cheek(p))):
        c = c * (1 - w[:, None]) + meat * w[:, None]; rough = rough * (1 - w) + .22 * w; h = h * (1 - w)
    c = c * (1 - rib[:, None]) + V(.30, .215, .125) * (.4 + .8 * small)[:, None] * rib[:, None]
    # Pus in the big wound.
    pus = step(.55, .68, cloud(p * 34 + 80)) * step(.35, .0, f) * (1 - rib)
    c = c * (1 - pus[:, None] * .8) + V(.21, .175, .055) * pus[:, None] * .8
    v = p - V(0, .175, .54)
    fed = step(.075, .015, np.linalg.norm(v * V(1.2, .8, 1), axis=1) + (small - .5) * .09)
    fed = np.maximum(fed, step(.09, .02, np.linalg.norm(m - V(.10, .01, .25), axis=1) + (small - .5) * .06))
    fed = np.maximum(fed, step(.62, .68, cloud(p * 12 + 90)) * .8) * (1 - within) * (1 - rib) * (1 - lid)
    c = c * (1 - fed[:, None] * .88) + V(.034, .0036, .003) * (.35 + .9 * hair)[:, None] * fed[:, None] * .88
    rough = rough - fed * .25
    return np.clip(c, 0, 1), np.clip(rough, .1, 1), h


def hard_parts():
    out = []

    def spike(bone, at, tip, r, patch, tone):
        g = tooth(at, tip, r, patch)
        out.append((bone, g, np.tile(np.array(tone), (len(g[0]), 1))))
    for m in (-1, 1):
        # Long yellow incisors, the lower pair longer still.
        spike('head', (m * .0058, .186, .578), (m * .0050, .143, .588), .0078, 0, (1, .85, .45))
        spike('jaw', (m * .0052, .160, .520), (m * .0045, .205, .556), .0056, 0, (1, .80, .40))
        S = 'L' if m > 0 else 'R'
        for i in range(4):
            a = math.radians(-30 + i * 22)
            x, z = .097 + math.sin(a) * .050, .212 + math.cos(a) * .050
            spike('fingers' + S, (m * x, .011, z), (m * (x + math.sin(a) * .024), .003, z + math.cos(a) * .024), .0045, 1, (1, 1, 1))
        for i in range(5):
            a = math.radians(-26 + i * 14)
            x, z = .130 + math.sin(a) * .075, -.115 + math.cos(a) * .072
            spike('toes' + S, (m * x, .011, z), (m * (x + math.sin(a) * .024), .003, z + math.cos(a) * .024), .0045, 1, (1, 1, 1))
    return out


def hairy(mid):
    m = np.abs(mid[:, 0])
    want = .35 + 2.2 * step(.26, .34, mid[:, 1]) + .8 * step(.12, .22, mid[:, 2]) * step(.40, .34, mid[:, 2]) + .6 * step(-.20, -.32, mid[:, 2])
    return want * ((mid[:, 1] > .12) & (mid[:, 2] < .42) & (mid[:, 2] > -.40) & (back(mid) > .4) & (bald(mid) < .4) & (growths(mid) > .012))


def tufts(co, nor, tri):
    P = co[tri]
    area = np.linalg.norm(np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]), axis=1)
    mid = P.mean(1)
    want = area * hairy(mid)
    out = []
    for t in rng.choice(len(tri), 420, p=want / want.sum()):
        w = rng.dirichlet((1, 1, 1))
        a, n = (P[t] * w[:, None]).sum(0), (nor[tri[t]] * w[:, None]).sum(0)
        n /= np.linalg.norm(n)
        flow = V(0, -.30, -1) + V(*rng.normal(0, .25, 3))
        flow -= n * (flow @ n); flow /= max(1e-6, np.linalg.norm(flow))
        s = np.cross(flow, n)
        lift = rng.uniform(.18, .55)
        d = flow * math.cos(lift) + n * math.sin(lift)
        long, wide = rng.uniform(.030, .052), rng.uniform(.018, .028)
        k = rng.integers(D.TUFTS)
        s = s if rng.random() < .6 else s * .4 + n * .9
        root, end = a - n * .003, a + d * long
        pts = [root - s * wide / 2, root + s * wide / 2, end + s * wide * .4, end - s * wide * .4]
        u0, u1, v0, v1 = (k * 96 + 2) / D.SIZE, (k * 96 + 94) / D.SIZE, 1 - .5 / D.SIZE, (int(D.SIZE * D.BODY) + 7) / D.SIZE
        out.append((a, n, pts, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]))
    return out


def hold(d, co, names):
    face = (co[:, 2] > .432) & (co[:, 1] > .1)
    upper = co[:, 1] > .190 - (co[:, 2] - .43) * .29
    d[face & upper, names.index('jaw')] += .2
    d[face & ~upper, names.index('head')] += .2
    d[~face, names.index('jaw')] += .04


if __name__ == '__main__' and os.environ.get('PART') == 'small':
    # The same rat for the Rat King, which is made of dozens of them.
    all_tufts = tufts
    D.main('ratling', BONES=BONES, body=body, paint=paint, hard_parts=hard_parts, tufts=lambda *a: all_tufts(*a)[::3], hold=hold, COATS=COATS, BLEND=.012,
           BOX=(.0040, V(-.23, -.01, -1.27), V(.23, .43, .63)), TRIS=2300, SIZE=512, TUFTS=3, delicate=lambda co: (co[:, 2] > .47) & (co[:, 1] > .1))
elif __name__ == '__main__':
    D.main('rat', BONES=BONES, body=body, paint=paint, hard_parts=hard_parts, tufts=tufts, hold=hold, COATS=COATS, BLEND=.012,
           BOX=(.0036, V(-.23, -.01, -1.27), V(.23, .43, .63)), TRIS=9000, SIZE=1024,
           delicate=lambda co: (co[:, 2] > .45) | (co[:, 1] > .29) & (co[:, 2] > .33))
