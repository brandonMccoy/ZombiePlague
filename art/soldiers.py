"""The crew of the army helicopter that comes for the player after level 2: door gunner, crew chief and two pilots. Made like the others in
people.py and then dressed for the job, with the tools of crew.py.

    blender --background --python art/soldiers.py [-- sogunner1 ...]

Camouflage flight suits, vests with webbing and pouches, knee pads, gloves, flight helmets with a visor and a microphone.
Writes src/assets/models/soldiers.glb and people/so*.webp, with pictures twice as sharp as those of the dead, for the close-ups.
"""
import math, os, sys
import numpy as np
import bmesh, bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import people as P
P.SIZE = 2048
import crew as C
from crew import V, cloud, places, step
from people import SLOTS, who
SIZE = P.SIZE


def slot(name):
    x, y, s = SLOTS[name]; n = int(SIZE * s); return x, y, s, n, np.s_[int(y * SIZE):int(y * SIZE) + n, int(x * SIZE):int(x * SIZE) + n]


def dress(look, made, rig, sheet, relief):
    co = {name: np.array([m.matrix_world @ v.co for v in m.data.vertices], np.float32) for name, m in made}
    low = min(c[:, 2].min() for c in co.values()); high = co['skin'][:, 2].max(); k = (high - low) / 1.8; fit = lambda v: (v - V(0, 0, low)) / k
    J = {b: fit(np.array(rig.matrix_world @ rig.data.bones[b].head_local, np.float32)) for b in ('lowerarm_l', 'hand_l', 'upperarm_l', 'neck_01', 'spine_01', 'calf_l')}
    elbow, wrist, shoulder = J['lowerarm_l'], J['hand_l'], J['upperarm_l']; fore, upper = wrist - elbow, elbow - shoulder; seed = look['seed']

    def arm(q):
        m = np.stack([np.abs(q[:, 0]), q[:, 1], q[:, 2]], 1); a, b = (m - elbow) @ fore / (fore @ fore), (m - shoulder) @ upper / (upper @ upper)
        near = lambda o, d, t: np.linalg.norm(m - o - np.clip(t, 0, 1.6)[:, None] * d, axis=1)
        return a, b, (m[:, 0] > shoulder[0] * .92) & (np.minimum(near(elbow, fore, a), near(shoulder, upper, b)) < .14)

    def worn(q, c, r):
        """Dust on the knees and shins, sweat, gun oil, and somebody's blood on the sleeves."""
        n, s = cloud(q * 9, seed + 3), cloud(q * 44, seed + 5); w = step(.62, .12, q[:, 2] + (n - .5) * .5) * .5; c = c * (1 - w[:, None]) + V(.20, .165, .115) * (.6 + .8 * s)[:, None] * w[:, None]
        oil = step(.60, .72, cloud(q * 15, seed + 9)) * .55; c = c * (1 - oil[:, None] * .6); r = r - oil * .2
        a, _, is_arm = arm(q); blood = step(.57, .66, cloud(q * 12, seed + 40) + .10 * is_arm * step(.1, .8, a)); c = c * (1 - .85 * blood[:, None]) + V(.115, .014, .011) * (.5 + s)[:, None] * .85 * blood[:, None]
        return c, r - .2 * blood

    def camo(q, lum):
        p = q * V(7, 7, 11); a, b, d, e = (cloud(p + i * 7.7, seed + 11 * i) for i in range(4)); fine = cloud(q * 60, seed) * .10 - .05
        c = np.tile(V(.200, .185, .125), (len(q), 1)); c[a + fine > .53] = V(.115, .125, .070); c[b + fine > .57] = V(.110, .080, .050); c[d + fine > .62] = V(.270, .250, .185); c[e + fine > .655] = V(.050, .046, .034)
        return c * (np.clip(lum, .3, 1.6)[:, None] ** 1.1)

    def suit(q, lum, c, r):
        c = camo(q, lum); r = np.full(len(q), .92); a, b, is_arm = arm(q); z = q[:, 2]
        cuff = is_arm & (a > .86); c[cuff] *= .75; seam = step(.006, .003, np.abs(q[:, 0])) * (q[:, 1] < 0) * (z > .9); c *= (1 - .5 * seam)[:, None]
        boot = step(.27, .264, z)[:, None]; c = c * (1 - boot) + V(.155, .115, .075) * np.clip(lum, .5, 1.4)[:, None] * boot
        return worn(q, c, r)

    def boots(q, lum, c, r): return worn(q, V(.155, .115, .075) * np.clip(lum, .3, 1.6)[:, None], np.full(len(q), .72))

    def hands(q, lum, c, r):
        a, _, is_arm = arm(q); w = (step(.84, .86, a) * is_arm)[:, None]; g = np.where((cloud(q * 30, 2) > .5)[:, None], V(.105, .11, .075), V(.09, .095, .065)) * np.clip(lum, .5, 1.4)[:, None]; g, rough = worn(q, g, np.full(len(q), .82))
        sleeve = is_arm & (a <= .85); c[sleeve], r[sleeve] = camo(q[sleeve], np.ones(sleeve.sum())) * (.72 + .5 * cloud(q[sleeve] * V(30, 30, 9), 7))[:, None], .92
        c = c * (1 - .16 * step(.4, .7, cloud(q * 26, seed + 8)))[:, None]  # soot and sweat
        return c * (1 - w) + g * w, r * (1 - w[:, 0]) - .12 * (1 - w[:, 0]) + rough * w[:, 0]

    by = dict(made)
    for name, m in made:
        how = {'wear0': suit, 'shoes': boots, 'skin': hands}.get(name)
        if not how: continue
        x, y, s, n, at = slot(name); p = places(m)[at]; on = ~np.isnan(p[..., 0]); q = fit(p[on]); lum = sheet[at][on][:, :3].mean(1); lum = lum / max(.02, lum.mean())
        c, r = how(q, lum, sheet[at][on][:, :3].copy(), relief[at][on][:, 2].copy()); view = sheet[at]; row = view[on]; row[:, :3] = np.clip(c, 0, 1); view[on] = row; view = relief[at]; row = view[on]; row[:, 2] = np.clip(r, .05, 1); view[on] = row
    kind = by['skin'].data.color_attributes['Kind'].data; a, up_, is_arm = arm(fit(co['skin']))
    for i in np.nonzero(is_arm)[0]: kind[int(i)].color = (.25, 0, 0, 1)
    # Sleeves are wider than the arms in them, and lie in folds.
    skin = by['skin']; turn = skin.matrix_world.inverted().to_3x3(); q = fit(co['skin']); normal = [skin.matrix_world.to_3x3() @ v.normal for v in skin.data.vertices]
    for i in np.nonzero(is_arm & (a < .86))[0]: skin.data.vertices[int(i)].co += turn @ (normal[i].normalized() * k * float(step(.50, .72, up_[i])) * (.008 + .005 * math.sin(a[i] * 34 + q[i][1] * 40) + .004 * math.sin(a[i] * 71 + q[i][2] * 50)))
    return vest(look, by['wear0'], co['wear0'], low, k, J, arm, sheet, relief) + helmet(look, co['skin'], k, sheet, relief)


