import type { Roof } from './attendant';
import { b, p, type Deck, type FloorPaint, type LevelDef, type PropPlacement, type Ramp, type Rect } from './level';
import type { PropId } from './props';
import type { ZombieId } from './zombies';

/**
 * The second level: up through a parking garage, floor by floor, to its roof.
 *
 * It is one building. Every floor is as wide and as deep as the one below and stands right on top of it, and two straight ramps side by
 * side in its middle join them, both climbing north. One floor goes up on the east one, the next on the west one, so a floor has to be
 * crossed to get higher.
 *
 * The rules of the game know no height, so on the map the floors lie in a row, PITCH apart, each with a copy of the same streets round it.
 * A ramp is on both floors it joins, see Ramp. Nobody ever sees the seam.
 *
 * Places on a floor are given as [across, north]: metres from its south edge, and metres from the wall on the side its ramp arrives at.
 * That makes every second floor a mirror image, and lets one description fit them all:
 *
 *     parked cars, aisle, the ramp from below, aisle, the ramp up, aisle, parked cars
 */
const FLOORS = 4;
export const PITCH = 96;
const WIDE = 43.8, DEEP = 42.8, STOREY = 3.2;
/** Half of a low wall lies on the floor it stands round, metres. */
const EDGE = 0.3;
const height = (floor: number) => 0.15 + STOREY * floor;
const mirrored = (floor: number) => floor % 2 === 1;

const on = (floor: number, across: number, north: number) => ({ x: PITCH * floor + (mirrored(floor) ? WIDE - across : across), z: -north });
type Spot = readonly [across: number, north: number];

/** Where the two ramps are, and where they start and end. */
const DOWN = [12, 18.6] as const, UP = [25.2, 31.8] as const, FOOT = 12.4, TOP = 30.4, HALF = (FOOT + TOP) / 2;
/** Middles of the aisles. */
const NEAR = 8.7, MID = 21.9, FAR = 35.1, SOUTH = 8.9, NORTH = 33.9;
const middle = ([a, c]: readonly [number, number]) => (a + c) / 2;

const area = (floor: number, a0: number, n0: number, a1: number, n1: number): Rect => {
  const a = on(floor, a0, n0), c = on(floor, a1, n1);
  return { x0: Math.min(a.x, c.x), x1: Math.max(a.x, c.x), z0: Math.min(a.z, c.z), z1: Math.max(a.z, c.z) };
};

/** The way up in a line for each floor, from the middle of one ramp to the middle of the next. */
export const CLIMB: readonly (readonly (readonly [x: number, z: number])[])[] = ([
  // In from the street, along the west wall, and back down the middle.
  [[22, -9.5], [NEAR, -9.5], [NEAR, NORTH], [MID, NORTH], [MID, SOUTH], [middle(UP), SOUTH], [middle(UP), HALF]],
  // Up and down all three aisles.
  [[middle(DOWN), HALF], [middle(DOWN), NORTH], [NEAR, NORTH], [NEAR, SOUTH], [MID, SOUTH], [MID, NORTH], [FAR, NORTH], [FAR, SOUTH], [middle(UP), SOUTH], [middle(UP), HALF]],
  // Straight round.
  [[middle(DOWN), HALF], [middle(DOWN), NORTH], [NEAR, NORTH], [NEAR, SOUTH], [middle(UP), SOUTH], [middle(UP), HALF]],
  // All three again.
  [[middle(DOWN), HALF], [middle(DOWN), NORTH], [NEAR, NORTH], [NEAR, SOUTH], [MID, SOUTH], [MID, NORTH], [FAR, NORTH], [FAR, SOUTH], [middle(UP), SOUTH], [middle(UP), HALF]],
  [[middle(DOWN), HALF], [middle(DOWN), NORTH], [27.5, NORTH]],
] as Spot[][]).map((way, floor) => way.map(([a, n]) => { const { x, z } = on(floor, a, n); return [x, z] as const; }));

const ramps: Ramp[] = Array.from({ length: FLOORS }, (_, i) => {
  const y = { y0: height(i + 1), y1: height(i) };
  return [{ ...area(i, UP[0], FOOT, UP[1], TOP), ...y, copy: PITCH }, { ...area(i + 1, DOWN[0], FOOT, DOWN[1], TOP), ...y, copy: -PITCH }];
}).flat();

