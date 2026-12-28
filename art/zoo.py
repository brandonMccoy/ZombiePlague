"""Sculpts the dead animals of the zoo, level 8: hyena, chimp, rhino, python, vulture and penguin. The lion is in lion.py.

    KIND=hyena blender --background --python art/zoo.py        (QUICK=1 for a rough look)

All measures are metres of the living animal. The models are S times smaller, so that the steps of dog.py find what they expect, and the
game makes them bigger again. Each animal brings its shape, coat, wounds and hard parts; the rot, the gore and the blood are the same for all.
Writes src/assets/models/<kind>/.
"""
import math, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import dog as D
import boss as B
from dog import V, cloud, cone, cut, egg, join, noise, step
from boss import mirrored, mix, tones

KIND = os.environ.get('KIND', 'hyena')
rng = np.random.default_rng(17)
TAU = 2 * math.pi
IVORY, ROOT, CLAW, BLACK = (.62, .52, .32), (.24, .11, .05), (.05, .042, .036), (.03, .026, .024)


def cones(m, *points):
    """A limb through several points (x, y, z, r)."""
    out = None
    for a, b in zip(points, points[1:]):
        c = cone(m, a[:3], b[:3], a[3], b[3]); out = c if out is None else join(out, c, min(a[3], b[3]) * .8)
    return out


def ear(p, m, at, face, rx, ry, thick, torn=True):
    e = m - V(*at); face = V(*face); face = face / np.linalg.norm(face); out = np.cross(V(0, 1, 0), face); u, w, v = e @ out, e @ face, e[:, 1]
    d = np.maximum(np.hypot(u / rx, v / ry) * min(rx, ry) - min(rx, ry), np.abs(w + .3 * (u * u + v * v) / rx) - thick)
    if not torn: return d
    bite = np.minimum(np.hypot(u - rx * .5, v - ry * .8) - rx * .5, np.maximum(np.abs(u + rx * .2 + v * .3) - rx * .1, ry * .2 - v)); return np.where(p[:, 0] > 0, np.maximum(d, -bite), d)


def paw(m, d, x, z, k, claws=4):
    d = join(d, egg(m, (x, .052 * k, z - .055 * k), (.056 * k, .046 * k, .072 * k)), .025 * k)
    for tx, tz in TOES: d = join(d, egg(m, (x + tx * k, .036 * k, z + tz * k), (.0185 * k, .029 * k, .034 * k)), .008 * k)
    return d


TOES = ((-.040, -.012), (-.014, .012), (.014, .012), (.040, -.012))


def fur(p, parts):
    """Hair lying along the body, 0 to 1. `parts` are (how much, which way)."""
    g = p / S; bend = (noise(g * 14) - .5) * .02; out = np.zeros(len(p), np.float32); left = np.ones(len(p), np.float32)
    for w, way in parts:
        w = np.minimum(w, 1) * left; left = left - w; f = V(*way); f = f / np.linalg.norm(f); s = np.cross(f, V(1, 0, 0)); s = s / max(1e-6, np.linalg.norm(s))
        q = np.stack([g @ f * 26, (g @ s + bend) * 210, (g[:, 0] + bend) * 210], 1); out = out + w * (noise(q) * .6 + noise(q * V(1.7, 2.3, 2.3) + 11) * .4)
    return out


def quad(fore, hind, *rest):
    """The bones of the legs of something on four of them."""
    out = dict(rest)
    for s, m in (('L', 1), ('R', -1)):
        f, h = [[(m * x, y, z) for x, y, z in q] for q in (fore, hind)]
        out |= {'scap' + s: ('chest', f[0], f[1], .08 * S), 'arm' + s: ('scap' + s, f[1], f[2], RAD[0]), 'fore' + s: ('arm' + s, f[2], f[3], RAD[1]), 'wrist' + s: ('fore' + s, f[3], f[4], RAD[2]), 'fingers' + s: ('wrist' + s, f[4], f[5], RAD[3]),
                'thigh' + s: ('hips', h[0], h[1], RAD[4]), 'shin' + s: ('thigh' + s, h[1], h[2], RAD[5]), 'hock' + s: ('shin' + s, h[2], h[3], RAD[6]), 'toes' + s: ('hock' + s, h[3], h[4], RAD[7])}
    return out


class Beast:
    """What an animal has if it does not say otherwise. Wounds are (middle, radii, how deep)."""
    wounds, eyes, eye_r, box, tris, size, blend, mange = [], (0, 0, 0), .01, None, 9000, 1024, .014, .585
    inner = ribs_at = zoom = mouth_from = None
    fed, bare = [], None                       # blood round these spots, (middle, radii)
    dirt = .5

    def mouth(self, p): return np.full(len(p), 9., np.float32)
    def hairy(self, p): return np.ones(len(p), np.float32)
    def detail(self, p, m, d): return d
    def after(self, p, m, c, rough, h, small, tiny): return c, rough, h
    def hold(self, d, p, i):
        """Which side of the bite a corner is on."""
        z, line, wide = self.mouth_from; front = (p[:, 2] > z) & (np.abs(p[:, 0]) < wide) & (p[:, 1] > self.mouth_low); up = p[:, 1] > line(p)
        d[front & up, i('jaw')] += .3; d[front & ~up, i('head')] += .3; d[~front, i('jaw')] += .06


def wedge(p, z0, y0, top, low, wide):
    """An open mouth. It begins at z0, y0; `top` and `low` are how its edges fall going forward."""
    a = p[:, 2] - z0
    return np.maximum.reduce([p[:, 1] - (y0 - a * top), (y0 - .006 * S - a * low) - p[:, 1], -a, np.abs(p[:, 0]) - wide])


