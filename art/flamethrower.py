"""Models the flamethrower and exports src/assets/models/flamethrower.glb.

    blender --background --python art/flamethrower.py [-- picture.png]

The grip is at the origin and the nozzle points along +z, ending at the muzzle distance in src/assets/characters.ts.
"""
import math, os, sys
import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
from lib import finish, fresh
from weapons import BLACK, BRIGHT, STEEL, Gun

DARK, RUBBER, OLIVE, RED, BRASS, SOOT = 0x15171a, 0x1b1c1f, 0x4d5638, 0x7a1f16, 0x8f6a2c, 0x0c0b0a
ALONG = (90, 0, 0)


def bottle(p, x, y, z0, z1, r, color):
    """A pressure tank lying along the gun, with domed ends, bands and a valve."""
    p.lathe([(z0, r * .3), (z0 + .008, r * .62), (z0 + .025, r * .9), (z0 + .045, r), (z1 - .045, r), (z1 - .025, r * .9), (z1 - .008, r * .62), (z1, r * .3)], color, (x, y, 0), sides=28)
    for z in (z0 + .07, z1 - .07):
        p.lathe([(z - .009, r), (z - .009, r + .005), (z + .009, r + .005), (z + .009, r)], BLACK, (x, y, 0), sides=28)
    p.cyl(.011, .011, .03, x, y, z1 + .012, BRASS, r=ALONG, sides=8)


def body(c):
    p = Gun()
    # Receiver: a welded box with a pipe running through it.
    p.box(.062, .085, .27, 0, .045, .09, STEEL, bevel=.01)
    p.box(.068, .02, .2, 0, .092, .09, BLACK, bevel=.004)
    for z in (0., .06, .12, .18):
        for m in (-1, 1):
            p.cyl(.006, .006, .006, m * .032, .065, z, BRIGHT, r=(0, 0, 90), sides=6)
    # Barrel pipe inside a shroud with cooling slots, blackened toward the end.
    p.cyl(.017, .017, .5, 0, .055, .46, STEEL, r=ALONG, sides=16)
    p.lathe([(.4, .02), (.4, .036), (.41, .039), (.62, .039), (.63, .036), (.63, .02)], 0x2a2623, (0, .055, 0), sides=22)
    for i in range(5):
        for k in range(6):
            a = math.tau * k / 6 + (i % 2) * .5
            p.box(.013, .004, .024, math.sin(a) * .0385, .055 + math.cos(a) * .0385, .43 + i * .038, SOOT, r=(0, 0, -math.degrees(a)), bevel=0)
    p.lathe([(.69, .018), (.69, .028), (.7, .031), (.745, .036), (.76, .036), (.76, .027), (.72, .016)], SOOT, (0, .055, 0), sides=22)
    p.cyl(.02, .02, .004, 0, .055, .735, 0x050403, r=ALONG, sides=16)
    # Igniter: a gas line to a small burner under the nozzle that stays lit.
    p.limb([(.02, .01, .2, .0055), (.03, -.0, .3, .0055), (.022, .006, .5, .0055), (.0, .002, .67, .0055), (0, .008, .705, .0055)], BRASS, sides=8)
    p.cyl(.011, .008, .04, 0, .004, .72, BRASS, r=(70, 0, 0), sides=12)
    p.cyl(.007, .007, .004, 0, .009, .742, 0xff9a40, r=(70, 0, 0), sides=10, slot='glow')
    p.box(.012, .05, .012, 0, .026, .66, BLACK, bevel=.002)
    # Fuel under the barrel, and a thinner bottle of propellant on the left.
    bottle(p, 0, -.055, .115, .42, .058, RED)
    bottle(p, .078, .035, .0, .27, .032, OLIVE)
    for z in (.18, .35):
        p.box(.03, .075, .016, 0, .015, z, BLACK, bevel=.003)
    p.box(.05, .018, .03, .045, .04, .06, BLACK, bevel=.003)
    p.box(.05, .018, .03, .045, .04, .2, BLACK, bevel=.003)
    p.limb([(.078, .035, .285, .008), (.085, .025, .33, .008), (.06, -.01, .44, .008), (.02, -.05, .455, .008), (0, -.055, .435, .008)], RUBBER, sides=9)
    # Gauge and valve wheel on top.
    p.cyl(.021, .021, .014, -.012, .118, .16, BLACK, r=(60, 0, 0), sides=20)
    p.cyl(.017, .017, .003, -.012, .1215, .154, 0xcfc8b4, r=(-120, 0, 0), sides=20)
    p.box(.003, .013, .002, -.01, .123, .1525, 0xa02018, r=(-30, 0, 30), bevel=0)
    p.lathe([(-.004, .012), (-.004, .02), (.004, .02), (.004, .012)], RED, (.022, .115, .07), axis='y', sides=16)
    p.cyl(.004, .004, .025, .022, .105, .07, BRIGHT, sides=8)
    # Grip, trigger, front handle and a wire stock.
    p.box(.045, .16, .065, 0, -.07, -.015, RUBBER, r=(16, 0, 0), bevel=.016)
    p.sweep([(0, .0, .035), (0, -.045, .04), (0, -.055, .07), (0, -.045, .1), (0, .0, .105)], [(-.007, -.004), (.007, -.004), (.007, .004), (-.007, .004)], BLACK, up=(1, 0, 0))
    p.box(.012, .036, .012, 0, -.02, .062, BRIGHT, r=(18, 0, 0))
    p.box(.036, .1, .036, 0, -.03, .53, BLACK, r=(-6, 0, 0), bevel=.01)
    for i in range(4):
        p.box(.039, .006, .039, 0, -.01 - i * .017, .531 + i * .0015, DARK, r=(-6, 0, 0), bevel=.002)
    for m in (-1, 1):
        p.limb([(m * .022, .06, -.04, .0065), (m * .024, .055, -.2, .0065), (m * .024, .035, -.36, .0065), (m * .022, -.05, -.38, .0065)], STEEL, sides=8)
    p.box(.062, .125, .02, 0, -.005, -.385, RUBBER, r=(-4, 0, 0), bevel=.008)
    # Hazard band on the fuel tank.
    p.lathe([(.255, .0583), (.255, .0588), (.28, .0588), (.28, .0583)], 0xa8842a, (0, -.055, 0), sides=28)
    finish(p, 'flamethrower', c, reach=.15)


if __name__ == '__main__':
    bpy.ops.wm.read_factory_settings(use_empty=True)
    c = fresh('flamethrower')
    body(c)
    for o in c.objects:
        o.select_set(True)
        print(o.name, o['tris'], 'triangles')
    bpy.ops.export_scene.gltf(filepath=os.path.join(HERE, '..', 'src', 'assets', 'models', 'flamethrower.glb'), export_format='GLB', use_selection=True, export_yup=True,
                              export_texcoords=True, export_normals=True, export_vertex_color='ACTIVE', export_all_vertex_colors=False,
                              export_animations=False, export_skins=False, export_morph=False, export_extras=False, export_cameras=False, export_lights=False)
    if '--' in sys.argv:
        import preview
        s = preview.scene()
        preview.textured(os.path.join(HERE, '..', 'src', 'assets', 'models'))
        for i, turn in enumerate((90, -90, 35)):
            x, z = ((-.55, 0), (.55, 0), (0, .8))[i]
            preview.put(s, 'flamethrower', preview.at(x, .5, z, (0, turn, 0)))
        preview.shoot(s, sys.argv[-1], (0, .5, .35), 2.7, pitch=28, size=(1500, 900), samples=24)
