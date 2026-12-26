"""A dressed MakeHuman body as distance fields: one for his skin and one for each layer of clothes. See attendant.py."""
import numpy as np
import openvdb
from mathutils import Vector
from mathutils.bvhtree import BVHTree


class Grid:
    """Values on a grid, read smoothly in between."""
    def __init__(self, a, lo, vox):
        self.a, self.lo, self.vox, self.dims = a, lo, vox, np.array(a.shape[:3])

    def __call__(self, p):
        q = (p - self.lo) / self.vox
        i = np.clip(np.floor(q).astype(np.int32), 0, self.dims - 2)
        f = np.clip(q - i, 0, 1)
        x, y, z = i.T
        a, (fx, fy, fz) = self.a, f.T
        if a.ndim == 4:
            fx, fy, fz = fx[:, None], fy[:, None], fz[:, None]
        c = lambda dx, dy: a[x + dx, y + dy, z] * (1 - fz) + a[x + dx, y + dy, z + 1] * fz
        return ((c(0, 0) * (1 - fy) + c(0, 1) * fy) * (1 - fx) + (c(1, 0) * (1 - fy) + c(1, 1) * fy) * fx).astype(np.float32)


def soften(a, times):
    for _ in range(times):
        for ax in range(3):
            pad = [(1, 1) if k == ax else (0, 0) for k in range(a.ndim)]
            b = np.pad(a, pad, 'edge')
            cut = lambda s: b[tuple(s if k == ax else slice(None) for k in range(a.ndim))]
            a = (cut(slice(0, -2)) + cut(slice(1, -1)) * 2 + cut(slice(2, None))) * .25
    return a


def field(co, tri, lo, hi, vox, band, soft=1):
    """How far each spot is from a closed surface. Right near it, and `band` steps at the most."""
    dims = np.ceil((hi - lo) / vox).astype(int)
    grid = openvdb.FloatGrid.createLevelSetFromPolygons((co - lo).astype(np.float64), triangles=tri.astype(np.uint32), transform=openvdb.createLinearTransform(vox), halfWidth=band)
    a = np.full(dims, band * vox, np.float32)
    grid.copyToArray(a)
    return Grid(soften(a, soft), lo, vox)


class Look:
    """What the nearest spot of a layer looks like: its picture, its bumps, which bones move it and where it was on the man."""
    def __init__(self, base, tag, home=None):
        self.tri, self.uv, self.w, self.co, self.home = base[tag + '.tri'], base[tag + '.uv'], base[tag + '.w'], base[tag + '.co'], home
        self.tex, self.bump = base[tag + '.tex'], base.get(tag + '.bump')
        self.tree = BVHTree.FromPolygons([Vector(v) for v in self.co.tolist()], self.tri.tolist())
        P, U = self.co[self.tri], self.uv
        e1, e2, d1, d2 = P[:, 1] - P[:, 0], P[:, 2] - P[:, 0], U[:, 1] - U[:, 0], U[:, 2] - U[:, 0]
        det = d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1]; det = np.where(np.abs(det) < 1e-12, 1e-12, det)[:, None]
        n = lambda v: v / np.maximum(1e-9, np.linalg.norm(v, axis=1, keepdims=True))
        self.T, self.B = n((e1 * d2[:, 1:] - e2 * d1[:, 1:]) / det), n((e2 * d1[:, :1] - e1 * d2[:, :1]) / det)

    def near(self, p):
        find = self.tree.find_nearest
        hits = [find(q) for q in p.tolist()]
        t = np.array([h[2] for h in hits]); s = np.array([tuple(h[0]) for h in hits], np.float32)
        a, b, c = (self.co[self.tri[t, k]] for k in range(3))
        v0, v1, v2 = b - a, c - a, s - a
        d00, d01, d11, d20, d21 = ((x * y).sum(1) for x, y in ((v0, v0), (v0, v1), (v1, v1), (v2, v0), (v2, v1)))
        den = np.maximum(1e-14, d00 * d11 - d01 * d01)
        v, w = (d11 * d20 - d01 * d21) / den, (d00 * d21 - d01 * d20) / den
        return t, np.clip(np.stack([1 - v - w, v, w], 1), 0, 1)

    def color(self, p):
        """Linear colour, a push of the surface from its bump map, and the place on the picture."""
        t, b = self.near(p)
        uv = (self.uv[t] * b[..., None]).sum(1)
        n = self.tex.shape[0]
        x, y = np.clip((uv[:, 0] * n).astype(int), 0, n - 1), np.clip(((1 - uv[:, 1]) * n).astype(int), 0, n - 1)
        c = (self.tex[y, x].astype(np.float32) / 255) ** 2.2
        push = np.zeros_like(c)
        if self.bump is not None:
            m = self.bump.shape[0]
            k = self.bump[np.clip(((1 - uv[:, 1]) * m).astype(int), 0, m - 1), np.clip((uv[:, 0] * m).astype(int), 0, m - 1)].astype(np.float32) / 127.5 - 1
            push = self.T[t] * k[:, :1] + self.B[t] * k[:, 1:2]
        return c, push, uv

    def weights(self, p):
        t, b = self.near(p)
        return (self.w[self.tri[t]] * b[..., None]).sum(1)

    def homes(self, lo, hi, vox=.03, soft=1):
        """For spots all over: where on the man the nearest skin came from."""
        dims = np.ceil((hi - lo) / vox).astype(int) + 1
        p = np.stack(np.meshgrid(*(np.arange(n) for n in dims), indexing='ij'), -1).reshape(-1, 3).astype(np.float32) * vox + lo
        t, b = self.near(p)
        h = (self.home[self.tri[t]] * b[..., None]).sum(1)
        return Grid(soften(h.reshape(*dims, 3).astype(np.float32), soft), lo, vox)
