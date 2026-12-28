import { fair, FAIR, type FairId } from './funfair';
import { b, p, type BuildingDef, type LevelDef, type PropPlacement, type Rect } from './level';
import { AREAS, BIG_TOP, BUMPERS, DOLLS, GALLERY, STRIKER, SWINGS } from './park';
import type { PropId } from './props';
import { bigTop } from './ringmaster';
import type { ZombieId } from './zombies';

/**
 * The seventh level: an amusement park at night that switches itself on. From the city park through the gate, down the midway, past the carousel,
 * through the fun house, over the tracks of the roller coaster, through the haunted house, and away from a loose Ferris wheel to the big top.
 * The rides themselves are in park.ts. What stands south of a way is low, or it would hide it.
 */

/** The corners of the route, from the park bench to the ring. */
export const ROUTE: readonly (readonly [x: number, z: number])[] = [
  [0, 20], [0, -39], [100, -39], [118, -60], [118, -75.5], [139, -76], [139, -82.5], [113, -82.5], [113, -89.5], [139, -89.5], [139, -96.5], [126, -97], [126, -107], [100, -120], [57, -113], [5, -112], [5, -122], [43, -122], [43, -131.6], [9, -132], [9, -158], [116, -158], [116, -196],
];

const r = (x0: number, z0: number, x1: number, z1: number): Rect => ({ x0, z0, x1, z1 });
/** Buildings side by side along x, from `x` on. A number is a gap that wide. `z` is the line of their fronts. */
function along(x: number, z: number, facing: 0 | 180, ...list: (FairId | number)[]): BuildingDef[] {
  return list.flatMap((o, i) => {
    if (typeof o === 'number') { x += o; return []; }
    const [wide, deep] = FAIR[o].size, at = x + wide / 2;
    x += wide;
    return [fair(o, at, facing ? z + deep / 2 : z - deep / 2, facing, i)];
  });
}
/** The same along z, from `z` northward. `x` is the line of their fronts. */
function upward(x: number, z: number, facing: 90 | -90, ...list: FairId[]): BuildingDef[] {
  return list.map((o, i) => {
    const [wide, deep] = FAIR[o].size, at = z - wide / 2;
    z -= wide;
    return fair(o, facing === 90 ? x - deep / 2 : x + deep / 2, at, facing, i + 1);
  });
}
/** Behind what can be seen. */
const back = (x0: number, z0: number, x1: number, z1: number, h = 3.6) => b(x0, z0, x1, z1, h, 0x4a4248);
const all = (prop: PropId, ...at: [x: number, z: number, rot?: number][]): PropPlacement[] => at.map(([x, z, rot]) => p(prop, x, z, rot));
/** A white fence along x, in pieces of 3 m. `but` leaves out the places where the track goes through. */
const fence = (x0: number, x1: number, z: number, but: readonly number[] = []): PropPlacement[] => Array.from({ length: Math.ceil((x1 - x0) / 3) }, (_, i, n = Math.ceil((x1 - x0) / 3)) => x0 + 1.5 + (i * (x1 - x0 - 3)) / (n - 1)).filter((x) => but.every((o) => Math.abs(o - x) > 2.4)).map((x) => p('whitefence', x, z));
const poles = (z: number, x0: number, x1: number, step = 12) => Array.from({ length: Math.floor((x1 - x0) / step) + 1 }, (_, i) => p('bulbpole', x0 + i * step, z));
const pack = (zombie: ZombieId, ...at: [x: number, z: number, facing?: number][]) => at.map(([x, z, facing]) => ({ zombie, x, z, ...(facing !== undefined && { facing }) }));

const RING = bigTop('The Ringmaster', BIG_TOP.x, BIG_TOP.z);
const { path, gate, midway, carousel, funhouse, yard, haunted, lane, promenade, approach } = AREAS, TRACKS = [104, 82, 60];
const THICK = 0.2;
const wall = (look: 'haunt' | 'mirror', x0: number, z0: number, x1: number, z1: number) => ({ x0: x0 - THICK, z0: z0 - THICK, x1: x1 + THICK, z1: z1 + THICK, h: look === 'mirror' ? 2.6 : 3, look });

