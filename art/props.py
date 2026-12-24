"""Vehicles, street furniture, pickups and building parts. Footprints match src/data/props.ts."""
import math
from lib import Part, finish, fresh, rnd

TIRE, GLASS, CHROME, RUST = 0x1d1e21, 0x31454f, 0x9aa0a4, 0x74452b
W = 0xffffff
# Which surface each colour stands for, unless a call says otherwise.
MATS = {}
for name, colors in {
    'glass': (GLASS, 0x9db0b6, 0x222a30, 0x17191b, 0x1f2a30, 0x25323b, 0x7f98a2, 0x101012, 0xe9e2c8, 0xf0e8cc, 0xa02a22),
    'rubber': (TIRE, 0x26272b, 0x18191b, 0x17181a, 0x1a1b1e, 0x151618, 0x202226, 0x2c2d30, 0x282b31, 0x33363d, 0x24272c, 0x33373d, 0x141414, 0x0f1012, 0x0c0d0e, 0x141518),
    'gun': (CHROME, 0xc8ccd0, 0xa8aaac, 0x33383c, 0x33363a, 0x7c8080, 0x8d9191, 0xb8bcbc, 0x55595a),
    'rust': (RUST, 0x4a3229, 0x5e3a28, 0x4a3a32, 0x3a3532),
    'gore': (0x6e1513, 0x451210),
    'wood': (0x8c6a42, 0x94713f, 0x94683e, 0xa57c4a, 0x74552f, 0x8a673c, 0x8a6242, 0x4a4038, 0x5c4632, 0x5a5148, 0x5a4236, 0x2e211a),
    'cloth': (0xb0a078, 0xa3926a, 0xbcae86, 0xb8763a, 0x4b6070, 0x4d483c),
    'concrete': (0xb6b1a5, 0x8a867c, 0x55534e, 0x8a8378, 0x57534c, 0x69645b, 0x8a857a),
    'leaf': (0x5f7238, 0x74843f, 0x8a7230, 0xa0863a),
    'plain': (0xe4dcc4, 0x6a6458, 0xd8d4c0, 0xa58458, 0x94764c, 0xd8d0b8, 0xe8e4d4),
    'leather': (0x7a4a30,),
}.items():
    MATS.update(dict.fromkeys(colors, name))


def Piece():
    p = Part()
    p.mat, p.mats = 'metal', MATS
    return p
BLOOD, DRIED = 0x6e1513, 0x451210


def out(p, name, c, **kw):
    return finish(p, name, c, reach=kw.pop('reach', .9), ground=kw.pop('ground', 0), **kw)


def wheel(p, x, z, r=.36, w=.24, hub=CHROME, flat=False, y=None):
    y = r if y is None else y
    m = 1 if z > 0 else -1
    k = (1, .86) if flat else (1, 1)
    p.cyl(r, r, w * .7, x, y * k[1], z, TIRE, r=(90, 0, 0), sides=14)
    p.cyl(r * .9, r * .9, w, x, y * k[1], z, 0x26272b, r=(90, 0, 0), sides=14)
    p.cyl(r * .58, r * .58, w + .02, x, y * k[1], z, hub, r=(90, 0, 0), sides=10)
    p.cyl(r * .42, r * .42, w + .026, x, y * k[1], z, 0x3a3e42, r=(90, 0, 0), sides=10)
    for i in range(5):
        a = i * math.tau / 5
        p.box(r * .5, .05, .012, x + math.cos(a) * r * .27, y * k[1] + math.sin(a) * r * .27, z + m * (w / 2 + .012), hub, r=(0, 0, math.degrees(a)), bevel=0)


def saloon(p, L=4.3, body=W, slot='tint', burnt=False, glass=GLASS, chrome=CHROME):
    """Four door car, nose at +x."""
    h = L / 2
    kw = dict(slot=slot)
    if burnt:
        kw['var'] = .18
    arch = lambda cx: [(cx + math.cos(a) * .43, .36 + math.sin(a) * .43) for a in [math.pi * (1 - i / 6) for i in range(7)]]
    f, b = L * .31, -L * .31
    bottom = [(-h + .06, .3)] + [q for q in arch(b) if q[1] >= .355] + [q for q in arch(f) if q[1] >= .355] + [(h - .06, .3)]
    outline = bottom + [(h, .45), (h - .03, .68), (h - .16, .8), (.95, .93), (-1.35, .95), (-h + .05, .88), (-h, .5)]
    p.prism(outline, 1.8, body, bevel=.075, segs=3, inset=lambda y: 1 if .4 < y < .75 else .95, **kw)
    p.box(L - .5, .3, 1.5, 0, .42, 0, 0x18191b, bevel=0)                     # underside and wheel wells
    cab = [(-1.42, .9), (1.0, .9), (.38, 1.4), (-.95, 1.42)]
    slope = lambda y: 1 - (y - .9) * .36
    p.prism(cab, 1.62, glass, bevel=.05, segs=2, inset=slope)
    p.prism([(-1.0, 1.385), (.42, 1.37), (.32, 1.44), (-.9, 1.455)], 1.38, body, bevel=.02, **kw)
    for m in (-1, 1):  # pillars
        for (x0, x1, w) in ((1.02, .36, .07), (-.28, -.28, .08), (-1.44, -.96, .12)):
            p.limb([(x0, .92, m * .805, w * .55), (x1, 1.4, m * .665, w * .5)], body, sides=4, **kw)
        for x in (.98, -.26, -1.22):
            p.box(.012, .4, .01, x, .66, m * .9, 0x17181a, bevel=0)
        p.box(2.25, .012, .01, -.12, .47, m * .9, 0x17181a, bevel=0)
        for x in (.0, -1.05):
            p.box(.16, .03, .03, x, .78, m * .905, chrome, bevel=.008)
        p.box(.1, .11, .18, .86, .98, m * .93, body, bevel=.03, **kw)
        p.box(.05, .13, .34, h - .035, .66, m * .62, 0xe9e2c8 if not burnt else 0x1a1a1a, r=(0, 0, 10), bevel=.015)
        p.box(.05, .13, .36, -h + .01, .72, m * .62, 0x5a1512 if not burnt else 0x1a1a1a, bevel=.015)
        for x in (f, b):
            wheel(p, x, m * .8, hub=RUST if burnt else chrome, flat=burnt, y=.33 if burnt else None)
    p.box(.14, .17, 1.82, h + .0, .42, 0, 0x4d5257 if not burnt else 0x2a2422, bevel=.04)
    p.box(.14, .17, 1.82, -h + .0, .42, 0, 0x4d5257 if not burnt else 0x2a2422, bevel=.04)
    p.box(.04, .13, .8, h - .005, .63, 0, 0x202327, bevel=.01)
    for i in range(3):
        p.box(.045, .012, .78, h, .59 + i * .04, 0, chrome, bevel=0)
    p.box(.02, .11, .42, -h - .07, .44, 0, 0xd8d4c0, bevel=0)
    p.box(.02, .11, .42, h + .07, .44, 0, 0xd8d4c0, bevel=0)
    for z in (-.32, .3):
        p.limb([(.95, .955, z, .012), (.72, 1.13, z - .22, .01)], 0x17181a, sides=4)
    p.box(.012, .01, 1.5, .94, .94, 0, 0x17181a, bevel=0)
    p.box(.012, .01, 1.5, -1.4, .955, 0, 0x17181a, bevel=0)


