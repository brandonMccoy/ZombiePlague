"""Brings the trucker that Brandon made in Tripo3D into the game, and cuts off his eight extra arms so that he can tear them off and throw them.

    blender --background --python art/tripo_hauler.py [-- parts]

Reads art/library/hauler/tripo/model.glb: one closed skin with three pictures and no bones. Every extra arm comes off, the stump on him is raw flesh,
and three of the arms are laid out straight as the limbs that grow all over him in the fight. Writes src/assets/models/hauler_body/, hauler_arm/,
hauler_gaunt/ and hauler_leg/, all of them arms now. The word `parts` stops after the cut and saves tripo/parts.blend to look at it.
The one made by art/hauler.py is kept in art/library/hauler/hand-made/. Copying its four folders back brings him back.
"""
import math, os, sys
import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tripo_kit as K
from dog import noise
from tripo import fewer, step, told
from tripo_gore import along, alone, carried, fill, flood, loops, roomy, split
from tripo_kit import HERE, four, heat, load, smoother, write

SCALE, BRIGHT, LONG = 1.8, .60, .68
A = lambda *v: np.array(v, float)
# To his left, back, up, in the units of the file. The extra arms: where the cut goes, elbow, wrist, fingertips, how thick a part of the skin the cut may go through.
ARMS = {
    'hump': (A(-.165, .020, .845), A(-.245, .017, .838), A(-.265, -.060, .915), A(-.190, -.170, .980)),
    'top': (A(.158, .040, .875), A(.220, .034, .935), A(.300, -.010, .890), A(.310, -.015, .770)),
    'gut': (A(-.118, -.050, .632), A(-.190, -.090, .612), A(-.210, -.135, .530), A(-.205, -.155, .460)),
    'rib': (A(.112, -.040, .592), A(.155, -.070, .572), A(.190, -.095, .525), A(.195, -.095, .465)),
    'neck': (A(-.118, .112, .622), A(-.175, .118, .580), A(-.220, .147, .510), A(-.210, .150, .460)),
    'back': (A(.092, .110, .620), A(.140, .118, .585), A(.197, .147, .535), A(.190, .150, .460)),
    'hip': (A(.040, -.080, .500), A(.055, -.107, .450), A(.000, -.138, .345), A(-.010, -.140, .255)),
    'thigh': (A(.036, .100, .440), A(.030, .125, .390), A(-.008, .150, .330), A(-.020, .165, .265)),
}
# What hangs there when the fight begins, on which bone, and which of the arms laid out straight that is.
GROWN = {'hump': ('clavR', 'leg'), 'top': ('clavL', 'arm'), 'gut': ('spine', 'arm'), 'rib': ('spine', 'gaunt'), 'neck': ('spine', 'gaunt'), 'back': ('spine', 'leg'), 'hip': ('hips', 'gaunt'), 'thigh': ('hips', 'arm')}
THICK = {'hump': .062, 'top': .075, 'gut': .06, 'rib': .05, 'neck': .06, 'back': .045, 'hip': .07, 'thigh': .043}
LIMBS = {'arm': 'top', 'gaunt': 'hip', 'leg': 'hump'}
BONES = {
    'hips': (None, (0, .015, .510), (0, .015, .575)), 'spine': ('hips', (0, .015, .575), (0, .015, .655)), 'chest': ('spine', (0, .015, .655), (0, .015, .74)), 'neck': ('chest', (0, .010, .835), (0, -.015, .880)),
    'head': ('neck', (0, -.015, .880), (0, -.015, .995)), 'jaw': ('head', (0, -.018, .889), (0, -.075, .845)),
}
for S, m in (('L', 1), ('R', -1)):
    BONES |= {'clav' + S: ('chest', (.025 * m, .020, .805), (.125 * m, .030, .790)), 'arm' + S: ('clav' + S, (.125 * m, .030, .790), (.215 * m, .042, .645)), 'fore' + S: ('arm' + S, (.215 * m, .042, .645), (.283 * m, .025, .535)),
              'hand' + S: ('fore' + S, (.283 * m, .025, .535), (.302 * m, .015, .490)), 'grip' + S: ('hand' + S, (.302 * m, .015, .490), (.315 * m, .010, .425)),
              'thigh' + S: ('hips', (.072 * m, .020, .490), (.112 * m, .015, .300)), 'calf' + S: ('thigh' + S, (.112 * m, .015, .300), (.146 * m, .035, .085)), 'foot' + S: ('calf' + S, (.146 * m, .035, .085), (.152 * m, -.065, .020))}
# Where acid runs out of him: a spot in front of or behind a wound of his, and the bone under it.
HOLES = [('chest', -.012, .740, -1), ('spine', .022, .592, -1), ('spine', .100, .672, -1), ('chest', -.026, .795, 1), ('spine', -.022, .690, 1), ('spine', -.088, .672, -1), ('calfL', .108, .292, -1)]


