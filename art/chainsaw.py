"""Models the chainsaw and exports src/assets/models/chainsaw.glb. Its chain runs, so the game lays that itself, see src/assets/chainsaw.ts.

    blender --background --python art/chainsaw.py [-- picture.png]

The grip is at the origin and the bar points along +z, with the player's left at +x. The path of the chain is repeated in src/assets/chainsaw.ts.
"""
import math, os, random, sys
import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
from lib import finish, fresh
from weapons import BLACK, BRIGHT, STEEL, Gun

DARK, RUBBER, RED, CREAM, SOOT, BLOOD = 0x15171a, 0x1b1c1f, 0x74200f, 0x9a8d6c, 0x0c0b0a, 0x4a0806
ALONG, ACROSS = (90, 0, 0), (0, 0, 90)


def oval(z0, z1, r0, r1, n=14):
    """The outline of a bar, round at both ends, as (z, y)."""
    return [(z0 - math.sin(math.pi * i / n) * r0, r0 * -math.cos(math.pi * i / n)) for i in range(n + 1)] + [(z1 + math.sin(math.pi * i / n) * r1, r1 * math.cos(math.pi * i / n)) for i in range(n + 1)]


def body(c):
    p = Gun()
    # The rear handle: an upright grip with the throttle in front of it, closed by a guard below.
    p.limb([(0, .085, -.045, .02), (0, .05, -.03, .0185), (0, 0, -.012, .018), (0, -.05, .004, .0185), (0, -.085, .02, .02)], RUBBER, sides=14)
    for i in range(5):
        p.lathe([(-.003, .0185), (-.003, .0205), (.003, .0205), (.003, .0185)], DARK, (0, .035 - i * .019, -.0245 + i * .0062), axis='y', sides=14)
    p.limb([(0, .092, -.045, .02), (0, .11, -.01, .019), (0, .115, .05, .02), (0, .11, .1, .022)], RED, sides=14)
    p.limb([(0, -.085, .018, .019), (0, -.1, .05, .016), (0, -.092, .1, .017), (0, -.07, .14, .02)], RED, sides=12)
    p.box(.012, .045, .012, 0, .035, .018, BRIGHT, r=(-14, 0, 0), bevel=.003)
    p.box(.014, .012, .05, 0, .132, -.005, DARK, r=(6, 0, 0), bevel=.004)
    # The engine: a housing worn to the metal at its edges, its fins and the cover of the starter to the left, the clutch to the right.
    p.box(.15, .15, .2, .005, .03, .205, RED, bevel=.022, taper=.92)
    p.box(.12, .055, .17, .0, .125, .2, CREAM, bevel=.018, taper=.85)
    p.box(.1, .03, .12, .0, .158, .19, RED, bevel=.012, taper=.8)
    p.lathe([(.075, .001), (.075, .066), (.082, .07), (.098, .064), (.103, .05), (.104, .001)], CREAM, (0, .03, .2), axis='x', sides=30)
    for i in range(12):
        a = math.tau * i / 12
        p.box(.004, .007, .026, .1035, .03 + math.sin(a) * .036, .2 + math.cos(a) * .036, SOOT, r=(-math.degrees(a), 0, 0), bevel=0)
    p.cyl(.011, .011, .012, .107, .03, .2, BRIGHT, r=ACROSS, sides=8)
    p.box(.012, .02, .036, .086, .09, .13, BLACK, r=(20, 0, 0), bevel=.004)
    for i in range(6):
        p.box(.11, .005, .1, 0, .075 - i * .014, .325, STEEL, bevel=.001)
    # A muffler that has burnt itself black and blue.
    p.box(.1, .075, .055, .012, .03, .36, SOOT, bevel=.01)
    p.box(.07, .03, .012, .012, .03, .392, 0x3a2c22, bevel=.003)
    for m in (-1, 0, 1): p.box(.014, .006, .004, .012 + m * .02, .03, .399, 0x050403, bevel=0)
    # Caps for fuel and oil, and bolts all over.
    for z, y in ((.145, -.032), (.265, -.032)):
        p.lathe([(.078, .001), (.078, .02), (.09, .02), (.092, .016), (.092, .001)], BLACK, (0, y, z), axis='x', sides=12)
    for x, y, z in ((.083, .085, .12), (.083, .085, .285), (.083, -.03, .205), (-.07, .09, .12), (-.07, .09, .29)):
        p.cyl(.006, .006, .008, x, y, z, BRIGHT, r=ACROSS, sides=6)
    # The cover over the clutch, and the bar it clamps.
    p.box(.03, .12, .19, -.086, .012, .22, CREAM, bevel=.012)
    for z in (.2, .25): p.cyl(.011, .011, .014, -.104, .012, z, BRIGHT, r=ACROSS, sides=6)
    p.box(.004, .028, .1, -.1025, .046, .2, RED, bevel=.001)
    for i in range(3): p.box(.008, .02, .012, -.066, .0 + i * .018, .312 + i * .004, STEEL, r=(12, 0, 0), bevel=.001)
    n = oval(.3, .885, .036, .03)
    for a, b in ((-.0655, -.0585),):
        rows = [[(a, .012 + y, z) for z, y in n], [(b, .012 + y, z) for z, y in n]]
        p.sheet(rows, 0x7c7e82, closed=False, away=lambda m: Vector((0, m.y - .012, (m.z - .6) * .1)))
    for s, x in ((-1, -.0657), (1, -.0583)):
        for i in range(24):
            z0, z1 = .3 + i * .0244, .3 + (i + 1) * .0244
            r0, r1 = .036 - .006 * i / 24, .036 - .006 * (i + 1) / 24
            p.box(.0012, r0 + r1, z1 - z0, x, .012, (z0 + z1) / 2, 0x86888c, bevel=0, var=.1)
    p.lathe([(-.0668, .001), (-.0668, .024), (-.0572, .024), (-.0572, .001)], 0x86888c, (0, .012, .888), axis='x', sides=20)
    p.cyl(.007, .007, .0115, -.062, .012, .888, DARK, r=ACROSS, sides=10)
    p.box(.0014, .02, .13, -.0664, .012, .5, RED, bevel=0)
    # The front handle: a tube from under the left side over the top to the right, wrapped where it is held, and the guard before it.
    p.limb([(.085, -.055, .235, .0125), (.112, -.01, .235, .0125), (.12, .07, .232, .0125), (.112, .16, .228, .0125), (.085, .205, .226, .013)], BLACK, sides=12)
    p.limb([(.085, .205, .226, .0145), (.06, .218, .226, .0155), (0, .222, .226, .0155), (-.05, .22, .226, .015)], RUBBER, sides=14)
    p.limb([(-.05, .22, .226, .0125), (-.08, .205, .226, .0125), (-.093, .16, .23, .0125), (-.092, .08, .24, .0125)], BLACK, sides=12)
    p.limb([(.085, .1, .3, .008), (.088, .18, .322, .008), (.07, .245, .336, .008), (0, .258, .34, .008), (-.065, .245, .336, .008), (-.08, .18, .322, .008), (-.078, .1, .3, .008)], DARK, sides=8)
    p.box(.125, .075, .006, 0, .212, .332, BLACK, r=(-12, 0, 0), bevel=.003)
    # What it has been used for.
    luck = random.Random(5)
    for _ in range(70):
        a = luck.choice(('cover', 'bar', 'bar', 'top', 'guard')); q = luck.uniform(.002, .011) * luck.choice((.5, 1, 1.4))
        if a == 'cover': p.cyl(q, q, .001, -.1022, luck.uniform(-.03, .055), luck.uniform(.15, .3), BLOOD, r=ACROSS, sides=9, var=.3)
        elif a == 'bar': p.cyl(q, q, .001, -.0665, luck.uniform(-.008, .032), luck.uniform(.33, .87), BLOOD, r=ACROSS, sides=9, var=.3)
        elif a == 'top': p.cyl(q, q, .001, luck.uniform(-.035, .035), .1735, luck.uniform(.15, .23), BLOOD, sides=9, var=.3)
        else: p.cyl(q, q, .001, luck.uniform(-.05, .05), luck.uniform(.19, .235), .3365, BLOOD, r=(78, 0, 0), sides=9, var=.3)
    finish(p, 'chainsaw', c, reach=.12)



