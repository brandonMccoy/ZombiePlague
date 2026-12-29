import { p, type LevelDef, type PropPlacement, type Rect } from './level';
import type { PropId } from './props';
import { DEN } from './ratden';
import { den } from './ratking';
import type { ZombieId } from './zombies';

/**
 * The fifth level: the sewers under the gas station of Mercy Gap, from the hole its boss left to where all the pipes meet, far to the east.
 * One main tunnel turns nine corners, and ends at a round chamber where its boss waits. What went on past them has fallen in or is shut. Side tunnels are dead ends with something in each.
 * Everything that is not listed as a tunnel is earth.
 */
/** Middles of the main tunnels, those from north to south first. */
const SHAFT = 64, OLD = -12, DEEP = 76, LAST = 150, FIRST = 0, SECOND = -56, THIRD = -112, FOURTH = -166, OUT = -118;
/** Metres from the middle of a main tunnel to its walls, and from the middle of its channel to the edge. */
const WALL = 6, WET = 2;
/** The middle of the round chamber, and where the last tunnel meets it. */
const DEEPEST = 224, END = DEEPEST - DEN.radius;

/** The corners of the route, from the start into the chamber. */
export const ROUTE: readonly (readonly [x: number, z: number])[] = [
  [0, FIRST], [SHAFT, FIRST], [SHAFT, SECOND], [OLD, SECOND], [OLD, THIRD], [DEEP, THIRD], [DEEP, FOURTH], [LAST, FOURTH], [LAST, OUT], [DEEPEST - 6, OUT],
];

const r = (x0: number, z0: number, x1: number, z1: number): Rect => ({ x0, z0, x1, z1 });
const flat = (z: number, x0: number, x1: number, wide = WALL) => r(x0, z - wide, x1, z + wide);
const upright = (x: number, z0: number, z1: number, wide = WALL) => r(x - wide, z0, x + wide, z1);

/** Every main tunnel runs on past its corner, up to whatever shuts it there. */
const MAINS: [way: typeof flat, at: number, from: number, to: number][] = [
  [flat, FIRST, -20, 84], [upright, SHAFT, -76, FIRST + WALL], [flat, SECOND, -32, SHAFT + WALL], [upright, OLD, THIRD - WALL, SECOND + WALL], [flat, THIRD, -32, 96],
  [upright, DEEP, -186, THIRD + WALL], [flat, FOURTH, DEEP - WALL, 168], [upright, LAST, FOURTH - WALL, -98], [flat, OUT, LAST - WALL, END],
];
/** Wide places of the main tunnel: a basin, a hall on pillars, and a second basin. */
const BASIN = r(8, -70, 34, -44), HALL = r(22, -126, 50, -98), SUMP = r(119, -178, 139, -156);
/** Dead ends: the way in, then the room. */
const SIDES: [Rect, Rect][] = [
  [r(30, -20, 38, -6), r(24, -32, 44, -20)], [r(70, -36, 84, -28), r(84, -42, 98, -24)], [r(18, -78, 26, -70), r(14, -88, 30, -78)], [r(-32, -88, -18, -80), r(-46, -92, -32, -76)],
  [r(58, -106, 66, -92), r(52, -92, 68, -80)], [r(108, -186, 116, -172), r(102, -200, 122, -186)], [r(156, -146, 170, -138), r(170, -152, 186, -134)],
];

/** Lamps along the north wall of a tunnel, or its west wall. */
const lampsX = (z: number, ...xs: number[]) => xs.map((x) => p('sewerlamp', x, z));
const lampsZ = (x: number, ...zs: number[]) => zs.map((z) => p('sewerlamp', x, z, 90));
const all = (prop: PropId, ...at: [x: number, z: number, rot?: number][]): PropPlacement[] => at.map(([x, z, rot]) => p(prop, x, z, rot));
const pack = (zombie: ZombieId, ...at: [x: number, z: number, facing?: number][]) => at.map(([x, z, facing]) => ({ zombie, x, z, ...(facing !== undefined && { facing }) }));

