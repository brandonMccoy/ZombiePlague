"""Sculpts Snowflake, the dead polar bear of the zoo: fur gone yellow and green, half of its face bare skull, its ribs open on both sides round a frozen heart.

    blender --background --python art/polar.py        (QUICK=1 for a rough look)
    The armour of ice that lies on it is made in the game, see src/assets/polarice.ts

Everything here is in metres of a real bear, and the game shows it twice as large. The model is S times smaller, so that the steps of
dog.py find what they expect. Writes src/assets/models/polar/.
"""
import math, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import dog as D
import boss as B
from dog import V, cloud, cone, cut, egg, join, noise, step, strands
from boss import mirrored, mix, tones

S = B.S = 2.2
rng = np.random.default_rng(17)
FORE = [(.215, 1.06, .58), (.280, .70, .44), (.270, .20, .55), (.265, .080, .62), (.265, .040, .80)]
HIND = [(.175, 1.08, -.62), (.275, .60, -.38), (.255, .165, -.86), (.255, .075, -.64), (.255, .040, -.45)]
EYE = V(.079, 1.362, 1.560)
BONES = {
    'hips': (None, (0, 1.12, -.62), (0, 1.08, -.92), .27), 'spine': ('hips', (0, 1.13, -.36), (0, 1.08, .02), .31), 'chest': ('spine', (0, 1.09, .10), (0, 1.05, .52), .34),
    'neck': ('chest', (0, 1.13, .72), (0, 1.27, 1.10), .20), 'head': ('neck', (0, 1.32, 1.24), (0, 1.29, 1.80), .115), 'jaw': ('head', (0, 1.235, 1.40), (0, 1.160, 1.74), .045),
    'lipL': ('head', (.055, 1.262, 1.68), (.045, 1.245, 1.80), .025), 'lipR': ('head', (-.055, 1.262, 1.68), (-.045, 1.245, 1.80), .025),
    'earL': ('head', (.130, 1.420, 1.28), (.165, 1.490, 1.26), .035), 'earR': ('head', (-.130, 1.420, 1.28), (-.165, 1.490, 1.26), .035),
    'tail1': ('hips', (0, 1.16, -1.02), (0, 1.02, -1.15), .06),
}
for s, m in (('L', 1), ('R', -1)):
    f, h = [[(m * x, y, z) for x, y, z in q] for q in (FORE, HIND)]
    BONES |= {'scap' + s: ('chest', (m * .13, 1.27, .42), f[0], .15), 'arm' + s: ('scap' + s, f[0], f[1], .145), 'fore' + s: ('arm' + s, f[1], f[2], .100), 'wrist' + s: ('fore' + s, f[2], f[3], .088), 'fingers' + s: ('wrist' + s, f[3], f[4], .095),
              'thigh' + s: ('hips', h[0], h[1], .20), 'shin' + s: ('thigh' + s, h[1], h[2], .110), 'hock' + s: ('shin' + s, h[2], h[3], .080), 'toes' + s: ('hock' + s, h[3], h[4], .090)}

# Open from above on its left, so that the heart is seen from where the camera is, and lower down on its right.
FLANK = ((.270, 1.150, .10), (.235, .270, .31))
OTHER = ((-.320, 1.060, .20), (.190, .205, .23))
FACE = ((-.095, 1.330, 1.560), (.085, .085, .200))
HAUNCH = ((-.290, .960, -.66), (.11, .20, .19))
ARM = ((.335, .560, .47), (.075, .20, .11))
WOUNDS = (FLANK, OTHER, FACE, HAUNCH, ARM)
HEART = (.030, 1.020, .14)


def wound(p, w, k=.5): return np.linalg.norm((p - V(*w[0])) / V(*w[1]), axis=1) - 1 + (cloud(p * 7 + w[0][1] * 9) - .5) * k


def lean(p): return p[:, 2] + (1.3 - p[:, 1]) * .24


def ribs(p):
    """A rib every 13 cm round the hollow, some of them broken off, and the spine above."""
    n = np.floor((lean(p) + 2) / .130); near = (lean(p) + 2) % .130 - .065; ring = np.sqrt((p[:, 0] / .315) ** 2 + ((p[:, 1] - 1.02) / .365) ** 2)
    d = np.sqrt(((ring - 1) * .33) ** 2 + (near * .82) ** 2) - .0215 - .005 * cloud(p * 15)
    gone = ((n * 7 + (p[:, 0] > 0) * 3) % 5 < 1.5) & (np.abs(p[:, 1] - 1.05 - .03 * np.sin(n * 5)) < .10 + .03 * cloud(p * 30)); d = np.where(gone, np.maximum(d, .03), d)
    spine = np.hypot(p[:, 0], p[:, 1] - 1.325) - .040 - .016 * np.cos(p[:, 2] / .065 * 2 * math.pi)
    return np.maximum(np.minimum(d, spine), np.abs(p[:, 2] - .10) - .52)


