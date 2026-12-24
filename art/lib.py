"""Modelling helpers. Everything is written in game axes: x right, y up, z forward, in metres."""
import math, random
import numpy as np
import bpy, bmesh
from mathutils import Matrix, Vector, noise
from mathutils.bvhtree import BVHTree
from textures import INDEX, LAYERS

SLOTS = ('paint', 'tint', 'glow')  # tint is multiplied by a colour the game picks
TO_BLENDER = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0)))
rnd = random.Random(7)


def linear(hexa):
    out = []
    for s in (16, 8, 0):
        c = ((hexa >> s) & 255) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return tuple(out)


def grade(hexa, wash=.42, dim=.8):
    """Takes the shine off a colour: everything here has spent months in the rain."""
    r, g, b = linear(hexa)
    grey = r * .3 + g * .59 + b * .11
    return tuple((c + (grey - c) * wash) * dim for c in (r, g, b))


def rot(rx=0, ry=0, rz=0):
    """Degrees, in the same order as a three.js Euler."""
    r = math.radians
    return Matrix.Rotation(r(rx), 3, 'X') @ Matrix.Rotation(r(ry), 3, 'Y') @ Matrix.Rotation(r(rz), 3, 'Z')


class Part:
    """One mesh in the making. `pivot` becomes the object's origin."""

    def __init__(self, pivot=(0, 0, 0), pose=None):
        self.pivot, self.pose = Vector(pivot), pose
        self.v, self.f, self.c, self.s = [], [], [], []
        self.m, self.b, self.g = [], [], []  # per face: surface, bone, and the piece it belongs to
        self.flip = 1     # -1 mirrors x
        self.slot = 'paint'
        self.mat, self.mats = 'plain', {}  # surface to use, and exceptions by colour
        self.bone, self.pieces = 1, 0

    def _add(self, bm, color, at=(0, 0, 0), r=(0, 0, 0), slot=None, var=0.0, mat=None):
        m, at, n = rot(*r), Vector(at), len(self.v)
        mat = INDEX[mat or self.mats.get(color, self.mat)]
        self.pieces += 1
        bm.verts.index_update()
        for v in bm.verts:
            p = m @ v.co + at
            self.v.append(Vector((p.x * self.flip, p.y, p.z)))
        base = linear(color) if (slot or self.slot) == 'glow' or color == 0xffffff else grade(color)
        if mat == INDEX['rust']:  # this one brings its own colour
            base = tuple(b * .25 + .3 for b in base)
        for f in bm.faces:
            idx = [n + v.index for v in f.verts]
            self.f.append(idx if self.flip > 0 else idx[::-1])
            k = 1 + rnd.uniform(-var, var)
            self.c.append(tuple(min(1, b * k) for b in base))
            self.s.append(SLOTS.index(slot or self.slot))
            self.m.append(mat)
            self.b.append(self.bone)
            self.g.append(self.pieces)
        bm.free()
        return self

    def box(self, w, h, d, x, y, z, color, r=(0, 0, 0), taper=1, bevel=0.015, shift=(0, 0), segs=2, **kw):
        """`taper` scales the top face (or a pair for x and z), `shift` slides it."""
        tx, tz = taper if isinstance(taper, tuple) else (taper, taper)
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1)
        for v in bm.verts:
            top = v.co.y > 0
            v.co = Vector((v.co.x * w * (tx if top else 1) + (shift[0] if top else 0), v.co.y * h,
                           v.co.z * d * (tz if top else 1) + (shift[1] if top else 0)))
        if bevel:
            bmesh.ops.bevel(bm, geom=list(bm.edges), offset=min(bevel, min(w, h, d) * 0.3), segments=segs if bevel > .02 else 1, affect='EDGES', profile=0.5)
        return self._add(bm, color, (x, y, z), r, **kw)

    def rings(self, rings, color, at=(0, 0, 0), r=(0, 0, 0), sides=8, square=1.0, twist=0.5, **kw):
        """Skin over rings of (y, half width, half depth[, x, z]). `square` below 1 makes corners boxier."""
        bm, rows = bmesh.new(), []
        for ring in rings:
            y, a, b, ox, oz = (*ring, 0, 0)[:5]
            row = []
            for i in range(sides):
                t = (i + twist) / sides * math.tau
                s, c = math.sin(t), math.cos(t)
                row.append(bm.verts.new((ox + math.copysign(abs(s) ** square, s) * a, y, oz + math.copysign(abs(c) ** square, c) * b)))
            rows.append(row)
        up = rings[-1][0] > rings[0][0]
        for lo, hi in zip(rows, rows[1:]):
            for i in range(sides):
                j = (i + 1) % sides
                q = (lo[i], lo[j], hi[j], hi[i])
                bm.faces.new(q if up else q[::-1])
        bm.faces.new(rows[0][::-1] if up else rows[0])
        bm.faces.new(rows[-1] if up else rows[-1][::-1])
        return self._add(bm, color, at, r, **kw)

    def cyl(self, rt, rb, h, x, y, z, color, r=(0, 0, 0), sides=10, **kw):
        return self.rings([(-h / 2, rb, rb), (h / 2, max(rt, 0.001), max(rt, 0.001))], color, (x, y, z), r, sides, **kw)

    def limb(self, points, color, sides=7, **kw):
        """Tube through (x, y, z, radius) points."""
        bm, rows = bmesh.new(), []
        pts = [Vector(p[:3]) for p in points]
        for i, p in enumerate(pts):
            d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            side = d.cross(Vector((0, 0, 1)) if abs(d.z) < 0.9 else Vector((0, 1, 0))).normalized()
            other = d.cross(side)
            rad = points[i][3]
            rows.append([bm.verts.new(p + (side * math.cos(t) + other * math.sin(t)) * rad)
                         for t in ((k + 0.5) / sides * math.tau for k in range(sides))])
        for lo, hi in zip(rows, rows[1:]):
            for i in range(sides):
                j = (i + 1) % sides
                bm.faces.new((lo[i], lo[j], hi[j], hi[i]))
        bm.faces.new(rows[0][::-1])
        bm.faces.new(rows[-1])
        return self._add(bm, color, **kw)

    def ball(self, radius, x, y, z, color, scale=(1, 1, 1), sub=1, rough=0, r=(0, 0, 0), **kw):
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=radius)
        for v in bm.verts:
            k = 1 + rnd.uniform(-rough, rough)
            v.co = Vector((v.co.x * scale[0] * k, v.co.y * scale[1] * k, v.co.z * scale[2] * k))
        return self._add(bm, color, (x, y, z), r, **kw)

    def prism(self, outline, depth, color, at=(0, 0, 0), r=(0, 0, 0), bevel=0.0, inset=None, segs=1, **kw):
        """Side view outline of (x, y), counter clockwise, pushed out along z. `inset(y)` scales the depth at a height."""
        bm = bmesh.new()
        k = inset or (lambda y: 1)
        front = [bm.verts.new((x, y, depth / 2 * k(y))) for x, y in outline]
        back = [bm.verts.new((x, y, -depth / 2 * k(y))) for x, y in outline]
        bm.faces.new(front)
        bm.faces.new(back[::-1])
        n = len(outline)
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((back[i], back[j], front[j], front[i]))
        if bevel:
            bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=segs, affect='EDGES', profile=0.5)
        return self._add(bm, color, at, r, **kw)

    def sheet(self, rows, color, closed=False, away=None, **kw):
        """Skin over a grid of points. `color` may be a function of (row, column) giving a colour, or (colour, surface, slot),
        or None for a hole. `away(p)` points out of the surface at p, so that no face ends up inside out."""
        groups, n, w = {}, len(rows) - 1, len(rows[0]) - (0 if closed else 1)
        for i in range(n):
            for j in range(w):
                look = color(i, j) if callable(color) else color
                if look is not None:
                    groups.setdefault(look if isinstance(look, tuple) else (look, None, None), []).append((i, j))
        for (col, mat, slot), cells in groups.items():
            bm, made = bmesh.new(), {}
            def vert(i, j):
                key = tuple(round(c, 5) for c in rows[i][j % len(rows[0])])
                if key not in made:
                    made[key] = bm.verts.new(key)
                return made[key]
            for i, j in cells:
                q = list(dict.fromkeys((vert(i, j), vert(i, j + 1), vert(i + 1, j + 1), vert(i + 1, j))))
                if len(q) < 3:
                    continue
                f = bm.faces.new(q)
                f.normal_update()
                if away and f.normal.dot(away(f.calc_center_median())) < 0:
                    f.normal_flip()
            self._add(bm, col, mat=mat, slot=slot, **kw)
            self.pieces -= 1
        self.pieces += 1
        return self

    def sweep(self, path, profile, color, up=(0, 1, 0), ends=True, **kw):
        """Pushes a closed profile of (outward, up) along a path of points."""
        bm, pts, up = bmesh.new(), [Vector(p) for p in path], Vector(up)
        rows = []
        for i, p in enumerate(pts):
            d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            side = d.cross(up).normalized()
            rows.append([bm.verts.new(p + side * a + up * b) for a, b in profile])
        n = len(profile)
        for lo, hi in zip(rows, rows[1:]):
            for i in range(n):
                bm.faces.new((lo[i], lo[(i + 1) % n], hi[(i + 1) % n], hi[i]))
        if ends:
            bm.faces.new(rows[0][::-1]); bm.faces.new(rows[-1])
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        return self._add(bm, color, **kw)

    def lathe(self, profile, color, at=(0, 0, 0), axis='z', sides=24, squash=0, **kw):
        """Spins a profile of (distance along the axis, radius). `squash` flattens the bottom, like a dead tyre."""
        bm, rows = bmesh.new(), []
        for d, rad in profile:
            row = []
            for i in range(sides):
                a, b = math.sin(i / sides * math.tau) * rad, math.cos(i / sides * math.tau) * rad
                if squash and b < 0:
                    b *= 1 - squash
                row.append(bm.verts.new({'z': (a, b, d), 'y': (a, d, b), 'x': (d, b, a)}[axis]))
            rows.append(row)
        for lo, hi in zip(rows, rows[1:]):
            for i in range(sides):
                bm.faces.new((lo[i], lo[(i + 1) % sides], hi[(i + 1) % sides], hi[i]))
        bm.faces.new(rows[0]); bm.faces.new(rows[-1])
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        return self._add(bm, color, at, **kw)

    def lump(self, reshape, color, at=(0, 0, 0), r=(0, 0, 0), sub=3, **kw):
        """A unit ball with every point moved by `reshape`."""
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1)
        for v in bm.verts:
            v.co = reshape(v.co.copy())
        return self._add(bm, color, at, r, **kw)

    def leaves(self, spots, color, **kw):
        """Loose leaves, each a folded scrap seen from both sides: (place, size)."""
        bm = bmesh.new()
        for at, size in spots:
            turn = rot(rnd.uniform(0, 360), rnd.uniform(0, 360), rnd.uniform(0, 360))
            q = [Vector(at) + turn @ (Vector(c) * size) for c in ((-.5, 0, 0), (0, .12, -.3), (.6, 0, 0), (0, .12, .3))]
            bm.faces.new([bm.verts.new(v) for v in q])
            bm.faces.new([bm.verts.new(v) for v in q[::-1]])
        return self._add(bm, color, **kw)

    def surface(self):
        """For finding points on what has been built so far."""
        return BVHTree.FromPolygons(self.v, self.f)


