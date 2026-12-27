"""Composes the music of the Ringmaster in src/assets/sounds/music. Like music.py, whose instruments it plays, it is all sums and belongs to nobody else.

    python art/ringmaster_music.py "scratch folder" [part...]                       composes the parts (needs numpy)
    blender --background --python art/ringmaster_music.py -- "scratch folder" [part...]   packs them into the game as ogg

A circus march in F minor that is much too fast. ringmaster-parade is the pit band: tuba, snare and a fairground organ. ringmaster-whip is the
first act, ringmaster-cannon the second and ringmaster-elephant the third, each with its own drums, and ringmaster-mad is the organ once he has
nothing left but his temper. ringmaster-roll is the drum roll while he sits in the cannon or in a box, and ringmaster-boom ends it.
ringmaster-head announces the next act. The film after his death has its own music, from tent_music.py.
Nothing in it knocks or rings like a cowbell, which Brandon does not like.
"""
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import anchor_music as n_
import boss_music as b
import hauler_music as h
import level_music as l
import music as m
import pumper_music as p_
import rescue_music as r
from music import NOTE, SR, T, Track, band, bass, braam, cello, drum, guitar, hz, noise, strings, swell, take, tick, tones

# 180 beats a minute: 72 bars are 96 seconds, and a chord holds two of them.
BEAT = 60 / 180
BAR, E8, HOLD = 4 * BEAT, BEAT / 2, 8 * BEAT
N, SHORT, ROLL = 96 * SR, round(16 * BAR * SR), round(8 * BAR * SR)
CHORDS = 'Fm Fm Bbm C Fm Db Bbm C Db Gb Bbm C  Fm Ab Db C Fm Fm Gb C Db Ab Gb C  Fm Fm Bbm C Fm Eb Db C Bbm Fm Gb C'.split()
# His march: eighths, half steps above F, eighths held. Eight bars. He struts, he stumbles, and he pretends that was the act.
MARCH = [(0, 0, 2), (2, 7, 1), (3, 8, 1), (4, 7, 2), (6, 3, 2), (8, 5, 1), (9, 3, 1), (10, 2, 2), (12, -1, 4), (16, 0, 2), (18, 7, 1), (19, 8, 1), (20, 12, 2), (22, 10, 2), (24, 8, 1), (25, 7, 1), (26, 6, 2), (28, 7, 4),
         (32, 12, 2), (34, 11, 1), (35, 12, 1), (36, 8, 2), (38, 5, 2), (40, 10, 2), (42, 8, 1), (43, 7, 1), (44, 5, 4), (48, 7, 1), (49, 8, 1), (50, 7, 1), (51, 6, 1), (52, 7, 2), (54, 2, 2), (56, 3, 1), (57, 2, 1), (58, 0, 6)]
# And the part where the lights go down and everybody is supposed to gasp.
GASP = [(0, 0, 6), (6, 2, 2), (8, 4, 8), (16, 5, 6), (22, 4, 2), (24, 0, 8), (32, 7, 6), (38, 5, 2), (40, 4, 8), (48, 6, 4), (52, 4, 4), (56, 7, 8)]


def pick(takes): return takes[m.rng.integers(len(takes))]
def whole(f, d): return round(f * d) / d


def lines():
    """Number, where it starts, notes, which of the three lines, and where in it."""
    for i, name in enumerate(CHORDS): yield i, i * HOLD, tones(name), i // 12, i % 12


def march(i, c):
    """What the tune does over this chord. An accent gives way to the chord, the rest does not care."""
    if i % 12 >= 8:
        for e, half, held in GASP:
            if e // 16 == i % 4: yield e % 16, l.on_chord(h.up('F4', half), c), held
    else:
        for e, half, held in MARCH:
            if e // 16 == i % 4: yield e % 16, l.on_chord(h.up('F4', half), c) if held > 2 or e % 16 == 0 else h.up('F4', half), held


