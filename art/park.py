"""The dead of the amusement park, level 7: families, ride operators, a strongman, clowns, a stilt walker, a knife thrower, a balloon seller and a contortionist.

    blender --background --python art/park.py [-- pawalker1 ...]

Made and dressed like the dead of the city center, see art/citizens.py. What they carry is in art/parkgear.py.
Writes src/assets/models/park.glb and people/pa*.webp.
"""
import math, os, sys
import numpy as np
import bpy, bmesh
from mathutils import Matrix, Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import people as P
import citizens as Z
from citizens import Dresser, letters, printed, both, BLACK, WHITE
from people import who
from crew import V, cloud, noise, step

RED, CREAM, GOLD, BONE = (.62, .045, .035), (.80, .74, .60), (.72, .46, .09), (.80, .77, .68)
mix = lambda a, b, w: a * (1 - w[:, None]) + b * w[:, None]


# ------------------------------------------------------------------ paint on faces
def painted(d, kind, a=(.8, .1, .05), b=(.05, .05, .05)):
    """Paint on a face that has sweated, cracked and bled for weeks."""
    eyes = d.fit(d.co['eyes']); ex, ez = float(np.abs(eyes[:, 0]).mean()), float(eyes[:, 2].mean()); A, B = V(*a), V(*b)
    def how(q, lum, c, r):
        x, z = q[:, 0] / ex, (q[:, 2] - ez) / ex; ax = np.abs(x); front = step(.035, -.02, q[:, 1]) * step(1.50, 1.53, q[:, 2]); jag = (cloud(q * 60, 3) - .5) * .35
        eye = np.hypot(ax - 1, z); mouth = np.hypot(x / 1.35, (z + 2.05 - .16 * x * x) / .55); shade = np.clip(lum, .55, 1.25)[:, None]; w = np.zeros(len(q)); col = np.zeros((len(q), 3), np.float32)
        def lay(m, tone):
            nonlocal w, col
            m = np.clip(m, 0, 1); col = mix(col, V(*tone) if isinstance(tone, tuple) else tone, m); w = np.maximum(w, m)
        if kind == 'clown':
            lay(step(3.6, 3.2, np.hypot(x, (z + .6) * .82) + jag), (.78, .76, .71))
            lay(step(1.0, .82, np.maximum(ax - 1, 1 - ax) * 2.2 + np.abs(z) * .62 + jag * .3), A)
            lay(step(1.25, 1.12, mouth + jag * .25), (.60, .02, .02)); lay(step(.52, .42, mouth), (.03, .008, .008))
            lay(step(.75, .6, np.hypot(ax - 2.05, z + 1.25)), B)
        elif kind == 'tiger':
            lay(step(3.3, 2.9, np.hypot(x, z + .5) + jag), (.80, .36, .04)); lay(step(1.0, .85, np.hypot(ax - .75, z + 1.55) + jag), (.78, .76, .70))
            lay(step(.30, .55, np.sin(z * 5 + ax * 2.2 + jag * 3)) * step(1.1, 1.5, ax + np.maximum(0, z) * .6), (.03, .025, .02)); lay(step(.50, .40, np.hypot(x, z + 1.05)), (.04, .02, .02))
        elif kind == 'butterfly':
            wing = np.minimum(np.hypot((ax - 1.35) / 1.35, (z - .75) / 1.15), np.hypot((ax - 1.25) / .95, (z + .95) / .75)); lay(step(1.02, .92, wing + jag * .3), A); lay(step(.10, .05, np.abs(wing - .97)), (.03, .02, .04)); lay(step(.30, .20, np.hypot(ax - 2.0, z - 1.0)), B); lay(step(.16, .10, ax) * (np.abs(z) < 1.4), (.03, .02, .04))
        elif kind == 'skull':
            lay(step(3.4, 3.0, np.hypot(x, (z + .55) * .88) + jag), (.76, .75, .70)); lay(step(.95, .8, eye + jag * .4), (.02, .02, .025)); lay(step(.42, .32, np.hypot(ax - .22, (z + 1.1) * .7)), (.02, .02, .025))
            lay((np.abs(z + 2.05) < .42) * step(.12, .06, np.abs(np.modf(np.abs(x * 2.2) + .5)[0] - .5)) * (ax < 1.7), (.02, .02, .025)); lay(step(.09, .04, np.abs(z + 2.05)) * (ax < 1.8), (.02, .02, .025))
        elif kind == 'heart':
            lay(step(.62, .5, np.hypot(ax - 2.0, z + 1.1) + jag * .3), A); lay(step(.10, .04, np.abs(eye - .85)) * (z > -.2), B)
        elif kind == 'mask':
            lay(step(1.15, 1.0, np.hypot((ax - .85) / 1.35, z / .85) + jag * .15), A)
        w = w * front * (1 - .75 * step(.58, .70, cloud(q * 26, 11))) * (1 - .8 * step(.030, .012, np.abs(np.modf(np.abs(cloud(q * 13, 21) * 5))[0] - .5)))
        blood = step(.55, .64, cloud(q * V(22, 22, 10), 71) + .12 * step(.0, -2.2, z)) * front
        c = mix(c, col * shade, w); c = mix(c, V(.15, .016, .012) * shade, blood * .85)
        return c, r * (1 - w) + .62 * w - blood * .2
    d.paint('skin', how)


