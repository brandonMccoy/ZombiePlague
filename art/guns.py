"""Models the shotgun, SMG, rifle, minigun and flamethrower, and exports src/assets/models/gun-<name>/: the shape, its colours and its relief.

    blender --background --python art/guns.py -- shotgun [picture folder/] [size of the sheet] [clay] [views]

After a Remington 870, an MP5, a SCAR 20S in flat dark earth, an M134 with one handle behind and one on top, and the gas torch in the
picture Brandon chose, with a red bottle. Makers' names are left out on purpose. Points are those of a side view with the muzzle to the
right, which shows the right flank, and S() turns them into millimetres. See art/gunsmith.py. `origin` is the point that lies in the hand
and `size` how much larger than life it is, as the player's hands are. src/assets/guns.ts needs the numbers this prints.
"""
import math, os, sys
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
from gunsmith import *

BORE = ('plain', (.006, .006, .006), .8, 0)


def ribs(t, pitch, soft=.25):
    """Grooves across t, 0 on the crest and 1 in the groove."""
    w = np.abs((t / pitch) % 1 * 2 - 1)
    return ramp(1 - soft * 2, 1, w)


class Gun:
    axis, words, size = 0, [], 1.15
    def carved(self, p, n, is_): return np.zeros(p.shape[:-1], np.float32), np.ones(p.shape[:-1], np.float32)
    def aged(self, c, r, m, p, n, is_, mid, big): pass


def round_slot(x0, x1, y0, y1):
    """A slot with rounded ends, as an outline of the drawing."""
    r = abs(y1 - y0) / 2
    mid = (y0 + y1) / 2
    return [(x0 + r - math.cos(a) * r, mid - math.sin(a) * r) for a in np.linspace(-math.pi / 2, math.pi / 2, 7)] + [(x1 - r + math.cos(a) * r, mid + math.sin(a) * r) for a in np.linspace(-math.pi / 2, math.pi / 2, 7)]


def trigger(x, y, tall, look='steel', wide=3.4):
    """A curved trigger that hangs from (x, y) of the drawing."""
    t = tall
    return side([(x, y), (x + t * .32, y), (x + t * .30, y + t * .3, 's'), (x + t * .36, y + t * .62, 's'), (x + t * .56, y + t * .96, 's'), (x + t * .46, y + t, 's'), (x + t * .2, y + t * .78, 's'), (x + t * .05, y + t * .4, 's')], -wide, wide, look, 1, 3)


# ---------------------------------------------------------------- Remington 870

class Shotgun(Gun):
    S = staticmethod(lambda x, y: (x - 533, 289 - y))
    origin, muzzle, size = (497, 332), (651, 0), 1.06
    looks = {'steel': ('steel', (.040, .041, .044), .46, .3), 'barrel': ('steel', (.034, .035, .038), .38, .4), 'wood': ('wood', (.125, .047, .018), .42, 0), 'rubber': ('rubber', (.016, .016, .016), .78, 0),
             'bolt': ('steel', (.42, .41, .40), .28, 1), 'control': ('alloy', (.030, .031, .033), .5, 0), 'brass': ('steel', (.62, .42, .16), .3, 1), 'red': ('plain', (.5, .012, .008), .45, 0), 'bore': BORE}
    words = [('MOD. 870  12 GA  FOR 2 3/4 IN. SHELLS', 3.4, 118, 1, 1, ('barrel',), None), ('870 POLICE', 5, 60, -14, 1, ('steel',), None), ('R 416 870 M', 4, 60, -23, 1, ('steel',), None)]

    def parts(self):
        tube = Y(322)
        receiver = loft([(533, 303, 335, 13.6, 3), (537, 296, 336, 14.6, 3.2), (545, 288, 336, 15.4, 3.6), (556, 281, 336, 16, 4), (572, 276, 336, 16.3, 4.4), (592, 274, 336, 16.5, 4.6), (726, 274, 336, 16.5, 4.6), (727.5, 275.5, 334.5, 15, 4.6)], 'steel', 56)
        carve(receiver, [side(round_slot(637, 713, 279.5, 303.5), -30, -8.5, 'steel'), box(-10.5, 10.5, Y(350), Y(329), Z(640), Z(716), 'steel'), lathe([(Z(719), 13.6), (Z(740), 13.6)], 0, 'steel'), lathe([(Z(719), 12.6), (Z(740), 12.6)], tube, 'steel')])
        action = [side(round_slot(639, 711, 281, 302), -8, -12.2, 'bolt', .8, 2, only=-12.2), side([(690, 288), (711, 288), (711, 293), (690, 293)], -11, -13, 'control', .3, 1)]
        made = [receiver, side([(642, 330), (714, 328), (714, 332), (642, 334)], -9.5, 9.5, 'bolt', .5, 1)]
        # Barrel with a bead on a small ramp, the magazine under it, and the clamp that ties both.
        end = Z(1184)
        barrel = lathe([(Z(722), 13.4), (Z(748), 13.4), (Z(752), 12.9), (Z(860), 11.7), (Z(1000), 11), (end - 1, 10.7), (end, 10)], 0, 'barrel', 48)
        carve(barrel, [lathe([(end - 90, 9.2), (end - 1, 9.2), (end + 1, 9.9)], 0, 'bore', 36)])
        made += [barrel, side([(1150, 279), (1158, 275.5), (1176, 275.5), (1179, 279)], -2.6, 2.6, 'barrel', .5, 2), turned([(0, .8), (1, 1.7), (2.2, 2), (3.4, 1.7), (4.2, .7)], (0, 13, Z(1172)), (0, 14, Z(1172)), 'brass', 18)]
        made += [lathe([(Z(722), 11.9), (Z(1016), 11.9)], tube, 'barrel', 40), lathe([(Z(1008), 13), (Z(1010), 14), (Z(1040), 14), (Z(1042), 13), (Z(1044), 12.4), (Z(1166), 12.4), (Z(1167), 13.6), (Z(1178), 13.6), (Z(1181), 11.5), (Z(1182), 6)], tube, 'barrel', 40)]
        made += [lathe([(Z(1100), 14.2), (Z(1101), 14.8), (Z(1113), 14.8), (Z(1114), 14.2)], 0, 'control', 40), lathe([(Z(1100), 15), (Z(1101), 15.6), (Z(1113), 15.6), (Z(1114), 15)], tube, 'control', 40), boxed(-6, 6, tube, 0, Z(1100.5), Z(1113.5), 'control', 1), socket(1107, 305.5, 4, -9, 'bolt'), socket(1107, 305.5, 4, 9, 'bolt')]
        # The pump: ribbed wood round the tube, with a trough for the barrel, and the bars that work the bolt.
        pump = loft([(785, 303, 341, 17.5, 3), (788, 298, 345, 20.4, 2.9), (798, 296.5, 346, 21.2, 2.9), (900, 296, 346, 21.4, 2.9), (976, 296.5, 345.5, 21, 2.9), (985, 299, 343.5, 19.6, 2.8), (988, 304, 339, 16.5, 2.8)], 'wood', 56)
        carve(pump, [lathe([(Z(778), 13.6), (Z(1000), 13.6)], 0, 'wood', 40)])
        action += [pump, lathe([(Z(779), 14), (Z(786), 14)], tube, 'control', 36), *both(lambda m: boxed(m * 13.2, m * 15.2, Y(327), Y(317), Z(724), Z(790), 'bolt', .4, 1))]
        # Trigger plate and guard.
        guard = side([(538, 333), (646, 333), (640, 339, 's'), (622, 345, 's'), (606, 355, 's'), (590, 363.5, 's'), (566, 366, 's'), (549, 361, 's'), (540, 349, 's'), (536, 340)], -6.2, 6.2, 'control', 1.6, 3)
        carve(guard, [side([(553, 339), (585, 339, 's'), (592, 345, 's'), (586, 355, 's'), (568, 360.5, 's'), (555, 357, 's'), (548, 348, 's')], -20, 20, 'control')])
        made += [guard, trigger(562, 335, 22, 'bolt', 3), turned([(-9, 2.6), (-8.6, 3), (8.6, 3), (9, 2.6)], (0, Y(342), Z(543)), (1, Y(342), Z(543)), 'bolt', 20), turned([(-7.4, 3.1), (-6.6, 3.1)], (0, Y(342), Z(543)), (1, Y(342), Z(543)), 'red', 20)]
        for x, y in ((549, 321), (600, 320)): made += both(lambda m: pin(x, y, 2.4, m * 16.9, 'control'))
        # Walnut stock and a rubber pad.
        stock = loft([(534.5, 299, 336, 14.2, 2.6), (524, 299, 339, 15.2, 2.5), (510, 302, 346, 15.8, 2.35), (497, 305.5, 355, 16, 2.3), (485, 309, 366, 16, 2.3), (474, 312, 379, 16.2, 2.3), (465, 314.5, 389, 16.6, 2.3), (457, 316, 393, 17, 2.35), (446, 317.5, 390.5, 17.4, 2.35), (431.7, 319, 385, 17.9, 2.35), (415.5, 320.5, 384.5, 18.4, 2.35),
                      (386.8, 323, 397, 19.2, 2.35), (342, 327.5, 418.5, 20.2, 2.35), (297.1, 332.5, 440, 20.8, 2.35), (251.4, 338, 461.5, 21, 2.4, 6)], 'wood', 56)
        pad = loft([(251.6, 337.6, 461.9, 21.3, 2.4, 6), (249.6, 337.6, 461.9, 21.3, 2.4, 6)], 'bolt', 56)
        butt = loft([(249.6, 337.6, 461.9, 21.3, 2.4, 6), (236.2, 339, 462.6, 21.2, 2.4, 4), (231.7, 340.5, 462, 20.4, 2.4, 3), (229, 345, 458, 17.5, 2.4, 2)], 'rubber', 56)
        made += [stock, pad, butt, turned([(0, 3.4), (4, 3.4), (5, 2.4), (8, 2.4)], (0, Y(439.5), Z(298)), (0, Y(441), Z(298) - .5), 'control', 18), side([(292, 446), (304, 443), (306, 452, 's'), (300, 456, 's'), (294, 454, 's')], -2, 2, 'control', .6, 2)]
        return {'gun': made, 'action': action}

    def carved(self, p, n, is_):
        h, shade = super().carved(p, n, is_)
        flank = is_('wood') & (p[..., 2] > Z(804)) & (p[..., 2] < Z(976)) & (p[..., 1] < Y(311)) & (p[..., 1] > Y(344))
        g = ribs(p[..., 1], 3.4, .35) * flank
        # A grip of small diamonds on the wrist.
        a, b, pitch = p[..., 2] * .45 + p[..., 1] * .9, p[..., 2] * .45 - p[..., 1] * .9, 1.9
        field = is_('wood') & (np.abs(n[..., 0]) > .5) & (p[..., 2] > Z(462)) & (p[..., 2] < Z(512)) & (p[..., 1] < Y(322) + (p[..., 2] - Z(487)) * .28) & (p[..., 1] > Y(352) + (p[..., 2] - Z(487)) * 1.0)
        cut = np.maximum(ribs(a, pitch, .5), ribs(b, pitch, .5)) * field
        pad = ribs(p[..., 1], 6, .3) * (is_('rubber') & (np.abs(n[..., 0]) > .5) & (p[..., 2] < Z(248)) & (p[..., 2] > Z(234)))
        knurl = np.maximum(ribs(np.arctan2(p[..., 0], p[..., 1] - Y(322)) * 14, 2.4, .4), 0) * (is_('barrel') & (p[..., 2] > Z(1018)) & (p[..., 2] < Z(1038)))
        return h - g * .9 - cut * .4 - pad * .9 - knurl * .4, shade - g * .5 - cut * .4 - pad * .4 - knurl * .3


