"""Builds the player and most zombies from MakeHuman bodies, skins, clothes and hair (all CC0, see art/library/humans).

    blender --background --python art/people.py [-- walker1 player ...]

Needs the MPFB extension, and its packs unpacked in art/library/humans/x. Everyone is fully dressed; skin hidden by clothes is cut away.
Writes src/assets/models/people.glb and, for each look, people/<name>.webp (colour, alpha for hair) and <name>-r.webp (bumps, roughness).
"""
import glob, importlib, math, os, sys
import numpy as np
import bpy, addon_utils
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
PACKS, OUT = os.path.join(HERE, 'library', 'humans', 'x'), os.path.join(HERE, '..', 'src', 'assets', 'models')
SIZE = 1024
FINE = False  # tools/splash/cast.py keeps every triangle, for close-ups
addon_utils.enable('bl_ext.user_default.mpfb')
from bl_ext.user_default.mpfb.services.humanservice import HumanService
from bl_ext.user_default.mpfb.services.targetservice import TargetService

# sex 0 woman 1 man; age .5 is 25 years, 1 is 90; heavy and strong around .5; tall in metres is set at the end.
def who(sex, age, heavy, strong, tall, race, skin, wear, tris=9000, tone=(1, 1, 1), **more):
    return dict(sex=sex, age=age, heavy=heavy, strong=strong, tall=tall, race=race, skin=skin, wear=wear, tris=tris, tone=tone, **more)


LOOKS = {
    'player': who(1, .55, .5, .72, 1.8, 'caucasian', 'middleage_caucasian_male', ['male_casualsuit05', 'toigo_ankle_boots_male', 'short02'], 12000, pack=True),
    'walker1': who(1, .72, .5, .45, 1.76, 'caucasian', 'old_caucasian_male', ['male_casualsuit03', 'shoes01', 'short04']),
    'walker2': who(1, .66, .62, .4, 1.78, 'caucasian', 'middleage_caucasian_male', ['toigo_male_suit_3', 'shoes03', 'short02']),
    'walker3': who(1, .7, .7, .5, 1.74, 'caucasian', 'middleage_caucasian_male', ['male_worksuit01', 'shoes04']),
    'walker4': who(1, .6, .4, .4, 1.8, 'asian', 'middleage_asian_male', ['male_casualsuit05', 'shoes02', 'short03']),
    'walker5': who(0, .55, .45, .4, 1.68, 'caucasian', 'middleage_caucasian_female', ['female_casualsuit01', 'shoes06', 'long01']),
    'walker6': who(0, .72, .55, .4, 1.65, 'african', 'middleage_african_female', ['female_elegantsuit01', 'toigo_flats', 'bob01']),
    'walker7': who(1, .55, .45, .5, 1.82, 'african', 'middleage_african_male', ['male_casualsuit06', 'shoes05', 'afro01']),
    'walker8': who(0, .8, .5, .35, 1.62, 'asian', 'old_asian_female', ['toigo_female_suit', 'toigo_ballet_flats', 'bob02']),
    'runner1': who(1, .45, .3, .55, 1.78, 'caucasian', 'young_caucasian_male', ['male_casualsuit04', 'shoes06', 'short01']),
    'runner2': who(0, .47, .3, .5, 1.7, 'caucasian', 'young_caucasian_female', ['female_casualsuit02', 'shoes05', 'ponytail01']),
    'runner3': who(1, .45, .3, .5, 1.76, 'african', 'young_african_male', ['male_casualsuit02', 'shoes05', 'short04']),
    'brute1': who(1, .6, .85, .95, 2.02, 'caucasian', 'middleage_caucasian_male', ['male_casualsuit01', 'toigo_ankle_boots_male'], 11000),
    'brute2': who(1, .55, .9, .9, 2.04, 'african', 'middleage_african_male', ['male_worksuit01', 'shoes04'], 11000),
    'brute3': who(1, .65, .8, 1, 2.0, 'caucasian', 'old_caucasian_male', ['male_casualsuit05', 'toigo_ankle_boots_male', 'short03'], 11000),
    'bloater1': who(1, .6, 1, .35, 1.86, 'caucasian', 'middleage_caucasian_male', ['elvs_crude_t-shirt_male', 'cortu_cargo_pants', 'shoes02'], 12500, gas=.27),
    'bloater2': who(1, .7, 1, .3, 1.8, 'caucasian', 'old_caucasian_male', ['male_casualsuit02', 'shoes04', 'short04'], 12500, gas=.23),
}
# The game's bones, each with the rig bones it takes over. The first one named is where it turns.
BONES = {
    'hips': (None, ['pelvis', 'Root']), 'spine': ('hips', ['spine_01']), 'chest': ('spine', ['spine_02', 'spine_03']), 'neck': ('chest', ['neck_01']), 'head': ('neck', ['head']),
}
for s, S in (('l', 'L'), ('r', 'R')):
    BONES |= {
        'clav' + S: ('chest', ['clavicle_' + s]), 'arm' + S: ('clav' + S, ['upperarm_' + s]), 'fore' + S: ('arm' + S, ['lowerarm_' + s]), 'hand' + S: ('fore' + S, ['hand_' + s, f'thumb_01_{s}', f'thumb_02_{s}', f'thumb_03_{s}']),
        'grip' + S: ('hand' + S, [f'middle_01_{s}'] + [f'{f}_0{i}_{s}' for f in ('index', 'middle', 'ring', 'pinky') for i in (1, 2, 3) if (f, i) != ('middle', 1)]),
        'thigh' + S: ('hips', ['thigh_' + s]), 'calf' + S: ('thigh' + S, ['calf_' + s]), 'foot' + S: ('calf' + S, ['foot_' + s, 'ball_' + s]),
    }


