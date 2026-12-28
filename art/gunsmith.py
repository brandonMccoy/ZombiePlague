"""What the scripts that model the guns share: shapes measured in millimetres on a drawing, baking, painting, exporting and photographing.

Shapes point along +z with +x to the gun's left and +y up. Each gun gives its LOOKS and S(x, y), which turns a point of its drawing into
(forward, up) in millimetres. art/guns.py uses all of it.
"""
import math, os, sys, time
import bpy, bmesh
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
LOOKS = []
BEGAN = time.time()
_s = [lambda x, y: (x, y)]


def setup(looks, s):
    LOOKS[:] = looks
    _s[0] = s


def S(x, y): return _s[0](x, y)
def Z(x): return S(x, 0)[0]
def Y(y): return S(0, y)[1]
def told(*what): print(f'{time.time() - BEGAN:5.1f} s ', *what, flush=True)
def both(make): return [make(1), make(-1)]
def tiles(look, name): return look == LOOKS.index(name)


def outline(points, steps=6):
    """Points of the drawing. Those marked 's' are passed in a smooth curve, the others are corners."""
    p = [Vector(S(q[0], q[1])) for q in points]
    soft, n, out = [len(q) > 2 for q in points], len(points), []
    for i in range(n):
        j = (i + 1) % n
        out.append(p[i])
        if not soft[i] and not soft[j]:
            continue
        a = (p[j] - p[i - 1]) / 2 if soft[i] else p[j] - p[i]
        b = (p[(j + 1) % n] - p[i]) / 2 if soft[j] else p[j] - p[i]
        d = (p[j] - p[i]).length
        a, b = a * min(1, d / max(a.length, 1e-6)), b * min(1, d / max(b.length, 1e-6))
        for k in range(1, steps):
            t = k / steps
            out.append(p[i] * (2 * t ** 3 - 3 * t * t + 1) + a * (t ** 3 - 2 * t * t + t) + p[j] * (3 * t * t - 2 * t ** 3) + b * (t ** 3 - t * t))
    return out


def thing(bm, look):
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    me = bpy.data.meshes.new(look)
    bm.to_mesh(me); bm.free()
    for l in LOOKS:
        me.materials.append(bpy.data.materials.get(l) or bpy.data.materials.new(l))
    for f in me.polygons:
        f.material_index = LOOKS.index(look)
    o = bpy.data.objects.new(look, me)
    bpy.context.scene.collection.objects.link(o)
    return o


def side(points, x0, x1, look, bevel=0, segs=3, only=None, raw=False):
    """A side view pushed out from x0 to x1. `only` rounds just the rim at that x."""
    pts, bm = points if raw else outline(points), bmesh.new()
    rims = []
    for x in (x0, x1):
        vs = [bm.verts.new((x, p[1], p[0])) for p in pts]
        rims.append(bm.faces.new(vs))
    a, b = list(rims[0].verts), list(rims[1].verts)
    for i in range(len(a)):
        j = (i + 1) % len(a)
        bm.faces.new((a[i], a[j], b[j], b[i]))
    if bevel:
        edges = [e for x, f in zip((x0, x1), rims) if only is None or x == only for e in f.edges]
        bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=segs, affect='EDGES', profile=.5, clamp_overlap=True)
        bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=1e-4)
    return thing(bm, look)


def disc(x, y, r, x0, x1, look, bevel=0, n=28, only=None, segs=2):
    c = S(x, y)
    return side([(c[0] + math.cos(math.tau * i / n) * r, c[1] + math.sin(math.tau * i / n) * r) for i in range(n)], x0, x1, look, bevel, segs, only, raw=True)


def front(points, z0, z1, look):
    """A front view of (x, up), pushed out along the barrel."""
    bm = bmesh.new()
    a, b = ([bm.verts.new((x, y, z)) for x, y in points] for z in (z0, z1))
    bm.faces.new(a); bm.faces.new(b)
    for i in range(len(a)):
        j = (i + 1) % len(a)
        bm.faces.new((a[i], a[j], b[j], b[i]))
    return thing(bm, look)


