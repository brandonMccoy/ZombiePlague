"""Bodies of the splash film and how they move: recorded movement on the game's joints, arms that reach, guns that are held, dogs.
Turns are written on the game's axes (x to its left, y up, z the way it faces), which are also the axes of every bone here."""
import base64, json, math, os
import numpy as np
import bpy
from mathutils import Euler, Matrix, Quaternion, Vector
from look import ROOT, person, painted, Net

MODELS = os.path.join(ROOT, 'src', 'assets', 'models')
RAW = os.path.join(ROOT, 'art', 'renders', 'splash')
FPS = 30
PARENT = dict(hips=None, spine='hips', chest='spine', neck='chest', head='neck')
for S in 'LR':
    PARENT |= {'clav' + S: 'chest', 'arm' + S: 'clav' + S, 'fore' + S: 'arm' + S, 'hand' + S: 'fore' + S, 'grip' + S: 'hand' + S, 'thigh' + S: 'hips', 'calf' + S: 'thigh' + S, 'foot' + S: 'calf' + S}
JOINTS = ['hips', 'spine', 'chest', 'neck', 'head', 'clavL', 'armL', 'foreL', 'handL', 'gripL', 'clavR', 'armR', 'foreR', 'handR', 'gripR', 'thighL', 'calfL', 'footL', 'thighR', 'calfR', 'footR']
TOWARD = {}
for S in 'LR': TOWARD |= {'arm' + S: 'fore' + S, 'fore' + S: 'hand' + S, 'hand' + S: 'grip' + S, 'grip' + S: 'tip.grip' + S, 'thigh' + S: 'calf' + S, 'calf' + S: 'foot' + S}
MOVED = [j for j in JOINTS if not j.startswith('grip')]
DOWN, X, Y, Z = Vector((0, -1, 0)), Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))
to_game = lambda v: Vector((v.x, v.z, -v.y))
to_world = lambda v: Vector((v.x, -v.z, v.y))
clamp = lambda x, a=0., b=1.: max(a, min(b, x))
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(clamp((x - a) / (b - a)))
lerp = lambda a, b, k: a + (b - a) * k


def bend(x, y=0., z=0.):
    """Three's YXZ order: tip forward by x, turn left by y, lean by z."""
    return Quaternion(Y, y) @ Quaternion(X, x) @ Quaternion(Z, z)


def basis(x, y, z): return Matrix((x, y, z)).transposed().to_quaternion()


def limb(along, front):
    up = (-along).normalized()
    ahead = (front - up * front.dot(up)).normalized()
    return basis(up.cross(ahead), up, ahead)


# ---------------------------------------------------------------- recordings
class Clip:
    def __init__(self, seconds, travel, rows): self.seconds, self.travel, self.rows = seconds, travel, rows


CLIPS = {}
def load_clips():
    d = json.load(open(os.path.join(MODELS, 'moves.json')))
    whole, at, size = np.frombuffer(base64.b64decode(d['data']), np.int16).astype(np.float64), 0, 3 + len(MOVED) * 4
    for c in d['list']:
        rows = whole[at:at + c['frames'] * size].reshape(-1, size).copy()
        at += c['frames'] * size
        rows[:, :3] /= 8192; rows[:, 3:] /= 32767
        CLIPS[c['name']] = Clip(c['seconds'], c['travel'], rows)
    extra = os.path.join(RAW, 'moves.json')
    if os.path.exists(extra):
        for c in json.load(open(extra)): CLIPS[c['name']] = Clip(c['seconds'], c['travel'], np.array(c['rows']))


