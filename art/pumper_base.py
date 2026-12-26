"""Dresses the gas station attendant: a gaunt old MakeHuman body, a work suit and boots (all CC0), as plain arrays for art/pumper.py.

    blender --background --python art/pumper_base.py

Writes art/library/pumper-base.npz, in the same way and with the same fingers as attendant_base.py.
"""
import os, sys
import numpy as np
import bpy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import attendant_base as A
from people import HumanService, TargetService

A.OUT = os.path.join(A.P.HERE, 'library', 'pumper-base.npz')
A.LOOKS = dict(age=.80, muscle=.42, weight=.30, height=.62, proportions=.55)
A.SKIN = 'old_caucasian_male'
A.WEARS = (('suit', 'male_worksuit01'), ('boots', 'toigo_ankle_boots_male'))

if __name__ == '__main__':
    A.main()
