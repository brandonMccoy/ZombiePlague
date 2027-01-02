"""Mixes the voice of the laughing woman in src/assets/sounds/cackler out of a recording. Needs numpy and soundfile, not Blender.

    python art/cackler_sounds.py "folder with the recording"

All of it is one woman: 471613 Sulainar, CC0, from https://freesound.org/s/471613/. Save it as 471613.mp3, .ogg, .wav or .flac.
"""
import sys
from pathlib import Path

from hauler_sounds import mixed

OUT = Path(__file__).parent.parent / 'src/assets/sounds/cackler'


def she(*parts):
    """Each part is where it starts, how long it is, how fast it plays, how loud, and when."""
    return [(471613, at, length, speed, gain, late) for at, length, speed, gain, late in parts], []


# Lowest Hz, how hard it is driven, what goes underneath, and the takes.
SOUNDS = {
    # A little slower than she laughed, so nobody takes her for alive.
    'cackler-laugh': (120, 1.0, None, [she((.15, 2.95, .92, 1, 0)), she((3.8, 4.2, .94, 1, 0)), she((8.95, 2.6, .9, 1, 0)), she((13.0, 3.15, .88, 1, 0)), she((17.05, 3.35, .92, 1, 0)), she((21.1, 4.4, .9, 1, 0))]),
    # While she hunts.
    'cackler-giggle': (160, 1.1, None, [she((9.7, 1.7, 1.06, 1, 0)), she((1.4, 1.6, 1.08, 1, 0)), she((17.4, 1.5, 1.04, 1, 0))]),
    # As she comes: her highest note twice at once, a little out of tune.
    'cackler-shriek': (160, 1.7, None, [she((3.82, 1.35, 1.12, 1, 0), (3.82, 1.35, 1.05, .6, .02)), she((21.15, .95, 1.1, 1, 0), (21.15, .95, .98, .6, .02)), she((4.3, 1.0, 1.22, 1, 0), (21.15, .95, 1.16, .6, .03))]),
    'cackler-hurt': (160, 1.5, None, [she((.2, .42, 1.2, 1, 0)), she((9.0, .32, 1.16, 1, 0)), she((21.3, .45, 1.28, 1, 0))]),
    # The last laugh runs down.
    'cackler-die': (90, 1.3, None, [she((23.6, .5, .92, 1, 0), (24.45, 1.0, .74, .95, .5)), she((18.9, .5, .9, 1, 0), (19.3, 1.0, .7, .95, .52))]),
}

if __name__ == '__main__':
    mixed(Path(sys.argv[1]), OUT, SOUNDS, ())