class Pose:
    def __init__(self): self.turn, self.hips = {j: Quaternion() for j in JOINTS}, Vector()

    @staticmethod
    def of(name, u, loop=True):
        c, p = CLIPS[name], Pose()
        n = len(c.rows)
        f = (u % 1) * n if loop else clamp(u) * (n - 1)
        i = int(f) % n
        a, b, k = c.rows[i], c.rows[(i + 1) % n if loop else min(i + 1, n - 1)], f - int(f)
        p.hips = Vector(a[:3] + (b[:3] - a[:3]) * k)
        for m, j in enumerate(MOVED):
            s = 3 + m * 4
            q, r = (Quaternion((v[s + 3], v[s], v[s + 1], v[s + 2])) for v in (a, b))
            p.turn[j] = q.slerp(r, k)
        return p

    def blend(self, o, k, parts=None):
        if k <= 0: return self
        if parts is None: self.hips = self.hips.lerp(o.hips, k)
        for j in parts or JOINTS: self.turn[j] = self.turn[j].slerp(o.turn[j], k)
        return self

    def add(self, j, q): self.turn[j] = q @ self.turn[j]


ARMS = {S: ['clav' + S, 'arm' + S, 'fore' + S, 'hand' + S, 'grip' + S] for S in 'LR'}
UPPER = ['spine', 'chest', 'neck', 'head', *ARMS['L'], *ARMS['R']]


# ---------------------------------------------------------------- people
def append(blend, kind, names):
    with bpy.data.libraries.load(blend, link=False) as (src, dst): setattr(dst, kind, [n for n in getattr(src, kind) if n in names])
    return getattr(dst, kind)


MADE = {}
def curves(owner, path, table, frames, join=1):
    """Writes one value per frame quickly. table: frames by channels. join 1 draws lines between frames, 0 jumps."""
    a = owner.animation_data or owner.animation_data_create()
    if not a.action: a.action = bpy.data.actions.new(owner.name)
    for i in range(table.shape[1]):
        fc = a.action.fcurve_ensure_for_datablock(owner, path, index=i)
        fc.keyframe_points.clear()
        fc.keyframe_points.add(len(frames))
        fc.keyframe_points.foreach_set('co', np.stack([frames, table[:, i]], 1).astype(np.float32).ravel())
        fc.keyframe_points.foreach_set('interpolation', np.full(len(frames), join, np.int32))
        fc.update()


