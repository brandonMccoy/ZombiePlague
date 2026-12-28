"""Takes Brandon's own hero apart: the man, his bandolier and his sunglasses, each whole.

    blender --background --python art/hero/split.py

Brandon made the hero in Tripo3D (art/library/hero/tripo/model.glb). It came as one closed skin with the sunglasses and the bandolier melted into
it, nothing behind either of them, and no skeleton. This finds both by their colour and creases, cuts them out, gives them undersides, closes
the shirt below the strap and puts a face with real eyes behind the lenses. The eyes, lids and brows are those of the hand-made hero in
art/library/hero-hand-made. Writes art/library/hero/tripo/split.npz, which fit.py reads.
"""
import os
import bpy
import numpy as np
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'library')
LIB = os.path.join(ROOT, 'hero', 'tripo')
TALL = 1.817     # the hero's height in the game, up to the top of his hair
told = lambda *a: print('SPLIT', *a, flush=True)


def read(mesh):
    n = len(mesh.polygons); f = np.empty(n * 3, np.int32); mesh.loops.foreach_get('vertex_index', f); co = np.empty(len(mesh.vertices) * 3, np.float32); mesh.vertices.foreach_get('co', co)
    uv = np.empty(n * 6, np.float32); mesh.uv_layers[0].data.foreach_get('uv', uv); return co.reshape(-1, 3).astype(float), f.reshape(-1, 3), uv.reshape(-1, 3, 2).astype(float)


def pixels(img):
    a = np.empty(img.size[0] * img.size[1] * 4, np.float32); img.pixels.foreach_get(a); return a.reshape(img.size[1], img.size[0], 4)


class Net:
    """The triangles and who touches whom."""
    def __init__(self, p, f):
        self.p, self.f, self.n = p, f, len(p); self.at = p[f].mean(1); c = np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]]); self.area = np.linalg.norm(c, axis=1) / 2; self.way = c / np.maximum(self.area[:, None] * 2, 1e-14)
        e = np.sort(np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]), 1); key = e[:, 0].astype(np.int64) * self.n + e[:, 1]; o = np.argsort(key, kind='stable'); of = np.tile(np.arange(len(f)), 3)[o]; k = key[o]; s = np.nonzero(k[1:] == k[:-1])[0]
        self.a, self.b = of[s], of[s + 1]; long = np.linalg.norm(p[e[o][s, 0]] - p[e[o][s, 1]], axis=1); hollow = (self.way[self.b] * (self.at[self.a] - self.at[self.b])).sum(1) > 0
        bend = np.arccos(np.clip((self.way[self.a] * self.way[self.b]).sum(1), -1, 1)); self.cost = long * np.where(hollow, np.exp(-bend * 3), 1)   # cutting along a crease is cheap

    def grow(self, m, k=1):
        for _ in range(k): v = np.zeros(self.n, bool); v[self.f[m].ravel()] = True; m = v[self.f].any(1)
        return m

    def shrink(self, m, k=1): return ~self.grow(~m, k)

    def joined(self, m, seed):
        """What of m hangs together with a seed."""
        p, f = np.arange(self.n), self.f[m]
        while True:
            q = p.copy(); np.minimum.at(q, f.ravel(), np.repeat(p[f].min(1), 3)); q = q[q]
            if (q == p).all(): break
            p = q
        return m & np.isin(p[self.f[:, 0]], np.unique(p[self.f[m & seed].ravel()]))

    def smooth(self, m, rounds=6):
        for r in range(rounds):
            c = np.zeros(len(self.f)); np.add.at(c, self.a, m[self.b]); np.add.at(c, self.b, m[self.a]); hi, lo = (2, 1) if r % 2 == 0 else (3, 0); m = np.where(c >= hi, True, np.where(c <= lo, False, m))
        return m

    def tidy(self, m, like, much, rounds=12, bar=None):
        """Moves the edge of a cut into the nearest crease."""
        m = m.copy(); free = self.grow(m, 2) & ~self.shrink(m, 3)
        if bar is not None: free &= ~bar
        for r in range(rounds):
            g = np.zeros(len(self.f)); np.add.at(g, self.a, self.cost * np.where(m[self.b], 1, -1)); np.add.at(g, self.b, self.cost * np.where(m[self.a], 1, -1)); want = (g + much * like * self.area) > 0; turn = free & (want != m) & ((np.arange(len(m)) + r) % 2 == 0); m[turn] = want[turn]
        return m


