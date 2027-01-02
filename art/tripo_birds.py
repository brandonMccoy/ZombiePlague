"""Brings the vulture and the penguin that Brandon made in Tripo3D into the game.

    blender --background --python art/tripo_birds.py -- vulture penguin

Reads art/library/<name>/tripo/model.glb: one closed skin with three pictures and no bones. Gives them the bones of the birds of art/zoo.py,
whose files they replace. The vulture stands upright with its wings spread: it is laid flat as it flies, with its head up and its legs below
it. The penguin's flippers are laid to its sides, and the loose bones and the drops of blood round its feet are left out, since they would
slide along with it. Both beaks are shut, since the game measures every turn from there. Writes src/assets/models/<name>/: <name>.json,
coat1.webp, relief.webp and glow.webp, which says where its eyes are. Some twenty seconds each. The birds made by art/zoo.py are kept in
art/library/<name>/hand-made/. Copying their files back, and removing glow.webp, brings them back.
"""
import math, os, sys
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from tripo_kit import four, heat, load, posed, smoother, turn, write
from tripo import shrunk, step, told
from tripo_chimp import onto

ACROSS = (1, 0, 0)
# In the units of the file: across, back, up. Where each bone turns and where it ends, of its left side.
VULTURE = {
    'hips': (None, (0, .050, .250), (0, .050, .20)), 'chest': ('hips', (0, .040, .315), (0, .040, .40)), 'neck1': ('chest', (0, .030, .425), (0, .022, .465)), 'neck2': ('neck1', (0, .022, .468), (0, .012, .505)),
    'head': ('neck2', (0, .010, .515), (0, -.05, .535)), 'jaw': ('head', (0, -.018, .515), (0, -.068, .480)), 'tail': ('hips', (0, .070, .205), (0, .080, .12)),
}
WING = {'arm': ('chest', (.075, .040, .400), (.140, .040, .415)), 'fore': ('arm', (.140, .040, .415), (.230, .040, .425)), 'hand': ('fore', (.230, .040, .425), (.400, .045, .350))}
CLAW = {'thigh': ('hips', (.050, .030, .250), (.057, .008, .200)), 'shin': ('thigh', (.057, .008, .200), (.064, .045, .145)), 'foot': ('shin', (.064, .045, .145), (.070, .005, .055)), 'toes': ('foot', (.070, .003, .050), (.078, -.045, .035))}
PENGUIN = {
    'hips': (None, (0, 0, .270), (0, 0, .20)), 'chest': ('hips', (0, 0, .450), (0, 0, .60)), 'neck': ('chest', (0, .010, .710), (0, .0, .80)), 'head': ('neck', (0, -.010, .845), (0, -.03, .95)),
    'jaw': ('head', (0, -.085, .835), (0, -.170, .730)), 'tail': ('hips', (0, .075, .170), (0, .100, .07)),
}
FLIPPER = {'arm': ('chest', (.135, .020, .655), (.300, .100, .560)), 'fore': ('arm', (.300, .100, .560), (.460, .190, .370))}
PAW = {'foot': ('hips', (.115, .005, .125), (.160, -.140, .05))}


def both(one, *sides):
    out = dict(one)
    for part in sides:
        for s, m in (('L', 1), ('R', -1)):
            for b, (up, a, t) in part.items(): out[b + s] = (up if up in one else up + s, (a[0] * m, *a[1:]), (t[0] * m, *t[1:]))
    return out


def eyes(p, f, uv, pictures, seen, spots, white, wide):
    """A picture of where its eyes shine: the pale spots near `spots`, each of them (aside, back, up)."""
    r = np.array([(a, b, 1 - a - b) for a in np.linspace(0, 1, 12) for b in np.linspace(0, 1 - a, 12)]); glow = np.zeros((512, 512, 3), np.float32)
    for m in (1, -1):
        at = np.array(spots) * (m, 1, 1); face = np.nonzero(np.linalg.norm(p[f].mean(1) - at, axis=1) < .04)[0]; q = np.einsum('rk,fkc->frc', r, p[f[face]]).reshape(-1, 3); t = np.einsum('rk,fkc->frc', r, uv[face]).reshape(-1, 2)
        mine = (np.linalg.norm(q - at, axis=1) < wide) & (seen(t).min(1) > white); told('eye', np.round(np.median(q[mine], 0), 3) if mine.any() else None, int(mine.sum())); i = np.clip((t[mine] * 512).astype(int), 0, 511); glow[i[:, 1], i[:, 0]] = 1
    for _ in range(2): glow = np.maximum.reduce([glow, *[np.roll(glow, k, a) for k in (1, -1) for a in (0, 1)]])
    return (np.repeat(np.repeat(glow, 2, 0), 2, 1) * step(white - .1, min(.95, white * 1.45), shrunk(pictures[0], 1024).min(2))[..., None]) ** 1.5


def pieces(n, f):
    """Which piece of the skin each corner belongs to."""
    who = np.arange(n)
    while True:
        low = np.minimum.reduce([who[f[:, j]] for j in range(3)]); new = who.copy(); [np.minimum.at(new, f[:, j], low) for j in range(3)]; new = new[new]
        if (new == who).all(): return who
        who = new


