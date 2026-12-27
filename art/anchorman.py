"""Photographs the news anchor while he was still alive, for the big screen over the square in level 6 (see src/assets/broadcast.ts). The same man as in art/anchor_base.py.

    blender --background --python art/anchorman.py [-- shut half open blink]

Writes src/assets/models/news/anchor-<look>.webp, 640 by 640 with nothing behind him.
"""
import math, os, sys
import bpy
from mathutils import Matrix, Vector as V
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True
from people import find, HumanService, TargetService
import anchor_base as B

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'assets', 'models', 'news'); SIZE = 640; R = math.radians
LOOKS = B.A.LOOKS if 'LOOKS' in dir(B.A) else {}
FACES = {'shut': [('mouth-corner-puller', .18)], 'half': [('mouth-open', .24)], 'open': [('mouth-open', .5)], 'blink': [('eye-left-closure', .95), ('eye-right-closure', .95), ('mouth-corner-puller', .18)]}


def target(name):
    import bl_ext, importlib
    for root, _, files in os.walk(bpy.utils.user_resource('EXTENSIONS')):
        if name + '.target.gz' in files and 'caucasian' in root: return os.path.join(root, name + '.target.gz')
    for root, _, files in os.walk(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'library')):
        if name + '.target.gz' in files and 'caucasian' in root: return os.path.join(root, name + '.target.gz')
    raise FileNotFoundError(name)


def paint(o, change, rough, coat=0.0, skin=False):
    """New materials from the pictures of the old, with their colours changed by `change(nodes, links, socket)`."""
    for slot in o.material_slots:
        old = slot.material; img = next((n.image for n in old.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image and 'bump' not in n.image.name.lower() and 'norm' not in n.image.name.lower()), None)
        m = bpy.data.materials.new(o.name + '.tv'); m.use_nodes = True; t = m.node_tree; b = t.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = rough; b.inputs['Coat Weight'].default_value = coat
        if img:
            tex = t.nodes.new('ShaderNodeTexImage'); tex.image = img; t.links.new(change(t, tex.outputs['Color']), b.inputs['Base Color'])
            if img.depth == 32 or 'hair' in o.name or 'brow' in o.name or 'lash' in o.name or 'short' in o.name: t.links.new(tex.outputs['Alpha'], b.inputs['Alpha'])
        if skin: b.inputs['Subsurface Weight'].default_value = .18; b.inputs['Subsurface Radius'].default_value = (.012, .004, .002); b.inputs['Subsurface Scale'].default_value = 1
        slot.material = m


def mix(t, socket, sat, val, tint=None, amount=0.0):
    h = t.nodes.new('ShaderNodeHueSaturation'); h.inputs['Saturation'].default_value = sat; h.inputs['Value'].default_value = val; t.links.new(socket, h.inputs['Color']); out = h.outputs[0]
    if tint:
        m = t.nodes.new('ShaderNodeMix'); m.data_type = 'RGBA'; m.blend_type = 'MULTIPLY'; m.inputs[0].default_value = amount; t.links.new(out, m.inputs[6]); m.inputs[7].default_value = (*tint, 1); out = m.outputs[2]
    return out