def find(name, *ends):
    for end in ends:
        hits = glob.glob(os.path.join(PACKS, '**', name + end), recursive=True)
        if hits:
            return hits[0]
    raise FileNotFoundError(name)


def pixels(path, size):
    """The picture, top row first, scaled to a square."""
    img = bpy.data.images.load(path)
    img.colorspace_settings.name = 'Non-Color'
    img.alpha_mode = 'CHANNEL_PACKED'
    img.scale(size, size)
    px = np.empty(size * size * 4, np.float32)
    img.pixels.foreach_get(px)
    bpy.data.images.remove(img)
    return px.reshape(size, size, 4)[::-1]


def blur(a, r):
    for axis in (0, 1):
        pad = np.concatenate([np.take(a, range(-r, 0), axis), a, np.take(a, range(0, r), axis)], axis)
        c = np.cumsum(pad, axis)
        a = (np.take(c, range(2 * r, c.shape[axis]), axis) - np.concatenate([np.zeros_like(np.take(c, [0], axis)), np.take(c, range(0, c.shape[axis] - 2 * r - 1), axis)], axis)) / (2 * r + 1)
        a = np.take(a, range(pad.shape[axis] - 2 * r), axis) if a.shape[axis] > pad.shape[axis] - 2 * r else a
    return a


def slopes(h, strength):
    dx, dy = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * strength, (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * strength
    n = np.stack([-dx, -dy, np.ones_like(h)], -1)
    return n / np.linalg.norm(n, axis=-1, keepdims=True)


def bake(o, uv_layer):
    """Applies shape keys and every modifier but the bones, and gives back plain mesh data."""
    for m in [m for m in o.modifiers if m.type in ('ARMATURE', 'SUBSURF')]:
        o.modifiers.remove(m)
    dep = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dep), preserve_all_data_layers=True, depsgraph=dep)
    new = bpy.data.objects.new(o.name + '.done', me)
    bpy.context.collection.objects.link(new)
    for g in o.vertex_groups:
        new.vertex_groups.new(name=g.name)
    new.matrix_world = o.matrix_world
    return new


