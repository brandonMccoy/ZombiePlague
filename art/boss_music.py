"""Composes the boss music in src/assets/sounds/music. Like music.py, whose instruments it plays, it is all sums and belongs to nobody else.

    python art/boss_music.py "scratch folder" [part...]                       composes the parts (needs numpy)
    blender --background --python art/boss_music.py -- "scratch folder" [part...]   packs them into the game as ogg

Three layers, two minutes long, on one beat and one set of chords, that stack up as the fight goes on:
boss-stalk is the weight of it, boss-hunt the drums and guitars, boss-rage the choir and horns once a head is gone.
boss-head is the blow when a head dies, and boss-end closes the piece. Neither of those loops.
Its theme is three notes, D, E flat and A flat: one for each head.
"""
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import music as m
from music import CHORD, NOTE, N, SR, T, Track, band, bass, bowed_metal, braam, cello, clang, drum, guitar, hz, noise, piano, saw, strings, swell, take, tick, tones

CHORD.update({'Cm': 'C Eb G', 'Ab': 'Ab C Eb'})
# 128 beats a minute, but the snare falls on every fourth, so it walks at half that. 64 bars are two minutes.
BEAT, BAR = 60 / 128, 240 / 128
S16, HOLD = BEAT / 4, 2 * BAR
# Two bars each. It walks, it runs, it stands over you, and then all of it at once.
CHORDS = ('Dm Dm Eb Dm Dm Dm Cm Eb  Dm Bb Eb Cm Dm Bb Ab A  Gm Dm Eb Bb Gm Dm Ab A  Dm Eb Dm Ab Bb Cm Eb A').split()
WALK, RUN, LOOM, ALL = range(4)
# For each chord: note and beats held, eight beats in all.
TUNE = ['D4 3 Eb4 3 Ab4 2', 'G4 4 F4 4', 'Eb4 3 G4 3 Bb4 2', 'A4 6 F4 2', 'D4 3 Eb4 3 Ab4 2', 'A4 8', 'G4 3 C5 3 Eb5 2', 'Bb4 4 G4 4',
        'A4 3 D5 5', 'Bb4 3 D5 5', 'Eb5 3 D5 3 Bb4 2', 'C5 8', 'A4 3 D5 5', 'F5 6 D5 2', 'Eb5 3 C5 3 Ab4 2', 'A4 4 Db5 4',
        'D5 8', 'A4 8', 'Bb4 6 G4 2', 'F4 8', 'G4 4 Bb4 4', 'A4 6 F4 2', 'Ab4 4 C5 4', 'Db5 8',
        'D5 3 Eb5 3 D5 2', 'Bb4 3 Eb5 3 G5 2', 'F5 6 D5 2', 'Eb5 3 C5 3 Ab4 2', 'D5 4 F5 4', 'Eb5 3 D5 3 C5 2', 'Bb4 4 G4 4', 'A4 4 Db5 2 E5 2']


def chords():
    for i, name in enumerate(CHORDS): yield i, i * HOLD, tones(name), i // 8, i % 8 in (3, 7)


def low_root(c): return c[0] + ('1' if NOTE[c[0]] >= NOTE['Ab'] else '2')
def octave(note, by): return f'{note[:-1]}{int(note[-1]) + by}'


def choir(note, d, open_=.5, rise=.25, fall=.5, voices=7):
    """Men and women on one vowel, from oh (0) to ah (1)."""
    t = T(d); f = hz(note); sides = []
    for _ in 'lr':
        x = 0
        for v in range(voices):
            wob = f * (1 + .006 * (2 * v / (voices - 1) - 1) + .005 * np.sin(2 * np.pi * (4.6 + m.rng.random()) * t + 6 * m.rng.random()))
            x = x + 2 * ((np.cumsum(wob) / SR + m.rng.random()) % 1) - 1
        x = x / voices ** .5 + noise(d) * .12
        # A throat lets these through and little else.
        mouth = sum(g * band(x, lo, hi, 6) for lo, hi, g in ((max(60, f * .8), 420 + 330 * open_, 1), (620 + 330 * open_, 960 + 420 * open_, .8 * (.4 + open_)), (2300, 3100, .35)))
        sides.append(mouth * swell(t, rise, fall))
    return np.array(sides)


