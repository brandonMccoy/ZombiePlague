"""Composes the trailer's music, lays the game's own sound from each shot over it and writes the mix.
    python tools/trailer/score.py <footage folder> <edit.json> <out.wav>
Every note is made here with sums, so nothing in the music belongs to anyone else."""
import json, sys, wave
from pathlib import Path
import numpy as np

SR, LEN = 48000, 30
N = SR * LEN
rng = np.random.default_rng(4)
footage, edit = Path(sys.argv[1]), json.loads(Path(sys.argv[2]).read_text())
BEAT = 0.5
NOTE = {n: i for i, n in enumerate('C Db D Eb E F Gb G Ab A Bb B'.split())}
hz = lambda name: 440 * 2 ** ((NOTE[name[:-1]] + 12 * int(name[-1]) - 57) / 12)
at = lambda s: int(round(s * SR))
T = lambda d: np.arange(at(d)) / SR


def band(x, lo=0, hi=None, soft=0.3):
    """Keeps lo to hi Hz, with gentle edges."""
    f = np.fft.rfftfreq(len(x), 1 / SR)
    g = np.ones_like(f)
    if lo: g *= 1 / (1 + (lo / np.maximum(f, 1e-3)) ** (2 / soft))
    if hi: g *= 1 / (1 + (f / hi) ** (2 / soft))
    return np.fft.irfft(np.fft.rfft(x) * g, len(x))


def saw(f, t, voices=5, spread=0.006):
    return sum(2 * ((f * (1 + spread * (v / max(1, voices - 1) - 0.5) * 2) * t + rng.random()) % 1) - 1 for v in range(voices)) / voices ** 0.5


class Track:
    def __init__(self): self.x = np.zeros((2, N + SR * 4))
    def add(self, s, when, gain=1.0, pan=0.0):
        a = at(when); m = min(len(s), self.x.shape[1] - a)
        l, r = np.cos((pan + 1) * np.pi / 4) * 1.414, np.sin((pan + 1) * np.pi / 4) * 1.414
        self.x[0, a:a + m] += s[:m] * gain * l; self.x[1, a:a + m] += s[:m] * gain * r


def reverb(x, seconds=2.4, bright=5000):
    out = []
    for ch in x:
        t = T(seconds); ir = band(rng.standard_normal(len(t)) * np.exp(-6.9 * t / seconds), 120, bright)
        ir /= np.sqrt((ir ** 2).sum()); n = len(ch) + len(ir)
        out.append(np.fft.irfft(np.fft.rfft(ch, n) * np.fft.rfft(ir, n), n)[:len(ch)])
    return np.array(out)


def boom(d=2.6, lo=34, hi=120, drive=2.0):
    t = T(d); f = lo + (hi - lo) * np.exp(-t * 16)
    body = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 2.3)
    crack = band(rng.standard_normal(len(t)), 60, 900) * np.exp(-t * 14) * 1.6
    return np.tanh((body + crack) * drive) * np.minimum(1, (d - t) * 8)


def taiko(f=78, d=0.7):
    t = T(d); w = f * (1 + 0.9 * np.exp(-t * 38))
    return np.tanh(1.7 * (np.sin(2 * np.pi * np.cumsum(w) / SR) * np.exp(-t * 7.5) + band(rng.standard_normal(len(t)), 200, 2600) * np.exp(-t * 45) * 0.9))


def snap(d=0.35):
    t = T(d); return np.tanh(1.5 * (band(rng.standard_normal(len(t)), 700, 7000) * np.exp(-t * 17) + np.sin(2 * np.pi * 190 * t) * np.exp(-t * 26) * 0.7))


def tick(f=5200):
    t = T(0.05); return band(rng.standard_normal(len(t)), f * 0.7, f * 1.5) * np.exp(-t * 130) * 2


def braam(root='D1', d=2.4, bite=1.0):
    t = T(d); f = hz(root); bend = t * 1.0
    x = sum(g * saw(f * m, bend, 7, 0.007) for m, g in ((1, 1), (2, 0.9), (3, 0.45), (4, 0.4)))
    dark, bright = band(x, 25, 260), band(np.tanh(x * 1.6), 25, 2100)
    k = np.exp(-t * 2.4) * bite
    env = np.minimum(1, t / 0.025) * np.exp(-t * 1.25) * np.minimum(1, (d - t) * 6)
    return np.tanh((dark * (1 - k * 0.5) + bright * k) * 0.9) * env


def riser(d):
    t = T(d); k = t / d; x = rng.standard_normal(len(t))
    noise = band(x, 300, 1500) * (1 - k) + band(x, 1500, 9000) * k
    tone = np.sin(2 * np.pi * np.cumsum(110 * 2 ** (k * 2.5)) / SR) * 0.35 + band(saw(1, np.cumsum(73.4 * 2 ** (k * 2)) / SR, 5, 0.01), 80, 3000) * 0.3
    return (noise * 0.7 + tone) * k ** 2.2 * (0.75 + 0.25 * np.sin(2 * np.pi * np.cumsum(4 + 14 * k) / SR))


