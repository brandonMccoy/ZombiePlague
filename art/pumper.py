"""Sculpts the gas station attendant: a gaunt old man in greasy dungarees whom fire has had once before, and what is left of him when it is done.

    blender --background --python art/pumper_base.py               (once: dresses him, needs MPFB, see people.py)
    PART=body|char blender --background --python art/pumper.py

Both have the same joints, so the game can put the charred one in the place of the other in any pose. Colours of glowing cracks are saturated
orange; src/assets/pumper.ts finds them by that, and decides how much they glow. The steps after that are those of dog.py.
Writes src/assets/models/pumper_<part>/.
"""
import math, os, sys
import numpy as np
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import dog as D
import boss as B
from dog import V, cloud, cone, cut, egg, join, noise, step
from boss import mix
from layers import Look, field

PART = os.environ.get('PART', 'body')
CHAR = PART == 'char'
K = 1.6  # how fine the grain of everything is
B.S = 1.
rng = np.random.default_rng(47)
BASE = dict(np.load(os.path.join(D.HERE, 'library', 'pumper-base.npz')))
NAMES = [str(n) for n in BASE['names']]
AT, TIP = dict(zip(NAMES, BASE['joints'].astype(np.float32))), dict(zip(NAMES, BASE['tips'].astype(np.float32)))
PARENT = {'hips': None, 'spine': 'hips', 'chest': 'spine', 'neck': 'chest', 'head': 'neck'}
for s in 'LR':
    PARENT |= {'clav' + s: 'chest', 'arm' + s: 'clav' + s, 'fore' + s: 'arm' + s, 'hand' + s: 'fore' + s, 'grip' + s: 'hand' + s, 'claw' + s: 'grip' + s, 'thigh' + s: 'hips', 'calf' + s: 'thigh' + s, 'foot' + s: 'calf' + s}
everything = np.concatenate([BASE[t + '.co'] for t in ('skin', 'boots', 'suit')])
LO, HI = everything.min(0) - .06, everything.max(0) + .06
VOX = .003
LOOKS = {}


def look(tag):
    if tag not in LOOKS:
        LOOKS[tag] = Look(BASE, tag)
    return LOOKS[tag]


FS = field(BASE['skin.co'], BASE['skin.tri'], LO, HI, VOX, 18)
FC, FB = (field(BASE[t + '.thick.co'], BASE[t + '.thick.tri'], LO, HI, VOX, 10) for t in ('suit', 'boots'))
MOUTH = AT['head'] + V(0, -.035, .108)
EYES = [(AT['head'] + V(x, .029, .0875), r) for x, r in ((.031, .0118), (-.031, .0128))]


# ---------------------------------------------------------------- burns
def burnt(p):
    """0 to 1: where the fire of long ago got him. His right side, most of his head, and both hands."""
    q = p * K
    jag = (cloud(q * 3.2 + 5) - .5) * .9 + (noise(q * 11) - .5) * .25
    x, y = p[:, 0], p[:, 1]
    head = step(.012, -.012, x + jag * .035 - .012 * step(1.70, 1.80, y)) * step(1.50, 1.54, y)
    crown = step(1.745, 1.775, y + jag * .03 + x * .15)
    arm = step(-.20, -.24, x + jag * .05)
    hand = step(.40, .46, x + jag * .06)
    return np.maximum.reduce([head, crown, arm, hand * .8]) if not CHAR else np.ones(len(p), np.float32)


def cracks(p, wide=1.):
    """0 to 1: a net of splits, as in a log that has burnt."""
    q = p * K + (np.stack([noise(p * 23), noise(p * 23 + 9), noise(p * 23 + 17)], 1) - .5) * .05
    a, b = np.abs(cloud(q * 5.5 + 31) - .5), np.abs(cloud(q * V(11, 7, 11) + 77) - .5)
    return np.maximum(step(.022 * wide, .002, a), step(.026 * wide, .003, b) * .8)


