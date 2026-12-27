"""Sculpts what holds the Rat King together: the lump of flesh its rats grow out of, and the cables their knotted tails make.

    PART=core blender --background --python art/ratking.py        (or PART=tail)

The steps are those of dog.py. Writes src/assets/models/ratking_core/ and ratking_tail/. The rats themselves are art/rat.py with PART=small.
"""
import math, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import dog as D
from dog import V, cloud, cone, cut, egg, join, noise, step, tooth

PART = os.environ.get('PART', 'core')
rng = np.random.default_rng(77)
mix = lambda a, b, w: a * (1 - w[:, None]) + b * w[:, None]

# ---- the lump: a ball of radius 1 on five bones, one above the other, so that the game can pull it into any shape
RINGS = {f'k{i}': (None if not i else f'k{i - 1}', (0, -.8 + i * .4, 0), (0, -.8 + i * .4 + .12, 0), .62) for i in range(5)}


def unit(v):
    return v / np.linalg.norm(v, axis=-1, keepdims=True)


# Tails wound round it: circles, some of them small ones, each at its own depth.
WAYS = unit(rng.normal(size=(24, 3)))
OFF = rng.uniform(-.55, .55, 24)
THICK = rng.uniform(.030, .062, 24)
HIGH = rng.uniform(.955, 1.045, 24)
WAVE = rng.uniform(0, 6.28, 24)
RIBS = [(unit(rng.normal(size=3)), unit(rng.normal(size=3))) for _ in range(5)]


def warp(p):
    return p + (np.stack([cloud(p * 2.1), cloud(p * 2.1 + 31), cloud(p * 2.1 + 67)], 1) - .5) * .30


def tails(p):
    """Distance to the nearest tail, and which one it is."""
    q = warp(p); r = np.linalg.norm(q, axis=1)
    best, who = np.full(len(p), 9., np.float32), np.zeros(len(p), np.int32)
    for i, n in enumerate(WAYS):
        s = np.cross(n, V(.3, .9, .2)); s /= np.linalg.norm(s); t = np.cross(n, s)
        round_ = np.arctan2(q @ t, q @ s)
        d = np.hypot(q @ n - OFF[i] * r, r - HIGH[i] - np.sin(round_ * 5 + WAVE[i]) * .035) - THICK[i] * (1 + .25 * np.sin(round_ * 2 + WAVE[i]))
        near = d < best
        best, who = np.where(near, d, best), np.where(near, i, who)
    return best, who


def cages(p):
    """Ribs of rats that have sunk in."""
    best = np.full(len(p), 9., np.float32)
    for at, along in RIBS:
        along = unit(along - at * (along @ at)); side = np.cross(at, along)
        q = p - at * .94
        x, y, z = q @ side, q @ at, q @ along
        near = (z + .6) % .075 - .0375
        ring = np.hypot(np.hypot(x / .17, y / .13) - 1, 0) * .14
        rib = np.maximum(np.hypot(ring, near) - .0125, np.abs(z) - .26 + np.abs(x) * .5)
        back = np.maximum(np.hypot(x, y - .13) - .020 - .012 * (np.abs(near) < .012), np.abs(z) - .34)
        best = np.minimum(best, np.minimum(rib, back))
    return best


def core(p, fine=True):
    r = np.linalg.norm(p, axis=1)
    d = r - .93 - (cloud(p * 2.6 + 5) - .5) * .20 - (cloud(p * 6.5) - .5) * .13
    t, _ = tails(p)
    d = join(d, t, .022)
    d = join(d, cages(p), .010)
    if fine:
        d = d - (cloud(p * 17) - .5) * .030 - (cloud(p * 40) - .5) * .010
        d = d - np.abs(np.sin(np.arctan2(p[:, 0], p[:, 2]) * 60 + p[:, 1] * 90)) * .0022 * step(.012, .0, t)
    return d * .8


def core_paint(p, n, coat, detail=True):
    big, small, tiny = cloud(p * 3 + 3), cloud(p * 13), cloud(p * 50)
    meat = V(.120, .014, .012) * (.25 + 1.3 * cloud(p * V(9, 34, 9)))[:, None]
    fur = V(.030, .024, .018) * (.35 + 1.3 * noise(p * V(110, 26, 110)))[:, None]
    hair = step(.47, .60, cloud(p * 4 + 50) + (small - .5) * .25)
    c, rough, h = mix(meat, fur, hair), .24 + .34 * hair, (tiny - .5) * .004 + hair * noise(p * V(110, 26, 110)) * .004
    fat = step(.60, .72, cloud(p * 8 + 21)) * (1 - hair)
    c = mix(c, V(.26, .19, .085) * (.5 + .7 * small)[:, None], fat * .8)
    t, who = tails(p)
    on = step(.020, .002, t)
    tone = np.stack([.150 + .05 * np.sin(who * 1.7), .075 + .03 * np.sin(who * 2.3), .066 + .02 * np.sin(who * 3.1)], 1)
    tail = tone * (.40 + .9 * small)[:, None]
    ring = np.abs(np.sin((p @ V(.8, 1.1, .6)) * 95))
    tail = tail * (.72 + .4 * ring)[:, None]
    sore = step(.56, .66, cloud(p * 11 + 60))
    tail = mix(tail, V(.085, .010, .008) * (.4 + small)[:, None], sore)
    c = mix(c, tail, on); rough = rough * (1 - on) + .36 * on; h = h * (1 - on) + ring * .003 * on
    # Dark where two tails press on each other.
    c = c * (1 - .65 * step(.055, .015, t) * (1 - on))[:, None]
    b = step(.007, .001, cages(p))
    c = mix(c, V(.34, .25, .14) * (.4 + .8 * small)[:, None], b); rough = rough * (1 - b) + .45 * b
    pus = step(.62, .72, cloud(p * 9 + 80)) * (1 - b)
    c = mix(c, V(.19, .17, .045) + 0 * c, pus * .6)
    slime = step(.5, .7, big * .6 + small * .4) * (1 - b)
    c = mix(c, V(.030, .026, .010) + 0 * c, slime * .45)
    return np.clip(c, 0, 1), np.clip(rough - slime * .12, .1, 1), h


