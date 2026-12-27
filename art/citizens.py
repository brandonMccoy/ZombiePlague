"""The dead of the city center, level 6: tourists, office workers, joggers, construction workers, a riot cop, a bike courier, a hot dog vendor and a mascot.

    blender --background --python art/citizens.py [-- ciwalker1 ...]

Made like the others in people.py and dressed as in crew.py. What they wear besides clothes is made here and painted on a free part of the sheet.
What they carry in their hands is in art/citygear.py. Writes src/assets/models/citizens.glb and people/ci*.webp.
"""
import math, os, sys
import numpy as np
import bpy, bmesh
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import people as P
import crew as C
from people import SIZE, SLOTS, who
from crew import V, cloud, noise, places, step

HERE = os.path.dirname(os.path.abspath(__file__))
BLACK, WHITE, NEON, HIVIS, ORANGE = (.055, .057, .062), (.62, .60, .56), (.75, .95, .08), (.70, .82, .06), (.90, .30, .04)


def letters(word, w, h, pad=.08):
    """The word as a picture of w by h dots, 0 to 1, filling it but for `pad` on every side."""
    c = bpy.data.curves.new(word, 'FONT'); c.body = word; c.align_x = 'CENTER'
    c.font = bpy.data.fonts.load(os.path.join(HERE, 'library', 'fonts', 'Anton-Regular.ttf'), check_existing=True)
    o = bpy.data.objects.new(word, c); bpy.context.scene.collection.objects.link(o)
    m = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    v = np.array([a.co[:2] for a in m.vertices]); lo, hi = v.min(0), v.max(0)
    v = (v - lo) / (hi - lo) * (1 - 2 * pad) + pad
    m.calc_loop_triangles()
    tree = BVHTree.FromPolygons([Vector((x, y, 0)) for x, y in v.tolist()], [tuple(t.vertices) for t in m.loop_triangles])
    bpy.data.objects.remove(o)
    out = np.zeros((h, w), np.float32); down = Vector((0, 0, -1))
    for j in range(h):
        for i in range(w):
            for a in (.25, .75):
                for b in (.25, .75):
                    out[j, i] += .25 * (tree.ray_cast(Vector(((i + a) / w, 1 - (j + b) / h, 1)), down)[0] is not None)
    return out


