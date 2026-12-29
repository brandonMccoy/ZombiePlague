"""Brings the fat man of the sewers that Brandon made in Tripo3D into the game, whole and burst open.

    blender --background --python art/tripo_glutton.py

Reads art/library/glutton/tripo/model.glb: one closed skin with three pictures and no bones. Gives him the bones of art/glutton.py, cuts his lips
apart so that he can scream, and tears a second copy of him open for the tentacles. Writes src/assets/models/glutton_whole/ and glutton_burst/.
The one made by art/glutton.py is kept in art/library/glutton/hand-made/. Copying its two folders back brings him back.
"""
import math, os, sys
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from dog import cloud, noise
from tripo import step, told
from tripo_gore import below, carried, fill, finer, loops, roomy, slit
from tripo_kit import four, heat, load, posed, smoother, write
from tripo_pumper import bake

SCALE, BRIGHT, BACK = 2.45, .33, .22
# To his left, back, up, in the units of the file.
BONES = {
    'hips': (None, (0, .26, .165), (0, .27, .38)), 'chest': ('hips', (0, .28, .40), (0, .30, .55)), 'neck': ('chest', (0, .30, .585), (0, .28, .645)), 'head': ('neck', (0, .285, .655), (0, .27, .79)), 'jaw': ('head', (0, .325, .690), (0, .245, .625)),
}
for S, m in (('L', 1), ('R', -1)):
    BONES |= {'arm' + S: ('chest', (.20 * m, .32, .525), (.29 * m, .28, .365)), 'fore' + S: ('arm' + S, (.29 * m, .28, .365), (.315 * m, .13, .19)), 'hand' + S: ('fore' + S, (.315 * m, .13, .19), (.33 * m, .03, .13)),
              'leg' + S: ('hips', (.15 * m, .15, .14), (.205 * m, -.36, .09)), 'foot' + S: ('leg' + S, (.205 * m, -.395, .085), (.22 * m, -.46, .17))}
LIP, HOLE, WIDE, TALL = .6655, (0, .3265), .150, .135


def torn(q):
    """How far out from the middle of the hole, 1 at its ragged edge."""
    x, z = (q[:, 0] - HOLE[0]) / WIDE, (q[:, 2] - HOLE[1]) / TALL; a = np.arctan2(z, x); r = np.hypot(x, z); ring = np.stack([np.cos(a), np.sin(a), np.zeros(len(a))], 1).astype(np.float32)
    return r / (1 + .34 * (noise(ring * 3.1 + 5) - .5) + .30 * (noise(ring * 9 + 2) - .5)), a


