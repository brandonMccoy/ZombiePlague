import { b, p, type BuildingDef, type LevelDef, type PropPlacement } from './level';
import type { PropId } from './props';
import type { ZombieId } from './zombies';

/**
 * The first level: one way through a blocked city, to a parking lot.
 * Streets run on a grid. At every crossroads all but one way out is shut, so the route below is the only one there is.
 * Streets that would lead back onto the route are shut in the middle, and leave a dead end worth looking into.
 */
const X = [0, 46, 92, 138], Z = { A: 0, B: -44, C: -88, D: -132 };
/** Metres from the middle of a street to its kerb, and to the walls. */
const KERB = 5.5, WALL = 9.5;

/** The corners of the route, from the start to the gate of the parking lot. */
export const ROUTE: readonly (readonly [x: number, z: number])[] = [
  [-32, Z.A], [X[0], Z.A], [X[0], Z.B], [X[1], Z.B], [X[1], Z.A], [X[2], Z.A], [X[2], Z.B], [X[3], Z.B],
  [X[3], Z.C], [X[2], Z.C], [X[2], Z.D], [X[1], Z.D], [X[1], Z.C], [32, Z.C],
];

const BOUNDS = { x0: -44, z0: -156, x1: 160, z1: 22 };
const ALONG_X = [Z.A, Z.B, Z.D].map((z) => ({ x0: -56, x1: 172, z })).concat({ x0: 36.5, x1: 172, z: Z.C });
const ALONG_Z = [{ x: X[0], z0: -66, z1: 34 }, ...X.slice(1).map((x) => ({ x, z0: -168, z1: 34 }))];

const roads = [
  ...ALONG_X.map(({ x0, x1, z }) => ({ x0, x1, z0: z - KERB, z1: z + KERB })),
  ...ALONG_Z.map(({ x, z0, z1 }) => ({ x0: x - KERB, x1: x + KERB, z0, z1 })),
];
const sidewalks = [
  ...ALONG_X.flatMap(({ x0, x1, z }) => [{ x0, x1, z0: z - WALL, z1: z - KERB }, { x0, x1, z0: z + KERB, z1: z + WALL }]),
  ...ALONG_Z.flatMap(({ x, z0, z1 }) => [{ x0: x - WALL, x1: x - KERB, z0, z1 }, { x0: x + KERB, x1: x + WALL, z0, z1 }]),
];

type Way = 'N' | 'S' | 'E' | 'W';
/** Shuts one way out of a crossroads from wall to wall. Two long pieces overlap, or a long one stands between two short ones. The front faces the crossroads. */
function shut(x: number, z: number, way: Way, pieces: [PropId, PropId] | [PropId, PropId, PropId], away = 11): PropPlacement[] {
  const rot = { N: 0, S: 180, E: -90, W: 90 }[way], at = pieces.length === 2 ? [-4.5, 4.5] : [-7, 0, 7];
  // The second of two alike is turned round, so they do not look like copies. A roadblock has to keep its barriers in line.
  const turn = (i: number) => rot + (i === 1 && pieces.length === 2 && pieces[0] === pieces[1] && ['bodypile', 'trashfire', 'wirewall'].includes(pieces[0]) ? 180 : 0);
  return pieces.map((prop, i) => (way === 'N' || way === 'S' ? p(prop, x + at[i], z + (way === 'N' ? -away : away), turn(i)) : p(prop, x + (way === 'W' ? -away : away), z + at[i], turn(i))));
}

interface Half { h: number; color: number; /** Middle of a dead end alley, 3 m wide. */ alley?: number; signs?: [string, number][] }
const ALLEY = 1.5;
function row(x0: number, x1: number, z0: number, z1: number, { h, color, alley, signs = [] }: Half): BuildingDef[] {
  const spans = alley === undefined ? [[x0, x1]] : [[x0, alley - ALLEY], [alley + ALLEY, x1]];
  return spans.map(([a, c], i) => b(a, z0, c, z1, h - i * 1.3 * (h > 6 ? 1 : 0.2), i ? shade(color) : color, signs[i]?.[0], signs[i]?.[1]));
}
const shade = (color: number) => ((color >> 1) & 0x7f7f7f) + 0x2a2a28;