class Dresser:
    """One person on the table: where everything is, paint for what they wear, and things to put on them."""

    def __init__(self, look, made, rig, sheet, relief):
        self.look, self.made, self.rig, self.sheet, self.relief = look, made, rig, sheet, relief
        self.co = {slot: np.array([m.matrix_world @ v.co for v in m.data.vertices], np.float32) for slot, m in made}
        self.low = min(c[:, 2].min() for c in self.co.values()); self.high = self.co['skin'][:, 2].max(); self.k = (self.high - self.low) / 1.8
        names = ('head', 'neck_01', 'pelvis', 'spine_01', 'spine_02', 'spine_03') + tuple(f'{b}_{s}' for s in 'lr' for b in ('upperarm', 'lowerarm', 'hand', 'thigh', 'calf', 'foot', 'middle_01'))
        self.J = {b: np.array(rig.matrix_world @ rig.data.bones[b].head_local, np.float32) for b in names}
        self.by = dict(made); self.out = []
        slot = 'wear1' if 'wear1' not in self.by else 'brows'
        self.x, self.y, self.s = SLOTS[slot]; self.n = int(SIZE * self.s); self.cells = 16; self.used = np.zeros((16, 16), bool)
        self.elbow, self.wrist, self.shoulder = (self.fit(self.J[b]) for b in ('lowerarm_l', 'hand_l', 'upperarm_l'))
        self.fore, self.upper = self.wrist - self.elbow, self.elbow - self.shoulder
        top = self.high; head = self.co['skin'][self.co['skin'][:, 2] > top - .16 * self.k]
        self.mid = Vector(((head[:, 0].max() + head[:, 0].min()) / 2, (head[:, 1].max() + head[:, 1].min()) / 2, top - .085 * self.k))
        self.rx, self.ry = np.ptp(head[:, 0]) / 2, np.ptp(head[:, 1]) / 2
        self.trees = {}

    def fit(self, v): return (v - V(0, 0, self.low)) / self.k
    def real(self, x, y, z): return Vector((x * self.k, y * self.k, z * self.k + self.low))

    def arm(self, q):
        m = np.stack([np.abs(q[:, 0]), q[:, 1], q[:, 2]], 1)
        a, b = (m - self.elbow) @ self.fore / (self.fore @ self.fore), (m - self.shoulder) @ self.upper / (self.upper @ self.upper)
        near = lambda o, d, t: np.linalg.norm(m - o - np.clip(t, 0, 1.6)[:, None] * d, axis=1)
        return a, b, (m[:, 0] > self.shoulder[0] * .92) & (np.minimum(near(self.elbow, self.fore, a), near(self.shoulder, self.upper, b)) < .14)

    def paint(self, slot, how):
        """`how` gets places as if everyone were 1.8 m tall, how light the cloth was there, its colour and its roughness, and gives the last two back."""
        if slot not in self.by: return
        x, y, s = SLOTS[slot]; at = np.s_[int(y * SIZE):int((y + s) * SIZE), int(x * SIZE):int((x + s) * SIZE)]
        p = places(self.by[slot])[at]; on = ~np.isnan(p[..., 0]); q = self.fit(p[on])
        lum = self.sheet[at][on][:, :3].mean(1); lum = np.clip(lum / max(.02, lum.mean()), .2, 1.7)
        c, r = how(q, lum, self.sheet[at][on][:, :3].copy(), self.relief[at][on][:, 2].copy())
        view = self.sheet[at]; row = view[on]; row[:, :3] = np.clip(c, 0, 1); view[on] = row
        view = self.relief[at]; row = view[on]; row[:, 2] = np.clip(r, .05, 1); view[on] = row

    def dyed(self, slot, color, rough=.85, more=None, filth=.45):
        """Cloth of one colour with its own folds, street dirt from below and old blood, and whatever `more` draws on it."""
        def how(q, lum, c, r):
            c = V(*color) * lum[:, None] ** .9; r = np.full(len(q), rough, np.float32)
            if more: c, r = more(q, lum, c, r)
            n, s = cloud(q * 9, 3), cloud(q * 38, 5)
            w = np.clip(step(.75, .1, q[:, 2] + (n - .5) * .6) * .6 + step(.56, .72, n * .6 + s * .4) * .5, 0, 1) * filth
            c = c * (1 - w[:, None]) + V(.09, .08, .065) * (.5 + s)[:, None] * w[:, None]
            blood = step(.55, .64, cloud(q * V(11, 11, 6), self.look['seed'] + 40) + .12 * step(.05, -.12, q[:, 1]) * step(.9, 1.3, q[:, 2]) - .08) * .9
            c = c * (1 - blood[:, None]) + V(.165, .022, .016) * (.45 + .9 * s)[:, None] * blood[:, None]
            return c, r - blood * .25
        self.paint(slot, how)

    # ------------------------------------------------------------ things
    def cell(self, w=1, h=1, color=(.5, .5, .5), rough=.6, draw=None, dirt=.45):
        """A free patch of the sheet, w by h sixteenths, painted. `draw` gets the picture and may change it. Gives back its corners."""
        for j in range(17 - h):
            for i in range(17 - w):
                if not self.used[j:j + h, i:i + w].any(): break
            else: continue
            break
        else: raise RuntimeError('sheet full')
        self.used[j:j + h, i:i + w] = True
        u = self.n // 16; W, H = w * u, h * u
        X, Y = np.meshgrid(np.arange(W) / u, np.arange(H) / u); p = np.stack([X * 1.1 + i * 3, Y * 1.1 + j * 3, X * 0], -1).reshape(-1, 3)
        big, small = cloud(p, self.look['seed']).reshape(H, W, 1), cloud(p * 5, self.look['seed'] + 3).reshape(H, W, 1)
        pic = np.tile(V(*color), (H, W, 1)) * (.8 + .4 * small)
        if draw is not None: pic = draw(pic, X / w, Y / h) * (.8 + .4 * small)
        d = step(.42, .66, big) * dirt; pic = pic * (1 - d) + V(.09, .075, .055) * (.5 + small) * d
        X0, Y0 = int(self.x * SIZE) + i * u, int(self.y * SIZE) + j * u
        self.sheet[Y0:Y0 + H, X0:X0 + W] = np.concatenate([np.clip(pic, 0, 1), np.ones((H, W, 1))], -1)
        self.relief[Y0:Y0 + H, X0:X0 + W] = np.concatenate([np.full((H, W, 2), .5), np.clip(rough + .3 * d, .05, 1)], -1)
        e = 1.5 / SIZE
        return X0 / SIZE + e, Y0 / SIZE + e, (X0 + W) / SIZE - e, (Y0 + H) / SIZE - e

    def finish(self, o, cell, bone, kind=2, flat=False, axes=None):
        """Lays the whole patch over every side of the thing. `axes` are two ways, right and up, to lay it on seen from there only."""
        me = o.data
        while me.uv_layers: me.uv_layers.remove(me.uv_layers[0])
        me.uv_layers.new(name='UVMap'); uv = me.uv_layers[0].data
        co = np.array([v.co for v in me.vertices]); lo, hi = co.min(0), co.max(0); size = np.maximum(hi - lo, 1e-5); u0, v0, u1, v1 = cell
        if axes: A, B = (np.array(a, float) for a in axes); ca, cb = co @ A, co @ B; a0, b0, ar, br = ca.min(), cb.min(), max(1e-5, np.ptp(ca)), max(1e-5, np.ptp(cb))
        for f in me.polygons:
            f.use_smooth = not flat
            n = max(range(3), key=lambda i: abs(f.normal[i])); i, j = [(1, 2), (0, 2), (0, 1)][n]; m = [1, 1, 1][n] * (1 if f.normal[n] > 0 else -1) * (-1 if n == 1 else 1)
            for li in f.loop_indices:
                vi = me.loops[li].vertex_index
                if axes: a, b = (ca[vi] - a0) / ar, (cb[vi] - b0) / br
                else:
                    a, b = (co[vi][i] - lo[i]) / size[i], (co[vi][j] - lo[j]) / size[j]
                    if m < 0: a = 1 - a
                uv[li].uv = (u0 + (u1 - u0) * a, 1 - (v1 - (v1 - v0) * b))
        while me.color_attributes: me.color_attributes.remove(me.color_attributes[0])
        c = me.color_attributes.new('Kind', 'FLOAT_COLOR', 'POINT')
        c.data.foreach_set('color', np.tile([kind / 4, 0, 0, 1], len(me.vertices)).astype(np.float32))
        o.vertex_groups.clear()
        if isinstance(bone, str): o.vertex_groups.new(name=bone).add(range(len(me.vertices)), 1, 'REPLACE')
        else:  # weights like those of the nearest cloth or skin
            self.follow(o, bone)
        self.out.append(('pack', o))
        return o

    def follow(self, o, slots):
        for slot in slots:
            if slot in self.by: src = self.by[slot]; break
        co = self.co[slot]; names = [g.name for g in src.vertex_groups]; groups = {}
        from mathutils.kdtree import KDTree
        if slot not in self.trees:
            t = KDTree(len(co)); [t.insert(c, i) for i, c in enumerate(co.tolist())]; t.balance(); self.trees[slot] = t
        for v in o.data.vertices:
            near = self.trees[slot].find_n(v.co, 4); total = sum(1 / (d + .005) for _, _, d in near)
            for _, i, d in near:
                for g in src.data.vertices[i].groups:
                    n = names[g.group]
                    if n not in P_BONES: continue
                    groups.setdefault(n, {}); groups[n][v.index] = groups[n].get(v.index, 0) + g.weight * (1 / (d + .005)) / total
        for n, w in groups.items():
            g = o.vertex_groups.new(name=n)
            for i, x in w.items(): g.add([i], x, 'REPLACE')

    def shape(self, kind, loc, big, cell, bone, rot=(0, 0, 0), bevel=0, stuff=2, axes=None, edit=None, **more):
        if kind == 'box': more = {'size': 2, **more}
        {'ball': bpy.ops.mesh.primitive_uv_sphere_add, 'tube': bpy.ops.mesh.primitive_cylinder_add, 'box': bpy.ops.mesh.primitive_cube_add, 'ring': bpy.ops.mesh.primitive_torus_add, 'cone': bpy.ops.mesh.primitive_cone_add}[kind](**more)
        o = bpy.context.active_object; o.scale = [b * self.k for b in big] if kind != 'ring' else big
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        if bevel:
            b = o.modifiers.new('b', 'BEVEL'); b.width = bevel * self.k; b.segments = 2; b.limit_method = 'ANGLE'; bpy.ops.object.modifier_apply(modifier='b')
        if edit:
            for v in o.data.vertices: v.co = Vector(edit(*(v.co / self.k))) * self.k
        o.rotation_euler, o.location = rot, loc
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        return self.finish(o, cell, bone, stuff, axes=axes)

    def band(self, pts, wide, thick, cell, bone=('wear0', 'skin'), on='wear0', lift=.008, up=(0, 0, 1)):
        """A strap along points, laid on the cloth."""
        k = self.k; pts = [Vector(p) for p in pts]; fine = [pts[i].lerp(pts[i + 1], j / 5) for i in range(len(pts) - 1) for j in range(5)] + [pts[-1]]
        verts = []
        for i, p in enumerate(fine):
            d = (fine[min(i + 1, len(fine) - 1)] - fine[max(i - 1, 0)]).normalized(); out = Vector((p.x, p.y - self.mid.y, 0)).normalized() if up is None else Vector(up)
            side = d.cross(out); side = side.normalized() if side.length > .05 else Vector((1, 0, 0))
            verts += [p - side * wide * k / 2, p + side * wide * k / 2]
        me = bpy.data.meshes.new('strap'); me.from_pydata(verts, [], [(i * 2, i * 2 + 1, i * 2 + 3, i * 2 + 2) for i in range(len(fine) - 1)])
        o = bpy.data.objects.new('strap', me); bpy.context.collection.objects.link(o); self.only(o)
        w = o.modifiers.new('w', 'SHRINKWRAP'); w.target = self.by.get(on, self.by['skin']); w.offset = lift * k; w.wrap_mode = 'ABOVE_SURFACE'; w.wrap_method = 'NEAREST_SURFACEPOINT'
        o.modifiers.new('t', 'SOLIDIFY').thickness = thick * k
        for m in ('w', 't'): bpy.ops.object.modifier_apply(modifier=m)
        return self.finish(o, cell, bone)

    def only(self, o):
        for x in bpy.context.selected_objects: x.select_set(False)
        bpy.context.view_layer.objects.active = o; o.select_set(True)

    def front(self, x, z, slot='wear0', back=False):
        """The spot of the cloth at that height, in front or behind."""
        co = self.fit(self.co.get(slot, self.co['skin'])); near = co[(np.abs(co[:, 0] - x) < .03) & (np.abs(co[:, 2] - z) < .03)]
        if not len(near): near = co[np.argsort(np.abs(co[:, 0] - x) + np.abs(co[:, 2] - z))[:8]]
        return float(near[:, 1].max() if back else near[:, 1].min())

    def patch(self, x, z, w, h, cell, back=False, lift=.004, slot='wear0'):
        """A sheet pressed on the chest or the back, like a race number."""
        side = 1 if back else -1; verts, faces, n = [], [], 9
        for j in range(n):
            for i in range(n): verts.append(self.real(x + (i / (n - 1) - .5) * w, self.front(x, z, slot, back) + side * .10, z + (j / (n - 1) - .5) * h))
        faces = [(j * n + i, j * n + i + 1, (j + 1) * n + i + 1, (j + 1) * n + i) for j in range(n - 1) for i in range(n - 1)]
        me = bpy.data.meshes.new('patch'); me.from_pydata(verts, [], faces if not back else [f[::-1] for f in faces]); o = bpy.data.objects.new('patch', me); bpy.context.collection.objects.link(o); self.only(o)
        s = o.modifiers.new('w', 'SHRINKWRAP'); s.target = self.by[slot]; s.wrap_method = 'PROJECT'; s.use_project_x = s.use_project_z = False; s.use_project_y = True; s.use_positive_direction = s.use_negative_direction = True; s.offset = lift * self.k
        bpy.ops.object.modifier_apply(modifier='w')
        return self.finish(o, cell, (slot, 'skin'), axes=((-1 if back else 1, 0, 0), (0, 0, 1)))

    def dome(self, cell, wide=.012, tall=.122, brim=None, cut=-.05, crown=None, lean=0, bone='head', z=0):
        """A hat: half a ball on the head. `brim` gives how far it stands out toward an angle, 0 ahead."""
        k = self.k; bpy.ops.mesh.primitive_uv_sphere_add(segments=28, ring_count=18, radius=1)
        o = bpy.context.active_object; b = bmesh.new(); b.from_mesh(o.data)
        bmesh.ops.delete(b, geom=[v for v in b.verts if v.co.z < cut], context='VERTS')
        low = min(v.co.z for v in b.verts); rx, ry = self.rx + wide * k, self.ry + wide * k
        for v in b.verts:
            c = v.co.copy(); a = math.atan2(c.x, -c.y); rim = c.z < low + .02
            out, drop = brim(a) if rim and brim else (0, 0); g = 1 + (crown(c) if crown and not rim else 0); r = math.hypot(c.x, c.y) or 1
            v.co = Vector((c.x * rx * g + c.x / r * out * k, c.y * ry * g + c.y / r * out * k, c.z * tall * k * g - drop * k))
        b.to_mesh(o.data); b.free()
        o.data.transform(Matrix.Translation(self.mid + Vector((0, 0, z * k))) @ Matrix.Rotation(lean, 4, 'Y') @ Matrix.Rotation(-.05, 4, 'X'))
        self.only(o); o.modifiers.new('t', 'SOLIDIFY').thickness = .004 * k; bpy.ops.object.modifier_apply(modifier='t')
        return self.finish(o, cell, bone)


