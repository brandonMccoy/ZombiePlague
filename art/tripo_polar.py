"""Brings Snowflake, the dead polar bear that Brandon made in Tripo3D, into the game.

    node tools/unglb.mjs "the model.glb" art/library/polar/tripo/model.glb    (only for a file that gltfpack has compressed)
    blender --background --python art/tripo_polar.py

Reads art/library/polar/tripo/model.glb: one closed skin with three pictures and no bones, on all fours with its mouth wide open and its ribs
bare on its left. Gives it the bones of art/polar.py, whose files it replaces, shuts its mouth, since the game opens it from there, and deepens the
hollow behind its ribs, so that the heart has room. Writes src/assets/models/polar/: polar.json, which also says where its eyes and its heart
are, coat1.webp and relief.webp. About a minute. The armour of ice is fitted to it by the game, see src/assets/polarice.ts. The bear made by
art/polar.py is kept in art/library/polar/hand-made/. Copying its files back brings it back.
"""
import math, os, sys
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from tripo_kit import four, heat, load, posed, smoother, turn, write
from tripo import fewer, step, told

# METRES: how many of a real bear are in a unit of the file. The game counts in 1 / 2.2 of these. AHEAD: metres it is moved ahead, so that the middle of the fight is its own.
METRES, AHEAD, BRIGHT, MOUTH, TRIANGLES, FLOOR = 2.8, .30, .50, math.radians(37), 60000, -.303
# In the units of the file: across, back, up. Left side.
MIDDLE = {
    'hips': (None, (0, .330, .165), (0, .43, .16)), 'spine': ('hips', (0, .200, .175), (0, .05, .165)), 'chest': ('spine', (0, .020, .155), (0, -.10, .145)), 'neck': ('chest', (0, -.190, .145), (0, -.30, .145)),
    'head': ('neck', (0, -.315, .145), (0, -.47, .125)), 'jaw': ('head', (0, -.368, .108), (0, -.43, .045)), 'lipL': ('head', (.02, -.45, .10), (.02, -.48, .09)), 'lipR': ('head', (-.02, -.45, .10), (-.02, -.48, .09)),
    'earL': ('head', (.062, -.352, .178), (.075, -.350, .215)), 'earR': ('head', (-.062, -.352, .178), (-.075, -.350, .215)), 'tail1': ('hips', (0, .430, .185), (0, .48, .130)),
}
FORE = [('scap', .060, -.095, .200), ('arm', .135, -.145, .085), ('fore', .150, -.095, -.060), ('wrist', .155, -.120, -.225), ('fingers', .165, -.190, -.272), ('', .170, -.260, -.290)]
HIND = [('thigh', .100, .330, .110), ('shin', .130, .250, -.060), ('hock', .125, .405, -.230), ('toes', .115, .290, -.275), ('', .115, .220, -.290)]
EYE, HEART = (.0345, -.424, .1535), (.060, -.005, .108)


def main():
    p, f, uv, _, pictures, _ = load('polar', math.radians(-90)); p, f, uv = fewer(p, f, uv, TRIANGLES); BONES = dict(MIDDLE)
    # Its left forepaw stands a little further back.
    for s, m in (('L', 1), ('R', -1)):
        for top, limb in (('chest', FORE), ('hips', HIND)):
            at = [(x * m, y + (.030 if m > 0 and top == 'chest' and i > 3 else 0), z) for i, (_, x, y, z) in enumerate(limb)]
            for i, (name, *_) in enumerate(limb[:-1]): BONES[name + s] = (limb[i - 1][0] + s if i else top, at[i], at[i + 1])
    names = list(BONES); at = {b: i for i, b in enumerate(names)}; smooth = smoother(p, f)
    w = smooth(heat(p, f, BONES, ('jaw', 'lip', 'ear')), 4); x, y, z = p.T
    def give(b, t):
        nonlocal w
        w = w * (1 - t[:, None]) + np.eye(len(names))[at[b]] * t[:, None]
    give('head', step(-.325, -.365, y) * step(.13, .11, np.abs(x)))
    for s, m in (('L', 1), ('R', -1)): give('ear' + s, smooth((step(.036, .024, np.linalg.norm((p - (m * .072, -.350, .205)) * (1, .8, 1), axis=1)) * step(.170, .185, z))[:, None], 1)[:, 0])
    # All below the line between its lips is jaw, and its throat gives way.
    line = .074 + (y + .405) * math.tan(math.radians(24)); give('jaw', smooth((step(.004, -.004, z - line) * step(-.368, -.398, y) * step(.085, .070, np.abs(x)))[:, None], 1)[:, 0])
    w = four(w)
    # The black bottom of the hole behind its ribs goes in as far as a heart is thick.
    hole = step(-.125, -.085, y) * step(.105, .060, y) * step(-.01, .035, z) * step(.215, .180, z) * (x > .03); deep = hole * step(.112, .088, x) * .095; told('deeper', int((deep > .01).sum()), 'corners'); p = p - np.array([1, 0, 0]) * deep[:, None]
    turns = {'jaw': turn((1, 0, 0), -MOUTH)}; q, joints = posed(p, w, BONES, turns); move = np.array([0, -AHEAD / METRES, -FLOOR]); q = q + move; joints = {b: j + move for b, j in joints.items()}; low = q[:, 2].min(); told('lowest', round(low, 4)); q[:, 2] = np.maximum(q[:, 2], 0)
    eye, heart = np.array(EYE) + move, np.array(HEART) + move
    write('polar', q, f, uv, w, joints, BONES, pictures, METRES / 2.2, BRIGHT, more=lambda game: {'eye': game(eye).round(4).tolist(), 'heart': game(heart).round(4).tolist()})


if __name__ == '__main__': main()
