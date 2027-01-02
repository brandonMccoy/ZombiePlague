"""Brings the things that Brandon made in Tripo3D for the dead of the amusement park and the city center into the game.

    blender --background --python art/tripo_things.py -- barbell dagger stilt clowncar hotdogcart

Reads art/library/<name>/tripo/model.glb: one closed skin with three pictures. Lays it the way the game holds it, and takes it apart where the
game moves a piece by itself: the wheels and doors of the car come off along clean cuts, and the stilt is cut below its plate and where it
snaps. Writes src/assets/models/<name>/: <name>.json with a bone for every piece, coat1.webp and relief.webp. Some ten seconds each.
src/assets/things.ts puts them together. Without these files the older ones, which are made in code, stand in.
"""
import os, sys
import bmesh, bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tripo_kit as K
from tripo import fewer, told


def sliced(p, f, uv, cuts):
    """Cuts triangles along planes. Each cut is a test of their middles, a point and a direction."""
    for near, at, way in cuts:
        m = bpy.data.meshes.new('cut'); m.from_pydata(p.tolist(), [], f.tolist()); m.uv_layers.new(name='UVMap').data.foreach_set('uv', uv.astype(np.float32).ravel()); b = bmesh.new(); b.from_mesh(m); b.faces.ensure_lookup_table()
        mine = [b.faces[i] for i in np.nonzero(near(p[f].mean(1)))[0]]; bmesh.ops.bisect_plane(b, geom=mine + list({e for q in mine for e in q.edges}) + list({v for q in mine for v in q.verts}), plane_co=at, plane_no=way, dist=1e-5); bmesh.ops.triangulate(b, faces=b.faces[:]); b.to_mesh(m); b.free()
        p = np.array([v.co for v in m.vertices]); f = np.array([q.vertices[:] for q in m.polygons]); u = np.empty(len(m.loops) * 2, np.float32); m.uv_layers[0].data.foreach_get('uv', u); uv = u.reshape(-1, 3, 2)
    return p, f, uv


def save(name, p, f, uv, pictures, pieces, scale, size, joints={}):
    """`pieces` says for each triangle which piece it belongs to. Corners between two are doubled, so each may go its own way."""
    names = sorted(set(pieces)); every = [np.nonzero(pieces == n)[0] for n in names]; P_, F, U, W = [], [], [], []; n = 0
    for i, t in enumerate(every): ids, back = np.unique(f[t], return_inverse=True); P_.append(p[ids]); F.append(back.reshape(-1, 3) + n); U.append(uv[t]); w = np.zeros((len(ids), max(4, len(names)))); w[:, i] = 1; W.append(w); n += len(ids)
    at = {b: np.array(joints.get(b, (0, 0, 0)), float) for b in names}; K.SIZE = size; told(name, {b: len(t) for b, t in zip(names, every)})
    K.write(name, np.concatenate(P_), np.concatenate(F), np.concatenate(U), np.concatenate(W), at, {b: (None, at[b], at[b]) for b in names}, pictures, scale, 1, limb=True)


def barbell():
    p, f, uv, _, pics, _ = K.load('barbell'); p, f, uv = fewer(p, f, uv, 5000); p[:, 2] -= (p[:, 2].max() + p[:, 2].min()) / 2; save('barbell', p, f, uv, pics, np.full(len(f), 'bar'), 2.0 / np.ptp(p[:, 0]), 1024)


def dagger():   # Its point ahead, flat, and the hand in the middle of its grip.
    p, f, uv, _, pics, _ = K.load('dagger'); p, f, uv = fewer(p, f, uv, 2400); mid = (p[:, 2].max() + p[:, 2].min()) / 2; deep = (p[:, 1].max() + p[:, 1].min()) / 2
    save('dagger', np.stack([p[:, 2] - mid, p[:, 0] - .27, p[:, 1] - deep], 1), f, uv, pics, np.full(len(f), 'knife'), .36, 512)


PLATE, SNAPS = .755, .60
def stilt():   # The pole goes from the plate at 0 down to -1, and the game stretches it. What is above the plate keeps its shape.
    p, f, uv, _, pics, _ = K.load('stilt'); p, f, uv = fewer(p, f, uv, 6000); p[:, 2] -= p[:, 2].min(); every = lambda m: np.ones(len(m), bool)
    p, f, uv = sliced(p, f, uv, [(every, (0, 0, z), (0, 0, 1)) for z in (PLATE, SNAPS)]); z = p[f].mean(1)[:, 2]; k = 1.5; low = p[:, 2] <= PLATE + 1e-5; p[:, 2] = np.where(low, (p[:, 2] - PLATE) / PLATE / k, p[:, 2] - PLATE)
    save('stilt', p, f, uv, pics, np.where(z > PLATE, 'stirrup', np.where(z > SNAPS, 'stub', 'pole')), k, 1024)


