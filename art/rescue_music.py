"""Composes the score of the flight between the second level and the third, in src/assets/sounds/music. Like music.py, whose instruments it plays, it is all sums and belongs to nobody else.

    python art/rescue_music.py "scratch folder" [part...]                       composes the parts (needs numpy)
    blender --background --python art/rescue_music.py -- "scratch folder" [part...]   packs them into the game as ogg

rescue-score runs from the first picture to the black after the last. D minor on the roof, a theme of hope in D major that comes with the
helicopter, and what the crows leave of it. rescue-wakes is the same theme in B minor, alone, which is where the music of the woods goes on.
Its seconds are those of SHOTS and BEATS in src/data/rescue.ts. Under gunfire and rotor the tune keeps to 300 to 2000 Hz.
Nothing in it knocks or rings like a cowbell, which Brandon does not like.
"""
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import boss_music as b
import hauler_music as h
import level_music as l
import music as m
from music import NOTE, SR, T, Track, band, bass, braam, cello, drum, guitar, hz, noise, piano, strings, swell, take, tones

LONG = 100
# The theme of hope: beats, notes, beats held. Eight bars.
THEME = [(0, 'A4', 1), (1, 'D5', 3), (4, 'E5', 1), (5, 'Gb5', 3), (8, 'Gb5', 1), (9, 'B5', 2), (11, 'A5', 1), (12, 'E5', 4), (16, 'Gb5', 1), (17, 'D6', 3), (20, 'B5', 2), (22, 'A5', 1), (23, 'G5', 1), (24, 'G5', 2), (26, 'E5', 2), (28, 'E5', 1), (29, 'A5', 3)]
UNDER = 'D Bm G A Bm G Em A'.split()


def pick(takes): return takes[m.rng.integers(len(takes))]


