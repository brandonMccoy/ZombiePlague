"""Brings the gas station attendant that Brandon made in Tripo3D into the game, and burns him to a crisp for the end of the fight.

    blender --background --python art/tripo_pumper.py [-- parts]

Reads art/library/pumper/tripo/model.glb: one closed skin with three pictures and no bones, the pump nozzle grown into his right fist. Cuts the
nozzle out of the hand, closes both wounds, and gives him the bones of art/pumper.py, whose files it replaces, and one more for the nozzle. Writes
src/assets/models/pumper_body/ and pumper_char/. The word `parts` stops after the cut and saves tripo/parts.blend to look at it.
The attendant made by art/pumper.py is kept in art/library/pumper/hand-made/. Copying its two folders back brings him back, nozzle and all.
"""
import heapq, os, sys
import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from dog import cloud, noise
from tripo_kit import HERE, four, heat, load, posed, smoother, write
from tripo import step, told

SCALE, BRIGHT, X = 1.86, .48, .034   # He stands beside the middle of the file, for the nozzle counts as a part of him.
# In the units of the file: across from his own middle, back, up. Left side; `None` is measured.
MIDDLE = {
    'hips': (None, (0, .030, .515), (0, .03, .575)), 'spine': ('hips', (0, .030, .575), (0, .035, .655)), 'chest': ('spine', (0, .035, .655), (0, .03, .75)), 'neck': ('chest', (0, .020, .830), (0, .005, .875)),
    'head': ('neck', (0, .005, .875), (0, .0, .985)), 'jaw': ('head', (0, -.0075, .884), (0, -.055, .842)),
}
ARM, LEG = ('clav', 'arm', 'fore', 'hand', 'grip', 'claw', None), ('thigh', 'calf', 'foot', None)
UP = dict(clav='chest', arm='clav', fore='arm', hand='fore', grip='hand', claw='grip', thigh='hips', calf='thigh', foot='calf')
SPOTS = {
    'L': ([(.020, None, .815), (.092, None, .800), (.160, None, .675), (.231, None, .533), (.259, None, .494), (.275, None, .465), (.263, None, .441)], [(.052, None, .495), (.103, None, .290), (.150, .035, .062), (.160, -.055, .015)]),
    # His fist is shut round the nozzle.
    'R': ([(.020, None, .815), (.092, None, .800), (.162, None, .675), (.231, .020, .537), (.246, .018, .490), (.253, .0, .466), (.222, -.018, .480)], [(.052, None, .495), (.100, None, .290), (.148, .035, .062), (.158, -.055, .015)]),
}


def cut(p, f, uv, seen):
    """Which triangles are the nozzle. Hand and nozzle grow from some places that are surely theirs, and creases and changes of colour hold them up."""
    mid = p[f].mean(1); n = np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]]); n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12); c = np.mean([seen(uv.mean(1) * .6 + uv[:, j] * .4) for j in range(3)], 0)
    red = c[:, 0] / np.maximum(c[:, 1], .02); x, y, z = mid.T; near = (z < .60) & ((x < -.20) | (x < -.13) & (z > .44))
    hand = near & (z > .545) | (x > -.200) & (x < -.172) & (z > .468) & (z < .491) & (y < -.012) & (red > 1.4) & near
    tool = near & ((z < .435) | (x < -.245) & (red > 2.4) | (x > -.172) & (z > .48) & (z < .535) & (red < 1.12))
    edge = {}
    for t, a in enumerate(f):
        for i in range(3): edge.setdefault((min(a[i], a[i - 1]), max(a[i], a[i - 1])), []).append(t)
    beside = [[] for _ in f]
    for ts in edge.values():
        if len(ts) != 2 or not (near[ts[0]] and near[ts[1]]): continue
        a, b = ts; way = mid[b] - mid[a]; far = np.linalg.norm(way); fold = max(0., float((n[a] - n[b]) @ way) / max(far, 1e-9)); cost = far * 20 + 6 * max(0, fold - .15) + 5 * abs(np.log(red[a] / red[b])) + 1.5 * np.abs(c[a] - c[b]).sum(); beside[a].append((b, cost)); beside[b].append((a, cost))
    best = np.full(len(f), 1e9); own = np.zeros(len(f), int); heap = []
    for i in np.nonzero(near & (hand | tool))[0]: best[i] = 0; own[i] = int(tool[i]); heap.append((0., int(i)))
    heapq.heapify(heap)
    while heap:
        d, i = heapq.heappop(heap)
        if d > best[i]: continue
        for j, cost in beside[i]:
            if d + cost < best[j]: best[j] = d + cost; own[j] = own[i]; heapq.heappush(heap, (d + cost, j))
    return own == 1


