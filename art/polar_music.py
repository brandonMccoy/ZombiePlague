"""Composes the music of the polar bear in src/assets/sounds/music. Like music.py, whose instruments it plays, it is all sums and belongs to nobody else.

    python art/polar_music.py "scratch folder" [part...]                       composes the parts (needs numpy)
    blender --background --python art/polar_music.py -- "scratch folder" [part...]   packs them into the game as ogg

C sharp minor, slow and in twelve. The bear is called Snowflake, and his theme is the lullaby that the zoo played at his window, blown by the
lowest brass there is. polar-hunt is solid ice: great drums, bowed iron and that lullaby. polar-under is what is left while he glides below.
polar-broken is the floor in slabs, with guitars and leaps, polar-rage the end of his patience, and polar-heart the thing that beats in his bare
ribs, with the lullaby on glass. polar-burst is him coming up, polar-train the train on its way and polar-head its arrival, and its whistle is heard wherever he is hurt badly.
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
import rescue_music as r
from music import NOTE, SR, T, Track, band, bass, bowed_metal, braam, cello, drum, guitar, hz, noise, strings, swell, take, tick, tones

m.CHORD.setdefault('Dbm', 'Db E Ab')
# Twelve eighths of a quarter of a second in a bar, a chord to a bar, and four verses of eight.
E8, BAR = .25, 3.
N, SHORT = 96 * SR, 12 * SR
CHORDS = 'Dbm Dbm A Ab Dbm D Gbm Ab  Dbm E B A Gbm Dbm D Ab  A E Gbm Dbm A D Ab Ab  Dbm D Dbm Bm Gbm A D Ab'.split()
# Eighths of four bars, half steps above C sharp, eighths held.
LULLABY = [(0, 0, 6), (6, 3, 4), (10, 2, 2), (12, 7, 9), (21, 5, 3), (24, 8, 6), (30, 7, 3), (33, 3, 3), (36, 2, 12)]


def pick(takes): return takes[m.rng.integers(len(takes))]
def whole(f, d): return round(f * d) / d
def low_root(c): return c[0] + ('1' if NOTE[c[0]] > 4 else '2')


def lines():
    for i, name in enumerate(CHORDS): yield i, i * BAR, tones(name), i // 8, i % 8


def lullaby(i, c):
    """What the tune does in this bar. The long notes give way to the chord."""
    for e, half, held in LULLABY:
        if e // 12 == i % 4: yield e % 12, l.on_chord(h.up('Db4', half), c) if held > 2 or e % 12 == 0 else h.up('Db4', half), held


def crack(d=.5, low=140, high=5200):
    """A lake at night: the high end of a crack arrives first, and the low end is still on its way."""
    t = T(d); f = low + (high - low) * np.exp(-t * 26); return (np.sin(2 * np.pi * np.cumsum(f) / SR) * .8 + band(noise(d), 900, 8000) * np.exp(-t * 40)) * np.exp(-t * 9) * np.minimum(1, t / .001)


def creep(d, many):
    """Many little ones, and then more."""
    x = np.zeros(len(T(d)))
    for s in np.sort(d * m.rng.random(many) ** .6):
        a = int(s * SR); y = crack(.16, 500, m.rng.uniform(3500, 8000)) * m.rng.uniform(.2, 1); y = y[:len(x) - a]; x[a:a + len(y)] += y
    return x


def whistle(d, top=1., fall=2):
    """Three pipes and a boiler with nobody at the valve."""
    t = T(d); bend = 1 - .1 * np.exp(-t * 7) - (1 - 2 ** (-fall / 12)) * np.clip((t - d + .5) / .5, 0, 1) ** 2; x = band(noise(d), 900, 6500) * .5
    for note, g in (('Db4', .8), ('E4', 1), ('G4', 1), ('Bb4', .8), ('Db5', .5)):
        w = 2 * np.pi * np.cumsum(hz(note) * top * bend * (1 + .004 * np.sin(2 * np.pi * 6.2 * t))) / SR; x += g * (np.sin(w) + .4 * np.sin(2 * w) + .18 * np.sin(3 * w))
    return np.tanh(x * .5) * swell(t, .06, .3)


def fall(d=2.2): return drum(31, d, 2.6, 2.3, 2, 2200)


def hunt():
    low, drums, bows, brass, ice = (Track(N) for _ in range(5)); step = [b.tread(38) for _ in range(3)]; tom = {f: [drum(f, .7, .8, 7) for _ in range(3)] for f in (62, 80, 100)}; t = np.arange(N) / SR
    low.add(sum(np.sin(2 * np.pi * whole(f, 96) * t) * g for f, g in ((34.65, .7), (34.9, .5), (69.3, .4))) * (.75 + .25 * np.sin(2 * np.pi * whole(.07, 96) * t)), 0, .22)
    for i, s, c, verse, at in lines():
        # He walks on four legs: left, right, and a while nothing.
        for e, g in ((0, 1.1), (1, .8), (6, .95), (7, .7)): drums.add(pick(step), s + e * E8 + m.rng.normal(0, .006), g, -.1)
        for e in range(12):
            here = s + e * E8 + m.rng.normal(0, .004)
            if e in (3, 4, 9, 10, 11) or (at in (3, 7) and e > 5): drums.add(pick(tom[(100, 80, 62)[e % 3]]), here, .42 + (.03 * e if at in (3, 7) else 0), (-.5, 0, .5)[e % 3])
            bows.add(take(cello, (c[0], c[2], c[1])[e % 3] + ('3' if e % 6 else '2'), .2, 2100 + 160 * at, 14), here, .36 if e % 3 == 0 else .25, (-.3, .3)[e % 2])
            if verse % 2 and e % 3 == 2: bows.add(take(cello, h.up(c[2] + '4', 0 if e < 6 else 1), .13, 3200, 18), here, .2, .5)
        low.add(take(bass, low_root(c), 1.3, 300), s, .6); low.add(take(bass, low_root(c), 1.1, 260), s + 6 * E8, .5)
        for e, note, held in lullaby(i, c):
            d = held * E8 * .97; brass.add(b.horns(h.up(note, -24), d, 1.8), s + e * E8, .5, -.2); brass.add(b.horns(h.up(note, -12), d, 1.2), s + e * E8, .26, .35)
        if verse > 1:
            for n, p in ((c[0] + '3', -.4), (c[2] + '3', .4)): brass.add(b.choir(n, BAR + .4, .2, .5, .7), s, .2, p)
        ice.add(bowed_metal(hz(c[2] + '3') * (1.03 if at % 3 == 2 else 1), 4.2), s - .6, .075, (-.7, .7)[i % 2])
        if at in (2, 5): ice.add(crack(.7, 90), s + 5 * E8, .4, (.8, -.8)[i % 2])
        if at == 0: brass.add(braam(low_root(c), 3.4), s, .4)
        if at == 7 and verse % 2: ice.add(whistle(2.1), s + .5, .07, .8)  # Far away, on its rounds.
    return low.x + drums.hall(2.4, .36, 40, 4500).x + bows.hall(1.4, .28).x + brass.hall(2.8, .4, 60, 4500).x + ice.hall(4.5, .7, 140, 7000).x


def under():
    """Something white and very long goes by beneath your feet. Twelve seconds."""
    low, ice = Track(SHORT), Track(SHORT); t = np.arange(SHORT) / SR
    low.add(sum(np.sin(2 * np.pi * whole(f, 12) * t) for f in (34.65, 36.7)) * (.7 + .3 * np.sin(2 * np.pi * t / 6)), 0, .32)
    for k in range(8): low.add(drum(40, .7, .7, 7, .2, 500), k * 1.5, .8); low.add(drum(37, .6, .6, 8, .15, 450), k * 1.5 + .25, .55)
    for note, p in (('Ab5', -.7), ('A5', .7)): ice.add(band(m.saw(whole(hz(note), 12), t, 1), 500, 4200) * (.5 + .5 * np.sin(2 * np.pi * 8 * t)), 0, .055, p)
    for s, f in ((0, 92), (4.2, 98), (8.1, 87)): ice.add(bowed_metal(f, 5), s, .17, (-.5, .5)[int(s) % 2])
    for s, g, p in ((1.1, .3, -.8), (3.4, .22, .7), (5.9, .35, .2), (7.4, .2, -.4), (10.3, .3, .8)): ice.add(crack(.9, 70, 3600), s, g, p)
    return low.x + ice.hall(5, .8, 120, 6000).x


def kit(): return [drum(50, .36, 1.7, 12, 1, 3400) for _ in range(3)], [np.tanh(band(noise(.4), 200, 6500) * np.exp(-T(.4) * 14) * 1.6 + drum(160, .4, .5, 16, .7)) for _ in range(4)]


def broken():
    """There is no floor any more, only the next piece of it."""
    drums, axes, bows, brass, ice = (Track(N) for _ in range(5)); kick, snare = kit(); tom = {f: [drum(f, .6, .9, 8) for _ in range(3)] for f in (64, 84, 108)}; step = b.tread(36)
    for i, s, c, verse, at in lines():
        root = low_root(c); riff = {0: 0, 2: 0, 3: 7, 5: 6, 6: 0, 8: 0, 9: 3, 10: 1} if verse % 2 == 0 else {0: 0, 1: 0, 3: 0, 5: 8, 6: 7, 8: 0, 9: 6, 11: 1}; order = [*riff, 12]
        for e in range(12):
            here = s + e * E8 + m.rng.normal(0, .003); late = at in (3, 7) and e > 5
            if late: drums.add(pick(tom[(108, 84, 64)[(e - 6) // 2]]), here, .55 + .04 * e, .5 - .17 * (e - 6)); drums.add(pick(tom[(108, 84, 64)[(e - 6) // 2]]), here + E8 / 2, .4, .5 - .17 * (e - 6))
            else:
                if e in (0, 2, 5, 6, 8, 11): drums.add(pick(kick), here, .85 if e % 6 == 0 else .6)
                if e in (3, 9): drums.add(pick(snare), here, .62)
            drums.add(tick(5200, 62), here, .15 if e % 3 == 0 else .08, .4)
            if e in riff: axes.add(take(guitar, h.up(root, riff[e]), round((order[order.index(e) + 1] - e) * E8 * .96, 4), 3 if riff[e] or e % 6 == 0 else 10), here, .42 if e % 6 == 0 else .35)
            # Up, up, up, and hope that it holds.
            n = (c * 3)[(e % 6)]; bows.add(take(cello, n + str(3 + (e % 6) // 3 + (NOTE[n] < NOTE[c[0]])), .22, 3400, 15), here, .3, -.5 + .2 * (e % 6))
        drums.add(step, s, .8)
        for e, note, held in lullaby(i, c):
            d = held * E8 * .96; brass.add(b.horns(h.up(note, -12), d, 1.9), s + e * E8, .42, -.25); brass.add(strings(h.up(note, 12), d, 500, 5000, .08, .1, 6), s + e * E8, .16, .3)
        if at % 4 == 3: ice.add(whistle(1.1, 1, 3), s + 1.5, .17, .6)
        if at % 2: ice.add(crack(.8, 80), s + 3 * E8, .42, (-.7, .7)[i // 2 % 2])
        if at % 4 == 0: brass.add(braam(root, 3.2), s, .42)
    return drums.hall(1.3, .28, 45, 5500).x + axes.hall(.7, .14).x + bows.hall(1.5, .3).x + brass.hall(2.2, .34, 70, 5000).x + ice.hall(3.2, .5, 120, 7000).x


def rage():
    drums, axes, brass, ice = (Track(N) for _ in range(4)); kick, snare = kit(); tom = {f: [drum(f, .5, .9, 9) for _ in range(3)] for f in (60, 78, 98)}; step = fall(1.8)
    for i, s, c, verse, at in lines():
        root = low_root(c); half_time = verse == 2 and at < 4
        for q in range(24):
            here, e = s + q * E8 / 2 + m.rng.normal(0, .0018), q / 2
            if half_time:
                if q in (0, 3, 6): drums.add(pick(kick), here, .9)
                if q == 12: drums.add(pick(snare), here, .85)
            else:
                if q % 6 not in (2, 3) or q % 12 == 3: drums.add(pick(kick), here, .85 if q % 6 == 0 else .5)
                if q % 6 == 3: drums.add(pick(snare), here, .6)
            if q % 3 == 2: drums.add(pick(tom[(98, 78, 60)[q // 3 % 3]]), here, .4, (.5, 0, -.5)[q // 3 % 3])
            if q % 2 == 0:
                bite = {10: 6, 11: 1}.get(int(e), 3 if e == 5 else 0)
                if not half_time: axes.add(take(guitar, h.up(root, bite), .12, 6 if e % 3 == 0 or bite else 15), here, .45 if e % 3 == 0 else .36); axes.add(take(guitar, root, .11, 16), here + E8 / 2, .3)
                elif e in (0, 6, 9): axes.add(take(guitar, h.up(root, {9: 1}.get(e, 0)), 1.4 if e == 0 else .7, 2), here, .48)
            brass.add(take(cello, h.up((c[2], c[1], c[0])[q % 3] + '5', q // 12 % 2), .1, 4200, 20), here, .19, (-.5, .5)[q % 2])
        drums.add(step, s, 1 if at % 2 == 0 else .6)
        for e, note, held in lullaby(i, c):
            d = held * E8 * .96; brass.add(b.choir(note, d + .1, .9, .04, .12), s + e * E8, .34, -.3); brass.add(b.choir(h.up(note, -12), d + .1, .7, .04, .12), s + e * E8, .3, .3); brass.add(b.horns(h.up(note, -24), d, 2.1), s + e * E8, .42)
        if at % 4 == 0: brass.add(braam(root, 3.4), s, .45)
        if at % 4 == 3: brass.add(l.shout(c, .9, 8, 1.4), s + 9 * E8, .3); ice.add(whistle(1.4, 2 ** (1 / 12), 4), s + 1.5, .15, -.5)
        if at % 2: ice.add(crack(.7, 80, 7000), s + 6 * E8, .4, (.7, -.7)[i // 2 % 2])
    return drums.hall(1.2, .27, 40, 5500).x + axes.hall(.7, .14).x + brass.hall(2, .34, 70, 5200).x + ice.hall(2.8, .5, 120, 7000).x


def heart():
    """It should have stopped years ago."""
    low, high = Track(N), Track(N); beat = [drum(47, .8, .9, 6.5, .35, 900) for _ in range(3)]; after = [drum(41, .7, .8, 7, .25, 800) for _ in range(3)]
    for i, s, c, verse, at in lines():
        for k in range(4): low.add(pick(beat), s + k * 3 * E8, 1.1); low.add(pick(after), s + k * 3 * E8 + E8, .8)
        for e, note, held in lullaby(i, c): high.add(l.glass(h.up(note, 12), 2.6), s + e * E8, .34, .2); high.add(l.comb(h.up(note, 24), 1.4), s + e * E8, .1, -.3)
        high.add(strings(c[2] + '5', BAR + 1, 500, 3200, .8, .9, 4), s - .4, .07, -.5)
    return low.hall(1.4, .25, 35, 1500).x + high.hall(4.5, .6, 200, 7000).x


def train():
    """Five seconds away, and nobody at the brake. After those it only gets worse."""
    n = SHORT; near, far = Track(n), Track(n); t = np.arange(n) / SR; loud = np.clip(.25 + .75 * t / 4.5, 0, 1)
    low = sum(np.sin(2 * np.pi * whole(f, 12) * t) for f in (34.65, 49, 69.3)) + band(m.rng.standard_normal(n), 40, 260) * .9; near.add(np.tanh(low * loud) * np.clip((12 - t) / .05, 0, 1), 0, .4)
    for q in range(96):
        s, up = q * E8 / 2, min(1., .25 + .75 * q / 36); y = band(noise(.12), 300, 3800) * np.exp(-T(.12) * (22 if q % 4 == 0 else 38)); near.add(np.tanh(y * 1.6), s, up * (.6 if q % 4 == 0 else .32), .8 - 1.1 * up)
        if q % 4 in (0, 1): near.add(drum(50, .3, 1.2, 14, .6, 1500), s, up * (.95 if q % 4 == 0 else .6))
        near.add(take(cello, h.up(('Db3', 'D3', 'E3', 'G3')[min(3, q // 12)], 12 * (q % 2)), .11, 3600, 19), s, .34 * up, (-.4, .4)[q % 2])
    for s, d, g in ((.1, 1.1, .16), (1.7, .5, .22), (2.4, 1.9, .36), (4.6, 1.2, .5), (6.4, 2, .5), (9, 2.6, .5)): far.add(whistle(d, 1 + .012 * min(s, 5), 1), s, g, .8 - .16 * min(s, 5))
    return near.hall(1.2, .25, 40, 5500).x + far.hall(3, .5, 200, 6500).x


def burst():
    x = Track(4 * SR); x.add(fall(), 0, 1.3); x.add(crack(1.2, 45, 7000), 0, 1.1, -.2); x.add(creep(1.4, 50)[::-1], .1, .5, .3); x.add(braam('Db2', 2.4), 0, .5); x.add(b.bellow(58, 1.6), .03, .7)
    return x.hall(2, .34, 40, 6500).x


def head():
    """The night train to the penguins, calling at the bear."""
    x = Track(6 * SR); x.add(fall(), 0, 1.2); x.add(whistle(2.4, 1, 7), 0, .55, .2); x.add(whistle(2.2, 2 ** (-1 / 12), 7), .05, .35, -.4); x.add(braam('Db1', 3.6), 0, .5); x.add(b.choir('Ab3', 2.6, .9, .05, 1.4), 0, .4); x.add(crack(1.3, 40, 6500), .35, .9, -.5)
    for k in range(7): x.add(drum(44, .5, 1.1, 9), .5 + k * .16 + .012 * k * k, .8 * .86 ** k)
    x.add(creep(2, 60), 1.2, .5, .4); return x.hall(2.6, .4, 40, 6000).x


def scene():
    """You think that this is about the lion."""
    n = round(17 * SR); x, wet = Track(n), Track(n)
    # His own piece from the level: skins, and the half step.
    for s in (0, .29, 1.14, 1.43): x.add(l.skin(50), s, .7)
    x.add(l.growl(2, 50), .1, .5, -.4); wet.add(bowed_metal(69.3, 4), 0, .12)
    x.add(l.growl(1.6, 88), ROARS, 1); x.add(l.shout(tones('Gbm'), .9, 5, 1.3), ROARS, .35); x.add(fall(), ROARS, .7)
    for k in range(11): x.add(l.skin(60 + 4 * k, .5), LEAPS - 1.1 + k * .1, .3 + .05 * k, -.5 + .1 * k)
    x.add(strings('Gb5', PAW - LEAPS, 600, 6000, .3, .02, 5, .01), LEAPS, .3)
    # And now you know.
    x.add(fall(), PAW, 1.5); x.add(crack(.68, 45, 7500), PAW, 1.2); x.add(b.choir('Db3', SLAMS - PAW, .8, .02, .1), PAW, .4)
    x.add(fall(), SLAMS, 1.4); x.add(b.horns('Db2', .7, 2), SLAMS, .5); x.add(b.horns('D2', .7, 2), SLAMS, .4)
    x.add(drum(60, .3, 2, 14, 2.4, 4000), BITES, 1.2); x.add(braam('Db1', DRAGGED - BITES + .3), BITES, .45)
    d = SILENT - DRAGGED; t = T(d); w = np.cumsum(140 * 2 ** (-t / d * 2.5)) / SR; x.add(np.tanh(band(2 * (w % 1) - 1, 30, 900) * 2) * swell(t, .02, .1), DRAGGED, .7)
    early = x.hall(1.4, .25, 45, 6000).x + wet.hall(2.5, .5).x; t = np.arange(n) / SR; early *= np.where(t < SILENT, np.clip((SILENT - t) / .06, 0, 1), 0)
    # Quiet. That is not kindness.
    y = Track(n); y.add(creep(STARTS - CRACKS - 1.4, 90), CRACKS, .5, .4); s, gap = CRACKS, .42
    while s < BURSTS - .05: y.add(drum(42, .6, .9, 8, .5, 900), s, .35 + .75 * (s - CRACKS) / (BURSTS - CRACKS)); s += gap; gap = max(.125, gap * .93)
    y.add(strings('Db3', BURSTS - CRACKS, 90, 2400, 2.4, .03, 7, .01), CRACKS, .3); y.add(strings('D5', BURSTS - RUN, 500, 6000, .9, .02, 5, .01), RUN, .24, .4); y.add(b.horns('Db2', .45, 1.6), RUN, .5); y.add(b.horns('D2', .45, 1.8), RUN + .5, .5)
    y.add(fall(), BURSTS, 1.6); y.add(crack(1.4, 40, 7500), BURSTS, 1.2); y.add(braam('Db1', 3), BURSTS, .6); y.add(b.choir('Db4', 1.3, 1, .03, .3), BURSTS, .45); y.add(b.choir('Ab3', 1.3, 1, .03, .3), BURSTS, .4); y.add(b.bellow(55, 1.3), BURSTS + .05, .8)
    for k in range(5): y.add(drum((108, 96, 84, 72, 62)[k], .5, .9, 8), STARTS - (5 - k) * E8 / 2, .6 + .08 * k, .6 - .3 * k)
    late = y.hall(1.8, .32, 40, 6000).x * np.where(t < CRACKS, 0, 1); return early + late


def end():
    """He goes down like a building, and he takes one with him."""
    n = 16 * SR; x = Track(n); x.add(fall(), 0, 1.2); x.add(braam('Db1', 2.4), 0, .5); x.add(whistle(1.6, 1, 9), 0, .2)
    # The lullaby on three legs.
    for s, half, d in ((.35, 0, .6), (1.05, 3, .5), (1.65, 2, .35), (2.05, 7, .6)): x.add(b.horns(h.up('Db3', half), d, 1.3), s, .4, -.2); x.add(b.tread(40), s, .7)
    x.add(b.choir('Ab3', TOPPLES - REARS, 1, 1.3, .06), REARS, .5, -.3); x.add(b.choir('D4', TOPPLES - REARS, 1, 1.3, .06), REARS, .45, .3); x.add(strings('Db5', TOPPLES - REARS, 500, 6000, 1.4, .03, 6, .01), REARS, .25)
    s = REARS
    while s < TOPPLES - .04: x.add(drum(58, .3, .8, 12), s, .2 + .5 * (s - REARS) / (TOPPLES - REARS)); s += .085
    x.add(fall(2.6), TOPPLES, 1.7); x.add(crack(1.5, 40, 6000), TOPPLES, 1); x.add(b.horns('Db2', 2, 1.7), TOPPLES, .5); x.add(b.horns('Ab2', 1.8, 1.3), TOPPLES, .3)
    g = Track(n)
    for q, half in ((0, 0), (.62, 3), (1.05, 2), (1.35, 7)): g.add(l.glass(h.up('Db5', half), 2.4), LIES + q, .32)
    g.add(creep(BREAKS - LIES, 70), LIES, .3, .5); g.add(strings('D6', BREAKS - LIES, 700, 6000, BREAKS - LIES - .1, .03, 4, .008), LIES, .12, -.4)
    # The whole aquarium.
    x.add(fall(2.6), BREAKS, 1.8); x.add(crack(1.6, 40, 8000), BREAKS, 1.3); x.add(braam('Db1', 3.6), BREAKS, .6); d = OVER - BREAKS; t = T(d + 2)
    for p in (-.6, .6): x.add(band(noise(d + 2), 60, 2600) * np.minimum(1, t / .15) * np.clip((d + 2 - t) / 2.2, 0, 1) * (.8 + .2 * np.sin(2 * np.pi * (.9 + p * .3) * t)), BREAKS, .24, p)
    for k in range(int(d / E8)):
        s, c = BREAKS + k * E8, tones(('Dbm', 'A', 'D', 'Ab')[min(3, k // 4)]); x.add(drum((58, 84, 72)[k % 3], .6, .9, 8), s, .85 if k % 3 == 0 else .5, (-.4, 0, .4)[k % 3])
        for q in range(2): x.add(take(cello, c[(k * 2 + q) % 3] + '4', .13, 3800, 18), s + q * E8 / 2, .32, (-.5, .5)[q])
    for q, half, d in ((0, 0, 1.4), (1.5, 8, 1), (2.6, 7, .9)): x.add(b.choir(h.up('Db4', half), d, .9, .06, .3), BREAKS + q, .45); x.add(b.horns(h.up('Db3', half), d, 1.8), BREAKS + q, .4)
    x.add(fall(), OVER, .9); x.add(b.choir('Db3', 3, .2, .1, 2.6), OVER, .3)
    t = np.arange(n) / SR; return (x.hall(2.2, .35, 40, 5500).x + g.hall(4, .6, 200, 7000).x) * np.clip((16 - t) / 2, 0, 1)


# Seconds of the entrance and of the death. They must be those of BEAR_SCENE and BEAR_DEATH in src/data/polar.ts.
ROARS, LEAPS, PAW, SLAMS, BITES, DRAGGED, SILENT, CRACKS, RUN, BURSTS, STARTS = 2.2, 4., 4.5, 5.2, 6., 7., 7.4, 10.2, 12., 13., 14.2
REARS, TOPPLES, LIES, BREAKS, OVER = 2.6, 4.2, 6.4, 8.6, 12.
LOOPS = {'polar-hunt': hunt, 'polar-under': under, 'polar-train': train, 'polar-broken': broken, 'polar-rage': rage, 'polar-heart': heart}
PARTS = {**LOOPS, 'polar-burst': burst, 'polar-head': head, 'polar-scene': scene, 'polar-end': end}


def compose(name, folder):
    m.rng = np.random.default_rng(list(PARTS).index(name) + 271)
    x = PARTS[name]()
    m.save(name, m.finish(x) if name in LOOPS else r.finish(x) if name in ('polar-scene', 'polar-end') else b.finish_once(x), folder, m.WRAP if name in LOOPS else 0)


if __name__ == '__main__':
    if '--' in sys.argv:
        folder, *names = sys.argv[sys.argv.index('--') + 1:]
        m.pack(folder, *(names or PARTS))
    else:
        from multiprocessing import Pool
        with Pool(5) as pool: pool.starmap(compose, [(name, sys.argv[1]) for name in sys.argv[2:] or PARTS])
