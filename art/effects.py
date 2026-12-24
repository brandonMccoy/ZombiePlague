"""Cuts the player, item and menu sounds in src/assets/sounds/effects out of recordings. Needs numpy and soundfile, not Blender.

    python art/effects.py "folder with the recordings"

All are CC0, from https://freesound.org/s/<number>/. Save each one as <number>.ogg, .wav or .flac.
Guns:    171211 brianhanson2nd (S&W 9 mm), 725402 serøutōnin--deprivəd (Ruger 10/22), 388819 and 415304 nioczkus, 239959 huddwink
Items:   315836 gneube, 215347 Reitanna, 536231 Rudmer_Rotteveel, 267713 WeeJee_vdH, 580872 Physon712, 855601 qubodup
Player:  547182 to 547209 MrFossy, 22416 Lunardrive
Blasts:  388329 morganpurkis, 220062 klangfabrik, 523089 magnuswaker, 475135 bolkmar, 485279 Joao_Janz
Menus:   430977 AudioPapkin, 408141 Jofae, 651514 1bob, 828802 OnlyOz, 84322 Splashdust
Wind:    30444 moxobna
"""
import sys
from pathlib import Path

import numpy as np

from cutting import RATE, cut_all, filtered, load, save

OUT = Path(__file__).parent.parent / 'src/assets/sounds/effects'

# Kind: takes as (recording, seconds into it, seconds kept).
QUICK = {
    'empty': [(171211, 1.26, .22), (725402, .02, .2)],
    'draw': [(388819, .18, .3), (415304, .62, .3), (239959, 1, .3)],
    'medkit': [(315836, .18, .55), (215347, .04, .7)],
    'armor': [(536231, .04, .8), (267713, 1.72, .72)],
    'ammo': [(580872, .16, .32), (855601, .05, .7)],
    'swing': [(485279, .02, .2)],
    'move': [(651514, .02, .36), (828802, .02, .3)],
    'pick': [(84322, .42, .42)],
}
VOICES = {
    'hurt': [(n, 0, .5) for n in (547201, 547202, 547203, 547204, 547205, 547206, 547207, 547208, 547209)],
    'death': [(547190, 0, 1.4), (547189, 0, 1.4)],
}
DEEP = {
    'shove': [(475135, .08, .7)],
    'explosion': [(388329, 0, 2.6), (220062, 0, 3.4), (523089, 0, 1.2)],
    'level': [(430977, 0, 3)],
    'laststand': [(408141, 0, 2.5)],
    'heart': [(22416, 0, 3.6)],
}

folder = Path(sys.argv[1])
cut_all(folder, OUT, [(QUICK, 60, .02), (VOICES, 70, .1), (DEEP, 28, .1)])

# Wind goes round and round, so its end is blended into its start.
AT, LOOP, BLEND = 26, 24, 3
data, rate = load(folder, 30444)
data = data[int((AT - 1) * rate):int((AT + LOOP + BLEND + 1) * rate)]
x = np.stack([filtered(side, rate, 60) for side in data.T], 1)[RATE:]
n, b = LOOP * RATE, BLEND * RATE
turn = np.linspace(0, np.pi / 2, b)[:, None]
loop = x[:n].copy()
loop[:b] = x[:b] * np.sin(turn) + x[n:n + b] * np.cos(turn)
save(OUT / 'wind1.ogg', np.tanh(loop * .12 / np.sqrt((loop ** 2).mean())))
