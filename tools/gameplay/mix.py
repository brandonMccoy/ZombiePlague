"""Cuts the game's own sound effects like the picture, and lays the boss music under them without a jump: the same layers, loudness and ducking as src/view/music.ts.
    blender --background --factory-startup --python tools/gameplay/mix.py -- <sound.f32> <out.wav>"""
import json, sys, wave
from pathlib import Path
import aud
import numpy as np

SR = 48000
sound, out = sys.argv[sys.argv.index('--') + 1:]
here = Path(__file__).resolve().parent
E = json.loads((here / 'edit.json').read_text())
LAYERS = {'bulletin': 0.4, 'headlines': 0.42, 'weather': 0.44, 'static': 0.46}
SCENE, END, LEAD, LOOP = 0.44, 0.46, 0.25, 96
total = sum(b - a for a, b in E['clips'])
n = round(total * SR)
t = np.arange(n) / SR

raw = np.fromfile(sound, np.float32).reshape(-1, 2)
fx, at, tail = np.zeros((n, 2)), 0, round(0.12 * SR)
for a, b in E['clips']:
    m, i = round((b - a) * SR), round(a * SR)
    part = raw[i:i + m + tail].astype(float)
    env = np.ones(len(part)); env[:240] = np.linspace(0, 1, 240)
    if len(part) > m: env[m:] = np.linspace(1, 0, len(part) - m)
    part *= env[:, None]
    e = min(n, at + len(part)); fx[at:e] += part[:e - at]; at += m

def load(name):
    s = aud.Sound(str(here / f'../../src/assets/sounds/music/anchor-{name}.ogg'))
    rate = s.specs[0]
    if rate != SR: s = s.resample(SR, 3)
    d = s.data().astype(float).reshape(-1, s.specs[1]); return np.repeat(d, 2, 1) if d.shape[1] == 1 else d

music = np.zeros((n, 2))
def lay(d, when, start, loud, until, fade):
    i, j = round(when * SR), round(start * SR); d = d[j:j + n - i] * loud
    k = np.arange(len(d)) / SR + when
    d = d * np.exp(-np.maximum(0, k - until) / fade)[:, None]
    d[:96] *= np.linspace(0, 1, 96)[:, None]
    music[i:i + len(d)] += d

first = E['music'][0][0]
lay(load('scene'), 0, E['sceneFrom'], SCENE, first, 0.15)
for name, loud in LAYERS.items():
    want = np.zeros(n)
    for when, mix in E['music']: want[t >= when] = mix.get(name, 0)
    want[t >= E['ends']] = 0
    # Layers come in on the bar and leave slowly, as in the game.
    v, gain = 0.0, np.zeros(n); step = 48
    for i in range(0, n, step):
        w = want[i]; v += (w - v) * (1 - np.exp(-step / SR / (0.01 if w > v else 0.05 if t[i] >= E['ends'] else 0.5))); gain[i:i + step] = v
    d = load(name)[round(LEAD * SR):]; i = round(first * SR); m = min(len(d), n - i)
    music[i:i + m] += d[:m] * loud * gain[i:i + m, None]
end = load('end')
lay(end, E['ends'], 0, END, E['endsAgain'], 0.12)
lay(end, E['endsAgain'], E['endFrom'], END, 99, 1)

# Loud effects push the music down.
hop = 480; rms = np.array([np.sqrt((fx[i:i + 2048] ** 2).mean()) for i in range(0, n, hop)])
duck, v = [], 1.0
for r in rms:
    w = 1 - 0.5 * min(1, max(0, (r - 0.03) / 0.13)); v += (w - v) * (0.4 if w < v else 0.04); duck.append(v)
music *= np.interp(np.arange(n), np.arange(len(duck)) * hop, duck)[:, None]

mix = fx + music * 1.5  # A little above the game's own balance, because the fight is cut short here.
fade = np.minimum(1, t / 0.15) * np.clip((total - t) / 0.7, 0, 1)
mix *= fade[:, None]
peak = np.abs(mix).max(); mix *= 0.89 / peak
db = lambda x: 20 * np.log10(np.sqrt((x ** 2).mean()) + 1e-9)
print('MIX', round(total, 2), 's, peak before', round(peak, 2), 'effects', round(db(fx), 1), 'music', round(db(music), 1), 'mix', round(db(mix), 1), 'dB')
print('MIX by second', [round(db(mix[i:i + SR])) for i in range(0, n - SR // 2, SR)])
print('MIX music by second', [round(db(music[i:i + SR])) for i in range(0, n - SR // 2, SR)])
with wave.open(out, 'wb') as f:
    f.setnchannels(2); f.setsampwidth(2); f.setframerate(SR); f.writeframes((mix * 32767).astype('<i2').tobytes())