def materials():
    out = []
    for name in SLOTS:
        m = bpy.data.materials.get(name)
        if not m:
            m = bpy.data.materials.new(name)
            m.use_nodes = True
            t = m.node_tree
            bsdf = next(n for n in t.nodes if n.type == 'BSDF_PRINCIPLED')
            col = t.nodes.new('ShaderNodeVertexColor')
            col.layer_name = 'Color'
            src = col.outputs['Color']
            if name == 'tint':  # previews use the object colour the way the game uses its tint
                info, mix = t.nodes.new('ShaderNodeObjectInfo'), t.nodes.new('ShaderNodeVectorMath')
                mix.operation = 'MULTIPLY'
                t.links.new(src, mix.inputs[0]); t.links.new(info.outputs['Color'], mix.inputs[1])
                src = mix.outputs['Vector']
            t.links.new(src, bsdf.inputs['Base Color'])
            bsdf.inputs['Roughness'].default_value = 0.85
            if name == 'glow':
                t.links.new(src, bsdf.inputs['Emission Color'])
                bsdf.inputs['Emission Strength'].default_value = 2.5
        out.append(m)
    return out


def hemisphere(n):
    pts = []
    for i in range(n):
        z = 1 - (i + 0.5) / n
        a = i * 2.399963
        s = math.sqrt(1 - z * z)
        pts.append(Vector((math.cos(a) * s, math.sin(a) * s, z)))
    return pts


