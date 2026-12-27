"""Sculpts the Ringmaster's elephant: dead for months, still in its parade blanket, with ribs, skull and the muscle of its trunk laid bare.

    blender --background --python art/elephant.py        (QUICK=1 for a rough look)

Everything here is in metres. The model is S times smaller, so that the steps of dog.py, made for a dog, find what they expect. Writes src/assets/models/elephant/.
"""
import math, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import dog as D
import boss as B
from dog import V, cloud, cone, cut, egg, join, noise, step
from boss import mirrored, mix, tones

S = B.S = 2.5
rng = np.random.default_rng(31)
TRUNK = [(0, 2.92, 2.44), (0, 2.46, 2.74), (0, 1.98, 2.86), (0, 1.52, 2.88), (0, 1.12, 2.87), (0, .78, 2.90), (0, .50, 3.00), (0, .31, 3.17), (0, .24, 3.36)]
THICK = [.33, .265, .215, .18, .155, .135, .118, .104, .092]
LEGS = {'fore': (.55, .92), 'hind': (.52, -1.28)}
EYE = V(.465, 2.93, 2.18)

BONES = {
    'hips': (None, (0, 2.45, -1.15), (0, 2.45, -1.6), .75),
    'spine': ('hips', (0, 2.5, -.75), (0, 2.45, .05), .9),
    'chest': ('spine', (0, 2.5, .15), (0, 2.45, 1.05), .85),
    'neck': ('chest', (0, 2.85, 1.25), (0, 2.95, 1.65), .55),
    'head': ('neck', (0, 3.0, 1.70), (0, 3.05, 2.35), .5),
    'jaw': ('head', (0, 2.62, 1.95), (0, 2.22, 2.42), .12),
    'tail': ('hips', (0, 2.72, -2.05), (0, 2.05, -2.32), .08), 'tuft': ('tail', (0, 2.02, -2.33), (0, 1.3, -2.40), .06),
}
for i in range(8): BONES[f'trunk{i}'] = (f'trunk{i - 1}' if i else 'head', TRUNK[i], TRUNK[i + 1], THICK[i] * .8)
for s, m in (('L', 1), ('R', -1)):
    X, Z = LEGS['fore']; x, z = LEGS['hind']
    BONES |= {
        'ear' + s: ('head', (m * .47, 3.12, 1.74), (m * .92, 2.95, 1.53), .10), 'flap' + s: ('ear' + s, (m * .96, 2.9, 1.50), (m * 1.45, 2.55, 1.27), .20),
        'arm' + s: ('chest', (m * .50, 2.35, .98), (m * X, 1.36, .80), .34), 'fore' + s: ('arm' + s, (m * X, 1.32, .80), (m * X, .42, Z), .25), 'fist' + s: ('fore' + s, (m * X, .36, Z), (m * X, .05, Z + .04), .27),
        'thigh' + s: ('hips', (m * .46, 2.3, -1.22), (m * x, 1.30, -1.05), .42), 'shin' + s: ('thigh' + s, (m * x, 1.24, -1.06), (m * x, .42, z - .10), .25), 'foot' + s: ('shin' + s, (m * x, .36, z - .10), (m * x, .05, z), .26),
    }

# Where the hide is gone: middle, radii.
FLANK = ((.86, 2.02, -.22), (.62, .50, .80))
SKULL = ((.42, 3.02, 2.42), (.30, .36, .34))
SHIN = ((-.66, .86, .98), (.30, .42, .30))
RUMP = ((-.62, 2.42, -1.72), (.42, .46, .40))
SNOUT = ((.10, 1.36, 3.02), (.17, .50, .16))
WOUNDS = (FLANK, SKULL, SHIN, RUMP, SNOUT)


def wound(p, w, k=.5):
    return np.linalg.norm((p - V(*w[0])) / V(*w[1]), axis=1) - 1 + (cloud(p * 2.6 + w[0][0] * 9) - .5) * k


def barrel(m):
    d = egg(m, (0, 2.30, .05), (.98, .96, 1.62), 0); d = join(d, egg(m, (0, 2.45, -1.15), (.84, .84, .80), 0), .35); d = join(d, egg(m, (0, 2.52, .98), (.80, .88, .66), 0), .35)
    return join(d, cone(m, (0, 3.18, .95), (0, 3.06, -1.35), .22, .26), .3)            # the ridge of its back


