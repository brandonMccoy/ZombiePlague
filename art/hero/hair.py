"""The hero's hair: short and spiky over the forehead, swept back over the ears, long behind, down to the collar.

    blender --background --python art/hero/hair.py

Locks grow from the scalp of body.blend along a comb direction, lie on the head and on those below them, and fall on the shoulders. Each is
a ribbon that carries one of TILES pictures of a lock (see paint.py). Writes art/library/hero/hair.blend with uv `fabric`: tile + across, along.
The colour attribute `Shade` is how much light reaches the hair there.
"""
import math, os, sys
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
from cloth import LIB, step, told

TILES = 8
V = Vector
R = np.random.default_rng(11)
SOURCE = V((0, -.118, 1.790))   # the hair of the top parts here, just behind the forehead


def in_hair(p):
    """Whether hair grows at this spot of the head."""
    x, y, z = abs(p.x), p.y, p.z
    if z > 1.715: return y > -.138 - .10 * (x < .0) + .0 * x + max(0, (1.742 - z)) * 1.3 + (x > .035) * (x - .035) * .55
    if z > 1.668: return y > -.092 + (1.715 - z) * .25
    if z > 1.60: return y > (.008 if x > .05 else -.03)
    return z > 1.572 and y > .004 and x < .045


def comb(p, n, back):
    """Which way hair lies at a spot of the head."""
    d = p - SOURCE; d = d - n * d.dot(n)
    top = float(step(1.70, 1.765, p.z)); side = float(step(.03, .07, abs(p.x))) * (1 - top)
    flow = d.normalized() * (.55 + .6 * top) + V((0, 1, 0)) * (.35 + 1.25 * side) + V((0, 0, -1)) * (.25 + .25 * side + 1.1 * back)
    if p.y < -.112 and p.z > 1.70: flow = d.normalized() * .5 + V((.5 * np.sign(p.x) * min(1, abs(p.x) / .03), -.20, -1.0))
    # Over the ears it is swept straight back, and leaves their lower half free.
    if abs(p.x) > .055 and -.075 < p.y < .012 and p.z < 1.70: flow = V((0, 1, .25 if p.z < 1.668 else 0 if p.z < 1.676 else -.35))
    # Behind them it falls down the sides of the neck.
    if abs(p.x) > .040 and .012 <= p.y < .055 and p.z < 1.735: flow = V((np.sign(p.x) * .10, .35 - 4 * (p.y - .012), -1))
    return (flow - n * flow.dot(n)).normalized()


