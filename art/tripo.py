"""Brings the dead that Brandon made in Tripo3D into the game.

    blender --background --python art/tripo.py -- gasbag townsman mother townswoman marathoner tarman

Reads art/library/<from>/tripo/model.glb: one closed skin with three pictures and no bones. Gives it the skeleton of the game where it stands,
since the game knows for each body which way its limbs were made, and works out what each bone moves. Writes src/assets/models/<name>.glb with
a rough copy for shadows, and color.webp and relief.webp in <name>/. About half a minute each. The word `show` also saves <from>/tripo/rig.blend.
"""
import os, sys
import bpy
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
import people as P

SIZE, SHADOW = 2048, 3500
told = lambda *a: print('TRIPO', *a, flush=True)
step = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
# Joints in the units of the file: across, back, up. Left side; the depth of limbs is measured. `tip` is where the hand ends.
WHO = {
    # The bloater of every level that has any.
    'gasbag': dict(src='bloater', tall=1.86, hips=(0, .055, .345), spine=(0, .06, .42), chest=(0, .055, .51), neck=(0, .045, .685), head=(0, .02, .725), top=(0, .0, .816),
                   clav=(.03, .665), arm=(.165, .658), fore=(.285, .650), hand=(.400, .612), grip=(.445, .598), tip=(.488, .570), thigh=(.090, .325), calf=(.122, .190), foot=(.128, .072), toe=(.135, -.12, .02), belly=(.300, .345)),
    # The walker of the first two levels.
    'townsman': dict(src='walker', tall=1.78, hips=(0, .012, .515), spine=(0, .02, .575), chest=(0, .02, .655), neck=(0, .015, .835), head=(0, .0, .880), top=(0, .0, 1.0),
                     clav=(.02, .815), arm=(.095, .800), fore=(.180, .675), hand=(.243, .562), grip=(.262, .515), tip=(.277, .455), thigh=(.052, .495), calf=(.105, .290), foot=(.148, .062), toe=(.165, -.075, .015)),
    # The woman who walks beside him.
    'townswoman': dict(src='walkerwoman', tall=1.70, hips=(0, .012, .515), spine=(0, .02, .575), chest=(0, .02, .655), neck=(0, .015, .835), head=(0, .0, .875), top=(0, .0, 1.0),
                       clav=(.02, .815), arm=(.092, .800), fore=(.172, .655), hand=(.238, .545), grip=(.258, .500), tip=(.272, .450), thigh=(.055, .490), calf=(.090, .290), foot=(.138, .065), toe=(.160, -.075, .015)),
    # She was running a marathon. One of the runners of the town, the forest edge and Zombie Waves.
    'marathoner': dict(src='runnerwoman', tall=1.72, hips=(0, .012, .515), spine=(0, .02, .575), chest=(0, .02, .655), neck=(0, .015, .835), head=(0, .0, .875), top=(0, .0, 1.0),
                       clav=(.02, .815), arm=(.090, .795), fore=(.175, .655), hand=(.240, .540), grip=(.262, .495), tip=(.275, .450), thigh=(.055, .485), calf=(.095, .285), foot=(.138, .065), toe=(.160, -.075, .015), legs=.425),
    # He cannot be killed. Tar runs down him, and his skirt of it hangs between his legs.
    'tarman': dict(src='tarman', tall=1.88, hips=(0, .050, .530), spine=(0, .060, .590), chest=(0, .045, .665), neck=(0, -.005, .845), head=(0, -.035, .885), top=(0, -.04, 1.0),
                   clav=(.025, .825), arm=(.125, .812), fore=(.179, .695), hand=(.242, .566), grip=(.263, .516), tip=(.271, .449), thigh=(.078, .495), calf=(.181, .325), foot=(.222, .069), toe=(.246, -.120, .015)),
    # He rode with the Grave-Taders. The brute of the first two levels.
    'biker': dict(src='biker', tall=2.12, hips=(0, .005, .510), spine=(0, .010, .575), chest=(0, .010, .655), neck=(0, -.005, .855), head=(0, -.022, .885), top=(0, -.02, 1.0),
                  clav=(.025, .825), arm=(.128, .800), fore=(.178, .655), hand=(.232, .545), grip=(.250, .500), tip=(.268, .442), thigh=(.062, .490), calf=(.100, .285), foot=(.143, .066), toe=(.153, -.065, .015)),
    # The matron of every level that has any.
    'mother': dict(src='matron', tall=1.84, hips=(0, .055, .335), spine=(0, .06, .41), chest=(0, .055, .50), neck=(0, .035, .685), head=(0, .01, .725), top=(0, .0, .84),
                   clav=(.03, .675), arm=(.150, .672), fore=(.268, .628), hand=(.390, .615), grip=(.431, .600), tip=(.480, .572), thigh=(.085, .305), calf=(.138, .200), foot=(.150, .062), toe=(.165, -.085, .02), belly=(.300, .360)),
}