# ------------------------------------------------------------------ hyena
class Hyena(Beast):
    FORE = [(.070, .87, .30), (.105, .67, .43), (.115, .50, .25), (.110, .21, .285), (.110, .062, .31), (.110, .025, .40)]
    HIND = [(.085, .67, -.42), (.128, .47, -.27), (.112, .245, -.52), (.112, .062, -.465), (.112, .025, -.37)]
    wounds = [((.150, .72, -.02), (.10, .125, .17), 1), ((-.120, .60, -.42), (.06, .11, .08), 0), ((-.052, .985, .90), (.035, .035, .075), 0)]
    inner, ribs_at = ((0, .72, -.02), (.125, .165, .34)), (.72, .152, .192, .072, .0115, -.02, .30)
    eyes, eye_r, box, tris, size = (.0535, 1.062, .846), .0165, (V(-.26, -.02, -.78), V(.26, 1.30, 1.10)), 10500, 1536
    fed = [((0, .93, .96), (.13, .15, .16)), ((0, .70, .40), (.16, .24, .16)), ((0, .08, .32), (.3, .12, .3))]
    mouth_from, mouth_low = (.795, lambda p: .968 - (p[:, 2] - .79) * .15, .075), .84

    def bones(self):
        return quad(self.FORE, self.HIND, ('hips', (None, (0, .70, -.36), (0, .68, -.52), .11)), ('spine', ('hips', (0, .74, -.24), (0, .74, -.04), .12)), ('chest', ('spine', (0, .76, .02), (0, .75, .30), .16)),
                    ('neck', ('chest', (0, .85, .38), (0, .99, .60), .11)), ('head', ('neck', (0, 1.02, .67), (0, 1.0, .97), .07)), ('jaw', ('head', (0, .962, .745), (0, .903, .93), .025)),
                    ('tail1', ('hips', (0, .69, -.55), (0, .53, -.625), .03)), ('tail2', ('tail1', (0, .53, -.625), (0, .36, -.645), .03)))

    def mouth(self, p): return wedge(p, .79, .972, .03, .27, .062)

    def hide(self, p, m, fine):
        d = egg(m, (0, .72, .17), (.160, .215, .29), -12); d = join(d, egg(m, (0, .72, -.12), (.145, .175, .25), 10), .07); d = join(d, egg(m, (0, .705, -.32), (.092, .098, .20), 12), .08); d = join(d, egg(m, (.045, .665, -.43), (.082, .115, .15), 22), .07)
        d = join(d, cone(m, (0, .925, .24), (0, .765, -.42), .040, .036), .06); d = join(d, egg(m, (.060, .925, .27), (.022, .04, .07)), .04); d = join(d, egg(m, (.06, .765, -.37), (.018, .022, .045)), .03)
        d = join(d, cone(m, (0, .80, .28), (0, 1.0, .66), .140, .102), .08); d = join(d, cone(m, (0, .66, .34), (0, .92, .64), .075, .06), .06); d = join(d, egg(m, (.098, .69, .36), (.055, .14, .10), 25), .05)
        f, h = self.FORE, self.HIND; d = join(d, paw(m, cones(m, (*f[1], .062), (*f[2], .046), (*f[3], .033), (*f[4], .029)), .110, .40, .72), .05)
        leg = join(cone(m, h[0], h[1], .098, .060), egg(m, (.105, .58, -.49), (.055, .13, .07), -18), .05); leg = join(leg, cones(m, (*h[1], .055), (*h[2], .030), (*h[3], .028)), .035); leg = join(leg, cone(m, (.112, .36, -.47), (.112, .255, -.548), .012, .015), .02); d = join(d, paw(m, leg, .112, -.37, .70), .05)
        d = join(d, cones(m, (0, .69, -.53, .034), (0, .53, -.625, .022), (0, .37, -.645, .020)), .03)
        k = egg(m, (0, 1.045, .735), (.086, .082, .115), 4); k = join(k, egg(m, (.055, 1.0, .755), (.044, .062, .072)), .035); k = join(k, cone(m, (0, 1.118, .67), (0, 1.108, .775), .013, .012), .035)
        k = join(k, cone(m, (0, 1.035, .83), (0, 1.008, .965), .055, .043), .035); k = join(k, egg(m, (.024, .990, .925), (.033, .030, .062)), .018); k = join(k, egg(m, (.045, 1.087, .825), (.021, .011, .030), -10), .014); k = join(k, egg(m, (.064, 1.030, .835), (.022, .015, .035)), .018); k = join(k, egg(m, (0, 1.024, 1.005), (.026, .021, .019)), .010)
        k = cut(k, egg(m, (.012, 1.022, 1.024), (.0055, .005, .010)), .003); d = join(d, k, .035)
        jaw = join(cone(m, (.036, .955, .765), (.018, .905, .93), .024, .018), cone(m, (0, .945, .79), (0, .903, .94), .023, .019), .02); d = np.minimum(d, join(d, jaw, .012)); d = cut(d, self.mouth(p), .005); d = np.minimum(d, join(egg(p, (.004, .945, .87), (.024, .008, .085), -17), egg(p, (.018, .905, .965), (.020, .012, .030), 40), .02))
        return join(d, ear(p, m, (.083, 1.148, .690), (.35, .05, .93), .046, .056, .0075), .012)

    def detail(self, p, m, d):
        lean = p[:, 2] + (.92 - p[:, 1]) * .3; side = step(.06, .11, m[:, 0]) * step(.53, .60, p[:, 1]) * step(.90, .84, p[:, 1]) * step(-.36, -.24, p[:, 2]) * step(.28, .16, p[:, 2]); d = d - side * np.cos((lean + 2) / .072 * TAU) * .0075
        d = d - np.exp(-(m[:, 0] / .018) ** 2) * step(.76, .80, p[:, 1]) * step(.30, .20, p[:, 2]) * (.004 + .006 * np.cos(p[:, 2] / .05 * TAU)); d = d - (cloud(p * 13) - .5) * .010
        snout = step(.87, .90, p[:, 2]) * step(.99, 1.01, p[:, 1]); return d + .0016 * snout * np.sin(p[:, 2] * 620 + m[:, 0] * 300)

    def ways(self, p): return [(step(.50, .40, p[:, 1]), (0, -1, .05)), (step(.80, .88, p[:, 2]) * step(.8, .9, p[:, 1]), (0, .2, -1)), (step(-.52, -.56, p[:, 2]), (0, -.95, -.3)), (np.ones(len(p)), (0, -.5, -.87))]

    def coat(self, p, m, hair, big, small):
        height = p[:, 1] + (big - .5) * .15; c = mix(V(.175, .118, .062) + 0 * p, V(.075, .050, .030), step(.80, .94, height) * .8); c = mix(c, V(.24, .18, .11), step(.62, .54, height) * step(.10, .04, m[:, 0]))
        spot = step(.60, .66, noise(p * V(13, 13, 13) + 31) * .8 + noise(p * 31) * .2) * step(.56, .50, p[:, 2]) * step(.24, .36, p[:, 1]); c = mix(c, V(.030, .019, .013), spot * .9)
        c = mix(c, V(.030, .021, .016), np.clip(step(.32, .18, height) + step(.90, .97, p[:, 2]) * step(.8, .9, p[:, 1]) + step(-.60, -.64, p[:, 2]), 0, 1) * .85); return c

    def after(self, p, m, c, rough, h, small, tiny):
        n = step(.034, .026, np.linalg.norm((p - V(0, 1.024, 1.008)) * V(1, 1.2, 1.2), axis=1)); return mix(c, V(.014, .012, .012) + 0 * p, n), rough * (1 - n) + .22 * n, h

    def hard(self):
        out = []
        for m in (1, -1):
            fang(out, 'head', (m * .031, .974, .958), 1, .046, .0100, (-m * .002, -.006)); fang(out, 'jaw', (m * .022, .920, .934), -1, .038, .0090, (m * .003, -.004))
            for i in range(3): fang(out, 'head', (m * (.005 + i * .0085), .975, .982 - i * .004), 1, .016, .0042, (0, 0)); fang(out, 'jaw', (m * (.004 + i * .006), .914, .955 - i * .003), -1, .014, .0036, (0, 0))
            for i in range(5): z = .925 - i * .026; fang(out, 'head', (m * (.036 + i * .0035), .975, z), 1, .021 + .008 * (i in (1, 2)), .0098, (0, 0)); fang(out, 'jaw', (m * (.027 + i * .0045), .927 + i * .0075, z - .008), -1, .020 + .007 * (i in (1, 2)), .0092, (0, 0))
            claws(out, m, .110, .40, .72, 'fingers'); claws(out, m, .112, -.37, .70, 'toes')
        locks(out, self, 330, lambda t: ((0, .90 + .17 * t, .20 + .46 * t), 'neck' if t > .45 else 'chest', (.050, .034, .024), (.13, .092, .055), (.07, .12), .045), up=.8)
        locks(out, self, 110, lambda t: ((0, .84 - .10 * t, .16 - .50 * t), 'spine' if t < .6 else 'hips', (.050, .034, .024), (.12, .085, .05), (.05, .08), .045), up=.8)
        for i in range(40): a = rng.uniform(0, TAU); o = V(math.cos(a), 0, math.sin(a)); g, c = B.lock(rng, V(0, .50 - .16 * rng.random(), -.635) + o * .012, (o * .25 + V(0, -1, -.15)).astype(np.float32), o, rng.uniform(.10, .15), .04, rng.uniform(-.8, .8), V(.045, .030, .02) * 2); out.append(('tail2', g, c))
        drool(out, .952, .915, (.90, .97), .025); return shreds(out, self, 0, 'spine')


