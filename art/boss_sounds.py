"""Mixes the sounds of the three headed alligator in src/assets/sounds/boss out of recordings. Needs numpy and soundfile, not Blender.

    python art/boss_sounds.py "folder with the recordings"

Its voice then goes through `heave`, which gives it the chest of something the size of a house.

All are CC0, from https://freesound.org/s/<number>/. Save each one as <number>.mp3, .ogg, .wav or .flac. Played slowly, they grow to its size.
527844 D.jones (an alligator), 825609 Ovkovko, 734900 DeqstersLab, 706977 JesterWhoo, 830093 Wigglesworth, 670510 2create, 763026 celldroid,
385912 Pól (camels), 772689 Piement_infernal, 338116 SpliceSound, 211621 qubodup, 474002 Gammelsmurfen778, 574752 ericnorcross81,
879268 Qvantor, 721601 DasWaff, 770586 The_Mind_of_Sound_Official, 622737 RobHorror240, 592388 magnuswaker, 237375 squareal and 151624 qubodup (cars)
"""
import sys
from pathlib import Path

import numpy as np
from cutting import RATE, filtered, load, save

OUT = Path(__file__).parent.parent / 'src/assets/sounds/boss'

# Kind: lowest Hz, how hard it is driven, and takes. A take is made of layers: recording, seconds into it, seconds taken, speed, loudness, seconds until it starts.
SOUNDS = {
    'boss-roar': (32, 1.5, [
        [(527844, 4.28, 2.4, .62, 1, 0), (670510, 10.3, 2.6, .66, .9, .1), (763026, 2.2, 2.6, .6, .5, .15), (706977, 2.6, 2.6, .7, .22, .3)],
        [(527844, 7.25, 2.3, .58, 1, 0), (670510, 14.9, 2.3, .6, .9, .05), (734900, .42, 2.2, .55, .6, .2)],
        [(527844, .95, 1.9, .55, 1, 0), (670510, 18.6, 2.8, .7, .9, 0), (385912, 1.0, 2.4, .6, .5, .3)],
    ]),
    # Long and low, from deep in the body. Heard all through the fight.
    'boss-rumble': (24, 1.4, [
        [(527844, 4.28, 2.4, .42, 1, 0), (825609, 0, 2.6, .42, .8, .2), (670510, .3, 2.2, .42, .5, .6)],
        [(527844, 7.25, 2.3, .4, 1, 0), (825609, 1.1, 2.4, .4, .9, .1), (385912, 7.0, 2.2, .4, .35, .8)],
        [(825609, .4, 3.0, .44, 1, 0), (527844, .95, 1.9, .4, .9, .5), (670510, 5.6, 1.9, .4, .5, 1.4)],
        [(734900, .42, 2.0, .4, .9, 0), (825609, 1.6, 2.0, .38, 1, .1), (527844, 4.6, 2.0, .38, .8, 1.0)],
    ]),
    'boss-growl': (28, 1.3, [
        [(825609, 0, 1.5, .6, 1, 0), (527844, 1.4, 1.2, .5, .7, .2)], [(825609, 1.1, 1.5, .55, 1, 0), (670510, .3, 2.2, .6, .7, .1)],
        [(825609, 2.1, 1.4, .58, 1, 0), (670510, 5.6, 1.9, .55, .8, .1)], [(385912, 7.0, 1.6, .5, .7, 0), (825609, .5, 1.6, .5, 1, .1)],
    ]),
    'boss-lunge': (36, 1.6, [
        [(734900, .42, 1.1, .66, 1, 0), (763026, 2.9, 1.2, .7, .7, 0)], [(734900, .9, 1.2, .62, 1, 0), (670510, 6.4, 1.1, .75, .7, 0)],
        [(385912, 12.0, 1.8, .7, .8, 0), (734900, .5, 1.0, .58, .9, .05)],
    ]),
    'boss-bite': (34, 1.5, [
        [(830093, 1.16, .4, .55, 1, 0), (879268, 0, .8, .8, .7, .01), (574752, 5.65, .3, .7, .6, .03)],
        [(830093, 2.32, .4, .5, 1, 0), (879268, 0, .8, .72, .7, .01), (574752, 7.1, .3, .7, .6, .02)],
        [(830093, 8.2, .4, .55, 1, 0), (879268, 0, .8, .9, .7, .01), (474002, 12.0, .3, .8, .5, .03)],
    ]),
    'boss-step': (24, 1.4, [
        [(721601, 0, 1.4, .7, 1, 0), (879268, 0, .8, .5, .8, 0)], [(622737, 2.4, 1.6, .8, 1, 0), (879268, 0, .8, .45, .7, .01)],
        [(622737, 5.2, 1.5, .75, 1, 0), (721601, 0, 1.4, .6, .6, 0)], [(770586, .95, 1.9, .75, 1, 0), (879268, 0, .8, .5, .8, 0)],
    ]),
    'boss-slam': (22, 2.2, [
        [(879268, 0, .8, .55, 1, 0), (721601, 0, 1.4, .55, .9, .01), (474002, 12.0, .35, .6, .4, .03)],
        [(879268, 0, .8, .48, 1, 0), (622737, 6.6, 1.5, .6, .9, .01), (574752, 3.65, .3, .6, .4, .04)],
    ]),
    # A car thrown and coming down on its roof.
    'boss-car': (30, 1.7, [
        [(592388, 0, 2.0, .85, 1, 0), (879268, 0, .8, .6, .7, 0)], [(237375, .2, 1.8, .8, 1, 0), (879268, 0, .8, .7, .8, .02)],
        [(151624, 0, .5, .6, 1, 0), (592388, .5, 1.6, .75, .7, .05), (721601, 0, 1.4, .7, .7, 0)],
    ]),
    'boss-retch': (34, 1.3, [
        [(772689, .95, .8, .5, 1, 0), (385912, 5.2, 1.3, .55, .5, .1), (338116, 1.0, .6, .5, .5, .5)],
        [(772689, 3.45, 1.0, .55, 1, 0), (825609, .2, 1.2, .5, .6, 0), (338116, 7.9, .6, .5, .5, .6)],
    ]),
    'boss-spew': (40, 1.7, [
        [(772689, 6.65, .8, .5, .8, 0), (338116, 10.2, 1.7, .62, 1, 0), (338116, 20.4, 1.8, .7, .9, .5), (706977, 2.6, 1.4, .8, .3, .1)],
        [(772689, 3.45, 1.0, .48, .8, 0), (338116, 20.4, 1.8, .6, 1, 0), (338116, 30.7, .9, .7, .9, .8), (706977, 3.6, 1.4, .8, .3, .1)],
    ]),
    'boss-burst': (26, 2.2, [
        [(879268, 0, .8, .5, 1, 0), (211621, 11.0, 1.2, .7, 1, .02), (474002, 12.0, .35, .7, .7, .01), (338116, 20.6, 1.6, .7, 1, .08), (338116, 10.3, 1.2, .6, .7, .5), (211621, 14.0, 1.0, .7, .6, .3)],
        [(721601, 0, 1.4, .6, 1, 0), (211621, 13.9, 1.4, .7, 1, .02), (574752, 5.65, .3, .6, .7, .01), (338116, 10.3, 1.6, .7, 1, .08), (338116, 20.5, 1.2, .6, .7, .5)],
    ]),
    'boss-dying': (30, 1.4, [
        [(527844, 4.28, 2.4, .5, 1, 0), (670510, 18.6, 2.8, .52, .9, .2), (385912, 7.0, 2.6, .5, .7, 1.6), (772689, 3.45, 1.0, .4, .5, 2.6)],
    ]),
    'boss-fall': (18, 2.6, [
        [(879268, 0, .8, .4, 1, 0), (721601, 0, 1.4, .42, 1, .02), (622737, 2.4, 1.8, .5, .9, .06), (770586, .95, 1.9, .45, .8, .22), (474002, 12.0, .35, .5, .4, .05), (338116, 20.4, 1.8, .5, .3, .15)],
    ]),
}


