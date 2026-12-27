"""Sculpts the Ringmaster: far too tall, in a rotten red tailcoat, with a smile that was cut to his cheekbones and sewn up again. A second, smaller face grows on top of his skull, under the hat.

    blender --background --python art/ringmaster_base.py               (once: dresses him, needs MPFB, see people.py)
    PART=body|hat blender --background --python art/ringmaster.py

The small face looks up out of his crown with its chin to his forehead, so it faces whoever he bows to. `hat` is by itself, its brim edged with saw teeth, the middle of the brim at the origin.
The steps after that are those of dog.py. Writes src/assets/models/ringmaster_<part>/.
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
HAT = PART == 'hat'
K = 1.6
B.S = 1.
rng = np.random.default_rng(77)
BASE = dict(np.load(os.path.join(D.HERE, 'library', 'ringmaster-base.npz')))


def thin(v):
    """Narrow, with legs that go on for too long."""
    v = v.astype(np.float32).copy(); k = .90 + .10 * step(1.50, 1.585, v[:, 1])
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
LO, HI = everything.min(0) - .07, everything.max(0) + .07
VOX = .003
LOOKS = {}


def look(tag):
    if tag not in LOOKS:
        LOOKS[tag] = Look(BASE, tag)
    return LOOKS[tag]


FS = field(BASE['skin.co'], BASE['skin.tri'], LO, HI, VOX, 18)
FC, FB = (field(BASE[t + '.thick.co'], BASE[t + '.thick.tri'], LO, HI, VOX, 14) for t in ('suit', 'boots'))


def filled(step_=.006):
    """Below zero in the air between him and his suit, see anchor.py."""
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
        if (more == out).all(): break
        out = more
    held = grow(~out & ~solid) & ~out
    held[:, int((1.535 - LO[1]) / step_):] = False
    return Grid(np.where(held, -.006, .006).astype(np.float32), LO, step_)


AIR = filled() if not HAT else None
MOUTH = V(0, 1.6490, .146)
EYES = [(V(x, 1.7165, .1225), .0125) for x in (.0312, -.0312)]
HINGE = V(.058, 1.672, .052)
SMILE = V(.060, 1.706, .098)  # where the cut ends, high on the cheekbone


# ---------------------------------------------------------------- his face
def grin(p):
    """Height above the line of his smile: along the lips, then in a bow up over both cheeks."""
    m = np.abs(p[:, 0]); t = np.clip((m - .020) / (SMILE[0] - .020), 0, 1.25)
    return p[:, 1] - MOUTH[1] - (SMILE[1] - MOUTH[1]) * t ** 1.55


def split(p):
    """Below zero in his open mouth and in the cuts that make it longer."""
    m = np.abs(p[:, 0]); g = grin(p)
    wide = .0024 * step(SMILE[0] + .002, SMILE[0] - .02, m) + .0002
    a = np.maximum.reduce([np.abs(g) - wide, m - SMILE[0], .075 - p[:, 2]])
    hole = (np.linalg.norm((p - V(0, 1.6475, .100)) / V(.034, .014, .040), axis=1) - 1) * .014
    return np.minimum(a, hole)


def sockets(p, eyes=EYES, k=1.):
    d = np.full(len(p), 9, np.float32)
    for at, r in eyes:
        d = np.minimum(d, (np.linalg.norm((p - at - V(0, .0004, .012)) / V(.0150, .0078, .016), axis=1) - 1) * .0078)
    return d


def eyes(p):
    return np.minimum(*(np.linalg.norm(p - at, axis=1) - r for at, r in EYES))


def bones(p):
    """An old, hungry head: hollow cheeks and temples, a hooked nose, a long chin."""
    d = FS(p); m = p.copy(); m[:, 0] = np.abs(p[:, 0])
    for at, r, deep in ((V(.053, 1.662, .098), .027, .0085), (V(.066, 1.757, .085), .026, .0055), (V(.031, 1.700, .128), .014, .0034), (V(.0, 1.632, .150), .012, .002)):
        d = d + deep * step(1, .2, np.linalg.norm((m - at) / r, axis=1))
    for at, r, high in ((V(.052, 1.695, .110), .018, .0062), (V(.030, 1.738, .140), .017, .0048), (V(.0, 1.604, .150), .018, .0100), (V(.0, 1.700, .163), .010, .0052), (V(0, 1.676, .172), .009, .0040)):
        d = d - high * step(1, .1, np.linalg.norm((m - at) / r, axis=1))
    fold = np.abs((m[:, 0] - .021) - (1.678 - p[:, 1]) * .42) + .3 * np.abs(p[:, 1] - 1.667) * step(.012, .02, np.abs(p[:, 1] - 1.667))
    d = d + .0030 * step(.004, .0, fold) * step(.10, .12, p[:, 2])
    # Lines across a forehead that was raised at every joke.
    d = d + .0010 * step(.0, .5, np.sin((p[:, 1] - 1.0 + .10 * m[:, 0] ** 2 * 10) * 720)) * step(1.748, 1.756, p[:, 1]) * step(1.795, 1.785, p[:, 1]) * step(.06, .09, p[:, 2])
    return d


# ---------------------------------------------------------------- the small face
AXIS = V(0, .930, .368)                          # it looks up, and a little ahead
UP = V(0, .368, -.930)                           # its forehead points at his nape
SIZE2 = .56
HERE2 = V(0, 1.7905, .0545)                        # where the middle of its head lies
HEART = V(0, 1.690, .070)                        # the same place in the big one it is made from


def local(p):
    q = p - HERE2
    return np.stack([q[:, 0], q @ UP, q @ AXIS], 1) / SIZE2 + HEART


def small(p):
    """The same bones, shrunk and wizened. Below zero inside."""
    q = local(p); m = q.copy(); m[:, 0] = np.abs(q[:, 0])
    d = FS(q)
    for at, r, deep in ((V(.050, 1.660, .100), .030, .0110), (V(.066, 1.750, .085), .030, .0070), (V(.031, 1.7165, .132), .020, .0050)): d = d + deep * step(1, .2, np.linalg.norm((m - at) / r, axis=1))
    for at, r, high in ((V(.050, 1.694, .112), .020, .0080), (V(.031, 1.742, .138), .020, .0060), (V(.0, 1.612, .145), .018, .0050)): d = d - high * step(1, .1, np.linalg.norm((m - at) / r, axis=1))
    # Skin that has never been dry: folded like a thumb in the bath.
    fold = np.sin((q[:, 1] + .25 * m[:, 0] * np.sign(q[:, 1] - 1.7)) * 420 + 9 * cloud(q * 26)); d = d - .00055 * fold * step(.35, .65, cloud(q * 17 + 3)) * step(.05, .02, np.abs(d)) * step(.05, .035, np.abs(q[:, 1] - 1.655) * 0 + .036)
    gap = np.maximum.reduce([np.abs(q[:, 1] - MOUTH[1] - .10 * m[:, 0] ** 1.5) - .0026, m[:, 0] - .030, .09 - q[:, 2]])
    hole = (np.linalg.norm((q - V(0, 1.6475, .108)) / V(.026, .0105, .034), axis=1) - 1) * .0105
    d = cut(d, np.minimum(gap, hole), .0016)
    wide = np.full(len(q), 9, np.float32)
    for at, r in EYES: wide = np.minimum(wide, (np.linalg.norm((q - at - V(0, .0004, .010)) / V(.0168, .0098, .018), axis=1) - 1) * .0098)
    d = cut(d, wide, .0024)
    return d * SIZE2


def rim(p):
    """How near the seam between his scalp and the small face is."""
    q = local(p); return np.hypot(q[:, 0] / .083, (q[:, 1] - 1.690) / .125) - 1


def skinned(p, fine=True):
    d = bones(p); m = p.copy(); m[:, 0] = np.abs(p[:, 0])
    hand = np.minimum(np.linalg.norm(m - AT['gripL'], axis=1), np.linalg.norm(m - AT['handL'], axis=1))
    d = d + .0022 * step(.12, .06, hand) * 0 - .0016 * step(.12, .10, hand) + .012 * step(.0015, -.0025, FC(p)) * step(1.56, 1.53, p[:, 1])
    top = p[:, 1] > 1.74
    if top.any():
        e = np.full(len(p), 9., np.float32); q = local(p[top]); e[top] = small(p[top])
        # His crown is split open round it like a rind.
        pit = np.full(len(p), 9., np.float32); pit[top] = np.maximum((np.linalg.norm((q - HEART - V(0, 0, .045)) / V(.079, .116, .080), axis=1) - 1) * .079, -.010 - (q[:, 2] - HEART[2])) * SIZE2
        d = np.where(top, join(cut(d, pit, .004), e, .0035), d)
    if not fine: return d
    near = step(.03, .02, np.abs(d)); q = p * K
    d = d - (cloud(q * 9) - .5) * .0010 * near
    # Swollen where it grows out of him.
    d = d - .0040 * step(.22, .0, np.abs(rim(p) - .02)) * step(1.765, 1.785, p[:, 1]) * near * (.4 + 1.2 * cloud(q * 7))
    d = cut(d, split(p), .0012)
    return np.minimum(cut(d, sockets(p), .0024), eyes(p))


# ---------------------------------------------------------------- the coat
def opening(y):
    """Half the width of his waistcoat at that height."""
    return .012 + .066 * np.clip((y - 1.10) / .38, 0, 1) ** .8 + .05 * np.clip((1.10 - y) / .10, 0, 1)


def coatline(p):
    """Below zero where the coat is, over 0 on trousers, waistcoat and shirt."""
    x, y = np.abs(p[:, 0]), p[:, 1]
    front = np.where(p[:, 2] > -.02, opening(y) - x, -9.)
    hem = np.where(p[:, 2] > .0, 1.045 - y + .10 * step(.0, .09, .10 - x), .985 - y)
    arm = np.abs(p[:, 0]) > .235
    return np.where(arm, -9., np.maximum(front, hem))


BOOT = .505


def suited(p, fine=True):
    d = np.minimum(FC(p) - .0012, AIR(p))
    if not fine: return d
    q = p * K; near = step(.02, .012, np.abs(d)); c = coatline(p); 
    d = d - .0048 * step(.002, -.002, c)
    # Riding boots over the trousers, wide at the top.
    boot = step(BOOT + .012 * np.sin(np.arctan2(p[:, 2], np.abs(p[:, 0]) - .09)) + .009, BOOT, p[:, 1]); d = d - boot * (.0030 + .010 * np.exp(-((p[:, 1] - BOOT) / .035) ** 2)) + .010 * boot * step(.40, .20, p[:, 1]) * step(.0, -.02, d) * 0
    for i in range(6):  # frogging: cords across his chest
        y = 1.455 - i * .056; d = d - .0030 * step(.0048, .0020, np.abs(p[:, 1] - y - .010 * np.sin(np.abs(p[:, 0]) * 26))) * step(-.004, -.010, c) * step(.135 - i * .006, .130 - i * .006, np.abs(p[:, 0])) * step(.02, .04, p[:, 2])
    for s in (1, -1):
        e = p - AT['foreL'] * V(s, 1, 1); d = d - np.sin(e @ V(s * .62, -.78, 0) * 150) * np.exp(-(np.linalg.norm(e, axis=1) / .055) ** 2) * .0013
        k = p - AT['calfL'] * V(s, 1, 1); d = d - np.sin(k[:, 1] * 105 + p[:, 0] * 60 + 2 * cloud(q * 3)) * np.exp(-((p[:, 1] - .30) / .12) ** 2) * .0014 * boot
        # Breeches, wide at the thigh.
        t = np.exp(-(((p[:, 1] - .78) / .13) ** 2)) * step(.06, .18, p[:, 0] * s) * step(1.02, .92, p[:, 1]); d = d - .020 * t
    return d - (cloud(q * V(3, 1.6, 3) + 9) - .5) * .0030 * near


def back_of(p):
    x, y = np.abs(p[:, 0]), p[:, 1]; t = np.clip((1.06 - y) / .62, 0, 1); return -.118 - .055 * t ** 1.3 + x * x * 2.6 + .010 * np.sin(x * 62 + t * 2.4) * t + .006 * np.sin(x * 31 + 1) * t


def tails(p):
    """The two tails of his coat, to the middle of his calves, eaten away at the ends."""
    x, y = np.abs(p[:, 0]), p[:, 1]; t = np.clip((1.06 - y) / .62, 0, 1)
    back = back_of(p); outer = .150 - .055 * t; rag = 1.06 - .62 + .05 * np.abs(np.sin(x * 58 + (p[:, 0] > 0) * 1.7)) + .10 * cloud(np.stack([p[:, 0] * 26, y * 5, 0 * y], 1)) * 1.0
    d = np.maximum.reduce([np.abs(p[:, 2] - back) * .85 - .0040, x - outer, .004 + .010 * t - x, rag - y, y - 1.075])
    holes = cloud(np.stack([p[:, 0] * 17, y * 15, 0 * y + 3], 1)) - .66
    return np.maximum(d, (holes * .12) * step(.35, .55, t) - .02 * step(.55, .35, t))


def collar(p):
    q = p - V(0, 0, .012); r = np.hypot(q[:, 0] / .92, q[:, 2]); a = np.arctan2(q[:, 0], q[:, 2]); t = np.clip((p[:, 1] - 1.485) / .105, 0, 1)
    d = np.abs(r - .070 - .020 * t ** 1.6) - .0042
    return np.maximum.reduce([d, 1.475 - p[:, 1], p[:, 1] - 1.592 + .012 * np.sin(a * 9) * 0 + .030 * step(1.1, .55, np.abs(a)), (.42 + .25 * t - np.abs(a)) * .07])


def epaulettes(p):
    d = np.full(len(p), 9., np.float32)
    for s in (1, -1):
        c = AT['armL'] * V(s, 1, 1) + V(s * .004, .046, 0); q = p - c
        q = np.stack([q[:, 0] * s * .95 - q[:, 1] * -.31, q[:, 1] * .95 + q[:, 0] * s * .31, q[:, 2]], 1)
        disc = (np.linalg.norm(q / V(.070, .013, .062), axis=1) - 1) * .013
        a = np.arctan2(q[:, 2] / .062, q[:, 0] / .070); r = np.hypot(q[:, 0] / .070, q[:, 2] / .062)
        fringe = np.maximum.reduce([np.abs(r - 1.02 + .10 * q[:, 1] / .05 * -1) * .064 - .0055 - .0022 * np.sin(a * 46), q[:, 1] - .002, -.058 - .010 * np.sin(a * 7) - q[:, 1], (-.35 - q[:, 0] / .070) * .07])
        d = np.minimum(d, np.minimum(disc, fringe))
    return d


def dressed(p, fine=True):
    return [suited(p, fine), FB(p), tails(p), collar(p), epaulettes(p)]


# ---------------------------------------------------------------- the hat
TALL, WIDE = .235, .176


def hat(p):
    r, a, y = np.hypot(p[:, 0], p[:, 2] / 1.08), np.arctan2(p[:, 0], p[:, 2]), p[:, 1]
    k = np.clip(y / TALL, 0, 1); side = .099 + .016 * (2 * k - 1) ** 2 + .008 * k + .004 * np.sin(a * 3 + 1) * np.sin(y * 30)
    lid = TALL - .012 * step(.0, .09, r) * 0 + .006 * np.sin(p[:, 0] * 40 + 1) + .010 * p[:, 2] / .1
    tube = np.maximum.reduce([np.abs(r - side) - .0045, -y - .004, y - lid]); top = np.maximum(np.abs(y - lid + .006) - .0045, r - side)
    curl = .024 * np.clip(np.abs(np.sin(a)), 0, 1) ** 2 * np.clip((r - .10) / .076, 0, 1) ** 2
    brim = np.maximum.reduce([np.abs(y - curl) - .0040, r - WIDE + .004, .096 - r])
    band = np.maximum.reduce([np.abs(r - side - .003) - .0055, .004 - y, y - .040])
    q = p * K; hole = np.linalg.norm(p - V(.075, .165, .085), axis=1) - .020 - .012 * cloud(q * 22)
    d = np.minimum.reduce([np.maximum(np.minimum(tube, top), -hole), brim, band])
    return d - (cloud(q * 9) - .5) * .0022


def teeth():
    """The brim is the blade of a saw: a ring of steel with one tooth after the other, all leaning one way."""
    out = []; n = 34
    for i in range(n):
        a = i / n * 2 * math.pi; at = lambda b, r: (math.sin(b) * r, .024 * math.sin(b) ** 2 + .0005, math.cos(b) * r * 1.08); long = .024 * rng.uniform(.85, 1.1)
        g = B.horn([at(a, WIDE - .010), at(a + .05, WIDE + long * .5), at(a + .125, WIDE + long)], [.0115, .0080, .0008], 4, 0)
        for v in g[0]: pass
        out.append(('head', g, B.tones(g, (.16, .13, .115), (.62, .62, .60), 4)))
    return out


def full(p, fine):
    return np.minimum.reduce([skinned(p, fine), *dressed(p, fine)])


def body(p, fine=True):
    if HAT: return hat(p)
    # Air and the inside of him are most of the space, and there the distance need not be exact.
    d = np.minimum.reduce([FS(p), FC(p), FB(p), (own := np.linalg.norm(p - HERE2, axis=1)) - .085]).astype(np.float32); low = (p[:, 1] < 1.12) & (p[:, 1] > .35) & (np.abs(p[:, 0]) < .2); near = (np.abs(d) < .032) | ((p[:, 1] > 1.44) & (p[:, 1] < 1.64) & (d < .11) & (d > -.02))
    near |= own < .13; near |= low & (np.abs(p[:, 2] + .118 + .055 * np.clip((1.06 - p[:, 1]) / .62, 0, 1) ** 1.3) < .13) & (p[:, 2] < -.05)
    if near.all(): return full(p, fine)
    if near.any(): d[near] = full(p[near], fine)
    return d


# ---------------------------------------------------------------- colour
RED, GOLD = V(.235, .0085, .0075), V(.40, .235, .055)


def paint(p, n, coat, detail=True):
    q = p * K; sm, ti = cloud(q * 4), cloud(q * 14 + 2); z0 = np.zeros((len(p), 3), np.float32)
    if not detail: return np.tile(V(.3, .3, .3), (len(p), 1)), sm, sm
    thread = noise(q * V(95, 95, 95)); grime = step(.46, .68, cloud(q * 2.2 + 5)); gore = step(.56, .66, cloud(q * V(5, 3, 5) + 40))
    if HAT:
        r, a, y = np.hypot(p[:, 0], p[:, 2] / 1.08), np.arctan2(p[:, 0], p[:, 2]), p[:, 1]
        nap = noise(np.stack([a * 60, y * 26, r * 60], 1)); c = V(.016, .014, .015) * (.5 + 1.1 * nap)[:, None]; rough = .42 + .25 * nap
        band = step(.0, .002, np.maximum.reduce([r - .1, .004 - y, y - .040]) * -1 + .02) * step(.041, .039, y) * step(.003, .006, y) * step(.090, .096, r) * step(.128, .124, r)
        c = mix(c, RED * (.6 + .7 * thread)[:, None], band); c = mix(c, GOLD * (.6 + .6 * thread)[:, None], step(.003, .0015, np.minimum(np.abs(y - .006), np.abs(y - .038))) * step(.128, .124, r) * step(.09, .096, r))
        steel = step(WIDE - .030, WIDE - .026, r); c = mix(c, V(.33, .32, .31) * (.45 + .8 * sm)[:, None], steel); rough = rough * (1 - steel) + .28 * steel; c = mix(c, V(.17, .062, .022) * (.5 + ti)[:, None], steel * step(.5, .62, sm) * .8)
        c = mix(c, V(.10, .075, .05) + z0, grime * .35 * (1 - steel)); c = mix(c, V(.10, .006, .005) + z0, step(.58, .66, cloud(q * 5 + 40) + .05 * steel) * .75); return np.clip(c, 0, 1), np.clip(rough, .1, 1), nap * .0008
    kind = np.argmin(np.stack([skinned(p), *dressed(p)], 1), 1); c, rough, bump = z0.copy(), np.full(len(p), .8, np.float32), np.zeros(len(p), np.float32)
    i = kind == 0
    if i.any():
        P_, Q_, s_, t_ = p[i], q[i], sm[i], ti[i]; o_ = np.zeros((len(P_), 3), np.float32); m, x, y, z = np.abs(P_[:, 0]), P_[:, 0], P_[:, 1], P_[:, 2]; r2 = rim(P_)
        src, _, _ = look('skin').color(P_); lum = np.clip(src.mean(1) / .36, .3, 1.35); inside = (y > 1.74) & (r2 < .02)
        dead = mix(V(.265, .255, .20) + o_, V(.155, .125, .15), step(.42, .66, cloud(Q_ * 1.6 + 3))); vein = step(.030, .004, np.abs(cloud(Q_ * V(5, 3, 5) + 60) - .5)) * step(.4, .6, cloud(Q_ * 1.4 + 8)); dead = mix(dead, V(.075, .055, .10) + o_, vein * .55)
        # Grease paint: white over all of the face, and it has cracked like old porcelain.
        mask = step(1.590, 1.606, y + (s_ - .5) * .02 - m * .08) * step(.030, .055, z + (s_ - .5) * .025) * step(1.80, 1.785, y + (s_ - .5) * .02); crack = step(.024, .004, np.abs(cloud(Q_ * 9 + 31) - .5)) * step(.40, .56, cloud(Q_ * 2.3 + 11)); worn = step(.60, .72, cloud(Q_ * 6 + 77))
        c_ = mix(dead * (.6 + .6 * s_)[:, None], V(.60, .575, .52) * (.85 + .2 * s_)[:, None], mask * (1 - crack * .9) * (1 - worn * .85)) * (lum ** .7)[:, None]
        g = grin(P_); far = np.clip((m - .02) / .04, 0, 1.2); paint_ = step(.0165, .0125, np.abs(g + .001) + .0065 * far) * step(SMILE[0] + .006, SMILE[0] + .001, m) * step(.075, .085, z); c_ = mix(c_, V(.33, .012, .010) * (.6 + .7 * s_)[:, None], paint_ * (1 - worn * .5) * .95)
        run = step(.55, .75, noise(np.stack([x * 420, y * 14, z * 0], 1))) * step(0, -.02, g) * step(-.050, -.012, g) * step(.066, .05, m) * step(.09, .11, z); c_ = mix(c_, V(.17, .010, .008) + o_, run * .7)
        for ax, ay in ((.0312, 1.7165),):  # black diamonds through both eyes
            dia = np.abs(m - ax) / .0155 + np.abs(y - ay) / np.where(y > ay, .034, .042); c_ = mix(c_, V(.014, .011, .013) + o_, step(1.04, .94, dia + (t_ - .5) * .14) * step(.085, .1, z) * (1 - worn * .4))
        brow = np.abs(y - 1.7560 - .012 * np.sin(np.clip((m - .010) / .052, 0, 1) * 2.9)) - .0038 * step(.066, .02, m); hairs = noise(np.stack([x * 500 + y * 260, y * 120, z * 60], 1)); c_ = mix(c_, V(.02, .016, .015) * (.4 + hairs)[:, None], step(.0012, -.0008, brow) * step(.008, .012, m) * step(.066, .06, m) * step(.07, .08, z))
        so = sockets(P_); c_ = mix(c_, V(.12, .012, .012) + o_, step(.0040, .0002, so) * .85)
        sp = split(P_); c_ = mix(c_, V(.14, .010, .008) + o_, step(.0030, .0004, sp) * .9); deep = step(-.0010, -.0035, FS(P_)) * step(.0045, .001, np.abs(sp)); raw = mix(V(.28, .022, .016) + o_, V(.08, .006, .006), step(.40, .62, t_ * .5 + s_ * .5)); c_ = mix(c_, raw, deep)
        # The nails that hold him: scalp with a few long grey hairs, and raw round the small face.
        scalp = step(1.70, 1.74, y + (.05 - z) * .25) * (1 - mask) * (r2 > .02); c_ = mix(c_, V(.12, .105, .095) * (.4 + hairs)[:, None], scalp * step(.45, .65, noise(np.stack([m * 260, z * 26, y * 40], 1))) * .7)
        swell = step(.26, .04, np.abs(r2 - .05)) * (y > 1.755); c_ = mix(c_, mix(V(.27, .045, .042) + o_, V(.36, .22, .08), step(.55, .7, cloud(Q_ * 9))) * (.5 + s_)[:, None], swell * .8)
        r_ = np.where(mask > .5, .58, .50) + (t_ - .5) * .14; r_ = r_ * (1 - deep) + .18 * deep; r_ = r_ - .16 * swell
        if inside.any():  # pink, wet and never in the sun
            L = local(P_[inside]); s2, t2 = cloud(L * 22), cloud(L * 60); sc, _, _ = look('skin').color(L); l2 = np.clip(sc.mean(1) / .36, .35, 1.3); o2 = np.zeros((len(L), 3), np.float32); m2 = np.abs(L[:, 0])
            k = mix(V(.40, .235, .19) + o2, V(.30, .11, .105), step(.40, .66, s2)); ve = step(.035, .004, np.abs(cloud(L * V(30, 20, 30) + 9) - .5)); k = mix(k, V(.13, .06, .13) + o2, ve * .65) * (l2 ** .9)[:, None]
            lip = step(.0085, .005, np.abs(L[:, 1] - MOUTH[1] - .10 * m2 ** 1.5)) * step(.032, .027, m2) * step(.115, .125, L[:, 2]); k = mix(k, V(.30, .040, .045) + o2, lip * .85)
            for at, r in EYES: k = mix(k, V(.22, .030, .035) + o2, step(1.55, 1.05, np.linalg.norm((np.stack([m2, L[:, 1], L[:, 2]], 1) - V(at[0] if at[0] > 0 else 9, at[1], at[2] + .010)) / V(.0168, .0098, .024), axis=1)) * .8)
            k = mix(k, V(.07, .006, .008) + o2, step(-.004, -.010, FS(L)) * .9); c_[inside] = k; r_[inside] = .26 + .22 * t2
        # Gloves that were white, and what has come through them at the fingers.
        near = np.minimum(*(np.linalg.norm(P_ - AT['grip' + s], axis=1) for s in 'LR')); hand = np.minimum(*(np.linalg.norm(P_ - AT['hand' + s], axis=1) for s in 'LR')); glove = step(1.45, 1.42, y); tip = np.minimum(*(np.linalg.norm(P_ - TIP['claw' + s], axis=1) for s in 'LR')); bare = step(.050, .030, tip + (s_ - .5) * .03) * glove
        cl = V(.56, .53, .46) * (.62 + .5 * noise(Q_ * 80))[:, None] * (.75 + .5 * s_)[:, None]; cl = mix(cl, V(.17, .012, .010) + o_, step(.42, .56, cloud(Q_ * 6 + 3) + .30 * step(.10, .02, tip))); c_ = mix(c_, cl, glove); c_ = mix(c_, V(.035, .022, .022) * (.5 + s_)[:, None], bare); r_ = r_ * (1 - glove) + glove * (.85 - .35 * bare)
        for at, r in EYES:
            way = np.arccos(np.clip(((P_ - at) @ V(0, -.02, 1.)) / r, -1, 1)); ball = step(.0012, .0002, np.linalg.norm(P_ - at, axis=1) - r); w_ = mix(V(.66, .60, .42) + o_, V(.40, .04, .03), step(.6, 1.1, way) * .8 + step(.02, .004, np.abs(cloud(Q_ * 26) - .5)) * .5); w_ = mix(w_, V(.72, .44, .04), step(.46, .42, way)); w_ = mix(w_, V(.20, .05, .01), step(.05, .0, np.abs(way - .45))); w_ = mix(w_, V(.008, .006, .006), step(.17, .14, way)); c_, r_ = mix(c_, w_, ball), r_ * (1 - ball) + .06 * ball
        c[i], rough[i], bump[i] = c_, r_, (t_ - .5) * .0006 + lum * .0016 * ~inside - crack * mask * .0012 + glove * noise(Q_ * 80) * .0006
    velvet = lambda j: RED * (.50 + .55 * sm[j] + .45 * noise(q[j] * V(30, 90, 30)))[:, None]
    def aged(col, j, wet=1.):
        P_ = p[j]; col = mix(col, V(.060, .042, .028) + 0 * P_, grime[j] * .45 + .45 * step(.55, .15, P_[:, 1])); return mix(col, V(.050, .0045, .0040) * (.5 + sm[j])[:, None], gore[j] * .75 * wet)
    i = kind == 1
    if i.any():
        P_ = p[i]; co, x, y, z = coatline(P_), np.abs(P_[:, 0]), P_[:, 1], P_[:, 2]; o_ = 0 * P_
        c_ = velvet(i); g_ = GOLD * (.55 + .8 * thread[i])[:, None]; edge = step(.0085, .0065, np.abs(co + .0045)); c_ = mix(c_, g_, edge * (co > -1))
        for j in range(6):
            yy = 1.455 - j * .056; c_ = mix(c_, g_, step(.0050, .0036, np.abs(y - yy - .010 * np.sin(x * 26))) * step(-.004, -.008, co) * step(.137 - j * .006, .132 - j * .006, x) * (z > .02)); c_ = mix(c_, g_ * 1.25, step(.0105, .0088, np.hypot(x - .132 + j * .006, y - yy - .010 * math.sin((.132 - j * .006) * 26))) * (z > .02))
        for s in (1, -1):  # cuffs with two rows of gold
            a_, b_ = AT['foreL'] * V(s, 1, 1), AT['handL'] * V(s, 1, 1); al = ((P_ - a_) @ (b_ - a_)) / ((b_ - a_) @ (b_ - a_)); on = P_[:, 0] * s > .3; c_ = mix(c_, V(.016, .014, .015) + o_, step(.70, .705, al) * on); c_ = mix(c_, g_, step(.020, .014, np.minimum(np.abs(al - .70), np.abs(al - .80))) * on)
        shirt = co > 0; vest = V(.52, .48, .37) * (.75 + .35 * thread[i])[:, None]; dia = step(.40, .47, np.maximum(np.abs(np.modf(x * 42 + y * 42)[0] - .5), np.abs(np.modf(x * 42 - y * 42 + 90)[0] - .5))); vest = mix(vest, V(.30, .20, .06) + o_, dia * .6); vest = mix(vest, g_ * 1.3, step(.0072, .0058, np.hypot(x, np.modf((y + .012) / .052)[0] * .052 - .026)) * (y < 1.40)); breech = V(.50, .47, .40) * (.72 + .35 * thread[i])[:, None]; breech = mix(breech, V(.10, .008, .007) + o_, step(.011, .008, np.abs(z + .005)) * (x > .1))
        c_ = np.where(shirt[:, None], np.where((y > 1.0)[:, None], vest, breech), c_); bow = shirt & (y > 1.475); c_ = np.where(bow[:, None], V(.014, .012, .013) + o_, c_)
        boot = step(BOOT + .004, BOOT, y); c_ = mix(c_, V(.013, .010, .010) * (.6 + 1.1 * sm[i])[:, None], boot); c_ = mix(c_, V(.17, .075, .030) + o_, step(BOOT - .045, BOOT - .042, y) * boot); r_ = np.where(shirt, .82, .72); r_ = r_ * (1 - boot) + boot * (.24 + .3 * grime[i]); r_ = np.where(edge > .5, .42, r_)
        c[i], rough[i], bump[i] = aged(c_, i), r_ - .2 * gore[i], thread[i] * .0006
    i = kind == 2
    if i.any(): c[i] = aged(V(.013, .010, .010) * (.7 + sm[i])[:, None], i); rough[i] = .26 + .3 * grime[i]
    i = kind == 3
    if i.any():
        P_ = p[i]; x, y = np.abs(P_[:, 0]), P_[:, 1]; t = np.clip((1.06 - y) / .62, 0, 1); lining = P_[:, 2] > back_of(P_); c_ = velvet(i); c_ = np.where(lining[:, None], V(.022, .018, .020) * (.6 + sm[i])[:, None], c_); e_ = np.minimum(np.abs(x - .147 + .055 * t), np.abs(x - .008 - .010 * t)); c_ = mix(c_, GOLD * (.55 + .8 * thread[i])[:, None], step(.0075, .0055, e_)); c_ = mix(c_, GOLD * 1.1 + 0 * P_, step(.014, .012, np.hypot(x - .075, y - 1.035)) * ~lining); c[i], rough[i], bump[i] = aged(c_, i), .78, thread[i] * .0006
    i = kind == 4
    if i.any():
        P_ = p[i]; a = np.abs(np.arctan2(P_[:, 0], P_[:, 2] - .012)); top = 1.592 - .030 * step(1.1, .55, a); t = np.clip((P_[:, 1] - 1.485) / .105, 0, 1); c_ = velvet(i); c_ = mix(c_, GOLD * (.55 + .8 * thread[i])[:, None], np.maximum(step(.011, .008, top - P_[:, 1]), step(.10, .06, a - .42 - .25 * t))); c[i], rough[i] = aged(c_, i, .6), .7
    i = kind == 5
    if i.any(): c[i] = aged(GOLD * (.40 + 1.0 * noise(q[i] * V(160, 14, 160)))[:, None], i, .8); rough[i] = .42; bump[i] = noise(q[i] * V(160, 14, 160)) * .0014
    return np.clip(c, 0, 1), np.clip(rough, .06, 1), bump


def slope(f, p, e=.0010):
    g = np.stack([f(p + V(*o)) - f(p - V(*o)) for o in ((e, 0, 0), (0, e, 0), (0, 0, e))], 1)
    return g / np.maximum(1e-9, np.linalg.norm(g, axis=1, keepdims=True))


# ---------------------------------------------------------------- teeth and thread
def surface(x, y):
    zs = np.linspace(.02, .20, 400); line = np.stack([np.full(400, x), np.full(400, y), zs], 1).astype(np.float32); ok = np.nonzero(bones(line) < 0)[0]
    return float(zs[ok.max()]) if len(ok) else .1


def world(l):
    q = (V(*l) - HEART) * SIZE2; return tuple(float(v) for v in HERE2 + V(1, 0, 0) * q[0] + UP * q[1] + AXIS * q[2])


def body_parts():
    if HAT: return teeth()
    out = []
    for i in range(12):  # long yellow ones
        a = (i - 5.5) * .225; x, z = .0265 * math.sin(a), MOUTH[2] - .012 - .030 * (1 - math.cos(a))
        for way in (1, -1):
            y, long, w = MOUTH[1] + way * .0085 + .10 * abs(x) ** 1.5, .0100 * rng.uniform(.85, 1.15), .0036; g = B.horn([(x, y, z), (x, y - way * long * .5, z + .0010), (x + rng.uniform(-.0008, .0008), y - way * long, z)], [w, w * 1.0, w * .62], 5, 0); out.append(('head' if way > 0 else 'jaw', g, B.tones(g, (.30, .15, .06), (.62, .50, .26), 5)))
    thread = lambda pts, bone, r=.00115: out.append((bone, (g := B.horn(pts, [r] * len(pts), 5, 0)), B.tones(g, (.020, .014, .012), (.035, .022, .018), 5)))
    for s in (1, -1):  # coarse thread across both cuts, each stitch in two halves that meet over the gap
        for i in range(6):
            m = .0255 + i * .0062; t = (m - .020) / (SMILE[0] - .020); y = MOUTH[1] + (SMILE[1] - MOUTH[1]) * t ** 1.55; lean = .0022 * (-1 if i % 2 else 1); hi, lo = (s * (m + lean), y + .0085), (s * (m - lean), y - .0085); over_ = (s * m, y); zc = surface(*over_) + .0022
            for way, (a, b) in ((1, hi), (-1, lo)): z = surface(a, b); thread([(a, b, z - .002), (a, b - way * .0015, z + .0014), ((a + over_[0]) / 2, (b + over_[1]) / 2, max(zc, z) + .0004), (*over_, zc)], 'head' if way > 0 else 'jaw')
    # The small one has teeth as well, like grains of rice.
    for i in range(8):
        a = (i - 3.5) * .27; x, z = .022 * math.sin(a), .132 - .026 * (1 - math.cos(a))
        for way in (1, -1): y = MOUTH[1] + way * .0070; g = B.horn([world((x, y, z)), world((x, y - way * .0045, z + .001)), world((x, y - way * .0085, z))], [.0016, .0014, .0004], 5, 0); out.append(('head' if way > 0 else 'jaw2', g, B.tones(g, (.45, .28, .16), (.72, .66, .50), 5)))
    # Long grey hairs that the hat has pressed flat, round the back of his head.
    for i in range(60):
        a = 1.15 + (i / 59) * (2 * math.pi - 2.3) + rng.uniform(-.05, .05); r = rng.uniform(.88, 1.0); x, z = math.sin(a) * .080 * r, .035 + math.cos(a) * .098 * r; y = 1.735 + .03 * rng.uniform(-1, 1); long = rng.uniform(.09, .19); o = V(math.sin(a), 0, math.cos(a))
        pts = [V(x, y, z) - o * .006, V(x, y, z) + o * .012 + V(0, -long * .2, 0), V(x, y, z) + o * .016 + V(rng.uniform(-.01, .01), -long * .6, 0), V(x, y, z) + o * rng.uniform(.004, .03) + V(rng.uniform(-.02, .02), -long, 0)]
        g = B.horn([tuple(float(v) for v in q) for q in pts], [.0011, .0010, .0008, .0002], 3, 0); out.append(('head', g, B.tones(g, (.09, .08, .072), (.26, .245, .225), 3)))
    return out


plainly = lambda v: tuple(float(x) for x in v)
BONES = {n: (PARENT[n], plainly(AT[n]), plainly(TIP[n]), .05) for n in NAMES}
BONES['jaw'] = ('head', (0., 1.672, .050), (0., 1.600, .145), .03)
BONES['jaw2'] = ('head', world((0, 1.672, .055)), world((0, 1.605, .140)), .01)
for s, S in ((1, 'L'), (-1, 'R')):
    BONES['tail' + S] = ('hips', (s * .075, 1.04, -.115), (s * .072, .74, -.140), .03); BONES['skirt' + S] = ('tail' + S, (s * .072, .74, -.140), (s * .068, .45, -.170), .03)
    BONES['peep' + S] = ('head', world((s * .0312, 1.7165, .1225)), world((s * .0312, 1.7165, .15)), .005)


def weights(co, bones):
    co = np.asarray(co, np.float32); names = list(bones); at = names.index; w = np.zeros((len(co), len(names)), np.float32)
    if HAT: w[:, at('head')] = 1; return w
    o = .012
    for d in ((0, 0, 0), (o, 0, 0), (-o, 0, 0), (0, o, 0), (0, -o, 0), (0, 0, o), (0, 0, -o)): w[:, :len(NAMES)] += look('skin').weights(co + V(*d))
    w /= w.sum(1, keepdims=True)
    def give(k, *to):
        nonlocal w
        w = w * (1 - k)[:, None]
        for b, share in to: w[:, at(b)] += k * share
    chin = step(.0002, -.0002, grin(co)) * step(.046, .072, co[:, 2]) * step(1.572, 1.594, co[:, 1] + .10 * (co[:, 2] - .10)) * step(SMILE[0] + .014, SMILE[0] - .004, np.abs(co[:, 0])); give(chin, ('jaw', 1.))
    L = local(co); m2 = np.abs(L[:, 0]); chin2 = step(.0003, -.0003, L[:, 1] - MOUTH[1] - .10 * m2 ** 1.5) * step(.062, .090, L[:, 2]) * step(1.575, 1.600, L[:, 1]) * step(.060, .040, m2) * (co[:, 1] > 1.75); give(chin2, ('jaw2', 1.))
    five = np.stack([suited(co, False), tails(co), collar(co), epaulettes(co), skinned(co, False)], 1); kind = np.argmin(five, 1); t = np.clip((1.06 - co[:, 1]) / .62, 0, 1); left = step(-.012, .012, co[:, 0])
    k = (kind == 1).astype(np.float32); hang, low = step(.02, .16, t), step(.38, .66, t); give(k, ('hips', 1 - hang), ('tailL', hang * (1 - low) * left), ('tailR', hang * (1 - low) * (1 - left)), ('skirtL', hang * low * left), ('skirtR', hang * low * (1 - left)))
    give((kind == 2).astype(np.float32), ('chest', 1.)); k = (kind == 3).astype(np.float32); give(k, ('clavL', left * .75), ('clavR', (1 - left) * .75), ('armL', left * .25), ('armR', (1 - left) * .25))
    keep = np.sort(w, 1)[:, -4][:, None]; w = np.where(w >= np.maximum(keep, .02), w, 0); return w / w.sum(1, keepdims=True)


if __name__ == '__main__':
    BOX = (.0024, V(-.215, -.02, -.225), V(.215, .262, .225)) if HAT else (.0034, LO + .02, HI + V(-.02, .02, -.02))
    fine = lambda co: (np.linalg.norm((co - V(0, 1.72, .085)) * V(1, .7, 1), axis=1) < .11) | (np.minimum(np.linalg.norm(co - AT['gripL'], axis=1), np.linalg.norm(co - AT['gripR'], axis=1)) < .08)
    D.main('ringmaster_' + PART, BONES=BONES, body=body, paint=paint, hard_parts=body_parts, tufts=lambda *_: [], hold=lambda *_: None, weights=weights, slope=slope, COATS={'coat1': None},
           BOX=BOX, ZOOM=None if HAT else (lambda co: (co[:, 1] > 1.605) & (np.linalg.norm(co - V(0, 1.72, .05), axis=1) < .17), 2.6), HEAD=None if HAT else (1.575, .0016, V(-.13, 1.565, -.12), V(.13, 1.90, .24), 17000), TRIS=4200 if HAT else 24000, SIZE=1024 if HAT else 2048, delicate=(lambda co: np.zeros(len(co), bool)) if HAT else fine)
