"""Mixes everything that is heard in the film after the seventh level, except its music, into src/assets/sounds/escape/escape-film.ogg.

    blender --background --python art/escape_sounds.py

It runs from the first picture to three seconds after the last, on the seconds of ESCAPE_SHOTS and ESCAPE_BEATS in src/data/escape.ts.
Everything it is made of is in the game already. Two things are made here: the fuse and the groan of the canvas.
The line "Thank you... good night" is src/assets/sounds/escape/night.ogg. Without it the small mouth moves in silence.
"""
import wave
from pathlib import Path

import aud
import numpy as np

SR, LONG = 44100, 105
HERE = Path(__file__).resolve().parent.parent / 'src/assets/sounds'
rng = np.random.default_rng(1886)
kept = {}


def rec(name):
    if name not in kept:
        path = next((p for p in (HERE / f'{name}.ogg', HERE / f'{name}.wav') if p.exists()), None)
        if path is None: raise FileNotFoundError(name)
        s = aud.Sound(str(path)); rate, _ = s.specs; d = s.data().astype(np.float32); d = d.reshape(len(d), -1)
        if rate != SR:
            x = np.linspace(0, len(d) - 1, int(len(d) * SR / rate)); d = np.stack([np.interp(x, np.arange(len(d)), d[:, c]) for c in range(d.shape[1])], 1)
        kept[name] = (np.repeat(d, 2, 1) if d.shape[1] == 1 else d[:, :2]).astype(np.float32)
    return kept[name]


def fast(n):
    """The next length that a Fourier transform likes."""
    return min(2 ** a * b for b in (1, 3, 5, 9, 15) for a in range(30) if 2 ** a * b >= n)


def band(a, low, high):
    """Leaves what lies between two pitches, with soft shoulders."""
    n = fast(len(a)); f = np.fft.rfft(a, n, axis=0); hz = np.fft.rfftfreq(n, 1 / SR)[:, None]
    return np.fft.irfft(f * (1 / (1 + (low / np.maximum(hz, 1)) ** 4)) * (1 / (1 + (hz / high) ** 4)), n, axis=0)[:len(a)].astype(np.float32)