# Voices: how much of the deep part `heave` puts under each, and where their treble ends.
VOICES = {'boss-roar': (.85, 3200), 'boss-rumble': (1.1, 1500), 'boss-growl': (1, 2200), 'boss-lunge': (.75, 3000), 'boss-retch': (.5, 5000), 'boss-dying': (.9, 2600), 'boss-bite': (.35, 16000), 'boss-spew': (.35, 16000)}


def band(x, low, high, steep=4):
    n = len(x)
    spec, hz = np.fft.rfft(x, n * 2), np.fft.rfftfreq(n * 2, 1 / RATE) + 1e-9
    return np.fft.irfft(spec / (1 + (low / hz) ** steep) / (1 + (hz / high) ** steep), n * 2)[:n]


def loudest(x, seconds=.06):
    size = int(seconds * RATE)
    return np.sqrt(np.convolve(x ** 2, np.ones(size) / size, 'same').max()) + 1e-9


def octave_down(x):
    """The voice an octave lower, by turning over every other wave of its lowest part. It swells and breaks off just as the voice does."""
    low = band(x, 45, 170)
    ups = np.flatnonzero((low[:-1] < 0) & (low[1:] >= 0))
    turn = np.zeros(len(low))
    turn[ups] = 1
    return band(low * np.where(np.cumsum(turn) % 2, 1, -1), 24, 95)


