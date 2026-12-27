"""Sculpts the ghoul of the sewers out of code: a huge hunched thing, chalk white, its skin hanging in folds like wrappings, all shoulders and mouth.

    blender --background --python art/ghoul.py

The steps are those of dog.py, with a body, paint and bones of its own. It has the joints of every person in the game, a finger joint more and
a jaw. Writes src/assets/models/ghoul/.
"""
import math, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import dog as D
from dog import V, cloud, cone, cut, egg, join, noise, step, tooth

rng = np.random.default_rng(5)
HEAD = V(0, 1.93, .235)
MOUTH = V(0, 1.885, .385)
BONES = {
    'hips': (None, (0, 1.06, -.02), (0, 1.18, -.03), .20),
    'spine': ('hips', (0, 1.20, -.04), (0, 1.38, -.06), .22),
    'chest': ('spine', (0, 1.42, -.06), (0, 1.66, -.03), .27),
    'neck': ('chest', (0, 1.76, .05), (0, 1.84, .13), .13),
    'head': ('neck', (0, 1.88, .15), (0, 2.02, .22), .12),
    'jaw': ('head', (0, 1.885, .21), (0, 1.79, .36), .035),
}
for s, m in (('L', 1), ('R', -1)):
    BONES |= {
        'clav' + s: ('chest', (m * .10, 1.72, .0), (m * .30, 1.70, -.01), .12),
        'arm' + s: ('clav' + s, (m * .37, 1.66, -.02), (m * .61, 1.32, -.05), .10),
        'fore' + s: ('arm' + s, (m * .63, 1.29, -.05), (m * .82, .98, .01), .075),
        'hand' + s: ('fore' + s, (m * .84, .95, .015), (m * .885, .865, .03), .06),
        'grip' + s: ('hand' + s, (m * .90, .835, .035), (m * .945, .735, .055), .04),
        'claw' + s: ('grip' + s, (m * .952, .72, .058), (m * .975, .60, .10), .03),
        'thigh' + s: ('hips', (m * .16, 1.02, -.02), (m * .22, .62, .02), .12),
        'calf' + s: ('thigh' + s, (m * .225, .58, .02), (m * .25, .17, -.04), .085),
        'foot' + s: ('calf' + s, (m * .255, .12, -.035), (m * .285, .03, .20), .05),
    }
FINGERS = []  # along each finger: knuckle, middle, tip
for i, (off, long) in enumerate(((-.062, 1.12), (-.022, 1.30), (.020, 1.22), (.060, 1.02))):
    a = V(.895, .855, .032 + off)
    b = a + V(.050, -.105, .012 + off * .25) * long
    c = b + V(.016, -.085, .030 + off * .12) * long
    FINGERS.append((a, b, c, c + V(-.006, -.052, .022)))
THUMB = (V(.855, .925, .065), V(.868, .845, .135), V(.885, .785, .165), V(.888, .745, .185))
TOES = [(V(.262 + x * .6, .050, .125), V(.268 + x, .030, .215 + z), V(.270 + x * 1.08, .016, .262 + z)) for x, z in ((-.050, .030), (-.014, .036), (.018, .022), (.046, .002), (.070, -.026))]


def sheet(p, x):
    """Rounded folds with sharp creases between them, `x` in folds. -.5 in a crease, .5 on the crown."""
    return np.sqrt(np.abs(np.sin(x * math.pi)) + .004) - .56


def folds(p):
    """How far the hanging skin stands out, metres, and how deep in a crease it is, 0 to 1."""
    m = np.abs(p[:, 0])
    arm = step(.40, .52, m + (1.55 - p[:, 1]) * .10) * step(.50, .60, p[:, 1])
    along = 1.70 - (m - .37) * .575 - (1.66 - p[:, 1]) * .818
    # Folds sag in the middle of the body, and climb around the limbs.
    y = p[:, 1] + m * .22 * (1 - arm) * step(.95, 1.1, p[:, 1]) - .10 * (p[:, 2] + .02) * step(.95, 1.1, p[:, 1])
    s = y * (1 - arm) + along * arm
    bend = (cloud(p * 5.5) - .5) * .125 + (noise(p * 17 + 3) - .5) * .018
    big = sheet(p, (s + bend) / .058)
    small = sheet(p, (s * 1.02 + bend * 1.5 + (noise(p * 9 + 40) - .5) * .05) / .0235)
    legs = step(1.02, .85, p[:, 1]) * (1 - arm)
    face = step(1.80, 1.86, p[:, 1]) * step(.10, .16, p[:, 2])
    ends = np.maximum(step(.10, .06, p[:, 1]), arm * step(.93, .87, p[:, 1]))
    k = (1 - face * .82) * (1 - ends * .8)
    patch = step(.35, .6, cloud(p * 3.4 + 21))
    h = big * (.0085 + .0060 * legs + .0035 * patch) + small * (.0040 + .0020 * (1 - patch))
    crease = np.maximum(step(-.12, -.42, big), step(-.12, -.42, small) * .75)
    return h * k, crease * np.clip(k + .15, 0, 1)


