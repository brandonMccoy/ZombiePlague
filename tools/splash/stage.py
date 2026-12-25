"""Stages and renders the shots of the splash film.
    blender --background --python tools/splash/stage.py -- <shot> [frames=1,10,20] [size=960x540] [samples=32] [to=folder] [resume] [draft] [save]
Pictures go to art/renders/splash/frames/<shot>. Shots are the functions named shot_*; ORDER says how they follow each other."""
import os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); sys.dont_write_bytecode = True
import bpy, math, random
import numpy as np
from mathutils import Matrix, Quaternion, Vector, noise
import street, bodies
from bodies import *
from look import Net, plain, ROOT

UP = Vector((0, 0, 1))
rnd = random.Random(3)
heading = lambda a, b: math.atan2(b[0] - a[0], -(b[1] - a[1]))
ahead = lambda f: Vector((math.sin(f), -math.cos(f), 0))
wob = lambda t, s: noise.noise(Vector((t, s * 7.31, s * 3.7)))


# ---------------------------------------------------------------- the dead
class Zombie(Person):
    """Runs from `start` to `goal`, claws at what is there, and falls if shot."""
    def __init__(self, look, clip, start, goal, speed, stop=.9, u=None, size=1., reach=4., hit=None, dies=True, push=0., fierce=1., wait=0.):
        super().__init__(look, 1., size)
        self.seed = rnd.random() * 90
        self.clip, self.start, self.goal, self.speed, self.stop, self.u, self.reach = clip, Vector((*start, 0)), Vector((*goal, 0)), speed, stop, rnd.random() if u is None else u, reach
        self.hit, self.dies, self.push, self.fierce, self.wait = hit, dies, push, fierce, wait

    def act(self, t):
        s, to = self.seed, self.goal - self.start
        far, way = to.length, to.normalized()
        go = max(0, t - self.wait) * self.speed
        dead = self.hit is not None and self.dies and t > self.hit
        if dead:
            d = t - self.hit
            go = (self.hit - self.wait) * self.speed + self.speed * .35 * (1 - math.exp(-3 * d)) - self.push * (1 - math.exp(-4 * d))
        end = far - self.stop
        if go > end - .3 and not dead: go = end - .3 * math.exp(-(go - end + .3) / .3)
        at = self.start + way * go + way.cross(UP) * wob(t * 1.3, s) * .14
        u = self.u + go / (CLIPS[self.clip].travel * self.leg * self.size) + t * .15
        p = Pose.of(self.clip, u)
        near = max(smooth(self.reach, self.reach * .45, far - go), .5 + .3 * wob(t, s + 20)) * self.fierce
        lean = .16 + .1 * math.sin(s * 9) + .1 * near
        p.add('spine', bend(lean, .2 * wob(t * 2, s + 30))); p.add('chest', bend(lean * .7, 0, .25 * wob(t * 2.2, s + 33)))
        for S, k in (('L', 0), ('R', 5)):
            c = math.sin(t * 8.5 + s + k)
            self.arm_at(p, S, 1.6 + .28 * c, .28 - .25 * wob(t * 2, s + k), .55 + .45 * math.sin(t * 10 + s * 2 + k), -.35 - .3 * c, .55 + .35 * c, near)
        q = Pose(); q.turn = {j: v.copy() for j, v in p.turn.items()}
        self.look_to(q, bend(-.12 + .16 * wob(t * 3, s + 9), .3 * wob(t * 2.4, s + 3), .5 * wob(t * 1.9, s + 5)))
        p.blend(q, .85, ['neck', 'head'])
        tilt = None
        if self.hit is not None and t > self.hit:
            d = t - self.hit; k = math.exp(-5 * d) * min(1, d * 30)
            p.add('chest', bend(-.75 * k, (.7 if s % 2 > 1 else -.7) * k, .2 * k)); p.add('spine', bend(-.35 * k)); p.add('head', bend(-.7 * k))
            if self.dies:
                a = min(1.46, 5.2 * d * d + .5 * d)
                back = -way if self.push >= 0 else way
                tilt = Quaternion(Vector((-back.y, back.x, 0)), a)
                w = smooth(0, .35, d)
                for S, k in (('L', .3), ('R', -.2)): self.arm_at(p, S, 1.2 + 1.1 * w + k, .8 * w, .6, 0, .3, w)
                p.add('thighL', bend(-.7 * w)); p.add('calfL', bend(.9 * w)); p.add('calfR', bend(.5 * w))
                p.hips.y -= .1 * w
                at.z += .1 * w
        self.at_, self.pose = at, p
        self.key(p, at, heading((0, 0), way), tilt, clamp(.55 + .6 * math.sin(t * 5 + s) + .3 * near))


class Thrown(Person):
    """Blown off its feet from a spot, tumbling."""
    def __init__(self, look, start, speed, spin, size=1., wait=0.):
        super().__init__(look, 1., size); self.start, self.v, self.spin, self.seed, self.wait = Vector(start), Vector(speed), spin, rnd.random() * 50, wait
    def act(self, t):
        t = max(0, t - self.wait); s = self.seed
        p = Pose.of('runner1', s + t * .4)
        for S, k in (('L', 1), ('R', 4)):
            self.arm_at(p, S, 1.6 + math.sin(t * 7 + s + k), 1.0 + .4 * math.sin(t * 6 + k), .6, 0, .3)
            p.turn['thigh' + S] = bend(-.5 - .8 * math.sin(t * 6 + s + k), 0, .35 if S == 'L' else -.35); p.turn['calf' + S] = bend(.9 + .4 * math.sin(t * 5 + k))
        p.hips = Vector()
        at = self.start + self.v * t + Vector((0, 0, -4.9 * t * t)); at.z = max(at.z, -.7)
        axis = Vector(self.spin); a = axis.length * t
        q = Quaternion(axis.normalized(), a)
        # Turn about the middle, not the feet.
        mid = Vector((0, 0, .95 * self.size))
        self.key(p, at + mid - q @ mid, s, q, 1.)