def ribs(p):
    lean = p[:, 2] + (3.0 - p[:, 1]) * .16; near = (lean + 4) % .235 - .1175; ring = np.sqrt((p[:, 0] / .90) ** 2 + ((p[:, 1] - 2.30) / .90) ** 2)
    d = np.sqrt(((ring - 1) * .9) ** 2 + (near * .8) ** 2) - .043 - .010 * cloud(p * 5)
    snapped = np.linalg.norm(p - V(.86, 1.80, .06), axis=1) - .24                       # one is broken away
    return np.maximum.reduce([d, -p[:, 0], np.abs(p[:, 2] + .1) - 1.05, -snapped])


def guts(p):
    d = np.full(len(p), 9, np.float32)
    for i, (x, y, z, r) in enumerate(((.42, 1.78, -.55, .24), (.50, 1.66, -.12, .22), (.40, 1.80, .30, .25), (.30, 2.15, -.2, .34))):
        d = join(d, np.linalg.norm(p - V(x, y, z), axis=1) - r - .035 * np.sin((p[:, 2] + p[:, 1] * .6) * 26 + i * 2), .06)
    return d


def wrinkles(p):
    """Height of its creased hide, in metres: a net of cracks, and rings where it bends."""
    net = np.minimum(np.abs(cloud(p * V(5.5, 8, 5.5)) - .5), np.abs(cloud(p * V(9, 14, 9) + 20) - .5) * 1.3); h = -.0060 * step(.05, .0, net)
    fine = np.abs(cloud(p * V(20, 30, 20) + 7) - .5); h = h - .0022 * step(.07, .0, fine)
    knees = np.exp(-((p[:, 1] - 1.25) / .30) ** 2) + np.exp(-((p[:, 1] - .42) / .14) ** 2); h = h + .008 * knees * np.sin(p[:, 1] * 62 + 3 * cloud(p * 3)) * step(1.65, 1.5, p[:, 1])
    fold = np.sin(p[:, 2] * 15 + p[:, 1] * 7 + 5 * cloud(p * 1.2)); return h + .010 * fold * step(1.5, 1.8, p[:, 1]) * step(1.6, 1.3, p[:, 2])


def trunk(m):
    d = np.full(len(m), 9, np.float32)
    for i in range(8): d = np.minimum(d, cone(m, TRUNK[i], TRUNK[i + 1], THICK[i], THICK[i + 1]))
    return d


def ear(p, m, side):
    """A great sheet, thicker at the root. The right one is in ribbons."""
    a = V(.47, 3.12, 1.74); out = V(.90, -.06, -.43); out /= np.linalg.norm(out); face = np.cross(out, V(0, 1, 0)); face /= np.linalg.norm(face); up = np.cross(face, out); q = m - a; u, v, w = q @ out, q @ up, q @ face
    if up[1] < 0: v = -v
    w = w - .10 * np.sin(np.clip(u / 1.0, 0, 1) * 2.6) - .035 * np.sin(v * 7 + u * 5) * np.clip(u, 0, 1)
    edge = np.hypot((u - .52) / .66, (v + .20 + .22 * u) / (.86 - .18 * u)) - 1 + (cloud(np.stack([u * 7, v * 7, 0 * u + side], 1)) - .5) * (.10 if side > 0 else .34)
    if side < 0:
        for v0, d0 in ((-.52, .42), (-.12, .55), (.22, .70)): edge = np.maximum(edge, (.045 * step(d0, 1.1, u) - np.abs(v - v0 + .06 * np.sin(u * 9))) * 4)
        edge = np.maximum(edge, .13 - np.hypot(u - .62, v + .30))
    return np.maximum(edge * .42, np.abs(w) - (.020 + .05 * np.exp(-(u / .22) ** 2)))


