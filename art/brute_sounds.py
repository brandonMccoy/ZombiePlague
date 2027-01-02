"""Mixes the steps of the brutes, src/assets/sounds/brute/brute-step*.ogg. Needs numpy and soundfile, not Blender.

    python art/brute_sounds.py "folder with the recordings"

Deep and dull, so that they stay under everything else: no crack at the start and next to nothing above the thud.
All are CC0, from https://freesound.org/s/<number>/: 879268 Qvantor, 721601 DasWaff, 504626 as in park_sounds.py.
"""
import sys
from pathlib import Path

import numpy as np
from boss_sounds import band, loudest
from cutting import RATE, save
from hauler_sounds import layered

OUT = Path(__file__).parent.parent / 'src/assets/sounds/brute'
# Recording, from, length, speed, loudness, late. In seconds.
TAKES = [
    [(504626, .37, .75, .62, 1, 0), (879268, 0, .8, .60, .7, .012)],
    [(504626, .37, .75, .56, 1, 0), (721601, 0, 1.0, .85, .5, 0)],
    [(879268, 0, .8, .54, 1, 0), (504626, .37, .75, .70, .7, .01)],
    [(504626, .37, .75, .66, 1, 0), (879268, 0, .8, .68, .6, .02), (721601, 0, 1.0, .75, .3, .01)],
]
LENGTH = .55

OUT.mkdir(parents=True, exist_ok=True)
sounds = {}
for i, take in enumerate(TAKES):
    x = layered(Path(sys.argv[1]), sounds, take, .006)[:int(LENGTH * RATE)]
    # The weight, the sole on the ground, and a trace of grit.
    x = band(x, 38, 150) + band(x, 150, 480) * .5 + band(x, 480, 2200, 2) * .16
    x *= np.exp(-np.arange(len(x)) / RATE * 5.5)
    x[-int(.12 * RATE):] *= np.linspace(1, 0, int(.12 * RATE))
    x = np.tanh(x / np.abs(x).max() * 1.5)
    # All as loud as each other, or one foot would limp.
    save(OUT / f'brute-step{i + 1}.ogg', x / loudest(x) * .4)
