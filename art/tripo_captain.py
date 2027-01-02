"""Brings the Captain that Brandon made in Tripo3D into the game, with his anchor, his foghorn and his lantern.

    blender --background --python art/tripo_captain.py [-- body shell net anchor horn lantern]

Reads art/library/captain/tripo/model.glb and the same in captain_anchor/, captain_horn/ and captain_lantern/: each one closed
skin with three pictures. He gets the bones of art/captain.py, and his mouth is shut, because the game opens it from there. Anchor, foghorn and lantern
become pieces of their own, anchor and lantern with their ring at the origin, the foghorn with the foot of its bracket there. `net` lays the net of art/captain.py over
him, out of art/library/captain/hand-made/, where the older model is kept. Writes src/assets/models/captain_body/, _shell/, _net/, _anchor/, _horn/ and
_lantern/.
"""
import base64, heapq, json, math, os, shutil, sys
import bpy
import numpy as np
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import people as P
import tripo_kit as K
from tripo import fewer, step, told

SCALE, BRIGHT, SHUT = 1.92, .48, -.19
OLD = os.path.join(K.HERE, 'library', 'captain', 'hand-made')
# In the units of the file: to his left, back, up, its middle at 0.
BONES = {
    'hips': (None, (0, .020, .020), (0, .020, .060)), 'spine': ('hips', (0, .020, .065), (0, .020, .125)), 'chest': ('spine', (0, .020, .130), (0, .020, .300)), 'neck': ('chest', (0, .030, .345), (0, .012, .382)),
    'head': ('neck', (0, .010, .385), (0, .0, .480)), 'jaw': ('head', (0, -.030, .384), (0, -.090, .345)), 'beard': ('jaw', (0, -.082, .338), (0, -.102, .268)),
}
LIMBS = [('clav', 'chest', (.030, .005, .335)), ('arm', 'clav', (.165, .004, .325)), ('fore', 'arm', (.240, .004, .185)), ('hand', 'fore', (.310, -.022, .040)), ('grip', 'hand', (.345, -.036, -.030)), ('claw', 'grip', (.365, -.038, -.075)), (None, None, (.370, -.030, -.108)),
         ('thigh', 'hips', (.075, .020, .020)), ('calf', 'thigh', (.125, .008, -.215)), ('foot', 'calf', (.152, .032, -.430)), (None, None, (.165, -.050, -.465)), ('tail', 'hips', (.075, .080, .000)), ('skirt', 'tail', (.085, .098, -.075)), (None, None, (.090, .108, -.146))]
for s, m in (('L', 1), ('R', -1)):
    for (name, up, at), (_, _, end) in zip(LIMBS, LIMBS[1:]):
        if name: BONES[name + s] = (up if up in ('chest', 'hips') else up + s, (at[0] * m, *at[1:]), (end[0] * m, *end[1:]))
NAMES = list(BONES); AT = {b: i for i, b in enumerate(NAMES)}
game = lambda q: np.stack([q[..., 0], q[..., 2], -q[..., 1]], -1) * SCALE   # Add what `low` is to the height.


def parted(p, f, c, near, one, other):
    """Which of these triangles belong to `one` and which to `other`. Both grow from places that are surely theirs, and creases and changes of colour hold them up."""
    mid = p[f].mean(1); n = np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]]); n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12); red = c[:, 0] / np.maximum(c[:, 2], .03); edge = {}
    for t in np.nonzero(near)[0]:
        a = f[t].tolist()
        for i in range(3): edge.setdefault((min(a[i], a[i - 1]), max(a[i], a[i - 1])), []).append(int(t))
    beside = {}
    for ts in edge.values():
        if len(ts) != 2: continue
        a, b = ts; way = mid[b] - mid[a]; far = np.linalg.norm(way); fold = float((n[a] - n[b]) @ way) / max(far, 1e-9); cost = far * 20 + 6 * max(0., fold - .15) + 2 * abs(math.log(red[a] / red[b])) + np.abs(c[a] - c[b]).sum(); beside.setdefault(a, []).append((b, cost)); beside.setdefault(b, []).append((a, cost))
    best, own = np.full(len(f), 1e9), np.zeros(len(f), bool); heap = [(0., int(i), bool(one[i])) for i in np.nonzero(near & (one | other))[0]]
    for _, i, k in heap: best[i] = 0; own[i] = k
    while heap:
        d, i, _ = heapq.heappop(heap)
        if d > best[i]: continue
        for j, cost in beside.get(i, ()):
            if d + cost < best[j]: best[j] = d + cost; own[j] = own[i]; heapq.heappush(heap, (d + cost, j, True))
    return own


