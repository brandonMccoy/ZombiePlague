"""Sculpts the undead alligator out of code: armoured back, torn flank with ribs, a bite out of its tail, dead eyes.

    blender --background --python art/gator.py

The steps are those of dog.py, with a body, paint and bones of its own. Writes src/assets/models/gator/.
"""
import math, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import dog as D
from dog import V, cloud, cone, cut, egg, join, noise, step, tooth

BONES = {
    'hips': (None, (0, .29, -.42), (0, .29, -.60), .13),
    'spine': ('hips', (0, .30, -.30), (0, .30, .0), .15),
    'chest': ('spine', (0, .30, .10), (0, .30, .45), .15),
    'neck': ('chest', (0, .30, .55), (0, .31, .75), .12),
    'head': ('neck', (0, .32, .84), (0, .33, 1.40), .06),
    'jaw': ('head', (0, .28, .88), (0, .235, 1.38), .03),
    'tail1': ('hips', (0, .28, -.66), (0, .25, -.92), .11),
    'tail2': ('tail1', (0, .25, -.92), (0, .20, -1.2), .085),
    'tail3': ('tail2', (0, .20, -1.2), (0, .15, -1.48), .06),
    'tail4': ('tail3', (0, .15, -1.48), (0, .10, -1.72), .04),
    'tail5': ('tail4', (0, .10, -1.72), (0, .075, -1.95), .02),
}
for s, m in (('L', 1), ('R', -1)):
    BONES |= {
        'arm' + s: ('chest', (m * .16, .285, .47), (m * .34, .235, .42), .05),
        'fore' + s: ('arm' + s, (m * .34, .235, .42), (m * .37, .06, .52), .04),
        'hand' + s: ('fore' + s, (m * .37, .06, .52), (m * .39, .02, .64), .02),
        'thigh' + s: ('hips', (m * .14, .29, -.42), (m * .36, .25, -.30), .07),
        'shin' + s: ('thigh' + s, (m * .36, .25, -.30), (m * .375, .07, -.50), .045),
        'foot' + s: ('shin' + s, (m * .375, .07, -.50), (m * .395, .02, -.30), .02),
    }

FLANK, BITE, CHEEK = (.235, .33, .02), (.05, .30, -1.16), (-.11, .30, 1.02)


def flank(p):
    q = (p - V(*FLANK)) / V(.1, .085, .17)
    return np.linalg.norm(q, axis=1) - 1 + (cloud(p * 17) - .5) * .6


def bite(p):
    q = (p - V(*BITE)) / V(.12, .075, .1)
    return np.linalg.norm(q, axis=1) - 1 + (cloud(p * 22 + 4) - .5) * .6


def cheek(p):
    q = (p - V(*CHEEK)) / V(.05, .035, .1)
    return np.linalg.norm(q, axis=1) - 1 + (cloud(p * 38 + 7) - .5) * .5


def bones_bare(p):
    """Ribs behind the hole in the flank, and the spine in the bite out of the tail."""
    z = p[:, 2] + (.40 - p[:, 1]) * .25
    near = (z + .20) % .062 - .031
    ring = np.sqrt((p[:, 0] / .232) ** 2 + ((p[:, 1] - .30) / .14) ** 2)
    rib = np.sqrt(((ring - 1) * .17) ** 2 + near ** 2) - .0125
    rib = np.maximum(rib, np.maximum(-p[:, 0], np.abs(p[:, 2]) - .3))
    knob = np.cos(p[:, 2] / .055 * 2 * math.pi) * .007
    spine = cone(p, (0, .232, -.95), (0, .185, -1.35), .027, .022) - knob
    return np.minimum(rib, spine)


def mouth(p):
    m = np.abs(p[:, 0])
    # The upper lip waves up and down, as an alligator's does.
    top = p[:, 1] - (.288 + .006 * np.cos((p[:, 2] - 1.02) * 21))
    low = .268 - p[:, 1]
    return np.maximum.reduce([top, low, .9 - p[:, 2], m - .2])


def plates(p):
    """Rows of keeled plates down the back, pebbles on the sides. 0 in the creases, 1 on the keels."""
    m = np.abs(p[:, 0])
    tail = step(-.55, -1.1, p[:, 2])
    wide = .064 - tail * .026
    row = np.floor(p[:, 2] / .084)
    u, v = m / wide % 1 * 2 - 1, (p[:, 2] / .084 - row) * 2 - 1
    big = np.clip(1.15 - np.abs(u) ** 1.7, 0, 1) * np.clip(1 - np.abs(v) ** 3, 0, 1) * (.45 + .55 * np.exp(-(u / .22) ** 2))
    back = step(.34, .41, p[:, 1] + tail * .16) * step(.21, .16, m) * step(.8, .74, p[:, 2])
    q = np.stack([p[:, 1] / .034 + np.floor(p[:, 2] / .038) * .5, p[:, 2] / .038], 1) % 1 * 2 - 1
    small = np.clip(1.1 - np.sum(q ** 2, 1), 0, 1) ** .7
    return big * back + small * .32 * (1 - back) * step(1.0, .8, p[:, 2])


