"""Paints the hero's sheet: colours, and relief with roughness, dot by dot from where each dot lies on him.

    blender --background --python art/hero/paint.py [-- size [again]]

Needs hero.blend from assemble.py. Writes art/library/hero/color.png and relief.png. `again` reuses the light that corners get (shade.npy).
Colours follow Brandon's pictures: plaid in navy, slate, teal and white, faded jeans, black and tooled brown leather.
"""
import json, math, os, sys
import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE)); sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
from cloth import LIB, creases, step, told
import details as D
import people as P

args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
SIZE = int(args[0]) if args else 4096
rgb = lambda *c: np.array(c, np.float32) / 255
mix = lambda a, b, t: a + (b - a) * (t[..., None] if np.ndim(t) == 1 and (np.shape(a)[-1:] == (3,) or np.shape(b)[-1:] == (3,)) else t)
GRID = np.random.default_rng(5).random((32, 32, 32)).astype(np.float32)


def lump(p):
    """Smooth random lumps, 0 to 1, one to a unit."""
    i = np.floor(p).astype(int); f = (p - i).astype(np.float32); f = f * f * (3 - 2 * f); out = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1): out = out + GRID[(i[:, 0] + a) % 32, (i[:, 1] + b) % 32, (i[:, 2] + c) % 32] * np.abs(1 - a - f[:, 0]) * np.abs(1 - b - f[:, 1]) * np.abs(1 - c - f[:, 2])
    return out


def cloud(p, n=3): return sum(lump(p * 2.1 ** k + 7.3 * k) * .5 ** k for k in range(n)) / sum(.5 ** k for k in range(n))
def flat(s, t, z=0): return np.stack([s, t, np.full_like(s, z)], 1)
def line(d, half, soft=.0004): return 1 - step(half, half + soft, np.abs(d))


def dashes(d, along, at, long=.0032, gap=.0012, half=.0006):
    """A row of stitches at distance `at` from an edge: how much thread, and how deep the seam pulls in."""
    on = step(0, .0005, (along % (long + gap))) * (1 - step(long - .0005, long, along % (long + gap))); return line(d - at, half) * on, line(d - at, .0012, .0012)


def to_edge(s, t, pts):
    """Distance to the edge of a drawn piece, and how far along the edge."""
    best, at, far = np.full(len(s), 9., np.float32), np.zeros(len(s), np.float32), 0
    for (x0, y0), (x1, y1) in zip(pts, pts[1:] + pts[:1]):
        L = math.hypot(x1 - x0, y1 - y0); ux, uy = (x1 - x0) / L, (y1 - y0) / L; q = np.clip((s - x0) * ux + (t - y0) * uy, 0, L); d = np.hypot(s - x0 - q * ux, t - y0 - q * uy); k = d < best; best[k], at[k] = d[k], (far + q)[k]; far += L
    return best, at


NAVY, SLATE, TEAL, WHITE, RUST = rgb(38, 52, 76), rgb(96, 106, 134), rgb(70, 122, 124), rgb(214, 216, 210), rgb(112, 74, 58)
SETT = [(NAVY, 36), (SLATE, 10), (WHITE, 11), (TEAL, 12), (WHITE, 4), (SLATE, 17), (TEAL, 6), (SLATE, 6), (WHITE, 6), (SLATE, 7)]


def threads(x, scale=.0015):
    """Colour of the threads that run at x metres."""
    total = sum(n for _, n in SETT); q = (x / scale) % total; out = np.zeros((len(x), 3), np.float32); a = 0
    for c, n in SETT: out[(q >= a) & (q < a + n)] = c; a += n
    out[np.abs(q - 18) < .35] = RUST; out[np.abs(q - 88) < .35] = NAVY
    return out


def plaid(s, t, seed=0.):
    """Two by two twill, so that crossing stripes blend and equal ones stay pure."""
    a, b = threads(s + .018), threads(t + .010); twill = ((s + t) / .0021) % 1; w = .5 + .16 * np.sin(twill * math.tau); c = mix(a, b, w)
    fuzz = cloud(flat(s * 420, t * 420, seed), 2); worn = cloud(flat(s * 23, t * 23, seed + 3)); c = c * (.86 + .28 * fuzz)[:, None]; g = c.mean(1, keepdims=True); c = mix(c, g * 1.06 + .015, step(.45, .8, worn) * .30)
    return c, .10 * np.sin(twill * math.tau) + .25 * (fuzz - .5)


def denim(s, t, p, seed=0.):
    twill = ((s * .8 + t) / .0019) % 1; slub = lump(flat(s * 900, t * 38, seed)); fuzz = cloud(flat(s * 500, t * 500, seed), 2); wash = cloud(p * 9 + seed)
    c = mix(rgb(112, 142, 184), rgb(152, 178, 210), .45 * wash + .30 * slub + .25 * fuzz); c = c * (.93 + .10 * np.sin(twill * math.tau) + .10 * (slub - .5))[:, None]
    return c, .10 * np.sin(twill * math.tau) + .22 * (fuzz - .5) + .14 * (slub - .5)


THREAD = rgb(158, 114, 66)


class Dots:
    """All dots of one part of the hero."""
    def __init__(self, **k): self.__dict__.update(k)


