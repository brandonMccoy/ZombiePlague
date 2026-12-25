"""Sculpts the undead stag out of code: a starved red deer with a torn flank, lips gone on one side, and blood on its antlers.

    blender --background --python art/deer.py

The steps are those of dog.py, with a body, paint and bones of its own. Writes src/assets/models/deer/.
"""
import math, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import dog as D
from dog import V, cloud, cone, cut, egg, join, noise, step, strands, tooth

BONES = {
    'hips': (None, (0, .98, -.52), (0, .98, -.70), .13),
    'spine': ('hips', (0, 1.0, -.38), (0, .97, -.12), .15),
    'chest': ('spine', (0, .97, -.05), (0, .93, .30), .19),
    'neck': ('chest', (0, 1.0, .36), (0, 1.19, .50), .10),
    'nape': ('neck', (0, 1.21, .515), (0, 1.40, .61), .08),
    'head': ('nape', (0, 1.44, .655), (0, 1.37, .95), .06),
    'jaw': ('head', (0, 1.395, .73), (0, 1.32, .92), .022),
    'tail': ('hips', (0, 1.03, -.72), (0, .87, -.81), .03),
}
for s, m in (('L', 1), ('R', -1)):
    BONES |= {
        'scap' + s: ('chest', (m * .07, 1.08, .22), (m * .11, .84, .38), .07),
        'arm' + s: ('scap' + s, (m * .11, .84, .38), (m * .118, .70, .235), .07),
        'fore' + s: ('arm' + s, (m * .118, .70, .235), (m * .107, .40, .262), .045),
        'wrist' + s: ('fore' + s, (m * .107, .40, .262), (m * .105, .13, .268), .024),
        'fingers' + s: ('wrist' + s, (m * .105, .13, .268), (m * .105, .03, .33), .026),
        'thigh' + s: ('hips', (m * .09, .95, -.55), (m * .13, .69, -.42), .10),
        'shin' + s: ('thigh' + s, (m * .13, .69, -.42), (m * .115, .42, -.70), .05),
        'hock' + s: ('shin' + s, (m * .115, .42, -.70), (m * .11, .13, -.642), .026),
        'toes' + s: ('hock' + s, (m * .11, .13, -.642), (m * .11, .03, -.58), .026),
    }

FLANK, CHEEK = (.155, .97, -.08), (-.04, 1.375, .86)


def flank(p):
    q = (p - V(*FLANK)) / V(.1, .13, .185)
    return np.linalg.norm(q, axis=1) - 1 + (cloud(p * 17) - .5) * .55


def cheek(p):
    q = (p - V(*CHEEK)) / V(.04, .036, .085)
    return np.linalg.norm(q, axis=1) - 1 + (cloud(p * 42 + 7) - .5) * .5


def lean(p):
    """Where along the ribs a spot is. They slant back as they go down."""
    return p[:, 2] + (1.1 - p[:, 1]) * .3


def bones_bare(p):
    near = (lean(p) + .4) % .066 - .033
    ring = np.sqrt((p[:, 0] / .142) ** 2 + ((p[:, 1] - .945) / .19) ** 2)
    d = np.sqrt(((ring - 1) * .15) ** 2 + near ** 2) - .0125
    return np.maximum(d, np.maximum(-p[:, 0], np.abs(p[:, 2] + .08) - .32))


def mouth(p):
    along = p[:, 2] - .78
    top = p[:, 1] - (1.374 - along * .24)
    low = (1.370 - along * .34) - p[:, 1]
    return np.maximum.reduce([top, low, -along, np.abs(p[:, 0]) - .08])


