"""Cuts the sounds of a matron and her crawlers in src/assets/sounds/matron out of recordings. Needs numpy and soundfile, not Blender.

    python art/matron.py "folder with the recordings"

All are CC0, from https://freesound.org/s/<number>/. Save each one as <number>.ogg, .wav or .flac.
Blood:     344904 Aegersum, 500736 waxsocks, 739188 MaddieCooper, 521958 Kastenfrosch
Crawlers:  668793 MBPL, 571420 aniovino, 582341 Mellun, 772686 Piement_infernal
"""
import sys
from pathlib import Path

from cutting import cut_all

OUT = Path(__file__).parent.parent / 'src/assets/sounds/matron'

# Kind: takes as (recording, seconds into it, seconds kept).
BLOOD = {
    'gush': [(344904, 0, 1.9), (500736, .46, 1.7)],
    'tear': [(739188, 1.1, .85), (521958, .6, .6)],
}
CRAWLERS = {
    'crawler-chase': [(582341, .1, 1.5), (582341, 3.28, 1.4), (668793, .1, .7), (772686, 1.03, .65), (772686, 2.32, .6)],
    'crawler-attack': [(772686, 3.68, .8), (772686, 4.7, .75), (772686, 6.02, .85)],
    'crawler-die': [(772686, 9.33, .8), (571420, .08, .75)],
}

cut_all(Path(sys.argv[1]), OUT, [(BLOOD, 35, .05), (CRAWLERS, 120, .1)])