def hollow(p): return egg(p, (0, 1.02, .12), (.275, .315, .46))


def lips(p):
    """Height above the line between its lips."""
    a = p[:, 2] - 1.50
    return p[:, 1] - (1.216 - a * .02 - .030 * step(.02, .08, np.abs(p[:, 0]) - .035) * step(.20, .08, a))


def mouth(p): return np.maximum.reduce([np.abs(lips(p) + .002) - .013, 1.46 - p[:, 2], np.abs(p[:, 0]) - .118])


def skull(p, m):
    d = egg(m, (0, 1.340, 1.35), (.158, .138, .205), 6); d = join(d, egg(m, (.105, 1.255, 1.40), (.080, .115, .125)), .07)                                 # its flat head and jowls
    d = join(d, cone(m, (0, 1.335, 1.50), (0, 1.285, 1.775), .102, .074), .06); d = join(d, egg(m, (.043, 1.250, 1.725), (.058, .055, .092), 4), .03)       # bridge, whisker pads
    d = join(d, egg(m, (.108, 1.310, 1.48), (.036, .028, .065)), .03); d = join(d, egg(m, (.070, 1.402, 1.530), (.044, .022, .046), -12), .02)               # cheekbone, brow
    d = d + .016 * step(1, .2, np.linalg.norm((m - V(.130, 1.355, 1.44)) / V(.04, .045, .055), axis=1)); d = d + .010 * step(.016, .002, m[:, 0]) * step(1.36, 1.40, p[:, 1]) * step(1.36, 1.44, p[:, 2])
    nose = join(egg(m, (0, 1.290, 1.832), (.042, .026, .026)), egg(m, (.024, 1.280, 1.822), (.020, .020, .022)), .01); d = join(d, nose, .010)
    d = cut(d, egg(m, (.020, 1.279, 1.850), (.0095, .0078, .016)), .004); d = cut(d, np.maximum.reduce([m[:, 0] - .0022, 1.225 - p[:, 1], p[:, 1] - 1.270, 1.79 - p[:, 2]]), .005)
    chin = join(cone(m, (.082, 1.185, 1.41), (.036, 1.158, 1.72), .055, .044), egg(m, (0, 1.158, 1.735), (.054, .044, .052)), .035); d = np.minimum(d, join(d, chin, .012))
    d = cut(d, mouth(p), .006); d = cut(d, egg(m, (0, 1.213, 1.62), (.076, .030, .155)), .010)
    d = np.minimum(d, join(egg(p, (0, 1.186, 1.60), (.038, .013, .125)), egg(p, (.006, 1.184, 1.71), (.032, .010, .042)), .02))                                # tongue
    return cut(d, np.linalg.norm(m - EYE - V(.012, 0, .012), axis=1) - .0185, .008)


def ears(p, m):
    e = m - V(.146, 1.455, 1.275); face = V(.45, .10, .88); face /= np.linalg.norm(face); out = np.cross(V(0, 1, 0), face); u, w = e @ out, e @ face; v = e[:, 1]
    d = np.maximum(np.hypot(u / .054, v / .058) * .054 - .054, np.abs(w + .38 * (u * u + v * v) / .06) - .013)
    return np.where(p[:, 0] < 0, np.maximum(d, -np.minimum(np.hypot(u + .018, v - .052) - .034, np.hypot(u - .03, v - .02) - .012)), d)


def leg(m, q, r, back):
    d = cone(m, q[1], q[2], r[1], r[2]); d = join(join(cone(m, q[0], q[1], r[0], r[1] * 1.1), d, .06), cone(m, q[2], q[3], r[2], r[3]), .04); x, z = q[4][0], q[4][2]
    d = join(d, egg(m, (x, .070, z - (.13 if back else .10)), (.108, .070, .185 if back else .150)), .05)
    for i in range(5): t = (i - 2) / 2; d = join(d, egg(m, (x + t * .088, .050, z - .012 - .038 * t * t), (.029, .044, .056)), .014)
    return np.maximum(d, .003 - m[:, 1])


