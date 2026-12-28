"""The dead people of the zoo, level 8: keepers, visitors, the chaperones of a field trip, and the animal handlers in their padding.

    blender --background --python art/zoofolk.py [-- zowalker1 ...]

Made and dressed like the dead of the city center and the amusement park, see art/citizens.py and art/park.py.
Writes src/assets/models/zoofolk.glb and people/zo*.webp.
"""
import math, os, sys
import numpy as np
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import park as K  # before people, because it fills the list of looks with its own
import people as P
import citizens as Z
from citizens import Dresser, printed, both, BLACK
from people import who
from crew import V, cloud, noise, step
from park import mix, belt, waist, words, ears, painted, BOOTS, FLATS, WALK, SLACKS

KHAKI, OLIVE, CREAM, GREEN, SUN = (.46, .38, .23), (.15, .18, .075), (.80, .74, .58), (.05, .20, .09), (.86, .56, .05)


def clawed(d, spots, seed=0):
    """Where the animals got at them: four furrows side by side through cloth and skin. `spots` are x, z, lean, length, and whether on the back."""
    def how(q, lum, c, r):
        _, _, arm = d.arm(q); w = np.zeros(len(q)); deep = np.zeros(len(q))
        for x, z, lean, long, back in spots:
            on = ((q[:, 1] > .02) if back else (q[:, 1] < -.01)) & ~arm; v = (q[:, 2] - z) / long; u = q[:, 0] - x - lean * (q[:, 2] - z) + .010 * np.sin(q[:, 2] * 31 + seed)
            for i in range(4):
                line = np.abs(u - (i - 1.5) * .030 - .004 * math.sin(i * 5 + seed)); fat = .0095 * np.clip(1 - (np.abs(v + .06 * math.sin(i * 3.1)) * 2) ** 2, 0, 1); w = np.maximum(w, step(fat + .012, fat, line) * (fat > .001) * on); deep = np.maximum(deep, step(fat * .7, fat * .3, line) * (fat > .002) * on)
        wet = step(.012, .10, w); c = mix(c, V(.16, .014, .010) * np.clip(lum, .5, 1.2)[:, None], np.clip(w * .95, 0, 1)); return mix(c, V(.028, .004, .003), deep), r * (1 - wet) + .30 * wet
    for s in ('wear0', 'wear1', 'skin'):
        if s in d.by: d.paint(s, how)


def soaked(d, at, wide, seed):
    """Blood that ran down from one place, over all he wears."""
    def how(q, lum, c, r):
        x, y, z = at; s = np.hypot((q[:, 0] - x) / wide, (np.maximum(q[:, 2] - z, 0) * 1.6 + np.maximum(z - q[:, 2], 0) * .42) / wide) + (cloud(q * V(30, 30, 6), seed) - .5) * .9; w = step(1.05, .75, s) * ((q[:, 1] < .06) if y < 0 else (q[:, 1] > -.06)); return mix(c, V(.115, .012, .009) * np.clip(lum, .45, 1.2)[:, None], w * .92), r * (1 - w * .55)
    for s in ('wear0', 'wear1'):
        if s in d.by: d.paint(s, how)


def pocket(d, m, cloth, z=1.30):
    d.patch(m * .085, z, .085, .090, cloth, lift=.008); d.patch(m * .085, z + .038, .090, .028, cloth, lift=.013)


