"""Sculpts The Attendant: a parking attendant in his uniform, and the five metre thing with the build of a gorilla that a bite turns him into.

    blender --background --python art/attendant_base.py                    (once: dresses the man, needs MPFB, see people.py)
    PART=man|body|cage blender --background --python art/attendant.py

Both are the same man. For the big one every bone of his is stretched (GROW), and muscles are laid over that. The file says how, so that the
game can shrink the big one back to a man and let him grow bone by bone. Clothes are asked for in places on the man (HOME), so whatever he wore
is still where it was, burst open. `cage` is his chest as it opens at the end. Sizes are those of a man of 1.8 metres; the big one is drawn S times
larger. The steps after that are those of dog.py, the gore is that of boss.py. Writes src/assets/models/attendant_<part>/.
"""
import json, math, os, sys
import numpy as np
import bpy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import dog as D
import boss as B
from dog import V, cloud, cone, cut, egg, join, noise, step
from boss import mix
from layers import Look, field

PART = os.environ.get('PART', 'body')
BIG = PART != 'man'
DRAFT = bool(os.environ.get('DRAFT'))
S = 3.0
K = S if BIG else 1.6  # how fine the grain of everything is
B.S = 1.
rng = np.random.default_rng(31)
TAU = 2 * math.pi
BASE = dict(np.load(os.path.join(D.HERE, 'library', 'attendant-base.npz')))
NAMES = [str(n) for n in BASE['names']]
MAN, MAN_TIP = dict(zip(NAMES, BASE['joints'].astype(np.float32))), dict(zip(NAMES, BASE['tips'].astype(np.float32)))
AT, TIP = dict(MAN), dict(MAN_TIP)
PARENT = {'hips': None, 'spine': 'hips', 'chest': 'spine', 'neck': 'chest', 'head': 'neck'}
for s in 'LR':
    PARENT |= {'clav' + s: 'chest', 'arm' + s: 'clav' + s, 'fore' + s: 'arm' + s, 'hand' + s: 'fore' + s, 'grip' + s: 'hand' + s, 'claw' + s: 'grip' + s, 'thigh' + s: 'hips', 'calf' + s: 'thigh' + s, 'foot' + s: 'calf' + s}
HOME = BASE['skin.co'].copy()


# ---------------------------------------------------------------- from a man to that
def stretch(way, along, thick):
    a = way / np.linalg.norm(way)
    return np.eye(3) * thick + np.outer(a, a) * (along - thick)


GROW = {n: np.eye(3) for n in NAMES}
RIGHT = 1.12  # his right arm is thicker


def grow():
    """Fills GROW, and moves the joints and all corners along."""
    new = {'hips': V(0, .70, 0), 'spine': V(0, .82, -.02), 'chest': V(0, 1.0, -.03), 'neck': V(0, 1.60, .17), 'head': V(0, 1.68, .25)}
    GROW['hips'], GROW['spine'], GROW['chest'] = np.diag([1.6, 1.35, 1.75]), np.diag([1.75, 1.5, 1.9]), np.diag([1.95, 1.5, 2.0])
    GROW['neck'], GROW['head'] = np.diag([1.75, 1.2, 1.7]), np.diag([1.34, 1.24, 1.26])
    for s, m in (('L', 1), ('R', -1)):
        fat = 1 if m > 0 else RIGHT
        way = lambda a, b: (MAN[b + s] - MAN[a + s]) / np.linalg.norm(MAN[b + s] - MAN[a + s])
        new['clav' + s], new['arm' + s] = V(m * .06, 1.54, .05), V(m * .43, 1.50, .0)
        GROW['clav' + s] = np.diag([2.1, 1.75, 1.95])
        for a, b, long, thick in (('arm', 'fore', .55, 2.5 * fat), ('fore', 'hand', .54, 2.65 * fat), ('thigh', 'calf', .285, 1.6), ('calf', 'foot', .25, 1.75)):
            if a == 'thigh':
                new['thigh' + s] = V(m * .195, .665, 0)
            new[b + s] = new[a + s] + way(a, b) * long
            GROW[a + s] = stretch(way(a, b), long / np.linalg.norm(MAN[b + s] - MAN[a + s]), thick)
        h = 2.35 * fat
        for n in ('hand', 'grip', 'claw'):
            GROW[n + s] = np.eye(3) * h
        new['grip' + s] = new['hand' + s] + (MAN['grip' + s] - MAN['hand' + s]) * h
        new['claw' + s] = new['grip' + s] + (MAN['claw' + s] - MAN['grip' + s]) * h
        GROW['foot' + s] = np.eye(3) * 1.55
        new['foot' + s][1] = MAN['foot' + s][1] * 1.55
    for tag in ('skin', 'shirt', 'shirt.thick', 'pants', 'pants.thick', 'boots', 'boots.thick'):
        co, w = BASE[tag + '.co'], BASE[tag + '.w']
        out = np.zeros_like(co, float)
        for i, n in enumerate(NAMES):
            hit = w[:, i] > 0
            out[hit] += ((co[hit] - MAN[n]) @ GROW[n].T + new[n]) * w[hit, i:i + 1]
        BASE[tag + '.co'] = out.astype(np.float32)
    for n in NAMES:
        TIP[n] = ((MAN_TIP[n] - MAN[n]) @ GROW[n].T + new[n]).astype(np.float32)
        AT[n] = np.asarray(new[n], np.float32)


if BIG:
    grow()
everything = np.concatenate([BASE[t + '.co'] for t in ('skin', 'boots', 'shirt')])
LO, HI = everything.min(0) - (.22 if BIG else .05), everything.max(0) + (.22 if BIG else .09)
VOX = (.006 if DRAFT else .0045) if BIG else .003
LOOKS = {}


def look(tag):
    if tag not in LOOKS:
        LOOKS[tag] = Look(BASE, tag, HOME if tag == 'skin' else None)
    return LOOKS[tag]


print('ATT fields', PART, LO, HI)
FS = field(BASE['skin.co'], BASE['skin.tri'], LO, HI, VOX, 18, 2 if BIG else 1)
FP, FB, FT = (field(BASE[t + '.thick.co'], BASE[t + '.thick.tri'], LO, HI, VOX, 10) for t in ('pants', 'boots', 'shirt'))
home = look('skin').homes(LO, HI, .03 if BIG else .02, 2)


# ---------------------------------------------------------------- muscles
def along(a, b, t, off=(0, 0, 0)):
    return AT[a] * (1 - t) + AT[b] * t + V(*off)


