"""Dresses the Ringmaster: a lean, older MakeHuman body, an evening suit and shoes (all CC0), as plain arrays for art/ringmaster.py.

    blender --background --python art/ringmaster_base.py

Writes art/library/ringmaster-base.npz, in the same way and with the same fingers as attendant_base.py.
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import attendant_base as A

A.OUT = os.path.join(A.P.HERE, 'library', 'ringmaster-base.npz')
# The same proportions as the news anchor, so that the places on the head are known.
A.LOOKS = dict(age=.66, muscle=.50, weight=.34, height=.75, proportions=.85)
A.SKIN = 'old_caucasian_male'
A.WEARS = (('suit', 'toigo_suit_with_jacket_and_bowtie'), ('boots', 'shoes03'))

if __name__ == '__main__':
    A.main()
    import bpy
    bpy.ops.wm.save_as_mainfile(filepath=A.OUT.replace('.npz', '.blend'))