RAYS = hemisphere(40)
FEW_RAYS = hemisphere(16)


def shade(me, reach, ground, strength):
    """Bakes soft contact shadows into the vertex colours, so they cost nothing in the game."""
    verts = [v.co.copy() for v in me.vertices]
    polys = [list(p.vertices) for p in me.polygons]
    if ground is not None:
        n, g = len(verts), 40
        verts += [Vector((x, y, ground)) for x, y in ((-g, -g), (g, -g), (g, g), (-g, g))]
        polys.append([n, n + 1, n + 2, n + 3])
    tree = BVHTree.FromPolygons(verts, polys)
    colors, seen = me.color_attributes['Color'].data, {}
    normals = me.corner_normals
    for p in me.polygons:
        if me.materials[p.material_index].name == 'glow':
            continue
        for li in p.loop_indices:
            vi, nrm = me.loops[li].vertex_index, normals[li].vector
            key = (vi, round(nrm.x, 1), round(nrm.y, 1), round(nrm.z, 1))
            if key not in seen:
                q = Vector((0, 0, 1)).rotation_difference(nrm)
                o = me.vertices[vi].co * 0.985 + p.center * 0.015 + nrm * 0.006
                hit = 0
                for d in FEW_RAYS:
                    loc, _, _, dist = tree.ray_cast(o, q @ d, reach)
                    if loc is not None:
                        hit += (1 - dist / reach) ** 0.5
                seen[key] = 1 - strength * min(1, hit / len(FEW_RAYS) * 1.25)
            k, c = seen[key], colors[li].color
            # Shadows lean slightly blue, which keeps them from looking dirty.
            colors[li].color = (c[0] * k, c[1] * k ** 0.96, c[2] * k ** 0.88, 1)


