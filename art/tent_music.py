"""Composes the score of the film that ends the amusement park, src/assets/sounds/music/tent-score.ogg. Like music.py, whose instruments it plays, it is all sums and belongs to nobody else.

    python art/tent_music.py "scratch folder"                       composes it (needs numpy)
    blender --background --python art/tent_music.py -- "scratch folder"   packs it into the game as ogg

The Ringmaster's march from ringmaster_music.py, broken and then almost tender, a fuse, silence, and over the lit park the theme of hope
from rescue_music.py. Then very little, and a low note that should not be there. Its seconds are those of ESCAPE_BEATS in src/data/escape.ts.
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
import rescue_music as r
import ringmaster_music as g
from music import SR, T, band, braam, cello, drum, hz, noise, piano, strings, swell, take, tones

LONG = 105


def score():
    o = r.Stage(LONG); organ = m.Track(o.n)
    # ---- the last bow: one organ pipe after another, and then the hall is so quiet that he stops.
    s = .05
    for k, (_, half, held) in enumerate(g.MARCH[:9]):
        d = held * (.15 + .02 * k)
        if s + d > SILENCE + .3: break
        organ.add(l.fairground(h.up('F4', half), d * .96, .014), s, .42); s += d
    o.bows.add(strings('Db3', ROPES[0] - CRACK, 90, 1500, .02, .5, 5, .012), CRACK, .34, -.3); o.bows.add(strings('G4', ROPES[0] - CRACK, 200, 2600, .02, .5, 5, .012), CRACK, .2, .3); o.drums.add(o.big[0], CRACK, .7)
    for k, s in enumerate(ROPES): o.near.add(cello(h.up('F4', k * 3 + 1), .5, 3800, 6), s, .5 + .06 * k, (-.7, .7)[k % 2]); o.drums.add(o.tom[78][k % 3], s, .4 + .07 * k)
    o.rise(ROPES[-1] - .4, ABOVE - ROPES[-1] + .4, ('B4', 'C5', 'F5'), .9)
    # ---- the run. Every fourth beat a piece of the roof comes down.
    o.hit(ABOVE, 1.1, 'F1'); o.roll(ABOVE, FALLS[0] - 2.8 - ABOVE, .7); bars = [FALLS[0] - 2.8, FALLS[0] - 1.4, *FALLS, SHUT, SHUT + 1.53, SHUT + 3.07, DIVE]
    for k, name in enumerate('Fm Db Fm Gb C Fm Gb C'.split()):
        s, d = bars[k], bars[k + 1] - bars[k]; o.drive(name, s, 4, d / 4, .85 + .03 * k, True); o.pad(name, s, d, 1, 2000, .06)
        if k >= 2 and k < 6: o.hit(s, 1.25, m.tones(name)[0] + '1')
        for e, note, held in g.march(k % 4 if k % 2 == 0 else 2, tones(name)):  # His march, chasing them.
            if e < 8: o.brass.add(b.horns(note, held * d / 8 * .92, 1.8), s + e * d / 8, .42, .25); o.bows.add(strings(h.up(note, 12), held * d / 8, 260, 4200, .03, .06, 5, .007), s + e * d / 8, .3, -.25)
    o.rise(bars[-2], DIVE - bars[-2], ('E5', 'F5', 'B5'), 1); o.hit(DIVE, .8, 'C1'); t = T(IN - DIVE); w = np.cumsum(hz('C5') * 2 ** (-2 * t / t[-1])) / SR; o.bows.add(band(2 * (w % 1) - 1, 150, 2600) * swell(t, .05, .4), DIVE, .3)
    # ---- the fuse. Nothing to do but listen to it.
    o.drums.add(o.big[1], IN, .6); s = IN + .6
    while s < GONE - .04:
        u = (s - IN) / (GONE - IN); o.near.add(m.tick(3600, 95), s, .16 + .16 * u, .2); s += float(np.interp(u, (0, .55, .85, 1), (.5, .5, .25, .11)))
    for k in range(9): o.heart(IN + 1.2 + k * 1.15, .4)
    for note, p, s, g_ in (('F2', 0, IN, .3), ('C5', -.5, LIGHTS, .07), ('Db5', .5, LIGHTS + 2.4, .06), ('E5', 0, SAG, .06)): o.bows.add(strings(note, THANKS + 1 - s, 60 if note == 'F2' else 400, 300 if note == 'F2' else 2800, 2.5, 2.2, 4, .004), s, g_, p)
    for k in range(2): t = T(1.9); w = np.cumsum((52 - 6 * k) * (1 - .25 * t / 1.9)) / SR; o.low.add(band(2 * (w % 1) - 1, 40, 420) * swell(t, .7, .8), SAG + .2 + 1.9 * k, .3)
    # Thank you. Good night. The same tune, and for once nobody hurries it.
    s = THANKS - .6
    for (_, half, held), note in zip(g.MARCH[:9], (0, 7, 9, 7, 4, 5, 4, 2, -1)):
        o.keys.add(l.comb(h.up('F5', note), 2.6), s, .36, .1); s += held * .29
    for note, p in (('F3', -.4), ('A3', .3), ('C4', 0)): o.bows.add(strings(note, 2.7, 90, 800, .8, .8, 5), THANKS - .6, .2, p)
    for note, p in (('E3', -.4), ('Bb3', .3), ('Db4', 0)): o.bows.add(strings(note, COVERS - THANKS - 1.6, 90, 800, .7, 1, 5), THANKS + 1.8, .2, p)
    o.low.add(drum(36, 2, 1.5, 2.6, .8, 700), COVERS, .7)
    o.rise(COVERS + .8, GONE - COVERS - .8, ('C5', 'Db5', 'Gb5'), .8)
    # ---- the shot, and all of the park below them.
    o.hit(BOOM, 1.9); o.drums.add(g.cannon(), BOOM, 1.3); o.roll(BOOM + .5, THROUGH - BOOM - .5, 1); o.pad('A', BOOM + .2, THROUGH - BOOM - .2, 1, 2600, 1.2)
    for k, note in enumerate(('A4', 'B4', 'Db5', 'E5')): o.brass.add(b.horns(h.up(note, -12), .34, 1.5), THROUGH - 1.2 + k * .3, .32 + .04 * k, .2); o.bows.add(strings(note, .4, 250, 4000, .05, .1, 6), THROUGH - 1.2 + k * .3, .4, -.2)
    beat = (GONE_BY - THROUGH) / 24; o.hit(THROUGH, 1.35)
    for k, name in enumerate(r.UNDER[:6]): o.pad(name, THROUGH + 4 * k * beat, 4 * beat, 1.25, 2600, .12); o.drive(name, THROUGH + 4 * k * beat, 4, beat, .6 if k < 2 else .8 if k < 5 else .5, k in (3, 4))
    o.sing([n for n in r.THEME if n[0] < 24], THROUGH, beat, 1.1, 1.3); o.hit(THROUGH + 8 * beat, .5, 'G1'); o.hit(DOWN, 1.2, 'G1')
    # The light stays behind.
    o.pad('Em', GONE_BY, 1.9, .6, 1100, .4); o.pad('A', GONE_BY + 1.9, 1.6, .32, 700, .4)
    for s, note, d, g_ in ((0, 'G5', 1.1, .3), (1.05, 'E5', 1.3, .22), (2.3, 'A4', 1.3, .13)): o.bows.add(strings(note, d, 250, 2600, .15, .5, 6), GONE_BY + s, g_, -.1)
    # ---- safe
    for note, p in (('D3', -.3), ('A3', .3), ('Gb3', 0)): o.bows.add(strings(note, 8.5, 90, 800, 2.4, 3.5, 5), LAUGHS - .8, .15, p)
    for s, note in ((0, 'A4'), (.9, 'D5'), (2.8, 'E5'), (3.6, 'Gb5')): o.keys.add(piano(note, 5, 1.2), LAUGHS + s, .34, .15)
    o.keys.add(piano('D3', 6, 1.3), LAUGHS + .9, .22, -.2); far = m.Track(20 * SR); s = 0
    for q, note, held in l.WALTZ[:19]: far.add(l.fairground(note, held * .5, .01), q * .5, .3)
    speed = np.interp(np.arange(round(11 * SR)) / SR, (0, 3, 8, 11), (.92, .85, .55, .1)); far = a.warp(far.x, speed); far = np.array([band(y, 350, 1800) for y in far]) * swell(T(11), 2.5, 2.5); organ.add(far, 74.2, .15, .6)
    # One note that should not be there.
    d = BREATH - WRONG; o.low.add(strings('Eb1', d + 3, 28, 170, 5, 2.8, 4, .005), WRONG, .3); o.low.add(strings('A1', d + 1, 40, 200, 6, 2, 3, .006), WRONG + 1.6, .1)
    t = T(ROARS - BREATH); o.low.add(np.sin(2 * np.pi * 34 * t) * (.6 + .4 * np.sin(2 * np.pi * .21 * t)) * swell(t, 3, .1), BREATH, .16)
    x = o.mix() + organ.hall(2.4, .4, 150, 4000).x[:, :LONG * SR]; t = np.arange(x.shape[-1]) / SR
    x = x * np.interp(t, (IN, IN + .4, GONE - 2.5, GONE, THROUGH - .1, THROUGH, LANDS - 2, LANDS), (1, .8, .8, 1, 1, 1.1, 1.1, 1))
    x = r.finish(x)
    # Where the hall goes quiet it does so at once, tails and all.
    for since, until in ((SILENCE, CRACK - .02), (GONE, BOOM - .004), (LANDS, LANDS + 1.4)): x *= 1 - np.clip((t - since) / .02, 0, 1) * (t < until)
    last = m.Track(LONG * SR); last.add(drum(30, 2.6, 2.8, 1.8, 2, 1900), ROARS, 1.2); last.add(braam('Eb1', 2), ROARS, .6); last.add(b.horns('A2', 1.3, 2), ROARS, .5); last.add(b.horns('Eb3', 1.3, 2), ROARS, .5)
    x += np.tanh(last.hall(1.5, .3, 40, 4000).x * 1.2) * .8 * np.clip((BLACK - t) / .012, 0, 1); x *= np.where(t < BLACK, 1, 0)
    ring = np.maximum(0, t - BLACK); return x + (np.sin(2 * np.pi * 46 * t) * .13 + np.sin(2 * np.pi * 48.4 * t) * .1 + np.sin(2 * np.pi * 93 * t) * .04) * np.clip(ring / .02, 0, 1) * np.clip((LONG - t) / 1.4, 0, 1) * np.exp(-ring * .4)


# Seconds, from ESCAPE_SHOTS and ESCAPE_BEATS in src/data/escape.ts. By LANDS the first branch breaks, and GONE_BY is where the light is left behind.
SILENCE, CRACK, ROPES, ABOVE, FALLS, SHUT, DIVE, IN, LIGHTS, SAG, THANKS, COVERS, GONE = 2.6, 5.9, (6.9, 7.4, 7.75, 8.), 8.6, (11.7, 13.1, 14.5), 16., 20.6, 22.6, 25.2, 29.6, 34., 38.6, 41.6
BOOM, THROUGH, DOWN, GONE_BY, LANDS, LAUGHS, WRONG, BREATH, ROARS, BLACK = 43.2, 45., 54., 57., 61., 73.2, 77.4, 86.6, 100.5, 101.6


if __name__ == '__main__':
    if '--' in sys.argv: m.pack(sys.argv[sys.argv.index('--') + 1], 'tent-score')
    else:
        m.rng = np.random.default_rng(251)
        m.save('tent-score', score(), sys.argv[1], 0)