P_BONES = {b for _, l in P.BONES.values() for b in l}


# ---------------------------------------------------------------- patterns
def flowers(a, b):
    """The shirt of a man on holiday."""
    def more(q, lum, c, r):
        for n, (size, col) in enumerate(((9, V(*a)), (13, V(*b)), (17, V(.05, .22, .06)))):
            g = np.stack([np.arctan2(q[:, 0], -q[:, 1]) * .17, q[:, 2]], 1) * size + n * 7.3; i = np.floor(g); f = g - i - .5
            h = lambda k: np.modf(np.abs(np.sin(i @ V(127.1, 311.7) + k * 31.7) * 43758.5))[0]
            d = f - np.stack([h(1) - .5, h(2) - .5], 1) * .35; ang = np.arctan2(d[:, 1], d[:, 0]) + h(3) * 6
            w = step(0, -.04, np.linalg.norm(d, axis=1) - .24 - .10 * np.cos(ang * (5 if n < 2 else 2)))[:, None]
            c = c * (1 - w) + col * lum[:, None] * w
        return c, r
    return more


def printed(word, at_z, wide, tall, color, x=0., back=False):
    """A word on the front of the cloth."""
    pic = letters(word, 160, int(160 * tall / wide), .01)
    def more(q, lum, c, r):
        u, v = (q[:, 0] * (-1 if back else 1) - x) / wide + .5, (at_z - q[:, 2]) / tall + .5
        on = (u > 0) & (u < 1) & (v > 0) & (v < 1) & ((q[:, 1] > .02) if back else (q[:, 1] < -.02)); w = np.zeros(len(q), np.float32)
        w[on] = pic[(v[on] * pic.shape[0]).astype(int), (u[on] * 160).astype(int)]; w = w[:, None] * .9
        return c * (1 - w) + V(*color) * w * np.clip(lum, .6, 1.2)[:, None], r
    return more


def both(*fs):
    def more(q, lum, c, r):
        for f in fs: c, r = f(q, lum, c, r)
        return c, r
    return more


def stripes(d, color, side=True, chest=None):
    """Down the outside of the legs and arms, or round the chest."""
    def more(q, lum, c, r):
        a, b, arm = d.arm(q); w = np.zeros(len(q), np.float32)
        if side: w = np.maximum(w, step(.020, .014, np.abs(q[:, 1] - .01)) * (np.abs(q[:, 0]) > .13) * ~arm * (q[:, 2] < .95))
        for z in chest or (): w = np.maximum(w, step(.028, .022, np.abs(q[:, 2] - z)) * ~arm)
        w = w[:, None]; return c * (1 - w) + V(*color) * lum[:, None] * w, r
    return more


def vest(d, color):
    """A high visibility vest over whatever is there, with bands that shine."""
    def more(q, lum, c, r):
        _, _, arm = d.arm(q); z, ax = q[:, 2], np.abs(q[:, 0])
        on = ~arm & (z > .93) & ~((q[:, 1] < 0) & (ax < .035 + .10 * step(1.15, 1.5, z)))
        gap = np.minimum(np.minimum(np.abs(z - 1.04), np.abs(z - 1.20)), np.where(z > 1.20, np.abs(ax - .115), 9)); band = (step(.027, .023, gap) * on)[:, None]; w = on[:, None]
        c = np.where(w, V(*color) * lum[:, None], c); c = c * (1 - band) + C.SILVER * (.8 + .2 * lum[:, None]) * band
        return c, np.where(on, .7, r) * (1 - band[:, 0]) + .3 * band[:, 0]
    return more


# ---------------------------------------------------------------- people
def tourist(look, *a):
    """Flowered shirt, camera round his neck, a bag on his belly and a hat against a sun that is gone."""
    d = Dresser(look, *a)
    d.dyed('wear0', look['shirt'], more=flowers(*look['petals'])); d.dyed('wear1', (.46, .40, .29))
    black, glass, tan = d.cell(3, 3, BLACK, .4), d.cell(1, 1, (.02, .03, .06), .08), d.cell(4, 4, (.60, .54, .40), .85)
    y = d.front(0, 1.17) - .045; cam = d.real(.02, y, 1.17)
    d.shape('box', cam, (.068, .026, .044), black, 'spine_02', bevel=.008); d.shape('box', cam + Vector((0, 0, .05)) * d.k, (.026, .022, .012), black, 'spine_02', bevel=.004)
    d.shape('tube', cam + Vector((0, -.055, -.004)) * d.k, (.034, .034, .036), black, 'spine_02', (math.pi / 2, 0, 0), vertices=18); d.shape('tube', cam + Vector((0, -.088, -.004)) * d.k, (.029, .029, .006), glass, 'spine_02', (math.pi / 2, 0, 0), vertices=18)
    strap = d.cell(1, 1, (.45, .07, .05), .8)
    for m in (-1, 1): d.band([d.real(m * .065, y + .02, 1.21), d.real(m * .10, d.front(m * .1, 1.32) - .01, 1.33), d.real(m * .085, d.front(m * .08, 1.44) - .01, 1.45), d.real(m * .07, .03, 1.53)], .024, .004, strap, up=(0, -1, 0))
    pouch = d.cell(3, 2, look.get('pouch', (.10, .22, .45)), .8); py = d.front(0, .98, 'wear1') - .035
    d.shape('ball', d.real(0, py, .98), (.125, .055, .058), pouch, 'pelvis', segments=20, ring_count=12)
    d.dome(tan, .012, .125, brim=lambda a_: (.055, .022), lean=.07)
    return d.out


