import { b, p, type Deck, type FloorPaint, type LevelDef, type PropPlacement, type Ramp, type Rect } from './level';
import type { PropId } from './props';
import type { ZombieId } from './zombies';

/**
 * The second level: up through a parking garage, floor by floor, to its roof.
 *
 * The floors do not lie over each other. Each has ground of its own, north of the one below it, with a street between them that a ramp
 * climbs across. So no ceiling can hide the player, and the street in the gap sinks away from floor to floor.
 *
 * A floor is 46 m wide and 32 m deep: a row of parked cars, an aisle, two rows back to back, an aisle and a last row. Ramps come in
 * from the south on one side and leave to the north on the other. What is parked or has crashed leaves one way through.
 */
const BAY = 2.7, FIRST = 8.1, BAYS = 11;
const WIDE = FIRST * 2 + BAY * BAYS, DEEP = 32, ROOF_DEEP = 44, GAP = 18, STOREY = 3.2, SIDE = 8;
/** Half of a low wall lies on the floor it stands round, metres. */
const EDGE = 0.3;
const FLOORS = 5;
const PITCH = DEEP + GAP;
const height = (floor: number) => 0.15 + STOREY * floor;

/** A place on a floor: metres from its west edge, and north from its south edge. */
const on = (floor: number, x: number, north: number) => ({ x, z: -PITCH * floor - north });
type Spot = [x: number, north: number];

/** Middles of the aisles, of the ways along both sides, and of the four rows of cars. */
const SOUTH = 8.1, NORTH = 24.1, WEST = 4, EAST = WIDE - 4;
const ROWS = [2.9, 13.6, 18.4, 29.2];

/** The corners of the way up, from the start to the way onto the roof. */
export const CLIMB: readonly (readonly [x: number, z: number])[] = [
  [19, 9.5], [WEST, 9.5],
  ...([
    // 1: in from the street, and across in the middle.
    [0, WEST, SOUTH], [0, 21.6, SOUTH], [0, 21.6, NORTH], [0, EAST, NORTH],
    // 2: all along the north aisle.
    [1, EAST, NORTH], [1, WEST, NORTH],
    // 3: all along the south aisle.
    [2, WEST, SOUTH], [2, EAST, SOUTH],
    // 4: across, and back again.
    [3, EAST, SOUTH], [3, 32.4, SOUTH], [3, 32.4, NORTH], [3, 21.6, NORTH], [3, 21.6, SOUTH], [3, WEST, SOUTH],
    // 5: across early, then along the north aisle.
    [4, WEST, SOUTH], [4, 21.6, SOUTH], [4, 21.6, NORTH], [4, EAST, NORTH],
    [5, EAST, 10], [5, 23, 10],
  ] as const).map(([floor, x, north]) => { const { z } = on(floor, x, north); return [x, z] as const; }),
];

const CARS: Record<string, PropId> = { s: 'sedan', t: 'taxi', b: 'burntcar', p: 'police' };
/** The four rows of a floor from south to north, one letter for each bay from west to east. A dot is an empty bay. */
function parked(floor: number, rows: readonly string[]): PropPlacement[] {
  return rows.flatMap((row, r) => [...row].flatMap((c, i) => {
    if (!CARS[c]) return [];
    // Nobody parks quite straight.
    const odd = ((i * 37 + r * 17 + floor * 29) % 11) / 10 - 0.5, { x, z } = on(floor, FIRST + BAY * (i + 0.5) + odd * 0.24, ROWS[r] + (((i * 23 + floor * 7) % 9) / 8 - 0.5) * 0.3);
    return [p(CARS[c], x, z, ((i + r) % 3 ? 90 : -90) + odd * 5)];
  }));
}

const COLUMNS = [0, 3, 7, 11].map((i) => FIRST + BAY * i);
const pillars = (floor: number) => COLUMNS.flatMap((x) => [11.1, 20.9].map((north) => { const at = on(floor, x, north); return p('pillar', at.x, at.z); }));