OLD = {'root': None, 'torso': 'root', 'head': 'torso', 'armL': 'torso', 'foreL': 'armL', 'armR': 'torso', 'foreR': 'armR', 'legL': 'root', 'shinL': 'legL', 'legR': 'root', 'shinR': 'legR'}
class Old:
    """The matron and the crawlers, whose bodies bend at fewer places. Kept in the background, as they are in the game."""
    def __init__(self, name, start, goal, speed, size=1.):
        got = append(os.path.join(ROOT, 'art', 'zombieplague.blend'), 'objects', [name, *(f'{name}.joint.{j}' for j in OLD)])
        o = next(x for x in got if x.type == 'MESH'); at = {x.name.split('.joint.')[1].split('.')[0]: x.location.copy() for x in got if x.type == 'EMPTY'}
        bpy.context.collection.objects.link(o)
        at['root'] = (at['legL'] + at['legR']) / 2
        me, order = o.data, list(OLD)
        n = Net('old.' + name); c = n.node('ShaderNodeVertexColor', sets={'layer_name': 'Color'}); w = n.node('ShaderNodeTexCoord', 3); g = n.noise(w, 24, 6)
        m = n.finish(n.surface(Base_Color=n.mix(n.step(.4, .7, g, .35, .8), c, (.012, .006, .005)), Roughness=n.step(.3, .7, g, .3, .75), Normal=n.node('ShaderNodeBump', Strength=.5, Distance=.01, Height=g)))
        for i in range(len(me.materials)): me.materials[i] = m
        info, skin, W = me.uv_layers['info'].data, me.uv_layers['skin'].data, np.zeros((len(me.vertices), len(order)))
        for li, l in enumerate(me.loops):
            v = int(round(info[li].uv[1])); k = skin[li].uv[0]
            W[l.vertex_index] = 0; W[l.vertex_index, v % 16] += 1 - k; W[l.vertex_index, v // 16] += k
        o.vertex_groups.clear()
        for i, b in enumerate(order):
            vg = o.vertex_groups.new(name=b)
            for v in np.nonzero(W[:, i])[0]: vg.add([int(v)], float(W[v, i]), 'REPLACE')
        data = bpy.data.armatures.new(name); self.rig = bpy.data.objects.new(name + '.rig', data); bpy.context.collection.objects.link(self.rig)
        bpy.context.view_layer.objects.active = self.rig; bpy.ops.object.mode_set(mode='EDIT')
        for b, up in OLD.items():
            e = data.edit_bones.new(b); e.head = at[b]; e.tail = at[b] + Vector((0, 0, .06)); e.roll = 0
            if up: e.parent = data.edit_bones[up]
        bpy.ops.object.mode_set(mode='OBJECT')
        o.parent = self.rig; o.modifiers.new('bones', 'ARMATURE').object = self.rig
        self.crawls, self.start, self.goal, self.speed, self.size, self.keys, self.seed, self.hip = name.startswith('crawler'), Vector((*start, 0)), Vector((*goal, 0)), speed, size, [], rnd.random() * 9, at['root'].z

    def act(self, t):
        to = self.goal - self.start; go = min(self.speed * t, to.length - .8); at = self.start + to.normalized() * go
        w = go / (.42 if self.crawls else .62) * math.pi + self.seed; s = math.sin(w)
        T = {b: Quaternion() for b in OLD}
        if self.crawls:
            T['root'] = bend(1.35, .12 * s); T['head'] = bend(-1.1, .2 * s)
            T['armL'], T['armR'] = bend(-1.45 + .5 * s), bend(-1.45 - .5 * s); T['legL'], T['legR'] = bend(-1.35 - .4 * s), bend(-1.35 + .4 * s); T['shinL'] = T['shinR'] = bend(1.45)
            at.z = -self.hip * self.size + .22 * self.size
        else:
            T['root'] = bend(.05, .16 * s, .07 * s); T['torso'] = bend(.12, -.2 * s, -.1 * s); T['head'] = bend(.02, 0, .25 * math.sin(t * 2))
            T['legL'], T['legR'] = bend(-.4 * s), bend(.4 * s); T['shinL'], T['shinR'] = bend(.5 * max(0, math.cos(w))), bend(.5 * max(0, -math.cos(w)))
            T['armL'], T['armR'] = bend(-.7 + .25 * s, 0, .25), bend(-.8 - .25 * s, 0, -.25); T['foreL'] = T['foreR'] = bend(-.6)
        self.keys.append((T, at, Quaternion(UP, heading((0, 0), to))))

    def write(self):
        fr = np.arange(1, len(self.keys) + 1); self.rig.rotation_mode = 'QUATERNION'; self.rig.scale = (self.size,) * 3
        for b in OLD:
            self.rig.pose.bones[b].rotation_mode = 'QUATERNION'
            curves(self.rig, f'pose.bones["{b}"].rotation_quaternion', steady([k[0][b] for k in self.keys]), fr)
        curves(self.rig, 'location', np.array([k[1] for k in self.keys]), fr); curves(self.rig, 'rotation_quaternion', steady([k[2] for k in self.keys]), fr)


# ---------------------------------------------------------------- the hero
class Hero(Person):
    def __init__(self, gun='rifle'):
        super().__init__('player', 0.); self.gun, self.mouth = Gun(gun), []

    def act(self, t, where, face, base, u, aim, pitch=0., kick=0., low=0., scream=0., lean=None, drop=0., tilt=None, eyes=None):
        """face is the way his feet go, aim the way he points the gun, both as headings."""
        p = Pose.of(base, u)
        if drop: kneel(self, p, drop)
        if lean: p.add('hips', bend(*lean))
        grip, a = hold(self, p, self.gun, wrap(aim - face), pitch, kick, low, eyes=eyes and (wrap(eyes[0] - face), *eyes[1:]))
        self.key(p, where, face, tilt, scream)
        root = (tilt or Quaternion()) @ Quaternion(UP, face)
        q = root @ turn_world(a); g = Vector(where) + root @ to_world(grip)
        self.gun.key(g, q)
        m = g + q @ Vector((0, -MUZZLE[self.gun.kind], .065))
        self.mouth.append((m, q)); return m, q

    def write(self): super().write(); self.gun.write()


def kneel(who, p, k):
    """One knee toward the ground."""
    o = Pose(); o.turn['hips'] = bend(.12)
    o.turn['thighL'], o.turn['calfL'], o.turn['footL'] = bend(-1.45, .15), bend(1.5), bend(-.1)
    o.turn['thighR'], o.turn['calfR'], o.turn['footR'] = bend(-.05, -.15), bend(1.55), bend(.75)
    o.hips = Vector((0, -.5, 0))
    p.blend(o, k, ['hips', 'thighL', 'calfL', 'footL', 'thighR', 'calfR', 'footR']); p.hips = p.hips.lerp(o.hips, k)


# ---------------------------------------------------------------- what flies about
def material(name, make):
    return bpy.data.materials.get(name) or make()


FLASHES = set()
def flames(kick, power=900, color=(1, .58, .22), size=1.):
    """Muzzle fire that follows the gun. Shows for one frame at each entry of kick['frames']."""
    hero, frames, total = kick['hero'], kick['frames'], kick['total']; FLASHES.update(frames)
    fr = np.arange(1, total + 1)
    # Burning gas has no surface: a small cloud of light, longer in some directions than in others, and different every time.
    n = Net('muzzle'); at = n.vec('DIVIDE', n.node('ShaderNodeTexCoord', 3), (size,) * 3); d = n.vec('LENGTH', at, out=1); way = n.vec('NORMALIZE', at)
    turn = n.node('ShaderNodeValue', sets={'name': 'turn'})
    front = n.math('MAXIMUM', n.vec('DOT_PRODUCT', way, (0, -1, 0), 1), 0)
    ray = n.math('POWER', n.step(.42, .72, n.noise(n.vec('ADD', way, n.node('ShaderNodeCombineXYZ', X=turn, Y=3., Z=1.)), 3.2, 2.)), 1.5)
    far = n.add(n.add(.07, n.mul(ray, .17)), n.mul(n.math('POWER', front, 14), .27))
    lit = n.math('POWER', n.math('MAXIMUM', n.sub(1, n.math('DIVIDE', d, far)), 0), 1.6)
    lit = n.mul(lit, n.step(.25, .65, n.noise(at, 22, 3.), .35, 1.2))
    v = n.node('ShaderNodeEmission', Color=n.mix(lit, (1, .3, .05), (1, .68, .34)), Strength=n.mul(lit, 420 / size)); n.t.links.new(v, n.out.inputs['Volume'])
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0)); o = bpy.context.object; o.name = 'flash'; o.data.materials.append(n.m); o.rotation_mode = 'QUATERNION'
    for w in o.data.vertices: w.co = Vector((w.co.x * .5, w.co.y * .62 - .2, w.co.z * .5)) * size
    # It waits under the road.
    curves(n.t, 'nodes["turn"].outputs[0].default_value', np.array([[f * 1.7] for f in fr]), fr, 0)
    curves(o, 'location', np.array([hero.mouth[f - 1][0] if f in frames else Vector((0, 0, -20)) for f in fr]), fr, 0); curves(o, 'rotation_quaternion', steady([hero.mouth[i][1] for i in range(total)]), fr)
    l = street.lamp('POINT', (0, 0, 0), 0, color, .06)
    curves(l, 'location', np.array([hero.mouth[i][0] + hero.mouth[i][1] @ Vector((0, -.34, .05)) for i in range(total)]), fr)
    curves(l.data, 'energy', np.array([[power * (1 if f in frames else 0) * (.8 + .4 * rnd.random())] for f in fr]), fr, 0)
    # Rounds: a bright streak for a frame.
    n = Net('tracer'); tm = n.finish(n.node('ShaderNodeEmission', Color=(1, .62, .25), Strength=35))
    brass = material('brass', lambda: plain('brass', (.75, .5, .18), .25, 1.))
    ts = kick['times']
    for i, f in enumerate(frames):
        if f > total: continue
        m, q = hero.mouth[f - 1]
        if i % 2 == 0:
            bpy.ops.mesh.primitive_cylinder_add(radius=.006, depth=1.6, vertices=6, rotation=(math.pi / 2, 0, 0)); o = bpy.context.object; bpy.ops.object.transform_apply(rotation=True); o.data.materials.append(tm); o.rotation_mode = 'QUATERNION'
            o.rotation_quaternion = q
            curves(o, 'location', np.array([m + q @ Vector((0, -(1.4 + (g - f) * 7), 0)) if g >= f else Vector((0, 0, -20)) for g in fr]), fr)
            curves(o, 'scale', np.array([[1. if f <= g <= f + 2 else 0.] * 3 for g in fr]), fr, 0)
        bpy.ops.mesh.primitive_cylinder_add(radius=.0055, depth=.042, vertices=10); o = bpy.context.object; o.data.materials.append(brass); o.rotation_mode = 'XYZ'
        v = q @ Vector((-rnd.uniform(1.6, 2.6), rnd.uniform(-.2, .8), rnd.uniform(1.2, 2.2))); s = Vector((rnd.uniform(-30, 30), rnd.uniform(-30, 30), 9)); a = m + q @ Vector((-.03, .75, .0))
        fly(o, a, v, ts, ts[f - 1], s)


