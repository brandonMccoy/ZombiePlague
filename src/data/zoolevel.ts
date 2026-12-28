import type { Partition, ZooLook } from './funfair';
import { p, shutIn, type LevelDef, type PropPlacement, type Rect } from './level';
import type { PropId } from './props';
import { rink } from './rink';
import type { ZombieId } from './zombies';
import { AREAS, DOME, GENERATOR, PENS, START } from './zoogear';
import { CROSSINGS, RINK_AT } from './zootrack';

/**
 * The eighth level: the zoo behind the amusement park. From the enclosure of the lion through the tunnel of the keepers, over the plains between
 * live fences, through the houses of the apes and the reptiles, under the torn dome of the aviary, and past the penguins to the pool of the polar
 * bear. What does something here is in zoogear.ts. What stands south of a way is low, or it would hide it.
 */

/** The corners of the route, from where the film ends to the opening of the bear's pool. */
export const ROUTE: readonly (readonly [x: number, z: number])[] = [
  [0.35, -4.7], [1.6, -15], [1.6, -44], [1.6, -56], [36, -61], [58, -98], [84, -80], [100, -76], [125, -80], [125, -96], [118, -111], [104, -112], [104, -124], [118, -128], [118, -138], [90, -139], [90, -152], [123, -153], [123, -165],
  [88, -165], [72, -164], [48, -166], [32, -177], [30, -200], [30, -214], [38, -222.5],
];

const r = (x0: number, z0: number, x1: number, z1: number): Rect => ({ x0, z0, x1, z1 });
const BOUNDS = r(-32, -262, 146, 30);
/** Something round, in strips. */
const round = (x: number, z: number, radius: number): Rect[] => Array.from({ length: 16 }, (_, i) => { const edge = (k: number) => Math.round((k / 8 - 1) * radius * 100) / 100, a = edge(i), b = edge(i + 1), half = Math.sqrt(Math.max(1, radius ** 2 - Math.min(Math.abs(a), Math.abs(b)) ** 2)); return r(x - half, z + a, x + half, z + b); });
const { tunnel, yard, plains, primates, court, reptiles, gap, walk, landing, ramp } = AREAS;
/** Two sheds in the north of the plains, behind the walls that give way. */
export const SHEDS = [r(51, -112, 56.2, -106), r(63.4, -112, 68.6, -106)] as const;
/** Where the train goes through the trees. */
const RIDE = [r(10.4, -224, 17.6, -106), r(10.4, -241, 36, -228), r(80, -241, 104.6, -210), r(84, -212, 104.6, -194), r(78, -204, 94, -188), r(72.4, -196, 84, -170), r(72.4, -157, 79.6, -106), r(11, -52, 80, -42)];
const RINK = r(RINK_AT.x0, RINK_AT.z0, RINK_AT.x1, RINK_AT.z1);
const OPEN = [...round(0, 0, 15.4), tunnel, yard, plains, primates, court, reptiles, gap, ...round(DOME.x, DOME.z, DOME.r + 0.9), walk, landing, ramp, ...SHEDS, ...RIDE, RINK];

const wall = (look: ZooLook, x0: number, z0: number, x1: number, z1: number, h = 3): Partition => ({ x0: x0 - 0.18, z0: z0 - 0.18, x1: x1 + 0.18, z1: z1 + 0.18, h, look });
/** The walls of a cage round its gate. The side with the gate is the north one. */
const cage = (i: number, look: ZooLook, back = false): Partition[] => { const { inside: o, gate: g } = PENS[i]; return [wall(look, o.x0, o.z0, o.x0, o.z1), wall(look, o.x1, o.z0, o.x1, o.z1), wall('bars', o.x0, o.z0, g.x - g.w / 2, o.z0), wall('bars', g.x + g.w / 2, o.z0, o.x1, o.z0), ...(back ? [wall(look, o.x0, o.z1, o.x1, o.z1, 2.4)] : [])].filter((w) => w.x1 - w.x0 > 0.5 || w.z1 - w.z0 > 0.5); };

