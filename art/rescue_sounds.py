"""Mixes everything that is heard in the film between the second level and the third, except its music, into src/assets/sounds/rescue.

    blender --background --python art/rescue_sounds.py -- "folder with the recordings" [part...]

rescue-film runs from the first picture to three seconds after the last, on the seconds of SHOTS and BEATS in src/data/rescue.ts. rescue-wakes is
the field after the crash. The rest of what they are made of is in the game already.
All recordings are CC0, from https://freesound.org/s/<number>/. Save each one as <number>.ogg:
156678 John Sipos and 571438 nvisiblesound (Black Hawks), 188822 peridactyloptrix, 390647 gladkiy (inside a helicopter), 183656 and 239138 qubodup and
249146 klangfabrik (heavy machine guns), 855248 qubodup and 789222 modusmogulus (bullets passing), 512781 and 512780 iwanPlays, 328846 deleted_user_958643 and
173872 conleec (crows), 616623 TRP and 71417 philberts (wings), 882940 and 886836 Qvantor (alarm, power going), 703247 xkeril, 675850 craigsmith and
784053 thompsonse (wreckage)
"""
import sys
import wave
from pathlib import Path

import aud
import numpy as np

SR, LONG = 44100, 100
HERE = Path(__file__).resolve().parent.parent / 'src/assets/sounds'
rng = np.random.default_rng(7117)
kept = {}


def rec(name):
    """A recording as two channels. Numbers are in the folder, names are sounds of the game."""
    if name not in kept:
        path = SOURCE / f'{name}.ogg' if name.isdigit() else next(p for p in (HERE / f'{name}.ogg', HERE / f'{name}.wav') if p.exists())
        s = aud.Sound(str(path)); rate, _ = s.specs; d = s.data().astype(np.float32); d = d.reshape(len(d), -1)
        x = np.linspace(0, len(d) - 1, int(len(d) * SR / rate)) if rate != SR else None
        if x is not None: d = np.stack([np.interp(x, np.arange(len(d)), d[:, c]) for c in range(d.shape[1])], 1)
        kept[name] = (np.repeat(d, 2, 1) if d.shape[1] == 1 else d[:, :2]).astype(np.float32)
    return kept[name]


def band(a, low, high):
    """Leaves what lies between two pitches, with soft shoulders."""
    n = len(a); f = np.fft.rfft(a, axis=0); hz = np.fft.rfftfreq(n, 1 / SR)[:, None]
    return np.fft.irfft(f * (1 / (1 + (low / np.maximum(hz, 1)) ** 4)) * (1 / (1 + (hz / high) ** 4)), n, axis=0).astype(np.float32)


