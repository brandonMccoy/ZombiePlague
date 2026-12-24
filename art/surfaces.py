"""Packs the scanned surfaces from art/library, and the painted ones still in use, into src/assets/models/surface.

    blender --background --python art/surfaces.py [-- brick rust ...]

Two pictures each. <nn>-<name>.webp is colour, evened out to mid grey (188) so a model's own colour shows, and darkened in its
creases. <nn>-<name>-r.webp is relief: red and green are bumps, blue is roughness.
Prints the true average colour of every scan, for code that wants to look like the original.
"""
import os, sys
import numpy as np
import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
LIBRARY, MODELS = os.path.join(HERE, 'library', 'textures'), os.path.join(HERE, '..', 'src', 'assets', 'models')
N = 1024
PAINTED = ('plain', 'asphalt', 'concrete', 'brick', 'metal', 'rust', 'cloth', 'leather', 'skin', 'gore', 'wood', 'glass', 'rubber', 'dirt', 'gun', 'leaf')
# Order matters: src/assets/surface.ts reads the same list. A name in quotes is a scan; None keeps the picture painted by textures.py.
# The number says how much of the scan's own contrast to keep.
LAYERS = {
    'plain': None, 'asphalt': ('worn_asphalt', 1), 'concrete': ('dirty_concrete', .8), 'brick': ('red_brick_03', 1),
    'metal': ('blue_metal_plate', .9), 'rust': ('rusty_metal_02', 1), 'cloth': ('denim_fabric_04', 1), 'leather': ('fabric_leather_02', .8),
    'skin': None, 'gore': None, 'wood': None, 'glass': None, 'rubber': None, 'dirt': ('park_dirt', 1), 'gun': None, 'leaf': None,
    'paving': ('concrete_pavement', 1), 'broken': ('cracked_concrete', 1), 'grass': ('withered_grass', 1), 'leaves': ('dry_decay_leaves', 1),
    'oldbrick': ('mixed_brick_wall', .75), 'palebrick': ('worn_brick_wall', 1), 'plaster': ('damaged_plaster', .8), 'shutter': ('painted_metal_shutter', 1),
    'corrugated': ('corrugated_iron_02', 1), 'paintmetal': ('rusty_painted_metal', .8), 'planks': ('wood_planks_grey', 1), 'gravel': ('tarred_gravel', 1),
    'mud': ('brown_mud_leaves_01', 1), 'bark': ('bark_brown_02', .8), 'cracks': ('asphalt_02', 1), 'tarmac': ('aerial_asphalt_01', 1),
}


def load(path, size=None):
    """Rows from the top, as the picture stores them, 0 to 1."""
    img = bpy.data.images.load(path)
    img.colorspace_settings.name = 'Non-Color'
    if size and tuple(img.size) != (size, size):
        img.scale(size, size)
    w, h = img.size
    px = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(px)
    bpy.data.images.remove(img)
    return px.reshape(h, w, 4)[::-1, :, :3]


def save(path, px, quality):
    h, w = px.shape[:2]
    img = bpy.data.images.new('out', w, h)
    img.colorspace_settings.name = 'Non-Color'
    full = np.ones((h, w, 4), np.float32)
    full[..., :3] = np.clip(px, 0, 1)
    img.pixels.foreach_set(full[::-1].ravel())
    img.filepath_raw, img.file_format = path, 'WEBP'
    img.save(quality=quality)
    bpy.data.images.remove(img)
    return os.path.getsize(path)


def linear(c):
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)


def srgb(c):
    return np.where(c <= .0031308, c * 12.92, 1.055 * np.maximum(c, 1e-9) ** (1 / 2.4) - .055)


def scan(folder, keep):
    at = lambda n: os.path.join(LIBRARY, folder, n + '.jpg')
    c, normal, rough = linear(load(at('color'), N)), load(at('normal'), N), load(at('rough'), N)[..., 0]
    mean = c.mean((0, 1))
    c = 1 + (c / mean - 1) * keep
    if os.path.exists(at('ao')):
        ao = load(at('ao'), N)[..., :1]
        c = c * (.45 + .55 * ao / max(ao.mean(), .2))
    # Scans point green up the picture. Our pictures point it down.
    relief = np.stack([normal[..., 0], 1 - normal[..., 1], rough], -1)
    return srgb(np.clip(c * .5, 0, 1)), relief, '#%02x%02x%02x' % tuple(int(255 * v) for v in srgb(mean))


def main():
    only = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    out = os.path.join(MODELS, 'surface')
    os.makedirs(out, exist_ok=True)
    old = [load(os.path.join(MODELS, f)) for f in ('surface.jpg', 'relief.jpg')]
    total = 0
    for i, (name, source) in enumerate(LAYERS.items()):
        if only and name not in only:
            continue
        if source:
            color, relief, mean = scan(*source)
        else:
            k = PAINTED.index(name)
            at = np.s_[k // 4 * 512:(k // 4 + 1) * 512, k % 4 * 512:(k % 4 + 1) * 512]
            color, relief, mean = old[0][at], old[1][at], 'painted'
        size = [save(os.path.join(out, f'{i:02}-{name}{end}.webp'), px, q) for end, px, q in (('', color, 82), ('-r', relief, 86))]
        total += sum(size)
        print('LAYER', name, mean, *color.shape[:2], size)
    print('LAYER total', total)


if __name__ == '__main__':
    main()