def tile(me, layer_of, piece_of=None):
    """Lays the tiling textures on by looking at each face along its main axis. Also stores the surface number."""
    uv = me.uv_layers.new(name='tile')
    info = me.uv_layers.new(name='info')
    back = TO_BLENDER.inverted()
    co = [back @ v.co for v in me.vertices]
    names = list(LAYERS)
    long_axis = {}
    if piece_of:
        spans = {}
        for p in me.polygons:
            lo, hi = spans.setdefault(piece_of(p.index), ([9e9] * 3, [-9e9] * 3))
            for v in p.vertices:
                for a in range(3):
                    lo[a], hi[a] = min(lo[a], co[v][a]), max(hi[a], co[v][a])
        long_axis = {k: max(range(3), key=lambda a: hi[a] - lo[a]) for k, (lo, hi) in spans.items()}
    for p in me.polygons:
        n = back @ p.normal
        main = max(range(3), key=lambda a: abs(n[a]))
        u, v = ((2, 1), (0, 2), (0, 1))[main]
        layer = layer_of(p.index)
        name = names[layer % 32]
        shift = 0
        if piece_of and name in ('wood', 'cloth'):
            k = piece_of(p.index)
            shift = k * .37
            if name == 'wood' and long_axis[k] == u:
                u, v = v, u
        size = LAYERS[name]
        for li, vi in zip(p.loop_indices, p.vertices):
            uv.data[li].uv = (co[vi][u] / size + shift, co[vi][v] / size + shift * .7)
            info.data[li].uv = (layer, 0)


