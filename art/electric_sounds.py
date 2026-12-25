"""Makes the sounds of electricity from numbers alone: no recording is needed. Runs in Blender, whose Python has numpy.

    blender --background --python art/electric_sounds.py

An arc is a train of tiny explosions, two for each swing of the mains, so it is noise that opens up 120 times a second and never twice alike.
"""
import wave
from pathlib import Path

import numpy as np

RATE = 44100
OUT = Path(__file__).resolve().parent.parent / 'src/assets/sounds/electric'


def band(x, low, high):
    """Keeps what lies between two pitches, with soft edges."""
    f = np.fft.rfftfreq(len(x), 1 / RATE)
    return np.fft.irfft(np.fft.rfft(x) * (1 / (1 + (low / np.maximum(f, 1)) ** 4)) / (1 + (f / high) ** 4), len(x))


def snaps(rnd, n, rate, sharp):
    """Clicks at random moments, `rate` a second, each with its own weight."""
    x = np.zeros(n); at = rnd.random(int(rate * n / RATE)) * n
    x[at.astype(int)] = rnd.normal(size=len(at)) * rnd.random(len(at)) ** 2 * 4
    return np.convolve(x, np.exp(-np.arange(400) / RATE / sharp) * rnd.normal(size=400))[:n]


def arc(rnd, n, wild=1.0):
    """The rasp of current through air."""
    t = np.arange(n) / RATE
    slow = np.interp(t, np.linspace(0, t[-1], max(4, int(t[-1] * 26))), rnd.random(max(4, int(t[-1] * 26))))
    beat = np.abs(np.sin(np.pi * 60 * t + 1.2 * wild * np.cumsum(slow - .5) / RATE * 40)) ** 9
    rasp = band(rnd.normal(size=n), 900, 9500) * beat * (.25 + slow ** 2 * 1.6)
    hum = sum(np.sin(2 * np.pi * 120 * k * t + k) / k for k in (1, 2, 3, 5, 7)) * .12
    return rasp + hum * (.5 + slow * .5) + snaps(rnd, n, 60 * wild, .0006) * .7


def save(name, x, start=.002, fade=.05, top=.9):
    t = np.arange(len(x)) / RATE
    x = x * np.minimum(1, t / start) * np.minimum(1, (t[-1] - t) / fade)
    x = np.tanh(x / np.quantile(np.abs(x), .985) * 1.3); x *= top / np.abs(x).max()
    with wave.open(str(OUT / f'{name}.wav'), 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE)
        w.writeframes((x * 32767).astype('<i2').tobytes())
    print('made', name, round(len(x) / RATE, 2), 's', 'loudness', round(float(np.sqrt((x ** 2).mean())), 3))


OUT.mkdir(exist_ok=True)
for i in range(3):
    # A bolt that jumps across: a crack, then a short rasp.
    rnd = np.random.default_rng(10 + i); n = int(RATE * (.3 + .06 * i)); t = np.arange(n) / RATE
    crack = band(rnd.normal(size=n), 500, 12000) * np.exp(-t / .006) * 3.2 + band(rnd.normal(size=n), 90, 420) * np.exp(-t / .03) * 2.2
    save(f'zap{i + 1}', crack + arc(rnd, n, 1.6) * np.exp(-t / .1) * 1.1, .0006)
for i in range(3):
    # The broken unit, spitting without end. Played one after another.
    rnd = np.random.default_rng(30 + i); n = int(RATE * 1.25)
    save(f'arcing{i + 1}', arc(rnd, n), .06, .12, .7)
for i in range(2):
    # Current running through a body.
    rnd = np.random.default_rng(50 + i); n = int(RATE * 1.7); t = np.arange(n) / RATE
    save(f'electrocute{i + 1}', arc(rnd, n, 1.3) * (.7 + .3 * np.sin(2 * np.pi * 7 * t)) + band(rnd.normal(size=n), 80, 300) * .15, .004, .25, .8)
