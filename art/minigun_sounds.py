"""Cuts the sounds of the minigun out of recordings. Runs in Blender, which can read ogg files.

    blender --background --python art/minigun_sounds.py -- "folder with the recordings"

All are CC0, from https://freesound.org/s/<number>/. Save each one as <number>.ogg.
Firing:  85246 an M134 heard from 200 feet, 165042 rob762x51's Garwood M134G heard from 4 feet
Barrels: 95562 j1987, a large drill
"""
import sys, wave
from pathlib import Path

import aud
import numpy as np

RATE = 44100
SOUNDS = Path(__file__).resolve().parent.parent / 'src/assets/sounds'


def load(number, start, length):
    s = aud.Sound(str(Path(sys.argv[-1]) / f'{number}.ogg'))
    rate = int(s.specs[0])
    x = s.data().mean(1)[int(start * rate):int((start + length) * rate)].astype(float)
    n = int(len(x) * RATE / rate)
    return np.interp(np.arange(n) * rate / RATE, np.arange(len(x)), x)


def equalize(x, gain):
    spec, hz = np.fft.rfft(x, len(x) * 2), np.fft.rfftfreq(len(x) * 2, 1 / RATE)
    return np.fft.irfft(spec * gain(hz), len(x) * 2)[:len(x)]


def seamless(x, size, fade):
    """The first `size` samples, with what follows them faded in under the start."""
    out, up = x[:size].copy(), np.linspace(0, 1, fade)
    out[:fade] = x[:fade] * up ** .5 + x[size:size + fade] * (1 - up) ** .5
    return out


def alike(x, sizes, fade):
    """The loop length whose two ends match best, so the beat of the shots carries on."""
    a = x[:fade]
    return max(sizes, key=lambda n: a @ x[n:n + fade] / np.linalg.norm(x[n:n + fade]))


def save(path, x, rms):
    x = np.tanh(x * rms / np.sqrt(np.mean(x ** 2)))
    with wave.open(str(path), 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE)
        w.writeframes((x * 32767 * .97).astype('<i2').tobytes())
    print('cut', path.name, round(len(x) / RATE, 3), 's peak', round(float(np.abs(x).max()), 2))


# ---- firing: the far recording has the roar, the near one the crackle on top.
fade = int(.12 * RATE)
far = equalize(load(85246, 11.9, 4.6), lambda f: f ** 4 / (f ** 4 + 38 ** 4) * (1 + .9 / (1 + (f / 170) ** 2)))
near = equalize(load(165042, 8, 4.6), lambda f: f ** 4 / (f ** 4 + 900 ** 4) * (f < 15000))
size = alike(far, range(int(2.4 * RATE), int(3 * RATE)), fade)
far = far / np.sqrt(np.mean(far ** 2))
near = near / np.sqrt(np.mean(near ** 2))
step = max(range(0, int(1.4 * RATE), 11), key=lambda s: near[s:s + fade] @ near[s + size:s + size + fade])
fire = seamless(far, size, fade) + .55 * seamless(near[step:], size, fade)
save(SOUNDS / 'reload/minigun-fire.wav', fire, .38)

# The last rounds of a burst, short, so the street can answer them.
for i in range(3):
    n, at = int(.11 * RATE), int((.3 + i * .7) * RATE)
    at += int(np.argmax(np.abs(fire[at:at + RATE // 40])))
    x = fire[at:at + n] * np.cos(np.linspace(0, np.pi / 2, n)) ** 1.5
    save(SOUNDS / f'minigun{i + 1}.wav', x / np.abs(x).max(), .45)

# ---- barrels: the drill at full speed, with its rise and fall straightened out. The game bends the pitch again to match the barrels.
x = load(95562, 11.5, 2.4)
N, hop = 8192, 256
hz = np.fft.rfftfreq(N * 4, 1 / RATE)
band = (hz > 220) & (hz < 420)
at = np.arange(0, len(x) - N, hop)
pitch = np.array([hz[band][np.argmax(np.abs(np.fft.rfft(x[a:a + N] * np.hanning(N), N * 4))[band])] for a in at])
pitch = np.convolve(np.pad(pitch, 8, 'edge'), np.ones(17) / 17, 'valid')
print('drill pitch', pitch.min().round(1), pitch.max().round(1))
speed = np.interp(np.arange(len(x)), at + N / 2, pitch)
turns = np.cumsum(speed) / RATE
top = pitch.max()
flat = np.interp(np.arange(0, turns[-1], top / RATE), turns, x)
# Whatever turns with the motor now sits at whole multiples of its pitch. Lift that out of the hiss of the microphone.
def whir(f):
    off = np.abs(f / top - np.maximum(1, np.round(f / top))) * top
    return f ** 4 / (f ** 4 + 120 ** 4) * (.16 + np.exp(-(off / 9) ** 2)) / (1 + (f / 5500) ** 4)
flat = equalize(flat, whir)
guess = int(1.6 * RATE)
size = alike(flat, range(guess, guess + 2000), 6000)
save(SOUNDS / 'reload/minigun-spin.wav', seamless(flat, size, 6000), .3)
