"""Builds the zombie crows that bring down the helicopter between level 2 and 3. See src/assets/crows.ts.

    blender --background --python art/crow.py            (about a minute)

Two birds. `crow` is the one of the close-up: about two thousand feathers, each a small curved sheet, on a body with bones for neck, head and beak,
sitting on something at z = 0 and looking to -y. Half of its face is bare skull, its eyes are milky, feathers are missing where it rots.
`flier` is one of the hundreds: wings spread, light, flapped by the game (its wings lie along x, flat). Both wear one picture, drawn here
stroke by stroke. Writes src/assets/models/crow/: crow.glb, skin.webp (colour and see-through), relief.webp (slope x, slope y, roughness).
"""
import math, os, random
import bmesh, bpy
import numpy as np
from mathutils import Matrix, Vector, noise as mnoise

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'src', 'assets', 'models', 'crow')
N = 2048
rnd = random.Random(13)
rng = np.random.default_rng(13)
BONES = ['body', 'neck', 'head', 'jaw']

# ---------------------------------------------------------------- the picture. Row 0 is its top.
color, alpha, height, rough = np.zeros((N, N, 3), np.float32), np.ones((N, N), np.float32), np.full((N, N), .5, np.float32), np.full((N, N), .5, np.float32)


def step(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def cloud(h, w, cells, seed=0, wrap=True):
    out = 0; r = np.random.default_rng(seed)
    for i in range(5):
        n = cells * 2 ** i; g = r.random((n + 1, n + 1)).astype(np.float32); g[-1], g[:, -1] = g[0], g[:, 0]
        y, x = np.linspace(0, n, h, endpoint=False), np.linspace(0, n, w, endpoint=False); yi, xi = y.astype(int), x.astype(int); fy, fx = (y - yi)[:, None], (x - xi)[None]; fy, fx = fy * fy * (3 - 2 * fy), fx * fx * (3 - 2 * fx)
        out = out + ((g[yi][:, xi] * (1 - fx) + g[yi][:, xi + 1] * fx) * (1 - fy) + (g[yi + 1][:, xi] * (1 - fx) + g[yi + 1][:, xi + 1] * fx) * fy) * .5 ** (i + 1)
    return out / (1 - .5 ** 5)


def feather(h, w, kind, seed):
    """One feather, its root at the top. Returns colour, see-through, height, roughness."""
    r = np.random.default_rng(seed); v = (np.arange(h)[:, None] + .5) / h; u = ((np.arange(w)[None] + .5) / w - .5) * 2; bend = .06 * np.sin(v * 2.2 + seed); x = u - bend
    wide = {'fluff': np.sin(np.clip(v, 0, 1) ** .7 * math.pi) ** .55 * .86, 'covert': step(0, .16, v) * np.sqrt(np.clip(1 - np.clip((v - .62) / .37, 0, 1) ** 2, 0, 1)) * .88, 'flight': step(0, .10, v) * (.62 + .26 * step(.1, .5, v)) * np.sqrt(np.clip(1 - np.clip((v - .80) / .195, 0, 1) ** 2, 0, 1))}[kind]
    lead = np.where(x < 0, .55, 1.0) if kind == 'flight' else 1.0; edge = wide * lead; along = v * (34 if kind == 'fluff' else 60) * (h / 1024) ** .3 - np.abs(x) * (8 if kind == 'fluff' else 11) + seed
    barb = .5 + .5 * np.sin(along * math.tau); strand = np.floor(along); jag = np.sin(strand * 12.9898 + (x > 0) * 4.1) * 43758.5453; jag = jag - np.floor(jag)
    # Barbs come apart in places, worst near the tip.
    split = np.zeros((h, w), np.float32)
    for _ in range({'fluff': 7, 'covert': 4, 'flight': 7}[kind]):
        at, side, size = r.random() * .85 + .12, r.choice((-1, 1)), r.random() * .018 + .006; d = np.abs(v - np.abs(x) * .16 - at); split = np.maximum(split, (d < size * np.clip((np.abs(x) / np.maximum(edge, .01) - r.random() * .5) * 2, 0, 1)) * (np.sign(x) == side))
    ragged = edge * (1 - jag * (.42 if kind == 'fluff' else .10 + .22 * step(.7, 1, v))); a = step(0, .03, ragged - np.abs(x)) * (1 - split)
    shaft = step(.045, .015, np.abs(x) * (1 + v)); a = np.maximum(a, shaft * (v < .96)); sheen = .5 + .5 * np.cos((np.abs(x) / np.maximum(edge, .01)) * 2.6)
    base = np.array((.017, .0175, .020)) * (.6 + .8 * sheen[..., None]) * (.62 + .6 * barb[..., None]); base += np.array((.006, .008, .016)) * (sheen * step(.2, .7, v))[..., None]; base = base * (1 - shaft[..., None] * .7) + np.array((.075, .062, .05)) * .7 * shaft[..., None]
    filth = step(.56, .74, cloud(h, w, 4, seed + 9))[..., None]; base = base * (1 - .7 * filth) + np.array((.060, .042, .026)) * .7 * filth
    return base, a, .35 + .22 * barb + .5 * shaft + .15 * sheen, .60 + .22 * filth[..., 0] - .12 * sheen


def put(x, y, c, a, h, r):
    s = np.s_[y:y + a.shape[0], x:x + a.shape[1]]; color[s], alpha[s], height[s], rough[s] = c, a, h, r


FEATHERS = ['fluff', 'fluff', 'fluff', 'covert', 'covert', 'flight', 'flight', 'flight']
FLESH, BEAK, BONE, LEG, EYE, MOUTH, WING, TAIL, PLUME = (0, 1024, 512, 512), (512, 1024, 256, 512), (768, 1024, 256, 512), (0, 1536, 512, 512), (512, 1536, 256, 256), (768, 1536, 256, 256), (1024, 1024, 1024, 704), (1024, 1728, 512, 320), (1536, 1728, 512, 320)


def lay(canvas, pic, root, angle, length, width):
    """Lays a feather over a canvas [colour, alpha, height, rough], as roof tiles lie."""
    c, a, h, r = canvas; H, W = a.shape; fc, fa, fh, fr = pic; n, m = fa.shape; d = np.array((math.cos(angle), math.sin(angle))); p = np.array((-d[1], d[0])); corners = [np.array(root) + d * l + p * s for l in (0, length) for s in (-width / 2, width / 2)]
    x0, y0 = np.maximum(0, np.floor(np.min(corners, 0)).astype(int)); x1, y1 = np.minimum((W, H), np.ceil(np.max(corners, 0)).astype(int) + 1)
    if x1 <= x0 or y1 <= y0: return
    X, Y = np.meshgrid(np.arange(x0, x1), np.arange(y0, y1)); v = ((X - root[0]) * d[0] + (Y - root[1]) * d[1]) / length; u = ((X - root[0]) * p[0] + (Y - root[1]) * p[1]) / width + .5; on = (v >= 0) & (v < 1) & (u >= 0) & (u < 1); i, j = np.clip((v * n).astype(int), 0, n - 1), np.clip((u * m).astype(int), 0, m - 1); w = fa[i, j] * on > .5; s = np.s_[y0:y1, x0:x1]
    shade = .75 + .25 * np.clip(u * 2, 0, 1); c[s] = np.where(w[..., None], fc[i, j] * shade[..., None], c[s] * np.where(on, .93, 1)[..., None]); a[s] = np.maximum(a[s], w); h[s] = np.where(w, fh[i, j] * .6 + u * .3, h[s]); r[s] = np.where(w, fr[i, j], r[s])


def draw():
    pics = []
    for i, kind in enumerate(FEATHERS): f = feather(1024, 256, kind, i * 7 + 3); pics.append(f); put(i * 256, 0, *f)
    n = 512; a, b, v = cloud(n, n, 5, 1), cloud(n, n, 14, 2), cloud(n, n, 7, 5); wet = step(.42, .62, a)[..., None]; vein = step(.030, .008, np.abs(v - .5))[..., None]
    c = np.array((.095, .046, .036)) * (.5 + b[..., None]) * (1 - wet) + np.array((.115, .016, .012)) * (.35 + .9 * b[..., None]) * wet; c = c * (1 - .6 * vein) + np.array((.065, .010, .022)) * .6 * vein; rot = step(.6, .72, cloud(n, n, 4, 8))[..., None]; c = c * (1 - .7 * rot) + np.array((.045, .048, .022)) * .7 * rot; put(0, 1024, c, np.ones((n, n)), .3 + .5 * b + .3 * vein[..., 0], .66 - .30 * wet[..., 0])
    g = cloud(512, 256, 6, 11); line = cloud(512, 256, 24, 12); Y = np.linspace(0, 1, 512)[:, None]; crack = step(.022, .004, np.abs(cloud(512, 256, 5, 14) - .5)); worn = step(.58, .74, g)[..., None]; c = np.array((.030, .029, .030)) * (.6 + .9 * line[..., None]); c = c * (1 - .6 * worn) + np.array((.13, .115, .095)) * .6 * worn; stain = step(.55, .7, cloud(512, 256, 3, 15))[..., None] * step(.75, .2, Y)[..., None]; c = c * (1 - .85 * stain) + np.array((.12, .010, .008)) * .85 * stain; put(512, 1024, c * (1 - .7 * crack[..., None]), np.ones((512, 256)), .5 + .15 * line - .3 * crack, .34 + .2 * worn[..., 0] - .15 * stain[..., 0])
    g = cloud(512, 256, 4, 21); f = cloud(512, 256, 20, 22); crack = step(.020, .003, np.abs(cloud(512, 256, 6, 23) - .5)); c = np.array((.52, .44, .31)) * (.55 + .7 * f[..., None]); stain = step(.44, .66, g)[..., None]; c = c * (1 - .8 * stain) + np.array((.17, .045, .025)) * (.5 + f[..., None]) * .8 * stain; put(768, 1024, c * (1 - .75 * crack[..., None]), np.ones((512, 256)), .5 + .2 * f - .4 * crack, .55 - .2 * stain[..., 0])
    y, x = np.mgrid[0:512, 0:512] / 512.; row = y * 22; q = x * 7 + (np.floor(row) % 2) * .5; cell = np.minimum(np.abs(row % 1 - .5), np.abs(q % 1 - .5)); lump = step(.5, .28, np.maximum(np.abs(row % 1 - .5), np.abs(q % 1 - .5))); g = cloud(512, 512, 8, 31); put(0, 1536, np.array((.050, .047, .045))[None, None] * (.35 + .75 * lump + .6 * g)[..., None], np.ones((512, 512)), .2 + .6 * lump, .5 + .15 * g)
    # The eye from the front: blind white, a pupil that shows through like something under ice, blood round the rim.
    y, x = np.mgrid[0:256, 0:256] / 128. - 1; d = np.hypot(x, y); t = np.arctan2(y, x); ray = .5 + .5 * np.sin(t * 34 + 5 * np.sin(t * 3)); g = cloud(256, 256, 5, 41); c = np.array((.50, .52, .50)) * (.72 + .3 * g + .10 * ray * (d > .3))[..., None]; pupil = step(.40, .26, d)[..., None]; c = c * (1 - .72 * pupil) + np.array((.055, .065, .075)) * .72 * pupil; ring = (step(.50, .56, d) * step(.68, .60, d))[..., None]; c = c * (1 - .5 * ring) + np.array((.13, .11, .07)) * .5 * ring
    vein = step(.045, .01, np.abs(cloud(256, 256, 7, 43) - .5)) * step(.35, .7, d); c = c * (1 - .8 * vein[..., None]) + np.array((.33, .02, .015)) * .8 * vein[..., None]; rim = step(.72, .92, d)[..., None]; c = c * (1 - rim) + np.array((.16, .012, .010)) * rim; put(512, 1536, c, np.ones((256, 256)), np.full((256, 256), .5), np.full((256, 256), .05))
    g = cloud(256, 256, 6, 51); put(768, 1536, np.array((.22, .022, .024))[None, None] * (.4 + g)[..., None], np.ones((256, 256)), g, .16 + .15 * g)
    # Half a pair of wings, seen from above: the shoulder on the left, the front edge at the top. Some feathers are gone.
    W, H = WING[2:]; can = [np.zeros((H, W, 3), np.float32), np.zeros((H, W), np.float32), np.full((H, W), .3, np.float32), np.full((H, W), .5, np.float32)]; lost = {5, 12, 20}
    for i in range(28):  # flight feathers, from the body out to the tip, where they spread like fingers
        t = i / 27; root = (20 + t * 690, 118 - 60 * math.sin(t * math.pi * .9)); ang = math.radians(91 - 6 * t if t < .5 else 88 - 83 * ((t - .5) / .5) ** 1.5); long_ = 370 + 60 * t if t < .5 else 400 + 215 * math.sin((t - .5) * 2 * math.pi * .62)
        if i not in lost: lay(can, pics[5 + i % 3], root, ang, min(long_, 600) * (.55 if i == 14 else 1), 104 if t < .5 else 86)
    for row, (y0, l, w, m) in enumerate(((96, 190, 62, 22), (74, 128, 50, 26), (56, 84, 42, 30), (44, 60, 38, 32))):
        for i in range(m):
            t = i / (m - 1)
            if rng.random() > .07: lay(can, pics[3 + i % 2], (6 + t * 770, y0 - 52 * math.sin(t * math.pi * .92) + rng.normal() * 3), math.radians(90 - 62 * t ** 2.4), l * (1 - .25 * t), w)
    put(WING[0], WING[1], *can)
    W, H = TAIL[2:]; can = [np.zeros((H, W, 3), np.float32), np.zeros((H, W), np.float32), np.full((H, W), .3, np.float32), np.full((H, W), .5, np.float32)]
    for i in (0, 10, 1, 9, 3, 8, 4, 6, 5): t = i / 10 - .5; lay(can, pics[5 + i % 3], (W / 2 + t * 60, 2), math.radians(90 - t * 58), 312, 92)
    put(TAIL[0], TAIL[1], *can)
    W, H = PLUME[2:]; can = [np.full((H, W, 3), .010, np.float32), np.ones((H, W), np.float32), np.full((H, W), .3, np.float32), np.full((H, W), .6, np.float32)]
    for y in range(-60, H, 17):
        for x in range(-10, W + 20, 26): lay(can, pics[rng.integers(0, 5)], (x + rng.normal() * 5 + (y // 17 % 2) * 13, y + rng.normal() * 4), math.radians(90 + rng.normal() * 9), 74, 42)
    raw = step(.60, .66, cloud(H, W, 4, 61)); can[0] = can[0] * (1 - raw[..., None]) + color[1024:1024 + H, 0:W] * raw[..., None]; put(PLUME[0], PLUME[1], *can)


def save(name, px):
    img = bpy.data.images.new(name, N, N, alpha=True); img.colorspace_settings.name = 'Non-Color'; img.alpha_mode = 'CHANNEL_PACKED'; full = np.ones((N, N, 4), np.float32); full[..., :px.shape[2]] = np.clip(px, 0, 1); img.pixels.foreach_set(full[::-1].ravel()); st = bpy.context.scene.render.image_settings; st.file_format = 'WEBP'; st.color_mode = 'RGBA' if px.shape[2] == 4 else 'RGB'; st.quality = 90; bpy.context.scene.view_settings.view_transform = 'Raw'
    path = os.path.join(OUT, name + '.webp'); img.save_render(path); print('PICTURE', name, os.path.getsize(path))


# ---------------------------------------------------------------- shapes

class Heap:
    """Gathers triangles of everything, with the place on the picture and the pull of each bone."""
    def __init__(self): self.v, self.f, self.uv, self.w = [], [], [], []
    def add(self, verts, faces, uvs, pull):
        n = len(self.v); self.v += [tuple(v) for v in verts]; self.f += [tuple(n + i for i in f) for f in faces]; self.uv += uvs; self.w += [pull(v) if callable(pull) else pull for v in verts]
    def make(self, name, flat=False):
        me = bpy.data.meshes.new(name); me.from_pydata(self.v, [], self.f); l = me.uv_layers.new(name='UVMap').data
        for p in me.polygons:
            p.use_smooth = not flat
            for i in p.loop_indices: u, v = self.uv[me.loops[i].vertex_index]; l[i].uv = (u / N, 1 - v / N)
        me.update(); o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o); return o


def spot(area, u, v): x, y, w, h = area; return (x + 3 + (w - 6) * min(1, max(0, u)), y + 3 + (h - 6) * min(1, max(0, v)))


# The body as a row of rings from the rump to the forehead: where, how wide, how high, and how much belongs to neck and head.
RINGS = [((0, .150, .118), .010, .010, 0), ((0, .125, .128), .030, .026, 0), ((0, .085, .145), .047, .043, 0), ((0, .035, .165), .058, .057, 0), ((0, -.015, .190), .060, .060, 0), ((0, -.052, .220), .050, .050, .25), ((0, -.076, .250), .038, .040, .7), ((0, -.092, .276), .031, .034, 1.2), ((0, -.108, .296), .028, .029, 1.8), ((0, -.126, .305), .0245, .0235, 2), ((0, -.142, .303), .018, .0165, 2), ((0, -.152, .300), .011, .010, 2)]


def lerp_rows(t):
    n = len(RINGS) - 1; x = min(max(t, 0), 1) * n; i = min(int(x), n - 1); f = x - i; r = [RINGS[max(0, min(n, i + d))] for d in (-1, 0, 1, 2)]
    def cr(a, b, c, d): return b + .5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)))
    p = Vector([cr(*[q[0][k] for q in r]) for k in range(3)]); return p, cr(*[q[1] for q in r]), cr(*[q[2] for q in r]), r[1][3] * (1 - f) + r[2][3] * f


