"""Mixes the sounds of The Long Hauler in src/assets/sounds/hauler out of recordings. Needs numpy and soundfile, not Blender.

    python art/hauler_sounds.py "folder with the recordings"

His voice is that of men, slowed down until they are more than four metres tall, over what `heave` of boss_sounds.py puts under it.

All are CC0, from https://freesound.org/s/<number>/. Save each one as <number>.mp3, .ogg, .wav or .flac.
Voices: 257358 Kodack, 500555 agaudiodesigns, 398630 AnusProductions, 540500 HelenKiller666, 267240 zerokingfull, 884342 CAT-FOX_ALEX, 653581 InMotionAudio, 482799 and 481737 craigsmith
Meat and bone: 30931 aust_paul, 234236 ProductionNow, 704771 Err0rC0de, 757507 greenlinker, 144159 cinevid, 474001 Gammelsmurfen778, 574751 ericnorcross81, 554597 EricsSoundschmiede, 338116 SpliceSound, 211621 qubodup
Weight: 879268 Qvantor, 721601 DasWaff, 770586 The_Mind_of_Sound_Official, 622737 RobHorror240
"""
import sys
from pathlib import Path

import numpy as np
from boss_sounds import heave, slowed
from cutting import RATE, filtered, load, save

OUT = Path(__file__).parent.parent / 'src/assets/sounds/hauler'

TEAR = [(234236, 21.3, .7, .75), (234236, 2.1, .7, .7), (757507, 3.6, .5, .7), (234236, 24.6, .8, .75), (757507, 9.0, .5, .65), (234236, 7.0, .8, .7)]
CRACK = [(474001, 6.45, .4, .8), (474001, 11.45, .4, .75), (474001, 13.7, .4, .8), (474001, 4.2, .4, .8), (474001, 9.65, .5, .75), (144159, .1, .6, .8)]
SQUELCH = [(338116, 10.3, 1.0, .7), (338116, 20.5, 1.0, .75), (211621, 14.0, .9, .7), (338116, 30.7, .8, .7)]


def pick(of, n, gain, late, speed=1.):
    a = of[n % len(of)]
    return (a[0], a[1], a[2], a[3] * speed, gain, late)


def dying():
    """Seven seconds that go with his death: knees, limbs breaking out of him faster and faster, and the end of his voice."""
    out = [(257358, 27.0, 1.3, .62, .9, 0), (482799, 19.0, 1.0, .6, .5, .2), (879268, 0, .8, .5, .8, 1.15), (721601, 0, 1.4, .6, .6, 1.17),
           (398630, 3.2, 3.6, .8, .9, 1.45), (257358, 41.4, 1.6, .55, .9, 2.4), (540500, .4, 2.6, .62, .9, 3.2), (257358, 45.0 - 2.9, 1.6, .5, 0, 4.2)]
    late, n = .9, 0
    while late < 5.0:
        out += [pick(TEAR, n, .55, late), pick(CRACK, n * 5 + 1, .75, late + .03), pick(SQUELCH, n, .5, late + .06)]
        late += .42 - .3 * min(1, (late - .9) / 3.4)
        n += 1
    return [a for a in out if a[4] > 0]


