"""Models the minigun and exports src/assets/models/minigun.glb. It has a file of its own because its barrels turn.

    blender --background --python art/minigun.py [-- picture.png]

The grip is at the origin and the barrels point along +z. The barrels are a second model, centred on the axis they turn about.
AXIS and the muzzle distance are repeated in src/assets/characters.ts.
"""
import math, os, sys
import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
from lib import finish, fresh
from weapons import BLACK, BRIGHT, STEEL, Gun

AXIS, MUZZLE = .06, .92
DARK, RUBBER, OLIVE, BRASS, COPPER = 0x15171a, 0x1b1c1f, 0x4d5638, 0x8f6a2c, 0x7a4226
ALONG = (90, 0, 0)


def around(n, radius, first=0):
    for i in range(n):
        a = math.tau * i / n + first
        yield math.cos(a) * radius, math.sin(a) * radius, math.degrees(a)


def barrels(c):
    p = Gun()
    for x, y, _ in around(6, .046):
        p.lathe([(.27, .0155), (.36, .0155), (.375, .0125), (.62, .0118), (.88, .0112), (.882, .0142), (.918, .0142), (.92, .0125), (.92, .0072), (.885, .0066)], STEEL, (x, y, 0), sides=14)
        p.cyl(.0068, .0068, .004, x, y, .9, 0x050506, r=ALONG, sides=10)
    # The shaft, and the plates that clamp the barrels to it.
    p.cyl(.016, .016, .58, 0, 0, .57, DARK, r=ALONG, sides=14)
    for z, wide in ((.44, .02), (.66, .016), (.845, .02)):
        p.lathe([(z - wide / 2, .02), (z - wide / 2, .062), (z - wide / 2 + .003, .066), (z + wide / 2 - .003, .066), (z + wide / 2, .062), (z + wide / 2, .02)], BLACK, sides=30)
        for x, y, a in around(6, .066, math.pi / 6):
            p.box(.012, .012, wide * .7, x, y, z, BRIGHT, r=(0, 0, a), bevel=.002)
    p.lathe([(.27, .03), (.27, .07), (.3, .07), (.312, .064), (.312, .03)], STEEL, sides=30)
    finish(p, 'minigun.barrels', c, reach=.12)


