"""Puts Brandon's hero on the skeleton of the game.

    blender --background --python art/hero/fit.py

Needs split.npz and sheet.npz. He came standing like a T without any bones. This finds what each bone would move, lowers his arms and turns
his hands and every finger to where the joints of the game are, so that he takes over every movement and every grip. Writes hero.blend and
fingers.json in art/library/hero/tripo/, which export.py brings into the game.
"""
import json, math, os, sys
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.kdtree import KDTree

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE)); sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
from split import LIB, ROOT, pixels
import people as P

V = lambda *a: np.array(a, float)
told = lambda *a: print('FIT', *a, flush=True)
step = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
FINGERS = ('thumb', 'index', 'middle', 'ring', 'pinky')
# His own joints, standing like a T: left side, x out, y back, z up. Fingers from the front, for their depth is measured.
HAND = lambda a, b: (.72 + (a - 450) * .00026, 1.39 - (b - 500) * .00026)
OWN = {'hips': V(0, .022, .972), 'spine': V(0, .064, 1.059), 'chest': V(0, .058, 1.130), 'neck': V(0, .050, 1.540), 'head': V(0, .017, 1.634), 'clavL': V(.023, .032, 1.464), 'armL': V(.185, .045, 1.425), 'foreL': V(.417, .044, 1.422), 'handL': V(.654, .030, 1.433),
       'thighL': V(.107, .037, .963), 'calfL': V(.131, .015, .528), 'footL': V(.158, .060, .088)}
LINES = {'thumb': [HAND(245, 250), HAND(300, 110), (.7015, 1.507), (.703, 1.541)], 'index': [HAND(490, 195), HAND(628, 143), HAND(712, 110), HAND(780, 88)], 'middle': [HAND(505, 285), HAND(685, 276), HAND(775, 270), HAND(855, 266)],
         'ring': [HAND(500, 372), HAND(668, 393), HAND(755, 410), HAND(822, 420)], 'pinky': [HAND(490, 452), HAND(600, 512), HAND(652, 550), HAND(702, 586)]}


def swing(a, b):
    """The shortest turn from one way to another."""
    return np.array(Vector(a).rotation_difference(Vector(b)).to_matrix())


def about(axis, turn): return np.array(Matrix.Rotation(turn, 3, Vector(axis)))


def frame(along, across):
    a = along / np.linalg.norm(along); c = across - a * (across @ a); c /= np.linalg.norm(c); return np.stack([a, c, np.cross(a, c)], 1)


def girth(p, joints, hand):
    """How far each part of a left hand reaches from its bone, toward the back and the palm and to both sides, with the ways these are."""
    out, back = {}, np.cross(joints[2, 3] - joints[2, 0], joints[4, 0] - joints[1, 0]); parts = [(f'{f}{k}', joints[i, k], joints[i, k + 1]) for i, f in enumerate(FINGERS) for k in range(3)] + [('hand', hand, joints[2, 0])]; p = p[p[:, 0] > .44]
    t = np.array([((p - a) @ (b - a)) / ((b - a) @ (b - a)) for _, a, b in parts]); far = np.array([np.linalg.norm(p - (a + np.clip(t_, 0, 1)[:, None] * (b - a)), axis=1) * (.6 if n == 'hand' else 1) for (n, a, b), t_ in zip(parts, t)]); own = far.argmin(0)
    for i, (n, a, b) in enumerate(parts):
        q = p[(own == i) & (t[i] > .1) & (t[i] < .95) & (far[i] < .05)] - a; k = (b - a) / np.linalg.norm(b - a); u = back - k * (back @ k); u /= np.linalg.norm(u); v = np.cross(k, u); out[n] = (u, v, np.percentile(q @ u, [3, 97]), np.percentile(q @ v, [3, 97]))
    return out