def fly(o, at, v, ts, t0, spin=(0, 0, 0), floor=.01, drag=0.):
    """Throws something at time t0."""
    fr, rows, turns = np.arange(1, len(ts) + 1), [], []
    for t in ts:
        d = t - t0
        if d < 0: rows.append(Vector((0, 0, -30))); turns.append((0, 0, 0)); continue
        go = (1 - math.exp(-drag * d)) / drag if drag else d
        p = Vector(at) + Vector(v) * go + Vector((0, 0, -4.9 * d * d)); p.z = max(p.z, floor); rows.append(p); turns.append(tuple(a * d for a in spin))
    curves(o, 'location', np.array(rows), fr); curves(o, 'rotation_euler', np.array(turns), fr)
    a = [i for i, t in enumerate(ts) if t >= t0]
    if a: curves(o, 'scale', np.array([[o.scale[0] if i >= a[0] else 0.] * 3 for i in range(len(ts))]), fr, 0)


def splash(at, way, ts, t0, amount=60, force=5., size=1.):
    """Blood thrown from a wound: drops, strings and a fine mist."""
    blood = material('blood', lambda: plain('blood', (.2, .006, .004), .15))
    drop = bpy.data.meshes.get('drop')
    if not drop:
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=1, location=(0, 0, -40)); drop = bpy.context.object.data; drop.name = 'drop'; drop.materials.append(blood)
        for p in drop.polygons: p.use_smooth = True
    way = Vector(way).normalized()
    for i in range(amount):
        o = bpy.data.objects.new('drop', drop); bpy.context.collection.objects.link(o); o.rotation_mode = 'XYZ'
        r = rnd.random() ** 3 * .009 + .0018; o.scale = (r * size,) * 3
        side = Vector((rnd.gauss(0, 1), rnd.gauss(0, 1), rnd.gauss(.25, 1))) * .33
        fly(o, Vector(at) + side * .05, (way + side) * force * rnd.uniform(.25, 1.15), ts, t0, drag=2.5, floor=.004)


