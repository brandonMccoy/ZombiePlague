"""Dresses the Captain while he still had a ship: a heavy, old MakeHuman body, a fisherman's sweater, wool trousers and boots (all CC0), as plain arrays for art/captain.py.

    blender --background --python art/captain_base.py

Writes art/library/captain-base.npz, in the same way and with the same fingers as attendant_base.py.
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import attendant_base as A

A.OUT = os.path.join(A.P.HERE, 'library', 'captain-base.npz')
A.LOOKS = dict(age=.72, muscle=.92, weight=.80, height=.60, proportions=.45)
A.SKIN = 'old_caucasian_male'
A.WEARS = (('suit', 'toigo_fisherman_sweater'), ('pants', 'toigo_wool_pants'), ('boots', 'toigo_ankle_boots_male'))

if __name__ == '__main__':
    A.main()