def head(p, m, fine):
    d = egg(m, (0, 3.02, 1.98), (.52, .58, .56), 0); d = join(d, egg(m, (.20, 3.34, 1.98), (.30, .30, .36)), .16); d = join(d, cone(m, (0, 3.05, 2.25), (0, 2.75, 2.42), .36, .34), .15)
    d = join(d, egg(m, (.40, 2.86, 2.06), (.16, .22, .30)), .14); d = d + .055 * step(.24, .06, np.linalg.norm(m - V(.42, 3.14, 2.05), axis=1))      # sunken temples
    d = join(d, egg(m, (.44, 3.02, 2.22), (.10, .06, .13)), .07)                         # brow
    d = join(d, cone(m, (.24, 2.72, 2.30), (.31, 2.44, 2.52), .15, .125), .10)           # sockets of its tusks
    jaw = join(cone(m, (.24, 2.66, 1.95), (.07, 2.28, 2.38), .15, .09), cone(m, (0, 2.42, 2.22), (0, 2.18, 2.50), .13, .05), .10); d = np.minimum(d, join(d, jaw, .05))
    mouth = np.maximum.reduce([np.abs(p[:, 1] - 2.50 + (p[:, 2] - 2.2) * .7) - .055, np.abs(p[:, 0]) - .20, 2.08 - p[:, 2], p[:, 2] - 2.62]); d = cut(d, mouth, .04)
    d = join(d, trunk(m), .09); d = cut(d, cone(p, (.036, .235, 3.42), (.036, .26, 3.24), .030, .024), .012); d = cut(d, cone(p, (-.036, .235, 3.42), (-.036, .26, 3.24), .030, .024), .012)
    return cut(d, np.linalg.norm(m - EYE - V(.05, 0, .02), axis=1) - .085, .03)


def legs(m):
    X, Z = LEGS['fore']; d = join(cone(m, (.46, 2.45, .98), (X, 1.42, .82), .46, .30), cone(m, (X, 1.36, .81), (X, .50, .91), .27, .215), .15); d = join(d, egg(m, (X, 1.33, .90), (.24, .22, .22)), .10)
    d = join(d, cone(m, (X, .46, .92), (X, .10, .95), .225, .285), .08); d = np.maximum(d, .004 - m[:, 1])
    x, z = LEGS['hind']; e = join(egg(m, (.44, 2.05, -1.20), (.42, .82, .62), 4), cone(m, (.50, 1.75, -1.10), (x, 1.24, -1.04), .38, .26), .2); e = join(e, egg(m, (x, 1.24, -.96), (.23, .21, .21)), .10)
    e = join(e, cone(m, (x, 1.20, -1.08), (x, .50, -1.36), .245, .195), .1); e = join(e, cone(m, (x, .46, -1.36), (x, .10, -1.27), .20, .27), .08); return np.minimum(d, np.maximum(e, .004 - m[:, 1]))


def hide(p, fine=True):
    """The elephant without holes and cloth."""
    m = mirrored(p); d = join(barrel(m), egg(m, (0, 2.75, 1.45), (.56, .66, .50)), .3); d = join(d, legs(m), .16); d = join(d, head(p, m, fine), .20)
    d = join(d, cone(m, (0, 2.74, -1.98), (0, 2.02, -2.33), .12, .062), .08); d = join(d, cone(m, (0, 2.02, -2.33), (0, 1.42, -2.40), .055, .035), .03)
    e = np.where(p[:, 0] > 0, ear(p, m, 1), ear(p, m, -1)); d = join(d, e, .05)
    # Starved: hips, shoulder blades and spine push through.
    d = join(d, egg(m, (.46, 3.02, -1.35), (.16, .10, .26)), .20) - .028 * np.exp(-(m[:, 0] / .07) ** 2) * np.cos(p[:, 2] * 24) * step(2.9, 3.1, p[:, 1]) * step(1.3, 1.1, p[:, 2])
    if fine:
        side = step(.5, .8, m[:, 0]) * step(1.6, 1.85, p[:, 1]) * step(3.0, 2.8, p[:, 1]) * step(.85, .6, np.abs(p[:, 2] + .1)); d = d - side * np.cos((p[:, 2] + (3.0 - p[:, 1]) * .16 + 4 - .1175) / .235 * D.TAU if hasattr(D, 'TAU') else (p[:, 2] + (3.0 - p[:, 1]) * .16 + 4 - .1175) / .235 * 2 * math.pi) * .022
        d = d - wrinkles(p) - .007 * np.sin(np.clip(2.9 - p[:, 1], 0, 9) * 52) * step(.05, -.02, trunk(m) - .03) * step(2.60, 2.75, p[:, 2]) - (cloud(p * 1.5) - .5) * .040
    return d


