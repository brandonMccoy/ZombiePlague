"""Composes the music of the parking lot boss in src/assets/sounds/music. Like music.py, whose instruments it plays, it is all sums and belongs to nobody else.

    python art/hauler_music.py "scratch folder" [part...]                       composes the parts (needs numpy)
    blender --background --python art/hauler_music.py -- "scratch folder" [part...]   packs them into the game as ogg

A truck stop blues gone bad: twelve bars in E, four times over, in a swinging three to the beat.
hauler-stomp is boots, chains and an engine, hauler-grind the drums and dirty guitars, hauler-frenzy a slide guitar out of its mind.
They stack up as it is worn down. hauler-spasm stutters while limbs burst out of it, and may start anywhere.
hauler-land comes before all of it, hauler-launch is the blow when the limbs fly, and hauler-end closes the piece. Those do not loop.
"""
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import boss_music as b
import music as m
from music import NOTE, SR, T, Track, band, bass, bowed_metal, braam, cello, clang, drum, guitar, hz, noise, saw, strings, take, tick, tones

# 120 beats a minute, three to the beat. 48 bars are 96 seconds, and the spasm is 8 bars.
BEAT, BAR, BARS = .5, 2., 48
TRI, N, SHORT = BEAT / 3, int(96 * SR), int(16 * SR)
CHORDS = ('Em Em Em Em Am Am Em Em B C Em B  ' * 4).split()
# When the lump of limbs stops moving, in seconds after it began to die: HAULER_DEATH in src/data/hauler.ts. And when it lands as it comes in.
FALLS, ERUPTS, LANDS = 5.4, 1.2, 1.9
names = list(NOTE)


def up(note, half):
    k = NOTE[note[:-1]] + 12 * int(note[-1]) + half
    return f'{names[k % 12]}{k // 12}'


def bars():
    """Bar, where it starts, root, chord, which twelve, and where in them."""
    for i, name in enumerate(CHORDS): yield i, i * BAR, tones(name)[0], tones(name), i // 12, i % 12


def pluck(note, d, bright=1., bend=0.):
    """Steel strings over a tin plate. `bend` is how many half steps it is pulled up from below."""
    t = T(d); f = hz(note) * 2 ** (-bend / 12 * np.exp(-t * 16)); w = 2 * np.pi * np.cumsum(f) / SR; x = 0
    for n in range(1, 15):
        x = x + np.sin(w * n * np.sqrt(1 + .00015 * n * n) + 6 * m.rng.random()) * abs(np.sin(np.pi * n * .17)) * n ** (-.75 / bright) * np.exp(-t * (1.6 + .55 * n / bright))
    tin = sum(np.sin(2 * np.pi * f0 * t) * np.exp(-t * 22) for f0 in (410, 690, 1130)) * .12
    return np.tanh((x + tin + band(noise(d), 900, 4000) * np.exp(-t * 120) * .5) * .9) * np.minimum(1, t / .002) * np.minimum(1, (d - t) * 25)


def slide(path, d, dirt=4.):
    """A bottleneck on one string of a broken amplifier. `path` is seconds and notes, and it slides between them."""
    t = T(d); at, to = zip(*[(s, np.log2(hz(n))) for s, n in path])
    f = 2 ** (np.interp(t, at, to) + .012 * np.sin(2 * np.pi * 6.1 * t) * np.clip((t - .25) / .4, 0, 1))
    w = np.cumsum(f) / SR; sides = []
    for _ in 'lr':
        x = sum(2 * ((w * k + m.rng.random()) % 1) - 1 for k in (1, 1.003)) * .5 + noise(d) * .05
        x = np.tanh(band(x, 160, 2600) * dirt)
        sides.append(band(x, 220, 3000) * np.minimum(1, t / .012) * np.clip((d - t) / .12, 0, 1) * np.exp(-t * .35))
    return np.array(sides)


def tack(note, d=1.2):
    """The piano in the corner of a bar, tacks in its hammers and never tuned."""
    t, x = T(d), 0
    for wire in (-.006, .0005, .007):
        for n in range(1, 11):
            x = x + np.sin(2 * np.pi * hz(note) * (1 + wire) * n * np.sqrt(1 + .0005 * n * n) * t + 6 * m.rng.random()) * n ** -.8 * np.exp(-t * (2.2 + .7 * n))
    return (x * .4 + band(noise(d), 1500, 6000) * np.exp(-t * 110) * .4) * np.minimum(1, t / .002) * np.minimum(1, (d - t) * 20)


