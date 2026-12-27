"""Sculpts the news anchor: a thin man in a perfect suit, made up for the camera, whose jaw comes apart in the middle and all the way to his ears.

    blender --background --python art/anchor_base.py               (once: dresses him, needs MPFB, see people.py)
    PART=body|hair|stump blender --background --python art/anchor.py

`hair` sits on his head and outlives it. `stump` is what is left on his collar when the head has burst. All three have the same joints.
The steps after that are those of dog.py. Writes src/assets/models/anchor_<part>/.
"""
import math, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import dog as D
import boss as B
from dog import V, cloud, cone, cut, join, noise, step
from boss import mix
from layers import Grid, Look, field

PART = os.environ.get('PART', 'body')
HAIR, STUMP = PART == 'hair', PART == 'stump'
K = 1.6  # how fine the grain of everything is
B.S = 1.
rng = np.random.default_rng(61)
BASE = dict(np.load(os.path.join(D.HERE, 'library', 'anchor-base.npz')))


def thin(v):
    """Narrower than anybody should be, but for his head."""
    v = v.astype(np.float32).copy(); k = .885 + .115 * step(1.50, 1.585, v[:, 1])
    v[:, 0] *= k; v[:, 2] *= k
    return v


for key in list(BASE):
    if key.endswith('.co') or key in ('joints', 'tips'):
        BASE[key] = thin(BASE[key])
NAMES = [str(n) for n in BASE['names']]
AT, TIP = dict(zip(NAMES, BASE['joints'])), dict(zip(NAMES, BASE['tips']))
PARENT = {'hips': None, 'spine': 'hips', 'chest': 'spine', 'neck': 'chest', 'head': 'neck'}
for s in 'LR':
    PARENT |= {'clav' + s: 'chest', 'arm' + s: 'clav' + s, 'fore' + s: 'arm' + s, 'hand' + s: 'fore' + s, 'grip' + s: 'hand' + s, 'claw' + s: 'grip' + s, 'thigh' + s: 'hips', 'calf' + s: 'thigh' + s, 'foot' + s: 'calf' + s}
everything = np.concatenate([BASE[t + '.co'] for t in ('skin', 'boots', 'suit')])
LO, HI = everything.min(0) - .05, everything.max(0) + .05
VOX = .003
LOOKS = {}


def look(tag):
    if tag not in LOOKS:
        LOOKS[tag] = Look(BASE, tag)
    return LOOKS[tag]


FS = field(BASE['skin.co'], BASE['skin.tri'], LO, HI, VOX, 18)
FC, FB = (field(BASE[t + '.thick.co'], BASE[t + '.thick.tri'], LO, HI, VOX, 10) for t in ('suit', 'boots'))


def filled(step_=.006):
    """Below zero in the air between him and his suit. The suit is a thin shell, and would come out in shreds."""
    dims = np.ceil((HI - LO) / step_).astype(int)
    p = np.stack(np.meshgrid(*(np.arange(d) for d in dims), indexing='ij'), -1).reshape(-1, 3).astype(np.float32) * step_ + LO
    solid = np.concatenate([(FC(q) < .005) | (FS(q) < .002) | (FB(q) < .003) for q in np.array_split(p, 40)]).reshape(dims)

    def grow(a):
        b = a.copy()
        for k in range(3):
            lo, hi = [slice(None)] * 3, [slice(None)] * 3; lo[k], hi[k] = slice(0, -1), slice(1, None)
            b[tuple(lo)] |= a[tuple(hi)]; b[tuple(hi)] |= a[tuple(lo)]
        return b
    out = np.zeros(dims, bool); out[0] = True
    while True:
        more = grow(out) & ~solid
        if (more == out).all():
            break
        out = more
    held = grow(~out & ~solid) & ~out
    held[:, int((1.535 - LO[1]) / step_):] = False  # not his nostrils and what is behind his eyes
    print('ANCHOR filled', held.sum(), 'of', held.size)
    return Grid(np.where(held, -.006, .006).astype(np.float32), LO, step_)


AIR = filled()
MOUTH = V(0, 1.6490, .146)
EYES = [(V(x, 1.7165, .1225), .0125) for x in (.0312, -.0312)]
NECK = 1.578  # above this everything goes with his head


# ---------------------------------------------------------------- the jaw
def grin(p):
    """Height above the line along which his face opens: along the lips, up over the cheeks, to just under the ears."""
    m = np.abs(p[:, 0]); back = np.clip((MOUTH[2] - .012 - p[:, 2]) / .085, 0, 1.2)
    return p[:, 1] - MOUTH[1] - .018 * back ** 1.5 + .0016 * np.sin(m * 420) * step(.0, .02, back - .2)