def body(p, fine=True):
    m = np.stack([np.abs(p[:, 0]), p[:, 1], p[:, 2]], 1)
    d = egg(m, (0, .925, .15), (.150, .225, .29), -8)
    d = join(d, egg(m, (0, .955, -.1), (.150, .195, .27), 8), .07)
    d = join(d, egg(m, (0, 1.0, -.36), (.092, .105, .24), 6), .08)                       # starved belly
    d = join(d, cone(m, (0, 1.105, .2), (0, 1.075, -.5), .042, .042), .06)
    d = join(d, egg(m, (.05, 1.0, -.57), (.078, .11, .165), 12), .07)
    d = join(d, egg(m, (.07, 1.07, -.50), (.018, .02, .042)), .035)
    d = join(d, cone(m, (0, .77, .37), (0, .74, .1), .045, .04), .08)
    d = join(d, cone(m, (0, 1.0, .30), (0, 1.40, .625), .125, .07), .08)                  # neck
    d = join(d, cone(m, (0, .88, .38), (0, 1.26, .625), .07, .048), .07)
    # Front legs.
    d = join(d, cone(m, (.07, 1.08, .21), (.108, .86, .37), .05, .066), .06)
    d = join(d, egg(m, (.108, .83, .28), (.045, .1, .085), 30), .05)
    leg = join(cone(m, (.11, .83, .375), (.118, .72, .235), .062, .046), cone(m, (.118, .715, .215), (.118, .74, .19), .026, .017), .03)
    leg = join(leg, cone(m, (.118, .70, .235), (.108, .42, .262), .042, .024), .03)
    leg = join(leg, egg(m, (.107, .40, .265), (.028, .037, .031)), .016)
    leg = join(leg, cone(m, (.107, .38, .262), (.105, .15, .268), .0205, .019), .016)
    leg = join(leg, egg(m, (.105, .13, .267), (.023, .026, .027)), .014)
    leg = join(leg, cone(m, (.105, .12, .27), (.105, .068, .298), .0195, .021), .012)
    d = join(d, leg, .04)
    # Hind legs.
    leg = join(cone(m, (.085, .94, -.55), (.125, .70, -.43), .115, .068), egg(m, (.1, .85, -.63), (.052, .14, .08), -18), .06)
    leg = join(leg, egg(m, (.13, .69, -.405), (.045, .05, .045)), .035)
    leg = join(leg, cone(m, (.129, .67, -.45), (.118, .47, -.655), .055, .031), .04)
    leg = join(leg, cone(m, (.118, .47, -.655), (.115, .42, -.70), .028, .025), .02)
    leg = join(leg, cone(m, (.122, .56, -.66), (.115, .43, -.73), .010, .014), .02)
    leg = join(leg, egg(m, (.115, .43, -.722), (.021, .032, .021)), .016)
    leg = join(leg, cone(m, (.115, .41, -.703), (.11, .16, -.648), .0225, .020), .016)
    leg = join(leg, egg(m, (.11, .13, -.645), (.024, .027, .028)), .014)
    leg = join(leg, cone(m, (.11, .12, -.642), (.11, .068, -.612), .020, .021), .012)
    d = join(d, leg, .045)
    # Cloven hooves and the small claws behind them.
    for x, z in ((.105, .30), (.11, -.61)):
        hoof = np.minimum(cone(m, (x + .014, .062, z), (x + .017, .016, z + .036), .0175, .0165), cone(m, (x - .014, .062, z), (x - .017, .016, z + .036), .0175, .0165))
        d = join(d, np.maximum(hoof, .002 - m[:, 1]), .006)
        d = join(d, cone(m, (x + .013, .105, z - .055), (x + .015, .085, z - .06), .009, .006), .008)
        d = join(d, cone(m, (x - .013, .105, z - .055), (x - .015, .085, z - .06), .009, .006), .008)
    d = join(d, cone(m, (0, 1.03, -.70), (0, .87, -.81), .034, .017), .03)
    # Head.
    h = egg(m, (0, 1.465, .705), (.066, .068, .1), 14)
    h = join(h, cone(m, (0, 1.448, .76), (0, 1.372, .955), .055, .036), .04)
    h = join(h, cone(m, (.026, 1.40, .78), (.018, 1.362, .94), .032, .022), .02)
    h = join(h, egg(m, (.05, 1.485, .765), (.018, .013, .028)), .02)
    h = join(h, egg(m, (.045, 1.42, .71), (.03, .045, .05)), .03)
    h = join(h, egg(m, (0, 1.366, .982), (.029, .027, .021)), .014)
    h = join(h, cone(m, (.036, 1.50, .68), (.043, 1.54, .662), .02, .021), .02)            # stumps the antlers grow from
    d = join(d, h, .05)
    jaw = join(cone(m, (.034, 1.385, .73), (.013, 1.32, .915), .021, .0145), cone(m, (0, 1.365, .77), (0, 1.318, .925), .022, .0145), .025)
    d = np.minimum(d, join(d, jaw, .018))
    d = cut(d, mouth(p), .006)
    # A tongue that hangs out of the side.
    d = np.minimum(d, cone(p, (-.004, 1.352, .85), (-.022, 1.318, .955), .014, .0125))
    d = np.minimum(d, cone(p, (-.022, 1.318, .955), (-.034, 1.262, .965), .0125, .009))
    d = cut(d, egg(m, (.0555, 1.462, .772), (.017, .0155, .017)), .006)
    d = cut(d, egg(m, (.0165, 1.373, .994), (.0065, .006, .009)), .004)
    # Ears stand out to the sides. The right one is torn.
    e = m - V(.055, 1.505, .645)
    face = V(.25, -.15, .95); face = face / np.linalg.norm(face)
    e = e + (e @ face)[:, None] * face * 1.6
    ear = np.minimum(cone(e, (0, 0, 0), (.075, .032, -.012), .016, .033), cone(e, (.075, .032, -.012), (.150, .055, -.028), .033, .006)) * .45
    ear = cut(ear, egg(e - V(.078, .03, .034), (0, 0, 0), (.055, .024, .022)), .004)
    ear = np.where(p[:, 0] < 0, np.maximum(ear, (-p[:, 0] - .135 - (cloud(p * 50) - .5) * .07) * .7), ear)
    d = join(d, ear, .014)
    if fine:
        side = step(.05, .11, m[:, 0]) * step(.76, .84, p[:, 1]) * step(1.10, 1.03, p[:, 1]) * step(-.36, -.26, p[:, 2]) * step(.2, .1, p[:, 2])
        d = d - side * (np.cos((lean(p) + .4 - .033) / .066 * 2 * math.pi) * .0075 - .001)
        ridge = np.exp(-(m[:, 0] / .017) ** 2) * step(1.03, 1.08, p[:, 1]) * step(.28, .18, p[:, 2]) * step(-.62, -.54, p[:, 2])
        d = d - ridge * (.004 + .005 * np.cos(p[:, 2] / .05 * 2 * math.pi))
        d = d - (cloud(p * 14) - .5) * .010
        f = flank(p)
        d = cut(d, np.maximum(f * .09, -egg(m, (0, .945, .0), (.124, .172, .36))), .008)
        d = np.where(f < .25, np.minimum(d, np.maximum(bones_bare(p), (f - .12) * .09)), d)
        d = d + step(.15, -.3, cheek(p)) * .008
    return d