def melted(p):
    """Skin that ran like wax, and set."""
    q = p * K
    return (cloud(q * V(9, 3.2, 9) + 12) - .5) * .9 + (np.abs(cloud(q * V(17, 6, 17) + 40) - .5) * 2 - .4) * .5


def gone(p):
    """Below zero where his cheek is missing, on his right."""
    j = (cloud(p * 34) - .5) * .5
    d = (np.linalg.norm((p - MOUTH - V(-.036, .004, -.034)) / V(.024, .017, .036), axis=1) - 1 + j) * .017
    return np.minimum(d, maw(p)) if not CHAR else np.minimum(d, np.linalg.norm((p - MOUTH - V(0, .002, -.012)) / V(.040, .021, .045), axis=1) * .02 - .02 + j * .006)


def maw(p):
    m, z = np.abs(p[:, 0]), p[:, 2] - MOUTH[2]
    return np.maximum.reduce([np.abs(p[:, 1] - MOUTH[1] + m * .10) - .0048, m - .027, -.034 - z])


def sockets(p):
    d = np.full(len(p), 9, np.float32)
    for n, (at, r) in enumerate(EYES):
        wide = V(.0175, .0092, .019) if n == 0 and not CHAR else V(.0190, .0145, .021)
        d = np.minimum(d, (np.linalg.norm((p - at - V(0, 0, .011)) / wide, axis=1) - 1) * .010)
    return d


def eyeballs(p):
    if CHAR:
        return np.full(len(p), 9, np.float32)
    return np.minimum(*(np.linalg.norm(p - at, axis=1) - r for at, r in EYES))


def flesh(p):
    d = FS(p)
    m = p.copy(); m[:, 0] = np.abs(p[:, 0])
    # Hollow cheeks and temples, and cords in his neck.
    for at, r, deep in (((.052, -.012, .068), .024, .0075), ((.058, .062, .058), .022, .005)):
        d = d + deep * step(1, .2, np.linalg.norm((m - AT['head'] - V(*at)) / r, axis=1))
    d = d - .004 * step(.007, .0, np.abs(m[:, 0] - .030 - (1.60 - p[:, 1]) * -.12)) * step(1.50, 1.53, p[:, 1]) * step(1.60, 1.57, p[:, 1]) * step(.03, .06, p[:, 2])
    if CHAR:
        # Shrunk to the bone.
        rib = np.cos((p[:, 1] - np.abs(p[:, 0]) * .35) / .040 * 2 * math.pi)
        trunk = step(1.12, 1.17, p[:, 1]) * step(1.46, 1.42, p[:, 1]) * step(.19, .17, m[:, 0])
        hand = np.minimum(np.linalg.norm(m - AT['gripL'], axis=1), np.linalg.norm(m - AT['handL'], axis=1))
        d = d + .0015 + .0095 * step(.05, .13, hand) - rib * .0055 * trunk + .012 * step(.10, .02, np.linalg.norm((p - V(0, 1.10, .10)) * V(.7, .6, 1), axis=1))
    return d


def skinned(p, fine=True):
    d = flesh(p)
    if not fine:
        return d
    q, b = p * K, burnt(p)
    near = step(.03, .02, np.abs(d))
    d = d - (cloud(q * 9) - .5) * .0016 * near
    d = d - melted(p) * (.0050 if not CHAR else .0062) * b * near + cracks(p, 1.4 if CHAR else .8) * b * (.0030 if not CHAR else .0062) * near
    # His right ear melted away.
    if not CHAR:
        d = np.maximum(d, -(np.linalg.norm((p - AT['head'] - V(-.088, .012, -.010)) / V(.017, .040, .034), axis=1) - 1) * .016)
    d = cut(d, gone(p), .002)
    return np.minimum(cut(d, sockets(p), .003), eyeballs(p))


