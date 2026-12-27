"""Turns the scanned props in art/library/props (art/fetch.py gets them) into game models.

blender --background --python art/scans.py

Writes src/assets/models/scans.glb and the pictures its models share, scans/NN.webp and scans/NN-r.webp. Names ending in a number are
versions of a prop in src/data/props.ts and replace the ones from art/build.py; the rest are placed by src/assets/props.ts.
"""
import math, os, random, sys
import bpy, numpy as np
from mathutils import Euler, Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
LIB, OUT = os.path.join(HERE, 'library', 'props'), os.path.join(HERE, '..', 'src', 'assets', 'models')
SHEET = 1024
random.seed(4)
cells, pieces = {}, {}


def images(mat):
    """Colour, normal and roughness pictures of a glTF material."""
    found = {}
    for link in mat.node_tree.links:
        node, to = link.from_node, link.to_socket.name
        if node.type == 'TEX_IMAGE' and to in ('Base Color', 'Color', 'A', 'B', 'Color1') and 'color' not in found and 'nor' not in node.image.name:
            found['color'] = node.image
        if link.to_node.type == 'NORMAL_MAP' and node.type == 'TEX_IMAGE':
            found['normal'] = node.image
        if link.to_node.type in ('SEPARATE_COLOR', 'SEPRGB') and node.type == 'TEX_IMAGE' and 'nor' not in node.image.name:
            found['rough'] = node.image
    return found


def cell(mat, size):
    """Keeps a place in the shared pictures for a material."""
    key = mat.name
    if key not in cells:
        got = {}
        for kind, image in images(mat).items():
            image.colorspace_settings.name = 'Non-Color'
            image.alpha_mode = 'CHANNEL_PACKED'
            copy = image.copy(); copy.scale(size, size)
            px = np.empty(size * size * 4, np.float32); copy.pixels.foreach_get(px)
            got[kind] = px.reshape(size, size, 4)[::-1]
            bpy.data.images.remove(copy)
        cells[key] = dict(size=size, **got)
    return key


def piece(name, only=None, tris=1200, size=512, leaves=0, keep_place=False):
    """Loads one scan, or some of its parts, as a single simplified mesh standing on the ground."""
    key = (name, only, tris, leaves)
    if key in pieces:
        return pieces[key]
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(LIB, name, name + '.gltf'))
    new = [o for o in bpy.data.objects if o not in before]
    bpy.context.view_layer.update()
    take = [o for o in new if o.type == 'MESH' and (only is None or any(o.name.split('.')[0].strip() == p or (p.endswith('*') and o.name.startswith(p[:-1])) for p in only.split()))]
    assert take, (name, only, [o.name for o in new])
    parts = []
    for o in take:
        if o.data.shape_keys: o.data = o.data.copy(); o.shape_key_clear()
        m = o.data.copy(); m.transform(o.matrix_world)
        parts.append(m)
    for o in new:
        bpy.data.objects.remove(o)
    if leaves is not None and len(parts) == 1 and len(parts[0].materials) > 1 and name.startswith('tree'):
        parts = foliage(parts[0], leaves)
    else:
        total = sum(len(m.polygons) for m in parts)
        parts = [simplify(m, max(40, int(tris * len(m.polygons) / total))) for m in parts]
    co = np.concatenate([coords(m) for m in parts])
    lo, hi = co.min(0), co.max(0)
    base = Vector(((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]))
    for m in parts:
        m.transform(Matrix.Translation(-base))
        for mat in m.materials:
            cell(mat, size)
    pieces[key] = dict(parts=parts, size=hi - lo)
    return pieces[key]


def coords(m):
    a = np.empty(len(m.vertices) * 3, np.float32); m.vertices.foreach_get('co', a)
    return a.reshape(-1, 3)


def simplify(m, tris):
    o = bpy.data.objects.new('s', m); bpy.context.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o
    have = sum(len(p.vertices) - 2 for p in m.polygons)
    if have > tris:
        d = o.modifiers.new('d', 'DECIMATE'); d.ratio = tris / have
        for x in bpy.context.selected_objects: x.select_set(False)
        o.select_set(True); bpy.ops.object.modifier_apply(modifier='d')
    m = o.data
    bpy.data.objects.remove(o)
    return m


