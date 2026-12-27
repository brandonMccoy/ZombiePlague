"""Sculpts the dead lion of the zoo: half of its mane gone, its ribs showing through its side, lips torn away from its teeth.

    blender --background --python art/lion.py        (QUICK=1 for a rough look)

Everything here is in metres. The model is S times smaller, so that the steps of dog.py find what they expect. Writes src/assets/models/lion/.
"""
import math, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import dog as D
import boss as B
from dog import V, cloud, cone, cut, egg, join, noise, step, strands
from boss import mirrored, mix, tones

S = B.S = 1.85
rng = np.random.default_rng(8)
FORE = [(.150, .90, .50), (.165, .69, .24), (.160, .27, .30), (.160, .085, .335), (.160, .030, .455)]
HIND = [(.125, 1.02, -.78), (.180, .69, -.58), (.165, .345, -.97), (.165, .085, -.885), (.165, .030, -.765)]
EYE = V(.066, 1.246, 1.050)
BONES = {
    'hips': (None, (0, 1.10, -.72), (0, 1.09, -.95), .17), 'spine': ('hips', (0, 1.10, -.52), (0, 1.06, -.12), .19), 'chest': ('spine', (0, 1.06, -.02), (0, 1.00, .42), .23),
    'neck': ('chest', (0, 1.08, .50), (0, 1.18, .74), .16), 'head': ('neck', (0, 1.21, .82), (0, 1.17, 1.20), .095), 'jaw': ('head', (0, 1.125, .92), (0, 1.055, 1.15), .035),
    'lipL': ('head', (.050, 1.150, 1.10), (.040, 1.135, 1.19), .02), 'lipR': ('head', (-.050, 1.150, 1.10), (-.040, 1.135, 1.19), .02),
    'earL': ('head', (.100, 1.325, .87), (.130, 1.405, .85), .03), 'earR': ('head', (-.100, 1.325, .87), (-.130, 1.405, .85), .03),
    'tail1': ('hips', (0, 1.08, -1.04), (0, .86, -1.22), .045), 'tail2': ('tail1', (0, .86, -1.22), (0, .60, -1.30), .035), 'tail3': ('tail2', (0, .60, -1.30), (0, .36, -1.36), .03), 'tail4': ('tail3', (0, .36, -1.36), (0, .16, -1.44), .04),
}
for s, m in (('L', 1), ('R', -1)):
    f, h = [[(m * x, y, z) for x, y, z in q] for q in (FORE, HIND)]
    BONES |= {'scap' + s: ('chest', (m * .10, 1.16, .36), f[0], .10), 'arm' + s: ('scap' + s, f[0], f[1], .095), 'fore' + s: ('arm' + s, f[1], f[2], .062), 'wrist' + s: ('fore' + s, f[2], f[3], .05), 'fingers' + s: ('wrist' + s, f[3], f[4], .055),
              'thigh' + s: ('hips', h[0], h[1], .13), 'shin' + s: ('thigh' + s, h[1], h[2], .065), 'hock' + s: ('shin' + s, h[2], h[3], .042), 'toes' + s: ('hock' + s, h[3], h[4], .05)}

FLANK = ((.235, .98, -.14), (.16, .20, .30))
THIGH = ((-.21, .84, -.70), (.10, .17, .13))
CHEEK = ((.092, 1.150, 1.035), (.050, .044, .090))


def wound(p, w, k=.5):
    return np.linalg.norm((p - V(*w[0])) / V(*w[1]), axis=1) - 1 + (cloud(p * 9 + w[0][1] * 9) - .5) * k


def lean(p): return p[:, 2] + (1.2 - p[:, 1]) * .28


def ribs(p):
    near = (lean(p) + 2) % .108 - .054; ring = np.sqrt((p[:, 0] / .235) ** 2 + ((p[:, 1] - .99) / .285) ** 2)
    return np.maximum(np.sqrt(((ring - 1) * .25) ** 2 + near ** 2) - .0165 - .004 * cloud(p * 18), np.maximum(-p[:, 0], np.abs(p[:, 2] + .12) - .46))


def lips(p):
    """Height above the line between its lips."""
    along_ = p[:, 2] - .98
    return p[:, 1] - (1.108 - along_ * .10 - .030 * step(.0, .06, np.abs(p[:, 0]) - .035) * step(.16, .08, along_))


def mouth(p):
    return np.maximum.reduce([np.abs(lips(p) + .002) - .011 - .020 * step(1.02, 1.14, p[:, 2]) * 0, .955 - p[:, 2], np.abs(p[:, 0]) - .085])