def cloth(p):
    """Its parade blanket: below zero inside. Long at the sides, rotted into strips on the left."""
    m = mirrored(p); r = barrel(m); low = np.where(p[:, 0] > 0, 2.60, 1.62) + .22 * np.abs(np.sin(p[:, 2] * 4.3 + 1)) + .32 * cloud(np.stack([p[:, 2] * 6, p[:, 1] * 1.2, np.sign(p[:, 0]) * 2], 1)); ends = np.abs(p[:, 2] + .16) - .98 - .06 * np.sin(p[:, 1] * 7)
    hang = .035 + .035 * np.clip(2.7 - p[:, 1], 0, 1) + .022 * np.sin(p[:, 2] * 13 + p[:, 1] * 2) * step(3.0, 2.6, p[:, 1])
    hole = (.56 - cloud(p * V(2.2, 1.7, 2.2) + 33)) * -.5 - .06
    return np.maximum.reduce([np.abs(r - hang) - .020, ends, low - p[:, 1], hole])


def tack(p):
    """Saddle with a high back, girths, and the band across its forehead."""
    m = mirrored(p); r = barrel(m); seat = egg(m, (0, 3.42, .10), (.50, .13, .52)); seat = join(seat, np.maximum(np.abs(p[:, 2] + .42 + (p[:, 1] - 3.5) * .3) - .06, np.hypot(p[:, 0] / .42, (p[:, 1] - 3.42) / .46) * .42 - .42), .05); seat = join(seat, cone(m, (0, 3.45, .58), (0, 3.72, .62), .09, .07), .07)
    girth = np.maximum.reduce([np.abs(r - .085) - .022, np.minimum(np.abs(p[:, 2] - .42), np.abs(p[:, 2] + .62)) - .075, p[:, 1] - 3.4])
    crown = head_plain(m); band = np.maximum.reduce([np.abs(crown - .02) - .022, np.abs((p[:, 1] - 3.24) + (p[:, 2] - 2.3) * .55) - .075, 1.80 - p[:, 2]])
    drop = np.maximum.reduce([np.abs(crown - .03) - .026, np.hypot(p[:, 0] / .20, (p[:, 1] - 3.10) / .30) * .2 - .2, 2.2 - p[:, 2]])
    return np.minimum.reduce([seat, girth, band, drop])


def head_plain(m):
    d = egg(m, (0, 3.02, 1.98), (.52, .58, .56), 0); d = join(d, egg(m, (.20, 3.34, 1.98), (.30, .30, .36)), .16); return join(d, cone(m, (0, 3.05, 2.25), (0, 2.75, 2.42), .36, .34), .15)


def shackle(p):
    at = V(LEGS['fore'][0], .56, .90); q = p - at; return np.maximum(np.abs(np.hypot(q[:, 0], q[:, 2]) - .265) - .030, np.abs(q[:, 1] + q[:, 2] * .12) - .075)


def bared(p):
    """Bones that show in the holes."""
    m = mirrored(p); d = np.where(wound(p, FLANK) < .3, ribs(p), 9.); X = -LEGS['fore'][0]
    shin = join(cone(p, (X - .02, 1.30, .84), (X - .02, .45, .92), .085, .075), egg(p, (X - .02, 1.22, .86), (.13, .13, .13)), .06); d = np.where(wound(p, SHIN) < .3, np.minimum(d, shin), d)
    face = head_plain(m) + .055 + .010 * cloud(p * 6); face = cut(face, np.linalg.norm(p - V(.40, 2.98, 2.33), axis=1) - .10, .03); d = np.where(wound(p, SKULL) < .3, np.minimum(d, face), d)
    hip = join(egg(p, (-.50, 2.55, -1.62), (.12, .30, .22), 18), cone(p, (0, 2.95, -1.4), (0, 2.75, -1.95), .10, .09), .05); return np.where(wound(p, RUMP) < .3, np.minimum(d, hip), d)


def flesh(p, fine=True):
    d = hide(p, fine)
    if not fine: return d
    f = wound(p, FLANK); d = cut(d, np.maximum(f * .5, -egg(mirrored(p), (0, 2.28, -.05), (.76, .76, 1.45))), .03); d = np.where(f < .5, np.minimum(d, guts(p)), d)
    for w, deep in ((SKULL, .085), (SHIN, .10), (RUMP, .13), (SNOUT, .050)):
        k = step(.12, -.15, wound(p, w)); d = d + k * deep - k * .012 * np.cos(p[:, 1] * 85) * (w is SNOUT)
    return np.minimum(d, np.maximum(bared(p), -.2))


