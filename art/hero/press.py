"""Makes room for the guns in the hands and the shirt of Brandon's hero.

    blender --background --python art/hero/press.py [-- again]

Needs press.json from press.js. Wherever he reached into a gun, his skin or shirt is pushed back, softly, by at most a few millimetres. Adds to
press.npy, which fit.py applies, so run fit.py and export.py after it, and all four again until press.js finds little. `again` starts over.
"""
import json, os, sys
import bpy
import numpy as np
from mathutils.kdtree import KDTree

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE)); sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
from split import LIB

MOST = {'hand': .0075, 'body': .01}
bpy.ops.wm.open_mainfile(filepath=os.path.join(LIB, 'hero.blend')); me = bpy.data.objects['player'].data; p = np.array([v.co for v in me.vertices]); n = np.array([v.normal for v in me.vertices]); file = os.path.join(LIB, 'press.npy'); deep = np.zeros_like(p)
if os.path.exists(file) and 'again' not in sys.argv: old = np.load(file); deep = old if len(old) == len(p) else deep
got = np.array(json.load(open(os.path.join(LIB, 'press.json')))); at = np.stack([got[:, 0], -got[:, 2], got[:, 1]], 1); kd = KDTree(len(p)); [kd.insert(v, i) for i, v in enumerate(p)]; kd.balance(); need = np.zeros(len(p)); lost = 0
for v, d in zip(at, got[:, 3] / 1000):
    _, i, far = kd.find(v); lost += far > 1e-4
    if far < 1e-4: need[i] = max(need[i], d - .001)
e = np.array([x.vertices for x in me.edges]); many = np.maximum(np.bincount(e.ravel(), minlength=len(p)), 1); hand = np.abs(p[:, 0]) > .45
def even(v): s = np.zeros_like(v); np.add.at(s, e[:, 0], v[e[:, 1]]); np.add.at(s, e[:, 1], v[e[:, 0]]); return s / (many if v.ndim == 1 else many[:, None])
soft = need.copy()
for k in range(14): soft = np.where(hand & (k > 2), soft, np.maximum(soft * .5 + even(soft) * .5, need * (.8 if k < 13 else 0)))
way = n.copy()
for _ in range(8): way = way * .4 + even(way) * .6
way /= np.maximum(np.linalg.norm(way, axis=1, keepdims=True), 1e-9); deep = deep - way * soft[:, None]; size = np.linalg.norm(deep, axis=1); top = np.where(hand, MOST['hand'], MOST['body']); deep *= np.minimum(1, top / np.maximum(size, 1e-9))[:, None]
np.save(file, deep); print('PRESS', int((need > 0).sum()), 'corners, deepest', need.max().round(4), 'not found', lost, 'pushed at most', np.linalg.norm(deep, axis=1).max().round(4))
