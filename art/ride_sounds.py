"""Makes the sounds of the rides of level 7 and its recorded voice, in src/assets/sounds/rides. Needs numpy and soundfile, not Blender.

    powershell -File art/ride_voice.ps1 "folder for the voice"
    python art/ride_sounds.py "folder with the recordings" "folder with the voice"

The voice is read by Windows' own speech and then sent through an old horn loudspeaker. All recordings are CC0, from
https://freesound.org/s/<number>/. Their numbers are in SOUNDS. Save each one as <number>.ogg.
carousel1.ogg comes from art/level_music.py and is left alone.
"""
import sys
from pathlib import Path

import numpy as np
import soundfile as sf
from cutting import RATE, filtered, save
from hauler_sounds import mixed

OUT = Path(__file__).parent.parent / 'src/assets/sounds/rides'

# Lowest pitch that stays, how hard it is driven, None, and takes of (recording, start, seconds, speed, loudness, later).
SOUNDS = {
    # A row of lamps comes on.
    'ride-lamps': (40, 1.5, None, [([], [(486536, 0, 1.2, .8, 1, 0), (465696, 0, .5, .7, .7, .03)]), ([], [(688743, .2, 1.0, .75, 1, 0), (465696, 0, .5, .8, .6, .05)]), ([], [(486536, 0, 1.2, .7, 1, 0), (688743, .2, .8, .9, .5, .06)])]),
    # The loudspeaker clears its throat.
    'ride-chime': (200, 1.2, None, [([], [(879807, 0, 1.6, .74, 1, 0)])]),
    'ride-lever': (45, 1.8, None, [([], [(94121, 0, .5, .7, 1, 0), (688743, .2, 1.0, .8, .9, .08)])]),
    # Played over and over while the swings run.
    'ride-swing': (40, 1.4, None, [([], [(438127, 13.0, 2.6, .8, 1, 0)]), ([], [(438127, 17.0, 2.6, .8, 1, 0)]), ([], [(438127, 21.0, 2.6, .8, 1, 0)])]),
    'ride-bumpers': (50, 1.6, None, [([], [(98183, 5.0, 2.2, .85, 1, 0)]), ([], [(98183, 29.0, 2.2, .85, 1, 0)])]),
    'ride-bell': (120, 1.5, None, [([], [(383338, 1.2, 3.0, .8, 1, 0), (438626, 11.0, 1.8, .9, .7, 0)])]),
    'ride-target': (300, 1.3, None, [([], [(520495, .5, 1.2, 1, 1, 0)]), ([], [(520495, 1.5, 1.2, 1.1, 1, 0)]), ([], [(520495, 5.4, 1.2, 1.05, 1, 0)])]),
    'ride-prize': (250, 1.2, None, [([], [(383631, 0, 1.2, 1, 1, 0), (879807, 0, 1.5, 1, .8, .35), (383631, 0, 1.2, 1.12, .9, .7)])]),
    # The bell of a crossing, and the train itself with nobody alive on it.
    'ride-crossing': (200, 1.2, None, [([], [(263395, 1.0, 1.4, .94, 1, 0)]), ([], [(263395, 5.0, 1.4, .94, 1, 0)])]),
    'ride-train': (35, 1.7, None, [([], [(675529, 45.6, 4.2, .85, 1, 0), (19344, 19.0, 3.4, .8, .5, .1)]), ([], [(675529, 56.0, 4.2, .85, 1, 0), (19344, 38.6, 3.4, .8, .5, .1)])]),
    'ride-hit': (30, 2.1, None, [([], [(653294, 0, 1.2, .9, 1, 0), (585730, .2, 1.0, 1, .5, .02)])]),
    # The big wheel: bolts and beams give way, it rolls, it goes through things, it lies down.
    'ride-wheel-breaks': (28, 1.9, None, [([], [(616822, 1.4, 2.0, .45, .8, 0), (585730, 0, 2.2, .6, .7, .7), (653294, 0, 2.2, .6, 1, 2.1)])]),
    'ride-wheel-rolls': (24, 1.8, None, [([], [(616822, 15.0, 1.5, .5, 1, 0), (784053, 10.0, 2.6, .7, .7, 0)]), ([], [(616822, 17.6, 1.5, .5, 1, 0), (784053, 18.0, 2.6, .7, .7, 0)])]),
    'ride-wheel-crush': (35, 2.0, None, [([], [(241601, 0, 1.4, .75, 1, 0), (434146, 0, .5, .7, .8, .02)]), ([], [(104003, 0, 1.0, .8, 1, 0), (461697, 0, 1.6, .8, .6, .05)]), ([], [(434146, 0, .5, .6, 1, 0), (241601, .1, 1.4, .65, .8, .05)])]),
    'ride-wheel-falls': (22, 2.0, None, [([], [(784053, .5, 5.5, .8, .8, 0), (653294, 0, 5.0, .55, 1, .4), (585730, 0, 5.0, .6, .7, .9), (461697, 0, 4.0, .7, .5, 1.9)])]),
    'ride-mirror': (90, 1.6, None, [([], [(276939, 1.4, 2.0, .9, 1, 0), (522230, 13.2, 1.6, .9, .6, .05)]), ([], [(522230, 13.2, 1.8, .95, 1, 0), (276939, 1.4, 1.8, 1.05, .6, .06)])]),
    # The reflection in the late mirror.
    'ride-late': (120, 1.2, None, [([], [(148874, 6.4, 3.4, .7, 1, 0)])]),
    # Something on an arm of compressed air shoots out of the wall.
    'ride-figure': (60, 1.7, None, [([], [(341200, .9, 1.0, 1.3, 1, 0), (94121, 0, .5, .8, .8, 0)]), ([], [(341200, .9, 1.0, 1.15, 1, 0), (434146, 0, .4, 1.2, .6, 0)])]),
}
SHARP = ('ride-lamps', 'ride-lever', 'ride-bell', 'ride-target', 'ride-prize', 'ride-hit', 'ride-wheel-crush', 'ride-mirror', 'ride-figure', 'ride-chime')
LINES = ('welcome', 'midway', 'carousel', 'mirrors', 'coaster', 'haunted', 'leaving', 'bigtop')


