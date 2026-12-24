"""Vehicles, nose at +x. Bodies are skinned over cross sections, like a boat hull. Footprints match src/data/props.ts."""
import math
import numpy as np
from mathutils import Vector, noise
from lib import Part, fresh, rnd
from props import Piece, out, GLASS, CHROME, RUST, W

BLACK, TRIM, LENS, TAIL = 0x17181a, 0x101114, 0xe9e2c8, 0x86180f
curve = lambda x, *pts: float(np.interp(x, [p[0] for p in pts], [p[1] for p in pts]))


def wheel(p, x, z, r=.33, w=.21, hub=CHROME, flat=False, y=None, holes=8):
    m, y = (1 if z > 0 else -1), (r if y is None else y) - (.045 if flat else 0)
    at, k = (x, y, z), w / 2
    p.lathe([(-k * .8, r * .6), (-k, r * .7), (-k, r * .86), (-k * .86, r * .965), (-k * .5, r), (k * .5, r), (k * .86, r * .965), (k, r * .86), (k, r * .7), (k * .8, r * .6)],
            0x2c2d30, at, sides=24, squash=.16 if flat else 0, mat='rubber')
    rim = [(k * .8, .63), (k * .92, .6), (k * .72, .56), (k * .45, .5), (k * .5, .36), (k * .78, .27), (k * .84, .17), (k * 1.0, .14), (k * 1.03, .05)]
    p.lathe([(-m * k * .5, r * .5)] + [(m * d, r * q) for d, q in rim], hub, at, sides=20, mat='rust' if hub == RUST else 'gun')
    for i in range(holes):
        a = i * math.tau / holes
        p.cyl(r * .055, r * .055, .02, x + math.cos(a) * r * .43, y + math.sin(a) * r * .43, z + m * k * .47, 0x08080a, r=(90, 0, 0), sides=8, mat='rubber')
    for i in range(5):
        a = i * math.tau / 5 + .3
        p.cyl(r * .025, r * .025, .02, x + math.cos(a) * r * .2, y + math.sin(a) * r * .2, z + m * k * .84, 0x6a6c6e, r=(90, 0, 0), sides=6, mat='gun')


class Hull:
    """The lower body of a car, as a function of where you are along it."""

    def __init__(self, L=4.3, front=1.36, back=-1.32, arch=.405, axle=.33):
        self.L, self.h, self.front, self.back, self.arch, self.axle = L, L / 2, front, back, arch, axle
        near = [math.cos(math.pi * i / 10) * arch for i in range(11)]
        h = self.h
        self.xs = sorted({round(x, 4) for x in [-h, -h + .015, -h + .05, -h + .12, -h + .22, *(back + d for d in near), -.84, -.55, -.285, 0, .3, .6, .9,
                                               *(front + d for d in near), h - .3, h - .2, h - .11, h - .05, h - .015, h]})

    def section(self, x):
        h = self.h
        w = curve(x, (-h, .73), (-h + .015, .77), (-h + .05, .81), (-h + .12, .84), (-h + .3, .868), (-1, .893), (0, .9), (1, .888), (h - .4, .868), (h - .2, .845), (h - .11, .81), (h - .05, .765), (h - .015, .72), (h, .68))
        top = curve(x, (-h, .8), (-h + .015, .85), (-h + .05, .895), (-h + .12, .925), (-h + .3, .945), (-1.4, .955), (.95, .955), (1.25, .935), (h - .3, .865), (h - .2, .845), (h - .11, .815), (h - .05, .775), (h - .015, .73), (h, .68))
        low = curve(x, (-h, .42), (-h + .05, .36), (-h + .3, .27), (-.8, .23), (.8, .23), (h - .3, .26), (h - .05, .34), (h, .4))
        flare = 0
        for cx in (self.front, self.back):
            d = abs(x - cx) / self.arch
            if d < 1:
                low = max(low, self.axle + math.sqrt(1 - d * d) * self.arch)
            flare = max(flare, .026 * max(0, 1 - max(0, d - .9) * 6))
        belt = top - .1
        up = lambda t: low + (belt - low) * t
        end = min(1, (h - abs(x)) / .25)
        half = [(.9 if low < .5 else .985, low - (0 if low > .5 else .02)), (.965 + flare, low + .012), (.985 + flare * .8, up(.3)), (1.0 + flare * .3, up(.58)), (1.012, up(.8)), (.982, up(.87)), (.978, belt),
                (.968, top - .05), (.94, top - .02), (.89, top - .004), (.78, top + .004), (.66, top + .012 * end), (.56, top + .038 * end), (.25, top + .044 * end), (0, top + .046 * end)]
        return [(a * w, y) for a, y in half]

    def rows(self, xs=None):
        out = []
        for x in xs or self.xs:
            s = self.section(x)
            out.append([Vector((x, y, z)) for z, y in s] + [Vector((x, y, -z)) for z, y in s[-2::-1]])
        return out


def crumple(rows, dents, rough=0.0):
    for row in rows:
        for v in row:
            for x, y, z, r, d in dents:
                k = (v - Vector((x, y, z))).length / r
                if k < 1:
                    toward = (Vector((v.x * .9, .5, 0)) - v).normalized()
                    v += toward * d * (1 - k * k) * (1 + .6 * noise.noise(v * 9))
            if rough:
                v += Vector((noise.noise(v * 4), noise.noise(v * 4 + Vector((9, 0, 0))), noise.noise(v * 4 + Vector((0, 9, 0))))) * rough
    return rows


