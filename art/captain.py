"""Sculpts the Captain: a skipper who went down with his ship and came back up. Swollen and grey, in a rotten oilskin coat and sea boots, with a beard of weed and mussels,
an anchor chain round him, a ship's foghorn on his shoulder and harpoons still in his back.

    blender --background --python art/captain_base.py               (once: dresses him, needs MPFB, see people.py)
    PART=body|net|anchor|shell blender --background --python art/captain.py

`net` hangs over the body on the same bones, and is torn off at the end. `shell` is one clump of barnacles, growing along +y. `anchor` is in metres, its ring at the origin and the rest below.
The steps after that are those of dog.py. Writes src/assets/models/captain_<part>/. The game now uses what
art/tripo_captain.py makes, which writes the same folders and takes only the net from here.
"""
import math, os, sys, threading
from concurrent.futures import ThreadPoolExecutor
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import dog as D
import boss as B
from dog import V, cloud, cone, cut, join, noise, step
from boss import mix
from layers import Grid, Look, field, soften

PART = os.environ.get('PART', 'body')
MAN = PART in ('body', 'net')
K = 1.6
B.S = 1.
rng = np.random.default_rng(1912)
n1 = lambda v: v / np.maximum(1e-9, np.linalg.norm(v, axis=-1, keepdims=True))
BASE = dict(np.load(os.path.join(D.HERE, 'library', 'captain-base.npz')))


def thick(v):
    """Broad and heavy, under a head that stays as small as it was."""
    v = v.astype(np.float32).copy(); k = 1 - step(1.50, 1.585, v[:, 1])
    v[:, 0] *= 1 + .15 * k; v[:, 2] = .02 + (v[:, 2] - .02) * (1 + .17 * k)
    return v


for key in list(BASE):
    if key.endswith('.co') or key in ('joints', 'tips'):
        BASE[key] = thick(BASE[key])
NAMES = [str(n) for n in BASE['names']]
AT, TIP = dict(zip(NAMES, BASE['joints'])), dict(zip(NAMES, BASE['tips']))
PARENT = {'hips': None, 'spine': 'hips', 'chest': 'spine', 'neck': 'chest', 'head': 'neck'}
for s in 'LR':
    PARENT |= {'clav' + s: 'chest', 'arm' + s: 'clav' + s, 'fore' + s: 'arm' + s, 'hand' + s: 'fore' + s, 'grip' + s: 'hand' + s, 'claw' + s: 'grip' + s, 'thigh' + s: 'hips', 'calf' + s: 'thigh' + s, 'foot' + s: 'calf' + s}
everything = np.concatenate([BASE[t + '.co'] for t in ('skin', 'boots', 'suit', 'pants')])
LO, HI = everything.min(0) - .09, everything.max(0) + .09
VOX = .003
LOOKS = {}


def look(tag):
    if tag not in LOOKS: LOOKS[tag] = Look(BASE, tag)
    return LOOKS[tag]


if MAN:
    FS = field(BASE['skin.co'], BASE['skin.tri'], LO, HI, VOX, 18)
    FC, FP, FB = (field(BASE[t + '.thick.co'], BASE[t + '.thick.tri'], LO, HI, VOX, 14) for t in ('suit', 'pants', 'boots'))


def filled(step_=.006):
    """Below zero in the air between him and his clothes, see anchor.py."""
    dims = np.ceil((HI - LO) / step_).astype(int)
    p = np.stack(np.meshgrid(*(np.arange(d) for d in dims), indexing='ij'), -1).reshape(-1, 3).astype(np.float32) * step_ + LO
    solid = np.concatenate([(FC(q) < .005) | (FP(q) < .005) | (FS(q) < .002) | (FB(q) < .003) for q in np.array_split(p, 40)]).reshape(dims)

    def grow(a):
        b = a.copy()
        for k in range(3):
            lo, hi = [slice(None)] * 3, [slice(None)] * 3; lo[k], hi[k] = slice(0, -1), slice(1, None)
            b[tuple(lo)] |= a[tuple(hi)]; b[tuple(hi)] |= a[tuple(lo)]
        return b
    out = np.zeros(dims, bool); out[0] = True
    while True:
        more = grow(out) & ~solid
        if (more == out).all(): break
        out = more
    held = grow(~out & ~solid) & ~out
    held[:, int((1.535 - LO[1]) / step_):] = False
    return Grid(np.where(held, -.006, .006).astype(np.float32), LO, step_)


AIR = filled() if MAN else None
MOUTH = V(0, 1.6315, .150)
EYES = [(V(x, 1.7075, .1215), .0128) for x in (.032, -.032)]


# ---------------------------------------------------------------- what grew on him
def barnacles(p, spots):
    """Cones with a hole in the top. `spots` are places, ways and sizes."""
    d = np.full(len(p), 9., np.float32)
    for at, way, r in spots:
        near = np.abs(p - at).max(1) < r * 2.2
        if not near.any(): continue
        q = p[near] - at; h = q @ way; side = q - h[:, None] * way; e = np.linalg.norm(side, axis=1); a = np.arctan2(side @ n1(np.cross(way, V(.3, .5, .81))), side @ np.cross(way, n1(np.cross(way, V(.3, .5, .81)))))
        t = np.clip(h / (r * 1.15), 0, 1); wall = r * (1 - .52 * t) * (1 + .07 * np.sin(a * 6 + r * 900))
        o = np.maximum.reduce([(e - wall) * .85, h - r * 1.15 - r * .10 * np.sin(a * 6), -h - r * .3]); o = np.maximum(o, -np.maximum(e - r * (.16 + .20 * t), r * .35 - h) * .9)
        d[near] = np.minimum(d[near], o)
    return d


def reach(f, a, way, far, off=0.):
    """Where a line from outside first meets a shape."""
    a, way = np.asarray(a, np.float32), n1(np.asarray(way, np.float32)); t = np.linspace(0, far, 900)[:, None]; d = f(a + way * t); hit = np.nonzero(d < off)[0]
    return a + way * float(t[hit[0], 0]) if len(hit) else None


def grown(f, middle, way, wide, many, sizes, far=.5):
    """A crowd of barnacles where lines along `way` round a spot meet a shape."""
    out = []; way = n1(V(*way)); u = n1(np.cross(way, V(.2, 1, .1))); v = np.cross(way, u)
    for _ in range(many):
        a, r = rng.uniform(0, 6.283), wide * math.sqrt(rng.uniform(0, 1)); o = V(*middle) + (u * math.cos(a) + v * math.sin(a)) * r; at = reach(f, o - way * far * .5, way, far)
        if at is None: continue
        e = .003; g = np.array([float(f((at + V(*d))[None])[0] - f((at - V(*d))[None])[0]) for d in ((e, 0, 0), (0, e, 0), (0, 0, e))], np.float32)
        out.append((at.astype(np.float32), n1(g), float(rng.uniform(*sizes) * (1.15 - .5 * r / wide))))
    return out


# ---------------------------------------------------------------- his head
def split(p):
    m = np.abs(p[:, 0]); gap = np.maximum.reduce([np.abs(p[:, 1] - MOUTH[1] + .22 * np.maximum(0, m - .01) ** 1.3) - .0036 * step(.040, .012, m), m - .036, .085 - p[:, 2]])
    return np.minimum(gap, (np.linalg.norm((p - V(0, 1.627, .108)) / V(.031, .013, .040), axis=1) - 1) * .013)


def sockets(p):
    d = np.full(len(p), 9., np.float32)
    for at, r in EYES: d = np.minimum(d, (np.linalg.norm((p - at - V(0, .0002, .012)) / V(.0170, .0092, .017), axis=1) - 1) * .0092)
    return d


