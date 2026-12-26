"""Builds the houses, shops and roadside things of the poor mountain town in level 4. See src/assets/town.ts, and src/data/town.ts for their sizes.

    blender --background --python art/town.py

Needs art/library (art/fetch.py). Writes src/assets/models/town.glb and town/NN.webp. Vehicles are made by art/towncars.py.
x runs along the front, which faces -y, and z is up. Each building stands in the middle of its footprint. Numbers at the end of a name are its paints.
"""
import math, os, sys
import bpy, numpy as np
from mathutils import Matrix, Vector, noise as perlin

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
import scans
from scans import at, cells, model, piece, scale_to
from blockers import box, lump, made, mesh, mound, rnd, rod, surface

V = Vector
WHITE, CREAM, BARE = (.86, .85, .8), (.8, .74, .6), (.7, .66, .6)


def pane(kind):
    """A window that shows the room behind it. The numbers are those of ROOM in src/assets/surface.ts."""
    cells.setdefault('pane.' + kind, dict(size=0, mark=dict(open=61, glazed=62, lit=63)[kind]))
    return bpy.data.materials.get('pane.' + kind) or bpy.data.materials.new('pane.' + kind)


def clip(poly, axis, limit, keep):
    out = []
    for i, p in enumerate(poly):
        q = poly[i - 1]; a, b = (q[axis] - limit) * keep, (p[axis] - limit) * keep
        if (a > 1e-7) != (b > 1e-7) and abs(a - b) > 1e-9: t = a / (a - b); out.append((q[0] + (p[0] - q[0]) * t, q[1] + (p[1] - q[1]) * t))
        if b > -1e-7: out.append(p)
    return out


def face(pts, mat, metres=2.4, holes=(), bend=None, cell=9.0, turn=False, shift=None):
    """A flat wall or roof with a surface laid on in real size. `pts` go counter clockwise as seen from outside, and the first edge gives the direction of the picture's width.
    `holes` are (u0, v0, u1, v1) measured from the first point. `bend` moves each corner afterwards, `cell` is how far apart corners may be. `turn` lays the picture on its side."""
    o, u = V(pts[0]), (V(pts[1]) - V(pts[0])).normalized(); n = max(((V(pts[i]) - o).cross(V(pts[i + 1]) - o) for i in range(1, len(pts) - 1)), key=lambda c: c.length).normalized(); v = n.cross(u)
    flat = [((V(p) - o).dot(u), (V(p) - o).dot(v)) for p in pts]; su, sv = shift or (rnd.random() * metres, rnd.random() * metres)
    def cuts(k, off):
        lo, hi = min(p[k] for p in flat), max(p[k] for p in flat); step = metres / max(1, math.ceil(metres / cell - 1e-6)); first = math.floor((lo + off) / step)
        c = {lo, hi} | {i * step - off for i in range(first, math.ceil((hi + off) / step) + 1)} | {h[k + d] for h in holes for d in (0, 2)}
        c = sorted(x for x in c if lo - 1e-6 <= x <= hi + 1e-6); return [x for i, x in enumerate(c) if not i or x - c[i - 1] > 1e-4]
    us, vs = cuts(0, su), cuts(1, sv); verts, index, faces, uvs = [], {}, [], []
    for a, b in zip(us, us[1:]):
        for c, d in zip(vs, vs[1:]):
            mu, mv = (a + b) / 2, (c + d) / 2
            if any(h[0] < mu < h[2] and h[1] < mv < h[3] for h in holes): continue
            q = flat
            for axis, limit, keep in ((0, a, 1), (0, b, -1), (1, c, 1), (1, d, -1)): q = clip(q, axis, limit, keep) if q else q
            f, t = [], []
            bu, bv = math.floor((mu + su) / metres), math.floor((mv + sv) / metres)
            for x, y in q:
                key = (round(x, 4), round(y, 4))
                if key not in index: index[key] = len(verts); p = o + u * x + v * y; verts.append(bend(p) if bend else p)
                if index[key] not in f: f.append(index[key]); uv = ((x + su) / metres - bu, (y + sv) / metres - bv); t.append((uv[1], uv[0]) if turn else uv)
            if len(f) > 2: faces.append(f); uvs.append(t)
    m = bpy.data.meshes.new('f'); m.from_pydata([tuple(p) for p in verts], [], faces); m.materials.append(mat); m.update()
    layer = m.uv_layers.new(name='UVMap').data
    for p, t in zip(m.polygons, uvs):
        for li, c in zip(p.loop_indices, t): layer[li].uv = c
    if bend: m.shade_smooth()
    return m


def beam(a, b, w, h, mat, metres=2.4):
    a, b = V(a), V(b); d = b - a; m = box(d.length, w, h, mat, metres); m.transform(Matrix.Translation((a + b) / 2) @ d.to_track_quat('X', 'Z').to_matrix().to_4x4()); return m


def block(x0, x1, y0, y1, z0, z1, mat, metres=2.4, under=False):
    """A box of any size with the surface in real size on every side."""
    A, B, C, D = (x0, y0), (x1, y0), (x1, y1), (x0, y1); out = [face([(*p, z0), (*q, z0), (*q, z1), (*p, z1)], mat, metres) for p, q in ((A, B), (B, C), (C, D), (D, A))]
    out.append(face([(*A, z1), (*B, z1), (*C, z1), (*D, z1)], mat, metres))
    if under: out.append(face([(*D, z0), (*C, z0), (*B, z0), (*A, z0)], mat, metres))
    return out


def moved(m, matrix): m.transform(matrix); return m


def dirty(tint, base=0.0, tall=1.0, foot=.45, seed=0.0):
    """Darker toward the ground, where rain splashes mud up, and in patches."""
    def f(x, y, z):
        k = min(1, max(0, (z - base) / tall)); n = perlin.noise(V((x * .5 + seed, y * .5, z * .35))) * .5 + perlin.noise(V((x * 1.7, y * 1.7 + seed, z * .6))) * .3
        s = (foot + (1 - foot) * k ** .6) * (.92 + n * .5); mud = (1 - k) * .4
        return tuple(min(1, max(.02, c * s * (1 - mud) + m * s * mud)) for c, m in zip(tint, (.42, .34, .25)))
    return f