def body(p, fine=True):
    m = np.stack([np.abs(p[:, 0]), p[:, 1], p[:, 2]], 1)
    d = egg(m, (0, .295, .05), (.255, .16, .58))
    d = join(d, egg(m, (.1, .3, .44), (.15, .13, .2)), .06)
    d = join(d, egg(m, (.085, .305, -.45), (.15, .135, .24)), .06)
    d = join(d, egg(m, (0, .30, .73), (.185, .125, .25)), .07)
    d = join(d, egg(m, (.1, .275, .86), (.085, .085, .13)), .05)                         # jowls
    # Tail, flat from side to side toward its end.
    s = 1 + .8 * step(-.7, -1.5, p[:, 2])
    q = np.stack([m[:, 0] * s, m[:, 1], m[:, 2]], 1)
    t = cone(q, (0, .285, -.55), (0, .23, -1.1), .165, .11)
    t = join(t, cone(q, (0, .23, -1.1), (0, .135, -1.6), .11, .06), .03)
    t = join(t, cone(q, (0, .135, -1.6), (0, .075, -1.95), .06, .014), .03) / s ** .5
    d = join(d, t, .06)
    # Legs out to the sides.
    leg = join(cone(m, (.17, .285, .47), (.34, .235, .42), .08, .056), cone(m, (.34, .235, .42), (.37, .06, .52), .053, .036), .03)
    leg = join(leg, egg(m, (.376, .034, .555), (.05, .028, .06)), .025)
    for i in range(5):
        a = math.radians(-34 + i * 22)
        leg = join(leg, cone(m, (.376 + math.sin(a) * .03, .03, .565 + math.cos(a) * .03), (.376 + math.sin(a) * .105, .014, .565 + math.cos(a) * .105), .0185, .011), .012)
    d = join(d, leg, .045)
    leg = join(cone(m, (.15, .295, -.42), (.36, .25, -.30), .105, .07), cone(m, (.36, .25, -.30), (.375, .075, -.50), .068, .042), .04)
    leg = join(leg, egg(m, (.385, .036, -.43), (.055, .03, .095)), .03)
    for i in range(4):
        a = math.radians(-14 + i * 17)
        leg = join(leg, cone(m, (.385 + math.sin(a) * .05, .03, -.40 + math.cos(a) * .05), (.385 + math.sin(a) * .15, .014, -.40 + math.cos(a) * .15), .02, .012), .014)
    d = join(d, leg, .05)
    # Head: a broad flat snout.
    h = egg(m, (0, .335, .95), (.15, .078, .17))
    h = join(h, egg(m, (0, .322, 1.16), (.122, .047, .28)), .04)
    h = join(h, egg(m, (0, .325, 1.36), (.1, .046, .088)), .03)
    h = join(h, cone(m, (.045, .372, 1.0), (.03, .358, 1.33), .013, .012), .03)
    h = join(h, egg(m, (.066, .395, .985), (.036, .036, .05)), .02)                     # over the eyes
    h = join(h, egg(m, (0, .368, 1.385), (.04, .02, .034)), .02)
    d = join(d, h, .05)
    jaw = join(egg(m, (0, .238, 1.1), (.128, .036, .29)), egg(m, (0, .243, 1.345), (.086, .03, .075)), .03)
    d = np.minimum(d, join(d, jaw, .02))
    d = cut(d, mouth(p), .008)
    d = np.minimum(d, egg(m, (0, .262, 1.1), (.06, .012, .2)))                             # tongue
    d = cut(d, egg(m, (.083, .398, .993), (.02, .017, .022)), .006)
    d = cut(d, egg(m, (.016, .386, 1.396), (.007, .008, .011)), .004)
    if fine:
        d = d - (plates(p) - .25) * .0135 - (cloud(p * 13) - .5) * .009
        # Starved: skin sunk between the ribs.
        side = step(.12, .2, m[:, 0]) * step(.22, .27, p[:, 1]) * step(.42, .38, p[:, 1]) * step(.34, .26, np.abs(p[:, 2] - .02))
        d = d - side * np.cos((p[:, 2] + (.40 - p[:, 1]) * .25 + .20 - .031) / .062 * 2 * math.pi) * .006
        f = flank(p)
        d = cut(d, np.maximum(f * .08, -egg(m, (0, .295, .05), (.205, .115, .5))), .008)
        b = bite(p)
        d = cut(d, b * .07, .008)
        d = np.where((f < .25) | (b < .3), np.minimum(d, np.maximum(bones_bare(p), (np.minimum(f, b) - .15) * .08)), d)
        d = d + step(.15, -.3, cheek(p)) * .009
    return d


