import type { Rect } from './level';
import type { ZombieId } from './zombies';

/** Where everything on the docks of the ninth level is that does something, see src/sim/docks.ts and voyage.ts. Metres. What lies where in the level itself is in dockslevel.ts. */
const r = (x0: number, z0: number, x1: number, z1: number): Rect => ({ x0, z0, x1, z1 });

export const AREAS = {
  bank: r(-74, 14, -34, 40), climb: r(-45, 7, -37, 15), yard: r(-74, -44, -18, 8), quay: r(-18, -44, 14, 8), gap: r(-6, -51, 2, -43),
  market: r(-16, -86, 26, -50), jetty: r(25, -75, 62, -67),
} as const;
/** The river, as far as it is drawn. The jetty stands in it. */
export const RIVER: readonly Rect[] = [r(-90, 40, 250, 70), r(-34, 8, 14, 40), r(14, -50, 250, 40), r(26, -130, 250, -50)];
/** Whether there is water under a spot, also far beyond the map. */
export const inRiver = (x: number, z: number): boolean => z > 40 || (x > -34 && z > 8) || (x > 14 && z > -50) || x > 26;
/** Its surface, below the ground on which everybody walks. */
export const RIVER_LEVEL = -2.2;
/** Where the player comes to, washed out of the zoo. */
export const START = { x: -68, z: 33, facing: 75 } as const;

/** The trawler. `along` is its length, `beam` its width, and `deck` what can be walked on, from its middle: a runs to the bow, b to starboard. */
export const SHIP = {
  along: 22, beam: 6.6, deck: { a0: -10.4, a1: 9.6, b0: -2.95, b1: 2.95 },
  /** The wheelhouse, and the mast with the winch in front of it. */
  house: { a0: -9, a1: -4.8, b0: -1.65, b1: 1.65 }, winch: { a: -3.6, b: 0, r: 0.5 },
  /** Where one comes aboard, on the port side. */
  gangway: { a: 0.5, half: 1.6 },
} as const;
/** The whole way of the boat, due east: where it is moored, where the river goes on past it while they fight, and where it is handed to the far side. */
export const COURSE = { z: -63.5, moored: 48, holds: 95, lands: 175 } as const;
/** Everywhere it gets to on the way. */
export const WAKE: Rect = r(COURSE.moored - 12, COURSE.z - 3.5, COURSE.lands + 12, COURSE.z + 3.5);

export const SAILING = {
  /** Metres a second: casting off, on the way up the river, and far too fast at the end. */
  cruise: 4, last: 7.5, gains: 0.55,
  /** Seconds aboard before the ropes go, and of the fight at least. */
  ropes: 1.6, fight: 100, /** Whoever is still aboard this long after goes over the side as the boat lurches. */ late: 45,
  /** Radians it rolls by itself, and how fast it follows. */
  sways: 0.022, follows: 2.6,
} as const;

/** The orca. Seconds, metres, radians. */
export const ORCA = {
  circles: 7.5, swims: 6.5, /** From one time it comes aboard to the next. */ wait: [17, 23] as const, first: 14,
  /** Alongside, with the boat going down on that side. Then up on the edge, two bites to the sides, and back. */
  warns: 1.7, lunges: 0.4, chomps: [0.75, 1.55] as const, lies: 2.5, slides: 0.9,
  tips: 0.17, /** How far in from the rail its jaws are, how far to each side they reach, and round what. */ into: 1.9, side: 1.35, radius: 1.25,
  damage: 30, zombies: 600, knock: 9, /** What it takes before it lets go early. */ minds: 320,
  bump: { wait: [9, 14] as const, tips: 0.11, knock: 2.5 },
} as const;

/** Loose crates on the deck. They slide to whichever side is down. */
export const LOOSE: readonly { a: number; b: number }[] = [{ a: 7.6, b: 1.2 }, { a: 2.6, b: -1.4 }, { a: -1.4, b: 1.9 }];
export const CRATE = { r: 0.52, slides: 26, drags: 1.7, damage: 9, zombies: 40, knock: 6, hard: 2 } as const;

/** The net on its boom. Shot, the lever lets it swing over the deck once. */
export const WINCH = { a: -3.6, b: -2.5, first: 12, rest: 24, seconds: 1.15, from: -3, to: 9.4, wide: 1.1, damage: 600, player: 10, knock: 8 } as const;

