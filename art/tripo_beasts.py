"""Brings the dead animals that Brandon made in Tripo3D into the game: two dogs, an alligator, two deer, two hyenas, the rat and the rhinoceros.

    blender --background --python art/tripo_beasts.py -- dog policedog gator deer deergreen hyena hyenabones rat rhino

Reads art/library/<name>/tripo/model.glb: one closed skin with three pictures and no bones. Gives it the bones that the game moves such an
animal by, looks straight ahead, closes the mouth and lays the alligator's curled tail out straight, since the game measures every turn from
there. Writes src/assets/models/<name>/: <name>.json with its bones, coat1.webp, relief.webp and glow.webp, which says where its eyes are.
Some twenty seconds each. The dog, alligator, deer, hyena and rat made by art/dog.py, gator.py, deer.py, zoo.py and rat.py are kept in
art/library/<name>/hand-made/. Copying their files back (and removing glow.webp) brings them back.
"""
import math, os, sys
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from tripo_kit import four, heat, load, posed, smoother, turn, write
from tripo import shrunk, step, told

# In the units of the file, once its spine lies along the second axis: across, back, up. Angles in degrees.
# neck, face: how far these are turned aside, to its right. skull: where the head turns. hinge, corner: of the jaw and the mouth, ahead of the skull and up.
# lips: how far the middle of the mouth points down. mouth: how far it is open. crown: all of the head and neck above it is head. eye: ahead, aside, up.
# fangs: of a mouth that has to be cut open: how long its eye teeth and its others are.
# ball: of eyes that are dark in the picture, how far they shine round their middle.
# fore, hind: from shoulder blade and hip to the tips of the toes, across, back and up; the second list is for its right when that stands otherwise.
ALL = {
    'dog': dict(yaw=90, bright=.72, scale=1.36, neck=-19, face=-30, skull=(.045, -.355, .580), nose=.15, hinge=(.02, .525), corner=(.045, .500), lips=1, mouth=0, fangs=(.017, .007), crown=.64, eye=(.070, .030, .580),
                spine=[(0, .19, .46), (0, .12, .48), (0, -.04, .47), (0, -.22, .49)], tail=[(0, .27, .475), (0, .345, .42), (.005, .39, .30), (.03, .49, .225)],
                fore=[(.065, -.17, .50), (.090, -.25, .385), (.095, -.17, .27), (.095, -.172, .10), (.105, -.195, .03), (.11, -.26, .01)],
                hind=([(.075, .19, .43), (.100, .19, .275), (.100, .35, .160), (.115, .335, .035), (.12, .30, .01)], [(.075, .19, .43), (.100, .165, .275), (.095, .305, .160), (.115, .262, .035), (.13, .21, .01)])),
    'policedog': dict(yaw=-90, scale=1.36, neck=1, face=15, skull=(0, -.355, .570), nose=.14, hinge=(.01, .490), corner=(.030, .472), lips=10, mouth=26, crown=.62, eye=(.070, .037, .546),
                      spine=[(0, .20, .45), (0, .12, .47), (0, -.04, .47), (0, -.22, .47)], tail=[(0, .28, .46), (0, .35, .34), (0, .42, .20), (0, .49, .09)],
                      fore=[(.065, -.15, .50), (.090, -.235, .385), (.095, -.165, .27), (.098, -.155, .10), (.105, -.18, .03), (.11, -.245, .01)],
                      hind=([(.075, .20, .42), (.100, .165, .275), (.100, .285, .150), (.110, .23, .03), (.12, .175, .01)], [(.075, .20, .42), (.100, .18, .275), (.100, .315, .150), (.110, .28, .03), (.12, .225, .01)])),
    'hyena': dict(yaw=90, scale=1.30, neck=-12, face=-25, skull=(.04, -.350, .500), nose=.155, hinge=(.0, .440), corner=(.020, .415), lips=20, mouth=42, crown=.50, eye=(.072, .039, .473),
                  spine=[(0, .20, .43), (0, .10, .46), (0, -.03, .47), (0, -.20, .49)], tail=[(0, .30, .45), (0, .38, .30), (0, .48, .13)],
                  fore=[(.070, -.10, .52), (.095, -.19, .385), (.100, -.115, .265), (.098, -.125, .10), (.105, -.15, .03), (.11, -.215, .01)],
                  hind=([(.070, .20, .40), (.100, .195, .26), (.100, .335, .145), (.110, .31, .03), (.12, .25, .01)], [(.070, .20, .40), (.100, .175, .26), (.100, .30, .145), (.110, .265, .03), (.12, .205, .01)])),
    'hyenabones': dict(yaw=-90, scale=1.24, neck=3, face=27, skull=(-.02, -.360, .555), nose=.145, hinge=(.015, .505), corner=(.028, .490), lips=28, mouth=42, crown=.58, eye=(.077, .034, .545),
                       spine=[(0, .30, .51), (0, .20, .555), (0, -.02, .56), (0, -.19, .54)], tail=[(0, .36, .555), (0, .44, .49), (0, .49, .34)],
                       fore=[(.070, -.10, .55), (.095, -.18, .425), (.110, -.10, .29), (.108, -.115, .10), (.115, -.135, .03), (.12, -.20, .01)],
                       hind=([(.065, .30, .46), (.100, .235, .295), (.100, .385, .135), (.115, .33, .03), (.13, .275, .01)], [(.065, .30, .46), (.100, .27, .30), (.100, .45, .165), (.120, .42, .035), (.135, .37, .01)])),
    'deer': dict(src='deerbrown', bright=.70, yaw=-18, scale=2.12, neck=23, face=25, skull=(-.07, -.255, .630), nose=.115, hinge=(.0, .610), corner=(.045, .583), lips=2, mouth=0, fangs=(.005, .005), crown=.70, eye=(.022, .049, .635),
                 spine=[(0, .27, .45), (0, .18, .475), (0, -.02, .46), (0, -.12, .48), (-.03, -.19, .56)], tail=[(-.01, .345, .49), (-.01, .40, .40)],
                 fore=([(.045, -.01, .48), (.060, -.085, .37), (.062, -.045, .285), (.062, -.055, .185), (.060, -.045, .05), (.06, -.085, .01)], [(.045, -.01, .48), (.060, -.080, .37), (.066, -.035, .285), (.068, -.042, .185), (.070, -.032, .05), (.075, -.07, .01)]),
                 hind=([(.050, .26, .43), (.075, .24, .30), (.062, .325, .220), (.066, .285, .045), (.068, .225, .01)], [(.050, .26, .43), (.080, .28, .30), (.085, .375, .215), (.105, .365, .045), (.11, .32, .01)])),
    'deergreen': dict(yaw=-90, scale=1.85, neck=16, face=21, skull=(-.04, -.330, .630), nose=.17, hinge=(.03, .600), corner=(.060, .583), lips=8, mouth=5, fangs=(.006, .006), crown=.70, eye=(.050, .040, .652),
                      spine=[(0, .32, .55), (0, .22, .58), (0, 0, .57), (0, -.17, .55), (-.015, -.25, .59)], tail=[(0, .42, .57), (0, .48, .40)],
                      fore=([(.055, -.05, .56), (.070, -.135, .44), (.068, -.085, .345), (.062, -.085, .20), (.057, -.080, .05), (.055, -.135, .01)], [(.055, -.04, .56), (.070, -.120, .44), (.070, -.055, .345), (.068, -.055, .20), (.065, -.047, .05), (.065, -.11, .01)]),
                      hind=([(.060, .32, .50), (.085, .31, .335), (.075, .395, .245), (.068, .325, .045), (.065, .265, .01)], [(.060, .33, .50), (.085, .36, .34), (.080, .46, .275), (.085, .455, .05), (.085, .40, .01)])),
    'gator': dict(yaw=-84, scale=2.15, neck=0, face=6, nod=13, skull=(.205, -.225, .300), nose=.26, hinge=(.0, .300), corner=(.012, .300), lips=0, mouth=26, crown=9, eye=(.057, .065, .371),
                  spine=[(.185, .20, .25), (.19, .13, .26), (.195, -.02, .26), (.205, -.15, .27)],
                  tail=[(.165, .285, .240), (.113, .361, .225), (-.016, .435, .190), (-.148, .414, .145), (-.274, .326, .090), (-.355, .204, .055), (-.394, .065, .050), (-.385, -.071, .045), (-.336, -.251, .020)], ends=.02,
                  fore=[(.085, -.07, .235), (.170, -.080, .130), (.185, -.150, .035), (.20, -.21, .01)], hind=([(.09, .20, .24), (.135, .20, .14), (.150, .27, .05), (.165, .17, .01)], [(.09, .20, .24), (.135, .19, .14), (.165, .25, .05), (.195, .15, .01)])),
    'rhino': dict(yaw=0, bright=.42, scale=1.28, neck=0, face=0, skull=(0, -.200, .470), nose=.30, hinge=(.095, .375), corner=(.180, .325), lips=0, mouth=16, wide=.17, crown=.62, eye=(.142, .075, .443), ball=.013,
                  spine=[(0, .30, .47), (0, .15, .48), (0, -.02, .46), (0, -.13, .46)], tail=[(0, .455, .49), (0, .488, .35), (0, .485, .22)],
                  fore=[(.080, -.05, .50), (.150, -.140, .38), (.165, -.085, .26), (.168, -.120, .12), (.168, -.125, .04), (.17, -.185, .01)],
                  hind=([(.080, .33, .43), (.155, .31, .29), (.160, .410, .165), (.170, .395, .045), (.17, .335, .01)], [(.080, .30, .43), (.155, .22, .29), (.160, .290, .165), (.170, .265, .045), (.17, .205, .01)])),
    # Its feet stand at `floor` in the file, and all heights here are counted from them. `curl` is the middle of its tail, from inside of the rump to the tip, which curls round to its left.
    'rat': dict(yaw=0, bright=.36, scale=1.0, neck=-3, face=-16, skull=(-.100, -.245, .313), nose=.21, hinge=(.045, .273), corner=(.100, .285), lips=25, mouth=45, wide=.20, white=.44, crown=.378, eye=(.105, .051, .366),
                spine=[(-.118, .20, .313), (-.118, .08, .343), (-.118, -.04, .323), (-.112, -.14, .303)], floor=-.213,
                curl=[(-.09, .36, .183), (-.08, .41, .153), (-.03, .452, .103), (.05, .464, .068), (.123, .455, .045), (.182, .427, .023), (.234, .387, -.004), (.262, .332, -.018), (.274, .282, -.03), (.262, .22, -.033), (.241, .183, -.029), (.209, .105, -.023), (.192, .05, -.024), (.189, -.02, -.036), (.19, -.08, -.049)],
                fore=[(.080, -.10, .253), (.100, -.06, .123), (.104, -.13, .038), (.104, -.165, .016), (.108, -.225, .006)],
                hind=[(.080, .20, .263), (.120, .13, .133), (.122, .265, .041), (.126, .125, .015), (.130, .070, .006)]),
}