def eyes(p): return np.minimum(*(np.linalg.norm(p - at, axis=1) - r for at, r in EYES))


def bones(p):
    """Weeks in the water: cheeks and lids like dough, over a heavy brow and a broken nose."""
    d = FS(p); m = p.copy(); m[:, 0] = np.abs(p[:, 0])
    for at, r, high in ((V(.052, 1.668, .118), .034, .0110), (V(.034, 1.690, .142), .016, .0055), (V(.0, 1.735, .150), .030, .0035), (V(.030, 1.731, .150), .020, .0075), (V(.0, 1.668, .172), .015, .0055), (V(.072, 1.640, .080), .040, .0100)):
        d = d - high * step(1, .1, np.linalg.norm((m - at) / r, axis=1))
    for at, r, deep in ((V(.034, 1.712, .140), .014, .0040), (V(.0, 1.712, .152), .010, .0030), (V(.050, 1.700, .134), .012, .0020)): d = d + deep * step(1, .2, np.linalg.norm((m - at) / r, axis=1))
    # Folds that hang from nose to jaw, and lines across the brow.
    fold = np.abs((m[:, 0] - .022) - (1.672 - p[:, 1]) * .55); d = d + .0038 * step(.0045, .0, fold) * step(.10, .12, p[:, 2]) * step(1.672, 1.664, p[:, 1]) * step(1.60, 1.62, p[:, 1])
    return d + .0013 * step(.0, .6, np.sin((p[:, 1] + .9 * m[:, 0] ** 2) * 640)) * step(1.738, 1.746, p[:, 1]) * step(.05, .08, p[:, 2])


def skinned(p, fine=True):
    d = bones(p) + .014 * step(.0015, -.0025, FC(p)) * step(1.55, 1.52, p[:, 1]); m = p.copy(); m[:, 0] = np.abs(p[:, 0])
    hand = np.minimum(np.linalg.norm(m - AT['gripL'], axis=1), np.linalg.norm(m - AT['handL'], axis=1)); d = d - .0034 * step(.12, .10, hand)
    if not fine: return d
    near = step(.03, .02, np.abs(d)); q = p * K
    d = d - (cloud(q * 9) - .5) * .0014 * near - .0030 * step(.60, .72, cloud(q * 15 + 7)) * near * step(1.56, 1.60, p[:, 1])
    d = cut(d, split(p), .0012)
    return np.minimum(cut(d, sockets(p), .0026), eyes(p))


BY, BZ, BW, BT = (1.255, 1.33, 1.43, 1.52, 1.59, 1.64, 1.70), (.225, .235, .226, .196, .150, .118, .060), (.018, .052, .084, .096, .096, .088, .084), (.012, .030, .040, .044, .050, .040, .018)


def beard(p):
    """A beard down to the middle of his chest, in ropes like weed that hangs off a pile."""
    x, y, z = p.T; w, zc, th = np.interp(y, BY, BW), np.interp(y, BY, BZ), np.interp(y, BY, BT)
    sway = x + .012 * np.sin(y * 34 + x * 20) + .008 * np.sin(y * 71 + 2); rope = np.abs(np.sin(sway * 118 + 2.2 * cloud(np.stack([sway * 18, y * 6, z * 0], 1))))
    zc = zc - 5.2 * np.maximum(0, np.abs(x) - .03) ** 2; r = np.hypot(x / w, (z - zc) / th) - 1; d = r * np.minimum(w, th) * .8 + .0085 * (1 - rope) * step(1.72, 1.62, y)
    end = 1.262 + .075 * np.abs(np.sin(sway * 59 + .7)) + 1.2 * np.abs(x) - y
    return np.maximum.reduce([d, end, y - 1.700, .012 - (z - .045)])


def whiskers(p):
    """The moustache over his mouth."""
    m = np.abs(p[:, 0]); y = 1.6455 - .16 * m - 5.5 * m * m; rope = np.abs(np.sin(m * 330 + p[:, 1] * 160)); return (np.hypot((p[:, 1] - y) / (.0115 - .05 * m), (p[:, 2] - .166 + 6.5 * m * m) / .015) - 1) * .009 + .0022 * (1 - rope) + np.maximum(0, m - .055)


TILT = (lambda a, b: np.array([[math.cos(b), -math.sin(b), 0], [math.sin(b), math.cos(b), 0], [0, 0, 1]]) @ np.array([[1, 0, 0], [0, math.cos(a), -math.sin(a)], [0, math.sin(a), math.cos(a)]]))(.05, .11).astype(np.float32)
CAPAT = V(.002, 1.7625, .047)


def capped(p): return (p - CAPAT) @ TILT


def cap(p):
    q = capped(p); x, y, z = q.T; r, a = np.hypot(x / .089, z / .1125), np.arctan2(x, z)
    band = np.maximum.reduce([(r - 1.03) * .089, -.008 - y, y - .040]); sag = .010 * np.sin(a * 5 + 1) + .008 * np.sin(a * 11)
    top = (np.linalg.norm(q - V(0, .064 + .022 * 1, 0) * V(1, 0, 1) - np.stack([0 * x, .056 + .16 * z + .03 * x, 0 * x], 1), axis=1) * 0 + np.sqrt((x / .137) ** 2 + ((y - .056 - .13 * z) / .031) ** 2 + ((z - .004) / .150) ** 2) - 1) * .031 + sag * .35
    d = join(band, top, .012); d = d - .0022 * step(.004, .0015, np.abs(np.sqrt((x / .137) ** 2 + ((z - .004) / .150) ** 2) - .96) * .13)
    cord = np.hypot((r - 1.05) * .095, y - .004) - .0045; out = (r - 1) * .10; visor = np.maximum.reduce([np.abs(y + .010 + .55 * out + 3.2 * x * x * np.clip(out / .05, 0, 1)) - .0036, out - .062 * np.clip(np.cos(a * .95), 0, 1) ** .55, -.004 - out, np.abs(a) - 1.35])
    badge = (np.linalg.norm((q - V(0, .024, .118)) / V(.017, .020, .009), axis=1) - 1) * .009
    return np.minimum.reduce([d, np.maximum(cord, np.abs(a) - 1.6), visor, badge])


# ---------------------------------------------------------------- what he wears
def opening(y): return .030 + .050 * np.clip((y - 1.10) / .38, 0, 1)


def coatline(p):
    """Below zero where the oilskin is, over 0 on the sweater and the trousers."""
    x, y = np.abs(p[:, 0]), p[:, 1]; front = np.where(p[:, 2] > .02, opening(y) + .010 * np.sin(y * 40) - x, -9.)
    return np.where(x > .27, -9., np.maximum(front, 1.02 - y))


BOOT = .545


