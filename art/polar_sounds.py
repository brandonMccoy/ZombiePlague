"""Mixes the sounds of the polar bear of level 8 in src/assets/sounds/polar out of recordings. Needs numpy, scipy and soundfile, not Blender.

    python art/polar_sounds.py "folder with the recordings"

His voice is that of real bears, a polar bear among them, slowed down until he weighs four tonnes. The ice is ice: a frozen lake that splits, and blocks that are broken.
All are CC0, from https://freesound.org/s/<number>/. Save each one as <number>.mp3, .ogg, .wav or .flac.
Bears: 588556 "Polar Bear", 439441 "bear_mad", 627025 "Beast Grunts". Ice: 737896 "Ice - Lake fractures", 377484, 554856, 398806, 329744, 677230, 608685, 452645. Water: 442773, 666549, 530169, 621964
Weight: 504626, 879268. Wood and iron: 397620, 506665, 587443, 723528, 432777. Train: 188240, 407394, 487129. Glass: 701710, 371094
"""
import sys
from pathlib import Path

from hauler_sounds import mixed

OUT = Path(__file__).parent.parent / 'src/assets/sounds/polar'
THUD = lambda speed, gain, late: (504626, .37, .75, speed, gain, late)
STEP = lambda speed, gain, late: (879268, 0, .8, speed, gain, late)
BREAK = lambda n, speed, gain, late: [(677230, 0, .7, speed, gain, late), (677230, 3.2, .6, speed, gain, late), (677230, 6.0, .7, speed, gain, late), (677230, 9.45, .7, speed, gain, late), (398806, 6.1, .8, speed, gain, late), (398806, 10.1, .8, speed, gain, late), (329744, 5.0, 1.0, speed, gain, late), (377484, .5, 1.2, speed, gain, late)][n % 8]
SPLIT = lambda n, speed, gain, late: [(737896, 11.6, 1.6, speed, gain, late), (737896, 13.0, 1.5, speed, gain, late), (737896, 28.0, 1.3, speed, gain, late), (737896, 45.0, 1.0, speed, gain, late)][n % 4]
WOOD = lambda n, speed, gain, late: [(397620, 0, .6, speed, gain, late), (397620, 45.25, .8, speed, gain, late), (397620, 35.0, .8, speed, gain, late), (506665, 0, .8, speed, gain, late)][n % 4]