def body(c):
    p = Gun()
    # Housing round the rotor: a ribbed drum with a bolted collar where the barrels come out.
    p.lathe([(.05, .03), (.05, .066), (.062, .075), (.1, .075), (.104, .08), (.232, .08), (.238, .088), (.268, .088), (.272, .084), (.272, .072), (.26, .07)], STEEL, (0, AXIS, 0), sides=36)
    for i in range(5):
        p.lathe([(.12 + i * .02, .078), (.12 + i * .02, .084), (.127 + i * .02, .084), (.127 + i * .02, .078)], BLACK, (0, AXIS, 0), sides=36)
    for x, y, _ in around(10, .08):
        p.cyl(.0055, .0055, .008, x, AXIS + y, .274, BRIGHT, r=ALONG, sides=6)
    # Electric motor on the right shoulder, with its gearbox and cable.
    p.lathe([(.0, .012), (.0, .03), (.008, .036), (.05, .036), (.055, .039), (.155, .039), (.16, .034), (.2, .034), (.205, .02)], DARK, (-.078, AXIS + .068, 0), sides=24)
    for i in range(4):
        p.lathe([(.068 + i * .022, .037), (.068 + i * .022, .042), (.076 + i * .022, .042), (.076 + i * .022, .037)], 0x3a4048, (-.078, AXIS + .068, 0), sides=24)
    p.box(.07, .06, .034, -.055, AXIS + .052, .21, STEEL, r=(0, 0, 40), bevel=.01)
    p.limb([(-.078, AXIS + .068, .0, .008), (-.085, AXIS + .05, -.045, .008), (-.05, .02, -.06, .008), (-.015, -.0, -.035, .008)], RUBBER, sides=8)
    # Ammunition box slung on the left, and the belt climbing from it into the feeder.
    p.box(.15, .2, .25, .13, -.13, .17, OLIVE, bevel=.012)
    p.box(.158, .022, .258, .13, -.035, .17, 0x3c4430, bevel=.006)
    for z in (.09, .17, .25):
        p.box(.156, .15, .012, .13, -.14, z, 0x424a31, bevel=.003)
    p.box(.03, .05, .012, .13, -.06, .301, BRIGHT, bevel=.003)
    p.box(.012, .02, .11, .21, -.075, .17, DARK, bevel=.004)
    p.box(.06, .05, .12, .07, -.02, .17, BLACK, bevel=.008)
    p.box(.075, .085, .13, .085, AXIS + .012, .17, BLACK, r=(0, 0, -14), bevel=.012)
    path = [(.17, -.02), (.178, .012), (.18, .044), (.174, .075), (.158, .1), (.134, .112), (.11, .104)]
    for i, (x, y) in enumerate(path):
        x0, y0 = path[max(0, i - 1)]
        x1, y1 = path[min(len(path) - 1, i + 1)]
        a = math.degrees(math.atan2(y1 - y0, x1 - x0))
        p.cyl(.0095, .0095, .062, x, y, .155, BRASS, r=ALONG, sides=10)
        p.lathe([(.186, .0085), (.2, .0062), (.215, .004), (.226, .001)], COPPER, (x, y, 0), sides=10)
        p.box(.03, .006, .02, x, y, .16, DARK, r=(0, 0, a), bevel=.001)
    # Frame, rear plate, pistol grip with a guarded trigger, and a stub to brace against the hip.
    p.box(.05, .03, .3, 0, -.03, .1, BLACK, bevel=.006)
    p.box(.105, .125, .02, 0, AXIS - .005, .045, BLACK, bevel=.012)
    p.box(.048, .165, .062, 0, -.085, -.012, RUBBER, r=(14, 0, 0), bevel=.016)
    for i in range(4):
        p.box(.051, .007, .058, 0, -.06 - i * .026, -.018 - i * .0065, DARK, r=(14, 0, 0), bevel=.002)
    p.sweep([(0, -.04, .04), (0, -.085, .046), (0, -.096, .075), (0, -.085, .105), (0, -.04, .11)], [(-.007, -.004), (.007, -.004), (.007, .004), (-.007, .004)], BLACK, up=(1, 0, 0))
    p.box(.012, .035, .013, 0, -.062, .064, 0x8a2a1c, r=(18, 0, 0))
    p.box(.045, .05, .1, 0, AXIS - .01, -.02, BLACK, bevel=.01)
    p.cyl(.016, .016, .1, 0, AXIS - .005, -.1, STEEL, r=ALONG, sides=14)
    p.box(.11, .085, .026, 0, AXIS - .01, -.155, RUBBER, bevel=.012)
    # Carry handle over the top, for the left hand.
    for z in (.13, .33):
        p.box(.02, .1 if z < .2 else .115, .02, 0, AXIS + (.12 if z < .2 else .115), z, BLACK, bevel=.004)
    p.box(.026, .016, .24, 0, AXIS + .172, .23, BLACK, bevel=.005)
    p.cyl(.0175, .0175, .15, 0, AXIS + .172, .235, RUBBER, r=ALONG, sides=16)
    for i in range(6):
        p.cyl(.0192, .0192, .008, 0, AXIS + .172, .18 + i * .022, DARK, r=ALONG, sides=16)
    p.box(.03, .03, .1, 0, AXIS + .082, .285, STEEL, bevel=.006)
    # Warning band and a switch box with its lamp.
    p.lathe([(.241, .0885), (.241, .0892), (.25, .0892), (.25, .0885)], 0xa8842a, (0, AXIS, 0), sides=36)
    p.box(.034, .03, .05, -.04, AXIS + .04, .02, OLIVE, bevel=.004)
    p.cyl(.004, .004, .004, -.04, AXIS + .057, .012, 0xff5040, sides=8, slot='glow')
    finish(p, 'minigun', c, reach=.15)


if __name__ == '__main__':
    bpy.ops.wm.read_factory_settings(use_empty=True)
    c = fresh('minigun')
    body(c)
    barrels(c)
    for o in c.objects:
        o.select_set(True)
        print(o.name, o['tris'], 'triangles')
    bpy.ops.export_scene.gltf(filepath=os.path.join(HERE, '..', 'src', 'assets', 'models', 'minigun.glb'), export_format='GLB', use_selection=True, export_yup=True,
                              export_texcoords=True, export_normals=True, export_vertex_color='ACTIVE', export_all_vertex_colors=False,
                              export_animations=False, export_skins=False, export_morph=False, export_extras=False, export_cameras=False, export_lights=False)
    if '--' in sys.argv:
        import preview
        s = preview.scene()
        preview.textured(os.path.join(HERE, '..', 'src', 'assets', 'models'))
        for i, turn in enumerate((90, -90, 35)):
            x, z = ((-.55, 0), (.55, 0), (0, .9))[i]
            preview.put(s, 'minigun', preview.at(x, .5, z, (0, turn, 0)))
            m = preview.at(x, .5, z, (0, turn, 0))
            preview.put(s, 'minigun.barrels', m @ preview.at(0, AXIS, 0))
        preview.shoot(s, sys.argv[-1], (0, .5, .35), 3.2, pitch=28, size=(1800, 1100))