def air_horn(d, base='E3'):
    """On the roof of the cab. Two trumpets that never agreed."""
    t = T(d); sides = []
    for _ in 'lr':
        x = sum(saw(hz(up(base, k)) * (1 - .03 * np.exp(-t[0] * 9)), t, 3, .003) for k in (0, 3, 6))
        sides.append(np.tanh(band(x, 200, 2600) * .9) * np.minimum(1, t / .06) * np.clip((d - t) / .25, 0, 1))
    return np.array(sides)


def engine(n, rate=20.5):
    """A diesel idling, whose every stroke is a little different. It has whole strokes in the loop, so it meets itself."""
    d = n / SR; t = np.arange(n) / SR; x = np.zeros(n); strokes = round(rate * d)
    knock = [band(noise(.12), 35, 260) * np.exp(-T(.12) * 34) + np.sin(2 * np.pi * 41 * T(.12)) * np.exp(-T(.12) * 20) * .6 for _ in range(6)]
    for k in range(strokes):
        i = (int(k / strokes * n) + np.arange(len(knock[0]))) % n
        x[i] += knock[k % 6] * (1.25 if k % 6 == 0 else .8) * (.9 + .2 * m.rng.random())
    return x * (.8 + .2 * np.sin(2 * np.pi * round(.12 * d) / d * t))


def crack():
    """A joint going the wrong way."""
    t = T(.09); x = 0
    for s in (0, .012, .03): x = x + np.where(t >= s, np.exp(-np.maximum(0, t - s) * 260), 0) * band(noise(.09), 500, 3800)
    return np.tanh(x * 2.2)


def clap():
    t = T(.35); x = sum(np.where(t >= s, np.exp(-np.maximum(0, t - s) * 55), 0) for s in (0, .011, .023))
    return band(noise(.35), 700, 4500) * x


def stomp():
    low, steel, back, drums, far = (Track(N) for _ in range(5))
    low.add(engine(N), 0, .4)
    boot = [drum(47, .7, 1.4, 6, 1.1, 1500) for _ in range(3)]
    # A lick of two bars. Beat, third of it, half steps above the chord, bend.
    LICK = [(0, 0, 0, 0), (0, 2, 0, 0), (1, 0, 3, 1), (1, 2, 5, 0), (2, 0, 6, 1), (2, 2, 5, 0), (3, 0, 3, 0), (3, 2, 0, 0), (4, 0, 0, 0), (4, 2, -2, 0), (5, 0, 0, 0), (6, 2, 3, 1.5), (7, 0, 0, 0)]
    WALK = (0, 0, 7, 7, 9, 9, 10, 7)
    for i, s, root, c, turn, at in bars():
        for beat in range(4):
            here = s + beat * BEAT
            if beat % 2 == 0: drums.add(boot[m.rng.integers(3)], here, .85); drums.add(boot[m.rng.integers(3)], here + 2 * TRI, .3)
            else: drums.add(clap(), here, .55, .15); drums.add(take(clang, .7), here, .1, -.35)
            # Chains dragged behind it.
            for third in range(3): drums.add(tick(5200 + 700 * m.rng.random(), 60), here + third * TRI, .16 if third == 0 else .09 if third == 2 else .05, .5)
            low.add(take(bass, up(root + '1', WALK[beat * 2] - (12 if WALK[beat * 2] > 7 and NOTE[root] > 6 else 0)), TRI * 1.9, 380), here, .55)
            low.add(take(bass, up(root + '1', WALK[beat * 2 + 1] - (12 if WALK[beat * 2 + 1] > 7 and NOTE[root] > 6 else 0)), TRI * 1., 300), here + 2 * TRI, .38)
        for beat, third, half, bend in LICK:
            if beat // 4 == i % 2: steel.add(pluck(up(root + ('2' if NOTE[root] > 6 else '3'), half), .55, 1, bend), s + (beat % 4) * BEAT + third * TRI + m.rng.normal(0, .006), .34 if beat % 4 else .42, -.2)
        for note, p in ((c[0] + '3', -.5), (c[1] + '3', .5), (up(c[0] + '3', 6), 0)): back.add(strings(note, BAR + .8, 120, 900, .5, .7, 5, .009), s - .2, .1 if p else .05, p)
        if at in (3, 7, 11): 
            for k in range(6): back.add(take(tack, c[k % 3] + '4', .9), s + BAR / 2 + k * TRI, .13, .4)
        if at == 0: back.add(air_horn(1.7), s, .2, .1)
    for s, f, p in ((13, 330, -.8), (37, 247, .8), (61, 349, -.7), (85, 311, .8)): far.add(bowed_metal(f, 9), s, .05, p)
    return low.x + steel.hall(1.4, .3).x + back.hall(2.4, .4).x + drums.hall(1.3, .3, 60, 4500).x + far.hall(4, .8, dry=.5).x


