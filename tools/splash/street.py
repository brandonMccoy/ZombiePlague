"""The street the splash film is set in: a wet road between dark buildings, with wrecks, fire and fog. It runs along y."""
import math, os, random
import bpy
from mathutils import Matrix, Quaternion, Vector
from look import ROOT, Net, ground, painted, plain
from bodies import append

PROPS = os.path.join(ROOT, 'art', 'library', 'props')
rnd = random.Random(5)


def link(o, where=(0, 0, 0), turn=0., size=1., tip=(0, 0)):
    c = o.copy()
    bpy.context.collection.objects.link(c)
    c.matrix_world = Matrix.Translation(where) @ Matrix.Rotation(turn, 4, 'Z') @ Matrix.Rotation(tip[0], 4, 'X') @ Matrix.Rotation(tip[1], 4, 'Y') @ Matrix.Scale(size, 4) @ o.matrix_world.to_3x3().to_4x4()
    return c


SCANS = {}
def scan(name):
    """A Poly Haven model as one hidden object to copy."""
    if name not in SCANS:
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=os.path.join(PROPS, name, name + '.gltf'))
        bpy.context.view_layer.update()
        got = {o.name: o for o in set(bpy.data.objects) - before if o.type == 'MESH'}
        for o in got.values():
            m = o.matrix_world.copy(); o.parent = None; o.matrix_world = m
            for c in list(o.users_collection): c.objects.unlink(o)
        SCANS[name] = got
        # Fresh white window frames would float in the dark. Soot takes care of that.
        for m in {m for o in got.values() for m in o.data.materials if m and name.startswith('modular') and ('window' in m.name or 'trim' in m.name)}:
            t = m.node_tree; b = next((n for n in t.nodes if n.type == 'BSDF_PRINCIPLED'), None)
            if not b or not b.inputs['Base Color'].links: continue
            x = t.nodes.new('ShaderNodeMix'); x.data_type, x.blend_type = 'RGBA', 'MULTIPLY'; x.inputs[0].default_value, x.inputs[7].default_value = 1, (.2, .18, .16, 1)
            t.links.new(b.inputs['Base Color'].links[0].from_socket, x.inputs[6]); t.links.new(x.outputs[2], b.inputs['Base Color'])
    return SCANS[name]


def low(o):
    b = [o.matrix_world @ Vector(c) for c in o.bound_box]
    return Vector([min(v[i] for v in b) for i in range(3)])


def lit_window(color, power):
    n = Net('lit'); where = n.node('ShaderNodeTexCoord', 3)
    return n.finish(n.node('ShaderNodeEmission', Color=color, Strength=n.mul(n.step(.3, .7, n.noise(where, .8), .3, 1.), power)))


def facade(kind, x, y, cells, floors, face, lights=0.):
    """Lays the pieces of a front side by side. face 1 looks toward -x, -1 toward +x."""
    p = scan(kind)
    urban = 'urban' in kind
    walls = [n for n in p if n.startswith('wall_window') and p[n].bound_box and 'angled' not in n and 'corner' not in n and 'end' not in n]
    doors = [n for n in p if n.startswith('wall_door') and 'garage' not in n and 'angled' not in n and 'window' not in n]
    m = Matrix.Translation((x, y, 0)) @ Matrix.Rotation(-math.pi / 2 if face > 0 else math.pi / 2, 4, 'Z')
    top = rnd.sample(walls, 3)

    def put(name, cell, at):
        o = p.get(name)
        if o is None: return
        c = o.copy(); bpy.context.collection.objects.link(c)
        c.matrix_world = m @ Matrix.Translation(Vector(at) - Vector(cell)) @ o.matrix_world
    for i in range(cells):
        for f in range(floors):
            wall = rnd.choice(doors) if f == 0 and rnd.random() < .4 else top[f % 3] if f else rnd.choice(walls)
            q = low(p[wall]); cell = (round(q.x), round(q.y / 2) * 2, round(q.z))
            at = (i * 3, 0, .5 + f * 3)
            put(wall, cell, at); put(wall[5:], cell, at)
            if rnd.random() < lights:
                bpy.ops.mesh.primitive_plane_add(size=1); o = bpy.context.object
                o.matrix_world = m @ Matrix.Translation(Vector(at) + Vector((1.5, .35, 1.4))) @ Matrix.Rotation(math.pi / 2, 4, 'X') @ Matrix.Diagonal((2, 1.8, 1, 1))
                o.data.materials.append(bpy.data.materials.get('lit') or lit_window((1, .5, .2), 2.2))
        for n in ('base_standard_01', 'dado_standard_standard_01', 'crown_standard_standard_01', 'cornice_standard_standard_01'):
            if n in p:
                q = low(p[n]); up = {'base': -.25, 'dado': 0, 'crow': floors * 3 + .5, 'corn': floors * 3 + .4}[n[:4]]
                put(n, (round(q.x), 0, round(q.z)), (i * 3, 0, up))
    # Dark rooms behind the glass, and nothing to see through.
    bpy.ops.mesh.primitive_cube_add(size=1); o = bpy.context.object
    o.matrix_world = m @ Matrix.Translation((cells * 1.5, 3.4, floors * 1.5 + .5)) @ Matrix.Diagonal((cells * 3, 6, floors * 3 + 1, 1))
    o.data.materials.append(bpy.data.materials.get('void') or plain('void', (.004, .004, .005), .9))