def embers(count, box, ts, rise=.7, seed=1):
    r = random.Random(seed); n = Net('ember'); m = n.finish(n.node('ShaderNodeEmission', Color=(1, .33, .07), Strength=45))
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=1, location=(0, 0, -50)); me = bpy.context.object.data; me.materials.append(m)
    fr = np.arange(1, len(ts) + 1)
    for i in range(count):
        o = bpy.data.objects.new('ember', me); bpy.context.collection.objects.link(o); o.scale = (r.uniform(.002, .0065),) * 3
        a = Vector([r.uniform(*b) for b in box]); s = r.random() * 99; v = r.uniform(.4, 1.6) * rise
        curves(o, 'location', np.array([a + Vector((wob(t * .9, s) * .8 + t * .35, wob(t * .9, s + 40) * .8 - t * .2, t * v)) for t in ts]), fr)


def smoke(name, where, size, first, turn=0., density=6., heat=9., tint=(.035, .03, .028), hold=None):
    """A simulated cloud from sim.py: glows where it is hot."""
    d = os.path.join(RAW, 'sim', name); files = sorted(f for f in os.listdir(d) if f.endswith('.vdb'))
    v = bpy.data.volumes.new(name); v.filepath = os.path.join(d, files[0]); v.is_sequence = True; v.frame_duration = len(files); v.frame_start = 1; v.frame_offset = first; v.sequence_mode = 'CLIP' if not hold else 'REPEAT'
    o = bpy.data.objects.new(name, v); bpy.context.collection.objects.link(o); o.location, o.scale, o.rotation_euler = where, (size,) * 3, (0, 0, turn)
    n = Net('cloud.' + name)
    fire = n.node('ShaderNodeAttribute', 2, {'attribute_name': 'flame_noise'}); thick = n.node('ShaderNodeAttribute', 2, {'attribute_name': 'density_noise'})
    grain = n.noise(n.node('ShaderNodeTexCoord', 3), 3.2, 5., .62)
    hot = n.mul(n.math('POWER', n.math('MINIMUM', fire, 1.), 1.3), n.step(.34, .62, grain, .06, 1.))
    ramp = n.node('ShaderNodeValToRGB', None); n.link(hot, ramp.inputs[0]); c = ramp.color_ramp
    c.elements[0].position, c.elements[0].color = 0, (0, 0, 0, 1); c.elements[1].position, c.elements[1].color = 1, (1, .56, .17, 1)
    for p, k in ((.18, (.3, .05, .006, 1)), (.45, (1, .22, .025, 1))): e = c.elements.new(p); e.color = k
    s = n.node('ShaderNodeVolumePrincipled', Color=(*tint, 1), Density=n.mul(thick, density), Emission_Color=ramp.outputs[0], Emission_Strength=n.mul(hot, heat))
    n.t.links.new(s, n.out.inputs['Volume']); v.materials.append(n.m)
    return o


# ---------------------------------------------------------------- the camera
class Eye:
    def __init__(self, stop=2.): self.o, self.keys = street.camera(35, stop), []
    def key(self, at, to, lens, focus=None, shake=.0, t=0., roll=0.):
        at, to = Vector(at), Vector(to)
        at += Vector((wob(t * 9, 1), wob(t * 9, 2), wob(t * 9, 3))) * shake
        q = (to - at).to_track_quat('-Z', 'Y') @ Quaternion((0, 0, 1), roll + wob(t * 8, 4) * shake * .5) @ Quaternion((1, 0, 0), wob(t * 11, 5) * shake * .5)
        self.keys.append((at, q, lens, (focus if focus is not None else (to - at).length)))
    def write(self):
        fr = np.arange(1, len(self.keys) + 1); self.o.rotation_mode = 'QUATERNION'
        curves(self.o, 'location', np.array([k[0] for k in self.keys]), fr); curves(self.o, 'rotation_quaternion', steady([k[1] for k in self.keys]), fr)
        curves(self.o.data, 'lens', np.array([[k[2]] for k in self.keys]), fr); curves(self.o.data, 'dof.focus_distance', np.array([[k[3]] for k in self.keys]), fr)


def burst(first, last, gap): return list(range(first, last + 1, gap))
def kick_at(frames, f):
    past = [f - s for s in frames if s <= f]
    return math.exp(-min(past) * .55) if past else 0.


def fires(first=20):
    """The burning wrecks up the street."""
    if os.path.isdir(os.path.join(RAW, 'sim', 'fire')):
        smoke('fire', (-3.4, 11, .55), 1.5, first, heat=11, hold=True); smoke('fire', (2.8, 25, .6), 2.2, first + 14, 1.2, heat=11, hold=True)
    street.lamp('POINT', (-3.4, 10.4, 2.0), 900, (1, .42, .12), .7); street.lamp('POINT', (2.6, 24, 3), 2000, (1, .42, .12), 1.2)


def night(moon=1.):
    street.lamp('AREA', (5, 38, 22), 2300 * moon, (.42, .6, 1), 6, (0, 0, 1))
    street.lamp('SPOT', (5.9, -8, 5.1), 120, (1, .62, .3), .12, (4.6, -8, 0), 2.0, .8)


HORDE = ['runner1', 'runner2', 'runner3', 'walker1', 'walker5', 'walker7', 'brute1', 'walker3', 'bloater1', 'walker2', 'walker4', 'brute2', 'walker6', 'walker8', 'brute3', 'bloater2']
RUN = [f'runner{i}' for i in (1, 2, 3, 4, 5, 6, 7)]
def gait(look): return (rnd.choice(RUN), rnd.uniform(3.4, 4.6)) if look.startswith('runner') else (rnd.choice(['brute1', 'brute2', 'brute3', 'brute4']), 2.2) if look.startswith('brute') else (rnd.choice(['bloater1', 'bloater2']), 1.5) if look.startswith('bloater') else (rnd.choice(['zombieRun', 'dinoRun', 'lunge', 'runner1', 'runner3']), rnd.uniform(2.1, 3.0))
def tall(look): return 1.12 if look.startswith('brute') else 1.


