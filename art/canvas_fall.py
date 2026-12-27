"""Lets the canvas of the big top fall as real cloth, ahead of time, for the film after the seventh level. See src/assets/canvas.ts.

    blender --background --python art/canvas_fall.py -- [tent] [drape] [strip]        (a few minutes)

`tent` is the whole roof with its wall as the main pole snaps, from the crack until it lies still over ring and seats.
`drape` is the piece that comes down over the Ringmaster as he bows. `strip` is a torn length that crashes down behind the player.
The canvas is a grid of points held together by threads that resist being pulled but hardly being pushed, with air caught beneath it.
Writes src/assets/models/bigtop/<name>.fall: a line of JSON, then every point of every picture as three 16 bit numbers.
Metres, y up, the middle of the ring at 0, +z toward the camera of the game.
"""
import json, math, os, sys, time
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'src', 'assets', 'models', 'bigtop')
FPS, SUB = 24, 26
G = 9.8


def smooth(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


class Cloth:
    """A grid of rows by columns. `round_` joins the last column to the first."""
    def __init__(self, rest, round_=False, seed=1, air=.5, bend=.06):
        self.p = rest.astype(np.float64).copy(); self.v = np.zeros_like(self.p); self.rest = self.p.copy()
        self.R, self.C, _ = rest.shape; self.round = round_; self.air = air
        self.pin = np.zeros((self.R, self.C)); self.goal = self.p.copy(); self.rng = np.random.default_rng(seed)
        self.area = np.maximum(np.linalg.norm(self.cross(self.p), axis=-1), 1e-3)
        self.w = np.clip(self.area.mean() / self.area, .3, 4)
        self.links = []
        for dr, dc, give in ((1, 0, 0), (0, 1, 0), (1, 1, .35), (1, -1, .35), (2, 0, 1 - bend), (0, 2, 1 - bend)): self.link(dr, dc, give)
        self.t = 0.

    def link(self, dr, dc, give):
        r, c = np.meshgrid(np.arange(self.R), np.arange(self.C), indexing='ij'); r, c = r.ravel(), c.ravel()
        r2, c2 = r + dr, c + dc; ok = r2 < self.R
        if self.round: c2 = c2 % self.C
        else: ok &= (c2 < self.C) & (c2 >= 0)
        r, c, r2, c2 = r[ok], c[ok], r2[ok], c2[ok]
        # Threads that share a point are never pulled in one go.
        colour = (r // dr) % 2 if dr else (c // dc) % 2
        if dr == 0 and self.round and (self.C // dc) % 2: raise ValueError('columns')
        for k in (0, 1):
            m = colour == k; a, b = r[m] * self.C + c[m], r2[m] * self.C + c2[m]
            flat = self.p.reshape(-1, 3); self.links.append((a, b, np.linalg.norm(flat[a] - flat[b], axis=1), give))

    def cross(self, p):
        if self.round: du = np.roll(p, -1, 1) - np.roll(p, 1, 1)
        else: du = np.gradient(p, axis=1) * 2
        return np.cross(np.gradient(p, axis=0) * 2, du) / 4

    def step(self, h, hits, wind):
        p, v = self.p, self.v
        n = self.cross(p); n /= np.linalg.norm(n, axis=-1, keepdims=True) + 1e-9
        v[..., 1] -= G * h; v += wind(p, self.t) * h
        # Air pushes back on whatever moves face on, and hardly on what falls edge on.
        vn = np.sum(v * n, -1, keepdims=True); v -= n * vn * (1 - np.exp(-self.air * np.abs(vn) * h * 1.6)); v *= math.exp(-.12 * h)
        q = p + v * h
        held = self.pin[..., None]; q = q * (1 - held) + self.goal * held
        flat, w = q.reshape(-1, 3), (self.w * (1 - np.minimum(1, self.pin))).ravel()
        for a, b, long, give in self.links:
            d = flat[b] - flat[a]; l = np.sqrt((d * d).sum(1)) + 1e-9; off = l - long
            # Canvas does not stretch, but it folds.
            s = np.where(off > 0, 1., 1 - give if give else .55) * off / l / (w[a] + w[b] + 1e-9)
            if give > .5: s = np.where(off > 0, 0, s)
            d *= s[:, None]; flat[a] += d * w[a][:, None]; flat[b] -= d * w[b][:, None]
        q = flat.reshape(p.shape); u = (q - p) / h
        for hit in hits: hit(q, u, h)
        speed = np.linalg.norm(u, axis=-1, keepdims=True); u *= np.minimum(1, 24 / (speed + 1e-9))
        self.p, self.v = q, u; self.t += h

    def layers(self, gap=.05, cell=.35):
        """Lifts points off others that lie in the same spot, so that folds do not run through one another."""
        q = self.p.reshape(-1, 3); near = q[:, 1] < 9
        key = (np.floor(q[:, 0] / cell).astype(np.int64) + 4096) * 8192 + np.floor(q[:, 2] / cell).astype(np.int64) + 4096
        order = np.lexsort((q[:, 1], key)); k, y = key[order], q[order, 1]
        same = np.r_[False, k[1:] == k[:-1]]; close = same & (np.r_[9, np.diff(y)] < gap * .5); lift = np.zeros(len(q)); lift[order] = np.where(close, gap * .25, 0)
        q[:, 1] += np.where(near, lift, 0)


def slab(height, rub=.55, thick=.03):
    """Ground, or whatever has a height at every spot."""
    def hit(q, u, h):
        y = height(q[..., 0], q[..., 2]) + thick; under = q[..., 1] < y
        q[..., 1] = np.where(under, y, q[..., 1]); u[..., 1] = np.where(under, np.maximum(u[..., 1], 0), u[..., 1])
        k = np.where(under, math.exp(-rub * 26 * h), 1); u[..., 0] *= k; u[..., 2] *= k
    return hit


def capsule(a, b, r, rub=.8):
    a, b = np.array(a, float), np.array(b, float); ab = b - a; ll = ab @ ab + 1e-9
    def hit(q, u, h):
        k = np.clip(((q - a) @ ab) / ll, 0, 1)[..., None]; d = q - (a + ab * k); l = np.linalg.norm(d, axis=-1, keepdims=True); under = l < r; n = d / (l + 1e-9)
        q[:] = np.where(under, a + ab * k + n * r, q); un = np.sum(u * n, -1, keepdims=True); t = u - n * un
        u[:] = np.where(under, n * np.maximum(un, 0) + t * math.exp(-rub * 26 * h), u)
    return hit


def gusts(strength, seed, size=5.):
    r = np.random.default_rng(seed); waves = [(r.normal(size=3) / size * s, r.normal(size=3), r.random() * 9, (1.2 + r.random() * 2) * s ** .5) for s in (1, 1, 1.8, 1.8, 3.2)]
    def wind(p, t):
        out = np.zeros_like(p)
        for k, way, off, fast in waves: out += np.sin(p @ k + off + t * fast)[..., None] * way
        return out * strength
    return wind


def save(name, frames, more):
    os.makedirs(OUT, exist_ok=True); f = np.stack(frames).astype(np.float32); lo, hi = f.reshape(-1, 3).min(0), f.reshape(-1, 3).max(0)
    data = np.round((f - lo) / (hi - lo + 1e-9) * 65535).astype('<u2')
    head = json.dumps({'rows': f.shape[1], 'cols': f.shape[2], 'frames': len(f), 'fps': FPS, 'lo': lo.round(5).tolist(), 'hi': hi.round(5).tolist(), **more})
    head += ' ' * (-(len(head) + 1) % 4) + '\n'
    with open(os.path.join(OUT, f'{name}.fall'), 'wb') as o: o.write(head.encode()); o.write(data.tobytes())
    print(f'{name}: {f.shape}, {data.nbytes / 1e6:.1f} MB', flush=True)


# ---------------------------------------------------------------- the whole tent
RIM, WALL, PEAK, BAIL = 26.5, 6., 18., .45
SNAP, FALLS = 7., (.894, -.447)  # Height at which the main pole breaks, and the way its upper half goes. Also in src/view/film/escape/tent.ts.


def seat(x, z):
    """Seats rise from 16 to 25 metres. The ring is not empty either: poles, boxes and an elephant lie in it."""
    r = np.hypot(x, z); y = np.where((r > 16) & (r < 25.4), .6 + np.floor(np.clip((r - 16) / 1.3, 0, 6.9)) * .73, 0)
    for cx, cz, ry, rr in ((8.5, -7.5, 1.9, 3.2), (-7, 5, .9, 2.2), (-11.9, 0, 1.6, 1.4), (4, 7, .8, 2)): y = np.maximum(y, ry * np.sqrt(np.clip(1 - ((x - cx) ** 2 + (z - cz) ** 2) / rr ** 2, 0, 1)))
    return y


def apex(t):
    """Where the top of the main pole is, seconds after the crack."""
    tip = 1.72 * min(1, (t / 2.5)) ** 2.3 if t > 0 else 0; low = SNAP - 5.6 * float(smooth(2.1, 3.3, t)); d = np.array([FALLS[0], 0, FALLS[1]]); long = PEAK - SNAP
    return np.array([0, max(.6, low + math.cos(tip) * long), 0]) + d * math.sin(tip) * long


def tent():
    R, W, C = 62, 11, 192
    a = np.arange(C) / C * 2 * math.pi
    # From the ring at the peak over the poles between the seats down to the wall.
    k = np.linspace(0, 1, R); r = BAIL + (RIM - BAIL) * k ** .92
    y = np.where(r < 15.5, PEAK + (10. - PEAK) * ((r - BAIL) / (15.5 - BAIL)) ** .86, 10. + (WALL - 10.) * (r - 15.5) / (RIM - 15.5))
    rr, yy = np.r_[r, np.full(W, RIM)], np.r_[y, WALL * (1 - np.arange(1, W + 1) / W)]
    rest = np.stack([np.outer(rr, np.sin(a)), np.repeat(yy[:, None], C, 1), np.outer(rr, np.cos(a))], -1)
    c = Cloth(rest, True, 3, air=.42); quarter = int(np.argmin(np.abs(r - 15.5))); posts = np.arange(0, C, 16); guys = np.arange(0, C, 8)
    c.pin[0] = 1; c.pin[quarter, posts] = 1; c.pin[R - 1, guys] = 1; c.pin[-1] = 1
    ground = slab(seat); wind = gusts(1.1, 5); h = 1 / FPS / SUB; frames = []
    for i in range(36 * SUB): c.v *= .995; c.step(h, [ground], wind)  # Hangs itself first.
    c.t = 0; home = c.goal.copy(); fall = np.array(FALLS); away = np.sin(a) * fall[0] + np.cos(a) * fall[1]
    # The posts between the seats go first where the pole comes down, then all the way round, and the wall is dragged in after them.
    lets = {int(p): 1.15 + .95 * (1 - away[p]) / 1 * .8 + c.rng.random() * .25 for p in posts}
    drops = {int(g): 1.9 + 1.1 * (1 - away[g]) * .7 + c.rng.random() * .5 for g in guys}
    for f in range(9 * FPS):
        frames.append(c.p.copy())
        for _ in range(SUB):
            t = c.t; c.goal[0] = home[0] - [0, PEAK, 0] + apex(t); c.goal[0, :, 1] = apex(t)[1]
            for p, at in lets.items(): c.pin[quarter, p] = 1 if t < at else 0
            for g, at in drops.items(): c.pin[R - 1, g] = 1 if t < at else 0
            # Stakes hold for a while, then half of them come out of the ground.
            if t > 2.9: c.pin[-1] = np.where((np.arange(C) // 6) % 3 == 0, 1, 0)
            c.step(h, [ground], wind)
        c.layers()
        if f % 24 == 0: print('tent', f, 'top', round(float(c.p[..., 1].max()), 2), 'mean', round(float(c.p[..., 1].mean()), 2), flush=True)
    save('tent', frames[:190], {'round': True, 'roof': R})


# ---------------------------------------------------------------- over the Ringmaster
def drape():
    """He stands at (0, 0) and bows to +z. A sagging roof, still held far away, comes down on him, first slowly, then all at once."""
    N, L = 112, 15.
    u = np.linspace(-L / 2, L / 2, N); x, z = np.meshgrid(u, u); far = np.hypot(x, z)
    rest = np.stack([x, 6.6 + .0 * far, z], -1)
    c = Cloth(rest, False, 9, air=.5, bend=.10); edge = np.zeros((N, N), bool); edge[[0, -1]] = True; edge[:, [0, -1]] = True
    c.pin[edge] = 1
    body = [capsule((-.16, .1, 0), (-.13, 1.25, -.12), .15), capsule((.16, .1, 0), (.13, 1.25, -.12), .15), capsule((0, 1.3, -.1), (0, 1.62, .62), .30), capsule((0, 1.62, .72), (0, 1.50, .98), .17),
            capsule((.35, 1.62, .5), (.95, 1.35, .35), .09), capsule((0, 0, -1.7), (0, 7.0, -1.7), .4)]
    ground = slab(lambda x, z: np.zeros_like(x)); wind = gusts(.9, 11, 2.4); h = 1 / FPS / SUB; frames = []
    start = c.goal.copy()
    for i in range(int(6.2 * FPS)):
        t = i / FPS
        if i >= int(.8 * FPS): frames.append(c.p.copy())
        for _ in range(SUB):
            t = c.t; low = 1.5 * smooth(.2, 3.2, t) + 5.0 * smooth(3.0, 4.4, t) ** 1.2; c.goal = start.copy(); c.goal[..., 1] -= low; c.goal[..., 0] *= 1 - .10 * smooth(.2, 4.4, t); c.goal[..., 2] *= 1 - .10 * smooth(.2, 4.4, t)
            c.step(h, [ground, *body], wind)
        c.layers(.04, .16)
    save('drape', frames, {'round': False})


# ---------------------------------------------------------------- a torn length of it
def strip():
    """Ten metres by seven, one corner first, over a broken pole at the back. It falls toward +z."""
    R, C = 66, 48
    s, t_ = np.meshgrid(np.linspace(0, 10, R), np.linspace(-3.5, 3.5, C), indexing='ij'); tilt = 1.05
    rest = np.stack([t_, 5.6 + s * math.sin(tilt) - .25 * t_, -s * math.cos(tilt)], -1)
    c = Cloth(rest, False, 21, air=.32); c.v[..., 1] = -4.5; c.v[..., 2] = 1.2
    ground = slab(lambda x, z: np.zeros_like(x)); pole = capsule((-4.4, .35, -1.4), (3.2, 1.5, -2.4), .28); wind = gusts(5., 31, 2.); h = 1 / FPS / SUB; frames = []
    for i in range(int(3.2 * FPS)):
        frames.append(c.p.copy())
        for _ in range(SUB): c.step(h, [ground, pole], wind)
        c.layers(.04, .2)
    save('strip', frames, {'round': False})


if __name__ == '__main__':
    asked = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    for name in asked or ['tent', 'drape', 'strip']:
        at = time.time(); {'tent': tent, 'drape': drape, 'strip': strip}[name](); print(f'{name} took {time.time() - at:.0f} s', flush=True)
