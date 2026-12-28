import { plaza } from './anchor';
import { city, CITY, type CityId } from './city';
import { b, p, type BuildingDef, type LevelDef, type PropPlacement, type Rect } from './level';
import { MARQUEE } from './marquee';
import type { PropId } from './props';
import type { Facing } from './town';
import type { ZombieId } from './zombies';

/**
 * The sixth level: up out of the sewers into the center of the great city, and on to the network that is still on the air.
 * A square, a long avenue, a building site, a police barricade, a row of theaters, and the plaza in front of the studio.
 * Streets are 22 m from wall to wall. What stands south of one is low, or it would hide it.
 */
const KERB = 6.5, WALL = 11;
/** Middles of the streets: those that run along x, and those that run along z. */
const AVENUE = -92, POLICE = -176, THEATERS = -222, SITE = 160, CORNER = 72, LAST = 164;
/** Front of the network. */
const STUDIO = { x: 164, z: -284 };

/** The corners of the route, from the manhole to the plaza. */
export const ROUTE: readonly (readonly [x: number, z: number])[] = [
  [0, 0], [15.5, -36], [15.5, AVENUE], [SITE, AVENUE], [SITE, POLICE], [CORNER, POLICE], [CORNER, THEATERS], [LAST, THEATERS], [LAST, -268],
];

/**
 * The way in, in seconds: the player climbs out of the manhole, the camera looks up at the towers, stays on the news, and comes back down.
 * `cut` is when the broadcast breaks off. Nothing else moves meanwhile.
 */
export const OPENING = { out: 1.8, up: 4.2, cut: 9.2, down: 10.4, ends: 12.2 } as const;
/** How far up the camera has turned: 0 is the view in play, and 1 is the news. */
export function looksUp(seconds: number | null): number {
  if (seconds === null) return 0;
  const { out, up, down, ends } = OPENING, k = seconds < down ? Math.min(1, Math.max(0, (seconds - out) / (up - out))) : Math.max(0, 1 - (seconds - down) / (ends - down));
  return k * k * (3 - 2 * k);
}
/** Where a press of the dodge button goes on: on the way down, from wherever the camera is by then. */
export function skipTo(seconds: number): number {
  const { out, up, down, ends } = OPENING;
  return seconds >= down ? seconds : ends - (ends - down) * Math.min(1, Math.max(0, (seconds - out) / (up - out)));
}

const r = (x0: number, z0: number, x1: number, z1: number): Rect => ({ x0, z0, x1, z1 });
/** Buildings side by side along x, from `x` on. A number is an alley that wide. `z` is the line of their fronts. */
function along(x: number, z: number, facing: 0 | 180, ...list: (CityId | number)[]): BuildingDef[] {
  return list.flatMap((o, i) => {
    if (typeof o === 'number') { x += o; return []; }
    const [wide, deep] = CITY[o].size, out = o === 'theater' ? MARQUEE : 0, at = x + wide / 2;
    x += wide;
    return [city(o, at, facing ? z + deep / 2 : z - deep / 2 + out, facing, i)];
  });
}
/** The same along z, from `z` northward. `x` is the line of their fronts. */
function upward(x: number, z: number, facing: 90 | -90, ...list: CityId[]): BuildingDef[] {
  return list.map((o, i) => {
    const [wide, deep] = CITY[o].size, at = z - wide / 2;
    z -= wide;
    return city(o, facing === 90 ? x - deep / 2 : x + deep / 2, at, facing as Facing, i + 1);
  });
}
/** Behind what can be seen. */
const back = (x0: number, z0: number, x1: number, z1: number, h = 3.8) => b(x0, z0, x1, z1, h, 0x4a4a50);

