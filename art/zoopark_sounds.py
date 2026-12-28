"""Makes the sounds of the zoo itself for level 8, in src/assets/sounds/zoopark: the steam whistle and wheels of the little train, the hum of the live fences, dry grass, cage gates.

    blender --background --python art/zoopark_sounds.py

Mostly made from noise and tones, with a few of the game's own recordings under them. Blender is only used because it can read and write sound files.
"""
from pathlib import Path

import aud
import numpy as np

RATE, SOUNDS = 44100, Path(__file__).resolve().parent.parent / 'src/assets/sounds'
OUT = SOUNDS / 'zoopark'
rng = np.random.default_rng(8)


def t(seconds): return np.arange(int(seconds * RATE)) / RATE


def band(x, low, high, soft=.35):
    """Only what lies between two pitches, with soft edges."""
    f = np.fft.rfftfreq(len(x), 1 / RATE) + 1e-3
    return np.fft.irfft(np.fft.rfft(x) / np.sqrt(1 + (low / f) ** (2 / soft)) / np.sqrt(1 + (f / high) ** (2 / soft)), len(x))


def noise(seconds, low, high):
    x = band(rng.standard_normal(int(seconds * RATE)), low, high)
    return x / np.abs(x).max()


def wander(seconds, often, seed):
    """A slow line that goes up and down by about 1."""
    n = int(seconds * often) + 3
    return np.interp(np.linspace(0, n - 1, int(seconds * RATE)), np.arange(n), np.random.default_rng(seed).standard_normal(n))


def take(name, speed=1.0, start=0.0, seconds=None):
    """One of the game's own recordings, slower or faster."""
    s = aud.Sound.file(str(SOUNDS / name)); d = s.data(); rate = s.specs[0]
    x = d.mean(1)[int(start * rate):][:int(seconds * rate) if seconds else None]
    return np.interp(np.arange(0, len(x) - 1, speed * rate / RATE), np.arange(len(x)), x)


def put(into, x, at, loud=1.0):
    i = int(at * RATE); n = min(len(x), len(into) - i)
    if n > 0: into[i:i + n] += x[:n] * loud


def room(x, seconds=1.6, wet=.3, low=200, high=3800, seed=3):
    """An open place with walls a good way off."""
    n = int(seconds * RATE); tail = band(np.random.default_rng(seed).standard_normal(n), low, high) * np.exp(-np.arange(n) / RATE * 5 / seconds); tail /= np.sqrt((tail ** 2).sum())
    out = np.concatenate([x, np.zeros(n)]); m = len(out) + n
    return out + wet * np.fft.irfft(np.fft.rfft(out, m) * np.fft.rfft(tail, m), m)[:len(out)]


def save(name, x, peak=.85, loop=False):
    if loop:
        # Its end runs over into its start.
        k = int(.35 * RATE); fade = np.sqrt(np.linspace(0, 1, k)); x = np.concatenate([x[:k] * fade + x[-k:] * fade[::-1], x[k:-k]])
    else:
        k = int(.03 * RATE); x = x.copy(); x[:64] *= np.linspace(0, 1, 64); x[-k:] *= np.linspace(1, 0, k)
    x = np.tanh(x / np.abs(x).max() * 1.15); x = x / np.abs(x).max() * peak
    OUT.mkdir(exist_ok=True)
    aud.Sound.buffer(x.astype(np.float32).reshape(-1, 1), RATE).write(str(OUT / f'{name}.ogg'), RATE, 1, aud.FORMAT_FLOAT32, aud.CONTAINER_OGG, aud.CODEC_VORBIS, 112000)
    print('ZS', name, round(len(x) / RATE, 2))


def whistle(blasts, seed, worn):
    """Three pipes that no longer agree, and more steam than there should be."""
    long = sum(a + b for a, b in blasts) + .2; out = np.zeros(int(long * RATE)); at = .02
    for held, rest in blasts:
        q = t(held); env = np.minimum(1, q / .09) * np.minimum(1, (held - q) / .22).clip(0) ** 1.4; droop = 1 - .055 * np.exp(-q / .07) - .075 * np.clip((q - held + .5) / .5, 0, 1) ** 2 + .004 * wander(held, 9, seed)[:len(q)]; x = np.zeros(len(q))
        for i, f in enumerate((466, 587 * worn, 698)):
            phase = 2 * np.pi * np.cumsum(f * droop * (1 + .0025 * np.sin(2 * np.pi * (5.1 + i) * q))) / RATE
            x += (np.sin(phase) + .34 * np.sin(2 * phase + 1) + .13 * np.sin(3 * phase)) * (.8 + .16 * wander(held, 14, seed + i)[:len(q)])
        x = x / 3 * env + noise(held, 1200, 7500) * .30 * env * (.8 + .3 * wander(held, 20, seed + 9)[:len(q)]); put(out, x, at); at += held + rest
    return room(out, 2.6, .55, 250, 3000, seed)


