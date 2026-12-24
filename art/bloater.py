"""Cuts the sounds of a bursting bloater in src/assets/sounds/bloater out of recordings. Needs numpy and soundfile, not Blender.

    python art/bloater.py "folder with the recordings"

All are CC0, from https://freesound.org/s/<number>/. Save each one as <number>.ogg, .wav or .flac.
Bursts:  414296 ThefitzyG, 641046 magnuswaker
Belly:   882271 Qvantor, 202094 spookymodem
Acid:    382313 bottles
"""
import sys
from pathlib import Path

from cutting import cut_all

OUT = Path(__file__).parent.parent / 'src/assets/sounds/bloater'

# Kind: takes as (recording, seconds into it, seconds kept).
BODY = {
    'burst': [(641046, 0, .75), (414296, .8, 1.2)],
    'gurgle': [(882271, .1, 1.3), (202094, .5, 1.5)],
}
ACID = {
    'sizzle': [(382313, .3, 3.2), (382313, 10.4, 3)],
    'scorch': [(382313, .35, .45), (382313, 10.5, .45), (382313, 25.9, .45)],
}

cut_all(Path(sys.argv[1]), OUT, [(BODY, 35, .05), (ACID, 200, .1)])