def foliage(m, leaves):
    """Trunk and branches made simple, and a share of the leaves made larger to fill the gaps."""
    n = len(m.polygons)
    mi = np.empty(n, np.int32); m.polygons.foreach_get('material_index', mi)
    names = [x.name for x in m.materials]
    m.calc_loop_triangles()
    t = np.empty(len(m.loop_triangles) * 3, np.int32); m.loop_triangles.foreach_get('vertices', t); t = t.reshape(-1, 3)
    tl = np.empty(len(m.loop_triangles) * 3, np.int32); m.loop_triangles.foreach_get('loops', tl); tl = tl.reshape(-1, 3)
    tm = np.empty(len(m.loop_triangles), np.int32); m.loop_triangles.foreach_get('material_index', tm)
    uv = np.empty(len(m.loops) * 2, np.float32); m.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
    co = coords(m); out = []
    print('TREE', [(names[i], int((tm == i).sum())) for i in range(len(names))])
    for i, name in enumerate(names):
        tri, loops = t[tm == i], tl[tm == i]
        leafy = 'leav' in name.lower() or 'leaf' in name.lower()
        if leafy and not leaves:
            continue
        label = np.arange(len(co))
        for _ in range(400):
            low = label[tri].min(1); was = label.copy()
            for c in range(3): np.minimum.at(label, tri[:, c], low)
            label = label[label]
            if (label == was).all(): break
        own = label[tri[:, 0]]; ids, counts = np.unique(own, return_counts=True)
        print('ISLANDS', name, len(ids), 'tris each', np.median(counts))
        if leafy:
            # Each leaf becomes a diamond between its tips and its widest points.
            order = np.argsort(own, kind='stable'); ends = np.cumsum(counts); some = np.random.default_rng(3).choice(len(ids), min(len(ids), leaves), replace=False)
            grow, v, picked = min(3, math.sqrt(len(ids) / len(some)) * .8), [], []
            for s in some:
                mine = order[ends[s] - counts[s]:ends[s]]; p, l = co[tri[mine]].reshape(-1, 3), loops[mine].ravel()
                mid = p.mean(0); d = p - mid; long = np.linalg.eigh(d.T @ d)[1][:, ::-1]
                a, b = d @ long[:, 0], d @ long[:, 1]
                q = [a.argmax(), b.argmax(), a.argmin(), b.argmin()]
                for k in (0, 1, 2, 0, 2, 3): v.append(mid + d[q[k]] * grow); picked.append(l[q[k]])
            v, loops = np.array(v), np.array(picked)
        else:
            # The thinnest twigs go.
            v = co[tri].reshape(-1, 3); inv = np.searchsorted(ids, np.repeat(own, 3))
            long = np.zeros(len(ids)); start = np.stack([np.bincount(inv, v[:, k]) for k in range(3)], 1) / (counts * 3)[:, None]
            np.maximum.at(long, inv, np.linalg.norm(v - start[inv], axis=1))
            big = long >= np.sort(long)[-min(len(long), 170)]; keep = big[inv[::3]]
            tri, loops = tri[keep], loops[keep]; v = co[tri].reshape(-1, 3)
        me = bpy.data.meshes.new(name); me.from_pydata(v.tolist(), [], np.arange(len(v)).reshape(-1, 3).tolist())
        me.uv_layers.new(name='UVMap').data.foreach_set('uv', uv[loops].reshape(-1)); me.materials.append(m.materials[i])
        if not leafy:
            import bmesh
            b = bmesh.new(); b.from_mesh(me); bmesh.ops.remove_doubles(b, verts=b.verts, dist=.0005); b.to_mesh(me); b.free()
            me = simplify(me, 1500 if 'trunk' in name else 2600)
        out.append(me)
    return out


def scale_to(p, x=None, y=None, z=None):
    s = p['size']; k = [want / have if want else None for want, have in zip((x, y, z), s)]
    known = [v for v in k if v]
    return tuple(v or sum(known) / len(known) for v in k)


made = []


def model(name, *placed):
    """Joins placed pieces: (piece, position, turn in degrees, scale, colour)."""
    made.append((name, placed))


def at(p, x=0, y=0, z=0, turn=0, scale=1, tint=(1, 1, 1), tip=(0, 0)):
    return dict(p=p, m=Matrix.Translation((x, y, z)) @ Euler((math.radians(tip[0]), math.radians(tip[1]), math.radians(turn))).to_matrix().to_4x4() @ Matrix.Diagonal((*((scale,) * 3 if isinstance(scale, (int, float)) else scale), 1)), tint=tint)