def cabin_floor(p, burnt):
    """What shows through a missing window: dashboard, wheel and seats over a dark floor."""
    dark, seat, m = (0x0a0908, 0x1a1512, 'rust') if burnt else (0x0b0b0c, 0x3a3029, 'leather')
    p.box(2.3, .012, 1.5, -.22, .978, 0, dark, bevel=0, mat='rubber')
    p.box(.3, .09, 1.36, .78, 1.0, 0, 0x141416, bevel=.035, segs=3, mat='rubber')
    p.box(.1, .07, .34, .68, 1.05, -.36, 0x101012, bevel=.025, segs=2, mat='rubber')
    p.limb([(.53 + math.sin(a) * .06, 1.05 + math.sin(a) * .13, -.36 + math.cos(a) * .17, .013) for a in np.linspace(0, math.tau, 17)], 0x0c0c0d, sides=6, mat='rubber')
    for z in (-.36, .36):
        p.box(.42, .1, .46, .1, .99, z, seat, bevel=.04, segs=3, mat=m)
        p.box(.12, .33, .44, -.2, 1.12, z, seat, r=(0, 0, 14), bevel=.045, segs=3, mat=m)
        p.box(.08, .1, .22, -.27, 1.315, z, seat, r=(0, 0, 10), bevel=.03, segs=3, mat=m)
    p.box(.4, .1, 1.2, -.72, .99, 0, seat, bevel=.04, segs=3, mat=m)
    p.box(.12, .26, 1.14, -.98, 1.09, 0, seat, r=(0, 0, 20), bevel=.045, segs=3, mat=m)


def shards(p, ring, m=None, share=.75):
    """Teeth of glass left standing in a window frame."""
    mid = sum(ring, Vector()) / len(ring)
    for a, b in zip(ring, ring[1:] + ring[:1]):
        n = max(1, round((b - a).length / .09))
        for i in range(n):
            if rnd.random() < share:
                q, r = a.lerp(b, i / n), a.lerp(b, (i + 1) / n)
                tip = q.lerp(r, rnd.uniform(.1, .9)).lerp(mid, rnd.uniform(.08, .42) ** 1.2)
                p.sheet([[q, r], [tip, tip]], (0x7f98a2, 'glass', 'paint'), away=lambda c: Vector((c.x + .25, c.y - .9, c.z)))