def suited(p, fine=True):
    # What AIR knows ends 6 mm outside of it, and what is laid on top below is thicker than that.
    air = AIR(p); d = np.minimum.reduce([FC(p) - .002, FP(p) - .001, np.where(air > .0055, 9., air)]).astype(np.float32); d = np.where(d > .034, d + .06, d)
    if not fine: return d
    q = p * K; near = step(.03, .018, np.abs(d)); c = coatline(p); d = d - .0125 * step(.003, -.003, c)
    ang = np.arctan2(p[:, 2] - .03, np.abs(p[:, 0]) - .17); boot = step(BOOT + .010 * np.sin(ang * 2) + .010, BOOT, p[:, 1]); d = d - boot * (.0060 + .0155 * step(BOOT - .085, BOOT - .070, p[:, 1]))
    for s in (1, -1):
        e = p - AT['foreL'] * V(s, 1, 1); d = d - np.sin(e @ V(s * .62, -.78, 0) * 120 + 2 * cloud(q * 3)) * np.exp(-(np.linalg.norm(e, axis=1) / .085) ** 2) * .0032
        k = p - AT['calfL'] * V(s, 1, 1); d = d - np.sin(k[:, 1] * 78 + p[:, 0] * 40 + 2 * cloud(q * 3)) * np.exp(-((p[:, 1] - .27) / .13) ** 2) * .0036 * boot
        # Wide cuffs, folded back.
        a, b = AT['foreL'] * V(s, 1, 1), AT['handL'] * V(s, 1, 1); al = ((p - a) @ (b - a)) / ((b - a) @ (b - a)); d = d - .0095 * step(.60, .64, al) * step(.98, .93, al) * (p[:, 0] * s > .36)
    for i in range(5):  # brass buttons, two rows
        y = 1.44 - i * .078; d = d - .0085 * step(.0118, .0080, np.hypot(np.abs(p[:, 0]) - opening(y) - .034, p[:, 1] - y)) * (p[:, 2] > .05)
    # The storm flap across his shoulders.
    d = d - .0060 * step(.004, -.004, 1.375 + .012 * np.sin(p[:, 0] * 30) - p[:, 1]) * (c < 0) * (np.abs(p[:, 0]) < .33)
    belt = step(.024, .020, np.abs(p[:, 1] - 1.085 - .01 * np.sin(p[:, 0] * 9))); d = d - .0100 * belt * (np.abs(p[:, 0]) < .27)
    return d - (cloud(q * V(3, 1.6, 3) + 9) - .5) * .0085 * near


def skirt(p):
    """The rest of the coat, down over his boots, stiff with salt and torn at the hem."""
    x, y, z = p.T; t = np.clip((1.12 - y) / .72, 0, 1); rx, rz, zc = .212 + .115 * t, .172 + .085 * t, .046 - .030 * t; a = np.arctan2(x / rx, (z - zc) / rz)
    r = np.hypot(x / rx, (z - zc) / rz) - .045 * t * np.sin(a * 8 + 1.3 * np.sin(a * 3)) - .022 * t * np.sin(a * 19 + 1) - .03 * (cloud(np.stack([a * 2.2, y * 5, 0 * y], 1)) - .5)
    rag = .405 + .040 * np.abs(np.sin(a * 6.5 + 1)) + .16 * np.maximum(0, cloud(np.stack([a * 5.5, y * 3, 0 * y + 5], 1)) - .52); d = np.maximum.reduce([np.abs(r - 1) * .19 - .0062, rag - y, y - 1.115])
    d = np.maximum(d, (.15 + .42 * t - np.abs(a)) * .22); d = np.maximum(d, (.02 + .10 * t ** 1.4 - (np.pi - np.abs(a))) * .25 - .05 * step(.35, .20, t))  # open in front, slit behind
    return np.maximum(d, (cloud(np.stack([a * 5, y * 13, 0 * y + 3], 1)) - .69) * .12 - .02 * step(.6, .35, t))


def collar(p):
    q = p - V(0, 0, .022); a = np.arctan2(q[:, 0], q[:, 2]); r = np.hypot(q[:, 0], q[:, 2]); t = np.clip((p[:, 1] - 1.505) / .115, 0, 1)
    d = np.abs(r - .108 - .034 * t ** 1.4 - .006 * np.sin(a * 5)) - .0060
    return np.maximum.reduce([d, 1.485 - p[:, 1], p[:, 1] - 1.622 + .045 * step(1.6, .7, np.abs(a)) + .006 * np.sin(a * 13), (.62 - np.abs(a)) * .09])


# The foghorn on his left shoulder, and its bottle of air on his back.
HX, HY = .218, 1.640
HB, HF = V(HX - .012, HY - .030, -.120), V(HX + .012, HY + .012, .235)


def along(p, a, b):
    d = b - a; t = ((p - a) @ d) / (d @ d); return t, np.linalg.norm(p - a - t[:, None] * d, axis=1)


def foghorn(p):
    t, r = along(p, HB, HF); bell = lambda t: .0215 + .012 * t + .076 * np.clip(t, 0, 1) ** 4.2; shell_ = np.maximum.reduce([np.abs(r - bell(t)) * .8 - .0042, (t - 1) * .355, (-.02 - t) * .355])
    lip = np.hypot(r - bell(1.) - .001, (t - 1) * .355) - .0072; ring = np.minimum.reduce([np.hypot(r - bell(k) - .002, (t - k) * .355) - .0062 for k in (.0, .36, .66)]); d = np.minimum.reduce([shell_, lip, ring, np.maximum(np.maximum(r - .030, (t - .02) * .355), (-.14 - t) * .355)])
    # Pipe from the reed down to the bottle.
    pts = [HB + V(0, 0, -.045), V(.205, 1.565, -.205), V(.150, 1.500, -.215), V(.120, 1.440, -.200)]
    for a, b in zip(pts, pts[1:]): d = np.minimum(d, cone(p, a, b, .0125, .0125))
    top, low = V(.105, 1.420, -.190), V(.115, 1.165, -.180); u, e = along(p, top, low); d = np.minimum(d, np.maximum(np.hypot(np.maximum(0, e - .034), np.maximum(0, np.abs(u - .5) * .257 - .112)) - .018, -9)); d = np.minimum(d, np.minimum.reduce([np.hypot(e - .0525, (u - k) * .257) - .0055 for k in (.22, .78)]))
    return np.minimum(d, cone(p, HB + V(0, -.02, .10), V(HX - .01, 1.535, .02), .013, .020))


def dressed(p, fine=True): return [suited(p, fine), FB(p) - .0045, skirt(p), collar(p), np.minimum(beard(p), whiskers(p)), cap(p), foghorn(p)]


def bulk(p): return np.minimum.reduce([skinned(p, False), *dressed(p)])


def crust():
    f = lambda p: np.minimum(skinned(p, False), np.minimum.reduce([suited(p), cap(p), collar(p), beard(p)])); out = []
    # Over his right eye and that side of the face, on the cap, on his right shoulder, on both cuffs and along the boots.
    for mid, way, wide, many, sizes in ((V(-.036, 1.708, .15), (0.15, -.05, -1), .024, 15, (.0055, .0105)), (V(-.075, 1.680, .09), (1, 0, -.35), .030, 12, (.005, .009)), (V(-.06, 1.86, .02), (.3, -1, 0), .055, 20, (.006, .013)), (V(-.235, 1.56, .02), (.35, -1, 0), .085, 42, (.009, .020)),
                                        (V(-.16, 1.36, -.12), (.1, 0, 1), .070, 18, (.007, .014)), (V(.20, .30, .16), (0, 0, -1), .060, 12, (.007, .012)), (V(-.27, .40, .02), (1, 0, 0), .060, 12, (.007, .012))):
        out += grown(f, mid, way, wide, many, sizes)
    return out


CRUST = crust() if PART == 'body' else []
MUSSELS = []
if PART == 'body':
    for i in range(26):
        x, y = rng.uniform(-.075, .075), rng.uniform(1.33, 1.585); at = reach(beard, (x, y, .40), (0, 0, -1), .35)
        if at is not None: MUSSELS.append((at + V(0, 0, .002), n1(V(rng.uniform(-1, 1), rng.uniform(-1.2, .2), rng.uniform(-.1, .5))), float(rng.uniform(.011, .019))))


def mussels(p):
    d = np.full(len(p), 9., np.float32)
    for at, way, r in MUSSELS:
        near = np.abs(p - at).max(1) < r * 2
        if not near.any(): continue
        q = p[near] - at; h = q @ way; flat = n1(np.cross(way, V(0, .2, 1))); s_ = q @ flat; u = q @ np.cross(way, flat); w = r * .50 * np.clip(1 - .35 * h / r, .3, 2); d[near] = np.minimum(d[near], (np.sqrt((h / r) ** 2 + (s_ / w) ** 2 + (u / (w * .72)) ** 2) - 1) * r * .33)
    return d