def hide(p, fine=True):
    m = mirrored(p)
    d = egg(m, (0, 1.02, .34), (.335, .400, .47), -4); d = join(d, egg(m, (0, 1.00, -.16), (.345, .375, .54), 4), .14); d = join(d, egg(m, (.05, 1.09, -.64), (.300, .355, .40), 8), .14)
    d = join(d, cone(m, (0, 1.36, .40), (0, 1.36, -.55), .085, .10), .12); d = join(d, egg(m, (.10, 1.33, .44), (.090, .110, .19)), .10)                         # the hump of its shoulders
    d = join(d, cone(m, (0, 1.10, .62), (0, 1.31, 1.20), .290, .188), .14); d = join(d, cone(m, (0, .88, .66), (0, 1.17, 1.22), .185, .125), .11)                 # that long neck
    d = join(d, join(egg(m, (.225, .98, .53), (.140, .260, .205), 18), leg(m, FORE, (.168, .128, .108, .100), 0), .07), .09)
    d = join(d, join(join(egg(m, (.205, .98, -.62), (.140, .290, .255), -12), egg(m, (.275, .64, -.40), (.095, .115, .105)), .08), leg(m, HIND, (.205, .136, .100, .092), 1), .07), .09)
    d = join(d, egg(m, (0, 1.10, -1.05), (.060, .110, .075), 20), .05); d = join(d, skull(p, m), .05); d = np.minimum(d, join(d, ears(p, m), .016))
    if fine:
        # Starved: ribs, spine and hip bones push through a hide that was made for twice the bear. Then heavy wet folds of it.
        side = step(.16, .26, m[:, 0]) * step(.72, .86, p[:, 1]) * step(1.34, 1.22, p[:, 1]) * step(-.55, -.40, p[:, 2]) * step(.62, .46, p[:, 2]); d = d - side * np.cos((lean(p) + 2 - .065) / .130 * 2 * math.pi) * .012
        ridge = np.exp(-(m[:, 0] / .040) ** 2) * step(1.34, 1.40, p[:, 1]) * step(.55, .40, p[:, 2]); d = d - ridge * (.010 + .012 * np.cos(p[:, 2] / .11 * 2 * math.pi))
        d = d - np.exp(-(np.linalg.norm((m - V(.16, 1.42, -.42)) / V(.07, .05, .12), axis=1)) ** 2) * .030
        clump = cloud(p * V(9, 3.4, 5) + 4); d = d - (clump - .5) * .040 * step(1.50, 1.25, p[:, 2]) - (cloud(p * 7) - .5) * .016
        fold = step(.75, .95, p[:, 2]) * step(1.25, 1.10, p[:, 2]) * step(1.22, 1.0, p[:, 1]); d = d - fold * .012 * np.sin(p[:, 2] * 58 + p[:, 1] * 18)
        d = d + .0028 * step(1.58, 1.64, p[:, 2]) * step(1.27, 1.31, p[:, 1]) * step(1.36, 1.33, p[:, 1]) * np.sin(p[:, 2] * 300 + m[:, 0] * 180)              # its nose wrinkles
        for i in range(4): d = d + .010 * scar(p, i)
    return d


def scar(p, i):
    """Four claws went down its right shoulder. The lion was not its first."""
    return step(.011, .003, np.abs(p[:, 2] - .30 - i * .062 - (1.2 - p[:, 1]) * .35 - .012 * np.sin(p[:, 1] * 14 + i))) * step(.74, .82, p[:, 1] + i * .02) * step(1.36, 1.28, p[:, 1]) * step(-.12, -.20, p[:, 0])


def bared(p):
    """Bones that show in the holes."""
    m = mirrored(p); d = np.where(np.minimum(wound(p, FLANK), wound(p, OTHER)) < .3, ribs(p), 9.)
    face = skull(p, m) + .021 + .005 * cloud(p * 12); face = cut(face, np.linalg.norm(p - V(-.090, 1.362, 1.553), axis=1) - .040, .012); face = cut(face, egg(p, (-.030, 1.300, 1.80), (.026, .032, .050)), .01); d = np.where(wound(p, FACE) < .3, np.minimum(d, face), d)
    arm = join(cone(p, (.285, .72, .43), (.275, .22, .545), .048, .040), egg(p, (.28, .71, .43), (.070, .072, .072)), .03); return np.where(wound(p, ARM) < .3, np.minimum(d, arm), d)


