"""Paints the sheets for gunfire, smoke, fire and blood, from small clouds of smoke lit in 3D and drawn drops.

blender --background --python art/fx.py

Every sheet packs three pictures: red is heat (or brightness), green is light and shade (or thickness), blue is how solid it is.
"""
import os, sys
import numpy as np
import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'src', 'assets', 'fx')
rng = np.random.default_rng(4)


def step(a, lo, hi):
    t = np.clip((a - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def noise(n, lo=2, hi=64, power=1.6, seed=None):
    r = rng if seed is None else np.random.default_rng(seed)
    f = np.hypot(*np.meshgrid(np.fft.fftfreq(n) * n, np.fft.fftfreq(n) * n))
    amp = np.where((f >= lo) & (f <= hi), 1 / np.maximum(f, 1) ** power, 0)
    out = np.fft.ifft2(np.fft.fft2(r.standard_normal((n, n))) * amp).real
    return out / (out.std() + 1e-9)


def edge(n, soft=.1):
    y, x = np.mgrid[0:n, 0:n] / (n - 1) * 2 - 1
    return step(1 - np.maximum(np.abs(x), np.abs(y)), 0, soft)


def solid_noise(n=64, seed=1):
    """Two repeating blocks of noise: soft hills, and the round cauliflower lumps that hot smoke makes."""
    r = np.random.default_rng(seed)
    f = np.fft.fftfreq(n) * n
    k = np.sqrt(f[:, None, None] ** 2 + f[None, :, None] ** 2 + f[None, None, :] ** 2)
    hills = np.fft.ifftn(np.fft.fftn(r.standard_normal((n, n, n))) * np.where((k > 1) & (k < 24), 1 / np.maximum(k, 1) ** 2.3, 0)).real
    hills /= hills.std() * 2.5
    lumps, gain = np.zeros((n, n, n)), 0
    at = np.stack(np.meshgrid(*[np.arange(n) / n] * 3, indexing='ij'), -1)
    for cells, w in ((4, 1), (8, .5), (16, .25)):
        jitter, best = r.random((cells, cells, cells, 3)), np.full((n, n, n), 9.0)
        base = np.floor(at * cells).astype(int)
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                for dz in (-1, 0, 1):
                    c = base + (dx, dy, dz)
                    j = jitter[c[..., 0] % cells, c[..., 1] % cells, c[..., 2] % cells]
                    best = np.minimum(best, ((c + j - at * cells) ** 2).sum(-1))
        lumps += w * (1 - np.sqrt(best)); gain += w
    return np.clip(hills, -1, 1), np.clip(lumps / gain, -1, 1)


def look(block, p):
    """Reads a noise block at points p (repeats every 1)."""
    n = block.shape[0]
    q = (p % 1) * n
    i = q.astype(int) % n
    f = q - np.floor(q)
    j = (i + 1) % n
    out = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1):
                w = (f[..., 0] if a else 1 - f[..., 0]) * (f[..., 1] if b else 1 - f[..., 1]) * (f[..., 2] if c else 1 - f[..., 2])
                out = out + w * block[(j if a else i)[..., 0], (j if b else i)[..., 1], (j if c else i)[..., 2]]
    return out


class Cloud:
    """Balls of smoke thrown out from a point, seen through a camera and lit from above."""

    def __init__(self, size, balls, seed, slices=40):
        self.size, self.slices = size, slices
        self.hills, self.lumps = solid_noise(seed=seed)
        r = np.random.default_rng(seed)
        way = r.normal(size=(balls, 3)); way /= np.linalg.norm(way, axis=1)[:, None]
        self.way, self.speed, self.fat, self.own = way, r.uniform(.25, 1, balls), r.uniform(.6, 1.1, balls), r.random((balls, 3))

    def density(self, p, t, reach, fat, rise, rough, scroll):
        best, near = np.full(p.shape[:-1], -9.0), np.zeros(p.shape[:-1])
        for w, s, f in zip(self.way, self.speed, self.fat):
            c = w * s * reach + np.array([0, rise * (.6 + s * .5), 0])
            d = 1 - np.linalg.norm(p - c, axis=-1) / (fat * f)
            best = np.maximum(best, d)
        # Lumps ride outward with the smoke, so they seem to roll.
        q = p * .62 - np.array([0, scroll, 0])
        warp = look(self.hills, q * .7 + .3)[..., None] * .12
        lump = look(self.lumps, q + warp) * .75 + look(self.lumps, q * 2.3 + .5) * .5
        return best + lump * rough + look(self.hills, q * 1.9) * rough * .5, lump

    def picture(self, t, reach, fat, rise, rough, thin, hot, scroll):
        """hot: how deep below the surface the smoke still burns, 1 is everywhere, 0 nowhere."""
        n, k = self.size, self.slices
        g = np.linspace(-1, 1, n)
        X, Y = np.meshgrid(g, -g)
        zs = np.linspace(1, -1, k)
        clear, light, heat = np.ones((n, n)), np.zeros((n, n)), np.zeros((n, n))
        for z in zs:
            p = np.stack([X, Y, np.full_like(X, z)], -1)
            d, lump = self.density(p, t, reach, fat, rise, rough, scroll)
            solid = np.clip(d * 2.6, 0, 1) * thin
            if solid.max() <= 0:
                continue
            sun = np.array([-.3, .85, .42])
            shade = 1.0
            for s in (.07, .18, .34):
                e, _ = self.density(p + sun * s, t, reach, fat, rise, rough, scroll)
                shade = shade - np.clip(e * 3, 0, 1) * .3
            a = 1 - np.exp(-solid * 40 / k)
            light += clear * a * np.clip(shade, .06, 1)
            burn = np.clip((hot * 1.5 - .5) + np.clip(-lump, -.4, .5) * 1.5 * min(1, hot * 3) + (.25 - np.clip(d, 0, .5)) * hot, 0, 1.2) if hot > 0 else 0
            heat += clear * a * burn
            clear *= 1 - a
        alpha = 1 - clear
        m = edge(n, .12)
        return np.stack([heat * m, light / np.maximum(alpha, 1e-3), alpha * m], -1)


def blast(frames=36, size=256):
    """A petrol fireball: thrown outward, rolling upward, burning out into black smoke."""
    c = Cloud(size, 16, 5, 34)
    out = []
    for i in range(frames):
        t = i / (frames - 1)
        grow = 1 - np.exp(-t * 9)
        out.append(c.picture(t, .06 + grow * .46, .16 + grow * .2 + t * .07, -.22 + t * .42, .42 + t * .7, (1 - step(np.array(t), .35, 1)) * .95 + .03,
                             float(np.clip(1.2 - t * 1.9, 0, 1)), t * .5))
        print('blast', i, end=' ', flush=True)
    return out


def puff(frames=36, size=128):
    """Dust knocked off a wall, or smoke leaving a barrel: a small burst that unrolls and thins."""
    c = Cloud(size, 11, 8, 32)
    out = []
    for i in range(frames):
        t = i / (frames - 1)
        grow = 1 - np.exp(-t * 6)
        out.append(c.picture(t, .05 + grow * .4, .14 + grow * .22 + t * .08, t * .1, .5 + t * 1.0, .42 * (1 - step(np.array(t), .05, 1)) + .015, 0, t * .35))
    return out


def flash(n, seed, side):
    """Burning gas leaving a barrel. Seen from the side it points right and starts at the left edge."""
    r = np.random.default_rng(seed)
    y, x = np.mgrid[0:n, 0:n] / (n - 1) * 2 - 1
    warp, fine = noise(n, 2, 14, 1.5, seed), noise(n, 10, 90, 1.1, seed + 50)
    out = np.zeros((n, n))
    if side:
        x01 = (x + .94) / 1.88
        for tilt, long, wide, power in [(0, r.uniform(.75, .98), .17, 1.2)] + [(s * r.uniform(.35, 1.1), r.uniform(.25, .55), r.uniform(.05, .1), .8) for s in (1, -1, 1, -1)]:
            c, s = np.cos(tilt), np.sin(tilt)
            u, v = x01 * c + y / 1.88 * s, -x01 * s + y / 1.88 * c
            t = u / long
            body = wide * np.sqrt(np.clip(t, 0, 1)) * np.clip(1 - t, 0, 1) ** .55 * 2.1
            v = v + warp * .016 * np.clip(t, 0, 1.4)
            out += np.where((t > 0) & (t < 1), np.clip(1 - np.abs(v) / (body + 1e-4), 0, 1) ** .9 * (1.25 - t * .8), 0) * power * (1 + fine * .16 * np.clip(t * 2, 0, 1))
        out += np.exp(-((x01 * 1.88) ** 2 + y ** 2) * 60) * 1.5
    else:
        a, d = np.arctan2(y, x), np.hypot(x, y)
        turn = r.uniform(0, 6.28)
        spikes = sum(np.clip(np.cos(((a - turn - i * 6.2832 / 7 + r.uniform(-.3, .3)) + np.pi) % (2 * np.pi) - np.pi), 0, 1) ** r.uniform(40, 200) * r.uniform(.25, .95) for i in range(7))
        reach = .2 + spikes * .6 + warp * .02
        out = np.clip(1 - d / reach, 0, 1) ** 1.3 * 1.3 * (1 + fine * .15) + np.exp(-d * d * 30)
    m = edge(n, .06)
    if side:
        m = step(1 - np.maximum(np.abs(y), x), 0, .06)
    out = np.clip(out * m, 0, 1.6) / 1.6
    return np.stack([out, out, np.clip(out * 2.2, 0, 1)], -1)


def wet(n, blobs, soft=1.0, thin=.35, warp=0):
    """Drops that melt into each other. blobs: (x, y, length, width, angle, weight), all in -1..1."""
    y, x = np.mgrid[0:n, 0:n] / (n - 1) * 2 - 1
    if warp:  # no edge on a rough road is a clean curve
        x, y = x + noise(n, 3, 40, 1.4) * warp * .35, y + noise(n, 3, 40, 1.4) * warp * .35
    field = np.zeros((n, n))
    for bx, by, long, wide, a, w in blobs:
        dx, dy = x - bx, y - by
        u, v = (dx * np.cos(a) + dy * np.sin(a)) / long, (-dx * np.sin(a) + dy * np.cos(a)) / wide
        field += w * np.exp(-(u * u + v * v) * 1.6)
    field *= 1 + noise(n, 4, 40, 1.3) * .12
    solid = step(field, thin, thin + .12 * soft)
    return np.stack([np.zeros((n, n)), np.clip(field / 1.8, 0, 1), solid * edge(n, .05)], -1)


def burst(n, seed):
    """Blood leaving a wound to the right: a dense core, strings that tear apart, and drops ahead of them."""
    r, blobs = np.random.default_rng(seed), []
    for _ in range(9):
        blobs.append((-.72 + r.uniform(0, .3), r.normal(0, .07), r.uniform(.06, .16), r.uniform(.04, .09), r.uniform(-.5, .5), .8))
    for _ in range(17):
        a, reach, wide = r.normal(0, .36), r.uniform(.5, 1.6), r.uniform(.012, .034)
        bend, d = r.normal(0, .16), 0.0
        while d < reach:
            t = d / reach
            gap = r.random() < t * .55
            if not gap:
                aa = a + bend * t
                blobs.append((-.78 + np.cos(aa) * d, np.sin(aa) * d, wide * r.uniform(1.4, 3.2), wide * (1.25 - t * .75), aa, 1.0))
            d += wide * r.uniform(1.0, 2.2) * (1 + t)
    for _ in range(60):
        a, d = r.normal(0, .42), r.uniform(.4, 1.7)
        s = r.uniform(.006, .02)
        blobs.append((-.78 + np.cos(a) * d, np.sin(a) * d, s * r.uniform(1, 3), s, a, 1.0))
    return wet(n, [b for b in blobs if abs(b[0]) < .95 and abs(b[1]) < .95])


def drops(n, seed, count=26):
    r = np.random.default_rng(seed)
    return wet(n, [(r.normal(0, .34), r.normal(0, .34), *(lambda s: (s * r.uniform(1, 2.4), s))(r.uniform(.015, .075) * (1 if i else 1.6)), r.uniform(0, 6.3), 1.0) for i in range(count)])


def mist(n, seed):
    y, x = np.mgrid[0:n, 0:n] / (n - 1) * 2 - 1
    d = np.hypot(x, y) + noise(n, 2, 12, 1.4, seed) * .1
    a = np.clip(1 - d / .85, 0, 1) ** 1.4 * np.clip(.62 + noise(n, 6, 80, 1.0, seed + 1) * .3, 0, 1)
    return np.stack([np.zeros((n, n)), .5 + noise(n, 3, 30, 1.4, seed + 2) * .12, a * edge(n)], -1)


def glow(n, power):
    y, x = np.mgrid[0:n, 0:n] / (n - 1) * 2 - 1
    a = np.clip(1 - np.hypot(x, y), 0, 1) ** power
    return np.stack([a, a, a], -1)


def streak(n):
    y, x = np.mgrid[0:n, 0:n] / (n - 1) * 2 - 1
    a = np.clip(1 - np.abs(y) * 7, 0, 1) ** 1.5 * step((x + 1) / 2, 0, .85) * step(1 - x, 0, .12)
    return np.stack([a, a, a], -1)


def wave(n):
    y, x = np.mgrid[0:n, 0:n] / (n - 1) * 2 - 1
    d = np.hypot(x, y)
    a = np.exp(-((d - .8) / .075) ** 2) * (1 + noise(n, 4, 40, 1.2, 9) * .25) + np.exp(-((d - .66) / .2) ** 2) * .3
    return np.stack([a * .6, a * .5, np.clip(a, 0, 1) * edge(n)], -1)


def splat(n, seed, trail=0.0):
    """Blood that has landed. Red is when it arrives as a pool spreads, green is depth."""
    r = np.random.default_rng(seed)
    y, x = np.mgrid[0:n, 0:n] / (n - 1) * 2 - 1
    blobs = [(r.normal(0, .17) - trail * .75, r.normal(0, .12), r.uniform(.05, .15), r.uniform(.04, .1), r.uniform(0, 6), .8) for _ in range(12)]
    # It flies in a few gusts, never evenly all round. Drops lie apart from each other, longer the farther they flew.
    gusts = [(r.normal(0, .25), r.uniform(.16, .3)) for _ in range(4)] if trail else [(r.uniform(0, 6.28), r.uniform(.2, .7)) for _ in range(5)]
    for i in range(430):
        way, spread = gusts[r.integers(len(gusts))]
        a, d = way + r.normal(0, spread), .16 + r.exponential(.34 if trail else .2)
        s = min(.045, r.lognormal(-5.0, .75)) * (1.25 - .5 * min(1, d))
        long = s * (1 + d * r.uniform(.4, 2.6) * (1.8 if trail else 1))
        blobs.append((np.cos(a) * d - trail, np.sin(a) * d * (.8 if trail else 1), long, s, a + r.normal(0, .12), 1.0))
        if s > .013 and r.random() < .5:  # a thin tail, and the bead it threw off
            for k in (1.3, 1.9, 2.4):
                blobs.append((np.cos(a) * (d + long * k) - trail, np.sin(a) * (d + long * k) * (.8 if trail else 1), s * .7, s * .34 / k, a, .8))
    p = wet(n, [b for b in blobs if abs(b[0]) < .96 and abs(b[1]) < .96], .8, warp=.05)
    p[..., 0] = np.clip(np.hypot(x, y) / 1.1, 0, 1)
    return p


def pool(n, seed):
    """A slow puddle under a body, finding its way along cracks."""
    y, x = np.mgrid[0:n, 0:n] / (n - 1) * 2 - 1
    a, d = np.arctan2(y, x), np.hypot(x, y)
    r = np.random.default_rng(seed)
    lobes = sum(np.cos(a * k + r.uniform(0, 7)) * r.uniform(.3, 1) / k ** .7 for k in (1, 2, 3, 5, 7)) * .16
    when = d / (.8 * (1 + lobes)) + noise(n, 3, 24, 1.7, seed) * .055
    return np.stack([np.clip(when, 0, 1), np.clip(.55 + noise(n, 2, 10, 1.6, seed + 1) * .1, 0, 1), np.where(when < 1, 1.0, 0) * edge(n, .04)], -1)


def hole(n, seed):
    """Where a bullet went in: a dark pit and chipped edges."""
    y, x = np.mgrid[0:n, 0:n] / (n - 1) * 2 - 1
    a, d = np.arctan2(y, x), np.hypot(x, y)
    r = np.random.default_rng(seed)
    jag = sum(np.cos(a * k + r.uniform(0, 7)) * r.uniform(.3, 1) for k in (3, 5, 8, 13)) * .07
    pit, chip = step(.26 - d + jag * .3, 0, .12), step(.62 - d + jag * 1.4, 0, .06)
    crack = step(np.cos(a * 5 + noise(n, 2, 9, 1.5, seed) * .7), .985, 1) * step(.95 - d, 0, .4)
    return np.stack([np.zeros((n, n)), np.clip(.75 - pit * .75, 0, 1), np.clip(np.maximum(np.maximum(chip * .8, pit), crack * .7), 0, 1) * edge(n)], -1)


def save(name, cells, across, quality=90):
    n, rows = cells[0].shape[0], -(-len(cells) // across)
    sheet = np.zeros((rows * n, across * n, 3), np.float32)
    for i, c in enumerate(cells):
        sheet[i // across * n:(i // across + 1) * n, i % across * n:(i % across + 1) * n] = c
    h, w = sheet.shape[:2]
    img = bpy.data.images.new(name, w, h)
    img.colorspace_settings.name = 'Non-Color'
    px = np.ones((h, w, 4), np.float32)
    px[..., :3] = np.clip(sheet, 0, 1)
    img.pixels.foreach_set(px[::-1].ravel())
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, f'{name}.webp')
    img.filepath_raw, img.file_format = path, 'WEBP'
    img.save(quality=quality)
    print(name, w, h, os.path.getsize(path))


if __name__ == '__main__':
    only = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    want = lambda n: not only or n in only
    if want('blast'):
        save('blast', blast(), 6, 82)
    if want('puff'):
        save('puff', puff(), 6, 84)
    if want('bits'):
        n = 256
        save('bits', [flash(n, s, True) for s in (1, 2, 3, 4)] + [flash(n, 11, False), flash(n, 12, False), glow(n, 2.2), streak(n)]
             + [burst(n, s) for s in (21, 22, 23, 24)] + [drops(n, 31), drops(n, 32, 14), mist(n, 41), wave(n)], 4)
    if want('marks'):
        n = 512
        save('marks', [splat(n, 1), splat(n, 2), splat(n, 3, .55), pool(n, 5), pool(n, 6), splat(n, 4), hole(n, 7), hole(n, 8), splat(n, 9, .6)], 3)