def gape(p):
    """Below zero inside the mouth: a round hole that takes up most of the face."""
    q = p - MOUTH
    r = np.sqrt((q[:, 0] / .076) ** 2 + ((q[:, 1] + .012) / .080) ** 2)
    d = (r - 1) * .074 + (noise(p * 34) - .5) * .010
    return np.maximum(d, -.150 - q[:, 2])


def eyes(m):
    return np.linalg.norm((m - V(.052, 1.983, .352)) / V(.024, .015, .034), axis=1) - 1


def body(p, fine=True):
    m = np.stack([np.abs(p[:, 0]), p[:, 1], p[:, 2]], 1)
    # A barrel on a wasted waist, and a hump of muscle that swallows the neck.
    d = egg(m, (0, 1.50, -.03), (.30, .27, .215), 14)
    d = join(d, egg(m, (.12, 1.56, .10), (.155, .12, .10), 20), .06)            # chest
    d = join(d, egg(m, (0, 1.68, -.13), (.29, .19, .17), 30), .10)              # hump
    d = join(d, egg(m, (0, 1.24, -.01), (.225, .20, .165)), .12)               # belly
    d = join(d, egg(m, (0, 1.17, .075), (.17, .11, .10)), .07)                 # paunch
    d = join(d, egg(m, (0, 1.05, -.03), (.225, .14, .165)), .10)               # hips
    d = join(d, egg(m, (.10, 1.00, -.12), (.115, .12, .095)), .06)             # seat
    d = join(d, cone(m, (.05, 1.86, .10), (.36, 1.70, -.03), .105, .140), .10)  # shoulders slope straight from the head
    d = join(d, cone(m, (0, 1.74, .02), (0, 1.88, .17), .15, .115), .08)
    arm = egg(m, (.395, 1.650, -.03), (.150, .165, .150))
    arm = join(arm, cone(m, (.40, 1.62, -.02), (.62, 1.31, -.05), .108, .074), .06)
    arm = join(arm, egg(m, (.50, 1.50, .005), (.085, .13, .075), 0), .05)
    arm = join(arm, cone(m, (.62, 1.31, -.05), (.70, 1.17, -.03), .074, .088), .04)
    arm = join(arm, cone(m, (.70, 1.17, -.03), (.835, .955, .012), .086, .052), .05)
    hand = egg(m, (.872, .895, .030), (.042, .076, .084))
    hand = join(hand, cone(m, (.84, .95, .015), (.885, .87, .030), .050, .040), .03)
    for a, b, c, _ in FINGERS:
        f = join(cone(m, a, b, .0275, .0215), cone(m, b, c, .0225, .0160), .010)
        f = join(f, egg(m, b, (.0265, .0265, .0265)), .012)
        hand = join(hand, f, .014)
    a, b, c, _ = THUMB
    hand = join(hand, join(cone(m, a, b, .029, .021), cone(m, b, c, .021, .0145), .012), .022)
    arm = join(arm, hand, .03)
    d = join(d, arm, .06)
    # Legs like tree stumps under all that skin.
    leg = cone(m, (.145, 1.00, -.02), (.222, .60, .015), .150, .105)
    leg = join(leg, egg(m, (.222, .59, .035), (.098, .095, .095)), .05)
    leg = join(leg, cone(m, (.225, .57, .005), (.245, .32, -.045), .096, .104), .05)
    leg = join(leg, cone(m, (.245, .32, -.045), (.255, .13, -.035), .100, .080), .05)
    foot = join(egg(m, (.257, .070, -.050), (.072, .066, .085)), cone(m, (.257, .085, .0), (.266, .052, .135), .072, .056), .05)
    foot = join(foot, egg(m, (.300, .045, .10), (.05, .038, .07)), .03)
    for a, b, c in TOES:
        foot = join(foot, join(cone(m, a, b, .027, .024), egg(m, b, (.026, .022, .026)), .01), .014)
    leg = join(leg, foot, .05)
    d = join(d, leg, .055)
    # The head: low, long and bald, thrust forward.
    h = egg(m, HEAD + V(0, .035, -.02), (.118, .125, .150), 14)
    h = join(h, egg(m, (0, 1.900, .270), (.108, .115, .115)), .05)
    h = join(h, cone(m, (.030, 2.030, .345), (.082, 2.005, .315), .024, .020), .03)     # brow
    h = join(h, egg(m, (.082, 1.935, .325), (.032, .034, .048)), .03)                   # cheekbones
    h = join(h, egg(m, (0, 1.985, .352), (.020, .022, .020)), .020)                     # what is left of a nose
    h = join(h, egg(m, (.122, 1.955, .20), (.012, .034, .024)), .010)                   # ears
    ring = np.sqrt((np.sqrt((m[:, 0] / .95) ** 2 + ((m[:, 1] - 1.873) / 1.0) ** 2) - .086) ** 2 + ((m[:, 2] - .368 + m[:, 0] * .28 + np.abs(m[:, 1] - 1.873) * .10)) ** 2) - .0185
    h = join(h, ring, .022)                                                             # lips drawn back in a ring
    d = join(d, h, .05)
    # Creases run round the mouth.
    d = cut(d, gape(p), .008)
    tongue = egg(m, (0, 1.838, .310), (.036, .022, .085), 10)
    d = np.minimum(d, tongue)
    d = cut(d, eyes(m) * .018, .008)
    d = np.minimum(d, np.linalg.norm(m - V(.052, 1.983, .334), axis=1) - .0135)
    if fine:
        near = step(.05, .02, np.abs(d))
        h, _ = folds(p)
        inside = step(.012, -.002, gape(p))
        d = d - (h * (1 - inside) + (cloud(p * 11 + 8) - .5) * .010) * near
        # Wrinkles spread from the mouth like cracks round a hole.
        q = p - MOUTH
        ang, r = np.arctan2(q[:, 1] + .012, q[:, 0]), np.hypot(q[:, 0], q[:, 1] + .012)
        rays = np.abs(np.sin(ang * 9 + (noise(p * 30) - .5) * 2.2))
        d = d + step(.45, .0, rays) * .0050 * step(.075, .095, r) * step(.165, .115, r) * step(.10, .16, p[:, 2]) * near
        brow = np.abs(np.sin((p[:, 1] + (noise(p * 20) - .5) * .02) / .0185 * math.pi))
        d = d + step(.4, 0, brow) * .0035 * step(2.0, 2.02, p[:, 1]) * step(.18, .24, p[:, 2]) * near
    return d