class Stage:
    """The orchestra, each group in its own part of the hall."""
    def __init__(self, seconds):
        self.n = (seconds + 6) * SR; self.seconds = seconds
        self.low, self.bows, self.brass, self.drums, self.keys, self.near = (Track(self.n) for _ in range(6))
        self.big = [drum(37, 1.9, 2.3, 2.4, 1.4, 1400) for _ in range(3)]; self.tom = {f: [drum(f, .7, .9, 8, .8, 2400) for _ in range(3)] for f in (62, 78, 98)}
        self.snare = [np.tanh(band(noise(.34), 240, 6500) * np.exp(-T(.34) * 17) * 1.4 + drum(170, .34, .5, 18, .6)) for _ in range(3)]

    def hit(self, s, g=1., note='D1'):
        self.drums.add(pick(self.big), s, g); self.brass.add(braam(note, 3.5), s, .5 * g)

    def pad(self, name, s, d, g=1., bright=1200, rise=.3):
        """The strings under a tune, close together."""
        c = tones(name)
        for note, gain, p in ((c[0] + '2', .7, -.2), (c[2] + '3', .6, .4), (c[0] + '3', .5, -.5), (c[1] + '4', .5, .2)): self.bows.add(strings(note, d + .5, 70, bright, rise, .5, 6), s - .05, .3 * g * gain, p)
        self.low.add(strings(c[0] + '1', d + .3, 30, 220, .15, .3, 3, .003), s, .5 * g)

    def sing(self, tune, s, beat, g=1., glory=0., octave=0):
        """High strings and horns together, and a choir behind them when there is glory to be had."""
        for q, note, held in tune:
            note = h.up(note, 12 * octave); d = held * beat; at = s + q * beat
            self.bows.add(strings(note, d + .18, 250, 4200, .07, .16, 7, .006), at - .03, .5 * g, -.2); self.brass.add(b.horns(h.up(note, -12), d + .05, 1.3), at, .46 * g, .25)
            if glory: self.brass.add(b.choir(note, d + .3, .8, .08, .25, 5), at - .03, .34 * glory, 0)

    def drive(self, name, s, beats, beat, g=1., hard=False):
        """Short bows and low drums that push."""
        c = tones(name); s16 = beat / 4; root = l.low_root(c)
        for k in range(int(round(beats * 4))):
            here, q = s + k * s16 + m.rng.normal(0, .002), k % 16
            self.near.add(take(cello, c[(0, 1, 2, 1)[k % 4]] + ('4' if k % 8 in (3, 7) else '3'), .16, 2600, 15), here, (.42 if k % 4 == 0 else .27) * g, (-.45, -.2)[k % 2])
            if k % 2 == 0: self.low.add(take(bass, root, .22, 420), here, .4 * g)
            if q in (0, 6, 10): self.drums.add(pick(self.big), here, (.7 if q == 0 else .42) * g)
            if q in (3, 4, 8, 11, 12, 14): self.drums.add(pick(self.tom[(62, 78, 98)[k % 3]]), here, .38 * g, (.45, -.45)[k % 2])
            if hard:
                if q in (4, 12): self.drums.add(pick(self.snare), here, .42 * g)
                if q in (0, 3, 6, 8, 11, 14): self.near.add(take(guitar, root, round(s16 * 1.9, 3), 7), here, .34 * g)

    def roll(self, s, d, g=1.):
        n = int(d / .062)
        for k in range(n): self.drums.add(pick(self.tom[(62, 78)[k % 2]]), s + k * d / n, g * (.08 + .5 * (k / n) ** 2), (-.3, .3)[k % 2])

    def rise(self, s, d, notes, g=1.):
        """Bows that shake harder and harder on notes that do not go together."""
        t = T(d)
        for k, note in enumerate(notes): self.bows.add(strings(note, d, 300, 4800, d * .85, .05, 5, .01) * (.55 + .45 * np.sin(2 * np.pi * (9 + k) * t)) * (t / d) ** 1.4, s, .34 * g, (-.7, .7, 0, .4)[k % 4])

    def heart(self, s, g=1.): self.low.add(drum(47, .6, .7, 8, .3, 800), s, g); self.low.add(drum(43, .5, .6, 9, .2, 800), s + .28, .6 * g)

    def mix(self):
        x = self.low.x + self.near.hall(1.1, .25).x + self.bows.hall(2.6, .42, 140, 5000).x + self.brass.hall(2.8, .4, 90, 4500).x + self.drums.hall(2, .35, 40, 4200).x + self.keys.hall(4, .5).x
        return x[:, :self.seconds * SR]