def saloon(p, L=4.3, body=W, slot='tint', burnt=False, doors=None, roof=None, dents=(), boot=True, gone=(), flat=()):
    """Four door car. `doors` and `roof` give those panels their own colour. `gone` lists smashed windows: front, back,
    and l1, l2, r1, r2 for the sides. `flat` lists wheels without air, as (1 front or -1 back, side)."""
    hull = Hull(L)
    h, xs = hull.h, hull.xs
    base = 'rust' if burnt else 'metal'
    rows = crumple(hull.rows(), dents, .012 if burnt else .0025)
    n = len(rows[0])
    side = lambda j: min(j, n - 2 - j)

    def paint(i, j):
        mid = (xs[i] + xs[i + 1]) / 2
        if side(j) == 0:
            return (BLACK, 'rubber', 'paint')
        if doors is not None and side(j) < 6 and -1.0 < mid < .9:
            return (doors, base, 'paint')
        return (body, base, slot)
    p.sheet(rows, paint, away=lambda q: Vector((q.x * .15, q.y - .55, q.z)))
    for i, m in ((0, -1), (-1, 1)):  # ends
        p.sheet([[v for v in rows[i]], [Vector((v.x, .56, 0)) for v in rows[i]]], (body, base, slot), away=lambda q: Vector((m, 0, 0)))
    p.box(L - .4, .3, 1.42, 0, .42, 0, 0x0e0f10, bevel=0, mat='rubber')
    for x in (hull.front, hull.back):  # wheel wells
        for m in (-1, 1):
            p.lathe([(-.16, .4), (.13, .4)], 0x0c0d0e, (x, hull.axle, m * .7), sides=20, mat='rubber')
            wheel(p, x, m * .775, hull.axle, hub=RUST if burnt else CHROME, flat=burnt or (1 if x > 0 else -1, m) in flat)
            arc = [(x + math.cos(a) * hull.arch, hull.axle + math.sin(a) * hull.arch, m * hull.section(x + math.cos(a) * hull.arch * .98)[1][0]) for a in np.linspace(.08, math.pi - .08, 13)]
            p.limb([(*q, .011) for q in arc], body, sides=6, slot=slot, mat=base)
    tree = p.surface()

    # Cabin: from the windscreen's middle, round one side, to the rear window's middle.
    foot = [(1.03, 0), (1.015, .3), (.965, .55), (.9, .69), (.8, .765), (.3, .79), (-.24, .795), (-.33, .795), (-.8, .785), (-1.06, .765), (-1.3, .69), (-1.41, .5), (-1.46, .28), (-1.475, 0)]
    head = [(.34, 0), (.33, .27), (.295, .47), (.25, .565), (.17, .61), (-.03, .625), (-.27, .632), (-.35, .632), (-.62, .622), (-.78, .6), (-.89, .545), (-.945, .43), (-.975, .25), (-.985, 0)]
    pillar = {3, 6, 8, 9}
    top = 1.385
    loop = lambda half: half + [(x, -z) for x, z in half[-2:0:-1]]
    f, r = loop(foot), loop(head)
    k = len(foot)
    col = lambda j: j if j < k - 1 else 2 * (k - 1) - 1 - j
    grid = []
    for t in (0, .07, .3, .62, .9, 1):
        bulge = 1 + .022 * math.sin(t * math.pi)
        grid.append([Vector((a[0] + (b[0] - a[0]) * t, .945 + (top - .945) * t, (a[1] + (b[1] - a[1]) * t) * bulge)) for a, b in zip(f, r)])
    mid = Vector((-.3, 0, 0))
    for s, y in ((.97, .02), (.86, .042), (.6, .058), (.3, .066), (0, .068)):
        grid.append([Vector((mid.x + (b[0] - mid.x) * s, top + y, b[1] * s)) for b in r])
    if burnt or dents:
        crumple(grid, dents, .012 if burnt else .002)
    if doors is not None and roof is None:
        roof = doors
    screen = (0x0b0b0c, 'rubber', 'paint') if burnt else (GLASS, 'glass', 'paint')

    def pane_of(j):
        c, s = col(j), 'r' if j < k - 1 else 'l'
        return 'front' if c < 3 else 'back' if c > 9 else s + ('1' if c < 6 else '2')

    def cabin(i, j):
        if i >= 5:
            return (roof, base, 'paint') if roof is not None else (body, base, slot)
        if col(j) in pillar or i in (0, 4):
            return (body, base, slot)
        return None if pane_of(j) in gone else screen
    p.sheet(grid, cabin, closed=True, away=lambda q: Vector((q.x + .25, q.y - .9, q.z)))
    span = len(f)
    if gone:
        cabin_floor(p, burnt)
        core = Vector((-.25, 1.1, 0))
        lining = [[core + (v - core) * .975 for v in row] for row in grid]
        p.sheet(lining, lambda i, j: None if i in (1, 2, 3) and col(j) not in pillar and pane_of(j) in gone else (0x0d0c0b if burnt else 0x1b1917, 'rubber', 'paint'), closed=True, away=lambda q: core - q)
    for c0, c1 in ((-3, 3), (4, 6), (7, 8), (10, 16)):  # rubber round each window
        for flip in ((1, -1) if c0 > 0 and c1 < 10 else (1,)):
            cols = [j % span if flip > 0 else -j % span for j in range(c0, c1 + 1)]
            ring = [grid[1][j] for j in cols] + [grid[i][cols[-1]] for i in (2, 3)] + [grid[4][j] for j in cols[::-1]] + [grid[i][cols[0]] for i in (3, 2, 1)]
            p.limb([(*q, .012) for q in ring], TRIM, sides=5, mat='rubber')
            if pane_of(cols[0] % span if flip > 0 else cols[-1] % span) in gone and not burnt:
                shards(p, ring[:-1])

    def skin(points, radius=.0095, color=0x08090a, mat='rubber', sunk=.72, down=False):
        """A line lying on the bodywork."""
        out = []
        for a, b, *m in points:
            hit = tree.ray_cast(Vector((a, 2, b)), Vector((0, -1, 0)))[0] if down else tree.ray_cast(Vector((a, b, 2 * m[0])), Vector((0, 0, -m[0])))[0]
            if hit:
                out.append((hit.x, hit.y - (radius * sunk if down else 0), hit.z - (0 if down else m[0] * radius * sunk), radius))
        if len(out) > 1:
            p.limb(out, color, sides=5, mat=mat)
        return out
    for m in (-1, 1):
        skin([(.92, .93, m), (.925, .8, m), (.93, .6, m), (.91, .4, m), (.86, .27, m), (.3, .265, m), (-.28, .265, m)])
        skin([(-.285, .93, m), (-.285, .7, m), (-.285, .5, m), (-.28, .27, m), (-.6, .265, m), (-.86, .29, m), (-.93, .45, m), (-1.02, .66, m), (-1.12, .78, m), (-1.16, .93, m)])
        skin([(x, .5, m) for x in np.linspace(-.8, .84, 8)], .013, 0x26282b, sunk=.2)                                  # rubbing strip
        skin([(x, .875 - .01 * abs(x), m) for x in np.linspace(-1.9, 1.75, 16)], .005, 0x8f9498, 'gun', .3)
        for x in (.0, -1.0):
            q = tree.ray_cast(Vector((x, .79, 2 * m)), Vector((0, 0, -m)))[0]
            if q:
                p.box(.2, .045, .012, x, .79, q.z, 0x0c0d0e, bevel=.004, mat='rubber')
                p.box(.17, .022, .022, x, .797, q.z + m * .014, 0x4a4d50 if burnt else CHROME, bevel=.008, mat='gun')
        p.limb([(.8, .965, m * .79, .012), (.78, 1.0, m * .87, .012)], TRIM, sides=6, mat='rubber')                  # mirror
        p.box(.1, .115, .17, .775, 1.03, m * .925, body, r=(0, m * 8, 0), bevel=.035, segs=3, slot=slot, mat=base)
        p.box(.01, .085, .13, .722, 1.03, m * .925, 0x9db0b6, r=(0, m * 8, 0), bevel=.003, mat='glass')
        e = h - .02
        p.box(.1, .155, .36, e - .045, .635, m * .515, 0x6a6e70, r=(0, -m * 9, 6), bevel=.03, segs=3, mat='gun')       # headlamp
        p.box(.06, .115, .3, e + .004, .635, m * .515, LENS if not burnt else 0x0c0c0c, r=(0, -m * 9, 6), bevel=.028, segs=3, mat='glass')
        p.box(.12, .06, .15, e - .09, .62, m * .71, 0x8a4a1c if not burnt else 0x0c0c0c, r=(0, -m * 38, 0), bevel=.018, segs=3, mat='glass')
        p.box(.07, .16, .4, -h + .01, .7, m * .54, TAIL if not burnt else 0x0c0c0c, r=(0, m * 7, 0), bevel=.025, segs=3, mat='glass')
        p.box(.02, .05, .12, -h - .028, .7, m * .45, 0xb8b0a0 if not burnt else 0x0c0c0c, r=(0, m * 7, 0), bevel=.006, mat='glass')
        p.box(.09, .02, .41, -h + .01, .7, m * .54, TRIM, r=(0, m * 7, 0), bevel=.004, mat='rubber')
    for a in (-.62, .62):
        skin([(x, a + (.0 if x < 1.7 else .02 * (x - 1.7)), 1) for x in np.linspace(1.08, h - .13, 8)], down=True)
    skin([(h - .13, z) for z in np.linspace(-.64, .64, 9)], down=True)
    skin([(-1.52, z) for z in np.linspace(-.66, .66, 9)], down=True)
    for z in (-.66, .66):
        skin([(x, z) for x in np.linspace(-1.52, -h + .07, 6)], down=True)
    # Grille, bumpers and plates.
    p.box(.06, .15, .66, h - .012, .625, 0, 0x08090a, bevel=.012, mat='rubber')
    for i in range(5):
        p.box(.03, .009, .64, h + .016, .57 + i * .028, 0, 0x54585c, bevel=0, mat='gun')
    p.box(.035, .035, .05, h + .022, .626, 0, CHROME, bevel=.01, mat='gun')
    shape = [(-.02, -.075), (.035, -.075), (.06, -.05), (.066, 0), (.06, .045), (.035, .07), (-.02, .07)]
    for m in (1, -1):
        path = [(m * (h - .42), .43, -.885), (m * (h - .2), .43, -.875), (m * (h - .07), .43, -.8), (m * (h - .005), .43, -.62), (m * (h + .02), .43, -.3), (m * (h + .025), .43, 0)]
        path += [(a, b, -c) for a, b, c in path[-2::-1]]
        prof = [(-a * m, b) for a, b in shape]
        p.sweep(path, prof, 0x2a2422 if burnt else 0x35383b, mat='rust' if burnt else 'rubber')
        if not burnt:
            p.sweep(path, [(-m * a, b) for a, b in ((.06, .005), (.074, .008), (.074, .024), (.06, .027))], CHROME, mat='gun')
        p.box(.012, .11, .5 if m < 0 else .34, m * (h + .098), .42, 0, 0xb8b4a4, bevel=.003, mat='plain')
    for z in (-.3, .32):
        p.limb([(1.0, .975, z, .009), (.93, 1.02, z - .1, .008), (.86, 1.065, z - .4, .006)], TRIM, sides=5, mat='rubber')
    p.sweep([(1.075, .957, -.68), (1.12, .953, -.35), (1.13, .952, 0), (1.12, .953, .35), (1.075, .957, .68)], [(-.03, 0), (.03, 0), (.03, .012), (-.03, .012)], TRIM, mat='rubber')
    p.lathe([(-.12, .028), (.12, .028), (.12, .02), (.05, .02)], 0x3a3532, (-h + .02, .27, -.5), axis='x', sides=10, mat='rust')
    if not burnt:
        p.limb([(1.02, .95, .66, .007), (.92, 1.35, .72, .003)], TRIM, sides=4, mat='rubber')
    return hull, tree