def leather(p, base, worn, amount):
    grain = cloud(p * 900, 2); big = cloud(p * 38); c = np.tile(base, (len(p), 1)) * (.80 + .22 * grain + .22 * big)[:, None]; scuff = step(.56, .74, cloud(p * 60 + 9, 3)) * amount
    return mix(c, worn, scuff * .55), .20 * (grain - .5), .52 + .16 * grain + .14 * scuff


def paint(part, look, d):
    """Colour, height in millimetres and roughness."""
    s, t, p, e = d.s, d.t, d.p, d.e; n = len(p); x, y, z = p.T; h = np.zeros(n, np.float32); r = np.full(n, .9, np.float32)
    seam = lambda c, h, at=(.0022, .0078), thread=THREAD, ridge=.5: _seam(c, h, e, d.a, at, thread, ridge)
    if look in ('shirt', 'plaid', 'pocket', 'flap', 'lapel'):
        if look in ('pocket', 'flap'): q = math.sqrt(.5); c, h = plaid((s - .116) * q + (t - 1.28) * q + .02, (t - 1.28) * q - (s - .116) * q + .01, 2)
        else: c, h = plaid(s, t, 1)
        thread = rgb(58, 72, 100)
        if look == 'lapel': c = mix(c, rgb(196, 206, 210), np.full(n, .42))   # the wrong side is paler
        if look in ('pocket', 'flap'): q, along = to_edge(s, t, D.POCKET if look == 'pocket' else D.FLAP); on, dip = dashes(q, along, .0042); c = mix(c, thread, on * .9); h = h - dip * .22 + on * .14; c = c * (1 - .28 * line(q, .0009, .0012))[:, None]
        elif look == 'shirt':
            on, dip = dashes(e, d.a, .0050); c = mix(c, thread, on * .8); h = h - dip * .20 + on * .14 - line(e, .0009, .001) * .5; c = c * (1 - .35 * line(e, .0008, .0010))[:, None]
            h += folds(p, (0, 0, 1), 1.05, .06, 60) * .5 + folds(p, None, 0, 0, 34) * .35
        else:
            q, along = to_edge(s, t, D.PLACKET) if part == 'shirt.placket' else (np.minimum(t.max() - t, np.minimum(s - s.min(), s.max() - s)), s + t) if part == 'shirt.collar' else (e, d.a); on, dip = dashes(q, along, .0042); c = mix(c, thread, on * .8); h = h - dip * .2 + on * .14
        if part == 'shirt.placket':
            for v in D.BUTTONS: hole = line(s, .0006) * line(t - v, .0085); c = c * (1 - .5 * hole)[:, None]
        r = r + .04
    elif look == 'cuff':
        weave = np.sin(s / .0011 * math.tau) * np.sin(t / .0011 * math.tau); ghost, _ = plaid(s, t, 1); c = mix(np.tile(rgb(204, 206, 206), (n, 1)), ghost, np.full(n, .10)) * (.93 + .10 * cloud(p * 30))[:, None]; on, dip = dashes(np.abs(t), s, .006); c = c * (1 - .20 * on)[:, None]
        h = .1 * weave + (cloud(p * np.array([60, 60, 60]), 2) - .5) * 1.3; c = mix(c, rgb(150, 140, 122), step(.58, .75, cloud(p * 26 + 4)) * .35)
    elif look in ('jeans', 'seat', 'fly', 'coin', 'loop'):
        c, h = denim(s, t, p, len(part)); fade = np.zeros(n)
        if look == 'jeans':
            front = y < -.015; knee = np.exp(-((z - .55) / .10) ** 2) * front; thigh = np.exp(-((z - .74) / .13) ** 2) * front * step(.03, .10, np.abs(x)); seat = np.exp(-((z - .87) / .08) ** 2) * ~front; fade = .5 * knee + .5 * thigh + .35 * seat
            # Whiskers fan out from the crotch, and folds lie behind the knee and over the boots.
            ang = np.arctan2(z - .90, np.maximum(.01, np.abs(x))); rays = np.sin(ang * 26 + cloud(p * 14) * 5); whisk = np.exp(-((z - .89) / .055) ** 2) * front * step(.02, .06, np.abs(x)) * (1 - step(.13, .19, np.abs(x)))
            fade = fade + whisk * step(.2, .9, rays) * .45; h += whisk * rays * .5; stack = np.exp(-((z - .22) / .10) ** 2) + .6 * np.exp(-((z - .52) / .07) ** 2) * ~front; h += folds(p, (0, 0, 1), 0, 0, 40) * (.5 + 1.2 * stack); fade = fade + stack * step(.55, .8, cloud(p * np.array([18, 18, 60]))) * .3
            fold = creases(p); h += fold * 2.4; fade = fade + np.clip(fold, 0, 1) * .55; c = c * (1 - .34 * np.clip(-fold, 0, 1))[:, None]
            c, h = seam(c, h)
            hem = z < d.low + .022; c = mix(c, rgb(176, 198, 220), step(.45, .62, lump(flat(d.a * 70, e * 20))) * hem * .5 * (1 - step(.010, .020, e))); dirt = step(.30, .10, z) * (.35 + .65 * cloud(p * 22)); c = mix(c, rgb(112, 98, 78), dirt * .42)
            # The openings of the front pockets, which are cut in a curve from the belt to the side.
            a = np.hypot((np.abs(x) - .185) / .105, (z - 1.012) / .088); q = (a - 1) * .09; near = front & (np.abs(x) > .07) & (z > .90); on1, dip1 = dashes(q, np.arctan2(z - 1.012, np.abs(x) - .185) * .095, .003); on2, dip2 = dashes(q, np.arctan2(z - 1.012, np.abs(x) - .185) * .095, .009)
            on = np.maximum(on1, on2) * near; c = mix(c, THREAD, on); h = h - (dip1 + dip2) * near * .22 + on * .16 + near * (step(-.0006, .0006, q) * .9); c = c * (1 - .45 * near * line(q, .0006, .0012))[:, None]
        else:
            if look in ('seat', 'coin', 'fly'):
                pts = {'seat': D.SEAT, 'coin': D.COIN, 'fly': D.FLY}[look]; q, along = to_edge(s, t, pts); inner = 1.0 if look != 'fly' else step(.004, .006, s); c = c * (1 - .32 * line(q, .0008, .0012) * inner)[:, None]; c = mix(c, rgb(190, 206, 224), step(.0030, .0010, q) * .35)
                for at in (.0032, .0088): on, dip = dashes(q, along, at); on = on * inner; c = mix(c, THREAD, on); h = h - dip * .22 * inner + on * .16
                if look == 'seat':   # two arcs meet in the middle of the pocket, and a hem on top
                    m = np.clip((s - .096) / .046, -1, 1); arc = .893 - .014 * (1 - (2 * np.abs(m) - 1) ** 2) * -1 - .020 * (1 - np.abs(m)) ** 1.6
                    for k in (0, .0055): on, dip = dashes((t - arc + k) * .9, s * 1.05, 0); c = mix(c, THREAD, on * .8 * (np.abs(m) < .93)); h = h - dip * .15
                    on, dip = dashes(t, s, .926); c = mix(c, THREAD, on); h -= dip * .2
                    for a in (.048, .143): tack = line(s - a, .0014) * line(t - .936, .0060); c = mix(c, THREAD * .8, tack * .9); h += tack * .3
            else: on, dip = dashes(np.abs(s), t, .0046); c = mix(c, THREAD, on); h = h - dip * .2; c = mix(c, rgb(186, 204, 224), step(.0052, .0064, np.abs(s)) * .4)
        c = mix(c, rgb(182, 202, 226), np.clip(fade, 0, 1) * .55); r = np.full(n, .92)
    elif look == 'belt':
        c, h, r = leather(p, rgb(112, 70, 40), rgb(150, 104, 66), .8); tip = part == 'belt.tip'; q = np.abs(t); cell = (s + .012) / .052; k = np.floor(cell); u = (cell - k - .5) * .052; flip = np.where(k % 2 == 0, 1, -1); v = t * flip
        # Tooled by hand: an eye in the middle of every span, scrolls around it, and a border.
        eye = np.hypot(u / 1.55, v); rings = line(eye - .0036, .0003, .0005) + line(eye - .0066, .0004, .0006) + (eye < .0014) * .9; ang = np.arctan2(v, u); spiral = np.hypot(np.abs(u) - .0185, v - .0035); turn = np.arctan2(v - .0035, np.abs(u) - .0185); scroll = line(((spiral * 1000 - turn / math.tau * 2.6) % 2.6 - 1.3) / 1000, .00028, .0005) * (spiral < .0072)
        leaf = line(v + .0088 - .0042 * np.cos(u * 190), .0003, .0005) * (np.abs(u) < .024) + line(v - .0100 + .0030 * np.cos(u * 260), .0003, .0005) * (np.abs(u) < .022); inside = q < .0132; cuts = np.clip((rings + scroll + leaf) * inside, 0, 1); edge = line(q - .0150, .0004, .0005)
        ground = inside * (1 - step(.0068, .0078, eye)) * 0 + inside * step(.0072, .0080, eye) * (spiral > .0076); dots = lump(flat(s * 1500, t * 1500)); h = h - cuts * .8 - edge * .6 - ground * (.25 + .3 * dots); c = c * (1 - .55 * cuts - .5 * edge - ground * (.10 + .22 * dots))[:, None]; c = mix(c, rgb(66, 40, 24), step(.0168, .0180, q) * .7)
        if tip:
            for a in (.080, .105, .130): hole = np.hypot(s - a, t); c = c * (1 - .9 * (1 - step(.0019, .0024, hole)))[:, None]; h -= (1 - step(.0019, .0026, hole)) * 1.5
    elif look == 'strap':
        c, h, r = leather(p, rgb(43, 41, 39), rgb(84, 79, 73), .5)
        if part in ('band.back', 'band.front', 'band.patch', 'band.join', 'band.plate', 'band.frog'):
            half = np.where(np.isin(part, ['band.plate']), .036, .0275); q = np.abs(t); crease = line(q - half + .0046, .0004, .0006); h -= crease * .5; c = c * (1 - .4 * crease)[:, None]; c = mix(c, rgb(112, 102, 90), step(half - .0022, half, q) * (.3 + .5 * cloud(p * 70)))
        else: c = mix(c, rgb(104, 96, 86), step(.0024, .0004, e) * .35); on, dip = dashes(e, d.a, .0040); c = mix(c, rgb(84, 78, 70), on * .6); h -= dip * .2
    elif look in ('boot', 'welt', 'lace', 'eyelet', 'sole'):
        if look == 'boot':
            c, h, r = leather(p, rgb(94, 64, 41), rgb(128, 96, 66), .6); b = json.load(open(os.path.join(LIB, 'boot.json'))); q = np.stack([np.abs(x), y], 1) - b['c']; u = (q @ np.array(b['u']) - b['heel']) / b['L']; v = q @ np.array(b['w']) - b['middle']
            # The quarters end in a curved seam at the instep and open over the tongue. A seam runs up the heel.
            quarter = u - (.685 - 1.9 * np.maximum(0, .085 - z) - 3.2 * np.maximum(0, .060 - z)); q = quarter * b['L'] * .8; on, dip = dashes(q, z * 1.4, -.0036); on2, dip2 = dashes(q, z * 1.4, -.0075); side = step(.0105, .0125, np.abs(v)); low = z < .108
            tongue = (np.abs(v) < .0115) & (z > .098) & (u > .3); h += (step(.0008, -.0008, q) * low + (z >= .108) * 1.) * 1.3 * np.where(z > .098, side, 1); lip = line(q, .0008, .0012) * low + line(np.abs(v) - .0120, .0008, .0012) * (z > .098) * (u > .3)
            heel = u - .20 - .55 * (z - .03); on3, dip3 = dashes(heel * b['L'], z, .0); st = np.maximum(np.maximum(on, on2) * low, on3); c = mix(c, rgb(150, 112, 72), st * .9); h = h - (np.maximum(dip, dip2) * low + dip3) * .4 + st * .2; c = c * (1 - .55 * np.clip(lip, 0, 1))[:, None]; c = np.where(tongue[:, None], c * .72, c)
            crease = np.sin((u - .70) * 95 + 4 * np.cos(v * 40) + cloud(p * 40) * 3) * np.exp(-((u - .72) / .045) ** 2) * step(.055, .075, z); h += crease * .55; c = mix(c, rgb(150, 112, 76), np.exp(-((u - .93) / .06) ** 2) * step(.45, .65, cloud(p * 55)) * .5)
        elif look == 'welt': c, h, r = leather(p, rgb(120, 82, 50), rgb(150, 112, 72), .5); on, _ = dashes(np.abs(z - .029) * 0, np.arctan2(y, x) * .12, 0, .004, .002); c = mix(c, rgb(176, 146, 104), on * .5)
        elif look == 'lace': tw = np.sin((x + y + z) * 2600); c = np.tile(rgb(74, 50, 32), (n, 1)) * (.85 + .2 * tw)[:, None]; h = tw * .15
        elif look == 'eyelet': c, r = np.tile(rgb(96, 82, 62), (n, 1)), np.full(n, .45)
        else: c = np.tile(rgb(52, 49, 45), (n, 1)) * (.8 + .4 * cloud(p * 120))[:, None]; h = (cloud(p * 400, 2) - .5) * .4
        dust = step(.10, .02, z) * step(.35, .75, cloud(p * 36)); c = mix(c, rgb(122, 108, 86), dust * .38); r = r + dust * .2
    elif look in ('nickel', 'steel', 'gunmetal'):
        base = {'nickel': rgb(168, 166, 160), 'steel': rgb(164, 164, 162), 'gunmetal': rgb(62, 62, 66)}[look]; stain = step(.45, .75, cloud(p * 260)); c = np.tile(base, (n, 1)) * (.86 + .2 * cloud(p * 700, 2))[:, None]; c = mix(c, base * .45, stain * .5); r = .30 + .22 * stain + .08 * lump(p * 1500); h = (lump(p * 900) - .5) * .06
    elif look == 'shell': c = np.tile(rgb(34, 33, 33), (n, 1)) * (.85 + .3 * cloud(p * 300))[:, None]; r = np.full(n, .42)
    elif look == 'gungrip': c = np.tile(rgb(40, 36, 33), (n, 1)); a, b = (y + z) / .0022, (y - z) / .0022; q = np.maximum(np.abs(a % 1 - .5), np.abs(b % 1 - .5)); h = -step(.36, .5, q) * .4; r = np.full(n, .6)
    elif look == 'plastic': c = np.tile(rgb(17, 17, 18), (n, 1)) * (.95 + .1 * lump(p * 600))[:, None]; r = .24 + .10 * step(.5, .8, cloud(p * 180))
    elif look == 'lens': c = np.tile(rgb(9, 10, 11), (n, 1)); r = .06 + .05 * step(.6, .8, cloud(p * 220))
    elif look == 'button': c = np.tile(rgb(54, 60, 74), (n, 1)) * (.8 + .4 * cloud(p * 300))[:, None]; r = np.full(n, .35)
    elif look == 'skin': return skin(d)
    elif look == 'eyes':
        return d.src[:, :3] * .92, h, np.full(n, .08), d.src[:, 3]   # the clear skin of the eye is not drawn, only what is behind it
    elif look in ('brows', 'lashes'):
        c = np.tile(rgb(104, 78, 52) if look == 'brows' else rgb(46, 34, 26), (n, 1)) * (.8 + .4 * d.src[:, :3].mean(1))[:, None]; return c, h, np.full(n, .7), d.src[:, 3]
    else: raise RuntimeError(look)
    return c, h, np.clip(r, .05, 1), None