def main():
    bpy.ops.wm.open_mainfile(filepath=os.path.join(LIB, 'body.blend'))
    me = bpy.data.objects['body'].data; co = [v.co.copy() for v in me.vertices]
    head = [p for p in me.polygons if p.center.z > 1.54]
    # The ears lie flat under the hair, and only their upper half is covered.
    bald = [V((math.copysign(min(abs(c.x), .0775 if c.z > 1.662 else .070), c.x), c.y, c.z)) if 1.595 < c.z < 1.71 and c.y > -.075 else c for c in co]
    skull = BVHTree.FromPolygons(bald, [p.vertices for p in head])
    with bpy.data.libraries.load(os.path.join(LIB, 'shirt.blend')) as (had, get): get.objects = ['shirt']
    low = BVHTree.FromPolygons([v.co for v in get.objects[0].data.vertices], [p.vertices for p in get.objects[0].data.polygons])
    # Roots, evenly over the scalp.
    faces = [p for p in head if in_hair(p.center) and p.normal.dot(p.center - V((0, -.05, 1.68))) > 0]; area = np.array([p.area for p in faces]); told('scalp', len(faces), round(area.sum(), 4))
    roots = []
    for k in range(15000):
        p = faces[R.choice(len(faces), p=area / area.sum())]; w = R.dirichlet((1, 1, 1, 1)[:len(p.vertices)]); q = sum((co[i] * float(a) for i, a in zip(p.vertices, w)), V())
        if in_hair(q) and all((q - r[0]).length > .0060 for r in roots): roots.append((q, p.normal.copy()))
    # Those lower down are covered by those above, so they lie closer.
    roots.sort(key=lambda r: r[0].z + (r[0].y < -.10) * .02); told('locks', len(roots))
    vs, fs, uv, shade = [], [], [], []
    def lock(root, n, long, lift, width, tile, wild, flare, thin=False):
        count = max(5, min(11, int(long / .018))); ds = long / count; p = root + n * .001; d = comb(p, n, 0); d = (d + n * (.9 if root.z > 1.74 else .35) * min(1, lift / .012) + V(R.normal(0, wild, 3))).normalized(); line = [(p.copy(), n.copy())]
        phase, sway = R.uniform(0, math.tau), R.uniform(.08, .22)
        for i in range(count):
            t = (i + 1) / count; p = p + d * ds; hit, no, _, far = skull.find_nearest(p); out = (p - hit).dot(no); under = p.z < (1.672 if root.z > 1.64 else 1.60) and p.y > (.0 if root.z > 1.64 else -.03)
            if under:
                # Below the ears it hangs from the width of the head and does not follow the neck.
                a, b = np.interp(p.z, (1.485, 1.52, 1.575, 1.64, 1.68), (.160, .134, .109, .098, .089)), np.interp(p.z, (1.485, 1.52, 1.575, 1.64, 1.68), (.160, .130, .094, .094, .092)); e = math.hypot(p.x / a, (p.y + .035) / b); no = V((p.x / a / a, (p.y + .035) / b / b, 0)).normalized()
                if root.z > 1.64: hit = V((p.x / max(e, .01), (p.y + .035) / max(e, .01) - .035, p.z)); out = (p - hit).dot(no)
            goal = comb(p, no, float(step(.0, .05, p.y)) * float(step(1.76, 1.66, p.z))) if not under else (V((0, 0, -1)) + no * (.05 + .75 * float(step(1.545, 1.505, p.z))) + V((np.sign(p.x) * min(1, abs(p.x) / .03) * (.04 + .38 * float(step(1.66, 1.60, p.z)) + .55 * float(step(1.56, 1.51, p.z))), 0, 0))).normalized()
            # It falls in waves, and neighbors wave together.
            if under: turn = math.atan2(p.x, p.y + .035); goal = goal + no * math.sin((1.655 - p.z) * 105 + 1.1 * math.sin(turn * 3) + phase * .18) * .85 + no.cross(goal) * math.sin((1.655 - p.z) * 80 + turn * 5 + phase * .25) * .75
            goal = goal + no.cross(goal) * math.sin(phase + t * 7) * sway * (1.6 if under else 1) + no * flare * max(0, t - .72) * (5 if under or root.z > 1.72 else 1)
            d = (d * .5 + goal.normalized() * .5).normalized()
            want = lift * min(1, .35 + t * 2.2) * (1 if not under else 1.0)
            if out < want and (hit.z > 1.56 or under and root.z > 1.64): p = p + (no if under else (p - hit).normalized() if out > .002 else no) * (want - out) * .8
            if out > want * 1.5 and not under and flare < .5: p = p - no * (out - want * 1.5) * .45
            if p.z < 1.56:
                a, b, _, far = low.find_nearest(p); g = (p - a).dot(b)
                if g < .006 + lift * .5: p = p + b * (.006 + lift * .5 - g)
            line.append((p.copy(), no.copy()))
        roll = R.uniform(-.45, .45); base = len(vs); m = len(line)
        for i, (q, no) in enumerate(line):
            t = i / (m - 1); go = (line[min(i + 1, m - 1)][0] - line[max(i - 1, 0)][0]).normalized(); side = go.cross(no).normalized(); up = side.cross(go); side = side * math.cos(roll) + up * math.sin(roll)
            w = width * (.55 + .45 * min(1, t * 4)) * (1 - .45 * t ** 3)
            for c, x in enumerate((-1, 0, 1)):
                vs.append(q + side * x * w / 2 - up * abs(x) * w * .16); uv.append((tile + .02 + .96 * c / 2, 1 - t)); deep = min(1, lift / .017)
                shade.append(min(1, (.52 + .48 * deep) * (.70 + .30 * min(1, t * 3)) * (.90 + .1 * float(step(1.55, 1.64, q.z)))))
        for i in range(m - 1): a = base + i * 3; fs.extend([(a, a + 1, a + 4, a + 3), (a + 1, a + 2, a + 5, a + 4)])
    for k, (q, n) in enumerate(roots):
        x, y, z = abs(q.x), q.y, q.z; far = R.uniform(.86, 1.12); tile = int(R.integers(0, TILES - 2))
        if y < -.108 and z > 1.70: long, lift, flare, wild = R.uniform(.050, .086), R.uniform(.007, .014), .1, .20        # the fringe
        elif z > 1.755: long, lift, flare, wild = R.uniform(.075, .115), R.uniform(.012, .021), .1, .14                    # the top
        elif x > .045 and y < .012 and z > 1.66: long, lift, flare, wild = max(.05, .012 - y) + R.uniform(.02, .20) * float(step(-.09, -.03, y)), R.uniform(.007, .014), .0, .04         # over the ears
        elif z > 1.69: long, lift, flare, wild = R.uniform(.11, .180), R.uniform(.012, .025), R.uniform(.1, .6), .09                      # the back of the head
        else: long, lift, flare, wild = (z - 1.522) * R.uniform(.86, 1.14) + .012, R.uniform(.006, .022), R.uniform(.4, 1.3), .07  # down to the collar
        lock(q, n, long * far, lift, R.uniform(.008, .0145), tile, wild, flare)
        # A close layer below, so that no skin shows.
        if k % 2 == 0: lock(q, n, long * .75, .0035, .024, int(R.integers(0, 3)), .03, .0)
    # Loose thin ones on top, and those that hang over the forehead.
    loose = [r for r in roots if r[0].z > 1.752]
    for i in R.choice(len(loose), 60, replace=False): q, n = loose[i]; lock(q, n, R.uniform(.05, .10), R.uniform(.018, .026), .010, TILES - 1 - int(R.integers(0, 2)), .28, .5)
    front = [r for r in roots if r[0].y < -.112 and r[0].z > 1.70]
    for i in range(34): q, n = front[int(R.integers(len(front)))]; lock(q, n, R.uniform(.045, .072), R.uniform(.004, .009), .008, TILES - 1 - int(R.integers(0, 2)), .2, .1)
    m = bpy.data.meshes.new('hair'); m.from_pydata([tuple(v) for v in vs], [], fs); o = bpy.data.objects.new('hair', m)
    l = m.uv_layers.new(name='fabric').data
    for p in m.polygons:
        p.use_smooth = True
        for li in p.loop_indices: l[li].uv = uv[m.loops[li].vertex_index]
    c = m.color_attributes.new('Shade', 'FLOAT_COLOR', 'POINT'); c.data.foreach_set('color', np.array([(s, s, s, 1) for s in shade], np.float32).ravel())
    # Light falls on the head as a whole, not on every ribbon by itself.
    normals = []
    for v, n in zip(m.vertices, [x.vector.copy() for x in m.vertex_normals]):
        hit, no, _, _ = skull.find_nearest(v.co); ball = (v.co - V((0, -.045, 1.67 if v.co.z > 1.62 else v.co.z))).normalized(); n = n if n.dot(ball) > 0 else -n; normals.append((ball * .72 + n * .45).normalized())
    m.normals_split_custom_set_from_vertices(normals)
    mat = bpy.data.materials.new('hair'); m.materials.append(mat); bpy.context.scene.collection.objects.link(o)
    told('hair', len(fs) * 2, 'triangles', np.array(vs).min(0).round(3), np.array(vs).max(0).round(3))
    for q in [q for q in bpy.data.objects if q.name not in ('hair',)]: bpy.data.objects.remove(q, do_unlink=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(LIB, 'hair.blend'), compress=True)


if __name__ == '__main__': main()