COATS = {
    'coat1': (V(.016, .019, .012), V(.040, .041, .024), V(.095, .080, .048)),
    'coat2': (V(.022, .020, .014), V(.042, .037, .025), V(.095, .083, .058)),
}


def paint(p, n, coat, detail=True):
    back, side, pale = COATS[coat]
    m = np.abs(p[:, 0])
    big, small, tiny = cloud(p * 4 + 3), cloud(p * 21), cloud(p * 75 + 2)
    height = p[:, 1] + (big - .5) * .09 + step(-.7, -1.6, p[:, 2]) * .12
    top, low = step(.30, .40, height)[:, None], step(.23, .15, height)[:, None] * step(.31, .2, m)[:, None]
    c = side * (1 - top) + back * top
    c = c * (1 - low) + pale * low
    # Old bands across the tail and back.
    band = step(.35, .8, np.sin(p[:, 2] * 19 + big * 5))[:, None] * (1 - low)
    c = c * (1 - band * .45) + pale * .5 * band * .45
    scale = plates(p)
    c = c * (.42 + .95 * scale)[:, None] * (.65 + .7 * small)[:, None]
    rough, h = .64 - scale * .1 + (tiny - .5) * .2, scale * .006 + tiny * .0012
    # Pond slime and mud.
    slime = (step(.5, .62, cloud(p * 9 + 31)) * (.35 + .65 * step(.25, .4, p[:, 1])))[:, None] * .75
    c = c * (1 - slime) + V(.026, .040, .010) * (.4 + small)[:, None] * slime
    rough = rough * (1 - slime[:, 0]) + .3 * slime[:, 0]
    mud = step(.1, .0, p[:, 1] + (small - .5) * .1)[:, None] * .7
    c = c * (1 - mud) + V(.030, .023, .015) * mud
    # Rot: hide gone grey and soft, coming off in patches.
    rot = step(.585, .64, cloud(p * 6.5 + 70))
    skin = V(.115, .095, .078) * (.45 + .8 * small)[:, None]
    vein = 1 - step(0, .035, np.abs(cloud(p * 13 + 21) - .5))
    skin = skin * (1 - vein[:, None] * V(.55, .6, .4))
    sore = step(.55, .64, cloud(p * 22 + 60))[:, None]
    skin = skin * (1 - sore) + V(.075, .010, .007) * (.4 + small)[:, None] * sore
    c = c * (1 - rot[:, None] * .85) + skin * rot[:, None] * .85
    h = h * (1 - rot * .7)
    rough = rough * (1 - rot) + (.42 - sore[:, 0] * .16) * rot
    # Mouth.
    lip = step(.012, .002, np.abs(mouth(p))) * step(.9, .93, p[:, 2])
    within = step(.004, -.001, mouth(p)) * step(.89, .92, p[:, 2])
    meat = V(.115, .010, .008) * (.35 + 1.1 * cloud(p * V(40, 100, 40)))[:, None]
    gums = V(.20, .075, .055) * (.4 + small)[:, None]
    gums = gums * (1 - step(.45, .6, small)[:, None] * .7) + meat * step(.45, .6, small)[:, None] * .7
    c = c * (1 - lip[:, None] * .7) + V(.05, .008, .006) * lip[:, None] * .7
    c = c * (1 - within[:, None]) + gums * within[:, None]
    rough = rough * (1 - within) + .24 * within
    torn = step(.12, -.05, cheek(p))
    c = c * (1 - torn[:, None]) + meat * torn[:, None]
    rough = rough * (1 - torn) + .28 * torn
    # Both holes: ragged edge, wet meat, brown bone, dark behind.
    f = np.minimum(flank(p), bite(p))
    rim, hole = step(.5, .12, f), step(.13, .05, f)
    deep = step(.0, .03, -body(p, False)) if detail else np.zeros(len(p))
    bone = step(.004, .0005, bones_bare(p))
    gore = meat * (1 - deep[:, None] * .75)
    gore = gore * (1 - bone[:, None]) + V(.27, .185, .105) * (.45 + .7 * small)[:, None] * bone[:, None]
    gore = gore * (1 - step(.5, .62, small)[:, None] * .5 * V(.4, 1, 1))
    c = c * (1 - rim[:, None] * .9) + V(.05, .005, .004) * rim[:, None] * .9
    c = c * (1 - hole[:, None]) + gore * hole[:, None]
    rough = rough * (1 - rim) + (.3 + bone * .15) * rim
    h = h * (1 - rim) + tiny * .003 * rim
    # Blood round the jaws and down from the holes.
    fed = step(.3, .05, np.linalg.norm((p - V(0, .25, 1.3)) * V(1.2, 1.6, .85), axis=1) + (small - .5) * .28)
    run = step(.6, .48, noise(np.stack([p[:, 2] * 50, p[:, 1] * 4, p[:, 0] * 8], 1)) + np.clip((.3 - p[:, 1]) * 2, 0, 1)) * step(.05, .12, p[:, 0]) * step(.17, .1, np.abs(p[:, 2] - .02)) * step(.34, .28, p[:, 1])
    fed = np.maximum(np.maximum(fed, run * .9), step(.64, .7, cloud(p * 8 + 90)) * .7) * (1 - hole) * (1 - within)
    c = c * (1 - fed[:, None] * .88) + V(.045, .0042, .003) * (.35 + .9 * scale)[:, None] * fed[:, None] * .88
    rough = rough - fed * .2
    return np.clip(c, 0, 1), np.clip(rough, .12, 1), h