def shrunk(a, n): k = a.shape[0] // n; return a.reshape(n, k, n, k, -1).mean((1, 3))


def make(name, who):
    LIB = os.path.join(HERE, 'library', who['src'], 'tripo'); bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=os.path.join(LIB, 'model.glb')); src = next(o for o in bpy.data.objects if o.type == 'MESH'); me = src.data
    p = np.array([src.matrix_world @ v.co for v in me.vertices]); f = np.array([q.vertices[:] for q in me.polygons]); uv = np.empty(len(me.loops) * 2, np.float32); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 3, 2)
    # Corners are doubled along the seams of the picture. The skin is one again without that.
    _, first, back = np.unique(np.round(p * 1e5).astype(int), axis=0, return_index=True, return_inverse=True); p = p[first]; f = back.reshape(-1)[f]; good = (f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2]); f, uv = f[good], uv[good]
    size = {}
    def picture(end):
        i = next(i for i in bpy.data.images if end in i.name); a = np.empty(i.size[0] * i.size[1] * 4, np.float32); i.pixels.foreach_get(a); size[end] = i.size[0]; return a.reshape(i.size[1], i.size[0], 4)[..., :3]
    base, bump, rm = picture('basecolor'), picture('normal'), picture('_rm')
    joints, tips = {b: Vector(who[b]) for b in ('hips', 'spine', 'chest', 'neck', 'head')}, {'head': Vector(who['top'])}
    for s, x in (('L', 1), ('R', -1)):
        for b in ('clav', 'arm', 'fore', 'hand', 'grip', 'tip', 'thigh', 'calf', 'foot'):
            a, z = who[b]; near = p[np.hypot(p[:, 0] * x - a, p[:, 2] - z) < .03]; y = np.percentile(near[:, 1], (3, 97)).mean(); at = Vector((a * x, y, z))
            if b == 'tip': tips['grip' + s] = at
            else: joints[b + s] = at
        t = who['toe']; tips['foot' + s] = Vector((t[0] * x, t[1], t[2])); joints['clav' + s].y = joints['arm' + s].y
    grow = who['tall'] / np.ptp(p[:, 2]); low = p[:, 2].min(); p = (p - (0, 0, low)) * grow; joints, tips = ({k: Vector((v.x, v.y, v.z - low)) * grow for k, v in d.items()} for d in (joints, tips)); told(name, len(p), 'corners', len(f), 'triangles', 'joints', {k: [round(c, 2) for c in v] for k, v in joints.items() if k[-1] != 'R'})
    # What each bone moves, by the heat it would give off through the skin. In tenths, for the solver gives up on small parts.
    bones = list(P.BONES); at = {b: i for i, b in enumerate(bones)}; arm = bpy.data.objects.new('heat', bpy.data.armatures.new('heat')); skin = bpy.data.meshes.new('skin'); skin.from_pydata((p * 10).tolist(), [], f.tolist()); o = bpy.data.objects.new('skin', skin)
    for x in (arm, o): bpy.context.scene.collection.objects.link(x)
    after = {'hips': 'spine', 'spine': 'chest', 'chest': 'neck', 'neck': 'head', 'clav': 'arm', 'arm': 'fore', 'fore': 'hand', 'hand': 'grip', 'thigh': 'calf', 'calf': 'foot'}; bpy.context.view_layer.objects.active = arm; bpy.ops.object.mode_set(mode='EDIT')
    for b in bones: e = arm.data.edit_bones.new(b); e.head = joints[b] * 10; e.tail = (tips[b] if b in tips else joints[after[b]] if b in after else joints[after[b[:-1]] + b[-1]]) * 10
    bpy.ops.object.mode_set(mode='OBJECT'); o.select_set(True); arm.select_set(True); bpy.ops.object.parent_set(type='ARMATURE_AUTO'); w = np.zeros((len(p), len(bones))); group = {g.index: at[g.name] for g in o.vertex_groups}
    for v in skin.vertices:
        for g in v.groups: w[v.index, group[g.group]] = g.weight
    lost = w.sum(1) < .01; told('heat missed', int(lost.sum()))
    if lost.any():
        from mathutils.kdtree import KDTree
        ids = np.nonzero(~lost)[0]; kd = KDTree(len(ids)); [kd.insert(p[i], j) for j, i in enumerate(ids)]; kd.balance(); w[lost] = w[[ids[kd.find(v)[1]] for v in p[lost]]]
    w /= w.sum(1, keepdims=True); e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]); e = np.concatenate([e, e[:, ::-1]]); many = np.maximum(np.bincount(e[:, 0], minlength=len(p)), 1)[:, None]
    for _ in range(4): s = np.zeros_like(w); np.add.at(s, e[:, 0], w[e[:, 1]]); w = w * .5 + s / many * .5
    if 'belly' in who:   # It hangs over the legs and does not go along with them.
        a, b = (v * grow for v in who['belly']); t = step(a, b, p[:, 2]) * step(joints['hips'].y - .02, joints['hips'].y - .16, p[:, 1])
        for l in ('thighL', 'thighR'): q = w[:, at[l]] * t; w[:, at[l]] -= q; w[:, at['hips']] += q * .6; w[:, at['spine']] += q * .4
    # The head is stiff, and so are the soles.
    only = lambda b: np.eye(len(bones))[at[b]]; mix = lambda b, t: w * (1 - t[:, None]) + only(b) * t[:, None]; z = p[:, 2]; w = mix('head', step(joints['head'].z - .01, joints['head'].z + .05, z) * (np.abs(p[:, 0]) < .2))
    for s, x in (('L', 1), ('R', -1)): w = mix('foot' + s, step(joints['foot' + s].z + .02, joints['foot' + s].z - .05, z) * (p[:, 0] * x > 0))
    w = np.where(w >= np.maximum(np.sort(w, 1)[:, -4][:, None], .01), w, 0); w /= w.sum(1, keepdims=True)
    # What it is made of, by colour and place: skin, cloth, leather or hair.
    n = base.shape[0]; t = np.clip((uv.mean(1) * n).astype(int), 0, n - 1); c = base[t[:, 1], t[:, 0]]; mid = p[f].mean(1); warm = c[:, 0] - c[:, 2]; high = mid[:, 2] > joints['neck'].z; bare = high | (np.abs(mid[:, 0]) > abs(joints['foreL'].x) + .02); kind = np.ones(len(f)); kind[bare | ((c[:, 0] - c[:, 1] > .1) & (warm > .08))] = 0; kind[mid[:, 2] < joints['footL'].z] = 2; kind[high & (mid[:, 2] > joints['head'].z + .08) & (mid[:, 1] > joints['head'].y - .02) & (c.max(1) < .45)] = 3
    if 'legs' in who: kind[(mid[:, 2] < who['legs'] * grow) & (kind == 1)] = 0   # Bare below that height.
    of = np.zeros((len(p), 4)); [np.add.at(of, (f[:, j], kind.astype(int)), 1) for j in range(3)]; told('skin, cloth, leather, hair', np.bincount(kind.astype(int)).tolist()); stuff = of.argmax(1)
    # As the game wants it.
    bpy.ops.wm.read_factory_settings(use_empty=True); rig = P.skeleton(name, joints, tips); plain = bpy.data.materials.new('person'); made = []
    for title in (name, name + '.low'):
        m = bpy.data.meshes.new(title); m.from_pydata(p.tolist(), [], f.tolist()); m.polygons.foreach_set('use_smooth', [True] * len(f)); m.uv_layers.new(name='UVMap').data.foreach_set('uv', uv.ravel()); m.materials.append(plain); k = m.color_attributes.new('Kind', 'FLOAT_COLOR', 'POINT'); k.data.foreach_set('color', np.stack([stuff / 4, stuff * 0, stuff * 0, stuff * 0 + 1], 1).astype(np.float32).ravel()); m.color_attributes.active_color = k
        o = bpy.data.objects.new(title, m); bpy.context.scene.collection.objects.link(o)
        for j, b in enumerate(bones):
            g = o.vertex_groups.new(name=b)
            for v in np.nonzero(w[:, j])[0]: g.add([int(v)], float(w[v, j]), 'REPLACE')
        if title != name: bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o; o.modifiers.new('d', 'DECIMATE').ratio = SHADOW / len(f); bpy.ops.object.modifier_apply(modifier='d')
        o.parent = rig; o.modifiers.new('Armature', 'ARMATURE').object = rig; made.append(o)
    bpy.ops.object.select_all(action='DESELECT'); [x.select_set(True) for x in (rig, *made)]; path = os.path.join(P.OUT, name + '.glb')
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_texcoords=True, export_normals=True, export_materials='NONE', export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_skins=True, export_animations=False, export_extras=False)
    # The game deepens every relief by 1.3, and reads it with green the other way.
    b = shrunk(bump, SIZE) * 2 - 1; b /= np.maximum(np.linalg.norm(b, axis=2, keepdims=True), 1e-6); relief = np.stack([b[..., 0] * .5 / 1.3 + .5, .5 - b[..., 1] * .5 / 1.3, shrunk(rm, SIZE)[..., 1]], -1); os.makedirs(os.path.join(P.OUT, name), exist_ok=True)
    told('glb', os.path.getsize(path) // 1024, 'KB, pictures', [P.save(os.path.join(P.OUT, name, k + '.webp'), px[::-1], 92) // 1024 for k, px in (('color', shrunk(base, SIZE)), ('relief', relief))], 'KB')
    if 'show' in sys.argv: bpy.ops.wm.save_as_mainfile(filepath=os.path.join(LIB, 'rig.blend'))


if __name__ == '__main__':
    for name in [n for n in sys.argv[sys.argv.index('--') + 1:] if n in WHO] if '--' in sys.argv else WHO: make(name, WHO[name])