# ------------------------------------------------------------------ cloth grown from the skin
def grown(d, where, push, how, kind=1):
    """A garment made of the skin under it, blown out by `push` metres. `where` says how much of each place it covers."""
    body = d.by['skin']; q = d.fit(d.co['skin']); a, b, arm = d.arm(q); w = where(q, a, b, arm).astype(np.float32)
    nor = np.array([body.matrix_world.to_3x3() @ v.normal for v in body.data.vertices], np.float32); inv = body.matrix_world.inverted()
    new = d.co['skin'] + nor * (push(q, a, b, arm) * w * d.k)[:, None]; new[:, 2] = np.maximum(new[:, 2], d.low + .002)
    for v, c in zip(body.data.vertices, new): v.co = inv @ Vector(c.tolist())
    d.co['skin'] = new.astype(np.float32); ks = body.data.color_attributes['Kind'].data
    for i in np.nonzero(w > .5)[0]: ks[int(i)].color = (kind / 4, 0, 0, 1)
    def lay(q, lum, c, r):
        a, b, arm = d.arm(q); w = where(q, a, b, arm); cc, rr = how(q, a, b, arm)
        n, s = cloud(q * 9, 3), cloud(q * 38, 5); dirt = np.clip(step(.75, .1, q[:, 2] + (n - .5) * .6) * .6 + step(.56, .72, n * .6 + s * .4) * .5, 0, 1) * .5
        fold = .78 + .34 * noise(q * V(17, 17, 5), 9) + .10 * noise(q * 160, 2); cc = mix(cc * fold[:, None], V(.09, .08, .065) * (.5 + s)[:, None], dirt)
        blood = step(.55, .64, cloud(q * V(11, 11, 6), d.look['seed'] + 40) + .13 * step(.05, -.12, q[:, 1]) * step(.9, 1.4, q[:, 2]) - .07) * .9
        cc = mix(cc, V(.165, .022, .016) * (.45 + .9 * s)[:, None], blood); edge = step(.0, .5, w) * step(1., .5, w)
        cc = cc * (1 - .7 * edge)[:, None]; return mix(c, cc, w), r * (1 - w) + (rr - blood * .25) * w
    d.paint('skin', lay)


def waist(d, z, slot='skin'):
    for s in (slot, 'wear1', 'skin'):
        if s not in d.co: continue
        c = d.fit(d.co[s]); c = c[(np.abs(c[:, 2] - z) < .02) & (np.abs(c[:, 0]) < .30)]
        if len(c) > 8: break
    return np.ptp(c[:, 0]) / 2, np.ptp(c[:, 1]) / 2, (c[:, 1].max() + c[:, 1].min()) / 2


def belt(d, z, thick, cell, slot='skin', tall=2.6, bone='pelvis'):
    rx, ry, cy = waist(d, z, slot); d.shape('ring', d.real(0, cy, z), (rx / .1 * d.k * 1.03, ry / .1 * d.k * 1.03, tall * d.k), cell, bone, major_radius=.1, minor_radius=thick, major_segments=32, minor_segments=8)


def ruff(d, z, r0, r1, cell, waves=14, bone='spine_03', rows=2):
    """A pleated collar as clowns wear them."""
    n = waves * 4; cy = float(d.fit(d.J['neck_01'])[1])
    for row in range(rows):
        verts, faces = [], []
        for j in range(4):
            r = r0 + (r1 - row * .025 - r0) * j / 3
            for i in range(n):
                t = i / n * 2 * math.pi; verts.append(d.real(math.sin(t) * r, cy - math.cos(t) * r * .92, z + row * .026 - .030 * j / 3 + math.sin(t * waves + row) * .017 * j / 3))
        faces = [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for j in range(3) for i in range(n)]
        me = bpy.data.meshes.new('ruff'); me.from_pydata(verts, [], faces); o = bpy.data.objects.new('ruff', me); bpy.context.collection.objects.link(o); d.only(o)
        o.modifiers.new('t', 'SOLIDIFY').thickness = .005 * d.k; bpy.ops.object.modifier_apply(modifier='t'); d.finish(o, cell, bone, kind=1)


def striped(a, b, n, up=False):
    return lambda p, u, v: np.where((np.modf((v if up else u) * n)[0] < .5)[..., None], V(*a), V(*b)) * 1.


def dotted(a, b, n=5):
    def draw(p, u, v):
        i = np.floor(u * n); f = np.hypot(np.modf(u * n)[0] - .5, np.modf(v * n + (i % 2) * .5)[0] - .5)[..., None]; return np.where(f < .28, V(*b), V(*a)) * 1.
    return draw


def words(text, base, ink, wide=160, tall=48, band=(.2, .8)):
    pic = letters(text, wide, tall, .03)
    def draw(p, u, v):
        w = np.zeros(u.shape, np.float32); on = (v > band[0]) & (v < band[1]); w[on] = pic[np.clip(((v[on] - band[0]) / (band[1] - band[0]) * tall).astype(int), 0, tall - 1), np.clip((u[on] * wide).astype(int), 0, wide - 1)]
        return np.tile(V(*base), u.shape + (1,)) * (1 - w[..., None]) + V(*ink) * w[..., None]
    return draw


# ------------------------------------------------------------------ families
def ears(d, color, inner, pointed=False):
    """A band with two ears, from the shop at the gate."""
    k, fur, pink, bandc = d.k, d.cell(2, 2, color, .9), d.cell(1, 1, inner, .85), d.cell(1, 1, BLACK, .5); top = d.mid + Vector((0, .0, .078)) * k
    d.shape('ring', d.mid + Vector((0, .0, -.010)) * k, ((d.rx + .010 * k) / .1, (d.rx + .040 * k) / .1 * .0 + (.098 * k) / .1, k * 1.6), bandc, 'head', (math.pi / 2, 0, 0), major_radius=.1, minor_radius=.0055, major_segments=28, minor_segments=6)
    for m in (-1, 1):
        at = top + Vector((m * .062, 0, .038)) * k
        if pointed: d.shape('cone', at, (.036, .018, .050), fur, 'head', (0, m * .35, 0), vertices=14); d.shape('cone', at + Vector((0, -.012, -.006)) * k, (.022, .012, .034), pink, 'head', (0, m * .35, 0), vertices=12)
        else: d.shape('ball', at, (.044, .014, .044), fur, 'head', (0, m * .3, 0), segments=18, ring_count=10); d.shape('ball', at + Vector((0, -.008, 0)) * k, (.028, .010, .028), pink, 'head', (0, m * .3, 0), segments=14, ring_count=8)