def hard_parts():
    out = []
    for m in (-1, 1):
        S = 'L' if m > 0 else 'R'
        for i in range(17):
            z = .945 + i * .0275
            # As wide as the snout is there.
            wide = np.interp(z, [.9, 1.05, 1.2, 1.3, 1.4], [.128, .116, .101, .094, .055])
            long = (.034 if i in (4, 5, 12, 13) else .022) * (1 - .3 * ((i * 7) % 5 == 2))
            if (i * 5 + (m > 0)) % 11 != 3:
                out.append(('head', tooth((m * wide, .292, z), (m * (wide + .007), .292 - long, z + .003), .0075, 0)))
            if (i * 3 + (m > 0)) % 10 != 4:
                out.append(('jaw', tooth((m * (wide - .012), .262, z - .012), (m * (wide - .008), .262 + long * .9, z - .01), .007, 0)))
        for i in range(3):
            out.append(('head', tooth((m * (.012 + i * .017), .292, 1.425 - i * .008), (m * (.012 + i * .018), .268, 1.432 - i * .008), .006, 0)))
        for x, z, angles, r, bone in ((.376, .565, [-34 + i * 22 for i in range(5)], .105, 'hand'), (.385, -.40, [-14 + i * 17 for i in range(4)], .15, 'foot')):
            for a in map(math.radians, angles):
                out.append((bone + S, tooth((m * (x + math.sin(a) * r), .017, z + math.cos(a) * r), (m * (x + math.sin(a) * (r + .036)), .004, z + math.cos(a) * (r + .036)), .0085, 1)))
        # Two crests along the tail that become one.
        for i in range(16):
            z = -.60 - i * .084
            if -1.27 < z < -1.06 or (z < -1.35 and m > 0):
                continue
            x = m * np.interp(-z, [.6, 1.3, 1.36, 2], [.07, .024, 0, 0])
            y = np.interp(-z, [.55, 1.1, 1.6, 1.95], [.45, .335, .19, .088])
            tall = np.interp(-z, [.6, 1.0, 1.4, 1.9], [.03, .055, .07, .03])
            bone = next(b for b, end in (('tail1', -.92), ('tail2', -1.2), ('tail3', -1.48), ('tail4', -1.72), ('tail5', -9)) if z > end)
            out.append((bone, tooth((x, y - .012, z), (x * 1.15, y + tall, z - .035), .026, 1)))
    return out


def hold(d, co, names):
    front = co[:, 2] > .9
    upper = co[:, 1] > .277
    d[front & upper, names.index('jaw')] += .3
    d[front & ~upper, names.index('head')] += .3
    d[~front, names.index('jaw')] += .08


if __name__ == '__main__':
    D.main('gator', BONES=BONES, COATS=COATS, body=body, body_plain=lambda p: body(p, False), paint=paint, hard_parts=hard_parts, hold=hold, tufts=lambda *_: [],
           BOX=(.006, V(-.58, -.02, -2.0), V(.58, .5, 1.5)), TRIS=9000, BLEND=.028, delicate=lambda co: (co[:, 2] > .85) | (co[:, 1] < .05) | (flank(co) < .3) | (bite(co) < .3))