def horn(x, rate, worn, seed):
    """An old tape through a horn loudspeaker on a pole, in an empty park. `worn` is how far gone the tape is, 0 to 1."""
    rng = np.random.default_rng(seed)
    n = int(len(x) * RATE / rate)
    t = np.arange(n) / RATE
    # The tape runs unevenly, and more so the later it gets.
    wow = np.cumsum(1 + (.006 + .022 * worn) * np.sin(2 * np.pi * .7 * t + seed) + (.002 + .006 * worn) * np.sin(2 * np.pi * 6.3 * t)) / RATE
    x = np.interp(wow * (.97 - .1 * worn), np.arange(len(x)) / rate, x, right=0)
    x = filtered(x, RATE, 420)
    f = np.fft.rfftfreq(len(x), 1 / RATE)
    X = np.fft.rfft(x)
    X *= (1 + 2.2 * np.exp(-((f - 1500) / 500) ** 2) + 1.4 * np.exp(-((f - 2700) / 350) ** 2)) / (1 + (f / 3400) ** 6)
    x = np.fft.irfft(X, len(x))
    x = np.tanh(x / np.abs(x).max() * (2.4 + 1.6 * worn))
    # Drop-outs, hiss and crackle.
    gate = np.ones(n)
    for at in rng.uniform(.3, t[-1], int(2 + 7 * worn)):
        gate *= 1 - (.35 + .5 * worn) * np.exp(-((t - at) / .025) ** 2)
    hiss = filtered(rng.normal(0, 1, n), RATE, 900)
    crackle = (rng.random(n) < 9 / RATE) * rng.normal(0, 1, n)
    x = x * gate + hiss / np.abs(hiss).max() * .035 + filtered(np.convolve(crackle, np.exp(-np.arange(60) / 9), 'same'), RATE, 600) * .1
    # It comes back off the empty rides.
    out = np.zeros(n + int(1.5 * RATE))
    out[:n] += x
    for late, loud in ((.13, .3), (.31, .2), (.52, .13), (.83, .08), (1.2, .045)):
        a = int(late * RATE)
        soft = np.convolve(x, np.ones(14) / 14, 'same')
        out[a:a + n] += soft[:len(out) - a] * loud
    fade = int(.25 * RATE)
    out[-fade:] *= np.linspace(1, 0, fade)
    out[:200] *= np.linspace(0, 1, 200)
    return out / np.abs(out).max() * .93


if __name__ == '__main__':
    organ = OUT / 'carousel1.ogg'
    kept = organ.read_bytes() if organ.exists() else None
    mixed(Path(sys.argv[1]), OUT, SOUNDS, SHARP)
    if kept:
        organ.write_bytes(kept)
    for i, line in enumerate(LINES):
        x, rate = sf.read(Path(sys.argv[2]) / f'{line}.wav')
        loud = np.nonzero(np.abs(x) > .01)[0]
        save(OUT / f'voice-{line}1.ogg', horn(x[loud[0]:loud[-1] + int(.2 * rate)], rate, i / (len(LINES) - 1), i + 3))
