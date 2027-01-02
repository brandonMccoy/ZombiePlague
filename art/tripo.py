"""Brings the dead that Brandon made in Tripo3D into the game.

    blender --background --python art/tripo.py -- gasbag townsman mother townswoman marathoner tarman biker baby jumper courier riotcop teddy
    blender --background --python art/tripo.py -- butcher firefighter footballer hick jogger paramedic basketballer guard waitress hoodie office mechanic
    blender --background --python art/tripo.py -- clowna clownb clownc clownd stiltman knifer strongman contortionist deepdiver

Reads art/library/<from>/tripo/model.glb: one closed skin with three pictures and no bones. Gives it the skeleton of the game where it stands,
since the game knows for each body which way its limbs were made, and works out what each bone moves. Writes src/assets/models/<name>.glb with
a rough copy for shadows, a middle one for whoever comes in crowds, and color.webp and relief.webp in <name>/. About half a minute each. The word `show` also saves <from>/tripo/rig.blend.
"""
import os, sys
import bpy
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
import people as P

SIZE, SHADOW, CROWD = 2048, 3500, 10000
# They come by the dozen in the first levels, and stand about a hundred pixels tall there.
# What some of his exports call the three pictures.
OTHERWISE = {'basecolor': 'Color_', 'normal': 'NormalGL_', '_rm': 'ORM_'}
MANY = ('townsman', 'townswoman', 'marathoner', 'biker', 'butcher', 'firefighter', 'footballer', 'hick', 'jogger', 'paramedic', 'basketballer', 'guard', 'waitress', 'hoodie', 'office', 'mechanic')
told = lambda *a: print('TRIPO', *a, flush=True)
step = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
# Joints in the units of the file: across, back, up. Left side; the depth of limbs is measured. `tip` is where the hand ends.
WHO = {
    # The bloater of every level that has any.
    'gasbag': dict(src='bloater', tall=1.86, hips=(0, .055, .345), spine=(0, .06, .42), chest=(0, .055, .51), neck=(0, .045, .685), head=(0, .02, .725), top=(0, .0, .816),
                   clav=(.03, .665), arm=(.165, .658), fore=(.285, .650), hand=(.400, .612), grip=(.445, .598), tip=(.488, .570), thigh=(.090, .325), calf=(.122, .190), foot=(.128, .072), toe=(.135, -.12, .02), belly=(.300, .345)),
    # The walker of the first two levels.
    'townsman': dict(src='walker', tall=1.78, hips=(0, .012, .515), spine=(0, .02, .575), chest=(0, .02, .655), neck=(0, .015, .835), head=(0, .0, .880), top=(0, .0, 1.0),
                     clav=(.02, .815), arm=(.095, .800), fore=(.180, .675), hand=(.243, .562), grip=(.262, .515), tip=(.277, .455), thigh=(.052, .495), calf=(.105, .290), foot=(.148, .062), toe=(.165, -.075, .015)),
    # The woman who walks beside him.
    'townswoman': dict(src='walkerwoman', tall=1.70, hips=(0, .012, .515), spine=(0, .02, .575), chest=(0, .02, .655), neck=(0, .015, .835), head=(0, .0, .875), top=(0, .0, 1.0),
                       clav=(.02, .815), arm=(.092, .800), fore=(.172, .655), hand=(.238, .545), grip=(.258, .500), tip=(.272, .450), thigh=(.055, .490), calf=(.090, .290), foot=(.138, .065), toe=(.160, -.075, .015)),
    # She was running a marathon. One of the runners of the town, the forest edge and Zombie Waves.
    'marathoner': dict(src='runnerwoman', tall=1.72, hips=(0, .012, .515), spine=(0, .02, .575), chest=(0, .02, .655), neck=(0, .015, .835), head=(0, .0, .875), top=(0, .0, 1.0),
                       clav=(.02, .815), arm=(.090, .795), fore=(.175, .655), hand=(.240, .540), grip=(.262, .495), tip=(.275, .450), thigh=(.055, .485), calf=(.095, .285), foot=(.138, .065), toe=(.160, -.075, .015), legs=.425),
    # He cannot be killed. Tar runs down him, and his skirt of it hangs between his legs.
    'tarman': dict(src='tarman', tall=1.88, hips=(0, .050, .530), spine=(0, .060, .590), chest=(0, .045, .665), neck=(0, -.005, .845), head=(0, -.035, .885), top=(0, -.04, 1.0),
                   clav=(.025, .825), arm=(.125, .812), fore=(.179, .695), hand=(.242, .566), grip=(.263, .516), tip=(.271, .449), thigh=(.078, .495), calf=(.181, .325), foot=(.222, .069), toe=(.246, -.120, .015)),
    # He rode with the Grave-Taders. The brute of the first two levels.
    'biker': dict(src='biker', tall=2.12, hips=(0, .005, .510), spine=(0, .010, .575), chest=(0, .010, .655), neck=(0, -.005, .855), head=(0, -.022, .885), top=(0, -.02, 1.0),
                  clav=(.025, .825), arm=(.128, .800), fore=(.178, .655), hand=(.232, .545), grip=(.250, .500), tip=(.268, .442), thigh=(.062, .490), calf=(.100, .285), foot=(.143, .066), toe=(.153, -.065, .015)),
    # She floats over Mercy Gap and laughs, see src/view/cackler.ts. All of her nightgown hangs from her hips, and only what is inside it goes with her legs.
    'laugher': dict(src='cackler', faces='x', tall=1.72, hips=(0, .010, -.010), spine=(0, .015, .050), chest=(0, .015, .130), neck=(0, .012, .298), head=(0, .0, .345), top=(0, .0, .488),
                    clav=(.02, .285), arm=(.098, .272), fore=(.165, .155), hand=(.229, .052), grip=(.268, .000), tip=(.302, -.060), thigh=(.052, -.030), calf=(.094, -.215), foot=(.126, -.420), toe=(.140, -.085, -.475), chin=(-.050, .795), gown=(.02, -.235, .046), hair=.312),
    # What the matron gives birth to. It stands here, and crawls in the game. There are many of them and they are small, so it has fewer triangles.
    'baby': dict(src='crawler', tall=.92, hips=(0, .028, .380), spine=(0, .026, .440), chest=(0, .040, .520), neck=(0, .045, .655), head=(0, .030, .705), top=(0, .0, 1.0),
                 clav=(.03, .640), arm=(.118, .625), fore=(.192, .562), hand=(.258, .468), grip=(.274, .436), tip=(.286, .408), thigh=(.075, .350), calf=(.096, .228), foot=(.115, .058), toe=(.145, -.075, .015), chin=(-.040, .640), tris=12000, low=1500),
    # An office worker who falls off a roof of the city center.
    'jumper': dict(src='jumper', tall=1.80, hips=(0, .010, .510), spine=(0, .010, .575), chest=(0, .005, .655), neck=(0, .005, .845), head=(0, -.010, .880), top=(0, -.02, 1.0),
                   clav=(.02, .825), arm=(.108, .808), fore=(.190, .680), hand=(.246, .556), grip=(.259, .512), tip=(.267, .457), thigh=(.058, .490), calf=(.098, .295), foot=(.146, .060), toe=(.162, -.080, .015), chin=(-.045, .835)),
    # He rides a bike through the city center. The bag at his left side hangs from his hips.
    'courier': dict(src='courier', tall=1.80, hips=(0, .012, .515), spine=(0, .012, .580), chest=(0, .015, .660), neck=(0, -.005, .830), head=(-.012, -.025, .875), top=(-.015, -.03, 1.0),
                    clav=(.02, .815), arm=(.108, .795), fore=(.162, .612), hand=(.188, .487), grip=(.190, .436), tip=(.184, .368), thigh=(.056, .490), calf=(.090, .288), foot=(.112, .065), toe=(.126, -.080, .015), chin=(-.045, .835), bag=(.0, .158, .405, .605)),
    # Behind a shield in the city center.
    'riotcop': dict(src='riotcop', tall=1.92, hips=(0, .005, .520), spine=(0, .005, .580), chest=(0, .0, .660), neck=(0, .0, .840), head=(0, -.005, .875), top=(0, -.0, 1.0),
                    clav=(.02, .820), arm=(.115, .795), fore=(.193, .648), hand=(.253, .540), grip=(.262, .500), tip=(.262, .445), thigh=(.062, .490), calf=(.092, .295), foot=(.136, .075), toe=(.152, -.080, .015), chin=(-.045, .835)),
    # Somebody died in this costume. He hugs people in the city center. His file has almost two million triangles, far more than can be drawn.
    'teddy': dict(src='mascot', tall=2.05, hips=(0, .0, .400), spine=(0, .0, .480), chest=(0, .0, .575), neck=(0, .0, .725), head=(0, .0, .765), top=(0, .0, .99),
                  clav=(.03, .705), arm=(.140, .690), fore=(.225, .570), hand=(.290, .425), grip=(.312, .375), tip=(.325, .305), thigh=(.085, .335), calf=(.105, .200), foot=(.115, .085), toe=(.130, -.120, .03), chin=(-.080, .725), only=36000),
    # The brutes of every street. His apron hangs before and behind his legs.
    'butcher': dict(src='butcher', tall=2.1, hips=(0, .010, .515), spine=(0, .015, .580), chest=(0, .015, .660), neck=(0, .005, 0.855), head=(0, -.010, 0.885), top=(0, -.01, 1.0),
         clav=(.02, 0.825), arm=(.132, .800), fore=(.198, .690), hand=(.295, .560), grip=(.322, .512), tip=(.345, .450), thigh=(.070, .490), calf=(.118, .285), foot=(.165, .065), toe=(.190, -.080, .015), chin=(-.045, .855), skirt=(.310, .500)),
    # He still wears his helmet.
    'firefighter': dict(src='firefighter', tall=2.16, hips=(0, .010, .515), spine=(0, .015, .580), chest=(0, .015, .660), neck=(0, .005, 0.855), head=(0, -.010, 0.885), top=(0, -.01, 1.0),
         clav=(.02, 0.825), arm=(.142, .800), fore=(.215, .665), hand=(.285, .515), grip=(.305, .470), tip=(.328, .415), thigh=(.070, .490), calf=(.128, .305), foot=(.165, .070), toe=(.185, -.080, .015), chin=(-.045, .828)),
    # A footballer. The pads on his shoulders stand higher than his chin.
    'footballer': dict(src='footballer', tall=2.14, hips=(0, .010, .515), spine=(0, .015, .580), chest=(0, .015, .660), neck=(0, .005, 0.855), head=(0, -.010, 0.885), top=(0, -.01, 1.0),
         clav=(.02, 0.825), arm=(.155, .800), fore=(.240, .685), hand=(.340, .555), grip=(.365, .505), tip=(.390, .425), thigh=(.070, .500), calf=(.140, .320), foot=(.185, .075), toe=(.212, -.080, .015), chin=(-.045, .855), skull=0.05),
    # He drove a tow truck.
    'hick': dict(src='hick', tall=2.12, hips=(0, .010, .515), spine=(0, .015, .580), chest=(0, .015, .660), neck=(0, .005, 0.855), head=(0, -.010, 0.885), top=(0, -.01, 1.0),
         clav=(.02, 0.825), arm=(.135, .795), fore=(.204, .672), hand=(.293, .555), grip=(.320, .505), tip=(.345, .432), thigh=(.070, .490), calf=(.127, .297), foot=(.170, .070), toe=(.195, -.080, .015), chin=(-.045, .848)),
    # Runners of the town.
    'jogger': dict(src='jogger', tall=1.78, hips=(0, .010, .515), spine=(0, .015, .580), chest=(0, .015, .660), neck=(0, .005, 0.84), head=(0, -.010, 0.88), top=(0, -.01, 1.0),
         clav=(.02, 0.82), arm=(.100, .800), fore=(.180, .672), hand=(.243, .555), grip=(.262, .512), tip=(.278, .478), thigh=(.055, .490), calf=(.086, .320), foot=(.125, .070), toe=(.150, -.080, .015), chin=(-.045, .835), legs=0.455),
    # The paramedic.
    'paramedic': dict(src='paramedic', tall=1.74, hips=(0, .010, .515), spine=(0, .015, .580), chest=(0, .015, .660), neck=(0, .005, 0.84), head=(0, -.010, 0.88), top=(0, -.01, 1.0),
         clav=(.02, 0.82), arm=(.100, .800), fore=(.170, .675), hand=(.222, .565), grip=(.243, .520), tip=(.257, .480), thigh=(.058, .490), calf=(.095, .320), foot=(.135, .070), toe=(.155, -.080, .015), chin=(-.045, .835)),
    # He was taller than the rest.
    'basketballer': dict(src='basketballer', tall=1.94, hips=(0, .010, .515), spine=(0, .015, .580), chest=(0, .015, .660), neck=(0, .005, 0.84), head=(0, -.010, 0.88), top=(0, -.01, 1.0),
         clav=(.02, 0.82), arm=(.095, .800), fore=(.160, .657), hand=(.235, .530), grip=(.255, .487), tip=(.277, .440), thigh=(.055, .490), calf=(.100, .330), foot=(.135, .075), toe=(.168, -.080, .015), chin=(-.045, .835), legs=0.355),
    # He watched over the parking garage.
    'guard': dict(src='guard', tall=1.8, hips=(0, .010, .515), spine=(0, .015, .580), chest=(0, .015, .660), neck=(0, .005, 0.84), head=(0, -.010, 0.88), top=(0, -.01, 1.0),
         clav=(.02, 0.82), arm=(.100, .800), fore=(.175, .675), hand=(.250, .555), grip=(.268, .510), tip=(.281, .460), thigh=(.058, .490), calf=(.097, .305), foot=(.137, .065), toe=(.165, -.080, .015), chin=(-.045, .835)),
    # Walkers of the town. Her dress swings with her legs.
    'waitress': dict(src='waitress', tall=1.68, hips=(0, .010, .515), spine=(0, .015, .580), chest=(0, .015, .660), neck=(0, .005, 0.84), head=(0, -.010, 0.88), top=(0, -.01, 1.0),
         clav=(.02, 0.82), arm=(.090, .795), fore=(.165, .670), hand=(.232, .545), grip=(.250, .505), tip=(.275, .462), thigh=(.060, .490), calf=(.105, .305), foot=(.130, .065), toe=(.155, -.080, .015), chin=(-.045, .840), legs=0.315, skirt=(.305, .540)),
    # The youngest of them.
    'hoodie': dict(src='hoodie', tall=1.76, hips=(0, .010, .515), spine=(0, .015, .580), chest=(0, .015, .660), neck=(0, .005, 0.84), head=(0, -.010, 0.88), top=(0, -.01, 1.0),
         clav=(.02, 0.82), arm=(.100, .800), fore=(.160, .683), hand=(.232, .560), grip=(.250, .517), tip=(.275, .478), thigh=(.055, .490), calf=(.097, .310), foot=(.135, .070), toe=(.170, -.080, .015), chin=(-.045, .840)),
    # An office worker who lost a shoe.
    'office': dict(src='office', tall=1.68, hips=(0, .010, .515), spine=(0, .015, .580), chest=(0, .015, .660), neck=(0, .005, 0.84), head=(0, -.010, 0.88), top=(0, -.01, 1.0),
         clav=(.02, 0.82), arm=(.092, .800), fore=(.152, .680), hand=(.232, .560), grip=(.250, .517), tip=(.286, .475), thigh=(.055, .490), calf=(.100, .310), foot=(.142, .065), toe=(.165, -.080, .015), chin=(-.045, .830)),
    # He worked on cars.
    'mechanic': dict(src='mechanic', tall=1.8, hips=(0, .010, .515), spine=(0, .015, .580), chest=(0, .015, .660), neck=(0, .005, 0.84), head=(0, -.010, 0.88), top=(0, -.01, 1.0),
         clav=(.02, 0.82), arm=(.110, .800), fore=(.172, .685), hand=(.255, .565), grip=(.275, .520), tip=(.295, .465), thigh=(.060, .490), calf=(.110, .305), foot=(.155, .070), toe=(.185, -.080, .015), chin=(-.045, .825)),
    # The four clowns of the amusement park, who all sat in one small car.
    # His suit has red stripes.
    'clowna': dict(src='clowna', tall=1.62, hips=(0, 0.01, 0.505), spine=(0, 0.015, 0.561), chest=(0, 0.015, 0.635), neck=(0, 0.005, 0.8), head=(0, -0.01, 0.845), top=(0, -0.01, 1.0),
         clav=(.02, 0.795), arm=(0.095, 0.775), fore=(0.17, 0.655), hand=(0.243, 0.523), grip=(0.268, 0.475), tip=(0.292, 0.43), thigh=(0.055, 0.485), calf=(0.112, 0.315), foot=(0.14, 0.085), toe=(0.215, -0.09, 0.015), chin=(-0.045, 0.815)),
    # The fat one. Nobody ever laughed.
    'clownb': dict(src='clownb', tall=1.56, hips=(0, 0.01, 0.440), spine=(0, 0.015, 0.508), chest=(0, 0.015, 0.598), neck=(0, 0.005, 0.8), head=(0, -0.01, 0.84), top=(0, -0.01, 1.0),
         clav=(.02, 0.795), arm=(0.135, 0.775), fore=(0.218, 0.636), hand=(0.285, 0.52), grip=(0.317, 0.47), tip=(0.338, 0.405), thigh=(0.075, 0.42), calf=(0.132, 0.25), foot=(0.158, 0.1), toe=(0.25, -0.1, 0.02), chin=(-0.055, 0.805)),
    # The jester. Bells hang on her collar.
    'clownc': dict(src='clownc', tall=1.68, hips=(0, 0.01, 0.515), spine=(0, 0.015, 0.574), chest=(0, 0.015, 0.651), neck=(0, 0.005, 0.825), head=(0, -0.01, 0.865), top=(0, -0.01, 1.0),
         clav=(.02, 0.800), arm=(0.09, 0.78), fore=(0.16, 0.645), hand=(0.232, 0.53), grip=(0.258, 0.49), tip=(0.28, 0.44), thigh=(0.05, 0.5), calf=(0.09, 0.33), foot=(0.137, 0.07), toe=(0.19, -0.08, 0.015), chin=(-0.045, 0.835)),
    # Half of him has no skin left.
    'clownd': dict(src='clownd', tall=1.54, hips=(0, 0.01, 0.460), spine=(0, 0.015, 0.522), chest=(0, 0.015, 0.603), neck=(0, 0.005, 0.785), head=(0, -0.01, 0.825), top=(0, -0.01, 1.0),
         clav=(.02, 0.795), arm=(0.11, 0.775), fore=(0.222, 0.62), hand=(0.305, 0.5), grip=(0.332, 0.457), tip=(0.358, 0.41), thigh=(0.07, 0.44), calf=(0.118, 0.27), foot=(0.153, 0.1), toe=(0.235, -0.095, 0.02), chin=(-0.05, 0.79)),
    # Walks on stilts, which are models of their own. His coat has tails.
    'stiltman': dict(src='stiltman', tall=1.95, hips=(0, 0.01, 0.515), spine=(0, 0.015, 0.577), chest=(0, 0.015, 0.658), neck=(0, 0.005, 0.84), head=(0, -0.01, 0.885), top=(0, -0.01, 1.0),
         clav=(.02, 0.820), arm=(0.098, 0.8), fore=(0.143, 0.65), hand=(0.236, 0.523), grip=(0.263, 0.478), tip=(0.292, 0.412), thigh=(0.05, 0.49), calf=(0.095, 0.336), foot=(0.127, 0.065), toe=(0.165, -0.075, 0.015), chin=(-0.04, 0.86), skirt=(.290, .500)),
    # One of his own knives is still in his eye.
    'knifer': dict(src='knifer', tall=1.86, hips=(0, 0.01, 0.515), spine=(0, 0.015, 0.578), chest=(0, 0.015, 0.660), neck=(0, 0.005, 0.845), head=(0, -0.01, 0.885), top=(0, -0.01, 1.0),
         clav=(.02, 0.815), arm=(0.115, 0.795), fore=(0.205, 0.648), hand=(0.255, 0.56), grip=(0.279, 0.51), tip=(0.303, 0.452), thigh=(0.058, 0.49), calf=(0.115, 0.325), foot=(0.15, 0.065), toe=(0.185, -0.08, 0.015), chin=(-0.045, 0.86)),
    # The circus strongman.
    'strongman': dict(src='strongman', tall=2.2, hips=(0, 0.01, 0.500), spine=(0, 0.015, 0.567), chest=(0, 0.015, 0.654), neck=(0, 0.005, 0.85), head=(0, -0.01, 0.885), top=(0, -0.01, 1.0),
         clav=(.02, 0.820), arm=(0.152, 0.8), fore=(0.265, 0.65), hand=(0.302, 0.55), grip=(0.325, 0.49), tip=(0.348, 0.43), thigh=(0.075, 0.47), calf=(0.12, 0.315), foot=(0.165, 0.065), toe=(0.205, -0.085, 0.015), chin=(-0.045, 0.852), skull=.07, legs=.50),
    # She comes folded up in a box.
    'contortionist': dict(src='contortionist', tall=1.72, hips=(0, 0.01, 0.520), spine=(0, 0.015, 0.582), chest=(0, 0.015, 0.663), neck=(0, 0.005, 0.845), head=(0, -0.01, 0.885), top=(0, -0.01, 1.0),
         clav=(.02, 0.820), arm=(0.082, 0.8), fore=(0.146, 0.645), hand=(0.208, 0.537), grip=(0.229, 0.505), tip=(0.258, 0.445), thigh=(0.048, 0.5), calf=(0.087, 0.336), foot=(0.133, 0.075), toe=(0.162, -0.06, 0.012), chin=(-0.04, 0.86), legs=.35),
    # Went down in a copper helmet and came back up.
    'deepdiver': dict(src='deepdiver', tall=2.0, hips=(0, 0.01, 0.485), spine=(0, 0.015, 0.543), chest=(0, 0.015, 0.619), neck=(0, 0.005, 0.79), head=(0, -0.01, 0.825), top=(0, -0.01, 1.0),
         clav=(.02, 0.790), arm=(0.13, 0.77), fore=(0.236, 0.617), hand=(0.298, 0.497), grip=(0.317, 0.45), tip=(0.338, 0.405), thigh=(0.075, 0.455), calf=(0.115, 0.31), foot=(0.156, 0.065), toe=(0.196, -0.08, 0.015), chin=(-0.5, 0.8)),
    # Sells balloons. They are the game's own and tied to his hand.
    'balloonman': dict(src='balloonman', tall=1.78, hips=(0, 0.01, 0.510), spine=(0, 0.015, 0.573), chest=(0, 0.015, 0.654), neck=(0, 0.005, 0.84), head=(0, -0.01, 0.88), top=(0, -0.01, 1.0),
         clav=(.02, 0.815), arm=(0.115, 0.79), fore=(0.19, 0.672), hand=(0.265, 0.558), grip=(0.287, 0.518), tip=(0.302, 0.465), thigh=(0.062, 0.49), calf=(0.1, 0.3), foot=(0.138, 0.065), toe=(0.17, -0.075, 0.015), chin=(-0.045, 0.85)),
    # The four who worked at the docks. A forklift drove over this one.
    'cargo': dict(src='cargo', tall=1.82, hips=(0, 0.01, 0.495), spine=(0, 0.015, 0.557), chest=(0, 0.015, 0.636), neck=(0, 0.005, 0.82), head=(0, -0.01, 0.86), top=(0, -0.01, 1.0),
         clav=(.02, 0.805), arm=(0.145, 0.785), fore=(0.228, 0.645), hand=(0.3, 0.558), grip=(0.327, 0.522), tip=(0.352, 0.465), thigh=(0.075, 0.47), calf=(0.12, 0.3), foot=(0.158, 0.07), toe=(0.2, -0.08, 0.015), chin=(-0.05, 0.83)),
    # Ran the crane. Her braid hangs over one shoulder.
    'craneman': dict(src='craneman', tall=1.7, hips=(0, 0.01, 0.520), spine=(0, 0.015, 0.580), chest=(0, 0.015, 0.657), neck=(0, 0.005, 0.835), head=(0, -0.01, 0.875), top=(0, -0.01, 1.0),
         clav=(.02, 0.81), arm=(0.098, 0.79), fore=(0.175, 0.665), hand=(0.245, 0.578), grip=(0.267, 0.54), tip=(0.298, 0.492), thigh=(0.055, 0.505), calf=(0.1, 0.31), foot=(0.14, 0.07), toe=(0.175, -0.075, 0.015), chin=(-0.045, 0.86)),
    # The welder, with the mask up on his head and an apron down to his knees.
    'dockwelder': dict(src='dockwelder', tall=1.8, hips=(0, 0.01, 0.515), spine=(0, 0.015, 0.576), chest=(0, 0.015, 0.654), neck=(0, 0.005, 0.835), head=(0, -0.01, 0.87), top=(0, -0.01, 1.0),
         clav=(.02, 0.81), arm=(0.12, 0.785), fore=(0.205, 0.66), hand=(0.268, 0.575), grip=(0.287, 0.54), tip=(0.305, 0.48), thigh=(0.062, 0.49), calf=(0.113, 0.305), foot=(0.148, 0.07), toe=(0.185, -0.085, 0.015), chin=(-0.045, 0.84), skirt=(.385, .500)),
    # The old deckhand, whom something has bitten a hole in.
    'deckhand': dict(src='deckhand', tall=1.78, hips=(0, 0.01, 0.480), spine=(0, 0.015, 0.545), chest=(0, 0.015, 0.628), neck=(0, 0.005, 0.82), head=(0, -0.01, 0.86), top=(0, -0.01, 1.0),
         clav=(.02, 0.805), arm=(0.135, 0.785), fore=(0.2, 0.655), hand=(0.27, 0.565), grip=(0.288, 0.525), tip=(0.302, 0.465), thigh=(0.072, 0.455), calf=(0.12, 0.3), foot=(0.158, 0.085), toe=(0.195, -0.08, 0.015), chin=(-0.05, 0.83)),
    # Sells hot dogs in the city center. His cart is a thing of its own, see tripo_things.py.
    'frank': dict(src='hotdogman', tall=1.84, hips=(0, 0.01, 0.490), spine=(0, 0.015, 0.554), chest=(0, 0.015, 0.634), neck=(0, 0.005, 0.83), head=(0, -0.01, 0.87), top=(0, -0.01, 1.0),
         clav=(.02, 0.81), arm=(0.135, 0.785), fore=(0.205, 0.665), hand=(0.27, 0.56), grip=(0.292, 0.515), tip=(0.315, 0.465), thigh=(0.072, 0.465), calf=(0.12, 0.29), foot=(0.152, 0.07), toe=(0.19, -0.08, 0.015), chin=(-0.045, 0.835), skirt=(.360, .500)),
    # Walkers of the woods. The camper never got to put on both her socks.
    'camper': dict(src='camper', tall=1.66, hips=(0, 0.01, 0.495), spine=(0, 0.015, 0.560), chest=(0, 0.015, 0.641), neck=(0, 0.005, 0.84), head=(0, -0.01, 0.88), top=(0, -0.01, 1.0),
         clav=(.02, 0.815), arm=(0.12, 0.79), fore=(0.19, 0.665), hand=(0.25, 0.58), grip=(0.272, 0.54), tip=(0.298, 0.485), thigh=(0.068, 0.48), calf=(0.115, 0.31), foot=(0.145, 0.06), toe=(0.19, -0.1, 0.012), chin=(-0.04, 0.85)),
    # Four antler points went through her.
    'hiker': dict(src='hiker', tall=1.7, hips=(0, 0.01, 0.520), spine=(0, 0.015, 0.582), chest=(0, 0.015, 0.659), neck=(0, 0.005, 0.85), head=(0, -0.01, 0.885), top=(0, -0.01, 1.0),
         clav=(.02, 0.82), arm=(0.09, 0.795), fore=(0.155, 0.66), hand=(0.212, 0.55), grip=(0.232, 0.515), tip=(0.25, 0.475), thigh=(0.055, 0.5), calf=(0.09, 0.32), foot=(0.125, 0.075), toe=(0.16, -0.08, 0.015), chin=(-0.045, 0.86), legs=.45),
    # He shot what bit him, and then took his hand off, too late.
    'hunter': dict(src='hunter', tall=1.82, hips=(0, 0.01, 0.500), spine=(0, 0.015, 0.565), chest=(0, 0.015, 0.646), neck=(0, 0.005, 0.845), head=(0, -0.01, 0.88), top=(0, -0.01, 1.0),
         clav=(.02, 0.81), arm=(0.1, 0.79), fore=(0.16, 0.655), hand=(0.222, 0.56), grip=(0.245, 0.515), tip=(0.262, 0.475), thigh=(0.058, 0.48), calf=(0.095, 0.3), foot=(0.13, 0.075), toe=(0.155, -0.08, 0.015), chin=(-0.045, 0.845), handless=True),
    # He sat against a tree for too long.
    'ranger': dict(src='ranger', tall=1.86, hips=(0, 0.01, 0.490), spine=(0, 0.015, 0.552), chest=(0, 0.015, 0.629), neck=(0, 0.005, 0.82), head=(0, -0.01, 0.855), top=(0, -0.01, 1.0),
         clav=(.02, 0.795), arm=(0.12, 0.77), fore=(0.175, 0.66), hand=(0.255, 0.545), grip=(0.275, 0.5), tip=(0.298, 0.455), thigh=(0.06, 0.465), calf=(0.11, 0.3), foot=(0.145, 0.07), toe=(0.175, -0.08, 0.015), chin=(-0.035, 0.82), skull=.055),
    # The dead of Mercy Gap. He dug himself out with his bare hands.
    'coalminer': dict(src='coalminer', tall=1.86, hips=(0, 0.01, 0.48), spine=(0, 0.015, 0.545), chest=(0, 0.015, 0.628), neck=(0, 0.005, 0.83), head=(0, -0.01, 0.87), top=(0, -0.01, 1.0),
         clav=(.02, 0.815), arm=(0.1, 0.795), fore=(0.178, 0.64), hand=(0.244, 0.562), grip=(0.27, 0.5), tip=(0.3, 0.455), thigh=(0.066, 0.465), calf=(0.12, 0.3), foot=(0.153, 0.075), toe=(0.18, -0.08, 0.015), chin=(-0.045, 0.84)),
    # Half of his skull is an open hollow.
    'burgercook': dict(src='burgercook', tall=1.86, hips=(0, 0.01, 0.47), spine=(0, 0.015, 0.538), chest=(0, 0.015, 0.622), neck=(0, 0.005, 0.82), head=(0, -0.01, 0.86), top=(0, -0.01, 1.0),
         clav=(.02, 0.805), arm=(0.145, 0.785), fore=(0.21, 0.675), hand=(0.28, 0.57), grip=(0.3, 0.51), tip=(0.32, 0.465), thigh=(0.075, 0.46), calf=(0.125, 0.29), foot=(0.16, 0.065), toe=(0.19, -0.08, 0.015), chin=(-0.045, 0.825), skirt=(.385, .500)),
    # A dart board of holes, and a knife in her back.
    'barfly': dict(src='barfly', tall=1.7, hips=(0, 0.01, 0.505), spine=(0, 0.015, 0.568), chest=(0, 0.015, 0.648), neck=(0, 0.005, 0.835), head=(0, -0.01, 0.875), top=(0, -0.01, 1.0),
         clav=(.02, 0.815), arm=(0.09, 0.795), fore=(0.18, 0.66), hand=(0.243, 0.55), grip=(0.272, 0.5), tip=(0.287, 0.455), thigh=(0.058, 0.485), calf=(0.1, 0.306), foot=(0.13, 0.065), toe=(0.165, -0.08, 0.015), chin=(-0.045, 0.85)),
    # He came out to see what the noise was.
    'bathrobe': dict(src='bathrobe', tall=1.74, hips=(0, 0.01, 0.495), spine=(0, 0.015, 0.56), chest=(0, 0.015, 0.642), neck=(0, 0.005, 0.845), head=(0, -0.01, 0.885), top=(0, -0.01, 1.0),
         clav=(.02, 0.82), arm=(0.095, 0.79), fore=(0.18, 0.66), hand=(0.242, 0.578), grip=(0.272, 0.512), tip=(0.3, 0.468), thigh=(0.06, 0.475), calf=(0.09, 0.295), foot=(0.118, 0.06), toe=(0.155, -0.08, 0.015), chin=(-0.045, 0.855), skirt=(.306, .500)),
    # Runners of Mercy Gap. The clerk of the liquor store had a shotgun: one sees daylight through his waist.
    'robber': dict(src='robber', tall=1.78, hips=(0, 0.01, 0.485), spine=(0, 0.015, 0.55), chest=(0, 0.015, 0.635), neck=(0, 0.005, 0.845), head=(0, -0.01, 0.885), top=(0, -0.01, 1.0),
         clav=(.02, 0.82), arm=(0.09, 0.79), fore=(0.175, 0.655), hand=(0.22, 0.58), grip=(0.235, 0.52), tip=(0.252, 0.48), thigh=(0.058, 0.47), calf=(0.112, 0.285), foot=(0.15, 0.065), toe=(0.175, -0.08, 0.015), chin=(-0.045, 0.86)),
    # Every hole in her is as round as a ball.
    'softballer': dict(src='softballer', tall=1.68, hips=(0, 0.01, 0.52), spine=(0, 0.015, 0.582), chest=(0, 0.015, 0.66), neck=(0, 0.005, 0.85), head=(0, -0.01, 0.885), top=(0, -0.01, 1.0),
         clav=(.02, 0.82), arm=(0.085, 0.8), fore=(0.157, 0.675), hand=(0.217, 0.57), grip=(0.242, 0.52), tip=(0.268, 0.485), thigh=(0.052, 0.5), calf=(0.1, 0.31), foot=(0.135, 0.075), toe=(0.16, -0.08, 0.015), chin=(-0.045, 0.862)),
    # Runners of the woods. He fell out of the helicopter that lies in the field.
    'crewman': dict(src='crewman', tall=1.82, hips=(0, 0.01, 0.505), spine=(0, 0.015, 0.57), chest=(0, 0.015, 0.65), neck=(0, 0.005, 0.845), head=(0, -0.01, 0.88), top=(0, -0.01, 1.0),
         clav=(.02, 0.82), arm=(0.105, 0.8), fore=(0.186, 0.66), hand=(0.244, 0.56), grip=(0.264, 0.512), tip=(0.281, 0.48), thigh=(0.06, 0.485), calf=(0.112, 0.315), foot=(0.13, 0.068), toe=(0.17, -0.08, 0.015), chin=(-0.045, 0.852)),
    # She went in to put the fire out.
    'smokejumper': dict(src='smokejumper', tall=1.74, hips=(0, 0.01, 0.515), spine=(0, 0.015, 0.578), chest=(0, 0.015, 0.655), neck=(0, 0.005, 0.84), head=(0, -0.01, 0.88), top=(0, -0.01, 1.0),
         clav=(.02, 0.818), arm=(0.083, 0.795), fore=(0.152, 0.655), hand=(0.214, 0.553), grip=(0.234, 0.505), tip=(0.252, 0.468), thigh=(0.052, 0.495), calf=(0.1, 0.305), foot=(0.13, 0.07), toe=(0.155, -0.08, 0.015), chin=(-0.045, 0.85)),
    # Walkers of the sewers. The rats left him the bones of two fingers.
    'pipeman': dict(src='pipeman', tall=1.88, hips=(0, 0.01, 0.47), spine=(0, 0.015, 0.538), chest=(0, 0.015, 0.622), neck=(0, 0.005, 0.83), head=(0, -0.01, 0.87), top=(0, -0.01, 1.0),
         clav=(.02, 0.805), arm=(0.11, 0.785), fore=(0.195, 0.66), hand=(0.275, 0.553), grip=(0.298, 0.505), tip=(0.315, 0.46), thigh=(0.07, 0.455), calf=(0.12, 0.29), foot=(0.15, 0.06), toe=(0.18, -0.08, 0.015), chin=(-0.045, 0.835)),
    # His hood lies on his back.
    'hazmat': dict(src='hazmat', tall=1.8, hips=(0, 0.01, 0.495), spine=(0, 0.015, 0.56), chest=(0, 0.015, 0.642), neck=(0, 0.005, 0.85), head=(0, -0.01, 0.89), top=(0, -0.01, 1.0),
         clav=(.02, 0.815), arm=(0.113, 0.79), fore=(0.195, 0.67), hand=(0.245, 0.585), grip=(0.27, 0.53), tip=(0.288, 0.485), thigh=(0.065, 0.475), calf=(0.11, 0.29), foot=(0.145, 0.06), toe=(0.175, -0.08, 0.015), chin=(-0.045, 0.856)),
    # Cockroaches nest in his neck.
    'foreman': dict(src='foreman', tall=1.82, hips=(0, 0.01, 0.475), spine=(0, 0.015, 0.542), chest=(0, 0.015, 0.627), neck=(0, 0.005, 0.835), head=(0, -0.01, 0.875), top=(0, -0.01, 1.0),
         clav=(.02, 0.815), arm=(0.105, 0.79), fore=(0.186, 0.645), hand=(0.252, 0.537), grip=(0.275, 0.48), tip=(0.293, 0.42), thigh=(0.065, 0.46), calf=(0.11, 0.29), foot=(0.14, 0.06), toe=(0.175, -0.08, 0.015), chin=(-0.045, 0.84)),
    # Runners of the sewers. He found the live wire.
    'electrician': dict(src='electrician', tall=1.82, hips=(0, 0.01, 0.49), spine=(0, 0.015, 0.556), chest=(0, 0.015, 0.64), neck=(0, 0.005, 0.845), head=(0, -0.01, 0.885), top=(0, -0.01, 1.0),
         clav=(.02, 0.82), arm=(0.105, 0.8), fore=(0.183, 0.677), hand=(0.255, 0.553), grip=(0.283, 0.52), tip=(0.305, 0.485), thigh=(0.06, 0.475), calf=(0.115, 0.29), foot=(0.15, 0.06), toe=(0.18, -0.08, 0.015), chin=(-0.045, 0.852)),
    # An alligator took its share of his side on his first day.
    'trainee': dict(src='trainee', tall=1.74, hips=(0, 0.01, 0.495), spine=(0, 0.015, 0.56), chest=(0, 0.015, 0.642), neck=(0, 0.005, 0.845), head=(0, -0.01, 0.885), top=(0, -0.01, 1.0),
         clav=(.02, 0.82), arm=(0.098, 0.8), fore=(0.168, 0.685), hand=(0.24, 0.578), grip=(0.262, 0.537), tip=(0.278, 0.5), thigh=(0.06, 0.48), calf=(0.115, 0.3), foot=(0.143, 0.06), toe=(0.17, -0.08, 0.015), chin=(-0.045, 0.852)),
    # Walkers of the city center. A bus drove over the tourist.
    'tourist': dict(src='tourist', tall=1.78, hips=(0, 0.01, 0.475), spine=(0, 0.015, 0.539), chest=(0, 0.015, 0.622), neck=(0, 0.005, 0.84), head=(0, -0.01, 0.88), top=(0, -0.01, 1.0),
         clav=(.02, 0.810), arm=(0.11, 0.79), fore=(0.18, 0.69), hand=(0.25, 0.58), grip=(0.278, 0.53), tip=(0.307, 0.475), thigh=(0.062, 0.455), calf=(0.105, 0.3), foot=(0.13, 0.07), toe=(0.147, -0.08, 0.015), chin=(-0.05, 0.847)),
    # She worked in an office. Her mouth is torn open almost to the ears.
    'clerk': dict(src='clerk', tall=1.68, hips=(0, 0.01, 0.53), spine=(0, 0.015, 0.594), chest=(0, 0.015, 0.677), neck=(0, 0.005, 0.855), head=(0, -0.01, 0.893), top=(0, -0.01, 1.0),
         clav=(.02, 0.820), arm=(0.085, 0.8), fore=(0.154, 0.69), hand=(0.213, 0.575), grip=(0.24, 0.53), tip=(0.265, 0.48), thigh=(0.055, 0.51), calf=(0.095, 0.3), foot=(0.14, 0.055), toe=(0.155, -0.075, 0.012), chin=(-0.04, 0.863)),
    # The steering wheel of his taxi is pressed into his chest.
    'cabbie': dict(src='cabbie', tall=1.76, hips=(0, 0.01, 0.465), spine=(0, 0.015, 0.529), chest=(0, 0.015, 0.612), neck=(0, 0.005, 0.835), head=(0, -0.01, 0.875), top=(0, -0.01, 1.0),
         clav=(.02, 0.805), arm=(0.11, 0.785), fore=(0.197, 0.678), hand=(0.288, 0.58), grip=(0.32, 0.53), tip=(0.343, 0.475), thigh=(0.07, 0.45), calf=(0.11, 0.29), foot=(0.14, 0.07), toe=(0.157, -0.085, 0.015), chin=(-0.05, 0.838)),
    # She came for the evening show. One of her arms has no skin left.
    'theatergoer': dict(src='theatergoer', tall=1.68, hips=(0, 0.01, 0.52), spine=(0, 0.015, 0.584), chest=(0, 0.015, 0.667), neck=(0, 0.005, 0.852), head=(0, -0.01, 0.888), top=(0, -0.01, 1.0),
         clav=(.02, 0.810), arm=(0.085, 0.79), fore=(0.15, 0.675), hand=(0.225, 0.563), grip=(0.253, 0.53), tip=(0.278, 0.485), thigh=(0.057, 0.5), calf=(0.1, 0.3), foot=(0.142, 0.058), toe=(0.155, -0.07, 0.012), chin=(-0.04, 0.86)),
    # Runners of the city center.
    'cityjogger': dict(src='cityjogger', tall=1.8, hips=(0, 0.01, 0.515), spine=(0, 0.015, 0.579), chest=(0, 0.015, 0.662), neck=(0, 0.005, 0.845), head=(0, -0.01, 0.885), top=(0, -0.01, 1.0),
         clav=(.02, 0.820), arm=(0.1, 0.8), fore=(0.175, 0.68), hand=(0.24, 0.58), grip=(0.265, 0.535), tip=(0.288, 0.49), thigh=(0.058, 0.495), calf=(0.105, 0.3), foot=(0.137, 0.075), toe=(0.155, -0.08, 0.015), chin=(-0.055, 0.855)),
    # She danced in the theater. Her collarbone sticks out.
    'dancer': dict(src='dancer', tall=1.74, hips=(0, 0.01, 0.53), spine=(0, 0.015, 0.594), chest=(0, 0.015, 0.677), neck=(0, 0.005, 0.845), head=(0, -0.01, 0.883), top=(0, -0.01, 1.0),
         clav=(.02, 0.815), arm=(0.085, 0.795), fore=(0.15, 0.678), hand=(0.215, 0.58), grip=(0.24, 0.53), tip=(0.263, 0.475), thigh=(0.055, 0.515), calf=(0.1, 0.3), foot=(0.145, 0.06), toe=(0.163, -0.06, 0.012), chin=(-0.05, 0.853)),
    # Brutes of the city center. Concrete has set around one arm of this one.
    'builder': dict(src='builder', tall=2.14, hips=(0, 0.01, 0.49), spine=(0, 0.015, 0.554), chest=(0, 0.015, 0.637), neck=(0, 0, 0.855), head=(0, -0.025, 0.89), top=(0, -0.025, 1.0),
         clav=(.02, 0.830), arm=(0.155, 0.81), fore=(0.25, 0.685), hand=(0.327, 0.535), grip=(0.362, 0.48), tip=(0.393, 0.405), thigh=(0.075, 0.468), calf=(0.145, 0.32), foot=(0.187, 0.075), toe=(0.207, -0.09, 0.02), chin=(-0.055, 0.857)),
    # He kept the door of a nightclub.
    'bouncer': dict(src='bouncer', tall=2.14, hips=(0, 0.01, 0.475), spine=(0, 0.015, 0.539), chest=(0, 0.015, 0.622), neck=(0, -0.015, 0.855), head=(0, -0.05, 0.898), top=(0, -0.05, 1.0),
         clav=(.02, 0.825), arm=(0.178, 0.805), fore=(0.282, 0.695), hand=(0.355, 0.572), grip=(0.387, 0.51), tip=(0.412, 0.43), thigh=(0.088, 0.452), calf=(0.155, 0.298), foot=(0.195, 0.075), toe=(0.213, -0.09, 0.02), chin=(-0.09, 0.868)),
    # The matron of every level that has any.
    'mother': dict(src='matron', tall=1.84, hips=(0, .055, .335), spine=(0, .06, .41), chest=(0, .055, .50), neck=(0, .035, .685), head=(0, .01, .725), top=(0, .0, .84),
                   clav=(.03, .675), arm=(.150, .672), fore=(.268, .628), hand=(.390, .615), grip=(.431, .600), tip=(.480, .572), thigh=(.085, .305), calf=(.138, .200), foot=(.150, .062), toe=(.165, -.085, .02), belly=(.300, .360)),
}


