"""Puts the hero together: drops skin that clothes hide, lays every surface on one sheet, and says which bones move what.

    blender --background --python art/hero/assemble.py

Needs body, shirt, jeans, boots, gear, details and hair (.blend). Writes art/library/hero/hero.blend with three meshes on one skeleton: `player`,
`player.band` (the bandolier) and `player.shades` (the sunglasses), whose uv `UVMap` is the sheet that paint.py paints. Attributes for paint.py:
uv `fabric` and `src`, and on faces `part`, an index into the names in parts.json.
"""
import json, math, os, sys
import bpy, bmesh
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE)); sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
from cloth import LIB, creases, step, told
from kit import tree_of
import people as P

V = Vector
# How sharp each kind of surface is on the sheet, compared with cloth.
SHARP = {'skin': 1.25, 'eyes': 3.2, 'brows': 1.6, 'lashes': 1.2, 'jeans': .82, 'strap': 1.0, 'belt': 1.5, 'boot': 1.05, 'sole': .7, 'welt': .8, 'plastic': 1.3, 'lens': .5, 'nickel': 1.1, 'steel': 1.6, 'shell': .8, 'lace': .9, 'loop': 1.1, 'button': 1.6}
HAIR = (.46, .30)   # of the sheet's metres, for the pictures of locks


def bring(file, want):
    with bpy.data.libraries.load(os.path.join(LIB, file + '.blend')) as (had, get): get.objects = [n for n in had.objects if want(n)]
    for o in get.objects: bpy.context.scene.collection.objects.link(o)
    return get.objects


def hide_skin(body, others):
    """Drops skin that nobody can see, with some to spare where clothes move."""
    tree = tree_of(others); me = body.data; rng = np.random.default_rng(1); d = rng.normal(size=(40, 3)); d /= np.linalg.norm(d, axis=1, keepdims=True); ways = [V(x) for x in d]
    seen = set()
    for v in me.vertices:
        p = v.co + v.normal * .0015
        for w in ways:
            if w.dot(v.normal) > .15 and tree.ray_cast(p, w, .5)[0] is None: seen.add(v.index); break
    # Nobody looks up his trouser legs.
    seen = {i for i in seen if me.vertices[i].co.z > 1.1 or abs(me.vertices[i].co.x) > .3}
    for _ in range(2): seen |= {i for e in me.edges if e.vertices[0] in seen or e.vertices[1] in seen for i in e.vertices}
    bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table(); bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.index not in seen], context='VERTS'); bm.to_mesh(me); bm.free(); told('skin left', len(me.polygons))


def lay_flat(o, look):
    """Gives a mesh its coordinates in metres of the sheet, by its own cloth coordinates or by unfolding it."""
    me = o.data; k = SHARP.get(look, 1); have = [l.name for l in me.uv_layers]
    if look in ('skin', 'eyes', 'brows', 'lashes'):
        me.uv_layers[0].name = 'src'; src = np.empty(len(me.loops) * 2, np.float32); me.uv_layers['src'].data.foreach_get('uv', src)
        l = me.uv_layers.new(name='UVMap'); l.data.foreach_set('uv', src); me.uv_layers.active = l
    elif look in ('shirt', 'jeans'):
        f = np.empty(len(me.loops) * 2, np.float32); me.uv_layers['fabric'].data.foreach_get('uv', f); l = me.uv_layers.new(name='UVMap'); l.data.foreach_set('uv', f); me.uv_layers.active = l
    else:
        l = me.uv_layers.new(name='UVMap'); me.uv_layers.active = l
        for x in bpy.context.selected_objects: x.select_set(False)
        bpy.context.view_layer.objects.active = o; o.select_set(True); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=.001, scale_to_bounds=False); bpy.ops.object.mode_set(mode='OBJECT')
    # The same size on the sheet everywhere on a piece, island by island. The face is the sharpest.
    bm = bmesh.new(); bm.from_mesh(me); uv = bm.loops.layers.uv['UVMap']; bm.faces.ensure_lookup_table(); seen = set()
    key = lambda l_: (l_.vert.index, round(l_[uv].uv.x, 5), round(l_[uv].uv.y, 5)); at = {}
    for f in bm.faces:
        for l_ in f.loops: at.setdefault(key(l_), []).append(f)
    if look not in ('shirt', 'jeans'):
        size = lambda f: abs(sum(a[uv].uv.x * b[uv].uv.y - b[uv].uv.x * a[uv].uv.y for a, b in zip(f.loops, [*f.loops[1:], f.loops[0]]))) / 2
        even = math.sqrt(sum(f.calc_area() for f in bm.faces) / max(1e-14, sum(size(f) for f in bm.faces)))
        for f in bm.faces:
            if f in seen: continue
            heap, part = [f], []; seen.add(f)
            while heap:
                a = heap.pop(); part.append(a)
                for l_ in a.loops:
                    for b in at[key(l_)]:
                        if b not in seen: seen.add(b); heap.append(b)
            real = sum(a.calc_area() for a in part); drawn = 0
            for a in part: drawn += size(a)
            z = np.mean([a.calc_center_median().z for a in part]); grow = min(math.sqrt(real / max(drawn, 1e-14)), even * (3 if 'src' in have or look in ('skin', 'eyes', 'brows', 'lashes') else 1.05)) * k * (1.65 if look == 'skin' and z > 1.45 else 1); done = set()
            for a in part:
                for l_ in a.loops: l_[uv].uv *= grow
    else:
        for f in bm.faces:
            for l_ in f.loops: l_[uv].uv *= k
    bm.to_mesh(me); bm.free()