def neck_mane(p):
    """How much mane is left there: all of it on its right, and patches on its left."""
    keep = step(.03, -.05, p[:, 0] + (cloud(p * 7 + 5) - .5) * .16); return np.maximum(keep, step(.62, .68, cloud(p * 6 + 55)) * .7)


def skull(p, m):
    d = egg(m, (0, 1.250, .895), (.112, .116, .165), 6); d = join(d, egg(m, (.070, 1.165, .925), (.058, .080, .085)), .05)                                # jowls
    d = join(d, cone(m, (0, 1.275, .97), (0, 1.212, 1.185), .056, .040), .035); d = join(d, egg(m, (.030, 1.160, 1.130), (.048, .046, .078), 6), .022)     # bridge, whisker pads
    d = join(d, egg(m, (.074, 1.205, 1.005), (.032, .022, .050)), .025); d = join(d, egg(m, (.058, 1.281, 1.030), (.034, .015, .032), -12), .016)               # cheekbone, brow
    d = d + .012 * step(1, .2, np.linalg.norm((m - V(.088, 1.245, .975)) / V(.03, .035, .045), axis=1)); d = d + .009 * step(.012, .002, m[:, 0]) * step(1.24, 1.28, p[:, 1]) * step(.96, 1.0, p[:, 2])
    nose = join(egg(m, (0, 1.198, 1.205), (.034, .019, .020)), egg(m, (.020, 1.190, 1.196), (.016, .015, .018)), .008); d = join(d, nose, .008)
    d = cut(d, egg(m, (.0165, 1.187, 1.219), (.0075, .0060, .013)), .003); d = cut(d, np.maximum.reduce([m[:, 0] - .0018, 1.128 - p[:, 1], p[:, 1] - 1.182, 1.17 - p[:, 2]]), .004)
    chin = join(cone(m, (.060, 1.105, .93), (.024, 1.062, 1.125), .040, .030), egg(m, (0, 1.060, 1.140), (.040, .034, .040)), .03); d = np.minimum(d, join(d, chin, .010))
    d = cut(d, mouth(p), .005); inside = egg(m, (0, 1.105, 1.05), (.050, .022, .110)); d = cut(d, inside, .008); d = np.minimum(d, join(egg(p, (0, 1.082, 1.04), (.030, .010, .085)), egg(p, (.004, 1.080, 1.11), (.024, .008, .030)), .02))        # tongue
    return cut(d, np.linalg.norm(m - EYE - V(.010, 0, .012), axis=1) - .0225, .006)


def ears(p, m):
    e = m - V(.103, 1.350, .865); face = V(.42, .05, .90); face /= np.linalg.norm(face); out = np.cross(V(0, 1, 0), face); u, w = e @ out, e @ face; v = e[:, 1]
    d = np.maximum(np.hypot(u / .056, v / .062) * .056 - .056, np.abs(w + .35 * (u * u + v * v) / .06) - .0085); torn = np.minimum(np.hypot(u - .030, v - .050) - .026, np.maximum(np.abs(u + .012 + v * .3) - .006, .012 - v)); return np.where(p[:, 0] > 0, np.maximum(d, -torn), d)


def leg(m, q, r, paw):
    d = cone(m, q[1], q[2], r[1], r[2])
    d = join(join(cone(m, q[0], q[1], r[0], r[1] * 1.15), d, .04), cone(m, q[2], q[3], r[2], r[3]), .02); x, z = q[4][0], q[4][2]
    d = join(d, egg(m, (x, .055, z - .055), (.056, .046, .072)), .025)
    for tx, tz in ((-.040, -.012), (-.014, .012), (.014, .012), (.040, -.012)): d = join(d, egg(m, (x + tx, .036, z + tz), (.0185, .029, .034)), .008)
    return np.maximum(d, .002 - m[:, 1])