def _seam(c, h, e, a, at, thread, ridge):
    c = mix(c, rgb(190, 206, 224), step(.0095, .0085, e) * lump(flat(a * 160, e * 60)) * .32); c = c * (1 - .42 * line(e, .0007, .0012))[:, None]; h = h + step(.0105, .0092, e) * ridge
    for q in at: on, dip = dashes(e, a, q); c = mix(c, thread, on); h = h - dip * .22 + on * .16
    return c, h


def folds(p, way, mid, wide, fine):
    """Small creases, longest across the cloth's fall."""
    q = p * np.array([fine * .45, fine * .45, fine * 1.3]); a = cloud(q, 2); return (1 - np.abs(a * 2 - 1) * 2.2) * .8


def skin(d):
    """A weathered man in his thirties: tan, two days without a razor, lines on the forehead."""
    p = d.p; x, y, z = p.T; n = len(p); c = d.src[:, :3].copy(); lum = c.mean(1); head = z > 1.52; ax = np.abs(x)
    c = c / np.maximum(.2, np.array([c[head, i].mean() for i in range(3)])) * rgb(172, 106, 70); c = mix(c, rgb(158, 84, 56), step(.45, .8, cloud(p * 26)) * .16)
    # Redder on nose, cheeks and ears, browner where the sun got to the arms and the throat.
    warm = np.exp(-(((ax - .0) / .018) ** 2 + ((z - 1.645) / .022) ** 2)) * (y < -.15) + .7 * np.exp(-(((ax - .046) / .022) ** 2 + ((z - 1.637) / .018) ** 2)) * (y < -.10) + (ax > .078) * (z > 1.6) * .7; c = mix(c, c * np.array([1.05, .82, .78]), np.clip(warm, 0, 1) * .42); c = mix(c, c * np.array([.93, .84, .77]), step(1.56, 1.44, z) * .4)
    pores = lump(p * 1500); fine = cloud(p * 700, 2); h = (.10 * (pores - .5) + .16 * (fine - .5)) * np.where(head, 1, .8); r = .50 + .10 * fine
    # Beard shadow: jaw, chin, lip and throat, none on the lips.
    jaw = step(1.632, 1.600, z + .25 * np.maximum(0, .055 - ax) * 0 + (ax < .030) * .012) * step(1.520, 1.555, z) * step(-.045, -.075, y); lips = np.exp(-((ax / .030) ** 4 + ((z - 1.6085) / .0088) ** 4)); beard = jaw * (1 - np.clip(lips * 1.6, 0, 1)); hairs = step(.60, .72, lump(p * np.array([2400, 2400, 1500]))); c = mix(c, c * np.array([.72, .70, .70]), beard * .30); c = mix(c, rgb(84, 62, 46), beard * hairs * .38); h += beard * hairs * .12; r += beard * .08
    c = mix(c, rgb(172, 104, 88), np.clip(lips, 0, 1) * .45); r = r - lips * .10
    for k, at in enumerate((1.722, 1.734)): q = z - at - .003 * np.cos(x * 60) - .0008 * np.sin(x * 210 + k); w = line(q, .0004, .0013) * step(.052, .030, ax) * (y < -.13); h -= w * .45; c = c * (1 - .13 * w)[:, None]
    for m in (-1, 1): w = line(x - m * .0062 - (z - 1.70) * .1 * m, .0003, .0010) * np.exp(-((z - 1.700) / .008) ** 2) * (y < -.145); h -= w * .5; c = c * (1 - .16 * w)[:, None]
    # The scalp is as dark as the hair that grows there, down to the sideburns.
    import hair as H
    front = 1.742 - z; grown = np.where(z > 1.715, y + .128 - np.maximum(0, front) * 1.3 - np.maximum(0, ax - .035) * .55, np.where(z > 1.668, y + .092 - (1.715 - z) * .25, np.where(z > 1.60, y - np.where(ax > .05, .004, -.03), np.where(z > 1.572, y + .012, -1.)))); burn = (ax > .060) * step(-.090, -.080, y) * step(-.050, -.058, y) * step(1.628, 1.650, z) * (z < 1.70)
    on = np.maximum(step(-.008, .004, grown + (cloud(p * 260, 2) - .5) * .020) * step(1.560, 1.594, z + (cloud(p * 300 + 3, 2) - .5) * .02), step(.92, 1.16, burn * .8 + .55 * lump(p * np.array([2400, 2400, 420])))); strands = lump(p * np.array([2400, 2400, 300])); c = mix(c, rgb(96, 72, 48) * (.55 + .6 * strands)[:, None], on * .94); r = r + on * .15; h += on * (strands - .5) * .5
    # Arms and hands: veins, hair and grime.
    arm = (ax > .25).astype(float); vein = 1 - np.abs(cloud(p * np.array([26, 26, 20]) + 3, 2) * 2 - 1) * 9; h += arm * np.clip(vein, 0, 1) * .5; fuzz = step(.66, .74, lump(p * np.array([900, 330, 900]))); c = mix(c, rgb(130, 96, 66), arm * fuzz * .22); c = mix(c, rgb(112, 82, 62), arm * step(.50, .78, cloud(p * 45 + 5)) * .30)
    c = mix(c, c * np.array([.80, .74, .70]), step(.55, .78, cloud(p * 34 + 11)) * .28)
    return c, h, np.clip(r, .3, 1), None