# ---------------------------------------------------------------- what he wears
def holes(p):
    """Below zero where sparks and fire ate through the cloth."""
    q = p * K
    d = (.735 - cloud(q * 2.3 + 63)) * .10 + (noise(q * 12) - .5) * .008
    d = np.minimum(d, 1.12 - cloud(q * 4 + 5) * .4 - burnt(p) * .72 * step(1.36, 1.44, p[:, 1]))  # the shirt on his burnt shoulder
    d = d + .1 * step(.72, .78, p[:, 1]) * step(1.16, 1.10, p[:, 1])  # nowhere he sits
    return d if not CHAR else np.minimum(d, .012 - (cloud(q * 2.1 + 8) - .43) * .1 + (noise(q * 9) - .5) * .02)


BELT = 1.055
HIP = V(.150, BELT - .02, .055)


def flares(p):
    """Four road flares in a loop on his left hip. One is missing: he will be holding it."""
    d = np.full(len(p), 9., np.float32)
    for i in (0, 1, 3):
        at = HIP + V(.026 - abs(i - 1.2) * .006, 0, .052 - i * .034)
        d = np.minimum(d, np.maximum(cone(p, at + V(0, .075, 0), at - V(.0, .095, 0), .0125, .0125), np.abs(p[:, 1] - at[1] + .01) - .090))
    loop = np.maximum(np.linalg.norm((p - HIP - V(.018, 0, 0)) / V(.034, 1, .078), axis=1) * .034 - .034, np.abs(p[:, 1] - HIP[1]) - .013)
    return d, loop


def rag(p):
    """A shop rag hangs out of his back pocket."""
    x, y, z = (p - V(-.095, .93, -.120)).T
    fold = np.sin(x * 95 + y * 9) * .010 + np.sin(y * 21) * .006
    wide = .030 + step(.02, -.10, y) * .020 + np.sin(y * 60) * .004
    return np.maximum.reduce([np.abs(z - fold + .012 + y * .04) - .0032, np.abs(x + np.sin(y * 13) * .008) - wide, np.abs(y + .055) - .115 + (cloud(p * 40) - .5) * .02])


def cap(p):
    """His cap, set far back, peak up. Its right side burnt away with what was under it."""
    q = p - AT['head'] - V(0, .078, .002)
    s, c = math.sin(.30), math.cos(.30)
    x, y, z = q[:, 0], q[:, 1] * c - q[:, 2] * s, q[:, 2] * c + q[:, 1] * s
    rise = .0065 + .014 * step(.0, .055, y)
    crown = np.maximum(np.minimum(FS(p), .05) - rise, -y)
    r = np.hypot(x / .078, (z - .055) / .115)
    peak = np.maximum.reduce([(r - 1) * .078, .075 - z, np.abs(y - .006 + x * x * 3.2 - (z - .08) * .12) - .0026])
    knob = np.linalg.norm(q - V(0, .083, -.012), axis=1) - .007
    jag = (cloud(p * 55) - .5) * .05 + (noise(p * 160) - .5) * .008
    left = -.012 - x + jag - .035 * step(.02, .08, z)
    return np.maximum(np.minimum.reduce([crown, peak, knob]), left * .8)


def dressed(p, fine=True):
    """Distances to work suit, boots, flares, the loop that holds them, rag and cap."""
    q = p * K
    weave = (cloud(q * 3.4 + 9) - .5) * .004 + (noise(q * V(8, 17, 8)) - .5) * .0022 if fine else 0
    suit = np.maximum(FC(p) - .0015 + weave, -holes(p) * .8)
    boots = FB(p)
    if CHAR:
        far = np.full(len(p), 9., np.float32)
        return [np.maximum(suit + .004 - melted(p) * .003, FC(p) - .004), boots + cracks(p) * .002 - .001, far, far, far, far]
    a, b = flares(p)
    return [suit, boots, a, b, rag(p), cap(p)]


def body(p, fine=True):
    return np.minimum.reduce([skinned(p, fine), *dressed(p, fine)])


