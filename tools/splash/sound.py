"""Composes the splash film's music and lays its sounds, each on the frame that shows it.
    blender --background --python tools/splash/sound.py -- decode <scratch>   turns the game's own recordings into wav
    python tools/splash/sound.py <scratch>                                     composes music.wav, sfx.wav and mix.wav (needs numpy)
    blender --background --python tools/splash/sound.py -- pack <scratch>     packs both into src/assets/sounds/splash as ogg
The instruments are those of art/music.py, so the film sounds like the rest of the game."""
import sys, wave
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
SOUNDS, OUT = ROOT / 'src/assets/sounds', ROOT / 'src/assets/sounds/splash'
SR, LONG = 44100, 13
USED = ['street/' + n for n in 'alert1 alert2 alert3 alert4 attack1 attack2 attack3 attack4 chase1 chase2 chase3 chase4 chase5 chase6 die1 die2 die3 die4 fall1 fall2 fall3 flesh1 flesh2 flesh3 flesh4 flesh5 flesh6 gore1 gore2 metal1 metal3 metal5 brick1 brick3 glass1 roam1 roam2 roam3 roam4 roam5 roam6'.split()] \
    + ['dog/' + n for n in 'dog-attack1 dog-attack3 dog-snarl2 dog-yelp1 dog-growl2 dog-bark2'.split()] + ['effects/' + n for n in 'explosion1 explosion3 hurt2 hurt4 hurt6 heart1 draw2 move1 shove1'.split()] \
    + ['matron/crawler-chase1', 'matron/crawler-chase3', 'bloater/gurgle1']
SHOTS = {'wall': 38, 'face': 20, 'dog': 24, 'grab': 26, 'blast': 32, 'stand': 46, 'swarm': 78}

