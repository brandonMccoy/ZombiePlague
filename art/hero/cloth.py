"""Cuts the hero's shirt and jeans like a tailor and lets them hang on him, so that the folds are those of real cloth.

    blender --background --python art/hero/cloth.py -- shirt|jeans

Needs art/library/hero/body.blend, and for the jeans boots.blend from gear.py. Writes art/library/hero/<name>.blend: the garment with two layers of coordinates, `fabric`, which is every
piece of cloth laid flat, in metres, and seams between the pieces. The attribute `piece` says which piece a face belongs to.
"""
import json, math, os, sys, time
import bpy, bmesh
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
LIB = os.path.join(os.path.dirname(HERE), 'library', 'hero')
J = {k: Vector(v) for k, v in json.load(open(os.path.join(LIB, 'joints.json')))['joints'].items()} if os.path.exists(os.path.join(LIB, 'joints.json')) else {}
BEGAN = time.time()


def told(*what): print(f'HERO {time.time() - BEGAN:5.1f} s', *what, flush=True)
def step(a, b, x): t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def creases(p):
    """Folds that wearing leaves in the jeans: over the thighs, around the knees and where the legs pile up on the boots. From -1, deep, to 1, high."""
    x, y, z = np.asarray(p, float).T; high = np.zeros(len(x)); rng = np.random.default_rng(5)
    for m in (-1, 1):
        q = x * m; on = q > 0; mid = np.interp(z, (.10, .25, .40, .55, .70, .85, 1.0), (.200, .172, .174, .152, .126, .104, .095)); deep = np.interp(z, (.10, .40, .70, 1.0), (-.040, -.012, -.030, -.020))
        around = np.arctan2(q - mid, -(y - deep)) * .078   # meters around the leg: 0 in front, more on the outside
        def fold(a0, z0, a1, z1, wide, much):
            """A ridge with a valley below it, from one spot to another, thinner toward its ends."""
            nonlocal high
            for turn in (-1, 0, 1):
                da, dz = a1 - a0, z1 - z0; long = math.hypot(da, dz); a, b = around + turn * .078 * math.tau - (a0 + a1) / 2, z - (z0 + z1) / 2; s = (a * da + b * dz) / long; t = (b * da - a * dz) / long * (1 if da > 0 else -1) + .10 * long * (1 - (2 * s / long) ** 2)
                high += on * np.clip(1 - (2 * s / long) ** 2, 0, 1) * much * (np.exp(-(t / wide) ** 2) - .85 * np.exp(-((t + wide * 1.7) / wide) ** 2))
        # They fan out from the crotch.
        for k, (up, far) in enumerate(((.955, .060), (.925, .075), (.895, .075), (.862, .070), (.825, .050))): fold(-.075, .880 - .012 * k, far * rng.uniform(.8, 1.1), up, .008, .55 * rng.uniform(.7, 1.1))
        # Around the knee they run from both sides toward the front, and close together behind it.
        for k in range(9): side = 1 if k % 2 else -1; z0 = .665 - .030 * k + rng.uniform(-.008, .008); fold(side * rng.uniform(.095, .125), z0 + rng.uniform(.005, .03), side * rng.uniform(.000, .035), z0 - rng.uniform(.012, .035), rng.uniform(.008, .012), rng.uniform(.6, 1.0))
        for k in range(6): z0 = .610 - .033 * k + rng.uniform(-.006, .006); fold(.245 - rng.uniform(.075, .10), z0 + rng.uniform(-.012, .012), .245 + rng.uniform(.07, .10), z0 + rng.uniform(-.012, .012), .009, rng.uniform(.6, .95))
        # Over the boots the legs are too long and pile up.
        for k in range(10): z0 = .335 - .021 * k + rng.uniform(-.006, .006); a0 = rng.uniform(0, .078 * math.tau); far = rng.uniform(.10, .17); fold(a0, z0, a0 + far, z0 + rng.uniform(-.030, .030), rng.uniform(.008, .012), rng.uniform(.6, 1.0))
        # Below the seat.
        for k in range(3): fold(.150, .815 - .028 * k, .285, .835 - .034 * k, .009, .6 - .1 * k)
    return np.clip(high, -1, 1.2)


