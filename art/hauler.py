"""Sculpts The Long Hauler: a trucker four metres tall whom the plague never stops growing arms and legs on.

    blender --background --python art/hauler_base.py                          (once: dresses the man, needs MPFB, see people.py)
    blender --background --python art/hauler.py -- body arm gaunt leg         (or only some of them)

The dressed man is turned into distance fields: one for his skin and one for each layer of clothes. So cloth can be torn open wherever a
limb broke out, with real flesh under it, while the sleeves and trouser legs of his own arms and legs stay whole. The steps after that are those of dog.py, and
the gore is that of boss.py. Everything here is 1.8 metres tall; the game draws it S times larger. Writes src/assets/models/hauler_<part>/.
"""
import json, math, os, sys
from concurrent.futures import ThreadPoolExecutor
import numpy as np
import bpy, openvdb
from mathutils import Vector
from mathutils.bvhtree import BVHTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import dog as D
import boss as B
from dog import V, cloud, cone, cut, egg, join, noise, step
from boss import mix, lump

S = 4.2 / 1.8
B.S = 1.
rng = np.random.default_rng(23)
TAU = 2 * math.pi
BASE = dict(np.load(os.path.join(D.HERE, 'library', 'hauler-base.npz')))
NAMES = [str(n) for n in BASE['names']]
AT, TIP = dict(zip(NAMES, BASE['joints'])), dict(zip(NAMES, BASE['tips']))
DRAFT = bool(os.environ.get('DRAFT'))
VOX = .004 if DRAFT else .003
PARENT = {'hips': None, 'spine': 'hips', 'chest': 'spine', 'neck': 'chest', 'head': 'neck'}
for s in 'LR':
    PARENT |= {'clav' + s: 'chest', 'arm' + s: 'clav' + s, 'fore' + s: 'arm' + s, 'hand' + s: 'fore' + s, 'grip' + s: 'hand' + s, 'thigh' + s: 'hips', 'calf' + s: 'thigh' + s, 'foot' + s: 'calf' + s}


# ---------------------------------------------------------------- the man, broader and with his legs apart
def turn(axis, a):
    x, y, z = np.array(axis, float) / np.linalg.norm(axis)
    c, s = math.cos(a), math.sin(a)
    k = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    return np.eye(3) + s * k + (1 - c) * k @ k


def under(bone):
    out, more = [bone], [bone]
    while more:
        more = [n for n in NAMES if PARENT[n] in more]
        out += more
    return out


def reshape():
    """Moves every corner with its bones. Afterwards the joints are where the new body has them."""
    moves = {n: [] for n in NAMES}
    for s, m in (('L', 1), ('R', -1)):
        for n in under('thigh' + s):
            moves[n].append((AT['thigh' + s].copy(), turn((0, 0, 1), m * math.radians(7))))
        for n in under('foot' + s):  # the soles stay flat
            moves[n].append((None, turn((0, 0, 1), -m * math.radians(7))))
        # Fists like hams, one arm far thicker than the other.
        thick = 1.1 if s == 'L' else 1.3
        for n in ('arm' + s, 'fore' + s):
            a = TIP[n] - AT[n]; a = a / np.linalg.norm(a)
            moves[n].insert(0, (AT[n].copy(), np.eye(3) * thick + np.outer(a, a) * (1 - thick)))
        for n in under('hand' + s):
            moves[n].insert(0, (AT['hand' + s].copy(), np.eye(3) * (1.28 if s == 'L' else 1.42)))
    joints, tips = dict(AT), dict(TIP)

    def go(p, n):
        p = p.astype(float)
        foot = AT[n if n.startswith('foot') else 'foot' + n[-1]] if n[:-1] in ('foot',) else None
        for c, M in moves[n]:
            if c is None:
                c = joints_new[n]
            p = (p - c) @ M.T + c
        return p
    joints_new = {}
    for n in NAMES:
        if n[:-1] == 'foot':
            c, M = moves[n][0]
            joints_new[n] = (AT[n] - c) @ M.T + c
        else:
            joints_new[n] = go(AT[n][None], PARENT[n] if n[:-1] in ('fore', 'hand') and PARENT[n] else n)[0]
    for s in 'LR':
        joints_new['arm' + s], joints_new['fore' + s], joints_new['hand' + s] = AT['arm' + s].astype(float), AT['fore' + s].astype(float), AT['hand' + s].astype(float)
    for tag in ('skin', 'wear', 'wear.thick', 'boots', 'boots.thick', 'cap', 'cap.thick'):
        co, w = BASE[tag + '.co'], BASE[tag + '.w']
        out = np.zeros_like(co, float)
        for i, n in enumerate(NAMES):
            hit = w[:, i] > 0
            if hit.any():
                out[hit] += go(co[hit], n) * w[hit, i:i + 1]
        if tag.startswith('cap'):  # pushed back, or its brim would hide the face from above
            c = AT['head'] + V(0, .11, 0)
            out = (out - c) @ turn((1, 0, 0), math.radians(-20)).T * 1.04 + c + V(0, .008, -.012)
        BASE[tag + '.co'] = out.astype(np.float32)
    for n in NAMES:
        AT[n], TIP[n] = joints_new[n].astype(np.float32), go(TIP[n][None], n)[0].astype(np.float32)



def barefoot():
    """The suit comes with shoes of its own. He wears boots."""
    for tag in ('wear', 'wear.thick'):
        u = BASE[tag + '.uv'].mean(1)
        keep = ~((u[:, 0] < .31) & (u[:, 1] > .69))
        BASE[tag + '.tri'], BASE[tag + '.uv'] = BASE[tag + '.tri'][keep], BASE[tag + '.uv'][keep]


RAW, RAW_AT, RAW_TIP = BASE['skin.co'].copy(), dict(AT), dict(TIP)
barefoot()
reshape()


# ---------------------------------------------------------------- fields: how far a spot is from each layer
LO, HI = V(-.86, -.03, -.42), V(.86, 2.0, .52)


class Field:
    """Distances on a grid, read smoothly in between. Exact near the surface, and `far` beyond."""
    def __init__(self, tag, band, soft=1):
        lo, hi = LO, HI
        dims = np.ceil((hi - lo) / VOX).astype(int)
        t = openvdb.createLinearTransform(VOX)
        grid = openvdb.FloatGrid.createLevelSetFromPolygons(((BASE[tag + '.co'] - lo).astype(np.float64)), triangles=BASE[tag + '.tri'].astype(np.uint32), transform=t, halfWidth=band)
        a = np.full(dims, band * VOX, np.float32)
        grid.copyToArray(a)
        for _ in range(soft):
            for ax in range(3):
                a = (np.roll(a, 1, ax) + a * 2 + np.roll(a, -1, ax)) * .25
        self.a, self.dims = a, dims

    def __call__(self, p):
        q = (p - LO) / VOX
        i = np.clip(np.floor(q).astype(np.int32), 0, self.dims - 2)
        f = np.clip(q - i, 0, 1)
        x, y, z = i.T
        a, (fx, fy, fz) = self.a, f.T
        c = lambda dx, dy: a[x + dx, y + dy, z] * (1 - fz) + a[x + dx, y + dy, z + 1] * fz
        return ((c(0, 0) * (1 - fy) + c(0, 1) * fy) * (1 - fx) + (c(1, 0) * (1 - fy) + c(1, 1) * fy) * fx).astype(np.float32)


