import { p, type LevelDef, type PropPlacement } from './level';
import { EVERYWHERE } from './locals';
import type { PropId } from './props';
import type { Spot } from './woods';
import type { ZombieId } from './zombies';
import { WRECK } from './rescue';

/**
 * The third level: out of a burning field, along one trail through the woods and over three creeks, to a highway bridge and the boss on it.
 * Most things stand beside the trail, so their places are given as metres along it and metres to the right of its middle.
 * Creeks run mostly from left to right on screen, where the camera sees furthest, so whatever swims at the player shows in time.
 */
const TRAIL: Spot[] = [
  { x: 0, z: -14, r: 7 }, { x: -4, z: -34, r: 5.5 }, { x: 8, z: -50, r: 6 }, { x: 30, z: -56, r: 6 }, { x: 48, z: -52, r: 6 },
  // The campsite, and the first creek behind it.
  { x: 62, z: -64, r: 10 }, { x: 64, z: -84, r: 6 }, { x: 60, z: -102, r: 6 }, { x: 44, z: -110, r: 6 }, { x: 24, z: -110, r: 10 }, { x: 10, z: -106, r: 6 },
  // Over the second.
  { x: 2, z: -112, r: 6 }, { x: -6, z: -128, r: 6 }, { x: -4, z: -146, r: 6 }, { x: 6, z: -158, r: 6 }, { x: 24, z: -156, r: 10 }, { x: 46, z: -162, r: 5.5 },
  // Up the third, in the water.
  { x: 60, z: -160, r: 6.5 }, { x: 86, z: -164, r: 7 }, { x: 91, z: -180, r: 6 }, { x: 79, z: -196, r: 6 }, { x: 93, z: -208, r: 6 }, { x: 99, z: -220, r: 7 },
];

/** Dead ends worth looking into. */
const ENDS: Spot[][] = [
  [{ x: 30, z: -56, r: 5 }, { x: 37, z: -35, r: 6.5 }],
  [{ x: 44, z: -110, r: 5 }, { x: 46, z: -131, r: 6.5 }],
  [{ x: 24, z: -110, r: 5 }, { x: 21, z: -86, r: 6.5 }],
  [{ x: -4, z: -146, r: 5 }, { x: -28, z: -153, r: 6.5 }],
  [{ x: 24, z: -156, r: 5 }, { x: 28, z: -184, r: 6.5 }],
  [{ x: 79, z: -196, r: 5 }, { x: 55, z: -193, r: 6.5 }],
];
/** Open water to both sides of where the trail goes through. */
const SHALLOWS: Spot[][] = [
  [{ x: 44, z: -82, r: 5.5 }, { x: 64, z: -84, r: 6 }, { x: 82, z: -86, r: 5.5 }],
  [{ x: -25, z: -127, r: 5.5 }, { x: -6, z: -128, r: 6 }, { x: 13, z: -131, r: 5.5 }],
  [{ x: 86, z: -164, r: 6 }, { x: 105, z: -161, r: 5.5 }],
];

const HIGHWAY = { x0: 48, z0: -238, x1: 136, z1: -220 }, MIDDLE = -229;
/** Where the highway is shut in the west, and where the bridge begins. */
const SHUT = 80, THRESHOLD = 136;

/** The corners of the way through, from the start to the bridge. */
export const ROUTE: readonly (readonly [x: number, z: number])[] = [[0, 6], ...TRAIL.map(({ x, z }) => [x, z] as const), [106, MIDDLE], [THRESHOLD, MIDDLE]];

/** A spot `along` metres down the trail and `right` metres to the right of it, and the way the trail runs there in degrees. */
export function beside(along: number, right = 0): { x: number; z: number; way: number } {
  let left = along;
  for (let i = 1; ; i++) {
    const a = TRAIL[i - 1], b = TRAIL[i], long = Math.hypot(b.x - a.x, b.z - a.z);
    if (left > long && i < TRAIL.length - 1) { left -= long; continue; }
    const dx = (b.x - a.x) / long, dz = (b.z - a.z) / long, round = (v: number) => Math.round(v * 100) / 100;
    return { x: round(a.x + dx * left - dz * right), z: round(a.z + dz * left + dx * right), way: Math.round((Math.atan2(-dz, dx) * 180) / Math.PI) };
  }
}