def slopes(h, strength):
    dx, dy = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * strength, (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * strength; n = 1 / np.sqrt(1 + dx * dx + dy * dy)
    return -dx * n * .5 + .5, dy * n * .5 + .5


def vest(look, suit, co, low, k, J, arm, sheet, relief):
    """A plate carrier cut out of the suit itself and pushed outward, so that it bends with the chest. Pouches sit on it."""
    x, y, s, n, at = slot('wear1'); seed = look['seed']
    # Its cloth: rows of webbing stitched down every four centimetres. The right hand eighth of the picture is for pouches, the strip under it for buckles.
    X, Y = np.meshgrid(np.arange(n) / n, np.arange(n) / n); weave = np.sin(X * n * 1.6) * np.sin(Y * n * 1.6) * .5 + .5; pt = np.stack([X * 9, Y * 6, X * 0], -1)
    row = np.abs((Y * 10.5) % 1 - .5); web = step(.30, .27, row) * (Y > .30); stitch = step(.10, .05, np.abs((X * 26) % 1 - .5)) * web; edge = np.clip(step(.36, .30, row) - web, 0, 1) * (Y > .30)
    base = np.array(look['vest'])[None, None] * (.72 + .35 * weave + .25 * cloud(pt * 2, seed))[..., None]; base = base * (1 + .22 * web - .45 * stitch - .55 * edge)[..., None]
    pouch = X > .875; base = np.where(pouch[..., None], np.array(look['vest'])[None, None] * (.75 + .35 * weave + .3 * cloud(pt * 3, 4))[..., None], base); dark = pouch & (Y > .875); base = np.where(dark[..., None], .035 + .02 * weave[..., None], base)
    dirt = step(.46, .66, cloud(pt * 1.3, seed + 5))[..., None] * .5; base = base * (1 - dirt) + V(.13, .105, .07) * dirt; blood = step(.66, .72, cloud(pt * 1.1, seed + 60))[..., None] * .8 * ~dark[..., None]; base = base * (1 - blood) + V(.10, .012, .010) * blood
    h = web * 1.0 + weave * .12 - stitch * .7; nx, ny = slopes(h, 1.1); sheet[at] = np.concatenate([np.clip(base, 0, 1), np.ones((n, n, 1))], -1); relief[at] = np.stack([nx, ny, np.where(dark, .4, .93 - .25 * blood[..., 0])], -1)
    q = (co - V(0, 0, low)) / k; _, _, is_arm = arm(q); neck, waist = J['neck_01'][2], J['spine_01'][2]; ax = np.abs(q[:, 0]); wide = J['upperarm_l'][0]
    top = np.where(ax < .070, neck - .085, neck + .10); keep = (q[:, 2] > waist + .015) & (q[:, 2] < top) & (ax < wide * .90) & ~((ax > wide * .72) & (q[:, 2] > neck - .16))
    torso = trunk(suit, co, keep & (q[:, 2] < neck - .06), low, k); keep &= q[:, 2] > neck - .088
    o = suit.copy(); o.data = suit.data.copy(); bpy.context.collection.objects.link(o); b = bmesh.new(); b.from_mesh(o.data); b.verts.ensure_lookup_table(); bmesh.ops.delete(b, geom=[v for i, v in enumerate(b.verts) if not keep[i]], context='VERTS'); b.normal_update()
    turn = o.matrix_world.inverted().to_3x3(); big = 1 / turn.col[0].length
    for _ in range(3): bmesh.ops.smooth_vert(b, verts=b.verts, factor=.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    b.normal_update()
    for v in b.verts: v.co += v.normal * .030 * k / big
    b.to_mesh(o.data); b.free(); bpy.ops.object.select_all(action='DESELECT'); bpy.context.view_layer.objects.active = o; o.select_set(True); m = o.modifiers.new('t', 'SOLIDIFY'); m.thickness = .022 * k / big; m.offset = -1; bpy.ops.object.modifier_apply(modifier='t'); bpy.ops.object.select_all(action='DESELECT'); torso.select_set(True); o.select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.join()
    me = o.data; uv = me.uv_layers[0].data; at_ = lambda i: o.matrix_world @ me.vertices[me.loops[i].vertex_index].co
    middle = float(np.mean(co[keep][:, 1])); lo, hi = low + (waist) * k, low + (neck + .1) * k
    for f in me.polygons:
        f.use_smooth = True; us = []
        for i in f.loop_indices: c = at_(i); us.append(math.atan2(c.x, -(c.y - middle)) / math.tau + .5)
        if max(us) - min(us) > .5: us = [u + 1 if u < .5 else u for u in us]
        for i, u in zip(f.loop_indices, us): uv[i].uv = (x + min(.998, u) * .87 * s, 1 - (y + (1 - np.clip((at_(i).z - lo) / (hi - lo), .002, .998)) * s))
    me.color_attributes['Kind'].data.foreach_set('color', np.tile([.25, 0, 0, 1], len(me.vertices)).astype(np.float32)); out = [('pack', o)]
    b = bmesh.new(); b.from_mesh(me); b.transform(o.matrix_world); tree = BVHTree.FromBMesh(b); b.free()

    def pouch_(angle, z, w, d, h, dark=False, bone='spine_02', body=None):
        way = Vector((math.sin(angle), -math.cos(angle), 0)); spot = Vector((0, middle, low + z * k)); hit = (body or tree).ray_cast(spot + way * k, -way)[0] or spot + way * .15 * k
        bpy.ops.mesh.primitive_cube_add(size=1); p = bpy.context.active_object; p.scale = (w * k, d * k, h * k); p.rotation_euler = (0, 0, angle); p.location = hit + way * d * .42 * k; bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        g = p.modifiers.new('b', 'BEVEL'); g.width = min(w, d) * .22 * k; g.segments = 3; bpy.ops.object.modifier_apply(modifier='b'); box(p, dark, bone); return hit

    def box(p, dark, bone):
        while p.data.uv_layers: p.data.uv_layers.remove(p.data.uv_layers[0])
        p.data.uv_layers.new(name='UVMap'); u_ = p.data.uv_layers[0].data
        for f in p.data.polygons:
            f.use_smooth = True; axis = max(range(3), key=lambda i: abs(f.normal[i]))
            for li in f.loop_indices: c = p.data.vertices[p.data.loops[li].vertex_index].co / k; a, b_ = [(c.y, c.z), (c.x, c.z), (c.x, c.y)][axis]; u_[li].uv = (x + (.885 + (a * 1.1 % 1) * .105) * s, 1 - (y + ((.885 + (b_ % 1) * .1) if dark else (.02 + (b_ * .9 % 1) * .82)) * s))
        c = p.data.color_attributes.new('Kind', 'FLOAT_COLOR', 'POINT'); c.data.foreach_set('color', np.tile([.5 if dark else .25, 0, 0, 1], len(p.data.vertices)).astype(np.float32)); p.vertex_groups.new(name=bone).add(range(len(p.data.vertices)), 1, 'REPLACE'); out.append(('pack', p))

    w = waist
    for a in (-.42, 0, .42): pouch_(a, w + .11, .078, .042, .135); pouch_(a, w + .185, .080, .046, .030)  # magazines under their flaps
    pouch_(.95, w + .11, .10, .07, .15); pouch_(-1.0, w + .13, .075, .05, .17, True); pouch_(-1.0, w + .27, .010, .010, .14, True)  # a bag of bandages, and a radio with its aerial
    pouch_(.30, neck - .16, .055, .022, .10); pouch_(-.34, neck - .15, .028, .022, .085, True); pouch_(1.75, w + .10, .10, .06, .14); pouch_(-1.8, w + .10, .09, .05, .12); pouch_(math.pi, neck - .24, .26, .05, .30)
    for m in (-1, 1):  # knee pads
        bone = 'calf_l' if m > 0 else 'calf_r'; knee = Vector(rig_point(J['calf_l'], m, low, k)); front = co[(np.abs(co[:, 0] - knee.x) < .035 * k) & (np.abs(co[:, 2] - knee.z) < .03 * k)][:, 1].min()
        bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=10, radius=1); p = bpy.context.active_object; p.scale = (.062 * k, .030 * k, .085 * k); p.location = (knee.x, front + .004 * k, knee.z - .005 * k); bpy.ops.object.transform_apply(location=True, rotation=True, scale=True); box(p, True, bone)
    return out


def trunk(suit, co, keep, low, k):
    """What goes round the ribs: a smooth shell round the suit, so that the pockets under it do not show."""
    b = bmesh.new(); b.from_mesh(suit.data); b.verts.ensure_lookup_table(); near = [v.index for v in b.verts if keep[v.index]]; bmesh.ops.delete(b, geom=[v for v in b.verts if not keep[v.index]], context='VERTS'); b.transform(suit.matrix_world); tree = BVHTree.FromBMesh(b); b.free()
    zs, mid = co[keep][:, 2], float(np.mean(co[keep][:, 1])); m, n = 22, 56; far = np.full((m, n), np.nan)
    for i in range(m):
        for j in range(n):
            a = j * math.tau / n; way = Vector((math.sin(a), -math.cos(a), 0)); at = Vector((0, mid, zs.min() + (np.ptp(zs)) * i / (m - 1))); hit = tree.ray_cast(at + way * k, -way)[0]
            if hit and (hit - at).dot(way) > 0: far[i, j] = (hit - at).length
    for i in range(m):  # armholes and the like
        ok = ~np.isnan(far[i]); far[i] = np.interp(np.arange(n), np.nonzero(ok)[0], far[i][ok], period=n) if ok.sum() > n * .3 else np.nan
    good = np.nonzero(~np.isnan(far[:, 0]))[0]
    for i in range(m): far[i] = far[good[np.argmin(np.abs(good - i))]]
    for _ in range(5): far = np.maximum(far, (np.roll(far, 1, 1) + np.roll(far, -1, 1)) / 2)
    for _ in range(6): far = far * .5 + (np.roll(far, 1, 1) + np.roll(far, -1, 1)) * .125 + (np.vstack([far[:1], far[:-1]]) + np.vstack([far[1:], far[-1:]])) * .125
    back = suit.matrix_world.inverted(); verts = [back @ Vector((math.sin(j * math.tau / n) * (far[i, j] + .026 * k), mid - math.cos(j * math.tau / n) * (far[i, j] + .026 * k), zs.min() + np.ptp(zs) * i / (m - 1))) for i in range(m) for j in range(n)]
    # Under the arms it is cut lower.
    top = [m - 1 if abs(math.sin(j * math.tau / n)) < .84 else round(m * .66) for j in range(n)]; faces = [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j) for i in range(m - 1) for j in range(n) if i < min(top[j], top[(j + 1) % n])]
    me = bpy.data.meshes.new('trunk'); me.from_pydata(verts, [], faces); me.uv_layers.new(name='UVMap'); me.color_attributes.new('Kind', 'FLOAT_COLOR', 'POINT'); o = bpy.data.objects.new('trunk', me); bpy.context.collection.objects.link(o); o.matrix_world = suit.matrix_world; o.parent = suit.parent
    for g in suit.vertex_groups: o.vertex_groups.new(name=g.name)
    pos = co[near]; world = np.array([suit.matrix_world @ v for v in verts], np.float32)
    for i, p in enumerate(world):
        for e in suit.data.vertices[near[int(np.argmin(((pos - p) ** 2).sum(1)))]].groups: o.vertex_groups[suit.vertex_groups[e.group].name].add([i], e.weight, 'REPLACE')
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o; t = o.modifiers.new('t', 'SOLIDIFY'); t.thickness = .022 * k / suit.matrix_world.to_scale().x; t.offset = -1; bpy.ops.object.modifier_apply(modifier='t'); return o