# Where each part's picture goes on the sheet: x, y and size, in shares of it, from the top left.
SLOTS = {'skin': (0, 0, .5), 'wear0': (.5, 0, .5), 'wear1': (0, .5, .5), 'shoes': (.5, .5, .25), 'hair': (.75, .5, .25), 'eyes': (.5, .75, .125), 'teeth': (.625, .75, .125), 'tongue': (.5, .875, .125), 'brows': (.75, .75, .25)}
ROUGH = {'skin': .52, 'wear0': .88, 'wear1': .88, 'shoes': .5, 'hair': .55, 'eyes': .12, 'teeth': .3, 'tongue': .3, 'brows': .6}


def build(name, look):
    bpy.ops.object.select_all(action='DESELECT')
    macro = TargetService.get_default_macro_info_dict()
    macro.update(gender=look['sex'], age=look['age'], muscle=look['strong'], weight=look['heavy'], height=.55, proportions=.5)
    macro['race'] = {r: float(r == look['race']) for r in ('african', 'asian', 'caucasian')}
    body = HumanService.create_human(macro_detail_dict=macro, detailed_helpers=True, extra_vertex_groups=True)
    for path, amount in look.get('face', []):  # an expression, for the splash film
        TargetService.load_target(body, path, weight=amount)
    rig = HumanService.add_builtin_rig(body, 'game_engine')
    parts, sheet, relief = [('skin', body, find(look['skin'], '.mhmat'))], np.zeros((SIZE, SIZE, 4), np.float32), np.zeros((SIZE, SIZE, 3), np.float32)
    wears = 0
    for item in [*look['wear'], 'low-poly', *look.get('inside', [])]:
        path = find(item, '.mhclo')
        slot = 'eyes' if item == 'low-poly' else 'teeth' if 'teeth' in item else 'tongue' if 'tongue' in item else 'brows' if 'eyebrow' in item else 'hair' if os.sep + 'hair' + os.sep in path else 'shoes' if 'shoes' in item or 'boots' in item or 'flats' in item else f'wear{wears}'
        wears += slot.startswith('wear')
        o = HumanService.add_mhclo_asset(path, body, asset_type={'eyes': 'Eyes', 'hair': 'Hair', 'teeth': 'Teeth', 'tongue': 'Tongue', 'brows': 'Eyebrows'}.get(slot, 'Clothes'), subdiv_levels=0, material_type='MAKESKIN')
        parts.append((slot, o, None))
    made = []
    for slot, o, mhmat in parts:
        x, y, s = SLOTS[slot]
        n = int(SIZE * s)
        at = np.s_[int(y * SIZE):int(y * SIZE) + n, int(x * SIZE):int(x * SIZE) + n]
        color, bump = textures(o, mhmat, n)
        rgb = color[..., :3]
        lum = rgb.mean(-1)
        normal = slopes(lum, 2.2 if slot != 'skin' else 1.6)
        if bump is not None:
            normal = np.stack([bump[..., 0] * 2 - 1, 1 - bump[..., 1] * 2, bump[..., 2] * 2 - 1], -1)
        sheet[at] = color
        if slot not in ('hair', 'brows'):
            sheet[at][..., 3] = 1
        relief[at] = np.stack([normal[..., 0] * .5 + .5, normal[..., 1] * .5 + .5, np.clip(ROUGH[slot] + (.5 - lum) * .15, .05, 1)], -1)
        m = bake(o, None)
        uv = m.data.uv_layers.active.data if m.data.uv_layers.active else m.data.uv_layers[0].data
        co = np.empty(len(uv) * 2, np.float32)
        uv.foreach_get('uv', co)
        co = co.reshape(-1, 2)
        co = np.clip(co, .002, .998)
        co[:, 0] = x + co[:, 0] * s
        co[:, 1] = 1 - (y + (1 - co[:, 1]) * s)
        for layer in list(m.data.uv_layers)[1:]:
            m.data.uv_layers.remove(layer)
        m.data.uv_layers[0].name = 'UVMap'
        m.data.uv_layers[0].data.foreach_set('uv', co.ravel())
        # Which kind of stuff it is, for the shader: 0 skin, 1 cloth, 2 leather, 3 hair, 4 eye.
        kind = {'skin': 0, 'shoes': 2, 'hair': 3, 'brows': 3, 'eyes': 4, 'teeth': 5, 'tongue': 5}.get(slot, 1)
        c = m.data.color_attributes.new('Kind', 'FLOAT_COLOR', 'POINT')
        c.data.foreach_set('color', np.tile([kind / 4, 0, 0, 1], len(m.data.vertices)).astype(np.float32))
        made.append((slot, m))
    if look.get('pack'):
        made += backpack(made, rig, sheet, relief)
    if look.get('dress'):  # what crew.py adds and paints over
        made += look['dress'](look, made, rig, sheet, relief)
    joints = {b: rig.matrix_world @ rig.data.bones[src[0]].head_local for b, (_, src) in BONES.items()}
    tips = {b: rig.matrix_world @ rig.data.bones[src[0]].tail_local for b, (_, src) in BONES.items()}
    if look.get('lamp'):
        tips['lamp'] = look['lamp']
    bpy.ops.object.select_all(action='DESELECT')
    # Faces and hands keep their detail. Cloth can give up more.
    total = sum(tris(m) for _, m in made)
    for slot, m in made:
        want = {'eyes': 160, 'hair': 1700, 'shoes': 1000}.get(slot)
        if slot == 'pack':
            want = 9999
        elif want is None:
            want = max(1500, look['tris'] * (.36 if slot == 'skin' else .4 / max(1, wears) * 1.0))
        if name != 'player':
            want *= .62
        if tris(m) > want and not FINE:
            d = m.modifiers.new('d', 'DECIMATE'); d.ratio = want / tris(m)
        t = m.modifiers.new('t', 'TRIANGULATE')
        bpy.context.view_layer.objects.active = m
        for mod in list(m.modifiers):
            bpy.ops.object.modifier_apply(modifier=mod.name)
        m.select_set(True)
    bpy.context.view_layer.objects.active = made[0][1]
    made[0][1].select_set(True)
    bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = o.data.name = name
    merge_groups(o)
    # Feet on the floor, the right height, facing -y as Blender people do.
    co = np.empty(len(o.data.vertices) * 3, np.float32); o.data.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    low, k = co[:, 2].min(), look['tall'] / np.ptp(co[:, 2])
    fit = Matrix.Scale(k, 4) @ Matrix.Translation((0, 0, -low))
    o.data.transform(fit)
    if look.get('gas'):  # a belly blown up like a balloon, and swollen all over
        co = (co - (0, 0, low)) * k
        mid = np.array((0, .02, look['tall'] * .6))
        d = co - mid
        near = np.exp(-((d[:, 0] / .3) ** 2 + (d[:, 2] / .27) ** 2)) * np.clip(.35 - d[:, 1] * 3, .12, 1)
        co += d / np.maximum(.05, np.linalg.norm(d, axis=1, keepdims=True)) * (near * look['gas'])[:, None]
        o.data.vertices.foreach_set('co', co.astype(np.float32).ravel())
        o.data.update()
    arm = skeleton(name, {b: fit @ v for b, v in joints.items()}, {b: fit @ v for b, v in tips.items()})
    o.parent = arm
    mod = o.modifiers.new('Armature', 'ARMATURE'); mod.object = arm
    o.data.materials.clear()
    o.data.materials.append(bpy.data.materials.get('person') or bpy.data.materials.new('person'))
    for p in o.data.polygons:
        p.material_index = 0
        p.use_smooth = True
    # A rough copy, which is all that shadows need.
    low = o.copy(); low.data = o.data.copy(); low.name = low.data.name = name + '.low'; low.parent = arm
    bpy.context.collection.objects.link(low); low.modifiers.clear()
    d = low.modifiers.new('d', 'DECIMATE'); d.ratio = 1300 / tris(low)
    for x in bpy.context.selected_objects: x.select_set(False)
    bpy.context.view_layer.objects.active = low; low.select_set(True)
    bpy.ops.object.modifier_apply(modifier='d')
    mod = low.modifiers.new('Armature', 'ARMATURE'); mod.object = arm
    for old in [body, rig, *[p[1] for p in parts[1:]]]:
        if old.name in bpy.data.objects:
            bpy.data.objects.remove(old, do_unlink=True)
    os.makedirs(os.path.join(OUT, 'people'), exist_ok=True)
    size = [save(os.path.join(OUT, 'people', f'{name}.webp'), sheet, 86), save(os.path.join(OUT, 'people', f'{name}-r.webp'), relief, 86)]
    print('PERSON', name, 'tris', tris(o), 'from', total, 'height', round(look['tall'], 2), 'bytes', size, 'slots', [s for s, _ in parts and [(p[0], 0) for p in parts]])
    return arm, o


