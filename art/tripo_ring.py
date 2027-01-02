"""Brings the Ringmaster, his top hat and his elephant that Brandon made in Tripo3D into the game.

    blender --background --python art/tripo_ring.py [-- man hat elephant]

Reads model.glb in art/library/ringmaster/tripo/, tophat/tripo/ and circuselephant/tripo/: closed skins with three pictures each and no bones. Gives
them the bones of art/ringmaster.py and art/elephant.py, whose files they replace: src/assets/models/ringmaster_body/, ringmaster_hat/ and elephant/.
His coat hangs clear of his legs in the file, so its tails get bones of their own, and both of his mouths are shut for their jaws to open.
The ones made by hand are kept in art/library/ringmaster/hand-made/. Copying the three folders back brings them back.
"""
import os, sys
import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from tripo import fewer, step, told
from tripo_kit import four, heat, load, posed, smoother, turn, write

MAN, HAT, BEAST, BRIGHT = 1.92, .40, 1.8, .48
RING = ['hips', 'spine', 'chest', 'neck', 'head', *(b + s for s in 'LR' for b in ('clav', 'arm', 'fore', 'hand', 'grip')), *(b + s for s in 'LR' for b in ('thigh', 'calf', 'foot')), 'clawL', 'clawR', 'jaw', 'jaw2', 'peepL', 'peepR', 'tailL', 'tailR', 'skirtL', 'skirtR']


def sides(bones, each):
    for s, m in (('L', 1), ('R', -1)):
        for name, (up, a, b) in each.items(): bones[name + s] = (up if up in ('hips', 'chest', 'head') else up + s, (a[0] * m, *a[1:]), (b[0] * m, *b[1:]))
    return bones


def giver(w, names):
    at = {b: i for i, b in enumerate(names)}
    def give(b, t): w[:] = w * (1 - t[:, None]) + np.eye(len(names))[at[b]] * t[:, None]
    return give