def vehicles():
    c = fresh('vehicles')

    p = Piece()
    saloon(p)
    p.box(.5, .012, .5, .72, 1.135, .28, 0x9db0b6, r=(0, 0, -38.5), taper=.6, bevel=0)      # shattered glass
    out(p, 'sedan1', c)

    p = Piece()  # doors open, boot up
    saloon(p)
    p.box(.86, .6, .06, .5, .66, 1.24, W, r=(0, -50, 0), slot='tint', bevel=.025)
    p.box(.7, .32, .03, .48, 1.08, 1.21, 0x31454f, r=(0, -50, 0), taper=(.75, 1), bevel=.01)
    p.box(.08, .05, 1.5, -1.6, 1.42, 0, W, bevel=.02, slot='tint')
    p.box(.72, .05, 1.5, -1.5, 1.2, 0, W, r=(0, 0, 105), bevel=.02, slot='tint')
    p.box(.62, .02, 1.3, -1.78, .965, 0, 0x141518, bevel=0)
    p.box(.34, .22, .5, -1.75, 1.05, -.3, 0x7a4a30, bevel=.03)
    p.box(.3, .18, .36, -1.75, 1.03, .3, 0x4b6070, bevel=.03)
    out(p, 'sedan2', c)

    p = Piece()
    saloon(p, body=0xdba62c, slot='paint')
    p.box(.32, .17, .8, -.25, 1.55, 0, 0xf4ecd0, bevel=.03, taper=(.7, .94))
    p.box(.34, .05, .7, -.25, 1.54, 0, 0x26282c, bevel=0)
    for m in (-1, 1):
        for i in range(9):
            for j in range(2):
                if (i + j) % 2:
                    p.box(.13, .065, .012, -1.05 + i * .26 / 2 * 1.75, .6 + j * .065, m * .902, 0x1d1e20, bevel=0)
    out(p, 'taxi1', c)

    p = Piece()
    saloon(p, 4.5, 0x22272f, 'paint')
    for m in (-1, 1):
        p.box(1.95, .4, .02, -.14, .67, m * .9, 0xe8eaec, bevel=.005)
        p.box(.75, .1, .025, -.3, .7, m * .903, 0x3566b8, bevel=0)
        p.box(.28, .09, .5, -.25, 1.54, m * .34, 0xff3b30 if m > 0 else 0x3f7dff, bevel=.02, slot='glow')
        p.limb([(2.34, .3, m * .4, .03), (2.36, .75, m * .4, .03)], 0x18191b, sides=5)
    p.box(.9, .05, 1.36, -.3, 1.46, 0, 0xe8eaec, bevel=.02)
    p.box(.3, .06, 1.3, -.25, 1.5, 0, 0x202226, bevel=.01)
    p.box(.32, .13, .12, -.25, 1.54, 0, 0xc8ccd0, bevel=.02)
    for y in (.45, .62):
        p.limb([(2.36, y, -.5, .025), (2.36, y, .5, .025)], 0x18191b, sides=5)
    p.box(.7, .02, .9, 1.5, .905, 0, 0xe8eaec, r=(0, 0, -6), bevel=0)
    p.limb([(-1.6, .95, .5, .01), (-1.75, 1.8, .5, .006)], 0x18191b, sides=4)
    out(p, 'police1', c)

    p = Piece()
    saloon(p, body=0x4a3229, slot='paint', burnt=True, glass=0x101012, chrome=0x4a3a32)
    p.box(1.05, .04, 1.55, 1.18, 1.17, 0, 0x5e3a28, r=(0, 0, 28), bevel=.015, var=.1)
    p.box(.8, .16, 1.1, 1.45, .88, 0, 0x17181a, bevel=.03)
    for i in range(4):
        p.box(.12, .1, .2, 1.2 + i * .15, .97, -.2 + (i % 2) * .4, 0x3a3532, bevel=.02)
    out(p, 'burntcar1', c)

    p = Piece()
    white, red = 0xeceae2, 0xc23a30
    p.box(3.9, 1.95, 2.16, -.92, 1.5, 0, white, bevel=.07)
    p.prism([(1.0, .45), (2.86, .45), (2.9, .85), (2.75, 1.18), (2.1, 1.32), (1.62, 2.12), (1.0, 2.15)], 1.96, white, bevel=.05, inset=lambda y: 1 if y < 1.35 else 1 - (y - 1.35) * .14)
    p.prism([(2.14, 1.34), (1.68, 2.08), (1.6, 2.06), (2.02, 1.32)], 1.74, GLASS, at=(.045, .03, 0))
    for m in (-1, 1):
        p.box(.66, .56, .03, 1.42, 1.68, m * .952, GLASS, bevel=.02)
        p.box(3.92, .26, .03, -.92, 1.2, m * 1.08, red, bevel=0)
        p.box(1.8, .2, .03, 1.95, 1.06, m * .975, red, bevel=0)
        p.box(.2, .6, .03, -1.0, 1.95, m * 1.085, red, bevel=0)
        p.box(.6, .2, .035, -1.0, 1.95, m * 1.085, red, bevel=0)
        p.box(.02, 1.5, .03, .2, 1.45, m * 1.082, 0x8a8a84, bevel=0)
        p.box(.05, .16, .36, 2.9, .86, m * .68, 0xf0e8cc, bevel=.02)
        p.box(.1, .22, .16, 1.95, 1.45, m * 1.1, 0x24272b, bevel=.03)
        p.box(.34, .16, .5, .75, 2.55, m * .62, 0xff3b30, bevel=.03, slot='glow')
        p.box(.2, .13, .3, -2.7, 2.54, m * .85, 0xff3b30, bevel=.03, slot='glow')
        for x in (-1.8, 1.85):
            p.cyl(.54, .54, .06, x, .5, m * .96 if x > 0 else m * 1.06, 0x151618, r=(90, 0, 0), sides=14)
            wheel(p, x, m * (.92 if x > 0 else 1.02), .44, .24)
    p.box(5.4, .3, 1.8, 0, .5, 0, 0x1a1b1e, bevel=0)
    p.box(.5, .1, 1.9, .75, 2.5, 0, 0x35393e, bevel=.02)
    p.box(.14, .22, 2.0, 2.92, .52, 0, 0x4d5257, bevel=.04)
    p.box(.03, .22, 1.0, 2.89, .84, 0, 0x202327, bevel=.01)
    p.box(.95, .02, .3, -1.0, 2.49, 0, red, bevel=0)
    p.box(.3, .02, .95, -1.0, 2.49, 0, red, bevel=0)
    p.box(.8, .16, .7, -2.2, 2.52, 0, 0xc8c8c0, bevel=.04)
    p.box(.03, 1.6, .02, -2.88, 1.45, 0, 0x55585c, bevel=0)                   # rear doors
    for m in (-1, 1):
        p.box(.03, .5, .62, -2.88, 1.9, m * .5, GLASS, bevel=.01)
    p.ball(.45, -2.88, 1.05, .35, DRIED, scale=(.06, 1, .8), rough=.25)
    out(p, 'ambulance1', c)

    p = Piece()
    body, dark = 0xc4802e, 0x2c2d30
    p.box(10.4, 2.35, 2.56, 0, 1.68, 0, body, bevel=.12)
    p.box(9.9, .22, 2.3, 0, 2.93, 0, 0xd8a458, bevel=.08)
    p.box(9.9, .4, 2.3, 0, .5, 0, 0x1a1b1e, bevel=0)
    for m in (-1, 1):
        p.box(9.6, .84, .03, -.1, 2.12, m * 1.275, 0x222a30, bevel=0)
        for i in range(7):
            x = -4.15 + i * 1.36
            p.box(1.18, .7, .04, x, 2.12, m * 1.285, 0x17191b if i in (2, 5) else GLASS, bevel=.02)
            if i in (1, 4) and m > 0:
                for j in range(3):
                    p.box(1.34, .17, .05, x, 1.9 + j * .23, m * 1.32, 0x8c6a42, r=(0, 0, rnd.uniform(-6, 6)), bevel=.01, var=.1)
        for y, h in ((1.45, .05), (1.2, .12), (.86, .05)):
            p.box(10.1, h, .03, 0, y, m * 1.29, dark, bevel=0)
        for x in (-3.4, 3.4):
            p.cyl(.62, .62, .05, x, .54, m * 1.275, 0x151618, r=(90, 0, 0), sides=14)
            wheel(p, x, m * 1.2, .5, .26)
        for x in (5.2, -5.2):
            p.box(.05, .2, .34, x, .95, m * .95, 0xf0e8cc if x > 0 else 0xa02a22, bevel=.02)
    p.box(.06, 1.05, 2.2, 5.18, 2.08, 0, GLASS, bevel=.03)
    p.box(.07, 1.05, .08, 5.2, 2.08, 0, body, bevel=.01)
    p.box(.06, .7, 1.9, -5.18, 2.15, 0, GLASS, bevel=.03)
    p.box(.06, .24, 1.7, 5.2, 2.74, 0, 0x202226, bevel=.02)
    for x in (5.22, -5.22):
        p.box(.12, .26, 2.5, x, .58, 0, dark, bevel=.04)
    for x in (-2.6, 2.2):
        p.box(1.2, .13, 1.1, x, 3.07, 0, 0x8a8a80, bevel=.04)
        for i in range(4):
            p.box(.9, .02, .06, x, 3.14, -.3 + i * .2, 0x44464a, bevel=0)
    p.box(.9, .05, .9, -.1, 3.06, .2, 0x3a3c40, bevel=.01)
    out(p, 'bus1', c, reach=1.4)

    p = Piece()
    p.box(5.8, 2.3, 2.24, 0, 1.3, 0, W, slot='tint', bevel=0)
    for m in (-1, 1):
        for i in range(19):
            p.box(.16, 2.2, .1, -2.7 + i * .3, 1.3, m * 1.13, W, slot='tint', bevel=.03)
        for x in (-2.95, 2.95):
            p.box(.14, 2.56, .14, x, 1.29, m * 1.15, 0xc8c8c8, slot='tint', bevel=.02)
            p.box(.2, .13, .2, x * .99, .07, m * 1.13, 0x6a6a6a, bevel=.02)
            p.box(.2, .13, .2, x * .99, 2.55, m * 1.13, 0x6a6a6a, bevel=.02)
        for y in (.12, 2.5):
            p.box(5.8, .14, .12, 0, y, m * 1.16, 0xc8c8c8, slot='tint', bevel=.02)
        p.box(.05, 2.2, 1.06, 2.95, 1.3, m * .56, 0xe0e0e0, slot='tint', bevel=.02)
        p.limb([(3.0, .25, m * .3, .025), (3.0, 2.35, m * .3, .025)], 0xa8aaac, sides=5)
        p.box(.05, .06, .3, 3.02, 1.1, m * .4, 0xa8aaac, bevel=.01)
        for y in (.12, 2.5):
            p.box(.12, .14, 2.2, m * 2.95, y, 0, 0xc8c8c8, slot='tint', bevel=.02)
    for i in range(14):
        p.box(.2, .05, 2.2, -2.6 + i * .4, 2.46, 0, W, slot='tint', bevel=.015)
    p.box(1.1, .4, .02, -1.4, 1.95, 1.19, 0xe8e4d4, bevel=0)
    p.box(.7, .1, .02, -1.4, 1.95, 1.2, 0x33363a, bevel=0)
    out(p, 'container1', c, reach=.7)


