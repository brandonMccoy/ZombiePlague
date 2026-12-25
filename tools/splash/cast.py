"""The people of the splash film, made like the game's (art/people.py) but with every triangle and larger pictures.
    blender --background --python tools/splash/cast.py
Writes art/renders/splash/cast.blend and cast/people/*.webp, on this PC only."""
import os, sys
import bpy
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
sys.path.insert(0, os.path.join(ROOT, 'art'))
sys.dont_write_bytecode = True
import people

people.FINE, people.OUT = True, os.path.join(ROOT, 'art', 'renders', 'splash', 'cast')
CLOSE = {'player', 'runner1', 'runner2', 'runner3', 'walker1', 'walker5', 'walker7', 'brute1'}
for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
# Everyone is made twice, with a hard face and screaming, so that the film can open their mouths.
from bl_ext.user_default.mpfb.services.locationservice import LocationService
UNITS = os.path.join(LocationService.get_mpfb_data('targets'), 'expression', 'units')
def face(race, **amounts): return [(os.path.join(UNITS, race, k.replace('_', '-') + '.target.gz'), v) for k, v in amounts.items()]
FIERCE = dict(eyebrows_left_down=1, eyebrows_right_down=1)
CALM, WILD = dict(FIERCE, mouth_open=.3, mouth_upward_retraction=.3), dict(FIERCE, mouth_open=1.1, mouth_upward_retraction=.8, mouth_retraction=.4, eye_left_opened_up=.6, eye_right_opened_up=.6)
SET, YELL = dict(FIERCE, eye_left_slit=.35, eye_right_slit=.35, mouth_compression=.35), dict(FIERCE, mouth_open=.75, mouth_upward_retraction=.6, eye_left_slit=.4, eye_right_slit=.4)
only = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else list(people.LOOKS)
for n, name in enumerate(only):
    look = people.LOOKS[name]
    people.SIZE = 4096 if name in CLOSE else 2048
    look = dict(look, inside=['teeth_base', 'tongue01', f'eyebrow{n % 12 + 1:03d}'])
    a, b = (SET, YELL) if name == 'player' else (CALM, WILD)
    _, open_ = people.build(name, dict(look, face=face(look['race'], **b)))
    co = np.empty(len(open_.data.vertices) * 3, np.float32); open_.data.vertices.foreach_get('co', co)
    for o in [o for o in bpy.data.objects if o.name.startswith(name)]: bpy.data.objects.remove(o, do_unlink=True)
    for d in (bpy.data.meshes, bpy.data.armatures):
        for m in [m for m in d if m.name.startswith(name)]: d.remove(m)
    _, shut = people.build(name, dict(look, face=face(look['race'], **a)))
    shut.shape_key_add(name='Basis'); shut.shape_key_add(name='scream').data.foreach_set('co', co)
for o in list(bpy.data.objects):
    if o.name.endswith('.low'): bpy.data.objects.remove(o, do_unlink=True)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, 'art', 'renders', 'splash', 'cast.blend'), compress=True)
print('CAST', [o.name for o in bpy.data.objects])