def body():
    p, f, uv, tone, pictures, seen = K.load('captain', -math.pi / 2); x, y, z = p.T; mid = p[f].mean(1); mx, my, mz = mid.T; c = np.mean([seen(uv.mean(1) * .5 + uv[:, j] * .5) for j in range(3)], 0); smooth = K.smoother(p, f)
    oilskin = (c[:, 0] > 1.5 * c[:, 2]) & (c[:, 1] > 1.15 * c[:, 2]) & (c[:, 0] > .15)
    def corners(own): s, n = np.zeros(len(p)), np.zeros(len(p)); [(np.add.at(s, f[:, j], own), np.add.at(n, f[:, j], 1)) for j in range(3)]; return s / np.maximum(n, 1)
    skull = parted(p, f, c, (mz > .22) & (np.abs(mx) < .14), (mz > .45) | (np.abs(mx) < .035) & (my < -.07) & (mz > .37) | (np.abs(mx) < .03) & (my < -.09) & (mz > .285), (mz < .245) & (np.abs(mx) < .06) | oilskin & ((np.abs(mx) > .07) | (my > .06)) & (mz < .44))
    coat = parted(p, f, c, (mz > -.20) & (mz < .06) & (np.abs(mx) < .235), oilskin, (mz < -.165) | (np.abs(mx) < .05) & (my < -.03) & (mz > -.06)); told('head', int(skull.sum()), 'coat', int(coat.sum()), 'triangles')
    skull, coat = corners(skull), corners(coat); w = K.heat(p, f, BONES, ('jaw', 'beard', 'tail', 'skirt')); told('each bone', {b: round(float(v)) for b, v in zip(NAMES, w.sum(0))}); w = smooth(w, 6)
    def give(b, t): nonlocal w; w = w * (1 - t[:, None]) + np.eye(len(NAMES))[AT[b]] * t[:, None]
    # Nothing under his coat may pull at it: its lower part hangs from his thighs, and behind from the two halves of its own.
    for s, m in (('L', 1), ('R', -1)): w[:, AT['thigh' + s]] += w[:, AT['calf' + s]] * (coat > .5); w[:, AT['calf' + s]] *= coat <= .5
    split = step(-.022, .022, x) * step(-.115, -.085, z) + (x > 0) * (1 - step(-.115, -.085, z)); back = coat * step(-.01, .07, y) * step(.02, -.09, z) * .62; hem = step(-.055, -.115, z)
    for s, side in (('L', split), ('R', 1 - split)): share = back * side / np.maximum(1 - back * (1 - side) * (s == 'R'), 1e-6); give('tail' + s, share * (1 - hem)); give('skirt' + s, back * side * hem / np.maximum(1 - share * (1 - hem), 1e-6))
    # His skull with cap and hair, down into his collar. The beard goes with the jaw above and swings by itself below.
    bald = smooth(skull[:, None], 2)[:, 0]; give('head', bald * step(.325, .345, z + np.maximum(0, -.03 - y) * .9)); give('chest', (1 - bald) * step(.33, .36, z) * (np.abs(x) < .14))
    _, hy, hz = BONES['jaw'][1]; ahead = hy - y; lip = .366 + .012 * step(.045, .0, ahead); under = step(.004, -.004, z - lip) * step(.002, .026, ahead); jaw = smooth((bald * under)[:, None], 2)[:, 0]; give('jaw', jaw)
    hangs = bald * step(.335, .290, z) * step(.02, -.03, y); give('beard', smooth(hangs[:, None], 2)[:, 0])
    w = K.four(w); q, joints = K.posed(p, w, BONES, {'jaw': K.turn((1, 0, 0), SHUT), 'beard': K.turn((1, 0, 0), -SHUT)}); low = -q[:, 2].min(); tree = BVHTree.FromPolygons(q.tolist(), f.tolist())
    spot = lambda at, way: np.array(tree.ray_cast(at, way)[0]); place = lambda v: (game(np.array(v)) + (0, low * SCALE, 0)).round(4).tolist()
    clumps = []
    for bone, at, way, size in CLUMPS:
        way = np.array(way, float); way /= np.linalg.norm(way); hit = tree.ray_cast((np.array(at) + way * .35).tolist(), (-way).tolist()); n = np.array(hit[1]) * .6 + way * .4; clumps.append([bone, *place(hit[0]), *(round(float(v), 3) for v in (n[0], n[2], -n[1])), size])
    eye = spot((.0172, -.3, .4165), (0, 1, 0)); perch = spot((.146, .034, .6), (0, 0, -1)); hip = spot((-.235, .0, .045), (1, 0, 0)); told('eye', eye.round(3), 'perch', perch.round(3), 'hip', hip.round(3))
    up = np.array([0, 0, low]); K.write('captain_body', q + up, f, uv, w, {b: v + up for b, v in joints.items()}, BONES, pictures, SCALE, BRIGHT, more=lambda _: {'own': True, 'eye': place(eye), 'perch': place(perch), 'belt': place(hip), 'hip': place((-.224, *hip[1:])), 'clumps': clumps}, tips={b: np.array(v[2]) + up for b, v in BONES.items()})