class Place:
    """Collects the parts of one model."""

    def __init__(self, name): self.name, self.parts = name, []

    def add(self, tint, *meshes):
        if meshes: self.parts.append(dict(p=made(*meshes), m=Matrix(), tint=tint, fine=callable(tint)))

    def put(self, p, x, y, z=0.0, turn=0, scale=1.0, tint=(1, 1, 1), tip=(0, 0)): self.parts.append(at(p, x, y, z, turn, scale, tint, tip))

    def done(self): model(self.name, *self.parts)

    def body(self, x0, x1, y0, y1, z0, z1, mat, tint, holes=None, trim=WHITE, metres=2.4, gable=None, sill=.0, cell=1.3, turn=False):
        """Four walls. `holes` has a list for each side (0 front, 1 right, 2 back, 3 left) of (x from its middle, sill height, width, height, pane, cover). `gable` is (axis, ridge height): the walls across that axis end in points."""
        cx, cy, hx, hy = (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2; wood = surface('wood_peeling_paint_weathered'); walls = []
        for side in range(4):
            half, out = (hx, hy) if side % 2 == 0 else (hy, hx); M = Matrix.Translation((cx, cy, 0)) @ Matrix.Rotation(math.radians(90 * side), 4, 'Z'); cut, frame, glass = [], [], []
            for wx, wz, ww, wh, kind, cover in (holes or {}).get(side, ()):
                cut.append((wx - ww / 2 + half, wz - z0, wx + ww / 2 + half, wz + wh - z0)); a, b, c, d = wx - ww / 2, wx + ww / 2, wz, wz + wh
                if kind == 'gap': continue
                if kind == 'door': self.door(M, wx, wz, ww, wh, out, cover); continue
                if kind: glass.append(face([(a, -out + .07, c), (b, -out + .07, c), (b, -out + .07, d), (a, -out + .07, d)], pane(kind), 4))
                y = -out - .02
                frame += [beam((a - .09, y, z), (b + .09, y, z), .1, .1, wood) for z in (c - .04, d + .04)] + [beam((x, y, c), (x, y, d), .1, .1, wood) for x in (a - .04, b + .04)]
                if ww < 1.7 and kind != 'open': frame += [beam((a, y + .05, (c + d) / 2), (b, y + .05, (c + d) / 2), .05, .05, wood), beam((wx, y + .05, c), (wx, y + .05, d), .04, .03, wood)]
                elif ww >= 1.7: n = round(ww / 1.4); frame += [beam((a + ww * i / n, y + .03, c), (a + ww * i / n, y + .03, d), .07, .07, wood) for i in range(1, n)]
                self.cover(M, cover, wx, wz, ww, wh, out)
            top = [(half, -out, z1), (-half, -out, z1)]
            if gable and (gable[0] == 'y') == (side % 2 == 0): top.insert(1, (0, -out, gable[1]))
            walls.append(moved(face([(-half, -out, z0), (half, -out, z0), *top], mat, metres, cut, cell=cell, turn=turn), M))
            if glass: self.add((1, 1, 1), *[moved(g, M) for g in glass])
            if frame: self.add(dirty(trim, z0, 2, .7), *[moved(f, M) for f in frame])
        self.add(tint, *walls)

    def door(self, M, x, z, w, h, out, look):
        wood, y = surface('wood_peeling_paint_weathered'), -out; a, b = x - w / 2, x + w / 2; tint = look if isinstance(look, tuple) else (.42, .2, .14)
        self.add(tint, *[moved(m, M) for m in [face([(a, y + .06, z), (b, y + .06, z), (b, y + .06, z + h), (a, y + .06, z + h)], wood, 2.1)] + [beam((q, y + .03, z + r), (p, y + .03, z + r), .05, .05, wood) for r in (.12, h * .45, h - .1) for p, q in ((a + .1, b - .1),)]])
        self.add(WHITE, *[moved(m, M) for m in [beam((p, y - .02, z), (p, y - .02, z + h + .05), .1, .1, wood) for p in (a - .04, b + .04)] + [beam((a - .1, y - .02, z + h + .05), (b + .1, y - .02, z + h + .05), .1, .12, wood)]])

    def cover(self, M, kind, x, z, w, h, out):
        y = -out - .1
        if kind == 'board':
            n = max(2, round(h / .34)); self.add(BARE, *[moved(beam((x - w / 2 - .16, y, z + h * (i + .5) / n + rnd.uniform(-.09, .09)), (x + w / 2 + .16, y - .01 * i, z + h * (i + .5) / n + rnd.uniform(-.09, .09)), .03, .2, surface('weathered_planks')), M) for i in range(n)])
        elif kind == 'ply':
            m = box(w + .16, .025, h + .14, surface('plywood', 256)); m.transform(M @ Matrix.Translation((x, y, z + h / 2)) @ Matrix.Rotation(rnd.uniform(-.03, .03), 4, 'Y')); self.add((.72, .66, .56), m)
        elif kind == 'bars':
            iron = surface('rusty_metal_02', 256); n = max(2, round(w / .17)); self.add((.5, .42, .36), *[moved(rod([(x - w / 2 + w * i / n, y, z - .05), (x - w / 2 + w * i / n, y, z + h + .05)], .014, iron, 4), M) for i in range(n + 1)], *[moved(beam((x - w / 2 - .05, y, q), (x + w / 2 + .05, y, q), .03, .03, iron), M) for q in (z + .1, z + h - .1)])
        elif kind == 'ac':
            self.parts.append(dict(p=piece('exterior_aircon_unit', 'exterior_aircon_unit_rusted', tris=500, size=256), m=M @ Matrix.Translation((x, -out - .16, z)) @ Matrix.Diagonal((.75, .8, .7, 1)), tint=(.8, .77, .7)))
        elif kind == 'plastic':
            grid = face([(x - w / 2 - .08, y, z - .08), (x + w / 2 + .08, y, z - .08), (x + w / 2 + .08, y, z + h + .08), (x - w / 2 - .08, y, z + h + .08)], surface('concrete_wall_003'), 2.4, bend=lambda p: p + V((0, perlin.noise(p * 3.1) * .05, 0)), cell=.22); self.add((.5, .52, .5), moved(grid, M))

    def slope(self, a, b, c, d, mat, tint, metres=2.4, sag=0.0, holes=(), thick=.09, cell=1.2):
        """One side of a roof: from eave corner a to b, then up to c and d at the ridge. Gives a matrix that sets things on it: x along the eave from its middle, y up the slope, z out of it."""
        a, b, c, d = map(V, (a, b, c, d)); u = (b - a).normalized(); n = u.cross(d - a).normalized(); up = n.cross(u); long, deep = (b - a).length, (d - a).dot(up)
        def bend(p):
            t, s = (p - a).dot(u) / long, max(0, (p - a).dot(up) / deep); q = V(p); q.z -= sag * (.35 + .65 * s) * math.sin(math.pi * min(1, max(0, t))) + (perlin.noise(p * .7) * sag * .35 if sag else 0); return q
        self.add(tint, face([a, b, c, d], mat, metres, holes, bend, cell))
        wood = surface('weathered_planks'); steps = max(1, round(long / 2)); edge = [bend(a.lerp(b, i / steps)) - n * thick / 2 for i in range(steps + 1)]; rim = [beam(p, q, .05, thick + .05, wood) for p, q in zip(edge, edge[1:])]
        for p, q in ((a, d), (b, c)): rim.append(beam(bend(p) - n * thick / 2, bend(q) - n * thick / 2, .05, thick + .05, wood))
        self.add((.5, .46, .4), *rim)
        M = Matrix((u, up, n)).transposed().to_4x4(); M.translation = a.lerp(b, .5)
        place = lambda x, y, z=0.0, turn=0.0: Matrix.Translation(bend(M @ V((x, y, 0))) - M @ V((x, y, 0))) @ M @ Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.radians(turn), 4, 'Z')
        for h in holes:  # Rafters across what has fallen in.
            self.add((.34, .3, .26), *[moved(beam((x, h[1] - .2, -.16), (x + rnd.uniform(-.1, .1), h[3] + .2, -.12), .06, .12, wood), M) for x in np.arange(h[0] + .2, h[2], .55) - long / 2])
        return place

    def tarp(self, place, x, y, w, h, tint=(.1, .24, .52), turn=0):
        """A sheet of plastic over a leak, held down by what was at hand."""
        g = face([(-w / 2, -h / 2, 0), (w / 2, -h / 2, 0), (w / 2, h / 2, 0), (-w / 2, h / 2, 0)], surface('concrete_wall_003'), 2.4, cell=.24, bend=lambda p: V((p.x + perlin.noise(p * 1.3) * .12, p.y + perlin.noise(p * 1.3 + V((7, 0, 0))) * .12, .06 + abs(perlin.noise(p * 2.1 + V((x, 3, y)))) * .13 + perlin.noise(p * 5) * .03)))
        self.add(tint, moved(g, place(x, y, 0, turn))); tyre, brick = piece('old_tyre', tris=260, size=256), surface('red_brick_03')
        for sx, sy in ((-.38, -.35), (.36, .3), (-.3, .36), (.4, -.32)):
            if rnd.random() < .4: self.parts.append(dict(p=tyre, m=place(x + sx * w, y + sy * h, .08) @ Matrix.Rotation(math.radians(90), 4, 'X') @ Matrix.Translation((0, 0, -.32)), tint=(.6, .6, .6)))
            else: self.add((.7, .6, .55), moved(box(.22, .1, .08, brick), place(x + sx * w, y + sy * h, .16, rnd.uniform(0, 90))))

    def patch(self, place, x, y, w, h, mat, tint, turn=0): self.add(tint, moved(face([(-w / 2, -h / 2, 0), (w / 2, -h / 2, 0), (w / 2, h / 2, 0), (-w / 2, h / 2, 0)], mat, 2.4), place(x, y, .025, turn)))

    def dark(self, x0, x1, y0, y1, z): self.add((.05, .045, .04), face([(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], surface('weathered_planks'), 2.4))

    def stack(self, x, y, z0, z1, r=.09):
        """A stove pipe with a cap."""
        iron = surface('rusty_metal_02', 256); cap = [rod([(x, y, z1 + .08), (x, y, z1 + .17)], r * 1.9, iron, 8), face([(x - r * 1.5, y - r * 1.5, z1 + .17), (x + r * 1.5, y - r * 1.5, z1 + .17), (x + r * 1.5, y + r * 1.5, z1 + .17), (x - r * 1.5, y + r * 1.5, z1 + .17)], iron)]; self.add((.55, .45, .38), rod([(x, y, z0), (x, y, z1)], r, iron, 8), *cap)

    def chimney(self, x, y, z0, z1, w=.75, d=.6):
        brick = surface('red_brick_03'); self.add(dirty((.75, .66, .6), z0, z1 - z0, .7), *block(x - w / 2, x + w / 2, y - d / 2, y + d / 2, z0, z1, brick), *block(x - w / 2 - .06, x + w / 2 + .06, y - d / 2 - .06, y + d / 2 + .06, z1 - .24, z1 - .1, brick)); self.dark(x - w / 2 + .12, x + w / 2 - .12, y - d / 2 + .12, y + d / 2 - .12, z1 + .005)

    def dish(self, x, y, z, turn=0, r=.36):
        iron, c, n = surface('metal_plate', 256), [], 12; M = Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.radians(turn), 4, 'Z') @ Matrix.Rotation(math.radians(58), 4, 'X')
        v = [(0, 0, -.09)] + [(math.cos(math.tau * i / n) * r * k, math.sin(math.tau * i / n) * r * k, -.09 + .09 * k * k) for k in (.55, 1) for i in range(n)]
        f = [(0, 1 + i, 1 + (i + 1) % n) for i in range(n)] + [(1 + i, 1 + n + i, 1 + n + (i + 1) % n, 1 + (i + 1) % n) for i in range(n)]
        self.add((.62, .62, .6), moved(mesh([V(p) for p in v], f + [q[::-1] for q in f], iron), M), rod([(x, y, z - .5), (x, y, z - .05)], .025, iron, 5), moved(rod([(0, -r * .9, 0), (0, -.05, r * .95)], .012, iron, 4), M), moved(box(.07, .07, .1, iron), M @ Matrix.Translation((0, 0, r * .95))))

    def porch(self, x0, x1, y0, y1, z, high, mat, tint, posts=3, rail=True, sag=.12, back=None, steps=0.0, gap=None):
        """A deck along the front from y0 to the wall at y1, with a roof on posts. `steps` is where the way up is, `gap` a stretch without a rail."""
        wood, plank = surface('weathered_planks'), surface('wood_planks_grey'); deck = [face([(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], plank, 2.4, turn=True), face([(x0, y0, z - .16), (x1, y0, z - .16), (x1, y0, z), (x0, y0, z)], wood)]
        deck += [face([(x, a, z - .16), (x, b, z - .16), (x, b, z), (x, a, z)], wood) for x, a, b in ((x1, y0, y1), (x0, y1, y0))]; bits = []
        xs = [x0 + .12 + (x1 - x0 - .24) * i / (posts - 1) for i in range(posts)]
        for i, x in enumerate(xs): lean = rnd.uniform(-.06, .06); bits += [beam((x, y0 + .12, z), (x + lean, y0 + .12, high - .1 - sag * math.sin(math.pi * i / (posts - 1)) * .5), .11, .11, wood), beam((x, y0 + .15, 0), (x, y0 + .15, z), .2, .2, wood)]
        if rail:
            for a, b in zip(xs, xs[1:]):
                if a < steps + .5 and b > steps - .5: continue
                bits.append(beam((a, y0 + .1, z + .85), (b, y0 + .1, z + .85 - rnd.uniform(0, .1)), .06, .06, wood)); bits.append(beam((a, y0 + .1, z + .15), (b, y0 + .1, z + .15), .05, .05, wood))
                bits += [beam((x, y0 + .1, z + .15), (x + rnd.uniform(-.03, .03), y0 + .1, z + .83), .035, .035, wood) for x in np.arange(a + .15, b - .1, .2) if rnd.random() > .22]
        n = max(1, round(z / .2))
        for i in range(n): bits.append(moved(box(1.15, .3, .05, plank), Matrix.Translation((steps, y0 + .12 - .27 * (n - i) + .1, z * (i + .5) / n)))) if n > 1 else None
        self.add(dirty((.66, .62, .56), 0, 1, .6), *deck, *bits)
        if mat: return self.slope((x0 - .15, y0 - .12, high), (x1 + .15, y0 - .12, high), (x1 + .15, y1, back or high + .5), (x0 - .15, y1, back or high + .5), mat, tint, sag=sag)

    def flat(self, x0, x1, y0, y1, z, wall=.45, mat=None, tint=(.6, .57, .52), front=None, tar=(.5, .5, .5)):
        """A flat roof of tar and gravel behind a low wall, higher in the front if `front` says so."""
        cap = mat or surface('concrete_layers_02'); self.add(tar, face([(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], surface('tarred_gravel'), 2.4, cell=1.2, bend=lambda p: p + V((0, 0, perlin.noise(p * .5) * .06))))
        t = .24; self.add(tint, *block(x0, x1, y0, y0 + t, z - .1, front or z + wall, cap), *block(x0, x1, y1 - t, y1, z - .1, z + wall, cap), *block(x0, x0 + t, y0 + t, y1 - t, z - .1, z + wall, cap), *block(x1 - t, x1, y0 + t, y1 - t, z - .1, z + wall, cap))
        felt = surface('bitumen')
        for _ in range(int((x1 - x0) * (y1 - y0) / 22)): w, h = rnd.uniform(.9, 2.6), rnd.uniform(.8, 1.8); q = Matrix.Translation((rnd.uniform(x0 + 1.6, x1 - 1.6), rnd.uniform(y0 + 1.3, y1 - 1.3), z + .075 + rnd.random() * .01)); self.add((rnd.uniform(.5, .9),) * 3, moved(face([(-w / 2, -h / 2, 0), (w / 2, -h / 2, 0), (w / 2, h / 2, 0), (-w / 2, h / 2, 0)], felt, 2.4), q))

    def units(self, spots, z):
        """Cooling units, vents and pipes on a flat roof."""
        iron, unit = surface('metal_plate', 256), piece('exterior_aircon_unit', 'exterior_aircon_unit_rusted', tris=900, size=256)
        for x, y, kind in spots:
            if kind == 'ac':
                self.add(dirty((.62, .6, .55), z, 1, .7), *block(x - .8, x + .8, y - .55, y + .55, z + .12, z + .95, iron), *[beam((x + a, y - .5, z + .06), (x + a, y + .5, z + .06), .1, .12, iron) for a in (-.6, .6)])
                self.add((.12, .12, .12), rod([(x - .3, y, z + .9), (x - .3, y, z + .99)], .36, iron, 14)); self.add((.1, .1, .1), face([(x - .6, y - .3, z + .995), (x, y - .3, z + .995), (x, y + .3, z + .995), (x - .6, y + .3, z + .995)], iron)); self.add((.5, .48, .44), *[beam((x - .3 + math.cos(a) * .34, y + math.sin(a) * .34, z + 1.01), (x - .3 - math.cos(a) * .34, y - math.sin(a) * .34, z + 1.01), .02, .02, iron) for a in np.arange(0, 3.1, .4)])
            elif kind == 'unit': self.put(unit, x, y, z + .02, 90 * rnd.randint(0, 3), 1.2, (.8, .77, .7))
            else: self.stack(x, y, z, z + .7, .12)


# ---- things lying about

def small(name, tris=350, only=None): return piece(name, only, tris=tris, size=256)
def sofa(): return small('sofa_02', 700)
def washer(place, x, y, z, turn=0, open_=False, tint=(.78, .77, .72)):
    iron = surface('metal_plate', 256); M = Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.radians(turn), 4, 'Z')
    ring = [(math.cos(a) * .19, -.315, .42 + math.sin(a) * .19) for a in np.arange(0, math.tau + .1, math.tau / 12)]
    place.add(dirty(tint, z, .9, .5), *[moved(m, M) for m in block(-.32, .32, -.31, .31, 0, .9, iron) + block(-.32, .32, .2, .31, .9, 1.03, iron) + [rod(ring, .028, iron, 5)]]); place.add((.05, .05, .05), moved(mesh([V((0, -.316, .42))] + [V(p) for p in ring[:12]], [(0, 1 + i, 1 + (i + 1) % 12) for i in range(12)], iron), M))


# ---- homes

def trailer(n):
    """A mobile home on blocks. 14 by 5.6 m with its steps."""
    q = Place(f'trailer{n}'); rnd.seed(40 + n); tin, wood, rust = surface('worn_corrugated_iron'), surface('weathered_planks'), surface('rusty_corrugated_iron')
    coat, band = (((.86, .8, .66), (.42, .27, .18)), ((.8, .84, .82), (.2, .4, .42)), ((.72, .66, .56), (.42, .2, .12)), ((.7, .76, .66), (.3, .36, .22)))[n - 1]
    x0, x1, y0, y1, z0, z1 = -6.95, 6.95, -.95, 2.75, .62, 3.05; bad = n == 3
    w = lambda x, kind='glazed', cover=None, wide=1.0: (x, 1.45, wide, .95, kind, cover)
    fronts = {1: [w(-5.4), w(-3.2, 'lit'), w(4.6, 'glazed', 'ac'), (1, .66, .85, 2.0, 'door', (.75, .73, .68))], 2: [w(-5.2, 'glazed', 'plastic', 1.3), w(-2.6), w(3.4), w(5.6, None, 'ply'), (1, .66, .85, 2.0, 'door', (.3, .38, .4))],
              3: [w(-5.5, 'open'), w(-3, 'open', 'board'), w(3.2, 'open'), w(5.4, 'open'), (1, .66, .85, 2.0, 'door', (.34, .24, .18))], 4: [w(-4.9, None, 'ply', 1.4), w(-2.2, 'lit'), w(3.7, 'glazed', 'ac'), w(5.8), (1, .66, .85, 2.0, 'door', (.5, .16, .12))]}[n]
    q.body(x0, x1, y0, y1, z0 + .55, z1, tin, dirty(coat, z0, 2.2, .62, n), {0: [f for f in fronts if f[4] != 'door'], 2: [w(-4), w(0, None, 'ply'), w(4)], 1: [w(0, 'open' if bad else 'glazed')], 3: [w(0)]}, (.62, .6, .55))
    q.body(x0 - .01, x1 + .01, y0 - .01, y1 + .01, z0, z0 + .55, tin, dirty(band, z0, 1.2, .55, n))
    for f in fronts:
        if f[4] == 'door': q.add((.05, .05, .05), face([(f[0] - .46, y0 - .03, .6), (f[0] + .46, y0 - .03, .6), (f[0] + .46, y0 - .03, 2.7), (f[0] - .46, y0 - .03, 2.7)], wood)); q.door(Matrix.Translation((0, (y0 + y1) / 2, 0)), f[0], f[1], f[2], f[3], (y1 - y0) / 2 + .1, f[5])
    # The roof is a shallow bow of tin.
    mid, roof = (y0 + y1) / 2, surface('corrugated_iron_02'); stains = lambda x, y, z: tuple(c * (1.0 + .7 * perlin.noise(V((x * .45 + n, y * .8, 0)))) for c in ((.5, .47, .42) if n != 3 else (.45, .3, .2)))
    south = q.slope((x0 - .1, y0 - .12, z1), (x1 + .1, y0 - .12, z1), (x1 + .1, mid, z1 + .3), (x0 - .1, mid, z1 + .3), roof if not bad else rust, stains, holes=((9.4, .5, 11.2, 1.6),) if bad else ()); north = q.slope((x1 + .1, y1 + .12, z1), (x0 - .1, y1 + .12, z1), (x0 - .1, mid, z1 + .3), (x1 + .1, mid, z1 + .3), roof if not bad else rust, stains)
    if bad: q.dark(x0 + .1, x1 - .1, y0 + .1, y1 - .1, z1 - .25)
    tyre = small('old_tyre', 260)
    for x, y in ((-5.6, .7), (-2.1, 1.6), (.4, .9), (2.9, 2.0), (5.9, .8))[:5 if n % 2 else 3]: q.put(tyre, x, y + .3, z1 + .16 + (.1 if .4 < y < 1.5 else 0), rnd.uniform(0, 90), 1.05, (.6, .6, .6), (90, 0))
    if n in (2, 4): q.tarp(south, -3.4 if n == 2 else 3.2, 1.0, 3.6, 1.9, (.1, .24, .52) if n == 2 else (.3, .32, .3), 3)
    q.stack(-1.2, 1.9, z1, z1 + .85)
    if n != 3: q.dish(6.2, 2.2, z1 + .85, 25)
    # What hides the wheels: lattice, tin and a hole for the dog.
    skirt = [face([(a + .02, y0 + .06, 0), (a + 1.95, y0 + .06, 0), (a + 1.95, y0 + .06, z0), (a + .02, y0 + .06, z0)], tin, 2.4) for a in np.arange(x0, x1 - .5, 1.98) if rnd.random() > (.5 if bad else .22)]
    for a, b, c, d in ((x1 - .06, y0, x1 - .06, y1), (x1, y1 - .06, x0, y1 - .06), (x0 + .06, y1, x0 + .06, y0)): skirt.append(face([(a, b, 0), (c, d, 0), (c, d, z0), (a, b, z0)], tin, 2.4))
    q.add(dirty((.55, .52, .46), 0, .7, .4), *skirt); q.add((.55, .53, .5), *[m for x in np.arange(-6, 6.5, 2) for m in block(x - .2, x + .2, y0 + .2, y0 + .6, 0, z0, surface('rough_block_wall'))]); q.dark(x0 + .1, x1 - .1, y0 + .7, y1 - .1, .03); q.add((.03, .03, .03), face([(x0, y0 + .7, 0), (x1, y0 + .7, 0), (x1, y0 + .7, z0), (x0, y0 + .7, z0)], tin))
    # Steps, a deck, and what stands on it.
    top = q.porch(-.5 if n != 2 else -1.4, 3.0, -2.3, y0, z0, 2.75, rust if n != 1 else None, (.6, .45, .36), posts=3 if n != 2 else 4, steps=1, back=2.98)
    chair, bag, can = small('plastic_monobloc_chair_01', 500), small('trashbag', 350), small('metal_trash_can', 400, 'metal_trash_can_rust')
    if n in (1, 2): q.put(chair, 2.3, -1.5, z0, 200, 1, (.62, .6, .54)); q.put(small('wooden_bucket_01'), -.1, -1.4, z0, 0, 1, (.7, .65, .6))
    if n == 4: q.put(small('Rockingchair_01', 700), 2.2, -1.6, z0, 160, 1, (.6, .55, .5))
    q.put(can, -1.9 if n != 2 else -2.2, -1.5, 0, 30); q.put(bag, -2.6, -1.6, 0, 60, 1.2); q.put(bag, -3.1, -1.4, 0, 200, 1.0)
    if n in (1, 3): washer(q, 4.4, -1.5, 0, 12)
    if n == 3:  # Someone began to build on and gave up.
        posts = [beam((x, -2.6, 0), (x, -2.6, 2.2), .1, .1, wood) for x in (-6.7, -4.7, -3.6)]; q.add((.6, .56, .5), *posts); q.slope((-6.95, -2.75, 2.2), (-3.4, -2.75, 2.2), (-3.4, y0, 2.75), (-6.95, y0, 2.75), rust, (.62, .5, .42), sag=.18); q.put(sofa(), -5.3, -1.6, 0, 4, 1, (.62, .55, .45))
    if n == 4: q.put(small('garden_gnome'), 5.2, -1.7, 0, 20, 1.2); q.put(small('old_tyre', 260), 6.2, -1.6, .13, 0, 1, (.8, .8, .75), (90, 0)); q.put(bag, 6.2, -1.5, .1, 0, .5)
    q.done()


def gabled(name, seed, size, z0, z1, ridge, axis, walls, coat, roofing, tin, holes, porch, trim=WHITE, sag=.12, gone=(), over=.35, metres=2.4):
    """A house: walls, a roof with a ridge along `axis`, and a porch in front. Gives its two roof slopes, the south or left one first."""
    q = Place(name); rnd.seed(seed); x0, x1, y0, y1 = size; mx, my = (x0 + x1) / 2, (y0 + y1) / 2
    q.add(dirty((.62, .6, .56), 0, .6, .5), *[face([(*a, 0), (*b, 0), (*b, z0), (*a, z0)], surface('rough_block_wall'), 2.4) for a, b in (((x0 + .05, y0 + .05), (x1 - .05, y0 + .05)), ((x1 - .05, y0 + .05), (x1 - .05, y1 - .05)), ((x1 - .05, y1 - .05), (x0 + .05, y1 - .05)), ((x0 + .05, y1 - .05), (x0 + .05, y0 + .05)))])
    q.body(x0, x1, y0, y1, z0, z1, surface(walls), dirty(coat, z0, 2.4, .6, seed), holes, trim, metres, (axis, ridge))
    roof, drop = surface(roofing), (ridge - z1) / ((y1 - y0) / 2 if axis == 'x' else (x1 - x0) / 2) * over
    shade = lambda x, y, z: tuple(min(1, c * (1 + .75 * perlin.noise(V((x * .4 + seed, y * .4, z * .4))))) for c in tin)
    if axis == 'x': a = q.slope((x0 - over, y0 - over, z1 - drop), (x1 + over, y0 - over, z1 - drop), (x1 + over, my, ridge), (x0 - over, my, ridge), roof, shade, sag=sag, holes=gone); b = q.slope((x1 + over, y1 + over, z1 - drop), (x0 - over, y1 + over, z1 - drop), (x0 - over, my, ridge), (x1 + over, my, ridge), roof, shade, sag=sag)
    else: a = q.slope((x0 - over, y1 + over, z1 - drop), (x0 - over, y0 - over, z1 - drop), (mx, y0 - over, ridge), (mx, y1 + over, ridge), roof, shade, sag=sag, holes=gone); b = q.slope((x1 + over, y0 - over, z1 - drop), (x1 + over, y1 + over, z1 - drop), (mx, y1 + over, ridge), (mx, y0 - over, ridge), roof, shade, sag=sag)
    if gone: q.dark(x0 + .1, x1 - .1, y0 + .1, y1 - .1, z1 - .3)
    # Tin or tar along the ridge.
    ends = ((x0 - over, my), (x1 + over, my)) if axis == 'x' else ((mx, y0 - over), (mx, y1 + over)); k = 8; line = [V((*[p + (r - p) * i / k for p, r in zip(*ends)], ridge + .02 - sag * math.sin(math.pi * i / k))) for i in range(k + 1)]; q.add(tuple(c * .8 for c in tin), *[beam(p, r, .3, .04, surface('rusty_corrugated_iron')) for p, r in zip(line, line[1:])])
    return q, a, b, q.porch(**porch) if porch else None


def cabin(n):
    """Narrow and deep, one room behind the other. 7 by 11 m."""
    coat, wall, roofing, tin = (((.8, .74, .66), 'wood_planks_grey', 'rusty_corrugated_iron', (.72, .55, .45)), ((.85, .9, .85), 'green_rough_planks', 'corrugated_iron_02', (.62, .58, .52)), ((.9, .9, .9), 'blue_painted_planks', 'rusty_corrugated_iron', (.6, .5, .44)), ((.86, .82, .76), 'exterior_wall_cladding_03', 'grey_roof_01', (.8, .76, .72)))[n - 1]
    w = lambda x, kind='glazed', cover=None: (x, 1.35, .85, 1.25, kind, cover); size = (-3.1, 3.1, -3.5, 5.2)
    holes = {0: [w(-1.75, *(('glazed', None), (None, 'ply'), ('lit', None), ('open', 'board'))[n - 1]), w(1.95, *(('open', 'board'), ('glazed', None), ('glazed', 'plastic'), ('glazed', None))[n - 1]), (.1, .5, .9, 2.05, 'door', ((.4, .18, .13), (.6, .58, .52), (.2, .26, .34), (.33, .28, .22))[n - 1])],
             1: [w(-2.6), w(.2, 'open', 'board'), w(2.8, 'glazed', 'ac')], 3: [w(-2.8, None, 'ply'), w(0), w(2.6)], 2: [w(-1.2, None, 'board'), w(1.4)]}
    q, left, right, top = gabled(f'cabin{n}', 60 + n, size, .45, 3.0, 4.35, 'y', wall, coat, roofing, tin, holes, dict(x0=-3.1, x1=3.1, y0=-5.2, y1=-3.5, z=.45, high=2.55, mat=surface('rusty_corrugated_iron' if n != 2 else 'corrugated_iron_02'), tint=(.6, .48, .4), posts=4, steps=.1, back=2.95), gone=((1.2, 1.2, 3.1, 2.6),) if n == 4 else (), sag=.1 + .07 * (n % 2))
    if n == 4: q.tarp(right, -1.5, 1.7, 3.2, 2.4)
    if n == 2: q.tarp(left, 1.0, 1.9, 2.6, 2.6, (.36, .34, .28), 5)
    for k in range(4): q.patch((left, right)[k % 2], rnd.uniform(-3.5, 3.5), rnd.uniform(.7, 2.4), rnd.uniform(.7, 1.1), rnd.uniform(1, 1.9), surface('corrugated_iron_02' if k % 2 else 'rusty_corrugated_iron'), ((.8, .78, .74), (.5, .34, .26))[k % 2], rnd.uniform(-5, 5))
    (q.chimney if n % 2 else q.stack)(1.6 if n % 2 else -1.4, 3.3, 3.0, 4.9 if n % 2 else 4.8)
    if n in (1, 3): q.put(sofa(), -1.9, -4.15, .45, 0, .92, ((.55, .42, .34), 0, (.4, .45, .5))[n - 1])
    else: q.put(small('Rockingchair_01', 700), -1.8, -4.3, .45, 10, 1, (.65, .6, .55)); q.put(small('wooden_bucket_01'), -2.6, -4.4, .45)
    q.put(small('Television_01', 500), 2.3, -4.2, .45, 190, 1.1); q.put(small('trashbag', 350), 2.6, -4.8, .45, 20, .9); q.done()


def house(n):
    """One storey with a porch across the front. 10 by 9 m."""
    coat, wall, roofing, tin = (((.9, .88, .82), 'exterior_wall_cladding_03', 'grey_roof_01', (.85, .8, .76)), ((.92, .9, .84), 'wood_peeling_paint_weathered', 'rusty_corrugated_iron', (.74, .56, .46)), ((.72, .8, .76), 'exterior_wall_cladding_03', 'corrugated_iron_02', (.66, .62, .56)), ((.9, .86, .78), 'weathered_peeling_timber', 'grey_roof_01', (.62, .6, .58)))[n - 1]
    w = lambda x, kind='glazed', cover=None, wide=1.0: (x, 1.3, wide, 1.25, kind, cover); size = (-4.6, 4.6, -2.2, 4.1)
    front = {1: [w(-3.1, 'lit'), w(-1.5), w(2.9, 'glazed', None, 1.5)], 2: [w(-3, None, 'ply'), w(2.2, 'open', 'board'), w(3.7, 'open', 'board')], 3: [w(-2.8, 'glazed', 'plastic', 1.5), w(2.6, 'glazed', 'ac')], 4: [w(-3.2, 'open', 'board'), w(-1.5, None, 'board'), w(2.8, None, 'ply', 1.5)]}[n]
    holes = {0: front + [(.6, .5, .92, 2.05, 'door', ((.45, .13, .1), (.3, .3, .28), (.62, .6, .55), (.26, .2, .15))[n - 1])], 1: [w(-1.6), w(1.4, 'open' if n > 1 else 'glazed', 'board' if n > 1 else None)], 3: [w(-1.4, 'glazed', 'ac'), w(1.7, None, 'ply')], 2: [w(-3), w(0, None, 'board'), w(3)]}
    q, south, north, top = gabled(f'house{n}', 80 + n, size, .45, 3.0, 4.85, 'x', wall, coat, roofing, tin, holes, dict(x0=-4.6, x1=4.6, y0=-4.1, y1=-2.2, z=.45, high=2.45, mat=surface(roofing), tint=tuple(c * .9 for c in tin), posts=5, steps=.6, back=2.8, sag=.16 + .1 * (n % 2)), gone=((6.3, 1.0, 8.3, 2.5),) if n == 4 else (), sag=(.1, .26, .14, .3)[n - 1])
    if n in (1, 3): q.chimney(-4.6 - .1, 1.2, 0, 5.4)
    else: q.stack(2.6, 2.2, 3.8, 5.1)
    if n == 4: q.tarp(south, -2.3, 1.7, 3.6, 2.3)
    if n == 2: q.tarp(south, 2.6, 1.5, 2.8, 2.5, (.42, .4, .34), -4)
    for k in range(5): q.patch((south, north)[k % 2], rnd.uniform(-4, 4), rnd.uniform(.8, 2.6), rnd.uniform(.7, 1.2), rnd.uniform(.9, 1.8), surface(('corrugated_iron_02', 'bitumen', 'rusty_corrugated_iron')[k % 3]), ((.75, .73, .7), (.8, .8, .8), (.55, .4, .3))[k % 3], rnd.uniform(-4, 4))
    if n != 4: q.dish(4.2, -2.0, 3.8, -20)
    q.put(sofa(), -2.6, -2.75, .45, 0, .95, ((.6, .5, .36), (.42, .4, .46), (.5, .3, .26), (.44, .42, .36))[n - 1]); washer(q, 3.9, -2.7, .45, 0) if n % 2 == 0 else q.put(small('ArmChair_01', 600), 3.5, -3, .45, -15, .9, (.6, .55, .5)); q.put(small('Television_01', 500), -4.0, -3.4, .45, 30); q.put(small('trashbag', 350), 2.3, -3.6, .45, 90, 1.0)
    if n % 2: q.put(small('planter_box_01', 300), 1.9, -3.75, .45, 0, .7, (.7, .7, .7))
    q.done()


def tallhouse(n):
    """A narrow company house on two floors. 8.5 by 9.5 m."""
    coat, wall, roofing, tin = (((.94, .92, .86), 'wood_peeling_paint_weathered', 'grey_roof_01', (.8, .76, .72)), ((.86, .9, .92), 'blue_painted_planks', 'rusty_corrugated_iron', (.68, .52, .44)), ((.86, .82, .7), 'exterior_wall_cladding_03', 'grey_roof_01', (.66, .64, .64)), ((.78, .74, .68), 'wood_planks_grey', 'rusty_corrugated_iron', (.6, .46, .38)))[n - 1]
    w = lambda x, z=1.35, kind='glazed', cover=None: (x, z, .9, 1.35, kind, cover); up = 4.45; size = (-3.7, 3.7, -2.7, 4.3)
    A, B = (('lit', None), ('open', 'board')) if n == 1 else ((None, 'ply'), ('glazed', None)) if n == 2 else (('glazed', None), ('lit', None)) if n == 3 else (('open', 'board'), ('open', None))
    holes = {0: [w(-2.3, 1.35, *A), w(2.4, 1.35, *B), w(-2.3, up, *B), w(0, up), w(2.3, up, *A), (.2, .5, .95, 2.1, 'door', ((.3, .34, .3), (.5, .16, .12), (.6, .58, .5), (.28, .2, .16))[n - 1])]}
    for s in (1, 3): holes[s] = [w(-2, 1.35, *B), w(1.7, 1.35, *A), w(-2, up), w(1.7, up, *B)]
    holes[2] = [w(-1.8), w(1.6, 1.35, None, 'ply'), w(-1.8, up), w(1.6, up)]
    q, left, right, top = gabled(f'tallhouse{n}', 100 + n, size, .45, 6.0, 7.55, 'y', wall, coat, roofing, tin, holes, dict(x0=-3.7, x1=3.7, y0=-4.5, y1=-2.7, z=.45, high=2.75, mat=surface(roofing), tint=tuple(c * .9 for c in tin), posts=4, steps=.2, back=3.25, sag=.18), sag=.12 + .1 * (n % 2))
    q.chimney(1.9, 2.6, 5.5, 8.2); q.patch(left, 1.5, 1.8, 1.4, 1.5, surface('bitumen'), (.8, .8, .8), 4); q.patch(right, -2, 2.2, 1.0, 1.8, surface('corrugated_iron_02'), (.75, .72, .68), -3)
    if n in (2, 4): q.tarp(right, 1.4, 1.9, 2.6, 2.6, (.1, .24, .52) if n == 4 else (.4, .38, .32))
    iron = surface('rusty_metal_02', 256); q.add((.6, .56, .5), rod([(-3.62, -2.78, 5.8), (-3.62, -2.8, 3.4), (-3.7, -2.85, 2.9)], .04, iron, 5), rod([(3.62, -2.78, 5.8), (3.75, -2.95, 4.2)], .04, iron, 5))
    q.put(sofa(), -2.3, -3.3, .45, 0, .95, ((.42, .4, .34), (.5, .34, .26), (.36, .42, .4), (.4, .36, .32))[n - 1]); q.put(small('plastic_monobloc_chair_01', 500), 1.6, -3.4, .45, 190, 1, (.6, .58, .52)); q.put(small('trashbag', 350), 2.8, -3.9, .45, 0, 1.1); q.put(small('trashbag', 350), 3.0, -3.3, .45, 120, .9); q.done()


def burnthouse(n):
    """What the fire left: a floor, black studs, and the roof lying in it. 10 by 9 m."""
    q = Place(f'burnthouse{n}'); rnd.seed(120 + n); char, plank = surface('burned_ground_01'), surface('weathered_planks'); black, grey = (.2, .18, .17), (.32, .29, .27); x0, x1, y0, y1 = -4.6, 4.6, -2.6, 4.1
    q.add((.6, .57, .53), *block(x0, x1, y0, y1, 0, .45, surface('rough_block_wall'))); q.add((.5, .46, .42), face([(x0, y0, .46), (x1, y0, .46), (x1, y1, .46), (x0, y1, .46)], char, 2.4))
    studs, skin = [], []
    for (ax, ay), (bx, by), full in (((x0, y0), (x1, y0), .5), ((x1, y0), (x1, y1), .8), ((x1, y1), (x0, y1), 1.0), ((x0, y1), (x0, y0), .65)):
        long = math.hypot(bx - ax, by - ay); k = int(long / .45)
        for i in range(k + 1):
            t = i / k; x, y = ax + (bx - ax) * t, ay + (by - ay) * t; h = .5 + 2.45 * full * min(1, max(.12, .75 + perlin.noise(V((x * .45, y * .45, n * 3.1))) * 1.3)); studs.append(beam((x, y, .4), (x + rnd.uniform(-.04, .04), y + rnd.uniform(-.04, .04), h), .07, .1, plank))
            if i < k and h > 1.2 and rnd.random() < .75: x2, y2 = ax + (bx - ax) * (i + 1) / k, ay + (by - ay) * (i + 1) / k; top = h * rnd.uniform(.45, .92); skin += [face([(x, y, .45), (x2, y2, .45), (x2, y2, top * rnd.uniform(.8, 1)), (x, y, top)], surface('wood_peeling_paint_weathered'), 2.4), face([(x2, y2, .45), (x, y, .45), (x, y, top), (x2, y2, top * .9)], plank, 2.4)]
    q.add(black, *studs); q.add(lambda x, y, z: tuple(c * max(.12, .75 - max(0, z - .5) * .42 + perlin.noise(V((x, y, z))) * .5) for c in (.6, .56, .5)), *skin); q.parts[-1]['fine'] = True
    beams = [beam((x, y, z), (x + rnd.uniform(-2.6, 2.6), y + rnd.uniform(-2.2, 2.2), rnd.uniform(.5, 2.1)), .09, .16, plank) for x, y, z in ((rnd.uniform(-3.4, 3.4), rnd.uniform(-1.2, 3), rnd.uniform(.5, .9)) for _ in range(26))]; q.add(black, *beams); rust = surface('rusty_corrugated_iron')
    for _ in range(7):  # Tin that came down with the rafters.
        w, h = rnd.uniform(1.2, 2.4), rnd.uniform(1.4, 2.8); g = face([(-w / 2, -h / 2, 0), (w / 2, -h / 2, 0), (w / 2, h / 2, 0), (-w / 2, h / 2, 0)], rust, 2.4, cell=.6, bend=lambda p, s=rnd.random() * 9: p + V((0, 0, perlin.noise(p * .9 + V((s, s, 0))) * .7))); M = Matrix.Translation((rnd.uniform(-3, 3), rnd.uniform(-1.4, 2.8), rnd.uniform(.7, 1.3))) @ Matrix.Rotation(rnd.uniform(0, 3), 4, 'Z') @ Matrix.Rotation(rnd.uniform(-.5, .5), 4, 'X'); q.add((.5, .36, .3), moved(g, M))
    q.chimney(2.9, 1.6, .4, 5.0); q.put(small('electric_stove', 500), .8, 2.9, .5, 170, 1, (.3, .27, .25)); q.put(small('old_bed_frame', 700), -2.9, 1.6, .5, 80, 1, (.3, .22, .18)); washer(q, 1.9, 3.1, .46, 180, tint=(.32, .28, .25))
    q.porch(-4.6, 4.6, -4.2, -2.6, .45, 2.4, None, None, posts=5, rail=False, steps=.6); q.parts[-1]['tint'] = lambda x, y, z: tuple(c * max(.18, .62 - (z > .5) * .3 + perlin.noise(V((x * .6, y, 0))) * .5) for c in (.66, .62, .56)); q.done()


def shed(n):
    q = Place(f'shed{n}'); rnd.seed(140 + n); wall = surface(('wood_planks_grey', 'rusty_corrugated_iron', 'weathered_peeling_timber', 'green_rough_planks')[n - 1]); coat = ((.7, .66, .6), (.62, .5, .42), (.8, .76, .7), (.8, .84, .8))[n - 1]
    q.body(-1.65, 1.65, -1.3, 1.3, 0, 2.15, wall, dirty(coat, 0, 1.8, .5, n), {0: [(-.2, .02, 1.1, 1.85, 'door', tuple(c * .7 for c in coat))]}, coat); top = q.slope((-1.78, -1.48, 2.62), (1.78, -1.48, 2.62), (1.78, 1.42, 2.12), (-1.78, 1.42, 2.12), surface('rusty_corrugated_iron' if n != 2 else 'corrugated_iron_02'), (.62, .48, .4), sag=.1)
    q.add(dirty(coat, 0, 1.8, .5), *[face(p, wall, 2.4) for p in ([(-1.65, -1.3, 2.1), (1.65, -1.3, 2.1), (1.65, -1.3, 2.6), (-1.65, -1.3, 2.6)], [(1.65, -1.3, 2.1), (1.65, 1.3, 2.1), (1.65, -1.3, 2.58)], [(-1.65, 1.3, 2.1), (-1.65, -1.3, 2.1), (-1.65, -1.3, 2.58)])]); q.put(small('old_tyre', 260), .6, .1, 2.42, 0, 1, (.6, .6, .6), (80, 0)); q.done()


def carport(n):
    q = Place(f'carport{n}'); rnd.seed(150 + n); wood = surface('weathered_planks'); q.add((.6, .56, .5), *[beam((x, y, 0), (x + rnd.uniform(-.05, .05), y, 2.3 + (x > 0) * .22), .11, .11, wood) for x in (-1.85, 1.85) for y in (-2.8, 0, 2.8)], *[beam((x, -2.9, 2.28 + (x > 0) * .22), (x, 2.9, 2.28 + (x > 0) * .22), .08, .14, wood) for x in (-1.85, 1.85)])
    top = q.slope((-2, 3, 2.36), (-2, -3, 2.36), (2, -3, 2.6), (2, 3, 2.6), surface(('rusty_corrugated_iron', 'corrugated_iron_02')[n % 2]), ((.62, .48, .4), (.66, .62, .56))[n % 2], sag=.12)
    if n % 2: q.tarp(top, .6, 2, 2.6, 2.4)
    q.put(small('trashbag', 350), -1.3, 2.3, 0, 0, 1.2); q.put(small('old_tyre', 260), 1.2, 2.4, .13, 0, 1, (1, 1, 1), (90, 0)); q.put(small('old_tyre', 260), 1.25, 2.35, .33, 0, 1, (1, 1, 1), (90, 0)); q.put(small('cardboard_box_01', 200), .2, 2.4, 0, 20); q.done()


# ---- shops. Their names are written by the game, see SIGNS in src/assets/town.ts.

STEEL = (.42, .4, .37)

def awning(q, x0, x1, y0, y1, low, high, mat, tint, posts=(), sag=.06):
    """A roof over the pavement, from the wall at y1 out to y0."""
    top = q.slope((x0, y0, low), (x1, y0, low), (x1, y1, high), (x0, y1, high), mat, tint, sag=sag)
    q.add(STEEL, *[beam((x, y0 + .12, 0), (x, y0 + .12, low - .05), .09, .09, surface('rusty_metal_02', 256)) for x in posts]); return top


def backside(q, x0, x1, y1, z=2.6, shut=False):
    """What every shop has behind it: a steel door with a lamp, a meter, pipes and bags."""
    iron = surface('rusty_metal_02', 256); q.put(piece('utility_box_01', tris=400, size=256), x1 - 1.1, y1 + .12, .7, 180, 1, (.8, .78, .74)); q.add((.55, .5, .46), rod([(x1 - 1.9, y1 + .06, 0), (x1 - 1.9, y1 + .06, z + 1.4)], .05, iron, 6), rod([(x1 - 1.1, y1 + .05, 1.5), (x1 - 1.1, y1 + .05, z + 1.4)], .03, iron, 5), rod([(x0 + .5, y1 + .07, 0), (x0 + .5, y1 + .07, z + 1.4)], .06, iron, 6))
    for x, t in ((x0 + 1.4, 10), (x0 + 2.1, 130), (x0 + 1.8, 250)): q.put(small('trashbag', 350), x, y1 + .5, 0, t, 1.1)
    q.put(small('cardboard_box_01', 200), x0 + 2.8, y1 + .45, 0, 25)


BACK = lambda w, look=(.4, .36, .32): [(-w * .15, .06, 1.0, 2.1, 'door', look), (w * .22, 1.9, 1.0, .7, 'glazed', 'bars')]


def bar(n):
    """A block box with a wooden front and a tin porch. 14 by 11 m."""
    q = Place(f'bar{n}'); rnd.seed(200 + n); x0, x1, y0, y1, z = -6.9, 6.9, -3.7, 5.4, 3.5
    wall, coat, front, trim = (('rough_block_wall', (.62, .6, .55), 'weathered_planks', (.62, .46, .32)), ('painted_brick', (.7, .5, .42), 'weathered_peeling_timber', (.62, .66, .6)))[n - 1]
    w = lambda x, kind='lit', cover='bars', wide=1.5: (x, 1.4, wide, 1.05, kind, cover)
    holes = {0: [w(-4.4), w(-1.9) if n == 1 else w(-1.9, None, 'ply'), w(3.6, *(('open', 'board') if n == 1 else ('lit', 'bars')), 1.7), (.7, .06, 1.1, 2.15, 'door', ((.36, .12, .09), (.2, .3, .26))[n - 1])], 1: [w(-1.6, 'glazed'), w(2.4, None, 'ply')], 3: [w(-2, None, 'ply')], 2: BACK(13.8)}
    q.body(x0, x1, y0, y1, 0, z, surface(wall), dirty(coat, 0, 2.6, .5, n), holes, (.5, .42, .34)); q.flat(x0, x1, y0, y1, z, .4, surface(wall), coat)
    # The false front, higher than the roof behind it.
    wood = surface(front); q.add(dirty(trim, 2.6, 1.6, .75, n), *block(x0 - .1, x1 + .1, y0 - .16, y0 + .14, 3.05, 4.35, wood), *block(-3.9, 3.9, y0 - .2, y0 + .12, 4.35, 4.62, wood, under=True))
    for s in (-1, 1): q.add((.5, .4, .3), beam((s * 3, y0 + .1, 4.3), (s * 3, y0 + 1.6, 3.6), .08, .08, wood))
    q.porch(-6.9, 6.9, -5.35, y0, .1, 2.6, surface('rusty_corrugated_iron' if n == 1 else 'corrugated_iron_02'), (.6, .47, .38), posts=6, rail=False, steps=.7, back=3.05, sag=.12)
    q.units([(-3.6, 1.6, 'ac'), (2.6, 3.4, 'unit'), (4.8, .4, 'pipe'), (-.4, 3.8, 'pipe')], z); backside(q, x0, x1, y1)
    keg, chair, crate = small('barrel_03', 400), small('plastic_monobloc_chair_01', 500), small('plastic_crate_01', 400)
    q.put(small('metal_trash_can', 400, 'metal_trash_can_rust'), 2.0, -4.2, .1, 0, 1); q.put(keg, -6.2, -4.3, .1, 0, (.8, .8, .75), (.6, .5, .42)); q.put(chair, -3.1, -4.4, .1, 170, 1, (.5, .5, .46)); q.put(chair, 5.6, -4.3, .1, 200, 1, (.5, .5, .46)); q.put(crate, 6.3, -4.1, .1, 10); q.put(crate, 6.3, -4.1, .4, 24); q.done()


def stripclub(n):
    """No windows at all, and a canopy over the door. 18 by 13 m."""
    q = Place(f'stripclub{n}'); rnd.seed(220 + n); x0, x1, y0, y1, z = -8.9, 8.9, -4.4, 6.4, 4.2; brick, block_, iron = surface('painted_brick'), surface('rough_block_wall'), surface('rusty_metal_02', 256); coat = (.5, .34, .46)
    q.body(x0, x1, y0, y1, .5, z, surface('whitewashed_brick'), dirty(coat, 0, 3.4, .55, 3), {0: [(-1.0, .5, 1.0, 1.75, 'door', (.12, .1, .12)), (.05, .5, 1.0, 1.75, 'door', (.12, .1, .12)), (-6.4, .9, 1.5, 2.1, None, None), (5.2, .9, 1.5, 2.1, None, None)], 2: BACK(17.8, (.3, .28, .28))}, (.2, .17, .2))
    q.add(dirty((.2, .16, .2), 0, .8, .6), *block(x0 - .04, x1 + .04, y0 - .04, y1 + .04, 0, .52, block_))
    q.flat(x0, x1, y0, y1, z, .55, surface('whitewashed_brick'), coat, 5.2); q.add((.2, .16, .2), *block(x0 - .1, x1 + .1, y0 - .1, y0 + .3, 5.1, 5.26, surface('concrete_layers_02'), under=True))
    # Posters behind glass went grey years ago. The game lights their frames.
    for x in (-6.4, 5.2): q.add((.16, .13, .16), face([(x - .75, y0 + .03, .9), (x + .75, y0 + .03, .9), (x + .75, y0 + .03, 3.0), (x - .75, y0 + .03, 3.0)], surface('damaged_plaster'), 2.4))
    # Canopy, posts and what is left of the carpet.
    q.add((.3, .2, .27), *block(-2.6, 1.7, -6.4, y0, 2.75, 3.15, surface('metal_plate', 256), under=True)); q.dark(-2.5, 1.6, -6.3, y0, 3.155)
    q.add((.5, .42, .3), *[rod([(x, -6.2, 0), (x, -6.2, 2.75)], .06, iron, 8) for x in (-2.4, 1.5)], *[rod([(x, y, 0), (x, y, .95)], .03, iron, 6) for x in (-1.9, 1.0) for y in (-6.0, -4.8)], *[rod([(x, -6 + 1.2 * i / 6, .92 - .22 * math.sin(math.pi * i / 6)) for i in range(7)], .025, iron, 5) for x in (-1.9, 1.0)])
    q.add((.42, .1, .13), face([(-1.7, -6.45, .015), (.8, -6.45, .015), (.8, y0, .015), (-1.7, y0, .015)], surface('dirty_carpet'), 2.4))
    q.units([(-5, 2.6, 'ac'), (4.6, 3.8, 'ac'), (0, 4.4, 'unit'), (6.6, -.6, 'pipe'), (-2.6, -1.2, 'pipe'), (-7.2, -1.8, 'pipe')], z); backside(q, x0, x1, y1, 3)
    q.put(small('metal_trash_can', 400, 'metal_trash_can_rust'), 2.7, -4.9, 0, 0, 1); q.put(small('trashbag', 350), 3.4, -4.9, 0, 0, 1.1); q.put(small('plastic_monobloc_chair_01', 500), -3.4, -5.0, 0, 190, 1, (.45, .4, .42)); q.done()


def gunstore(n):
    """Brick, bars on everything, and a tin awning. 12 by 10 m."""
    q = Place(f'gunstore{n}'); rnd.seed(240 + n); x0, x1, y0, y1, z = -5.9, 5.9, -3.4, 4.9, 3.7; brick = surface('red_brick_03'); coat = (.74, .62, .54)
    q.body(x0, x1, y0, y1, 0, z, brick, dirty(coat, 0, 2.6, .55, 5), {0: [(-3.5, .95, 2.9, 1.6, 'lit', 'bars'), (3.5, .95, 2.9, 1.6, 'open', 'bars'), (0, .06, 1.15, 2.2, 'door', (.3, .32, .3))], 1: [(-1, 1.9, 1.2, .7, 'glazed', 'bars')], 2: BACK(11.8)}, (.34, .36, .32)); q.flat(x0, x1, y0, y1, z, .45, brick, coat, 4.8)
    q.add((.3, .34, .28), *block(x0 + .3, x1 - .3, y0 - .13, y0 + .05, 3.42, 4.62, surface('weathered_planks'), under=True)); awning(q, x0, x1, -4.85, y0, 2.62, 3.2, surface('corrugated_iron_02'), (.55, .56, .48), (-5.7, -1.9, 1.9, 5.7))
    q.units([(-2.6, 1.6, 'ac'), (2.8, 2.4, 'unit'), (4.4, -.8, 'pipe')], z); backside(q, x0, x1, y1); bag = small('cement_bag', 300)
    for i, x in enumerate((-5.1, -4.4, -3.7, -4.75, -4.05)): q.put(bag, x, -4.1, .0 if i < 3 else .16, rnd.uniform(-8, 8), 1.1, (.6, .52, .4))
    q.put(small('wooden_military_crate', 600), 4.6, -4.0, 0, 6); q.put(small('wooden_crate_01', 400), 3.4, -4.1, 0, -14); q.done()


def liquor(n):
    """Whitewashed brick with big barred windows. 13 by 10 m."""
    q = Place(f'liquor{n}'); rnd.seed(260 + n); x0, x1, y0, y1, z = -6.4, 6.4, -3.7, 4.9, 3.6; brick = surface('whitewashed_brick'); coat = (.88, .84, .74)
    q.body(x0, x1, y0, y1, 0, z, brick, dirty(coat, 0, 2.6, .5, 6), {0: [(-4.0, .8, 3.2, 1.8, 'lit', 'bars'), (1.7, .8, 2.4, 1.8, 'open', 'bars'), (4.8, .8, 2.0, 1.8, None, 'ply'), (-.9, .06, 1.2, 2.2, 'door', (.5, .12, .1))], 1: [(1, 1.9, 1.2, .7, 'glazed', 'bars')], 2: BACK(12.8)}, (.5, .14, .11)); q.flat(x0, x1, y0, y1, z, .4, brick, coat, 4.8)
    q.add(dirty((.6, .14, .1), 2.5, 1, .7), *block(x0 - .05, x1 + .05, y0 - .05, y0 + .1, 2.95, 3.3, surface('metal_plate', 256))); awning(q, x0, x1, -4.9, y0, 2.6, 2.98, surface('worn_corrugated_iron'), (.6, .2, .16), (-6.2, -2.2, 2.2, 6.2))
    q.units([(-3.4, 1.4, 'ac'), (1.2, 2.8, 'ac'), (4.6, 0, 'pipe')], z); backside(q, x0, x1, y1); crate = small('plastic_crate_01', 400)
    for x, k, t in ((5.6, 0, 4), (5.6, .3, -9), (5.2, 0, 60)): q.put(crate, x, -4.3, k, t)
    q.put(small('trashbag', 350), 3.6, -4.4, 0, 0, 1); q.done()


def weedshop(n):
    """An old house front painted green, the only new paint in town. 10 by 9 m."""
    q = Place(f'weedshop{n}'); rnd.seed(280 + n); x0, x1, y0, y1, z = -4.9, 4.9, -3.0, 4.4, 3.4; wall = surface('exterior_wall_cladding_03'); coat = (.42, .66, .42)
    q.body(x0, x1, y0, y1, 0, z, wall, dirty(coat, 0, 2.4, .6, 7), {0: [(-2.7, .8, 2.8, 1.75, 'lit', None), (3.0, .8, 2.2, 1.75, 'lit', 'bars'), (.7, .06, 1.1, 2.15, 'door', (.16, .24, .16))], 1: [(-.5, 1.3, 1.1, 1.2, 'glazed', 'ac')], 2: BACK(9.8)}, (.9, .88, .78)); q.flat(x0, x1, y0, y1, z, .35, wall, coat, 4.6)
    q.add((.86, .84, .74), *block(x0 - .1, x1 + .1, y0 - .14, y0 + .1, 4.48, 4.64, surface('weathered_planks'), under=True)); awning(q, x0, x1, -4.3, y0, 2.6, 3.0, surface('corrugated_iron_02'), (.36, .56, .36), (-4.7, 0, 4.7))
    q.units([(-2, 1.6, 'ac'), (2.4, 2.4, 'unit'), (3.6, -.6, 'pipe')], z); backside(q, x0, x1, y1); planter = small('planter_box_01', 300)
    for x in (-4.0, -1.7): q.put(planter, x, -3.6, 0, 0, .8, (.8, .8, .75))
    q.put(small('plastic_monobloc_chair_01', 500), 3.6, -3.6, 0, 185, 1, (.55, .6, .5)); q.done()


def burgers(n):
    """A red mansard roof on glass and brick, with a window for cars on its right. 15 by 11 m."""
    q = Place(f'burgers{n}'); rnd.seed(300 + n); x0, x1, y0, y1, z = -6.6, 6.0, -4.6, 4.7, 3.1; brick = surface('red_brick_03'); coat = (.86, .74, .6); red = lambda x, y, k: tuple(c * (1 + .5 * perlin.noise(V((x * .5, y * .5, k)))) for c in (.66, .14, .09)); tin = surface('worn_corrugated_iron')
    q.body(x0, x1, y0, y1, 0, z, brick, dirty(coat, 0, 2.4, .6, 8), {0: [(-4.3, .7, 3.6, 2.0, 'lit', None), (-.2, .7, 1.6, 2.0, 'open', None), (4.2, .7, 3.2, 2.0, 'glazed', None), (1.6, .06, 1.2, 2.3, 'door', (.55, .5, .4))], 3: [(1.8, .7, 3.4, 2.0, 'glazed', None), (-2.4, .7, 3.0, 2.0, None, 'ply')], 1: [(-.6, 1.0, 1.6, 1.3, 'lit', None), (2.4, 1.0, 1.2, 1.3, None, 'ply')], 2: BACK(12.6)}, (.86, .8, .66))
    o, k = .75, .55; low, top = z - .15, 4.75; A = [(x0 - o, y0 - o), (x1 + o, y0 - o), (x1 + o, y1 + .3), (x0 - o, y1 + .3)]; B = [(x0 + k, y0 + k), (x1 - k, y0 + k), (x1 - k, y1 - k), (x0 + k, y1 - k)]
    q.add(red, *[face([(*A[i], low), (*A[(i + 1) % 4], low), (*B[(i + 1) % 4], top), (*B[i], top)], tin, 2.4, cell=1.2) for i in range(4)])
    q.add((.8, .74, .6), *[beam((*A[i], low - .06), (*A[(i + 1) % 4], low - .06), .16, .18, surface('metal_plate', 256)) for i in range(4)], *[beam((*B[i], top), (*B[(i + 1) % 4], top), .2, .16, surface('metal_plate', 256)) for i in range(4)]); q.add((.5, .47, .4), face([(*A[3], low - .1), (*A[2], low - .1), (*A[1], low - .1), (*A[0], low - .1)], surface('damaged_plaster')))
    q.add((.5, .5, .5), face([(*p, 4.1) for p in B], surface('tarred_gravel'))); q.add((.4, .16, .12), *[face([(*B[(i + 1) % 4], 4.1), (*B[i], 4.1), (*B[i], top), (*B[(i + 1) % 4], top)], tin) for i in range(4)]); q.units([(-3, .8, 'ac'), (1.6, 1.6, 'ac'), (3.8, -1.6, 'pipe'), (-.6, 2.8, 'unit'), (-4.6, -1.8, 'pipe')], 4.1)
    # The drive through: a shelf, a small roof, and the board with the menu.
    q.add((.7, .66, .58), *block(x1, x1 + .35, -1.6, .4, .92, 1.0, surface('metal_plate', 256), under=True)); q.add((.5, .45, .4), rod([(7.1, 3.6, 0), (7.1, 3.6, 1.2)], .06, surface('rusty_metal_02', 256), 6)); q.add((.2, .18, .16), *block(6.9, 7.3, 2.7, 4.5, 1.1, 2.5, surface('metal_plate', 256), under=True))
    backside(q, x0, x1, y1); q.put(small('metal_trash_can', 400, 'metal_trash_can_rust'), 2.8, -5.0, 0); q.put(small('trashbag', 350), -6.0, -5.0, 0, 0, 1.0); q.put(small('plastic_crate_02', 400), 5.4, -5.0, 0, 12); q.done()


def church(n):
    """White boards, a steep tin roof and a steeple. 9 by 15 m."""
    walls, roofing = surface('exterior_wall_cladding_03'), 'grey_roof_01' if n % 2 else 'corrugated_iron_02'; tall = lambda x, kind='glazed', cover=None: (x, 1.3, .85, 2.0, kind, cover)
    side = [tall(-3.6), tall(-.8, 'lit'), tall(2.0, 'open', 'board'), tall(4.8)]; coat = (.98, .96, .9)
    q, left, right, _ = gabled(f'church{n}', 320 + n, (-3.9, 3.9, -4.6, 7.0), .5, 3.9, 6.3, 'y', 'exterior_wall_cladding_03', coat, roofing, (.62, .6, .58), {0: [tall(-2.7), tall(2.7)], 1: side, 3: [tall(-4.6), tall(-1.8, 'open', 'board'), tall(1.0, 'lit'), tall(3.8)], 2: [(0, 2.2, 1.2, 1.4, 'glazed', None)]}, None, sag=.14, over=.4)
    # The tower stands in front of the gable, with the way in at its foot.
    q.body(-1.45, 1.45, -6.3, -4.4, .5, 5.7, walls, dirty(coat, .4, 2.4, .65, n), {0: [(0, .5, 1.3, 2.3, 'door', (.3, .14, .1)), (0, 3.9, .8, 1.1, 'open', None)]}, (.9, .88, .8))
    q.add((.6, .57, .53), *block(-1.4, 1.4, -6.25, -4.4, 0, .5, surface('rough_block_wall'))); tip, eave = (0, -5.35, 6.95), 1.72; C = [(-eave, -5.35 - 1.25, 5.65), (eave, -5.35 - 1.25, 5.65), (eave, -5.35 + 1.25, 5.65), (-eave, -5.35 + 1.25, 5.65)]
    q.add((.5, .47, .45), *[face([C[i], C[(i + 1) % 4], tip], surface(roofing), 2.4) for i in range(4)], face(C[::-1], surface('weathered_planks'))); wood = surface('wood_peeling_paint_weathered'); q.add((.95, .92, .84), beam((0, -5.35, 6.7), (.06, -5.35, 8.2), .1, .1, wood), beam((-.36, -5.35, 7.66), (.42, -5.35, 7.72), .1, .1, wood))
    q.add((.62, .6, .56), *[m for i in range(3) for m in block(-1.1, 1.1, -7.35 + .33 * i, -6.3, .16 * i, .16 * i + .17, surface('concrete_layers_02'))]); q.add((.5, .46, .42), *[rod([(x, -7.2, 0), (x, -7.2, 1.0), (x, -6.35, 1.45)], .025, surface('rusty_metal_02', 256), 5) for x in (-1.15, 1.15)]); q.chimney(-2.4, 5.4, 4.2, 6.8, .6, .55); q.done()


def storefront(n):
    """One of a row on the main street. 9 by 10 m."""
    q = Place(f'storefront{n}'); rnd.seed(340 + n); x0, x1, y0, y1, z = -4.45, 4.45, -3.9, 4.9, 3.9
    wall, coat, trim, cloth = (('red_brick_03', (.76, .66, .58), (.24, .34, .26), (.3, .4, .3)), ('painted_brick', (.62, .76, .8), (.84, .8, .7), (.24, .36, .5)), ('whitewashed_brick', (.78, .72, .6), (.4, .3, .22), None), ('red_brick_03', (.6, .5, .46), (.5, .47, .4), None))[n - 1]; brick = surface(wall)
    show = lambda x, kind='glazed', cover=None: (x, .7, 2.9, 2.0, kind, cover); holes = {0: [[show(-2.6, 'lit', 'bars'), show(2.6, 'glazed', 'bars')], [show(-2.6), show(2.6, 'open')], [show(-2.6, 'open', 'board'), show(2.6, None, 'ply')], [show(-2.6, None, 'ply'), show(2.6, 'open', 'board')]][n - 1] + [(0, .06, 1.1, 2.3, 'door', tuple(c * .8 for c in trim))], 2: BACK(8.9)}
    q.body(x0, x1, y0, y1, 0, z, brick, dirty(coat, 0, 2.6, .6, 9 + n), holes, trim); q.flat(x0, x1, y0, y1, z, .35, brick, coat, 4.8); stone = surface('concrete_layers_02')
    q.add(trim, *block(x0, x1, y0 - .1, y0 + .05, 3.0, 3.95, surface('weathered_planks'), under=True)); q.add((.66, .62, .55), *block(x0 - .05, x1 + .05, y0 - .2, y0 + .3, 4.7, 4.98, stone, under=True), *block(x0, x1, y0 - .16, y0 + .02, 3.95, 4.08, stone, under=True), *[m for x in np.arange(x0 + .4, x1, .8) for m in block(x - .09, x + .09, y0 - .16, y0, 4.5, 4.7, stone, under=True)])
    if cloth: awning(q, x0 + .1, x1 - .1, -5.0, y0, 2.55, 3.02, surface('concrete_wall_003'), cloth, sag=.16)
    q.units([(-1.6, 1.4, 'ac'), (2.2, 2.6, 'unit' if n % 2 else 'pipe'), (2.9, -1.4, 'pipe')], z); backside(q, x0, x1, y1)
    if n > 2: q.put(small('trashbag', 350), 3.6, -4.4, 0, 0, 1.2); q.put(small('cardboard_box_01', 200), 2.7, -4.4, 0, 30); q.put(small('trashbag', 350), -3.9, -4.4, 0, 70, 1)
    else: washer(q, 3.6, -4.35, 0, 8) if n == 2 else q.put(small('Television_01', 500), 3.5, -4.4, 0, 10, 1.2)
    q.done()


HOMES = dict(trailer=trailer, cabin=cabin, house=house, tallhouse=tallhouse, burnthouse=burnthouse, shed=shed, carport=carport)

# ---- by the road

def lathe(profile, mat, sides=14, metres=1.2):
    """Spins (x, radius) pairs around the x axis."""
    v = [(x, math.cos(math.tau * k / sides) * r, math.sin(math.tau * k / sides) * r) for x, r in profile for k in range(sides)]; m = mesh([V(p) for p in v], [((i - 1) * sides + (k + 1) % sides, (i - 1) * sides + k, i * sides + k, i * sides + (k + 1) % sides) for i in range(1, len(profile)) for k in range(sides)], mat, metres); return m


def wire(size=256):
    """Chain link, seen through. Its name makes the game draw it like leaves."""
    if 'leaf.wire' not in cells:
        y, x = np.mgrid[0:size, 0:size] / size * 4; on = np.minimum(*(np.minimum((x + s * y) % 1, 1 - (x + s * y) % 1) for s in (1, -1))) < .13
        color = np.zeros((size, size, 4), np.float32); color[..., :3] = (.46, .43, .39); color[..., 3] = on; rough = np.repeat(on[..., None], 4, 2).astype(np.float32); cells['leaf.wire'] = dict(size=size, color=color, rough=rough)
    return bpy.data.materials.get('leaf.wire') or bpy.data.materials.new('leaf.wire')


def roadside():
    rust, rust2, wood, plate_, grey, plank = surface('rusty_metal_02', 256), surface('rusty_corrugated_iron'), surface('weathered_planks'), surface('metal_plate', 256), surface('wood_planks_grey'), surface('wood_peeling_paint_weathered')
    # The wires hang from the ends of the cross arm, at (0.95, 7.05), (-0.95, 7.05) and (0, 7.35). See wires() in src/assets/town.ts.
    for n, preset in ((1, 'preset_01'), (2, 'preset_03')):
        q = Place(f'utilitypole{n}'); rnd.seed(400 + n); iron = surface('rusty_metal_02', 256); q.add((.5, .42, .34), rod([(0, 0, 0), (.02, .01, 3.6), (0, 0, 7.5)], .13, wood, 9), beam((-1.05, .1, 6.85), (1.05, .1, 6.85), .1, .12, wood), beam((-.6, .1, 6.8), (0, .1, 6.2), .05, .05, wood), beam((.6, .1, 6.8), (0, .1, 6.2), .05, .05, wood))
        q.add((.36, .2, .14), *[rod([(x, y, z - .14), (x, y, z)], r, plate_, 7) for x, y, z in ((-.95, .1, 7.05), (.95, .1, 7.05), (0, 0, 7.62)) for r in (.045,)])
        if n == 2: q.add((.52, .52, .5), rod([(.3, .0, 5.1), (.3, .0, 6.05)], .24, plate_, 12)); q.add((.5, .5, .48), face([(.1, -.2, 6.05), (.5, -.2, 6.05), (.5, .2, 6.05), (.1, .2, 6.05)], plate_)); q.add((.1, .1, .1), rod([(.3, 0, 6.05), (.4, .05, 6.4), (.95, .1, 6.8)], .015, iron, 4))
        q.add((.55, .52, .46), *[rod([(-.16 if k % 2 else .16, 0, 2.2 + k * .45), (0, 0, 2.2 + k * .45)], .015, iron, 4) for k in range(9)], beam((0, -.135, 1.2), (0, -.135, 1.7), .012, .25, plank)); q.done()
    for n, tint, lean in ((1, (.5, .52, .54), 3), (2, (.36, .14, .1), -9)):
        q = Place(f'mailbox{n}'); M = Matrix.Rotation(math.radians(lean), 4, 'Y'); prof = [(-.11, 0), (.11, 0), (.11, .14)] + [(math.cos(a) * .11, .14 + math.sin(a) * .11) for a in np.arange(.4, 3.1, .45)] + [(-.11, .14)]; k = len(prof); v = [V((x, y, 1.05 + z)) for y in (-.27, .27) for x, z in prof]
        q.add(tint, moved(mesh(v, [(i, (i + 1) % k, k + (i + 1) % k, k + i) for i in range(k)] + [tuple(range(k))[::-1], tuple(range(k, 2 * k))], plate_, 1.2), M)); q.add((.55, .48, .4), moved(beam((0, 0, 0), (0, 0, 1.05), .1, .1, wood), M), moved(beam((0, -.2, 1.02), (0, .24, 1.02), .16, .05, wood), M)); q.add((.6, .1, .08), moved(box(.015, .05, .16, plate_), M @ Matrix.Translation((.125, 0, 1.3)))); q.done()
    for n, scan, tint in ((1, 'sofa_02', (.62, .5, .36)), (2, 'sofa_02', (.4, .46, .5)), (3, 'Sofa_01', (.6, .42, .36))):
        p = small(scan, 1100); q = Place(f'couch{n}'); q.parts.append(at(p, scale=scale_to(p, 2.1, .9, .85), tint=tint)); n == 2 and q.put(small('trashbag', 350), .5, -.1, .4, 30, .8); q.done()
    q = Place('whitegoods1'); washer(q, -.42, 0, 0, 5); q.put(small('electric_stove', 600), .4, .02, 0, -6, 1, (.8, .78, .72)); q.done()
    q = Place('whitegoods2'); washer(q, -.45, .02, 0, 174, tint=(.62, .6, .5)); F = Matrix.Translation((.38, 0, .36)) @ Matrix.Rotation(math.radians(90), 4, 'X') @ Matrix.Translation((0, 0, -.34)); q.add(dirty((.8, .78, .7), 0, .8, .5), *[moved(m, F @ Matrix.Diagonal((.95, .95, .5, 1))) for m in block(-.38, .38, -.36, .36, 0, 1.4, plate_, under=True)]); q.done()
    q = Place('lpgtank1'); q.add(dirty((.84, .84, .8), .2, .9, .55), moved(lathe([(-1.42, .02), (-1.38, .22), (-1.24, .38), (-1.0, .46), (1.0, .46), (1.24, .38), (1.38, .22), (1.42, .02)], plate_, 18), Matrix.Translation((0, 0, .72)))); q.add((.55, .52, .46), *[m for x in (-.85, .85) for m in block(x - .1, x + .1, -.4, .4, 0, .34, surface('rough_block_wall'))]); q.add((.5, .5, .48), rod([(0, 0, 1.15), (0, 0, 1.32)], .14, plate_, 10), rod([(.1, .1, 1.2), (.7, .5, .9), (.7, .52, 0)], .015, rust, 5)); q.done()
    q = Place('icebox1'); q.add(dirty((.82, .84, .84), 0, 1.6, .55), *block(-.98, .98, -.4, .4, .08, 1.9, plate_)); q.add((.12, .12, .12), *block(-.94, .94, -.36, .36, 0, .1, plate_), *[box_ for x in (-.02,) for box_ in block(x, x + .03, -.412, -.4, .2, 1.4, plate_)]); q.add((.45, .44, .42), *[beam((x, -.44, .7), (x, -.44, 1.1), .03, .04, plate_) for x in (-.12, .14)]); q.done()
    # Rust and a swing that hangs from one chain.
    q = Place('swingset1'); legs = [rod([(s * 1.6, y, 0), (s * 1.45, 0, 2.1)], .035, rust, 6) for s in (-1, 1) for y in (-.95, .95)]; seat = lambda x, a, b: [rod([(x - .22, 0, 2.08), (x - .22, a, .55)], .012, rust, 4), rod([(x + .22, 0, 2.08), (x + .22, b, .55)], .012, rust, 4), beam((x - .24, a, .54), (x + .24, b, .54), .2, .035, wood)]
    q.add((.6, .36, .26), *legs, rod([(-1.5, 0, 2.1), (1.5, 0, 2.1)], .04, rust, 7), *seat(-.7, .1, .16)); q.add((.6, .36, .26), rod([(.4, 0, 2.08), (.42, 0, .75)], .012, rust, 4), beam((.42, 0, .75), (.62, .02, .32), .2, .035, wood), rod([(.86, 0, 2.08), (.86, .02, 1.3)], .012, rust, 4)); q.done()
    for n in (1, 2, 3):
        q = Place(f'chainlink{n}'); rnd.seed(430 + n); q.add((.55, .5, .46), *[rod([(x, 0, 0), (x, 0, 1.5)], .035, rust, 6) for x in (-2.97, 0, 2.97)], rod([(-3, 0, 1.46), (-1, 0, 1.46 - .2 * (n == 2)), (1, 0, 1.46 - .12 * (n == 2)), (3, 0, 1.46)], .022, rust, 5)); sagging = lambda p: p + V((0, perlin.noise(V((p.x * .9 + n * 5, 0, p.z))) * .16, -.22 * (n == 2) * max(0, p.z - .6) * math.cos(p.x * .5)))
        q.add((1, 1, 1), face([(-2.97, -.02, .04), (2.97, -.02, .04), (2.97, -.02, 1.46), (-2.97, -.02, 1.46)], wire(), .9, holes=((3.4, 0, 4.3, .75),) if n == 3 else (), bend=sagging)); n == 1 and q.put(small('cardboard_box_01', 200), 1.6, -.12, 0, 80, .6); q.done()
    for n in (1, 2, 3):
        q = Place(f'picketfence{n}'); rnd.seed(440 + n); pick = [beam((x + rnd.uniform(-.02, .02), -.05, .04), (x + rnd.uniform(-.07, .07), -.05 + rnd.uniform(-.03, .03), rnd.uniform(.82, .98)), .02, .09, plank) for x in np.arange(-2.9, 2.95, .165) if rnd.random() > (.08, .25, .4)[n - 1]]
        q.add(dirty((.95, .92, .85), 0, .8, .55, n), *pick, *[beam((-3, 0, z), (3, 0, z - (.12 if n == 3 else 0)), .04, .08, plank) for z in (.3, .72)], *[beam((x, .05, 0), (x, .05, .98), .09, .09, plank) for x in (-2.95, 0, 2.95)]); q.done()
        q = Place(f'woodfence{n}'); q.add(dirty((.6, .54, .46), 0, 1.4, .5, n), *[beam((x + .1, -.05, .03), (x + .1 + rnd.uniform(-.03, .03), -.05, rnd.uniform(1.65, 1.86) if rnd.random() > .08 else rnd.uniform(.7, 1.2)), .025, .19, grey) for x in np.arange(-3, 2.9, .2) if rnd.random() > (.02, .08, .15)[n - 1]], *[beam((-3, .01, z), (3, .01, z), .05, .09, wood) for z in (.4, 1.4)], *[beam((x, .06, 0), (x, .06, 1.85), .1, .1, wood) for x in (-2.95, 0, 2.95)]); q.done()
    q = Place('shoppingcart1'); C = [(-.42, -.24), (.42, -.19), (.42, .19), (-.42, .24)]; ring = lambda z, k: rod([(x * k, y * k, z) for x, y in C + C[:1]], .012, plate_, 4); bars = [rod([(C[i][0] + (C[(i + 1) % 4][0] - C[i][0]) * t, C[i][1] + (C[(i + 1) % 4][1] - C[i][1]) * t, .92), ((C[i][0] + (C[(i + 1) % 4][0] - C[i][0]) * t) * .85, (C[i][1] + (C[(i + 1) % 4][1] - C[i][1]) * t) * .85, .45)], .006, plate_, 3) for i in range(4) for t in np.arange(0, 1, .125 if i % 2 == 0 else .25)]
    q.add((.62, .6, .56), ring(.92, 1), ring(.68, .93), ring(.45, .85), *bars, *[rod([(x, -.17, .45), (x, .17, .45)], .006, plate_, 3) for x in np.arange(-.33, .34, .11)], *[rod([(-.36, s * .2, .45), (-.4, s * .2, .12), (.38, s * .15, .12)], .014, plate_, 4) for s in (-1, 1)]); q.add((.6, .1, .08), rod([(-.5, -.24, 1.0), (-.5, .24, 1.0)], .02, plate_, 5)); q.add((.08, .08, .08), *[moved(rod([(0, -.02, 0), (0, .02, 0)], .055, plate_, 8), Matrix.Translation((x, y, .055))) for x, y in ((-.38, -.2), (-.38, .2), (.36, -.15), (.36, .15))]); q.put(small('trashbag', 350), 0, 0, .46, 0, .75); q.done()
    q = Place('dish1'); q.dish(0, 0, .75, -40, .66); q.done()
    tyre, bag, brick, bucket, can, jug, carton, chair = small('old_tyre', 260), small('trashbag', 350), small('cement_bag', 260), small('wooden_bucket_01', 260), small('metal_trash_can', 400, 'metal_trash_can_rust'), small('metal_jerrycan', 300), small('cardboard_box_01', 200), small('plastic_monobloc_chair_01', 500); rim = small('rusted_wheel_rim_01', 350)
    q = Place('yardjunk1'); q.put(tyre, -.7, -.3, .13, 0, 1, (1, 1, 1), (90, 0)); q.put(tyre, -.65, -.25, .33, 40, 1, (1, 1, 1), (90, 0)); q.put(rim, .1, -.5, .1, 0, 1, (1, 1, 1), (80, 0)); q.put(jug, .7, -.4, 0, 30); washer(q, .5, .45, 0, 24); q.put(bucket, -.3, .5); q.add((.6, .55, .48), *[beam((-1.0 + i * .1, .1 + i * .13, .05 + .04 * i), (.4 + i * .1, .9 - i * .2, .05 + .04 * i), .16, .03, wood) for i in range(4)]); q.done()
    q = Place('yardjunk2'); q.put(small('old_bed_frame', 800), -.1, .3, 0, 84, 1, (.7, .6, .55)); q.put(bag, -.9, -.5, 0, 0, 1.1); q.put(bag, .8, -.6, 0, 60, 1); q.put(can, .2, -.6, .25, 40, 1, (1, 1, 1), (90, 0)); q.put(carton, -.3, -.6, 0, 30); q.done()
    q = Place('yardjunk3'); q.put(small('Television_01', 500), -.6, .2, 0, 30, 1.2); q.put(chair, .5, .4, .3, 50, 1, (.6, .58, .5), (0, 86)); q.put(small('garden_gnome', 400), -.1, -.5, 0, 200, 1.3); q.put(jug, .9, -.4, .1, 0, 1, (1, 1, 1), (0, 88)); q.put(small('propane_tank', 400), -.95, -.45); q.put(tyre, .3, -.2, .13, 0, 1, (1, 1, 1), (90, 0)); q.done()
    # Signs. The game paints what is on them.
    q = Place('roadsign1'); q.add((.5, .5, .48), *[rod([(x, .04, 0), (x, .04, 2.75)], .04, plate_, 7) for x in (-.7, .7)]); q.add((.45, .45, .43), *block(-1.25, 1.25, -.03, 0, 1.6, 2.8, plate_, under=True)); q.done()
    q = Place('townsign1'); q.add((.52, .45, .36), *[beam((x, .05, 0), (x, .05, 2.5), .18, .18, wood) for x in (-1.8, 1.8)], *block(-1.95, 1.95, -.05, .03, .75, 2.2, grey, under=True)); r = q.slope((-2.1, -.4, 2.35), (2.1, -.4, 2.35), (2.1, .06, 2.7), (-2.1, .06, 2.7), surface('grey_roof_01'), (.6, .58, .55), thick=.05); q.slope((2.1, .52, 2.35), (-2.1, .52, 2.35), (-2.1, .06, 2.7), (2.1, .06, 2.7), surface('grey_roof_01'), (.6, .58, .55), thick=.05); q.add((.55, .5, .45), *[lumped(x, y, .16) for x, y in ((-1.7, -.12), (-1.3, .1), (1.5, -.1), (1.85, .12), (0, .1))]); q.done()
    q = Place('billboard1'); q.add((.5, .44, .36), *[beam((x, .1, 0), (x, .1, 5.3), .2, .2, wood) for x in (-3.4, -1.1, 1.1, 3.4)], *[beam((x, .28, 0), (x, .14, 3.4), .12, .12, wood) for x in (-3.4, 3.4)], *block(-3.95, 3.95, -.05, .02, 2.0, 5.2, grey, under=True), beam((-4, -.25, 1.9), (4, -.25, 1.9), .5, .05, wood)); q.done()
    for n, high, w, h in (('club', 6.2, 3.4, 2.2), ('burgers', 6.6, 3.6, 2.4), ('gas', 7.0, 3.2, 3.4)):
        q = Place(f'polesign{n}1'); q.add((.5, .46, .42), rod([(0, 0, 0), (0, 0, high)], .16, rust, 10), *block(-.32, .32, -.32, .32, 0, .3, surface('concrete_layers_02'))); q.add((.42, .4, .38), *block(-w / 2, w / 2, -.17, .17, high - h, high, plate_, under=True)); q.done()
    # Railway. The road runs over the track, so planks lie between the rails.
    q = Place('rails1'); rnd.seed(460); q.add((.42, .34, .28), *[beam((x + rnd.uniform(-.03, .03), -1.25, .02), (x, 1.25, .02), .24, .1, wood) for x in np.arange(-2.75, 3, .5)]); q.add((.55, .4, .33), *[m for y in (-.75, .75) for m in block(-3, 3, y - .035, y + .035, .1, .17, rust, under=True) + block(-3, 3, y - .07, y + .07, .02, .06, rust)]); q.done()
    q = Place('crossbuck1'); q.add((.6, .56, .5), beam((0, 0, 0), (0, 0, 3.3), .14, .14, wood)); q.add((.92, .9, .84), beam((-.75, -.1, 2.55), (.75, -.1, 3.35), .03, .22, plank), beam((-.75, -.13, 3.35), (.75, -.13, 2.55), .03, .22, plank)); q.add((.1, .1, .1), beam((-.45, -.1, 2.0), (.45, -.1, 2.0), .05, .05, plate_), *[rod([(x, -.16, 2.0), (x, -.06, 2.0)], .2, plate_, 14) for x in (-.42, .42)]); q.add((.4, .05, .04), *[rod([(x, -.19, 2.0), (x, -.165, 2.0)], .12, plate_, 12) for x in (-.42, .42)]); q.done()
    hopper(); camper(); poles_down()
    q = Place('coalspill1'); c = mound(9.4, 3.4, 1.15, surface('rocks_ground_02'), 1.2, 6); c.transform(Matrix.Translation((-.2, -.6, 0))); q.add((.085, .085, .095), c); rnd.seed(495); q.add((.075, .075, .085), *[moved(lump(r * 2.2, r * 2, r * 1.6, surface('rocks_ground_02'), 1.2), Matrix.Translation((rnd.uniform(-4.8, 4.8), rnd.uniform(-2.3, .6), r * .4))) for r in (rnd.uniform(.08, .24) for _ in range(34))]); q.done()


def lumped(x, y, r): return moved(lump(r * 2.4, r * 2, r * 1.6, surface('concrete_wall_003')), Matrix.Translation((x, y, r * .4)))


def coal(w, d, h, seed): return mound(w, d, h, surface('rocks_ground_02'), 1.2, seed)


def hopper():
    """A coal car. 12 by 3.1 m."""
    for n in (1, 2):
        q = Place(f'hopper{n}'); rnd.seed(470 + n); skin, iron = surface('rust_coarse_01' if n == 1 else 'rusty_painted_metal'), surface('rusty_metal_02', 256); coat = dirty(((.5, .4, .36), (.5, .5, .5))[n - 1], .8, 2.4, .6, n); L, W, lo, hi = 5.5, 1.5, 1.25, 3.4
        q.add(coat, *[face(p, skin, 2.4, cell=1.2) for p in ([(-L, -W, lo), (L, -W, lo), (L, -W, hi), (-L, -W, hi)], [(L, W, lo), (-L, W, lo), (-L, W, hi), (L, W, hi)], [(-L, W, 2.2), (-L, -W, 2.2), (-L, -W, hi), (-L, W, hi)], [(L, -W, 2.2), (L, W, 2.2), (L, W, hi), (L, -W, hi)], [(-L + 1.3, W, lo), (-L + 1.3, -W, lo), (-L, -W, 2.2), (-L, W, 2.2)], [(L - 1.3, -W, lo), (L - 1.3, W, lo), (L, W, 2.2), (L, -W, 2.2)])])
        q.add(coat, *[beam((x, s * (W + .04), lo), (x, s * (W + .04), hi), .1, .1, skin) for x in np.linspace(-L, L, 10) for s in (-1, 1)], *[beam((-L - .05, s * W, hi), (L + .05, s * W, hi), .14, .12, skin) for s in (-1, 1)], *[beam((s * L, -W, hi), (s * L, W, hi), .14, .12, skin) for s in (-1, 1)], *[beam((-L - .3, s * .5, 1.05), (L + .3, s * .5, 1.05), .16, .3, iron) for s in (-1, 1)], *[beam((x, 0, 1.2), (x, 0, .55), 1.5, .6, skin) for x in (-2, 0, 2)])
        c = coal(2 * L - .1, 2 * W - .1, .75, n + 3); c.transform(Matrix.Translation((0, 0, hi - .45))); q.add((.09, .09, .1), c)
        q.add((.3, .24, .2), *[moved(lathe([(-.06, .1), (-.06, .4), (.03, .4), (.03, .45), (.07, .45), (.07, .1)], iron, 16), Matrix.Translation((x, s * .75, .45)) @ Matrix.Rotation(math.radians(90 * s), 4, 'Z')) for x in (-4.6, -3.2, 3.2, 4.6) for s in (-1, 1)], *[beam((x - 1.1, s * .95, .55), (x + 1.1, s * .95, .55), .12, .32, iron) for x in (-3.9, 3.9) for s in (-1, 1)], *[beam((s * (L + .2), 0, 1.0), (s * 6, 0, 1.0), .2, .24, iron) for s in (-1, 1)])
        q.add((.55, .42, .34), *[rod([(s * 4.95 - .22, -W - .1, z), (s * 4.95 + .22, -W - .1, z)], .014, iron, 4) for s in (-1, 1) for z in np.arange(1.4, 3.4, .32)]); q.done()


def camper():
    """A caravan that was somebody's home. 5.5 by 2.3 m."""
    q = Place('camper1'); rnd.seed(480); skin, iron = surface('metal_plate', 256), surface('rusty_metal_02', 256); prof = [(-2.15, .55), (2.05, .55), (2.3, .95), (2.3, 1.9), (2.0, 2.4), (1.6, 2.55), (-1.6, 2.55), (-2.15, 2.35), (-2.35, 1.9), (-2.35, .9)]; k = len(prof)
    v = [V((x, y, z)) for y in (-1.05, 1.05) for x, z in prof]; ring = [((i, (i + 1) % k, k + (i + 1) % k, k + i)[::-1]) for i in range(k)]; q.add(dirty((.86, .82, .7), .5, 1.6, .6), mesh(v, ring + [tuple(range(k)), tuple(range(k, 2 * k))[::-1]], skin, 1.6)); q.add((.6, .3, .16), *[beam((-2.3, s * 1.06, 1.12), (2.28, s * 1.06, 1.12), .012, .2, skin) for s in (-1, 1)])
    M = Matrix.Identity(4)
    for x, kind, cover in ((-1.35, 'lit', None), (1.35, 'glazed', None)): q.add((1, 1, 1), face([(x - .45, -1.07, 1.35), (x + .45, -1.07, 1.35), (x + .45, -1.07, 1.95), (x - .45, -1.07, 1.95)], pane(kind), 4)); q.add((.3, .29, .27), *[beam((x - .5, -1.08, z), (x + .5, -1.08, z), .05, .05, skin) for z in (1.33, 1.97)], *[beam((p, -1.08, 1.33), (p, -1.08, 1.97), .05, .05, skin) for p in (x - .47, x + .47)])
    q.door(M, .1, .62, .7, 1.7, 1.06, (.7, .66, .56)); q.stack(-.6, .4, 2.5, 2.95, .06); q.add((.7, .68, .6), *block(.5, 1.2, -.3, .4, 2.55, 2.72, skin)); q.add((.4, .3, .25), rod([(2.2, -.5, .6), (2.75, 0, .5), (2.2, .5, .6)], .04, iron, 5), rod([(2.7, 0, 0), (2.7, 0, .6)], .035, iron, 5)); tyre = small('old_tyre', 260); [q.put(tyre, -.3, s * .92, 0, 0, 1.0) for s in (-1, 1)]
    q.tarp(lambda x, y, z=0.0, turn=0.0: Matrix.Translation((x - 1.1, y, 2.56 + z)) @ Matrix.Rotation(math.radians(turn), 4, 'Z'), 0, 0, 1.9, 1.7); q.done()


def poles_down():
    """Two poles, brought down across the road with all their wires. 10 by 2.6 m."""
    q = Place('polesdown1'); rnd.seed(490); wood, iron, plate_ = surface('weathered_planks'), surface('rusty_metal_02', 256), surface('metal_plate', 256); q.add((.52, .44, .36), rod([(-5, -.7, .5), (0, -.35, .75), (4.9, .1, .9)], .15, wood, 9), rod([(5, .9, .25), (.5, .35, .5), (-4.6, .75, .3)], .15, wood, 9), beam((-4.2, -1.3, .1), (-3.7, .3, 1.5), .11, .13, wood), beam((3.6, -.9, .15), (4.1, .9, 1.7), .11, .13, wood), beam((-1.2, -1.2, .1), (.6, 1.1, .95), .1, .13, wood))
    q.add((.5, .5, .48), moved(rod([(0, 0, 0), (0, 0, .95)], .26, plate_, 12), Matrix.Translation((1.7, -.85, .28)) @ Matrix.Rotation(math.radians(82), 4, 'Y'))); loop = lambda s: rod([(x, .9 * math.sin(x * 1.1 + s) - .1 * s, max(.03, .35 + .4 * math.sin(x * 1.9 + s * 2))) for x in np.arange(-4.9, 5, .35)], .018, plate_, 4); q.add((.05, .05, .05), *[loop(s) for s in (0, 1.3, 2.7, 4.1)])
    q.put(small('dry_branches_medium_01', 700, 'dry_branches_medium_01_a'), -2.2, -.6, .1, 40, 2.2); q.put(small('dry_branches_medium_01', 700, 'dry_branches_medium_01_a'), 2.6, .5, .1, 200, 2.4); q.add((.5, .46, .4), *[lumped(rnd.uniform(-4.5, 4.5), rnd.uniform(-1, 1), rnd.uniform(.12, .3)) for _ in range(12)]); q.done()


SHOPS = dict(bar=bar, stripclub=stripclub, gunstore=gunstore, liquor=liquor, weedshop=weedshop, burgers=burgers, church=church, storefront=storefront)
COUNT = dict(burnthouse=2, carport=2, bar=2, stripclub=1, gunstore=1, liquor=1, weedshop=1, burgers=1, church=1)

if __name__ == '__main__':
    bpy.ops.wm.read_factory_settings(use_empty=True)
    only = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else None
    for name, make in {**HOMES, **SHOPS}.items():
        if not only or name in only:
            for n in range(1, COUNT.get(name, 4) + 1): make(n)
    if not only or 'roadside' in only: roadside()
    if not only or 'station' in only: import station; station.build()
    for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
    scans.export('town')