def main():
    p, f, uv, _, pictures, _ = load('glutton'); names = list(BONES); at = {b: i for i, b in enumerate(names)}; w = smoother(p, f)(heat(p, f, BONES, ('jaw',)), 5); old = p
    p, f, uv = finer(p, f, uv, lambda q: (np.abs(q[:, 0]) < .035) & (np.abs(q[:, 2] - LIP) < .02) & (q[:, 1] < .29)); p, f, uv = slit(p, f, uv, lambda q: (np.abs(q[:, 0]) < .035) & (np.abs(q[:, 2] - LIP) < .02) & (q[:, 1] < .29), LIP, .0225)
    pictures, uv = roomy(pictures, uv); w = carried(old, w, p)
    def give(b, t): nonlocal w; w = w * (1 - t[:, None]) + np.eye(len(names))[at[b]] * t[:, None]
    x, y, z = p.T; give('head', step(.622, .662, z + (y - .24) * -.10) * step(.17, .13, np.abs(x)))
    low = np.where(np.abs(z - LIP) < .0008, below(p, f, LIP), z < LIP); give('jaw', low * step(.607, .632, z) * step(.330, .275, y) * step(.090, .055, np.abs(x)) * np.maximum(step(.012, .0, z - LIP), 0) * (1 - .75 * step(.018, .034, np.abs(x)) * step(-.012, .0, z - LIP)))
    mouth = max(loops(f), key=len); told('mouth', len(mouth), 'corners'); middle = p[mouth].mean(0)
    p, f, uv, w = fill(p, f, uv, w, mouth, lambda t, rim: middle + (rim - middle) * (1 - .55 * t ** 2) + np.array([0, .055 * t + .004, 0]), 5)
    w = four(w); joints = {b: np.array(a) for b, (_, a, _) in BONES.items()}; shift = np.array([0, -BACK, 0]); set_ = {b: a + shift for b, a in joints.items()}; own = lambda game: {'own': True}
    write('glutton_whole', p + shift, f, uv, w, set_, BONES, pictures, SCALE, BRIGHT, more=own)

    # Torn open. Smaller triangles make a finer edge.
    near = lambda k: lambda q: (torn(q)[0] < k) & (q[:, 1] < .12) & (np.abs(torn(q)[0] - 1) < k - 1 + .1); old = p, w
    for k in (1.5, 1.22): p, f, uv = finer(p, f, uv, near(k))
    w = carried(old[0], old[1], p); m = p[f].mean(1); r = torn(m)[0]; f, uv = f[~((r < 1) & (m[:, 1] < .12))], uv[~((r < 1) & (m[:, 1] < .12))]
    used, back = np.unique(f, return_inverse=True); p, w, f = p[used], w[used], back.reshape(-1, 3); rims = [l for l in loops(f)]; told('rims', [len(l) for l in rims]); rim = max(rims, key=len)
    # Onto the edge itself.
    for i in rim:
        for _ in range(4): r, a = torn(p[i][None]); d = np.array([p[i][0] - HOLE[0], 0, p[i][2] - HOLE[1]]); p[i] -= d * (1 - 1 / max(r[0], .3)) * .6
    # The skin around it hangs outward in rags.
    r, a = torn(p); ring = np.stack([np.cos(a), np.sin(a), np.zeros(len(a))], 1).astype(np.float32); rag = np.clip((1.30 - r) / .30, 0, 1) ** 1.6 * (p[:, 1] < .12) * (r > .5); out = np.stack([np.cos(a) * .55, -np.ones(len(a)), np.sin(a) * .55 - .25], 1); p += out * (rag * (.012 + .062 * noise(ring * 4.4 + 8) ** 2))[:, None]
    middle = p[rim].mean(0)
    def cave(t, rim_):
        q = middle + (rim_ - middle) * np.array([1, 1 - t, 1]) * (math.sqrt(max(0, 1 - t ** 3)) * (1 + .22 * math.sin(math.pi * min(1, t * 1.4))) if t < 1 else 0); q[:, 1] += .22 * (1 - (1 - t) ** 2) + .012 * min(1, t * 6); g = q.astype(np.float32)
        return q + (np.stack([noise(g * 26), noise(g * 26 + 7), noise(g * 26 + 15)], 1) - .5) * .034 * math.sin(math.pi * min(1, t * 1.15)) if t < 1 else q
    p, f, uv, w = fill(p, f, uv, w, rim, cave, 11)
    # Blood round the hole and down his belly.
    base, bump, rm = pictures; wide = 2048; small = lambda a: a.reshape(wide, 2, wide, 2, 3).mean((1, 3)); base, rm = small(base), small(rm); skin = (uv.max((1, 2)) <= 7 / 8 + 1e-6) & ((uv[..., 0] < 7 / 8 - 1e-6).any(1)); spots, on = bake(p, f[skin], uv[skin], wide); q = spots[on].astype(np.float32); r, a = torn(q); n = cloud(q * 22); fine = cloud(q * 70 + 3); front = q[:, 1] < .16
    streak = noise(np.stack([q[:, 0] * 46, q[:, 2] * 5, np.zeros(len(q), np.float32)], 1).astype(np.float32)); run = step(.45, .78, streak) * (q[:, 2] < HOLE[1]) * step(1.35, .9, np.abs(q[:, 0]) / WIDE) * step(.02, .16, q[:, 2] + n * .05)
    blood = np.clip(np.maximum(step(1.42, 1.04, r + (n - .5) * .7), run * .9) * front, 0, 1) * (.75 + .25 * fine); c = base[on]; base[on] = c * (1 - blood[:, None]) + np.array([.30, .035, .03]) * (.55 + .8 * fine)[:, None] * blood[:, None]; m = rm[on]; m[:, 1] = m[:, 1] * (1 - blood) + .22 * blood; rm[on] = m
    write('glutton_burst', p + shift, f, uv, four(w), set_, BONES, (base, bump, rm), SCALE, BRIGHT, more=own)


if __name__ == '__main__': main()