def shell():
    """A clump of barnacles to break off: the thickest of those on his shoulder blade, its rim drawn in so that it sits on anything. It grows along +y."""
    p, f, uv, _, pictures, _ = K.load('captain', -math.pi / 2); mid = p[f].mean(1); own = (np.hypot(mid[:, 0] + .116, mid[:, 2] - .305) < .046) & (mid[:, 1] > .04); used, back = np.unique(f[own], return_inverse=True); p, f, uv = p[used], back.reshape(-1, 3), uv[own]
    n = np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]]).sum(0); n /= np.linalg.norm(n); side = np.cross((0, 0, 1), n); side /= np.linalg.norm(side); q = (p - p.mean(0)) @ np.stack([side, -np.cross(side, n), n], 1); far = np.hypot(q[:, 0], q[:, 1]); far /= np.percentile(far, 99)
    q[:, 2] -= np.percentile(q[far > .85][:, 2], 50); q[:, 2] -= .030 * step(.72, 1.02, far); q[:, :2] *= (1 - .16 * step(.8, 1.02, far))[:, None]; told('clump', len(f), 'triangles', q.min(0).round(3), q.max(0).round(3)); w = np.zeros((len(q), 4)); w[:, 0] = 1; K.SIZE = 1024
    wide = len(pictures[0]); at = np.clip((uv.reshape(-1, 2) * wide).astype(int), 0, wide - 1); lo, hi = np.maximum(at.min(0) - 8, 0), np.minimum(at.max(0) + 8, wide); told('pictures', lo, hi)
    K.write('captain_shell', q, f, uv, w, {'hips': np.zeros(3)}, {'hips': (None, np.zeros(3), np.zeros(3))}, pictures, SCALE, BRIGHT, limb=True)


# Where a clump of barnacles grows: on which bone, near which spot, which way, and how big. The last ones to go are on his shoulders.
CLUMPS = [('chest', (.05, .05, .215), (.25, 1, 0), 1.), ('armL', (.205, 0, .265), (.8, -.3, .5), .9), ('spine', (-.105, -.05, .14), (-.35, -1, 0), .9), ('thighL', (.14, .0, -.06), (.35, -1, 0), .95), ('foreR', (-.262, .0, .165), (-.8, -.5, .4), .8),
          ('chest', (-.03, .05, .30), (-.1, 1, .2), 1.15), ('chest', (.115, -.05, .26), (.3, -1, 0), .95), ('armR', (-.185, .0, .30), (-.9, .3, .6), 1.2)]


