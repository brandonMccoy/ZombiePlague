import type { Elemental } from './elements';
import type { Rect } from './level';

/** The Long Hauler: a trucker who never stops growing arms and legs. All in metres, seconds and points of health. */
export type HaulerAct = 'move' | 'charge' | 'swing' | 'throw' | 'burst' | 'roar' | 'reel';
export type HaulerPhase = 'windup' | 'hit' | 'recover';

/** Seconds of each part of what it can do. A charge runs for as long as it takes. */
export const HAULER_ACTS: Record<Exclude<HaulerAct, 'move'>, Record<HaulerPhase, number>> = {
  charge: { windup: 0.7, hit: 0, recover: 0.8 },
  swing: { windup: 0.55, hit: 0.16, recover: 0.7 },
  /** It reaches for a grown limb and tears it off at `HAULER.tears` of the windup. The limb leaves the hand at the end of `hit`. */
  throw: { windup: 1.2, hit: 0.18, recover: 0.5 },
  /** Limbs grow all round it and start to glow. They leave at the start of `hit`. */
  burst: { windup: 2.1, hit: 0.12, recover: 0.95 },
  /** As it gets angrier. */
  roar: { windup: 0.35, hit: 0.9, recover: 0.35 },
  /** Dazed after running into something solid. */
  reel: { windup: 0.15, hit: 1.2, recover: 0.4 },
};

export const HAULER = {
  health: 6200,
  radius: 1.15,
  /** Share of the windup of a throw at which the limb comes off. */
  tears: 0.6,
  /** Ground covered in a full stride of both feet, at a walk and at a run. */
  stride: [2.6, 4.6] as const,
  /** Shares of its health at which it roars and gets angrier, and what each of them adds to its speed. */
  angers: [0.66, 0.33] as const, rage: 0.13,
};

/** How it gets about. Distances are from its middle to the player's. */
export const HAUL = {
  /** Metres a second. It drifts between a walker and a runner all the time, `sway` seconds from one to the other and back. */
  walk: 1.7, run: 4.3, sway: 7.5, turn: 3.4, gains: 7, brakes: 14,
  /** Closer than this it swings. */
  swing: 3.5,
  /** Farther than `from` for `patience` seconds it charges. */
  charge: { from: 12.5, patience: 0.5, speed: 10.2, turn: 0.75, past: 4, longest: 3.2, wait: 7 },
  /** Seconds between two attacks, at least and at most. */
  pause: [0.9, 1.7] as const,
};

export const HAULER_ATTACKS = {
  /** All its arms on one side at once. `arc` is how far round to each side it reaches, in degrees. */
  swing: { damage: 26, reach: 3.7, arc: 80, knock: 11 },
  charge: { damage: 30, knock: 15 },
  /** A limb thrown at where the player will be. It turns end over end, and hits within `radius` of its middle. */
  throw: { damage: 20, speed: 16, from: 5, radius: 0.5, /** How many in a row: calm, angry and furious. */ row: [1, 2, 3] as const, /** Metres past the player at which it comes down. */ past: 5, wait: 1.9, /** Share of the player's own speed it reckons with. */ leads: 0.9 },
  /**
   * Straight out on all sides at once, evenly, with one of them aimed at the player. `ways` is how many: calm, angry and furious.
   * They must leave gaps wide enough to stand in: see tests/hauler.test.ts.
   */
  burst: { damage: 24, speed: 10.5, radius: 0.28, ways: [11, 12, 13] as const, ring: 1.7, height: 1.15, far: 40, first: 7, wait: [11, 15] as const },
  /** What gushes out of it wherever it goes. A pool every `every` metres, or `still` seconds while it stands. */
  acid: { elemental: { acid: 5 } as Elemental, radius: 1.05, spread: 0.5, lasts: 4.2, evaporates: 1.8, every: 1.1, everyRunning: 2.4, still: 1.2 },
  /** Under its feet as it lands. */
  land: { damage: 25, radius: 3.4, knock: 13 },
};
/** Metres from the middle of a flying limb to its ends. */
export const LIMB_HALF = 0.85;

/** Seconds: its shadow on the ground alone, then with it in the air, and until it is on its feet and has roared. */
export const HAULER_ENTRANCE = { shadow: 0.9, air: 1, land: 0.25, rise: 2.6, /** It leaps off the roof north of the lot: metres up, away and to the side, and how high the leap goes above a straight line. */ roof: 4, off: 25, aside: -7, arc: 8, /** Seconds from the gate shutting until its shadow shows. */ waits: 1.6 };
/** Seconds after its health is gone: it staggers to its knees, limbs erupt all over it, the lump topples, and lies still for good. */
export const HAULER_DEATH = { kneels: 1.2, erupts: 5, falls: 5.4, still: 7, /** The way out opens. */ opens: 7.6 };

/** The square lot it is fought in. */
export interface Lot {
  name: string;
  /** Where it lands. */
  x: number; z: number;
  /** The lot itself, and how far it can go in it. */
  lot: Rect; roam: Rect;
  /** Gates that slide shut across the ways in and out, from wall to wall along z. */
  way: { x: number; z0: number; z1: number }; exit: { x: number; z0: number; z1: number };
  /** Walking in here after its death ends the level. */
  leave: Rect;
  /** Where a player who starts at the boss stands. */
  start: { x: number; z: number };
}
