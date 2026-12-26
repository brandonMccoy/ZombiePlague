"""Composes the music of the gas station boss in src/assets/sounds/music. Like music.py, whose instruments it plays, it is all sums and belongs to nobody else.

    python art/pumper_music.py "scratch folder" [part...]                       composes the parts (needs numpy)
    blender --background --python art/pumper_music.py -- "scratch folder" [part...]   packs them into the game as ogg

A showdown on a forecourt, in D minor and at a gallop. pumper-duel is the twanging guitar and the horses, pumper-gallop the drums and
dirty guitars, pumper-inferno the trumpets as he gets angrier. pumper-draw is the moment before somebody shoots, while he spits his warnings,
and pumper-blaze plays while the flame is out. pumper-scene is his entrance, pumper-ignite the flame catching and pumper-end the end. Those three do not loop.
Nothing in it knocks or rings like a cowbell, which Brandon does not like.
"""
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import boss_music as b
import hauler_music as h
import music as m
from music import NOTE, SR, T, Track, band, bass, braam, cello, drum, guitar, hz, noise, saw, strings, swell, take, tick, tones

# 160 beats a minute. 64 bars are 96 seconds, and the two short ones are 8 bars.
BEAT, BAR = 60 / 160, 1.5
S16, HOLD = BEAT / 4, 2 * BAR
N, SHORT = 96 * SR, 12 * SR
CHORDS = 'Dm Dm C Dm Dm F C A  Bb F C Dm Gm Dm Eb A  Dm C Bb A Dm C Bb A  Gm Dm Bb F Gm Eb A A'.split()


def lines():
    """Number, where it starts, notes, which of the four lines, and where in it."""
    for i, name in enumerate(CHORDS): yield i, i * HOLD, tones(name), i // 8, i % 8


def pick(takes): return takes[m.rng.integers(len(takes))]


def twang(note, d, bend=0., shake=6.4):
    """A baritone guitar with the tremolo turned all the way up and springs in the box."""
    t = T(d); f = hz(note) * 2 ** (-bend / 12 * np.exp(-t * 9)) * (1 + .004 * np.sin(2 * np.pi * 5 * t)); w = 2 * np.pi * np.cumsum(f) / SR; x = 0
    for n in range(1, 13): x = x + np.sin(w * n + 6 * m.rng.random()) * abs(np.sin(np.pi * n * .13)) * n ** -.7 * np.exp(-t * (1.1 + .3 * n))
    return np.tanh(x * 1.1) * (.68 + .32 * np.sin(2 * np.pi * shake * t)) * np.minimum(1, t / .003) * np.minimum(1, (d - t) * 12)


def harp(path, d, sob=5.):
    """A harmonica, cupped in a dead man's hands. `path` is seconds and notes."""
    t = T(d); at, to = zip(*[(s, np.log2(hz(n))) for s, n in path]); f = 2 ** np.interp(t, at, to); x = 0
    for det, g in ((.9965, 1), (1.0045, 1), (.5, .25)):
        w = np.cumsum(f * det) / SR; x = x + g * np.where((w + m.rng.random()) % 1 < .34, 1., -.52)
    x = band(x + noise(d) * .06, 300, 2600)
    return (x + .6 * band(x, 900, 1500)) * .5 * (1 + .3 * np.sin(2 * np.pi * sob * t) * np.clip(t / .8, 0, 1)) * swell(t, .14, .3)


def trumpet(path, d, bright=1.):
    """Two of them, a long way apart and both furious."""
    t = T(d); at, to = zip(*[(s, np.log2(hz(n))) for s, n in path]); sides = []
    for k in 'lr':
        f = 2 ** np.interp(t, at, to) * (1 + .007 * np.sin(2 * np.pi * 5.8 * t + 2 * m.rng.random()) * np.clip((t - .2) / .3, 0, 1)) * (1 - .02 * np.exp(-t * 30)); w = np.cumsum(f) / SR
        x = sum(2 * ((w * k2 + m.rng.random()) % 1) - 1 for k2 in (1, 1.003)) * .6; open_ = np.clip(t / .06, 0, 1) * (.6 + .4 * np.exp(-t * 2))
        sides.append(np.tanh(band(x, 250, 1300) + band(x, 900, 4600) * open_ * bright) * np.minimum(1, t / .015) * np.clip((d - t) / .09, 0, 1))
    return np.array(sides)