def visitor(look, *a):
    d = Dresser(look, *a)
    d.dyed('wear0', look['shirt'], more=both(*(printed(w, z, s, h, c) for w, z, s, h, c in look['words']))); d.dyed('wear1', look['legs'])
    visor = d.cell(2, 2, look['cap'], .6)
    d.dome(visor, .010, .115, brim=lambda a_: (.075 * max(0, math.cos(a_)) ** 1.5 if math.cos(a_) > 0 else 0, .010 * max(0, math.cos(a_))), lean=-.05)
    if look.get('sack'):
        bag = d.cell(4, 4, look['sack'], .85); by = d.front(0, 1.25, back=True)
        d.shape('box', d.real(0, by + .075, 1.22), (.145, .085, .20), bag, ('wear0',), bevel=.05); d.shape('box', d.real(0, by + .165, 1.13), (.10, .025, .09), bag, ('wear0',), bevel=.02)
        for m in (-1, 1): d.band([d.real(m * .09, .10, 1.42), d.real(m * .10, .0, 1.50), d.real(m * .105, -.10, 1.40), d.real(m * .12, -.12, 1.25), d.real(m * .16, -.02, 1.08)], .04, .006, bag)
    return d.out


def badge(d, x=.0):
    cord = d.cell(1, 1, (.10, .30, .55), .8)
    card = d.cell(3, 4, (.75, .74, .70), .3, lambda p, u, v: np.where((v < .22)[..., None], V(.10, .30, .55), np.where((np.hypot((u - .5) * .75, v - .48) < .13)[..., None], V(.30, .22, .17), np.where(((np.abs(v - .78) < .03) | (np.abs(v - .88) < .02))[..., None] & (np.abs(u - .5) < .3)[..., None], V(.2, .2, .2), p))))
    y = d.front(x, 1.12) - .012
    for m in (-1, 1): d.band([d.real(x + m * .008, y, 1.17), d.real(m * .07, d.front(m * .07, 1.34) - .01, 1.35), d.real(m * .075, d.front(m * .07, 1.46) - .008, 1.47)], .012, .003, cord, up=(0, -1, 0))
    d.shape('box', d.real(x, y - .006, 1.12), (.032, .002, .046), card, 'spine_02', (.1, .06, 0))


def office(look, *a):
    """Sent home too late. Only the badge is still straight."""
    d = Dresser(look, *a); more = None
    if look.get('tie'):
        def more(q, lum, c, r):
            _, _, arm = d.arm(q); z, x = q[:, 2], q[:, 0] + .012 * np.sin(q[:, 2] * 9); shirt = ~arm & (z > .98) | arm
            c = np.where(shirt[:, None], V(.60, .62, .66) * lum[:, None], V(.09, .095, .12) * lum[:, None])
            w = (step(.004, 0, np.abs(x) - (.016 + .030 * step(1.45, 1.02, z))) * (q[:, 1] < -.03) * (z > .99) * (z < 1.47))[:, None]; bar = step(.3, .5, np.abs(np.modf((z + x) * 16)[0] - .5))[:, None]
            c = c * (1 - w) + V(*look['tie']) * lum[:, None] * (1 - .45 * bar) * w
            belt = (step(.022, .018, np.abs(z - .985)) * ~arm)[:, None]
            return c * (1 - belt) + V(.05, .03, .02) * belt, r
        d.dyed('wear0', (.6, .62, .66), more=more)
    elif look.get('suit'): 
        base = V(*look['suit'])
        d.paint('wear0', lambda q, lum, c, r: (np.where((c.mean(1) < .33)[:, None], base * lum[:, None], c * .8), r))
    if look.get('card', True): badge(d)
    return d.out


def number(d, n, z=1.17, slot='wear0'):
    pic = letters(n, 128, 64, .04); top = letters('CITY RUN', 128, 24, .06)
    def draw(p, u, v):
        w = np.zeros(u.shape, np.float32); a = (v > .30) & (v < .93); w[a] = pic[np.clip(((v[a] - .30) / .63 * 64).astype(int), 0, 63), np.clip((u[a] * 128).astype(int), 0, 127)]
        b = v < .24; p = np.where(b[..., None], V(.75, .10, .06), p); t = np.zeros(u.shape, np.float32); t[b] = top[np.clip((v[b] / .24 * 24).astype(int), 0, 23), np.clip((u[b] * 128).astype(int), 0, 127)]
        return p * (1 - w[..., None]) * (1 - t[..., None]) + V(.02, .02, .02) * w[..., None] + V(.8, .78, .74) * t[..., None]
    d.patch(0, z, .235, .185, d.cell(6, 5, (.78, .76, .72), .6, draw, .3), slot=slot)


def jogger(look, *a):
    """Ran in a race that nobody finished."""
    d = Dresser(look, *a); shirt = stripes(d, look['trim'], False, (1.30,)) if look.get('hoop') else None
    if 'wear1' in d.by: d.dyed('wear0', look['shirt'], .6, shirt, .25); d.dyed('wear1', look['legs'], .55, stripes(d, look['trim']), .25)
    else:  # top and tights in one piece
        d.dyed('wear0', look['shirt'], .55, both(lambda q, lum, c, r: (np.where((q[:, 2] < 1.02)[:, None], V(*look['legs']) * lum[:, None], c), r), stripes(d, look['trim'])), .25)
    d.paint('shoes', lambda q, lum, c, r: (V(*look['trim']) * lum[:, None] * .9, r))
    number(d, look['number'], look.get('at', 1.17))
    sweat = d.cell(2, 1, look['trim'], .9)
    top = d.mid + Vector((0, 0, .012)) * d.k
    d.shape('ring', top, (d.rx / .1 * .93, d.ry / .1 * .99, d.k * 1.9), sweat, 'head', (-.10, 0, 0), major_radius=.1, minor_radius=.0085, major_segments=28, minor_segments=8)
    # A phone on one arm, and its wire to one ear.
    b = d.J['upperarm_l'] * .45 + d.J['lowerarm_l'] * .55; way = Vector(d.J['lowerarm_l'] - d.J['upperarm_l']).normalized(); turn = way.to_track_quat('Z', 'Y').to_euler()
    d.shape('tube', Vector(b), (.053, .053, .035), d.cell(1, 1, BLACK, .5), 'upperarm_l', turn, vertices=14); d.shape('box', Vector(b) + Vector((.045, -.030, .03)) * d.k, (.008, .030, .055), d.cell(1, 1, (.03, .04, .06), .1), 'upperarm_l', turn, bevel=.004)
    return d.out


