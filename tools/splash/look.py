"""Materials of the splash film: skin, cloth and hair of the living and the dead, wet streets, and what guns and fire throw about."""
import os
import bpy
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
CAST = os.path.join(ROOT, 'art', 'renders', 'splash', 'cast', 'people')
TEX = os.path.join(ROOT, 'art', 'library', 'textures')


class Net:
    """Shader nodes written as sums."""
    def __init__(self, name):
        self.m = bpy.data.materials.new(name)
        self.m.use_nodes = True
        self.t = self.m.node_tree
        self.t.nodes.clear()
        self.out = self.t.nodes.new('ShaderNodeOutputMaterial')

    def node(self, kind, out=0, sets=None, **inputs):
        n = self.t.nodes.new(kind)
        for k, v in (sets or {}).items(): setattr(n, k, v)
        for k, v in inputs.items():
            k = k.replace('_', ' ') if not k.startswith('i') or not k[1:].isdigit() else int(k[1:])
            self.link(v, n.inputs[k])
        return n if out is None else n.outputs[out]

    def link(self, v, socket):
        if isinstance(v, bpy.types.NodeSocket): self.t.links.new(v, socket)
        elif v is not None:
            if hasattr(socket.default_value, '__len__') and not hasattr(v, '__len__'): v = (v,) * len(socket.default_value)
            if hasattr(v, '__len__') and hasattr(socket.default_value, '__len__') and len(v) == 3 and len(socket.default_value) == 4: v = (*v, 1)
            socket.default_value = v

    def math(self, op, a, b=0, c=0): return self.node('ShaderNodeMath', sets={'operation': op}, i0=a, i1=b, i2=c)
    def add(self, a, b): return self.math('ADD', a, b)
    def sub(self, a, b): return self.math('SUBTRACT', a, b)
    def mul(self, a, b): return self.math('MULTIPLY', a, b)
    def max(self, a, b): return self.math('MAXIMUM', a, b)
    def step(self, lo, hi, x, a=0., b=1.):
        return self.node('ShaderNodeMapRange', sets={'interpolation_type': 'SMOOTHSTEP'}, Value=x, From_Min=lo, From_Max=hi, To_Min=a, To_Max=b) if lo < hi else \
            self.node('ShaderNodeMapRange', sets={'interpolation_type': 'SMOOTHSTEP'}, Value=x, From_Min=hi, From_Max=lo, To_Min=b, To_Max=a)
    def mix(self, k, a, b, mode='MIX'):
        n = self.node('ShaderNodeMix', None, {'data_type': 'RGBA', 'blend_type': mode})
        self.link(k, n.inputs[0]); self.link(a, n.inputs[6]); self.link(b, n.inputs[7])
        return n.outputs[2]
    def noise(self, p, scale, detail=4., rough=.55, warp=0.): return self.node('ShaderNodeTexNoise', Vector=p, Scale=scale, Detail=detail, Roughness=rough, Distortion=warp)
    def vec(self, op, a, b=(0, 0, 0), out=0): return self.node('ShaderNodeVectorMath', out, {'operation': op}, i0=a, i1=b)
    def picture(self, path, color=True, vector=None, out=0, box=0):
        img = bpy.data.images.load(path, check_existing=True)
        img.colorspace_settings.name = 'sRGB' if color else 'Non-Color'
        img.alpha_mode = 'CHANNEL_PACKED'
        n = self.node('ShaderNodeTexImage', None)
        n.image = img
        if box: n.projection, n.projection_blend = 'BOX', box
        if vector is not None: self.t.links.new(vector, n.inputs[0])
        return n if out is None else n.outputs[out]
    def surface(self, **k): return self.node('ShaderNodeBsdfPrincipled', **k)
    def finish(self, shader, disp=None):
        self.t.links.new(shader, self.out.inputs['Surface'])
        return self.m


# How far under the mouth the emblem sits.
EMBLEM = {'runner1': .34, 'runner2': .32, 'walker5': .32}