def panel(p, hull, m, x0, x1, hinge, turn, body, slot):
    """A door hanging open from its front edge, with its window frame."""
    c, s = math.cos(math.radians(turn)), math.sin(math.radians(turn))
    zh = hull.section(hinge)[3][0]

    def swing(x, y, z):
        dx, dz = x - hinge, z - zh
        return Vector((hinge + dx * c + dz * s, y, m * (zh - dx * s + dz * c + .01)))
    outer, inner = [], []
    for x in np.linspace(x0, x1, 5):
        sec = [q for q in hull.section(float(np.clip(x, -.84, .9)))[1:9]]
        outer.append([swing(x, y, z) for z, y in sec])
        inner.append([swing(x, y, z - .07) for z, y in sec])
    face = outer[2][3] - inner[2][3]
    p.sheet(outer, (body, 'metal', slot), away=lambda q: face)
    p.sheet(inner, (0x2a2724, 'leather', 'paint'), away=lambda q: -face)
    rim = lambda g: g[0] + [r[-1] for r in g[1:]] + g[-1][-2::-1] + [r[0] for r in g[-2:0:-1]]
    a, b = rim(outer), rim(inner)
    p.sheet([a, b], (body, 'metal', slot), closed=True)
    p.sheet([b, a], (body, 'metal', slot), closed=True)
    top = [swing(x0, .95, zh - .07), swing(x0 - .1 if x0 > x1 else x0, .95, zh - .07)]
    p.limb([(*swing(x0 - .05, .94, zh - .06), .016), (*swing(x0 - .5, 1.33, zh - .2), .016), (*swing(x1 + .02, 1.36, zh - .22), .016), (*swing(x1 + .01, .94, zh - .06), .016)], body, sides=6, slot=slot, mat='metal')
    p.box(.12, .03, .03, *swing((x0 + x1) / 2, .72, zh - .1), 0x15161a, r=(0, m * turn, 0), bevel=.008, mat='rubber')


def rounded(half_w, low, high, r=.16, crown=.05, steps=5):
    """Half cross section of a van or bus, from the floor's edge to the middle of the roof."""
    pts = [(half_w * .985, low), (half_w, low + .1), (half_w, (low + high) / 2), (half_w * .992, high - r)]
    pts += [(half_w * .992 - r + math.cos(a) * r, high - r + math.sin(a) * r) for a in np.linspace(0, math.pi / 2, steps + 1)[1:]]
    return pts + [(half_w * .45, high + crown * .7), (0, high + crown)]


def shell(p, stations, paint, wells=()):
    """Skin over (x, half width, floor, roof, corner radius) stations, closed at both ends."""
    known = [s[0] for s in stations]
    extra = [cx + math.cos(math.pi * i / 12) * r for cx, cy, r in wells for i in range(13)]
    rows = []
    for x in sorted({round(x, 4) for x in known + extra if known[0] <= x <= known[-1]}):
        w, low, high, r = (float(np.interp(x, known, [s[i] for s in stations])) for i in (1, 2, 3, 4))
        for cx, cy, rad in wells:
            if abs(x - cx) < rad:
                low = max(low, cy + math.sqrt(rad * rad - (x - cx) ** 2))
        s = rounded(w, low, high, r)
        rows.append([Vector((x, y, z)) for z, y in s] + [Vector((x, y, -z)) for z, y in s[-2::-1]])
    cy = sum(s[2] + s[3] for s in stations) / 2 / len(stations)
    p.sheet(rows, paint, away=lambda q: Vector((0, q.y - cy, q.z)) + Vector((q.x * .02, 0, 0)))
    for row, m in ((rows[0], -1), (rows[-1], 1)):
        p.sheet([row, [Vector((v.x, cy, 0)) for v in row]], paint, away=lambda q: Vector((m, 0, 0)))


def pane(p, w, h, x, y, z, r=(0, 0, 0), color=GLASS, across=False):
    """A window with rounded corners in a rubber surround, facing z, or x with `across`."""
    size = lambda a, b, c: (c, b, a) if across else (a, b, c)
    p.box(*size(w + .05, h + .05, .024), x, y, z, 0x101114, r=r, bevel=.01, mat='rubber')
    p.box(*size(w, h, .036), x, y, z, color, r=r, bevel=.012, mat='glass')


