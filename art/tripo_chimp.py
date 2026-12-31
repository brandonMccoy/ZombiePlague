"""Brings the zombie chimpanzee that Brandon made in Tripo3D into the game.

    blender --background --python art/tripo_chimp.py

Reads art/library/chimp/tripo/model.glb: one closed skin with three pictures and no bones, upright with its arms spread, palms ahead and
its mouth wide open. Gives it the bones of the chimp of art/zoo.py, whose files it replaces, turns its palms back, sets it down on its
knuckles and the soles of its feet, and shuts its mouth, since the game measures every turn from there. Writes src/assets/models/chimp/:
chimp.json, coat1.webp, relief.webp and glow.webp, which says where its eyes are. Some twenty seconds. The chimp made by art/zoo.py is kept in
art/library/chimp/hand-made/. Copying its files back (and removing glow.webp) brings it back.
"""
import math, os, sys
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from tripo_kit import four, heat, load, posed, smoother, turn, write
from tripo import shrunk, step, told

SCALE, BRIGHT, MOUTH, TWIST = 1.38, .36, math.radians(27), math.radians(155)
# In the units of the file, in which it stands 1 tall: across, back, up. Left side; `None` is measured.
MIDDLE = {
    'hips': (None, (0, .035, .440), (0, .035, .50)), 'spine': ('hips', (0, .035, .520), (0, .035, .59)), 'chest': ('spine', (0, .035, .610), (0, .035, .72)), 'neck': ('chest', (0, .030, .770), (0, .010, .83)),
    'head': ('neck', (0, .0, .850), (0, -.02, .95)), 'jaw': ('head', (0, -.030, .872), (0, -.10, .80)),
}
ARM = [('scap', 'chest', (.060, .745)), ('arm', 'scap', (.160, .745)), ('fore', 'arm', (.246, .572)), ('wrist', 'fore', (.325, .405)), ('fingers', 'wrist', (.322, .302)), ('curl', 'fingers', (.322, .276)), ('tips', 'curl', (.322, .252)), (None, None, (.322, .232))]
LEG = [('thigh', 'hips', (.090, .030, .430)), ('shin', 'thigh', (.125, .022, .290)), ('hock', 'shin', (.145, .062, .070)), ('toes', 'hock', (.155, -.045, .022)), (None, None, (.158, -.095, .015))]
# How far each part of its back leans ahead, and where its limbs point.
LEAN = {'hips': 46, 'spine': 53, 'chest': 58, 'neck': 38, 'head': 6}
POINT = {'scap': None, 'arm': (.04, .16, -1), 'fore': (-.02, -.14, -1), 'wrist': (0, -.04, -1)}
CURL = {'fingers': 38, 'curl': 80, 'tips': 118}
EYE = (.029, -.095, .924)


def onto(a, b):
    """The shortest turn that makes `a` point where `b` does."""
    a, b = (np.array(v, float) / np.linalg.norm(v) for v in (a, b)); c = np.cross(a, b); s = np.linalg.norm(c); return np.eye(3) if s < 1e-6 else turn(c / s, math.atan2(s, a @ b))