def read(folder, name):
    d = json.load(open(os.path.join(folder, name, name + '.json'))); raw = lambda k, t: np.frombuffer(base64.b64decode(d[k]), t); p = raw('position', '<f4').reshape(-1, 3).astype(float); n = len(p); names = list(d['bones']); w = np.zeros((n, len(names)))
    j, part = raw('joints', 'u1').reshape(n, -1), raw('weights', 'u1').reshape(n, -1) / 255; [np.add.at(w, (np.arange(n), j[:, i]), part[:, i]) for i in range(j.shape[1])]; return d, p, raw('index', '<u4' if d.get('wide') else '<u2').reshape(-1, 3).astype(int), w, names


def net():
    """The net keeps its knots. Spots all round the older body and the same spots on this one tell how to carry it over, and then it is laid on top."""
    od, op, of, ow, on = read(OLD, 'captain_body'); nd, np_, nf, nw, nn = read(P.OUT, 'captain_body'); d, q, g, _, _ = read(OLD, 'captain_net'); a, b = [], []
    def trunk(p, f, w, names): arms = w[:, [i for i, n in enumerate(names) if n[:-1] in ('arm', 'fore', 'hand', 'grip', 'claw') or n in ('head', 'jaw', 'beard', 'neck')]].sum(1); return BVHTree.FromPolygons(p.tolist(), f[(arms[f] < .5).all(1)].tolist())
    old, new = trunk(op, of, ow, on), trunk(np_, nf, nw, nn); tall = ((.66, .62), (1.00, .99), (1.16, 1.18), (1.50, 1.575))   # Heights on the one and on the other.
    rows = np.linspace(.68, 1.50, 12); turns = np.linspace(0, 2 * np.pi, 28, endpoint=False); grid = np.zeros((2, len(rows), len(turns)))
    for i, h in enumerate(rows):
        for j, t in enumerate(turns):
            for k, (tree, y) in enumerate(((old, h), (new, np.interp(h, *zip(*tall))))): way = (math.sin(t), 0, math.cos(t)); hit = tree.ray_cast((way[0] * 1.2, y, way[2] * 1.2), (-way[0], 0, -way[2])); grid[k, i, j] = np.hypot(hit[0][0], hit[0][2]) if hit[0] else np.nan
    for k in (0, 1):
        r = grid[k]; r[np.isnan(r)] = np.nanmedian(r); r = np.median([np.roll(r, s, 1) for s in (-1, 0, 1)], 0); grid[k] = sum(np.roll(r, s, 1) * m for s, m in ((-1, .25), (0, .5), (1, .25)))
    for i, h in enumerate(rows):
        for j, t in enumerate(turns): a.append((math.sin(t) * grid[0, i, j], h, math.cos(t) * grid[0, i, j])); b.append((math.sin(t) * grid[1, i, j], np.interp(h, *zip(*tall)), math.cos(t) * grid[1, i, j]))
    for n in ('armL', 'armR', 'foreL', 'foreR', 'handL', 'handR', 'neck'): a.append(od['bones'][n]['at']); b.append(nd['bones'][n]['at'])
    a, b = np.array(a), np.array(b); reach = lambda u, v: np.linalg.norm(u[:, None] - v[None], axis=2); flat = lambda u: np.concatenate([np.ones((len(u), 1)), u], 1); n = len(a)
    left = np.block([[reach(a, a) + np.eye(n) * .02, flat(a)], [flat(a).T, np.zeros((4, 4))]]); k = np.linalg.solve(left, np.concatenate([b - a, np.zeros((4, 3))])); q = q + reach(q, a) @ k[:n] + flat(q) @ k[n:]
    tree = BVHTree.FromPolygons(np_.tolist(), nf.tolist()); w = np.zeros((len(q), nw.shape[1])); inside = 0
    for i in range(len(q)):
        for _ in range(3):
            at, way, t, _ = tree.find_nearest(q[i].tolist()); at, way = np.array(at), np.array(way); out = (q[i] - at) @ way
            if out < .007: q[i] = at + way * .009; inside += 1
        tri = nf[t]; s = 1 / (np.linalg.norm(np_[tri] - q[i], axis=1) + 1e-5); w[i] = (nw[tri] * s[:, None]).sum(0) / s.sum()
    w = K.four(K.smoother(q, g)(w, 3)); told('net', len(q), 'corners, lifted', inside, q.min(0).round(2), q.max(0).round(2)); nor = np.zeros_like(q); c = np.cross(q[g[:, 1]] - q[g[:, 0]], q[g[:, 2]] - q[g[:, 0]]); [np.add.at(nor, g[:, j], c) for j in range(3)]
    # Corners in one place share a normal, as they did.
    _, same = np.unique(np.round(read(OLD, 'captain_net')[1], 5), axis=0, return_inverse=True); same = same.reshape(-1); s = np.zeros((same.max() + 1, 3)); np.add.at(s, same, nor); nor = s[same]; nor /= np.maximum(np.linalg.norm(nor, axis=1, keepdims=True), 1e-12)
    top = np.argsort(-w, 1)[:, :4]; part = np.round(np.take_along_axis(w, top, 1) * 255).astype(int); part[:, 0] += 255 - part.sum(1); pack = lambda v, t: base64.b64encode(np.ascontiguousarray(v).astype(t).tobytes()).decode(); OUT = os.path.join(P.OUT, 'captain_net')
    d.update(bones=nd['bones'], position=pack(q, '<f4'), normal=pack(np.round(nor * 32767), '<i2'), joints=pack(top, 'u1'), weights=pack(part, 'u1')); os.makedirs(OUT, exist_ok=True); json.dump(d, open(os.path.join(OUT, 'captain_net.json'), 'w'))
    for n in ('coat1', 'relief'): shutil.copy(os.path.join(OLD, 'captain_net', n + '.webp'), OUT)


