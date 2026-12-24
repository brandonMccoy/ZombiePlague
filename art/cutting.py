"""Cuts short clips out of recordings. Used by street.py and effects.py. Needs numpy and soundfile."""
import numpy as np
import soundfile

RATE = 44100


def filtered(x, rate, low):
    """Removes rumble below `low` Hz and changes to the common sample rate."""
    n, m = len(x), int(len(x) * RATE / rate)
    spec, hz = np.fft.rfft(x, n * 2), np.fft.rfftfreq(n * 2, 1 / rate)
    spec *= hz ** 4 / (hz ** 4 + low ** 4)
    keep = np.zeros(m + 1, complex)
    k = min(len(keep), len(spec))
    keep[:k] = spec[:k]
    return np.fft.irfft(keep, m * 2)[:m] * m / n


def load(folder, number):
    path = next(p for p in folder.iterdir() if p.stem.split('_')[0] == str(number))
    return soundfile.read(path, always_2d=True)


def save(path, x):
    sides = 1 if x.ndim == 1 else x.shape[1]
    with soundfile.SoundFile(path, 'w', RATE, sides, format='OGG', subtype='VORBIS', compression_level=.6) as f:
        # Long sounds come out empty when written in one go.
        for i in range(0, len(x), RATE):
            f.write(x[i:i + RATE])


def cut_all(folder, out, groups):
    """`groups` holds (kinds, lowest Hz, seconds over which loudness is matched)."""
    out.mkdir(parents=True, exist_ok=True)
    for old in out.glob('*.ogg'):
        old.unlink()
    sounds = {}
    for kinds, low, window in groups:
        for kind, takes in kinds.items():
            for i, (number, at, length) in enumerate(takes):
                if number not in sounds:
                    data, rate = load(folder, number)
                    sounds[number] = data.mean(1), rate
                sound, rate = sounds[number]
                x = filtered(sound[int(at * rate):int((at + length) * rate)], rate, low)
                m = len(x)
                # Match the loudest moment of every take, then round off what sticks out.
                size = min(m, int(window * RATE))
                loud = np.sqrt(np.convolve(x ** 2, np.ones(size) / size, 'same').max())
                x = np.tanh(x * .4 / loud) * .95
                rise, fade = int(.002 * RATE) if window < .1 else int(.02 * RATE), int(m * .3)
                x[:rise] *= np.linspace(0, 1, rise)
                x[-fade:] *= np.cos(np.linspace(0, np.pi / 2, fade)) ** 2
                save(out / f'{kind}{i + 1}.ogg', x)
