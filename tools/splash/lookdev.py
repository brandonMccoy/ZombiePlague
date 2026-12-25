"""One still of the cast. blender --background --python tools/splash/lookdev.py -- out.jpg [street]"""
import os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); sys.dont_write_bytecode = True
import bpy, math
from mathutils import Vector
bpy.ops.wm.read_factory_settings(use_empty=True)
import street, bodies
from bodies import *
out, *more = sys.argv[sys.argv.index('--') + 1:]
load_clips()
street.build('street' in more)
street.fog(.02)
def stand(o, where, face, clip, u=.3):
    p = Pose.of(clip, u); return p
hero = Person('player', 0); p = Pose.of('swatStand', .2); gun = Gun('rifle')
grip, aim = hold(hero, p, gun, .0, .0); hero.key(p, (0, 0, 0), 0, scream=.0); hero.write()
gun.key(hero.world((0, 0, 0), 0, grip), Quaternion((0, 0, 1), 0) @ turn_world(aim)); gun.write()
for look, x, y, clip, u in [('runner1', -1.0, .5, 'runner1', .2), ('runner2', 1.0, .4, 'runner3', .5), ('walker1', -1.9, 1.1, 'walker1', .3), ('walker5', 1.9, 1.2, 'walker4', .1), ('brute1', -.9, 2.4, 'brute1', .3), ('bloater1', 1.1, 2.6, 'bloater1', .3), ('runner3', -2.6, .2, 'runner5', .6)]:
    b = Person(look); p = Pose.of(clip, u); b.key(p, (x, y, 0), 0, scream=1 if x < 1.5 else .3); b.write()
d = Dog(); d.key((2.6, -.2, 0), .2, .3); d.write()
street.lamp('AREA', (-4, -3, 3), 220, (1, .55, .25), 1.5, (0, 0, 1)); street.lamp('AREA', (3, 6, 5), 700, (.45, .62, 1), 2, (0, 0, 1)); street.lamp('AREA', (4, -4, 2), 40, (.6, .75, 1), 2, (0, 0, 1))
c = street.camera(50, 4); street.renderer(1280, 720, 40); s = bpy.context.scene; s.frame_set(1)
views = {'wide': ((0, -5.6, 1.5), (0, 0, 1.05), 50), 'left': ((-.75, -1.4, 1.5), (-1.0, .5, 1.35), 60), 'hero': ((.3, -1.9, 1.55), (0, 0, 1.5), 70), 'right': ((1.2, -1.5, 1.5), (1.25, .8, 1.3), 50), 'dog': ((1.6, -2.2, .7), (2.6, -.2, .7), 60)}
if 'speed' in more:
    views = {}
    c.location = (0, -5.6, 1.5); c.rotation_euler = (1.5, 0, 0); c.data.dof.focus_distance = 5.6; s.render.filepath = out
    def go(what):
        t = time.time(); bpy.ops.render.render(write_still=True); print('SPEED', what, round(time.time() - t, 1))
    go('first'); go('again'); s.frame_set(2); go('next frame'); s.render.use_motion_blur = False; go('no blur'); s.cycles.use_denoising = False; go('no denoise'); s.cycles.samples = 4; go('4 samples')
    bpy.data.objects['fog'].hide_render = True; go('no fog 4'); s.cycles.samples = 40; go('no fog 40')
for v in views:
    at, to, lens = views[v]
    c.location, c.data.lens = at, lens; c.rotation_euler = (Vector(to) - Vector(at)).to_track_quat('-Z', 'Y').to_euler(); c.data.dof.focus_distance = (Vector(to) - Vector(at)).length
    s.render.filepath = out.replace('.jpg', f'-{v}.jpg'); t = time.time(); bpy.ops.render.render(write_still=True); print('LOOK', v, round(time.time() - t, 1))