def jester(d, a, b):
    """A souvenir hat with four floppy horns and bells."""
    k, ca, cb, bell = d.k, d.cell(2, 2, a, .8), d.cell(2, 2, b, .8), d.cell(1, 1, GOLD, .3); d.dome(ca, .012, .118)
    for i in range(4):
        t = i * math.pi / 2 + .6; p = [d.mid + Vector((math.sin(t) * r, -math.cos(t) * r, z)) * k for r, z in ((.045, .075), (.10, .125), (.165, .115), (.205, .045))]; radii = (.055, .040, .024, .009); verts, n = [], 10
        for c, r in zip(p, radii):
            side = Vector((math.cos(t), math.sin(t), 0)); verts += [c + (side * math.cos(w) + Vector((0, 0, 1)) * math.sin(w)) * r * k for w in (j / n * 2 * math.pi for j in range(n))]
        me = bpy.data.meshes.new('horn'); me.from_pydata(verts, [], [(j * n + e, j * n + (e + 1) % n, (j + 1) * n + (e + 1) % n, (j + 1) * n + e) for j in range(3) for e in range(n)]); o = bpy.data.objects.new('horn', me); bpy.context.collection.objects.link(o); d.only(o); d.finish(o, cb if i % 2 else ca, 'head', kind=1)
        d.shape('ball', p[-1], (.016, .016, .016), bell, 'head', segments=10, ring_count=6)


def family(look, *a):
    d = Dresser(look, *a)
    if look.get('shirt'): d.dyed('wear0', look['shirt'], more=both(*(look.get('more', ()) + tuple(printed(*w) for w in look.get('words', ())))) if look.get('words') or look.get('more') else None)
    if look.get('legs'): d.dyed('wear1', look['legs'])
    if look.get('mask'): painted(d, *look['mask'])
    top = look.get('top')
    if top == 'ears': ears(d, *look['ears'])
    elif top == 'jester': jester(d, *look['cap'])
    elif top == 'cap':
        d.dome(d.cell(4, 3, look['cap'], .7, words('WONDERLAND', look['cap'], CREAM, band=(.45, .70))), .010, .118, brim=lambda t: (.075 * max(0, math.cos(t)) ** 1.5 if math.cos(t) > 0 else 0, .010 * max(0, math.cos(t))), lean=.10)
    elif top == 'sun': d.dome(d.cell(4, 4, look['cap'], .85), .012, .115, brim=lambda t: (.105, .030 + .012 * math.sin(t * 5)), lean=-.09)
    if look.get('pouch'):
        py = d.front(0, 1.0, 'wear1' if 'wear1' in d.by else 'wear0') - .03; d.shape('ball', d.real(.03, py, .99), (.12, .05, .055), d.cell(3, 2, look['pouch'], .8), 'pelvis', segments=20, ring_count=12)
    if look.get('camera'):
        black = d.cell(2, 2, BLACK, .4); y = d.front(0, 1.17) - .040; at = d.real(-.01, y, 1.16); d.shape('box', at, (.058, .022, .038), black, 'spine_02', bevel=.008); d.shape('tube', at + Vector((0, -.045, 0)) * d.k, (.028, .028, .030), black, 'spine_02', (math.pi / 2, 0, 0), vertices=16)
        for m in (-1, 1): d.band([d.real(m * .058, y + .02, 1.19), d.real(m * .10, d.front(m * .1, 1.32) - .01, 1.33), d.real(m * .085, d.front(m * .08, 1.44) - .01, 1.45), d.real(m * .07, .03, 1.53)], .020, .004, black, up=(0, -1, 0))
    return d.out


# ------------------------------------------------------------------ the staff
def operator(look, *a):
    """White shirt, red and white vest, bow tie and a straw boater. He ran the ride until it stopped."""
    d = Dresser(look, *a)
    def vest(q, lum, c, r):
        _, _, arm = d.arm(q); z, x = q[:, 2], q[:, 0]; ang = np.arctan2(x, -q[:, 1]); on = ~arm & (z > .97) & ~((q[:, 1] < 0) & (np.abs(x) < .012 + .20 * np.maximum(0, z - 1.27)))
        s = np.where((np.modf((ang + 8) * 4.2)[0] < .5)[:, None], V(*look['vest']), V(.78, .74, .66)); c = np.where(on[:, None], s * lum[:, None], c); c = np.where((z < .97)[:, None] & ~arm[:, None], V(*look['legs']) * lum[:, None], c)
        rim = step(.010, .005, np.abs(np.abs(x) - (.012 + .20 * np.maximum(0, z - 1.27)))) * (q[:, 1] < 0) * (z > .97) * (z < 1.46) * ~arm; return mix(c, V(.04, .03, .03) * lum[:, None], rim.astype(np.float32)), r
    d.dyed('wear0', (.68, .66, .60), .8, vest, .35)
    if 'wear1' in d.by: d.dyed('wear1', look['legs'])
    k, bow = d.k, d.cell(1, 1, (.03, .03, .035), .7); y = d.front(0, 1.46) - .012
    for m in (-1, 1): d.shape('cone', d.real(m * .026, y, 1.462), (.021, .010, .028), bow, 'spine_03', (0, m * -math.pi / 2, 0), vertices=10)
    d.shape('ball', d.real(0, y - .004, 1.462), (.010, .010, .011), bow, 'spine_03', segments=8, ring_count=6)
    tag = d.cell(4, 2, CREAM, .4, words(look['tag'], CREAM, (.05, .04, .04)), .3); d.patch(.085, 1.31, .085, .034, tag, lift=.008)
    if look.get('boater'):
        straw = d.cell(4, 2, (.66, .52, .28), .85, lambda p, u, v: p * (.7 + .5 * (np.modf(v * 14)[0] < .5))[..., None]); band_ = d.cell(2, 1, look['vest'], .7); c = d.mid + Vector((0, .0, .062)) * k; turn = (-.10, look['boater'], 0)
        d.shape('tube', c, (.094, .108, .034), straw, 'head', turn, vertices=24); d.shape('tube', c + Vector((0, 0, -.018)) * k, (.097, .111, .013), band_, 'head', turn, vertices=24); d.shape('tube', c + Vector((0, 0, -.034)) * k, (.158, .172, .004), straw, 'head', turn, vertices=28)
    # Keys on his belt.
    rx, ry, cy = waist(d, .985, 'wear0'); steel = d.cell(1, 1, (.45, .43, .40), .3); d.shape('ring', d.real(-rx - .01, cy - .05, .93), (k, k, k), steel, 'pelvis', (0, math.pi / 2, 0), major_radius=.026, minor_radius=.003, major_segments=14, minor_segments=5)
    for i in range(3): d.shape('box', d.real(-rx - .014, cy - .07 + i * .02, .885), (.003, .007, .025), steel, 'pelvis', (i * .3 - .3, 0, 0))
    return d.out