export const PARK: LevelDef = {
  goal: { reach: r(BIG_TOP.x - 2, BIG_TOP.z + 6, BIG_TOP.x + 2, BIG_TOP.z + 10), name: 'the big top' },
  ring: RING,
  finale: 'escape',
  fair: true,
  crew: 'park',
  without: ['brute', 'bloater', 'matron', 'dog', 'crawler'],
  sends: { runner: 1, clown: 1.4, strongman: 0.25, balloons: 0.35, knives: 0.35 },
  headStart: 65,
  wake: 30,
  bounds: r(-46, -256, 156, 28),
  start: { x: 0, z: 20, facing: 180 },
  wide: [{ ...promenade, distance: 27 }, { ...yard, distance: 25 }],

  roads: [],
  sidewalks: [],
  lots: [gate, midway, carousel, promenade, approach, r(39, -72, 45, -50), r(52, -66, 72, -50), r(130, -170, 156, -146), RING.lot].map((o) => ({ ...o, plain: true as const })),
  parks: [r(-46, 1, 156, 28)],
  gravel: [r(46, -152, 142, -100), lane, funhouse, haunted, r(46, -100, 110, -66), path],
  wild: [r(-46, 1, path.x0, 28), r(path.x1, 1, 156, 28)],

  buildings: [
    // ---- behind the gate, whose piers are in fairColliders()
    fair('boardwall', -14, 0.5, 180), fair('boardwall', 14, 0.5, 180),
    ...upward(gate.x0, 1, 90, 'arcade', 'sideshow'), back(-24, -28, -18, -25), ...upward(gate.x1, 1, -90, 'sideshow', 'arcade'), back(18, -28, 24, -25),
    // ---- the midway: its low south side, its west end, and its north side with an alley, the swings and the shooting gallery
    ...along(18, midway.z1, 180, ...Array<FairId>(5).fill('boothrow')), back(88, -28, 94, -23.5),
    ...upward(midway.x0, -28, 90, 'sideshow'), back(-24, -50, -18, -40),
    ...along(midway.x0, midway.z0, 0, 'arcade', 'sideshow', 'arcade', 'sideshow'), back(34, -72, 39, -50), back(24, -72, 34, -57),
    back(45.2, -72, 52, -53.2), back(34, -78, 72, -72), back(45, -72, 72, -66), back(72, -66, 75.6, -50), back(75.6, -66, 90.4, -53.4), back(90.4, -66, 94, -50),
    // ---- round the carousel
    ...along(carousel.x0, carousel.z1, 180, 'fairback', 'fairback', 'fairback'), back(130, -18, 138, -13), back(88, -23.5, 94, -13),
    ...along(94, carousel.z0, 0, 'arcade'), back(108, -72, 110, -64), fair('funfront', 118, -68), ...along(126, carousel.z0, 0, 'sideshow'),
    ...upward(carousel.x1, carousel.z1, -90, 'arcade', 'sideshow', 'arcade'), back(138, -72, 146, -58), back(138, -18, 146, -13),
    // ---- the yard. Its long sides are fences, so that the track shows.
    ...upward(yard.x1, -100, -90, 'sideshow', 'arcade', 'arcade'),
    fair('hauntfront', 50, -113, 90), back(46, -105, 54, -100), back(46, -140.5, 54, -121),
    // ---- the promenade
    back(2, -152, 6, -137.2), ...along(-44, promenade.z1, 180, 'fairback', 'fairback', 'fairback', 'fairback'), back(4, -152, 6, -147),
    ...along(12, promenade.z1, 180, 'fairback', 'fairback', 'fairback'), back(12, -147, 16, -137.2),
    back(-46, -166, -44, -147), ...along(-44, promenade.z0, 0, 'arcade', 'sideshow', 'arcade', 'arcade', 'boardwall', 6, 'sideshow', 'arcade', 6, 'sideshow', 'arcade', 6, 'sideshow'), back(-44, -178, 107, -172), back(10, -172, 18, -165),
    back(125, -200, 131, -164),
    // ---- up to the big top
    ...upward(approach.x0, -172, 90, 'arcade', 'arcade'), back(100, -172, 107, -164),
    // Where the wheel comes down.
    back(130, -176, 156, -170), back(130, -152, 156, -147), back(152, -170, 156, -152),
  ],

  partitions: [
    // ---- the fun house: three rows of mirrors, with a gap at the other end each time
    wall('mirror', 110, -100, 110, -72), wall('mirror', 142, -100, 142, -72), wall('mirror', 126, -72, 142, -72),
    wall('mirror', 110, -79, 135.6, -79), wall('mirror', 116.4, -86, 142, -86), wall('mirror', 110, -93, 135.6, -93), wall('mirror', 110, -100, 123.6, -100), wall('mirror', 128.4, -100, 142, -100),
    // Some that stick out into the way.
    wall('mirror', 123, -79, 123, -76.4), wall('mirror', 130, -74.6, 130, -72), wall('mirror', 129.6, -86, 129.6, -83.4), wall('mirror', 121, -81.6, 121, -79), wall('mirror', 118.4, -93, 118.4, -90.4), wall('mirror', 127, -88.6, 127, -86), wall('mirror', 134.6, -95.6, 134.6, -93),
    // ---- the haunted house: west, back east, and west again
    wall('haunt', 2, -107, 46, -107), wall('haunt', 2, -137, 2, -107), wall('haunt', 46, -107, 46, -105), wall('haunt', 46, -137, 46, -120.6),
    wall('haunt', 8.4, -117.5, 46, -117.5), wall('haunt', 2, -126.5, 39.6, -126.5), wall('haunt', 2, -137, 5.8, -137), wall('haunt', 12.2, -137, 46, -137),
  ],

  props: [
    // ---- the city park
    p('trailerjam', 0, 25.4, 180), ...all('lamp', [-6.6, 14, 90], [6.6, 6, -90]), ...all('parkbench', [-6.4, 9.6, 90], [6.4, 15, -90]), p('trashcan', -6.6, 7), p('whitefence', 5.6, 10.6, 80), p('trash', 5.8, 2.6),

    // ---- behind the gate
    ...all('ticketkiosk', [-7, -5.6], [7, -5.6]), ...all('bulbpole', [-12, -8], [12, -8], [-12, -20], [12, -20], [0, -26]), p('loudhorn', 9.4, -10.4), ...all('popcorncart', [-9.4, -13, 20]), p('foodstand', 13.8, -14, -90), ...all('picnicset', [6.6, -17.4, 14], [10, -23.6, -20], [-6.8, -21.4, 40]),
    ...all('parkbench', [-15.4, -15, 90], [15.6, -4.4, -90]), ...all('clownbin', [-14.4, -5.4], [3.4, -24.4]), p('teacup', -3.6, -16.6), p('prizeheap', -13.6, -24, 60), p('barrel', 3.4, -13.4), p('powerunit', -15, -10.6, 90),

    // ---- the midway
    ...poles(-34, 24, 84), ...all('bulbpole', [-10, -42], [4, -44], [38, -46], [54, -46]), p('loudhorn', 33.6, -34.4), p('loudhorn', 72.6, -46.6),
    ...all('gamebooth', [-12.6, -34.6, 90], [9, -47.8], [31, -31, 180], [62, -31, 180]), ...all('foodstand', [46.4, -30.4, 180], [74.6, -30.6, 180], [-3, -47.8]), ...all('popcorncart', [15.4, -42.4, 30], [57.6, -36.4, -25], [89, -34.6, 70]),
    p('highstriker', STRIKER.x, STRIKER.z), p('dollbooth', DOLLS.x, DOLLS.z), p('shootgallery', GALLERY.x0 / 2 + GALLERY.x1 / 2, -51.6), p('rideswitch', SWINGS.lever.x, SWINGS.lever.z),
    ...all('picnicset', [16.6, -33.6, 10], [28.6, -41.4, -30], [66.4, -40.4, 50], [40.4, -37, 12]), ...all('prizebox', [13.6, -47.8, 8], [35.6, -48.6, -12], [54.4, -31.4, 20], [80.6, -30.4, 5]), ...all('clownbin', [5.8, -34], [38.4, -30], [70, -31], [73.6, -48.6], [86.4, -31]),
    ...all('prizeheap', [36.6, -32.2, 10], [66.8, -47.6, -12], [88, -46.4, 30]), p('teacup', 79, -39.6), p('teacup', 82.6, -41.6), p('fallenhorse', 90.6, -40.4, 40), ...all('parkbench', [22, -36.6, 10], [51.4, -41.4, -70]), p('smalltent', 0.4, -33.8),
    p('trash', 42, -56), p('crate', 40.2, -66.6, 14), p('dumpster', 44, -61.4, 90), ...all('barrel', [24.6, -37], [61, -39.4], [78, -34.4]), p('propane', 47.4, -33.6), p('fueldrum', 33.6, -39.8), p('propane', 72.4, -34), ...all('powerunit', [16.4, -49.3], [92.4, -49.2]),
    ...all('whitefence', [54, -50.4], [57, -50.4], [67.4, -50.4]),

    // ---- the carousel
    ...all('bulbpole', [100, -26], [132, -26], [100, -56], [132, -56], [116, -24]), p('loudhorn', 106.4, -58), ...all('parkbench', [104, -23, 180], [127, -22, 180], [135, -36, -90]), ...all('teacup', [103, -50.4], [129.6, -52]), ...all('fallenhorse', [108.4, -31.6, 30], [125.8, -33, -50], [123.6, -52, 100]),
    p('foodstand', 134.6, -28, -90), p('gamebooth', 97.4, -60.8), p('ticketkiosk', 108.6, -50), ...all('prizebox', [99.4, -30, 30], [131.4, -61, -8]), ...all('clownbin', [122.4, -62], [97.4, -46.4]), p('popcorncart', 130.4, -41, 80), p('prizeheap', 133.4, -44, 80), ...all('barrel', [110.4, -26.6], [128.4, -47]), p('propane', 104, -44.4), p('powerunit', 137.2, -52, -90),

    // ---- the fun house
    p('clownbin', 111.2, -73.4), p('prizebox', 140.4, -79.6, 90), p('clownbin', 111.4, -91.8),

    // ---- the yard of the roller coaster
    ...fence(53, 110, -99.7, TRACKS), ...fence(54, 142, -140.3, TRACKS), ...TRACKS.flatMap((x) => all('crossinglight', [x + 2.4, -104], [x - 2.4, -136])),
    ...all('coastercar', [113.4, -130.6, 24], [93, -109, -40], [92.6, -132, 75]), ...all('bumpercar', [66, -124, 20], [74.4, -124.4, -35], [80.6, -124.8, 80], [57, -129.4, 45]), p('rideswitch', BUMPERS.lever.x, BUMPERS.lever.z),
    ...all('barrier', [118.6, -112, 20], [96.6, -121, 80], [71, -107, -8]), ...all('bulbpole', [132, -108], [132, -132], [112, -120], [92, -102.6], [70, -103], [92, -138]), p('loudhorn', 121, -104.4), p('foodstand', 136.6, -120, -90), ...all('picnicset', [128, -120, 20], [122, -130, -14]),
    p('container', 134.4, -136.4, 0), p('dumpster', 112, -137.4), p('trash', 98.4, -137), p('prizebox', 88, -103, 10), p('clownbin', 65.4, -104.4), p('smalltent', 122, -136), ...all('barrel', [100, -112], [87.4, -116.8], [78, -112.4]), ...all('propane', [110.6, -114.4], [70, -113]), p('fueldrum', 97.6, -129), p('powerunit', 141.2, -130, -90),

    // ---- the haunted house
    ...all('hauntcoffin', [36.6, -108.4, 4], [22, -116, -5], [12.6, -108.6, 90], [16.6, -119.2, 8], [30.4, -125, -6], [40, -135.4, 5], [22.4, -128.2, 0], [30, -135.6, 3]), ...all('hauntstone', [30.4, -109, 8], [27.4, -108.6, -6], [17, -114.8, 5], [10.4, -124.8, 0], [24, -119.2, -8], [36, -120, 10], [34.6, -129, 6], [16.4, -135, -5], [13, -129, 12]), p('barrel', 38, -115.8), p('barrel', 26.6, -132.4),

    // ---- the promenade. Whatever the wheel runs over is in `breaks`.
    ...all('bulbpole', [109, -166.8], [123, -166.8], [109, -184], [123, -184]), p('loudhorn', 124, -176), ...all('prizebox', [19, -171.2, 0], [51, -171.2, 0]), p('clownbin', 52, -168.6), p('crate', 86.8, -170.8, 20), p('trash', 84, -168),
    ...fence(48, 130, -151.7),
    ...all('parkbench', [108.6, -174, 90], [123.6, -190, -90]), p('popcorncart', 109.4, -190.4, 80), p('foodstand', 122.4, -171, -90), p('prizeheap', 122.6, -179, 80), p('ticketkiosk', 110, -194.6), p('powerunit', 107.8, -179, 90),
  ],
  breaks: [
    ...all('ticketkiosk', [24, -155], [70, -160.6]), ...all('popcorncart', [31, -160.4, 30], [58.6, -154.6, -20], [95.4, -161, 70]), ...all('picnicset', [38, -156, 14], [64, -157, -30], [84, -154.8, 8]), ...all('gamebooth', [45, -161, 0], [78, -161.4, 0]), ...all('parkbench', [53, -160, 80], [90, -157.6, 10]), ...all('teacup', [74, -156], [101, -155.4]), ...all('bulbpole', [16, -163.2], [30, -163.2], [44, -163.2], [62, -163.2], [76, -163.2], [94, -163.2]), p('foodstand', 104, -160.6, 90), p('smalltent', -6, -160),
  ],

  boxed: [
    { x: 13.6, z: -47.8, near: 4.6 }, { x: 54.4, z: -31.4, near: 4.6 }, { x: 73.6, z: -48.6, near: 4 }, { x: 99.4, z: -30, near: 4.6 }, { x: 122.4, z: -62, near: 4.4 }, { x: 140.4, z: -79.6, near: 3.6 }, { x: 88, z: -103, near: 5 }, { x: 65.4, z: -104.4, near: 4.4 }, { x: 19, z: -171.2, near: 4.4 }, { x: 51, z: -171.2, near: 4.4 },
  ],
  doubles: [
    { x: 126, z: -78.7, facing: 0, near: 4.4 }, { x: 125, z: -85.7, facing: 0, near: 4.4 }, { x: 122.4, z: -92.7, facing: 0, near: 4.4 }, { x: 131, z: -99.7, facing: 0, near: 4.2, late: true },
  ],

  weapons: [
    { weapon: 'shotgun', x: 42, z: -70 }, { weapon: 'smg', x: 54.4, z: -64 }, { weapon: 'rifle', x: 138.6, z: -112 }, { weapon: 'flamethrower', x: 4, z: -128.4 }, { weapon: 'minigun', x: 55, z: -170 },
  ],
  throwables: [
    { throwable: 'molotov', x: 14.4, z: -26 }, { throwable: 'frag', x: 41, z: -63 }, { throwable: 'frag', x: 70, z: -64.4 }, { throwable: 'ice', x: -15, z: -46.6 }, { throwable: 'molotov', x: 85, z: -45.6 }, { throwable: 'ice', x: 135.6, z: -57.6 }, { throwable: 'frag', x: 96.4, z: -20.4 },
    { throwable: 'molotov', x: 111.6, z: -82.4 }, { throwable: 'ice', x: 140.6, z: -90 }, { throwable: 'frag', x: 139.4, z: -103 }, { throwable: 'molotov', x: 108, z: -137.6 }, { throwable: 'ice', x: 56, z: -137.6 }, { throwable: 'frag', x: 4, z: -109.4 }, { throwable: 'ice', x: 44.4, z: -124.4 },
    { throwable: 'frag', x: 21, z: -169 }, { throwable: 'molotov', x: 84, z: -170.4 }, { throwable: 'ice', x: 124, z: -186 },
  ],
  items: [
    { item: 'ammo', x: 15, z: -8.6 }, { item: 'medkit', x: -15.6, z: -20.4 }, { item: 'ammo', x: -16, z: -36.6 }, { item: 'armor', x: 40.4, z: -69.8 }, { item: 'ammo', x: 43.6, z: -65.4 }, { item: 'medkit', x: 43.8, z: -70 }, { item: 'ammo', x: 30.4, z: -48.6 }, { item: 'medkit', x: 66, z: -30.4 },
    { item: 'armor', x: 70, z: -61.6 }, { item: 'medkit', x: 53.6, z: -61.4 }, { item: 'ammo', x: 83, z: -30 }, { item: 'medkit', x: 136, z: -21 }, { item: 'ammo', x: 112, z: -20 }, { item: 'ammo', x: 102, z: -61.6 }, { item: 'medkit', x: 135, z: -62.4 }, { item: 'armor', x: 112, z: -62 },
    { item: 'medkit', x: 112, z: -76.8 }, { item: 'ammo', x: 140.4, z: -84.4 }, { item: 'medkit', x: 112, z: -96.6 }, { item: 'ammo', x: 114.4, z: -98 },
    { item: 'ammo', x: 140, z: -106 }, { item: 'medkit', x: 140, z: -115.4 }, { item: 'armor', x: 127, z: -138 }, { item: 'ammo', x: 94, z: -104 }, { item: 'medkit', x: 86, z: -137.6 }, { item: 'ammo', x: 56.4, z: -134 }, { item: 'medkit', x: 56, z: -102.6 },
    { item: 'ammo', x: 4, z: -112 }, { item: 'medkit', x: 4.4, z: -121 }, { item: 'ammo', x: 44, z: -120 }, { item: 'armor', x: 4.2, z: -131 }, { item: 'medkit', x: 44, z: -134 }, { item: 'ammo', x: 7.6, z: -141 },
    { item: 'medkit', x: 8, z: -161.6 }, { item: 'ammo', x: 20.6, z: -166.8 }, { item: 'medkit', x: 53, z: -166.6 }, { item: 'ammo', x: 54.6, z: -168 }, { item: 'armor', x: 86.6, z: -166.6 }, { item: 'medkit', x: 83.4, z: -166.4 },
    { item: 'ammo', x: 109, z: -170 }, { item: 'medkit', x: 123.6, z: -167.4 }, { item: 'armor', x: 109, z: -187 }, { item: 'ammo', x: 123.6, z: -194 }, { item: 'medkit', x: 108.8, z: -181 },
    // In the ring, for the fight.
    { item: 'allammo', x: 107, z: -215 }, { item: 'allammo', x: 125, z: -215 }, { item: 'medkit', x: 127.5, z: -224 },
  ],

  zombies: [
    // The path is empty until the lamps come on. Behind the gate a few families are still waiting in line.
    ...pack('walker', [-3, -9.4], [4, -10.6], [-9, -17.6], [8, -14], [0.6, -21], [-13, -21.6]), ...pack('runner', [-10, -24.6]),
    // The midway.
    ...pack('walker', [-7, -38], [2, -40.6], [10, -37], [13, -31.6], [26, -34], [31, -44]), ...pack('balloons', [-8, -43.6, 90]), ...pack('runner', [17.6, -45], [29, -36.6]), ...pack('stilts', [27, -45]),
    ...pack('walker', [42, -41.6], [44, -34.6], [50, -45], [59.6, -44], [64, -36]), ...pack('strongman', [57.4, -39]), ...pack('knives', [50, -33.6, -90]), ...pack('runner', [42.6, -60], [47, -44.6]), ...pack('walker', [56, -61.6], [68.4, -60], [60, -48]),
    ...pack('clowncar', [84.6, -37.6, -90]), ...pack('walker', [70, -44], [76, -46], [85, -47], [88.6, -44]), ...pack('balloons', [74.6, -42.6, -90]), ...pack('runner', [81, -46.6]),
    // Round the carousel. Those who ride it are in fair.ts.
    ...pack('walker', [98.6, -36], [105, -30], [121, -28], [129, -36.6], [104.6, -55], [120, -56], [127, -58]), ...pack('runner', [130, -30.6], [111.4, -55.6]), ...pack('stilts', [124, -45]), ...pack('knives', [132.6, -50, -90]),
    // The fun house belongs to the mirrors.
    ...pack('walker', [133, -75], [135, -82.4], [115, -88], [130.6, -95]), ...pack('clown', [116.6, -80.8], [114.4, -84.4], [138, -88], [140, -94]),
    // The yard.
    ...pack('walker', [130, -112], [120, -108], [116, -118], [125, -126], [109, -126], [107.6, -109]), ...pack('strongman', [111, -106]), ...pack('runner', [128, -132.6], [97, -115.6], [117.4, -124]),
    ...pack('walker', [99, -124], [90, -122], [94, -128], [86.6, -108], [88, -127.6], [76, -118], [72, -121.6], [68, -117]), ...pack('knives', [90, -112.6, 90]), ...pack('stilts', [77, -106]), ...pack('balloons', [66.6, -110, 90]), ...pack('runner', [79.4, -120], [65, -120.6]),
    // The haunted house, in the dark.
    ...pack('walker', [34, -112], [25, -112.6], [15, -112], [6, -115], [14, -122], [22, -123], [33, -122.6], [40, -122], [37, -131], [28.6, -130], [19, -132]), ...pack('runner', [9.6, -110.4], [27, -121], [42, -128.6], [14.6, -132.6]), ...pack('clown', [20, -110.6], [18.6, -112.4], [30.4, -120], [24, -134], [10, -134.6]),
    // The promenade is there to be run through.
    ...pack('walker', [27, -158], [35, -160.6], [42, -156], [50, -156.6], [61, -160], [68, -155], [75, -158.6], [88, -161], [97, -157], [103, -158]), ...pack('runner', [48, -158], [82, -157.6]), ...pack('clown', [56, -158], [71, -158], [93, -156]),
    // Up to the big top.
    ...pack('walker', [113, -172], [119, -175], [115, -180], [120.6, -183]), ...pack('strongman', [116, -186]), ...pack('knives', [112, -190, 0]), ...pack('clown', [118, -168.6], [113, -177]),
  ],

  spawns: [
    { x: -15.6, z: -3.4 }, { x: 15.6, z: -26 }, { x: -16, z: -48 }, { x: 20, z: -30 }, { x: 42, z: -53 }, { x: 70.6, z: -55 }, { x: 92.4, z: -30 }, { x: 96, z: -56 }, { x: 96, z: -20 }, { x: 136, z: -20 }, { x: 136.4, z: -59.6 },
    { x: 112, z: -74.4 }, { x: 140.4, z: -98.4 }, { x: 140, z: -102 }, { x: 139.6, z: -132 }, { x: 108, z: -135 }, { x: 74, z: -102.6 }, { x: 56, z: -125 }, { x: 56.6, z: -104 }, { x: 4, z: -114.6 }, { x: 44, z: -122.6 }, { x: 4, z: -134.6 },
    { x: 20.4, z: -165.6 }, { x: 53, z: -165.4 }, { x: 85, z: -168.4 }, { x: 110, z: -176.4 }, { x: 123, z: -174 }, { x: 110, z: -182 }, { x: 123.6, z: -181.6 },
  ],
};
