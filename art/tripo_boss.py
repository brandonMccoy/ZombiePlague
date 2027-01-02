"""Puts the Colossus, the boss of the bridge, together from the five models Brandon made in Tripo3D: a body, three heads and the torn stump of a neck.

    blender --background --python art/tripo_boss.py

Reads art/library/colossus/tripo/{body,top,middle,bottom,stump}.glb and writes src/assets/models/boss_<part>/. The body leans forward, its
necks are made longer with hide taken off the stump, and its back goes on far behind it, where the game never looks. What art/boss.py
made before is kept in art/library/colossus/handmade/. About four minutes. Lengths are metres, x to its left, y up, z ahead, front feet at z = 0.
"""
import base64, json, math, os, sys
import bpy, bmesh
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True
import people as P
import tripo_kit as T
from tripo import fewer, shrunk, step, told
from tripo_orca import even

V = lambda *a: np.array(a, float)
unit = lambda a: a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-12)
GAME = lambda q: np.stack([q[..., 0], q[..., 2], -q[..., 1]], -1)
HEADS = ('top', 'middle', 'bottom')
# ---------------------------------------------------------------- measures. src/assets/boss.ts holds the same joints
S = 5.          # the files are this many times smaller
K, H = 16.5, 5.4  # metres of one unit of the body and of a head
LEAN = math.radians(42)
HUB, AT = V(0, .33, -.08), V(0, 4.1, -3.2)   # the shoulders in the file, and where they are to be
BRIGHT = 1.3    # of the body, to stand beside its heads in the dark
THICK = 1.15    # half a neck
NECKS = {   # the last three joints of each neck; the first is where the neck leaves the body in the file
    'top': [(4.5, 6.3, .5), (5.9, 5.5, 2.1), (5.6, 3.7, 3.5)],
    'middle': [(.1, 7.1, .4), (.05, 6.5, 2.2), (0, 4.2, 3.7)],
    'bottom': [(-4.5, 6.0, .6), (-5.9, 5.1, 2.2), (-5.6, 3.45, 3.5)],
}
ROOT = {'top': V(.165, .452, -.082), 'middle': V(0, .44, -.06), 'bottom': V(-.165, .452, -.082)}
CUT = {'top': (V(.183, .505, -.047), V(.40, .69, .60)), 'middle': (V(.001, .497, -.018), V(0, .8, .6)), 'bottom': (V(-.182, .505, -.047), V(-.40, .69, .60))}
TAIL = (V(0, .195, -.17), V(0, -math.cos(.43), -math.sin(.43)))  # where the body is cut off below, and which way is out
LIMB = [V(.31, .32, -.085), V(.355, .205, -.005), V(.355, .085, .17), V(.355, .01, .29)]
WRIST = V(6.4, .085 * K, -.9)
NAPE = V(0, -.35, 1.35)  # from the last joint of a neck to where the head begins
BACK = {'top': .34, 'middle': .345, 'bottom': .375}  # where a head is cut off, in its file
HINGE = V(0, .25, -.1); MOUTH = .215
COLS, TALL, PAD = 1024, 2048, 8
RING = 96
rng = np.random.default_rng(3)


def smooth(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


class Source:
    """A model of Tripo3D, and a way to ask what its skin looks like where a line meets it."""
    def __init__(self, who):
        self.p, self.f, self.uv, _, (self.base, self.bump, self.rm), _ = load(who); self.p = GAME(self.p); self.n = normals(self.p, self.f); self.tree = BVHTree.FromPolygons(self.p.tolist(), self.f.tolist())

    def probe(self, o, d, far=2.):
        """Distance along each line, colour, roughness and the skin's direction. Lines that meet nothing have a distance of -1."""
        shape = o.shape[:-1]; o, d = o.reshape(-1, 3), np.broadcast_to(d, o.shape).reshape(-1, 3); face = np.full(len(o), -1); t = np.full(len(o), -1.)
        for i, (a, b) in enumerate(zip(o.tolist(), d.tolist())):
            hit = self.tree.ray_cast(a, b, far)
            if hit[0] is not None: face[i], t[i] = hit[2], hit[3]
        at = o + d * t[:, None]; F = self.f[face]; a, b, c = (self.p[F[:, j]] for j in range(3)); e1, e2, e = b - a, c - a, at - a
        d11, d12, d22, d1, d2 = (np.einsum('ij,ij->i', x, y) for x, y in ((e1, e1), (e1, e2), (e2, e2), (e, e1), (e, e2))); k = np.maximum(d11 * d22 - d12 ** 2, 1e-20); v, w = (d22 * d1 - d12 * d2) / k, (d11 * d2 - d12 * d1) / k; u = 1 - v - w
        uv = self.uv[face]; spot = uv[:, 0] * u[:, None] + uv[:, 1] * v[:, None] + uv[:, 2] * w[:, None]; color, rough, bump = look(self.base, spot), look(self.rm, spot)[:, 1], look(self.bump, spot) * 2 - 1
        g1, g2 = uv[:, 1] - uv[:, 0], uv[:, 2] - uv[:, 0]; det = g1[:, 0] * g2[:, 1] - g2[:, 0] * g1[:, 1]; det = np.where(abs(det) < 1e-12, 1e-12, det)[:, None]
        n = unit(self.n[F[:, 0]] * u[:, None] + self.n[F[:, 1]] * v[:, None] + self.n[F[:, 2]] * w[:, None]); tu, tv = (e1 * g2[:, 1:] - e2 * g1[:, 1:]) / det, (e2 * g1[:, :1] - e1 * g2[:, :1]) / det
        tu = unit(tu - n * (tu * n).sum(1, keepdims=True)); tv = unit(tv - n * (tv * n).sum(1, keepdims=True)); n = unit(tu * bump[:, :1] + tv * bump[:, 1:2] + n * np.maximum(bump[:, 2:], .1))
        return [x.reshape(*shape, *x.shape[1:]) for x in (t, color, rough, n)]


def load(who):
    here = os.path.join(T.HERE, 'library', 'colossus', 'tripo'); join = os.path.join
    T.os = type('only', (), {'path': type('path', (), {'join': staticmethod(lambda *a: join(here, who + '.glb') if 'library' in a else join(*a))}), 'makedirs': os.makedirs}); r = T.load(who); T.os = os; return r


def look(px, uv):
    """A picture between its dots."""
    h, w = px.shape[:2]; x, y = uv[..., 0] * w - .5, uv[..., 1] * h - .5; i, j = np.floor(x).astype(int), np.floor(y).astype(int); a, b = (x - i)[..., None], (y - j)[..., None]; at = lambda m, n: px[np.clip(n, 0, h - 1), np.clip(m, 0, w - 1)]
    return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b


def normals(p, f):
    n = np.zeros_like(p); a = np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]]); [np.add.at(n, f[:, j], a) for j in range(3)]; return unit(n)