# ------------------------------------------------------------------ the strongman
def leopard(q, a=(.62, .36, .11), n=13):
    ang = np.stack([np.arctan2(q[:, 0], -q[:, 1]) * .17, q[:, 2]], 1) * n; best = np.full(len(q), 9.); at = np.zeros(len(q))
    base = np.floor(ang)
    for i in (-1, 0, 1):
        for j in (-1, 0, 1):
            g = base + (i, j); h = lambda k: np.modf(np.abs(np.sin(g @ V(127.1, 311.7) + k * 31.7) * 43758.5))[0]; c = g + .5 + np.stack([h(1) - .5, h(2) - .5], 1) * .7; v = ang - c; r = np.hypot(v[:, 0], v[:, 1]) / (.75 + .4 * h(3)) + .07 * np.sin(np.arctan2(v[:, 1], v[:, 0]) * 3 + h(3) * 6); w = r < best; best[w], at[w] = r[w], h(3)[w]
    c = np.tile(V(*a), (len(q), 1)) * (.8 + .3 * noise(q * 120, 4))[:, None]; c = mix(c, V(.34, .16, .04), step(.36, .30, best)); return mix(c, V(.03, .018, .012), step(.10, .05, np.abs(best - .36)) * (at > .12))


def strongman(look, *a):
    """MIGHTY MAGNUS. Leopard over one shoulder, a belt with a plate, and a moustache that still holds its wax."""
    d = Dresser(look, *a); k = d.k
    def where(q, a_, b_, arm):
        x, z = q[:, 0], q[:, 2]; line = 1.24 + x * 1.05 + .02 * np.sin(x * 60); top = step(.012, -.012, z - np.where(x > .02, np.maximum(line, 1.30), 1.24 + x * .35)); strap = step(.075, .060, np.abs(x - .125)) * (z > 1.25)
        return np.maximum(top * step(.80, .82, z + .01 * np.sin(x * 90)), strap * step(1.60, 1.5, z)) * (~arm | (z > 1.44) & (x > 0) & (x < .19))
    grown(d, where, lambda q, a_, b_, arm: np.full(len(q), .010), lambda q, a_, b_, arm: (leopard(q), np.full(len(q), .9)))
    def ink(q, lum, c, r):  # an anchor of a tattoo gone green, straps on both wrists
        a_, b_, arm = d.arm(q); wrist = arm & (a_ > .70) & (a_ < .93); return np.where(wrist[:, None], V(.20, .11, .05) * lum[:, None], c), np.where(wrist, .5, r)
    d.paint('skin', ink)
    leather, plate = d.cell(3, 2, (.17, .085, .04), .5), d.cell(3, 3, GOLD, .28, lambda p, u, v: np.where((np.abs(np.hypot(u - .5, v - .5) - .36) < .04)[..., None], V(.35, .20, .04), p)); belt(d, 1.02, .013, leather, tall=5.5); y = d.front(0, 1.02, 'skin')
    d.shape('ball', d.real(0, y - .025, 1.02), (.085, .020, .070), plate, 'pelvis', segments=20, ring_count=10)
    if 'shoes' in d.by: d.dyed('shoes', (.20, .045, .03), .5)
    hair = d.cell(1, 1, (.035, .022, .016), .35); skin = d.fit(d.co['skin']); eyes = d.fit(d.co['eyes']); ez = float(eyes[:, 2].mean()); lip = ez - .052; f = skin[(np.abs(skin[:, 0]) < .012) & (np.abs(skin[:, 2] - lip) < .01)]; y = float(f[:, 1].min())
    for m in (-1, 1):  # curled up at both ends
        pts = [(.004, 0, 0, .009), (.022, .002, -.004, .012), (.042, .010, -.004, .010), (.060, .022, .006, .007), (.070, .026, .022, .005), (.064, .022, .034, .0035), (.054, .018, .033, .002)]; verts, n = [], 8
        for x, dy, dz, r in pts: verts += [d.real(m * (x + math.cos(t) * r * .5), y - .008 + dy + math.cos(t) * r * .7, lip + dz + math.sin(t) * r) for t in (j / n * 2 * math.pi for j in range(n))]
        me = bpy.data.meshes.new('wax'); me.from_pydata(verts, [], [(j * n + e, j * n + (e + 1) % n, (j + 1) * n + (e + 1) % n, (j + 1) * n + e)[::m] for j in range(len(pts) - 1) for e in range(n)]); o = bpy.data.objects.new('wax', me); bpy.context.collection.objects.link(o); d.only(o); d.finish(o, hair, 'head', kind=3)
    painted(d, 'none')
    return d.out


# ------------------------------------------------------------------ clowns
def nose(d, cell, r=.026):
    eyes = d.fit(d.co['eyes']); ez = float(eyes[:, 2].mean()); s = d.fit(d.co['skin']); f = s[(np.abs(s[:, 0]) < .01) & (np.abs(s[:, 2] - ez + .034) < .012)]
    d.shape('ball', d.real(0, float(f[:, 1].min()) - r * .35, ez - .036), (r, r, r), cell, 'head', segments=16, ring_count=10)


def curls(d, color, spots, r=.055):
    """A wig: tufts of wool on both sides, or all round."""
    wool = d.cell(3, 3, color, .95, lambda p, u, v: p * (.3 + 1.3 * noise(np.stack([u * 60, v * 60, u * 0], -1).reshape(-1, 3), 4).reshape(u.shape))[..., None]); k = d.k
    for i, (x, y, z, s) in enumerate(spots):
        c = d.mid + Vector((x, y, z)) * k; d.shape('ball', c, (r * s, r * s, r * s), wool, 'head', (i, i * 2, 0), stuff=1, segments=12, ring_count=9, edit=lambda x, y, z: tuple(c_ * (1 + .16 * math.sin(x * 170 + i) * math.sin(y * 190) * math.sin(z * 180 + i * 2)) for c_ in (x, y, z)))


