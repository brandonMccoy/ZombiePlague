"""Models the vans and the concrete mixer of the city center in level 6, nose at +x. Footprints match src/data/props.ts and PLAZA in src/data/anchor.ts.

    blender --background --python art/cityvans.py

Writes src/assets/models/cityvans.glb. Lettering is added by the game, see src/assets/city.ts.
"""
import math, os, sys
import bpy, numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
from lib import fresh, rnd
from props import CHROME, GLASS, Piece, out
from vehicles import LENS, TAIL, TRIM, pane, shell, wheel
from towncars import UNDER, axle, cab


def van(p, L, w, top, body, dark=False):
    """A tall panel van. Its cab is in front, and the box behind it is one with it."""
    h = L / 2; ax = (-h + 1.05, h - .95); r = .37
    shell(p, [(-h + .02, w * .93, .52, top - .08, .14), (-h + .08, w * .985, .46, top - .02, .15), (-h + .5, w, .44, top, .16), (h - 2.05, w, .44, top, .16), (h - 1.75, w * .985, .44, top - .05, .17), (h - 1.45, w * .96, .44, top - .32, .17), (h - .95, w * .94, .44, 1.42, .14), (h - .8, w * .93, .44, 1.3, .13), (h - .3, w * .9, .44, 1.12, .12), (h - .08, w * .84, .47, .98, .12), (h - .02, w * .76, .52, .88, .1)], (body, 'metal', 'paint'), [(ax[0], r + .02, r + .11), (ax[1], r + .02, r + .11)])
    p.sheet([[Vector((h - 1.45 + a + .014, y + .024, z * w * k)) for z in (-.86, -.43, 0, .43, .86)] for a, y, k in ((.47, 1.46, .95), (.24, 1.82, .95), (.02, 2.14 * top / 2.45, .93))], (GLASS, 'glass', 'paint'), away=lambda q: Vector((1, .7, 0)))
    for z in (-.35, .4): p.limb([(h - .93, 1.45, z, .011), (h - 1.12, 1.76, z - .42, .008)], TRIM, sides=5, mat='rubber')
    for m in (-1, 1):
        p.sheet([[Vector((x, y, m * z)) for x, y, z in row] for row in (((h - 1.98, 1.4, w * 1.004), (h - 1.0, 1.4, w * .952)), ((h - 1.98, 2.02, w * 1.0), (h - 1.4, 2.02, w * .964)))], (GLASS, 'glass', 'paint'), away=lambda q: Vector((0, 0, m)))
        p.limb([(h - 2.06, .56, m * w * 1.003, .007), (h - 2.06, 2.12, m * w * 1.003, .007), (h - 1.44, 2.12, m * w * .966, .007), (h - .96, 1.38, m * w * .95, .007), (h - 1.4, .7, m * w * .97, .007)], 0x0c0d0e, sides=4, mat='rubber')
        p.box(.16, .035, .03, h - 1.92, 1.24, m * w * 1.008, 0x26282b, bevel=.008, mat='rubber'); p.box(.1, .3, .18, h - 1.05, 1.52, m * (w + .1), 0x1c1e20, bevel=.03, segs=3, mat='rubber'); p.limb([(h - 1.12, 1.4, m * w * .95, .013), (h - 1.05, 1.42, m * (w + .06), .013)], TRIM, sides=5, mat='rubber')
        p.box(.05, .2, .32, h - .06, .84, m * w * .66, 0x6a6e70, bevel=.02, mat='gun'); p.box(.05, .16, .26, h - .04, .84, m * w * .66, LENS, bevel=.025, segs=3, mat='glass'); p.box(.04, .36, .11, -h + .03, 1.0, m * w * .88, TAIL, bevel=.014, mat='glass')
        p.box(L - 3.0, .07, .03, -.5, .78, m * (w + .008), TRIM, bevel=.012, mat='rubber')
        for x in ax: p.lathe([(-.13, r + .12), (.0, r + .12)], 0x0b0c0d, (x, r + .02, m * (w - .28)), sides=22, mat='rubber'); wheel(p, x, m * (w - .13), r, .23, flat=dark and x < 0 and m > 0); p.limb([(x + math.cos(a) * (r + .12), r + .02 + math.sin(a) * (r + .12), m * (w * (1 if x < 0 else .945) + .003), .018) for a in np.linspace(.1, math.pi - .1, 13)], 0x26282b, sides=6, mat='rubber')
        # Rear doors with their windows.
        pane(p, w * .62, .5, -h + .012, top - .62, m * w * .46, across=True, r=(0, 0, 0)); p.limb([(-h + .004, .6, m * .025, .007), (-h + .004, top - .16, m * .025, .007)], 0x0c0d0e, sides=4, mat='rubber'); p.box(.05, .5, .04, -h - .01, 1.25, m * .13, CHROME, bevel=.01, mat='gun')
    p.box(L - .5, .26, w * 1.3, 0, .5, 0, UNDER, bevel=0, mat='rubber'); p.box(.14, .2, w * 1.86, h - .02, .52, 0, 0x2a2c2e, bevel=.05, segs=3, mat='rubber'); p.box(.12, .16, w * 1.9, -h - .02, .5, 0, 0x2a2c2e, bevel=.04, segs=3, mat='rubber'); p.box(.04, .2, .9, h - .01, .84, 0, 0x08090a, bevel=.01, mat='rubber')
    for i in range(5): p.box(.02, .012, .86, h + .012, .77 + i * .035, 0, 0x54585c, bevel=0, mat='gun')
    return h, ax