/** Bays along the four outer walls: 12 for each of the long rows, 11 for the short ones. */
const BAY = 2.7, FIRST = 5.7, LOW = 6.55;
const bay = (i: number) => FIRST + BAY * i, side = (i: number) => LOW + BAY * i;
const CARS: Record<string, PropId> = { s: 'sedan', t: 'taxi', b: 'burntcar', p: 'police' };
/** One letter for each bay, from the near side to the far one or from south to north. A dot is an empty bay. */
function parked(floor: number, rows: { south: string; north: string; near: string; far: string }): PropPlacement[] {
  return Object.entries(rows).flatMap(([row, cars], r) => [...cars].flatMap((c, i) => {
    if (!CARS[c]) return [];
    // Nobody parks quite straight.
    const odd = ((i * 37 + r * 17 + floor * 29) % 11) / 10 - 0.5, out = (((i * 23 + floor * 7) % 9) / 8 - 0.5) * 0.3, long = row === 'south' || row === 'north', at = (long ? bay(i) : side(i)) + BAY / 2 + odd * 0.24;
    const { x, z } = long ? on(floor, at, (row === 'south' ? 2.9 : DEEP - 2.9) + out) : on(floor, (row === 'near' ? 2.9 : WIDE - 2.9) + out, at);
    return [p(CARS[c], x, z, (long ? 90 : 0) + ((i + r) % 3 ? 0 : 180) + odd * 5)];
  }));
}

/** Pillars between the bays, and what they hold: `o` a light, `x` one that is failing, `.` none, a space where there is no pillar. */
const posts = (floor: number, south: string, north: string, near: string, far: string) => [
  ...[...south].map((c, i) => ({ c, a: bay(2 + i * 3), n: 5.5, turn: 180 })), ...[...north].map((c, i) => ({ c, a: bay(2 + i * 3), n: DEEP - 5.5, turn: 0 })),
  ...[...near].map((c, i) => ({ c, a: 5.45, n: side(2 + i * 3), turn: mirrored(floor) ? 270 : 90 })), ...[...far].map((c, i) => ({ c, a: WIDE - 5.45, n: side(2 + i * 3), turn: mirrored(floor) ? 90 : 270 })),
].filter((o) => o.c !== ' ').map((o) => ({ ...o, ...on(floor, o.a, o.n) }));
const POSTS = [
  posts(0, ' xo.', 'o. x', 'o.x', '.o.'), posts(1, 'o. x', 'x .o', '.o.', 'x.o'), posts(2, 'o.x ', '.  o', 'x.o', '.x.'), posts(3, 'x. o', 'o .x', '.o.', 'o.x'),
];
const lights = POSTS.flat().filter((o) => o.c !== '.').map(({ x, z, turn, c }) => { const t = (turn * Math.PI) / 180; return { x: x + Math.sin(t) * 0.35, z: z + Math.cos(t) * 0.35, turn, ...(c === 'x' ? { failing: true as const } : {}) }; });

function paint(floor: number, arrows: readonly (readonly [across: number, north: number, way: 'N' | 'S' | 'E' | 'W'])[]): FloorPaint[] {
  const out: FloorPaint[] = [], put = (a: number, north: number, w: number, d: number, tone: 'white' | 'yellow' = 'white', turn = 0) => out.push({ ...on(floor, a, north), w, d, tone, turn: mirrored(floor) ? -turn : turn });
  for (let i = 0; i <= 12; i++) for (const north of [2.9, DEEP - 2.9]) put(bay(i), north, 0.11, 4.7);
  for (let i = 0; i <= 11; i++) for (const a of [2.9, WIDE - 2.9]) put(a, side(i), 4.7, 0.11);
  // `E` is away from the wall the ramp arrives at.
  for (const [a, north, way] of arrows) out.push({ word: '→', ...on(floor, a, north), size: 2.2, tone: 'white', turn: way === 'N' ? 90 : way === 'S' ? 270 : (way === 'E') !== mirrored(floor) ? 0 : 180 });
  if (floor === FLOORS) return out;
  out.push({ word: String(floor + 1), ...on(floor, floor ? middle(DOWN) : NEAR, floor ? 35.6 : 3), size: 3.6, tone: 'yellow', turn: 0 }, { word: 'UP', ...on(floor, middle(UP), 10.6), size: 2.2, tone: 'yellow', turn: 0 });
  // Hatched where nobody may stop.
  for (let i = 0; i < 5; i++) put(middle(UP), 6.2 + i * 0.7, 5.6, 0.18, 'yellow', 24);
  return out;
}