COATS = {
    # skin, stain
    'coat1': (V(.400, .400, .375), V(.150, .135, .100)),
    'coat2': (V(.345, .365, .355), V(.120, .125, .095)),
}


def paint(p, n, coat, detail=True):
    skin, stain = COATS[coat]
    m = np.stack([np.abs(p[:, 0]), p[:, 1], p[:, 2]], 1)
    big, small, tiny = cloud(p * 2.6 + 3), cloud(p * 13), cloud(p * 60 + 2)
    _, crease = folds(p)
    c = skin * (.62 + .55 * small)[:, None] * (.86 + .28 * tiny)[:, None]
    # Bruised and marbled underneath.
    c = c + (V(.23, .21, .24) - c) * (step(.52, .70, cloud(p * 4.2 + 60)) * .55)[:, None]
    vein = 1 - step(0, .022, np.abs(cloud(p * 6.5 + 21) - .5))
    c = c * (1 - vein[:, None] * V(.42, .34, .24))
    # Sewage: brown low down, on its hands and in blots, black in every crease.
    low = step(.75, .05, p[:, 1] + (big - .5) * .7)
    hand = step(.55, .85, m[:, 0]) * .7
    dirt = np.clip(step(.42, .62, big * .55 + small * .45) * .68 + low * .72 + hand * (.35 + .5 * small), 0, .88)
    c = c * (1 - dirt[:, None]) + stain * (.35 + .9 * small)[:, None] * dirt[:, None]
    run = step(.56, .64, noise(np.stack([p[:, 0] * 30, p[:, 1] * 2.4, p[:, 2] * 30], 1))) * .45
    c = c * (1 - run[:, None] * V(.45, .55, .70))
    c = c * (1 - crease[:, None] * .90) + V(.022, .017, .012) * crease[:, None] * .90
    rough = .56 - .14 * step(.5, .7, small) + crease * .2
    # Eyes: black wells with a wet glint.
    e = step(1.9, .75, eyes(m))
    c = c * (1 - e[:, None] * .93) + V(.020, .010, .010) * e[:, None] * .93
    ball = step(.003, .0, np.linalg.norm(m - V(.052, 1.983, .334), axis=1) - .0135)
    c = c * (1 - ball[:, None]) + V(.09, .075, .060) * ball[:, None]
    rough = rough * (1 - ball) + .08 * ball
    # Lips raw as meat, gums and throat.
    g = gape(p)
    q = p - MOUTH
    front = step(.10, .18, p[:, 2])
    lip = step(.030, .008, g + (small - .5) * .022) * front
    raw = V(.215, .024, .020) * (.40 + 1.0 * small)[:, None]
    c = c * (1 - lip[:, None]) + raw * lip[:, None]
    within = step(.004, -.004, g) * front
    deep = step(-.02, -.10, q[:, 2])
    c = c * (1 - within[:, None]) + (V(.165, .016, .014) * (.45 + small)[:, None] * (1 - deep[:, None] * .93)) * within[:, None]
    rough = rough * (1 - lip * .75) + .17 * lip
    # What it ate, down its chin and chest, and on its claws.
    v = (p - MOUTH + V(0, .09, 0)) * np.where((p[:, 1] < MOUTH[1])[:, None], V(1.25, .42, .7), V(1.2, 1.7, .7))
    fed = step(.20, .04, np.linalg.norm(v, axis=1) + (small - .5) * .16 + (noise(np.stack([p[:, 0] * 42, p[:, 1] * 4, p[:, 2] * 12], 1)) - .5) * .14) * front
    fed = np.maximum(fed, step(.26, .06, np.linalg.norm(m - V(.95, .70, .07), axis=1) + (small - .5) * .22))
    fed = np.maximum(fed, step(.655, .70, cloud(p * 5.2 + 90)) * .75) * (1 - within)
    blood = V(.050, .0042, .0032) * (.35 + 1.1 * small)[:, None]
    c = c * (1 - fed[:, None] * .90) + blood * fed[:, None] * .90
    rough = rough - fed * .26
    nail = step(.012, .004, np.min([np.linalg.norm(m - t[2] - V(0, .008, -.006), axis=1) for t in TOES], 0) - .012)
    c = c * (1 - nail[:, None] * .8) + V(.075, .055, .030) * nail[:, None] * .8
    return np.clip(c, 0, 1), np.clip(rough, .1, 1), (tiny - .5) * .0022 + (cloud(p * 28 + 4) - .5) * .0035