def beef(p):
    """All that swelled up on him, on both sides at once and thicker on his right."""
    m = p[:, 0] < 0
    q = p.copy(); q[:, 0] = np.abs(p[:, 0])
    k = np.where(m, RIGHT, 1.)
    a = lambda n, t, off=(0, 0, 0): along('arm' + n[0], 'fore' + n[0], t, off)
    f = lambda n, t, off=(0, 0, 0): along('fore' + n[0], 'hand' + n[0], t, off)
    fat = (k - 1) * .10
    out = egg(q, (.10, 1.58, -.09), (.21, .13, .19))                                     # the hump of his neck
    out = join(out, cone(q, (.08, 1.66, .06), (.40, 1.58, -.04), .115, .13), .05)        # from neck to shoulder
    out = join(out, egg(q, AT['armL'] + V(.05, .03, 0), (.185, .175, .185)) - fat, .035)  # shoulder
    out = join(out, egg(q, (.185, 1.33, .185), (.21, .145, .105)), .03)                  # chest
    out = join(out, egg(q, (.29, 1.16, -.06), (.155, .29, .20)), .05)                    # flank
    out = join(out, egg(q, (.17, 1.36, -.21), (.17, .20, .11)), .04)                     # shoulder blade
    for i in range(3):                                                                   # belly
        out = join(out, egg(q, (.075, 1.10 - i * .115, .235 + (i == 1) * .012), (.082, .062, .05)), .022)
    out = join(out, egg(p, (0, .90, .08), (.28, .23, .20)), .06)
    out = join(out, cone(q, a('L', .12, (.0, .03, .075)), a('L', .82, (0, 0, .07)), .085, .075) - fat, .025)
    out = join(out, cone(q, a('L', .10, (.03, .0, -.075)), a('L', .80, (.02, .02, -.06)), .105, .07) - fat, .025)
    out = join(out, egg(q, a('L', .52, (0, .0, .10)), (.10, .12, .085)) - fat, .02)
    out = join(out, cone(q, f('L', .02, (.03, .045, 0)), f('L', .52, (.02, .02, 0)), .140, .100) - fat, .03)
    out = join(out, cone(q, f('L', .05, (-.03, -.04, .0)), f('L', .60, (0, -.01, 0)), .118, .085) - fat, .02)
    out = join(out, egg(q, AT['foreL'] + V(-.01, .03, -.045), (.085, .085, .085)) - fat, .02)
    out = join(out, egg(q, (.12, .70, -.10), (.15, .14, .115)), .09)                     # behind
    out = join(out, cone(q, along('thighL', 'calfL', .1, (.04, 0, .06)), along('thighL', 'calfL', .85, (.02, 0, .04)), .125, .085), .03)
    out = join(out, cone(q, along('calfL', 'footL', .1, (.01, 0, -.05)), along('calfL', 'footL', .6, (0, 0, -.03)), .085, .05), .03)
    return out


# Lumps that belong on nobody: spot and size.
TUMOURS = [((.36, 1.66, -.13), .085), ((.27, 1.72, -.08), .055), ((.46, 1.62, -.17), .06), ((-.21, 1.60, -.27), .07), ((-.12, 1.68, -.22), .05), ((-.30, 1.02, -.22), .065), ((.60, 1.42, .10), .05)]


def flesh(p):
    if not BIG:
        return FS(p)
    d = join(FS(p), beef(p), .035)
    for at, r in TUMOURS:
        d = join(d, egg(p, at, (r, r * .92, r)), .018)
    # Grooves between the muscles: down the middle of the chest, and along his spine a ridge instead.
    x, y, z = p.T
    d = d + .022 * step(.045, .0, np.abs(x)) * step(.0, .1, z) * step(1.05, 1.2, y) * step(1.52, 1.42, y)
    knob = np.cos(((y - z * .35) / .083) * TAU) * .5 + .5
    d = d - .032 * (.35 + .65 * knob) * step(.052, .008, np.abs(x)) * step(-.05, -.14, z) * step(.82, .92, y)
    return d


# ---------------------------------------------------------------- where he burst
SPLITS = [  # middle, size, tilt of what tore open
    ((-.55, 1.52, .10), (.13, .15, .17)), ((-.60, 1.32, -.12), (.10, .20, .10)), ((-.94, .98, .24), (.11, .13, .16)), ((.86, 1.10, .16), (.10, .12, .13)),
    ((.0, 1.40, -.33), (.10, .36, .16)), ((.17, 1.31, .30), (.13, .055, .10)), ((-.31, 1.12, .10), (.10, .17, .13)), ((.21, .56, .13), (.07, .12, .08)), ((.40, 1.20, -.15), (.08, .16, .12)), ((.5, 1.4, .17), (.05, .11, .08)),
]
MOUTH = (AT['head'] + GROW['head'] @ V(0, -.038, .114)).astype(np.float32)
EYES = [((AT['head'] + GROW['head'] @ V(x, .031, .0905 if BIG else .0885)).astype(np.float32), r) for x, r in ((.031, .0205 if BIG else .0118), (-.031, .0155 if BIG else .0118))]


def torn(p):
    """Below zero where his skin could not follow."""
    if not BIG:
        return np.full(len(p), .05, np.float32)
    q = p * K
    d = np.full(len(p), 9., np.float32)
    jag = (cloud(q * 4.2 + 7) - .5) * .9 + (noise(q * 13) - .5) * .16
    for c, r in SPLITS:
        r = V(*r)
        d = np.minimum(d, (np.linalg.norm((p - V(*c)) / r, axis=1) - 1 + jag) * r.min())
    # Tears like stretched cloth, all over the thick parts.
    thin = noise(np.stack([q[:, 0] * 1.3 + q[:, 1] * 1.3, q[:, 1] * 5.4 - q[:, 0] * 5.4, q[:, 2] * 1.6], 1) + 11)
    d = np.minimum(d, (.80 - thin) * .11 + .05 * step(1.56, 1.66, p[:, 1]))
    # The corners of his mouth, up to his ears.
    m = np.linalg.norm((p - MOUTH - V(0, .012, -.055)) / V(.105, .036, .075), axis=1) - 1 + jag * .6
    return np.minimum(d, m * .036)


def fibre(p):
    """Coordinates in which muscle runs along the last axis."""
    q = p * K
    d = q.copy()
    out = np.zeros_like(q)
    s = np.sign(p[:, 0:1])
    for a, b, r in (('armL', 'foreL', .24), ('foreL', 'handL', .24)):
        u = AT[b] - AT[a]; u = u / np.linalg.norm(u)
        m = p.copy(); m[:, 0] = np.abs(p[:, 0])
        near = step(r, r - .06, cone(m, AT[a], AT[b], .0, .0))
        x = np.cross(u, V(0, 0, 1)); x /= np.linalg.norm(x); y = np.cross(u, x)
        g = np.stack([(m @ x) * K, (m @ y) * K, (m @ u) * K], 1)
        out = out * (1 - near[:, None]) + g * near[:, None]
        d = d * (1 - near[:, None])
    # On his trunk it fans out from the middle.
    fan = np.stack([d[:, 1] + np.abs(d[:, 0]) * .45, d[:, 2], np.abs(d[:, 0]) * .9], 1)
    return out + fan