def ambulance(c):
    p = Piece()
    white, red = 0xeceae2, 0x9c2a22
    shell(p, [(-2.87, .98, .56, 2.36, .14), (-2.85, 1.04, .5, 2.42, .14), (-2.78, 1.075, .48, 2.45, .15), (-.9, 1.08, .48, 2.46, .15), (.92, 1.08, .48, 2.45, .15), (1.0, 1.05, .5, 2.42, .14), (1.03, .98, .56, 2.36, .14)], (white, 'metal', 'paint'), [(-1.75, .4, .49)])
    cab = [(.98, .96, .42, 2.08, .16), (1.45, .96, .42, 2.08, .16), (1.6, .955, .42, 2.03, .16), (1.72, .95, .42, 1.9, .14), (1.9, .945, .42, 1.62, .12), (2.05, .94, .42, 1.38, .1), (2.14, .935, .42, 1.28, .1), (2.4, .925, .42, 1.22, .1),
           (2.65, .9, .42, 1.14, .1), (2.8, .86, .43, 1.04, .1), (2.87, .8, .46, .92, .1), (2.89, .74, .5, .84, .09)]
    shell(p, cab, (white, 'metal', 'paint'), [(1.95, .4, .49)])
    p.sheet([[Vector((x + .012, y + .022, z * k)) for z in (-.8, -.4, 0, .4, .8)] for x, y, k in ((2.05, 1.42, 1), (1.9, 1.655, .98), (1.72, 1.925, .95), (1.62, 2.045, .9))], (GLASS, 'glass', 'paint'), away=lambda q: Vector((1, .6, 0)))
    p.limb([(2.08, 1.43, -.84, .014), (2.08, 1.43, .84, .014)], TRIM, sides=5, mat='rubber')
    for z in (-.35, .4):
        p.limb([(2.12, 1.4, z, .01), (1.96, 1.63, z - .4, .007)], TRIM, sides=5, mat='rubber')
    for m in (-1, 1):
        p.sheet([[Vector((x, y, m * z)) for x, y, z in row] for row in (((1.1, 1.36, .963), (1.95, 1.36, .955)), ((1.1, 1.9, .963), (1.66, 1.88, .955)))], (GLASS, 'glass', 'paint'), away=lambda q: Vector((0, 0, m)))
        for seam in ([(1.06, .62), (1.06, 1.98), (1.6, 1.98), (2.02, 1.35), (2.02, .95), (1.4, .7)],):
            p.limb([(x, y, m * .962, .006) for x, y in seam], 0x0c0d0e, sides=4, mat='rubber')
        p.box(.18, .035, .025, 1.2, 1.22, m * .97, 0x26282b, bevel=.008, mat='rubber')
        for y, hh in ((1.2, .24), (1.02, .04)):
            p.box(3.78, hh, .012, -.92, y, m * 1.082, red, bevel=0, mat='metal')
        side = [(float(np.interp(x, [q[0] for q in cab], [q[1] for q in cab])) + .006, x) for x in (1.02, 1.6, 2.14, 2.4, 2.52)]
        p.sheet([[Vector((x, y, m * z)) for z, x in side] for y in (.94, 1.06)], (red, 'metal', None), away=lambda q: Vector((0, 0, m)))
        for k in range(3):  # star of life
            p.box(.15, .62, .012, -1.35, 1.88, m * (1.083 + k * .001), 0x2a4a7a, r=(0, 0, k * 60), bevel=0, mat='metal')
        p.limb([(.1, .6, m * 1.083, .007), (.1, 2.26, m * 1.083, .007), (.82, 2.26, m * 1.083, .007), (.82, .6, m * 1.083, .007)], 0x0c0d0e, sides=4, mat='rubber')
        pane(p, .5, .5, .46, 1.88, m * 1.08)
        p.box(.035, .16, .03, .2, 1.4, m * 1.09, CHROME, bevel=.008)
        p.box(.08, .24, .16, 2.05, 1.5, m * 1.16, 0x1c1e20, bevel=.03, segs=3, mat='rubber')
        p.limb([(1.98, 1.38, m * .95, .012), (2.04, 1.46, m * 1.1, .012)], TRIM, sides=5, mat='rubber')
        p.box(.05, .17, .3, 2.865, .84, m * .6, 0x6a6e70, r=(0, -m * 12, 0), bevel=.02, mat='gun')
        p.box(.05, .13, .25, 2.882, .84, m * .6, LENS, r=(0, -m * 12, 0), bevel=.022, segs=3, mat='glass')
        p.box(.26, .14, .4, .74, 2.53, m * .62, 0xff3b30, bevel=.045, segs=3, slot='glow')
        for x in (-2.78,):
            p.box(.16, .12, .22, x, 2.5, m * .8, 0xff3b30, bevel=.04, segs=3, slot='glow')
        for k in range(3):
            p.box(.04, .12, .12, -2.885, .72 + k * .15, m * .9, (TAIL, 0x8a4a1c, 0xb8b0a0)[k], bevel=.012, mat='glass')
        for x, z in ((-1.75, .93), (1.95, .84)):
            edge = 1.075 if x < 0 else .95
            p.lathe([(-.1, .5), (-.02, .5)], 0x0b0c0d, (x, .4, m * (edge - .3)), sides=24, mat='rubber')
            p.limb([(x + math.cos(a) * .5, .4 + math.sin(a) * .5, m * (edge + .004), .018) for a in np.linspace(.1, math.pi - .1, 13)], 0x26282b, sides=6, mat='rubber')
            wheel(p, x, m * (edge - .13), .4, .24)
    p.box(5.3, .24, 1.3, 0, .5, 0, 0x0e0f10, bevel=0, mat='rubber')
    p.sweep([(2.6, .5, -.95), (2.86, .5, -.86), (2.95, .5, -.5), (2.96, .5, 0), (2.95, .5, .5), (2.86, .5, .86), (2.6, .5, .95)], [(0, -.1), (-.06, -.08), (-.07, .07), (0, .1), (.05, .1), (.05, -.1)], 0x35383b, mat='rubber')
    p.box(.03, .2, .74, 2.885, .84, 0, 0x08090a, bevel=.01, mat='rubber')
    for i in range(6):
        p.box(.02, .01, .72, 2.902, .765 + i * .03, 0, 0x54585c, bevel=0, mat='gun')
    p.box(.32, .06, 2.0, -2.94, .45, 0, 0x4d5257, bevel=.02)
    for m in (-1, 1):
        pane(p, .5, .5, -2.878, 1.88, m * .46, across=True)
        p.limb([(-2.885, .62, m * .04, .006), (-2.885, 2.3, m * .04, .006), (-2.885, 2.3, m * .9, .006), (-2.885, .62, m * .9, .006)], 0x0c0d0e, sides=4, mat='rubber')
        p.limb([(-2.9, 1.1, m * .1, .012), (-2.93, 1.15, m * .1, .012), (-2.93, 1.45, m * .1, .012), (-2.9, 1.5, m * .1, .012)], CHROME, sides=6, mat='gun')
        for y in (.8, 1.4, 2.1):
            p.box(.04, .1, .05, -2.885, y, m * .92, 0x8a8d90, bevel=.01, mat='gun')
    p.box(.8, .16, .7, -2.0, 2.56, 0, 0xc8c8c0, bevel=.05, segs=3)
    out(p, 'ambulance1', c)