const decks: Deck[] = [
  paint(0, [[NEAR, 9, 'N'], [NEAR, 26, 'N'], [14, NORTH, 'E'], [MID, 26, 'S'], [MID, 13, 'S']]),
  paint(1, [[NEAR, 26, 'S'], [NEAR, 14, 'S'], [14, SOUTH, 'E'], [MID, 15, 'N'], [MID, 26, 'N'], [29, NORTH, 'E'], [FAR, 25, 'S'], [FAR, 14, 'S']]),
  paint(2, [[NEAR, 26, 'S'], [NEAR, 14, 'S'], [14, SOUTH, 'E'], [21, SOUTH, 'E']]),
  paint(3, [[NEAR, 26, 'S'], [NEAR, 14, 'S'], [14, SOUTH, 'E'], [MID, 15, 'N'], [MID, 26, 'N'], [29, NORTH, 'E'], [FAR, 25, 'S'], [FAR, 14, 'S']]),
  paint(4, []),
].map((paint, i) => ({ x0: PITCH * i, x1: PITCH * i + WIDE, z0: -DEEP, z1: 0, y: height(i), name: i === FLOORS ? 'The roof' : `Level ${i + 1}`, paint, ...(i === FLOORS ? { open: true as const } : {}) }));

/** The streets round one floor reach this far, metres. */
const ROUND = (PITCH - WIDE) / 2;
const BOUNDS: Rect = { x0: -26, z0: -66, x1: PITCH * FLOORS + WIDE + 26, z1: 24 };
const drops: Rect[] = decks.flatMap((d, i) => {
  const x0 = i ? d.x0 - ROUND : BOUNDS.x0 - 4, x1 = i < FLOORS ? d.x1 + ROUND : BOUNDS.x1 + 4, z0 = BOUNDS.z0 - 4, z1 = i ? BOUNDS.z1 + 4 : 0;
  return [{ x0, x1: d.x0 + EDGE, z0, z1 }, { x0: d.x1 - EDGE, x1, z0, z1 }, { x0: d.x0, x1: d.x1, z0, z1: d.z0 + EDGE }, ...(i ? [{ x0: d.x0, x1: d.x1, z0: -EDGE, z1 }] : [])];
});

/** Metres up a ramp at which its side walls are over the heads of those beside it. */
const TALL = 6;
const both = (floor: number, [a0, a1]: readonly [number, number], n0: number, n1: number) => [area(floor, a0, n0, a0 + EDGE, n1), area(floor, a1 - EDGE, n0, a1, n1)];
const rails: Rect[] = [], sides: Rect[] = [];
for (let i = 0; i < FLOORS; i++) {
  rails.push(...both(i, UP, FOOT, FOOT + TALL), ...both(i + 1, DOWN, FOOT, TOP), area(i + 1, DOWN[0], FOOT, DOWN[1], FOOT + EDGE));
  sides.push(...both(i, UP, FOOT + TALL, TOP), area(i, UP[0], TOP - EDGE, UP[1], TOP));
}

const pack = (floor: number, zombie: ZombieId, ...at: Spot[]) => at.map(([a, n]) => ({ zombie, ...on(floor, a, n) }));
const set = (floor: number, prop: PropId, a: number, n: number, rot = 0) => { const at = on(floor, a, n); return p(prop, at.x, at.z, mirrored(floor) ? -rot : rot); };
const item = <T extends object>(what: T, floor: number, a: number, n: number) => ({ ...what, ...on(floor, a, n) });
const MED = { item: 'medkit' } as const, AMMO = { item: 'ammo' } as const, VEST = { item: 'armor' } as const;
const FRAG = { throwable: 'frag' } as const, FIRE = { throwable: 'molotov' } as const, ICE = { throwable: 'ice' } as const;