def locks(w, h_):
    """Eight pictures of a lock of hair, root on top, that thins out toward its tip. The last two have only a few hairs."""
    rng = np.random.default_rng(8); color, height, solid = np.zeros((h_, w, 3), np.float32), np.zeros((h_, w), np.float32), np.zeros((h_, w), np.float32); one = w // 8; y = np.arange(h_)
    for k in range(8):
        few = k > 5; count = 26 if few else 130; mid = rng.uniform(.3, .7)
        for i in range(count):
            x0 = rng.uniform(.10, .90) if not few else rng.uniform(.25, .75); end = rng.uniform(.45, .99) if rng.random() < .6 else rng.uniform(.25, .6); end = min(.99, end * (1.06 - .35 * abs(x0 - mid))); t = y / h_; tip = mid + (x0 - mid) * rng.uniform(.25, .8) + rng.normal(0, .05); bend = rng.normal(0, .035); path = x0 + (tip - x0) * t ** 1.5 + bend * np.sin(t * rng.uniform(3, 8) + rng.uniform(0, 6)); path = np.clip(path, .03, .97) * one
            wide = rng.uniform(.9, 1.9) * one / 128 * (1.5 if not few else 1.0) * np.clip((end - t) / .22, 0, 1) ** .6; tone = rng.beta(2.2, 2.2); hue = mix(rgb(80, 59, 39), rgb(182, 146, 105), np.array([tone]))[0]; lift = rng.uniform(.3, 1)
            for o in range(-4, 5):
                q = np.floor(path).astype(int) + o; d = np.abs(q + .5 - path); a = np.clip(wide - d + .5, 0, 1); ok = (q >= 0) & (q < one) & (a > 0) & (t < end); yy, xx = y[ok], q[ok] + k * one; round_ = np.sqrt(np.clip(1 - (d[ok] / np.maximum(wide[ok], .6)) ** 2, 0, 1)); over = lift * round_ >= height[yy, xx]; yy, xx, a_ = yy[over], xx[over], a[ok][over]
                shade = (.62 + .38 * round_[over]) * (.60 + .46 * np.minimum(1, t[yy] * 3)); color[yy, xx] = color[yy, xx] * (1 - a_[:, None]) + (hue * shade[:, None]) * a_[:, None]; height[yy, xx] = (lift * round_)[over]; solid[yy, xx] = np.maximum(solid[yy, xx], a_)
    # Empty dots take the colour of hair, or the rims of the locks go black.
    fill = np.where(solid[..., None] > .3, color, 0); mean = np.array([fill[..., i].sum() / (solid > .3).sum() for i in range(3)]); color = np.where(solid[..., None] > .3, color, mean * .8); return color, height * .35, solid


