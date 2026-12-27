"""Composes the music that belongs to one level each, in src/assets/sounds/music. Like music.py, whose instruments it plays, it is all sums and belongs to nobody else.

    python art/level_music.py "scratch folder" [part...]                       composes the parts (needs numpy)
    blender --background --python art/level_music.py -- "scratch folder" [part...]   packs them into the game as ogg

The first level and the waves have the piece in music.py. Each level here has three layers as that one does, calm, tension and fight,
96 seconds long and on one beat and one set of chords:
garage is concrete, strip lights and machines, forest is low strings, wood and fire, town is a banjo, a fiddle and the organ of an empty church,
and sewer is slime, pipes and small feet, with three beats inside every beat.
Nothing here may knock or ring like a cowbell, which Brandon does not like.
"""
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import boss_music as b
import hauler_music as h
import music as m
from music import CHORD, NOTE, SR, T, Track, band, bass, bowed_metal, braam, cello, clang, drum, guitar, hz, noise, piano, saw, strings, swell, take, tick, tones

N = 96 * SR
CHORD.update({'Fm': 'F Ab C', 'Db': 'Db F Ab', 'Gb': 'Gb Bb Db', 'Bbm': 'Bb Db F', 'Cm': 'C Eb G', 'Ab': 'Ab C Eb', 'Bm': 'B D Gb', 'Gbm': 'Gb A Db', 'D': 'D Gb A', 'E': 'E Ab B', 'Ebm': 'Eb Gb Bb'})


def pick(takes): return takes[m.rng.integers(len(takes))]
def low_root(c): return c[0] + ('1' if NOTE[c[0]] >= NOTE['Gb'] else '2')
def swings(rate, d=96): return round(rate * d) / d  # Whole turns in the loop, so it meets itself.


class Song:
    """`beats` a minute and two bars to a chord."""
    def __init__(self, beats, chords, verse):
        self.beat, self.bar, self.s16 = 60 / beats, 240 / beats, 15 / beats
        self.hold, self.chords, self.verse = 2 * self.bar, chords.split(), verse
        assert abs(self.hold * len(self.chords) - 96) < 1e-6 and len(self.chords) % verse == 0

    def __iter__(self):
        """Number, where it starts, notes, which verse, and where in it."""
        for i, name in enumerate(self.chords): yield i, i * self.hold, tones(name), i // self.verse, i % self.verse


# ---- the garage: F minor, 120 beats a minute, 48 bars in three verses
GARAGE = Song(120, 'Fm Fm Db Fm Bbm Db Gb C  Fm Ab Db Gb Bbm Fm Gb C  Fm Gb Fm Db Bbm Gb C C', 8)


def glass(note, d=3.2, wear=.004):
    """An electric piano with water in it."""
    t = T(d); f = hz(note); x = 0
    for side in (-wear, wear): x = x + np.sin(2 * np.pi * f * (1 + side) * t + 1.6 * np.exp(-t * 5) * np.sin(2 * np.pi * f * 7 * t) + .5 * np.sin(2 * np.pi * f * t))
    return x * .5 * np.exp(-t * 1.7) * np.minimum(1, t / .003) * np.minimum(1, (d - t) * 6)


def drip():
    t = T(.22); f = m.rng.uniform(900, 1700); return np.sin(2 * np.pi * f * (t + 1.6 * t * t)) * np.exp(-t * 32) * np.minimum(1, t / .002)


def pulse(note, d, bright):
    """The same key of a cheap machine, over and over."""
    t = T(d); x = saw(hz(note), t, 2, .003) + saw(hz(note) * 2.003, t, 1) * .5
    return np.tanh((band(x, 35, bright * .35) + band(x, 60, bright) * np.exp(-t * 18)) * 1.5) * np.minimum(1, t / .003) * np.minimum(1, (d - t) / .02)


def garage_calm():
    low, keys, drops, pad = (Track(N) for _ in range(4)); t = np.arange(N) / SR
    # Strip lights: mains hum, and one tube about to go.
    hum = sum(np.sin(2 * np.pi * f * t) * g for f, g in ((60, .5), (120, .6), (240, .2), (360, .12)))
    flick = np.interp(t, np.arange(0, 96.01, .25), np.append(np.where(m.rng.random(384) < .1, .35, 1), 1.))
    low.add(hum * flick, 0, .11); low.add(np.sin(2 * np.pi * swings(43.7) * t) * (.7 + .3 * np.sin(2 * np.pi * swings(.06) * t)), 0, .3)
    # A few cold notes, always falling, and the echo of them from the floor below.
    PHRASE = [(0, 2, 5), (3, 1, 5), (6, 0, 5), (11, 2, 4)], [(0, 1, 5), (4, 2, 4), (9, 0, 5)], [(2, 0, 5), (5, 2, 4), (8, 1, 4)], [(0, 2, 5), (3, 1, 5), (6, 2, 4), (10, 0, 4), (13, 1, 4)]
    for i, s, c, verse, at in GARAGE:
        for n, (note, g) in enumerate(((c[0] + '2', .8), (c[2] + '2', .6), (c[1] + '3', .45))): pad.add(strings(note, 4 + 2.4, 60, 430 + 60 * verse, 2.2, 2.2, 4, .003), s - 1.2, .28 * g, (-.6, .6, 0)[n])
        if at == 7 and verse < 2: continue
        for e, n, o in PHRASE[(i + verse) % 4]:
            note = c[n] + str(o)
            keys.add(take(glass, note), s + e * GARAGE.beat / 2, .3, -.2)
            for k in (1, 2, 3): keys.add(take(glass, note), s + e * GARAGE.beat / 2 + k * .75, .3 * .42 ** k, .7 * (-1) ** k)
    for _ in range(46): drops.add(drip(), m.rng.random() * 96, .12 * (.3 + m.rng.random()), m.rng.uniform(-.95, .95))
    for s, f, p in ((9, 233, -.8), (31, 277, .8), (52, 208, -.6), (77, 311, .7)): drops.add(bowed_metal(f, 10), s, .045, p)
    for s in (14.5, 46.5, 78.5): drops.add(clang(1.8), s, .1, .8)  # A door, somewhere below.
    return low.x + pad.hall(3, .4).x + keys.hall(4.5, .55).x + drops.hall(6, .9, 200, 4500, .5).x


