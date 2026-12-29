"""Composes the music of the Captain in src/assets/sounds/music. Like music.py, whose instruments it plays, it is all sums and belongs to nobody else.

    python art/captain_music.py "scratch folder" [part...]                       composes the parts (needs numpy)
    blender --background --python art/captain_music.py -- "scratch folder" [part...]   packs them into the game as ogg

E minor, in six, as slow as men who haul something too heavy. The tune is a shanty that nobody ever sang before: a call, and an answer of boots.
captain-haul is him and his crane, captain-drag the boat coming up the ramp, captain-under what is left while he walks along the river bed, captain-deck
the pier in pieces, captain-fog his horn and his lantern, and captain-loose what comes out from under the nets. captain-board is him climbing back up,
captain-head a deck that gives. Nothing in it knocks or rings like a cowbell, which Brandon does not like.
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

for name, notes in {'Em': 'E G B', 'C': 'C E G', 'G': 'G B D', 'Am': 'A C E', 'B': 'B Eb Gb', 'D': 'D Gb A', 'F': 'F A C', 'Bm': 'B D Gb'}.items(): m.CHORD.setdefault(name, notes)
# Six eighths of a quarter of a second in a bar, a chord to a bar, and eight verses of eight.
E8, BAR = .25, 1.5
N, SHORT = 96 * SR, 12 * SR
CHORDS = ('Em Em Am B Em C Am B  Em G D Em C G F B  Am Em Am Em C G Am B  Em D C B Em D F B  '
          'Em Em Am B Em C Am B  C D Em Em C D F B  Em F Em F Am C F B  Em G D Em C G F B').split()
# Eighths of eight bars, half steps above E, eighths held.
SHANTY = [(0, 0, 2), (2, 0, 1), (3, 3, 2), (5, 5, 1), (6, 7, 3), (9, 3, 3), (12, 5, 2), (14, 3, 1), (15, 2, 2), (17, -2, 1), (18, -1, 6),
          (24, 7, 2), (26, 7, 1), (27, 10, 2), (29, 12, 1), (30, 10, 3), (33, 7, 3), (36, 8, 2), (38, 7, 1), (39, 5, 2), (41, 3, 1), (42, 2, 3), (45, -1, 3)]


def pick(takes): return takes[m.rng.integers(len(takes))]
def whole(f, d): return round(f * d) / d
def low_root(c): return c[0] + ('1' if NOTE[c[0]] > 4 else '2')


def lines():
    for i, name in enumerate(CHORDS): yield i, i * BAR, tones(name), i // 8, i % 8


def shanty(i, c):
    """What the tune does in this bar. Notes that last give way to the chord."""
    for e, half, held in SHANTY:
        if e // 6 == i % 8: yield e % 6, l.on_chord(h.up('E4', half), c) if held > 2 or e % 6 == 0 else h.up('E4', half), held


def creak(d=1.4, f=90):
    """Timber that carries more than it should: a stick and slip that gets slower."""
    t = T(d); rate = np.cumsum(38 * np.exp(-t * 1.3) + 9 + 5 * np.sin(2 * np.pi * 1.7 * t)) / SR
    return band((rate % 1 < .12) * m.rng.uniform(.5, 1, len(t)), f, f * 14) * swell(t, .15, .4)


def chain(d=.5, many=9):
    """Links, dull and close together. Iron on wood, with nothing that rings on."""
    x = np.zeros(len(T(d)))
    for s in np.sort(m.rng.random(many)) * (d - .07):
        a = int(s * SR); y = band(noise(.07), 700, 5200) * np.exp(-T(.07) * m.rng.uniform(55, 95)) * m.rng.uniform(.3, 1); x[a:a + len(y)] += y[:len(x) - a]
    return x


def foghorn(d, note='E1'):
    """Two reeds that do not agree, in a throat of brass as long as a man."""
    t = T(d); x = 0; push = 1 + .012 * np.exp(-t * 9) - .03 * np.clip((t - d + .5) / .5, 0, 1)
    for f, g in ((hz(note), 1), (hz(note) * 1.507, .55), (hz(note) * 2.012, .6)):
        w = np.cumsum(f * push) / SR; x = x + g * np.tanh(3.2 * np.sin(2 * np.pi * w) + .8 * np.sin(4 * np.pi * w))
    return (band(x, 34, 1500) + band(noise(d), 150, 1800) * .05) * swell(t, .09, .35)


def wave(d, high=2200): t = T(d); return band(noise(d), 90, high) * np.sin(np.pi * t / d) ** 2


def boots(track, s, g=1.):
    """The answer: everybody at once, on the first and on the fourth."""
    for e, k in ((0, 1.), (3, .72)): track.add(drum(46, .9, 1.7, 5, 1.2, 1300), s + e * E8 + m.rng.normal(0, .006), g * k); track.add(band(noise(.2), 180, 1500) * np.exp(-T(.2) * 26), s + e * E8, .32 * g * k)


def tune(track, i, c, s, by, play, gain, pan):
    for e, note, held in shanty(i, c): track.add(play(h.up(note, by), held * E8 * .96), s + e * E8, gain, pan)


def haul():
    low, drums, bows, brass, deck = (Track(N) for _ in range(5)); tom = {f: [drum(f, .6, .8, 8) for _ in range(3)] for f in (66, 84, 104)}; step = b.tread(37)
    for i, s, c, verse, at in lines():
        boots(drums, s); 
        if at % 2 == 0: drums.add(step, s, .7)
        for e in range(6):
            here = s + e * E8 + m.rng.normal(0, .004)
            if e in (2, 5) or (at in (3, 7) and e > 2): drums.add(pick(tom[(104, 84, 66)[e % 3]]), here, .4 + (.05 * e if at in (3, 7) else 0), (-.5, 0, .5)[e % 3])
            n = (c[0], c[2], c[1])[e % 3]; bows.add(take(cello, n + ('3' if e % 3 else '2'), .2, 2000 + 90 * at, 13), here, .4 if e % 3 == 0 else .26, (-.3, .3)[e % 2])
        low.add(take(bass, low_root(c), .72, 320), s, .62); low.add(take(bass, low_root(c), .6, 280), s + 3 * E8, .5)
        if verse in (0, 2, 4): tune(brass, i, c, s, 0, l.reed, .2, .3); tune(brass, i, c, s, -12, lambda n, d: take(cello, n, round(d, 3), 1700, 4), .34, -.25)
        else: tune(brass, i, c, s, -12, lambda n, d: b.horns(n, d, 1.6), .46, -.2); tune(brass, i, c, s, -24, lambda n, d: b.horns(n, d, 1.9), .34, .2)
        if verse in (3, 5, 7) and at % 2: brass.add(b.choir(c[0] + '3', 1.3, .7, .05, .5), s, .28, .4); brass.add(b.choir(c[2] + '3', 1.3, .7, .05, .5), s, .24, -.4)
        deck.add(chain(.45), s + 5 * E8, .22, (.7, -.7)[i % 2])
        if at in (1, 5): deck.add(creak(1.4, 80), s + .3, .3, (-.8, .8)[i // 4 % 2])
        if at == 0: brass.add(braam(low_root(c), 2.8), s, .36)
    return low.x + drums.hall(1.8, .32, 40, 4500).x + bows.hall(1.3, .26).x + brass.hall(2.4, .36, 60, 4800).x + deck.hall(2.2, .4, 120, 5000).x


def kit(): return [drum(50, .36, 1.7, 12, 1, 3400) for _ in range(3)], [np.tanh(band(noise(.4), 200, 6000) * np.exp(-T(.4) * 14) * 1.6 + drum(150, .4, .5, 16, .7)) for _ in range(4)]


def heavy(verse, e): return ({0: 0, 1: 0, 3: 0, 4: 3, 5: 1}, {0: 0, 2: 0, 3: 7, 5: 6}, {0: 0, 1: 0, 2: 0, 3: 1, 5: 0}, {0: 0, 3: 0, 4: 0, 5: 3})[verse % 4].get(e)


def drag():
    """Forty tonnes of boat, and one man."""
    low, drums, axes, brass, deck = (Track(N) for _ in range(5)); kick, snare = kit(); step = b.tread(34)
    for i, s, c, verse, at in lines():
        root = low_root(c); boots(drums, s, .8); drums.add(step, s, .75)
        for e in range(6):
            here = s + e * E8 + m.rng.normal(0, .003)
            if e in (0, 2, 5): drums.add(pick(kick), here, .85 if e == 0 else .55)
            if e == 3: drums.add(pick(snare), here, .62)
            half = heavy(verse, e)
            if half is not None: axes.add(take(guitar, h.up(root, half), .72 if e == 0 and verse % 4 == 3 else .23, 3 if e in (0, 3) else 10), here, .46 if e == 0 else .37)
        low.add(foghorn(1.5, 'E1' if at % 4 < 2 else 'F1'), s, .16)
        tune(brass, i, c, s, -12, lambda n, d: b.horns(n, d, 2.), .46, -.2)
        if verse > 1: tune(brass, i, c, s, 0, lambda n, d: b.choir(n, d + .08, .8, .04, .12), .28, .3)
        deck.add(chain(1.3, 30), s, .2, (.6, -.6)[i % 2])
        if at % 4 == 0: brass.add(braam(root, 2.8), s, .4)
        if at % 4 == 2: deck.add(creak(1.5, 60), s, .4, .5)
    return low.x + drums.hall(1.4, .28, 42, 5200).x + axes.hall(.7, .14).x + brass.hall(2.1, .34, 70, 5000).x + deck.hall(2, .4, 110, 5200).x


def under():
    """Look at the boards. Twelve seconds, and in them he takes eight steps along the bottom of the river."""
    low, deck = Track(SHORT), Track(SHORT); t = np.arange(SHORT) / SR
    low.add(sum(np.sin(2 * np.pi * whole(f, 12) * t) for f in (41.2, 43.7)) * (.7 + .3 * np.sin(2 * np.pi * t / 6)), 0, .3)
    for k in range(8): low.add(drum(38, 1., 1, 5, .3, 420), k * 1.5, 1.); low.add(drum(36, .7, .7, 7, .2, 380), k * 1.5 + 2 * E8, .5); deck.add(chain(.6, 7), k * 1.5 + .7, .13, (-.6, .6)[k % 2])
    for note, p in (('B4', -.7), ('C5', .7)): deck.add(band(m.saw(whole(hz(note), 12), t, 1), 400, 3800) * (.5 + .5 * np.sin(2 * np.pi * 4 * t)), 0, .06, p)
    for s, p in ((1.6, -.6), (4.7, .5), (7.4, -.2), (10., .7)): deck.add(creak(1.6, 70), s, .45, p)
    for s in (0, 5.6): deck.add(wave(5.4, 900), s, .12, .4 if s else -.4)
    deck.add(l.reed('B3', 1.2), 3., .07, .3); deck.add(l.reed('C4', 1.6), 4.5, .07, .3)
    return low.x + deck.hall(3.6, .7, 100, 4500).x


def deck():
    """Jump. The next piece holds, for now."""
    drums, axes, bows, brass, wood = (Track(N) for _ in range(5)); kick, snare = kit(); tom = {f: [drum(f, .5, .9, 9) for _ in range(3)] for f in (64, 84, 108)}
    for i, s, c, verse, at in lines():
        root = low_root(c)
        for q in range(12):
            here, e = s + q * E8 / 2 + m.rng.normal(0, .002), q // 2
            if q in (0, 3, 4, 9): drums.add(pick(kick), here, .85 if q == 0 else .55)
            if q == 6: drums.add(pick(snare), here, .64)
            if at in (3, 7) and q > 6: drums.add(pick(tom[(108, 84, 64)[(q - 6) // 2]]), here, .4 + .03 * q, .5 - .2 * (q - 6))
            drums.add(tick(5000, 62), here, .13 if q % 2 == 0 else .06, .4)
            # A run that climbs from one piece to the next.
            n = (c * 2)[(q * (1 if at % 2 else 5)) % 6]; bows.add(take(cello, n + str(3 + q // 6 + (NOTE[n] < NOTE[c[0]])), .12, 3500, 19), here, .29 if q % 3 == 0 else .2, -.5 + q / 12)
            half = heavy(verse + 1, e)
            if q % 2 == 0 and half is not None: axes.add(take(guitar, h.up(root, half), .22, 5 if e in (0, 3) else 13), here, .42 if e == 0 else .34)
        tune(brass, i, c, s, -12, lambda n, d: b.horns(n, d, 1.9), .4, -.25)
        if verse % 2: tune(brass, i, c, s, 12, lambda n, d: strings(n, d, 500, 5000, .05, .08, 5), .16, .35)
        if at in (2, 6): wood.add(creak(1.3, 70), s, .4, (-.7, .7)[i // 4 % 2])
        if at in (0, 5): wood.add(wave(1.5), s, .16, .5)
        if at % 4 == 0: brass.add(braam(root, 2.6), s, .4)
    return drums.hall(1.2, .26, 45, 5600).x + axes.hall(.7, .14).x + bows.hall(1.4, .28).x + brass.hall(2, .33, 70, 5000).x + wood.hall(2.4, .45, 110, 5200).x


def fog():
    """No lights, and somebody hums while he looks for you."""
    low, far = Track(N), Track(N); t = np.arange(N) / SR; heart = [drum(45, .7, .8, 7, .3, 700) for _ in range(3)]
    low.add(sum(np.sin(2 * np.pi * whole(f, 96) * t) * g for f, g in ((41.2, .8), (41.45, .6), (61.7, .4))) * (.7 + .3 * np.sin(2 * np.pi * whole(.09, 96) * t)), 0, .24)
    for i, s, c, verse, at in lines():
        low.add(pick(heart), s, .95); low.add(pick(heart), s + 2 * E8, .6)
        for e in (3, 5): low.add(take(cello, c[0] + '2', .2, 900, 12), s + e * E8, .22, .2)
        # A man's hum, and a squeeze box with water in it.
        tune(far, i, c, s, -24, lambda n, d: b.choir(n, d + .3, .12, .12, .25), .36, -.25)
        if verse % 2: tune(far, i, c, s, 0, l.reed, .09, .6)
        if at in (0, 4): far.add(chain(.8, 14), s + .75, .2, (-.8, .8)[i // 4 % 2])
        if at == 7: far.add(foghorn(2.6), s - 1, .2, (.6, -.6)[verse % 2])
        if at in (2, 6): far.add(wave(4.4, 1000), s, .13, (.6, -.6)[i // 4 % 2])
        far.add(strings(c[2] + '5', BAR + .6, 400, 2600, .5, .6, 4), s - .2, .05, .4)
    return low.hall(1.4, .25, 35, 1800).x + far.hall(4.4, .62, 90, 4800).x


def loose():
    """He is lighter now by half a tonne of nets."""
    drums, axes, brass, wood = (Track(N) for _ in range(4)); kick, snare = kit(); tom = {f: [drum(f, .5, .9, 9) for _ in range(3)] for f in (60, 78, 98)}; step = b.tread(36)
    for i, s, c, verse, at in lines():
        root = low_root(c); half_time = verse == 5 and at < 4
        for q in range(12):
            here, e = s + q * E8 / 2 + m.rng.normal(0, .0018), q // 2
            if half_time:
                if q in (0, 3): drums.add(pick(kick), here, .9)
                if q == 6: drums.add(pick(snare), here, .85)
            else:
                if q % 3 != 1: drums.add(pick(kick), here, .85 if q % 6 == 0 else .48)
                if q % 6 == 3: drums.add(pick(snare), here, .62)
            if q % 3 == 1: drums.add(pick(tom[(98, 78, 60)[q // 3 % 3]]), here, .4, (.5, 0, -.5)[q // 3 % 3])
            if not half_time: axes.add(take(guitar, h.up(root, {9: 1, 10: 3, 11: 1}.get(q, 0)), .11, 8 if q % 3 == 0 else 16), here, .45 if q % 3 == 0 else .33)
            elif q in (0, 6): axes.add(take(guitar, h.up(root, q // 6), .72, 2), here, .5)
            brass.add(take(cello, h.up((c[2], c[1], c[0])[q % 3] + '5', q // 6 % 2), .1, 4200, 20), here, .17, (-.5, .5)[q % 2])
        drums.add(step, s, 1 if at % 2 == 0 else .6)
        tune(brass, i, c, s, 0, lambda n, d: b.choir(n, d + .08, .9, .03, .1), .32, -.3); tune(brass, i, c, s, -12, lambda n, d: b.horns(n, d, 2.2), .46, .15); tune(brass, i, c, s, -24, lambda n, d: b.horns(n, d, 2.1), .32, 0)
        if at % 4 == 0: brass.add(braam(root, 2.8), s, .42)
        if at == 7: wood.add(foghorn(1.6), s, .3, -.4)
        if at % 2: wood.add(chain(.7, 16), s + 3 * E8, .26, (.7, -.7)[i // 2 % 2])
    return drums.hall(1.2, .27, 40, 5500).x + axes.hall(.7, .14).x + brass.hall(1.9, .34, 70, 5200).x + wood.hall(2.4, .42, 90, 5200).x


def boom(d=2.2): return drum(31, d, 2.6, 2.3, 2, 2200)


def board():
    """A hand over the edge of the deck."""
    x = Track(4 * SR); x.add(boom(), 0, 1.4); x.add(wave(1.6, 5000), -.3 + .3, .6); x.add(braam('E1', 2.6), 0, .55); x.add(foghorn(2.2), .05, .5); x.add(chain(1.2, 30), .1, .5, .4); x.add(b.bellow(52, 1.5), .05, .6)
    return x.hall(2, .34, 40, 6000).x


def breaks():
    """All of it, one board after another."""
    x = Track(6 * SR); x.add(boom(), 0, 1.4); x.add(braam('E1', 3.8), 0, .55); x.add(b.choir('B3', 2.6, .9, .05, 1.4), 0, .4); x.add(b.choir('F3', 2.6, .9, .05, 1.4), 0, .35)
    for k in range(10): x.add(drum(44 + 4 * (k % 3), .5, 1.1, 9), .25 + k * .2, .85 * .92 ** k, (-.6, .1, .6)[k % 3]); x.add(band(noise(.25), 200, 5000) * np.exp(-T(.25) * 30), .25 + k * .2, .5, (.6, -.1, -.6)[k % 3])
    x.add(creak(2.2, 50), .3, .7, -.4); x.add(wave(3, 4000), 1.8, .4); return x.hall(2.6, .4, 40, 6000).x


def scene():
    """The boat, the whale, and then a thing that was not on any chart."""
    n = round(17 * SR); x = Track(n); t = np.arange(n) / SR
    for q in range(5): x.add(drum(60, .4, 1, 11), q * E8, .5 + .1 * q); x.add(take(cello, ('E3', 'F3', 'E3', 'G3', 'B3')[q], .22, 3000, 14), q * E8, .4)
    x.add(boom(), RAMS, 1.6); x.add(braam('E1', 2.2), RAMS, .55); x.add(creak(1.6, 50), RAMS + .1, .6); x.add(strings('E5', LANDS - THROWN, 600, 6000, .2, .1, 5), THROWN, .2); x.add(b.tread(42), LANDS, .8)
    # One last time.
    for k in range(6): x.add(drum(62 + 8 * k, .4, .9, 9), LUNGES - .9 + k * .15, .4 + .08 * k, -.5 + .2 * k)
    x.add(b.horns('F3', ANCHOR - LUNGES, 2.1), LUNGES, .5); x.add(b.choir('C4', ANCHOR - LUNGES, .9, .05, .05), LUNGES, .4); x.add(strings('F5', ANCHOR - LUNGES, 600, 6000, .3, .02, 5, .01), LUNGES, .28)
    x.add(boom(), ANCHOR, 1.7); x.add(chain(.9, 26), ANCHOR, .7); x.add(band(noise(.5), 80, 3000) * np.exp(-T(.5) * 12), ANCHOR, 1.)
    early = x.hall(1.5, .28, 42, 6000).x * np.where(t < STILL, np.clip((STILL - t) / .3, 0, 1), 0)
    # The chain goes tight.
    y = Track(n); y.add(np.sin(2 * np.pi * 41.2 * T(STANDS - STILL)) * swell(T(STANDS - STILL), 1.4, .1), STILL, .4); y.add(wave(1.6, 900), STILL - .1, .2)
    y.add(strings('B2', STANDS - TIGHT, 90, 2200, 2., .04, 7, .01), TIGHT, .34); y.add(creak(1.6, 60), TIGHT, .6, -.3); y.add(chain(HAND - TIGHT, 12), TIGHT, .5, .3)
    for note, half, d in ((HAND, 0, .5), (HAND + .5, 3, .4), (HAND + .9, 5, .3), (HAND + 1.2, 7, .55)): y.add(b.horns(h.up('E2', half), d, 1.6), note, .5)
    y.add(boom(), HAND, 1.1); y.add(boom(), STANDS, 1.5); y.add(braam('E1', 3), STANDS, .6); y.add(b.choir('E3', 1., .7, .1, .4), STANDS, .4); y.add(b.choir('B3', 1., .7, .1, .4), STANDS, .35)
    y.add(chain(.7, 20), FREES, .6); y.add(drum(50, .6, 1.4, 7), FREES, .8); y.add(drum(50, .6, 1.4, 7), SHUTS, 1.1); y.add(band(noise(.8), 60, 1800) * swell(T(.8), .1, .6), SHUTS, .5)
    for k in range(int((ROARS - SHUTS) / .125)): y.add(drum(64, .3, .8, 12), SHUTS + k * .125, .25 + .06 * k)
    y.add(boom(), ROARS, 1.5); y.add(foghorn(1.5), ROARS, .6); y.add(b.bellow(50, 1.4), ROARS, .7); y.add(b.choir('E4', 1.2, 1, .03, .3), ROARS, .4); y.add(b.choir('C4', 1.2, 1, .03, .3), ROARS, .35)
    return early + y.hall(1.9, .33, 40, 6000).x * np.where(t < STILL - .1, 0, 1)


def end():
    """They have not forgotten."""
    n = 17 * SR; x = Track(n); x.add(boom(), 0, 1.2); x.add(braam('E1', 1.8), 0, .5)
    for q, half in enumerate((0, 3, 5)): x.add(b.horns(h.up('E3', half), .42, 1.4), .2 + q * .42, .4)
    x.add(boom(), TIPS, 1.3); x.add(creak(2.2, 45), TIPS, .8, -.3); d = HOLDS - SLIDES; t = T(d); w = np.cumsum(hz('E4') * 2 ** (-t / d * 1.6)) / SR; x.add(band(2 * (w % 1) - 1, 60, 3000) * swell(t, .3, .06), SLIDES, .3); x.add(b.horns('B2', d, 1.8), SLIDES, .4)
    x.add(drum(50, .7, 1.4, 6), HOLDS, 1); s = HOLDS + .1
    while s < FIRST - .05: x.add(drum(58, .3, .8, 12), s, .2 + .5 * (s - HOLDS)); s += .125
    x.add(strings('F5', FIRST - HOLDS, 500, 6000, .9, .03, 6, .01), HOLDS, .24)
    # Four of them, and the choir goes up a step each time.
    for k, (at, note) in enumerate(((FIRST, 'E3'), (SECOND, 'G3'), (THIRD, 'B3'), (TAKES, 'E4'))):
        g = 1 + .12 * k; x.add(boom(), at, 1.4 * g); x.add(b.choir(note, 1., 1, .02, .2), at, .42 * g); x.add(b.choir(h.up(note, 7), .9, 1, .02, .2), at, .36 * g); x.add(b.horns(h.up(note, -12), .9, 2.1), at, .46 * g); x.add(wave(1., 5000), at - .2, .45, (-.5, .5, -.3, 0)[k])
        for q in range(int((( SECOND, THIRD, TAKES, QUIET)[k] - at) / .125)): x.add(take(cello, ('E4', 'F4', 'G4')[q % 3], .1, 3800, 19), at + q * .125, .3, (-.5, .5)[q % 2])
    x.add(braam('E1', 3.2), TAKES, .6); g = Track(n)
    # Quiet water, and the shanty once more, very far down.
    g.add(wave(3, 900), QUIET - .5, .22); 
    for s, half, d in ((0, 0, .5), (.42, 3, .5), (.8, 7, .9)): g.add(b.choir(h.up('E3', half), d, .15, .12, .3), QUIET + .1 + s, .3)
    x.add(creak(1.4, 40), GROANS - .3, .9); x.add(strings('D5', DOWN - FALLS, 500, 6000, 1.1, .03, 6, .01), FALLS, .26); x.add(braam('E1', 1.4), FALLS, .3)
    x.add(boom(2.8), DOWN, 1.8); x.add(boom(2.4), DOWN + .22, .9); x.add(band(noise(1.4), 60, 2600) * np.exp(-T(1.4) * 3), DOWN, .7)
    for note in ('E3', 'B3', 'Ab4'): x.add(b.choir(note, 3.6, .5, .6, 2.4), DOWN + .4, .28)  # And for the first time, major.
    x.add(b.horns('E2', 3.2, 1.2), DOWN + .4, .35); t = np.arange(n) / SR
    return (x.hall(2.1, .35, 40, 5600).x + g.hall(4.4, .7, 90, 3800).x) * np.clip((17 - t) / 2, 0, 1)


# Seconds of the entrance and of the death. They must be those of CAPTAIN_SCENE and CAPTAIN_DEATH in src/data/captain.ts.
RAMS, THROWN, LANDS, LUNGES, ANCHOR, STILL, TIGHT, HAND, STANDS, FREES, SHUTS, ROARS = 1.25, 1.45, 2.3, 3.5, 4.3, 5.4, 6., 6.8, 8.6, 9.6, 10.4, 11.4
TIPS, SLIDES, HOLDS, FIRST, SECOND, THIRD, TAKES, QUIET, GROANS, FALLS, DOWN = 1.5, 2.3, 4., 5.1, 6.1, 7., 8.1, 9.2, 10., 10.7, 12.
LOOPS = {'captain-haul': haul, 'captain-drag': drag, 'captain-under': under, 'captain-deck': deck, 'captain-fog': fog, 'captain-loose': loose}
PARTS = {**LOOPS, 'captain-board': board, 'captain-head': breaks, 'captain-scene': scene, 'captain-end': end}


def compose(name, folder):
    m.rng = np.random.default_rng(list(PARTS).index(name) + 902)
    x = PARTS[name]()
    m.save(name, m.finish(x) if name in LOOPS else r.finish(x) if name in ('captain-scene', 'captain-end') else b.finish_once(x), folder, m.WRAP if name in LOOPS else 0)


if __name__ == '__main__':
    if '--' in sys.argv:
        folder, *names = sys.argv[sys.argv.index('--') + 1:]
        m.pack(folder, *(names or PARTS))
    else:
        from multiprocessing import Pool
        with Pool(4) as pool: pool.starmap(compose, [(name, sys.argv[1]) for name in sys.argv[2:] or PARTS])
