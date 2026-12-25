"""Composes the music in src/assets/sounds/music. Every note is made here with sums, so nothing in it belongs to anyone else.

    python art/music.py "scratch folder" [layer...]                       composes the layers (needs numpy)
    blender --background --python art/music.py -- "scratch folder" [layer...]   packs them into the game as ogg

Three layers, all two minutes long and all on the same beat and chords, so any of them can play together:
calm is the dead city, tension is them coming, fight is the drums and guitars. src/view/music.ts mixes them.
menu is a piece of its own for the main menu: as long, but slower and in E minor.
The music of the boss fights is in boss_music.py, which plays the same instruments.
"""
import sys, wave
from pathlib import Path

import numpy as np

SR, BPM, SECONDS = 32000, 96, 120
# The start is repeated after the end and the end before the start, so packing cannot leave a click where it loops.
WRAP = 0.25
N, BEAT, BAR = SR * SECONDS, 60 / BPM, 240 / BPM
LAYERS = ('calm', 'tension', 'fight', 'menu')
OUT = Path(__file__).resolve().parent.parent / 'src/assets/sounds/music'

NOTE = {n: i for i, n in enumerate('C Db D Eb E F Gb G Ab A Bb B'.split())}
CHORD = {'Dm': 'D F A', 'Bb': 'Bb D F', 'Gm': 'G Bb D', 'Eb': 'Eb G Bb', 'A': 'A Db E', 'C': 'C E G', 'F': 'F A C',
         'Em': 'E G B', 'Am': 'A C E', 'B': 'B Eb Gb', 'G': 'G B D'}
# Three verses of 40 seconds, two bars to a chord. D minor, with the E flat that never sounds safe.
CHORDS = 'Dm Dm Bb Gm Dm Bb Eb A  Dm C Bb Gm F C Eb A  Dm Eb Dm Bb Gm Dm Eb A'.split()
HOLD = 2 * BAR
rng = np.random.default_rng(11)


def hz(name): return 440 * 2 ** ((NOTE[name[:-1]] + 12 * int(name[-1]) - 57) / 12)
def T(d): return np.arange(int(round(d * SR))) / SR
def tones(chord): return CHORD[chord].split()
def rms(x): return np.sqrt((x ** 2).mean())
def noise(d): return rng.standard_normal(len(T(d)))


def band(x, lo=0, hi=None, steep=4):
    """Keeps lo to hi Hz, with gentle edges."""
    f = np.fft.rfftfreq(len(x), 1 / SR)
    g = np.ones_like(f)
    if lo: g /= 1 + (lo / np.maximum(f, 1e-3)) ** steep
    if hi: g /= 1 + (f / hi) ** steep
    return np.fft.irfft(np.fft.rfft(x) * g, len(x))


def saw(f, t, voices=5, spread=.005):
    """Many players on one note, none quite in tune."""
    return sum(2 * ((f * (1 + spread * (2 * v / max(1, voices - 1) - 1)) * t + rng.random()) % 1) - 1 for v in range(voices)) / voices ** .5


class Track:
    """Two minutes that wrap round: what rings past the end is heard at the start."""
    def __init__(self, n=N): self.x, self.n = np.zeros((2, n)), n

    def add(self, s, when, gain=1., pan=0.):
        i = (int(round(when * SR)) + np.arange(s.shape[-1])) % self.n
        sides = s if s.ndim == 2 else (s, s)
        for side, a in enumerate((np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4))):
            self.x[side, i] += sides[side] * gain * a * 1.414

    def hall(self, seconds, wet, lo=140, hi=3500, dry=1.):
        """A big empty place around it, which also wraps."""
        for side in (0, 1):
            t = T(seconds)
            ir = band(rng.standard_normal(len(t)) * np.exp(-6.9 * t / seconds) * np.minimum(1, t / .02), lo, hi)
            self.x[side] = self.x[side] * dry + np.fft.irfft(np.fft.rfft(self.x[side]) * np.fft.rfft(ir / np.sqrt((ir ** 2).sum()), self.n), self.n) * wet
        return self


