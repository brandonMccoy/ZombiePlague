"""Cuts the gunshots in src/assets/sounds out of real recordings. Needs numpy, not Blender.

    python art/gunshots.py "path/to/Prepared SFX Library"

The recordings are The Free Firearm Sound Library by Ben Jaszczak, Brian Nelson, Kevin Heras and Matthew Nanney, CC0:
https://opengameart.org/content/the-free-firearm-sound-library
"""
import sys
import wave
from pathlib import Path

import numpy as np

RATE = 44100
OUT = Path(__file__).parent.parent / 'src/assets/sounds'
LEAD = .001     # seconds kept before the shot

# File, then takes as (seconds into the file, microphone). The two microphones stood apart, so each is a take of its own.
# `length` is seconds kept, `body` is decibels of bass added under 180 Hz.
GUNS = {
    'pistol': dict(file='Walther PPQ/X_39P', takes=[(1.41, 0), (6.44, 0), (10.66, 0), (6.44, 1)], length=.42, body=3),
    'smg': dict(file='PPSh/P_30P', takes=[(4.39, 0), (8.24, 0), (11.42, 0), (15.09, 0)], length=.32, body=3),
    'shotgun': dict(file='Model 12/K_22P', takes=[(.84, 0), (7.45, 0), (.84, 1), (7.45, 1)], length=.6, body=3),
    'rifle': dict(file='AR-15/D_32P', takes=[(.70, 0), (5.65, 0), (.70, 1), (5.65, 1)], length=.5, body=3),
}


def load(path):
    with wave.open(str(path)) as w:
        raw = np.frombuffer(w.readframes(w.getnframes()), np.uint8).reshape(-1, 3).astype(np.int32)
        x = raw[:, 0] | raw[:, 1] << 8 | raw[:, 2] << 16
        return w.getframerate(), (np.where(x >= 1 << 23, x - (1 << 24), x) / 2 ** 23).reshape(-1, w.getnchannels())


def shape(x, rate, body):
    """Changes the sample rate, takes out rumble below 35 Hz and lifts the bass."""
    n = len(x)
    spec, hz = np.fft.rfft(x, n * 2), np.fft.rfftfreq(n * 2, 1 / rate)
    spec *= hz ** 2 / (hz ** 2 + 35 ** 2) * (1 + (10 ** (body / 20) - 1) / (1 + (hz / 180) ** 2))
    m = round(n * RATE / rate)
    size = m * 2
    keep = np.zeros(size // 2 + 1, complex)
    k = min(len(keep), len(spec))
    keep[:k] = spec[:k]
    return np.fft.irfft(keep, size)[:m] * size / (n * 2)


def level(x):
    """A real shot drops 20 dB in 20 ms, which small speakers turn into a pop. Bring the quiet parts up, as film sound does."""
    t = np.arange(len(x)) / RATE
    env, held, fall = np.empty(len(x)), 0., np.exp(-1 / (.012 * RATE))
    for i, v in enumerate(np.abs(x)):
        held = max(v, held * fall)
        env[i] = held
    env = np.maximum(env / env.max(), 1e-4)
    # Less so after 60 ms, where the open field the guns were recorded in answers with an echo of its own.
    most = np.interp(t, [.06, .12], [16, 0])
    x = x * np.minimum(env ** -.55, 10 ** (most / 20))
    return np.tanh(x / np.abs(x).max() * 1.8)


OUT.mkdir(parents=True, exist_ok=True)
for name, gun in GUNS.items():
    rate, sound = load(Path(sys.argv[1]) / f'{gun["file"]}.wav')
    for i, (at, mic) in enumerate(gun['takes']):
        near = int((at - .03) * rate)
        x = sound[near:near + int(.08 * rate), mic]
        start = near + int(np.argmax(np.abs(x) > .15)) - int(LEAD * rate)
        x = level(shape(sound[start:start + int(gun['length'] * rate), mic], rate, gun['body']))
        fade = int(len(x) * .3)
        x[-fade:] *= np.cos(np.linspace(0, np.pi / 2, fade)) ** 2
        rise = int(LEAD * RATE * .7)
        x[:rise] *= np.linspace(0, 1, rise)
        x *= .97 / np.abs(x).max()
        with wave.open(str(OUT / f'{name}{i + 1}.wav'), 'wb') as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(RATE)
            w.writeframes((x * 32767).astype('<i2').tobytes())