def lathe(rows, y, look, n=40):
    """Rows of (forward, radius) turned about a line along the barrel. Closed by itself."""
    bm, rings = bmesh.new(), []
    for z, r in rows:
        rings.append([bm.verts.new((math.cos(math.tau * i / n) * r, y + math.sin(math.tau * i / n) * r, z)) for i in range(n)])
    for lo, hi in zip(rings, rings[1:]):
        for i in range(n):
            bm.faces.new((lo[i], lo[(i + 1) % n], hi[(i + 1) % n], hi[i]))
    bm.faces.new(rings[0]); bm.faces.new(rings[-1])
    return thing(bm, look)


def box(x0, x1, y0, y1, z0, z1, look='frame'):
    return front([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], z0, z1, look)


def join(objects):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    if len(objects) > 1:
        bpy.ops.object.join()
    return objects[0]


def carve(o, others, how='DIFFERENCE'):
    for c in others:
        m = o.modifiers.new('cut', 'BOOLEAN')
        m.object, m.operation, m.solver = c, how, 'EXACT'
        done = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        o.modifiers.clear()
        if len(done.polygons) < 4:
            raise RuntimeError(f'Nothing left of {o.name}')
        o.data = done
        bpy.data.objects.remove(c)
    return o


def moved(o, matrix):
    o.data.transform(matrix)
    if matrix.determinant() < 0: o.data.flip_normals()
    return o


def mirrored(o):
    """The same on the other side."""
    q = o.copy(); q.data = o.data.copy()
    bpy.context.scene.collection.objects.link(q)
    return moved(q, Matrix.Scale(-1, 4, (1, 0, 0)))


def turned(rows, at, to, look, n=32):
    """Rows of (along, radius) turned about the line from `at` toward `to`, both (x, up, forward)."""
    o = lathe(rows, 0, look, n)
    way = (Vector(to) - Vector(at)).normalized()
    return moved(o, Matrix.Translation(Vector(at)) @ way.to_track_quat('Z', 'Y').to_matrix().to_4x4())


def pin(x, y, r, x1, look, x0=None, dome=.4, n=24):
    """The head of a pin or a screw on one flank, at a point of the drawing. x1 says how far out, and on which side."""
    m = 1 if x1 > 0 else -1
    return disc(x, y, r, x1 - m * 3 if x0 is None else x0, x1, look, dome, n, only=x1)


def socket(x, y, r, x1, look='screw', hole='bore'):
    """A screw with a six sided socket."""
    m, c = 1 if x1 > 0 else -1, S(x, y)
    head = disc(x, y, r, x1 - m * 3, x1, look, .4, 28, only=x1)
    six = [(c[0] + math.cos(math.tau * i / 6) * r * .5, c[1] + math.sin(math.tau * i / 6) * r * .5) for i in range(6)]
    return carve(head, [side(six, x1 - m * r * .5, x1 + m * 2, hole, raw=True)])


def loft(rows, look, n=40, drawn=True):
    """Rounded sections strung along the gun: (x, top, bottom, half the width, squareness[, lean]). `lean` moves the top of a section forward, in millimetres."""
    bm, rings = bmesh.new(), []
    for row in rows:
        x, top, bottom, wide, e = row[:5]
        lean = row[5] if len(row) > 5 else 0
        (z, hi), (_, lo) = (S(x, top), S(x, bottom)) if drawn else ((x, top), (x, bottom))
        ring = []
        for i in range(n):
            a = math.tau * i / n
            c, s = math.cos(a), math.sin(a)
            px, py = math.copysign(abs(c) ** (2 / e), c) * wide, math.copysign(abs(s) ** (2 / e), s)
            ring.append(bm.verts.new((px, (hi + lo) / 2 + py * (hi - lo) / 2, z + (py + 1) / 2 * lean)))
        rings.append(ring)
    for lo, hi in zip(rings, rings[1:]):
        for i in range(n):
            bm.faces.new((lo[i], lo[(i + 1) % n], hi[(i + 1) % n], hi[i]))
    bm.faces.new(rings[0]); bm.faces.new(rings[-1])
    return thing(bm, look)