export const UNDERCITY: LevelDef = {
  goal: { reach: r(DEEPEST - 6, OUT - WALL, DEEPEST + 6, OUT + WALL), name: 'the round chamber' },
  den: den('The Rat King', DEEPEST, OUT),
  // The ghoul stands in for the brute. Matrons, bloaters, deer and dogs stay up in the streets.
  without: ['brute', 'matron', 'bloater', 'deer', 'dog'],
  sends: { rat: 1.6, runner: 1, ghoul: 0.7 },
  crew: 'sewer',
  headStart: 60,
  wake: 30,
  bounds: r(-50, -204, 242, 10),
  start: { x: 0, z: 0.5, facing: 90 },
  roads: [], sidewalks: [], lots: [], parks: [], buildings: [],

  sewer: {
    tunnels: [...MAINS.map(([way, at, from, to]) => way(at, from, to)), BASIN, HALL, SUMP, ...SIDES.flat()],
    channels: [
      flat(FIRST, -20, 84, WET), upright(SHAFT, -76, FIRST, WET), flat(SECOND, -32, SHAFT, WET), upright(OLD, THIRD, SECOND, WET), flat(THIRD, -32, 96, WET),
      upright(DEEP, -186, THIRD, WET), flat(FOURTH, DEEP, 168, WET), upright(LAST, FOURTH, -98, WET), flat(OUT, LAST, END, WET),
      r(14, -64, 28, -48), r(34, -124, 38, -100), r(123, -174, 135, -160), upright(34, -30, FIRST, 2), r(-44, -86, -12, -82),
    ],
    grates: [{ x: 22, z: 2 }, { x: 52, z: -1 }, { x: 63, z: -44 }, { x: 21, z: -57 }, { x: 91, z: -33 }, { x: -13, z: -98 }, { x: 36, z: -112 }, { x: 60, z: -86 }, { x: 77, z: -152 }, { x: 129, z: -167 }, { x: 112, z: -192 }, { x: 178, z: -143 }, { x: 151, z: -140 }, { x: 172, z: -118 }],
  },

  props: [
    // ---- under the gas station
    p('sewerhole', 0, 0), p('sewercave', -13, FIRST, 90), ...all('sewertrash', [-7, 4.4], [8, -4.6, 30]), p('hardhat', 6, 3.6, 40), p('toolcart', 11, 4, 12), p('sewerladder', 14, -6),
    // ---- the first tunnel
    p('sewerpump', 19, -4.8), p('barrel', 23, 4.6), p('sewercone', 24.6, 3), p('sewercone', 26.4, 4), p('cablereel', 28, 4.2), p('sewerpipe', 24, -6), p('railing', 49, 2.6), p('sewerbones', 55, -4.6, 20), p('barrel', 57.4, 4.6), p('sewerpipe', 53, -6), p('roachnest', 46, -4.2),
    ...lampsX(-6, 5, 18, 28, 42, 56), p('sewerfat', 75, FIRST, 90),
    // Its side tunnel.
    p('sewercolumn', 28.6, -26), p('sewercolumn', 39.4, -26), p('propane', 42.8, -21.2), p('sewertrash', 26, -22), p('sewerbones', 41, -29.6, 60), p('sewervalve', 25, -31.2), p('deadrats', 35, -23), p('sewerpipe', 34, -32), ...lampsX(-32, 29, 40),

    // ---- the shaft
    p('toolcart', 59.6, -14, 85), p('sewervalve', 68.8, -12, -90), p('railing', 61.4, -22, 90), p('barrel', 59.2, -31), p('sewertrash', 68, -24, 70), p('roachnest', 60, -40), p('sewerbones', 67.4, -47), p('deadrats', 60.4, -8, 40), p('sewerpipe', 58, -26, 90),
    ...lampsZ(58, -10, -20, -34, -48), p('sewergate', SHAFT, -67),
    // The store room.
    p('sewerpump', 87, -40.6), p('sewerpump', 90, -40.6), p('cablereel', 96, -26, 0), p('propane', 85.4, -25.6), p('toolcart', 90, -26, 5), p('sewertrash', 96.4, -39, 40), ...lampsX(-42, 88, 95), ...lampsX(-36, 77),

    // ---- the old tunnel, and the basin halfway
    p('sewerpipe', 54, -62), p('railing', 52, -53.4), p('sewertrash', 41, -52, 15), p('sewerbones', 47, -58.8), p('sewerbones', 41, -59, 80), p('deadrats', 38, -58),
    p('sewercolumn', 13, -65), p('sewercolumn', 29, -65), p('sewercolumn', 13, -48.4), p('sewercolumn', 29, -48.4), p('roachnest', 10.6, -67.4), p('roachnest', 31.4, -47.6), p('barrel', 32, -67.6), p('cablereel', 10, -46), p('sewerpump', 21, -45.4, 180), p('sewertrash', 31, -55, 80), p('sewerbones', 10, -52, 10),
    p('sewervalve', 1, -61, 0), p('toolcart', -2, -51.6, 6), p('barrel', 3.4, -51.2), p('sewerpipe', -2, -62), p('railing', -3, -59),
    ...lampsX(-62, 57, 44, 4, -4.8), ...lampsX(-70, 11, 31), p('sewerpipes', -23, SECOND, 90),
    // The room behind the basin.
    p('sewercolumn', 17.4, -83), p('sewercolumn', 26.6, -83), p('sewertrash', 28, -86, 20), p('propane', 15.4, -79.4), p('sewerpipe', 26, -88), ...lampsX(-88, 18),

    // ---- the tunnel nobody has kept up
    p('sewertrash', -16, -68, 80), p('cablereel', -8, -66), p('deadrats', -15.4, -74), p('barrel', -16.8, -77), p('roachnest', -8, -93), p('railing', -9.4, -82, 90), p('sewerbones', -16, -96, 30), p('sewervalve', -7.2, -104, -90), p('hardhat', -8, -73, 10), p('sewerpipe', -18, -72, 90),
    ...lampsZ(-18, -66, -76, -94, -104), p('sewercave', -23, THIRD, 90),
    // The room where somebody has eaten.
    ...all('sewerbones', [-40, -79.4], [-36.4, -89.4, 50], [-42, -89.6, 20]), p('sewertrash', -34.4, -77.6), p('sewercolumn', -37, -80), p('sewercolumn', -37, -88), ...lampsX(-92, -40), ...lampsX(-88, -25),

    // ---- the hall on pillars
    p('sewerpump', 2, -116.6), p('toolcart', 8, -107.6, 8), p('barrel', 12, -116.4), p('sewertrash', 15, -107.4, 30), p('sewerpipe', 6, -118), p('railing', -2, -109.4),
    ...[27, 31.6, 40.4, 45].flatMap((x) => [-120, -104].map((z) => p('sewercolumn', x, z))), p('roachnest', 24.4, -123.6), p('barrel', 24, -100), p('barrel', 48.4, -124), p('sewervalve', 42, -125.2), p('sewertrash', 30, -100, 0), p('sewerbones', 33, -116.6), p('sewerbones', 39.6, -117.4, 70), p('powerunit', 28, -125.1), p('cablereel', 45, -98.9),
    p('sewertrash', 55, -116.4), p('railing', 61, -114.6), p('deadrats', 68, -108, 30), p('barrel', 69, -116.8), p('sewerpipe', 58, -118),
    ...lampsX(-118, -8, 14, 53, 66), ...lampsX(-126, 33, 45), p('sewergate', 87, THIRD, 90),
    // The pump room.
    p('sewerpump', 54, -90.8), p('sewerpump', 57, -90.8), p('cablereel', 66.4, -82), p('propane', 53.4, -81.4), p('sewertrash', 66, -90, 0), ...lampsX(-92, 55), ...lampsZ(58, -99),

    // ---- the deep tunnel
    p('sewertrash', 72.4, -124, 70), p('cablereel', 80, -128), p('roachnest', 80, -139), p('railing', 73.4, -134, 90), p('barrel', 71.4, -142), p('sewerbones', 72.6, -150), p('toolcart', 80.4, -153, 88), p('sewerpipe', 70, -130, 90), p('hardhat', 79, -147),
    ...lampsZ(70, -122, -136, -148, -160), p('sewerfat', DEEP, -177),

    // ---- along the bottom, and the second basin
    p('sewervalve', 86, -171), p('sewerbones', 91, -169.4), p('sewerbones', 97, -169.6, 50), p('deadrats', 94, -168.6), p('sewertrash', 99, -161.6), p('barrel', 103, -161.2), p('sewerpipe', 100, -172), p('railing', 107, -163.4), p('toolcart', 114, -161.6, -10),
    p('sewercolumn', 122.4, -162.6), p('sewercolumn', 135.6, -162.6), p('sewercolumn', 122.4, -171.4), p('sewercolumn', 135.6, -171.4), p('roachnest', 121.4, -175.6), p('roachnest', 136.8, -159.2), p('barrel', 137.4, -176.4), p('sewerpump', 128, -176.8), p('sewertrash', 130, -157.6, 0), p('powerunit', 133, -177.1),
    ...lampsX(-172, 84, 104, 142), ...lampsX(-178, 124, 131), p('sewerpipes', 161, FOURTH, 90),
    // The larder.
    ...all('sewerbones', [105, -188.6], [118.4, -189, 40], [116, -196, 10], [107.4, -196.4, 70]), p('sewercolumn', 106, -193), p('sewercolumn', 118, -193), p('sewertrash', 104, -198, 20), p('propane', 120.6, -187.6), ...lampsX(-200, 107, 118),

    // ---- up again
    p('railing', 147.4, -152, 90), p('sewertrash', 154, -156, 80), p('barrel', 154.8, -150), p('roachnest', 146, -134), p('cablereel', 154, -132), p('sewerbones', 153.4, -126.6), p('sewerpipe', 144, -146, 90), p('toolcart', 146, -158.6, 80),
    ...lampsZ(144, -156, -140, -128), p('sewercave', LAST, -107),
    // The last store room.
    p('sewerpump', 173, -150.8), p('sewervalve', 183, -151.2), p('cablereel', 184, -136), p('propane', 171.4, -135.4), p('sewercolumn', 178, -143), p('toolcart', 176, -135.4), ...lampsX(-152, 176, 182), ...lampsX(-146, 163),

    // ---- to the outlet
    p('sewertrash', 163, -113.8, 0), p('barrel', 166, -122.8), p('roachnest', 173, -122), p('railing', 170, -115.2), p('sewercone', 178.6, -114), p('sewercone', 180, -115), p('cablereel', 182, -113.4), p('sewerbones', 184, -121, 30), p('sewerbones', 190.4, -121.4), p('deadrats', 187, -118), p('barrel', 194, -113.4), p('sewerpipe', 168, -124),
    ...lampsX(-124, 160, 178, 193),
    // What feeds the water of the chamber, their backs to its wall.
    ...[0, 60, 120].map((a) => { const t = (a * Math.PI) / 180; return p('powerunit', DEEPEST + Math.cos(t) * 14.1, OUT - Math.sin(t) * 14.1, a - 90); }),
  ],

  weapons: [
    { weapon: 'shotgun', x: 34, z: -29.4 },
    { weapon: 'flamethrower', x: 95, z: -33 }, // Before the first basin, where the nests are.
    { weapon: 'rifle', x: -40, z: -84 }, // In reach of him who sits there.
  ],
  caches: [
    { x: 22, z: -86 }, { x: 112, z: -190.4 },
  ],
  throwables: [
    { throwable: 'molotov', x: 16, z: 4 }, { throwable: 'frag', x: 27, z: -29.6 }, { throwable: 'ice', x: 60, z: -52 }, { throwable: 'molotov', x: 87, z: -27 }, { throwable: 'frag', x: 32, z: -61 }, { throwable: 'ice', x: 16, z: -86 },
    { throwable: 'molotov', x: -8, z: -99 }, { throwable: 'frag', x: 24, z: -106 }, { throwable: 'ice', x: 48.4, z: -112 }, { throwable: 'frag', x: 55, z: -83 }, { throwable: 'molotov', x: 73, z: -156 }, { throwable: 'ice', x: 110, z: -170.6 },
    { throwable: 'frag', x: 104, z: -190 }, { throwable: 'molotov', x: 137, z: -166 }, { throwable: 'frag', x: 180, z: -149 }, { throwable: 'ice', x: 158, z: -114.4 },
  ],
  items: [
    { item: 'ammo', x: 9, z: 4 }, { item: 'medkit', x: 52, z: 4.6 }, { item: 'ammo', x: 41, z: -22.4 }, { item: 'armor', x: 38, z: -30.6 }, { item: 'ammo', x: 68.4, z: -18 }, { item: 'medkit', x: 60, z: -28 },
    { item: 'ammo', x: 93, z: -26.4 }, { item: 'medkit', x: 96.6, z: -30 }, { item: 'ammo', x: 50, z: -51.4 }, { item: 'medkit', x: 21, z: -68.4 }, { item: 'ammo', x: 9.4, z: -60 }, { item: 'armor', x: 28.4, z: -80 }, { item: 'ammo', x: 15.4, z: -82 },
    { item: 'medkit', x: -7.6, z: -62 }, { item: 'ammo', x: -16, z: -91 }, { item: 'medkit', x: -34, z: -90 }, { item: 'ammo', x: -34, z: -80.4 }, { item: 'ammo', x: 4, z: -107.4 }, { item: 'medkit', x: 48, z: -108 }, { item: 'ammo', x: 29.6, z: -122.6 },
    { item: 'armor', x: 62, z: -82 }, { item: 'ammo', x: 60, z: -89 }, { item: 'medkit', x: 66, z: -85.6 }, { item: 'ammo', x: 79.6, z: -132.6 }, { item: 'medkit', x: 80.4, z: -157 }, { item: 'ammo', x: 90, z: -161.4 },
    { item: 'medkit', x: 120.6, z: -168 }, { item: 'ammo', x: 134, z: -157.6 }, { item: 'ammo', x: 120, z: -198 }, { item: 'medkit', x: 104, z: -186.9 }, { item: 'armor', x: 120.4, z: -194 }, { item: 'ammo', x: 154, z: -160.6 },
    { item: 'medkit', x: 184, z: -146 }, { item: 'ammo', x: 172, z: -148 }, { item: 'armor', x: 184.4, z: -140 }, { item: 'medkit', x: 146, z: -123 }, { item: 'ammo', x: 162, z: -121.6 }, { item: 'ammo', x: 186, z: -113.6 },
    // Along the wall of the chamber, for the fight.
    { item: 'allammo', x: DEEPEST - 8, z: OUT + 9.6 }, { item: 'allammo', x: DEEPEST + 8, z: OUT + 9.6 },
  ],

  zombies: [
    // The first tunnel: the crew that was down here when it began, then the first rats and the first nest.
    ...pack('walker', [17, 1], [24, -1], [33, 2], [38, -3], [52, 0]), ...pack('rat', [41, 3], [42.4, 4]), ...pack('runner', [58, -2]), ...pack('walker', [32, -22], [37, -27]), ...pack('tarman', [49, 1.5]), ...pack('rat', [42, -25], [41, -24]),
    // The shaft.
    ...pack('walker', [66, -14], [62, -20], [66, -31], [63, -46]), ...pack('gator', [64.4, -36]), ...pack('runner', [66, -42], [61, -50]), ...pack('rat', [67, -52], [66, -53.4], [68, -54], [66.8, -55]), ...pack('walker', [88, -31], [92, -37]), ...pack('ghoul', [92, -30]),
    // He sits on the north side, and the south side is out of his reach.
    ...pack('glutton', [44, -60.4, 0]), ...pack('walker', [51, -57]), ...pack('runner', [38, -54]),
    // The basin.
    ...pack('gator', [22, -50.4]), ...pack('walker', [27, -57], [20, -56], [15, -54], [11, -58]), ...pack('runner', [31, -61], [25, -46.6]), ...pack('ghoul', [12, -56]), ...pack('walker', [20, -81], [24, -84]), ...pack('rat', [18, -80], [19.4, -79.4], [25, -80], [23, -81]),
    ...pack('walker', [2, -56], [-5, -54]), ...pack('rat', [-6, -58], [-7.4, -57], [-8, -58.6], [-6, -60]),
    // The tunnel nobody has kept up.
    ...pack('walker', [-14, -70], [-10, -76], [-13, -88], [-10, -101]), ...pack('runner', [-9, -86], [-15, -102]), ...pack('ghoul', [-12, -92]), ...pack('gator', [-12, -106]), ...pack('glutton', [-43.6, -84, 60]), ...pack('rat', [-29, -83], [-30, -85], [-31, -84]),
    // The hall, with him in the middle of its north side.
    ...pack('walker', [2, -112], [9, -110], [14, -113], [18, -109]), ...pack('rat', [5, -114.4], [6.4, -115], [4, -115.6], [7, -113.6]), ...pack('glutton', [36, -120.4, 0]), ...pack('walker', [27, -112], [30, -107], [42, -111], [46, -115]), ...pack('runner', [33, -103], [47, -119]), ...pack('ghoul', [40, -107]), ...pack('gator', [36, -102]),
    ...pack('walker', [56, -112], [64, -110], [70, -113]), ...pack('runner', [60, -108]), ...pack('walker', [58, -85], [63, -88]), ...pack('rat', [60, -83], [61, -84], [62, -85.4], [59.6, -86.4]),
    // The deep tunnel.
    ...pack('walker', [74, -126], [78, -133], [75, -145], [77, -156]), ...pack('runner', [78, -144], [74, -152]), ...pack('gator', [76, -140]), ...pack('rat', [77, -161], [78, -162], [79, -160.6], [77.6, -163.4]), ...pack('ghoul', [75, -159]),
    // Along the bottom.
    ...pack('glutton', [94, -170.4, 0]), ...pack('walker', [88, -164], [100, -164.4], [107, -167], [115, -165]), ...pack('runner', [104, -168], [112, -163.4]),
    ...pack('gator', [129, -163], [130, -172]), ...pack('walker', [124, -166], [127, -168.6], [133, -166], [134, -174]), ...pack('runner', [137, -169], [126, -158.6]), ...pack('ghoul', [132, -169]), ...pack('rat', [124.6, -159], [125.8, -160], [124, -160.8], [126, -161.6]),
    ...pack('glutton', [112, -197.6, 0]), ...pack('walker', [109, -188], [115, -188.6]), ...pack('rat', [110, -180], [111.4, -181], [112.6, -180], [111, -182.4]),
    // Up again.
    ...pack('walker', [150, -160], [148, -148], [152, -143], [149, -129]), ...pack('runner', [153, -153], [152, -136]), ...pack('ghoul', [150, -138]), ...pack('rat', [148, -124], [149.4, -123], [150.6, -124.4], [149.6, -125.6]), ...pack('walker', [174, -141], [180, -139]), ...pack('ghoul', [181, -146]),
    // To the outlet.
    ...pack('walker', [160, -118], [167, -116.4], [176, -119], [181, -116.6], [190, -115]), ...pack('runner', [171, -119], [186, -116]), ...pack('gator', [165, -118], [193, -118]), ...pack('glutton', [187, -122.4, 0]), ...pack('ghoul', [179, -118], [196, -115.6]), ...pack('rat', [183, -118], [184.4, -119], [184, -117], [185.6, -118]),
  ],

  spawns: [
    // Behind the player, or out of the side tunnels and from in front of what shuts a corner.
    { x: -9, z: 0 }, { x: 34, z: -26 }, { x: 72, z: 0 }, { x: 33, z: 3 }, { x: 88, z: -32 }, { x: 64, z: -62 }, { x: 64, z: -28 }, { x: 54, z: -56 }, { x: 22, z: -74 }, { x: 20, z: -82 }, { x: 3, z: -56 }, { x: -19, z: -56 },
    { x: -12, z: -80 }, { x: -29, z: -84 }, { x: -18, z: -112 }, { x: 12, z: -112 }, { x: 36, z: -106 }, { x: 62, z: -98 }, { x: 58, z: -88 }, { x: 82, z: -112 }, { x: 76, z: -130 }, { x: 76, z: -171 }, { x: 76, z: -152 },
    { x: 104, z: -166 }, { x: 112, z: -180 }, { x: 112, z: -190 }, { x: 129, z: -166 }, { x: 156, z: -166 }, { x: 150, z: -148 }, { x: 163, z: -142 }, { x: 174, z: -144 }, { x: 150, z: -112 }, { x: 160, z: -118 }, { x: 180, z: -118 }, { x: 196, z: -118 },
  ],
};
