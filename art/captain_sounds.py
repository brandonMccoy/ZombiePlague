"""Mixes the sounds of the Captain of level 9 in src/assets/sounds/captain out of recordings. Needs numpy, scipy and soundfile, not Blender.

    python art/captain_sounds.py "folder with the recordings"

His voice is that of men, slowed down until they are four metres tall and full of water. The chain, the horns, the timber and the river are what they are.
All are CC0, from https://freesound.org/s/<number>/. Save each one as <number>.mp3, .ogg, .wav or .flac.
Voices: 257358 Kodack, 500555 agaudiodesigns, 398630 AnusProductions, 540500 HelenKiller666, 653581 InMotionAudio, 884342 CAT-FOX_ALEX, 482799 craigsmith
Chain: 199282 qubodup, 455078 audioninja001, 191513 Hitrison, 405417 Mrthenoronha
Horns: 316977 1UpArcade, 420716 tierrafilm, 546528 trezz77, 636075 coalcon, 507472 Danjocross
Iron: 342976 breiti, 445775 DDT197, 841804 OOF9, 161230 lolamadeus, 482209 jakobhandersen, 587443, 723528, 222037 Sailor55
Timber: 397620 laft2k, 506665 Rudmer_Rotteveel, 145721 Rmutt, 31574, 621332 WelvynZPorterSamples
Water: 442773 qubodup, 666549 giwake, 621964 MrPugles, 316744 Bird_man, 342932 ryansitz, 207371
Weight and meat: 504626, 879268 Qvantor, 721601 DasWaff, 622737 RobHorror240, 338116 SpliceSound, 211621 qubodup, 30931 aust_paul, 234236 ProductionNow, 574751 ericnorcross81
"""
import sys
from pathlib import Path

from hauler_sounds import mixed

OUT = Path(__file__).parent.parent / 'src/assets/sounds/captain'


def one_of(*takes): return lambda n, speed, gain, late: (*takes[n % len(takes)], speed, gain, late)


THUD = one_of((504626, .1, 1.1), (879268, 0, .8), (721601, 0, 1.4))
DEEP = one_of((622737, 2.4, 1.8), (622737, 8.9, 1.9), (622737, 15.3, 1.9))
CHAIN = one_of((455078, 6.2, 1.3), (455078, 10.0, 1.5), (455078, 26.5, 1.3), (199282, 6., 1.4), (199282, 21., 1.4), (191513, 27.5, 1.5), (191513, 38.9, 2.0))
CLINK = one_of((455078, 3.3, .55), (405417, .1, .85), (191513, 51.3, .5), (455078, 9.1, .5))
IRON = one_of((342976, 7.3, 1.5), (342976, 49.7, 1.9), (342976, 26.3, 1.4), (342976, 41.1, 1.4), (342976, 21., 1.3))
CLANG = one_of((841804, 0, .8), (445775, 4.5, .9), (445775, 2.6, .8), (482209, 7., .6), (482209, 2.2, .6))
WRECK = one_of((587443, 0, 1.2), (587443, 2.4, 1.4), (587443, 4.6, 1.5), (587443, 7.9, 1.3), (587443, 10.8, 2.5), (723528, .2, 1.6))
CREAK = one_of((31574, 2.1, 2.3), (31574, 41., 1.4), (31574, 46.1, 1.7), (397620, 35.2, 1.1), (397620, 43.2, 1.2), (397620, 55.6, 1.4), (506665, 0, .6))
ROPE = one_of((145721, 29.9, 4.4), (145721, 35.3, 4.), (145721, 52.3, 4.4), (145721, 57.4, 4.))
SNAP = one_of((397620, 0, .55), (397620, 4.4, .4), (397620, 8.8, .5), (397620, 13.2, .5), (397620, 17.3, .7), (397620, 21.6, .4))
SPLASH = one_of((442773, 0, 2.1), (666549, 0, 1.9), (316744, 0, 1.7), (342932, .2, 1.), (342932, 9.1, 1.2), (207371, 19.6, 1.))
TEAR = one_of((234236, 20.8, .9), (234236, 2., .6), (30931, 0, .85), (234236, 56.9, 1.1), (574751, 14.8, .6))
WET = one_of((338116, 20.6, 1.3), (338116, 10.3, .6), (211621, 10.9, .8), (211621, 13.8, .6), (574751, 10.1, .5))
WASH = lambda at, long, speed, gain, late: (621964, at, long, speed, gain, late)
BEACH = lambda at, long, speed, gain, late: (621332, at, long, speed, gain, late)


