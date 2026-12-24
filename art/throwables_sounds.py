"""Cuts the sounds of the throwables out of recordings. Runs in Blender, which can read ogg files.

    blender --background --python art/throwables_sounds.py -- "folder with the recordings"

All are CC0, from https://freesound.org/s/<number>/. Save each one as <number>.ogg.
876008 a dummy grenade with its pin, 212698 dasebr, a glass bottle breaking, 244229 SyntaxSeed, a large gas torch being lit,
400900 bobv2, a campfire, 422621 Aurelon, ice breaking, 396447 something freezing fast
"""
import sys, wave
from pathlib import Path

import aud
import numpy as np

RATE = 44100
OUT = Path(__file__).resolve().parent.parent / 'src/assets/sounds/throw'


def load(number, start, length):
    s = aud.Sound(str(Path(sys.argv[-1]) / f'{number}.ogg'))
    rate = int(s.specs[0])
    x = s.data().mean(1)[int(start * rate):int((start + length) * rate)].astype(float)
    n = int(len(x) * RATE / rate)
    return np.interp(np.arange(n) * rate / RATE, np.arange(len(x)), x)


def equalize(x, gain):
    spec, hz = np.fft.rfft(x, len(x) * 2), np.fft.rfftfreq(len(x) * 2, 1 / RATE)
    return np.fft.irfft(spec * gain(hz), len(x) * 2)[:len(x)]


def cut(name, number, start, length, low, fade, rise=.004, top=.9, deep=0):
    """`low` is where the rumble is cut off, and `deep` lifts what is left of the bottom."""
    x = equalize(load(number, start, length), lambda f: f ** 4 / (f ** 4 + low ** 4) * (1 + deep / (1 + (f / 250) ** 2)))
    t = np.arange(len(x)) / RATE
    x *= np.minimum(1, t / rise) * np.minimum(1, (t[-1] - t) / fade) ** 1.4
    x = np.tanh(1.3 * x / np.percentile(np.abs(x), 99.9)) * top
    with wave.open(str(OUT / f'{name}.wav'), 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE)
        w.writeframes((x * 32767).astype('<i2').tobytes())
    print('cut', name, round(len(x) / RATE, 2), 's')


OUT.mkdir(exist_ok=True)
cut('pin1', 876008, 3.42, .4, 200, .1)
cut('pin2', 876008, 6.26, .5, 200, .1)
cut('pin3', 876008, 7.4, .45, 200, .1)
cut('bottle1', 212698, .44, 1.1, 120, .4)
cut('whoosh1', 244229, 4.24, 1.3, 45, 1, rise=.02, deep=1.5)
for i, at in enumerate((2, 9, 17)):
    cut(f'crackle{i + 1}', 400900, at, 1.7, 350, .4, rise=.3, top=.7)
cut('icebreak1', 422621, .7, 1.1, 90, .4, deep=1)
cut('icebreak2', 422621, 1.36, 1.1, 90, .4, deep=1)
cut('freeze1', 396447, 0, 2.6, 150, .9, rise=.05)