def worker(look, *a):
    """A builder as wide as a door. Belt full of tools."""
    d = Dresser(look, *a); d.dyed('wear0', look['shirt'], more=both(lambda q, lum, c, r: (np.where((q[:, 2] < .96)[:, None] & ~d.arm(q)[2][:, None], V(*look['legs']) * lum[:, None], c), r), vest(d, look['vest'])), filth=.75)
    leather, steel, wood = d.cell(3, 2, (.26, .14, .06), .7), d.cell(1, 1, (.34, .33, .31), .3), d.cell(1, 1, (.45, .30, .14), .7)
    belt = d.fit(d.co['wear0']); ring = belt[np.abs(belt[:, 2] - .985) < .02]; ring = ring[np.abs(ring[:, 0]) < .3]; rx, ry, cy = np.ptp(ring[:, 0]) / 2, np.ptp(ring[:, 1]) / 2, (ring[:, 1].max() + ring[:, 1].min()) / 2
    d.shape('ring', d.real(0, cy, .985), (rx / .1 * d.k * 1.03, ry / .1 * d.k * 1.03, 2.6 * d.k), leather, 'pelvis', major_radius=.1, minor_radius=.0095, major_segments=32, minor_segments=8)
    for m, tools in ((-1, 1), (1, 0)):
        at = Vector((m * rx * .92, cy - .06, .90)); d.shape('box', d.real(*at), (.035, .065, .075), leather, 'pelvis', (0, 0, m * -.3), bevel=.015)
        if tools: d.shape('tube', d.real(at.x + m * .02, at.y, .93), (.014, .014, .15), wood, 'pelvis', (.1, 0, 0), vertices=10); d.shape('box', d.real(at.x + m * .02, at.y - .015, 1.07), (.017, .065, .019), steel, 'pelvis', (.1, 0, 0), bevel=.005)
        else: d.shape('ring', d.real(at.x + .03, at.y + .02, .86), (d.k, d.k * 1.0, d.k), d.cell(1, 1, (.80, .62, .05), .5), 'pelvis', (0, math.pi / 2, .3), major_radius=.055, minor_radius=.014, major_segments=18, minor_segments=8)
    # The hat of crew.py uses the place of the hair.
    lid = C.hat(look, d.co, d.k, d.sheet, d.relief, d.J)
    return d.out + lid


def riot(look, *a):
    """Plates all over, a helmet with its visor pushed half up, and the word on his back."""
    d = Dresser(look, *a); d.dyed('wear0', (.050, .055, .070), .8, filth=.6); d.dyed('shoes', (.03, .03, .03), .45)
    plate, pad = d.cell(4, 4, (.045, .048, .055), .32), d.cell(3, 3, (.030, .031, .034), .75)
    word = letters('POLICE', 160, 48, .04)
    def sign(p, u, v):
        w = word[np.clip((v * 48).astype(int), 0, 47), np.clip((u * 160).astype(int), 0, 159)][..., None]; return p * (1 - w) + V(.72, .72, .68) * w
    label = d.cell(8, 3, (.035, .037, .042), .5, sign, .25)
    y0, y1 = d.front(0, 1.28), d.front(0, 1.28, back=True); cy, ry = (y0 + y1) / 2, (y1 - y0) / 2
    curve = lambda x, y, z, r=.42: (x, y + x * x / r, z)
    d.shape('box', d.real(0, y0 - .010, 1.27), (.165, .024, .150), plate, ('wear0',), bevel=.02, edit=lambda x, y, z: (x * (1 - .25 * step(.02, .16, z)), y + x * x * 1.6, z), **{'size': 2})
    d.shape('box', d.real(0, y0 - .002, 1.06), (.145, .020, .055), pad, ('wear0',), bevel=.015, edit=lambda x, y, z: (x, y + x * x * 1.5, z))
    d.shape('box', d.real(0, y1 + .012, 1.24), (.165, .024, .20), plate, ('wear0',), bevel=.02, edit=lambda x, y, z: (x * (1 - .25 * step(.05, .2, z)), y - x * x * 1.5, z))
    d.patch(0, 1.30, .26, .085, label, back=True, lift=.045)
    d.patch(0, 1.33, .20, .060, label, lift=.044)
    for s, m in (('l', 1), ('r', -1)):
        sh, el, wr = (Vector(d.J[f'{b}_{s}']) for b in ('upperarm', 'lowerarm', 'hand')); k = d.k
        d.shape('ball', sh + Vector((m * .025, 0, .012)) * k, (.088, .088, .075), plate, f'upperarm_{s}', segments=16, ring_count=10)
        for a_, b_, r, t, bone in ((sh, el, .062, .62, f'upperarm_{s}'), (el, wr, .055, .52, f'lowerarm_{s}')):
            way = (b_ - a_).normalized(); d.shape('tube', a_.lerp(b_, t), (r, r, .085), pad, bone, way.to_track_quat('Z', 'Y').to_euler(), vertices=14, bevel=.012)
        d.shape('ball', el + Vector((m * .01, .02, 0)) * k, (.056, .056, .056), plate, f'lowerarm_{s}', segments=14, ring_count=8)
        hip, kn, an = (Vector(d.J[f'{b}_{s}']) for b in ('thigh', 'calf', 'foot'))
        d.shape('ball', kn + Vector((0, -.045, .01)) * k, (.066, .050, .085), plate, f'calf_{s}', segments=16, ring_count=10)
        d.shape('box', kn.lerp(an, .52) + Vector((0, -.058, 0)) * k, (.050, .018, .145), plate, f'calf_{s}', bevel=.015, edit=lambda x, y, z: (x * (1 - z * .8 * -1), y + x * x * 9, z))
        d.shape('box', hip.lerp(kn, .50) + Vector((m * .02, -.085, 0)) * k, (.062, .018, .12), pad, f'thigh_{s}', bevel=.015, edit=lambda x, y, z: (x, y + x * x * 7, z))
        d.shape('box', hip.lerp(kn, .25) + Vector((m * .10, .01, 0)) * k, (.026, .05, .08), pad, f'thigh_{s}', bevel=.012)
    # The helmet: a shell to the neck, open in front, and a scratched visor.
    shell = d.cell(4, 4, (.04, .045, .06), .22); d.dome(shell, .026, .150, cut=-.62, lean=.03, crown=lambda c: (.10 if c.y < -.55 and c.z < .25 else 0) * -2.6 if False else 0)
    o = d.out[-1][1]; b = bmesh.new(); b.from_mesh(o.data); gone = [v for v in b.verts if v.co.y < d.mid.y - d.ry * .55 and v.co.z < d.mid.z + .035 * d.k]
    bmesh.ops.delete(b, geom=gone, context='VERTS'); b.to_mesh(o.data); b.free()
    glass = d.cell(3, 3, (.22, .26, .28), .08, dirt=.7); verts, faces, n = [], [], 13
    for j in range(5):
        for i in range(n):
            t = (i / (n - 1) - .5) * 2.7; h = (j / 4) * .125
            verts.append(d.mid + Vector((math.sin(t) * (d.rx + .040 * d.k), -math.cos(t) * (d.ry + (.050 + h * .35) * d.k), (.030 + h) * d.k)))
    faces = [(j * n + i, j * n + i + 1, (j + 1) * n + i + 1, (j + 1) * n + i) for j in range(4) for i in range(n - 1)]
    me = bpy.data.meshes.new('visor'); me.from_pydata(verts, [], faces); o = bpy.data.objects.new('visor', me); bpy.context.collection.objects.link(o); d.only(o); o.modifiers.new('t', 'SOLIDIFY').thickness = .004; bpy.ops.object.modifier_apply(modifier='t'); d.finish(o, glass, 'head')
    # Belt with a radio, and a baton that he will not use again.
    ring = d.fit(d.co['wear0']); ring = ring[(np.abs(ring[:, 2] - .985) < .02) & (np.abs(ring[:, 0]) < .25)]; rx, r2, cy = np.ptp(ring[:, 0]) / 2, np.ptp(ring[:, 1]) / 2, (ring[:, 1].max() + ring[:, 1].min()) / 2
    d.shape('ring', d.real(0, cy, .985), (rx / .1 * d.k * 1.05, r2 / .1 * d.k * 1.05, 2.6 * d.k), pad, 'pelvis', major_radius=.1, minor_radius=.0095, major_segments=28, minor_segments=8)
    d.shape('box', d.real(rx + .015, cy + .05, 1.0), (.022, .032, .055), plate, 'pelvis', bevel=.008); d.shape('tube', d.real(-rx - .02, cy + .02, .86), (.015, .015, .20), plate, 'pelvis', (.12, .08, 0), vertices=10)
    return d.out


