"""Brings The Attendant into the game as Brandon made him in Tripo3D: the man, what a bite makes of him, that with its chest open, and who slides out of it.

    blender --background --python art/tripo_attendant.py [-- man host body open]

Reads art/library/attendant/<part>/tripo/model.glb: closed skins with three pictures and no bones, standing with their arms out. Gives them the bones of
art/attendant.py, whose files it replaces, and shuts their mouths, since the game opens them from there. The open one is moved onto the joints of the
other big one, so that the game can put it in his place within a frame: `open` needs `body`, and `body` needs `man`, or the numbers `man` in its
file are missing, which say how to make a man of him again. Writes src/assets/models/attendant_<part>/. Two minutes for all four. Those made by
art/attendant.py are kept in art/library/attendant/hand-made/. Copying these three folders back, and taking attendant_open and attendant_host away, brings them back.
"""
import json, math, os, sys
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tripo_kit as kit
from tripo_kit import P, four, heat, load, posed, smoother, turn, write
from tripo import fewer, step, told

TALL = 1.8  # All four files are a unit tall. The game makes the big one larger.
ARM, LEG = ('clav', 'arm', 'fore', 'hand', 'grip', 'claw', None), ('thigh', 'calf', 'foot', None)
UP = dict(clav='chest', arm='clav', fore='arm', hand='fore', grip='hand', claw='grip', thigh='hips', calf='thigh', foot='calf')
# In the units of the file: across, back, up. Left side; where the depth is `None` it is the middle of what is there.
WHO = {
    'man': dict(
        middle=dict(hips=(.015, .515), spine=(.015, .580), chest=(.015, .660), neck=(.025, .835), head=(.010, .885), top=(.005, 1.0)), jaw=((-.020, .899), (-.055, .858)), lip=(-.066, .880), shut=3,
        arm=[(.020, None, .812), (.108, None, .822), (.193, None, .690), (.262, -.015, .559), (.298, -.029, .528), (.315, -.036, .506), (.313, -.042, .473)], leg=[(.062, None, .500), (.112, None, .281), (.162, .030, .068), (.180, -.080, .015)], size=1024),
    'host': dict(
        middle=dict(hips=(.020, .520), spine=(.020, .580), chest=(.020, .660), neck=(.030, .835), head=(.012, .890), top=(.005, 1.0)), jaw=((-.018, .902), (-.055, .860)), lip=(-.063, .885), shut=5,
        arm=[(.018, None, .815), (.103, None, .815), (.190, None, .683), (.262, None, .570), (.295, None, .539), (.315, None, .517), (.313, None, .480)], leg=[(.060, None, .500), (.106, None, .273), (.149, .025, .059), (.170, -.060, .012)], size=1024),
    'body': dict(
        middle=dict(hips=(.030, .510), spine=(.035, .580), chest=(.040, .670), neck=(.030, .850), head=(-.005, .900), top=(-.010, 1.0)), jaw=((-.027, .907), (-.062, .856)), lip=(-.060, .889), shut=30,
        arm=[(.040, None, .840), (.195, None, .845), (.318, None, .650), (.394, -.003, .487), (.436, -.020, .409), (.457, -.030, .364), (.433, -.042, .304)], leg=[(.080, None, .500), (.165, None, .275), (.200, .040, .076), (.225, -.100, .018)], many=60000, size=2048),
}
# Its head is farther ahead.
WHO['open'] = dict(WHO['body'], middle={**WHO['body']['middle'], 'neck': (.005, .850), 'head': (-.053, .900), 'top': (-.058, 1.0)}, jaw=((-.075, .907), (-.110, .856)), lip=(-.108, .889), shut=33)
HOLLOW = (0, .010, .690)


def bones(p, who):
    m = who['middle']; c = lambda b: (0, *m[b]); out = {'hips': (None, c('hips'), c('spine'))}
    for b, up, to in (('spine', 'hips', 'chest'), ('chest', 'spine', 'neck'), ('neck', 'chest', 'head'), ('head', 'neck', 'top')): out[b] = (up, c(b), c(to))
    out['jaw'] = ('head', (0, *who['jaw'][0]), (0, *who['jaw'][1]))
    for s, g in (('L', 1), ('R', -1)):
        for limb, spots in ((ARM, who['arm']), (LEG, who['leg'])):
            at = []
            for x, y, z in spots: near = p[np.hypot(p[:, 0] * g - x, p[:, 2] - z) < .022]; at.append((x * g, float(np.percentile(near[:, 1], (4, 96)).mean()) if y is None else y, z))
            if limb is ARM: at[0] = (at[0][0], at[1][1], at[0][2])
            for i, name in enumerate(limb[:-1]): up = UP[name]; out[name + s] = (up if up in ('chest', 'hips') else up + s, at[i], at[i + 1])
    return out