def light(size):
    """How open every spot is, baked once with the whole man standing there."""
    file = os.path.join(LIB, 'shade.npy')
    if 'again' in args and os.path.exists(file): return np.load(file)
    from look import stage
    stage(); s = bpy.context.scene; s.cycles.samples = 24; s.render.bake.margin = 6; made = []
    for n in ('player', 'player.band', 'player.shades'):
        o = bpy.data.objects[n].copy(); o.data = o.data.copy(); o.modifiers.clear(); o.parent = None; s.collection.objects.link(o); made.append(o); bpy.data.objects[n].hide_render = True
    # Hair is left out, for its ribbons are solid here.
    import bmesh
    bm = bmesh.new(); bm.from_mesh(made[0].data); part = bm.faces.layers.int['part']; names = json.load(open(os.path.join(LIB, 'parts.json')))['parts']; bmesh.ops.delete(bm, geom=[f for f in bm.faces if names[f[part]][1] in ('hair', 'lashes', 'brows') or names[f[part]][0] == 'bootR'], context='FACES'); bm.to_mesh(made[0].data); bm.free()
    img = bpy.data.images.new('ao', size, size, float_buffer=True); m = bpy.data.materials.new('ao'); m.use_nodes = True; node = m.node_tree.nodes.new('ShaderNodeTexImage'); node.image = img; m.node_tree.nodes.active = node; s.world.light_settings.distance = .12; bpy.ops.object.select_all(action='DESELECT')
    for o in made: o.data.materials.clear(); o.data.materials.append(m); o.data.polygons.foreach_set('material_index', [0] * len(o.data.polygons)); o.select_set(True); o.data.uv_layers.active = o.data.uv_layers['UVMap']; o.data.uv_layers['UVMap'].active_render = True
    bpy.context.view_layer.objects.active = made[0]; bpy.ops.object.bake(type='AO', use_clear=True, margin=6); px = np.empty(size * size * 4, np.float32); img.pixels.foreach_get(px); out = px.reshape(size, size, 4)[::-1, :, 0].copy(); np.save(file, out)
    for o in made: bpy.data.objects.remove(o)
    return out


