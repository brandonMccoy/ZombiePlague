"""Simulates the splash film's fire and explosion with Blender's own fluid solver. Writes .vdb files to art/renders/splash/sim, on this PC only.
    blender --background --factory-startup --python tools/splash/sim.py -- fire|blast [resolution] [last frame]"""
import glob, os, shutil, sys, time
import bpy
what, *rest = sys.argv[sys.argv.index('--') + 1:]
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
OUT, WORK = (os.path.join(ROOT, 'art', 'renders', 'splash', d, what) for d in ('sim', 'simwork'))
fire = what == 'fire'
res, last = int(rest[0]) if rest else 96, int(rest[1]) if len(rest) > 1 else (110 if fire else 60)
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
s = bpy.context.scene; s.render.fps = 30; s.frame_start, s.frame_end = 1, last
# The domain stands on z = 0, its middle at x = y = 0.
size = (2.2, 1.6, 3.4) if fire else (6, 6, 5)
bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, size[2] / 2 - (.1 if fire else .3))); d = bpy.context.object; d.scale = size; bpy.ops.object.transform_apply(scale=True)
m = d.modifiers.new('f', 'FLUID'); m.fluid_type = 'DOMAIN'; c = m.domain_settings
c.domain_type, c.resolution_max, c.use_noise = 'GAS', res, True
c.noise_scale, c.noise_strength = 2, 1.2
c.cache_type, c.cache_directory, c.cache_data_format = 'ALL', WORK, 'OPENVDB'
c.cache_frame_start, c.cache_frame_end = 1, last
c.use_adaptive_domain = True
c.vorticity, c.beta, c.alpha = .25, 1.8, .4
c.burning_rate, c.flame_smoke, c.flame_vorticity, c.flame_max_temp, c.flame_ignition = (.75, .6, .6, 2.4, 1.2) if fire else (.55, 1.4, .8, 3.2, 1.6)
c.use_dissolve_smoke, c.dissolve_speed = fire, 40
for k in ('left', 'right', 'front', 'back', 'top'): setattr(c, 'use_collision_border_' + k, False)
sources = [((x, y, .08), r) for x, y, r in ((-.55, .1, .26), (.0, -.15, .32), (.5, .12, .24), (.2, .3, .2))] if fire else [((0, 0, .45), .55), ((.4, .2, .3), .35), ((-.35, -.3, .4), .35)]
for at, r in sources:
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=r, location=at); o = bpy.context.object
    if fire: o.scale.z = .3
    f = o.modifiers.new('f', 'FLUID'); f.fluid_type = 'FLOW'; g = f.flow_settings
    g.flow_type, g.flow_behavior, g.fuel_amount, g.temperature, g.density = 'BOTH' if not fire else 'FIRE', 'INFLOW', 1.3 if fire else 2.5, 1.5, 1.
    t = bpy.data.textures.new('n', 'CLOUDS'); t.noise_scale = .35; g.use_texture, g.noise_texture, g.texture_size = True, t, 1.; g.texture_offset = 0; g.keyframe_insert('texture_offset', frame=1); g.texture_offset = last / 12; g.keyframe_insert('texture_offset', frame=last)
    if not fire:
        g.use_initial_velocity, g.velocity_normal, g.velocity_coord = True, 5.5, (0, 0, 4)
        g.use_inflow = True; g.keyframe_insert('use_inflow', frame=1); g.use_inflow = False; g.keyframe_insert('use_inflow', frame=5)
shutil.rmtree(WORK, ignore_errors=True)
t = time.time()
with bpy.context.temp_override(object=d, active_object=d, selected_objects=[d]):
    bpy.context.view_layer.objects.active = d; bpy.ops.fluid.bake_all()
os.makedirs(OUT, exist_ok=True)
got = sorted(glob.glob(os.path.join(WORK, 'noise', '*.vdb')) or glob.glob(os.path.join(WORK, 'data', '*.vdb')))
skip = 30 if fire else 0  # until the fire has caught
for old in glob.glob(os.path.join(OUT, '*.vdb')): os.remove(old)
for i, f in enumerate(got[skip:]): shutil.move(f, os.path.join(OUT, f'{what}_{i + 1:04d}.vdb'))
shutil.rmtree(WORK, ignore_errors=True)
try:
    import openvdb
    p = os.path.join(OUT, f'{what}_{min(12, len(got) - skip):04d}.vdb'); print('SIM grids', [(g.name, g.evalMinMax()) for g in openvdb.readAllGridMetadata(p)] if False else [(n.name, openvdb.read(p, n.name).evalMinMax()) for n in openvdb.readAllGridMetadata(p) if n.name in ('density', 'flame', 'temperature', 'heat')])
except Exception as e: print('SIM', e)
print('SIM', what, len(got), 'frames in', round(time.time() - t), 's')