class Look:
    """What the nearest spot of the source looks like: its picture, its bumps, and which bones move it."""
    def __init__(self, tag):
        self.tri, self.uv, self.w, self.co = BASE[tag + '.tri'], BASE[tag + '.uv'], BASE[tag + '.w'], BASE[tag + '.co']
        self.tex, self.bump = BASE[tag + '.tex'], BASE.get(tag + '.bump')
        self.tree = BVHTree.FromPolygons([Vector(v) for v in self.co.tolist()], self.tri.tolist())
        # Which way u runs over each triangle, to turn its bumps.
        P, U = self.co[self.tri], self.uv
        e1, e2, d1, d2 = P[:, 1] - P[:, 0], P[:, 2] - P[:, 0], U[:, 1] - U[:, 0], U[:, 2] - U[:, 0]
        det = d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1]; det = np.where(np.abs(det) < 1e-12, 1e-12, det)[:, None]
        n = lambda v: v / np.maximum(1e-9, np.linalg.norm(v, axis=1, keepdims=True))
        self.T, self.B = n((e1 * d2[:, 1:] - e2 * d1[:, 1:]) / det), n((e2 * d1[:, :1] - e1 * d2[:, :1]) / det)

    def near(self, p):
        find = self.tree.find_nearest
        hits = [find(q) for q in p.tolist()]
        t = np.array([h[2] for h in hits]); s = np.array([tuple(h[0]) for h in hits], np.float32)
        a, b, c = (self.co[self.tri[t, k]] for k in range(3))
        v0, v1, v2 = b - a, c - a, s - a
        d00, d01, d11, d20, d21 = ((x * y).sum(1) for x, y in ((v0, v0), (v0, v1), (v1, v1), (v2, v0), (v2, v1)))
        den = np.maximum(1e-14, d00 * d11 - d01 * d01)
        v, w = (d11 * d20 - d01 * d21) / den, (d00 * d21 - d01 * d20) / den
        return t, np.clip(np.stack([1 - v - w, v, w], 1), 0, 1)

    def color(self, p):
        """Linear colour, a push of the surface from its bump map, and the place on the picture."""
        t, b = self.near(p)
        uv = (self.uv[t] * b[..., None]).sum(1)
        n = self.tex.shape[0]
        x, y = np.clip((uv[:, 0] * n).astype(int), 0, n - 1), np.clip(((1 - uv[:, 1]) * n).astype(int), 0, n - 1)
        c = (self.tex[y, x].astype(np.float32) / 255) ** 2.2
        push = np.zeros_like(c)
        if self.bump is not None:
            m = self.bump.shape[0]
            k = self.bump[np.clip(((1 - uv[:, 1]) * m).astype(int), 0, m - 1), np.clip((uv[:, 0] * m).astype(int), 0, m - 1)].astype(np.float32) / 127.5 - 1
            push = self.T[t] * k[:, :1] + self.B[t] * k[:, 1:2]
        return c, push, uv

    def weights(self, p):
        t, b = self.near(p)
        return (self.w[self.tri[t]] * b[..., None]).sum(1)


# ---------------------------------------------------------------- where things broke out of him
def axis_point(bone, t=.5):
    return AT[bone] * (1 - t) + TIP[bone] * t


# Limbs that stay: name, bone, a spot inside him, the way they point, the kind, their size, how much cloth is gone round them.
GROWN = [
    ('rib', 'chest', (.05, 1.27, .02), (.86, .05, .5), 'arm', 1., .085),
    ('hump', 'chest', (-.11, 1.42, -.1), (-.3, .72, -.62), 'arm', 1.12, .13),
    ('gut', 'spine', (-.07, 1.10, .1), (-.35, -.05, 1), 'gaunt', .8, .075),
    ('hip', 'hips', (-.06, .98, -.02), (-1, -.12, -.25), 'leg', .86, .085),
    ('top', 'clavL', (.13, 1.44, -.02), (.42, .9, -.12), 'gaunt', 1., .075),
    ('back', 'spine', (.06, 1.14, -.05), (.35, .05, -1), 'leg', .92, .095),
    ('thigh', 'thighL', None, (1, .1, .35), 'gaunt', .85, .07),
    ('neck', 'neck', (-.02, 1.60, .02), (-.85, .45, .3), 'gaunt', .62, .05),
]
# Holes that gush: bone, a spot inside, the way out.
SPOUTS = [
    ('chest', (.07, 1.36, .02), (.35, .12, 1)), ('spine', (.06, 1.06, .1), (.3, -.1, 1)), ('chest', (.10, 1.33, -.05), (.4, .2, -1)), ('spine', (-.1, 1.17, .0), (-1, .1, .35)),
    ('thighR', None, (-.35, 0, 1)), ('chest', (-.11, 1.40, .0), (-.45, .45, .8)), ('hips', (-.08, .98, -.05), (-.25, .1, -1)),
]


def onto(start, way, f):
    """The spot where a line from inside him comes out."""
    way = V(*way) / np.linalg.norm(way)
    t = np.arange(0, .5, .002, dtype=np.float32)
    d = f(V(*start) + t[:, None] * way)
    i = int(np.nonzero(d < 0)[0].max()) if (d < 0).any() else 0
    return V(*start) + way * t[i], way


print('HAULER fields')
FS, FW, FB, FC = Field('skin', 16), Field('wear.thick', 15), Field('boots.thick', 8), Field('cap.thick', 8, 0)
plain = lambda p: np.minimum(FS(p), FW(p))
START = {'thigh': axis_point('thighL', .52), 'thighR': axis_point('thighR', .5)}
SITES = [(n, bone, *onto(a if a is not None else START['thigh'], way, plain), kind, size, gap) for n, bone, a, way, kind, size, gap in GROWN]
HOLES = [(bone, *onto(a if a is not None else START['thighR'], way, plain)) for bone, a, way in SPOUTS]
RIBS = V(-.150, 1.300, .13)  # the big wound on his right side


def sockets(p):
    """How far a spot is from the ragged edge of the cloth round whatever broke out of him, negative where the cloth is gone."""
    q = p * S
    rag = (cloud(q * 4.2 + 3) - .5) * .075 + (noise(q * V(11, 11, 11)) - .5) * .022
    d = np.full(len(p), 9., np.float32)
    for _, _, at, way, _, _, gap in SITES:
        d = np.minimum(d, np.linalg.norm(p - at, axis=1) - gap)
    for _, at, _ in HOLES:
        d = np.minimum(d, np.linalg.norm(p - at, axis=1) - .048)
    d = np.minimum(d, np.linalg.norm((p - RIBS) / V(1, 1.25, 1), axis=1) - .1)
    return d + rag


def growths(p):
    """Flesh that swelled up where limbs come out."""
    d = egg(p, (-.12, 1.45, -.15), (.135, .12, .095))
    d = join(d, egg(p, (-.19, 1.40, -.11), (.08, .08, .08)), .05)
    for name, _, at, way, kind, size, gap in SITES:
        d = join(d, cone(p, at - way * .05, at + way * .018, .062 * size, .047 * size), .035)
    return d


