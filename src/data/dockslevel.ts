import type { Partition } from './funfair';
import { p, shutIn, type LevelDef, type PropPlacement, type Rect } from './level';
import { pier } from './pier';
import type { PropId } from './props';
import type { ZombieId } from './zombies';
import { AREAS, COURSE, RIVER, SHUT, START, WAKE } from './docksgear';

/**
 * The ninth level: the shipping docks on the river that washed the player out of the zoo. From the mud of the bank through the stacks of the container
 * yard, along the quay under the cranes, through the fish market, and onto an old trawler that sails up the river. What does something here is in
 * docksgear.ts. What stands south of a way is one container high at most, or it would hide it.
 */

/** The corners of the route, from the bank to the gangway of the boat. */
export const ROUTE: readonly (readonly [x: number, z: number])[] = [
  [-68, 33], [-41, 24], [-41, 10], [-41, 1], [-54, -1], [-54, -9], [-63, -11], [-63, -23], [-47.5, -24], [-47.5, -32], [-22, -31], [-16, -35], [-2, -32], [-2, -52], [-8, -60], [10, -61], [23, -71], [48.5, -71], [48.5, -64],
];
/** Where a boss takes over from the voyage. */
export const FAR_SIDE = { x: 200, z: -50 } as const;

const r = (x0: number, z0: number, x1: number, z1: number): Rect => ({ x0, z0, x1, z1 });
const BOUNDS = r(-78, -92, 236, 44);
const { bank, climb, yard, quay, gap, market, jetty } = AREAS, PIER = pier('The Captain', FAR_SIDE.x, FAR_SIDE.z);
const OPEN = [bank, climb, yard, quay, gap, market, jetty, WAKE, PIER.lot];

const wall = (x0: number, z0: number, x1: number, z1: number, h = 3): Partition => ({ x0: x0 - 0.12, z0: z0 - 0.12, x1: x1 + 0.12, z1: z1 + 0.12, h, look: 'tin' });
const all = (prop: PropId, ...at: ([x: number, z: number, rot?: number])[]): PropPlacement[] => at.map(([x, z, rot]) => p(prop, x, z, rot));
const row = (z: number, ...xs: number[]): PropPlacement[] => xs.map((x, i) => p('container', x, z, i % 2 ? 180 : 0));
const pack = (zombie: ZombieId, ...at: ([x: number, z: number, facing?: number])[]) => at.map(([x, z, facing]) => ({ zombie, x, z, ...(facing !== undefined && { facing }) }));

