"""Composes the music of the news anchor in src/assets/sounds/music. Like music.py, whose instruments it plays, it is all sums and belongs to nobody else.

    python art/anchor_music.py "scratch folder" [part...]                       composes the parts (needs numpy)
    blender --background --python art/anchor_music.py -- "scratch folder" [part...]   packs them into the game as ogg

The theme of a news programme that does not exist, in E minor, and what the night does to it. anchor-bulletin is the studio: teletype, strings
and kettledrums. anchor-headlines is the band of the first phase, anchor-weather the storm of the second and anchor-static the third, in which the
tape is chewed. anchor-live is the audience, for as long as he stands in the spotlight, and anchor-advert the tune of the commercial break.
anchor-perch plays while he hides on a light tower in the dark.
anchor-head marks a new phase and anchor-back the end of a break or of his hiding. anchor-sting and anchor-card belong to the screen in the opening of the level.
Nothing in it knocks or rings like a cowbell, which Brandon does not like.
"""
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import attendant_music as a
import boss_music as b
import hauler_music as h
import level_music as l
import music as m
from music import NOTE, SR, T, Track, band, bass, braam, cello, drum, guitar, hz, noise, piano, saw, strings, swell, take, tick, tones

# 150 beats a minute: 60 bars are 96 seconds, and a chord holds two of them.
BEAT = 60 / 150
BAR, S16, HOLD = 4 * BEAT, BEAT / 4, 8 * BEAT
N, SHORT, PERCH = 96 * SR, round(25.6 * SR), round(12.8 * SR)
CHORDS = 'Em Em C D Em G Am C B B  Em D C Am Em F Am B C B  Em Em F Em C Am F B Em B'.split()
# The fanfare: beats, half steps above E, beats held. Four bars, and the first two are the ones everybody knows.
FANFARE = [(0, 0, 1.5), (1.5, 7, 1.5), (3, 12, 1), (4, 10, 1.5), (5.5, 7, .5), (6, 8, 2), (8, 3, 1.5), (9.5, 7, 1.5), (11, 10, 1), (12, 8, 1.5), (13.5, 7, .5), (14, 6, 2)]


def pick(takes): return takes[m.rng.integers(len(takes))]
def whole(f, d): return round(f * d) / d


def lines():
    """Number, where it starts, notes, which of the three lines, and where in it."""
    for i, name in enumerate(CHORDS): yield i, i * HOLD, tones(name), i // 10, i % 10


def fit(half, c):
    own = [(NOTE[n] - NOTE['E']) % 12 for n in c]
    return min((half + k for k in (0, 1, -1, 2, -2) if (half + k) % 12 in own), key=lambda x: abs(x - half), default=half)


def fanfare(i, c):
    """The half of the fanfare that belongs to this chord. Long notes give way to the chord."""
    for q, half, held in FANFARE:
        if q // 8 == i % 2: yield q % 8, fit(half, c) if held > 1 else half, held


def kettle(note, d=1.1):
    """A kettledrum: it has a note, and it means it."""
    t = T(d); f = hz(note)
    return np.tanh((sum(np.sin(2 * np.pi * f * k * t * (1 + .01 * np.exp(-t * 20))) * g * np.exp(-t * r) for k, g, r in ((1, 1, 3.4), (1.5, .5, 4.5), (1.99, .3, 6), (2.44, .15, 8))) + band(noise(d), 90, 1300) * np.exp(-t * 48) * .9) * 1.3) * np.minimum(1, (d - t) * 12)


def type_bar():
    """One letter of a teletype."""
    t = T(.05); return band(noise(.05), 2300, 7500) * np.exp(-t * 130) * 1.8 + band(noise(.05), 300, 900) * np.exp(-t * 160) * .8


def teletype(x, n, gain):
    """In bursts, like words."""
    keys, s, word = [type_bar() for _ in range(9)], 0, 6
    for k in range(int(n / SR / S16 * 2)):
        word -= 1
        if word < 0: word = int(m.rng.integers(5, 15)); continue
        if m.rng.random() < .85: x.add(pick(keys), k * S16 / 2, gain * m.rng.uniform(.5, 1), .55)