type Beside = [along: number, right?: number];
/** Turned by `turn` from lying along the trail. */
const t = (prop: PropId, along: number, right: number, turn = 0): PropPlacement => { const { x, z, way } = beside(along, right); return p(prop, x, z, way + turn); };
const at = ([along, right]: Beside) => { const { x, z } = beside(along, right); return { x, z }; };
const pack = (zombie: ZombieId, ...spots: Beside[]) => spots.map((s) => ({ zombie, ...at(s) }));
/** The same at places on the map. */
const herd = (zombie: ZombieId, ...spots: [x: number, z: number][]) => spots.map(([x, z]) => ({ zombie, x, z }));

export const FOREST: LevelDef = {
  goal: { reach: { x0: THRESHOLD - 1, z0: MIDDLE - 9, x1: THRESHOLD + 8, z1: MIDDLE + 9 }, name: 'the bridge' },
  boss: { name: 'The Colossus', x: THRESHOLD, z: MIDDLE },
  // What bursts leaves ground that would shut a trail this narrow.
  without: ['bloater', 'matron'],
  locals: [...EVERYWHERE, 'camper', 'hiker', 'hunter', 'ranger', 'crewman', 'smokejumper'],
  sends: { deer: 4, dog: 1 },
  headStart: 90,
  wake: 30,
  bounds: { x0: -42, z0: -250, x1: 172, z1: 30 },
  start: { x: 0, z: 6, facing: 180 },
  roads: [], sidewalks: [], lots: [], parks: [], buildings: [],

  woods: {
    field: { x0: -12.5, z0: -18, x1: 12.5, z1: 12 },
    trail: TRAIL,
    spurs: [...ENDS, ...SHALLOWS],
    creeks: [
      { r: 4, points: [{ x: 30, z: -74 }, { x: 44, z: -82 }, { x: 64, z: -84 }, { x: 82, z: -86 }, { x: 150, z: -96 }] },
      { r: 4, points: [{ x: -56, z: -118 }, { x: -25, z: -127 }, { x: -6, z: -128 }, { x: 13, z: -131 }, { x: 26, z: -138 }, { x: 40, z: -144 }] },
      { r: 4, points: [{ x: 40, z: -144 }, { x: 52, z: -157 }, { x: 62, z: -161 }, { x: 86, z: -164 }, { x: 105, z: -161 }, { x: 150, z: -150 }] },
    ],
    river: { x0: THRESHOLD, z0: -262, x1: 200, z1: 40 },
    highway: HIGHWAY,
    bridge: { x: THRESHOLD, z: MIDDLE, turn: 90 },
  },

  props: [
    // ---- the field, on fire all round
    p('heliwreck', WRECK.x, WRECK.z, WRECK.turn - 90), p('helitail', WRECK.tail.x, WRECK.tail.z, WRECK.tail.turn - 90),
    p('log', 7.4, -7, 30), p('stump', -9, -11), p('burntcar', 8, 4.4, 62), p('fern', -4, 2), p('deadwood', 4, 9.6, 40),

    // ---- into the woods
    t('stump', 9, 3.4), t('fern', 14, -4), t('fallentree', 26, -4, 24), t('boulder', 36, 4.4, 40), t('log', 51, 3, 12), t('pine', 58, 4.4), t('firetree', 74, 4.4), t('stump', 80, 3.2), t('fern', 77, -4.4), t('boulder', 86, -5.6, 0),
    // Campsite.
    p('firebarrel', 62, -64), p('log', 58.6, -61.4, 20), p('log', 65.4, -62.2, -60), p('crate', 68, -68.6, 14), p('crate', 69.2, -67.6, 40), p('sedan', 56, -68.5, 70), p('stump', 63.4, -57.4), p('trash', 59, -66),
    p('propane', 67.8, -60.6), p('barrel', 55, -63.4),

    // ---- beyond the first creek
    t('boulder', 133, -5, 90), t('stump', 140, 3.4), t('pine', 149, -4.4), t('fern', 153, 4), t('fallentree', 166, 4.6, -8), t('log', 160, -2.6, 70),
    p('boulder', 28, -118, 12), p('fallentree', 23, -104, 34), p('stump', 30, -106), p('deadwood', 24, -114), p('firetree', 17, -114),
    t('stump', 196, 3.2), t('firetree', 203, -4.3), t('fern', 206, 4), t('deadwood', 193, -3),

    // ---- beyond the second
    t('log', 233, -2.9, 90), t('fern', 236, 4), t('boulder', 247, 5, 0), t('pine', 244, -4.4), t('stump', 256, -3.2),
    p('brushfire', 24, -148.4, 4), p('boulders', 30, -162.6, -20), p('stump', 18, -160), p('log', 16.6, -153, 50), p('pine', 27.6, -154), t('firetree', 284, 5), t('stump', 291, -2.6),

    // ---- out of the third
    t('stump', 352, -3.4), t('fallentree', 361, 4.6, 6), t('firetree', 368, -4.4), t('fern', 374, 4), t('boulder', 381, -5, 0), t('pine', 391, 4.6), t('deadwood', 386, 3),
    // At the dead ends.
    p('boulder', 40.4, -31.4, 30), p('stump', 33, -33), p('deadwood', 38, -39), p('log', 49.5, -133.6, 60), p('pine', 42.6, -133.4), p('boulder', 16.6, -82.4, 45), p('fern', 24, -83), p('stump', -31.6, -150), p('log', -27, -156.6, 14),
    p('boulders', 32.6, -187, 40), p('stump', 24, -187), p('thicket', 51, -188.6, 35), p('fern', 56, -197),

    // ---- the highway, shut in the west
    p('pileup', SHUT, -233.4, 90), p('pileup', SHUT, -224.6, -90), p('police', 88.6, -232.6, 24), p('sedan', 93, -225, -14), p('burntcar', 104, -235, 8), p('bus', 113.4, -223.6, 6), p('taxi', 113, -233, -20),
    p('fueldrum', 97, -232), p('barrel', 108.4, -230.6),
  ],

  weapons: [
    { weapon: 'shotgun', x: 37, z: -34 }, { weapon: 'rifle', x: 21, z: -84.6 },
  ],
  caches: [
    { x: 67, z: -65.6 }, { x: -29.6, z: -153.6 }, { x: 28, z: -185 },
  ],
  throwables: [
    { throwable: 'frag', ...at([44, -3]) }, { throwable: 'ice', x: 57.6, z: -58.6 }, { throwable: 'frag', x: 47.6, z: -128 }, { throwable: 'molotov', x: 31, z: -111 }, { throwable: 'ice', ...at([232, 3]) },
    { throwable: 'frag', ...at([262, 3]) }, { throwable: 'molotov', x: 26, z: -181 }, { throwable: 'ice', x: 103, z: -161 }, { throwable: 'frag', x: 59, z: -194 }, { throwable: 'molotov', x: 100, z: -224 },
  ],
  items: [
    { item: 'ammo', x: -9.8, z: -8 }, { item: 'medkit', ...at([46, 3.6]) }, { item: 'ammo', x: 34.6, z: -37 },
    { item: 'medkit', x: 68.4, z: -58.6 }, { item: 'ammo', x: 64, z: -70.6 }, { item: 'medkit', ...at([137, 4]) }, { item: 'armor', x: 44, z: -129 }, { item: 'ammo', x: 43, z: -127 },
    { item: 'medkit', x: 18, z: -109 }, { item: 'ammo', x: 23.6, z: -88 }, { item: 'ammo', ...at([199, 3.6]) },
    { item: 'armor', x: -25, z: -150 }, { item: 'ammo', x: -31, z: -155 }, { item: 'medkit', ...at([240, 3.4]) }, { item: 'medkit', x: 31, z: -151 }, { item: 'ammo', x: 31, z: -182 }, { item: 'ammo', ...at([287, -3.4]) },
    { item: 'medkit', ...at([347, 3.6]) }, { item: 'armor', x: 55, z: -191.4 }, { item: 'ammo', x: 58, z: -190.6 }, { item: 'medkit', ...at([396, 3.4]) }, { item: 'ammo', x: 92, z: -229 }, { item: 'medkit', x: 118, z: -228 },
  ],

  zombies: [
    // A few that followed the smoke.
    ...pack('walker', [2, 2], [14, -1], [22, 1.6], [31, 2]), ...pack('runner', [42, -1]),
    ...pack('walker', [54, 0], [60, 1.4], [65, -1]), ...herd('walker', [35, -41], [38, -38]), ...herd('runner', [36, -44]),
    // The first deer, with a long view of it.
    ...pack('deer', [80, 0]), ...pack('walker', [72, 1]), ...pack('dog', [87, 1], [88.6, -0.6], [89, 2]),
    // Campsite.
    ...herd('walker', [60, -58], [65, -59], [58.6, -64], [68, -63], [61, -69]), ...herd('brute', [65, -67.6]),
    // The first creek: one alligator to learn from, then its mate.
    ...herd('gator', [74.5, -85.2], [52, -82.8]),
    ...pack('walker', [134, 0], [141, -2], [145, 1]), ...pack('runner', [148, 0]), ...pack('deer', [158, 0]),
    ...herd('walker', [45, -122], [48, -125]), ...herd('dog', [44, -117], [45.4, -118.4], [43, -119]),
    // The glade.
    ...herd('deer', [19, -106], [28, -112]), ...herd('walker', [25, -110], [21.6, -112], [31, -108]), ...herd('brute', [16, -110.6]), ...herd('runner', [20, -92], [22.6, -95]), ...herd('walker', [22, -90]),
    ...pack('walker', [190, 1], [198, 0]), ...pack('runner', [204, 0]),
    // The second creek.
    ...herd('gator', [-17, -127.6], [5, -129.8], [-20, -126.8]), ...pack('walker', [229, 0], [236, 0]), ...pack('brute', [241, 0.6]), ...herd('runner', [-18, -149], [-22, -151]), ...herd('walker', [-25, -154]),
    ...pack('deer', [250, 0]), ...pack('walker', [256, 0.6]),
    // The burning glade.
    ...herd('walker', [21, -157], [25, -158], [30, -156]), ...herd('deer', [21, -163], [32, -158]), ...herd('brute', [23, -154]), ...herd('dog', [26, -172], [27.6, -173], [25, -174]), ...herd('runner', [27, -178]),
    ...pack('walker', [288, 0], [294, -1]), ...pack('runner', [298, 0]),
    // Up the third.
    ...herd('gator', [73, -162.4], [102, -161.6], [88, -163.6]),
    ...pack('walker', [345, 1], [352, 0], [358, -1]), ...pack('dog', [362, 0], [363.4, -1], [364, 1]), ...pack('brute', [369, 1]), ...pack('deer', [380, 0]), ...pack('runner', [384, 0]), ...herd('walker', [67, -194], [63, -195]), ...herd('runner', [59, -192]),
    // The highway.
    ...herd('walker', [98, -228], [102, -231], [108, -226], [120, -231], [124, -226]), ...herd('deer', [116, -229], [126, -230]), ...herd('brute', [122, -228]), ...herd('runner', [90, -227], [106, -223.6], [128, -224]), ...herd('dog', [130, -233], [131, -231.6], [130, -230]),
  ],

  // Where nothing sees them come: behind the player, ahead round the next bend, and in the dead ends.
  spawns: [
    ...[2, 20, 40, 63, 82, 92, 138, 156, 176, 200, 235, 252, 271, 293, 350, 371, 390].map((along) => at([along])),
    { x: 37, z: -38 }, { x: 46, z: -127 }, { x: 22, z: -88 }, { x: -26, z: -152 }, { x: 28, z: -181 }, { x: 59, z: -193 }, { x: 98, z: -222 }, { x: 128, z: -229 }, { x: 86, z: -229 },
  ],
};
