"""Mixes the sounds of The Attendant in src/assets/sounds/attendant out of recordings. Needs numpy and soundfile, not Blender.

    python art/attendant_sounds.py "folder with the recordings"

As a man he shouts and screams as he was recorded. While he grows the same voices get slower and slower, until they are those of something five
metres tall, over what `heave` of boss_sounds.py puts under it. At the end the man is heard again.

All are CC0, from https://freesound.org/s/<number>/. Save each one as <number>.mp3, .ogg, .wav or .flac, with those of art/hauler_sounds.py.
Voices: 557375 ValentinPetiteau, 843333 SPAudiobooks, 528838 and 528839 th3romeo, 884375 riippumattog, 345736 noahpardo, 354182 Jofae, 170454 husky70,
222523 uagadugu, 460036 AlpacaGuy, 219814 saraonsins, 542128 gtrempe, 564253 beavis_and_butthead_fan_2001, 612699 spootyskater, 666618 drdock,
770124 IENBA, 680135 DeqstersLab
Cars and concrete: 237375 squareal, 592388 magnuswaker, 34352 symfonysid, 371539 esmayorga, 843339 loganzsound, 488660 Fission9, 807186 sound368
"""
import sys
from pathlib import Path

from hauler_sounds import CRACK, SQUELCH, TEAR, mixed, pick

OUT = Path(__file__).parent.parent / 'src/assets/sounds/attendant'
BOOM = [(879268, 0, .8), (721601, 0, .64), (622737, 2.4, 1.6), (770586, .95, 1.9)]


def boom(n, speed, gain=1., late=0.):
    return (*BOOM[n % 4], speed, gain, late)


def dying():
    """His muscles run away with him: 3.2 seconds of blows, tearing and one last roar, which goes up until it is a man's scream."""
    out = [(884375, .2, 1.2, .62, .8, 0), boom(0, .5, .9, .3), boom(1, .55, .8, .84), (843333, .75, 1.6, .55, 1, 1.3), (170454, 10.4, 1.4, .55, .8, 1.35), (354182, 0, 2.2, .7, .6, 1.4), (542128, 3.2, 2.0, .8, .75, 2.3)]
    for n in range(9):
        late = .2 + n * .33
        out += [pick(TEAR, n, .4, late), pick(CRACK, n * 5 + 1, .55, late + .05), pick(SQUELCH, n, .4, late + .08)]
    return out


def torn():
    """Four seconds from the moment his chest opens: it bursts, the man in it screams, slides out, gasps, and gives up."""
    out = [boom(0, .42), boom(1, .5, .8), (211621, 11.0, 1.2, .7, 1, .01), (338116, 20.4, 1.8, .7, .9, .08), (30931, 0, .85, .6, 1, 0), (354182, 0, 1.6, .6, .9, 0)]
    out += [x for n in range(6) for x in (pick(CRACK, n * 5, .7, .02 + n * .07), pick(TEAR, n, .6, .03 + n * .09))]
    return out + [(542128, 14.4, 1.5, 1.0, .55, .3), (338116, 10.3, 1.6, .75, .7, .75), (338116, 30.7, .8, .6, .6, 1.3), (612699, 5.2, 1.7, 1.05, .45, 1.55), (612699, 11.4, 1.6, .95, .4, 2.6)]