def craters(p, r=0.):
    d = np.full(len(p), 9., np.float32)
    for _, at, way in HOLES:
        d = np.minimum(d, cone(p, at - way * .05, at + way * .05, .021 + r, .029 + r))
    return d


def flesh(p):
    """His body without holes."""
    d = join(FS(p), growths(p), .03)
    # A swollen rim round every hole.
    for _, at, way in HOLES:
        q = p - at
        along = q @ way
        ring = np.sqrt((np.linalg.norm(q - along[:, None] * way, axis=1) - .036) ** 2 + along ** 2) - .012
        d = join(d, ring, .018)
    return d


def mirrored(p):
    return np.stack([np.abs(p[:, 0]), p[:, 1], p[:, 2]], 1)


# ---- his face. The bite is a wedge, open a little, torn far back on his left.
MOUTH = AT['head'] + V(0, -.012, .095)


def maw(p):
    m, z = np.abs(p[:, 0]), p[:, 2] - MOUTH[2]
    wide = np.where(p[:, 0] > 0, .058, .036) + (cloud(p * S * 12) - .5) * .02
    gap = np.abs(p[:, 1] - MOUTH[1] - np.where(p[:, 0] > 0, m * .25, 0)) - .010 - .006 * np.cos(p[:, 0] * 60)
    return np.maximum.reduce([gap, m - wide, -.055 - z])


# Sunk deep into his skull. The one on the torn side bulges out of raw meat, with nothing left to close over it.
EYES = [(AT['head'] + V(.034, .030, .088), .0150), (AT['head'] + V(-.033, .029, .081), .0130)]


def sockets_of_eyes(p):
    d = np.full(len(p), 9, np.float32)
    for at, _ in EYES:
        d = np.minimum(d, (np.linalg.norm((p - at - V(0, .001, .013)) / V(.0255, .0185, .026), axis=1) - 1) * .0185)
    return d


def eyeballs(p):
    return np.minimum(*(np.linalg.norm(p - at, axis=1) - size for at, size in EYES))


def torn(p):
    """Where his skin is gone: half his face, his right side."""
    q = p * S
    d = np.linalg.norm((p - AT['head'] - V(.055, .015, .075)) / V(.042, .055, .06), axis=1) - 1 + (cloud(q * 9) - .5) * .7
    e = np.linalg.norm((p - RIBS) / V(.085, .105, .09), axis=1) - 1 + (cloud(q * 5 + 9) - .5) * .8
    return np.minimum(d * .045, e * .085)


def bones(p):
    """Ribs, and the skull and jaw on the torn side of his face."""
    s = p[:, 1] + (p[:, 2]) * .35
    k = (s / .036) % 1 - .5
    rib = np.sqrt((FS(p) + .017) ** 2 + (k * .036) ** 2) - .0085
    rib = np.maximum(rib, np.abs(p[:, 1] - RIBS[1]) - .16)
    skull = FS(p) + .007 + step(.47, .6, cloud(p * S * 6)) * .004
    return np.where(p[:, 1] > AT['neck'][1], skull, rib)


def skinned(p, fine=True):
    d = flesh(p)
    # Kept well inside the cloth where the cloth is whole.
    d = d + .012 * step(.0, .02, sockets(p)) * step(.02, .008, np.abs(FW(p)))
    if fine:
        q = p * S
        head = step(1.60, 1.66, p[:, 1])
        d = d - (cloud(q * 3.2) - .5) * .012 * (1 - head * .8) - (cloud(q * 11) - .5) * .0045
        near = step(.04, -.01, sockets(p))
        d = d - B.boils(q * 1.6, 5.) * .010 * (near * .9 + .1) * (1 - head)
        # Sinews run from a new limb into the old flesh.
        d = d - near * (1 - np.abs(noise(q * V(13, 13, 13)) - .5) * 2) ** 6 * .006
        t = torn(p)
        whole = d
        d = cut(d, np.maximum(t, -(whole + .024)), .004) + step(.004, -.006, t) * (noise(q * V(16, 5, 16)) - .5) * .008
        d = np.minimum(d, np.maximum(bones(p), t - .004))
        d = cut(d, craters(p), .006)
        d = cut(d, maw(p), .003)
        # Brows like a ledge over them.
        d = d - step(.024, .0, np.linalg.norm((mirrored(p) - AT['head'] - V(.034, .058, .108)) / V(1.7, .8, 1), axis=1)) * .009
        d = np.minimum(cut(d, sockets_of_eyes(p), .004), eyeballs(p))
    return d


# ---- his vest: quilted, worn open over the shirt, with a collar of fleece
def armhole(p):
    return np.minimum(*(cone(p, AT['arm' + s] + V(m * -.01, .035, 0), AT['fore' + s], .108 if s == 'L' else .122, .15) for s, m in (('L', 1), ('R', -1))))


def vest_edge(p):
    """Negative where the vest is."""
    x, y, z = p.T
    front = np.where(z > .02, .062 + step(1.42, 1.0, y) * .055 + step(1.38, 1.52, y) * .015 - np.abs(x), -1)
    return np.maximum.reduce([.955 + .02 * np.sin(x * 9) - y, y - 1.535 - z * .3, front, -armhole(p), np.abs(x) - .285])


def quilts(p):
    k = (p[:, 1] + np.abs(p[:, 0]) * .06) / .074
    return np.abs(np.sin(k * math.pi)) ** .55


def collar(p):
    c = AT['neck'] + V(0, -.03, -.0)
    q = p - c
    q = np.stack([q[:, 0], q[:, 1] + q[:, 2] * .55, q[:, 2]], 1)
    r = np.sqrt(q[:, 0] ** 2 + (q[:, 2] * .95) ** 2)
    d = np.sqrt((r - .122) ** 2 + (q[:, 1] * .62) ** 2) - .027
    return np.maximum(d, .05 - np.where(q[:, 2] > 0, np.abs(q[:, 0]), 9))


def vest(p, fine=True):
    base = plain(p)
    k = quilts(p) if fine else .7
    d = np.maximum(base - .013 - .008 * k, vest_edge(p))
    c = collar(p)
    if fine:
        c = c - (noise(p * S * 34) - .4) * .008 - (cloud(p * S * 9) - .5) * .012
    return np.minimum(d, c)


def dressed(p, fine=True):
    """Everything he wears, without the holes: shirt and jeans, vest, boots, cap, belt buckle."""
    d = np.minimum(FW(p) - .0025, vest(p, fine))
    buckle = np.maximum(np.linalg.norm((p - BUCKLE) / V(.052, .036, .5), axis=1) - 1, 0) * .036 + np.maximum(0, np.abs(p[:, 2] - BUCKLE[2]) - .006)
    return d, FB(p), FC(p), buckle - .003


ZS = np.arange(0, .4, .001, dtype=np.float32)
WAIST = float(AT['hips'][1]) + .035
BUCKLE = V(0, WAIST, ZS[np.nonzero(plain(np.stack([ZS * 0, ZS * 0 + WAIST, ZS], 1)) < 0)[0].max()] + .004)