def pulls(k):
    """0 is all body, 1 all neck, 2 all head."""
    return (1 - k, k, 0, 0) if k <= 1 else (0, 2 - k, min(1, k - 1), 0)


def skin_at(t, a):
    """A point of the body. `a` goes round from the top over its left side (+x)."""
    p, w, h, k = lerp_rows(t); q, *_ = lerp_rows(min(1, t + .02)); o, *_ = lerp_rows(max(0, t - .02)); fore = (q - o).normalized(); left = Vector((1, 0, 0)); up = left.cross(fore) * -1; up = up if up.z > 0 or abs(up.z) < .2 and up.y > 0 else -up
    n = (left * math.sin(a) / w + up * math.cos(a) / h).normalized(); return p + left * math.sin(a) * w + up * math.cos(a) * h, n, -fore, k


def feather_on(heap, root, way, normal, length, width, which, pull, lift=.12, curl=.25, rows=4):
    """A curved sheet from its root along `way`, bulging away from the body."""
    way = way.normalized(); side = way.cross(normal).normalized(); verts, faces, uvs = [], [], []
    for i in range(rows + 1):
        t = i / rows; mid = root + way * length * t + normal * length * (lift * t - curl * t * t * .5)
        for j, s in enumerate((-1, 0, 1)): verts.append(mid + side * width * .5 * s - normal * width * .16 * abs(s)); uvs.append((which * 256 + 3 + 250 * j / 2, 4 + 1016 * t))
    for i in range(rows): faces += [(i * 3 + j, i * 3 + j + 1, i * 3 + j + 4, i * 3 + j + 3) for j in (0, 1)]
    heap.add(verts, faces, uvs, pull)