def clown(look, *a):
    """One of eight from one car."""
    d = Dresser(look, *a); k = d.k; A, B = look['suit']
    baggy = lambda q, a_, b_, arm: np.where(arm, .024 + .020 * step(.95, .75, a_) * step(.3, .7, a_), .034 + .030 * np.exp(-((q[:, 2] - 1.02) / .22) ** 2) + .035 * step(.55, .30, q[:, 2]) * step(.12, .2, q[:, 2])) * (.75 + .5 * noise(q * V(13, 13, 7), 6))
    where = lambda q, a_, b_, arm: step(1.52, 1.50, q[:, 2]) * step(.11, .13, q[:, 2]) * np.where(arm, step(.96, .94, a_), 1)
    def cloth(q, a_, b_, arm):
        left = q[:, 0] > .004 * np.sin(q[:, 2] * 50); u = np.arctan2(q[:, 0], -q[:, 1]) * .2
        if look['cut'] == 'halves': c = np.where(left[:, None], V(*A), V(*B)) * 1.
        elif look['cut'] == 'stripes': c = np.where((np.modf((u + 5) * 14)[0] < .5)[:, None], V(*A), V(*B)) * 1.
        else:
            g = np.stack([u, q[:, 2]], 1) * 9; i = np.floor(g[:, 0]); g[:, 1] += (i % 2) * .5; f = np.modf(g + 50)[0] - .5; c = np.where((np.hypot(f[:, 0], f[:, 1]) < .28)[:, None], V(*B), V(*A)) * 1.
        cuff = arm & (a_ > .87) | (q[:, 2] < .17); return np.where(cuff[:, None], V(*look['trim']), c), np.full(len(q), .85)
    grown(d, where, baggy, cloth); painted(d, 'clown', look['eye'], look['cheek'])
    ruff(d, 1.505, .055, .235, d.cell(4, 2, look['trim'], .8, striped(look['trim'], WHITE, 1, True))); pom = d.cell(2, 2, look['pom'], .95)
    for z in (1.33, 1.18, 1.04): d.shape('ball', d.real(0, d.front(0, z, 'skin') - .006, z), (.028, .022, .028), pom, 'spine_02' if z > 1.1 else 'spine_01', segments=12, ring_count=8)
    nose(d, d.cell(1, 1, (.70, .02, .015), .15, dirt=.2))
    side = [(m * .098, y, z, s) for m in (-1, 1) for y, z, s in ((.0, .02, 1.), (.045, -.015, .95), (.02, .065, .85), (.065, .035, .8))]
    around = [(math.sin(t) * .092, .012 - math.cos(t) * .10, .055 + .02 * math.sin(t * 3), .95) for t in np.linspace(1.0, 2 * math.pi - 1.0, 9)] + [(math.sin(t) * .055, .02 - math.cos(t) * .055, .108, .95) for t in np.linspace(0, 5.2, 5)]
    curls(d, look['wool'], around if look['wig'] == 'full' else side)
    if look['wig'] == 'hat':
        c = d.mid + Vector((.018, 0, .075)) * k; cone = d.cell(3, 3, A, .6, striped(A, B, 5, True)); d.shape('cone', c + Vector((.01, 0, .085)) * k, (.060, .060, .095), cone, 'head', (-.1, .16, 0), vertices=20); d.shape('ball', c + Vector((.030, .012, .182)) * k, (.020, .020, .020), pom, 'head', segments=10, ring_count=8)
    leather, sole = d.cell(3, 2, look['shoe'], .3), d.cell(1, 1, (.05, .04, .035), .7)
    for s, m in (('l', 1), ('r', -1)):  # three sizes too long
        f = d.fit(d.J[f'foot_{s}']); x = float(f[0]); y = float(f[1]); turn = (0, 0, m * .16)
        d.shape('ball', d.real(x + m * .010, y - .045, .055), (.070, .150, .068), leather, f'foot_{s}', turn, segments=18, ring_count=10); d.shape('ball', d.real(x + m * .030, y - .225, .078), (.105, .115, .078), leather, f'foot_{s}', turn, segments=18, ring_count=10); d.shape('ball', d.real(x + m * .020, y - .120, .016), (.092, .230, .016), sole, f'foot_{s}', turn, segments=18, ring_count=6)
    return d.out