def take(play, *how, takes={}):
    """One of four recordings of a short note, so repeats differ without playing each of them anew."""
    key = (play, *how, rng.integers(4))
    if key not in takes: takes[key] = play(*how)
    return takes[key]


def swell(t, rise, fall):
    d = t[-1]
    return np.sin(np.pi / 2 * np.clip(t / rise, 0, 1)) ** 2 * np.sin(np.pi / 2 * np.clip((d - t) / fall, 0, 1)) ** 2


def strings(note, d, lo, hi, rise, fall, voices=5, spread=.005):
    t = T(d); env = swell(t, rise, fall)
    return np.array([band(saw(hz(note), t, voices, spread), lo, hi) * env for _ in 'lr'])


def piano(note, d=5., soft=1.):
    """An old upright, felt on the hammers. High partials run sharp and die first."""
    t, f, x = T(d), hz(note), 0
    for wire in (-.0009, .0007):
        for n in range(1, 10):
            fn = f * (1 + wire) * n * np.sqrt(1 + .0006 * n * n)
            x = x + np.sin(2 * np.pi * fn * t + rng.random() * 6) * n ** -1.1 * np.exp(-n * .34 * soft) * np.exp(-t * (.75 + .5 * n) * (f / 300) ** .4)
    x += band(noise(d), 90, 700) * np.exp(-t * 45) * .25
    return x * np.minimum(1, t / .004) * np.minimum(1, (d - t) * 3)


def bowed_metal(f, d):
    """A road sign in the wind, or something that sounds like one."""
    t = T(d); x = 0
    for m in (1, 1.47, 2.09, 2.56, 3.39, 4.08):
        x = x + np.sin(2 * np.pi * f * m * t + 1.2 * np.sin(2 * np.pi * (.13 + .11 * rng.random()) * t + 6 * rng.random())) * m ** -1.2 * (.6 + .4 * np.sin(2 * np.pi * (.2 + .5 * rng.random()) * t + 6 * rng.random()))
    return x * swell(t, d * .55, d * .4)


def drum(f, d, bend=.9, ring=7., skin=.9, top=2600):
    t = T(d); w = f * (1 + bend * np.exp(-t * 38))
    body = np.sin(2 * np.pi * np.cumsum(w) / SR) + .35 * np.sin(2 * np.pi * np.cumsum(w * 1.59) / SR) * np.exp(-t * 9)
    return np.tanh(1.7 * (body * np.exp(-t * ring) + band(noise(d), 180, top) * np.exp(-t * 42) * skin)) * np.minimum(1, (d - t) * 20)


def clang(d=.9):
    """A bin or a car door, hit with a pipe."""
    t = T(d)
    x = sum(np.sin(2 * np.pi * f * t + 6 * rng.random()) * np.exp(-t * k) for f, k in ((311, 8), (487, 10), (742, 13), (1130, 17), (1733, 22), (2411, 30)))
    return np.tanh(x * .5 + band(noise(d), 500, 6000) * np.exp(-t * 30) * 1.2)


def tick(f, decay=110): t = T(.08); return band(noise(.08), f * .7, f * 1.5) * np.exp(-t * decay) * 2


def bass(note, d, bright):
    t = T(d)
    x = .7 * saw(hz(note), t, 3, .004) + saw(hz(note) * 2, t, 3, .004)
    return np.tanh((band(x, 28, 170) + band(x, 170, bright) * np.exp(-t * 14)) * 1.4) * np.minimum(1, t / .004) * np.minimum(1, (d - t) / .03) * np.exp(-t * 3.5)


def cello(note, d, bright, bite=9.):
    """Short bows, near the bridge."""
    t = T(d)
    return band(saw(hz(note), t, 4, .004) + noise(d) * .12, 90, bright) * np.minimum(1, t / .012) * np.exp(-t * bite) * np.minimum(1, (d - t) / .03)


