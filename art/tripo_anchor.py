"""Brings the news anchor that Brandon made in Tripo3D into the game, with a jaw that closes to a thin line and opens far wider than his model holds it.

    blender --background --python art/tripo_anchor.py

Reads art/library/anchor/tripo/model.glb: one closed skin with three pictures and no bones. Writes src/assets/models/anchor_body/, anchor_hair/ (his
hair once more, for the end of the fight, when it comes down by itself) and anchor_stump/ (raw flesh in his collar once his head has burst).
The cables in his back are not part of the model, src/view/cables.ts draws them. This writes down where on his jacket they come out.
The one made by art/anchor.py is kept in art/library/anchor/hand-made/. Copying its three folders back brings him back.
"""
import math, os, sys
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tripo_kit as K
from dog import noise
from tripo import fewer, step, told
from tripo_gore import alone, carried, fill, flood, loops, roomy, split
from tripo_kit import four, heat, load, smoother, write

SCALE, BRIGHT = 1.85, .60
# To his left, back, up, in the units of the file.
BONES = {
    'hips': (None, (0, .015, .515), (0, .015, .575)), 'spine': ('hips', (0, .015, .575), (0, .018, .655)), 'chest': ('spine', (0, .018, .655), (0, .025, .74)), 'neck': ('chest', (0, .022, .845), (0, .012, .892)),
    'head': ('neck', (0, .012, .892), (0, .012, .990)), 'jawL': ('head', (0, .002, .905), (0, -.050, .858)), 'jawR': ('head', (0, .002, .905), (0, -.050, .858)), 'tongue': ('head', (0, -.010, .880), (0, -.045, .876)),
}
for S, m in (('L', 1), ('R', -1)):
    BONES |= {'clav' + S: ('chest', (.012 * m, .022, .815), (.098 * m, .035, .800)), 'arm' + S: ('clav' + S, (.098 * m, .035, .800), (.158 * m, .036, .645)), 'fore' + S: ('arm' + S, (.158 * m, .036, .645), (.227 * m, .017, .502)),
              'hand' + S: ('fore' + S, (.227 * m, .017, .502), (.253 * m, .012, .446)), 'grip' + S: ('hand' + S, (.253 * m, .012, .446), (.270 * m, .010, .412)), 'claw' + S: ('grip' + S, (.270 * m, .010, .412), (.282 * m, .008, .368)),
              'thigh' + S: ('hips', (.050 * m, .015, .500), (.071 * m, .022, .270)), 'calf' + S: ('thigh' + S, (.071 * m, .022, .270), (.092 * m, .035, .055)), 'foot' + S: ('calf' + S, (.092 * m, .035, .055), (.096 * m, -.055, .020))}
# How far his mouth stands open in the file, radians: its lips lie that far apart as seen from the hinge, the upper ones this far below it.
OPEN, UPPER = .43, .10
# His neck ends on a slope along his collar: at this height, and so much higher for each step back.
NECK, SLOPE = .8615, .80
SLOTS = [(-.025, .787), (.025, .787), (-.040, .749), (.040, .749), (-.024, .711), (.024, .711)]