# ---------------------------------------------------------------- the shots
def shot_wall(N=38):
    """From low behind him: the whole street is coming."""
    ts = [i / FPS for i in range(N)]
    street.build(); street.fog(.012); fires(); night(1.2)
    hero, shots = Hero(), burst(5, 13, 3) + burst(18, 38, 3)
    crowd = []
    spots = [(-1.5, 4.4), (.3, 5.0), (2.0, 4.9), (-2.8, 5.0), (-.6, 5.8), (1.3, 6.3), (3.1, 6.0), (-2.0, 6.5), (.4, 7.2), (-3.9, 8.8), (2.4, 7.8), (-1.1, 8.3), (1.3, 9), (3.9, 8.8), (-2.6, 9.6), (.2, 10.2), (2.2, 10.8), (-1.6, 11.6), (3.4, 12), (-3.6, 12.6), (.8, 13), (-.6, 14)]
    for i, (x, y) in enumerate(spots):
        look = ['runner1', 'runner2', 'runner3', 'walker5', 'brute1', 'walker7', 'walker1', 'runner1', 'bloater1', 'walker3', 'brute2', 'runner2', 'walker2', 'walker4', 'walker6', 'brute3', 'walker8', 'bloater2', 'runner3', 'walker1', 'walker7', 'runner1'][i]
        clip, v = gait(look)
        crowd.append(Zombie(look, clip, (x, y), (x * .25 + .2, .2), v * 1.12, 1.1, size=tall(look), hit={0: .28, 1: .75, 4: 1.0}.get(i), dies=i != 4, push=.5))
    crowd += [Old('matron1', (-1.9, 9.4), (0, 0), 1.1), Old('crawler1', (2.0, 6.2), (.6, 0), 1.7), Old('crawler2', (-.9, 8.1), (0, 0), 1.7), Old('crawler3', (3.0, 8.4), (1, 0), 1.6)]
    dog = Dog(); eye = Eye(2.2)
    for i, t in enumerate(ts):
        f = i + 1
        for z in crowd: z.act(t)
        dog.key((-2.6 + .45 * t, 6.4 - 6.2 * t, 0), heading((0, 0), (.45, -6.2)), .2 + t * 2.9, t=t)
        at = Vector((.6, 1.0 - .55 * t, 0)); aim = heading(at, lerp(Vector((-1.3, 5, 0)), Vector((1.0, 5, 0)), smooth(.35, .8, t)))
        hero.act(t, at, math.pi * 2, 'swatBack', t / 1.07, aim, -.02, kick_at(shots, f), scream=.6)
        eye.key((-.72 + .25 * t, -1.75 + .55 * t, .62 + .1 * t), (.35, 6, 1.35), 24, 3.2, .05 + .05 * kick_at(shots, f), t, .03)
    for z in [*crowd, dog, hero, eye]: z.write()
    flames(dict(hero=hero, frames=shots, total=N, times=ts), 1100)
    for z in crowd[:5]:
        if z.hit: k = int(z.hit * FPS); splash(z.world(z.keys[k][2], 0, Vector((0, 1.35, .1))), (0, 1, .3), ts, z.hit, 119)
    embers(58, ((-4, 4), (0, 12), (0, 4)), ts)
    street.lamp('AREA', (-4.2, .6, 4.2), 420, (.62, .74, 1), 1.4, (.3, 5.5, 1.2))
    street.lamp('AREA', (-3.4, -1.2, 2.8), 230, (1, .5, .22), 1.2, (.3, 1, 1.2))


def shot_face(N=20):
    """His face over the gun, with hands coming in from every side."""
    ts = [i / FPS for i in range(N)]
    street.build(); street.fog(.013); fires(30); night(1.)
    hero, shots, eye = Hero(), burst(2, 20, 3), Eye(1.8)
    crowd = [Zombie('walker7', 'zombieRun', (-1.35, 1.7), (-.2, .1), 1.7, .62), Zombie('runner2', 'runner3', (1.35, 1.9), (.1, .2), 2., .62), Zombie('brute1', 'brute1', (.35, 3.0), (.1, 0), 1.9, 1.0, size=1.12),
             Zombie('runner3', 'runner2', (-2.2, 3.3), (0, 0), 3.4, 1.1), Zombie('walker3', 'dinoRun', (2.3, 3.6), (0, 0), 2.5, 1.1), Zombie('walker1', 'zombieRun', (-.7, 6), (0, 0), 2.4, 1.3)]
    # These two stand beside the camera. Only their arms are seen.
    crowd += [Zombie('walker5', 'walker1', (-1.15, -1.75), (-.12, .1), .9, .75, reach=9), Zombie('runner1', 'walker4', (1.35, -1.6), (.15, .1), .8, .85, reach=9)]
    for i, t in enumerate(ts):
        f = i + 1
        for z in crowd: z.act(t)
        k = kick_at(shots, f)
        hero.act(t, (0, .1 * t, 0), math.pi + .4, 'swatBack', .3 + t / 1.3, lerp(-.75, .62, smooth(.1, .55, t)), -.03, k, scream=smooth(.05, .25, t))
        eye.key((.12 - .25 * t, -1.95 + .35 * t, 1.5), (0, 0, 1.5), 52, 1.78 - .3 * t, .03 + .04 * k, t, -.05)
    for z in [*crowd, hero, eye]: z.write()
    flames(dict(hero=hero, frames=shots, total=N, times=ts), 110)
    embers(39, ((-2, 2), (-1, 4), (.4, 2.4)), ts)
    street.lamp('AREA', (-1.7, -1.7, 2.0), 85, (1, .5, .22), .8, (0, 0, 1.5)); street.lamp('AREA', (1.6, 2.2, 2.7), 130, (.45, .65, 1), .7, (0, 0, 1.4))