def strings(p):
    g = fibre(p)
    return noise(g * V(15, 15, 1.1)) * .65 + noise(g * V(34, 34, 1.7) + 5) * .35


def ropes(p):
    """Veins as thick as fingers under skin about to split."""
    q = p * K
    a = np.abs(cloud(q * 1.15 + 21) - .5)
    b = np.abs(noise(q * 2.7 + 60) - .5)
    arms = step(.32, .5, np.abs(p[:, 0]))
    return np.maximum(step(.032, .004, a), step(.045, .005, b) * .6) * (.35 + .65 * arms) * step(1.72, 1.6, p[:, 1])


def maw(p):
    m, z = np.abs(p[:, 0]), p[:, 2] - MOUTH[2]
    if BIG:
        gap = np.abs(p[:, 1] - MOUTH[1] - m * .16) - .0145 - .008 * np.cos(p[:, 0] * 40)
        return np.maximum.reduce([gap, m - .086, -.105 - z])
    return np.maximum.reduce([np.abs(p[:, 1] - MOUTH[1] - m * .06) - .0042, m - .026, -.03 - z])


def sockets_of_eyes(p):
    d = np.full(len(p), 9, np.float32)
    k = 1.7 if BIG else .84
    for at, r in EYES:
        d = np.minimum(d, (np.linalg.norm((p - at - V(0, 0, .013 * k)) / (V(.0225, .0125 if not BIG else .015, .022) * k), axis=1) - 1) * .0125 * k)
    return d


def eyeballs(p):
    return np.minimum(*(np.linalg.norm(p - at, axis=1) - r for at, r in EYES))


def skinned(p, fine=True):
    d = flesh(p)
    q = p * K
    head = step(AT['neck'][1] + .02, AT['neck'][1] + .09, p[:, 1]) * step(.24, .16, np.abs(p[:, 0]))
    if BIG:
        d = d - .010 * step(.034, .0, np.linalg.norm((np.stack([np.abs(p[:, 0]), p[:, 1], p[:, 2]], 1) - AT['head'] - V(.045, .066, .125)) / V(1.8, .7, 1), axis=1)) * 1.6
    if not fine:
        return d
    if BIG:
        d = d - (cloud(q * 2.6) - .5) * .012 * (1 - head * .7) - (cloud(q * 9) - .5) * .0045
        d = d - ropes(p) * .0095 * (1 - head * .6)
        d = d - B.boils(q * 1.25, 5.) * .012 * (1 - head)
        t = torn(p)
        whole = d
        # Under the skin the muscle itself, in strands, pushing out of the gap.
        meat = flesh(p) + .010 - (strings(p) - .5) * .020 - step(-.005, -.05, t) * .012
        d = np.minimum(cut(whole, np.maximum(t, -(whole + .03)), .003), np.maximum(meat, t - .003))
        d = d - step(.010, .002, np.abs(t - .006)) * .005  # its edge curls up
        d = np.minimum(d, np.maximum(flesh(p) + .012 + (cloud(q * 11) - .5) * .003, np.maximum(np.abs(p[:, 0]) - .036, np.maximum(t, p[:, 2]))))  # knobs of his spine
    d = cut(d, maw(p), .003 if BIG else .002)
    return np.minimum(cut(d, sockets_of_eyes(p), .005 if BIG else .003), eyeballs(p))


# ---------------------------------------------------------------- what he wears, asked for in places on the man
def shreds(p):
    q = p * K
    return (cloud(q * 2.4 + 3) - .5) * .20 + (noise(q * V(9, 3, 9)) - .5) * .07


def armholes(h):
    m = np.stack([np.abs(h[:, 0]), h[:, 1], h[:, 2]], 1)
    return cone(m, MAN['armL'] + V(.002, .04, 0), MAN['foreL'], .083, .11)


def vest_edge(p, h):
    """Below zero where his yellow vest is, in metres on the man."""
    x, y, z = h.T
    front = np.where(z > .02, .018 + step(1.40, 1.52, y) * .045 - np.abs(x), -1.)
    d = np.maximum.reduce([.93 - y, y - 1.53 - z * .25, front, -armholes(h), np.abs(x) - .215, WAIST - .02 - p[:, 1] if BIG else -y])
    if BIG:
        r = shreds(p)
        spine = np.where(z < .03, .035 + .05 * step(1.0, 1.4, y) - np.abs(x), -1.)   # split all down his back
        shoulder = .10 - np.maximum(np.abs(x + .19) - .03, 1.33 - y) * 1.
        open_ = np.where(z > .0, step(.0, .06, z) * .075 - np.abs(x), -1.)
        d = np.maximum.reduce([d, spine + r * .5, shoulder - .10 + r * .3, open_ + r * .5, 1.02 + .10 * np.sin(x * 23) - y + r * .6, .02 - .22 + np.linalg.norm((h - V(-.17, 1.17, .08)) / V(1, 1.6, 1), axis=1) * -1 + .13 + r * .4])
    return d


def shirt_edge(p, h):
    x, y, z = h.T
    if not BIG:
        return np.full(len(p), -1., np.float32)
    r = shreds(p)
    collar = np.maximum(np.abs(y - 1.52 - z * .1) - .020, np.linalg.norm(h[:, [0, 2]] - V(0, .02), axis=1) - .125)
    left = np.maximum.reduce([.05 - x, 1.16 - y, x - .27, y - 1.53, h[:, 2] - .12]) + r * .55  # his left shoulder and half a sleeve
    waist = np.maximum(np.abs(y - 1.0) - .075, np.abs(x) - .3) + r * .55
    return np.minimum(np.minimum(collar, left), waist)


def pants_edge(p, h):
    y = h[:, 1]
    if not BIG:
        return y - 1.02
    r = shreds(p)
    low = np.where(p[:, 0] > 0, .50, .42)
    split = .055 - np.abs(np.abs(h[:, 0]) - .19) * 1.2 - np.maximum(0, y - .80) * .5 - np.abs(h[:, 2]) * .9  # the seam on the outside
    return np.maximum.reduce([y - 1.08, p[:, 1] - WAIST, np.abs(h[:, 0]) - .28, low - y + r * .8, split + r * .45])


WAIST = float(AT['hips'][1]) + (.10 if BIG else .012)
CAP = AT['head'] + (V(.012, .142, .018) if BIG else V(0, .103, .019))
TIP_ = (math.radians(-10), math.radians(-13)) if BIG else (math.radians(-6), 0.)
CAP_SIZE = 1.13 if BIG else .94