def pluck(f, d=0.24, bright=2400):
    t = T(d); return band(saw(f, t, 3, 0.004), 90, bright) * np.minimum(1, t / 0.004) * np.exp(-t * 13)


drums, low, air = Track(), Track(), Track()
DROP, CARDS, BACK, END, TITLE = edit['drop'], edit['cards'], edit['back'], edit['end'], edit['title']

# The dead city: a drone that slowly opens, and something thin and wrong above it.
t = T(DROP); k = t / DROP
x = saw(hz('D1'), t, 7, 0.006) + 0.7 * saw(hz('D2'), t, 5, 0.008) + 0.4 * saw(hz('A2'), t, 5, 0.006)
low.add((band(x, 25, 170) * (1 - k) + band(x, 25, 700) * k) * np.minimum(1, t / 1.5) * 0.3 * (0.8 + 0.2 * np.sin(2 * np.pi * 0.5 * t)), 0)
for f, p, g in ((hz('A5'), -0.5, 1), (hz('Bb5'), 0.5, 0.8), (hz('D6'), 0.1, 0.5)):
    air.add(band(saw(f, t, 4, 0.004), 500, 3000) * np.clip((t - 0.8) / 5, 0, 1) ** 1.5 * (0.6 + 0.4 * np.sin(2 * np.pi * 9 * t)) * 0.05 * g, 0, 1, p)
for s, g in ((edit['words'][0], 0.8), (edit['words'][1], 1.0)):
    drums.add(boom(), s, 0.8 * g); low.add(braam('D1', 2.2, 0.35), s, 0.4 * g)
beat = 4.0
while beat < DROP - 0.3:  # A heart, faster as they come.
    drums.add(taiko(52, 0.5), beat, 0.5); drums.add(taiko(47, 0.5), beat + 0.17, 0.32)
    beat += 1.0 if beat < 6 else 0.5
air.add(riser(DROP - 5.4), 5.4, 0.42)