/** The same streets lie round every floor: one in front, one behind and one along each side. */
const FLANK = 11, KERB = 4.5, WALL = 7.6, BACK = -DEEP - 9;
const starts = decks.map((d) => d.x0);
const streets = [
  { x0: BOUNDS.x0 - 12, x1: BOUNDS.x1 + 12, z0: 5, z1: 14 }, { x0: BOUNDS.x0 - 12, x1: BOUNDS.x1 + 12, z0: BACK - KERB, z1: BACK + KERB },
  ...starts.flatMap((x) => [x - FLANK, x + WIDE + FLANK].map((x) => ({ x0: x - KERB, x1: x + KERB, z0: BOUNDS.z0 - 12, z1: BOUNDS.z1 + 12 }))),
];
const COLORS = [0x6f7a80, 0x8a5a48, 0x5f6b74, 0x7d6a58, 0x66707a, 0x75604f, 0x7b4a42];
/** Left on the streets below, and never reached. The way in has a street of its own. */
const below = starts.flatMap((x, i): PropPlacement[] => [
  p('sedan', x + 6, BACK - 2.6, 4), p('burntcar', x + 14, BACK + 1.8, 24), p('taxi', x + 23, BACK - 1.4, 172), p('sedan', x + 33, BACK + 2.8, -6), p('ambulance', x + 42, BACK - 1.8, 14), p('lamp', x + 10, BACK - 5.2), p('lamp', x + 34, BACK + 5.2, 180),
  ...[-FLANK, WIDE + FLANK].flatMap((o, s) => [p('sedan', x + o + 2.4, -12 - s * 5, 88), p('burntcar', x + o - 1.8, -27 + s * 4, 70), p('lamp', x + o - 5.2, -10, 90), p('lamp', x + o + 5.2, -30, -90)]),
  ...(i ? [p('taxi', x + 13.6, 6.6, 14), p('sedan', x + 25.4, 12.4, -8), p('burntcar', x + 7.6, 13, 30), p('ambulance', x + 36, 8, 170), p('lamp', x + 12, 4.2), p('lamp', x + 32, 14.8, 180)] : []),
]);

/** Low walls round what would be the ramp down, if there were a cellar. It was fenced off to store things. */
const store = (a0: number, n0: number, a1: number, n1: number) => ({ ...area(0, a0, n0, a1, n1), h: 1.1 });

/** The east of the roof, where the last man on duty still is. A low wall keeps it apart from the ramp. */
const SPLIT = 18.6, GATE = [TOP, 37.4] as const, STAIRS = [35.4, 36.4, 41, 41] as const;
const lined = (row: 'south' | 'north' | 'far', cars: Record<number, string>) => Object.entries(cars).map(([i, look]) => {
  const at = (row === 'far' ? side(+i) : bay(+i)) + BAY / 2, odd = ((+i * 37) % 11) / 5 - 1;
  return { look, ...(row === 'far' ? on(FLOORS, WIDE - 2.9, at) : on(FLOORS, at, row === 'south' ? 2.9 : DEEP - 2.9)), turn: (row === 'far' ? 180 : row === 'south' ? 90 : -90) + odd * 2.5 };
});
/** Metres from the edge of the roof to where somebody who climbs over its wall lands. */
const LANDS = EDGE + 0.9;
const over = (row: 'south' | 'north' | 'far', ...bays: number[]) => bays.map((i) => ({
  ...(row === 'far' ? on(FLOORS, WIDE - LANDS, side(i) + BAY / 2) : on(FLOORS, bay(i) + BAY / 2, row === 'south' ? LANDS : DEEP - LANDS)), heading: row === 'far' ? -Math.PI / 2 : row === 'south' ? Math.PI : 0,
}));
const ROOF: Roof = {
  name: 'The Attendant', ...on(FLOORS, 30.5, 20),
  lot: area(FLOORS, SPLIT, EDGE, WIDE - EDGE, DEEP - EDGE),
  way: { x: PITCH * FLOORS + SPLIT - EDGE / 2, z0: -GATE[1], z1: -GATE[0] },
  door: on(FLOORS, (STAIRS[0] + STAIRS[2]) / 2, STAIRS[1]), leave: area(FLOORS, STAIRS[0] + 1.4, STAIRS[1] - 1.7, STAIRS[2] - 1.4, STAIRS[1]),
  start: on(FLOORS, 22.4, 34),
  cars: [...lined('south', { 6: 'red', 7: 'pale', 9: 'taxi', 10: 'blue' }), ...lined('far', { 0: 'pale', 2: 'police', 3: 'blue', 5: 'red' }), ...lined('north', { 6: 'blue', 8: 'red', 9: 'police' })],
  climbs: [...over('south', 5, 8, 11), ...over('far', 1, 4, 6, 9), ...over('north', 7, 10)],
};