def thick(p, w, BONES):
    """How far the skin is from each bone."""
    out = {}
    for i, (b, (_, a, z)) in enumerate(BONES.items()): a, z = np.array(a), np.array(z); way = (z - a) / np.linalg.norm(z - a); q = p - a; out[b] = float((np.linalg.norm(q - (q @ way)[:, None] * way, axis=1) * w[:, i]).sum() / max(w[:, i].sum(), 1e-6))
    return out


def make(name):
    who = WHO[name]; p, f, uv, _, pictures, _ = load('attendant/' + name)
    if 'many' in who: p, f, uv = fewer(p, f, uv, who['many'])
    BONES = bones(p, who); names = list(BONES); at = {b: i for i, b in enumerate(names)}; smooth = smoother(p, f); w = smooth(heat(p, f, BONES, ('jaw',)), 3); x, y, z = p.T
    def give(b, t):
        nonlocal w
        w = w * (1 - t[:, None]) + np.eye(len(names))[at[b]] * t[:, None]
    hy, hz = who['jaw'][0]; ly, lz = who['lip']; cy, cz = who['jaw'][1]
    # Skull and cap in one, as far down as the line of his jaw.
    give('head', step(hz - .022, hz - .002, z + np.maximum(0, hy - y) * .9) * step(.085, .070, np.abs(x)) * step(hy + .085, hy + .065, y))
    # All below the line from the hinge to the corner of his mouth is jaw, and his throat gives way.
    line = lz + (y - ly) * (hz - lz) / (hy - ly); give('jaw', smooth((step(.003, -.003, z - line) * step(hy, hy - .012, y) * step(cz - .016, cz - .002, z) * step(.055, .045, np.abs(x)))[:, None], 1)[:, 0])
    for s, m in (('L', 1), ('R', -1)): give('foot' + s, step(.085, .050, z) * (x * m > 0))
    w = four(w); q, joints = posed(p, w, BONES, {'jaw': turn((1, 0, 0), -math.radians(who['shut']))}); tips = {b: np.array(t) for b, (_, _, t) in BONES.items()}
    if name == 'open':
        # Every joint to where it is in him before.
        _, old, tips, _ = DONE['body']; q = q + sum(w[:, [i]] * (old[b] - joints[b]) for i, b in enumerate(names)); joints = old
    else:
        low = np.array([0, 0, q[:, 2].min()]); q = q - low; joints = {b: j - low for b, j in joints.items()}; tips = {b: t - low for b, t in tips.items()}
    DONE[name] = (thick(p, w, BONES), joints, tips, BONES)
    kit.SIZE = who['size']; write('attendant_' + name, q, f, uv, w, joints, BONES, pictures, TALL, .62 if 'many' in who else .55, more=lambda game: {'own': True, **({'hollow': game(np.array(HOLLOW, float)).round(4).tolist()} if name == 'open' else {})}, tips=tips)
    if name == 'body' and 'man' in DONE: small()


def small():
    """Writes down where each bone of the man is, on the way the limbs of the big one point, and what undoes its growth."""
    (fat, big, _, B), (lean, man, _, _) = DONE['body'], DONE['man']; game = lambda v: np.array([v[0], v[2], -v[1]]) * TALL; out, spots = {}, {}
    for b, (up, a, z) in B.items():
        limb = b[:-1] in UP; go = np.array(big[b]) - big[up] if up else None
        spots[b] = man[b] if up is None else spots[up] + (go / np.linalg.norm(go) * np.linalg.norm(np.array(man[b]) - man[up]) if limb else np.array(man[b]) - man[up])
        way = game(np.array(z) - a); way /= np.linalg.norm(way); end = next((c for c, (u, _, _) in B.items() if u == b and c != 'jaw'), None)
        long = np.linalg.norm(np.array(man[end]) - man[b]) / np.linalg.norm(np.array(big[end]) - big[b]) if limb and end else None; k = float(np.clip(lean[b] / fat[b], .35, 1)); long = k if long is None else long
        out[b] = {'at': game(spots[b] - np.array([man['hips'][0], 0, 0])).round(5).tolist(), 'less': (np.eye(3) * k + np.outer(way, way) * (long - k)).round(5).ravel().tolist()}; told(b, 'thick', round(k, 2), 'long', round(float(long), 2))
    for s in 'LR':
        for b in ('grip', 'claw'): out[b + s]['less'] = out['hand' + s]['less']
    out['jaw']['less'] = out['head']['less']
    path = os.path.join(P.OUT, 'attendant_body', 'attendant_body.json'); data = json.load(open(path)); data['man'] = out; json.dump(data, open(path, 'w'))


DONE = {}
if __name__ == '__main__':
    only = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    for n in ('man', 'host', 'body', 'open'):
        if not only or n in only: make(n)
