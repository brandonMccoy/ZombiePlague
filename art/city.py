"""Builds the shops, lobbies, theaters and street things of the great city's center in level 6. See src/assets/city.ts, and src/data/city.ts for their sizes.

    blender --background --python art/city.py [-- name ...]

Needs art/library (art/fetch.py). Writes src/assets/models/midtown.glb and midtown/NN.webp. With names it writes a file with only those, so run it once without afterwards.
Lettering, LED screens and everything that shines is added by the game. The vans come from art/cityvans.py.
x runs along the front, which faces -y, and z is up. Each building stands in the middle of its footprint.
"""
import math, os, sys
import bpy, numpy as np
from mathutils import Matrix, Vector as V, noise as perlin

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
import scans
from scans import at, cells, model, piece, scale_to
from blockers import box, lump, made, mesh, mound, rnd, rod, surface
import town
from town import Place, beam, block, dirty, face, moved, pane, small, wire

R = math.radians
GOLD, BRONZE, IRON, CHROME, DARK = (.72, .5, .2), (.36, .24, .13), (.3, .3, .32), (.72, .73, .75), (.07, .07, .075)
plate = lambda: surface('metal_plate', 256)
rust = lambda: surface('rusty_metal_02', 256)


def soot(tint, seed=0.0, foot=.6): return dirty(tint, 0, 2.4, foot, seed)