def body_m(p, fine=True):
    d = hide(p, fine)
    if not fine: return d
    f = np.minimum(wound(p, FLANK), wound(p, OTHER)); d = cut(d, np.maximum(f * .20, hollow(p)), .016); d = np.where(f < .3, np.minimum(d, np.maximum(ribs(p), (f - .16) * .2)), d)
    for w, deep in ((FACE, .034), (HAUNCH, .045), (ARM, .060)): k = step(.12, -.15, wound(p, w)); d = d + k * deep - k * .006 * np.cos((p[:, 1] + p[:, 2] * .5) * 150) * (w is HAUNCH)
    return np.where(np.minimum(wound(p, FACE), wound(p, ARM)) < .3, np.minimum(d, bared(p)), d)


def body(p, fine=True):
    q = (p * S).astype(np.float32); return (body_m(q, fine) / S).astype(np.float32)


def paint(p, n, coat, detail=True):
    g = p; p = p * S; o = np.zeros((len(p), 3), np.float32); m = mirrored(p); big, small, tiny = cloud(p * 1.7 + 3), cloud(p * 9), cloud(p * 34 + 2); hair = strands(g, .85) if detail else np.full(len(p), .5, np.float32); height = p[:, 1] + (big - .5) * .3
    # White once. Yellow with age and fat, green with algae as on the bears of warm zoos, brown up its legs.
    c = mix(V(.56, .52, .43) + o, V(.43, .345, .195), step(.40, .62, cloud(p * 2.3 + 12))); c = mix(c, V(.215, .235, .115), step(.52, .66, cloud(p * 2.0 + 33)) * step(1.55, 1.2, p[:, 1]) * .55); c = mix(c, V(.190, .145, .090), step(.62, .20, height) * .75); c = mix(c, V(.24, .19, .12), step(.70, .86, height) * step(1.0, .78, p[:, 1]) * step(.24, .10, m[:, 0]) * .6)
    clump = cloud(p * V(9, 3.4, 5) + 4); c = c * (.42 + .95 * hair)[:, None] * (.62 + .75 * small)[:, None] * (.55 + .9 * step(.32, .62, clump))[:, None]; rough, h = .86 - hair * .12, hair * .0042
    # Rime along everything that looks up.
    rime = step(.35, .85, n[:, 1]) * step(.38, .62, cloud(p * 4.2 + 71) * .6 + tiny * .4); c = mix(c, V(.50, .60, .70) * (.6 + .6 * tiny)[:, None], rime * .55); rough = rough - rime * .25
    # Its skin is black, where frost and mange took the fur.
    b = step(.585, .64, cloud(p * 2.5 + 40)) * (.7 + .3 * step(.35, .6, 1 - hair)) * step(1.62, 1.45, p[:, 2]); skin = V(.055, .048, .050) * (.4 + .9 * small)[:, None]; sore = step(.52, .62, cloud(p * 9 + 60)); skin = mix(skin, V(.115, .014, .011) * (.4 + small)[:, None], sore); skin = mix(skin, V(.22, .29, .35), step(.60, .70, tiny) * .5); c = mix(c, skin, b); rough = rough * (1 - b) + (.50 - .22 * sore) * b; h = h * (1 - b * .85) + (tiny - .5) * .003 * b
    e = np.linalg.norm(m - EYE, axis=1); rim = step(.040, .030, e); c = mix(c, V(.018, .013, .014) + o, rim); rough = rough - .4 * rim
    if detail:
        nose = step(.050, .040, np.linalg.norm((p - V(0, 1.287, 1.838)) * V(1, 1.4, 1.2), axis=1)); c = mix(c, mix(V(.018, .015, .017) + o, V(.085, .020, .020), step(.52, .64, small)), nose); rough = rough * (1 - nose) + .20 * nose
        l = lips(p); lip = step(.026, .014, np.abs(l + .002)) * step(1.45, 1.47, p[:, 2]) * step(.14, .12, m[:, 0]); c = mix(c, V(.020, .014, .017) + o, lip); gum = step(.005, -.001, mouth(p)) * step(1.45, 1.46, p[:, 2]); inner = np.maximum(gum, step(.005, -.001, egg(m, (0, 1.213, 1.62), (.076, .030, .155))) * step(1.46, 1.48, p[:, 2])); c = mix(c, mix(V(.17, .040, .050) + o, V(.050, .040, .062), step(.42, .60, small)) * (.5 + small)[:, None], inner); rough = np.where(np.maximum(lip, inner) > .5, .16, rough)
        t_ = step(.016, .010, np.abs(p[:, 1] - 1.188)) * step(.042, .034, m[:, 0]) * inner; c = mix(c, V(.115, .075, .105) * (.5 + tiny)[:, None], t_)
        for i in range(4): r_ = scar(p, i); c = mix(c, mix(V(.20, .030, .024) + o, V(.07, .007, .006), step(.4, .6, tiny)), r_); rough = rough - .4 * r_
        # What is in the holes: old meat frozen hard, blue where the cold of the heart has got into it.
        holes = np.min(np.stack([wound(p, w) for w in WOUNDS], 1), 1); inn, edge = step(.12, -.02, holes), step(.40, .10, holes); deep = np.clip(-hide(p, False), 0, 1); bone = step(.008, .0, bared(p)) * inn; q_, qr = B.butcher(p * 2.2, deep * 2.2, bone, V(0, 0, 0), small, tiny, .60)
        cold = step(.55, .15, np.linalg.norm(p - V(*HEART), axis=1)) * step(.40, .62, small * .6 + tiny * .4) * inn; q_ = mix(q_, V(.15, .27, .38) * (.5 + .8 * tiny)[:, None], cold * .75); qr = qr - .1 * cold
        band = np.cos((p[:, 1] + p[:, 2] * .5) * 150) * .5 + .5; q_ = mix(q_, V(.27, .13, .10) + o, step(.6, .9, band) * step(.2, 0, wound(p, HAUNCH)) * .5)
        c = mix(c, V(.060, .007, .006) * (.6 + small)[:, None], edge * (1 - inn) * .92); c = mix(c, q_, inn); rough = np.where(inn > .5, qr, rough - .3 * edge); h = h * (1 - inn)
        # What it has eaten, fresh and old: its face, its throat, its arms, and runs from every hole.
        fed = step(.36, .08, np.linalg.norm((p - V(0, 1.18, 1.74)) * V(1.1, .9, 1), axis=1) + (small - .5) * .22); fed = np.maximum(fed, step(.52, .10, np.linalg.norm((p - V(0, .90, .86)) * V(1.2, .75, 1), axis=1) + (small - .5) * .40) * .85); fed = np.maximum(fed, step(.52, .08, p[:, 1] + (small - .5) * .4) * step(.1, .25, p[:, 2]) * .9)
        run = step(.62, .5, noise(np.stack([p[:, 2] * 19, p[:, 1] * 1.3, p[:, 0] * 4], 1)) + np.clip((1.0 - p[:, 1]) * .7, 0, 1)); run = run * np.maximum(step(.40, .26, np.abs(p[:, 2] - .10)) * step(.16, .24, p[:, 0]) * step(1.05, .94, p[:, 1]), np.maximum(step(.30, .20, np.abs(p[:, 2] - .20)) * step(-.16, -.24, p[:, 0]) * step(.98, .88, p[:, 1]), step(.24, .14, np.abs(p[:, 2] + .66)) * step(-.14, -.2, p[:, 0]) * step(.90, .80, p[:, 1])))
        fed = np.maximum(fed, run * .9) * (1 - inn * .85) * (1 - inner) * (1 - nose * .6); fresh = step(.40, .66, cloud(p * 4 + 17)); c = mix(c, (mix(V(.030, .0065, .0040) + o, V(.095, .0070, .0055), fresh)) * (.35 + .95 * hair)[:, None], fed * .90); rough = rough - fed * (.22 + .18 * fresh)
    return np.clip(c, 0, 1), np.clip(rough, .10, 1), h / S