def main():
    p, f, uv, tone, pictures, _ = load('anchor'); pictures, uv = roomy(pictures, uv); names = list(BONES); at = {b: i for i, b in enumerate(names)}; x, y, z = p.T
    q, g, _ = fewer(p, f, uv, 30000); q, _, back = np.unique(np.round(q, 6), axis=0, return_index=True, return_inverse=True); g = back.reshape(-1)[g]; g = g[(g[:, 0] != g[:, 1]) & (g[:, 1] != g[:, 2]) & (g[:, 0] != g[:, 2])]
    w = carried(q, smoother(q, g)(heat(q, g, BONES, ('jaw', 'tongue')), 5), p)
    def give(b, t): nonlocal w; w = w * (1 - t[:, None]) + np.eye(len(names))[at[b]] * t[:, None]
    give('head', step(-.004, .034, z - (NECK + .006 + SLOPE * np.maximum(y, -.02)) + step(-.03, -.05, y) * .04) * step(.085, .075, np.abs(x)))
    # The wire of his earpiece hangs beside his neck and goes along with his chest at its lower end.
    wire = (x < -.036) & (x > -.062) & (z < .902) & (z > .838) & (np.abs(y - .02) < .03) & (tone.max(1) < .42) & (np.ptp(tone, axis=1) < .08); give('head', wire * step(.845, .885, z)); give('chest', wire * step(.885, .845, z))
    # Seen from the hinge of his jaw, everything between his lips is drawn together evenly, so the lips meet. Further out his cheek gives way over a longer stretch.
    hy, hz = BONES['jawL'][1][1:]; a = np.arctan2(hz - z, np.maximum(hy - y, 1e-4)); wide = step(.015, .034, np.abs(x)); lo, hi = UPPER - .45 * wide, UPPER + OPEN + .35 * wide
    under = z - (.853 + (y + .050) * .64); jaw = np.clip((a - lo) / (hi - lo), 0, 1) * step(-.018, .000, under) * step(-.002, -.022, y) * (z > .82) * (np.abs(x) < .06)
    jaw = jaw * .7 + smoother(p, f)(jaw[:, None], 3)[:, 0] * .3; give('jawL', jaw * .5); give('jawR', jaw * .5 / np.maximum(1 - jaw * .5, 1e-6)); told('jaw moves', int((jaw > .5).sum()), 'corners')
    for S, m in (('L', 1), ('R', -1)):
        own = x * m > .20; thumb = own & (y < -.0075) & (z > .408) & (z < .47) & (x * m < .262)
        give('hand' + S, own * step(.502, .490, z)); give('grip' + S, own * step(.450, .438, z) * np.where(thumb, .35, 1)); give('claw' + S, own * step(.418, .404, z) * ~thumb); give('foot' + S, step(.070, .045, z) * (x * m > 0))
    w = four(w); joints = {b: np.array(v[1]) for b, v in BONES.items()}; tips = {b: np.array(v[2]) for b, v in BONES.items()}

    # His hair: what is brown and high on his head, without small islands, as a shell that lies a little outside of him.
    m = p[f].mean(1); t = tone[f].mean(1); brown = (t[:, 0] < .52) & (t[:, 0] > t[:, 2] * 1.08) & (m[:, 2] > .888) & (np.abs(m[:, 0]) < .06) & ((m[:, 2] > .972) | (m[:, 1] > np.where(m[:, 2] > .93, -.022, .006)))
    own = flood(f, brown, np.where(brown, m[:, 2], 0).argmax()); told('hair', int(brown.sum()), int(own.sum())); used, h = alone(f[own]); hair = p[used]; middle = (hair.min(0) + hair.max(0)) / 2

    # Raw flesh where his neck ends.
    way = np.array([0, -SLOPE, 1]) / math.hypot(1, SLOPE); co = np.array([0, 0, NECK]); a, b, c = split(p, f, uv, lambda q: (np.abs(q[:, 0]) < .07) & (np.abs(q[:, 2] - NECK - SLOPE * q[:, 1]) < .03), co, way)
    m = a[b].mean(1); top = flood(b, ((m - co) @ way > 0) & (m[:, 2] > .83), m[:, 2].argmax()); u, n = alone(b[~top]); a = a[u]; rims = [l for l in loops(n) if len(l) > 20]; told('neck', [(len(l), a[l].mean(0).round(3)) for l in rims]); rim = max(rims, key=lambda l: np.ptp(a[l], axis=0).sum()); mid = a[rim].mean(0); count = len(n)
    def lump(t, r): q = mid + (r - mid) * (1.02 - t) ** .8 + way * .020 * math.sin(t * math.pi / 2); k = (q * 90).astype(np.float32); return q + (np.stack([noise(k), noise(k + 5), noise(k + 11)], 1) - .5) * .012 * math.sin(math.pi * min(1, t + .15))
    s, n, c, _ = fill(a, n, c[~top], np.zeros((len(a), 1)), rim, lump, 9, .6); u, n = alone(n[count:]); s, c = s[u], c[count:]
    def more(game):
        put = lambda v: np.asarray(v).round(4).tolist(); slots = []
        for sx, sz in SLOTS: near = np.nonzero(np.hypot(x - sx, z - sz) < .008)[0]; slots.append(put(game(p[near[y[near].argmax()]] - np.array([0, .004, 0]))))
        low = SCALE * z.min(); return {'own': True, 'open': OPEN, 'neck': [round(NECK * SCALE - low, 4), SLOPE], 'slots': [[a, round(b - low, 4), c] for a, b, c in slots], 'middle': put(game(middle) - np.array([0, low, 0]))}
    write('anchor_body', p, f, uv, w, joints, BONES, pictures, SCALE, BRIGHT, more=more, tips=tips)
    # The other two share its pictures and stand where they are on him.
    K.SIZE = 64; one = lambda k, b: np.tile(np.eye(len(names))[at[b]], (k, 1))
    write('anchor_hair', hair, h, uv[own], one(len(hair), 'head'), joints, BONES, pictures, SCALE, BRIGHT, limb=True, tips=tips); write('anchor_stump', s, n, c, one(len(s), 'neck'), joints, BONES, pictures, SCALE, BRIGHT, limb=True, tips=tips)


if __name__ == '__main__': main()