def cap_space(p):
    q = p - CAP
    s, c = math.sin(TIP_[1]), math.cos(TIP_[1])
    q = np.stack([q[:, 0] * c + q[:, 1] * s, q[:, 1] * c - q[:, 0] * s, q[:, 2]], 1)
    s, c = math.sin(TIP_[0]), math.cos(TIP_[0])
    return np.stack([q[:, 0], q[:, 1] * c + q[:, 2] * s, q[:, 2] * c - q[:, 1] * s], 1) / CAP_SIZE


def cap(p):
    """A peaked cap, flat on top, as car parks give to those who are to look official."""
    q = cap_space(p)
    x, y, z = q.T
    r = np.sqrt((x / .92) ** 2 + (z / 1.10) ** 2)
    band = np.maximum(np.abs(r - .087) - .0045, np.abs(y + .010) - .024)
    crown = np.maximum(r - .118 - .012 * step(.0, .1, z), np.abs(y - .034 - z * .16) - .011 - .010 * step(.13, .03, r)) - .006
    side = np.maximum(np.abs(r - .088 - (y - .012) * 1.35) - .005, np.abs(y - .022) - .014)
    drop = y + .022 + np.maximum(0, z - .08) * .62
    peak = np.maximum(np.maximum(np.sqrt((x / .92) ** 2 + ((z - .034) / 1.05) ** 2) - .108, .087 - r), np.abs(drop) - .0035)
    badge = np.maximum(np.sqrt((x / .021) ** 2 + ((y - .022) / .024) ** 2) * .021 - .021, np.abs(z - .118 - y * .1) - .012)
    return np.minimum.reduce([band, crown, side, peak, badge]) * CAP_SIZE


def rim_spot(way):
    """Where a line from his middle comes out at the belt."""
    t = np.arange(0, .7, .002, dtype=np.float32)
    w = V(*way) / np.linalg.norm(way)
    q = V(0, WAIST, 0) + t[:, None] * w
    return q[np.nonzero(flesh(q) < 0)[0].max()], w


BOXED, BOX_WAY = rim_spot((-1, 0, .55))
BUCKLE, _ = rim_spot((0, 0, 1))
G = 1.55 if BIG else 1.


def machine(p):
    """The ticket machine on his belt."""
    side = np.cross(BOX_WAY, V(0, 1, 0))
    q = p - BOXED - BOX_WAY * .022 * G
    a, b, c = np.abs(q @ side) - .034 * G, np.abs(q[:, 1] + .02 * G) - .052 * G, np.abs(q @ BOX_WAY) - .021 * G
    box = np.maximum(np.maximum(a, b), c)
    slot = np.maximum(np.abs(q @ side) - .022 * G, np.maximum(np.abs(q[:, 1] + .045 * G) - .004 * G, .012 * G - q @ BOX_WAY))
    return cut(box, slot, .001) - .003


def dressed(p, fine=True):
    """Distances to trousers, shirt, vest, boots, cap, belt and ticket machine."""
    h, own = home(p), flesh(p)
    weave = (cloud(p * K * 3.4 + 9) - .5) * (.012 if BIG else .004) if fine else 0
    if BIG:
        trousers = np.maximum(np.minimum(FP(p), own - .011) + weave, pants_edge(p, h) * 1.4)
        shirt = np.maximum(own - .010 + weave, shirt_edge(p, h) * 1.5)
        vest = np.maximum(own - .019 + weave, vest_edge(p, h) * 1.5)
        boots = np.maximum(FB(p) - .002, .115 - h[:, 1] + shreds(p) * .3)  # only the shafts are left
        belt = np.maximum.reduce([own - .021, np.abs(p[:, 1] - WAIST + p[:, 2] * .04) - .026, np.abs(p[:, 0]) - .42])
    else:
        trousers = np.maximum(FP(p) - .001, h[:, 1] - 1.03)
        shirt = np.maximum(np.minimum(FT(p), np.maximum(own - .006, np.maximum(1.0 - p[:, 1], np.maximum(p[:, 1] - 1.44, np.abs(p[:, 0]) - .2)))), .92 - h[:, 1])
        vest = np.maximum(np.minimum(FT(p), own) - .011 + weave, vest_edge(p, h))
        boots = FB(p)
        belt = np.maximum.reduce([np.minimum(FP(p), own) - .008, np.abs(p[:, 1] - WAIST) - .017, np.abs(p[:, 0]) - .3])
    buckle = np.maximum(np.abs(p[:, 0]) - .026 * G, np.maximum(np.abs(p[:, 1] - WAIST) - .020 * G, np.abs(p[:, 2] - BUCKLE[2] - .010 * G) - .005 * G))
    return [trousers, shirt, vest, boots, cap(p), np.minimum(belt, buckle), machine(p)]


def body(p, fine=True):
    return np.minimum.reduce([skinned(p, fine), *dressed(p, fine)])


# ---------------------------------------------------------------- colour
def dead(q, lum, stretched):
    """Skin pulled so tight that what is under it shows: grey and waxen where it is thick, purple and yellow where it is about to go."""
    big, small, tiny = cloud(q * .8 + 3), cloud(q * 3.4), cloud(q * 13 + 2)
    c = mix(V(.205, .165, .125) + 0 * q, V(.125, .120, .085), step(.42, .62, big))
    c = mix(c, V(.115, .042, .050), step(.47, .64, cloud(q * 1.25 + 40)) * .75)
    c = mix(c, V(.165, .060, .040), stretched * .6)
    c = c * (.35 + 1.1 * lum)[:, None] * (.42 + .98 * small)[:, None] * (.76 + .48 * tiny)[:, None]
    sore = step(.58, .67, cloud(q * 3.6 + 60))
    c = mix(c, V(.10, .013, .010) * (.4 + small)[:, None], sore * .8)
    return c, .50 - sore * .18 + (tiny - .5) * .2 - stretched * .14, small, tiny


def stripe(h):
    """Bands of silver on his vest: two round his trunk and one over each shoulder. 1 on them."""
    x, y, z = h.T
    round_ = np.minimum(np.abs(y - 1.02), np.abs(y - 1.165))
    over = np.where(y > 1.165, np.abs(np.abs(x) - .108), 9.)
    return np.minimum(round_, over)


LETTERS = {'P': ['110', '101', '110', '100', '100'], 'A': ['010', '101', '111', '101', '101'], 'R': ['110', '101', '110', '101', '101'], 'K': ['101', '110', '100', '110', '101'], 'I': ['111', '010', '010', '010', '111'], 'N': ['101', '111', '111', '111', '101'], 'G': ['111', '100', '101', '101', '111']}


