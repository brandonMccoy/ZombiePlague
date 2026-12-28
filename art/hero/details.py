"""What is sewn onto the hero's shirt and jeans: collar, lapels, button strip, chest pockets with flaps, rolled cuffs, buttons, fly and pockets.

    blender --background --python art/hero/details.py

Needs shirt.blend and jeans.blend. Writes art/library/hero/details.blend. The uv `fabric` of a patch is its spot on the drawing below, in metres,
so that paint.py can put stitches along its edges.
"""
import math, os, sys
import bpy, bmesh
import numpy as np
from mathutils import Matrix, Vector
from mathutils.kdtree import KDTree

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
from cloth import J, LIB, step, told
from kit import V, apply, outward, smooth, thing, tree_of, turned

# Drawn as seen from before him for the front (x to his left) and from behind for the seat (x to his right), upward from the floor.
POCKET = [(.060, 1.340), (.172, 1.340), (.172, 1.232), (.150, 1.212), (.082, 1.212), (.060, 1.232)]
FLAP = [(.057, 1.352), (.175, 1.352), (.175, 1.310), (.150, 1.306), (.128, 1.298), (.116, 1.292), (.104, 1.298), (.082, 1.306), (.057, 1.310)]
SEAT = [(.046, .940), (.146, .944), (.142, .846), (.095, .820), (.050, .844)]
FLY = [(.0, .988), (.034, .988), (.034, .900), (.030, .878), (.018, .862), (.0, .855)]
COIN = [(-.150, .982), (-.098, .982), (-.098, .925), (-.150, .925)]
PLACKET = [(-.0165, 1.000), (.0165, 1.000), (.0165, 1.384), (.0, 1.392), (-.0165, 1.384)]
BUTTONS = [1.062, 1.118, 1.226, 1.335]


def patch(name, look, points, tree, lift, back=False, mirror=False, cell=.0075, soft=.0022, base=None):
    """A piece of cloth cut after `points`, laid on what is below it and sewn down along its edge."""
    pts = [(-x if mirror else x, z) for x, z in points]; bm = bmesh.new()
    f = bm.faces.new([bm.verts.new((x, 0, z)) for x, z in pts]); bmesh.ops.inset_region(bm, faces=[f], thickness=soft, use_even_offset=True)
    lo, hi = np.min(pts, 0), np.max(pts, 0)
    for axis, way in ((0, (1, 0, 0)), (1, (0, 0, 1))):
        for q in np.arange(math.ceil(lo[axis] / cell) * cell, hi[axis], cell): bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], dist=1e-5, plane_co=(q, 0, 0) if axis == 0 else (0, 0, q), plane_no=way)
    rim = [e for e in bm.edges if e.is_boundary]; edge = {v for e in rim for v in e.verts}
    uv = bm.loops.layers.uv.new('fabric')
    for g in bm.faces:
        for l in g.loops: l[uv].uv = (abs(l.vert.co.x) if mirror else l.vert.co.x, l.vert.co.z)
    s = 1 if back else -1; flat = {}
    for v in bm.verts:
        x, z = v.co.x * (-1 if back else 1), v.co.z; hit, no = tree.ray_cast(V((x, s * .5, z)), V((0, -s, 0)))[:2]
        if hit is None: hit, no = tree.find_nearest(V((x, s * .15, z)))[:2]
        flat[v] = (hit, no if no.y * s > 0 else -no)
    # A patch is stiffer than what it is sewn on, so it bridges the small folds.
    far = {v: flat[v][0].y * s for v in flat}
    for _ in range(3): far = {v: max(far[v], sum(far[e.other_vert(v)] for e in v.link_edges) / len(v.link_edges)) if v not in edge else far[v] for v in far}
    # Along its edge it keeps out of creases too, or the crease would show as a notch.
    along = {v: [e.other_vert(v) for e in v.link_edges if e.is_boundary] for v in edge}
    for _ in range(6): far = {v: max(far[v], sum(far[o] for o in along[v]) / len(along[v])) if v in edge else far[v] for v in far}
    for v in bm.verts:
        hit, no = flat[v]; hit = V((hit.x, far[v] * s, hit.z)); v.co = hit + no * (lift if v not in edge else lift * .55)
    skirt = bmesh.ops.extrude_edge_only(bm, edges=rim)['geom']
    for v in skirt:
        if isinstance(v, bmesh.types.BMVert): hit, no, _, _ = tree.find_nearest(v.co); no = no if no.y * s > 0 else -no; v.co = hit - no * .0040   # down into the cloth, however far the edge stands off
    bmesh.ops.triangulate(bm, faces=[g for g in bm.faces if len(g.verts) > 4]); me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); me.materials.append(bpy.data.materials.get(look) or bpy.data.materials.new(look))
    if sum(p.normal.y * p.area for p in me.polygons) * s < 0: me.flip_normals()
    for p in me.polygons: p.use_smooth = True
    return o


