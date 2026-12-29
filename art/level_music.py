"""Composes the music that belongs to one level each, in src/assets/sounds/music. Like music.py, whose instruments it plays, it is all sums and belongs to nobody else.

    python art/level_music.py "scratch folder" [part...]                       composes the parts (needs numpy)
    blender --background --python art/level_music.py -- "scratch folder" [part...]   packs them into the game as ogg

The first level and the waves have the piece in music.py. Each level here has three layers as that one does, calm, tension and fight,
96 seconds long and on one beat and one set of chords:
garage is concrete, strip lights and machines, forest is low strings, wood and fire, town is a banjo, a fiddle and the organ of an empty church,
sewer is slime, pipes and small feet, with three beats inside every beat, city is a big band and a muted trumpet, swung, and park
is the organ of a merry-go-round, a waltz whose motor is dying. park-inside is for its fun house, the parts called wheel for the Ferris wheel
that comes loose, and park-carousel is a sound of the place itself: move it to src/assets/sounds/park/carousel1.ogg once it is packed.
zoo is hand drums, a long flute and seven steps to the bar, with zoo-reptiles for the reptile house and the parts called lion for the one that hunts the player.
docks is a shanty: a concertina, the crew that hums and hauls, sea boots on planks and a foghorn.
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


# ---- the city center: C minor, 160 beats a minute and swung, 64 bars in four verses
CITY = Song(160, 'Cm Cm Fm Cm Ab Gb Fm G  Cm Eb Ab Fm Cm Gb Db G  Fm Fm Cm Cm Ab Ab D G  Cm Cm Fm Cm Ab Gb G Cm', 8)
LATE = CITY.beat * 2 / 3  # Where the second half of a swung beat falls.


def upright(note, d=.6):
    """A double bass, and the finger that pulls it."""
    t = T(d); f = hz(note) * (1 + .02 * np.exp(-t * 30)); w = 2 * np.pi * np.cumsum(f) / SR
    x = sum(np.sin(k * w + 6 * m.rng.random()) * g * np.exp(-t * r) for k, g, r in ((1, 1, 2.6), (2, .75, 3.6), (3, .4, 5), (4, .24, 7), (5, .14, 9)))
    return np.tanh((x * .7 + band(noise(d), 200, 1500) * np.exp(-t * 90) * .5) * 1.2) * np.minimum(1, t / .006) * np.minimum(1, (d - t) * 14)


def walk(c, following):
    """Eight steps of a bass that never stops, and always arrives by the next door along."""
    low = c[0] + ('1' if NOTE[c[0]] >= NOTE['E'] else '2'); third = (NOTE[c[1]] - NOTE[c[0]]) % 12; to = following + ('1' if NOTE[following] >= NOTE['E'] else '2')
    return [h.up(low, k) for k in m.rng.permutation([(0, third, 7, 10, 12, 10, 7), (0, 2, third, 5, 7, 10, 7), (0, 7, 12, 10, 7, 5, third)])[0]] + [h.up(to, 1 if m.rng.random() < .6 else -1)]


def harmon(path, d, breath=.12):
    """A trumpet with a tin mute, three streets away. `path` is seconds and notes."""
    t = T(d); at, to = zip(*[(s, np.log2(hz(n))) for s, n in path])
    f = 2 ** (np.interp(t, at, to) + .006 * np.sin(2 * np.pi * 5.2 * t) * np.clip((t - .35) / .5, 0, 1)) * (1 - .025 * np.exp(-t * 18)); w = np.cumsum(f) / SR
    x = 2 * ((w + m.rng.random()) % 1) - 1
    return (band(x, 200, 900) * .35 + band(x, 1100, 2800) * 1.2 + band(noise(d), 1500, 5000) * breath) * swell(t, .05, .2) * (.7 + .3 * np.exp(-t))


def brushes(d, hard=1.):
    """Wire on a skin, round and round."""
    t = T(d); return band(noise(d), 1800, 8500) * np.sin(np.pi * t / d) ** 2 * .35 * hard


def ride(d=.5):
    t = T(d); return band(noise(d), 4800, 11000) * (np.exp(-t * 60) + .22 * np.exp(-t * 8)) * np.minimum(1, (d - t) * 20)


def shout(c, d, fall=0., bright=1.):
    """The whole band stands up. `fall` is how many half steps they slide off the end of it."""
    x = 0
    for n, p in ((c[0] + '4', -.5), (c[1] + '4', .4), (h.up(c[0] + '4', 10), -.2), (c[2] + '4', .6), (h.up(c[0] + '4', 15), 0)):
        t = T(d); f = hz(n) * (1 - .04 * np.exp(-t * 28)) * 2 ** (-fall / 12 * np.clip((t - d * .45) / (d * .55), 0, 1) ** 1.5); w = np.cumsum(f) / SR
        y = sum(2 * ((w * k + m.rng.random()) % 1) - 1 for k in (1, 1.004, .997)) * .4; y = np.tanh(band(y, 180, 1500) + band(y, 900, 5000) * bright * (.5 + .5 * np.exp(-t * 6))) * np.minimum(1, t / .012) * np.clip((d - t) / (.03 + .5 * d * (fall > 0)), 0, 1)
        x = x + np.array([y * (1 - p) / 2, y * (1 + p) / 2])
    return x


def siren(d, slow=5.):
    """Nobody has turned it off."""
    t = T(d); f = 620 + 260 * np.sin(2 * np.pi * t / slow - 1.5); w = np.cumsum(f) / SR
    return band(sum(np.sin(2 * np.pi * w * k) / k for k in (1, 2, 3)), 300, 1500) * swell(t, d * .4, d * .4)


def neon(n, broken=.12):
    """A big sign, and the tube in it that wants to go out."""
    t = np.arange(n) / SR; steps = int(n / SR * 10); on = np.where(m.rng.random(steps) < broken, .1, 1); on[-1] = on[0]
    return band(np.sign(np.sin(2 * np.pi * 120 * t)), 700, 5000) * np.interp(t, np.linspace(0, n / SR, steps), on) * (.8 + .2 * np.sin(2 * np.pi * swings(.31) * t))


def city_calm():
    low, sign, horn, keys, skin = (Track(N) for _ in range(5)); t = np.arange(N) / SR; B, Q = CITY.bar, CITY.beat
    low.add(band(m.rng.standard_normal(N), 40, 260) * (.6 + .4 * np.sin(2 * np.pi * swings(.052) * t)), 0, .1); low.add(neon(N), 0, .035, -.5); low.add(neon(N, .3), 0, .02, .7)
    chords_ = [tones(k) for k in CITY.chords]
    for i, s, c, verse, at in CITY:
        steps = walk(c, chords_[(i + 1) % 32][0])
        for k in range(0, 8, 2): low.add(upright(steps[k], 1), s + k * Q + m.rng.normal(0, .008), .62 if k % 4 == 0 else .48)  # Half as fast: it is late, and it has nowhere to be.
        if at % 4 == 3: low.add(upright(steps[7], .6), s + 7 * Q, .4)
        for n, (note, g) in enumerate(((c[0] + '3', .5), (c[1] + '3', .6), (h.up(c[0] + '3', 10), .5), (h.up(c[0] + '3', 14), .4))): keys.add(strings(note, CITY.hold + 1.6, 90, 620, 1.3, 1.5, 4, .004), s - .7, .16 * g, (-.6, .5, -.2, .7)[n])
        for k in range(4): skin.add(brushes(2 * Q * .95, 1 if k % 2 else .7), s + 2 * k * Q, .34, .3 if k % 2 else -.1); skin.add(tick(5200, 70), s + (2 * k + 1) * Q, .1, .3)
        # Somebody at a piano in an empty bar.
        if i % 2 or at == 4:
            for n, half in enumerate((3 if (NOTE[c[1]] - NOTE[c[0]]) % 12 == 3 else 4, 10, 14, 19)[:3 + i % 2]): keys.add(piano(h.up(c[0] + '3', half), 3, 1.2), s + (3 + (i % 3) * 2) * Q + LATE + n * .012, .15, .35)
    # The trumpet's tune: bar, beat, then beats and notes, and how many beats it is held.
    for bar, beat, path, held in ((2, 0, [(0, 'G4'), (.67, 'G4'), (.8, 'C5'), (2, 'C5'), (2.2, 'Eb5'), (5, 'Eb5'), (5.3, 'D5'), (6.4, 'D5'), (6.6, 'C5')], 10), (6, 1, [(0, 'Bb4'), (2, 'Bb4'), (2.2, 'Gb4'), (4, 'G4')], 7), (10, 0, [(0, 'C5'), (1.6, 'Eb5'), (3, 'Eb5'), (3.3, 'Gb5'), (4, 'F5'), (6, 'F5'), (6.4, 'C5')], 9), (14, 0, [(0, 'B4'), (4, 'B4'), (4.4, 'G4')], 7),
                                  (18, 0, [(0, 'G5'), (3, 'G5'), (3.3, 'F5'), (4.6, 'Eb5'), (6, 'Eb5'), (6.3, 'Bb4')], 9), (24, 1, [(0, 'Eb5'), (1, 'Eb5'), (1.2, 'Bb4'), (3, 'Bb4'), (3.6, 'C5')], 7), (28, 0, [(0, 'F5'), (3.4, 'F5'), (4, 'D5'), (6, 'B4')], 8), (34, 0, [(0, 'Ab4'), (1.67, 'C5'), (3, 'C5'), (3.3, 'F5'), (6, 'F5'), (6.6, 'Eb5')], 9), (40, 0, [(0, 'C5'), (2, 'Eb5'), (4, 'G5'), (7, 'G5'), (7.6, 'Gb5')], 9), (44, 1, [(0, 'Gb5'), (2, 'Gb5'), (2.4, 'D5'), (5, 'B4')], 7),
                                  (50, 0, [(0, 'G4'), (.8, 'C5'), (2, 'C5'), (2.2, 'Eb5'), (5, 'Eb5'), (5.3, 'D5')], 8), (57, 0, [(0, 'Eb5'), (2, 'Eb5'), (2.3, 'Db5'), (4, 'Bb4')], 6), (60, 0, [(0, 'D5'), (3, 'D5'), (3.4, 'B4'), (4.4, 'C5')], 9)):
        horn.add(harmon([(a * Q, n) for a, n in path], held * Q), bar * B + beat * Q, .3, -.3)
    for s, p, d in ((11, .85, 14), (43, -.85, 17), (74, .6, 13)): horn.add(siren(d), s, .035, p)
    return low.x + horn.hall(5, .7, 200, 3800).x + keys.hall(3.4, .45).x + skin.hall(1.4, .25, 300, 8000).x


def city_tension():
    low, drums, brass, air = (Track(N) for _ in range(4)); Q = CITY.beat; chords_ = [tones(k) for k in CITY.chords]; cym = [ride() for _ in range(5)]
    skins = {f: [drum(f, .5, .8, 9, .5, 1800) for _ in range(3)] for f in (74, 92, 116)}
    for i, s, c, verse, at in CITY:
        steps = walk(c, chords_[(i + 1) % 32][0])
        for k in range(8):
            here = s + k * Q + m.rng.normal(0, .004); low.add(upright(steps[k], .5), here, .85 if k % 2 == 0 else .72); low.add(take(bass, steps[k], .3, 300 + 45 * at), here, .24)
            if k % 4 == 3 and m.rng.random() < .5: low.add(upright(steps[k], .3), here + LATE, .4)
            drums.add(pick(cym), here, .34 if k % 2 else .26, .45)
            if k % 2: drums.add(pick(cym), here + LATE, .2, .45); drums.add(h.clap() * np.exp(-T(.35) * 20), here, .26, -.35)  # Fingers, from every doorway.
        # Somebody has found the drums. Soft yet, on the low skins.
        for q, f in ((0, 74), (1 + 2 / 3, 74), (2, 92), (3 + 2 / 3, 74), (4, 74), (5, 92), (5 + 2 / 3, 116), (7, 92)) if verse % 2 else ((0, 74), (1 + 2 / 3, 74), (3, 92), (4, 74), (5 + 2 / 3, 92), (6 + 2 / 3, 74)): drums.add(pick(skins[f]), s + q * Q, .42, (.4 if f > 80 else -.2))
        # Muted brass, always just after you expected it.
        for q in ((1 + 2 / 3,), (3 + 2 / 3, 5), (1 + 2 / 3, 2 + 2 / 3), (0, 3 + 2 / 3))[(i + verse) % 4]:
            for n, p in ((h.up(c[0] + '4', 10), -.6), (c[1] + '4', .5), (h.up(c[0] + '4', 14), 0)): brass.add(harmon([(0, n), (.2, n)], .2, .3), s + q * Q, .3, p)
        t = T(CITY.hold + .6); note = c[2] + '4'
        for k, p in ((0, -.7), (1, .7)): air.add(strings(h.up(note, k), CITY.hold + .6, 300, 1900, 2.2, .5, 4) * (.5 + .5 * np.sin(2 * np.pi * 9 * t)), s - .1, .1 + .015 * at, p)
        if at == 7: air.add(harmon([(0, 'G4'), (CITY.hold, 'G5')], CITY.hold, .4) * (T(CITY.hold) / CITY.hold) ** 2, s, .34)
    return low.x + drums.hall(1.1, .25, 90, 8000).x + brass.hall(1.8, .35).x + air.hall(2.8, .45).x


def city_fight():
    """A big band that will not lie down."""
    drums, axes, low, brass, reeds = (Track(N) for _ in range(5)); Q = CITY.beat; chords_ = [tones(k) for k in CITY.chords]; cym = [ride(.6) for _ in range(5)]
    kick, snare = [drum(54, .36, 1.6, 11, .9, 3200) for _ in range(3)], [np.tanh(band(noise(.38), 230, 7000) * np.exp(-T(.38) * 15) * 1.5 + drum(172, .38, .5, 17, .7)) for _ in range(4)]
    tom = {f: [drum(f, .6, .8, 8) for _ in range(3)] for f in (70, 88, 110)}
    # Swung eighths: the floor tom never stops, and the accents jump about on top of it.
    ACCENTS = ((0, 3, 6, 8, 11, 14), (0, 3, 5, 8, 10, 13, 15), (0, 6, 8, 14), (0, 3, 6, 9, 11, 12, 14))
    RIFF = [(0, 0, 1), (1, 3, 1), (2, 5, 1), (3, 6, 1.4), (5, 5, 1), (6, 3, 1), (7, 0, 1.6), (9, -2, 1), (10, 0, 2), (13, 3, 1), (14, 6, .8), (15, 5, 1)]  # Swung eighth, half steps, length.
    when = lambda e: (e // 2) * Q + (LATE if e % 2 else 0)
    for i, s, c, verse, at in CITY:
        root = low_root(c); steps = walk(c, chords_[(i + 1) % 32][0]); stops = verse == 2 and at < 4; fill = at in (3, 7)
        for k in range(8): low.add(take(bass, steps[k], .34, 900), s + k * Q, .5)
        for e in range(16):
            here, hard = s + when(e) + m.rng.normal(0, .003), .86 + .14 * m.rng.random()
            if fill and e >= 8: drums.add(pick(tom[(110, 88, 70)[(e - 8) // 3]]), here, (.46 + .05 * (e - 8)) * hard, .6 - .17 * (e - 8)); drums.add(pick(snare), here, .1 + .03 * (e - 8))
            else:
                if e % 2 == 0: drums.add(pick(kick), here, (.78 if e % 4 == 0 else .55) * hard)
                drums.add(pick(tom[110 if e in ACCENTS[verse] and e % 4 else 88 if e in ACCENTS[verse] else 70]), here, (.52 if e in ACCENTS[verse] else .24) * hard, (.45 if e in ACCENTS[verse] else -.3))
                if e % 4 == 2: drums.add(pick(snare), here, .5 * hard)
            if e % 2 == 0 or e % 4 == 3: drums.add(pick(cym), here, .3 if e % 4 == 2 else .2, .5)
            if stops:
                if e in (0, 3): axes.add(guitar(root, .5 if e else .2, 3), here, .42)
            elif e not in (3, 11) or verse == 3: axes.add(take(guitar, root, round(Q * .5 if e % 2 else LATE * .9, 4), 5 if e in ACCENTS[verse] else 14), here, .42 if e in ACCENTS[verse] else .3)
        for e, half, held in RIFF:
            if not stops and not (fill and e > 8): reeds.add(take(b.horns, h.up(c[0] + ('3' if NOTE[c[0]] < 7 else '2'), half), round(held * Q * .55, 4), 1.6), s + when(e), .3, -.4)
        # They shout, and he who holds it longest falls off.
        for e, d, fall in (((3, .2, 0), (6, .9, 7)), ((0, .18, 0), (3, .18, 0), (5, 1.1, 0)), ((3, .2, 0), (5, .2, 0), (7, .2, 0), (10, .9, 9)), ((14, .5, 0),))[(i + verse) % 4]: brass.add(shout(c, d, fall), s + when(e), .36)
        if stops: brass.add(harmon([(0, 'C5'), (.3, 'Eb5'), (.8, 'Gb5'), (1.4, 'F5'), (1.9, 'C5')] if at % 2 else [(0, 'G5'), (.5, 'G5'), (.7, 'Bb5'), (1.6, 'Bb5'), (2.1, 'G5')], 2.4, .3), s + .5, .42, .2)
        if at % 4 == 0: brass.add(braam(c[0] + '1', 3.5), s, .36); drums.add(drum(38, 1.5, 2.2, 2.8, 1.3, 1200), s, .55)
    return drums.hall(1, .28, 80, 7000).x + axes.hall(.7, .15).x + low.x + brass.hall(1.7, .32).x + reeds.hall(1.4, .28).x


# ---- the amusement park: a waltz in C that has gone round too often, 64 bars of three beats in four verses
PARK = Song(160, 'C C G G G G C C  F F C C D G C G  Cm Cm G G Ab Db G Cm  C Eb Gb A Db C G C', 8)  # A bar of three beats lasts as long as one of four at 160.
TURN = PARK.bar / 3
# The tune everybody hums on the way out: beats, notes, beats held. Sixteen bars, and sixteen more that try something else.
WALTZ = [(0, 'E5', 2), (2, 'Eb5', 1), (3, 'E5', 1), (4, 'G5', 1), (5, 'C6', 1), (6, 'B5', 2), (8, 'C6', 1), (9, 'G5', 3), (12, 'F5', 2), (14, 'E5', 1), (15, 'F5', 1), (16, 'B5', 1), (17, 'D6', 1), (18, 'D6', 2), (20, 'B5', 1), (21, 'G5', 3), (24, 'D5', 2), (26, 'Db5', 1), (27, 'D5', 1), (28, 'G5', 1), (29, 'B5', 1),
         (30, 'A5', 2), (32, 'Ab5', 1), (33, 'F5', 3), (36, 'E5', 1), (37, 'G5', 1), (38, 'E5', 1), (39, 'D5', 1), (40, 'F5', 1), (41, 'D5', 1), (42, 'C5', 4)]
OTHER = [(0, 'A5', 3), (3, 'C6', 2), (5, 'A5', 1), (6, 'F5', 1), (7, 'A5', 1), (8, 'C6', 1), (9, 'F6', 3), (12, 'E6', 2), (14, 'Eb6', 1), (15, 'E6', 1), (16, 'C6', 1), (17, 'G5', 1), (18, 'E5', 5), (24, 'Gb5', 2), (26, 'A5', 1), (27, 'D6', 2), (29, 'C6', 1), (30, 'B5', 1), (31, 'D6', 1), (32, 'B5', 1), (33, 'G5', 3), (36, 'E5', 2), (38, 'G5', 1), (39, 'C6', 3), (42, 'B5', 1), (43, 'A5', 1), (44, 'Ab5', 1), (45, 'G5', 2)]


def on_chord(note, c):
    """The nearest note that belongs to the chord."""
    return h.up(note, min((k for k in (0, -1, 1, -2, 2, -3, 3) if any((NOTE[note[:-1]] + k - NOTE[n]) % 12 == 0 for n in c)), key=abs))


def waltz(verse):
    """The tune of this verse. In the last two the chords have changed underneath it, and it has to follow."""
    for q, note, held in OTHER if verse == 1 else WALTZ:
        yield q, on_chord(note, tones(PARK.chords[verse * 8 + q // 6])) if verse > 1 and q % 3 == 0 else note, held


def fairground(note, d, sour=.006, chiff=1.):
    """Pipes behind a painted front. Two ranks of them, tuned in different years."""
    t = T(d); f = hz(note); x = 0
    for det, g in ((1 - sour, 1), (1 + sour, .8), (2 * (1 + sour * .6), .4)): x = x + g * sum(np.sin(2 * np.pi * f * det * n * t + 6 * m.rng.random()) * a for n, a in ((1, 1), (2, .3), (3, .42), (4, .1), (5, .2), (7, .08)))
    return (band(x, 120, 5200) * .5 + band(noise(d), f, f * 3.5) * (.05 + .8 * np.exp(-t * 55)) * chiff) * np.minimum(1, t / .014) * np.clip((d - t) / .045, 0, 1)


def comb(note, d=2.2):
    """A music box that somebody has dropped."""
    t = T(d); f = hz(note) * (1 + m.rng.uniform(-.004, .004)); return sum(g * np.sin(2 * np.pi * f * k * t) * np.exp(-t * r) for k, g, r in ((1, 1, 2.2), (2.005, .3, 4), (5.4, .07, 16))) * np.minimum(1, t / .002) * np.minimum(1, (d - t) * 8)


def wow(x, sags, sway=.0016, d=96):
    """The motor drags. Every sag is a moment at which it nearly stops and then catches up. Wraps, and never leaves the beat for long."""
    n = x.shape[-1]; t = np.arange(n) / SR; late = sway * np.sin(2 * np.pi * swings(.37, d) * t) + .5 * sway * np.sin(2 * np.pi * swings(.9, d) * t)
    for s, deep, wide in sags: late = late + deep * np.exp(-((t - s) / wide) ** 2)
    at = np.arange(n) - late * SR; i = np.floor(at).astype(int); f = at - i; i %= n
    return np.array([side[i] * (1 - f) + side[(i + 1) % n] * f for side in x])


def laugh():
    """The fat man in the glass case. One coin, for ever."""
    x = Track(5 * SR); s = 0
    for k in range(13):
        d = .17 if k % 5 else .3; t = T(d); w = np.cumsum(hz('A2') * 2 ** ((5 - (k % 5) * 1.3 + 2 * np.exp(-t * 9)) / 12)) / SR; y = 2 * (w % 1) - 1 + noise(d) * .25
        x.add((band(y, 560, 900) + .8 * band(y, 1000, 1400) + .3 * band(y, 100, 400)) * swell(t, .02, .1), s); s += d + (.05 if k % 5 != 4 else .35)
    return x.hall(2.4, .6, 200, 3000, .5).x


def park_calm():
    low, organ, box, far = (Track(N) for _ in range(4)); t = np.arange(N) / SR
    low.add(sum(np.sin(2 * np.pi * swings(f) * t) * g for f, g in ((65.4, .7), (65.9, .5), (32.7, .4), (98, .15))) * (.7 + .3 * np.sin(2 * np.pi * swings(.045) * t)), 0, .17)
    low.add(band(m.rng.standard_normal(N), 60, 340) * (.35 + .65 * np.abs(np.sin(np.pi * swings(.333) * t))), 0, .1, .3)  # The big wheel, still turning.
    for i, s, c, verse, at in PARK:
        for bar in range(2):
            here = s + bar * PARK.bar; organ.add(take(fairground, (c[0] if bar == 0 else c[2]) + '2', TURN * .8), here, .3, -.2)
            if at != 7 or bar == 0:
                for q in (1, 2):
                    for n in c[1:]: organ.add(take(fairground, n + '4', TURN * .42), here + q * TURN, .1, .2)
        for note, p in ((c[0] + '3', -.6), (c[1] + '3', .6)): low.add(strings(note, PARK.hold + 1.4, 80, 560, 1.2, 1.3, 4, .007), s - .6, .15, p)
    for verse in range(4):
        for q, note, held in waltz(verse):
            s = verse * 24 + q * TURN
            if verse in (0, 2): organ.add(fairground(note, held * TURN * .92, .009), s, .24, .15)
            else:
                box.add(comb(h.up(note, 12 if verse == 3 else 0)), s, .3, -.3)
                if m.rng.random() < .35: box.add(comb(h.up(note, -11)), s + .03, .1, .5)  # A tooth is bent.
    for s, p in ((20.5, -.8), (69, .8)): far.add(laugh(), s, .13, p)
    x = wow(organ.hall(4.2, .75, 200, 3600, .55).x, ((10.6, .16, 1.1), (22.4, .2, .9), (57.5, .22, 1.3), (70.6, .14, .8)), .004); y = wow(box.hall(3.6, .5).x, ((40.6, .2, 1.4), (92, .24, 1.6)), .003)
    return low.x + x + y + far.x


def park_tension():
    low, organ, drums, air = (Track(N) for _ in range(4)); snare = [np.tanh(band(noise(.13), 500, 7000) * np.exp(-T(.13) * 40) * 1.4) for _ in range(5)]
    for i, s, c, verse, at in PARK:
        for bar in range(2):
            here = s + bar * PARK.bar; root = c[0] if bar == 0 else c[2]
            low.add(take(bass, root + ('1' if NOTE[root] > 4 else '2'), .34, 380 + 40 * at), here, .75); low.add(b.horns(root + '2', TURN * .8, 1), here, .32)
            for q in (1, 2):
                for n in c[1:]: organ.add(take(fairground, n + '4', .15, .014), here + q * TURN, .15, .3)
                low.add(take(bass, h.up(c[0] + '2', 7), .2, 520), here + q * TURN, .3)
            drums.add(drum(48, .5, .8, 9, .4, 900), here, .62); drums.add(drum(45, .4, .6, 10, .3, 900), here + TURN * 1.75, .3)
            # The drummer under the canopy, who has been told to keep them waiting.
            for k in range(12):
                g = .3 if k % 4 == 0 else .13 if k % 2 == 0 else .07 + .05 * (at / 7)
                drums.add(pick(snare), here + k * TURN / 4 + m.rng.normal(0, .003), g, .35)
        # Little runs of pipes that go up and never get there.
        if i % 2:
            for k in range(12): organ.add(take(fairground, h.up(c[0] + '5', k if verse % 2 == 0 else 12 - k), .11, .01), s + PARK.bar + k * TURN / 4, .1 + .012 * k, -.4 + k * .07)
        t = T(PARK.hold + .5); note = c[2] + '4'
        for k, p in ((0, -.7), (1, .7)): air.add(strings(h.up(note, k), PARK.hold + .5, 320, 2100, 2.2, .4, 4) * (.5 + .5 * np.sin(2 * np.pi * 9 * t)), s - .1, .09 + .017 * at, p)
    return low.x + wow(organ.hall(1.9, .4).x, ((47, .12, .9), (95, .12, .9)), .003) + drums.hall(1.2, .28, 90, 7000).x + air.hall(2.8, .45).x


def park_fight():
    """Everybody dances."""
    drums, axes, low, organ, brass = (Track(N) for _ in range(5)); s12 = TURN / 4
    kick, snare = [drum(53, .36, 1.6, 11, .9, 3300) for _ in range(3)], [np.tanh(band(noise(.38), 230, 6800) * np.exp(-T(.38) * 15) * 1.5 + drum(170, .38, .5, 17, .7)) for _ in range(4)]
    tom = {f: [drum(f, .55, .8, 9) for _ in range(3)] for f in (70, 90, 112)}
    # Twelve to a bar: one for the heel and two for the toes.
    KICKS, CHUGS = ((0, 3, 6, 10), (0, 2, 3, 6, 7, 10), (0, 6), (0, 2, 3, 5, 6, 8, 9, 11)), ({0: 0, 2: 0, 3: 0, 4: 6, 6: 0, 8: 5, 10: 3}, {0: 0, 1: 0, 3: 0, 4: 3, 6: 0, 7: 0, 8: 1, 10: 0, 11: 0}, {0: 0, 4: 0, 8: 1}, {0: 0, 1: 0, 2: 0, 4: 6, 5: 6, 6: 0, 7: 0, 8: 5, 10: 3, 11: 1})
    for i, s, c, verse, at in PARK:
        root = low_root(c); riff = CHUGS[verse]; order = [*riff, 12]
        for k in range(24):
            here, q, hard = s + k * s12 + m.rng.normal(0, .0025), k % 12, .86 + .14 * m.rng.random(); fill = at in (3, 7) and k >= 16
            if fill: drums.add(pick(tom[(112, 90, 70)[(k - 16) // 3]]), here, (.46 + .05 * (k - 16)) * hard, .6 - .17 * (k - 16)); drums.add(pick(snare), here, .14)
            else:
                if q in KICKS[verse]: drums.add(pick(kick), here, (.82 if q == 0 else .56) * hard)
                if q in ((4, 8) if verse != 2 else (8,)): drums.add(pick(snare), here, (.36 if q == 4 and verse != 2 else .52) * hard)
                if q in (2, 5, 9, 11) and verse % 2: drums.add(pick(tom[(70, 90, 112)[k % 3]]), here, .26 * hard, (.5, -.5)[k % 2])
            if k % 2 == 0: drums.add(tick(5600 if k % 4 else 4300, 75), here, .12 if k % 4 else .17, .4)
            if q in riff: axes.add(take(guitar, h.up(root, riff[q]), round(min(4 if verse == 2 else 3, order[order.index(q) + 1] - q) * s12 * .97, 4), (2 if verse == 2 else 5) if riff[q] or q == 0 else 14), here, .43 if riff[q] or q == 0 else .33)
            if q % 4 == 0: low.add(take(bass, root, .3, 800), here, .5)
        for n in c: organ.add(fairground(n + '3', PARK.hold * .98, .012, .3), s, .07, -.4)
        if at % 4 == 0: brass.add(braam(c[0] + '1', 3.5), s, .4); drums.add(drum(38, 1.5, 2.2, 2.8, 1.3, 1200), s, .6)
    # The tune, with every stop pulled out.
    for verse in range(4):
        for q, note, held in waltz(verse):
            s, d = verse * 24 + q * TURN, held * TURN * .94
            organ.add(fairground(note, d, .011), s, .3, .3); organ.add(fairground(h.up(note, 12), d, .011, .4), s, .1, .45); brass.add(b.horns(h.up(note, -12), d, 1.6), s, .3, -.3)
            if verse % 2: organ.add(fairground(h.up(note, -1 if q % 6 == 5 else -12), d, .02), s, .16, -.2)
    return drums.hall(1, .28, 80, 6500).x + axes.hall(.7, .15).x + low.x + wow(organ.hall(1.5, .28).x, (), .0022) + brass.hall(1.8, .32).x


def park_inside():
    """Between the mirrors every tune is played by somebody standing behind you. Half as long as the others."""
    n = 48 * SR; low, box = Track(n), Track(n); t = np.arange(n) / SR
    low.add(sum(np.sin(2 * np.pi * swings(f, 48) * t) * g for f, g in ((65.4, .6), (69.3, .45), (32.7, .4))) * (.6 + .4 * np.sin(2 * np.pi * swings(.083, 48) * t)), 0, .2)
    for note, p, r in (('C5', -.8, .125), ('Db5', .8, .167), ('Gb4', 0, .104)): low.add(band(saw(swings(hz(note), 48), t, 1), 300, 1800) * (.5 + .5 * np.sin(2 * np.pi * swings(r, 48) * t)) ** 2, 0, .045, p)
    for q, note, held in WALTZ:
        s = q * TURN * 2
        box.add(comb(note, 3), s, .3, -.7); box.add(comb(h.up(note, 6), 3), s + .31, .16, .8)  # And its reflection.
        if q % 6 == 0: low.add(drum(46, .7, .7, 7, .3, 800), s, .5)
    for s, p in ((13.2, .9), (33.5, -.9)): box.add(laugh()[:, ::-1], s, .12, p)
    return low.x + wow(box.hall(4.5, .8, 200, 4000, .6).x, ((9, .12, 1), (22, .2, 1.4), (39, .16, 1.2)), .005, 48)


def wheel_bolts():
    """It has stood there for forty years. Eight seconds, for as long as it still holds."""
    n = 8 * SR; x = Track(n); t = np.arange(n) / SR
    for f, p in ((43.7, 0), (46.2, 0)): x.add(np.sin(2 * np.pi * swings(f, 8) * t), 0, .35, p)
    for k in range(4): d = 1.9; u = T(d); w = np.cumsum((75 + 40 * k) * (1 + .5 * u / d + .05 * np.sin(2 * np.pi * 13 * u))) / SR; x.add(band(np.tanh(3 * (2 * (w % 1) - 1)) * (.4 + .6 * (np.sin(2 * np.pi * 23 * u) > 0)) + noise(d) * .4, 120, 1600) * swell(u, .4, .4), k * 2, .26, (-.6, .5)[k % 2])
    for k in range(32): x.add(drum(52, .3, .8, 11, .4, 1000), k * .25, .75 if k % 4 == 0 else .4)
    for note, p in (('B4', -.6), ('C5', .6)): x.add(band(saw(swings(hz(note), 8), t, 1), 350, 3200) * (.5 + .5 * np.sin(2 * np.pi * 9 * t)), 0, .12, p)
    return x.hall(1.6, .3).x


def wheel_rolls():
    """The waltz at a run, from something forty metres high. Sixteen bars of 1.5 seconds, two of them to a chord."""
    n = 24 * SR; drums, axes, tune = (Track(n) for _ in range(3)); s12 = TURN / 4; kick = [drum(52, .3, 1.8, 13, 1, 3600) for _ in range(3)]; tread = [drum(33, 1.4, 2.5, 3, 1.9, 1700) for _ in range(3)]
    snare = [np.tanh(band(noise(.32), 230, 7000) * np.exp(-T(.32) * 17) * 1.7 + drum(175, .32, .5, 18, .7)) for _ in range(4)]; tom = [drum(f, .5, .9, 9) for f in (70, 90, 112)]
    for i, name in enumerate('Cm Db Cm Gb Cm Db G G'.split()):
        c = tones(name); root = low_root(c); s = i * 3
        for k in range(24):
            here = s + k * s12 + m.rng.normal(0, .0015); drums.add(pick(kick), here, .62 if k % 4 else .85)
            if k % 4 == 2: drums.add(pick(snare), here, .55)
            if k % 12 == 0: drums.add(pick(tread), here, 1.1); axes.add(braam(c[0] + '1', 1.6), here, .3)
            if i in (3, 7) and k >= 12: drums.add(tom[2 - (k - 12) // 4], here, .55, .5 - .4 * ((k - 12) // 4))
            axes.add(take(guitar, h.up(root, 6 if k % 12 in (9, 10) else 1 if k % 12 == 5 else 0), round(s12 * .95, 4), 6 if k % 4 == 0 else 15), here, .45 if k % 4 == 0 else .36)
            tune.add(take(cello, h.up(c[k % 3] + '5', (k // 3) % 2), .1, 4200, 20), here, .26, (-.5, .5)[k % 2])
        for q, d, fall in ((0, .5, 0), (1.5, .2, 0), (2, .2, 0), (3, 1.2, 8)): tune.add(shout(c, d, fall, 1.4), s + q * TURN, .4)
    for q, note, held in WALTZ[:-1]:
        note = on_chord(note, tones('Cm Db Cm Gb Cm Db G G'.split()[q // 6])) if q % 3 == 0 else note
        tune.add(fairground(note, held * TURN * .95, .016), q * TURN, .32, .3); tune.add(b.horns(h.up(note, -12), held * TURN * .95, 1.9), q * TURN, .34, -.3)
    return drums.hall(1.1, .28, 45, 6000).x + axes.hall(.7, .15).x + tune.hall(1.5, .28).x


def wheel_snaps():
    x = Track(3 * SR); t = T(1.2); x.add(drum(32, 2.4, 2.8, 2.6, 2, 2400), 0, 1.3); x.add(band(noise(1.2), 300, 7000) * np.exp(-t * 9), 0, .6); x.add(guitar('C2', 1.2, 2), 0, .4); x.add(shout(tones('Cm'), 1, 6, 1.5), 0, .5)
    return x.hall(1.7, .33, 45, 6000).x


def wheel_end():
    """It lies down. One of the lamps goes on blinking."""
    x = Track(9 * SR); x.add(drum(30, 3, 2.8, 1.9, 2, 1800), 0, 1.4); x.add(braam('C1', 4), 0, .6); x.add(shout(tones('Cm'), 1.8, 14, 1.3), 0, .45); t = T(3); x.add(np.array([band(noise(3), 60, 1600) for _ in 'lr']) * np.exp(-t * 1.7), 0, .6)
    s = 2.6
    for k, (_, note, held) in enumerate(WALTZ[:6]): x.add(comb(h.up(note, -(k > 3))), s, .26 - .03 * k, .3); s += held * (.3 + .07 * k)
    return x.hall(2.8, .45, 40, 5000).x


def carousel():
    """Its own barrel organ, which knows one other tune. Sixteen bars of 1.5 seconds."""
    n = 24 * SR; x = Track(n)
    for q, note, held in OTHER: x.add(fairground(note, held * TURN * .8, .004), q * TURN, .34); x.add(fairground(h.up(note, 12), .09, .004), q * TURN, .12)
    for i, name in enumerate(PARK.chords[8:16]):
        c = tones(name)
        for bar in range(2):
            x.add(take(fairground, (c[0], c[2])[bar] + '3', TURN * .7), i * 3 + bar * 1.5, .3)
            for q in (1, 2):
                for note in c: x.add(take(fairground, note + '4', TURN * .3), i * 3 + bar * 1.5 + q * TURN, .12)
    y = wow(x.hall(.9, .2).x, ((7, .05, .7), (17.5, .07, .9)), .003, 24); return np.array([y.mean(0)] * 2)


# ---- the zoo: F sharp minor and seven to the bar, 48 bars in three verses. Whoever counts along is always one step short.
ZOO = Song(120, 'Gbm Gbm D Gbm Bm A Db Gbm  Gbm E D Bm Gbm G Db Db  Gbm Gbm G Gbm D Bm G Db', 8)
STEP7 = ZOO.bar / 14  # Fourteen steps in a bar: two, two and three eighths.
# The lion's call: eighths of two bars, half steps above F sharp, eighths held.
CALL = [(0, 0, 2), (2, 7, 5), (7, 8, 2), (9, 7, 2), (11, 3, 3)]


def skin(f, slap=0.):
    """A drum played with the hands."""
    t = T(.7); return np.tanh((drum(f, .7, .5, 9, .5, 1600) * (1 - .6 * slap) + band(noise(.7), 500, 4200) * np.exp(-t * 55) * (.25 + 1.1 * slap)) * 1.3)


def tongue(note, d=1.3):
    """The longest bars of a wooden xylophone, far too low to ring."""
    t = T(d); f = hz(note); return (np.sin(2 * np.pi * f * t) * np.exp(-t * 4) + .22 * np.sin(2 * np.pi * f * 3.98 * t) * np.exp(-t * 24) + band(noise(d), 80, 600) * np.exp(-t * 70) * .4) * np.minimum(1, t / .003) * np.minimum(1, (d - t) * 12)


def reed_flute(path, d, breath=.5):
    """A flute as long as an arm. `path` is seconds and notes."""
    t = T(d); at, to = zip(*[(s, np.log2(hz(n))) for s, n in path])
    f = 2 ** (np.interp(t, at, to) + .006 * np.sin(2 * np.pi * 4.7 * t) * np.clip((t - .4) / .6, 0, 1)); w = 2 * np.pi * np.cumsum(f) / SR; mid = 2 ** np.mean(to)
    return (np.sin(w) + .22 * np.sin(2 * w) + .1 * np.sin(3 * w) + band(noise(d), mid * .8, mid * 4) * breath * (.6 + 1.2 * np.exp(-t * 14))) * swell(t, .09, .25) * .8


def insects(n):
    """Every bush is full of them. Wraps."""
    d = n / SR; t = np.arange(n) / SR; x = np.zeros((2, n))
    for f, r, k, p in ((4300, 17, .5, .2), (5100, 23, .33, .8), (3700, 11, .21, .6)):
        y = np.sin(2 * np.pi * swings(f, d) * t) * (np.sin(2 * np.pi * swings(r, d) * t) > 0) * np.clip(np.sin(2 * np.pi * swings(k, d) * t) * 3, 0, 1); x[0] += y * p; x[1] += y * (1 - p)
    return x


def growl(d, f=46):
    """You feel it before you hear it."""
    t = T(d); w = np.cumsum(f * (1 + .25 * np.sin(np.pi * t / d) + .05 * m.rng.standard_normal(len(t)).cumsum() / len(t) ** .5)) / SR
    return band(np.tanh(2.5 * (2 * (w % 1) - 1)) * (.45 + .55 * np.sin(2 * np.pi * 23 * t) ** 2) + noise(d) * .5, 40, 520) * swell(t, d * .4, d * .45)


def zoo_calm():
    low, wood, flute, far = (Track(N) for _ in range(4)); t = np.arange(N) / SR
    low.add(sum(np.sin(2 * np.pi * swings(f) * t) * g for f, g in ((46.2, .7), (46.6, .5), (92.5, .35), (138.6, .12))) * (.7 + .3 * np.sin(2 * np.pi * swings(.05) * t)), 0, .2); far.add(insects(N), 0, .012)
    low.add(band(m.rng.standard_normal(N), 200, 900) * (.3 + .7 * np.sin(2 * np.pi * swings(.04) * t) ** 2), 0, .045)  # Dry grass.
    for i, s, c, verse, at in ZOO:
        for note, p in ((c[0] + '2', -.4), (c[2] + '3', .4)): low.add(strings(note, ZOO.hold + 2, 60, 480, 1.8, 1.8, 5), s - 1, .2, p)
        # One foot after the other, and then half a step nobody took.
        for bar in range(2):
            for e, n, g in (((0, 0, 1), (4, 2, .6), (8, 1, .7)) if (i + bar) % 3 else ((0, 0, 1), (8, 2, .6), (12, 0, .5))): wood.add(take(tongue, c[n] + ('2' if NOTE[c[n]] > 4 else '3')), s + bar * ZOO.bar + e * STEP7 + m.rng.normal(0, .01), .4 * g, -.25)
        if at in (0, 5): wood.add(skin(58), s, .4, .3)
    for bar, path, d in ((2, [(0, 'Db4'), (1.1, 'Db4'), (1.25, 'Gb4'), (3, 'Gb4'), (3.3, 'A4'), (4.6, 'Ab4')], 5.2), (9, [(0, 'D5'), (.9, 'D5'), (1.1, 'B4'), (2.6, 'A4'), (3.6, 'Gb4')], 4.4), (13, [(0, 'F4'), (1.6, 'F4'), (1.9, 'Gb4'), (3.4, 'Gb4')], 3.8), (18, [(0, 'E5'), (1.4, 'E5'), (1.6, 'Db5'), (3, 'B4'), (4.4, 'A4')], 5), (23, [(0, 'Gb4'), (2.2, 'Gb4'), (2.5, 'D4'), (4, 'D4')], 4.4),
                         (28, [(0, 'Ab4'), (1.5, 'F4'), (3.5, 'F4')], 4), (33, [(0, 'Gb4'), (.8, 'Db5'), (2.7, 'Db5'), (3, 'D5'), (4.6, 'Db5')], 5.2), (40, [(0, 'A4'), (1.3, 'A4'), (1.5, 'Gb4'), (3.5, 'E4')], 4.2), (44, [(0, 'G4'), (2, 'G4'), (2.3, 'F4'), (4, 'F4')], 4.6)): flute.add(reed_flute(path, d), bar * ZOO.bar, .26, .3)
    for s, p in ((21, -.7), (53.5, .8), (86, -.5)): far.add(growl(3.2), s, .3, p)
    return low.x + wood.hall(2.6, .4, 80, 2500).x + flute.hall(4.6, .65).x + far.hall(3.5, .5).x


def zoo_tension():
    low, hands, air, flute = (Track(N) for _ in range(4)); deep, high, slap = [skin(66) for _ in range(4)], [skin(118) for _ in range(4)], [skin(150, 1) for _ in range(5)]
    for i, s, c, verse, at in ZOO:
        for k in range(28):
            here, q = s + k * STEP7 + m.rng.normal(0, .004), k % 14
            if q in (0, 4, 8): hands.add(pick(deep), here, .72 if q == 0 else .52, -.1)
            if q in ((6, 11, 13) if verse % 2 else (2, 7, 11)): hands.add(pick(high), here, .42, .35)
            if q in (3, 10) or (verse and q in (6, 12)): hands.add(pick(slap), here, .32, -.4)
            hands.add(tick(5200, 70), here, .13 if q in (0, 4, 8) else .05, .55)  # Seeds in a gourd.
            if q in (0, 4, 8, 11): low.add(take(bass, c[0] + ('1' if NOTE[c[0]] > 4 else '2') if q != 11 else c[2] + ('1' if NOTE[c[2]] > 4 else '2'), .36, 340 + 40 * at), here, .7 if q == 0 else .48)
        t = T(ZOO.hold + .6); note = c[2] + '4'
        for k, p in ((0, -.7), (1, .7)): air.add(strings(h.up(note, k), ZOO.hold + .6, 280, 1900, 3, .5, 4) * (.5 + .5 * np.sin(2 * np.pi * 8 * t)), s - .1, .1 + .015 * at, p)
        if at % 2: air.add(growl(2.4, 52), s + 1.4, .34, (-.6, .6)[i // 2 % 2])
        if at % 4 == 2:
            for k, note in enumerate((c[2] + '5', c[1] + '5', c[2] + '5')): flute.add(reed_flute([(0, note), (.16, h.up(note, -2))], .2, 1.3), s + (8 + 2 * k) * STEP7, .3, .4)
    return low.x + hands.hall(1.3, .28, 70, 6000).x + air.hall(2.8, .45).x + flute.hall(2.2, .4).x


def zoo_fight():
    """Everything in here is faster than you."""
    drums, axes, brass, hands = (Track(N) for _ in range(4)); kick, snare = [drum(52, .38, 1.6, 11, .9, 3200) for _ in range(3)], [np.tanh(band(noise(.38), 220, 6500) * np.exp(-T(.38) * 15) * 1.5 + drum(165, .38, .5, 17, .7)) for _ in range(4)]
    tom = {f: [drum(f, .6, .8, 8) for _ in range(3)] for f in (66, 84, 106)}; slap = [skin(140, .8) for _ in range(5)]
    RIFFS = ({0: 0, 2: 0, 3: 0, 4: 3, 6: 0, 7: 0, 8: 5, 10: 3, 11: 0, 12: 1}, {0: 0, 1: 0, 3: 0, 4: 0, 6: 6, 7: 5, 8: 0, 9: 0, 11: 3, 13: 1}, {0: 0, 4: 0, 8: 1, 12: 0})
    for i, s, c, verse, at in ZOO:
        root = low_root(c); heavy = verse == 2 and at < 4; riff = RIFFS[2 if heavy else (verse + at // 4) % 2]; order = [*riff, 14]
        for k in range(28):
            here, q, hard = s + k * STEP7 + m.rng.normal(0, .003), k % 14, .86 + .14 * m.rng.random(); fill = at in (3, 7) and k >= 20
            if fill: drums.add(pick(tom[(106, 84, 66)[(k - 20) // 3]]), here, (.46 + .05 * (k - 20)) * hard, .6 - .17 * (k - 20))
            else:
                if q in ((0, 8) if heavy else (0, 3, 6, 8, 11)): drums.add(pick(kick), here, (.82 if q == 0 else .58) * hard)
                if q in ((4,) if heavy else (4, 10)): drums.add(pick(snare), here, .52 * hard)
                if q in (2, 5, 7, 9, 12, 13): hands.add(pick(slap), here, .3 * hard, (.5, -.5)[k % 2]); drums.add(pick(tom[(66, 84)[k % 2]]), here, .24 * hard, (-.4, .4)[k % 2])
            if q % 2 == 0: drums.add(tick(5400, 72), here, .16 if q in (0, 4, 8) else .1, .4)
            if q in riff: axes.add(take(guitar, h.up(root, riff[q]), round(min(4 if heavy else 2, order[order.index(q) + 1] - q) * STEP7 * .97, 4), 2 if heavy else 5 if riff[q] or q in (0, 4, 8) else 14), here, .43 if riff[q] or q in (0, 4, 8) else .33)
        # The call goes round the whole pack.
        for e, half, held in CALL:
            note = on_chord(h.up('Gb3', half), c) if held > 2 or e == 0 else h.up('Gb3', half); d = held * 2 * STEP7 * .95
            brass.add(b.horns(note, d, 1.7), s + e * 2 * STEP7, .38, -.25)
            if at >= 4 or verse == 1: brass.add(b.horns(h.up(note, 12), d, 1.4), s + e * 2 * STEP7, .2, .4)
        if at % 4 == 0: brass.add(braam(c[0] + '1', 4), s, .42); drums.add(drum(37, 1.6, 2.2, 2.7, 1.3, 1200), s, .62)
        if at % 4 == 3: brass.add(shout(c, 1.1, 9), s + 20 * STEP7, .3)
    return drums.hall(1.1, .29, 75, 5500).x + hands.hall(1.2, .25).x + axes.hall(.7, .15).x + brass.hall(2, .35).x


def zoo_reptiles():
    """Red lamps, and glass that somebody forgot to close. 48 seconds."""
    n = 48 * SR; low, dry = Track(n), Track(n); t = np.arange(n) / SR
    low.add(sum(np.sin(2 * np.pi * swings(f, 48) * t) * g for f, g in ((60, .4), (120, .3), (46.2, .6), (49, .35))) * (.7 + .3 * np.sin(2 * np.pi * swings(.104, 48) * t)), 0, .24)
    for p, r in ((-.7, .146), (.7, .104)): dry.add(band(m.rng.standard_normal(n), 2600, 8000) * np.clip(np.sin(2 * np.pi * swings(r, 48) * t), 0, 1) ** 3, 0, .16, p)  # Something breathes out.
    for k in range(24):
        s = k * 2
        for e, half, g in ((0, 0, 1), (4, 1, .5), (8, 0, .6)): low.add(tongue(h.up('Gb2', half + (5 if k % 6 == 4 else 0))), s + e * STEP7, .42 * g, -.2)
        if k % 2:  # A rattle, which stops when you do.
            for q in range(int(m.rng.integers(9, 22))): dry.add(tick(6200, 130), s + .3 + q * .031, .3, .6 if k % 4 == 1 else -.6)
        if k % 4 == 2: a, z = (('Db5', 'D5'), ('G5', 'Gb5'), ('A5', 'Ab5'))[k // 4 % 3]; dry.add(reed_flute([(0, a), (.7, z), (1.4, a), (2.1, z), (3, z)], 3.2, .25), s, .2, .3)
        if k % 8 == 5: low.add(growl(2.6, 38), s, .3, -.4)
    return low.x + dry.hall(1.9, .35, 200, 7000).x


def lion_stalks():
    """He is in the grass. Eight seconds, four bars."""
    n = 8 * SR; x = Track(n); t = np.arange(n) / SR; x.add(sum(np.sin(2 * np.pi * swings(f, 8) * t) for f in (46.2, 49)), 0, .3)
    for bar in range(4):
        for e, g in ((0, .9), (1, .5), (8, .7), (9, .4)): x.add(skin(50), bar * 2 + e * STEP7, g)
        x.add(growl(1.7, 48 + 3 * bar), bar * 2 + .2, .5, (-.7, .7)[bar % 2])
    for note, p in (('Db5', -.6), ('D5', .6)): x.add(band(saw(swings(hz(note), 8), t, 1), 350, 3000) * (.5 + .5 * np.sin(2 * np.pi * 8 * t)), 0, .1, p)
    return x.hall(1.8, .32).x


def lion_hunts():
    """And now he is not. Sixteen bars, 32 seconds."""
    n = 32 * SR; drums, axes, brass = (Track(n) for _ in range(3)); kick = [drum(50, .32, 1.8, 13, 1, 3500) for _ in range(3)]; big = [drum(35, 1.5, 2.4, 2.9, 1.7, 1600) for _ in range(3)]; tom = [[drum(f, .5, .9, 9) for _ in range(3)] for f in (64, 82, 104)]
    snare = [np.tanh(band(noise(.32), 220, 6800) * np.exp(-T(.32) * 17) * 1.7 + drum(170, .32, .5, 18, .7)) for _ in range(4)]
    for i, name in enumerate('Gbm G Gbm D Gbm G Bm Db'.split()):
        c = tones(name); root = low_root(c); s = i * 4
        for k in range(28):
            here, q = s + k * STEP7 + m.rng.normal(0, .0018), k % 14; drums.add(pick(tom[(0, 1, 0, 2, 1)[k % 5]]), here, .36, (-.5, 0, .5)[k % 3])
            if q % 2 == 0 or q in (3, 11): drums.add(pick(kick), here, .85 if q == 0 else .58)
            if q in (4, 10): drums.add(pick(snare), here, .56)
            if q == 0: drums.add(pick(big), here, 1.1)
            axes.add(take(guitar, h.up(root, {5: 6, 9: 3, 13: 1}.get(q, 0)), round(STEP7 * .95, 4), 5 if q in (0, 4, 8, 5, 9, 13) else 15), here, .45 if q in (0, 4, 8) else .36)
            brass.add(take(cello, h.up(c[k % 3] + '5', (k // 7) % 2), .11, 4000, 19), here, .24, (-.5, .5)[k % 2])
        for e, half, held in CALL:
            note = h.up('Gb4', half); d = held * 2 * STEP7 * .95; brass.add(b.horns(h.up(note, -12), d, 1.9), s + e * 2 * STEP7, .4, -.3); brass.add(b.horns(h.up(note, -24 if i % 2 else -11), d, 1.6), s + e * 2 * STEP7, .26, .3)
        if i % 2 == 0: brass.add(growl(2.6, 66), s + 1, .7); brass.add(braam(c[0] + '1', 3.5), s, .4)
    return drums.hall(1.1, .28, 45, 5500).x + axes.hall(.7, .15).x + brass.hall(1.7, .3).x


def lion_leaps():
    x = Track(3 * SR); x.add(drum(34, 2.2, 2.7, 2.8, 1.9, 2200), 0, 1.2); x.add(growl(1.6, 92), 0, 1.4); x.add(shout(tones('Gbm'), 1.2, 7, 1.5), 0, .45); x.add(guitar('Gb1', 1.2, 2), 0, .4)
    return x.hall(1.6, .32, 45, 5500).x


def lion_flees():
    """For now."""
    x = Track(8 * SR); x.add(drum(36, 2.4, 2.4, 2.4, 1.6, 1700), 0, 1.1); x.add(braam('Gb1', 3), 0, .5)
    for k in range(9): x.add(skin(58 + (k % 2) * 8), .5 + k * (.2 + .012 * k), .8 * .84 ** k, .1 * k)
    x.add(growl(2.8, 42), 2.2, .5, .7); x.add(reed_flute([(0, 'Gb4'), (.7, 'Db5'), (2, 'Db5'), (2.3, 'D5'), (3.2, 'Db5')], 3.6), 2.4, .3, .2)
    return x.hall(2.8, .45, 45, 4500).x


# ---- the docks: B flat minor, 105 beats a minute, 42 bars in three verses of seven chords, so the last one is always a wave too many
DOCKS = Song(105, 'Bbm Bbm Gb Ab Bbm Fm Gb  Bbm Db Ab Ebm Bbm Gb Fm  Ebm Bbm Gb Db Ebm Fm Fm', 7)


def squeezebox(path, d, push=.5):
    """A concertina with salt in it. `path` is seconds and notes, `push` how hard the bellows are leaned on."""
    t = T(d); at, to = zip(*[(s, np.log2(hz(n))) for s, n in path]); f = 2 ** np.interp(t, at, to); x = 0
    for det, g in ((.9955, 1), (1.0052, .9), (2.003, .3)):
        w = np.cumsum(f * det) / SR + m.rng.random(); x = x + g * (2 * (w % 1) - 1 + .6 * np.sign(np.sin(2 * np.pi * w)))
    bellows = .75 + .25 * np.sin(2 * np.pi * 3.3 * t + 6 * m.rng.random())
    return (band(x, 170, 1500 + 1500 * push) + .4 * band(x, 1100, 1900)) * .3 * bellows * swell(t, .05, .12) + band(noise(d), 700, 3000) * .02 * swell(t, .05, .2)


def crew(note, d, vowel=0., hard=0.):
    """Eight men with no breath left. `vowel` goes from oh to ah, `hard` makes a shout of it."""
    t = T(d); x = 0
    for _ in range(8):
        drift = .004 * np.sin(2 * np.pi * m.rng.uniform(.4, 1.1) * t + 6 * m.rng.random()) + m.rng.normal(0, .004) - hard * .12 * np.clip(t / d, 0, 1) ** 2
        w = np.cumsum(hz(note) * (1 + drift)) / SR + m.rng.random(); x = x + 2 * (w % 1) - 1
    x = x + noise(d) * (.5 + 1.5 * hard)
    y = band(x, 90, 260) * .5 + band(x, 380 + 220 * vowel, 560 + 320 * vowel) + .5 * band(x, 800 + 250 * vowel, 1050 + 300 * vowel) + .12 * band(x, 2300, 2900)
    return y * .16 * (np.minimum(1, t / .02) * np.exp(-t * 3 / d) if hard else swell(t, min(1.1, d * .3), min(1.3, d * .35)))


def planks(d=.42):
    """Sea boots coming down together on a deck with nothing under it. Dull, for nothing here may ring."""
    t = T(d); return np.tanh((drum(58, d, .7, 11, .8, 1100) + band(noise(d), 90, 700) * np.exp(-t * 34) * .8) * 1.3) * np.minimum(1, (d - t) * 25)


def heave(d=1.1):
    """A rope as thick as an arm takes the weight."""
    t = T(d); f = 88 + 40 * np.sin(np.pi * t / d) ** 2 + 7 * np.interp(t, np.arange(0, d + .1, .04), m.rng.standard_normal(len(np.arange(0, d + .1, .04))))
    grains = (np.cumsum(f) / SR) % 1; return band(np.exp(-grains * 9) * noise(d) + np.exp(-grains * 14), 200, 2400) * np.sin(np.pi * t / d) ** 1.5 * .8


def foghorn(note, d):
    """A long way down the river, and it does not mean you."""
    t = T(d); f = hz(note) * (1 - .03 * np.exp(-t * 3) - .05 * np.clip((t - d + .7) / .7, 0, 1)); w = np.cumsum(f) / SR
    return band(sum(np.tanh(3 * np.sin(2 * np.pi * w * k)) / k for k in (1, 1.504, 2)), 40, 620) * swell(t, .35, .8) * .5


def waves(many, lo, hi):
    """Water against piles. Whole swells in the loop."""
    t = np.arange(N) / SR; return band(m.rng.standard_normal(N), lo, hi) * (.12 + .88 * np.maximum(0, np.sin(2 * np.pi * many / 96 * t + 1.1 * np.sin(2 * np.pi * 5 / 96 * t))) ** 2.2)


# The shanty: which eighth of the two bars, note of the chord, octave, how many eighths it is held.
SHANTY = ([(0, 0, 4, 3), (3, 0, 4, 1), (4, 1, 4, 2), (6, 2, 4, 2), (8, 1, 4, 3), (11, 0, 4, 1), (12, 0, 4, 4)], [(0, 2, 4, 3), (3, 1, 4, 1), (4, 2, 4, 4), (8, 1, 4, 2), (10, 0, 4, 2), (12, 2, 3, 4)],
          [(0, 0, 4, 2), (2, 1, 4, 2), (4, 2, 4, 3), (7, 1, 4, 1), (8, 0, 4, 6)], [(0, 1, 4, 3), (3, 2, 4, 1), (4, 1, 4, 2), (6, 0, 4, 2), (8, 2, 3, 8)])


def docks_calm():
    low, box, men, far = (Track(N) for _ in range(4)); t = np.arange(N) / SR; e8 = DOCKS.beat / 2
    low.add(sum(np.sin(2 * np.pi * swings(f) * t) * g for f, g in ((58.27, .8), (58.6, .5), (29.1, .5), (87.3, .16))) * (.65 + .35 * np.sin(2 * np.pi * swings(.0625) * t)), 0, .17)
    low.add(waves(14, 90, 900), 0, .12, -.4); low.add(waves(11, 120, 1300), 0, .08, .5)
    for i, s, c, verse, at in DOCKS:
        # They hum. In the third verse there are more of them.
        for note, g, p in ((c[0] + '2', .5, -.4), (c[2] + '2', .3 + .1 * verse, .4)): men.add(crew(note, DOCKS.hold + .9), s - .4, g, p)
        if at in (0, 1, 3, 4) or verse == 1:
            for e, n, o, long in SHANTY[(at + verse) % 4]:
                if verse == 2 and e > 7: break  # Whoever plays it does not get to the end any more.
                box.add(squeezebox([(0, c[n] + str(o)), (9, c[n] + str(o))], long * e8 * .96, .3), s + e * e8 + m.rng.normal(0, .015), .2, .3)
        if at in (2, 5): far.add(heave(1.6), s + 1.7, .13, (-.7, .7)[i % 2])
        if at in (1, 4): far.add(planks(), s + DOCKS.beat * 4, .22, .5)
    for s, note in ((3, 'Bb1'), (38, 'Bb1'), (70, 'Gb1')): far.add(foghorn(note, 5.2), s, .24, -.5)
    return low.x + men.hall(3.6, .5).x + box.hall(3.2, .4).x + far.hall(5.5, .8, 60, 2200, .5).x


def docks_tension():
    low, box, men, deck = (Track(N) for _ in range(4)); b, e8, s16 = DOCKS.beat, DOCKS.beat / 2, DOCKS.s16; boots = [planks() for _ in range(5)]
    for i, s, c, verse, at in DOCKS:
        for step in range(16):
            here, q = s + step * e8 + m.rng.normal(0, .004), step % 8
            # Heave, and haul: everybody on the first beat, a few on the third, one who is late.
            if q == 0: deck.add(pick(boots), here, .85); deck.add(drum(41, .7, .9, 6, .3, 700), here, .5)
            if q == 4: deck.add(pick(boots), here, .55, .25); deck.add(h.clap(), here, .12 + .04 * verse, -.3)
            if q == 5 and verse: deck.add(pick(boots), here, .22, -.5)
            if q in (0, 3, 4, 6): low.add(take(bass, (c[0] if step < 12 else c[2]) + ('1' if NOTE[c[0] if step < 12 else c[2]] > 3 else '2'), e8 * .95, 280 + 50 * verse), here, .56 if q == 0 else .4)
            # The box chugs between the beats, its bellows short of breath.
            if step % 2: 
                for n in (0, 1, 2): box.add(take(squeezebox, ((0, c[n] + ('4' if n == 0 else '3')), (9, c[n] + ('4' if n == 0 else '3'))), .15, .5), here, .1, .35)
            deck.add(tick(3900, 80), here + e8 / 2, .05, .6)
        if at % 2 == 0: men.add(crew(c[0] + '3', 1.1, .7, .5), s, .3, -.3); men.add(crew(c[2] + '2', .9, .7, .5), s + 4 * b, .3, .3)
        if at % 2: deck.add(heave(1.0), s + 2 * b, .16, (-.6, .6)[verse % 2])
        for note, p in ((c[0] + '3', -.7), (c[1] + '4', .7)): men.add(strings(note, DOCKS.hold + .7, 220, 1100 + 150 * at, 1.6, .7, 4), s - .3, .12, p)
        if at == 6: men.add(foghorn('F1', DOCKS.hold * .9), s, .32)
    return low.x + deck.hall(1.4, .3, 60, 4000).x + box.hall(1.5, .25).x + men.hall(2.6, .4).x


def docks_fight():
    drums, axes, box, men, brass = (Track(N) for _ in range(5)); s16 = DOCKS.s16
    kick, snare, boots = [drum(50, .4, 1.6, 10, .9, 3000) for _ in range(3)], [np.tanh(band(noise(.42), 200, 6000) * np.exp(-T(.42) * 14) * 1.4 + drum(150, .42, .5, 15, .7)) for _ in range(4)], [planks() for _ in range(5)]
    tom = {f: [drum(f, .65, .8, 7) for _ in range(3)] for f in (60, 76, 96)}
    # The guitars haul: long on the one, then hand over hand.
    RIFFS = ({0: 0, 3: 0, 6: 0, 8: 3, 10: 0, 12: 5, 14: 3}, {0: 0, 4: 0, 6: 3, 7: 2, 8: 0, 11: 0, 12: -2, 14: -2}, {0: 0, 2: 0, 3: 0, 6: 1, 8: 0, 10: 0, 11: 0, 12: 6, 14: 5})
    JIG = (0, 3, 7, 12, 10, 7, 3, 7, 0, 3, 5, 7, 8, 7, 5, 3)
    for i, s, c, verse, at in DOCKS:
        low = low_root(c); riff = RIFFS[verse]; order = [*riff, 16]; last = at == 6
        for step in range(32):
            here, q, hard = s + step * s16 + m.rng.normal(0, .0025), step % 16, .86 + .14 * m.rng.random(); fill = step >= 24 and at in (3, 6)
            if q in (0, 6, 8, 11) and not fill: drums.add(pick(kick), here, .8 * hard)
            if q in (4, 12) and not fill: drums.add(pick(snare), here, .5 * hard)
            if q == 0: drums.add(pick(boots), here, .7); drums.add(drum(37, .9, 1.2, 4.5, .4, 700), here, .4)
            if fill: drums.add(pick(tom[(96, 76, 60)[(step - 24) // 3]]), here, (.4 + .05 * (step - 24)) * hard, .6 - .16 * (step - 24))
            elif q in (3, 7, 14): drums.add(pick(tom[(60, 76, 96)[step % 3]]), here, .3 * hard, (.5, -.5)[step % 2])
            if step % 2 == 0: drums.add(tick(4800 if step % 4 else 3700, 75), here, .09 if step % 4 else .14, .4)
            if q in riff: axes.add(take(guitar, h.up(low, riff[q]), round(min(4, order[order.index(q) + 1] - q) * s16, 4), 4 if riff[q] else 13), here, .42 if riff[q] or q == 0 else .35)
            # The same box as before, and now it is played by somebody who has seen what is coming over the rail.
            if verse != 1 or step % 2 == 0: note = h.up(c[0] + '4', JIG[step % 16] if c[1] in ('Db', 'Ab', 'Gb') and c[0] in ('Bb', 'F', 'Eb') else (0, 4, 7, 12, 11, 7, 4, 7, 0, 4, 5, 7, 9, 7, 5, 4)[step % 16]); box.add(take(squeezebox, ((0, note), (9, note)), .13, .9), here, .22 if step % 4 else .3, -.4)
        for k in (0, 1): men.add(crew(c[0] + '3', .8, 1, .9), s + k * DOCKS.bar, .5, (-.35, .35)[k]); men.add(crew(c[2] + '2', .8, 1, .9), s + k * DOCKS.bar, .4, (.35, -.35)[k])
        if at in (0, 4): brass.add(braam(c[0] + '1'), s, .46); drums.add(drum(38, 1.6, 2.2, 2.7, 1.4, 1200), s, .55)
        if last: brass.add(foghorn('F1', DOCKS.hold), s, .5)
    return drums.hall(1.1, .28, 70, 5000).x + axes.hall(.7, .15).x + box.hall(1.3, .28).x + men.hall(1.8, .35).x + brass.hall(2.8, .45).x


PARTS = {'garage-calm': garage_calm, 'garage-tension': garage_tension, 'garage-fight': garage_fight, 'forest-calm': forest_calm, 'forest-tension': forest_tension, 'forest-fight': forest_fight,
         'town-calm': town_calm, 'town-tension': town_tension, 'town-fight': town_fight,
         'sewer-calm': sewer_calm, 'sewer-tension': sewer_tension, 'sewer-fight': sewer_fight,
         'city-calm': city_calm, 'city-tension': city_tension, 'city-fight': city_fight,
         'park-calm': park_calm, 'park-tension': park_tension, 'park-fight': park_fight, 'park-inside': park_inside,
         'wheel-bolts': wheel_bolts, 'wheel-rolls': wheel_rolls, 'wheel-snaps': wheel_snaps, 'wheel-end': wheel_end, 'park-carousel': carousel,
         'zoo-calm': zoo_calm, 'zoo-tension': zoo_tension, 'zoo-fight': zoo_fight, 'zoo-reptiles': zoo_reptiles,
         'lion-stalks': lion_stalks, 'lion-hunts': lion_hunts, 'lion-leaps': lion_leaps, 'lion-end': lion_flees,
         'docks-calm': docks_calm, 'docks-tension': docks_tension, 'docks-fight': docks_fight}
ONCE = ('wheel-snaps', 'wheel-end', 'lion-leaps', 'lion-end')


def compose(name, folder):
    m.rng = np.random.default_rng(list(PARTS).index(name) + 91)
    m.save(name, b.finish_once(PARTS[name]()) if name in ONCE else m.finish(PARTS[name]()), folder, 0 if name in ONCE else m.WRAP)


if __name__ == '__main__':
    if '--' in sys.argv:
        folder, *names = sys.argv[sys.argv.index('--') + 1:]
        m.pack(folder, *(names or PARTS))
    else:
        from multiprocessing import Pool
        with Pool(5) as pool: pool.starmap(compose, [(name, sys.argv[1]) for name in sys.argv[2:] or PARTS])