function paint(floor: number, up: 'E' | 'W'): FloorPaint[] {
  const out: FloorPaint[] = [], put = (x: number, north: number, w: number, d: number, tone: 'white' | 'yellow' = 'white', turn = 0) => out.push({ ...on(floor, x, north), w, d, tone, turn });
  for (const north of ROWS) for (let i = 0; i <= BAYS; i++) put(FIRST + BAY * i, north, 0.11, 4.7);
  put(FIRST + (BAY * BAYS) / 2, 16, BAY * BAYS, 0.11);
  const way = up === 'E' ? 1 : -1, from = up === 'E' ? WEST : EAST, to = up === 'E' ? EAST : WEST, word = (text: string, x: number, north: number, size: number, tone: 'white' | 'yellow' = 'white', turn = 0) => out.push({ word: text, ...on(floor, x, north), size, tone, turn });
  word(String(floor + 1), from, 4.6, 4.2, 'yellow');
  word('UP', to, 25.4, 2);
  // Arrows point the way out, which is up.
  for (const x of [12, 30]) for (const north of [SOUTH, NORTH]) word('→', x + (north === SOUTH ? 4 : 0), north, 2.2, 'white', way > 0 ? 0 : 180);
  for (const north of [28.6, 31]) word('→', to, north, 2, 'white', 90);
  // Hatched where nobody may stop.
  for (let i = 0; i < 7; i++) put(to, 12.4 + i * 1.15, 4.4, 0.2, 'yellow', 28);
  return out;
}

/** Every pillar can hold a light on the side of the aisle. */
const lit = (floor: number, south: string, north: string) => [south, north].flatMap((row, r) => [...row].flatMap((c, i) => (c === '.' ? [] : [{ ...on(floor, COLUMNS[i], r ? 21.25 : 10.75), turn: r ? 180 : 0, ...(c === 'x' ? { failing: true as const } : {}) }])));

const decks: Deck[] = Array.from({ length: FLOORS }, (_, i) => ({ x0: 0, x1: WIDE, z0: -PITCH * i - DEEP, z1: -PITCH * i, y: height(i), name: `Level ${i + 1}`, paint: paint(i, i % 2 ? 'W' : 'E') }));
const ROOF = -PITCH * FLOORS;
decks.push({
  x0: 0, x1: WIDE, z0: ROOF - ROOF_DEEP, z1: ROOF, y: height(FLOORS), name: 'The roof', open: true,
  paint: [
    ...[2.9, 41.1].flatMap((north) => Array.from({ length: 10 }, (_, i): FloorPaint => ({ ...on(FLOORS, 3 + BAY * i, north), w: 0.11, d: 4.7, tone: 'white' }))),
    ...[17.4, 22.2].flatMap((north) => Array.from({ length: 9 }, (_, i): FloorPaint => ({ ...on(FLOORS, 6 + BAY * i, north), w: 0.11, d: 4.7, tone: 'white' }))),
    { ...on(FLOORS, 6 + BAY * 4, 19.8), w: BAY * 8, d: 0.11, tone: 'white' },
    { word: 'ROOF', ...on(FLOORS, EAST - 3, 15), size: 2.4, tone: 'yellow' },
  ],
});

/** Which side the ramp up from each floor is on. */
const right = (floor: number) => floor % 2 === 0;
const ramps: Ramp[] = Array.from({ length: FLOORS }, (_, i) => ({ x0: right(i) ? WIDE - SIDE : 0, x1: right(i) ? WIDE : SIDE, z0: -PITCH * (i + 1), z1: -PITCH * i - DEEP, y0: height(i + 1), y1: height(i) }));

const BOUNDS: Rect = { x0: -26, z0: ROOF - ROOF_DEEP - 14, x1: WIDE + 26, z1: 24 };
const drops: Rect[] = [
  { x0: BOUNDS.x0 - 4, x1: EDGE, z0: BOUNDS.z0 - 4, z1: 0 }, { x0: WIDE - EDGE, x1: BOUNDS.x1 + 4, z0: BOUNDS.z0 - 4, z1: 0 },
  { x0: 0, x1: WIDE, z0: BOUNDS.z0 - 4, z1: ROOF - ROOF_DEEP + EDGE },
  ...ramps.map((r, i) => ({ x0: right(i) ? 0 : r.x1 - EDGE, x1: right(i) ? r.x0 + EDGE : WIDE, z0: r.z0 - EDGE, z1: r.z1 + EDGE })),
];

/** The stairs, a concrete block that shuts one of the side ways. */
const stairs = (floor: number, side: 'W' | 'E') => { const { z } = on(floor, 0, 13.4); return { x0: side === 'W' ? 0 : COLUMNS[3] - 0.3, x1: side === 'W' ? COLUMNS[0] + 0.3 : WIDE, z0: z - 5.4, z1: z, h: 2.7 }; };