def raster(o, size, tri, bary, base):
    """Writes which triangle covers each dot, and where in it."""
    me = o.data; me.calc_loop_triangles(); T = np.empty(len(me.loop_triangles) * 3, int); me.loop_triangles.foreach_get('loops', T); T = T.reshape(-1, 3); uv = np.empty(len(me.loops) * 2, np.float32); me.uv_layers['UVMap'].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2); q = np.stack([uv[:, 0], 1 - uv[:, 1]], 1) * size - .5; skip = [i for i, n in enumerate(PARTS) if n[1] == 'hair' or n[0] == 'bootR']; F = np.empty(len(me.loop_triangles), int); me.loop_triangles.foreach_get('polygon_index', F); part = np.empty(len(me.polygons), int); me.attributes['part'].data.foreach_get('value', part); P_ = part[F]; A = q[T]
    lo, hi = np.maximum(0, np.floor(A.min(1) - .6).astype(int)), np.minimum(size - 1, np.ceil(A.max(1) + .6).astype(int)); D_ = (A[:, 1, 0] - A[:, 0, 0]) * (A[:, 2, 1] - A[:, 0, 1]) - (A[:, 2, 0] - A[:, 0, 0]) * (A[:, 1, 1] - A[:, 0, 1])
    for i in np.nonzero((np.abs(D_) > 1e-7) & ~np.isin(P_, skip))[0]:
        a, b, c = A[i]; X, Y = np.meshgrid(np.arange(lo[i, 0], hi[i, 0] + 1), np.arange(lo[i, 1], hi[i, 1] + 1)); u = ((X - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (Y - a[1])) / D_[i]; v = ((b[0] - a[0]) * (Y - a[1]) - (X - a[0]) * (b[1] - a[1])) / D_[i]; k = (u >= -1e-4) & (v >= -1e-4) & (u + v <= 1.0001); tri[Y[k], X[k]] = base + i; bary[Y[k], X[k], 0] = u[k]; bary[Y[k], X[k], 1] = v[k]
    co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co); lv = np.empty(len(me.loops), int); me.loops.foreach_get('vertex_index', lv); get = lambda n: (lambda z: (me.uv_layers[n].data.foreach_get('uv', z), z.reshape(-1, 2))[1])(np.empty(len(me.loops) * 2, np.float32))
    return co.reshape(-1, 3)[lv[T]], get('fabric')[T], get('src')[T], P_, A


