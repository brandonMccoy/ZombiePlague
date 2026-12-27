"""Models what the dead of the city center ride, push and carry: a courier's bike whole and bent, a riot shield, a hot dog cart whole and blown up, and shopping bags.

    blender --background --python art/citygear.py

y is up and the front faces +z, as in the game. Writes src/assets/models/citygear.glb. src/assets/citygear.ts puts it together and adds the lettering.
"""
import math, os, sys
import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
from lib import fresh, rnd
from props import CHROME, RUST, Piece, out

BLACK, RUBBER, ORANGE, STEEL, RED, CREAM = 0x17181a, 0x101010, 0xd8581a, 0x8d9296, 0x9a2018, 0xcfc4a6
TYRE = .34


def wheel(p, at=(0, 0, 0), bend=0., side=0.):
    """Turns about x. `bend` folds it over like a crisp, and `side` lays it down."""
    def P(a, r, x=0.):
        y, z = math.cos(a) * r, math.sin(a) * r; x += bend * (y * z / TYRE + .5 * (y * y - z * z) / TYRE)
        c, s = math.cos(side), math.sin(side); return (at[0] + x * c - y * s, at[1] + x * s + y * c, at[2] + z)
    n = 30; ring = lambda r, t: [(*P(i / n * math.tau, r), t) for i in range(n + 1)]
    p.limb(ring(TYRE - .013, .0135), RUBBER, sides=8, mat='rubber'); p.limb(ring(TYRE - .034, .009), STEEL, sides=6, mat='gun')
    p.limb([(*P(0, 0, -.04), .014), (*P(0, 0, .04), .014)], CHROME, sides=8, mat='gun')
    for i in range(18):
        if bend and i % 5 == 0: continue
        a = i / 18 * math.tau; p.limb([(*P(a + .35 * (-1) ** i, .016, .024 * (-1) ** (i // 2)), .0017), (*P(a, TYRE - .04), .0017)], STEEL, sides=3, mat='gun')


def frame(p, warp=lambda q: q):
    L = lambda pts, col, mat='metal', **kw: p.limb([(*warp(q[:3]), q[3]) for q in pts], col, mat=mat, **kw)
    bb, head, low, seat, rear = (0, .28, -.05), (0, .86, .345), (0, .73, .395), (0, .80, -.205), (0, .34, -.50)
    mid = lambda a, b, r, n=5: [(*(a[i] + (b[i] - a[i]) * t / n for i in range(3)), r) for t in range(n + 1)]
    L(mid(bb, low, .0195), ORANGE, sides=12); L(mid(seat, head, .016), ORANGE, sides=12); L(mid(bb, seat, .0165), ORANGE, sides=12); L(mid(low, head, .021), ORANGE, sides=12)
    for m in (-1, 1): L([(m * .012, *bb[1:], .011), (m * .045, .32, -.32, .009), (m * .055, *rear[1:], .008)], ORANGE, sides=8); L([(m * .012, *seat[1:], .009), (m * .042, .58, -.37, .008), (m * .055, *rear[1:], .008)], ORANGE, sides=8)
    L(mid(seat, (0, .95, -.255), .0135, 2), STEEL, 'gun', sides=10)
    x, y, z = warp((0, .975, -.27)); p.lump(lambda v: Vector((v.x * (.028 + .048 * max(0, min(1, (.35 - v.z)))), v.y * .026 + .010 * v.z * v.z, v.z * .135)), BLACK, (x, y, z), mat='rubber')
    # Rack, lamp and a bottle.
    L([(0, .90, -.24, .007), (0, .92, -.42, .007)], BLACK, sides=6); x, y, z = warp((0, .92, -.44)); p.box(.05, .035, .02, x, y, z, 0xff2010, slot='glow', bevel=.006)
    b0, b1 = warp((0, .42, .05)), warp((0, .58, .16)); p.limb([(*b0, .034), (*b1, .034)], CREAM, sides=12, mat='rubber'); b2 = [b1[i] + (b1[i] - b0[i]) * .22 for i in range(3)]; p.limb([(*b1, .022), (*b2, .013)], BLACK, sides=10, mat='rubber')
    L([(.045, *bb[1:], .004), (.05, .31, -.28, .004), (.055, .365, -.50, .004)], 0x2a2622, 'gun', sides=4); L([(.045, .225, -.05, .004), (.055, .315, -.50, .004)], 0x2a2622, 'gun', sides=4)


def bars(p, warp=lambda q: q):
    """The fork and the handlebar, seen from the top of the steering tube."""
    L = lambda pts, col, mat='metal', **kw: p.limb([(*warp(q[:3]), q[3]) for q in pts], col, mat=mat, **kw)
    L([(0, .07, -.03, .014), (0, 0, 0, .014)], STEEL, 'gun', sides=10); L([(0, .07, -.03, .015), (0, .08, .075, .015)], BLACK, 'gun', sides=8)
    L([(-.30, .075, .05, .012), (-.16, .08, .07, .0125), (0, .08, .08, .0135), (.16, .08, .07, .0125), (.30, .075, .05, .012)], STEEL, 'gun', sides=10)
    for m in (-1, 1): L([(m * .19, .079, .067, .0165), (m * .31, .075, .048, .0165)], BLACK, 'rubber', sides=10); L([(m * .17, .075, .085, .006), (m * .27, .055, .105, .005)], STEEL, 'gun', sides=6)
    L([(-.05, -.14, .05, .013), (.05, -.14, .05, .013)], ORANGE, sides=8)
    for m in (-1, 1): L([(m * .05, -.14, .05, .013), (m * .055, -.33, .115, .011), (m * .055, -.52, .195, .008)], ORANGE, sides=8)
    x, y, z = warp((.09, .11, .07)); p.lathe([(0, .028), (.014, .026), (.022, .014), (.024, 0)], CHROME, (x, y, z), axis='y', sides=16, mat='gun')
    x, y, z = warp((-.09, .10, .10)); p.box(.045, .04, .05, x, y, z, BLACK, mat='rubber', bevel=.01); p.box(.032, .028, .012, x, y, z + .028, 0xfff0d0, slot='glow', bevel=.004)


def crank(p):
    p.lathe([(-.003, .085), (.003, .085), (.003, 0)], STEEL, (.045, 0, 0), axis='x', sides=28, mat='gun'); p.limb([(-.055, 0, 0, .012), (.055, 0, 0, .012)], STEEL, sides=8, mat='gun')
    for m in (-1, 1): p.limb([(m * .062, 0, 0, .012), (m * .07, m * -.165, 0, .010)], STEEL, sides=8, mat='gun'); p.box(.085, .018, .07, m * .12, m * -.165, 0, BLACK, mat='rubber', bevel=.005)


def bikes(c):
    p = Piece(); frame(p); out(p, 'citybike1', c); p = Piece(); bars(p); out(p, 'citybikebars1', c); p = Piece(); crank(p); out(p, 'citybikecrank1', c); p = Piece(); wheel(p); out(p, 'citybikewheel1', c)
    # What a wall leaves of it: on its side, the frame folded in the middle, the front wheel like a crisp.
    p = Piece()
    def warp(q):
        x, y, z = q; a = .75 * max(0, min(1, (z - .02) / .35)); x, z = x * math.cos(a) + max(0, z - .02) * math.sin(a), min(z, .02) + max(0, z - .02) * math.cos(a) - x * math.sin(a); y -= .16 * max(0, z) ** .8 if z > 0 else 0
        return (y - .35, .06 - x * .9 + .05 * y, z)
    def turned(q):
        x, y, z = q; a = 1.15; x, z = x * math.cos(a) + z * math.sin(a), z * math.cos(a) - x * math.sin(a); return warp((x, y + .86, z + .345))
    frame(p, warp); bars(p, turned); wheel(p, (.0, .09, -.50), .10, math.radians(-93)); wheel(p, (.05, .17, .62), .55, math.radians(-78))
    p.limb([(-.05, .03, -.1, .004), (.2, .012, .15, .004), (.05, .012, .45, .004), (-.25, .012, .4, .004)], 0x2a2622, sides=4, mat='gun')
    out(p, 'citybike2', c)


def shield(c):
    """1.05 m high, curved round him, its handle at the origin. The game puts the clear part in."""
    p = Piece(); w, h, R = .30, .53, .62
    P = lambda u, v, d=0.: (math.sin(u * w / R) * (R + d), v * h, math.cos(u * w / R) * (R + d) - R + .10)
    rim = [P(u, v) for u, v in [(i / 6, 1) for i in range(-5, 6)] + [(1, .92)] + [(1, .92 - i * .184) for i in range(1, 10)] + [(1, -.92)] + [(-i / 6, -1) for i in range(-5, 6)] + [(-1, -.92)] + [(-1, -.92 + i * .184) for i in range(1, 10)] + [(-1, .92)]]
    p.limb([(*q, .014) for q in rim + rim[:1]], BLACK, sides=8, mat='rubber')
    n = 10  # the lower part is solid, with a dented plate for the word
    for v0, v1, col, d in ((-.97, .12, 0x1b1e24, 0.), (-.42, -.02, 0x2a2e36, .007)):
        k = .97 if d == 0 else .8; rows = [[P(i / n * 2 * k - k, v0 + (v1 - v0) * j / 6, d + (.006 * math.sin(i * 2.2 + j * 1.7))) for i in range(n + 1)] for j in range(7)]
        p.sheet(rows, (col, 'metal', None)); p.sheet([r[::-1] for r in rows], (col, 'metal', None))
    for v in (.12, .62): p.limb([(*P(i / 8 * 2 - 1, v, .004), .009) for i in range(9)], BLACK, sides=6, mat='metal')
    p.limb([(-.10, 0, .07, .012), (-.10, 0, 0, .014), (.10, 0, 0, .014), (.10, 0, .07, .012)], BLACK, sides=8, mat='rubber'); p.box(.12, .10, .015, 0, .17, .09, BLACK, mat='rubber')
    for u, v in ((-.8, .02), (.8, .02), (-.8, -.86), (.8, -.86), (-.8, .88), (.8, .88)): x, y, z = P(u, v, .012); p.ball(.012, x, y, z, STEEL, mat='gun')
    out(p, 'riotshield1', c)


def cart(c, name, burst):
    """Long along z, .55 half, .95 half. He pushes it from -z, where the handle is. The propane tank rides at the front, open to be shot."""
    p = Piece(); s = 1 if not burst else 0; body, trim = (RED, STEEL) if s else (0x2a1a14, 0x3a3430); m = 'metal' if s else 'rust'
    hold = (lambda y: 0) if s else (lambda y: 0)
    for x in (-1, 1):
        a = 0 if s else x * 16
        p.box(.03, .50, 1.33, x * (.46 if s else .56), .72, -.015, body, r=(0, 0, -a), mat=m); p.box(.012, .05, 1.35, x * (.48 if s else .6), .93, -.015, trim, r=(0, 0, -a), mat='gun' if s else 'rust')
    p.box(.92, .50, .03, 0, .72, -.68, body, mat=m); 
    if s: p.box(.92, .50, .03, 0, .72, .65, body, mat=m)
    else: p.box(.92, .5, .03, .1, .28, 1.02, body, r=(78, 12, 0), mat=m)
    p.box(.92, .03, 1.33, 0, .47, -.015, trim, mat='gun' if s else 'rust')
    # The top: a steel counter with hatches, a griddle, and what still lies on it.
    if s:
        p.box(1.0, .035, 1.39, 0, .985, -.015, STEEL, mat='gun', bevel=.01)
        for z in (-.46, -.12): p.box(.40, .03,   .28, -.22, 1.015, z, 0xa6abae, mat='gun', bevel=.012); p.limb([(-.27, 1.035, z, .008), (-.27, 1.06, z, .008), (-.17, 1.06, z, .008), (-.17, 1.035, z, .008)], BLACK, sides=6, mat='rubber')
        p.box(.42, .02, .62, .24, 1.012, -.31, 0x26211d, mat='rust', bevel=.004)
        for i in range(9): z = -.57 + i * .065; w = rnd.uniform(-.02, .02); p.limb([(.08, 1.038, z, .012), (.10, 1.041, z, .017), (.24, 1.044, z + w, .018), (.36, 1.041, z + w * 1.5, .017), (.38, 1.038, z + w * 1.5, .011)], (0x7a3018, 0x4a2214, 0x6a4a2a)[i % 3], sides=8, mat='rubber')
        for i, col in enumerate((0xc02018, 0xd8a010, 0xc02018)): x = -.38 + i * .085; p.lathe([(0, .033), (.13, .031), (.15, .02), (.165, .013), (.20, .004)], col, (x, 1.0, .20), axis='y', sides=12, mat='rubber')
        p.box(.30, .18, .22, .28, 1.09, .22, 0xb8a888, mat='concrete', bevel=.02)
    else:
        p.box(.5, .03, 1.0, -.55, .20, .3, trim, r=(8, 20, 28), mat='rust')
        for i in range(7): x, z = rnd.uniform(-.9, .9), rnd.uniform(-.9, 1.1); p.limb([(x, .02, z, .014), (x + .10, .022, z + .03, .017), (x + .2, .02, z + .04, .012)], 0x1a100c, sides=7, mat='rubber')
    for x in (-1, 1):
        for z in (-.45, ) if not s else (-.45, .38):
            p.lathe([(-.025, .20), (.025, .20), (.032, .235), (.02, .255), (-.02, .255), (-.032, .235)], RUBBER, (x * .50, .255, z), axis='x', sides=24, mat='rubber'); p.lathe([(-.02, .05), (.02, .05)], trim, (x * .50, .255, z), axis='x', sides=12, mat='gun')
            for i in range(8): a = i / 8 * math.tau; p.limb([(x * .50, .255, z, .009), (x * .50, .255 + math.cos(a) * .21, z + math.sin(a) * .21, .007)], trim, sides=5, mat='gun')
    if not s: p.lathe([(-.025, .20), (.025, .20), (.032, .235), (.02, .255), (-.02, .255), (-.032, .235)], RUBBER, (.75, .04, .7), axis='y', sides=24, mat='rubber')
    p.limb([(-.38, .92, -.67, .014), (-.38, 1.0, -.80, .014), (0, 1.01, -.81, .016), (.38, 1.0, -.80, .014), (.38, .92, -.67, .014)], trim, sides=9, mat='gun')
    if s:  # the tank on its shelf, with valve and hose, and the pole of the umbrella
        p.box(.52, .03, .36, 0, .32, .84, STEEL, mat='gun'); 
        for x in (-1, 1): p.limb([(x * .22, .33, 1.0, .009), (x * .22, .62, 1.0, .009), (x * .22, .62, .66, .009)], STEEL, sides=6, mat='gun')
        p.limb([(.40, .5, -.02, .017), (.40, 2.18, -.02, .015)], STEEL, sides=9, mat='gun')
    else: p.limb([(.40, .5, -.02, .017), (.42, 1.0, .0, .016), (.7, 1.35, .12, .015)], 0x3a3430, sides=9, mat='rust')
    out(p, name, c)


def tank(c):
    """The propane, where it stands on the cart."""
    p = Piece()
    p.lathe([(.34, 0), (.34, .11), (.36, .15), (.40, .165), (.64, .165), (.70, .14), (.735, .08), (.75, .03), (.75, 0)], 0xb8b4a4, (0, 0, .84), axis='y', sides=24, mat='metal'); p.lathe([(.47, .168), (.53, .168)], RED, (0, 0, .84), axis='y', sides=24, mat='metal')
    p.lathe([(.73, .10), (.83, .10)], 0xb8b4a4, (0, 0, .84), axis='y', sides=16, mat='metal'); p.limb([(0, .74, .84, .018), (0, .81, .84, .018)], 0xb89030, sides=10, mat='gun'); p.lathe([(.80, .035), (.825, .035)], 0x9a2018, (0, 0, .84), axis='y', sides=10, mat='rubber')
    p.limb([(.02, .78, .84, .011), (.16, .80, .80, .011), (.22, .70, .70, .011), (.20, .62, .64, .011)], RUBBER, sides=7, mat='rubber')
    out(p, 'carttank1', c)


def umbrella(c, name, torn):
    """Eight ribs, red and cream. Its pole's foot is at the origin."""
    p = Piece(); n = 8; R, top, drop = .98, .34, .30
    P = lambda a, t: (math.sin(a) * R * t, top - drop * t ** 1.7, math.cos(a) * R * t)
    for i in range(n):
        if torn and i in (2, 5): continue
        a0, a1 = i / n * math.tau, (i + 1) / n * math.tau; rows = []
        for j in range(7):
            t = max(.02, j / 6); row = []
            for k in range(6):
                u = k / 5; q = P(a0 + (a1 - a0) * u, t * (1 - .06 * math.sin(u * math.pi) * t)); row.append((q[0], q[1] - .035 * math.sin(u * math.pi) * t - (.05 * rnd.random() if torn and j == 6 else 0), q[2]))
            rows.append(row)
        rows.append([(q[0] * 1.005, q[1] - .09 - .03 * math.sin(k * math.pi / 2.5), q[2] * 1.005) for k, q in enumerate(rows[-1])])
        col = RED if i % 2 else CREAM; p.sheet(rows, (col, 'rubber', None)); p.sheet([r[::-1] for r in rows], (0x5a1410 if i % 2 else 0x8a8068, 'rubber', None))
        p.limb([(*P(a0, .02), .006), (*P(a0, .5), .005), (*P(a0, 1), .004)], STEEL, sides=5, mat='gun')
    p.limb([(0, 0, 0, .015), (0, top + .06, 0, .012)], STEEL, sides=8, mat='gun'); out(p, name, c)


def bags(c):
    """They hang from their handles, which are at the origin."""
    for n, (w, h, d, col, rope) in enumerate(((.34, .36, .13, 0xc8c0ac, 0x5a4a3a), (.26, .32, .11, 0x15161a, 0x8a7a40), (.38, .30, .15, 0x9a2050, 0xd0c0c0)), 1):
        p = Piece(); top = -.17
        for s in (-1, 1):
            rows = [[((i / 6 - .5) * w * (1 - .05 * math.sin(j)), top - h * j / 5, s * d / 2 * (1 + .12 * math.sin(i * 1.9 + j * 1.3 + n))) for i in range(7)] for j in range(6)]
            p.sheet(rows if s > 0 else [r[::-1] for r in rows], (col, 'concrete', None)); p.sheet(rows if s < 0 else [r[::-1] for r in rows], (col, 'concrete', None))
            side = [[(s * w / 2 * (1 - .05 * math.sin(j)), top - h * j / 5, (i / 2 - .5) * d * (1 if i % 2 == 0 else 1) + 0) if i != 1 else (s * (w / 2 - .035), top - h * j / 5, 0) for i in range(3)] for j in range(6)]
            p.sheet(side, (col, 'concrete', None)); p.sheet([r[::-1] for r in side], (col, 'concrete', None))
            p.limb([(-w * .25, top - .03, s * d / 2, .005), (-w * .2, top + .09, s * d * .3, .005), (0, 0, 0, .005), (w * .2, top + .09, s * d * .3, .005), (w * .25, top - .03, s * d / 2, .005)], rope, sides=5, mat='rubber')
        p.box(w * .96, .01, d * .96, 0, top - h, 0, col, mat='concrete', bevel=0); p.box(w * .5, .12, d * .6, .02, top - .02, 0, 0xb8b0a8, r=(10, 14, 8), mat='concrete', bevel=.01); out(p, f'shoppingbag{n}', c)
    p = Piece(); p.box(.42, .30, .10, 0, -.21, 0, 0x2a160c, bevel=.02, mat='rubber'); p.box(.43, .012, .105, 0, -.13, 0, 0x120a06, bevel=.004, mat='rubber'); p.limb([(-.07, -.06, 0, .011), (-.06, -.005, 0, .011), (.06, -.005, 0, .011), (.07, -.06, 0, .011)], 0x120a06, sides=8, mat='rubber')
    for x in (-.13, .13): p.box(.035, .03, .11, x, -.12, 0, 0xb09040, mat='gun', bevel=.004)
    out(p, 'briefcase1', c)


if __name__ == '__main__':
    bpy.ops.wm.read_factory_settings(use_empty=True)
    c = fresh('citygear'); bikes(c); shield(c); cart(c, 'hotdogcart1', False); cart(c, 'hotdogcart2', True); tank(c); umbrella(c, 'cartumbrella1', False); umbrella(c, 'cartumbrella2', True); bags(c)
    for o in c.objects: o.select_set(True); print('MODEL', o.name, o['tris'], [round(x, 2) for x in o.dimensions])
    bpy.ops.export_scene.gltf(filepath=os.path.join(HERE, '..', 'src', 'assets', 'models', 'citygear.glb'), export_format='GLB', use_selection=True, export_yup=True, export_texcoords=True, export_normals=True, export_materials='EXPORT', export_vertex_color='ACTIVE', export_all_vertex_colors=False,
                              export_animations=False, export_skins=False, export_morph=False, export_extras=False, export_cameras=False, export_lights=False)
