"""Lays models out on a dusk street and renders them. For looking only: nothing here reaches the game."""
import math
import bpy
from mathutils import Matrix, Vector
from lib import TO_BLENDER, linear, rot

ZPOSE = dict(armL=(-75, 0, 0), armR=(-62, 0, 0), legL=(-22, 0, 0), legR=(22, 0, 0), head=(0, 0, 9), torso=(12, 0, 0))
PPOSE = dict(armL=(-83.08, -24.06, 0), armR=(-83.08, 24.06, 0), legL=(-20, 0, 0), legR=(20, 0, 0), head=(0, 0, 0), torso=(0, 0, 0))


def b3(m):
    return TO_BLENDER @ m @ TO_BLENDER.inverted()


def scene(name='Preview'):
    s = bpy.data.scenes.get(name)
    if s:
        for o in list(s.collection.objects):
            bpy.data.objects.remove(o)
    else:
        s = bpy.data.scenes.new(name)
    s.render.engine = 'BLENDER_EEVEE'
    s.view_settings.view_transform = 'AgX'
    s.view_settings.look = 'AgX - Medium High Contrast'
    w = bpy.data.worlds.get('Dusk') or bpy.data.worlds.new('Dusk')
    w.use_nodes = True
    bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs[0].default_value = (*linear(0x8a9cc8), 1)
    bg.inputs[1].default_value = .75
    s.world = w
    ground = bpy.data.meshes.get('ground') or bpy.data.meshes.new('ground')
    if not ground.vertices:
        g = 60
        ground.from_pydata([(-g, -g, 0), (g, -g, 0), (g, g, 0), (-g, g, 0)], [], [(0, 1, 2, 3)])
        m = bpy.data.materials.new('street')
        m.use_nodes = True
        n = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
        n.inputs['Base Color'].default_value = (*linear(0x55585c), 1)
        n.inputs['Roughness'].default_value = .9
        ground.materials.append(m)
    s.collection.objects.link(bpy.data.objects.new('ground', ground))
    for energy, color, r, angle in ((3.6, 0xffcf9c, (48, 0, -38), 2), (1.1, 0x9db4ff, (60, 0, 150), 20)):
        l = bpy.data.lights.new('sun', 'SUN')
        l.energy, l.color, l.angle = energy, linear(color), math.radians(angle)
        o = bpy.data.objects.new('sun', l)
        o.rotation_euler = [math.radians(a) for a in r]
        s.collection.objects.link(o)
    return s


def put(s, src, m, tint=0xffffff):
    o = bpy.data.objects.new('show', bpy.data.objects[src].data)
    o.color = (*linear(tint), 1)
    o.matrix_world = m
    s.collection.objects.link(o)
    return o


def at(x, y, z, r=(0, 0, 0), scale=1):
    return Matrix.Translation(TO_BLENDER @ Vector((x, y, z))) @ b3(rot(*r)).to_4x4() @ Matrix.Scale(scale, 4)


def character(s, name, x, z, turn=0, tint=0xffffff, pose=None, gun=None, long=False):
    pose = pose or (PPOSE if name == 'player' else ZPOSE)
    base = at(x, 0, z, (0, turn, 0))
    loc = lambda part: bpy.data.objects[f'{name}.{part}'].location.copy()
    hip = loc('torso')
    torso = base @ Matrix.Translation(hip) @ b3(rot(*pose['torso'])).to_4x4()
    for part in ('legL', 'legR'):
        put(s, f'{name}.{part}', base @ Matrix.Translation(loc(part)) @ b3(rot(*pose[part])).to_4x4(), tint)
    put(s, f'{name}.torso', torso, tint)
    for part in ('head', 'armL', 'armR'):
        src = 'armLong' if long and part == 'armL' else part
        put(s, f'{name}.{src}', torso @ Matrix.Translation(loc(part) - hip) @ b3(rot(*pose[part])).to_4x4(), tint)
    if gun:
        put(s, gun, torso @ at(0, .42, .5))


def shoot(s, path, target, distance, pitch=54, fov=34, size=(1920, 1080), yaw=0, samples=48):
    """`pitch` 54 and `fov` 34 match the game's camera."""
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    s.collection.objects.link(cam)
    s.camera = cam
    cam.data.sensor_fit = 'VERTICAL'
    cam.data.angle = math.radians(fov)
    p, y, t = math.radians(pitch), math.radians(yaw), Vector(target)
    d = Vector((math.sin(y) * math.cos(p), math.sin(p), math.cos(y) * math.cos(p))) * distance
    pos = TO_BLENDER @ (t + d)
    cam.location = pos
    cam.rotation_euler = (TO_BLENDER @ t - pos).to_track_quat('-Z', 'Y').to_euler()
    s.render.resolution_x, s.render.resolution_y = size
    s.eevee.taa_render_samples = samples
    s.render.image_settings.file_format = 'PNG'
    s.render.filepath = path
    bpy.ops.render.render(write_still=True, scene=s.name)