def uncurled(p, curl):
    """Lays a curled tail out behind the animal, sinking to the floor, without a kink: every ring of it moves with the middle of the tail."""
    c = np.array(curl); at = lambda q, n: np.stack([np.interp(np.linspace(0, len(q) - 1, n), np.arange(len(q)), q[:, k]) for k in range(3)], 1)
    c = at(c, 600)
    for _ in range(400): c[1:-1] = (c[:-2] + c[2:]) / 2 * .5 + c[1:-1] * .5
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(c, axis=0), axis=1))]); long = s[-1]
    drop = lambda y: .014 + .022 * np.exp(-y / .35) + (c[0, 2] - .036) * np.exp(-y / .20)
    y = np.linspace(0, long, 2000); road = np.stack([y * 0 + c[0, 0], y + c[0, 1], drop(y)], 1); r = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(road, axis=0), axis=1))]); road = np.stack([np.interp(s, r, road[:, k]) for k in range(3)], 1)
    def frames(q): t = np.gradient(q, axis=0); t /= np.linalg.norm(t, axis=1, keepdims=True); a = np.cross(t, (0, 0, 1)); a /= np.linalg.norm(a, axis=1, keepdims=True); return np.stack([a, t, np.cross(a, t)], 1)
    old, new = frames(c), frames(road); mine = np.nonzero((p[:, 1] > .34) | (p[:, 0] > .1))[0]; q = p[mine]; near = np.argmin(((q[:, None] - c[None, ::2]) ** 2).sum(2), 1) * 2
    own = np.einsum('nij,nj->ni', old[near], q - c[near]); there = road[near] + np.einsum('nij,ni->nj', new[near], own); k = step(0, .05, s[near])[:, None]; p = p.copy(); p[mine] = q * (1 - k) + there * k
    return p, [tuple(road[np.argmin(np.abs(s - x))]) for x in np.linspace(.055, long * .985, 6)]