def shape(a, rise, fall):
    r, f = min(int(rise * SR), len(a) // 2), min(int(fall * SR), len(a) // 2); a = a.copy()
    if r: a[:r] *= np.linspace(0, 1, r)[:, None] ** 2
    if f: a[-f:] *= np.linspace(1, 0, f)[:, None] ** 2
    return a / (np.abs(a).max() + 1e-6)


def cut(name, at=0., long=None, speed=1., low=20, high=18000, rise=.004, fall=.05):
    a = rec(name)[int(at * SR):]
    if long: a = a[:int(long * SR)]
    if speed != 1:
        x = np.arange(0, len(a) - 1, speed); a = np.stack([np.interp(x, np.arange(len(a)), a[:, c]) for c in (0, 1)], 1)
    return shape(band(a, low, high) if low > 20 or high < 18000 else a, rise, fall)


def loop(name, want, **how):
    """`want` seconds of a recording laid over itself without a seam."""
    a = cut(name, rise=.4, fall=.4, **how); lap = min(int(.4 * SR), len(a) // 3); own = len(a) - lap; out = np.zeros((int(want * SR) + len(a), 2), np.float32)
    for i in range(0, int(want * SR), own): out[i:i + len(a)] += a
    return out[:int(want * SR)]


def room(a, long=1.6, gain=.35, high=3500):
    """The same with a large place around it."""
    n = int(long * SR); t = np.arange(n) / SR; tail = rng.normal(0, 1, (n, 2)) * (10 ** (-3 * t / long))[:, None]; tail = band(tail.astype(np.float32), 120, high); tail[:int(.018 * SR)] = 0; tail /= np.sqrt((tail ** 2).sum(0))
    m = len(a) + n; f = fast(m); wet = np.fft.irfft(np.fft.rfft(a, f, axis=0) * np.fft.rfft(tail, f, axis=0), f, axis=0)[:m]; out = wet * gain; out[:len(a)] += a
    return out.astype(np.float32)


class Mix:
    def __init__(self, seconds): self.a = np.zeros((int(seconds * SR), 2), np.float32)

    def put(self, s, a, gain=1., pan=0.):
        """`pan` runs from -1, all left, to 1."""
        i = int(s * SR); a = a[-i:] if i < 0 else a; i = max(i, 0); a = a[:max(0, len(self.a) - i)]
        self.a[i:i + len(a)] += a * gain * np.array([min(1, 1 - pan), min(1, 1 + pan)], np.float32)

    def swell(self, s, a, points):
        """Points of (second of the film, gain) that the sound follows from `s` on."""
        t = s + np.arange(len(a)) / SR; g = np.interp(t, [p[0] for p in points], [p[1] for p in points]); self.put(s, a * g[:, None].astype(np.float32))

    def hush(self, a, b, to=0., soft=.03):
        """Holds everything put so far down between two seconds."""
        t = np.arange(len(self.a)) / SR; k = np.interp(t, [a - soft, a, b, b + .004], [1, to, to, 1]); self.a *= k[:, None].astype(np.float32)


def fuse(want):
    """Powder that spits: hiss in shreds, and single grains."""
    n = int(want * SR); t = np.arange(n) / SR; hiss = band(rng.normal(0, 1, (n, 2)).astype(np.float32), 2600, 11000); hiss /= np.abs(hiss).max()
    k = int(want * 50); wob = np.interp(t, np.linspace(0, want, k), .35 + .65 * rng.random(k) ** 2.2); out = hiss * wob[:, None].astype(np.float32) * .6
    grain = np.zeros((n, 2), np.float32)
    for i in rng.integers(0, n - 900, int(want * 34)): k = rng.random() ** 3; grain[i:i + 700] += (rng.normal(0, 1, (700, 2)) * np.exp(-np.arange(700) / (60 + 90 * k))[:, None] * k).astype(np.float32)
    out += band(grain, 900, 9000) * .8
    return out / np.abs(out).max()


def groan(want, low=46):
    """A mast and forty tons of wet canvas that bear on each other: sticks, slips, sticks."""
    n = int(want * SR); t = np.arange(n) / SR; f = np.interp(t, np.linspace(0, want, 9), low * (1 + .5 * rng.random(9))); ph = np.cumsum(f) / SR
    saw = ((ph % 1) ** 7).astype(np.float32) * np.interp(t, np.linspace(0, want, 40), rng.random(40) ** 1.5).astype(np.float32); a = np.stack([saw, np.roll(saw, 260)], 1)
    a = band(a, 70, 900) + band(a, 300, 420) * 3 + band(a, 640, 760) * 2
    return a / np.abs(a).max() * .36


def film():
    out, r = Mix(LONG), rng.uniform
    street = lambda kind, n: f'street/{kind}{n}'
    thud = lambda s, g, v=.7: (out.put(s, room(cut('hauler/hauler-land1', speed=v)), g), out.put(s, cut('street/fall4', speed=v * .7, high=900), g * .8))

    # ---- inside: the fire is everywhere, and grows until the canvas lies on it
    fire = loop('city/city-jet1', 46, speed=.7, high=2400)
    out.swell(0, fire, [(0, .07), (5.4, .09), (11, .16), (16, .30), (18, .22), (20.6, .20), (23.4, .10), (26, .12), (29.6, .22), (33.4, .06), (36.6, .07), (37, .24), (39.9, .22), (40, .07), (41.6, .05), (43.2, .05), (43.4, .3), (44.6, .3), (45, 0)])
    for i in range(3): out.swell(0, loop(f'throw/crackle{i + 1}', 44, speed=r(.8, 1)), [(0, .05), (11, .12), (17, .2), (20.6, .12), (23.4, .05), (29.6, .12), (33.4, .04), (36.6, .05), (37, .15), (40, .04), (43, .03), (44.6, 0)])
    # The crowd, which claps for the last time and stops as if somebody had cut it.
    for i in range(26): out.put(r(0, 2.3), cut(street('flesh', int(r(1, 7))), speed=r(1.2, 1.8), low=300, high=4500), r(.03, .09), r(-.9, .9))
    for i in range(9): out.put(r(-.4, 1.6), room(cut(street('roam', int(r(1, 8))), speed=r(.7, 1), high=2200, fall=.4), 1.8, .5), r(.04, .09), r(-.8, .8))
    out.hush(2.62, 5.88, .22, .12)
    out.swell(3.2, groan(3.4, 34), [(3.2, 0), (4.6, .07), (5.85, .16), (5.95, .05), (6.6, .1)])

    # ---- the pole, and four ropes
    for name, g, v in (('ratking/ratking-snap1', .7, .6), ('street/pole1', .9, .7), ('anchor/anchor-tower-creak1', .3, .8), ('boss/boss-car2', .35, .6)): out.put(5.9, room(cut(name, speed=v), 2.2, .4), g)
    for i in range(12): out.put(5.9 + r(0, .5) ** 1.5, cut(street('wood', int(r(1, 6))), speed=r(.5, 1)), r(.2, .5), r(-.6, .6))
    out.swell(6.1, groan(34, 40), [(6.1, .3), (8.6, .2), (10.8, .14), (15.6, .14), (20.6, .10), (23.4, .07), (29.4, .10), (30.6, .34), (33.3, .26), (33.5, .09), (37, .3), (39, .2), (40, 0)])
    for s, p in ((6.9, -.6), (7.4, .5), (7.75, -.3), (8.0, .7)):
        out.put(s, cut('ratking/ratking-whip1', speed=.8), .6, p); out.put(s, cut('anchor/anchor-wire1', speed=.7), .3, p); out.put(s + .12, cut('anchor/anchor-swish1', speed=.9), .3, -p)
    out.put(8.7, cut('effects/hurt2', speed=.95, low=200), .10); out.put(9.1, room(cut('anchor/anchor-tower-creak1', speed=.6, long=2.2, fall=.8)), .26)
    out.swell(8.6, loop('effects/wind1', 2.4, speed=.6, high=700), [(8.6, .1), (10.6, .4), (10.8, .1)])

    # ---- running
    step = 0
    for s in np.arange(10.9, 15.6, .31): step += 1; out.put(s, cut('player/footing1' if step % 3 else 'effects/move1', speed=r(.9, 1.1), high=5000), .20, .1 * (-1) ** step)
    for s in np.arange(11.2, 23, .62): out.put(s, cut('effects/hurt5', speed=1.25, low=350, high=4500), .05 if s < 18 else .08)
    for i, s in enumerate((11.7, 13.1, 14.5)):
        out.swell(s - .7, cut('attendant/attendant-swing1', speed=.45, high=2500), [(s - .7, 0), (s, .5), (s + .2, 0)])
        for name, g, v in (('effects/explosion2', .55 + i * .1, .7), ('ratking/ratking-slam1', .5, .7), ('throw/bottle1', .3, .6), ('street/fall4', .7, .5)): out.put(s, room(cut(name, speed=v), 1.4, .3), g, (-.3, .35, -.1)[i])
        out.put(s, cut('pumper/pumper-lit1', speed=.8), .5)
    out.put(16.0, room(cut('effects/explosion1', speed=.6)), .9); out.put(16.0, cut('pumper/pumper-lit1', speed=.6), .8); out.put(16.05, cut('city/city-falls2', speed=.6), .5)
    out.put(16.9, cut('effects/hurt7', speed=.95), .22)
    # He sees it: all of it sinks for a moment.
    for s in (18.7, 19.5, 20.2): out.put(s, cut('effects/heart1', high=240), .55)

    # ---- into the barrel
    for i, s in enumerate(np.arange(20.62, 21.4, .28)): out.put(s, cut('player/footing1', speed=r(.9, 1.1)), .26)
    out.put(21.42, cut('ratking/player-leap1'), .4); out.put(22.16, cut(street('metal', 2), speed=.6), .5); out.put(22.2, cut('effects/hurt3', speed=1), .25)
    out.put(22.36, room(cut('ratking/ratking-joins1', speed=1.2, high=3000), .5, .8, 1800), .25); out.put(22.62, room(cut(street('metal', 4), speed=.45, high=1600), .9, .9, 1500), .7)
    # Breath in an iron pipe, for as long as the fuse is in the picture.
    for i, s in enumerate((23.6, 24.6, 26.4, 27.3, 28.2, 29.0, 40.1, 40.75)): out.put(s, room(cut('effects/hurt5', speed=1.05, low=250, high=2600), .4, 1.2, 1500), .10)
    line = fuse(16.6)
    out.swell(25.2, line, [(25.2, .5), (25.5, .32), (29.55, .36), (29.65, .06), (33.3, .05), (33.5, .035), (37, .05), (39.95, .05), (40.02, .42), (41.55, .5), (41.6, 0)])
    out.put(25.2, cut('pumper/pumper-lit1', speed=1.6, low=400), .3)
    for i, s in enumerate((26.6, 27.7, 28.8)): out.put(s, cut('effects/heart1', high=200), .4 + .06 * i)

    # ---- the roof comes down on him
    for s, g in ((30.2, .4), (31.7, .5), (32.8, .55)): out.put(s, room(cut('anchor/anchor-tower-creak1', speed=.55, long=1.6, fall=.8)), g * .5); thud(s + .3, g * .3, .6)
    try: out.put(34.0, room(cut('escape/night', low=140, fall=.2), .9, .25), .85)
    except FileNotFoundError: print('NOTE the line of the small face is not there yet')
    out.swell(36.9, cut('attendant/attendant-swing2', speed=.3, high=1400), [(36.9, 0), (38.5, .6), (39, 0)]); out.swell(36.8, loop('effects/wind1', 2.6, speed=.55, high=600), [(36.8, 0), (38.5, .6), (39.4, 0)])
    thud(38.6, .75, .5); out.put(38.62, cut('city/city-falls1', speed=.55, high=3000), .5); out.put(38.9, cut('hauler/hauler-heap1', speed=.6, high=1500), .4)
    for i in range(6): out.put(38.7 + i * .2, cut(street('wood', int(r(1, 6))), speed=.6, high=2500), .14, r(-.6, .6))

    # ---- one second and a half of nothing, and then
    out.hush(41.62, 43.19, .035, .02)
    out.put(42.55, cut('effects/heart1', high=200), .5)
    for name, g, v in (('effects/explosion3', 1.3, .62), ('city/city-blast1', 1.2, .75), ('effects/explosion1', 1.1, .5), ('shotgun1', .9, .5), ('street/fall4', 1, .35)): out.put(43.2, room(cut(name, speed=v, fall=.8), 2.4, .3), g)
    out.swell(43.3, loop('effects/wind1', 1.8, speed=1.8), [(43.3, .2), (45, .7), (45.05, .2), (45.1, 0)])

    # ---- through the roof, and everything slows down
    out.put(44.98, cut('ratking/ratking-rip1', speed=.55), .9); out.put(44.98, cut('hauler/hauler-tear2', speed=.5), .8); out.put(45, cut('effects/explosion2', speed=.4, high=1500, fall=1), .9)
    slow = loop('city/city-jet1', 6.4, speed=.32, high=600); out.swell(45, slow, [(45, .6), (46, .34), (49.4, .24), (50.6, .4), (51.2, 0)])
    out.swell(45, loop('effects/wind1', 6.2, speed=.42, high=900), [(45, 0), (46.2, .30), (49.6, .30), (50.5, .6), (50.7, .1), (51.2, 0)])
    for s, g in ((46.0, .6), (47.4, .55), (48.8, .5), (50.0, .5)): out.put(s, cut('effects/heart1', speed=.7, high=160), g)
    out.swell(49.8, cut('effects/wind1', speed=1.6), [(49.8, 0), (50.5, .5), (50.8, 0)])

    # ---- from far: it folds, and a second later the ground says so
    out.swell(50.6, loop('city/city-jet1', 10.2, speed=.6, high=1300), [(50.6, .16), (53.6, .22), (54.1, .7), (55.5, .5), (57.2, .3), (59, .16), (60.8, 0)])
    out.swell(50.6, groan(3.6, 30), [(50.6, .2), (53.6, .44), (54.1, 0)]); out.swell(51.6, cut('attendant/attendant-swing2', speed=.18, high=700), [(51.6, 0), (53.9, .7), (54.2, 0)])
    for name, g, v in (('effects/explosion1', 1.1, .42), ('hauler/hauler-land1', 1, .4), ('anchor/anchor-tower-fall1', .9, .7), ('city/city-falls3', .7, .5)): out.put(54.0, room(cut(name, speed=v, high=5000, fall=1), 3, .4, 1800), g)
    for i in range(18): out.put(54.1 + 2.4 * r(0, 1) ** 1.4, cut(street(['wood', 'metal'][i % 2], int(r(1, 5))), speed=r(.45, .8), high=3000), r(.08, .24), r(-.9, .9))
    out.swell(54.4, loop('effects/wind1', 3, speed=.5, high=500), [(54.4, 0), (55.4, .6), (57.2, 0)])

    # ---- over the fence, down through the trees
    out.swell(57.1, loop('effects/wind1', 6, speed=1.35), [(57.1, .3), (58.6, .5), (60.8, .7), (62.6, .8), (62.7, .3), (63.1, 0)])
    out.put(58.3, cut('effects/hurt9', speed=.9), .22); out.put(60.85, cut('effects/hurt4', speed=.95), .26)
    for i, s in enumerate((61.0, 61.5, 62.1)):
        for k in range(4): out.put(s + k * .035, cut(street('wood', int(r(1, 6))), speed=r(.6, 1.1)), .5, r(-.6, .6))
        out.put(s, cut('ratking/ratking-snap1', speed=.9 - i * .1), .4); out.put(s + .04, cut(f'effects/hurt{i + 1}', speed=.95), .3)
    out.put(63.1, cut('street/fall3', speed=.8), .9); out.put(63.1, cut('street/brick2', speed=.6), .7); out.put(63.12, cut('player/tumble1'), .5); out.put(63.16, cut('effects/hurt8'), .5)
    for i in range(7): out.put(63.3 + i * .13, cut(street('brick', int(r(1, 5))), speed=r(.8, 1.3)), .16, r(-.4, .4))
    out.put(64.58, cut('ratking/ratking-splash1', speed=.9), .9); out.put(64.6, cut('beasts/splash1', speed=.8), .8); out.put(64.62, cut('street/flesh3', speed=.6), .4)
    # Under water for a moment.
    out.swell(64.9, loop('ratking/ratking-drips1', 3, speed=.5, high=500), [(64.9, .3), (65.8, .2), (67, .05)])

    # ---- the night: insects would be too kind, so there is only wind in the trees, and a fire a long way off
    out.swell(62.6, loop('effects/wind1', 39, speed=.7, high=1500), [(62.6, 0), (65, .06), (71, .08), (77, .10), (85, .05), (89, .02), (91, .03), (100, .02), (101.6, 0)])
    out.swell(64.6, loop('city/city-jet1', 30, speed=.5, high=420), [(64.6, .05), (71, .12), (77, .11), (84, .03), (90, .01), (94.6, 0)])
    out.swell(66.8, loop('ratking/ratking-drips1', 9), [(66.8, .1), (71, .12), (75.8, 0)])
    for i, s in enumerate((66.4, 67.1, 67.9, 68.6, 69.4, 70.2)): out.put(s, cut(f'ratking/player-wade{i % 4 + 1}', speed=r(.85, 1), high=6000), .38 - i * .04); out.put(s + .3, cut('player/footing1', speed=.7, high=1400), .12)
    out.put(66.0, cut('effects/hurt6', speed=.8), .34); out.put(68.1, cut('effects/hurt5', speed=.85), .24); out.put(69.7, cut('effects/hurt2', speed=.8), .18)
    out.put(72.0, cut('street/fall1', speed=.9, high=2500), .4); out.put(72.05, cut('effects/hurt5', speed=.75), .22)
    laugh(out)

    # ---- something is wrong
    out.put(80.6, cut('anchor/anchor-tower-creak1', speed=1.7, low=300, high=2000), .03, -.5); out.put(83.2, cut(street('metal', 4), speed=.5, high=1400), .05, -.5)
    # He holds his breath, and something else does not.
    out.hush(87.0, 90.99, .55, .4)
    for s, v, g in ((86.6, .62, .34), (89.0, .58, .5), (91.3, .6, .42), (93.7, .58, .44), (96.0, .56, .5), (98.4, .55, .56)):
        out.put(s, room(cut('boss/boss-growl2', speed=v, high=700, rise=.5, fall=.9, long=1.4), .8, .5, 900), g * .5); out.put(s, cut('ratking/ratking-breath2', speed=v, high=1500, rise=.3, fall=.6, long=1.5), g * .45)
    for i, s in enumerate((91.8, 93.0, 94.3, 95.6)): out.put(s, cut(f'hauler/hauler-step{i + 1}', speed=.8, high=500), .30 + .05 * i); out.put(s + .02, cut('player/footing1', speed=.6, high=3000), .20)
    out.put(92.3, cut('ratking/ratking-drips1', 0, 1.2, high=3000), .06); out.put(96.3, cut('beasts/gator-growl2', speed=.75, high=1800, fall=.6), .30)
    for i, s in enumerate((97.5, 98.15, 98.7, 99.2, 99.65, 100.05)): out.put(s, cut('effects/heart1', high=220), .5 + .07 * i)
    for s in (97.6, 98.6, 99.5): out.put(s, cut('effects/hurt5', speed=1.35, low=500, high=5000, fall=.3), .09)
    # The roar is three throats and one slammed door.
    out.put(100.18, cut('beasts/gator-growl1', speed=.9), .4)
    for name, g, v in (('boss/boss-roar1', 1.2, .92), ('hauler/hauler-roar2', .8, 1.05), ('beasts/deer-roar1', .7, .6), ('boss/boss-roar3', .7, .6)): out.put(100.45, cut(name, speed=v, rise=.02, fall=.1), g)
    # Black. What is left is the place, not the animal.
    t = np.arange(len(out.a)) / SR; k = np.interp(t, [101.6, 101.63], [1, 0]).astype(np.float32); left = out.a[int(100.6 * SR):int(101.6 * SR)].copy(); out.a *= k[:, None]
    tail = room(shape(left, .2, .02), 2.8, 1.0, 1300)[len(left):]; out.put(101.6, tail / (np.abs(tail).max() + 1e-6) * shape(np.ones_like(tail), .002, 1.5), .34)
    return out.a


def laugh(out):
    """Short breaths pushed out of a sore chest, a cough between them, until he hears it."""
    r = rng.uniform
    for start, n, g in ((73.2, 5, .24), (75.2, 6, .28), (77.7, 5, .15), (80.0, 4, .11), (82.5, 5, .10), (85.2, 4, .16)):
        for i in range(n): out.put(start + i * r(.17, .2), cut('effects/hurt7', 0, .17, speed=1.18 - i * .035 + r(-.02, .02), low=180, high=4200, rise=.02, fall=.09), 2.3 * g * (1 - i * .09), .1)
        out.put(start + n * .2 + .1, cut('effects/hurt5', speed=1.2, low=500, fall=.3), g * .3)
    out.put(74.5, cut('effects/hurt1', speed=.9, high=3000), .12)


def main():
    out = HERE / 'escape'; out.mkdir(exist_ok=True)
    a = band(film(), 24, 17000); a[-2 * SR:] *= np.linspace(1, 0, 2 * SR)[:, None] ** 1.5
    a = np.tanh(a * 1.15) * .92
    wav = out / 'film.tmp.wav'
    with wave.open(str(wav), 'wb') as w: w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.clip(a, -1, 1) * 32767).astype('<i2').tobytes())
    aud.Sound(str(wav)).write(str(out / 'escape-film.ogg'), SR, 2, aud.FORMAT_S16, aud.CONTAINER_OGG, aud.CODEC_VORBIS, 112000)
    wav.unlink()
    m = a.mean(1); print('MIX', len(a) / SR, *(f'{i}:{20 * np.log10(np.sqrt((m[i * SR:(i + 1) * SR] ** 2).mean()) + 1e-6):.0f}' for i in range(len(m) // SR)))


main()