# ------------------------------------------------------------------ chimp
class Chimp(Beast):
    FORE = [(.080, .88, .13), (.172, .845, .175), (.215, .52, .13), (.200, .175, .235), (.200, .062, .262), (.200, .022, .195)]
    HIND = [(.085, .485, -.32), (.170, .345, -.09), (.140, .088, -.245), (.150, .035, -.110), (.150, .020, -.030)]
    wounds = [((-.150, .72, .03), (.09, .12, .11), 1), ((.044, .985, .435), (.026, .030, .045), 0), ((.17, .43, -.17), (.06, .09, .06), 0), ((.215, .40, .175), (.045, .10, .045), 0)]
    inner, ribs_at = ((0, .72, .03), (.115, .15, .19)), (.71, -.160, .185, .056, .0095, .03, .17)
    eyes, eye_r, box, tris, size, mange = (.0305, 1.0405, .3985), .0128, (V(-.32, -.02, -.50), V(.32, 1.18, .56)), 11500, 1536, .62
    fed = [((0, .93, .47), (.10, .12, .10)), ((0, .78, .24), (.13, .16, .12)), ((.20, .10, .24), (.09, .20, .12)), ((-.20, .10, .24), (.09, .20, .12))]
    mouth_from, mouth_low = (.362, lambda p: .962 - (p[:, 2] - .36) * .24, .062), .86

    def bones(self):
        return quad(self.FORE, self.HIND, ('hips', (None, (0, .53, -.28), (0, .48, -.40), .10)), ('spine', ('hips', (0, .60, -.17), (0, .69, -.04), .12)), ('chest', ('spine', (0, .72, .01), (0, .83, .17), .15)),
                    ('neck', ('chest', (0, .88, .21), (0, .96, .28), .075)), ('head', ('neck', (0, 1.0, .30), (0, 1.02, .47), .07)), ('jaw', ('head', (0, .965, .345), (0, .895, .465), .022)))

    def mouth(self, p): return wedge(p, .36, .966, .0, .44, .047)

    def hide(self, p, m, fine):
        d = cone(m, (0, .54, -.27), (0, .76, .10), .112, .160); d = join(d, egg(m, (0, .585, -.06), (.120, .115, .17), 30), .06); d = join(d, cone(m, (0, .84, .13), (.150, .845, .165), .092, .072), .06); d = join(d, egg(m, (.055, .475, -.345), (.082, .082, .085)), .05); d = join(d, egg(m, (.07, .87, .07), (.05, .06, .08)), .05)
        d = join(d, cone(m, (0, .86, .18), (0, .985, .295), .092, .070), .06); f, h = self.FORE, self.HIND
        arm = cones(m, (*f[1], .066), (.200, .70, .155, .058), (*f[2], .043)); arm = join(arm, cones(m, (*f[2], .046), (.212, .40, .165, .050), (*f[3], .030)), .025); arm = join(arm, egg(m, (.200, .115, .250), (.040, .052, .026), 8), .02)
        for i, x in enumerate((-.030, -.010, .010, .030)): arm = join(arm, cones(m, (.200 + x, .085, .262, .0135), (.200 + x * 1.1, .040, .285 - abs(x) * .3, .0135), (.200 + x * 1.1, .0145, .240, .0125), (.200 + x, .020, .190, .0105)), .005)
        arm = join(arm, cones(m, (.168, .130, .252, .013), (.158, .085, .280, .011), (.160, .052, .292, .008)), .012); d = join(d, arm, .05)
        leg = cones(m, (*h[0], .085), (.140, .40, -.18, .068), (*h[1], .050)); leg = join(leg, cones(m, (*h[1], .048), (.158, .24, -.18, .046), (*h[2], .031)), .03); leg = join(leg, cones(m, (.140, .038, -.280, .031), (.146, .040, -.17, .031), (.150, .030, -.105, .026)), .025)
        for i, x in enumerate((-.022, -.002, .018, .036)): leg = join(leg, cones(m, (.150 + x, .028, -.10, .0125), (.150 + x * 1.15, .022, -.045 - abs(x) * .4, .0115), (.150 + x * 1.2, .012, -.012 - abs(x) * .5, .009)), .006)
        leg = join(leg, cones(m, (.122, .034, -.18, .018), (.100, .026, -.125, .015), (.092, .016, -.085, .011)), .012); d = join(d, leg, .05)
        k = egg(m, (0, 1.045, .320), (.077, .076, .092)); k = join(k, cones(m, (0, 1.066, .400, .0165), (.034, 1.066, .394, .0165), (.062, 1.050, .365, .012)), .018); k = join(k, egg(m, (0, .985, .425), (.050, .040, .058)), .028); k = join(k, egg(m, (.045, 1.010, .372), (.026, .034, .036)), .02); k = join(k, egg(m, (0, .975, .465), (.038, .017, .020)), .015); k = join(k, egg(m, (0, 1.012, .474), (.017, .010, .011)), .009)
        k = cut(k, egg(m, (.007, 1.010, .485), (.0042, .0036, .008)), .003); k = k + .010 * step(1.1, .4, np.linalg.norm((m - V(*self.eyes)) / V(.021, .017, .03), axis=1)); d = join(d, k, .03)
        jaw = join(cone(m, (.043, .958, .345), (.022, .907, .452), .021, .019), egg(m, (0, .903, .460), (.030, .020, .024)), .018); d = np.minimum(d, join(d, jaw, .010)); d = cut(d, self.mouth(p), .004); d = np.minimum(d, egg(p, (.003, .930, .42), (.022, .008, .050), -24))
        return join(d, ear(p, m, (.090, 1.038, .312), (.75, .0, .66), .032, .043, .006), .010)

    def detail(self, p, m, d):
        side = step(.05, .10, m[:, 0]) * step(.56, .62, p[:, 1]) * step(.86, .80, p[:, 1]) * step(-.14, -.06, p[:, 2]) * step(.17, .10, p[:, 2]); d = d - side * np.cos((p[:, 1] + p[:, 2] * .8) / .052 * TAU) * .0055; d = d - (cloud(p * 17) - .5) * .008
        face = self.skin(p); q = np.hypot(m[:, 0] - self.eyes[0], p[:, 1] - self.eyes[1]); return d + face * .0011 * np.sin(q * 900) * step(.016, .022, q) * step(.05, .035, q) + face * .0012 * np.sin(p[:, 1] * 760 + m[:, 0] * 500) * step(.985, 1.0, p[:, 1]) * step(1.03, 1.01, p[:, 1]) * step(.42, .44, p[:, 2])

    def skin(self, p):
        """Where it has no hair: face, ears, hands and feet."""
        m = np.abs(p[:, 0]); return np.clip(step(1.0, .82, np.linalg.norm((np.stack([m, p[:, 1], p[:, 2]], 1) - V(0, 1.0, .44)) / V(.075, .092, .095), axis=1)) + step(.080, .088, m) * step(.98, 1.0, p[:, 1]) + step(.13, .10, p[:, 1]) * step(.1, .16, p[:, 2]) + step(.075, .055, p[:, 1]), 0, 1)

    def hairy(self, p): return 1 - self.skin(p)
    def ways(self, p): return [(step(.13, .16, np.abs(p[:, 0])) + step(.42, .36, p[:, 1]), (.1, -1, -.1)), (np.ones(len(p)), (0, -.75, -.66))]

    def coat(self, p, m, hair, big, small):
        c = mix(V(.030, .024, .020) + 0 * p, V(.070, .062, .055), step(.62, .74, p[:, 1] + (big - .5) * .2) * step(.05, -.12, p[:, 2])); s = self.skin(p); grey = V(.185, .130, .110) * (.5 + .8 * small)[:, None]; return mix(c, mix(grey, V(.060, .042, .040), step(.45, .62, cloud(p * 9 + 13))), s)

    def after(self, p, m, c, rough, h, small, tiny):
        lip = step(.012, .004, np.abs(self.mouth(p))) * step(.37, .39, p[:, 2]) * step(.90, .92, p[:, 1]); s = self.skin(p); return mix(c, V(.10, .030, .028) + 0 * p, lip * .8), rough * (1 - s) + .50 * s - lip * .15, h * (1 - s * .7) + tiny * .0012 * s

    def hard(self):
        out = []
        for m in (1, -1):
            fang(out, 'head', (m * .0265, .967, .464), 1, .036, .0074, (0, -.003)); fang(out, 'jaw', (m * .0225, .915, .452), -1, .030, .0068, (m * .003, -.002))
            for i in range(2): fang(out, 'head', (m * (.006 + i * .0105), .966, .479 - i * .003), 1, .014, .0056, (0, 0)); fang(out, 'jaw', (m * (.005 + i * .0088), .912, .470 - i * .003), -1, .013, .0050, (0, 0))
            for i in range(4): z = .444 - i * .016; fang(out, 'head', (m * (.030 + i * .0022), .967, z), 1, .011, .0062, (0, 0)); fang(out, 'jaw', (m * (.027 + i * .0030), .921 + i * .0070, z - .008), -1, .011, .0060, (0, 0))
            S_ = 'L' if m > 0 else 'R'
            for x in (-.022, -.002, .018, .036): g = B.horn([(m * (.150 + x * 1.2), .020, -.012 - abs(x) * .5), (m * (.150 + x * 1.2), .010, .008 - abs(x) * .5)], [.006, .001], 5, 0); out.append(('toes' + S_, g, tones(g, BLACK, CLAW, 5)))
        tone, tip = (.020, .016, .014), (.075, .066, .058)
        locks(out, self, 420, lambda t: ((0, .56 + .32 * t, -.22 + .36 * t), 'hips' if t < .2 else 'spine' if t < .5 else 'chest', tone, tip, (.05, .10), .05), up=.35)
        locks(out, self, 120, lambda t: ((0, .97 + .09 * t, .235 + .04 * t), 'neck' if t < .4 else 'head', tone, tip, (.03, .06), .035), up=.3, keep=lambda at: at[2] < .36 and self.skin(at[None])[0] < .3)
        for m, S_ in ((1, 'L'), (-1, 'R')):
            f, h = [[V(m * q[0], q[1], q[2]) for q in l] for l in (self.FORE, self.HIND)]
            for a, b, bone, n in ((f[1], f[2], 'arm', 70), (f[2], f[3], 'fore', 80), (h[0], h[1], 'thigh', 45), (h[1], h[2], 'shin', 45)): limb_locks(out, self, a, b, bone + S_, n, tone, tip, (.05, .095), .042)
        drool(out, .950, .915, (.43, .48), .02); return shreds(out, self, 0, 'chest')