def rack(p, x0, x1, w, y):
    for m in (-1, 1): p.limb([(x0, y + .12, m * w, .022), (x1, y + .12, m * w, .022)], 0x9a9ea2, sides=6, mat='gun')
    for x in np.linspace(x0, x1, 5): p.limb([(x, y, -w, .018), (x, y + .12, -w, .018), (x, y + .12, w, .018), (x, y, w, .018)], 0x9a9ea2, sides=5, mat='gun')


def newsvan(c):
    """5.4 by 2.1 m, 2.6 m high, with a dish on its roof."""
    p = Piece(); white, red = 0xdcdee2, 0xb3121a; w, top = 1.0, 2.36; h, _ = van(p, 5.4, w, top, white)
    for m in (-1, 1): p.box(3.4, .34, .012, -.95, 1.12, m * (w + .004), red, bevel=0, mat='metal'); p.box(3.4, .05, .012, -.95, 1.36, m * (w + .004), 0x12183a, bevel=0, mat='metal')
    rack(p, -2.4, .5, .78, top - .01); p.box(.7, .22, .6, -.1, top + .12, .3, 0xb8bcc0, bevel=.03, mat='metal')
    # The dish, on its foot, looks up and back.
    p.cyl(.16, .2, .16, -1.55, top + .06, 0, 0x55585c, sides=14, mat='gun'); p.cyl(.05, .05, .34, -1.55, top + .24, 0, 0x8a8e92, sides=8, mat='gun'); a = math.radians(38)
    ring = lambda r, d: [Vector((-1.55 - math.cos(a) * d + math.sin(a) * math.cos(t) * r, top + .48 + math.sin(a) * d + math.cos(a) * math.cos(t) * r, math.sin(t) * r)) for t in np.linspace(0, math.tau, 25)]
    face = [ring(r, .32 * r * r) for r in (.02, .25, .45, .62, .74)]; p.sheet(face, (0xd8dade, 'metal', 'paint'), away=lambda q: Vector((-math.cos(a), math.sin(a), 0))); p.sheet([[v - Vector((-math.cos(a), math.sin(a), 0)) * .02 for v in r] for r in face], (0x8a8e92, 'metal', 'paint'), away=lambda q: Vector((math.cos(a), -math.sin(a), 0)))
    f = Vector((-1.55 - math.cos(a) * .62, top + .48 + math.sin(a) * .62, 0))
    for v in (ring(.72, .16)[0], ring(.72, .16)[8], ring(.72, .16)[16]): p.limb([(*v, .012), (*f, .012)], 0x55585c, sides=5, mat='gun')
    p.ball(.06, *f, 0x2a2c2e, sub=1, mat='rubber'); out(p, 'newsvan1', c, reach=1.0)


def riotvan(c):
    """6 by 2.4 m: dark, with wire over its glass."""
    p = Piece(); navy = 0x18202c; w, top = 1.1, 2.5; h, _ = van(p, 5.9, w, top, navy, True)
    for m in (-1, 1):
        p.box(3.7, .3, .012, -1.0, 1.05, m * (w + .004), 0xd8dadc, bevel=0, mat='metal')
        for i in range(3):
            x = -2.3 + i * 1.15; pane(p, .86, .5, x, 1.92, m * (w + .004)); p.limb([(x - .46, 1.62, m * (w + .05), .014), (x + .46, 1.62, m * (w + .05), .014), (x + .46, 2.22, m * (w + .05), .014), (x - .46, 2.22, m * (w + .05), .014), (x - .46, 1.62, m * (w + .05), .014)], 0x3a3e42, sides=5, mat='gun')
            for k in range(7): p.limb([(x - .4 + k * .133, 1.62, m * (w + .05), .007), (x - .4 + k * .133, 2.22, m * (w + .05), .007)], 0x3a3e42, sides=4, mat='gun')
    # A guard before the windscreen, folded down, and a ram in front.
    for z in np.linspace(-.85, .85, 12): p.limb([(h - .9, 1.5, z, .009), (h - 1.42, 2.28, z, .009)], 0x3a3e42, sides=4, mat='gun')
    for a in (0, .5, 1): p.limb([(h - .9 - .52 * a, 1.5 + .78 * a, -.9, .014), (h - .9 - .52 * a, 1.5 + .78 * a, .9, .014)], 0x3a3e42, sides=5, mat='gun')
    for y in (.5, .78, 1.06): p.limb([(h + .1, y, -.9, .035), (h + .16, y, 0, .035), (h + .1, y, .9, .035)], 0x24272a, sides=7, mat='gun')
    for z in (-.7, .7): p.limb([(h + .1, .4, z, .04), (h + .1, 1.14, z, .04)], 0x24272a, sides=7, mat='gun')
    p.box(.34, .1, 1.7, h - 1.95, top + .05, 0, 0x101214, bevel=.02, mat='rubber')
    for m, col in ((-1, 0x3f7dff), (1, 0xff3b30)): p.box(.28, .14, .66, h - 1.95, top + .15, m * .48, col, bevel=.045, segs=3, slot='glow')
    p.box(1.0, .16, 1.0, -1.6, top + .07, 0, 0x2a2e34, bevel=.05, segs=3); p.box(.5, .1, .5, -.2, top + .05, 0, 0x2a2e34, bevel=.03); out(p, 'riotvan1', c, reach=1.1)


