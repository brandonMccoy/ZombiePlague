"""Brings the dead lion that Brandon made in Tripo3D into the game.

    blender --background --python art/tripo_lion.py

Reads art/library/lion/tripo/model.glb: one closed skin with three pictures and no bones, its head turned aside and its mouth wide open. Gives it
the bones of art/lion.py, whose files it replaces, looks straight ahead and closes the mouth, since the game measures every turn from there.
Writes src/assets/models/lion/: lion.json, coat1.webp, relief.webp and glow.webp, which says where its eyes are. About half a minute.
The lion made by art/lion.py is kept in art/library/lion/hand-made/. Copying its files back (and removing glow.webp) brings it back.
"""
import math, os, sys
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from tripo_kit import four, heat, load, posed, smoother, turn, write
from tripo import shrunk, step, told

SCALE, BRIGHT = 2.5 / 1.85, .62
# In the units of the file, once its spine lies along the second axis: across, back, up.
YAW, NECK, HEAD, MOUTH = map(math.radians, (-19, 16, 31, 28))
FACE = np.array([-math.sin(NECK + HEAD), -math.cos(NECK + HEAD), 0]); SIDE = np.array([math.cos(NECK + HEAD), -math.sin(NECK + HEAD), 0])
SKULL = np.array([-.034, -.356, .470]); on = lambda u, w, z: tuple(SKULL + FACE * u + SIDE * w + (0, 0, z - SKULL[2]))
BONES = {   # parent, where it turns, where it ends
    'hips': (None, (.02, .230, .460), (.02, .31, .46)), 'spine': ('hips', (.02, .130, .460), (.02, -.02, .445)), 'chest': ('spine', (.02, -.030, .440), (.02, -.15, .42)),
    'neck': ('chest', (.018, -.160, .440), tuple(SKULL)), 'head': ('neck', tuple(SKULL), on(.125, 0, .455)), 'jaw': ('head', on(.052, 0, .432), on(.115, 0, .375)),
    'lipL': ('head', on(.10, .025, .435), on(.13, .02, .43)), 'lipR': ('head', on(.10, -.025, .435), on(.13, -.02, .43)), 'earL': ('head', on(.03, .075, .530), on(.03, .085, .56)), 'earR': ('head', on(.03, -.075, .530), on(.03, -.085, .56)),
    'tail1': ('hips', (.02, .310, .480), (.005, .39, .37)), 'tail2': ('tail1', (.005, .390, .370), (-.015, .432, .22)), 'tail3': ('tail2', (-.015, .432, .220), (-.045, .490, .130)), 'tail4': ('tail3', (-.045, .490, .130), (-.07, .545, .07)),
}
FORE = {'L': [(.080, -.150, .470), (.095, -.200, .370), (.105, -.165, .280), (.103, -.202, .120), (.093, -.205, .045), (.10, -.26, .02)], 'R': [(-.045, -.130, .470), (-.060, -.170, .370), (-.065, -.130, .280), (-.064, -.162, .120), (-.058, -.168, .045), (-.07, -.22, .02)]}
HIND = {'L': [(.075, .240, .450), (.100, .165, .280), (.107, .285, .150), (.120, .250, .045), (.135, .185, .02)], 'R': [(-.040, .250, .450), (-.060, .205, .280), (-.067, .355, .150), (-.083, .335, .045), (-.10, .28, .02)]}
for s in 'LR':
    for names, q, top in ((('scap', 'arm', 'fore', 'wrist', 'fingers'), FORE[s], 'chest'), (('thigh', 'shin', 'hock', 'toes'), HIND[s], 'hips')):
        for i, n in enumerate(names): BONES[n + s] = (top if i == 0 else names[i - 1] + s, q[i], q[i + 1])


