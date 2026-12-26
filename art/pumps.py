"""Models what the boss of level 4 fights with and around: pumps, nozzle, gas can and the doors of the store. y is up and the front faces +z, as in the game.

    blender --background --python art/pumps.py

Writes src/assets/models/pumps.glb. src/assets/station.ts puts it together, and has the points where the hose joins.
"""
import math, os, sys
import bpy, numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
from lib import fresh, rnd
from props import CHROME, GLASS, RUST, Piece, out

RED, BONE, DARK, HOSE, YELLOW = 0x9a2a1c, 0xc9c0a4, 0x17181a, 0x14110f, 0xc09a28


def island(c):
    """Raised concrete under a pump, with a steel post at each end. 2.6 by 1.1 m."""
    p = Piece(); p.box(2.6, .15, 1.1, 0, .075, 0, 0x8a867c, bevel=.03, mat='concrete')
    for m in (-1, 1): p.box(2.5, .1, .012, 0, .08, m * .551, YELLOW, bevel=0, mat='metal')
    for m in (-1, 1):
        p.lathe([(.14, .085), (1.0, .085), (1.06, .06), (1.08, 0)], YELLOW, (m * 1.12, 0, 0), axis='y', sides=14, mat='metal')
        for y in (.45, .72): p.lathe([(y, .088), (y + .1, .088)], DARK, (m * 1.12, 0, 0), axis='y', sides=14, mat='metal')
    out(p, 'pumpisland1', c)


def pump(c, name, dead):
    """Stands on its island, so its feet are at .15. The hose comes out at (.32, .55, .3), and the nozzle hangs at its front."""
    p = Piece(); red, bone = (0x4a2a22, 0x5c5446) if dead else (RED, BONE); m = 'metal'
    p.box(.98, .12, .6, 0, .21, 0, DARK, bevel=.01, mat='metal'); p.box(.9, .82, .52, 0, .68, 0, red, bevel=.03, mat=m)
    for s in (-1, 1):
        if dead and s > 0:  # Its door is gone, with pipes and a meter behind.
            p.box(.7, .6, .02, 0, .68, .262, 0x0a0a0a, bevel=0, mat='rust'); p.lathe([(-.05, .13), (.04, .13), (.06, .08)], 0x5a4a3c, (-.12, .74, .3), sides=16, mat='rust'); p.limb([(-.3, .4, .29, .025), (-.28, .7, .3, .025), (.05, .9, .3, .025), (.24, .6, .31, .025), (.24, .4, .3, .025)], 0x6a4a30, sides=7, mat='rust'); continue
        p.box(.76, .66, .025, 0, .68, s * .265, red, bevel=.012, mat=m); p.box(.1, .025, .03, .27, .72, s * .285, CHROME, bevel=.008, mat='gun')
    # The neck, then the head with the counters.
    p.box(.8, .1, .42, 0, 1.13, 0, DARK, bevel=.01, mat='metal'); p.box(.96, .62, .54, 0, 1.48, 0, bone, bevel=.04, segs=3, mat=m)
    for s in (-1, 1):
        p.box(.74, .3, .02, -.06, 1.57, s * .272, 0x0c0e0f, bevel=.008, mat='rubber')
        if dead: p.box(.3, .22, .015, -.2, 1.56, s * .284, 0x20262a, r=(0, 0, 9), bevel=0, mat='glass')
        else:
            for y in (1.645, 1.52): p.box(.52, .085, .012, -.08, y, s * .286, 0xd8c890, bevel=0, slot='glow')
            for y, w in ((1.645, .4), (1.52, .33)):
                for i in range(int(w / .07)): p.box(.028, .05, .006, .14 - i * .07, y, s * .294, 0x17140c, bevel=0, mat='rubber')
        for i, k in enumerate((0x2f6a3a, 0xb8b4a4, 0xa02a1c)): p.box(.13, .07, .02, -.3 + i * .18, 1.3, s * .275, 0x2a2622 if dead else k, bevel=.012, mat='metal')
        if not dead: p.box(.1, .13, .02, .33, 1.33, s * .275, 0x26282a, bevel=.01, mat='metal')
    # The sign on top.
    if dead: p.box(.7, .2, .14, .1, 1.87, .04, 0x3a322a, r=(14, 0, -17), bevel=.02, mat='rust')
    else: p.box(1.0, .05, .3, 0, 1.815, 0, DARK, bevel=.01, mat='metal'); p.box(.94, .22, .2, 0, 1.95, 0, 0xe8d8a0, bevel=.02, slot='glow'); p.box(.98, .04, .24, 0, 2.08, 0, red, bevel=.01, mat='metal')
    # A cradle for the nozzle at the front, and the socket of the hose beside it.
    p.box(.2, .34, .06, -.3, .93, .3, DARK, bevel=.015, mat='rubber'); p.box(.17, .03, .12, -.3, .78, .36, CHROME, bevel=.008, mat='gun')
    p.lathe([(.27, .06), (.3, .06), (.305, .042), (.35, .038)], CHROME, (.32, .55, 0), sides=12, mat='gun')
    if dead:
        p.limb([(.32, .55, .32, .028), (.33, .5, .42, .028), (.36, .28, .46, .028), (.42, .18, .42, .028), (.7, .18, .36, .028)], HOSE, sides=8, mat='rubber')
        for i in range(5): x = -.25 + i * .09; p.limb([(x, 1.42, .27, .008), (x + .02, 1.3 - .05 * i, .36, .008), (x + rnd.uniform(-.05, .05), 1.12 - .06 * i, .33 + .02 * i, .008)], (0xa03020, 0x2a5a90, 0xc0a030)[i % 3], sides=5, mat='rubber')
    out(p, name, c)