def cut(bm, spot, way, where, seam=True, clear=0):
    """Slits the cloth along a plane, where `where` says so of the middle of a face. `clear` 1 drops what lies in front of the plane."""
    faces = [f for f in bm.faces if where(f.calc_center_median())]
    geom = list({v for f in faces for v in f.verts}) + list({e for f in faces for e in f.edges}) + faces
    done = bmesh.ops.bisect_plane(bm, geom=geom, dist=1e-5, plane_co=spot, plane_no=way, clear_outer=clear > 0, clear_inner=clear < 0)
    if seam:
        for e in done['geom_cut']:
            if isinstance(e, bmesh.types.BMEdge) and e.is_valid: e.seam = True


def cut_line(bm, field, where):
    """Slits the cloth where `field` is 0, which need not be flat."""
    faces = [f for f in bm.faces if where(f.calc_center_median())]; edges = {e for f in faces for e in f.edges}
    on = {}
    for e in list(edges):
        a, b = e.verts; p, q = field(a.co), field(b.co)
        for v, x in ((a, p), (b, q)):
            if abs(x) < 2e-4: on[v] = 1
        if p * q < 0 and abs(p) >= 2e-4 and abs(q) >= 2e-4: on[bmesh.utils.edge_split(e, a, p / (p - q))[1]] = 1
    for f in faces:
        vs = [v for v in f.verts if v in on]
        if len(vs) != 2: continue
        shared = next((e for e in vs[0].link_edges if e.other_vert(vs[0]) is vs[1]), None)
        if shared: shared.seam = True
        else:
            bmesh.utils.face_split(f, vs[0], vs[1]); next(e for e in vs[0].link_edges if e.other_vert(vs[0]) is vs[1]).seam = True


def body_part(keep, times=1):
    bm = bmesh.new(); bm.from_mesh(bpy.data.objects['body'].data)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not keep(v.co)], context='VERTS')
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    # Only the largest part: ears and such are no cloth.
    seen, best = set(), []
    for v in bm.verts:
        if v in seen: continue
        heap, part = [v], []; seen.add(v)
        while heap:
            a = heap.pop(); part.append(a)
            for e in a.link_edges:
                b = e.other_vert(a)
                if b not in seen: seen.add(b); heap.append(b)
        if len(part) > len(best): best = part
    best = set(best); bmesh.ops.delete(bm, geom=[v for v in bm.verts if v not in best], context='VERTS')
    for _ in range(times): bmesh.ops.subdivide_edges(bm, edges=bm.edges, cuts=1, use_grid_fill=True, smooth=.6)
    return bm


def arrays(bm):
    bm.verts.index_update(); bm.verts.ensure_lookup_table()
    return np.array([v.co for v in bm.verts]), np.array([[v.index for v in e.verts] for e in bm.edges])


def relax(co, edges, times, amount=.5, fixed=None):
    count = np.bincount(edges.ravel(), minlength=len(co))[:, None]
    for _ in range(times):
        s = np.zeros_like(co)
        np.add.at(s, edges[:, 0], co[edges[:, 1]]); np.add.at(s, edges[:, 1], co[edges[:, 0]])
        new = co + (s / np.maximum(count, 1) - co) * amount
        if fixed is not None: new[fixed] = co[fixed]
        co = new
    return co


def put(bm, co):
    for v, c in zip(bm.verts, co): v.co = c


def clear_of(co, gap, things=()):
    """Moves points out of the body until they are `gap` away from it."""
    vs, fs = [], []
    for o in things or [bpy.data.objects['body']]: k = len(vs); vs += [v.co for v in o.data.vertices]; fs += [[i + k for i in p.vertices] for p in o.data.polygons if not things or p.center.z > .035]
    tree = BVHTree.FromPolygons(vs, fs)
    out = co.copy()
    for i, c in enumerate(co):
        hit, normal, _, far = tree.find_nearest(Vector(c))
        d = (Vector(c) - hit).dot(normal); g = gap[i] if np.ndim(gap) else gap
        if d < g: out[i] = np.array(Vector(c) + normal * (g - d))
    return out