# ------------------------------------------------------------------ keepers
def keeper(look, *a):
    """Khaki with the green patches of the zoo, a radio, keys to every cage, and a hat against the sun."""
    d = Dresser(look, *a); k = d.k; cloth = d.cell(2, 2, look['shirt'], .9)
    d.dyed('wear0', look['shirt'], .9, both(printed('KEEPER', 1.38, .24, .062, (.80, .74, .55), back=True)))
    if 'wear1' in d.by: d.dyed('wear1', look['legs'], .9)
    if 'shoes' in d.by: d.dyed('shoes', look.get('boots', (.12, .075, .04)), .6)
    clawed(d, look['claws'], look['seed']); soaked(d, *look['blood'])
    for m in (-1, 1): pocket(d, m, cloth)
    d.patch(-.085, 1.375, .075, .024, d.cell(4, 2, GREEN, .5, words(look['tag'], GREEN, CREAM), .3), lift=.010)
    for s, m in (('l', 1), ('r', -1)):  # a round patch on each shoulder: a paw
        sh, el = Vector(d.J[f'upperarm_{s}']), Vector(d.J[f'lowerarm_{s}']); way = (el - sh).normalized(); out = Vector((m * .7, -.35, .62)); out = (out - way * out.dot(way)).normalized()
        def paw(p, u, v):
            x, y = u - .5, v - .5; w = np.hypot(x, (y - .10) * 1.25) < .15
            for i in range(4): w |= np.hypot(x - (i - 1.5) * .15, (y + .14 - .05 * (i in (1, 2)) * -1 * -1) * .8) < .065
            return np.where(w[..., None], V(*CREAM), np.where((np.hypot(x, y) > .43)[..., None], V(*SUN), V(*GREEN))) * 1.
        d.shape('tube', sh.lerp(el, .32) + out * .050 * k, (.032, .032, .006), d.cell(2, 2, GREEN, .7, paw), f'upperarm_{s}', tuple(out.to_track_quat('Z', 'Y').to_euler()), vertices=20)
    on = 'wear1' if 'wear1' in d.by else 'wear0'; leather, black, steel = d.cell(3, 1, (.085, .045, .022), .5), d.cell(2, 2, BLACK, .4), d.cell(1, 1, (.45, .43, .40), .3); belt(d, .99, .012, leather, on)
    rx, ry, cy = waist(d, .99, on)
    d.shape('box', d.real(rx + .018, cy - .02, .985), (.020, .032, .062), black, 'pelvis', bevel=.006); d.shape('tube', d.real(rx + .018, cy - .03, 1.085), (.005, .005, .045), black, 'pelvis', vertices=8); d.shape('ball', d.real(rx + .040, cy - .02, 1.0), (.003, .016, .016), steel, 'pelvis', segments=10, ring_count=6)
    d.shape('ring', d.real(-rx - .012, cy - .05, .925), (k * 1.3, k * 1.3, k * 1.3), steel, 'pelvis', (0, math.pi / 2, 0), major_radius=.028, minor_radius=.003, major_segments=16, minor_segments=5)
    for i in range(6): d.shape('box', d.real(-rx - .016, cy - .092 + i * .017, .872 + .008 * (i % 3)), (.003, .006, .030), steel, 'pelvis', (i * .16 - .4, 0, 0))
    top = look.get('top')
    if top == 'bush':  # one side of the brim pinned up
        d.dome(d.cell(4, 4, look['cap'], .9), .012, .125, brim=lambda t: (.090, .012 - .075 * max(0, math.sin(t)) ** 3), lean=look.get('tilt', .06)); d.dome(d.cell(2, 1, (.08, .05, .03), .5), .016, .045, cut=-.02)
    elif top == 'cap': d.dome(d.cell(4, 3, look['cap'], .7, words('ZOO', look['cap'], CREAM, band=(.42, .72))), .010, .118, brim=lambda t: (.078 * max(0, math.cos(t)) ** 1.5 if math.cos(t) > 0 else 0, .012 * max(0, math.cos(t))), lean=.10)
    if look.get('apron'):  # the one who fed the cats: rubber, and what stuck to it
        def rubber(q, lum, c, r):
            _, _, arm = d.arm(q); on = ~arm & (q[:, 1] < .03) & (q[:, 2] > .52) & (q[:, 2] < 1.33 - .3 * np.maximum(0, np.abs(q[:, 0]) - .08)); gore = step(.46, .62, cloud(q * V(14, 14, 7), 33) + .10 * step(1.2, .8, q[:, 2])); rubb = mix(np.tile(V(.52, .50, .42), (len(q), 1)) * lum[:, None], V(.20, .016, .012) * (.5 + noise(q * 60, 2))[:, None], gore); return np.where(on[:, None], rubb, c), np.where(on, .32, r)
        for s in ('wear0', 'wear1'):
            if s in d.by: d.paint(s, rubber)
    return d.out