def heave(x, deep, bright, rng):
    """A bigger body: an octave below, vocal folds slow enough to hear each beat, a chest that booms, and less of the small bright noises."""
    n = len(x)
    under = octave_down(x)
    chest = band(x, 38, 150)
    # Folds this heavy flap some twenty times a second, never quite evenly.
    wander = np.interp(np.arange(n), np.arange(0, n + RATE // 8, RATE // 8), rng.uniform(17, 25, n // (RATE // 8) + 2)[:len(np.arange(0, n + RATE // 8, RATE // 8))])
    flap = .45 + .55 * (.5 + .5 * np.sin(2 * np.pi * np.cumsum(wander) / RATE)) ** 1.6
    low = (under / loudest(under) * 1.0 + chest / loudest(chest) * .8) * flap
    # Overtones let speakers without bass tell that it is there.
    growl = band(np.tanh(low * 2.6), 70, 420)
    top = band(x, 90, bright, 2)
    mix = top / loudest(top) * .8 + deep * (low * .75 + growl / loudest(growl) * .42)
    # What a body that size keeps ringing with for a moment.
    m = int(.45 * RATE)
    ring = band(rng.standard_normal(m) * np.exp(-np.arange(m) / (.1 * RATE)), 40, 260)
    size = n + m
    tail = np.fft.irfft(np.fft.rfft(mix, size) * np.fft.rfft(ring, size), size)
    out = np.pad(mix, (0, m)) + tail / loudest(tail) * loudest(mix) * .35
    out[-m:] *= np.cos(np.linspace(0, np.pi / 2, m)) ** 2
    return out


def slowed(x, rate, speed):
    at = np.arange(int(len(x) / rate / speed * RATE)) * speed * rate / RATE
    return np.interp(at, np.arange(len(x)), x)


def main(folder):
    OUT.mkdir(parents=True, exist_ok=True)
    for old in OUT.glob('*.ogg'):
        old.unlink()
    sounds = {}
    for kind, (low, drive, takes) in SOUNDS.items():
        for i, layers in enumerate(takes):
            mix = np.zeros(int(max(late + length / speed for _, _, length, speed, _, late in layers) * RATE) + 1)
            for number, at, length, speed, gain, late in layers:
                if number not in sounds:
                    data, rate = load(folder, number)
                    sounds[number] = data.mean(1), rate
                sound, rate = sounds[number]
                x = slowed(sound[int(at * rate):int((at + length) * rate)], rate, speed)
                size = int(.06 * RATE)
                x = x / (np.sqrt(np.convolve(x ** 2, np.ones(size) / size, 'same').max()) + 1e-6) * gain
                fade = int(len(x) * .3)
                x[-fade:] *= np.cos(np.linspace(0, np.pi / 2, fade)) ** 2
                rise = min(int((.002 if kind in ('boss-bite', 'boss-step', 'boss-slam', 'boss-burst', 'boss-fall') else .03) * RATE), len(x))
                x[:rise] *= np.linspace(0, 1, rise)
                start = int(late * RATE)
                x = x[:len(mix) - start]
                mix[start:start + len(x)] += x
            if kind in VOICES:
                mix = heave(mix, *VOICES[kind], np.random.default_rng(i + 1))
            mix = filtered(mix, RATE, low)
            size = int(.06 * RATE)
            mix = np.tanh(mix / np.sqrt(np.convolve(mix ** 2, np.ones(size) / size, 'same').max()) * .4 * drive)
            # Speakers without bass still have to tell how heavy it is, so the lows get some overtones.
            save(OUT / f'{kind}{i + 1}.ogg', mix / np.abs(mix).max() * .93)


if __name__ == '__main__':
    main(Path(sys.argv[1]))
