"""Rebuilds every model, saves art/zombieplague.blend and exports src/assets/models/city.glb.

In Blender's Text Editor or its Python console:
    import runpy; runpy.run_path(r'<repo>/art/build.py', run_name='__main__')
or without opening Blender:
    blender --background --python art/build.py
"""
import importlib, os, sys
import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
SETS = ('player', *(f'walker{i}' for i in range(1, 7)), *(f'{k}{i}' for k in ('runner', 'brute', 'bloater') for i in range(1, 4)),
        'matron1', 'matron2', 'crawler1', 'crawler2', 'crawler3',
        'weapons', 'vehicles', 'street', 'pickups', 'buildings')


def model():
    import textures, lib, characters, weapons, props, vehicles
    for m in (textures, lib, characters, weapons, props, vehicles):
        importlib.reload(m)
    lib.rnd.seed(7)
    characters.everything()
    weapons.guns(); props.everything(); vehicles.everything()


MODELS = os.path.join(HERE, '..', 'src', 'assets', 'models')


def export():
    scene = next(s for s in bpy.data.scenes if any(c.name == 'player' for c in s.collection.children))
    bpy.context.window_manager.windows and setattr(bpy.context.window_manager.windows[0], 'scene', scene)
    for o in scene.objects:
        o.select_set(False)
    for name in SETS:
        for o in bpy.data.collections[name].objects:
            o.select_set(True)
    path = os.path.join(MODELS, 'city.glb')
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_apply=False, export_yup=True,
                              export_texcoords=True, export_normals=True, export_vertex_color='ACTIVE', export_all_vertex_colors=False,
                              export_animations=False, export_skins=False, export_morph=False, export_extras=False, export_cameras=False, export_lights=False)
    return os.path.getsize(path)


if __name__ == '__main__':
    import textures
    if not os.path.exists(os.path.join(MODELS, 'relief.jpg')) or '--textures' in sys.argv:  # slow, about 45 seconds
        print('textures', textures.build(MODELS), 'bytes')
    model()
    print('city.glb', export(), 'bytes')
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, 'zombieplague.blend'))