class City(Place):
    def shell(self, x0, x1, y0, y1, z1, mat, tint, holes, trim=BRONZE, reveal=.24, metres=2.4, z0=0.0, cell=2.4, bar=.07):
        """Four walls with openings set back behind them. `holes` has a list for each side (0 front, 1 right, 2 back, 3 left) of (x from its middle, sill, width, height, pane, panes across, panes up)."""
        cx, cy, hx, hy = (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2; metal = plate(); walls, sides = [], []
        for side in range(4):
            half, out = (hx, hy) if side % 2 == 0 else (hy, hx); M = Matrix.Translation((cx, cy, 0)) @ Matrix.Rotation(R(90 * side), 4, 'Z'); cut, frame, glass, dark = [], [], [], []
            for wx, wz, ww, wh, kind, nx, nz in (holes or {}).get(side, ()):
                a, b, c, d = wx - ww / 2, wx + ww / 2, wz, wz + wh; y = -out + reveal; cut.append((a + half, c - z0, b + half, d - z0))
                sides += [moved(face(q, mat, metres), M) for q in ([(a, -out, c), (b, -out, c), (b, y, c), (a, y, c)], [(b, -out, d), (a, -out, d), (a, y, d), (b, y, d)], [(a, y, c), (a, y, d), (a, -out, d), (a, -out, c)][::-1], [(b, -out, c), (b, -out, d), (b, y, d), (b, y, c)][::-1])]
                if kind == 'gap': continue
                (dark if kind == 'dark' else glass).append(face([(a, y, c), (b, y, c), (b, y, d), (a, y, d)], metal if kind == 'dark' else pane(kind), 4))
                frame += [beam((a, y - .03, z), (b, y - .03, z), bar, bar, metal) for z in (c + bar / 2, d - bar / 2)] + [beam((x, y - .03, c), (x, y - .03, d), bar, bar, metal) for x in (a + bar / 2, b - bar / 2)]
                frame += [beam((a + ww * i / nx, y - .03, c), (a + ww * i / nx, y - .03, d), bar * .8, bar * .8, metal) for i in range(1, nx)] + [beam((a, y - .03, c + wh * i / nz), (b, y - .03, c + wh * i / nz), bar * .8, bar * .8, metal) for i in range(1, nz)]
            walls.append(moved(face([(-half, -out, z0), (half, -out, z0), (half, -out, z1), (-half, -out, z1)], mat, metres, cut, cell=cell), M))
            if glass: self.add((1, 1, 1), *[moved(g, M) for g in glass])
            if dark: self.add((.03, .03, .035), *[moved(g, M) for g in dark])
            if frame: self.add(trim, *[moved(f, M) for f in frame])
        self.add(tint, *walls); self.add(tuple(c * .8 for c in (tint if not callable(tint) else (.5, .5, .5))), *sides)

    def bars(self, tint, mat, *boxes):
        """Plain boxes, (x0, x1, y0, y1, z0, z1) each."""
        self.add(tint, *[m for b in boxes for m in block(*b, mat, under=True)])

    def cornice(self, x0, x1, y, z, mat, tint, deep=.35, tall=.5):
        self.bars(tint, mat, (x0 - deep * .5, x1 + deep * .5, y - deep * .5, y + .1, z, z + tall * .4), (x0 - deep, x1 + deep, y - deep, y + .1, z + tall * .4, z + tall))

    def handles(self, x, y, h=1.1): self.add(CHROME, *[rod([(x + s * .09, y, .75), (x + s * .09, y, .75 + h)], .022, plate(), 6) for s in (-1, 1)])

    def litter(self, x0, x1, y, n):
        """Bags and boxes against the wall, no deeper than half a metre."""
        for _ in range(n): x = rnd.uniform(x0, x1); self.put(small('trashbag', 260), x, y + rnd.uniform(-.1, .05), 0, rnd.uniform(0, 360), rnd.uniform(.8, 1.1)) if rnd.random() < .6 else self.put(small('cardboard_box_01', 160), x, y, 0, rnd.uniform(-30, 30))

    def glassfall(self, x, y, w):
        """What was a window, on the pavement."""
        glass = surface('metal_plate', 256); self.add((.42, .52, .5), *[moved(face([(0, 0, .012), (s, .02, .012), (s * .4, s * .7, .012)], glass), Matrix.Translation((x + rnd.uniform(-w / 2, w / 2), y - rnd.random() ** 2 * 1.1, 0)) @ Matrix.Rotation(rnd.uniform(0, 6.28), 4, 'Z')) for s in [rnd.uniform(.06, .22) for _ in range(26)]])


def rows(w, n, z, h, count, wide, seed, lift=2.7, kinds=('glazed', 'glazed', 'glazed', 'lit', 'dark', 'open')):
    """Windows in rows and columns over a wall `w` metres wide."""
    r = np.random.default_rng(seed); return [((i - (n - 1) / 2) * w / n, z + k * lift, wide, h, kinds[r.integers(len(kinds))], 2, 1) for k in range(count) for i in range(n)]


def flagship(n):
    """A luxury house: stone, bronze and tall glass. The screen of 13 by 7 m above the door is the game's."""
    q = City(f'flagship{n}'); rnd.seed(600 + n); x0, x1, y0, y1, z = -8, 8, -6, 6, 14
    mat, tint, trim = ((surface('marble_01'), (.92, .88, .8), GOLD), (surface('granite_tile'), (.62, .62, .66), GOLD), (surface('concrete_tile_facade'), (.8, .8, .86), CHROME), (surface('granite_tile_03'), (.78, .7, .62), BRONZE))[n - 1]
    broken = {1: (-4.75,), 2: (), 3: (4.75,), 4: (-4.75,)}[n]
    q.shell(x0, x1, y0, y1, z, mat, tint, {0: [(s * 4.75, .45, 5.1, 2.8, 'open' if s * 4.75 in broken else 'lit', 3, 1) for s in (-1, 1)] + [(0, 0, 2.6, 3.1, 'glazed', 2, 1)], 1: rows(12, 3, 5.0, 1.9, 3, 1.5, n), 3: rows(12, 3, 5.0, 1.9, 3, 1.5, n + 5), 2: [(-4, 0, 1.2, 2.2, 'dark', 1, 1)]}, trim, .34)
    metal = plate(); q.handles(0, y0 + .24)
    # Bronze round the windows and the door, and a canopy that runs the whole width.
    for cx, w, lo, hi in ((-4.75, 5.1, .45, 3.25), (4.75, 5.1, .45, 3.25), (0, 2.6, 0, 3.1)): q.bars(trim, metal, *[(cx + s * (w / 2 + .07) - .07, cx + s * (w / 2 + .07) + .07, y0 - .09, y0 + .05, lo, hi + .14) for s in (-1, 1)], (cx - w / 2 - .14, cx + w / 2 + .14, y0 - .09, y0 + .05, hi, hi + .14))
    q.bars(soot(tint, n), mat, (x0, -7.45, y0 - .22, y0 + .1, 0, z - .8), (7.45, x1, y0 - .22, y0 + .1, 0, z - .8)); q.bars(trim, metal, (x0, x1, y0 - .85, y0 + .1, 3.42, 3.5), (x0, x1, y0 - .89, y0 - .83, 3.36, 3.62)); q.bars(DARK, metal, (x0, x1, y0 - .83, y0 + .1, 3.5, 3.6))
    q.bars(tint, mat, (-1.75, -1.4, y0 - .3, y0 + .1, 0, 3.4), (1.4, 1.75, y0 - .3, y0 + .1, 0, 3.4)); q.cornice(x0, x1, y0, z - .7, mat, tint)
    q.bars(IRON, metal, (-6.7, 6.7, y0 - .3, y0, 4.86, 4.98), (-6.7, 6.7, y0 - .3, y0, 12.32, 12.44), (-6.7, -6.58, y0 - .3, y0, 4.98, 12.32), (6.58, 6.7, y0 - .3, y0, 4.98, 12.32))
    # The step, and what is left of the display.
    q.bars((.3, .3, .31), surface('granite_tile_03'), (-1.7, 1.7, y0 - .5, y0, 0, .1))
    if n in (1, 4): q.put(small('marble_bust_01', 900), 3.4, y0 + .16, .47, 20, .8, (.8, .78, .74))
    for x in broken: q.glassfall(x, y0 - .12, 4.6)
    for s in (-1, 1): q.put(small('planter_box_01', 700), s * 2.25, y0 - .42, 0, 0, (.62, .6, .8), (.4, .38, .36))
    q.flat(x0, x1, y0, y1, z, .4); q.done()


def boutique(n):
    q = City(f'boutique{n}'); rnd.seed(620 + n); x0, x1, y0, y1, z = -5, 5, -6, 6, 12
    mat, tint, trim, cloth = ((surface('white_sandstone_bricks_03'), (.9, .88, .82), (.05, .05, .055), (.05, .05, .055)), (surface('painted_brick'), (.32, .33, .36), GOLD, (.34, .02, .03)), (surface('rectangular_facade_tiles'), (.95, 1, .96), BRONZE, (.03, .16, .1)), (surface('marble_01'), (.82, .74, .7), (.05, .05, .055), (.42, .3, .2)))[n - 1]
    q.shell(x0, x1, y0, y1, z, mat, soot(tint, n), {0: [(-1.55, .5, 5.2, 2.65, ('lit', 'open', 'lit', 'glazed')[n - 1], 4, 1), (2.9, 0, 1.7, 3.0, 'glazed', 1, 1)] + rows(10, 3, 5.15, 1.9, 2, 1.5, n * 3), 1: rows(12, 3, 5.15, 1.9, 2, 1.2, n), 3: rows(12, 3, 5.15, 1.9, 2, 1.2, n + 9)}, trim)
    metal = plate(); q.bars(trim, metal, (-4.8, 4.8, y0 - .16, y0 + .1, 3.3, 4.35), (-4.85, 4.85, y0 - .24, y0 + .1, 4.35, 4.45), (-4.7, -4.3, y0 - .12, y0 + .1, 0, 3.3), (1.25, 1.75, y0 - .12, y0 + .1, 0, 3.3), (4.0, 4.7, y0 - .12, y0 + .1, 0, 3.3)); q.add(CHROME, rod([(2.25, y0 + .14, .8), (2.25, y0 + .14, 1.9)], .024, metal, 6))
    town.awning(q, -4.5, 4.4, y0 - 1.15, y0 - .1, 2.9, 3.35, surface('dirty_carpet'), cloth, sag=.05); q.add(cloth, face([(-4.5, y0 - 1.16, 2.66), (4.4, y0 - 1.16, 2.66), (4.4, y0 - 1.15, 2.92), (-4.5, y0 - 1.15, 2.92)], surface('dirty_carpet')))
    for k in range(2):
        q.bars(tint, mat, (x0, x1, y0 - .12, y0 + .1, 4.9 + k * 2.7, 5.0 + k * 2.7)); q.add(DARK, *[beam((cx - .8, y0 - .3, 5.9 + k * 2.7), (cx + .8, y0 - .3, 5.9 + k * 2.7), .04, .04, metal) for cx in (-3.33, 0, 3.33)], *[beam((cx + d, y0 - .3, 5.05 + k * 2.7), (cx + d, y0 - .3, 5.9 + k * 2.7), .022, .022, metal) for cx in (-3.33, 0, 3.33) for d in np.linspace(-.78, .78, 9)])
    q.cornice(x0, x1, y0, z - 1.1, mat, tint, .4, .6)
    if n == 2: q.glassfall(-1.5, y0 - .1, 5)
    q.litter(-4.4, .8, y0 - .35, (0, 3, 2, 1)[n - 1]); q.flat(x0, x1, y0, y1, z, .35); q.done()


def lobby(n):
    """The foot of an office tower: a curtain wall behind piers of stone."""
    q = City(f'lobby{n}'); rnd.seed(640 + n); x0, x1, y0, y1, z = -9, 9, -6, 6, 14; metal = plate()
    mat, tint = ((surface('granite_tile_03'), (.8, .76, .72)), (surface('concrete_tile_facade'), (.95, .95, 1)), (surface('marble_01'), (.72, .7, .68)))[n - 1]; kinds = ('glazed', 'glazed', 'lit', 'glazed', 'dark', 'glazed', 'lit', 'open')
    q.shell(x0, x1, y0, y1, z, mat, tint, {0: [(s * 5.9, .35, 5.0, 2.9, 'glazed' if (s + n) % 3 else 'open', 3, 1) for s in (-1, 1)] + [(0, 0, 5.2, 3.25, 'lit', 4, 1)] + [(cx, 5.0 + k * 2.7, 4.1, 2.2, kinds[(k * 4 + i * 3 + n) % 8], 3, 1) for k in range(3) for i, cx in enumerate((-6.7, -2.25, 2.25, 6.7))], 1: rows(12, 2, 5.0, 2.2, 3, 4.4, n), 3: rows(12, 2, 5.0, 2.2, 3, 4.4, n + 3)}, IRON, .3)
    q.bars(soot(tint, n), mat, *[(cx - .35, cx + .35, y0 - .4, y0 + .1, 0, z - .5) for cx in (-8.65, -3.0, 3.0, 8.65)]); q.bars(IRON, metal, (-3.6, 3.6, y0 - 1.7, y0 + .1, 3.4, 3.55), (-3.66, 3.66, y0 - 1.76, y0 - 1.66, 3.34, 3.64)); q.bars(tint, mat, (x0, x1, y0 - .16, y0 + .1, 4.62, 4.85)); q.cornice(x0, x1, y0, z - .5, mat, tint, .5, .5)
    # A revolving door that somebody jammed with a trolley.
    q.add((.6, .62, .64), *[rod([(math.cos(a) * 1.15, y0 - .1 + math.sin(a) * .5, 0), (math.cos(a) * 1.15, y0 - .1 + math.sin(a) * .5, 2.5)], .035, metal, 6) for a in np.linspace(math.pi, math.tau, 7)]); q.bars(CHROME, metal, (-1.25, 1.25, y0 - .7, y0 + .1, 2.5, 2.66)); q.handles(-1.95, y0 + .2); q.handles(1.95, y0 + .2)
    q.put(small('hand_truck', 500), .5, y0 - .35, 0, 130); q.put(small('cardboard_box_01', 160), -.2, y0 - .4, 0, 20); q.litter(-8, 8, y0 - .6, 3); q.flat(x0, x1, y0, y1, z, .4); q.done()


def grandhotel(n):
    q = City(f'grandhotel{n}'); rnd.seed(660 + n); x0, x1, y0, y1, z = -7, 7, -6, 6, 14; metal = plate(); mat, tint = ((surface('white_sandstone_bricks_03'), (.92, .86, .74)), (surface('red_brick_03'), (.8, .74, .72)))[n - 1]; stone = surface('marble_01'); pale = (.82, .77, .68)
    q.shell(x0, x1, y0, y1, z, mat, soot(tint, n), {0: [(s * 4.7, .6, 2.6, 2.5, 'lit', 2, 1) for s in (-1, 1)] + [(0, 0, 3.4, 3.1, 'lit', 4, 1)] + rows(13.4, 5, 5.15, 1.95, 3, 1.25, 7 + n, kinds=('lit', 'glazed', 'glazed', 'dark', 'lit', 'open')), 1: rows(12, 4, 5.15, 1.95, 3, 1.1, n), 3: rows(12, 4, 5.15, 1.95, 3, 1.1, n + 4)}, GOLD, .28)
    q.bars(soot(pale, n), stone, (x0 - .02, -6.2, y0 - .12, y0 + .1, 0, 4.2), (6.2, x1 + .02, y0 - .12, y0 + .1, 0, 4.2), (-3.2, -1.9, y0 - .12, y0 + .1, 0, 4.2), (1.9, 3.2, y0 - .12, y0 + .1, 0, 4.2), (x0, x1, y0 - .2, y0 + .1, 4.2, 4.5)); q.cornice(x0, x1, y0, z - .7, stone, pale, .5, .7)
    for k in range(3):
        for i in range(5): cx = (i - 2) * 2.68; q.bars(pale, stone, (cx - .8, cx + .8, y0 - .14, y0 + .05, 5.0 + k * 2.7, 5.12 + k * 2.7), (cx - .75, cx + .75, y0 - .1, y0 + .05, 7.12 + k * 2.7, 7.32 + k * 2.7))
    # A canopy on chains, trimmed in brass, with a carpet under it that was red before all this as well.
    q.bars((.12, .015, .02), metal, (-2.4, 2.4, y0 - 2.4, y0, 3.3, 3.85)); q.bars(GOLD, metal, (-2.46, 2.46, y0 - 2.46, y0 - 2.38, 3.24, 3.34), (-2.46, 2.46, y0 - 2.46, y0 - 2.38, 3.82, 3.92), *[(s * 2.42 - .04, s * 2.42 + .04, y0 - 2.4, y0, h, h + .1) for s in (-1, 1) for h in (3.24, 3.82)]); q.add(GOLD, *[rod([(s * 2.2, y0 - 2.2, 3.9), (s * 2.2, y0, 5.6)], .025, metal, 5) for s in (-1, 1)])
    q.add((.42, .03, .04), face([(-1.2, y0 - 2.3, .02), (1.2, y0 - 2.3, .02), (1.2, y0 + .2, .02), (-1.2, y0 + .2, .02)], surface('dirty_carpet'), cell=.5, bend=lambda p: p + V((.05 * math.sin(p.y * 3), 0, .03 * max(0, math.sin(p.y * 5 + p.x))))))
    q.add(GOLD, *[rod([(s * 1.55, y0 - 1.2, 0), (s * 1.55, y0 - 1.2, 1.0)], .03, metal, 8) for s in (-1, 1)]); q.put(small('vintage_suitcase', 500), -2.5, y0 - .5, 0, 30); q.put(small('vintage_suitcase', 500), -2.9, y0 - .45, .0, 80, .85); q.handles(-.85, y0 + .2); q.handles(.85, y0 + .2); q.flat(x0, x1, y0, y1, z, .4); q.done()


def corner(n):
    """Small shops under one screen upon another."""
    q = City(f'corner{n}'); rnd.seed(680 + n); x0, x1, y0, y1, z = -4.5, 4.5, -6, 6, 12; metal = plate(); mat, tint = ((surface('worn_brick_wall'), (.86, .8, .76)), (surface('rectangular_facade_tiles'), (1, .95, .9)), (surface('painted_brick'), (.7, .7, .74)), (surface('brown_brick_02'), (.86, .82, .8)))[n - 1]; paint = ((.5, .06, .04), (.62, .5, .06), (.06, .3, .16), (.07, .14, .36))[n - 1]
    q.shell(x0, x1, y0, y1, z, mat, soot(tint, n), {0: [(-1.2, .7, 5.4, 2.4, ('lit', 'open', 'lit', 'glazed')[n - 1], 3, 1), (3.1, 0, 1.5, 2.9, 'glazed', 1, 1)], 1: rows(12, 3, 5.15, 1.7, 2, 1.1, n), 3: rows(12, 3, 5.15, 1.7, 2, 1.1, n + 9)}, CHROME, .2)
    q.bars(soot(paint, n), metal, (x0, x1, y0 - .1, y0 + .1, 3.12, 3.3), (x0, x1, y0 - .1, y0 + .1, 0, .12), (-3.95, 1.55, y0 - .1, y0 + .05, .12, .68), (x0, -3.95, y0 - .1, y0 + .1, 0, 3.2), (1.55, 2.3, y0 - .1, y0 + .1, 0, 3.2), (3.9, x1, y0 - .1, y0 + .1, 0, 3.2)); q.add(CHROME, rod([(2.55, y0 + .1, .8), (2.55, y0 + .1, 1.6)], .02, metal, 6))
    if n in (1, 3): town.awning(q, x0 + .1, x1 - .1, y0 - 1.3, y0 - .1, 2.72, 3.2, surface('worn_corrugated_iron') if n == 3 else surface('dirty_carpet'), paint, sag=.07)
    if n == 2: q.glassfall(-1.2, y0 - .1, 5); q.put(small('plastic_crate_01', 350), -3.3, y0 - .4, 0, 14); q.put(small('plastic_crate_02', 350), -2.7, y0 - .35, 0, -8)
    if n == 1: q.put(small('standing_chalkboard_01', 400), -3.6, y0 - .75, 0, 18)
    if n == 4: q.put(small('hand_truck', 500), -3.8, y0 - .3, 0, 0)
    # Rails that carry the screens, and their cables.
    q.bars(IRON, metal, (-4.3, 4.3, y0 - .2, y0, 4.86, 4.98), (-4.3, 4.3, y0 - .2, y0, 8.1, 8.22), (-4.3, 4.3, y0 - .2, y0, 11.3, 11.42)); q.add(DARK, *[rod([(x, y0 - .08, 3.4), (x + .05, y0 - .1, 4.2), (x, y0 - .08, 4.9)], .02, metal, 5) for x in (-4.1, -3.9, 4.15)])
    q.litter(-4, 1.4, y0 - .4, 3); q.flat(x0, x1, y0, y1, z, .35); q.done()


def ledwall(n):
    """A steel frame full of screens, with shuttered shops underneath."""
    q = City(f'ledwall{n}'); rnd.seed(700 + n); x0, x1, y0, y1, z = -6, 6, -6, 6, 14; metal = plate(); q.shell(x0, x1, y0, y1, z, surface('concrete_tile_facade'), (.7, .7, .75), {0: [(0, 0, 1.8, 2.7, 'glazed', 2, 1)]}, IRON)
    for s in (-1, 1):
        name = ('rollershutter_door', 'rollershutter_window_01')[n % 2]
        for k in range(2): p = piece(name, name + ('_graffiti' if (k + n) % 2 else ''), tris=300, size=512); q.put(p, s * (2.35 + k * 2.1), y0 - .02, 0 if n % 2 == 0 else .5, 0, scale_to(p, 2.0, .14, 2.6 if n % 2 == 0 else 2.1), (.7, .7, .72))
    # A gangway under the screens for whoever used to mend them.
    q.bars(IRON, metal, (x0, x1, y0 - .75, y0, 4.2, 4.28), (x0, x1, y0 - .78, y0 - .72, 4.16, 4.34)); q.add(IRON, *[rod([(x0 + .05, y0 - .74, h), (x1 - .05, y0 - .74, h)], .02, metal, 5) for h in (4.75, 5.2)], *[rod([(x, y0 - .74, 4.28), (x, y0 - .74, 5.2)], .02, metal, 5) for x in np.linspace(x0 + .05, x1 - .05, 8)], *[beam((x, y0 - .7, 4.2), (x, y0, 3.5), .06, .06, metal) for x in np.linspace(x0 + .3, x1 - .3, 5)])
    q.bars(DARK, metal, (x0, x1, y0 - .24, y0, 4.9, 5.05), (x0, x1, y0 - .24, y0, z - .55, z - .4), (x0, x0 + .14, y0 - .24, y0, 5.05, z - .5), (x1 - .14, x1, y0 - .24, y0, 5.05, z - .5)); q.add(DARK, *[rod([(x, y0 - .1, 2.8), (x + .1, y0 - .16, 3.6), (x, y0 - .1, 4.2)], .025, metal, 5) for x in (-5.6, -5.4, 5.3, 5.6, 5.45)])
    q.litter(-5.4, 5.4, y0 - .4, 4); q.flat(x0, x1, y0, y1, z, .4); q.done()


def theater(n):
    """The last 3.2 m of the depth is a marquee over the pavement. Its lettering and bulbs are the game's."""
    q = City(f'theater{n}'); rnd.seed(720 + n); x0, x1, f, y0, y1, z = -9, 9, -6.75, -3.55, 6.75, 13; metal = plate()
    mat, tint, trim, coat = ((surface('worn_brick_wall'), (.8, .62, .56), GOLD, (.4, .04, .05)), (surface('white_sandstone_bricks_03'), (.86, .8, .7), BRONZE, (.05, .1, .28)), (surface('rectangular_facade_tiles'), (.8, .84, .95), GOLD, (.05, .05, .06)), (surface('marble_01'), (.76, .66, .6), GOLD, (.05, .22, .16)))[n - 1]; stone = surface('concrete_layers_02'); pale = tuple(c * .9 for c in (.8, .72, .6))
    q.shell(x0, x1, y0, y1, z, mat, soot(tint, n), {0: [(s * d, 0, 1.9, 2.75, 'lit' if (d > 2) == (n % 2 > 0) else 'glazed', 2, 1) for s in (-1, 1) for d in (1.1, 3.3)] + [(cx, 6.2, 1.5, 3.6, ('glazed', 'lit', 'dark')[(i + n) % 3], 2, 3) for i, cx in enumerate((-7, -4.2, 4.2, 7))], 1: [(-2, 0, 1.1, 2.2, 'dark', 1, 1)]}, trim, .3)
    # Doors, poster cases and a floor of old tiles.
    for s in (-1, 1):
        for d in (1.1, 3.3): q.handles(s * d, y0 + .22)
        q.bars(trim, metal, *[(s * c - .82, s * c + .82, y0 - .1, y0, .55, .64) for c in (5.35, 7.4)], *[(s * c - .82, s * c + .82, y0 - .1, y0, 2.75, 2.84) for c in (5.35, 7.4)], *[(s * c + e * .78 - .04, s * c + e * .78 + .04, y0 - .1, y0, .6, 2.8) for c in (5.35, 7.4) for e in (-1, 1)])
    q.add((.6, .5, .46), face([(-7, f + .3, .015), (7, f + .3, .015), (7, y0, .015), (-7, y0, .015)], surface('mossy_cobblestone') if n == 4 else surface('granite_tile_03'), 2.4))
    # The marquee: 14 m wide, in the middle its nose comes to a point.
    lo, hi = 3.25, 4.85; prof = [(-7, y0), (-7, f + 1.0), (-2.2, f), (2.2, f), (7, f + 1.0), (7, y0)]
    q.add(coat, *[face([(*a, lo), (*b, lo), (*b, hi), (*a, hi)], metal) for a, b in zip(prof, prof[1:])]); q.add((.3, .27, .22), face([(*p, lo) for p in prof[::-1]], metal, 2.4)); q.add((.1, .1, .1), face([(*p, hi) for p in prof], surface('bitumen'), 2.4))
    out = lambda p, d: (p[0] + (d if p[0] > 0 else -d) * .8, p[1] - (d if p[1] < y0 else 0))
    q.add(trim, *[beam((*out(a, .05), h), (*out(b, .05), h), .16, .16, metal) for a, b in zip(prof, prof[1:]) for h in (lo, hi)])
    q.add(IRON, *[rod([(s * d, f + 1.1, hi), (s * d, y0, 7.6)], .035, metal, 6) for s in (-1, 1) for d in (2.4, 5.6)])
    # Fluted columns, arches over the windows and a frieze.
    fl = lambda cx: moved(mesh([V((math.cos(a) * r, math.sin(a) * r * .8, h)) for h in (5.4, 10.6) for a, r in [(math.tau * k / 24, .27 if k % 2 else .32) for k in range(24)]], [(k, (k + 1) % 24, 24 + (k + 1) % 24, 24 + k) for k in range(24)], stone, 1.8), Matrix.Translation((cx, y0 - .12, 0)))
    q.add(soot(pale, n), *[fl(cx) for cx in (-8.4, -5.6, -2.8, 2.8, 5.6, 8.4)]); q.bars(pale, stone, *[(cx - .42, cx + .42, y0 - .5, y0, h, h + .3) for cx in (-8.4, -5.6, -2.8, 2.8, 5.6, 8.4) for h in (5.1, 10.6)], (x0, x1, y0 - .4, y0, 10.9, 11.5), (x0, x1, y0 - .55, y0, 11.5, 11.7)); q.cornice(x0, x1, y0, z - .5, stone, pale, .5, .5)
    q.add(pale, *[beam((cx + math.cos(a) * .9, y0 - .08, 9.75 + math.sin(a) * .55), (cx + math.cos(a + .4) * .9, y0 - .08, 9.75 + math.sin(a + .4) * .55), .2, .22, stone) for cx in (-7, -4.2, 4.2, 7) for a in np.arange(0, math.pi - .1, .4)])
    q.litter(-8.4, -6.4, y0 - .4, 2); q.flat(x0, x1, y0, y1, z, .4); q.done()


def net(size=256):
    """Torn mesh from a building site. Its name makes the game draw it like leaves."""
    if 'leaf.net' not in cells:
        y, x = np.mgrid[0:size, 0:size] / size * 26; on = np.minimum(np.minimum(x % 1, 1 - x % 1), np.minimum(y % 1, 1 - y % 1)) < .2; r = np.random.default_rng(4); g = r.random((9, 9)); i, j = np.mgrid[0:size, 0:size] * 8 // size; on |= g[i, j] > .55
        color = np.zeros((size, size, 4), np.float32); color[..., :3] = (.55, .22, .06); color[..., :3] *= (.7 + .5 * g[i, j])[..., None]; color[..., 3] = on; cells['leaf.net'] = dict(size=size, color=color, rough=np.repeat(on[..., None], 4, 2).astype(np.float32))
    return bpy.data.materials.get('leaf.net') or bpy.data.materials.new('leaf.net')


def steelframe(n):
    """A tower that will never be finished: slabs, bare steel, plywood and nets."""
    q = City(f'steelframe{n}'); rnd.seed(740 + n); x0, x1, y0, y1, z = -9, 9, -6, 6, 13; conc, steel, osb = surface('concrete_wall_006'), surface('rusty_metal_02', 256), surface('oriented_strand_board'); red = (.46, .2, .12)
    q.bars((.62, .6, .57), conc, *[(x0, x1, y0, y1, h - .3, h) for h in (4.3, 8.6, 12.9)]); X = (-8.6, -4.3, 0, 4.3, 8.6)
    for x in X:
        for y in (y0 + .35, 0, y1 - .35): q.bars(soot(red, n), steel, (x - .2, x + .2, y - .2, y - .15, 0, z), (x - .2, x + .2, y + .15, y + .2, 0, z), (x - .03, x + .03, y - .15, y + .15, 0, z))
    q.add(red, *[beam((a, y0 + .35, h), (b, y0 + .35, h + (4.0 if (i + n) % 2 else -4.0) * (1 if i % 2 else 0)), .16, .16, steel) for h in (.2, 4.5) for i, (a, b) in enumerate(zip(X, X[1:]))])
    q.bars((.5, .48, .46), surface('rough_block_wall'), (-8.4, 8.4, 1.2, 1.4, 0, 12.6), (-.2, 0, 1.4, 5.6, 0, 12.6)); q.add((.05, .05, .05), face([(x0, y0 + .5, .02), (x1, y0 + .5, .02), (x1, 1.2, .02), (x0, 1.2, .02)], surface('brown_mud')))
    # A fence of boards with a hole in it, painted once.
    for i in range(7):
        x = -7.7 + i * 2.56
        if i == (n * 2) % 7: q.add((.6, .58, .5), *[moved(m, Matrix.Translation((x, y0 - .75, .03)) @ Matrix.Rotation(R(12), 4, 'Z') @ Matrix.Rotation(R(-90), 4, 'X') @ Matrix.Diagonal((.55, 1, .55, 1))) for m in block(-1.2, 1.2, -.02, .02, -1.2, 1.2, osb)]); continue
        q.add(soot((.24, .42, .4) if n < 3 else (.6, .58, .5), i), *[moved(m, Matrix.Translation((x, y0 - .02, 0)) @ Matrix.Rotation(rnd.uniform(-.03, .03), 4, 'X')) for m in block(-1.24, 1.24, -.02, .02, .04, 2.4, osb)])
    q.add((.62, .5, .34), *[beam((x0, y0 - .06, h), (x1, y0 - .06, h), .05, .1, surface('weathered_planks')) for h in (.5, 2.0)])
    # Rebar that sticks out, props under the slabs, a hoist and hanging cables.
    q.add((.42, .24, .14), *[rod([(x, y0 + rnd.uniform(.05, .3), h - .1), (x + rnd.uniform(-.1, .1), y0 - rnd.uniform(.3, .8), h - .1 + rnd.uniform(-.2, .15))], .014, steel, 4) for h in (4.3, 8.6) for x in np.arange(x0 + .4, x1, .55)]); q.add((.6, .34, .1), *[rod([(x, y0 + 1.6, 0), (x, y0 + 1.6, 4)], .04, steel, 6) for x in np.arange(-7.5, 8, 1.9)])
    q.add((.8, .6, .08), *[beam((x, y0 - .35, 0), (x, y0 - .35, 12.6), .1, .1, plate()) for x in (5.4, 6.6)], *[beam((5.4, y0 - .35, h), (6.6, y0 - .35, h + .9), .05, .05, plate()) for h in np.arange(0, 12, .9)]); q.bars((.5, .4, .1), plate(), (5.3, 6.7, y0 - .9, y0 - .3, 5.0, 5.12)); q.put(small('cement_bag', 300), 5.8, y0 - .6, 5.12); q.put(small('cement_bag', 300), 6.1, y0 - .62, 5.28, 40)
    mesh_ = net()
    for a, b, lo, hi in ((-8.8, -.3, 4.4, 8.4), (.2, 4.9, 8.7, 12.7)) if n != 2 else ((-3.8, 4.9, 4.4, 8.4), (-8.8, -4.6, 8.7, 12.7)): q.add((1, 1, 1), face([(a, y0 - .12, lo), (b, y0 - .12, lo), (b, y0 - .12, hi), (a, y0 - .12, hi)], mesh_, 2.4, cell=.6, bend=lambda p: p + V((0, -.25 * abs(math.sin(p.x * .9)) * math.sin((p.z - 4.4) % 4.3 / 4 * math.pi), .12 * math.sin(p.x * 2.1)))))
    for _ in range(5): q.put(small('cement_bag', 300), rnd.uniform(-8, 4), y0 + rnd.uniform(.9, 2), 4.3, rnd.uniform(0, 180))
    q.add((.5, .45, .38), *[beam((rnd.uniform(-8, 3), y0 + rnd.uniform(-.5, .4), h + .06), (rnd.uniform(-3, 8), y0 + rnd.uniform(.2, .9), h + .06), .2, .05, surface('weathered_planks')) for h in (4.3, 8.6) for _ in range(3)]); q.done()


def lowroof(n):
    """Seen from behind and above only: a roof with its units."""
    q = City(f'lowroof{n}'); rnd.seed(760 + n); x0, x1, y0, y1, z = -7, 7, -4, 4, 3.3; mat, tint = ((surface('worn_brick_wall'), (.7, .66, .62)), (surface('concrete_wall_006'), (.75, .73, .7)), (surface('painted_brick'), (.6, .58, .55)), (surface('brown_brick_02'), (.7, .66, .64)))[n - 1]
    q.shell(x0, x1, y0, y1, z, mat, soot(tint, n), {0: [(-3.4, .6, 5, 2.2, ('lit', 'glazed', 'open', 'lit')[n - 1], 3, 1), (3.4, .6, 5, 2.2, 'glazed', 3, 1), (0, 0, 1.2, 2.6, 'dark', 1, 1)]}, IRON); q.flat(x0, x1, y0, y1, z, .45)
    q.units([(-5 + n * .7, 1.2, 'ac'), (4.6 - n * .5, -1.4, 'ac' if n % 2 else 'unit'), (1.4, 2.2, 'unit'), (-1.5 + n * .4, -2.4, 'pipe'), (5.6, 2.6, 'pipe'), (-6, -2.6, 'pipe')], z + .02)
    if n in (1, 3):
        # A skylight with a lamp left on below.
        a, b, c, d = -1.6 + n * .5, 1.0 + n * .5, -1.1, .9; q.bars(IRON, plate(), (a, b, c, c + .1, z, z + .5), (a, b, d - .1, d, z, z + .5), (a, a + .1, c, d, z, z + .5), (b - .1, b, c, d, z, z + .5)); q.add((.75, .6, .34), face([(a, c, z + .48), (b, c, z + .48), (b, d, z + .48), (a, d, z + .48)], plate())); q.add(IRON, *[beam((x, c, z + .5), (x, d, z + .5), .05, .05, plate()) for x in np.linspace(a, b, 5)])
    if n == 2: duct = piece('modular_airduct_rectangular_01', tris=900, size=256); q.put(duct, -2.5, .4, z + .1, 0, scale_to(duct, 5, 1.6, .8), (.7, .7, .7))
    q.done()


def newstower():
    q = City('newstower1'); rnd.seed(780); x0, x1, y0, y1, z = -9, 9, -10, 10, 14; metal = plate(); mat = surface('concrete_tile_facade')
    q.shell(x0, x1, y0, y1, z, mat, (.9, .9, .96), {0: [(s * 6.0, .3, 5.0, 2.95, 'lit', 3, 1) for s in (-1, 1)] + [(0, 0, 5.4, 3.25, 'lit', 4, 1)], 1: rows(20, 6, 5.0, 2.0, 3, 2.4, 1), 3: rows(20, 6, 5.0, 2.0, 3, 2.4, 2), 2: rows(18, 5, 5.0, 2.0, 3, 2.4, 3)}, CHROME, .3)
    q.bars((.5, .5, .54), mat, *[(cx - .3, cx + .3, y0 - .45, y0 + .1, 0, 4.4) for cx in (-8.7, -3.1, 3.1, 8.7)]); q.bars((.42, .03, .03), metal, (x0, x1, y0 - .6, y0 + .1, 3.4, 4.7)); q.bars(CHROME, metal, (x0 - .05, x1 + .05, y0 - .65, y0 + .1, 3.32, 3.42), (x0 - .05, x1 + .05, y0 - .65, y0 + .1, 4.68, 4.78))
    q.bars(DARK, metal, (-8.6, 8.6, y0 - .3, y0, 5.1, 5.24), (-8.6, 8.6, y0 - .3, y0, 12.9, 13.04), (-8.6, -8.46, y0 - .3, y0, 5.24, 12.9), (8.46, 8.6, y0 - .3, y0, 5.24, 12.9)); q.handles(-.68, y0 + .2); q.handles(.68, y0 + .2); q.glassfall(-6, y0 - .5, 4); q.litter(-8, 8, y0 - .7, 5); q.flat(x0, x1, y0, y1, z, .4); q.done()


BUILDINGS = dict(flagship=(flagship, 4), boutique=(boutique, 4), lobby=(lobby, 3), grandhotel=(grandhotel, 2), corner=(corner, 4), ledwall=(ledwall, 3), theater=(theater, 4), steelframe=(steelframe, 3), lowroof=(lowroof, 4))

if __name__ == '__main__':
    bpy.ops.wm.read_factory_settings(use_empty=True)
    only = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else None
    want = lambda name: not only or name in only
    for name, (make, n) in BUILDINGS.items():
        if want(name): print('AD', name, flush=True); [make(i) for i in range(1, n + 1)]
    if want('newstower'): newstower()
    import citythings, cityplaza
    for name, make in {**citythings.THINGS, **cityplaza.PIECES}.items():
        if want(name): print('AD', name, flush=True); make()
    print('AD made', len(scans.made), flush=True); [bpy.data.objects.remove(o, do_unlink=True) for o in list(bpy.data.objects)]; scans.export('midtown')