if '--' in sys.argv:
    import aud
    job, folder = sys.argv[sys.argv.index('--') + 1:]; folder = Path(folder)
    if job == 'decode':
        for n in USED: aud.Sound(str(SOUNDS / f'{n}.ogg')).write(str(folder / (n.replace('/', '-') + '.wav')), SR, 2, aud.FORMAT_S16, aud.CONTAINER_WAV, aud.CODEC_PCM, 0)
    else:
        OUT.mkdir(exist_ok=True)
        for n in ('music', 'sfx'):
            aud.Sound(str(folder / f'{n}.wav')).write(str(OUT / f'{n}.ogg'), SR, 2, aud.FORMAT_S16, aud.CONTAINER_OGG, aud.CODEC_VORBIS, 128000); print('packed', n, (OUT / f'{n}.ogg').stat().st_size // 1024, 'KB')
    sys.exit()

import numpy as np
sys.path.insert(0, str(ROOT / 'art')); sys.dont_write_bytecode = True
import music as M
from music import Track, T, band, drum, guitar, strings, cello, piano, braam, clang, tick, noise, bowed_metal, rms, hz
M.SR, M.SECONDS, M.N = SR, LONG, SR * LONG
rng = M.rng = np.random.default_rng(5)
folder = Path(sys.argv[1])
CUT, n = {}, 0
for k, v in SHOTS.items(): CUT[k] = n / 30; n += v
END = n / 30
on = lambda shot, frame: CUT[shot] + (frame - 1) / 30
BANG, FIRE, SWARM, TITLE = on('blast', 7), on('stand', 43), CUT['swarm'], 8.85


def score():
    drums, iron, axes, brass, bows, keys, low = (Track() for _ in range(7))
    kick = [drum(52, .45, 1.6, 9, .8, 3000) for _ in range(3)]; toms = [drum(f, .7, .8, 7) for f in (66, 80, 97)]
    snare = [np.tanh(band(noise(.4), 250, 6500) * np.exp(-T(.4) * 15) * 1.3 + drum(165, .4, .5, 18, .6)) for _ in range(3)]
    # Every shot is a bar of its own, cut into steps of about a tenth of a second, so each cut lands on a beat.
    for shot, steps, root, bow in (('wall', 12, 'E2', 'E4'), ('face', 6, 'E2', 'G4'), ('grab', 8, 'F2', 'C5'), ('blast', 2, 'B1', 'Eb5'), ('swarm', 24, 'C2', 'E5')):
        a = CUT[shot]; d = (BANG - a if shot == 'blast' else SHOTS[shot] / 30) / steps
        for q in range(steps):
            at = a + q * d; hard = .85 + .15 * rng.random()
            r = 'B1' if shot == 'swarm' and q >= 12 else root
            if q in (0, 3, 6, 8, 10) or shot == 'swarm' and q % 2 == 0: drums.add(kick[q % 3], at, .8 * hard)
            if q in (4, 10) or shot == 'blast': drums.add(snare[q % 3], at, .45 * hard, .1); iron.add(clang(), at, .13, -.4)
            if q % 3 == 2 or shot == 'swarm': drums.add(toms[q % 3], at, .4 * hard, (.5, -.5)[q % 2])
            iron.add(tick(5200 if q % 2 else 3900, 80), at, .13, .35)
            axes.add(guitar(r, d * 1.05, 16 if q % 3 else 6), at, .4 if q % 3 else .5)
            if shot == 'swarm' and q % 4 == 0: bows.add(strings(('C4', 'E4', 'Gb4', 'B4', 'Eb4', 'Gb4')[q // 4], d * 4.3, 90, 2600, .1, .1, 7, .012), at, .4)
            if shot != 'wall' or q >= 6:
                note = bow if q % 4 else {'E4': 'B4', 'G4': 'F4', 'C5': 'B4', 'E5': 'F5', 'Eb5': 'Eb5'}[bow]
                bows.add(cello(note, d * 1.6, 2600, 10), at, .16, (-.55, .55)[q % 2])
    for shot, root, g in (('wall', 'E1', .6), ('grab', 'F1', .34), ('swarm', 'C1', .5)): brass.add(braam(root, 2.4), CUT[shot], g); drums.add(drum(38, 1.6, 2.2, 2.6, 1.4, 1200), CUT[shot], .7)
    # The dog hangs in the air: the band holds its breath.
    a = CUT['dog']; drums.add(drum(34, 1.6, 1.6, 2.4, 1., 700), a, .9); axes.add(guitar('E2', .8, 1.5), a, .3)
    low.add(strings('B3', .85, 90, 1500, .75, .05, 7, .02), a, .5); low.add(strings('F4', .85, 90, 2400, .8, .03, 7, .02), a, .3)
    # After the blast nothing is left but a drone, the piano and one cello.
    t = T(SWARM - BANG + .3); drums.add(drum(30, 3, 2.6, 1.5, 1.2, 600), BANG, 1.1)
    low.add(sum(np.sin(2 * np.pi * f * t) * g for f, g in ((41.2, .8), (41.5, .5), (82.4, .4), (82.8, .3))) * np.minimum(1, t / .3) * np.clip((t[-1] - t) / .3, 0, 1), BANG, .3)
    a = CUT['stand']
    for i, (note, g) in enumerate((('E3', .8), ('B3', .6), ('G4', .9), ('Gb4', .7))): keys.add(piano(note, 3, 1.2), a + .02 + i * .33, .42 * g, -.2)
    bows.add(strings('B2', FIRE - a + .1, 80, 1300, .5, .1), a, .5); bows.add(strings('E3', .85, 80, 2600, .8, .04, 7, .012), FIRE - .85, .5)
    drums.add(drum(48, .5, 1.2, 8, .6, 1500), on('stand', 22), .5); drums.add(drum(48, .5, 1.2, 8, .6, 1500), on('stand', 33), .65)
    # The title, in E minor, which is where the menu's music begins.
    for f in (43, 46): drums.add(kick[0], on('stand', f), .9)
    a = TITLE
    drums.add(drum(38, 2.4, 2.2, 1.9, 1.4, 1200), a, 1.); brass.add(braam('E1', 3.2), a, .7); axes.add(guitar('E2', 2.8, .5), a, .55); iron.add(clang(1.6), a, .2, .3)
    for note, g in (('E2', .8), ('B2', .6), ('E3', .6), ('G3', .6), ('B3', .5)): keys.add(piano(note, 3.2, 1.), a, .3 * g)
    low.add(strings('G3', 3., 80, 900, .1, 2.6), a, .3); low.add(strings('B3', 3., 80, 900, .1, 2.6), a, .25)
    return drums.hall(1.1, .3, 90, 5000).x + iron.hall(1.6, .4).x + axes.hall(.7, .15).x + brass.hall(1.8, .35).x + bows.hall(1.4, .35).x + keys.hall(2.4, .5).x + low.hall(1.6, .3).x


def wav(name):
    with wave.open(str(name)) as w:
        x = np.frombuffer(w.readframes(w.getnframes()), '<i2').reshape(-1, w.getnchannels()).T / 32768; r = w.getframerate()
    x = x.mean(0)
    return np.interp(np.arange(0, len(x), r / SR), np.arange(len(x)), x) if r != SR else x


def sounds():
    near, far, after = Track(), Track(), Track()
    def get(name, pitch=1., top=None, long=None, fade=.05):
        p = folder / (name.replace('/', '-') + '.wav'); x = wav(p if p.exists() else SOUNDS / f'{name}.wav')
        # Recordings begin with a little silence. Without it they meet the picture.
        loud = np.nonzero(np.abs(x) > .08 * np.abs(x).max())[0][0]; x = x[max(0, loud - 200):] / np.abs(x).max()
        if pitch != 1: x = np.interp(np.arange(0, len(x) - 1, pitch), np.arange(len(x)), x)
        if top: x = band(x, 0, top)
        if long: x = x[:int(long * SR)]
        return x * np.minimum(1, (len(x) - np.arange(len(x))) / (fade * SR))
    def shot(at, gain=.8, pan=0., pitch=1., k=[0]):
        k[0] += 1; near.add(get(f'rifle{k[0] % 4 + 1}', pitch * rng.uniform(.97, 1.03)), at, gain, pan); near.add(drum(58, .22, 2., 16, .5, 1500), at, gain * .45)
    street = lambda k: f'street/{k}'
    # The horde, all through: voices from every side.
    voices = [street(v) for v in 'chase1 chase2 chase3 chase4 chase5 chase6 alert1 alert2 alert3 alert4 attack1 attack2 attack3 roam3 roam5'.split()] + ['matron/crawler-chase1', 'matron/crawler-chase3']
    at = 0.
    while at < BANG - .3:
        close = .5 if CUT['grab'] < at else .34
        far.add(get(voices[rng.integers(len(voices))], rng.uniform(.88, 1.1), None, BANG + .1 - at), at, rng.uniform(.6, 1.) * close, rng.uniform(-.9, .9)); at += rng.uniform(.09, .16)
    at = SWARM - .25
    while at < TITLE:
        far.add(get(voices[rng.integers(len(voices))], rng.uniform(.85, 1.05), None, 1.4), at, rng.uniform(.6, 1.) * (.3 + .25 * (at - SWARM) / (TITLE - SWARM)), rng.uniform(-.9, .9)); at += rng.uniform(.06, .11)
    near.add(get(street('alert2'), .92), 0, .6, -.3)
    for f in [*range(5, 14, 3), *range(18, 39, 3)]: shot(on('wall', f), .75, .15)
    for i, h in enumerate((.28, .75, 1.0)): near.add(get(street(f'flesh{i + 1}')), CUT['wall'] + h, .5, (-.4, .1, 0)[i]); near.add(get(street(f'die{i + 1}'), 1, None, .8), CUT['wall'] + h + .03, .45, (-.4, .1, 0)[i])
    for f in range(2, 21, 3): shot(on('face', f), .85, -.2 + .02 * f)
    near.add(get('effects/hurt4', .95), on('face', 6), .5)
    # Slowed down, so everything sounds deeper.
    near.add(get('dog/dog-attack1', .72), CUT['dog'], .9, .4); near.add(get('dog/dog-snarl2', .8), CUT['dog'] + .05, .6, .5)
    shot(on('dog', 10), 1., -.2, .62); near.add(get('street/gore1', .75), on('dog', 10), .8, .2); near.add(get('dog/dog-yelp1', .7), on('dog', 11), .7, .5); shot(on('dog', 17), .9, -.2, .66)
    near.add(get('street/attack2', 1.0, None, .75), CUT['grab'], .95, .3); near.add(get('street/attack4', 1.1, None, .5), CUT['grab'] + .22, .7, .3); near.add(get('effects/shove1'), CUT['grab'], .7); near.add(get('effects/move1'), CUT['grab'] + .25, .5); near.add(get('effects/hurt6', .95), CUT['grab'] + .12, .55, -.2)
    for f in (19, 22, 25): shot(on('grab', f), .95, .1)
    near.add(get('street/gore2'), on('grab', 19), .8, .2); near.add(get('street/die4', 1, None, .6), on('grab', 20), .4, .3)
    for i, f in enumerate(range(1, 79, 3)): shot(on('swarm', f), .75 * min(1, max(.1, (8.9 - on('swarm', f)) / 1.5)), .5 * np.sin(i * .6))
    for i, h in enumerate((.3, .8, 1.4)): near.add(get(street(f'flesh{i + 4}')), CUT['swarm'] + h, .5, (.6, -.5, .1)[i]); near.add(get(street(f'die{i + 1}'), .95, None, .7), CUT['swarm'] + h, .4, (.6, -.5, .1)[i])
    near.add(get('dog/dog-bark2'), CUT['swarm'] + .15, .5, .8); near.add(get('dog/dog-growl2'), CUT['swarm'] + .6, .5, -.8)
    near.add(get('effects/hurt2'), CUT['blast'] + .02, .4)
    # The blast takes the hearing with it.
    near.add(get('effects/explosion1', .85), BANG, 1.5); near.add(get('effects/explosion3', .7), BANG + .02, 1.1, -.3); near.add(drum(34, 1.8, 2.4, 2.2, 1.6, 900), BANG, 1.1)
    for name, d, p in (('glass1', .16, .7), ('brick1', .45, -.6), ('metal1', .55, .6), ('brick3', .7, .3), ('metal5', .85, -.5), ('fall1', .62, -.4), ('fall2', .8, .5), ('fall3', .95, .1)): after.add(get(street(name), .9, 1600), BANG + d, .5, p)
    t = T(2.3); after.add((np.sin(2 * np.pi * 3950 * t) + .6 * np.sin(2 * np.pi * 3985 * t)) * np.minimum(1, t / .08) * np.exp(-t * 1.6), BANG + .12, .035)
    # What he hears on his knee: his heart, his breath, and that they are still coming.
    for i, name in enumerate(('roam1', 'roam2', 'roam4', 'roam6', 'chase2', 'alert3')): after.add(get(street(name), rng.uniform(.85, .95), 500 + 260 * i, FIRE + .1 - CUT['stand'] - i * .18), CUT['stand'] - .1 + i * .18, .3 + .07 * i, rng.uniform(-.8, .8))
    for d in (.0, .5, 1.): after.add(drum(46, .3, .5, 13, .1, 200), CUT['stand'] + d, .55); after.add(drum(42, .3, .5, 14, .1, 200), CUT['stand'] + d + .17, .4)
    # Breath: in, and out.
    for d, l, lo, hi, g in ((.08, .42, 900, 3600, .11), (.55, .5, 350, 2100, .15)): b = T(l); near.add(band(noise(l), lo, hi) * np.sin(np.pi * b / l) ** 1.5, CUT['stand'] + d, g)
    near.add(get('effects/draw2'), on('stand', 27), .6)
    for f in (43, 46): shot(on('stand', f), 1.05, 0, .9)
    return near.hall(1.2, .16, 120, 5000).x + far.hall(1.6, .35).x + after.hall(1.4, .3).x


def finish(x, loud, top=.89):
    """Evens the level, keeps the peaks under the top and fades the very end."""
    x = np.array([band(s, 32) for s in x]); x *= loud / rms(x[:, :int(TITLE * SR)])
    x = np.where(np.abs(x) > .5, np.sign(x) * (.5 + (top - .5) * np.tanh((np.abs(x) - .5) / (top - .5))), x)
    t = np.arange(x.shape[1]) / SR
    return x * np.clip((LONG - .3 - t) / 1.2, 0, 1)


def save(name, x):
    with wave.open(str(folder / f'{name}.wav'), 'wb') as w: w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.clip(x, -1, 1).T * 32767).astype('<i2').tobytes())


m, s = finish(score(), .15), finish(sounds(), .2)
save('music', m); save('sfx', s); save('mix', np.tanh(m * .8 + s * .95) * .95)
for k, x in (('music', m), ('sfx', s)): print(k, 'peak', round(np.abs(x).max(), 2), 'level each half second', *(round(20 * np.log10(rms(x[:, int(i * SR / 2):int((i + 1) * SR / 2)]) + 1e-6)) for i in range(LONG * 2)))