def full(p, fine=True):
    d = np.minimum.reduce([skinned(p, fine), *dressed(p, fine)])
    return np.minimum.reduce([d, barnacles(p, CRUST), mussels(p)]) if fine else d


# ---------------------------------------------------------------- his anchor, in metres
def rot2(p, a): c, s = math.cos(a), math.sin(a); return np.stack([p[:, 0] * c - p[:, 1] * s, p[:, 0] * s + p[:, 1] * c, p[:, 2]], 1)


LOW, ARC = -2.18, 1.02


def iron(p):
    y = p[:, 1]; t = np.clip(-y / 2.1, 0, 1); w = .052 + .040 * t; shank = np.maximum.reduce([np.maximum(np.abs(p[:, 0]) - w, np.abs(p[:, 2]) - w * .8), (np.abs(p[:, 0]) + np.abs(p[:, 2]) * 1.25) * .75 - w * 1.12, y + .10, LOW - y])
    c = p - V(0, LOW + ARC, 0); a = np.arctan2(p[:, 0], -c[:, 1]); r = np.hypot(c[:, 0], c[:, 1]); k = np.clip(np.abs(a) / 1.08, 0, 1.2); th = .098 - .044 * k
    arms = np.maximum.reduce([np.abs(r - ARC) - th, np.abs(p[:, 2]) - th * .85, (np.abs(a) - 1.10) * ARC]); d = join(shank, arms, .05)
    m = p.copy(); m[:, 0] = np.abs(p[:, 0]); tip = V(math.sin(1.13) * ARC, LOW + ARC - math.cos(1.13) * ARC, 0); up = V(math.cos(1.13), math.sin(1.13), 0); inn = V(-math.sin(1.13), math.cos(1.13), 0)
    q = m - tip; h, o = q @ up, q @ inn; wide = np.interp(h, (-.42, -.30, .02, .16), (.13, .185, .075, .004)); d = np.minimum(d, np.maximum.reduce([np.abs(o - .055 - .10 * p[:, 2] ** 2 * 6) - .022, np.abs(p[:, 2]) - wide, -.42 - h, h - .16])); d = np.minimum(d, cone(m, tip - up * .05, tip + up * .15, .05, .010))
    stock = cone(p, V(0, -.33, -.74), V(0, -.33, .74), .040, .040); d = np.minimum.reduce([join(d, stock, .02), np.linalg.norm(p - V(0, -.33, .76), axis=1) - .078, np.linalg.norm(p - V(0, -.33, -.76), axis=1) - .078, np.maximum(np.hypot(p[:, 0], p[:, 1] + .33) - .115, np.abs(p[:, 2]) - .095)])
    ring = np.hypot(np.hypot(p[:, 0], p[:, 1]) - .15, p[:, 2]) - .031; eye = np.maximum(np.hypot(p[:, 1] + .155, p[:, 0]) - .075, np.abs(p[:, 2]) - .06); return np.minimum(d, np.minimum(ring, eye))


GROWTH = []
if PART == 'anchor':
    for mid, way, wide, many, sizes in ((V(.05, -1.9, .3), (0, 0, -1), .24, 34, (.022, .048)), (V(-.5, -1.95, .3), (0, 0, -1), .22, 22, (.02, .045)), (V(.1, -1.2, -.3), (0, 0, 1), .16, 14, (.018, .036)), (V(0, -.33, .5), (0, -1, 0), .12, 10, (.018, .034)), (V(.62, -1.8, -.4), (0, 0, 1), .16, 18, (.02, .04))):
        GROWTH += grown(iron, mid, way, wide, many, sizes, 1.)


def anchor(p, fine=True):
    d = iron(p)
    if not fine: return d
    return np.minimum(d - (cloud(p * 5) - .5) * .022 - (cloud(p * 17) - .5) * .010, barnacles(p, GROWTH))


# ---------------------------------------------------------------- one clump of barnacles
MOUND = lambda p: (np.linalg.norm((p - V(0, -.030, 0)) / V(.105, .052, .088), axis=1) - 1) * .052
CLUMP = grown(MOUND, V(0, .1, 0), (0, -1, 0), .098, 46, (.012, .031)) if PART == 'shell' else []


def shell(p, fine=True): return np.minimum(np.maximum(MOUND(p) - (cloud(p * 40) - .5) * .008, -.034 - p[:, 1]), barnacles(p, CLUMP))


# ---------------------------------------------------------------- the net over him
def coarse():
    """The shape of him, plain and smooth, for a net to lie on."""
    lo, hi, vox = V(-.80, .30, -.55), V(.80, 1.75, .65), .012; dims = np.ceil((hi - lo) / vox).astype(int); d = None
    for t in ('suit', 'pants'):
        f = field(BASE[t + '.thick.co'], BASE[t + '.thick.tri'], lo, hi, vox, 30).a; d = f if d is None else np.minimum(d, f)
    g = np.stack(np.meshgrid(*(np.arange(k) for k in d.shape), indexing='ij'), -1).reshape(-1, 3).astype(np.float32) * vox + lo
    d = np.minimum(d, np.concatenate([np.minimum(skirt(q), collar(q)) for q in np.array_split(g, 20)]).reshape(d.shape)); return Grid(soften(d, 5), lo, vox)


def weave():
    hull = coarse(); e = .012; grad = lambda p: n1(np.stack([hull(p + V(*o)) - hull(p - V(*o)) for o in ((e, 0, 0), (0, e, 0), (0, 0, e))], 1))
    many = 34; a = np.arange(many) / many * 2 * np.pi; flat = np.stack([np.sin(a), 0 * a, np.cos(a)], 1).astype(np.float32); p = flat * .175 + V(0, 1.545, .025); rows, up = [], []
    for j in range(19):
        for _ in range(8): g = grad(p); p = p - g * (hull(p) - .034 - .010 * np.sin(a * 5 + j * .9))[:, None]
        rows.append(p.copy()); up.append(g); down = V(0, -1, 0) + flat * .9 * np.maximum(0, g[:, 1])[:, None]; down = down - g * (down * g).sum(1)[:, None]; p = p + n1(down) * .046
    return np.stack(rows), np.stack(up), a


NODES = weave() if PART == 'net' else None
if PART == 'net':
    P_, G_, A_ = NODES; LONG = np.clip(13 + 4 * np.sin(A_ * 2 + 1) + 3 * np.sin(A_ * 5) - 5 * (np.cos(A_) > .55), 6, 18).astype(int)
    FLOATS = [(P_[j, i] + G_[j, i] * .022, n1(P_[j, (i + 1) % P_.shape[1]] - P_[j, i])) for i, j in [(int(k * 34 / 17), min(18, LONG[int(k * 34 / 17)])) for k in range(17)] + [(4, 5), (12, 8), (21, 7), (27, 4), (9, 3)]]


def floats(p, fine=True):
    """Corks and weed. The ropes are added after."""
    d = np.full(len(p), 9., np.float32)
    for at, way in FLOATS:
        near = np.abs(p - at).max(1) < .09
        if near.any(): t, r = along(p[near], at - way * .03, at + way * .03); d[near] = np.minimum(d[near], np.hypot(np.maximum(0, r - .018), np.maximum(0, np.abs(t - .5) * .06 - .020)) - .009 + (cloud(p[near] * 60) - .5) * .003)
    return d