def finish(part, name, collection, reach=0.5, ground=None, strength=0.75):
    inv = part.pose.inverted() if part.pose else Matrix.Identity(3)
    coords = [TO_BLENDER @ (inv @ (v - part.pivot)) for v in part.v]
    me = bpy.data.meshes.new(name)
    me.from_pydata(coords, [], part.f)
    for m in materials():
        me.materials.append(m)
    col = me.color_attributes.new('Color', 'FLOAT_COLOR', 'CORNER')
    for p in me.polygons:
        p.material_index = part.s[p.index]
        p.use_smooth = True
        for li in p.loop_indices:
            col.data[li].color = (*part.c[p.index], 1)
    me.set_sharp_from_angle(angle=math.radians(50))
    ob = bpy.data.objects.new(name, me)
    collection.objects.link(ob)
    mod = ob.modifiers.new('normals', 'WEIGHTED_NORMAL')
    mod.keep_sharp = True
    bpy.context.view_layer.update()
    done = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    ob.modifiers.clear()
    ob.data = done
    bpy.data.meshes.remove(me)
    done.name = name
    done.color_attributes.active_color = done.color_attributes['Color']
    shade(done, reach, ground, strength)
    ob.location = TO_BLENDER @ part.pivot
    tile(done, lambda i: part.m[i], lambda i: part.g[i])
    ob['tris'] = sum(len(p.vertices) - 2 for p in done.polygons)
    return ob


def fresh(name):
    """An empty collection, replacing any earlier one of that name."""
    old = bpy.data.collections.get(name)
    if old:
        for o in list(old.objects):
            data = o.data
            bpy.data.objects.remove(o)
            if data and data.users == 0:
                bpy.data.meshes.remove(data)
        return old
    c = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(c)
    return c


# ---------------------------------------------------------------- bodies

BONES = ('root', 'torso', 'head', 'armL', 'foreL', 'armR', 'foreR', 'legL', 'shinL', 'legR', 'shinR')
BONE = {n: i for i, n in enumerate(BONES)}
EMIT = 32  # added to a surface number: lights itself