HINGE = V(.058, 1.672, .052)


def split(p):
    """Below zero in the gap: one to both ears, one down the middle of the chin and under it."""
    m, z = np.abs(p[:, 0]), p[:, 2]
    far = (HINGE[2] + .012 - z)  # it stops in front of the ear
    wide = .0032 * step(-.004, -.03, far) + .0004
    a = np.maximum(np.abs(grin(p)) - wide, far)
    jag = .0022 * np.sin(p[:, 1] * 310) + .0016 * np.sin(p[:, 1] * 730 + 1) + .0014 * np.sin(z * 520)
    b = np.maximum.reduce([np.abs(p[:, 0] + jag * step(1.645, 1.630, p[:, 1])) - .0028, grin(p), .070 - z, 1.575 - p[:, 1]])
    # What is behind them: a throat that is too big for him.
    hole = (np.linalg.norm((p - V(0, 1.6475, .095)) / V(.040, .0165, .042), axis=1) - 1) * .0165
    return np.minimum.reduce([a, b, hole])


def eyes(p):
    return np.minimum(*(np.linalg.norm(p - at, axis=1) - r for at, r in EYES))


def sockets(p):
    d = np.full(len(p), 9, np.float32)
    for at, r in EYES:
        q = p - at - V(0, .0004 - .10 * 0, .012)
        d = np.minimum(d, (np.linalg.norm(q / V(.0148, .0070, .016), axis=1) - 1) * .007)
    return d


def flesh(p):
    d = FS(p)
    m = p.copy(); m[:, 0] = np.abs(p[:, 0])
    for at, r, deep in ((V(.054, 1.660, .098), .026, .0065), (V(.066, 1.755, .085), .024, .0035), (V(.031, 1.700, .128), .013, .0022)):
        d = d + deep * step(1, .2, np.linalg.norm((m - at) / r, axis=1))
    # Cheekbones and brow that caught the light for thirty years.
    for at, r, high in ((V(.050, 1.694, .112), .017, .0038), (V(.030, 1.737, .140), .016, .0022), (V(.010, 1.612, .142), .016, .0040)):
        d = d - high * step(1, .1, np.linalg.norm((m - at) / r, axis=1))
    # Folds from the nose to the corners of his mouth.
    fold = np.abs((m[:, 0] - .021) - (1.678 - p[:, 1]) * .42) + .3 * np.abs(p[:, 1] - 1.667) * step(.012, .02, np.abs(p[:, 1] - 1.667))
    d = d + .0022 * step(.004, .0, fold) * step(.10, .12, p[:, 2])
    hand = np.minimum(np.linalg.norm(m - AT['gripL'], axis=1), np.linalg.norm(m - AT['handL'], axis=1))
    # Under his clothes there is less of him, or he shows through every fold.
    return d + .0022 * step(.12, .06, hand) + .012 * step(.0015, -.0025, FC(p)) * step(1.56, 1.53, p[:, 1])


def skinned(p, fine=True):
    d = flesh(p)
    if not fine:
        return d
    near = step(.03, .02, np.abs(d)); q = p * K
    d = d - (cloud(q * 9) - .5) * .0009 * near
    d = cut(d, split(p), .0012)
    return np.minimum(cut(d, sockets(p), .0022), eyes(p))


# ---------------------------------------------------------------- the suit
def lapel(p):
    """0 to 1 on the lapels, and how near their edge is."""
    x, y = np.abs(p[:, 0]), p[:, 1]
    v = .066 * np.clip((y - 1.225) / .265, 0, 1) ** .9                       # the opening
    out = v + .046 * step(1.222, 1.285, y) * (1 - .10 * step(1.40, 1.44, y))
    notch = np.maximum(np.abs(y - 1.415 - (x - .10) * .55) - .0045, .082 - x)
    d = np.maximum.reduce([v - x, x - out, 1.225 - y, y - 1.500, -notch])
    return np.where(p[:, 2] > .02, d, 9.)