def rod(heap, pts, radii, area, pull, sides=8, scale=1.):
    pts = [Vector(p) for p in pts]; verts, faces, uvs = [], [], []; way = None; run = 0
    for i, p in enumerate(pts):
        d = ((pts[min(i + 1, len(pts) - 1)] - p) + (p - pts[max(i - 1, 0)])).normalized(); way = (way - d * way.dot(d)).normalized() if way else d.orthogonal().normalized(); up = d.cross(way); run += (p - pts[i - 1]).length if i else 0
        for k in range(sides + 1): a = k * math.tau / sides; verts.append(p + (way * math.cos(a) + up * math.sin(a)) * radii[i]); uvs.append(spot(area, k / sides, (run * 9 * scale) % 1.0))
    n = sides + 1
    for i in range(len(pts) - 1): faces += [(i * n + k, i * n + k + 1, (i + 1) * n + k + 1, (i + 1) * n + k) for k in range(sides)]
    heap.add(verts, faces, uvs, pull)


def bare(p, t, a):
    """How much of the skin shows here, 0 to 1: the left half of its face, a hole in its breast, and patches."""
    face = (t > .775 + .035 * mnoise.noise(p * 130)) and .42 < a % math.tau < 2.75 + .5 * mnoise.noise(p * 90)
    chest = Vector((p.x - .03, p.y + .055, p.z - .175)).length < .036 + .012 * mnoise.noise(p * 90)
    return face or chest or mnoise.noise(p * 26 + Vector((4, 1, 7))) > .50