export const DOCKS: LevelDef = {
  goal: { reach: r(COURSE.lands - 11, COURSE.z - 3.3, COURSE.lands + 11, COURSE.z + 3.3), name: 'the fishing boat' },
  docks: true,
  pier: PIER,
  crew: 'docks',
  without: ['bloater', 'matron', 'dog', 'crawler'],
  sends: { walker: 2, runner: 1.5, brute: 0.25, drowned: 0.9, crab: 0.8, fishmonger: 0.25 },
  headStart: 90,
  wake: 30,
  bounds: BOUNDS,
  start: { ...START },
  wide: [{ ...quay, distance: 26 }, { ...WAKE, distance: 24 }],

  roads: [],
  sidewalks: [],
  lots: [yard, quay, gap, market].map((o) => ({ ...o, plain: true as const })),
  parks: [],
  gravel: [bank, climb],
  wild: shutIn([...OPEN, ...RIVER], BOUNDS),
  water: RIVER.flatMap((o) => { const x0 = Math.max(o.x0, BOUNDS.x0), z0 = Math.max(o.z0, BOUNDS.z0), x1 = Math.min(o.x1, BOUNDS.x1), z1 = Math.min(o.z1, BOUNDS.z1); return shutIn(OPEN, r(x0, z0, x1, z1)); }),
  buildings: [],

  partitions: [
    // The yard and the quay are fenced off by stacks. The market is a long shed whose roof came down.
    wall(market.x0, market.z0, market.x1, market.z0), wall(market.x0, market.z0, market.x0, market.z1), wall(market.x1, market.z0, market.x1, jetty.z0), wall(market.x1, jetty.z1, market.x1, market.z1, 2.2),
    wall(market.x0, market.z1, gap.x0, market.z1, 1.15), wall(gap.x1, market.z1, market.x1, market.z1, 1.15),
    wall(8, -86, 8, -80), wall(-16, -73.4, -10, -73.4, 1.15), wall(14, -70, 20, -70, 1.15),
  ],

  props: [
    // ---- the bank under the old pier, with what the flood brought
    ...all('wreckboat', [-61, 22.6, 24], [-47.4, 33.6, -38], [-70, 24, 80]), ...all('pierpile', [-66, 17], [-60, 17], [-54, 17], [-48, 17], [-66, 28], [-60, 29], [-54, 28.4], [-48, 27.6], [-36.4, 18.4]), ...all('zoojunk', [-64.6, 36.4, 20], [-56, 25, -50], [-39, 34, 70]),
    ...all('netheap', [-57, 34.6, 30], [-42.6, 19.4, 80]), p('crabpots', -36.6, 26.4, 60), p('floodtower', -46.4, 11), p('catchbox', -51.6, 21.6, 20), p('barrel', -38.4, 30), p('crabtrap', -70.6, 18.4),

    // ---- the container yard. Rows from south to north, then what stands across.
    ...row(-5, -70.8, -64.8, -48, -42, -36, -30), ...row(-17, -70.8, -57, -51, -45, -39, -29, -23), ...row(-29, -65, -59, -53, -42, -36, -30),
    ...all('container', [-19.2, 5, 90], [-19.2, -13.6, 90], [-19.2, -23, 90], [-19.2, -41, 90], [-72.6, -36, 90]),
    // Past the edge, two and three high.
    ...all('dockstack', [-71, -46, 0], [-64.6, -46, 0], [-58, -46.2, 0], [-51.6, -46, 0], [-45, -46, 0], [-38.4, -46.2, 0], [-32, -46, 0], [-25.4, -46, 0], [-18.8, -46.2, 0], [-12, -46.2, 0], [-76, -40, 90], [-76, -33, 90], [-76, -26, 90], [-76, -19, 90], [-76, -12, 90], [-76, -5, 90], [-76, 2, 90]),
    ...all('floodtower', [-66, 4.4], [-33, -2.4], [-52.4, -13.6], [-34, -13.4], [-68.4, -26.4], [-44.6, -33.4], [-24.6, -26], [-22, -7.4]), p('forklift', -48.6, 3.4, 30), p('forklift', -40.4, -23.4, -110), ...all('pallets', [-37.6, 5.4, 10], [-67.4, -9, 80], [-31.6, -10.6], [-54, -40.6, 20], [-37, -39.4, 70]),
    ...all('dockreel', [-27.4, 2.4], [-70.4, -21.6]), ...all('barrel', [-49.6, -2.8], [-36.8, -20.6], [-62.4, -41], [-24, -11.6]), ...all('fueldrum', [-44, -8.4], [-66.4, -31.6], [-33.4, -41.6]), p('propane', -58.4, -20.6), p('dockcone', -44, 2.4), p('dockcone', -26, -22, 40), ...all('dockcone', [-34.4, 4], [-23, -31.4], [-21.4, -33]),

    // ---- the quay under the cranes. Their legs stand on it, and their arms reach out over the river.
    ...all('dockcrane', [2, -4], [2, -26], [-9, -42]), ...all('bollard', [13.2, 5.6], [13.2, -7], [13.2, -12.6], [13.2, -22], [13.2, -38]), ...all('container', [-13.6, 6.6], [-4, 6.8], [-13.4, -25, 90], [8.6, -41.6, 90]), ...all('floodtower', [-15.6, -14], [11.6, -9.6], [-12.4, -40], [11.4, -30.4]),
    p('forklift', 6.8, -14, 160), ...all('pallets', [-15.6, -2, 90], [7.4, 1], [-6, -30.6, 30]), ...all('barrel', [-6.4, 2.6], [9.6, -20], [-15.8, -20.4]), p('fueldrum', -14.4, -33.4), p('propane', 7.4, -33.8), p('netheap', 10.4, -1.6, 40), ...all('crabpots', [11.6, 2.4], [11, -26.2, 90]), p('ropecoil', 11.8, -15.4), p('ropecoil', 11.4, 7),
    // Nobody goes round the gate.
    ...all('dockstack', [-9.2, -46.4, 0], [16.6, -47, 0]),

    // ---- the fish market
    ...all('fishstall', [-11, -55], [-6.8, -55], [4.6, -55], [8.8, -55], [18, -54.6], [-13.4, -66, 90], [-8, -66], [-2.4, -61.4, 90], [4.4, -61.6], [12, -67.4], [16.2, -67.4], [-6, -73.4], [-1.8, -73.4], [5, -73.6], [12.4, -75.4, 90], [18, -78], [22.4, -78], [-9.6, -80.4], [2.4, -80.6, 90], [15.6, -83.8]),
    ...all('hangfish', [-9, -58.4], [8, -58.2], [14.6, -61, 90], [-4.6, -69.4], [7.8, -70], [-12.4, -77, 90], [-4.4, -77.4], [18.6, -73], [20.4, -61.6]), ...all('icebin', [1.8, -56.6, 90], [22.4, -58.4, 90], [-11, -70], [10.2, -78.6, 90], [-14, -84], [24, -64, 90], [4.8, -84.4]),
    ...all('catchbox', [-13.6, -60, 20], [-0.4, -66.4, 40], [9.2, -64, -20], [20.6, -82.4], [-7, -84.4, 10], [15, -57, 70]), ...all('marketlamp', [-14.6, -57.6], [2.6, -58.6], [20, -56.4], [-10, -62.6], [9.6, -69], [-3.6, -80.6], [16.4, -71.6], [24.4, -80.6], [24.4, -66]),
    p('crabtrap', -14, -80.6), p('crabtrap', 22, -84), p('barrel', 23.8, -54), p('barrel', -1, -84), p('propane', 6.2, -76.8), p('fueldrum', 11.4, -58.8),

    // ---- the jetty
    ...all('bollard', [40, -67.6], [58, -67.6]), ...all('crabpots', [29, -74, 0], [44.6, -74.2, 0]), p('netheap', 60, -73.4, 20), ...all('floodtower', [32, -67.8], [52.6, -74.4]), p('ropecoil', 36.4, -73.8), p('catchbox', 27.4, -67.9, 10), p('barrel', 60.6, -69),
  ],

  weapons: [
    { weapon: 'shotgun', x: -50, z: 5.4 }, { weapon: 'smg', x: -69.6, z: -41.4 }, { weapon: 'rifle', x: -22, z: -40.6 }, { weapon: 'flamethrower', x: 10.4, z: 4.8 }, { weapon: 'chainsaw', x: 23.4, z: -74 },
  ],
  caches: [{ x: -70, z: 6 }, { x: -13.6, z: -76.4 }],
  throwables: [
    { throwable: 'frag', x: -52, z: 36 }, { throwable: 'molotov', x: -71.4, z: 1 }, { throwable: 'frag', x: -26.4, z: 5.6 }, { throwable: 'ice', x: -69.4, z: -13 }, { throwable: 'frag', x: -33.4, z: -24 }, { throwable: 'molotov', x: -46, z: -42 }, { throwable: 'ice', x: -16, z: 4.4 },
    { throwable: 'frag', x: 11.6, z: -36 }, { throwable: 'molotov', x: -15.6, z: -28 }, { throwable: 'frag', x: 21.4, z: -52 }, { throwable: 'ice', x: -14.4, z: -52 }, { throwable: 'molotov', x: 11, z: -84 }, { throwable: 'frag', x: 34.6, z: -68.6 }, { throwable: 'frag', x: 56, z: -68.6 },
  ],
  items: [
    { item: 'ammo', x: -63, z: 26 }, { item: 'medkit', x: -51, z: 24 }, { item: 'ammo', x: -36.6, z: 22 },
    { item: 'ammo', x: -66.6, z: -1.4 }, { item: 'medkit', x: -31.4, z: 0 }, { item: 'ammo', x: -39, z: -9 }, { item: 'armor', x: -69, z: -8 }, { item: 'medkit', x: -26.4, z: -13 }, { item: 'ammo', x: -55, z: -21.4 }, { item: 'medkit', x: -70.4, z: -30.4 }, { item: 'ammo', x: -40, z: -34 }, { item: 'medkit', x: -51, z: -39 }, { item: 'ammo', x: -23, z: -20.6 },
    { item: 'medkit', x: -15.6, z: -10 }, { item: 'ammo', x: 0, z: 5.6 }, { item: 'armor', x: 11.6, z: -5 }, { item: 'ammo', x: -9.6, z: -19 }, { item: 'medkit', x: 9.4, z: -27.4 }, { item: 'ammo', x: -15.4, z: -40.4 }, { item: 'medkit', x: 4.6, z: -42.6 },
    { item: 'ammo', x: -9, z: -52.4 }, { item: 'medkit', x: 13.6, z: -52.4 }, { item: 'ammo', x: -14.4, z: -63.4 }, { item: 'medkit', x: 0.4, z: -70.8 }, { item: 'ammo', x: 20.4, z: -65 }, { item: 'armor', x: 5.6, z: -82.6 }, { item: 'medkit', x: -11.6, z: -83.6 }, { item: 'ammo', x: 24, z: -82.4 },
    // Everything for the way across.
    { item: 'allammo', x: 38, z: -72.6 }, { item: 'medkit', x: 42.4, z: -68.6 }, { item: 'armor', x: 58.6, z: -71.6 },
    // The pier, for the fight.
    { item: 'allammo', x: 188.5, z: -43.4 }, { item: 'allammo', x: 166, z: -43.4 }, { item: 'allammo', x: 141, z: -43 }, { item: 'medkit', x: 174, z: -49.6 }, { item: 'medkit', x: 157, z: -42.6 }, { item: 'medkit', x: 141, z: -57 },
  ],

  zombies: [
    // The bank.
    ...pack('walker', [-54, 31], [-46.4, 23], [-40, 27]), ...pack('drowned', [-50, 29.6]),
    // The yard.
    ...pack('walker', [-44, 4], [-36, 1], [-30, 5], [-57, 5], [-68, 5.6], [-55, -9], [-61, -12.4], [-41.4, -8.6], [-33.6, -8], [-26, -8.6], [-67, -12], [-47, -21], [-56.6, -24.6], [-64.4, -22], [-38, -25], [-28, -25.6]), ...pack('runner', [-52, 1.4], [-24, -2], [-37, -11.6], [-52, -24], [-71, -24]), ...pack('brute', [-43.4, -25.4]),
    ...pack('walker', [-49, -35], [-41.6, -40], [-35, -34], [-31, -42], [-64, -39], [-23, -34]), ...pack('runner', [-44, -37], [-38, -42.4]),
    // The quay. The largest crowds stand where the loads come down.
    ...pack('walker', [-11.4, -7], [-10, -9.6], [-8, -7.4], [-7.4, -9], [-12, -9], [-9.4, -5.8], [-3, -1.6], [3, 4.4]), ...pack('runner', [-10.6, -11], [-6.4, -6]), ...pack('walker', [4.6, -21.6], [6.4, -24], [5, -25.6], [7, -21], [3.6, -23.6]), ...pack('brute', [5.4, -27.6]), ...pack('fishmonger', [9, -17]), ...pack('walker', [-9, -28.4], [-13, -36], [-4.4, -38.4], [2, -36.6]), ...pack('crab', [10.4, -11], [9.6, -12.6], [11, -23.6]),
    // The market.
    ...pack('fishmonger', [-9, -56.8, 0], [6.6, -56.8, 0], [-4.4, -71.6, 0], [14, -65.6, 0], [20, -79.8, 0]), ...pack('walker', [-4, -53.4], [0.6, -60], [-12, -63.6], [10.6, -63], [18, -63.6], [-7.8, -76], [2.4, -76.6], [9.4, -81.6], [20, -70.6], [-1.4, -83]), ...pack('runner', [14.4, -59], [-9, -78.6], [13.6, -80], [24, -61]), ...pack('drowned', [6, -66.6], [-14, -74.8]), ...pack('brute', [16, -76]),
    // Those who wanted to get away by boat.
    ...pack('walker', [33, -71], [37, -69.6], [45, -72], [54, -71]), ...pack('runner', [42, -71], [57.6, -72.4]),
  ],

  spawns: [
    { x: -71, z: 35 }, { x: -38, z: 37 }, { x: -71.6, z: 6 }, { x: -22.4, z: 5 }, { x: -71, z: -10.4 }, { x: -23, z: -10 }, { x: -71.4, z: -22 }, { x: -22.6, z: -21 }, { x: -70, z: -42.6 }, { x: -42, z: -43 }, { x: -22.4, z: -43 },
    { x: -16.4, z: 3 }, { x: 12, z: 0 }, { x: -16, z: -17 }, { x: 12, z: -24 }, { x: -16, z: -42 }, { x: 12, z: -40 },
    { x: -14.6, z: -53.6 }, { x: 24.4, z: -52 }, { x: -12, z: -84.6 }, { x: 24, z: -84.8 }, { x: -6, z: -85 }, { x: 12.4, z: -83 }, { x: 28, z: -69 }, { x: 60.6, z: -71 },
  ],
};
/** Where the shut containers are, as props of the same size, for whoever plans round them. */
export const SHUT_SHAPES = SHUT.map((o) => ({ x: o.x, z: o.z, along: Math.abs(Math.round(Math.sin((o.rot * Math.PI) / 180))) === 1 }));