# As in hauler_sounds.py. Kind: lowest Hz, how hard it is driven, how much of the deep part goes under the voice and where its treble ends, and takes.
SOUNDS = {
    'bear-roar': (24, 1.8, (1.0, 4200), [
        ([(439441, .3, 2.0, .58, 1, 0), (588556, 2.25, 1.9, .62, .9, .05)], []), ([(588556, 2.25, 1.95, .55, 1, 0), (439441, 3.2, 2.0, .60, .9, .1)], []), ([(439441, 5.4, 2.4, .56, 1, 0), (627025, 16.7, 1.2, .55, .7, .1)], []),
    ]),
    'bear-growl': (24, 1.4, (.9, 3000), [
        ([(588556, .5, 1.3, .62, 1, 0)], []), ([(588556, 5.2, .8, .52, 1, 0)], []), ([(627025, 14.7, 1.1, .6, 1, 0)], []), ([(588556, 7.4, 1.1, .55, 1, 0)], []), ([(627025, 24.7, 1.3, .58, 1, 0)], []),
    ]),
    'bear-attack': (26, 1.7, (.8, 4600), [([(588556, 2.3, .8, .70, 1, 0), (439441, 1.0, .8, .68, .8, 0)], []), ([(439441, 4.7, 1.0, .66, 1, 0)], []), ([(627025, 21.7, 1.1, .62, 1, 0), (588556, 3.4, .8, .66, .8, 0)], [])]),
    'bear-hurt': (28, 1.4, (.7, 3800), [([(588556, 5.2, .7, .72, 1, 0)], []), ([(627025, 7.0, .7, .62, 1, 0)], []), ([(439441, 6.9, .6, .75, 1, 0)], []), ([(627025, 12.0, .7, .6, 1, 0)], [])]),
    # He draws in air until it freezes.
    'bear-inhale': (30, 1.4, (.7, 5200), [([(588556, 7.4, 1.1, .8, .7, .25), (530169, 2.0, 1.4, .8, .6, 0)], [(452645, 5.0, 1.6, 1.2, .5, .1)])]),
    'bear-frost': (34, 1.5, None, [([], [(530169, 1.0, 3.2, 1.25, 1, 0), (621964, 1.0, 3.0, 1.5, .5, 0), (439441, 5.4, 2.6, .8, .45, 0), (452645, 0, 3.4, 1.3, .5, .1), BREAK(1, 1.4, .25, .7), BREAK(3, 1.5, .25, 1.5), BREAK(0, 1.4, .25, 2.1)])]),
    'bear-steps': (28, 1.8, None, [([], [STEP(.7, 1, 0), (398806, 2.0, .35, .8, .4, 0)]), ([], [STEP(.65, 1, 0), (398806, 3.0, .35, .75, .4, 0)]), ([], [THUD(.8, 1, 0), (398806, 12.5, .35, .8, .4, 0)]), ([], [THUD(.75, 1, 0), (398806, 13.8, .35, .75, .4, 0)])]),
    'bear-slam': (22, 2.2, None, [([], [STEP(.42, 1, 0), THUD(.6, .8, 0), BREAK(0, .7, .8, .01), SPLIT(0, .9, .6, .05)]), ([], [STEP(.4, 1, 0), THUD(.55, .8, 0), BREAK(5, .7, .8, .01), SPLIT(2, .9, .6, .05)])]),
    'bear-crash': (22, 2.3, None, [([], [STEP(.4, 1, 0), THUD(.5, 1, .02), BREAK(4, .6, .9, .02), BREAK(2, .8, .6, .25), WOOD(1, .6, .4, .1)]), ([], [STEP(.38, 1, 0), THUD(.48, 1, .02), BREAK(6, .6, .9, .02), BREAK(3, .8, .6, .3)])]),
    'bear-slide': (40, 1.5, None, [([], [(452645, .1, 2.0, .9, 1, 0), (488508, 0, .5, .5, .6, 0), (398806, .0, 1.0, .6, .4, .1)]), ([], [(452645, 1.6, 2.0, .85, 1, 0), (488508, 0, .5, .45, .6, 0)])]),
    'bear-dive': (24, 2.0, None, [([], [(442773, 0, 2.1, .62, 1, 0), STEP(.5, .7, 0), BREAK(0, .7, .5, 0)]), ([], [(666549, 0, 1.9, .62, 1, 0), STEP(.48, .7, 0), BREAK(2, .7, .5, 0)])]),
    'bear-burst': (22, 2.4, (.6, 5000), [([(588556, 2.3, 1.5, .62, .8, .12)], [BREAK(4, .55, 1, 0), STEP(.38, 1, 0), BREAK(0, .7, .8, .03), (442773, 0, 2.0, .7, .7, .05), SPLIT(1, .8, .6, .05)]), ([(439441, 3.2, 1.6, .62, .8, .12)], [BREAK(7, .55, 1, 0), STEP(.4, 1, 0), BREAK(1, .7, .8, .03), (666549, 0, 1.8, .7, .7, .05), SPLIT(0, .8, .6, .05)])]),
    # Ice that is about to give.
    'ice-groan': (24, 1.5, None, [([], [SPLIT(0, .55, 1, 0), (452645, 2.0, 1.6, .5, .4, .1)]), ([], [SPLIT(1, .5, 1, 0), (452645, 3.4, 1.6, .5, .4, .2)]), ([], [SPLIT(2, .5, 1, 0), SPLIT(3, .6, .7, .7)])]),
    'ice-crack': (30, 1.8, None, [([], [SPLIT(1, .9, 1, 0), BREAK(7, .8, .6, .02)]), ([], [SPLIT(3, .8, 1, 0), BREAK(5, .8, .6, .02)]), ([], [SPLIT(2, .9, 1, 0), BREAK(1, .75, .6, .02)])]),
    'ice-plate': (50, 1.8, None, [([], [(608685, 0, 1.1, .85, 1, 0), BREAK(0, .95, .6, .02)]), ([], [BREAK(3, .85, 1, 0), (608685, .1, 1.0, 1.0, .6, .03)]), ([], [BREAK(2, .85, 1, 0), BREAK(1, 1.1, .6, .06)]), ([], [(554856, 4.0, 1.0, .9, 1, 0), BREAK(5, 1, .7, .02)])]),
    'ice-berg': (24, 2.2, None, [([], [BREAK(4, .5, 1, 0), STEP(.42, .9, 0), (608685, 0, 1.1, .6, .8, .03), BREAK(2, .7, .7, .22), BREAK(3, .8, .6, .5), BREAK(1, .9, .4, .85)]), ([], [BREAK(6, .5, 1, 0), STEP(.4, .9, 0), (608685, .0, 1.1, .55, .8, .03), BREAK(0, .7, .7, .25), BREAK(1, .8, .6, .55), BREAK(3, .9, .4, .9)])]),
    'ice-slab': (22, 2.2, None, [([], [SPLIT(1, .55, 1, 0), BREAK(7, .5, 1, 0), STEP(.35, .8, 0), (442773, .1, 2.0, .55, .8, .3)]), ([], [SPLIT(0, .55, 1, 0), BREAK(4, .5, 1, 0), STEP(.35, .8, 0), (666549, 0, 1.9, .55, .8, .3)])]),
    'bridge-crack': (34, 1.9, None, [([], [WOOD(1, .6, 1, 0), THUD(.6, .8, 0), WOOD(3, .7, .7, .3)]), ([], [WOOD(2, .6, 1, 0), THUD(.55, .8, 0), WOOD(0, .6, .7, .35)])]),
    'bridge-falls': (24, 2.0, None, [([], [WOOD(0, .5, .8, 0), WOOD(1, .55, 1, .25), WOOD(3, .6, .8, .5), WOOD(2, .5, 1, .8), (587443, 0, 1.6, .6, .5, .6), STEP(.38, 1, 1.28), THUD(.5, 1, 1.3), BREAK(4, .5, .9, 1.32), (587443, 5.0, 1.6, .6, .6, 1.4), SPLIT(1, .6, .7, 1.4)])]),
    'train-whistle': (60, 1.6, None, [([], [(188240, 1.0, 2.6, .85, 1, 0), (188240, 1.1, 2.4, .74, .5, .06)])]),
    'train-comes': (30, 1.8, None, [([], [(487129, 19.0, 2.6, 1.15, 1, 0), (432777, 14.0, 2.4, 1.1, .7, 0)])]),
    'train-crash': (22, 2.4, None, [([], [(723528, .3, 1.8, .7, 1, 0), STEP(.35, 1, 0), (587443, 2.75, 1.5, .6, .8, .1), (587443, 5.1, 1.6, .55, .8, .55), BREAK(4, .5, .8, .05), (587443, 11.0, 1.6, .6, .6, 1.1), BREAK(6, .5, .7, .9), WOOD(2, .5, .5, .3)])]),
    'glass-crack': (50, 1.7, None, [([], [THUD(.5, .8, 0), (371094, .2, .5, .55, 1, .02), SPLIT(1, 1.2, .5, .05)]), ([], [(371094, .2, .5, .7, 1, 0), SPLIT(3, 1.4, .6, .05)])]),
    # The whole wall at once, and what was behind it.
    'glass-flood': (22, 2.0, None, [([], [(371094, .2, 1.4, .5, 1, 0), (701710, .4, 2.6, .55, 1, .02), STEP(.33, 1, 0), (442773, 0, 2.1, .4, 1, .1), (530169, 0, 7.0, .8, .9, .25), (621964, 0, 6.5, .6, .8, .4), (701710, .5, 2.4, .8, .5, .6)])]),
    # Eight seconds: he staggers, rears up, falls back against the glass, and lets go of his breath.
    'bear-dying': (24, 1.6, (.9, 3600), [([(588556, 5.2, .8, .5, .9, 0), (627025, 24.7, 1.3, .5, .7, 1.2), (439441, 5.4, 2.4, .62, 1, 2.5), (588556, .5, 1.3, .42, .8, 5.0)], [THUD(.7, .3, .9), THUD(.65, .35, 1.8), STEP(.36, .9, 4.2), THUD(.45, .9, 4.22)])]),
}
SHARP = tuple(k for k in SOUNDS if k not in ('bear-inhale', 'bear-frost', 'bear-slide', 'ice-groan', 'train-whistle', 'train-comes', 'bear-dying'))

if __name__ == '__main__':
    mixed(Path(sys.argv[1]), OUT, SOUNDS, SHARP)