def body(p, fine=True):
    d = skinned(p, fine)
    cloth, boots, cap, buckle = dressed(p, fine)
    if fine:
        q = p * S
        cloth = cloth - (noise(q * V(5, 9, 5)) - .5) * .004
    # Cloth is torn wherever a limb broke out.
    d = np.minimum(d, np.maximum(cloth, -sockets(p)))
    return np.minimum(np.minimum(d, np.minimum(boots, cap)), buckle)


print('HAULER sockets', [(n, np.round(a, 3).tolist()) for n, _, a, *_ in SITES], 'mouth', MOUTH, 'buckle', BUCKLE)


# ---------------------------------------------------------------- colour
LOOKS = {}


def look(tag):
    if tag not in LOOKS:
        LOOKS[tag] = Look(tag)
    return LOOKS[tag]


def dead(q, lum):
    """Skin weeks after: grey and olive, marbled with black veins, bruised where blood settled. `lum` keeps the pores and creases of the real skin."""
    big, small, tiny = cloud(q * 1.1 + 3), cloud(q * 4.6), cloud(q * 15 + 2)
    c = mix(V(.120, .100, .066) + 0 * q, V(.055, .066, .034), step(.42, .6, big))
    c = mix(c, V(.085, .050, .062), step(.5, .66, cloud(q * 1.7 + 40)) * .8)
    c = c * (.2 + 1.6 * lum)[:, None] * (.35 + 1.1 * small)[:, None] * (.75 + .5 * tiny)[:, None]
    vein = 1 - step(0, .035, np.abs(cloud(q * 2.6 + 21) - .5))
    c = c * (1 - vein[:, None] * V(.62, .72, .5))
    sore = step(.56, .66, cloud(q * 4.2 + 60))
    c = mix(c, V(.10, .013, .009) * (.4 + small)[:, None], sore * .85)
    crust = step(.6, .7, tiny) * .45
    c = mix(c, V(.05, .032, .018), crust)
    return c, .56 - sore * .22 + (tiny - .5) * .2 - step(.5, .62, cloud(q * 2.2 + 31)) * .14, small, tiny


def drip(p, at, way, wide=.03, long=.34):
    """Where something ran down from a hole."""
    out = way.copy(); out[1] = 0
    side = np.cross(V(0, 1, 0), out / max(1e-3, np.linalg.norm(out)))
    x, y = (p - at) @ side, at[1] - p[:, 1]
    fall = noise(np.stack([x * 95, y * 5 + 3, np.full(len(p), at[0] * 31)], 1))
    front = step(-.02, .03, (p - at) @ (out / max(1e-3, np.linalg.norm(out))) + .05)
    return step(wide * (1 + y * 1.4), wide * .35, np.abs(x) + (fall - .5) * .025) * step(-.03, .0, y) * step(long, long * .25, y + fall * .16) * front


PLAID = 21.


def plaid(uv):
    """Red and black flannel, crossed by thin pale threads."""
    a, b = uv[:, 0] * PLAID % 1, uv[:, 1] * PLAID % 1
    A, B_ = step(.46, .5, a) * step(1., .96, a), step(.46, .5, b) * step(1., .96, b)
    c = V(.115, .009, .007) + 0 * np.stack([a, a, a], 1)
    c = mix(c, V(.010, .009, .009), (A + B_) * .5 * .97)
    thin = np.maximum(step(.018, .010, np.abs(a - .23)), step(.018, .010, np.abs(b - .23)))
    c = mix(c, V(.26, .20, .10), thin * .55)
    twill = .82 + .36 * step(.3, .7, (uv[:, 0] + uv[:, 1]) * 900 % 1)
    return c * twill[:, None]


CAP_AT = AT['head'] + V(0, .11, 0)


def cap_color(p, uv):
    """Foam in front, plastic mesh behind, a truck on the front."""
    q = (p - CAP_AT - V(0, .008, -.012)) @ turn((1, 0, 0), math.radians(-20))
    a, y = np.arctan2(q[:, 0], q[:, 2]), q[:, 1]
    brim = uv[:, 1] > .5
    foam = step(.92, .88, np.abs(a)) * (~brim)
    navy, cream = V(.014, .022, .05), V(.36, .31, .20)
    c = np.tile(navy, (len(p), 1))
    grid = np.maximum(np.abs(np.sin(a * 62)), np.abs(np.sin(y * 420)))
    c = mix(c, V(.003, .003, .003), step(.86, .72, grid) * (1 - foam) * (~brim))
    c = mix(c, cream, foam)
    # The badge: a lorry seen from the side, in an oval.
    x, h = -a / .62, (y - .012) / .042
    oval = np.sqrt(x ** 2 + h ** 2)
    c = mix(c, V(.17, .012, .008), foam * step(1.02, .98, oval))
    c = mix(c, cream, foam * step(.95, .92, oval) * step(.84, .87, oval))
    box = lambda x0, x1, y0, y1: (x > x0) & (x < x1) & (h > y0) & (h < y1)
    lorry = box(-.62, .18, -.18, .38) | box(.23, .42, -.18, .30) | box(.42, .62, -.18, .04) | box(-.62, .62, -.28, -.2)
    for w in (-.45, -.27, .3, .5):
        lorry |= (x - w) ** 2 + ((h + .32) * .75) ** 2 < .0075
    c = mix(c, cream, foam * lorry)
    seam = step(.05, .02, np.abs(np.abs(a) - .9)) * (~brim)
    return c * (1 - .5 * seam)[:, None], .9 - .25 * (1 - foam) * (~brim)