def street():
    c = fresh('street')
    p = Piece()
    p.prism([(-.3, 0), (.3, 0), (.3, .1), (.14, .32), (.09, .86), (-.09, .86), (-.14, .32), (-.3, .1)], 2.4, 0xb6b1a5, r=(0, 90, 0), bevel=.02)
    for x in (-.8, 0, .8):
        p.box(.42, .17, .03, x, .6, .115, 0xd8702a, r=(-5, 0, 0), bevel=0)
        p.box(.42, .17, .03, x, .6, -.115, 0xd8702a, r=(5, 0, 0), bevel=0)
    p.ball(.12, 1.1, .8, .05, 0x8a867c, scale=(1, .6, .8), rough=.25)
    for x in (-.7, .7):
        p.box(.3, .08, .62, x, .04, 0, 0x55534e, bevel=0)
    out(p, 'barrier1', c)

    for v in (1, 2):
        p = Piece()
        for row in range(3):
            for i in range(4 - row % 2):
                for z in ((-.17, .17) if row < 2 else (0,)):
                    p.box(.6, .25, .36, -.89 + i * .59 + (row % 2) * .3 + rnd.uniform(-.02, .02), .125 + row * .215, z,
                          rnd.choice((0xb0a078, 0xa3926a, 0xbcae86)), r=(0, rnd.uniform(-7, 7), rnd.uniform(-3, 3)), bevel=.075)
        if v == 2:
            p.box(.4, .22, .24, .6, .75, 0, 0x5b6a35, r=(0, 20, 0), bevel=.02)
            for i in range(6):
                p.cyl(.015, .015, .07, -.4 + i * .1, .69, rnd.uniform(-.1, .1), 0xd8b04a, r=(90, rnd.uniform(0, 180), 0), sides=5)
        out(p, f'sandbags{v}', c, reach=.35)

    p = Piece()
    green = 0x3f7350
    p.prism([(-.58, .16), (.58, .16), (.66, 1.28), (-.66, 1.12)], 2.1, green, r=(0, -90, 0), bevel=.02)
    for x in (-.75, -.25, .25, .75):
        for m in (-1, 1):
            p.box(.08, .85, .06, x, .68, m * .635, 0x4b8460, r=(m * 4, 0, 0), bevel=.012)
    for m in (-1, 1):
        p.box(.1, .12, .8, m * 1.1, .8, 0, 0x2e5440, bevel=.02)
        for z in (-.45, .45):
            p.cyl(.08, .08, .06, m * .9, .08, z, 0x202226, r=(0, 0, 90), sides=8)
    p.box(1.06, .05, 1.36, -.54, 1.25, 0, 0x2b352f, r=(-7, 0, 0), bevel=.015)
    p.box(1.04, .05, 1.36, .54, 1.56, -.42, 0x2b352f, r=(-62, 0, 0), bevel=.015)
    p.box(.95, .05, 1.1, .54, 1.12, 0, 0x17191a, bevel=0)
    for i in range(4):
        p.ball(.2, .25 + i * .2, 1.2, rnd.uniform(-.25, .3), rnd.choice((0x24272c, 0x33373d, 0xc8c2b0)), scale=(1, .8, 1), rough=.12)
    p.box(.5, .3, .02, -.5, .75, .66, 0xd8d4c0, r=(4, 0, 0), bevel=0)
    out(p, 'dumpster1', c)

    p = Piece()
    for i in range(4):
        p.box(1.95, .045, .1, 0, .46, -.16 + i * .125, 0x94683e, bevel=.012, var=.08)
    for i in range(3):
        if i != 1:
            p.box(1.95, .1, .04, 0, .62 + i * .14, -.24 - i * .03, 0x94683e, r=(-12, 0, 0), bevel=.012, var=.08)
        else:
            p.box(1.1, .1, .04, -.42, .76, -.27, 0x94683e, r=(-12, 0, 5), bevel=.012)
    for x in (-.78, .78):
        p.limb([(x, 0, .22, .028), (x, .43, .2, .028), (x, .44, -.22, .028), (x, .95, -.34, .025)], 0x33383c, sides=5)
        p.limb([(x, 0, -.26, .028), (x, .44, -.2, .028)], 0x33383c, sides=5)
        p.limb([(x, .44, .2, .022), (x, .66, .2, .022), (x, .68, -.26, .022)], 0x33383c, sides=5)
    out(p, 'bench1', c)

    p = Piece()
    p.box(1.08, 1.08, 1.08, 0, .58, 0, 0x8a673c, bevel=0)
    for m in (-1, 1):
        for i in range(5):
            y = .15 + i * .215
            p.box(1.1, .19, .05, 0, y, m * .55, 0xa57c4a, bevel=.01, var=.1)
            p.box(.05, .19, 1.1, m * .55, y, 0, 0xa57c4a, bevel=.01, var=.1)
        for n in (-1, 1):
            p.box(.13, 1.14, .13, m * .54, .58, n * .54, 0x74552f, bevel=.015)
        p.box(.1, 1.3, .04, 0, .58, m * .585, 0x74552f, r=(0, 0, 45), bevel=.01)
        p.box(1.2, .07, .13, 0, 1.12, m * .53, 0x74552f, bevel=.012)
    for i in range(5):
        p.box(1.1, .04, .19, 0, 1.12, -.44 + i * .22, 0xa57c4a, bevel=.01, var=.1)
    p.box(.34, .006, .34, .1, 1.145, .05, 0x2c2a26, bevel=0)
    out(p, 'crate1', c, reach=.4)

    p = Piece()
    p.rings([(0, .22, .22), (.1, .22, .22), (.16, .16, .16), (.5, .13, .13), (.6, .09, .09), (2.6, .075, .075), (4.7, .06, .06)], 0x434d55, sides=8)
    p.limb([(0, 4.6, 0, .055), (0, 4.95, .12, .05), (0, 5.08, .6, .045), (0, 5.05, 1.2, .045)], 0x434d55, sides=7)
    p.box(.3, .13, .78, 0, 5.03, 1.4, 0x323a41, bevel=.04, taper=(.6, .85))
    p.box(.22, .04, .58, 0, 4.955, 1.4, 0xffe2a4, bevel=.01, slot='glow')
    p.box(.3, .4, .012, 0, 1.6, .095, 0xe4dcc4, r=(0, 0, 4), bevel=0)                       # missing poster
    p.box(.2, .18, .014, 0, 1.65, .097, 0x6a6458, r=(0, 0, 4), bevel=0)
    out(p, 'lamp1', c)

    p = Piece()
    red = 0xc23c2e
    p.rings([(0, .21, .21), (.07, .21, .21), (.08, .15, .15), (.5, .14, .14), (.51, .18, .18), (.57, .18, .18), (.66, .14, .14), (.72, .06, .06), (.78, .05, .05)], red, sides=10)
    for r, w in ((.075, .42), (.055, .48)):
        p.cyl(r, r, w, 0, .4, 0, red if r > .06 else 0xd2b878, r=(0, 0, 90), sides=8)
    p.cyl(.095, .095, .2, 0, .36, .1, red, r=(90, 0, 0), sides=8)
    p.cyl(.07, .07, .24, 0, .36, .1, 0xd2b878, r=(90, 0, 0), sides=8)
    out(p, 'hydrant1', c, reach=.3)

    for v, (a, b) in enumerate(((0x5f7238, 0x74843f), (0x8a7230, 0xa0863a)), 1):
        p = Piece()
        p.rings([(0, .32, .3), (.2, .2, .19), (1.1, .16, .15, .04), (2.1, .13, .13, 0), (2.9, .08, .08, .1)], 0x5c4632, sides=7, var=.08)
        for i in range(5):
            t = i * 1.26 + v
            p.limb([(.02, 1.5 + i * .2, 0, .08), (math.sin(t) * .5, 2.2 + i * .2, math.cos(t) * .5, .055), (math.sin(t) * 1.0, 2.7 + i * .18, math.cos(t) * 1.0, .025)], 0x5c4632, sides=5)
        for i in range(17):
            y = 2.5 + (i % 6) * .3
            t, r = i * 2.4 + v, (.55 + .6 * ((i * 37 % 10) / 10)) * (1.15 - (y - 2.5) * .45)
            p.ball(rnd.uniform(.42, .68), math.sin(t) * r, y, math.cos(t) * r, a if i % 3 else b, scale=(1, .72, 1), rough=.16, sub=1, var=.1)
        p.ball(.72, .05, 3.9, 0, b, scale=(1, .75, 1), rough=.15, var=.1)
        out(p, f'tree{v}', c, reach=1.2)

    p = Piece()
    p.mat = 'rust'
    p.rings([(0, .36, .36), (.03, .38, .38), (.3, .37, .37), (.32, .395, .395), (.36, .395, .395), (.38, .37, .37), (.62, .37, .37), (.64, .395, .395), (.68, .395, .395), (.7, .37, .37), (.92, .38, .38), (.95, .395, .395)], RUST, sides=14, var=.12)
    p.cyl(.34, .34, .02, 0, .955, 0, 0x201512, sides=14)
    for i in range(6):
        a = i * 1.05
        p.box(.1, .08, .42, math.sin(a) * .1, .98 + (i % 2) * .04, math.cos(a) * .1, 0x2e211a, r=(rnd.uniform(-25, 25), math.degrees(a), 0), bevel=.01)
        p.ball(.09, math.sin(a + .5) * .19, .97, math.cos(a + .5) * .19, 0xff8a2c if i % 2 else 0xffb84a, scale=(1, .5, 1), rough=.2, slot='glow')
        p.box(.06, .1, .02, math.sin(a) * .372, .17, math.cos(a) * .372, 0xff8a2c, r=(0, math.degrees(a), 0), bevel=0, slot='glow')
    out(p, 'firebarrel1', c, reach=.35)

    p = Piece()
    iron = 0x36423f
    for i in range(16):
        x = -2.8 + i * .373
        if i != 10:
            p.box(.035, .95, .035, x, .52, 0, iron, bevel=0)
            p.rings([(.99, .03, .03), (1.03, .04, .04), (1.13, .003, .003)], iron, at=(x, 0, 0), sides=4)
    for y in (.2, .88):
        p.box(5.95, .05, .05, 0, y, 0, iron, bevel=.008)
    for x in (-3, 0, 3):
        p.box(.12, 1.15, .12, x, .575, 0, 0x2b3533, bevel=.015)
        p.ball(.085, x, 1.2, 0, 0x2b3533)
    out(p, 'fence1', c, reach=.3)

    for v in (1, 2, 3):
        p = Piece()
        for i in range(3 + v % 2):
            a = i * 1.9 + v
            r = rnd.uniform(.22, .32)
            p.ball(r, math.sin(a) * .3, r * .75, math.cos(a) * .28, rnd.choice((0x282b31, 0x33363d, 0x4d483c)), scale=(1, .85, 1), rough=.1)
            p.cyl(.01, .06, .12, math.sin(a) * .3, r * 1.6, math.cos(a) * .28, 0x282b31, sides=5)
        p.box(.46, .32, .38, .36, .16, .32, 0xa58458, r=(0, 30 * v, 0), bevel=.012)
        p.box(.24, .015, .36, .52, .33, .42, 0x94764c, r=(0, 30 * v, 25), bevel=0)
        for i in range(5):
            p.cyl(.035, .035, .13, rnd.uniform(-.55, .55), .035, rnd.uniform(-.55, .55), rnd.choice((0xb8342a, 0x4a86a8, 0xc8ccd0, 0x5a8a4a)), r=(90, rnd.uniform(0, 180), 0), sides=6)
        p.box(.3, .01, .22, -.4, .008, .3, 0xd8d0b8, r=(0, 25, 0), bevel=0)
        out(p, f'trash{v}', c, reach=.4)