def garage_tension():
    low, arp, air, drums = (Track(N) for _ in range(4)); ORDER = (0, 0, 2, 0, 1, 0, 2, 1, 0, 0, 2, 0, 1, 2, 0, 1)
    for i, s, c, verse, at in GARAGE:
        for step in range(32):
            here = s + step * GARAGE.s16
            if step % 2 == 0 or verse == 2: low.add(take(pulse, c[0] + ('1' if NOTE[c[0]] > 4 else '2'), GARAGE.s16 * .92, 400 + 110 * at), here, .5 if step % 4 == 0 else .34)
            n = ORDER[step % 16]
            arp.add(take(pulse, c[n] + ('4' if step % 8 in (4, 7) else '3'), .1, 1300 + 220 * at), here, .17 if step % 4 else .25, (-.6, .6)[step % 2])
            if step % 4 == 2: drums.add(tick(5600, 90), here, .16, .4)
            if step % 16 in (0, 6, 10): drums.add(drum(50, .35, .9, 12, .3, 900), here, .5)
            if step % 32 in (12, 28, 31): drums.add(take(clang, .5), here, .07, -.5)
        for note, p in ((c[0] + '4', -.7), (h.up(c[0] + '4', 1) if at % 4 == 3 else c[1] + '4', .7)): air.add(strings(note, 4.8, 300, 1700, 3, .9, 4) * (.6 + .4 * np.sin(2 * np.pi * 8 * T(4.8))), s - .3, .16, p)
        if at % 4 == 3: air.add(band(noise(4), 400, 5000) * (T(4) / 4) ** 3, s, .14)
    return low.x + arp.hall(1.3, .35).x + air.hall(3, .5).x + drums.hall(2.2, .4).x