def figure(name, collection, soft, hard, joints, blood=(), carve=(), size=1.0, voxel=.0095, tris=7000, folds=1.0, seed=0, spread=35, tears=(), under=0):
    """Fuses overlapping shapes into one sculpted, creased and bloodied body, ready to bend at its joints.

    Arms are modelled `spread` degrees out so they do not fuse with the ribs, then lowered to hang.
    tears: (x, y, z, radius) ragged holes in the cloth, showing skin of colour `under`. Blood then soaks in instead of lying on top.
    blood: (x, y, z, radius) splashes. carve: (x, y, z, radius, depth) hollows pushed into the surface.
    """
    raw = bpy.data.meshes.new('raw')
    raw.from_pydata([tuple(v) for v in soft.v], [], soft.f)
    ob = bpy.data.objects.new('raw', raw)
    collection.objects.link(ob)
    mod = ob.modifiers.new('fuse', 'REMESH')
    mod.mode, mod.voxel_size = 'VOXEL', voxel
    mod = ob.modifiers.new('soften', 'SMOOTH')
    mod.factor, mod.iterations = .5, 2
    evaluate = lambda: (bpy.context.view_layer.update(), bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get())))[1]
    dense = evaluate()
    tree = BVHTree.FromPolygons(soft.v, soft.f)
    off = Vector((seed * 3.1, seed * 1.7, seed * 2.3))
    kinds = {INDEX[k]: k for k in INDEX}
    normals = [v.normal.copy() for v in dense.vertices]
    # Cloth bunches up round every joint, in rings across the limb.
    bends = []
    for key, reach in (('fore', .14), ('arm', .1), ('shin', .15), ('leg', .13)):
        for s in 'LR':
            a = Vector(joints[key + s])
            b = Vector(joints[{'fore': 'hand', 'arm': 'fore', 'shin': 'leg', 'leg': 'shin'}[key] + s])
            bends.append((a, (b - a).normalized(), reach))
    def torn(p):
        return max((1 - (p - Vector(t[:3])).length / t[3] for t in tears), default=-1) + noise.noise(p * 16 + off) * .38 + noise.noise(p * 47 + off) * .22

    precise = ob.vertex_groups.new(name='precise')
    for v, n in zip(dense.vertices, normals):
        p = v.co.copy()
        kind = kinds[soft.m[tree.find_nearest(p)[2]] % 32]
        if kind in ('cloth', 'leather'):
            q = Vector((p.x * 9, p.y * 13, p.z * 9)) + off
            ridge = 1 - abs(noise.noise(q + noise.noise_vector(p * 5 + off) * .8)) * 2
            d = (ridge * .011 + noise.noise(p * 34 + off) * .003 - .003) * folds
            for a, axis, reach in bends:
                k = (p - a).length / reach
                if k < 1:
                    d += math.sin((p - a).dot(axis) * 82 + noise.noise(p * 9 + off) * 11) * .0052 * (1 - k * k) * folds
            if .1 < p.y < .24:  # trousers piled on the shoes
                d += math.sin(p.y * 105 + noise.noise(p * 10 + off) * 9) * .005 * folds
            if tears:  # the skin lies a little below the cloth
                k = min(1, max(0, torn(p) * 9 + .5))
                d = d * (1 - k) - .016 * k
        elif kind == 'gore':
            d = noise.noise(p * 60 + off) * .008 - .002
        elif kind == 'leaf':  # hair
            d = noise.noise(Vector((p.x * 70, p.y * 12, p.z * 70)) + off) * .009
        else:
            d = noise.noise(p * 30 + off) * .0028
        for x, y, z, r, depth in carve:
            k = (p - Vector((x, y, z))).length / r
            if k < 1:
                d -= depth * (1 - k * k) ** 2
        v.co = p + n * d
    # Faces and hands keep more of their detail than sleeves do.
    precise.add([v.index for v in dense.vertices if v.co.y > 1.52 or abs(v.co.x) > .46], 1, 'REPLACE')
    ob.modifiers.clear()
    ob.data = dense
    mod = ob.modifiers.new('fewer', 'DECIMATE')
    dense.calc_loop_triangles()
    mod.ratio = min(1, tris / len(dense.loop_triangles))
    mod.use_collapse_triangulate = True
    mod.vertex_group, mod.invert_vertex_group, mod.vertex_group_factor = 'precise', True, .6
    me = evaluate()
    bpy.data.objects.remove(ob)
    bpy.data.meshes.remove(raw)
    bpy.data.meshes.remove(dense)

    me.validate()

    # What each face is made of comes from the shape it was sculpted out of.
    n_soft = len(me.polygons)
    source = [tree.find_nearest(p.center)[2] for p in me.polygons]
    looks = [(Vector(soft.c[s]), soft.m[s]) for s in source]
    if tears:
        bare = (Vector(grade(under)), INDEX['skin'])
        looks = [bare if look[1] == INDEX['cloth'] and torn(p.center) > 0 else look for look, p in zip(looks, me.polygons)]
    verts, faces = [v.co.copy() for v in me.vertices], [list(p.vertices) for p in me.polygons]
    vn = [v.normal.copy() for v in me.vertices]
    one = np.zeros((len(verts), len(BONES)))
    for i, v in enumerate(verts):
        one[i, soft.b[tree.find_nearest(v)[2]]] = 1
    edges = np.array([e.vertices for e in me.edges])
    for _ in range(5):
        total, count = one.copy(), np.ones(len(verts))
        np.add.at(total, edges[:, 0], one[edges[:, 1]]); np.add.at(total, edges[:, 1], one[edges[:, 0]])
        np.add.at(count, edges[:, 0], 1); np.add.at(count, edges[:, 1], 1)
        one = total / count[:, None]

    # Occlusion, measured while the arms are still apart from the body.
    body = BVHTree.FromPolygons(verts, faces)
    ao = []
    for v, n in zip(verts, vn):
        q = Vector((0, 0, 1)).rotation_difference(n)
        hit = 0
        for d in RAYS:
            loc, _, _, dist = body.ray_cast(v + n * .008, q @ d, .22)
            if loc is not None:
                hit += 1 - dist / .22
        ao.append(1 - .9 * min(1, hit / len(RAYS) * 1.7))

    def splash(p):
        best = 0
        for x, y, z, r in blood:
            k = (p - Vector((x, y, z))).length / r
            best = max(best, 1 - k + noise.noise(p * 14 + off) * .55 + noise.noise(p * 45 + off) * .3)
        return min(1, max(0, best * 2.2))
    wet = [splash(v) for v in verts]

    # Lower the arms.
    for side, m in (('L', 1), ('R', -1)):
        turn = Matrix.Rotation(math.radians(-spread * m), 3, 'Z')
        pivot = Vector(joints['arm' + side])
        cols = [BONE['arm' + side], BONE['fore' + side]]
        for i, v in enumerate(verts):
            w = one[i, cols].sum()
            if w > .001:
                verts[i] = v.lerp(pivot + turn @ (v - pivot), w)
        for j in ('fore' + side, 'hand' + side):
            joints[j] = tuple(pivot + turn @ (Vector(joints[j]) - pivot))

    base = len(verts)
    verts += list(hard.v)
    faces += [[i + base for i in f] for f in hard.f]
    out = bpy.data.meshes.new(name)
    out.from_pydata([TO_BLENDER @ (v * size) for v in verts], [], faces)
    for m in materials():
        out.materials.append(m)
    col = out.color_attributes.new('Color', 'FLOAT_COLOR', 'CORNER')
    fresh_red = Vector(linear(0x5c0b08))
    red, dry = Vector(linear(0x360806)), Vector(linear(0x1c0c09))
    # Hairlines, lips and collars fade into the skin instead of following the edges of triangles.
    blend, near = [Vector((0, 0, 0)) for _ in range(base)], [0] * base
    for i in range(n_soft):
        if soft.s[source[i]] == 0:
            for v in faces[i]:
                blend[v] += looks[i][0]; near[v] += 1
    surface = []
    for p in out.polygons:
        p.use_smooth = True
        if p.index < n_soft:
            s = source[p.index]
            c, layer = looks[p.index]
            p.material_index = soft.s[s] if soft.s[s] != 2 else 0
            if soft.s[s] == 2:
                layer += EMIT
            soaked = sum(wet[v] for v in p.vertices) / 3
            if soaked > .62 and layer < EMIT and not tears:
                layer, p.material_index = INDEX['gore'], 0
        else:
            s = p.index - n_soft
            c, layer = Vector(hard.c[s]), hard.m[s] + (EMIT if hard.s[s] == 2 else 0)
            p.material_index = hard.s[s] if hard.s[s] != 2 else 0
            soaked = 0
        surface.append(layer)
        for li, vi in zip(p.loop_indices, p.vertices):
            k = c.copy()
            if vi < base and layer < EMIT:
                v = verts[vi]
                if near[vi] and p.material_index == 0:
                    k = k.lerp(blend[vi] / near[vi], 1 if v.y > 1.5 else .6)
                grime = max(0, noise.noise(v * 7 + off)) * .5 + max(0, .35 - v.y) * 1.1
                k = k.lerp(Vector(linear(0x2a2018)), min(.6, grime))
                kind = kinds.get(layer)
                if kind == 'skin':  # bruises and dead blood under the skin
                    k = k.lerp(Vector((k.x * .5, k.y * .36, k.z * .46)), min(.75, max(0, noise.noise(v * 8 - off) + noise.noise(v * 23 + off) * .5) * 1.5))
                elif kind in ('cloth', 'leather'):
                    k = k * (.74 + .42 * noise.noise(v * 5 - off) + .2 * noise.noise(v * 17 + off))
                w = wet[vi]
                if tears:
                    k = k.lerp(fresh_red.lerp(red, .5 + .5 * noise.noise(v * 11 + off)), w)
                    w = 0
                k = red.lerp(dry, .5 + .5 * noise.noise(v * 20 + off)) if layer == INDEX['gore'] and soaked > .62 else k.lerp(dry, w)
                k = k * ao[vi]
            col.data[li].color = (*k, 1)
    out.set_sharp_from_angle(angle=math.radians(62))
    tile(out, lambda i: surface[i], lambda i: 0 if i < n_soft else hard.g[i - n_soft])
    info, skin = out.uv_layers['info'], out.uv_layers.new(name='skin')
    for p in out.polygons:
        for li, vi in zip(p.loop_indices, p.vertices):
            if vi < base:
                b, a = np.argsort(one[vi])[-2:]
                share = one[vi, b] / (one[vi, a] + one[vi, b])
            else:
                a = b = hard.b[p.index - n_soft]
                share = 0
            info.data[li].uv = (surface[p.index], float(a + b * 16))
            skin.data[li].uv = (float(share), 0)
    out.color_attributes.active_color = out.color_attributes['Color']
    ob = bpy.data.objects.new(name, out)
    collection.objects.link(ob)
    ob['tris'] = len(out.polygons)
    for j, at in joints.items():
        e = bpy.data.objects.new(f'{name}.joint.{j}', None)
        e.empty_display_size = .04
        e.location = TO_BLENDER @ (Vector(at) * size)
        collection.objects.link(e)
    bpy.data.meshes.remove(me)
    return ob