def ropes():
    P, G, a = NODES; many = P.shape[1]; lk = look('suit'); out = []; seen = {}

    def tied(q):
        q = np.asarray(q, np.float32); w = np.zeros((len(q), len(BONES)), np.float32); w[:, :len(NAMES)] = skinweights(q); return w

    def rope(pts, r, tone, sides=4):
        g = B.horn([tuple(float(x) for x in q) for q in pts], r if isinstance(r, list) else [r] * len(pts), sides, 0); w = np.repeat(tied(np.array(pts)), sides, 0); out.append((w, g, B.tones(g, tone[0], tone[1], sides)))
    HEMP, GREEN = ((.125, .098, .058), (.080, .066, .040)), ((.030, .045, .018), (.055, .075, .020))
    for i in range(many):
        for j in range(18):
            if (i + j) % 2: continue
            for s in (1, -1):
                k = (i + s) % many
                if j + 1 > max(LONG[i], 1) or j + 1 > LONG[k] + 1: continue
                if j > 3 and noise(np.array([[i * .33, j * .30, 3. + s * .1]], np.float32))[0] > .74: continue  # torn
                m = (P[j, i] + P[j + 1, k]) / 2 - G[j, i] * .004 + V(0, -.004, 0); rope([P[j, i], m, P[j + 1, k]], .0040, HEMP if (i * 7 + j * 3) % 5 else GREEN)
    for i in range(many):  # a hawser round the neck, and one along the hem
        k = (i + 1) % many; rope([P[0, i], (P[0, i] + P[0, k]) / 2, P[0, k]], .0095, HEMP, 5); a0, b0 = P[LONG[i], i], P[LONG[k], k]
        if np.linalg.norm(a0 - b0) < .16: rope([a0, (a0 + b0) / 2 - V(0, .012, 0), b0], .0072, HEMP, 5)
    for n in range(74):  # weed and ends of rope
        i, j = rng.integers(many), rng.integers(1, 17)
        if j > LONG[i]: continue
        o = P[j, i] + G[j, i] * .004; long = rng.uniform(.07, .24); wob = lambda: V(rng.uniform(-.02, .02), 0, rng.uniform(-.02, .02)); pts = [o + G[j, i] * .012 * t * (2 - t) - V(0, long * t, 0) + wob() * t for t in (0, .3, .65, 1)]; r = rng.uniform(.003, .0075); w = np.repeat(np.tile(tied([o]), (4, 1)), 4, 0); g = B.horn([tuple(float(x) for x in q) for q in pts], [r * .5, r, r * .8, r * .15], 4, 0); out.append((w, g, B.tones(g, *GREEN, 4) if n % 3 else B.tones(g, *HEMP, 4)))
    return out


SHAPES = {'body': full, 'net': floats, 'anchor': anchor, 'shell': shell}


ROUGH, LOCK = [], threading.Lock()


def nearly(vox=.011):
    """All of him on a coarse grid, worked out once."""
    with LOCK:
        if not ROUGH:
            lo, hi = LO - .02, HI + V(.02, .06, .06); dims = np.ceil((hi - lo) / vox).astype(int) + 1; n = int(dims[1] * dims[2])
            y, z = np.meshgrid(np.arange(dims[1]), np.arange(dims[2]), indexing='ij'); a = np.empty(dims, np.float32)

            def slab(i): a[i] = full(np.stack([np.full(n, i), y.ravel(), z.ravel()], 1).astype(np.float32) * vox + lo).reshape(dims[1], dims[2])
            with ThreadPoolExecutor(6) as pool: list(pool.map(slab, range(dims[0])))
            ROUGH.append(Grid(a, lo, vox))
    return ROUGH[0]


def body(p, fine=True):
    if PART != 'body': return SHAPES[PART](p, fine)
    # Far from his surface the distance need not be exact, and most of the space is far from it.
    d = nearly()(p); near = np.abs(d) < .024
    if near.all(): return full(p, fine)
    if near.any(): d[near] = full(p[near], fine)
    return d


# ---------------------------------------------------------------- colour
OIL, NAVY, BRASS, WOOL = V(.185, .118, .026), V(.013, .017, .026), V(.36, .22, .062), V(.27, .235, .17)
WEED, SHELLC, RUST = V(.024, .034, .010), V(.42, .39, .32), V(.17, .062, .022)


def chalk(c, rough, p, d, small):
    """Barnacles: chalk white with pink and grey, dark inside."""
    k = step(.0010, -.0002, d); tone = mix(np.tile(SHELLC, (len(p), 1)), V(.25, .20, .17), step(.4, .7, small)) * (.55 + .75 * noise(p * V(190, 60, 190)))[:, None]; return mix(c, tone, k), rough * (1 - k) + .75 * k


def rusty(p, scale=1.):
    q = p * scale; a, b, e = cloud(q * 3), cloud(q * 11 + 4), cloud(q * 37 + 1); c = mix(np.tile(V(.055, .050, .050), (len(p), 1)), RUST, step(.36, .56, a * .6 + b * .4)); c = mix(c, V(.30, .13, .035), step(.60, .74, b)); c = mix(c, V(.030, .018, .013), step(.58, .72, e) * .7); return c * (.55 + .8 * e)[:, None], .62 + .25 * b, e * .004 + b * .006