def hoof(f=78):
    t = T(.2); return np.tanh((np.sin(2 * np.pi * np.cumsum(f * (1 + .7 * np.exp(-t * 60))) / SR) * np.exp(-t * 24) + band(noise(.2), 150, 1100) * np.exp(-t * 48) * .8) * 1.3) * np.minimum(1, (.2 - t) * 30)


def whip():
    t = T(.35); return band(noise(.35), 900, 7000) * (np.exp(-np.abs(t - .09) * 40) * .3 + np.where(t > .09, np.exp(-np.maximum(0, t - .09) * 55), 0) * 1.4)


def roar(n, wrap=True):
    """Fuel, burning as fast as it can."""
    d = n / SR; t = np.arange(n) / SR; x = m.rng.standard_normal(n); flap = band(m.rng.standard_normal(n), 5, 22); flap /= m.rms(flap)
    return band(x, 45, 420) * (1 + .5 * flap) * 1.6 + band(x, 700, 3800) * (.8 + .5 * np.roll(flap, n // 3)) * .4


def duel():
    drums, low, lead, air = (Track(N) for _ in range(4))
    feet = [hoof(f) for f in (72, 78, 86)]; big = [drum(44, 1, 1.6, 5, 1.1, 1500) for _ in range(3)]
    # What the guitar has to say, two chords at a time: eighths, half steps above D3, eighths held, bend.
    TUNE = [[(0, 0, 3, 0), (3, 7, 5, 1), (8, 5, 3, 0), (11, 3, 5, 0)], [(0, 2, 6, 2), (6, 0, 2, 0), (8, 0, 8, 0)], [(0, 0, 3, 0), (3, 10, 5, 2), (8, 8, 3, 0), (11, 7, 5, 1)], [(0, 7, 4, 0), (4, 5, 2, 0), (6, 4, 2, 0), (8, 7, 8, 1)],
            [(0, 8, 6, 0), (6, 10, 2, 0), (8, 12, 8, 2)], [(0, 10, 3, 0), (3, 7, 5, 0), (8, 5, 3, 0), (11, 0, 5, 0)], [(0, 5, 6, 1), (6, 7, 2, 0), (8, 5, 3, 0), (11, 3, 5, 0)], [(0, 1, 6, 1), (6, 3, 2, 0), (8, 4, 8, 0)],
            [(0, 12, 3, 2), (3, 10, 5, 0), (8, 10, 3, 0), (11, 7, 5, 0)], [(0, 8, 3, 0), (3, 5, 5, 0), (8, 4, 8, 1)], [(0, 12, 6, 0), (6, 15, 2, 0), (8, 14, 3, 0), (11, 10, 5, 0)], [(0, 8, 6, 0), (6, 7, 2, 0), (8, 7, 8, 1)],
            [(0, 5, 3, 0), (3, 10, 5, 2), (8, 5, 8, 0)], [(0, 8, 6, 0), (6, 5, 2, 0), (8, 3, 8, 0)], [(0, 10, 3, 0), (3, 7, 5, 0), (8, 1, 8, 2)], [(0, 4, 6, 1), (6, 7, 2, 0), (8, 11, 8, 2)]]
    for i, s, c, line, at in lines():
        for step in range(32):
            here = s + step * S16 + m.rng.normal(0, .004); q = step % 4
            if q in (0, 2, 3): drums.add(pick(feet), here, (.62 if q == 0 else .34 if q == 2 else .44), (-.3, 0, .15, .35)[q])
            if q != 1: low.add(take(bass, (c[0] if step % 16 < 12 else c[2]) + ('1' if NOTE[c[0] if step % 16 < 12 else c[2]] > 1 else '2'), S16 * 1.7, 300 + 25 * at), here, .52 if q == 0 else .27)
            if q == 2: air.add(tick(5200, 60), here, .12, .6)
        for bar in (0, 1): drums.add(pick(big), s + bar * BAR, .55)
        if i % 2 == 0:
            for e, half, held, bend in TUNE[i // 2]:
                note = h.up('D3', half); lead.add(twang(note, held * BEAT / 2 + .5, bend), s + e * BEAT / 2, .5, -.15); lead.add(twang(h.up(note, -12), held * BEAT / 2 + .5, bend), s + e * BEAT / 2 + .012, .26, .3)
        for note, p, g in ((c[0] + '3', -.6, .5), (c[1] + '3', .6, .4), (c[2] + '3', 0, .4)): air.add(strings(note, HOLD + 1, 90, 900, .6, 1, 5), s - .3, .2 * g, p)
        if at == 7: air.add(harp([(0, 'A4'), (.9, 'A4'), (1.2, 'Bb4'), (2.6, 'Bb4'), (3, 'A4')], 3.2), s, .15, .5); drums.add(whip(), s + BAR + 3 * BEAT, .5, -.5)
        if at == 3: air.add(harp([(0, 'D5'), (1.3, 'D5'), (1.6, 'C5'), (3, 'A4')], 3.1), s, .13, .5)
    return drums.hall(1.3, .3, 60, 3500).x + low.x + lead.hall(2.4, .42, 200, 4200).x + air.hall(3, .45).x


def gallop():
    drums, axes, bows, brass, snap = (Track(N) for _ in range(5))
    kick = [drum(54, .3, 1.7, 13, .9, 3400) for _ in range(3)]; snare = [np.tanh(band(noise(.36), 240, 6800) * np.exp(-T(.36) * 16) * 1.4 + drum(172, .36, .5, 18, .7)) for _ in range(4)]
    ghost = [band(noise(.1), 400, 5500) * np.exp(-T(.1) * 55) for _ in range(4)]; tom = {f: [drum(f, .55, .8, 9) for _ in range(3)] for f in (70, 88, 108)}
    for i, s, c, line, at in lines():
        half = line == 3 and at < 4; low = b.low_root(c)
        for step in range(32):
            here, q, hard = s + step * S16 + m.rng.normal(0, .0022), step % 4, .85 + .15 * m.rng.random(); fill = at % 4 == 3 and step >= 24
            if fill: drums.add(pick(tom[(108, 88, 70)[(step - 24) // 3]]), here, (.36 + .05 * (step - 24)) * hard, .6 - .16 * (step - 24)); drums.add(pick(ghost), here, .3)
            elif half:
                if step in (0, 6, 16, 22, 26): drums.add(pick(kick), here, .85 * hard)
                if step in (8, 24): drums.add(pick(snare), here, .56 * hard)
            else:
                if step % 8 in (0, 2, 3) or (line == 2 and step % 8 == 6): drums.add(pick(kick), here, (.8 if q == 0 else .5) * hard)
                if step % 8 == 4: drums.add(pick(snare), here, .5 * hard, .05)
                if q in (2, 3): drums.add(pick(ghost), here, .2 * hard, .3)
            if step % 2 == 0: snap.add(tick(5600 if step % 4 else 4300, 70), here, .1 if step % 4 else .15, .4)
            if half:
                if step in (0, 16): axes.add(guitar(low, 15 * S16, 1.1), here, .36)
            elif q != 1:
                up = 1 if step in (28, 30) and at % 2 else 3 if step in (14, 15) else 0
                axes.add(take(guitar, h.up(low, up), round(S16 * (1.9 if q == 0 else .95), 4), 6 if q == 0 else 16), here, .42 if q == 0 else .3)
            if q != 1: bows.add(take(cello, c[(0, 2, 1, 2)[step // 4 % 4]] + '3', .16, 2100, 15), here, .3 if q == 0 else .2, -.5)
        if at % 4 == 0: brass.add(braam(c[0] + '1', 4), s, .42); drums.add(drum(38, 1.5, 2.2, 2.8, 1.3, 1200), s, .55)
        if at % 2 == 1: snap.add(whip(), s + BAR + 2 * BEAT - .09, .34, (-.6, .6)[at // 2 % 2])
    return drums.hall(1, .27, 90, 5000).x + axes.hall(.7, .15).x + bows.hall(1.2, .3).x + brass.hall(2.4, .4).x + snap.hall(1.6, .4, 300, 5000).x


def inferno():
    brass, high, drums, lead = (Track(N) for _ in range(4)); roll = [drum(f, .3, .8, 14, .8) for f in (92, 116, 146)]
    # Beats, half steps above D4 and beats held, over two chords.
    CRY = [[(0, 0, 1.5), (1.5, 7, 4), (6, 8, 1), (7, 7, 1), (8, 5, 1.5), (9.5, 3, 4.5)], [(0, 10, 3), (3, 7, 1), (4, 5, 3.6), (8, 0, 1), (9, 2, 1), (10, 3, 5)], [(0, 12, 1.5), (1.5, 10, 4), (6, 8, 1), (7, 7, 1), (8, 8, 3), (11, 5, 4)], [(0, 7, 3), (3, 8, 1), (4, 7, 3.6), (8, 4, 2), (10, 7, 2), (12, 11, 3.8)]]
    for i, s, c, line, at in lines():
        if i % 2 == 0:
            for q, half, held in CRY[(i // 2) % 4]:
                n = h.up('D4', half); path = [(0, h.up(n, -1)), (.05, n), (held * BEAT, n)]
                brass.add(trumpet(path, held * BEAT * .97), s + q * BEAT, .34, -.1); brass.add(trumpet([(a, h.up(k, -5 if line % 2 else -12)) for a, k in path], held * BEAT * .97, .7), s + q * BEAT, .24, .25)
        for step in range(32):
            here, q = s + step * S16 + m.rng.normal(0, .003), step % 4
            high.add(take(cello, c[(0, 1, 2, 1)[step % 4]] + '5', .13, 4200, 19), here, .2 if q == 0 else .13, .55)
            if q != 1: drums.add(roll[(step + at) % 3], here, .3 if q == 0 else .2, (-.6, 0, .3, .6)[q])
            if step % 8 in (0, 3): brass.add(take(b.horns, c[(0, 2)[step % 8 // 3]] + '3', .16, 1.4), here, .24, -.35)
        lead.add(take(guitar, c[0] + '3', round(HOLD * .98, 4), .7) * (.55 + .45 * np.sin(2 * np.pi * T(HOLD * .98) / S16 / 2)), s, .13)
        if at % 4 == 3: high.add(strings(h.up(c[2] + '4', 1), HOLD, 500, 4300, HOLD * .92, .08, 6, .014) * (T(HOLD) / HOLD) ** 2, s, .3)
    return brass.hall(2.2, .36, 200, 5000).x + high.hall(1.5, .35).x + drums.hall(1, .3, 80, 5000).x + lead.hall(1, .2).x


def draw():
    """Two people looking at each other. Nobody breathes."""
    x, pulse_ = Track(SHORT), Track(SHORT); t = np.arange(SHORT) / SR; d = 12; whole = lambda f: round(f * d) / d
    for f, p, g in ((880, -.6, .3), (932, .6, .22), (440, 0, .3)):
        y = sum(2 * ((whole(f * k) * t + m.rng.random()) % 1) - 1 for k in (.997, 1, 1.004)); x.add(band(y, 400, 4000) * (.5 + .5 * np.sin(2 * np.pi * whole(12) * t)), 0, g * .5, p)
    x.add(np.sin(2 * np.pi * whole(36.7) * t) + .5 * np.sin(2 * np.pi * whole(73.4) * t), 0, .4)
    for k in range(32):
        pulse_.add(drum(46, .3, .7, 11, .3, 900), k * BEAT, .75); pulse_.add(tick(3600, 45), k * BEAT, .3, (-.5, .5)[k % 2])
        for j in range(3): pulse_.add(band(noise(.05), 500, 4500) * np.exp(-T(.05) * 90), (k + j / 3) * BEAT, .13 + .05 * j)
    return x.hall(1.6, .35).x + pulse_.x


def blaze():
    fire, axes, brass = (Track(SHORT) for _ in range(3)); fire.add(np.array([roar(SHORT), roar(SHORT)]), 0, .5)
    for bar in range(8):
        root = ('D2', 'D2', 'Eb2', 'D2')[bar // 2]; s = bar * BAR
        for step in range(16):
            axes.add(take(guitar, root, round(S16 * .9, 4), 9), s + step * S16, .42 if step % 4 == 0 else .32); fire.add(take(drum, 58, .24, 1.2, 15, .8), s + step * S16, .55 if step % 4 == 0 else .3)
        for n, p in ((root[:-1] + '4', -.4), (h.up(root[:-1] + '4', 6), .4)): brass.add(trumpet([(0, n), (BAR, n)], BAR * .98, 1.1) * (.55 + .45 * np.sin(2 * np.pi * 16 * T(BAR * .98))), s, .24, p)
        if bar % 2 == 0: brass.add(braam(root[:-1] + '1', 2.8), s, .5)
    return fire.hall(1, .2).x + axes.hall(.6, .15).x + brass.hall(1.6, .35).x


def whoomp(d=2.4, f=36):
    """It catches."""
    t = T(d); y = roar(len(t)) * np.minimum(1, t / .05) * np.exp(-t * 2.2) * .8
    return y + drum(f, d, 2.6, 3, 1.4, 1100) * 1.1


def ignite():
    x = Track(int(3 * SR)); x.add(whoomp(), 0, 1); x.add(guitar('D2', 1.4, 2), 0, .35); x.add(trumpet([(0, 'A4'), (.12, 'D5'), (.5, 'D5')], .5, 1.2), 0, .2, .3); x.add(whip(), 0, .5, -.4)
    return x.hall(1.6, .3, 60, 4500).x


def scene():
    """The doors, the pump, the flare. A harmonica saw him coming."""
    x = Track(13 * SR); d = STARTS
    x.add(strings('D2', d, 40, 300, 1, .3), 0, .3); x.add(harp([(0, 'A4'), (.45, 'A4'), (.6, 'Bb4'), (1.5, 'A4')], 1.6), 0, .3, .4)
    x.add(drum(44, 1, 1.8, 6, 1.6, 2200), KICK, .9); x.add(twang('D2', 1, 1), KICK, .3)
    x.add(drum(34, 2.4, 2.6, 2.4, 1.8, 2200), OPENS, 1.1); x.add(braam('D1', 2.6), OPENS, .55); x.add(guitar('D2', 1.2, 2), OPENS, .35)
    glass_ = T(.8); x.add(band(noise(.8), 2500, 9000) * np.exp(-glass_ * 7) * (m.rng.random(len(glass_)) < .35), OPENS, .5, .4)
    s, k = OPENS + .3, 0
    while s < PUMP - .05:  # He runs.
        for q, g in ((0, .8), (.5, .4), (.75, .55)): x.add(hoof(74 + 3 * (k % 3)), s + q * .3, g, (-.3, .3)[k % 2])
        x.add(twang(('D3', 'F3', 'G3', 'A3', 'Bb3', 'A3', 'C4', 'D4')[k % 8], .5, .5), s, .34, -.2); s += .3; k += 1
    x.add(drum(40, 1.2, 1.8, 5, 1.4, 1500), PUMP, .8); x.add(guitar('Eb2', .8, 3), PUMP, .28)
    x.add(whip(), TEARS - .09, .9, -.3); x.add(guitar('D2', .5, 5), TEARS, .35); x.add(drum(52, .7, 1.5, 8, 1.3, 2200), TEARS, .6)
    # Everything stops to watch the flare.
    t = T(FLAME - TEARS - .2)
    for f, p in ((880, -.5), (932, .5)): x.add(band(saw(f, t, 3, .003), 400, 4000) * (.5 + .5 * np.sin(2 * np.pi * 12 * t)) * np.minimum(1, t / .3), TEARS + .2, .13, p)
    t = T(FLAME - FLARE + .1); x.add(band(noise(FLAME - FLARE + .1), 1800, 8000) * (.35 + .65 * np.exp(-t * 6) + .5 * (t / t[-1]) ** 2) * np.minimum(1, t / .01), FLARE, .4, .2); x.add(whip(), FLARE - .09, .35, .2)
    x.add(whoomp(2.6, 34), FLAME, 1.1); t = T(CEASE - FLAME); x.add(np.array([roar(len(t)), roar(len(t))]) * np.minimum(1, t / .08) * np.clip((t[-1] - t) / .15, 0, 1), FLAME, .55)
    x.add(trumpet([(0, 'A4'), (.1, 'D5'), (.55, 'D5'), (.62, 'Eb5'), (1.3, 'Eb5')], 1.32, 1.3), FLAME, .5, -.3); x.add(trumpet([(0, 'D4'), (.1, 'A4'), (1.3, 'Bb4')], 1.32, 1.1), FLAME, .4, .3); x.add(braam('D1', 2.4), FLAME, .55)
    for k in range(5): x.add(drum((108, 96, 84, 72, 62)[k], .5, .9, 8), STARTS - .45 + .09 * k, .5 + .06 * k, .6 - .3 * k)
    return x.hall(1.8, .32, 60, 4800).x


def end():
    """Counted from the first turn of the hose, `winds` in the fight."""
    x = Track(18 * SR); t = T(PULLS[0]); near = t / t[-1]
    # Round and round him.
    f = 98 * 2 ** (near * 1.5 + .12 * np.sin(2 * np.pi * (1.1 + near) * t)); w = np.cumsum(f) / SR; coil = sum(2 * ((w * k + m.rng.random()) % 1) - 1 for k in (1, 1.004, 1.5)) + noise(t[-1] + 1 / SR)[:len(t)] * .4
    x.add(band(coil, 90, 1900) * near ** .7 * np.minimum(1, t / .1), 0, .2); x.add(twang('D2', 2.4, 2), 0, .5)
    for k, at in enumerate(PULLS):
        x.add(drum(46 - 3 * k, 1, 1.7, 6, 1.4, 1800), at, .8 + .15 * k); x.add(guitar(('D2', 'F2', 'Ab2')[k], .75, 2.2), at, .34 + .04 * k); x.add(trumpet([(0, ('D4', 'F4', 'Ab4')[k]), (.6, ('Eb4', 'Gb4', 'A4')[k])], .62, .9), at, .24 + .05 * k, .2)
    x.add(whip(), SNAPS - .09, 1.3, -.2); x.add(whip(), SNAPS - .02, .8, .5)
    x.add(whoomp(1.2, 60), LIT, .5); d = CATCHES - LIT + .1; t = T(d); x.add(band(noise(d), 900, 6000) * (t / d) ** 1.5, LIT, .5)
    x.add(whoomp(2, 48), CATCHES, .7)
    x.add(drum(28, 4, 3.2, 1.2, 2.2, 1800), BLOWS, 1.7); x.add(whoomp(3.4, 32), BLOWS, 1.3); x.add(braam('D1', 5), BLOWS, .7); x.add(guitar('D2', 4, .6), BLOWS, .4)
    d = OUT - BLOWS; t = T(d); x.add(np.array([roar(len(t)), roar(len(t))]) * np.minimum(1, t / .1) * np.clip((d - t) / .7, 0, 1) * np.interp(t, (0, 1, d), (1, .55, .3)), BLOWS, .7)
    for _ in range(26): x.add(tick(m.rng.uniform(1800, 5200), 90), BLOWS + .5 + m.rng.exponential(1.1), .4 * m.rng.random(), m.rng.uniform(-.9, .9))
    x.add(trumpet([(0, 'D5'), (.9, 'D5'), (1.8, 'Ab4')], 1.9, .8), BLOWS + .15, .3, -.4)
    x.add(drum(48, 1, 1.4, 6, 1.1, 1400), KNEES, .7); x.add(drum(40, 1.6, 1.8, 4, 1.3, 1500), FALLS, .95); x.add(braam('Bb1', 3), FALLS, .3)
    # Nobody won. The harmonica says so.
    x.add(harp([(0, 'A4'), (.7, 'A4'), (.95, 'F4'), (1.9, 'F4'), (2.15, 'E4'), (2.9, 'E4'), (3.2, 'D4'), (5.2, 'D4')], 5.4, 4.2), OUT + .3, .42, .3)
    x.add(strings('D2', 6.5, 40, 420, 1.5, 3), OUT - .3, .32); x.add(strings('A2', 6.5, 40, 420, 2, 3), OUT - .3, .24, -.3)
    x.add(twang('D2', 4), OUT + 3.5, .5, -.2); x.add(twang('D3', 4), OUT + 3.53, .25, .2)
    return x.hall(2.8, .4, 60, 4200).x * np.clip((18 - T(18)) / 2.5, 0, 1)


# Seconds of the entrance and, counted from the first turn of the hose, of the death, as the fight plays them.
KICK, OPENS, PUMP, TEARS, FLARE, FLAME, CEASE, STARTS = .8, 1.7, 4.4, 5.2, 6.4, 7.3, 8.6, 9.
PULLS, SNAPS, LIT, CATCHES, BLOWS, KNEES, FALLS, OUT = (2.8, 3.6, 4.4), 4.4, 4.8, 5.5, 5.6, 7.6, 8.8, 10.
LOOPS = {'pumper-duel': duel, 'pumper-gallop': gallop, 'pumper-inferno': inferno, 'pumper-draw': draw, 'pumper-blaze': blaze}
PARTS = {**LOOPS, 'pumper-ignite': ignite, 'pumper-scene': scene, 'pumper-end': end}


def compose(name, folder):
    m.rng = np.random.default_rng(list(PARTS).index(name) + 111)
    x = PARTS[name]()
    m.save(name, m.finish(x) if name in LOOPS else b.finish_once(x), folder, m.WRAP if name in LOOPS else 0)


if __name__ == '__main__':
    if '--' in sys.argv:
        folder, *names = sys.argv[sys.argv.index('--') + 1:]
        m.pack(folder, *(names or PARTS))
    else:
        from multiprocessing import Pool
        with Pool(5) as pool: pool.starmap(compose, [(name, sys.argv[1]) for name in sys.argv[2:] or PARTS])