def main():
    p, f, uv, tone, pictures, seen = load('lion', YAW); base = pictures[0]; names = list(BONES); at = {b: i for i, b in enumerate(names)}; w = heat(p, f, BONES, ('jaw', 'lip', 'ear'))
    # The mane hangs from the neck and the chest, not from the legs.
    mane = step(.0, .05, tone[:, 0] - tone[:, 1]) * step(.02, -.05, p[:, 1]) * step(.16, .24, p[:, 2])
    for b in names:
        if b[:-1] in ('arm', 'fore', 'wrist', 'fingers'): q = w[:, at[b]] * mane; w[:, at[b]] -= q; w[:, at['chest']] += q
    w /= w.sum(1, keepdims=True); smooth = smoother(p, f)
    w = smooth(w, 6); head = p - SKULL; u, v, z = head @ FACE, head @ SIDE, p[:, 2]
    def give(b, t):
        nonlocal w
        w = w * (1 - t[:, None]) + np.eye(len(names))[at[b]] * t[:, None]
    # The skull is stiff, with the hair that frames it.
    give('head', step(-.015, .035, u) * step(.33, .37, z + u * .35))
    face = step(.115, .095, np.abs(v)) * step(.0, .03, u); line = .432 - (u - .052) * math.tan(MOUTH)
    jaw = step(.004, -.004, z - line) * step(.045, .075, u) * step(.062, .050, np.abs(v)) * step(.312, .328, z) * np.where(z < .352, step(.17, .10, tone[:, 0] - tone[:, 1]), 1); give('jaw', smooth(jaw[:, None], 1)[:, 0])
    for s, m in (('L', 1), ('R', -1)):
        give('lip' + s, smooth((step(.0, .012, v * m) * step(.075, .10, u) * step(.0, .006, z - line) * step(.462, .445, z) * face * .8)[:, None], 2)[:, 0])
        give('ear' + s, step(.045, .030, np.linalg.norm(p - np.array(BONES['ear' + s][1]) - (0, 0, .015), axis=1)) * step(.05, .02, tone[:, 0] - tone[:, 1]) * .9)
    w = four(w)
    # Looks ahead and shuts its mouth.
    p, joints = posed(p, w, BONES, {'neck': turn((0, 0, 1), NECK), 'head': turn((0, 0, 1), HEAD), 'jaw': turn(SIDE, -MOUTH)})
    # Its eyes are the white spots in its face.
    r = np.array([(a, b, 1 - a - b) for a in np.linspace(0, 1, 9) for b in np.linspace(0, 1 - a, 9)]); near = np.nonzero((w[f][:, :, at['head']].min(1) > .5) & (p[f][:, :, 1].max(1) < joints['head'][1] - .03))[0]; spots = np.einsum('rk,fkc->frc', r, p[f[near]]).reshape(-1, 3); t = np.einsum('rk,fkc->frc', r, uv[near]).reshape(-1, 2); c = seen(t)
    high = joints['head'][2]; white = (c.min(1) > .80) & (spots[:, 2] > high) & (spots[:, 2] < high + .06); eyes = []; glow = np.zeros((512, 512, 3), np.float32)
    for m in (1, -1): mine = white & ((spots[:, 0] - joints['head'][0]) * m > .008); mid = np.median(spots[mine], 0); mine &= np.linalg.norm(spots - mid, axis=1) < .02; eyes.append(spots[mine].mean(0)); i = np.clip((t[mine] * 512).astype(int), 0, 511); glow[i[:, 1], i[:, 0]] = 1; told('eye', eyes[-1].round(3), int(mine.sum()))
    for _ in range(3): glow = np.maximum.reduce([glow, *[np.roll(glow, k, a) for k in (1, -1) for a in (0, 1)]])
    glow = (np.repeat(np.repeat(glow, 2, 0), 2, 1) * step(.62, 1, shrunk(base, 1024).min(2))[..., None]) ** 1.5
    write('lion', p, f, uv, w, joints, BONES, pictures, SCALE, BRIGHT, lambda game: {'eyes': [game(x).round(4).tolist() for x in eyes]}, glow=glow)


if __name__ == '__main__': main()