# ------------------------------------------------------------------ the stilt walker
def stilts(look, *a):
    """UNCLE SKY. A long coat, a tall hat, and trousers four metres off the ground. The wood under them is in art/parkgear.py."""
    d = Dresser(look, *a); k = d.k; A, B = RED, CREAM
    where = lambda q, a_, b_, arm: step(1.0, .985, q[:, 2]) * ~arm
    grown(d, where, lambda q, a_, b_, arm: .016 + .045 * step(.75, .1, q[:, 2]), lambda q, a_, b_, arm: (np.where((np.modf((np.arctan2(np.abs(q[:, 0]) - .1, -q[:, 1]) + 8) * 2.6)[0] < .5)[:, None], V(*A), V(*B)) * 1., np.full(len(q), .85)))
    d.dyed('wear0', (.05, .07, .16), .7, lambda q, lum, c, r: (np.where((np.modf(q[:, 2] * 0 + (np.abs(q[:, 0]) * 14 + 9))[0] < .06)[:, None], V(*GOLD) * lum[:, None], c), r), .5); painted(d, 'clown', (.05, .10, .45), (.60, .05, .04))
    # The tails of his coat swing on both legs.
    coat = d.cell(4, 6, (.05, .07, .16), .75, lambda p, u, v: np.where((np.minimum(u, 1 - u) < .05)[..., None], V(*GOLD), p)); rx, ry, cy = waist(d, 1.02, 'wear0')
    for m, s in ((1, 'l'), (-1, 'r')):
        verts, n, rows = [], 9, 9
        for j in range(rows):
            f = j / (rows - 1)
            for i in range(n): t = m * (.75 + i / (n - 1) * 2.25); verts.append(d.real(math.sin(t) * (rx + .02 + .09 * f), cy - math.cos(t) * (ry + .02 + .10 * f), 1.05 - .62 * f + .018 * math.sin(i * 2.4 + j)))
        me = bpy.data.meshes.new('tail'); me.from_pydata(verts, [], [(j * n + i, j * n + i + 1, (j + 1) * n + i + 1, (j + 1) * n + i)[::-m] for j in range(rows - 1) for i in range(n - 1)]); o = bpy.data.objects.new('tail', me); bpy.context.collection.objects.link(o); d.only(o); o.modifiers.new('t', 'SOLIDIFY').thickness = .005; bpy.ops.object.modifier_apply(modifier='t'); d.finish(o, coat, 'pelvis', kind=1)
        hips, leg = o.vertex_groups['pelvis'], o.vertex_groups.new(name=f'thigh_{s}')
        for v in o.data.vertices: w = float(step(1.02, .5, d.fit(np.array(v.co))[2])) * .75; hips.add([v.index], 1 - w, 'REPLACE'); leg.add([v.index], w, 'REPLACE')
    felt = d.cell(4, 4, (.60, .05, .04), .75, lambda p, u, v: np.where((np.modf(u * 8)[0] < .5)[..., None], p, V(.72, .68, .58))); ribbon = d.cell(2, 1, (.05, .07, .16), .5); c = d.mid + Vector((0, .0, .05)) * k; turn = (-.08, .12, 0)
    d.shape('tube', c + Vector((.020, .012, .165)) * k, (.092, .102, .160), felt, 'head', turn, vertices=24, edit=lambda x, y, z: (x * (1 + z * .8), y * (1 + z * .8), z)); d.shape('tube', c + Vector((.003, 0, .035)) * k, (.092, .102, .022), ribbon, 'head', turn, vertices=24); d.shape('tube', c + Vector((0, 0, .008)) * k, (.150, .165, .006), felt, 'head', turn, vertices=28)
    beard = d.cell(1, 1, (.62, .60, .55), .9); eyes = d.fit(d.co['eyes']); ez = float(eyes[:, 2].mean()); s = d.fit(d.co['skin']); chin = s[(np.abs(s[:, 0]) < .012) & (np.abs(s[:, 2] - ez + .105) < .012)]; y = float(chin[:, 1].min()); d.shape('cone', d.real(0, y + .006, ez - .155), (.030, .020, .060), beard, 'head', (math.pi + .15, 0, 0), stuff=3, vertices=12)
    return d.out


# ------------------------------------------------------------------ the knife thrower
def knives(look, *a):
    """Bolero, sash, a band over both shoulders full of blades. One is in his own back."""
    d = Dresser(look, *a); k = d.k; painted(d, 'mask', (.02, .02, .025)); d.dyed('wear1', (.045, .035, .05), .6)
    def bolero(q, lum, c, r):
        _, _, arm = d.arm(q); on = ~arm & (q[:, 2] > 1.10) & ~((q[:, 1] < 0) & (np.abs(q[:, 0]) < .055 + .12 * np.maximum(0, 1.4 - q[:, 2]))); star = step(.30, .22, np.hypot(*(np.modf(np.stack([np.arctan2(q[:, 0], -q[:, 1]) * 2.6, q[:, 2] * 16], 0) + 50)[0] - .5))) * on
        c = np.where(on[:, None], V(.28, .02, .06) * lum[:, None], V(.62, .58, .50) * lum[:, None]); return mix(c, V(*GOLD) * 1.1, star), np.where(star > .5, .25, r)
    d.dyed('wear0', (.6, .56, .5), .7, bolero, .4)
    sash, strap, steel, grip = d.cell(3, 2, (.55, .04, .05), .6), d.cell(2, 2, (.10, .05, .025), .5), d.cell(2, 1, (.55, .55, .54), .15, dirt=.3), d.cell(1, 1, (.12, .02, .02), .5); belt(d, .99, .014, sash, 'wear0', 4.5)
    rows = [(m, [(m * .13, 1.46), (m * .06, 1.33), (m * -.05, 1.19), (m * -.15, 1.05)]) for m in (1, -1)]
    for m, line in rows:
        d.band([d.real(x, d.front(x, z) - .012, z) for x, z in line] , .045, .006, strap, up=(0, -1, 0), lift=.012 if m > 0 else .018)
        for i in range(5):
            t = .12 + i * .19; f = t * 3; j = min(2, int(f)); (x0, z0), (x1, z1) = line[j], line[j + 1]; x, z = x0 + (x1 - x0) * (f - j), z0 + (z1 - z0) * (f - j); y = d.front(x, z) - .030; tilt = (.12, m * -.55, 0)
            d.shape('box', d.real(x, y, z - .012), (.011, .003, .045), steel, 'spine_02', tilt); d.shape('box', d.real(x + m * .028, y - .004, z + .050), (.008, .007, .024), grip, 'spine_02', tilt, bevel=.003)
    b = d.front(-.06, 1.27, back=True); d.shape('box', d.real(-.06, b + .035, 1.285), (.012, .045, .003), steel, 'spine_03', (.25, .2, .1)); d.shape('box', d.real(-.065, b + .115, 1.30), (.009, .040, .010), grip, 'spine_03', (.25, .2, .1), bevel=.003)
    cloth = d.cell(3, 3, (.42, .03, .04), .8, dotted((.42, .03, .04), CREAM, 6)); d.dome(cloth, .010, .108, cut=-.02, lean=.06)
    for i in range(2): d.shape('box', d.mid + Vector((-.055 - i * .02, .095, -.055 - i * .02)) * k, (.016, .006, .050), cloth, 'head', (-.4, .3 + i * .4, 0), stuff=1)
    return d.out


