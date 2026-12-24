"""Cuts the sounds of a dog in src/assets/sounds/dog out of recordings. Needs numpy and soundfile, not Blender.

    python art/hound.py "folder with the recordings"

All are CC0, from https://freesound.org/s/<number>/. Save each one as <number>.ogg, .wav or .flac.
479633 craigsmith, 672732 and 672736 DaniloSFX, 483176 SpaceJoe, 452180 kyles, 160478 unfa, 827539 qubodup
"""
import sys
from pathlib import Path

from cutting import cut_all

OUT = Path(__file__).parent.parent / 'src/assets/sounds/dog'

# Kind: takes as (recording, seconds into it, seconds kept).
VOICES = {
    'dog-growl': [(672736, .45, 1.2), (672736, 2.0, .85), (672736, 13.25, .95), (672736, 16.05, .75), (672736, 23.65, .8)],
    'dog-snarl': [(672732, .3, 1.45), (672732, 3.95, 1.4), (479633, 18.15, 1.1), (479633, 25.1, .85)],
    'dog-attack': [(479633, 14.35, .9), (479633, 15.9, .95), (479633, 13.0, .8), (672732, 6.05, .95), (672732, 2.6, 1.0)],
    'dog-bark': [(483176, .57, .45), (479633, 3.4, .85), (479633, 9.95, .45)],
    'dog-yelp': [(452180, .7, .5), (160478, 3.2, .42), (827539, .3, .7)],
    'dog-die': [(160478, 7.3, 1.05), (827539, .5, 1.3)],
}

cut_all(Path(sys.argv[1]), OUT, [(VOICES, 70, .1)])