def pack():
    """Finds a place for every picture, biggest first, and writes the sheets."""
    # Those with a `mark` have no picture: the game draws them itself, see loadScanned() in src/assets/models.ts.
    order, sheets, spot = sorted((k for k in cells if 'mark' not in cells[k]), key=lambda k: -cells[k]['size']), [], None
    free = []
    for k in order:
        s = cells[k]['size']
        while True:
            fit = next((f for f in free if f[3] >= s), None)
            if fit: break
            sheets.append((np.zeros((SHEET, SHEET, 4), np.float32), np.zeros((SHEET, SHEET, 3), np.float32) + (.5, .5, .8)))
            free.append((len(sheets) - 1, 0, 0, SHEET))
        free.remove(fit); i, x, y, big = fit
        while big > s:
            big //= 2
            free += [(i, x + big, y, big), (i, x, y + big, big), (i, x + big, y + big, big)]
        free.sort(key=lambda f: f[3])
        cells[k]['at'] = (i, x, y)
        color, relief = sheets[i]; box = np.s_[y:y + s, x:x + s]
        c = cells[k]
        color[box] = c['color']
        if 'normal' in c: relief[box][..., 0], relief[box][..., 1] = c['normal'][..., 0], 1 - c['normal'][..., 1]
        if 'rough' in c: relief[box][..., 2] = c['rough'][..., 1]
    return sheets


def save(path, px, quality):
    h, w = px.shape[:2]
    img = bpy.data.images.new('out', w, h, alpha=True)
    img.colorspace_settings.name = 'Non-Color'; img.alpha_mode = 'CHANNEL_PACKED'
    if px.shape[2] == 3: px = np.concatenate([px, np.ones((h, w, 1), np.float32)], -1)
    img.pixels.foreach_set(px[::-1].astype(np.float32).ravel())
    img.filepath_raw = path; img.file_format = 'WEBP'; img.save(quality=quality)
    bpy.data.images.remove(img)
    return os.path.getsize(path)