def sheet(p):
    """What the clothes are at a place: 0 jacket and trousers, 1 shirt, 2 tie."""
    src, _, _ = look('suit').color(p)
    lo = src.min(1)
    front = (p[:, 2] > 0) & (np.abs(p[:, 0]) < .09) & (p[:, 1] > 1.2)
    kind = np.where((lo > .30) & (p[:, 1] > 1.2), 1, 0)
    # Half of the tie is dark in its picture, so it is told by where it is.
    tie = front & (np.abs(p[:, 0]) < .009 + .021 * np.clip((1.47 - p[:, 1]) / .13, 0, 1) * step(1.20, 1.30, p[:, 1]) + .012 * step(1.455, 1.475, p[:, 1])) & (p[:, 1] < 1.522) & (lapel(p) > .0)
    # The front of the shirt likewise: whatever is between the lapels.
    inside = front & (np.abs(p[:, 0]) < .066 * np.clip((p[:, 1] - 1.225) / .265, 0, 1) ** .9) & (p[:, 1] < 1.50)
    kind = np.where((p[:, 1] < 1.49) & ~inside, 0, np.where(inside, 1, kind))
    collar = front & (p[:, 1] >= 1.49) & (np.abs(p[:, 0]) < .062)
    knot = front & (p[:, 1] > 1.47) & (p[:, 1] < 1.564) & (np.abs(p[:, 0]) < .0145 + .30 * np.maximum(0, p[:, 1] - 1.520))
    return np.where(tie | knot, 2, np.where(collar, 1, kind))


def torn(p):
    """Below zero where cables will come through the back of the jacket."""
    d = np.full(len(p), 9., np.float32)
    for x, y, r in BACKS:
        q = p - V(x, y, 0); a = np.arctan2(q[:, 1], q[:, 0]); rag = 1 + .35 * np.sin(a * 5 + x * 90) + .2 * np.sin(a * 11 + y * 70)
        d = np.minimum(d, np.hypot(q[:, 0], q[:, 1] * .75) - r * rag)
    return np.where(p[:, 2] < -.02, d, 9.)


BACKS = [(s * x, y, .011) for s in (1, -1) for x, y in ((.052, 1.455), (.082, 1.385), (.050, 1.315))]


def suited(p, fine=True):
    d = np.minimum(FC(p) - .0012, AIR(p))
    if not fine:
        return d
    q = p * K; near = step(.02, .012, np.abs(d))
    lap, pocket = lapel(p), np.maximum.reduce([np.abs(p[:, 1] - 1.045) - .022, np.abs(np.abs(p[:, 0]) - .112) - .062, -p[:, 2] + .01])
    d = d - .0042 * step(.0015, -.0015, lap) - .0028 * step(.001, -.0015, pocket)
    # Folds where a jacket has them: at the button and in the elbows.
    pull = np.sin((p[:, 1] - 1.13 + np.abs(p[:, 0]) * .9 * np.sign(p[:, 1] - 1.13)) * 110) * np.exp(-np.abs(p[:, 1] - 1.13) * 16) * step(.13, .03, np.abs(p[:, 0])) * step(0, .04, p[:, 2])
    d = d - pull * .0013 * near
    for s in (1, -1):
        e = p - AT['foreL'] * V(s, 1, 1); d = d - np.sin(e @ V(s * .62, -.78, 0) * 150) * np.exp(-(np.linalg.norm(e, axis=1) / .055) ** 2) * .0011
        k = p - AT['calfL'] * V(s, 1, 1); d = d - np.sin(k[:, 1] * 95 + p[:, 0] * 50) * np.exp(-(np.linalg.norm(k, axis=1) / .09) ** 2) * .0009
        # The crease in his trousers.
        x = np.abs(p[:, 0] * s - np.interp(p[:, 1], (.1, .54, 1.02), (AT['footL'][0], AT['calfL'][0], AT['thighL'][0])))
        d = d - .0030 * step(.006, .0, x) * step(.98, .90, p[:, 1]) * step(.0, .03, np.abs(p[:, 2]))
    d = d - (cloud(q * V(3, 1.6, 3) + 9) - .5) * .0022 * near
    return np.maximum(d, -torn(p) * .8)


def square(p):
    """A handkerchief in his breast pocket."""
    x, y = p[:, 0] - .098, p[:, 1] - 1.352
    top = .013 - np.abs(np.modf((x + .1085) / .025)[0] - .5) * .020
    return np.maximum.reduce([np.abs(FC(p) - .0025) - .0032, np.abs(x) - .025, -y - .006, y - top, -p[:, 2]])


def clip(p):
    """The little microphone on his lapel."""
    a = V(-.060, 1.325, .0); z = CLIP_Z
    return np.minimum(cone(p, V(a[0], a[1], z), V(a[0], a[1] + .020, z + .002), .0062, .0070), cone(p, V(a[0], a[1] - .012, z - .002), V(a[0], a[1], z), .0035, .0035))