def rig_point(j, m, low, k): return (j[0] * m * k, j[1] * k, j[2] * k + low)


def helmet(look, skin, k, sheet, relief):
    x, y, s, n, at = slot('hair'); X, Y = np.meshgrid(np.arange(n) / n, np.arange(n) / n); p = np.stack([X * 7, Y * 7, X * 0], -1); dirt, small = cloud(p, look['seed'])[..., None], cloud(p * 6, 3)[..., None]
    shell = V(*look['helmet']) * (.8 + .35 * small); worn = step(.68, .73, cloud(p * V(18, 4, 1), 8))[..., None] * .6; shell = shell * (1 - worn) + V(.30, .29, .26) * worn; w = step(.5, .68, dirt) * .5; shell = shell * (1 - w) + V(.10, .085, .055) * w
    # Quarters of it: the shell, black rubber, the glass of the visor, strap.
    q = np.where(X[..., None] < .5, shell, np.where(Y[..., None] < .34, V(.035, .035, .036) * (.6 + .8 * small), np.where(Y[..., None] < .67, V(.012, .013, .016) * (.8 + .4 * small), V(.12, .115, .08) * (.6 + .7 * small))))
    sheet[at] = np.concatenate([np.clip(q, 0, 1), np.ones((n, n, 1))], -1); relief[at] = np.stack([np.full((n, n), .5), np.full((n, n), .5), np.where(X < .5, .55 + .25 * w[..., 0], np.where(Y < .34, .65, np.where(Y < .67, .06 + .16 * step(.5, .8, small[..., 0]), .9)))], -1)
    top = skin[:, 2].max(); head = skin[skin[:, 2] > top - .16 * k]; mid = Vector(((head[:, 0].max() + head[:, 0].min()) / 2, (head[:, 1].max() + head[:, 1].min()) / 2 + .004 * k, top - .095 * k)); rx, ry = np.ptp(head[:, 0]) / 2 + .030 * k, np.ptp(head[:, 1]) / 2 + .026 * k; rz = .128 * k; out = []

    def finish(o, area):
        me = o.data
        while me.uv_layers: me.uv_layers.remove(me.uv_layers[0])
        me.uv_layers.new(name='UVMap'); uv = me.uv_layers[0].data; (u0, v0, u1, v1) = {'shell': (.02, .02, .48, .98), 'rubber': (.53, .02, .98, .31), 'glass': (.53, .37, .98, .64), 'strap': (.53, .70, .98, .98)}[area]
        for f in me.polygons:
            f.use_smooth = True
            for li in f.loop_indices: c = (me.vertices[me.loops[li].vertex_index].co - mid) / (.4 * k); u, v = min(1, max(0, .5 + c.x + c.z * .3)), min(1, max(0, .5 + c.y - c.z * .5)); uv[li].uv = (x + (u0 + (u1 - u0) * u) * s, 1 - (y + (v0 + (v1 - v0) * v) * s))
        c = me.color_attributes.new('Kind', 'FLOAT_COLOR', 'POINT'); c.data.foreach_set('color', np.tile([.5, 0, 0, 1], len(me.vertices)).astype(np.float32)); o.vertex_groups.new(name='head').add(range(len(me.vertices)), 1, 'REPLACE'); out.append(('pack', o)); return o

    def ball(cut, big, area, thick=.006, shape=None, seg=(40, 28)):
        """Part of an egg round the head. `cut` says which directions are left out."""
        bpy.ops.mesh.primitive_uv_sphere_add(segments=seg[0], ring_count=seg[1], radius=1); o = bpy.context.active_object; b = bmesh.new(); b.from_mesh(o.data); bmesh.ops.delete(b, geom=[v for v in b.verts if cut(v.co)], context='VERTS')
        for v in b.verts: c = v.co.copy(); e = big + (shape(c) if shape else 0); v.co = mid + Vector((c.x * rx * e, c.y * ry * e, c.z * rz * e))
        b.to_mesh(o.data); b.free(); bpy.context.view_layer.objects.active = o; g = o.modifiers.new('t', 'SOLIDIFY'); g.thickness = thick * k; g.offset = 1; bpy.ops.object.modifier_apply(modifier='t'); return finish(o, area)

    def tube(points, r, area):
        c = bpy.data.curves.new('t', 'CURVE'); c.dimensions = '3D'; c.bevel_depth = r * k; c.bevel_resolution = 2; c.use_fill_caps = True; l = c.splines.new('POLY'); l.points.add(len(points) - 1)
        for a, v in zip(l.points, points): a.co = (*v, 1)
        o = bpy.data.objects.new('t', c); bpy.context.collection.objects.link(o); bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.convert(target='MESH'); return finish(bpy.context.active_object, area)

    face = lambda c: c.y < -.30 and c.z < .20 and abs(c.x) < .80
    ears = lambda c: .13 * math.exp(-((c.y + .02) / .36) ** 2 - ((c.z + .42) / .34) ** 2) * (abs(c.x) > .4)
    ball(lambda c: face(c) or c.z < -.86 or (c.z < -.52 and c.y < -.15), 1, 'shell', .008, ears)
    ball(lambda c: not (c.y < -.05 and .16 < c.z < .60), 1.065, 'shell', .010, lambda c: -.02 * abs(c.x))  # what the visor slides under
    down = look['visor']  # 0 pushed up, 1 over the eyes
    ball(lambda c: not (c.y < -.12 and (-.34 < c.z < .26 if down else .14 < c.z < .50) and (down or abs(c.x) < .8)), 1.085 if down else 1.10, 'glass', .003, lambda c: .035 * max(0, -c.y), (56, 40))
    ball(lambda c: not (.10 < abs(c.x) and -.92 < c.z < -.80 and c.y > -.4), .92, 'rubber')
    for m in (-1, 1):
        tube([mid + Vector((m * rx * .96, -ry * .22, -rz * .60)), mid + Vector((m * rx * .66, -ry * .48, -rz * .98)), mid + Vector((m * rx * .30, -ry * .66, -rz * 1.13)), mid + Vector((0, -ry * .70, -rz * 1.16))], .006, 'strap')
        bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=.030 * k, depth=.016 * k, rotation=(0, math.pi / 2, 0), location=mid + Vector((m * (rx * 1.13), -ry * .02, -rz * .36))); bpy.ops.object.transform_apply(location=True, rotation=True, scale=True); finish(bpy.context.active_object, 'rubber')
    side = mid + Vector((rx * 1.14, -ry * .16, -rz * .52)); lips = mid + Vector((.018 * k, -ry * 1.16, -rz * .90)); tube([side, side.lerp(lips, .4) + Vector((.026, -.004, -.004)) * k, side.lerp(lips, .8) + Vector((.016, -.012, 0)) * k, lips], .0035, 'rubber')
    bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=1); o = bpy.context.active_object; o.scale = (.017 * k, .010 * k, .011 * k); o.location = lips; bpy.ops.object.transform_apply(location=True, rotation=True, scale=True); finish(o, 'rubber')
    return out