def backpack(made, rig, sheet, relief):
    """A worn canvas pack with a bedroll, its straps laid over the jacket."""
    x, y, s = SLOTS['wear1']
    n = int(SIZE * s)
    at = np.s_[int(y * SIZE):int(y * SIZE) + n, int(x * SIZE):int(x * SIZE) + n]
    lib = os.path.join(HERE, 'library', 'textures', 'denim_fabric_04')
    weave, bump = pixels(os.path.join(lib, 'color.jpg'), n)[..., :3].mean(-1), pixels(os.path.join(lib, 'normal.jpg'), n)[..., :3]
    sheet[at][..., :3] = np.array([.30, .27, .17]) * (weave / weave.mean())[..., None] ** 1.4
    # The right hand strip of the slot is leather, for straps.
    sheet[at][:, int(n * .8):, :3] = np.array([.13, .085, .05]) * (weave / weave.mean())[:, int(n * .8):, None]
    sheet[at][..., 3] = 1
    relief[at] = np.stack([bump[..., 0], 1 - bump[..., 1], np.full((n, n), .9)], -1)
    jacket = next(m for slot, m in made if slot == 'wear0')
    co = np.array([jacket.matrix_world @ v.co for v in jacket.data.vertices])
    k = np.ptp(np.array([v.co.z for slot, m in made for v in m.data.vertices])) / 1.8
    neck, waist = rig.matrix_world @ rig.data.bones['neck_01'].head_local, rig.matrix_world @ rig.data.bones['spine_01'].head_local
    back = co[(np.abs(co[:, 0]) < .15 * k) & (co[:, 2] < neck.z) & (co[:, 2] > waist.z)][:, 1].max()
    out = []

    def shape(loc, size, bevel, u=(0, .75), roll=False):
        if roll:
            bpy.ops.mesh.primitive_cylinder_add(vertices=14, radius=.5, depth=1, rotation=(0, math.pi / 2, 0))
        else:
            bpy.ops.mesh.primitive_cube_add(size=1)
        o = bpy.context.active_object
        bpy.ops.object.transform_apply(rotation=True)
        o.scale = [v * k for v in size]
        o.location = loc
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        b = o.modifiers.new('b', 'BEVEL'); b.width = bevel * k; b.segments = 3; b.limit_method = 'ANGLE'
        bpy.ops.object.modifier_apply(modifier='b')
        # Sagging canvas has no flat sides.
        for v in o.data.vertices:
            v.co += Vector([math.sin(v.co[(i + 1) % 3] * 31 / k + i) * .006 * k for i in range(3)])
        finish(o, u)
        return o

    def finish(o, u):
        o.data.uv_layers.new(name='UVMap') if not o.data.uv_layers else None
        o.data.uv_layers[0].name = 'UVMap'
        uv = o.data.uv_layers[0].data
        for p in o.data.polygons:
            axis = max(range(3), key=lambda i: abs(p.normal[i]))
            for li in p.loop_indices:
                c = o.data.vertices[o.data.loops[li].vertex_index].co / k
                a, b_ = [(c.y, c.z), (c.x, c.z), (c.x, c.y)][axis]
                uv[li].uv = (x + (u[0] + (a * 1.3 % 1) * (u[1] - u[0])) * s, 1 - (y + (.02 + (b_ * 1.3 % 1) * .96) * s))
        c = o.data.color_attributes.new('Kind', 'FLOAT_COLOR', 'POINT')
        c.data.foreach_set('color', np.tile([.25, 0, 0, 1], len(o.data.vertices)).astype(np.float32))
        g = o.vertex_groups.new(name='spine_03')
        g.add(range(len(o.data.vertices)), 1, 'REPLACE')
        out.append(('pack', o))

    mid = (neck.z + waist.z) / 2 + .02 * k
    shape((0, back + .085 * k, mid), (.32, .17, .46), .05)
    shape((0, back + .185 * k, mid - .08 * k), (.24, .07, .22), .03)
    shape((0, back + .1 * k, mid + .235 * k), (.33, .2, .05), .02)
    for side in (-1, 1):
        shape((side * .185 * k, back + .08 * k, mid - .1 * k), (.07, .12, .2), .025)
        shape((side * .09 * k, back + .09 * k, mid + .28 * k), (.025, .17, .16), .008, (.82, .98))
    shape((0, back + .09 * k, mid + .3 * k), (.44, .135, .135), .02, roll=True)
    # Straps: a ribbon from the pack, over the shoulder and down to the ribs, then pressed onto the jacket.
    for side in (-1, 1):
        path = [(.115, .12, .16), (.12, .03, .235), (.125, -.06, .215), (.125, -.14, .12), (.13, -.17, .0), (.155, -.14, -.12), (.18, -.03, -.19), (.17, .08, -.2)]
        pts = [Vector((side * a * k, back - .12 * k + b_ * k, mid + c_ * k)) for a, b_, c_ in path]
        fine = [pts[i].lerp(pts[i + 1], j / 4) for i in range(len(pts) - 1) for j in range(4)] + [pts[-1]]
        verts = [p + Vector((d * .024 * k, 0, 0)) for p in fine for d in (-1, 1)]
        faces = [(i * 2, i * 2 + 1, i * 2 + 3, i * 2 + 2) for i in range(len(fine) - 1)]
        me = bpy.data.meshes.new('strap'); me.from_pydata(verts, [], faces)
        o = bpy.data.objects.new('strap', me); bpy.context.collection.objects.link(o)
        bpy.context.view_layer.objects.active = o
        w = o.modifiers.new('w', 'SHRINKWRAP'); w.target = jacket; w.offset = .012 * k; w.wrap_method = 'NEAREST_SURFACEPOINT'; w.wrap_mode = 'ABOVE_SURFACE'
        t = o.modifiers.new('t', 'SOLIDIFY'); t.thickness = .012 * k
        bpy.ops.object.select_all(action='DESELECT'); o.select_set(True)
        for m in ('w', 't'):
            bpy.ops.object.modifier_apply(modifier=m)
        finish(o, (.82, .98))
    return out