def nozzle_on(p, at=(0, 0, 0), turn=0.0):
    """Grip at the origin, spout along +z, .30 m long. `turn` is degrees it is tipped nose down."""
    a = math.radians(turn); ca, sa = math.cos(a), math.sin(a); P = lambda x, y, z: (at[0] + x, at[1] + y * ca - z * sa, at[2] + y * sa + z * ca); R = (turn, 0, 0)
    def box(w, h, d, x, y, z, col, r=0, **kw): p.box(w, h, d, *P(x, y, z), col, r=(turn + r, 0, 0), **kw)
    limb = lambda pts, col, **kw: p.limb([(*P(*q[:3]), q[3]) for q in pts], col, **kw)
    # Body of cast metal in a rubber sleeve, swelling toward the valve.
    limb([(0, -.03, -.11, .02), (0, -.025, -.095, .024), (0, -.012, -.05, .02), (0, 0, 0, .0195), (0, .012, .04, .026), (0, .02, .07, .031), (0, .024, .1, .027), (0, .026, .115, .018)], 0x7a1f16, sides=14, mat='rubber')
    limb([(0, -.03, -.112, .0225), (0, -.032, -.125, .0225)], CHROME, sides=12, mat='gun'); limb([(0, .026, .112, .021), (0, .027, .124, .021)], CHROME, sides=12, mat='gun')
    limb([(0, .027, .12, .0125), (0, .029, .15, .0125), (0, .03, .17, .012), (0, .027, .19, .0115)], CHROME, sides=12, mat='gun'); limb([(0, .0272, .1885, .009), (0, .027, .1905, .009)], 0x050505, sides=10, mat='rubber')
    for i in range(5): limb([(0, .0278, .128 + i * .0055, .0142), (0, .0279, .1305 + i * .0055, .0142)], 0x8a9094, sides=10, mat='gun')
    # Guard and lever below the grip, and the cap of the valve on top.
    limb([(0, -.045, -.085, .006), (0, -.07, -.06, .006), (0, -.075, 0, .006), (0, -.06, .05, .006), (0, -.012, .075, .006)], 0x2a2c2e, sides=7, mat='gun')
    limb([(0, -.02, .055, .005), (0, -.045, .02, .0055), (0, -.048, -.03, .0055), (0, -.04, -.07, .005)], CHROME, sides=6, mat='gun')
    box(.024, .02, .03, 0, .055, .07, 0x2a2c2e, bevel=.005, mat='gun'); box(.045, .005, .075, 0, .046, .035, 0xc9c0a4, r=-8, bevel=.002, mat='metal')