def man():
    """Across (to his left), back and up, in the units of the file."""
    bones = sides({
        'hips': (None, (0, .012, .535), (0, .012, .59)), 'spine': ('hips', (0, .012, .59), (0, .014, .65)), 'chest': ('spine', (0, .014, .65), (0, .012, .78)),
        'neck': ('chest', (0, .0, .842), (0, -.018, .885)), 'head': ('neck', (0, -.018, .885), (0, -.025, .96)), 'jaw': ('head', (0, -.022, .892), (0, -.050, .852)), 'jaw2': ('head', (0, -.036, .9635), (0, -.056, .949)),
    }, {
        'clav': ('chest', (.015, .006, .812), (.098, .008, .795)), 'arm': ('clav', (.098, .008, .795), (.151, .008, .669)), 'fore': ('arm', (.151, .008, .669), (.253, .002, .547)), 'hand': ('fore', (.253, .002, .547), (.282, .0, .506)),
        'grip': ('hand', (.282, .0, .506), (.293, -.004, .462)), 'claw': ('grip', (.293, -.004, .462), (.291, -.010, .434)), 'thigh': ('hips', (.052, .010, .520), (.088, .004, .318)), 'calf': ('thigh', (.088, .004, .318), (.125, .018, .075)),
        'foot': ('calf', (.125, .018, .075), (.165, -.085, .015)), 'tail': ('hips', (.060, .058, .555), (.080, .080, .410)), 'skirt': ('tail', (.080, .080, .410), (.085, .092, .270)), 'peep': ('head', (.0079, -.050, .977), (.0079, -.062, .977)),
    }); BONES = {b: bones[b] for b in RING}
    p, f, uv, _, pictures, _ = load('ringmaster'); p, f, uv = fewer(p, f, uv, 64000); x, y, z = p.T; names = list(BONES); smooth = smoother(p, f); w = smooth(heat(p, f, BONES, ('jaw', 'peep', 'tail', 'skirt')), 3); give = giver(w, names); wide = np.abs(x)
    # Below his waist the coat touches nothing, so what does not reach a boot is coat.
    low = z < .565; mine = f[low[f].all(1)]; own = np.arange(len(p))
    while True:
        least = own[mine].min(1); new = own.copy(); [np.minimum.at(new, mine[:, j], least) for j in range(3)]; new = new[new]
        if (new == own).all(): break
        own = new
    coat = np.zeros(len(p))
    for c in np.unique(own[mine]):
        part = own == c
        if z[part].min() > .15 and z[part].min() < .47 and part.sum() > 30 and wide[part].mean() < .2:  # wider than that are his hands
            coat[part] = 1
    told('coat', int(coat.sum()), 'of', len(p)); t = np.clip((.565 - z) / .295, 0, 1); hang, knee, left = step(.0, .20, t), step(.36, .66, t), step(-.01, .01, x)
    # Its front edges lie against his thighs and go a little with them.
    by = step(.045, -.005, y) * .45 * hang; give('hips', coat)
    for s, k in (('L', left), ('R', 1 - left)): give('tail' + s, coat * hang * (k > .5)); give('skirt' + s, coat * hang * knee * (k > .5)); give('thigh' + s, coat * by * (k > .5))
    near = coat > 0; w[near] = smooth(w, 3)[near]
    for s, m in (('L', 1), ('R', -1)): give('foot' + s, step(.085, .045, z) * (x * m > 0))
    # Everything above the throat is skull, both of them, but for the jaws.
    give('head', step(.872, .888, z + (y + .02) * -.35) * step(.06, .05, wide)); give('head', step(.846, .852, z) * step(-.028, -.040, y) * step(.045, .038, wide))
    line = .892 + np.minimum(0, y + .022) * .42; give('jaw', step(.0015, -.0015, z - line) * step(-.020, -.034, y) * step(.8455, .8500, z + wide * -.05) * step(.045, .038, wide))
    line = .9600 + np.minimum(0, y + .036) * .25; give('jaw2', step(.0012, -.0012, z - line) * step(-.040, -.047, y) * step(.9445, .9470, z) * step(.020, .015, wide)); w = four(w)
    p, joints = posed(p, w, BONES, {'jaw': turn((1, 0, 0), JAW), 'jaw2': turn((1, 0, 0), JAW2)}); tips = {b: np.array(e) for b, (_, _, e) in BONES.items()}
    write('ringmaster_body', p, f, uv, w, joints, BONES, pictures, MAN, BRIGHT, more=lambda game: {'own': True}, tips=tips)


# How far his mouths are shut. He was made with both of them open.
JAW, JAW2 = -.27, -.22


def hat():
    p, f, uv, _, pictures, _ = load('tophat'); p[:, 2] -= .085; BONES = {b: (None, (0, 0, 0), (0, 0, .1)) for b in RING}; w = np.zeros((len(p), len(RING))); w[:, RING.index('head')] = 1
    write('ringmaster_hat', p, f, uv, w, {b: np.zeros(3) for b in RING}, BONES, pictures, HAT, BRIGHT, more=lambda game: {'own': True}, tips={b: np.array((0, 0, .1)) for b in RING}, limb=True)