def garage_fight():
    drums, iron, axes, arp, brass = (Track(N) for _ in range(5))
    kick, snare, bang = [drum(53, .34, 1.7, 12, .9, 3400) for _ in range(3)], [np.tanh(band(noise(.36), 260, 7000) * np.exp(-T(.36) * 16) * 1.5 + drum(178, .36, .5, 18, .6)) for _ in range(4)], [clang(1.1) for _ in range(5)]
    RIFFS = ({0: 0, 2: 0, 3: 0, 6: 0, 8: 0, 11: 0, 14: 1}, {0: 0, 1: 0, 3: 0, 4: 0, 6: 0, 7: 0, 9: 0, 10: 0, 12: 3, 14: 1}, {0: 0, 3: 0, 6: 0, 8: 6, 11: 5, 14: 1})
    for i, s, c, verse, at in GARAGE:
        low = low_root(c); riff = RIFFS[verse]; order = [*riff, 16]
        for step in range(32):
            here, q, hard = s + step * GARAGE.s16 + m.rng.normal(0, .0012), step % 16, .88 + .12 * m.rng.random()
            fill = at % 4 == 3 and step >= 24
            if q % 4 == 0 or (verse and q in (7, 14)): drums.add(pick(kick), here, .78 * hard)  # Four to the bar, like a press.
            if q in (4, 12): drums.add(pick(snare), here, .46 * hard)
            if q in (3, 6, 11): iron.add(pick(bang), here, .2 * hard, (-.6, .6)[step // 16])
            if fill: drums.add(pick(snare), here, .1 + .04 * (step - 24)); iron.add(pick(bang), here, .12, .8 - .2 * (step - 24))
            iron.add(tick(5400 if step % 4 else 4200, 95), here, .12 if step % 2 == 0 else .06, .4)
            if q in riff: axes.add(take(guitar, h.up(low, riff[q]), round(min(3, order[order.index(q) + 1] - q) * GARAGE.s16, 4), 4 if riff[q] else 15), here, .42 if riff[q] or q == 0 else .35)
            if at >= 4: arp.add(take(pulse, c[(0, 1, 2, 1)[step % 4]] + '4', .1, 3600), here, .13, (-.5, .5)[step % 2])
        if at % 4 == 0: brass.add(braam(c[0] + '1'), s, .46); drums.add(drum(38, 1.5, 2.2, 2.8, 1.3, 1200), s, .6)
    return drums.hall(1, .26, 90, 5000).x + iron.hall(2.4, .45).x + axes.hall(.7, .16).x + arp.hall(1.3, .3).x + brass.hall(2.6, .4).x


# ---- the woods: B minor, 80 beats a minute, 32 bars in two verses
FOREST = Song(80, 'Bm Bm G Em Bm D A Gbm  Em Bm G C Em G Gbm Gbm', 8)


def reed(note, d):
    """A low wooden pipe with more breath than note."""
    t = T(d); f = hz(note) * (1 + .006 * np.sin(2 * np.pi * 4.3 * t) * np.clip((t - .5) / .8, 0, 1)); w = 2 * np.pi * np.cumsum(f) / SR
    x = sum(g * np.sin(w * k) for k, g in ((1, 1), (2, .12), (3, .4), (5, .16), (7, .06)))
    return (x * .6 + band(noise(d), hz(note) * .8, hz(note) * 3.5) * .5) * swell(t, .35, .6)


def log(f, d=.3):
    """A fallen trunk, struck with a branch. It must not ring: Brandon heard a cowbell in the one that did."""
    t = T(d); thud = np.sin(2 * np.pi * np.cumsum(f * (1 + .5 * np.exp(-t * 70))) / SR) * np.exp(-t * 26)
    return np.tanh((thud + band(noise(d), 120, 900) * np.exp(-t * 60) * .9) * 1.3) * np.minimum(1, (d - t) * 30)


def twig():
    """Dry and small, underfoot."""
    t = T(.07); return band(noise(.07), 1200, 5500) * (np.exp(-t * 190) + .5 * np.where(t > .016, np.exp(-np.maximum(0, t - .016) * 240), 0))


def creak(d=1.6):
    """A trunk that has stood a hundred years and is about to stop."""
    t = T(d); rate = 24 + 30 * np.sin(np.pi * t / d) ** 2 * m.rng.uniform(.6, 1.2); teeth = np.diff(np.floor(np.cumsum(rate) / SR), prepend=0)
    ring = np.exp(-T(.05) * 90) * band(noise(.05), 180, 800) * 1.4
    return np.convolve(teeth, ring)[:len(t)] * swell(t, .3, .5)


def embers(n, many):
    """Crackle, a little at a time."""
    x = np.zeros((2, n)); snap = [band(noise(.03), 900, 7000) * np.exp(-T(.03) * m.rng.uniform(150, 400)) for _ in range(12)]
    for _ in range(many):
        i = (m.rng.integers(n) + np.arange(len(snap[0]))) % n; g = m.rng.exponential(.3); p = m.rng.random(); k = m.rng.integers(12)
        x[0, i] += snap[k] * g * p; x[1, i] += snap[k] * g * (1 - p)
    return x


def forest_calm():
    low, pad, solo, far = (Track(N) for _ in range(4)); t = np.arange(N) / SR
    low.add(sum(np.sin(2 * np.pi * swings(f) * t) * g for f, g in ((30.9, .6), (61.7, .7), (62, .5), (92.5, .15))) * (.7 + .3 * np.sin(2 * np.pi * swings(.05) * t)), 0, .26)
    low.add(band(m.rng.standard_normal(N), 70, 380) * (.45 + .55 * np.sin(2 * np.pi * swings(.07) * t) ** 2), 0, .1)  # Fire a long way off, breathing.
    low.add(embers(N, 700), 0, .22)
    for i, s, c, verse, at in FOREST:
        for n, (note, g) in enumerate(((c[0] + '2', .9), (c[2] + '2', .7), (c[1] + '3', .5), (c[0] + '4', .16))): pad.add(strings(note, 6 + 2.6, 55, 560, 2.4, 2.4, 6, .006), s - 1.3, .3 * g, (-.5, .5, -.1, .7)[n])
    # The song is slow and stays low. Bar, beat, note, beats.
    for bar, q, note, beats, g in ((2, 0, 'Gb4', 3, .9), (2, 3, 'E4', 1, .7), (3, 0, 'D4', 4, .8), (6, 0, 'D4', 2, .7), (6, 2, 'E4', 2, .8), (7, 0, 'B3', 4, .8), (10, 0, 'A4', 3, .9), (10, 3, 'Gb4', 1, .7), (11, 0, 'D4', 4, .8), (14, 0, 'Db4', 6, .7),
                                   (17, 0, 'B4', 4, .9), (18, 0, 'A4', 2, .8), (18, 2, 'Gb4', 5, .8), (22, 0, 'G4', 3, .9), (22, 3, 'Gb4', 1, .7), (23, 0, 'E4', 4, .8), (26, 0, 'D4', 3, .8), (26, 3, 'C4', 1, .7), (27, 0, 'B3', 4, .8), (29, 0, 'A3', 2, .7), (29, 2, 'Db4', 5, .8)):
        solo.add(reed(note, beats * FOREST.beat + .5), bar * FOREST.bar + q * FOREST.beat, .26 * g, -.2)
    for s, note in ((0, 'B2'), (12, 'G2'), (24, 'B2'), (36, 'A2'), (48, 'E2'), (60, 'G2'), (72, 'E3'), (84, 'Gb2')): solo.add(h.pluck(note, 4, .5), s, .24, .35)
    for s, p in ((8, -.8), (27, .7), (44, -.5), (58, .9), (81, -.9)): far.add(creak(m.rng.uniform(1.2, 2.2)), s, .1, p)
    for s, f, p in ((18, 247, .8), (40, 185, -.8), (68, 294, .6), (88, 220, -.7)): far.add(bowed_metal(f, 11), s, .035, p)
    return low.x + pad.hall(4, .5).x + solo.hall(4, .55).x + far.hall(5, .8, dry=.6).x


def forest_tension():
    low, bows, sticks, air = (Track(N) for _ in range(4))
    for i, s, c, verse, at in FOREST:
        for step in range(48):  # Three to the half beat: it hurries without getting anywhere.
            here = s + step * FOREST.beat / 6 + m.rng.normal(0, .004); q = step % 12
            if q in ((0, 2, 3, 5, 6, 9, 10) if verse else (0, 3, 5, 6, 9)): bows.add(take(cello, c[(0, 2, 0, 1)[(step // 3) % 4]] + ('3' if q in (5, 10) else '2'), .24, 1200 + 90 * at, 10), here, .52 if q in (0, 6) else .36, -.35)
            if q in (0, 4, 6, 8, 11): sticks.add(take(log, (92, 108, 124)[step % 3]), here, .34 if q % 6 else .46, (.7, -.2, .3)[step % 3])
            if q in (2, 5, 8, 11): sticks.add(take(twig), here, .3, (-.7, .5)[step % 2])
            if q % 6 == 0: low.add(take(bass, c[0] + ('1' if NOTE[c[0]] > 1 else '2'), .6, 240 + 40 * at), here, .55)
        for beat in range(0, 8, 2): low.add(drum(47, .6, .7, 7, .3, 900), s + beat * FOREST.beat, .5); low.add(drum(44, .5, .6, 9, .2, 900), s + (beat + 1 / 3) * FOREST.beat, .3)
        for note, p in ((c[0] + '4', -.7), (c[1] + '4', .7)): air.add(strings(note, 7, 220, 1500, 4, 1.2, 5) * (.55 + .45 * np.sin(2 * np.pi * 7 * T(7))), s - .4, .17, p)
        if at % 4 == 3:
            for note, p in ((c[2] + '4', -.4), (h.up(c[2] + '4', 1), .4)): air.add(strings(note, 6, 300, 1700, 5.5, .1, 6, .012) * (T(6) / 6) ** 2, s, .26, p)
            sticks.add(creak(2), s + 3, .16, .6)
    return low.x + bows.hall(1.5, .35).x + sticks.hall(1.8, .4).x + air.hall(3.2, .5).x + embers(N, 2200) * .3


def forest_fight():
    drums, sticks, axes, brass, bows = (Track(N) for _ in range(5))
    big = [drum(56, .9, 1.1, 5.5, 1, 2400) for _ in range(3)]; tom = {f: [drum(f, .6, .8, 8) for _ in range(3)] for f in (72, 90, 112)}; boom = [drum(40, 1.6, 2, 2.8, 1.3, 1300) for _ in range(2)]
    crash = [np.tanh(band(noise(.7), 300, 6000) * np.exp(-T(.7) * 8) * 1.2 + drum(140, .7, .6, 11, .7)) for _ in range(3)]
    GO = ((0, 3, 4, 6, 9, 10), (0, 2, 3, 5, 6, 8, 9, 11))
    HORN = [[(0, 0, 3), (3, 7, 1), (4, 6, 4)], [(0, 3, 3), (3, 2, 1), (4, 0, 4)], [(0, 7, 3), (3, 8, 1), (4, 7, 4)], [(0, 3, 2), (2, 2, 2), (4, 1, 4)]]
    for i, s, c, verse, at in FOREST:
        low = low_root(c)
        for step in range(48):
            here, q, hard = s + step * FOREST.beat / 6 + m.rng.normal(0, .003), step % 12, .85 + .15 * m.rng.random()
            fill = at % 4 == 3 and step >= 36
            if q in GO[verse] and not fill: drums.add(pick(big), here, (.75 if q % 6 == 0 else .5) * hard, (-.2, .2)[step % 2])
            if q == 6 and not fill: drums.add(pick(crash), here, .42 * hard, .1)
            if fill: drums.add(pick(tom[(112, 90, 72)[(step - 36) // 4]]), here, (.35 + .035 * (step - 36)) * hard, .6 - .1 * (step - 36))
            elif q in (1, 4, 7, 11): drums.add(pick(tom[(72, 90, 112)[step % 3]]), here, .28 * hard, (.6, -.6)[step % 2])
            if q % 2 == 0: sticks.add(take(twig), here, (.42 if q % 6 == 0 else .28) * hard, (.6, -.6, 0)[step // 2 % 3])
            if q in (0, 2, 3, 5, 6, 8, 9) and at >= 2: axes.add(take(guitar, low, .13 if q % 6 else .26, 14 if q % 6 else 6), here, .42 if q % 6 == 0 else .3)
            if step % 2 == 0: bows.add(take(cello, c[(0, 1, 2, 1, 0, 2)[step // 2 % 6]] + '4', .2, 2300, 13), here, .15, -.5)
        for q, half, beats in HORN[at % 4]:
            for o, g in ((-1, .42), (0, .3)): brass.add(b.horns(h.up(c[0] + ('3' if NOTE[c[0]] < 6 else '2'), half + 12 * o + 12), beats * FOREST.beat * .97, 1.1), s + q * FOREST.beat, g, (-.2, .3)[o])
        if at % 2 == 0: drums.add(pick(boom), s, .7); brass.add(braam(c[0] + '1', 4), s, .34)
    return drums.hall(1.9, .36, 60, 4500).x + sticks.hall(1.5, .4).x + axes.hall(.8, .18).x + brass.hall(2.8, .45).x + bows.hall(1.6, .4).x


# ---- the town: A minor with a raised sixth, 100 beats a minute, 40 bars in five verses
TOWN = Song(100, 'Am Am G Am  Am C D Am  F C G Am  Am G Dm E  Am D F E', 4)


def banjo(note, d=.9):
    """Skin, steel and no patience."""
    t = T(d); f = hz(note); x = 0
    for n in range(1, 18): x = x + np.sin(2 * np.pi * f * n * np.sqrt(1 + .00025 * n * n) * t + 6 * m.rng.random()) * abs(np.sin(np.pi * n * .11)) * n ** -.35 * np.exp(-t * (4.5 + .75 * n))
    skin = (np.sin(2 * np.pi * 330 * t) + .6 * np.sin(2 * np.pi * 505 * t)) * np.exp(-t * 45) * .7
    return band(np.tanh((x * .5 + skin + band(noise(d), 1500, 7000) * np.exp(-t * 200) * .6) * .9), 170, 6000) * np.minimum(1, (d - t) * 20)


def fiddle(path, d, rough=.12):
    """`path` is seconds and notes. An old man, a bow that needs rosin, and no vibrato until it hurts."""
    t = T(d); at, to = zip(*[(s, np.log2(hz(n))) for s, n in path])
    f = 2 ** (np.interp(t, at, to) + (.007 * np.sin(2 * np.pi * 5.4 * t) * np.clip((t - .4) / .5, 0, 1) + .0016 * np.interp(t, np.arange(0, d + .1, .05), m.rng.standard_normal(len(np.arange(0, d + .1, .05))))))
    w = np.cumsum(f) / SR; x = 2 * ((w + m.rng.random()) % 1) - 1 + noise(d) * rough
    return (band(x, 230, 3200) + .8 * band(x, 420, 620) + .7 * band(x, 1000, 1500)) * .6 * swell(t, .12, .25) * (1 + .12 * np.sin(2 * np.pi * 3.1 * t))


def organ(note, d):
    """Pumped by foot in a church with no roof. Two of its reeds have warped."""
    t = T(d); f = hz(note); x = 0
    for det, g in ((1, 1), (1.0065, .7), (2.004, .35), (.5, .4)): x = x + g * sum(np.sin(2 * np.pi * f * det * n * t + 6 * m.rng.random()) / n for n in (1, 2, 3, 4, 5, 6))
    return band(x, 90, 1500) * .35 * swell(t, .5, .8) * (.85 + .15 * np.sin(2 * np.pi * .55 * t + 6 * m.rng.random()))


def boards():
    """A boot on a porch."""
    t = T(.4); return np.tanh((drum(72, .4, .7, 13, .9, 1500) + sum(np.sin(2 * np.pi * f * t) * np.exp(-t * 30) for f in (168, 243, 391)) * .35) * 1.2)


def town_calm():
    pump, strings_, bow, low, far = (Track(N) for _ in range(5)); t = np.arange(N) / SR; B, Q = TOWN.bar, TOWN.beat
    low.add(sum(np.sin(2 * np.pi * swings(f) * t) * g for f, g in ((55, .8), (55.3, .5), (82.5, .3), (110, .2))) * (.7 + .3 * np.sin(2 * np.pi * swings(.05) * t)), 0, .13)
    low.add(band(m.rng.standard_normal(N), 180, 700) * (.4 + .6 * np.sin(2 * np.pi * swings(.045) * t) ** 2), 0, .05)  # Wind through the screen doors.
    for i, s, c, verse, at in TOWN:
        for n, (note, g) in enumerate(((c[0] + '2', .8), (c[2] + '3', .5), (c[1] + '3', .4))): pump.add(organ(note, TOWN.hold + 1.2), s - .6, .15 * g, (-.3, .5, 0)[n])
        # Somebody remembers half a banjo tune. Eighths, which note of the chord, octave.
        for e, n, o in ([(0, 0, 3), (3, 2, 3), (4, 0, 4), (6, 1, 4), (7, 0, 4)], [(0, 0, 3), (2, 2, 3), (3, 0, 4), (10, 2, 3), (11, 1, 4)], [(1, 1, 4), (2, 0, 4), (4, 2, 3), (8, 0, 3)], [(0, 0, 3), (5, 2, 3), (6, 0, 4)])[(i + verse) % 4]:
            strings_.add(banjo(c[n] + str(o), 1.4), s + e * Q / 2 + m.rng.normal(0, .02), .34, .3)
    # The fiddle has the tune. Bar, seconds and notes, how long.
    for bar, path, d in ((4, [(0, 'E4'), (1.1, 'E4'), (1.25, 'G4'), (2.3, 'G4'), (2.45, 'A4'), (4.4, 'A4')], 4.6), (6, [(0, 'G4'), (1, 'G4'), (1.15, 'E4'), (2.2, 'D4'), (2.35, 'C4'), (4.4, 'C4')], 4.6), (12, [(0, 'A4'), (.2, 'B4'), (1.2, 'B4'), (1.35, 'D5'), (2.4, 'D5'), (2.6, 'Gb4'), (4.3, 'Gb4')], 4.5), (14, [(0, 'E4'), (4, 'E4'), (4.4, 'Eb4')], 4.5),
                         (16, [(0, 'A4'), (1.4, 'C5'), (2.6, 'C5'), (2.8, 'G4'), (4.5, 'G4')], 4.7), (22, [(0, 'D4'), (.15, 'E4'), (4.2, 'E4')], 4.4), (28, [(0, 'F4'), (1.3, 'F4'), (1.5, 'D4'), (2.7, 'D4')], 3), (30, [(0, 'B3'), (2, 'B3'), (2.4, 'Ab3'), (4.2, 'Ab3')], 4.5), (33, [(0, 'E5'), (1.1, 'E5'), (1.3, 'D5'), (2.4, 'Gb4'), (4.4, 'Gb4')], 4.6), (37, [(0, 'C5'), (1, 'C5'), (1.2, 'B4'), (2.4, 'B4'), (2.7, 'Ab4'), (5.5, 'Ab4')], 5.8)):
        bow.add(fiddle(path, d), bar * B, .19, -.35)
    for s, f, p in ((7, 220, .8), (29, 330, -.8), (51, 247, .7), (74, 294, -.7)): far.add(bowed_metal(f, 9), s, .04, p)
    return low.x + pump.hall(3.5, .5).x + strings_.hall(2.2, .3).x + bow.hall(4.5, .55).x + far.hall(5, .8, dry=.5).x


def town_tension():
    roll, low, feet, bow = (Track(N) for _ in range(4)); s16 = TOWN.s16; boot = [boards() for _ in range(4)]
    ROLLS = ((0, 2, 1, 3, 0, 2, 1, 3, 0, 2, 1, 3, 0, 1, 2, 3), (0, 3, 2, 1, 0, 3, 0, 2, 1, 3, 0, 2, 1, 3, 2, 3))
    for i, s, c, verse, at in TOWN:
        neck = (c[0] + '3', c[1] + ('3' if NOTE[c[1]] > NOTE[c[0]] else '4'), c[2] + ('3' if NOTE[c[2]] > NOTE[c[0]] else '4'), 'A4')  # The short string never changes.
        for step in range(32):
            here = s + step * s16 + m.rng.normal(0, .005)
            if verse or at or step % 2 == 0: roll.add(take(banjo, neck[ROLLS[verse % 2][step % 16]], .5), here, .42 if step % 4 == 0 else .28, .3)
            if step % 8 == 0: feet.add(pick(boot), here, .75)
            if step % 8 == 4: feet.add(pick(boot), here, .4, .2); feet.add(h.clap(), here, .16 + .04 * verse, -.3)
            if step % 8 in (0, 6): low.add(take(bass, (c[0] if step % 16 < 8 else c[2]) + ('1' if NOTE[c[0] if step % 16 < 8 else c[2]] > 3 else '2'), .42, 300 + 30 * verse), here, .6 if step % 8 == 0 else .36)
            if step % 2 == 0: feet.add(tick(4600, 75), here, .08 if step % 4 else .12, .6)
        # Two strings of the fiddle at once, sawing, and never quite the same note.
        t = T(TOWN.hold + .6); saw_ = .5 + .5 * np.abs(np.sin(np.pi * t / (2 * s16)))
        for note, p in ((c[0] + '4', -.6), (h.up(c[0] + '4', 1) if at == 3 else c[2] + '4', -.2)): bow.add(fiddle([(0, note), (5, note)], TOWN.hold + .6, .3) * saw_ * (.6 + .4 * t / t[-1]), s - .1, .15 if at < 3 else .22, p)
    return roll.hall(1.2, .22).x + low.x + feet.hall(1.1, .3).x + bow.hall(2.4, .4).x


def town_fight():
    drums, axes, roll, bow, iron = (Track(N) for _ in range(5)); s16 = TOWN.s16
    kick, snare, boot = [drum(52, .4, 1.6, 10, .9, 3200) for _ in range(3)], [np.tanh(band(noise(.45), 220, 6500) * np.exp(-T(.45) * 13) * 1.4 + drum(160, .45, .5, 15, .7)) for _ in range(4)], [boards() for _ in range(4)]
    tom = {f: [drum(f, .6, .8, 8) for _ in range(3)] for f in (68, 84, 104)}
    # The guitars play the banjo's roll as if they hated it.
    RIFFS = ({0: 0, 3: 0, 4: 3, 6: 0, 7: 0, 8: 5, 10: 3, 11: 0, 14: -2}, {0: 0, 2: 0, 3: 0, 4: 3, 6: 0, 8: 0, 10: 0, 11: 0, 12: 5, 14: 3})
    REEL = (0, 2, 3, 2, 7, 5, 3, 2, 0, 2, 3, 5, 7, 10, 9, 7, 12, 10, 9, 7, 10, 9, 7, 5, 3, 5, 7, 3, 2, 3, 2, -2)
    for i, s, c, verse, at in TOWN:
        low = low_root(c); riff = RIFFS[verse % 2]; order = [*riff, 16]
        for step in range(32):
            here, q, hard = s + step * s16 + m.rng.normal(0, .003), step % 16, .85 + .15 * m.rng.random(); fill = at == 3 and step >= 24
            if q in ((0, 3, 6, 8, 11) if verse % 2 else (0, 6, 8, 14)) and not fill: drums.add(pick(kick), here, .8 * hard)
            if q in (4, 12) and not fill: drums.add(pick(snare), here, .5 * hard); drums.add(h.clap(), here, .3, -.3); iron.add(take(clang, .8), here, .12, .5)
            if q in (0, 8): drums.add(pick(boot), here, .5)
            if fill: drums.add(pick(tom[(104, 84, 68)[(step - 24) // 3]]), here, (.38 + .05 * (step - 24)) * hard, .6 - .16 * (step - 24))
            elif q in (2, 7, 10, 15): drums.add(pick(tom[(68, 84, 104)[step % 3]]), here, .26 * hard, (.5, -.5)[step % 2])
            if step % 2 == 0: iron.add(tick(5000 if step % 4 else 3800, 70), here, .1 if step % 4 else .15, .4)
            if q in riff: axes.add(take(guitar, h.up(low, riff[q]), round(min(3, order[order.index(q) + 1] - q) * s16, 4), 5 if riff[q] else 14), here, .42 if riff[q] or q == 0 else .34)
            roll.add(take(banjo, (c[0] + '4', c[2] + '4', 'A4', c[1] + '4')[step % 4], .4), here, .2, .55)
            # A reel, far too fast for what is going on. Always the same, whatever the chord does.
            if verse in (1, 2, 4): bow.add(take(fiddle, ((0, h.up('A4', REEL[step])), (.2, h.up('A4', REEL[step]))), .19, .35), here, .34 if step % 4 else .44, -.45)
        if at == 0: iron.add(braam(c[0] + '1'), s, .5); drums.add(drum(38, 1.6, 2.2, 2.7, 1.4, 1200), s, .6)
    return drums.hall(1, .28, 80, 5000).x + axes.hall(.7, .15).x + roll.hall(1, .2).x + bow.hall(1.5, .35).x + iron.hall(1.7, .4).x


# ---- the sewers: G minor, 90 beats a minute and each of them in three, 36 bars in three verses
SEWER = Song(90, 'Gm Gm Ab Gm Db Ab  Gm Ebm Gm Fm Db D  Gm Ab Gm Bbm Db D', 6)
THIRD = 60 / 90 / 3


def pipe(path, d):
    """Something breathing through a drain as wide as a man. `path` is seconds and notes, and it slides between them."""
    t = T(d); at, to = zip(*[(s, np.log2(hz(n))) for s, n in path]); w = 2 * np.pi * np.cumsum(2 ** np.interp(t, at, to) * (1 + .008 * np.sin(2 * np.pi * 3.4 * t))) / SR
    x = sum(np.sin(w * k + k) * g for k, g in ((1, 1), (2, .15), (3, .55), (5, .34), (7, .2), (9, .1)))
    return np.tanh(x * (.8 + .25 * np.sin(2 * np.pi * 23 * t)) + band(noise(d), 90, 700) * .5) * swell(t, .25, .45)


def plop():
    """A drop into something thicker than water. It slides up and never rings."""
    d = .3; t = T(d); f = m.rng.uniform(130, 330); return np.sin(2 * np.pi * np.cumsum(f * (1 + 1.5 * (t / d) ** 1.4)) / SR) * np.exp(-t * 20) * np.minimum(1, t / .006) + band(noise(d), 300, 1800) * np.exp(-t * 70) * .3


def squelch(d=.34, low=180, high=2600):
    """A boot coming out of it."""
    t = T(d); x = noise(d); k = np.clip(t / d * 1.5, 0, 1); lumps = .55 + .45 * np.sin(2 * np.pi * np.cumsum(34 + 60 * t / d) / SR)
    return np.tanh((band(x, low, low * 4) * (1 - k) + band(x, low * 4, high) * k) * lumps * 2.4) * np.minimum(1, t / .004) * np.exp(-t * 9) * np.minimum(1, (d - t) * 20)


def feet(n, many, runs):
    """Roaches: `many` dry little legs in each of `runs` rushes from one side to the other."""
    x = np.zeros((2, n)); legs = [band(noise(.012), 2600, 9500) * np.exp(-T(.012) * m.rng.uniform(320, 700)) for _ in range(14)]
    for _ in range(runs):
        s, d, a, z = m.rng.random() * n, m.rng.uniform(.8, 2.6) * SR, m.rng.random(), m.rng.random()
        for u in np.sort(m.rng.beta(2, 2, many)):
            i = (int(s + u * d) + np.arange(len(legs[0]))) % n; p = a + (z - a) * u; g = m.rng.uniform(.3, 1); leg = legs[m.rng.integers(14)]
            x[0, i] += leg * g * (1 - p); x[1, i] += leg * g * p
    return x


def squeal(note, d=.7):
    """A rat, or a bow that wishes it were."""
    t = T(d); f = hz(note) * (1 + .09 * np.sin(np.pi * t / d) + .02 * np.sin(2 * np.pi * 27 * t)); w = np.cumsum(f) / SR
    return band(2 * (w % 1) - 1 + noise(d) * .3, 1500, 6500) * swell(t, .05, .25)


def sewer_calm():
    low, pad, solo, wet = (Track(N) for _ in range(4)); t = np.arange(N) / SR
    low.add(sum(np.sin(2 * np.pi * swings(f) * t) * g for f, g in ((49, .7), (49.3, .5), (73.4, .2))) * (.65 + .35 * np.sin(2 * np.pi * swings(.0625) * t)), 0, .28)
    for k in (0, 1): low.add(np.roll(band(m.rng.standard_normal(N), 160, 1100) * (.6 + .4 * np.sin(2 * np.pi * swings(.11) * t + 2 * k)), k * 999), 0, .055, (-.8, .8)[k])  # It runs, slowly.
    for i, s, c, verse, at in SEWER:
        for n, (note, g) in enumerate(((c[0] + '2', .9), (c[2] + '2', .6), (c[1] + '3', .5))): pad.add(strings(note, 5.33 + 2.6, 50, 480, 2.4, 2.4, 5, .009), s - 1.3, .3 * g, (-.6, .6, 0)[n])
        if at == 3: pad.add(strings(h.up(c[0] + '4', 1), 5, 200, 1300, 2.5, 2.4, 3, .008), s, .1, .7)
    # The tune crawls up out of the pipe and slides back. Bar, beats held, seconds and notes.
    for bar, d, path, g in ((2, 5.2, ((0, 'G2'), (1.3, 'G2'), (2, 'Db3'), (3.4, 'Db3'), (4.2, 'C3')), 1), (6, 5, ((0, 'Bb2'), (1.6, 'Bb2'), (2.2, 'Ab2'), (4, 'G2')), .9), (9, 4.8, ((0, 'F3'), (1.2, 'F3'), (2.2, 'Db3'), (4, 'Db3')), .8),
                            (14, 5.2, ((0, 'Bb2'), (1, 'Eb3'), (2.6, 'Eb3'), (3.3, 'D3')), 1), (18, 5, ((0, 'C3'), (1.5, 'C3'), (2.2, 'Ab2')), .8), (21, 5, ((0, 'Ab2'), (1.4, 'Db3'), (3, 'D3')), .9),
                            (24, 5.2, ((0, 'G2'), (1.3, 'G2'), (2, 'Db3'), (3.4, 'Db3'), (4.2, 'D3')), 1), (28, 5, ((0, 'D3'), (1.6, 'Db3'), (3.4, 'Bb2')), .9), (32, 6, ((0, 'Db3'), (2, 'Ab2'), (3.4, 'A2'), (5, 'Gb2')), .9)):
        solo.add(pipe(path, d), bar * SEWER.bar, .3 * g, -.15)
    for _ in range(60): wet.add(plop(), m.rng.random() * 96, .3 * (.25 + .75 * m.rng.random() ** 2), m.rng.uniform(-.95, .95))
    for s in (7.4, 23.1, 38.8, 51.2, 69.9, 86.3):  # It comes up from below, a few bubbles at a time.
        for k in range(m.rng.integers(4, 9)): wet.add(plop(), s + k * m.rng.uniform(.09, .17), .22, .3)
    wet.add(feet(N, 60, 9), 0, .16)
    for s, note, p in ((17.5, 'D6', .9), (45.2, 'Eb6', -.9), (74.6, 'Db6', .8)): wet.add(squeal(note), s, .035, p)
    return low.x + pad.hall(3.5, .45).x + solo.hall(5, .55, 60, 2600).x + wet.hall(5.5, .7, 150, 4200, .6).x


def sewer_tension():
    low, crawl, wet, drums = (Track(N) for _ in range(4)); skins = [drum(f, .4, .8, 12, .3, 900) for f in (58, 66, 74)]; steps = [squelch(.2, 150, 1500) for _ in range(5)]
    low.add(feet(N, 90, 46), 0, .3)
    for i, s, c, verse, at in SEWER:
        for step in range(24):
            here, q = s + step * THIRD + m.rng.normal(0, .003), step % 12
            if q in (0, 2, 3, 6, 8, 9, 11): low.add(take(bass, h.up(low_root(c), 1 if q == 11 and at % 2 else 0), THIRD * 1.5, 260 + 45 * at), here, .52 if q % 6 == 0 else .32)
            if q in (0, 5, 6): drums.add(pick(skins), here, .62 if q == 0 else .34)
            if q in (3, 9): wet.add(pick(steps), here, .2, (-.5, .5)[q // 6])
            if q % 3 != 1 or verse == 2: crawl.add(take(cello, c[(0, 1, 0, 2, 1, 0)[step % 6]] + '3', .13, 1500 + 160 * at, 18), here, .17 if q % 3 else .26, (-.65, .65)[step // 3 % 2])
        up = h.up(c[2] + '4', 1)
        for k, p in ((0, -.7), (1, .7)): crawl.add(strings((c[2] + '4', up)[k], 5.8, 250, 1500 + 250 * at, 3.4, 1, 4, .007) * (.65 + .35 * np.sin(2 * np.pi * 4.5 * T(5.8) + k * 1.5)), s - .3, .14, p)
        if at % 3 == 2: crawl.add(pipe(((0, c[0] + '2'), (2, c[0] + '2'), (4.6, h.up(c[0] + '2', 1))), 5), s, .2)
        if at == 5: wet.add(squeal('Eb6', .9), s + 4 * THIRD * 3, .05, .8)
    for _ in range(40): wet.add(plop(), m.rng.random() * 96, .2 * m.rng.random(), m.rng.uniform(-.9, .9))
    return low.x + crawl.hall(2.2, .4).x + wet.hall(3, .45, 120, 4000).x + drums.hall(2, .35, 40, 1500).x


def sewer_fight():
    drums, wet, axes, bows, brass = (Track(N) for _ in range(5)); skitter = feet(N, 110, 60)
    kick = [drum(50, .4, 1.8, 11, .9, 3000) for _ in range(3)]; snare = [np.tanh(band(noise(.4), 200, 5600) * np.exp(-T(.4) * 14) * 1.4 + drum(156, .4, .6, 15, .7)) for _ in range(4)]; slop = [squelch() for _ in range(5)]
    tom = {f: [drum(f, .6, .9, 8) for _ in range(3)] for f in (62, 78, 98)}
    # Where in twelve the guitars push, and how far from the root. The first drags, the second gallops, the third falls over its own feet.
    RIFFS = ({0: 0, 3: 0, 5: 0, 6: 1, 9: 0, 11: 6}, {0: 0, 2: 0, 3: 0, 5: 0, 6: 0, 8: 0, 9: 3, 11: 1}, {0: 0, 2: 0, 4: 0, 6: 6, 8: 5, 10: 1})
    for i, s, c, verse, at in SEWER:
        root = low_root(c); riff = RIFFS[verse]; order = [*riff, 12]
        for step in range(24):
            here, q, hard = s + step * THIRD + m.rng.normal(0, .003), step % 12, .86 + .14 * m.rng.random(); fill = at % 3 == 2 and step >= 18
            if q in ((0, 5, 9), (0, 2, 3, 8, 9), (0, 2, 4, 8, 10))[verse] and not fill: drums.add(pick(kick), here, .82 * hard)
            if q == 6 and not fill: drums.add(pick(snare), here, .55 * hard); wet.add(pick(slop), here, .42 * hard, .2)
            if fill: drums.add(pick(tom[(98, 78, 62)[(step - 18) // 2]]), here, (.5 + .05 * (step - 18)) * hard, .6 - .24 * (step - 18)); wet.add(pick(slop), here, .16, -.4)
            elif q in (3, 11): wet.add(pick(slop), here, .2 * hard, (-.6, .6)[q // 11])
            wet.add(tick(4600 if q % 3 else 3500, 85), here, .06 if q % 3 else .13, .4)
            if q in riff: axes.add(take(guitar, h.up(root, riff[q]), round(min(3, order[order.index(q) + 1] - q) * THIRD * .97, 4), 4 if riff[q] else 9), here, .43 if riff[q] or q == 0 else .35)
            if verse: bows.add(take(cello, c[(0, 1, 2, 1, 0, 2)[step % 6]] + '4', .14, 3000, 17), here, .24 if q % 3 == 0 else .15, -.55)
        if at % 2 == 0: brass.add(braam(c[0] + '1', 4), s, .42); drums.add(drum(36, 1.6, 2.2, 2.6, 1.3, 1100), s, .6)
        # The tune of the pipes, bellowed.
        if verse != 1 or at % 2: brass.add(pipe(((0, c[0] + '3'), (1.3, c[0] + '3'), (1.9, h.up(c[0] + '3', 6)), (3.4, h.up(c[0] + '3', 6)), (4.2, h.up(c[0] + '3', 5))), 5), s, .3, .25)
        if at == 5: bows.add(squeal('Eb6', 1.2), s + 2.7, .09, .7); bows.add(squeal('D6', 1), s + 3.1, .08, -.7)
    wet.add(skitter, 0, .3)
    return drums.hall(1.2, .3, 80, 4500).x + wet.hall(1.5, .3, 150, 5000).x + axes.hall(.8, .17).x + bows.hall(1.6, .35).x + brass.hall(2.6, .4, 50, 3500).x


PARTS = {'garage-calm': garage_calm, 'garage-tension': garage_tension, 'garage-fight': garage_fight, 'forest-calm': forest_calm, 'forest-tension': forest_tension, 'forest-fight': forest_fight,
         'town-calm': town_calm, 'town-tension': town_tension, 'town-fight': town_fight,
         'sewer-calm': sewer_calm, 'sewer-tension': sewer_tension, 'sewer-fight': sewer_fight}


def compose(name, folder):
    m.rng = np.random.default_rng(list(PARTS).index(name) + 91)
    m.save(name, m.finish(PARTS[name]()), folder)


if __name__ == '__main__':
    if '--' in sys.argv:
        folder, *names = sys.argv[sys.argv.index('--') + 1:]
        m.pack(folder, *(names or PARTS))
    else:
        from multiprocessing import Pool
        with Pool(5) as pool: pool.starmap(compose, [(name, sys.argv[1]) for name in sys.argv[2:] or PARTS])