def horns(note, d, bite=1.):
    """Low brass that opens as it is blown harder."""
    t = T(d); f = hz(note); sides = []
    for _ in 'lr':
        x = saw(f, t, 5, .004)
        k = np.minimum(1, t / .09) * np.exp(-t * .7)
        sides.append(np.tanh((band(x, 60, f * 2.5) + band(x, 60, f * 7) * k * bite) * 1.1) * np.minimum(1, t / .04) * np.clip((d - t) / .15, 0, 1))
    return np.array(sides)


def bellow(f, d):
    """The note an alligator makes: too low to sing, so it flutters."""
    t = T(d)
    x = band(saw(f, t, 4, .012), 28, 320) * (.55 + .45 * np.sin(2 * np.pi * 17 * t * (1 + .1 * t / d)))
    return np.tanh((x + band(noise(d), 60, 300) * .5) * 1.5) * swell(t, d * .35, d * .5)


def tread(f=36): return drum(f, 1.5, 2.4, 3, 1.3, 900)


def stalk():
    low, brass, air, far, drums = (Track() for _ in range(5))
    foot = [tread(f) for f in (35, 36, 38)]
    t = np.arange(N) / SR
    whole = lambda f: round(f * 120) / 120  # Whole turns in the loop, so it meets itself.
    low.add(sum(np.sin(2 * np.pi * whole(f) * t) * g for f, g in ((36.7, .7), (37, .6), (73.4, .5), (73.8, .4))) * (.75 + .25 * np.sin(2 * np.pi * whole(.1) * t)), 0, .2)
    for i, s, c, part, turn in chords():
        # Two steps to a bar, the second a little late: something this heavy does not keep time.
        for bar in (0, 1):
            drums.add(foot[m.rng.integers(3)], s + bar * BAR, .85)
            drums.add(foot[m.rng.integers(3)], s + bar * BAR + 2.5 * BEAT, .5, .25)
            drums.add(clang(1.3), s + bar * BAR + 2.5 * BEAT, .05, -.6)
        for step in range(16):
            low.add(take(bass, c[0] + '1' if step % 8 != 7 else c[2] + '1', S16 * 2.2, 240 + 50 * (i % 8)), s + step * 2 * S16, .5 if step % 4 == 0 else .3)
        for n, (note, g) in enumerate(((c[0] + '2', .8), (c[2] + '2', .7), (c[1] + '3', .5))):
            air.add(strings(note, HOLD + 1.4, 60, 700, .8, 1.2), s - .4, .26 * g, (-.5, .5, 0)[n])
            air.add(choir(octave(note, 1) if n < 2 else note, HOLD + .9, .1 + .1 * part, .9, .9, 5), s - .4, .2 * g, (.4, -.4, .1)[n])
        if i % 4 == 0:
            for beat, note, g in ((0, 'D2', 1), (3, 'Eb2', 1), (6, 'Ab2', 1.1)) if c[0] == 'D' else ((0, c[0] + '2', 1), (4, c[1] + '2', .9)):
                brass.add(horns(note, 2.4 * BEAT, .7), s + beat * BEAT, .42 * g)
                brass.add(horns(octave(note, -1), 2.4 * BEAT, 1), s + beat * BEAT, .4 * g)
        if i % 4 == 2: low.add(bellow(41, HOLD * .95), s + BEAT, .34)
        if turn:
            # Two notes that rub, growing until the next line.
            for note, p in (('D4', -.6), ('Eb4', .6)): air.add(strings(note, HOLD, 300, 1700, HOLD * .92, .08, 6, .012) * (T(HOLD) / HOLD) ** 2, s, .22, p)
    for s, f, p, d in ((9, 294, -.8, 9), (40, 311, .8, 10), (68, 466, -.6, 9), (99, 294, .7, 10)): far.add(bowed_metal(f, d), s, .05, p)
    return low.x + brass.hall(2.6, .4).x + air.hall(3, .45).x + far.hall(5, .8, dry=.5).x + drums.hall(2.2, .35, 50, 3000).x


