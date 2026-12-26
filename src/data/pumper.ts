import type { GroundDef } from './throwables';
import type { Rect } from './level';
import { ISLAND, PIT, PUMP, WRECK } from './station';

/** The Pump Jockey: the man who filled the tanks at the gas station of Mercy Gap. All in metres, seconds and points of health. */
export type PumperAct = 'move' | 'line' | 'sweep' | 'spin' | 'toss' | 'shot' | 'burst' | 'drink' | 'reel';
export type PumperPhase = 'windup' | 'hit' | 'recover';

/**
 * Seconds of each part of what he does. `line` is a wide cone of fire at the player, `sweep` turns it from the middle of one side to the middle of the other, `spin` takes it all the way round him, and `burst` is short and close.
 * `toss` throws gas cans, and `shot` lights those that lie there: their `hit` is for one can and comes once for each.
 * `drink` gives him health back, evenly through its `hit`.
 */
export const PUMPER_ACTS: Record<Exclude<PumperAct, 'move' | 'reel'>, Record<PumperPhase, number>> = {
  line: { windup: 0.55, hit: 2, recover: 0.3 },
  sweep: { windup: 0.8, hit: 2.4, recover: 0.4 },
  spin: { windup: 0.45, hit: 1.1, recover: 0.4 },
  toss: { windup: 0.35, hit: 0.36, recover: 0.2 },
  shot: { windup: 0.3, hit: 0.28, recover: 0.25 },
  burst: { windup: 0.3, hit: 0.45, recover: 0.3 },
  drink: { windup: 0.5, hit: 2.4, recover: 0.7 },
};
/**
 * He drinks fuel when he is down to each of these shares of his health, and gets `heals` of his full health back, unless he dies first. `gulps` are the seconds of each.
 * The first two make him angrier as well.
 */
export const PUMPER_DRINKS = { at: [0.7, 0.4, 0.1] as const, heals: 0.2, gulps: [0.3, 0.9, 1.5, 2.1] as const };

export const PUMPER = {
  health: 7200,
  /** A man's size, but a little wider for bullets. */
  radius: 0.5,
  /** Ground covered in a full stride of both feet, at a walk and at a run. */
  stride: [1.5, 2.6] as const,
  /** What each step of his anger adds to his speed. */
  rage: 0.12,
  walk: 3.4, run: 6, turn: 6, gains: 14, brakes: 22,
  /** Seconds between two attacks, at least and at most. */
  pause: [0.2, 0.5] as const,
};

export const PUMPER_ATTACKS = {
  /**
   * What fire does, `every` so many seconds for as long as somebody stands in it. Only heat, so it goes by resistance to fire, and it sets them alight.
   * Its front moves at `speed`. It is `narrow` metres to each side at the nozzle, and wider by `widens` with every metre, up to `wide`.
   */
  flame: { fire: 3.8, every: 0.2, speed: 38, narrow: 0.35, wide: 1.3, widens: 0.09 },
  /**
   * From wherever he is, in any direction. He turns with the player at `tracks` radians a second until this share of the windup, `locks`, and slowly at `follows` while it burns: calm, angry and furious.
   * `row` is how many come in a row. Between them he keeps about `keeps` metres away.
   */
  line: { narrow: 0.45, widens: 0.32, tracks: 7, locks: 0.7, follows: [0.15, 0.22, 0.3] as const, row: [1, 2, 2] as const, keeps: 6.5 },
  sweep: { first: 11, wait: [10, 13] as const },
  /** Once all the way round, from wherever he is. It starts behind him. */
  spin: { first: 5, wait: [5, 8] as const },
  /** Gas cans. The first goes to the player, the others round them, `apart` from each other and from him. */
  toss: { many: [2, 3, 4] as const, flight: 0.85, high: 2.6, from: 1.6, leaves: 0.6, round: [2.6, 5.5] as const, apart: 2.2, clear: 4.2, first: 4, wait: [7, 10] as const },
  /** Up close, at where the player stood when it began. */
  burst: { near: 3.6, length: 4.4, fire: 11 },
};

