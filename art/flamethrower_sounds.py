"""Cuts the sounds of the flamethrower out of recordings. Runs in Blender, which can read ogg files.

    blender --background --python art/flamethrower_sounds.py -- "folder with the recordings"

All are CC0, from https://freesound.org/s/<number>/. Save each one as <number>.ogg.
Burning:  395039 AslakHostaker, two long bursts; 572395 Guialgarve, a burner that melts asphalt
Lighting: 244229 SyntaxSeed, a large gas torch
"""
import sys, wave
from pathlib import Path

import aud
import numpy as np

RATE = 44100
SOUNDS = Path(__file__).resolve().parent.parent / 'src/assets/sounds/reload'


def load(number, start, length):
    s = aud.Sound(str(Path(sys.argv[-1]) / f'{number}.ogg'))
    rate = int(s.specs[0])
    x = s.data().mean(1)[int(start * rate):int((start + length) * rate)].astype(float)
    n = int(len(x) * RATE / rate)
    return np.interp(np.arange(n) * rate / RATE, np.arange(len(x)), x)


def equalize(x, gain):
    spec, hz = np.fft.rfft(x, len(x) * 2), np.fft.rfftfreq(len(x) * 2, 1 / RATE)
    return np.fft.irfft(spec * gain(hz), len(x) * 2)[:len(x)]


def loud(x):
    return x / np.sqrt(np.mean(x ** 2))


def seamless(x, size, fade):
    """The first `size` samples, with what follows them faded in under the start."""
    out, up = x[:size].copy(), np.linspace(0, 1, fade)
    out[:fade] = x[:fade] * up ** .5 + x[size:size + fade] * (1 - up) ** .5
    return out


def save(name, x, rms):
    x = np.tanh(loud(x) * rms)
    with wave.open(str(SOUNDS / f'{name}.wav'), 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE)
        w.writeframes((x * 32767 * .97).astype('<i2').tobytes())
    print('cut', name, round(len(x) / RATE, 3), 's peak', round(float(np.abs(x).max()), 2))


# The roar comes from the long burst, and the hiss of the jet from the burner.
size, fade = int(3.4 * RATE), int(.4 * RATE)
roar = equalize(load(395039, 15.4, 4), lambda f: f ** 4 / (f ** 4 + 45 ** 4) * (1 + .8 / (1 + (f / 200) ** 2)))
hiss = equalize(load(572395, 15.6, 4), lambda f: f ** 2 / (f ** 2 + 700 ** 2) / (1 + (f / 7000) ** 4))
save('flamethrower-fire', seamless(loud(roar), size, fade) + .5 * seamless(loud(hiss), size, fade), .3)

# The gas catches: one deep breath, gone as the roar takes over.
x = equalize(load(244229, 4.24, .7), lambda f: f ** 4 / (f ** 4 + 45 ** 4) * (1 + 1.2 / (1 + (f / 180) ** 2)))
t = np.arange(len(x)) / RATE
save('flamethrower-light', x * np.minimum(1, t / .012) * np.cos(np.minimum(1, t / .7) * np.pi / 2) ** 1.3, .24)