def lettering(h, word, y0, tall):
    """Black block letters across his back."""
    x, y = -h[:, 0], h[:, 1]
    cell = tall / 5
    wide = len(word) * 4 - 1
    # Seen from behind, his left is the reader's left.
    i, j = np.floor((x + wide * cell / 2) / cell).astype(int), np.floor((y0 + tall / 2 - y) / cell).astype(int)
    on = np.zeros(len(h), bool)
    for n, w in enumerate(word):
        for r, row in enumerate(LETTERS[w]):
            for k, bit in enumerate(row):
                if bit == '1':
                    on |= (i == n * 4 + k) & (j == r)
    return on & (h[:, 2] < 0)


def paint(p, n, coat, detail=True):
    q = p * K
    small, tiny = cloud(q * 4), cloud(q * 14 + 2)
    if not detail:  # hair
        return np.tile(V(.040, .028, .018), (len(p), 1)) * (.4 + 1.1 * rng.random(len(p)))[:, None], small, small
    h = home(p)
    layers = np.stack([skinned(p), *dressed(p)], 1)
    kind = np.argmin(layers, 1)
    c, rough, bump = np.zeros((len(p), 3), np.float32), np.full(len(p), .8, np.float32), np.zeros(len(p), np.float32)
    grime = step(.42, .68, cloud(q * 1.4 + 12) * .6 + small * .4) * (1. if BIG else .25)

    i = kind == 0
    if i.any():
        P_, Q_ = p[i], q[i]
        src, _, _ = look('skin').color(P_)
        m = maw(P_)
        if BIG:
            t = torn(P_)
            tight = step(.05, .0, t)
            vein = ropes(P_)
            c_, r_, sm, ti = dead(Q_, src.mean(1), tight)
            c_ = mix(c_, V(.050, .016, .040) * (.5 + sm)[:, None], vein * .8)
            blister = B.boils(Q_ * 1.25, 5.) * step(1.72, 1.6, P_[:, 1])
            c_ = mix(c_, V(.30, .23, .07) * (.4 + blister)[:, None], step(.4, .85, blister) * .7)
            line = strings(P_)
            hole = step(.002, -.003, t)
            meat = mix(V(.055, .007, .006) + 0 * P_, V(.23, .030, .022), step(.35, .65, line))
            meat = mix(meat, V(.10, .012, .022), step(.5, .65, cloud(Q_ * 1.7 + 44)) * .7)
            meat = mix(meat, V(.38, .26, .19), step(.70, .80, line) * .7)  # sinews
            fat = step(-.022, -.008, t) * step(.4, .55, cloud(Q_ * 5 + 11))
            meat = mix(meat, V(.36, .24, .09) * (.5 + .7 * sm)[:, None], fat * .7)
            knob = step(.034, .026, np.abs(P_[:, 0])) * (P_[:, 2] < 0) * step(.45, .8, np.cos(((P_[:, 1] - P_[:, 2] * .35) / .083) * TAU) * .5 + .5)
            meat = mix(meat, V(.42, .32, .19) * (.35 + .85 * sm)[:, None], knob * .9)
            c_ = mix(c_, V(.07, .009, .008) * (.4 + sm)[:, None], step(.028, .0, t) * .75)
            c_, r_ = mix(c_, meat, hole), r_ * (1 - hole) + (.24 + .2 * ti) * hole
            c_ = mix(c_, V(.045, .008, .007) * (.5 + sm)[:, None], step(.014, .002, np.abs(m)) * .8)
            c_ = mix(c_, V(.085, .012, .010) * (.3 + sm)[:, None] * step(-.10, .0, P_[:, 2] - MOUTH[2])[:, None], step(.002, -.002, m))
            deep = step(.026, -.004, sockets_of_eyes(P_))
            c_ = mix(c_, V(.030, .007, .008) * (.5 + sm)[:, None], deep * .85)
            nail = 0
        else:
            sm, ti, hole, line = small[i], tiny[i], np.zeros(len(P_)), 0
            flush = step(.10, .0, np.abs(P_[:, 1] - AT['head'][1] - .02)) * step(.02, .1, P_[:, 2])
            c_ = src * mix(V(1.0, .93, .88) + 0 * P_, V(1.12, .84, .80), flush * .7)
            r_ = np.full(len(P_), .52)
            shaven = step(.0, -.02, P_[:, 1] - MOUTH[1] - .012) * step(-.085, -.06, P_[:, 1] - MOUTH[1]) * step(.03, .07, P_[:, 2]) * step(1.5, 1.6, P_[:, 1])
            c_ = mix(c_, c_ * V(.62, .66, .70), shaven * .6)
            c_ = mix(c_, V(.030, .008, .006) + 0 * P_, step(.002, -.001, m))
            c_ = mix(c_, c_ * V(.9, .55, .5), step(.007, .002, np.abs(m)) * .7)
        for e, (at, size) in enumerate(EYES):
            ball, way = step(.0012, .0002, np.linalg.norm(P_ - at, axis=1) - size), np.arccos(np.clip(((P_ - at) @ V(0, -.10, .995)) / size, -1, 1))
            if BIG:
                lines = (1 - step(0, .05, np.abs(noise(Q_ * 50) - .5))) * step(.3, 1.0, way)
                white = mix(V(.55, .46, .28) + 0 * P_, V(.32, .015, .010), np.clip(lines + step(.7, 1.3, way) * .8 + (e == 0) * .5, 0, 1))
                white = mix(white, V(.50, .30, .04) if e == 0 else V(.40, .42, .34), step(.62, .52, way))
            else:
                white = mix(V(.60, .56, .50) + 0 * P_, V(.07, .11, .13), step(.62, .54, way))
            white = mix(white, V(.006, .005, .005), step(.28, .22, way))
            c_, r_ = mix(c_, white, ball), r_ * (1 - ball) + .10 * ball
        c[i], rough[i] = c_, r_
        bump[i] = (ti - .5) * .0022 * (1 if BIG else .3) + src.mean(1) * .004 + (line * .004 * hole if BIG else 0)

    def cloth(j, tag, tone, base_rough, lum_at, wool):
        i = kind == j
        if not i.any():
            return
        src, _, uv = look(tag).color(p[i])
        lum = np.clip(src.mean(1) / lum_at, .35, 1.6)
        c_ = V(*tone) * lum[:, None] * (.8 + .4 * small[i])[:, None]
        thread = noise(q[i] * V(wool, wool, wool))
        c_ = c_ * (.82 + .36 * thread)[:, None]
        c[i] = mix(c_, V(.030, .022, .014) * (.6 + .6 * tiny[i])[:, None], np.clip(grime[i] * .62, 0, .9))
        rough[i], bump[i] = base_rough, thread * .0010 + noise(q[i] * V(7, 11, 7)) * .002

    lum = {t: float(np.median((BASE[t + '.tex'].astype(np.float32) / 255) ** 2.2)) + 1e-3 for t in ('pants', 'shirt')}
    cloth(1, 'pants', (.030, .032, .040), .9, lum['pants'], 60)
    cloth(2, 'shirt', (.024, .040, .085), .9, lum['shirt'], 70)

    i = kind == 3
    if i.any():
        P_, Q_, H_ = p[i], q[i], h[i]
        net = noise(Q_ * V(46, 46, 46))
        c_ = V(.42, .55, .020) * (.72 + .4 * small[i])[:, None] * (.8 + .4 * net)[:, None]
        band = step(.0255, .0235, stripe(H_))
        edge = step(.034, .032, stripe(H_)) * (1 - band)
        c_ = mix(c_, V(.55, .13, .015), edge)
        c_ = mix(c_, V(.44, .46, .48) * (.75 + .4 * tiny[i])[:, None], band)
        word = lettering(H_, 'PARKING', 1.265, .046)
        c_ = mix(c_, V(.012, .012, .012), word * 1.)
        seam = step(.006, .003, np.abs(vest_edge(P_, H_) + .008)) if not BIG else np.zeros(len(P_))
        c_ = mix(c_, V(.02, .02, .02), seam)
        c[i] = mix(c_, V(.045, .034, .016) * (.6 + .6 * tiny[i])[:, None], np.clip(grime[i] * (.62 - .2 * band), 0, .9))
        rough[i], bump[i] = .78 - band * .35, net * .0008 + noise(Q_ * V(8, 13, 8)) * .003
    i = kind == 4
    if i.any():
        c[i] = V(.016, .013, .011) * (.6 + small[i])[:, None]
        rough[i], bump[i] = .42 + .3 * grime[i], (tiny[i] - .5) * .002
    i = kind == 5
    if i.any():
        x, y, z = cap_space(p[i]).T
        r = np.sqrt((x / .92) ** 2 + (z / 1.10) ** 2)
        c_ = V(.016, .024, .055) * (.75 + .5 * noise(q[i] * 60))[:, None]
        band = step(.0125, .0115, np.abs(y + .006)) * step(.12, .11, r)
        c_ = mix(c_, V(.42, .55, .02), band)
        peak = (z > .05) & (y < -.012) & (r > .094)
        c_ = np.where(peak[:, None], V(.010, .010, .011), c_)
        shield = np.sqrt((x / .021) ** 2 + ((y - .022) / .024) ** 2)
        on = (shield < 1.02) & (z > .09)
        u, v = x / .021, (y - .022) / .024
        # A white P on blue, for parking.
        letter = ((np.abs(u + .28) < .16) & (np.abs(v) < .62)) | ((np.hypot(u - .05, v - .25) < .42) & (np.hypot(u - .05, v - .25) > .17) & (u > -.3))
        plate = np.where(letter[:, None], V(.75, .75, .72), V(.012, .055, .26))
        plate = np.where((shield > .84)[:, None], V(.55, .42, .14), plate)
        c_ = np.where(on[:, None], plate, c_)
        c[i] = mix(c_, V(.032, .024, .015) * (.6 + .6 * tiny[i])[:, None], np.clip(grime[i] * .5, 0, .9) * (1 - .6 * on))
        rough[i] = np.where(peak, .22, np.where(on, .3, .85))
    i = kind == 6
    if i.any():
        metal = np.maximum(np.abs(p[i][:, 0]) - .03 * G, np.abs(p[i][:, 2] - BUCKLE[2] - .01 * G) - .008 * G) < 0
        c[i] = np.where(metal[:, None], V(.40, .38, .33) * (.4 + .7 * small[i])[:, None], V(.013, .010, .008) * (.6 + small[i])[:, None])
        rough[i] = np.where(metal, .3, .5)
    i = kind == 7
    if i.any():
        face = (p[i] - BOXED) @ BOX_WAY > .036 * G
        screen = face & (np.abs(p[i][:, 1] - BOXED[1] - .008 * G) < .014 * G)
        c[i] = np.where(screen[:, None], V(.09, .16, .11), V(.028, .029, .031) * (.7 + .5 * small[i])[:, None])
        rough[i] = np.where(screen, .12, .5)

    if BIG:
        # What ran out of him.
        f = p - MOUTH
        red = step(.07, .0, torn(p) + (small - .5) * .05) * .85
        red = np.maximum(red, step(.30, .05, np.linalg.norm(f * V(1.3, .55, 1) * np.where(f[:, 1:2] > 0, 2.4, 1.), axis=1) + (small - .5) * .16) * step(-.02, .08, f[:, 2] + .06))
        bite = MAN['neck'] + V(-.055, -.045, .02)
        red = np.maximum(red, step(.12, .02, np.linalg.norm(h - bite, axis=1) + (small - .5) * .06))
        for s in 'LR':
            red = np.maximum(red, step(.36, .08, np.linalg.norm(p - AT['claw' + s], axis=1) + (small - .5) * .24) * .9)
        red = np.maximum(red, step(.65, .72, cloud(q * 1.3 + 90)) * .7)
        inside = np.where(kind == 0, 1 - step(.004, -.004, torn(p)) * .75, 1.)
        c, rough = B.bloody(c, rough, q, red * inside)
    return np.clip(c, 0, 1), np.clip(rough, .08, 1), bump