# ---------------------------------------------------------------- lettering
def text(word, tall):
    """The outline of a word, asked per spot: x to the right, y up, from its middle."""
    c = bpy.data.curves.new(word, 'FONT'); c.body = word
    c.font = bpy.data.fonts.load(os.path.join(D.HERE, 'library', 'fonts', 'Anton-Regular.ttf'), check_existing=True)
    o = bpy.data.objects.new(word, c); bpy.context.scene.collection.objects.link(o)
    m = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    v = np.array([a.co[:2] for a in m.vertices]); lo, hi = v.min(0), v.max(0)
    v = (v - (lo + hi) / 2) * tall / (hi[1] - lo[1])
    m.calc_loop_triangles()
    tree = BVHTree.FromPolygons([Vector((x, y, 0)) for x, y in v.tolist()], [tuple(t.vertices) for t in m.loop_triangles])
    bpy.data.objects.remove(o)
    down = Vector((0, 0, -1))
    return lambda x, y: np.array([tree.ray_cast(Vector((a, b, 1)), down)[0] is not None for a, b in zip(x.tolist(), y.tolist())], bool), (hi - lo)[0] * tall / (hi[1] - lo[1])


DALE, _ = text('DALE', .017)
FIRM, _ = text('KETTLE CREEK', .026)
FUEL, _ = text('FUEL', .040)
TAG = V(.055, 1.335)