def score():
    o = Stage(LONG)
    # ---- despair. The roof, and nobody else on it.
    o.low.add(strings('D1', 12, 28, 160, 2.5, 3, 3, .004), 0, .4); o.bows.add(strings('A4', 4.4, 300, 1500, 2.4, .8, 3, .004), .3, .1, .4)
    o.keys.add(piano('D3', 5), .9, .3, -.2); o.keys.add(piano('A3', 4), 1.9, .2, .1); o.keys.add(piano('F4', 4), 2.35, .22, .2)
    o.drums.add(pick(o.big), SLAP, .35); o.bows.add(strings('Eb4', 1.7, 300, 2600, .03, 1.2, 4, .012), SLAP, .2, -.6)
    for k in range(4): o.heart(HANDS + k * .8, .5 + .06 * k)
    for k, note in enumerate(('D3', 'Eb3', 'F3', 'E3')): o.bows.add(strings(note, 1.2, 90, 1500, .5, .3, 5, .008), HANDS + k * .8, .26 + .05 * k, (-.5, .5)[k % 2])
    # The whole face of the building is moving.
    o.hit(FACADE, .7); beat = (POUR - FACADE) / 8
    for k, name in enumerate(('Dm', 'Bb')): o.pad(name, FACADE + 4 * k * beat, 4 * beat, .8, 900 + 500 * k); o.drive(name, FACADE + 4 * k * beat, 4, beat, .42 + .18 * k)
    for k, note in enumerate(('D4', 'F4', 'Eb4', 'Ab4')): o.brass.add(b.horns(h.up(note, -12), 2 * beat, 1.2), FACADE + 2 * k * beat, .3 + .05 * k, .3)
    o.rise(FACADE + 1.5, POUR - FACADE - 1.5, ('A4', 'Bb4', 'E5'), .8)
    o.hit(POUR, 1); beat = (CLOSING - POUR) / 14
    for k, name in enumerate(('Dm', 'Eb', 'Gm', 'A')):
        beats = 4 if k < 3 else 2; o.drive(name, POUR + 4 * k * beat, beats, beat, .78 + .06 * k, True); o.pad(name, POUR + 4 * k * beat, beats * beat, 1, 1700)
    o.sing([(0, 'D5', 3), (3, 'C5', 1), (4, 'Bb4', 3), (7, 'A4', 1), (8, 'G4', 2), (10, 'Bb4', 1.8)], POUR, beat, .72)
    # Empty. The band falls away under him.
    o.brass.add(b.horns('Eb3', 1.5, 1), CLICK, .34, -.3); o.brass.add(b.horns('A3', 1.5, 1), CLICK, .3, .3); o.rise(CLICK, CLOSING - CLICK, ('Db5', 'D5'), .7)
    o.hit(CLOSING, .9); t = T(HUSH - CLOSING + .3); w = np.cumsum(hz('D4') * 2 ** (-1.6 * (t / t[-1]) ** .8)) / SR
    for p, k in ((-.5, 1), (.5, 1.059)): o.bows.add(band(sum(2 * ((w * k * v + m.rng.random()) % 1) - 1 for v in (.996, 1, 1.004)), 80, 1300) * np.exp(-t * .9) * np.clip((t[-1] - t) / .8, 0, 1), CLOSING, .28, p)
    for s, g in ((CLOSING + .5, .8), (CLOSING + 1.5, .8), (HUSH + .1, .75), (HUSH + .85, .65)): o.heart(s, g)
    o.bows.add(strings('D6', ROUNDS - HUSH, 800, 4000, 1, .02, 2, .003), HUSH, .035)
    # ---- hope
    beat = (REVEAL - ROUNDS) / 6; o.hit(ROUNDS, 1.25); o.drive('Dm', ROUNDS, 6, beat, .85, True); o.pad('Bb', ROUNDS, 3 * beat, .9, 1800, .1); o.pad('A', ROUNDS + 3 * beat, 3 * beat, 1, 2400, .1)
    for k, note in enumerate(('D4', 'E4', 'F4', 'G4', 'A4', 'Db5')): o.brass.add(b.horns(h.up(note, -12), beat, 1.6), ROUNDS + k * beat, .3 + .04 * k, .25); o.bows.add(strings(note, beat + .15, 250, 3600, .06, .12, 6), ROUNDS + k * beat, .4, -.2)
    o.roll(ROUNDS + 1.4, 1.6, .9)
    beat = (TOUCH - REVEAL) / 32
    for k, name in enumerate(UNDER): o.pad(name, REVEAL + 4 * k * beat, 4 * beat, 1.15, 2100, .12); o.drive(name, REVEAL + 4 * k * beat, 4, beat, .7 if k < 4 else .85, k in (4, 5))
    o.sing(THEME, REVEAL, beat, 1, 1); o.hit(REVEAL, 1.3); o.hit(REVEAL + 8 * beat, .5, 'G1'); o.hit(MOW, .9, 'B1'); o.hit(LANDS, .6, 'E1'); o.roll(TOUCH - 1.7, 1.7, .9)
    # Down. One breath, and then he has to run for it.
    o.hit(TOUCH, 1.2); o.pad('D', TOUCH, RUN - TOUCH, 1.2, 2600, .05); o.sing([(0, 'D6', 1)], TOUCH, RUN - TOUCH, .9, .9); o.roll(TOUCH + .5, RUN - TOUCH - .5, 1)
    beat = (LIFTS - RUN) / 12; o.hit(RUN, 1, 'B1')
    for k, name in enumerate(('Bm', 'G', 'A')): o.drive(name, RUN + 4 * k * beat, 4, beat, 1, True); o.pad(name, RUN + 4 * k * beat, 4 * beat, 1.1, 2400, .1)
    o.sing([(0, 'B4', .75), (.75, 'Db5', .75), (1.5, 'D5', 1.5), (3, 'Gb5', 1), (4, 'G5', 1.5), (5.5, 'Gb5', .5), (6, 'D5', 2), (8, 'E5', .75), (8.75, 'Gb5', .75)], RUN, beat, .95)
    # The hand has him, and holds.
    for note, p in (('A4', -.4), ('E5', .3), ('A5', 0)): o.bows.add(strings(note, LIFTS - GRAB + .05, 300, 4600, .3, .05, 6), GRAB, .4, p); o.brass.add(b.choir(note, LIFTS - GRAB + .05, .9, .4, .05, 4), GRAB, .22, p)
    o.roll(GRAB, LIFTS - GRAB, 1.1)
    beat = (AWAY - LIFTS) / 12; o.hit(LIFTS, 1.35)
    for k, name in enumerate(('D', 'G', 'A')): o.drive(name, LIFTS + 4 * k * beat, 4, beat, .95 if k < 2 else .8, True); o.pad(name, LIFTS + 4 * k * beat, 4 * beat, 1.25, 2700, .1)
    o.sing([(0, 'A4', 1), (1, 'D5', 1), (2, 'A5', 2), (4, 'B5', 3), (7, 'A5', 1), (8, 'Gb5', 1), (9, 'E5', 3)], LIFTS, beat, 1.05, 1.2); o.hit(DROPPED, .7, 'A1')
    # Away. The whole city is on fire, and it is below them.
    half = (CABIN - AWAY) / 2; o.hit(AWAY, .8); o.pad('D', AWAY, half, 1.2, 2200, .2); o.pad('G', AWAY + half, half, .9, 1300, .4)
    o.sing([(0, 'Gb5', 1.4), (1.4, 'E5', .6), (2, 'D5', 2.1)], AWAY, half / 2, .8, .8); o.bows.add(strings('B4', half + .8, 250, 2400, .5, .9, 6), AWAY + half, .3, -.2)
    for k in range(3): o.low.add(pick(o.big), AWAY + half + k * .8, .3 - .08 * k)
    # Inside, the theme finds a piano.
    beat = (MOON - CABIN) / 8
    for q, note, held in THEME[:4]: o.keys.add(piano(note, 4, 1.2), CABIN + q * beat + m.rng.normal(0, .015), .52, .1)
    for q, note in ((0, 'D3'), (1, 'A3'), (2, 'Gb4'), (3, 'A3'), (4, 'B2'), (5, 'Gb3'), (6, 'D4'), (7, 'Gb3')): o.keys.add(piano(note, 3.5, 1.4), CABIN + q * beat + m.rng.normal(0, .015), .27, -.25)
    o.pad('D', CABIN, 4 * beat, .42, 700, .8); o.pad('Bm', CABIN + 4 * beat, 4 * beat, .45, 750, .8)
    # And small against the moon it all but comes home.
    for s, note in ((0, 'Gb4'), (.55, 'B4'), (1.35, 'A4'), (1.9, 'E4'), (2.3, 'D4')): o.keys.add(piano(note, 4, 1.2), MOON + s, .5, .1)
    for s, note in ((0, 'G2'), (.55, 'D3'), (1.35, 'A2'), (2.3, 'D3'), (2.34, 'A3')): o.keys.add(piano(note, 4.5, 1.3), MOON + s, .3, -.25)
    o.pad('G', MOON, 1.35, .5, 900, .4); o.pad('A', MOON + 1.35, .95, .5, 900, .3)
    for note, p in (('D2', 0), ('A2', -.4), ('D3', .3), ('Gb3', -.2), ('A3', .4)): o.bows.add(strings(note, CROW - MOON - 1.6, 80, 900, .5, 1.6, 5), MOON + 2.3, .22, p)
    # A crow. The third of the chord slides down, and something rubs against the top of it.
    t = T(CROW - PERCH + .5); w = np.cumsum(hz('Gb4') * 2 ** (-1.5 / 12 * np.clip(t / 1.1, 0, 1))) / SR; o.bows.add(band(sum(2 * ((w * v + m.rng.random()) % 1) - 1 for v in (.997, 1, 1.003)), 200, 2200) * swell(t, .35, 1.3), PERCH, .2, .3)
    o.bows.add(strings('Eb5', CROW - PERCH + .4, 400, 3000, .8, 1, 4, .009), PERCH, .16, -.4); o.keys.add(piano('Eb2', 5), PERCH + .05, .4)
    # ---- and despair again. Its eye.
    o.low.add(strings('D1', CAW - CROW, 28, 140, 1.6, .5, 3, .004), CROW, .3); o.bows.add(strings('Ab6', CAW - CROW - .1, 1200, 6000, 2, .1, 2, .004), CROW + .1, .035, .5)
    o.heart(CROW + .9, .3); o.heart(CROW + 2.1, .4)
    # All of them go up at once.
    o.hit(MURDER, .75, 'Eb1'); o.rise(MURDER, DREAD - MURDER, ('D5', 'Eb5', 'Ab5', 'A5'), 1.1); t = T(DREAD - MURDER)
    for p in (-.8, .8): o.bows.add(band(noise(len(t) / SR), 700, 5000) * (.5 + .5 * np.sin(2 * np.pi * (11 + p) * t)) * (t / t[-1]) ** 1.3, MURDER, .2, p)
    for k in range(3): o.low.add(pick(o.big), DREAD + k * (FIRES - DREAD) / 3, .5 + .15 * k); o.brass.add(b.horns(('D3', 'Eb3', 'E3')[k], .45, 1.5), DREAD + k * (FIRES - DREAD) / 3, .4 + .06 * k, .2)
    beat = (SWARM - FIRES) / 4; o.drive('Dm', FIRES, 4, beat, .9, True); o.rise(FIRES, SWARM - FIRES, ('A4', 'Bb4', 'Eb5', 'E5'), 1); o.roll(FIRES, SWARM - FIRES, 1)
    o.hit(SWARM, 1.35); beat = (GLASS - SWARM) / 12
    for k, name in enumerate(('Dm', 'Eb', 'Dm')): o.drive(name, SWARM + 4 * k * beat, 4, beat, 1.05, True); o.pad(name, SWARM + 4 * k * beat, 4 * beat, 1.1, 2200, .08)
    for q, note, held in ((0, 'D4', 1.5), (1.5, 'Ab4', 2.5), (4, 'G4', 1.5), (5.5, 'Db5', 2.5), (8, 'D5', 1), (9, 'Eb5', 1), (10, 'E5', 1), (11, 'F5', 1)): o.brass.add(b.horns(h.up(note, -12), held * beat, 1.8), SWARM + q * beat, .55, .25); o.bows.add(strings(note, held * beat + .1, 250, 4200, .05, .1, 7, .009), SWARM + q * beat, .46, -.2)
    for k in range(10): s = SWARM + .2 + k * .5; t = T(.5); w = np.cumsum(hz('A5') * 2 ** (m.rng.uniform(-.3, .5) - .9 * t / .5)) / SR; o.near.add(band(2 * (w % 1) - 1, 700, 5000) * swell(t, .03, .35), s, .11, m.rng.uniform(-.9, .9))
    o.hit(GLASS, 1.2, 'Eb1'); beat = (ENGINE - GLASS) / 6; o.drive('Eb', GLASS, 6, beat, 1.1, True); o.rise(GLASS, ENGINE - GLASS, ('Bb4', 'E5', 'A5'), 1.1); o.brass.add(b.horns('Eb3', ENGINE - GLASS, 1.8), GLASS, .5, -.3); o.brass.add(b.horns('A3', ENGINE - GLASS, 1.8), GLASS, .5, .3)
    o.hit(ENGINE, 1.4); o.drive('Dm', ENGINE, 4, (TAIL - ENGINE) / 4, 1.1, True); o.roll(ENGINE + .3, TAIL - ENGINE - .3, 1.1); o.pad('Dm', ENGINE, TAIL - ENGINE, 1.1, 2400, .05)
    # Round and round, and down.
    o.hit(TAIL, 1.3, 'Eb1'); s, k = TAIL, 0
    while s < BLAST - 2.3:
        turn = (s - TAIL) / (GROUND - TAIL); d = .115; note = h.up('D5', (0, 3, 6, 8, 11, 8, 6, 3)[k % 8] - round(14 * turn))
        o.near.add(take(cello, note, .15, 3400, 13), s, .5 if s < FALLS else .3, float(.85 * np.sin(k * np.pi / 4))); o.near.add(take(cello, h.up(note, -13), .15, 2200, 13), s, .36 if s < FALLS else .22, float(-.85 * np.sin(k * np.pi / 4)))
        if k % 4 == 0: o.drums.add(pick(o.tom[(98, 78, 62)[k // 4 % 3]]), s, .6 if s < FALLS else .3, float(.6 * np.sin(k * np.pi / 8)))
        s += d; k += 1
    t = T(GROUND - TAIL); w = np.cumsum(hz('D5') * 2 ** (-2.2 * t / t[-1])) / SR
    for v, p in ((1, -.6), (1.06, .6)): o.bows.add(band(sum(2 * ((w * v * u + m.rng.random()) % 1) - 1 for u in (.995, 1.005)), 120, 3000) * np.minimum(1, t / .2) * (.6 + .4 * np.sin(2 * np.pi * 1.6 * t)), TAIL, .2, p)
    # He falls out of the door, and hope goes with him.
    for s, note, d in ((0, 'A4', .45), (.42, 'D5', 1.05), (1.4, 'E5', .45), (1.8, 'F5', 1.45)):
        o.bows.add(strings(note, d + .15, 280, 4200, .06, .2, 7, .008), FALLS + s, .62, -.1); o.brass.add(b.choir(note, d + .25, .9, .06, .25, 6), FALLS + s, .5, .1); o.brass.add(b.choir(h.up(note, -12), d + .25, .5, .06, .25, 5), FALLS + s, .3, -.2)
    o.pad('Dm', FALLS, 1.4, .9, 1500, .1); o.pad('Bb', CRASH, GROUND - CRASH, 1, 1800, .1); o.roll(CRASH + .3, GROUND - CRASH - .3, 1.1)
    o.hit(GROUND, 1.7); o.brass.add(b.horns('D2', 1.9, 1.8), GROUND, .6); o.brass.add(b.horns('Ab2', 1.9, 1.8), GROUND, .45)
    for k in range(5): o.drums.add(pick(o.tom[62]), GROUND + .35 + .3 * k, .45 - .07 * k)
    o.rise(GROUND + .7, BLAST - GROUND - .7, ('D4', 'Eb4', 'A4'), .9); o.hit(BLAST, 1.8); o.brass.add(b.horns('Eb2', .8, 2), BLAST, .6)
    x = o.mix(); t = np.arange(x.shape[-1]) / SR
    # A hand on the fader: hush before the rescue, quiet in the cabin, and more of the fall than so few can play.
    x = finish(x * np.interp(t, (HUSH - .6, HUSH, ROUNDS - .05, ROUNDS, CABIN - .3, CABIN + .8, PERCH, MURDER, MURDER + .3, TAIL, TAIL + .3, GROUND - .05, GROUND), (1, .6, .6, 1, 1, .55, .6, .8, 1, 1, 1.5, 1.4, 1)))
    x *= np.clip((BLACK - t) / .012, 0, 1)
    ring = np.maximum(0, t - BLACK); on = np.clip(ring / .02, 0, 1) * np.clip((LONG - t) / 1.6, 0, 1)
    return x + (np.sin(2 * np.pi * 49 * t) * .13 + np.sin(2 * np.pi * 51.3 * t) * .1 + np.sin(2 * np.pi * 98.2 * t) * .05 + np.sin(2 * np.pi * 2870 * t) * .007) * on * np.exp(-ring * .35)


def wakes():
    """There is nobody to play it with."""
    o = Stage(10); t = np.arange(o.n) / SR
    o.low.add((np.sin(2 * np.pi * 49 * t) * .6 + np.sin(2 * np.pi * 2870 * t) * .05) * np.exp(-t * .8) * np.minimum(1, t / .3), 0, .4)
    o.low.add(strings('B1', 9, 30, 260, 2, 3.5, 4, .004), .2, .34); o.bows.add(strings('Gb3', 7, 90, 700, 2.4, 3, 5), 1.6, .16, -.4); o.bows.add(strings('D4', 5.5, 120, 900, 2, 3, 5), 3.6, .12, .4)
    for s, note, g in ((1.3, 'Gb4', .7), (2.1, 'B4', .9), (4.1, 'Db5', .65), (4.95, 'D5', .8)): o.keys.add(piano(note, 5, 1.2), s, .6 * g, .15)
    for s, note in ((2.1, 'B2'), (4.95, 'G2')): o.keys.add(piano(note, 5, 1.3), s, .32, -.25)
    x = finish(o.mix()); return x * .55 * np.clip((10 - np.arange(x.shape[-1]) / SR) / 3, 0, 1)


def finish(x):
    """The quiet stays quiet, and only the peaks are rounded."""
    f = np.fft.rfftfreq(x.shape[-1], 1 / SR); x = np.array([np.fft.irfft(np.fft.rfft(side) * f ** 4 / (f ** 4 + 30 ** 4), x.shape[-1]) for side in x])
    return np.tanh(x / np.percentile(np.abs(x), 99.7) * 1.15) * .88


# Seconds, from SHOTS and BEATS in src/data/rescue.ts.
SLAP, HANDS, FACADE, POUR, CLICK, CLOSING, HUSH = 3.1, 4.6, 7.8, 12.2, 17.9, 19.2, 21.6
ROUNDS, REVEAL, MOW, LANDS, TOUCH, RUN, GRAB, LIFTS, DROPPED, AWAY, CABIN, MOON, PERCH = 23., 26., 33.6, 37.4, 41.2, 42.4, 46.4, 47.6, 51.4, 52.6, 57.4, 63., 66.6
CROW, CAW, MURDER, DREAD, FIRES, SWARM, GLASS, ENGINE, TAIL, FALLS, CRASH, GROUND, BLAST, BLACK = 68.4, 71.6, 72.4, 75.6, 77., 78.4, 83.6, 86., 87.6, 90.8, 92.2, 94., 96.2, 97.
PARTS = {'rescue-score': score, 'rescue-wakes': wakes}


def compose(name, folder):
    m.rng = np.random.default_rng(list(PARTS).index(name) + 211)
    m.save(name, PARTS[name](), folder, 0)


if __name__ == '__main__':
    if '--' in sys.argv:
        folder, *names = sys.argv[sys.argv.index('--') + 1:]
        m.pack(folder, *(names or PARTS))
    else:
        for name in sys.argv[2:] or PARTS: compose(name, sys.argv[1])