/** Shuts a street from wall to wall. The third piece stands behind the gap between the other two. */
function shut(x: number, z: number, way: 'N' | 'S' | 'E' | 'W', a: PropId, c: PropId, plug: PropId = 'barricade'): PropPlacement[] {
  const rot = { N: 0, S: 180, E: -90, W: 90 }[way], out = way === 'N' || way === 'W' ? -1 : 1, up = way === 'N' || way === 'S';
  return ([[a, -6, 0], [c, 6, 0], [plug, 0, 3.4]] as const).map(([prop, side, far]) => (up ? p(prop, x + side, z + out * far, rot) : p(prop, x + out * far, z + side, rot)));
}
const all = (prop: PropId, ...at: [x: number, z: number, rot?: number][]): PropPlacement[] => at.map(([x, z, rot]) => p(prop, x, z, rot));
const lampsX = (z: number, ...xs: number[]) => xs.map((x, i) => p('lamp', x, z + (i % 2 ? 7.4 : -7.4), i % 2 ? 180 : 0));
const lampsZ = (x: number, ...zs: number[]) => zs.map((z, i) => p('lamp', x + (i % 2 ? 7.4 : -7.4), z, i % 2 ? -90 : 90));
const pack = (zombie: ZombieId, ...at: [x: number, z: number, facing?: number][]) => at.map(([x, z, facing]) => ({ zombie, x, z, ...(facing !== undefined && { facing }) }));

const flat = (z: number, x0: number, x1: number) => ({ road: r(x0, z - KERB, x1, z + KERB), walks: [r(x0, z - WALL, x1, z - KERB), r(x0, z + KERB, x1, z + WALL)] });
const upright = (x: number, z0: number, z1: number) => ({ road: r(x - KERB, z0, x + KERB, z1), walks: [r(x - WALL, z0, x - KERB, z1), r(x + KERB, z0, x + WALL, z1)] });
const STREETS = [flat(AVENUE, -34, 183), upright(SITE, -187, -81), flat(POLICE, 49, 171), upright(CORNER, -233, -165), flat(THEATERS, 61, 175), upright(LAST, -262, -211)];

const NETWORK = plaza('The Anchorman', STUDIO.x, STUDIO.z), { lot, exit } = NETWORK;