zs = np.linspace(.03, .2, 300); line = np.stack([np.full(300, -.060), np.full(300, 1.325), zs], 1).astype(np.float32)
CLIP_Z = float(zs[np.nonzero(FC(line) < 0)[0].max()]) + .008


def dressed(p, fine=True):
    return [suited(p, fine), FB(p), square(p), clip(p)]


# ---------------------------------------------------------------- the hair
def line(p):
    """Height above the line his hair grows from."""
    z, m = p[:, 2], np.abs(p[:, 0])
    low = np.interp(z, (-.05, -.02, .02, .046, .060, .078, .094, .112, .128, .16), (1.640, 1.645, 1.668, 1.712, 1.716, 1.722, 1.762, 1.786, 1.790, 1.790)).astype(np.float32)
    # Temples that have gone back a little, and a point in the middle.
    return p[:, 1] - low - .010 * step(.020, .046, m) * step(.09, .11, z) * step(.066, .050, m)


PARTING = .034


def hair(p):
    q = p - V(0, 1.735, .045)
    up, x = line(p), p[:, 0]
    top = step(1.765, 1.815, p[:, 1])
    # Combed from a parting on his left, up and back from the forehead in one wave.
    wave = np.exp(-(((p[:, 2] - .112) / .040) ** 2)) * step(1.775, 1.80, p[:, 1])
    rise = .0065 + .0135 * top + .019 * wave * step(.062, .02, np.abs(x + .006)) + .003 * step(.03, -.03, p[:, 2])
    way = np.arctan2(x - PARTING, .22 - p[:, 2]) * 1.0
    grain = x - PARTING + (p[:, 2] - .05) * np.where(x < PARTING, .55, -.35) * top
    side = p[:, 1] * .55 + p[:, 2] * .85
    lock = np.where(top > .5, grain, side)
    comb = np.sin(lock * 520 + np.sin(p[:, 2] * 38) * 1.2) * (.0004 + .0007 * top) + np.sin(lock * 1270 + p[:, 2] * 60) * .0006 + (cloud(np.stack([lock * 60, p[:, 2] * 9, p[:, 1] * 5], 1)) - .5) * .0050
    groove = .010 * np.exp(-((x - PARTING - (.09 - p[:, 2]) * .06) / .0032) ** 2) * top * step(-.02, .02, p[:, 2])
    d = FS(p) - rise - comb + groove
    edge = -up * .75 + (noise(np.stack([p[:, 0] * 300, p[:, 1] * 40, p[:, 2] * 300], 1)) - .5) * .004
    ear = (np.linalg.norm((np.stack([np.abs(x), p[:, 1], p[:, 2]], 1) - V(.082, 1.694, .040)) / V(.022, .034, .024), axis=1) - 1) * .022
    inside = -(FS(p) + .004)  # a shell, for when it is all that is left
    return np.maximum.reduce([d, edge, -ear, inside, way * 0 - 1])


# ---------------------------------------------------------------- what is left on his collar
def stump(p):
    a = np.arctan2(p[:, 2] - .02, p[:, 0]); r = np.hypot(p[:, 0], p[:, 2] - .02)
    top = 1.588 + .012 * np.sin(a * 3 + .5) + .010 * np.sin(a * 7 + 1) + .007 * np.sin(a * 13) - .034 * step(.052, .0, r) + .040 * np.exp(-((a - 2.6) / .30) ** 2) * step(.03, .045, r)
    q = p * K
    d = np.maximum(FS(p) - .001 + (cloud(q * 14) - .5) * .004, p[:, 1] - top)
    pipe = np.maximum(np.abs(np.hypot(p[:, 0] + .004, p[:, 2] - .048) - .0125) - .0028, p[:, 1] - 1.584 - .003 * np.sin(a * 4))
    bone = np.maximum(np.hypot(p[:, 0], p[:, 2] + .012) - .0165 - .003 * np.sin(p[:, 1] * 260), p[:, 1] - 1.608 - .006 * np.sin(a * 5))
    gullet = np.hypot(p[:, 0] + .004, p[:, 2] - .048) - .0095
    return np.maximum(np.minimum.reduce([np.maximum(d, -np.maximum(gullet, 1.55 - p[:, 1])), pipe, bone]), 1.530 - p[:, 1])


def body(p, fine=True):
    if HAIR:
        return hair(p)
    if STUMP:
        return stump(p)
    return np.minimum.reduce([skinned(p, fine), *dressed(p, fine)])