# ---------------------------------------------------------------- MP5

class Smg(Gun):
    S = staticmethod(lambda x, y: ((x - 560) * .762, (262 - y) * .762))
    origin, muzzle, size = (580, 392), ((1101 - 560) * .762, -6.9), 1.1
    looks = {'steel': ('steel', (.030, .031, .034), .42, .25), 'polymer': ('polymer', (.017, .018, .019), .55, 0), 'stipple': ('polymer', (.015, .016, .017), .62, 0), 'control': ('steel', (.024, .024, .026), .4, .2), 'bolt': ('steel', (.40, .39, .38), .3, 1),
             'mag': ('steel', (.026, .027, .029), .36, .3), 'rubber': ('rubber', (.014, .014, .014), .75, 0), 'red': ('plain', (.55, .014, .01), .5, 0), 'white': ('plain', (.62, .62, .56), .55, 0), 'bore': BORE}
    words = [('KAL. 9 mm x 19', 3.4, 60, 21.6, 1, ('steel',), None), ('62-A 87034', 3.4, 128, -16, 1, ('steel', 'control'), None)]

    def parts(self):
        # The pressed steel receiver: a round top, a waist and a ribbed channel.
        half = [(0, 33.4), (5.5, 32.6), (9.6, 30), (12.2, 26), (12.6, 22), (11.4, 18.8), (11.4, 14.4), (14.6, 11), (15.6, 7), (15.6, 3.6), (13.6, 1.8), (13.6, -2.8), (15.6, -4.6), (15.6, -17), (14.6, -19)]
        shell = front(half + [(-x, y) for x, y in half[:0:-1]], Z(533), Z(836), 'steel')
        carve(shell, [side(round_slot(704, 762, 229, 254), -30, -7.5, 'steel')])
        made, action = [shell], [side(round_slot(706, 760, 231, 252), -7, -9.4, 'bolt', .6, 2, only=-9.4)]
        made += [side([(758, 246, 's'), (766, 240, 's'), (834, 240), (834, 288), (766, 288, 's'), (758, 280, 's')], -17.4, 17.4, 'steel', 1.6, 3), boxed(-6, 6, 31, 35, Z(673), Z(700), 'steel', 1), boxed(-6, 6, 31, 35, Z(778), Z(806), 'steel', 1)]
        made += [pin(783, 266, 3.6, m * 18.2, 'control') for m in (1, -1)] + [pin(826, 282, 2.6, m * 17.5, 'bore', dome=0) for m in (1, -1)]
        # The tube the handle to load it slides in, with the handle to the left.
        tube = Y(228.5)
        made += [lathe([(Z(800), 8), (Z(1016), 8), (Z(1019), 7), (Z(1021), 4)], tube, 'steel', 32), turned([(0, 4), (7, 4), (9, 3.4), (20, 3.4), (22, 5), (33, 6), (36, 5), (37, 3)], (5, tube + 1, Z(921)), (15, tube + 8, Z(921) + 2), 'control', 20)]
        made += [boxed(5, 9.5, tube - 1, tube + 5, Z(862), Z(990), 'bore', .5, 1)]
        # Handguard, its cap, and the barrel with three lugs.
        made += [loft([(836, 244, 288, 17, 3), (839, 240, 291, 20.6, 3), (848, 239.5, 292, 22, 3), (930, 239.5, 292.5, 22, 3), (1012, 240, 292, 21.4, 3), (1026, 241, 291, 20.4, 3), (1029, 244, 289, 18, 3)], 'stipple', 48),
                 loft([(1028, 244, 288, 16, 2.6), (1031, 241, 290, 18, 2.6), (1044, 243, 289, 17.4, 2.6), (1052, 248, 286, 14.6, 2.5), (1055, 254, 281, 10, 2.4)], 'control', 40)]
        made += [socket(1021, 251, 3.4, m * 21.6, 'control') for m in (1, -1)]
        end, low = Z(1101), Y(271)
        barrel = lathe([(Z(1040), 8.6), (Z(1057), 8.6), (Z(1058), 6.6), (end - 1, 6.6), (end, 5.8)], low, 'steel', 32)
        carve(barrel, [lathe([(end - 40, 4.5), (end - .8, 4.5), (end + .5, 5.4)], low, 'bore', 28)])
        made.append(barrel)
        for i in range(3):
            made.append(moved(boxed(-3, 3, 5.5, 9, Z(1064), Z(1074), 'steel', .8), Matrix.Translation((0, low, 0)) @ Matrix.Rotation(math.tau * i / 3, 4, 'Z')))
        # Front sight in its ring, and the drum behind.
        top = Y(196)
        ring = lathe([(Z(1029), 9), (Z(1030), 10), (Z(1043), 10), (Z(1044), 9)], top, 'control', 36)
        carve(ring, [lathe([(Z(1020), 7.6), (Z(1050), 7.6)], top, 'control', 32)])
        made += [side([(1006, 238), (1052, 246), (1050, 230), (1046, 207), (1027, 207), (1022, 221), (1008, 225)], -7.4, 7.4, 'control', 1.2, 2), ring, boxed(-1, 1, Y(208), Y(197), Z(1034), Z(1039), 'control', .3, 1)]
        made += [side([(552, 219), (555, 210), (596, 208), (600, 219)], -8.6, 8.6, 'control', 1, 2)]
        drum = turned([(-2, 9), (-1, 10.4), (12, 10.4), (13.4, 9)], (0, Y(209), Z(576)), (0, Y(209) + 10, Z(576) + 3), 'control', 32)
        carve(drum, [turned([(-20, 1.4 + i * .5), (30, 1.4 + i * .5)], (0, Y(209) + 9.5, Z(576) + 2.6), (math.cos(math.radians(90 * i)), Y(209) + 9.5 + math.sin(0), Z(576) + 2.6 + math.sin(math.radians(90 * i))), 'bore', 14) for i in range(2)])
        made += [drum, *both(lambda m: boxed(m * 9, m * 11, Y(212), Y(198), Z(566), Z(588), 'control', .7))]
        # Lower half: housing, grip and guard.
        made.append(side([(530, 288), (742, 288), (742, 353), (700, 354), (566, 354), (560, 338, 's'), (548, 325, 's'), (528, 320)], -15, 15, 'polymer', 2.6, 3))
        made.append(handle([(560, 334, 646, 340, 14.6, 3), (560, 356, 634, 362, 15.8, 2.6), (549, 381, 616, 396, 16.4, 2.4), (535, 404, 604, 424, 16.8, 2.35), (521, 427, 592, 452, 17.2, 2.35), (512, 442, 582, 472, 17.8, 2.4), (509, 448, 578, 482, 17.6, 2.6), (511, 451, 575, 483, 15.5, 2.6)], 'polymer', 44))
        made.append(side([(608, 376), (616, 395, 's'), (634, 405, 's'), (690, 407, 's'), (699, 399), (710, 350), (701, 350), (692, 394), (687, 399.5), (638, 398, 's'), (625, 390, 's'), (619, 372)], -5.6, 5.6, 'polymer', 1.5, 3))
        made.append(trigger(645, 352, 44, 'control', 3))
        for m in (1, -1):
            made += [pin(625, 315, 8.4, m * 16.2, 'control', n=32), side([(604, 291, 's'), (611, 290, 's'), (633, 309, 's'), (634, 320, 's'), (625, 324, 's'), (616, 318, 's'), (606, 300, 's')], m * 15, m * 19, 'control', 1.2, 3, only=m * 19)]
            made += [pin(x, y, 1.7, m * 15.25, look, dome=0, n=14) for x, y, look in ((636, 340, 'white'), (650, 326, 'red'), (654, 312, 'red'), (659, 312, 'red'), (664, 312, 'red'))]
            made += [socket(516, 301, 4.6, m * 18, 'bolt'), socket(729, 319, 4.6, m * 16.4, 'bolt'), socket(729, 343, 3.8, m * 16.4, 'bolt')]
        # Stock: a cap behind the receiver, two rods, and the butt they carry.
        made += [side([(470, 256), (478, 240, 's'), (489, 219, 's'), (498, 215, 's'), (537, 215), (537, 287), (470, 287)], -17, 17, 'polymer', 2.6, 3), side([(463, 285), (528, 285), (526, 316), (500, 320), (484, 322), (470, 319), (464, 308)], -17, 17, 'control', 1.6, 2), side([(438, 254), (472, 252), (472, 290), (446, 290), (438, 280)], -16.4, 16.4, 'control', 2, 2)]
        made += both(lambda m: boxed(m * 9.4, m * 14.6, Y(285), Y(263), Z(226), Z(530), 'steel', 1.6, 3))
        made += [handle([(203, 238, 236, 240.5, 13, 3), (198, 241, 243, 245, 17, 3.2), (195, 247, 248, 252, 18.5, 3.4), (194, 262, 250, 266, 18.8, 3.4), (195, 280, 248, 284, 18.8, 3.4), (195, 296, 240, 300, 18.6, 3.2), (193, 318, 230, 322, 18.4, 3), (189, 350, 222, 354, 18.2, 3), (186, 376, 215, 380, 17.6, 3), (187, 388, 210, 391, 15.6, 2.8), (191, 393, 204, 395, 11, 2.6)], 'rubber', 40)]
        # Magazine well, the curved magazine, and the paddle that lets it go.
        made += [side([(738, 286), (794, 288), (791, 332), (748, 350), (744, 344)], -15.4, 15.4, 'steel', 1.8, 3)]
        well = made[-1]
        carve(well, [side([(752, 300, 's'), (780, 299, 's'), (781, 316, 's'), (776, 326, 's'), (760, 331, 's'), (754, 322, 's')], m * 14.4, m * 20, 'steel') for m in (1, -1)])
        mag = [(746, 340), (752, 370, 's'), (763, 420, 's'), (779, 470, 's'), (799, 516, 's'), (817, 545), (853, 527), (835, 488, 's'), (820, 446, 's'), (807, 396, 's'), (798, 350, 's'), (795, 330)]
        body = side(mag, -11.6, 11.6, 'mag', 1.8, 3)
        groove = [(764, 352), (775, 404, 's'), (791, 456, 's'), (812, 504, 's'), (824, 528), (830, 525), (819, 500, 's'), (799, 454, 's'), (783, 403, 's'), (772, 350)]
        carve(body, [side(groove, m * 10.4, m * 20, 'mag') for m in (1, -1)])
        made += [body, side([(814, 541), (820, 551), (859, 531), (854, 521)], -12.8, 12.8, 'mag', 1, 2), side([(722, 350), (738, 350), (735, 366, 's'), (731, 376, 's'), (725, 374, 's'), (727, 362, 's')], -7, 7, 'control', 1, 2)]
        return {'gun': made, 'action': action}

    def carved(self, p, n, is_):
        h, shade = super().carved(p, n, is_)
        dots = lumps(p, 1.7)
        rough = is_('stipple') & (p[..., 2] > Z(850)) & (p[..., 2] < Z(1010)) & (np.abs(p[..., 1] - Y(266)) > 3.2) & (np.abs(p[..., 1] - Y(266)) < 17)
        grip = is_('polymer') & (np.abs(n[..., 0]) > .55) & (p[..., 1] < Y(368)) & (p[..., 1] > Y(462)) & (np.abs(p[..., 2] - (Z(588) + (p[..., 1] - Y(380)) * .58)) < 18)
        bumps = ramp(.42, .62, dots)
        saw = ribs(p[..., 1], 4.4, .4) * (is_('rubber') & (n[..., 2] < -.5))
        return h + bumps * (rough * .42 + grip * .30) - saw * .8, shade - .3 * (1 - bumps) * (rough + grip * .7) - saw * .4