export const GARAGE: LevelDef = {
  goal: { reach: area(FLOORS, 22, GATE[0], 33, GATE[1]), name: 'the roof', gate: { x: PITCH * FLOORS + SPLIT, z0: -GATE[1], z1: -GATE[0], sign: 'ROOF', east: true } },
  roof: ROOF,
  bounds: BOUNDS,
  start: { x: 22, z: 9.5, facing: 270 },
  wake: 28,
  headStart: 45,
  // Acid on the ground would shut an aisle for as long as it lies there. Matrons come in later levels.
  crew: 'town',
  locals: ['townsman', 'townswoman', 'waitress', 'hoodie', 'office', 'mechanic', 'marathoner', 'guard', 'biker', 'hick'],
  without: ['bloater', 'matron'],
  roads: streets,
  sidewalks: [
    { x0: BOUNDS.x0 - 12, x1: BOUNDS.x1 + 12, z0: 0, z1: 5 }, { x0: BOUNDS.x0 - 12, x1: BOUNDS.x1 + 12, z0: 14, z1: 18.4 },
    { x0: BOUNDS.x0 - 12, x1: BOUNDS.x1 + 12, z0: BACK - 9, z1: BACK - KERB }, { x0: BOUNDS.x0 - 12, x1: BOUNDS.x1 + 12, z0: BACK + KERB, z1: BACK + 9 },
    ...starts.flatMap((x) => [x - FLANK, x + WIDE + FLANK].flatMap((x) => [{ x0: x - WALL, x1: x - KERB, z0: BOUNDS.z0 - 12, z1: BOUNDS.z1 + 12 }, { x0: x + KERB, x1: x + WALL, z0: BOUNDS.z0 - 12, z1: BOUNDS.z1 + 12 }])),
  ],
  lots: [], parks: [],

  buildings: [
    // Across the street from the way in, low, so they do not hide it.
    ...starts.flatMap((x) => [b(x - 26, 18.4, x - 3, 30, 3.6, 0x7f6652), b(x - 3, 18.4, x + 14, 30, 3.8, 0x6c7466), b(x + 16.6, 18.4, x + 40, 30, 3.5, 0x86604c), b(x + 40, 18.4, x + 70, 30, 3.7, 0x74675c)]),
    // Between the side streets, and behind.
    ...[...starts, PITCH * (FLOORS + 1)].flatMap((x) => [b(x - 33.4, -20, x - 18.8, -1, 6.4, COLORS[1]), b(x - 33.4, -42, x - 18.8, -22, 8.2, COLORS[2])]),
    ...starts.flatMap((x) => [-26, -4, 21, 45].map((o, i, all) => b(x + o, BACK - 30, x + (all[i + 1] ?? 70), BACK - 9.2, [8.5, 11, 7, 10][i], COLORS[i + 2]))),
  ],

  storeys: {
    decks, ramps, drops, rails, sides, below, pitch: PITCH,
    walls: [
      // The front of the garage, with the way in at its west end.
      { x0: 0, x1: 5, z0: -0.35, z1: 0, h: 1.2 }, { x0: 11.7, x1: WIDE, z0: -0.35, z1: 0, h: 1.2 },
      // Lift and stairs, all the way up.
      { ...area(0, DOWN[0], 24.4, DOWN[1], TOP), h: 2.7 }, { ...area(1, 17.6, TOP, 21, DEEP - EDGE), h: 2.7 }, { ...area(3, 17.6, 38.2, 22.2, DEEP - EDGE), h: 2.7 }, { ...area(FLOORS, ...STAIRS), h: 2.8 },
      { ...area(FLOORS, SPLIT - EDGE, EDGE, SPLIT, FOOT), h: 1.02 }, { ...area(FLOORS, SPLIT - EDGE, GATE[1], SPLIT, DEEP - EDGE), h: 1.02 },
      store(DOWN[0], FOOT, DOWN[0] + EDGE, 24.4), store(DOWN[1] - EDGE, FOOT, DOWN[1], 24.4), store(DOWN[0], FOOT, DOWN[1], FOOT + EDGE),
    ],
    lights,
  },

  props: [
    // ---- the street
    p('buswreck', -4, 4.9, 90), p('buswreck', -4.4, 14, 90), p('roadblock', 32, 4.8, -90), p('roadblock', 32, 13.8, -90),
    p('taxi', 15.6, 6.4, 14), p('sedan', 25.4, 12.4, -8), p('burntcar', 4, 13, 30), p('sawhorse', 13.4, 3, 12), p('hydrant', 18, 4), p('trash', 21, 1.6), p('trash', 11.6, 16.6), p('lamp', 14, 4.2), p('lamp', 24, 14.8, 180), p('dumpster', 27, 17, 0),
    ...POSTS.flat().map(({ x, z }) => p('pillar', x, z)),

    // ---- 1
    ...parked(0, { south: '....bs.ts.bs', north: 'sb.sts.bs.st', near: '.s.bs.ss.t.', far: 's.sb.ts.sb.' }),
    set(0, 'pileup', 15.3, 7.4, 90), set(0, 'dumpster', 12.5, 1.6, 90), set(0, 'dumpster', 16.4, 1.6, 90), set(0, 'wirewall', 27.3, 34.2, 90),
    set(0, 'booth', 20.2, 9.4, 90), set(0, 'barrier', 6.6, 15.4, 70), set(0, 'sedan', 9.9, 21.4, 74), set(0, 'burntcar', 15.6, 32, 8), set(0, 'sandbags', 20.4, 27.6, 80), set(0, 'taxi', 23, 18.4, 98),
    set(0, 'crate', 13.4, 14), set(0, 'crate', 14.8, 14.2, 20), set(0, 'crate', 13.5, 15.6, 8), set(0, 'dumpster', 16.9, 21.6, 90), set(0, 'trash', 14.6, 21.4), set(0, 'trash', 17, 14.6), set(0, 'trash', 38, 34),

    // ---- 2
    ...parked(1, { south: 'ss.bs....sb.', north: 's.sb..s.st.b', near: '.ssb.ss.bs.', far: 'sb.ss.s.bs.' }),
    set(1, 'rubble', 25, 7.6, 90), set(1, 'dumpster', 25, 1.6, 90),
    set(1, 'burntcar', 7.4, 21.6, 80), set(1, 'taxi', 10, 12.6, 62), set(1, 'barrier', 14.6, 6.7, 60), set(1, 'sedan', 20.3, 20.4, 96), set(1, 'sedan', 28.6, 36, 12), set(1, 'burntcar', 34.2, 27.4, 86), set(1, 'crate', 37.6, 20.2), set(1, 'crate', 37.4, 18.8, 20), set(1, 'sandbags', 36.9, 10.6, 6),

    // ---- 3, where part of the floor above came down
    ...parked(2, { south: '.s.bst.sb.s.', north: 'sb.sstsb.s.b', near: 's.sbs..sb.t', far: '.sb.ss.b.s.' }),
    set(2, 'rubble', MID, 33.7), set(2, 'rubblesmall', 7.6, 26, 90), set(2, 'burntcar', 10.2, 16.6, 78), set(2, 'ambulance', 14.8, 11.3, 1), set(2, 'barrier', 19.6, 10.8, 20), set(2, 'sedan', 23.1, 21.6, 96), set(2, 'burntcar', 33.7, 19.6, 70), set(2, 'crate', 24.4, 15.4), set(2, 'trash', 19.8, 27.6), set(2, 'dumpster', 37, 28, 90),

    // ---- 4, where the police made their stand
    ...parked(3, { south: 's.ps.s..ps.s', north: 'ps.p...p.s.p', near: 'sp.ss.ps.s.', far: '.ps.sp.s.ps' }),
    set(3, 'roadblock', 19.6, 34.2, 90), set(3, 'wirewall', 25.2, 7.6, 90), set(3, 'sandbags', 25.2, 1.6, 90),
    set(3, 'police', 7.3, 25.4, 80), set(3, 'sandbags', 10.4, 17.4, 12), set(3, 'sawhorse', 7, 11.6, 20), set(3, 'sandbags', 17.4, 10.8, 84), set(3, 'ambulance', 22.7, 22, 92), set(3, 'police', 29.8, 34, 14), set(3, 'barrier', 33.2, 27.6, 30), set(3, 'sandbags', 36.4, 21, 8), set(3, 'crate', 32.9, 16), set(3, 'crate', 33.1, 14.6, 12),

    // ---- the roof: a small yard at the top of the ramp. The cars beyond it come from ROOF
    ...parked(4, { south: 's.b.........', north: '.s..........', near: 's.b..s.....', far: '...........' }),
    set(4, 'fence', 9, 28.6), set(4, 'fence', 3, 28.6), set(4, 'sandbags', 16.6, 38.6, 20), set(4, 'barrier', 8.4, 32, 60),
    set(4, 'acunit', 9.2, 5),
    set(4, 'lamp', 1.4, 34, 90), set(4, 'lamp', 20.4, 41.4), set(4, 'lamp', 42.4, 30, -90), set(4, 'lamp', 42.4, 12, -90), set(4, 'lamp', 22, 1.4, 180), set(4, 'lamp', 1.4, 12, 90),

    // ---- what explodes, and leaves nothing burning
    set(0, 'barrel', 6.4, 28.4), set(0, 'barrel', 11.3, 28.6), set(0, 'propane', 19.3, 16), set(0, 'barrel', 33, 24.6),
    set(1, 'barrel', 11.3, 20.4), set(1, 'barrel', 24.5, 29.4), set(1, 'propane', 19.3, 13.6), set(1, 'barrel', 33.4, 36.8), set(1, 'barrel', 37.7, 15.6),
    set(2, 'propane', 11.3, 21.8), set(2, 'barrel', 6.4, 12.8), set(2, 'barrel', 18, 6.4), set(2, 'barrel', 32.6, 25.4),
    set(3, 'barrel', 11.3, 26.8), set(3, 'propane', 6.4, 15.6), set(3, 'barrel', 19.3, 16.4), set(3, 'barrel', 24.5, 28), set(3, 'propane', 37.7, 31), set(3, 'barrel', 32.5, 20.4),
  ],

  weapons: [
    item({ weapon: 'shotgun' as const }, 0, 8.7, 35.2),
  ],
  caches: [
    item({}, 1, 8.7, 8.6), item({}, 1, 35.6, 34.6), item({}, 2, 21.8, 26.8), item({}, 3, 21.9, 8.4),
  ],
  throwables: [
    { ...FIRE, x: 24, z: 3 }, item(FRAG, 0, 35, 30), item(ICE, 0, 32.7, 9), item(FRAG, 0, 20.6, 36.4), item(FIRE, 1, 6.6, 31), item(FRAG, 1, 20.2, 9.4), item(ICE, 1, 24, 24), item(FRAG, 1, 36.8, 23.4),
    item(ICE, 2, 6.7, 19.8), item(FRAG, 2, 35.6, 34.4), item(FIRE, 2, 21, 13), item(FRAG, 2, 33, 32), item(FIRE, 3, 9.8, 31), item(ICE, 3, 10.4, 8), item(FRAG, 3, 20, 26), item(FRAG, 3, 36.6, 34), item(FRAG, 4, 15, 40),
  ],
  items: [
    { ...AMMO, x: 24, z: 9 }, item(MED, 0, 10.4, 14), item(AMMO, 0, 13, 35), item(VEST, 0, 35, 34.6), item(MED, 0, 22.8, 34.8), item(AMMO, 0, 20.4, 23.4), item(MED, 0, 36.6, 16),
    item(MED, 1, 13.6, 36.6), item(AMMO, 1, 10, 28), item(VEST, 1, 6.6, 16.4), item(MED, 1, 18.6, 8), item(AMMO, 1, 23, 14.6), item(MED, 1, 24, 35.6), item(AMMO, 1, 31.4, 33.4), item(MED, 1, 36.6, 7.4),
    item(AMMO, 2, 10.4, 33.4), item(MED, 2, 6.6, 34.6), item(AMMO, 2, 7, 8), item(VEST, 2, 35.8, 13), item(MED, 2, 20, 24), item(AMMO, 2, 34.6, 30), item(MED, 2, 24, 8.4),
    item(MED, 3, 6.7, 33), item(AMMO, 3, 11, 21), item(VEST, 3, 14, 7), item(MED, 3, 20, 13), item(AMMO, 3, 24, 16), item(AMMO, 3, 24.2, 35.8), item(MED, 3, 33, 35), item(AMMO, 3, 36.6, 25), item(MED, 3, 36.4, 9),
    item(MED, 4, 13.6, 38), item(AMMO, 4, 6.8, 38),
    // On the roof, for the fight.
    item({ item: 'allammo' as const }, 4, 25, 9), item({ item: 'allammo' as const }, 4, 37, 34),
  ],

  zombies: [
    // The street and the way in are quiet.
    ...[[10, 10], [5, 9], [8, 6]].map(([x, z]) => ({ zombie: 'walker' as const, x, z })),
    ...pack(0, 'walker', [8, 11.5], [7.2, 18], [7.4, 25], [9.6, 30], [13, 35.8], [19, 35], [21, 31], [23.6, 26], [20.6, 20], [22.4, 14], [23.4, 9.6]), ...pack(0, 'runner', [22, 23], [23.6, 12]), ...pack(0, 'dog', [34, 28], [35.4, 27], [36.4, 28.6]),
    ...pack(0, 'walker', [34.6, 20], [36, 12]),
    // Three aisles with a crowd in them.
    ...pack(1, 'walker', [15, 34], [10, 34.6], [8.6, 30], [10, 23.6], [7, 18], [7.6, 9.6], [12.6, 9.4], [16.4, 8.6], [21.4, 11.6], [23, 18.4], [23.4, 22], [21, 27], [23, 32.6], [26.4, 33], [36, 32], [36, 27], [33.4, 22.4], [35.6, 16], [33.4, 10]), ...pack(1, 'runner', [9.6, 17], [22, 24.6], [35.4, 24.4]),
    ...pack(1, 'brute', [22.4, 30], [35, 20.4]), ...pack(1, 'dog', [30.4, 33], [31.6, 32], [32.4, 34.2]),
    // Round the rubble, where the way is short and they stand close.
    ...pack(2, 'walker', [14.4, 34], [9, 35], [8.6, 30.6], [10, 22], [7.4, 20.6], [7.4, 15], [9.6, 11.6], [12, 7.4], [16.4, 7.8], [20.6, 7.4], [23, 11.6], [27.4, 7.6], [21, 17], [20.2, 26], [35.4, 24], [35, 11.6]), ...pack(2, 'runner', [8.4, 17.6], [22, 9.4], [34, 29.6], [30, 9.4]),
    ...pack(2, 'brute', [10, 13.6], [26, 9.8]), ...pack(2, 'dog', [35.4, 15.4], [36.4, 16.6], [35, 17]),
    // The last stand, lost.
    ...pack(3, 'walker', [14, 35], [9, 34.8], [7.4, 29], [10, 24], [9.6, 20], [8, 14], [10, 11], [13, 9.6], [15.6, 7.4], [20, 10.6], [23, 13.4], [21, 19], [20.8, 23.4], [23, 31], [25, 33.4], [31, 32.6], [34.6, 32], [35.4, 24], [34, 18.4], [36, 14.4], [33, 9.6]), ...pack(3, 'runner', [9.4, 27], [21.8, 15.4], [27, 33], [35.4, 29]),
    ...pack(3, 'brute', [8.4, 9.4], [23.2, 27.4], [35, 11.6]), ...pack(3, 'dog', [34.4, 23], [35.6, 22.6], [33.8, 24.4]),
    // At the top of the last ramp.
    ...pack(4, 'walker', [14, 34.6], [10.4, 33], [7, 31], [15, 36.4], [12.4, 38]), ...pack(4, 'runner', [6.6, 33.6], [12.4, 36.6]), ...pack(4, 'brute', [9.4, 35.4]),
  ],

  spawns: [
    { x: 27, z: 9 }, { x: 15.3, z: 20 }, { x: 0, z: 12 },
    ...([
      [0, 3, 7.9], [0, 3, 13.3], [0, 12.4, 39.8], [0, 31.4, 39.8], [0, 40.8, 10.6], [0, 40.8, 27], [0, 36, 7], [0, 23.3, 3],
      [1, 3, 8], [1, 3, 18.7], [1, 12.4, 3], [1, 34, 39.8], [1, 40.8, 13.4], [1, 40.8, 35], [1, 20.5, 3], [1, 36.8, 3],
      [2, 3, 10.6], [2, 3, 21.4], [2, 12.4, 3], [2, 31.4, 3], [2, 40.8, 8], [2, 40.8, 24.2], [2, 35.6, 36], [2, 7, 3],
      [3, 3, 13.4], [3, 3, 35], [3, 9.7, 3], [3, 34, 39.8], [3, 40.8, 8], [3, 40.8, 24.2], [3, 34, 3], [3, 12.4, 39.8],
      [4, 3, 36], [4, 7, 40],
    ] as const).map(([floor, a, n]) => on(floor, a, n)),
  ],
};