def button(name, tree, x, z, back=False, r=.0056):
    hit, no, _, _ = tree.ray_cast(V((x, -.5, z)), V((0, 1, 0)))
    turned(name, 'button', [(r * .9, -.0006), (r, .0004), (r, .0014), (r * .86, .0020), (r * .72, .0014), (r * .3, .0012)], Matrix.Translation(hit) @ no.to_track_quat('Z', 'Y').to_matrix().to_4x4(), 18)


def sheet(name, look, rows, uvs, thick=.0016):
    """Cloth through rows of points."""
    n = len(rows[0]); vs = [p for r in rows for p in r]; fs = [(a * n + i, a * n + i + 1, a * n + n + i + 1, a * n + n + i) for a in range(len(rows) - 1) for i in range(n - 1)]
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in vs], [], fs); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    l = me.uv_layers.new(name='fabric').data
    for p in me.polygons:
        for li in p.loop_indices: l[li].uv = uvs[me.loops[li].vertex_index]
    me.materials.append(bpy.data.materials.get(look) or bpy.data.materials.new(look))
    m = o.modifiers.new('t', 'SOLIDIFY'); m.thickness, m.offset, m.use_even_offset = thick, 0, True; m.use_rim = True
    apply(o); outward(o); return o


def above(tree, p, gap):
    hit, no, _, _ = tree.find_nearest(p); d = (p - hit).dot(no); return p + no * max(0, gap - d)


def collar(tree, body):
    """A soft collar folded over, its points spread wide, and the open fronts turned back below it."""
    fold = [(0, .034, 1.548), (.036, .024, 1.546), (.062, -.010, 1.536), (.071, -.045, 1.523), (.066, -.080, 1.506), (.052, -.106, 1.487)]
    rim = [(0, .074, 1.480), (.052, .066, 1.483), (.104, .020, 1.488), (.126, -.030, 1.486), (.136, -.080, 1.468), (.142, -.118, 1.440)]
    foot = [(0, .044, 1.516), (.040, .034, 1.514), (.068, -.004, 1.507), (.077, -.045, 1.500), (.071, -.080, 1.486), (.056, -.104, 1.478)]
    half = lambda pts, n=17: [V(p) for p in smooth(pts, n)]; both = lambda q: [V((-p.x, p.y, p.z)) for p in q[:0:-1]] + q
    F, Q, S = both(half(fold)), both(half(rim)), both(half(foot)); m = len(F); rows, uvs = [], []
    def add(row, v):
        far = 0
        for i, p in enumerate(row): far += (p - row[i - 1]).length if i else 0; uvs.append((far - 0, v))
        rows.append(row)
    k = 9
    for a in (0, .5): add([above(body, S[i].lerp(F[i], a), .004) for i in range(m)], -.034 + .034 * a)
    for a in range(k + 1):
        t = a / k; row = []
        for i in range(m):
            p = F[i].lerp(Q[i], t); p = above(tree, p, .0045 + .006 * math.sin(math.pi * min(1, t * 1.2)) * (1 - t)); row.append(above(body, p, .006))
        add(row, .001 + .078 * t)
    o = sheet('shirt.collar', 'plaid', rows, uvs, .0022)
    # The turned back edge below it, down to the first closed button.
    for s in (1, -1):
        # The edge of the open front, from the neck down.
        me = bpy.data.objects['shirt'].data; use = np.zeros(len(me.edges), int); np.add.at(use, [me.loops[i].edge_index for i in range(len(me.loops))], 1)
        rim_ = {i for e in me.edges if use[e.index] == 1 for i in e.vertices}; line = sorted((me.vertices[i].co.copy() for i in rim_ if me.vertices[i].co.x * s > .001 and me.vertices[i].co.y < -.05 and 1.384 < me.vertices[i].co.z < 1.482), key=lambda c: -c.z); line = [V(q) for q in smooth(line[::3], 15)]; rows, uvs = [], []
        for i in range(15):
            t = i / 14; e = line[i]; wide = .043 * (1 - t) ** .8 + .007; row = []
            for j in range(6):
                q = j / 5; p = e + V((s * q * wide, 0, .010 * q * (1 - t))); p = tree.find_nearest(p)[0] if j else p
                p = above(tree, p, .0012 + .0045 * math.sin(math.pi * min(1, .12 + q)) ** .5 * (1 - .4 * t)); row.append(above(body, p, .004)); uvs.append((q * wide, 1.48 - t * .11))
            rows.append(row)
        sheet('shirt.lapel' + 'LR'[s < 0], 'lapel', rows, uvs, .0016)


