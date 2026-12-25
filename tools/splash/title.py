"""Makes the title: heavy letters that have been shot at, clawed and burnt. The typeface is Anton (SIL Open Font License, which allows it in games that are sold).
    blender --background --python tools/splash/title.py -- <out.png|webp> [width] [samples]"""
import math, os, random, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); sys.dont_write_bytecode = True
import bpy, bmesh
from mathutils import Matrix, Vector, noise
from look import Net, ROOT

out, width, samples, *_ = [*sys.argv[sys.argv.index('--') + 1:], *['2000', '96'][len(sys.argv[sys.argv.index('--') + 1:]) - 1:]]
bpy.ops.wm.read_factory_settings(use_empty=True)
rnd = random.Random(8); C = bpy.context.collection
W, DEEP = 6., .34


def solid(name, make):
    b = bmesh.new(); make(b); me = bpy.data.meshes.new(name); b.normal_update(); b.to_mesh(me); b.free()
    o = bpy.data.objects.new(name, me); C.objects.link(o); return o


# ---- letters, both words equally wide
font = bpy.data.fonts.load(os.path.join(ROOT, 'art', 'library', 'fonts', 'Anton-Regular.ttf'))
words, y = [], 0.
for word in ('ZOMBIE', 'PLAGUE'):
    c = bpy.data.curves.new(word, 'FONT'); c.body, c.font, c.extrude, c.space_character, c.resolution_u = word, font, DEEP / 2, 1.04, 8
    o = bpy.data.objects.new(word, c); C.objects.link(o); bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(o)
    lo, hi = [Vector([f(v.co[i] for v in me.vertices) for i in range(3)]) for f in (min, max)]
    k = W / (hi.x - lo.x); tall = (hi.y - lo.y) * k * 1.04
    for v in me.vertices: v.co = ((v.co.x - lo.x) * k - W / 2, (v.co.y - lo.y) * k * 1.04 + y - tall, v.co.z)
    y -= tall + .14; o = bpy.data.objects.new(word, me); C.objects.link(o); words.append(o)
low = y + .14
outline = [v.co.copy() for o in words for v in o.data.vertices if v.co.z > 0]
for o in words:
    m = o.modifiers.new('r', 'REMESH'); m.mode, m.voxel_size, m.use_smooth_shade = 'VOXEL', .014, True


# ---- what happened to them
def claws(b):
    """Four fingers, dragged down across both words."""
    for i in range(4):
        x0, y0 = -.55 + i * .43, -.12 - .12 * i + .1 * (i in (1, 2)); long = 2.5 + .35 * (i in (1, 2)) - .3 * (i == 3); prev = None
        for j in range(25):
            u = j / 24; c = Vector((x0 + long * (.42 * u + .1 * u * u) + .03 * noise.noise(Vector((u * 5, i, 0))), y0 - long * u, 0)); w = .062 * math.sin(math.pi * min(1, .08 + u * .95)) ** .55 * (1 + .5 * noise.noise(Vector((u * 12, i * 3, 5)))) + .002
            ring = [b.verts.new(c + Vector(p)) for p in ((-w, w * .3, .4), (w, -w * .3, .4), (w * .5, 0, -.4), (-w * .5, 0, -.4))]
            if prev:
                for q in range(4): b.faces.new((prev[q], prev[(q + 1) % 4], ring[(q + 1) % 4], ring[q]))
            else: b.faces.new(ring[::-1])
            prev = ring
        b.faces.new(prev)