def hunt():
    drums, iron, axes, bows, brass = (Track() for _ in range(5))
    kick = [drum(50, .42, 1.7, 10, .9, 3400) for _ in range(3)]
    tom = {f: [drum(f, .7, .8, 7) for _ in range(3)] for f in (62, 76, 94)}
    snare = [np.tanh(band(noise(.55), 220, 6500) * np.exp(-T(.55) * 10) * 1.4 + drum(155, .55, .6, 13, .7)) for _ in range(4)]
    metal = [clang() for _ in range(4)]
    pick = lambda takes: takes[m.rng.integers(len(takes))]
    KICKS = ((0, 3, 6, 10, 16, 19, 22, 26, 28), (0, 2, 4, 7, 10, 12, 14, 16, 18, 20, 23, 26, 28, 30), (0, 10, 16, 26), (0, 1, 2, 4, 6, 7, 10, 12, 14, 16, 17, 18, 20, 22, 23, 26, 28, 30))
    # Which sixteenths the guitars strike, and how many half steps above the chord. The last three are the theme again.
    RIFFS = ({0: 0, 3: 0, 6: 0, 8: 0, 11: 0, 14: 1, 16: 0, 19: 0, 22: 0, 24: 0, 26: 1, 29: 6},
             {0: 0, 2: 0, 3: 0, 4: 0, 6: 0, 7: 0, 8: 0, 10: 0, 11: 0, 12: 0, 14: 1, 16: 0, 18: 0, 19: 0, 20: 0, 22: 0, 23: 0, 24: 0, 26: 1, 28: 1, 30: 6},
             {0: 0, 16: 0, 26: 1},
             {0: 0, 1: 0, 2: 0, 4: 0, 5: 0, 6: 0, 8: 0, 9: 0, 10: 0, 12: 1, 14: 1, 16: 0, 17: 0, 18: 0, 20: 0, 21: 0, 22: 0, 24: 0, 26: 1, 28: 6, 30: 1})
    names = list(NOTE)
    for i, s, c, part, turn in chords():
        root = low_root(c); strikes = RIFFS[part]; order = [*strikes, 32]
        for step in range(32):
            at, q, hard = s + step * S16 + m.rng.normal(0, .0025), step % 16, .85 + .15 * m.rng.random()
            fill = turn and step >= 20
            if step in KICKS[part] and not fill: drums.add(pick(kick), at, .78 * hard)
            if q == 8 and not fill: drums.add(pick(snare), at, .5 * hard, .05); iron.add(pick(metal), at, .16 * hard, -.4)
            if fill:
                k = step - 20
                drums.add(pick(tom[(94, 76, 62)[k // 4]]), at, (.36 + .035 * k) * hard, .6 - .1 * k)
                if k % 2 == 0: drums.add(pick(snare), at, (.12 + .025 * k) * hard)
            elif q in ((3, 6, 11, 14), (3, 6, 7, 11, 14, 15), (12, 14), (2, 3, 6, 7, 11, 13, 14, 15))[part]:
                drums.add(pick(tom[(62, 76, 94)[step % 3]]), at, .34 * hard, (.55, -.55)[step % 2])
            if step % (4 if part in (WALK, LOOM) else 2) == 0: iron.add(tick(4600 if q % 8 else 3600, 70), at, .13, .4)
            if step in strikes:
                length = order[order.index(step) + 1] - step; up = strikes[step]
                k = NOTE[root[:-1]] + 12 * int(root[-1]) + up
                note = f'{names[k % 12]}{k // 12}'
                ring = part == LOOM or up or step == 0
                axes.add(take(guitar, note, round(min(length, 10 if part == LOOM else 3) * S16 * 1.04, 4), 1.4 if part == LOOM else 4 if ring else 15), at, .44 if ring else .35)
            # Bows that never stop to breathe.
            if part != LOOM or step % 2 == 0:
                pattern = (0, 0, 1, 0, 2, 0, 1, 0) if part != RUN else (0, 1, 2, 1, 0, 2, 1, 2)
                bows.add(take(cello, c[pattern[step % 8]] + ('3' if step % 8 in (2, 4) else '2'), .2, 1700, 12), at, .34 if step % 4 else .46, -.4)
        if i % 4 == 0: brass.add(braam(c[0] + '1'), s, .5); drums.add(drum(37, 1.7, 2.3, 2.6, 1.4, 1200), s, .7)
        elif part in (LOOM, ALL) and i % 2 == 0: brass.add(braam(c[0] + '1', 3), s, .3)
    return drums.hall(1.3, .32, 90, 5000).x + iron.hall(1.8, .4).x + axes.hall(.7, .15).x + bows.hall(1.2, .3).x + brass.hall(2.5, .4).x


def rage():
    voices, brass, high, drums = (Track() for _ in range(4))
    crack = [np.tanh(band(noise(.2), 500, 7000) * np.exp(-T(.2) * 30) * 1.2 + drum(190, .2, .5, 26, .5)) for _ in range(4)]
    hit = [drum(58, .8, 1.2, 6, 1, 2400) for _ in range(3)]
    for i, s, c, part, turn in chords():
        words, at = TUNE[i].split(), s
        for note, beats in zip(words[::2], map(int, words[1::2])):
            d = beats * BEAT
            brass.add(horns(note, d + .1), at, .3, .3)
            brass.add(horns(octave(note, -1), d + .1), at, .34, -.2)
            voices.add(choir(note, d + .5, .9, .07, .45), at - .03, .42, -.15)
            if part in (LOOM, ALL): voices.add(choir(octave(note, 1) if NOTE[note[:-1]] < 6 and note[-1] == '4' else note, d + .5, 1, .1, .45), at - .03, .2, .4)
            at += d
        for n, note in enumerate((c[0] + '3', c[2] + '3', c[1] + '4')):
            # The rest of the choir shouts the beat, except where it holds its breath and sings.
            if part == LOOM: voices.add(choir(note, HOLD + .7, .7, .4, .7, 5), s - .2, .2, (-.7, .7, 0)[n])
            else:
                for step in ((0, 6, 12, 16, 22, 28) if part == ALL else (0, 12, 16, 28)): voices.add(take(choir, note, S16 * 3.2, .8, .03, .2, 5), s + step * S16, .24, (-.7, .7, 0)[n])
        for step in range(32):
            here, hard = s + step * S16 + m.rng.normal(0, .003), .8 + .2 * m.rng.random()
            if part != LOOM or step % 2 == 0: high.add(take(cello, c[(0, 1, 2, 1)[step // 2 % 4]] + '5', .16, 4200, 16), here, .13 if step % 4 else .19, .55)
            if part != LOOM and step % 8 in (0, 3, 6): drums.add(hit[m.rng.integers(3)], here, .4 * hard, -.3)
            if step % 8 in (2, 4, 7) and part in (RUN, ALL): drums.add(crack[m.rng.integers(4)], here, .2 * hard, .35)
        if turn: high.add(strings(c[2] + '5', HOLD, 600, 4500, HOLD * .92, .08, 6, .012) * (T(HOLD) / HOLD) ** 2, s, .16)
    return voices.hall(3.2, .5, 160, 4500).x + brass.hall(2.6, .4).x + high.hall(1.8, .4).x + drums.hall(1.6, .35, 80, 5000).x


def head():
    """One blow, and something falling off the end of it."""
    x = Track(int(5.5 * SR)); d = 3.2; t = T(d)
    for note in ('D1', 'Eb1', 'Ab1'): x.add(braam(note, 4), 0, .4)
    x.add(drum(33, 3, 3, 1.6, 1.8, 1500), 0, 1.1); x.add(clang(2), 0, .35, -.4); x.add(clang(2), .06, .25, .5)
    for f, p in ((880, -.6), (932, .6), (622, 0)):
        turns = np.cumsum(f * 2 ** (-t / d * 1.8)) / SR
        scream = sum(2 * ((turns * k + m.rng.random()) % 1) - 1 for k in (1, 1.008, .993)) + noise(d)
        x.add(band(scream, 350, 2600) * np.minimum(1, t / .02) * np.exp(-t * 1.5), .05, .16, p)
    x.add(bellow(39, 3), .5, .5)
    return x.hall(2.5, .4, 60, 4000).x


def end():
    """The theme once more, slower, and then the weight goes out of it."""
    x = Track(17 * SR); at = .1
    for note, d, g in (('D2', 1., 1), ('Eb2', 1., 1), ('Ab2', 1.1, 1.1)):
        for up, gain in ((-1, .45), (0, .45), (1, .3)): x.add(horns(octave(note, up), d + .2), at, gain * g)
        x.add(choir(octave(note, 2), d + .7, 1, .05, .6), at, .4 * g); x.add(guitar(note, d, 1), at, .3)
        x.add(tread(34), at, 1.1); x.add(clang(1.5), at, .15, .4)
        at += d
    # It lands on an open chord, neither sad nor safe, 3.2 seconds in, when the body hits the bridge. See DEATH in src/data/boss.ts.
    x.add(tread(31), at, 1.4); x.add(drum(33, 4, 2.5, 1.3, 1.6, 1200), at, 1); x.add(braam('D1', 6), at, .6)
    for note, g, p in (('D2', .5, 0), ('A2', .45, -.4), ('D3', .4, .4), ('A3', .3, -.6), ('D4', .3, .6)):
        x.add(choir(note, 8, .6, .08, 6), at, .5 * g, p); x.add(strings(note, 9, 60, 1100, .1, 7), at, .5 * g, -p)
    for k, (after, g) in enumerate(((2.2, .5), (4.8, .3), (8, .16))): x.add(tread(35 - k), at + after, g)
    for after, note, g in ((3.4, 'A4', .34), (4.6, 'F4', .28), (5.8, 'E4', .26), (7.1, 'D4', .32)): x.add(piano(note, 4.5), at + after, g, .2)
    y = x.hall(3.5, .45, 90, 3500).x
    return y * np.clip((17 - T(17)) / 3, 0, 1)


def finish_once(x):
    """What plays once keeps its shape: only the peaks are rounded."""
    f = np.fft.rfftfreq(x.shape[-1], 1 / SR)
    x = np.array([np.fft.irfft(np.fft.rfft(side) * f ** 4 / (f ** 4 + 30 ** 4), x.shape[-1]) for side in x])
    x = np.tanh(x / np.abs(x[:, :6 * SR]).max() * 1.9) * .85
    return x * np.clip(np.arange(x.shape[-1])[::-1] / (.4 * SR), 0, 1)


PARTS = {'boss-stalk': stalk, 'boss-hunt': hunt, 'boss-rage': rage, 'boss-head': head, 'boss-end': end}
ONCE = ('boss-head', 'boss-end')


def compose(name, folder):
    m.rng = np.random.default_rng(list(PARTS).index(name) + 31)
    x = PARTS[name]()
    m.save(name, finish_once(x) if name in ONCE else m.finish(x), folder, 0 if name in ONCE else m.WRAP)


if __name__ == '__main__':
    if '--' in sys.argv:
        folder, *names = sys.argv[sys.argv.index('--') + 1:]
        m.pack(folder, *(names or PARTS))
    else:
        from multiprocessing import Process
        jobs = [Process(target=compose, args=(name, sys.argv[1])) for name in sys.argv[2:] or PARTS]
        for j in jobs: j.start()
        for j in jobs: j.join()
        sys.exit(any(j.exitcode for j in jobs))