def join(name, placed):
    verts, normals, uvs, colors, layers, faces, count, leafy = [], [], [], [], [], [], 0, []
    for a in placed:
        for m in a['p']['parts']:
            me = m.copy(); me.transform(a['m'])
            if a['m'].determinant() < 0: me.flip_normals()
            me.calc_loop_triangles()
            tri = np.empty(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get('loops', tri)
            tm = np.empty(len(me.loop_triangles), np.int32); me.loop_triangles.foreach_get('material_index', tm)
            lv = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', lv)
            ln = np.empty(len(me.loops) * 3, np.float32); me.corner_normals.foreach_get('vector', ln)
            uv = np.empty(len(me.loops) * 2, np.float32); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
            for i, mat in enumerate(me.materials):
                use = tri[np.repeat(tm == i, 3)]
                if not len(use): continue
                c = cells[mat.name]; layer, x, y = (900 + c['mark'], 0, 0) if 'mark' in c else c['at']; s = c['size']
                u = uv[use]; u = u - np.floor(np.repeat((u.reshape(-1, 3, 2).min(1) + 1e-4), 3, 0)); u = np.clip(u, .003, .997)
                verts.append(coords(me)[lv[use]]); normals.append(ln.reshape(-1, 3)[use])
                uvs.append(np.stack([(x + u[:, 0] * s) / SHEET, 1 - (y + (1 - u[:, 1]) * s) / SHEET], 1))
                # A tint can also be picked for each triangle, by where it is on the piece.
                # With `fine`, for each corner.
                tint = np.array([a['tint'](*c) for c in coords(me)[lv[use]]]) if a.get('fine') else np.repeat([a['tint'](*c) for c in coords(me)[lv[use]].reshape(-1, 3, 3).mean(1)], 3, 0) if callable(a['tint']) else np.tile(a['tint'], (len(use), 1))
                colors.append(np.concatenate([tint, np.ones((len(use), 1))], 1)); layers.append(np.full(len(use), layer)); leafy.append(np.full(len(use), 'leav' in mat.name.lower() or 'leaf' in mat.name.lower()))
            bpy.data.meshes.remove(me)
    v, nrm, uv, col, lay, leaf = map(np.concatenate, (verts, normals, uvs, colors, layers, leafy))
    for suffix, use in (('', ~leaf), ('.leaf', leaf)):
        if not use.any(): continue
        # Corners that are the same in every way become one.
        full = np.concatenate([v[use].round(4), nrm[use].round(2), uv[use].round(5), col[use], lay[use][:, None]], 1)
        _, first, inv = np.unique(full, axis=0, return_index=True, return_inverse=True)
        # A triangle that has shrunk to a line crashes Blender.
        inv = inv.reshape(-1, 3); inv = inv[(inv[:, 0] != inv[:, 1]) & (inv[:, 1] != inv[:, 2]) & (inv[:, 2] != inv[:, 0])]; nrm = np.nan_to_num(nrm)
        me = bpy.data.meshes.new(name + suffix); me.from_pydata(v[use][first].tolist(), [], inv.tolist())
        li = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', li)
        layer = me.uv_layers.new(name='UVMap'); layer.data.foreach_set('uv', uv[use][first][li].astype(np.float32).ravel())
        extra = me.uv_layers.new(name='Layer'); extra.data.foreach_set('uv', np.stack([lay[use][first][li], np.zeros(len(li))], 1).astype(np.float32).ravel())
        c = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT'); c.data.foreach_set('color', col[use][first].astype(np.float32).ravel())
        me.shade_smooth()
        if len(me.loops) == len(li): me.normals_split_custom_set_from_vertices(nrm[use][first].tolist())
        o = bpy.data.objects.new(name + suffix, me); bpy.context.collection.objects.link(o); o.select_set(True)
        print('SCAN', name + suffix, 'tris', len(me.polygons), 'size', v[use].max(0).round(2) - v[use].min(0).round(2))


def everything():
    # x is along the footprint, y across it and z up; the front of a wall piece faces -y.
    b1, b2 = piece('concrete_road_barrier', tris=900), piece('concrete_road_barrier_02', tris=900)
    model('barrier1', at(b1, scale=scale_to(b1, 2.4, .62, .95))); model('barrier2', at(b2, scale=scale_to(b2, 2.4, .56, 1.02)))
    model('hydrant1', at(piece('fire_hydrant', 'fire_hydrant_aged fire_hydrant_cap_01_aged fire_hydrant_cap_02_aged fire_hydrant_cap_03_aged', tris=2200, size=256), scale=1.12))
    bench = piece('painted_wooden_bench', size=256); model('bench1', at(bench, scale=scale_to(bench, 2, .6, .92), turn=180))
    chest, box, plank = piece('wooden_military_crate', tris=1500), piece('wooden_crate_02', tris=800, size=256), piece('wooden_crate_01', tris=800, size=256)
    model('crate1', at(chest, 0, -.29, 0, 2), at(chest, -.02, .28, 0, 179), at(chest, .03, -.05, .47, 6), at(plank, -.1, .05, .94, -12))
    model('crate2', at(chest, -.29, 0, 0, 91), at(chest, .28, .02, 0, 88), at(box, -.25, 0, .47, 4, .95), at(box, .3, .02, .47, -5, .95))
    drum, red = piece('barrel_03', tris=700, size=256), piece('Barrel_01', tris=700, size=256)
    model('firebarrel1', at(drum, scale=(1.12, 1.12, 1), tint=(.62, .3, .17)))
    bag, can, carton = piece('trashbag', tris=900), piece('metal_trash_can', 'metal_trash_can_rust metal_trash_can_rust_handle_left metal_trash_can_rust_handle_right', tris=900, size=256), piece('cardboard_box_01', tris=300, size=256)
    lid, milk, fruit, tyre = piece('metal_trash_can', 'metal_trash_can_rust_lid', tris=200, size=256), piece('plastic_crate_01', tris=900, size=256), piece('plastic_crate_02', tris=900, size=256), piece('old_tyre', tris=500, size=256)
    model('trash1', at(bag, -.35, -.1, 0, 20, 1.25), at(bag, .3, .15, 0, 130, 1.1), at(bag, .02, .3, 0, 250, .95), at(carton, .1, -.35, 0, 30), at(bag, -.02, .1, .42, 80, .85))
    model('trash2', at(can, -.25, .15), at(lid, -.55, -.3, 0, 40), at(bag, .3, .1, 0, 200, 1.2), at(carton, .25, -.4, 0, -20), at(fruit, -.15, -.45, 0, 15))
    model('trash3', at(can, 0, 0, .27, 60, 1, tip=(90, 0)), at(bag, .5, .3, 0, 10, 1.1), at(bag, .45, -.35, 0, 110), at(milk, -.4, .4, 0, 25))
    car = piece('covered_car', tris=6000); model('covered', at(car, scale=scale_to(car, 1.88, 4.3, 1.45), turn=90))
    model('bit.tyres', at(tyre, 0, 0, .0, 0, 1.05, tip=(90, 0)), at(tyre, .05, .02, .17, 30, 1.05, tip=(90, 0)), at(tyre, -.03, .05, .34, 70, 1.05, tip=(90, 0)))
    model('bit.tyre', at(tyre, 0, 0, 0, 0, 1.05, tip=(90, 0)))
    model('bit.jerrycan', at(piece('metal_jerrycan', tris=700, size=256))); model('bit.carton', at(carton, scale=1.1), at(carton, .1, .02, .37, 35, .8)); model('bit.box', at(carton, turn=15))
    model('bit.chair', at(piece('plastic_monobloc_chair_01', tris=1000, size=256), 0, 0, .33, 0, 1, (.36, .34, .28), tip=(0, 88)))
    model('bit.cement', at(piece('cement_bag', size=256))); model('bit.gas', at(piece('propane_tank', tris=700, size=256))); model('bit.milk', at(milk, turn=20)); model('bit.fruit', at(fruit))
    model('bit.can', at(can)); model('bit.bag', at(bag, scale=1.15)); model('bit.bags', at(bag, -.3, 0, 0, 40, 1.2), at(bag, .3, .06, 0, 160, 1.1)); model('bit.drum', at(red))
    model('bit.rim', at(piece('rusted_wheel_rim_01', tris=700, size=256), tip=(90, 0))); model('bit.branch', at(piece('dry_branches_medium_01', 'dry_branches_medium_01_a', tris=700, size=256), scale=1.6))
    model('bit.log', at(piece('dead_tree_trunk', tris=900, size=512)))
    model('bit.generator', at(piece('portable_generator', tris=2200, size=256)))
    model('wall.utility1', at(piece('utility_box_01', tris=700))); model('wall.utility2', at(piece('utility_box_02', tris=900)))
    model('manhole', at(piece('water_manhole_cover', tris=700, size=256), 0, 0, -.045, 0, 1.15))
    for i, (scan, w, h) in enumerate((('rollershutter_door', 1, 2.85), ('rollershutter_window_01', 1, 1.75), ('rollershutter_window_02', 1, 1.75))):
        for kind, only in ((2 * i + 1, scan), (2 * i + 2, scan + '_graffiti')):
            p = piece(scan, only, tris=600); s = p['size']
            model(f'shutter{kind}', at(p, 0, -.1, 0, 0, (w / s[0], .16 / s[1], h / s[2])))
    model('aircon', at(piece('exterior_aircon_unit', 'exterior_aircon_unit_rusted', tris=1500, size=256), scale=1.15))
    model('tree1', at(piece('tree_small_02', leaves=4200), scale=1.12, tint=(.8, .62, .38))); model('tree2', at(piece('tree_small_02', leaves=4200), scale=(1.25, 1.1, 1.0), turn=130, tint=(.62, .55, .36)))
    model('tree3', at(piece('tree_small_02', leaves=0), scale=1.2, turn=60, tint=(.7, .66, .62)))


def export(folder):
    """Writes everything made so far to one .glb and a folder of pictures, both called `folder`."""
    sheets = pack()
    for name, placed in made:
        join(name, placed)
    os.makedirs(os.path.join(OUT, folder), exist_ok=True)
    for old in os.listdir(os.path.join(OUT, folder)): os.remove(os.path.join(OUT, folder, old))
    size = [save(os.path.join(OUT, folder, f'{i:02d}{k}.webp'), px, 86) for i, pair in enumerate(sheets) for k, px in zip(('', '-r'), pair)]
    path = os.path.join(OUT, folder + '.glb')
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_materials='NONE', export_texcoords=True, export_normals=True,
                              export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_animations=False, export_skins=False, export_morph=False)
    print('SCAN glb', os.path.getsize(path), 'sheets', len(sheets), sum(size))


if __name__ == '__main__':
    bpy.ops.wm.read_factory_settings(use_empty=True)
    everything()
    export('scans')