def flatten(o, up):
    """Lays every piece flat, in metres. `up(piece middle)` gives the direction on the body that is up on the piece, and where it is 0."""
    bpy.context.view_layer.objects.active = o; bpy.ops.object.select_all(action='DESELECT'); o.select_set(True)
    me = o.data
    while me.uv_layers: me.uv_layers.remove(me.uv_layers[0])
    me.uv_layers.new(name='fabric')
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.unwrap(method='MINIMUM_STRETCH', fill_holes=False, iterations=30, margin=.01)
    bpy.ops.object.mode_set(mode='OBJECT')
    bm = bmesh.new(); bm.from_mesh(me); uv = bm.loops.layers.uv['fabric']; piece = bm.faces.layers.int.new('piece'); bm.faces.ensure_lookup_table()
    seen, n = set(), 0
    for f in bm.faces:
        if f in seen: continue
        heap, part = [f], []; seen.add(f)
        while heap:
            a = heap.pop(); part.append(a)
            for e in a.edges:
                if e.seam: continue
                for b in e.link_faces:
                    if b not in seen: seen.add(b); heap.append(b)
        n += 1
        L = [l for a in part for l in a.loops]; q = np.array([l[uv].uv for l in L]); p = np.array([l.vert.co for l in L])
        mid = p.mean(0); way, zero = up(mid); h = p @ np.array(way) - zero
        flat = lambda a: abs(sum(a.loops[i][uv].uv.x * a.loops[(i + 1) % len(a.loops)][uv].uv.y - a.loops[(i + 1) % len(a.loops)][uv].uv.x * a.loops[i][uv].uv.y for i in range(len(a.loops)))) / 2
        k = math.sqrt(sum(a.calc_area() for a in part) / max(1e-12, sum(flat(a) for a in part)))
        q = (q - q.mean(0)) * k
        grad = np.linalg.lstsq(np.c_[q, np.ones(len(q))], h, rcond=None)[0][:2]
        turn = math.pi / 2 - math.atan2(grad[1], grad[0]); c, s = math.cos(turn), math.sin(turn)
        q = q @ np.array([[c, s], [-s, c]])
        low = h < np.quantile(h, .15); q[:, 1] += (h[low] - q[low, 1]).mean()
        for l, c in zip(L, q): l[uv].uv = c
        for a in part: a[piece] = n
        # How much the flat piece had to stretch.
        edges = [(l[uv].uv - l.link_loop_next[uv].uv).length / max(1e-9, l.edge.calc_length()) for a in part[::7] for l in a.loops]
        told('piece', n, 'middle', mid.round(2), 'size', np.ptp(q, 0).round(3), 'faces', len(part), 'stretch', np.quantile(edges, [.05, .5, .95]).round(2))
    bm.to_mesh(me); bm.free()


def hang(o, pin, frames, grow, stiff, bend, mass, others=()):
    """Drops the cloth on the body. `pin` holds every corner by 0 to 1, `grow` is how much longer the cloth is than its cut."""
    g = o.vertex_groups.new(name='pin')
    for i in np.nonzero(pin > .001)[0]: g.add([int(i)], float(pin[i]), 'REPLACE')
    s = o.vertex_groups.new(name='grow'); s.add(range(len(o.data.vertices)), 1, 'REPLACE')
    for b in [bpy.data.objects['body'], *others]:
        c = b.modifiers.new('c', 'COLLISION') if not b.collision else None
        b.collision.thickness_outer, b.collision.cloth_friction, b.collision.damping = .003, 12, .2
    m = o.modifiers.new('cloth', 'CLOTH'); c = m.settings
    c.quality, c.mass, c.air_damping = 5, mass, 2
    c.tension_stiffness = c.compression_stiffness = stiff; c.shear_stiffness = stiff * .4; c.bending_stiffness = bend
    c.tension_damping = c.compression_damping = 12; c.shear_damping = 8; c.bending_damping = 1.5
    c.vertex_group_mass, c.pin_stiffness = 'pin', 4
    c.shrink_min = -grow
    m.collision_settings.collision_quality, m.collision_settings.distance_min, m.collision_settings.use_self_collision = 2, .003, False
    m.point_cache.frame_start, m.point_cache.frame_end = 1, frames
    sc = bpy.context.scene
    for f in range(1, frames + 1):
        sc.frame_set(f)
        if f % 10 == 0: told('frame', f)
    dep = bpy.context.evaluated_depsgraph_get(); e = o.evaluated_get(dep).data
    co = np.empty(len(e.vertices) * 3); e.vertices.foreach_get('co', co)
    o.modifiers.clear(); o.data.vertices.foreach_set('co', co); o.vertex_groups.clear(); o.data.update()
    told('hung')


def ring(o, near):
    """Corners on open edges, where `near` says so."""
    bm = bmesh.new(); bm.from_mesh(o.data); bm.verts.ensure_lookup_table()
    out = np.array([any(e.is_boundary for e in v.link_edges) and near(v.co) for v in bm.verts]); bm.free()
    return out


