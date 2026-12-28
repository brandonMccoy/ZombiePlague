"""Brings the dead lion that Brandon made in Tripo3D into the game.

    blender --background --python art/tripo_lion.py

Reads art/library/lion/tripo/model.glb: one closed skin with three pictures and no bones, its head turned aside and its mouth wide open. Gives it
the bones of art/lion.py, whose files it replaces, looks straight ahead and closes the mouth, since the game measures every turn from there.
Writes src/assets/models/lion/: lion.json, coat1.webp, relief.webp and glow.webp, which says where its eyes are. About half a minute.
The lion made by art/lion.py is kept in art/library/lion/hand-made/. Copying its files back (and removing glow.webp) brings it back.
"""
import base64, json, math, os, sys
import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
import people as P
from tripo import shrunk, step, told

SIZE, SCALE, BRIGHT = 2048, 2.5 / 1.85, .62
OUT = os.path.join(P.OUT, 'lion')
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


def turn(axis, a):
    c, s = math.cos(a), math.sin(a); x, y, z = axis; k = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]]); return np.eye(3) + s * k + (1 - c) * k @ k


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=os.path.join(HERE, 'library', 'lion', 'tripo', 'model.glb')); src = next(o for o in bpy.data.objects if o.type == 'MESH'); me = src.data
    p = np.array([src.matrix_world @ v.co for v in me.vertices]) @ turn((0, 0, 1), YAW).T; f = np.array([q.vertices[:] for q in me.polygons]); uv = np.empty(len(me.loops) * 2, np.float32); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 3, 2)
    _, first, back = np.unique(np.round(p * 1e5).astype(int), axis=0, return_index=True, return_inverse=True); p = p[first]; f = back.reshape(-1)[f]; good = (f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2]); f, uv = f[good], uv[good]
    def picture(end): i = next(i for i in bpy.data.images if end in i.name); a = np.empty(i.size[0] * i.size[1] * 4, np.float32); i.pixels.foreach_get(a); return a.reshape(i.size[1], i.size[0], 4)[..., :3]
    base, bump, rm = picture('basecolor'), picture('normal'), picture('_rm'); wide = len(base)
    seen = lambda t: base[tuple(np.clip((t * wide).astype(int), 0, wide - 1).T[::-1])]
    tone = np.zeros((len(p), 3)); many = np.zeros(len(p)); [(np.add.at(tone, f[:, j], seen(uv[:, j])), np.add.at(many, f[:, j], 1)) for j in range(3)]; tone /= many[:, None]
    # What each bone moves, by the heat it would give off through the skin.
    names = list(BONES); at = {b: i for i, b in enumerate(names)}; arm = bpy.data.objects.new('heat', bpy.data.armatures.new('heat')); skin = bpy.data.meshes.new('skin'); skin.from_pydata((p * 20).tolist(), [], f.tolist()); o = bpy.data.objects.new('skin', skin)
    for x in (arm, o): bpy.context.scene.collection.objects.link(x)
    bpy.context.view_layer.objects.active = arm; bpy.ops.object.mode_set(mode='EDIT')
    for b, (_, a, z) in BONES.items():
        if b[:3] in ('jaw', 'lip', 'ear'): continue
        e = arm.data.edit_bones.new(b); e.head, e.tail = [[c * 20 for c in v] for v in (a, z)]
    bpy.ops.object.mode_set(mode='OBJECT'); o.select_set(True); arm.select_set(True); bpy.ops.object.parent_set(type='ARMATURE_AUTO'); w = np.zeros((len(p), len(names))); group = {g.index: at[g.name] for g in o.vertex_groups}
    for v in skin.vertices:
        for g in v.groups: w[v.index, group[g.group]] = g.weight
    lost = w.sum(1) < .01; told('heat missed', int(lost.sum()))
    if lost.any():
        from mathutils.kdtree import KDTree
        ids = np.nonzero(~lost)[0]; kd = KDTree(len(ids)); [kd.insert(p[i], j) for j, i in enumerate(ids)]; kd.balance(); w[lost] = w[[ids[kd.find(v)[1]] for v in p[lost]]]
    # The mane hangs from the neck and the chest, not from the legs.
    mane = step(.0, .05, tone[:, 0] - tone[:, 1]) * step(.02, -.05, p[:, 1]) * step(.16, .24, p[:, 2])
    for b in names:
        if b[:-1] in ('arm', 'fore', 'wrist', 'fingers'): q = w[:, at[b]] * mane; w[:, at[b]] -= q; w[:, at['chest']] += q
    w /= w.sum(1, keepdims=True); e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]); e = np.concatenate([e, e[:, ::-1]]); links = np.maximum(np.bincount(e[:, 0], minlength=len(p)), 1)[:, None]
    def smooth(w, n):
        for _ in range(n): s = np.zeros_like(w); np.add.at(s, e[:, 0], w[e[:, 1]]); w = w * .5 + s / links * .5
        return w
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
    keep = np.sort(w, 1)[:, -4][:, None]; w = np.where(w >= np.maximum(keep, .01), w, 0); w /= w.sum(1, keepdims=True)
    # Looks ahead and shuts its mouth.
    whole = {}
    for b, (up, a, _) in BONES.items():
        own = {'neck': turn((0, 0, 1), NECK), 'head': turn((0, 0, 1), HEAD), 'jaw': turn(SIDE, -MOUTH)}.get(b, np.eye(3)); a = np.array(a); R, t = whole[up] if up else (np.eye(3), np.zeros(3)); whole[b] = (R @ own, R @ (a - own @ a) + t)
    joints = {b: whole[b][0] @ np.array(a) + whole[b][1] for b, (_, a, _) in BONES.items()}; p = sum(w[:, [i]] * (p @ whole[b][0].T + whole[b][1]) for i, b in enumerate(names))
    # Its eyes are the white spots in its face.
    r = np.array([(a, b, 1 - a - b) for a in np.linspace(0, 1, 9) for b in np.linspace(0, 1 - a, 9)]); near = np.nonzero((w[f][:, :, at['head']].min(1) > .5) & (p[f][:, :, 1].max(1) < joints['head'][1] - .03))[0]; spots = np.einsum('rk,fkc->frc', r, p[f[near]]).reshape(-1, 3); t = np.einsum('rk,fkc->frc', r, uv[near]).reshape(-1, 2); c = seen(t)
    high = joints['head'][2]; white = (c.min(1) > .80) & (spots[:, 2] > high) & (spots[:, 2] < high + .06); eyes = []; glow = np.zeros((512, 512, 3), np.float32)
    for m in (1, -1): mine = white & ((spots[:, 0] - joints['head'][0]) * m > .008); mid = np.median(spots[mine], 0); mine &= np.linalg.norm(spots - mid, axis=1) < .02; eyes.append(spots[mine].mean(0)); i = np.clip((t[mine] * 512).astype(int), 0, 511); glow[i[:, 1], i[:, 0]] = 1; told('eye', eyes[-1].round(3), int(mine.sum()))
    for _ in range(3): glow = np.maximum.reduce([glow, *[np.roll(glow, k, a) for k in (1, -1) for a in (0, 1)]])
    glow = (np.repeat(np.repeat(glow, 2, 0), 2, 1) * step(.62, 1, shrunk(base, 1024).min(2))[..., None]) ** 1.5
    # As the game wants it: to its left, up, ahead, and the middle of its hips over the origin's line.
    mid = joints['hips'][0]; game = lambda q: np.stack([q[..., 0] - mid, q[..., 2], -q[..., 1]], -1) * SCALE; g = game(p); g[:, 1] -= g[:, 1].min()
    n = np.zeros_like(g); a = np.cross(g[f[:, 1]] - g[f[:, 0]], g[f[:, 2]] - g[f[:, 0]]); [np.add.at(n, f[:, j], a) for j in range(3)]; n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
    corner = np.concatenate([f.reshape(-1, 1), np.round(uv.reshape(-1, 2) * 65535).astype(int)], 1); corner, index = np.unique(corner, axis=0, return_inverse=True); who = corner[:, 0]; spot = corner[:, 1:] / 65535; assert len(who) < 65536
    top = np.argsort(-w[who], 1)[:, :4]; part = np.round(np.take_along_axis(w[who], top, 1) * 255).astype(int); part[:, 0] += 255 - part.sum(1); pack = lambda a, t: base64.b64encode(np.ascontiguousarray(a).astype(t).tobytes()).decode()
    data = {'bones': {b: {'parent': BONES[b][0], 'at': game(joints[b]).round(4).tolist()} for b in names}, 'eyes': [game(x).round(4).tolist() for x in eyes], 'count': len(who), 'position': pack(g[who], '<f4'), 'normal': pack(np.round(n[who] * 32767), '<i2'), 'uv': pack(np.stack([spot[:, 0], 1 - spot[:, 1]], 1) * 65535, '<u2'),
            'coat1': pack(np.full((len(who), 3), round(math.sqrt(BRIGHT) * 255)), 'u1'), 'joints': pack(top, 'u1'), 'weights': pack(part, 'u1'), 'index': pack(index.reshape(-1, 3), '<u2')}
    os.makedirs(OUT, exist_ok=True); json.dump(data, open(os.path.join(OUT, 'lion.json'), 'w'))
    b = shrunk(bump, SIZE) * 2 - 1; b /= np.maximum(np.linalg.norm(b, axis=2, keepdims=True), 1e-6); relief = np.stack([b[..., 0] * .5 + .5, b[..., 1] * .5 + .5, shrunk(rm, SIZE)[..., 1]], -1)
    told('lion', len(who), 'corners', len(f), 'triangles', g.min(0).round(2), g.max(0).round(2), {k: v['at'] for k, v in data['bones'].items() if k in ('hips', 'neck', 'head', 'jaw', 'fingersL', 'toesR')}, 'KB', [P.save(os.path.join(OUT, k + '.webp'), px[::-1], 92) // 1024 for k, px in (('coat1', shrunk(base, SIZE)), ('relief', relief), ('glow', glow))])


if __name__ == '__main__': main()