def city(name):
    o = SCANS.get('city.' + name)
    if o is None:
        o, = append(os.path.join(ROOT, 'art', 'zombieplague.blend'), 'objects', [name])
        paint = bpy.data.materials.get('painted') or painted()
        glow = plain('lamp.' + name, (.02, .02, .02), .3)
        for i, m in enumerate(list(o.data.materials)): o.data.materials[i] = glow if m and m.name.startswith('glow') else paint
        SCANS['city.' + name] = o
    return o


def fog(density=.018, height=14):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 18, height / 2 - .1)); o = bpy.context.object
    o.scale = (17, 90, height); o.name = 'fog'
    n = Net('fog')
    v = n.node('ShaderNodeVolumeScatter', Color=(.95, .93, .95), Density=density, Anisotropy=.35)
    n.t.links.new(v, n.out.inputs['Volume']); o.data.materials.append(n.m)
    return o


def lamp(kind, where, power, color, size=.2, aim=None, spot=None, blend=.5):
    d = bpy.data.lights.new(kind.lower(), kind); d.energy, d.color = power, color
    o = bpy.data.objects.new(d.name, d); bpy.context.collection.objects.link(o); o.location, o.visible_camera = where, False
    if kind == 'AREA': d.size = size
    elif kind != 'SUN': d.shadow_soft_size = size
    if spot: d.spot_size, d.spot_blend = spot, blend
    if aim is not None: o.rotation_euler = (Vector(aim) - Vector(where)).to_track_quat('-Z', 'Y').to_euler()
    return o