def cut(p, f, uv, at, out, where):
    """Takes off what lies beyond a plane, of the triangles `where` picks. The corners of the new rim come last, in no order."""
    bm = bmesh.new(); lay = bm.loops.layers.uv.new('u'); vs = [bm.verts.new(v) for v in p.tolist()]; picks = where(p[f].mean(1))
    geom = set()
    for t, u, k in zip(f.tolist(), uv.tolist(), picks):
        q = bm.faces.new([vs[i] for i in t])
        for l, c in zip(q.loops, u): l[lay].uv = c
        if k: geom.add(q)
    edges = {e for q in geom for e in q.edges}; verts = {v for q in geom for v in q.verts}
    r = bmesh.ops.bisect_plane(bm, geom=[*verts, *edges, *geom], plane_co=Vector(at), plane_no=Vector(out), clear_outer=True); rim = {v for v in r['geom_cut'] if isinstance(v, bmesh.types.BMVert) and v.is_valid}
    # Scraps that hung on what was cut off go with it.
    seen, parts = set(), []
    for v in bm.verts:
        if v in seen: continue
        part, todo = [], [v]; seen.add(v)
        while todo:
            x = todo.pop(); part.append(x)
            for e in x.link_edges:
                y = e.other_vert(x)
                if y not in seen: seen.add(y); todo.append(y)
        parts.append(part)
    main = max(parts, key=len); told('scraps', [len(x) for x in parts if x is not main and len(x) > 3]); bmesh.ops.delete(bm, geom=[v for x in parts if x is not main for v in x], context='VERTS'); bmesh.ops.triangulate(bm, faces=bm.faces[:])
    rim = [v for v in bm.verts if v in rim and v.is_boundary]; rest = set(rim); order = [v for v in bm.verts if v not in rest] + rim; at = {v: i for i, v in enumerate(order)}
    P_, F_, U_ = np.array([v.co for v in order]), np.array([[at[l.vert] for l in q.loops] for q in bm.faces]), np.array([[l[lay].uv[:] for l in q.loops] for q in bm.faces]); bm.free()
    # Only the one big ring counts; crumbs beside it stay as they are.
    return P_, F_, U_, np.arange(len(P_) - len(rim), len(P_))


def ring_of(p, f, ids):
    """The longest closed way around the rim."""
    own = set(ids.tolist()); e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]); have = set(map(tuple, e.tolist())); go = {a: b for a, b in e.tolist() if a in own and b in own and (b, a) not in have}; best = []
    while go:
        a = next(iter(go)); way = [a]
        while way[-1] in go: way.append(go.pop(way[-1]))
        if len(way) > len(best): best = way
    return np.array(best[:-1] if best[0] == best[-1] else best)


class Curve:
    """A smooth way through points, with a direction that counts as up all along it."""
    def __init__(self, pts, start, end, up0, up1, many=400):
        pts = [np.array(q, float) for q in pts]; long = [np.linalg.norm(b - a) for a, b in zip(pts, pts[1:])]; way = [unit(start)] + [unit((pts[i + 1] - pts[i]) / long[i] + (pts[i] - pts[i - 1]) / long[i - 1]) for i in range(1, len(pts) - 1)] + [unit(end)]; out = []
        for a, b, m, n, l in zip(pts, pts[1:], way, way[1:], long):
            t = np.linspace(0, 1, many, endpoint=False)[:, None]; out.append((2 * t ** 3 - 3 * t ** 2 + 1) * a + (t ** 3 - 2 * t ** 2 + t) * m * l + (3 * t ** 2 - 2 * t ** 3) * b + (t ** 3 - t ** 2) * n * l)
        self.c = np.concatenate([*out, pts[-1][None]]); self.s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(self.c, axis=0), axis=1))]); self.stops = self.s[::many]; self.long = self.s[-1]; d = unit(np.gradient(self.c, self.s, axis=0)); d[0], d[-1] = way[0], way[-1]
        # Carried along without a twist, then what is missing at the end is given bit by bit.
        up = [unit(up0 - d[0] * (up0 @ d[0]))]
        for k in d[1:]: up.append(unit(up[-1] - k * (up[-1] @ k)))
        up = np.array(up); side = np.cross(up, d); goal = unit(up1 - d[-1] * (up1 @ d[-1])); miss = math.atan2(goal @ side[-1], goal @ up[-1]); a = (smooth(0, 1, self.s / self.long) * miss)[:, None]; self.d = d; self.up = up * np.cos(a) + side * np.sin(a); self.side = np.cross(self.up, d)
    def at(self, s): return [np.stack([np.interp(s, self.s, q[:, i]) for i in range(3)], -1) for q in (self.c, unit(self.d), self.up, self.side)]


def polar(points, c, up, side): q = points - c; a, b = q @ up, q @ side; return np.arctan2(b, a), np.hypot(a, b)


def outermost(ids, q, c, up, side):
    """Without the corners of a rim that lie well inside of others, as where a cut runs through the torn middle of a neck."""
    a, r = polar(q[ids], c, up, side); most = np.array([r[abs((a - x + np.pi) % (2 * np.pi) - np.pi) < .2].max() for x in a]); told('kept of the rim', int((r > most * .86).sum()), 'of', len(ids), 'radius', r.min().round(2), r.max().round(2)); return ids[r > most * .86]