def paint(p, n, coat, detail=True):
    q = p * K; sm, ti = cloud(q * 4), cloud(q * 14 + 2); z0 = np.zeros((len(p), 3), np.float32)
    if not detail: return np.tile(V(.3, .3, .3), (len(p), 1)), sm, sm
    if PART == 'anchor':
        c, r, b = rusty(p, 1.2); slime = step(.55, .70, cloud(p * 2.1 + 9)) * step(.2, -.9, p[:, 1]); c = mix(c, WEED * (.6 + ti)[:, None], slime * .8); r = r * (1 - slime) + .22 * slime; blood = step(.56, .66, cloud(p * 2.6 + 30)) * step(-1.5, -1.9, p[:, 1]); c = mix(c, V(.075, .006, .004) + z0, blood * .8); r = r * (1 - blood * .7) + .15 * blood * .7
        edge = step(.60, .68, noise(p * 60)) * .25; c = mix(c, V(.30, .28, .26) + z0, edge * step(-1.2, -1.6, p[:, 1])); c, r = chalk(c, r, p, barnacles(p, GROWTH), ti); return np.clip(c, 0, 1), np.clip(r, .1, 1), b
    if PART == 'shell':
        c = mix(np.tile(WEED * 1.2, (len(p), 1)), V(.09, .075, .055), step(.4, .6, ti)); c, r = chalk(c, sm * 0 + .45, p, barnacles(p, CLUMP), ti); return np.clip(c, 0, 1), np.clip(r, .1, 1), noise(p * 200) * .001
    if PART == 'net':
        c = mix(np.tile(V(.26, .115, .045), (len(p), 1)), V(.30, .26, .18), step(.42, .6, sm)) * (.5 + .8 * ti)[:, None]; return np.clip(c, 0, 1), sm * 0 + .8, noise(q * 90) * .001
    grime = step(.44, .66, cloud(q * 2.2 + 5)); gore = step(.60, .70, cloud(q * V(5, 3, 5) + 40)); salt = step(.56, .72, cloud(q * V(6, 2.5, 6) + 70)); up = np.clip(n[:, 1], 0, 1)
    parts = np.stack([skinned(p), *dressed(p)], 1); kind = np.argmin(parts, 1); c, rough, bump = z0.copy(), np.full(len(p), .8, np.float32), np.zeros(len(p), np.float32)
    streak = noise(np.stack([p[:, 0] * 70, p[:, 1] * 5, p[:, 2] * 70], 1))
    i = kind == 0
    if i.any():
        P, Q, s_, t_ = p[i], q[i], sm[i], ti[i]; o_ = 0 * P; m, x, y, z = np.abs(P[:, 0]), P[:, 0], P[:, 1], P[:, 2]; src, _, _ = look('skin').color(P); lum = np.clip(src.mean(1) / .36, .3, 1.35)
        # Drowned: grey and green like candle wax, veins through it, purple where the blood settled.
        k = mix(V(.255, .270, .205) + o_, V(.130, .165, .125), step(.40, .66, cloud(Q * 1.6 + 3))); k = mix(k, V(.150, .085, .115) + o_, step(.50, .72, cloud(Q * 2.4 + 21)) * .7); vein = step(.032, .004, np.abs(cloud(Q * V(6, 4, 6) + 60) - .5)) * step(.38, .58, cloud(Q * 1.4 + 8)); k = mix(k, V(.040, .055, .062) + o_, vein * .75)
        k = k * (lum ** .8)[:, None] * (.75 + .5 * s_)[:, None]; k = mix(k, V(.42, .40, .33) + o_, step(.64, .74, cloud(Q * 9 + 13)) * .35)
        nose = np.linalg.norm((P - V(0, 1.668, .172)) / V(.024, .020, .024), axis=1); k = mix(k, V(.20, .070, .075) + o_, step(1.2, .3, nose) * .6); so = sockets(P); k = mix(k, V(.060, .030, .040) + o_, step(.0075, .0005, so) * .85); sp = split(P); k = mix(k, V(.045, .012, .012) + o_, step(.0030, .0003, sp) * .95)
        for (ex, ey), rr in (((-.028, 1.652), .016), ((.056, 1.676), .013)): hole = step(1, .55, np.hypot(x - ex, y - ey) / rr + (t_ - .5) * .7) * (z > .08); k = mix(k, V(.13, .018, .014) + o_, hole * .9)
        r_ = .34 + (t_ - .5) * .25
        hand = np.minimum(*(np.linalg.norm(P - TIP['claw' + s], axis=1) for s in 'LR')); k = mix(k, V(.045, .035, .040) + o_, step(.085, .02, hand) * .8)
        for j, (at, r) in enumerate(EYES):
            way = np.arccos(np.clip(((P - at) @ V(0, -.03, 1.)) / r, -1, 1)); ball = step(.0012, .0002, np.linalg.norm(P - at, axis=1) - r); w_ = mix(V(.52, .55, .44) + o_, V(.26, .06, .04), step(.65, 1.1, way) * .7); w_ = mix(w_, V(.62, .74, .66), step(.55, .45, way)); w_ = mix(w_, V(.18, .26, .24), step(.05, .0, np.abs(way - .50))); w_ = mix(w_, V(.30, .38, .36), step(.20, .14, way)); k, r_ = mix(k, w_, ball), r_ * (1 - ball) + .05 * ball
        c[i], rough[i], bump[i] = k, r_, (t_ - .5) * .0014 + lum * .0016 - vein * .0006

    def soaked(col, j, r, wet=1.):
        """Slime from below, salt where it dried, and blood."""
        P = p[j]; low = step(.95, .25, P[:, 1] + (sm[j] - .5) * .5); col = mix(col, WEED * (.6 + ti[j])[:, None], np.clip(low * .75 + grime[j] * .35, 0, .9)); r = r * (1 - low * .5) + .16 * low; s_ = salt[j] * (1 - low) * .30; col = mix(col, V(.42, .41, .36) + 0 * P, s_); r = r + .35 * s_; g = gore[j] * .8 * wet; return mix(col, V(.055, .005, .004) * (.6 + sm[j])[:, None], g), r * (1 - g * .6) + .15 * g * .6
    i = kind == 1
    if i.any():
        P = p[i]; co, x, y, z = coatline(P), np.abs(P[:, 0]), P[:, 1], P[:, 2]; o_ = 0 * P; on = co < 0
        oil = OIL * (.55 + .75 * sm[i] + .25 * streak[i])[:, None]; crack = step(.030, .004, np.abs(cloud(q[i] * 11 + 31) - .5)) * step(.42, .58, cloud(q[i] * 2.3 + 11)); oil = mix(oil, V(.055, .036, .014) + o_, crack * .8); oil = mix(oil, V(.045, .034, .016) + o_, step(.0075, .004, np.abs(co + .010)) * .7); seam = step(.005, .0025, np.abs(y - 1.372 - .012 * np.sin(P[:, 0] * 30))) * (np.abs(P[:, 0]) < .33); oil = mix(oil, V(.03, .024, .012) + o_, seam)
        knit = .5 + .5 * np.sin(P[:, 0] * 420 + 2 * np.sin(y * 300)); cable = np.abs(np.sin(P[:, 0] * 75 + 1.2 * np.sin(y * 60))); wool = WOOL * (.45 + .35 * knit + .35 * cable)[:, None]; wool = np.where((y > 1.055)[:, None], wool, NAVY * (1.2 + 1.2 * sm[i])[:, None]); k = np.where(on[:, None], oil, wool); r_ = np.where(on, .30 + .30 * ti[i], .9)
        for j in range(5): yy = 1.44 - j * .078; bt = step(.0122, .0095, np.hypot(x - opening(yy) - .034, y - yy)) * (z > .05); k = mix(k, BRASS * (.6 + .7 * sm[i])[:, None], bt); r_ = r_ * (1 - bt) + .30 * bt
        belt = step(.026, .022, np.abs(y - 1.085 - .01 * np.sin(P[:, 0] * 9))) * (x < .27); k = mix(k, V(.050, .026, .014) * (.6 + sm[i])[:, None], belt); buckle = belt * step(.036, .032, x) * (z > .1); k = mix(k, BRASS * (.7 + .5 * sm[i])[:, None], buckle); r_ = r_ * (1 - belt) + .40 * belt
        boot = step(BOOT + .012, BOOT + .004, y); k = mix(k, V(.016, .018, .017) * (.7 + 1.2 * sm[i])[:, None], boot); k = mix(k, V(.17, .13, .085) * (.6 + .6 * sm[i])[:, None], boot * step(BOOT - .080, BOOT - .074, y)); r_ = r_ * (1 - boot) + boot * (.20 + .25 * grime[i]); c[i], rough[i] = soaked(k, i, r_); bump[i] = np.where(on, -crack * .0010, knit * .0011 + cable * .0022) * (1 - boot)
    i = kind == 2
    if i.any(): c[i], rough[i] = soaked(V(.015, .016, .015) * (.7 + sm[i])[:, None], i, .25 + .3 * grime[i])
    i = kind == 3
    if i.any():
        P = p[i]; x, y, z = P.T; t = np.clip((1.12 - y) / .72, 0, 1); r = np.hypot(x / (.212 + .115 * t), (z - .046 + .030 * t) / (.172 + .085 * t)); inner = (n[i][:, 0] * x + n[i][:, 2] * (z - .03)) < 0; k = OIL * (.50 + .75 * sm[i] + .35 * streak[i])[:, None]; k = np.where(inner[:, None], V(.040, .032, .020) * (.6 + sm[i])[:, None], k); c[i], rough[i] = soaked(k, i, .32 + .3 * ti[i])
    i = kind == 4
    if i.any(): k = OIL * (.45 + .8 * sm[i])[:, None]; c[i], rough[i] = soaked(k, i, .35 + .3 * ti[i], .5)
    i = kind == 5
    if i.any():
        P = p[i]; x, y, z = P.T; sway = x + .012 * np.sin(y * 34 + x * 20) + .008 * np.sin(y * 71 + 2); hair = noise(np.stack([sway * 420, y * 16, z * 90], 1)); k = mix(np.tile(V(.165, .160, .130), (len(P), 1)), V(.055, .060, .038), step(.35, .65, sm[i])); k = mix(k, WEED * 1.6 + 0 * P, step(.45, .62, cloud(np.stack([sway * 40, y * 5, 0 * y], 1)) + .3 * step(1.55, 1.30, y))); k = k * (.35 + 1.0 * hair)[:, None]; rope = np.abs(np.sin(sway * 118 + 2.2 * cloud(np.stack([sway * 18, y * 6, z * 0], 1)))); k = k * (.35 + .75 * rope)[:, None]
        k = mix(k, V(.07, .006, .005) + 0 * P, step(.03, .005, np.abs(x) - .01) * step(1.635, 1.62, y) * step(1.50, 1.60, y) * .7); c[i], rough[i], bump[i] = k, .30 + .3 * hair, hair * .0016
    i = kind == 6
    if i.any():
        P = p[i]; Q_ = capped(P); x, y, z = Q_.T; r, a = np.hypot(x / .089, z / .1125), np.arctan2(x, z); weave_ = noise(q[i] * 95); top = V(.40, .385, .33) * (.55 + .35 * weave_ + .4 * sm[i])[:, None]; top = mix(top, V(.13, .115, .070) + 0 * P, grime[i] * .8); top = mix(top, WEED * 1.5 + 0 * P, step(.55, .68, cloud(q[i] * 5 + 15)) * .8); band = step(.043, .039, y) * step(1.25, 1.12, r); k = mix(top, NAVY * (.7 + .8 * weave_)[:, None], band); r_ = .85 - .1 * band
        out = (r - 1) * .10; peak = (y < .008 - .35 * out) & (out > .006) & (np.abs(a) < 1.4); k = np.where(peak[:, None], V(.010, .010, .011) * (.7 + sm[i])[:, None], k); r_ = np.where(peak, .16 + .3 * grime[i], r_); cord = (np.abs(y - .004) < .0055) & (r > 1.035) & (np.abs(a) < 1.6) & ~peak; badge = np.linalg.norm((Q_ - V(0, .024, .118)) / V(.018, .021, .012), axis=1) < 1.05; leaf = np.hypot(np.abs(x) - .026, y - .020) < .012
        k = np.where((cord | badge | (leaf & (z > .08) & (band > .5)))[:, None], BRASS * (.55 + .8 * weave_)[:, None], k); r_ = np.where(cord | badge, .35, r_); c[i], rough[i], bump[i] = k, r_, weave_ * .0006
    i = kind == 7
    if i.any():
        P = p[i]; t, r = along(P, HB, HF); patina = step(.42, .62, cloud(q[i] * 6 + 50) + .15 * (1 - up[i])); k = BRASS * (.55 + .8 * sm[i])[:, None]; k = mix(k, V(.060, .165, .125) * (.6 + .7 * ti[i])[:, None], patina * .85); inside = (r < .0215 + .012 * t + .076 * np.clip(t, 0, 1) ** 4.2 - .001) & (t > .1) & (t < 1.01) & (P[:, 1] > 1.52); k = np.where(inside[:, None], k * (.10 + .6 * np.clip(t, 0, 1) ** 5)[:, None], k); tank = (P[:, 1] < 1.45); k = np.where(tank[:, None], mix(V(.16, .028, .018) * (.6 + .8 * sm[i])[:, None], RUST * (.6 + ti[i])[:, None], patina), k); c[i], rough[i] = k, .26 + .45 * patina
    # Whatever lies in the shade of something else is darker, and what grew on him comes last.
    c, rough = chalk(c, rough, p, barnacles(p, CRUST), ti); mu = step(.0010, -.0002, mussels(p)); c = mix(c, mix(np.tile(V(.012, .014, .026), (len(p), 1)), V(.10, .10, .13), step(.5, .8, noise(q * V(60, 160, 60)))), mu); rough = rough * (1 - mu) + .18 * mu
    return np.clip(c, 0, 1), np.clip(rough, .06, 1), bump