def slope(f, p, e=.0012):
    """As in dog.py. The last look at each pixel also gets the wrinkles that came with the clothes."""
    e = e * (1.5 if BIG else .9)
    g = np.stack([f(p + V(*o)) - f(p - V(*o)) for o in ((e, 0, 0), (0, e, 0), (0, 0, e))], 1)
    g = g / np.maximum(1e-9, np.linalg.norm(g, axis=1, keepdims=True))
    if f is body and e > .0015:
        own = dressed(p)
        for k, tag in ((0, 'pants'), (1, 'shirt')):
            i = np.nonzero((np.abs(own[k]) < .005) & (np.abs(f(p)) < .005))[0]
            if len(i):
                g[i] += look(tag).color(p[i])[1] * .8
        g = g / np.maximum(1e-9, np.linalg.norm(g, axis=1, keepdims=True))
    return g


# ---------------------------------------------------------------- teeth, rags, tickets, hair
RAGS = [(.30, .36, .02), (.012, .020, .043), (.015, .016, .020)]


def body_parts():
    out = []
    names = list(NAMES)
    if BIG:
        for m in (-1, 1):
            for i in range(9):
                a = (i + .5) * .165
                x, z = m * .078 * math.sin(a), MOUTH[2] - .006 - .078 * (1 - math.cos(a))
                up = MOUTH[1] + abs(x) * .16
                for bone, way in (('head', 1), ('jaw', -1)):
                    if rng.random() > .17:
                        long, r = (.050 if i == 2 else .031) * rng.uniform(.6, 1.35), rng.uniform(.0075, .0105) if i != 2 else .012
                        q = [(x + rng.uniform(-.001, .001), up + way * .020, z), (x, up + way * (.020 - long * .55), z + .005), (x + rng.uniform(-.009, .009), up + way * (.020 - long), z + rng.uniform(-.004, .010))]
                        g = B.horn(q, [r, r * .85, r * .12], 6, 0)
                        out.append((bone, g, B.tones(g, (.55, .40, .22), (.95, .85, .60), 6)))
        # Strands of cheek between his jaws.
        for m in (-1, 1):
            for i in range(4):
                x, z = m * rng.uniform(.062, .082), MOUTH[2] - rng.uniform(.03, .08)
                g = B.string((x, MOUTH[1] + .035, z), (x * .98, MOUTH[1] - .022, z + rng.uniform(-.01, .01)), .0055)
                k = len(g[0]) // 5
                out.append((['head'] * (3 * 5) + ['jaw'] * (len(g[0]) - 15), g, B.tones(g, (.22, .025, .02), (.12, .012, .01), 5)))
        # Rags hang from every torn edge.
        co = BASE['skin.co']
        cand = co[rng.choice(len(co), 26000, replace=False)].astype(np.float32)
        h = home(cand)
        for f_, off, tone, many in ((vest_edge, .02, RAGS[0], 34), (shirt_edge, .012, RAGS[1], 16), (pants_edge, .012, RAGS[2], 30)):
            near = np.nonzero((np.abs(f_(cand, h)) < .012) & (np.abs(h[:, 0]) < .24) & (h[:, 1] < 1.5))[0]
            for k in rng.choice(near, min(many, len(near)), replace=False):
                a = cand[k]; g_ = D.slope(flesh, a[None], .004)[0]
                a = a - g_ * (flesh(a[None])[0] - off)
                fall = V(rng.uniform(-.3, .3), -1, rng.uniform(-.3, .3)); fall = fall - g_ * min(0, fall @ g_)
                long, wide = rng.uniform(.05, .17), rng.uniform(.006, .014)
                q = [a - g_ * .012, a + g_ * .012 + fall * long * .3, a + g_ * .018 + fall * long * .7, a + g_ * .014 + fall * long]
                w = look('skin').weights(a[None])[0]
                g = B.horn(q, [wide, wide * .9, wide * .6, .001], 4, 0)
                t = tuple(x * rng.uniform(.35, .9) for x in tone)
                out.append((names[int(w.argmax())], g, B.tones(g, t, tuple(x * .4 for x in t), 4)))
    # A strip of tickets hangs out of the machine.
    side = np.cross(BOX_WAY, V(0, 1, 0))
    a = BOXED + BOX_WAY * .046 * G - V(0, .045 * G, 0)
    steps = 9 if BIG else 4
    pts = [a + V(0, -.024 * G * i, 0) + BOX_WAY * (.010 * math.sin(i * 1.3) + .012) * G + side * .006 * math.sin(i * 2.1) * G for i in range(steps)]
    for x, y in zip(pts, pts[1:]):
        g = B.horn([x, (x + y) / 2, y], [.011 * G, .0135 * G, .011 * G], 4, 0)
        out.append(('hips', g, B.tones(g, (.62, .60, .52), (.50, .47, .40), 4)))
    return out