# ---------------------------------------------------------------- SCAR 20S

class Rifle(Gun):
    S = staticmethod(lambda x, y: ((x - 400) * .83, (168 - y) * .83))
    origin, muzzle, size = (402, 285), ((1275 - 400) * .83, 0), 1.06
    looks = {'metal': ('alloy', (.180, .122, .068), .50, .15), 'fde': ('polymer', (.195, .140, .082), .60, 0), 'black': ('alloy', (.022, .023, .024), .52, 0), 'polymer': ('polymer', (.017, .017, .018), .58, 0), 'barrel': ('steel', (.024, .025, .027), .44, .3),
             'bolt': ('steel', (.40, .39, .38), .28, 1), 'rubber': ('rubber', (.015, .015, .015), .78, 0), 'glass': ('plain', (.010, .022, .045), .08, .55), 'white': ('plain', (.62, .62, .56), .55, 0), 'bore': BORE}
    words = [('MK 20S  CAL. 7.62x51', 4.2, 70, 21, 1, ('metal',), None), ('HC 20417', 3.6, 152, -13, 1, ('fde',), None), ('SAFE', 2.6, 6, -32, 1, ('fde',), (.6, .6, .55)), ('FIRE', 2.6, 41, -24, 1, ('fde',), (.5, .02, .015))]

    def parts(self):
        a, b = Z(328), Z(1046)
        half = [(0, 46.5), (8.6, 46.5), (8.6, 43.5), (13.5, 42), (18.2, 36.5), (18.8, 34), (18.8, -7), (17.6, -8.6)]
        upper = front(half + [(-x, y) for x, y in half[:0:-1]], a, b, 'metal')
        cuts = [box(-40, 40, Y(145), Y(127), Z(914), Z(985), 'metal'), side(round_slot(500, 628, 151, 168), -40, -12, 'metal')]
        # The long track of the handle that loads it, and a line below the rail.
        for m in (1, -1):
            cuts += [side(round_slot(500, 716, 128, 135), m * 14.5, m * 40, 'bore'), side([(334, 121.6), (1044, 121.6), (1044, 123.4), (334, 123.4)], m * 17.9, m * 40, 'metal'), side([(742, 128), (900, 128), (900, 143), (742, 143)], m * 17.8, m * 40, 'metal')]
        carve(upper, cuts)
        made, action = [upper, rail(a, b, 53, 'metal', base=8)], [side(round_slot(502, 626, 152.6, 166.4), -11, -15, 'bolt', .7, 2, only=-15), side([(560, 153), (574, 153), (574, 166), (560, 166)], -14, -15.6, 'barrel', .3, 1)]
        for m in (1, -1):
            plate = side(round_slot(626, 724, 150, 169), m * 17, m * 20.6, 'polymer', .8, 2, only=m * 20.6)
            made.append(carve(plate, [disc(644 + i * 20, 159.5, 3.3, m * 18.4, m * 30, 'bore', n=20) for i in range(4)]))
            # Rails on the flanks, bolted on.
            made.append(moved(rail(Z(790), Z(1042), 25, 'black', wide=9.4, base=7), Matrix.Translation((0, 4, 0)) @ Matrix.Rotation(-m * math.pi / 2, 4, 'Z')))
            made += [socket(x, 163, 3.6, m * 25.6, 'bolt') for x in (806, 916, 1026)]
            made += [socket(x, 118, 2.8, m * 17.6, 'black') for x in (350, 1030)]
        made += [front([(-13, -7), (13, -7), (13, -15), (10.6, -18), (-10.6, -18), (-13, -15)], Z(646), b, 'black'), rail(Z(650), b, -25, 'black', flip=-1, base=8)]
        action.append(turned([(0, 3), (12, 3), (13, 5), (28, 5.8), (31, 4.6), (32, 3)], (14, Y(131.5), Z(706)), (24, Y(131.5) + 1, Z(706)), 'polymer', 20))
        # Barrel, gas block and brake.
        end = Z(1275)
        barrel = lathe([(Z(1000), 10.4), (Z(1100), 10.2), (Z(1104), 9.4), (Z(1152), 9.2), (Z(1154), 12), (Z(1157), 12.6), (Z(1174), 12.6), (Z(1177), 11.6), (Z(1178), 8.6), (Z(1196), 8.4), (Z(1197), 10.4), (Z(1205), 10.4), (Z(1207), 9.6), (Z(1212), 11), (end - 1.5, 11), (end, 10)], 0, 'barrel', 48)
        slots = [box(-30, 30, -4.2, 4.2, Z(1222 + i * 17), Z(1230 + i * 17), 'bore') for i in range(3)]
        carve(barrel, [lathe([(Z(1216), 7), (end - 6, 7), (end - 5, 5), (end + 1, 5.4)], 0, 'bore', 32), *slots])
        made += [barrel, boxed(-6, 6, 8, 19, Z(1156), Z(1175), 'barrel', 1.4)]
        # Lower half.
        lower = side([(342, 177), (644, 177), (644, 192), (637, 201), (624, 206), (621, 252), (521, 267), (512, 270), (440, 270), (434, 262), (434, 238), (384, 234), (368, 220, 's'), (346, 214)], -16.4, 16.4, 'fde', 2.4, 3)
        carve(lower, [side([(446, 234), (506, 234), (508, 262), (504, 265), (449, 265), (444, 260)], -40, 40, 'fde'), *(side([(478, 194), (522, 194), (522, 226), (478, 226)], m * 15.2, m * 40, 'fde') for m in (1, -1))])
        made += [lower, trigger(462, 230, 34, 'bolt', 3)]
        for m in (1, -1):
            made += [pin(430, 201, 8, m * 17.6, 'polymer', n=32), side([(424, 194, 's'), (434, 193, 's'), (441, 201, 's'), (436, 209, 's'), (412, 213, 's'), (406, 207, 's')], m * 16.5, m * 20.8, 'polymer', 1.2, 3, only=m * 20.8), pin(505, 209, 7.4, m * 18.4, 'polymer', n=28, dome=.9), pin(505, 209, 4.6, m * 19, 'polymer', n=24)]
            made += [pin(x, y, 2.8, m * 16.9, 'polymer') for x, y in ((362, 193), (560, 190), (628, 188))]
        made.append(handle([(384, 224, 436, 240, 13.8, 2.8), (379, 246, 438, 268, 14.6, 2.6), (369, 274, 425, 292, 15, 2.4), (357, 304, 415, 322, 15, 2.4), (346, 332, 406, 351, 15.6, 2.4), (343, 341, 404, 362, 15.8, 2.6), (346, 345, 401, 363, 14, 2.6)], 'polymer', 40))
        mag = side([(523, 250), (521, 351), (525, 355), (617, 341), (619, 337), (617, 240)], -12.6, 12.6, 'fde', 2, 3)
        carve(mag, [side([(x, 274), (x + 7, 273), (x + 7, 338 - i * 3), (x, 339 - i * 3)], m * 11.4, m * 30, 'fde') for m in (1, -1) for i, x in enumerate((538, 562, 586))])
        made += [mag, side([(519, 347), (520, 357), (620, 343), (620, 334)], -14, 14, 'polymer', 1.2, 2)]
        # The stock for long shots: a hinge block, the beam, a cheek rest on two posts, and a butt that slides.
        made.append(side([(316, 112), (331, 109), (331, 213), (316, 211)], -17.8, 17.8, 'metal', 1.6, 2))
        body = side([(318, 116), (318, 210), (250, 214), (150, 214), (116, 218, 's'), (100, 236, 's'), (78, 276, 's'), (62, 304, 's'), (44, 314), (44, 152), (236, 146), (252, 124), (270, 118)], -16.4, 16.4, 'fde', 3.2, 4)
        cuts = [side([(124, 172), (238, 172), (244, 178), (244, 192), (238, 198), (134, 198), (124, 190)], m * 14.2, m * 40, 'fde') for m in (1, -1)]
        cuts += [side([(262, 132), (306, 128), (306, 134), (262, 138)], m * 15, m * 40, 'fde') for m in (1, -1)]
        made += [carve(body, cuts), *(turned([(0, 5), (34, 5)], (0, Y(160), Z(x)), (0, Y(130), Z(x)), 'black', 20) for x in (96, 204))]
        made += [loft([(72, 120, 139, 11, 2.8), (76, 114.5, 141, 15, 2.7), (90, 112, 141.5, 16.6, 2.7), (210, 111, 141.5, 16.6, 2.7), (228, 113, 141, 15.4, 2.7), (233, 119, 139, 11.5, 2.8)], 'fde', 40)]
        made += both(lambda m: turned([(0, 9.4), (4, 9.4), (5, 8.4)], (m * 15.6, Y(164), Z(150)), (m * 30, Y(164), Z(150)), 'polymer', 28)) + both(lambda m: turned([(0, 9.4), (4, 9.4), (5, 8.4)], (m * 15.6, Y(246), Z(68)), (m * 30, Y(246), Z(68)), 'polymer', 28))
        made += [turned([(0, 5), (24, 5)], (0, Y(y), Z(24)), (0, Y(y), Z(60)), 'black', 18) for y in (176, 276)]
        made += [side([(26, 148), (37, 146), (37, 318), (26, 318)], -17, 17, 'fde', 1.6, 2), side([(8, 146, 's'), (14, 141, 's'), (28, 143), (28, 322), (14, 322, 's'), (6, 314, 's'), (3, 280, 's'), (6, 220, 's'), (5, 180, 's')], -17.6, 17.6, 'rubber', 2.6, 3)]
        # The scope on its mount.
        up = Y(57)
        made += [lathe([(Z(393), 21.4), (Z(395), 22.4), (Z(441), 22.4), (Z(446), 21), (Z(452), 20.4), (Z(488), 20.4), (Z(494), 18), (Z(505), 15.2), (Z(690), 15.2), (Z(706), 17), (Z(742), 27.4), (Z(750), 28.8), (Z(856), 28.8), (Z(858), 28)], up, 'black', 48)]
        carve(made[-1], [lathe([(Z(380), 18.6), (Z(399), 18.6)], up, 'bore', 36), lathe([(Z(846), 26), (Z(870), 26)], up, 'bore', 40)])
        made += [lathe([(Z(398), 18.8), (Z(400), 18.8)], up, 'glass', 32), lathe([(Z(843), 26.2), (Z(847.5), 26.2)], up, 'glass', 36)]
        cap = lambda way, far, r: turned([(0, r + 1.6), (far - 13, r + 1.6), (far - 12, r), (far - 1, r), (far, r - 1)], (0, up, Z(597)), (way[0], up + way[1], Z(597)), 'black', 36)
        made += [cap((0, 1), 39, 13), cap((-1, 0), 34, 13), cap((1, 0), 34, 13), boxed(-17, 17, up - 17, up + 17, Z(576), Z(618), 'black', 5, 3)]
        for x in (530, 640):
            made += [lathe([(Z(x), 18), (Z(x + 1), 19), (Z(x + 21), 19), (Z(x + 22), 18)], up, 'black', 40), boxed(-9, 9, 54, up - 10, Z(x), Z(x + 22), 'black', 1.4), *both(lambda m: boxed(m * 15, m * 23, up - 4, up + 4, Z(x + 2), Z(x + 20), 'black', 1))]
            made += [socket(x + 11, 57, 2.6, m * 23.8, 'bolt') for m in (1, -1)]
        made += [side([(482, 105), (486, 98), (668, 98), (672, 105), (672, 112), (482, 112)], -12.4, 12.4, 'black', 1.6, 2)]
        return {'gun': made, 'action': action}

    def carved(self, p, n, is_):
        h, shade = super().carved(p, n, is_)
        up = Y(57)
        rough = is_('polymer') & (p[..., 1] < Y(262)) & (p[..., 1] > Y(338)) & (p[..., 2] < Z(440))
        bumps = ramp(.42, .62, lumps(p, 1.7))
        fins = ribs(p[..., 1], 5.4, .3) * (is_('rubber') & (n[..., 2] < -.3))
        round_ = np.arctan2(p[..., 0], p[..., 1] - up)
        knurl = ribs(round_ * 22, 3.2, .4) * (is_('black') & (p[..., 1] > up - 24) & (((p[..., 2] > Z(456)) & (p[..., 2] < Z(484))) | ((p[..., 2] > Z(402)) & (p[..., 2] < Z(412)))) & (np.abs(n[..., 2]) < .4))
        caps = np.hypot(p[..., 0], p[..., 2] - Z(597))
        knob = ribs(np.arctan2(p[..., 0], p[..., 2] - Z(597)) * 13, 2.6, .4) * (is_('black') & (p[..., 1] > up + 28) & (caps < 14) & (np.abs(n[..., 1]) < .4))
        wheel = ribs(np.arctan2(p[..., 1] - Y(164), p[..., 2] - Z(150)) * 9.4, 2.8, .4) * (is_('polymer') & (np.abs(p[..., 0]) > 15) & (np.abs(n[..., 0]) < .4) & (p[..., 2] < Z(180)) & (p[..., 1] > Y(190)))
        wrap = (rough * .34) * bumps
        return h + wrap - fins * 1. - (knurl + knob + wheel) * .5, shade - .3 * (1 - bumps) * rough - fins * .4 - (knurl + knob + wheel) * .35