def hide(p, fine=True):
    m = mirrored(p)
    d = egg(m, (0, 1.00, .20), (.210, .275, .40), -6); d = join(d, egg(m, (0, 1.02, -.22), (.195, .235, .36), 6), .10); d = join(d, egg(m, (0, 1.10, -.52), (.120, .125, .32), 6), .12); d = join(d, egg(m, (.06, 1.07, -.82), (.115, .150, .23), 10), .10)
    d = join(d, cone(m, (0, 1.235, .32), (0, 1.185, -.75), .055, .055), .08); d = join(d, egg(m, (.085, 1.235, .36), (.035, .055, .09)), .06)                                    # spine and shoulder blades
    d = join(d, cone(m, (0, 1.04, .42), (0, 1.20, .83), .185, .120), .10); d = join(d, cone(m, (0, .86, .46), (0, 1.08, .80), .10, .07), .08)
    d = join(d, join(egg(m, (.135, .93, .44), (.075, .16, .13), 25), leg(m, FORE, (.095, .066, .046, .043), 0), .05), .06)
    d = join(d, join(join(egg(m, (.135, .90, -.70), (.085, .21, .17), -14), egg(m, (.175, .70, -.57), (.06, .07, .065)), .05), leg(m, HIND, (.12, .068, .040, .036), 0), .05), .06)
    d = join(d, cone(m, HIND[2], (.165, .40, -1.00), .036, .026), .02)
    tail = np.minimum.reduce([cone(m, (0, 1.10, -1.00), (0, .86, -1.22), .046, .032), cone(m, (0, .86, -1.22), (0, .60, -1.30), .032, .025), cone(m, (0, .60, -1.30), (0, .36, -1.36), .025, .020), cone(m, (0, .36, -1.36), (0, .20, -1.42), .024, .034)]); d = join(d, tail, .03)
    mane = join(egg(p, (-.02, 1.13, .58), (.25, .30, .25), -20), egg(p, (-.02, 1.22, .80), (.185, .185, .12)), .08); k = neck_mane(p); d = np.where(k > .02, join(d, mane + (1 - k) * .12 + .018 * np.sin(p[:, 1] * 60 + 8 * cloud(p * 6)), .03), d)
    d = join(d, skull(p, m), .035); d = np.minimum(d, join(d, ears(p, m), .012))
    if fine:
        side = step(.09, .16, m[:, 0]) * step(.76, .86, p[:, 1]) * step(1.22, 1.14, p[:, 1]) * step(-.60, -.45, p[:, 2]) * step(.36, .22, p[:, 2]); d = d - side * np.cos((lean(p) + 2 - .054) / .108 * 2 * math.pi) * .011
        ridge = np.exp(-(m[:, 0] / .026) ** 2) * step(1.16, 1.22, p[:, 1]) * step(.40, .30, p[:, 2]); d = d - ridge * (.006 + .008 * np.cos(p[:, 2] / .075 * 2 * math.pi)); d = d - (cloud(p * 8) - .5) * .014
        # Wrinkles up its nose, and claw marks right across it.
        nose = step(1.03, 1.08, p[:, 2]) * step(1.17, 1.20, p[:, 1]) * step(1.19, 1.17, p[:, 2]); d = d + .0022 * nose * np.sin(p[:, 2] * 420 + m[:, 0] * 260)
        for i in range(3): d = d + .0050 * scar(p, i)
    return d


def scar(p, i): return step(.0050, .0012, np.abs((p[:, 0] - .012 + i * .021) + (p[:, 2] - 1.10) * .42)) * step(1.02, 1.05, p[:, 2] + i * .012) * step(1.185, 1.165, p[:, 2] + i * .010) * step(1.15, 1.17, p[:, 1])


def body_m(p, fine=True):
    d = hide(p, fine)
    if not fine: return d
    f = wound(p, FLANK); d = cut(d, np.maximum(f * .15, -egg(mirrored(p), (0, .98, -.10), (.195, .235, .50))), .010); d = np.where(f < .3, np.minimum(d, np.maximum(ribs(p), (f - .14) * .15)), d)
    k = step(.14, -.2, wound(p, THIGH)); d = d + k * .026 - k * .004 * np.cos((p[:, 1] + p[:, 2] * .4) * 240)
    return d + .010 * step(.12, -.2, wound(p, CHEEK))


def body(p, fine=True):
    q = (p * S).astype(np.float32); return (body_m(q, fine) / S).astype(np.float32)