# The fight. Two seconds to a chord.
CHORDS = [('D', 'F', 'A'), ('D', 'F', 'A'), ('Bb', 'D', 'F'), ('C', 'E', 'G'), ('D', 'F', 'A'), ('F', 'A', 'C'), ('Bb', 'D', 'F'), ('A', 'Db', 'E')]
calm = lambda s: CARDS <= s < BACK
s, i = DROP, 0
while s < END - 0.01:
    step = i % 16; chord = CHORDS[int((s - DROP) // 2) % len(CHORDS)]
    lead = 0.75 + 0.45 * (s - DROP) / (END - DROP)
    if not calm(s):
        b = pluck(hz(chord[0] + '1') * 2, 0.2, 900)
        low.add(np.tanh(b * 2.4), s, 0.4 if step % 4 else 0.52)
        if step % 4 == 0: drums.add(taiko(58, 0.45), s, 0.85)
        if step in (3, 6, 10, 11, 14): drums.add(taiko(92 if step % 2 else 74), s, 0.42 * lead, 0.35 * (-1) ** step)
        if step in (4, 12): drums.add(snap(), s, 0.42)
        if step % 2 or s > 20: drums.add(tick(), s, 0.14, 0.3)
        note = chord[[0, 1, 2, 1, 0, 2, 1, 2][i % 8]] + ('4' if i % 8 < 4 else '3')
        air.add(pluck(hz(note)), s, 0.2 * lead, -0.35 + 0.7 * (i % 2))
        if s >= 18: air.add(pluck(hz(chord[(i // 2) % 3] + '5'), 0.2, 4200), s, 0.09, 0.4 - 0.8 * (i % 2))
    elif i % 4 == 0:
        drums.add(tick(3300 if (i // 4) % 2 else 4300), s, 0.5)  # Time to think, but not much.
        if i % 8 == 0: drums.add(taiko(48, 0.6), s, 0.5)
    s += BEAT / 4; i += 1
# Long low chords under it all.
s = DROP
while s < END - 0.01:
    d = min(2, END - s); chord = CHORDS[int((s - DROP) // 2) % len(CHORDS)]; t = T(d); quiet = 0.55 if CARDS <= s + 0.5 < BACK else 1
    env = np.minimum(1, t / 0.05) * np.minimum(1, (d - t) / 0.08)
    low.add(band(saw(hz(chord[0] + '1'), t, 5) + 0.6 * saw(hz(chord[0] + '2'), t, 5), 28, 380) * env, s, 0.2 * quiet)
    for n, note in enumerate(chord): air.add(band(saw(hz(note + '3'), t, 5, 0.008), 150, 1700) * env, s, 0.055 * quiet, (n - 1) * 0.6)
    s += 2
for s in edit['hits']: drums.add(boom(2.0), s, 0.9); low.add(braam('D1', 1.9), s, 0.5); low.add(braam('D2', 1.6, 1.4), s, 0.3)
air.add(riser(BACK - CARDS - 0.4), CARDS + 0.4, 0.3)
air.add(riser(1.75), END - 1.75, 0.34)
for s in edit['bursts']: drums.add(boom(2.8, 28, 95, 2.6), s, 1.0)

# The name.
drums.add(boom(2.5, 30, 130, 2.6), TITLE, 1.15); low.add(braam('D1', 2.5, 1.2), TITLE, 0.95)
low.add(braam('A1', 2.4, 0.8), TITLE + 0.02, 0.3)
# Loud in the middle too, or a phone would not play it.
low.add(braam('D2', 2.5, 1.6), TITLE, 0.6); low.add(braam('D3', 2.3, 1.6), TITLE, 0.35)
t = T(2.4); air.add(band(rng.standard_normal(len(t)), 900, 9000) * np.exp(-t * 2.6), TITLE, 0.3)
t = T(2.5)
for f, p in (('D5', -0.4), ('A5', 0.4), ('Eb5', 0)): air.add(band(saw(hz(f), t, 4), 400, 2600) * np.exp(-t * 1.3) * np.minimum(1, (2.5 - t) * 3), TITLE, 0.05, p)

music = drums.x * 0.9 + low.x + air.x + reverb(drums.x, 2.2, 3500) * 0.22 + reverb(air.x, 3.0) * 0.35 + reverb(low.x, 1.6, 1500) * 0.1
music = music[:, :N]; tt = np.arange(N) / SR
# Silence before the drop and before the name, and the music sinks while time slows.
gap = lambda a, b: 1 - np.clip((tt - a) / 0.03, 0, 1) * np.clip((b - tt) / 0.004, 0, 1)
music *= gap(DROP - 0.22, DROP) * gap(END, TITLE)
under = np.array([band(c, 0, 260) for c in music])
for s in edit['bursts']:
    slow = np.clip((tt - s) / 0.04, 0, 1) * np.clip((s + 1.0 - tt) / 0.35, 0, 1)
    music = music * (1 - slow * 0.85) + under * slow * 0.75

fx = np.zeros((2, N))
for c in edit['clips']:
    f = footage / c['take'] / 'sound.f32'
    if not f.exists(): continue
    x = np.fromfile(f, '<f4').reshape(-1, 2).T.astype(float)
    a, b = at(c['in']), at(c['in'] + c['seconds'] + c.get('tail', 0.25))
    x = x[:, a:b]; u = np.arange(x.shape[1]) / SR
    x = x * np.minimum(1, u / 0.012) * np.clip((u[-1] - u) / c.get('tail', 0.25), 0, 1) * c.get('gain', 1)
    p = at(c['at']); m = min(x.shape[1], N - p); fx[:, p:p + m] += x[:, :m]
fx *= 1 - (1 - gap(END, TITLE)) * 0.6

rms = lambda x: np.sqrt((x ** 2).mean())
fight = slice(at(DROP), at(CARDS))
music /= rms(music[:, fight]); fx /= rms(fx[:, fight])
level = np.convolve(np.abs(fx).max(0), np.ones(2400) / 2400, 'same')
mix = music * edit['music'] * (1 - 0.4 * np.clip(level / 1.5, 0, 1)) + fx * edit['fx']


def loudness(x):
    """Close to LUFS: the ear's weighting, quiet parts left out."""
    f = np.fft.rfftfreq(x.shape[1], 1 / SR); w = (f ** 2 / (f ** 2 + 60 ** 2)) * np.where(f > 1500, 1.58, 1 + 0.58 * np.clip((f - 700) / 800, 0, 1))
    y = np.array([np.fft.irfft(np.fft.rfft(c) * w, x.shape[1]) for c in x]); h = at(0.4)
    p = np.array([(y[:, i:i + h] ** 2).mean(1).sum() for i in range(0, x.shape[1] - h, h // 4)])
    p = p[p > 1e-7]; p = p[p > p.mean() * 0.1]; return -0.69 + 10 * np.log10(p.mean())


def limit(x, top=0.86):
    need = np.minimum(1, top / np.maximum(np.abs(x).max(0), 1e-9)); w = at(0.004)
    pad = np.pad(need, w, constant_values=1); low_ = np.lib.stride_tricks.sliding_window_view(pad, 2 * w + 1).min(1)
    return x * np.convolve(np.pad(low_, w, mode='edge'), np.ones(2 * w + 1) / (2 * w + 1), 'valid')


for _ in range(4): mix = limit(mix * 10 ** ((-14 - loudness(mix)) / 20))
mix *= np.minimum(1, (LEN - tt) / 0.25)
print(f'loudness {loudness(mix):.1f}, peak {np.abs(mix).max():.2f}, music {loudness(music * edit["music"]):.1f} against game {loudness(fx * edit["fx"]):.1f}')
for a in range(0, LEN, 2): print(a, f'{20 * np.log10(rms(mix[:, a * SR:(a + 2) * SR]) + 1e-9):.1f} dB', end=' | ')
with wave.open(sys.argv[3], 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((mix.T * 32767).astype('<i2').tobytes())
