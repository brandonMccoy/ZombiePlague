"""Guns. The grip is at the origin and the barrel points along +z, ending at the muzzle distance in src/assets/characters.ts."""
from lib import Part, finish, fresh

STEEL, BLACK, WOOD, BRIGHT = 0x4a4f55, 0x24272b, 0x6a4428, 0x8f9498


class Metal(Part):
    """Machined parts have rounded edges."""

    def box(self, *a, **k):
        k['bevel'] = max(k.get('bevel', 0), .0025)
        super().box(*a, **k)
        return self


def Gun():
    p = Metal()
    p.mat, p.mats = 'gun', {WOOD: 'wood', 0x5e3820: 'wood', 0x4a3426: 'leather', 0x1b1c1f: 'rubber', 0x3a3226: 'cloth', 0x66724a: 'metal', 0x4d5638: 'metal'}
    return p


def guns():
    c = fresh('weapons')

    p = Gun()
    p.box(.062, .07, .34, 0, .075, .145, STEEL, bevel=.012, taper=(.8, 1))
    p.box(.056, .045, .31, 0, .025, .135, BLACK, bevel=.008)
    for i in range(5):
        p.box(.066, .05, .009, 0, .075, .0 + i * .018, 0x3a4048, bevel=0)
    p.box(.04, .012, .09, .012, .108, .16, 0x23262b, bevel=0)
    p.cyl(.016, .016, .03, 0, .07, .315, 0x15171a, r=(90, 0, 0), sides=16)
    p.box(.055, .19, .085, 0, -.06, -.01, BLACK, r=(14, 0, 0), bevel=.016)
    p.box(.06, .11, .06, 0, -.055, -.012, 0x4a3426, r=(14, 0, 0), bevel=.01)
    p.box(.012, .02, .014, 0, .118, .295, 0xf2f2e8, bevel=0)
    p.box(.034, .02, .014, 0, .118, .0, 0x15171a, bevel=0)
    p.sweep([(0, -.005, .035), (0, -.045, .04), (0, -.052, .075), (0, -.045, .112), (0, .0, .118)], [(-.007, -.004), (.007, -.004), (.007, .004), (-.007, .004)], BLACK, up=(1, 0, 0))   # trigger guard
    p.box(.012, .035, .014, 0, -.02, .065, 0x15171a, r=(18, 0, 0))
    p.box(.014, .03, .02, 0, .1, -.026, 0x15171a, r=(-25, 0, 0))
    finish(p, 'pistol', c, reach=.15)

    p = Gun()
    p.cyl(.03, .03, .62, 0, .085, .53, STEEL, r=(90, 0, 0), sides=18)
    p.cyl(.036, .036, .035, 0, .085, .822, 0x3a4048, r=(90, 0, 0), sides=18)
    p.cyl(.027, .027, .5, 0, .022, .45, BLACK, r=(90, 0, 0), sides=16)
    p.cyl(.032, .032, .03, 0, .022, .7, BRIGHT, r=(90, 0, 0), sides=16)
    p.rings([(-.12, .03, .03), (-.112, .043, .041), (-.03, .046, .044), (.09, .044, .042), (.112, .038, .036), (.12, .028, .028)], WOOD, (0, .018, .36), r=(90, 0, 0), sides=20, square=.8)
    for i in range(5):
        p.rings([(-.004, .0475, .0455), (.004, .0475, .0455)], 0x2e1c10, (0, .018, .29 + i * .034), r=(90, 0, 0), sides=20, square=.8)
    p.box(.075, .125, .3, 0, .04, .08, STEEL, bevel=.018)
    p.box(.01, .045, .1, .038, .06, .09, 0x22262b, bevel=0)
    p.box(.06, .16, .075, 0, -.06, -.06, WOOD, r=(28, 0, 0), bevel=.018)
    p.prism([(-.1, .07), (-.12, -.02), (-.44, -.13), (-.46, .035), (-.3, .055)][::-1], .062, WOOD, r=(0, -90, 0), bevel=.02, segs=3)
    p.box(.05, .07, .14, 0, .025, -.1, WOOD, r=(-8, 0, 0), bevel=.018, segs=3)
    p.box(.066, .17, .03, 0, -.047, -.455, 0x1b1c1f, r=(-6, 0, 0), bevel=.01)
    for i in range(4):  # shells on the receiver
        p.cyl(.013, .013, .06, -.048, .05, .0 + i * .038, 0xb8342a, sides=12)
        p.cyl(.014, .014, .016, -.048, .015, .0 + i * .038, 0xd8b04a, sides=12)
    p.box(.012, .012, .1, 0, -.05, .06, BLACK, bevel=0)
    p.ball(.01, 0, .122, .825, 0xd8b04a)
    finish(p, 'shotgun', c, reach=.15)

    p = Gun()
    p.box(.075, .105, .42, 0, .055, .1, BLACK, bevel=.018)
    p.box(.045, .025, .36, 0, .118, .1, STEEL, bevel=.006)
    p.cyl(.02, .02, .2, 0, .055, .4, STEEL, r=(90, 0, 0), sides=16)
    p.cyl(.03, .03, .1, 0, .055, .465, 0x3a4048, r=(90, 0, 0), sides=16)
    p.box(.05, .29, .07, 0, -.13, .19, STEEL, r=(-6, 0, 0), bevel=.012)
    p.box(.054, .04, .074, 0, -.265, .205, BLACK, r=(-6, 0, 0), bevel=.01)
    p.box(.055, .17, .075, 0, -.07, -.02, 0x33383f, r=(16, 0, 0), bevel=.018)
    p.box(.01, .012, .1, 0, -.045, .08, BLACK, bevel=0)
    for m in (-1, 1):
        p.box(.012, .02, .26, m * .03, .07, -.23, STEEL, bevel=.004)
    p.box(.075, .13, .024, 0, .03, -.36, BLACK, bevel=.008)
    p.box(.05, .012, .05, .02, .065, .12, 0x15171a, bevel=0)
    p.cyl(.026, .026, .1, 0, .16, .06, 0x23262b, r=(90, 0, 0), sides=16)
    p.cyl(.02, .02, .006, 0, .16, .112, 0xff5040, r=(90, 0, 0), sides=16, slot='glow')
    finish(p, 'smg', c, reach=.15)

    p = Gun()
    green = 0x66724a
    p.box(.075, .12, .36, 0, .05, .06, green, bevel=.018)
    p.box(.076, .085, .3, 0, .06, .39, 0x4d5638, bevel=.02)
    for i in range(5):
        p.box(.08, .03, .024, 0, .07, .29 + i * .05, 0x2a2e24, bevel=0)
    p.cyl(.018, .018, .26, 0, .065, .64, STEEL, r=(90, 0, 0), sides=16)
    p.cyl(.028, .028, .075, 0, .065, .762, BLACK, r=(90, 0, 0), sides=16)
    p.box(.014, .07, .02, 0, .115, .55, BLACK, bevel=0)
    p.box(.052, .2, .1, 0, -.1, .15, BLACK, r=(-14, 0, 0), bevel=.014)
    p.box(.05, .1, .09, 0, -.2, .185, BLACK, r=(-26, 0, 0), bevel=.014)
    p.box(.055, .17, .07, 0, -.075, -.05, BLACK, r=(20, 0, 0), bevel=.018)
    p.box(.045, .05, .14, 0, .06, -.18, STEEL, bevel=.01)
    p.box(.062, .14, .22, 0, .015, -.33, green, taper=(1, .92), bevel=.022)
    p.box(.066, .15, .02, 0, .012, -.445, 0x1b1c1f, bevel=.008)
    p.box(.03, .02, .3, 0, .118, .06, BLACK, bevel=0)
    p.cyl(.03, .03, .2, 0, .17, .05, 0x23262b, r=(90, 0, 0), sides=18)
    p.cyl(.04, .032, .05, 0, .17, .165, 0x23262b, r=(90, 0, 0), sides=18)
    p.cyl(.033, .033, .006, 0, .17, .192, 0x6fc4e8, r=(90, 0, 0), sides=18, slot='glow')
    p.limb([(.03, .02, .5, .008), (.05, -.07, .2, .008), (.035, .01, -.35, .008)], 0x3a3226, sides=4)
    finish(p, 'rifle', c, reach=.15)