# ---------------------------------------------------------------- colour
def paint(p, n, coat, detail=True):
    q = p * K
    small, tiny = cloud(q * 4), cloud(q * 14 + 2)
    if not detail:  # hair and beard
        return np.tile(V(.24, .215, .17), (len(p), 1)) * (.25 + .9 * rng.random(len(p)))[:, None], small, small
    kind = np.argmin(np.stack([skinned(p), *dressed(p)], 1), 1)  # in that order
    c, rough, bump = np.zeros((len(p), 3), np.float32), np.full(len(p), .8, np.float32), np.zeros(len(p), np.float32)
    glow = V(.62, .085, .003)
    if CHAR:
        split = cracks(p, 1.)
        ash = step(.5, .68, cloud(q * 2.1 + 14) * .7 + tiny * .3) * (.35 + .65 * step(-.2, .7, n[:, 1]))
        c = V(.011, .0095, .0085) * (.4 + 1.2 * small)[:, None] * (.6 + .8 * tiny)[:, None]
        c = mix(c, V(.115, .105, .095) * (.4 + .8 * tiny)[:, None], ash * .75)
        raw_ = step(.60, .70, cloud(q * 1.9 + 52)) * (kind == 0)
        c = mix(c, V(.070, .012, .008) * (.4 + small)[:, None], raw_ * .7)
        bone = step(.62, .70, cloud(q * 3 + 21)) * (kind == 0) * step(1.66, 1.72, p[:, 1])
        c = mix(c, V(.20, .15, .10) * (.3 + small)[:, None], bone * .8)
        c = mix(c, glow * (.4 + .9 * small)[:, None], step(.45, .95, split) * (kind < 2) * step(.40, .56, cloud(q * 1.3 + 70)))
        rough = .93 - raw_ * .5 - .2 * tiny
        hole = step(.001, -.004, gone(p)) * (kind == 0)
        c = mix(c, V(.006, .004, .004), hole)
        return np.clip(c, 0, 1), np.clip(rough, .08, 1), tiny * .003 - split * .004

    i = kind == 0
    if i.any():
        P_, Q_ = p[i], q[i]
        sm, ti, b = small[i], tiny[i], burnt(P_)
        src, _, _ = look('skin').color(P_)
        lum = src.mean(1)
        # Dead, unshaved and never washed.
        c_ = mix(V(.215, .165, .120) + 0 * P_, V(.130, .118, .085), step(.42, .62, cloud(Q_ * .9 + 3)))
        c_ = c_ * (.25 + 1.45 * lum)[:, None] * (.35 + 1.0 * sm)[:, None]
        c_ = mix(c_, V(.035, .026, .018) * (.5 + ti)[:, None], step(.50, .66, cloud(Q_ * 1.9 + 71)) * .65)  # grease
        c_ = mix(c_, V(.115, .045, .055), step(.5, .66, cloud(Q_ * 1.4 + 40)) * .5)
        old = melted(P_)
        scar = mix(V(.26, .085, .060) + 0 * P_, V(.30, .19, .13), step(.0, .5, old))
        scar = mix(scar, V(.095, .020, .016), step(.05, -.45, old))
        scar = mix(scar, V(.022, .014, .011) * (.5 + ti)[:, None], step(.50, .62, cloud(Q_ * 2.2 + 9)) * .85)
        c_ = mix(c_, scar * (.6 + .7 * sm)[:, None], b)
        c_ = mix(c_, glow * (.35 + .8 * sm)[:, None], step(.5, .95, cracks(P_, .8)) * step(.7, .95, b) * step(.42, .56, cloud(Q_ * 1.3 + 70)))
        r_ = .52 + (ti - .5) * .2 - b * .18
        g_, m_ = gone(P_), maw(P_)
        c_ = mix(c_, V(.10, .014, .012) * (.4 + sm)[:, None], step(.006, .0, g_) * .9)
        c_ = mix(c_, V(.030, .006, .006) + 0 * P_, step(.001, -.004, g_))
        c_ = mix(c_, V(.05, .016, .016) * (.5 + sm)[:, None], step(.020, -.002, sockets(P_)) * .8)
        for e, (at, size) in enumerate(EYES):
            ball, way = step(.0012, .0002, np.linalg.norm(P_ - at, axis=1) - size), np.arccos(np.clip(((P_ - at) @ V(0, -.10, .995)) / size, -1, 1))
            white = mix(V(.50, .42, .27) + 0 * P_, V(.30, .02, .012), step(.6, 1.2, way) * .8)
            if e == 0:
                white = mix(white, V(.62, .30, .03), step(.62, .52, way)); white = mix(white, V(.006, .005, .005), step(.26, .20, way))
            else:
                white = mix(white, V(.52, .53, .47), step(.75, .5, way))  # the blind one
            c_, r_ = mix(c_, white, ball), r_ * (1 - ball) + .10 * ball
        c[i], rough[i], bump[i] = c_, r_, (ti - .5) * .0010 + lum * .004

    i = kind == 1
    if i.any():
        P_, Q_ = p[i], q[i]
        sm, ti = small[i], tiny[i]
        src, _, _ = look('suit').color(P_)
        lum, blue = src.mean(1), step(.03, .12, src[:, 2] - src[:, 0])
        metal = step(.06, .03, src.max(1)) * step(1.2, 1.25, P_[:, 1])
        thread = noise(Q_ * V(75, 75, 75))
        denim = V(.046, .060, .082) * np.clip(lum / .22, .35, 1.7)[:, None] * (.72 + .55 * thread)[:, None]
        denim = mix(denim, V(.13, .135, .13) * (.6 + .6 * sm)[:, None], step(.55, .7, cloud(Q_ * 3 + 30)) * .35)   # worn pale
        shirt = V(.27, .235, .17) * (.35 + .8 * sm)[:, None] * (.85 + .3 * thread)[:, None]
        shirt = mix(shirt, V(.105, .070, .030) * (.5 + sm)[:, None], step(.42, .62, cloud(Q_ * 1.6 + 12)) * .8)
        c_ = mix(shirt, denim, blue)
        c_ = mix(c_, V(.16, .14, .11) * (.4 + ti)[:, None], metal)
        # His name on the bib, and whom he works for on his back.
        u, v = P_[:, 0] - TAG[0], P_[:, 1] - TAG[1]
        oval = np.hypot(u / .034, v / .0165)
        front = (P_[:, 2] > .03) & (oval < 1)
        plate = np.where((oval > .88)[:, None], V(.36, .035, .022), V(.52, .47, .36)) * (.55 + .6 * sm)[:, None]
        at = np.nonzero(front)[0]
        if len(at):
            on = DALE(u[at], v[at]); plate[at[on]] = V(.36, .030, .020)
        c_ = np.where(front[:, None], plate, c_)
        back = (P_[:, 2] < -.02) & (np.abs(P_[:, 0]) < .16) & (P_[:, 1] > 1.17) & (P_[:, 1] < 1.32)
        at = np.nonzero(back)[0]
        if len(at):
            on = FIRM(-P_[at, 0], P_[at, 1] - 1.285) | FUEL(-P_[at, 0], P_[at, 1] - 1.235)
            c_[at[on]] = mix(c_[at[on]], V(.50, .13, .022) * (.5 + .7 * sm[at[on]])[:, None], .85 * step(.75, .55, thread[at[on]]))
        oil = np.clip(step(.44, .60, cloud(Q_ * 1.25 + 21) * .65 + sm * .35) + step(.95, .55, P_[:, 1]) * .5 * sm + step(.12, .04, np.linalg.norm((P_ - V(0, 1.13, .10)) * V(.8, .6, .5), axis=1)) * .6 * sm, 0, 1)
        c_ = mix(c_, V(.016, .013, .010) * (.6 + .7 * ti)[:, None], oil * .82)
        rim = step(.012, .001, holes(P_))
        c_ = mix(c_, V(.012, .009, .007) + 0 * P_, rim * .95)
        c_ = mix(c_, glow * .5 + 0 * P_, step(.0025, .0005, holes(P_)) * step(.5, .6, ti) * .8)
        # Fuel ran down his front.
        wet = step(.50, .60, cloud(P_ * V(16, 3.2, 16) + 50)) * step(-.02, .06, P_[:, 2])
        c_ = c_ * (1 - .45 * wet)[:, None]
        c[i], rough[i], bump[i] = c_, np.clip(.90 - oil * .42 - wet * .5, .12, 1), thread * .0010 + noise(Q_ * V(7, 11, 7)) * .003 + metal * .001
    i = kind == 2
    if i.any():
        c[i] = V(.045, .032, .022) * (.4 + small[i])[:, None]; c[i] = mix(c[i], V(.012, .010, .009), step(.5, .6, cloud(q[i] * 3)) * .8)
        rough[i], bump[i] = .55, (tiny[i] - .5) * .003
    i = kind == 3
    if i.any():
        end = step(.052, .055, p[i][:, 1] - HIP[1])
        label = step(.018, .016, np.abs(p[i][:, 1] - HIP[1] - .026))
        c[i] = mix(V(.40, .030, .022) * (.55 + .7 * small[i])[:, None], V(.46, .40, .30) * (.5 + .7 * small[i])[:, None], np.maximum(end, label * .8))
        rough[i] = .6
    i = kind == 4
    if i.any():
        c[i], rough[i] = V(.030, .019, .011) * (.5 + small[i])[:, None], .5
    i = kind == 5
    if i.any():
        thread = noise(q[i] * 80)
        c[i] = mix(V(.30, .028, .022) * (.6 + .6 * thread)[:, None], V(.015, .012, .010), step(.45, .62, small[i] * .5 + cloud(q[i] * 2.4) * .5) * .8)
        rough[i], bump[i] = .85, thread * .001
    i = kind == 6
    if i.any():
        P_, q_ = p[i], p[i] - AT['head'] - V(0, .078, .002)
        thread, x, y, z = noise(q[i] * 80), q_[:, 0], q_[:, 1], q_[:, 2]
        front = (z > .055) & (np.abs(x) < .055) & (y > .012)
        c_ = np.where(front[:, None], V(.42, .37, .27), V(.29, .026, .020)) * (.55 + .5 * thread)[:, None] * (.6 + .6 * small[i])[:, None]
        oval = np.hypot((x - .012) / .026, (y - .046) / .017)
        c_ = np.where(((oval < 1) & front)[:, None], np.where((oval > .8)[:, None], V(.05, .05, .06), V(.45, .11, .015)), c_)
        c_ = mix(c_, V(.020, .015, .011) * (.6 + .7 * tiny[i])[:, None], step(.42, .62, small[i] * .5 + cloud(q[i] * 2.2 + 3) * .5) * .75)
        edge = step(.022, .003, x + .012 - (cloud(P_ * 55) - .5) * .05 + .035 * step(.02, .08, z))
        c_ = mix(c_, V(.011, .008, .007) + 0 * P_, edge * .95)
        c_ = mix(c_, glow * .6 + 0 * P_, step(.004, .001, x + .012 - (cloud(P_ * 55) - .5) * .05 + .035 * step(.02, .08, z)) * step(.45, .6, tiny[i]))
        c[i], rough[i], bump[i] = c_, .88, thread * .001
    f = p - MOUTH
    red = step(.10, .02, np.linalg.norm(f * V(1.2, .5, 1) * np.where(f[:, 1:2] > 0, 2.6, 1.), axis=1) + (small - .5) * .07) * step(-.03, .01, f[:, 2] + .05)
    for s in 'LR':
        red = np.maximum(red, step(.13, .03, np.linalg.norm(p - AT['claw' + s], axis=1) + (small - .5) * .10) * .7)
    red = np.maximum(red, step(.70, .77, cloud(q * 1.7 + 90)) * .6)
    c, rough = B.bloody(c, rough, q, red * np.where(kind == 0, step(-.002, .003, eyeballs(p)), 1.))
    return np.clip(c, 0, 1), np.clip(rough, .08, 1), bump


