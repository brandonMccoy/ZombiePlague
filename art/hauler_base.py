"""Dresses the man that The Long Hauler was: a MakeHuman body, shirt and jeans, boots and a cap (all CC0), as plain arrays for art/hauler.py.

    blender --background --python art/hauler_base.py

Writes art/library/hauler-base.npz. Axes are the game's: x to its left, y up, z the way it faces. 1.8 metres tall.
"""
import os, sys
import numpy as np
import bpy, bmesh
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import people as P
from people import HumanService, TargetService

OUT = os.path.join(P.HERE, 'library', 'hauler-base.npz')
SHEET = 2048


def closed(o):
    """Fills the holes for eyes and the like, so that the body has an inside."""
    bm = bmesh.new(); bm.from_mesh(o.data)
    edges = [e for e in bm.edges if e.is_boundary]
    print('HAULER open edges', o.name, len(edges))
    bmesh.ops.holes_fill(bm, edges=edges, sides=0)
    bm.to_mesh(o.data); bm.free()


def arrays(o, tag, out, smooth=1):
    if smooth:
        m = o.modifiers.new('s', 'SUBSURF'); m.levels = m.render_levels = smooth
        dep = bpy.context.evaluated_depsgraph_get()
        me = bpy.data.meshes.new_from_object(o.evaluated_get(dep), preserve_all_data_layers=True, depsgraph=dep)
    else:
        me = o.data
    me.calc_loop_triangles()
    co = np.array([o.matrix_world @ v.co for v in me.vertices], np.float32)
    owner = {src: b for b, (_, l) in P.BONES.items() for src in l}
    names, index = [g.name for g in o.vertex_groups], {b: i for i, b in enumerate(P.BONES)}
    w = np.zeros((len(co), len(index)), np.float32)
    for v in me.vertices:
        for g in v.groups:
            b = owner.get(names[g.group])
            if b:
                w[v.index, index[b]] += g.weight
    lost = w.sum(1) < .01
    w[lost, index['head']] = 1
    out[tag + '.co'] = np.stack([co[:, 0], co[:, 2], -co[:, 1]], 1)
    out[tag + '.w'] = w / w.sum(1, keepdims=True)
    out[tag + '.tri'] = np.array([t.vertices for t in me.loop_triangles], np.int32)
    uv = np.array([d.uv for d in me.uv_layers.active.data], np.float32)
    out[tag + '.uv'] = uv[np.array([t.loops for t in me.loop_triangles])]
    print('HAULER part', tag, len(co), 'lost', int(lost.sum()))


def main():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    macro = TargetService.get_default_macro_info_dict()
    macro.update(gender=1, age=.66, muscle=.95, weight=.93, height=.55, proportions=.4)
    macro['race'] = {'african': 0., 'asian': 0., 'caucasian': 1.}
    body = HumanService.create_human(macro_detail_dict=macro, detailed_helpers=True, extra_vertex_groups=True)
    rig = HumanService.add_builtin_rig(body, 'game_engine')
    out = {}
    color, _ = P.textures(body, P.find('old_caucasian_male', '.mhmat'), SHEET)
    out['skin.tex'] = (np.clip(color[..., :3], 0, 1) * 255).astype(np.uint8)
    skin = P.bake(body, None)
    closed(skin)
    arrays(skin, 'skin', out)
    for tag, item in (('wear', 'male_casualsuit01'), ('boots', 'toigo_ankle_boots_male'), ('cap', 'toigo_maga_hat')):
        o = HumanService.add_mhclo_asset(P.find(item, '.mhclo'), body, asset_type='Clothes', subdiv_levels=0, material_type='MAKESKIN')
        color, bump = P.textures(o, None, SHEET)
        out[tag + '.tex'] = (np.clip(color[..., :3], 0, 1) * 255).astype(np.uint8)
        if bump is not None:
            out[tag + '.bump'] = (np.clip(bump, 0, 1) * 255).astype(np.uint8)
        m = P.bake(o, None)
        arrays(m, tag, out)
        # The same with a thickness, for its inside and outside.
        s = m.modifiers.new('t', 'SOLIDIFY'); s.thickness = .007 if tag != 'cap' else .009; s.offset = 0
        arrays(m, tag + '.thick', out)
    co = out['skin.co']
    low, k = min(co[:, 1].min(), out['boots.co'][:, 1].min()), 1.8 / np.ptp(co[:, 1])
    for key in out:
        if key.endswith('.co'):
            out[key] = ((out[key] - (0, low, 0)) * k).astype(np.float32)
    at = lambda v: ((np.array((v.x, v.z, -v.y)) - (0, low, 0)) * k).astype(np.float32)
    out['names'] = np.array(list(P.BONES))
    out['joints'] = np.array([at(rig.matrix_world @ rig.data.bones[src[0]].head_local) for _, src in P.BONES.values()])
    out['tips'] = np.array([at(rig.matrix_world @ rig.data.bones[src[0]].tail_local) for _, src in P.BONES.values()])
    np.savez(OUT, **out)
    for n, a, b in zip(out['names'], out['joints'], out['tips']):
        print('HAULER joint', n, np.round(a, 3), np.round(b, 3))


if __name__ == '__main__':
    main()