# Kind: lowest Hz, how hard it is driven, how much of the deep part goes under the voice and where the treble ends, or None for a man's own voice, and
# takes. A take is made of a voice and of what is laid over it: recording, seconds into it, seconds taken, speed, loudness, seconds until it starts.
SOUNDS = {
    'attendant-hey': (90, 1.2, None, [([(557375, 1.2, .85, 1.04, 1, 0), (557375, 3.95, .9, 1.08, .9, .75)], [])]),
    'attendant-bitten': (70, 1.4, None, [([(460036, .45, 1.5, .86, 1, .05), (564253, .7, .9, 1, .7, .75)], [(234236, 21.3, .5, 1, .5, 0), (338116, 10.3, 1.0, 1, .45, .08), (211621, 14.0, .8, 1.1, .4, .5)])]),
    'attendant-shove': (70, 1.4, None, [([(680135, .75, .5, .95, 1, 0), (770124, 0, .35, 1, .6, .02)], [(879268, 0, .5, 1.1, .5, .1)])]),
    'attendant-skull': (36, 1.8, None, [([], [pick(CRACK, 1, 1, 0, 1.0), pick(CRACK, 5, .8, .02, .9), (879268, 0, .7, .85, .9, 0), (338116, 20.5, .8, .95, .7, .03)])]),
    'attendant-knees': (60, 1.4, None, [([(564253, 3.4, 1.2, .92, 1, .05), (564253, 10.3, 1.2, .85, .5, .75)], [(879268, 0, .7, .8, .5, 0)])]),
    # One fit of growing. The game plays each deeper than the one before.
    'attendant-grow': (28, 1.9, (.7, 5000), [
        ([(542128, 3.6, 1.0, .85, 1, 0), (843333, .8, .9, .72, .8, .05)], [x for n in range(6) for x in (pick(TEAR, n, .7, n * .07), pick(CRACK, n * 5, .9, .02 + n * .08), pick(SQUELCH, n, .5, .05 + n * .09))] + [boom(0, .6, .6)]),
        ([(219814, 0, 1.2, .72, 1, 0), (884375, .25, 1.0, .7, .8, .05)], [x for n in range(1, 7) for x in (pick(TEAR, n, .7, n * .06), pick(CRACK, n * 5, .9, n * .08), pick(SQUELCH, n, .5, n * .09))] + [boom(1, .7, .6)]),
    ]),
    'attendant-roar': (26, 1.9, (1.1, 3800), [
        ([(843333, .75, 1.6, .50, 1, 0), (345736, 1.5, 2.6, .8, .7, 0), (354182, 0, 2.4, .62, .8, .1)], []),
        ([(843333, 4.25, 1.3, .46, 1, 0), (170454, 10.4, 1.5, .5, .9, 0), (222523, .3, 2.6, .8, .6, .1)], []),
        ([(884375, .2, 2.2, .52, 1, 0), (354182, 0, 2.2, .55, .9, .05), (345736, 1.5, 2.8, .72, .6, 0)], []),
    ]),
    # What he does all the while: breath through a chest as wide as a car.
    'attendant-breath': (26, 1.4, (1.1, 2600), [
        ([(222523, .2, 2.0, .62, 1, 0)], []), ([(222523, 3.7, 1.2, .55, 1, 0), (666618, 1.0, 1.4, .5, .5, .2)], []), ([(170454, .8, 1.9, .6, 1, 0)], []), ([(170454, 4.6, 2.0, .55, 1, 0)], []), ([(666618, 5.2, 1.6, .5, 1, 0), (222523, 1.5, 1.4, .55, .7, .2)], []),
    ]),
    'attendant-grunt': (34, 1.6, (.9, 4200), [
        ([(770124, 0, .4, .55, 1, 0), (528838, .1, .8, .62, .7, 0)], []), ([(770124, 1.95, .45, .5, 1, 0), (170454, 3.9, .7, .6, .6, 0)], []), ([(770124, 3.9, .5, .52, 1, 0)], []), ([(770124, 4.95, .4, .5, 1, 0), (222523, 3.8, .6, .6, .6, 0)], []),
    ]),
    'attendant-swing': (30, 1.8, (.9, 4500), [
        ([(528839, .1, 1.4, .60, 1, 0), (354182, 0, .9, .75, .6, 0)], []), ([(528838, .1, 1.3, .56, 1, 0), (170454, 10.6, .8, .6, .7, 0)], []), ([(843333, 4.3, .9, .56, 1, 0)], []),
    ]),
    # He strains under it, and its metal gives.
    'attendant-lift': (30, 1.6, (.9, 4200), [
        ([(680135, .75, .6, .52, 1, 0), (564253, 3.4, 1.0, .6, .8, .3)], [(34352, 4.1, 1.1, .8, .7, .3), (371539, 4.2, 1.6, .8, .45, .4)]),
        ([(680135, 2.75, .6, .5, 1, 0), (564253, 10.3, 1.0, .56, .8, .3)], [(34352, 11.7, 1.0, .8, .7, .3), (371539, 12.6, 1.4, .8, .45, .4)]),
    ]),
    'attendant-car': (30, 1.9, None, [
        ([], [(592388, 0, 2.4, .82, 1, 0), (237375, 0, 1.6, .85, .8, 0), boom(0, .6, .9), (34352, 6.9, .8, .85, .5, .15)]),
        ([], [(237375, 0, 2.8, .78, 1, 0), (592388, .05, 2.2, .9, .8, .02), boom(1, .7, .9), (34352, 8.5, 1.4, .8, .5, .2)]),
    ]),
    'attendant-crush': (30, 1.9, None, [([], [boom(0, .5), (34352, 16.0, 1.3, .7, 1, 0), (237375, .1, 1.4, .7, .8, .02), (371539, 9.4, 1.6, .7, .5, .2)])]),
    'attendant-step': (24, 1.7, None, [([], [boom(1, .70), boom(0, .52, .9)]), ([], [boom(2, .78), boom(0, .48, .9, .01)]), ([], [boom(3, .74), boom(0, .55, .8)]), ([], [(622737, 5.2, 1.5, .72, 1, 0), boom(1, .62, .8)])]),
    # Both fists into the floor.
    'attendant-fists': (22, 2.3, None, [
        ([], [boom(0, .45), boom(1, .5), (843339, 3.0, 1.0, .75, .9, .01), (488660, 1.5, .6, .8, .4, .15)]), ([], [boom(0, .42), boom(2, .6), (843339, 6.0, 1.0, .7, .9, .01), (488660, 4.0, .7, .8, .4, .15)]),
    ]),
    # All of him from eleven metres up. The concrete breaks.
    'attendant-land': (18, 2.9, None, [
        ([], [boom(0, .36), boom(1, .38, 1, .01), boom(2, .45, .9, .03), boom(3, .42, .8, .15), (843339, 6.0, 1.1, .6, 1, .01), (843339, 3.0, 1.1, .55, .8, .09), (488660, 1.5, 2.6, .85, .5, .25), (488660, 4.0, 1.6, .8, .4, .7)]),
    ]),
    'attendant-roll': (24, 1.8, None, [
        ([], [(807186, 0, .75, .62, 1, 0), boom(0, .5, .8), boom(1, .6, .5, .02)]), ([], [(807186, .05, .7, .55, 1, 0), boom(0, .55, .8, .02), (488660, 1.5, .5, .8, .3, .05)]),
    ]),
    'attendant-bounce': (20, 2.5, None, [([], [boom(0, .4), boom(2, .5, .9), (843339, 3.0, 1.0, .65, 1, 0), (237375, 0, .6, .6, .4, 0), (488660, 1.5, 1.2, .8, .4, .2)])]),
    # Hands and shoes on the outside of a wall.
    'attendant-climb': (80, 1.2, None, [([], [(488660, 2.4, 1.0, 1.1, .5, .1), (211621, 14.0, .4, 1.3, .5, 0), (211621, 14.1, .4, 1.4, .5, .3)]), ([], [(488660, 4.0, 1.2, 1.15, .5, .1), (211621, 11.0, .35, 1.4, .5, 0), (211621, 14.2, .4, 1.3, .5, .4)])]),
    'attendant-dying': (26, 1.8, (.8, 4200), [([(222523, .2, 2.0, .6, .5, 0)], dying())]),
    'attendant-fall': (20, 2.4, (.9, 2600), [([(666618, 5.2, 1.6, .55, .7, .2)], [boom(0, .40), boom(1, .45), boom(2, .5, .8, .16)])]),
    'attendant-torn': (26, 1.9, None, [([], torn())]),
}
SHARP = ('attendant-skull', 'attendant-car', 'attendant-crush', 'attendant-step', 'attendant-fists', 'attendant-land', 'attendant-roll', 'attendant-bounce', 'attendant-fall', 'attendant-torn')

if __name__ == '__main__':
    mixed(Path(sys.argv[1]), OUT, SOUNDS, SHARP)