def stump(p, f, uv, w, loop, way, size):
    """Closes one cut with a lump of raw flesh."""
    c = p[loop].mean(0); wide = np.linalg.norm(p[loop] - c, axis=1).mean()
    def ring(t, rim): q = c + (rim - c) * (1 - t) ** .75 + way * wide * size * math.sin(t * math.pi / 2); g = (q * 60).astype(np.float32); return q + (np.stack([noise(g), noise(g + 5), noise(g + 11)], 1) - .5) * wide * .35 * (1 - t) if t < 1 else q
    return fill(p, f, uv, w, loop, ring, 5, .5)


def laid(p, f, uv, line):
    """One arm laid out along z, its elbow bending to y. Also its joints and how much each of the four parts of it moves a corner."""
    dirs = [b - a for a, b in zip(line, line[1:])]; dirs = [d / np.linalg.norm(d) for d in dirs]; z = dirs[0]; y = dirs[1] - z * (dirs[1] @ z); y /= np.linalg.norm(y); R = [np.stack([np.cross(y, z), y, z])]
    for d in dirs[1:]:
        v = R[-1] @ d; axis = np.cross(v, (0, 0, 1)); s = np.linalg.norm(axis); R.append((K.turn(axis / s, math.atan2(s, v[2])) if s > 1e-6 else np.eye(3)) @ R[-1])
    long = [np.linalg.norm(b - a) for a, b in zip(line, line[1:])]; stops = [0, long[0], long[0] + long[1]]
    # Past a joint is what lies beyond the plane that halves its angle.
    past = [step(-.016, .016, (p - c) @ ((a + b) / np.linalg.norm(a + b))) * (np.linalg.norm(p - line[i], axis=1) > .0) for i, (a, b, c) in enumerate(zip(dirs, dirs[1:], line[1:]))]; past[1] = np.minimum(past[1], step(long[1] * .3, long[1] * .7, (p - line[1]) @ dirs[1]))
    past[0] = np.maximum(past[0], past[1]); share = np.stack([1 - past[0], past[0] - past[1], past[1]], 1); q = sum(share[:, [i]] * ((p - line[i]) @ R[i].T + (0, 0, stops[i])) for i in range(3))
    k = LONG / (q[:, 2].max() * SCALE); mid = stops[2] + long[2] * .48; grip = step(mid - .012, mid + .012, q[:, 2]) * share[:, 2]; w = np.stack([share[:, 0], share[:, 1], share[:, 2] - grip, grip], 1)
    return q * k, w, [v * k for v in (*stops, mid)], 1 / k