def tris(m):
    return sum(len(p.vertices) - 2 for p in m.data.polygons)


def textures(o, mhmat, n):
    """Colour and normal map of a part, from its material."""
    if mhmat is None:
        color = normal = None
        for slot in o.material_slots:
            for node in slot.material.node_tree.nodes if slot.material and slot.material.node_tree else []:
                if node.type == 'TEX_IMAGE' and node.image:
                    path = bpy.path.abspath(node.image.filepath)
                    label = (node.name + node.label + os.path.basename(path)).lower()
                    if 'normal' in label or '_nrm' in label:
                        normal = path
                    elif 'bump' not in label and 'spec' not in label and color is None:
                        color = path
    else:
        fields = dict(l.split(None, 1) for l in open(mhmat, encoding='utf8', errors='ignore') if len(l.split(None, 1)) == 2)
        color, normal = os.path.join(os.path.dirname(mhmat), fields['diffuseTexture'].strip()), None
    c = pixels(color, n) if color else np.ones((n, n, 4), np.float32) * .3
    return c.copy(), pixels(normal, n)[..., :3] if normal and os.path.exists(normal) else None


def merge_groups(o):
    """Folds the rig's fifty bones into the game's, four to a corner at most."""
    owner = {src: b for b, (_, list_) in BONES.items() for src in list_}
    names, index = [g.name for g in o.vertex_groups], {b: i for i, b in enumerate(BONES)}
    w = np.zeros((len(o.data.vertices), len(BONES)), np.float32)
    for v in o.data.vertices:
        for g in v.groups:
            b = owner.get(names[g.group])
            if b:
                w[v.index, index[b]] += g.weight
    keep = np.sort(w, 1)[:, -4][:, None]
    w = np.where(w >= np.maximum(keep, .01), w, 0)
    lost = w.sum(1) < .01
    w[lost, index['head']] = 1
    w /= w.sum(1, keepdims=True)
    o.vertex_groups.clear()
    for b, i in index.items():
        g = o.vertex_groups.new(name=b)
        for v in np.nonzero(w[:, i])[0]:
            g.add([int(v)], float(w[v, i]), 'REPLACE')
    if lost.sum():
        print('PERSON unweighted', o.name, int(lost.sum()))