export const MIDTOWN: LevelDef = {
  goal: { reach: NETWORK.leave, name: 'the network plaza' },
  plaza: NETWORK,
  opening: true,
  crew: 'city',
  // The street sends tourists, joggers and the odd courier. The rest stand where they belong.
  without: ['matron', 'crawler', 'deer', 'gator', 'roaches', 'rat', 'ghoul', 'glutton', 'bloater'],
  sends: { runner: 1, courier: 0.9, riot: 0.5 },
  headStart: 70,
  wake: 30,
  bounds: r(-34, NETWORK.leave.z0, 198, 22),
  start: { x: 0, z: -1.2, facing: 180 },
  wide: [{ ...r(20, -103, 149, -81), distance: 26 }],

  roads: [r(-14, -40, 14, 22), r(9, -87, 22, -40), r(-22, -87, -9, -40), ...STREETS.map((s) => s.road)],
  sidewalks: [r(-22, -46, 22, 14), ...STREETS.flatMap((s) => s.walks)],
  lots: [{ ...lot, plain: true }],
  parks: [r(134, -340, 230, -284)],
  gravel: [r(122, -150, 149, -122)],
  // Trees of the park, on both sides of the path that leads into it.
  wild: [r(exit.x1, NETWORK.leave.z0, 198, exit.z), r(169, NETWORK.leave.z0, exit.x0, exit.z - 16)],

  buildings: [
    // The square, west and east, and the tower with the news in the middle.
    ...upward(-22, 14, 90, 'flagship', 'ledwall', 'corner', 'grandhotel', 'corner'), ...upward(22, 14, -90, 'grandhotel', 'corner', 'ledwall', 'flagship', 'corner'),
    city('newstower', 0, -56), back(-9, -81, 9, -66),
    ...along(-34, 14, 180, 'lowroof', 'lowroof'), ...along(6, 14, 180, 'lowroof', 'lowroof'),
    // Between the square and the avenue.
    ...upward(-22, -46, 90, 'lobby', 'corner'), ...upward(22, -46, -90, 'lobby', 'corner'),
    ...along(-36, -81, 180, 'lowroof'), ...along(22, -81, 180, ...Array<CityId>(11).fill('lowroof')), back(176, -81, 198, -73), back(34, -73, 198, -61, 6),
    // The avenue's north side, with three alleys.
    ...along(-34, -103, 0, 'lobby', 'flagship', 'ledwall', 'boutique', 5, 'flagship', 'corner', 'grandhotel', 4, 'boutique', 'ledwall', 'lobby', 4, 'corner', 'flagship', 'boutique'), back(-34, -127, 122, -115),
    // The building site. In the west it opens onto a lot.
    ...upward(122, -127, 90, 'steelframe'), back(122, -122, 149, -115), back(110, -127, 122, -122), back(110, -150, 122, -145), back(61, -157, 149, -150),
    ...upward(171, -103, -90, 'steelframe', 'lobby', 'steelframe', 'flagship', 'grandhotel'),
    // The barricade: its south side, and its north side with two alleys.
    ...along(61, -165, 180, ...Array<CityId>(6).fill('lowroof')), back(145, -165, 149, -157), back(49, -165, 61, -157),
    ...along(83, -187, 0, 'flagship', 4, 'corner', 'lobby', 4, 'boutique', 'ledwall', 'corner', 'lobby'), back(83, -203, 183, -199),
    // North to the theaters.
    ...upward(61, -187, 90, 'flagship', 'ledwall', 'lobby'),
    ...along(83, -211, 180, ...Array<CityId>(7).fill('lowroof')),
    ...along(49, -233, 0, 'theater', 'corner', 'theater', 4, 'theater', 'corner', 'theater', 'boutique'), back(76, -249, 94, -243.3), back(94, -249, 98, -246), back(98, -249, 141, -243.3),
    ...upward(175, -211, -90, 'lobby', 'corner', 'boutique'),
    // In front of the plaza everything is low.
    back(141, -262, 153, -245, 3.6), back(153, -262, 158, -257, 3.6), back(170, -262, 175, -257, 3.6), back(175, -262, 187, -248, 3.6),
    // Round the plaza. The window of the studio has 5 m of room behind it.
    ...upward(lot.x0, lot.z1, 90, 'ledwall', 'boutique'), ...upward(lot.x1, lot.z1, -90, 'boutique', 'ledwall'),
    ...[back(134, NETWORK.leave.z0, STUDIO.x - 5, STUDIO.z, 14), back(STUDIO.x + 5, STUDIO.z - 16, exit.x0, STUDIO.z, 14), back(STUDIO.x - 5, NETWORK.leave.z0, STUDIO.x + 5, STUDIO.z - 5, 14)].map((o) => ({ ...o, look: 'studio' as const, facing: 0 as const })),
  ],

  props: [
    // ---- what shuts the streets, in the order the player meets it
    p('taxijam', 0, 17.4, 180), p('dumpster', -5.6, 16.4, 90), p('dumpster', 5.6, 16.4, 90),
    p('screenfall', -15.5, -51, 0), p('dumpster', -21.3, -50, 90), p('dumpster', -9.7, -50, 90),
    ...shut(-2, AVENUE, 'W', 'taxijam', 'scaffoldfall'), ...shut(177, AVENUE, 'E', 'roadblock', 'taxijam'),
    ...shut(55, POLICE, 'W', 'roadblock', 'roadblock'),

    // ---- the square: everybody left in a hurry
    p('openmanhole', 0, 0),
    ...all('taxi', [-6.5, -8, 72], [5.8, -14, 104], [-10.6, 5, 95], [8.6, 6.4, 80], [-3.4, -26, 160], [10.4, -29.6, 25]), p('bus', -9, -19.6, 82), p('burntcar', 2.6, -33.6, 12), p('police', 9.8, -21.4, 60),
    ...all('newsstand', [-18.4, -4], [18.6, -14]), ...all('subway', [-18, -36]), ...all('adkiosk', [-15.8, 8], [16, 2], [-16, -26], [16.4, -26]), ...all('steampipe', [-1.6, -19], [6.2, -2.6]),
    ...all('cafeset', [18.6, 8.6, 20], [18.4, -5.4, -15], [-19, -15.6, 40]), ...all('luggage', [-7.4, 1.6, 30], [3.8, -7.4, 110], [-14.8, -12], [12, -36]), ...all('shoppingbags', [-15.4, -1, 20], [14.8, -9.4], [7.6, -40.6]),
    ...all('trafficlight', [-14.8, -40.8], [14.8, -41.6]), ...all('newsbox', [-20.8, 4, 90], [20.8, -21, -90]), ...all('trashcan', [-15, -20], [15.2, 11]), ...all('planter', [-4, -45.4], [4, -45.4]), p('crowdfence', -2.6, -41.6, 8), p('crowdfence', 1.2, -41.4, -6),
    ...all('lamp', [-14.8, 0, 90], [14.8, -17, -90], [-14.8, -31, 90], [14.8, -34, -90]),
    p('powerunit', -20.9, -28.4, 90), p('barrel', 11.8, -13),
    // Round the tower to the avenue.
    p('taxi', 13.4, -52, 84), p('sedan', 18.8, -63, 98), p('trash', 21, -57), p('burntcar', 13, -72.4, 66), ...all('newsbox', [21.2, -48.4, -90]), ...all('cone', [17, -57], [15.6, -58.4]),
    p('fueldrum', 17.6, -73.6), p('barrel', 11, -61.4), p('lamp', 9.7, -56, 90), p('lamp', 21.3, -70, -90),

    // ---- the avenue: long and open, so that those on bikes have room
    ...all('busstop', [36, -100.4], [86, -100.4], [128, -100.4]), ...all('busstop', [60, -83.4, 180], [106, -83.4, 180]),
    ...all('taxi', [33, -88, 6], [55, -96, 172], [78.4, -88.4, -14], [101, -95.4, 8], [139.6, -88, 176]), p('sedan', 44.6, -94.8, -10), p('bus', 69, -95.6, 3), p('burntcar', 92, -89.6, 28), p('ambulance', 116.6, -89.4, -8), p('sedan', 126, -95.2, 12), p('burntcar', 147.6, -95, 40),
    ...all('newsbox', [30, -102.2], [80.6, -102.2], [136.4, -102.2], [48.6, -82, 180], [95, -82, 180]), ...all('trashcan', [40.4, -99.4], [90.4, -99.4], [124, -99.6], [56, -84.4], [110.4, -84.6]),
    ...all('planter', [52, -99.6], [60, -99.6], [100, -99.6], [74, -84.2], [120, -84.2]), ...all('adkiosk', [46, -99.4], [74.6, -99.4], [106.4, -99.4], [142, -99.4]), ...all('subway', [142, -83, 180]), p('newsstand', 118.6, -101.2), p('newsstand', 86.4, -82.8, 180),
    ...all('cafeset', [31.4, -83.4], [102.4, -99.4, 15], [132.4, -83, 30]), ...all('steampipe', [62, -90.4], [110.6, -93.6]), ...all('shoppingbags', [38.6, -101.6], [58.4, -101.4], [101, -83.4], [123, -101.6]), ...all('luggage', [64, -100.4], [90, -84.4]),
    ...all('hydrant', [66, -85.2], [112, -99]), ...all('trash', [24.4, -108], [68, -112], [112.4, -107.6]), p('crate', 25.8, -106.4, 12), p('crate', 66.9, -108.2, 30), p('dumpster', 113.2, -110.8, 90),
    ...lampsX(AVENUE, 28, 50, 72, 94, 116, 136), ...all('trafficlight', [8.4, -99.2], [22.6, -84.8], [152.2, -84.8], [167.8, -99.2]),
    p('barrel', 47, -90.6), p('barrel', 47.8, -91.2), p('propane', 80.8, -94.6), p('fueldrum', 97.6, -91.6), p('barrel', 122.4, -92.6), p('fueldrum', 144, -91.6), ...all('powerunit', [55.6, -102.15], [131, -102.15]),

    // ---- the building site
    p('mixer', 163.6, -110.4, 84), ...all('scaffold', [169.8, -116, 90], [169.8, -124, 90], [150.6, -106, 90], [169.8, -146, 90]), ...all('hoarding', [149.1, -118.9, 90], [149.1, -152.8, 90], [149.1, -159, 90]),
    ...all('ibeams', [155.4, -118.6, 14], [163.4, -132.4, 95], [131, -128.4, 4], [138, -146, -8]), ...all('bricks', [152.4, -127, 10], [166.6, -139.6, 30], [127, -136, 80], [143.8, -135, 20], [155, -148]), ...all('portaloo', [126, -147.8, 40], [128, -148.4, 10], [169.9, -134.4, -90]),
    ...all('cone', [157, -103.4], [160.4, -104], [163.8, -103.2], [154, -141], [156, -140.4]), ...all('barrier', [159, -122, 6], [152.6, -136, 84], [164.4, -151.6, -8], [154.6, -160, 12]), p('container', 141.6, -125.2, 4), p('sedan', 156.8, -155.4, 80),
    ...all('sawhorse', [161.4, -143.6, 14], [157.8, -129.2, -10]), p('floodlight', 166.8, -127.4, -110), p('floodlight', 124, -124, 45), ...lampsZ(SITE, -112, -131, -150),
    p('propane', 160, -118), p('barrel', 154.4, -132.4), p('barrel', 165.6, -145), p('fueldrum', 135.4, -138.4), p('propane', 147, -129.6), p('powerunit', 123.2, -132, 90),

    // ---- the barricade of the police, where it did not hold
    p('riotvan', 141.4, -171.6, 24), p('riotvan', 128.4, -180.6, -12), p('riotvan', 104, -172, 8), p('riotvan', 91.6, -180.4, 160), ...all('police', [149.4, -181, 40], [116.6, -172.4, 170], [78, -181.2, 70]),
    ...all('quarantine', [120.6, -167.8, 180], [96.4, -184.2]), ...all('sandbags', [136, -176.6, 88], [136.2, -179.4, 94], [111.4, -178, 90], [111.2, -175.2, 86], [86.6, -174, 92]), ...all('barrier', [146, -176, 80], [123.4, -175.4, 10], [100, -178, 84], [84, -170, 30]),
    ...all('crowdfence', [134, -168.2, 6], [131.2, -168, -4], [107, -184, 90], [88.6, -168.4]), ...all('floodlight', [151.6, -168.2, -150], [115.6, -185, 20], [80.6, -167.6, 150]), ...all('trash', [101.2, -192], [132, -190.4]), p('crate', 100, -188.8), p('burntcar', 160.4, -173.6, 15), p('firebarrel', 119.4, -183.4),
    ...lampsX(POLICE, 146, 124, 106, 86), p('fueldrum', 126.6, -173.4), p('barrel', 107.6, -181), p('barrel', 95.4, -174.4), p('propane', 133.4, -183.4), p('fueldrum', 82, -176.4), p('powerunit', 109.4, -186.15), p('powerunit', 150, -186.15),
    // North to the theaters.
    p('taxi', 69, -196, 84), p('ambulance', 75.6, -204, 100), p('sedan', 68.4, -210.4, 70), p('barrier', 74, -192.6, 10), p('barrel', 72, -200.4), p('newsbox', 82, -194, -90), p('busstop', 63.2, -203.6, 90), p('trashcan', 80, -209), ...lampsZ(CORNER, -192, -206),

    // ---- the theaters: the last show let out late
    ...all('ticketbooth', [90, -231.9], [113.6, -231.9], [140.6, -231.9]), ...all('taxi', [86.6, -219, 8], [104.4, -225.4, 175], [127.6, -218.6, -12], [146.4, -225, 20]), p('burntcar', 96.4, -221.6, 40), p('sedan', 117, -225, -8), p('bus', 135.6, -223.6, 6), p('newsvan', 157.4, -219.4, 30),
    ...all('crowdfence', [98.6, -229.2, 90], [106, -229.6, 4], [119.4, -229.4, -5], [130.8, -229.2, 90], [146, -230, 6]), ...all('newsbox', [100.8, -212.2, 180], [138, -212.2, 180]), ...all('trashcan', [92.6, -214], [124, -214.2], [150, -230.4]), ...all('planter', [110, -213.6], [144, -213.6]),
    ...all('adkiosk', [86, -214], [116.6, -214], [154.8, -213.8]), ...all('cafeset', [104.4, -213, 10], [131, -213]), ...all('steampipe', [91, -224.4], [122.6, -221]), ...all('shoppingbags', [87.6, -229.6], [109, -231], [136.8, -230]), ...all('trash', [96, -240], [168, -231]),
    ...all('lamp', [81, -214.8, 180], [97, -214.8, 180], [113, -214.8, 180], [129, -214.8, 180], [147, -214.8, 180]), ...all('trafficlight', [63.6, -229.2], [80.4, -214.8]), p('crate', 97, -237.4),
    p('barrel', 100.6, -219), p('propane', 110.4, -222.4), p('fueldrum', 123.6, -225), p('barrel', 141.6, -218), p('barrel', 152.8, -223.6), p('powerunit', 121.4, -232.15), p('powerunit', 72, -232.15),
    // Up to the plaza.
    p('newsvan', 159, -242, 82), p('sedan', 168.6, -237, 96), p('barrier', 164.4, -247, 6), p('sandbags', 160.4, -251.6), p('sandbags', 168, -252, 4), p('crowdfence', 155.6, -249, 90), p('floodlight', 172.4, -254.4, -150), p('adkiosk', 172, -244), p('trash', 155, -254), ...lampsZ(LAST, -237, -249),
    p('barrel', 163.6, -243.4), p('powerunit', 153.85, -233.6, 90),

    // ---- beside the path into the park
    p('lamp', 178.1, -288, 90), p('lamp', 183.9, -296, -90),
  ],

  jumpers: [
    { x: 11, z: -40, near: 9 }, { x: 17, z: -66, near: 9 },
    { x: 58, z: -92.6, near: 10 }, { x: 109, z: -88, near: 10 },
    { x: 158, z: -115, near: 9 }, { x: 161, z: -124.6, near: 9 }, { x: 155, z: -123, near: 8 }, { x: 134, z: -134, near: 9 }, { x: 160.6, z: -137.6, near: 9 }, { x: 158, z: -146, near: 9 }, { x: 163, z: -157, near: 9 },
    { x: 72, z: -207, near: 9 }, { x: 101, z: -216, near: 9 }, { x: 132, z: -227.4, near: 9 }, { x: 164, z: -228, near: 9 },
  ],

  weapons: [
    { weapon: 'shotgun', x: 24.4, z: -112 }, { weapon: 'smg', x: 68, z: -106 }, { weapon: 'rifle', x: 125.4, z: -141 }, { weapon: 'flamethrower', x: 101, z: -195.4 },
  ],
  caches: [
    { x: 96, z: -243.6 },
  ],
  throwables: [
    { throwable: 'molotov', x: -19, z: 11 }, { throwable: 'frag', x: 20.6, z: -36 }, { throwable: 'ice', x: 10.6, z: -67 },
    { throwable: 'molotov', x: 25, z: -104.6 }, { throwable: 'ice', x: 50, z: -101.4 }, { throwable: 'frag', x: 67.4, z: -114 }, { throwable: 'ice', x: 98, z: -84.4 }, { throwable: 'frag', x: 111.6, z: -113.6 }, { throwable: 'molotov', x: 148, z: -101 },
    { throwable: 'frag', x: 124, z: -139 }, { throwable: 'molotov', x: 146, z: -147.6 }, { throwable: 'frag', x: 168.6, z: -161 },
    { throwable: 'frag', x: 132, z: -196 }, { throwable: 'ice', x: 118, z: -170.6 }, { throwable: 'molotov', x: 63, z: -168 }, { throwable: 'frag', x: 90.4, z: -186 },
    { throwable: 'ice', x: 63.4, z: -218 }, { throwable: 'molotov', x: 102, z: -231.4 }, { throwable: 'frag', x: 126.4, z: -231 }, { throwable: 'ice', x: 173, z: -216 }, { throwable: 'frag', x: 154.6, z: -244 },
  ],
  items: [
    { item: 'ammo', x: -16.4, z: -8 }, { item: 'medkit', x: 20, z: 2.6 }, { item: 'armor', x: -20, z: -42 }, { item: 'ammo', x: 20.4, z: -60 }, { item: 'medkit', x: 20.8, z: -77 },
    { item: 'ammo', x: 23.6, z: -109.6 }, { item: 'medkit', x: 25.4, z: -113.6 }, { item: 'ammo', x: 43, z: -101 }, { item: 'medkit', x: 54, z: -82.4 }, { item: 'armor', x: 68.8, z: -109 }, { item: 'ammo', x: 77, z: -101.6 }, { item: 'medkit', x: 94, z: -101.4 },
    { item: 'ammo', x: 111.4, z: -105.6 }, { item: 'medkit', x: 112.4, z: -114 }, { item: 'ammo', x: 126, z: -83 }, { item: 'medkit', x: 146.4, z: -83 },
    { item: 'ammo', x: 167.4, z: -119.6 }, { item: 'medkit', x: 130, z: -145 }, { item: 'armor', x: 124.4, z: -128 }, { item: 'ammo', x: 143, z: -130 }, { item: 'medkit', x: 151, z: -145.6 }, { item: 'ammo', x: 166, z: -166.4 },
    { item: 'medkit', x: 145, z: -166.6 }, { item: 'ammo', x: 133, z: -193 }, { item: 'medkit', x: 131.2, z: -197.4 }, { item: 'armor', x: 102, z: -197 }, { item: 'ammo', x: 100.2, z: -166.8 }, { item: 'medkit', x: 85, z: -185.4 }, { item: 'ammo', x: 64, z: -183.6 },
    { item: 'medkit', x: 81, z: -200 }, { item: 'ammo', x: 63, z: -211 }, { item: 'armor', x: 95.4, z: -245.4 }, { item: 'medkit', x: 97, z: -242 }, { item: 'ammo', x: 108, z: -212.6 }, { item: 'medkit', x: 127, z: -212.6 }, { item: 'ammo', x: 134.4, z: -230.6 }, { item: 'medkit', x: 150.6, z: -213 },
    { item: 'ammo', x: 172.8, z: -227 }, { item: 'medkit', x: 173.4, z: -250 }, { item: 'ammo', x: 154.6, z: -240 }, { item: 'armor', x: 164, z: -254.6 },
    // On the plaza, for the fight.
    { item: 'allammo', x: STUDIO.x - 16, z: STUDIO.z + 12 }, { item: 'medkit', x: STUDIO.x + 20, z: STUDIO.z + 19.5 }, { item: 'allammo', x: STUDIO.x + 8, z: STUDIO.z + 19.5 },
  ],

  zombies: [
    // The square is quiet for a moment.
    ...pack('walker', [-5, -14], [3, -20], [12.4, -18], [-12, -25], [8, -26], [-1, -29.6], [12, -34], [18, -30]), ...pack('runner', [-18, -19], [6, -36.6]), ...pack('mascot', [1, -38.4]),
    ...pack('walker', [16.6, -50], [12.4, -58], [19.4, -67.6], [14, -77]), ...pack('runner', [18, -71.4], [11.6, -79]),
    // The avenue.
    ...pack('walker', [10, -90], [27, -93], [31, -98.4], [40, -91], [51, -92], [48, -98]), ...pack('courier', [60, -87.6, -90], [104, -92, -90]), ...pack('vendor', [42, -86.6, -90]), ...pack('runner', [24.6, -106], [38, -97], [56, -85.6]),
    ...pack('walker', [62, -99], [72.6, -91], [76, -100], [84, -92.4], [88, -97], [82, -84.6]), ...pack('mascot', [66, -91.6]), ...pack('runner', [68, -104.6], [79, -91.4], [92, -84.8]), ...pack('brute', [96.4, -97]),
    ...pack('walker', [105, -89], [112, -96.4], [118, -94.4], [122, -87], [131, -92], [134, -97.6], [140, -95]), ...pack('vendor', [120, -98.4, -90]), ...pack('runner', [111.6, -109], [128, -88], [135.6, -91]), ...pack('courier', [150, -90.4, -90]), ...pack('mascot', [135, -86.4]),
    // The building site.
    ...pack('walker', [158, -99], [165, -94], [153.6, -112], [166.8, -104]), ...pack('brute', [159.6, -112.6], [143, -141.6], [161.6, -148.6]), ...pack('runner', [152.6, -121.6], [140, -131], [165.4, -134.6]),
    ...pack('walker', [134, -142], [129, -132.6], [156, -134.4], [160, -140.4], [152.4, -152.8], [159, -153]),
    // The barricade.
    ...pack('riot', [150, -174, 90], [133.4, -172.4, 90], [109, -176.4, 90], [88, -177.4, 90]), ...pack('dog', [139, -183], [140.6, -184.4], [137.6, -184.8], [114, -181], [113, -182.8], [83, -183.6], [84.6, -184.6]),
    ...pack('walker', [144, -179.4], [127.6, -170.6], [120, -178.6], [114, -168.6], [103, -181], [93, -171], [79, -173.6]), ...pack('runner', [131.4, -192], [118.4, -174.6], [101.6, -190.6]), ...pack('brute', [121.4, -181.6]),
    ...pack('walker', [71, -186.6], [66, -199.6], [77.6, -198], [72, -212.6]), ...pack('runner', [79.4, -190], [66.4, -194.6]), ...pack('riot', [72, -204.6, 0]),
    // The theaters are the most crowded.
    ...pack('walker', [70, -221], [77, -226], [82, -217.6], [89, -222], [92, -217], [94, -227.6], [101.4, -223], [108, -218], [109, -227], [113, -220], [115, -229], [122, -217.6], [121, -228]), ...pack('vendor', [85, -227, -90], [118, -215.6, -90]), ...pack('mascot', [104, -219.6], [129.6, -226.6]),
    ...pack('walker', [128, -222], [133.4, -216.6], [138, -228], [142, -221.4], [148, -219], [151, -227.4], [158, -225], [163, -217.4]), ...pack('runner', [96, -236], [106, -222.4], [125, -215.6], [140, -226.4], [152, -217]), ...pack('brute', [111.6, -225], [145, -228.4]), ...pack('courier', [150, -221.6, -90]),
    // Up to the network.
    ...pack('walker', [160, -235], [166, -240], [171, -233], [157, -246], [169.6, -247]), ...pack('riot', [164, -249.4, 0], [170.6, -242, 0]), ...pack('runner', [155, -239.4], [172, -240]), ...pack('dog', [162, -254.4], [166, -256]),
  ],

  spawns: [
    { x: -19, z: 12 }, { x: 19, z: 12 }, { x: -20.4, z: -45 }, { x: -12, z: -47.4 }, { x: 5, z: -99.6 }, { x: 5, z: -86 }, { x: 24.6, z: -113.4 }, { x: 68, z: -113.6 }, { x: 112, z: -112.6 }, { x: 169, z: -83 }, { x: 169, z: -101 },
    { x: 124, z: -143.6 }, { x: 134, z: -124.6 }, { x: 146, z: -124 }, { x: 146, z: -144.6 }, { x: 169, z: -156 }, { x: 169.4, z: -184 }, { x: 151, z: -167 }, { x: 132, z: -197 }, { x: 101, z: -197.4 }, { x: 63, z: -176 }, { x: 63.4, z: -185 }, { x: 70, z: -167.4 },
    { x: 63, z: -222 }, { x: 64, z: -231.4 }, { x: 81.4, z: -213 }, { x: 96, z: -245 }, { x: 110, z: -231.4 }, { x: 140, z: -213 }, { x: 173, z: -213 }, { x: 173.4, z: -231 }, { x: 154.4, z: -256 }, { x: 173.6, z: -255.6 },
  ],
};
