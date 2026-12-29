"""The dead people of the shipping docks, level 9: longshoremen, the hands of the fish market, fishmongers, the drowned, and a diver in an old suit.

    blender --background --python art/dockfolk.py [-- dowalker1 ...]

Made and dressed like the dead of the city center, the amusement park and the zoo, see art/citizens.py, art/park.py and art/zoofolk.py.
Writes src/assets/models/dockfolk.glb and people/do*.webp.
"""
import math, os, sys
import numpy as np
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import park as K  # before people, because it fills the list of looks with its own
import people as P
import citizens as Z
import crew as C
from citizens import Dresser, printed, both, vest, BLACK
from people import who
from crew import V, cloud, noise, step
from park import mix, belt, waist, words, grown, BOOTS, SLACKS, WALK

ORANGE, LIME, DENIM, NAVY, WET = (.86, .25, .03), (.62, .74, .05), (.13, .17, .25), (.06, .08, .13), (.13, .17, .155)
BRASS, COPPER, CANVAS = (.42, .29, .11), (.30, .155, .080), (.46, .41, .30)


def torn(d, seed, much=.62):
    """Holes with the dead skin showing through, and blood round them."""
    def how(q, lum, c, r):
        n = cloud(q * V(9, 9, 7), seed + 60); w = step(much, much + .03, n); rim = step(much - .06, much, n); c = mix(c, V(.15, .016, .012) * np.clip(lum, .5, 1.2)[:, None], rim * .85); return mix(c, V(.16, .13, .11) * np.clip(lum, .4, 1.1)[:, None], w), r * (1 - rim) + .4 * rim
    for s in ('wear0', 'wear1'): d.paint(s, how)


def hung_apron(d, color, seed, low=.42, gore=.5):
    """The apron itself, a sheet that hangs from the chest to the shins and swings with both legs."""
    import bpy
    k = d.k; nx, nz = 13, 22; verts = []
    def draw(p, u, v):
        q = np.stack([u * .5, u * 0, 1.36 - v * .95], -1).reshape(-1, 3); b = step(gore, gore + .14, cloud(q * V(13, 13, 5), seed + 3) + .08 * step(.6, 1.1, q[:, 2])); sc = step(.80, .86, noise(q * 170, seed)) * step(.45, .6, cloud(q * 7, seed + 8)); c = mix(p.reshape(-1, 3), V(.17, .015, .011) * (.5 + noise(q * 60, 2))[:, None], b); return mix(c, V(.62, .64, .62), sc * .8).reshape(p.shape)
    cell, strap = d.cell(6, 10, color, .24, draw, .4), d.cell(1, 1, (.06, .06, .055), .6); y0 = [min(d.front(x, z, 'wear0' if z > .98 else 'wear1') for x in (-.11, 0, .11)) for z in np.linspace(1.34, low, nz)]; run = 0
    for j, z in enumerate(np.linspace(1.34, low, nz)):
        wide = .095 + .13 * float(step(1.34, 1.10, z)) + .02 * float(step(.9, low, z)); y = min(y0[max(0, j - 2):j + 3]) - .014; run = min(run, y) if z < 1.12 else y; y = run if z < 1.12 else y
        for i in range(nx): t = i / (nx - 1) * 2 - 1; verts.append(d.real(t * wide, y + abs(t) ** 2.4 * (.085 * float(step(1.34, 1.15, z)) - .055 * float(step(1.0, .85, z))) + .010 * math.sin(t * 7 + 1) * float(step(1.0, low, z)), z))
    me = bpy.data.meshes.new('apron'); me.from_pydata(verts, [], [(j * nx + i, (j + 1) * nx + i, (j + 1) * nx + i + 1, j * nx + i + 1) for j in range(nz - 1) for i in range(nx - 1)]); o = bpy.data.objects.new('apron', me); bpy.context.collection.objects.link(o); d.only(o); d.finish(o, cell, 'pelvis', axes=((1, 0, 0), (0, 0, 1)))
    t = o.modifiers.new('t', 'SOLIDIFY'); t.thickness = .005 * k; bpy.ops.object.modifier_apply(modifier='t')
    o.vertex_groups.clear(); g = {n: o.vertex_groups.new(name=n) for n in ('spine_02', 'spine_01', 'pelvis', 'thigh_l', 'thigh_r', 'calf_l', 'calf_r')}
    for v in o.data.vertices:
        x, _, z = d.fit(np.array(v.co)); up, mid, leg, shin = (float(f) for f in (step(1.10, 1.25, z), step(.98, 1.08, z), step(.92, .72, z), step(.56, .44, z))); left = float(step(-.12, .12, x)); w = {'spine_02': up, 'spine_01': (1 - up) * mid, 'pelvis': (1 - mid) * (1 - leg * .85)}
        for s_, m in (('l', left), ('r', 1 - left)): w[f'thigh_{s_}'] = (1 - mid) * leg * .85 * m * (1 - shin * .5); w[f'calf_{s_}'] = (1 - mid) * leg * .85 * m * shin * .5
        for n, f in w.items():
            if f > .001: g[n].add([v.index], f, 'REPLACE')
    for m in (-1, 1): d.band([d.real(m * .085, d.front(m * .085, 1.34) - .012, 1.335), d.real(m * .09, d.front(m * .09, 1.43) - .01, 1.43), d.real(m * .08, -.01, 1.52), d.real(m * .07, d.front(m * .07, 1.42, back=True) + .01, 1.42)], .022, .004, strap, up=(0, -1, 0))