def guitar(root, d, mute):
    """A low power chord through a broken amplifier. Played twice, once for each ear."""
    t = T(d); f = hz(root); sides = []
    for _ in 'lr':
        x = sum(g * saw(f * m, t, 2, .0025) for m, g in ((1, 1), (1.4983, .8), (2, .7)))
        x = band(x, 70, 1400) * (np.exp(-t * mute) * .9 + .1 * np.exp(-t * 2)) + band(noise(d), 300, 1500) * np.exp(-t * 90) * .5
        sides.append(band(np.tanh(x * 5) , 75, 1900) * np.minimum(1, t / .003) * np.minimum(1, (d - t) / .025) * np.exp(-t * mute * .35))
    return np.array(sides)


def braam(root, d=4.5):
    t = T(d); f = hz(root); sides = []
    for _ in 'lr':
        x = sum(g * saw(f * m, t, 7, .007) for m, g in ((1, 1), (2, .9), (3, .45), (4, .4)))
        k = np.exp(-t * 1.9)
        sides.append(np.tanh((band(x, 28, 260) * (1 - k * .4) + band(np.tanh(x * 1.6), 28, 1900) * k) * .9) * np.minimum(1, t / .03) * np.exp(-t * .9) * np.minimum(1, (d - t) * 3))
    return np.array(sides)


def chords():
    for i, name in enumerate(CHORDS): yield i, i * HOLD, name, tones(name)


