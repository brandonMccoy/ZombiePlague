"""Lays the pictures of Brandon's hero on one sheet, with room for what split.py added, and paints that.

    blender --background --python art/hero/sheet.py

Needs split.npz. Writes sheet.npz (where each triangle lies on the sheet) and color.webp and relief.webp in art/library/hero/tripo/.
His own pictures are kept as they came, at 15/16 of their size. The strip that frees holds the shirt below the strap and the eyes.
"""
import os, sys
import bpy
import numpy as np
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE)); sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
from split import LIB, ROOT, pixels
import people as P

SIZE, EDGE = 4096, 256; KEEP = (SIZE - EDGE) / SIZE
told = lambda *a: print('SHEET', *a, flush=True)


def islands(f, uv):
    """Numbers the pieces that hang together on a sheet."""
    keys = np.concatenate([f.reshape(-1, 1), np.round(uv.reshape(-1, 2) * 1e5)], 1); _, k = np.unique(keys, axis=0, return_inverse=True); k = k.ravel().reshape(-1, 3); p = np.arange(k.max() + 1)
    while True:
        q = p.copy(); np.minimum.at(q, k.ravel(), np.repeat(p[k].min(1), 3)); q = q[q]
        if (q == p).all(): return np.unique(p[k[:, 0]], return_inverse=True)[1]
        p = q


def flat(p, f):
    """Unfolds a surface, in meters."""
    me = bpy.data.meshes.new('flat'); me.from_pydata(p.tolist(), [], f.tolist()); o = bpy.data.objects.new('flat', me); bpy.context.scene.collection.objects.link(o); bpy.context.view_layer.objects.active = o; o.select_set(True); me.uv_layers.new(name='UVMap')
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=1.1, island_margin=0, scale_to_bounds=False); bpy.ops.object.mode_set(mode='OBJECT')
    uv = np.empty(len(f) * 6, np.float32); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 3, 2).astype(float); bpy.data.objects.remove(o); return uv


def lay(pieces):
    """Lays islands in rows along the strip. Each piece: name, triangles, places, dots to one unit. Returns places in dots from the lower left."""
    todo = []
    for name, f, uv, k in pieces:
        ids = islands(f, uv)
        for i in range(ids.max() + 1):
            m = np.nonzero(ids == i)[0]; q = uv[m] * k; flat_ = q.reshape(-1, 2) - q.reshape(-1, 2).mean(0); best = min(np.linspace(0, np.pi / 2, 31), key=lambda a: np.prod(np.ptp(flat_ @ np.array([[np.cos(a), -np.sin(a)], [np.sin(a), np.cos(a)]]), axis=0)))
            turn = np.array([[np.cos(best), -np.sin(best)], [np.sin(best), np.cos(best)]]); q = q @ turn
            if np.ptp(q[..., 1]) > np.ptp(q[..., 0]): q = np.stack([q[..., 1], -q[..., 0]], -1)
            q = q - q.min((0, 1)); todo.append((np.ptp(q[..., 1]), np.ptp(q[..., 0]), name, m, q))
    todo.sort(key=lambda t: -t[0]); out = {n: np.zeros((len(f), 3, 2)) for n, f, *_ in pieces}; gap = 10; x, y, tall = gap, gap, 0; right = False; big = max(t[0] for t in todo); told('islands', len(todo), 'tallest', round(big), 'of', EDGE - gap * 2)
    shrink = min(1, (EDGE - gap * 2) / big); room = SIZE; rows = []
    for h, w, name, m, q in todo:   # first row that has room; rows run along the bottom, then up the right side
        q, h, w = q * shrink, h * shrink, w * shrink
        for r in rows:
            if r['h'] >= h and r['x'] + w + gap <= r['end']: break
        else:
            for side in (0, 1):
                used = sum(r['h'] + gap for r in rows if r['side'] == side)
                if used + h + gap * 2 <= EDGE: break
            else: raise ValueError('the strip is full')
            r = {'side': side, 'y': used + gap, 'h': h, 'x': gap, 'end': SIZE if side == 0 else SIZE - EDGE}; rows.append(r)
        at = q + (r['x'], r['y']); r['x'] += w + gap
        if r['side'] == 1: at = np.stack([SIZE - at[..., 1], EDGE + at[..., 0]], -1)
        out[name][m] = at
    return out


def draw(place):
    """For every dot of the strip: its triangle and where it is in it."""
    lo, hi = np.floor(place.min(1)).astype(int), np.ceil(place.max(1)).astype(int); T, X, Y, W = [], [], [], []
    for i, (t, a, b) in enumerate(zip(place, lo, hi)):
        x, y = np.meshgrid(np.arange(a[0], b[0] + 1), np.arange(a[1], b[1] + 1)); x, y = x.ravel(), y.ravel(); q = np.stack([x + .5, y + .5], 1) - t[0]; u, v = t[1] - t[0], t[2] - t[0]; det = u[0] * v[1] - u[1] * v[0]
        if abs(det) < 1e-9: continue
        s, r = (q[:, 0] * v[1] - q[:, 1] * v[0]) / det, (u[0] * q[:, 1] - u[1] * q[:, 0]) / det; m = (s > -.02) & (r > -.02) & (s + r < 1.02); T.append(np.full(m.sum(), i)); X.append(x[m]); Y.append(y[m]); W.append(np.stack([1 - s[m] - r[m], s[m], r[m]], 1))
    return np.concatenate(T), np.concatenate(X), np.concatenate(Y), np.concatenate(W)