def shot_dog(N=24):
    """Slowed down: a dog in the air, and he turns on it."""
    slow = .5; ts = [i / FPS * slow for i in range(N)]
    street.build(); street.fog(.013); fires(45); night(1.)
    hero, shots, eye = Hero(), [10, 17], Eye(2.)
    leap, hit = Dog(), ts[9]
    crowd = [Zombie('brute2', 'brute2', (2.2, 3.4), (.3, .8), 2.2, 1.3, size=1.12), Zombie('runner1', 'runner2', (-1.6, 4.2), (0, .6), 3.8), Zombie('walker6', 'zombieRun', (3.9, 1.9), (0, .4), 2.4), Zombie('runner3', 'runner1', (.4, 5.4), (0, .5), 3.6), Zombie('walker2', 'dinoRun', (-3.2, 2.7), (0, .4), 2.4), Zombie('bloater1', 'bloater1', (4.4, 4.6), (0, 0), 1.5)]
    second = Dog('coat2')
    for i, t in enumerate(ts):
        f = i + 1
        for z in crowd: z.act(t)
        x = 1.95 - 5.2 * min(t, hit) + 2.6 * max(0, t - hit); up = .22 + 2.6 * t - 6.5 * t * t + (1.5 * (t - hit) if t > hit else 0)
        gone = max(0, t - hit)
        leap.key((x, -.12 - .3 * gone, max(.02, up)), heading((0, 0), (-1, 0)), 0, 1., tilt=.1 - 4.5 * gone, shake=math.sin(gone * 60) if gone else 0, t=t)
        second.key((5.2 - 6 * t, -.9, 0), heading((0, 0), (-6, .6)), t * 3.2, t=t)
        k = kick_at(shots, f) * .9
        hero.act(t, (-.75, 0, 0), heading((0, 0), (1, -.1)) - .35 + .2 * smooth(0, .3, t), 'swatStand', t * .3, lerp(math.pi * .8, math.pi / 2, smooth(-.05, .27, t)), -.02 - .08 * smooth(0, .25, t), k, scream=.75, lean=(-.12 * smooth(.1, .4, t), 0, 0))
        eye.key((.62 + .3 * t, -2.9 + .5 * t, .8), (.5, 0, 1.13), 31, 2.95 - .5 * t, .015 + .03 * k, t, .04)
    for z in [*crowd, leap, second, hero, eye]: z.write()
    flames(dict(hero=hero, frames=shots, total=N, times=ts), 700)
    at = (1.95 - 5.2 * hit - .35, -.12, .22 + 2.6 * hit - 6.5 * hit * hit + .75); splash(at, (1, -.15, .35), ts, hit, 221, 6.); splash(at, (-.5, -.4, .5), ts, hit, 68, 3.)
    embers(45, ((-3, 4), (-1.5, 4), (0, 3)), ts)
    street.lamp('AREA', (.4, -2.9, 2.6), 85, (1, .52, .24), 1., (0, 0, 1.1)); street.lamp('AREA', (3, 2.6, 3.2), 650, (.45, .65, 1), 1., (.3, 0, 1))


def shot_grab(N=26):
    """One gets its hands on him."""
    ts = [i / FPS for i in range(N)]
    street.build(); street.fog(.013); fires(60); night(1.)
    hero, shots, eye = Hero(), [19, 22, 25], Eye(1.8)
    hit = ts[18]
    near = Person('runner2'); near.keys = []
    crowd = [Zombie('walker7', 'zombieRun', (-2.6, .9), (-.5, .15), 2.6, .72, reach=3), Zombie('brute1', 'brute1', (2.3, 2.9), (0, .3), 2.1, 1.3, size=1.12), Zombie('runner3', 'runner1', (-1.4, 4.4), (-.4, .4), 3.8, .9), Zombie('walker4', 'zombieRun', (1.1, 4.8), (0, .5), 2.6), Zombie('walker1', 'dinoRun', (3.6, 1.0), (.4, .1), 2.4, 1.), Zombie('runner1', 'runner3', (.2, 6.2), (0, .5), 3.8)]
    for i, t in enumerate(ts):
        f = i + 1
        for z in crowd: z.act(t)
        k = kick_at(shots, f); loose = smooth(hit - .13, hit + .02, t); after = max(0, t - hit)
        shove = .05 * math.sin(t * 13) + .03 * math.sin(t * 29)
        x = -.42 - .28 * t + shove + .08 * loose
        # The gun is held across her throat, and then turned on her.
        hero.act(t, (x, 0, 0), heading((0, 0), (1, 0)), 'swatStand', t * .4, math.pi / 2 + lerp(-1.0 + .12 * math.sin(t * 17), 0, loose), lerp(.3 + .1 * math.sin(t * 15), .02, loose), k, .75 * (1 - loose), .85, (-.16 + shove * 1.5, 0, .05 * math.sin(t * 11)), eyes=(math.pi / 2 - .12, -.05 + .08 * math.sin(t * 12), .1 * math.sin(t * 9)))
        # She pushes and snaps at his face.
        p = Pose.of('runner3', .2 + t * 1.6); p.add('hips', bend(.3 - 1.3 * smooth(0, .3, after), 0, .1 * math.sin(t * 15)))
        for S, o in (('L', 0), ('R', 2)): near.arm_at(p, S, 1.85 + .1 * math.sin(t * 19 + o) + 1.0 * smooth(0, .25, after), -.12 + .7 * smooth(0, .25, after), .55 + .2 * math.sin(t * 16 + o), -.3, .9)
        near.look_to(p, bend(-.05 + .16 * math.sin(t * 24) - 1.0 * smooth(0, .1, after), .25 * math.sin(t * 14), .35 * math.sin(t * 11)))
        a = min(1.4, 5 * after * after + 1.2 * after)
        near.key(p, (x + .74 + 1.6 * after, .03, 0), heading((0, 0), (-1, 0)), Quaternion(Vector((0, 1, 0)), a) if a else None, .65 + .35 * math.sin(t * 22))
        eye.key((.1 - .15 * t, -1.95 + .25 * t, 1.36), (-.08 - .2 * t, 0, 1.42), 42, 1.9 - .25 * t, .06 + .05 * k, t, .07 * math.sin(t * 5))
    for z in [*crowd, near, hero, eye]: z.write()
    flames(dict(hero=hero, frames=shots, total=N, times=ts), 300)
    splash((.35, 0, 1.3), (1, -.1, .25), ts, hit, 255, 6.5); splash((.3, -.05, 1.3), (-.2, -1, .4), ts, hit, 68, 2.5)
    embers(39, ((-2, 2), (-1, 4), (.4, 2.4)), ts)
    street.lamp('AREA', (-.3, -2.3, 2.3), 95, (1, .52, .24), .8, (0, 0, 1.4)); street.lamp('AREA', (2.2, 1.8, 2.8), 200, (.45, .65, 1), .8, (0, 0, 1.4))