def slope(f, p, e=.0012):
    g = np.stack([f(p + V(*o)) - f(p - V(*o)) for o in ((e, 0, 0), (0, e, 0), (0, 0, e))], 1)
    g = g / np.maximum(1e-9, np.linalg.norm(g, axis=1, keepdims=True))
    if f is body and e < .0013 and not CHAR:
        i = np.nonzero((np.abs(dressed(p)[0]) < .004) & (np.abs(f(p)) < .004))[0]
        if len(i):
            g[i] += look('suit').color(p[i])[1] * .8
        g = g / np.maximum(1e-9, np.linalg.norm(g, axis=1, keepdims=True))
    return g


# ---------------------------------------------------------------- teeth, hair, beard
def body_parts():
    out = []
    for i in range(13):
        a = (i - 6) * .205 - (.35 if not CHAR else 0)
        x, z = .0275 * math.sin(a), MOUTH[2] - .010 - .030 * (1 - math.cos(a))
        for bone, way in (('head', 1), ('jaw', -1)):
            if rng.random() > .16:
                long, r = .0125 * rng.uniform(.75, 1.15), rng.uniform(.0026, .0034)
                y = MOUTH[1] + way * .0110
                g = B.horn([(x, y, z), (x, y - way * long * .6, z + .001), (x + rng.uniform(-.001, .001), y - way * long, z + .0005)], [r, r, r * .55], 5, 0)
                out.append((bone, g, B.tones(g, *(((.34, .24, .11), (.50, .38, .20)) if not CHAR else ((.13, .10, .07), (.30, .25, .18))), 5)))
    return out