/** Middle of the street below each gap. */
const streets = ramps.map((r) => (r.z0 + r.z1) / 2);
/** The two streets along the sides of the garage. */
const FLANKS = [-11, WIDE + 11];
const north = BOUNDS.z0 + 5.5, KERB = 4.5, WALL = 7.6;
const across = [...streets, north];

/** What was left on the streets below, the same at every gap but for where it stands. */
const below = across.flatMap((z, i): PropPlacement[] => {
  const at = (x: number) => ((x + i * 17) % 50) + 2;
  return [
    p('sedan', at(4), z - 2.6, 4), p('burntcar', at(12), z + 1.8, 24), p('taxi', at(21), z - 1.4, 172), p('sedan', at(31), z + 2.8, -6), p('ambulance', at(40), z - 1.8, 14), p('firebarrel', at(26), z + 3.6),
    p('lamp', at(9), z - 5.2), p('lamp', at(33), z + 5.2, 180),
    ...FLANKS.flatMap((x, s) => [p('sedan', x + 2.4, z + 14 + s * 5, 88), p('burntcar', x - 1.8, z + 24 - s * 4, 70), p('lamp', x - 5.2, z + 11, 90), p('lamp', x + 5.2, z + 29, -90)]),
  ];
});

const pack = (floor: number, zombie: ZombieId, ...at: Spot[]) => at.map(([x, n]) => ({ zombie, ...on(floor, x, n) }));
const set = (floor: number, prop: PropId, x: number, n: number, rot = 0) => { const at = on(floor, x, n); return p(prop, at.x, at.z, rot); };
const item = <T extends object>(what: T, floor: number, x: number, n: number) => ({ ...what, ...on(floor, x, n) });
const MED = { item: 'medkit' } as const, AMMO = { item: 'ammo' } as const, VEST = { item: 'armor' } as const;
const FRAG = { throwable: 'frag' } as const, FIRE = { throwable: 'molotov' } as const, ICE = { throwable: 'ice' } as const;

/** Buildings across the side streets. They stand on the ground, so they sink away with it. */
const COLORS = [0x6f7a80, 0x8a5a48, 0x5f6b74, 0x7d6a58, 0x66707a, 0x75604f, 0x7b4a42];
const town = across.flatMap((z, i) => [-1, 1].map((side) => {
  const x = side < 0 ? FLANKS[0] - WALL - 13 : FLANKS[1] + WALL, tall = 5 + ((i * 5 + (side > 0 ? 3 : 0)) % 4) * 1.6;
  return b(x, z + 8, x + 13, z + PITCH - 8, tall, COLORS[(i * 2 + (side > 0 ? 3 : 0)) % COLORS.length]);
}));

