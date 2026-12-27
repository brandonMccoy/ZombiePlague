"""The sewer maintenance crew that walks and runs about in level 5, made like the others in people.py and then dressed for the job.

    blender --background --python art/crew.py [-- sewalker1 ...]

Overalls in high visibility colours with bands that shine, rubber waders, tall boots and gloves, a hard hat with a lamp, a breathing mask.
Everything is caked in what they waded through. Writes src/assets/models/crew.glb and people/se*.webp.
"""
import math, os, sys
import numpy as np
import bpy
from mathutils import Matrix, Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import people as P
from people import SIZE, SLOTS, who


def V(*a): return np.array(a, np.float32)


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def noise(p, seed=0):
    """Smooth random numbers in space, 0 to 1."""
    i = np.floor(p).astype(np.int64); f = p - i; f = f * f * (3 - 2 * f)
    out = 0
    for c in range(8):
        o = np.array([c & 1, c >> 1 & 1, c >> 2])
        q = i + o
        h = np.sin((q * (127.1, 311.7, 74.7)).sum(-1) + seed * 17.3) * 43758.5453
        out = out + (h - np.floor(h)) * np.prod(np.where(o, f, 1 - f), -1)
    return out


def cloud(p, seed=0): return noise(p, seed) * .55 + noise(p * 2.1, seed + 1) * .29 + noise(p * 4.3, seed + 2) * .16