def elephant():
    """It strides in the file, a little askew. Its legs are put side by side."""
    BACK, EYES = .13, ((.054, -.311, .650), (-.047, -.311, .650)); trunk = [(-.324, .615), (-.369, .550), (-.365, .460), (-.333, .371), (-.311, .282), (-.324, .198), (-.356, .147), (-.400, .141), (-.433, .166)]
    BONES = {
        'hips': (None, (0, .33, .56), (0, .42, .56)), 'spine': ('hips', (0, .24, .57), (0, .08, .56)), 'chest': ('spine', (0, .05, .57), (0, -.12, .56)), 'neck': ('chest', (0, -.14, .62), (0, -.20, .65)), 'head': ('neck', (0, -.21, .66), (0, -.33, .67)),
        'jaw': ('head', (0, -.195, .565), (0, -.240, .450)), 'tail': ('hips', (0, .415, .620), (0, .485, .400)), 'tuft': ('tail', (0, .485, .395), (0, .483, .205)),
        **{f'trunk{i}': (f'trunk{i - 1}' if i else 'head', (.002, *trunk[i]), (.002, *trunk[i + 1])) for i in range(8)},
        'earL': ('head', (.100, -.185, .68), (.200, -.130, .64)), 'flapL': ('earL', (.205, -.125, .635), (.290, -.080, .58)), 'earR': ('head', (-.105, -.200, .68), (-.210, -.165, .64)), 'flapR': ('earR', (-.215, -.162, .635), (-.300, -.140, .58)),
        'armL': ('chest', (.150, -.060, .50), (.155, -.045, .30)), 'foreL': ('armL', (.155, -.045, .30), (.160, -.032, .085)), 'fistL': ('foreL', (.160, -.032, .085), (.160, -.040, .01)),
        'armR': ('chest', (-.150, -.075, .50), (-.155, -.120, .30)), 'foreR': ('armR', (-.155, -.120, .30), (-.162, -.160, .085)), 'fistR': ('foreR', (-.162, -.160, .085), (-.160, -.168, .01)),
        'thighL': ('hips', (.110, .330, .49), (.105, .365, .27)), 'shinL': ('thighL', (.105, .365, .27), (.080, .390, .085)), 'footL': ('shinL', (.080, .390, .085), (.078, .375, .01)),
        'thighR': ('hips', (-.115, .300, .49), (-.120, .275, .27)), 'shinR': ('thighR', (-.120, .275, .27), (-.118, .260, .085)), 'footR': ('shinR', (-.118, .260, .085), (-.118, .250, .01)),
    }
    p, f, uv, _, pictures, _ = load('circuselephant', yaw=np.radians(-5)); p, f, uv = fewer(p, f, uv, 64000); p[:, 1] -= BACK; BONES = {b: (up, (a[0], a[1] - BACK, a[2]), (e[0], e[1] - BACK, e[2])) for b, (up, a, e) in BONES.items()}
    names = list(BONES); w = smoother(p, f)(heat(p, f, BONES, ('jaw',)), 4); give = giver(w, names); x, y, z = p[:, 0], p[:, 1] + BACK, p[:, 2]; wide = np.abs(x)
    # Tusks, brow, headpiece and plume are as hard as the skull. So is the seat on its back.
    give('head', step(.043, .055, wide) * step(-.255, -.275, y) * step(.30, .32, z + (wide > .05) * 1.)); give('head', step(.105, .085, wide) * step(-.185, -.215, y) * step(.60, .64, z)); give('head', step(.84, .85, z) * (y < 0))
    give('spine', step(.750, .765, z) * step(.0, .02, y) * step(.22, .20, y))
    give('jaw', step(.560, .535, z) * step(-.205, -.222, y) * step(-.285, -.272, y) * step(.11, .09, wide) * step(.43, .44, z)); w = four(w)
    level, turns = lambda a: turn((1, 0, 0), a), {}
    for upper, foot, to in (('armL', 'fistL', -.10), ('armR', 'fistR', -.10), ('thighL', 'footL', .32), ('thighR', 'footR', .32)):
        hip, sole = np.array(BONES[upper][1]), np.array(BONES[foot][1]); long = hip[2] - sole[2]; a = np.arctan2(to - BACK - hip[1], long) - np.arctan2(sole[1] - hip[1], long); turns[upper] = level(a); turns[foot] = level(-a); told(upper, 'turned', round(float(np.degrees(a)), 1))
    back = {b: np.array(e) for b, (_, _, e) in BONES.items()}; p, joints = posed(p, w, BONES, turns)
    for b in ('armL', 'foreL', 'fistL', 'armR', 'foreR', 'fistR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR'): back[b] = joints[b] + (np.array(BONES[b][2]) - np.array(BONES[b][1]))
    write('elephant', p, f, uv, w, joints, BONES, pictures, BEAST, BRIGHT, more=lambda game: {'own': True, 'eyes': [game(np.array(e) - (0, BACK, 0)).round(4).tolist() for e in EYES]}, tips=back)


if __name__ == '__main__':
    asked = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    for job in (man, hat, elephant):
        if not asked or job.__name__ in asked: job()