def bus(c):
    p = Piece()
    body, dark = 0xb07028, 0x1c1d20
    st = [(-5.2, 1.0, .62, 2.72, .24), (-5.16, 1.16, .52, 2.84, .26), (-5.06, 1.245, .46, 2.92, .27), (-4.9, 1.275, .44, 2.95, .28), (-1.7, 1.28, .43, 2.96, .28), (1.7, 1.28, .43, 2.96, .28), (4.85, 1.275, .44, 2.95, .28), (5.05, 1.24, .46, 2.91, .27), (5.17, 1.14, .52, 2.82, .25), (5.21, .98, .62, 2.7, .23)]
    shell(p, st, (body, 'metal', 'paint'), [(-3.4, .48, .57), (3.4, .48, .57)])
    p.box(10, .3, 1.8, 0, .46, 0, 0x0e0f10, bevel=0, mat='rubber')
    for m in (-1, 1):
        p.box(9.7, .84, .02, -.05, 2.1, m * 1.275, dark, bevel=.004, mat='rubber')
        for i in range(8):
            x = -4.2 + i * 1.2
            broken = i in (2, 5)
            pane(p, 1.08, .74, x, 2.1, m * 1.284, color=0x0b0c0d if broken else GLASS)
            p.box(1.08, .018, .05, x, 2.24, m * 1.288, 0x6a6e70, bevel=0, mat='gun')
            if broken:
                for a, b, t in ((-.42, -.28, 0), (.4, .26, 190), (.36, -.27, 80)):
                    p.prism([(-.14, -.1), (.16, -.1), (-.08, .16)], .012, 0x7f98a2, at=(x + a, 2.1 + b, m * 1.3), r=(0, 0, t), mat='glass')
            if i in (1, 4) and m > 0:
                for j in range(3):
                    p.box(1.3, .17, .035, x, 1.87 + j * .23, m * 1.33, 0x8c6a42, r=(0, 0, rnd.uniform(-6, 6)), bevel=.008, var=.1)
        for y in (1.52, 1.2):
            p.box(10, .045, .03, 0, y, m * 1.284, 0x26282b, bevel=.012, mat='rubber')
        for i in range(9):
            p.limb([(-4.7 + i * 1.18, .5, m * 1.281, .004), (-4.7 + i * 1.18, 1.66, m * 1.281, .004)], 0x0c0d0e, sides=4, mat='rubber')
        for i in range(60):
            p.ball(.011, -4.9 + i * .166, 1.62, m * 1.281, body, sub=1, mat='metal')
        for x in (-3.4, 3.4):
            p.lathe([(-.12, .58), (-.02, .58)], 0x0b0c0d, (x, .48, m * .95), sides=28, mat='rubber')
            p.limb([(x + math.cos(a) * .58, .48 + math.sin(a) * .58, m * 1.285, .02) for a in np.linspace(.03, math.pi - .03, 15)], 0x26282b, sides=6, mat='rubber')
            wheel(p, x, m * 1.13, .48, .27)
        for x, col in ((5.17, LENS), (-5.16, TAIL)):
            s = 1 if x > 0 else -1
            for z, r in ((.98, .1), (.74, .1)):
                p.lathe([(-.05, r * 1.2), (.03, r * 1.2), (.035, r)], CHROME, (x + s * .02, .95, m * z), axis='x', sides=16, mat='gun')
                p.ball(r, x + s * .045, .95, m * z, col, scale=(.3, 1, 1), sub=2, mat='glass')
        p.limb([(5.1, 2.5, m * 1.2, .014), (5.5, 2.45, m * 1.38, .014), (5.5, 2.2, m * 1.38, .014)], TRIM, sides=6, mat='rubber')
        p.box(.07, .4, .22, 5.5, 2.05, m * 1.38, 0x1c1e20, bevel=.025, segs=3, mat='rubber')
        pane(p, 1.0, 1.05, 5.2, 2.0, m * .54, across=True)
        p.limb([(5.25, 1.45, m * .2, .012), (5.25, 1.9, m * .62, .009)], TRIM, sides=5, mat='rubber')
        pane(p, .85, .7, -5.19, 2.1, m * .48, across=True)
    p.box(.05, .26, 1.7, 5.2, 2.7, 0, 0x0c0d0e, bevel=.02, mat='rubber')
    p.box(.04, .4, 1.2, 5.215, 1.05, 0, 0x0c0d0e, bevel=.02, mat='rubber')
    for i in range(9):
        p.box(.03, .012, 1.16, 5.235, .88 + i * .042, 0, 0x54585c, bevel=0, mat='gun')
    for s in (1, -1):
        p.sweep([(s * 4.95, .56, -1.29), (s * 5.16, .56, -1.18), (s * 5.27, .56, -.9), (s * 5.29, .56, 0), (s * 5.27, .56, .9), (s * 5.16, .56, 1.18), (s * 4.95, .56, 1.29)], [(0, -.13), (-.05 * s, -.11), (-.06 * s, .11), (0, .13), (.05 * s, .13), (.05 * s, -.13)], 0x26282b, mat='rubber')
    for x in (-2.6, 2.2):
        p.box(1.3, .2, 1.3, x, 3.06, 0, 0x8a8a80, bevel=.07, segs=3)
        for i in range(7):
            p.box(.9, .014, .05, x, 3.165, -.36 + i * .12, 0x1c1d20, bevel=0, mat='rubber')
    for x in (-4.2, -.2, 3.9):
        p.box(.75, .06, .75, x, 3.02, 0, 0x5a5c5e, bevel=.02)
    for x in np.linspace(-4.7, 4.7, 11):
        p.sweep([(x, y + .003, z) for z, y in rounded(1.28, .43, 2.96, .28)[4:]] + [(x, y + .003, -z) for z, y in rounded(1.28, .43, 2.96, .28)[-2:3:-1]], [(-.012, -.006), (.012, -.006), (.012, .006), (-.012, .006)], body, up=(1, 0, 0), mat='metal')
    out(p, 'bus1', c, reach=1.4)