def skeleton(name, joints, tips):
    data = bpy.data.armatures.new(name + '.bones')
    arm = bpy.data.objects.new(name + '.rig', data)
    bpy.context.collection.objects.link(arm)
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='EDIT')
    for b, (parent, _) in BONES.items():
        e = data.edit_bones.new(b)
        # Every bone has the same axes, so the game can pose them all alike. Its real direction is a joint of its own.
        e.head, e.tail = joints[b], joints[b] + Vector((0, 0, .08))
        e.roll = 0
        if parent:
            e.parent = data.edit_bones[parent]
        if b[:-1] in ('grip', 'foot') or b == 'head':
            t = data.edit_bones.new('tip.' + b)
            t.head, t.tail, t.parent = tips[b], tips[b] + Vector((0, 0, .05)), e
        if b == 'head' and 'lamp' in tips:
            t = data.edit_bones.new('tip.lamp')
            t.head, t.tail, t.parent = tips['lamp'], tips['lamp'] + Vector((0, 0, .05)), e
    bpy.ops.object.mode_set(mode='OBJECT')
    return arm


def save(path, px, quality):
    h, w, d = px.shape
    img = bpy.data.images.new('out', w, h, alpha=d == 4)
    img.colorspace_settings.name = 'Non-Color'
    img.alpha_mode = 'CHANNEL_PACKED'
    full = np.ones((h, w, 4), np.float32)
    full[..., :d] = np.clip(px, 0, 1)
    img.pixels.foreach_set(full[::-1].ravel())
    img.filepath_raw, img.file_format = path, 'WEBP'
    img.save(quality=quality)
    bpy.data.images.remove(img)
    return os.path.getsize(path)


def main(file='people'):
    only = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    done = []
    for name, look in LOOKS.items():
        if not only or name in only:
            done += build(name, look)
    bpy.ops.object.select_all(action='DESELECT')
    for o in done:
        o.select_set(True)
    path = os.path.join(OUT, file + ('.glb' if not only else '-test.glb'))
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_texcoords=True, export_normals=True,
                              export_materials='EXPORT', export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_animations=False, export_skins=True,
                              export_influence_nb=4, export_morph=False, export_def_bones=False, export_rest_position_armature=True)
    print('PERSON glb', os.path.getsize(path))
    if file == 'people':
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, 'people.blend'))


if __name__ == '__main__':
    main()