def mixer(c):
    """A concrete mixer whose drum still drips. 8 by 2.6 m."""
    p = Piece(); cab(p, .35, 0xb87818, 1.18); axle(p, 2.95, 1.18, .5, False)
    for x in (-1.3, -2.5): axle(p, x, 1.18)
    p.box(4.6, .22, .9, -1.6, .95, 0, 0x1a1b1d, bevel=.01, mat='gun'); lay = math.radians(14); n = 26; prof = [(-2.15, .5), (-2.1, .62), (-1.5, .92), (-.7, 1.16), (.2, 1.2), (.9, 1.0), (1.55, .62), (1.62, .3), (1.62, .0)]
    c0 = Vector((-1.55, 2.15, 0)); spin = lambda x, r, t: c0 + Vector((x * math.cos(lay) + math.cos(t) * r * math.sin(lay), -x * math.sin(lay) + math.cos(t) * r * math.cos(lay), math.sin(t) * r))
    ribs = [[spin(x, r, t) for t in np.linspace(0, math.tau, n + 1)] for x, r in [(float(x), float(np.interp(x, [q[0] for q in prof], [q[1] for q in prof]))) for x in np.linspace(-2.15, 1.62, 16)]]
    p.sheet(ribs, lambda i, j: (0xc8c4b8 if (j + i * 2) % 13 < 9 else 0xa83a1c, 'metal', 'paint'), away=lambda q: Vector((0, q.y - c0.y, q.z)) + Vector((.05, 0, 0))); p.sheet([ribs[0], [spin(-1.9, .1, t) for t in np.linspace(0, math.tau, n + 1)]], (0x2a2826, 'rust', 'paint'), away=lambda q: Vector((-1, .2, 0)))
    p.limb([(*spin(x, float(np.interp(x, [q[0] for q in prof], [q[1] for q in prof])) + .02, x * 3.4), .035) for x in np.linspace(-2.0, 1.5, 40)], 0x8a8678, sides=5, mat='metal')
    for m in (-1, 1): p.limb([(-3.5, 1.0, m * .8, .06), (-3.35, 2.5, m * .5, .06)], 0x3a3c3e, sides=7, mat='gun'); p.limb([(-3.4, 1.0, m * .7, .05), (-2.5, 1.9, m * .85, .05)], 0x3a3c3e, sides=7, mat='gun'); p.sweep([(-1.9 + math.cos(a) * 1.25, .5 + math.sin(a) * .72, m * 1.02) for a in np.linspace(.1, math.pi - .1, 11)], [(-.24, 0), (.2, 0), (.2, .04), (-.24, .04)], 0x2a2c2e, mat='metal')
    p.box(.5, .7, .5, .1, 1.5, 0, 0x3a3c3e, bevel=.04, mat='gun'); p.box(.9, .06, .6, -3.75, 2.62, 0, 0xb87818, r=(0, 0, 24), bevel=.01, mat='metal'); p.sheet([[Vector((-3.65 - t * .75, 2.15 - t * 1.45, math.cos(a) * .26)) + Vector((0, math.sin(a) * -.2, 0)) for a in np.linspace(0, math.pi, 7)] for t in np.linspace(0, 1, 5)], (0x9a968a, 'metal', 'paint'), away=lambda q: Vector((-.4, -1, 0)))
    for m in (-1, 1): p.box(.06, .16, .3, -3.88, 1.0, m * .85, TAIL, bevel=.02, mat='glass')
    p.box(.12, .16, 2.2, -3.8, .8, 0, 0x26282b, bevel=.02, mat='gun'); out(p, 'mixer1', c, reach=1.2)


if __name__ == '__main__':
    bpy.ops.wm.read_factory_settings(use_empty=True)
    c = fresh('cityvans'); newsvan(c); riotvan(c); mixer(c)
    for o in c.objects: o.select_set(True); print('AD', o.name, o['tris'], [round(x, 2) for x in o.dimensions])
    bpy.ops.export_scene.gltf(filepath=os.path.join(HERE, '..', 'src', 'assets', 'models', 'cityvans.glb'), export_format='GLB', use_selection=True, export_yup=True, export_texcoords=True, export_normals=True, export_vertex_color='ACTIVE', export_all_vertex_colors=False,
                              export_animations=False, export_skins=False, export_morph=False, export_extras=False, export_cameras=False, export_lights=False)
