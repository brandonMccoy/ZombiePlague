"""Composes the music of the Rat King in src/assets/sounds/music. Like music.py, whose instruments it plays, it is all sums and belongs to nobody else.

    python art/ratking_music.py "scratch folder" [part...]                       composes the parts (needs numpy)
    blender --background --python art/ratking_music.py -- "scratch folder" [part...]   packs them into the game as ogg

A dance at a rotten court, in A minor and in six. ratking-court is the hurdy-gurdy and a piper, ratking-flood the drums and guitars,
ratking-canon the same tune in three voices that chase each other, once it has split in three, and ratking-deep the choir and the huge
drums under the water. ratking-pipes plays while it is out of sight and ratking-burst as it is not. ratking-head is the water rising.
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
from music import CHORD, NOTE, SR, T, Track, band, bass, braam, cello, drum, guitar, hz, noise, strings, swell, take, tick, tones

# 150 dotted beats a minute, two to a bar and three eighths to each. 120 bars are 96 seconds, and a chord holds four of them.
BEAT = 60 / 150
BAR, E8, HOLD = 2 * BEAT, BEAT / 3, 8 * BEAT
N, SHORT = 96 * SR, round(12.8 * SR)
CHORD.update({'Am': 'A C E', 'E': 'E Ab B', 'Bbm': 'Bb Db F'})
CHORDS = 'Am Am G Am F G Am E Am Am  Dm Am Bb Am F Dm Bb E E Am  Am Bb Am G F Bb Dm E Bb E'.split()
# The dance: eighths, half steps above A, eighths held. Four bars, and two ways to go on.
DANCE = [[(0, 0, 2), (2, 2, 1), (3, 3, 2), (5, 2, 1), (6, 0, 2), (8, 7, 1), (9, 6, 3), (12, 7, 2), (14, 8, 1), (15, 7, 1), (16, 6, 1), (17, 3, 1), (18, 2, 2), (20, -1, 1), (21, 0, 3)],
         [(0, 12, 2), (2, 11, 1), (3, 12, 1), (4, 8, 1), (5, 7, 1), (6, 8, 2), (8, 6, 1), (9, 7, 3), (12, 3, 1), (13, 5, 1), (14, 6, 1), (15, 7, 2), (17, 3, 1), (18, 1, 2), (20, -1, 1), (21, 0, 3)],
         [(0, 7, 2), (2, 8, 1), (3, 10, 2), (5, 8, 1), (6, 7, 1), (7, 6, 1), (8, 7, 1), (9, 3, 3), (12, 5, 2), (14, 3, 1), (15, 1, 2), (17, 0, 1), (18, -1, 4)]]


def pick(takes): return takes[m.rng.integers(len(takes))]
def whole(f, d): return round(f * d) / d


def lines():
    """Number, where it starts, notes, which of the three lines, and where in it."""
    for i, name in enumerate(CHORDS): yield i, i * HOLD, tones(name), i // 10, i % 10


def fit(half, c):
    """The nearest note of the dance that does not fight the chord for long: only an accent asks."""
    own = [(NOTE[n] - NOTE['A']) % 12 for n in c]
    return min((half + k for k in (0, 1, -1, 2, -2) if (half + k) % 12 in own), key=lambda x: abs(x - half), default=half)


def dance(i, c):
    for e, half, held in DANCE[i % 3 if i % 5 else 0]: yield e, fit(half, c) if e % 12 == 0 else half, held


def fife(note, d):
    """A pipe of bone. More spit than silver."""
    t = T(d); f = hz(note) * (1 - .03 * np.exp(-t * 45)) * (1 + .006 * np.sin(2 * np.pi * 6.1 * t) * np.clip((t - .12) / .2, 0, 1)); w = 2 * np.pi * np.cumsum(f) / SR
    x = np.sin(w) + .32 * np.sin(2 * w) + .14 * np.sin(3 * w) + band(noise(d), hz(note) * .9, hz(note) * 3) * (.3 + 1.2 * np.exp(-t * 50))
    return x * .6 * np.minimum(1, t / .012) * np.clip((d - t) / .05, 0, 1)


def wheel(note, d, buzz=1.):
    """A hurdy-gurdy: a string that a wheel never lets go of, and a bridge that rattles when the crank is jerked."""
    t = T(d); w = np.cumsum(hz(note) * (1 + .003 * np.sin(2 * np.pi * 2.5 * t))) / SR; crank = .72 + .28 * np.exp(-((t % BEAT) / BEAT) * 5)
    x = sum(2 * ((w * k + m.rng.random()) % 1) - 1 for k in (1, 1.003, 2.002))
    return (band(x, 120, 2600) * crank + band(np.sign(x), 1400, 4200) * np.exp(-(t % BEAT) * 26) * .5 * buzz) * .5 * np.minimum(1, t / .02) * np.clip((d - t) / .04, 0, 1)


def voices(note, d, vowel=(520, 950), rise=.5, fall=.8, many=5):
    """A choir, or what is left of it."""
    t = T(d); x = 0
    for _ in range(many):
        w = np.cumsum(hz(note) * m.rng.uniform(.993, 1.007) * (1 + .009 * np.sin(2 * np.pi * m.rng.uniform(4.4, 5.8) * t + 6 * m.rng.random()))) / SR; x = x + 2 * ((w + m.rng.random()) % 1) - 1
    return (band(x, vowel[0] * .75, vowel[0] * 1.3) * 1.3 + band(x, vowel[1] * .85, vowel[1] * 1.2) + band(x, 2300, 3000) * .25 + band(x, 80, 400) * .5) * .5 * swell(t, rise, fall)


def court():
    drone, tune, drums, low = (Track(N) for _ in range(4)); skins = [drum(f, .35, .7, 13, .5, 1400) for f in (76, 84, 92)]; deep = [drum(48, .8, 1.4, 6, .8, 1400) for _ in range(3)]
    for i, s, c, line, at in lines():
        drone.add(wheel('A2', HOLD, 1), s, .24, -.3); drone.add(wheel(c[0] + '3', HOLD, .5), s, .15, .3)
        for e in range(24):
            here = s + e * E8 + m.rng.normal(0, .004)
            if e % 6 in (0, 3, 5): drums.add(pick(skins), here, (.5, 0, 0, .34, 0, .26)[e % 6], .2); low.add(take(bass, c[0] + '2' if NOTE[c[0]] < 9 else c[0] + '1', E8 * 1.6, 420), here, .4 if e % 6 == 0 else .26)
            if e % 12 == 0: drums.add(pick(deep), here, .6)
            if e % 3 == 2: drums.add(tick(4800, 80), here, .1, .5)
        for e, half, held in dance(i, c):
            if at in (4, 9) and e >= 12: continue  # It has to breathe as well.
            tune.add(take(fife, h.up('A4', half + (12 if line == 2 else 0)), round(held * E8 * .95, 4)), s + e * E8, .3 if line == 2 else .34, .15)
            if line: tune.add(take(wheel, h.up('A3', half), round(held * E8 * .95, 4)), s + e * E8, .2, -.35)
    drone.add(l.feet(N, 80, 24), 0, .2)
    return drone.hall(1.6, .3).x + tune.hall(2.6, .4, 200, 5000).x + drums.hall(1.6, .35, 50, 3000).x + low.x


def flood():
    drums, axes, bows, brass, legs = (Track(N) for _ in range(5)); legs.add(l.feet(N, 120, 60), 0, .3)
    kick = [drum(54, .3, 1.7, 13, .9, 3400) for _ in range(3)]; snare = [np.tanh(band(noise(.34), 240, 6600) * np.exp(-T(.34) * 17) * 1.4 + drum(170, .34, .5, 18, .7)) for _ in range(4)]
    tom = {f: [drum(f, .5, .8, 10) for _ in range(3)] for f in (70, 88, 108)}
    for i, s, c, line, at in lines():
        root = l.low_root(c); half = line == 1 and at < 5
        for e in range(24):
            here, q, hard = s + e * E8 + m.rng.normal(0, .0025), e % 12, .86 + .14 * m.rng.random(); fill = at % 5 == 4 and e >= 18
            if fill: drums.add(pick(tom[(108, 88, 70)[(e - 18) // 2]]), here, (.45 + .06 * (e - 18)) * hard, .6 - .24 * (e - 18))
            else:
                if q in ((0, 5, 6) if half else (0, 2, 3, 6, 8, 11)): drums.add(pick(kick), here, (.82 if q % 6 == 0 else .52) * hard)
                if q == 9 or (q == 3 and not half): drums.add(pick(snare), here, .52 * hard)
            legs.add(tick(5200 if e % 3 else 4000, 85), here, .07 if e % 3 else .14, .4)
            if half:
                if q in (0, 6): axes.add(guitar(root, BEAT * 1.9, 1.3), here, .36)
            elif e % 3 != 1 or q > 8: axes.add(take(guitar, h.up(root, 1 if at % 2 and e >= 21 else 6 if e in (10, 11) else 0), round(E8 * .95, 4), 13), here, .42 if e % 3 == 0 else .3)
            bows.add(take(cello, c[(0, 1, 2)[e % 3]] + ('4' if line == 2 else '3'), .13, 2600, 18), here, .28 if e % 3 == 0 else .17, -.5)
        for q, n in ((0, 0), (3, 2)): brass.add(b.horns(c[n] + '3', BEAT * 1.4, 1.1), s + q * BEAT, .24, .3)
        if at % 5 == 0: brass.add(braam(c[0] + '1', 4), s, .42); drums.add(drum(38, 1.5, 2.2, 2.8, 1.3, 1200), s, .55)
    return drums.hall(1.1, .28, 85, 5000).x + axes.hall(.7, .16).x + bows.hall(1.4, .32).x + brass.hall(2.4, .4).x + legs.x


def canon():
    """Three of them now, each a bar behind the last and none of them willing to stop."""
    x = [Track(N) for _ in range(3)]; hit = Track(N); clap = [drum(f, .3, .8, 14, .8) for f in (96, 118, 144)]
    for i, s, c, line, at in lines():
        for k, (octave, pan, g) in enumerate((('A5', -.8, .2), ('A4', .8, .27), ('A3', 0, .34))):
            for e, half, held in dance(i, c):
                d = round(held * E8 * .95, 4); note = h.up(octave, half); at_ = s + k * BAR + e * E8
                x[k].add(take(fife, note, d) if k == 0 else take(wheel, note, d) if k == 1 else take(b.horns, note, d, 1.3), at_, g, pan)
        for e in range(24): hit.add(clap[(e + i) % 3], s + e * E8 + m.rng.normal(0, .003), .3 if e % 3 == 0 else .16, (-.7, 0, .7)[e % 3])
        if i % 5 == 4: hit.add(l.squeal('E6', .8), s + 6 * BEAT, .09, (-.7, .7)[i % 2])
    return sum(t.hall(1.6, .3, 200, 5000).x for t in x) + hit.hall(1.2, .3, 80, 4500).x


def deep():
    low, choir, drums, high = (Track(N) for _ in range(4)); t = np.arange(N) / SR
    low.add(sum(np.sin(2 * np.pi * whole(f, 96) * t) * g for f, g in ((55, .6), (55.4, .5), (27.5, .5))) * (.6 + .4 * np.sin(2 * np.pi * whole(BAR ** -1 / 4, 96) * t)), 0, .3)
    big = [drum(36, 1.8, 2.4, 2.4, 1.3, 1100) for _ in range(3)]; under = [drum(f, .9, 1.2, 5, .3, 520) for f in (48, 56, 64)]
    for i, s, c, line, at in lines():
        for q, g in ((0, 1), (3, .55), (4, .8), (7, .6)): drums.add(pick(big) if q % 4 == 0 else pick(under), s + q * BEAT, .8 * g)
        for e in range(24):
            if e % 3: drums.add(pick(under), s + e * E8 + m.rng.normal(0, .005), .16, (-.5, .5)[e % 2])
        for n, p, g in ((c[0] + '3', -.4, .6), (c[2] + '3', .4, .5), (c[1] + '4', -.1, .5), (c[0] + '4', .6, .4)): choir.add(voices(n, HOLD + .7, (480, 860) if i % 2 else (620, 1080), .3, .8, 4), s - .1, .34 * g, p)
        # The dance again, a quarter as fast, from a great way down.
        for e, half, held in dance(i // 4 * 3 + line, c):
            if e < 6: choir.add(voices(h.up('A4', half), held * E8 * 4 + .25, (640, 1150), .1, .25, 4), s + e * E8 * 4, .3, .1)
        if at % 5 == 0: high.add(braam(c[0] + '1', 5), s, .5)
        if at % 5 == 4: high.add(strings(h.up(c[2] + '4', 1), HOLD, 500, 4200, HOLD * .92, .08, 6, .014) * (T(HOLD) / HOLD) ** 2, s, .28)
    return low.x + choir.hall(3.2, .42, 150, 3800).x + drums.hall(2.4, .4, 35, 2400).x + high.hall(2.4, .4).x


def pipes():
    """It is in there somewhere."""
    x, pulse = Track(SHORT), Track(SHORT); d = SHORT / SR; t = np.arange(SHORT) / SR
    x.add(l.feet(SHORT, 130, 16), 0, .8); x.add(band(m.rng.standard_normal(SHORT), 90, 520) * (.55 + .45 * np.sin(2 * np.pi * whole(.4, d) * t)), 0, .16)
    x.add((np.sin(2 * np.pi * whole(41.2, d) * t) + .6 * np.sin(2 * np.pi * whole(43.7, d) * t)), 0, .34)
    for f, p in ((659, -.6), (698, .6)):
        y = sum(2 * ((whole(f * k, d) * t + m.rng.random()) % 1) - 1 for k in (.997, 1.003)); x.add(band(y, 400, 3000) * (.5 + .5 * np.sin(2 * np.pi * whole(7.5, d) * t)), 0, .09, p)
    for k in range(32):
        for j, g in ((0, 1), (1, .55)): pulse.add(drum(48, .3, .7, 11, .2, 800), k * BEAT + j * E8, .7 * g)
    for s in (2.1, 5.4, 9.2): x.add(l.squeal('E6', .5), s, .05, m.rng.uniform(-.9, .9))
    return x.hall(2.8, .5, 60, 4000).x + pulse.x


def screams(d, many, low='A5'):
    """All of them at once."""
    x = np.zeros((2, len(T(d))))
    for _ in range(many):
        y = l.squeal(h.up(low, int(m.rng.integers(-5, 9))), m.rng.uniform(.4, .9) * d); i = m.rng.integers(max(1, len(x[0]) - len(y))); p = m.rng.random(); x[0, i:i + len(y)] += y * p; x[1, i:i + len(y)] += y * (1 - p)
    return x / many ** .5


def burst():
    x = Track(3 * SR); x.add(drum(38, 1.8, 2.4, 3, 1.6, 2200), 0, 1.1); x.add(guitar('A1', 1.4, 2), 0, .36); x.add(screams(.9, 14), 0, .4); t = T(1.4)
    x.add(band(noise(1.4), 250, 5000) * np.exp(-t * 4) * np.minimum(1, t / .02), 0, .6); x.add(b.horns('A3', .5, 1.6), 0, .3, -.3); x.add(b.horns('Eb4', .5, 1.6), 0, .3, .3)
    return x.hall(1.8, .35, 60, 4500).x


def head():
    """Something gives way, and the water comes."""
    x = Track(5 * SR); x.add(drum(32, 3, 2.8, 1.8, 1.9, 1700), 0, 1.3); x.add(braam('A1', 4), 0, .6); x.add(screams(1.6, 22), .05, .45); t = T(4)
    x.add(np.array([band(noise(4), 120, 2600), band(noise(4), 120, 2600)]) * np.minimum(1, t / 1.2) * np.exp(-np.maximum(0, t - 1.2) * 1.3), .1, .6)
    x.add(voices('A3', 3, (480, 860), .8, 1.4), .3, .35, -.3); x.add(voices('Bb3', 3, (480, 860), 1, 1.4), .3, .3, .3)
    return x.hall(2.8, .4, 40, 4000).x


def crank(path, d, buzz=1.):
    """The hurdy-gurdy, wound by somebody who is not well. `path` is seconds and notes."""
    t = T(d); at, to = zip(*[(s, np.log2(hz(n))) for s, n in path]); w = np.cumsum(2 ** np.interp(t, at, to)) / SR
    x = sum(2 * ((w * k + m.rng.random()) % 1) - 1 for k in (1, 1.004, 2.002, 1.498)) * .8
    return (band(x, 120, 2800) + band(np.sign(x), 1500, 4500) * .3 * buzz) * .5 * np.minimum(1, t / .05) * np.clip((d - t) / .06, 0, 1)


def scene():
    """One, a few, and then all of them."""
    n = 14 * SR; x = Track(n); few = lambda s, d, many, g: x.add(l.feet(round(d * SR), many, 1), s, g)
    x.add(strings('A1', STARTS, 35, 260, 1.5, .3), 0, .3)
    few(FIRST, 1.1, 34, .7); x.add(l.squeal('E6', .35), FIRST + .5, .1, -.6); x.add(fife('E5', .3), FIRST + .9, .2, .2)
    for k in range(3): few(FEW + .3 * k, 1.1, 50, .7); x.add(l.squeal(('D6', 'F6', 'Eb6')[k], .3), FEW + .35 * k, .09, (-.7, .6, 0)[k])
    x.add(crank(((0, 'A2'), (2.4, 'A2')), 2.4, .4) * np.linspace(.3, 1, len(T(2.4))), FEW, .22, -.3)
    for e, half in ((0, 0), (2, 2), (3, 3), (5, 2), (6, 0), (8, 7), (9, 6)): x.add(fife(h.up('A4', half), .16), FEW + .1 + e * E8, .22, .2)
    d = KNOT - FLOOD; t = T(d); x.add(np.array([band(noise(d), 1500, 7000), band(noise(d), 1500, 7000)]) * (t / d) ** 1.3 * (.7 + .3 * np.sin(2 * np.pi * 31 * t)), FLOOD, .3)
    for _ in range(7): few(m.rng.uniform(FLOOD - .2, KNOT - 1.6), 1.6, 160, .8)
    for k in range(int(d / E8)):  # They run up each other.
        s = FLOOD + k * E8; g = .2 + .3 * k * E8 / d; x.add(take(cello, h.up('A3', (0, 3, 6, 2, 5, 8, 7, 10, 12)[k % 9] + k // 9 * 2), .13, 2600, 18), s, g, (-.5, .5)[k % 2])
        if s >= PILE and k % 3 != 1: x.add(drum(70 - k % 3 * 8, .5, .9, 9, .7), s, .3 + .45 * (s - PILE) / (KNOT - PILE), .2)
    x.add(drum(40, 1.4, 2, 5, 1.4, 1500), PILE, .8); x.add(b.horns('A2', KNOT - PILE, 1), PILE, .26, -.3); x.add(b.horns('Eb3', KNOT - PILE, 1), PILE, .2, .3)
    # Tight, and tighter.
    d = REARS - KNOT; x.add(crank(((0, 'A2'), (d, 'Bb3')), d, 1.6), KNOT, .55); x.add(drum(44, 1, 1.8, 6, 1.3, 1600), KNOT, .9); x.add(guitar('A1', d, 3), KNOT, .3)
    d = SCREAM - REARS; x.add(voices('A3', d + .1, (480, 860), .45, .06), REARS, .4, -.4); x.add(voices('Bb3', d + .1, (480, 860), .45, .06), REARS, .4, .4); x.add(drum(36, 1.2, 2, 4, 1.2, 1200), REARS, .7)
    x.add(screams(1.7, 40), SCREAM, .75); x.add(drum(32, 2.6, 2.6, 2, 1.8, 2000), SCREAM, 1.3); x.add(braam('A1', 3), SCREAM, .7); x.add(guitar('A1', 1.7, 1.5), SCREAM, .4)
    x.add(voices('Eb4', 1.7, (640, 1150), .04, .5), SCREAM, .3)
    for k in range(6): x.add(drum((112, 100, 88, 78, 70, 62)[k], .5, .9, 8), STARTS - (6 - k) * E8, .42 + .06 * k, .6 - .24 * k)
    return x.hall(2, .33, 60, 4800).x


def end():
    """Counted from the moment it is beaten, `winds` in the fight. The whirlpool dances with him, and it leads."""
    n = 19 * SR; x = Track(n); t = np.arange(n) / SR
    x.add(screams(1.5, 40), 0, .75); x.add(drum(32, 2.6, 2.6, 2, 1.8, 2000), 0, 1.3); x.add(braam('A1', 3), 0, .55); x.add(guitar('A1', 1.4, 1.5), 0, .35)
    # Rounds a second: slow as it takes hold of him, and faster the nearer he comes to the hole.
    rate = np.interp(t, (0, DRAGS, SPINS, SWALLOWED, SWALLOWED + .5), (.22, .3, 1.1, 4.2, 4.2)); turn = 2 * np.pi * np.cumsum(rate) / SR
    near = np.clip((t - DRAGS) / (SWALLOWED - DRAGS), 0, 1); left, right = np.sqrt(.5 - .42 * np.sin(turn)), np.sqrt(.5 + .42 * np.sin(turn))
    def round_(y, s, g):
        i = int(s * SR); y = y[:n - i]; x.add(np.array([y * left[i:i + len(y)], y * right[i:i + len(y)]]), s, g)
    shut = np.interp(t, (0, WHOLE, SPINS, SWALLOWED, SWALLOWED + .15), (0, .75, .85, 1, 0)); white = m.rng.standard_normal(n)
    round_((band(white, 60, 420) * (1 - .6 * near) * 1.5 + band(white, 420, 3200) * (.35 + .65 * near)) * shut, 0, .62)
    down = np.interp(t, (0, SPINS, SWALLOWED), (92, 104, 36)); round_(np.sin(np.cumsum(2 * np.pi * down * (1 + .1 * np.sin(turn))) / SR) * shut, 0, .4)
    # The dance, once round with every turn. It gets faster because it has to, and slides down with him at the end.
    s, j = DRAGS, 0
    while s < SWALLOWED - .1:
        _, half, held = DANCE[0][j % len(DANCE[0])]; i = int(s * SR); e = held * E8 * float(np.interp(s, (DRAGS, SPINS, SWALLOWED), (1.45, .8, .42))); sink = float(np.interp(s, (SPINS, SWALLOWED), (0, -17)))
        note = h.up('A4', half + round(sink)); lower = h.up(note, -1 if s < SPINS else -2)
        round_(crank(((0, h.up(note, -12)), (e, h.up(lower, -12) if s > SPINS else h.up(note, -12))), e + .03, 1.3), s, .42); round_(fife(note, e + .02), s, .3 * (1 - .5 * near[i]))
        if j % 2 == 0: x.add(drum(78 - 26 * near[i], .5, 1, 9, .8), s, .3 + .35 * near[i], float(.7 * np.sin(turn[i])))
        s += e; j += 1
    for k in range(9): s = DRAGS + .4 + k * .8; round_(l.squeal(h.up('C6', -k), .5), s, .16 * (1 - k / 14)); x.add(l.feet(round(1.1 * SR), 60, 1), s, .3 * (1 - k / 10))
    x.add(voices('A3', SPINS - .6, (480, 860), 3, .8), 1, .24, -.4); x.add(voices('Eb4', SPINS - .6, (480, 860), 3.4, .8), 1, .2, .4)
    x.add(screams(SWALLOWED - SPINS, 26) * np.linspace(.4, 1, len(T(SWALLOWED - SPINS))) * swell(T(SWALLOWED - SPINS), .3, .1), SPINS, .5)
    # Gone, in one gulp. What is left of the water goes after him.
    gulp = T(1.1); x.add(np.sin(2 * np.pi * np.cumsum(38 + 120 * np.exp(-gulp * 9)) / SR) * np.exp(-gulp * 4) * np.minimum(1, gulp / .01), SWALLOWED, 1.1); x.add(drum(34, 2.4, 2.4, 2.4, 1.6, 1300), SWALLOWED, 1)
    d = DRAINED - SWALLOWED + .3; u = T(d); x.add(band(noise(d), 200, 1500) * (.5 + .5 * np.sin(2 * np.pi * np.cumsum(9 - 4 * u / d) / SR)) * np.clip(1 - u / d, 0, 1), SWALLOWED + .1, .3)
    for k in range(12): x.add(l.plop(), SWALLOWED + .4 + m.rng.exponential(.7), .36, m.rng.uniform(-.5, .5))
    # Far down the pipe somebody still knows how it began.
    s = SWALLOWED + .5
    for half, held in ((0, .3), (2, .16), (3, .34), (2, .18), (0, .6)): x.add(band(fife(h.up('A4', half), held), 300, 1100), s, .16, .1); s += held + .03
    x.add(strings('A2', 6.6, 40, 420, 1.2, 3.2), DRAINED - .4, .3, -.3); x.add(strings('E3', 6.6, 40, 500, 1.6, 3.2), DRAINED - .4, .2, .3)
    # The way out: the first major chord in this place.
    for note, p, g in (('A3', -.4, 1), ('E4', .4, .8), ('Db4', 0, .9), ('A4', .2, .5)): x.add(voices(note, 5.4, (560, 1000), 1.4, 2.6), LADDER, .3 * g, p)
    x.add(drum(40, 2, 1.8, 3, 1, 1000), DOWN, .6); x.add(fife('Db5', 1.6), DOWN, .13, -.2)
    return x.hall(3, .4, 50, 4500).x * np.clip((19 - t[None]) / 2, 0, 1)


# Seconds of the entrance and of the death. They must be those of RAT_SCENE and RAT_DEATH in src/data/ratking.ts.
FIRST, FEW, FLOOD, PILE, KNOT, REARS, SCREAM, STARTS = .6, 2.2, 3.6, 4.6, 6.6, 7.6, 8.2, 10.2
WHOLE, DRAGS, SPINS, SWALLOWED, DRAINED, LADDER, DOWN = 3., 1.7, 7.6, 9.8, 11., 11.6, 13.2
LOOPS = {'ratking-court': court, 'ratking-flood': flood, 'ratking-canon': canon, 'ratking-deep': deep, 'ratking-pipes': pipes}
PARTS = {**LOOPS, 'ratking-burst': burst, 'ratking-head': head, 'ratking-scene': scene, 'ratking-end': end}


def compose(name, folder):
    m.rng = np.random.default_rng(list(PARTS).index(name) + 131)
    x = PARTS[name]()
    m.save(name, m.finish(x) if name in LOOPS else b.finish_once(x), folder, m.WRAP if name in LOOPS else 0)


if __name__ == '__main__':
    if '--' in sys.argv:
        folder, *names = sys.argv[sys.argv.index('--') + 1:]
        m.pack(folder, *(names or PARTS))
    else:
        from multiprocessing import Pool
        with Pool(5) as pool: pool.starmap(compose, [(name, sys.argv[1]) for name in sys.argv[2:] or PARTS])
