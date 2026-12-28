"""Writes the hero for the game: src/assets/models/hero.glb and the sheet in src/assets/models/hero/.

    blender --background --python art/hero/export.py [-- hand-made]

The hero is the one Brandon made in Tripo3D (art/library/hero/tripo/model.glb): run split, sheet, fit, export, which takes about three minutes.
The hand-made hero from before him can still be brought back with `-- hand-made`. He needs hero.blend from assemble.py and the pictures from
paint.py. To make him from nothing, run in this order: body, gear -- boots, cloth -- shirt, cloth -- jeans, gear, details, hair, assemble,
paint, export. That takes about ten minutes. A finished copy of him is in art/library/hero-hand-made. The files stay on this PC.
"""
import os, shutil, sys
import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE)); sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
from cloth import LIB, told

HAND = 'hand-made' in sys.argv; FROM = os.path.join(LIB, '..', 'hero-hand-made') if HAND else os.path.join(LIB, 'tripo')

OUT = os.path.join(HERE, '..', '..', 'src', 'assets', 'models')
bpy.ops.wm.open_mainfile(filepath=os.path.join(FROM, 'hero.blend')); s = bpy.context.scene
names = ('player', 'player.band', 'player.shades'); arm = bpy.data.objects['player'].parent; plain = bpy.data.materials.new('person')


def alone(*many):
    bpy.ops.object.select_all(action='DESELECT')
    for o in many: o.select_set(True)
    bpy.context.view_layer.objects.active = many[0]


for n in names:
    o = bpy.data.objects[n]; me = o.data; me.materials.clear(); me.materials.append(plain); me.polygons.foreach_set('material_index', [0] * len(me.polygons))
    for l in [l for l in me.uv_layers if l.name != 'UVMap']: me.uv_layers.remove(l)
    for a in [a for a in me.attributes if a.name == 'part']: me.attributes.remove(a)
# A rough copy of man and bandolier together, which is all that shadows need. Small parts would only cost corners.
copies = []
for n in names[:2]: o = bpy.data.objects[n]; c = o.copy(); c.data = o.data.copy(); s.collection.objects.link(c); c.modifiers.clear(); copies.append(c)
alone(*copies); bpy.ops.object.join(); low = copies[0]; low.name = low.data.name = 'player.low'; tris = sum(len(p.vertices) - 2 for p in low.data.polygons)
m = low.modifiers.new('d', 'DECIMATE'); m.ratio = 7000 / tris; alone(low); bpy.ops.object.modifier_apply(modifier='d'); low.modifiers.new('Armature', 'ARMATURE').object = arm; low.parent = arm; told('low', len(low.data.polygons))
alone(arm, low, *[bpy.data.objects[n] for n in names]); path = os.path.join(OUT, 'hero.glb')
bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_texcoords=True, export_normals=True, export_materials='NONE', export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_skins=True, export_animations=False, export_extras=False)
os.makedirs(os.path.join(OUT, 'hero'), exist_ok=True)
for f in ('color.webp', 'relief.webp'): shutil.copyfile(os.path.join(FROM, f), os.path.join(OUT, 'hero', f)); told(f, os.path.getsize(os.path.join(FROM, f)) // 1024, 'KB')
# Which corners of his hands follow which joint of a finger.
shutil.copyfile(os.path.join(FROM, 'game', 'player', 'fingers.json') if HAND else os.path.join(FROM, 'fingers.json'), os.path.join(OUT, 'player', 'fingers.json'))
told('glb', os.path.getsize(path) // 1024, 'KB')