def container(c):
    p = Piece()
    grey = 0xc8c8c8

    def corrugated(length, pitch=.28, deep=.036):
        x, pts = -length / 2, []
        while x < length / 2 - .01:
            pts += [(x, 0), (x + pitch * .27, 0), (x + pitch * .5, -deep), (x + pitch * .77, -deep)]
            x += pitch
        return [(min(a, length / 2), d) for a, d in pts] + [(length / 2, 0)]
    wall = corrugated(5.72)
    for m in (-1, 1):
        p.sheet([[Vector((x, y, m * (1.19 + d))) for x, d in wall] for y in (.16, .9, 1.7, 2.46)], (W, 'metal', 'tint'), away=lambda q: Vector((0, 0, m)))
        for y, r in ((.1, .16), (2.5, .1)):
            p.box(5.8, r, .1, 0, y, m * 1.18, grey, slot='tint', bevel=.012)
        for x in (-2.93, 2.93):
            p.box(.14, 2.4, .14, x, 1.29, m * 1.16, grey, slot='tint', bevel=.02)
            for y in (.07, 2.53):
                p.box(.18, .13, .17, x * .997, y, m * 1.16, 0x5a5a5a, bevel=.012)
                p.box(.07, .06, .012, x * .997, y, m * 1.247, 0x08090a, bevel=0, mat='rubber')
        for y in (.1, 2.5):
            p.box(.1, .14, 2.2, m * 2.94, y, 0, grey, slot='tint', bevel=.012)
        p.box(.05, 2.24, 1.08, 2.93, 1.3, m * .555, 0xe0e0e0, slot='tint', bevel=.012)                              # doors
        for y in (.62, 1.3, 1.98):
            p.box(.03, .42, .9, 2.945, y, m * .555, W, slot='tint', bevel=.02)
        for z in (.3, .84):
            p.limb([(2.99, .16, m * z, .019), (2.99, 2.44, m * z, .019)], 0x8a8c8e, sides=8, mat='gun')
            for y in (.24, .9, 1.7, 2.36):
                p.box(.05, .08, .09, 2.98, y, m * z, 0x7a7c7e, bevel=.01, mat='gun')
            p.limb([(3.0, 1.12, m * z, .012), (3.03, 1.08, m * (z - .13), .012), (3.03, 1.05, m * (z - .27), .015)], 0x8a8c8e, sides=6, mat='gun')
        for y in (.4, 1.0, 1.6, 2.2):
            p.cyl(.022, .022, .13, 2.97, y, m * 1.1, 0x7a7c7e, sides=8, mat='gun')
    p.sheet([[Vector((x, 2.5 + d * .7, z)) for x, d in wall] for z in (-1.14, -.4, .4, 1.14)], (W, 'metal', 'tint'), away=lambda q: Vector((0, 1, 0)))
    end = corrugated(2.2)
    p.sheet([[Vector((-2.93 - d, y, z)) for z, d in end] for y in (.16, 1.3, 2.46)], (W, 'metal', 'tint'), away=lambda q: Vector((-1, 0, 0)))
    p.box(.9, .32, .006, -1.4, 2.1, 1.194, 0xb8b4a4, bevel=0, mat='plain')
    out(p, 'container1', c, reach=.7)


