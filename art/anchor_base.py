"""Dresses the news anchor: a lean MakeHuman body, a suit with shirt and tie, and shoes (all CC0), as plain arrays for art/anchor.py.

    blender --background --python art/anchor_base.py

Writes art/library/anchor-base.npz, in the same way and with the same fingers as attendant_base.py.
"""
import os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import attendant_base as A
from people import HumanService, TargetService

A.OUT = os.path.join(A.P.HERE, 'library', 'anchor-base.npz')
A.LOOKS = dict(age=.66, muscle=.50, weight=.34, height=.75, proportions=.85)
A.SKIN = 'middleage_caucasian_male'
A.WEARS = (('suit', 'toigo_male_suit_tie_and_jacket'), ('boots', 'shoes03'), ('hair', 'short02'))

if __name__ == '__main__':
    A.main()
    import bpy
    bpy.ops.wm.save_as_mainfile(filepath=A.OUT.replace('.npz', '.blend'))
