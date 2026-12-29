"""What art/tripo_lion.py and art/tripo_ghoul.py share: bodies from Tripo3D that become a mesh in a .json, as those of art/dog.py are."""
import base64, json, math, os, sys
import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
import people as P
from tripo import shrunk, step, told

SIZE = 2048


def turn(axis, a):
    c, s = math.cos(a), math.sin(a); x, y, z = axis; k = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]]); return np.eye(3) + s * k + (1 - c) * k @ k


def load(who, yaw=0):
    """Corners, triangles, where these lie on the pictures, the colour of each corner, the three pictures, and what looks a colour up."""
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=os.path.join(HERE, 'library', who, 'tripo', 'model.glb')); src = next(o for o in bpy.data.objects if o.type == 'MESH'); me = src.data
    p = np.array([src.matrix_world @ v.co for v in me.vertices]) @ turn((0, 0, 1), yaw).T; f = np.array([q.vertices[:] for q in me.polygons]); uv = np.empty(len(me.loops) * 2, np.float32); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 3, 2)
    _, first, back = np.unique(np.round(p * 1e5).astype(int), axis=0, return_index=True, return_inverse=True); p = p[first]; f = back.reshape(-1)[f]; good = (f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2]); f, uv = f[good], uv[good]
    def picture(*ends): i = next(i for i in bpy.data.images if any(e in i.name for e in ends)); a = np.empty(i.size[0] * i.size[1] * 4, np.float32); i.pixels.foreach_get(a); return a.reshape(i.size[1], i.size[0], 4)[..., :3]
    base, bump, rm = picture('basecolor', 'Color_'), picture('normal', 'NormalGL_'), picture('_rm', 'ORM_'); wide = len(base)
    seen = lambda t: base[tuple(np.clip((t * wide).astype(int), 0, wide - 1).T[::-1])]
    tone = np.zeros((len(p), 3)); many = np.zeros(len(p)); [(np.add.at(tone, f[:, j], seen(uv[:, j])), np.add.at(many, f[:, j], 1)) for j in range(3)]; tone /= many[:, None]
    return p, f, uv, tone, (base, bump, rm), seen


def heat(p, f, BONES, apart=()):
    """How much each bone moves each corner, by the heat it would give off through the skin. Bones whose names start with `apart` get nothing."""
    names = list(BONES); at = {b: i for i, b in enumerate(names)}; arm = bpy.data.objects.new('heat', bpy.data.armatures.new('heat')); skin = bpy.data.meshes.new('skin'); skin.from_pydata((p * 20).tolist(), [], f.tolist()); o = bpy.data.objects.new('skin', skin)
    for x in (arm, o): bpy.context.scene.collection.objects.link(x)
    bpy.context.view_layer.objects.active = arm; bpy.ops.object.mode_set(mode='EDIT')
    for b, (_, a, z) in BONES.items():
        if apart and b.startswith(apart): continue
        e = arm.data.edit_bones.new(b); e.head, e.tail = [[c * 20 for c in v] for v in (a, z)]
    bpy.ops.object.mode_set(mode='OBJECT'); o.select_set(True); arm.select_set(True); bpy.ops.object.parent_set(type='ARMATURE_AUTO'); w = np.zeros((len(p), len(names))); group = {g.index: at[g.name] for g in o.vertex_groups}
    for v in skin.vertices:
        for g in v.groups: w[v.index, group[g.group]] = g.weight
    lost = w.sum(1) < .01; told('heat missed', int(lost.sum()))
    if lost.any():
        from mathutils.kdtree import KDTree
        ids = np.nonzero(~lost)[0]; kd = KDTree(len(ids)); [kd.insert(p[i], j) for j, i in enumerate(ids)]; kd.balance(); w[lost] = w[[ids[kd.find(v)[1]] for v in p[lost]]]
    return w / w.sum(1, keepdims=True)


def smoother(p, f):
    e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]); e = np.concatenate([e, e[:, ::-1]]); links = np.maximum(np.bincount(e[:, 0], minlength=len(p)), 1)[:, None]
    def smooth(w, n):
        for _ in range(n): s = np.zeros_like(w); np.add.at(s, e[:, 0], w[e[:, 1]]); w = w * .5 + s / links * .5
        return w
    return smooth