def part(p, f, uv, paint):
    """These triangles by themselves, with every hole closed in the colour of the spot `paint`."""
    used, back = np.unique(f, return_inverse=True); p, f = p[used], back.reshape(-1, 3); have = {(a, b) for t in f.tolist() for a, b in zip(t, t[1:] + t[:1])}
    after = {}
    for a, b in have:
        if (b, a) not in have: after.setdefault(b, []).append(a)
    more, at, holes = [], [], 0; p, f, uv = list(p), list(f), list(uv)
    while after:
        first = next(iter(after)); loop, now = [], first
        while now in after:
            loop.append(now); to = after[now].pop()
            if not after[now]: del after[now]
            now = to
            if now == first: break
        if len(loop) < 3: continue
        m = len(p); p.append(np.mean([p[i] for i in loop], 0)); holes += 1
        for a, b in zip(loop, loop[1:] + loop[:1]): f.append(np.array([a, b, m])); uv.append(np.array([paint] * 3))
    told('holes closed', holes); return np.array(p), np.array(f), np.array(uv)


def bake(p, f, uv, size):
    """Where on him each spot of the picture is."""
    at, on = np.zeros((size, size, 3), np.float32), np.zeros((size, size), bool); u = uv * size - .5
    for t in range(len(f)):
        a, b, c = u[t]; lo, hi = np.floor(np.minimum(np.minimum(a, b), c)).astype(int) - 1, np.ceil(np.maximum(np.maximum(a, b), c)).astype(int) + 2; lo, hi = np.maximum(lo, 0), np.minimum(hi, size); d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(d) < 1e-9 or (hi <= lo).any(): continue
        gx, gy = np.meshgrid(np.arange(lo[0], hi[0]), np.arange(lo[1], hi[1])); wb = ((gx - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (gy - a[1])) / d; wc = ((b[0] - a[0]) * (gy - a[1]) - (gx - a[0]) * (b[1] - a[1])) / d; ok = (wb > -.3) & (wc > -.3) & (wb + wc < 1.3)
        q = p[f[t, 0]] * (1 - wb - wc)[..., None] + p[f[t, 1]] * wb[..., None] + p[f[t, 2]] * wc[..., None]; at[gy[ok], gx[ok]] = q[ok]; on[gy[ok], gx[ok]] = True
    return at, on


def burnt(base, at, on):
    """The picture of what is left of him: coal, ash, some raw flesh, and cracks in the one orange that src/assets/pumper.ts makes glow."""
    q = at[on].astype(np.float32) * SCALE * 1.6; V = lambda *a: np.array(a, np.float32); mix = lambda a, b, t: a + (b - a) * t[:, None]; ramp = lambda a, b, v: step(a, b, v)
    lum = base[on].mean(1) ** 2.2; small, tiny = cloud(q * 4), cloud(q * 14 + 2); wob = q + (np.stack([noise(q * 14), noise(q * 14 + 9), noise(q * 14 + 17)], 1) - .5) * .05
    split = np.maximum(ramp(.022, .002, np.abs(cloud(wob * 5.5 + 31) - .5)), ramp(.026, .003, np.abs(cloud(wob * V(11, 11, 7) + 77) - .5)) * .8)
    c = V(.011, .0095, .0085) * ((.35 + 1.1 * small) * (.5 + .8 * tiny) * (.45 + 2.6 * lum))[:, None]
    c = mix(c, V(.062, .057, .052) * (.4 + .8 * tiny)[:, None], ramp(.52, .70, cloud(q * 2.1 + 14) * .7 + tiny * .3) * .55); c = mix(c, V(.070, .012, .008) * (.4 + small)[:, None], ramp(.60, .70, cloud(q * 1.9 + 52)) * .6)
    c = mix(c, V(.62, .085, .003) * (.4 + .9 * small)[:, None], ramp(.45, .95, split) * ramp(.42, .56, cloud(q * 1.3 + 70))); out = np.zeros_like(base); out[on] = np.clip(c, 0, 1) ** (1 / 2.2); return out


def main():
    p, f, uv, _, pictures, seen = load('pumper'); p[:, 0] -= X; tool = cut(p + (X, 0, 0), f, uv, seen); told('nozzle', int(tool.sum()), 'of', len(f)); like = lambda own, *at: uv[own][np.argmin(np.linalg.norm(p[f[own]].mean(1) - at, axis=1))].mean(0); a, b = part(p, f[~tool], uv[~tool], like(~tool, -.24, -.01, .52)), part(p, f[tool], uv[tool], like(tool, -.205, .03, .512))
    if 'parts' in sys.argv:
        for name, (q, g, u) in (('man', a), ('nozzle', b)): m = bpy.data.meshes.new(name); m.from_pydata(q.tolist(), [], g.tolist()); m.uv_layers.new().data.foreach_set('uv', u.astype(np.float32).ravel()); m.materials.append(bpy.data.materials[0]); o = bpy.data.objects.new(name, m); bpy.context.scene.collection.objects.link(o)
        bpy.data.objects.remove(next(o for o in bpy.data.objects if o.name not in ('man', 'nozzle'))); return bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, 'library', 'pumper', 'tripo', 'parts.blend'))
    p, f, uv = a; BONES = dict(MIDDLE)
    for s, m in (('L', 1), ('R', -1)):
        for limb, spots in zip((ARM, LEG), SPOTS[s]):
            at = []
            for x, y, z in spots: near = p[np.hypot(p[:, 0] * m - x, p[:, 2] - z) < .022]; at.append((x * m, float(np.percentile(near[:, 1], (3, 97)).mean()) if y is None else y, z))
            if limb is ARM: at[0] = (at[0][0], at[1][1], at[0][2])
            for i, name in enumerate(limb[:-1]): BONES[name + s] = (UP[name] if UP[name] in ('chest', 'hips') else UP[name] + s, at[i], at[i + 1])
    # The nozzle: where the hose goes in, the middle of the handle, and where the fuel comes out.
    n = b[0]; muzzle = n[n[:, 2] < n[:, 2].min() + .012].mean(0); hose = n[n[:, 0] > n[:, 0].max() - .010].mean(0); block = n[(n[:, 0] < -.255) & (n[:, 2] > .43)].mean(0); way = block - hose; hold = hose + way * .42; told('hose', hose.round(3), 'hold', hold.round(3), 'block', block.round(3), 'muzzle', muzzle.round(3))
    names = list(BONES); at = {b: i for i, b in enumerate(names)}; smooth = smoother(p, f); w = smooth(heat(p, f, BONES, ('jaw',)), 4); x, y, z = p.T
    def give(b, t):
        nonlocal w
        w = w * (1 - t[:, None]) + np.eye(len(names))[at[b]] * t[:, None]
    # Skull, cap and hair in one, down to where the hair touches his shirt.
    give('head', np.maximum(step(.862, .880, z + (y + .02) * -.25), step(.815, .845, z) * step(.030, .045, y)) * step(.10, .08, np.abs(x)))
    # His jaw is bare bone: everything under the teeth of the upper one that lies ahead of his throat.
    _, hy, hz = MIDDLE['jaw'][1]; ahead = hy - y
    give('jaw', ((step(.0008, -.0008, z - (.8655 + np.maximum(0, .030 - ahead) * .55)) * step(.0, .010, ahead) * step(.828, .838, z + ahead * .05))) * step(.055, .045, np.abs(x)))
    for s, m in (('L', 1), ('R', -1)): give('foot' + s, step(.072, .040, z) * (x * m > 0))
    w = four(w)
    # Now the nozzle joins him again, on a bone of its own.
    BONES['nozzle'] = ('handR', tuple(hold), tuple(muzzle)); k = len(p); f = np.concatenate([f, b[1] + k]); uv = np.concatenate([uv, b[2]]); w = np.concatenate([np.concatenate([w, np.zeros((k, 1))], 1), np.eye(len(names) + 1)[[-1] * len(n)]]); p = np.concatenate([p, n]); joints = posed(p, w, BONES, {})[1]; tips = {b: np.array(t) for b, (_, _, t) in BONES.items()}
    more = lambda game: {'own': True, **{key: game(np.array(v)).round(4).tolist() for key, v in (('hose', hose), ('ahead', block), ('mouth', (0, -.058, .867)))}}
    write('pumper_body', p, f, uv, w, joints, BONES, pictures, SCALE, BRIGHT, more=more, tips=tips)
    # The fire took some of his flesh and most of his hair.
    nor = np.zeros_like(p); a = np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]]); [np.add.at(nor, f[:, j], a) for j in range(3)]; nor /= np.maximum(np.linalg.norm(nor, axis=1, keepdims=True), 1e-12)
    flesh = np.concatenate([np.ones(k), np.zeros(len(n))]) * step(.05, .12, p[:, 2]); q = p - nor * (flesh * (.0035 + .0025 * (cloud((p * 30).astype(np.float32)) - .5)))[:, None]
    base, bump, rm = pictures; wide = 2048; small = base.reshape(wide, 2, wide, 2, 3).mean((1, 3)); where, on = bake(p, f, uv, wide)
    write('pumper_char', q, f, uv, w, joints, BONES, (burnt(small, where, on), bump, np.maximum(rm, .8)), SCALE, 1., more=more, tips=tips)


if __name__ == '__main__': main()