def trumpeting(d=1.6):
    """An elephant that has been dead since Thursday."""
    t = T(d); f = 330 * (1 + .5 * np.sin(np.pi * np.minimum(1, t / d * 1.3)) + .04 * np.sin(2 * np.pi * 31 * t)); w = np.cumsum(f) / SR
    x = np.tanh((2 * (w % 1) - 1 + .7 * (2 * ((w * .503) % 1) - 1) + noise(d) * .5) * 1.6); return band(x, 260, 3200) * swell(t, .08, d * .4)


def cannon():
    t = T(2.2); return drum(34, 2.2, 3.2, 2.6, 2.2, 3000) * 1.2 + band(noise(2.2), 60, 1800) * np.exp(-t * 4) * .8


def parade():
    low, organ, drums = (Track(N) for _ in range(3)); snare = [np.tanh(band(noise(.14), 450, 7200) * np.exp(-T(.14) * 36) * 1.5) for _ in range(6)]
    for i, s, c, line, at in lines():
        for k in range(8):
            here = s + k * BEAT; root = c[0] if k % 4 == 0 else c[2]
            if k % 2 == 0: note = root + ('1' if NOTE[root] > 4 else '2'); low.add(take(bass, note, .26, 480), here, .7); low.add(take(b.horns, h.up(note, 12), .24, 1.1), here, .3)
            else:
                for n in c: organ.add(take(l.fairground, n + '4', .12, .012), here, .15, .3)
            for q, g in ((0, .34 if k % 2 else .2), (.5, .16), (.75, .13)) if k % 4 != 3 else ((0, .34), (.25, .16), (.5, .2), (.75, .24)): drums.add(pick(snare), here + q * BEAT + m.rng.normal(0, .002), g, .25)
            if k % 2 == 0: drums.add(take(drum, 50, .4, .9, 10, .5, 1000), here, .6)
        for e, note, held in march(i, c): organ.add(take(l.fairground, h.up(note, 12), round(held * E8 * .9, 4), .009), s + e * E8, .3, -.25)
        if at % 4 == 3: drums.add(l.brushes(1.2, 2), s + HOLD - 1.2, .4, .5)
    return low.x + l.wow(organ.hall(1.5, .3).x, (), .0018) + drums.hall(1, .24, 80, 7000).x


def kit():
    return [drum(54, .3, 1.7, 13, .9, 3400) for _ in range(3)], [np.tanh(band(noise(.3), 250, 7000) * np.exp(-T(.3) * 18) * 1.5 + drum(178, .3, .5, 19, .7)) for _ in range(4)], {f: [drum(f, .5, .8, 9) for _ in range(3)] for f in (70, 90, 112)}