def courier(look, *a):
    """Bright jersey, tights, a helmet full of holes and a huge square bag on his back."""
    d = Dresser(look, *a); d.dyed('wear0', look['shirt'], .55, both(stripes(d, (.06, .07, .09), False, (1.12, 1.30)), printed('PRONTO', 1.21, .24, .05, (.95, .92, .85))), .3); d.dyed('wear1', (.045, .045, .055), .5, stripes(d, look['shirt']), .3)
    word = letters('PRONTO', 200, 60, .05); sub = letters('IN 10 MINUTES OR FREE', 200, 26, .04)
    def sign(p, u, v):
        w = np.zeros(u.shape, np.float32)
        for pic, a_, b_ in ((word, .22, .60), (sub, .68, .80)):
            on = (v > a_) & (v < b_); w[on] = pic[np.clip(((v[on] - a_) / (b_ - a_) * pic.shape[0]).astype(int), 0, pic.shape[0] - 1), np.clip((u[on] * 200).astype(int), 0, 199)]
        edge = ((np.minimum(u, 1 - u) < .04) | (np.minimum(v, 1 - v) < .04))[..., None]; p = np.where(edge, V(.75, .76, .74), p)
        return p * (1 - w[..., None]) + V(.92, .90, .84) * w[..., None]
    bag = d.cell(12, 9, look['shirt'], .5, sign, .5) if d.n >= 512 else d.cell(10, 9, look['shirt'], .5, sign, .4); by = d.front(0, 1.25, back=True); dark = d.cell(1, 1, BLACK, .7)
    d.shape('box', d.real(0, by + .195, 1.28), (.205, .175, .215), bag, 'spine_03', bevel=.018)
    for m in (-1, 1): d.band([d.real(m * .10, .10, 1.44), d.real(m * .11, .0, 1.51), d.real(m * .115, -.10, 1.40), d.real(m * .13, -.12, 1.25), d.real(m * .17, -.02, 1.08)], .045, .008, dark)
    lid, k = d.cell(3, 3, (.85, .83, .78), .3), d.k
    d.dome(lid, .022, .135, cut=.0, crown=lambda c: -.075 * (abs(math.sin(math.atan2(c.x, abs(c.y) + .4) * 7)) < .42) * (c.z < .93) * (c.z > .12), z=.012)
    for m in (-1, 1): d.band([d.mid + Vector((m * (d.rx / k + .014), -.02, .0)) * k, d.mid + Vector((m * (d.rx / k + .004), -.02, -.06)) * k, d.mid + Vector((m * .03, -.055, -.125)) * k], .014, .003, dark, 'head', 'skin', .004)
    return d.out


def vendor(look, *a):
    """Paper hat, striped apron, and everything he ever sold down the front of it."""
    d = Dresser(look, *a); d.dyed('wear0', (.62, .60, .56), filth=.6); d.dyed('wear1', (.10, .11, .14))
    pic, two = letters("FRANK'S", 150, 40, .04), letters('HOT DOGS', 150, 40, .04)
    def cloth(p, u, v):
        w = (np.modf(u * 7)[0] < .5)[..., None]; p = np.where(w, V(.70, .06, .04), V(.76, .73, .66)); box = (np.abs(v - .30) < .115)[..., None] & (np.abs(u - .5) < .40)[..., None]; p = np.where(box, V(.80, .77, .68), p)
        for t, a_, b_ in ((pic, .20, .29), (two, .31, .40)):
            on = (v > a_) & (v < b_) & (np.abs(u - .5) < .37); m = np.zeros(u.shape, np.float32); m[on] = t[np.clip(((v[on] - a_) / (b_ - a_) * 40).astype(int), 0, 39), np.clip(((u[on] - .13) / .74 * 150).astype(int), 0, 149)]; p = p * (1 - m[..., None]) + V(.62, .04, .03) * m[..., None]
        grease = cloud(np.stack([u * 5, v * 7, u * 0], -1).reshape(-1, 3), 77).reshape(u.shape); g = step(.50, .62, grease)[..., None] * .6; mustard = (step(.66, .70, cloud(np.stack([u * 9 + 5, v * 5, u * 0], -1).reshape(-1, 3), 9).reshape(u.shape)))[..., None] * .9
        return (p * (1 - g) + V(.22, .13, .06) * g) * (1 - mustard) + V(.70, .42, .03) * mustard
    apron = d.cell(9, 12, WHITE, .8, cloth, .3); n, rows = 11, 15; verts = []
    for j in range(rows):
        z = 1.42 - j / (rows - 1) * .92; wide = .105 if z > 1.27 else .225
        for i in range(n):
            u = i / (n - 1) * 2 - 1; x = u * wide; y = min(d.front(x, max(z, 1.0)), d.front(x * .6, 1.02) if z < 1.02 else 9) - .012 - .020 * step(1.05, .5, z) * (1 + .6 * math.sin(u * 8 + j * .3))
            verts.append(d.real(x, y + .03 * u * u * (z < 1.27), z))
    me = bpy.data.meshes.new('apron'); me.from_pydata(verts, [], [(j * n + i, (j + 1) * n + i, (j + 1) * n + i + 1, j * n + i + 1) for j in range(rows - 1) for i in range(n - 1)]); o = bpy.data.objects.new('apron', me); bpy.context.collection.objects.link(o)
    d.only(o); o.modifiers.new('t', 'SOLIDIFY').thickness = .004; bpy.ops.object.modifier_apply(modifier='t'); d.finish(o, apron, ('wear0', 'skin'), kind=1, axes=((1, 0, 0), (0, 0, 1)))
    lower = {f'thigh_{s}': g for s in 'lr' for g in [o.vertex_groups.get(f'thigh_{s}') or o.vertex_groups.new(name=f'thigh_{s}')]}; hips = o.vertex_groups.get('pelvis') or o.vertex_groups.new(name='pelvis')
    for v in o.data.vertices:  # below the belt it swings with both legs
        q = d.fit(np.array(v.co)); 
        if q[2] < .98:
            for g in o.vertex_groups: g.remove([v.index])
            w = float(step(.98, .75, q[2])) * .8; left = float(step(-.12, .12, q[0])); lower['thigh_l'].add([v.index], w * left, 'REPLACE'); lower['thigh_r'].add([v.index], w * (1 - left), 'REPLACE'); hips.add([v.index], 1 - w, 'REPLACE')
    paper = d.cell(3, 2, (.80, .78, .72), .7, lambda p, u, v: np.where((np.abs(v - .55) < .10)[..., None], V(.70, .06, .04), p)); k = d.k
    d.shape('box', d.mid + Vector((.01, 0, .070)) * k, (.078, d.ry / k + .012, .042), paper, 'head', (-.08, .16, 0), bevel=.006, edit=lambda x, y, z: (x * (1 - .45 * (z > 0)), y * (1 + .06 * (z > 0)), z))
    # A walrus moustache.
    hair = d.cell(1, 1, (.16, .10, .06), .8); skin = d.fit(d.co['skin']); f = skin[(np.abs(skin[:, 0]) < .02) & (skin[:, 2] > 1.60) & (skin[:, 2] < 1.66)]; y = float(f[:, 1].min()) if len(f) else -.12
    for m in (-1, 1): d.shape('ball', d.real(m * .024, y + .012, 1.622), (.032, .014, .013), hair, 'head', (0, m * .45, m * -.3), segments=12, ring_count=8)
    return d.out