def weights_of(body):
    """The skin's own weights, folded into the joints of the game."""
    owner = {src: b for b, (_, many) in P.BONES.items() for src in many}; names = [g.name for g in body.vertex_groups]; at = {b: i for i, b in enumerate(P.BONES)}; w = np.zeros((len(body.data.vertices), len(at)))
    for v in body.data.vertices:
        for g in v.groups:
            if names[g.group] in owner: w[v.index, at[owner[names[g.group]]]] += g.weight
    return w / np.maximum(w.sum(1, keepdims=True), 1e-6), at


def follow(o, tree, faces, co, w, smooth=0):
    """Weights of the nearest skin for every corner of a piece."""
    out = np.zeros((len(o.data.vertices), w.shape[1]))
    for v in o.data.vertices:
        hit, _, f, _ = tree.find_nearest(v.co); ids = list(faces[f]); d = np.array([1 / max(1e-5, (hit - co[i]).length) for i in ids]); out[v.index] = (w[ids] * d[:, None]).sum(0) / d.sum()
    if smooth:
        e = np.array([x.vertices for x in o.data.edges]); n = np.bincount(e.ravel(), minlength=len(out))[:, None]
        for _ in range(smooth): s = np.zeros_like(out); np.add.at(s, e[:, 0], out[e[:, 1]]); np.add.at(s, e[:, 1], out[e[:, 0]]); out = out * .5 + s / np.maximum(n, 1) * .5
    return out


def press(cloth, covers, reach, gap):
    """Pushes cloth in below what lies on it, so that no fold comes through."""
    tree = tree_of(covers); me = cloth.data; ways = [v.normal.copy() for v in me.vertices]; need = np.zeros(len(ways))
    for i, v in enumerate(me.vertices):
        hit, no, _, _ = tree.ray_cast(v.co + ways[i] * reach, -ways[i], reach + gap * 2)
        if hit and no.dot(ways[i]) > .4: need[i] = max(0, (v.co - hit).dot(ways[i]) + gap)
    e = np.array([x.vertices for x in me.edges]); near = need.copy()
    np.maximum.at(near, e[:, 0], need[e[:, 1]] * .6); np.maximum.at(near, e[:, 1], need[e[:, 0]] * .6)
    for v, w, d in zip(me.vertices, ways, near): v.co -= w * float(d)
    me.update(); told(cloth.name, 'pressed in at', int((need > 0).sum()), 'corners, at most', near.max().round(4))


def settle(shirt, jeans, collar, band):
    """Tucks the shirt in, takes the worst crumples out of the trouser legs, and lays the collar over the bandolier."""
    bm = bmesh.new(); bm.from_mesh(shirt.data); bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.calc_center_median().z < 1.012], context='FACES'); bm.to_mesh(shirt.data); bm.free()
    me = jeans.data; co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3).astype(float); e = np.array([x.vertices for x in me.edges]); n = np.bincount(e.ravel(), minlength=len(co))[:, None]; much = (step(.62, .42, co[:, 2]) * (.55 + .45 * step(.105, .16, co[:, 2])))[:, None]
    for k in range(60):   # there and back again, which keeps the width
        s = np.zeros_like(co); np.add.at(s, e[:, 0], co[e[:, 1]]); np.add.at(s, e[:, 1], co[e[:, 0]]); co += (s / n - co) * much * (.5 if k % 2 == 0 else -.515 if k < 14 else -.44)
    co[:, 2] += .020 * step(.40, .12, co[:, 2]); me.vertices.foreach_set('co', co.astype(np.float32).ravel()); me.update()
    tree = tree_of([o.name for o in band]); cloth_ = tree_of([shirt.name]); vs = [v.co.copy() for v in collar.data.vertices]; ways, need = [], np.zeros(len(vs))
    for i, p in enumerate(vs):
        hit, no, _, _ = cloth_.find_nearest(p); ways.append(no if no.z > -.2 else -no); top = tree.ray_cast(p + ways[i] * .05, -ways[i], .075)[0]
        if top: need[i] = max(0, (top - p).dot(ways[i]) + .0028)
    kd = KDTree(len(vs)); [kd.insert(p, i) for i, p in enumerate(vs)]; kd.balance(); need = np.array([max(need[i] for _, i, _ in kd.find_range(p, .007)) for p in vs]); told('collar lifted', need.max().round(4))
    for _ in range(3): need = np.array([max(need[k], np.mean([need[i] for _, i, _ in kd.find_range(p, .010)])) for k, p in enumerate(vs)])
    for v, w, d in zip(collar.data.vertices, ways, need): v.co += w * float(d)


