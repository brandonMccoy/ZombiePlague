"""Paints every tiling surface with numpy and packs them into two 4 x 4 sheets.

surface.jpg  colour. Mid grey (188) leaves the model's own colour alone.
relief.jpg   red and green: bumps as a normal map. Blue: roughness.
"""
import os
import numpy as np
import bpy

N, GRID = 512, 4
# Order matters: src/assets/surface.ts reads the same numbers. Second value: metres one tile covers.
LAYERS = {
    'plain': 1.5, 'asphalt': 5.0, 'concrete': 4.0, 'brick': 2.0, 'metal': 2.0, 'rust': 1.6, 'cloth': 0.5, 'leather': 0.6,
    'skin': 0.5, 'gore': 0.4, 'wood': 1.0, 'glass': 2.0, 'rubber': 0.6, 'dirt': 3.0, 'gun': 0.5, 'leaf': 1.4,
}
INDEX = {name: i for i, name in enumerate(LAYERS)}
rng = np.random.default_rng(11)
FX, FY = np.meshgrid(np.fft.fftfreq(N) * N, np.fft.fftfreq(N) * N)


def noise(power=2.0, lo=1, hi=256, sx=1.0, sy=1.0):
    """Seamless fractal noise, about -1 to 1. Raising sx or sy stretches it along the other axis."""
    f = np.hypot(FX * sx, FY * sy)
    amp = np.where((f >= lo) & (f <= hi), 1 / np.maximum(f, 1) ** (power / 2 + .5), 0)
    out = np.fft.ifft2(np.fft.fft2(rng.standard_normal((N, N))) * amp).real
    return np.clip(out / (out.std() * 2.5 + 1e-9), -1, 1)


def cells(n):
    """Distances to the nearest and second nearest of n points, wrapping round."""
    y, x = np.mgrid[0:N, 0:N] / N
    best = np.full((2, N, N), 9.0)
    for px, py in rng.random((n, 2)):
        dx, dy = np.abs(x - px), np.abs(y - py)
        d = np.hypot(np.minimum(dx, 1 - dx), np.minimum(dy, 1 - dy))
        best[1] = np.where(d < best[0], best[0], np.minimum(best[1], d))
        best[0] = np.minimum(best[0], d)
    return best * np.sqrt(n)