def shot_swarm(N=78):
    """From above, as the game is played, and the last thing seen: they have him surrounded and close in from all sides. He is still firing."""
    ts = [i / FPS for i in range(N)]
    street.build(); street.fog(.009); fires(80); night(.7)
    hero, shots, eye = Hero(), burst(1, N, 3), Eye(4.)
    crowd, last = [], ts[-1]
    for i in range(38):
        ring = 0 if i < 12 else 1 if i < 25 else 2
        a = (i + ring * .5) * (math.tau / (12, 13, 13)[ring]) + rnd.uniform(-.12, .12); r = (4.7, 6.2, 7.9)[ring] + rnd.uniform(-.4, .4)
        look = HORDE[(i * 5 + ring) % 16]; x, y = math.sin(a) * r, math.cos(a) * r
        # The street is narrow, so those at its sides stand on the pavement.
        if abs(x) > 6.4: x = math.copysign(6.4, x)
        if x > 2.6 and .1 < y < 5.4: y = 5.5 if y > 2.4 else -.1  # The taxi stands there.
        far = math.hypot(x, y); stop = (2.35, 3.3, 4.5)[ring] + rnd.uniform(-.15, .3)
        clip = gait(look)[0] if look.startswith(('brute', 'bloater')) else rnd.choice(['walker1', 'walker2', 'walker4', 'walker7', 'zombieRun', 'dinoRun', 'lunge'])
        # Everyone arrives while the picture goes dark, and not before.
        crowd.append(Zombie(look, clip, (x, y), (0, 0), max(.7, (far - stop + .25) / last / .8), stop, size=tall(look), reach=6))
    for i, h in ((3, .3), (8, .8), (0, 1.4)): crowd[i].hit, crowd[i].push = h, .9
    crowd += [Old('matron1', (-3.6, 7.6), (0, 0), .9), Old('matron2', (4.4, -7.0), (0, 0), .9), Old('crawler1', (-4.9, -5.6), (0, 0), 1.1), Old('crawler2', (3.4, 6.9), (0, 0), 1.1), Old('crawler3', (-6.0, 2.2), (0, 0), 1.1)]
    dogs = [(Dog(), (5.7, -2.7)), (Dog('coat2'), (-5.9, -3.6))]
    for i, t in enumerate(ts):
        f = i + 1
        for z in crowd: z.act(t)
        for d, a in dogs:
            a = Vector((*a, 0)); d.key(a - a.normalized() * min(1.7 * t, a.length - 2.9), heading(a, (0, 0)), t * 1.35, t=t)
        k = kick_at(shots, f); aim = .5 + 5.6 * smooth(-.1, 2.6, t)
        hero.act(t, (0, 0, 0), aim - .45, 'swatWalk', t * .9, aim, .0, k, .25, .7)
        # The camera rises and shows how many there are.
        o = -.5 + .3 * t; up = smooth(-.3, 2.6, t); h, r = lerp(4.6, 8.1, up), lerp(3.6, 3.9, up)
        eye.key((math.sin(o) * r, -math.cos(o) * r, h), (0, .15, .8), 26, None, .03 + .03 * k, t, .05)
    for z in [*crowd, *[d for d, _ in dogs], hero, eye]: z.write()
    flames(dict(hero=hero, frames=shots, total=N, times=ts), 1300, size=1.25)
    for i in (3, 8, 0):
        z = crowd[i]; w = z.keys[int(z.hit * FPS)][2]; splash(Vector((w.x, w.y, 1.3)), (w.x, w.y, .5), ts, z.hit, 136, 5.5)
    embers(78, ((-5, 5), (-5, 5), (0, 5)), ts)
    street.lamp('AREA', (-4.5, -4, 5.5), 480, (1, .5, .22), 2, (0, 0, 1)); street.lamp('AREA', (3.5, 5, 9), 2300, (.45, .65, 1), 6, (0, 0, 0)).visible_glossy = False  # Its square would show in the puddles.


def shot_blast(N=32):
    """He runs, and the street behind him goes up."""
    slow = .62; ts = [i / FPS * slow for i in range(N)]
    street.build(); street.fog(.012); fires(20); night(.8)
    hero, eye, go = Hero(), Eye(2.), ts[6]
    crowd = [Zombie('runner1', 'runner1', (-2.1, 3.7), (-1.6, -4), 3.8, hit=ts[9], push=-1.2), Zombie('walker5', 'runner3', (1.3, 3.3), (.3, -4), 3.8, hit=ts[8], push=-1.2)]
    looks = ['runner3', 'walker7', 'brute1', 'walker1', 'runner2', 'walker3', 'walker4', 'bloater2', 'walker2', 'runner1']
    flung = [Thrown(l, (rnd.uniform(-2.3, 2.3), 4.6 + (i % 4) * .7, 0), (rnd.uniform(-3.4, 3.4), -rnd.uniform(1.5, 6), rnd.uniform(3.4, 6.2)), (rnd.uniform(2, 6), rnd.uniform(-3, 3), rnd.uniform(-2, 2)), tall(l), go) for i, l in enumerate(looks)]
    for i, t in enumerate(ts):
        for z in [*crowd, *flung]: z.act(t)
        boom = max(0, t - go); d = smooth(.12, .5, boom)
        at = Vector((.1, .7 - 3.0 * min(t, .42) - .5 * max(0, t - .42), 0))
        hero.act(t, at, 0, 'hero1', .1 + t * 1.5, .75 * (1 - d) + .2, .35 * d, 0, .9, .8, (.25 + .35 * d, 0, 0), .8 * d, eyes=(.1, -.25 + .3 * d, 0))
        shake = .12 * math.exp(-boom * 5) if boom else .02
        eye.key((-.45, -3.15 - .25 * t, .55), (.05, .2, 1.2 + .15 * d), 27, 2.6 - 1.1 * smooth(0, .4, t), .02 + shake, t, -.04)
    for z in [*crowd, *flung, hero, eye]: z.write()
    fr = np.arange(1, N + 1)
    if os.path.isdir(os.path.join(RAW, 'sim', 'blast')): smoke('blast', (0, 5.4, .1), 1.35, -6, .7, 7., 14.)
    l = street.lamp('POINT', (0, 4.7, 1.9), 0, (1, .5, .17), .9)
    curves(l.data, 'energy', np.array([[0 if t < go else 9000 * math.exp(-(t - go) * 9) + 1500] for t in ts]), fr, 0)
    for i in range(150):  # sparks
        o = bpy.data.objects.new('spark', material_mesh()); bpy.context.collection.objects.link(o); o.scale = (rnd.uniform(.004, .013),) * 3
        a, up = rnd.random() * math.tau, rnd.uniform(1, 9); v = rnd.uniform(2, 11); fly(o, (0, 5, .7), (math.cos(a) * v, math.sin(a) * v - 2, up), ts, go, drag=.8)
    embers(71, ((-4, 4), (-2, 8), (0, 4)), ts)
    street.lamp('AREA', (1.6, -3.4, 1.9), 260, (.6, .74, 1), 1., (0, -.6, 1))


