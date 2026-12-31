"""Mixes the sounds of level 9, its boat, its orca and its dead in src/assets/sounds/docks out of recordings. Needs numpy and soundfile, not Blender.

    python art/docks_sounds.py "folder with the recordings"

All are CC0, from https://freesound.org/s/<number>/. Save each one as <number>.ogg. Names instead of numbers are takes of src/assets/sounds/street.
Iron: 859154 a chunk dropped in a dumpster, 163362 a cabinet beaten, 845666 bunker doors, 639658 a metal door, 571375 and 453383 chains and a hoist.
Boat: 264864 marine diesel, 715171 large ship, 438357 ship creaks, 683806 an actuator under load, 570906 foghorn, 452650 a can dragged about.
Water: 851906 river waves on a wall, 195876 a jump into a harbour, 364701 splashes, 658156 hot tub, 723122 water cooler, 533985 surf.
Orca: 198937 an orca breathing. Blades: 448009 cleaver, 564668 a blade drawn. Crabs: 481915 nut shells breaking, 761559 crab walking.
"""
import sys
from pathlib import Path

import numpy as np

import hauler_sounds
from cutting import RATE, filtered, load, save
from hauler_sounds import mixed

FROM = Path(sys.argv[1])
SOUNDS = Path(__file__).resolve().parent.parent / 'src/assets/sounds'
OUT = SOUNDS / 'docks'


def either(folder, name):
    """A recording by its number, or a groan of the street by its name."""
    if isinstance(name, int): return load(folder, name)
    import soundfile
    return soundfile.read(SOUNDS / 'street' / f'{name}.ogg', always_2d=True)


hauler_sounds.load = either


def loudest(number, start, span, before=.03):
    """Where the loudest moment between `start` and `start + span` begins."""
    x, rate = load(FROM, number); x = x.mean(1)[int(start * rate):int((start + span) * rate)]
    n = int(.03 * rate); return start + max(0, np.convolve(x ** 2, np.ones(n) / n, 'same').argmax() / rate - before)


IRON = lambda speed, gain, late: (859154, 0, 1.6, speed, gain, late)
DOOR = lambda n, speed, gain, late: (845666, loudest(845666, (9, 28.5, 15, 22)[n], 2), 2.0, speed, gain, late)
KNOCK = lambda at, speed, gain, late: (163362, loudest(163362, at, .5), .55, speed, gain, late)
CREAK = lambda at, length, speed, gain, late: (438357, at, length, speed, gain, late)
CHAIN = lambda at, length, speed, gain, late: (453383, at, length, speed, gain, late)
JUMP = lambda speed, gain, late: (195876, loudest(195876, 11.8, 1.4), 1.5, speed, gain, late)
SPLASH = lambda at, speed, gain, late: (364701, loudest(364701, at, .6), .8, speed, gain, late)
BLOW = lambda n, speed, gain, late: (198937, (15.0, 64.35, 108.85, 140.75)[n], 1.5, speed, gain, late)
SHELL = lambda at, speed, gain, late: (481915, loudest(481915, at, 1.8), .28, speed, gain, late)
GURGLE = lambda at, length, speed, gain, late: (723122, at, length, speed, gain, late)
BUBBLES = lambda at, length, speed, gain, late: (658156, at, length, speed, gain, late)


def drowned(name, length, speed, at, late=0.): return [(name, 0, length, speed, 1, late), GURGLE(at, length * .9, .75, .75, late + .05), BUBBLES(at * 2, length * .8, .6, .35, late)]