def dying():
    """Fourteen seconds, as in CAPTAIN_DEATH: the piece tips at 1.5, he slides from 2.3 to 4, they come at 5.1, 6.1, 7 and 8.1."""
    out = [(257358, 27., 1.3, .62, .8, 0), CREAK(0, .6, .9, 1.3), CREAK(1, .5, .8, 2.), CHAIN(5, .7, .8, 2.3), BEACH(4., 1.8, .8, .8, 2.3), CLANG(1, .5, .6, 4.), (398630, 3.2, 1.6, .72, .7, 3.1)]
    for n, at in enumerate((5.1, 6.1, 7.)):
        out += [SPLASH(n, .7, .9, at - .12), TEAR(n, .62, 1, at), WET(n, .7, .8, at + .05), ((257358, 5.35, 1.4, .68, .9, at + .05), (257358, 39.2, 1.5, .7, .9, at + .05), (398630, 18.8, 1.4, .8, 1, at + .05))[n]]
    return out + [SPLASH(0, .5, 1, 8.), TEAR(3, .55, 1, 8.1), WET(0, .5, .9, 8.15), THUD(1, .4, .8, 8.1), WASH(1., 3., .7, .7, 8.4), CHAIN(1, .8, .7, 8.7), (507472, 1.35, 2.6, .55, .35, 8.6)]