def paint(p, n, coat, detail=True):
    g = p; p = p * S; o = np.zeros((len(p), 3), np.float32); m = mirrored(p); big, small, tiny = cloud(p * 2.1 + 3), cloud(p * 11), cloud(p * 40 + 2); hair = strands(g, 1.15) if detail else np.full(len(p), .5, np.float32); height = p[:, 1] + (big - .5) * .2
    c = mix(V(.205, .118, .050) + o, V(.115, .066, .030), step(1.10, 1.24, height)); c = mix(c, V(.31, .225, .135), np.clip(step(.86, .72, height) * step(.16, .05, m[:, 0]) + step(1.15, 1.11, p[:, 1]) * step(1.05, 1.10, p[:, 2]) + step(.60, .30, height) * .35, 0, 1))
    k = neck_mane(p) * step(.36, .46, p[:, 2] + (small - .5) * .1) * step(.98, .90, p[:, 2]) * step(.72, .82, p[:, 1]); c = mix(c, mix(V(.052, .024, .011) + o, V(.150, .075, .028), step(.72, .86, p[:, 2])) * (.5 + small)[:, None], k); c = mix(c, V(.035, .018, .010) + o, step(.36, .26, p[:, 1]) * step(-1.3, -1.34, p[:, 2]))
    c = c * (.35 + 1.2 * hair)[:, None] * (.7 + .6 * small)[:, None]; rough, h = .84 - hair * .12, hair * .0026
    # Cream under its eyes, black rims, whisker spots.
    e = np.linalg.norm((m - EYE) * V(1, 1, 1), axis=1); c = mix(c, V(.34, .26, .17) * (.4 + hair)[:, None], step(.050, .035, e) * step(1.250, 1.235, p[:, 1]) * .8); rim = step(.034, .027, e); c = mix(c, V(.016, .010, .009) + o, rim); rough = rough - .35 * rim
    for i in range(4): c = mix(c, V(.02, .013, .010) + o, step(.0042, .0025, np.abs(p[:, 1] - 1.176 + i * .0125 + (p[:, 2] - 1.13) * .1)) * step(.3, .5, np.sin(p[:, 2] * 330 + i)) * step(.028, .036, m[:, 0]) * step(1.09, 1.11, p[:, 2]) * step(1.19, 1.17, p[:, 2]) * .8)
    # Mange: grey wet skin with sores, most of all where its mane was.
    b = np.maximum(step(.58, .63, cloud(p * 2.9 + 40)), step(.10, .02, k) * step(.34, .46, p[:, 2]) * step(1.0, .94, p[:, 2]) * step(.0, .05, p[:, 0]) * step(.40, .52, cloud(p * 5 + 9) + .12)) * (.75 + .25 * step(.35, .6, 1 - hair)); skin = V(.150, .100, .082) * (.45 + .8 * small)[:, None]; vein = 1 - step(0, .035, np.abs(cloud(p * 6 + 21) - .5)); skin = skin * (1 - vein[:, None] * V(.55, .6, .35)); sore = step(.54, .64, cloud(p * 11 + 60)); skin = mix(skin, V(.085, .010, .008) * (.4 + small)[:, None], sore); skin = mix(skin, V(.075, .058, .034), step(.62, .7, tiny) * .5)
    c = mix(c, skin, b); rough = rough * (1 - b) + (.54 - sore * .25) * b; h = h * (1 - b * .85) + (tiny - .5) * .0022 * b
    if detail:
        nose = step(.040, .032, np.linalg.norm((p - V(0, 1.196, 1.212)) * V(1, 1.5, 1.3), axis=1)); c = mix(c, mix(V(.085, .030, .026) + o, V(.02, .014, .014), step(.45, .6, small)), nose); rough = rough * (1 - nose) + .22 * nose
        l = lips(p); lip = step(.022, .012, np.abs(l + .002)) * step(.95, .97, p[:, 2]) * step(.10, .08, m[:, 0]); c = mix(c, V(.022, .012, .013) + o, lip); gum = step(.004, -.001, mouth(p)) * step(.95, .96, p[:, 2]); inner = np.maximum(gum, step(.004, -.001, egg(m, (0, 1.105, 1.05), (.050, .022, .110))) * step(.96, .98, p[:, 2])); c = mix(c, mix(V(.21, .045, .042) + o, V(.045, .020, .024), step(.45, .62, small)) * (.5 + small)[:, None], inner); rough = np.where(np.maximum(lip, inner) > .5, .17, rough)
        t_ = step(.013, .008, np.abs(p[:, 1] - 1.086)) * step(.034, .028, m[:, 0]) * inner; c = mix(c, V(.24, .085, .085) * (.5 + tiny)[:, None], t_)
        for i in range(3): r_ = scar(p, i); c = mix(c, mix(V(.26, .035, .028) + o, V(.10, .008, .007), step(.4, .6, tiny)), r_); rough = rough - .4 * r_
        for w in (FLANK, THIGH, CHEEK):
            q_ = wound(p, w); inn, edge = step(.12, -.02, q_), step(.42, .10, q_); meat = V(.150, .014, .010) * (.3 + 1.1 * cloud(p * V(24, 60, 24)))[:, None]; meat = mix(meat, V(.24, .15, .09), step(.6, .72, noise(p * V(30, 60, 14))) * .4)
            if w is FLANK: deep = step(.0, .055, -hide(p, False)); rb = step(.008, .001, ribs(p)); meat = mix(meat * (1 - deep[:, None] * .85), V(.37, .27, .165) * (.4 + .8 * small)[:, None], rb)
            c = mix(c, V(.060, .006, .005) + o, edge * .9); c = mix(c, meat, inn); rough = np.where(inn > .5, .26, rough - .3 * edge); h = h * (1 - inn)
        fed = step(.20, .05, np.linalg.norm((p - V(0, 1.04, 1.12)) * V(1.2, np.where(1, .8, 1), 1), axis=1) + (small - .5) * .14); fed = np.maximum(fed, step(.34, .08, np.linalg.norm((p - V(0, .84, .56)) * V(1.2, .8, 1), axis=1) + (small - .5) * .26) * .8); fed = np.maximum(fed, step(.30, .05, p[:, 1] + (small - .5) * .25) * step(.1, .2, p[:, 2]) * .85)
        run = step(.62, .5, noise(np.stack([p[:, 2] * 26, p[:, 1] * 1.6, p[:, 0] * 4], 1)) + np.clip((.86 - p[:, 1]) * .8, 0, 1)) * step(.08, .14, p[:, 0]) * step(.34, .22, np.abs(p[:, 2] + .14)) * step(.96, .86, p[:, 1]); fed = np.maximum(fed, run * .9) * (1 - step(.12, -.02, wound(p, FLANK))) * (1 - inner) * (1 - nose)
        c = mix(c, V(.060, .0048, .0036) * (.35 + .9 * hair)[:, None], fed * .88); rough = rough - fed * .32
    return np.clip(c, 0, 1), np.clip(rough, .10, 1), h / S


