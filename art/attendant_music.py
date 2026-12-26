"""Composes the music of the parking garage boss in src/assets/sounds/music. Like music.py, whose instruments it plays, it is all sums and belongs to nobody else.

    python art/attendant_music.py "scratch folder" [part...]                       composes the parts (needs numpy)
    blender --background --python art/attendant_music.py -- "scratch folder" [part...]   packs them into the game as ogg

The garage pipes a cheerful little tune through its loudspeakers. attendant-tune is that tune, and attendant-scene what the bite makes of the man at the gate.
Then it is fists on concrete, in G minor: attendant-pound the great drums, attendant-siege the guitars and the kit, attendant-fury the brass and
car alarms as it gets angrier, and attendant-swarm the many small feet it calls over the walls. attendant-air holds its breath while it is in the air.
attendant-slam is the landing and attendant-end the end. Those two and the scene do not loop.
"""
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import boss_music as b
import hauler_music as h
import music as m
from music import CHORD, NOTE, SR, T, Track, band, bass, braam, cello, clang, drum, guitar, hz, noise, saw, strings, swell, take, tick, tones

# 140 beats a minute. 56 bars are 96 seconds, and the breath in the air is 8 bars.
BEAT, BAR = 60 / 140, 240 / 140
S16, HOLD = BEAT / 4, 2 * BAR
N, SHORT = int(96 * SR), round(8 * BAR * SR)
CHORD.update({'Gb': 'Gb Bb Db', 'Fm': 'F Ab C'})
# Two bars each, four to a line, seven lines.
CHORDS = 'Gm Gm Ab Gm  Gm Gm Fm Ab  Cm Gm Ab Gb  Gm Gm Ab Gm  Eb Cm Ab Gb  Gm Gm Fm Ab  Cm Ab Gb Ab'.split()
# What is said by the fists in sixteenths over two bars: one hand, then the other.
FISTS = {0: 1, 3: .7, 6: .9, 10: .7, 12: 1, 16: 1, 19: .7, 22: .9, 24: .6, 26: .8, 28: 1, 30: .8}
BREAK = (2, 6)  # Lines where it circles instead of coming.


def lines():
    """Chord number, where it starts, its notes, which line, and whether that line ends with it."""
    for i, name in enumerate(CHORDS): yield i, i * HOLD, tones(name), i // 4, i % 4 == 3


def pick(takes): return takes[m.rng.integers(len(takes))]


def fist(f=40, d=1.1):
    """Both hands on a concrete floor with a hall beneath it."""
    t = T(d); grit = band(noise(d), 200, 2200) * np.exp(-t * 26) * .8 + band(noise(d), 900, 5000) * np.exp(-t * 14) * .12
    return np.tanh((drum(f, d, 1.9, 4.2, 1.2, 1400) * 1.2 + grit) * 1.2) * np.minimum(1, (d - t) * 12)


def chest(f=118):
    """It beats its own chest."""
    t = T(.28); return (np.sin(2 * np.pi * np.cumsum(f * (1 + .5 * np.exp(-t * 60))) / SR) * np.exp(-t * 19) + band(noise(.28), 150, 900) * np.exp(-t * 34) * .7) * np.minimum(1, (.28 - t) * 30)


def alarm(d, kind=0):
    """The cars nobody will come back for."""
    t = T(d); turn = (t * (2.6 if kind == 0 else 5.2)) % 1
    f = 740 + 420 * np.abs(2 * turn - 1) if kind == 0 else np.where(turn < .5, 932, 698)
    w = np.cumsum(f) / SR; x = np.sin(2 * np.pi * w) + .4 * np.sin(6 * np.pi * w) + .2 * np.sin(10 * np.pi * w)
    return band(x, 500, 3200) * swell(t, .05, .3)