/** A block of 27 by 25 m. Its south side is tall. Its north side is low, or it would hide the street behind it. `notch` opens an alley onto the street beside it. */
function block(x0: number, z0: number, south: Half, north: Half, notch = '', x1 = x0 + 27): BuildingDef[] {
  const mid = z0 + 12, west = notch.includes('W') ? x0 + 9 : x0, east = notch.includes('E') ? x1 - 9 : x1;
  const out = [...row(x0, x1, mid, z0 + 25, south), ...row(west, east, z0, mid, north)];
  if (west > x0) out.push(b(x0, z0, west, mid - 3, north.h, shade(north.color)));
  if (east < x1) out.push(b(east, z0, x1, mid - 3, north.h, shade(north.color)));
  return out;
}

/** Lamps stand on the pavement and lean over the road. */
const lampsX = (z: number, ...xs: number[]) => xs.map((x, i) => p('lamp', x, z + (i % 2 ? 6.4 : -6.4), i % 2 ? 180 : 0));
const lampsZ = (x: number, ...zs: number[]) => zs.map((z, i) => p('lamp', x + (i % 2 ? 6.4 : -6.4), z, i % 2 ? -90 : 90));

/** Several of one kind around a spot. */
const pack = (zombie: ZombieId, ...at: [number, number][]) => at.map(([x, z]) => ({ zombie, x, z }));