# ---------------------------------------------------------------- M134, carried by hand

class Minigun(Gun):
    """In millimetres from the handle behind: forward and up. The barrels turn about y = 20."""
    S = staticmethod(lambda x, y: (x, y))
    axis, origin, muzzle, size = 20, (0, 2), (764, 20), 1.15
    looks = {'steel': ('steel', (.036, .037, .040), .42, .3), 'alloy': ('alloy', (.026, .027, .029), .52, 0), 'barrel': ('steel', (.030, .031, .033), .36, .45), 'bolt': ('steel', (.40, .39, .38), .3, 1), 'grip': ('rubber', (.015, .015, .016), .7, 0),
             'olive': ('paint', (.052, .060, .028), .62, 0), 'brass': ('steel', (.60, .40, .15), .32, 1), 'cable': ('rubber', (.013, .013, .013), .6, 0), 'red': ('paint', (.42, .014, .010), .5, 0), 'bore': BORE}
    words = [('200 CARTRIDGES', 11, 232, -100, 1, ('olive',), (.55, .45, .10)), ('7.62 MM', 17, 212, -124, 1, ('olive',), (.55, .45, .10)), ('LINKED  M13', 9, 212, -140, 1, ('olive',), (.55, .45, .10)),
             ('7.62 MM', 17, 118, -148, -1, ('olive',), (.55, .45, .10)), ('LINKED  M13', 9, 118, -164, -1, ('olive',), (.55, .45, .10)), ('DANGER  KEEP CLEAR OF BARRELS', 4, 190, 70, -1, ('alloy',), (.55, .4, .05))]

    def parts(self):
        ax, made = 20, []
        # The rear handle: one upright grip in a frame, with the trigger in front of it and a guard over the switch.
        made.append(turned([(0, 13), (3, 15), (14, 15.8), (34, 16.6), (56, 16.8), (80, 16), (96, 15.4), (104, 15), (107, 13)], (0, -52, 0), (0, 55, 4), 'grip', 40))
        for lo, hi, x in ((50, 72, 3), (-72, -50, 0)):
            made.append(boxed(-17, 17, lo, hi, x - 20, 84, 'alloy', 4, 3))
            made += [socket(x, (lo + hi) / 2, 5.4, m * 17.8, 'bolt') for m in (1, -1)] + [socket(70, (lo + hi) / 2, 4, m * 17.8, 'bolt') for m in (1, -1)]
        made += [side([(26, 40), (38, 40), (36, 24, 's'), (31, 10, 's'), (32, -4, 's'), (38, -16, 's'), (33, -18, 's'), (25, -4, 's'), (25, 14, 's')], -4.4, 4.4, 'bolt', 1.4, 3), side([(18, 34), (62, 34), (62, 52), (18, 52)], -9, 9, 'alloy', 2, 2)]
        made += [turned([(0, 6), (3, 6), (4, 5)], (0, 72, 20), (0, 90, 20), 'red', 24), *both(lambda m: boxed(m * 8, m * 11, 70, 82, 8, 32, 'alloy', 1))]
        # Back plate and the drum the bolts run in.
        made += [boxed(-50, 50, -40, 74, 78, 92, 'alloy', 5, 3), lathe([(90, 48), (92, 52), (112, 52), (114, 48), (120, 48), (122, 54), (134, 54), (136, 49), (196, 49), (198, 56), (204, 58), (232, 58), (236, 56), (238, 50)], ax, 'alloy', 64)]
        for i in range(8):
            t = math.tau * (i + .5) / 8
            made.append(turned([(0, 4), (4, 4), (5, 3.2)], (math.cos(t) * 51, ax + math.sin(t) * 51, 236), (math.cos(t) * 51, ax + math.sin(t) * 51, 250), 'bolt', 6))
        for i in range(10):
            t = math.tau * (i + .25) / 10
            made.append(moved(boxed(-3, 3, 47, 52, 140, 192, 'alloy', 1), Matrix.Translation((0, ax, 0)) @ Matrix.Rotation(t, 4, 'Z')))
        made += [moved(boxed(-13, 13, 48, 53.5, 150, 182, 'bolt', 1), Matrix.Translation((0, ax, 0)) @ Matrix.Rotation(-1.25, 4, 'Z'))]
        # The motor above on the right, with its gearbox and lead.
        mx, my = -44, 84
        made += [moved(o, Matrix.Translation((mx, 0, 0))) for o in (lathe([(100, 20), (102, 25), (108, 27), (180, 27), (182, 24), (186, 24), (188, 29), (206, 29), (209, 26)], my, 'steel', 44), lathe([(92, 9), (101, 9)], my, 'bolt', 24))]
        made += [moved(boxed(-18, 18, -26, 2, 188, 208, 'alloy', 3), Matrix.Translation((mx + 8, my - 10, 0)))]
        made += [hose([(mx, my, 94), (mx, my + 2, 78), (mx + 6, my - 14, 64), (-26, 66, 66), (-14, 62, 78)], 5.4, 'cable'), hose([(-46, 40, 120), (-60, 26, 112), (-62, -6, 118), (-54, -30, 126)], 4.4, 'cable')]
        # The handle on top, held from above by the left hand.
        for x in (118, 226):
            made += [lathe([(x - 9, 59), (x - 8, 60.6), (x + 8, 60.6), (x + 9, 59)], ax, 'steel', 56), side([(x - 9, 72), (x + 9, 72), (x + 7, 100, 's'), (x + 7, 136, 's'), (x + 5, 153), (x - 5, 153), (x - 7, 136, 's'), (x - 7, 100, 's')], -7, 7, 'steel', 2.4, 3)]
            made += [socket(x, 142, 4.6, m * 7.8, 'bolt') for m in (1, -1)]
        made.append(lathe([(108, 9), (110, 11), (128, 11), (129, 14.4), (133, 15), (172, 15.8), (211, 15), (215, 14.4), (216, 11), (234, 11), (236, 9)], 142, 'grip', 40))
        # Feeder under the drum, a bent chute of links, and the box of rounds.
        made += [boxed(-46, 30, -52, -18, 116, 202, 'alloy', 5, 3), turned([(0, 17), (2, 19), (60, 19), (62, 17)], (-40, -26, 126), (-40, -26, 200), 'steel', 36)]
        can = boxed(-52, 56, -196, -64, 78, 250, 'olive', 5, 3)
        cuts = [boxed(m * 54.8 if m > 0 else -70, 70 if m > 0 else -50.8, -184, -80, 90, 238, 'olive', 3) for m in (1, -1)]
        made += [carve(can, cuts), boxed(-54, 58, -70, -54, 75, 253, 'olive', 3, 2), *(boxed(-2, 6, -96, -58, z0, z0 + 6, 'steel', 1.4) for z0 in (252.5, 70)), boxed(-16, 20, -80, -66, 253, 259, 'steel', 1.4), boxed(-26, 26, -62, -46, 128, 192, 'steel', 2)]
        for i in range(13):
            t = i / 12 * math.pi
            q = Matrix.Translation((-50 - math.sin(t) * 27, -57 + math.cos(t) * 36, 160)) @ Matrix.Rotation(math.atan2(math.sin(t) * 36, math.cos(t) * 27), 4, 'Z')
            made += [moved(boxed(-5, 5, -7, 7, z0, z0 + 13, 'steel', 1.6, 1), q) for z0 in (-30, -4)]
            made.append(moved(turned([(-34, 5), (-33, 5.6), (14, 5.6), (20, 3.6), (24, 3.6), (32, .8)], (0, 0, 0), (0, 0, 1), 'brass', 12), q))
        # What turns: six barrels, the plate they sit in, the clamp half way and the ring at the end.
        turn = [lathe([(230, 40), (252, 40), (256, 34), (262, 22), (266, 10)], ax, 'steel', 48), lathe([(478, 41), (480, 43.5), (486, 43.5), (488, 41), (500, 41), (502, 43.5), (508, 43.5), (510, 41)], ax, 'steel', 48)]
        end = lathe([(690, 41), (692, 44), (752, 44), (754, 42)], ax, 'steel', 56)
        carve(end, [lathe([(712, 40), (770, 40)], ax, 'bore', 48)])
        carve(end, [moved(box(-7, 7, 30, 60, 716, 742, 'bore'), Matrix.Translation((0, ax, 0)) @ Matrix.Rotation(math.tau * (i + .5) / 6, 4, 'Z')) for i in range(6)])
        turn.append(end)
        for i in range(6):
            t = math.tau * i / 6
            tube = lathe([(240, 11.4), (300, 11), (304, 9.6), (470, 9.2), (690, 8.4), (763, 8.4), (764, 7.8)], 0, 'barrel', 24)
            carve(tube, [lathe([(730, 4.4), (770, 4.6)], 0, 'bore', 18)])
            turn.append(moved(tube, Matrix.Translation((math.cos(t) * 29, ax + math.sin(t) * 29, 0))))
        return {'gun': made, 'barrels': turn}

    def carved(self, p, n, is_):
        h, shade = super().carved(p, n, is_)
        grip = is_('grip')
        rear = grip & (p[..., 2] < 40)
        g = np.where(rear, ribs(p[..., 1], 5.2, .3), ribs(p[..., 2], 5.2, .3)) * grip * (np.abs(np.where(rear, n[..., 1], n[..., 2])) < .5)
        weave = np.maximum(ribs(p[..., 2] + p[..., 1], 2.6, .4), ribs(p[..., 2] - p[..., 1], 2.6, .4)) * is_('cable')
        fins = ribs(p[..., 2], 6, .3) * (is_('steel') & (p[..., 0] < -16) & (p[..., 1] > 50) & (p[..., 2] > 114) & (p[..., 2] < 176))
        return h - g * .9 - weave * .3 - fins * .9, shade - g * .45 - weave * .3 - fins * .4

    def aged(self, c, r, m, p, n, is_, mid, big):
        # The ends of the barrels are burnt.
        hot = ramp(660, 764, p[..., 2] + mid * 40) * is_('barrel', 'steel')
        c *= (1 - hot * .5)[..., None]
        r += hot * .3


