"""Finds the player's fingers, which art/people.py folds into one joint a hand, and writes src/assets/models/player/fingers.json.

    blender --background --python art/fingers.py

For each hand: where the joints of the five fingers are, and points on the skin with the finger joints they follow. src/assets/fingers.ts
gives the nearest point's joints to every corner of the player's hands. Run it again after art/people.py changed the player.
"""
import json, os, sys
import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
import people
from bl_ext.user_default.mpfb.services.humanservice import HumanService

NAMES = ['thumb', 'index', 'middle', 'ring', 'pinky']


def main():
    look = people.LOOKS['player']
    # As in people.build().
    macro = people.TargetService.get_default_macro_info_dict()
    macro.update(gender=look['sex'], age=look['age'], muscle=look['strong'], weight=look['heavy'], height=.55, proportions=.5)
    macro['race'] = {r: float(r == look['race']) for r in ('african', 'asian', 'caucasian')}
    body = HumanService.create_human(macro_detail_dict=macro, detailed_helpers=True, extra_vertex_groups=True)
    rig = HumanService.add_builtin_rig(body, 'game_engine')
    with bpy.data.libraries.load(os.path.join(HERE, 'people.blend')) as (had, get):
        get.objects = ['player.rig']
    made = get.objects[0].data.bones
    place = lambda b: np.array(made[b].head_local)
    here = lambda b: np.array(rig.matrix_world @ rig.data.bones[people.BONES[b][1][0]].head_local)
    k = np.linalg.norm(place('handL') - place('handR')) / np.linalg.norm(here('handL') - here('handR'))
    off = place('handR') - here('handR') * k
    print('FINGERS scale', round(k, 4), 'left hand off by', np.abs(here('handL') * k + off - place('handL')).max())
    # To the game's axes: y up, z forward.
    game = lambda v: [round(float(x), 5) for x in (lambda q: (q[0], q[2], -q[1]))(np.array(v) * k + off)]
    groups = {g.index: g.name for g in body.vertex_groups}
    for m in body.modifiers:
        m.show_viewport = False
    posed = body.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
    out = {}
    for s in 'LR':
        joints, order = [], {}
        for f in NAMES:
            for j in range(1, 4):
                b = rig.data.bones[f'{f}_{j:02}_{s.lower()}']
                order[b.name] = len(joints)
                joints.append(game(rig.matrix_world @ b.head_local))
            joints.append(game(rig.matrix_world @ b.tail_local))
        order = {n: i // 4 * 3 + i % 4 for n, i in order.items()}
        skin = []
        for v in body.data.vertices:
            w = sorted(((g.weight, order[groups[g.group]]) for g in v.groups if groups[g.group] in order), reverse=True)[:2]
            all_ = sum(g.weight for g in v.groups if groups[g.group] in rig.data.bones)
            palm = groups and any(groups[g.group] == f'hand_{s.lower()}' and g.weight > .02 for g in v.groups)
            if w and w[0][0] > .02 or palm:
                skin.append([*game(body.matrix_world @ posed.vertices[v.index].co), *[x for a, i in w if a > .02 for x in (i, round(a / max(all_, 1e-6), 3))]])
        out[s] = {'joints': joints, 'skin': skin}
        print('FINGERS', s, len(skin), 'points')
    folder = os.path.join(HERE, '..', 'src', 'assets', 'models', 'player')
    os.makedirs(folder, exist_ok=True)
    with open(os.path.join(folder, 'fingers.json'), 'w') as f:
        json.dump(out, f, separators=(',', ':'))


if __name__ == '__main__':
    main()