def around(o, seeds, reach):
    """How close every corner is to `seeds`, 1 on them and 0 at `reach`."""
    from mathutils.kdtree import KDTree
    co = [v.co for v in o.data.vertices]; tree = KDTree(int(seeds.sum()))
    for i in np.nonzero(seeds)[0]: tree.insert(co[i], int(i))
    tree.balance()
    return np.array([max(0, 1 - tree.find(c)[2] / reach) for c in co])


WAIST = 1.028   # where the shirt goes into the jeans


def shirt():
    arm, elbow, hand = J['armL'], J['foreL'], J['handL']
    up_, fore = (elbow - arm).normalized(), (hand - elbow).normalized()
    m = lambda c: Vector((abs(c.x), c.y, c.z))
    end = elbow + fore * .055  # the sleeve is rolled to here
    def keep(c):
        c = m(c)
        if (c - arm).dot(up_) > .1 and c.x > .25: return (c - end).dot(fore) < .03
        return .955 < c.z < 1.56 and (c - end).dot(fore) < .03
    bm = body_part(keep)
    every = lambda c: True
    for s in (1, -1):
        w = Vector((s, 1, 1))
        cut(bm, end * w, fore * w, lambda c: c.x * s > .25, clear=1, seam=False)
    cut(bm, (0, 0, .975), (0, 0, 1), lambda c: c.z < 1.02 and abs(c.x) < .22, clear=-1, seam=False)
    # The neck: high at the back, open in front down to the breastbone.
    cut(bm, (0, .03, 1.528), (0, -.30, 1), lambda c: c.z > 1.42 and abs(c.x) < .15, clear=1, seam=False)
    for s in (1, -1):
        a, b, c_ = Vector((0, -.16, 1.385)), Vector((s * .078, -.055, 1.50)), Vector((s * .02, -.4, 1.40))
        n = (b - a).cross(Vector((0, 1, 0))).normalized(); n = n if n.z > 0 else -n
        cut(bm, a, n, lambda c: c.x * s > -1e-4 and abs(c.x) < .09 and c.z > 1.36 and c.y < -.02, clear=1, seam=False)
    co, edges = arrays(bm)
    told('cut', len(co))
    # The body's shape is lost under cloth: wide and even around the trunk, a tube on each arm.
    x = np.abs(co[:, 0]); way = np.array(up_); a0 = np.array(arm)
    mirror = np.stack([x, co[:, 1], co[:, 2]], 1); along = (mirror - a0) @ way
    reach = np.array(elbow - arm) @ way; t = np.clip(along / reach, 0, 1); fw = np.array(fore)
    past = (mirror - np.array(elbow)) @ fw
    is_arm = step(.03, .10, along) * step(.20, .235, x)
    axis = np.where((past > 0)[:, None], np.array(elbow) + np.maximum(past, 0)[:, None] * fw, a0 + np.clip(along, 0, reach)[:, None] * way)
    d = mirror - axis; r = np.linalg.norm(d, axis=1, keepdims=True)
    tube = axis + d / np.maximum(r, 1e-6) * np.maximum(r + .008, .066 - .002 * t[:, None])
    z = co[:, 2]
    wide = np.interp(z, [.97, 1.03, 1.07, 1.15, 1.3, 1.42, 1.5], [.158, .166, .186, .194, .197, .19, .12]); front = np.interp(z, [.97, 1.03, 1.08, 1.2, 1.32, 1.42, 1.5], [-.152, -.156, -.178, -.180, -.176, -.145, -.09]); back = np.interp(z, [.97, 1.03, 1.08, 1.2, 1.35, 1.45, 1.5], [.075, .078, .098, .102, .104, .098, .06])
    mid = (front + back) / 2; deep = (back - front) / 2
    e = np.sqrt((x / wide) ** 2 + (np.abs(co[:, 1] - mid) / deep) ** 2)
    trunk = mirror.copy(); grow = np.maximum(1, 1 / np.maximum(e, .3)); trunk[:, 0] *= 1 + (grow - 1); trunk[:, 1] = mid + (mirror[:, 1] - mid) * grow
    level = 1 - step(1.36, 1.47, z); trunk = mirror + (trunk - mirror) * level[:, None]
    new = trunk * (1 - is_arm[:, None]) + tube * is_arm[:, None]; new[:, 0] *= np.sign(co[:, 0])
    rim = np.zeros(len(co), bool); rim[[v.index for v in bm.verts if v.is_boundary]] = True
    new = relax(new, edges, 14, fixed=rim); new = clear_of(new, .009); new = relax(new, edges, 5, fixed=rim)
    put(bm, clear_of(new, .007))
    # Seams: middle of the front, both sides, armholes, the yoke in front and behind, and under the sleeves.
    trunk_ = lambda c: abs(c.x) < .24 and not ((m(c) - arm).dot(up_) > .06)
    cut(bm, (0, 0, 0), (1, 0, 0), lambda c: c.y < -.02 and abs(c.x) < .05)
    for s in (1, -1):
        w = Vector((s, 1, 1)); hole = Vector((.196, 0, 1.40)) * w; tilt = Vector((.93, 0, .30)).normalized() * w
        cut(bm, hole, tilt, lambda c: c.x * s > .1 and c.z > 1.25)
        body_side = lambda c: c.x * s > .1 and (c - hole).dot(tilt) < 0
        cut(bm, (0, -.028, 0), (0, 1, 0), lambda c: body_side(c) and c.z < 1.36)
        cut(bm, Vector((0, -.066, 1.474)), Vector((s * .16, -.45, 1)).normalized(), lambda c: body_side(c) and c.z > 1.40 and c.y < -.02 or (0 < c.x * s <= .1 and c.y < -.02 and c.z > 1.42))
        under = up_.cross(Vector((0, 1, 0))).normalized() * w; low = lambda c: (c - hole).dot(tilt) > 0 and c.x * s > .1
        # Below the arm, on its lower side only.
        side = Vector((0, 1, 0))
        nrm = up_.cross(Vector((0, 1, 0))).normalized(); nrm = nrm if nrm.z < 0 else -nrm
        bend = fore.cross(nrm).normalized(); bend = bend if bend.y > 0 else -bend
        def field(c):
            c = m(c); past = (c - elbow).dot(fore); t = float(step(-.05, .05, past)); n = (side * (1 - t) + bend * t).normalized()
            axis = elbow + fore * past if past > 0 else arm + up_ * (c - arm).dot(up_)
            return (c - axis).dot(n) - .004
        cut_line(bm, field, lambda c, n=nrm: low(c) and (m(c) - (arm if (m(c) - elbow).dot(fore) < 0 else elbow)).dot(n) > 0)
    cut(bm, (0, .06, 1.432), (0, 0, 1), lambda c: c.y > -.01 and abs(c.x) < .215 and c.z > 1.38 and (abs(c.x) - .196) * .93 + (c.z - 1.40) * .3 < 0)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=.0006); bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    o = made(bm, 'shirt'); told('shirt', len(o.data.vertices))
    def up(mid):
        if abs(mid[0]) > .23: v = -up_; v = Vector((v.x * np.sign(mid[0]), v.y, v.z)); return v, v.dot(elbow * Vector((np.sign(mid[0]), 1, 1))) - 1.24
        return ((0, 1, 0), 0) if mid[2] > 1.46 else ((0, 0, 1), 0)
    flatten(o, up)
    waist, cuffs = ring(o, lambda c: c.z < 1.0), ring(o, lambda c: abs(c.x) > .3); neck = ring(o, lambda c: c.z > 1.37 and abs(c.x) < .15)
    z = np.array([v.co.z for v in o.data.vertices]); x = np.abs([v.co.x for v in o.data.vertices])
    pin = np.maximum.reduce([step(WAIST + .012, WAIST - .012, z) * (x < .2), around(o, cuffs, .035), around(o, neck, .03)])
    return o, dict(pin=pin, frames=60, grow=.045, stiff=18, bend=.06, mass=.12)


