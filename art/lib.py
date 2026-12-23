"""Modelling helpers. Everything is written in game axes: x right, y up, z forward, in metres."""
import math, random
import bpy, bmesh
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

SLOTS = ('paint', 'tint', 'glow')  # tint is multiplied by a colour the game picks
TO_BLENDER = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0)))
rnd = random.Random(7)


def linear(hexa):
    out = []
    for s in (16, 8, 0):
        c = ((hexa >> s) & 255) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return tuple(out)


def rot(rx=0, ry=0, rz=0):
    """Degrees, in the same order as a three.js Euler."""
    r = math.radians
    return Matrix.Rotation(r(rx), 3, 'X') @ Matrix.Rotation(r(ry), 3, 'Y') @ Matrix.Rotation(r(rz), 3, 'Z')


class Part:
    """One mesh in the making. `pivot` becomes the object's origin."""

    def __init__(self, pivot=(0, 0, 0), pose=None):
        self.pivot, self.pose = Vector(pivot), pose
        self.v, self.f, self.c, self.s = [], [], [], []
        self.flip = 1     # -1 mirrors x
        self.slot = 'paint'

    def _add(self, bm, color, at=(0, 0, 0), r=(0, 0, 0), slot=None, var=0.0):
        m, at, n = rot(*r), Vector(at), len(self.v)
        bm.verts.index_update()
        for v in bm.verts:
            p = m @ v.co + at
            self.v.append(Vector((p.x * self.flip, p.y, p.z)))
        base = linear(color)
        for f in bm.faces:
            idx = [n + v.index for v in f.verts]
            self.f.append(idx if self.flip > 0 else idx[::-1])
            k = 1 + rnd.uniform(-var, var)
            self.c.append(tuple(min(1, b * k) for b in base))
            self.s.append(SLOTS.index(slot or self.slot))
        bm.free()
        return self

    def box(self, w, h, d, x, y, z, color, r=(0, 0, 0), taper=1, bevel=0.015, shift=(0, 0), **kw):
        """`taper` scales the top face (or a pair for x and z), `shift` slides it."""
        tx, tz = taper if isinstance(taper, tuple) else (taper, taper)
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1)
        for v in bm.verts:
            top = v.co.y > 0
            v.co = Vector((v.co.x * w * (tx if top else 1) + (shift[0] if top else 0), v.co.y * h,
                           v.co.z * d * (tz if top else 1) + (shift[1] if top else 0)))
        if bevel:
            bmesh.ops.bevel(bm, geom=list(bm.edges), offset=min(bevel, min(w, h, d) * 0.3), segments=1, affect='EDGES', profile=0.5)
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

    def prism(self, outline, depth, color, at=(0, 0, 0), r=(0, 0, 0), bevel=0.0, inset=None, **kw):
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
            bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=1, affect='EDGES', profile=0.5)
        return self._add(bm, color, at, r, **kw)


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
                for d in RAYS:
                    loc, _, _, dist = tree.ray_cast(o, q @ d, reach)
                    if loc is not None:
                        hit += (1 - dist / reach) ** 0.5
                seen[key] = 1 - strength * min(1, hit / len(RAYS) * 1.25)
            k, c = seen[key], colors[li].color
            # Shadows lean slightly blue, which keeps them from looking dirty.
            colors[li].color = (c[0] * k, c[1] * k ** 0.96, c[2] * k ** 0.88, 1)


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