# ------------------------------------------------------------------ visitors
def visitor(look, *a):
    """Came for the baby bears. Souvenirs, map, and a balloon animal's worth of hats."""
    d = Dresser(look, *a); k = d.k
    d.dyed('wear0', look['shirt'], more=both(*(look.get('more', ()) + tuple(printed(*w) for w in look.get('words', ())))) if look.get('words') or look.get('more') else None)
    if look.get('legs') and 'wear1' in d.by: d.dyed('wear1', look['legs'])
    if look.get('mask'): painted(d, *look['mask'])
    clawed(d, look['claws'], look['seed']); soaked(d, *look['blood'])
    top = look.get('top')
    if top == 'ears': ears(d, *look['ears'])
    elif top == 'cap': d.dome(d.cell(4, 3, look['cap'], .7, words('ZOO', look['cap'], CREAM, band=(.42, .72))), .010, .118, brim=lambda t: (.075 * max(0, math.cos(t)) ** 1.5 if math.cos(t) > 0 else 0, .010 * max(0, math.cos(t))), lean=-.12)
    elif top == 'sun': d.dome(d.cell(4, 4, look['cap'], .85), .012, .115, brim=lambda t: (.105, .030 + .012 * math.sin(t * 5)), lean=.09)
    elif top == 'penguin':  # a plush hat with a beak and two eyes
        fur, white, beak = d.cell(3, 3, (.03, .035, .05), .95), d.cell(1, 1, (.75, .73, .68), .8), d.cell(1, 1, SUN, .6); d.dome(fur, .024, .150, cut=-.22)
        front = d.mid + Vector((0, -d.ry / k - .030, .075)) * k; d.shape('cone', front + Vector((0, -.030, -.010)) * k, (.030, .020, .050), beak, 'head', (math.pi / 2 + .25, 0, 0), vertices=14)
        for m in (-1, 1): d.shape('ball', front + Vector((m * .040, .010, .028)) * k, (.017, .008, .019), white, 'head', segments=12, ring_count=8); d.shape('ball', front + Vector((m * .040, .002, .027)) * k, (.007, .004, .008), d.cell(1, 1, BLACK, .2), 'head', segments=8, ring_count=6)
    if look.get('camera'):
        black, glass = d.cell(2, 2, BLACK, .4), d.cell(1, 1, (.02, .03, .06), .08); y = d.front(0, 1.17) - .045; at = d.real(.01, y, 1.16); d.shape('box', at, (.064, .026, .042), black, 'spine_02', bevel=.008); d.shape('tube', at + Vector((0, -.070, 0)) * k, (.032, .032, .055), black, 'spine_02', (math.pi / 2, 0, 0), vertices=18); d.shape('tube', at + Vector((0, -.122, 0)) * k, (.028, .028, .005), glass, 'spine_02', (math.pi / 2, 0, 0), vertices=18)
        for m in (-1, 1): d.band([d.real(m * .062, y + .02, 1.20), d.real(m * .10, d.front(m * .1, 1.32) - .01, 1.33), d.real(m * .085, d.front(m * .08, 1.44) - .01, 1.45), d.real(m * .07, .03, 1.53)], .022, .004, black, up=(0, -1, 0))
    if look.get('sack'):
        bag = d.cell(4, 4, look['sack'], .85); by = d.front(0, 1.25, back=True); d.shape('box', d.real(0, by + .075, 1.22), (.145, .085, .20), bag, ('wear0',), bevel=.05); d.shape('box', d.real(0, by + .165, 1.13), (.10, .025, .09), bag, ('wear0',), bevel=.02)
        for m in (-1, 1): d.band([d.real(m * .09, .10, 1.42), d.real(m * .10, .0, 1.50), d.real(m * .105, -.10, 1.40), d.real(m * .12, -.12, 1.25), d.real(m * .16, -.02, 1.08)], .04, .006, bag)
    return d.out


