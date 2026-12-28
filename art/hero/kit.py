"""Tools for gear.py: leather straps that lie on the body, turned metal, tubes and blocks."""
import math, os, sys
import bpy, bmesh
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

V = Vector


def thing(name, look, verts, faces, bevel=0, segs=2, uv=None):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in verts], [], faces)
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    if uv is not None:
        l = me.uv_layers.new(name='fabric').data
        for p in me.polygons:
            for li in p.loop_indices: l[li].uv = uv[me.loops[li].vertex_index]
    me.materials.append(bpy.data.materials.get(look) or bpy.data.materials.new(look))
    outward(o)
    if bevel: polish(o, bevel, segs)
    for p in me.polygons: p.use_smooth = True
    return o


def outward(o):
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free()


def apply(o):
    dep = bpy.context.evaluated_depsgraph_get(); dep.update()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dep)); o.modifiers.clear(); o.data = me
    for p in me.polygons: p.use_smooth = True
    return o


def polish(o, width, segs=2, angle=35):
    b = o.modifiers.new('b', 'BEVEL'); b.width, b.segments, b.limit_method, b.angle_limit = width, segs, 'ANGLE', math.radians(angle)
    return apply(o)


def block(name, look, size, at=Matrix(), bevel=.002, segs=2):
    x, y, z = [s / 2 for s in size]
    vs = [at @ V((a * x, b * y, c * z)) for a in (-1, 1) for b in (-1, 1) for c in (-1, 1)]
    return thing(name, look, vs, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], bevel, segs)


def turned(name, look, rows, at=Matrix(), n=16):
    """Rows of (radius, height) turned about z."""
    vs = [at @ V((math.cos(math.tau * i / n) * r, math.sin(math.tau * i / n) * r, h)) for r, h in rows for i in range(n)]
    fs = [(a * n + i, a * n + (i + 1) % n, a * n + n + (i + 1) % n, a * n + n + i) for a in range(len(rows) - 1) for i in range(n)]
    return thing(name, look, vs, fs + [tuple(range(n))[::-1], tuple(range((len(rows) - 1) * n, len(rows) * n))])


def tube(name, look, path, r, n=8, closed=False):
    path = [V(p) for p in path]; vs, fs, m = [], [], len(path); side = None
    for i, p in enumerate(path):
        d = (path[(i + 1) % m if closed else min(i + 1, m - 1)] - path[i - 1 if closed else max(i - 1, 0)]).normalized()
        side = side or d.orthogonal(); side = (side - d * side.dot(d)).normalized(); up = d.cross(side)
        vs += [p + (side * math.cos(math.tau * k / n) + up * math.sin(math.tau * k / n)) * r for k in range(n)]
    for i in range(m if closed else m - 1): fs += [(i * n + k, i * n + (k + 1) % n, (i + 1) % m * n + (k + 1) % n, (i + 1) % m * n + k) for k in range(n)]
    return thing(name, look, vs, fs + ([] if closed else [tuple(range(n))[::-1], tuple(range((m - 1) * n, m * n))]))


def smooth(points, n, closed=False):
    """A curve through points, evenly divided."""
    p = np.array([tuple(q) for q in points], float); m = len(p); out = []
    for i in range(m if closed else m - 1):
        a, b, c, d = (p[(i + k) % m] if closed else p[min(max(i + k, 0), m - 1)] for k in (-1, 0, 1, 2))
        for t in np.arange(20) / 20: out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    if not closed: out.append(p[-1])
    out = np.array(out); q = np.r_[out, out[:1]] if closed else out
    far = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]
    at = np.linspace(0, far[-1], n + 1)[:-1] if closed else np.linspace(0, far[-1], n)
    return np.stack([np.interp(at, far, q[:, i]) for i in range(q.shape[1])], 1)


def tree_of(names):
    vs, fs = [], []
    for n in names:
        me = bpy.data.objects[n].data; k = len(vs); vs += [v.co.copy() for v in me.vertices]; fs += [tuple(i + k for i in p.vertices) for p in me.polygons]
    return BVHTree.FromPolygons(vs, fs)


def hull_ring(tree, spot, a, b, n, gap):
    """What a belt pulled tight in the plane of a and b through `spot` runs along, as n points from the direction a on."""
    hits = []
    for i in range(240):
        t = math.tau * i / 240; d = a * math.cos(t) + b * math.sin(t); h = tree.ray_cast(spot + d * .6, -d, .6)[0]
        if h: h = h + d * gap; hits.append(((h - spot).dot(a), (h - spot).dot(b)))
    pts = sorted(set(hits)); cross = lambda o, p, q: (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]); half = []
    for seq in (pts, pts[::-1]):
        h = []
        for p in seq:
            while len(h) > 1 and cross(h[-2], h[-1], p) <= 0: h.pop()
            h.append(p)
        half += h[:-1]
    q = np.array(half); q = np.r_[q, q[:1]]; far = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]
    at = np.linspace(0, far[-1], 720)[:-1]; q = np.stack([np.interp(at, far, q[:, i]) for i in (0, 1)], 1)
    for _ in range(14): q = (np.roll(q, 1, 0) + q * 2 + np.roll(q, -1, 0)) / 4
    ang = np.arctan2(q[:, 1], q[:, 0]) % math.tau; o = np.argsort(ang); q, ang = q[o], ang[o]
    want = np.arange(n) / n * math.tau
    return [spot + a * x + b * y for x, y in np.stack([np.interp(want, ang, q[:, i], period=math.tau) for i in (0, 1)], 1)]