def perched():
    heap = Heap()
    # Skin under the feathers.
    m, n = 150, 96; verts, faces, uvs, w = [], [], [], []
    for i in range(m + 1):
        for j in range(n + 1):
            t, a = i / m, j * math.tau / n; p, nn, _, k = skin_at(t, a); skull = t > .775 + .03 * mnoise.noise(p * 110) and .40 < a < 2.75 + .4 * mnoise.noise(p * 80)
            chest = Vector((p.x - .03, p.y + .055, p.z - .175)).length
            if skull:  # Bone under it: sunk at the eye and temple, with an edge of torn skin.
                e = Vector((p.x - .022, p.y + .128, p.z - .306)).length; p = p - nn * (.0022 + .0065 * math.exp(-(e / .0095) ** 2))
            elif chest < .034: p = p - nn * .016 * (1 - (chest / .034) ** 2)
            else: p = p + nn * .0012 * mnoise.noise(p * 160)
            verts.append(p); w.append(pulls(k)); area = BONE if skull else FLESH; uvs.append((area, a, t))
    for i in range(m): faces += [(i * (n + 1) + j, i * (n + 1) + j + 1, (i + 1) * (n + 1) + j + 1, (i + 1) * (n + 1) + j) for j in range(n)]
    # Every face lies in one region of the picture, so they get corners of their own.
    for f in faces:
        area = max((uvs[i][0] for i in f), key=[uvs[i][0] for i in f].count); i0 = len(heap.v); heap.v += [tuple(verts[i]) for i in f]; heap.f.append((i0, i0 + 1, i0 + 2, i0 + 3)); heap.w += [w[i] for i in f]; heap.uv += [spot(area, abs(uvs[i][1] / math.pi - 1) if area == FLESH else uvs[i][1] / math.pi, uvs[i][2] if area == FLESH else (uvs[i][2] - .7) / .3 if uvs[i][2] > .7 else uvs[i][2]) for i in f]
    for i in range(6):  # ribs across the hole in its breast
        y = -.030 - i * .0105; line = []
        for a in np.linspace(.75, 2.35, 9): t = .40 + i * .034 + .02 * math.sin(a); p, nn, _, k = skin_at(t, a); line.append(p - nn * .0035)
        rod(heap, line, [.0016 + .0005 * math.sin(j * 1.3 + i) for j in range(9)], BONE, (1, 0, 0, 0), 7)
    # Feathers, from the tail forward, so that each lies over the root of the one behind it.
    t = .03
    while t < .955:
        _, wide, high, k = lerp_rows(t); size = .046 - .012 * step(.3, .55, t) - .020 * step(.5, .78, t) - .0055 * step(.78, .95, t); size = float(size); round_ = max(6, int(math.pi * (wide + high) / (size * .30)))
        for j in range(round_):
            a = (j + rnd.random() * .8) * math.tau / round_; tt = t + rnd.uniform(-.008, .008); p, nn, back, k = skin_at(tt, a)
            if bare(p, tt, a) and rnd.random() < .97: continue
            if Vector((abs(p.x) - .0235, p.y + .128, p.z - .3075)).length < .0085: continue
            ahead = skin_at(max(0, tt - .045), a)[0] - p; way = (ahead.normalized() if ahead.length > 1e-5 else back) + Vector((rnd.uniform(-.16, .16), rnd.uniform(-.1, .1), -.05 + rnd.uniform(-.14, .14))); nn = (nn - way.normalized() * nn.dot(way.normalized())).normalized(); mess = rnd.random() < .07
            feather_on(heap, p + nn * .0008, way, nn, size * rnd.uniform(.8, 1.25), size * rnd.uniform(.46, .66), rnd.choice((0, 1, 2)) if t > .5 or a % math.tau > 1.9 and a % math.tau < 4.4 else rnd.choice((3, 4, 1)), pulls(k), .13 + (.45 if mess else 0) + rnd.random() * .07, .20, 3)
        t += size * .085 / .036 * .27
    # Bristles over the root of the beak.
    for m_ in (-1, 1):
        for i in range(26):
            a = rnd.uniform(.1, 1.5) * m_
            if m_ > 0 and rnd.random() < .75: continue
            p, nn, _, _ = skin_at(.965, a); feather_on(heap, p, Vector((m_ * .1, -1, -.1)), nn, rnd.uniform(.012, .020), .0035, rnd.choice((0, 1)), pulls(2), .10, .15, 2)
    # Wings, folded along the flanks, their tips crossed over the tail.
    for m_ in (-1, 1):
        def wing(u, v): p = Vector((m_ * (.050 + .020 * math.sin(min(1, u) * math.pi) - .030 * u - .012 * v), -.040 + .150 * u, .222 - .070 * u - .055 * v + .020 * (1 - v) * math.sin(u * math.pi))); return p
        out = lambda u, v: Vector((m_, .10 - .3 * (1 - u), .85 - 1.5 * v)).normalized()
        for row, (count, u0, u1, v, long_, wide, pics) in enumerate(((7, .50, 1.02, .75, .175, .026, (5, 6, 7)), (9, .15, .95, .62, .100, .026, (5, 6, 7)), (11, .05, .85, .45, .060, .024, (3, 4)), (12, .0, .75, .28, .042, .021, (3, 4)), (12, -.05, .62, .10, .032, .019, (3, 4, 1)), (10, -.08, .4, -.08, .026, .017, (3, 1, 2)))):
            for i in range(count):
                q = i / (count - 1); u = u1 + (u0 - u1) * q
                if rnd.random() < .10: continue
                for dv in ((0,) if row < 2 else (0, .10)): vv = v + dv + rnd.uniform(-.03, .03) + (.22 * q - .1 if row == 0 else 0); nn = out(u, vv); feather_on(heap, wing(u, vv) + nn * (.004 + .0022 * row), Vector((m_ * (-.16 if row == 0 else -.07), 1, -.52 + rnd.uniform(-.05, .05))), nn, long_ * rnd.uniform(.88, 1.1), wide * rnd.uniform(.9, 1.1), rnd.choice(pics), (1, 0, 0, 0), .05 + rnd.random() * .04, .10, 5 if row < 2 else 3)
    for i in (0, 10, 1, 9, 2, 7, 3, 6, 4, 5): s = i / 10 - .5; feather_on(heap, Vector((s * .024, .135, .124 + .004 * (1 - abs(s)))), Vector((s * .42, 1, -.46)), Vector((s * .5, .42, 1)).normalized(), .165 * rnd.uniform(.85, 1.05), .030, rnd.choice((5, 6, 7)), (1, 0, 0, 0), .02, .10, 5)
    # The beak: strong, a little hooked. Its lower half is the jaw.
    def beak(rows, area, pull):
        verts, faces, uvs = [], [], []; n = 14
        for i, (y, z, w, up, down) in enumerate(rows):
            for k in range(n + 1): a = k * math.tau / n; c, s = math.sin(a), math.cos(a); verts.append((c * w * (1 - .25 * max(0, s)), y, z + (s * up if s > 0 else s * down))); uvs.append(spot(area, abs(k / n * 2 - 1), i / (len(rows) - 1)))
        for i in range(len(rows) - 1): faces += [(i * (n + 1) + k, (i + 1) * (n + 1) + k, (i + 1) * (n + 1) + k + 1, i * (n + 1) + k + 1) for k in range(n)]
        heap.add(verts, faces, uvs, pull)
    beak([(-.143, .3005, .0125, .0125, .003), (-.152, .3005, .0112, .0120, .002), (-.164, .2995, .0092, .0112, .0018), (-.177, .2980, .0070, .0095, .0016), (-.189, .2955, .0047, .0070, .0016), (-.198, .2920, .0026, .0044, .0020), (-.2035, .2875, .0010, .0020, .0020), (-.2045, .2850, .0002, .0004, .0004)], BEAK, (0, 0, 1, 0))
    beak([(-.141, .2960, .0112, .001, .0075), (-.152, .2965, .0100, .001, .0078), (-.166, .2962, .0078, .001, .0068), (-.180, .2950, .0052, .0008, .0050), (-.191, .2932, .0028, .0006, .0030), (-.198, .2915, .0006, .0003, .0008)], BEAK, (0, 0, 0, 1))
    beak([(-.144, .2968, .0075, .0010, .001), (-.165, .2978, .0052, .0014, .001), (-.182, .2968, .0026, .0010, .0006), (-.189, .2966, .0004, .0003, .0003)], MOUTH, (0, 0, 0, 1))
    for m_ in (-1, 1): rod(heap, [(m_ * .0085, -.1575, .3055), (m_ * .0098, -.1600, .3050), (m_ * .0088, -.1640, .3035)], [.0004, .0014, .0003], MOUTH, (0, 0, 1, 0), 6)
    # Strings of flesh between the halves of its beak, and one that hangs from it.
    rod(heap, [(.0060, -.1660, .3000), (.0066, -.1662, .2978), (.0058, -.1665, .2950)], [.0007, .0004, .0008], FLESH, (0, 0, .5, .5), 5); rod(heap, [(.0030, -.1880, .2950), (.0036, -.1890, .2890), (.0030, -.1885, .2800), (.0036, -.1880, .2740)], [.0010, .0008, .0011, .0004], FLESH, (0, 0, .3, .7), 6)
    # Eyes. The picture of one is seen straight from the side.
    for m_ in (-1, 1):
        mid = Vector((m_ * .0193, -.1275, .3068)); out = Vector((m_, -.34, .06)).normalized(); side = out.cross(Vector((0, 0, 1))).normalized(); up = side.cross(out); r = .0058; verts, faces, uvs = [], [], []; n, k_ = 20, 9
        for i in range(k_ + 1):
            b = i / k_ * math.pi * .55
            for j in range(n + 1): a = j * math.tau / n; q = side * math.cos(a) * math.sin(b) + up * math.sin(a) * math.sin(b) + out * math.cos(b); verts.append(mid + q * r); d = i / k_; x, y, w_, h_ = EYE; uvs.append((x + w_ / 2 + math.cos(a) * d * w_ * .48, y + h_ / 2 - math.sin(a) * d * h_ * .48))
        for i in range(k_): faces += [(i * (n + 1) + j, i * (n + 1) + j + 1, (i + 1) * (n + 1) + j + 1, (i + 1) * (n + 1) + j) for j in range(n)]
        heap.add(verts, faces, uvs, (0, 0, 1, 0)); ring = [mid + out * r * .42 + (side * math.cos(a) * 1.02 + up * math.sin(a) * .96) * r * (.98 + .04 * math.sin(a * 5)) for a in np.linspace(0, math.tau, 25)]; rod(heap, ring, [.0007 + .0005 * abs(math.sin(i * .7)) for i in range(25)], LEG, (0, 0, 1, 0), 7)
        lid = [] ; lu = []  # a lid that hangs over the top of it
        for i in range(7):
            for j in range(11): a = math.pi * (.02 + .96 * j / 10); b = math.pi * (.50 - .30 * i / 6 * math.sin(a) ** .6); q = side * math.cos(a) * math.sin(b) + up * math.sin(a) * math.sin(b) + out * math.cos(b); lid.append(mid + q * r * 1.10); lu.append(spot(FLESH, .3 + .2 * j / 10, .2 + .2 * i / 6))
        heap.add(lid, [(i * 11 + j, i * 11 + j + 1, i * 11 + j + 12, i * 11 + j + 11) for i in range(6) for j in range(10)], lu, (0, 0, 1, 0))
    for m_ in (-1, 1):  # legs and feet, holding on
        body = (1, 0, 0, 0); hip, ankle, foot = Vector((m_ * .026, .030, .120)), Vector((m_ * .027, .040, .066)), Vector((m_ * .028, .008, .008)); rod(heap, [hip, hip.lerp(ankle, .6), ankle, ankle.lerp(foot, .5), foot], [.015, .0085, .0046, .0034, .0040], LEG, body, 9)
        for ang, l in ((-.42, .036), (0, .044), (.42, .036), (math.pi, .030)):
            d = Vector((math.sin(ang), -math.cos(ang), 0)); rod(heap, [foot, foot + d * l * .4 + Vector((0, 0, .003)), foot + d * l * .75 + Vector((0, 0, -.001)), foot + d * l + Vector((0, 0, -.002))], [.0036, .0031, .0027, .0022], LEG, body, 7, 2); tip = foot + d * l; rod(heap, [tip + Vector((0, 0, -.002)), tip + d * .008 + Vector((0, 0, .001)), tip + d * .014 + Vector((0, 0, -.007))], [.0023, .0016, .0002], BEAK, body, 6)
    return heap