def jeans():
    hip, knee, foot = J['thighL'], J['calfL'], J['footL']
    m = lambda c: Vector((abs(c.x), c.y, c.z))
    bm = body_part(lambda c: .06 < c.z < 1.07 and abs(c.x) < .33 and not (c.z > .9 and abs(c.x) > .24))
    cut(bm, (0, -.05, 1.034), (0, -.10, 1), lambda c: c.z > 1.0, clear=1, seam=False)
    cut(bm, (0, -.0, .112), (0, -.20, 1), lambda c: c.z < .2, clear=-1, seam=False)
    co, edges = arrays(bm); z = co[:, 2]; x = np.abs(co[:, 0])
    crotch = float(min(v.co.z for v in bm.verts if abs(v.co.x) < .004)); told('crotch', round(crotch, 3), len(co))
    side = np.sign(co[:, 0]); side[side == 0] = 1
    ax = np.array([np.interp(z, [foot.z, knee.z, hip.z], [getattr(p, 'xyz'[i]) for p in (foot, knee, hip)]) for i in range(3)]).T
    # A wide straight leg: 21 cm at the thigh, 16 at the knee, 17 at the hem, and it hangs over the shin.
    ax[:, 0] += np.interp(z, [.1, .5, .8], [.004, .0, .0]); ax[:, 1] += np.interp(z, [.1, .3, .5, .8], [-.012, .004, .0, -.010])
    mirror = np.stack([x, co[:, 1], z], 1); d = (mirror - ax)[:, :2]; r = np.linalg.norm(d, axis=1)
    want = np.interp(z, [.1, .2, .35, .53, .65, .78, .9], [.074, .078, .079, .078, .084, .094, .095])
    leg = 1 - step(crotch - .10, crotch + .02, z)
    grow = np.maximum(r + .009, want); new = mirror.copy(); new[:, :2] = ax[:, :2] + d / np.maximum(r, 1e-6)[:, None] * (r + (grow - r) * leg)[:, None]
    new[:, 0] = np.maximum(new[:, 0], np.where(z < crotch - .004, .006, 0)); mid = np.abs(co[:, 0]) < 1e-4
    new[:, 0] = np.where(mid, 0, new[:, 0] * side)
    rim = np.zeros(len(co), bool); rim[[v.index for v in bm.verts if v.is_boundary and v.co.z > .9]] = True
    # The crotch hangs a little lower than the body.
    new[:, 2] -= .035 * step(.10, .0, x) * step(crotch + .13, crotch + .01, z) * step(crotch - .16, crotch - .01, z)
    new = clear_of(new, .006); new = relax(new, edges, 12, fixed=rim); new = clear_of(new, .006); new = relax(new, edges, 4, fixed=rim); new = clear_of(new, .0045); new[mid, 0] = 0; low = float(new[mid, 2].min())
    put(bm, new)
    boot = [o for o in bpy.data.objects if o.name.startswith('boot')]; new = np.array([v.co for v in bm.verts])
    for _ in range(4):
        low_ = np.nonzero(new[:, 2] < .19)[0]; new[low_] = clear_of(new[low_], .005, boot); smoothed = relax(new, edges, 3); new[low_, :2] = smoothed[low_, :2]
    put(bm, new)
    # Seams: front and back middle, outside and inside of each leg, and the yoke over the seat.
    cut(bm, (0, 0, 0), (1, 0, 0), lambda c: abs(c.x) < .05 and c.z > low - .01)
    for s in (1, -1):
        line = lambda q: float(np.interp(q, [foot.z, knee.z, .80, .97, 1.05], [foot.y + .012, knee.y + .008, -.012, -.016, -.022]))
        cut_line(bm, lambda c: c.y - line(c.z), lambda c: c.x * s > 0 and not (c.z > low + .015 and abs(c.x) < .10))
        cut(bm, Vector((0, .06, .945)), Vector((-s * .16, 0, 1)).normalized(), lambda c: c.x * s > 0 and c.y > line(c.z) - .002 and c.z > .9)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=.0006); bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    o = made(bm, 'jeans'); told('jeans', len(o.data.vertices))
    flatten(o, lambda mid: ((0, 0, 1), 0))
    z = np.array([v.co.z for v in o.data.vertices]); hem = ring(o, lambda c: c.z < .2)
    pin = np.maximum(step(.985, 1.005, z), step(0, .4, around(o, hem, .038)))
    return o, dict(others=[bpy.data.objects[n] for n in ('bootL', 'bootR')], pin=pin, frames=60, grow=.065, stiff=30, bend=.2, mass=.25)


def made(bm, name):
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    return o


if __name__ == '__main__':
    name, *more = sys.argv[sys.argv.index('--') + 1:]
    bpy.ops.wm.open_mainfile(filepath=os.path.join(LIB, 'body.blend'))
    if name == 'jeans':
        with bpy.data.libraries.load(os.path.join(LIB, 'boots.blend')) as (had, get): get.objects = ['bootL', 'bootR']
        for b in get.objects: bpy.context.scene.collection.objects.link(b)
    o, how = {'shirt': shirt, 'jeans': jeans}[name]()
    if 'flat' not in more: hang(o, **how)
    told('hung', np.array(o.bound_box).min(0).round(3), np.array(o.bound_box).max(0).round(3))
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(LIB, name + ('-flat' if 'flat' in more else '') + '.blend'), compress=True)
