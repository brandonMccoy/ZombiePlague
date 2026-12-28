"""Takes pictures of what the steps of the hero made, laid out like Brandon's pictures.

    blender --background file.blend --python art/hero/look.py -- out.png views [size] [objects to hide]

A view is front, back, right, left, or any of them with .face, .chest, .hips, .feet, .hand, such as front.face.
"""
import math, os, sys
import bpy
from mathutils import Vector

TURN = {'front': 0, 'back': 180, 'right': -90, 'left': 90, 'quarter': 35, 'quarterR': -35}
PART = {'': (0, .92, 1.95), 'face': (0, 1.62, .46), 'eyes': (0, 1.66, .2), 'chest': (0, 1.28, .66), 'hips': (0, .98, .5), 'feet': (0, .15, .8), 'legs': (0, .5, 1.05), 'handL': (.56, 1.06, .3), 'handR': (-.56, 1.06, .3)}


def stage(world=.5):
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        prefs.compute_device_type = 'OPTIX'; prefs.get_devices()
        for d in prefs.devices: d.use = d.type != 'CPU'
        s.cycles.device = 'GPU'
    except Exception as e: print('no card', e)
    s.cycles.samples = 40; s.cycles.use_denoising = True; s.cycles.max_bounces = 4
    s.view_settings.view_transform = 'AgX'; s.view_settings.look = 'AgX - Medium High Contrast'
    s.world = s.world or bpy.data.worlds.new('w'); s.world.use_nodes = True
    bg = s.world.node_tree.nodes.get('Background') or s.world.node_tree.nodes.new('ShaderNodeBackground')
    bg.inputs[0].default_value = (.75, .78, .82, 1); bg.inputs[1].default_value = world


def shoot(out, views, size=700):
    s = bpy.context.scene
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); s.collection.objects.link(cam); s.camera = cam
    pivot = bpy.data.objects.new('pivot', None); s.collection.objects.link(pivot); cam.parent = pivot
    for power, wide, place in ((95, 1.2, (-1.7, -2.2, 3)), (28, 2, (2.4, -1.6, 1.5)), (70, 1, (.8, 2.4, 2.8))):
        l = bpy.data.lights.new('l', 'AREA'); l.energy, l.size = power, wide
        o = bpy.data.objects.new('l', l); s.collection.objects.link(o); o.parent = pivot; o.location = place
        o.rotation_euler = (Vector((0, 0, 1.1)) - Vector(place)).to_track_quat('-Z', 'Y').to_euler()
    cam.data.type = 'ORTHO'; cam.data.clip_end = 30
    files = []
    for i, v in enumerate(views):
        way, _, part = v.partition('.'); x, z, tall = PART[part]
        pivot.rotation_euler = (0, 0, math.radians(TURN[way]))
        cam.location = (x if way == 'front' else -x if way == 'back' else 0, -5, z); cam.rotation_euler = (math.pi / 2, 0, 0); cam.data.ortho_scale = tall
        s.render.resolution_y = size; s.render.resolution_x = int(size * (.72 if not part else .9)); cam.data.sensor_fit = 'VERTICAL'
        s.render.filepath = out.replace('.png', f'-{i}.png'); bpy.ops.render.render(write_still=True); files.append(s.render.filepath)
    return files


if __name__ == '__main__':
    out, views, *more = sys.argv[sys.argv.index('--') + 1:]
    for n in (more[1].split(',') if len(more) > 1 else []):
        for o in bpy.data.objects:
            if o.name.startswith(n): o.hide_render = True
    stage(); shoot(os.path.abspath(out), views.split(','), int(more[0]) if more else 700)
