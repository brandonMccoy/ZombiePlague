import { WHIRL } from './ratwhirl';
import { DEN } from './ratden';

/** The Rat King of the Undercity: hundreds of rats knotted together by their tails. All in metres, seconds and points of health. */
/**
 * `whole` is all of it, `mass` one of the three it splits into. What each act looks like is told in src/view/ratkinglook.ts.
 * `drag` is its way to the middle: to the grate, to where the three meet, and to where it dies.
 */
export type RatForm = 'whole' | 'mass';
export type RatAct = 'move' | 'drag' | 'roll' | 'stunned' | 'whip' | 'bite' | 'pipe' | 'drop' | 'toss' | 'grab' | 'tear' | 'split' | 'stream' | 'dive' | 'smash' | 'reach' | 'breach';
export type RatPhase = 'windup' | 'hit' | 'recover';

/** Seconds of each part of what it does. 0 is a part that goes on for as long as it takes. */
export const RAT_ACTS: Record<Exclude<RatAct, 'move' | 'drag' | 'dive'>, Record<RatPhase, number>> = {
  roll: { windup: 0.8, hit: 0, recover: 0.4 },
  /** After a wall. On the rubble of a slab it takes longer, see `smash` below. */
  stunned: { windup: 0.15, hit: 1.5, recover: 0.45 },
  whip: { windup: 0.7, hit: 0.36, recover: 0.55 },
  bite: { windup: 0.5, hit: 0.24, recover: 0.5 },
  /** Pours itself into a pipe, is inside the walls, bursts out of another. */
  pipe: { windup: 1.5, hit: 0, recover: 0.9 },
  /** Climbs out of sight, crawls over the ceiling and falls, gathers itself. */
  drop: { windup: 1.4, hit: 0, recover: 0.9 },
  toss: { windup: 0.6, hit: 0.2, recover: 0.35 },
  /** `hit` is the tail on its way out. */
  grab: { windup: 0.7, hit: 0, recover: 0.5 },
  /** Rips up the grate, and at the end of it the water comes. */
  tear: { windup: 1.1, hit: 0.5, recover: 0.4 },
  /** Whole to three, or three to whole. */
  split: { windup: 0, hit: 1.5, recover: 0.3 },
  stream: { windup: 0.7, hit: 1.25, recover: 0.55 },
  /** Comes up beside the slab, comes down on it. */
  smash: { windup: 0.95, hit: 0.3, recover: 0 },
  /** `hit` is as long as its tails take. */
  reach: { windup: 0.7, hit: 0, recover: 0.5 },
  breach: { windup: 1, hit: 1.1, recover: 0.4 },
};

export const RATKING = {
  health: 8600,
  /** Round its middle, for bullets and for the player. About 4 m and 2.2 m tall. */
  radius: { whole: 1.75, mass: 1.1 } satisfies Record<RatForm, number>,
  /** Shares of its health at which it tears up the grate, and at which it ties itself together again. */
  splits: 0.65, knots: 0.3,
  /** How it gets about. `swim` is under the surface in the last phase. */
  speed: { whole: 3.6, mass: 4.2, swim: 9.5 }, turn: 5, gains: 10, brakes: 18,
  /** Seconds between two attacks: whole, as three, and in deep water. */
  pause: { dry: [0.35, 0.8], three: [0.5, 1], deep: [0.7, 1.2] } as const,
};