def hard_parts():
    out = []
    dull = lambda n, k: np.tile(np.array(k) * rng.uniform(.62, .95), (n, 1))

    def spike(bone, at, tip, r, patch, tone):
        g = tooth(at, tip, r, patch)
        out.append((bone, g, dull(len(g[0]), tone)))
    # Two rings of crooked fangs that point inward.
    for row, (count, r, deep, long) in enumerate(((19, .073, -.012, .036), (15, .064, -.040, .030))):
        for i in range(count):
            a = (i + .5 * row + rng.uniform(-.22, .22)) / count * 2 * math.pi
            x, y = math.cos(a), math.sin(a)
            size = long * rng.uniform(.62, 1.35) * (1.25 if abs(y) > .55 else .85)
            at = MOUTH + V(x * r, y * r - .012, deep + rng.uniform(-.006, .006))
            tip = at + V(-x * size + rng.uniform(-.008, .008), -y * size, size * rng.uniform(.12, .5))
            spike('jaw' if y < -.12 else 'head', at, tip, .0072 * rng.uniform(.75, 1.2), 0, (1.0, .94, .82))
    for S, m in (('L', 1), ('R', -1)):
        k = V(m, 1, 1)
        for _, _, c, e in (*FINGERS, THUMB):
            spike('claw' + S if c is not THUMB[2] else 'hand' + S, (c + V(0, .012, -.004)) * k, e * k, .0125, 1, (1.0, .95, .85))
    return out


def tufts(co, nor, tri):
    return []


def hold(d, co, names):
    # The lower half of the face goes with the jaw, and hands do not pull on legs.
    q = co - MOUTH
    face = (co[:, 2] > .27) & (co[:, 1] > 1.72)
    low = face & (q[:, 1] < -.030)
    d[low, names.index('jaw')] -= .10
    d[~low, names.index('jaw')] += .25
    for i, n in enumerate(names):
        if n[:-1] in ('hand', 'grip', 'claw'):
            d[np.abs(co[:, 0]) < .66, i] += .3
    m = np.abs(co[:, 0])
    thumb = (co[:, 2] > .085) & (m > .82) & (co[:, 1] < .95)
    for n in ('gripL', 'gripR', 'clawL', 'clawR'):
        d[thumb, names.index(n)] += .2


if __name__ == '__main__':
    D.main('ghoul', BONES=BONES, body=body, paint=paint, hard_parts=hard_parts, tufts=tufts, hold=hold, COATS=COATS, BLEND=.030,
           BOX=(.0075, V(-1.10, -.03, -.38), V(1.10, 2.14, .47)), TRIS=11500, SIZE=1024,
           delicate=lambda co: (co[:, 2] > .2) & (co[:, 1] > 1.75) | (np.abs(co[:, 0]) > .83) | (co[:, 1] < .10))
