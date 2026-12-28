"""Takes pictures of the painted hero with look.py's camera.

    blender --background --python art/hero/show.py -- out.png views [size] [objects to hide]
"""
import os, sys
import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE); sys.dont_write_bytecode = True
from cloth import LIB
import look

out, views, *more = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.open_mainfile(filepath=os.path.join(LIB, 'hero.blend'))


def stuff(name, lens=False):
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; add, tie = t.nodes.new, t.links.new; b = t.nodes['Principled BSDF']
    c, r = add('ShaderNodeTexImage'), add('ShaderNodeTexImage'); c.image = bpy.data.images.load(os.path.join(LIB, 'color.webp')); r.image = bpy.data.images.load(os.path.join(LIB, 'relief.webp')); r.image.colorspace_settings.name = 'Non-Color'; c.image.alpha_mode = 'CHANNEL_PACKED'
    uv = add('ShaderNodeUVMap'); uv.uv_map = 'UVMap'; tie(uv.outputs[0], c.inputs[0]); tie(uv.outputs[0], r.inputs[0])
    kind = add('ShaderNodeVertexColor'); kind.layer_name = 'Kind'; k = add('ShaderNodeSeparateColor'); tie(kind.outputs[0], k.inputs[0]); tie(k.outputs[2], b.inputs['Metallic'])
    dim = add('ShaderNodeMath'); dim.operation = 'MULTIPLY_ADD'; dim.inputs[1].default_value = -.75; dim.inputs[2].default_value = 1; tie(k.outputs[1], dim.inputs[0]); mul = add('ShaderNodeVectorMath'); mul.operation = 'SCALE'; tie(c.outputs[0], mul.inputs[0]); tie(dim.outputs[0], mul.inputs['Scale']); tie(mul.outputs[0], b.inputs['Base Color'])
    s = add('ShaderNodeSeparateColor'); tie(r.outputs[0], s.inputs[0]); tie(s.outputs[2], b.inputs['Roughness']); f = add('ShaderNodeMath'); f.operation = 'SUBTRACT'; f.inputs[0].default_value = 1; tie(s.outputs[1], f.inputs[1]); j = add('ShaderNodeCombineColor'); tie(s.outputs[0], j.inputs[0]); tie(f.outputs[0], j.inputs[1]); j.inputs[2].default_value = 1
    n = add('ShaderNodeNormalMap'); n.uv_map = 'UVMap'; tie(j.outputs[0], n.inputs['Color']); tie(n.outputs[0], b.inputs['Normal'])
    a = add('ShaderNodeMath'); a.operation = 'GREATER_THAN'; a.inputs[1].default_value = .42; tie(c.outputs[1], a.inputs[0]); tie(a.outputs[0], b.inputs['Alpha']); return m


m = stuff('painted')
for n in ('player', 'player.band', 'player.shades'):
    me = bpy.data.objects[n].data; me.materials.clear(); me.materials.append(m); me.polygons.foreach_set('material_index', [0] * len(me.polygons))
for n in (more[1].split(',') if len(more) > 1 else []): bpy.data.objects[n].hide_render = True
look.stage(.7); bpy.context.scene.cycles.samples = 48; look.shoot(os.path.abspath(out), views.split(','), int(more[0]) if more else 700)