def tufts(co, nor, tri):
    """Hair under his cap and a moustache, on both of them."""
    P_ = co[tri]; mid = P_.mean(1)
    area = np.linalg.norm(np.cross(P_[:, 1] - P_[:, 0], P_[:, 2] - P_[:, 0]), axis=1)
    k = 1.28 if BIG else 1.
    f = (mid - MOUTH) / k
    lip = step(.036, .028, np.abs(f[:, 0])) * step(.004, .008, f[:, 1]) * step(.024, .018, f[:, 1]) * step(-.05, -.02, f[:, 2]) * 3
    h = (mid - AT['head']) / k
    hair = step(.012, -.02, h[:, 2]) * step(.115, .10, h[:, 1]) * step(.02, .05, h[:, 1])
    own = np.abs(skinned(mid, False)) < .02 * k
    want = (lip + hair) * own * (torn(mid) > .002)
    out = []
    if want.sum() <= 0:
        return out
    for t in rng.choice(len(tri), 190, p=area * want / (area * want).sum()):
        w = rng.dirichlet((1, 1, 1))
        a, n = (P_[t] * w[:, None]).sum(0), (nor[tri[t]] * w[:, None]).sum(0)
        n /= np.linalg.norm(n)
        beard = lip[t] > hair[t]
        flow = (V(np.sign(f[t, 0]) * .9, -1, .1) if beard else V(0, -1, -.25)) + V(*rng.normal(0, .15, 3))
        flow -= n * (flow @ n) * .85; flow /= max(1e-6, np.linalg.norm(flow))
        side = np.cross(flow, n); side /= max(1e-6, np.linalg.norm(side))
        d = flow * .93 + n * rng.uniform(.10, .30)
        long, wide = rng.uniform(.012, .019) * k if beard else rng.uniform(.028, .045) * k, (.010 if beard else .020) * k
        j, s = rng.integers(D.TUFTS), side if rng.random() < .55 else side * .4 + n * .9
        root, end = a - n * .002, a + d * long
        pts = [root - s * wide / 2, root + s * wide / 2, end + s * wide * .5, end - s * wide * .5]
        u0, u1, v0, v1 = (j * 96 + 2) / D.SIZE, (j * 96 + 94) / D.SIZE, 1 - .5 / D.SIZE, (int(D.SIZE * D.BODY) + 7) / D.SIZE
        out.append((a, n, pts, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]))
    return out


plainly = lambda v: tuple(float(x) for x in v)
BONES = {n: (PARENT[n], plainly(AT[n]), plainly(TIP[n]), .05) for n in NAMES}
BONES['jaw'] = ('head', plainly(AT['head'] + (V(0, .008, .015) if BIG else V(0, .018, .012))), plainly(MOUTH + V(0, -.05, 0)), .03)


def weights(co, bones):
    co = np.asarray(co, np.float32)
    names = list(bones)
    w = np.zeros((len(co), len(names)), np.float32)
    o = .035 if BIG else .012
    for d in ((0, 0, 0), (o, 0, 0), (-o, 0, 0), (0, o, 0), (0, -o, 0), (0, 0, o), (0, 0, -o)):
        w[:, :len(NAMES)] += look('skin').weights(co + V(*d))
    k = 1.6 if BIG else 1.
    f = (co - MOUTH) / k
    chin = step(-.062, -.045, f[:, 2]) * step(.0, -.003, f[:, 1] - np.abs(f[:, 0]) * (.16 if BIG else .06)) * step(-.075, -.05, f[:, 1]) * step(.075, .058, np.abs(f[:, 0]))
    w *= (1 - chin)[:, None]
    w[:, names.index('jaw')] = chin * 7
    hat = cap(co) < .004
    w[hat] = 0; w[hat, names.index('head')] = 1
    m = machine(co) < .004
    w[m] = 0; w[m, names.index('hips')] = 1
    keep = np.sort(w, 1)[:, -4][:, None]
    w = np.where(w >= np.maximum(keep, .02 * w.sum(1, keepdims=True)), w, 0)
    return w / w.sum(1, keepdims=True)