COATS = {
    'coat1': (V(.030, .017, .009), V(.088, .047, .022), V(.150, .110, .070)),
    'coat2': (V(.026, .021, .017), V(.054, .042, .031), V(.105, .090, .070)),
}


def bald(p):
    return step(.56, .62, cloud(p * 5.4 + 40))


def paint(p, n, coat, detail=True):
    back, side, pale = COATS[coat]
    m = np.abs(p[:, 0])
    big, small, tiny = cloud(p * 4 + 3), cloud(p * 21), cloud(p * 75 + 2)
    # The hair runs as on the dog, whose body this one is laid over.
    hair = strands(p * V(.62, .62, .62), 1.35) if detail else np.full(len(p), .5, np.float32)
    height = p[:, 1] + (big - .5) * .2
    dark = np.clip(step(1.0, 1.1, height) * step(.4, .2, p[:, 2]) + step(.62, .3, height) * .8, 0, 1)[:, None]
    low = np.clip(step(.86, .76, height) * step(.6, .7, p[:, 1]) * step(.1, .04, m) + step(-.66, -.72, p[:, 2]) * step(.8, .86, p[:, 1]) * .9, 0, 1)[:, None]
    mane = (step(.3, .42, p[:, 2]) * step(.95, 1.05, p[:, 1]) * step(1.36, 1.2, p[:, 1]))[:, None] * .7
    c = side * (1 - dark) + back * dark
    c = c * (1 - mane) + back * 1.2 * mane
    c = c * (1 - low) + pale * low
    ring = step(.05, .03, np.linalg.norm(np.stack([m, p[:, 1], p[:, 2]], 1) - V(.0555, 1.462, .775), axis=1))[:, None] * .5
    c = c * (1 - ring) + pale * .8 * ring
    c = c * (.35 + 1.15 * hair)[:, None] * (.65 + .7 * small)[:, None]
    rough, h = .86 - hair * .12, hair * .0026
    dirt = np.clip(step(.5, .7, small * .5 + big * .5 + step(.5, .05, p[:, 1]) * .28), 0, 1)[:, None] * .6
    c = c * (1 - dirt) + V(.032, .026, .018) * dirt
    # Mange and rot.
    b = bald(p) * (.75 + .25 * step(.35, .6, 1 - hair))
    skin = V(.100, .072, .062) * (.5 + .85 * small)[:, None]
    vein = 1 - step(0, .03, np.abs(cloud(p * 10 + 21) - .5))
    skin = skin * (1 - vein[:, None] * V(.5, .55, .35))
    sore = step(.55, .65, cloud(p * 19 + 60))[:, None]
    skin = skin * (1 - sore) + V(.062, .009, .007) * (.4 + small)[:, None] * sore
    crust = step(.62, .7, tiny)[:, None] * .5
    skin = skin * (1 - crust) + V(.05, .04, .026) * crust
    c = c * (1 - b[:, None]) + skin * b[:, None]
    rough = rough * (1 - b) + (.6 - sore[:, 0] * .25) * b
    h = h * (1 - b * .85) + (tiny - .5) * .0022 * b - b * .002
    # Hooves, nose, eyelids, stumps.
    hoof = step(.082, .068, p[:, 1])
    nose = step(.036, .026, np.linalg.norm((p - V(0, 1.366, .99)) * V(1, 1.1, 1), axis=1))
    lid = step(.027, .019, np.linalg.norm(np.stack([m, p[:, 1], p[:, 2]], 1) - V(.0555, 1.462, .77), axis=1))
    for w, col, r in ((hoof, V(.020, .016, .013), .45), (nose, V(.012, .011, .011), .3), (lid, V(.03, .009, .008), .4)):
        c = c * (1 - w[:, None]) + col * (.6 + .8 * small)[:, None] * w[:, None]
        rough = rough * (1 - w) + r * w
    within = step(.004, -.001, mouth(p)) * step(.78, .80, p[:, 2])
    tongue = step(1.33, 1.30, p[:, 1]) * step(.945, .955, p[:, 2]) * step(1.2, 1.24, p[:, 1])
    meat = V(.115, .010, .008) * (.35 + 1.1 * cloud(p * V(40, 100, 40)))[:, None]
    for w, col, r in ((within, V(.11, .02, .017) * (.45 + small)[:, None], .25), (tongue, V(.10, .035, .04) * (.5 + small)[:, None], .3), (step(.12, -.05, cheek(p)), meat, .28)):
        c = c * (1 - w[:, None]) + col * w[:, None]
        rough = rough * (1 - w) + r * w
    f = flank(p)
    rim, hole = step(.45, .12, f), step(.13, .05, f)
    deep = step(.0, .03, -body(p, False)) if detail else np.zeros(len(p))
    rib = step(.004, .0005, bones_bare(p))
    gore = meat * (1 - deep[:, None] * .8)
    gore = gore * (1 - rib[:, None]) + V(.25, .17, .095) * (.45 + .7 * small)[:, None] * rib[:, None]
    gore = gore * (1 - step(.5, .62, small)[:, None] * .5 * V(.4, 1, 1))
    c = c * (1 - rim[:, None] * .9) + V(.05, .005, .004) * rim[:, None] * .9
    c = c * (1 - hole[:, None]) + gore * hole[:, None]
    rough = rough * (1 - rim) + (.33 + rib * .15) * rim
    h = h * (1 - rim) + tiny * .0025 * rim
    # Blood: down its chin and chest, over its brow from the antlers, on its front hooves, and run from the flank.
    v = p - V(0, 1.33, .92)
    fed = step(.3, .05, np.linalg.norm(v * V(1.3, 1, 1) * np.where(v[:, 1:2] < 0, .62, 1.9), axis=1) + (small - .5) * .2)
    fed = np.maximum(fed, step(.26, .06, np.linalg.norm((p - V(0, .88, .42)) * V(1.3, .7, 1.2), axis=1) + (small - .5) * .24) * .85)
    fed = np.maximum(fed, step(.14, .03, np.linalg.norm(np.stack([m, p[:, 1], p[:, 2]], 1) - V(.04, 1.52, .68), axis=1) + (small - .5) * .12))
    fed = np.maximum(fed, step(.42, .06, p[:, 1] + (small - .5) * .3) * step(.05, .15, p[:, 2]) * .9)
    run = step(.62, .5, noise(np.stack([p[:, 2] * 48, p[:, 1] * 2.6, p[:, 0] * 5], 1)) + np.clip((.88 - p[:, 1]) * 1., 0, 1)) * step(.03, .08, p[:, 0]) * step(.2, .13, np.abs(p[:, 2] + .08)) * step(.98, .88, p[:, 1])
    fed = np.maximum(np.maximum(fed, run * .9), step(.64, .7, cloud(p * 7 + 90)) * .8) * (1 - hole) * (1 - within)
    c = c * (1 - fed[:, None] * .9) + V(.045, .0042, .003) * (.35 + .9 * hair)[:, None] * fed[:, None] * .9
    rough = rough - fed * .28
    return np.clip(c, 0, 1), np.clip(rough, .12, 1), h