class Person:
    def __init__(self, look, rot=1., size=1., seed=0.):
        if look not in MADE:
            mesh, rig = append(os.path.join(RAW, 'cast.blend'), 'objects', [look, look + '.rig'])
            if mesh.type != 'MESH': mesh, rig = rig, mesh
            at = {b.name: to_game(b.head_local) for b in rig.data.bones}
            co = np.empty(len(mesh.data.vertices) * 3, np.float32); mesh.data.vertices.foreach_get('co', co)
            mesh.data.attributes.new('rest', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', co)
            spots = {'mouth': tuple(to_world(at['head'] + Vector((0, .035, .1)))), 'hand': tuple(to_world(at['gripL']))}
            mesh.data.materials.clear(); mesh.data.materials.append(person(look, rot, spots, .75 if rot else .35))
            MADE[look] = (mesh, rig, at)
        mesh, rig, self.at = MADE[look]
        self.rig, self.mesh = rig.copy(), mesh.copy()
        self.mesh.data = mesh.data.copy(); self.mesh.data.materials[0] = mesh.data.materials[0]
        bpy.context.collection.objects.link(self.rig); bpy.context.collection.objects.link(self.mesh)
        self.mesh.parent = self.rig
        for m in list(self.mesh.modifiers): self.mesh.modifiers.remove(m)
        self.mesh.modifiers.new('bones', 'ARMATURE').object = self.rig
        self.look, self.size = look, size
        self.fix = {j: (self.at[TOWARD[j]] - self.at[j]).normalized().rotation_difference(DOWN) if j in TOWARD else Quaternion() for j in JOINTS}
        self.unfix = {j: q.inverted() for j, q in self.fix.items()}
        self.leg = (self.at['thighL'] - self.at['calfL']).length + (self.at['calfL'] - self.at['footL']).length
        self.keys = []

    def solve(self, p):
        """Where each joint is and how it is turned, in the space of the body."""
        pos, turn = {}, {}
        for j in JOINTS:
            up = PARENT[j]
            turn[j] = p.turn[j].copy() if not up else turn[up] @ p.turn[j]
            pos[j] = self.at['hips'] + p.hips * self.leg if not up else pos[up] + (turn[up] @ self.fix[up]) @ (self.at[j] - self.at[up])
        return pos, turn

    def chest_to(self, p, target):
        q = p.turn['hips'].inverted() @ target
        p.turn['spine'] = Quaternion().slerp(q, .45)
        p.turn['chest'] = p.turn['spine'].inverted() @ q

    def look_to(self, p, target):
        _, g = self.solve(p)
        q = g['chest'].inverted() @ target
        p.turn['neck'] = Quaternion().slerp(q, .4)
        p.turn['head'] = p.turn['neck'].inverted() @ q

    def arm_to(self, p, S, target, elbow, hand, curl):
        """Bends an arm to put its wrist at a spot in the space of the body."""
        out, at = 1 if S == 'L' else -1, self.at
        p.turn['clav' + S] = bend(0, out * -.16, out * .05)
        pos, g = self.solve(p)
        sh, upper, lower = pos['arm' + S], (at['arm' + S] - at['fore' + S]).length, (at['fore' + S] - at['hand' + S]).length
        reach = target - sh
        d = clamp(reach.length, .12, (upper + lower) * .995)
        reach.normalize()
        x = (upper ** 2 - lower ** 2 + d * d) / (2 * d)
        pole = (elbow - reach * elbow.dot(reach)).normalized()
        el = reach * x + pole * math.sqrt(max(0, upper ** 2 - x * x))
        a = limb(el, -pole)
        wrist = reach * d - el
        f = limb(wrist, -elbow).slerp(limb(wrist, hand @ Z), .5)
        base = g['clav' + S]
        p.turn['arm' + S], p.turn['fore' + S], p.turn['hand' + S] = base.inverted() @ a, a.inverted() @ f, f.inverted() @ hand
        p.turn['grip' + S] = bend(0, 0, -out * curl)

    def arm_at(self, p, S, lift, spread, elbow, drop=.2, curl=.5, k=1.):
        o = Pose(); out = 1 if S == 'L' else -1
        o.turn['clav' + S] = bend(0, out * -.12 * clamp(lift, 0, 1.5), out * .03 * lift)
        o.turn['arm' + S] = Quaternion(X, -lift) @ Quaternion(Z, out * spread)
        o.turn['fore' + S], o.turn['hand' + S], o.turn['grip' + S] = bend(-elbow), bend(drop), bend(0, 0, -out * curl)
        p.blend(o, k, ARMS[S])

    def key(self, p, where, face, tilt=None, scream=0.):
        """`where` is on the ground, metres; `face` radians, 0 looks toward -y. tilt turns the whole body about its feet."""
        turns = [self.unfix[PARENT[j]] @ p.turn[j] @ self.fix[j] if PARENT[j] else p.turn[j] @ self.fix[j] for j in JOINTS]
        root = Quaternion((0, 0, 1), face)
        if tilt is not None: root = tilt @ root
        self.keys.append((turns, p.hips * self.leg, Vector(where), root, scream))

    def world(self, where, face, v): return Vector(where) + Quaternion((0, 0, 1), face) @ (to_world(v) * self.size)

    def write(self, first=1):
        frames = np.arange(first, first + len(self.keys))
        self.rig.rotation_mode = 'QUATERNION'
        for i, j in enumerate(JOINTS):
            self.rig.pose.bones[j].rotation_mode = 'QUATERNION'
            curves(self.rig, f'pose.bones["{j}"].rotation_quaternion', steady([k[0][i] for k in self.keys]), frames)
        curves(self.rig, 'pose.bones["hips"].location', np.array([k[1] for k in self.keys]), frames)
        curves(self.rig, 'location', np.array([k[2] for k in self.keys]), frames)
        curves(self.rig, 'rotation_quaternion', steady([k[3] for k in self.keys]), frames)
        curves(self.mesh.data.shape_keys, 'key_blocks["scream"].value', np.array([[k[4]] for k in self.keys]), frames)
        self.rig.scale = (self.size,) * 3


def steady(qs):
    out = [np.array(qs[0])]
    for q in qs[1:]:
        q = np.array(q)
        out.append(-q if q @ out[-1] < 0 else q)
    return np.array(out)


# ---------------------------------------------------------------- guns
def hold_at(spot, fingers, palm, curl):
    f = Vector(fingers).normalized(); q = Vector(palm); q = (q - f * q.dot(f)).normalized()
    return Vector(spot) - f * .085 - q * .022, basis(-q, -f, q.cross(f)), curl


RIGHT = (Vector((-.018, -.055, -.09)), bend(-1.45), 1.15)
LEFT = {'rifle': hold_at((.012, -.025, .33), (-.75, .05, .65), (-.35, 1, 0), 1.25), 'shotgun': hold_at((.012, -.027, .32), (-.75, .05, .65), (-.35, 1, 0), 1.25)}
MUZZLE = {'rifle': .8, 'shotgun': .84, 'pistol': .32}


class Gun:
    def __init__(self, kind):
        o, = append(os.path.join(ROOT, 'art', 'zombieplague.blend'), 'objects', [kind])
        self.kind, self.o = kind, o
        bpy.context.collection.objects.link(o)
        o.data = o.data.copy(); o.data.materials.clear(); o.data.materials.append(bpy.data.materials.get('gunmetal') or painted('gunmetal', True))
        for f in o.data.polygons: f.material_index = 0
        o.rotation_mode, self.keys = 'QUATERNION', []

    def key(self, where, q): self.keys.append((Vector(where), q))

    def write(self, first=1):
        frames = np.arange(first, first + len(self.keys))
        curves(self.o, 'location', np.array([k[0] for k in self.keys]), frames)
        curves(self.o, 'rotation_quaternion', steady([k[1] for k in self.keys]), frames)


AXES = Quaternion((1, 0, 0), math.pi / 2)  # game axes to Blender's
def turn_world(q): return AXES @ q @ AXES.inverted()


def hold(who, p, gun, yaw, pitch, kick=0., low=0., stock=(-.12, .13, .40), eyes=None):
    """Brings the gun to the shoulder, pointed `yaw` left and `pitch` down of ahead. Gives back the grip and the turn, on game axes.
    low 0..1 drops it to the hip."""
    aim = bend(pitch - kick * .05, yaw)
    who.chest_to(p, aim @ bend(.14, -.45 + kick * -.06, 0))
    who.look_to(p, aim @ bend(.1 - low * .1, -.05, -.16 * (1 - low)) if eyes is None else bend(eyes[1], eyes[0], eyes[2] if len(eyes) > 2 else 0))
    pos, _ = who.solve(p)
    s = Vector(stock) + Vector((0, -.22 * low, -.06 * low)) - Vector((0, -.012, .05)) * kick
    grip = pos['chest'] + aim @ s
    for S, (w, t, c) in (('R', RIGHT), ('L', LEFT[gun.kind])):
        who.arm_to(p, S, grip + aim @ w, aim @ Vector((-.8, -1, -.35) if S == 'R' else (.75, -1, 0)), aim @ t, c)
    return grip, aim


# ---------------------------------------------------------------- the dog, as in src/view/hound.ts
DOG = {
    'hips': ('', 0, .61, -.3, 0, .61, -.42), 'spine': ('hips', 0, .62, -.24, 0, .6, -.1), 'chest': ('spine', 0, .6, -.04, 0, .57, .2), 'neck': ('chest', 0, .65, .27, 0, .78, .4), 'head': ('neck', 0, .81, .425, 0, .825, .64), 'jaw': ('head', 0, .795, .47, 0, .735, .61),
    'tail1': ('hips', 0, .635, -.41, 0, .53, -.5), 'tail2': ('tail1', 0, .53, -.5, 0, .41, -.555), 'tail3': ('tail2', 0, .41, -.555, 0, .28, -.6)}
for S, m in (('L', 1), ('R', -1)):
    DOG |= {'scap' + S: ('chest', m * .055, .67, .17), 'arm' + S: ('scap' + S, m * .088, .54, .262), 'fore' + S: ('arm' + S, m * .096, .435, .145), 'wrist' + S: ('fore' + S, m * .09, .19, .165), 'fingers' + S: ('wrist' + S, m * .09, .05, .185),
            'thigh' + S: ('hips', m * .068, .595, -.315), 'shin' + S: ('thigh' + S, m * .098, .415, -.235), 'hock' + S: ('shin' + S, m * .092, .22, -.42), 'toes' + S: ('hock' + S, m * .092, .055, -.385)}
DAT = {b: Vector(v[1:4]) for b, v in DOG.items()}
LIMBS = [((None, 'thighL', 'shinL', 'hockL', 'toesL'), False, 0), ((None, 'thighR', 'shinR', 'hockR', 'toesR'), False, .1), (('scapR', 'armR', 'foreR', 'wristR', 'fingersR'), True, .46), (('scapL', 'armL', 'foreL', 'wristL', 'fingersL'), True, .57)]
CHASE = dict(rise=-.045, pitch=0, neck=.42, head=-.3, jaw=.02, tail=.75, reachF=0, liftF=0, reachH=0, liftH=0, gait=1)
LEAP = dict(rise=.07, pitch=-.22, neck=.3, head=-.12, jaw=.55, tail=1.15, reachF=.36, liftF=.3, reachH=-.36, liftH=.13, gait=0)


# The film was made with the dog of art/dog.py.
DOGS = os.path.join(MODELS, '..', '..', '..', 'art', 'library', 'dog', 'hand-made')


def dog_mesh(coat):
    d = json.load(open(os.path.join(DOGS, 'dog.json')))
    raw = lambda k, t: np.frombuffer(base64.b64decode(d[k]), t)
    co, uv, bone, w, idx = raw('position', np.float32).reshape(-1, 3), raw('uv', np.uint16).reshape(-1, 2) / 65535, raw('joints', np.uint8).reshape(-1, 4), raw('weights', np.uint8).reshape(-1, 4) / 255, raw('index', np.uint16).reshape(-1, 3)
    me = bpy.data.meshes.new('dog')
    me.from_pydata([(x, -z, y) for x, y, z in co.tolist()], [], idx.tolist())
    layer = me.uv_layers.new(name='UVMap').data
    loops = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', loops)
    st = uv[loops].copy(); st[:, 1] = 1 - st[:, 1]
    layer.foreach_set('uv', st.astype(np.float32).ravel())
    n = raw('normal', np.int16).reshape(-1, 3) / 32767
    me.normals_split_custom_set_from_vertices(np.stack([n[:, 0], -n[:, 2], n[:, 1]], 1).tolist())
    o = bpy.data.objects.new('dog', me)
    names = list(d['bones'])
    for i, b in enumerate(names):
        g = o.vertex_groups.new(name=b)
        for c in range(4):
            for v in np.nonzero((bone[:, c] == i) & (w[:, c] > 0))[0]: g.add([int(v)], float(w[v, c]), 'ADD')
    k = Net('coat')
    pic = k.picture(os.path.join(DOGS, f'{coat}.webp'), out=None)
    rel = k.node('ShaderNodeSeparateColor', None, i0=k.picture(os.path.join(DOGS, 'relief.webp'), False))
    x, y = k.sub(k.mul(rel.outputs[0], 2), 1), k.sub(1, k.mul(rel.outputs[1], 2))
    z = k.math('SQRT', k.max(.05, k.sub(1, k.add(k.mul(x, x), k.mul(y, y)))))
    half = lambda v: k.add(k.mul(v, .5), .5)
    nm = k.node('ShaderNodeNormalMap', Strength=1.2, Color=k.node('ShaderNodeCombineColor', i0=half(x), i1=half(y), i2=half(z)))
    tint = np.frombuffer(base64.b64decode(d[coat]), np.uint8).reshape(-1, 3) / 255
    me.color_attributes.new('Coat', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.concatenate([tint ** 2, np.ones((len(tint), 1))], 1).astype(np.float32).ravel())
    coat_ = k.mix(1., pic.outputs[0], k.node('ShaderNodeVertexColor', sets={'layer_name': 'Coat'}), 'MULTIPLY')
    s = k.surface(Base_Color=k.mix(.45, coat_, (0, 0, 0)), Roughness=k.mul(rel.outputs[2], .75), Normal=nm)
    me.materials.append(k.finish(k.node('ShaderNodeMixShader', i0=k.step(.42, .6, pic.outputs[1]), i1=k.node('ShaderNodeBsdfTransparent'), i2=s)))
    return o


flat = lambda v: complex(v.y, v.z)  # up and forward; turning by t tips the nose down
turned = lambda c, t: c * complex(math.cos(t), math.sin(t))
angle = lambda c: math.atan2(c.imag, c.real)
wrap = lambda a: a - math.tau * round(a / math.tau)


class Dog:
    def __init__(self, coat='coat1', size=1.16):
        self.mesh = dog_mesh(coat); bpy.context.collection.objects.link(self.mesh)
        data = bpy.data.armatures.new('dog.bones'); self.rig = bpy.data.objects.new('dog.rig', data)
        bpy.context.collection.objects.link(self.rig)
        bpy.context.view_layer.objects.active = self.rig
        bpy.ops.object.mode_set(mode='EDIT')
        for b in DOG:
            e = data.edit_bones.new(b); e.head = to_world(DAT[b]); e.tail = e.head + Vector((0, 0, .05)); e.roll = 0
            if DOG[b][0]: e.parent = data.edit_bones[DOG[b][0]]
        bpy.ops.object.mode_set(mode='OBJECT')
        self.mesh.parent = self.rig; self.mesh.modifiers.new('bones', 'ARMATURE').object = self.rig
        eye = Net('dogeye'); eye = eye.finish(eye.surface(Base_Color=(.7, .68, .45), Roughness=.05, Emission_Color=(.6, .75, .3), Emission_Strength=.6))
        for m in (-1, 1):
            bpy.ops.mesh.primitive_uv_sphere_add(radius=.0112, segments=16, ring_count=10, location=to_world(Vector((m * .0375, .857, .5305))))
            o = bpy.context.object; o.data.materials.append(eye)
            g = o.vertex_groups.new(name='head'); g.add(range(len(o.data.vertices)), 1, 'ADD')
            bpy.ops.object.transform_apply(location=True)
            o.parent = self.rig; o.modifiers.new('bones', 'ARMATURE').object = self.rig
        self.size, self.keys = size, []

    def key(self, where, face, phase, air=0., bound=1., tilt=0., shake=0., t=0.):
        """phase counts bounds, air 0..1 turns a gallop into a leap."""
        now = {k: lerp(CHASE[k], LEAP[k], air) for k in CHASE}
        g, beat, going = {}, phase * math.tau, now['gait']
        flex = math.sin(beat - .5) * bound * going
        g['hips'] = now['pitch'] - flex * .3; g['spine'] = now['pitch'] + flex * .04; g['chest'] = now['pitch'] + flex * .26
        g['neck'] = g['chest'] * .35 + now['neck'] - flex * .1; g['head'] = g['neck'] + now['head'] - flex * .05
        g['jaw'] = g['head'] + now['jaw'] + math.sin(t * 9) * .05 + .12
        wag, lift = math.sin(beat - 1.2) * .25 * bound * going, now['tail']
        g['tail1'] = g['hips'] + lift * .8 + wag; g['tail2'] = g['tail1'] + lift * .3 + wag; g['tail3'] = g['tail2'] + lift * .1 + wag
        pelvis = complex(DAT['hips'].y + now['rise'] + math.cos(beat + .6) * .045 * bound * going, DAT['hips'].z)
        spine = pelvis + turned(flat(DAT['spine']) - flat(DAT['hips']), g['hips']); chest = spine + turned(flat(DAT['chest']) - flat(DAT['spine']), g['spine'])
        stride, duty = lerp(.72, 1.75, bound), lerp(.62, .27, bound)
        for (girdle, upper, lower, cannon, paw), front, lag in LIMBS:
            p = (phase + 1 - lag) % 1; up = 0
            if p < duty: along = .5 - p / duty
            else:
                s = (p - duty) / (1 - duty); along = -.5 + smooth(0, 1, s); up = math.sin(s * math.pi) ** 1.3 * (.2 if front else .17) * bound
            along *= duty * stride * going; up *= going
            rest, off, rise = flat(DAT[paw]), now['reachF' if front else 'reachH'], now['liftF' if front else 'liftH']
            foot = rest + complex(up + rise, along + off)
            if girdle:
                top = chest + turned(flat(DAT[girdle]) - flat(DAT['chest']), g['chest'])
                g[girdle] = g['chest'] - (along + off) * .75
                start = top + turned(flat(DAT[upper]) - flat(DAT[girdle]), g[girdle]); base = g[girdle]
            else: start = pelvis + turned(flat(DAT[upper]) - flat(DAT['hips']), g['hips']); base = g['hips']
            fold = clamp(-(along + off) * 1.5, -.35, .9) + (up + rise * .3) * (6.5 if front else 3.5)
            joint = foot - turned(rest - flat(DAT[cannon]), fold)
            u, l = flat(DAT[lower]) - flat(DAT[upper]), flat(DAT[cannon]) - flat(DAT[lower]); a, b, to = abs(u), abs(l), joint - start
            d = clamp(abs(to), abs(a - b) + .02, (a + b) * .995); op = math.acos(clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1))
            way = angle(to) + (op if front else -op); elbow = start + turned(a, way); end = start + turned(d, angle(to))
            g[upper] = base + wrap(way - angle(u) - base); g[lower] = g[upper] + wrap(angle(end - elbow) - angle(l) - g[upper])
            g[cannon] = fold; g[paw] = fold * (1.15 if up + rise > .02 else 0)
        turns = {b: bend(g[b] - (g[DOG[b][0]] if DOG[b][0] else 0)) for b in DOG}
        turns['neck'] = turns['neck'] @ bend(0, shake * .4, shake * .15); turns['head'] = turns['head'] @ bend(0, shake * .3, shake * .4)
        self.keys.append(([turns[b] for b in DOG], Vector((0, pelvis.real, pelvis.imag)) - DAT['hips'], Vector(where), Quaternion((0, 0, 1), face) @ Quaternion((1, 0, 0), tilt)))

    def write(self, first=1):
        frames = np.arange(first, first + len(self.keys))
        self.rig.rotation_mode = 'QUATERNION'
        for i, b in enumerate(DOG):
            self.rig.pose.bones[b].rotation_mode = 'QUATERNION'
            curves(self.rig, f'pose.bones["{b}"].rotation_quaternion', steady([k[0][i] for k in self.keys]), frames)
        curves(self.rig, 'pose.bones["hips"].location', np.array([k[1] for k in self.keys]), frames)
        curves(self.rig, 'location', np.array([k[2] for k in self.keys]), frames)
        curves(self.rig, 'rotation_quaternion', steady([k[3] for k in self.keys]), frames)
        self.rig.scale = (self.size,) * 3
