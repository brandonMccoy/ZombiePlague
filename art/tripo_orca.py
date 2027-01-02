"""Gives the orca that Brandon made in Tripo3D its bones, and makes a second one out of it that other things have happened to.

    blender --background --python art/tripo_orca.py [-- orca orca2]

Reads art/library/orca/tripo/model.glb: one closed skin with three pictures and its mouth open. Writes src/assets/models/orca/ and orca2/, which
src/assets/orca.ts reads. Without them the one that src/view/orca.ts builds in code swims on.
The second one is turned inside out from left to right, so that its tail and its marks lie on the other side. The cuts of the propeller and the
bare bone of its jaw are healed; instead its fin has fallen over, something has bitten a piece out of its flank down to the ribs, its left flipper
is a stump, and teeth have raked its face.
"""
import os, sys
import bpy
import numpy as np
from mathutils.kdtree import KDTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from dog import cloud
from tripo import fewer, step, told
from tripo_kit import four, load, turn, write
from tripo_pumper import bake

# Seven metres from its nose to the notch of its tail. The middle of its body is the origin.
SCALE, MIDDLE = 7.05, (0, 0, .125)
HINGE, STATIONS = (-.364, .118), (-.364, -.215, -.075, .055, .185, .300, .400, .470)
V = lambda *a: np.array(a, np.float32)


def normals(p, f):
    n = np.zeros_like(p); a = np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]]); [np.add.at(n, f[:, j], a) for j in range(3)]; return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


def even(p, f, share, times):
    """Draws the corners with a `share` toward those around them."""
    for _ in range(times):
        s, n = np.zeros_like(p), np.zeros(len(p))
        for a, b in ((0, 1), (1, 2), (2, 0)):
            np.add.at(s, f[:, a], p[f[:, b]]); np.add.at(s, f[:, b], p[f[:, a]]); np.add.at(n, f[:, a], 1); np.add.at(n, f[:, b], 1)
        p = p + (s / np.maximum(n, 1)[:, None] - p) * share[:, None] * .6
    return p


def finer(p, f, uv, near):
    """Halves every edge whose middle `near` picks, and what hangs on it, without leaving a crack."""
    e = np.sort(np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]), 1); e, back = np.unique(e, axis=0, return_inverse=True); back = back.reshape(3, -1).T
    cut = near(p[e].mean(1)); new = np.full(len(e), -1); new[cut] = len(p) + np.arange(cut.sum()); p = np.concatenate([p, p[e[cut]].mean(1)]); F, U = [], []
    for t in range(len(f)):
        m = new[back[t]]; a, u = list(f[t]), list(uv[t]); k = (m >= 0).sum()
        if k == 0: F.append(a); U.append(u); continue
        # Its corners and middles in turn, cut into triangles from a middle.
        ring, at = [], []
        for j in range(3):
            ring.append(a[j]); at.append(u[j])
            if m[j] >= 0: ring.append(m[j]); at.append((u[j] + u[(j + 1) % 3]) / 2)
        if k == 3: tri = [(0, 1, 5), (1, 2, 3), (5, 3, 4), (1, 3, 5)]
        else: s = next(i for i, v in enumerate(ring) if v >= 0 and v in m); n = len(ring); tri = [(s, (s + i) % n, (s + i + 1) % n) for i in range(1, n - 1)]
        for i in tri: F.append([ring[j] for j in i]); U.append([at[j] for j in i])
    return p, np.array(F), np.array(U, np.float32)


def angle(p): return np.degrees(np.arctan2(p[:, 2] - HINGE[1], -(p[:, 1] - HINGE[0])))


def untwist(p):
    """Its tail is wrung to one side in the file."""
    a = np.radians(21) * step(.18, .42, p[:, 1]); c, s = np.cos(a), np.sin(a); z = p[:, 2] - .105; return np.stack([p[:, 0] * c + z * s, p[:, 1], .105 - p[:, 0] * s + z * c], 1)