def slit(p, f, uv, w, s, u, v, cu, jaw, head, seen, fangs):
    """Cuts the skin open where `s`, the height over the middle of the mouth, changes sign, and gives the mouth a palate, a floor and teeth."""
    t = s[f]; cut = (t.max(1) > 0) & (t.min(1) < 0) & (u[f].mean(1) > cu) & (np.abs(v[f]).max(1) < .1); P, U, V, S, W, faces, marks = list(p), list(u), list(v), list(s), list(w), [], []; made, rim = {}, []
    only = np.eye(w.shape[1]); flat = uv.reshape(-1, 2); c = seen(flat); red = flat[np.argmax(c[:, 0] - 2 * np.abs(c[:, 0] - .45) - c[:, 1])]; pale = flat[np.argmax(c.min(1) * 2 - np.ptp(c, axis=1) * 3 - np.abs(c.mean(1) - .60) * 3)]
    opens = lambda x: float(step(cu, cu + .03, np.array(x)))
    def put(q, x, y, h, low): k = opens(x) if low else 0; P.append(q); U.append(x); V.append(y); S.append(h); W.append(only[jaw] * k + only[head] * (1 - k)); return len(P) - 1
    def between(a, b):
        key = (min(a, b), max(a, b))
        if key not in made: k = s[key[0]] / (s[key[0]] - s[key[1]]); q = p[key[0]] * (1 - k) + p[key[1]] * k; x, y = (g[key[0]] * (1 - k) + g[key[1]] * k for g in (u, v)); made[key] = (put(q, x, y, 0, False), put(q, x, y, 0, True))
        return made[key]
    for i in np.nonzero(cut)[0]:
        q, m = f[i], uv[i]; one = next(j for j in range(3) if (s[q[j]] > 0) != (s[q[(j + 1) % 3]] > 0) and (s[q[j]] > 0) != (s[q[(j + 2) % 3]] > 0)); a, b, d = q[one], q[(one + 1) % 3], q[(one + 2) % 3]; ma, mb, md = m[one], m[(one + 1) % 3], m[(one + 2) % 3]
        kb, kd = s[a] / (s[a] - s[b]), s[a] / (s[a] - s[d]); mab, mad = ma + (mb - ma) * kb, ma + (md - ma) * kd; ab, ad = between(a, b), between(a, d); mine = 0 if s[a] > 0 else 1
        faces += [(a, ab[mine], ad[mine]), (ab[1 - mine], b, d), (ab[1 - mine], d, ad[1 - mine])]; marks += [(ma, mab, mad), (mab, mb, md), (mab, md, mad)]; rim.append((ab, ad) if mine == 0 else (ad, ab))
    # Below the cut everything is jaw.
    low = (s < 0) & (u > cu - .02) & (np.abs(v) < .1); k = step(cu, cu + .03, u) * low
    for i in np.nonzero(low)[0]: W[i] = W[i] * (1 - k[i]) + only[jaw] * k[i]
    pts = np.array([P[r[0][0]] for r in rim]); x = np.array([U[r[0][0]] for r in rim]); y = np.array([V[r[0][0]] for r in rim]); far = x.max(); root = pts[np.argmin(np.abs(x - cu))]; base = pts.mean(0); ahead = (pts[np.argmax(x)] - pts[x < cu + .03].mean(0)); ahead[2] = 0; ahead /= np.linalg.norm(ahead); mid = pts[np.argmax(x)] - ahead * (far - cu - .012)
    for side, z in ((0, .012), (1, -.010)):
        hub = put(mid + np.array([0, 0, z]), cu + .012, 0, z, bool(side))
        for r in rim: faces.append((r[0][side], hub, r[1][side]) if side else (r[1][side], hub, r[0][side])); marks.append((red, red, red))
    # Teeth stand a little inside of the lips.
    for side, sign in ((0, -1), (1, 1)):
        for m in (1, -1):
            order = [i for i in np.argsort(-x) if y[i] * m > .001 and x[i] > cu + .012]; last, gone, n = None, 9, 0
            for i in order:
                q = pts[i] + (mid + ahead * min(x[i] - cu, far - cu - .02) - pts[i]) * .28
                if last is not None and np.linalg.norm(q - last) < .0095: continue
                last = q; n += 1; tall = fangs[0] if n == 3 else fangs[1]; wide = tall * .16 + .0018; ring = [put(q + np.array([math.cos(h) * wide, math.sin(h) * wide, -sign * .003]), x[i], y[i], 0, bool(side)) for h in (0, 2.1, 4.2)]; tip = put(q + np.array([0, 0, sign * tall]), x[i], y[i], 0, bool(side))
                faces += [(ring[j], ring[(j + 1) % 3], tip) if sign > 0 else (ring[(j + 1) % 3], ring[j], tip) for j in range(3)]; marks += [(pale, pale, pale)] * 3
    told('mouth cut open through', int(cut.sum()), 'triangles, teeth', sum(1 for a in marks if a[0] is pale) // 3); return np.array(P), np.concatenate([f[~cut], np.array(faces)]), np.concatenate([uv[~cut], np.array(marks)]), np.array(W)


def main(name):
    it = ALL[name]; NECK, FACE, NOD, LIPS, MOUTH = (math.radians(it.get(k, 0)) for k in ('neck', 'face', 'nod', 'lips', 'mouth')); SKULL = np.array(it['skull']); ahead = np.array([-math.sin(FACE), -math.cos(FACE), 0]); aside = np.array([math.cos(FACE), -math.sin(FACE), 0])
    on = lambda u, w, z: tuple(SKULL + ahead * u + aside * w + (0, 0, z - SKULL[2])); mid = it['spine'][0][0]; WIDE, WHITE = it.get('wide', .14), it.get('white', .60); reptile = name == 'gator'
    back = ('hips', 'spine', 'chest', 'neck', 'nape')[:len(it['spine'])]; ends = [*it['spine'], it['skull']]; BONES = {}
    for i, b in enumerate(back): BONES[b] = (back[i - 1] if i else None, ends[i], (ends[0][0], ends[0][1] + .08, ends[0][2]) if i == 0 else ends[i + 1])
    BONES['head'] = (back[-1], it['skull'], on(it['nose'] * .85, 0, SKULL[2] - .01)); (hu, hz), (cu, cz) = it['hinge'], it['corner']; BONES['jaw'] = ('head', on(hu, 0, hz), on(it['nose'] * .8, 0, hz - .06))
    p, f, uv, tone, pictures, seen = load(it.get('src', name), math.radians(it['yaw'])); base = pictures[0]
    if 'curl' in it: p[:, 2] -= it['floor']; p, tail = uncurled(p, it['curl'])
    else: tail = it['tail']
    names = ['tail'] if len(tail) == 2 and len(back) == 5 else [f'tail{i + 1}' for i in range(len(tail) - 1)]
    for i, b in enumerate(names): BONES[b] = (names[i - 1] if i else 'hips', tail[i], tail[i + 1])
    rat = 'curl' in it
    for top, legs, parts in (('chest', it['fore'], ('arm', 'fore', 'hand') if reptile else ('arm', 'fore', 'wrist', 'fingers') if rat else ('scap', 'arm', 'fore', 'wrist', 'fingers')), ('hips', it['hind'], ('thigh', 'shin', 'foot') if reptile else ('thigh', 'shin', 'foot', 'toes') if rat else ('thigh', 'shin', 'hock', 'toes'))):
        for s, m, q in (('L', 1, legs[0] if isinstance(legs, tuple) else legs), ('R', -1, legs[1] if isinstance(legs, tuple) else legs)):
            q = [(mid + x * m, y, z) for x, y, z in q]
            for i, n in enumerate(parts): BONES[n + s] = (top if i == 0 else parts[i - 1] + s, q[i], q[i + 1])

    names = list(BONES); at = {b: i for i, b in enumerate(names)}
    smooth = smoother(p, f); w = smooth(heat(p, f, BONES, ('jaw',)), 3); d = p - SKULL; u, v, z = d @ ahead, d @ aside, p[:, 2]
    def give(b, t):
        nonlocal w
        w = w * (1 - t[:, None]) + np.eye(len(names))[at[b]] * t[:, None]
    # The skull is stiff, with its ears and antlers.
    near = step(-.12, -.05, u) if it['crown'] < .62 else 1.0; give('head', np.maximum(step(-.02, .035, u) * step(WIDE, WIDE - .03, np.abs(v)) * step(SKULL[2] - .22, SKULL[2] - .19, z), step(it['crown'] - .02, it['crown'] + .02, z) * near * step(.10, .05, p[:, 1])))
    # All that lies under the middle of the mouth is jaw.
    line = cz - (u - cu) * math.tan(LIPS)
    if 'fangs' in it: s = z - line; p, f, uv, w = slit(p, f, uv, w, np.where(np.abs(s) < 1e-7, 1e-7, s), u, v, cu, at['jaw'], at['head'], seen, it['fangs'])
    else: give('jaw', smooth((step(.004, -.004, z - line) * step(cu - .035, cu + .005, u) * step(.16, .13, np.abs(v)))[:, None], 1)[:, 0])
    w = four(w)
    turns = {'neck': turn((0, 0, 1), NECK), 'head': turn(aside, NOD) @ turn((0, 0, 1), FACE - NECK), 'jaw': turn(aside, -MOUTH)}
    if len(back) == 5: turns['nape'] = np.eye(3)
    if 'ends' in it:
        # Lays the tail out behind it, sinking to the ground.
        q = np.array(tail); long = np.linalg.norm(np.diff(q, axis=0), axis=1); sink = -math.asin((q[0, 2] - it['ends']) / long.sum()); last = np.eye(3)
        for i, step_ in enumerate(np.diff(q, axis=0)): a = math.atan2(step_[0], step_[1]); up = math.asin(step_[2] / long[i]); own = turn((1, 0, 0), sink - up) @ turn((0, 0, 1), a); turns[f'tail{i + 1}'] = last.T @ own; last = own
    # Its eyes are the pale spots in its face.
    r = np.array([(a, b, 1 - a - b) for a in np.linspace(0, 1, 9) for b in np.linspace(0, 1 - a, 9)]); face = np.nonzero((w[f][:, :, at['head']].min(1) > .5) & (np.linalg.norm(p[f].mean(1) - SKULL, axis=1) < .16))[0]; spots = np.einsum('rk,fkc->frc', r, p[f[face]]).reshape(-1, 3); t = np.einsum('rk,fkc->frc', r, uv[face]).reshape(-1, 2); c = seen(t); glow = np.zeros((512, 512, 3), np.float32); eu, ew, ez = it['eye']
    for m in (1, -1):
        if 'ball' in it:  # These eyes are dark, and shine all the same.
            i = np.clip((t[np.linalg.norm(spots - on(eu, ew * m, ez), axis=1) < it['ball']] * 512).astype(int), 0, 511); told('eye', len(i)); glow[i[:, 1], i[:, 0]] = 1; continue
        mine = (np.linalg.norm(spots - on(eu, ew * m, ez), axis=1) < .026) & (c.min(1) > WHITE) & (np.ptp(c, axis=1) < .16); best = spots[mine] if mine.any() else np.zeros((1, 3)); mid_ = np.median(best, 0); mine &= np.linalg.norm(spots - mid_, axis=1) < .013; told('eye', np.round([(mid_ - SKULL) @ ahead, (mid_ - SKULL) @ aside, mid_[2]], 3), int(mine.sum())); i = np.clip((t[mine] * 512).astype(int), 0, 511); glow[i[:, 1], i[:, 0]] = 1
    p, joints = posed(p, w, BONES, turns)
    for _ in range(2): glow = np.maximum.reduce([glow, *[np.roll(glow, k, a) for k in (1, -1) for a in (0, 1)]])
    glow = (np.repeat(np.repeat(glow, 2, 0), 2, 1) * (.55 if 'ball' in it else step(WHITE - .10, min(.95, WHITE * 1.45), shrunk(base, 1024).min(2))[..., None])) ** 1.5
    write(name, p, f, uv, w, joints, BONES, pictures, it['scale'], it.get('bright', .62), glow=glow)


if __name__ == '__main__':
    for n in [a for a in sys.argv[sys.argv.index('--') + 1:] if a in ALL] if '--' in sys.argv else ALL: main(n)