def inside(x, z, poly):
    r = np.zeros(len(x), bool)
    for (x0, z0), (x1, z1) in zip(poly, poly[1:] + poly[:1]): r ^= ((z0 > z) != (z1 > z)) & (x < (x1 - x0) * (z - z0) / (z1 - z0 + 1e-12) + x0)
    return r


def find(net, c):
    """Which triangles are the bandolier, and which the sunglasses."""
    x, y, z = net.at.T; most = c.max(1); sat = (most - c.min(1)) / np.maximum(most, 1e-3)
    seed = (y < -.06) & (z > 1.68) & (most < .2); g = (z > 1.62) & (z < 1.727) & (np.abs(x) < .095) & (y < .05) & (((most < .33) & (sat < .75)) | ((sat < .24) & (z < 1.70) & (y < -.05)))
    g = net.joined(g, seed); g = net.shrink(net.grow(g, 2), 2) & (z < 1.727); g = net.joined(net.smooth(g), seed); g = net.joined(net.tidy(g, np.where((most < .36) | (sat < .24), 1., -1.), 150), seed); g = ~net.joined(~g, z < .5)
    def off(p, q): p, q = np.array(p), np.array(q); t = (q - p) / np.linalg.norm(q - p); return np.abs((x - p[0]) * t[1] - (z - p[1]) * t[0])
    ahead, behind = off((.1265, 1.528), (-.137, 1.127)), off((.108, 1.504), (-.159, 1.111)); far = np.where(z > 1.5, np.minimum(ahead, behind), np.where(y < 0, ahead, behind)); dark = (most < .36) & (sat < .32) & (np.abs(x) < .30)
    up = (z > 1.10) & (z < 1.57) & (far < .046) & dark; up |= (far < .032) & (y < 0) & (sat < .2) & (x > .055) & (x < .13) & (z > 1.42) & (z < 1.505) & (y < -.03)
    low = (z <= 1.10) & (z > .86) & (x < -.125) & (dark | ((sat < .17) & (x < -.165) & (z < 1.03)))
    # The tip of the collar lies on the strap. Its outline, seen from the front:
    tip = [(.09 + (a - 405) * .0002222, 1.47 - (b - 450) * .0002222) for a, b in ((-200, 1000), (0, 755), (110, 610), (250, 503), (372, 378), (455, 434), (592, 486), (578, 400), (492, 196), (440, 120), (300, -100), (-200, -100))]; collar = (y < 0) & inside(x, z, tip)
    seed = (y < 0) & (z > 1.2) & (z < 1.4) & (most < .25) & (far < .02); whole = lambda m: ~net.joined(~net.joined(m, seed), (z < .5) | (z > 1.6))
    s = whole(net.smooth(net.shrink(net.grow(up | low, 2), 2) & ~collar & ((z < 1.10) | (far < .047)))); s = whole(net.tidy(s, np.clip((.42 - most) * 4, -1, 1) * np.where(sat < .4, 1, -1), 60, 14, collar)); return s, g


def stretch(p, f, hole):
    """Moves the corners inside a hole so that they carry on the surface around it smoothly."""
    near = np.zeros(len(p), bool); near[f[hole].ravel()] = True; fixed = np.zeros(len(p), bool); fixed[f[~hole].ravel()] = True; free = near & ~fixed; e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]); e = np.concatenate([e, e[:, ::-1]])
    local = near.copy()
    for _ in range(3): local[e[local[e[:, 0]], 1]] = True
    e = e[local[e[:, 0]] & local[e[:, 1]]]; ids = np.nonzero(local)[0]; to = np.full(len(p), -1); to[ids] = np.arange(len(ids)); e = to[e]; q = p[ids].copy(); fr = free[ids]; n = len(ids); deg = np.maximum(np.bincount(e[:, 0], minlength=n), 1)[:, None]
    mean = lambda v: np.stack([np.bincount(e[:, 0], v[e[:, 1], k], n) for k in range(3)], 1) / deg; back = lambda v: np.stack([np.bincount(e[:, 1], (v / deg)[e[:, 0], k], n) for k in range(3)], 1)
    for _ in range(1500): q[fr] = mean(q)[fr]
    # Least bending, by conjugate gradients.
    use = np.zeros(n, bool); use[e[fr[e[:, 0]], 1]] = True; use |= fr; use = use[:, None]
    A = lambda v: (lambda l: (l - back(l)) * fr[:, None])((v - mean(v)) * use); r = -A(q); d = r.copy(); rr = (r * r).sum(0)
    for _ in range(1500):
        Ad = A(d); a = rr / np.maximum((d * Ad).sum(0), 1e-30); q += d * a; r -= Ad * a; new = (r * r).sum(0); d = r + d * (new / np.maximum(rr, 1e-30)); rr = new
    out = p.copy(); out[ids] = q; return out, free