# As in hauler_sounds.py. Kind: lowest Hz, how hard it is driven, how much of the deep part goes under the voice and where its treble ends, and takes.
KINDS = {
    # The yard. Fists on the inside of a shut container, and then the doors.
    'docks-bang': (45, 1.5, None, [([], [KNOCK(2.0, .62, 1, 0), KNOCK(2.6, .6, .8, .28)]), ([], [KNOCK(3.2, .6, 1, 0)]), ([], [KNOCK(4.0, .64, 1, 0), KNOCK(7.0, .58, .9, .22), KNOCK(3.2, .6, .7, .5)]), ([], [KNOCK(17.2, .6, 1, 0), KNOCK(18, .62, .6, .4)])]),
    'docks-doors': (32, 2.0, None, [([], [IRON(.62, 1, 0), DOOR(0, .8, .8, .08), KNOCK(7.0, .5, .7, .3)]), ([], [IRON(.55, 1, 0), DOOR(1, .85, .8, .05), KNOCK(3.2, .5, .7, .36)])]),
    'docks-hook': (60, 1.4, None, [([], [KNOCK(4.0, 1.2, .8, 0), CHAIN(9.6, 1.4, 1.15, 1, .03), CREAK(29.5, 1.2, .8, .6, 0)]), ([], [KNOCK(3.2, 1.3, .8, 0), CHAIN(18.0, 1.4, 1.2, 1, .03), CREAK(35, 1.2, .8, .6, 0)])]),
    'docks-load': (24, 2.6, None, [([], [IRON(.36, 1, 0), DOOR(0, .5, .8, .03), IRON(.8, .5, .02), KNOCK(7.0, .42, .5, .5)]), ([], [IRON(.33, 1, 0), DOOR(1, .5, .8, .03), IRON(.75, .5, .02), KNOCK(4.0, .4, .5, .58)])]),
    # The boat.
    'docks-horn': (45, 1.2, None, [([(570906, 14.6, 4.6, .82, 1, 0)], [])]),
    'docks-creak': (40, 1.2, None, [([(438357, 21.5, 2.6, .8, 1, 0)], []), ([(438357, 29.6, 2.6, .8, 1, 0)], []), ([(438357, 40.2, 2.4, .8, 1, 0)], []), ([(438357, 45.5, 2.4, .85, 1, 0)], [])]),
    'docks-crate': (45, 1.6, None, [([], [(452650, loudest(452650, .8, .4), .5, .55, 1, 0), KNOCK(17.2, .45, .4, .02)]), ([], [(452650, loudest(452650, 4.5, .5), .5, .52, 1, 0), KNOCK(4, .45, .4, .02)]), ([], [(452650, loudest(452650, 5.8, .5), .5, .56, 1, 0), KNOCK(3.2, .42, .4, .02)])]),
    'docks-ready': (90, 1.2, None, [([], [KNOCK(4.0, 1.5, 1, 0), CHAIN(9.6, .5, 1.3, .5, .05)])]),
    'docks-net': (40, 1.6, None, [([], [(683806, 1.0, 2.4, .8, 1, 0), CHAIN(9.4, 2.2, .9, .9, .05), CREAK(29.3, 2.2, .75, .7, .1)]), ([], [(683806, 5.0, 2.4, .85, 1, 0), CHAIN(17.6, 2.2, .9, .9, .05), CREAK(35.5, 2.2, .75, .7, .1)])]),
    'docks-splash': (32, 1.7, None, [([], [JUMP(.72, 1, 0), SPLASH(0, .6, .5, .02), BUBBLES(20, 1.2, .6, .4, .2)]), ([], [JUMP(.66, 1, 0), SPLASH(5, .6, .5, .05), BUBBLES(60, 1.2, .6, .4, .25)]), ([], [JUMP(.8, 1, 0), SPLASH(2.6, .55, .5, .03), BUBBLES(90, 1.2, .6, .4, .2)])]),
    # The orca. Its breath tells where it is.
    'docks-orca-blow': (30, 1.5, (.45, 5500), [([BLOW(0, .72, 1, 0)], []), ([BLOW(1, .72, 1, 0)], []), ([BLOW(2, .7, 1, 0)], []), ([BLOW(3, .72, 1, 0)], [])]),
    'docks-orca-bump': (22, 2.6, None, [([], [IRON(.3, 1, 0), CREAK(29.6, 1.8, .55, .8, .06), JUMP(.55, .5, .1)]), ([], [IRON(.27, 1, 0), CREAK(40.2, 1.8, .55, .8, .06), JUMP(.52, .5, .1)])]),
    'docks-orca-beach': (24, 2.2, (.8, 5000), [([BLOW(0, .5, 1, .1)], [IRON(.34, 1, 0), JUMP(.5, 1, 0), CREAK(21.5, 2.4, .6, .8, .1), SPLASH(0, .5, .6, .3)]), ([BLOW(2, .48, 1, .1)], [IRON(.31, 1, 0), JUMP(.48, 1, 0), CREAK(45.5, 2.4, .6, .8, .1), SPLASH(5, .5, .6, .3)])]),
    'docks-orca-bite': (35, 2.0, (.8, 4800), [([BLOW(1, .62, .7, 0)], [SHELL(0, .4, 1, .1), KNOCK(4.0, .4, .7, .1), SHELL(88, .4, .7, .18)]), ([BLOW(3, .6, .7, 0)], [SHELL(.6, .38, 1, .1), KNOCK(17.2, .4, .7, .1), SHELL(81, .4, .7, .18)])]),
    'docks-orca-hurt': (40, 1.7, (.7, 5200), [([BLOW(0, 1.05, 1, 0), BLOW(2, .8, .7, .15)], []), ([BLOW(1, 1.1, 1, 0), BLOW(3, .8, .7, .15)], []), ([BLOW(2, 1.0, 1, 0), BLOW(0, .85, .7, .12)], [])]),
    'docks-orca-slide': (26, 1.9, None, [([], [CREAK(29.6, 2.2, .7, .8, 0), JUMP(.55, 1, .45), SPLASH(5, .5, .6, .5), BUBBLES(40, 1.6, .55, .5, .8)]), ([], [CREAK(35, 2.2, .7, .8, 0), JUMP(.5, 1, .45), SPLASH(2.6, .5, .6, .5), BUBBLES(110, 1.6, .55, .5, .8)])]),
    # The dead. The drowned still have the river in them.
    'drowned-moan': (45, 1.4, (.35, 4200), [(drowned('roam1', 2.2, .78, 2), []), (drowned('roam3', 2.2, .76, 9), []), (drowned('chase2', 1.9, .78, 16), []), (drowned('roam6', 2.2, .74, 27), [])]),
    'drowned-cry': (45, 1.6, (.45, 5000), [(drowned('alert1', 1.8, .78, 18), []), (drowned('attack2', 1.5, .76, 33), []), (drowned('alert3', 1.8, .78, 45), [])]),
    'drowned-hurt': (60, 1.4, (.2, 5000), [(drowned('pain1', .8, .82, 5), []), (drowned('pain3', .8, .8, 20), []), (drowned('pain4', .8, .82, 38), [])]),
    'drowned-die': (45, 1.6, (.4, 4500), [(drowned('die1', 2.0, .76, 12) + [GURGLE(47, 1.6, .55, .9, .7)], []), (drowned('die3', 2.0, .74, 30) + [GURGLE(24, 1.6, .55, .9, .7)], [])]),
    'drowned-rise': (40, 1.6, None, [([], [JUMP(.95, 1, 0), GURGLE(2, 1.2, .7, .8, .1), SPLASH(2.6, .8, .6, .35)]), ([], [JUMP(1.05, 1, 0), GURGLE(16, 1.2, .7, .8, .1), SPLASH(5, .8, .6, .4)])]),
    'diver-breath': (60, 1.3, None, [([('roam2', 0, 2.0, .7, 1, .5), BLOW(0, 1.3, .5, 0), BUBBLES(12, 1.6, .7, .45, .4)], []), ([('roam5', 0, 2.0, .7, 1, .5), BLOW(2, 1.25, .5, 0), BUBBLES(70, 1.6, .7, .45, .4)], []), ([('chase4', 0, 1.8, .7, 1, .4), BLOW(3, 1.3, .5, 0), BUBBLES(130, 1.6, .7, .45, .3)], [])]),
    'diver-cry': (60, 1.6, None, [([('alert2', 0, 1.7, .7, 1, 0), BUBBLES(33, 1.2, .7, .4, .2)], []), ([('attack1', 0, 1.6, .68, 1, 0), BUBBLES(88, 1.2, .7, .4, .2)], []), ([('attack4', 0, 1.6, .7, 1, 0), BUBBLES(20, 1.2, .7, .4, .2)], [])]),
    'diver-hurt': (60, 1.4, None, [([('pain2', 0, .8, .74, 1, 0)], [KNOCK(4.0, 1.1, .6, 0)]), ([('pain5', 0, .8, .72, 1, 0)], [KNOCK(3.2, 1.15, .6, 0)])]),
    'diver-die': (50, 1.6, None, [([('die2', 0, 2.0, .68, 1, 0), BUBBLES(100, 2.2, .7, .8, .4), BLOW(1, .9, .5, .9)], [KNOCK(17.2, .7, .7, 1.1)])]),
    'cleaver-throw': (120, 1.3, None, [([], [(564668, loudest(564668, 2.2, 1), .5, .9, 1, 0)]), ([], [(564668, loudest(564668, 5, .8), .5, .95, 1, 0)])]),
    'cleaver-lands': (60, 1.5, None, [([], [(448009, loudest(448009, 0, .5), .5, .9, 1, 0)]), ([], [(448009, loudest(448009, 0, .5), .5, 1.05, 1, 0)])]),
    # Shells, and too many legs.
    'crab-click': (200, 1.2, None, [([], [(761559, .3, .7, .8, 1, 0), SHELL(59, 1.5, .5, .1)]), ([], [(761559, 1.0, .7, .75, 1, 0), SHELL(82, 1.6, .5, .25)]), ([], [(761559, 1.8, .7, .8, 1, 0), SHELL(93, 1.5, .5, .05)])]),
    'crab-snap': (120, 1.5, None, [([], [SHELL(63, 1.1, 1, 0), SHELL(88, 1.3, .7, .09)]), ([], [SHELL(81, 1.05, 1, 0), SHELL(91, 1.3, .7, .1)])]),
    'crab-crack': (110, 1.5, None, [([], [SHELL(0, .8, 1, 0)]), ([], [SHELL(88, .75, 1, 0)]), ([], [SHELL(91, .8, 1, 0)])]),
    'crab-die': (70, 1.7, None, [([], [SHELL(0, .6, 1, 0), SHELL(82, .7, .8, .07), GURGLE(12, .5, 1.1, .5, .06)]), ([], [SHELL(.6, .58, 1, 0), SHELL(63, .7, .8, .08), GURGLE(40, .5, 1.1, .5, .06)])]),
}
SHARP = {'docks-bang', 'docks-doors', 'docks-hook', 'docks-load', 'docks-crate', 'docks-ready', 'docks-orca-bump', 'cleaver-lands', 'crab-snap', 'crab-crack', 'crab-die'}