def paint(p, n, coat, detail=True):
    q = p * S
    small, tiny = cloud(q * 4.6), cloud(q * 15 + 2)
    if not detail:  # hair of the beard
        return np.tile(V(.085, .070, .055), (len(p), 1)) * (.35 + 1.1 * rng.random(len(p)))[:, None], small, small
    sock = sockets(p)
    shirt, coat_, boots, cap = FW(p), vest(p), FB(p), FC(p)
    cloth, bootd, capd, buckle = dressed(p)
    own = skinned(p)
    layers = np.stack([own, np.maximum(shirt, -sock), np.maximum(coat_, -sock), bootd, capd, buckle], 1)
    kind = np.argmin(layers, 1)
    c, rough, h = np.zeros((len(p), 3), np.float32), np.full(len(p), .8, np.float32), np.zeros(len(p), np.float32)
    grime = step(.42, .68, cloud(q * 1.5 + 12) * .6 + small * .4)

    # ---- flesh
    i = kind == 0
    if i.any():
        P_, Q_ = p[i], q[i]
        src, _, _ = look('skin').color(P_)
        c_, r_, sm, ti = dead(Q_, src.mean(1))
        head = step(AT['neck'][1], AT['neck'][1] + .05, P_[:, 1])
        raw = step(.03, -.03, sock[i]) * (1 - head * .5)
        c_ = mix(c_, V(.085, .020, .022) * (.4 + sm)[:, None], raw * .55)
        blister = B.boils(Q_ * 1.6, 5.) * (raw * .9 + .1) * (1 - head)
        c_ = mix(c_, V(.30, .27, .06) * (.4 + blister)[:, None], step(.4, .85, blister) * .7)
        t, fl = torn(P_), flesh(P_)
        hole = step(.004, -.003, t)
        bone = step(.0035, .0005, bones(P_)) * step(-.0005, .003, -fl)
        gore, wet = B.butcher(Q_, -fl * S * 2.2, bone, t, sm, ti, .3)
        c_ = mix(c_, V(.05, .007, .005) * (.4 + sm)[:, None], step(.03, .0, t) * .8)
        c_, r_ = mix(c_, gore, hole), r_ * (1 - hole) + wet * hole
        # The mouth, black at the back.
        m = maw(P_)
        lip, within = step(.012, .002, np.abs(m)), step(.002, -.002, m)
        c_ = mix(c_, V(.05, .008, .007) * (.5 + sm)[:, None], lip * .8)
        c_ = mix(c_, V(.075, .012, .010) * (.3 + sm)[:, None] * step(-.05, .0, P_[:, 2] - MOUTH[2])[:, None], within)
        # Black round the eyes, and the eyes themselves clouded over, shot through with blood.
        deep = step(.016, -.004, sockets_of_eyes(P_))
        c_ = mix(c_, V(.022, .006, .006) * (.5 + sm)[:, None], deep * .9)
        for at, size in EYES:
            ball, look_ = step(.0012, .0002, np.linalg.norm(P_ - at, axis=1) - size), np.arccos(np.clip(((P_ - at) @ V(0, -.12, .992)) / size, -1, 1))
            veins = (1 - step(0, .05, np.abs(noise(Q_ * 70) - .5))) * step(.35, 1.1, look_)
            white = mix(V(.62, .56, .36) + 0 * P_, V(.30, .02, .012), np.clip(veins * .8 + step(.8, 1.4, look_) * .8, 0, 1))
            white = mix(white, V(.33, .36, .20), step(.74, .62, look_))
            white = mix(white, V(.02, .018, .01), step(.34, .26, look_))
            c_, r_ = mix(c_, white, ball), r_ * (1 - ball) + .12 * ball
        # Holes that gush.
        crater = step(.006, -.002, craters(P_))
        rim = step(.03, .004, craters(P_)) * (1 - crater)
        c_ = mix(c_, V(.13, .035, .014) * (.4 + sm)[:, None], rim * .8)
        c_ = mix(c_, V(.17, .24, .018) * (.4 + 1.1 * sm)[:, None], crater)
        r_ = r_ * (1 - crater) + .15 * crater
        c[i], rough[i] = c_, r_
        h[i] = (ti - .5) * .0022 + src.mean(1) * .004 + noise(Q_ * V(14, 14, 5)) * .004 * hole

    # ---- shirt, jeans and belt
    i = kind == 1
    if i.any():
        src, _, uv = look('wear').color(p[i])
        lum = src.mean(1)
        jeans = (uv[:, 0] > .355) & (uv[:, 0] < .72)
        flannel = plaid(uv) * np.clip(lum / .045, .3, 1.5)[:, None] * 1.25
        denim = src * V(.80, .88, 1.0) * .85
        worn = step(.05, .13, lum)
        c_ = np.where(jeans[:, None], denim * (1 + worn * .4)[:, None], flannel)
        g = grime[i] * np.where(jeans, .55, .42) + step(.45, .05, p[i][:, 1]) * .35
        c[i] = mix(c_, V(.030, .023, .014) * (.6 + .6 * tiny[i])[:, None], np.clip(g, 0, .9))
        rough[i] = .9 - step(.55, .65, cloud(q[i] * 1.9 + 77)) * .25
        h[i] = np.abs(np.sin(uv[:, 0] * 2600) + np.sin(uv[:, 1] * 2600)) * .0002 + noise(q[i] * V(7, 11, 7)) * .002

    # ---- vest
    i = kind == 2
    if i.any():
        P_, Q_ = p[i], q[i]
        k, fleece = quilts(P_), step(.004, -.001, collar(P_) - .004)
        duck = V(.150, .088, .034) * (.55 + .6 * small[i])[:, None] * (.62 + .45 * k)[:, None]
        weave = noise(Q_ * V(60, 60, 60))
        duck = duck * (.8 + .4 * weave)[:, None]
        duck = mix(duck, V(.036, .024, .013), np.clip(grime[i] * .7 + (1 - k) * .35, 0, .9))
        wool = V(.27, .235, .165) * (.35 + .9 * noise(Q_ * 34))[:, None]
        wool = mix(wool, V(.07, .052, .032), grime[i] * .7)
        c[i] = mix(duck, wool, fleece)
        # A line of poppers down the front edge.
        rough[i] = .82 + .12 * fleece
        h[i] = weave * .0012 + noise(Q_ * V(9, 16, 9)) * .003

    for j, tag in ((3, 'boots'), (4, 'cap')):
        i = kind == j
        if i.any():
            src, _, uv = look(tag).color(p[i])
            if tag == 'cap':
                c_, r_ = cap_color(p[i], uv)
                g = grime[i] * .55
            else:
                c_, r_ = src * V(.95, .68, .42) * .9 + V(.012, .007, .003), .5 + .3 * small[i]
                g = np.clip(grime[i] * .4 + step(.09, .02, p[i][:, 1]) * .8, 0, .9)
            c[i] = mix(c_, V(.034, .026, .016) * (.6 + .6 * tiny[i])[:, None], g)
            rough[i], h[i] = r_, (tiny[i] - .5) * .002
    i = kind == 5
    if i.any():
        d = np.linalg.norm((p[i] - BUCKLE) / V(.052, .036, .5), axis=1)
        relief = step(.86, .9, d) + step(.45, .5, cloud(q[i] * 14)) * step(.8, .7, d)
        c[i] = mix(V(.05, .034, .012) + 0 * p[i], V(.36, .25, .10), relief * (.4 + .6 * small[i]))
        rough[i], h[i] = .3, relief * .004

    # ---- what ran down him. Acid from the holes, blood from everything else.
    slime = np.zeros(len(p), np.float32)
    for _, at, way in HOLES:
        slime = np.maximum(slime, np.maximum(drip(p, at, way), step(.075, .03, np.linalg.norm(p - at, axis=1) + (small - .5) * .05)))
    red = step(.075, .0, sock + (small - .5) * .05) * .95
    for _, _, at, way, _, size, _ in SITES:
        red = np.maximum(red, drip(p, at, way, .075 * size, .42))
    fed = p - MOUTH
    red = np.maximum(red, step(.15, .02, np.linalg.norm(fed * V(1.25, .55, 1) * np.where(fed[:, 1:2] > 0, 3., 1.), axis=1) + (small - .5) * .09) * step(.0, .05, fed[:, 2] + .08))
    for s in 'LR':
        red = np.maximum(red, step(.20, .06, np.linalg.norm(p - TIP['hand' + s], axis=1) + (small - .5) * .14) * .85)
    red = np.maximum(red, step(.655, .71, cloud(q * 1.6 + 90)) * .8)
    crater = step(.012, .0, craters(p))
    clean = np.where(kind == 0, step(-.002, .02, np.abs(torn(p))) * .75 + .25, 1.) * (1 - crater)
    c, rough = B.bloody(c, rough, q, red * clean * (1 - slime * .7))
    w = slime * (1 - crater) * step(.28, .45, cloud(q * 6 + 8)) * .85
    c = mix(c, V(.060, .080, .010) * (.45 + 1.1 * small)[:, None], w)
    rough = rough * (1 - w) + .2 * w
    return np.clip(c, 0, 1), np.clip(rough, .1, 1), h


