"""Cuts the reload and pump sounds in src/assets/sounds/reload out of real recordings. Needs numpy and soundfile, not Blender.

    python art/reloads.py "folder with the recordings"

All are CC0, from freesound.org. Save each one as <number>.ogg, .wav or .flac:
    842729  Glock 17 magazine       Stoniac             https://freesound.org/s/842729/
    842731  Glock 17 slide          Stoniac             https://freesound.org/s/842731/
    842736  Remington 870 pump      Stoniac             https://freesound.org/s/842736/
    508746  Weatherby PA-08 shells  AugustSandberg      https://freesound.org/s/508746/
    263513  AR-15 magazine, bolt    wadaltmon           https://freesound.org/s/263513/
    567612  M&P 40 magazine         e9118586020         https://freesound.org/s/567612/
    142892  AK-47 chambering        ceremonialchapstick   https://freesound.org/s/142892/
"""
import sys
import wave
from pathlib import Path

import numpy as np
import soundfile

RATE = 44100
OUT = Path(__file__).parent.parent / 'src/assets/sounds/reload'

# Name: recording, seconds into it, seconds kept, speed. Above 1 is lighter and higher, below 1 is heavier and lower.
CLIPS = {
    'pistol-out': (842729, 37.69, .26, 1),
    'pistol-in': (842729, 39.87, .26, 1),
    'pistol-rack': (842731, 24.38, .2, 1),
    'pistol-slide': (842731, 26.32, .14, 1),
    'shotgun-shell1': (508746, 10.24, .25, 1),
    'shotgun-shell2': (508746, 12.45, .25, 1),
    'shotgun-shell3': (508746, 14.4, .25, 1),
    'shotgun-pump1': (842736, 62.67, .5, 1),
    'shotgun-pump2': (842736, 71.23, .5, 1),
    'rifle-out': (263513, 2.27, .24, 1),
    'rifle-in': (263513, 2.86, .24, 1),
    'rifle-bolt': (263513, 4.26, .22, 1),
    # No free recording of a real submachine gun turned up, so this one is put together from two other guns.
    'smg-out': (567612, 16.45, .22, .85),
    'smg-in': (567612, 28.33, .18, .8),
    'smg-pull': (142892, 9.84, .3, 1.2),
    'smg-bolt': (142892, 8.79, .28, 1.2),
}

OUT.mkdir(parents=True, exist_ok=True)
for name, (number, at, length, speed) in CLIPS.items():
    path = next(p for p in Path(sys.argv[1]).iterdir() if p.stem.split('_')[0] == str(number))
    sound, rate = soundfile.read(path, always_2d=True)
    lead = .006
    x = sound[int((at - lead) * rate):int((at + length) * rate)].mean(1)
    n = len(x)
    spec, hz = np.fft.rfft(x, n * 2), np.fft.rfftfreq(n * 2, 1 / rate)
    # Take out handling rumble, and everything too high for the new sample rate.
    spec *= hz ** 4 / (hz ** 4 + 90 ** 4) * (hz * speed < RATE * .48)
    # The microphones sat closer than a player would. Soften the top, which leaves the weight.
    spec *= 1 - .5 * hz ** 2 / (hz ** 2 + 5000 ** 2)
    x = np.fft.irfft(spec, n * 2)[:n]
    m = int(n / rate / speed * RATE)
    # Read between samples eight times over, so the change of rate adds no hiss.
    fine = np.fft.irfft(np.pad(np.fft.rfft(x, n * 2), (0, n * 7)), n * 16)[:n * 8] * 8
    x = np.interp(np.arange(m) * rate * speed / RATE * 8, np.arange(n * 8), fine)
    x = np.tanh(x / np.abs(x).max() * 2)
    rise, fade = int(.004 * RATE), int(m * .4)
    x[:rise] *= np.linspace(0, 1, rise)
    x[-fade:] *= np.cos(np.linspace(0, np.pi / 2, fade)) ** 2
    # Match the loudest 20 ms of every clip, since a sharp click and a slide with the same peak sound nothing alike.
    loud = np.sqrt(np.convolve(x ** 2, np.ones(882) / 882, 'same').max())
    x = np.tanh(x * .42 / loud) * .95
    with wave.open(str(OUT / f'{name}.wav'), 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes((x * 32767).astype('<i2').tobytes())