# ---------------------------------------------------------------- the mascot
FUR, CREAM = (.74, .33, .075), (.80, .64, .42)


def mascot(look, *a):
    """CHIPPY, the squirrel of a burger chain that never was. The suit is stitched shut, and somebody dead still looks out of its mouth."""
    d = Dresser(look, *a); k = d.k; body = d.by['skin']; q = d.fit(d.co['skin']); arm_a, arm_b, arm = d.arm(q)
    # Fur over everything: the skin itself, pushed out into a fat soft suit. Fingers go into mitts.
    nor = np.array([body.matrix_world.to_3x3() @ v.normal for v in body.data.vertices], np.float32); inv = body.matrix_world.inverted()
    face = step(1.56, 1.60, q[:, 2]); mid = V(0, .0, 1.12); belly = np.exp(-(((q - mid) / V(.26, .30, .26)) ** 2).sum(1))
    push = .038 + .075 * belly * step(.10, -.05, q[:, 1]) + .018 * step(.75, .2, q[:, 2]); push = push * (1 - face)
    new = d.co['skin'] + nor * (push * k)[:, None]
    m3 = np.stack([np.abs(q[:, 0]), q[:, 1], q[:, 2]], 1); grip = d.fit(d.J['middle_01_l']) + d.fore / np.linalg.norm(d.fore) * .025; hand = arm & (arm_a > .97); way = m3[hand] - grip
    ball = grip + way / np.maximum(1e-4, np.linalg.norm(way, axis=1, keepdims=True)) * .092; ball[:, 0] *= np.sign(q[hand, 0]); w = step(.97, 1.08, arm_a[hand])[:, None]
    new[hand] = new[hand] * (1 - w) + (ball * k + V(0, 0, d.low)) * w
    foot = q[:, 2] < .10; new[foot] += (np.stack([np.sign(q[foot, 0]) * .035, -.05 - .05 * step(.0, -.12, q[foot, 1]), np.zeros(foot.sum())], 1) * k).astype(np.float32); new[:, 2] = np.maximum(new[:, 2], d.low - .012 * k)
    for v, c in zip(body.data.vertices, new): v.co = inv @ Vector(c.tolist())
    kind = body.data.color_attributes['Kind'].data
    for i in np.nonzero(face < .5)[0]: kind[int(i)].color = (.25, 0, 0, 1)
    def fur(q, lum, c, r):
        a_, _, on = d.arm(q); coat = step(1.60, 1.56, q[:, 2])[:, None]; tuft = noise(q * V(150, 150, 34), 5) * .6 + noise(q * V(320, 320, 90), 8) * .4; mat = cloud(q * 7, 20)
        tummy = (step(1, .9, np.hypot(q[:, 0] / .15, (q[:, 2] - 1.13) / .27)) * (q[:, 1] < 0))[:, None]; mitt = ((a_ > .93) & on)[:, None] | (q[:, 2] < .09)[:, None]
        f = (V(*FUR) * (1 - tummy) + V(*CREAM) * tummy) * (.35 + 1.1 * tuft)[:, None]; f = np.where(mitt, V(.16, .085, .04) * (.5 + tuft)[:, None], f)
        dirt = (step(.50, .70, mat) * .5 + step(.45, .1, q[:, 2]) * .35)[:, None]; f = f * (1 - dirt) + V(.07, .055, .035) * (.4 + tuft)[:, None] * dirt
        seam = (step(.010, .004, np.abs(q[:, 0] + .006 * np.sin(q[:, 2] * 60))) * (q[:, 1] < 0) * (q[:, 2] > .85) * (q[:, 2] < 1.5))[:, None]; f = f * (1 - .85 * seam) + V(.05, .012, .01) * seam
        blood = (step(.52, .62, cloud(q * V(9, 9, 5), 61) + .16 * step(1.0, 1.45, q[:, 2]) * step(.05, -.1, q[:, 1]) - .07))[:, None]; f = f * (1 - blood * .85) + V(.15, .02, .014) * (.4 + tuft)[:, None] * blood * .85
        return c * (1 - coat) + f * coat, r * (1 - coat[:, 0]) + .93 * coat[:, 0]
    d.paint('skin', fur)
    coat = lambda p, u, v: p * (.35 + 1.2 * noise(np.stack([u * 110, v * 26, u * 0], -1).reshape(-1, 3), 3).reshape(u.shape))[..., None]
    furry, cream, dark = d.cell(5, 5, FUR, .93, coat), d.cell(3, 3, CREAM, .93, coat), d.cell(1, 1, (.03, .012, .010), .8, dirt=0)
    white, black, tooth, pink = d.cell(2, 2, (.86, .84, .76), .15, dirt=.35), d.cell(1, 1, (.01, .01, .012), .06, dirt=0), d.cell(1, 1, (.80, .74, .52), .4), d.cell(1, 1, (.60, .25, .22), .8)
    # The head: twice too big. Lumps melted into one, with a hole for the mouth.
    M = d.mid + Vector((0, 0, .02)) * k; parts = []
    def lump(x, y, z, a_, b_, c_, r=(0, 0, 0)):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=20); o = bpy.context.active_object; o.scale = (a_ * k, b_ * k, c_ * k); o.rotation_euler = r; o.location = M + Vector((x, y, z)) * k; bpy.ops.object.transform_apply(location=True, rotation=True, scale=True); parts.append(o)
    lump(0, .02, .07, .235, .215, .225); lump(0, -.12, -.03, .15, .14, .115); 
    for m in (-1, 1): lump(m * .105, -.10, -.05, .115, .115, .105); lump(m * .15, .05, .30, .050, .034, .105, (0, m * .32, 0))
    lump(0, .03, .27, .05, .10, .06, (-.5, 0, 0))
    d.only(parts[0]); [p.select_set(True) for p in parts]; bpy.ops.object.join(); o = bpy.context.active_object
    r = o.modifiers.new('r', 'REMESH'); r.mode = 'VOXEL'; r.voxel_size = .012 * k; s = o.modifiers.new('s', 'SMOOTH'); s.factor = .6; s.iterations = 8
    for x in ('r', 's'): bpy.ops.object.modifier_apply(modifier=x)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=12); hole = bpy.context.active_object; hole.scale = (.125 * k, .20 * k, .062 * k); hole.location = M + Vector((0, -.24, -.085)) * k; bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    b = bmesh.new(); b.from_mesh(o.data); at = M + Vector((0, -.24, -.085)) * k
    bmesh.ops.delete(b, geom=[v for v in b.verts if ((v.co.x - at.x) / (.125 * k)) ** 2 + ((v.co.z - at.z - abs(v.co.x - at.x) ** 2 * 1.6 / k) / (.058 * k)) ** 2 < 1 and v.co.y < M.y - .10 * k or v.co.z < M.z - .175 * k], context='VERTS'); b.to_mesh(o.data); b.free(); bpy.data.objects.remove(hole)
    d.only(o); dec = o.modifiers.new('d', 'DECIMATE'); dec.ratio = min(1, 2600 / P.tris(o)); sol = o.modifiers.new('t', 'SOLIDIFY'); sol.thickness = .014 * k
    for x in ('d', 't'): bpy.ops.object.modifier_apply(modifier=x)
    for v in o.data.vertices: v.co += Vector([math.sin(v.co[(i + 1) % 3] * 47 / k + i * 2) * .0035 * k for i in range(3)])
    d.finish(o, furry, 'head', kind=1)
    # One eye stares, the other hangs out on its thread.
    for m, x, z, y in ((1, .092, .125, -.175), (-1, -.098, .035, -.265)):
        c = M + Vector((x, y, z)) * k; d.shape('ball', c, (.062, .038, .070), white, 'head', segments=18, ring_count=12); d.shape('ball', c + Vector((.008 * m, -.030, -.012)) * k, (.026, .014, .030), black, 'head', segments=12, ring_count=8)
    d.shape('tube', M + Vector((-.096, -.195, .085)) * k, (.0045, .0045, .055), pink, 'head', (.95, 0, 0), vertices=6)
    for m in (-1, 1):
        d.shape('box', M + Vector((m * .026, -.262, -.075)) * k, (.024, .009, .040), tooth, 'head', (.12, 0, m * .06), bevel=.006)
        d.shape('ball', M + Vector((m * .15, .02, .31)) * k, (.028, .014, .070), pink, 'head', (0, m * .32, 0), segments=12, ring_count=8)
    d.shape('ball', M + Vector((0, -.268, .015)) * k, (.030, .022, .022), black, 'head', segments=12, ring_count=8)
    # What is left of a cap from the restaurant, and its name on his chest.
    pic = letters('CHIPPY', 128, 40, .05)
    def tag(p, u, v): w = pic[np.clip((v * 40).astype(int), 0, 39), np.clip((u * 128).astype(int), 0, 127)][..., None]; return p * (1 - w) + V(.90, .80, .20) * w
    # The tail: a plume up his back and over at the top.
    path = [(0, .15, .90, .07), (0, .30, .84, .11), (0, .43, .98, .15), (0, .46, 1.20, .17), (0, .44, 1.42, .16), (0, .52, 1.60, .13), (0, .66, 1.62, .08), (0, .74, 1.54, .03)]; bpy.ops.object.select_all(action='DESELECT'); verts, faces, n = [], [], 14
    for i, (x, y, z, r_) in enumerate(path):
        a0, b0 = np.array(path[max(0, i - 1)][:3]), np.array(path[min(len(path) - 1, i + 1)][:3]); t = Vector((b0 - a0).tolist()).normalized(); side = Vector((1, 0, 0)); up = t.cross(side)
        for j in range(n): w = j / n * 2 * math.pi; rough = 1 + .13 * math.sin(j * 5 + i * 2.1); verts.append(d.real(x, y, z) + (side * math.cos(w) * .8 + up * math.sin(w)) * r_ * rough * k)
    faces = [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j) for i in range(len(path) - 1) for j in range(n)]; me = bpy.data.meshes.new('tail'); me.from_pydata(verts, [], faces); o = bpy.data.objects.new('tail', me); bpy.context.collection.objects.link(o); d.finish(o, furry, 'pelvis', kind=1)
    d.patch(0, 1.31, .20, .068, d.cell(6, 2, (.62, .05, .04), .6, tag), slot='skin', lift=.012)
    return d.out