def ray(at, way, reach=.9):
    """Where a line from inside of it comes out."""
    t = np.linspace(0, reach, 300, dtype=np.float32); d = hide(V(*at) + t[:, None] * V(*way), False); out = np.nonzero(d < 0)[0]; return V(*at) + V(*way) * float(t[out.max()] if len(out) else 0)


ICE, FROZEN = (.55, .70, .82), (.24, .05, .05)


def hard_parts():
    out = []; fang = lambda bone, at, way, long, r, lean_, tip=(.62, .53, .34): out.append((bone, (g := B.fang(at, way, long, r, lean_)), tones(g, (.36, .23, .10), tip, 7)))
    for m in (1, -1):
        fang('head', (m * .050, 1.236, 1.768), 1, .098, .0185, (-m * .004, -.018)); fang('jaw', (m * .042, 1.186, 1.752), -1, .076, .0165, (m * .003, -.014))
        for i in range(3): fang('head', (m * (.007 + i * .0115), 1.232, 1.800 - i * .005), 1, .024, .0062, (0, 0)); fang('jaw', (m * (.006 + i * .010), 1.180, 1.774 - i * .004), -1, .020, .0055, (0, 0))
        for i in range(5): z = 1.708 - i * .042; fang('head', (m * (.064 + i * .006), 1.232, z), 1, .034 + .014 * (i in (1, 3)), .0145, (0, -.004)); fang('jaw', (m * (.056 + i * .007), 1.190, z - .016), -1, .031 + .010 * (i == 2), .0130, (0, 0))
        X = 'L' if m > 0 else 'R'
        for q, bone, long in ((FORE, 'fingers' + X, .105), (HIND, 'toes' + X, .070)):
            x, z = q[4][0], q[4][2]
            for i in range(5):  # claws as long as a finger, black at the root, bloody at the tip
                t = (i - 2) / 2; cx, cz = m * (x + t * .090), z + .026 - .038 * t * t; g = B.horn([(cx, .066, cz), (cx + m * t * .006, .072, cz + long * .38), (cx + m * t * .010, .050, cz + long * .75), (cx + m * t * .012, .010, cz + long)], [.0165, .0150, .0105, .0010], 7, 0); out.append((bone, g, tones(g, (.030, .026, .024), (.17, .10, .075), 7)))
        for i in range(14):  # whiskers
            a = rng.uniform(-.5, .5); w = V(m * .85, .1 + a * .4, -.2 + a * .3); long = rng.uniform(.06, .13); r_ = V(m * .092, 1.225 + (i % 4) * .015, 1.70 + (i // 4) * .022); g = B.horn([r_, r_ + w * long * .5, r_ + w * long + V(0, -.02, 0)], [.0011, .0009, .0003], 3, 0); out.append(('lip' + X, g, tones(g, (.4, .38, .33), (.7, .7, .7), 3)))
    # The tag of the zoo is still in its ear.
    g = B.horn([(.178, 1.450, 1.302), (.186, 1.448, 1.315)], [.024, .024], 8, 0); out.append(('earL', g, tones(g, (.75, .42, .02), (.85, .50, .03), 8))); g = B.horn([(.186, 1.448, 1.315), (.1865, 1.448, 1.316)], [.024, .001], 8, 0); out.append(('earL', g, tones(g, (.85, .50, .03), (.10, .05, .01), 8)))
    # Icicles of spit and blood under its jaw and lips, and along the edge of each hole.
    for i in range(22):
        s_, t = (1 if i % 2 else -1), rng.random(); at = V(s_ * (.030 + .045 * t), 1.146 + .022 * t, 1.75 - .30 * t); long = rng.uniform(.035, .125); r = rng.uniform(.006, .011); g = B.horn([at + V(0, .012, 0), at - V(0, long * .4, 0), at - V(0, long, 0)], [r, r * .7, .0006], 6, 0); red = rng.random() < .5; out.append(('jaw', g, tones(g, FROZEN if red else ICE, (.40, .10, .10) if red else (.75, .86, .95), 6)))
    for i in range(30):
        w, bone = (FLANK, 'chest') if i % 3 else (OTHER, 'chest'); a = i / 30 * 6.28 * 3; (cx, cy, cz), (_, ry, rz) = w; side = 1 if cx > 0 else -1; y, z = cy + ry * .95 * math.sin(a), cz + rz * .95 * math.cos(a); at = ray((0, min(y, 1.30), z), (side, 0, 0)); long = rng.uniform(.06, .22)
        if i % 2: g = B.horn([at, at + V(side * .008, -long * .45, 0), at + V(side * .010, -long, 0)], [.013, .008, .0008], 6, 0); out.append((bone, g, tones(g, FROZEN, (.45, .30, .34), 6)))
        else: g = B.string(at - V(side * .02, 0, 0), at + V(side * rng.uniform(0, .02), -long, rng.uniform(-.03, .03)), .016, -.03); out.append((bone, g, tones(g, B.MEAT, B.HUNG, 5)))
    # Shaggy wet fur, in locks that hang: neck and throat, belly, the backs of its legs, its rump.
    n = 0
    while n < 1150:
        z = rng.uniform(-1.02, 1.24); a = rng.uniform(-math.pi, math.pi); under = -math.cos(a)  # 1 straight down
        axis = V(0, 1.06 + max(0, z - .62) * .36, z); o_ = V(math.sin(a), math.cos(a), 0); at = ray(axis, o_)
        if min(wound(at[None], w)[0] for w in WOUNDS) < .15 or rng.random() > .50 + .5 * under + .25 * (z > .6): continue
        n += 1; way = o_ * .28 + V(0, -.55, -.75 if z > -.8 else -.35) + rng.normal(0, .13, 3); way /= np.linalg.norm(way); long = rng.uniform(.09, .17) * (1.35 if under > .5 else 1) * (1.15 if .55 < z < 1.0 else 1); tone, _, _ = paint(at[None].astype(np.float32) / S, o_[None], 'coat1', False); dirt = rng.uniform(.75, 1.5)
        g, c = B.lock(rng, at - o_ * .018, way.astype(np.float32), o_.astype(np.float32), long, rng.uniform(.055, .095), rng.uniform(-.8, .8), np.clip(tone[0] * dirt * 1.55, 0, .85)); out.append(('hips' if z < -.45 else 'spine' if z < .08 else 'chest' if z < .74 else 'neck', g, c))
    for m in (1, -1):
        X = 'L' if m > 0 else 'R'
        for q, up, low in ((FORE, 'arm', 'fore'), (HIND, 'thigh', 'shin')):
            for i in range(95):
                k = i % 2; t = rng.uniform(.05, .95); a_, b_ = V(*q[k]), V(*q[k + 1]); ax = (a_ + (b_ - a_) * t) * V(m, 1, 1); a = rng.uniform(-math.pi, math.pi); o_ = V(math.sin(a), 0, math.cos(a)); r = ray(ax, o_, .30)
                if o_[0] * m < -.3 or min(wound(r[None], w)[0] for w in WOUNDS) < .15: continue
                way = o_ * .22 + V(0, -.95, -.25); way /= np.linalg.norm(way); tone, _, _ = paint(r[None].astype(np.float32) / S, o_[None], 'coat1', False); g, c = B.lock(rng, r - o_ * .016, way.astype(np.float32), o_, rng.uniform(.08, .15), rng.uniform(.05, .08), rng.uniform(-.8, .8), np.clip(tone[0] * rng.uniform(.7, 1.4) * 1.5, 0, .85)); out.append(((up if k == 0 else low) + X, g, c))
    return out


def hold(d, co, names):
    p = co * S; i = names.index; m = np.abs(p[:, 0]); front = (p[:, 2] > 1.46) & (p[:, 1] > 1.06) & (m < .16); up = lips(p) > -.002
    for n in ('lipL', 'lipR', 'jaw', 'earL', 'earR'): d[:, i(n)] += .30
    d[front & ~up, i('jaw')] -= .30; d[front & ~up, i('head')] += .25; d[front & up, i('jaw')] += .3
    pad = front & up & (p[:, 1] < 1.262) & (p[:, 2] > 1.60) & (m > .014)
    for n, s in (('lipL', 1), ('lipR', -1)): d[pad & (p[:, 0] * s > 0), i(n)] -= .315
    ear = ears(p, mirrored(p)) < .014; ear &= p[:, 1] > 1.43
    for n, s in (('earL', 1), ('earR', -1)): d[ear & (p[:, 0] * s > 0), i(n)] -= .34


if __name__ == '__main__':
    small = lambda v: tuple(float(x) / S for x in v)
    D.main('polar', BONES={n: (p, small(a), small(b), r / S) for n, (p, a, b, r) in BONES.items()}, COATS={'coat1': None}, body=body, body_plain=lambda p: body(p, False), paint=paint, hard_parts=hard_parts, tufts=lambda *_: [], hold=hold,
           BOX=(.0040, V(-.52, -.02, -1.20) / S, V(.52, 1.60, 1.92) / S), ZOOM=(lambda co: (co[:, 2] * S > 1.28) & (co[:, 1] * S > 1.05), 1.8), TRIS=30000, SIZE=2048, BLEND=.024,
           delicate=lambda co: (co[:, 2] * S > 1.25) & (co[:, 1] * S > 1.05) | (np.min(np.stack([wound(co * S, w) for w in WOUNDS], 1), 1) < .3))