def person(name, rot, at, grime=.5, seed=0.):
    """`at` holds the rest places of the mouth and hands. rot 0 is alive."""
    n = Net('person.' + name)
    tex = n.picture(os.path.join(CAST, name + '.webp'), out=None)
    rel = n.node('ShaderNodeSeparateColor', None, i0=n.picture(os.path.join(CAST, name + '-r.webp'), False))
    col, alpha = tex.outputs[0], tex.outputs[1]
    kind = n.mul(n.node('ShaderNodeSeparateColor', i0=n.node('ShaderNodeAttribute', sets={'attribute_name': 'Kind'})), 4)
    is_ = lambda a, b: n.mul(n.math('GREATER_THAN', kind, a), n.math('LESS_THAN', kind, b))
    skin, cloth, hair, eye, teeth = is_(-1, .5), is_(.5, 2.5), is_(2.5, 3.5), is_(3.5, 4.5), is_(4.5, 9)
    rest = n.node('ShaderNodeAttribute', 1, {'attribute_name': 'rest'})
    p = n.vec('ADD', rest, n.vec('SCALE', (1, 1.7, 2.3)) if False else n.node('ShaderNodeCombineXYZ', X=n.add(n.mul(n.node('ShaderNodeObjectInfo', 'Random'), 40), seed), Y=seed, Z=0.))
    big, small, fine = n.noise(p, 5), n.noise(p, 22), n.noise(p, 90)
    plain_ = 0.
    if name in EMBLEM:  # Some shirts carry their maker's emblem.
        e = n.node('ShaderNodeSeparateXYZ', None, i0=n.vec('SUBTRACT', rest, (0, 0, at['mouth'][2] - EMBLEM[name])))
        plain_ = n.mul(n.mul(cloth, n.math('LESS_THAN', e.outputs[1], .0)), n.step(.15, .13, n.vec('LENGTH', n.node('ShaderNodeCombineXYZ', X=e.outputs[0], Z=e.outputs[2]), out=1)))
        col = n.mix(plain_, col, (.035, .042, .055))
    lum = n.node('ShaderNodeRGBToBW', i0=col)
    grey = n.node('ShaderNodeCombineColor', i0=lum, i1=lum, i2=lum)
    beard = n.mul(n.step(.105, .06, n.vec('DISTANCE', rest, tuple(Vector(at['mouth']) + Vector((0, .02, -.02))), 1)), n.step(.35, .65, fine, .3, .7))
    if rot:
        # Blood drains, flesh darkens in patches, and veins show.
        tone = n.mix(n.step(.42, .62, big), (.62, .66, .5), (.36, .33, .38))
        dead = n.mix(1., tone, n.mix(.25, n.vec('SCALE', grey), col), 'MULTIPLY')
        dead.node.inputs[7].links[0].from_node.inputs[6].links[0].from_node.inputs[3].default_value = 1.25
        dead = n.mix(n.step(.56, .7, small, 0., .6), dead, (.05, .035, .04))
        vein = n.step(.0, .022, n.math('ABSOLUTE', n.sub(n.noise(p, 9, 3, .5, 1.2), .5)), .75, 0.)
        dead = n.mix(vein, dead, (.035, .03, .06))
        sore = n.step(.6, .68, n.noise(n.vec('ADD', p, (7, 3, 1)), 10))
        dead = n.mix(n.mul(sore, .9), dead, n.mix(small, (.11, .008, .006), (.02, .002, .002)))
        flesh = n.mix(rot, col, dead)
    else:
        sore, flesh = 0., n.mix(n.step(.42, .7, n.add(n.mul(n.noise(p, 9), .6), n.mul(small, .4)), 0., .72), n.mix(beard, n.mix(.12, col, (0, 0, 0)), (.05, .036, .028)), (.028, .02, .015))
    hem = n.step(0., .8, n.node('ShaderNodeSeparateXYZ', 2, i0=rest), .25, 0.)
    dirt = n.step(.45, .75, n.add(n.add(n.mul(big, .6), n.mul(small, .4)), hem), 0., grime)
    worn = n.mix(dirt, n.mix(.35 if rot else .12, col, grey), (.022, .017, .012))
    worn = n.mix(.55 if rot else .3, worn, (0, 0, 0))
    if rot:
        tear = n.step(.655, .665, n.noise(n.vec('MULTIPLY', p, (1, 1, 1.6)), 7, 3))
        worn = n.mix(tear, worn, n.mix(small, (.1, .008, .006), (.12, .1, .075)))
    c = n.mix(skin, worn, flesh)
    c = n.mix(hair, c, n.mix(.55 if rot else .15, col, (.01, .008, .006)))
    c = n.mix(eye, c, n.mix(.8 * bool(rot), col, (.62, .62, .5)))
    c = n.mix(teeth, c, n.mix(.5 if rot else .1, col, (.16, .1, .05) if rot else (0, 0, 0)))
    # Blood: down the chin and chest, on both hands, thrown over the rest.
    m, h = at['mouth'], at['hand']
    off = n.node('ShaderNodeSeparateXYZ', None, i0=n.vec('SUBTRACT', rest, m))
    d = n.vec('LENGTH', n.node('ShaderNodeCombineXYZ', X=n.mul(off.outputs[0], 1.6), Y=n.mul(off.outputs[1], .9), Z=n.max(n.mul(off.outputs[2], 4.5), n.mul(off.outputs[2], -.5))), out=1)
    streak = n.noise(n.vec('MULTIPLY', p, (1, 1, .12)), 34, 3)
    fed = n.step(.17, .05, n.add(d, n.mul(n.sub(streak, .5), .3)))
    if not rot: fed = 0.
    side = n.node('ShaderNodeSeparateXYZ', None, i0=rest)
    ax = n.node('ShaderNodeCombineXYZ', X=n.math('ABSOLUTE', side.outputs[0]), Y=side.outputs[1], Z=side.outputs[2])
    hands = n.step(.26, .06, n.add(n.vec('DISTANCE', ax, h, 1), n.mul(n.sub(small, .5), .4)), 0., 1. if rot else .35)
    thrown = n.step(.585 if rot else .64, .625 if rot else .67, n.add(n.mul(n.noise(p, 6.5), .8), n.mul(fine, .2)))
    blood = n.mul(n.math('MINIMUM', n.max(n.max(fed, hands), thrown), 1), n.sub(1, n.max(eye, n.mul(teeth, .55))))
    c = n.mix(n.mul(blood, .94), c, n.mix(n.step(.35, .65, small), (.12, .005, .003), (.03, .0018, .0014)))
    # Relief. The third axis is worked out, because its channel holds roughness.
    x, y = n.sub(n.mul(rel.outputs[0], 2), 1), n.sub(1, n.mul(rel.outputs[1], 2))
    z = n.math('SQRT', n.max(.05, n.sub(1, n.add(n.mul(x, x), n.mul(y, y)))))
    half = lambda v: n.add(n.mul(v, .5), .5)
    nm = n.node('ShaderNodeNormalMap', sets={'uv_map': 'UVMap'}, Strength=n.mul(n.sub(1, plain_), 1.3), Color=n.node('ShaderNodeCombineColor', i0=half(x), i1=half(y), i2=half(z)))
    bump = n.node('ShaderNodeBump', Strength=.35, Distance=.004, Height=n.add(n.mul(small, .6), n.mul(blood, .5)), Normal=nm)
    wet = n.max(blood, n.mul(skin, .35 if rot else .45))
    rough = n.mix(wet, rel.outputs[2], n.mix(small, .22, .5))
    rough = n.mix(n.max(eye, n.mul(teeth, .8)), rough, .07)
    s = n.surface(Base_Color=c, Roughness=rough, Normal=bump, Subsurface_Weight=n.mul(skin, .12), Subsurface_Radius=(.012, .004, .002), Subsurface_Scale=1., Specular_IOR_Level=.5,
                  Coat_Weight=n.mul(n.mul(blood, n.step(.4, .6, fine)), .35), Coat_Roughness=.15, Sheen_Weight=n.mul(cloth, .15))
    # Only hair is cut out by its picture.
    cut = n.sub(1, n.mul(hair, n.sub(1, n.step(.25, .55, alpha))))
    return n.finish(n.node('ShaderNodeMixShader', i0=cut, i1=n.node('ShaderNodeBsdfTransparent'), i2=s))


