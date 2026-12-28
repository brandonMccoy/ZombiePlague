"""The hero's body: a MakeHuman man (CC0) with a face shaped after Brandon's pictures, eyes, brows and lashes, at the size of the game.

    blender --background --python art/hero/body.py

Writes art/library/hero/body.blend. The body has the build of the old player in art/people.py, so that joints, fingers and grips still fit.
"""
import json, os, sys
import bpy
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE)); sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
import people as P
from bl_ext.user_default.mpfb.services.locationservice import LocationService

LIB = os.path.join(os.path.dirname(HERE), 'library', 'hero')
FACE = {
    'head/head-square': .3, 'head/head-rectangular': .25, 'head/head-scale-vert-incr': .25, 'head/head-fat-decr': .35, 'head/head-back-scale-depth-incr': .2,
    'chin/chin-width-incr': .45, 'chin/chin-bones-incr': .55, 'chin/chin-prominent-incr': .45, 'chin/chin-height-incr': .3, 'chin/chin-jaw-drop-incr': .3, 'chin/chin-cleft-incr': .25,
    'cheek/{s}-cheek-bones-incr': .45, 'cheek/{s}-cheek-inner-decr': .3, 'cheek/{s}-cheek-volume-decr': .35,
    'nose/nose-scale-vert-incr': .2, 'nose/nose-width1-incr': .2, 'nose/nose-point-width-decr': .15, 'nose/nose-hump-incr': .12, 'nose/nose-trans-forward': .1,
    'mouth/mouth-scale-horiz-incr': .25, 'mouth/mouth-upperlip-volume-decr': .45, 'mouth/mouth-lowerlip-volume-decr': .25, 'mouth/mouth-angles-down': .2,
    'eyebrows/eyebrows-trans-down': .2, 'eyebrows/eyebrows-trans-forward': .4, 'eyebrows/eyebrows-angle-up': .2, 'forehead/forehead-scale-vert-incr': .2, 'forehead/forehead-nubian-decr': .3,
    'eyes/{s}-eye-height2-incr': .1, 'eyes/{s}-eye-bag-incr': .15, 'eyes/{s}-eye-scale-incr': .25,
    'neck/neck-scale-horiz-incr': .55, 'neck/neck-scale-depth-incr': .3,
    'ears/{s}-ear-scale-incr': .15, 'ears/{s}-ear-wing-decr': .4,
}


def main():
    for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
    look = P.LOOKS['player']
    macro = P.TargetService.get_default_macro_info_dict()
    macro.update(gender=look['sex'], age=look['age'], muscle=look['strong'], weight=look['heavy'], height=.55, proportions=.5)
    macro['race'] = {r: float(r == look['race']) for r in ('african', 'asian', 'caucasian')}
    body = P.HumanService.create_human(macro_detail_dict=macro, detailed_helpers=True, extra_vertex_groups=True)
    folder = LocationService.get_mpfb_data('targets')
    for name, amount in FACE.items():
        for n in ([name.format(s=s) for s in 'lr'] if '{s}' in name else [name]):
            P.TargetService.load_target(body, os.path.join(folder, *n.split('/')) + '.target.gz', weight=amount)
    rig = P.HumanService.add_builtin_rig(body, 'game_engine')
    parts = {'body': body}
    for name, kind, item in (('eyes', 'Eyes', 'high-poly'), ('brows', 'Eyebrows', 'eyebrow010'), ('lashes', 'Eyelashes', 'eyelashes01'), ('teeth', 'Teeth', 'teeth_base')):
        parts[name] = P.HumanService.add_mhclo_asset(P.find(item, '.mhclo'), body, asset_type=kind, subdiv_levels=0, material_type='MAKESKIN')
    # As large as the old player and standing where it stood, measured between its wrists.
    with bpy.data.libraries.load(os.path.join(P.HERE, 'people.blend')) as (had, get): get.objects = ['player.rig']
    old = get.objects[0].data.bones
    here = {b: rig.matrix_world @ rig.data.bones[src[0]].head_local for b, (_, src) in P.BONES.items()}
    tips = {b: rig.matrix_world @ rig.data.bones[src[0]].tail_local for b, (_, src) in P.BONES.items()}
    k = (old['handL'].head_local - old['handR'].head_local).length / (here['handL'] - here['handR']).length
    fit = Matrix.Translation(old['handR'].head_local - here['handR'] * k) @ Matrix.Scale(k, 4)
    print('HERO off', {b: round((fit @ v - old[b].head_local).length * 1000, 1) for b, v in here.items()})
    bones = {b.name: [list(fit @ rig.matrix_world @ b.head_local), list(fit @ rig.matrix_world @ b.tail_local)] for b in rig.data.bones}
    done = {}
    for name, o in parts.items():
        m = P.bake(o, None)
        m.data.transform(fit @ m.matrix_world); m.matrix_world = Matrix()
        if name == 'body':
            keep = {v.index for v in m.data.vertices if any(m.vertex_groups[g.group].name == 'body' and g.weight > .5 for g in v.groups)}
            import bmesh
            bm = bmesh.new(); bm.from_mesh(m.data); bm.verts.ensure_lookup_table()
            bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.index not in keep], context='VERTS'); bm.to_mesh(m.data); bm.free()
        for p in m.data.polygons: p.use_smooth = True
        m.name = m.data.name = name; done[name] = m
        print('HERO', name, len(m.data.vertices), P.tris(m), [round(x, 3) for x in np.array(m.bound_box).min(0)], [round(x, 3) for x in np.array(m.bound_box).max(0)])
    for o in list(bpy.data.objects):
        if o not in done.values(): bpy.data.objects.remove(o, do_unlink=True)
    os.makedirs(LIB, exist_ok=True)
    json.dump({'bones': bones, 'joints': {b: list(fit @ v) for b, v in here.items()}, 'tips': {b: list(fit @ v) for b, v in tips.items()}}, open(os.path.join(LIB, 'joints.json'), 'w'))
    bpy.ops.outliner.orphans_purge(do_recursive=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(LIB, 'body.blend'), compress=True)


if __name__ == '__main__': main()