/** Who comes over the rails, and when: seconds since the fight began. `b` is the side: port or starboard, or both in turn. */
export interface Boarding { at: number; kind: ZombieId; count: number; b: -1 | 0 | 1 }
export const BOARDINGS: readonly Boarding[] = [
  { at: 1, kind: 'drowned', count: 3, b: -1 }, { at: 7, kind: 'walker', count: 4, b: 1 }, { at: 13, kind: 'crab', count: 6, b: 0 }, { at: 20, kind: 'drowned', count: 3, b: 0 }, { at: 24, kind: 'runner', count: 4, b: -1 },
  { at: 33, kind: 'diver', count: 1, b: -1 }, { at: 35, kind: 'walker', count: 4, b: 0 }, { at: 44, kind: 'crab', count: 8, b: 1 }, { at: 49, kind: 'fishmonger', count: 2, b: -1 }, { at: 55, kind: 'drowned', count: 4, b: 0 },
  { at: 63, kind: 'runner', count: 5, b: 0 }, { at: 69, kind: 'diver', count: 1, b: 1 }, { at: 71, kind: 'walker', count: 4, b: -1 }, { at: 79, kind: 'crab', count: 8, b: 0 }, { at: 83, kind: 'fishmonger', count: 1, b: 1 }, { at: 86, kind: 'drowned', count: 5, b: 0 }, { at: 93, kind: 'runner', count: 5, b: 0 },
];
/** No more than this many at once on that small deck. The rest wait in the water. */
export const ABOARD = 16;

/** Loads that hang from the cranes, each with a release on a post. Falling, one crushes whoever is under it. */
export interface Load { x: number; z: number; rot: number; box: { x: number; z: number }; /** The gate it swings through on the way down, to lie beside it. */ opens?: true; tint: number }
export const GATE = { x: -2, z: -47, w: 8.4 } as const;
export const LOADS: readonly Load[] = [
  { x: -9.5, z: -8, rot: 0, box: { x: 1.6, z: 5.4 }, tint: 0x9a3a22 },
  { x: 5.4, z: -23, rot: 90, box: { x: -8, z: -16.6 }, tint: 0x2c5a78 },
  { x: -2, z: -41, rot: 0, box: { x: 9.6, z: -36.4 }, opens: true, tint: 0xb07a1c },
];
export const DROP = { seconds: 0.6, high: 7.5, hx: 3, hz: 1.25, damage: 900, player: 55, knock: 12, rolls: 0.5, /** Where the one at the gate comes to lie. */ aside: { x: 6.6, z: -46.6 } } as const;

/** Shut containers that something is banging about in. Those with nobody listed only bang. `rot` is the way their doors look, 0 is south. */
export interface Shut { x: number; z: number; rot: number; tint: number; near: number; inside: ZombieId[] }
export const SHUT: readonly Shut[] = [
  { x: -60, z: -1.6, rot: -90, tint: 0x3c6448, near: 5, inside: ['runner', 'runner', 'walker', 'walker'] },
  { x: -47, z: -11, rot: 90, tint: 0x8a3020, near: 0, inside: [] },
  { x: -30, z: -20.6, rot: -90, tint: 0x34586e, near: 5.5, inside: ['crab', 'crab', 'crab', 'crab', 'crab', 'crab'] },
  { x: -57, z: -36, rot: 90, tint: 0x6e6a60, near: 5, inside: ['brute', 'walker'] },
  { x: -28, z: -36.6, rot: 0, tint: 0x9a6a20, near: 0, inside: [] },
];
export const BANG = { /** Metres at which they hear the player, and seconds from there to the doors flying open. */ hears: 11, bursts: 1.3, every: 2.4 } as const;

/** Where somebody climbs out of the river as the player comes by. `heading` in degrees is the way ashore. */
export const CLIMBERS: readonly { kind: ZombieId; x: number; z: number; heading: number; near: number }[] = [
  { kind: 'drowned', x: -58, z: 39.2, heading: 180, near: 8 }, { kind: 'drowned', x: -52, z: 39.2, heading: 180, near: 8 }, { kind: 'drowned', x: -43, z: 39.2, heading: 180, near: 9 },
  { kind: 'drowned', x: 13.2, z: -2, heading: -90, near: 10 }, { kind: 'drowned', x: 13.2, z: 2, heading: -90, near: 10 }, { kind: 'diver', x: 13.2, z: -17, heading: -90, near: 11 },
  { kind: 'drowned', x: 13.2, z: -29, heading: -90, near: 9 }, { kind: 'drowned', x: 13.2, z: -33, heading: -90, near: 9 },
  { kind: 'drowned', x: 34, z: -74.2, heading: 0, near: 8 }, { kind: 'drowned', x: 39, z: -74.2, heading: 0, near: 8 }, { kind: 'diver', x: 55, z: -74.2, heading: 0, near: 11 },
];

/** Ice and fish slime on the floor of the market. */
export const SLICKS: readonly Rect[] = [r(-13, -62, -4, -57), r(0, -70, 8, -64), r(-12, -82, -2, -76), r(10, -81, 19, -75), r(12, -64, 21, -57)];
export const SLIP = { /** Share of the usual grip. */ grip: 0.12 } as const;
export const onSlick = (x: number, z: number): boolean => SLICKS.some((o) => x > o.x0 && x < o.x1 && z > o.z0 && z < o.z1);

/** Behind the counter with a cleaver in each hand. Close to the end he comes with the hook. */
export const MONGER = { from: 3.6, far: 12, aims: 0.55, flies: 12, damage: 13, wait: [1.3, 2.1] as const, throws: 3, /** The charge. */ winds: 0.65, runs: 7.4, seconds: 1.15, turns: 1.1, hooks: 24, knock: 8, rests: 1.1 } as const;