def handle(rows, look, n=36):
    """A grip strung down its own line: (back x, back y, front x, front y, half the width, squareness), all points of the drawing."""
    bm, rings = bmesh.new(), []
    for x0, y0, x1, y1, wide, e in rows:
        a, b = Vector(S(x0, y0)), Vector(S(x1, y1))
        mid, half, ring = (a + b) / 2, (b - a) / 2, []
        for i in range(n):
            t = math.tau * i / n
            c, s = math.cos(t), math.sin(t)
            p = mid + half * math.copysign(abs(c) ** (2 / e), c)
            ring.append(bm.verts.new((math.copysign(abs(s) ** (2 / e), s) * wide, p.y, p.x)))
        rings.append(ring)
    for lo, hi in zip(rings, rings[1:]):
        for i in range(n):
            bm.faces.new((lo[i], lo[(i + 1) % n], hi[(i + 1) % n], hi[i]))
    bm.faces.new(rings[0]); bm.faces.new(rings[-1])
    return thing(bm, look)


def hose(points, r, look, n=14, steps=8):
    """A round tube through points (x, up, forward), in millimetres."""
    p = [Vector(q) for q in points]
    line = []
    for i in range(len(p) - 1):
        a, b = p[max(0, i - 1)], p[min(len(p) - 1, i + 2)]
        for k in range(steps):
            t = k / steps
            line.append(.5 * ((2 * p[i]) + (p[i + 1] - a) * t + (2 * a - 5 * p[i] + 4 * p[i + 1] - b) * t * t + (3 * p[i] - a - 3 * p[i + 1] + b) * t ** 3))
    line.append(p[-1])
    bm, rings, up = bmesh.new(), [], None
    for i, c in enumerate(line):
        way = (line[min(i + 1, len(line) - 1)] - line[max(i - 1, 0)]).normalized()
        up = (way.orthogonal() if up is None else up - way * up.dot(way)).normalized()
        across = way.cross(up)
        rings.append([bm.verts.new(c + (up * math.cos(math.tau * k / n) + across * math.sin(math.tau * k / n)) * r) for k in range(n)])
    for lo, hi in zip(rings, rings[1:]):
        for i in range(n):
            bm.faces.new((lo[i], lo[(i + 1) % n], hi[(i + 1) % n], hi[i]))
    bm.faces.new(rings[0]); bm.faces.new(rings[-1])
    return thing(bm, look)