# ------------------------------------------------------------------ the balloon seller
def balloons(look, *a):
    """Straw suit, bowler, a tray of change, and skin eaten away by what is in his balloons."""
    d = Dresser(look, *a); k = d.k; stripe = lambda q, lum, c, r: (np.where((np.modf((np.arctan2(q[:, 0], -q[:, 1]) + 8) * 3.8)[0] < .22)[:, None], V(.10, .28, .12) * lum[:, None], c), r)
    d.dyed('wear0', (.62, .55, .36), .85, stripe, .6)
    if 'wear1' in d.by: d.dyed('wear1', (.62, .55, .36), .85, stripe, .6)
    def eaten(q, lum, c, r):
        n = cloud(q * 24, 9); a_, _, arm = d.arm(q); hole = step(.52, .60, n + .10 * (a_ > .9) * arm); rim = step(.05, .0, np.abs(n + .10 * (a_ > .9) * arm - .52)); c = mix(c, V(.26, .035, .02) * (.5 + noise(q * 90, 3))[:, None], hole); return mix(c, V(.42, .52, .06) * lum[:, None], rim * .8), r - .3 * hole
    d.paint('skin', eaten); painted(d, 'heart', (.60, .04, .05), (.05, .25, .45))
    felt, ribbon = d.cell(3, 3, (.045, .040, .040), .75), d.cell(1, 1, (.10, .32, .12), .5); d.dome(felt, .012, .128, brim=lambda t: (.040, -.010 * abs(math.sin(t))), cut=.02, lean=-.12, z=.018); 
    y = d.front(0, 1.04) - .10; tray, coin = d.cell(5, 3, (.45, .04, .035), .5, words('BALLOONS', (.45, .04, .035), GOLD, band=(.25, .75))), d.cell(1, 1, GOLD, .3)
    d.shape('box', d.real(0, y, 1.04), (.17, .085, .040), tray, 'spine_01', bevel=.006)
    for i in range(7): d.shape('tube', d.real(-.11 + i * .037, y - .02 + .03 * math.sin(i * 2), 1.084), (.013, .013, .003), coin, 'spine_01', (.1, .1 * i, 0), vertices=10)
    strap = d.cell(1, 1, (.10, .05, .025), .6)
    for m in (-1, 1): d.band([d.real(m * .15, y + .02, 1.07), d.real(m * .13, d.front(m * .12, 1.25) - .01, 1.25), d.real(m * .10, d.front(m * .1, 1.42) - .01, 1.43), d.real(m * .08, .03, 1.52)], .026, .004, strap, up=(0, -1, 0))
    return d.out


# ------------------------------------------------------------------ the contortionist
def folded(look, *a):
    """THE HUMAN KNOT. Scales of tarnished sequins, and joints that have been out so often that they stay out."""
    d = Dresser(look, *a); k = d.k
    where = lambda q, a_, b_, arm: np.where(arm, step(.62, .60, a_ + .06 * np.sin(q[:, 0] * 70)), step(1.47, 1.45, q[:, 2] + .16 * np.exp(-(q[:, 0] / .07) ** 2) * (q[:, 1] < 0)) * step(.10, .12, q[:, 2] - .25 * (q[:, 0] < 0) * (cloud(q * 9, 5) > .5)))
    def scales(q, a_, b_, arm):
        u = np.stack([np.arctan2(q[:, 0], -q[:, 1]) * .16 if False else q[:, 0] + q[:, 1] * .7, q[:, 2]], 1) * 95; i = np.floor(u[:, 1]); u[:, 0] += (i % 2) * .5; f = np.modf(u + 500)[0] - .5; g = np.hypot(f[:, 0], f[:, 1] - .2); h = np.modf(np.abs(np.sin(np.floor(u[:, 0]) * 12.98 + i * 78.2) * 43758.5))[0]
        swirl = np.sin(q[:, 2] * 16 + np.arctan2(q[:, 0], -q[:, 1]) * 2) > .15; c = np.where(swirl[:, None], V(.05, .30, .32), V(.30, .05, .28)) * (.35 + 1.1 * step(.75, .2, g) * (.4 + h))[:, None]; return c, .22 + .4 * step(.2, .6, g)
    grown(d, where, lambda q, a_, b_, arm: np.full(len(q), .004), scales)
    def broken(q, lum, c, r):  # bruised round every joint
        m = np.stack([np.abs(q[:, 0]), q[:, 1], q[:, 2]], 1); b = np.zeros(len(q))
        for j in ('lowerarm_l', 'hand_l', 'calf_l', 'foot_l', 'upperarm_l'): b = np.maximum(b, step(.085, .02, np.linalg.norm(m - d.fit(d.J[j]), axis=1)))
        return mix(c, V(.10, .025, .06) * lum[:, None], b * .55 * (.5 + noise(q * 40, 2))), r
    d.paint('skin', broken); painted(d, 'clown', (.04, .30, .32), (.45, .05, .20))
    feather = d.cell(1, 2, (.42, .04, .30), .9)
    for i in range(3): d.shape('ball', d.mid + Vector((.02 * (i - 1), .02 + .01 * i, .125 + .02 * (i == 1))) * k, (.012, .006, .060), feather, 'head', (-.35, (i - 1) * .3, 0), stuff=1, segments=10, ring_count=8)
    return d.out


def bare(d):  # nobody goes barefoot by accident
    return d


