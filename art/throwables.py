"""Models the throwables and exports src/assets/models/throwables.glb.

    blender --background --python art/throwables.py [-- picture.png]

Each one is held around the origin and stands along +y. They are twice life size, or nobody would see them from up there.
"""
import math, os, sys
import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
from lib import finish, fresh
from weapons import BLACK, BRIGHT, STEEL, Gun

OLIVE, YELLOW, RAG, GLASS, FROST, COLD = 0x4a5230, 0xa8842a, 0xb0a184, 0x3a2208, 0xb9cdd6, 0x58c8ff


def fuse(p, y, r):
    """The striker, the lever that springs off, and the ring that keeps it down."""
    p.cyl(.014, .017, .03, 0, y + .012, 0, STEEL, sides=14)
    p.box(.026, .016, .034, 0, y + .032, .004, STEEL, bevel=.004)
    p.sweep([(0, y + .042, -.012), (0, y + .044, .02), (0, y + .03, .038), (0, y - .02, r + .012), (0, y - .075, r + .008)], [(-.009, -.0018), (.009, -.0018), (.009, .0018), (-.009, .0018)], 0x5d6440, up=(1, 0, 0))
    ring = [(.022 + .02 * (1 - math.cos(a)), y + .03 + .02 * math.sin(a), -.004) for a in (math.tau * i / 14 for i in range(15))]
    p.limb([(*q, .0022) for q in ring], BRIGHT, sides=6)


def frag(c):
    p = Gun()
    # A cast body with deep grooves, so that it breaks up.
    p.lathe([(-.066, .012), (-.064, .03), (-.05, .048), (-.02, .059), (.012, .058), (.038, .046), (.054, .028), (.058, .016)], OLIVE, axis='y', sides=32)
    for y, r in ((-.042, .053), (-.014, .061), (.014, .0595), (.038, .048)):
        for i in range(10):
            a = math.tau * i / 10
            p.box(.026, .021, .012, math.sin(a) * r, y, math.cos(a) * r, OLIVE, r=(0, math.degrees(a), 0), bevel=.004)
    p.lathe([(.05, .0305), (.05, .032), (.056, .031), (.056, .029)], YELLOW, axis='y', sides=28)
    fuse(p, .056, .05)
    finish(p, 'frag', c, reach=.06)


def molotov(c):
    p = Gun()
    p.lathe([(-.1, .0), (-.1, .038), (-.094, .043), (.02, .043), (.04, .038), (.062, .021), (.075, .0165), (.115, .0155), (.118, .019), (.128, .019), (.13, .013)], GLASS, axis='y', sides=28)
    # A torn label.
    p.lathe([(-.065, .0434), (-.065, .0442), (-.005, .0442), (-.005, .0434)], 0x9a8a66, axis='y', sides=28)
    p.lathe([(-.048, .0443), (-.048, .0446), (-.03, .0446), (-.03, .0443)], 0x6d1f14, axis='y', sides=28)
    # A soaked rag stuffed down the neck, its end alight.
    p.limb([(0, .11, 0, .013), (.002, .145, .002, .016), (.014, .17, .006, .014), (.03, .172, .012, .01), (.044, .15, .016, .012), (.05, .118, .018, .007)], RAG, sides=7)
    p.limb([(0, .14, 0, .012), (-.012, .165, -.008, .011), (-.03, .165, -.012, .007)], RAG, sides=6)
    p.ball(.012, .012, .184, .004, 0xff9a40, scale=(1, 1.4, 1), sub=2, slot='glow')
    p.lathe([(.083, .017), (.083, .0195), (.092, .0195), (.092, .017)], 0x3a332a, axis='y', sides=16)
    finish(p, 'molotov', c, reach=.06)


def ice(c):
    p = Gun()
    # A pressure flask of something very cold in a steel cage, frosted over.
    p.lathe([(-.075, .0), (-.075, .03), (-.07, .036), (.045, .036), (.058, .026), (.062, .014)], FROST, axis='y', sides=26)
    for y in (-.07, -.012, .046):
        p.lathe([(y - .006, .036), (y - .006, .0435), (y + .006, .0435), (y + .006, .036)], STEEL, axis='y', sides=26)
    for i in range(6):
        a = math.tau * i / 6 + .26
        p.box(.009, .124, .006, math.sin(a) * .041, -.012, math.cos(a) * .041, STEEL, r=(0, math.degrees(a), 0), bevel=.002)
        # The glow of the flask shows between the bars.
        b = a + math.pi / 6
        for y in (-.041, .017):
            p.box(.02, .036, .003, math.sin(b) * .0362, y, math.cos(b) * .0362, COLD, r=(0, math.degrees(b), 0), bevel=.001, slot='glow')
    fuse(p, .06, .043)
    finish(p, 'ice', c, reach=.06)


if __name__ == '__main__':
    bpy.ops.wm.read_factory_settings(use_empty=True)
    c = fresh('throwables')
    frag(c); molotov(c); ice(c)
    for o in c.objects:
        o.scale = (2, 2, 2)
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        print(o.name, o['tris'], 'triangles')
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(HERE, '..', 'src', 'assets', 'models', 'throwables.glb'), export_format='GLB', use_selection=True, export_yup=True,
                              export_texcoords=True, export_normals=True, export_vertex_color='ACTIVE', export_all_vertex_colors=False,
                              export_animations=False, export_skins=False, export_morph=False, export_extras=False, export_cameras=False, export_lights=False)
    if '--' in sys.argv:
        import preview
        s = preview.scene()
        preview.textured(os.path.join(HERE, '..', 'src', 'assets', 'models'))
        for i, name in enumerate(('frag', 'molotov', 'ice')):
            preview.put(s, name, preview.at((i - 1) * .34, .22, 0, (0, 30, 0)))
        preview.shoot(s, sys.argv[-1], (0, .24, 0), 1.7, pitch=18, size=(1300, 800), samples=24)