def main():
    p, f, uv, _, pictures, seen = load('chimp'); BONES = dict(MIDDLE)
    for s, m in (('L', 1), ('R', -1)):
        at = []
        for _, _, (x, z) in ARM: near = p[np.hypot(p[:, 0] * m - x, p[:, 2] - z) < .022]; at.append((x * m, float(np.percentile(near[:, 1], (4, 96)).mean()), z))
        at[0] = (at[0][0], at[1][1], at[0][2]); legs = [(x * m, y, z) for _, _, (x, y, z) in LEG]
        for limb, q in ((ARM, at), (LEG, legs)):
            for i, (name, up, _) in enumerate(limb[:-1]): BONES[name + s] = (up if up in ('chest', 'hips') else up + s, q[i], q[i + 1])
    names = list(BONES); at = {b: i for i, b in enumerate(names)}; smooth = smoother(p, f); w = smooth(heat(p, f, BONES, ('jaw', 'curl', 'tips')), 3); x, y, z = p.T
    def give(b, t):
        nonlocal w
        w = w * (1 - t[:, None]) + np.eye(len(names))[at[b]] * t[:, None]
    give('head', step(.835, .870, z - y * .30) * step(.16, .14, np.abs(x)))
    low = w[:, at['neck']] * step(.800, .765, z) * (y < .02); w[:, at['neck']] -= low; w[:, at['chest']] += low
    # All below the line between its lips goes with the jaw, and its throat gives way.
    ahead = -.055 - y; line = .852 - ahead * math.tan(math.radians(22))
    give('jaw', smooth((step(.006, -.006, z - line) * step(-.030, .012, ahead) * step(.755, .780, z + (-.060 - y) * 1.1) * step(.080, .062, np.abs(x)))[:, None], 1)[:, 0])
    # Turns its hands over, little by little down each arm, and rolls the fingers in. They end the further out the longer they are.
    turned = p.copy()
    for m in (1, -1):
        h, k = (np.array(BONES[b + ('L' if m > 0 else 'R')][1]) for b in ('wrist', 'fingers')); u = (k - h) / np.linalg.norm(k - h); d = p - h; far = np.linalg.norm(d, axis=1); aside = np.cross(u, (0, 1, 0)); aside /= np.linalg.norm(aside); c = d @ aside
        turned -= aside * (c * step(.045, .13, far) * .45 * (w[:, at[('wristL' if m > 0 else 'wristR')]] + w[:, at[('fingersL' if m > 0 else 'fingersR')]]))[:, None]
    joint = {b: [np.array(a), np.array(t)] for b, (_, a, t) in BONES.items()}
    for s, m in (('L', 1), ('R', -1)):
        a, e, h = (np.array(BONES[b + s][1]) for b in ('arm', 'fore', 'wrist')); own = [at[b + s] for b in ('arm', 'fore', 'wrist', 'fingers')]; mine = w[:, own].sum(1); u, v = (e - a) / np.linalg.norm(e - a), (h - e) / np.linalg.norm(h - e)
        t1, t2 = np.clip((p - a) @ u / np.linalg.norm(e - a), 0, 1), np.clip((p - e) @ v / np.linalg.norm(h - e), 0, 1)
        def about(q, base, axis, angle):
            d = q - base; c, k = np.cos(angle)[:, None], np.sin(angle)[:, None]; return base + d * c + np.cross(axis, d) * k + axis * (d @ axis)[:, None] * (1 - c)
        turned = about(turned, e, v, m * TWIST * .78 * t2 * mine); turned = about(turned, a, u, m * TWIST * .22 * t1 * mine)
        for b in ('wrist', 'fingers', 'curl', 'tips'):
            for i in (0, 1): joint[b + s][i] = about(about(joint[b + s][i][None], e, v, np.array([m * TWIST * .78])), a, u, np.array([m * TWIST * .22]))[0]
        joint['fore' + s][1] = joint['wrist' + s][0]
        far = np.linalg.norm(p - h, axis=1); hand = w[:, at['wrist' + s]] + w[:, at['fingers' + s]]; k = [step(c - .012, c + .012, far) for c in (.105, .130, .155)]
        for b, t in (('wrist', 1 - k[0]), ('fingers', k[0] * (1 - k[1])), ('curl', k[1] * (1 - k[2])), ('tips', k[2])): w[:, at[b + s]] = hand * t
    BONES = {b: (up, tuple(joint[b][0]), tuple(joint[b][1])) for b, (up, _, _) in BONES.items()}
    world = {b: turn((1, 0, 0), math.radians(a)) for b, a in LEAN.items()}; world['jaw'] = world['head'] @ turn((1, 0, 0), -MOUTH)
    for s, m in (('L', 1), ('R', -1)):
        world['scap' + s] = world['chest']
        for b in ('arm', 'fore', 'wrist'): _, a, t = BONES[b + s]; world[b + s] = onto(np.subtract(t, a), np.array(POINT[b]) * (m, 1, 1))
        for b, a in CURL.items(): world[b + s] = turn((1, 0, 0), math.radians(a)) @ world['wrist' + s]
        for b in ('thigh', 'shin', 'hock', 'toes'): world[b + s] = np.eye(3)
    turns = lambda: {b: (world[up].T if up else np.eye(3)) @ world[b] for b, (up, _, _) in BONES.items()}
    q, joints = posed(turned, w, BONES, turns()); floor = min(q[w[:, [at[b + s] for b in ('fingers', 'curl', 'tips')]].sum(1) > .5, 2].min() for s in 'LR')
    # Its knees bend until its soles are as low as its knuckles.
    for s, m in (('L', 1), ('R', -1)):
        hip = joints['thigh' + s]; a, b, c = (np.array(BONES[n + s][1]) for n in ('thigh', 'shin', 'hock')); goal = np.array([m * .125, hip[1] - .015, floor + c[2]]); r1, r2 = np.linalg.norm(b - a), np.linalg.norm(c - b); d = goal - hip; far = np.linalg.norm(d); d /= far
        out = np.array([m * .45, -1, 0]); out -= d * (out @ d); out /= np.linalg.norm(out); k = (r1 * r1 + far * far - r2 * r2) / (2 * far); knee = hip + d * k + out * math.sqrt(max(r1 * r1 - k * k, 0)); told('knee', s, round(math.degrees(math.acos((r1 * r1 + r2 * r2 - far * far) / (2 * r1 * r2)))))
        world['thigh' + s] = onto(b - a, knee - hip); world['shin' + s] = onto(c - b, goal - knee); world['hock' + s] = world['toes' + s] = turn((0, 0, 1), m * .12)
    q, joints = posed(turned, w, BONES, turns()); low = np.array([0, 0, q[:, 2].min()]); q = q - low; joints = {b: j - low for b, j in joints.items()}
    # Its eyes are the pale spots in its face.
    r = np.array([(a, b, 1 - a - b) for a in np.linspace(0, 1, 9) for b in np.linspace(0, 1 - a, 9)]); face = np.nonzero(np.linalg.norm(p[f].mean(1) - (0, EYE[1], EYE[2]), axis=1) < .08)[0]; spots = np.einsum('rk,fkc->frc', r, p[f[face]]).reshape(-1, 3); t = np.einsum('rk,fkc->frc', r, uv[face]).reshape(-1, 2); c = seen(t); glow = np.zeros((512, 512, 3), np.float32)
    for m in (1, -1):
        mine = (np.hypot(spots[:, 0] - EYE[0] * m, spots[:, 2] - EYE[2]) < .012) & (c.min(1) > .5); told('eye', np.round(np.median(spots[mine], 0), 3), int(mine.sum())); i = np.clip((t[mine] * 512).astype(int), 0, 511); glow[i[:, 1], i[:, 0]] = 1
    for _ in range(2): glow = np.maximum.reduce([glow, *[np.roll(glow, k, a) for k in (1, -1) for a in (0, 1)]])
    glow = (np.repeat(np.repeat(glow, 2, 0), 2, 1) * step(.40, .85, shrunk(pictures[0], 1024).min(2))[..., None]) ** 1.5
    # The game moves its fingers as one.
    for s in 'LR':
        for b in ('curl', 'tips'): w[:, at['fingers' + s]] += w[:, at[b + s]]
    keep = [b for b in names if b[:4] not in ('curl', 'tips')]; w = four(w[:, [at[b] for b in keep]]); write('chimp', q, f, uv, w, joints, {b: BONES[b] for b in keep}, pictures, SCALE, BRIGHT, glow=glow)


if __name__ == '__main__': main()
