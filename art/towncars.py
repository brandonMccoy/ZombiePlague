"""Models the vehicles of the poor mountain town in level 4, nose at +x. Footprints match src/data/props.ts.

    blender --background --python art/towncars.py

Writes src/assets/models/towncars.glb. The coal that ran out of the truck is made by art/town.py.
"""
import math, os, sys
import bpy, numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
import vehicles
from lib import fresh, rnd
from props import CHROME, GLASS, RUST, W, Piece, out
from vehicles import BLACK, LENS, TAIL, TRIM, Hull, crumple, pane, saloon, shards, shell, wheel

UNDER = 0x0e0f10


def pickup(c, name, body, second, load, burnt=False):
    """A long bed truck older than its driver. 5.4 by 2 m."""
    p = Piece(); L, lift = 5.4, .12; hull = Hull(L, front=1.78, back=-1.62, arch=.44, axle=.36); xs = hull.xs
    rows = crumple([[v + Vector((0, lift, 0)) for v in row] for row in hull.rows()], ((2.5, .8, .5, .5, .1), (-1.9, .8, -.9, .5, .07))); n = len(rows[0]); side = lambda j: min(j, n - 2 - j)
    def paint(i, j):
        mid = (xs[i] + xs[i + 1]) / 2
        if side(j) == 0: return (BLACK, 'rubber', 'paint')
        if side(j) >= 9 and -2.58 < mid < -.62: return None  # the bed is open
        return (second if mid > 1.05 and side(j) > 5 else body, 'metal', 'paint')
    p.sheet(rows, paint, away=lambda q: Vector((q.x * .15, q.y - .65, q.z)))
    for i, m in ((0, -1), (-1, 1)): p.sheet([[v for v in rows[i]], [Vector((v.x, .7, 0)) for v in rows[i]]], (body, 'metal', 'paint'), away=lambda q: Vector((m, 0, 0)))
    p.box(L - .4, .3, 1.42, 0, .5, 0, UNDER, bevel=0, mat='rubber')
    # Bed: ribbed floor, inner walls, rails along the top.
    p.box(1.98, .04, 1.5, -1.6, .74, 0, 0x4a3a30, bevel=0, mat='rust')
    for z in np.linspace(-.62, .62, 8): p.box(1.94, .03, .05, -1.6, .775, z, 0x5a4a3e, bevel=0, mat='rust')
    for m in (-1, 1):
        p.box(2.0, .5, .04, -1.6, .98, m * .76, body, bevel=0, mat='metal'); p.box(2.06, .06, .12, -1.6, 1.24, m * .8, body, bevel=.015, mat='metal'); p.box(2.04, .22, .05, -1.6, 1.12, m * .85, body, bevel=.01, mat='metal')
        p.lathe([(-.1, .42), (.1, .42)], 0x4a3a30, (-1.62, .5, m * .66), sides=18, mat='rust')
    p.box(.05, .5, 1.56, -.6, 1.0, 0, body, bevel=0, mat='metal'); p.box(.06, .52, 1.6, -2.62, 1.0, 0, second, bevel=.02, mat='metal')
    # Cab: pillars, roof and glass.
    fy, hy = 1.06, 1.72; foot, head = [(1.0, .8), (-.56, .8)], [(.42, .66), (-.42, .67)]; F = lambda x, z: Vector((x, fy, z)); H = lambda x, z: Vector((x, hy, z)); f0, f1, h0, h1 = foot[0], foot[1], head[0], head[1]
    p.box(1.5, .1, 1.5, .22, 1.03, 0, UNDER, bevel=0, mat='rubber'); p.box(.5, .34, 1.4, -.32, 1.24, 0, 0x3a2f28, bevel=.05, segs=3, mat='leather'); p.box(.34, .14, 1.4, .72, 1.12, 0, 0x17181a, bevel=.04, mat='rubber'); p.limb([(.5 + math.sin(a) * .05, 1.24 + math.sin(a) * .13, -.38 + math.cos(a) * .17, .013) for a in np.linspace(0, math.tau, 13)], 0x0c0c0d, sides=5, mat='rubber')
    p.sheet([[Vector((x, hy + .02 + .035 * (1 - abs(z) / .7), z)) for z in (-.7, -.35, 0, .35, .7)] for x in (.46, 0, -.46)], (body, 'metal', 'paint'), away=lambda q: Vector((0, 1, 0))); p.box(.94, .05, 1.38, 0, hy, 0, body, bevel=.02, mat='metal')
    for a, b in ((F(1.0, m * .8), H(.42, m * .66)) for m in (-1, 1)): p.limb([(*a, .045), (*b, .045)], body, sides=6, mat='metal')
    for a, b in ((F(-.56, m * .8), H(-.42, m * .67)) for m in (-1, 1)): p.limb([(*a, .06), (*b, .06)], body, sides=6, mat='metal')
    quad = lambda a, b, c_, d, away: p.sheet([[a, b], [d, c_]], (GLASS, 'glass', 'paint'), away=away)
    quad(F(-.57, -.74), F(-.57, .74), H(-.43, .62), H(-.43, -.62), lambda q: Vector((-1, 0, 0)))
    for m in (-1, 1): p.box(1.62, .14, .05, .22, fy - .02, m * .8, body, bevel=.02, mat='metal')
    if burnt: shards(p, [F(1.0, -.75), F(1.0, .75), H(.42, .62), H(.42, -.62)])
    else: quad(F(1.0, -.75), F(1.0, .75), H(.42, .62), H(.42, -.62), lambda q: Vector((1, .5, 0))); quad(F(.95, -.79), F(-.52, -.79), H(-.4, -.66), H(.4, -.66), lambda q: Vector((0, 0, -1)))
    shards(p, [F(.95, .79), F(-.52, .79), H(-.4, .66), H(.4, .66)])
    for x in (hull.front, hull.back):
        for m in (-1, 1): p.lathe([(-.16, .43), (.13, .43)], 0x0c0d0e, (x, .4, m * .7), sides=18, mat='rubber'); wheel(p, x, m * .79, .4, .24, hub=RUST, flat=(x > 0) == (m > 0), holes=6)
    for m in (-1, 1): p.box(.05, .16, .22, 2.68, .82, m * .62, LENS, bevel=.03, segs=3, mat='glass'); p.box(.04, .2, .1, -2.69, .92, m * .72, TAIL, bevel=.02, mat='glass'); p.box(.1, .18, .16, .92, 1.28, m * .98, 0x1c1e20, bevel=.03, mat='rubber')
    p.box(.05, .2, 1.0, 2.69, .82, 0, 0x101112, bevel=.01, mat='rubber'); p.box(.12, .16, 1.76, 2.74, .5, 0, CHROME, bevel=.03, mat='gun'); p.box(.12, .14, 1.7, -2.74, .52, 0, CHROME, bevel=.03, mat='gun')
    for i in range(4): p.box(.02, .015, .96, 2.72, .75 + i * .045, 0, 0x6a6e70, bevel=0, mat='gun')
    if load == 'wood':
        for i in range(16): p.cyl(.09, .1, rnd.uniform(.9, 1.3), -1.6 + rnd.uniform(-.5, .5), .88 + (i // 7) * .17, -.58 + (i % 7) * .19, 0x6a5038, r=(0, rnd.uniform(-14, 14), 90), sides=7, mat='wood', var=.12)
    else:
        p.box(.7, .5, .6, -1.15, 1.02, -.3, 0x8a8478, r=(0, 12, 0), bevel=.03, mat='metal'); p.lathe([(-.1, .3), (.1, .3)], 0x1c1d20, (-1.9, .9, .3), axis='y', sides=16, mat='rubber'); p.box(1.3, .04, .22, -1.7, 1.12, -.05, 0x7a6248, r=(0, 34, 8), bevel=.005, mat='wood')
    out(p, name, c)


def blockcar(c):
    """Someone took the wheels, and later the doors' glass. It stands on blocks."""
    p = Piece(); real = vehicles.wheel
    def hub(q, x, z, *a, **k): q.lathe([(-.05, .15), (.05, .15), (.06, .07)], RUST, (x, .33, z * .94), sides=14, mat='rust')
    vehicles.wheel = hub
    try: saloon(p, body=0x7c6a50, slot='paint', dents=((1.9, .8, -.7, .5, .09), (-.4, .6, .9, .6, .06)), gone=('front', 'l1', 'l2', 'r2'), doors=0x6a7a70)
    finally: vehicles.wheel = real
    for x in (1.0, -.95):
        for m in (-1, 1): p.box(.4, .1, .2, x, .05, m * .62, 0x8a8880, r=(0, rnd.uniform(-9, 9), 0), bevel=.01, mat='concrete'); p.box(.2, .12, .4, x, .16, m * .62, 0x7c7a74, r=(0, rnd.uniform(-9, 9), 0), bevel=.01, mat='concrete')
    p.box(.5, .04, .4, 1.2, 1.02, .2, 0x6a5038, r=(0, 20, 0), bevel=.01, mat='wood'); out(p, 'blockcar1', c)


def axle(p, x, wide, r=.5, twin=True):
    for m in (-1, 1): wheel(p, x, m * (wide - .16), r, .27, hub=0x9a9890)
    if twin:
        for m in (-1, 1): p.lathe([(-.14, r * .7), (-.14, r), (.14, r), (.14, r * .7)], 0x232426, (x, r, m * (wide - .5)), sides=20, mat='rubber')
    p.cyl(.08, .08, wide * 2 - .3, x, r, 0, 0x26282b, r=(90, 0, 0), sides=8, mat='gun')


def cab(p, x, body, wide=1.2):
    """The front of a heavy truck. Its back stands at x, and it is 3.6 m long."""
    shell(p, [(x, wide * .94, .9, 2.95, .18), (x + .06, wide, .88, 3.02, .2), (x + 1.3, wide, .88, 3.0, .2), (x + 1.55, wide * .98, .88, 2.85, .2), (x + 1.95, wide * .95, .88, 1.95, .16), (x + 2.05, wide * .84, .88, 1.86, .16), (x + 3.4, wide * .74, .9, 1.66, .16), (x + 3.52, wide * .7, .95, 1.58, .14)], (body, 'metal', 'paint'))
    p.sheet([[Vector((x + a + .02, y + .02, z * wide)) for z in (-.8, -.4, 0, .4, .8)] for a, y in ((1.93, 2.02), (1.62, 2.72))], (GLASS, 'glass', 'paint'), away=lambda q: Vector((1, .5, 0)))
    for m in (-1, 1):
        pane(p, .85, .62, x + 1.05, 2.3, m * (wide + .005)); p.limb([(x + .6, .95, m * (wide + .006), .008), (x + .6, 2.75, m * (wide + .006), .008), (x + 1.6, 2.75, m * (wide + .006), .008), (x + 1.7, .95, m * (wide + .006), .008)], 0x0c0d0e, sides=4, mat='rubber')
        p.limb([(x + 2.6, .52, m * (wide - .1), .0), (x + 2.6, .52, m * (wide - .1), .01)], BLACK, sides=4); p.sweep([(x + 2.6 + math.cos(a) * .66, .52 + math.sin(a) * .62, m * (wide - .16)) for a in np.linspace(.05, math.pi - .05, 11)], [(-.2, 0), (.2, 0), (.2, .05), (-.2, .05)], body, mat='metal')
        p.cyl(.075, .075, 2.5, x - .1, 2.4, m * (wide - .1), CHROME, sides=10, mat='gun'); p.box(.08, .4, .2, x + 1.9, 2.25, m * (wide + .2), 0x1c1e20, bevel=.03, segs=3, mat='rubber'); p.box(.06, .2, .26, x + 3.5, 1.15, m * wide * .55, LENS, bevel=.03, segs=3, mat='glass')
        p.lathe([(-.6, .3), (.6, .3)], CHROME, (x + .75, .7, m * (wide - .2)), axis='x', sides=16, mat='gun')
    p.box(.06, .64, 1.0, x + 3.53, 1.25, 0, 0x0c0d0e, bevel=.02, mat='rubber')
    for i in range(7): p.box(.03, .05, .96, x + 3.565, .98 + i * .09, 0, CHROME, bevel=.005, mat='gun')
    p.box(.2, .32, wide * 1.96, x + 3.6, .62, 0, CHROME, bevel=.05, segs=3, mat='gun'); p.box(3.4, .34, 1.0, x + 1.7, .72, 0, UNDER, bevel=0, mat='rubber')
    for z in (-.6, -.3, 0, .3, .6): p.box(.08, .06, .12, x + 1.3, 3.06, z, 0xc87820, bevel=.02, mat='glass')


def semi(c):
    """A lorry and its trailer, across the road. 16 by 3.2 m."""
    p = Piece(); cab(p, 4.2, 0x5a2620, 1.24); axle(p, 6.8, 1.24, .52, False)
    for x in (4.0, 2.9): axle(p, x, 1.24)
    for x in (-5.4, -6.6): axle(p, x, 1.24)
    p.box(5.4, .2, .9, 3.4, .92, 0, 0x1a1b1d, bevel=.01, mat='gun'); x0, x1, y0, y1, w = -7.9, 3.95, 1.15, 3.95, 1.3; mid, long = (x0 + x1) / 2, x1 - x0; white = 0xb8b4a6
    p.box(long, .26, 2.3, mid, y0 - .1, 0, 0x26282b, bevel=0, mat='gun')
    # Sides of folded sheet, with a hole torn in the one toward the camera.
    xs = [x0 + i * long / 40 for i in range(41)]
    for m in (-1, 1): p.sheet([[Vector((x, y, m * (w + (.03 if i % 4 < 2 else 0)))) for i, x in enumerate(xs)] for y in (y0, 1.9, 2.8, y1)], lambda i, j, m=m: None if m > 0 and 22 <= j < 27 and i == 1 else (white, 'metal', 'paint'), away=lambda q: Vector((0, 0, m)))
    p.box(1.6, 1.2, .1, x0 + 24.5 * long / 40, 2.3, .9, 0x0a0a0b, bevel=0, mat='rubber'); p.sheet([[Vector((x, y1 + .02 * math.sin(i * .9), z)) for i, x in enumerate(xs)] for z in (-w, 0, w)], (0xa09c90, 'metal', 'paint'), away=lambda q: Vector((0, 1, 0)))
    for x in (x0, x1):
        for m in (-1, 1): p.box(.12, y1 - y0, .12, x, (y0 + y1) / 2, m * w, 0x8a8880, bevel=.02, mat='gun')
        for y in (y0, y1): p.box(.12, .12, 2 * w, x, y, 0, 0x8a8880, bevel=.02, mat='gun')
    for m in (-1, 1): p.box(long, .12, .1, mid, y1, m * w, 0x8a8880, bevel=.02, mat='gun'); p.box(long, .14, .1, mid, y0, m * w, 0x8a8880, bevel=.02, mat='gun'); p.box(5.2, .5, .02, mid - .4, 3.2, m * (w + .035), 0x7a2a1c, bevel=0, mat='metal')
    p.box(.05, 2.7, 2.5, x1, 2.55, 0, white, bevel=0, mat='metal'); p.box(.05, 2.7, 1.24, x0, 2.55, -.62, white, bevel=.01, mat='metal'); p.box(1.24, 2.7, .05, x0 - .02, 2.55, 1.3, white, r=(0, 78, 0), bevel=.01, mat='metal'); p.box(.1, 2.6, 1.2, x0 + .3, 2.5, .6, 0x0a0a0b, bevel=0, mat='rubber')
    for m in (-1, 1): p.box(.08, 1.0, .08, 1.2, .62, m * .8, 0x55585a, bevel=.01, mat='gun'); p.box(.06, .16, .3, x0 - .06, y0 - .05, m * .95, TAIL, bevel=.02, mat='glass')
    out(p, 'semi1', c, reach=1.2)


def coaltruck(c):
    """A tipper on its side, roof toward the camera, its load across the street. With the coal it is 10 by 4.5 m."""
    p = Piece(); cab(p, 1.1, 0xa8842c, 1.2); axle(p, 3.7, 1.2, .52, False)
    for x in (-2.4, -3.6): axle(p, x, 1.2)
    p.box(6.4, .24, .9, -1.6, .92, 0, 0x1a1b1d, bevel=.01, mat='gun'); body = 0x6a5a3c; x0, x1, w = -4.9, .8, 1.2
    for m in (-1, 1):
        p.box(x1 - x0, 1.5, .08, (x0 + x1) / 2, 2.0, m * w, body, bevel=.01, mat='metal'); p.box(x1 - x0 + .1, .14, .18, (x0 + x1) / 2, 2.76, m * w, body, bevel=.02, mat='metal')
        for i in range(7): p.box(.12, 1.5, .1, x0 + .1 + i * .93, 2.0, m * (w + .07), body, bevel=.015, mat='metal')
    p.box(x1 - x0, .1, 2 * w, (x0 + x1) / 2, 1.28, 0, 0x4a3a2c, bevel=0, mat='rust'); p.box(.08, 1.7, 2 * w, x1, 2.1, 0, body, bevel=.01, mat='metal'); p.box(.9, .08, 2.3, x1 + .4, 2.98, 0, body, bevel=.02, mat='metal'); p.box(.07, 1.4, 2.3, x0 - .3, 2.1, 0, body, r=(0, 0, -24), bevel=.01, mat='metal')
    # Over it goes, about the wheels on the camera's side.
    lay = Matrix.Rotation(math.radians(82), 3, 'X'); p.v = [lay @ v for v in p.v]; low = min(v.y for v in p.v); back = (min(v.z for v in p.v) + max(v.z for v in p.v)) / 2; p.v = [Vector((v.x, v.y - low - .06, v.z - back - .5)) for v in p.v]
    out(p, 'coaltruck1', c, reach=1.0)


if __name__ == '__main__':
    bpy.ops.wm.read_factory_settings(use_empty=True)
    c = fresh('towncars'); pickup(c, 'pickup1', 0x8a3a2c, 0x7a7468, 'junk'); pickup(c, 'pickup2', 0x50685e, 0x50685e, 'wood'); blockcar(c); semi(c); coaltruck(c)
    for o in c.objects: o.select_set(True); print('MODEL', o.name, o['tris'], [round(x, 2) for x in o.dimensions])
    bpy.ops.export_scene.gltf(filepath=os.path.join(HERE, '..', 'src', 'assets', 'models', 'towncars.glb'), export_format='GLB', use_selection=True, export_yup=True, export_texcoords=True, export_normals=True, export_vertex_color='ACTIVE', export_all_vertex_colors=False,
                              export_animations=False, export_skins=False, export_morph=False, export_extras=False, export_cameras=False, export_lights=False)