# ------------------------------------------------------------------ rhino
class Rhino(Beast):
    FORE = [(.20, 1.42, .72), (.335, 1.02, 1.00), (.360, .74, .78), (.340, .37, .86), (.340, .135, .885), (.340, .060, 1.02)]
    HIND = [(.270, 1.12, -.86), (.385, .76, -.64), (.355, .42, -1.02), (.355, .135, -.965), (.355, .060, -.83)]
    wounds = [((.500, 1.18, -.12), (.20, .30, .42), 1), ((-.36, 1.12, .92), (.12, .28, .24), 0), ((-.170, .90, 1.80), (.07, .13, .17), 0), ((-.42, .95, -.66), (.12, .26, .20), 0)]
    inner, ribs_at = ((0, 1.14, -.05), (.40, .45, .85)), (1.13, .485, .515, .185, .030, -.10, .62)
    eyes, eye_r, box, tris, size, mange = (.166, 1.075, 1.665), .024, (V(-.66, -.02, -1.62), V(.66, 1.86, 2.26)), 12500, 2048, .64
    fed = [((0, .72, 2.05), (.24, .20, .26)), ((0, 1.02, 2.0), (.13, .22, .18)), ((0, .10, .95), (.7, .28, .5))]
    mouth_from, mouth_low = (1.64, lambda p: .812 - (p[:, 2] - 1.62) * .24, .22), .50

    def bones(self):
        return quad(self.FORE, self.HIND, ('hips', (None, (0, 1.22, -.78), (0, 1.16, -1.12), .36)), ('spine', ('hips', (0, 1.22, -.42), (0, 1.18, .02), .44)), ('chest', ('spine', (0, 1.20, .18), (0, 1.14, .82), .44)),
                    ('neck', ('chest', (0, 1.24, 1.02), (0, 1.16, 1.32), .28)), ('head', ('neck', (0, 1.13, 1.42), (0, .88, 1.98), .15)), ('jaw', ('head', (0, .86, 1.52), (0, .69, 1.95), .06)),
                    ('tail1', ('hips', (0, 1.26, -1.24), (0, .92, -1.40), .05)), ('tail2', ('tail1', (0, .92, -1.40), (0, .58, -1.43), .04)))

    def mouth(self, p): return wedge(p, 1.62, .815, .14, .33, .150)

    def hide(self, p, m, fine):
        d = egg(m, (0, 1.13, .10), (.485, .52, .84)); d = join(d, egg(m, (0, 1.17, -.66), (.425, .485, .56)), .14); d = join(d, egg(m, (0, 1.45, .62), (.20, .24, .40), 10), .16); d = join(d, egg(m, (.27, 1.08, .86), (.175, .40, .27), 14), .10); d = join(d, cone(m, (0, 1.58, .3), (0, 1.55, -.9), .06, .07), .14); d = join(d, egg(m, (.20, 1.50, -.72), (.08, .08, .16)), .10)
        d = join(d, cone(m, (0, 1.22, .90), (0, 1.13, 1.42), .355, .245), .12); f, h = self.FORE, self.HIND
        for l, r, x, z in ((f[1:], (.205, .150, .112, .118), .340, 1.0), (h, (.245, .165, .112, .112), .355, -.85)):
            leg = cones(m, *[(*q, w) for q, w in zip(l, r)]); leg = join(leg, egg(m, (x, .085, z - .10), (.135, .085, .155)), .05)
            for tx, tz in ((-.085, -.02), (0, .035), (.085, -.02)): leg = join(leg, egg(m, (x + tx, .062, z + tz), (.052, .064, .058)), .018)
            d = join(d, np.maximum(leg, .002 - m[:, 1]), .09)
        d = join(d, egg(m, (.32, .95, -.80), (.13, .30, .24), -14), .08); d = join(d, cones(m, (0, 1.26, -1.18, .075), (0, .92, -1.40, .042), (0, .62, -1.43, .030)), .06)
        k = cone(m, (0, 1.13, 1.40), (0, .955, 1.86), .205, .135); k = join(k, egg(m, (.105, .96, 1.54), (.10, .165, .17), 10), .06); k = join(k, egg(m, (0, .855, 2.02), (.150, .125, .130)), .07); k = join(k, egg(m, (.135, 1.130, 1.625), (.048, .034, .085), 20), .035); k = join(k, egg(m, (0, 1.025, 1.985), (.092, .070, .105), 20), .04); k = join(k, egg(m, (0, 1.125, 1.735), (.070, .045, .080), 20), .04)
        k = cut(k, egg(m, (.088, .895, 2.085), (.022, .030, .045)), .012); d = join(d, k, .07)
        jaw = join(cone(m, (.085, .83, 1.52), (.055, .685, 1.94), .068, .052), egg(m, (0, .675, 1.965), (.092, .052, .080)), .05); d = np.minimum(d, join(d, jaw, .03)); d = cut(d, self.mouth(p), .015); d = np.minimum(d, egg(p, (.02, .715, 1.86), (.060, .022, .20), -14))
        return join(d, ear(p, m, (.165, 1.375, 1.375), (.55, .10, .83), .062, .115, .013), .03)

    def detail(self, p, m, d):
        # Hide like armor: deep folds behind the shoulders, before the hips and round the neck, and cracks all over.
        warp = (cloud(p * 2.2 + 4) - .5) * .16; body = step(.45, .65, p[:, 1])
        for z, w, k in ((.44, .026, .036), (-.40, .028, .034), (1.12, .022, .030), (1.27, .020, .024)): d = d + body * k * np.exp(-((p[:, 2] + warp - z) / w) ** 2)
        d = d + .022 * np.exp(-((p[:, 1] - .80 + warp) / .022) ** 2) * step(.24, .34, m[:, 0]) * step(1.25, 1.0, np.abs(p[:, 2]))
        rib = step(.24, .36, m[:, 0]) * step(.80, .95, p[:, 1]) * step(1.50, 1.38, p[:, 1]) * step(-.38, -.28, p[:, 2]) * step(.42, .30, p[:, 2]); d = d - rib * .014 * np.cos((p[:, 2] + (1.5 - p[:, 1]) * .2 + 2) / .185 * TAU)
        q = cloud(p * 5.2 + 8); d = d + .010 * (1 - step(0, .045, np.abs(q - .5))) + .005 * (1 - step(0, .06, np.abs(cloud(p * 13 + 3) - .5))); face = step(1.45, 1.6, p[:, 2]); d = d + face * .0055 * np.sin(p[:, 2] * 95 + p[:, 1] * 60 + 5 * cloud(p * 7)); return d - (cloud(p * 5) - .5) * .024

    def hairy(self, p): return np.zeros(len(p), np.float32)
    def ways(self, p): return [(np.ones(len(p)), (0, -.8, -.6))]

    def coat(self, p, m, hair, big, small):
        c = mix(V(.118, .104, .092) + 0 * p, V(.056, .048, .043), step(.42, .62, cloud(p * 3.1 + 11))); c = mix(c, V(.165, .128, .108), step(.56, .72, cloud(p * 1.7 + 50)) * .7); crack = 1 - step(0, .05, np.abs(cloud(p * 5.2 + 8) - .5)); c = mix(c, V(.030, .022, .019), crack * .75); return mix(c, V(.092, .066, .040), step(.75, .30, p[:, 1] + (big - .5) * .5) * .8)

    def after(self, p, m, c, rough, h, small, tiny):
        nail = step(.105, .085, p[:, 1]) * np.maximum(step(1.0, 1.035, p[:, 2]), step(-.84, -.81, p[:, 2]) * step(-.6, -.7, p[:, 2])); return mix(c, V(.050, .042, .034) * (.5 + small)[:, None], nail), rough * .92, h + (tiny - .5) * .006

    def hard(self):
        out = []
        for path, r, red in (([(0, .985, 1.965), (0, 1.12, 2.06), (0, 1.28, 2.125), (0, 1.46, 2.125), (0, 1.66, 2.055)], (.098, .080, .058, .036, .006), .55), ([(0, 1.10, 1.725), (0, 1.22, 1.775), (0, 1.33, 1.785), (0, 1.43, 1.755)], (.072, .055, .034, .007), .2)):
            g = B.horn(path, r, 14, 0); t = tones(g, (.13, .105, .08), (.34, .28, .19), 14); n = len(path); far = np.repeat(np.linspace(0, 1, n), 14); wet = np.clip(far * 1.6 - .55 + rng.uniform(-.25, .25, len(far)), 0, 1)[:, None] * red * 1.7; out.append(('head', g, t * (1 - np.minimum(wet, 1)) + V(.12, .010, .008) * np.minimum(wet, 1)))
        for m in (1, -1):
            for i in range(6): z = 1.90 - i * .045; fang(out, 'head', (m * (.080 + i * .005), .782 + i * .006, z), 1, .034, .021, (0, 0)); fang(out, 'jaw', (m * (.060 + i * .006), .716 + i * .014, z), -1, .034, .020, (0, 0))
        for i in range(3):  # what it ran through
            y = 1.20 + i * .06; g = B.string((rng.uniform(-.04, .04), y, 2.13 + .01 * i), (rng.uniform(-.09, .09), y - rng.uniform(.2, .34), 2.16), .018, -.03); out.append(('head', g, tones(g, B.MEAT, B.HUNG, 5)))
        drool(out, .770, .700, (1.90, 2.06), .08, .005)
        for i in range(30): a = rng.uniform(0, TAU); o = V(math.cos(a), 0, math.sin(a)); g, c = B.lock(rng, V(0, .66 - .08 * rng.random(), -1.43) + o * .02, (o * .2 + V(0, -1, -.05)).astype(np.float32), o, rng.uniform(.14, .24), .05, rng.uniform(-.8, .8), V(.05, .04, .032) * 2); out.append(('tail2', g, c))
        # A sheet of its hide hangs from the hole in its side.
        for i in range(13): a = -1.1 + i * .17; at = surface_at(self, (0, 1.18 - .29 * math.cos(a), -.12 + .40 * math.sin(a)), (1, 0, 0)); g, c = B.lock(rng, at, V(.25, -1, rng.uniform(-.2, .2)), V(1, .2, 0), rng.uniform(.16, .34), .13, rng.uniform(-.3, .3), V(.11, .055, .045), falls=.5); out.append(('spine', g, c))
        return shreds(out, self, 0, 'spine', 1.8)