def edges_of(A, P_, size):
    """Lines around every island, as points with how far along the edge they are, on a grid for quick search."""
    key = np.round(A, 2).reshape(-1, 2); _, idx = np.unique(key, axis=0, return_inverse=True); idx = idx.reshape(-1, 3); seen = {}
    for i, (a, b, c) in enumerate(idx):
        for m, (p, q) in enumerate(((a, b), (b, c), (c, a))): seen.setdefault((min(p, q), max(p, q)), []).append((i, m))
    return [(A[v[0][0], v[0][1]], A[v[0][0], (v[0][1] + 1) % 3], P_[v[0][0]]) for v in seen.values() if len(v) == 1]


def main():
    global PARTS
    bpy.ops.wm.open_mainfile(filepath=os.path.join(LIB, 'hero.blend')); info = json.load(open(os.path.join(LIB, 'parts.json'))); PARTS = info['parts']; dots = info['dots'] * SIZE
    tri, bary = np.full((SIZE, SIZE), -1, np.int32), np.zeros((SIZE, SIZE, 2), np.float32); C, B, S, PP, AA, base = [], [], [], [], [], 0
    for n in ('player', 'player.band', 'player.shades'): c, f, s, p, a = raster(bpy.data.objects[n], SIZE, tri, bary, base); C.append(c); B.append(f); S.append(s); PP.append(p); AA.append(a); base += len(c)
    C, B, S, PP, AA = map(np.concatenate, (C, B, S, PP, AA)); told('dots', round(float((tri >= 0).mean()), 3), 'of the sheet')
    # How far each dot is from the edge of its piece, and along it.
    near, along = np.full((SIZE, SIZE), 1e3, np.float32), np.zeros((SIZE, SIZE), np.float32); reach = int(.014 * dots * 1.4) + 1
    want = {i for i, (n, l) in enumerate(PARTS) if l in ('shirt', 'jeans', 'plaid', 'lapel', 'strap')}
    for a, b, p in edges_of(AA, PP, SIZE):
        if p not in want: continue
        d = b - a; L = math.hypot(*d); lo = np.maximum(0, np.floor(np.minimum(a, b) - reach).astype(int)); hi = np.minimum(SIZE - 1, np.ceil(np.maximum(a, b) + reach).astype(int))
        if L < 1e-3: continue
        X, Y = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1)); q = np.clip(((X - a[0]) * d[0] + (Y - a[1]) * d[1]) / L, 0, L); far = np.hypot(X - a[0] - q * d[0] / L, Y - a[1] - q * d[1] / L); w = near[lo[1]:hi[1] + 1, lo[0]:hi[0] + 1]; k = far < w; w[k] = far[k]
        # Along the edge: seams run mostly up or across, so the place on the sheet will do.
        run = (X if abs(d[0]) > abs(d[1]) else Y).astype(np.float32); along[lo[1]:hi[1] + 1, lo[0]:hi[0] + 1][k] = run[k]
    told('edges'); shade = light(2048 if SIZE > 2048 else SIZE); told('light'); k = SIZE // len(shade); shade = np.kron(shade, np.ones((k, k), np.float32)) if k > 1 else shade
    for _ in range(2): shade = (shade + np.roll(shade, 1, 0) + np.roll(shade, 1, 1) + np.roll(shade, (1, 1), (0, 1))) / 4
    color, high, rough, solid = np.zeros((SIZE, SIZE, 3), np.float32), np.zeros((SIZE, SIZE), np.float32), np.full((SIZE, SIZE), .8, np.float32), np.ones((SIZE, SIZE), np.float32); mine = np.where(tri >= 0, PP[np.maximum(tri, 0)], -1)
    pictures = {'skin': (P.find('middleage_caucasian_male', '.mhmat').rsplit(os.sep, 1)[0], 'middleage_lightskinned_male_diffuse.png'), 'eyes': (os.path.join(P.PACKS, 'makehuman_system_assets', 'eyes', 'materials'), 'blue_eye.png')}
    for n in ('eyebrow010', 'eyelashes01'):
        folder = os.path.dirname(P.find(n, '.mhclo')); pictures['brows' if 'brow' in n else 'lashes'] = (folder, next(f for f in os.listdir(folder) if f.endswith('.png')))
    pictures = {k_: P.pixels(os.path.join(*v), 2048 if k_ == 'skin' else 1024) for k_, v in pictures.items()}
    for i, (name, look) in enumerate(PARTS):
        Y, X = np.nonzero(mine == i)
        if not len(Y): continue
        T, w = tri[Y, X], bary[Y, X]; w = np.stack([1 - w.sum(1), w[:, 0], w[:, 1]], 1)[..., None]; f = (B[T] * w).sum(1); src = None
        if look in pictures:
            pic = pictures[look]; q = (S[T] * w).sum(1); m = len(pic); gx, gy = np.clip(q[:, 0] * m - .5, 0, m - 1.001), np.clip((1 - q[:, 1]) * m - .5, 0, m - 1.001); ix, iy = gx.astype(int), gy.astype(int); fx, fy = (gx - ix)[:, None], (gy - iy)[:, None]; src = (pic[iy, ix] * (1 - fx) + pic[iy, ix + 1] * fx) * (1 - fy) + (pic[iy + 1, ix] * (1 - fx) + pic[iy + 1, ix + 1] * fx) * fy
        import assemble as Z
        sharp = dots * Z.SHARP.get(look, 1); d = Dots(p=(C[T] * w).sum(1).astype(np.float32), s=f[:, 0], t=f[:, 1], src=src, e=near[Y, X] / sharp, a=along[Y, X] / sharp, low=.124); c, h, r, a = paint(name, look, d)
        o = np.clip(shade[Y, X], 0, 1); deep = {'skin': .45, 'eyes': .25, 'brows': 0, 'lashes': 0, 'lens': .1, 'plastic': .2, 'seat': .35, 'coin': .35, 'fly': .45, 'pocket': .45, 'flap': .5, 'hair': .45}.get(look, .72); c = c * (1 - deep * (1 - o ** .8))[:, None]
        if not (np.isfinite(c).all() and np.isfinite(h).all()): raise ValueError(f'{name}: a color or height is no number')
        color[Y, X], high[Y, X], rough[Y, X] = c, h * sharp / 1000 * (1.65 if look == 'skin' else 1), r
        if a is not None: solid[Y, X] = a
        told(name, look, len(Y))
    # Colours reach a little past every edge, so that no seam shows from afar.
    full = tri >= 0
    for _ in range(5):
        for ax, by in ((0, 1), (0, -1), (1, 1), (1, -1)):
            e = ~full & np.roll(full, by, ax); color[e], high[e], rough[e], solid[e] = np.roll(color, by, ax)[e], np.roll(high, by, ax)[e], np.roll(rough, by, ax)[e], np.roll(solid, by, ax)[e]; full |= e
    q = np.array(info['locks']) * SIZE; x0, x1 = sorted((round(q[:, 0].min()), round(q[:, 0].max()))); y0, y1 = SIZE - round(q[:, 1].max()), SIZE - round(q[:, 1].min()); turned = abs(q[1][0] - q[0][0]) < 1; w, h_ = ((y1 - y0, x1 - x0) if turned else (x1 - x0, y1 - y0)); c, h, a = locks(w, h_)
    # Laid the way the packer turned the frame: u runs along its first side, v along its last.
    gy, gx = np.mgrid[y0:y1, x0:x1]; pt = np.stack([gx + .5, SIZE - gy - .5], -1) - q[0]; U, V_ = q[1] - q[0], q[3] - q[0]; u, v = pt @ U / (U @ U), pt @ V_ / (V_ @ V_); iu, iv = np.clip((u * w).astype(int), 0, w - 1), np.clip(((1 - v) * h_).astype(int), 0, h_ - 1)
    color[y0:y1, x0:x1], high[y0:y1, x0:x1], solid[y0:y1, x0:x1], rough[y0:y1, x0:x1] = c[iv, iu], h[iv, iu] * w / 8 / 10, a[iv, iu], .50
    dx, dy = (np.roll(high, -1, 1) - np.roll(high, 1, 1)) / 2, (np.roll(high, -1, 0) - np.roll(high, 1, 0)) / 2; edge = mine != np.roll(mine, 1, 1); edge |= mine != np.roll(mine, -1, 1); edge |= mine != np.roll(mine, 1, 0); edge |= mine != np.roll(mine, -1, 0); dx[edge] = dy[edge] = 0; k = 1 / np.sqrt(dx * dx + dy * dy + 1)
    relief = np.stack([-dx * k * .5 + .5, -dy * k * .5 + .5, rough], -1)
    for file, px in (('color', np.concatenate([color, solid[..., None]], -1)), ('relief', relief)): told(file, P.save(os.path.join(LIB, file + '.webp'), px, 92))


if __name__ == '__main__': main()