def tube(points, radii, blood):
    """An antler or one of its points, along a smooth curve. `blood` runs from 0 at its root to this at its tip."""
    P, n = np.array(points, np.float32), 4 * (len(points) - 1) + 1
    at = np.linspace(0, len(P) - 1, n)
    i = np.minimum(at.astype(int), len(P) - 2)
    t = (at - i)[:, None]
    a, b, c, d = P[np.maximum(i - 1, 0)], P[i], P[i + 1], P[np.minimum(i + 2, len(P) - 1)]
    mid = .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t ** 2 + (3 * b - a - 3 * c + d) * t ** 3)
    r = np.interp(at, np.linspace(0, len(P) - 1, len(radii)), radii)
    way = np.gradient(mid, axis=0); way /= np.linalg.norm(way, axis=1, keepdims=True)
    pts, nor, uv, tone, faces, K = [], [], [], [], [], 6
    x = (D.TUFTS * 96 + 55) / D.SIZE
    bone, dark, red = V(1.0, 1.0, 1.0), V(.30, .24, .20), V(.12, .012, .010)
    for k in range(n):
        s = np.cross(way[k], V(.1, .2, 1)); s /= np.linalg.norm(s); u = np.cross(way[k], s)
        far = k / (n - 1)
        for j in range(K):
            w = 2 * math.pi * j / K + k * .35
            out = s * math.cos(w) + u * math.sin(w)
            # Beaded near the root, smooth at the tip.
            pts.append(mid[k] + out * r[k] * (1 + .16 * math.sin(j * 5 + k * 2.4) * (1 - far))); nor.append(out); uv.append((x, D.BODY + .025))
            wet = np.clip((far - .35) * 1.9 * blood + .5 * math.sin(k * 1.9 + j) * .4 * blood, 0, 1)
            shade = dark + (bone - dark) * min(1, far * 1.1 + (j % 2) * .12)
            tone.append(shade * (1 - wet) + red * wet)
        if k:
            for j in range(K):
                q, e = (k - 1) * K + j, (k - 1) * K + (j + 1) % K
                faces += [(q, e, q + K), (e, e + K, q + K)]
    tip = len(pts)
    pts.append(mid[-1] + way[-1] * r[-1] * 1.5); nor.append(way[-1]); uv.append((x, D.BODY + .025)); tone.append(tone[-1])
    faces += [((n - 1) * K + j, (n - 1) * K + (j + 1) % K, tip) for j in range(K)]
    return (pts, nor, uv, faces), np.array(tone)