def whip():
    drums, axes, brass = (Track(N) for _ in range(3)); kick, snare, tom = kit()
    for i, s, c, line, at in lines():
        root = l.low_root(c); gasp = at >= 8
        for k in range(32):
            here, q, hard = s + k * E8 / 2 + m.rng.normal(0, .0018), k % 8, .87 + .13 * m.rng.random()
            if at % 4 == 3 and k >= 24: drums.add(pick(tom[(112, 90, 70)[(k - 24) // 3]]), here, (.46 + .05 * (k - 24)) * hard, .6 - .17 * (k - 24)); continue
            if gasp:
                if k % 16 in (0, 6): drums.add(pick(kick), here, .8 * hard)
                if k % 16 == 8: drums.add(pick(snare), here, .56 * hard)
                if k % 16 == 0: axes.add(guitar(root, BAR * .95, 1.4), here, .38)
            else:
                # A gallop: long, short, short.
                if q in (0, 2, 3, 6): drums.add(pick(kick), here, (.8 if q == 0 else .5) * hard)
                if q == 4: drums.add(pick(snare), here, .54 * hard)
                if q in (0, 2, 3, 4, 6, 7): axes.add(take(guitar, h.up(root, 1 if at % 4 == 1 and k >= 28 else 0), round(E8 * (.95 if q in (0, 4) else .48), 4), 6 if q in (0, 4) else 15), here, .42 if q in (0, 4) else .32)
            if k % 2 == 0: drums.add(tick(5800 if k % 4 else 4500, 80), here, .13, .4)
        for e, note, held in march(i, c): brass.add(take(b.horns, note, round(held * E8 * .92, 4), 1.8), s + e * E8, .34, -.3); brass.add(l.harmon([(0, h.up(note, 12)), (held * E8, h.up(note, 12))], held * E8 * .92, .2), s + e * E8, .22, .35)
        if at % 4 == 1: brass.add(p_.whip(), s + 6 * BEAT - .09, .55, (-.7, .7)[i // 4 % 2])  # Keep up.
        if at % 4 == 0: axes.add(braam(c[0] + '1', 3), s, .34)
    return drums.hall(1, .27, 85, 6500).x + axes.hall(.7, .15).x + brass.hall(1.8, .32).x


def big_guns():
    drums, brass, high, kettles = (Track(N) for _ in range(4)); kick, snare, tom = kit(); shots, pots = [cannon() for _ in range(3)], {}
    for i, s, c, line, at in lines():
        root = l.low_root(c)
        if at % 2 == 0: drums.add(pick(shots), s, .85, (-.3, .3)[i // 2 % 2])
        for k in range(32):
            here, q = s + k * E8 / 2 + m.rng.normal(0, .002), k % 16
            drums.add(pick(tom[(70, 90)[k % 2]]), here, (.4 if q in (0, 3, 6, 8, 11, 14) else .17), (-.35, .35)[k % 2])
            if q in (4, 12): drums.add(pick(snare), here, .5)
            if q in (0, 6, 10): drums.add(pick(kick), here, .7)
            if q in (0, 3, 6, 10, 12): high.add(take(guitar, root, round(E8 * 1.4, 4), 6), here, .34)
        for q in (0, 1.5, 3, 4, 5, 6, 7) if at % 2 else (0, 2, 4, 5.5): note = c[0 if q % 4 == 0 else 2] + '2'; kettles.add(pick(pots.setdefault(note, [n_.kettle(note) for _ in range(3)])), s + q * BEAT, .45, .15)
        for q, d, fall in ((1.5, .2, 0), (3, .5, 5)) if at % 2 else ((2.5, .18, 0), (3, .18, 0), (5.5, .7, 8)): brass.add(l.shout(c, d, fall), s + q * BEAT, .36)
        # Higher and higher up the ladder, a half step at a time, and then he looks down.
        for k in range(16): high.add(take(l.fairground, h.up(c[0] + '4', k if k < 12 else 12 - 2 * (k - 12)), .13, .012), s + k * E8, .12 + .008 * k, .5 - k * .06)
        for n, p in ((c[2] + '4', -.5), (h.up(c[2] + '4', 1), .5)): high.add(strings(n, HOLD, 300, 2600, 1.8, .3, 5) * (.5 + .5 * np.sin(2 * np.pi * 9 * T(HOLD))), s, .12, p)
    return drums.hall(1.4, .32, 45, 5500).x + brass.hall(1.8, .33).x + high.hall(1.2, .25).x + kettles.hall(1.8, .32, 60, 3000).x


def elephant():
    """He weighs four tons and so does the band."""
    drums, brass, choir, beast = (Track(N) for _ in range(4)); foot = [drum(34, 1.7, 2.4, 2.6, 1.7, 1500) for _ in range(4)]; shut = [np.tanh(band(noise(.5), 160, 4800) * np.exp(-T(.5) * 11) * 2) for _ in range(3)]
    for i, s, c, line, at in lines():
        root = l.low_root(c)
        for bar in range(2):
            here = s + bar * BAR
            for q, g in ((0, 1.05), (1.5, .5), (2.5, .6)): drums.add(pick(foot), here + q * BEAT, g)
            drums.add(pick(shut), here + 2 * BEAT, .5)
            for q, half, d in ((0, 0, 1.4), (1.5, 0, .45), (2, 1 if at % 4 == 3 else -2, .9), (3, 0, .45), (3.5, 6 if at % 2 else 3, .45)): brass.add(guitar(h.up(root, half), d * BEAT, 2.2), here + q * BEAT, .36); brass.add(take(b.horns, h.up(root, half + 12), round(d * BEAT, 4), 1.6), here + q * BEAT, .4, -.25)
        # The march again at half its speed, for as many as are still able to sing.
        for e, note, held in march((i // 2) % 12 if at < 8 else i, c):
            if at >= 8: choir.add(b.choir(note, held * E8 + .3, .8, .08, .25, 5), s + e * E8, .3)
            elif (e < 8) == (i % 2 == 0): choir.add(b.choir(note, held * E8 * 2 + .3, .8, .08, .25, 5), s + (e % 8) * E8 * 2, .3)
        for n, p in ((c[0] + '3', -.5), (c[2] + '3', .5)): choir.add(b.choir(n, HOLD + .4, .3, .2, .5, 5), s - .05, .16, p)
        if at % 4 == 0: beast.add(trumpeting(1.8), s + (.2 if line % 2 else 4 * BEAT), .12, (-.6, .6)[i // 4 % 2]); beast.add(braam(c[0] + '1', 4), s, .42)
    return drums.hall(1.9, .36, 40, 4000).x + brass.hall(1.3, .24).x + choir.hall(2.6, .4).x + beast.hall(2, .35).x


def mad():
    """The organ, with nobody at the keys."""
    x, y = Track(SHORT), Track(SHORT); s16 = E8 / 2
    for i in range(8):
        c = tones(('Fm', 'Fm', 'Gb', 'C', 'Fm', 'B', 'Gb', 'C')[i]); s = i * HOLD
        for e, note, held in march(i % 4, c):
            for k in range(held * 2): x.add(take(l.fairground, h.up(note, (12, 13, 24, 11)[k % 4] if held > 1 else 12), .085, .016), s + e * E8 + k * s16, .3, (-.4, .4)[k % 2])
        for k in range(16): y.add(take(cello, h.up(c[k % 3] + '5', k % 2), .1, 4200, 22), s + k * E8, .3, (.5, -.5)[k % 2])
        for q in (0, 3, 6): y.add(l.fairground(c[0] + '3', .3, .03), s + q * BEAT, .3); y.add(l.fairground(h.up(c[0] + '3', 6), .3, .03), s + q * BEAT, .24)
    return l.wow(x.hall(1.1, .22).x, ((5.2, .05, .4), (12.9, .06, .4), (18, .05, .3)), .004, SHORT / SR) + y.hall(1.4, .3).x


def roll():
    """Ladies and gentlemen."""
    x = Track(ROLL); d = ROLL / SR; t = np.arange(ROLL) / SR; stick = [np.tanh(band(noise(.1), 450, 7000) * np.exp(-T(.1) * 48) * 1.4) for _ in range(9)]; n = round(d * 26)
    for k in range(n): s = k * d / n; x.add(pick(stick), s + m.rng.normal(0, .003), (.27 if k % 2 else .33) * (.8 + .2 * np.sin(2 * np.pi * whole(.75, d) * s)), .1)
    for f, p, g in ((43.7, 0, .4), (46.2, 0, .3)): x.add(np.sin(2 * np.pi * whole(f, d) * t), 0, g, p)
    for f, p in ((523, -.6), (554, .6)): x.add(band(sum(2 * ((whole(f * k, d) * t + m.rng.random()) % 1) - 1 for k in (.998, 1.002)), 400, 3200) * (.5 + .5 * np.sin(2 * np.pi * whole(9, d) * t)), 0, .1, p)
    for k in range(16): x.add(drum(47, .4, .7, 9, .3, 900), k * 2 * BEAT, .6)
    return x.hall(1.2, .25, 60, 7000).x


def boom():
    """Ta-daa."""
    x = Track(4 * SR); t = T(2.4); x.add(cannon(), 0, 1.2); x.add(np.array([band(noise(2.4), 3200, 12000) for _ in 'lr']) * np.exp(-t * 2.4) * np.minimum(1, t / .003), 0, .3)  # A crash cymbal.
    x.add(l.shout(tones('Fm'), .16), 0, .45); x.add(l.shout(tones('Fm'), 1.3, 0, 1.4), .22, .5); x.add(b.horns('F2', 1.3, 1.8), .22, .4); x.add(guitar('F1', 1.3, 2), 0, .4)
    return x.hall(1.8, .33, 50, 7000).x


def head():
    """The next act."""
    x = Track(5 * SR); x.add(cannon(), 0, 1); x.add(braam('F1', 3), 0, .4); s = .1
    for k, (half, d) in enumerate(((0, .12), (0, .12), (0, .12), (5, .3), (0, .12), (5, .12), (8, 1.5))):  # A bugle call whose last note is the wrong one.
        for up, g in ((0, .5), (4 if k < 6 else 3, .34)): x.add(p_.trumpet([(0, h.up('F4', half + up)), (d, h.up('F4', half + up))], d + .03, 1.3), s, g, (-.3, .3)[up > 0])
        s += d + .03
    t = T(1.4); x.add(band(noise(1.4), 3200, 12000) * np.exp(-t * 3), s - 1.5, .25)
    return x.hall(1.9, .34, 50, 6500).x


def scene():
    """The light finds him with his back to the house."""
    n = 14 * SR; x = Track(n); x.add(strings('F1', LIGHTS, 32, 220, 1.5, .3, 3), 0, .26)
    t = T(.12); x.add(band(noise(.12), 200, 3500) * np.exp(-t * 60), SPOT, .8); x.add(drum(44, 1.2, 1.4, 5, .5, 900), SPOT, .55)
    # His tune, on a box that is nearly run down.
    s = SPOT + .5
    for k, (_, half, held) in enumerate(MARCH[:13]):
        if s > HAT - .2: break
        x.add(l.comb(h.up('F5', half), 1.8), s, .34, .2); s += held * (.17 + .012 * k)
    for k, note in enumerate(('F2', 'C2')): x.add(l.fairground(note, 1), TURNS + k * .7, .3, -.3)
    x.add(b.horns('F2', HAT - BOWS, .8), BOWS, .3, -.2); x.add(l.brushes(HAT - BOWS, 2), BOWS, .3)
    # Under the hat somebody says it first.
    d = SPEAKS - WHISPERS; t = T(d); x.add(np.array([band(noise(d), 1800, 6500), band(noise(d), 1800, 6500)]) * (.5 + .5 * np.sin(2 * np.pi * 7.3 * t)) * swell(t, .2, .3), WHISPERS, .1)
    for note, p in (('E6', -.6), ('F6', .6)): x.add(strings(note, LIGHTS - HAT, 700, 5000, 2.5, .05, 3, .006) * np.linspace(.3, 1, len(T(LIGHTS - HAT))), HAT, .12, p)
    for k, half in enumerate((0, 7, 8, 7)): x.add(l.comb(h.up('F6', half), 1), WHISPERS + .12 + k * .3, .16, -.4)
    # And he says it as well, over the roll.
    d = LIGHTS - SPEAKS; k, s = 0, 0.
    while s < d - .03: x.add(np.tanh(band(noise(.1), 450, 7000) * np.exp(-T(.1) * 48) * 1.4), SPEAKS + s, .1 + .4 * (s / d) ** 1.6, .1); s += 1 / 26
    for q, half in ((0, 0), (.6, 0), (1.2, 5), (1.8, 6)): x.add(b.horns(h.up('F2', half), .62, 1 + q * .4), SPEAKS + q, .34 + .06 * q, -.25)
    d = STARTS - LIGHTS; x.add(cannon(), LIGHTS, 1.3); x.add(braam('F1', 1.6), LIGHTS, .5); t = T(1.6); x.add(band(noise(1.6), 3200, 12000) * np.exp(-t * 2.6), LIGHTS, .4)
    for k in range(4): x.add(l.shout(tones(('Fm', 'Fm', 'Gb', 'C')[k]), .28 if k < 3 else .36, 0, 1.4), LIGHTS + k * BEAT, .5); x.add(b.horns(('F2', 'F2', 'Gb2', 'C2')[k], .3, 1.8), LIGHTS + k * BEAT, .4)
    for k in range(8): x.add(drum((116, 104, 94, 86, 78, 72, 66, 60)[k], .4, .9, 9), STARTS - (8 - k) * E8 / 2, .42 + .05 * k, .7 - .2 * k)
    return x.hall(1.7, .3, 50, 6500).x


def end():
    """The band sees him stagger, and does not know whether it should go on."""
    n = 6 * SR; x = Track(n); x.add(cannon(), 0, 1.1); x.add(braam('F1', 2), 0, .5); x.add(l.shout(tones('Fm'), 1.1, 12, 1.4), 0, .5)
    s, k = LIMPS, 0
    while s < HUSH - .1:
        _, half, held = MARCH[k]; d = held * (.13 + .022 * k); note = h.up('F4', half - (k > 7)); x.add(l.fairground(note, d * .95, .012 + .003 * k), s, .5 - .02 * k, .1)
        if k % 2 == 0: x.add(b.horns(h.up('F2', half % 5), d, .8), s, .3, -.3); x.add(drum(48, .7, 1, 7, .5, 900), s, .6)
        s += d; k += 1
    x.add(strings('C5', HUSH - HAT_OFF + .3, 500, 3600, .3, .05, 4, .008), HAT_OFF - .3, .2, .3)
    y = x.hall(1.4, .3, 50, 5500).x; t = np.arange(n) / SR; return y * np.clip((HUSH - t) / .03, 0, 1)  # Hush.


# Seconds of the entrance and of the death. They must be those of RING_SCENE and RING_DEATH in src/data/ringmaster.ts.
SPOT, TURNS, BOWS, HAT, WHISPERS, SPEAKS, LIGHTS, STARTS = .9, 2.3, 3.5, 4.8, 5.3, 6.9, 9.3, 10.6
LIMPS, HAT_OFF, HUSH = 1.1, 4.2, 4.6
LOOPS = {'ringmaster-parade': parade, 'ringmaster-whip': whip, 'ringmaster-cannon': big_guns, 'ringmaster-elephant': elephant, 'ringmaster-mad': mad, 'ringmaster-roll': roll}
PARTS = {**LOOPS, 'ringmaster-head': head, 'ringmaster-boom': boom, 'ringmaster-scene': scene, 'ringmaster-end': end}


def compose(name, folder):
    m.rng = np.random.default_rng(list(PARTS).index(name) + 231)
    x = PARTS[name]()
    m.save(name, m.finish(x) if name in LOOPS else r.finish(x) if name == 'ringmaster-scene' else b.finish_once(x), folder, m.WRAP if name in LOOPS else 0)


if __name__ == '__main__':
    if '--' in sys.argv:
        folder, *names = sys.argv[sys.argv.index('--') + 1:]
        m.pack(folder, *(names or PARTS))
    else:
        from multiprocessing import Pool
        with Pool(5) as pool: pool.starmap(compose, [(name, sys.argv[1]) for name in sys.argv[2:] or PARTS])