def build(wrecks=True):
    s = bpy.context.scene
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 18, 0)); road = bpy.context.object
    road.scale = (11, 110, 1); road.data.materials.append(ground('road', 'asphalt_04', 3.2, .95))
    for side in (-1, 1):
        bpy.ops.mesh.primitive_cube_add(size=1, location=(side * 7.05, 18, .0)); w = bpy.context.object
        w.scale = (3.1, 110, .3); w.data.materials.append(ground(f'walk{side}', 'concrete_pavement', 2.4, .5))
        b = w.modifiers.new('b', 'BEVEL'); b.width = .02
    y = -21
    for k, (cells, floors) in enumerate([(6, 4), (5, 5), (7, 4), (5, 6)]):
        facade('modular_factory_facade' if k % 2 else 'modular_urban_apartments_facade', 8.5, y + cells * 3, cells, floors, 1); y += cells * 3 + .3
    y = -24
    for k, (cells, floors) in enumerate([(5, 5), (7, 4), (6, 5), (6, 4)]):
        facade('modular_urban_apartments_facade' if k % 2 else 'modular_factory_facade', -8.5, y, cells, floors, -1); y += cells * 3 + .3
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 58, 9)); o = bpy.context.object; o.scale = (40, 1, 18); o.data.materials.append(bpy.data.materials['void'])
    if wrecks:
        for n, x, y, a in [('burntcar1', -3.4, 11, .5), ('police1', 3.9, 14, -.7), ('sedan1', -4.6, -5.5, .12), ('bus1', 2.6, 27, 1.15), ('taxi1', 4.7, 2.6, 3.0), ('sedan2', -3.2, 21, 2.2)]:
            link(city(n), (x, y, 0), a)
        lampost = next(iter(scan('street_lamp_01').values()))
        for x, y in ((5.9, -8), (-5.9, 5), (5.9, 18), (-5.9, 30)): link(lampost, (x, y, .15), 0, 1.35)
        for n, x, y, a, k in [('trashbag', -5.7, 1.2, 0, 1), ('trashbag', -5.4, 2, 2, 1.1), ('trashbag', 6.1, -1.5, 1, 1), ('metal_trash_can', 5.8, 7, 0, 1), ('concrete_road_barrier', -1.6, 17, .2, 1), ('concrete_road_barrier', 1.4, 18, -.3, 1), ('old_tyre', -2.1, 7.5, 0, 1), ('wooden_crate_01', 5.9, -4, .4, 1), ('cardboard_box_01', -5.8, -1.8, .4, 1), ('fire_hydrant', 5.9, 4.7, 0, 1), ('old_tyre', 2.6, -3.6, 1, 1)]:
            for o in scan(n).values(): link(o, (x, y, .15 if abs(x) > 5.5 else 0), a, k)
        # Paper and rubble.
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=1); stone = bpy.context.object; stone.data.materials.append(plain('rubble', (.05, .047, .043), .9)); stone.location = (0, 0, -9)
        for _ in range(150):
            r = rnd.uniform(.006, .022) if rnd.random() < .95 else rnd.uniform(.04, .1)
            c = link(stone, (rnd.uniform(-6, 6), rnd.uniform(-8, 24), r * .3), rnd.random() * 6, 1); c.scale = (r, r * rnd.uniform(.5, 1), r * rnd.uniform(.4, .8))
    w = bpy.data.worlds.new('night'); s.world = w; w.use_nodes = True
    bg = w.node_tree.nodes.get('Background') or w.node_tree.nodes.new('ShaderNodeBackground')
    bg.inputs[0].default_value, bg.inputs[1].default_value = (.04, .07, .16, 1), .05


def camera(lens=35, stop=2.0):
    d = bpy.data.cameras.new('cam'); c = bpy.data.objects.new('cam', d)
    bpy.context.collection.objects.link(c); bpy.context.scene.camera = c
    d.lens, d.dof.use_dof, d.dof.aperture_fstop, d.sensor_width = lens, True, stop, 36
    d.clip_start = .02; d.dof.aperture_blades = 0
    return c


def renderer(w=1920, h=1080, samples=64):
    s = bpy.context.scene; r = s.render
    r.engine = 'CYCLES'; r.resolution_x, r.resolution_y, r.resolution_percentage, r.fps = w, h, 100, 30
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = 'OPTIX'; prefs.get_devices()
    for d in prefs.devices: d.use = d.type == 'OPTIX'
    c = s.cycles
    c.device, c.samples, c.use_adaptive_sampling, c.adaptive_threshold = 'GPU', samples, True, .03
    c.use_denoising, c.denoiser, c.denoising_use_gpu = True, 'OPENIMAGEDENOISE', True
    c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transmission_bounces, c.volume_bounces, c.transparent_max_bounces = 5, 2, 3, 2, 0, 12
    c.sample_clamp_indirect, c.sample_clamp_direct = 3, 30
    c.caustics_reflective = c.caustics_refractive = False
    r.use_persistent_data = True
    r.use_motion_blur, r.motion_blur_shutter = True, .5
    s.view_settings.view_transform, s.view_settings.look = 'AgX', 'AgX - High Contrast'
    s.view_settings.exposure = -.55
    r.image_settings.file_format, r.image_settings.quality = 'JPEG', 95
    # Bright things bleed a little, as they do in a lens.
    g = bpy.data.node_groups.new('lens', 'CompositorNodeTree'); s.compositing_node_group = g
    g.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor')
    a, b, o = g.nodes.new('CompositorNodeRLayers'), g.nodes.new('CompositorNodeGlare'), g.nodes.new('NodeGroupOutput')
    b.inputs['Type'].default_value = 'Bloom'; b.inputs['Threshold'].default_value, b.inputs['Strength'].default_value, b.inputs['Size'].default_value = 2.5, .3, .6
    g.links.new(a.outputs['Image'], b.inputs['Image']); g.links.new(b.outputs['Image'], o.inputs[0])