# Kind: lowest Hz, how hard it is driven, how much of the deep part goes under the voice, where the treble ends, and takes. A take is made of a voice
# and of what is laid over it: recording, seconds into it, seconds taken, speed, loudness, seconds until it starts.
SOUNDS = {
    'hauler-roar': (30, 1.6, (.8, 4200), [
        ([(257358, .55, 1.6, .60, 1, 0), (398630, 3.3, 2.6, .85, .8, .05), (540500, .2, 2.6, .7, .5, .2)], []),
        ([(257358, 5.35, 1.7, .57, 1, 0), (540500, .8, 2.8, .66, .8, .05), (398630, 18.8, 2.4, .8, .6, .1)], []),
        ([(257358, 39.2, 1.8, .56, 1, 0), (398630, 33.0, 2.8, .82, .9, 0), (267240, .55, 2.4, .7, .6, .1)], []),
    ]),
    # What he does all the while: long wet breaths and moans.
    'hauler-groan': (28, 1.3, (.9, 3000), [
        ([(500555, 1.0, 3.8, .62, 1, 0)], []), ([(500555, 7.2, 2.6, .58, 1, 0)], []), ([(500555, 34.4, 1.6, .55, 1, 0), (653581, 0, 1.4, .6, .5, .3)], []),
        ([(653581, 8.8, 2.0, .55, 1, 0), (500555, 21.6, 2.2, .55, .7, .2)], []), ([(500555, 28.0, 2.0, .57, 1, 0)], []),
    ]),
    'hauler-swing': (34, 1.6, (.7, 4500), [
        ([(257358, 13.4, 1.6, .74, 1, 0), (482799, 18.9, .9, .6, .5, 0)], []), ([(257358, 16.8, .8, .66, 1, 0), (884342, 0, 1.3, .7, .7, 0)], []), ([(257358, 24.9, .8, .64, 1, 0), (884342, .1, 1.2, .62, .6, 0)], []),
    ]),
    # He strains, sinews give, and it comes off: at .72 seconds.
    'hauler-strain': (34, 1.4, (.6, 4500), [
        ([(482799, 19.0, .55, .66, 1, 0), (481737, 5.7, .4, .62, .7, .05)], [(234236, 25.8, .8, .8, .5, .15), (574751, .8, .7, .6, .4, .3)]),
        ([(482799, 24.2, .5, .62, 1, 0), (482799, 38.0, .4, .6, .8, .1)], [(234236, 34.0, .8, .8, .5, .1), (574751, 2.0, .7, .6, .4, .35)]),
    ]),
    'hauler-tear': (34, 2.0, None, [
        ([], [(30931, 0, .85, .72, 1, 0), pick(CRACK, 1, 1, .02, .9), pick(SQUELCH, 0, .7, .1), pick(TEAR, 0, .8, .05), (879268, 0, .8, .7, .35, .01)]),
        ([], [(30931, .05, .8, .64, 1, 0), pick(CRACK, 4, 1, .03, .9), pick(SQUELCH, 2, .7, .1), pick(TEAR, 3, .8, .04), (879268, 0, .8, .65, .35, .01)]),
        ([], [pick(TEAR, 1, 1, 0), (704771, .2, 1.4, .7, .8, .05), pick(CRACK, 5, 1, .05, .9), pick(SQUELCH, 1, .7, .12), (879268, 0, .8, .7, .35, .01)]),
    ]),
    # Two seconds of fits, with limbs breaking out all round him.
    'hauler-spasm': (30, 1.7, (.8, 4200), [
        ([(481737, 6.0 - .8, 1.0, .55, .7, 0), (257358, 34.4, 1.8, .82, 1, .25), (398630, 17.6, 2.0, .9, .8, .5)], [x for n in range(8) for x in (pick(TEAR, n, .5, .15 + n * .14), pick(CRACK, n * 5, .7, .18 + n * .14), pick(SQUELCH, n, .5, .22 + n * .14))]),
    ]),
    'hauler-burst': (26, 2.3, (.6, 5000), [
        ([(884342, 0, 1.4, .62, .9, 0)], [(879268, 0, .8, .5, 1, 0), (211621, 11.0, 1.2, .8, 1, .01), pick(CRACK, 2, .8, 0), (338116, 20.6, 1.6, .75, .9, .05), pick(TEAR, 1, .8, .02)]),
        ([(257358, 13.4, 1.5, .66, .9, 0)], [(721601, 0, 1.4, .6, 1, 0), (211621, 13.9, 1.4, .75, 1, .01), pick(CRACK, 3, .8, 0), (338116, 10.3, 1.6, .75, .9, .05), pick(TEAR, 3, .8, .02)]),
    ]),
    'hauler-step': (26, 1.5, None, [
        ([], [(721601, 0, 1.4, .8, 1, 0), (879268, 0, .8, .62, .8, 0)]), ([], [(622737, 2.4, 1.6, .9, 1, 0), (879268, 0, .8, .56, .7, .01)]),
        ([], [(622737, 5.2, 1.5, .85, 1, 0), (721601, 0, 1.4, .7, .6, 0)]), ([], [(770586, .95, 1.9, .85, 1, 0), (879268, 0, .8, .6, .8, 0)]),
    ]),
    'hauler-land': (20, 2.6, None, [
        ([], [(879268, 0, .8, .42, 1, 0), (721601, 0, 1.4, .45, 1, .01), (622737, 2.4, 1.8, .55, .9, .04), (770586, .95, 1.9, .5, .7, .18), pick(CRACK, 1, .5, .03)]),
    ]),
    # A limb landing on asphalt.
    'hauler-limb': (40, 1.6, None, [
        ([], [(211621, 11.0, .7, .95, .9, 0), (879268, 0, .6, .95, .6, 0), pick(CRACK, 0, .4, .01)]), ([], [(338116, 20.6, .7, .9, .9, 0), (879268, 0, .6, .9, .7, 0), pick(CRACK, 3, .4, .02)]),
        ([], [(211621, 14.0, .7, .9, .9, 0), (879268, 0, .6, 1.0, .6, 0)]),
    ]),
    'hauler-dying': (28, 1.6, None, [([], dying())]),
    'hauler-heap': (20, 2.4, (.8, 2600), [
        ([(500555, 1.0, 1.7, .5, .8, .35)], [(879268, 0, .8, .42, 1, 0), (721601, 0, 1.4, .5, 1, .01), (211621, 11.0, 1.2, .6, 1, .03), (338116, 20.4, 1.8, .55, .9, .1)] + [x for n in range(6) for x in (pick(CRACK, n, .6, .05 + n * .11), pick(SQUELCH, n, .5, .2 + n * .25))]),
    ]),
}
SHARP = ('hauler-tear', 'hauler-step', 'hauler-land', 'hauler-limb', 'hauler-burst', 'hauler-heap')