HOLES = [(-2.55, -.75), (-1.62, -1.45), (-2.2, -2.35), (-.35, -.5), (2.0, -.42), (2.62, -1.05), (2.35, -3.05), (-1.3, -3.1), (.9, -3.3), (-2.8, -3.5)]
def holes(b):
    for x, yy in HOLES:
        r = rnd.uniform(.05, .075); a0 = rnd.random() * 6; rings = []
        for z, k in ((.4, 2.5), (DEEP / 2 - .015, 1.75), (DEEP / 2 - .09, 1.), (-.4, 1.25)):
            rings.append([b.verts.new((x + math.cos(a0 + q * math.tau / 11) * r * k * (1 + .22 * math.sin(q * 5 + x * 9)), yy + math.sin(a0 + q * math.tau / 11) * r * k * (1 + .22 * math.cos(q * 7 + yy * 7)), z)) for q in range(11)])
        b.faces.new(rings[0])
        for s, t in zip(rings, rings[1:]):
            for q in range(11): b.faces.new((s[q], t[q], t[(q + 1) % 11], s[(q + 1) % 11]))
        b.faces.new(rings[-1][::-1])


def rock(at, r, seed):
    def make(b):
        bmesh.ops.create_icosphere(b, subdivisions=3, radius=1)
        for v in b.verts:
            n = v.co.normalized(); v.co = Vector(at) + Vector((n.x, n.y, n.z * 1.5)) * r * (1 + .55 * noise.noise(n * 1.6 + Vector((seed, 0, 0))) + .22 * noise.noise(n * 5 + Vector((seed, 3, 0))))
    return make


cuts = [solid('claws', claws), solid('holes', holes)]
# Broken corners, and two places where a whole piece is gone.
for i in range(52): p = rnd.choice(outline); cuts.append(solid(f'chip{i}', rock((p.x, p.y, rnd.choice((.19, .12, 0))), rnd.uniform(.05, .13), i)))
cuts += [solid('big1', rock((3.05, .02, 0), .42, 41)), solid('big2', rock((-3.02, low - .02, .1), .40, 47)), solid('big3', rock((.62, low - .05, 0), .26, 53)), solid('big4', rock((-2.0, .06, .1), .2, 59))]
gone = bpy.data.collections.new('cuts'); bpy.context.scene.collection.children.link(gone)
for o in cuts: C.objects.unlink(o); gone.objects.link(o); o.hide_render = True
for c in cuts:
    c.data.validate(); b = bmesh.new(); b.from_mesh(c.data); bmesh.ops.recalc_face_normals(b, faces=b.faces); b.to_mesh(c.data); b.free()
for o in words:
    m = o.modifiers.new('cut', 'BOOLEAN'); m.operation, m.operand_type, m.collection, m.solver = 'DIFFERENCE', 'COLLECTION', gone, 'MANIFOLD'
    m = o.modifiers.new('fine', 'REMESH'); m.mode, m.voxel_size, m.use_smooth_shade = 'VOXEL', .0085, True
    m = o.modifiers.new('even', 'SMOOTH'); m.factor, m.iterations = .5, 4  # Takes the little steps out of the edges.
bpy.context.view_layer.update()


