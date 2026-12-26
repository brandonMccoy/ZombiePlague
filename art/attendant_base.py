"""Dresses the parking attendant while he is still a man: a MakeHuman body, polo shirt, trousers and boots (all CC0), as plain arrays for art/attendant.py.

    blender --background --python art/attendant_base.py

Writes art/library/attendant-base.npz. Axes are the game's: x to its left, y up, z the way it faces. 1.8 metres tall.
His fingers have a joint more than those of other people, so that the thing he turns into can walk on its knuckles.
"""
import os, sys
import numpy as np
import bpy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import people as P
import hauler_base as H
from people import HumanService, TargetService

OUT = os.path.join(P.HERE, 'library', 'attendant-base.npz')
SHEET = 2048
# Who he is and what he wears. pumper_base.py puts others here.
LOOKS = dict(age=.62, muscle=.6, weight=.62, height=.52, proportions=.5)
SKIN = 'middleage_caucasian_male'
WEARS = (('shirt', 'namuhekam_male_polo_shirt'), ('pants', 'cortu_cargo_pants'), ('boots', 'toigo_ankle_boots_male'))
for s, S in (('l', 'L'), ('r', 'R')):
    P.BONES['grip' + S] = ('hand' + S, [f'middle_01_{s}'] + [f'{f}_01_{s}' for f in ('index', 'ring', 'pinky')])
    P.BONES['claw' + S] = ('grip' + S, [f'middle_02_{s}'] + [f'{f}_0{i}_{s}' for f in ('index', 'middle', 'ring', 'pinky') for i in (2, 3) if (f, i) != ('middle', 2)])


def main():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    macro = TargetService.get_default_macro_info_dict()
    macro.update(gender=1, **LOOKS)
    macro['race'] = {'african': 0., 'asian': 0., 'caucasian': 1.}
    body = HumanService.create_human(macro_detail_dict=macro, detailed_helpers=True, extra_vertex_groups=True)
    rig = HumanService.add_builtin_rig(body, 'game_engine')
    out = {}
    color, _ = P.textures(body, P.find(SKIN, '.mhmat'), SHEET)
    out['skin.tex'] = (np.clip(color[..., :3], 0, 1) * 255).astype(np.uint8)
    skin = P.bake(body, None)
    H.closed(skin)
    H.arrays(skin, 'skin', out)
    for tag, item in WEARS:
        o = HumanService.add_mhclo_asset(P.find(item, '.mhclo'), body, asset_type='Clothes', subdiv_levels=0, material_type='MAKESKIN')
        color, bump = P.textures(o, None, SHEET)
        out[tag + '.tex'] = (np.clip(color[..., :3], 0, 1) * 255).astype(np.uint8)
        if bump is not None:
            out[tag + '.bump'] = (np.clip(bump, 0, 1) * 255).astype(np.uint8)
        m = P.bake(o, None)
        H.arrays(m, tag, out)
        s = m.modifiers.new('t', 'SOLIDIFY'); s.thickness = .007; s.offset = 0
        H.arrays(m, tag + '.thick', out)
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
        print('MAN joint', n, np.round(a, 3), np.round(b, 3))


if __name__ == '__main__':
    main()