export const WAY_OUT: LevelDef = {
  goal: { reach: { x0: 20, z0: -95, x1: 34.5, z1: -81 }, name: 'the parking lot', gate: { x: 36.5, z0: -93.4, z1: -82.6, sign: 'PARKING' } },
  lot: {
    name: 'The Long Hauler', x: 13.5, z: -91,
    lot: { x0: -9.5, z0: -114, x1: 36.5, z1: -68 }, roam: { x0: -7, z0: -107, x1: 33.4, z1: -76 },
    way: { x: 36.5, z0: -93.4, z1: -82.6 }, exit: { x: -9.5, z0: -94, z1: -87.5 },
    leave: { x0: -24, z0: -94, x1: -12, z1: -87.5 }, start: { x: 30, z: -88 },
  },
  bounds: BOUNDS,
  start: { x: -32, z: 1, facing: 90 },
  wake: 28,
  roads, sidewalks,
  // The parking lot, and one behind the shops of the second street.
  lots: [{ x0: -9.5, z0: -114, x1: 36.5, z1: -68 }, { x0: -46, z0: -94, x1: -9.5, z1: -87.5 }, { x0: 61, z0: 9.5, x1: 77, z1: 22 }],
  parks: [{ x0: 106, z0: -111, x1: 124, z1: -97.5 }],

  buildings: [
    // Between the first two streets, west to east.
    ...block(-44, -34.5, { h: 11, color: 0x8a5a48, alley: -26, signs: [['MOTEL', 0xd8a13c], ['PAWN SHOP', 0x4fbf6b]] }, { h: 3.8, color: 0x7f6652 }, 'E', -WALL),
    ...block(9.5, -34.5, { h: 12, color: 0x7b4a42, alley: 26, signs: [['LAUNDRY', 0x4a86d8]] }, { h: 3.6, color: 0x6c7466, alley: 17 }, 'E'),
    ...block(55.5, -34.5, { h: 13, color: 0x9a7b5c, alley: 68, signs: [['DINER', 0xd8503c], ['PHARMACY', 0x4fbf6b]] }, { h: 3.8, color: 0x86604c, alley: 66 }, 'E'),
    ...block(101.5, -34.5, { h: 10, color: 0x66707a }, { h: 3.6, color: 0x74675c, alley: 115 }),
    b(147.5, -34.5, 160, -9.5, 6, 0x5e666c),
    // North of the second street. The parking lot lies behind the shops in the west.
    b(-44, -80, -9.5, -53.5, 9, 0x6f7a80, 'BANK', 0xd8b84a),
    // An alley leads out of the lot, once its gate opens. What stands south of it is low, or it would hide it.
    b(-44, -87.5, -9.5, -80, 3.6, 0x7f6652), b(-44, -114, -9.5, -94, 9, 0x5e666c),
    ...row(9.5, 36.5, -65, -53.5, { h: 7.5, color: 0x8c8571, alley: 24, signs: [['GROCERY', 0xd8a13c], ['LIQUOR', 0xc85ab0]] }), b(9.5, -68, 36.5, -65, 6.4, 0x6b5f58),
    ...block(55.5, -78.5, { h: 14, color: 0x5f6b74, signs: [['HOTEL', 0xd8a13c]] }, { h: 4, color: 0x666a72 }),
    ...block(101.5, -78.5, { h: 12, color: 0x8a5a48, alley: 113, signs: [['TOOLS', 0xd8a13c], ['BAR', 0xd8503c]] }, { h: 3.7, color: 0x75604f, alley: 109 }, 'E'),
    b(147.5, -78.5, 160, -53.5, 11, 0x7d6a58),
    // North of the third street. The gap in the middle is a small park.
    b(-9.5, -122.5, 36.5, -114, 4, 0x6b5f58),
    ...block(55.5, -122.5, { h: 10, color: 0x7b4a42 }, { h: 3.6, color: 0x7f6652 }, 'EW'),
    b(101.5, -111, 106, -97.5, 7, 0x7d6a58), b(124, -111, 128.5, -97.5, 7, 0x66707a), b(101.5, -122.5, 128.5, -111, 9, 0x9a7b5c, 'CLINIC', 0x4a86d8),
    b(147.5, -122.5, 160, -97.5, 9, 0x6f7a80),
    // North of the last street.
    b(-44, -156, 36.5, -141.5, 9, 0x5e666c),
    ...row(55.5, 82.5, -156, -141.5, { h: 12, color: 0x8c8571, alley: 71, signs: [['THEATER', 0xc85ab0], ['GARAGE', 0xd8b84a]] }),
    b(101.5, -156, 160, -141.5, 10, 0x74675c),
    // South of the first street, low.
    ...row(-44, -9.5, 9.5, 22, { h: 3.6, color: 0x7f6652, alley: -20 }),
    b(9.5, 9.5, 36.5, 22, 3.4, 0x86604c), b(55.5, 9.5, 61, 22, 3.8, 0x6c7466), b(77, 9.5, 82.5, 22, 3.5, 0x74675c), b(101.5, 9.5, 160, 22, 4, 0x666a72),
  ],

  props: [
    // ---- what shuts the streets, in the order the player meets it
    ...shut(-29, Z.A, 'W', ['buswreck', 'buswreck']),
    ...shut(X[0], Z.A, 'E', ['roadblock', 'roadblock']), ...shut(X[0], Z.A, 'S', ['wirewall', 'wirewall'], 11),
    ...shut(X[0], Z.B, 'N', ['rubble', 'rubble'], 11.6), ...shut(X[0], Z.B, 'W', ['barricade', 'bodypile', 'barricade']),
    ...shut(X[1], Z.B, 'N', ['trashfire', 'trashfire']), ...shut(X[1], Z.B, 'E', ['pileup', 'pileup']),
    ...shut(X[1], Z.A, 'S', ['buswreck', 'buswreck'], 10.8),
    ...shut(X[2], Z.A, 'E', ['rubble', 'rubble'], 11.6), ...shut(X[2], Z.A, 'S', ['barricade', 'trashfire', 'barricade']),
    ...shut(X[2], Z.B, 'N', ['roadblock', 'roadblock']),
    ...shut(X[3], Z.B, 'E', ['trashfire', 'trashfire']), ...shut(X[3], Z.B, 'S', ['bodypile', 'bodypile']),
    ...shut(X[3], Z.C, 'N', ['pileup', 'pileup']), ...shut(X[3], Z.C, 'E', ['rubblesmall', 'buswreck', 'rubblesmall']),
    ...shut(X[2], Z.C, 'W', ['bodypile', 'bodypile']), ...shut(X[2], Z.C, 'S', ['wirewall', 'wirewall'], 11),
    ...shut(X[2], Z.D, 'E', ['roadblock', 'roadblock']), ...shut(X[2], Z.D, 'N', ['rubblesmall', 'buswreck', 'rubblesmall']),
    ...shut(X[1], Z.D, 'W', ['rubble', 'rubble'], 11.6), ...shut(X[1], Z.D, 'N', ['pileup', 'pileup']),
    ...shut(X[1], Z.C, 'E', ['trashfire', 'trashfire']), ...shut(X[1], Z.C, 'S', ['roadblock', 'roadblock']),

    // ---- left standing at the crossroads
    p('burntcar', 3.6, -47.4, 35), p('sandbags', 42.8, -46.6, 70), p('sedan', 49.6, 3.2, -30), p('barrier', 88.4, 3.2, 24), p('sawhorse', 89.4, -49.4, 10), p('sawhorse', 94.6, -49.8, -8), p('taxi', 95.6, -40.4, 38),
    p('burntcar', 141.4, -46.8, 50), p('sedan', 134.6, -91.2, -35), p('sandbags', 95.6, -90.6, 40), p('police', 95.4, -135, 58), p('burntcar', 42.4, -134.8, 118), p('barrier', 49.8, -85, 30),

    // ---- first street
    p('taxi', -22, -3.4, 12), p('sedan', -14.5, 3, -18), p('burntcar', -6.5, -4.2, 70), p('barrier', -17, -5.6, 4), p('trash', -28, -8), p('dumpster', -26, -20.6),
    p('hydrant', -12, 6.6), p('bench', -36, -8.6), p('sawhorse', 6.4, -4, 80), p('sawhorse', 6.8, 2.6, 100),
    // North, to the second street.
    p('sedan', 2.6, -15, 84), p('ambulance', -2.8, -24, 101), p('barrier', 3.4, -28.5, 12), p('trash', 7.8, -20), p('sandbags', 1.6, -33.4, 8),
    // Second street.
    p('burntcar', 13.5, -46.4, 24), p('taxi', 21.5, -41, -12), p('police', 30, -46.8, 158), p('barrier', 27, -41.2, 82), p('trash', 12.8, -36.6), p('crate', 34.4, -51.6), p('crate', 33.4, -52.4, 24),
    p('hydrant', 20, -37.4), p('firebarrel', 10.6, -51.4),
    // Back south.
    p('sedan', 43.4, -31, 96), p('burntcar', 48.8, -22.4, 66), p('barrier', 42.6, -17, -8), p('container', 50.2, -12.6, 88), p('trash', 38.4, -28), p('bench', 37.6, -14, 90),
    // The dead end behind the police.
    p('sedan', 29, 3.6, 6), p('crate', 19.4, 7.6), p('crate', 20.8, 8, 30), p('firebarrel', 23.4, -4.4),
    // Third street, with a small parking lot on its south side.
    p('ambulance', 57.5, 3.2, -9), p('sedan', 62, -3.8, 5), p('barrier', 68.4, 1.2, 74), p('barrier', 68.8, -3.5, 96), p('taxi', 76, 3.4, 168), p('burntcar', 82.6, -2.6, 38), p('dumpster', 59, -8.4), p('trash', 73.4, -8.2),
    p('sedan', 63.8, 17, 90), p('sedan', 73.4, 16.6, 87), p('hydrant', 80.4, 6.6), p('sandbags', 86, 2.4, 92),
    // North again.
    p('taxi', 94.8, -14.6, 94), p('burntcar', 89.4, -21.6, 118), p('sedan', 95, -29.4, 72), p('barrier', 89, -31.8, 6), p('trash', 99.6, -24), p('crate', 74.6, -23.2),
    // The dead end west of it.
    p('container', 76.6, -47.2, 6), p('firebarrel', 73, -39.4), p('sandbags', 81.6, -42, 84),
    // Fourth street.
    p('police', 104, -41.4, 22), p('barrier', 107.8, -46.6, 88), p('sedan', 114, -47.4, -6), p('burntcar', 119.6, -40.8, 30), p('ambulance', 127, -46.8, 172), p('trash', 121, -51.8), p('dumpster', 106.6, -51.9), p('bench', 124, -36),
    // North to the third row.
    p('sedan', 135.6, -56.8, 82), p('container', 140.8, -64.8, 93), p('taxi', 134.8, -72, 104), p('barrier', 140.6, -73.6, -10), p('burntcar', 140.4, -78.4, 80), p('trash', 145.8, -60),
    // West, past the park.
    p('sandbags', 129, -86, 88), p('sandbags', 128.8, -89.4, 95), p('sedan', 122, -84.8, 10), p('burntcar', 114.4, -91, -20), p('taxi', 107, -85, 160), p('barrier', 102, -90, 80), p('trash', 118, -80.4),
    p('fence', 109, -97.6), p('fence', 121, -97.6), p('tree', 109.4, -106.6), p('tree', 120.4, -105), p('bench', 115, -109.2), p('tree', 122, -109),
    // North to the last street.
    p('ambulance', 94.6, -101.6, 84), p('sedan', 89.2, -108.8, 98), p('burntcar', 95, -115.6, 62), p('sandbags', 89.6, -119.8, 5), p('trash', 84.6, -104), p('dumpster', 76, -111.8, 0),
    // Last street.
    p('bus', 73.6, -129, 7), p('sedan', 80.6, -135.8, -8), p('police', 60.6, -134.6, 28), p('barrier', 66, -136, 86), p('barrier', 57.2, -129.2, 84), p('trash', 78, -123.8), p('hydrant', 63, -138.4),
    // South to the gate.
    p('taxi', 43.6, -118.6, 88), p('burntcar', 49, -111, 104), p('barrier', 43.4, -106.4, 6), p('sedan', 49.2, -102.4, 80), p('sandbags', 45, -97.6, 3), p('dumpster', 62.4, -112, 0),

    // ---- the parking lot: open in the middle, for what will wait there one day
    ...[-111.6, -106, -100.4, -96.4].map((z) => p('fence', 36.5, z, 90)), ...[-79.6, -74, -71].map((z) => p('fence', 36.5, z, 90)),
    ...[-6.5, -0.7, 5.1].map((x) => p('fence', x, -68, 0)), p('fence', 6.6, -68, 0),
    p('firebarrel', 35.4, -94.4), p('firebarrel', 35.4, -81.6),
    p('sedan', -4.8, -110.6, 90), p('sedan', 1.6, -110.4, 88), p('burntcar', 11.2, -110.8, 92), p('taxi', 24, -110.6, 90), p('sedan', 30.4, -110.4, 91),
    p('sedan', -1.6, -71.6, 90), p('burntcar', 8, -71.4, 87), p('ambulance', 20.8, -72, 90), p('sedan', 30.4, -71.6, 92),

    p('barrel', 1, -100.6), p('fueldrum', 26.4, -101.4), p('barrel', 27.6, -80.4), p('propane', 0.4, -80.6),

    // ---- lamps
    ...lampsX(Z.A, -34, -16), ...lampsZ(X[0], -14, -31), ...lampsX(Z.B, 12, 31), ...lampsZ(X[1], -33, -13), ...lampsX(Z.A, 60, 79), ...lampsX(Z.A, 28),
    ...lampsZ(X[2], -13, -33), ...lampsX(Z.B, 103, 126), ...lampsZ(X[3], -57, -76), ...lampsX(Z.C, 127, 104), ...lampsZ(X[2], -99, -121), ...lampsX(Z.D, 81, 58), ...lampsZ(X[1], -120, -99),
    p('lamp', -8.4, -84.6, 90), p('lamp', 14, -112, 0), p('lamp', 14, -70, 180), p('lamp', -8.4, -103, 90), p('lamp', 35.2, -103.4, -90), p('lamp', 35.2, -78, -90),

    // ---- what explodes
    p('barrel', -10.4, -2.6), p('fueldrum', -1.4, -18.4), p('barrel', 3.9, -23),
    p('propane', 17.2, -50.4), p('barrel', 24.8, -46.6), p('fueldrum', 25.6, -45.6), p('barrel', 41.6, -25), p('fueldrum', 48.6, -17.4),
    p('barrel', 65.2, 3.6), p('propane', 71.6, -5), p('fueldrum', 79, -4.4), p('propane', 66, 19.6), p('barrel', 91.2, -26.2), p('barrel', 92, -26.9), p('fueldrum', 88.6, -15.4),
    p('fueldrum', 110.6, -43), p('barrel', 117, -44.4), p('propane', 123.2, -43.6), p('barrel', 137.4, -68.4), p('fueldrum', 137.8, -76.2), p('barrel', 136, -61.2),
    p('barrel', 118.2, -88), p('fueldrum', 111, -87.4), p('propane', 112.6, -101.4), p('barrel', 92.2, -105.4), p('fueldrum', 92.6, -112.6),
    p('barrel', 70, -134.2), p('propane', 64, -130.4), p('fueldrum', 77.2, -133.2), p('barrel', 46.6, -114.8), p('barrel', 47.2, -106.8), p('fueldrum', 46, -101.6),
    // ---- power units, their backs to the wall
    p('powerunit', -14, -8.65), p('powerunit', 29, -52.65), p('powerunit', 54.6, -24, -90), p('powerunit', 65.6, -8.65), p('powerunit', 100.6, -20, -90), p('powerunit', 111, -52.65),
    p('powerunit', 146.6, -68, -90), p('powerunit', 112, -79.4, 180), p('powerunit', 83.4, -109.6, 90), p('powerunit', 74, -140.6), p('powerunit', 37.4, -118.4, 90),
  ],

  weapons: [
    { weapon: 'shotgun', x: -26, z: -15.5 },
    { weapon: 'smg', x: 20, z: 1.6 },
    { weapon: 'flamethrower', x: 69, z: 14.6 },
    { weapon: 'rifle', x: 78.4, z: -42.6 },
    { weapon: 'minigun', x: 115, z: -105 },
  ],
  throwables: [
    { throwable: 'frag', x: -20, z: 15 }, { throwable: 'molotov', x: -15, z: -24 }, { throwable: 'ice', x: 17, z: -30 },
    { throwable: 'frag', x: 24, z: -58 }, { throwable: 'molotov', x: 26, z: -15 }, { throwable: 'frag', x: 66, z: -29 }, { throwable: 'ice', x: 68, z: -14 },
    { throwable: 'molotov', x: 113, z: -58 }, { throwable: 'frag', x: 121.6, z: -68 }, { throwable: 'ice', x: 109, z: -73.6 }, { throwable: 'molotov', x: 118, z: -107 },
    { throwable: 'frag', x: 80.6, z: -112 }, { throwable: 'molotov', x: 71, z: -148 }, { throwable: 'ice', x: 58, z: -112 },
    { throwable: 'frag', x: 20, z: -106.4 }, { throwable: 'molotov', x: 7, z: -76 }, { throwable: 'ice', x: -7, z: -97 },
  ],
  items: [
    { item: 'ammo', x: -20, z: 7.8 }, { item: 'medkit', x: 7.6, z: -13 }, { item: 'armor', x: -7.4, z: -36 },
    { item: 'ammo', x: 15.6, z: -51.6 }, { item: 'medkit', x: 38.4, z: -40 }, { item: 'ammo', x: 53.4, z: -28 },
    { item: 'medkit', x: 23.4, z: 0.4 }, { item: 'armor', x: 26, z: -18.4 }, { item: 'ammo', x: 22, z: 5 },
    { item: 'medkit', x: 69, z: 19 }, { item: 'ammo', x: 70, z: -7.4 }, { item: 'ammo', x: 85, z: -20 }, { item: 'armor', x: 71.6, z: -44 }, { item: 'medkit', x: 75, z: -51 },
    { item: 'medkit', x: 100, z: -12 }, { item: 'ammo', x: 115, z: -29 }, { item: 'medkit', x: 130, z: -36.4 }, { item: 'ammo', x: 145.4, z: -70 },
    { item: 'armor', x: 131.2, z: -66 }, { item: 'medkit', x: 145.2, z: -82 }, { item: 'ammo', x: 112.6, z: -108.6 }, { item: 'medkit', x: 119, z: -100.6 },
    { item: 'ammo', x: 99.8, z: -108 }, { item: 'medkit', x: 85, z: -117 }, { item: 'armor', x: 71, z: -144.4 }, { item: 'ammo', x: 68.4, z: -124.4 },
    { item: 'medkit', x: 53.4, z: -122 }, { item: 'ammo', x: 53.4, z: -105 }, { item: 'medkit', x: 38.4, z: -108 },
    // In the corners of the lot, for the fight.
    { item: 'medkit', x: -7, z: -105 }, { item: 'ammo', x: 33.4, z: -105.4 }, { item: 'medkit', x: 33.6, z: -76.6 }, { item: 'ammo', x: -7, z: -77 }, { item: 'armor', x: 14, z: -75.4 }, { item: 'ammo', x: 14, z: -106.4 },
  ],

  zombies: [
    // The first street is quiet.
    ...pack('walker', [-16, -1], [-11, 1], [-5, 2.4], [-26, -13], [2, -3]),
    ...pack('walker', [0, -14], [-1, -20], [2, -31], [-4, -34]), ...pack('runner', [5, -26]),
    // Dogs at the second.
    ...pack('walker', [14, -42], [18, -45], [22, -49], [33, -42], [29, -43]), ...pack('dog', [17, -39], [18.4, -38.8], [15.6, -40]), ...pack('bloater', [24, -51]), ...pack('runner', [38, -46]),
    ...pack('walker', [45, -30], [47, -27], [44, -20], [46.6, -12]), ...pack('brute', [46, -16.4]), ...pack('runner', [52, -21], [40.4, -24]),
    ...pack('walker', [30, -1], [26, 1], [22, 2.6]), ...pack('bloater', [32, -4]),
    // The third.
    ...pack('walker', [60, 0], [64.6, 0.4], [72, 0], [74, -3], [79, 0]), ...pack('runner', [66, 7.4], [82, 6]), ...pack('matron', [71, 11.4]), ...pack('bloater', [77, -0.8]), ...pack('brute', [84.6, -6]),
    ...pack('walker', [92, -16], [91, -19], [93, -35], [86.6, -29]), ...pack('dog', [98, -27.4], [98.4, -29], [97.8, -30.8]), ...pack('runner', [92, -23.6]),
    ...pack('walker', [73, -42], [80, -39.6]), ...pack('matron', [70.6, -48.4]),
    // The fourth.
    ...pack('walker', [106, -44], [112, -41], [116, -50], [122, -46.4], [124, -39.6]), ...pack('runner', [109, -49.8], [120, -44]), ...pack('brute', [114.6, -38.4], [130, -42]), ...pack('bloater', [113.6, -44.4]),
    ...pack('walker', [138.4, -59.8], [139, -70], [133, -66], [138, -80]), ...pack('dog', [144, -72], [144.6, -73.6], [142.8, -74.6]), ...pack('runner', [138, -73.4], [132, -76]), ...pack('matron', [134, -83]),
    // Past the park.
    ...pack('walker', [125, -88], [118, -85], [113, -94], [108, -89], [104, -87]), ...pack('runner', [116, -99], [114, -103.4], [100, -84]), ...pack('brute', [115, -95.6]), ...pack('bloater', [122, -91], [105, -92.6]),
    ...pack('walker', [92, -99], [90, -103], [93, -118], [87, -113]), ...pack('dog', [98, -112.4], [98.6, -114], [98, -115.6]), ...pack('runner', [92.6, -108.6], [97.6, -120]), ...pack('brute', [92, -122]),
    // The last street, and the gate.
    ...pack('walker', [84, -132], [81, -131.4], [68, -132], [62, -127.4], [56, -133]), ...pack('runner', [73, -136.4], [65, -139.4], [54, -137]), ...pack('matron', [70.6, -138.4]), ...pack('brute', [60, -131]), ...pack('bloater', [76, -138]),
    ...pack('walker', [46, -121], [44, -113.6], [47, -98.6], [43, -101]), ...pack('dog', [40, -104], [40.4, -102.4], [39.8, -100.6]), ...pack('runner', [51.6, -108], [46, -92], [49, -87]), ...pack('brute', [44, -89], [41, -85]), ...pack('matron', [46, -84]),
  ],

  spawns: [
    { x: -26, z: -17.6 }, { x: -20, z: 18 }, { x: -17, z: -24 }, { x: 17, z: -25 }, { x: 26, z: -19.6 }, { x: 29, z: -24 }, { x: 24, z: -62.6 }, { x: 18.6, z: -4.6 },
    { x: 68, z: -19.6 }, { x: 69, z: 20.6 }, { x: 77, z: -24 }, { x: 66, z: -25 }, { x: 65, z: -46 }, { x: 115, z: -25 }, { x: 113, z: -63.6 }, { x: 109, z: -69.4 }, { x: 121, z: -68 },
    { x: 107.6, z: -109.6 }, { x: 79, z: -112 }, { x: 60, z: -112 }, { x: 71, z: -152 },
    // At the foot of what shuts the streets, where the player has left or not come yet.
    { x: -36, z: 3 }, { x: 0, z: 7.6 }, { x: -6.6, z: -46 }, { x: 46, z: -51.6 }, { x: 46, z: 7.4 }, { x: 92, z: 7 }, { x: 99.6, z: 2 }, { x: 92, z: -52 }, { x: 145.4, z: -44 }, { x: 138, z: -36.4 },
    { x: 138, z: -96 }, { x: 145.6, z: -88 }, { x: 84.6, z: -88 }, { x: 92, z: -80 }, { x: 99.4, z: -132 }, { x: 92, z: -139.6 }, { x: 38.6, z: -132 }, { x: 46, z: -139.4 }, { x: 53.6, z: -88 }, { x: 46, z: -80.6 },
  ],
};