/** What a gas can leaves burning: smaller than the fire of a drum, and sooner gone. */
export const CAN_FIRE: GroundDef = { radius: 2.1, lasts: 3.6, fades: 1.2, elemental: { fire: 3 }, buildup: 1, hurtsPlayer: true };

/**
 * The opening, seconds from its start: he kicks the doors twice, runs to the pump that still works, tears out the nozzle, lights a flare and holds it to the fuel.
 * The player stands still until `whole`, and can skip to there.
 */
export const PUMPER_SCENE = { kick: 0.8, open: 1.7, shuts: 3.4, pump: 4.4, nozzle: 5.2, flare: 5.8, light: 6.4, points: 7, fire: 7.3, dies: 8.6, whole: 8.9, ends: 9, /** Seconds from the gate shutting until it begins. */ waits: 1.2 };
/**
 * Seconds from when he stands where he dies: the hose winds round him, he pulls at it three times until it snaps, the fuel catches fire,
 * and the fire runs along it both ways: to him, and to the pump, which blows up and takes the ground with it.
 */
export const PUMPER_DEATH = {
  wound: 2.4, pulls: [2.8, 3.6, 4.4] as const, snap: 4.4, lit: 4.8, burns: 5.5, pump: 5.6, knees: 7.6, falls: 8.8, out: 10, /** The player is free to go. */ still: 10.5,
  /** Before all that he stumbles to a spot where there is room for it. */
  stumble: { speed: 5, least: 0.4, most: 2.8 },
};
/** The jump into the sewer: seconds, and metres from the rim at which it starts. */
export const PLUNGE = { seconds: 1.1, rim: 0.55 };

/** The lot of the gas station. The front of its store is the north edge. */
export interface Station {
  name: string;
  /** Middle of the store front on the ground. */
  x: number; z: number;
  /** All that can be walked on, and the store behind it. */
  lot: Rect; store: Rect;
  /** Slides shut across the way in, from wall to wall along z. */
  way: { x: number; z0: number; z1: number };
  /** Middles of the concrete islands the two pumps stand on, `size` along x and z. */
  pump: { x: number; z: number }; wreck: { x: number; z: number }; island: [number, number];
  /** What he does before he can fire: the corners of his way from the store to the pump. */
  route: readonly (readonly [x: number, z: number])[];
  /** Where he stands for a sweep: before the store, and at the south edge. */
  top: { x: number; z: number }; bottom: { x: number; z: number };
  /** Where he may die, and where the player waits meanwhile, on the other side of the lot. */
  graves: readonly { x: number; z: number }[]; safe: readonly { x: number; z: number }[];
  /** What the explosion opens. The player jumps in at its rim. */
  hole: { x: number; z: number; rx: number; rz: number };
  /** Where a player who starts at the boss stands. */
  start: { x: number; z: number };
}

/** A gas station whose store front has its middle at `x`, `z`. */
export function station(name: string, x: number, z: number): Station {
  const at = (dx: number, dz: number) => ({ x: x + dx, z: z + dz });
  return {
    name, x, z,
    lot: { x0: x - 15, z0: z, x1: x + 15, z1: z + 14 }, store: { x0: x - 15, z0: z - 8, x1: x + 15, z1: z },
    way: { x: x - 15.3, z0: z + 1.4, z1: z + 12.6 },
    pump: at(PUMP.x, PUMP.z), wreck: at(WRECK.x, WRECK.z), island: [ISLAND.w, ISLAND.d],
    route: [[x, z - 1.8], [x, z + 1], [x + 3.7, z + 3.2], [x + 3.9, z + 6.8], [x + 5.3, z + 7.6]],
    top: at(0, 0.9), bottom: at(0, 13),
    graves: [at(0.4, 4), at(0.2, 8.8), at(2, 11.4)], safe: [at(-12, 3), at(-12, 11)],
    hole: { ...at(PIT.x, PIT.z), rx: PIT.rx, rz: PIT.rz },
    start: at(-13, 7),
  };
}
