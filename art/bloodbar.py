"""Paints the blood of the loading bar: the stream with its bulging front, the ripples that run along it, and a drip.

    blender --background --python art/bloodbar.py -- <folder>        (src/assets/loading)
"""
import sys
from pathlib import Path

import bpy
import numpy as np

OUT = Path(sys.argv[sys.argv.index('--') + 1])
rng = np.random.default_rng(11)


def noise(h, w, sy, sx):
    """Smooth random lumps, `sy` by `sx` pixels large, -1 to 1. They repeat at the edges."""
    fy, fx = np.fft.fftfreq(h)[:, None], np.fft.fftfreq(w)[None]
    n = np.fft.ifft2(np.fft.fft2(rng.standard_normal((h, w))) * np.exp(-2 * np.pi ** 2 * ((fy * sy) ** 2 + (fx * sx) ** 2) / 4)).real
    return n / np.abs(n).max()


def save(name, rgb, alpha):
    h, w = alpha.shape
    px = np.dstack([np.broadcast_to(rgb, (h, w, 3)), alpha]).astype(np.float32)[::-1]
    img = bpy.data.images.new(name, w, h, alpha=True)
    img.alpha_mode = 'STRAIGHT'
    img.pixels.foreach_set(np.clip(px, 0, 1).ravel())
    scene = bpy.context.scene
    scene.view_settings.view_transform = 'Raw'
    scene.render.image_settings.file_format, scene.render.image_settings.color_mode, scene.render.image_settings.quality = 'WEBP', 'RGBA', 86
    img.save_render(str(OUT / f'{name}.webp'), scene=scene)
    print(name, (OUT / f'{name}.webp').stat().st_size)


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def light(height, bump=1.0):
    """Wet, thick and dark: nearly all of what is seen is the reflection of two lamps."""
    gy, gx = np.gradient(height * bump)
    nz = 1 / np.sqrt(gx ** 2 + gy ** 2 + 1)
    nx, ny = -gx * nz, -gy * nz
    def glint(x, y, z, sharp):
        half = np.array([x, y, z + 1.0]); half /= np.linalg.norm(half)
        return np.clip(nx * half[0] + ny * half[1] + nz * half[2], 0, 1) ** sharp
    return nz, np.clip(nx * -.3 + ny * -.7 + nz * .65, 0, 1), glint(-.35, -1.15, .75, 90) + .3 * glint(.9, -.5, .5, 45) + .22 * glint(.1, 1.2, .5, 30)


def paint(d, thick, ripples):
    """`d` is how far a pixel is inside the blood. It rises from its edge like a drop."""
    k = np.clip(d / thick, 0, 1)
    height = np.sqrt(1 - (1 - k) ** 2) * thick * .8 + ripples * k
    nz, soft, shine = light(height)
    red = np.array([.62, .012, .02]) * (.3 + .95 * soft[..., None]) * (1 - .25 * k[..., None])
    rgb = red + shine[..., None] * np.array([1., .62, .56]) * .85
    return rgb, smooth(-.7, .9, d)


# The stream, twice the size it is shown at. It fills the bar, and leaves an uneven bank at the top and bottom.
W, H = 1280, 112
y, x = np.mgrid[0:H, 0:W].astype(float)
top = 7 + 5 * noise(1, W, 1, 60)[0] + 2 * noise(1, W, 1, 18)[0]
low = H - 7 + 5 * noise(1, W, 1, 70)[0] + 2 * noise(1, W, 1, 20)[0]
# The front bulges, and one tongue runs ahead of the others.
v = (y - H / 2) / (H / 2)
front = W - 10 - 26 * np.abs(v) ** 3 - 26 * (1 - np.exp(-((v - .3) / .42) ** 2) - .55 * np.exp(-((v + .55) / .26) ** 2))
edge = np.minimum(y - top, low - y)
ahead = (front - x) * .8
soft = 12.
d = -soft * np.log(np.exp(-np.clip(edge, -200, 200) / soft) + np.exp(-np.clip(ahead, -200, 200) / soft))
save('stream', *paint(d, 34., 5 * noise(H, W, 14, 70) + 1.6 * noise(H, W, 5, 26)))

# Ripples and darker clots on top, which run along it. This one repeats from left to right.
W2 = 640
h = 11 * noise(H, W2, 12, 46) + 3 * noise(H, W2, 6, 22)
_, _, shine = light(h, 1.25)
clots = smooth(.12, .6, noise(H, W2, 13, 46))
glow = np.clip(shine * .75, 0, 1)
a = np.clip(glow + clots * .42, 0, 1)
save('ripples', np.array([1., .5, .45]) * (glow / np.maximum(a, 1e-4))[..., None] + np.array([.16, 0., .008]) * (1 - glow / np.maximum(a, 1e-4))[..., None], a)

# A drip, thin above and heavy below.
W3, H3 = 44, 220
y, x = np.mgrid[0:H3, 0:W3].astype(float)
r = 5.5 + 9 * np.exp(-y / 14) + 2.5 * smooth(120, 200, y)
stem = np.where(y < H3 - 20, r - np.abs(x - W3 / 2), -99)
bead = 13 - np.hypot(x - W3 / 2, (y - (H3 - 21)) * np.where(y < H3 - 21, .55, 1))
d = 3 * np.log(np.exp(np.clip(stem, -90, 90) / 3) + np.exp(np.clip(bead, -90, 90) / 3))
save('drip', *paint(d, 13., np.zeros_like(d)))
