"""Mixes the sounds of the Rat King, and of what the player does in its chamber, in src/assets/sounds/ratking. Needs numpy and soundfile, not Blender.

    python art/ratking_sounds.py "folder with the recordings"

Its voice is a choir: rats at every speed, from as recorded down to a third, over screams slowed down until they are those of something as big as a
truck, and what `heave` of boss_sounds.py puts under it. Every blow has the deep booms of the other bosses, and the rumble of water under it.

All are CC0, from https://freesound.org/s/<number>/. Save each one as <number>.mp3, .ogg, .wav or .flac, with those of art/hauler_sounds.py,
art/attendant_sounds.py and art/sewer_creature_sounds.py.
Water: 316744 Bird_man, 161717 PPWEISS, 621964 MrPugles, 381418 clif_creates, 342932 ryansitz, 563555 paulprit, 336470 csaszi, 875004 (sewage bubbles)
Stone and metal: 810962 Logicogonist, 462162 Briarheart02, 521956 Kastenfrosch, 269693 jaimage, 767343 DeqstersLab, 177194 barkenov
"""
import sys
from pathlib import Path

from attendant_sounds import boom
from hauler_sounds import CRACK, SQUELCH, TEAR, mixed, pick

OUT = Path(__file__).parent.parent / 'src/assets/sounds/ratking'

# Squeals of rats: recording, seconds into it, seconds taken.
SQUEALS = [(463789, 1.75, 1.2), (463789, 10.2, .9), (463789, 19.0, .8), (463789, 20.4, 1.7), (217767, 5.7, 1.2), (217767, 10.8, .9), (217767, 6.2, .3), (288941, .1, .9), (260640, .4, .7), (260640, 11.6, .7),
           (260640, 23.4, .8), (536753, 0, .9), (728086, 6.0, 1.0), (134791, 4.4, .8), (134791, 2.95, .4), (841571, .1, 1.3)]


def choir(n, long, speed, gain=1., late=0., many=9):
    """`many` rats at once, spread over `long` seconds, each at a speed of its own."""
    out = []
    for i in range(many):
        r, at, takes = SQUEALS[(n * 5 + i * 7) % len(SQUEALS)]
        out.append((r, at, takes, speed * (.7 + .13 * ((i * 5 + n) % 6)), gain * (.55 + .09 * ((i * 3) % 6)), late + long * i / many))
    return out


def deep(n, long, speed, gain, late=0.):
    """The rumble of water in a tunnel, which is felt more than it is heard."""
    return (336470, 3 + n * 7.3, long, speed, gain, late)


def splash(n, speed, gain, late=0.):
    return ((316744, 0, 1.5, speed, gain, late), (161717, 1.0, 2.2, speed, gain, late), (161717, 5.8, 2.6, speed, gain, late))[n % 3]


def bubbles(n, gain, late=0., speed=.7):
    return (875004, (0, 3.2, 4.4, 7.2, 8.4, 14.0)[n % 6], .7, speed, gain, late)


def scream(n, long, speed, gain=1., late=0.):
    return ((391552, .1, 2.4, speed, gain, late), (391552, 60.2, 2.4, speed, gain, late), (340272, 20.2, 1.9, speed, gain, late), (340272, 32.4, 1.9, speed, gain, late), (391552, 10.5, 1.9, speed, gain, late))[n % 5]