def normals(p, f):
    n = np.zeros_like(p); c = np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]])
    for k in range(3): np.add.at(n, f[:, k], c)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-14)


def thin(p, f, aim):
    """Fewer triangles for what is flat and hidden. The rim stays, so that nothing comes apart."""
    used, g = np.unique(f, return_inverse=True); g = g.reshape(-1, 3); me = bpy.data.meshes.new('thin'); me.from_pydata(p[used].tolist(), [], g.tolist()); o = bpy.data.objects.new('thin', me); bpy.context.scene.collection.objects.link(o)
    e = np.concatenate([g[:, [0, 1]], g[:, [1, 2]], g[:, [2, 0]]]); key, many = np.unique(np.sort(e, 1), axis=0, return_counts=True); rim = np.unique(key[many == 1]); inner = np.setdiff1d(np.arange(len(used)), rim); v = o.vertex_groups.new(name='may'); v.add(inner.tolist(), 1, 'REPLACE')
    m = o.modifiers.new('d', 'DECIMATE'); m.ratio = aim / len(g); m.vertex_group = 'may'; m.vertex_group_factor = 10; m.use_collapse_triangulate = True; bpy.context.view_layer.update(); got = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); q = np.array([v.co for v in got.vertices]); h = np.array([t.vertices for t in got.polygons])
    kd = KDTree(len(q)); [kd.insert(v, i) for i, v in enumerate(q)]; kd.balance(); lost = sum(kd.find(p[used[i]])[2] > 1e-5 for i in rim); told('thinned', len(g), 'to', len(h), 'triangles, rim corners lost:', lost, 'of', len(rim)); o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh_clear(); bpy.data.objects.remove(o); return q, h


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=os.path.join(LIB, 'model.glb')); o, = [o for o in bpy.data.objects if o.type == 'MESH']
    co, raw, uv = read(o.data); co = np.array([o.matrix_world @ v.co for v in o.data.vertices]) * TALL; key, first, weld = np.unique(np.round(co, 6), axis=0, return_index=True, return_inverse=True); p, f = co[first], weld.ravel()[raw]
    sheet = pixels(next(i for i in bpy.data.images if 'basecolor' in i.name))[..., :3]; c = 0
    for b in ((.34, .33, .33), (.7, .15, .15), (.15, .7, .15), (.15, .15, .7)): t = np.clip(((uv * np.array(b)[None, :, None]).sum(1) * 4096).astype(int), 0, 4095); c = c + sheet[t[:, 1], t[:, 0]] / 4
    net = Net(p, f); strap, glass = find(net, c); told('strap', strap.sum(), 'glasses', glass.sum()); x, y, z = net.at.T; pieces = {}
    def put(name, p, f, uv, kind): used, g = np.unique(f, return_inverse=True); pieces.update({name + '.p': p[used], name + '.f': g.reshape(-1, 3), name + '.uv': uv, name + '.kind': np.array(kind)}); told(name, len(f), 'triangles')
    # The face. The rim that rests on the nose was painted as skin, so it is taken along and painted black.
    rim = net.grow(glass) & ~glass & (np.abs(x) < .034) & (z < 1.686) & (z > 1.64); hair = (c.max(1) < .62) & ~glass; hole = (net.grow(glass) | (net.grow(glass, 2) & (np.abs(x) > .03))) & ~hair & (z < 1.712) | glass | rim
    hole = ~net.joined(~hole, z < .5); face, _ = stretch(p, f, hole); low = strap | (net.grow(strap, 5) & (z < 1.10) & (x < -.10)); low = ~net.joined(~low, z < .5); under, _ = stretch(p, f, low)   # the skin rises to meet the holster, so there more of it is made new
    told('face moved', np.linalg.norm(face - p, axis=1).max().round(4), 'shirt moved', np.linalg.norm(under - p, axis=1).max().round(4))
    put('body', p, f[~low & ~hole], uv[~low & ~hole], 'given')
    # The strap, with an underside a little above the shirt.
    n = normals(under, f); top = BVHTree.FromPolygons(p.tolist(), f[strap].tolist()); moved = 0
    for i in np.setdiff1d(np.unique(f[strap]), np.unique(f[~strap])):   # nothing comes up through the leather
        up = top.ray_cast(under[i] - n[i] * .02, n[i], .05)[0]; room = (np.array(up) - under[i]) @ n[i] if up else 1
        if room < .0032: under[i] -= n[i] * (.0032 - room); moved += 1
    told('shirt pressed in at', moved, 'corners'); edge = np.zeros(len(p), bool); edge[f[~strap].ravel()] = True; lift = np.where(edge[:, None], p, under + n * .0012); dark = lambda k: np.full((k, 3, 2), -1.)
    sp, sf = thin(under, f[low], 3200); put('shirt', sp, sf, dark(len(sf)), 'shirt'); bp, bf = thin(lift, f[strap], 2200); put('band', np.concatenate([p, bp]), np.concatenate([f[strap], bf[:, ::-1] + len(p)]), np.concatenate([uv[strap], dark(len(bf))]), 'given')
    # The sunglasses, two millimetres thick.
    g = glass | rim; mine = Net(p, f[g]); n = normals(p, f[g]); inner = p - n * .002; e = np.concatenate([f[g][:, [0, 1]], f[g][:, [1, 2]], f[g][:, [2, 0]]]); both = set(map(tuple, e)); rimmed = np.array([q for q in map(tuple, e) if (q[1], q[0]) not in both]); m = len(p)
    wall = np.concatenate([np.stack([rimmed[:, 1], rimmed[:, 0], rimmed[:, 0] + m], 1), np.stack([rimmed[:, 1], rimmed[:, 0] + m, rimmed[:, 1] + m], 1)]); top = uv.copy(); top[rim] = -1
    lenses = BVHTree.FromPolygons(np.concatenate([p, inner]).tolist(), np.concatenate([f[g], f[g][:, ::-1] + m]).tolist()); ring = np.zeros(len(p), bool); ring[f[~hole].ravel()] = True
    def behind(v, least=.0016):   # keeps the face out of the glasses
        v = v.copy()
        for i, q in enumerate(v):
            at = q[1] - .06; hits = []
            while (h := lenses.ray_cast((q[0], at, q[2]), (0, 1, 0)))[0] is not None and h[0][1] < q[1] + .02: hits.append(h[0][1]); at = h[0][1] + 1e-5
            if hits: v[i, 1] = max(q[1], hits[-1] + least)
        return v
    move = np.unique(f[hole]); move = move[~ring[move] & (np.abs(p[move, 0]) < .066)]; face[move] = behind(face[move])
    put('shades', np.concatenate([p, inner]), np.concatenate([f[g], f[g][:, ::-1] + m, wall]), np.concatenate([top[g], dark(g.sum()), dark(len(wall))]), 'given')
    # Eyes, lids and brows from the hand-made hero, bent to sit in this face.
    with bpy.data.libraries.load(os.path.join(ROOT, 'hero-hand-made', 'hero.blend')) as (had, get): get.objects = ['player']
    me = get.objects[0].data; me.calc_loop_triangles(); part = np.empty(len(me.polygons), np.int32); me.attributes['part'].data.foreach_get('value', part); q = np.array([v.co for v in me.vertices]) + (0, .063, -.002); sheet_uv = np.array([l.uv for l in me.uv_layers['UVMap'].data])
    tri = np.array([t.vertices for t in me.loop_triangles]); tl = np.array([t.loops for t in me.loop_triangles]); tp = part[[t.polygon_index for t in me.loop_triangles]]; old = lambda k: (tri[tp == k], sheet_uv[tl[tp == k]])
    skin, skin_uv = old(0); near = np.unique(skin); near = near[(q[near, 2] > 1.60) & (q[near, 2] < 1.76) & (np.abs(q[near, 0]) < .075) & (q[near, 1] < -.03)]; rest = BVHTree.FromPolygons(face.tolist(), f[~strap & ~hair & (z > 1.55)].tolist()); border = p[np.intersect1d(f[hole], f[~hole])]; border = border[border[:, 1] < .0]
    kd = KDTree(len(border)); [kd.insert(v, i) for i, v in enumerate(border)]; kd.balance(); far = lambda v: kd.find(v)[2]
    pins, moves = [], []
    for v in q[near]:
        if .001 < far(v) < .02: hit = rest.find_nearest(v)[0]; pins.append(v); moves.append(np.array(hit) - v)
    pins, moves = np.array(pins), np.array(moves); told('pins', len(pins), 'mean move', moves.mean(0).round(4), np.abs(moves).max(0).round(4))
    def bent(v, wide=.012): d = ((v[:, None] - pins[None]) ** 2).sum(2); w = 1 / (d + wide ** 2) ** 2; return v + (w[..., None] * moves[None]).sum(1) / w.sum(1, keepdims=True)
    step = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1)); balls = np.unique(old(1)[0]); eyes = [(m, bent(m[None])[0] - m) for m in (q[balls[q[balls, 0] * s > 0]].mean(0) for s in (1, -1))]
    for i, (m, go) in enumerate(eyes): v = q[near][np.linalg.norm((q[near] - m)[:, [0, 2]], axis=1) < .018] + go; deep = min(.007, np.percentile((behind(v, .0014) - v)[:, 1], 90)); eyes[i] = (m, go + (0, deep, 0)); told('eye set back by', round(deep, 4))
    def settled(v):   # around each eye everything moves as one, so that lids and eyeball still fit
        out = bent(v)
        for m, go in eyes: t = step(.026, .017, np.linalg.norm((v - m)[:, [0, 2]], axis=1))[:, None]; out = out * (1 - t) + (v + go) * t
        return out
    new = q.copy(); new[near] = settled(q[near])
    ok = np.isin(skin, near).all(1); skin, skin_uv = skin[ok], skin_uv[ok]; ids = np.unique(skin); d = np.array([far(v) for v in new[ids]]); cover = BVHTree.FromPolygons(face.tolist(), f[hole].tolist()); on, side = [], []
    for v in new[ids]: h, w, _, dist = cover.find_nearest(v); on.append(h); side.append(dist)
    t = step(.004, .012, d)[:, None]; new[ids] = np.array(on) + (0, .0004, 0) + (new[ids] - np.array(on)) * t; within = np.zeros(len(new), bool); whole = BVHTree.FromPolygons(face.tolist(), f.tolist()); struck = [whole.ray_cast((v[0], -.2, v[2]), (0, 1, 0))[2] for v in new[ids]]; within[ids] = (d > .0035) & (new[ids, 2] < 1.697) & (np.abs(new[ids, 0]) < .064) & (np.array(side) < .03) & np.array([i is not None and hole[i] for i in struck]); new[ids] = np.where(np.min([np.linalg.norm((q[ids] - m)[:, [0, 2]], axis=1) for m, _ in eyes], axis=0)[:, None] > .019, behind(new[ids], .0010), new[ids]); keep = within[skin].all(1); put('lids', new, skin[keep], skin_uv[keep], 'old')
    for k, name in ((1, 'eyes'), (2, 'brows'), (3, 'lashes')):
        tri_, uv_ = old(k); ids = np.unique(tri_)
        new[ids] = settled(q[ids]) + ((0, .0006, 0) if name == 'eyes' else 0)
        put(name, new, tri_, uv_, 'old')
    fc = f[hole]; d = np.array([far(v) for v in face[fc].mean(1)]); told('deepest in the face', d.max().round(4)); lid = BVHTree.FromPolygons(new.tolist(), np.concatenate([skin[keep], old(1)[0]]).tolist()); hid = lambda v: lid.ray_cast((v[0], -.2, v[2]), (0, 1, 0))[0] is not None; fc = fc[[a < .004 or not all(hid(v) for v in (*face[t], face[t].mean(0))) for a, t in zip(d, fc)]]; put('face', face, fc, dark(len(fc)), 'face')
    np.savez(os.path.join(LIB, 'split.npz'), **pieces, given_p=p, given_f=f, given_uv=uv, strap=low | strap, hole=hole)


if __name__ == '__main__': main()