def flying():
    """About five hundred triangles. It flies to -y, its wings are 1 m across, and its middle is the origin."""
    heap = Heap(); one = (1, 0, 0, 0); rows = [(.16, 0, .010, .008), (.10, .002, .034, .026), (.02, .0, .050, .043), (-.06, .0, .047, .043), (-.12, .006, .031, .031), (-.155, .012, .027, .027), (-.185, .012, .020, .019), (-.197, .010, .011, .011)]; n = 8; verts, faces, uvs = [], [], []
    for i, (y, z, w, h) in enumerate(rows):
        for k in range(n + 1): a = k * math.tau / n; verts.append((math.sin(a) * w, y, z + math.cos(a) * h)); uvs.append(spot(PLUME, abs(k / n * 2 - 1), 1 - i / (len(rows) - 1)))
    for i in range(len(rows) - 1): faces += [(i * (n + 1) + k, (i + 1) * (n + 1) + k, (i + 1) * (n + 1) + k + 1, i * (n + 1) + k + 1) for k in range(n)]
    heap.add(verts, faces, uvs, one)
    for z, h in ((.012, .009), (.003, .005)): c = [(-.008, -.190, z), (0, -.190, z + h), (.008, -.190, z), (0, -.190, z - .003), (0, -.252 if h > .006 else -.240, z - .006 + (.003 if h < .006 else 0))]; heap.add(c, [(0, 4, 1), (1, 4, 2), (2, 4, 3), (3, 4, 0)], [spot(BEAK, .2, .1), spot(BEAK, .9, .1), spot(BEAK, .2, .1), spot(BEAK, .5, .1), spot(BEAK, .5, .95)], one)
    for m in (-1, 1): heap.add([(m * .0245, -.163, .011), (m * .0245, -.163, .021), (m * .0215, -.173, .021), (m * .0215, -.173, .011), (m * .0275, -.169, .016)], [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4)], [(EYE[0] + 40, EYE[1] + 216), (EYE[0] + 40, EYE[1] + 40), (EYE[0] + 216, EYE[1] + 40), (EYE[0] + 216, EYE[1] + 216), (EYE[0] + 128, EYE[1] + 128)], one)
    for m in (-1, 1):
        cols, across = 9, 4; verts, uvs = [], []
        for i in range(cols + 1):
            for j in range(across + 1): u, v = i / cols, j / across; x = .022 + u * .50; verts.append((m * x, -.105 + v * .345, .012 + .020 * math.sin(v * math.pi * .7) - .010 * v)); uvs.append(spot(WING, u, v))
        heap.add(verts, [(i * (across + 1) + j, i * (across + 1) + j + 1, (i + 1) * (across + 1) + j + 1, (i + 1) * (across + 1) + j) for i in range(cols) for j in range(across)], uvs, one)
        rod(heap, [(m * .02, .06, -.03), (m * .022, .10, -.055), (m * .024, .13, -.050)], [.006, .003, .004], LEG, one, 4)
    verts, uvs = [], []
    for i in range(3):
        for j in range(5): u, v = j / 4, i / 2; verts.append(((u - .5) * .22, .125 + v * .150, .004 + .012 * (1 - abs(u - .5) * 2) * v)); uvs.append(spot(TAIL, u, v))
    heap.add(verts, [(i * 5 + j, i * 5 + j + 1, i * 5 + j + 6, i * 5 + j + 5) for i in range(2) for j in range(4)], uvs, one); return heap


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True); os.makedirs(OUT, exist_ok=True); draw()
    gx, gy = (np.roll(height, -1, 1) - np.roll(height, 1, 1)), (np.roll(height, -1, 0) - np.roll(height, 1, 0)); k = 2.4; l = 1 / np.sqrt(1 + (gx * k) ** 2 + (gy * k) ** 2)
    srgb = np.where(color <= .0031308, color * 12.92, 1.055 * np.maximum(color, 1e-6) ** (1 / 2.4) - .055)
    # Colour also where nothing is seen, or edges shine.
    srgb = np.where(alpha[..., None] < .02, .13, srgb); save('skin', np.concatenate([srgb, alpha[..., None]], -1)); save('relief', np.stack([-gx * k * l * .5 + .5, gy * k * l * .5 + .5, np.clip(rough, .04, 1)], -1))
    heap = perched(); bird = heap.make('crow'); arm = bpy.data.objects.new('rig', bpy.data.armatures.new('rig')); bpy.context.collection.objects.link(arm); bpy.context.view_layer.objects.active = arm; bpy.ops.object.mode_set(mode='EDIT')
    for name, at, to, parent in (('body', (0, .05, .15), (0, -.02, .19), None), ('neck', (0, -.040, .212), (0, -.09, .270), 'body'), ('head', (0, -.100, .285), (0, -.15, .30), 'neck'), ('jaw', (0, -.134, .2975), (0, -.19, .293), 'head')):
        b = arm.data.edit_bones.new(name); b.head, b.tail, b.parent = at, to, arm.data.edit_bones.get(parent) if parent else None
    bpy.ops.object.mode_set(mode='OBJECT'); bird.parent = arm; bird.modifiers.new('a', 'ARMATURE').object = arm; w = np.array(heap.w, float)
    for i, name in enumerate(BONES):
        g = bird.vertex_groups.new(name=name)
        for j in np.nonzero(w[:, i] > .001)[0]: g.add([int(j)], float(w[j, i]), 'REPLACE')
    flier = flying().make('flier'); b = bmesh.new(); b.from_mesh(bird.data); bmesh.ops.triangulate(b, faces=b.faces); b.to_mesh(bird.data); b.free(); mat = bpy.data.materials.new('crow'); bird.data.materials.append(mat); flier.data.materials.append(mat); print('CROW', len(bird.data.polygons), len(flier.data.polygons))
    path = os.path.join(OUT, 'crow.glb'); bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_materials='NONE', export_yup=True, export_normals=True, export_texcoords=True, export_skins=True, export_animations=False); print('GLB', os.path.getsize(path)); bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, 'renders', 'crow.blend'))


if __name__ == '__main__': main()