# ------------------------------------------------------------------ python
SEGMENTS, STEP_ = 27, .2
class Python(Beast):
    """It lies straight here, and the game bends it along the way it came. Something it swallowed is still trying to get out."""
    eyes, eye_r, box, tris, size, mange, blend = (.0700, .152, .700), .0145, (V(-.52, -.02, -4.92), V(.52, .72, .94)), 11000, 2048, .60, .035
    wounds = [((.150, .20, -.72), (.10, .11, .30), 1), ((-.12, .20, -2.75), (.10, .10, .26), 1)]
    inner, ribs_at = ((0, .155, -1.8), (.105, .105, 3.0)), (.160, .148, .148, .060, .0080, -1.7, 1.45)
    fed = [((0, .08, .85), (.16, .12, .20)), ((.22, .42, -1.72), (.22, .26, .32))]
    mouth_from, mouth_low = (.50, lambda p: .104 - (p[:, 2] - .49) * .10, .14), -.1
    ARM = [(.10, .30, -1.80), (.25, .44, -1.72), (.33, .52, -1.55), (.335, .565, -1.44)]

    def bones(self):
        out = {'head': (None, (0, .13, .46), (0, .115, .82), .06), 'jaw': ('head', (0, .085, .50), (0, .040, .80), .03)}
        for i in range(SEGMENTS): z = .42 - i * STEP_; out[f's{i:02d}'] = (None, (0, .15, z), (0, .15, z - STEP_ * .98), .10)
        return out

    def radius(self, z): return .150 * step(-4.90, -2.6, z) ** .75 * (1 - .40 * step(-.35, .42, z)) + .012 + .115 * np.exp(-((z + 1.75) / .36) ** 2)
    def mouth(self, p): return wedge(p, .49, .106, .02, .17, .100)

    def hide(self, p, m, fine):
        z = np.clip(p[:, 2], -4.86, .50); r = self.radius(z); y = .012 + r * .93; q = np.stack([p[:, 0], (p[:, 1] - y) / .94], 1); d = np.hypot(np.hypot(q[:, 0], q[:, 1]) - 0, np.maximum(np.abs(p[:, 2] - z), 0)) - r; d = d * .86
        d = join(d, cone(m, (0, .24 * .6 + .02, .1), (0, .16, .40), .03, .03), .05)
        k = join(egg(m, (0, .128, .575), (.098, .066, .150)), cone(m, (0, .130, .66), (0, .118, .83), .070, .046), .04); k = join(k, egg(m, (.050, .150, .640), (.034, .030, .080)), .025); k = join(k, egg(m, (.056, .170, .700), (.018, .010, .032)), .012); k = join(k, egg(m, (.036, .112, .800), (.032, .022, .045)), .02); k = cut(k, egg(m, (.024, .137, .872), (.005, .005, .010)), .004); d = join(d, k, .05)
        jaw = join(cone(m, (.060, .075, .52), (.030, .036, .815), .030, .020), cone(m, (0, .062, .56), (0, .032, .82), .034, .020), .03); d = np.minimum(d, join(d, jaw, .016)); d = cut(d, self.mouth(p), .006)
        # An arm has torn its way out of the swollen part.
        a = self.ARM; arm = join(cone(p, a[0], a[1], .050, .042), cone(p, a[1], a[2], .042, .030), .02); arm = join(arm, egg(p, a[3], (.042, .024, .056), -20), .02)
        for i, x in enumerate((-.034, -.012, .011, .032)): b = V(a[3][0] + x, a[3][1] + .008, a[3][2] + .045); arm = join(arm, cones(p, (*b, .0115), (b[0] + x * .5, b[1] + .030 - .008 * i, b[2] + .042, .0105), (b[0] + x * .6, b[1] + .008 - .012 * i, b[2] + .078, .008)), .006)
        arm = join(arm, cones(p, (.300, .555, -1.47, .013), (.262, .575, -1.42, .011), (.246, .600, -1.385, .0085)), .012); return np.minimum(d, join(d, arm, .018))

    def limb(self, p): a = self.ARM; return step(.055, .030, np.minimum.reduce([cone(p, a[0], a[1], .044, .042), cone(p, a[1], a[2], .042, .03), cone(p, a[2], (.335, .60, -1.32), .05, .05)])) * step(.36, .40, p[:, 1])

    def around(self, p): z = np.clip(p[:, 2], -4.86, .5); r = self.radius(z); return np.arctan2(p[:, 0], p[:, 1] - .012 - r * .93), r

    def detail(self, p, m, d):
        a, r = self.around(p); belly = step(2.0, 2.3, np.abs(a)); s = B.pebbles(a * r / .022, p[:, 2] / .026); keep = 1 - self.limb(p); d = d - keep * ((1 - belly) * s * .0022 + belly * .0025 * np.cos(p[:, 2] / .045 * TAU)); lost = np.linalg.norm((p - V(.17, .36, -1.76)) / V(.12, .10, .14), axis=1)
        d = d + .012 * step(1.0, .5, lost + (cloud(p * 16) - .5) * .5) * keep; rib = step(.6, 1.0, np.abs(a)) * step(2.2, 1.9, np.abs(a)) * step(.52, .62, cloud(p * V(1, 1, 1.1) + 21)); return d - rib * .006 * np.cos(p[:, 2] / .060 * TAU) * keep

    def hairy(self, p): return np.zeros(len(p), np.float32)
    def ways(self, p): return [(np.ones(len(p)), (0, 0, 1))]

    def coat(self, p, m, hair, big, small):
        a, r = self.around(p); z = p[:, 2] + (cloud(p * 5) - .5) * .09; saddle = np.abs(((z / .34) % 1) - .5) * 2; back = np.abs(a) / 1.15; blot = back - (.25 + .85 * saddle); c = mix(V(.205, .150, .068) + 0 * p, V(.085, .052, .022), step(.10, -.05, blot)); c = mix(c, V(.018, .014, .010), step(.16, .06, np.abs(blot - .02)))
        spot = np.hypot((((z / .34) + .5) % 1 - .5) * .34, (np.abs(a) - 1.45) * r) / .055; c = mix(c, V(.30, .26, .17), step(.8, .55, spot) * step(1.0, 1.2, np.abs(a))); c = mix(c, V(.018, .014, .010), step(.35, .2, np.abs(spot - 1))); c = mix(c, V(.29, .245, .165), step(1.95, 2.25, np.abs(a)))
        c = c * (.55 + .75 * B.pebbles(a * r / .022, p[:, 2] / .026))[:, None]; head = step(.40, .55, p[:, 2]); c = mix(c, V(.115, .085, .042) * (.5 + small)[:, None], head * step(.11, .14, p[:, 1])); return mix(c, V(.020, .015, .011), head * step(.016, .008, np.abs(p[:, 1] - .158 + (p[:, 2] - .7) * .1)) * step(.03, .05, m[:, 0]))

    def after(self, p, m, c, rough, h, small, tiny):
        k = self.limb(p); flesh = mix(V(.33, .20, .155) * (.45 + .8 * small)[:, None], V(.10, .012, .010) + 0 * p, step(.45, .6, cloud(p * 11 + 5))); lost = step(1.05, .6, np.linalg.norm((p - V(.17, .36, -1.76)) / V(.13, .11, .15), axis=1) + (cloud(p * 16) - .5) * .5) * (1 - k); c = mix(c, V(.13, .012, .010) * (.3 + 1.1 * cloud(p * 40))[:, None], lost)
        return mix(c, flesh, k), np.where(k + lost > .4, .30, rough * .62), h

    def hold(self, d, p, i):
        super().hold(d, p, i); d[p[:, 2] < .40, i('jaw')] += .3; d[p[:, 2] < .40, i('head')] += .2; arm = self.limb(p) > .2
        d[arm] += .3; d[arm, i('s10')] -= .4

    def hard(self):
        out = []
        for m in (1, -1):
            for i in range(9): z = .835 - i * .034; k = (.036, .030, .024)[min(2, i // 2)]; fang(out, 'head', (m * (.026 + i * .0065 - i * i * .00012), .102, z), 1, k, .0055, (0, -.016)); fang(out, 'jaw', (m * (.020 + i * .0060), .046 + i * .0056, z - .012), -1, k * .85, .0050, (0, -.014))
        g = B.horn([(.0, .062, .78), (.0, .052, .90), (.006, .044, .96)], [.007, .006, .004], 5, 0); out.append(('jaw', g, tones(g, (.09, .02, .03), (.05, .012, .02), 5)))
        for x in (-.02, .022): g = B.horn([(.006, .044, .955), (.006 + x * .6, .046, .99), (.006 + x, .056, 1.02)], [.004, .003, .0006], 4, 0); out.append(('jaw', g, tones(g, (.05, .012, .02), (.05, .012, .02), 4)))
        for i in range(9): z = -1.75 + rng.uniform(-.12, .12); g = B.string((.15, .33 + rng.uniform(-.04, .05), z), (.21 + rng.uniform(0, .05), .33 - rng.uniform(.05, .16), z + rng.uniform(-.03, .03)), .010, -.02); out.append(('s10', g, tones(g, B.MEAT, B.HUNG, 5)))
        drool(out, .100, .045, (.76, .84), .03); return out


# ------------------------------------------------------------------ vulture
class Vulture(Beast):
    """Wings spread, as it flies. On the ground the game folds them."""
    wounds = [((.075, .455, .10), (.065, .075, .09), 1), ((-.02, .645, .40), (.030, .035, .05), 0)]
    inner, ribs_at = ((0, .485, .03), (.080, .085, .16)), (.485, .100, .110, .034, .0055, .04, .15)
    eyes, eye_r, box, tris, size, mange = (.0265, .700, .487), .0088, (V(-.86, -.02, -.42), V(.86, .80, .64)), 7000, 1024, .60
    fed = [((0, .67, .56), (.07, .08, .09)), ((0, .58, .33), (.08, .10, .12)), ((0, .42, .18), (.12, .12, .14))]
    mouth_from, mouth_low = (.487, lambda p: .6675 - (p[:, 2] - .485) * .12, .03), .60
    WING = [(.085, .555, .085), (.340, .585, .000), (.620, .580, .110), (.800, .575, .070)]

    def bones(self):
        out = {'hips': (None, (0, .50, -.06), (0, .50, -.20), .09), 'chest': ('hips', (0, .50, .03), (0, .50, .16), .11), 'neck1': ('chest', (0, .535, .21), (0, .595, .31), .042), 'neck2': ('neck1', (0, .60, .32), (0, .665, .41), .032), 'head': ('neck2', (0, .680, .435), (0, .680, .56), .030), 'jaw': ('head', (0, .665, .478), (0, .651, .555), .010), 'tail': ('hips', (0, .505, -.24), (0, .50, -.36), .05)}
        for s, m in (('L', 1), ('R', -1)):
            w = [(m * x, y, z) for x, y, z in self.WING]; out |= {'arm' + s: ('chest', w[0], w[1], .035), 'fore' + s: ('arm' + s, w[1], w[2], .026), 'hand' + s: ('fore' + s, w[2], w[3], .018), 'thigh' + s: ('hips', (m * .060, .430, -.03), (m * .075, .285, .035), .045), 'shin' + s: ('thigh' + s, (m * .075, .285, .035), (m * .075, .135, -.030), .024), 'foot' + s: ('shin' + s, (m * .075, .135, -.030), (m * .075, .030, .000), .016), 'toes' + s: ('foot' + s, (m * .075, .022, .010), (m * .075, .014, .085), .014)}
        return out

    def mouth(self, p): return wedge(p, .484, .6695, -.02, .20, .020)

    def hide(self, p, m, fine):
        d = join(egg(m, (0, .500, -.03), (.112, .108, .235)), egg(m, (0, .478, .115), (.108, .112, .130)), .05); d = join(d, cone(m, (0, .505, -.20), (0, .503, -.35), .060, .030), .05); d = join(d, egg(m, (.05, .565, .06), (.05, .035, .10)), .04)
        d = join(d, cones(m, (0, .530, .19, .060), (0, .600, .315, .036), (0, .665, .415, .030)), .04); k = egg(m, (0, .688, .462), (.0325, .034, .050)); k = join(k, egg(m, (.020, .712, .480), (.014, .007, .022)), .010); k = join(k, cone(m, (0, .686, .500), (0, .682, .560), .0200, .0150), .012); k = join(k, cones(m, (0, .682, .560, .0145), (0, .672, .588, .0110), (0, .642, .596, .0030)), .006); k = cut(k, egg(m, (.012, .690, .525), (.004, .004, .009)), .002); d = join(d, k, .02)
        d = np.minimum(d, join(d, cone(m, (0, .661, .488), (0, .652, .562), .0125, .0070), .006)); d = cut(d, self.mouth(p), .002); w = self.WING; d = join(d, cones(m, (*w[0], .046), (*w[1], .030), (*w[2], .021), (*w[3], .010)), .03); d = join(d, egg(m, (.20, .570, .055), (.12, .022, .05)), .03); web = np.maximum(egg(m, (.29, .578, .055), (.30, .011, .075)), -9); d = join(d, web, .02)
        d = join(d, cones(m, (.060, .430, -.03, .058), (.075, .300, .030, .032)), .04); d = join(d, cones(m, (.075, .285, .030, .026), (.075, .135, -.028, .0125), (.075, .030, .000, .0125)), .012)
        for x, z in ((-.035, .070), (.0, .095), (.035, .070), (.0, -.055)): d = join(d, cones(m, (.075, .024, .0, .013), (.075 + x * .6, .026, z * .55, .0100), (.075 + x, .012, z, .0085)), .008)
        return np.maximum(d, .002 - m[:, 1])

    def bald(self, p): return np.clip(step(.555, .600, p[:, 1]) * step(.27, .33, p[:, 2]) + step(.26, .22, p[:, 1]), 0, 1)
    def detail(self, p, m, d): neck = step(.28, .32, p[:, 2]) * step(.445, .42, p[:, 2]); return d + neck * .0026 * np.sin(p[:, 2] * 300 + p[:, 1] * 220 + 4 * cloud(p * 30)) - (cloud(p * 30) - .5) * .006 - step(.25, .20, p[:, 1]) * .0012 * np.sin(p[:, 1] * 700)
    def hairy(self, p): return 1 - self.bald(p)
    def ways(self, p): return [(step(.13, .16, np.abs(p[:, 0])), (0, 0, -1)), (np.ones(len(p)), (0, -.3, -.95))]
    def coat(self, p, m, hair, big, small): c = mix(V(.040, .031, .026) + 0 * p, V(.105, .078, .056), step(.52, .68, cloud(p * 12 + 6))); b = self.bald(p); skin = mix(V(.30, .125, .105) * (.45 + .9 * small)[:, None], V(.10, .045, .050) + 0 * p, step(.5, .66, cloud(p * 22 + 8))); return mix(c, mix(skin, V(.115, .10, .085) + 0 * p, step(.26, .20, p[:, 1])), b)

    def after(self, p, m, c, rough, h, small, tiny):
        k = step(.505, .515, p[:, 2]) * step(.62, .64, p[:, 1]); tip = step(.55, .59, p[:, 2])[:, None]; b = self.bald(p); return mix(c, V(.20, .165, .11) * (1 - tip) + V(.045, .036, .030) * tip, k), rough * (1 - b) + .42 * b - k * .1, h * (1 - b)

    def hard(self):
        out = []
        dark, brown, pale = V(.075, .060, .060), V(.20, .155, .13), V(.36, .30, .25)
        for m, S_ in ((1, 'L'), (-1, 'R')):
            w = [V(m * x, y, z) for x, y, z in self.WING]; gone = lambda k: rng.random() < k
            for i in range(10):  # the fingers of its wing
                t = i / 9
                if gone(.12): continue
                at = w[2] + (w[3] - w[2]) * (1 - t * .95); a = 1.42 * t ** 1.05 + .12; way = V(m * math.cos(a), rng.uniform(-.04, .06), -math.sin(a)); out.append(('hand' + S_, *feather(at, way, V(0, 1, 0), (.52 - .16 * abs(t - .25)) * rng.uniform(.85, 1.05), .062, .10, dark, rng)))
            for i in range(13):
                t = (i + .5) / 13
                if gone(.15): continue
                at = w[1] + (w[2] - w[1]) * (1 - t); way = V(m * (.10 - .20 * t), rng.uniform(-.05, .03), -1); out.append(('fore' + S_, *feather(at, way, V(0, 1, 0), rng.uniform(.27, .33), .060, .05, dark * rng.uniform(.8, 1.3), rng)))
            for i in range(9):
                t = (i + .5) / 9
                if gone(.12): continue
                at = w[0] + (w[1] - w[0]) * (1 - t); out.append(('arm' + S_, *feather(at, V(-m * .12, rng.uniform(-.06, .02), -1), V(0, 1, 0), rng.uniform(.24, .30), .068, .05, brown * rng.uniform(.6, 1), rng)))
            for row, (long, drop, tone) in enumerate(((.17, .014, brown), (.10, .024, pale * .7))):
                for bone, a, b, n in (('arm', w[0], w[1], 8), ('fore', w[1], w[2], 10), ('hand', w[2], w[3], 5)):
                    for i in range(n):
                        if gone(.14): continue
                        at = a + (b - a) * ((i + rng.random()) / n) + V(0, drop, .012 - row * .0); out.append((bone + S_, *feather(at, V(m * (.15 + .7 * (bone == 'hand')), -.03, -1), V(0, 1, 0), long * rng.uniform(.85, 1.15), .050, .06, tone * rng.uniform(.6, 1.2), rng)))
            for x, z, bend in ((-.035, .070, 1), (0, .095, 1), (.035, .070, 1), (0, -.055, -1)): g = B.horn([(m * (.075 + x), .014, z), (m * (.075 + x * 1.1), .018, z + .016 * bend), (m * (.075 + x * 1.15), .002, z + .032 * bend)], [.0075, .0055, .0006], 6, 0); out.append(('toes' + S_, g, tones(g, BLACK, CLAW, 6)))
        for i in range(11):
            if rng.random() < .15: continue
            a = (i - 5) * .10; out.append(('tail', *feather(V(a * .10, .505, -.30), V(math.sin(a), -.02, -math.cos(a)), V(0, 1, 0), rng.uniform(.22, .27), .055, .05, dark, rng)))
        for i in range(150):  # its ruff
            a = rng.uniform(0, TAU); o = V(math.cos(a), math.sin(a) * .85, .15); g, c = B.lock(rng, V(0, .545, .215) + o * .050 + V(0, 0, -.02 * math.sin(a)), (o * .8 + V(0, -.1, -.35 + .5 * rng.random())).astype(np.float32), o, rng.uniform(.05, .085), .030, rng.uniform(-.8, .8), V(.34, .30, .26) * rng.uniform(.5, 1.3), falls=.18); out.append(('chest' if rng.random() < .6 else 'neck1', g, c))
        for i in range(150):  # and what covers its body
            at = V(0, .50, rng.uniform(-.26, .14)); a = rng.uniform(0, TAU); o = V(math.cos(a), math.sin(a), 0); at = surface_at(self, at, o, .3)
            if D.np.linalg.norm((at - V(*self.wounds[0][0])) / V(*self.wounds[0][1])) < 1.2: continue
            g, c = B.lock(rng, at, (V(0, 0, -1) + o * .25).astype(np.float32), o, rng.uniform(.06, .10), .045, rng.uniform(-.3, .3), brown * rng.uniform(.4, 1), falls=.1); out.append(('chest' if at[2] > 0 else 'hips', g, c))
        return shreds(out, self, 0, 'chest', .5)


def feather(root, way, up, long, wide, sag, tone, rng):
    """A flat vane in five pieces with torn edges. Its bone comes first where it is used."""
    way = way / np.linalg.norm(way); side = np.cross(way, up); side /= np.linalg.norm(side); x = (D.TUFTS * 96 + 55) / D.SIZE; pts, nor, uv, c = [], [], [], []
    for i, (t, w) in enumerate(((0, .25), (.2, .85), (.45, 1), (.7, .95), (.9, .70), (1, .12))):
        at = root + way * long * t - up * sag * long * t * t; l, r = wide / 2 * w * rng.uniform(.7, 1.08), wide / 2 * w * rng.uniform(.55, 1.0)
        for s, k in ((-l, .75), (0, 1.35), (r, .9)): pts.append((at + side * s + up * (.004 if s == 0 else 0)) / S); nor.append(up + side * s * 6); uv.append((x, D.BODY + .025)); c.append(tone * k * (1.1 - .45 * t))
    f = [q for i in range(5) for j in (0, 1) for a in (i * 3 + j,) for q in ((a, a + 1, a + 4), (a, a + 4, a + 3))]; return (pts, nor, uv, f), np.array(c)


# ------------------------------------------------------------------ penguin
class Penguin(Beast):
    wounds = [((.075, .47, .115), (.085, .115, .08), 1), ((-.045, .885, .055), (.030, .032, .035), 0)]
    inner, ribs_at = ((0, .45, .01), (.115, .26, .105)), (.46, .150, .300, .046, .0070, .06, .20)
    eyes, eye_r, box, tris, size, mange = (.0450, .8900, .0700), .0118, (V(-.32, -.02, -.26), V(.32, .98, .30)), 5200, 1024, .62
    fed = [((0, .82, .17), (.10, .12, .12)), ((0, .62, .13), (.12, .22, .10)), ((0, .30, .13), (.14, .16, .10))]
    mouth_from, mouth_low = (.075, lambda p: .862 - (p[:, 2] - .072) * .18, .05), .80

    def bones(self):
        out = {'hips': (None, (0, .26, -.01), (0, .20, -.01), .13), 'chest': ('hips', (0, .44, .0), (0, .58, .01), .13), 'neck': ('chest', (0, .70, .01), (0, .80, .02), .07), 'head': ('neck', (0, .845, .025), (0, .875, .10), .05), 'jaw': ('head', (0, .860, .066), (0, .832, .17), .012), 'tail': ('hips', (0, .15, -.115), (0, .045, -.185), .03)}
        for s, m in (('L', 1), ('R', -1)): out |= {'arm' + s: ('chest', (m * .135, .650, .0), (m * .200, .450, -.015), .020), 'fore' + s: ('arm' + s, (m * .200, .450, -.015), (m * .225, .270, -.030), .018), 'foot' + s: ('hips', (m * .072, .095, .0), (m * .080, .022, .10), .030)}
        return out

    def mouth(self, p): return wedge(p, .072, .864, -.02, .34, .026)

    def hide(self, p, m, fine):
        d = egg(m, (0, .400, .0), (.160, .300, .145)); d = join(d, egg(m, (0, .570, .015), (.135, .180, .122)), .06); d = join(d, cone(m, (0, .68, .01), (0, .83, .02), .092, .062), .06); k = egg(m, (0, .880, .030), (.058, .056, .072)); k = join(k, egg(m, (.032, .908, .060), (.018, .008, .026)), .012); k = join(k, cone(m, (0, .880, .085), (0, .872, .185), .021, .0075), .015); d = join(d, k, .03)
        d = np.minimum(d, join(d, cone(m, (0, .851, .075), (0, .826, .165), .0155, .0065), .008)); d = cut(d, self.mouth(p), .003); a = m - V(.135, .65, 0)
        flip = np.minimum.reduce([egg(rolled(m, (.170, .550, -.008), 18), (0, 0, 0), (.021, .130, .048)), egg(rolled(m, (.212, .370, -.022), 8), (0, 0, 0), (.0125, .125, .042))]); d = join(d, join(flip, cone(m, (.180, .52, -.01), (.212, .38, -.02), .017, .012), .03), .025)
        foot = cone(m, (.072, .13, .0), (.076, .045, .02), .040, .026); foot = join(foot, egg(m, (.080, .026, .055), (.046, .018, .055)), .02)
        for x, z in ((-.034, .105), (.004, .122), (.040, .102)): foot = join(foot, cone(m, (.078, .024, .03), (.080 + x, .014, z), .016, .011), .010)
        d = join(d, np.maximum(foot, .002 - m[:, 1]), .03); return join(d, cones(m, (0, .19, -.10, .050), (0, .055, -.185, .012)), .04)

    def detail(self, p, m, d): return d - (cloud(p * 22) - .5) * .010 - step(.13, .10, p[:, 1]) * .0016 * np.sin(p[:, 2] * 420) + .0012 * np.sin(p[:, 1] * 520 + 5 * cloud(p * 20)) * step(.2, .3, p[:, 1])
    def ways(self, p): return [(np.ones(len(p)), (0, -1, -.05))]
    def hairy(self, p): return step(.12, .16, p[:, 1])

    def coat(self, p, m, hair, big, small):
        z = p[:, 2] + (big - .5) * .03; white = step(.015, .045, z) * step(.70, .66, p[:, 1]) * step(.150, .125, m[:, 0]); white = np.maximum(white, step(.17, .18, m[:, 0]) * step(.0, 0, z) * 0); c = mix(V(.022, .024, .029) + 0 * p, V(.40, .365, .29), white)
        patch = step(1.05, .75, np.linalg.norm((m - V(.052, .845, .010)) / V(.030, .050, .040), axis=1)); throat = step(.60, .68, p[:, 1]) * step(.76, .68, p[:, 1]) * step(.03, .06, z); c = mix(c, V(.50, .24, .035), np.maximum(patch, throat * .8)); return mix(c, V(.030, .026, .025), step(.12, .09, p[:, 1]))

    def after(self, p, m, c, rough, h, small, tiny): k = step(.095, .105, p[:, 2]) * step(.80, .82, p[:, 1]); return mix(c, mix(V(.035, .030, .030) + 0 * p, V(.34, .12, .035), step(.862, .852, p[:, 1])), k), rough - k * .4, h * .6

    def hard(self):
        out = []
        for m in (1, -1):
            for i in range(7): z = .176 - i * .0135; fang(out, 'head', (m * (.0055 + i * .0021), .8685, z), 1, .0165 - i * .0010, .0030, (0, -.004)); fang(out, 'jaw', (m * (.0045 + i * .0018), .833 + i * .0040, z - .010), -1, .0150 - i * .0010, .0028, (0, -.004))
            S_ = 'L' if m > 0 else 'R'
            for x, z in ((-.034, .105), (.004, .122), (.040, .102)): g = B.horn([(m * (.080 + x), .016, z), (m * (.080 + x), .017, z + .014), (m * (.080 + x), .002, z + .026)], [.0070, .0052, .0006], 6, 0); out.append(('foot' + S_, g, tones(g, BLACK, CLAW, 6)))
        drool(out, .862, .828, (.12, .165), .008, .0012)
        # Its feathers fall out in tufts.
        for i in range(110):
            t = rng.uniform(.20, .82); a = rng.uniform(0, TAU); o = V(math.cos(a), 0, math.sin(a)); at = surface_at(self, (0, t, 0), o, .3)
            if any(np.linalg.norm((at - V(*c)) / V(*r)) < 1.25 for c, r, _ in self.wounds) or abs(at[0]) > .16: continue
            tone = np.clip(D.paint((at / S)[None].astype(np.float32), o[None], 'coat1', False)[0][0] * 2.0, .02, 1); g, c = B.lock(rng, at, (V(0, -1, 0) + o * .5).astype(np.float32), o, rng.uniform(.03, .055), .035, rng.uniform(-.6, .6), tone, falls=.2); out.append(('hips' if t < .38 else 'chest' if t < .68 else 'neck', g, c))
        return shreds(out, self, 0, 'chest', .55)


def rolled(m, at, deg):
    q = m - V(*at); s, k = math.sin(math.radians(deg)), math.cos(math.radians(deg)); return np.stack([q[:, 0] * k + q[:, 1] * s, q[:, 1] * k - q[:, 0] * s, q[:, 2]], 1)


# ------------------------------------------------------------------ the same for all
def fang(out, bone, at, way, long, r, lean): g = B.fang(at, way, long, r, lean); out.append((bone, g, tones(g, ROOT, IVORY, 7)))


def claws(out, m, x, z, k, bone):
    for tx, tz in TOES: a, b = m * (x + tx * k), z + tz * k; g = B.horn([(a, .042 * k, b + .022 * k), (a, .040 * k, b + .046 * k), (a, .008 * k, b + .064 * k)], [.0090 * k, .0072 * k, .0008], 6, 0); out.append((bone + ('L' if m > 0 else 'R'), g, tones(g, BLACK, CLAW, 6)))


def surface_at(beast, at, way, reach=None):
    """Where a line from inside of it comes out."""
    reach = reach or .8; t = np.linspace(0, reach, 240, dtype=np.float32); q = V(*at) + t[:, None] * V(*way); d = beast.hide(q, mirrored(q), False); outside = np.nonzero(d > 0)[0]; return q[outside[0] if len(outside) else -1]


def locks(out, beast, n, where, up, keep=lambda at: True):
    """Hair that stands off its back. `where(t)` says from which line inside, on which bone, its tones, length and width."""
    k = 0
    for _ in range(n * 4):
        if k >= n: return
        t = rng.random(); at, bone, root, tip, long, wide = where(t); a = rng.normal(0, .8 if up > .6 else 1.5); o = V(math.sin(a), math.cos(a), 0); at = surface_at(beast, at, o, .4)
        if not keep(at) or any(np.linalg.norm((at - V(*c)) / V(*r)) < 1.15 for c, r, _ in beast.wounds): continue
        k += 1; way = o * up + V(0, -.15, -.85) + rng.normal(0, .18, 3); way = way / np.linalg.norm(way); g, c = B.lock(rng, at - o * .004, way.astype(np.float32), o, rng.uniform(*long), wide, rng.uniform(-1.3, 1.3), V(*tip) * rng.uniform(.7, 2.2), falls=.22); out.append((bone, g, c))


def limb_locks(out, beast, a, b, bone, n, root, tip, long, wide):
    for _ in range(n):
        t = rng.random(); w = rng.uniform(0, TAU); o = V(math.cos(w), 0, math.sin(w)); at = surface_at(beast, a + (b - a) * t, o, .16)
        if any(np.linalg.norm((at - V(*c)) / V(*r)) < 1.1 for c, r, _ in beast.wounds): continue
        d = (b - a) / np.linalg.norm(b - a); way = d * .9 + o * .45 + rng.normal(0, .12, 3); g, c = B.lock(rng, at - o * .004, (way / np.linalg.norm(way)).astype(np.float32), o, rng.uniform(*long), wide, rng.uniform(-1.2, 1.2), V(*tip) * rng.uniform(.7, 2.0), falls=.15); out.append((bone, g, c))


def drool(out, top, low, zs, wide, r=.0018):
    for i in range(6): x, z = rng.uniform(-wide, wide), rng.uniform(*zs); g = B.string((x, top, z), (x + rng.uniform(-.006, .006), low - rng.uniform(0, .03), z - .004), r, 0); out.append(('jaw' if i % 2 else 'head', g, tones(g, (.45, .30, .26), (.40, .30, .26), 5)))


def shreds(out, beast, i, bone, k=1.):
    """Strips of flesh round the rim of a wound."""
    c, r, _ = beast.wounds[i]; side = 1 if c[0] > 0 else -1; front = abs(c[0]) < .09 and c[2] > .1
    for j in range(12):
        a = j / 12 * TAU; q = (0, c[1] + r[1] * .95 * math.sin(a), c[2] + r[2] * .95 * math.cos(a)); at = surface_at(beast, q, (side, 0, 0)); g = B.string(at - V(side * .010 * k, 0, 0), at + V(side * rng.uniform(0, .014) * k, -rng.uniform(.04, .13) * k, 0), .0085 * k, -.015 * k); out.append((bone, g, tones(g, B.MEAT, B.HUNG, 5)))
    return out


def at_wound(p, w, k=.5): c, r, _ = w; return np.linalg.norm((p - V(*c)) / V(*r), axis=1) - 1 + (cloud(p * 1.6 / max(r) + c[1] * 9) - .5) * k


def ribs(p):
    cy, rx, ry, gap, thick, mid, half = A.ribs_at; near = (p[:, 2] + (cy + ry - p[:, 1]) * .25 + 9 * gap * 10) % gap - gap / 2; ring = np.sqrt((p[:, 0] / rx) ** 2 + ((p[:, 1] - cy) / ry) ** 2)
    if KIND == 'penguin': near = (p[:, 1] + 9 * gap) % gap - gap / 2; ring = np.sqrt((p[:, 0] / rx) ** 2 + (p[:, 2] / .135) ** 2); return np.maximum(np.sqrt(((ring - 1) * .14) ** 2 + near ** 2) - thick, np.abs(p[:, 1] - cy) - half)
    return np.maximum(np.sqrt(((ring - 1) * abs(rx)) ** 2 + near ** 2) - thick * (.8 + .4 * cloud(p * 18 / S)), np.maximum(-p[:, 0] * np.sign(rx), np.abs(p[:, 2] - mid) - half))


def body_m(p, fine=True):
    m = mirrored(p); d = A.hide(p, m, fine); d = cut(d, np.linalg.norm(m - V(*A.eyes) - V(.3, 0, .4) * A.eye_r, axis=1) - A.eye_r * 1.02, A.eye_r * .3)
    if not fine: return d
    d = A.detail(p, m, d)
    for w in A.wounds:
        c, r, deep = w; f = at_wound(p, w); low = min(r)
        if deep: d = cut(d, np.maximum(f * low, -egg(p, *A.inner)), low * .08); d = np.where(f < .3, np.minimum(d, np.maximum(ribs(p), (f - .14) * low)), d)
        else: k = step(.14, -.25, f); d = d + k * low * .20 - k * low * .035 * np.cos((p[:, 1] + p[:, 2] * .4) / low * 14)
    return d


def body(p, fine=True): return (body_m((p * S).astype(np.float32), fine) / S).astype(np.float32)


def paint(p, n, coat, detail=True):
    g = p; p = p * S; o = np.zeros((len(p), 3), np.float32); m = mirrored(p); f = 1.85 / S; big, small, tiny = cloud(p * 2.1 * f + 3), cloud(p * 11 * f), cloud(p * 40 * f + 2); furry = A.hairy(p); hair = fur(p, A.ways(p)) if detail else np.full(len(p), .5, np.float32); hair = hair * furry + .5 * (1 - furry)
    c = A.coat(p, m, hair, big, small); c = c * (1 + furry * (1.2 * hair - .65))[:, None] * (.7 + .6 * small)[:, None]; rough, h = .84 - hair * .12, hair * .0022 * furry
    # Mud up its legs. Then mange: grey wet skin with veins and sores.
    mud = np.clip(step(.5, .72, small * .5 + big * .5 + step(.26 * S, .02, p[:, 1]) * .28), 0, 1) * A.dirt; c = mix(c, V(.034, .027, .018) + o, mud)
    b = step(A.mange, A.mange + .05, cloud(p * 2.9 * f + 40)) * (.75 + .25 * step(.35, .6, 1 - hair)); skin = V(.150, .100, .082) * (.45 + .8 * small)[:, None]; vein = 1 - step(0, .03, np.abs(cloud(p * 5.4 * f + 21) - .5)); skin = skin * (1 - vein[:, None] * V(.5, .55, .35)); sore = step(.56, .66, cloud(p * 10 * f + 60)); skin = mix(skin, V(.085, .010, .008) * (.4 + small)[:, None], sore)
    c = mix(c, skin, b); rough = rough * (1 - b) + (.54 - sore * .25) * b; h = h * (1 - b * .85) + (tiny - .5) * .0018 * b
    c, rough, h = A.after(p, m, c, rough, h, small, tiny)
    if detail:
        rim = step(A.eye_r * 1.75, A.eye_r * 1.25, np.linalg.norm(m - V(*A.eyes), axis=1)); c = mix(c, mix(V(.075, .012, .010) + o, V(.014, .009, .008), step(.4, .6, tiny)), rim); rough = rough * (1 - rim) + .28 * rim
        gum = step(.004 * S, -.001, A.mouth(p)); c = mix(c, mix(V(.17, .035, .030) * (.4 + small)[:, None], V(.030, .006, .006) + o, step(.0, .03 * S, -A.hide(p, m, False)) * .6), gum); rough = rough * (1 - gum) + .2 * gum; hole = np.zeros(len(p), np.float32)
        for w in A.wounds:
            q, low = at_wound(p, w), min(w[1]); inn, edge = step(.12, -.02, q), step(.45, .10, q); k = 1.85 / S; meat = V(.150, .014, .010) * (.3 + 1.1 * cloud(p * V(24, 60, 24) * k))[:, None]; meat = mix(meat, V(.24, .15, .09) + o, step(.6, .72, noise(p * V(30, 60, 14) * k)) * .4)
            if w[2]: deep = step(.0, low * .55, -A.hide(p, m, False)); rb = step(.005 * S, .0005, ribs(p)); meat = mix(meat * (1 - deep[:, None] * .85), V(.37, .27, .165) * (.4 + .8 * small)[:, None], rb)
            c = mix(c, V(.060, .006, .005) + o, edge * .9); c = mix(c, meat, inn); rough = np.where(inn > .5, .26, rough - .3 * edge); h = h * (1 - inn); hole = np.maximum(hole, inn)
        wet = np.zeros(len(p), np.float32)
        for at, r in A.fed: wet = np.maximum(wet, step(1.25, .35, np.linalg.norm((m - V(abs(at[0]), at[1], at[2])) / V(*r), axis=1) + (small - .5) * .9))
        w = A.wounds[0]; side = np.sign(w[0][0]); run = step(.62, .5, noise(np.stack([p[:, 2] * 26 * f, p[:, 1] * 1.6 * f, p[:, 0] * 4], 1)) + np.clip((w[0][1] - p[:, 1]) / w[1][1] * .22, 0, 1)) * step(0, .3, p[:, 0] * side / abs(w[0][0])) * step(1.1, .7, np.abs(p[:, 2] - w[0][2]) / w[1][2]) * step(w[0][1], w[0][1] - w[1][1] * .5, p[:, 1])
        wet = np.maximum(np.maximum(wet, run * .9), step(.64, .70, cloud(p * 3.4 * f + 90)) * .8) * (1 - hole) * (1 - gum * .5); c = mix(c, V(.058, .0048, .0036) * (.35 + .9 * hair)[:, None], wet * .85); rough = rough - wet * .30
    return np.clip(c, 0, 1), np.clip(rough, .10, 1), h / S * 1.4


SIZES = {'hyena': 1.35, 'chimp': 1.2, 'rhino': 2.6, 'python': 1.5, 'vulture': 1.0, 'penguin': 1.0}
S = B.S = SIZES[KIND]
RAD = {'hyena': (.055, .040, .030, .035, .085, .045, .030, .035), 'chimp': (.060, .042, .030, .028, .070, .042, .028, .024), 'rhino': (.17, .13, .115, .12, .20, .13, .11, .12)}.get(KIND, (.03,) * 8)
A = {'hyena': Hyena, 'chimp': Chimp, 'rhino': Rhino, 'python': Python, 'vulture': Vulture, 'penguin': Penguin}[KIND]()

if __name__ == '__main__':
    small = lambda v: tuple(float(x) / S for x in v)
    delicate = lambda co: (A.mouth_from is not None) & (co[:, 2] * S > A.mouth_from[0] - .06 * S) & (co[:, 1] * S > A.mouth_low) | np.any([at_wound(co * S, w) < .3 for w in A.wounds], axis=0) | (co[:, 1] * S < .05 * S) & (KIND != 'python')
    lo, hi = A.box
    D.main(KIND, BONES={n: (p, small(a), small(b), r / S) for n, (p, a, b, r) in A.bones().items()}, COATS={'coat1': None}, body=body, body_plain=lambda p: body(p, False), paint=paint, hard_parts=A.hard, tufts=lambda *_: [],
           hold=lambda d, co, names: A.hold(d, co * S, names.index), BOX=({'python': .0052, 'penguin': .0036, 'vulture': .0036}.get(KIND, .0040), lo / S, hi / S), TRIS=A.tris, SIZE=A.size, BLEND=A.blend, delicate=delicate,
           ZOOM=(lambda co: (co[:, 2] * S > A.mouth_from[0] - .09 * S) & (co[:, 1] * S > A.mouth_low), 1.7 if KIND != 'python' else 2.0))