# ---------------------------------------------------------------- colour
def grey(p, small):
    """Silver, darker underneath and at the back."""
    side = np.stack([(p[:, 0] - PARTING) * 210, p[:, 2] * 14, p[:, 1] * 100], 1)
    fine = noise(side) * .6 + noise(side * 2.3 + 5) * .4
    c = mix(V(.33, .325, .315) + 0 * p, V(.105, .100, .098), step(.02, -.06, p[:, 2]) * .55 + step(1.76, 1.70, p[:, 1]) * .35)
    return c * (.45 + 1.0 * fine)[:, None], fine


def paint(p, n, coat, detail=True):
    q = p * K
    small, tiny = cloud(q * 4), cloud(q * 14 + 2)
    if not detail:
        return np.tile(V(.3, .3, .3), (len(p), 1)), small, small
    if HAIR:
        c, fine = grey(p, small)
        root = step(.012, .0, line(p)); c = c * (1 - .35 * root)[:, None]
        under = step(-.0015, -.003, FS(p)); c = mix(c, V(.10, .035, .028) + 0 * p, under)
        return np.clip(c, 0, 1), np.clip(.36 + .22 * fine, .1, 1), fine * .0014
    if STUMP:
        a = V(.20, .018, .013) * (.35 + 1.0 * small)[:, None]
        c = mix(a, V(.07, .006, .005) + 0 * p, step(.45, .6, tiny))
        bone = step(.0025, .0, np.hypot(p[:, 0], p[:, 2] + .012) - .0195) * step(1.570, 1.577, p[:, 1])
        c = mix(c, V(.52, .42, .28) * (.5 + small)[:, None], bone * .85)
        ring = step(.0035, .001, np.abs(np.hypot(p[:, 0] + .004, p[:, 2] - .048) - .0125)) * step(1.566, 1.574, p[:, 1])
        c = mix(c, V(.42, .22, .19) + 0 * p, ring * .8)
        fat = step(.004, .0015, np.abs(FS(p) + .004)) * step(.5, .62, cloud(q * 6)) * step(.2, .7, n[:, 1])
        c = mix(c, V(.48, .33, .12) + 0 * p, fat * .7)
        out = step(-.0025, -.0005, FS(p)) * (1 - bone)
        c = mix(c, V(.24, .15, .115) * (.4 + small)[:, None], out * step(.5, .35, cloud(q * 3 + 9)) * .8)
        return np.clip(c, 0, 1), .26 + .25 * tiny, tiny * .002

    kind = np.argmin(np.stack([skinned(p), *dressed(p)], 1), 1)  # in that order
    c, rough, bump = np.zeros((len(p), 3), np.float32), np.full(len(p), .8, np.float32), np.zeros(len(p), np.float32)
    i = kind == 0
    if i.any():
        P_, Q_ = p[i], q[i]
        sm, ti = small[i], tiny[i]
        src, _, _ = look('skin').color(P_); lum = src.mean(1); lum = np.clip(lum / .42, .3, 1.35)
        m, x, y, z = np.abs(P_[:, 0]), P_[:, 0], P_[:, 1], P_[:, 2]
        # He has been dead for a while. On his face there is a tan out of a jar, and it ends at the jaw.
        dead = mix(V(.27, .275, .215) + 0 * P_, V(.17, .15, .165), step(.42, .66, cloud(Q_ * 1.6 + 3)))
        vein = step(.030, .004, np.abs(cloud(Q_ * V(5, 3, 5) + 60) - .5)) * step(.4, .6, cloud(Q_ * 1.4 + 8))
        dead = mix(dead, V(.085, .070, .115) + 0 * P_, vein * .55)
        mask = step(1.598, 1.612, y + (sm - .5) * .014 - m * .10) * step(.040, .062, z + (sm - .5) * .02)
        crack = step(.020, .003, np.abs(cloud(Q_ * 8 + 31) - .5)) * step(.48, .62, cloud(Q_ * 2.3 + 11))
        tan = V(.50, .255, .130) * (.92 + .16 * sm)[:, None]
        blush = step(1, .2, np.linalg.norm((np.stack([m, y, z], 1) - V(.052, 1.690, .105)) / V(.024, .018, .03), axis=1))
        tan = mix(tan, V(.50, .150, .095) + 0 * P_, blush * .45)
        c_ = mix(dead * (.6 + .6 * sm)[:, None], tan, mask * (1 - crack * .85))
        c_ = c_ * (lum ** .8)[:, None]
        # Lips, brows and lids.
        g = grin(P_)
        lip = step(.0115, .0075, np.abs(g)) * step(.026, .021, m + np.abs(g) * .8) * step(.125, .132, z)
        c_ = mix(c_, V(.36, .100, .080) + 0 * P_, lip * .7)
        brow = np.abs(y - 1.7375 - .006 * np.sin((m - .012) / .046 * 2.6)) - .0042 * step(.062, .02, m)
        hairs = noise(np.stack([x * 500 + y * 260, y * 120, z * 60], 1))
        c_ = mix(c_, V(.15, .145, .14) * (.3 + hairs)[:, None], step(.0015, -.0008, brow) * step(.010, .014, m) * step(.062, .055, m) * step(.08, .09, z) * .92)
        so = sockets(P_); c_ = mix(c_, V(.10, .040, .045) + 0 * P_, step(.0042, .0002, so) * .8)
        c_ = mix(c_, V(.16, .115, .125) * (.6 + sm)[:, None], step(1, .3, np.linalg.norm((np.stack([m, y, z], 1) - V(.032, 1.702, .128)) / V(.018, .010, .03), axis=1)) * .55)
        # Along the splits the skin is dry, and behind it he is raw.
        sp = split(P_)
        c_ = mix(c_, V(.17, .028, .022) + 0 * P_, step(.0024, .0004, sp) * .85)
        deep = step(-.0010, -.0035, FS(P_)) * step(.0045, .001, np.abs(sp))
        raw = mix(V(.30, .026, .020) + 0 * P_, V(.10, .008, .008), step(.40, .62, ti * .5 + sm * .5)); raw = mix(raw, V(.46, .16, .13) + 0 * P_, step(.60, .72, cloud(Q_ * V(3, 14, 6))) * .6)
        c_ = mix(c_, raw, deep)
        r_ = np.where(mask > .5, .50, .62) + (ti - .5) * .12; r_ = r_ * (1 - deep) + .20 * deep
        # Stubble under where the hair sits.
        scalp = step(.0, .006, line(P_)); c_ = mix(c_, V(.13, .115, .105) * (.4 + hairs)[:, None], scalp * .8)
        # Clean nails.
        for at, r in EYES:
            ball, way = step(.0012, .0002, np.linalg.norm(P_ - at, axis=1) - r), np.arccos(np.clip(((P_ - at) @ V(0, -.02, 1.)) / r, -1, 1))
            white = mix(V(.70, .68, .62) + 0 * P_, V(.40, .06, .045), step(.7, 1.2, way) * .7 + step(.02, .004, np.abs(cloud(Q_ * 26) - .5)) * .4 * step(.5, .7, way))
            white = mix(white, V(.46, .60, .68), step(.52, .47, way)); white = mix(white, V(.10, .16, .22), step(.05, .0, np.abs(way - .50)))
            white = mix(white, V(.10, .13, .16), step(.20, .15, way))   # milky
            c_, r_ = mix(c_, white, ball), r_ * (1 - ball) + .07 * ball
        c[i], rough[i], bump[i] = c_, r_, (ti - .5) * .0006 + lum * .0018 - crack * mask * .0010
    i = kind == 1
    if i.any():
        P_, Q_ = p[i], q[i]
        sm, ti = small[i], tiny[i]; x, y, z = P_.T
        what, lap = sheet(P_), lapel(P_)
        thread = noise(Q_ * V(95, 95, 95)); twill = .5 + .5 * np.sin((x + y + z * .6) * 1900)
        navy = V(.020, .031, .066) * (.72 + .40 * thread + .12 * twill)[:, None]
        inner = np.linalg.norm(P_ * V(1, 0, 1), axis=1)
        stripe = step(.0011, .0004, np.abs(np.modf((np.abs(x) + 10) / .0165)[0] - .5) * .0165) * step(.34, .30, np.abs(x)) * step(.03, .10, inner)
        navy = mix(navy, V(.075, .095, .15) + 0 * P_, stripe * .55 * (lap > 0))
        navy = mix(navy, V(.017, .022, .040) * (.8 + .4 * thread)[:, None], step(.001, -.001, lap) * .7)
        navy = navy * (1 - .55 * step(.0022, .0003, np.abs(lap)))[:, None]
        pocket = np.maximum(np.abs(y - 1.045) - .022, np.abs(np.abs(x) - .112) - .062); navy = navy * (1 - .55 * step(.0020, .0003, np.abs(pocket)) * (z > .01))[:, None]
        navy = navy * (1 - .7 * step(.0016, .0004, np.abs(x + .004)) * (z > .03) * step(1.225, 1.22, y) * step(.88, .90, y))[:, None]
        shirt = V(.70, .71, .72) * (.90 + .10 * thread)[:, None]
        shirt = shirt * (1 - .35 * step(.0012, .0003, np.abs(np.abs(x) - .034 + (y - 1.545) * .55)) * step(1.50, 1.51, y))[:, None]
        band = np.modf((x * .8 + y + 5) / .016)[0]
        tie = np.where((band < .22)[:, None], V(.42, .40, .36), V(.235, .012, .020)) * (.72 + .5 * noise(Q_ * V(40, 130, 40)))[:, None]
        tie = tie * (.55 + .45 * step(.0, .010, np.abs(y - 1.518)))[:, None]
        c_ = np.where((what == 0)[:, None], navy, np.where((what == 1)[:, None], shirt, tie))
        # A finger of white cuff.
        for s in (1, -1):
            a, b = AT['foreL'] * V(s, 1, 1), AT['handL'] * V(s, 1, 1); along = ((P_ - a) @ (b - a)) / ((b - a) @ (b - a))
            c_ = mix(c_, V(.70, .71, .72) + 0 * P_, step(CUFF - .055, CUFF - .050, along) * (x * s > .3))
        rim = step(.007, .001, torn(P_)); c_ = mix(c_, V(.055, .006, .006) * (.5 + sm)[:, None], rim * .9)
        c_ = c_ * (.86 + .28 * sm)[:, None]
        r_ = np.where(what == 0, .78, np.where(what == 1, .80, .42)) - .05 * (ti - .5)
        c[i], rough[i], bump[i] = c_, r_, thread * .0005 * (what < 2)
    i = kind == 2
    if i.any():
        c[i] = V(.012, .011, .011) * (.8 + .5 * small[i])[:, None]; rough[i] = .16 + .1 * small[i]; bump[i] = 0
    i = kind == 3
    if i.any():
        c[i] = V(.72, .72, .72) * (.75 + .3 * noise(q[i] * 60))[:, None]; rough[i] = .7
    i = kind == 4
    if i.any():
        mesh = noise(q[i] * 150); c[i] = V(.020, .020, .022) * (.4 + 1.2 * mesh)[:, None]; rough[i], bump[i] = .5, mesh * .001
    return np.clip(c, 0, 1), np.clip(rough, .06, 1), bump