/** The same thing in many places. */
const all = (prop: PropId, ...at: ([x: number, z: number, rot?: number])[]): PropPlacement[] => at.map(([x, z, rot]) => p(prop, x, z, rot));
const pack = (zombie: ZombieId, ...at: ([x: number, z: number, facing?: number])[]) => at.map(([x, z, facing]) => ({ zombie, x, z, ...(facing !== undefined && { facing }) }));

export const ZOO: LevelDef = {
  goal: { reach: r(39, -226, 42, -219), name: 'the polar bear' },
  zoo: true,
  rink: rink('Snowflake', RINK_AT.x, RINK_AT.z),
  crew: 'zoo',
  without: ['bloater', 'matron', 'dog', 'crawler'],
  sends: { walker: 2, runner: 1.5, brute: 0.25, hyena: 0.7, vulture: 0.5 },
  headStart: 75,
  wake: 30,
  bounds: BOUNDS,
  start: { ...START },
  wide: [{ ...plains, distance: 26 }, { ...AREAS.aviary, distance: 25 }],

  roads: [],
  sidewalks: [],
  lots: [yard, tunnel, primates, reptiles, court, gap, walk, landing, ramp, ...SHEDS].map((o) => ({ ...o, plain: true as const })),
  parks: [...round(DOME.x, DOME.z, DOME.r + 0.9)],
  gravel: [plains, ...RIDE],
  wild: shutIn(OPEN, BOUNDS),
  buildings: [],

  partitions: [
    // ---- the yard of the keepers
    wall('block', yard.x0, yard.z0, yard.x0, yard.z1), wall('block', yard.x1, yard.z0, yard.x1, yard.z1), wall('block', yard.x0, yard.z1, tunnel.x0, yard.z1), wall('block', tunnel.x1, yard.z1, yard.x1, yard.z1), wall('block', yard.x0, yard.z0, -1.8, yard.z0, 2.4), wall('block', 5, yard.z0, yard.x1, yard.z0, 2.4),
    wall('block', tunnel.x0, tunnel.z0, tunnel.x0, -20), wall('block', tunnel.x1, tunnel.z0, tunnel.x1, -20), ...cage(0, 'bars', true),
    // ---- the sheds in the plains
    ...SHEDS.flatMap((o) => [wall('block', o.x0, o.z0, o.x0, o.z1), wall('block', o.x1, o.z0, o.x1, o.z1), wall('block', o.x0, o.z0, o.x1, o.z0)]),
    // ---- the house of the apes: one hall, and two more behind it
    wall('block', 92, -64, 132, -64, 1.3), wall('block', 132, -120, 132, -64), wall('block', 92, -75.6, 92, -64), wall('block', 92, -120, 92, -84.4), wall('block', 92, -120, 99.6, -120), wall('block', 108.4, -120, 132, -120),
    wall('block', 92, -88, 118, -88), wall('block', 118, -104, 118, -88), wall('block', 114, -103.6, 118, -103.6), ...cage(1, 'bars', true),
    wall('glass', 100, -72, 106, -72, 2.4), wall('glass', 112, -80, 112, -73, 2.6), wall('glass', 122, -104, 128, -104, 2.4), wall('glass', 113.6, -120, 113.6, -114.4, 2.6),
    // ---- the house of the reptiles: west, east, and west again
    wall('adobe', 84, -132, 113.6, -132, 2.4), wall('adobe', 122.4, -132, 130, -132, 2.4), wall('adobe', 130, -172, 130, -132), wall('adobe', 84, -172, 130, -172), wall('adobe', 84, -159.4, 84, -132), wall('adobe', 84, -172, 84, -169.6),
    wall('adobe', 97, -145, 130, -145, 2.8), wall('adobe', 84, -158.2, 117, -158.2, 2.8), ...cage(2, 'glass'), ...cage(3, 'glass'),
    // ---- the court between them
    wall('block', 96, -132, 96, -120), wall('block', 126, -132, 126, -120),
  ],

  props: [
    // ---- the yard
    ...PENS.map((o) => p('cagebox', o.box.x, o.box.z, 180)), p('keepercart', 5.4, -40.4, 80), p('feedbarrow', -2.6, -38.6, 20), ...all('haybale', [6.8, -46.6, 90], [6.8, -48, 90]), p('zoolamp', 6.6, -37.4), p('zoolamp', -3, -50.6), p('trough', -8, -50.4), p('zoobin', 5.6, -50.6), p('zoosign', -1, -47.2),

    // ---- the plains
    ...all('zoolamp', [9.6, -54], [34, -58.4], [38.2, -66], [55.6, -98.6], [60.4, -96], [89.6, -74.6], [89.6, -86]), ...all('zoosign', [6.6, -55.4], [38.6, -58], [88.6, -73.4]), p('zooboard', -3.6, -54.4), p('safaritruck', 25.6, -75.4, 34), p('safaritruck', 66.6, -88.6, -52), p('safaritruck', 86, -100.4, 12),
    ...all('acacia', [-5.4, -80.4], [22.4, -98], [30.4, -88.4], [44, -74.6], [51, -67.4], [70, -99.6], [82.4, -65.4], [6.4, -87.6]), ...all('termites', [11, -95.6], [20.4, -68.6], [47.4, -86.4], [64.4, -58.6], [84.6, -94.4]), ...all('carcass', [-7, -64.6, 30], [27.4, -94.4, -20], [40.6, -96, 60], [68.4, -74, 10], [87.6, -61, -40]),
    ...all('trough', [31, -57.6], [53, -62.6, 90], [81.4, -86.6, 30]), ...all('haybale', [24, -56.4, 10], [42.6, -100.4, 40], [44.4, -99.6, -10], [62.6, -104.2]), p('haystack', 18.8, -80, 90), p('haystack', 84, -56), p('zoogenerator', GENERATOR.x, GENERATOR.z),
    ...all('barrel', [33.4, -72], [40, -84.6], [62, -78]), p('propane', 45, -103.8), p('fueldrum', 29.6, -78.4), p('fueldrum', 82.6, -101.4), ...all('boulder', [-10, -76, 20], [23.6, -63, 60], [54.4, -91, 10], [71.6, -56, 80]),
    ...CROSSINGS.slice(0, 2).flatMap(({ x }, i) => all('zoocrossing', [x - 2.6, i ? -84 : -63], [x + 2.6, i ? -76.4 : -56])),

    // ---- the house of the apes
    ...all('climbframe', [102.4, -80.4, 0], [119, -72, 90], [124.6, -93.6, 0], [122, -112.6, 0], [98, -110.4, 90]), ...all('glassshards', [103, -73.4], [113.6, -77, 60], [125, -105.4], [112.6, -112.4, 30], [95, -80]), ...all('tirepile', [94.6, -67.4], [108.4, -76.4], [129.6, -90.4], [111, -106.4, 40], [130, -117.4]),
    ...all('zoolamp', [96.4, -85.8], [129.6, -67], [129.8, -101.8], [94.6, -117.6]), p('zookiosk', 96.4, -68.4, 90), ...all('stroller', [105.4, -84.4, 30], [115.6, -84, -60], [126.6, -99.4, 10]), p('zooboard', 99.4, -87), ...all('barrel', [128.8, -84.4], [102, -118.4]), p('propane', 116.4, -106), ...all('zoobench', [109, -66, 180], [122, -66, 180]), p('vineplanter', 115, -66.4), p('zoobin', 130.4, -108),

    // ---- the court
    ...all('zoobench', [110, -121.4], [124.4, -126, -90]), p('zoosign', 111, -129.4), p('zoolamp', 98, -121.8), p('zoolamp', 124.2, -130.4), p('stroller', 100, -128.4, 50), p('zookiosk', 105.2, -129.6, 180), p('zoobin', 121.4, -121.6),

    // ---- the house of the reptiles
    ...all('terrarium', [126.8, -138, 90], [102, -133.4, 180], [92.6, -133.4, 180], [85.4, -142, 90], [98.4, -156.6], [112, -156.6], [128.4, -150, -90], [128.4, -161, -90], [110.4, -170.6], [96, -170.6]),
    ...all('heatlamp', [109.6, -133.6], [98, -143.4], [86, -148], [101.6, -146.8], [119.4, -146.6], [119.4, -159.6], [107.4, -160], [91, -160.2], [126.4, -170.4], [103.4, -170.6]), ...all('vineplanter', [120, -143.4], [106, -143.4], [87.4, -156.4], [118, -170.6]), ...all('glassshards', [100.4, -135.4], [112, -154.4], [125.8, -160], [97.6, -168.4]), p('barrel', 128.6, -142.8), p('stroller', 95, -150, 70), p('fueldrum', 86, -171),

    // ---- the crossing in front of the aviary
    ...all('zoocrossing', [78.8, -168.6], [73.4, -158.6]), p('zoolamp', 82, -158.4), p('zoosign', 82.6, -168.8),

    // ---- the aviary
    ...all('birdtree', [57.4, -150.6], [39.4, -158.6], [52, -174.6]), p('birdbath', 48.6, -160.6), ...all('perchpole', [63.6, -169], [45, -145], [32, -164], [42, -172.6], [62, -157]), ...all('boulder', [66.4, -153.4, 30], [36, -150, 70], [58.6, -178, 10], [28.4, -158.6, 80]), p('fallentree', 40, -166.4, 24),
    ...all('zoolamp', [66, -168.6], [51.4, -140.4], [30, -166.6], [38, -178.4]), ...all('zoobench', [55, -165.4, 40], [44.6, -154.4, -20]), p('barrel', 60, -146), p('propane', 34.6, -168), ...all('carcass', [54, -155.6, 70], [44.8, -176, 10]), p('stroller', 60.4, -163.6, 20),

    // ---- past the penguins
    ...all('iceberg', [23.4, -207, 90], [22.6, -218.4, 80], [31.4, -206, 0]), ...all('iceblock', [27.6, -190, 20], [32.2, -196.4, -30], [24.6, -225.6, 10], [31.6, -226.2]), ...all('fishcrate', [27.2, -182.4], [32.8, -186, 20], [26, -212.4, 40]), ...all('zoolamp', [33.2, -181], [26.8, -198.4], [33, -211.4], [33.4, -217.8]), p('zoosign', 32.8, -200.6), p('zooboard', 23, -227), ...all('barrel', [33, -190.6]), p('zoobench', 26.9, -186.4, 90),
  ],

  weapons: [
    { weapon: 'shotgun', x: -8, z: -48.4 }, { weapon: 'smg', x: 53.6, z: -110 }, { weapon: 'rifle', x: 94, z: -114 }, { weapon: 'flamethrower', x: 128.6, z: -168 },
  ],
  caches: [{ x: 66, z: -110 }, { x: 94, z: -92 }],
  throwables: [
    { throwable: 'frag', x: 6.4, z: -43.6 }, { throwable: 'molotov', x: -9.6, z: -103.6 }, { throwable: 'frag', x: 33, z: -103 }, { throwable: 'ice', x: 54.6, z: -110 }, { throwable: 'frag', x: 56, z: -54.4 }, { throwable: 'molotov', x: 90, z: -103.6 }, { throwable: 'frag', x: 67.4, z: -109.6 },
    { throwable: 'ice', x: 130, z: -70 }, { throwable: 'molotov', x: 94, z: -100 }, { throwable: 'frag', x: 97.6, z: -130.4 }, { throwable: 'molotov', x: 128.6, z: -134 }, { throwable: 'ice', x: 86, z: -154 }, { throwable: 'frag', x: 128.4, z: -154.6 }, { throwable: 'frag', x: 48, z: -138.4 }, { throwable: 'molotov', x: 46, z: -181.4 }, { throwable: 'ice', x: 21.6, z: -211.6 },
  ],
  items: [
    { item: 'medkit', x: -7.6, z: 7.4 }, { item: 'ammo', x: 9.6, z: 3 },
    { item: 'ammo', x: -4, z: -37.4 }, { item: 'medkit', x: 6.8, z: -51 }, { item: 'ammo', x: -10, z: -56.4 }, { item: 'medkit', x: -10.4, z: -96 }, { item: 'ammo', x: 22, z: -104 }, { item: 'armor', x: 33.6, z: -99 }, { item: 'medkit', x: 22, z: -54.4 },
    { item: 'ammo', x: 38.4, z: -103.6 }, { item: 'medkit', x: 38.6, z: -78 }, { item: 'ammo', x: 55, z: -57 }, { item: 'armor', x: 52.4, z: -110.4 }, { item: 'medkit', x: 64.6, z: -110.4 }, { item: 'ammo', x: 60.6, z: -70 }, { item: 'medkit', x: 72, z: -61 }, { item: 'ammo', x: 90.4, z: -97 }, { item: 'ammo', x: 90, z: -57 },
    { item: 'ammo', x: 104, z: -66.4 }, { item: 'medkit', x: 129.8, z: -74 }, { item: 'armor', x: 94, z: -95.6 }, { item: 'ammo', x: 119.6, z: -101.6 }, { item: 'medkit', x: 130, z: -113 }, { item: 'ammo', x: 94, z: -106 },
    { item: 'medkit', x: 97.4, z: -125 }, { item: 'ammo', x: 124, z: -122.4 },
    { item: 'medkit', x: 113, z: -143 }, { item: 'ammo', x: 86.4, z: -134.4 }, { item: 'ammo', x: 116, z: -156.4 }, { item: 'armor', x: 91, z: -156.8 }, { item: 'medkit', x: 120, z: -170.4 }, { item: 'ammo', x: 86, z: -164.6 },
    { item: 'medkit', x: 68.6, z: -167 }, { item: 'ammo', x: 36.4, z: -144.6 }, { item: 'armor', x: 57, z: -181.6 }, { item: 'medkit', x: 27, z: -162 }, { item: 'ammo', x: 64.4, z: -149.6 },
    { item: 'ammo', x: 32.6, z: -193 }, { item: 'medkit', x: 21.6, z: -213.4 }, { item: 'armor', x: 21.8, z: -223 }, { item: 'ammo', x: 28.4, z: -226.6 },
    // Round the bear's pool, for the fight.
    { item: 'allammo', x: RINK_AT.x - 13, z: RINK_AT.z + 8.5 }, { item: 'allammo', x: RINK_AT.x + 13, z: RINK_AT.z + 8.5 }, { item: 'medkit', x: RINK_AT.x, z: RINK_AT.z + 9 }, { item: 'medkit', x: RINK_AT.x + 15, z: RINK_AT.z - 3 },
  ],

  zombies: [
    // The enclosure belongs to the lion, and the first of the others are in the yard.
    ...pack('walker', [2, -39], [-1.6, -43.4], [4, -49]), ...pack('runner', [-3, -49]),
    // The plains, west of the first fence: people from the safari truck, and the first pack in the grass.
    ...pack('walker', [6, -63], [10, -72], [22, -72], [28, -70], [30, -62], [19, -58], [-3, -76], [8, -80]), ...pack('runner', [26, -80], [32, -79]), ...pack('hyena', [22, -91], [26, -101], [31.4, -93], [28.6, -98.4]),
    // Between the fences.
    ...pack('walker', [41, -63], [47, -61], [43, -80], [50, -83], [54, -74], [40, -68]), ...pack('runner', [49, -96]), ...pack('rhino', [47, -95.6, 200]), ...pack('brute', [52.6, -79]),
    // East of them.
    ...pack('walker', [63, -84], [72.6, -84], [82, -78], [87, -82], [80, -89], [62, -65]), ...pack('hyena', [68, -96], [64.6, -100.6], [70, -78], [82.4, -98], [88, -96]), ...pack('runner', [84.6, -71], [88, -66]),
    // The apes.
    ...pack('chimp', [101.6, -80], [103.6, -81], [119, -71], [118.6, -73.6], [124, -93.4], [122.6, -112.4], [98.4, -111]), ...pack('walker', [98, -78.6], [106, -86], [110, -70], [116, -78], [124, -76], [128, -80], [121.4, -86.4], [127.6, -97]), ...pack('runner', [114.6, -70], [129, -87.4], [120, -99]), ...pack('walker', [128, -108], [116, -109], [110, -116], [104.6, -108.6]), ...pack('brute', [118, -115]),
    // A school class in the court.
    ...pack('runner', [102, -124], [107, -126.4], [113, -124.6]), ...pack('walker', [116, -122.4], [120, -127], [99, -130.6]),
    // The reptiles, in the dark.
    ...pack('walker', [116, -140], [108, -137], [101, -140], [94, -137], [88, -146], [100, -153], [116, -151], [124, -147.4], [121, -157], [112, -167], [102, -166.4], [92, -168]), ...pack('python', [104, -134.6], [88.4, -140.6], [94, -155], [114.6, -147], [126, -156.8], [106, -168.6], [90, -162.4]), ...pack('runner', [97, -148.4], [120, -167.6], [88.4, -171]),
    // The aviary.
    ...pack('vulture', [57, -153], [40, -156], [51, -172], [62, -164], [36, -170]), ...pack('walker', [64, -162], [57, -169], [52, -152], [43, -149.6], [36, -161], [45, -168.6], [38, -173]), ...pack('runner', [48, -177], [33, -155]), ...pack('brute', [41.6, -161.6]),
    // The penguins, and those who came to feed them.
    ...pack('walker', [30, -184.6], [29, -195], [31, -202.6], [28.6, -216]), ...pack('penguin', [27.8, -205.6], [29.4, -208.4], [26.8, -209.4], [30.6, -210.4], [28.4, -211], [31.6, -213], [27.6, -213.6], [29.6, -214.6], [26.4, -216.4], [31, -217], [28, -219.4], [30.4, -220.4], [26.6, -222], [32, -222.6], [24.6, -222.6], [29, -224.4]), ...pack('runner', [32, -224.4]),
  ],

  spawns: [
    { x: 6, z: -43 }, { x: -5.6, z: -51 }, { x: -10.8, z: -80 }, { x: 4, z: -104.6 }, { x: 27, z: -104.6 }, { x: 28, z: -53.4 }, { x: 38, z: -54 }, { x: 56.4, z: -104.8 }, { x: 60.4, z: -54 }, { x: 88, z: -53.6 }, { x: 90, z: -89 }, { x: 74, z: -104.6 },
    { x: 93.6, z: -72 }, { x: 130.4, z: -77 }, { x: 95, z: -91 }, { x: 130.4, z: -105 }, { x: 94, z: -108 }, { x: 119.4, z: -118 }, { x: 123, z: -123.6 }, { x: 97.4, z: -122.8 },
    { x: 128.6, z: -140 }, { x: 86, z: -137 }, { x: 128.4, z: -157 }, { x: 86, z: -167.4 }, { x: 114, z: -171 }, { x: 78.8, z: -160 },
    { x: 67, z: -172 }, { x: 40, z: -140.6 }, { x: 62, z: -178 }, { x: 26.4, z: -168.6 }, { x: 33, z: -202.6 }, { x: 27.6, z: -226.8 }, { x: 21.6, z: -211 },
  ],
};