def hard_parts():
    out = []
    for m in (-1, 1):
        X = lambda *q: [(m * x, y, z) for x, y, z in q]
        beam = [(.043, 1.535, .665), (.085, 1.64, .60), (.17, 1.75, .56), (.255, 1.87, .60), (.285, 1.97, .70), (.255, 2.04, .81)]
        points = [
            ([(.058, 1.58, .640), (.075, 1.60, .74), (.085, 1.68, .82)], .8),
            ([(.105, 1.67, .585), (.13, 1.71, .69), (.145, 1.81, .755)], 1),
            ([(.185, 1.765, .56), (.185, 1.83, .67), (.19, 1.94, .72)], 1),
            ([(.27, 1.90, .625), (.33, 1.98, .60), (.35, 2.08, .62)], .6),
        ]
        if m < 0:
            # Lost a point in some fight, and the end of the beam.
            points[2] = ([(.185, 1.765, .56), (.186, 1.79, .60), (.187, 1.82, .64)], .2)
            beam = beam[:5]
        for line, radii, blood in [(beam, (.024, .021, .019, .016, .012, .005), .9)] + [(q, (.015, .012, .004), b) for q, b in points]:
            part, tone = tube(X(*line), radii, blood)
            out.append(('head', part, tone))
        for i in range(6):
            z = .80 + i * .021
            y = 1.374 - (z - .78) * .24
            out.append(('head', tooth((m * (.030 - i * .0014), y + .004, z), (m * (.031 - i * .0014), y - .013, z), .0085, 0)))
            out.append(('jaw', tooth((m * (.028 - i * .002), y - .016 - i * .002, z - .005), (m * (.029 - i * .002), y - .001 - i * .002, z - .005), .0078, 0)))
        for i in range(3):
            out.append(('jaw', tooth((m * (.0035 + i * .0065), 1.318, .925 - i * .003), (m * (.0035 + i * .007), 1.334, .934 - i * .003), .0045, 0)))
    return out