def shrunk(a, n): k = a.shape[0] // n; return a.reshape(n, k, n, k, -1).mean((1, 3))


def fewer(p, f, uv, many):
    bpy.ops.object.select_all(action='DESELECT'); m = bpy.data.meshes.new('less'); m.from_pydata(p.tolist(), [], f.tolist()); m.uv_layers.new(name='UVMap').data.foreach_set('uv', uv.astype(np.float32).ravel()); o = bpy.data.objects.new('less', m); bpy.context.scene.collection.objects.link(o)
    o.select_set(True); bpy.context.view_layer.objects.active = o; o.modifiers.new('d', 'DECIMATE').ratio = many / len(f); bpy.ops.object.modifier_apply(modifier='d'); m = o.data; m.calc_loop_triangles(); told('from', len(f), 'triangles to', len(m.loop_triangles))
    q = np.array([v.co for v in m.vertices]); f = np.array([t.vertices[:] for t in m.loop_triangles]); u = np.empty(len(m.loops) * 2, np.float32); m.uv_layers[0].data.foreach_get('uv', u); uv = u.reshape(-1, 2)[np.array([t.loops[:] for t in m.loop_triangles])]; bpy.data.objects.remove(o); return q, f, uv


def handless(p, f, uv, base):
    """Takes off the right hand that Tripo3D made beside the bare bones of his forearm, and closes the flesh it grew out of."""
    n = base.shape[0]; mid, px = p[f].mean(1), np.clip((uv.mean(1) * n).astype(int), 0, n - 1); c = base[px[:, 1], px[:, 0]]; x, y, z = mid.T; past = .611 - .47 * (x + .22) - z; bone = (c[:, 1] - c[:, 2] > .07) & (z > .563)
    may = (x < -.165) & (past > 0) & ~bone & ((z < .563) | ((y > -.008) & (y < .036))); hand = may & (z < .53); seen = np.zeros(len(p), bool)
    while True:   # All that hangs on its fingers.
        seen[f[hand]] = True; more = may & seen[f].any(1)
        if (more == hand).all(): break
        hand = more
    flesh = uv[np.argmin(np.linalg.norm(mid - (-.205, .012, .618), axis=1) + 9 * (c[:, 0] < c[:, 1] * 2))].mean(0); f, uv = f[~hand], uv[~hand]; told('hand off', int(hand.sum()))
    e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]); own = set(map(tuple, e.tolist())); rim = np.array([a for a in e.tolist() if (a[1], a[0]) not in own and p[a[0], 0] < -.16 and .55 < p[a[0], 2] < .64]); told('rim', len(rim), np.round(p[rim[:, 0]].min(0), 3), np.round(p[rim[:, 0]].max(0), 3))
    # One middle for every ring that is open.
    go = {}; [go.setdefault(a, []).append(b) for a, b in rim.tolist()]; F, U = [], []
    while any(go.values()):
        a = next(k for k, v in go.items() if v); ring = [a]
        while go.get(ring[-1]): ring.append(go[ring[-1]].pop())
        m = p[ring].mean(0) + (-.002, 0, -.003); p = np.concatenate([p, m[None]]); F += [[ring[i + 1], ring[i], len(p) - 1] for i in range(len(ring) - 1)]; U += [[flesh] * 3] * (len(ring) - 1)
    f = np.concatenate([f, F]); uv = np.concatenate([uv, np.array(U, np.float32)]); used, back = np.unique(f, return_inverse=True); return p[used], back.reshape(-1, 3), uv