sleeve = BASE['suit.co']; a_, b_ = AT['foreL'], AT['handL']
near_ = np.linalg.norm(sleeve - a_ - np.clip(((sleeve - a_) @ (b_ - a_)) / ((b_ - a_) @ (b_ - a_)), 0, 1.3)[:, None] * (b_ - a_), axis=1) < .07
CUFF = float((((sleeve[near_] - a_) @ (b_ - a_)) / ((b_ - a_) @ (b_ - a_))).max())


def slope(f, p, e=.0010):
    g = np.stack([f(p + V(*o)) - f(p - V(*o)) for o in ((e, 0, 0), (0, e, 0), (0, 0, e))], 1)
    return g / np.maximum(1e-9, np.linalg.norm(g, axis=1, keepdims=True))


# ---------------------------------------------------------------- teeth
def body_parts():
    if PART != 'body':
        return []
    out = []
    # The ones he shows: even, and whiter than anything else on the plaza.
    for i in range(12):
        a = (i - 5.5) * .235; x, z = .0265 * math.sin(a), MOUTH[2] - .013 - .030 * (1 - math.cos(a))
        for way in (1, -1):
            bone = 'head' if way > 0 else ('jawL' if x > 0 else 'jawR')
            y, long = MOUTH[1] + way * .0088, .0088; w = .0036
            g = B.horn([(x, y, z), (x, y - way * long * .5, z + .0008), (x, y - way * long, z + .0004)], [w, w * 1.02, w * .80], 5, 0)
            out.append((bone, g, B.tones(g, (.78, .77, .72), (.90, .90, .86), 5)))
    # And those behind them, all the way back along the split.
    for s in (1, -1):
        for i in range(13):
            t = i / 12; z = .122 - .062 * t; x = s * (.0275 + .031 * t ** .8); y0 = MOUTH[1] + .018 * max(0, (MOUTH[2] - .012 - z) / .085) ** 1.5
            for way in (1, -1):
                long, r = .0150 * rng.uniform(.6, 1.25) * (1 - .35 * t), rng.uniform(.0014, .0023)
                bone = 'head' if way > 0 else ('jawL' if s > 0 else 'jawR'); y = y0 + way * .0085
                g = B.horn([(x, y, z), (x - s * .002, y - way * long * .6, z + .002), (x - s * .004, y - way * long, z + .001 + rng.uniform(-.002, .003))], [r * 1.2, r, .0003], 4, 0)
                out.append((bone, g, B.tones(g, (.40, .24, .12), (.74, .66, .48), 4)))
        # Inside the two halves of his chin they point at each other.
        for i in range(8):
            t = i / 7; y, z = 1.637 - .034 * t ** 1.2, .128 - .040 * t ** 2; long, r = .0115 * rng.uniform(.6, 1.2), rng.uniform(.0014, .0022)
            g = B.horn([(s * .0105, y, z), (s * .005, y - .001, z + .002), (s * (.0105 - long), y + rng.uniform(-.003, .002), z + .003)], [r * 1.2, r, .0003], 4, 0)
            out.append(('jawL' if s > 0 else 'jawR', g, B.tones(g, (.40, .22, .11), (.72, .64, .46), 4)))
    # A tongue like a strip of liver, which he keeps back.
    g = B.horn([(0, 1.6440, .070), (0, 1.6455, .090), (0, 1.6450, .108), (0, 1.6435, .121)], [.0110, .0105, .0085, .0030], 8, 0)
    out.append(('tongue', g, B.tones(g, (.16, .015, .015), (.36, .060, .055), 8)))
    return out