def main():
    bpy.ops.wm.open_mainfile(filepath=os.path.join(LIB, 'body.blend'))
    for o in list(bpy.data.objects):
        if o.name == 'teeth': bpy.data.objects.remove(o)
    get = lambda n: bpy.data.objects[n]; body = get('body')
    shirt, = bring('shirt', lambda n: n == 'shirt'); jeans, = bring('jeans', lambda n: n == 'jeans'); bring('boots', lambda n: n.startswith('boot'))
    gear = bring('gear', lambda n: n.split('.')[0] in ('band', 'shades', 'belt') or n.startswith('jeans.loop')); extra = bring('details', lambda n: '.' in n); hair, = bring('hair', lambda n: n == 'hair')
    settle(shirt, jeans, get('shirt.collar'), [o for o in gear if o.name.startswith('band')])
    press(shirt, [o.name for o in extra if o.name.startswith(('shirt.pocketL', 'shirt.pocketR', 'shirt.placket'))], .012, .0028); press(shirt, ['band.back', 'band.front'], .030, .0062)
    me = jeans.data; ways = [v.normal.copy() for v in me.vertices]; much = creases([v.co for v in me.vertices]) * .0055
    much = np.where([v.co.z < .24 for v in me.vertices], np.maximum(much, 0), much)   # the boots are right below
    for v, w, d in zip(me.vertices, ways, much): v.co += w * float(d)
    me.update(); press(jeans, [o.name for o in extra if o.name.startswith('jeans')], .012, .0028)
    # Weights first, from the whole skin.
    w, at = weights_of(body); co = [v.co.copy() for v in body.data.vertices]; faces = [tuple(p.vertices) for p in body.data.polygons if not (p.center.z < 1.2 and abs(p.center.x) > .33)]; skin = BVHTree.FromPolygons(co, faces)
    arms = np.array([at[b] for b in at if b[:-1] in ('fore', 'hand', 'grip')]); no_hands = w.copy(); W = {'body': w}; only = lambda b, n: np.eye(len(at))[[at[b]] * n]
    for o in (shirt, jeans): W[o.name] = follow(o, skin, faces, co, no_hands, 10)
    # The sleeves end in the cuffs, so there they go along with the forearm.
    J = {k: np.array(v) for k, v in json.load(open(os.path.join(LIB, 'joints.json')))['joints'].items()}; p = np.array([v.co for v in shirt.data.vertices])
    for s in 'LR': d = J['hand' + s] - J['fore' + s]; t = step(-.055, .0, (p - J['fore' + s]) @ (d / np.linalg.norm(d))) * (np.abs(p[:, 0]) > .28) * (np.sign(p[:, 0]) == np.sign(J['fore' + s][0])); W['shirt'] = W['shirt'] * (1 - t[:, None]) + only('fore' + s, len(p)) * t[:, None]
    z_belt = lambda o: np.array([v.co.z for v in o.data.vertices])
    cloth = {n: (BVHTree.FromPolygons([v.co for v in get(n).data.vertices], [tuple(p.vertices) for p in get(n).data.polygons]), [tuple(p.vertices) for p in get(n).data.polygons], [v.co.copy() for v in get(n).data.vertices]) for n in ('shirt', 'jeans')}
    for o in [*gear, *extra]:
        n = o.name; under = 'jeans' if n.startswith('jeans') else 'shirt'; t, f, c = cloth[under]
        if n.startswith('shades'): W[n] = only('head', len(o.data.vertices))
        elif n.startswith('belt') or n.startswith('jeans.loop'): W[n] = only('hips', len(o.data.vertices))
        else:
            W[n] = follow(o, t, f, c, W[under])
            if n.startswith('shirt.cuff'): W[n] = only('fore' + n[-1], len(o.data.vertices))   # it sits right below the elbow
            hard = n.startswith('band') and n.split('.')[1].startswith(('rivet', 'stud', 'shell', 'head', 'tip', 'loop', 'buckle', 'edge')) or 'button' in n
            if hard: W[n][:] = W[n].mean(0)   # metal does not bend
            if n.startswith('band') and n.split('.')[1] in ('holster', 'hang', 'welt', 'catch', 'snap', 'pouch', 'flap', 'snap2', 'grip', 'frame', 'hammer', 'barrel', 'screw0', 'screw1', 'screw2'): W[n] = only('hips', len(o.data.vertices))
    # What is tucked in, buckled or hung at the waist moves with the hips alone.
    for n in ('shirt', 'jeans', *[o.name for o in [*gear, *extra] if o.name.startswith(('band', 'shirt', 'jeans'))]):
        z = z_belt(get(n)); t = (1 - step(1.03, 1.13, z)) * step(.90, .99, z); W[n] = W[n] * (1 - t[:, None]) + only('hips', len(z)) * t[:, None]
    for s in 'LR':
        o = get('boot' + s); z = z_belt(o); t = step(.10, .165, z)[:, None]; W[o.name] = only('foot' + s, len(z)) * (1 - t) + only('calf' + s, len(z)) * t
    z = z_belt(hair); t = step(1.60, 1.47, z)[:, None]; W['hair'] = only('head', len(z)) * (1 - t * .5) + only('neck', len(z)) * t * .5
    for n in ('eyes', 'brows', 'lashes'): W[n] = only('head', len(get(n).data.vertices))
    hide_skin(body, [o.name for o in bpy.data.objects if o.name.split('.')[0] in ('shirt', 'jeans', 'bootL', 'bootR')])
    # The skin lost corners, so its weights are looked up again by place.
    kd = KDTree(len(co)); [kd.insert(c, i) for i, c in enumerate(co)]; kd.balance(); W['body'] = np.array([w[kd.find(v.co)[1]] for v in body.data.vertices])
    # The sheet. The right boot shares the left one's place.
    parts, looks = [], []; order = [body, *[get(n) for n in ('eyes', 'brows', 'lashes')], shirt, jeans, *extra, get('bootL'), *gear]
    for o in order:
        look = {'body': 'skin', 'eyes': 'eyes', 'brows': 'brows', 'lashes': 'lashes', 'shirt': 'shirt', 'jeans': 'jeans'}.get(o.name); me = o.data
        if look: me.materials.clear(); me.materials.append(bpy.data.materials.get(look) or bpy.data.materials.new(look))
        if not me.uv_layers.get('fabric') and not look: me.uv_layers.new(name='fabric')
        first = len(parts)
        for m in me.materials: parts.append([o.name, m.name.split('.0')[0]])
        a = me.attributes.new('part', 'INT', 'FACE'); a.data.foreach_set('value', [first + p.material_index for p in me.polygons]); lay_flat(o, look or parts[first][1])
    frame = bpy.data.meshes.new('locks'); frame.from_pydata([(0, 0, 0), (HAIR[0], 0, 0), (HAIR[0], HAIR[1], 0), (0, HAIR[1], 0)], [], [(0, 1, 2, 3)]); l = frame.uv_layers.new(name='UVMap').data
    for i, q in enumerate(((0, 0), (HAIR[0], 0), HAIR, (0, HAIR[1]))): l[i].uv = q
    locks = bpy.data.objects.new('locks', frame); bpy.context.scene.collection.objects.link(locks)
    bpy.ops.object.select_all(action='DESELECT')
    for o in [*order, locks]: o.select_set(True); o.data.uv_layers.active = o.data.uv_layers['UVMap']
    bpy.context.view_layer.objects.active = body; bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.pack_islands(rotate=True, rotate_method='CARDINAL', scale=True, margin_method='ADD', margin=.0034, shape_method='CONVEX'); bpy.ops.object.mode_set(mode='OBJECT')
    q = np.array([x.uv for x in frame.uv_layers['UVMap'].data]); told('locks', q.round(4).tolist()); per = np.linalg.norm(q[1] - q[0]) / HAIR[0]; told('dots to the metre at 4096:', round(per * 4096))
    f = np.empty(len(hair.data.loops) * 2, np.float32); hair.data.uv_layers['fabric'].data.foreach_get('uv', f); f = f.reshape(-1, 2); a, b = f[:, :1] / 8, f[:, 1:]
    hair.data.uv_layers.new(name='UVMap').data.foreach_set('uv', (q[0] + (q[1] - q[0]) * a + (q[3] - q[0]) * b).astype(np.float32).ravel())
    n = np.empty(len(get('bootL').data.loops) * 2, np.float32); get('bootL').data.uv_layers['UVMap'].data.foreach_get('uv', n); left, right = get('bootL').data, get('bootR').data
    r = right.uv_layers.new(name='UVMap'); where = [{left.loops[i].vertex_index: left.uv_layers['UVMap'].data[i].uv.copy() for i in p.loop_indices} for p in left.polygons]
    for p, m in zip(right.polygons, where):
        for i in p.loop_indices: r.data[i].uv = m[right.loops[i].vertex_index]
    for o, name in ((hair, 'hair'), (get('bootR'), 'bootR')):
        a = o.data.attributes.new('part', 'INT', 'FACE'); a.data.foreach_set('value', [len(parts) + p.material_index for p in o.data.polygons]); parts += [[name, m.name.split('.0')[0]] for m in o.data.materials]
    bpy.data.objects.remove(locks)
    # Kind of stuff in red, darkness of deep hair in green, metal in blue.
    kinds = {'skin': 0, 'strap': 2, 'belt': 2, 'boot': 2, 'sole': 2, 'welt': 2, 'lace': 1, 'hair': 3, 'brows': 3, 'lashes': 3, 'eyes': 4, 'lens': 2, 'plastic': 2, 'button': 2, 'shell': 2, 'gungrip': 2, 'nickel': 2, 'steel': 2, 'gunmetal': 2, 'eyelet': 2}
    metal = {'nickel': 1, 'steel': 1, 'gunmetal': .8, 'eyelet': .9}; groups = {'player': [], 'player.band': [], 'player.shades': []}
    for o in [*order, hair, get('bootR')]:
        me = o.data; look = np.zeros(len(me.vertices), int)
        for p in me.polygons:
            for i in p.vertices: look[i] = p.material_index
        names = [m.name.split('.0')[0] for m in me.materials]; dark = np.zeros(len(look))
        if o is hair: c = np.empty(len(look) * 4, np.float32); me.color_attributes['Shade'].data.foreach_get('color', c); dark = 1 - c[::4]
        while me.color_attributes: me.color_attributes.remove(me.color_attributes[0])
        c = me.color_attributes.new('Kind', 'FLOAT_COLOR', 'POINT'); c.data.foreach_set('color', np.array([(kinds.get(names[i], 1) / 4, d, metal.get(names[i], 0), 1) for i, d in zip(look, dark)], np.float32).ravel())
        me.color_attributes.active_color = c; o.vertex_groups.clear(); w_ = W[o.name]; w_ = np.where(w_ >= np.maximum(np.sort(w_, 1)[:, -4][:, None], .01), w_, 0); w_ /= w_.sum(1, keepdims=True)
        for b, i in at.items():
            g = o.vertex_groups.new(name=b)
            for v in np.nonzero(w_[:, i])[0]: g.add([int(v)], float(w_[v, i]), 'REPLACE')
        for l in [l for l in me.uv_layers if l.name not in ('UVMap', 'fabric', 'src')]: me.uv_layers.remove(l)
        for need in ('fabric', 'src'):
            if need not in me.uv_layers: me.uv_layers.new(name=need)
        if o is not hair:   # metal edges and soles are sharp
            bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
            if o.name.startswith(('band', 'belt', 'shades', 'boot')) or 'button' in o.name: bpy.ops.object.shade_smooth_by_angle(angle=math.radians(48), keep_sharp_edges=False)
        groups['player.band' if o.name.startswith('band') else 'player.shades' if o.name.startswith('shades') else 'player'].append(o)
    for name, many in groups.items():
        bpy.ops.object.select_all(action='DESELECT')
        for o in many: o.select_set(True)
        bpy.context.view_layer.objects.active = many[0]; bpy.ops.object.join(); o = many[0]; o.name = o.data.name = name; told(name, sum(len(p.vertices) - 2 for p in o.data.polygons), 'triangles')
    j = json.load(open(os.path.join(LIB, 'joints.json'))); arm = P.skeleton('player', {k: V(v) for k, v in j['joints'].items()}, {k: V(v) for k, v in j['tips'].items()})
    for name in groups: o = get(name); o.parent = arm; o.modifiers.new('Armature', 'ARMATURE').object = arm
    json.dump({'parts': parts, 'dots': float(per), 'locks': q.tolist()}, open(os.path.join(LIB, 'parts.json'), 'w')); bpy.ops.wm.save_as_mainfile(filepath=os.path.join(LIB, 'hero.blend'), compress=True)


if __name__ == '__main__': main()