def main():
    p, f, uv, _, pictures, _ = load('hauler'); pictures, uv = roomy(pictures, uv); lines = {n: list(v) for n, v in ARMS.items()}; off = {}
    for n, line in lines.items():
        way = line[1] - line[0]; way /= np.linalg.norm(way); p, f, uv = split(p, f, uv, lambda q: (np.linalg.norm(q - line[0], axis=1) < .085) & (np.abs((q - line[0]) @ way) < .03), line[0], way)
        m = p[f].mean(1); ok = ((m - line[0]) @ way > 0) & ((along(m, line[:3]) < THICK[n]) | (along(m, line[2:]) < .10)); start = np.where(ok, np.linalg.norm(m - line[3], axis=1), 9).argmin(); own = flood(f, ok, start)
        used, g = alone(f[own]); rims = [l for l in loops(g)]; far = [float(np.abs((p[used][l] - line[0]) @ way).max().round(4)) for l in rims]; told(n, int(own.sum()), 'triangles, rims', [(len(l), a) for l, a in zip(rims, far)], 'reaches', p[used].min(0).round(2), p[used].max(0).round(2))
        off[n] = (p[used], g, uv[own], way); f, uv = f[~own], uv[~own]
    # Drops of blood that hung from an arm would stay in the air.
    left = np.ones(len(f), bool)
    while left.any():
        i = np.nonzero(left)[0][0]; own = flood(f, np.ones(len(f), bool), i) if left.all() else flood(f, left, i); left &= ~own
        if own.sum() < 3000: told('loose', int(own.sum()), p[f[own]].reshape(-1, 3).mean(0).round(2)); f, uv, left = f[~own], uv[~own], left[~own]
    used, f = alone(f); p = p[used]
    if 'parts' in sys.argv:
        mat = bpy.data.materials[0]
        for name, (q, g, u) in {'man': (p, f, uv), **{n: v[:3] for n, v in off.items()}}.items(): m = bpy.data.meshes.new(name); m.from_pydata(q.tolist(), [], g.tolist()); m.uv_layers.new().data.foreach_set('uv', (u / (7 / 8)).astype(np.float32).ravel()); m.materials.append(mat); o = bpy.data.objects.new(name, m); bpy.context.scene.collection.objects.link(o); o.location.y = 0 if name == 'man' else 3
        [bpy.data.objects.remove(o) for o in list(bpy.data.objects) if o.name not in off and o.name != 'man']; return bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, 'library', 'hauler', 'tripo', 'parts.blend'))
    sizes, full, K.SIZE = {}, K.SIZE, 64   # The game draws the limbs with the pictures of the body.
    for kind, n in LIMBS.items():
        q, g, u, way = off[n]; q, g, u = fewer(q, g, u, 4600) if len(g) > 4600 else (q, g, u)
        w = np.zeros((len(q), 1))
        for l in loops(g): q, g, u, w = stump(q, g, u, w, l, -way, .5)
        q, w, stops, sizes[kind] = laid(q, g, u, lines[n])
        limb('hauler_' + kind, q, g, u, w, stops, pictures)
    K.SIZE = full; names = list(BONES); at = {b: i for i, b in enumerate(names)}; w = np.zeros((len(p), 1)); rims = loops(f, 6); told('stumps', [len(l) for l in rims])
    skin = len(p), len(f); near = {n: min(rims, key=lambda l: np.linalg.norm(p[l].mean(0) - line[0])) for n, line in lines.items()}; ways = {n: v[3] for n, v in off.items()}
    for l in rims: n = min(lines, key=lambda n: np.linalg.norm(p[l].mean(0) - lines[n][0])); p, f, uv, w = stump(p, f, uv, w, l, ways[n], .45)
    q, g, _ = fewer(p, f, uv, 26000); q, first, back = np.unique(np.round(q, 6), axis=0, return_index=True, return_inverse=True); g = back.reshape(-1)[g]; g = g[(g[:, 0] != g[:, 1]) & (g[:, 1] != g[:, 2]) & (g[:, 0] != g[:, 2])]; w = carried(q, smoother(q, g)(heat(q, g, BONES, ('jaw',)), 4), p); x, y, z = p.T
    def give(b, t): nonlocal w; w = w * (1 - t[:, None]) + np.eye(len(names))[at[b]] * t[:, None]
    give('head', np.maximum(step(.850, .872, z + y * .2), step(.836, .850, z) * step(-.030, -.045, y)) * step(.115, .095, np.abs(x)))
    give('jaw', step(.0012, -.0012, z - (.8690 + np.maximum(0, y + .070) * .38)) * step(-.016, -.026, y) * step(.830, .838, z - np.maximum(0, y + .055) * .5) * step(.056, .048, np.abs(x)))
    for s, m in (('L', 1), ('R', -1)): give('foot' + s, step(.100, .070, z) * (x * m > 0))
    w = four(w); normal = np.zeros_like(p); a = np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]]); [np.add.at(normal, f[:, j], a) for j in range(3)]; normal = smoother(p, f)(normal, 6); normal /= np.maximum(np.linalg.norm(normal, axis=1, keepdims=True), 1e-12)
    way_ = lambda v: [round(float(v[0]), 4), round(float(v[2]), 4), round(float(-v[1]), 4)]
    def more(game):
        put = lambda v: game(np.asarray(v, float)).round(4).tolist(); holes = []
        for b, hx, hz, side in HOLES: own = np.hypot(x - hx, z - hz) < .012; i = np.nonzero(own)[0][(y[own] * side).argmax()]; holes.append({'bone': b, 'at': put(p[i]), 'way': way_(A(hx * 1.5, side, .05))})
        # Spots all over him where more of them may come out, none too near another.
        rng = np.random.default_rng(5); sites = []; taken = []
        for i in rng.permutation(skin[0]):
            b = names[w[i].argmax()]
            if b in ('jaw', 'head', 'footL', 'footR', 'handL', 'handR', 'gripL', 'gripR') or z[i] < .14 or any(np.linalg.norm(p[i] - t) < .052 for t in taken) or any(np.linalg.norm(p[i] - line[0]) < .05 for line in lines.values()): continue
            axis = np.array(BONES[b][1]); out = p[i] - axis
            if normal[i] @ out < .3 * np.linalg.norm(out): continue
            taken.append(p[i]); sites.append({'bone': b, 'at': put(p[i] - normal[i] * .012), 'way': way_(normal[i])})
            if len(sites) == 90: break
        told('sites', len(sites)); return {'own': True, 'open': .12, 'holes': holes, 'sites': sites, 'grown': [{'name': n, 'bone': b, 'at': put(lines[n][0] - ways[n] * .010), 'way': way_(ways[n]), 'kind': kind, 'size': round(float(sizes[kind]) * (1 if LIMBS[kind] == n else np.linalg.norm(np.diff(lines[n], axis=0), axis=1).sum() / np.linalg.norm(np.diff(lines[LIMBS[kind]], axis=0), axis=1).sum()), 3)} for n, (b, kind) in GROWN.items()]}
    write('hauler_body', p, f, uv, w, {b: np.array(a) for b, (_, a, _) in BONES.items()}, BONES, pictures, SCALE, BRIGHT, more=more, tips={b: np.array(t) for b, (_, _, t) in BONES.items()})


def limb(name, q, g, u, w, stops, pictures):
    """write() turns what it gets to its left, up, ahead; a limb is that way already."""
    B = {b: (up, 0, 0) for b, up in (('up', None), ('fore', 'up'), ('hand', 'fore'), ('grip', 'hand'))}; back = lambda v: np.stack([v[..., 0], -v[..., 2], v[..., 1]], -1)
    write(name, back(q), g, u, w, {b: back(A(0, 0, s)) for b, s in zip(B, stops)}, B, pictures, SCALE, BRIGHT, more=lambda game: {'own': True}, limb=True)


if __name__ == '__main__': main()