# As in hauler_sounds.py. Kind: lowest Hz, how hard it is driven, how much of the deep part goes under the voice and where its treble ends, and takes.
SOUNDS = {
    'captain-roar': (24, 1.8, (.9, 3600), [
        ([(257358, 25.5, 1.4, .55, 1, 0), (398630, 3.3, 2.2, .72, .7, .05)], [WASH(2., 1.6, .7, .22, .1)]), ([(257358, 10.3, 1.1, .5, 1, 0), (540500, .8, 2.4, .6, .7, .05)], [WASH(4., 1.6, .7, .22, .1)]), ([(257358, 39.2, 1.6, .53, 1, 0), (398630, 33., 2.2, .7, .8, 0)], [WASH(6., 1.6, .7, .22, .1)]),
    ]),
    # He breathes through a chest full of river.
    'captain-breath': (26, 1.3, (.9, 2400), [
        ([(500555, 1., 3.6, .56, 1, 0)], [WASH(1., 2.6, .5, .14, .4)]), ([(500555, 7.2, 2.6, .52, 1, 0)], [WASH(3., 2.4, .5, .14, .3)]), ([(653581, 8.8, 2., .5, 1, 0)], [WASH(5., 2.2, .5, .14, .3)]), ([(500555, 28., 2.2, .52, 1, 0)], [WASH(7., 2.2, .5, .14, .3)]), ([(653581, 22.6, 2.4, .5, 1, 0)], [WASH(2.5, 2.4, .5, .14, .3)]),
    ]),
    'captain-grunt': (28, 1.6, (.7, 3800), [([(257358, 18.2, .7, .6, 1, 0), (482799, 19., .9, .56, .5, 0)], []), ([(257358, 20.3, .7, .58, 1, 0), (884342, 0, 1.3, .62, .6, 0)], []), ([(257358, 22.7, .7, .57, 1, 0)], []), ([(884342, .1, 1.2, .56, 1, 0), (482799, 24.3, .7, .58, .5, 0)], [])]),
    'captain-hurt': (30, 1.4, (.6, 3400), [([(482799, 38.4, .5, .6, 1, 0)], []), ([(482799, 16.8, .6, .58, 1, 0)], []), ([(653581, 11.5, .9, .62, 1, 0)], []), ([(653581, 29.1, .9, .6, 1, 0)], [])]),
    'captain-steps': (24, 1.7, None, [([], [THUD(n, .62, 1, 0), DEEP(n, .8, .5, 0), CREAK(n + 3, .8, .16, .05), CLINK(n, .8, .2, .06), (207371, (14.8, 17.1, 21.9, 24.3)[n], .4, .7, .22, .02)]) for n in range(4)]),
    # The chain goes round his head, and then the anchor.
    'captain-chain': (40, 1.4, None, [([], [CHAIN(n, .85, 1, 0), CLINK(n, .8, .5, .3)]) for n in (0, 1, 2, 4)]),
    'captain-swing': (26, 1.9, None, [([], [(191513, 38.9, 1.6, .75, .7, 0), BEACH(8., 1.1, .42, 1, 0), CHAIN(2, .8, .5, .1)]), ([], [(191513, 27.5, 1.4, .7, .7, 0), BEACH(12., 1.1, .4, 1, 0), CHAIN(3, .8, .5, .1)])]),
    'captain-slam': (22, 2.3, None, [([], [THUD(0, .5, 1, 0), DEEP(n, .55, .9, .01), IRON(n, .7, .8, 0), CLANG(n, .5, .6, .01), SNAP(n, .6, 1, .02), SNAP(n + 2, .7, .7, .14), CHAIN(n, .8, .45, .2)]) for n in (0, 1, 2)]),
    'captain-hook': (36, 1.9, None, [([], [CLINK(0, 1, 1, 0), CLANG(1, .8, .7, 0), CHAIN(1, 1.1, .8, .06)]), ([], [CLINK(1, .9, 1, 0), CLANG(3, .8, .7, 0), CHAIN(2, 1.1, .8, .06)])]),
    # Metal boxes of four tonnes: off the stack, on the deck, in the river.
    'crate-pulled': (24, 1.8, None, [([], [(161230, .3, 2.2, .6, 1, 0), WRECK(4, .6, .5, 0), IRON(2, .6, .5, .1)]), ([], [(161230, .9, 2.2, .55, 1, 0), WRECK(3, .55, .5, 0), IRON(4, .6, .5, .1)])]),
    'crate-lands': (20, 2.5, None, [([], [IRON(n, .42, 1, 0), THUD(n, .4, 1, 0), DEEP(n, .5, .8, .01), WRECK(n, .55, .8, .02), SNAP(n, .55, .6, .04), IRON(n + 2, .6, .4, .5)]) for n in (0, 1, 2)]),
    'crate-sinks': (22, 1.9, None, [([], [SPLASH(0, .5, 1, 0), IRON(1, .5, .6, 0), CREAK(0, .5, .5, .5), WASH(2., 2.4, .55, .5, .4)]), ([], [SPLASH(1, .48, 1, 0), IRON(3, .5, .6, 0), CREAK(2, .5, .5, .5), WASH(5., 2.4, .55, .5, .4)])]),
    'crane-turns': (30, 1.7, None, [([], [(222037, 1.8, 2.8, .7, .6, 0), CREAK(0, .55, 1, .1), (161230, .4, 3., .5, .6, .3), CREAK(2, .5, .7, 2.)])]),
    'boat-rams': (20, 2.4, None, [([], [IRON(0, .38, 1, 0), THUD(1, .36, 1, 0), WRECK(5, .5, .9, 0), WRECK(4, .45, .8, .3), SNAP(0, .5, .8, .05), SNAP(3, .5, .7, .3), SPLASH(0, .55, .7, .1), BEACH(1., 4., .7, .7, .2)])]),
    'boat-hauled': (26, 1.8, None, [([], [BEACH(3., 5.4, .75, 1, 0), WRECK(4, .4, .5, .3), CREAK(0, .45, .7, .8), WRECK(3, .4, .5, 2.6), CREAK(1, .45, .7, 3.4), CHAIN(6, .7, .5, 0), CHAIN(5, .7, .5, 2.4), IRON(3, .5, .4, 4.4)])]),
    'boat-lies': (20, 2.3, None, [([], [THUD(2, .36, 1, 0), IRON(1, .4, 1, 0), WRECK(1, .5, .8, .03), WRECK(4, .45, .6, .3), CREAK(1, .5, .6, 1.)])]),
    'captain-scrape': (36, 1.7, None, [([], [WRECK(4, .8, .8, 0), CHAIN(1, .9, .6, 0), (191513, 38.9, 2., .9, .6, .1)]), ([], [WRECK(6 % 5, .7, .8, 0), CHAIN(5, .9, .6, 0), IRON(0, 1.1, .3, .4)])]),
    'captain-crash': (20, 2.4, None, [([], [IRON(2, .4, 1, 0), THUD(1, .42, 1, 0), WET(0, .6, .6, .01), WRECK(2, .55, .7, .03), CHAIN(3, .8, .4, .3)]), ([], [IRON(1, .42, 1, 0), THUD(2, .4, 1, 0), WET(2, .6, .6, .01), WRECK(5, .5, .7, .03), CHAIN(0, .8, .4, .3)])]),
    'captain-dives': (22, 2.1, None, [([], [SPLASH(0, .52, 1, 0), SPLASH(2, .6, .7, .06), WASH(1., 2., .6, .5, .3)]), ([], [SPLASH(1, .5, 1, 0), SPLASH(3, .55, .7, .06), WASH(4., 2., .6, .5, .3)])]),
    'captain-leaps': (22, 2.1, None, [([], [SPLASH(2, .5, 1, 0), WASH(3., 2.2, .7, .6, .05), CHAIN(4, .8, .5, .2)]), ([], [SPLASH(0, .6, 1, 0), WASH(6., 2.2, .7, .6, .05), CHAIN(2, .8, .5, .2)])]),
    'captain-lands': (20, 2.4, None, [([], [THUD(n, .4, 1, 0), DEEP(n, .5, 1, .01), SNAP(n, .5, .9, .02), CREAK(n, .6, .5, .2), CHAIN(n, .8, .5, .1), (207371, 19.7, .8, .6, .5, .02)]) for n in (0, 1)]),
    # The deck: boards that shake, a fluke coming up through them, a piece that groans, a piece that goes, and all of it at once.
    'deck-shakes': (30, 1.6, None, [([], [SNAP(n, .7, 1, 0), CREAK(n, .8, .6, .05), CLINK(n, .7, .4, .15), SNAP(n + 1, .8, .8, .3), SNAP(n + 2, .75, .9, .55)]) for n in (0, 1, 2)]),
    'deck-punched': (22, 2.4, None, [([], [SNAP(n, .5, 1, 0), SNAP(n + 3, .6, .9, .02), THUD(n, .5, 1, 0), IRON(n, .7, .6, .01), SPLASH(n, .8, .5, .05), SNAP(n + 1, .9, .5, .2), SNAP(n + 4, 1, .4, .4)]) for n in (0, 1, 2)]),
    'deck-creaks': (24, 1.6, None, [([], [CREAK(0, .5, 1, 0), ROPE(0, .6, .5, .1), SNAP(2, .6, .5, 1.1)]), ([], [CREAK(1, .42, 1, 0), ROPE(1, .6, .5, .1), SNAP(4, .6, .5, .9)]), ([], [CREAK(2, .45, 1, 0), ROPE(2, .6, .5, .1), SNAP(1, .6, .5, 1.3)])]),
    'deck-tears': (20, 2.3, None, [([], [SNAP(n, .42, 1, 0), SNAP(n + 2, .5, 1, .12), CREAK(n, .45, .9, .1), SNAP(n + 4, .5, .9, .4), THUD(n, .4, .8, .1), SPLASH(n, .5, 1, .8), WASH(2. + n, 2., .6, .5, 1.1)]) for n in (0, 1)]),
    'deck-breaks': (20, 2.4, None, [([], [x for n in range(9) for x in (SNAP(n, .4 + .03 * (n % 4), 1, n * .22), THUD(n, .4, .8, n * .22 + .02))] + [CREAK(0, .4, .9, 0), CREAK(2, .4, .8, 1.), SPLASH(0, .45, 1, .7), SPLASH(1, .5, .9, 1.3), SPLASH(2, .45, .9, 1.9), WRECK(4, .45, .6, .9), WASH(1., 4., .6, .6, 1.4)])]),
    'fuel-burns': (28, 1.8, None, [([], [BEACH(9., 1.6, .5, 1, 0), THUD(2, .5, .6, 0), WASH(1., 1.8, .4, .5, .1)])]),
    # The horn on his shoulder. The first one is longer, and the lamps go with it.
    'captain-horn': (30, 2.2, None, [([], [(420716, .3, 2.6, .72, 1, 0), (546528, .05, 1.8, .6, .7, .02), (636075, .2, 2.4, .7, .6, 0)]), ([], [(636075, .2, 2.6, .74, 1, 0), (420716, 1., 2.4, .7, .7, .01), (546528, .05, 1.8, .57, .7, .02)])]),
    'captain-horn-far': (30, 1.5, None, [([], [(507472, 1.3, 3.4, .8, 1, 0), (316977, .1, 3., .8, .5, 0)])]),
    'lamps-burst': (40, 1.8, None, [([], [(353105, .15, .4, .7, 1, 0), (353105, 1.1, .4, .6, 1, .12), (353105, .15, .4, .55, .9, .3), CLANG(3, 1.1, .5, 0), (353105, 1.1, .4, .8, .8, .45)])]),
    'nets-tear': (30, 1.8, (.6, 3400), [([(257358, 14.9, 1.4, .56, .8, .1)], [ROPE(1, 1.2, .7, 0), TEAR(0, .5, 1, .2), TEAR(1, .55, .9, .5), SNAP(1, 1, .5, .4), CHAIN(0, 1, .5, .5)])]),
    'shell-breaks': (60, 1.6, None, [([], [SNAP(n, 1.5, .8, 0), WET(n + 1, 1.1, .7, 0), (353105, (.15, 1.1)[n % 2], .3, .6, .4, .01)]) for n in range(4)]),
    'orca-lunges': (24, 2.0, None, [([], [SPLASH(0, .7, 1, 0), (540500, .8, 1.8, 1.7, .35, .05), WASH(2., 1.4, .9, .5, .2)])]),
    'orca-killed': (22, 2.2, None, [([], [WET(0, .55, 1, 0), THUD(0, .5, 1, 0), TEAR(2, .6, .9, .02), IRON(0, .8, .5, 0), (540500, 1., 2.2, 2., .4, .05), CHAIN(1, .9, .5, .2)])]),
    'orca-breath': (60, 1.3, None, [([], [WASH(1., .9, 1.4, 1, 0), (207371, 14.8, .8, .8, .5, .1)]), ([], [WASH(5., .8, 1.3, 1, 0), (207371, 17.1, .8, .8, .5, .1)])]),
    'captain-dying': (24, 1.7, None, [([], dying())]),
    'crane-groans': (22, 1.8, None, [([], [(161230, .4, 3.2, .4, 1, 0), CREAK(0, .35, .8, .1), WRECK(3, .4, .5, .3)])]),
    'crane-falls': (18, 2.5, None, [([], [WRECK(4, .4, .8, 0), CREAK(0, .4, .6, 0), IRON(1, .33, 1, 1.3), THUD(1, .33, 1, 1.3), DEEP(0, .45, 1, 1.31), WRECK(5, .42, 1, 1.33), WRECK(2, .45, .8, 1.6), SNAP(0, .45, .9, 1.35), SNAP(2, .5, .8, 1.55), IRON(3, .5, .5, 2.1), SPLASH(0, .5, .8, 1.5), CHAIN(3, .7, .4, 2.2)])]),
}
SHARP = tuple(k for k in SOUNDS if k not in ('captain-chain', 'crate-pulled', 'crane-turns', 'boat-hauled', 'captain-scrape', 'deck-creaks', 'fuel-burns', 'captain-horn', 'captain-horn-far', 'captain-dying', 'crane-groans', 'crane-falls', 'orca-breath', 'nets-tear'))

if __name__ == '__main__':
    mixed(Path(sys.argv[1]), OUT, SOUNDS, SHARP)
