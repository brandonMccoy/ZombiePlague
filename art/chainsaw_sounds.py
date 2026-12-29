"""Cuts the sounds of the chainsaw out of recordings. Needs numpy and soundfile, not Blender.

    python art/chainsaw_sounds.py "folder with the recordings"

All are CC0, from https://freesound.org/s/<number>/. Save each one as <number>.ogg.
Idling: 463207. In wood: 345995 and 463207. Revving free: 431741. The pull at the cord: 340667, and 431741 catching.
Cap and gas: 452651 kyles, a plastic can poured into a car.
"""
import sys, wave
from pathlib import Path

import numpy as np

from cutting import RATE, filtered, load

FROM, OUT = Path(sys.argv[1]), Path(__file__).resolve().parent.parent / 'src/assets/sounds/reload'


def cut(number, start, length, low=45):
    x, rate = load(FROM, number)
    return filtered(x.mean(1)[int(start * rate):int((start + length) * rate)], rate, low)


def shaped(x, gain):
    f = np.fft.rfftfreq(len(x) * 2, 1 / RATE)
    return np.fft.irfft(np.fft.rfft(x, len(x) * 2) * gain(f), len(x) * 2)[:len(x)]


def loud(x): return x / np.sqrt(np.mean(x ** 2))


def even(x, window=.25):
    """Takes the swells out, so that the loop does not breathe."""
    n = int(window * RATE)
    return x / np.sqrt(np.convolve(np.pad(x ** 2, n // 2, 'edge'), np.ones(n) / n, 'same')[n // 2:n // 2 + len(x)] + 1e-9)


def seamless(x, seconds, fade=.3):
    size, n = int(seconds * RATE), int(fade * RATE)
    out, up = x[:size].copy(), np.linspace(0, 1, n)
    out[:n] = x[:n] * up ** .5 + x[size:size + n] * (1 - up) ** .5
    return out


def ends(x, a=.004, b=.05):
    n, m = int(a * RATE), int(b * RATE); x = x.copy(); x[:n] *= np.linspace(0, 1, n); x[-m:] *= np.linspace(1, 0, m); return x


def save(name, x, rms=None):
    x = np.tanh(loud(x) * rms) if rms else x / np.abs(x).max() * .9
    with wave.open(str(OUT / f'{name}.wav'), 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE)
        w.writeframes((x * 32767 * .97).astype('<i2').tobytes())
    print('cut', name, round(len(x) / RATE, 2), 's')


BODY = lambda f: (1 + 1.1 / (1 + (f / 220) ** 2)) / (1 + (f / 7500) ** 4)
save('chainsaw-idle', seamless(even(shaped(cut(463207, 46.1, 2.8), BODY)), 2.4), .24)
save('chainsaw-rev', seamless(even(shaped(cut(431741, 14, 3.6), lambda f: (1 + 1.6 / (1 + (f / 260) ** 2)) / (1 + (f / 5200) ** 4))), 3.2), .3)
wood = even(shaped(cut(345995, 9.0, 3.6), BODY)), even(shaped(cut(463207, 5.5, 3.6), BODY))
save('chainsaw-cut', seamless(wood[0] + .5 * wood[1], 3.2), .32)

pull, on = cut(340667, 0, .7), cut(431741, 2.95, .85)
x = np.zeros(int(1.15 * RATE)); x[:len(pull)] += loud(pull) * .8; at = int(.3 * RATE); on = ends(loud(shaped(on, BODY)), .05, .35); n = min(len(on), len(x) - at); x[at:at + n] += on[:n] * .8
save('chainsaw-start', ends(x), .22)
save('chainsaw-pour', ends(shaped(cut(452651, 47.6, .95), lambda f: 1 / (1 + (f / 6000) ** 4)), .05, .3), .2)
save('chainsaw-cap', ends(cut(452651, 0.4, .4), .005, .1))