def whole(p, fine=True):
    if not fine: return np.minimum(hide(p, False), 9)
    return np.minimum.reduce([flesh(p), cloth(p), tack(p), shackle(p)])


def body(p, fine=True):
    q = (p * S).astype(np.float32); d = hide(q, False).astype(np.float32); near = np.abs(d) < .22; near |= (q[:, 1] > 3.2) & (np.abs(q[:, 2]) < 1) & (d > 0) & (d < .7); near |= (np.abs(q[:, 0] - .5) < .5) & (np.abs(q[:, 1] - 2.0) < .85) & (np.abs(q[:, 2] + .2) < 1.1) & (d < 0)
    if near.any(): d[near] = whole(q[near], fine)
    return d / S


RED, GOLD = V(.17, .010, .012), V(.36, .20, .045)


def paint(p, n, coat, detail=True):
    p = p * S; o = np.zeros((len(p), 3), np.float32); m = mirrored(p); big, small, tiny = cloud(p * .9 + 3), cloud(p * 4.2), cloud(p * 15 + 2)
    if not detail: return V(.05, .04, .035) + o, .8 + 0 * big, 0 * big
    parts = np.stack([flesh(p), cloth(p), tack(p), shackle(p)], 1); kind = np.argmin(parts, 1)
    crack = np.minimum(np.abs(cloud(p * V(5.5, 8, 5.5)) - .5), np.minimum(np.abs(cloud(p * V(9, 14, 9) + 20) - .5) * 1.3, np.abs(cloud(p * V(20, 30, 20) + 7) - .5) * .9)); groove = step(.075, .01, crack)
    c = mix(V(.150, .138, .122) + o, V(.075, .068, .064), step(.40, .62, big)); c = mix(c, V(.21, .185, .145), step(2.7, 3.3, p[:, 1] + (small - .5) * .7) * .55)       # old dust on its back
    c = c * (.62 + .7 * small)[:, None]; c = mix(c, V(.030, .025, .021), groove * .55); rough = .84 - .10 * tiny
    pink = step(.56, .66, cloud(p * 3.1 + 50)) * step(.30, .10, np.minimum(trunk(m), np.abs(ear(p, m, 1)))); c = mix(c, V(.24, .115, .095) * (.6 + .8 * tiny)[:, None], pink * .6)
    rot = step(.53, .63, cloud(p * 1.25 + 70)); dead = mix(V(.060, .066, .034) + o, V(.115, .050, .036), step(.45, .6, cloud(p * 2.9 + 15))) * (.45 + small)[:, None]; dead = mix(dead, V(.10, .010, .008), step(.56, .66, cloud(p * 5 + 9))); c = mix(c, dead, rot * .85); rough = rough - .28 * rot
    # Circus paint on its face and legs, most of it flaked off: a white star, rings of red and gold.
    flake = step(.52, .42, cloud(p * 6.5 + 80) * .6 + tiny * .4); a = np.arctan2(p[:, 0], p[:, 1] - 2.60); r = np.hypot(p[:, 0], p[:, 1] - 2.60); star = r - .13 - .055 * np.cos(a * 5); front = step(2.45, 2.55, p[:, 2])
    c = mix(c, V(.45, .42, .36) + o, step(.012, -.008, star) * front * flake * .85); c = mix(c, RED * 1.4 + o, step(.016, .008, np.abs(star - .035)) * front * flake * .85)
    ring = np.linalg.norm((m - EYE) * V(.6, 1, 1), axis=1); c = mix(c, V(.42, .10, .02) + o, step(.02, .012, np.abs(ring - .20)) * flake * .8); c = mix(c, V(.40, .37, .32) + o, step(.022, .014, np.abs(ring - .145)) * flake * .8)
    for y in (.66, .74): c = mix(c, (GOLD if y > .7 else RED * 1.4) + o, step(.024, .016, np.abs(p[:, 1] - y)) * step(.0, -.4, p[:, 2]) * flake * .8)
    nail = step(.12, .10, p[:, 1]) * step(.10, .16, np.maximum(p[:, 2] - .95, (p[:, 2] + 1.27))) * step(.35, .5, np.abs(np.sin(m[:, 0] * 22))); c = mix(c, V(.20, .165, .11) * (.6 + small)[:, None], nail); c = mix(c, V(.030, .022, .015) * (.5 + small)[:, None], step(.9, .1, p[:, 1] + (small - .5) * .5) * .7)
    mouth = np.maximum(np.abs(p[:, 1] - 2.50 + (p[:, 2] - 2.2) * .7) - .06, m[:, 0] - .21); c = mix(c, V(.13, .018, .016) * (.4 + small)[:, None], step(.03, .0, mouth) * step(2.05, 2.12, p[:, 2]) * step(2.75, 2.6, p[:, 2])); wetm = step(.03, .0, mouth) * step(2.05, 2.12, p[:, 2]) * step(2.75, 2.6, p[:, 2]); rough = rough - .5 * wetm
    # Its holes.
    deep = np.clip(-hide(p, False), 0, 2); holes = np.min(np.stack([wound(p, w) for w in WOUNDS], 1), 1); inn = step(.12, -.02, holes); bone = step(.012, .0, bared(p)) * inn; g, gr = B.butcher(p, deep, bone, V(0, 0, 0), small, tiny, .75); gut = step(.02, .0, guts(p)) * inn * (1 - bone); g = mix(g, mix(V(.20, .085, .070) + o, V(.09, .075, .030), step(.45, .6, small)) * (.5 + .8 * tiny)[:, None], gut)
    band = np.cos(p[:, 1] * 85) * .5 + .5; g = mix(g, V(.26, .10, .075) + o, step(.6, .9, band) * step(.2, 0, wound(p, SNOUT)) * .6)
    lip = step(.34, .10, holes) * (1 - inn); c = mix(c, V(.055, .006, .005) * (.6 + small)[:, None], lip * .9); c = mix(c, g, inn); rough = rough * (1 - inn) + gr * inn - .3 * lip
    below = np.maximum.reduce([step(.75, .45, np.abs(p[:, 2] + .22)) * step(.5, .7, p[:, 0]) * np.clip((2.1 - p[:, 1]) * .7, 0, .9) * (p[:, 1] < 2), step(.24, .1, np.abs(p[:, 0] - .1)) * step(2.6, 2.75, p[:, 2]) * np.clip((1.7 - p[:, 1]) * .5, 0, .6), step(.8, .2, p[:, 1]) * .5]); c, rough = B.bloody(c, rough, p, step(.5, .3, noise(np.stack([p[:, 2] * 7, p[:, 1] * .7, p[:, 0] * 7], 1)) * (1 - below * .7) + (below < .05)) * (1 - bone))
    c, rough = B.bloody(c, rough, p, step(.9, .2, np.linalg.norm(p - V(0, .4, 3.1), axis=1)) * .7)
    # Cloth.
    i = kind == 1
    if i.any():
        P_, s_, t_ = p[i], small[i], tiny[i]; weave = noise(P_ * V(60, 60, 60)); low = np.where(P_[:, 0] > 0, 2.60, 1.62) + .22 * np.abs(np.sin(P_[:, 2] * 4.3 + 1)) + .32 * cloud(np.stack([P_[:, 2] * 6, P_[:, 1] * 1.2, np.sign(P_[:, 0]) * 2], 1)); e_ = np.minimum(P_[:, 1] - low, .98 - np.abs(P_[:, 2] + .16)); k = RED * (.55 + .7 * s_)[:, None]; gold = GOLD * (.5 + .8 * weave)[:, None]
        u, v = (P_[:, 2] + .16) / .33, P_[:, 1] / .33; q_ = np.hypot(u - np.round(u), v - np.round(v)); a_ = np.arctan2(u - np.round(u), v - np.round(v)); k = mix(k, gold, step(.03, -.02, q_ - .20 - .08 * np.cos(a_ * 5)) * .85); k = mix(k, V(.012, .014, .045) + 0 * P_, step(.20, .19, e_)); k = mix(k, gold, np.maximum(step(.018, .010, np.abs(e_ - .195)), step(.055, .045, e_)))
        k = mix(k, V(.040, .032, .020) + 0 * P_, step(.45, .64, cloud(P_ * 1.6 + 5)) * .75); k = mix(k, V(.045, .055, .030), step(.58, .68, cloud(P_ * 3.3 + 25)) * .7); k = mix(k, V(.040, .004, .004) + 0 * P_, step(.54, .62, cloud(P_ * 2.1 + 45)) * .85); c[i], rough[i] = k * (.7 + .5 * weave)[:, None], .86 - .2 * t_
    i = kind == 2
    if i.any():
        P_, s_, t_ = p[i], small[i], tiny[i]; leather = V(.055, .022, .012) * (.4 + 1.1 * s_)[:, None]; metal = mix(GOLD * (.5 + s_)[:, None], V(.05, .075, .045), step(.5, .62, cloud(P_ * 6))); on = np.maximum(step(1.75, 1.9, P_[:, 2]), step(3.50, 3.56, P_[:, 1])); k = mix(leather, metal, on); gem = np.hypot((np.abs(P_[:, 0]) - .0) / .09, (P_[:, 1] - 3.08) / .13) - 1; k = mix(k, V(.25, .004, .012) + 0 * P_, step(.05, -.05, gem) * step(2.2, 2.3, P_[:, 2])); k = mix(k, V(.03, .004, .003) + 0 * P_, step(.55, .64, cloud(P_ * 3 + 45)) * .7); c[i], rough[i] = k, .60 - .26 * on - .1 * t_
    i = kind == 3
    if i.any(): c[i] = mix(V(.10, .095, .09) * (.4 + small[i])[:, None], V(.13, .045, .015) + 0 * p[i], step(.42, .6, tiny[i] * .5 + small[i] * .5)); rough[i] = .5
    h = (wrinkles(p) * .40 * (1 - inn) * (kind == 0) + (tiny - .5) * .003) / S
    return np.clip(c, 0, 1), np.clip(rough, .16, 1), h