# Kind: lowest Hz, how hard it is driven, the deep part, and takes, see hauler_sounds.py.
SOUNDS = {
    # ---- how it comes
    # Claws of hundreds in a pipe, nearer and nearer.
    'ratking-patter': (60, 1.3, None, [([], [*choir(0, 2.4, .8, .7, .2, 14), (634746, 5, 3.0, .7, .9, 0), (634746, 28, 3.0, .55, .9, .3), deep(0, 3.2, .8, .8, .2)])]),
    'ratking-knot': (28, 1.5, None, [([], [(435896, 2.0, 1.8, .55, 1, 0), (435896, 11.0, 1.8, .5, 1, .3), *[pick(SQUELCH, i, .8, i * .22) for i in range(6)], *[pick(CRACK, i, .4, .15 + i * .24) for i in range(5)], *choir(3, 1.4, .6, .4, 0, 8), deep(1, 2.2, .7, .9)])]),
    # Every mouth at once.
    'ratking-scream': (24, 1.9, (.9, 7000), [
        ([scream(0, 2.4, .44), scream(3, 1.9, .5, .8, .05), *choir(1, .7, .55, .9, 0, 14)], [boom(0, .4, .9), deep(2, 3.4, .6, 1), *choir(2, 1.6, 1., .35, .1, 12)]),
        ([scream(1, 2.4, .42), scream(2, 1.9, .47, .9, .03), *choir(4, .7, .5, .9, 0, 14)], [boom(1, .42, .9), deep(3, 3.4, .6, 1), *choir(6, 1.6, 1., .35, .1, 12)]),
    ]),
    # What it does all the while: a hundred throats that breathe and quarrel.
    'ratking-breath': (26, 1.3, (.9, 4200), [
        ([*choir(n, 2.0, .42, .7, 0, 8), (500555, (1.0, 7.2, 28.0)[n], 2.4, .5, 1, 0)], [(435896, 5 + n * 6, 1.8, .6, .35, .3), deep(n, 2.6, .6, .5)]) for n in range(3)]),
    'ratking-hurt': (34, 1.5, (.5, 6500), [([*choir(n * 3, .18, .62, 1, 0, 6)], [pick(SQUELCH, n, .35, .02, 1.1)]) for n in range(4)]),
    'ratking-snarl': (28, 1.6, (.8, 6000), [([*choir(n * 2 + 1, .5, .5, 1, 0, 9), scream(n + 2, 1.9, .5, .5, 0)], [deep(n + 2, 1.4, .7, .6)]) for n in range(3)]),
    # ---- the wet floor
    # Tons of rats turning over and over. Runs into itself.
    'ratking-roll': (22, 1.8, None, [([], [deep(n + 4, 1.9, .8, 1), (34352, 6.9, .8, .5, .4, 0), *[boom(i + n, .55, .45, i * .24) for i in range(6)], *[pick(SQUELCH, i + n, .4, .1 + i * .24) for i in range(6)], *choir(n, 1.3, .7, .35, 0, 9)]) for n in range(2)]),
    'ratking-wall': (18, 2.5, None, [([], [boom(n, .38, 1.2), boom(n + 1, .45, 1, .02), (810962, (3.0, 11.4)[n], 2.6, .75, .7, .05), pick(SQUELCH, n, 1, .02, .7), pick(CRACK, n + 1, .8, .01), pick(CRACK, n + 3, .7, .07), *choir(n, .25, .7, .5, .04, 7), deep(n, 1.6, .6, .8)]) for n in range(2)]),
    'ratking-whip': (30, 1.9, None, [([], [(651505, 0, .25, .55, 1, .02), (651505, 3.2, .3, .5, 1, .12), (651505, 2.0, .25, .55, .9, .22), (351373, 0, .33, .32, 1, 0), (351373, 0, .33, .28, .9, .15), boom(n, .55, .6, .05), *choir(n, .3, .6, .4, 0, 6)]) for n in range(2)]),
    # It crams itself into a pipe, and then the walls rattle with it.
    'ratking-pour': (30, 1.6, None, [([], [(435896, 2.0, 1.8, .6, 1, 0), *[pick(SQUELCH, i, .7, i * .24) for i in range(6)], *choir(5, 1.4, .7, .7, 0, 12), (634746, 5, 2.4, .6, .8, 0), deep(5, 2.0, .7, .7)])]),
    'ratking-walls': (24, 1.6, None, [([], [*[boom(i + n, .7, .5, .05 + i * .19 + .05 * (i % 2)) for i in range(7)], *[(767343, .4 + i * .9, .3, .5, .6, .02 + i * .21) for i in range(6)], (634746, 22, 2.4, .5, .9, 0), *choir(n, 1.3, .55, .25, .1, 6), deep(n + 5, 2.0, .7, .7)]) for n in range(2)]),
    'ratking-drips': (60, 1.2, None, [([], [bubbles(0, 1), bubbles(3, .9, .3), bubbles(5, 1, .55), (621964, 1, 1.2, .8, .8, 0), (435896, 24.0, 1.0, .7, .5, .1)])]),
    'ratking-bursts': (20, 2.4, (.8, 7000), [([scream(n, 2, .5), *choir(n, .4, .6, .9, 0, 10)], [boom(n, .4, 1.2), boom(n + 1, .5, 1, .02), splash(n, .6, .9, .02), pick(SQUELCH, n, .9, .03, .8), (810962, 11.4, 1.2, .8, .5, .05), deep(n, 1.6, .6, .8)]) for n in range(2)]),
    'ratking-climb': (40, 1.4, None, [([], [*[(767343, 1 + i * .7, .25, .55, .4, i * .15) for i in range(9)], *[(462162, 1.1, .5, .7, .5, .1 + i * .3) for i in range(5)], (634746, 3, 2.6, .5, .8, 0), *choir(7, 1.5, .55, .4, 0, 8), deep(6, 2.0, .7, .5)])]),
    'ratking-rubble': (50, 1.5, None, [([], [(462162, 1.0, 1.2, .8, 1, 0), (521956, 0, 2, .7, .6, .1), boom(n, .9, .3, .02)]) for n in range(2)]),
    'ratking-lands': (16, 2.7, None, [([], [boom(n, .32, 1.3), boom(n + 1, .36, 1.1, .01), boom(n + 2, .45, .9, .05), (810962, (3.0, 20.6)[n], 3.4, .7, .7, .05), splash(n, .5, .9, .03), pick(SQUELCH, n, 1, .02, .6), pick(CRACK, n, .7, .03), *choir(n + 3, .4, .6, .5, .06, 9), deep(n + 6, 2.6, .5, 1)]) for n in range(2)]),
    'ratking-rip': (34, 1.9, None, [([], [pick(TEAR, n, 1, 0), pick(TEAR, n + 2, .8, .1), pick(SQUELCH, n, .8, .08), pick(CRACK, n, .6, .06), *choir(n * 4, .5, .8, .9, .08, 4)]) for n in range(2)]),
    'ratking-throw': (60, 1.4, None, [([], [(351373, 0, .33, .5, 1, 0), (217767, 5.7, 1.2, .75, .9, .02), (288941, .1, 1.3, .7, .7, .1)]), ([], [(351373, 0, .33, .45, 1, 0), (463789, 20.4, 1.7, .8, .9, .02), (260640, 11.6, .7, .8, .7, .1)])]),
    'ratking-splat': (28, 2.0, None, [([], [boom(n, .7, .8), (211621, (11.0, 13.9, 14.0)[n], .9, .85, 1, .01), pick(SQUELCH, n, .9, .02), pick(CRACK, n, .6, .01), (435896, 5 + n * 5, .8, .8, .5, .1)]) for n in range(3)]),
    'ratking-tail': (34, 1.8, None, [([], [(351373, 0, .33, .35, 1, 0), (651505, 1.0, .25, .6, .9, .1), (435896, 17.0, .8, .9, .7, 0), *choir(n, .2, .6, .4, 0, 4)]) for n in range(2)]),
    # It tightens, and drags.
    'ratking-reel': (30, 1.5, None, [([], [(435896, 24.0, 1.8, .6, 1, 0), (435896, 2.0, 1.6, .5, .8, .4), (574751, .8, .7, .5, .6, .1), (574751, 2.0, .7, .5, .6, .8), pick(CRACK, 1, .35, .5), deep(7, 1.8, .7, .5)])]),
    'ratking-snap': (34, 2.0, (.5, 7000), [([*choir(2, .3, .6, 1, .05, 9)], [pick(TEAR, 0, 1, 0), pick(CRACK, 2, .9, 0), (651505, 0, .25, .6, .9, .02), pick(SQUELCH, 1, .8, .04)])]),
    'ratking-bite': (26, 2.0, (.7, 7000), [([*choir(n, .2, .55, 1, 0, 8)], [pick(CRACK, n, 1, .02, .8), pick(CRACK, n + 2, .8, .1, .8), pick(SQUELCH, n, .9, .05, .8), boom(n, .6, .6)]) for n in range(2)]),
    # ---- the water comes
    'ratking-grate': (22, 2.2, None, [([], [(177194, .2, 1.8, .55, 1, 0), (177194, .5, 1.4, .4, .9, .1), (269693, 1.6, .8, .5, 1, .35), (269693, 6.0, .7, .45, .9, .5), boom(0, .45, 1, .3), boom(1, .5, .8, .4), (237375, 0, 1.2, .6, .5, .3), deep(0, 2.6, .5, .9, .2)])]),
    'ratking-flood': (22, 1.7, None, [([], [(161717, .8, 5.5, .55, 1, 0), (381418, 4, 6, .8, .9, 0), (801042, 22, 5, .6, .5, .2), deep(3, 4, .45, 1.1, 0), boom(0, .35, .7), bubbles(1, .5, .6, .5), bubbles(4, .5, 1.8, .5)])]),
    'ratking-drain': (26, 1.6, None, [([], [(621964, 0, 6.5, 1.1, 1, 0), (381418, 20, 4.2, .7, .8, 0), (161717, 9, 2.8, .5, .5, 0), *[bubbles(i, .8, 3.5 + i * .55, .5) for i in range(5)], deep(5, 3, .5, .7)])]),
    'ratking-split': (22, 2.1, (.8, 7000), [([scream(1, 2.4, .5), *choir(4, .8, .6, .9, 0, 12)], [*[pick(TEAR, i, .8, i * .16) for i in range(6)], *[pick(CRACK, i, .7, .05 + i * .16) for i in range(6)], *[pick(SQUELCH, i, .7, .1 + i * .2) for i in range(5)], boom(0, .45, .9), deep(4, 2.0, .6, .8)])]),
    'ratking-stream': (40, 1.6, None, [([], [*choir(n * 3, 1.3, .85, .9, 0, 16), (563555, 10 + n * 6, 1.8, .9, 1, 0), (634746, 5, 2.0, .7, .7, 0), deep(n, 1.8, .8, .6)]) for n in range(2)]),
    'ratking-joins': (24, 1.8, (.7, 6500), [([*choir(6, 1.0, .5, 1, 0, 12), scream(4, 2, .46, .7, .7)], [(435896, 11.0, 1.8, .5, 1, 0), *[pick(SQUELCH, i, .8, i * .2) for i in range(6)], deep(2, 2.6, .55, .9)])]),
    'ratking-swim': (26, 1.4, None, [([], [(563555, 18 + n * 9, 2.0, .6, 1, 0), deep(n + 1, 2.0, .6, .9), bubbles(n, .4, .3, .5)]) for n in range(2)]),
    'ratking-splash': (26, 1.8, None, [([], [splash(n, .65, 1), splash(n + 1, .5, .8, .04), boom(n, .6, .5, .01), deep(n, 1.2, .7, .5)]) for n in range(3)]),
    'ratking-slab': (16, 2.7, None, [([], [boom(n, .32, 1.3), boom(n + 1, .4, 1.1, .02), (810962, (11.4, 3.0)[n], 4.0, .8, 1, .02), (462162, 1.0, 1.4, .6, .8, .1), (521956, 0, 2, .6, .7, .6), splash(n, .5, .9, .08), pick(CRACK, n, .6, .02), deep(n + 3, 3.0, .5, 1)]) for n in range(2)]),
    'ratking-slam': (22, 2.3, None, [([], [boom(n, .5, 1.1), (651505, (0, 3.2, 2.0)[n], .3, .5, 1, 0), splash(n, .8, .7, .02), (462162, 1.0, .7, .9, .4, .04), pick(SQUELCH, n, .6, .02)]) for n in range(3)]),
    'ratking-breach': (18, 2.3, (.8, 7000), [([scream(2, 2, .46), *choir(1, .5, .58, .9, 0, 11)], [splash(1, .45, 1.2), splash(2, .5, 1, .05), boom(0, .4, 1), deep(6, 2.6, .5, 1)])]),
    'ratking-current': (60, 1.6, None, [([], [*choir(8, .5, .75, .5, .05, 8), (380769, 0, 1.0, .9, .8, 0), splash(0, 1.0, .4)])]),
    # ---- how it goes
    # The water begins to turn, round and round into a hole. Runs into itself, louder as it grows.
    'ratking-whirl': (20, 1.8, None, [([], [(161717, 3.0 + n * 3, 2.6, .6, .8, 0), (381418, 10 + n * 9, 3.4, .75, .9, 0), (621964, 2 + n * 3, 3.2, .7, .9, .1), deep(n + 2, 2.4, .5, 1.3), *[bubbles(i + n, .5, .4 + i * .8, .45) for i in range(5)]]) for n in range(2)]),
    # It digs in with everything it has.
    'ratking-grips': (26, 1.7, (.8, 6500), [([*choir(2, 1.0, .55, .9, 0, 12), scream(3, 1.9, .45, .6, .1)], [(177194, .3, 1.4, .5, .5, .1), (574751, .8, .7, .45, .8, .3), (574751, 2.0, .7, .45, .8, .8), *[pick(CRACK, i, .5, .3 + i * .22) for i in range(6)], deep(4, 1.8, .6, .8)])]),
    # One tail after another gives, and the water has it.
    'ratking-pulled': (22, 2.2, (.8, 7000), [([scream(0, 2.4, .42), *choir(5, .7, .62, .9, .1, 14)], [*[pick(TEAR, i, .8, i * .09) for i in range(8)], *[pick(CRACK, i, .7, .03 + i * .09) for i in range(6)], (651505, 0, .25, .55, .8, .05), (651505, 3.2, .3, .5, .8, .3), boom(1, .38, 1, .1), splash(1, .5, 1.1, .3), splash(2, .45, 1, .5), deep(1, 2.2, .5, .9)])]),
    # Seventy rats that drown, on their way round.
    'ratking-swirl': (40, 1.6, (.6, 6500), [([*choir(n * 3 + 1, 2.2, .62, .9, 0, 20), scream(n, 2, .46, .5, .3)], [(563555, 16 + n * 11, 2.4, .8, .8, 0), splash(n, .8, .5, .4), splash(n + 1, .7, .5, 1.3), *[pick(SQUELCH, i, .35, .3 + i * .5) for i in range(5)]]) for n in range(3)]),
    # Wrung out like a rag over the hole.
    'ratking-sinks': (22, 2.0, (.9, 6500), [([scream(2, 1.9, .4), scream(3, 1.9, .36, .9, .2), *choir(4, 1.2, .5, .9, 0, 14)], [*[pick(CRACK, i, .7, .1 + i * .13) for i in range(12)], *[pick(TEAR, i, .6, .15 + i * .2) for i in range(8)], (435896, 2.0, 1.8, .5, 1, 0), (435896, 11.0, 1.8, .45, 1, .5), *[bubbles(i, .7, .5 + i * .3, .5 - i * .03) for i in range(6)], deep(6, 2.0, .5, 1)])]),
    # The hole swallows, and belches.
    'ratking-gone': (16, 2.6, None, [([], [boom(0, .3, 1.3), boom(1, .36, 1.1, .03), (211621, 11.0, 1.2, .45, 1, .02), *[bubbles(i, 1.1, .05 + i * .17, .36 + i * .02) for i in range(7)], splash(0, .4, 1, .05), (435896, 24.0, 1.2, .4, .9, 0), (500555, 34.4, 1.6, .34, .7, .9), deep(3, 2.2, .45, 1.2)])]),
    'ratking-ladder': (36, 2.0, None, [([], [(177194, .2, 1.8, .8, .5, 0), (269693, 1.6, 1.0, .8, 1, .8), (269693, 6.0, 1.0, .7, .9, 1.05), (269693, .2, .8, .75, .8, 1.35), boom(0, .7, .8, .82), (767343, 2, .4, .8, .4, 1.6)])]),
    # ---- the player
    'player-leap': (70, 1.3, None, [([], [(351373, 0, .33, .75, 1, 0), (166150, .1, .4, 1., .3, 0)])]),
    'player-lands': (45, 1.6, None, [([], [(371539, 4.2, .4, 1., 1, 0), boom(2, 1.1, .6), (342932, 11.0, .5, 1.1, .4, .02)])]),
    'player-wade': (70, 1.2, None, [([], [(342932, at, .75, .95, 1, 0)]) for at in (.2, 4.75, 7.2, 12.4)]),
    'player-climb': (60, 1.3, None, [([], [(767343, .3, 3.4, 1.05, 1, 0)])]),
}
SHARP = {'ratking-wall', 'ratking-lands', 'ratking-slab', 'ratking-slam', 'ratking-gone', 'ratking-splat', 'ratking-bursts', 'ratking-splash', 'ratking-bite', 'ratking-snap', 'player-lands'}

if __name__ == '__main__':
    mixed(Path(sys.argv[1]), OUT, SOUNDS, SHARP)