def slope(f, p, e=.0012):
    """As in dog.py. The last look at each pixel also gets the wrinkles that came with the clothes."""
    g = np.stack([f(p + V(*o)) - f(p - V(*o)) for o in ((e, 0, 0), (0, e, 0), (0, 0, e))], 1)
    g = g / np.maximum(1e-9, np.linalg.norm(g, axis=1, keepdims=True))
    if f is body and e > .0015:
        for tag, field in (('wear', FW), ('boots', FB)):
            i = np.nonzero((np.abs(field(p)) < .004) & (np.abs(f(p)) < .004) & (sockets(p) > 0) & ((vest(p) > .003) | (tag == 'boots')))[0]
            if len(i):
                g[i] += look(tag).color(p[i])[1] * .9
        g = g / np.maximum(1e-9, np.linalg.norm(g, axis=1, keepdims=True))
    return g


# ---------------------------------------------------------------- teeth, rags, chain and beard
MEAT, HUNG, STEEL = (.24, .028, .02), (.09, .010, .008), (.35, .34, .32)


def rag(at, way, long, wide, tone):
    """A strip torn loose, hanging from the edge of a hole."""
    at, way = V(*at), V(*way)
    out = [at - way * .01, at + way * .014 - V(0, long * .25, 0), at + way * .016 - V(0, long * .65, 0), at + way * .010 - V(0, long, 0)]
    g = B.horn(out, [wide, wide * .8, wide * .55, .001], 4, 0)
    return g, B.tones(g, tone, tuple(x * .5 for x in tone), 4)


def body_parts():
    out = []
    # Teeth, long, broken, set on both sides of the bite.
    for m in (-1, 1):
        for i in range(8 if m > 0 else 5):
            a = (i + .5) * .19
            x, z = m * .042 * math.sin(a), MOUTH[2] - .004 - .040 * (1 - math.cos(a))
            up = MOUTH[1] + (abs(x) * .25 if m > 0 else 0)
            for bone, way in (('head', 1), ('jaw', -1)):
                if rng.random() > .14:
                    long = .019 * rng.uniform(.6, 1.25)
                    q = [(x + rng.uniform(-.001, .001), up + way * .013, z), (x, up + way * (.013 - long * .6), z + .002), (x + rng.uniform(-.002, .002), up + way * (.013 - long), z + .001)]
                    g = B.horn(q, [.0046, .004, .0012], 5, 0)
                    out.append((bone, g, B.tones(g, (.5, .36, .2), (.8, .7, .45), 5)))
    names = list(NAMES)
    skin = look('skin')
    where = lambda q: names[int(np.argmax(skin.weights(V(*q)[None])[0]))]
    for name, bone, at, way, kind, size, gap in SITES:
        side = np.cross(way, V(.2, 1, .1)); side /= np.linalg.norm(side); up = np.cross(way, side)
        for k in range(9):
            a = rng.uniform(0, TAU)
            o = side * math.cos(a) + up * math.sin(a)
            red = rng.random() < .55
            spot = at + o * (gap * (.55 if red else 1.0))
            f = plain(spot[None])[0]
            spot = spot - way * max(-.02, min(.05, f - .004))
            g, tone = rag(spot, way * .6 + o * .4, rng.uniform(.03, .10), rng.uniform(.004, .009), HUNG if red else (.10, .012, .010) if name != 'thigh' and name != 'hip' else (.03, .045, .08))
            out.append((where(spot), g, tone))
    # A chain from his belt to his wallet.
    s = [V(-.10, WAIST - .005, .15), V(-.155, WAIST - .10, .125), V(-.205, WAIST - .135, .04), V(-.20, WAIST - .10, -.06), V(-.15, WAIST - .02, -.125)]
    pts = np.array([sum(c * b for c, b in zip(s, (math.comb(4, i) * t ** i * (1 - t) ** (4 - i) for i in range(5)))) for t in np.linspace(0, 1, 27)])
    for i in range(26):
        g = B.horn([pts[i], (pts[i] + pts[i + 1]) / 2, pts[i + 1]], [.0025, .0062 if i % 2 else .0045, .0025], 5, 0)
        out.append(('hips', g, B.tones(g, STEEL, STEEL, 5)))
    return out


def tufts(co, nor, tri):
    """A beard, matted, and what is left of the hair under his cap."""
    P_ = co[tri]
    mid = P_.mean(1)
    area = np.linalg.norm(np.cross(P_[:, 1] - P_[:, 0], P_[:, 2] - P_[:, 0]), axis=1)
    f = mid - MOUTH
    beard = step(.075, .05, np.abs(f[:, 0])) * step(.012, -.006, f[:, 1] - np.abs(f[:, 0]) * .75) * step(-.085, -.07, f[:, 1]) * step(-.10, -.05, f[:, 2]) * (np.abs(maw(mid)) > .003)
    h = mid - AT['head']
    hair = .7 * step(.0, -.03, h[:, 2]) * step(.09, .07, h[:, 1]) * step(-.02, .01, h[:, 1]) * (FC(mid) > .006)
    want = (beard + hair) * (torn(mid) > .002) * (FS(mid) < .012)
    out = []
    if want.sum() <= 0:
        return out
    for t in rng.choice(len(tri), 230, p=area * want / (area * want).sum()):
        w = rng.dirichlet((1, 1, 1))
        a, n = (P_[t] * w[:, None]).sum(0), (nor[tri[t]] * w[:, None]).sum(0)
        n /= np.linalg.norm(n)
        flow = V(0, -1, .12) + V(*rng.normal(0, .25, 3)) if beard[t] > hair[t] else V(0, -1, -.35) + V(*rng.normal(0, .2, 3))
        flow -= n * (flow @ n) * .8; flow /= max(1e-6, np.linalg.norm(flow))
        side = np.cross(flow, n); side /= max(1e-6, np.linalg.norm(side))
        d = flow * .86 + n * rng.uniform(.25, .6)
        long, wide = rng.uniform(.035, .075), rng.uniform(.016, .026)
        k, s = rng.integers(D.TUFTS), side if rng.random() < .55 else side * .4 + n * .9
        root, end = a - n * .003, a + d * long
        pts = [root - s * wide / 2, root + s * wide / 2, end + s * wide * .5, end - s * wide * .5]
        u0, u1, v0, v1 = (k * 96 + 2) / D.SIZE, (k * 96 + 94) / D.SIZE, 1 - .5 / D.SIZE, (int(D.SIZE * D.BODY) + 7) / D.SIZE
        out.append((a, n, pts, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]))
    return out


plainly = lambda v: tuple(float(x) for x in v)
BONES = {n: (PARENT[n], plainly(AT[n]), plainly(TIP[n]), .05) for n in NAMES}
JAW = AT['head'] + V(0, .012, .028)
BONES['jaw'] = ('head', plainly(JAW), plainly(MOUTH + V(0, -.05, 0)), .03)