def hold(d, co, names):
    front = (co[:, 2] > .78) & (co[:, 1] > 1.2)
    upper = co[:, 1] > 1.372 - (co[:, 2] - .78) * .29
    d[front & upper, names.index('jaw')] += .3
    d[front & ~upper, names.index('head')] += .3
    d[~front, names.index('jaw')] += .06


def hairy(mid):
    m, y, z = np.abs(mid[:, 0]), mid[:, 1], mid[:, 2]
    want = np.full(len(mid), .12)
    want += 1.8 * step(1.04, 1.1, y) * step(.05, .02, m) * step(.3, .2, z)
    want += 3.0 * step(.25, .36, z) * step(.8, .9, y) * step(1.38, 1.3, y) * step(.12, .02, np.abs(m - .02))  # mane
    want += 3.0 * step(-.7, -.74, z) * step(.82, .86, y)
    want += .8 * step(.84, .78, y) * step(.68, .72, y) * (m < .08)
    return want * ((y > .6) & ~((z > .66) & (y > 1.1)) & (flank(mid) > .5) & (bald(mid) < .4))


if __name__ == '__main__':
    D.main('deer', BONES=BONES, COATS=COATS, body=body, body_plain=lambda p: body(p, False), paint=paint, hard_parts=hard_parts, hold=hold, hairy=hairy,
           BOX=(.0055, V(-.26, -.02, -.94), V(.26, 1.66, 1.06)), TRIS=8600, BLEND=.022, delicate=lambda co: (co[:, 2] > .66) & (co[:, 1] > 1.2) | (co[:, 1] < .12) | (flank(co) < .3))