def piece(name, yaw, many, size, at, scale, more=lambda game: {}):
    p, f, uv, _, pictures, _ = K.load(name, yaw); p, f, uv = fewer(p, f, uv, many); w = np.zeros((len(p), 4)); w[:, 0] = 1; K.SIZE = size; O = {'hips': (None, np.zeros(3), np.zeros(3))}
    K.write(name, p - at(p), f, uv, w, {'hips': np.zeros(3)}, O, pictures, scale, .55, limb=True, more=more)


def anchor():   # Its arms to both sides, its ring where the chain holds it.
    piece('captain_anchor', -math.pi / 2, 26000, 2048, lambda p: np.array([0, 0, .388]), 2.6)


def horn():   # It sounds ahead.
    foot = np.array([-.043, .112, -.298]); piece('captain_horn', 0, 22000, 2048, lambda p: foot, .47, more=lambda g: {'mouth': g(np.array([0, -.47, .005]) - foot).round(4).tolist()})


def lantern():   # Its ring hangs on a hook that sticks out of his side. `glass`: how far from the middle the glass reaches, and between which heights it shines. The bloody handprint points outward.
    top = np.array([0, 0, .448]); piece('captain_lantern', math.pi, 18000, 2048, lambda p: top, .72, more=lambda g: {'glass': [round(.177 * .72, 4), round((-.318 - .448) * .72, 4), round((.056 - .448) * .72, 4)]})


if __name__ == '__main__':
    every = dict(body=body, shell=shell, net=net, anchor=anchor, horn=horn, lantern=lantern)
    for name in [n for n in sys.argv[sys.argv.index('--') + 1:] if n in every] if '--' in sys.argv else every: every[name]()