def cut(name, at=0., long=None, speed=1., low=20, high=18000, rise=.004, fall=.05):
    a = rec(name)[int(at * SR):]
    if long: a = a[:int(long * SR)]
    if speed != 1:
        x = np.arange(0, len(a) - 1, speed); a = np.stack([np.interp(x, np.arange(len(a)), a[:, c]) for c in (0, 1)], 1)
    a = band(a, low, high) if low > 20 or high < 18000 else a.copy()
    r, f = min(int(rise * SR), len(a) // 2), min(int(fall * SR), len(a) // 2)
    if r: a[:r] *= np.linspace(0, 1, r)[:, None] ** 2
    if f: a[-f:] *= np.linspace(1, 0, f)[:, None] ** 2
    return a / (np.abs(a).max() + 1e-6)


def loop(name, at, long, want, **how):
    """`want` seconds out of a piece of `long` seconds, laid over itself without a seam."""
    a = cut(name, at, long, rise=.4, fall=.4, **how); own = len(a) - int(.4 * SR); out = np.zeros((int(want * SR) + len(a), 2), np.float32)
    for i in range(0, int(want * SR), own): out[i:i + len(a)] += a
    return out[:int(want * SR)]


class Mix:
    def __init__(self, seconds): self.a = np.zeros((int(seconds * SR), 2), np.float32)

    def put(self, s, a, gain=1., pan=0.):
        """`pan` runs from -1, all left, to 1."""
        i = int(s * SR); a = a[-i:] if i < 0 else a; i = max(i, 0); a = a[:max(0, len(self.a) - i)]
        self.a[i:i + len(a)] += a * gain * np.array([min(1, 1 - pan), min(1, 1 + pan)], np.float32)

    def swell(self, s, a, points):
        """Points of (second of the film, gain) that the sound follows from `s` on."""
        t = s + np.arange(len(a)) / SR; g = np.interp(t, [p[0] for p in points], [p[1] for p in points]); self.put(s, a * g[:, None].astype(np.float32))


def bend(a, speed):
    """Plays at a speed that changes: a number for every sample."""
    x = np.cumsum(speed); x = x[x < len(a) - 1]
    return np.stack([np.interp(x, np.arange(len(a)), a[:, c]) for c in (0, 1)], 1).astype(np.float32)


def film():
    out, r = Mix(LONG), rng.uniform
    street = lambda kind, n: f'street/{kind}{n}'
    # ---- wind over the roofs, a city that burns far off
    out.swell(0, loop('784053', 4, 40, 58, high=1400), [(0, 0), (.4, .10), (4, .12), (23, .09), (30, .03), (52, .05), (58, 0)])
    out.swell(0, loop('effects/wind1', 0, None, 26), [(0, .10), (8, .22), (12, .22), (23, .08), (26, 0)])
    out.swell(63, loop('effects/wind1', 0, None, 16), [(63, 0), (64, .10), (68.4, .16), (72.4, .2), (75.6, .1), (79, 0)])

    # ---- the dead: a groan behind him, then hundreds, all the way until the door shuts them out
    out.put(1.4, cut(street('roam', 3), high=1800), .10, .5)
    out.put(3.02, cut('street/flesh1', high=6000), .55, .35); out.put(3.06, cut('street/brick2', high=5000), .4, .35)
    for s, k in ((3.85, .4), (4.1, .3), (4.35, .5)): out.put(s, cut(street('flesh', int(r(1, 7))), speed=r(.8, 1.1)), k, r(-.2, .6))
    for _ in range(95): s = 4.6 + 7.6 * r(0, 1) ** .7; out.put(s, cut(street(['flesh', 'brick'][int(r(0, 2))], int(r(1, 5))), speed=r(.7, 1.15), high=6500), r(.10, .34), r(-.8, .8))
    def horde(a, b, each, gain, high=7000, kinds=(('roam', 7), ('chase', 6), ('alert', 4), ('attack', 4))):
        for _ in range(int((b - a) * each)):
            kind, n = kinds[int(r(0, len(kinds)))]; out.put(r(a, b), cut(street(kind, int(r(1, n + 1))), speed=r(.72, 1.08), high=high * r(.35, 1), rise=.02, fall=.2), gain * r(.4, 1), r(-1, 1))
    horde(4.2, 8, 3.5, .16, 3500); horde(7.8, 12.4, 9, .2, 4000); horde(12.2, 16.2, 16, .24); horde(16, 19.4, 15, .24); horde(19.2, 23.2, 15, .30, 6000); horde(23, 27, 10, .22, 5000)
    horde(27, 42.4, 6, .16, 4000); horde(42.4, 52, 10, .24, 6000); horde(52, 54, 5, .08, 2500)
    # What they are together: one low voice under all of them.
    for i in range(1, 8): out.swell(6 + i * .3, loop(street('roam', i), 0, None, 17, speed=.5, high=900), [(6, 0), (12, .05), (16, .08), (22.4, .12), (24, .04), (27, 0)])

    # ---- his own gun, and the click
    hero = [12.2 + i / 9 for i in range(1, 34)] + [16 + i / 9.5 for i in range(1, 18)]
    for i, s in enumerate(hero): out.put(s, cut(f'rifle{i % 4 + 1}', speed=r(.97, 1.03)), .50 if s < 16 else .62)
    for s in hero[::2]: out.put(s + .06, cut(street('flesh', int(r(1, 7)))), .16, r(-.6, .6))
    out.put(17.9, cut('effects/empty1'), .7); out.put(18.22, cut('effects/empty2'), .6)
    # Breath, close, once there is nothing else left.
    for i, s in enumerate((19.5, 20.35, 21.1, 21.8, 22.4)): out.put(s, cut('effects/heart1', high=300), .3 + i * .05)

    # ---- the helicopter: far, over the wall, right above, round him, and gone
    near = loop('156678', 2, 38, 60)
    out.swell(22.4, cut('571438', 6.5, 13.5, high=5000, rise=.5, fall=1), [(22.4, .05), (24.6, .16), (26, .5), (27, .75), (30, .7), (32, .2), (35, 0)])
    out.swell(26, near, [(26, 0), (26.6, .30), (30.3, .52), (30.4, .34), (37.4, .34), (37.45, .46), (41.2, .60), (44.7, .56), (44.8, .40), (47, .40), (47.05, .62), (49.5, .60), (52.6, .42), (52.65, .72), (53.6, .60), (55, .28), (57.3, .10), (57.45, 0)])
    out.swell(26, loop('156678', 6, 30, 31.4, speed=.5, high=140), [(26, 0), (28, .30), (41, .42), (52, .42), (54, .3), (57.4, 0)])
    inside = loop('390647', 150, 40, 40, low=35, high=2600)
    out.swell(57.4, inside, [(57.4, .34), (58, .30), (62.8, .26), (63, 0)])
    out.swell(63, loop('188822', 50, 38, 9.5, high=700), [(63, .07), (66, .10), (68.4, .05), (71.5, .025), (72.4, 0)])
    out.swell(75.6, inside[:int(SR * 2.8)], [(75.6, .34), (78.38, .40), (78.4, 0)]); out.swell(75.6, near[:int(SR * 2.8)], [(75.6, .22), (78.38, .26), (78.4, 0)])
    # It labours, then it howls, and turn after turn sweeps past.
    t = np.arange(int(15.6 * SR)) / SR; swirl = np.sin(np.maximum(t - 9.2, 0) ** 1.5 * 3.2)
    speed = 1 - .05 * np.clip((t - 2) / 3, 0, 1) - .10 * np.clip((t - 7.6) / 2, 0, 1) + .09 * swirl + .03 * np.sin(t * 9) * np.clip((t - 1) / 3, 0, 1) + .22 * np.clip((t - 13.8) / 1.8, 0, 1)
    ill = bend(loop('156678', 4, 36, 22), speed)
    out.swell(78.4, ill, [(78.4, .56), (82.6, .62), (82.62, .34), (85.6, .38), (85.62, .66), (89.4, .56), (89.42, .44), (92.2, .46), (92.22, .24), (93.2, .5), (93.98, .9), (94.02, 0)])
    out.swell(82.6, inside[:int(3 * SR)], [(82.6, .4), (85.6, .4)]); out.swell(89.4, inside[:int(2.8 * SR)], [(89.4, .4), (92.2, .4)])
    whine = bend(loop('886836', .3, 2.4, 8, speed=2.6, low=300, high=5000), np.interp(np.arange(int(7.9 * SR)) / SR, [0, 1.5, 7.9], [1.5, 1.2, .55]))
    out.swell(86, whine, [(86, 0), (86.4, .20), (89.4, .16), (92.2, .10), (93.9, .20), (94, 0)])
    out.put(86.1, cut('886836', 0, 8), .30)

    # ---- the door gun
    def gun(a, b, gain, high=16000, at=0., low=30): out.put(a, loop('249146', .3 + at, 7.6, b - a, high=high, low=low), gain)
    # The first burst lands before it is heard: hiss, meat and stone, then the guns from over the wall.
    for i in range(46): s = 23.0 + i / 15.5; out.put(s, cut('789222', 0, .22, speed=r(.8, 1.4), low=500), .28, r(-.9, .9)); out.put(s + .02, cut(street('flesh', int(r(1, 7))), speed=r(.6, .95)), .34, r(-.9, .9))
    for i in range(20): out.put(23.05 + i / 7, cut(street(['ricochet', 'brick'][i % 2], int(r(1, 4)))), .24, r(-.9, .9))
    gun(23.22, 26.1, .34, 2600); gun(26.1, 30.3, .22, 3600, 1)
    for i in range(5): a = 30.4 + [.0, .95, 2.15, 3.3, 4.5][i] * .62; gun(a, a + .5, .72, 16000, i * .7)
    gun(33.6, 37.35, .74, 16000, .5); gun(37.4, 42.4, .40, 7000, 1); gun(42.4, 44.75, .42, 9000, 0); gun(44.75, 47, .72, 16000, 1.5); gun(47, 52.6, .46, 9000, 0); gun(52.6, 54.3, .46, 7000, 1)
    out.put(33.6, cut('239138', 0, 3.7), .55); out.put(30.4, cut('239138', 0, 3.2), .5)
    for i in range(110): s = r(30.6, 52); out.put(s, cut(street('flesh', int(r(1, 7))), speed=r(.6, 1)), r(.06, .22), r(-.8, .8))
    for i in range(24): out.put(r(34, 51), cut(street(['ricochet', 'brick', 'metal'][i % 3], int(r(1, 4)))), r(.05, .16), r(-.8, .8))
    for i in range(20): out.put(r(34, 52), cut(street(['gore', 'fall'][i % 2], int(r(1, 3)))), r(.08, .2), r(-.7, .7))
    out.put(41.15, cut('street/metal3', speed=.6), .5); out.put(41.2, cut('street/fall2', speed=.6, high=1800), .6)
    out.put(46.4, cut('street/fall1', speed=.9), .4); out.put(46.75, cut('street/metal2', speed=.7), .3)
    out.put(51.4, cut(street('pain', 2), speed=.85), .32, .4)
    gun(77, 78.4, .74, 16000, .5); out.put(77, cut('239138', 0, 1.4), .5); gun(78.4, 82.6, .40, 9000, 1)

    # ---- the cabin, where it is almost quiet
    out.put(58.55, cut('effects/armor1', high=2500), .12); out.put(61.0, cut('effects/armor2', high=2000), .08)

    # ---- crows
    out.put(66.0, cut('71417', .5, .95, low=140), .24, -.3); out.put(66.62, cut('street/wood2', speed=1.3), .16)
    out.put(67.5, cut('512780', speed=.85), .22); out.put(69.35, cut('328846', 11.1, 1.0, speed=.7, low=150), .16); out.put(70.55, cut('328846', 6.9, .7, speed=.62, low=150), .14)
    out.put(71.6, cut('512781', speed=.80, low=120), .95); out.put(71.6, cut('512781', speed=.52, low=90), .5)
    # The whole murder answers.
    angry = lambda at, long, **k: cut('173872', at, long, low=220, rise=.25, fall=.4, **k)
    out.swell(72.3, angry(76, 7), [(72.3, .0), (72.7, .34), (74.6, .72), (75.5, .8), (75.62, .16), (77, .26), (78.38, .5), (78.42, .8), (79.3, .8)])
    for i in range(7): out.put(72.6 + i * .36, cut('616623', 1.2, 3.4, speed=r(.8, 1.3), low=90), .30 + .05 * i, r(-.8, .8))
    for i in range(26): out.put(r(73.4, 75.6), cut('71417', r(0, 13), .5, speed=r(.8, 1.3), low=160), .24, r(-1, 1))
    out.put(75.62, cut('512780', speed=.7), .2, .5)
    out.swell(78.4, angry(72, 9), [(78.4, .75), (82.6, .7), (82.62, .40), (85.6, .42), (85.62, .55), (88, .3), (88.4, 0)]); out.swell(79, angry(35, 13, speed=.8), [(79, .5), (82.6, .5), (82.62, .3), (85.6, .3), (86, .35), (89.4, .2), (92, .1)])
    for i in range(64): out.put(78.7 + 3.9 * r(0, 1) ** .7, cut(street(['flesh', 'gore'][int(r(0, 1.3))], int(r(1, 3))), speed=r(1.1, 1.7)), r(.16, .42), r(-.8, .8))
    for i in range(40): out.put(r(78.6, 85.4), cut('71417', r(0, 13), .4, speed=r(.8, 1.4), low=160), r(.12, .3), r(-1, 1))
    for i in range(9): out.put(r(79.5, 82.5), cut(street('metal', int(r(1, 6))), speed=r(.8, 1.3)), r(.2, .4), r(-.6, .6))

    # ---- the windshield
    for s, g in ((82.8, .55), (83.08, .6), (83.32, .7)): out.put(s, cut('street/flesh3', speed=.7), g); out.put(s, cut('street/glass1', 0, .3, speed=1.3), g * .8); out.put(s, cut('street/fall1', speed=.8), g * .8)
    out.put(83.6, cut('anchor/anchor-glass1'), 1.0); out.put(83.6, cut('street/glass1', speed=.8), .8); out.put(83.6, cut('street/fall3', speed=.6), .8)
    for s in (83.92, 84.02, 84.3, 84.5, 84.8, 85.05): out.put(s, cut(street('flesh', int(r(1, 7))), speed=.8), .5, r(-.5, .5)); out.put(s + .1, cut('512781', speed=r(.8, 1.1), low=150), .3, r(-.6, .6))
    out.put(84.15, cut('effects/hurt3', speed=.85), .4, -.4); out.put(84.95, cut('effects/hurt6', speed=.8), .4, .4)
    alarm = loop('882940', 0, 2.2, 11, low=300, high=3600)
    out.swell(83, alarm, [(83, .16), (85.6, .20), (85.62, .04), (89.4, .03), (89.42, .22), (92.2, .22), (92.22, .02), (94, 0)])

    # ---- the engine, the tail, the gunner
    for s, g, v in ((86, 1, .85), (87.6, .7, 1.1)): out.put(s, cut('effects/explosion2', speed=v), g); out.put(s, cut('street/metal5', speed=.7), g * .6)
    out.put(87.62, cut('675850', 0, 1.9, speed=1.15), .55, .3); out.put(87.6, cut('703247', 0, 1.2, speed=1.2), .5)
    out.swell(86.2, loop('city/city-jet1', 0, None, 10.8, high=3500), [(86.2, .1), (87, .30), (89.4, .3), (89.42, .12), (92.2, .14), (92.25, .10), (94, .3), (96.1, .22), (96.9, 0)])
    out.swell(87.6, loop('effects/wind1', 0, None, 6.4, speed=1.5), [(87.6, .1), (89.4, .3), (89.42, .5), (92.2, .5), (92.22, .1), (94, 0)])
    for s in (89.75, 90.1, 90.5): out.put(s, cut(street('metal', int(r(1, 6))), speed=.9), .3, .4)
    out.put(90.82, cut('effects/death1', speed=.92), .75, .5); out.put(91.2, cut('effects/hurt8', speed=.9), .34, -.4)

    # ---- trees, ground, and the long way through the field
    for i in range(14): out.put(r(92.9, 93.9), cut(street('wood', int(r(1, 6))), speed=r(.6, 1)), .4, r(-.5, .5))
    for name, g, v in (('effects/explosion1', .9, .7), ('703247', 1, .8), ('street/fall4', .8, .45), ('hauler/hauler-land1', .9, .7)): out.put(94, cut(name, speed=v), g)
    out.put(94.05, cut('675850', 14.6, 6, speed=.85, fall=1.6), .62); out.put(94.1, cut('675850', 1.2, 3.2, speed=.7, low=40, high=3000, fall=1.4), .6)
    for i in range(16): s = 94.1 + 1.9 * r(0, 1) ** 1.6; out.put(s, cut(street(['metal', 'brick'][i % 2], int(r(1, 5))), speed=r(.5, .9)), .42 * (96.4 - s) / 2.3, r(-.8, .8))
    out.put(95.75, cut('street/metal4', speed=.6), .16, .3)
    # One breath, and then all of its fuel.
    for name, g, v in (('effects/explosion3', 1.2, .7), ('effects/explosion1', 1, .55), ('city/city-blast1', 1, .8), ('703247', .6, .6)): out.put(96.2, cut(name, speed=v, fall=.8), g)
    out.put(97.2, cut('784053', 1, 2.6, high=500, rise=.3, fall=1.6), .10)
    return out.a


def wakes():
    """Seven seconds and a tail: ears that ring, fire close by, metal that settles, and one crow."""
    out = Mix(10); t = np.arange(10 * SR) / SR
    ring = (np.sin(2 * np.pi * 3100 * t) + .5 * np.sin(2 * np.pi * 3118 * t)) * np.exp(-t * .75) * .05
    out.a += ring[:, None].astype(np.float32)
    out.swell(0, loop('city/city-jet1', 0, None, 10, high=2200), [(0, 0), (1, .05), (3.5, .24), (7, .2), (10, 0)])
    out.swell(0, cut('effects/heart1', high=200), [(0, .5), (9, .5)]); out.put(1.2, cut('effects/heart1', high=200), .6); out.put(2.3, cut('effects/heart1', high=220), .45)
    out.put(2.3, cut('effects/hurt2', speed=.88, high=2600), .34); out.put(4.5, cut('effects/hurt5', speed=.92), .26)
    for s, g in ((1.9, .10), (3.3, .22), (5.3, .15), (6.6, .1)): out.put(s, cut('street/metal4', speed=.5 + s * .03, high=1200 + s * 700), g, .4)
    out.put(6.2, cut('512780', speed=.8, high=2500), .12, -.6)
    return out.a


PARTS = {'rescue-film': film, 'rescue-wakes': wakes}


def main():
    global SOURCE
    folder, *names = sys.argv[sys.argv.index('--') + 1:]
    SOURCE = Path(folder); out = HERE / 'rescue'; out.mkdir(exist_ok=True)
    for name in names or PARTS:
        a = band(PARTS[name](), 24, 17000)
        a[-2 * SR:] *= np.linspace(1, 0, 2 * SR)[:, None] ** 1.5
        # The loudest moments press against the ceiling, softly.
        a = np.tanh(a * 1.15) * .92
        wav = SOURCE / f'{name}.tmp.wav'
        with wave.open(str(wav), 'wb') as w: w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.clip(a, -1, 1) * 32767).astype('<i2').tobytes())
        aud.Sound(str(wav)).write(str(out / f'{name}.ogg'), SR, 2, aud.FORMAT_S16, aud.CONTAINER_OGG, aud.CODEC_VORBIS, 112000)
        wav.unlink()
        m = a.mean(1); print('MIX', name, len(a) / SR, *(f'{i}:{20 * np.log10(np.sqrt((m[i * SR:(i + 1) * SR] ** 2).mean()) + 1e-6):.0f}' for i in range(len(m) // SR)))


main()