def grind():
    drums, axes, iron, lead = (Track(N) for _ in range(4))
    kick = [drum(54, .35, 1.6, 12, .9, 3200) for _ in range(3)]
    snare = [np.tanh(band(noise(.4), 240, 6500) * np.exp(-T(.4) * 14) * 1.4 + drum(170, .4, .5, 17, .6)) for _ in range(4)]
    tom = {f: [drum(f, .6, .8, 8) for _ in range(3)] for f in (70, 88, 108)}
    pick = lambda takes: takes[m.rng.integers(len(takes))]
    # Thirds of a beat across a bar, and half steps above the root.
    RIFF = ({0: 0, 2: 0, 3: 3, 5: 0, 6: 5, 8: 0, 9: 6, 11: 5}, {0: 0, 2: 0, 3: 3, 5: 0, 6: 0, 8: -2, 9: 0})
    BUSY = ({0: 0, 1: 0, 2: 0, 3: 3, 5: 0, 6: 5, 7: 0, 8: 0, 9: 6, 11: 5}, {0: 0, 1: 0, 2: 0, 3: 3, 4: 0, 5: 0, 6: 6, 8: 5, 9: 3, 11: 1})
    for i, s, root, c, turn, at in bars():
        riff = (BUSY if turn in (1, 3) else RIFF)[i % 2]; order = [*riff, 12]; stop = at == 11  # The last bar of twelve breaks off.
        low = root + ('1' if NOTE[root] > 7 else '2')
        for step in range(12):
            here, hard = s + step * TRI + m.rng.normal(0, .003), .85 + .15 * m.rng.random()
            if stop and step >= 6: drums.add(pick(tom[(108, 108, 88, 88, 70, 70)[step - 6]]), here, (.4 + .05 * (step - 6)) * hard, .5 - .2 * (step - 6)); continue
            if step in ((0, 2, 6, 8, 11) if turn % 2 else (0, 5, 6, 8)): drums.add(pick(kick), here, .8 * hard)
            if step in (3, 9): drums.add(pick(snare), here, .5 * hard, .08); iron.add(take(clang, .8), here, .12, -.4)
            if step % 3 != 1: iron.add(tick(4800 if step % 3 else 3700, 65), here, .15 if step % 3 == 0 else .1, .4)
            if step in riff:
                length = min(4, order[order.index(step) + 1] - step)
                axes.add(take(guitar, up(low, riff[step]), round(length * TRI * .98, 4), 5 if step % 3 == 0 else 13), here, .42 if step % 3 == 0 else .34)
            if m.rng.random() < .1: iron.add(take(crack), here, .3, m.rng.uniform(-.8, .8))
        if stop: axes.add(guitar(low, 3 * TRI, 3), s + 6 * TRI, .4)
        # The slide answers at the end of every line.
        if at in (3, 7, 10):
            top = up('E4', (0, 3, 7)[turn % 3])
            lead.add(slide([(0, up(top, -2)), (.12, top), (.7, top), (.95, up(top, -2)), (1.2, up(top, -5)), (1.7, up(top, -5))], 1.8), s + .02, .2, .3)
    return drums.hall(.9, .28, 90, 5000).x + axes.hall(.6, .14).x + iron.hall(1.2, .35).x + lead.hall(1.8, .4).x