def slope(f, p, e=.0010):
    if PART == 'anchor': e = .006
    g = np.stack([f(p + V(*o)) - f(p - V(*o)) for o in ((e, 0, 0), (0, e, 0), (0, 0, e))], 1); return g / np.maximum(1e-9, np.linalg.norm(g, axis=1, keepdims=True))


# ---------------------------------------------------------------- chain, harpoons and teeth
def link(at, way, flat, long, wide, r, sides=4, turns=8):
    """One link: a ring drawn out along `way`."""
    way, flat = n1(np.asarray(way, float)), np.asarray(flat, float); flat = n1(flat - way * (flat @ way)); up = np.cross(way, flat); pts, nor, uv, faces = [], [], [], []; x = (D.TUFTS * 96 + 55) / D.SIZE
    for i in range(turns):
        a = i / turns * 2 * math.pi; c = way * math.cos(a) * (long / 2 - r) + flat * math.sin(a) * (wide / 2 - r); o = n1(way * math.cos(a) * .7 + flat * math.sin(a))
        for k in range(sides): b = k / sides * 2 * math.pi + .4; m = o * math.cos(b) + up * math.sin(b); pts.append(np.asarray(at, float) + c + m * r); nor.append(m); uv.append((x, 1 - .02 - (1 - .02 - D.BODY - .025) * (.5 + .4 * math.sin(a * 2 + k))))
        j = (i + 1) % turns; faces += [f for k in range(sides) for f in ((i * sides + k, i * sides + (k + 1) % sides, j * sides + (k + 1) % sides), (i * sides + k, j * sides + (k + 1) % sides, j * sides + k))]
    return pts, nor, uv, faces


def tone(g, a, b): k = rng.uniform(0, 1, len(g[0]))[:, None]; return V(*a) * (1 - k) + V(*b) * k