def look_up(img, uv):
    h, w = img.shape[:2]; x, y = np.clip(uv[:, 0] * w - .5, 0, w - 1.001), np.clip(uv[:, 1] * h - .5, 0, h - 1.001); i, j = x.astype(int), y.astype(int); a, b = (x - i)[:, None], (y - j)[:, None]
    return (img[j, i] * (1 - a) + img[j, i + 1] * a) * (1 - b) + (img[j + 1, i] * (1 - a) + img[j + 1, i + 1] * a) * b


def shrunk(img, n):
    """A picture at a smaller size, each dot the mean of what it covers."""
    for axis in (0, 1):
        m = img.shape[axis]; run = np.concatenate([np.zeros_like(np.take(img, [0], axis), dtype=np.float64), np.cumsum(img, axis, dtype=np.float64)], axis); at = np.linspace(0, m, n + 1); i = np.minimum(at.astype(int), m - 1); t = (at - i).reshape((-1, 1, 1) if axis == 0 else (1, -1, 1))
        edge = np.take(run, i, axis) * (1 - t) + np.take(run, i + 1, axis) * t; img = (np.diff(edge, axis=axis) * n / m).astype(np.float32)
    return img


def main():
    d = np.load(os.path.join(LIB, 'split.npz')); names = [k[:-2] for k in d.files if k.endswith('.f')]; g = {n: (d[n + '.p'], d[n + '.f'], d[n + '.uv'], str(d[n + '.kind'])) for n in names}
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=os.path.join(LIB, 'model.glb')); get = lambda s: pixels(next(i for i in bpy.data.images if s in i.name)); base, bump, rm = get('basecolor')[..., :3], get('normal')[..., :3], get('_rm')[..., :3]
    old = [pixels(bpy.data.images.load(os.path.join(ROOT, 'hero-hand-made', f))) for f in ('color.webp', 'relief.webp')]
    color, relief = np.zeros((SIZE, SIZE, 4), np.float32), np.zeros((SIZE, SIZE, 3), np.float32); color[..., 3] = 1; color[..., :3] = .1; relief[...] = (.5, .5, .55); n = SIZE - EDGE
    color[EDGE:, :n, :3] = shrunk(base, n); b = shrunk(bump, n) * 2 - 1; b /= np.maximum(np.linalg.norm(b, axis=2, keepdims=True), 1e-6)   # the game deepens every relief by 1.3
    relief[EDGE:, :n] = np.stack([b[..., 0] * .5 / 1.3 + .5, .5 - b[..., 1] * .5 / 1.3, shrunk(rm, n)[..., 1]], -1)
    metal = rm[..., 2]; told('metal at most', metal.max(), 'above .5:', (metal > .5).mean().round(4))
    pieces = [(k, g[k][1], flat(g[k][0], g[k][1]), None) for k in ('shirt', 'face')]
    for i, (k, f, uv, _) in enumerate(pieces):   # so many dots to the meter
        p = g[k][0]; real = np.linalg.norm(np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]]), axis=1).sum(); e1, e2 = uv[:, 1] - uv[:, 0], uv[:, 2] - uv[:, 0]; pieces[i] = (k, f, uv, {'shirt': 1500, 'face': 2200}[k] * np.sqrt(real / np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]).sum()))
    pieces += [(k, g[k][1], g[k][2], SIZE * s) for k, s in (('lids', .62), ('eyes', .8), ('brows', .8), ('lashes', .5))]
    place = lay(pieces); out = {}
    # What was the skin like around the glasses, and the shirt beside the strap?
    P_, F, UV = d['given_p'], d['given_f'], d['given_uv']; sample = lambda img, tri, w: look_up(img, (UV[tri] * w[..., None]).sum(1)); at = P_[F].mean(1); c = look_up(base, UV.mean(1)); warm = (c[:, 0] > .75) & (c[:, 0] - c[:, 2] > .15) & (c[:, 1] > .5) & ~d['hole'] & (at[:, 2] > 1.58) & (at[:, 2] < 1.76) & (at[:, 1] < 0); skin, skin_c = at[warm], c[warm]
    def around(p, wide=.012): return np.concatenate([(lambda w: (w[..., None] * skin_c[None]).sum(1) / w.sum(1, keepdims=True))(np.exp(-((q[:, None] - skin[None]) ** 2).sum(2) / wide ** 2 / 2) + 1e-12) for q in np.array_split(p, max(1, len(p) // 4000))])
    free = np.nonzero(~d['strap'] & ~((P_[F].mean(1)[:, 2] < 1.02) & (c.max(1) < .55)))[0]   # not the shadow below the holster
    tree = BVHTree.FromPolygons(P_.tolist(), F[free].tolist()); full = np.zeros((SIZE, SIZE), bool); full[EDGE:, :n] = True
    for k, f, uv, _ in pieces:
        p = g[k][0]; T, X, Y, w = draw(place[k]); X, Y = np.clip(X, 0, SIZE - 1), np.clip(Y, 0, SIZE - 1); at = (p[f][T] * w[..., None]).sum(1); full[Y, X] = True; out[k] = place[k] / SIZE
        if k == 'face': color[Y, X, :3] = around(at); relief[Y, X] = (.5, .5, .62)
        elif k == 'shirt':
            # The plaid is carried on sideways: each spot shows what lies beside the strap at the same height.
            q = p[f]; nn = np.zeros_like(p); nc = np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]); [np.add.at(nn, f[:, j], nc) for j in range(3)]; side = np.cross(nn, (0, 0, 1)); side /= np.maximum(np.linalg.norm(side, axis=1, keepdims=True), 1e-9); near = np.zeros((len(p), 3)); whole = BVHTree.FromPolygons(P_.tolist(), F.tolist()); ok = ~d['strap']
            for i, v in enumerate(p):
                for step in np.arange(.02, .3, .005):
                    if tree.find_nearest(v + side[i] * step)[3] < .007 and tree.find_nearest(v + side[i] * (step + .02))[3] < .012: break
                near[i] = side[i] * (step + .03)
            e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]); e = np.concatenate([e, e[:, ::-1]]); many = np.bincount(e[:, 0], minlength=len(p))[:, None]
            for _ in range(80): s = np.zeros_like(near); np.add.at(s, e[:, 0], near[e[:, 1]]); near = near * .4 + s / many * .6
            to = at + (near[f][T] * w[..., None]).sum(1); tri, ww = np.zeros(len(to), int), np.zeros((len(to), 3))
            for i, v in enumerate(to):
                hit, _, j, _ = tree.find_nearest(v); t = P_[F[free[j]]]; a, b_, h = t[1] - t[0], t[2] - t[0], np.array(hit) - t[0]; aa, ab, bb, ha, hb = a @ a, a @ b_, b_ @ b_, h @ a, h @ b_; det = max(aa * bb - ab * ab, 1e-18); y, z = (bb * ha - ab * hb) / det, (aa * hb - ab * ha) / det; tri[i] = free[j]; ww[i] = np.clip((1 - y - z, y, z), 0, 1)
            color[Y, X, :3] = sample(base, tri, ww); relief[Y, X] = (.5, .5, .85)
        else:
            src = (g[k][2][T] * w[..., None]).sum(1); a = look_up(old[0], src); r = look_up(old[1], src)[:, :3]
            if k == 'lids': tone = np.median(a[:, :3], 0); a[:, :3] = around(at) * np.clip(a[:, :3].mean(1, keepdims=True) / tone.mean(), .35, 1.05) ** 1.15; a[:, 3] = 1
            color[Y, X] = a; relief[Y, X] = r
        told(k, len(X), 'dots')
    for _ in range(5):
        for ax, by in ((0, 1), (0, -1), (1, 1), (1, -1)):
            e = ~full & np.roll(full, by, ax); color[e], relief[e] = np.roll(color, by, ax)[e], np.roll(relief, by, ax)[e]; full |= e
    # A dot of dark leather for whatever nobody sees, in the corner.
    color[-0 + 0:8, SIZE - 8:, :3] = (.09, .09, .10); color[0:8, SIZE - 8:, 3] = 1; relief[0:8, SIZE - 8:] = (.5, .5, .5); spot = np.array([(SIZE - 4) / SIZE, 4 / SIZE])
    for k in ('body', 'band', 'shades'): uv = g[k][2]; out[k] = np.where(uv < -.5, spot, uv * KEEP + (0, EDGE / SIZE))
    # The lenses let a little through.
    p, f, uv, _ = g['shades']; q = p[f]; way = np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]); way /= np.linalg.norm(way, axis=1, keepdims=True); m = q.mean(1); lens = (np.abs(way[:, 1]) > .8) & (np.abs(m[:, 0]) > .013) & (np.abs(m[:, 0]) < .068) & (m[:, 2] > 1.648) & (m[:, 2] < 1.694) & (uv[:, 0, 0] > -.5)
    _, X, Y, _ = draw(out['shades'][lens] * SIZE); color[Y, X, 3] = .88; told('lens', lens.sum(), 'triangles')
    np.savez(os.path.join(LIB, 'sheet.npz'), lens=lens, **out)
    for file, px in (('color', color), ('relief', relief)): told(file, P.save(os.path.join(LIB, file + '.webp'), px[::-1], 96) // 1024, 'KB')


if __name__ == '__main__': main()