def rubber_boots(d, color, top=.40):
    def how(q, lum, c, r): w = q[:, 2] < top; return np.where(w[:, None], V(*color) * np.clip(lum, .7, 1.2)[:, None] * (.8 + .4 * cloud(q * 20, 4))[:, None], c), np.where(w, .28, r)
    for s in ('wear0', 'wear1'): d.paint(s, how)
    if 'shoes' in d.by: d.dyed('shoes', color, .28)


def gloved(d, color, rough=.7, frm=.84, push=.004):
    grown(d, lambda q, a, b, arm: arm * step(frm, frm + .03, a), lambda q, a, b, arm: np.full(len(q), push), lambda q, a, b, arm: (np.tile(V(*color), (len(q), 1)), np.full(len(q), rough)), kind=2)


def tube(d, pts, r, cell, bone, sides=8):
    pts = [Vector(p) for p in pts]
    for a, b in zip(pts, pts[1:]): d.shape('tube', (a + b) / 2, (r, r, (b - a).length / d.k / 2 + r * .3), cell, bone, tuple((b - a).normalized().to_track_quat('Z', 'Y').to_euler()), vertices=sides)


def curve(p, n=10):
    """Points along a smooth line through a few places."""
    p = [Vector(v) for v in p]; p = [p[0] * 2 - p[1]] + p + [p[-1] * 2 - p[-2]]; out = []
    for i in range(1, len(p) - 2):
        for j in range(n // (len(p) - 3) + 1): t = j / (n // (len(p) - 3) + 1); out.append(.5 * ((2 * p[i]) + (p[i + 1] - p[i - 1]) * t + (2 * p[i - 1] - 5 * p[i] + 4 * p[i + 1] - p[i + 2]) * t * t + (3 * p[i] - p[i - 1] - 3 * p[i + 1] + p[i + 2]) * t ** 3))
    return out + [p[-2]]


# ------------------------------------------------------------------ dockworkers
def docker(look, *a):
    """Loaded ships until the dead came down the gangway. A hard hat, an orange vest, and a hook in the belt."""
    d = Dresser(look, *a); k = d.k; more = [vest(d, look['vest'])]
    if look.get('back'): more.append(printed(look['back'], 1.30, .25, .055, (.05, .05, .05), back=True))
    d.dyed('wear0', look['shirt'], more=both(*more), filth=.7)
    if 'wear1' in d.by: d.dyed('wear1', look['legs'], filth=.7)
    if 'shoes' in d.by: d.dyed('shoes', (.16, .09, .04), .6)
    torn(d, look['seed'], look.get('torn', .64)); gloved(d, look.get('gloves', (.42, .30, .14)), .9)
    on = 'wear1' if 'wear1' in d.by else 'wear0'; leather, steel, wood, black = d.cell(3, 1, (.10, .055, .025), .5), d.cell(1, 1, (.34, .33, .31), .3), d.cell(1, 1, (.40, .26, .12), .7), d.cell(2, 2, BLACK, .4); belt(d, .98, .010, leather, on); rx, ry, cy = waist(d, .98, on)
    if look.get('hook'):  # a cargo hook with a wooden handle across the top
        x, y = -rx - .022, cy - .03; d.shape('tube', d.real(x, y, .965), (.013, .013, .055), wood, 'pelvis', (math.pi / 2, 0, 0), vertices=10)
        tube(d, [d.real(x, y + .05 * math.sin(t) * (t > .8), z) for t, z in ((0, .96), (.4, .90), (.7, .85))] + [d.real(x, y + .035 - .035 * math.cos(t), .85 - .040 * math.sin(t)) for t in (.6, 1.2, 1.9, 2.6, 3.1)], .0055, steel, 'pelvis', 7)
    if look.get('radio'): d.shape('box', d.real(rx + .018, cy - .02, .985), (.020, .030, .055), black, 'pelvis', bevel=.006); d.shape('tube', d.real(rx + .018, cy - .03, 1.08), (.005, .005, .045), black, 'pelvis', vertices=8)
    if look.get('knit'):  # a watch cap instead of a hard hat
        rib = d.cell(4, 4, look['knit'], .95, lambda p, u, v: p * (.72 + .4 * (np.modf(u * 26)[0] < .5))[..., None]); d.dome(rib, .012, .128, cut=-.12, lean=.04)
        return d.out
    return d.out + (C.hat(look, d.co, k, d.sheet, d.relief, d.J) if look.get('hat') else [])


def marketer(look, *a):
    """Gutted fish on the night shift."""
    d = Dresser(look, *a); d.dyed('wear0', look['shirt'], more=both(*look.get('more', ())) if look.get('more') else None, filth=.5)
    if 'wear1' in d.by: d.dyed('wear1', look['legs'], filth=.6)
    torn(d, look['seed'], .68); hung_apron(d, look['apron'], look['seed']); rubber_boots(d, look['boots']); gloved(d, look['gloves'], .3, .62)
    if look.get('net'): d.dome(d.cell(4, 4, (.60, .62, .64), .8, lambda p, u, v: np.where(((np.modf(u * 14)[0] < .2) | (np.modf(v * 14)[0] < .2))[..., None], p, p * .45)), .014, .122, cut=-.10)
    if look.get('knit'): d.dome(d.cell(4, 4, look['knit'], .95, lambda p, u, v: p * (.72 + .4 * (np.modf(u * 26)[0] < .5))[..., None]), .012, .128, cut=-.12, lean=-.05)
    return d.out


# ------------------------------------------------------------------ the fishmonger
def fishmonger(look, *a):
    """His name is on the stall. Cleavers in a rack across his chest, one in the right hand, and a gaff hook in the left."""
    d = Dresser(look, *a); k = d.k
    d.dyed('wear0', look['shirt'], more=lambda q, lum, c, r: (np.where((np.modf(q[:, 2] * 22 + 9)[0] < .42)[:, None], V(*look['stripe']) * lum[:, None], c), r), filth=.5)
    if 'wear1' in d.by: d.dyed('wear1', look['legs'], filth=.6)
    hung_apron(d, look['apron'], look['seed'], .34, .43); rubber_boots(d, (.05, .06, .05)); gloved(d, look['gloves'], .25, .55)
    steel, dull, wood, leather = d.cell(3, 3, (.42, .42, .40), .22, lambda p, u, v: np.where((cloud(np.stack([u * 5, v * 5, u * 0], -1).reshape(-1, 3), 7).reshape(u.shape) > .55)[..., None], V(.20, .025, .018), p)), d.cell(1, 1, (.30, .29, .27), .35), d.cell(1, 2, (.24, .13, .06), .6), d.cell(4, 1, (.10, .055, .03), .5)
    # The rack: a strap from one shoulder to the other hip with three cleavers pushed through it.
    line = [(.13, 1.46), (.08, 1.36), (.02, 1.25), (-.06, 1.13), (-.13, 1.03)]; d.band([d.real(x, d.front(x, z) - .034, z) for x, z in line], .060, .007, leather, lift=.030, up=(0, -1, 0))
    for x, z in ((.075, 1.345), (.012, 1.235), (-.058, 1.13)):
        y = d.front(x, z) - .056; d.shape('box', d.real(x - .010, y, z - .055), (.036, .003, .060), steel, ('wear0',), (0, .50, 0), bevel=.002); d.shape('tube', d.real(x + .036, y - .002, z + .045), (.012, .010, .045), wood, ('wear0',), (0, .50, 0), vertices=10)
    def held(s):  # a frame in the palm: the way across the fingers is the way a handle lies
        wr, mid, el = Vector(d.J[f'hand_{s}']), Vector(d.J[f'middle_01_{s}']), Vector(d.J[f'lowerarm_{s}']); way = (mid - wr).normalized(); side = way.cross(Vector((1, 0, 0) if s == 'l' else (-1, 0, 0))).normalized(); fwd = Vector((0, -1, 0)); fwd = (fwd - way * fwd.dot(way)).normalized(); return mid + way * .012 * k, way, fwd
    at, way, fwd = held('r'); turn = fwd.to_track_quat('Z', 'X').to_euler(); out = Vector((-.024, 0, 0)) * k
    d.shape('tube', at + fwd * .02 * k, (.014, .012, .085), wood, 'hand_r', tuple(turn), vertices=12); d.shape('box', at + fwd * .195 * k + way * .030 * k, (.004, .062, .095), steel, 'hand_r', tuple(fwd.to_track_quat('Z', 'Y').to_euler()), bevel=.002)
    at, way, fwd = held('l'); d.shape('tube', at + fwd * .01 * k, (.015, .013, .080), wood, 'hand_l', tuple(fwd.to_track_quat('Z', 'X').to_euler()), vertices=12)
    tube(d, [at + fwd * x * k + way * z * k for x, z in curve_flat(((.08, 0), (.17, .0), (.27, -.012), (.335, .010), (.350, .055), (.315, .090), (.270, .078), (.262, .052)))], .0072, dull, 'hand_l', 8)
    if look.get('top') == 'boat':  # the white paper hat of the counter
        d.dome(d.cell(4, 3, (.74, .72, .66), .85, words(look['name'], (.74, .72, .66), (.05, .14, .34), band=(.45, .72))), .008, .105, cut=-.02, crown=lambda c: -.10 * abs(c.x) if c.z > .3 else .02, lean=.10)
    else: d.dome(d.cell(4, 4, look['cap'], .9), .014, .115, brim=lambda t: (.060 * max(0, math.cos(t)) ** 1.4 if math.cos(t) > 0 else 0, .012), lean=-.08)
    return d.out


def curve_flat(p): return [(v.x, v.y) for v in curve([(x, z, 0) for x, z in p], 21)]


# ------------------------------------------------------------------ the drowned
def drowned(look, *a):
    """Weeks under the pier. Swollen tight, the colour of the river, with weed and barnacles where cloth and skin have given up."""
    d = Dresser(look, *a); k = d.k; rnd = np.random.RandomState(look['seed'])
    for s in ('wear0', 'wear1', 'shoes'):
        if s in d.by: d.dyed(s, look['cloth' if s == 'wear0' else 'legs' if s == 'wear1' else 'cloth'], .22, filth=.3)
    torn(d, look['seed'], .54)
    # The belly has blown up like a drum, skin and shirt alike.
    c = V(0, -.03, 1.10)
    for s in ('skin', 'wear0', 'wear1'):
        if s not in d.by: continue
        q = d.fit(d.co[s]); _, _, arm = d.arm(q); v = (q - c) / V(.24, .22, .27); f = np.clip(1 - (v ** 2).sum(1), 0, 1) ** .8 * ~arm; way = q - c - V(0, .10, 0); way[:, 2] *= .5; way /= np.linalg.norm(way, axis=1)[:, None] + 1e-6; new = d.co[s] + way * (f * look.get('belly', .075) * k)[:, None]; m = d.by[s]; inv = m.matrix_world.inverted()
        for p, n in zip(m.data.vertices, new): p.co = inv @ Vector(n.tolist())
        d.co[s] = new.astype(np.float32); d.trees.pop(s, None)
    def dead(q, lum, c, r):
        n, vein = cloud(q * 8, look['seed']), np.abs(np.modf(np.abs(cloud(q * 15, 21) * 6))[0] - .5); base = mix(np.tile(V(.50, .55, .47), (len(q), 1)), V(.25, .34, .28), step(.40, .62, n)); base = mix(base, V(.36, .28, .36), step(.58, .70, cloud(q * 12, 9)) * .6)
        base = base * np.clip(lum, .45, 1.35)[:, None]; base = mix(base, V(.13, .17, .20), step(.055, .015, vein) * .7); base = mix(base, V(.09, .14, .05), step(.62, .74, cloud(q * V(20, 20, 7), 33)) * .75); return base, np.full(len(q), .20)
    d.paint('skin', dead)
    weed, slime, shell, hole = d.cell(2, 5, (.10, .17, .045), .18, lambda p, u, v: p * (.6 + .8 * noise(np.stack([u * 9, v * 3, u * 0], -1).reshape(-1, 3), 3).reshape(u.shape))[..., None]), d.cell(2, 4, (.19, .16, .05), .2), d.cell(2, 2, (.42, .40, .34), .85), d.cell(1, 1, (.05, .045, .04), .9)
    # Weed hangs from the head, over the shoulders and from both arms.
    for i in range(look.get('weed', 9)):
        t = rnd.uniform(-1.9, 1.9) + math.pi * (i % 3 == 0); r = (d.rx / k + .012, d.ry / k + .012); long = rnd.uniform(.16, .40); x, y = math.sin(t), -math.cos(t)
        p = [d.mid + Vector((x * r[0] * f, y * r[1] * f, z)) * k for f, z in ((.35, .093), (.85, .062), (1.05, .0), (1.12, -.06))] + [d.mid + Vector((x * r[0] * 1.25 + rnd.uniform(-.01, .01), y * r[1] * 1.15, -.06 - long * j / 2)) * k for j in (1, 2)]; d.band(p, rnd.uniform(.012, .026), .003, weed if i % 2 else slime, 'head', on='skin', lift=.005, up=(x, y, .2))
    for s, m in (('l', 1), ('r', -1)):
        sh, el, wr = (Vector(d.J[f'{b}_{s}']) for b in ('upperarm', 'lowerarm', 'hand'))
        for j in range(3): at = el.lerp(wr, .12 + j * .33); tip = at + Vector((rnd.uniform(-.02, .02), rnd.uniform(-.03, .03), -rnd.uniform(.12, .26))) * k; d.shape('box', (at + tip) / 2 + Vector((0, 0, -.02 * k)), (.010, .0025, (at - tip).length / k / 2), weed if j % 2 else slime, f'lowerarm_{s}', tuple((at - tip).normalized().to_track_quat('Z', 'Y').to_euler()))
        d.band([sh.lerp(el, .1) + Vector((0, -.05, .05)) * k, d.real(m * .10, d.front(m * .1, 1.42) - .01, 1.42), d.real(m * .05, d.front(m * .05, 1.24) - .01, 1.24), d.real(m * .08, d.front(m * .08, 1.05) - .01, 1.05)], .030, .004, slime if m > 0 else weed, up=(0, -1, 0))
    # Barnacles in clumps.
    for x, z, back in ((-.09, 1.36, False), (.11, 1.16, False), (.02, 1.38, True), (-.10, 1.20, True)):
        for _ in range(7):
            u, w, b = x + rnd.normal() * .026, z + rnd.normal() * .026, rnd.uniform(.007, .014); y = d.front(u, w, back=back); s = 1 if back else -1; at = d.real(u, y + s * b * .3, w); d.shape('cone', at, (b, b, b * .7), shell, ('wear0', 'skin'), (-s * math.pi / 2 * -1 * -1, 0, 0), vertices=8, radius2=.45); d.shape('tube', d.real(u, y + s * b * .92, w), (b * .36, b * .36, .001), hole, ('wear0', 'skin'), (math.pi / 2, 0, 0), vertices=6)
    if look.get('life'):  # it did not help
        foam, web = d.cell(4, 4, (.62, .20, .05), .7), d.cell(2, 1, (.10, .10, .10), .8)
        for m in (-1, 1): y = d.front(m * .085, 1.30); d.shape('box', d.real(m * .088, y - .030, 1.27), (.066, .036, .155), foam, ('wear0',), bevel=.022); d.shape('box', d.real(m * .088, d.front(m * .085, 1.32, back=True) + .026, 1.30), (.070, .030, .13), foam, ('wear0',), bevel=.02)
        d.shape('ring', d.real(0, float(d.fit(d.J['neck_01'])[1]), 1.475), (1.15 * k, 1.05 * k, 1.3 * k), foam, 'spine_03', major_radius=.095, minor_radius=.032, major_segments=24, minor_segments=10); belt(d, 1.17, .008, web, 'wear0', 3)
    return d.out


# ------------------------------------------------------------------ the diver
def diver(look, *a):
    """The old dress of a deep sea diver: a copper helmet with barred windows, a breastplate, canvas gone stiff with salt, lead at the belt and on the feet, and the hose that still trails behind."""
    d = Dresser(look, *a); k = d.k
    def canvas(q, lum, c, r):
        a_, b_, arm = d.arm(q); z = q[:, 2]; weave = .84 + .28 * noise(q * 240, 4); fold = .72 + .42 * noise(q * V(15, 15, 26), 6); base = V(*CANVAS) * (weave * fold * np.clip(lum, .6, 1.2))[:, None]
        base = mix(base, V(.11, .10, .065), step(.44, .66, cloud(q * V(7, 7, 4), 12)) * .8); base = mix(base, V(.24, .10, .035), step(.52, .66, cloud(q * V(16, 16, 3), 19)) * .65); base = mix(base, V(.05, .08, .035), step(.8, .2, z + (cloud(q * 9, 5) - .5) * .8) * .55); base = mix(base, V(.14, .014, .010), step(.58, .66, cloud(q * V(9, 9, 5), 44)) * .85)
        pad = ~arm & (q[:, 1] < .03) & (np.abs(z - .53) < .085); seam = pad & (np.abs(np.abs(z - .53) - .080) < .006); base = np.where(pad[:, None], base * .72, base); return np.where(seam[:, None], V(.05, .04, .03), base), np.full(len(q), .72)
    for s in ('wear0', 'wear1'):
        if s in d.by: d.dyed(s, CANVAS, .8); d.paint(s, canvas)
    # Far too big for whoever is in it: it hangs in folds, and the sleeves are of the same cloth.
    q = d.fit(d.co['wear0']); m = d.by['wear0']; nor = np.array([m.matrix_world.to_3x3() @ v.normal for v in m.data.vertices], np.float32); sag = np.where(np.abs(q[:, 2] - 1.0) < .06, 0, 1) * (.018 + .014 * np.sin(q[:, 2] * 62 + q[:, 0] * 9 + 3 * noise(q * 6, 2)) + .010 * step(.7, .2, q[:, 2])) * step(.10, .20, q[:, 2]); new = d.co['wear0'] + nor * (sag * k)[:, None]; inv = m.matrix_world.inverted()
    for p, n in zip(m.data.vertices, new): p.co = inv @ Vector(n.tolist())
    d.co['wear0'] = new.astype(np.float32); d.trees.pop('wear0', None)
    grown(d, lambda q, a, b, arm: np.maximum(arm * step(.96, .93, a) * step(-.1, .05, b), 0), lambda q, a, b, arm: .026 + .012 * np.sin(np.where(a > 0, a, b) * 34) - .018 * step(.75, .92, a), lambda q, a, b, arm: canvas(q, np.ones(len(q)), np.zeros((len(q), 3), np.float32), np.ones(len(q))))
    gloved(d, (.10, .092, .080), .45, .86, .013)
    def metal(color, pit): return lambda p, u, v: np.where((cloud(np.stack([u * 6, v * 6, u * 0], -1).reshape(-1, 3), pit).reshape(u.shape) > .66)[..., None], V(.13, .22, .18), V(*color)) * (.62 + .6 * noise(np.stack([u * 22, v * 22, u * 0], -1).reshape(-1, 3), pit + 1).reshape(u.shape))[..., None]
    copper, brass, lead, leather, glass, rubber = d.cell(5, 5, COPPER, .32, metal(COPPER, 3), .3), d.cell(3, 3, BRASS, .28, metal(BRASS, 8), .25), d.cell(2, 2, (.15, .15, .155), .6), d.cell(4, 1, (.13, .065, .03), .55), d.cell(2, 2, (.030, .048, .046), .06, dirt=.15), d.cell(2, 2, (.040, .038, .036), .4)
    # The helmet, a ball big enough to turn a head in.
    R = .165; at = d.mid + Vector((0, -.008, -.002)) * k; d.shape('ball', at, (R, R, R * 1.03), copper, 'head', segments=26, ring_count=16)
    def on_ball(yaw, pitch, r=R): return Vector((math.sin(yaw) * math.cos(pitch), -math.cos(yaw) * math.cos(pitch), math.sin(pitch))), at + Vector((math.sin(yaw) * math.cos(pitch), -math.cos(yaw) * math.cos(pitch), math.sin(pitch))) * r * k
    def window(yaw, pitch, w, front=False):
        way, p = on_ball(yaw, pitch); q = way.to_track_quat('Z', 'Y'); e = tuple(q.to_euler()); X, Y = q @ Vector((1, 0, 0)), q @ Vector((0, 1, 0)); deep = R - math.sqrt(R * R - w * w)
        d.shape('tube', p - way * deep * .5 * k, (w * 1.10, w * 1.10, deep * .5 + .016), brass, 'head', e, vertices=20); d.shape('tube', p + way * .0165 * k, (w * .86, w * .86, .003), glass, 'head', e, vertices=18); d.shape('ring', p + way * .017 * k, (k, k, k), brass, 'head', e, major_radius=w * .97, minor_radius=.009, major_segments=20, minor_segments=5)
        for i in range(8 if front else 6): t = i / (8 if front else 6) * math.tau + .3; d.shape('tube', p + (X * math.cos(t) + Y * math.sin(t)) * w * 1.0 * k + way * .024 * k, (.007, .007, .006), brass, 'head', e, vertices=6)
        rod = lambda pts, r=.0042: tube(d, [p + (X * x + Y * y) * w * k + way * (.030 + h) * k for x, y, h in pts], r, brass, 'head', 5)
        if front:  # crossed wires that make a heart over a diamond
            for m in (-1, 1): rod([(m * .02, -.96, 0), (m * .40, -.52, .012), (m * .74, -.02, .016), (m * .72, .42, .015), (m * .42, .62, .015), (m * .12, .44, .016), (0, .18, .017)]); rod([(m * .0, .18, .017), (m * .34, -.16, .017), (0, -.52, .015)])
            rod([(0, .18, .017), (0, .96, 0)]); rod([(-.96, .06, 0), (-.73, .06, .015)]); rod([(.73, .06, .015), (.96, .06, 0)])
        else:
            for x in (-.42, 0, .42): h = math.sqrt(1 - x * x) * .95; rod([(x, -h, 0), (x, -h * .5, .010), (x, h * .5, .010), (x, h, 0)]); rod([(-h, x, 0), (-h * .5, x, .013), (h * .5, x, .013), (h, x, 0)], .0036)
    window(0, -.04, .072, True); window(1.45, 0, .056); window(-1.45, 0, .056); window(0, 1.02, .050)
    # Valves and the elbows where the hoses go in, behind, and a spitcock beside the front window.
    for m in (-1, 1):
        way, p = on_ball(m * 2.45, .18); e = tuple(way.to_track_quat('Z', 'Y').to_euler()); d.shape('tube', p + way * .012 * k, (.026, .026, .026), brass, 'head', e, vertices=14, bevel=.003); d.shape('tube', p + way * .042 * k, (.019, .019, .014), brass, 'head', e, vertices=6)
        hip = d.real(m * .19, .10, .98); path = curve([p + way * .05 * k, p + (way * .12 + Vector((0, .02, -.05))) * k, d.real(m * .20, .24, 1.36), d.real(m * .23, .20, 1.14), hip], 16); cut = next((i for i, v in enumerate(path) if v.z < d.J['neck_01'][2]), len(path) - 1); tube(d, path[:cut + 1], .0165, rubber, 'spine_03', 7); tube(d, path[cut:], .0165, rubber, 'spine_02', 7)
        way, p = on_ball(m * .86, -.42); e = tuple(way.to_track_quat('Z', 'Y').to_euler()); d.shape('tube', p + way * .010 * k, (.013, .013, .016), brass, 'head', e, vertices=10); d.shape('box', p + way * .028 * k, (.020, .005, .006), brass, 'head', e, bevel=.002)
    # A cut end of hose that drags from the back of the belt.
    tube(d, curve([d.real(.08, .17, .98), d.real(.10, .24, .86), d.real(.12, .22, .62), d.real(.10, .20, .46)], 10), .0165, rubber, 'pelvis', 7)
    # The breastplate: a collar that slopes out over the shoulders, a rim held by wing nuts, and the ring the helmet turns in.
    neck = d.fit(d.J['neck_01']); cy = float(neck[1]) - .012; n, rows = 32, ((.135, .125, 1.560), (.150, .140, 1.535), (.205, .165, 1.500), (.250, .190, 1.445), (.258, .204, 1.375), (.250, .206, 1.320)); verts = []
    import bpy
    for rx, ry, z in rows:
        for i in range(n): t = i / n * math.tau; c, s = math.cos(t), math.sin(t); drop = .055 * (abs(s) ** 3) * (z < 1.5) * -1; verts.append(d.real(s * rx, cy - c * ry, z - drop * (1.52 - z) / .15))
    me = bpy.data.meshes.new('plate'); me.from_pydata(verts, [], [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for j in range(len(rows) - 1) for i in range(n)]); o = bpy.data.objects.new('plate', me); bpy.context.collection.objects.link(o); d.only(o); t = o.modifiers.new('t', 'SOLIDIFY'); t.thickness = .007 * k; bpy.ops.object.modifier_apply(modifier='t'); d.finish(o, copper, 'spine_03')
    d.shape('ring', d.real(0, cy, 1.560), (1.42 * k, 1.34 * k, 1.5 * k), brass, 'spine_03', major_radius=.1, minor_radius=.011, major_segments=26, minor_segments=6)
    for i in range(12):
        v = Vector(verts[4 * n + round((i + .5) / 12 * n) % n]); out = Vector((v.x, v.y - cy * k, 0)).normalized(); e = tuple(out.to_track_quat('Z', 'Y').to_euler()); d.shape('tube', v + out * .010 * k, (.010, .010, .010), brass, 'spine_03', e, vertices=8); d.shape('box', v + out * .022 * k, (.019, .005, .006), brass, 'spine_03', e, bevel=.002)
    # The belt, with lead in pouches all round, held up by straps.
    rx, ry, by = waist(d, 1.0, 'wear0'); belt(d, 1.0, .013, leather, 'wear0', 4.2)
    for i in range(9):
        t = (i - 4) * .56; s, c = math.sin(t), math.cos(t); p = d.real(s * (rx + .032), by - c * (ry + .032), .975); d.shape('box', p, (.040, .028, .055), leather if i % 2 else lead, 'pelvis', (0, 0, t), bevel=.008); d.shape('box', p + Vector((s * .029, -c * .029, .018)) * k, (.030, .003, .010), brass, 'pelvis', (0, 0, t), bevel=.002)
    for m in (-1, 1): d.band([d.real(m * .10, d.front(m * .1, 1.33) - .01, 1.34), d.real(m * .105, d.front(m * .1, 1.2) - .01, 1.2), d.real(m * .11, d.front(m * .11, 1.03) - .01, 1.03)], .036, .006, leather, up=(0, -1, 0))
    # Boots with soles of lead and brass over the toes.
    for s, m in (('l', 1), ('r', -1)):
        an = d.fit(d.J[f'foot_{s}']); x, y = float(an[0]), float(an[1]); d.shape('box', d.real(x + m * .008, y - .070, .020), (.060, .150, .020), lead, f'foot_{s}', (0, 0, m * .10), bevel=.008); d.shape('ball', d.real(x + m * .022, y - .165, .052), (.056, .062, .040), brass, f'foot_{s}', segments=16, ring_count=10)
        for z in (.075, .125): d.shape('ring', d.real(x, y - .004 - (.1 - z) * .3, z + .02), (k, 1.18 * k, 1.8 * k), leather, f'foot_{s}', major_radius=.062, minor_radius=.007, major_segments=20, minor_segments=6)
    return d.out


SUIT = 'male_worksuit01'
P.LOOKS.clear()
P.LOOKS.update({
    'dowalker1': who(1, .60, .60, .6, 1.80, 'caucasian', 'middleage_caucasian_male', ['elvs_crude_t-shirt_male', 'cortu_cargo_pants', BOOTS], dress=docker, seed=1, shirt=(.20, .22, .26), legs=DENIM, vest=ORANGE, back='PIER 9', hat=(.80, .78, .72), lean=.08, hook=True),
    'dowalker2': who(1, .52, .48, .65, 1.83, 'african', 'middleage_african_male', [SUIT, BOOTS], dress=docker, seed=2, shirt=(.10, .14, .22), vest=ORANGE, back='CARGO', hat=(.80, .52, .04), lean=-.06, radio=True, torn=.66),
    'dowalker3': who(1, .74, .72, .45, 1.74, 'caucasian', 'old_caucasian_male', ['namuhekam_male_polo_shirt', 'cortu_cargo_pants', BOOTS], dress=docker, seed=3, shirt=(.30, .12, .07), legs=(.24, .20, .14), vest=ORANGE, knit=(.05, .07, .11), hook=True, gloves=(.10, .10, .10)),
    'dowalker4': who(0, .50, .45, .5, 1.69, 'caucasian', 'middleage_caucasian_female', ['joepal_crude_t-shirt_female', 'cortu_cargo_pants', BOOTS, 'ponytail01'], dress=docker, seed=4, shirt=(.36, .36, .33), legs=NAVY, vest=LIME, back='TALLY', hat=(.12, .24, .48), lean=.05, radio=True),
    'dowalker5': who(1, .58, .66, .5, 1.77, 'asian', 'middleage_asian_male', ['elvs_crude_t-shirt_male', 'cortu_cargo_pants', BOOTS], dress=marketer, seed=5, shirt=(.50, .50, .46), legs=NAVY, apron=(.62, .60, .50), boots=(.07, .09, .06), gloves=(.56, .22, .04), knit=(.26, .06, .05)),
    'dowalker6': who(0, .66, .68, .4, 1.63, 'caucasian', 'old_caucasian_female', ['joepal_crude_t-shirt_female', 'cortu_cargo_pants', BOOTS, 'bob01'], dress=marketer, seed=6, shirt=(.24, .32, .36), legs=(.14, .14, .16), apron=(.62, .42, .07), boots=(.52, .36, .05), gloves=(.10, .22, .34), net=True),
    'dorunner1': who(1, .47, .34, .65, 1.80, 'caucasian', 'young_caucasian_male', [SUIT, BOOTS], dress=docker, seed=7, shirt=(.42, .15, .04), vest=LIME, hat=(.74, .25, .04), lean=-.12, torn=.62),
    'dorunner2': who(0, .48, .32, .55, 1.72, 'african', 'young_african_female', ['joepal_crude_t-shirt_female', 'cortu_cargo_pants', BOOTS, 'short04'], dress=docker, seed=8, shirt=(.16, .20, .24), legs=(.20, .19, .16), vest=ORANGE, back='CREW'),
    'dobrute1': who(1, .56, .84, .98, 2.08, 'caucasian', 'middleage_caucasian_male', [SUIT, BOOTS], 13000, dress=docker, seed=9, shirt=(.12, .15, .20), vest=ORANGE, back='STEVEDORE', hat=(.80, .52, .04), lean=.07, hook=True),
    'dobrute2': who(1, .60, .88, .95, 2.04, 'african', 'middleage_african_male', ['elvs_crude_t-shirt_male', 'cortu_cargo_pants', BOOTS], 13000, dress=docker, seed=10, shirt=(.34, .33, .30), legs=(.17, .15, .12), vest=ORANGE, knit=(.12, .11, .10), radio=True),
    'dofishmonger1': who(1, .68, .90, .70, 1.88, 'caucasian', 'middleage_caucasian_male', ['elvs_crude_t-shirt_male', 'cortu_cargo_pants', BOOTS], 14000, dress=fishmonger, seed=11, shirt=(.60, .58, .52), stripe=(.06, .12, .26), legs=(.10, .11, .13), apron=(.66, .64, .56), gloves=(.52, .16, .03), top='boat', name="SAL'S"),
    'dodrowned1': who(1, .62, .92, .35, 1.78, 'caucasian', 'middleage_caucasian_male', ['elvs_crude_t-shirt_male', 'cortu_cargo_pants', BOOTS], 12000, dress=drowned, seed=12, cloth=WET, legs=(.12, .13, .15), belly=.09),
    'dodrowned2': who(0, .58, .90, .35, 1.66, 'caucasian', 'middleage_caucasian_female', ['joepal_crude_t-shirt_female', 'cortu_jeans_shorts', 'long01'], 12000, dress=drowned, seed=13, cloth=(.24, .12, .11), legs=(.11, .15, .22), belly=.07, weed=12),
    'dodrowned3': who(1, .72, .86, .4, 1.82, 'caucasian', 'old_caucasian_male', [SUIT, BOOTS], 12000, dress=drowned, seed=14, cloth=(.21, .19, .13), life=True, belly=.07),
    'dodiver1': who(1, .60, .82, .85, 2.02, 'caucasian', 'old_caucasian_male', [SUIT, BOOTS], 15000, dress=diver, seed=15),
})

if __name__ == '__main__':
    P.main('dockfolk')