def step(a, lo, hi):
    t = np.clip((a - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    return a + (b - a) * t[..., None]


def flat(r, g=None, b=None):
    g = r if g is None else g
    return np.ones((N, N, 3)) * np.array([r, g, r if b is None else b], float)


def shade(col, amount):
    return col * (1 + amount[..., None])


def cracks(n, width):
    c = cells(n)
    return 1 - step(c[1] - c[0] + noise(2, 6, 60) * .12, 0, width)


def paint():
    """Returns {layer: (colour 0..1 where .74 is neutral, height in rough units, roughness)}."""
    out, G = {}, .74
    y, x = np.mgrid[0:N, 0:N] / N

    a = noise(2)
    out['plain'] = (shade(flat(G), a * .16 + noise(1, 40) * .06), noise(1.5, 20) * .6, .72 + a * .14)

    tar = noise(2.4, 1, 20)
    chip = step(noise(.4, 60, 220), .1, .9)
    cr = cracks(7, .022) * step(noise(2, 1, 6), .0, .4)
    col = shade(flat(.7, .7, .72), chip * .3 + tar * .2 + noise(.5, 60) * .1 - .12)
    out['asphalt'] = (mix(col, flat(.34), cr * .7), chip * .8 + noise(1.4, 20) * .5 - cr * 2, .74 - chip * .1 + tar * .12)

    big = noise(2.2, 1, 40)
    cr = cracks(5, .02) * step(noise(2, 1, 5), .1, .4)
    pits = step(noise(1, 30, 120), .55, .8)
    stain = step(noise(2.4, 1, 14), .1, .8)
    col = mix(shade(flat(G, .73, .7), big * .15 + noise(.6, 60) * .06), flat(.38, .35, .3), stain * .6)
    out['concrete'] = (mix(mix(col, flat(.26), cr * .8), flat(.45), pits * .4), big * .6 - cr * 2.5 - pits * 1 + noise(1, 40) * .5, .84 - stain * .2)

    rows, cols = 26, 8  # bricks
    r = np.floor(y * rows).astype(int)
    u = x * cols + (r % 2) * .5
    c = np.floor(u).astype(int) % cols
    ex, ey = np.minimum(u % 1, 1 - u % 1) / cols, np.minimum(y * rows % 1, 1 - y * rows % 1) / rows
    edge = step(np.minimum(ex, ey) + noise(1.6, 10, 120) * .0022, .0016, .0052)
    tone = rng.random((rows, cols))[r, c]
    soot = step(noise(2.4, 1, 8, 2.5, .6), .0, .8)
    face = shade(flat(.78, .7, .66), (tone - .5) * .55 + noise(1.4, 10) * .16)
    face = np.where((tone > .93)[..., None], flat(.4, .36, .34), face)
    out['brick'] = (mix(mix(flat(.5, .49, .46), face, edge), flat(.22, .21, .2), soot * .6), edge * 5 + noise(1, 20) * 1.0 + tone, .9 - soot * .08)

    chips = step(noise(1.9, 2, 200) + noise(2.4, 1, 6) * .5, .6, .74)
    halo = step(noise(1.9, 2, 40), .3, 1) * .5
    scratch = step(noise(.6, 1, 256, .15, 6), .78, .95)
    streak = step(noise(1.6, 1, 256, 5, .25), .2, .9)
    col = shade(flat(G), noise(2.4, 1, 20) * .14)
    col = mix(mix(col, flat(.5, .4, .32), np.maximum(streak * .45, halo * .5)), flat(.9), scratch * .3)
    out['metal'] = (mix(col, flat(.42, .24, .15), chips), -chips * 2.2 + noise(2, 2, 30) * 1.2 - scratch * .5, .34 + chips * .5 + streak * .25 + noise(2, 1, 30) * .1)

    b1, b2 = noise(2, 2), noise(1.3, 12)
    col = mix(mix(flat(.44, .27, .17), flat(.66, .4, .22), step(b1, -.3, .7)), flat(.2, .14, .12), step(b2, .1, .8))
    out['rust'] = (col, b2 * 2.4 + b1 * 1.5, .88 + b1 * .08)

    weave = np.sin(x * np.pi * 2 * 64) * np.sin(y * np.pi * 2 * 64)
    fold = noise(2.8, 1, 9, 1.8, .7)
    dirt = step(noise(2.2, 1, 40), .0, .9)
    col = mix(shade(flat(G), weave * .06 + fold * .2 + noise(.6, 50) * .08), flat(.34, .29, .23), dirt * .55)
    out['cloth'] = (col, weave * .5 + fold * 10 + noise(2, 6, 40) * 2, .93 - dirt * .06)

    g = cells(900)
    out['leather'] = (shade(flat(G), noise(2) * .2 - (1 - step(g[1] - g[0], 0, .2)) * .16), step(g[1] - g[0], 0, .3) * 1.2 + noise(2.4, 1, 10) * 4, .6 + noise(2) * .15)

    vein = np.abs(noise(2.2, 3, 60))
    vein = (1 - step(vein, 0, .06)) * step(noise(2, 1, 8), -.1, .5)
    blotch, sore = noise(2.2, 2, 50), step(noise(1.8, 4, 80), .62, .8)
    col = mix(shade(flat(.76, .73, .68), blotch * .22), flat(.6, .42, .4), step(noise(2, 2, 24), .2, .9) * .6)
    col = mix(mix(col, flat(.38, .36, .42), vein * .6), flat(.36, .13, .1), sore * .85)
    out['skin'] = (col, noise(1, 40) * .7 + vein * 1.4 - sore * 3 + blotch * 1.6, .58 - sore * .3 + noise(2) * .1)

    w = noise(2, 2, 60)
    col = mix(flat(.78, .5, .46), flat(.36, .16, .14), step(w, -.3, .6))
    out['gore'] = (shade(col, noise(1.4, 10) * .3), w * 5 + noise(1.4, 10) * 2, .26 + step(noise(2, 2, 30), 0, .8) * .35)

    ring = noise(1.8, 1, 256, .35, 7)
    knot = cells(5)[0]
    col = shade(flat(.76, .7, .62), ring * .3 + noise(2, 1, 12) * .16)
    out['wood'] = (mix(col, flat(.3, .24, .2), np.maximum(step(ring, .45, .9) * .6, (1 - step(knot, .08, .22)) * .8)), ring * 2.4, .86)

    smear = step(noise(2, 1, 60, 2.4, .5), -.1, .8)
    dust = noise(1.2, 20)
    out['glass'] = (mix(flat(.62), flat(.86, .84, .78), smear * .55) * (1 + dust[..., None] * .08), noise(2.6, 1, 6) * 1.0, .08 + smear * .42)

    out['rubber'] = (shade(flat(G), noise(1.8) * .22), noise(1.4, 10) * 1.0, .82 + noise(2) * .1)

    clump = noise(1.8, 2, 90)
    leaf = step(noise(.9, 20, 160), .35, .7)
    col = mix(shade(flat(.6, .54, .42), clump * .34), flat(.5, .55, .32), step(noise(2, 1, 30), -.15, .5) * .75)
    out['dirt'] = (mix(col, flat(.6, .42, .24), leaf * .45), clump * 4 + noise(.9, 20) * 2.4, .92)

    wear = step(noise(1.6, 3), .45, .85)
    out['gun'] = (mix(shade(flat(G), noise(2) * .12), flat(1), wear * .22), noise(1, 50) * .35, .42 - wear * .12 + noise(2) * .08)

    lc = cells(420)
    out['leaf'] = (shade(flat(.72, .74, .6), .3 - lc[0] * .7 + noise(2) * .24), (1 - lc[0]) * 5, .85)
    return out


def normals(h):
    """Slopes of a height field, seamless."""
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * .5
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * .5
    n = np.stack([-dx, -dy, np.ones_like(h)], -1)
    return n / np.linalg.norm(n, axis=-1, keepdims=True)


def save(path, sheet):
    size = N * GRID
    img = bpy.data.images.new('sheet', size, size)
    img.colorspace_settings.name = 'Non-Color'
    px = np.ones((size, size, 4), np.float32)
    px[..., :3] = np.clip(sheet, 0, 1)
    img.pixels.foreach_set(px[::-1].ravel())  # Blender stores the bottom row first
    img.filepath_raw, img.file_format = path, 'JPEG'
    s = bpy.context.scene.render.image_settings
    old, s.quality = s.quality, 90
    img.save(quality=90)
    s.quality = old
    bpy.data.images.remove(img)
    return os.path.getsize(path)


def build(folder):
    global rng
    rng = np.random.default_rng(11)
    color, relief = np.zeros((2, N * GRID, N * GRID, 3))
    for name, (c, h, r) in paint().items():
        i = INDEX[name]
        at = np.s_[i // GRID * N:(i // GRID + 1) * N, i % GRID * N:(i % GRID + 1) * N]
        color[at] = c
        n = normals(h)
        relief[at] = np.stack([n[..., 0] * .5 + .5, n[..., 1] * .5 + .5, np.broadcast_to(np.clip(r, .04, 1), (N, N))], -1)
    os.makedirs(folder, exist_ok=True)
    return save(os.path.join(folder, 'surface.jpg'), color), save(os.path.join(folder, 'relief.jpg'), relief)