def finish(name, p, f, uv, pictures, bright, stump=False):
    p = untwist(p) - MIDDLE; names = ['head', *(f'body{i}' for i in range(1, 8)), 'jaw', 'finL', 'finR']; BONES = {b: (None, (0, y, 0), (0, y + .1, 0)) for b, y in zip(names, STATIONS)}
    BONES['jaw'] = (None, (0, HINGE[0], HINGE[1] - MIDDLE[2]), (0, HINGE[0] - .1, HINGE[1] - MIDDLE[2])); x, y, z = p.T; at = {b: i for i, b in enumerate(names)}; w = np.zeros((len(p), len(names)))
    for s, m in (('L', 1), ('R', -1)): BONES['fin' + s] = (None, (m * .100, -.205, .085 - MIDDLE[2]), (m * .26, -.16, .01 - MIDDLE[2]))
    k = np.clip(np.interp(y, STATIONS, range(8)), 0, 7); i = np.minimum(k.astype(int), 6); k -= i; w[np.arange(len(p)), i] = 1 - k; w[np.arange(len(p)), i + 1] = k
    def give(b, t): w[:] = w * (1 - t[:, None]) + np.eye(len(names))[at[b]] * t[:, None]
    a = angle(p + MIDDLE); give('jaw', step(6, -14, a) * step(-150, -84, a) * step(-.25, -.33, y))
    for s, m in (('L', 1), ('R', -1)): give('fin' + s, step(.098, .125, x * m) * step(-.31, -.29, y) * step(-.06, -.09, y) * step(.0, -.02, z))
    write(name, p, f, uv, four(w), {b: np.array(v[1]) for b, v in BONES.items()}, BONES, pictures, SCALE, bright, more=lambda game: {'own': True}, tips={b: np.array(v[2]) for b, v in BONES.items()}, limb=True)


def orca():
    p, f, uv, _, pictures, _ = load('orca'); finish('orca', *fewer(p, f, uv, 48000), pictures, .55)


# Where something bit it, and how wide.
BITE, WIDE = (.095, .115, .155), .066