def make(name, who):
    LIB = os.path.join(HERE, 'library', who['src'], 'tripo'); bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=os.path.join(LIB, 'model.glb')); src = next(o for o in bpy.data.objects if o.type == 'MESH'); me = src.data
    p = np.array([src.matrix_world @ v.co for v in me.vertices]); f = np.array([q.vertices[:] for q in me.polygons]); uv = np.empty(len(me.loops) * 2, np.float32); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 3, 2)
    if who.get('faces') == 'x': p = np.stack([p[:, 1], -p[:, 0], p[:, 2]], 1)   # This file looks along the other axis.
    # Corners are doubled along the seams of the picture. The skin is one again without that.
    _, first, back = np.unique(np.round(p * 1e5).astype(int), axis=0, return_index=True, return_inverse=True); p = p[first]; f = back.reshape(-1)[f]; good = (f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2]); f, uv = f[good], uv[good]
    if 'only' in who: p, f, uv = fewer(p, f, uv, who['only'])
    arm3 = None
    if 'bag' in who:   # Bag and arm have grown together where they touch.
        x, y, z = p[f].mean(1).T; arm3 = (z > .34) & (z < .685) & (np.abs(y) < .055) & (x > np.interp(z, [.34, .43, .455, .49, .50, .598, .610, .64, .70], [.150, .155, .1665, .1665, .172, .143, .122, .108, .106])); both = np.intersect1d(f[arm3], f[~arm3]); both = both[p[both, 2] < .675]
        new = np.arange(len(p)); new[both] = len(p) + np.arange(len(both)); p = np.concatenate([p, p[both]]); f = np.where(arm3[:, None], new[f], f); arm3 = np.unique(f[arm3])
    size = {}
    def picture(end):
        i = next(i for i in bpy.data.images if end in i.name or i.name.startswith(OTHERWISE[end])); a = np.empty(i.size[0] * i.size[1] * 4, np.float32); i.pixels.foreach_get(a); size[end] = i.size[0]; return a.reshape(i.size[1], i.size[0], 4)[..., :3]
    base, bump, rm = picture('basecolor'), picture('normal'), picture('_rm')
    if 'handless' in who: p, f, uv = handless(p, f, uv, base)
    joints, tips = {b: Vector(who[b]) for b in ('hips', 'spine', 'chest', 'neck', 'head')}, {'head': Vector(who['top'])}
    for s, x in (('L', 1), ('R', -1)):
        for b in ('clav', 'arm', 'fore', 'hand', 'grip', 'tip', 'thigh', 'calf', 'foot'):
            a, z = who[b]; near = p[np.hypot(p[:, 0] * x - a, p[:, 2] - z) < .03]; near = near if len(near) else p[np.argsort(np.hypot(p[:, 0] * x - a, p[:, 2] - z))[:20]]; y = np.percentile(near[:, 1], (3, 97)).mean(); at = Vector((a * x, y, z))
            if b == 'tip': tips['grip' + s] = at
            else: joints[b + s] = at
        t = who['toe']; tips['foot' + s] = Vector((t[0] * x, t[1], t[2])); joints['clav' + s].y = joints['arm' + s].y
    grow = who['tall'] / np.ptp(p[:, 2]); low = p[:, 2].min(); p = (p - (0, 0, low)) * grow; joints, tips = ({k: Vector((v.x, v.y, v.z - low)) * grow for k, v in d.items()} for d in (joints, tips)); told(name, len(p), 'corners', len(f), 'triangles', 'joints', {k: [round(c, 2) for c in v] for k, v in joints.items() if k[-1] != 'R'})
    # What each bone moves, by the heat it would give off through the skin. In tenths, for the solver gives up on small parts.
    bones = list(P.BONES); at = {b: i for i, b in enumerate(bones)}; arm = bpy.data.objects.new('heat', bpy.data.armatures.new('heat')); skin = bpy.data.meshes.new('skin'); skin.from_pydata((p * 10).tolist(), [], f.tolist()); o = bpy.data.objects.new('skin', skin)
    for x in (arm, o): bpy.context.scene.collection.objects.link(x)
    after = {'hips': 'spine', 'spine': 'chest', 'chest': 'neck', 'neck': 'head', 'clav': 'arm', 'arm': 'fore', 'fore': 'hand', 'hand': 'grip', 'thigh': 'calf', 'calf': 'foot'}; bpy.context.view_layer.objects.active = arm; bpy.ops.object.mode_set(mode='EDIT')
    for b in bones: e = arm.data.edit_bones.new(b); e.head = joints[b] * 10; e.tail = (tips[b] if b in tips else joints[after[b]] if b in after else joints[after[b[:-1]] + b[-1]]) * 10
    bpy.ops.object.mode_set(mode='OBJECT'); o.select_set(True); arm.select_set(True); bpy.ops.object.parent_set(type='ARMATURE_AUTO'); w = np.zeros((len(p), len(bones))); group = {g.index: at[g.name] for g in o.vertex_groups}
    for v in skin.vertices:
        for g in v.groups: w[v.index, group[g.group]] = g.weight
    lost = w.sum(1) < .01; told('heat missed', int(lost.sum()))
    if lost.any():
        from mathutils.kdtree import KDTree
        ids = np.nonzero(~lost)[0]; kd = KDTree(len(ids)); [kd.insert(p[i], j) for j, i in enumerate(ids)]; kd.balance(); w[lost] = w[[ids[kd.find(v)[1]] for v in p[lost]]]
    w /= w.sum(1, keepdims=True); e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]); e = np.concatenate([e, e[:, ::-1]]); many = np.maximum(np.bincount(e[:, 0], minlength=len(p)), 1)[:, None]
    for _ in range(4): s = np.zeros_like(w); np.add.at(s, e[:, 0], w[e[:, 1]]); w = w * .5 + s / many * .5
    if 'belly' in who:   # It hangs over the legs and does not go along with them.
        a, b = (v * grow for v in who['belly']); t = step(a, b, p[:, 2]) * step(joints['hips'].y - .02, joints['hips'].y - .16, p[:, 1])
        for l in ('thighL', 'thighR'): q = w[:, at[l]] * t; w[:, at[l]] -= q; w[:, at['hips']] += q * .6; w[:, at['spine']] += q * .4
    if 'skirt' in who:   # It hangs from the hips, and each half goes with the leg behind it.
        a, b = (v * grow for v in who['skirt']); x, z = p[:, 0] / grow, p[:, 2]; t = step(b, a + (b - a) * .65, z) * step(a - .02 * grow, a, z); side = step(-.07, .07, x); hang = .3 * (1 - np.clip(np.abs(x) / .12, 0, 1)); q = np.zeros_like(w)
        q[:, at['hips']] = hang; q[:, at['thighL']] = (1 - hang) * side; q[:, at['thighR']] = (1 - hang) * (1 - side); hands = w[:, [at[b + s] for b in ('fore', 'hand', 'grip') for s in 'LR']].sum(1); t *= hands < .3; w = w * (1 - t[:, None]) + q * t[:, None]
    if 'gown' in who:   # It hangs from her hips, all but what is as close to the middle of a leg as that leg is thick.
        a, b, r = (v * grow for v in who['gown']); a -= low * grow; b -= low * grow; off = np.full(len(p), 9.); leg = np.zeros(len(p), int)
        for l in 'LR':
            u, v = (np.array(joints[k + l]) for k in ('thigh', 'calf')); k = np.clip(((p - u) @ (v - u)) / ((v - u) @ (v - u)), 0, 1.25); d = np.linalg.norm(p - u - k[:, None] * (v - u), axis=1); near = d < off; off[near] = d[near]; leg[near] = at['thigh' + l]
        # Her sleeves hang close to it, but only they go with her arms.
        sleeve = np.full(len(p), 9.)
        for l in 'LR':
            for m, n in (('arm', 'fore'), ('fore', 'hand'), ('hand', 'grip')):
                u, v = (np.array(joints[j + l]) for j in (m, n)); k = np.clip(((p - u) @ (v - u)) / ((v - u) @ (v - u)), 0, 1.6 if n == 'grip' else 1); sleeve = np.minimum(sleeve, np.linalg.norm(p - u - k[:, None] * (v - u), axis=1) + (0 if m != 'arm' else -.012 * grow))
        loose = step(.05 * grow, .07 * grow, sleeve) * step(.24 * grow - low * grow, .2 * grow - low * grow, p[:, 2]); arms = [at[b_ + s] for b_ in ('arm', 'fore', 'hand', 'grip') for s in 'LR']; freed = (w[:, arms] * loose[:, None]).sum(1); w[:, arms] *= 1 - loose[:, None]
        t = step(.04 * grow - low * grow, .13 * grow - low * grow, p[:, 2]); w[:, at['chest']] += freed * t; w[:, at['hips']] += freed * (1 - t)
        hands = w[:, [at[b_ + s] for b_ in ('arm', 'fore', 'hand', 'grip') for s in 'LR']].sum(1); t = step(a, a - .05 * grow, p[:, 2]) * step(b - .02 * grow, b, p[:, 2]) * step(r, r * 1.2, off) * (hands < .3); w = w * (1 - t[:, None]); w[:, at['hips']] += t
        t = step(.10 * grow - low * grow, .0 - low * grow, p[:, 2]); upper = [at[k] for k in ('spine', 'chest', 'neck', 'clavL', 'clavR')]; freed = w[:, upper].sum(1) * t; w[:, upper] *= 1 - t[:, None]; w[:, at['hips']] += freed   # No back bends the hem.
    if 'hair' in who: t = step(who['hair'] * grow - low * grow, (who['hair'] + .02) * grow - low * grow, p[:, 2]) * ((np.abs(p[:, 0]) > .045 * grow) | (p[:, 1] > .045 * grow)) * (np.abs(p[:, 0]) < .12 * grow); w = w * (1 - t[:, None]); w[:, at['head']] += t
    if 'bag' in who:   # It hangs beside his leg, and neither that nor his arm moves it.
        x, y, z = (p / grow).T; its = np.zeros(len(p), bool); its[arm3] = True; limb = [at[b] for b in ('clavL', 'armL', 'foreL', 'handL', 'gripL')]; a, b, c, d = who['bag']
        give = lambda js, t: [(lambda q: (w.__setitem__((slice(None), at[j]), w[:, at[j]] - q), w.__setitem__((slice(None), at['hips']), w[:, at['hips']] + q)))(w[:, at[j]] * t) for j in js]
        give(('clavL', 'armL', 'foreL', 'handL', 'gripL'), ~its & (x > a) & (x < b + .01) & (z < d + .01) & (z > c - .06)); give(('thighL', 'calfL'), ~its * (x > a) * (x < b + .02) * step(c - .06, c, z) * step(d + .03, d - .02, z) * np.maximum(step(.085, .11, np.abs(y - .012)), step(.10, .125, x)))
        rest = [i for i in range(len(bones)) if i not in limb]; w[np.ix_(its, rest)] = 0; w /= np.maximum(w.sum(1, keepdims=True), 1e-9)
    # The head is stiff, and so are the soles.
    only = lambda b: np.eye(len(bones))[at[b]]; mix = lambda b, t: w * (1 - t[:, None]) + only(b) * t[:, None]; z = p[:, 2]; w = mix('head', step(joints['head'].z - .01, joints['head'].z + .05, z) * (step(who['skull'] + .012, who['skull'] - .012, np.abs(p[:, 0]) / grow) if 'skull' in who else np.abs(p[:, 0]) < .2))
    if 'chin' in who: a, b = (v * grow for v in who['chin']); w = mix('head', step(a, a - .03, p[:, 1]) * step(b, b + .015, z) * (np.abs(p[:, 0]) < .1 * grow))
    for s, x in (('L', 1), ('R', -1)): w = mix('foot' + s, step(joints['foot' + s].z + .02, joints['foot' + s].z - .05, z) * (p[:, 0] * x > 0))
    w = np.where(w >= np.maximum(np.sort(w, 1)[:, -4][:, None], .01), w, 0); w /= w.sum(1, keepdims=True)
    if 'tris' in who:   # Fewer triangles, which keep their place on the pictures and what moves them.
        q, f, uv = fewer(p, f, uv, who['tris'])
        from mathutils.kdtree import KDTree
        kd = KDTree(len(p)); [kd.insert(v, i) for i, v in enumerate(p)]; kd.balance(); w = w[[kd.find(v)[1] for v in q]]; p, z = q, q[:, 2]
    # What it is made of, by colour and place: skin, cloth, leather or hair.
    n = base.shape[0]; t = np.clip((uv.mean(1) * n).astype(int), 0, n - 1); c = base[t[:, 1], t[:, 0]]; mid = p[f].mean(1); warm = c[:, 0] - c[:, 2]; high = mid[:, 2] > joints['neck'].z; bare = high | (np.abs(mid[:, 0]) > abs(joints['foreL'].x) + .02); kind = np.ones(len(f)); kind[bare | ((c[:, 0] - c[:, 1] > .1) & (warm > .08))] = 0; kind[mid[:, 2] < joints['footL'].z] = 2; kind[high & (mid[:, 2] > joints['head'].z + .08) & (mid[:, 1] > joints['head'].y - .02) & (c.max(1) < .45)] = 3
    if 'legs' in who: kind[(mid[:, 2] < who['legs'] * grow) & (kind == 1)] = 0   # Bare below that height.
    of = np.zeros((len(p), 4)); [np.add.at(of, (f[:, j], kind.astype(int)), 1) for j in range(3)]; told('skin, cloth, leather, hair', np.bincount(kind.astype(int)).tolist()); stuff = of.argmax(1)
    # As the game wants it.
    bpy.ops.wm.read_factory_settings(use_empty=True); rig = P.skeleton(name, joints, tips); plain = bpy.data.materials.new('person'); made = []
    for title in (name, *([name + '.mid'] if name in MANY and len(f) > CROWD else []), name + '.low'):
        m = bpy.data.meshes.new(title); m.from_pydata(p.tolist(), [], f.tolist()); m.polygons.foreach_set('use_smooth', [True] * len(f)); m.uv_layers.new(name='UVMap').data.foreach_set('uv', uv.ravel()); m.materials.append(plain); k = m.color_attributes.new('Kind', 'FLOAT_COLOR', 'POINT'); k.data.foreach_set('color', np.stack([stuff / 4, stuff * 0, stuff * 0, stuff * 0 + 1], 1).astype(np.float32).ravel()); m.color_attributes.active_color = k
        o = bpy.data.objects.new(title, m); bpy.context.scene.collection.objects.link(o)
        for j, b in enumerate(bones):
            g = o.vertex_groups.new(name=b)
            for v in np.nonzero(w[:, j])[0]: g.add([int(v)], float(w[v, j]), 'REPLACE')
        if title != name: bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o; o.modifiers.new('d', 'DECIMATE').ratio = (CROWD if title.endswith('.mid') else who.get('low', SHADOW)) / len(f); bpy.ops.object.modifier_apply(modifier='d')
        o.parent = rig; o.modifiers.new('Armature', 'ARMATURE').object = rig; made.append(o)
    bpy.ops.object.select_all(action='DESELECT'); [x.select_set(True) for x in (rig, *made)]; path = os.path.join(P.OUT, name + '.glb')
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_texcoords=True, export_normals=True, export_materials='NONE', export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_skins=True, export_animations=False, export_extras=False)
    # The game deepens every relief by 1.3, and reads it with green the other way.
    b = shrunk(bump, SIZE) * 2 - 1; b /= np.maximum(np.linalg.norm(b, axis=2, keepdims=True), 1e-6); relief = np.stack([b[..., 0] * .5 / 1.3 + .5, .5 - b[..., 1] * .5 / 1.3, shrunk(rm, SIZE)[..., 1]], -1); os.makedirs(os.path.join(P.OUT, name), exist_ok=True)
    told('glb', os.path.getsize(path) // 1024, 'KB, pictures', [P.save(os.path.join(P.OUT, name, k + '.webp'), px[::-1], 92) // 1024 for k, px in (('color', shrunk(base, SIZE)), ('relief', relief))], 'KB')
    if 'show' in sys.argv: bpy.ops.wm.save_as_mainfile(filepath=os.path.join(LIB, 'rig.blend'))


if __name__ == '__main__':
    for name in [n for n in sys.argv[sys.argv.index('--') + 1:] if n in WHO] if '--' in sys.argv else WHO: make(name, WHO[name])