BOOTS, FLATS = 'toigo_ankle_boots_male', 'toigo_flats'
P.LOOKS.clear()
P.LOOKS.update({
    'ciwalker1': who(1, .68, .78, .4, 1.77, 'caucasian', 'old_caucasian_male', ['namuhekam_male_polo_shirt', 'cortu_cargo_pants', 'shoes05'], dress=tourist, seed=1, shirt=(.70, .10, .07), petals=((.88, .80, .62), (.85, .50, .08))),
    'ciwalker2': who(0, .55, .62, .4, 1.66, 'caucasian', 'middleage_caucasian_female', ['joepal_crude_t-shirt_female', 'cortu_jeans_shorts', 'shoes06', 'long01'], dress=visitor, seed=2, shirt=(.78, .76, .72), legs=(.16, .24, .40), cap=(.85, .25, .38), words=[('I LOVE', 1.30, .15, .05, (.05, .05, .05)), ('THIS CITY', 1.22, .20, .065, (.70, .05, .04))]),
    'ciwalker3': who(0, .52, .35, .4, 1.70, 'african', 'middleage_african_female', ['toigo_female_suit_2', 'toigo_stiletto_booties', 'bob01'], dress=lambda *a: [], seed=3),
    'ciwalker4': who(1, .60, .55, .45, 1.80, 'caucasian', 'middleage_caucasian_male', ['toigo_male_suit_tie_and_jacket', 'shoes03', 'short02'], dress=office, seed=4, suit=(.17, .18, .22)),
    'ciwalker5': who(1, .62, .66, .4, 1.76, 'asian', 'middleage_asian_male', ['male_casualsuit03', 'shoes03', 'short04'], dress=office, seed=5, tie=(.60, .08, .06)),
    'ciwalker6': who(0, .58, .5, .4, 1.67, 'caucasian', 'middleage_caucasian_female', ['toigo_female_suit', FLATS, 'rehmanpolanski_hair_bun_brown'], dress=office, seed=6),
    'ciwalker7': who(1, .5, .45, .45, 1.73, 'asian', 'young_asian_male', ['elvs_crude_t-shirt_male', 'toigo_wool_pants', 'shoes06', 'short03'], dress=visitor, seed=7, shirt=(.12, .42, .52), legs=(.40, .36, .28), cap=(.86, .83, .74), sack=(.85, .42, .05), words=[('CITY', 1.27, .20, .075, (.92, .88, .76))]),
    'cirunner1': who(0, .47, .3, .58, 1.70, 'caucasian', 'young_caucasian_female', ['female_sportsuit01', 'shoes05', 'ponytail01'], dress=jogger, seed=8, shirt=(.95, .20, .45), legs=(.06, .06, .08), trim=NEON, number='1147', at=1.10),
    'cirunner2': who(1, .47, .28, .58, 1.80, 'african', 'young_african_male', ['elvs_crude_t-shirt_male', 'toigo_wool_pants', 'shoes05', 'short04'], dress=jogger, seed=9, shirt=(.70, .90, .10), legs=(.05, .055, .07), trim=(.95, .35, .05), number='0308'),
    'cirunner3': who(1, .62, .4, .55, 1.76, 'caucasian', 'middleage_caucasian_male', ['elvs_crude_t-shirt_male', 'toigo_wool_pants', 'shoes06', 'short01'], dress=jogger, seed=10, shirt=(.10, .45, .75), legs=(.20, .20, .22), trim=(.88, .86, .80), number='2590', hoop=True),
    'cibrute1': who(1, .6, .85, .98, 2.05, 'caucasian', 'middleage_caucasian_male', ['male_casualsuit01', BOOTS], 11000, dress=worker, seed=11, shirt=(.42, .16, .08), legs=(.20, .22, .27), vest=HIVIS, hat=(.88, .66, .05), lean=.09),
    'cibrute2': who(1, .55, .92, .92, 2.05, 'african', 'middleage_african_male', ['male_casualsuit06', BOOTS], 11000, dress=worker, seed=12, shirt=(.50, .49, .46), legs=(.13, .15, .20), vest=ORANGE, hat=(.80, .78, .72), lean=-.07),
    'ciriot1': who(1, .52, .55, .75, 1.88, 'caucasian', 'middleage_caucasian_male', ['male_casualsuit01', BOOTS], 11000, dress=riot, seed=13),
    'cicourier1': who(1, .48, .28, .6, 1.78, 'caucasian', 'young_caucasian_male', ['elvs_crude_t-shirt_male', 'toigo_wool_pants', 'shoes06'], dress=courier, seed=14, shirt=(.98, .38, .04)),
    'civendor1': who(1, .66, .95, .5, 1.78, 'caucasian', 'middleage_caucasian_male', ['elvs_crude_t-shirt_male', 'cortu_cargo_pants', 'shoes04'], 11000, dress=vendor, seed=15),
    'cimascot1': who(1, .55, .75, .5, 1.92, 'caucasian', 'middleage_caucasian_male', [], 14000, dress=mascot, seed=16),
})

if __name__ == '__main__':
    P.main('citizens')