def calm():
    pad, bells, low = Track(), Track(), Track()
    for i, s, name, c in chords():
        # Close, dark voicings that move as little as they can.
        for n, (note, g) in enumerate(((c[0] + '2', .8), (c[2] + ('2' if NOTE[c[2]] > 4 else '3'), .7), (c[1] + '3', .55), (c[0] + ('3' if NOTE[c[0]] > 4 else '4'), .3))):
            pad.add(strings(note, HOLD + 2.2, 60, 520, 2.1, 2.1), s - 1.1, .3 * g, (-.5, .4, -.15, .55)[n])
        low.add(strings(c[0] + '1', HOLD + 1.6, 30, 150, 1.5, 1.5, 3, .003), s - .8, .55)
    t = np.arange(N) / SR
    whole = lambda f: round(f * SECONDS) / SECONDS  # Whole turns in the loop, so it meets itself.
    drone = sum(np.sin(2 * np.pi * whole(f) * t) * g for f, g in ((36.7, .8), (36.95, .6), (73.4, .5), (73.7, .4), (110, .12)))
    low.add(drone * (.7 + .3 * np.sin(2 * np.pi * whole(.05) * t)), 0, .3)
    # Something is out there: thin metal, far off, never on the beat.
    for s, f, p, d in ((6.2, 392, -.8, 9), (21, 294, .8, 11), (33.5, 466, -.5, 8), (47, 330, .7, 10), (63, 294, -.8, 12), (76, 523, .6, 8), (88.4, 392, .85, 10), (104, 311, -.7, 12)):
        bells.add(bowed_metal(f, d), s, .042, p)
    # The tune. Bar, beat, note: a few words, and long gaps between them.
    tune = [(0, 0, 'A4', 1), (0, 2, 'F4', .8), (1, 0, 'E4', .8), (1, 2, 'D4', .9), (4, 1, 'D5', .8), (4, 3, 'Bb4', .7), (5, 2, 'A4', .8), (8, 0, 'A4', 1), (8, 2, 'F4', .8), (9, 0, 'E4', .7), (9, 1.5, 'F4', .7), (9, 3, 'D4', .9),
            (12, 1, 'Bb4', .9), (12, 3, 'G4', .7), (14, 0, 'A4', .8), (14, 2, 'E4', .7), (15, 0, 'Db4', .9),
            (17, 0, 'D5', .8), (18, 0, 'C5', .8), (18, 3, 'G4', .7), (22, 1, 'Bb4', .7), (22, 3, 'D5', .8), (24, 2, 'C5', .8), (25, 0, 'A4', .8), (28, 0, 'Bb4', .8), (28, 2, 'G4', .7), (29, 0, 'Eb4', .8), (30, 2, 'E4', .8),
            (32, 0, 'F4', 1), (32, 2, 'A4', .8), (33, 0, 'D5', .9), (34, 1, 'Eb5', .7), (35, 0, 'Bb4', .8), (36, 0, 'A4', .9), (37, 0, 'F4', .8), (40, 1, 'G4', .8), (40, 3, 'Bb4', .8), (42, 0, 'A4', 1), (42, 2, 'F4', .8), (43, 0, 'D4', .8), (46, 0, 'Db4', .9), (47, 0, 'E4', .7)]
    for bar, beat, note, g in tune:
        bells.add(piano(note), bar * BAR + beat * BEAT + rng.normal(0, .012), .32 * g, .25)
    for bar in range(0, 48, 4): bells.add(piano(tones(CHORDS[bar // 2])[0] + '2', 6), bar * BAR, .24, -.25)
    return low.x + pad.hall(3.5, .5).x + bells.hall(5.5, .75, dry=.6).x


def tension():
    low, bows, air, drums = Track(), Track(), Track(), Track()
    for i, s, name, c in chords():
        verse, last = i // 8, i % 8 == 7
        for step in range(32):
            at = s + step * BEAT / 4
            if step % 2 == 0:
                # The pulse opens up through each verse.
                note = c[0] + '1' if step % 16 != 14 else c[2] + '1'
                low.add(take(bass, note, .3, 260 + 60 * (i % 8)), at, (.62 if step % 8 == 0 else .4))
            pattern = ((0, 3, 6, 8, 11, 14), (0, 2, 3, 6, 8, 10, 11, 14), (0, 3, 4, 7, 8, 11, 12, 15))[verse]
            if step % 16 in pattern:
                k = pattern.index(step % 16)
                note = c[(0, 1, 0, 2, 1, 0, 2, 1)[k]] + ('3' if k % 4 == 3 else '2')
                bows.add(take(cello, note, .28, 1300), at + rng.normal(0, .004), .5 if step % 4 else .64, -.35)
            if step % 4 == 2: drums.add(tick(4200 + 500 * (step % 8)), at, .13, .5)
        # A heart, under every other beat.
        for beat in (0, 2, 4, 6):
            drums.add(drum(46, .5, .7, 8, .3, 900), s + beat * BEAT, .42)
            drums.add(drum(43, .45, .6, 9, .2, 900), s + (beat + .36) * BEAT, .24)
        # Bows shaking on two notes that rub against each other.
        t = T(HOLD + 1.2); shake = .55 + .45 * np.sin(2 * np.pi * (7.5 + .6 * np.sin(2 * np.pi * .3 * t)) * t)
        for note, p in ((c[0] + '4', -.7), (c[2] + '4', .7)):
            air.add(strings(note, HOLD + 1.2, 250, 1500, HOLD * .7, .9, 4) * shake, s - .2, .16 if i % 2 else .1, p)
        if last or i % 8 == 3:
            air.add(strings('D4', HOLD, 300, 1700, HOLD * .9, .1, 6, .012) * (T(HOLD) / HOLD) ** 2, s, .3)
            air.add(strings('Eb4', HOLD, 300, 1700, HOLD * .9, .1, 6, .012) * (T(HOLD) / HOLD) ** 2, s, .25)
    return low.x + bows.hall(1.3, .35).x + air.hall(3, .5).x + drums.hall(1.2, .25).x


def fight():
    drums, iron, axes, brass, bows = Track(), Track(), Track(), Track(), Track()
    # A few of each, so no drum sounds twice the same in a row.
    kick = [drum(52, .45, 1.6, 9, .8, 3000) for _ in range(3)]
    tom = {f: [drum(f, .7, .8, 7) for _ in range(3)] for f in (66, 80, 97)}
    metal = [clang() for _ in range(4)]
    snare = [np.tanh(band(noise(.4), 250, 6500) * np.exp(-T(.4) * 15) * 1.3 + drum(165, .4, .5, 18, .6)) for _ in range(4)]
    pick = lambda takes: takes[rng.integers(len(takes))]
    KICKS = ((0, 6, 8, 11), (0, 3, 6, 8, 10, 14), (0, 7, 10))
    TOMS = ((3, 6, 10, 11, 14), (2, 3, 6, 7, 10, 11, 14, 15), (3, 5, 6, 11, 13, 14))
    CHUGS = ((0, 1, 3, 4, 6, 8, 9, 11, 12, 14), (0, 2, 3, 4, 6, 7, 8, 10, 11, 12, 14, 15), (0, 1, 2, 4, 7, 8, 9, 10, 12, 15))
    for i, s, name, c in chords():
        verse, half = i // 8, 16 <= i < 20  # The third verse starts slow and heavy.
        root = c[0] + ('1' if NOTE[c[0]] >= NOTE['A'] else '2')  # As low as a guitar goes.
        for step in range(32):
            at, q = s + step * BEAT / 4 + rng.normal(0, .0025), step % 16
            hard = .85 + .15 * rng.random()
            fill = i % 4 == 3 and step >= 24
            if q in ((0, 10) if half else KICKS[verse]): drums.add(pick(kick), at, .8 * hard)
            if q in ((8,) if half else (4, 12)): drums.add(pick(snare), at, .4 * hard, .1); iron.add(pick(metal), at, .13 * hard, -.4)
            if fill: drums.add(pick(tom[(97, 80, 66)[(step - 24) // 3]]), at, (.4 + .05 * (step - 24)) * hard, .6 - .15 * (step - 24))
            elif q in TOMS[verse] and not (half and q % 2): drums.add(pick(tom[(66, 80, 97)[step % 3]]), at, .36 * hard, (.5, -.5)[step % 2])
            if step % 2 == 0: iron.add(tick(5200 if q % 4 else 3900, 80), at, .1 if q % 4 else .15, .35)
            if half:
                if q in (0, 10): axes.add(guitar(root, (10 if q == 0 else 6) * BEAT / 4, 1.2), at, .34)
            elif q in CHUGS[verse]:
                axes.add(take(guitar, root, BEAT / 4 * 1.05, 16 if q % 8 else 7), at, .36 if q % 8 else .44)
            # High bows sawing away, only in the second half of a verse.
            if i % 8 >= 4 and not half and q % 2 == 0:
                bows.add(take(cello, c[(0, 2, 1, 2)[(q // 2) % 4]] + '4', .2, 2200, 13), at, .1, -.55)
        if i % 4 == 0: brass.add(braam(c[0] + '1'), s, .5); drums.add(drum(38, 1.6, 2.2, 2.6, 1.4, 1200), s, .7)
        elif i % 4 == 2: brass.add(braam(c[0] + '1', 3), s, .26)
    return drums.hall(1.1, .3, 90, 5000).x + iron.hall(1.8, .45).x + axes.hall(.7, .15).x + brass.hall(2.5, .4).x + bows.hall(1.5, .4).x


def menu():
    """What is left after everyone has gone: a clock, an old piano and one cello, and for a moment the anger underneath."""
    beat = 60 / 64; bar = 4 * beat; hold = 2 * bar  # 32 slow bars are two minutes.
    low, pad, solo, keys, far, drums, axes = (Track() for _ in range(7))
    t = np.arange(N) / SR
    whole = lambda f: round(f * SECONDS) / SECONDS
    low.add(sum(np.sin(2 * np.pi * whole(f) * t) * g for f, g in ((41.2, .8), (41.5, .5), (82.4, .4), (82.8, .3), (123.5, .1))) * (.7 + .3 * np.sin(2 * np.pi * whole(.04) * t)), 0, .22)
    low.add(band(rng.standard_normal(N), 90, 420) * (.5 + .5 * np.sin(2 * np.pi * whole(.075) * t) ** 2), 0, .035)  # Wind down the avenue.
    # Two bars each. The loud part is the third line.
    changes = 'Em C Am B  Em G Am B  Em F C B  Am Em F B'.split()
    for i, name in enumerate(changes):
        c, s, line = tones(name), i * hold, i // 4
        full = (.55, .8, 1, .6)[line]
        low.add(strings(c[0] + '1', hold + 1.6, 30, 160, 1.2, 1.4, 3, .003), s - .6, .45 * full)
        for n, (note, g) in enumerate(((c[0] + '2', .8), (c[2] + '2', .6), (c[1] + '3', .55), (c[2] + '3', .35))):
            pad.add(strings(note, hold + 2.4, 60, 480 + 260 * line * (line < 3), 2.2, 2.2), s - 1.1, .24 * g * full, (-.5, .4, -.2, .6)[n])
        # The piano turns the same three notes over and over, and leaves the last beat empty.
        for b in range(2):
            for q, (note, g) in enumerate(((c[0] + '3', .8), (c[2] + '3', .55), (c[1] + '4', .7), (c[2] + '3', .45), (c[0] + '4', .6), (c[1] + '4', .4))):
                if line == 0 and q in (3, 5): continue
                keys.add(piano(note, 4, 1.3), s + b * bar + q * beat / 2 + rng.normal(0, .014), .2 * g, -.2)
        if line in (1, 2) or i == 3: keys.add(piano(c[0] + '2', 6), s, .3, -.3)
        if line == 2:
            axes.add(guitar(c[0] + ('1' if NOTE[c[0]] >= NOTE['A'] else '2'), hold - .1, .35), s, .3)
            for b in range(2):
                drums.add(drum(48, 1.1, 1.2, 4.5, .8, 1800), s + b * bar, .75)
                drums.add(drum(64, .8, .8, 6, .7), s + (b * 4 + 2.5) * beat, .45, .3)
                drums.add(drum(80, .8, .8, 6, .7), s + (b * 4 + 3) * beat, .4, -.3)
        elif i > 1: drums.add(drum(41, 1.8, 1, 2.6, .5, 700), s, .5)
        if i in (8, 12): drums.add(clang(1.6), s, .16, .5)
    for i in range(int(SECONDS / beat)): drums.add(tick(3400 if i % 2 else 2700, 90), i * beat, .1 if i % 2 else .13, .55)
    # The cello's song. Bar, beat, note, beats held, loudness.
    song = [(6, 2, 'B2', 2, .5), (7, 0, 'Eb3', 4, .6),
            (8, 0, 'E3', 3, .8), (8, 3, 'Gb3', 1, .7), (9, 0, 'G3', 4, .9), (10, 0, 'B3', 3, .9), (10, 3, 'A3', 1, .7), (11, 0, 'G3', 4, .8), (12, 0, 'E3', 2, .8), (12, 2, 'A3', 2, .8), (13, 0, 'C4', 4, .9), (14, 0, 'B3', 6, .9),
            (16, 0, 'E4', 3, 1), (16, 3, 'D4', 1, .9), (17, 0, 'B3', 4, 1), (18, 0, 'C4', 3, 1), (18, 3, 'A3', 1, .8), (19, 0, 'F3', 4, .9), (20, 0, 'G3', 2, .9), (20, 2, 'C4', 2, 1), (21, 0, 'E4', 4, 1), (22, 0, 'Eb4', 4, 1), (23, 0, 'B3', 4, .8),
            (24, 0, 'C4', 4, .7), (25, 0, 'A3', 4, .7), (26, 0, 'B3', 3, .7), (26, 3, 'G3', 1, .5), (27, 0, 'E3', 4, .6), (28, 0, 'F3', 6, .6), (30, 0, 'Eb3', 6, .45)]
    for b, q, note, beats, g in song:
        d = beats * beat + .5; s = T(d); f = hz(note)
        bend = f * (1 + .0045 * np.sin(2 * np.pi * 5.1 * s) * np.clip((s - .35) / .6, 0, 1))
        turns = np.cumsum(bend) / SR
        voice = sum(2 * ((turns * k + rng.random()) % 1) - 1 for k in (1, 1.0015)) + noise(d) * .1
        solo.add(band(voice, 110, 1500) * swell(s, .28, .45), b * bar + q * beat - .06, .3 * g, .2)
    for s, f, p, d in ((3, 330, -.8, 10), (24, 247, .8, 12), (50, 294, -.6, 9), (92, 330, .8, 11), (108, 233, -.8, 12)): far.add(bowed_metal(f, d), s, .05, p)
    return low.x + pad.hall(3.5, .5).x + solo.hall(3.2, .55).x + keys.hall(4.5, .6, dry=.8).x + far.hall(6, .9, dry=.4).x + drums.hall(2.6, .45).x + axes.hall(1.4, .3).x


def finish(x):
    """Leaves a dip where groans and growls live, evens out the peaks and matches the loudness of the layers. The game sets the balance."""
    N = x.shape[-1]; f = np.fft.rfftfreq(N, 1 / SR)
    dip = 1 - .38 * np.exp(-(np.log2(np.maximum(f, 1) / 900) / .9) ** 2)
    dip *= f ** 4 / (f ** 4 + 38 ** 4)
    x = np.array([np.fft.irfft(np.fft.rfft(side) * dip, N) for side in x])
    # Bass from the middle: it is stronger there, and small speakers lose it otherwise.
    mid = (np.fft.rfft(x[0]) + np.fft.rfft(x[1])) / 2 / (1 + (f / 110) ** 4)
    x = np.array([np.fft.irfft(np.fft.rfft(side) * (1 - 1 / (1 + (f / 110) ** 4)) + mid, N) for side in x])
    for _ in range(3): x = np.tanh(x * .14 / rms(x) / .8) * .8
    return x


def compose(name, folder):
    global rng
    rng = np.random.default_rng(LAYERS.index(name) + 11)
    save(name, finish({'calm': calm, 'tension': tension, 'fight': fight, 'menu': menu}[name]()), folder)


def save(name, x, folder, wrap=WRAP):
    N = x.shape[-1]; f = np.fft.rfftfreq(N, 1 / SR); p = sum(np.abs(np.fft.rfft(side)) ** 2 for side in x)
    edges = (0, 60, 120, 250, 500, 1000, 2000, 4000, 16000)
    shares = ' '.join(f'{b}:{10 * np.log10(p[(f >= a) & (f < b)].sum() / p.sum()):.0f}' for a, b in zip(edges, edges[1:]))
    turns = ' '.join(f'{20 * np.log10(rms(x[:, int(s * SR):int((s + 10) * SR)])):.0f}' for s in range(0, N // SR, 10))
    seam = np.abs(x[:, 0] - x[:, -1]).max() / np.abs(np.diff(x)).max()
    print(f'{name}: rms {rms(x):.3f} peak {np.abs(x).max():.2f} seam {seam:.2f} | dB up to Hz {shares} | every 10 s {turns}')
    x = np.pad(x, ((0, 0), (int(wrap * SR),) * 2), mode='wrap')
    with wave.open(str(Path(folder) / f'{name}.wav'), 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((x.T * 32767).astype('<i2').tobytes())


def pack(folder, *names):
    import aud
    OUT.mkdir(parents=True, exist_ok=True)
    for name in names or LAYERS:
        aud.Sound(str(Path(folder) / f'{name}.wav')).write(str(OUT / f'{name}.ogg'), SR, 2, aud.FORMAT_S16, aud.CONTAINER_OGG, aud.CODEC_VORBIS, 96000)
        print('packed', name, (OUT / f'{name}.ogg').stat().st_size // 1024, 'KB', aud.Sound(str(OUT / f'{name}.ogg')).length / SR, 's')


if __name__ == '__main__':
    if '--' in sys.argv: pack(*sys.argv[sys.argv.index('--') + 1:])
    else:
        from multiprocessing import Process
        jobs = [Process(target=compose, args=(name, sys.argv[1])) for name in sys.argv[2:] or LAYERS]
        for j in jobs: j.start()
        for j in jobs: j.join()
        sys.exit(any(j.exitcode for j in jobs))
