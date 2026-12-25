"""Cuts the sound of the dodge roll out of a recording. Runs in Blender, which can read ogg files.

    blender --background --python art/dodge_sounds.py -- "folder with the recording"

CC0, from https://freesound.org/s/812598/, a parkour roll on a hard floor by modusmogulus. Save it as 812598.ogg.
"""
import sys, wave
from pathlib import Path

import aud
import numpy as np

RATE = 44100
OUT = Path(__file__).resolve().parent.parent / 'src/assets/sounds/player'
sound = aud.Sound(str(Path(sys.argv[-1]) / '812598.ogg'))
rate, whole = int(sound.specs[0]), sound.data().mean(1).astype(float)


def cut(name, start, length, fade, top):
    x = whole[int(start * rate):int((start + length) * rate)]
    n = int(len(x) * RATE / rate)
    x = np.interp(np.arange(n) * rate / RATE, np.arange(len(x)), x)
    t = np.arange(n) / RATE
    x *= np.minimum(1, t / .003) * np.minimum(1, (t[-1] - t) / fade)
    x *= top / np.abs(x).max()
    with wave.open(str(OUT / f'{name}.wav'), 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE)
        w.writeframes((x * 32767).astype('<i2').tobytes())
    print('cut', name, round(n / RATE, 2), 's')


OUT.mkdir(exist_ok=True)
cut('tumble1', 0, .5, .06, .9)  # Hands, shoulder and hip over the ground.
cut('footing1', .745, .25, .08, .9)  # Back on both feet.