def cuffs(shirt):
    """Sleeves rolled up twice: a thick pale band that stands off the arm."""
    bm = bmesh.new(); bm.from_mesh(shirt.data); rng = np.random.default_rng(4); fore = (J['handL'] - J['foreL']).normalized(); arm = (J['foreL'] - J['armL']).normalized()
    for s in (1, -1):
        end = np.array([v.co * V((s, 1, 1)) for v in bm.verts if v.is_boundary and v.co.x * s > .3]); c = V(end.mean(0)); way = (fore * .75 + arm * .25).normalized(); side = way.cross(V((0, 0, 1))).normalized(); up = side.cross(way); n = 48
        r = float(np.median(np.linalg.norm(end - np.array(c), axis=1))); told('sleeve end', round(r, 3)); rows, uvs = [], []; wave = [(rng.uniform(.0006, .0020), int(rng.integers(2, 7)), rng.uniform(0, 6.3)) for _ in range(5)]
        # Along the arm, and how far from the end of the sleeve: inside, around the lower edge, up outside and in again at the top.
        shape = [(.000, -.010), (.010, -.004), (.017, .0015), (.0195, .0055), (.017, .0095), (.008, .0110), (-.006, .0105), (-.020, .0100), (-.034, .0100), (-.046, .0102), (-.054, .0098), (-.058, .0072), (-.056, .0030), (-.048, -.002)]
        for a, (z, d) in enumerate(shape):
            row = []
            for i in range(n + 1):
                t = math.tau * (i % n) / n; q = sum(h * math.sin(f * t + p + a * .33 * (k % 3 - 1)) for k, (h, f, p) in enumerate(wave)) * (1 if a > 1 else .3)
                R = r + d + q; slope = .010 * math.sin(t + .6); p = c + way * (z + slope + q * .8) + side * math.cos(t) * R + up * math.sin(t) * R; row.append(V((p.x * s, p.y, p.z))); uvs.append((r * t if i < n else r * math.tau, z if a < 4 else -.04 - z))
            rows.append(row)
        vs = [p for q in rows for p in q]; w = n + 1; fs = [(a * w + i, a * w + i + 1, a * w + w + i + 1, a * w + w + i) for a in range(len(rows) - 1) for i in range(n)]
        o = thing('shirt.cuff' + 'LR'[s < 0], 'cuff', vs, fs, uv=uvs); me = o.data
        if sum((p.center - V((c.x * s, c.y, c.z))).dot(p.normal) for p in me.polygons if p.index > len(me.polygons) // 3) < 0: me.flip_normals()
    bm.free()


def main():
    bpy.ops.wm.open_mainfile(filepath=os.path.join(LIB, 'body.blend'))
    for n in ('shirt', 'jeans'):
        with bpy.data.libraries.load(os.path.join(LIB, n + '.blend')) as (had, get): get.objects = [n]
        bpy.context.scene.collection.objects.link(get.objects[0])
    shirt, body, jeans = tree_of(['shirt']), tree_of(['body']), tree_of(['jeans'])
    patch('shirt.placket', 'plaid', PLACKET, shirt, .0022)
    for m in (False, True):
        side = 'RL'[not m]; patch('shirt.pocket' + side, 'pocket', POCKET, shirt, .0022, mirror=m)
        patch('shirt.flap' + side, 'flap', FLAP, tree_of(['shirt', 'shirt.pocket' + side]), .0026, mirror=m); button('shirt.pocketbutton' + side, tree_of(['shirt.flap' + side]), .116 * (-1 if m else 1), 1.306)
        patch('jeans.seat' + 'LR'[not m], 'seat', SEAT, jeans, .0022, back=True, mirror=m)
    strip = tree_of(['shirt.placket'])
    for i, z in enumerate(BUTTONS): button(f'shirt.button{i}', strip, .0, z)
    collar(shirt, body); cuffs(bpy.data.objects['shirt'])
    for s in (-1, 1): button(f'shirt.collarbutton{s}', tree_of(['shirt.collar', 'shirt.lapelL', 'shirt.lapelR']), s * .062, 1.466, r=.0046)
    patch('jeans.fly', 'fly', FLY, jeans, .0016); patch('jeans.coin', 'coin', COIN, jeans, .0014)
    told('triangles', {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in bpy.data.objects if '.' in o.name and 'button' not in o.name})
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(LIB, 'details.blend'), compress=True)


if __name__ == '__main__': main()