def rail(x0, x1, top, look, wide=10.6, pitch=10., slot=5.2, deep=3., base=5.5, flip=1, turn=None):
    """A rail for sights and handles from x0 to x1, millimetres forward. `top` is the height of its upper face, and flip=-1 hangs it upside down."""
    half = [(wide - 2.2, top), (wide, top - flip * 2.2), (wide - 2.6, top - flip * 5), (wide - 2.6, top - flip * base)]
    o = front(half + [(-x, y) for x, y in half[::-1]], x0, x1, look)
    n = int((x1 - x0 - 4) // pitch)
    comb = [box(-30, 30, min(top - flip * deep, top + flip * 5), max(top - flip * deep, top + flip * 5), x0 + 5 + i * pitch, x0 + 5 + i * pitch + slot, look) for i in range(n)]
    if comb: carve(o, [join(comb)])
    return o if turn is None else moved(o, turn)


def boxed(x0, x1, y0, y1, z0, z1, look, bevel=0, segs=2):
    """A block with all its edges rounded, in millimetres."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.transform(bm, matrix=Matrix.Translation(((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)) @ Matrix.Diagonal((x1 - x0, y1 - y0, z1 - z0, 1)), verts=list(bm.verts))
    if bevel: bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=segs, affect='EDGES', profile=.5, clamp_overlap=True)
    return thing(bm, look)


# ---------------------------------------------------------------- colours and relief

def nodes(m):
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    return t


def card():
    """Works on the graphics card where there is one."""
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    for kind in os.environ.get('CARD', 'CUDA OPTIX').split():
        try:
            prefs.compute_device_type = kind
            prefs.get_devices()
        except TypeError:
            continue
        if any(d.type == kind for d in prefs.devices):
            for d in prefs.devices: d.use = d.type == kind
            scene.cycles.device = 'GPU'
            return told('on', kind)


def bake(o, size, samples):
    """What each texel of the sheet lies on: where, which way it faces, what it is, and how deep or exposed it is."""
    scene = bpy.context.scene
    scene.render.bake.margin = 6
    scene.render.bake.use_clear = True
    got = {}
    for what in ('at', 'way', 'look', 'open', 'edge', 'relief'):
        img = bpy.data.images.new(what, size, size, alpha=True, float_buffer=True)
        img.colorspace_settings.name = 'Non-Color'
        for i, look in enumerate(LOOKS):
            t = nodes(bpy.data.materials[look])
            new, link = t.nodes.new, t.links.new
            out, pic = new('ShaderNodeOutputMaterial'), new('ShaderNodeTexImage')
            pic.image = img
            t.nodes.active = pic
            if what == 'relief':
                bsdf, bevel = new('ShaderNodeBsdfDiffuse'), new('ShaderNodeBevel')
                bevel.samples, bevel.inputs['Radius'].default_value = 8, .6
                link(bevel.outputs[0], bsdf.inputs['Normal']); link(bsdf.outputs[0], out.inputs[0])
                continue
            glow = new('ShaderNodeEmission')
            link(glow.outputs[0], out.inputs[0])
            if what in ('at', 'way'):
                link(new('ShaderNodeNewGeometry').outputs['Position' if what == 'at' else 'Normal'], glow.inputs[0])
            elif what == 'look':
                glow.inputs[0].default_value = (i / 32, 0, 1, 1)
            else:
                ao = new('ShaderNodeAmbientOcclusion')
                ao.samples, ao.inside = 16, what == 'edge'
                ao.inputs['Distance'].default_value = 12 if what == 'open' else 1.2
                ao.only_local = True
                link(ao.outputs['AO'], glow.inputs[0])
        scene.cycles.samples = {'at': 1, 'way': 1, 'look': 1}.get(what, samples)
        bpy.ops.object.bake(type='NORMAL' if what == 'relief' else 'EMIT')
        px = np.empty(size * size * 4, np.float32)
        img.pixels.foreach_get(px)
        got[what] = px.reshape(size, size, 4)
        told('baked', what)
    return got


def lettering(lines, dots=24):
    """Lines of (text, height in mm, x, y in mm), as a picture with `dots` texels to a millimetre. Gives the picture and its corner."""
    tris = []
    for text, tall, x, y in lines:
        c = bpy.data.curves.new('t', 'FONT')
        c.body, c.size, c.space_character = text, tall * 1.38, 1.08
        o = bpy.data.objects.new('t', c)
        bpy.context.scene.collection.objects.link(o)
        me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        me.calc_loop_triangles()
        tris += [[(me.vertices[v].co.x + x, me.vertices[v].co.y + y) for v in t.vertices] for t in me.loop_triangles]
        bpy.data.objects.remove(o)
    t = np.array(tris) * dots
    lo, hi = t.min((0, 1)) - 4, t.max((0, 1)) + 4
    w, h = np.ceil(hi - lo).astype(int)
    pic = np.zeros((h, w), np.float32)
    for a, b, c in t - lo:
        x0, y0 = np.floor(np.minimum(np.minimum(a, b), c)).astype(int)
        x1, y1 = np.ceil(np.maximum(np.maximum(a, b), c)).astype(int) + 1
        gx, gy = np.meshgrid(np.arange(x0, x1) + .5, np.arange(y0, y1) + .5)
        e = [(q[0] - p[0]) * (gy - p[1]) - (q[1] - p[1]) * (gx - p[0]) for p, q in ((a, b), (b, c), (c, a))]
        inside = ((e[0] >= 0) & (e[1] >= 0) & (e[2] >= 0)) | ((e[0] <= 0) & (e[1] <= 0) & (e[2] <= 0))
        pic[y0:y1, x0:x1][inside] = 1
    return pic, lo / dots, dots


def printed(sheet, x, y):
    pic, lo, dots = sheet
    u, v = (x - lo[0]) * dots, (y - lo[1]) * dots
    ok = (u > 1) & (v > 1) & (u < pic.shape[1] - 2) & (v < pic.shape[0] - 2)
    out = np.zeros_like(x)
    a, b = u[ok].astype(int), v[ok].astype(int)
    out[ok] = (pic[b, a] + pic[b + 1, a] + pic[b, a + 1] + pic[b - 1, a] + pic[b, a - 1]) / 5
    return out


def hashed(i, j, k):
    n = (i.astype(np.int64) * 374761393 + j.astype(np.int64) * 668265263 + k.astype(np.int64) * 2147483647) & 0xffffffff
    n = ((n ^ (n >> 13)) * 1274126177) & 0xffffffff
    return ((n ^ (n >> 16)) & 0xffff).astype(np.float32) / 65535


def lumps(p, scale):
    """Smooth noise in space, 0 to 1."""
    q = p * scale
    i = np.floor(q).astype(np.int32)
    f = q - i
    f = f * f * (3 - 2 * f)
    out = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1):
                w = (f[..., 0] if a else 1 - f[..., 0]) * (f[..., 1] if b else 1 - f[..., 1]) * (f[..., 2] if c else 1 - f[..., 2])
                out = out + w * hashed(i[..., 0] + a, i[..., 1] + b, i[..., 2] + c)
    return out


def ramp(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def save(path, px, quality):
    h, w, d = px.shape
    img = bpy.data.images.new('out', w, h, alpha=d == 4)
    img.colorspace_settings.name, img.alpha_mode = 'Non-Color', 'CHANNEL_PACKED'
    full = np.ones((h, w, 4), np.float32)
    full[..., :d] = px
    img.pixels.foreach_set(full.ravel())
    img.filepath_raw, img.file_format = path, 'WEBP'
    img.save(quality=quality)
    bpy.data.images.remove(img)
    print(os.path.basename(path), os.path.getsize(path) // 1024, 'KB')


#        height of the grain, how readily it wears, what shows where it is worn, and whether that is metal
KINDS = {'steel': (.006, 1., (.34, .33, .32), 1), 'alloy': (.03, .9, (.42, .42, .43), 1), 'paint': (.02, .8, (.30, .30, .30), 1), 'polymer': (.035, .5, None, 0), 'rubber': (.05, .4, None, 0),
         'wood': (.0, .55, None, 0), 'plain': (0, 0, None, 0)}


def paint(got, dense, gun):
    """
    Colour with half of the lack of metal in its alpha, and relief: two slopes and the roughness. `dense` is texels to a millimetre.
    Each look is (kind, colour, roughness, metal). `gun.carved(p, n, is_)` gives heights in millimetres and what they do to the colour, and
    `gun.words` holds (text, height, forward, up, side, looks, colour) with the side +1 for the left.
    """
    look = np.rint(got['look'][..., 0] * 32).astype(int)
    drawn = got['look'][..., 2] > .5
    b = got['at'][..., :3]
    p = np.stack([b[..., 0], b[..., 2], -b[..., 1]], -1)
    n = np.stack([got['way'][..., 0], got['way'][..., 2], -got['way'][..., 1]], -1)
    is_ = lambda *names: np.isin(look, [LOOKS.index(x) for x in names if x in LOOKS])
    fine, mid, big, grain = lumps(p, 2.2), lumps(p, .55), lumps(p, .09), lumps(p, 4.)
    opened, edge = got['open'][..., 0], 1 - got['edge'][..., 0]
    shape = look.shape
    c = np.zeros((*shape, 3), np.float32); r = np.ones(shape, np.float32); m = np.zeros(shape, np.float32); height = np.zeros(shape, np.float32)
    ready, metal, bare = np.zeros(shape, np.float32), np.zeros(shape, np.float32), np.zeros((*shape, 3), np.float32)
    kinds = {}
    for name, (kind, col, rough, shine) in gun.looks.items():
        at = look == LOOKS.index(name)
        kinds.setdefault(kind, []).append(name)
        rise, wear, under, is_metal = KINDS[kind]
        c[at], r[at], m[at], ready[at], metal[at] = col, rough, shine, wear, is_metal
        bare[at] = under if under else np.array(col) * 1.8 + .02
        height[at] += (grain[at] - .5) * rise
    of = lambda kind: is_(*kinds.get(kind, ['none']))
    r += (mid - .5) * .10 + (fine - .5) * .05

    # Growth rings run along the wood, with pores in them, under an oiled finish.
    wood = of('wood')
    if wood.any():
        bend = p + np.stack([lumps(p * np.array([1, 1, .2]), .03) * 26, lumps(p * np.array([1, 1, .2]) + 9, .03) * 26, p[..., 2] * 0], -1)
        ring = lumps(bend * np.array([.34, .34, .006]), 1.) * .6 + lumps(bend * np.array([1.1, 1.1, .02]), 1.) * .4
        pore = ramp(.70, .86, lumps(p * np.array([3.2, 3.2, .13]), 1.))
        tone = (.45 + 1.15 * ramp(.25, .75, ring)) * (1 - .45 * pore)
        c[wood] *= tone[wood][:, None] * np.array([1, .96, .9]) ** (1.5 - tone[wood][:, None])
        r[wood] += .16 * pore[wood]
        height[wood] -= pore[wood] * .03

    carved, shade = gun.carved(p, n, is_)
    height += carved
    c *= np.clip(shade, 0, 2)[..., None]
    r += np.clip(1 - shade, 0, 1) * .12

    for text, tall, z, y, way, names, ink in gun.words:
        at = is_(*names) & (n[..., 0] * way > .55)
        if not at.any(): continue
        mark = printed(lettering([(text, tall, -way * z, y)], 16), p[..., 2][at] * -way, p[..., 1][at])
        if ink:
            mark = mark * ramp(.30, .42, fine[at] * .4 + mid[at] * .6)
            c[at] = c[at] * (1 - mark[:, None]) + np.array(ink) * mark[:, None]; m[at] *= 1 - mark; r[at] = r[at] * (1 - mark) + .6 * mark
        else:
            height[at] -= mark * .18; c[at] = c[at] * (1 - mark[:, None] * .35) + mark[:, None] * .05; r[at] += mark * .25

    # Months of use: what lies under the finish on the edges, scratches, dust in the corners and dried blood.
    worn = ramp(.50, .82, edge * 1.05 + (mid - .5) * .6 + (fine - .5) * .3) * ready
    chip = of('paint') * ramp(.70, .73, big * .35 + mid * .4 + fine * .1 + edge * .45)
    worn = np.maximum(worn, chip)
    lines = lambda k, slant: ramp(.90, .97, lumps(np.stack([p[..., 2] * .03 + p[..., 1] * slant + k, p[..., 1] * 3.2 - p[..., 2] * slant * 4, p[..., 0] * .3], -1), 1.))
    scratch = np.maximum(lines(3., .05), lines(19., -.13)) * ramp(.42, .62, big * .6 + mid * .4) * ready
    worn = np.clip(worn + scratch * .16, 0, 1)
    k = worn[..., None] * np.where(metal > 0, 1, .7)[..., None]
    c = c * (1 - k) + bare * k
    m = np.maximum(m, worn * metal)
    r = r * (1 - worn) + np.where(metal > 0, .34 + fine * .16, r) * worn
    height -= scratch * .02
    gun.aged(c, r, m, p, n, is_, mid, big)
    dust = ramp(.75, .25, opened) * ramp(.30, .70, mid * .6 + big * .4) * ~is_('bore', 'glass', 'white')
    c = c * (1 - dust[..., None] * .5) + np.array([.055, .045, .034]) * dust[..., None] * .5
    r += dust * .22
    q = p + 9 * np.stack([lumps(p + s, .12) for s in (3., 17., 41.)], -1)
    blood = ramp(.725, .775, lumps(q, .055) * .62 + lumps(q, .15) * .26 + mid * .06 + fine * .06) * .8 * ~is_('glass')
    c = c * (1 - blood[..., None]) + np.array([.040, .0035, .0025]) * blood[..., None] * (.6 + .6 * fine[..., None])
    m *= 1 - blood
    r = r * (1 - blood) + (.38 + .3 * fine) * blood
    c *= (.35 + .65 * np.clip(opened * 1.15, 0, 1))[..., None]

    def slope(axis):
        d = (np.roll(height, -1, axis) - np.roll(height, 1, axis)) / 2 * dense
        same = drawn & np.roll(drawn, -1, axis) & np.roll(drawn, 1, axis) & (np.linalg.norm(np.roll(p, -1, axis) - np.roll(p, 1, axis), axis=-1) < 4 / dense)
        return np.where(same, d, 0)
    base = got['relief'][..., :3] * 2 - 1
    base[~drawn] = (0, 0, 1)
    z = np.maximum(base[..., 2], .2)
    nx, ny = base[..., 0] / z - slope(1), base[..., 1] / z - slope(0)
    k = 1 / np.sqrt(nx * nx + ny * ny + 1)
    srgb = lambda x: np.where(x < .0031308, x * 12.92, 1.055 * np.maximum(x, 1e-6) ** (1 / 2.4) - .055)
    skin = np.dstack([srgb(np.clip(c, 0, 1)), 1 - np.clip(m, 0, 1) / 2])  # WebP throws the colour away where alpha is 0.
    return skin, np.dstack([nx * k * .5 + .5, ny * k * .5 + .5, np.clip(r, .08, 1)])


# ---------------------------------------------------------------- pictures to judge it by

VIEWS = {'right': (-1, 0, 0), 'left': (1, 0, 0), 'threequarter': (-.62, -.62, .34), 'back': (.60, .62, .38), 'top': (-.25, 0, 1), 'under': (.55, -.35, -.6), 'close': (-.42, .16, .10), 'closeleft': (.42, .16, .12), 'nose': (-.30, -.50, .08), 'butt': (-.42, .5, .16)}


def photograph(o, folder, out, views):
    """`out` is the folder with the textures, or None for plain clay. Views named close, nose and butt look at a part of it."""
    scene = bpy.context.scene
    m = bpy.data.materials.new('worn')
    t = nodes(m)
    new, link = t.nodes.new, t.links.new
    end, bsdf = new('ShaderNodeOutputMaterial'), new('ShaderNodeBsdfPrincipled')
    link(bsdf.outputs[0], end.inputs[0])
    if out:
        skin, relief = new('ShaderNodeTexImage'), new('ShaderNodeTexImage')
        skin.image, relief.image = (bpy.data.images.load(os.path.join(out, f)) for f in ('skin.webp', 'relief.webp'))
        skin.image.alpha_mode, relief.image.colorspace_settings.name = 'CHANNEL_PACKED', 'Non-Color'
        apart, whole, bump, shine = new('ShaderNodeSeparateColor'), new('ShaderNodeCombineColor'), new('ShaderNodeNormalMap'), new('ShaderNodeMapRange')
        shine.inputs[1].default_value, shine.inputs[2].default_value = 1, .5
        link(skin.outputs['Color'], bsdf.inputs['Base Color']); link(skin.outputs['Alpha'], shine.inputs[0]); link(shine.outputs[0], bsdf.inputs['Metallic'])
        link(relief.outputs['Color'], apart.inputs[0]); link(apart.outputs[2], bsdf.inputs['Roughness'])
        link(apart.outputs[0], whole.inputs[0]); link(apart.outputs[1], whole.inputs[1]); whole.inputs[2].default_value = 1
        link(whole.outputs[0], bump.inputs['Color']); link(bump.outputs[0], bsdf.inputs['Normal'])
    else:
        bsdf.inputs['Base Color'].default_value, bsdf.inputs['Roughness'].default_value = (.3, .3, .3, 1), .45
    o.data.materials.clear(); o.data.materials.append(m)
    world = bpy.data.worlds.new('w'); scene.world = world
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = (.075, .085, .10, 1)
    v = np.array([q.co for q in o.data.vertices])
    lo, hi = v.min(0), v.max(0)
    mid, long = Vector((lo + hi) / 2), max(hi - lo)
    k = long / 217
    def lamp(at, size, power, color=(1, 1, 1)):
        l = bpy.data.lights.new('l', 'AREA')
        l.size, l.energy, l.color = size * k, power * k * k, color
        q = bpy.data.objects.new('l', l)
        q.location = mid + Vector(at) * k
        q.rotation_euler = (-Vector(at)).to_track_quat('-Z', 'Y').to_euler()
        scene.collection.objects.link(q)
    for s in (1, -1):
        lamp((s * 330, 120, 260), 200, 1.6e6, (1, .95, .88)); lamp((s * 260, -330, 90), 120, 1.1e6, (.8, .9, 1))
    lamp((0, 60, 420), 300, 1.3e6)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    scene.collection.objects.link(cam)
    scene.camera, cam.data.clip_end, cam.data.lens = cam, 20000, 85
    scene.cycles.samples, scene.cycles.use_denoising = 20, True
    scene.render.resolution_x, scene.render.resolution_y = 1500, 760
    scene.render.image_settings.file_format = 'JPEG'
    scene.view_settings.view_transform = 'AgX'
    for name in views or ['right', 'threequarter']:
        way = Vector(VIEWS[name])
        look = mid.copy()
        if name == 'nose': look.y = lo[1] + long * .18
        if name == 'butt': look.y = hi[1] - long * .2
        if name.startswith('close'): look.y = mid.y + long * .02
        at = look + way * long * 2.5
        cam.location, cam.rotation_euler = at, (look - at).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = os.path.join(folder, name + '.jpg')
        bpy.ops.render.render(write_still=True)
        told('photographed', name)


# ---------------------------------------------------------------- from a list of parts to the files the game reads

def build(gun, out, args):
    """`gun.parts()` gives lists of objects by name. The first is the gun. `barrels` turn about the line `gun.axis` millimetres up, and `action` slides back when it fires."""
    clay, views = 'clay' in args, [a for a in args if a in VIEWS]
    size = next((int(a) for a in args if a.isdigit()), 2048)
    folder = next((a for a in args if os.sep in a or '/' in a), None)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    setup(list(gun.looks), gun.S)
    wholes = []
    for i, (name, objects) in enumerate(gun.parts().items()):
        q = join(objects); q.name = q.data.name = name
        q.data.attributes.new('part', 'INT', 'FACE').data.foreach_set('value', [i] * len(q.data.polygons))
        wholes.append(name)
    o = join([bpy.data.objects[n] for n in wholes])
    told('modelled')
    o.data.transform(Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1))))
    bm = bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=.004)
    bmesh.ops.dissolve_degenerate(bm, edges=list(bm.edges), dist=.004)
    bmesh.ops.triangulate(bm, faces=list(bm.faces), ngon_method='EAR_CLIP')
    bm.to_mesh(o.data); bm.free()
    for f in o.data.polygons: f.use_smooth = True
    o.data.set_sharp_from_angle(angle=math.radians(32))
    told(len(o.data.polygons), 'triangles')
    card()
    if folder: os.makedirs(folder, exist_ok=True)
    if clay: return photograph(o, folder, None, views)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=.0015, area_weight=0, correct_aspect=True)
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(margin=.0016, rotate=True, shape_method='CONCAVE')
    bpy.ops.object.mode_set(mode='OBJECT')
    uv, flat, real = o.data.uv_layers.active.data, 0, 0
    for f in o.data.polygons:
        a, b, c = (uv[i].uv for i in f.loop_indices)
        flat += abs((b - a).cross(c - a)) / 2; real += f.area
    dense = size * math.sqrt(flat / real)
    told(round(flat * 100), '% of the sheet used,', round(dense, 1), 'texels to a millimetre')
    if 'shape' not in args:  # The same shape in another size keeps its pictures.
        # To try other colours on the same shape, KEEP=file.npz saves what was baked, and reads it the next time.
        keep = os.environ.get('KEEP')
        if keep and os.path.exists(keep):
            got = dict(np.load(keep))
        else:
            got = bake(o, size, 4)
            if keep: np.savez(keep, **{k: v.astype(np.float32) for k, v in got.items()})
        skin, relief = paint(got, dense, gun)
        told('painted')
        os.makedirs(out, exist_ok=True)
        save(os.path.join(out, 'skin.webp'), skin, 90)
        save(os.path.join(out, 'relief.webp'), relief, 92)
    z, y = S(*gun.origin)
    k = gun.size / 1000
    print('muzzle at', round((gun.muzzle[0] - z) * k, 4), 'height', round((gun.muzzle[1] - y) * k, 4), 'axis', round((gun.axis - y) * k, 4))
    if folder and 'shape' not in args: photograph(o, folder, out, views)
    # In the game: metres, the hand at the origin, and one material that the game replaces.
    o.data.materials.clear(); o.data.materials.append(bpy.data.materials.new('gun'))
    for f in o.data.polygons: f.material_index = 0
    part = np.zeros(len(o.data.polygons), int); o.data.attributes['part'].data.foreach_get('value', part)
    made = []
    for i, name in enumerate(wholes):
        q = o.copy(); q.data = o.data.copy(); q.name = q.data.name = f'{name}.out'
        bpy.context.scene.collection.objects.link(q)
        bm = bmesh.new(); bm.from_mesh(q.data); bm.faces.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[bm.faces[j] for j in np.flatnonzero(part != i)], context='FACES')
        bm.to_mesh(q.data); bm.free()
        q.data.attributes.remove(q.data.attributes['part'])
        q.data.transform(Matrix.Scale(k, 4) @ Matrix.Translation((0, z, -(gun.axis if name == 'barrels' else y))))
        made.append(q)
    bpy.ops.object.select_all(action='DESELECT')
    for q in made: q.select_set(True)
    path = os.path.join(out, 'gun.glb')
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_texcoords=True, export_normals=True,
                              export_animations=False, export_skins=False, export_morph=False, export_extras=False, export_cameras=False, export_lights=False)
    print('gun.glb', os.path.getsize(path) // 1024, 'KB')