# ---- the cable: four tails twisted round each other, thick at the root, frayed at the end
LINKS, LONG = 16, 3.
ARM = {f't{i}': (None if not i else f't{i - 1}', (0, 0, LONG * i / LINKS), (0, 0, LONG * (i + .8) / LINKS), .16) for i in range(LINKS)}


def cord(z):
    return .118 * (1 - .60 * np.clip(z / LONG, 0, 1)) * (1 + .10 * np.sin(z * 5.1))


def strands(p):
    """Distance to the nearest of the tails, and which."""
    z = p[:, 2]; best, who = np.full(len(p), 9., np.float32), np.zeros(len(p), np.int32)
    splay = step(LONG * .84, LONG, z)
    for i in range(5):
        a = i * 1.257 + z * (4.6 + .25 * math.sin(i * 2.)) + .5 * np.sin(z * 2.3 + i)
        w = cord(z)
        r = w * (.60 + .16 * np.sin(z * 3.7 + i * 1.9)) + splay ** 1.6 * .15
        fat = w * (.50 + .07 * math.sin(i * 2.9)) * (1 - .72 * splay)
        d = np.hypot(p[:, 0] - np.cos(a) * r, p[:, 1] - np.sin(a) * r) - fat
        near = d < best
        best, who = np.where(near, d, best), np.where(near, i, who)
    return best, who


GROWTHS = [(rng.uniform(.2, 2.5), rng.uniform(0, 6.28), rng.uniform(.030, .062)) for _ in range(16)]


def lumps(p):
    return np.min([np.linalg.norm(p - V(math.cos(a) * cord(z) * 1.05, math.sin(a) * cord(z) * 1.05, z), axis=1) - r for z, a, r in GROWTHS], 0)


def cable(p, fine=True):
    d, _ = strands(p)
    d = join(d, lumps(p), .02)
    d = np.maximum(d, np.maximum(-p[:, 2] - .02, p[:, 2] - LONG))
    if fine:
        d = d - np.abs(np.sin(p[:, 2] * 130 + p[:, 0] * 50)) * .0028 - (cloud(p * 16) - .5) * .014 - (cloud(p * 45) - .5) * .005
    return d * .85


def cable_paint(p, n, coat, detail=True):
    small, tiny = cloud(p * 17), cloud(p * 60)
    d, who = strands(p)
    tone = np.stack([.175 + .045 * np.sin(who * 1.7), .088 + .03 * np.sin(who * 2.3), .078 + .02 * np.sin(who * 3.1)], 1)
    c = tone * (.35 + 1.0 * small)[:, None] * (.7 + .45 * np.abs(np.sin(p[:, 2] * 130 + p[:, 0] * 50)))[:, None]
    grime = step(.46, .62, cloud(p * 6 + 9))
    c = mix(c, V(.026, .020, .012) * (.5 + small)[:, None], grime * .75)
    raw = step(.57, .66, cloud(p * 9 + 60))
    c = mix(c, V(.120, .010, .008) * (.3 + 1.1 * small)[:, None], raw)
    g = step(.012, -.002, lumps(p)); top = g * step(.45, .62, cloud(p * 24 + 12))
    c = mix(mix(c, V(.19, .045, .034) * (.5 + .8 * small)[:, None], g), V(.30, .23, .06) + 0 * c, top * .9)
    # Deep between the tails it is black with old blood.
    c = c * (.30 + .70 * step(.45, .95, np.hypot(p[:, 0], p[:, 1]) / cord(p[:, 2])))[:, None]
    return np.clip(c, 0, 1), np.clip(.40 - raw * .2 - g * .18 + (tiny - .5) * .2, .08, 1), (tiny - .5) * .003


def splinters():
    """Bones and claws that were pulled into the knot."""
    out = []
    for i in range(22):
        z = LONG * (.10 + .84 * i / 22); a = i * 2.4; r = float(cord(np.array([z]))[0])
        at = V(math.cos(a) * r * .9, math.sin(a) * r * .9, z)
        tip = at + V(math.cos(a), math.sin(a), rng.uniform(-.3, .9)) * rng.uniform(.05, .11)
        g = tooth(tuple(at), tuple(tip), rng.uniform(.008, .014), 0)
        out.append((f't{min(LINKS - 1, int(z / LONG * LINKS))}', g, np.tile(np.array((.80, .66, .46)) * rng.uniform(.6, 1.1), (len(g[0]), 1)).clip(0, 1)))
    return out


if __name__ == '__main__':
    if PART == 'tail':
        D.main('ratking_tail', BONES=ARM, body=cable, paint=cable_paint, hard_parts=splinters, tufts=lambda *_: [], hold=lambda *_: None, COATS={'coat1': None}, BLEND=.05,
               BOX=(.0062, V(-.26, -.26, -.05), V(.26, .26, LONG + .03)), TRIS=3800, SIZE=1024, delicate=lambda co: co[:, 2] > LONG * .86)
    else:
        D.main('ratking_core', BONES=RINGS, body=core, paint=core_paint, hard_parts=lambda: [], tufts=lambda *_: [], hold=lambda *_: None, COATS={'coat1': None}, BLEND=.30,
               BOX=(.0125, V(-1.3, -1.3, -1.3), V(1.3, 1.3, 1.3)), TRIS=13000, SIZE=1024, delicate=lambda co: co[:, 1] > 9)