# ---- paint, steel, rust, soot, blood
n = Net('title'); at = n.node('ShaderNodeTexCoord', 3); sep = n.node('ShaderNodeSeparateXYZ', None, Vector=at); X, Y, Z = sep.outputs
front = n.step(DEEP / 2 - .035, DEEP / 2 - .008, Z)
big, mid, small = n.noise(at, .9, 6, .6), n.noise(at, 4, 8, .68), n.noise(at, 26, 5, .6)
scratch = n.noise(n.vec('MULTIPLY', n.vec('ADD', at, (0, 0, 0)), (1.2, 19, 3)), 3, 6, .7)
edge = n.step(.49, .43, n.node('ShaderNodeNewGeometry', 7))
wear = n.math('MINIMUM', n.add(n.step(.55, .64, n.add(n.mul(mid, .75), n.mul(big, .3))), n.step(.66, .72, scratch)), 1)
paint = n.mul(front, n.sub(1, wear))
rust = n.mix(n.step(.35, .65, small), (.05, .018, .009), (.2, .062, .018)); steel = n.mix(n.step(.42, .58, mid), (.05, .048, .046), rust)
col = n.mix(paint, steel, n.mix(n.step(.3, .7, mid), (.80, .70, .50), (.52, .43, .29)))
soot = n.mul(n.step(.40, .64, n.noise(n.vec('ADD', at, (4, 2, 0)), 1.3, 6, .62)), .9)
col = n.mix(soot, col, (.018, .014, .012))
# Blood was thrown at the lower word and ran down.
drip = n.noise(n.vec('MULTIPLY', at, (5.2, .42, 0)), 1.5, 3, .5); spat = n.noise(n.vec('ADD', at, (9, 0, 0)), 2.1, 8, .7)
high = n.step(low + .1, low + 2.2, Y); amount = n.add(n.mul(drip, .62), n.mul(spat, .5)); line = n.add(.53, n.mul(high, .22))
blood = n.step(0, .035, n.sub(amount, line)); fleck = n.step(.685, .70, n.noise(n.vec('ADD', at, (2, 7, 0)), 13, 2, .4)); blood = n.math('MAXIMUM', blood, n.mul(fleck, n.step(.5, .56, spat)))
col = n.mix(blood, col, n.mix(n.step(.3, .7, mid), (.20, .004, .003), (.075, .002, .002)))
rough = n.mix(blood, n.mix(paint, n.step(.3, .7, small, .32, .7), (.55, .55, .55)), (.13, .13, .13))
bump = n.node('ShaderNodeBump', Strength=.55, Distance=.02, Height=n.add(n.add(n.mul(paint, .5), n.mul(mid, .8)), n.add(n.mul(small, .25), n.mul(blood, .35))))
mat = n.finish(n.surface(Base_Color=col, Metallic=n.mul(n.sub(1, paint), n.mul(n.sub(1, blood), .55)), Roughness=rough, Normal=bump))
for o in words: o.data.materials.clear(); o.data.materials.append(mat)


# ---- light and camera
def lamp(where, aim, power, color, size):
    d = bpy.data.lights.new('l', 'AREA'); d.energy, d.color, d.size = power, color, size; o = bpy.data.objects.new('l', d); C.objects.link(o); o.location = where
    o.rotation_euler = (Vector(aim) - Vector(where)).to_track_quat('-Z', 'Y').to_euler()
mid_ = (0, low / 2, 0)
lamp((-3.5, 3.4, 4.2), mid_, 330, (1, .93, .82), 1.2); lamp((4.5, -1, 3.0), mid_, 110, (.55, .7, 1), 1.5)
lamp((0, low - 2.2, 1.5), (0, low / 2, 0), 620, (1, .32, .07), 3.5); lamp((3.4, 2.2, -.9), mid_, 900, (1, .4, .1), 2); lamp((-5, -3.2, -.3), mid_, 600, (1, .36, .09), 1.5)
w = bpy.data.worlds.new('w'); bpy.context.scene.world = w; w.color = (.02, .02, .022)
s = bpy.context.scene; r = s.render; d = bpy.data.cameras.new('c'); cam = bpy.data.objects.new('c', d); C.objects.link(cam); s.camera = cam
d.lens, d.sensor_width = 70, 36; cam.location = (0, low / 2 - .55, 13.4); cam.rotation_euler = (Vector((0, low / 2, 0)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
r.engine, r.film_transparent = 'CYCLES', True
p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = 'OPTIX'; p.get_devices()
for x in p.devices: x.use = x.type == 'OPTIX'
s.cycles.device, s.cycles.samples, s.cycles.use_denoising, s.cycles.denoiser = 'GPU', int(samples), True, 'OPENIMAGEDENOISE'
r.resolution_x, r.resolution_y, r.resolution_percentage = int(width), int(int(width) * (-low + .5) / 6.6), 100
s.view_settings.view_transform, s.view_settings.look = 'AgX', 'AgX - High Contrast'
r.image_settings.file_format = 'WEBP' if out.endswith('webp') else 'PNG'; r.image_settings.color_mode = 'RGBA'; r.image_settings.quality = 88
r.filepath = os.path.abspath(out); bpy.ops.render.render(write_still=True); print('TITLE', r.resolution_x, r.resolution_y, os.path.getsize(r.filepath) // 1024, 'KB')