def second():
    p, f, uv, _, (base, bump, rm), _ = load('orca'); p = p * (-1, 1, 1); f = f[:, ::-1].copy(); uv = uv[:, ::-1].copy(); wide = 2048
    small = lambda a: a.reshape(wide, len(a) // wide, wide, len(a) // wide, 3).mean((1, 3)).astype(np.float32)
    base, bump, rm = small(base), small(bump), small(rm); at, on = bake(p, f, uv, wide); q = at[on].astype(np.float32); c, n, r = base[on].copy(), bump[on].copy(), rm[on].copy()
    # The relief of a mirrored skin leans the other way.
    n[:, 0] = 1 - n[:, 0]
    x, y, z = q.T; ax = np.abs(x); mix = lambda a, b, t: a + (b - a) * t[:, None]; rag = cloud(q * 60) - .5; fine = cloud(q * 190 + 7)
    def healed(where, shift, source):
        """Skin of another place, taken from the spot that lies `shift` away."""
        nonlocal c, n, r
        pool = np.flatnonzero(source)[::3]; tree = KDTree(len(pool)); [tree.insert(q[i], k) for k, i in enumerate(pool)]; tree.balance(); todo = np.flatnonzero(where > .01); got = pool[[tree.find(s)[1] for s in q[todo] + np.array(shift, np.float32)]]; told('healed', len(todo), 'dots from', len(pool))
        k = where[todo]; keep = c.copy(); c[todo] = mix(c[todo], keep[got], k); n[todo] = mix(n[todo], V(.5, .5, 1) + (fine[todo] - .5)[:, None] * V(.10, .10, 0), k); r[todo] = mix(r[todo], r[got], k)
    back = step(.085, .100, z) * step(-.300, -.285, y) * step(-.065, -.080, y); healed(back, (0, .235, .0), (y > -.06) & (y < .24) & (z > .08) & (z < .235))
    line = np.interp(y, (-.50, -.375), (.066, .102)); jaw = step(-.340, -.365, y) * step(.0, -.006, z - line + .004 + rag * .006); healed(jaw, (0, .33, 0), (y > -.2) & (y < .1) & (z < .09) & (z > .03) & (ax < .09) & (c.mean(1) > .42))
    # Its flank: meat with ribs in it, a torn edge, and what ran out of it.
    dy, dz = q[:, 1] - BITE[1], q[:, 2] - BITE[2]; lump = cloud(q * 34 + 11) - .5; far = np.hypot(dy * .8, dz) / WIDE + rag * .22 + lump * .55; side = x > .02; inside = step(1.0, .93, far) * side; rim = step(1.24, 1.0, far) * (1 - inside) * side
    bow = dy + dz * .35 + dz * dz * 2.2 + (cloud(q * 22 + 40) - .5) * .010; row = np.sin(bow * 2 * np.pi / .026); ribs = step(.38, .60, row + (fine - .5) * .25) * step(.90, .72, far) * step(.30, .36, cloud(q * V(8, 30, 30) + 70))
    meat = mix(V(.17, .018, .016) * (.6 + .9 * fine)[:, None], V(.42, .085, .07), step(.42, .68, cloud(q * V(50, 160, 50) + 3))); meat = mix(meat, V(.60, .42, .22), step(.70, .78, cloud(q * 70 + 8)) * .7)
    meat = mix(meat, V(.07, .008, .010), step(.1, -.7, row) * step(.80, .55, far) * .8); bone = V(.62, .50, .36) * (.55 + .6 * fine)[:, None]; bone = mix(bone, V(.40, .09, .07), step(.50, .66, cloud(q * 90 + 17)) * .8); meat = mix(meat, bone, ribs)
    c = mix(c, meat, inside); c = mix(c, V(.50, .24, .22) * (.5 + fine)[:, None], rim * step(.30, .62, rag + .7))
    runs = side * step(.0, -.03, dz) * step(WIDE * .95, WIDE * .6, np.abs(dy)) * step(.42, .62, cloud(q * V(40, 95, 9) + 21)) * step(-.14, -.05, dz); c = mix(c, c * V(.55, .16, .15), runs * .85); r[:, 1] = r[:, 1] * (1 - .6 * np.maximum(inside, runs * .6))
    # Four teeth went across its face, over the eye.
    along, over = (q[:, 1] + .40) * .87 + (q[:, 2] - .155) * .5, -(q[:, 1] + .40) * .5 + (q[:, 2] - .155) * .87
    for i in range(4): cut = step(.0046, .0016, np.abs(over - .024 + i * .0165 + .003 * np.sin(along * 70 + i)) + rag * .002) * step(.066, .050, np.abs(along - .006 * i)) * step(-.01, -.025, x) * step(.100, .112, z); c = mix(c, mix(np.broadcast_to(V(.30, .03, .03), c.shape), V(.60, .42, .38), step(.5, .75, fine)), cut); n = mix(n, V(.5, .5, 1), cut * .5)
    # The end of its flipper, and white scars of a long life all over it.
    raw = step(.178, .186, x + rag * .012) * step(-.06, -.09, y); c = mix(c, mix(np.broadcast_to(V(.33, .04, .04), c.shape), V(.62, .50, .40), step(.60, .70, cloud(q * 120 + 50))), raw)
    dark = step(.40, .25, c.mean(1)) * (1 - inside) * (1 - raw); scar = step(.93, .985, np.sin(q @ V(40, 310, 210) + cloud(q * 9) * 9)) * step(.55, .66, cloud(q * 7 + 31)) * dark; c = mix(c, V(.46, .45, .44), scar * .6)
    dots = step(.72, .80, cloud(q * 75 + 90)) * step(.5, .6, cloud(q * 5 + 60)); c = mix(c, V(.50, .47, .40), dots * dark * .5)
    for a, b in ((base, c), (bump, n), (rm, r)): a[on] = np.clip(b, 0, 1)
    # Now the skin itself. It needs more corners where it was bitten.
    for _ in range(2): p, f, uv = finer(p, f, uv, lambda q: (np.linalg.norm(q - BITE, axis=1) < WIDE * 1.5) & (q[:, 0] > .02)); told('finer', len(f))
    x, y, z = p.T; w = step(.10, .12, z) * step(-.31, -.285, y) * step(-.06, -.085, y); p = even(p, f, w, 24); x, y, z = p.T
    w = step(-.36, -.375, y) * step(0, -.01, z - np.interp(y, (-.50, -.375), (.060, .095))); p = even(p, f, w, 8); nor = normals(p, f); x, y, z = p.T
    d = np.hypot((y - BITE[1]) * .8, z - BITE[2]) / WIDE; deep = np.sqrt(np.clip(1 - d, 0, 1)) * (x > .02); deep = np.minimum(deep * 1.5, 1); ribs = np.sin(((y - BITE[1]) + (z - BITE[2]) * .35 + (z - BITE[2]) ** 2 * 2.2) * 2 * np.pi / .026); p = p - nor * (deep * (.020 - .006 * np.clip(ribs, -.3, 1)))[:, None]; p[:, 0] = np.maximum(p[:, 0], np.where(deep > 0, .012, -9))
    # Its flipper ends there, and the fin curls down over its right side.
    x, y, z = p.T; own = (x > .17) & (y < -.05); over = np.maximum(0, x - (.180 + .010 * (cloud((p * 90).astype(np.float32)) - .5))) * own; p[:, 0] -= over * .96; x, y, z = p.T
    tall = np.maximum(0, z - .214) * (np.abs(x) < .05) * (y > -.20) * (y < .06); a = np.minimum(tall / .100, 1.2) ** .9 * 1.75; turned_ = tall > 0
    root = .214; radius = tall / np.maximum(a, 1e-6); bx, bz = -radius * (1 - np.cos(a)), root + radius * np.sin(a); nx, nz = np.cos(a), np.sin(a); p[:, 0] = np.where(turned_, bx + x * nx, x); p[:, 2] = np.where(turned_, bz + x * nz, z)
    finish('orca2', p, f, uv, (base, bump, rm), .60)


if __name__ == '__main__':
    asked = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    if not asked or 'orca' in asked: orca()
    if not asked or 'orca2' in asked: second()