def vulture():
    p, f, uv, _, pictures, seen = load('vulture'); BONES = both(VULTURE, WING, CLAW); names = list(BONES); at = {b: i for i, b in enumerate(names)}; smooth = smoother(p, f); x, y, z = p.T; far = np.abs(x); one = np.eye(len(names))
    w = smooth(heat(p, f, BONES, ('jaw', 'arm', 'fore', 'hand')), 3); ahead = -.030 - y
    def give(b, t):
        nonlocal w
        w = w * (1 - t[:, None]) + one[at[b]] * t[:, None]
    give('head', step(.495, .520, z + y * .3) * step(.06, .05, far)); give('jaw', smooth((step(.003, -.003, z - (.512 - ahead * .41)) * step(-.008, .012, ahead) * step(.465, .472, z) * step(.04, .03, far))[:, None], 1)[:, 0])
    # A feather moves with the part of the wing it grows from, and these lie side by side.
    wing = step(.072, .098, far) * step(-.008, .008, z - .200 + step(.10, .13, far) * .04); lean = (.43 - z) * .30
    for s, m in (('L', 1), ('R', -1)):
        mine = wing * (x * m > 0); give('arm' + s, mine); give('fore' + s, mine * step(.120, .165, far)); give('hand' + s, mine * step(.215, .270, far - lean))
    w = four(smooth(w, 2)); world = {'hips': 90, 'chest': 90, 'tail': 90, 'neck1': 52, 'neck2': 38, 'head': 4, 'jaw': -22}; world |= {b + s: 90 if b in WING else 0 for b in (*WING, *CLAW) for s in 'LR'}
    lie = lambda b: turn(ACROSS, math.radians(world[b])); glow = eyes(p, f, uv, pictures, seen, (.018, -.042, .539), .5, .008)
    p, joints = posed(p, w, BONES, {b: (lie(up).T if up else np.eye(3)) @ lie(b) for b, (up, _, _) in BONES.items()}); write('vulture', p, f, uv, w, joints, BONES, pictures, 1.9, .50, glow=glow)


def penguin():
    p, f, uv, _, pictures, seen = load('penguin'); who = pieces(len(p), f); sizes = {k: int((who == k).sum()) for k in np.unique(who)}; main_ = max(sizes, key=sizes.get); gone = [k for k in sizes if k != main_ and p[who == k, 2].max() < .09]; told('pieces', len(sizes), 'left out', len(gone)); keep = ~np.isin(who[f[:, 0]], gone); f, uv = f[keep], uv[keep]
    low = (np.abs(p[f][:, :, 0]).min(1) > .262) & (p[f][:, :, 2].max(1) < .075); f, uv = f[~low], uv[~low]
    used, back = np.unique(f, return_inverse=True); p = p[used]; f = back.reshape(-1, 3); p[:, 2] = np.maximum(p[:, 2], .032)
    BONES = both(PENGUIN, FLIPPER, PAW); names = list(BONES); at = {b: i for i, b in enumerate(names)}; smooth = smoother(p, f); x, y, z = p.T; far = np.abs(x); one = np.eye(len(names)); w = smooth(heat(p, f, BONES, ('jaw', 'arm', 'fore')), 3)
    def give(b, t):
        nonlocal w
        w = w * (1 - t[:, None]) + one[at[b]] * t[:, None]
    give('head', np.maximum(step(.800, .850, z), step(-.105, -.120, y) * step(.70, .705, z) * step(.05, .04, far) * step(.0, .02, z - .69)))
    beak = np.array([0, -.100, .815]); way = np.array([0, -.080, -.100]); long = np.linalg.norm(way); way /= long; d = p - beak; near = np.linalg.norm(d - np.clip(d @ way, 0, long)[:, None] * way, axis=1)
    give('jaw', smooth((step(.044, .036, near) * step(.004, -.004, z - (.830 + (y + .11) * .6)) * step(-.108, -.118, y))[:, None], 1)[:, 0])
    # The flippers begin where they leave its side.
    for s, m in (('L', 1), ('R', -1)):
        a, e, t = (np.array(v) for v in (BONES['arm' + s][1], BONES['fore' + s][1], BONES['fore' + s][2])); u = (t - a) / np.linalg.norm(t - a); k = (p - a) @ u; out = far - (.165 + np.maximum(0, .60 - z) * .10)
        mine = step(-.015, .050, out) * step(.33, .36, z + step(.20, .26, far) * .2) * (x * m > 0); give('arm' + s, mine); give('fore' + s, mine * step(.13, .24, k))
    w = four(smooth(w, 2)); glow = eyes(p, f, uv, pictures, seen, (.040, -.120, .895), .62, .016); turns = {'jaw': turn(ACROSS, -math.radians(29))}
    for s, m in (('L', 1), ('R', -1)):
        arm, fore = (np.subtract(BONES[b + s][2], BONES[b + s][1]) for b in ('arm', 'fore')); up = onto(arm, (m * .42, .16, -1)); turns['arm' + s] = up; turns['fore' + s] = up.T @ onto(fore, (m * .05, .10, -1))
    p, joints = posed(p, w, BONES, turns); write('penguin', p, f, uv, w, joints, BONES, pictures, .98, .58, glow=glow)


if __name__ == '__main__':
    for n in [a for a in sys.argv[sys.argv.index('--') + 1:] if a in ('vulture', 'penguin')] if '--' in sys.argv else ('vulture', 'penguin'): globals()[n]()