def four(w):
    """No corner may hang from more than four bones."""
    w = np.where(w >= np.maximum(np.sort(w, 1)[:, -4][:, None], .01), w, 0); return w / w.sum(1, keepdims=True)


def posed(p, w, BONES, turns):
    """The skin and the joints after some bones were turned."""
    whole = {}
    for b, (up, a, _) in BONES.items():
        own = turns.get(b, np.eye(3)); a = np.array(a); R, t = whole[up] if up else (np.eye(3), np.zeros(3)); whole[b] = (R @ own, R @ (a - own @ a) + t)
    joints = {b: whole[b][0] @ np.array(a) + whole[b][1] for b, (_, a, _) in BONES.items()}; return sum(w[:, [i]] * (p @ whole[b][0].T + whole[b][1]) for i, b in enumerate(BONES)), joints


def write(name, p, f, uv, w, joints, BONES, pictures, scale, bright, more=lambda game: {}, tips={}, limb=False, **sheets):
    """As the game wants it: to its left, up, ahead, and the middle of its hips over the origin's line. A `limb` keeps the place it has."""
    base, bump, rm = pictures; names = list(BONES); OUT = os.path.join(P.OUT, name)
    mid = 0 if limb else joints['hips'][0]; game = lambda q: np.stack([q[..., 0] - mid, q[..., 2], -q[..., 1]], -1) * scale; g = game(p); g[:, 1] -= 0 if limb else g[:, 1].min()
    n = np.zeros_like(g); a = np.cross(g[f[:, 1]] - g[f[:, 0]], g[f[:, 2]] - g[f[:, 0]]); [np.add.at(n, f[:, j], a) for j in range(3)]; n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
    corner = np.concatenate([f.reshape(-1, 1), np.round(uv.reshape(-1, 2) * 65535).astype(int)], 1); corner, index = np.unique(corner, axis=0, return_inverse=True); who = corner[:, 0]; spot = corner[:, 1:] / 65535; wide = len(who) > 65535
    top = np.argsort(-w[who], 1)[:, :4]; part = np.round(np.take_along_axis(w[who], top, 1) * 255).astype(int); part[:, 0] += 255 - part.sum(1); pack = lambda a, t: base64.b64encode(np.ascontiguousarray(a).astype(t).tobytes()).decode()
    data = {'bones': {b: {'parent': BONES[b][0], 'at': game(joints[b]).round(4).tolist(), **({'tip': game(tips[b]).round(4).tolist()} if b in tips else {})} for b in names}, **more(game), 'count': len(who), 'position': pack(g[who], '<f4'), 'normal': pack(np.round(n[who] * 32767), '<i2'), 'uv': pack(np.stack([spot[:, 0], 1 - spot[:, 1]], 1) * 65535, '<u2'),
            'coat1': pack(np.full((len(who), 3), round(math.sqrt(bright) * 255)), 'u1'), 'joints': pack(top, 'u1'), 'weights': pack(part, 'u1'), 'index': pack(index.reshape(-1, 3), '<u4' if wide else '<u2'), **({'wide': True} if wide else {})}
    os.makedirs(OUT, exist_ok=True); json.dump(data, open(os.path.join(OUT, name + '.json'), 'w'))
    b = shrunk(bump, SIZE) * 2 - 1; b /= np.maximum(np.linalg.norm(b, axis=2, keepdims=True), 1e-6); relief = np.stack([b[..., 0] * .5 + .5, b[..., 1] * .5 + .5, shrunk(rm, SIZE)[..., 1]], -1)
    told(name, len(who), 'corners', len(f), 'triangles', g.min(0).round(2), g.max(0).round(2), {k: v['at'] for k, v in data['bones'].items() if k in ('hips', 'head', 'jaw')}, 'KB', [P.save(os.path.join(OUT, k + '.webp'), px[::-1], 92) // 1024 for k, px in (('coat1', shrunk(base, SIZE)), ('relief', relief), *sheets.items())])