OLIVE, COYOTE = (.095, .100, .062), (.150, .120, .078)
SUIT, BOOTS = 'male_worksuit01', 'toigo_ankle_boots_male'
P.LOOKS.clear()
P.LOOKS.update({
    'sogunner1': who(1, .50, .45, .80, 1.83, 'caucasian', 'middleage_caucasian_male', [SUIT, BOOTS], 24000, dress=dress, seed=1, vest=COYOTE, helmet=(.075, .080, .055), visor=1),
    'sochief1': who(1, .55, .50, .75, 1.80, 'african', 'middleage_african_male', [SUIT, BOOTS], 24000, dress=dress, seed=2, vest=OLIVE, helmet=(.085, .085, .062), visor=0),
    'sopilot1': who(1, .56, .50, .60, 1.79, 'caucasian', 'middleage_caucasian_male', [SUIT, BOOTS], 20000, dress=dress, seed=3, vest=OLIVE, helmet=(.070, .072, .055), visor=0),
    'sopilot2': who(0, .50, .42, .55, 1.70, 'caucasian', 'middleage_caucasian_female', [SUIT, BOOTS], 20000, dress=dress, seed=4, vest=OLIVE, helmet=(.075, .072, .060), visor=0),
})

if __name__ == '__main__':
    P.main('soldiers')