def shoot(look):
    bpy.ops.wm.read_homefile(use_empty=True); L = LOOKS
    macro = TargetService.get_default_macro_info_dict(); macro.update(gender=1.0, age=L.get('age', .66), muscle=L.get('muscle', .5), weight=L.get('weight', .34), height=L.get('height', .75), proportions=L.get('proportions', .85)); macro['race'] = dict(african=0., asian=0., caucasian=1.)
    body = HumanService.create_human(macro_detail_dict=macro, detailed_helpers=True, extra_vertex_groups=True)
    for name, amount in FACES[look]: TargetService.load_target(body, target(name), weight=amount)
    rig = HumanService.add_builtin_rig(body, 'game_engine'); parts = {}
    for key, item, kind in (('suit', 'toigo_male_suit_tie_and_jacket', 'Clothes'), ('hair', 'short02', 'Hair'), ('eyes', 'high-poly', 'Eyes'), ('teeth', 'teeth_base', 'Teeth'), ('tongue', 'tongue01', 'Tongue'), ('brows', 'eyebrow001', 'Eyebrows'), ('lashes', 'eyelashes01', 'Eyelashes')):
        parts[key] = HumanService.add_mhclo_asset(find(item, '.mhclo'), body, asset_type=kind, subdiv_levels=1, material_type='MAKESKIN')
    # The hair goes up and back from the forehead.
    hv = parts['hair'].data.vertices; front, high = min(v.co.y for v in hv), max(v.co.z for v in hv)
    for v in hv: k = max(0, 1 - (v.co.y - front) / .07) * max(0, min(1, (high - v.co.z) / .05)) * max(0, 1 - abs(v.co.x) / .085) ** .5; v.co.z += .03 * k; v.co.y += .008 * k
    # Arms down.
    bpy.context.view_layer.update()
    for s in 'lr':
        b = rig.pose.bones[f'upperarm_{s}']; m = b.matrix.copy(); along = (b.tail - b.head).normalized(); down = V((.16 if along.x > 0 else -.16, -.02, -1)).normalized(); q = along.rotation_difference(down); b.matrix = Matrix.Translation(m.translation) @ q.to_matrix().to_4x4() @ m.to_3x3().to_4x4(); bpy.context.view_layer.update()
    HumanService.set_character_skin(find(B.A.SKIN, '.mhmat'), body, skin_type='MAKESKIN') if hasattr(HumanService, 'set_character_skin') else None
    paint(body, lambda t, c: mix(t, c, 1.12, 1.0, (1, .84, .72), .6), .46, .05, True)
    def cloth(t, c):  # What is bright stays white, red stays red, and the rest turns navy.
        sep = t.nodes.new('ShaderNodeSeparateColor'); sep.mode = 'HSV'; t.links.new(c, sep.inputs[0])
        def step(socket, lo, hi): r = t.nodes.new('ShaderNodeMapRange'); r.inputs[1].default_value = lo; r.inputs[2].default_value = hi; t.links.new(socket, r.inputs[0]); return r.outputs[0]
        def blend(k, a, b):
            m = t.nodes.new('ShaderNodeMix'); m.data_type = 'RGBA'; t.links.new(k, m.inputs[0]); t.links.new(a, m.inputs[6])
            if isinstance(b, tuple): m.inputs[7].default_value = (*b, 1)
            else: t.links.new(b, m.inputs[7])
            return m.outputs[2]
        navy = mix(t, c, .3, 1.5, (.32, .5, 1.0), 1); return blend(step(sep.outputs[1], .3, .42), blend(step(sep.outputs[2], .35, .5), navy, c), mix(t, c, .25, .34, (1, .06, .09), 1))
    paint(parts['suit'], cloth, .8); paint(parts['hair'], lambda t, c: mix(t, c, .05, 2.6, (.93, .95, 1), 1), .38, .2); paint(parts['brows'], lambda t, c: mix(t, c, .2, 1.6), .6)
    # Light, as in a studio: a big soft one, one from the side, and two behind for the edges.
    sc = bpy.context.scene; top = max((body.matrix_world @ v.co).z for v in parts['hair'].data.vertices); eye = top - .13
    def lamp(at, size, power, color=(1, 1, 1)):
        d = bpy.data.lights.new('l', 'AREA'); d.size = size; d.energy = power; d.color = color; o = bpy.data.objects.new('l', d); sc.collection.objects.link(o); o.location = at; o.rotation_euler = (V((0, 0, eye - .05)) - V(at)).to_track_quat('-Z', 'Y').to_euler()
    lamp((-.7, -1.7, eye + .7), .9, 34, (1, .96, .9)); lamp((1.4, -1.2, eye + .1), 1.2, 9, (.85, .92, 1)); lamp((-1.2, 1.1, eye + .5), .5, 38, (.7, .82, 1)); lamp((1.2, 1.1, eye + .5), .5, 38, (1, .7, .65))
    cam = bpy.data.cameras.new('c'); cam.lens = 85; co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); at = V((0, -.05, top - .262)); co.location = at + V((.12, -1.3, .02)); co.rotation_euler = (at - co.location).to_track_quat('-Z', 'Y').to_euler(); sc.camera = co
    w = bpy.data.worlds.new('w'); w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.05, .07, .12, 1); sc.world = w
    r = sc.render; r.engine = 'CYCLES'; sc.cycles.samples = 48; sc.cycles.use_denoising = True; r.resolution_x = r.resolution_y = SIZE; r.film_transparent = True; r.image_settings.file_format = 'WEBP'; r.image_settings.color_mode = 'RGBA'; r.image_settings.quality = 88; sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'
    os.makedirs(OUT, exist_ok=True); r.filepath = os.path.join(OUT, f'anchor-{look}.webp'); bpy.ops.render.render(write_still=True); print('AD', look, os.path.getsize(r.filepath), flush=True)


if __name__ == '__main__':
    for look in (sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else FACES): shoot(look)
