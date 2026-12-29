"""Opens the closed skins of Tripo3D: slits, holes, stumps, and the raw flesh inside them. For art/tripo_glutton.py, art/tripo_hauler.py and art/tripo_anchor.py."""
import math
import bpy, bmesh
import numpy as np
from mathutils import Vector
from mathutils.kdtree import KDTree

from dog import cloud, noise
from tripo import step, told

SHARE = 7 / 8   # How much of the pictures is left to the skin. The strip beside it shows raw flesh.


def fewer(a, n):
    """A picture drawn smaller."""
    x = (np.arange(n) + .5) * len(a) / n - .5; i = np.clip(np.floor(x).astype(int), 0, len(a) - 2); t = (x - i).astype(np.float32); a = a[i] * (1 - t)[:, None, None] + a[i + 1] * t[:, None, None]; return a[:, i] * (1 - t)[None, :, None] + a[:, i + 1] * t[None, :, None]


def flesh(wide, tall):
    """Raw meat with fat in it, and how it is raised: colours as the pictures have them, 0 to 1."""
    y, x = np.meshgrid(np.arange(tall) / wide, np.arange(wide) / wide, indexing='ij'); q = np.stack([x * 5, y * 5, np.full_like(x, 3.3)], -1).reshape(-1, 3).astype(np.float32)
    out, high = [], []
    for part in np.array_split(q, 24):
        big, small, tiny = cloud(part * .55 + 4), cloud(part * 1.7), cloud(part * 6 + 9); cord = np.abs(noise(part * np.array([2.6, .7, 1], np.float32) + (small * 1.5)[:, None]) - .5) * 2; h = .45 * (1 - cord) + .35 * small + .2 * tiny
        c = np.stack([.40 + .30 * (small - .5), .045 + .05 * small, .035 + .04 * small], 1) * (.45 + .75 * h)[:, None]; fat = step(.60, .68, big * .75 + tiny * .25)[:, None]; dark = step(.44, .34, big)[:, None]
        c = c * (1 - fat) + np.array([.62, .44, .25]) * (.55 + .5 * tiny[:, None]) * fat; c = c * (1 - .72 * dark); out.append(c); high.append(h)
    return (np.clip(np.concatenate(out), 0, 1) ** (1 / 1.5)).reshape(tall, wide, 3).astype(np.float32), np.concatenate(high).reshape(tall, wide)


def roomy(pictures, uv):
    """Makes room for raw flesh beside the skin on every picture."""
    base, bump, rm = pictures; n = len(base); k = int(n * SHARE); meat, h = flesh((n - k) // 2, n // 2); up = lambda a: a.repeat(2, 0).repeat(2, 1); gy, gx = np.gradient(h); s = 26 * len(h) / 2048 * 1.4
    meat = meat * (1 - .93 * step(.55, .88, np.linspace(0, 1, meat.shape[1], dtype=np.float32)))[None, :, None]   # Dark at the bottom of a hole.
    b = np.stack([-gx * s, -gy * s, np.ones_like(h)], -1); b /= np.linalg.norm(b, axis=2, keepdims=True); out = []
    for a, side, rest in ((base, meat, .2), (bump, b * .5 + .5, .5), (rm, np.stack([np.zeros_like(h), .20 + .25 * h, np.zeros_like(h)], -1), .5)):
        o = np.full((n, n, 3), rest, np.float32); small = fewer(a, k); o[:k, :k] = small; o[k:, :k] = small[-1:]; o[:, k:] = up(side); o[:, k:k + 4] = up(side)[:, :4]; out.append(o)
    return tuple(out), uv * SHARE


def raw(round_, deep):
    """Where on the pictures the flesh lies that is `round_` (0 to 1) round a wound and `deep` (0 to 1) inside it."""
    return np.array([SHARE + (1 - SHARE) * (.08 + .84 * deep), .02 + .96 * round_])


def mesh(p, f, uv):
    m = bpy.data.meshes.new('m'); m.from_pydata(p.tolist(), [], f.tolist()); m.uv_layers.new(name='UVMap').data.foreach_set('uv', uv.astype(np.float32).ravel()); b = bmesh.new(); b.from_mesh(m); bpy.data.meshes.remove(m); return b


def arrays(b):
    bmesh.ops.triangulate(b, faces=[f for f in b.faces if len(f.verts) > 3]); b.verts.index_update(); lay = b.loops.layers.uv.active
    p = np.array([v.co[:] for v in b.verts]); f = np.array([[v.index for v in t.verts] for t in b.faces]); uv = np.array([[l[lay].uv[:] for l in t.loops] for t in b.faces]); b.free(); return p, f, uv


def finer(p, f, uv, where, cuts=1):
    """Splits the triangles for whose middle `where` holds."""
    b = mesh(p, f, uv); b.faces.ensure_lookup_table(); own = where(p[f].mean(1)); edges = {e for i in np.nonzero(own)[0] for e in b.faces[int(i)].edges}
    bmesh.ops.subdivide_edges(b, edges=list(edges), cuts=cuts, use_grid_fill=True); return arrays(b)


def slit(p, f, uv, where, z, half):
    """Cuts the skin open along the height `z`, `half` as wide to each side, among the triangles for whose middle `where` holds."""
    b = mesh(p, f, uv); b.faces.ensure_lookup_table(); own = where(p[f].mean(1)); faces = [b.faces[int(i)] for i in np.nonzero(own)[0]]; geom = list({*faces, *(e for t in faces for e in t.edges), *(v for t in faces for v in t.verts)})
    cut = bmesh.ops.bisect_plane(b, geom=geom, dist=1e-6, plane_co=(0, 0, z), plane_no=(0, 0, 1))['geom_cut']; edges = [e for e in cut if isinstance(e, bmesh.types.BMEdge) and all(abs(v.co.x) <= half for v in e.verts)]
    bmesh.ops.split_edges(b, edges=edges); told('slit of', len(edges), 'edges'); return arrays(b)


def loops(f, least=3):
    """The rims of all holes, each in the order in which new triangles want to run."""
    e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]).tolist(); have = set(map(tuple, e)); after = {}
    for a, b in have:
        if (b, a) not in have: after.setdefault(b, []).append(a)
    out = []
    while after:
        first = next(iter(after)); loop, now = [], first
        while now in after:
            loop.append(now); to = after[now].pop()
            if not after[now]: del after[now]
            now = to
            if now == first: break
        if len(loop) >= least: out.append(loop)
    return out