def make(name):
    vox = (.0085 if DRAFT else .0062) if BIG else .0034
    D.main(name, BONES=BONES, body=body, paint=paint, hard_parts=body_parts, tufts=tufts, hold=lambda *_: None, weights=weights, slope=slope, COATS={'coat1': None},
           BOX=(vox, LO + (.12 if BIG else .02), HI - (.12 if BIG else .02)), TRIS=36000 if BIG else 13000, SIZE=1024 if DRAFT or not BIG else 2048,
           delicate=lambda co: (np.linalg.norm(co - AT['head'], axis=1) < (.3 if BIG else .2)) | (np.minimum(np.linalg.norm(co - AT['gripL'], axis=1), np.linalg.norm(co - AT['gripR'], axis=1)) < (.26 if BIG else .1)))
    path = os.path.join(D.MODELS, name, name + '.json')
    data = json.load(open(path))
    r = lambda v: [round(float(x), 5) for x in np.ravel(v)]
    if BIG:
        # How to make a man of him again: for each bone where it was and what undoes its stretch.
        data['man'] = {n: {'at': r(MAN[n]), 'less': r(np.linalg.inv(GROW[n]))} for n in NAMES}
        data['man']['jaw'] = {'at': r(MAN['head'] + V(0, .018, .012)), 'less': r(np.linalg.inv(GROW['head']))}
    json.dump(data, open(path, 'w'))


# ---------------------------------------------------------------- his chest, open
DEEP, WIDE = V(0, 1.27, .13), V(.215, .27, .175)
HINGE = V(.185, 1.27, .185)


def ribs(p):
    """Bent round the inside of the hole. Those in front swing out with the flesh on them."""
    k = ((p[:, 1] - np.abs(p[:, 0]) * .30) / .088) % 1 - .5
    shell = egg(p, DEEP, WIDE - .034)
    return np.maximum(np.sqrt(shell ** 2 + (k * .088) ** 2) - .0165, np.abs(p[:, 1] - DEEP[1]) - .225)


def cage(p, fine=True):
    q = p * K
    out = egg(p, DEEP, WIDE)
    grain = (strings(p) - .5) * .018 + (cloud(q * 5) - .5) * .014 if fine else 0
    jag = (cloud(q * 3.1 + 4) - .5) * .09 + (noise(q * 9) - .5) * .03
    z, x = p[:, 2], np.abs(p[:, 0])
    wall = np.maximum(out - .004, -(out + .030 + grain))
    bowl = np.maximum(wall, z - .172 + jag * .35)
    doors = np.maximum(wall, np.maximum(.192 - z, .010 + np.maximum(0, jag) * .5 - x))
    bone = ribs(p)
    broken = x - .045 - .05 * noise(np.stack([p[:, 1] * 11, np.sign(p[:, 0]) * 3, p[:, 0] * 0], 1))
    d = np.minimum(join(bowl, np.maximum(bone, z - .170), .008), join(doors, np.maximum(np.maximum(bone, .194 - z), -broken), .008))
    return d


def paint_cage(p, n, coat, detail=True):
    q = p * K
    small, tiny = cloud(q * 4), cloud(q * 14 + 2)
    if not detail:
        return np.tile(V(.2, .02, .02), (len(p), 1)), small, small
    out, line = egg(p, DEEP, WIDE), strings(p)
    c = mix(V(.050, .005, .006) + 0 * p, V(.27, .030, .024), step(.32, .68, line))
    c = mix(c, V(.42, .28, .20), step(.70, .80, line) * .6)
    c = mix(c, V(.40, .27, .10) * (.5 + .7 * small)[:, None], step(-.018, -.010, out) * step(.0, -.008, out) * .8)
    bone = step(.005, .0, ribs(p))
    c = mix(c, V(.56, .44, .28) * (.35 + .85 * small)[:, None], bone)
    c = mix(c, V(.16, .012, .010), step(.5, .66, cloud(q * 2.8 + 12)) * .6 * bone)
    skin_, rough, _, _ = dead(q, np.full(len(p), .5), step(.4, .6, small))
    c = mix(c, skin_, step(-.006, .0, out))
    c = c * (1 - .72 * step(.13, -.02, p[:, 2]))[:, None]
    c, rough = B.bloody(c, np.full(len(p), .24) + bone * .1 + tiny * .1, q, step(.42, .6, cloud(q * 1.7 + 9)) * .7)
    return np.clip(c, 0, 1), np.clip(rough, .08, 1), line * .004


def cage_parts():
    """Strands that hang across the opening and tear."""
    out = []
    for _ in range(26):
        m, y = rng.choice((-1, 1)), rng.uniform(1.06, 1.48)
        a = V(m * rng.uniform(.02, .16), y, .20 + rng.uniform(.04, .09))
        g = B.horn([a, a + V(-m * .02, -.03, .01), a + V(-m * .03, -.09, .01), a + V(-m * .03, -rng.uniform(.10, .2), .012)], [.007, .005, .004, .001], 4, 0)
        out.append(('ribL' if m > 0 else 'ribR', g, B.tones(g, (.30, .035, .025), (.10, .010, .008), 4)))
    return out


def make_cage():
    bones = {'chest': (None, plainly(AT['chest']), plainly(DEEP), .05)}
    for s, m in (('L', 1), ('R', -1)):
        bones['rib' + s] = ('chest', plainly(HINGE * V(m, 1, 1)), plainly(V(0, 1.27, .3)), .05)

    def share(co, _):
        co = np.asarray(co); front = co[:, 2] > .182
        return np.stack([~front, front & (co[:, 0] > 0), front & (co[:, 0] <= 0)], 1).astype(np.float32)

    D.main('attendant_cage', BONES=bones, body=cage, paint=paint_cage, hard_parts=cage_parts, tufts=lambda *_: [], hold=lambda *_: None, weights=share, slope=D.slope, COATS={'coat1': None},
           BOX=(.005, V(-.25, .97, -.08), V(.25, 1.57, .34)), TRIS=7000, SIZE=1024, delicate=lambda co: np.zeros(len(co), bool))


if __name__ == '__main__':
    print('ATT joints', {n: np.round(AT[n], 3).tolist() for n in ('head', 'armL', 'foreL', 'handL', 'gripL', 'clawL', 'footL')}, 'mouth', MOUTH, 'cap', CAP, 'box', BOXED)
    make_cage() if PART == 'cage' else make('attendant_' + PART)
