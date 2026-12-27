"""Turns read lines into the Ringmaster's two voices. Used by ringmaster_sounds.py; the lines come from ringmaster_voice.ps1."""
import numpy as np
import soundfile as sf

from cutting import RATE, filtered


def slower(x, k):
    """Lower and longer, like a tape."""
    return np.interp(np.arange(0, len(x) - 1, k), np.arange(len(x)), x)


def line(folder, name):
    x, rate = sf.read(folder / f'{name}.wav')
    on = np.nonzero(np.abs(x) > .02)[0]
    x = x[max(0, on[0] - int(.02 * rate)):on[-1] + int(.12 * rate)]
    x = filtered(x, rate, 60)
    # No pause is longer than a breath.
    loud = np.convolve(np.abs(x), np.ones(900) / 900, 'same') > .004
    keep, quiet = np.ones(len(x), bool), 0
    for i in range(0, len(x), 100):
        quiet = 0 if loud[i:i + 100].any() else quiet + 100
        keep[i:i + 100] = quiet < .2 * RATE
    return x[keep]


def frames(x, size=1024, hop=256):
    win = np.hanning(size)
    x = np.pad(x, (size, size))
    return np.array([np.fft.rfft(x[i:i + size] * win) for i in range(0, len(x) - size, hop)]), win


def back(f, win, size=1024, hop=256):
    out = np.zeros(len(f) * hop + size)
    for i, s in enumerate(f):
        out[i * hop:i * hop + size] += np.fft.irfft(s, size) * win
    return out[size:-size] / 1.5


def whispered(x, voiced=0., tall=1.12, seed=1):
    """The same words out of breath instead of a voice. `tall` moves the mouth's own tones up, as in a small head. `voiced` is how much of the voice is left."""
    f, win = frames(x)
    rng = np.random.default_rng(seed)
    bins = f.shape[1]
    # The shape of the mouth, without the tone of the voice.
    log = np.log(np.abs(f) + 1e-5)
    cep = np.fft.irfft(log, axis=1)
    cep[:, 34:-34] = 0
    mouth = np.exp(np.fft.rfft(cep, axis=1).real)
    at = np.arange(bins) / tall
    mouth = np.array([np.interp(at, np.arange(bins), m) for m in mouth])
    hz = np.arange(bins) * RATE / 1024
    # Breath has little below and more above.
    mouth *= (hz / 900) ** .8 / (1 + (hz / 900) ** .8) * (1 + (hz / 3200) ** .7)
    air = rng.normal(size=f.shape) + 1j * rng.normal(size=f.shape)
    out = back(mouth * air, win)
    out /= np.abs(out).max()
    if voiced:
        y = slower(x, tall ** .5)
        y = np.interp(np.linspace(0, len(y) - 1, len(out)), np.arange(len(y)), y)
        creak = .55 + .45 * np.sign(np.sin(2 * np.pi * np.cumsum(46 + 9 * np.interp(np.arange(len(out)), np.arange(0, len(out), 900), rng.normal(size=len(range(0, len(out), 900))))) / RATE))
        creak = np.convolve(creak, np.ones(60) / 60, 'same')
        out = out * (1 - voiced) + y * creak / np.abs(y).max() * voiced
    return out / np.abs(out).max()


def room(x, seconds, much, low=250, high=3500, seed=2):
    """The inside of a tent round it."""
    n = int(seconds * RATE)
    rng = np.random.default_rng(seed)
    tail = rng.normal(size=n) * np.exp(-np.arange(n) / n * 6.5)
    tail[:int(.018 * RATE)] = 0
    size = len(x) + n
    spec, hz = np.fft.rfft(tail, size), np.fft.rfftfreq(size, 1 / RATE)
    wet = np.fft.irfft(np.fft.rfft(x, size) * spec * (hz / (hz + low)) / (1 + (hz / high) ** 2), size)
    out = np.zeros(size)
    out[:len(x)] = x
    return out + wet / np.abs(wet).max() * np.abs(x).max() * much


def showman(x, seed=3):
    """A deep torn voice that fills the tent, with a second one in its throat."""
    rng = np.random.default_rng(seed)
    main, under = slower(x, .86), slower(x, .86)
    n = len(main)
    under = slower(np.pad(x, (0, len(x))), .60)
    under = np.interp(np.linspace(0, len(slower(x, .60)) - 1, n), np.arange(len(under)), under)
    f, win = frames(main)
    grit = back(f * np.exp(1j * rng.uniform(-1.3, 1.3, f.shape)), win)
    grit = np.pad(grit, (0, max(0, n - len(grit))))[:n]
    shake = 1 + .35 * np.convolve(rng.normal(size=n), np.ones(420) / 20.5, 'same')
    y = np.tanh((main + under * .38 * shake + grit * .22) / np.abs(main).max() * 1.7)
    return y / np.abs(y).max()


def firm(x, k=3.):
    """The quiet parts up, so that it carries over a fight."""
    return np.tanh(x / np.abs(x).max() * k)


def eased(x, rise=.01, fade=.08):
    a, b = int(rise * RATE), int(fade * RATE)
    x = x.copy()
    x[:a] *= np.linspace(0, 1, a)
    x[-b:] *= np.cos(np.linspace(0, np.pi / 2, b)) ** 2
    return x / np.abs(x).max() * .93