def ray(at, way, reach=.7):
    """Where a line from inside of it comes out."""
    t = np.linspace(0, reach, 260, dtype=np.float32); d = hide(V(*at) + t[:, None] * V(*way), False); out = np.nonzero(d < 0)[0]; return V(*at) + V(*way) * float(t[out.max()] if len(out) else 0)


def hard_parts():
    out = []; fang = lambda bone, at, way, long, r, lean_: out.append((bone, (g := B.fang(at, way, long, r, lean_)), tones(g, (.22, .10, .04), (.60, .50, .30), 7)))
    for m in (1, -1):
        fang('head', (m * .033, 1.128, 1.158), 1, .066, .0125, (-m * .002, -.012)); fang('jaw', (m * .027, 1.082, 1.150), -1, .050, .0110, (m * .002, -.010))
        for i in range(3): fang('head', (m * (.005 + i * .0085), 1.126, 1.180 - i * .004), 1, .015, .0040, (0, 0)); fang('jaw', (m * (.004 + i * .0075), 1.078, 1.164 - i * .003), -1, .013, .0036, (0, 0))
        for i in range(4): z = 1.110 - i * .034; fang('head', (m * (.043 + i * .004), 1.124, z), 1, .022 + .010 * (i == 1), .0100, (0, -.002)); fang('jaw', (m * (.036 + i * .005), 1.086, z - .012), -1, .020 + .006 * (i == 1), .0090, (0, 0))
        X = 'L' if m > 0 else 'R'
        for q, bone in ((FORE, 'fingers' + X), (HIND, 'toes' + X)):
            x, z = q[4][0], q[4][2]
            for tx, tz in ((-.040, -.012), (-.014, .012), (.014, .012), (.040, -.012)): g = B.horn([(m * (x + tx), .044, z + tz + .022), (m * (x + tx), .040, z + tz + .044), (m * (x + tx), .010, z + tz + .058)], [.0085, .0070, .0008], 6, 0); out.append((bone, g, tones(g, (.03, .025, .022), (.16, .13, .10), 6)))
        for i in range(11):  # whiskers
            a = rng.uniform(-.5, .5); y = 1.142 + (i % 4) * .0125; z = 1.125 + (i // 4) * .015; o = V(m * .072, y, z); w = V(m * .85, .1 + a * .4, -.25 + a * .3); long = rng.uniform(.07, .15); g = B.horn([o, o + w * long * .5, o + w * long + V(0, -.02, 0)], [.0008, .0007, .0002], 3, 0); out.append(('lip' + X, g, tones(g, (.5, .47, .4), (.7, .67, .6), 3)))
    for i in range(6):  # spit
        x, z = rng.uniform(-.035, .035), rng.uniform(1.04, 1.15); g = B.string((x, 1.118, z), (x + rng.uniform(-.006, .006), 1.084, z - .006), .0016, 0); out.append(('jaw' if i % 2 else 'head', g, tones(g, (.45, .38, .32), (.45, .38, .32), 5)))
    n = 0
    while n < 760:  # its mane, from the chest up to between its ears
        t = rng.random() ** .85; a = rng.uniform(-math.pi, math.pi); ax = V(0, 1.00 + .24 * t, .42 + .47 * t); f = V(0, .45, .89); u = np.cross(f, V(1, 0, 0)); o = V(math.sin(a), 0, 0) + u * -math.cos(a); o /= np.linalg.norm(o); at = ray(ax, o)
        if at[2] > .955 or (at[1] < .80) or neck_mane(at[None])[0] < rng.uniform(.25, .9): continue
        n += 1; way = o * .55 + V(0, -.35 - .3 * abs(math.sin(a)), -.62 + .25 * (t < .3)) + rng.normal(0, .16, 3); way /= np.linalg.norm(way); long = rng.uniform(.13, .24) * (1.25 if at[1] < 1.0 else 1); dark = rng.random() * .6 + (1 - t) * .5; tone = V(.30, .155, .062) * (1 - dark) + V(.050, .025, .013) * dark; g, c = B.lock(rng, at - o * .012, way.astype(np.float32), o.astype(np.float32), long, rng.uniform(.045, .075), rng.uniform(-.8, .8), tone * rng.uniform(.8, 1.5) * 1.9); bone = 'chest' if at[2] < .50 else 'neck' if at[2] < .78 else 'head'; out.append((bone, g, c))
    for i in range(46):  # the tuft of its tail
        a = rng.uniform(0, 6.28); o = V(math.cos(a), 0, math.sin(a)); g, c = B.lock(rng, V(0, .30, -1.38) + o * .02, (o * .3 + V(0, -1, -.2)).astype(np.float32), o, rng.uniform(.10, .17), .05, rng.uniform(-.8, .8), V(.05, .026, .014) * 2); out.append(('tail4', g, c))
    for i in range(12):
        a = i / 12 * 6.28; (cx, cy, cz), (_, ry, rz) = FLANK; at = ray((0, cy + ry * .92 * math.sin(a), cz + rz * .92 * math.cos(a)), (1, 0, 0), .4); g = B.string(at - V(.012, 0, 0), at + V(rng.uniform(0, .015), -rng.uniform(.05, .15), 0), .010, -.02); out.append(('spine', g, tones(g, B.MEAT, B.HUNG, 5)))
    return out


def hold(d, co, names):
    p = co * S; i = names.index; m = np.abs(p[:, 0]); front = (p[:, 2] > .955) & (p[:, 1] > .98) & (m < .11); up = lips(p) > -.002
    for n in ('lipL', 'lipR', 'jaw', 'earL', 'earR'): d[:, i(n)] += .30
    d[front & ~up, i('jaw')] -= .30; d[front & ~up, i('head')] += .25; d[front & up, i('jaw')] += .3
    pad = front & up & (p[:, 1] < 1.172) & (p[:, 2] > 1.03) & (m > .012)
    for n, s in (('lipL', 1), ('lipR', -1)): d[pad & (p[:, 0] * s > 0), i(n)] -= .315
    ear = ears(p, mirrored(p)) < .012; ear &= p[:, 1] > 1.335
    for n, s in (('earL', 1), ('earR', -1)): d[ear & (p[:, 0] * s > 0), i(n)] -= .34


if __name__ == '__main__':
    small = lambda v: tuple(float(x) / S for x in v)
    D.main('lion', BONES={n: (p, small(a), small(b), r / S) for n, (p, a, b, r) in BONES.items()}, COATS={'coat1': None}, body=body, body_plain=lambda p: body(p, False), paint=paint, hard_parts=hard_parts, tufts=lambda *_: [], hold=hold,
           BOX=(.0036, V(-.36, -.02, -1.52) / S, V(.36, 1.52, 1.27) / S), ZOOM=(lambda co: (co[:, 2] * S > .93) & (co[:, 1] * S > .98), 2.2), TRIS=26000, SIZE=2048, BLEND=.020, delicate=lambda co: (co[:, 2] * S > .90) & (co[:, 1] * S > .98) | (wound(co * S, FLANK) < .3))