# ------------------------------------------------------------------ chaperones
def chaperone(look, *a):
    """Counted thirty-one children onto the bus. A bright vest so that nobody gets lost, a whistle, and the list on a cord."""
    d = Dresser(look, *a); k = d.k; d.dyed('wear0', look['shirt'])
    if 'wear1' in d.by: d.dyed('wear1', look['legs'])
    word, back = printed('CHAPERONE', 1.36, .27, .055, (.05, .05, .05), back=True), printed('FIELD TRIP', 1.27, .23, .050, (.05, .05, .05), back=True)
    def vest(q, lum, c, r):
        _, _, arm = d.arm(q); x, z = np.abs(q[:, 0]), q[:, 2]; gap = (q[:, 1] < 0) & (x < .018 + .30 * np.maximum(0, z - 1.28)); on = ~arm & (z > .99) & ~gap; shine = ((np.abs(z - 1.10) < .022) | ((np.abs(x - .115) < .020) & (z > 1.10))) & on
        cc = np.where(on[:, None], V(*look['vest']) * lum[:, None], c); cc = np.where(shine[:, None], V(.74, .74, .70) * lum[:, None], cc); return cc, np.where(shine, .25, np.where(on, .7, r))
    d.paint('wear0', vest); d.paint('wear0', word); d.paint('wear0', back); clawed(d, look['claws'], look['seed']); soaked(d, *look['blood'])
    cord, steel, card = d.cell(1, 1, (.55, .05, .05), .8), d.cell(1, 1, (.50, .48, .44), .25), d.cell(3, 4, CREAM, .5, lambda p, u, v: np.where(((np.modf(v * 9)[0] < .28) & (np.abs(u - .5) < .36) & (v > .16))[..., None], V(.12, .12, .16), np.where((v < .13)[..., None], V(.62, .05, .05), p)))
    y = d.front(.03, 1.18) - .014
    for m in (-1, 1): d.band([d.real(.03 + m * .006, y, 1.24), d.real(m * .07, d.front(m * .07, 1.35) - .01, 1.36), d.real(m * .072, d.front(m * .07, 1.46) - .008, 1.47)], .010, .003, cord, up=(0, -1, 0))
    d.shape('box', d.real(.03, y - .006, 1.165), (.045, .003, .064), card, 'spine_02', (.12, .10, 0)); d.shape('tube', d.real(-.040, y - .006, 1.22), (.013, .013, .016), steel, 'spine_02', (0, math.pi / 2, 0), vertices=14); d.shape('box', d.real(-.040, y - .026, 1.230), (.007, .017, .006), steel, 'spine_02', bevel=.002)
    if look.get('top') == 'cap': d.dome(d.cell(4, 3, look['cap'], .7, words('GRADE 3', look['cap'], (.05, .05, .05), band=(.45, .70))), .010, .118, brim=lambda t: (.075 * max(0, math.cos(t)) ** 1.5 if math.cos(t) > 0 else 0, .010 * max(0, math.cos(t))), lean=.08)
    return d.out


