"""Turns scanned drums and a gas bottle (art/fetch.py gets them) into what src/data/props.ts lets explode, and the shells left over.

    blender --background --python art/explosives.py

Writes src/assets/models/explosives.glb and the pictures its models share, explosives/NN.webp and explosives/NN-r.webp. It takes seconds.
"""
import math, os, random, sys
import bmesh, bpy, numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True
from scans import at, cells, export, model, piece


def grey(p, bright):
    """Takes the colour out of a piece's paint, so that a tint can give it another. The dirt and scratches stay."""
    for m in p['parts']:
        for mat in m.materials:
            c = cells[mat.name]['color']; light = c[..., :3] @ np.array((.35, .45, .2), np.float32)
            c[..., :3] = np.clip(light / max(.05, float(np.median(light))) * bright, 0, 1)[..., None]
    return p


def grime(p, seed):
    """Dark blotches and fine specks where paint has worn off."""
    rnd = np.random.default_rng(seed)
    for m in p['parts']:
        for mat in m.materials:
            c = cells[mat.name]; n = c['size']; noise, at = np.zeros((n, n), np.float32), np.linspace(0, 1, n, endpoint=False)
            for cells_across, share in ((6, .4), (15, .3), (40, .2), (110, .1)):
                grid = rnd.random((cells_across + 1,) * 2).astype(np.float32); i = (at * cells_across).astype(int); f = at * cells_across - i; f = f * f * (3 - 2 * f)
                rows = grid[i] * (1 - f)[:, None] + grid[i + 1] * f[:, None]
                noise += share * (rows[:, i] * (1 - f) + rows[:, i + 1] * f)
            worn = np.clip((noise - .55) * 14, 0, 1)
            c['color'][..., :3] *= (1 - .78 * worn - .35 * np.clip((noise - .42) * 4, 0, 1) * (1 - worn))[..., None]
    return p


def ripped(p, base, petals, seed):
    """The same drum or tank after it went off: the lid gone and the wall torn into strips that curl outward above `base`, a share of its height."""
    rnd, tall, wide, parts = random.Random(seed), float(p['size'][2]), float(p['size'][0]) / 2, []
    z0, seams = base * tall, sorted(math.tau * (i + rnd.uniform(-.28, .28)) / petals for i in range(petals))
    curl, drop = [rnd.uniform(.7, 2.3) for _ in seams], [rnd.uniform(-.1, .12) * tall for _ in seams]
    petal = lambda co: (sum(math.atan2(co.y, co.x) % math.tau >= a for a in seams) - 1) % petals
    for source in p['parts']:
        m = source.copy()
        if 'custom_normal' in m.attributes: m.attributes.remove(m.attributes['custom_normal'])
        b = bmesh.new(); b.from_mesh(m)
        bmesh.ops.remove_doubles(b, verts=b.verts, dist=.0008)
        cut = lambda co, no: bmesh.ops.bisect_plane(b, geom=b.verts[:] + b.edges[:] + b.faces[:], dist=.0005, plane_co=co, plane_no=no)
        for i in range(7): cut((0, 0, z0 + (tall - z0) * i / 7), (0, 0, 1))
        for a in seams: cut((0, 0, 0), (math.sin(a), -math.cos(a), 0))
        # The lid, and whatever stood on it.
        gone = [f for f in b.faces if (c := f.calc_center_median()).z > z0 and (math.hypot(c.x, c.y) < wide * .8 or (c.z > tall * .8 and abs(f.normal.z) > .8))]
        bmesh.ops.delete(b, geom=gone, context='FACES')
        torn = [e for e in b.edges if min(v.co.z for v in e.verts) > z0 - .002 and any(all(abs(v.co.x * math.sin(a) - v.co.y * math.cos(a)) < .002 and v.co.x * math.cos(a) + v.co.y * math.sin(a) > 0 for v in e.verts) for a in seams)]
        bmesh.ops.split_edges(b, edges=torn)
        moved = {}
        for v in b.verts:
            c, h = v.co, v.co.z - z0
            if not v.link_faces: continue
            dent = 1 + .07 * math.sin(math.atan2(c.y, c.x) * 3 + seed) * math.sin(c.z / tall * 5) + rnd.uniform(-.012, .012)
            x, y, z = c.x * dent, c.y * dent, c.z
            if h > .001:
                k = petal(v.link_faces[0].calc_center_median()); t = h / (tall - z0); a = curl[k] * t; r = math.hypot(x, y) or .01
                # A strip bends evenly, so it follows part of a circle.
                bend = curl[k] / (tall - z0); out, up = (1 - math.cos(a)) / bend, math.sin(a) / bend
                x, y, z = x / r * (r + out), y / r * (r + out), z0 + up + drop[k] * t * t
            moved[v] = (x, y, z)
        for v, co in moved.items(): v.co = co
        b.to_mesh(m); b.free()
        o = bpy.data.objects.new('r', m); bpy.context.collection.objects.link(o)
        d = o.modifiers.new('s', 'SOLIDIFY'); d.thickness = .014; d.offset = -1
        for x in bpy.context.selected_objects: x.select_set(False)
        bpy.context.view_layer.objects.active = o; o.select_set(True); bpy.ops.object.modifier_apply(modifier='s')
        m = o.data; bpy.data.objects.remove(o)
        m.shade_smooth(); m.set_sharp_from_angle(angle=.6)
        parts.append(m)
    return dict(parts=parts, size=p['size'])


def explosives():
    """What src/data/props.ts lets explode, and the shells left over."""
    barrel = piece('Barrel_01', tris=1300)
    model('barrel1', at(barrel, scale=1.1)); model('wreck.barrel', at(ripped(barrel, .42, 6, 3), scale=1.1, tint=(.05, .09, .085)))
    tank = grey(piece('propane_tank', tris=2200), .8)
    model('propane1', at(tank, scale=1.6, tint=(.86, .84, .78))); model('wreck.propane', at(ripped(tank, .34, 5, 8), scale=1.6, tint=(.13, .115, .1)))
    drum = grime(grey(piece('barrel_03', tris=1400), .85), 4)
    for m in drum['parts']:
        # Edges for the stripe to end on.
        b = bmesh.new(); b.from_mesh(m)
        for z in (.36, .57): bmesh.ops.bisect_plane(b, geom=b.verts[:] + b.edges[:] + b.faces[:], dist=.0005, plane_co=(0, 0, z), plane_no=(0, 0, 1))
        b.to_mesh(m); b.free()
    model('fueldrum1', at(drum, scale=(1.08, 1.08, 1.1), tint=lambda x, y, z: (.05, .05, .05) if .396 < z < .627 else (.95, .5, .04)))
    model('wreck.fueldrum', at(ripped(drum, .3, 7, 5), scale=(1.08, 1.08, 1.1), tint=(.085, .07, .06)))


if __name__ == '__main__':
    bpy.ops.wm.read_factory_settings(use_empty=True)
    explosives()
    export('explosives')