def around(angle, r, want):
    i = np.argsort(angle); a, r = angle[i], r[i]; return np.interp(want, np.concatenate([a - 2 * np.pi, a, a + 2 * np.pi]), np.tile(r, 3))


def blur(a, n, wrap):
    """An even mean over n dots each way."""
    for axis, size in ((0, n[0]), (1, n[1])):
        for _ in range(2): k = max(1, int(size)) | 1; q = np.pad(a, [(k // 2, k // 2) if i == axis else (0, 0) for i in range(a.ndim)], mode='wrap' if axis == 1 or wrap else 'edge'); c = np.cumsum(np.insert(q, 0, 0, axis=axis), axis=axis); a = (np.take(c, range(k, c.shape[axis]), axis) - np.take(c, range(0, c.shape[axis] - k), axis)) / k
    return a


def lumps(shape, cells, seed):
    """Soft noise from 0 to 1 that closes around."""
    g = np.random.default_rng(seed).random((cells[0] + 2, cells[1])); y, x = np.linspace(0, cells[0], shape[0]), np.arange(shape[1]) / shape[1] * cells[1]; i, j = np.floor(y).astype(int), np.floor(x).astype(int); a, b = y - i, x - j; a, b = (a * a * (3 - 2 * a))[:, None], (b * b * (3 - 2 * b))[None]; j1 = (j + 1) % cells[1]
    return (g[i][:, j] * (1 - b) + g[i][:, j1] * b) * (1 - a) + (g[i + 1][:, j] * (1 - b) + g[i + 1][:, j1] * b) * a


def raw(c): r, g, b = np.moveaxis(c, -1, 0); return smooth(.18, .38, (r - g) / np.maximum(r, .05))
def pale(c): return smooth(.42, .6, c.mean(-1))


# ---------------------------------------------------------------- hide for the necks, off the stump
AXIS = (.005, .358); ROLL = (.02, .43)  # the middle of the stump, and the part of it that goes around and around
EACH = THICK / .29


def tile(stump, tone):
    """The stump's armour laid flat: height, colour, roughness, direction. Its first row joins its last."""
    rows, cols, fade = 1200, 1024, 110; z = np.linspace(-ROLL[1], -ROLL[0], rows + fade)[:, None]; a = ((np.arange(cols) + .5) / cols * 2 - 1)[None] * np.pi
    d = np.stack(np.broadcast_arrays(np.sin(a), np.cos(a), 0 * a), -1); o = np.stack(np.broadcast_arrays(AXIS[0] + 0 * a, AXIS[1], z), -1); d = np.broadcast_to(d, o.shape); t, c, r, n = stump.probe(o + d * .8, -d); h = .8 - t
    side = np.stack([np.cos(a), -np.sin(a), 0 * a], -1); own = np.stack([(n * side).sum(-1), n[..., 2], (n * d).sum(-1)], -1); k = np.clip(np.arange(fade) / fade, 0, 1)
    def join(q): q = q.copy(); w = k.reshape(-1, *[1] * (q.ndim - 1)); q[:fade] = q[:fade] * w + q[rows:] * (1 - w); return q[:rows]
    h = join(h); told('tile', h.min().round(3), h.mean().round(3), h.max().round(3)); return dict(h=(h - np.median(h)) * EACH, c=tone(join(c)), r=join(r), n=unit(join(own)), long=(ROLL[1] - ROLL[0]) * EACH * rows / (rows + fade))


def match(stump, body):
    """Gives the brown hide of the stump the colour of the body. Flesh and bone stay as they are."""
    def hide(s, sieve): c = s.base[::7, ::7].reshape(-1, 3); c = c[(raw(c) < .1) & (pale(c) < .1) & (c.sum(1) > .12)]; l = np.log(c + .02); return l.mean(0), l.std(0)
    (m0, d0), (m1, d1) = hide(stump, 0), hide(body, 0); told('hide', np.exp(m0).round(3), np.exp(m1).round(3)); ratio = np.clip(d1 / d0, .7, 1.1)
    def tone(c): k = ((1 - raw(c)) * (1 - pale(c) * .75))[..., None]; return c * (1 - k) + np.clip(np.exp((np.log(c + .02) - m0) * ratio + m1) - .02, 0, 1) * k
    return tone


# ---------------------------------------------------------------- tubes
def strip(rows=TALL, cols=COLS): return ((np.arange(cols) + .5 - PAD) / (cols - 2 * PAD) * 2 - 1) * np.pi, (np.arange(rows) + .5) / rows


def zipper(a, ia, b, ib):
    """Triangles between two rings of corners, given by their angles, each once around."""
    i, j = np.argsort(a), np.argsort(b); a, ia, b, ib = a[i], ia[i], b[j], ib[j]; n, m = len(a), len(b); out = []; x = y = 0
    A, B = np.append(a, a[0] + 2 * np.pi), np.append(b, b[0] + 2 * np.pi)
    while x < n or y < m:
        if y >= m or (x < n and A[x + 1] <= B[y + 1]): out.append((ia[x % n], ia[(x + 1) % n], ib[y % m])); x += 1
        else: out.append((ia[x % n], ib[(y + 1) % m], ib[y % m])); y += 1
    return out


class Mesh:
    def __init__(self): self.p, self.uv, self.w, self.f, self.n = [], [], [], [], []
    def add(self, p, uv, w, f, n): base = sum(map(len, self.p)); self.p.append(p); self.uv.append(uv); self.w.append(w); self.f.append(np.array(f) + base); self.n.append(n)


def pack(a, t): return base64.b64encode(np.ascontiguousarray(a).astype(t).tobytes()).decode()


def write(name, p, n, uv, w, f, folder=None):
    """uv per corner here; whoever calls has split them already."""
    out = os.path.join(P.OUT, 'boss_' + name); os.makedirs(out, exist_ok=True); w = T.four(w); top = np.argsort(-w, 1)[:, :4]; part = np.round(np.take_along_axis(w, top, 1) * 255).astype(int); part[:, 0] += 255 - part.sum(1); wide = len(p) > 65535
    uv = np.stack([uv[:, 0], 1 - uv[:, 1]], 1)
    json.dump({'count': len(p), 'position': pack(p / S, '<f4'), 'normal': pack(np.round(n * 32767), '<i2'), 'uv': pack(np.round(np.clip(uv, 0, 1) * 65535), '<u2'), 'joints': pack(top, 'u1'), 'weights': pack(part, 'u1'), 'index': pack(f, '<u4' if wide else '<u2'), **({'wide': True} if wide else {})}, open(os.path.join(out, f'boss_{name}.json'), 'w'))
    told(name, len(p), 'corners', len(f), 'triangles', p.min(0).round(2), p.max(0).round(2))


def split(p, f, uv, n, w):
    """Corners split where the picture has a seam."""
    c = np.concatenate([f.reshape(-1, 1), np.round(uv.reshape(-1, 2) * 65535).astype(int)], 1); c, i = np.unique(c, axis=0, return_inverse=True); k = c[:, 0]; return p[k], n[k], c[:, 1:] / 65535, w[k], i.reshape(-1, 3)


def paint(name, color, relief, quality=90):
    out = os.path.join(P.OUT, 'boss_' + name); os.makedirs(out, exist_ok=True); told(name, 'KB', [P.save(os.path.join(out, k + '.webp'), px[::-1], quality) // 1024 for k, px in (('coat1', color), ('relief', relief))])


def relief_of(bump, rm): b = bump * 2 - 1; b = unit(b); return np.stack([b[..., 0] * .5 + .5, b[..., 1] * .5 + .5, rm[..., 1]], -1)


def main():
    step_ = lambda t: told('----', t)
    body, stump = Source('body'), Source('stump'); body.base = np.clip(body.base * BRIGHT, 0, 1); tone = match(stump, body); skin = tile(stump, tone); step_('tile')
    c, s = math.cos(LEAN), math.sin(LEAN); tilt = np.array([[1, 0, 0], [0, c, -s], [0, s, c]]); lean = lambda q: (q - HUB) @ tilt.T * K + AT; turn = lambda d: d @ tilt.T
    roots = {h: lean(ROOT[h]) for h in HEADS}; joints = {h: [roots[h], *map(np.array, NECKS[h])] for h in HEADS}
    # ---- the skeleton as it stands
    BONES = ['hips', 'spine', 'chest', *(f'{h}{i}' for h in HEADS for i in (1, 2, 3)), 'armL', 'foreL', 'handL', 'armR', 'foreR', 'handR', *(f'{h}4' for h in HEADS)]; B = {b: i for i, b in enumerate(BONES)}; one = np.eye(len(BONES))
    limbs = {}
    for side, m in (('L', 1), ('R', -1)):
        k = V(m, 1, 1); top, foot = lean(LIMB[0] * k), WRIST * k; u, l = np.linalg.norm(LIMB[1] - LIMB[0]) * K, np.linalg.norm(LIMB[2] - LIMB[1]) * K; way = foot - top; d = np.linalg.norm(way); way /= d; pole = V(m * 1.1, .95, -.75); pole = unit(pole - way * (pole @ way)); a = math.acos(np.clip((u * u + d * d - l * l) / (2 * u * d), -1, 1)); limbs[side] = [top, top + way * math.cos(a) * u + pole * math.sin(a) * u, foot]
    told('JOINTS', json.dumps({**{h: [q.round(2).tolist() for q in joints[h]] for h in HEADS}, **{k: [q.round(2).tolist() for q in v] for k, v in limbs.items()}}))
    # ---- the body: fewer triangles, cut open at the necks and behind, and its limbs under it
    p, f, uv = fewer(body.p, body.f, body.uv, 60000); rims = {}
    for h in HEADS: at, out = CUT[h]; out = unit(out); p, f, uv, _ = cut(p, f, uv, at, out, lambda q: (np.linalg.norm((q - at) - ((q - at) @ out)[:, None] * out, axis=1) < .1 + np.maximum(0, (q - at) @ out) * .6) & ((q - at) @ out > -.03))
    p, f, uv, _ = cut(p, f, uv, TAIL[0], TAIL[1], lambda q: (abs(q[:, 0]) < .237) & (q[:, 2] < .08))
    near = lambda at, out: np.nonzero(abs((p - at) @ unit(out)) < 2e-4)[0]
    for h in HEADS: ids = near(*CUT[h]); rims[h] = ring_of(p, f, ids[np.linalg.norm(p[ids] - CUT[h][0], axis=1) < .12])
    rims['tail'] = ring_of(p, f, near(*TAIL)); told('rims', {k: (len(v), np.linalg.norm(p[v] - np.roll(p[v], 1, 0), axis=1).max().round(4)) for k, v in rims.items()}); told('open', [len(near(*CUT[h])) for h in HEADS])
    flat = np.stack([p[:, 0], -p[:, 2], p[:, 1]], 1); flip = lambda q: (q[0], -q[2], q[1]); old = {'chest': (None, flip(V(0, .18, -.17)), flip(V(0, .42, -.1)))}
    for side, m in (('L', 1), ('R', -1)):
        for b, i in (('arm', 0), ('fore', 1), ('hand', 2)): old[b + side] = (None, flip(LIMB[i] * V(m, 1, 1)), flip(LIMB[i + 1] * V(m, 1, 1)))
    for h in HEADS: old[h] = (None, flip(V(ROOT[h][0] * .6, .36, -.12)), flip(CUT[h][0]))   # the necks belong to the chest, not to the arms beside them
    heat = T.heat(flat, f, old); heat[:, 0] += heat[:, -3:].sum(1); heat = heat[:, :-3]; [old.pop(h) for h in HEADS]; heat = T.smoother(p, f)(heat, 12); names = list(old); posed = heat[:, [0]] * lean(p); w = np.zeros((len(p), len(BONES))); w[:, B['chest']] = heat[:, 0]
    def swing(a, b): a, b = unit(a), unit(b); x = np.cross(a, b); k = np.array([[0, -x[2], x[1]], [x[2], 0, -x[0]], [-x[1], x[0], 0]]); return np.eye(3) + k + k @ k / (1 + a @ b)
    for side, m in (('L', 1), ('R', -1)):
        src = [q * V(m, 1, 1) for q in LIMB]; goal = limbs[side]
        for b, i in (('arm', 0), ('fore', 1), ('hand', 2)):
            # The arm turns out of the body as it leans, the foot stays flat.
            R = np.eye(3) if b == 'hand' else swing(turn(src[i + 1] - src[i]), goal[i + 1] - goal[i]) @ tilt if b == 'arm' else swing(src[i + 1] - src[i], goal[i + 1] - goal[i]); i_ = names.index(b + side); w[:, B[b + side]] = heat[:, i_]; posed += heat[:, [i_]] * ((p - src[i]) @ R.T * K + goal[i])
    told('rims off', [np.linalg.norm(posed[rims[h]] - lean(p[rims[h]]), axis=1).max().round(2) for h in HEADS]); told('feet at', posed[:, 1].min().round(2)); q = posed
    def backward(z): a, b = 1 - smooth(-9.5, -5.5, z), 1 - smooth(-15, -11, z); return np.stack([1 - a, a * (1 - b), a * b], -1)   # chest, spine, hips
    def share(z, n): out = np.zeros((n, len(BONES))); out[:, [B['chest'], B['spine'], B['hips']]] = backward(z); return out
    def nape(s, curve, h):
        """Chest and the joints of a neck, by how far along it. s is measured from where the body was cut."""
        a = np.linalg.norm(lean(CUT[h][0]) - joints[h][0]); k = np.array([-a, *curve.stops[1:4]]); s = np.asarray(s, float); g = [smooth(k[0] - .9, k[0] + 1.1, s), smooth(k[1] - 1.1, k[1] + 1.1, s), smooth(k[2] - 1.1, k[2] + 1.1, s), smooth(k[3] - 1.4, k[3], s)]; out = np.zeros((*s.shape, len(BONES)))
        for b, v in zip(('chest', f'{h}1', f'{h}2', f'{h}3', f'{h}4'), (1 - g[0], g[0] - g[1], g[1] - g[2], g[2] - g[3], g[3])): out[..., B[b]] = np.maximum(v, 0)
        return out
    low = share(q[:, 2], len(q)); w[:, [B['spine'], B['hips']]] += w[:, [B['chest']]] * low[:, [B['spine'], B['hips']]]; w[:, B['chest']] *= low[:, B['chest']]
    # ---- the curves the necks follow, on to the back of each head
    curves, cols = {}, {h: i for i, h in enumerate(HEADS)}
    for h in HEADS:
        at, out = CUT[h]; a, e = lean(at), joints[h]; curves[h] = Curve([a, e[1], e[2], e[3], e[3] + NAPE], turn(unit(out)), V(0, -.05, 1), turn(V(0, .6, -.8)), V(0, 1, 0)); told(h, 'neck', curves[h].stops.round(2))
        rel = p - at; s = rel @ unit(out); r = np.linalg.norm(rel - s[:, None] * unit(out), axis=1); g = smooth(.1, .085, r) * (s > -.1) * (s < .01); mine = nape(s * K, curves[h], h); w = w * (1 - g[:, None]) + mine * g[:, None]
    n = normals(q, f); necks, back = Mesh(), Mesh(); A, W = strip(); atlas = np.zeros((TALL, COLS * 4, 3), np.float32); bumps = np.zeros_like(atlas); bumps[..., 2] = 1; rough = np.full(atlas.shape[:2], .6, np.float32); extra = {}
    heads = {h: Source(h) for h in HEADS}; cuts = {}
    for h in HEADS: cuts[h] = head(h, heads[h], curves[h])
    for h in HEADS:
        step_('neck ' + h); cv, col = curves[h], cols[h]; long = cv.long; at, out = CUT[h]; hq, hn, hring, hback = cuts[h]
        # Radius of the smooth tube, from ring to ring.
        c0, d0, u0, s0 = (x[0] for x in cv.at(np.array([0.]))); c1, d1, u1, s1 = (x[0] for x in cv.at(np.array([long]))); rims[h] = outermost(rims[h], q, c0, u0, s0); hring = outermost(hring, hq, c1, u1, s1); ra, rr = polar(q[rims[h]], c0, u0, s0); ea, er = polar(hq[hring], c1, u1, s1)
        def radius(s, a): k, e = smooth(0, 2.2, s), smooth(long - 2.3, long, s); return (around(ra, rr, a) * (1 - k) + THICK * k) * (1 - e) + around(ea, er, a) * e
        calm = lambda s: smooth(.15, 1.5, s) * smooth(long, long - 1.3, s)
        # The pictures.
        ss = W * long; SS, AA = np.meshgrid(ss, A, indexing='ij'); rows = (ss / skin['long'] + .37 * col) % 1 * len(skin['h']); i0 = rows.astype(int) % len(skin['h']); c_in = np.arange(COLS); c_in = ((c_in + .5 - PAD) / (COLS - 2 * PAD) * 1024).astype(int) % 1024; flipped = h == 'bottom'
        if flipped: c_in = 1023 - c_in
        take = lambda k: skin[k][i0][:, c_in].copy(); ht, ct, rt, nt = take('h'), take('c'), take('r'), take('n')
        if flipped: nt[..., 0] *= -1
        wide = lumps(SS.shape, (9, 5), 11 + col); fine = lumps(SS.shape, (70, 48), 21 + col); ct *= (.78 + .44 * wide)[..., None]; rough_edge = (fine - .5) * 1.1 + (wide - .5) * .8
        # The body's own skin, mirrored over the rim, gives way to the hide. The same at the head.
        kb = 1 - smooth(.25, 1.9, SS + rough_edge); rows_ = int(np.searchsorted(ss, 2.6)); D = SS[:rows_] / K; un = tilt.T; o = at - unit(out) * np.minimum(D, .105)[..., None]; d = (np.cos(AA[:rows_])[..., None] * u0 + np.sin(AA[:rows_])[..., None] * s0) @ tilt; t, cb, rb, nb = body.probe(o, d, .3)
        side = (-np.sin(AA[:rows_])[..., None] * u0 + np.cos(AA[:rows_])[..., None] * s0) @ tilt; nb = np.stack([(nb * side).sum(-1), -(nb * unit(out)).sum(-1), (nb * d).sum(-1)], -1); miss = (t < 0) | (nb[..., 2] < 0); k = (kb[:rows_] * ~miss)[..., None]
        ct[:rows_] = ct[:rows_] * (1 - k) + cb * k; rt[:rows_] = rt[:rows_] * (1 - k[..., 0]) + rb * k[..., 0]; nt[:rows_] = nt[:rows_] * (1 - k) + nb * k
        kh = 1 - smooth(.15, 1.6, long - SS + rough_edge); rows_ = int(np.searchsorted(ss, long - 2.2)); D = (long - SS[rows_:]) / H; o = np.stack([0 * D, hback[1] + 0 * D, hback[2] + np.minimum(D, .3)], -1); d = np.cos(AA[rows_:])[..., None] * u1 + np.sin(AA[rows_:])[..., None] * s1; t, cb, rb, nb = heads[h].probe(o + d * .6, -d); side = -np.sin(AA[rows_:])[..., None] * u1 + np.cos(AA[rows_:])[..., None] * s1
        nb = np.stack([(nb * side).sum(-1), -nb[..., 2], (nb * d).sum(-1)], -1); k = (kh[rows_:] * (t > 0) * (nb[..., 2] > 0))[..., None]; ct[rows_:] = ct[rows_:] * (1 - k) + cb * k; rt[rows_:] = rt[rows_:] * (1 - k[..., 0]) + rb * k[..., 0]; nt[rows_:] = nt[rows_:] * (1 - k) + nb * k
        # The shape: rings of corners, pushed out where the armour stands up.
        steps = int(long / .085); grid = np.linspace(0, long, steps + 1); stop = cv.stops[3]; grid[np.argmin(abs(grid - stop))] = stop; ang = (np.arange(RING + 1) / RING * 2 - 1) * np.pi; lowh = blur(ht * calm(SS), (TALL / steps * .8, COLS / RING * .8), False)
        gy, gx = grid / long * TALL - .5, (ang / np.pi + 1) / 2 * (COLS - 2 * PAD) + PAD - .5; GY, GX = np.meshgrid(gy, gx, indexing='ij'); disp = look(lowh[..., None], np.stack([(GX + .5) / COLS, (GY + .5) / TALL], -1))[..., 0]; disp[:, -1] = disp[:, 0]
        c_, d_, u_, s_ = cv.at(grid); G, AN = np.meshgrid(grid, ang, indexing='ij'); r = radius(G, AN) + disp; pts = c_[:, None] + (np.cos(AN)[..., None] * u_[:, None] + np.sin(AN)[..., None] * s_[:, None]) * r[..., None]
        R = radius(SS, AA); slope_u = np.gradient(lowh, axis=1) / (2 * np.pi * R / (COLS - 2 * PAD)); slope_v = np.gradient(lowh, axis=0) / (long / TALL); z = np.maximum(nt[..., 2], .25); nu, nv = nt[..., 0] / z + slope_u, nt[..., 1] / z + slope_v; rel = unit(np.stack([np.clip(nu, -2.5, 2.5), np.clip(nv, -2.5, 2.5), np.ones_like(nu)], -1))
        x0 = col * COLS; atlas[:, x0:x0 + COLS] = ct; bumps[:, x0:x0 + COLS] = rel; rough[:, x0:x0 + COLS] = rt
        spot = np.stack([(x0 + GX + .5) / (COLS * 4), np.clip((GY + .5) / TALL, .0008, .9992)], -1)
        # Corners, with the rim of the body first and that of the head last. The ring around the joint is where a head comes off.
        m = RING + 1; idx = np.arange(pts.shape[0] * m).reshape(-1, m); quads = lambda a, b: [t for i in range(a, b) for j in range(RING) for t in ((idx[i, j], idx[i, j + 1], idx[i + 1, j + 1]), (idx[i, j], idx[i + 1, j + 1], idx[i + 1, j]))]; joint = int(np.argmin(abs(grid - stop))); P_ = pts.reshape(-1, 3); first, last = 1, len(grid) - 2
        def seam(ring, angle, where, normal, row, flipz):
            """The rim's own corners, doubled where the picture closes."""
            i = np.argsort(angle); a = angle[i]; u = lambda x: (x0 + ((x / np.pi + 1) / 2 * (COLS - 2 * PAD) + PAD)) / (COLS * 4); v = np.clip(grid[row] / long, .0008, .9992); ids = [len(P_)]; L = np.concatenate([[a[-1] - 2 * np.pi], a, [a[0] + 2 * np.pi]]); src = np.concatenate([[i[-1]], i, [i[0]]]); return where[ring][src], np.stack([u(L), np.full(len(L), v)], 1), normal[ring][src], L
        for which, lo, hi in (('neck', 0, joint), ('ruff', joint, len(grid) - 1)):
            sel = np.arange(lo, hi + 1); rim = (q, rims[h], ra, n, 0) if which == 'neck' else (hq, hring, ea, hn, len(grid) - 1); rp, ru, rn, rl = seam(rim[1], rim[2], rim[0], rim[3], rim[4], False); keep = np.arange(lo + 1, hi + 1) if which == 'neck' else np.arange(lo, hi)
            local = {int(k): i for i, k in enumerate(keep)}; pp, uu, gs = pts[keep].reshape(-1, 3), spot[keep].reshape(-1, 2), np.repeat(grid[keep], m); F = []
            for k in keep[:-1]:
                a = local[int(k)] * m; j = np.arange(RING); F += np.stack([np.concatenate([a + j, a + j]), np.concatenate([a + j + 1, a + m + j + 1]), np.concatenate([a + m + j + 1, a + m + j])], 1).tolist()
            edge = (0 if which == 'neck' else len(keep) - 1) * m; base = len(pp); x = y = 0; ang_ = ang
            while x < len(rl) - 1 or y < RING:
                if y >= RING or (x < len(rl) - 1 and rl[x + 1] <= ang_[y + 1]): t = (base + x, base + x + 1, edge + y); x += 1
                else: t = (base + x, edge + y + 1, edge + y); y += 1
                F.append(t if which == 'neck' else t[::-1])
            pp, uu, gs = np.concatenate([pp, rp]), np.concatenate([uu, ru]), np.concatenate([gs, np.full(len(rp), grid[rim[4]])]); F = np.array(F)[:, ::-1]
            extra[(h, which)] = (pp, uu, gs, F, rn, m, len(keep), which)
    def smooth_normals(pp, F):
        """Of corners that lie on each other, one for all."""
        _, one_, back_ = np.unique(np.round(pp, 4), axis=0, return_index=True, return_inverse=True); nn = np.zeros((len(one_), 3)); a = np.cross(pp[F[:, 1]] - pp[F[:, 0]], pp[F[:, 2]] - pp[F[:, 0]]); [np.add.at(nn, back_.reshape(-1)[F[:, j]], a) for j in range(3)]; return unit(nn)[back_.reshape(-1)]
    ruffs = {}
    for h in HEADS:
        a, b = extra[(h, 'neck')], extra[(h, 'ruff')]; both = smooth_normals(np.concatenate([a[0], b[0]]), np.concatenate([a[3], b[3] + len(a[0])])); na, nb = both[:len(a[0])], both[len(a[0]):]; na[len(a[0]) - len(a[4]):] = a[4]; nb[len(b[0]) - len(b[4]):] = b[4]
        mid = curves[h].at(a[2])[0]; told(h, 'outward', (((a[0] - mid) * na).sum(1) > 0).mean().round(3))
        necks.add(a[0], a[1], nape(a[2], curves[h], h), a[3], na); e = joints[h][3]; g = smooth(curves[h].stops[3] + .05, curves[h].long - .1, b[2]); ruffs[h] = (b[0] - e, nb, b[1], np.stack([g, 0 * g, 0 * g, 1 - g], 1), b[3])
    step_('back'); col = 3; at, out = TAIL; out = unit(out); c0 = lean(at); d0 = turn(out); pts_ = [c0, c0 + d0 * 1.2 + V(0, .05, -1.6), V(0, 3.35, -12.5), V(0, 2.5, -18), V(0, 1.1, -24)]; cv = Curve(pts_, d0, V(0, -.3, -1), turn(V(0, math.sin(.43), -math.cos(.43))), V(0, 1, 0)); long = cv.long; c0, d0, u0, s0 = (x[0] for x in cv.at(np.array([0.]))); ring = rims['tail']; ra, rr = polar(q[ring], c0, u0, s0)
    def radius(s, a):
        k = smooth(-.6, 6, s); k = (k - smooth(-.6, 6, 0)) / (1 - smooth(-.6, 6, 0)); t = s / long; wide, high = 4.3 * (1 - smooth(.45, 1, t) * .93), 2.75 * (1 - smooth(.45, 1, t) * .93); e = wide * high / np.sqrt((high * np.sin(a)) ** 2 + (wide * np.cos(a)) ** 2); return around(ra, rr, a) * (1 - k) + e * k
    ss = W * long; SS, AA = np.meshgrid(ss, A, indexing='ij'); D = SS / K; tri = lambda x, hi: hi - abs((x % (2 * hi)) - hi)
    def sample(depth, a): o = at - out * depth[..., None]; d = (np.cos(a)[..., None] * u0 + np.sin(a)[..., None] * s0) @ tilt; t, c_, r_, n_ = body.probe(o, d, .6); side = (-np.sin(a)[..., None] * u0 + np.cos(a)[..., None] * s0) @ tilt; return np.stack([(n_ * side).sum(-1), -(n_ * out).sum(-1), (n_ * d).sum(-1)], -1), c_, r_, t
    half = np.s_[::2, ::1]; fold = tri(AA * .8 + .95, .95 * 2) - .95; n1, c1_, r1, t1 = sample(tri(D, .17), fold); down = ((D / .17).astype(int) % 2 == 1); n1[..., 1] = np.where(down, -n1[..., 1], n1[..., 1]); rows_ = int(np.searchsorted(ss, 1.4)); n2, c2, r2, t2 = sample(np.minimum(D[:rows_], .07), AA[:rows_]); k = (1 - smooth(.2, 1.1, SS[:rows_] + (lumps(SS.shape, (60, 40), 5)[:rows_] - .5))) * (t2 > 0); k = k[..., None]
    n1[:rows_] = n1[:rows_] * (1 - k) + n2 * k; c1_[:rows_] = c1_[:rows_] * (1 - k) + c2 * k; r1[:rows_] = r1[:rows_] * (1 - k[..., 0]) + r2 * k[..., 0]; x0 = col * COLS; atlas[:, x0:x0 + COLS] = c1_; rough[:, x0:x0 + COLS] = r1; z = np.maximum(n1[..., 2], .3); bumps[:, x0:x0 + COLS] = unit(np.stack([n1[..., 0] / z, n1[..., 1] / z, np.ones_like(z)], -1))
    grid = np.linspace(0, long, 61); ang = (np.arange(RING + 1) / RING * 2 - 1) * np.pi; G, AN = np.meshgrid(grid, ang, indexing='ij'); c_, d_, u_, s_ = cv.at(grid); knobs = .22 * np.maximum(0, np.cos(AN * 9)) ** 3 * (abs(AN) < 1.15) * np.maximum(0, np.sin(G * 4.2)) * smooth(1, 3, G); pts = c_[:, None] + (np.cos(AN)[..., None] * u_[:, None] + np.sin(AN)[..., None] * s_[:, None]) * (radius(G, AN) + knobs)[..., None]; m = RING + 1
    spot = np.stack([(x0 + (AN / np.pi + 1) / 2 * (COLS - 2 * PAD) + PAD) / (COLS * 4), np.clip(G / long, .0008, .9992)], -1); keep = np.arange(1, 61); pp = pts[keep].reshape(-1, 3); uu = spot[keep].reshape(-1, 2); F = []
    for k in range(len(keep) - 1): a = k * m; j = np.arange(RING); F += np.stack([np.concatenate([a + j, a + j]), np.concatenate([a + j + 1, a + m + j + 1]), np.concatenate([a + m + j + 1, a + m + j])], 1).tolist()
    i = np.argsort(ra); a = ra[i]; rl = np.concatenate([[a[-1] - 2 * np.pi], a, [a[0] + 2 * np.pi]]); src = np.concatenate([[i[-1]], i, [i[0]]]); base = len(pp); x = y = 0
    while x < len(rl) - 1 or y < RING:
        if y >= RING or (x < len(rl) - 1 and rl[x + 1] <= ang[y + 1]): F.append((base + x, base + x + 1, y)); x += 1
        else: F.append((base + x, y + 1, y)); y += 1
    pp = np.concatenate([pp, q[ring][src]]); uu = np.concatenate([uu, np.stack([(x0 + (rl / np.pi + 1) / 2 * (COLS - 2 * PAD) + PAD) / (COLS * 4), np.full(len(rl), .0008)], 1)]); F = np.array(F)[:, ::-1]; nn = smooth_normals(pp, F); nn[base:] = n[ring][src]; ww = share(pp[:, 2], len(pp)); ww[base:] = w[ring][src]
    g = smooth(0, 2.5, np.concatenate([np.repeat(grid[keep], m), np.zeros(len(rl))]))[:, None]; necks.add(pp, uu, ww, F, nn)
    write('body', *split(q, f, uv, n, w)); write('trunk', *(np.concatenate(x) for x in (necks.p, necks.n, necks.uv, necks.w, necks.f)))
    for h in HEADS: write('ruff_' + h, *ruffs[h])
    step_('pictures'); paint('trunk', atlas, np.stack([bumps[..., 0] * .5 + .5, bumps[..., 1] * .5 + .5, rough], -1)); paint('body', body.base, relief_of(shrunk(body.bump, 2048), shrunk(body.rm, 2048)))
    for h in HEADS: paint(h, shrunk(heads[h].base, 2048), relief_of(shrunk(heads[h].bump, 2048), shrunk(heads[h].rm, 2048)))
    stumps(stump, tone, curves, joints)


def head(h, src, curve):
    """A head with a jaw that moves, measured from the last joint of its neck. Returns the rim it is joined at, in the world."""
    back = V(0, .235, -BACK[h]); p, f, uv = fewer(src.p, src.f, src.uv, 26000); p, f, uv, _ = cut(p, f, uv, back, V(0, 0, -1), lambda q: q[:, 2] < 0)
    ids = np.nonzero(abs(p[:, 2] - back[2]) < 2e-4)[0]; ring = ring_of(p, f, ids); n = normals(p, f); x, y, z = p.T
    # Below the mouth, and around the hinge of the jaw, less and less.
    a = np.arctan2(y - HINGE[1], z - HINGE[2]); line = math.atan2(MOUTH - HINGE[1], .1 - HINGE[2]); deep = smooth(line + .02, line - .5, a) * smooth(-2.5, -1.5, a); front = (y < np.interp(z, (0, .1, .3, .5), (.215, .212, .205, .2))).astype(float); k = smooth(-.02, .03, z); jaw = deep * (1 - k) + front * k; jaw = T.smoother(p, f)(jaw[:, None], 4)[:, 0]; jaw = np.where(z > .05, front, jaw)
    q = (p - back) * H + NAPE; w = np.stack([1 - jaw, jaw, 0 * jaw, 0 * jaw], 1); told(h, 'rim', len(ring), 'hinge', ((HINGE - back) * H + NAPE).round(2), 'snout', q.max(0).round(2)); write(h, *split(q, f, uv, n, w)); return q + curve.at(np.array([curve.stops[3]]))[0][0], n, ring, back


def stumps(src, tone, curves, joints):
    """The torn end of each neck: one model, turned, drawn out and bent in three ways."""
    p, f, uv = fewer(src.p, src.f, src.uv, 17000); p, f, uv, _ = cut(p, f, uv, V(0, 0, -.12), V(0, 0, -1), lambda q: q[:, 2] < 1); p = p - V(AXIS[0], AXIS[1], -.095)
    for i, (h, spin, flip, long) in enumerate((('top', .38, 1, 1.), ('middle', -.22, -1, .86), ('bottom', -.5, 1, 1.12))):
        q = p * EACH * 1.045; q[:, 0] *= flip; fore = f if flip > 0 else f[:, ::-1]; u = uv if flip > 0 else uv[:, ::-1]; z = q[:, 2]; far = smooth(.3, 2.2, z); q[:, 2] *= 1 + (long - 1) * smooth(0, 1, z)
        a = np.arctan2(q[:, 0], q[:, 1]); wave = np.sin(a * 2 + i * 2.1) * .5 + np.sin(a * 3 - i * 1.3) * .35 + np.sin(a * 5 + i) * .2; q[:, 2] += wave * .42 * far; q[:, :2] *= (1 + .1 * np.sin(a * 2 - i * 1.7 + .5) * far)[:, None]; q[:, 0] += .28 * far ** 2 * (-1, .6, 1)[i]; q[:, 1] -= .2 * far ** 2
        c, s = math.cos(spin), math.sin(spin); q[:, 0], q[:, 1] = q[:, 0] * c - q[:, 1] * s, q[:, 0] * s + q[:, 1] * c; _, d, up, side = (x[0] for x in curves[h].at(np.array([curves[h].stops[3]]))); q = q[:, [0]] * side + q[:, [1]] * up + q[:, [2]] * d; n = normals(q, fore); write('stump_' + h, *split(q, fore, u, n, np.tile([1., 0, 0, 0], (len(q), 1))))
    paint('stump', tone(shrunk(src.base, 2048)), relief_of(shrunk(src.bump, 2048), shrunk(src.rm, 2048)))


if __name__ == '__main__':
    main()