def looped(name, number, start, seconds, gain, fade=.5):
    """Goes on when it is played again every `seconds`, see LOOPS in street.ts."""
    x, rate = load(FROM, number); x = filtered(x.mean(1)[int(start * rate):int((start + seconds + fade) * rate)], rate, 28)
    f = np.fft.rfftfreq(len(x) * 2, 1 / RATE); x = np.fft.irfft(np.fft.rfft(x, len(x) * 2) * gain(f), len(x) * 2)[:len(x)]
    n = int(fade * RATE); up = np.linspace(0, 1, n) ** .5; x[:n] *= up; x[-n:] *= up[::-1]
    save(OUT / f'{name}1.ogg', np.tanh(x / np.sqrt((x ** 2).mean()) * .22))


def helmet(x):
    """Copper all round, water in the bottom, and one way out for the air."""
    f = np.fft.rfftfreq(len(x) * 2, 1 / RATE); g = f ** 2 / (f ** 2 + 110 ** 2) / (1 + (f / 1100) ** 6) * (1 + 1.6 * np.exp(-((f - 310) / 60) ** 2) + 1.1 * np.exp(-((f - 720) / 90) ** 2))
    return np.fft.irfft(np.fft.rfft(x, len(x) * 2) * g, len(x) * 2)[:len(x)]


if __name__ == '__main__':
    import soundfile
    mixed(FROM, OUT, KINDS, SHARP)
    for path in sorted(OUT.glob('diver-*.ogg')):
        x = helmet(soundfile.read(path)[0]); save(path, x / np.abs(x).max() * .93)
    looped('docks-engine', 264864, 20, 4, lambda f: (1 + 2.2 / (1 + (f / 130) ** 2)) / (1 + (f / 1500) ** 3))
    looped('docks-lap', 851906, 5, 7, lambda f: 1 / (1 + (f / 5000) ** 3), .8)
    looped('docks-wake', 533985, 17, 5, lambda f: f / (f + 90) / (1 + (f / 3500) ** 2), .8)
    looped('docks-winch', 683806, 3, 3, lambda f: (1 + 1 / (1 + (f / 200) ** 2)) / (1 + (f / 2600) ** 3), .4)
    print(len(list(OUT.glob('*.ogg'))), 'files', sum(p.stat().st_size for p in OUT.glob('*.ogg')) // 1000, 'KB')
