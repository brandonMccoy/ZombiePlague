"""Cuts the zombie voices and impacts in src/assets/sounds/street out of recordings. Needs numpy and soundfile, not Blender.

    python art/street.py "folder with the recordings"

All are CC0, from https://freesound.org/s/<number>/. Save each one as <number>.ogg, .wav or .flac.
Voices:  555411 to 555426 tonsil5, 754438 to 754441 OwNathan, 393749 haratman, 245466 Thanra, 163446 Under7dude, 144005 ArriGD
Bodies:  138480 JustInvoke, 423301 u1769092, 641040 magnuswaker, 453769 kyles, 250033 launemax, 504626 leonelmail
Metal:   399550 BorekPL, 182263 martian, 336000 Ev-Dawg
Wood:    319223, 319226, 319227 and 319228 worthahep88, 386223 ldezem
Brick:   321478 dslrguide, 655622 Hankof, 706979 JesterWhoo
Others:  30932 aust_paul (ricochets), 141563 avrahamy (glass)
"""
import sys
from pathlib import Path

import numpy as np
import soundfile

RATE = 44100
OUT = Path(__file__).parent.parent / 'src/assets/sounds/street'

# Kind: takes as (recording, seconds into it, seconds kept).
VOICES = {
    'roam': [(754438, .1, .9), (754439, .55, .95), (754440, .25, .75), (754441, .08, .6), (245466, 11.9, 1.6), (245466, 20.75, 1.8), (245466, 8.4, 2.4)],
    'chase': [(393749, 3.7, .9), (393749, 7.3, .85), (393749, 9.3, .9), (393749, 14.5, .65), (393749, 20.7, .65), (393749, 24.55, 1.3)],
    'alert': [(555415, .15, 2.2), (555416, .05, 1.8), (555417, 0, 1.8), (163446, 0, .78)],
    'attack': [(555413, .15, 1), (555414, 1.6, 1), (144005, .1, .75), (555414, .1, .9)],
    'pain': [(555420, .02, .55), (555421, 0, .5), (555422, 0, .3), (555425, 0, .6), (555426, .1, .6)],
    'die': [(555411, 0, .85), (555412, 0, .65), (555423, 0, 1.05), (555424, .05, 1.6)],
}
IMPACTS = {
    'flesh': [(138480, 0, .15), (423301, .12, .16), (423301, .48, .13), (423301, .8, .2), (423301, 1.19, .14), (423301, 1.5, .15)],
    'gore': [(641040, 0, .55), (453769, .08, .75)],
    'fall': [(250033, .76, .6), (250033, 13.62, .7), (250033, 17.82, .7), (504626, .36, .75)],
    'metal': [(399550, .1, .5), (399550, 1.73, .5), (399550, 3.65, .5), (182263, .09, .4), (182263, 4.7, .4)],
    'pole': [(336000, 0, .42)],
    'wood': [(319223, .03, .1), (319226, .15, .14), (319228, .07, .14), (319227, .05, .16), (386223, 0, .3)],
    'brick': [(655622, .17, .2), (706979, .98, .25), (706979, 3.04, .25), (321478, .43, .25)],
    'ricochet': [(30932, 0, .4), (30932, .97, .42), (30932, 1.61, .5)],
    'glass': [(141563, .2, 1.3)],
}

OUT.mkdir(parents=True, exist_ok=True)
for old in OUT.glob('*.ogg'):
    old.unlink()
sounds = {}
for kinds, low, window in ((VOICES, 70, .1), (IMPACTS, 45, .02)):
    for kind, takes in kinds.items():
        for i, (number, at, length) in enumerate(takes):
            if number not in sounds:
                path = next(p for p in Path(sys.argv[1]).iterdir() if p.stem.split('_')[0] == str(number))
                data, rate = soundfile.read(path, always_2d=True)
                sounds[number] = data.mean(1), rate
            sound, rate = sounds[number]
            x = sound[int(at * rate):int((at + length) * rate)]
            n = len(x)
            spec, hz = np.fft.rfft(x, n * 2), np.fft.rfftfreq(n * 2, 1 / rate)
            spec *= hz ** 4 / (hz ** 4 + low ** 4)
            m = int(n * RATE / rate)
            keep = np.zeros(m + 1, complex)
            k = min(len(keep), len(spec))
            keep[:k] = spec[:k]
            x = np.fft.irfft(keep, m * 2)[:m] * m / n
            # Match the loudest moment of every take, then round off what sticks out.
            size = min(m, int(window * RATE))
            loud = np.sqrt(np.convolve(x ** 2, np.ones(size) / size, 'same').max())
            x = np.tanh(x * .4 / loud) * .95
            rise, fade = int(.002 * RATE) if window < .1 else int(.02 * RATE), int(m * .3)
            x[:rise] *= np.linspace(0, 1, rise)
            x[-fade:] *= np.cos(np.linspace(0, np.pi / 2, fade)) ** 2
            soundfile.write(OUT / f'{kind}{i + 1}.ogg', x, RATE, format='OGG', subtype='VORBIS', compression_level=.6)