def weights(co, bones):
    co = np.asarray(co, np.float32)
    w = np.zeros((len(co), len(bones)), np.float32)
    names = list(bones)
    for o in ((0, 0, 0), (.02, 0, 0), (-.02, 0, 0), (0, .02, 0), (0, -.02, 0), (0, 0, .02), (0, 0, -.02)):
        w[:, :len(NAMES)] += look('skin').weights(co + V(*o))
    f = co - MOUTH
    head = names.index('head')
    chin = step(-.075, -.05, f[:, 2]) * step(.0, -.004, f[:, 1] - np.where(co[:, 0] > 0, np.abs(co[:, 0]) * .25, 0)) * step(-.115, -.085, f[:, 1]) * step(.085, .07, np.abs(co[:, 0]))
    chin = chin * (vest(co) > .006)
    w[:, :] *= (1 - chin)[:, None]
    w[:, names.index('jaw')] = chin * 7
    hat = FC(co) < .005
    w[hat] = 0; w[hat, head] = 1
    wool = collar(co) < .004
    w[wool] *= .15; w[wool, names.index('chest')] += 6
    boot = (FB(co) < .004) & (co[:, 1] < .06)
    for s in 'LR':
        i = boot & ((co[:, 0] > 0) == (s == 'L'))
        w[i] = 0; w[i, names.index('foot' + s)] = 1
    keep = np.sort(w, 1)[:, -4][:, None]
    w = np.where(w >= np.maximum(keep, .02 * w.sum(1, keepdims=True)), w, 0)
    return w / w.sum(1, keepdims=True)


# ---------------------------------------------------------------- loose limbs, straight along z from where they were torn off
class Limb:
    """One of his own limbs, cut off, laid out straight. `y` is the way an elbow or a toe bends."""
    def __init__(self, names, thick, hand):
        w, co = BASE['skin.w'], RAW
        idx = [NAMES.index(n) for n in names]
        share = w[:, idx]
        a = [RAW_AT[n] for n in names]
        ends = a[1:] + [RAW_TIP[names[-1]]]
        dirs = [(e - s) / np.linalg.norm(e - s) for s, e in zip(a, ends)]
        leg = names[0].startswith('thigh')
        x = V(1, 0, 0) if leg else np.cross(dirs[0], dirs[1])
        x = -x / np.linalg.norm(x) if not leg else -x
        out, at = np.zeros((len(co), 3)), np.zeros(3)
        self.joints = []
        for k, (s, d) in enumerate(zip(a, dirs)):
            if leg and k == 2:
                M = turn((1, 0, 0), math.radians(38)) @ M
            elif not (leg and k > 2):
                z = d; xx = x - z * (x @ z); xx = xx / np.linalg.norm(xx); yy = np.cross(z, xx)
                M = np.stack([xx, yy, z])  # rows: the new axes
            grow = np.diag([thick, thick, 1]) if k < 2 else np.eye(3) * hand
            G = grow @ M
            out += ((co - s) @ G.T + at) * share[:, k:k + 1]
            self.joints.append(at.copy())
            at = at + G @ (ends[k] - s)
        self.joints.append(at.copy())
        inside = share.sum(1)
        out = out / np.maximum(inside, 1e-6)[:, None]
        tri = BASE['skin.tri']
        good = (inside[tri] > .55).all(1)
        # Closed at the cut end, so that it has an inside.
        import bmesh
        me = bpy.data.meshes.new('limb'); me.from_pydata(out.tolist(), [], tri[good].tolist())
        bm = bmesh.new(); bm.from_mesh(me)
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
        bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=0)
        bmesh.ops.triangulate(bm, faces=bm.faces)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.verts.index_update()
        BASE['limb.co'] = np.array([v.co for v in bm.verts], np.float32)
        BASE['limb.tri'] = np.array([[v.index for v in f.verts] for f in bm.faces], np.int32)
        bm.free()
        self.root = float(BASE['limb.co'][:, 2].min())
        self.low, self.high = BASE['limb.co'].min(0), BASE['limb.co'].max(0)
        # For colours: the same corners with their old picture.
        self.co, self.tri = out.astype(np.float32), tri[good]
        BASE['limbskin.co'], BASE['limbskin.tri'], BASE['limbskin.uv'], BASE['limbskin.w'], BASE['limbskin.tex'] = self.co, self.tri, BASE['skin.uv'][good], w, BASE['skin.tex']


LIMBS = {'arm': (['armL', 'foreL', 'handL', 'gripL'], 1.12, 1.3), 'gaunt': (['armL', 'foreL', 'handL', 'gripL'], .92, 1.3), 'leg': (['thighL', 'calfL', 'footL'], 1.0, 1.1)}