export const RAT_ATTACKS = {
  /** Straight at the player. It bounces off nothing: a wall stuns it. */
  roll: { damage: 26, speed: { whole: 13, mass: 11 }, knock: 15, turn: 0.35, wait: [4, 7] as const, first: 1.5 },
  /** A full circle of tails, which starts in front of it and goes round once in `hit`. */
  whip: { damage: 22, reach: { whole: 6.2, mass: 4.2 }, near: { whole: 4.6, mass: 3 }, knock: 12 },
  /** Teeth, straight ahead. In deep water it shoots forward for it. */
  bite: { damage: 20, reach: { whole: 3.4, mass: 2.3 }, arc: 55, lunge: 3.2, knock: 8 },
  /** Metres it flies out of the pipe, and how long it is inside and drips from the way out beforehand. */
  pipe: { damage: 28, inside: 2, drips: 1, flight: 0.5, far: 8.5, radius: 2.4, knock: 15, wait: [11, 16] as const, first: 7 },
  /** Out of the dark above. Rubble falls where it crawls, and the spot is settled `settles` seconds before it lands. */
  drop: { damage: 32, above: 1.9, settles: 0.6, crawls: 7, radius: 4, near: 2, edge: 0.5, knock: 14, wait: [12, 17] as const, first: 12 },
  /** A live rat out of its own body, which bursts where it lands. `many` calm, as three, in deep water. */
  toss: { damage: 18, radius: 2, flight: 0.95, high: 3.6, leads: 0.55, spread: 3.2, many: { dry: 2, three: 1, deep: 3 }, wait: [5, 8] as const, first: 4 },
  /** Only from `from` metres and more, so that there is time to shoot the tail off. It has `health`, and pulls at `pulls` metres a second up to `bites`. */
  grab: { from: 11.5, long: 27, speed: 15, wide: 0.5, health: 170, pulls: 2.3, bites: 2.7, damage: 42, knock: 9, wait: [12, 17] as const, first: 9 },
  /** One of the three runs across the room as a line of rats, `long` metres from its first to its last. */
  stream: { damage: 9, every: 0.3, wide: 1, long: 9, wait: [6, 9] as const, first: 3 },
  /** Whoever is still on the slab, or this near to it. */
  smash: { damage: 34, radius: 2.9, knock: 13, stunned: 3.4, wait: [9, 12] as const, first: 7 },
  /** `many` tails, `apart` seconds from each other. A ring shows each spot `warns` seconds before. */
  reach: { damage: 18, radius: 1.05, many: 6, apart: 0.42, warns: 0.75, wait: [6, 9] as const, first: 3 },
  /** What it loses on its way over the slab bursts like a rat it throws. */
  breach: { damage: 26, radius: 1.5, high: 5, drops: 5, wait: [10, 14] as const, first: 11 },
};

/** Loose rats that fall off as the three are hurt, one for every `per` points of damage, and never more than `most` about. */
export const LOOSE = { per: 130, most: 7 };

/** Current that runs through the water: from a broken power unit, or from anything electric that hits somebody who stands in it. */
export const CURRENT = {
  /** Power units let go of their charge in this many pulses, `every` seconds apart, and are whole again after `mends` seconds. */
  pulses: 5, every: 0.45, mends: 24, boss: 34, player: 9,
  /** Share of an electric hit that goes on through the water to everybody else in it. */
  spreads: 0.5,
};

/**
 * The round chamber at the end of the sewers. What stands in it, measured from its middle, is in ratden.ts.
 */
export interface Den {
  name: string;
  x: number; z: number;
  /** Comes down behind the player, from side to side of the way in. */
  way: { x: number; z0: number; z1: number };
  /** Where a player who starts at the boss stands. */
  start: { x: number; z: number };
}
export const den = (name: string, x: number, z: number): Den => ({ name, x, z, way: { x: x + DEN.gate.x, z0: z + DEN.gate.z0, z1: z + DEN.gate.z1 }, start: { x: x - 12.4, z } });

/** Metres of water, over the seconds in `rises`. `slows` is the share of speed left at the knees and at the waist. */
export const FLOOD = { rises: 6.5, slows: { knee: 0.72, waist: 0.5 }, /** Shallower than this it slows nobody. */ least: 0.12, /** Too deep to roll in. */ deep: 0.6 };
/** From the edge of a slab to the next one. */
export const LEAP = { seconds: 0.62, high: 0.9, /** Metres at most, from where the player stands. */ far: 9.6, /** Metres past the edge it lands. */ inside: 0.6, /** Radians the stick may be off. */ wide: 0.9, /** Metres of water from which on a dodge on a slab is a leap. */ water: 0.3 };

/**
 * The opening, seconds from its start: one rat runs out of the north pipe to the middle, then a few, then a flood of them. They heap up, their tails knot,
 * it rears up, and every mouth screams. The player stands still until `whole`, and can skip to there.
 */
export const RAT_SCENE = { first: 0.6, few: 2.2, flood: 3.6, pile: 4.6, knot: 6.6, rears: 7.6, scream: 8.2, whole: 10, ends: 10.2, /** Seconds from the gate shutting until it begins. */ waits: 1 };
/**
 * Seconds from the moment it is beaten: a last scream as the whirlpool starts over the hole, the current tears it loose and carries it round, tighter and
 * faster, it is sucked down, and the hole swallows it while the water drains. Then the ladder comes down. src/data/ratwhirl.ts has the way it goes.
 */
export const RAT_DEATH = {
  ...WHIRL, drains: 6, drained: 11, ends: 11.2, ladder: 11.6, /** The ladder hangs still. */ down: 13.2,
  /** Seconds until the whirlpool is as strong as it gets, and metres it keeps the player from the hole. */
  grown: 3, keeps: 5,
};
/** Up the ladder and out of sight: seconds, metres, and how near to its foot it starts. */
export const CLIMB = { seconds: 3.2, high: 9, near: 0.95 };