def material_mesh():
    me = bpy.data.meshes.get('sparkmesh')
    if not me:
        n = Net('spark'); m = n.finish(n.node('ShaderNodeEmission', Color=(1, .45, .1), Strength=90))
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=1, location=(0, 0, -50)); me = bpy.context.object.data; me.name = 'sparkmesh'; me.materials.append(m)
    return me


def shot_stand(N=46):
    """Down on one knee, then up again, and the gun comes round to us."""
    ts = [i / FPS for i in range(N)]
    street.build(); street.fog(.016); fires(50); night(1.)
    hero, shots, eye = Hero(), [43, 46], Eye(1.8)
    crowd = []
    for i, (x, y) in enumerate([(-1.7, 3.9), (1.45, 3.5), (-.7, 5), (2.7, 4.8), (-3.0, 5.6), (.9, 6.2), (2.3, 8.8), (-1.8, 9), (-3, 10.4), (.1, 10.6), (3.7, 10.2)]):
        look = ['walker7', 'runner2', 'brute1', 'walker3', 'bloater1', 'runner3', 'brute3', 'walker5', 'walker2', 'runner1', 'walker6'][i]
        crowd.append(Zombie(look, rnd.choice(['walker1', 'walker4', 'walker7', 'walker2']) if not look.startswith('brute') else 'brute1', (x, y), (x * .35, -1), rnd.uniform(1.3, 1.9), size=tall(look), reach=7, fierce=.9))
    crowd.append(Old('matron1', (-4.6, 9.4), (-2, 0), 1.))
    for i, t in enumerate(ts):
        f = i + 1
        for z in crowd: z.act(t)
        up = smooth(.12, .72, t); level = smooth(.6, 1.15, t); k = kick_at(shots, f)
        breath = .03 * math.sin(t * 7)
        hero.act(t, (0, 0, 0), .15, 'swatStand', t * .3, .55 * (1 - level) + .1 * level, lerp(.75, -.02, level) + breath, k, 1 - level, .25 + .6 * smooth(1.2, 1.4, t), (.32 * (1 - up) + breath, 0, .04), 1 - up, eyes=(.12, lerp(.42, .06, smooth(.05, .5, t)), 0))
        eye.key((.42 - .1 * t, -2.45 + .22 * t, .62 + .42 * up), (.02, 0, .85 + .58 * up), 38, 2.42 - .22 * t, .012 + .05 * k, t, 0)
    for z in [*crowd, hero, eye]: z.write()
    flames(dict(hero=hero, frames=shots, total=N, times=ts), 260, size=.75)
    if os.path.isdir(os.path.join(RAW, 'sim', 'fire')): smoke('fire', (1.9, 3.7, .1), .9, 12, .8, heat=11, hold=True); smoke('fire', (-1.7, 3.2, .1), .7, 34, 2, heat=11, hold=True)
    street.lamp('POINT', (1.9, 3.4, 1.1), 520, (1, .42, .12), .5); street.lamp('POINT', (-1.7, 3, .9), 330, (1, .42, .12), .4)
    embers(110, ((-3, 3), (-1.2, 6), (0, 3.5)), ts)
    street.lamp('AREA', (-1.5, -2.2, 1.7), 125, (1, .58, .32), .7, (0, 0, 1.3)); street.lamp('AREA', (0, 6, 5), 300, (.5, .66, 1), 2, (0, 0, 1))


ORDER = ['wall', 'face', 'dog', 'grab', 'blast', 'stand', 'swarm']


def main():
    a = sys.argv[sys.argv.index('--') + 1:]; name = a[0]; opt = dict(x.split('=') if '=' in x else (x, '1') for x in a[1:])
    bpy.ops.wm.read_factory_settings(use_empty=True)
    t = time.time(); load_clips(); rnd.seed(name)
    globals()['shot_' + name]()
    s = bpy.context.scene; w, h = map(int, opt.get('size', '1920x1080').split('x'))
    street.renderer(w, h, int(opt.get('samples', 48)))
    s.render.motion_blur_position = 'START'
    if 'draft' in opt:
        s.render.engine = 'BLENDER_WORKBENCH'; s.display.shading.light, s.display.shading.color_type = 'STUDIO', 'MATERIAL'; s.render.use_motion_blur = False
        for o in bpy.data.objects:
            if o.name.startswith(('fog', 'fire', 'blast')): o.hide_render = True
    out = os.path.join(RAW, 'draft' if 'draft' in opt else opt.get('to', 'frames'), name); os.makedirs(out, exist_ok=True)
    if 'draft' not in opt: s.render.image_settings.file_format = 'PNG'; s.render.image_settings.color_mode = 'RGB'
    s.render.filepath = os.path.join(out, '####')
    N = max(int(o.animation_data.action.frame_range[1]) for o in bpy.data.objects if o.animation_data and o.animation_data.action)
    s.frame_start, s.frame_end = 1, N
    print('STAGE', name, N, 'frames, built in', round(time.time() - t, 1), flush=True)
    if 'save' in opt: bpy.ops.wm.save_as_mainfile(filepath=os.path.join(RAW, f'{name}.blend'))
    mark = [time.time()]
    def tick(*_): print('STAGE', name, s.frame_current, round(time.time() - mark[0], 1), flush=True); mark[0] = time.time()
    bpy.app.handlers.render_write.append(tick)
    todo = [int(f) for f in opt['frames'].split(',')] if 'frames' in opt else list(range(int(opt.get('from', 1)), N + 1, int(opt.get('step', 1))))
    if 'resume' in opt: todo = [f for f in todo if not os.path.exists(os.path.join(out, f'{f:04d}.png'))]
    for f, then in zip(todo, [*todo[1:], 0]):
        # Cycles keeps the scene between pictures, which saves half the time, but then a cloud that comes back stays unseen. So it starts afresh for each flash.
        s.render.use_persistent_data = then not in FLASHES
        s.frame_start = s.frame_end = f; bpy.ops.render.render(animation=True)


if __name__ == '__main__': main()