def main():
    d, sheet = np.load(os.path.join(LIB, 'split.npz')), np.load(os.path.join(LIB, 'sheet.npz')); names = [k[:-2] for k in d.files if k.endswith('.f')]; whole, tris = d['given_p'], d['given_f']
    have = json.load(open(os.path.join(ROOT, 'hero-hand-made', 'joints.json'))); goal = {k: np.array(v) for k, v in have['joints'].items()}; there = json.load(open(os.path.join(ROOT, 'hero-hand-made', 'game', 'player', 'fingers.json')))
    own = dict(OWN); ends = {}
    for s, x in (('L', 1), ('R', -1)):
        for b in ('clav', 'arm', 'fore', 'hand', 'thigh', 'calf', 'foot'): own[b + s] = OWN[b + 'L'] * (x, 1, 1)
        side = whole[whole[:, 0] * x > .6]
        for i, f in enumerate(FINGERS):
            line = []
            for a, z in LINES[f]: near = side[np.hypot(side[:, 0] * x - a, side[:, 2] - z) < .011]; line.append(V(a * x, (near[:, 1].min() + near[:, 1].max()) / 2, z))
            to = [V(j[0], -j[2], j[1]) for j in there[s]['joints'][i * 4:i * 4 + 4]]
            for j in range(3): own[f'{f}{j}{s}'], goal[f'{f}{j}{s}'] = line[j], to[j]
            ends[f + s] = (line[3], to[3])
        told(s, 'fingers of', [round(float(sum(np.linalg.norm(own_[1] - own_[0]) for own_ in ((own[f'{f}0{s}'], own[f'{f}1{s}']), (own[f'{f}1{s}'], own[f'{f}2{s}']), (own[f'{f}2{s}'], ends[f + s][0])))), 3) for f in FINGERS], 'become', [round(float(sum(np.linalg.norm(b - a) for a, b in ((goal[f'{f}0{s}'], goal[f'{f}1{s}']), (goal[f'{f}1{s}'], goal[f'{f}2{s}']), (goal[f'{f}2{s}'], ends[f + s][1])))), 3) for f in FINGERS])
    bones = list(own); at = {b: i for i, b in enumerate(bones)}
    # Which bone moves what, by the heat that each would give off through the closed skin.
    file = os.path.join(LIB, 'heat.npy'); follow = {'hips': 'spine', 'spine': 'chest', 'chest': 'neck', 'neck': 'head', 'clav': 'arm', 'arm': 'fore', 'fore': 'hand', 'hand': 'middle0', 'thigh': 'calf', 'calf': 'foot'}
    def tail(b):
        if b == 'head': return own[b] + (0, 0, .15)
        if b[:-1] == 'foot': return own[b] + (0.01 * np.sign(own[b][0]), -.17, -.05)
        for f in FINGERS:
            if b.startswith(f): return own[f'{f}{int(b[-2]) + 1}{b[-1]}'] if b[-2] != '2' else ends[f + b[-1]][0]
        return own[follow[b]] if b in follow else own[follow[b[:-1]] + b[-1]]
    if not os.path.exists(file) or '--again' in sys.argv:
        bpy.ops.wm.read_factory_settings(use_empty=True); big = 10   # in tenths, for the solver gives up on small parts
        me = bpy.data.meshes.new('whole'); me.from_pydata((whole * big).tolist(), [], tris.tolist()); o = bpy.data.objects.new('whole', me); bpy.context.scene.collection.objects.link(o); data = bpy.data.armatures.new('own'); arm = bpy.data.objects.new('own', data); bpy.context.scene.collection.objects.link(arm)
        bpy.context.view_layer.objects.active = arm; bpy.ops.object.mode_set(mode='EDIT')
        for b in bones: e = data.edit_bones.new(b); e.head, e.tail = own[b] * big, tail(b) * big
        bpy.ops.object.mode_set(mode='OBJECT'); o.select_set(True); arm.select_set(True); bpy.context.view_layer.objects.active = arm; bpy.ops.object.parent_set(type='ARMATURE_AUTO'); heat = np.zeros((len(whole), len(bones))); group = {g.index: at[g.name] for g in o.vertex_groups}
        for v in me.vertices:
            for g in v.groups: heat[v.index, group[g.group]] = g.weight
        np.save(file, heat); told('heat missed', int((heat.sum(1) < .01).sum()), 'corners')
    heat = np.load(file)
    # What it is made of, by its colour.
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=os.path.join(LIB, 'model.glb')); base = pixels(next(i for i in bpy.data.images if 'basecolor' in i.name))[..., :3]; uv = np.clip((d['given_uv'].mean(1) * 4096).astype(int), 0, 4095); c = base[uv[:, 1], uv[:, 0]]; mid = whole[tris].mean(1); x, y, z = np.abs(mid[:, 0]), mid[:, 1], mid[:, 2]
    warm = c[:, 0] - c[:, 2]; kind = np.ones(len(tris)); high = z > 1.44; hair = high & (warm > .07) & (c[:, 0] < .66) & ~((y < .02) & (z < 1.60)) & ((z > 1.70) | (y > .0) | (x > .062)); skin = ((high & (x < .13) & (warm > .1)) | (x > .5) & (warm > .12)) & ~hair; kind[skin] = 0; kind[hair] = 3; kind[(z < .17) & (warm > .03) | (z < .11)] = 2; kind[(z > .99) & (z < 1.09) & (warm > .15) & (x < .3)] = 2; kind[d['strap']] = 2
    e = np.sort(np.concatenate([tris[:, [0, 1]], tris[:, [1, 2]], tris[:, [2, 0]]]), 1); key = e[:, 0].astype(np.int64) * len(whole) + e[:, 1]; o_ = np.argsort(key, kind='stable'); fi = np.tile(np.arange(len(tris)), 3)[o_]; k = key[o_]; s_ = np.nonzero(k[1:] == k[:-1])[0]; fa, fb = fi[s_], fi[s_ + 1]
    for _ in range(10):   # single triangles do as their neighbours do
        n = np.zeros((len(tris), 4)); np.add.at(n, (fa, kind[fb].astype(int)), 1); np.add.at(n, (fb, kind[fa].astype(int)), 1); most = n.argmax(1); kind = np.where(n.max(1) >= 2, most, kind)
    told('kinds', np.bincount(kind.astype(int)).tolist()); of = np.zeros((len(whole), 4)); [np.add.at(of, (tris[:, j], kind.astype(int)), 1) for j in range(3)]; stuff = of.argmax(1)
    # Weights: heat, put right where he is stiff.
    w = heat.copy(); x, y, z = whole.T; ax = np.abs(x); only = lambda b: np.eye(len(bones))[at[b]]
    def mix(b, t):
        nonlocal w; t = np.asarray(t, float)[:, None]; w = w * (1 - t) + (only(b) if isinstance(b, str) else b) * t
    bad = w.sum(1) < .01
    if bad.any():
        kd = KDTree(int((~bad).sum())); ids = np.nonzero(~bad)[0]; [kd.insert(whole[i], j) for j, i in enumerate(ids)]; kd.balance(); w[bad] = w[[ids[kd.find(v)[1]] for v in whole[bad]]]
    w /= w.sum(1, keepdims=True); e2 = np.concatenate([e, e[:, ::-1]]); deg = np.maximum(np.bincount(e2[:, 0], minlength=len(w)), 1)[:, None]
    def even(times, where):
        nonlocal w
        for _ in range(times): s = np.zeros_like(w); np.add.at(s, e2[:, 0], w[e2[:, 1]]); w = np.where(where[:, None], w * .5 + s / deg * .5, w)
    even(6, ax < .60)
    chin = 1.548 + np.clip(y + .06, 0, .1) * .35; mix('head', (stuff == 0) * (ax < .12) * step(-.012, .012, z - chin) * step(1.50, 1.53, z)); t = step(1.60, 1.47, z) * (stuff == 3); mix('head', stuff == 3); mix('neck', t * .5); mix('head', step(1.60, 1.63, z))
    trunk = ax < .30; mix('hips', (1 - step(1.03, 1.13, z)) * step(.90, .99, z) * trunk)
    for s, m in (('L', x > 0), ('R', x < 0)): mix('calf' + s, m * step(.24, .165, z)); mix('foot' + s, m * step(.165, .10, z)); mix('fore' + s, m * step(.435, .455, ax) * (ax < .60) * (stuff == 1))
    w /= w.sum(1, keepdims=True)
    # Where each bone takes its part of the body.
    moves = {}
    for b in bones[:5]: moves[b] = (np.eye(3), own[b], goal[b], None)
    for s, sx in (('L', 1), ('R', -1)):
        g = lambda b: goal[b + s]; o_ = lambda b: own[b + s]; moves['clav' + s] = (np.eye(3), o_('arm'), g('arm'), None); moves['foot' + s] = (np.eye(3), o_('foot'), g('foot'), None)
        for a, b in (('thigh', 'calf'), ('calf', 'foot')): moves[a + s] = (swing(o_(b) - o_(a), g(b) - g(a)), o_(a), g(a), (o_(b) - o_(a), np.linalg.norm(g(b) - g(a)) / np.linalg.norm(o_(b) - o_(a))))
        Ra = swing(o_('fore') - o_('arm'), g('fore') - g('arm')); f0, f1 = o_('hand') - o_('fore'), g('hand') - g('fore'); Rf = swing(Ra @ f0, f1) @ Ra
        Rh = frame(goal['middle0' + s] - g('hand'), goal['index0' + s] - goal['pinky0' + s]) @ frame(own['middle0' + s] - o_('hand'), own['index0' + s] - own['pinky0' + s]).T
        rest = Rh @ Rf.T; axis = f1 / np.linalg.norm(f1); q = Matrix(rest.tolist()).to_quaternion(); turn = 2 * math.atan2(Vector(q[1:]).dot(Vector(axis)), q[0]); turn = (turn + math.pi) % (2 * math.pi) - math.pi; told(s, 'forearm turns', round(math.degrees(turn)), 'degrees')
        moves['arm' + s] = (Ra, o_('arm'), g('arm'), (o_('fore') - o_('arm'), np.linalg.norm(g('fore') - g('arm')) / np.linalg.norm(o_('fore') - o_('arm'))), (g('fore') - g('arm'), 0, turn * .3)); moves['fore' + s] = (Rf, o_('fore'), g('fore'), (f0, np.linalg.norm(f1) / np.linalg.norm(f0)), (f1, turn * .3, turn))
        palm0, palm1 = own['middle0' + s] - o_('hand'), goal['middle0' + s] - g('hand'); moves['hand' + s] = (Rh, o_('hand'), g('hand'), (palm0, np.linalg.norm(palm1) / np.linalg.norm(palm0)))
        for f in FINGERS:
            for j in range(3):
                a0, a1 = own[f'{f}{j}{s}'], goal[f'{f}{j}{s}']; b0, b1 = (own[f'{f}{j + 1}{s}'], goal[f'{f}{j + 1}{s}']) if j < 2 else ends[f + s]; moves[f'{f}{j}{s}'] = (swing(Rh @ (b0 - a0), b1 - a1) @ Rh, a0, a1, (b0 - a0, np.linalg.norm(b1 - a1) / np.linalg.norm(b0 - a0)))
    shape = {}
    def place(p, w):
        out = np.zeros_like(p)
        for b, (R, a0, a1, long, *twist) in moves.items():
            i = np.nonzero(w[:, at[b]] > 1e-5)[0]; q = p[i] - a0; along = np.zeros(len(i))
            if long: ax_ = long[0] / np.linalg.norm(long[0]); along = q @ ax_; q = q + np.outer(along * (long[1] - 1), ax_); along = along / np.linalg.norm(long[0])
            q = q @ R.T
            if twist:
                line, t0, t1 = twist[0]; k = line / np.linalg.norm(line); an = t0 + (t1 - t0) * np.clip(along, 0, 1); co, si = np.cos(an)[:, None], np.sin(an)[:, None]; q = q * co + np.cross(k, q) * si + np.outer(q @ k, k) * (1 - co)
            if b in shape: q = q @ shape[b][0].T + shape[b][1]
            out[i] += (q + a1) * w[i, at[b]][:, None]
        return out
    # His hands are thicker than those the grips were made for. The palm side goes where theirs was, and the back keeps some of its bulk.
    with bpy.data.libraries.load(os.path.join(ROOT, 'hero-hand-made', 'hero.blend')) as (had, get): get.objects = ['player']
    joints = np.array([[j[0], -j[2], j[1]] for j in there['L']['joints']]).reshape(5, 4, 3); was = girth(np.array([v.co for v in get.objects[0].data.vertices]), joints, goal['handL']); now = girth(place(whole, w), joints, goal['handL']); shape = {}
    for n, (u, v, thick, wide) in now.items():
        to_u, to_v = was[n][2] + (0, .004), was[n][3] + (-.0012, .0012); su, sv = np.clip((np.ptp(to_u) / np.ptp(thick), np.ptp(to_v) / np.ptp(wide)), .72, 1.04); A = np.eye(3) + (su - 1) * np.outer(u, u) + (sv - 1) * np.outer(v, v); o = u * (to_u[0] - thick[0] * su) + v * (to_v.mean() - wide.mean() * sv); flip = np.diag([-1., 1, 1]); shape[n + 'L'] = (A, o); shape[n + 'R'] = (flip @ A @ flip, flip @ o); told(n, 'thick', round(float(su), 2), 'wide', round(float(sv), 2))
    kd = KDTree(len(whole)); [kd.insert(v, i) for i, v in enumerate(whole)]; kd.balance()
    # The bones of the game: fingers count as the hand, and hand over to joints of their own in the game.
    game = list(P.BONES); share = np.zeros((len(bones), len(game)))
    for b in bones: f = next((f for f in FINGERS if b.startswith(f)), None); share[at[b], game.index(b if not f else ('hand' if f == 'thumb' else 'grip') + b[-1])] = 1
    bpy.ops.wm.read_factory_settings(use_empty=True); groups = {'player': ['body', 'shirt', 'face', 'lids', 'eyes', 'brows', 'lashes'], 'player.band': ['band'], 'player.shades': ['shades']}; stiff = {'face', 'lids', 'eyes', 'brows', 'lashes', 'shades'}; made = []; spots = {'L': [], 'R': []}
    for name, many in groups.items():
        PP, FF, UU, WW, KK = [], [], [], [], []; n = 0
        for k in many:
            p, f = d[k + '.p'], d[k + '.f']; near = np.array([[(i, dist) for _, i, dist in kd.find_n(v, 4)] for v in p]); i = near[..., 0].astype(int); q = 1 / (near[..., 1] + 1e-6); q /= q.sum(1, keepdims=True); wk = np.where(near[:, :1, 1] < 1e-6, w[i[:, 0]], (w[i] * q[..., None]).sum(1))
            if k in stiff: wk = np.repeat(only('head')[None], len(p), 0)
            if k == 'band': wk = np.where(((p[:, 2] < 1.12) & (p[:, 0] < -.12))[:, None], wk * (1 - step(1.12, 1.07, p[:, 2]))[:, None] + only('hips') * step(1.12, 1.07, p[:, 2])[:, None], wk)
            kk = {'face': 0, 'lids': 0, 'eyes': 4, 'brows': 3, 'lashes': 3, 'band': 2, 'shades': 2}.get(k); kk = stuff[i[:, 0]] if k == 'body' else np.where(p[:, 2] < 1.0, 1, 1) if k == 'shirt' else np.full(len(p), kk)
            PP.append(place(p, wk)); FF.append(f + n); UU.append(sheet[k]); WW.append(wk); KK.append(kk); n += len(p)
        p, f, uv, wk, kk = np.concatenate(PP), np.concatenate(FF), np.concatenate(UU), np.concatenate(WW), np.concatenate(KK); me = bpy.data.meshes.new(name); me.from_pydata(p.tolist(), [], f.tolist()); me.polygons.foreach_set('use_smooth', [True] * len(f)); me.uv_layers.new(name='UVMap').data.foreach_set('uv', uv.astype(np.float32).ravel())
        a = me.color_attributes.new('Kind', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', np.stack([kk / 4, kk * 0, kk * 0, kk * 0 + 1], 1).astype(np.float32).ravel()); me.color_attributes.active_color = a; o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); gw = wk @ share; gw = np.where(gw >= np.maximum(np.sort(gw, 1)[:, -4][:, None], .01), gw, 0); gw /= gw.sum(1, keepdims=True)
        for j, b in enumerate(game):
            vg = o.vertex_groups.new(name=b)
            for v in np.nonzero(gw[:, j])[0]: vg.add([int(v)], float(gw[v, j]), 'REPLACE')
        made.append(o); told(name, len(f), 'triangles, from', p.min(0).round(3).tolist(), 'to', p.max(0).round(3).tolist())
        if name == 'player' and os.path.exists(os.path.join(LIB, 'press.npy')):   # makes room for the guns, see press.py
            deep = np.load(os.path.join(LIB, 'press.npy'))
            if len(deep) == len(p): p = p + deep; me.vertices.foreach_set('co', p.astype(np.float32).ravel()); me.update(); told('made room for the guns, at most', np.linalg.norm(deep, axis=1).max().round(4))
            else: told('press.npy is of another cut, so it is left out')
        if name == 'player':
            for s in 'LR':
                own_ = np.array([at[f'{x_}{j}{s}'] for x_ in FINGERS for j in range(3)]); all_ = wk[:, own_].sum(1) + wk[:, at['hand' + s]]
                for v in np.nonzero(all_ > .02)[0]: best = sorted(((wk[v, i] / all_[v], j) for j, i in enumerate(own_)), reverse=True)[:3]; spots[s].append([*(round(float(q), 5) for q in (p[v, 0], p[v, 2], -p[v, 1])), *[q for a_, j in best if a_ > .02 for q in (j, round(float(a_), 3))]])
    arm = P.skeleton('player', {k: Vector(v) for k, v in have['joints'].items()}, {k: Vector(v) for k, v in have['tips'].items()})
    for o in made: o.parent = arm; o.modifiers.new('Armature', 'ARMATURE').object = arm
    json.dump({s: {'joints': there[s]['joints'], 'skin': spots[s]} for s in 'LR'}, open(os.path.join(LIB, 'fingers.json'), 'w'), separators=(',', ':')); told('spots on the hands', {s: len(v) for s, v in spots.items()}); bpy.ops.wm.save_as_mainfile(filepath=os.path.join(LIB, 'hero.blend'), compress=True)


if __name__ == '__main__': main()