# ---------------------------------------------------------------- the gas torch from the picture

class Flamethrower(Gun):
    S = staticmethod(lambda x, y: ((x - 560) * .4, (135 - y) * .4))
    origin, muzzle, size = (508, 318), ((1562 - 560) * .4, 0), 1.22
    looks = {'shell': ('polymer', (.022, .023, .025), .46, 0), 'silver': ('paint', (.52, .53, .55), .34, .75), 'leather': ('rubber', (.016, .016, .017), .68, 0), 'screw': ('steel', (.05, .05, .055), .35, .6), 'brass': ('steel', (.62, .42, .16), .28, 1),
             'chrome': ('steel', (.56, .56, .57), .20, 1), 'bottle': ('paint', (.40, .012, .010), .32, 0), 'steel': ('steel', (.05, .05, .054), .4, .5), 'rubber': ('rubber', (.015, .015, .016), .66, 0), 'bore': BORE}
    words = [('PROPANE', 10, 101, -100, -1, ('bottle',), (.7, .68, .62)), ('FLAMMABLE GAS', 4.8, 104, -110, -1, ('bottle',), (.7, .68, .62)), ('PROPANE', 10, 155, -100, 1, ('bottle',), (.7, .68, .62)), ('FLAMMABLE GAS', 4.8, 152, -110, 1, ('bottle',), (.7, .68, .62))]

    def parts(self):
        body = side([(440, 136), (512, 60), (700, 59), (737, 73), (780, 73), (792, 54), (985, 54), (1250, 58), (1252, 72), (1278, 72), (1278, 206), (1232, 234), (930, 234), (920, 199), (838, 199), (828, 230), (660, 210), (606, 254), (518, 222), (484, 198), (445, 164)], -21, 21, 'shell', 2.6, 3)
        cuts = [side([(496 + i * 36, 86), (508 + i * 36, 86), (478 + i * 36 + (i == 3) * 10, 142 - (i == 3) * 12), (468 + i * 36 + (i == 3) * 10, 134 - (i == 3) * 12)], m * 19.4, m * 40, 'shell') for i in range(4) for m in (1, -1)]
        cuts += [side([(655, 62), (658, 62), (612, 128), (582, 205), (579, 204), (609, 127)], m * 20.3, m * 40, 'shell') for m in (1, -1)]
        made = [carve(body, cuts)]
        plate = side([(628, 150), (664, 107), (834, 107), (866, 92), (926, 92), (958, 80), (986, 46), (1226, 44), (1248, 66), (1244, 108), (1196, 187), (664, 187)], -24.4, 24.4, 'silver', 1.5, 3)
        cuts = [side([(1016 + i * 66, 30), (1062 + i * 66, 30), (1040 + i * 66, 62), (1018 + i * 66, 62)], -40, 40, 'shell') for i in range(3)]
        for m in (1, -1):
            cuts += [side(q, m * 22.8, m * 40, 'silver') for q in ([(636, 147), (656, 125), (834, 125), (855, 147), (834, 168), (656, 168)], [(868, 112), (906, 112), (970, 166), (932, 166)], [(962, 112), (1002, 112), (1066, 166), (1026, 166)], [(1058, 112), (1098, 112), (1162, 166), (1120, 166)], [(1147, 112), (1196, 112), (1172, 143)])]
        carve(plate, cuts)
        made.append(plate)
        for m in (1, -1):
            made += [socket(x, y, 3.2, m * d) for x, y, d in ((585, 74, 21.7), (800, 74, 21.7), (990, 74, 25), (1213, 74, 25), (1237, 168, 21.7), (972, 207, 21.7), (793, 209, 21.7), (530, 206, 21.7), (404, 411, 15.7), (556, 458, 15.7), (42, 108, 18.7), (166, 210, 7.6), (1107, 232, 10.8), (1170, 232, 10.8))]
            button = side([(590, 156), (606, 144), (636, 180), (620, 192)], m * 20, m * 24.4, 'rubber', .8, 2, only=m * 24.4)
            made.append(carve(button, [side([(596 + i * 8, 158 + i * 9), (609 + i * 8, 148 + i * 9), (612 + i * 8, 151 + i * 9), (599 + i * 8, 161 + i * 9)], m * 23.4, m * 40, 'rubber') for i in range(4)]))
        # Stock with its ribbed butt and the strut below.
        beam = side([(62, 64), (268, 64), (284, 50), (482, 50), (514, 62), (446, 132), (446, 160), (62, 160)], -16.6, 16.6, 'shell', 3, 3)
        carve(beam, [side([(300, 84), (316, 80), (338, 112), (425, 112), (440, 100), (440, 122), (330, 122)], m * 15.4, m * 40, 'shell') for m in (1, -1)] + [side([(66, 134), (440, 134), (440, 137), (66, 137)], m * 16, m * 40, 'shell') for m in (1, -1)])
        butt = side([(24, 54), (92, 54), (92, 72), (68, 92), (62, 112), (62, 292), (36, 292), (24, 270)], -18, 18, 'shell', 2.4, 3)
        carve(butt, [box(-40, 40, Y(76 + i * 21), Y(68 + i * 21), Z(10), Z(31), 'rubber') for i in range(10)])
        made += [beam, butt, side([(56, 276), (96, 276), (164, 202), (182, 214), (106, 292), (56, 292)], -6.6, 6.6, 'shell', 1.8, 3), side([(86, 156), (122, 156), (174, 196), (286, 156), (344, 156), (180, 218), (158, 212)], -6.6, 6.6, 'shell', 1.8, 3)]
        # Grip, guard and trigger.
        made.append(side([(514, 200), (516, 236, 's'), (484, 274, 's'), (452, 312, 's'), (430, 358, 's'), (410, 386, 's'), (380, 398), (368, 414), (376, 426), (564, 478), (590, 475), (597, 462), (586, 446), (536, 428, 's'), (524, 410, 's'), (536, 376, 's'), (566, 322, 's'), (608, 252), (640, 200)], -15, 15, 'shell', 4.6, 5))
        made += both(lambda m: side([(522, 234), (588, 250), (560, 306, 's'), (526, 374, 's'), (500, 411), (430, 394), (437, 360, 's'), (463, 312, 's'), (496, 272, 's'), (519, 248)], m * 13.6, m * 16.4, 'leather', 1, 3, only=m * 16.4))
        made += [side([(600, 244), (610, 264, 's'), (668, 291, 's'), (716, 283, 's'), (740, 258, 's'), (748, 226), (728, 224), (727, 250, 's'), (709, 271, 's'), (670, 278, 's'), (622, 256, 's'), (614, 238)], -6, 6, 'shell', 1.6, 3), trigger(646, 210, 56, 'rubber', 3)]
        # Sight, and the knob that lets the gas out.
        sight = side([(562, 62), (584, 34), (606, 33), (610, 62)], -5.4, 5.4, 'shell', 1, 2)
        made += [carve(sight, [side([(578, 53), (588, 41), (600, 41), (602, 53)], -20, 20, 'shell')])]
        made += [turned([(0, 15), (3, 15), (9, 11)], (0, Y(62), Z(880)), (0, Y(20), Z(880)), 'shell', 36), turned([(6, 13), (7, 14), (18, 14), (19.4, 12.8)], (0, Y(66), Z(880)), (0, Y(20), Z(880)), 'rubber', 48), turned([(19, 10), (20, 10), (20.4, 9.4)], (0, Y(66), Z(880)), (0, Y(20), Z(880)), 'screw', 32)]
        # The nozzle: a collar, a brass jet and a wide steel tube.
        made += [lathe([(Z(1274), 13), (Z(1280), 13), (Z(1282), 9), (Z(1288), 9), (Z(1289), 12.4), (Z(1301), 12.4), (Z(1303), 10)], 0, 'rubber', 36), lathe([(Z(1300), 5.4), (Z(1322), 5.4), (Z(1323), 8), (Z(1346), 8)], 0, 'brass', 6), lathe([(Z(1296), 4.6), (Z(1400), 4.6)], 0, 'brass', 20)]
        tube = lathe([(Z(1343), 21.8), (Z(1346), 23.2), (Z(1546), 23.2), (Z(1549), 25.6), (Z(1552), 26.8), (Z(1559), 26.8), (Z(1562), 25.4)], 0, 'chrome', 56)
        carve(tube, [lathe([(Z(1356), 21.4), (Z(1580), 21.4)], 0, 'bore', 48)])
        carve(tube, [turned([(-40, 4.2), (40, 4.2)], (0, 0, Z(1372)), (math.cos(t), math.sin(t), Z(1372)), 'bore', 20) for t in (0, math.pi / 3, 2 * math.pi / 3)])
        made.append(tube)
        # The red bottle on its brass valve.
        at, down = (0, Y(196), Z(880)), (0, Y(600), Z(880))
        mm = lambda y: (y - 196) * .4
        made += [turned([(mm(190), 11), (mm(200), 11), (mm(201), 13.6), (mm(216), 13.6), (mm(218), 11), (mm(232), 11)], at, down, 'brass', 6), turned([(mm(225), 13), (mm(231), 17), (mm(236), 26), (mm(243), 37), (mm(253), 45), (mm(266), 49), (mm(282), 50), (mm(574), 50), (mm(576), 48.6), (mm(580), 48.6), (mm(582), 50), (mm(596), 50), (mm(603), 48), (mm(605), 45), (mm(600), 41), (mm(598), 10)], at, down, 'bottle', 64)]
        # The handle in front.
        made += [side([(1086, 208), (1192, 208), (1192, 236), (1184, 247), (1094, 247), (1086, 236)], -10, 10, 'shell', 1.8, 3)]
        rows = [(0, 12)]
        for i in range(6): rows += [(4 + i * 13, 12.6 + (i > 0) * .4), (7 + i * 13, 14.8), (9 + i * 13, 14.8), (11 + i * 13, 13)]
        made += [turned(rows + [(78, 13), (79, 12), (94, 11.4), (96, 10)], (0, Y(246), Z(1138)), (0, Y(480), Z(1138)), 'rubber', 40)]
        return {'gun': made}

    def carved(self, p, n, is_):
        h, shade = super().carved(p, n, is_)
        q = p + 1.6 * np.stack([lumps(p + k, .4) for k in (3., 17., 41.)], -1)
        crease = ramp(.16, .0, np.abs(lumps(q, .55) - .5)) * is_('leather')
        knob = ribs(np.arctan2(p[..., 0], p[..., 2] - Z(880)) * 14, 3, .4) * (is_('rubber') & (p[..., 1] > Y(60)) & (np.abs(n[..., 1]) < .4))
        end = ribs(np.arctan2(p[..., 0], p[..., 2] - Z(1138)) * 11, 3, .4) * (is_('rubber') & (p[..., 1] < Y(446)) & (p[..., 2] > Z(1080)) & (np.abs(n[..., 1]) < .4))
        return h - crease * .35 - (knob + end) * .8, shade - crease * .4 - (knob + end) * .4

    def aged(self, c, r, m, p, n, is_, mid, big):
        # Heat colours steel straw, then purple and blue, and leaves soot at the rim.
        tube = is_('chrome')
        hot = p[..., 2] + (big - .5) * 16 + (mid - .5) * 3
        for z0, z1, col in ((330, 352, (.60, .42, .18)), (350, 368, (.36, .16, .26)), (364, 382, (.12, .17, .38))):
            k = (ramp(z0, z1, hot) * tube)[..., None]
            c[:] = c * (1 - k * .8) + np.array(col) * k * .8
        soot = ramp(384, 400, hot + big * 10) * tube
        c *= (1 - soot * .8)[..., None]; r += soot * .4; m *= 1 - soot * .6


GUNS = {'shotgun': Shotgun, 'smg': Smg, 'rifle': Rifle, 'minigun': Minigun, 'flamethrower': Flamethrower}

if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--') + 1:]
    name = next(a for a in args if a in GUNS)
    build(GUNS[name](), os.path.join(HERE, '..', 'src', 'assets', 'models', f'gun-{name}'), args)
