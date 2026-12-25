"""Cuts the sounds of the alligator and the deer in src/assets/sounds/beasts out of recordings. Needs numpy and soundfile, not Blender.

    python art/beast_sounds.py "folder with the recordings"

All are CC0, from https://freesound.org/s/<number>/. Save each one as <number>.mp3, .ogg, .wav or .flac.
527844 D.jones (an alligator), 825609 Ovkovko, 734900 DeqstersLab, 706977 JesterWhoo, 830093 Wigglesworth, 826421 Sadiquecat (stags in rut),
743078 qubodup, 769934 Mastersoundboy2005, 397236 black_trillium, 175356 Max_Headroom, 342932 ryansitz, 436792 roboroo, 434978 felix.blume
"""
import sys
from pathlib import Path

from cutting import cut_all

OUT = Path(__file__).parent.parent / 'src/assets/sounds/beasts'

# Kind: takes as (recording, seconds into it, seconds kept).
VOICES = {
    'gator-bellow': [(527844, .95, 1.9), (527844, 4.28, 2.4), (527844, 7.25, 2.3)],
    'gator-growl': [(825609, 0, 1.25), (825609, 1.1, 1.3), (825609, 2.1, 1.3), (527844, 1.4, 1.2)],
    'gator-attack': [(734900, .42, 1.1), (734900, .9, 1.2)],
    'gator-die': [(734900, .45, 2.2)],
    'deer-roar': [(826421, 6.4, 1.7), (826421, 26.15, 1.3)],
    'deer-groan': [(826421, 28.55, 1.5), (826421, 30.6, 1.4), (826421, 7.1, 1.0)],
    'deer-scream': [(743078, .7, 1.2), (743078, 2.0, 1.3), (769934, .55, 1.0)],
    'deer-die': [(769934, .5, 2.7), (743078, 3.0, 1.9)],
}
HISS = {
    'gator-hiss': [(706977, 2.6, 1.3), (706977, 3.6, 1.4), (706977, 4.6, 1.3)],
    'deer-snort': [(397236, .42, .5), (397236, 1.95, .5)],
}
HITS = {
    'snap': [(830093, 1.16, .3), (830093, 2.32, .3), (830093, 8.2, .35), (830093, 7.42, .3)],
    'hoofs': [(175356, 1.04, .5), (175356, 1.98, .5), (175356, 2.5, .5), (175356, 3.26, .45)],
}
WATER = {
    'splash': [(434978, .08, 1.7), (436792, .1, 1.4)],
    'wade': [(342932, .62, .6), (342932, 4.82, .6), (342932, 6.5, .6), (342932, 9.14, .55), (342932, 12.42, .6)],
}

cut_all(Path(sys.argv[1]), OUT, [(VOICES, 60, .1), (HISS, 250, .1), (HITS, 80, .02), (WATER, 90, .08)])