def everything():
    c = fresh('vehicles')
    p = Piece()
    saloon(p, dents=((1.9, .7, .8, .45, .1), (-.7, .55, -.9, .35, .05)), gone=('l1', 'back'), flat=((1, 1),))
    out(p, 'sedan1', c)

    p = Piece()  # ran into something, hard
    saloon(p, dents=((2.1, .75, -.45, .6, .2), (1.6, .95, -.3, .5, .07), (-2.1, .6, .2, .5, .1)), gone=('front', 'r1', 'l2'), flat=((1, -1), (-1, -1)))
    out(p, 'sedan3', c)

    p = Piece()  # left in a hurry
    hull, _ = saloon(p, dents=((-2.0, .7, .7, .4, .07),))
    for m, x0, x1, hinge, turn in ((1, .9, -.27, .9, 52), (-1, .9, -.27, .9, 34)):
        rows = [[Vector((x, y, m * (z + .004))) for z, y in hull.section(x)[1:7]] for x in (.89, .6, .3, 0, -.27)]
        p.sheet(rows, (0x0c0c0d, 'leather', 'paint'), away=lambda q: Vector((0, 0, m)))
        panel(p, hull, m, x0, x1, hinge, turn, W, 'tint')
    xs = [-1.53, -1.7, -1.85, -2.0, -2.07]
    deck = [[Vector((x, y, z)) for z, y in hull.section(x)[8:]] + [Vector((x, y, -z)) for z, y in hull.section(x)[-2:7:-1]] for x in xs]
    p.sheet([[v + Vector((0, .006, 0)) for v in row] for row in deck], (0x0a0a0b, 'rubber', 'paint'), away=lambda q: Vector((0, 1, 0)))
    hinge, a = Vector((-1.53, .97, 0)), math.radians(-68)
    lift = lambda v, d=0: hinge + Vector(((v.x - hinge.x) * math.cos(a) - (v.y + d - hinge.y) * math.sin(a), (v.x - hinge.x) * math.sin(a) + (v.y + d - hinge.y) * math.cos(a), v.z))
    lid = lambda d: [[lift(v, d) for v in row] for row in deck]
    p.sheet(lid(.02), (W, 'metal', 'tint'), away=lambda q: Vector((.9, .4, 0)))
    p.sheet(lid(-.02), (0x1a1b1e, 'metal', 'paint'), away=lambda q: Vector((-.9, -.4, 0)))
    p.box(.34, .2, .5, -1.8, 1.04, -.3, 0x7a4a30, r=(0, 8, 0), bevel=.05, segs=3)
    p.box(.3, .18, .36, -1.78, 1.03, .3, 0x4b6070, r=(0, -14, 5), bevel=.06, segs=3)
    out(p, 'sedan2', c)

    p = Piece()
    _, tree = saloon(p, body=0xb8882a, slot='paint', dents=((2.05, .7, -.6, .4, .08), (.5, .6, .9, .5, .06)), gone=('front', 'l1', 'r2'), flat=((-1, 1),))
    p.box(.3, .17, .78, -.3, 1.545, 0, 0xd8d0b8, bevel=.05, segs=3, taper=(.6, .92), mat='plain')
    p.box(.34, .05, .82, -.3, 1.47, 0, BLACK, bevel=.015, mat='rubber')
    for m in (-1, 1):
        for i in range(22):
            for j in range(2):
                q = tree.ray_cast(Vector((-.93 + i * .085, .63 + j * .05, 2 * m)), Vector((0, 0, -m)))[0]
                if (i + j) % 2 and q:
                    p.box(.085, .05, .008, q.x, q.y, q.z, 0x101114, bevel=0, mat='metal')
    out(p, 'taxi1', c)

    p = Piece()
    hull, tree = saloon(p, 4.5, 0x1c2026, 'paint', doors=0xc8cacc, gone=('l1', 'r1'))
    for m in (-1, 1):
        q = tree.ray_cast(Vector((.3, .66, 2 * m)), Vector((0, 0, -m)))[0]
        p.box(.62, .09, .01, .3, .68, q.z, 0x24406a, bevel=0, mat='metal')
        p.box(.3, .105, .52, -.3, 1.555, m * .36, 0xff3b30 if m > 0 else 0x3f7dff, bevel=.035, segs=3, slot='glow')
        p.limb([(2.33, .3, m * .36, .026), (2.4, .4, m * .36, .026), (2.4, .74, m * .36, .026), (2.3, .82, m * .36, .026)], 0x141518, sides=8, mat='gun')
    p.box(.34, .04, 1.3, -.3, 1.49, 0, 0x141518, bevel=.015, mat='rubber')
    p.box(.28, .12, .16, -.3, 1.55, 0, 0x8a8d90, bevel=.025, segs=3, mat='gun')
    for y in (.45, .68):
        p.limb([(2.33, y, -.7, .02), (2.4, y, -.36, .022), (2.41, y, 0, .022), (2.4, y, .36, .022), (2.33, y, .7, .02)], 0x141518, sides=8, mat='gun')
    p.limb([(-1.7, .95, .5, .009), (-1.86, 1.75, .5, .004)], TRIM, sides=5, mat='rubber')
    p.lathe([(-.06, .05), (.05, .055), (.06, .04)], 0x2a2d30, (.93, 1.06, .86), axis='x', sides=14, mat='gun')
    out(p, 'police1', c)

    p = Piece()
    hull, _ = saloon(p, body=0x4a3229, slot='paint', burnt=True, gone=('front', 'back', 'l1', 'l2', 'r1', 'r2'), dents=((1.7, .8, .3, .6, .1), (-.3, 1.45, .2, .6, .13), (-1.8, .8, -.5, .5, .09)))
    a = math.radians(38)
    hinge = Vector((1.06, .97, 0))
    lid = [[Vector((x, y, z)) for z, y in hull.section(x)[8:]] + [Vector((x, y, -z)) for z, y in hull.section(x)[-2:7:-1]] for x in (1.06, 1.25, 1.45, 1.65, 1.85, 2.0)]
    lift = lambda v, d: hinge + Vector(((v.x - hinge.x) * math.cos(a) - (v.y + d - hinge.y) * math.sin(a), (v.x - hinge.x) * math.sin(a) + (v.y + d - hinge.y) * math.cos(a), v.z)) + noise.noise_vector(v * 3) * .03
    for d, s in ((.03, 1), (0, -1)):
        p.sheet([[lift(v, d) for v in row] for row in lid], (0x5e3a28, 'rust', 'paint'), away=lambda q: Vector((-.6 * s, .8 * s, 0)))
    p.sheet([[v + Vector((0, .01, 0)) for v in row] for row in lid], (0x0a0a0b, 'rubber', 'paint'), away=lambda q: Vector((0, 1, 0)))
    p.box(.5, .2, .55, 1.5, .96, 0, 0x2a2422, bevel=.04, mat='rust')
    for i in range(4):
        p.cyl(.03, .03, .16, 1.32 + i * .12, 1.08, .1, 0x3a3532, sides=8, mat='rust')
    p.lathe([(-.05, .13), (.05, .13), (.05, .05)], 0x2a2422, (1.45, 1.1, -.1), axis='y', sides=14, mat='rust')
    p.limb([(1.3, .98, .4, .025), (1.5, 1.08, .3, .025), (1.7, 1.0, .35, .025)], 0x0c0d0e, sides=6, mat='rubber')
    out(p, 'burntcar1', c)

    ambulance(c); bus(c); container(c)