export const GARAGE: LevelDef = {
  goal: { reach: { x0: 17, z0: ROOF - 16, x1: 29, z1: ROOF - 4 }, name: 'the roof', gate: { x: 31.4, z0: ROOF - 16, z1: ROOF - 4, sign: 'ROOF' } },
  bounds: BOUNDS,
  start: { x: 19, z: 9.5, facing: 270 },
  wake: 28,
  headStart: 45,
  roads: [
    { x0: BOUNDS.x0 - 12, x1: BOUNDS.x1 + 12, z0: 5, z1: 14 },
    ...across.map((z) => ({ x0: BOUNDS.x0 - 12, x1: BOUNDS.x1 + 12, z0: z - KERB, z1: z + KERB })),
    ...FLANKS.map((x) => ({ x0: x - KERB, x1: x + KERB, z0: BOUNDS.z0 - 12, z1: BOUNDS.z1 + 12 })),
  ],
  sidewalks: [
    { x0: BOUNDS.x0 - 12, x1: BOUNDS.x1 + 12, z0: 0, z1: 5 }, { x0: BOUNDS.x0 - 12, x1: BOUNDS.x1 + 12, z0: 14, z1: 18.4 },
    ...across.flatMap((z) => [{ x0: BOUNDS.x0 - 12, x1: BOUNDS.x1 + 12, z0: z - 9, z1: z - KERB }, { x0: BOUNDS.x0 - 12, x1: BOUNDS.x1 + 12, z0: z + KERB, z1: z + 9 }]),
    ...FLANKS.flatMap((x) => [{ x0: x - WALL, x1: x - KERB, z0: BOUNDS.z0 - 12, z1: BOUNDS.z1 + 12 }, { x0: x + KERB, x1: x + WALL, z0: BOUNDS.z0 - 12, z1: BOUNDS.z1 + 12 }]),
  ],
  lots: [], parks: [],

  buildings: [
    // Across the street from the way in, low, so they do not hide it.
    b(-26, 18.4, -3, 30, 3.6, 0x7f6652), b(-3, 18.4, 14, 30, 3.8, 0x6c7466), b(16.6, 18.4, 40, 30, 3.5, 0x86604c), b(40, 18.4, WIDE + 34, 30, 3.7, 0x74675c),
    ...town,
    // Seen from the back of the roof.
    ...[-26, -4, 21, 45].map((x, i, all) => b(x, BOUNDS.z0 - 24, all[i + 1] ?? BOUNDS.x1, BOUNDS.z0 - 2, [8.5, 11, 7, 10][i], COLORS[i + 2])),
  ],

  storeys: {
    decks, ramps, drops, below,
    walls: [
      // The front of the garage, with the way in at its west end.
      { x0: 0, x1: 0.9, z0: -0.35, z1: 0, h: 1.2 }, { x0: 7.1, x1: WIDE, z0: -0.35, z1: 0, h: 1.2 },
      stairs(0, 'W'), stairs(2, 'W'), stairs(3, 'E'), stairs(4, 'W'),
      // The stairs come out on the roof as well, beside the lift.
      { x0: 33, x1: 38, z0: ROOF - 27, z1: ROOF - 22, h: 2.8 },
    ],
    lights: [
      ...lit(0, 'oo.x', '.xo.'), ...lit(1, '.x.o', 'o.xo'), ...lit(2, 'x.o.', '.x.o'), ...lit(3, 'o.x.', 'x.o.'), ...lit(4, '.ox.', 'o.xo'),
    ],
  },

  props: [
    // ---- the street
    p('buswreck', -4, 4.9, 90), p('buswreck', -4.4, 14, 90), p('roadblock', 32, 4.8, -90), p('roadblock', 32, 13.8, -90),
    p('taxi', 13.6, 6.6, 14), p('sedan', 25.4, 12.4, -8), p('burntcar', 7.6, 13, 30), p('sawhorse', 9.4, 3, 12), p('hydrant', 16, 4), p('trash', 21, 1.6), p('trash', 11.6, 16.6), p('lamp', 12, 4.2), p('lamp', 24, 14.8, 180), p('dumpster', 27, 17, 0),

    // ---- 1
    ...pillars(0),
    ...parked(0, ['.sbs.stss.s', 'ssbs..sbsst', 'bs.s..tss.s', 's.s.sb.ss..']),
    set(0, 'booth', 10.4, 2.2), set(0, 'barrier', 7.2, 5.4, 80), set(0, 'barricade', 26, SOUTH, 90), set(0, 'sedan', 30.5, 8.4, 24),
    set(0, 'sandbags', 32.3, 25.6, 84), set(0, 'trash', 38.9, 12), set(0, 'crate', 9, 26.4), set(0, 'crate', 9.4, 25, 24),

    // ---- 2
    ...pillars(1),
    ...parked(1, ['ss.bs.ss.bs', 'sstsssbstss', '.ssb.sst.sb', 'sb.ss.s.bs.']),
    set(1, 'rubblesmall', 35.9, SOUTH, 90), set(1, 'burntcar', 29.9, 25.2, 14), set(1, 'taxi', 19.3, 22.8, -24), set(1, 'sedan', 13.8, 25.6, 40), set(1, 'barrier', 24.9, 26, 70),
    set(1, 'dumpster', 44.3, 15, 90), set(1, 'trash', 43.9, 18), set(1, 'burntcar', 21, 7, 160), set(1, 'crate', 27.9, 6.4), set(1, 'crate', 29.3, 6.2, 20), set(1, 'sandbags', 6.8, 16.6, 90),

    // ---- 3, on fire
    ...pillars(2),
    ...parked(2, ['bs.s....bsb', 'bsbbsbsbbsb', 'sb.sb.bsbbs', '.b.sb.s.b.s']),
    set(2, 'trashfire', 24.3, 2.7), set(2, 'burntcar', 16.4, 9.8, 6), set(2, 'ambulance', 23.6, 6.7, 8), set(2, 'burntcar', 32.3, 9.7, -8), set(2, 'barrier', 12.2, 6.2, 80),
    set(2, 'firebarrel', 39.3, 13), set(2, 'sandbags', 40.9, 17.6, 4), set(2, 'crate', 15, 26), set(2, 'crate', 16.3, 25.8, 40), set(2, 'burntcar', 24.9, 25, 200),

    // ---- 4, where part of the floor above came down
    ...pillars(3),
    ...parked(3, ['sst.s.s.s.s', 'sbss..ss..s', 'ssbs..st..b', 'sbss.b.sb.s']),
    set(3, 'rubblesmall', 27, SOUTH, 90), set(3, 'rubble', 12.6, NORTH), set(3, 'burntcar', 27.4, 22.5, 4), set(3, 'sedan', 34.5, 25.4, -30), set(3, 'barrier', 36.9, 6.4, 60),
    set(3, 'taxi', 13.9, 6.9, 20), set(3, 'barrier', 6, 11.4, 12), set(3, 'trash', 2, 17), set(3, 'dumpster', 1.6, 21.6, 90), set(3, 'sandbags', 23.6, 5, 0),

    // ---- 5, where the police made their stand
    ...pillars(4),
    ...parked(4, ['s.ts.spsp.s', 'spst..sspss', 'stsp..psssp', 'sp.s.tp.ps.']),
    set(4, 'roadblock', 28.6, SOUTH, -90), set(4, 'ambulance', 32.3, 25.2, 12), set(4, 'barricade', 12.4, NORTH, 90), set(4, 'sandbags', 26.2, 22.2, 80), set(4, 'sandbags', 26.4, 26.9, 96), set(4, 'sawhorse', 19.4, 5.7, 20),
    set(4, 'police', 14, 9.6, 8), set(4, 'crate', 43.7, 14), set(4, 'crate', 44.1, 15.4, 12), set(4, 'barrier', 39.3, 21, 14), set(4, 'sandbags', 35.3, 6.2, 90),

    // ---- the roof: a small yard at the top of the ramp, and then room for what will wait there one day
    ...[34.7, 40.7, 42.7].map((x) => set(5, 'fence', x, 19.4)), set(5, 'fence', 31.6, 2.4, 90), set(5, 'fence', 31.6, 18.2, 90),
    set(5, 'firebarrel', 32.7, 2.6), set(5, 'firebarrel', 32.7, 17.6), set(5, 'sandbags', 37.9, 12.4, 80), set(5, 'barrier', 37.3, 6.2, 70),
    set(5, 'acunit', 42.9, 23), set(5, 'acunit', 42.9, 27.4), set(5, 'acunit', 40.5, 40), set(5, 'acunit', 3.4, 20, 90), set(5, 'acunit', 3.4, 24.4, 90),
    set(5, 'sedan', 7.2, 2.9, 90), set(5, 'burntcar', 15.3, 3, 88), set(5, 'sedan', 17.9, 2.9, 91), set(5, 'taxi', 4.4, 41, 90), set(5, 'sedan', 12.5, 41.2, 88), set(5, 'sedan', 23.3, 41.1, 90),
    set(5, 'lamp', 1.4, 12, 90), set(5, 'lamp', 1.4, 34, 90), set(5, 'lamp', 25.9, 42.6), set(5, 'lamp', 44.3, 33, -90), set(5, 'lamp', 44.5, 12, -90), set(5, 'lamp', 26, 1.4, 180),

    // ---- what explodes
    set(0, 'barrel', 16.5, 6.6), set(0, 'fueldrum', 23.6, 16.2), set(0, 'barrel', 34.4, 25.8), set(0, 'propane', 14, 26.2),
    set(1, 'barrel', 43.7, 22), set(1, 'fueldrum', 23.5, 21.5), set(1, 'propane', 18.9, 9.8),
    set(2, 'fueldrum', 19.8, 10), set(2, 'barrel', 28.8, 9.6), set(2, 'barrel', 28.9, 6), set(2, 'fueldrum', 36.9, 6), set(2, 'propane', 20.6, 22.4),
    set(3, 'barrel', 34.4, 15.6), set(3, 'fueldrum', 30.4, 22), set(3, 'barrel', 19.4, 16.6), set(3, 'barrel', 1.3, 9),
    set(4, 'barrel', 18, 9.8), set(4, 'propane', 23.6, 16), set(4, 'fueldrum', 37.8, 27.2), set(4, 'barrel', 34.9, 22.2), set(4, 'barrel', 35.5, 21.6), set(4, 'fueldrum', 38.3, 9.6),
  ],

  weapons: [
    item({ weapon: 'shotgun' as const }, 0, 12, 22.8), item({ weapon: 'smg' as const }, 1, 26, SOUTH), item({ weapon: 'flamethrower' as const }, 2, 18, NORTH),
    item({ weapon: 'rifle' as const }, 3, 22.8, 7.6), item({ weapon: 'minigun' as const }, 4, 35.4, SOUTH),
  ],
  throwables: [
    { ...FIRE, x: 23, z: 3 }, item(FRAG, 0, 31.9, 22.2), item(ICE, 0, 35.9, 9), item(FRAG, 0, 19.6, 25.6), item(FIRE, 1, 32.9, 10), item(FRAG, 1, 12, 7), item(ICE, 1, 22.9, 28.8), item(FRAG, 2, 21.6, 25.6), item(ICE, 2, 29.9, 25),
    item(ICE, 2, 21.8, 9.8), item(FIRE, 3, 38.9, 9.6), item(FRAG, 3, 28, 25.6), item(FRAG, 3, 8, 6), item(FIRE, 4, 15, 26.4), item(ICE, 4, 21.6, 7.4), item(FRAG, 4, 32.9, 10), item(FRAG, 5, 35.9, 3),
  ],
  items: [
    { ...AMMO, x: 24, z: 9 }, item(MED, 0, 20.2, 3), item(AMMO, 0, 10, 23.4), item(VEST, 0, 41.9, 6), item(MED, 0, 38.5, 6.6), item(AMMO, 0, 36.3, 25.6), item(MED, 0, 43.9, 20),
    item(MED, 1, 43.9, 9), item(AMMO, 1, 36.2, 29.6), item(VEST, 1, 28.5, 8), item(MED, 1, 32.3, 6.4), item(AMMO, 1, 25.6, 6.6), item(MED, 1, 9.8, 26.6), item(AMMO, 1, 2.4, 9),
    item(AMMO, 2, 2.4, 10), item(MED, 2, 14.6, 3), item(VEST, 2, 18, 25.4), item(MED, 2, 18.9, 26), item(AMMO, 2, 21.9, 23), item(AMMO, 2, 43.5, 9), item(MED, 2, 43.9, 21),
    item(MED, 3, 43.7, 10.6), item(AMMO, 3, 33.7, 3), item(VEST, 3, 24.4, 25), item(MED, 3, 25.6, 29), item(AMMO, 3, 28.6, 3), item(MED, 3, 9.6, 6.4), item(AMMO, 3, 2, 25),
    item(MED, 4, 2.4, 10.4), item(AMMO, 4, 19, 22.4), item(VEST, 4, 36.5, 8), item(MED, 4, 14.8, 29.4), item(MED, 4, 33.9, 6.6), item(AMMO, 4, 27.6, 24.6), item(AMMO, 4, 39.9, 6), item(MED, 4, 43.9, 24),
    item(MED, 5, 43.9, 16.6), item(AMMO, 5, 35.9, 16.6),
  ],

  zombies: [
    // The street and the way in are quiet.
    ...[[12, 10], [5, 12], [8, 7]].map(([x, z]) => ({ zombie: 'walker' as const, x, z })),
    ...pack(0, 'walker', [5, 7], [13, 8], [18, 9], [20.5, 14], [22.9, 18], [25.9, 23], [28.9, 25.6], [37.9, 24]), ...pack(0, 'runner', [18.9, 6.6], [39.9, 12]), ...pack(0, 'dog', [39.5, 27], [40.9, 28], [42.3, 26.6]),
    ...pack(0, 'walker', [15.4, 24], [35.9, 6.4]), ...pack(0, 'bloater', [10.6, 21.8]),
    // A long aisle with a crowd in it.
    ...pack(1, 'walker', [41.9, 9], [40.3, 14], [43.3, 24.6], [33.9, 23], [35.3, 26.4], [27.3, 24], [22.9, 24.4], [22.5, 25.4], [15.4, 22.6], [11, 23], [9, 25.4], [4, 20]), ...pack(1, 'runner', [36.5, 25.4], [6, 27]),
    ...pack(1, 'brute', [5, 25]), ...pack(1, 'matron', [11.8, 22.4]), ...pack(1, 'walker', [5, 12], [15, 9]), ...pack(1, 'dog', [24.3, 6.4], [25.7, 7.4]), ...pack(1, 'bloater', [31.3, 8.6]),
    // Smoke and burning cars.
    ...pack(2, 'walker', [4, 5], [6, 9], [12, 9.6], [15.6, 7], [25, 10], [29.9, 7], [38.3, 8], [41.9, 10]), ...pack(2, 'runner', [16, 5.8], [18.4, 6.8], [34.9, 7.4], [41.9, 20]), ...pack(2, 'bloater', [10, 7.4], [27.9, 8]),
    ...pack(2, 'brute', [35.5, 9.8], [41.9, 25]), ...pack(2, 'dog', [40.9, 14], [42.9, 14.6], [41.9, 15.6]), ...pack(2, 'walker', [35.9, 24], [28.9, 23]), ...pack(2, 'matron', [31.9, 25.6]), ...pack(2, 'runner', [13, 24]),
    // Among the rubble.
    ...pack(3, 'walker', [42.9, 5], [38.5, 9], [33.9, 8], [32.9, 13], [31.3, 17], [30.5, 24], [28.2, 24.6]), ...pack(3, 'runner', [31.5, 10], [32.5, 20], [21.6, 22.6]), ...pack(3, 'brute', [31, 24.4], [20.6, 24]), ...pack(3, 'bloater', [31.9, 21.4], [21, 12.6]),
    ...pack(3, 'walker', [22, 18], [22.6, 9.4], [18, 7], [12, 9.6], [6, 7.6], [4, 14], [6, 21]), ...pack(3, 'matron', [16.4, 9]), ...pack(3, 'dog', [3, 19], [4.4, 19.6], [5, 18]), ...pack(3, 'runner', [8, 8.6], [4, 28]), ...pack(3, 'brute', [4, 24]),
    // The last stand, lost.
    ...pack(4, 'walker', [4, 5], [6, 8], [11, 7], [18, 7], [20, 9], [24, 6.6], [21, 13.6], [22.6, 18.4], [20.6, 25.6], [24.6, 24], [21.8, 23], [36.2, 24]), ...pack(4, 'runner', [9.6, 9.4], [22, 21.4], [33, 22.6], [39.9, 17]),
    ...pack(4, 'brute', [23, 8.4], [36.6, 24.6], [41.9, 22]), ...pack(4, 'bloater', [27, 25], [38.5, 26]), ...pack(4, 'matron', [31.9, 22.6], [42.9, 28]), ...pack(4, 'dog', [16, 23], [16.4, 25], [17.6, 24]), ...pack(4, 'walker', [40.5, 12], [36.3, 10], [41.9, 7]),
    // At the top of the last ramp.
    ...pack(5, 'walker', [40.9, 5], [37.9, 9], [42.5, 11], [35.9, 14], [33.9, 8]), ...pack(5, 'runner', [43.5, 14.6], [34.9, 11]), ...pack(5, 'brute', [39.5, 16]),
  ],

  spawns: [
    { x: 28, z: 9 }, { x: 15.3, z: 20 }, { x: 0, z: 12 },
    ...([
      [0, 3, 21.4], [0, 9.6, 21.8], [0, 42.9, 5], [0, 36.9, 7], [0, 33.7, 3], [0, 43.5, 13], [0, 2, 10],
      [1, 43.9, 3], [1, 37.5, 29], [1, 14.8, 3.6], [1, 25.9, 7], [1, 2, 5], [1, 2, 13], [1, 31.9, 7.6],
      [2, 2, 3], [2, 11, 24], [2, 9.4, 29], [2, 43.9, 3.4], [2, 33.7, 29], [2, 27.9, 23], [2, 43.9, 12],
      [3, 43.9, 3], [3, 36.3, 23], [3, 20.2, 29], [3, 24, 10], [3, 18, 3], [3, 2, 4], [3, 2, 14], [3, 40, 30],
      [4, 2, 3], [4, 23, 10], [4, 3, 12], [4, 20.4, 29], [4, 32.9, 9], [4, 43.5, 3], [4, 28.4, 29], [4, 43.3, 18],
      [5, 43.9, 3], [5, 33.9, 5],
    ] as const).map(([floor, x, n]) => on(floor, x, n)),
  ],
};