def layered(folder, sounds, layers, rise_seconds):
    mix = np.zeros(int(max(late + length / speed for _, _, length, speed, _, late in layers) * RATE) + 1)
    for number, at, length, speed, gain, late in layers:
        if number not in sounds:
            data, rate = load(folder, number)
            sounds[number] = data.mean(1), rate
        sound, rate = sounds[number]
        x = slowed(sound[int(at * rate):int((at + length) * rate)], rate, speed)
        size = int(.06 * RATE)
        x = x / (np.sqrt(np.convolve(x ** 2, np.ones(size) / size, 'same').max()) + 1e-6) * gain
        fade, rise = int(len(x) * .3), min(int(rise_seconds * RATE), len(x))
        x[-fade:] *= np.cos(np.linspace(0, np.pi / 2, fade)) ** 2
        x[:rise] *= np.linspace(0, 1, rise)
        start = int(late * RATE)
        x = x[:len(mix) - start]
        mix[start:start + len(x)] += x
    return mix


def mixed(folder, out, kinds, sharp):
    """Writes every take of these sounds. `sharp` ones begin with a blow."""
    out.mkdir(parents=True, exist_ok=True)
    for old in out.glob('*.ogg'):
        old.unlink()
    sounds = {}
    for kind, (low, drive, deep, takes) in kinds.items():
        for i, (voice, over) in enumerate(takes):
            parts = []
            if voice:
                x = layered(folder, sounds, voice, .03)
                if deep:
                    x = heave(x, *deep, np.random.default_rng(i + 1))
                parts.append(x / np.abs(x).max())
            if over:
                x = layered(folder, sounds, over, .002 if kind in sharp else .006)
                parts.append(x / np.abs(x).max() * (.8 if voice else 1))
            mix = np.zeros(max(map(len, parts)))
            for x in parts:
                mix[:len(x)] += x
            mix = filtered(mix, RATE, low)
            size = int(.06 * RATE)
            mix = np.tanh(mix / np.sqrt(np.convolve(mix ** 2, np.ones(size) / size, 'same').max()) * .4 * drive)
            save(out / f'{kind}{i + 1}.ogg', mix / np.abs(mix).max() * .93)


if __name__ == '__main__':
    mixed(Path(sys.argv[1]), OUT, SOUNDS, SHARP)