def gascan(c):
    """The red plastic can that its gas comes in, as large as other pickups, with its middle at the origin."""
    p, PLASTIC, WORN, YELLOW = Gun(), 0x8a1c10, 0x5e130b, 0xb08a1c
    p.box(.46, .4, .25, 0, -.04, 0, PLASTIC, bevel=.045)
    p.box(.4, .12, .2, 0, .19, 0, PLASTIC, bevel=.04, taper=.8)
    for s in (-1, 1):
        # Ribs pressed into both faces, and a label nobody can read any more.
        for y in (-.17, -.12, .07): p.box(.36, .016, .012, 0, y, s * .126, WORN, bevel=.005)
        p.box(.2, .11, .006, -.04, -.025, s * .127, 0x8d8468, bevel=.002)
        p.box(.15, .022, .008, -.04, -.005, s * .128, 0x1a1816, bevel=0)
    p.limb([(-.16, .2, 0, .022), (-.15, .275, 0, .021), (-.09, .3, 0, .021), (.03, .3, 0, .021), (.07, .24, 0, .022)], PLASTIC, sides=12)
    p.cyl(.044, .044, .05, .15, .265, 0, YELLOW, sides=16)
    p.limb([(.15, .28, 0, .022), (.17, .33, 0, .02), (.235, .385, 0, .016), (.29, .42, 0, .013)], YELLOW, sides=12)
    luck = random.Random(9)
    for _ in range(16): p.cyl(.004 + luck.random() * .014, .004, .001, luck.uniform(-.18, .18), luck.uniform(-.2, .13), .1262, SOOT, r=ALONG, sides=8, var=.3)
    finish(p, 'sawgas', c, reach=.2)


if __name__ == '__main__':
    bpy.ops.wm.read_factory_settings(use_empty=True)
    c = fresh('chainsaw')
    body(c)
    gascan(c)
    for o in c.objects:
        o.select_set(True)
        print(o.name, o['tris'], 'triangles')
    out = os.path.join(HERE, '..', 'src', 'assets', 'models')
    bpy.ops.export_scene.gltf(filepath=os.path.join(out, 'chainsaw.glb'), export_format='GLB', use_selection=True, export_yup=True,
                              export_texcoords=True, export_normals=True, export_vertex_color='ACTIVE', export_all_vertex_colors=False,
                              export_animations=False, export_skins=False, export_morph=False, export_extras=False, export_cameras=False, export_lights=False)
    if '--' in sys.argv:
        import preview
        s = preview.scene()
        preview.textured(out)
        for i, turn in enumerate((90, -90, 35)):
            x, z = ((-.55, 0), (.55, 0), (0, .8))[i]
            preview.put(s, 'chainsaw', preview.at(x, .5, z, (0, turn, 0)))
        preview.put(s, 'sawgas', preview.at(1.1, .5, .1, (0, 25, 0)))
        preview.shoot(s, sys.argv[-1], (0, .5, .35), 2.7, pitch=28, size=(1500, 900), samples=24)