def crowd(n):
    """The audience. Nobody has told them. Wraps."""
    d = n / SR; t = np.arange(n) / SR; x = np.array([band(m.rng.standard_normal(n), 450, 2600) for _ in 'lr']) * (.6 + .4 * np.sin(2 * np.pi * whole(.31, d) * t)) * .12
    hands = [band(noise(.06), 800, 5200) * np.exp(-T(.06) * m.rng.uniform(80, 150)) for _ in range(24)]; y = Track(n)
    for _ in range(int(d * 95)): y.add(pick(hands), m.rng.random() * d, m.rng.uniform(.1, .5), m.rng.uniform(-1, 1))
    return x + y.x


def bulletin():
    low, desk, bows, kettles = (Track(N) for _ in range(4)); t = np.arange(N) / SR; teletype(desk, N, .28)
    low.add(sum(np.sin(2 * np.pi * whole(f, 96) * t) * g for f, g in ((41.2, .7), (41.5, .4), (82.4, .3))), 0, .16)
    pots = {}
    for i, s, c, line, at in lines():
        root = l.low_root(c)
        for k in range(32):
            here, q = s + k * S16 + m.rng.normal(0, .002), k % 16
            # Three, three and two: the news has always been in a hurry.
            if q in (0, 3, 6, 8, 11, 14): bows.add(take(cello, c[(0, 2, 1, 0, 2, 1)[(0, 3, 6, 8, 11, 14).index(q)]] + '4', .16, 3000, 15), here, .4 if q in (0, 6, 8) else .3, -.4)
            elif k % 2 == 0 or line: bows.add(take(cello, c[k % 3] + '3', .12, 1900, 20), here, .2, .4)
            if k % 2 == 0: low.add(take(bass, root, .19, 420 + 30 * at), here, .46 if k % 8 == 0 else .3)
        for q, g in ((0, 1), (1.5, .5), (3, .7), (4, .8)) if i % 2 == 0 else ((0, .9), (3, .5), (6, .5), (6.5, .55), (7, .65), (7.5, .75)):
            note = c[0 if q % 4 == 0 else 2] + '2'; kettles.add(pick(pots.setdefault(note, [kettle(note) for _ in range(3)])), s + q * BEAT, .5 * g, .15)
        for n, p in ((c[0] + '3', -.5), (c[2] + '3', .5)): bows.add(strings(n, HOLD + .5, 120, 1100, .4, .5, 5), s - .1, .16, p)
    return low.x + desk.hall(.8, .2, 200, 7000).x + bows.hall(1.5, .3).x + kettles.hall(1.8, .32, 60, 3000).x