def hard_parts():
    out = []; add = lambda bone, path, radii, a, b, n=9: out.append((bone, (g := B.horn(path, radii, n, 0)), tones(g, a, b, n)))
    ivory, stain = (.52, .43, .29), (.20, .11, .05)
    add('head', [(.29, 2.55, 2.42), (.34, 2.32, 2.66), (.40, 2.13, 2.98), (.44, 2.08, 3.34), (.42, 2.18, 3.68), (.37, 2.36, 3.92)], [.112, .108, .098, .080, .052, .008], stain, ivory, 12)
    # The other one broke off, and it was sharpened by whatever it broke on.
    add('head', [(-.29, 2.55, 2.42), (-.34, 2.32, 2.66), (-.385, 2.16, 2.92), (-.40, 2.11, 3.08), (-.375, 2.15, 3.22)], [.112, .108, .098, .070, .010], stain, (.40, .30, .18), 12)
    for m in (1, -1):
        for i in range(5): add('jaw' if i % 2 else 'head', [(m * .13, 2.50 - i * .035, 2.12 + i * .055), (m * .13, 2.50 - i * .035 + (.055 if i % 2 else -.055), 2.13 + i * .055)], [.040, .030], stain, ivory, 5)
        g = B.horn([(m * (EYE[0] - .03), EYE[1] - .055, EYE[2] + .004), (m * (EYE[0] + .012), EYE[1], EYE[2] + .012), (m * (EYE[0] - .03), EYE[1] + .055, EYE[2] + .004)], [.012, .062, .012], 10, 0); out.append(('head', g, tones(g, (.8, .62, .25), (.8, .62, .25), 10)))
    # Its chain, torn out of the ground, three metres of it dragging. The links hang on the shackle.
    for i in range(9):
        y = max(.05, .50 - i * .10); z = .60 - max(0, i - 3) * .12; x = .60 + .02 * (i % 2); a, b = (.045, 0) if i % 2 else (0, .045); ring = [(x + a * math.cos(t) + .0, y + .075 * math.sin(t), z + b * math.cos(t)) for t in np.linspace(0, 2 * math.pi, 9)]
        add('foreL' if i < 1 else 'fistL', ring, [.016] * 9, (.13, .06, .03), (.17, .15, .13), 5)
    # Fringe of the blanket, tassels of the band, hair of its tail, and skin that hangs from the holes.
    for i in range(34):
        z = -1.10 + i * .057
        for side in (1, -1):
            if rng.random() < .28: continue
            low = (2.60 if side > 0 else 1.62) + .22 * abs(math.sin(z * 4.3 + 1)) + .32 * float(cloud(np.array([[z * 6, 1.9 * 1.2, side * 2]], np.float32))[0]); xs = np.linspace(.3, 1.3, 200, dtype=np.float32); r = barrel(np.stack([xs, 0 * xs + low, 0 * xs + z], 1)); x = float(xs[np.argmin(np.abs(r - .06))]); long = rng.uniform(.10, .24)
            add('spine' if z < .1 else 'chest', [(side * x, low + .03, z), (side * (x + .02), low - long * .5, z + rng.uniform(-.02, .02)), (side * (x + rng.uniform(-.01, .05)), low - long, z + rng.uniform(-.03, .03))], [.016, .020, .006], tuple(GOLD * .7), tuple(GOLD * .35), 4)
    for i in range(26):
        a = rng.uniform(0, 6.28); long = rng.uniform(.25, .5); add('tuft', [(.03 * math.cos(a), 1.50, -2.39 + .03 * math.sin(a)), (.07 * math.cos(a), 1.40 - long * .5, -2.40 + .07 * math.sin(a)), (.06 * math.cos(a) + rng.uniform(-.04, .04), 1.42 - long, -2.40)], [.010, .008, .002], (.012, .010, .009), (.03, .025, .02), 3)
    for i in range(18):
        t = i / 17 * 2 * math.pi; w, bone = (FLANK, 'spine') if i % 3 else (RUMP, 'hips'); (cx, cy, cz), (rx, ry, rz) = w; y, z = cy + ry * .95 * math.sin(t), cz + rz * .95 * math.cos(t); xs = np.linspace(.2, 1.3, 220, dtype=np.float32); side = 1 if cx > 0 else -1; r = hide(np.stack([xs * side, 0 * xs + y, 0 * xs + z], 1), False); x = side * float(xs[np.argmin(np.abs(r))]); long = rng.uniform(.18, .55)
        g = B.string((x * .97, y, z), (x * 1.0, y - long, z + rng.uniform(-.05, .05)), .035, -.05); out.append((bone, g, tones(g, B.MEAT, B.HUNG, 5)))
    for i in range(7):  # ostrich feathers on its forehead, what is left of them
        a = (i - 3) * .30; long = rng.uniform(.6, 1.05); w = V(.55 * a, 1, -.25); w /= np.linalg.norm(w); out += [('head', *B.lock(rng, (.05 * a, 3.46, 2.12), w, V(0, .24, .97), long, .15, bend, V(.17, .012, .012) * rng.uniform(.35, 1.2), .30)) for bend in (0., .7, 1.5)]
    return out