# ------------------------------------------------------------------ the padded handler
def handler(look, *a):
    """Wrapped in quilted canvas and jute from neck to ankle, one arm twice as thick as the other, and a cage over his face. It kept the animals out, not what they carried."""
    d = Dresser(look, *a); k = d.k; suit = V(*look['suit'])
    def quilt(q, lum, c, r):  # sewn in fat rolls, bitten open in places
        a_, _, arm = d.arm(q); along = np.where(arm, a_ * 9, q[:, 2] * 15); f = np.abs(np.modf(along + 50)[0] - .5) * 2; seam = step(.80, .97, f); weave = .82 + .30 * noise(q * V(260, 260, 260), 4); torn = step(.60, .66, cloud(q * 9, look['seed'] + 7)); tufts = V(.72, .66, .52) * (.5 + .8 * noise(q * 90, 8))[:, None]
        cc = suit * (weave * np.clip(lum, .6, 1.2) * (1 - .60 * seam))[:, None]; cc = mix(cc, tufts, torn); cc = mix(cc, V(.12, .012, .009), step(.58, .68, cloud(q * V(8, 8, 4), look['seed'] + 31)) * .9); return cc, np.full(len(q), .92)
    for s in ('wear0', 'wear1'):
        if s in d.by: d.dyed(s, look['suit'], .95); d.paint(s, quilt)
    if 'shoes' in d.by: d.dyed('shoes', (.05, .04, .035), .5)
    def rolls(p, u, v): f = np.abs(np.modf(v * 5)[0] - .5) * 2; return p * (1.12 - .75 * step(.72, .98, f) + .25 * (noise(np.stack([u * 60, v * 60, u * 0], -1).reshape(-1, 3), 3).reshape(u.shape) - .5))[..., None]
    pad, jute, leather, steel = d.cell(5, 5, look['suit'], .95, rolls), d.cell(4, 4, (.42, .29, .14), .98, rolls), d.cell(3, 1, (.10, .05, .025), .5), d.cell(1, 1, (.30, .29, .27), .35)
    ripple = lambda n, amp: (lambda x, y, z: (x * (1 + amp * abs(math.sin(z * n))), y * (1 + amp * abs(math.sin(z * n))), z))
    y0, y1 = d.front(0, 1.25), d.front(0, 1.25, back=True); cy = (y0 + y1) / 2
    d.shape('box', d.real(0, y0 - .022, 1.25), (.185, .040, .185), pad, ('wear0',), bevel=.035, edit=lambda x, y, z: (x * (1 - .25 * step(.05, .18, z)), y + x * x * 1.5 - .010 * abs(math.sin(z * 24)), z)); d.shape('box', d.real(0, y1 + .022, 1.24), (.190, .038, .21), pad, ('wear0',), bevel=.035, edit=lambda x, y, z: (x * (1 - .25 * step(.05, .2, z)), y - x * x * 1.5 + .010 * abs(math.sin(z * 24)), z))
    d.shape('box', d.real(0, y0 - .012, .90), (.150, .030, .115), pad, 'pelvis', bevel=.03, edit=lambda x, y, z: (x * (1 + .35 * min(0, z) / .115 * -1 * -1), y + x * x * 1.6, z)); d.shape('ring', d.real(0, cy, 1.545), (1.22 * k, 1.25 * k, 1.7 * k), pad, 'spine_03', major_radius=.105, minor_radius=.030, major_segments=28, minor_segments=10)  # a thick collar
    for s, m in (('l', 1), ('r', -1)):
        sh, el, wr = (Vector(d.J[f'{b}_{s}']) for b in ('upperarm', 'lowerarm', 'hand')); big = 1.45 if s == look['sleeve'] else 1.0; mat = jute if big > 1 else pad
        d.shape('ball', sh + Vector((m * .030, 0, .010)) * k, (.105, .105, .095), pad, f'upperarm_{s}', segments=18, ring_count=12)
        for a_, b_, r, l, t, bone in ((sh, el, .070, .115, .60, f'upperarm_{s}'), (el, wr, .066 * big, .135 if big > 1 else .105, .50, f'lowerarm_{s}')):
            way = (b_ - a_).normalized(); d.shape('tube', a_.lerp(b_, t), (r, r, l), mat if 'lower' in bone else pad, bone, tuple(way.to_track_quat('Z', 'Y').to_euler()), vertices=20, bevel=.022)
        for t in (.22, .78) if big > 1 else (): d.shape('tube', el.lerp(wr, t), (.066 * big + .004,) * 2 + (.012,), leather, f'lowerarm_{s}', tuple((wr - el).normalized().to_track_quat('Z', 'Y').to_euler()), vertices=20)
        hip, kn, an = (Vector(d.J[f'{b}_{s}']) for b in ('thigh', 'calf', 'foot'))
        for a_, b_, r, l, t, bone in ((hip, kn, .108, .135, .56, f'thigh_{s}'), (kn, an, .086, .150, .46, f'calf_{s}')): d.shape('tube', a_.lerp(b_, t), (r, r * 1.05, l), pad, bone, tuple((b_ - a_).normalized().to_track_quat('Z', 'Y').to_euler()), vertices=20, bevel=.025)
        d.shape('ball', kn + Vector((0, -.055, .005)) * k, (.075, .050, .080), leather, f'calf_{s}', segments=16, ring_count=10)
    rx, ry, by = waist(d, 1.02, 'wear0'); belt(d, 1.02, .013, leather, 'wear0', 4.5)
    # A cage of steel wire over his face, strapped to a leather cap. Something bent it inward on one side.
    d.dome(d.cell(3, 3, (.13, .065, .03), .55), .010, .118, cut=.02); eyes = d.fit(d.co['eyes']); ez = float(eyes[:, 2].mean()); R, top, low = Vector((d.rx / k + .024, d.ry / k + .044, 0)), ez + .050, ez - .125
    def bar(p, r=.0030):
        for u, w in zip(p, p[1:]): d.shape('tube', (u + w) / 2, (r, r, (w - u).length / k / 2 + .002), steel, 'head', tuple((w - u).normalized().to_track_quat('Z', 'Y').to_euler()), vertices=6)
    mid = d.fit(np.array([list(d.mid)], np.float32))[0]
    def spot(t, z): dent = .020 * math.exp(-((t - .6) / .35) ** 2 - ((z - ez + .03) / .05) ** 2); narrow = 1 - .22 * max(0, (ez - .03 - z) / .1); return d.real(mid[0] + math.sin(t) * (R.x - dent) * narrow, mid[1] - math.cos(t) * (R.y - dent) * narrow, z)
    for i in range(6): z = top + (low - top) * i / 5; bar([spot(t * .30, z) for t in range(-5, 6)], .0036 if i in (0, 5) else .0028)
    for i in range(-4, 5): bar([spot(i * .34, top + (low - top) * j / 5) for j in range(6)], .0028)
    return d.out