def headlines():
    drums, axes, brass, high = (Track(N) for _ in range(4)); skin = [drum(54, .32, 1.7, 12, .9, 3400) for _ in range(3)]; snare = [np.tanh(band(noise(.32), 250, 7200) * np.exp(-T(.32) * 17) * 1.5 + drum(180, .32, .5, 18, .7)) for _ in range(4)]
    tom = {f: [drum(f, .5, .8, 9) for _ in range(3)] for f in (72, 90, 112)}
    for i, s, c, line, at in lines():
        root = l.low_root(c); half = line == 1 and at < 4
        for k in range(32):
            here, q, hard = s + k * S16 + m.rng.normal(0, .002), k % 16, .87 + .13 * m.rng.random()
            if at in (4, 9) and k >= 24: drums.add(pick(tom[(112, 90, 72)[(k - 24) // 3]]), here, (.44 + .05 * (k - 24)) * hard, .6 - .16 * (k - 24)); continue
            if q in ((0, 6, 10) if half else (0, 3, 6, 8, 11, 14)): drums.add(pick(skin), here, (.8 if q in (0, 8) else .56) * hard)
            if q in ((8,) if half else (4, 12)): drums.add(pick(snare), here, .54 * hard)
            if k % 2 == 0: drums.add(tick(6000 if k % 4 else 4800, 75), here, .13, .4)
            if q in ((0, 6) if half else (0, 2, 3, 5, 6, 8, 10, 11, 13, 14)): axes.add(take(guitar, root, .56 if half else round(S16 * .95, 4), 2 if half else 6 if q in (0, 6, 8, 14) else 15), here, .42 if q in (0, 3, 6, 8, 11, 14) else .3)
        # The fanfare, by people who believe in it.
        if line != 1 or at > 3:
            for q, note, held in fanfare(i, c):
                brass.add(b.horns(h.up('E3', note), held * BEAT * .92, 1.7), s + q * BEAT, .34, -.3)
                high.add(l.harmon([(0, h.up('E4', note)), (held * BEAT, h.up('E4', note))], held * BEAT * .95, .2), s + q * BEAT, .3, .4)
        else: brass.add(l.shout(c, .22), s + 1.5 * BEAT, .3); brass.add(l.shout(c, 1.1, 4), s + 5.5 * BEAT, .3)
        if at % 5 == 0: brass.add(braam(c[0] + '1', 3), s, .36)
    return drums.hall(1, .27, 85, 6500).x + axes.hall(.7, .15).x + brass.hall(1.9, .34).x + high.hall(2, .35).x


def thunder(d=5.):
    t = T(d); roll = np.interp(t, np.arange(0, d + .2, .09), m.rng.random(len(np.arange(0, d + .2, .09))) ** 2)
    return np.array([band(noise(d), 30, 420) * (np.exp(-t * 5) + roll * np.exp(-t * .8)) * 1.3 + band(noise(d), 800, 6000) * np.exp(-t * 16) * .45 for _ in 'lr']) * np.minimum(1, t / .004) * np.minimum(1, (d - t))


def weather():
    """Changeable."""
    wind, keys, drums, choir, map_ = (Track(N) for _ in range(5)); t = np.arange(N) / SR
    for p, r in ((-.8, .11), (.8, .17)): wind.add(band(m.rng.standard_normal(N), 260, 1300) * (.45 + .55 * np.sin(2 * np.pi * whole(r, 96) * t + p)) ** 2, 0, .3, p)
    big, under = [drum(38, 1.6, 2.2, 2.8, 1.3, 1300) for _ in range(3)], {f: [drum(f, .7, 1, 7, .7, 1600) for _ in range(3)] for f in (58, 70, 86)}
    for i, s, c, line, at in lines():
        # Rain on the low keys. It goes up when you look at it.
        for k in range(32):
            n = (0, 1, 2, 3, 4, 5, 4, 2)[k % 8]; note = c[n % 3] + str(2 + n // 3 + (NOTE[c[n % 3]] < NOTE[c[0]]))
            keys.add(take(piano, note, 1.1, 1.1), s + k * S16 + m.rng.normal(0, .004), .3 if k % 8 == 0 else .19, -.5 + n * .2)
            if k % 16 in (0, 6, 10): drums.add(pick(big), s + k * S16, .75 if k % 16 == 0 else .45)
            elif k % 2 == 0: drums.add(pick(under[(58, 70, 86)[k % 3]]), s + k * S16, .3, (-.5, .5)[k // 2 % 2])
        for n, p, g in ((c[0] + '3', -.5, .6), (c[2] + '3', .5, .5), (c[1] + '4', 0, .5)): choir.add(b.choir(n, HOLD + .6, .3 + .5 * (at / 9), .35, .7, 5), s - .1, .22 * g, p)
        for q, note, held in fanfare(i, c): choir.add(b.horns(h.up('E3', note), held * BEAT * .98, .8), s + q * BEAT, .24, .3)
        # And the pleasant little chords they always play under the map.
        for q in (0, 3, 6):
            for n in (c[0] + '4', c[1] + '4', h.up(c[0] + '4', 10)): map_.add(take(l.glass, n, 1.4), s + q * BEAT, .1, .5)
        if at in (0, 3, 6, 8): wind.add(thunder(), s + (0 if at == 0 else 5 * BEAT), .5, (-.5, .6)[i % 2])
    return wind.x + keys.hall(2, .3).x + drums.hall(1.9, .35, 45, 3500).x + choir.hall(2.8, .4).x + map_.hall(2, .3).x


def chew(x, d):
    """The tape sticks, skips and loses its breath, always on the beat, so nobody trips over it."""
    y, step = x.copy(), round(S16 * SR); n = x.shape[-1]
    for bar in range(round(d / BAR)):
        at = round(bar * BAR * SR)
        for beat in m.rng.choice(4, 2, replace=False):
            i, kind = at + beat * 4 * step, m.rng.integers(4); j = min(n, i + 4 * step); size = j - i
            if kind == 0: part = x[:, i:i + step // (1 + int(m.rng.integers(2)))]; y[:, i:j] = np.tile(part, 9)[:, :size]
            elif kind == 1: y[:, i:j] = x[:, i:j][:, ::-1]
            elif kind == 2: y[:, i:j] = np.repeat(x[:, i:j:9], 9, axis=1)[:, :size] * .8
            else: f = 2 ** (-np.linspace(0, 2.5, size)); k = np.minimum(np.cumsum(f).astype(int), size - 1); y[:, i:j] = x[:, i:j][:, k] * np.linspace(1, .3, size)
            edge = min(80, size // 2); y[:, i:i + edge] *= np.linspace(0, 1, edge); y[:, j - edge:j] *= np.linspace(1, 0, edge)
    return y


def static():
    tape, drums, axes, air = (Track(N) for _ in range(4)); t = np.arange(N) / SR; hiss = band(m.rng.standard_normal(N), 1500, 9000)
    gate = np.repeat(np.where(m.rng.random(960) < .22, 1, .12), SR // 10); gate = np.convolve(gate, np.ones(200) / 200, 'same'); air.add(hiss * gate, 0, .12, .2)
    air.add(sum(np.sin(2 * np.pi * whole(f, 96) * t) for f in (41.2, 43.4)) * .5, 0, .3)
    bang, shut = [drum(46, .5, 2.2, 8, 1.4, 3800) for _ in range(3)], [np.tanh(band(noise(.4), 180, 5000) * np.exp(-T(.4) * 13) * 2.4) for _ in range(4)]
    for i, s, c, line, at in lines():
        root = l.low_root(c)
        for q, note, held in fanfare(i, c):
            tape.add(l.shout([h.up('E3', note)[:-1]] * 3, held * BEAT * .95, 2), s + q * BEAT, .2); tape.add(b.horns(h.up('E3', note), held * BEAT * .95, 2), s + q * BEAT, .36)
        for k in range(32):
            if k % 16 in (0, 3, 6, 8, 11, 14): tape.add(take(cello, c[k % 3] + '4', .16, 3000, 15), s + k * S16, .34, -.4)
            here, q = s + k * S16, k % 16
            if q in (0, 7, 10): drums.add(pick(bang), here, .95 if q == 0 else .6)
            if q == 8: drums.add(pick(shut), here, .55)
            if q in (0, 3, 7, 10, 11, 14): axes.add(take(guitar, h.up(root, 6 if q == 14 else 1 if q == 11 else 0), round(S16 * (2.6 if q in (0, 7) else .95), 4), 3 if q in (0, 7) else 14), here, .46)
            if m.rng.random() < .1: d = .05 + .1 * m.rng.random(); u = T(d); drums.add(band(noise(d), 1500, 8000) * (np.sin(2 * np.pi * 60 * u) > 0) * np.exp(-u * 14), here, .5, m.rng.uniform(-.9, .9))  # A live wire.
        if at % 5 == 0: axes.add(braam(c[0] + '1', 4), s, .4)
        for n, p in ((c[2] + '5', -.7), (h.up(c[2] + '5', 1), .7)): air.add(strings(n, HOLD, 700, 3500, 2, .3, 3, .01) * (T(HOLD) / HOLD), s, .1, p)
    return chew(tape.hall(1, .2).x, 96) + drums.hall(1.3, .33, 60, 5500).x + axes.hall(.7, .15).x + air.x


def live():
    """They love him."""
    x, brass = Track(SHORT), Track(SHORT); x.add(crowd(SHORT), 0, .9); d = SHORT / SR
    for bar in range(16):
        c = tones(CHORDS[bar // 2]); s = bar * BAR
        for q in (1, 3): x.add(np.array([h.clap(), h.clap()]), s + q * BEAT, .8); x.add(h.clap(), s + q * BEAT + .012, .4, -.7)
        for k in range(16): x.add(take(cello, c[(0, 1, 2, 1)[k % 4]] + '5', .1, 4200, 22), s + k * S16, .22 if k % 4 else .32, (-.4, .4)[k % 2])
        for q, held in ((0, .2), (.75, .2), (1.5, .5)) if bar % 2 == 0 else ((2.5, .2), (3, .32)): brass.add(l.shout(c, held, 0, 1.4), s + q * BEAT, .32)
    return x.hall(1.3, .25, 200, 7000).x + brass.hall(1.5, .3).x


# Something for everybody at home. Beats and notes, eight bars of it, and then with more smile.
SONG = [(0, 'G4', 1), (1, 'C5', 1), (2, 'E5', 1.5), (3.5, 'D5', .5), (4, 'C5', 1), (5, 'A4', 1), (6, 'G4', 2), (8, 'A4', 1), (9, 'C5', 1), (10, 'F5', 1.5), (11.5, 'E5', .5), (12, 'D5', 3), (16, 'G4', 1), (17, 'C5', 1), (18, 'E5', 1.5), (19.5, 'G5', .5), (20, 'A5', 1), (21, 'G5', 1), (22, 'E5', 2), (24, 'F5', 1), (25, 'D5', 1), (26, 'B4', 1), (27, 'D5', 1), (28, 'C5', 3)]
COMP = 'C Am F G C Am F C'.split()


def whistle(note, d):
    t = T(d); f = hz(note) * (1 - .04 * np.exp(-t * 26)) * (1 + .009 * np.sin(2 * np.pi * 5.6 * t) * np.clip((t - .15) / .2, 0, 1)); return (np.sin(2 * np.pi * np.cumsum(f) / SR) + band(noise(d), hz(note) * .9, hz(note) * 1.3) * .2) * swell(t, .03, .08)


def jingle(n, tag=False):
    x = Track(n); chord = {'C': 'C4 E4 G4', 'Am': 'C4 E4 A4', 'F': 'C4 F4 A4', 'G': 'B3 D4 G4'}
    for half in range(1 if tag else 2):
        at = half * 8 * BAR
        for q, note, held in SONG:
            if tag and q < 24: continue
            s = at + (q - 24 * tag) * BEAT; x.add(whistle(note, held * BEAT * .95), s, .3, .2); x.add(take(a.vibes, note, 1.1), s, .2, -.2)
        for k, name in enumerate(COMP):
            if tag and k < 6: continue
            s = at + (k - 6 * tag) * BAR
            for q in (0, 1, 1.5, 2.5, 3, 3.5):
                for n_, note in enumerate(chord[name].split()): x.add(take(a.nylon, note, .4), s + q * BEAT + n_ * .007, .2, -.4)
            for q, up in ((0, 0), (2, 7)): x.add(take(bass, h.up(name[0] + '2', up), .4, 380), s + q * BEAT, .45)
            for q in (1, 3): x.add(h.clap(), s + q * BEAT, .3, .4)
    return x


def advert():
    x = a.speaker(jingle(SHORT).x, .1); x *= .13 / m.rms(x); low = Track(SHORT); t = np.arange(SHORT) / SR; d = SHORT / SR
    # You are still standing in the street.
    low.add(sum(np.sin(2 * np.pi * whole(f, d) * t) for f in (41.2, 43.6)), 0, .06)
    for k in range(32): low.add(drum(46, .4, .7, 9, .2, 700), k * 2 * BEAT, .22); low.add(drum(43, .4, .6, 10, .2, 700), (k * 2 + .5) * BEAT, .13)
    return x + low.x


def perch():
    """The lights are out and he is up there."""
    x = Track(PERCH); d = PERCH / SR; t = np.arange(PERCH) / SR
    x.add(sum(np.sin(2 * np.pi * whole(f, d) * t) * g for f, g in ((41.2, .7), (43.6, .5), (61.7, .2))), 0, .4)
    gate = np.repeat(np.where(m.rng.random(128) < .15, 1, .1), PERCH // 128); x.add(band(m.rng.standard_normal(PERCH), 1800, 9000) * np.convolve(gate, np.ones(300) / 300, 'same'), 0, .16)
    for f, p in ((988, -.7), (1047, .7)): x.add(band(sum(2 * ((whole(f * k, d) * t + m.rng.random()) % 1) - 1 for k in (.998, 1.002)), 700, 4000) * (.5 + .5 * np.sin(2 * np.pi * whole(8, d) * t)), 0, .07, p)
    for k in range(16): x.add(drum(46, .35, .7, 10, .2, 800), k * 2 * BEAT, .7); x.add(drum(43, .35, .6, 11, .2, 800), (k * 2 + .5) * BEAT, .4)
    for s, p in ((1.7, -.8), (5.2, .7), (6.1, .3), (10.3, -.4)): x.add(a.speaker(np.array([l.shout(tones('Em'), .12)[0]] * 2), .5), s, .12, p)  # A set somewhere, still trying.
    return x.hall(2.4, .4, 60, 6000).x


def head():
    """This just in."""
    x = Track(4 * SR); c = tones('Em'); x.add(drum(36, 2.4, 2.4, 2.2, 1.6, 1800), 0, 1.1); x.add(braam('E1', 3.4), 0, .5)
    for k, half in enumerate((0, 0, 0, 1)): s = k * 1.5 * S16 * 2 if k < 3 else 4.5 * S16 * 2; d = .22 if k < 3 else 1.6; x.add(l.shout([n for n in tones(('Em', 'Em', 'Em', 'F')[k])], d, 0, 1.4), s, .45); x.add(b.horns(h.up('E3', half), d, 1.8), s, .4); x.add(kettle(h.up('E2', half)), s, .7)
    return x.hall(2, .35, 50, 5500).x


def back():
    """And we are back."""
    x = Track(3 * SR); t = T(.5); x.add(band(noise(.5), 500, 7000) * (t / .5) ** 2, 0, .5); s = .1  # The set goes off with a pop.
    x.add(drum(40, 1.6, 2.2, 3.4, 1.6, 2400), s, 1.1); x.add(guitar('E2', 1.2, 2), s, .4); x.add(l.shout(tones('Em'), 1, 5, 1.4), s, .5); x.add(b.horns('E3', .9, 1.8), s, .4); x.add(kettle('E2'), s, .7)
    return x.hall(1.7, .32, 50, 5500).x


def bed(d, clean=True):
    """The programme as it was: bright, brisk and sure of itself."""
    x = Track(round((d + 3) * SR)); teletype(x, round(d * SR), .3)
    for i in range(int(np.ceil(d / HOLD))):
        c = tones(('Em', 'C', 'Am', 'B')[i % 4]); s = i * HOLD
        for k in range(32):
            if s + k * S16 >= d: break
            if k % 16 in (0, 3, 6, 8, 11, 14): x.add(take(cello, c[k % 3] + '4', .16, 3400, 14), s + k * S16, .4, -.4)
            if k % 2 == 0: x.add(take(bass, c[0] + '2', .19, 520), s + k * S16, .4)
            if k % 4 == 0: x.add(tick(6500, 60), s + k * S16, .2, .4)
        for q, note, held in fanfare(i, c):
            if s + q * BEAT < d: x.add(l.shout([h.up('E3', note)[:-1], h.up('E3', note)[:-1], h.up('E3', note + 7)[:-1]], held * BEAT * .9, 0, 1.2), s + q * BEAT, .24); x.add(b.horns(h.up('E3', note), held * BEAT * .9, 1.4), s + q * BEAT, .3); x.add(kettle(h.up('E2', note if note < 8 else note - 12), .8), s + q * BEAT, .4)
    return x


def sting():
    """Under the broadcast on the big screen, which breaks off in the middle of it."""
    x = bed(5).hall(1.1, .22).x[:, :5 * SR]; x *= .3 / m.rms(x); x[:, -160:] *= np.linspace(1, 0, 160); return x


def card():
    """Please stand by."""
    t = T(1.2); x = sum(np.sign(np.sin(2 * np.pi * f * t + 6 * np.sin(2 * np.pi * 3 * t) * .05)) for f in (311, 370)) * .5; x = band(x, 200, 2400) + band(noise(1.2), 1200, 7000) * (.12 + .9 * np.exp(-t * 18))
    x = x * np.minimum(1, t / .004) * np.clip((1.2 - t) / .02, 0, 1); return np.array([x, x])


def scene():
    """He reads the news. Then he sees you."""
    n = 13 * SR; x = Track(n); desk = a.speaker(bed(STOPS).x[:, :round(STOPS * SR)], .15); desk[:, -90:] *= np.linspace(1, 0, 90); x.add(desk * .16 / m.rms(desk), 0, 1.3)
    x.add(drum(44, 1.2, 1.4, 5, .5, 900), STOPS, .6)  # He stops, and so does the music.
    d = GLASS - LOOKS
    for note, p in (('B5', -.6), ('C6', .6)): x.add(strings(note, d, 600, 4500, d * .8, .05, 4, .008) * (T(d) / d) ** .7, LOOKS, .3, p)
    x.add(l.harmon([(0, 'E4'), (.35, 'E4'), (.45, 'B4'), (.7, 'B4')], .75, .3), LOOKS + .05, .3, .3)
    for k in range(4): x.add(kettle('E2', .8), STANDS + .06 + k * .3, .35 + .13 * k)
    t = T(GLASS - STANDS); x.add(band(noise(len(t) / SR), 200, 3000) * (t / t[-1]) ** 2.5, STANDS, .5)
    glass_ = T(1.4); x.add(band(noise(1.4), 2500, 9500) * np.exp(-glass_ * 4) * (m.rng.random(len(glass_)) < .3), GLASS, .5, .2); x.add(drum(40, 1.5, 2.4, 4, 1.8, 2600), GLASS, 1); x.add(guitar('F1', .7, 2.5), GLASS, .4)
    x.add(drum(32, 2.6, 2.6, 2.2, 1.8, 1900), LANDS, 1.25); x.add(braam('E1', 3), LANDS, .6); x.add(guitar('E1', .7, 2.5), LANDS, .4)
    for k in range(6):  # One cable after another.
        s = CABLES + k * .15; u = T(.4); x.add(band(noise(.4), 900, 5000) * np.exp(-u * 13) * np.minimum(1, u / .02), s, .45, (-.8, .8)[k % 2]); x.add(take(cello, h.up('E3', k * 3), .3, 3600, 7), s, .6, (.5, -.5)[k % 2]); x.add(drum(60 + 6 * k, .5, 1.2, 8, .9), s, .5)
    d = STARTS - SCREAM; t = T(d); w = np.cumsum(hz('E4') * (1 + .5 * np.minimum(1, t / .25) + .03 * np.sin(2 * np.pi * 23 * t))) / SR
    x.add(band(np.tanh(2 * (2 * (w % 1) - 1) + noise(d) * .6), 500, 4500) * swell(t, .08, .25), SCREAM, .3); x.add(l.shout(tones('Em'), d, 0, 1.5), SCREAM, .4); x.add(l.shout(tones('F'), d, 0, 1.2), SCREAM, .22); x.add(guitar('E1', d, 1), SCREAM, .4); x.add(drum(36, 2, 2.4, 3, 1.6, 2000), SCREAM, .9)
    for k in range(6): x.add(drum((112, 100, 90, 80, 72, 64)[k], .5, .9, 8), STARTS - (6 - k) * S16, .42 + .06 * k, .6 - .24 * k)
    return x.hall(1.7, .3, 60, 5500).x


def end():
    """The music for the end of the programme. It does not get there."""
    n = 18 * SR; x = Track(n); x.add(drum(34, 2.2, 2.4, 2.6, 1.6, 1700), 0, 1); x.add(braam('E1', 2.4), 0, .5); x.add(chew(l.shout(tones('Em'), 1.6, 12, 1.4), 1.6), 0, .5)
    # A piano and a little warmth, as after a long evening together.
    calm = Track(n); d = BURSTS - TIE
    for k, name in enumerate('G D Em C G D'.split()):
        s = TIE + k * (BURSTS - TIE) / 5.4; c = tones(name)
        for j, note in enumerate((c[0] + '3', c[1] + '4', c[2] + '4')): calm.add(piano(note, 2.4), s + j * .02, .42, -.2)
        calm.add(strings(c[0] + '3', 1.4, 100, 900, .3, .4), s, .3, .3); calm.add(strings(c[2] + '4', 1.4, 100, 1400, .3, .4), s, .24, -.3)
    for s, note, held in ((0, 'B4', .5), (.55, 'D5', .5), (1.1, 'G5', .9), (2.05, 'Gb5', .35), (2.45, 'E5', .35), (2.85, 'D5', .4), (3.3, 'G5', .6)): calm.add(piano(note, 2.2), SIGNS + (s - 1.4) * .8, .5, .2)
    calm.add(strings('G4', TIE - RISES + .6, 120, 1500, .5, .4), RISES, .3)  # The lights find him.
    y = calm.hall(1.4, .3).x; i = round(BURSTS * SR); y[:, i:] = 0; y[:, i - 60:i] *= np.linspace(1, 0, 60); x.add(y, 0, 1.2)
    # Mid-word.
    t = T(.9); x.add(np.sin(2 * np.pi * np.cumsum(40 + 160 * np.exp(-t * 14)) / SR) * np.exp(-t * 5), BURSTS, 1.1); x.add(band(noise(.9), 150, 2600) * np.exp(-t * 8), BURSTS, 1, .2)
    for k in range(9): x.add(l.plop(), BURSTS + .1 + m.rng.exponential(.35), .5, m.rng.uniform(-.7, .7))
    t = T(DOWN - BURSTS); x.add(np.sin(2 * np.pi * 3150 * t) * swell(t, .02, .8), BURSTS + .02, .045)  # Ears, ringing.
    x.add(drum(38, 1.8, 1.8, 3.4, 1.2, 1200), DOWN, .9)
    # The last two bars of the advertisement, out of a set that nobody will turn off, and slower than they should be.
    tag = a.speaker(jingle(round(4.2 * SR), True).x, .35); speed = np.interp(np.arange(round(5.6 * SR)) / SR, (0, 1.5, 4.4, 5.6), (1, .92, .55, .2)); tag = a.warp(tag, speed); x.add(tag * .2 / m.rms(tag) * np.clip((5.6 - np.arange(tag.shape[-1]) / SR) / .8, 0, 1), CARD, .8)
    x.add(strings('E2', 7.5, 40, 420, 1.5, 3.5), CARD + 1, .34, -.2); x.add(strings('B2', 7.5, 40, 500, 2, 3.5), CARD + 1, .24, .2); x.add(l.harmon([(0, 'E5'), (1, 'E5'), (1.2, 'B4'), (2.4, 'B4')], 2.6), CARD + 5.4, .16, -.4)
    return x.hall(2.2, .33, 50, 5000).x


# Seconds of the entrance and of the death, which is counted from the moment his health is gone. They must be those of ANCHOR_SCENE and ANCHOR_DEATH in src/data/anchor.ts.
STOPS, LOOKS, STANDS, GLASS, LANDS, CABLES, SCREAM, STARTS = 2., 2.7, 3.7, 5.15, 5.75, 6.6, 8.4, 10.
RISES, TIE, SIGNS, BURSTS, CARD, DOWN = 1.4, 2.1, 3.4, 5.6, 6.1, 7.7
LOOPS = {'anchor-bulletin': bulletin, 'anchor-headlines': headlines, 'anchor-weather': weather, 'anchor-static': static, 'anchor-live': live, 'anchor-advert': advert, 'anchor-perch': perch}
PARTS = {**LOOPS, 'anchor-head': head, 'anchor-back': back, 'anchor-scene': scene, 'anchor-end': end, 'anchor-sting': sting, 'anchor-card': card}


def compose(name, folder):
    m.rng = np.random.default_rng(list(PARTS).index(name) + 171)
    x = PARTS[name]()
    m.save(name, m.finish(x) if name in LOOPS else b.finish_once(x) if name not in ('anchor-sting', 'anchor-card') else np.tanh(x * 1.6) * .8, folder, m.WRAP if name in LOOPS else 0)


if __name__ == '__main__':
    if '--' in sys.argv:
        folder, *names = sys.argv[sys.argv.index('--') + 1:]
        m.pack(folder, *(names or PARTS))
    else:
        from multiprocessing import Pool
        with Pool(5) as pool: pool.starmap(compose, [(name, sys.argv[1]) for name in sys.argv[2:] or PARTS])
