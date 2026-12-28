"""Brings the sewer ghoul that Brandon made in Tripo3D into the game.

    blender --background --python art/tripo_ghoul.py

Reads art/library/ghoul/tripo/model.glb: one closed skin with three pictures and no bones, screaming with its arms spread. Gives it the bones of
art/ghoul.py, whose files it replaces, and shuts its mouth, since the game opens it from there. Writes src/assets/models/ghoul/: ghoul.json,
coat1.webp and relief.webp. About half a minute. The ghoul made by art/ghoul.py is kept in art/library/ghoul/hand-made/. Copying its files back
brings it back.
"""
import math, os, sys
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from tripo_kit import four, heat, load, posed, smoother, turn, write
from tripo import step

SCALE, BRIGHT, MOUTH = 2.15 / .82, .22, .48
# In the units of the file: across, back, up. Left side; `None` is measured.
MIDDLE = {
    'hips': (None, (0, .035, .385), (0, .03, .44)), 'spine': ('hips', (0, .030, .445), (0, .035, .51)), 'chest': ('spine', (0, .035, .520), (0, .03, .65)), 'neck': ('chest', (0, .022, .675), (0, .0, .725)),
    'head': ('neck', (0, -.005, .735), (0, -.03, .82)), 'jaw': ('head', (0, -.037, .745), (0, -.089, .655)),
}
LIMBS = [('clav', 'chest', (.035, .668)), ('arm', 'clav', (.150, .648)), ('fore', 'arm', (.272, .632)), ('hand', 'fore', (.393, .617)), ('grip', 'hand', (.452, .612)), ('claw', 'grip', (.475, .602)), (None, None, (.487, .570))], \
    [('thigh', 'hips', (.075, .350)), ('calf', 'thigh', (.122, .222)), ('foot', 'calf', (.146, .055)), (None, None, (.185, .015))]


def main():
    p, f, uv, tone, pictures, _ = load('ghoul'); BONES = dict(MIDDLE)
    for s, m in (('L', 1), ('R', -1)):
        for limb in LIMBS:
            at = []
            for name, _, (x, z) in limb: near = p[np.hypot(p[:, 0] * m - x, p[:, 2] - z) < .025]; at.append((x * m, float(np.percentile(near[:, 1], (3, 97)).mean()), z))
            if limb[0][0] == 'clav': at[0] = (at[0][0], at[1][1], at[0][2])
            else: at[-1] = (at[-1][0], float(p[(p[:, 2] < .03) & (p[:, 0] * m > .02), 1].min()) + .02, at[-1][2])
            for i, (name, up, _) in enumerate(limb[:-1]): BONES[name + s] = (up if up in ('chest', 'hips') else up + s, at[i], at[i + 1])
    names = list(BONES); at = {b: i for i, b in enumerate(names)}; smooth = smoother(p, f); w = smooth(heat(p, f, BONES, ('jaw',)), 4); x, y, z = p.T
    def give(b, t):
        nonlocal w
        w = w * (1 - t[:, None]) + np.eye(len(names))[at[b]] * t[:, None]
    give('head', step(.715, .745, z + (y + .03) * -.35) * step(.09, .07, np.abs(x)))
    # All below the line between its lips goes with the jaw, and its throat gives way.
    _, hy, hz = MIDDLE['jaw'][1]; ahead = hy - y; line = hz - ahead * math.tan(math.radians(36))
    give('jaw', smooth((step(.006, -.006, z - line) * step(.004, .022, ahead) * step(.625, .648, z + ahead * .1) * step(.075, .060, np.abs(x)))[:, None], 1)[:, 0])
    for s, m in (('L', 1), ('R', -1)): give('foot' + s, step(.065, .035, z) * (x * m > 0))
    w = four(w); q, joints = posed(p, w, BONES, {'jaw': turn((1, 0, 0), -MOUTH)}); tips = {b: np.array(t) for b, (_, _, t) in BONES.items()}
    write('ghoul', q, f, uv, w, joints, BONES, pictures, SCALE, BRIGHT, tips=tips)


if __name__ == '__main__': main()