def fill(p, f, uv, w, loop, ring, rings, deep=1.):
    """Lines a hole with raw flesh. `ring(t, rim)` tells where the rim lies `t` (0 to 1) of the way in; the last ring closes to a point. `deep` is how dark it gets there."""
    rim = p[loop]; n = len(loop); far = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(np.concatenate([rim, rim[:1]]), axis=0), axis=1))]); far /= far[-1]
    P, W, F, U = [p], [w], [f], [uv]; before = np.array(loop); k = len(p); mean = w[loop].mean(0)
    for r in range(1, rings + 1):
        t = r / rings
        if r == rings: P.append(ring(1., rim).mean(0)[None]); W.append(mean[None]); now = np.full(n, k); k += 1
        else: P.append(ring(t, rim)); W.append(w[loop] * (1 - t) + mean * t); now = np.arange(k, k + n); k += n
        for i in range(n):
            j = (i + 1) % n; a, b, c, d = raw(far[i], (r - 1) / rings * deep), raw(far[i + 1], (r - 1) / rings * deep), raw(far[i + 1], t * deep), raw(far[i], t * deep); F.append(np.array([[before[i], before[j], now[j]]])); U.append(np.array([[a, b, c]]))
            if r < rings: F.append(np.array([[before[i], now[j], now[i]]])); U.append(np.array([[a, c, d]]))
        before = now
    return np.concatenate(P), np.concatenate(F), np.concatenate(U), np.concatenate(W)


def carried(p, w, q):
    """The weights of `p` for the corners `q` of the same skin."""
    kd = KDTree(len(p)); [kd.insert(v, i) for i, v in enumerate(p)]; kd.balance(); out = np.zeros((len(q), w.shape[1]))
    for i, v in enumerate(q): near = kd.find_n(v, 3); k = np.array([1 / (d + 1e-6) for _, _, d in near]); out[i] = (w[[j for _, j, _ in near]] * (k / k.sum())[:, None]).sum(0)
    return out


def below(p, f, z):
    """Which corners belong to triangles under the height `z`. Tells the two lips of a slit apart."""
    m = p[f].mean(1)[:, 2]; s, n = np.zeros(len(p)), np.zeros(len(p)); [(np.add.at(s, f[:, j], m), np.add.at(n, f[:, j], 1)) for j in range(3)]; return s / np.maximum(n, 1) < z


def split(p, f, uv, where, co, no):
    """Lets the edges of the triangles for whose middle `where` holds run along a plane, without opening it."""
    b = mesh(p, f, uv); b.faces.ensure_lookup_table(); own = where(p[f].mean(1)); faces = [b.faces[int(i)] for i in np.nonzero(own)[0]]; geom = list({*faces, *(e for t in faces for e in t.edges), *(v for t in faces for v in t.verts)})
    bmesh.ops.bisect_plane(b, geom=geom, dist=1e-6, plane_co=tuple(co), plane_no=tuple(no)); return arrays(b)


def along(q, line):
    """How far the spots `q` are from a line through several points."""
    out = np.full(len(q), 9.)
    for a, b in zip(line, line[1:]): t = np.clip((q - a) @ (b - a) / ((b - a) @ (b - a)), 0, 1); out = np.minimum(out, np.linalg.norm(q - a - t[:, None] * (b - a), axis=1))
    return out


def flood(f, ok, start):
    """The triangles joined to `start` through others for which `ok` holds."""
    edge = {}
    for t in np.nonzero(ok)[0]:
        a, b, c = f[t].tolist(); [edge.setdefault((min(i, j), max(i, j)), []).append(int(t)) for i, j in ((a, b), (b, c), (c, a))]
    out = np.zeros(len(f), bool); out[start] = True; todo = [int(start)]
    while todo:
        a, b, c = f[todo.pop()].tolist()
        for i, j in ((a, b), (b, c), (c, a)):
            for t in edge.get((min(i, j), max(i, j)), ()):
                if not out[t]: out[t] = True; todo.append(t)
    return out


def alone(f, *more):
    """The corners these triangles use, and the triangles in terms of those."""
    used, back = np.unique(f, return_inverse=True); return used, back.reshape(-1, 3)