def pickups():
    """Centred on the origin, because they float."""
    c = fresh('pickups')
    p = Piece()
    p.box(.7, .42, .44, 0, 0, 0, 0xf4f1ea, bevel=.06)
    p.box(.72, .03, .46, 0, .05, 0, 0xb8b4a8, bevel=.006)
    for z in (-1, 1):
        p.box(.26, .085, .03, 0, -.03, z * .215, 0xff4238, bevel=0, slot='glow')
        p.box(.085, .26, .03, 0, -.03, z * .216, 0xff4238, bevel=0, slot='glow')
    p.box(.32, .02, .1, 0, .207, .0, 0xff4238, bevel=0, slot='glow')
    p.box(.1, .022, .32, 0, .207, .0, 0xff4238, bevel=0, slot='glow')
    p.limb([(-.12, .2, -.17, .016), (-.1, .29, -.17, .018), (.1, .29, -.17, .018), (.12, .2, -.17, .016)], 0x3a3d42, sides=5)
    for x in (-.22, .22):
        p.box(.08, .09, .04, x, .05, .225, 0x8a8d92, bevel=.01)
    finish(p, 'medkit', c, reach=.2)

    p = Piece()
    blue, deep = 0x4579b4, 0x2f5684
    p.rings([(-.34, .27, .15), (-.1, .26, .16), (.12, .3, .165), (.24, .25, .13)], blue, sides=10, square=.75)
    for m in (-1, 1):
        p.box(.13, .2, .3, m * .18, .3, 0, deep, r=(0, 0, m * 12), bevel=.03)
        p.box(.05, .3, .26, m * .28, -.1, 0, deep, bevel=.02)
    p.box(.38, .3, .06, 0, .04, .155, 0x8cbcec, bevel=.03)
    p.box(.38, .3, .06, 0, .04, -.155, 0x8cbcec, bevel=.03)
    for x in (-.15, 0, .15):
        p.box(.12, .13, .07, x, -.21, .165, deep, bevel=.015)
    p.box(.2, .06, .02, 0, .1, .19, 0xf0f0e8, bevel=0)
    finish(p, 'armor', c, reach=.25)

    p = Piece()
    olive = 0x66763c
    p.box(.66, .36, .4, 0, -.02, 0, olive, bevel=.02)
    p.box(.7, .05, .44, 0, -.17, 0, 0x4f5c2e, bevel=.012)
    p.box(.68, .38, .04, 0, .3, -.27, 0x5a6934, r=(-22, 0, 0), bevel=.015)
    p.box(.58, .02, .33, 0, .155, 0, 0x24261c, bevel=0)
    for i in range(6):
        for z in (-.09, .05):
            p.rings([(0, .034, .034), (.13, .034, .034), (.15, .026, .026)], 0xe0b04a, at=(-.24 + i * .096, .13, z), sides=6)
            p.rings([(.15, .024, .024), (.2, .018, .018), (.23, .003, .003)], 0xb8683a, at=(-.24 + i * .096, .13, z), sides=6)
    p.box(.34, .12, .02, 0, .0, .205, 0xe8dc9a, bevel=0)
    p.box(.24, .03, .024, 0, .0, .206, 0x4f5c2e, bevel=0)
    for m in (-1, 1):
        p.limb([(m * .33, .02, -.09, .014), (m * .385, .0, -.07, .014), (m * .385, .0, .07, .014), (m * .33, .02, .09, .014)], 0x33381f, sides=4)
    finish(p, 'ammo', c, reach=.2)