def train(seconds=4.8):
    """Four strokes to a turn, the first of them heavy, and wheels over the joints of the rails."""
    out = noise(seconds, 35, 150) * .20; beat = .3
    for i in range(int(seconds / beat)):
        q = t(.42); hard = (1, .62, .74, .58)[i % 4]
        put(out, band(rng.standard_normal(len(q)), 130, 1900) * np.minimum(1, q / .012) * np.exp(-q * 11) * .34 * hard, i * beat); put(out, np.sin(2 * np.pi * (62 - 40 * q) * q) * np.exp(-q * 13) * .5 * hard, i * beat)
        if i % 4 in (1, 3): put(out, take('street/metal1.ogg', .62), i * beat + .07, .16 + .05 * rng.random())
    for i in range(int(seconds / 1.2)):
        for d in (0, .13): put(out, take('street/metal2.ogg', .42), i * 1.2 + .5 + d, .30)
    q = t(seconds); squeal = np.sin(2 * np.pi * np.cumsum(2350 + 60 * wander(seconds, 6, 4)[:len(q)]) / RATE) * np.clip(np.sin(2 * np.pi * q / 2.4), 0, 1) ** 6
    return out + squeal * .035


def hum(seconds=3.1):
    q = t(seconds); x = sum(a * np.sin(2 * np.pi * 60 * k * q + k) for k, a in ((1, .5), (2, 1), (3, .3), (4, .55), (6, .3), (8, .2), (12, .1))) * (.85 + .1 * wander(seconds, 12, 5)[:len(q)])
    for _ in range(26):
        n = int(rng.uniform(.002, .012) * RATE); put(x, rng.standard_normal(n) * np.linspace(1, 0, n), rng.uniform(0, seconds - .02), rng.uniform(.4, 1.6))
    return x


def rustle(seconds, swishes, seed):
    """Dry stalks against each other."""
    r = np.random.default_rng(seed); out = np.zeros(int(seconds * RATE))
    for _ in range(swishes):
        d = r.uniform(.12, .34); q = t(d); put(out, band(r.standard_normal(len(q)), r.uniform(1500, 2600), r.uniform(6000, 10000)) * np.sin(np.pi * q / d) ** 2, r.uniform(0, seconds - d), r.uniform(.3, 1))
    for _ in range(swishes * 5):
        n = int(r.uniform(.001, .005) * RATE); put(out, r.standard_normal(n) * np.linspace(1, 0, n) ** 2, r.uniform(0, seconds - .02), r.uniform(.3, 1.3))
    return out


def gate(seed, speed):
    """A bolt shoots back, and a gate that nobody has oiled swings until it strikes the bars."""
    out = np.zeros(int(1.9 * RATE)); put(out, take('street/metal1.ogg', .8 * speed), 0, 1); put(out, take('street/metal3.ogg', .55 * speed), .05, .8)
    d = .75; q = t(d); f = (520 + 170 * np.sin(np.pi * q / d) + 45 * wander(d, 22, seed)[:len(q)]) * speed; p = 2 * np.pi * np.cumsum(f) / RATE; stick = (np.sin(2 * np.pi * np.cumsum(38 + 26 * q) / RATE) > -.2) * 1.0
    put(out, band((np.sin(p) + .6 * np.sin(2.7 * p) + .4 * np.sin(4.1 * p)) * stick, 300, 5000) * np.sin(np.pi * q / d) ** .6, .16, .20)
    for i in range(3): put(out, take('street/metal2.ogg', (.5 + i * .06) * speed), .88 + i * .17, 1.1 / (1 + i * 1.4))
    return room(out, 1.1, .3, seed=seed)


if __name__ == '__main__':
    save('zoo-whistle1', whistle(((1.1, .18), (.42, .1)), 1, .985)); save('zoo-whistle2', whistle(((.5, .16), (1.5, .1)), 2, .97)); save('zoo-whistle3', whistle(((1.9, .1),), 3, .98))
    save('zoo-train1', train(), .8, True); save('zoo-hum1', hum(), .6, True)
    for i in range(4): save(f'zoo-rustle{i + 1}', rustle(.9 + .15 * i, 6 + i, 20 + i), .7)
    for i, s in enumerate((1, .9, 1.1)): save(f'zoo-gate{i + 1}', gate(40 + i, s))