class Strap:
    """A flat belt around the body: `at(s, across, out)` is a spot s metres along it, `across` from its middle and `out` from its back side."""
    def __init__(self, tree, spot, a, b, width, gap, n=180):
        w = a.cross(b).normalized(); close = lambda r: np.r_[np.array([tuple(p) for p in r]), [tuple(r[0])]]
        self.R = [close(hull_ring(tree, spot + w * width * x, a, b, n, gap)) for x in (-.5, 0, .5)]
        self.s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(self.R[1], axis=0), axis=1))]; self.length = float(self.s[-1])

    def on(self, r, s): return V([np.interp(s % self.length, self.s, self.R[r][:, i]) for i in range(3)])

    def frame(self, s):
        e = .004; along = (self.on(1, s + e) - self.on(1, s - e)).normalized()
        wide = self.on(2, s) - self.on(0, s); wide = (wide - along * wide.dot(along)).normalized()
        return self.on(1, s), along, wide, along.cross(wide).normalized() * self.flip

    flip = 1

    def at(self, s, across=0, out=0):
        m, _, w, o = self.frame(s); return m + w * across + o * out

    def matrix(self, s, across=0, out=0):
        m, a, w, o = self.frame(s); p = m + w * across + o * out
        return Matrix(((a.x, w.x, o.x, p.x), (a.y, w.y, o.y, p.y), (a.z, w.z, o.z, p.z), (0, 0, 0, 1)))

    def nearest(self, spot): return float(self.s[int(np.linalg.norm(self.R[1][:-1] - np.array(spot), axis=1).argmin())])

    def band(self, name, look, s0, s1, half, thick, base=0, n=None, ends=0, bevel=.0009, cols=3):
        """A length of leather from s0 to s1. `ends` rounds them, `half` may be a function of 0 to 1."""
        n = n or max(2, int((s1 - s0) / .009)); h = half if callable(half) else lambda t: half; vs, uv = [], []
        ts = np.linspace(0, 1, n + 1)
        if ends: e = ends / (s1 - s0); extra = np.array([0, .04, .15, .35, .65, 1]) * e; ts = np.unique(np.r_[extra, 1 - extra, ts[(ts > e * 1.2) & (ts < 1 - e * 1.2)]])
        n = len(ts) - 1
        for t in ts:
            s = s0 + (s1 - s0) * t; far = min(t, 1 - t) * (s1 - s0); w = h(t) * (1 if not ends or far > ends else .35 + .65 * math.sqrt(max(0, 1 - (1 - far / ends) ** 2)))
            for up in (0, 1):
                for c in range(cols): x = (c / (cols - 1) * 2 - 1) * w; vs.append(self.at(s, x, base + up * thick)); uv.append((s, x))
        k, fs = cols * 2, []
        for i in range(n):
            a, b = i * k, i * k + k
            for c in range(cols - 1): fs += [(a + c, b + c, b + c + 1, a + c + 1), (a + cols + c, a + cols + c + 1, b + cols + c + 1, b + cols + c)]
            fs += [(a, a + cols, b + cols, b), (a + cols - 1, b + cols - 1, b + 2 * cols - 1, a + 2 * cols - 1)]
        for a in (0, n * k): fs.append(tuple(range(a, a + cols)) + tuple(range(a + 2 * cols - 1, a + cols - 1, -1)))
        return thing(name, look, vs, fs, bevel, 1, uv=uv)


def buckle(name, look, m, w, h, r, corner=.006, prong=True):
    """A wire frame with round corners, w along the belt and h across."""
    pts = []
    for cx, cy, a0 in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
        for k in range(5): t = math.radians(a0 + 22.5 * k); pts.append((cx * (w / 2 - corner) + math.cos(t) * corner, cy * (h / 2 - corner) + math.sin(t) * corner, 0))
    tube(name, look, [m @ V(p) for p in pts], r, 8, True)
    if prong: tube(name + '.prong', look, [m @ V(p) for p in ((w * .5, 0, .001), (w * .3, 0, .0045), (-w * .2, 0, .005), (-w * .52, 0, .0035))], r * .75, 8)


def join(parts, name):
    bpy.ops.object.select_all(action='DESELECT')
    for p in parts: p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]; bpy.ops.object.join(); parts[0].name = parts[0].data.name = name; return parts[0]
