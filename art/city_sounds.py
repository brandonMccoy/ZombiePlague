"""Mixes the sounds of the special zombies of level 6 in src/assets/sounds/city out of recordings. Needs numpy and soundfile, not Blender.

    python art/city_sounds.py "folder with the recordings"

All are CC0, from https://freesound.org/s/<number>/. Save each one as <number>.mp3, .ogg, .wav or .flac.
Bike: 367744 altazor80, 378354 13GPanska_Lakota_Jan, 78483 1sticky8, 534161 bouncyballblue, 774265 loganzsound, 340196 KevinDuffy1234, 444782 ross_sinc
Riot cop: 588277 marchelonia, 212463 unfa, 792354 Diasyl, 636103 fonografico
Falls: 504626 leonelmail, 128103 Project_Trident, 442288 rockittt, 345455 Artmasterrich, 583594 Jerome_Walter_Bigoli_Bang, 574752 ericnorcross81, 344904 Aegersum
Vendor: 406089 Yin_Yang_Jake007, 615667 henrikcederblad, 734100 modusmogulus, 125161 alienistcog, 453553 and 453769 kyles, 315916 bevibeldesign, 721549 InMotionAudio, 587443 SamsterBirdies
Mascot: 343900 Reitanna, 344086 Firedrill, 757217 HenKonen, 429080 leonelmail, 235243 jaredpass24, 608675 winslo_69
"""
import sys
from pathlib import Path

from hauler_sounds import mixed

OUT = Path(__file__).parent.parent / 'src/assets/sounds/city'

SOUNDS = {
    'city-bell': (300, 1.2, None, [([], [(367744, .4, 1.1, 1, 1, 0)]), ([], [(367744, 7.35, 1.05, .96, 1, 0)]), ([], [(378354, 2.25, 1.3, 1, 1, 0)])]),
    'city-bike-crash': (35, 2.0, None, [
        ([], [(78483, .1, 1.6, .85, 1, 0), (504626, .1, 1.1, .75, .9, .16), (367744, 12.35, .8, 1, .25, .1), (444782, 2.0, 1.2, .9, .3, .5)]), ([], [(534161, 0, 1.2, .8, 1, 0), (315916, .2, .6, .8, .7, .03), (504626, .1, 1.1, .7, .9, .16), (367744, 17.55, .8, 1, .25, .1)]),
    ]),
    'city-skid': (60, 1.4, None, [([], [(774265, .05, .5, .9, 1, 0), (340196, 7.9, .8, 1, .5, 0)])]),
    # Bullets on a shield: a hard clap and no ring.
    'city-shield': (70, 1.8, None, [
        ([], [(792354, .05, .4, .9, 1, 0), (212463, .45, .2, 1.1, .5, 0)]), ([], [(636103, 0, .35, 1, 1, 0), (792354, .05, .3, 1.1, .5, 0)]), ([], [(792354, .05, .4, 1.05, 1, 0), (588277, 9.05, .15, .8, .4, 0)]), ([], [(212463, 5.9, .35, 1, .8, 0), (792354, .1, .4, .8, .8, 0)]),
    ]),
    # From inside a head of foam.
    'city-mascot-breath': (60, 1.1, (.6, 1500), [([(757217, .35, 2.0, .62, 1, 0)], []), ([(344086, 28.15, 1.6, .66, 1, 0)], []), ([(344086, 22.4, 1.6, .62, 1, 0)], [])]),
    'city-mascot-pain': (60, 1.4, (.6, 1900), [([(343900, .05, .8, .7, 1, 0)], []), ([(344086, 15.6, .9, .7, 1, 0)], []), ([(344086, 30.75, .6, .7, 1, 0)], [])]),
    'city-mascot-scream': (50, 1.6, (.6, 2300), [([(344086, 5.8, 1.55, .72, 1, 0)], []), ([(343900, .05, 1.6, .68, 1, 0)], [])]),
    'city-hug': (40, 1.6, (.6, 2000), [([(757217, .35, 2.0, .6, .7, .1)], [(235243, 4.1, .35, .7, 1, 0), (429080, 14.85, 1.0, .75, .8, .05), (608675, 1.85, .55, .75, .6, .5), (429080, 34.9, 1.4, .8, .7, .7)])]),
    'city-falls': (90, 1.4, (.3, 7000), [([(345455, .05, 1.4, .9, 1, 0)], []), ([(583594, 29.2, 1.6, .85, 1, 0)], []), ([(583594, 64.5, 1.5, .85, 1, 0)], [])]),
    'city-lands': (26, 2.3, None, [
        ([], [(504626, .1, 1.1, .65, 1, 0), (574752, 3.6, .5, .8, .8, .01), (344904, .05, .55, .7, .8, .02), (128103, 38.15, .3, .6, .8, 0)]), ([], [(504626, .1, 1.1, .6, 1, 0), (574752, .35, .4, .8, .8, .01), (453769, .1, .6, .7, .6, .03), (128103, 9.95, .4, .6, .8, 0)]),
    ]),
    # Played over and over while gas shoots out of his tank and burns, each round for a second.
    'city-jet': (60, 1.5, None, [([], [(615667, 1.0, 1.4, .9, 1, 0), (406089, 1.0, 1.4, .8, .7, 0)]), ([], [(615667, 4.0, 1.4, .9, 1, 0), (406089, 2.8, 1.4, .8, .7, 0)])]),
    # And this one while he pushes his cart.
    'city-cart': (70, 1.4, None, [([], [(125161, 3.6, 1.4, .8, 1, 0)]), ([], [(453553, 10.0, 1.4, .8, 1, 0)]), ([], [(125161, 5.6, 1.4, .8, 1, 0)])]),
    'city-ram': (35, 2.0, None, [([], [(315916, .2, .6, .75, 1, 0), (721549, 0, .45, .8, .8, .02), (504626, .1, .9, .75, .6, 0)]), ([], [(587443, 2.45, 1.3, .85, .9, 0), (315916, .2, .6, .7, .9, 0)])]),
    'city-blast': (22, 2.6, None, [([], [(734100, 0, 3.0, .75, 1, 0), (587443, 10.8, 2.5, .8, .55, .25), (504626, .1, 1.1, .45, .8, 0)])]),
}
SHARP = ('city-bike-crash', 'city-shield', 'city-lands', 'city-ram', 'city-blast')

if __name__ == '__main__':
    mixed(Path(sys.argv[1]), OUT, SOUNDS, SHARP)