P.LOOKS.clear()
P.LOOKS.update({
    'zowalker1': who(1, .60, .55, .5, 1.80, 'caucasian', 'middleage_caucasian_male', ['namuhekam_male_polo_shirt', 'cortu_cargo_pants', BOOTS, 'short02'], dress=keeper, seed=1, shirt=KHAKI, legs=OLIVE, tag='DALE', top='bush', cap=(.34, .27, .15), claws=[(.05, 1.18, .5, .30, False), (-.04, 1.22, -.4, .34, True)], blood=((.06, -1, 1.20), .16, 3)),
    'zowalker2': who(0, .50, .45, .5, 1.68, 'african', 'middleage_african_female', ['joepal_crude_t-shirt_female', 'cortu_cargo_pants', BOOTS, 'ponytail01'], dress=keeper, seed=2, shirt=OLIVE, legs=KHAKI, tag='RUTH', top='cap', cap=GREEN, claws=[(-.07, .80, .2, .30, False)], blood=((-.05, -1, 1.44), .15, 8)),
    'zowalker3': who(1, .74, .80, .4, 1.76, 'caucasian', 'old_caucasian_male', ['namuhekam_male_polo_shirt', 'cortu_cargo_pants', BOOTS], 10000, dress=keeper, seed=3, shirt=KHAKI, legs=(.22, .19, .12), tag='WALT', apron=True, top='bush', cap=(.20, .22, .10), tilt=-.08, claws=[(.02, 1.36, .7, .22, True)], blood=((.0, -1, 1.10), .20, 12)),
    'zowalker4': who(0, .60, .62, .4, 1.64, 'caucasian', 'middleage_caucasian_female', ['joepal_crude_t-shirt_female', 'cortu_jeans_shorts', 'shoes06', 'bob01'], dress=visitor, seed=4, shirt=(.62, .60, .52), legs=(.17, .22, .32), top='penguin', sack=(.42, .08, .10), words=[('I SAW THE', 1.32, .19, .045, (.05, .16, .30)), ('BEARS', 1.265, .17, .065, (.05, .16, .30))], claws=[(.04, 1.08, -.6, .26, False)], blood=((.08, -1, 1.40), .14, 5)),
    'zowalker5': who(1, .58, .72, .4, 1.79, 'asian', 'middleage_asian_male', ['elvs_crude_t-shirt_male', 'cortu_cargo_pants', 'shoes05', 'short03'], dress=visitor, seed=5, shirt=(.10, .26, .30), legs=(.40, .36, .28), top='cap', cap=(.52, .10, .06), camera=True, more=(Z.flowers((.78, .56, .12), (.70, .30, .14)),), claws=[(.0, 1.25, .5, .36, True), (-.08, .72, .1, .26, False)], blood=((-.06, -1, 1.30), .15, 7)),
    'zowalker6': who(0, .84, .55, .35, 1.60, 'caucasian', 'old_caucasian_female', ['toigo_shift_dress', FLATS, 'bob01'], dress=visitor, seed=6, shirt=(.36, .40, .22), more=(Z.flowers((.80, .74, .55), (.62, .30, .10)),), top='sun', cap=(.60, .52, .34), camera=True, claws=[(-.05, 1.12, .4, .34, False)], blood=((.0, -1, 1.42), .13, 9)),
    'zorunner1': who(0, .47, .32, .55, 1.71, 'caucasian', 'young_caucasian_female', ['toigo_basic_tucked_t-shirt', SLACKS, WALK, 'ponytail01'], dress=chaperone, seed=7, shirt=(.50, .48, .44), legs=(.14, .17, .26), vest=(.80, .82, .05), claws=[(.0, 1.15, .5, .32, True)], blood=((.05, -1, 1.42), .14, 2)),
    'zorunner2': who(1, .52, .34, .55, 1.80, 'african', 'young_african_male', ['elvs_crude_t-shirt_male', SLACKS, 'shoes05', 'short04'], dress=chaperone, seed=8, shirt=(.16, .18, .24), legs=(.30, .27, .21), vest=(.90, .32, .03), top='cap', cap=(.86, .62, .06), claws=[(-.05, 1.16, -.5, .30, False)], blood=((-.05, -1, 1.18), .15, 4)),
    'zorunner3': who(1, .60, .42, .5, 1.75, 'caucasian', 'middleage_caucasian_male', ['namuhekam_male_polo_shirt', 'cortu_cargo_pants', 'shoes05', 'short01'], dress=chaperone, seed=9, shirt=(.20, .30, .44), legs=(.34, .29, .20), vest=(.80, .82, .05), claws=[(.06, .78, .3, .30, False), (.03, 1.30, -.5, .24, True)], blood=((.04, -1, 1.36), .16, 6)),
    'zobrute1': who(1, .58, .85, .95, 2.06, 'caucasian', 'middleage_caucasian_male', ['male_casualsuit01', BOOTS], 13000, dress=handler, seed=10, suit=(.34, .27, .16), sleeve='l'),
    'zobrute2': who(1, .55, .90, .92, 2.04, 'african', 'middleage_african_male', ['male_casualsuit06', BOOTS], 13000, dress=handler, seed=11, suit=(.13, .17, .20), sleeve='r'),
})

if __name__ == '__main__':
    P.main('zoofolk')