def body_parts():
    if PART == 'net': return ropes()
    if PART != 'body': return []
    out = []; IRON = ((.050, .034, .026), (.17, .080, .040))
    # Over his right shoulder, across his chest and round behind.
    f = lambda q: np.minimum.reduce([suited(q), skinned(q, False), skirt(q), collar(q)]); mid, u, v = V(-.005, 1.315, .035), n1(V(-.62, .80, 0)), V(0, 0, 1.); path = []
    for a in np.linspace(0, 2 * np.pi, 160, endpoint=False):
        way = u * math.cos(a) + v * math.sin(a); s_ = reach(f, mid + way * .46, -way, .44, .014); path.append(s_ if s_ is not None else mid + way * .2)
    path = np.array(path)
    for _ in range(3): path = (np.roll(path, 1, 0) + path * 2 + np.roll(path, -1, 0)) / 4
    far = np.linalg.norm(np.roll(path, -1, 0) - path, axis=1); at = np.concatenate([[0], np.cumsum(far)]); whole = np.concatenate([path, path[:1]]); many = int(at[-1] / .046); many += many % 2
    for i in range(many):
        spot = lambda s_: np.array([np.interp(s_ % at[-1], at, whole[:, k]) for k in range(3)]); s_ = i / many * at[-1]; o, way = spot(s_), spot(s_ + .01) - spot(s_ - .01); n_ = n1(o - mid - u * ((o - mid) @ u) * .3); flat = np.cross(way, n_) if i % 2 else n_; g = link(o + n_ * .003, way, flat, .066, .046, .0074); w = np.zeros((1, len(BONES)), np.float32); w[0, :len(NAMES)] = skinweights(o[None].astype(np.float32))[0]; out.append((np.repeat(w, len(g[0]), 0), g, tone(g, *IRON)))
    # Four turns round his right forearm.
    a, b = AT['foreR'], AT['handR']; ax = n1(b - a); e1 = n1(np.cross(ax, V(0, 1, .2))); e2 = np.cross(ax, e1); turn, per = 3, 15
    for i in range(turn * per):
        t = i / (turn * per); ang = t * turn * 2 * math.pi; at_ = lambda ang, t: (lambda c, d: (reach(lambda q: suited(q), c + d * .16, -d, .16, .010) if True else c))(a + (b - a) * (.12 + .46 * t), n1(e1 * math.cos(ang) + e2 * math.sin(ang)))
        o = at_(ang, t)
        if o is None: continue
        d = n1(e1 * math.cos(ang) + e2 * math.sin(ang)); way = -e1 * math.sin(ang) + e2 * math.cos(ang) + ax * .1; out.append(('foreR', (g := link(o + d * .002, way, np.cross(way, d) if i % 2 else d, .058, .040, .0064)), tone(g, *IRON)))
    # Harpoons that never got him.
    for tip, way, long in ((V(-.10, 1.36, -.03), V(-.42, .52, -.80), .95), (V(.02, 1.24, -.03), V(.10, .62, -.88), .74)):
        way = n1(way); p0, p1 = tip + way * .02, tip + way * long; g = B.horn([tuple(map(float, tip + way * .05)), tuple(map(float, tip + way * .24))], [.0085, .0085], 5, 0); out.append(('chest', g, tone(g, *IRON))); g = B.horn([tuple(map(float, tip + way * .22)), tuple(map(float, tip + way * (.22 + long) / 2 * 1.02)), tuple(map(float, p1))], [.0145, .0135, .0120], 6, 0); out.append(('chest', g, tone(g, (.10, .062, .032), (.19, .125, .070))))
        r0 = p1 - way * .16; drop = [r0, r0 + V(.02, -.10, -.03), r0 + V(.05, -.30, -.02), r0 + V(.03, -.46, .02)]; g = B.horn([tuple(map(float, q)) for q in drop], [.0052, .005, .0045, .004], 4, 0); out.append(('chest', g, tone(g, (.06, .048, .028), (.14, .115, .07))))
    for i in range(10):  # the teeth that are left
        a = (i - 4.5) * .24; x_, z_ = .025 * math.sin(a), MOUTH[2] - .010 - .026 * (1 - math.cos(a))
        for way in (1, -1):
            if rng.uniform() < .3: continue
            y, long, w = MOUTH[1] + way * .0080, .0095 * rng.uniform(.7, 1.15), .0038; g = B.horn([(x_, y, z_), (x_, y - way * long * .5, z_ + .001), (x_ + rng.uniform(-.001, .001), y - way * long, z_)], [w, w, w * .6], 5, 0); out.append(('head' if way > 0 else 'jaw', g, B.tones(g, (.16, .09, .035), (.42, .36, .18), 5)))
    return out


plainly = lambda v: tuple(float(x) for x in v)
BONES = {n: (PARENT[n], plainly(AT[n]), plainly(TIP[n]), .05) for n in NAMES}
BONES['jaw'] = ('head', (0., 1.665, .055), (0., 1.590, .145), .03)
BONES['beard'] = ('jaw', (0., 1.560, .165), (0., 1.28, .225), .03)
for s, S in ((1, 'L'), (-1, 'R')):
    BONES['tail' + S] = ('hips', (s * .13, 1.10, -.08), (s * .15, .76, -.12), .03); BONES['skirt' + S] = ('tail' + S, (s * .15, .76, -.12), (s * .17, .42, -.17), .03)
if not MAN: BONES = {'hips': (None, (0., 0., 0.), (0., -.1, 0.), .05)}


def skinweights(co):
    o, w = .014, 0
    for d in ((0, 0, 0), (o, 0, 0), (-o, 0, 0), (0, o, 0), (0, -o, 0), (0, 0, o), (0, 0, -o)): w = w + look('skin').weights(co + V(*d))
    return w / w.sum(1, keepdims=True)


def weights(co, bones):
    co = np.asarray(co, np.float32); names = list(bones); at = names.index; w = np.zeros((len(co), len(names)), np.float32)
    if not MAN: w[:, 0] = 1; return w
    w[:, :len(NAMES)] = skinweights(co)
    if PART == 'net': return w

    def give(k, *to):
        nonlocal w
        w = w * (1 - k)[:, None]
        for b, share in to: w[:, at(b)] += k * share
    x, y, z = co.T; m = np.abs(x); chin = step(.0002, -.0002, y - MOUTH[1] + .22 * np.maximum(0, m - .01) ** 1.3) * step(.050, .080, z) * step(1.555, 1.585, y + .10 * (z - .10)); give(chin, ('jaw', 1.))
    kinds = np.stack([skinned(co, False), *dressed(co)], 1); kind = np.argmin(kinds, 1); left = step(-.03, .03, x); t = np.clip((1.12 - y) / .72, 0, 1)
    hang, low = step(.03, .20, t), step(.40, .75, t); back = step(.10, -.06, z); leg = hang * (.62 * (1 - back) + .22); tail = hang - leg
    give((kind == 3).astype(np.float32), ('hips', 1 - hang), ('thighL', leg * left), ('thighR', leg * (1 - left)), ('tailL', tail * (1 - low) * left), ('tailR', tail * (1 - low) * (1 - left)), ('skirtL', tail * low * left), ('skirtR', tail * low * (1 - left)))
    give((kind == 4).astype(np.float32), ('chest', 1.)); give((kind == 6).astype(np.float32), ('head', 1.)); give((kind == 7).astype(np.float32), ('chest', 1.))
    hair = (kind == 5) | (mussels(co) < .003); down = step(1.585, 1.44, y); lip = whiskers(co) < beard(co); give(hair.astype(np.float32), ('head', np.where(lip, 1., step(1.625, 1.66, y))), ('jaw', np.where(lip, 0., (1 - step(1.625, 1.66, y)) * (1 - down))), ('beard', np.where(lip, 0., (1 - step(1.625, 1.66, y)) * down)))
    keep = np.sort(w, 1)[:, -4][:, None]; w = np.where(w >= np.maximum(keep, .02), w, 0); return w / w.sum(1, keepdims=True)


if __name__ == '__main__':
    none = lambda co: np.zeros(len(co), bool); fine = lambda co: (np.minimum(np.linalg.norm(co - AT['gripL'], axis=1), np.linalg.norm(co - AT['gripR'], axis=1)) < .09)
    F = np.array([f[0] for f in FLOATS]) if PART == 'net' else None
    o = {'body': dict(BOX=(.0037, LO + .02, HI + V(-.02, .0, -.02)), ZOOM=(lambda co: (co[:, 1] > 1.58) & (np.linalg.norm(co - V(0, 1.72, .06), axis=1) < .17), 2.3), HEAD=(1.512, .0022, V(-.46, 1.502, -.27), V(.46, 1.90, .36), 30000), TRIS=18000, SIZE=2048, delicate=fine),
         'net': dict(BOX=(.0040, F.min(0) - .06, F.max(0) + .06) if PART == 'net' else None, ZOOM=None, HEAD=None, TRIS=1800, SIZE=1024, delicate=none),
         'anchor': dict(BOX=(.0110, V(-1.35, -2.42, -.95), V(1.35, .25, .95)), ZOOM=None, HEAD=None, TRIS=6500, SIZE=1024, delicate=none),
         'shell': dict(BOX=(.0022, V(-.15, -.05, -.14), V(.15, .09, .14)), ZOOM=None, HEAD=None, TRIS=1300, SIZE=1024, delicate=none)}[PART]
    D.main('captain_' + PART, BONES=BONES, body=body, paint=paint, hard_parts=body_parts, tufts=lambda *_: [], hold=lambda *_: None, weights=weights, slope=slope, COATS={'coat1': None}, **o)