def tufts(co, nor, tri):
    if CHAR:
        return []
    P_ = co[tri]; mid = P_.mean(1)
    area = np.linalg.norm(np.cross(P_[:, 1] - P_[:, 0], P_[:, 2] - P_[:, 0]), axis=1)
    f, h = mid - MOUTH, mid - AT['head']
    chin = step(.012, -.004, f[:, 1]) * step(-.075, -.055, f[:, 1]) * step(-.085, -.05, f[:, 2]) * 2.6 + step(.032, .024, np.abs(f[:, 0])) * step(.005, .009, f[:, 1]) * step(.022, .017, f[:, 1]) * step(-.05, -.02, f[:, 2]) * 2
    hair = step(.03, -.01, h[:, 2]) * step(.12, .10, h[:, 1]) * step(.0, .04, h[:, 1])
    want = (chin + hair) * (np.abs(skinned(mid, False)) < .012) * step(.55, .2, burnt(mid)) * (gone(mid) > .003) * (sockets(mid) > .004)
    out = []
    for t in rng.choice(len(tri), 330, p=area * want / (area * want).sum()):
        w = rng.dirichlet((1, 1, 1))
        a, n = (P_[t] * w[:, None]).sum(0), (nor[tri[t]] * w[:, None]).sum(0)
        n /= np.linalg.norm(n)
        beard = chin[t] > hair[t]
        flow = (V(0, -1, .28) if beard else V(.15, -1, -.3)) + V(*rng.normal(0, .22, 3))
        flow -= n * (flow @ n) * .7; flow /= max(1e-6, np.linalg.norm(flow))
        side = np.cross(flow, n); side /= max(1e-6, np.linalg.norm(side))
        d = flow * .93 + n * rng.uniform(.10, .35)
        long, wide = rng.uniform(.030, .066) if beard else rng.uniform(.045, .085), .013 if beard else .020
        j, s = rng.integers(D.TUFTS), side if rng.random() < .55 else side * .4 + n * .9
        root, end = a - n * .002, a + d * long
        pts = [root - s * wide / 2, root + s * wide / 2, end + s * wide * .4, end - s * wide * .4]
        u0, u1, v0, v1 = (j * 96 + 2) / D.SIZE, (j * 96 + 94) / D.SIZE, 1 - .5 / D.SIZE, (int(D.SIZE * D.BODY) + 7) / D.SIZE
        out.append((a, n, pts, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]))
    return out