def places(m):
    """Where on the body every dot of the sheet lies, as far as this part covers it."""
    me = m.data
    me.calc_loop_triangles()
    co = np.array([m.matrix_world @ v.co for v in me.vertices], np.float32)
    uv = np.empty(len(me.loops) * 2, np.float32); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
    uv = np.stack([uv[:, 0], 1 - uv[:, 1]], 1) * SIZE - .5
    out = np.full((SIZE, SIZE, 3), np.nan, np.float32)
    for t in me.loop_triangles:
        a, b, c = uv[list(t.loops)]; A, B, C = co[list(t.vertices)]
        x0, y0 = np.maximum(0, np.floor(np.minimum(np.minimum(a, b), c)).astype(int)); x1, y1 = np.minimum(SIZE - 1, np.ceil(np.maximum(np.maximum(a, b), c)).astype(int))
        d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(d) < 1e-9: continue
        X, Y = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1))
        u = ((X - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (Y - a[1])) / d; v = ((b[0] - a[0]) * (Y - a[1]) - (X - a[0]) * (b[1] - a[1])) / d
        k = (u >= -.02) & (v >= -.02) & (u + v <= 1.02)
        out[Y[k], X[k]] = A + (B - A) * u[k][:, None] + (C - A) * v[k][:, None]
    # A few dots past every edge, or seams show.
    for _ in range(4):
        for ax, s in ((0, 1), (0, -1), (1, 1), (1, -1)):
            n = np.roll(out, s, ax); e = np.isnan(out[..., 0]) & ~np.isnan(n[..., 0]); out[e] = n[e]
    return out


SILVER, RUBBER = V(.70, .71, .68), V(.075, .080, .075)


def dress(look, made, rig, sheet, relief):
    co = {slot: np.array([m.matrix_world @ v.co for v in m.data.vertices], np.float32) for slot, m in made}
    low = min(c[:, 2].min() for c in co.values()); high = co['skin'][:, 2].max(); k = (high - low) / 1.8
    J = {b: np.array(rig.matrix_world @ rig.data.bones[b].head_local, np.float32) for b in ('lowerarm_l', 'hand_l', 'upperarm_l', 'head', 'neck_01', 'pelvis', 'calf_l', 'foot_l', 'spine_02')}

    def paint(slot, m, how):
        x, y, s = SLOTS[slot]; at = np.s_[int(y * SIZE):int((y + s) * SIZE), int(x * SIZE):int((x + s) * SIZE)]
        p = places(m)[at]; on = ~np.isnan(p[..., 0])
        q = (p[on] - V(0, 0, low)) / k   # as if everyone were 1.8 m tall
        lum = sheet[at][on][:, :3].mean(1); lum = lum / max(.02, lum.mean())
        c, r = sheet[at][on][:, :3].copy(), relief[at][on][:, 2].copy()
        c, r = how(q, lum, c, r)
        view = sheet[at]; row = view[on]; row[:, :3] = np.clip(c, 0, 1); view[on] = row
        view = relief[at]; row = view[on]; row[:, 2] = np.clip(r, .05, 1); view[on] = row

    fit = lambda v: (v - V(0, 0, low)) / k
    elbow, wrist, shoulder = fit(J['lowerarm_l']), fit(J['hand_l']), fit(J['upperarm_l'])
    fore, upper = wrist - elbow, elbow - shoulder

    def arm(q):
        """How far down the forearm and upper arm, 0 to 1, and whether it is an arm at all."""
        m = np.stack([np.abs(q[:, 0]), q[:, 1], q[:, 2]], 1)
        a, b = (m - elbow) @ fore / (fore @ fore), (m - shoulder) @ upper / (upper @ upper)
        near = lambda o, d, t: np.linalg.norm(m - o - np.clip(t, 0, 1.6)[:, None] * d, axis=1)
        far = np.minimum(near(elbow, fore, a), near(shoulder, upper, b))
        return a, b, (m[:, 0] > shoulder[0] * .92) & (far < .14)

    def filth(q, c, r, deep):
        """Dried sewage up to the thighs, splashes over that, and old blood down the front."""
        n, s = cloud(q * 9, 3), cloud(q * 38, 5)
        run = cloud(q * V(34, 34, 5), 9)
        w = step(deep + .35, deep - .25, q[:, 2] + (n - .5) * .7) * .85
        w = np.maximum(w, step(.60, .74, n * .6 + run * .4) * .65)
        mud = V(.125, .105, .060) * (.45 + 1.0 * s)[:, None]
        c = c * (1 - w[:, None]) + mud * w[:, None]
        slime = step(.60, .68, cloud(q * 14, 31)) * step(1.2, .5, q[:, 2]) * .6
        c = c * (1 - slime[:, None]) + V(.13, .15, .05) * (.5 + s)[:, None] * slime[:, None]
        blood = step(.52, .62, cloud(q * V(11, 11, 6), look['seed'] + 40) + .12 * step(.05, -.12, q[:, 1]) * step(.9, 1.3, q[:, 2]) - .09)
        c = c * (1 - blood[:, None] * .9) + V(.165, .022, .016) * (.45 + .9 * s)[:, None] * blood[:, None] * .9
        return c, r - slime * .45 - blood * .25

    def suit(q, lum, c, r):
        a, b, is_arm = arm(q)
        z, ax = q[:, 2], np.abs(q[:, 0])
        cloth = np.clip(lum, .25, 1.6)[:, None] ** 1.15
        main, trim = V(*look['suit']), V(*look.get('vest', look['suit']))
        c = main * cloth
        vest = ~is_arm & (z > .98) & ('vest' in look)
        c = np.where(vest[:, None], trim * cloth, c)
        # Bands that throw the light back, with a dark edge.
        gap = np.full(len(q), 9.)
        for at_z in (1.06, 1.24): gap = np.where(~is_arm, np.minimum(gap, np.abs(z - at_z)), gap)
        gap = np.where(~is_arm & (z > 1.24), np.minimum(gap, np.abs(ax - .105)), gap)
        gap = np.where(is_arm, np.minimum(np.abs(a - .40) * .26, np.abs(b - .62) * .28), gap)
        if not look.get('wade'):
            for at_z in (.50, .62): gap = np.minimum(gap, np.where(~is_arm, np.abs(z - at_z), 9))
        band, edge = step(.026, .022, gap), step(.040, .036, gap)
        c = c * (1 - edge[:, None]) + (V(.72, .74, .08) if main[0] > .6 and main[1] < .5 else V(.75, .28, .03)) * cloth * edge[:, None]
        c = c * (1 - band[:, None]) + SILVER * (.75 + .25 * cloth) * band[:, None]
        r = r * (1 - band) + .30 * band
        wade = look.get('wade', 0)
        if wade:  # rubber up to there, with braces over the shoulders
            top = wade + .02 * np.sin(q[:, 0] * 14)
            w = np.maximum(step(top + .004, top - .004, z) * ~is_arm, step(.024, .020, np.abs(ax - .115)) * ~is_arm * (z > wade))
            seam = step(.010, .004, np.abs(ax - .02 - z * .10)) * (z < .8)
            c = c * (1 - w[:, None]) + V(*look['rubber']) * (.75 + .25 * cloth) * (1 - .4 * seam[:, None]) * w[:, None]
            r = r * (1 - w) + .34 * w
        boot = step(.405, .398, z)
        rim = step(.022, .016, np.abs(z - .385)) * boot
        c = c * (1 - boot[:, None]) + (RUBBER * (.8 + .3 * cloth) * (1 - rim[:, None]) + V(*look['rim']) * rim[:, None]) * boot[:, None]
        r = r * (1 - boot) + .32 * boot
        return filth(q, c, r, look['deep'])

    def boots(q, lum, c, r):
        return filth(q, RUBBER * np.clip(lum, .4, 1.5)[:, None], np.full(len(q), .32), look['deep'])

    def gloves(q, lum, c, r):
        a, _, is_arm = arm(q)
        w = (step(.86, .88, a) * is_arm)[:, None]
        g, rough = filth(q, V(*look['gloves']) * np.clip(lum, .5, 1.4)[:, None] ** .6, np.full(len(q), .42), .2)
        return c * (1 - w) + g * w, r * (1 - w[:, 0]) + rough * w[:, 0]

    by = dict(made)
    for slot, m in made:
        if slot in ('wear0', 'shoes', 'skin'): paint(slot, m, {'wear0': suit, 'shoes': boots, 'skin': gloves}[slot])
    # Rubber on the hands is not skin any more.
    skin = by['skin'].data
    q = (co['skin'] - V(0, 0, low)) / k; a, _, is_arm = arm(q)
    kind = skin.color_attributes['Kind'].data
    for i in np.nonzero(is_arm & (a > .87))[0]: kind[int(i)].color = (.5, 0, 0, 1)
    # The shafts of the boots stand off the legs, and the gloves are thick.
    wear = by['wear0']; q = (co['wear0'] - V(0, 0, low)) / k; turn = wear.matrix_world.inverted().to_3x3()
    normal = [wear.matrix_world.to_3x3() @ v.normal for v in wear.data.vertices]
    for i, z in enumerate(q[:, 2]):
        if z < .40: wear.data.vertices[i].co += turn @ (normal[i].normalized() * k * (.010 + .016 * float(step(.18, .39, z))))
    return hat(look, co, k, sheet, relief, J) if look.get('hat') else []


def hat(look, co, k, sheet, relief, J):
    """A hard hat with a brim, ribs and a lamp, and for some a mask with two filters. They use the place of the hair on the sheet."""
    x, y, s = SLOTS['hair']; n = int(SIZE * s); at = np.s_[int(y * SIZE):int(y * SIZE) + n, int(x * SIZE):int(x * SIZE) + n]
    X, Y = np.meshgrid(np.arange(n) / n, np.arange(n) / n); p = np.stack([X * 7, Y * 7, X * 0], -1)
    dirt, small = cloud(p, look['seed'])[..., None], cloud(p * 6, look['seed'] + 3)[..., None]
    base = V(*look['hat']) * (.75 + .4 * small); w = step(.45, .62, dirt) * .8
    base = base * (1 - w) + V(.12, .10, .06) * (.5 + small) * w
    scratch = step(.66, .72, cloud(p * V(30, 3, 1), 8))[..., None] * .5
    base = base * (1 - scratch) + V(.55, .54, .5) * scratch
    # Quarters of it: the shell, black rubber, the glass of the lamp, metal.
    q = np.where(X[..., None] < .5, base, np.where(Y[..., None] < .34, V(.055, .055, .055) * (.6 + .8 * small), np.where(Y[..., None] < .67, V(.95, .92, .78) * (.8 + .2 * small), V(.36, .35, .33) * (.5 + .8 * small))))
    sheet[at] = np.concatenate([np.clip(q, 0, 1), np.ones((n, n, 1))], -1)
    rough = np.where(X < .5, .33 + .4 * w[..., 0], np.where(Y < .34, .6, np.where(Y < .67, .1, .35)))
    relief[at] = np.stack([np.full((n, n), .5), np.full((n, n), .5), rough], -1)
    skin = co['skin']; top = skin[:, 2].max(); head = skin[skin[:, 2] > top - .16 * k]
    mid = Vector(((head[:, 0].max() + head[:, 0].min()) / 2, (head[:, 1].max() + head[:, 1].min()) / 2, top - .085 * k))
    rx, ry = (np.ptp(head[:, 0]) / 2 + .018 * k), (np.ptp(head[:, 1]) / 2 + .016 * k)
    out = []

    def finish(o, area):
        me = o.data
        while me.uv_layers: me.uv_layers.remove(me.uv_layers[0])
        me.uv_layers.new(name='UVMap'); uv = me.uv_layers[0].data
        (u0, v0, u1, v1) = {'shell': (.02, .02, .48, .98), 'rubber': (.53, .02, .98, .31), 'glass': (.53, .37, .98, .64), 'metal': (.53, .70, .98, .98)}[area]
        for f in me.polygons:
            f.use_smooth = True
            for li in f.loop_indices:
                c = (me.vertices[me.loops[li].vertex_index].co - mid) / (.4 * k)
                u, v = min(1, max(0, .5 + c.x + c.z * .3)), min(1, max(0, .5 + c.y - c.z * .3))
                uv[li].uv = (x + (u0 + (u1 - u0) * u) * s, 1 - (y + (v0 + (v1 - v0) * v) * s))
        c = me.color_attributes.new('Kind', 'FLOAT_COLOR', 'POINT')
        c.data.foreach_set('color', np.tile([.5, 0, 0, 1], len(me.vertices)).astype(np.float32))
        o.vertex_groups.new(name='head').add(range(len(me.vertices)), 1, 'REPLACE')
        out.append(('pack', o))

    def shape(kind, loc, big, area, rot=(0, 0, 0), **more):
        {'ball': bpy.ops.mesh.primitive_uv_sphere_add, 'tube': bpy.ops.mesh.primitive_cylinder_add, 'box': bpy.ops.mesh.primitive_cube_add}[kind](**more)
        o = bpy.context.active_object
        o.scale, o.rotation_euler, o.location = big, rot, loc
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        finish(o, area)
        return o

    # The shell: half a ball, its rim flared to a brim that is longest in front. It sits a little crooked.
    bpy.ops.mesh.primitive_uv_sphere_add(segments=28, ring_count=18, radius=1)
    o = bpy.context.active_object; me = o.data
    import bmesh
    b = bmesh.new(); b.from_mesh(me)
    bmesh.ops.delete(b, geom=[v for v in b.verts if v.co.z < -.05], context='VERTS')
    for v in b.verts:
        c = v.co.copy(); a = math.atan2(c.x, -c.y); rim = c.z < .06
        rib = .035 * max(0, 1 - abs(abs(c.x) - .0) / .13) * (c.z > .25) + .02 * max(0, 1 - abs(abs(c.x) - .36) / .09) * (c.z > .25)
        wide = 1 + (.10 + .24 * max(0, math.cos(a)) ** 2) * rim + rib
        v.co = Vector((c.x * rx * wide, c.y * ry * wide, (c.z * .118 + rib * .1) * k - (.012 * k * max(0, math.cos(a)) if rim else 0)))
    b.to_mesh(me); b.free()
    lean = Matrix.Translation(mid) @ Matrix.Rotation(look.get('lean', .05), 4, 'Y') @ Matrix.Rotation(-.06, 4, 'X')
    me.transform(lean)
    o.modifiers.new('t', 'SOLIDIFY').thickness = .004 * k; bpy.ops.object.modifier_apply(modifier='t')
    finish(o, 'shell')
    front = lean @ Vector((0, -ry * 1.03, .040 * k))
    ahead = (lean.to_3x3() @ Vector((0, -1, .12))).normalized()
    turn = ahead.to_track_quat('Z', 'Y').to_euler()
    shape('box', front, (.030 * k, .010 * k, .022 * k), 'rubber', size=1.6)
    shape('tube', front + ahead * .016 * k, (.024 * k, .024 * k, .017 * k), 'metal', turn, vertices=14)
    shape('ball', front + ahead * .032 * k, (.020 * k, .020 * k, .007 * k), 'glass', turn, segments=12, ring_count=6)
    look['lamp'] = front + ahead * .041 * k
    if look.get('mask'):
        face = skin[(np.abs(skin[:, 0] - mid.x) < .02 * k) & (skin[:, 2] < top - .13 * k) & (skin[:, 2] > top - .22 * k)]
        nose = Vector((mid.x, face[:, 1].min(), top - .178 * k))
        shape('ball', nose + Vector((0, .024, -.004)) * k, (.046 * k, .046 * k, .046 * k), 'rubber', segments=16, ring_count=10)
        shape('tube', nose + Vector((0, -.020, -.008)) * k, (.017 * k, .017 * k, .012 * k), 'metal', (math.pi / 2, 0, 0), vertices=12)
        for m in (-1, 1):
            way = Vector((m * .85, -.5, -.12)).normalized()
            shape('tube', nose + Vector((m * .043, .004, -.012)) * k + way * .012 * k, (.030 * k, .030 * k, .013 * k), 'shell', way.to_track_quat('Z', 'Y').to_euler(), vertices=16)
    return out


ORANGE, LIME, NAVY, GREY = (.86, .27, .04), (.66, .76, .06), (.10, .13, .20), (.30, .31, .30)
SUIT, BOOTS = 'male_worksuit01', 'toigo_ankle_boots_male'
P.LOOKS.clear()
P.LOOKS.update({
    'sewalker1': who(1, .72, .55, .45, 1.77, 'caucasian', 'old_caucasian_male', [SUIT, BOOTS], dress=dress, seed=1, suit=ORANGE, rim=(.75, .6, .08), gloves=(.10, .20, .22), deep=.35, hat=(.80, .79, .74), lean=.07),
    'sewalker2': who(1, .62, .78, .5, 1.76, 'caucasian', 'middleage_caucasian_male', [SUIT, BOOTS], dress=dress, seed=2, suit=NAVY, vest=LIME, wade=.92, rubber=(.16, .19, .11), rim=(.16, .19, .11), gloves=(.62, .22, .05), deep=.5, hat=(.80, .60, .05), mask=True, lean=-.05),
    'sewalker3': who(1, .6, .5, .55, 1.84, 'african', 'middleage_african_male', [SUIT, BOOTS], dress=dress, seed=3, suit=GREY, wade=1.22, rubber=(.13, .15, .10), rim=(.13, .15, .10), gloves=(.07, .07, .07), deep=.75, hat=(.74, .25, .04), lean=.10),
    'serunner1': who(1, .47, .32, .6, 1.79, 'asian', 'middleage_asian_male', [SUIT, BOOTS], dress=dress, seed=4, suit=LIME, rim=(.6, .1, .06), gloves=(.07, .07, .07), deep=.2, hat=(.10, .22, .50), lean=-.12),
    'serunner2': who(0, .48, .32, .5, 1.71, 'caucasian', 'young_caucasian_female', [SUIT, BOOTS, 'ponytail01'], dress=dress, seed=5, suit=GREY, vest=ORANGE, rim=(.75, .6, .08), gloves=(.55, .45, .06), deep=.3),
})

if __name__ == '__main__':
    P.main('crew')