def pound():
    drums, low, air, far = (Track(N) for _ in range(4))
    big, small, beat = [fist(f) for f in (38, 40, 42)], [drum(f, .6, .9, 7, .9, 1800) for f in (58, 62, 66)], [chest(f) for f in (108, 118, 126)]
    pipe = [clang(1.4) for _ in range(3)]
    for i, s, c, line, last in lines():
        for step, g in FISTS.items():
            if line in BREAK and step % 16 not in (0, 6, 12): continue
            left = (step // 3) % 2
            drums.add(pick(big), s + step * S16 + m.rng.normal(0, .004), .85 * g, -.25 if left else .25)
        for step in range(32):
            at = s + step * S16 + m.rng.normal(0, .003)
            if step % 4 == 2 or step % 16 in (7, 13): drums.add(pick(small), at, .3, (.6, -.6)[step % 2])
            if step % 2 == 0: far.add(tick(2600 + 900 * m.rng.random(), 85), at, .11 if step % 4 else .17, -.5)
            if step % 8 == 4: far.add(pick(pipe), at, .07, .6)
            if last and step >= 16: drums.add(pick(beat), at, .22 + .02 * (step - 16), (-.3, .3)[step % 2])
        for step in range(0, 32, 2):
            note = c[0] + '1' if step % 16 != 14 else c[2] + '1'
            low.add(take(bass, note, S16 * 1.8, 280 + 60 * (i % 4)), s + step * S16, .5 if step % 8 == 0 else .3)
        for note, p, g in ((c[0] + '2', 0, .8), (c[1] + '3', -.5, .5), (c[2] + '3', .5, .5)): air.add(strings(note, HOLD + 1, 60, 650, .7, 1, 5, .007), s - .3, .24 * g, p)
        if last:
            for note, p in ((c[0] + '4', -.6), (h.up(c[0] + '4', 1), .6)): air.add(strings(note, HOLD, 300, 1800, HOLD * .92, .08, 6, .012) * (T(HOLD) / HOLD) ** 2, s, .22, p)
        if i % 8 == 5: far.add(alarm(2.6), s, .035, -.85)
        if i % 8 == 1: far.add(alarm(1.8, 1), s + BAR, .025, .85)
    return drums.hall(1.9, .34, 50, 3600).x + low.x + air.hall(2.8, .45).x + far.hall(3.2, .6, 200, 4500, .7).x


def siege():
    drums, axes, iron, bows, brass = (Track(N) for _ in range(5))
    kick = [drum(52, .32, 1.7, 12, .9, 3400) for _ in range(3)]
    snare = [np.tanh(band(noise(.42), 230, 6800) * np.exp(-T(.42) * 13) * 1.4 + drum(168, .42, .5, 16, .7)) for _ in range(4)]
    tom = {f: [drum(f, .6, .8, 8) for _ in range(3)] for f in (64, 80, 100)}
    RIFF = {0: 0, 2: 0, 3: 0, 6: 3, 8: 0, 10: 0, 11: 0, 12: 1, 14: 0, 16: 0, 18: 0, 19: 0, 22: 5, 24: 6, 26: 5, 28: 3, 30: 1}
    FAST = {0: 0, 1: 0, 2: 0, 3: 0, 5: 0, 6: 3, 8: 0, 9: 0, 10: 0, 11: 0, 12: 1, 14: 1, 16: 0, 17: 0, 18: 0, 19: 0, 21: 0, 22: 6, 24: 5, 26: 3, 28: 1, 30: 0}
    for i, s, c, line, last in lines():
        slow = line in BREAK; riff = {0: 0, 12: 1, 16: 0, 28: 6} if slow else FAST if line in (3, 5) else RIFF
        order = [*riff, 32]; low = c[0] + ('1' if NOTE[c[0]] >= NOTE['Gb'] else '2')
        for step in range(32):
            at, hard, q = s + step * S16 + m.rng.normal(0, .0025), .85 + .15 * m.rng.random(), step % 16
            if last and step >= 24:
                drums.add(pick(tom[(100, 80, 64)[(step - 24) // 3]]), at, (.38 + .05 * (step - 24)) * hard, .6 - .16 * (step - 24)); drums.add(pick(snare), at, .1 + .03 * (step - 24))
            else:
                if step in (FISTS if not slow else (0, 6, 16, 22)): drums.add(pick(kick), at, .72 * hard)
                if q == 8 if slow else q in (4, 12): drums.add(pick(snare), at, .46 * hard, .06); iron.add(take(clang, .9), at, .13 * hard, -.4)
                elif q in (2, 7, 10, 15) and not slow: drums.add(pick(tom[(64, 80, 100)[step % 3]]), at, .28 * hard, (.55, -.55)[step % 2])
            if step % 2 == 0: iron.add(tick(5000 if step % 4 else 3900, 72), at, .1 if step % 4 else .15, .4)
            if step in riff:
                gap = order[order.index(step) + 1] - step; held = slow or riff[step] > 0
                axes.add(take(guitar, h.up(low, riff[step]), round(min(gap, 8 if slow else 3) * S16 * 1.02, 4), 1.6 if slow else 4 if held else 15), at, .42 if held or step == 0 else .34)
            if not slow and step % 2 == 0: bows.add(take(cello, c[(0, 1, 0, 2)[step // 2 % 4]] + '3', .2, 1900, 12), at, .26 if step % 8 else .36, -.45)
        if i % 4 == 0: brass.add(braam(c[0] + '1'), s, .48); drums.add(drum(37, 1.7, 2.3, 2.6, 1.4, 1200), s, .6)
    return drums.hall(1.2, .3, 90, 5000).x + axes.hall(.7, .15).x + iron.hall(1.6, .4).x + bows.hall(1.2, .3).x + brass.hall(2.4, .4).x


def fury():
    brass, high, cars, drums = (Track(N) for _ in range(4))
    crack = [np.tanh(band(noise(.2), 500, 7000) * np.exp(-T(.2) * 30) * 1.2 + drum(196, .2, .5, 26, .5)) for _ in range(4)]
    # Low trombones, shouting the cheerful tune in the wrong key: eighths and half steps above G3, two bars at a time.
    SHOUT = [[(0, 0, 3), (3, 3, 3), (6, 7, 2), (8, 6, 5), (13, 3, 3)], [(0, 0, 3), (3, 3, 3), (6, 7, 2), (8, 10, 8)],
             [(0, 8, 3), (3, 7, 3), (6, 5, 2), (8, 3, 5), (13, 1, 3)], [(0, 11, 6), (6, 10, 2), (8, 6, 4), (12, 7, 4)]]
    for i, s, c, line, last in lines():
        for e, half, held in SHOUT[i % 4]:
            d = held * BEAT / 2; lift = 0 if line % 2 == 0 else 5 if half < 6 else 0
            for note, g, p in ((h.up('G3', half + lift), .34, .3), (h.up('G2', half + lift), .4, -.2), (h.up('G3', half + lift + 6), .1, -.6)): brass.add(b.horns(note, d * .96, 1.3), s + e * BEAT / 2, g, p)
        for step in range(32):
            at, hard = s + step * S16 + m.rng.normal(0, .003), .8 + .2 * m.rng.random()
            high.add(take(cello, c[(0, 2, 1, 2)[step % 4]] + ('5' if step % 8 > 3 else '4'), .15, 3800, 17), at, .17 if step % 4 else .26, .55)
            if step % 8 in (3, 6) or step % 16 == 15: drums.add(pick(crack), at, .24 * hard, .35)
            if step % 16 in (0, 3, 6, 9, 12, 14): drums.add(take(chest, 122), at, .4 * hard, (-.4, .4)[step % 2])
        if i % 2 == 0: cars.add(alarm(HOLD * .9, i // 2 % 2), s, .055, (-.7, .7)[i // 2 % 2])
        if last: high.add(strings(h.up(c[2] + '4', 1), HOLD, 500, 4200, HOLD * .92, .08, 6, .014) * (T(HOLD) / HOLD) ** 2, s, .28)
    return brass.hall(2, .36).x + high.hall(1.5, .35).x + cars.hall(3, .6, 300, 4500, .7).x + drums.hall(1.2, .32, 80, 5000).x


def swarm():
    """Many hands and feet on the far side of a wall, then on this side."""
    feet, bows = Track(N), Track(N)
    for i, s, c, line, last in lines():
        for step in range(64):
            at = s + step * S16 / 2 + m.rng.normal(0, .009); g = .5 + .5 * np.sin(np.pi * ((step / 32) % 1)) ** 2
            if m.rng.random() < .8: feet.add(tick(m.rng.choice((900, 1300, 1900, 2800)), 95), at, .3 * g * (.5 + .5 * m.rng.random()), m.rng.uniform(-.95, .95))
            if m.rng.random() < .12: feet.add(take(h.crack), at, .22 * g, m.rng.uniform(-.9, .9))
        for step in range(32):
            # Strings scuttling up in half steps, a little higher each bar.
            k = (step % 8) + (step // 8 % 4) * 2; bows.add(take(cello, h.up(c[0] + '3', k), .13, 3000, 20), s + step * S16, .3 if step % 4 else .4, (-.5, .5)[step % 2])
        t = T(HOLD + .4); shake = .5 + .5 * np.sin(2 * np.pi * 13 * t)
        for note, p in ((c[0] + '4', -.7), (h.up(c[0] + '4', 1), .7)): bows.add(strings(note, HOLD + .4, 400, 3000, .5, .4, 4) * shake, s - .1, .15, p)
    return feet.hall(1.6, .4, 300, 5000).x + bows.hall(1.6, .4).x


def air():
    """Nothing under it. One note, a heart and the wind."""
    x, heart = Track(SHORT), Track(SHORT); n = SHORT; d = n / SR; t = np.arange(n) / SR; whole = lambda f: round(f * d) / d
    for f, g, p in ((392, .3, -.5), (415, .3, .5), (784, .14, -.8), (831, .14, .8)):
        x.add(np.sin(2 * np.pi * whole(f) * t + .8 * np.sin(2 * np.pi * whole(6) * t)) * (.6 + .4 * np.sin(2 * np.pi * whole(9) * t)), 0, g, p)
    x.add(band(m.rng.standard_normal(n), 250, 1600) * (.7 + .3 * np.sin(2 * np.pi * whole(.6) * t)), 0, .22)
    x.add(np.sin(2 * np.pi * whole(49) * t), 0, .35)
    for k in range(32): heart.add(drum(48, .4, .7, 9, .3, 900), k * BEAT, .9); heart.add(drum(45, .35, .6, 10, .2, 900), (k + .36) * BEAT, .5)
    return x.hall(2, .3).x + heart.x


def slam():
    x = Track(int(3.4 * SR))
    x.add(fist(33, 2.6), 0, 1.3); x.add(drum(31, 2.8, 3, 1.8, 2, 1600), 0, 1); x.add(braam('G1', 2.6), 0, .5); x.add(clang(1.6), .01, .3, -.5); x.add(clang(1.6), .05, .25, .5)
    for _ in range(16): x.add(take(h.crack), .06 + m.rng.exponential(.35), .5 * m.rng.random(), m.rng.uniform(-.9, .9))  # Bits of floor coming down.
    x.add(alarm(1.8), .25, .07, .7); x.add(alarm(1.5, 1), .4, .05, -.7)
    return x.hall(2, .38, 50, 4500).x


# The tune of the loudspeakers, a bossa nova in E flat: beat, note, beats held. Sixteen beats, a minute and a half too cheerful.
JINGLE = [(0, 'G4', 1.5), (1.5, 'Bb4', 1.5), (3, 'D5', 1), (4, 'C5', 2.5), (6.5, 'Bb4', 1.5), (8, 'Ab4', 1.5), (9.5, 'C5', 1.5), (11, 'Eb5', 1), (12, 'D5', 2.5), (14.5, 'Bb4', 1.5)]
COMP = [('Eb3', 'G3', 'Bb3', 'D4'), ('C3', 'G3', 'Bb3', 'Eb4'), ('F3', 'Ab3', 'C4', 'Eb4'), ('Bb2', 'Ab3', 'D4', 'F4')]


def vibes(note, d):
    t = T(d); f = hz(note)
    return sum(g * np.sin(2 * np.pi * f * k * t) * np.exp(-t * r) for k, g, r in ((1, 1, 1.8), (4, .25, 5), (10, .06, 14))) * (1 + .25 * np.sin(2 * np.pi * 5.5 * t)) * np.minimum(1, t / .003) * np.minimum(1, (d - t) * 12)


def nylon(note, d): return h.pluck(note, d, .55) * .8


ANSWER = [(0, 'Eb5', 1.5), (1.5, 'D5', 1.5), (3, 'Bb4', 1), (4, 'G4', 2.5), (6.5, 'Bb4', 1.5), (8, 'C5', 1.5), (9.5, 'Ab4', 1.5), (11, 'F4', 1), (12, 'Bb4', 1), (13, 'D5', 1), (14, 'Eb5', 1.8)]
STEP = 60 / 126
JINGLES = round(32 * STEP * SR)


def tune():
    """Clean, small and in tune. What happens to it is up to whoever plays it."""
    x = Track(JINGLES)
    for half, song in enumerate((JINGLE, ANSWER)):
        at = half * 16 * STEP
        for q, note, held in song: x.add(vibes(note, 1.8), at + q * STEP, .34, .2)
        for k, chord in enumerate(COMP):
            here = at + k * 4 * STEP
            for q in (0, 1.5, 3):
                for n, note in enumerate(chord[1:]): x.add(take(nylon, note, .7), here + q * STEP + n * .008, .14, -.3)
            for q, note in ((0, chord[0]), (1.5, chord[0]), (2, h.up(chord[0], 7)), (3.5, h.up(chord[0], 7))): x.add(take(bass, note[:-1] + '2', .5, 320), here + q * STEP, .3)
            for q in range(8): x.add(tick(6200, 60), here + q / 2 * STEP, .12 if q % 2 else .08, .3)
    x = speaker(x.x)
    return x * .13 / m.rms(x)


def speaker(x, worn=0.):
    """A grey box on a concrete ceiling."""
    y = np.array([band(side, 330 + 80 * worn, 3000 - 900 * worn, 6) for side in x]).mean(0)
    y = np.tanh(y * (2 + 5 * worn)) / (1.4 + worn)
    t = Track(len(y)); t.add(y, 0); return t.hall(1.5, .45, 300, 2600).x


def warp(x, speed):
    """Plays a tape at a speed that changes. `speed` has one value for each sample that comes out."""
    at = np.clip(np.cumsum(speed), 0, x.shape[-1] - 1); i = np.arange(x.shape[-1])
    return np.array([np.interp(at, i, side) for side in x])


def scene():
    """From the bite on. Until then there is only the tune, which the game itself drags down, see TUNE in src/view/music.ts."""
    x = Track(15 * SR)
    # Bitten.
    t = T(1.6)
    for f, p in ((1245, -.6), (1319, .6), (1661, 0)): x.add(band(saw(f, t, 3, .01), 700, 5000) * np.exp(-t * 3.2) * np.minimum(1, t / .004), BITE, .2, p)
    x.add(drum(46, 1, 2, 6, 1.6, 2600), BITE, .7); x.add(h.crack(), BITE, .8); x.add(h.crack(), BITE + .09, .6)
    # Something is wrong with his blood: it hums, and climbs, until he is too big for it.
    d = ROARS - BITE; t = T(d); near = t / d
    x.add(band(saw(49 * 2 ** (near * .5), t, 5, .008), 28, 420) * near ** 1.3, BITE, .3)
    for f, p in ((392, -.7), (415, .7)): x.add(band(saw(f * 2 ** (near ** 2 * .6), t, 4, .01), 250, 2600) * near ** 2.4 * (.6 + .4 * np.sin(2 * np.pi * 9 * t)), BITE, .22, p)
    x.add((band(noise(.5), 200, 1800) * swell(T(.5), .3, .15)), SHOVE - .15, .35, -.4)
    x.add(drum(52, .8, 1.4, 7, 1.4, 2200), DROPS, .75, .3); x.add(h.crack(), DROPS, 1., .3)
    s = DROPS + .3
    while s < GROWS[0]:  # His heart, in a hurry.
        x.add(drum(48, .4, .7, 9, .3, 900), s, .7); x.add(drum(45, .3, .6, 10, .2, 900), s + .15, .4); s += .62 - .18 * (s - DROPS)
    x.add(drum(44, 1, 1.4, 6, 1.2, 1500), KNEES, .7)
    for k, at in enumerate(GROWS):
        x.add(fist(46 - 3 * k, 1.2), at, .6 + .12 * k); x.add(guitar(('G2', 'Ab2', 'Bb2', 'Db3')[k], .5, 4), at, .24 + .05 * k)
        for _ in range(3 + 2 * k): x.add(h.crack(), at + m.rng.random() * .3, .5 + .1 * k, m.rng.uniform(-.8, .8))
    x.add(fist(34, 2.6), FULL, 1.1); x.add(clang(1.6), FULL, .25, .5)
    t = T(STARTS - ROARS); near = t / t[-1]
    x.add(braam('G1', 3.2), ROARS, .75); x.add(b.bellow(37, 1.7), ROARS, .6)
    for note, p in (('G3', -.6), ('Ab3', .6), ('Db4', 0)): x.add(b.choir(note, STARTS - ROARS + .2, 1, .2, .1, 5), ROARS, .35, p)
    for k in range(12): x.add(chest(108 + 2 * k), STARTS - 1.02 + k * 1.02 / 12, .25 + .04 * k, (-.4, .4)[k % 2])
    x.add(alarm(3.5), FULL + .1, .06, -.7); x.add(alarm(3, 1), FULL + .3, .05, .7)
    return x.hall(1.8, .32, 60, 4500).x


def end():
    """It falls, it opens, and what comes out remembers the tune."""
    x = Track(16 * SR)
    x.add(fist(36, 2), 0, .8); x.add(guitar('G1', 1.4, 1.5), 0, .35)
    x.add(braam('Ab1', 2.4), LAST, .6); x.add(b.bellow(36, 1.8), LAST, .6)
    for note, p in (('G3', -.6), ('Ab3', .6), ('D4', 0)): x.add(b.choir(note, 1.8, 1, .1, .5, 5), LAST, .3, p)
    x.add(fist(30, 3), KNEEL, 1.5); x.add(drum(31, 3, 2.8, 1.6, 2, 1500), KNEEL, 1); x.add(braam('G1', 4), KNEEL, .7); x.add(clang(2), KNEEL, .3, -.5)
    x.add(alarm(1.2), KNEEL + .2, .05, .8)
    # Torn from the inside.
    t = T(.9); rip = band(noise(.9), 300, 4200) * (m.rng.random(len(t)) < .3) * np.minimum(1, t / .05) * np.exp(-t * 3)
    x.add(rip, OPENS - .05, .9); x.add(fist(42, 1.3), OPENS, .7)
    for _ in range(14): x.add(h.crack(), OPENS + m.rng.random() * .7, .8 * m.rng.random() + .2, m.rng.uniform(-.8, .8))
    for f, p in ((622, -.6), (659, .6)): x.add(band(saw(f, T(1.4), 3, .01), 400, 3500) * np.exp(-T(1.4) * 2.4), OPENS, .16, p)
    # The loudspeaker finds a little current, and loses it again as he goes limp.
    d = LIMP - SLIDES + 1.2; t = T(d); y = tune()
    speed = np.interp(t, (0, .25, 1.4, LIMP - SLIDES - .3, d - .5, d), (.3, .82, .74, .6, .1, 0)) * (1 + .035 * np.sin(2 * np.pi * 1.7 * t))
    x.add(warp(np.pad(y, ((0, 0), (0, SR))), speed) * np.minimum(1, t / .1) * np.clip((d - t) / .3, 0, 1), SLIDES, 1.9)
    x.add(strings('G2', 7, 40, 420, 1.5, 4), SLIDES, .22, -.3); x.add(strings('D3', 7, 40, 420, 2, 4), SLIDES, .18, .3)
    for at, note in ((9.2, 'G4'), (9.9, 'Bb4'), (10.9, 'Db4')): x.add(m.piano(note, 4.5), at, .3, .2)  # Three notes of it, and the last is wrong.
    return x.hall(2.6, .4, 70, 3800).x * np.clip((16 - T(16)) / 2.5, 0, 1)


# Seconds in ATTENDANT_SCENE and ATTENDANT_DEATH, as the fight plays them.
BITE, SHOVE, DROPS, KNEES, GROWS, FULL, ROARS, STARTS = 1.7, 3.1, 3.6, 4.8, (5.4, 6.1, 6.8, 7.5), 8.3, 8.7, 10.3
LAST, KNEEL, OPENS, SLIDES, LIMP = 1.4, 3.2, 4.6, 5.2, 7.6
LOOPS = {'attendant-pound': pound, 'attendant-siege': siege, 'attendant-fury': fury, 'attendant-swarm': swarm, 'attendant-air': air}
PARTS = {**LOOPS, 'attendant-slam': slam, 'attendant-tune': tune, 'attendant-scene': scene, 'attendant-end': end}


def compose(name, folder):
    m.rng = np.random.default_rng(list(PARTS).index(name) + 71)
    x = PARTS[name]()
    m.save(name, m.finish(x) if name in LOOPS else x if name == 'attendant-tune' else b.finish_once(x), folder, m.WRAP if name in LOOPS or name == 'attendant-tune' else 0)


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