plainly = lambda v: tuple(float(x) for x in v)
BONES = {n: (PARENT[n], plainly(AT[n]), plainly(TIP[n]), .05) for n in NAMES}
BONES['jaw'] = ('head', plainly(AT['head'] + V(0, .006, .012)), plainly(MOUTH + V(0, -.045, 0)), .03)


def weights(co, bones):
    co = np.asarray(co, np.float32)
    names = list(bones)
    w = np.zeros((len(co), len(names)), np.float32)
    o = .012
    for d in ((0, 0, 0), (o, 0, 0), (-o, 0, 0), (0, o, 0), (0, -o, 0), (0, 0, o), (0, 0, -o)):
        w[:, :len(NAMES)] += look('skin').weights(co + V(*d))
    f = co - MOUTH
    chin = step(-.062, -.045, f[:, 2]) * step(.0, -.003, f[:, 1] + np.abs(f[:, 0]) * .10) * step(-.075, -.05, f[:, 1]) * step(.075, .058, np.abs(f[:, 0]))
    w *= (1 - chin)[:, None]
    w[:, names.index('jaw')] = chin * 7
    if not CHAR:
        a, b = flares(co)
        loose = (np.minimum(np.minimum(a, b), rag(co)) < .004) & (FC(co) > .001)
        w[loose] = 0; w[loose, names.index('hips')] = 1
        hat = cap(co) < .003
        w[hat] = 0; w[hat, names.index('head')] = 1
    keep = np.sort(w, 1)[:, -4][:, None]
    w = np.where(w >= np.maximum(keep, .02 * w.sum(1, keepdims=True)), w, 0)
    return w / w.sum(1, keepdims=True)


if __name__ == '__main__':
    print('PUMP', PART, 'mouth', MOUTH, 'head', AT['head'])
    D.main('pumper_' + PART, BONES=BONES, body=body, paint=paint, hard_parts=body_parts, tufts=tufts, hold=lambda *_: None, weights=weights, slope=slope, COATS={'coat1': None},
           BOX=(.0034, LO + .02, HI - .02), TRIS=15000 if not CHAR else 12000, SIZE=1024,
           delicate=lambda co: (np.linalg.norm(co - AT['head'], axis=1) < .2) | (np.minimum(np.linalg.norm(co - AT['gripL'], axis=1), np.linalg.norm(co - AT['gripR'], axis=1)) < .1))