plainly = lambda v: tuple(float(x) for x in v)
BONES = {n: (PARENT[n], plainly(AT[n]), plainly(TIP[n]), .05) for n in NAMES}
for s, S in ((1, 'L'), (-1, 'R')):
    BONES['jaw' + S] = ('head', plainly(HINGE * V(s, 1, 1)), plainly(V(s * .012, 1.610, .140)), .03)
BONES['tongue'] = ('head', (0., 1.6440, .066), (0., 1.6435, .121), .01)


def weights(co, bones):
    co = np.asarray(co, np.float32); names = list(bones); at = names.index
    w = np.zeros((len(co), len(names)), np.float32)
    if HAIR:
        w[:, at('head')] = 1
        return w
    if STUMP:
        up = step(1.555, 1.59, co[:, 1]); w[:, at('neck')] = up; w[:, at('chest')] = 1 - up
        return w
    o = .012
    for d in ((0, 0, 0), (o, 0, 0), (-o, 0, 0), (0, o, 0), (0, -o, 0), (0, 0, o), (0, 0, -o)):
        w[:, :len(NAMES)] += look('skin').weights(co + V(*d))
    # Each half of the jaw is stiff, and gives only near its hinge and down his throat.
    chin = step(-.0002, .0002, -grin(co)) * step(HINGE[2] - .004, HINGE[2] + .022, co[:, 2]) * step(1.572, 1.594, co[:, 1] + .10 * (co[:, 2] - .10))
    w *= (1 - chin)[:, None]
    left = step(-.0006, .0006, co[:, 0]); w[:, at('jawL')] = chin * 7 * left; w[:, at('jawR')] = chin * 7 * (1 - left)
    # Collar and tie stay on the chest, whatever he does with his neck.
    cloth = (np.minimum(suited(co, False), square(co)) < .003) & (co[:, 1] > 1.2)
    stiff = step(1.44, 1.52, co[:, 1]) * cloth * (np.abs(co[:, 0]) < .10)
    w[:, at('chest')] += w[:, at('neck')] * .55 * stiff + w[:, at('head')] * stiff; w[:, at('neck')] *= 1 - .55 * stiff; w[:, at('head')] *= 1 - stiff
    keep = np.sort(w, 1)[:, -4][:, None]
    w = np.where(w >= np.maximum(keep, .02 * w.sum(1, keepdims=True)), w, 0)
    return w / w.sum(1, keepdims=True)


if __name__ == '__main__':
    BOX = {'body': (.0032, LO + .02, HI - .02), 'hair': (.0022, V(-.115, 1.62, -.085), V(.115, 1.885, .195)), 'stump': (.0024, V(-.09, 1.52, -.08), V(.09, 1.67, .12))}[PART]
    D.main('anchor_' + PART, BONES=BONES, body=body, paint=paint, hard_parts=body_parts, tufts=lambda *_: [], hold=lambda *_: None, weights=weights, slope=slope, COATS={'coat1': None},
           BOX=BOX, TRIS={'body': 27000, 'hair': 3200, 'stump': 1500}[PART], SIZE={'body': 2048, 'hair': 1024, 'stump': 1024}[PART],
           delicate=(lambda co: (np.linalg.norm((co - V(0, 1.68, .09)) * V(1, .8, 1), axis=1) < .095) | (np.minimum(np.linalg.norm(co - AT['gripL'], axis=1), np.linalg.norm(co - AT['gripR'], axis=1)) < .09)) if PART == 'body' else (lambda co: np.zeros(len(co), bool)))
