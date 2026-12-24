"""Lays models out on a dusk street and renders them. For looking only: nothing here reaches the game."""
import math
import bpy
from mathutils import Matrix, Vector
from lib import SLOTS, TO_BLENDER, linear, rot


def textured(folder):
    """Puts the game's texture sheets on the preview materials."""
    for name in SLOTS:
        m = bpy.data.materials.get(name)
        if not m or 'sheets' in m:
            continue
        m['sheets'] = 1
        t = m.node_tree
        bsdf = next(n for n in t.nodes if n.type == 'BSDF_PRINCIPLED')
        def node(kind, **kw):
            n = t.nodes.new(kind)
            for k, v in kw.items():
                setattr(n, k, v)
            return n
        def calc(op, a, b=None):
            n = node('ShaderNodeMath', operation=op)
            for i, x in enumerate((a, b)):
                if x is None: continue
                if isinstance(x, (int, float)): n.inputs[i].default_value = x
                else: t.links.new(x, n.inputs[i])
            return n.outputs[0]
        def split(src):
            n = node('ShaderNodeSeparateXYZ'); t.links.new(src, n.inputs[0]); return n.outputs
        uv, info = split(node('ShaderNodeUVMap', uv_map='tile').outputs[0]), split(node('ShaderNodeUVMap', uv_map='info').outputs[0])
        layer = calc('MODULO', calc('ROUND', info[0]), 32)
        col, row = calc('MODULO', layer, 4), calc('FLOOR', calc('DIVIDE', calc('ADD', layer, .1), 4))
        inside = lambda x: calc('ADD', calc('MULTIPLY', calc('FRACT', x), .99), .005)
        at = node('ShaderNodeCombineXYZ')
        t.links.new(calc('DIVIDE', calc('ADD', col, inside(uv[0])), 4), at.inputs[0])
        t.links.new(calc('DIVIDE', calc('ADD', calc('SUBTRACT', 3, row), inside(uv[1])), 4), at.inputs[1])
        def picture(file, space):
            n = node('ShaderNodeTexImage', image=bpy.data.images.load(folder + '/' + file, check_existing=True))
            n.image.colorspace_settings.name = space
            t.links.new(at.outputs[0], n.inputs[0])
            return n.outputs[0]
        paint, relief = picture('surface.jpg', 'sRGB'), split(picture('relief.jpg', 'Non-Color'))
        old = bsdf.inputs['Base Color'].links[0].from_socket
        mul = node('ShaderNodeVectorMath', operation='MULTIPLY'); t.links.new(old, mul.inputs[0]); t.links.new(paint, mul.inputs[1])
        two = node('ShaderNodeVectorMath', operation='SCALE'); two.inputs['Scale'].default_value = 2; t.links.new(mul.outputs[0], two.inputs[0])
        t.links.new(two.outputs[0], bsdf.inputs['Base Color'])
        t.links.new(relief[2], bsdf.inputs['Roughness'])
        n = node('ShaderNodeCombineXYZ'); n.inputs[2].default_value = 1
        t.links.new(relief[0], n.inputs[0]); t.links.new(relief[1], n.inputs[1])
        bump = node('ShaderNodeNormalMap', uv_map='tile'); t.links.new(n.outputs[0], bump.inputs['Color'])
        t.links.new(bump.outputs[0], bsdf.inputs['Normal'])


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


def character(s, name, x, z, turn=0, tint=0xffffff):
    """Standing as modelled. The game bends the joints, and adds the textures, which these renders lack."""
    put(s, name, at(x, 0, z, (0, turn, 0)), tint)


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