LONG = 2.6
def clowncar():
    p, f, uv, _, pics, _ = K.load('clowncar'); p[:, 2] -= p[:, 2].min(); wheels = {}
    for n, s in (('front', -1), ('back', 1)): q = p[(np.abs(p[:, 0]) > .23) & (p[:, 2] < .012) & (p[:, 1] * s > 0)]; y = (q[:, 1].min() + q[:, 1].max()) / 2; side = p[(np.abs(p[:, 0]) > .24) & (np.abs(p[:, 1] - y) < .004) & (p[:, 2] < .25)]; wheels[n] = (y, .104); told(n, 'wheel at', round(y, 3), 'heights', np.round(np.unique(np.round(side[:, 2], 2)), 2).tolist())
    y0, y1, z0, z1 = -.166, .097, .150, .580; side = lambda m: (np.abs(m[:, 0]) > .13) & (m[:, 1] > y0 - .03) & (m[:, 1] < y1 + .03) & (m[:, 2] > z0 - .03) & (m[:, 2] < z1 + .03)
    p, f, uv = sliced(p, f, uv, [(side, (0, y0, 0), (0, 1, 0)), (side, (0, y1, 0), (0, 1, 0)), (side, (0, 0, z0), (0, 0, 1)), (side, (0, 0, z1), (0, 0, 1))]); x, y, z = p[f].mean(1).T; what = np.full(len(f), 'body', dtype='<U12'); joints = {}
    for s, m in (('L', 1), ('R', -1)):
        door = (x * m > .13) & (y > y0) & (y < y1) & (z > z0) & (z < z1); what[door] = 'door' + s; joints['door' + s] = (m * .235, y0, 0)
        for n, (a, r) in wheels.items(): what[(x * m > .195) & (np.hypot(y - a, z - r) < r + .003)] = n + s; joints[n + s] = (m * .24, a, r)
    save('clowncar', p, f, uv, pics, what, LONG / np.ptp(p[:, 1]), 2048, joints)


AHEAD = .055
def hotdogcart():
    """Long along z, and he pushes it from behind. Two wheels, the tank and one of the lids come off."""
    p, f, uv, _, pics, _ = K.load('hotdogcart'); p, f, uv = fewer(p, f, uv, 26000); p[:, 2] -= p[:, 2].min(); every = lambda m: np.ones(len(m), bool); wheels = {}
    for n, s in (('wheelL', 1), ('wheelR', -1)): q = p[(p[:, 0] * s > .19) & (p[:, 2] < .01) & (p[:, 1] < 0)]; side = p[(p[:, 0] * s > .20) & (np.abs(p[:, 2] - .14) < .03) & (p[:, 1] < .0)]; wheels[n] = (s, (side[:, 1].min() + side[:, 1].max()) / 2, .143); told(n, wheels[n], 'deep', round(np.ptp(side[:, 1]), 3), 'floor', round(q[:, 1].mean(), 3))
    gas = lambda m: (np.abs(m[:, 0]) < .125) & (m[:, 1] < -.30) & (m[:, 2] > .09) & (m[:, 2] < .55); y0 = -.3355; top = lambda m: (m[:, 1] < -.06) & (m[:, 1] > -.33) & (np.abs(m[:, 0]) < .17); zl = .5765
    p, f, uv = sliced(p, f, uv, [(gas, (0, y0, 0), (0, 1, 0)), (top, (0, 0, zl), (0, 0, 1)), (lambda m: (m[:, 2] < .29) & (m[:, 1] < -.04) & (m[:, 0] > 0), (.187, 0, 0), (1, 0, 0)), (lambda m: (m[:, 2] < .29) & (m[:, 1] < -.04) & (m[:, 0] < 0), (-.187, 0, 0), (1, 0, 0))])
    x, y, z = p[f].mean(1).T; what = np.full(len(f), 'body', dtype='<U12'); joints = {'tank': (0, -.417, .30), 'lid': (0, -.19, zl)}; what[gas(p[f].mean(1)) & (y < y0)] = 'tank'; what[(z > zl) & top(p[f].mean(1))] = 'lid'
    for n, (s, a, r) in wheels.items(): what[(x * s > .187) & (np.hypot(y - a, z - r) < .152)] = n; joints[n] = (s * .21, a, r)
    k = 1.85; move = np.array([0, -AHEAD, 0]); joints = {b: np.array(v) + move for b, v in joints.items()}; q = p + move; save('hotdogcart', q, f, uv, pics, what, k, 2048, joints)


if __name__ == '__main__':
    every = dict(hotdogcart=hotdogcart, barbell=barbell, dagger=dagger, stilt=stilt, clowncar=clowncar)
    for name in [n for n in sys.argv[sys.argv.index('--') + 1:] if n in every] if '--' in sys.argv else every: every[name]()