BOOTS, FLATS = 'toigo_ankle_boots_male', 'toigo_flats'
WALK, SLACKS = 'shoes05', 'toigo_wool_pants'
P.LOOKS.clear()
P.LOOKS.update({
    'pawalker1': who(1, .78, .72, .4, 1.75, 'caucasian', 'old_caucasian_male', ['namuhekam_male_polo_shirt', 'cortu_cargo_pants', 'shoes04'], dress=family, seed=1, shirt=(.12, .36, .40), legs=(.42, .36, .26), mask=('tiger',), top='jester', cap=((.60, .05, .05), (.75, .52, .06)), pouch=(.30, .05, .06)),
    'pawalker2': who(0, .55, .55, .4, 1.67, 'caucasian', 'middleage_caucasian_female', ['joepal_crude_t-shirt_female', 'cortu_jeans_shorts', 'shoes06', 'long01'], dress=family, seed=2, shirt=(.74, .70, .62), legs=(.16, .23, .38), mask=('butterfly', (.10, .28, .62), (.85, .70, .10)), top='ears', ears=((.10, .09, .09), (.62, .25, .28), True), words=[('BEST DAY', 1.30, .19, .055, (.62, .06, .05)), ('EVER', 1.23, .12, .060, (.62, .06, .05))]),
    'pawalker3': who(1, .60, .6, .45, 1.80, 'african', 'middleage_african_male', ['elvs_crude_t-shirt_male', SLACKS, WALK, 'short04'], dress=family, seed=3, shirt=(.72, .30, .05), legs=(.18, .19, .24), mask=('skull',), top='cap', cap=(.10, .16, .38), camera=True, words=[('WONDERLAND', 1.28, .23, .050, (.90, .84, .62))]),
    'pawalker4': who(0, .84, .58, .35, 1.61, 'caucasian', 'old_caucasian_female', ['toigo_shift_dress', FLATS, 'bob01'], dress=family, seed=4, shirt=(.46, .22, .40), more=(Z.flowers((.80, .74, .55), (.62, .10, .16)),), mask=('heart', (.68, .05, .12), (.10, .40, .55)), top='sun', cap=(.64, .54, .34), camera=True),
    'pawalker5': who(1, .56, .82, .4, 1.78, 'caucasian', 'middleage_caucasian_male', ['elvs_crude_t-shirt_male', 'cortu_cargo_pants', 'shoes06', 'short02'], 10000, dress=family, seed=5, shirt=(.30, .42, .16), legs=(.30, .28, .24), mask=('tiger',), top='ears', ears=((.56, .40, .22), (.70, .50, .42)), pouch=(.08, .10, .20), words=[('DAD ON', 1.30, .18, .055, (.88, .84, .72)), ('DUTY', 1.23, .13, .060, (.88, .84, .72))]),
    'pawalker6': who(0, .62, .5, .4, 1.65, 'asian', 'middleage_asian_female', ['joepal_crude_t-shirt_female', 'toigo_harem_pants', FLATS, 'ponytail01'], dress=family, seed=6, shirt=(.60, .12, .24), legs=(.15, .16, .20), mask=('butterfly', (.55, .10, .45), (.90, .85, .70)), top='jester', cap=((.12, .28, .55), (.62, .10, .32))),
    'parunner1': who(1, .46, .3, .55, 1.79, 'caucasian', 'young_caucasian_male', ['male_casualsuit03', 'shoes03', 'short02'], dress=operator, seed=7, vest=RED, legs=(.055, .055, .065), tag='TOBY', boater=.14),
    'parunner2': who(1, .47, .3, .55, 1.76, 'african', 'young_african_male', ['male_casualsuit03', 'shoes03', 'short04'], dress=operator, seed=8, vest=(.08, .22, .46), legs=(.05, .05, .06), tag='MARCUS'),
    'parunner3': who(0, .46, .32, .5, 1.70, 'caucasian', 'young_caucasian_female', ['toigo_basic_tucked_t-shirt', SLACKS, WALK, 'ponytail01'], dress=operator, seed=9, vest=RED, legs=(.055, .055, .065), tag='JUNE', boater=-.20),
    'pastrongman1': who(1, .58, .86, 1, 2.15, 'caucasian', 'middleage_caucasian_male', [BOOTS], 26000, dress=strongman, seed=10),
    'paclown1': who(1, .60, .55, .45, 1.45, 'caucasian', 'middleage_caucasian_male', [], 14000, dress=clown, seed=11, suit=((.62, .06, .05), (.80, .62, .10)), cut='dots', trim=(.10, .28, .52), pom=(.10, .28, .52), eye=(.05, .14, .55), cheek=(.70, .10, .08), wool=(.75, .16, .03), wig='side', shoe=(.60, .42, .04)),
    'paclown2': who(1, .50, .35, .45, 1.50, 'caucasian', 'young_caucasian_male', [], 14000, dress=clown, seed=12, suit=((.10, .32, .16), (.68, .66, .58)), cut='stripes', trim=(.62, .07, .05), pom=(.62, .07, .05), eye=(.05, .35, .12), cheek=(.70, .10, .08), wool=(.08, .36, .12), wig='full', shoe=(.50, .04, .03)),
    'paclown3': who(0, .52, .45, .4, 1.42, 'caucasian', 'middleage_caucasian_female', [], 14000, dress=clown, seed=13, suit=((.34, .10, .44), (.76, .56, .10)), cut='halves', trim=(.76, .70, .58), pom=(.62, .07, .05), eye=(.40, .05, .40), cheek=(.75, .20, .30), wool=(.42, .08, .50), wig='hat', shoe=(.16, .05, .24)),
    'paclown4': who(1, .72, .92, .4, 1.40, 'caucasian', 'old_caucasian_male', [], 14000, dress=clown, seed=14, suit=((.08, .20, .46), (.80, .76, .64)), cut='dots', trim=(.66, .38, .05), pom=(.66, .38, .05), eye=(.62, .04, .03), cheek=(.70, .10, .08), wool=(.08, .18, .52), wig='side', shoe=(.52, .04, .03)),
    'pastilts1': who(1, .66, .25, .45, 1.95, 'caucasian', 'old_caucasian_male', ['toigo_male_suit_3', 'shoes03'], 15000, dress=stilts, seed=15),
    'paknives1': who(1, .52, .35, .65, 1.86, 'caucasian', 'middleage_caucasian_male', ['male_casualsuit03', SLACKS, BOOTS, 'short03'], 12000, dress=knives, seed=16),
    'paballoons1': who(1, .74, .8, .4, 1.76, 'caucasian', 'old_caucasian_male', ['toigo_male_suit_3', 'shoes03'], 11000, dress=balloons, seed=17),
    'pafolded1': who(0, .47, .12, .5, 1.72, 'caucasian', 'young_caucasian_female', ['rehmanpolanski_hair_bun_brown'], 24000, dress=folded, seed=18),
})

if __name__ == '__main__':
    P.main('park')