def make_limb(kind):
    global LO, HI, VOX, FL
    names, thick, hand = LIMBS[kind]
    L = Limb(names, thick, hand)
    VOX = .0022
    LO, HI = L.low - .03, L.high + .03
    LO, HI = np.minimum(LO, V(-.1, -.1, -.16)).astype(np.float32), np.maximum(HI, V(.1, .1, .1)).astype(np.float32)
    FL = Field('limb', 14)
    J = [V(*j) for j in L.joints]
    seed = {'arm': 0., 'gaunt': 17., 'leg': 31.}[kind]
    long = float(J[-1][2])
    # Where flesh is missing: middles along it.
    gone = {'arm': [((.03, .02, J[1][2] * .62), (.035, .03, .07))], 'gaunt': [((0, -.02, J[1][2] + .11), (.05, .05, .085)), ((.02, .03, .09), (.03, .03, .05))], 'leg': [((-.03, .05, J[1][2] + .15), (.05, .04, .10)), ((.06, 0, .16), (.04, .05, .07))]}[kind]

    def lost(p):
        d = np.full(len(p), 9., np.float32)
        for c, r in gone:
            r = V(*r)
            d = np.minimum(d, (np.linalg.norm((p - V(*c)) / r, axis=1) - 1 + (cloud(p * S * 9 + seed) - .5) * .8) * r.min())
        return d

    def core(p):
        """Its bones, with a knob where it was pulled out of its socket."""
        r = .0145 if kind != 'leg' else .02
        d = cone(p, (0, 0, -.075), J[1], r, r * .9)
        d = join(d, egg(p, (.006, .004, -.085), (r * 1.75, r * 1.6, r * 1.6)), .012)
        d = join(d, egg(p, J[1], (r * 1.7, r * 1.4, r * 1.6)), .015)
        a, b = J[1], J[2]
        d = np.minimum(d, cone(p, a + V(.010, 0, .01), b + V(.012, 0, -.01), r * .72, r * .6))
        return np.minimum(d, cone(p, a + V(-.012, 0, .01), b + V(-.012, 0, -.01), r * .6, r * .66)) + (cloud(p * S * 14) - .5) * .002

    def whole(p):
        d = FL(p)
        if kind == 'gaunt':  # starved to the bone, all but the hand
            d = d + .009 * step(J[2][2] + .02, J[2][2] - .05, p[:, 2]) * (.6 + .8 * cloud(p * S * 3 + 8))
        return d

    def field(p, fine=True):
        d = whole(p)
        a = np.arctan2(p[:, 1], p[:, 0])
        frill = noise(np.stack([np.cos(a) * 2.2 + 5, np.sin(a) * 2.2 + 5, np.full(len(p), seed)], 1))
        # Torn off: flaps of skin at the end, strands of muscle, the bone out beyond them.
        end = -(p[:, 2] + .028 + (frill - .5) * .07)
        r = np.sqrt(p[:, 0] ** 2 + p[:, 1] ** 2)
        wide = (.050 if kind == 'arm' else .042 if kind == 'gaunt' else .075)
        d = join(d, cone(p, (0, 0, -.06), (0, 0, .05), wide * 1.06, wide * .82), .03)
        if fine:
            q = p * S
            d = d - (cloud(q * 5 + seed) - .5) * .007 - (cloud(q * 13) - .5) * .003
            d = d - B.boils(q * 1.9, seed) * .007 * step(J[2][2], J[2][2] - .06, p[:, 2])
            d = cut(d, np.maximum(lost(p), -(whole(p) + .022)), .004)
        d = np.maximum(d, end * .8)
        meat = np.maximum(r - wide * .8 + (cloud(p * S * V(9, 9, 2)) - .5) * .03, -(p[:, 2] + .062 + (noise(p * S * V(15, 15, 0) + 4) - .5) * .06))
        d = np.minimum(d, np.maximum(meat, p[:, 2] - .06))
        return np.minimum(d, core(p))

    def colors(p, n, coat, detail=True):
        q = p * S
        src, _, _ = look('limbskin').color(p)
        c, rough, small, tiny = dead(q + seed * 3, src.mean(1))
        blister = B.boils(q * 1.9, seed) * step(J[2][2], J[2][2] - .06, p[:, 2])
        c = mix(c, V(.30, .27, .06) * (.4 + blister)[:, None], step(.4, .85, blister) * .7)
        skin = whole(p)
        t = np.minimum(lost(p), (p[:, 2] + .012 + (small - .5) * .05))
        hole = step(.004, -.003, t)
        bone = step(.003, .0005, core(p))
        gore, wet = B.butcher(q, np.maximum(-skin, 0) * S * 2.4, bone, t, small, tiny, .3)
        c = mix(c, V(.05, .007, .005) * (.4 + small)[:, None], step(.03, .0, t) * .8)
        c, rough = mix(c, gore, hole), rough * (1 - hole) + wet * hole
        red = np.maximum(step(.13, .0, p[:, 2] + (small - .5) * .16) * .9, step(.62, .70, cloud(q * 1.8 + 90 + seed)) * .85)
        red = np.maximum(red, step(J[2][2] + .02, J[2][2] + .12, p[:, 2] + (small - .5) * .1) * .7)
        red = np.maximum(red, step(.05, .0, lost(p)) * .8)
        c, rough = B.bloody(c, rough, q, red * (1 - hole * .75))
        return np.clip(c, 0, 1), np.clip(rough, .1, 1), (tiny - .5) * .002 + src.mean(1) * .003 + noise(q * V(16, 16, 5)) * .004 * hole

    def parts():
        out = []
        for _ in range(12):
            a, r = rng.uniform(0, TAU), rng.uniform(.2, 1) * (.05 if kind != 'leg' else .07)
            x, y, z = math.cos(a) * r, math.sin(a) * r, rng.uniform(-.05, -.02)
            q = [(x, y, z + .02), (x * 1.1, y * 1.1, z - .02), (x * 1.2, y * 1.15, z - rng.uniform(.04, .10))]
            g = B.horn(q, [rng.uniform(.004, .009), .005, .001], 4, 0)
            out.append(('up', g, B.tones(g, MEAT, HUNG, 4)))
        return out

    chain = ['up', 'fore', 'hand', 'grip']
    pts = J if len(J) == 5 else [J[0], J[1], J[2], J[2] + (J[3] - J[2]) * .62, J[3]]
    bones_ = {n: (chain[i - 1] if i else None, plainly(pts[i]), plainly(pts[i + 1]), .03) for i, n in enumerate(chain)}

    def share(co, bones__):
        z = np.asarray(co)[:, 2]
        cuts = [step(pts[i][2] - w, pts[i][2] + w, z) for i, w in ((1, .035), (2, .02), (3, .012))]
        w = np.stack([1 - cuts[0], cuts[0] * (1 - cuts[1]), cuts[1] * (1 - cuts[2]), cuts[2]], 1)
        return w / w.sum(1, keepdims=True)

    D.main('hauler_' + kind, BONES=bones_, body=field, paint=colors, hard_parts=parts, tufts=lambda *_: [], hold=lambda *_: None, weights=share, slope=D.slope, COATS={'coat1': None},
           BOX=(.003 if not DRAFT else .004, LO + .005, HI - .005), TRIS=3000, SIZE=1024, delicate=lambda co: np.zeros(len(co), bool))
    print('HAULER limb', kind, 'long', long, 'joints', np.round(pts, 4).tolist())


def make_body():
    vox = .006 if DRAFT else .0042
    D.main('hauler_body', BONES=BONES, body=body, paint=paint, hard_parts=body_parts, tufts=tufts, hold=lambda *_: None, weights=weights, slope=slope, COATS={'coat1': None},
           BOX=(vox, V(-.80, -.015, -.36), V(.80, 1.98, .46)), TRIS=36000, SIZE=1024 if DRAFT else 2048,
           delicate=lambda co: (co[:, 1] > 1.6) | (sockets(co) < .03) | (np.abs(co[:, 0]) > .5) | (np.abs(maw(co)) < .012))
    # What the game needs besides: where limbs stay, where acid comes out, and spots all over him where more can grow.
    path = os.path.join(D.MODELS, 'hauler_body', 'hauler_body.json')
    data = json.load(open(path))
    pos = np.frombuffer(__import__('base64').b64decode(data['position']), '<f4').reshape(-1, 3)
    nor = np.frombuffer(__import__('base64').b64decode(data['normal']), '<i2').reshape(-1, 3) / 32767
    names = list(BONES)
    lead = weights(pos, BONES).argmax(1)
    ok = (FC(pos) > .01) & (FB(pos) > .01) & (np.abs(pos[:, 0]) < .62) & (pos[:, 1] > .3) & (plain(pos) > -.03) & (np.abs(maw(pos)) > .05) & ~np.isin(lead, [names.index(n) for n in ('handL', 'handR', 'gripL', 'gripR', 'jaw', 'footL', 'footR')])
    spots, pick = [], np.nonzero(ok)[0]
    rng.shuffle(pick)
    for gap in (.2, .16, .13, .105, .085):
        for i in pick:
            if len(spots) >= 90:
                break
            if all(np.linalg.norm(pos[i] - pos[j]) > gap for j in spots) and all(np.linalg.norm(pos[i] - s[2]) > .09 for s in SITES):
                spots.append(i)
    r = lambda v: [round(float(x), 4) for x in v]
    data['grown'] = [{'name': n, 'bone': b, 'at': r(a), 'way': r(w), 'kind': k, 'size': z} for n, b, a, w, k, z, _ in SITES]
    data['holes'] = [{'bone': b, 'at': r(a), 'way': r(w)} for b, a, w in HOLES]
    data['sites'] = [{'bone': names[lead[i]], 'at': r(pos[i]), 'way': r(nor[i])} for i in spots]
    json.dump(data, open(path, 'w'))
    print('HAULER sites', len(spots))


if __name__ == '__main__':
    for part in sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ('body', *LIMBS):
        make_body() if part == 'body' else make_limb(part)