def hold(d, co, names):
    p = co * S; i = names.index; at = lambda *b: [i(x) for x in b]
    ears = np.where(p[:, 0] > 0, ear(p, mirrored(p), 1), ear(p, mirrored(p), -1)) < .02; far = ears & (np.abs(p[:, 0]) > .60) & (p[:, 1] > 1.9)
    for n in names:
        if n.startswith(('ear', 'flap')): d[~far, i(n)] += .35
        elif not n.startswith('head'): d[far, i(n)] += .5
    front = (p[:, 2] > 2.62) | ((p[:, 2] > 2.45) & (p[:, 1] < 2.0)); jaw = ~front & (p[:, 2] > 1.95) & (p[:, 1] < 2.50 - (p[:, 2] - 2.2) * .7)
    d[~jaw, i('jaw')] += .3; d[jaw, i('head')] += .2
    for k in range(8): d[jaw | (p[:, 2] < 2.3), i(f'trunk{k}')] += .4
    leg = p[:, 1] < 1.5
    for n in ('chest', 'spine', 'hips'): d[leg, i(n)] += .12
    wear = np.argmin(np.stack([hide(p, False), cloth(p), tack(p)], 1), 1) > 0
    for n in names:
        if n[:3] in ('arm', 'for', 'thi', 'shi', 'ear', 'fla'): d[wear, i(n)] += .4


if __name__ == '__main__':
    small = lambda v: tuple(float(x) / S for x in v)
    D.main('elephant', BONES={n: (p, small(a), small(b), r / S) for n, (p, a, b, r) in BONES.items()}, COATS={'coat1': None}, body=body, body_plain=lambda p: body(p, False), paint=paint, hard_parts=hard_parts, tufts=lambda *_: [], hold=hold,
           BOX=(.0085, V(-1.75, -.03, -2.55) / S, V(1.75, 3.95, 3.55) / S), ZOOM=(lambda co: (co[:, 2] * S > 1.6) & (np.abs(co[:, 0]) * S < .75), 1.4), TRIS=30000, SIZE=2048, BLEND=.045, delicate=lambda co: (co[:, 2] * S > 1.9) | (np.min(np.stack([wound(co * S, w) for w in WOUNDS], 1), 1) < .3))