def frenzy():
    lead, keys, stabs, drums = (Track(N) for _ in range(4))
    roll = {f: [drum(f, .35, .9, 12) for _ in range(4)] for f in (84, 104, 130)}
    # Twelve bars of slide, two bars to a phrase: seconds and half steps above E4. Every other time it is played an octave of madness higher.
    SONG = [[(0, 0), (.3, 3), (.9, 3), (1.1, 5), (1.7, 6), (2.1, 5), (2.6, 3), (3.3, 0), (3.8, 0)], [(0, 7), (.5, 10), (1.4, 10), (1.6, 12), (2.7, 12), (3, 10), (3.8, 7)],
            [(0, 5), (.2, 8), (1.2, 8), (1.5, 12), (2.4, 12), (2.7, 8), (3.8, 5)], [(0, 12), (.4, 15), (1.3, 15), (1.5, 12), (2.2, 10), (2.7, 7), (3.8, 0)],
            [(0, 11), (1.2, 11), (1.4, 14), (1.9, 14), (2.1, 12), (2.9, 12), (3.1, 8), (3.8, 8)], [(0, 7), (.5, 6), (1, 5), (1.4, 3), (2, 6), (2.6, 11), (3.8, 11)]]
    for i, s, root, c, turn, at in bars():
        if at % 2 == 0:
            path = [(a, up('E4', h + (5 if turn == 3 and h < 8 else 0))) for a, h in SONG[at // 2]]
            lead.add(slide(path, 3.9, 6), s, .4, -.15)
            if turn % 2: lead.add(slide([(a + .04, up(n, -12)) for a, n in path], 3.9, 5), s, .26, .4)
        for step in range(12):
            here, hard = s + step * TRI + m.rng.normal(0, .004), .8 + .2 * m.rng.random()
            keys.add(take(tack, (c[(0, 1, 2)[step % 3]] if step % 4 else up(c[0] + '4', 6)[:-1]) + ('5' if step % 2 else '4'), .6), here, .22 if step % 3 == 0 else .14, .55)
            for k in (0, .5):
                if turn in (1, 3) or step % 3: drums.add(roll[(84, 104, 130)[(step + int(k * 2)) % 3]][m.rng.integers(4)], here + k * TRI, .26 * hard * (1 if k == 0 else .65), (-.6, 0, .6)[step % 3])
            if step in (0, 3, 5, 9): 
                for n, p in ((c[0] + '4', -.6), (c[1] + '4', .6), (c[2] + '4', 0)): stabs.add(take(cello, n, .22, 2600, 9), here, .2, p)
        if at in (0, 4, 8): stabs.add(braam(root + '1', 2.6), s, .34)
        if at in (0, 6): stabs.add(air_horn(.5, 'E3'), s, .26); stabs.add(air_horn(.9, 'E3'), s + 4 * TRI, .26)
        if at in (3, 7, 11): stabs.add(strings(up(c[2] + '4', 1), BAR, 400, 4000, BAR * .9, .06, 6, .015) * (T(BAR) / BAR) ** 2, s, .3)
    return lead.hall(1.6, .3).x + keys.hall(1.2, .3).x + stabs.hall(1.8, .4).x + drums.hall(1., .3, 80, 5000).x


def spasm():
    """The needle stuck in the groove. No bar in it is safe to count."""
    axes, drums, air = (Track(SHORT) for _ in range(3))
    snare = [np.tanh(band(noise(.12), 300, 7000) * np.exp(-T(.12) * 45) * 1.6) for _ in range(4)]
    thump = [drum(60, .25, 1.2, 16, .7) for _ in range(3)]
    s = 0.
    while s < 16 - 1e-6:
        gap = BEAT / (3, 4, 6, 8)[m.rng.integers(4)]; count = round(BEAT / gap); note = ('E2', 'F2', 'E2', 'Bb2')[m.rng.integers(4)]; p = m.rng.uniform(-.7, .7)
        for k in range(count):
            axes.add(take(guitar, note, round(gap * .8, 4), 6), s + k * gap, .4)
            drums.add(snare[m.rng.integers(4)], s + k * gap, .2 + .25 * (k == 0), p)
            if k % 2 == 0: drums.add(thump[m.rng.integers(3)], s + k * gap, .6)
        for _ in range(2): drums.add(crack(), s + m.rng.random() * BEAT, .6, m.rng.uniform(-.9, .9))
        s += BEAT
    t = np.arange(SHORT) / SR
    for f, p in ((659, -.7), (698, .7), (932, -.2), (988, .3)):
        x = saw(round(f * 16) / 16, t, 1) * (.5 + .5 * np.sin(2 * np.pi * round(11.3 * 16) / 16 * t + 6 * m.rng.random()))
        air.add(band(x, 400, 3500), 0, .16, p)
    return axes.hall(.5, .15).x + drums.hall(.8, .3).x + air.hall(1.5, .4).x


def land():
    """A truck that does not brake, and then it is here."""
    x = Track(int(5.5 * SR)); t = T(LANDS); near = t / LANDS
    for base, p in (('E3', -.3), ('E2', .3)):
        x.add(air_horn(LANDS, base) * near ** 2.2 * (1 + .25 * np.sin(2 * np.pi * 5 * t)), 0, .55, p)
    x.add(band(noise(LANDS), 60, 1400) * near ** 3, 0, .5); x.add(saw(28 * 2 ** (near * 1.3), t, 3) * near ** 2, 0, .4)
    x.add(drum(32, 3, 3, 1.5, 2, 1700), LANDS, 1.5); x.add(braam('E1', 3.5), LANDS, .7); x.add(clang(2), LANDS, .4, -.5); x.add(clang(2), LANDS + .05, .35, .5)
    x.add(guitar('E2', 3, .8), LANDS, .4)
    return x.hall(2.2, .35, 60, 4500).x


def launch():
    x = Track(int(2.6 * SR)); t = T(1.4)
    x.add(drum(40, 1.6, 2.8, 3, 1.8, 2500), 0, 1.1); x.add(guitar('E2', 1.4, 2), 0, .4); x.add(clang(1.2), 0, .3, -.5); x.add(clang(1.2), .03, .3, .5)
    # Everything goes past the ears at once.
    for p in (-1, -.4, .4, 1):
        turns = np.cumsum(1500 * 2 ** (-t * (1.8 + m.rng.random()))) / SR
        x.add((band(noise(1.4), 700, 5000) + np.sin(2 * np.pi * turns) * .4) * np.exp(-t * 5) * np.minimum(1, t / .01), .02 + .05 * m.rng.random(), .3, p)
    return x.hall(1.6, .35, 60, 5000).x


def end():
    """It grows faster than it can stand, until it cannot move. Then the engine stops."""
    x = Track(17 * SR); s = ERUPTS; k = 0
    x.add(drum(38, 2, 2.4, 2.4, 1.6, 1600), 0, 1); x.add(braam('E1', 3), 0, .5); x.add(air_horn(1.1), 0, .25)
    while s < FALLS - .02:
        push = (s - ERUPTS) / (FALLS - ERUPTS); gap = max(.045, .42 * (1 - push) ** .8)
        x.add(guitar(up('E2', min(12, int(push * 13))), min(.4, gap * .95), 5), s, .3 + .1 * push)
        x.add(drum(62 + 50 * push, .35, 1, 12, .9), s, .5, (-.6, .6)[k % 2]); x.add(crack(), s + gap * .4, .5 + .4 * push, m.rng.uniform(-.9, .9))
        s += gap; k += 1
    for n, p in (('E4', -.6), ('F4', .6), ('Bb4', 0)):
        t = T(FALLS); x.add(slide([(0, n), (FALLS * .4, up(n, 2)), (FALLS, up(n, 14))], FALLS, 5) * (t / FALLS) ** 1.5 * np.exp(t * .35), 0, .2, p)
    x.add(drum(33, 4, 2.6, 1.3, 1.9, 1400), FALLS, 1.3); x.add(braam('E1', 6), FALLS, .7); x.add(guitar('E2', 5, .5), FALLS, .4); x.add(clang(2.2), FALLS, .3, .4)
    # What is left of the lick, from very far down the road.
    for after, path, d, g in ((2.4, [(0, 'G3'), (.25, 'A3'), (1.1, 'A3'), (1.5, 'G3'), (2.2, 'E3')], 2.4, .55), (5.6, [(0, 'Bb3'), (.3, 'A3'), (.9, 'G3'), (1.5, 'E3'), (3.2, 'E3')], 3.4, .5)):
        x.add(slide(path, d, 2), FALLS + after, g, .25)
    for after, note in ((2.2, 'E2'), (5.4, 'B2'), (9, 'E2')): x.add(pluck(note, 3, .8), FALLS + after, .75, -.3)
    s = 0.
    for k in range(60):  # Slower with every stroke, and then not at all.
        gap = 1 / (20.5 * (1 - k / 62)); t = T(.12)
        x.add(band(noise(.12), 35, 260) * np.exp(-t * 34) + np.sin(2 * np.pi * 41 * t) * np.exp(-t * 20) * .6, FALLS + 1.2 + s, 1.1 * (1 - k / 75)); s += gap
    return x.hall(2.8, .4, 80, 3800).x * np.clip((17 - T(17)) / 3, 0, 1)


PARTS = {'hauler-land': land, 'hauler-stomp': stomp, 'hauler-grind': grind, 'hauler-frenzy': frenzy, 'hauler-spasm': spasm, 'hauler-launch': launch, 'hauler-end': end}
ONCE = ('hauler-land', 'hauler-launch', 'hauler-end')


def compose(name, folder):
    m.rng = np.random.default_rng(list(PARTS).index(name) + 50)
    x = PARTS[name]()
    m.save(name, b.finish_once(x) if name in ONCE else m.finish(x), folder, 0 if name in ONCE else m.WRAP)


if __name__ == '__main__':
    if '--' in sys.argv:
        folder, *names_ = sys.argv[sys.argv.index('--') + 1:]
        m.pack(folder, *(names_ or PARTS))
    else:
        from multiprocessing import Process
        jobs = [Process(target=compose, args=(name, sys.argv[1])) for name in sys.argv[2:] or PARTS]
        for j in jobs: j.start()
        for j in jobs: j.join()
        sys.exit(any(j.exitcode for j in jobs))