def ground(name, sets, size, wet=.5):
    n = Net(name)
    where = n.node('ShaderNodeNewGeometry')
    uv = n.vec('SCALE', where); uv.node.inputs[3].default_value = 1 / size
    pic = lambda f, c: n.picture(os.path.join(TEX, sets, f), c, uv)
    puddle = n.step(.47, .56, n.add(n.mul(n.noise(where, .55, 3), .8), n.mul(n.noise(where, 4, 3), .2)), 0., wet)
    c = n.mix(.35, pic('color.jpg', True), (0, 0, 0))
    c = n.mix(n.mul(puddle, .6), c, (.004, .004, .005))
    grit = n.step(.55, .7, n.noise(where, 9, 6), 0., .5)
    c = n.mix(grit, c, (.012, .01, .008))
    rough = n.mix(puddle, n.mul(pic('rough.jpg', False), .62), .025)
    nm = n.node('ShaderNodeNormalMap', Strength=1.2, Color=pic('normal.jpg', False))
    flat = n.node('ShaderNodeNewGeometry', 1)
    m = n.node('ShaderNodeMix', None, {'data_type': 'VECTOR'})
    n.link(n.step(.1, .8, puddle), m.inputs[0]); n.link(nm, m.inputs[4]); n.link(flat, m.inputs[5])
    return n.finish(n.surface(Base_Color=c, Roughness=rough, Normal=m.outputs[1], Specular_IOR_Level=.6))


def plain(name, color, rough=.5, metal=0., glow=0., coat=0.):
    n = Net(name)
    return n.finish(n.surface(Base_Color=color, Roughness=rough, Metallic=metal, Coat_Weight=coat, Emission_Color=color, Emission_Strength=glow))


def painted(name='painted', gun=False):
    """The game's own models carry their colour on their corners."""
    n = Net(name)
    where = n.node('ShaderNodeTexCoord', 3)
    c = n.node('ShaderNodeVertexColor', sets={'layer_name': 'Color'})
    wear = n.noise(where, 60 if gun else 7, 6)
    if gun:
        return n.finish(n.surface(Base_Color=n.mix(n.step(.55, .75, wear, 0., .35), n.mix(.45, c, (.01, .01, .012)), (.12, .12, .13)), Metallic=.65, Roughness=n.step(.3, .7, wear, .28, .5)))
    rust = n.step(.55, .68, wear)
    return n.finish(n.surface(Base_Color=n.mix(n.mul(rust, .7), n.mix(.35, c, (0, 0, 0)), (.045, .016, .007)), Roughness=n.mix(rust, .3, .85), Coat_Weight=.4, Coat_Roughness=.1, Normal=n.node('ShaderNodeBump', Strength=.2, Distance=.01, Height=wear)))


def glow(name, color, strength, soft=True):
    """Light that fades toward its edge, for flashes and sparks."""
    n = Net(name)
    e = n.node('ShaderNodeEmission', Color=color, Strength=strength)
    return n.finish(e)