def buildings():
    """Pieces the game repeats along each wall. The wall is at z = 0, facing +z. `tint` parts take the building's trim."""
    c = fresh('buildings')
    frame, sill = 0x4a463f, 0x8a8378

    def window(name, pane, slot='paint', extra=None):
        p = Piece()
        p.box(1.4, 1.7, .1, 0, 0, .0, frame, bevel=.02)
        p.box(1.08, 1.38, .06, 0, 0, .035, pane, bevel=0, slot=slot)
        p.box(.05, 1.38, .05, 0, 0, .06, frame, bevel=0)
        p.box(1.08, .05, .05, 0, .1, .06, frame, bevel=0)
        p.box(1.56, .12, .26, 0, -.88, .09, sill, bevel=.025)
        p.box(1.56, .16, .16, 0, .9, .05, sill, bevel=.025, taper=(1.03, 1))
        if extra:
            extra(p)
        finish(p, name, c, reach=.4)
    window('window.dark', 0x25323b)

    def broken(p):
        for x, y, r in ((-.35, -.45, 10), (.3, .5, 200), (.4, -.35, -20), (-.4, .4, 140)):
            p.prism([(-.16, -.16), (.18, -.14), (-.06, .2)], .02, 0x7f98a2, at=(x, y, .07), r=(0, 0, r))
    window('window.broken', 0x0f1012, extra=broken)

    def boards(p):
        for i, (y, a) in enumerate(((-.45, 5), (0, -7), (.45, 3))):
            p.box(1.6, .26, .05, 0, y, .12 + i * .012, 0x94713f, r=(0, 0, a), bevel=.012, var=.1)
            for x in (-.68, .68):
                p.box(.03, .03, .02, x, y + x * math.tan(math.radians(a)), .16 + i * .012, 0x2a2a2a, bevel=0)
    window('window.boarded', 0x141414, extra=boards)

    def curtain(p):
        for m in (-1, 1):
            p.box(.2, 1.36, .02, m * .43, 0, .07, 0x7a5228, bevel=0, slot='glow')
    window('window.lit', 0xb98a45, 'glow', curtain)

    def ac(p):
        p.box(.8, .5, .5, 0, -.45, .22, 0xa8aaa6, bevel=.03)
        for i in range(4):
            p.box(.6, .03, .02, 0, -.6 + i * .1, .475, 0x55585a, bevel=0)
    window('window.ac', 0x25323b, extra=ac)

    # Shopfront bays are one metre wide and get stretched to fit.
    def bay(name, pane, slot='paint', extra=None):
        p = Piece()
        p.box(1, .5, .16, 0, .3, .03, W, bevel=0, slot='tint')
        p.box(1, 1.85, .05, 0, 1.5, .02, pane, bevel=0, slot=slot)
        p.box(1, .08, .12, 0, .58, .05, 0x3a3733, bevel=0)
        p.box(1, .1, .12, 0, 2.45, .05, 0x3a3733, bevel=0)
        for x in (-.485, .485):
            p.box(.05, 1.9, .12, x, 1.5, .05, 0x3a3733, bevel=0)
        if extra:
            extra(p)
        finish(p, name, c, reach=.4)
    bay('bay.dark', 0x1f2a30)
    bay('bay.lit', 0x5a4a2c, 'glow', lambda p: [p.box(.8, .04, .03, 0, y, .055, 0x2a2016, bevel=0) for y in (1.05, 1.5, 1.95)] + [p.box(.12, .2, .03, x, y + .12, .055, 0x2a2016, bevel=0) for x, y in ((-.25, 1.05), (.1, 1.5), (.3, 1.05), (-.15, 1.95))])

    def nailed(p):
        for i in range(4):
            p.box(1.04, .28, .05, 0, .85 + i * .43, .13 + (i % 2) * .02, 0x94713f, r=(0, 0, (-5, 4, -2, 6)[i]), bevel=.012, var=.1)
    bay('bay.boarded', 0x141414, extra=nailed)

    def smashed(p):
        for x, y, r in ((-.3, .75, 0), (.32, .8, 30), (.3, 2.2, 190), (-.32, 2.15, 160)):
            p.prism([(-.17, -.17), (.2, -.15), (-.08, .28)], .02, 0x7f98a2, at=(x, y, .06), r=(0, 0, r))
    bay('bay.smashed', 0x0c0d0e, extra=smashed)

    p = Piece()
    p.box(1.7, 2.65, .14, 0, 1.32, .04, 0x3a3733, bevel=.02)
    for m in (-1, 1):
        p.box(.68, 2.3, .06, m * .36, 1.2, .1, W, slot='tint', bevel=.015)
        p.box(.48, 1.3, .04, m * .36, 1.45, .125, 0x1f2a30, bevel=0)
        p.box(.04, .34, .06, m * .08, 1.1, .16, 0xb8a060, bevel=.01)
    p.box(1.5, .14, .5, 0, .07, .3, 0x8a857a, bevel=.02)
    p.box(1.5, .14, .06, .02, 1.75, .19, 0x94713f, r=(0, 0, 12), bevel=.012)
    p.box(1.5, .14, .06, -.02, 1.0, .19, 0x94713f, r=(0, 0, -9), bevel=.012)
    finish(p, 'door', c, reach=.4)

    p = Piece()  # one metre of striped awning, tiled
    for i in range(2):
        slot, col = ('tint', W) if i else ('paint', 0xe0d6c0)
        x = -.25 + i * .5
        p.prism([(0, 0), (1.05, -.42), (1.05, -.36), (0, .07)], .5, col, at=(x, 0, 0), r=(0, -90, 0), slot=slot)
        p.box(.5, .2, .03, x, -.47, 1.05, col, bevel=0, slot=slot)
    finish(p, 'awning', c, reach=.4, strength=.5)

    p = Piece()  # cornice, stretched along a wall
    p.box(1, .24, .34, 0, -.12, .13, 0x57534c, bevel=0)
    p.box(1, .14, .22, 0, -.32, .08, 0x69645b, bevel=0)
    p.box(1, .08, .1, 0, -.62, .04, 0x69645b, bevel=0)
    finish(p, 'cornice', c, reach=.3)
    p = Piece()
    p.box(.16, .34, .2, 0, -.46, .1, 0x69645b, bevel=.03, taper=(1, 1.4))
    finish(p, 'corbel', c, reach=.3)
    p = Piece()  # pilaster, one metre tall and stretched up
    p.box(.55, 1, .14, 0, .5, .05, 0xd8d8d8, bevel=0, slot='tint')
    finish(p, 'pilaster', c, reach=.3, strength=.3)

    # Rooftop
    p = Piece()
    p.box(1.6, .85, 1.25, 0, .55, 0, 0x9a9f9f, bevel=.04)
    for i in range(5):
        p.box(1.3, .05, .03, 0, .3 + i * .12, .63, 0x55595a, bevel=0)
    p.cyl(.44, .44, .08, 0, 1.0, 0, 0x33383c, sides=12)
    for i in range(4):
        p.box(.74, .02, .12, 0, 1.045, 0, 0x7a7f80, r=(0, i * 45, 0), bevel=0)
    for x in (-.6, .6):
        p.box(.12, .14, 1.1, x, .07, 0, 0x4a4d4e, bevel=0)
    p.limb([(.8, .3, .3, .05), (1.15, .3, .3, .05), (1.2, 0, .3, .05)], 0x7a7f80, sides=6)
    out(p, 'roof.ac', c, reach=.6)

    p = Piece()
    p.cyl(.2, .2, .9, 0, .45, 0, 0x7c8080, sides=9)
    p.cyl(.02, .34, .22, 0, 1.08, 0, 0x8d9191, sides=9)
    p.cyl(.27, .27, .08, 0, .05, 0, 0x55595a, sides=9)
    out(p, 'roof.vent', c, reach=.5)

    p = Piece()
    for x in (-.7, .7):
        for z in (-.7, .7):
            p.limb([(x * 1.15, 0, z * 1.15, .06), (x, 1.5, z, .06)], 0x4a4038, sides=5)
    for m in (-1, 1):
        p.limb([(-.8, .1, m * .8, .03), (.72, 1.4, m * .72, .03)], 0x4a4038, sides=4)
        p.limb([(m * .8, .1, -.8, .03), (m * .72, 1.4, .72, .03)], 0x4a4038, sides=4)
    p.cyl(1.15, 1.15, .1, 0, 1.52, 0, 0x4a4038, sides=14)
    p.cyl(1.05, 1.1, 1.8, 0, 2.45, 0, 0x8a6242, sides=14, var=.12)
    for y in (1.75, 2.4, 3.05):
        p.cyl(1.12, 1.12, .06, 0, y, 0, 0x33363a, sides=14)
    p.cyl(.05, 1.25, .7, 0, 3.7, 0, 0x5a5148, sides=14, var=.06)
    out(p, 'roof.tank', c, reach=1)

    p = Piece()
    p.box(2.2, 2.1, 1.9, 0, 1.05, 0, W, slot='tint', bevel=0)
    p.box(2.4, .14, 2.1, 0, 2.15, 0, 0x57534c, bevel=.02)
    p.box(.9, 1.7, .06, 0, .9, .96, 0x5a4236, bevel=.015)
    p.ball(.03, .3, .9, 1.02, 0xb8a060)
    p.box(.24, .1, .12, 0, 1.92, 1.0, 0xffd890, bevel=.02, slot='glow')
    out(p, 'roof.stairs', c, reach=.8)

    p = Piece()
    p.cyl(.04, .05, 1.0, 0, .5, 0, 0x7c8080, sides=6)
    p.rings([(0, .05, .05), (.1, .3, .3), (.2, .48, .48), (.21, .46, .46), (.12, .27, .27)], 0xb8bcbc, at=(0, 1.0, 0), r=(50, 0, 0), sides=12)
    p.limb([(0, 1.05, .05, .012), (0, 1.35, .5, .012)], 0x55595a, sides=4)
    out(p, 'roof.dish', c, reach=.4)

    p = Piece()  # survivors' camp on a roof
    p.prism([(-1.1, 0), (1.1, 0), (0, 1.25)], 2.2, 0xb8763a, bevel=0)
    p.prism([(-.55, 0), (.55, 0), (0, .95)], .03, 0x1c1814, at=(0, .01, 1.1))
    p.box(.9, .4, .5, 1.7, .2, .5, 0x4a7aa0, bevel=.04)
    p.box(.5, .4, .5, 1.7, .2, -.4, 0xa57c4a, bevel=.015)
    out(p, 'roof.camp', c, reach=.6)

    p = Piece()  # fire escape, two storeys of 2.7
    iron = 0x3a3634
    for k in range(2):
        y = k * 2.7
        p.box(2.6, .05, 1.0, 0, y, .55, iron, bevel=0)
        for x in (-1.28, 1.28):
            p.box(.04, .04, 1.0, x, y + .9, .55, iron, bevel=0)
            p.box(.05, .95, .05, x, y + .45, 1.02, iron, bevel=0)
            p.limb([(x, y - .6, .05, .025), (x, y, .95, .025)], iron, sides=4)
        for h in (.45, .9):
            p.box(2.6, .04, .04, 0, y + h, 1.04, iron, bevel=0)
        for i in range(8):
            p.box(.025, .9, .025, -1.0 + i * .3, y + .45, 1.04, iron, bevel=0)
    for m in (-.22, .22):
        p.limb([(-.95, 0, .55 + m, .03), (.95, 2.7, .55 + m, .03)], iron, sides=4)
        p.limb([(.8 + m, -1.7, .85, .025), (.8 + m, 0, .85, .025)], iron, sides=4)
    for i in range(9):
        p.box(.2, .03, .44, -.85 + i * .213, .25 + i * .3, .55, iron, bevel=0)
    for i in range(6):
        p.box(.44, .03, .03, .8, -1.55 + i * .28, .85, iron, bevel=0)
    finish(p, 'fireescape', c, reach=.4, strength=.4)


def everything():
    vehicles(); street(); pickups(); buildings()