def hanging(c):
    """The nozzle in its cradle with a loop of hose. Hidden once he has torn it off. Placed like the pump."""
    p = Piece(); nozzle_on(p, (-.3, .95, .39), 72)
    p.limb([(.32, .55, .33, .03), (.32, .53, .42, .03), (.3, .42, .47, .03), (.2, .26, .48, .03), (.05, .2, .48, .03), (-.1, .26, .49, .03), (-.19, .5, .5, .03), (-.24, .85, .5, .03), (-.28, 1.06, .46, .03), (-.3, 1.12, .41, .028), (-.3, 1.1, .375, .025), (-.3, 1.06, .357, .022)], HOSE, sides=9, mat='rubber'); out(p, 'pumphose1', c)


def nozzle(c): p = Piece(); nozzle_on(p); out(p, 'nozzle1', c)


def can(c):
    """A dented can of five gallons, hanging from the middle of its handle. .35 m high."""
    p = Piece(); w, d = .15, .085
    p.rings([(-.345, w * .94, d * .9), (-.335, w, d), (-.24, w * 1.02, d * 1.03), (-.225, w * .99, d * .98), (-.2, w * 1.02, d * 1.03), (-.1, w, d), (-.075, w * .93, d * .9), (-.06, w * .6, d * .55)], RED, sides=20, square=.5, mat='metal')
    for s in (-1, 1): p.box(.17, .1, .006, 0, -.155, s * .087, 0xc9b070, bevel=.002, mat='metal')
    p.limb([(-.085, -.075, 0, .011), (-.075, -.02, 0, .011), (-.045, 0, 0, .0115), (0, 0, 0, .012), (.045, 0, 0, .0115), (.07, -.02, 0, .011), (.075, -.07, 0, .011)], DARK, sides=9, mat='rubber')
    p.limb([(.1, -.09, 0, .024), (.118, -.055, 0, .022), (.13, -.035, 0, .02)], YELLOW, sides=10, mat='rubber'); p.limb([(.128, -.038, 0, .012), (.165, .02, 0, .011), (.21, .035, 0, .009)], YELLOW, sides=9, mat='rubber'); out(p, 'gascan1', c)


def door(c):
    """The frame of one leaf, from its hinge at the origin to 1.29 m along +x. The game puts the glass in."""
    p = Piece(); steel = 0x8d8f8c; w, h, t = 1.29, 2.38, .05
    for x in (.05, w - .05): p.box(.09, h, t, x, h / 2 + .03, 0, steel, bevel=.008, mat='gun')
    for y, k in ((.16, .26), (h - .02, .1)): p.box(w - .16, k, t, w / 2, y, 0, steel, bevel=.006, mat='gun')
    for s in (-1, 1): p.limb([(.1, 1.04, s * .03, .012), (.12, 1.04, s * .085, .014), (w - .12, 1.04, s * .085, .014), (w - .1, 1.04, s * .03, .012)], CHROME, sides=8, mat='gun')
    p.box(.2, .13, .004, w - .3, 1.45, .012, 0xb03020, bevel=0, mat='metal'); p.box(.16, .02, .005, w - .3, 1.45, .014, 0xe8e0c8, bevel=0, mat='metal'); out(p, 'storedoor1', c)


if __name__ == '__main__':
    bpy.ops.wm.read_factory_settings(use_empty=True)
    c = fresh('pumps'); island(c); pump(c, 'gaspump1', False); pump(c, 'gaspump2', True); hanging(c); nozzle(c); can(c); door(c)
    for o in c.objects: o.select_set(True); print('MODEL', o.name, o['tris'], [round(x, 2) for x in o.dimensions])
    bpy.ops.export_scene.gltf(filepath=os.path.join(HERE, '..', 'src', 'assets', 'models', 'pumps.glb'), export_format='GLB', use_selection=True, export_yup=True, export_texcoords=True, export_normals=True, export_vertex_color='ACTIVE', export_all_vertex_colors=False,
                              export_animations=False, export_skins=False, export_morph=False, export_extras=False, export_cameras=False, export_lights=False)
