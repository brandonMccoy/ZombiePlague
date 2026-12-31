import type { Rect } from './level';

/** The Attendant: the man who looked after the garage until something bit him. All in metres, seconds and points of health. */
export type AttendantAct = 'move' | 'swipe' | 'slam' | 'leap' | 'call' | 'roll' | 'reel' | 'throw';
export type AttendantPhase = 'windup' | 'hit' | 'recover';

/** Seconds of each part of what he can do. A roll goes on for as long as it takes. */
export const ATTENDANT_ACTS: Record<Exclude<AttendantAct, 'move'>, Record<AttendantPhase, number>> = {
  swipe: { windup: 0.6, hit: 0.18, recover: 0.7 },
  slam: { windup: 0.85, hit: 0.15, recover: 1 },
  /** He crouches, is in the air during `hit`, and gets up. */
  leap: { windup: 0.7, hit: 1.7, recover: 0.9 },
  /** The first of the swarm climb over the wall at the start of `hit`. */
  call: { windup: 0.6, hit: 1.8, recover: 0.5 },
  roll: { windup: 0.7, hit: 0, recover: 0.8 },
  /** Dazed after the last bounce of a roll. */
  reel: { windup: 0.15, hit: 1.1, recover: 0.4 },
  /** His hands are on the car at `ATTENDANT.takes` of the windup. It leaves them at the end of `hit`. */
  throw: { windup: 1.3, hit: 0.2, recover: 0.7 },
};

export const ATTENDANT = {
  health: 5600,
  radius: 1.9,
  /** Rolled up. */
  ball: 1.7,
  /** Share of the windup of a throw at which the car leaves the ground. */
  takes: 0.35,
  /** Ground covered in a full stride of both feet, at a walk and at a run on his knuckles. */
  stride: [3.2, 5.6] as const,
  /** Shares of his health at which he roars and gets angrier, and what each of them adds to his speed. */
  angers: [0.66, 0.33] as const, rage: 0.12,
};

/** How he gets about. Distances are from his middle to the player's. */
export const PROWL = {
  walk: 2.7, run: 5.4, /** Farther away than this he runs. */ far: 9.5, turn: 3.2, gains: 9, brakes: 16,
  /** Closer than this he strikes. */
  close: 4.7,
  /** Seconds between two attacks, at least and at most. */
  pause: [0.7, 1.4] as const,
};

export const ATTENDANT_ATTACKS = {
  /** `arc` is how far round to each side it reaches, in degrees. */
  swipe: { damage: 20, reach: 4.6, arc: 85, knock: 13 },
  /** Both fists at once, `ahead` metres in front of him. */
  slam: { damage: 30, ahead: 3, radius: 2.6, knock: 11 },
  /**
   * He can be shot below `reach` metres up. He goes after the player for the first `aims` of the flight, and then the spot is settled.
   * `near` is where he lands himself. From there to `radius` the broken ground does `edge` of the damage.
   */
  leap: { damage: 30, radius: 4.6, near: 2.3, edge: 0.5, knock: 14, far: 14, high: 11, reach: 2.2, aims: 0.52, first: 9, wait: [8, 12] as const, /** How many in a row: calm, angry and furious. */ row: [1, 1, 2] as const },
  /** `bounces` is how often he comes off the walls and turns to the player again: calm, angry and furious. */
  roll: { damage: 20, speed: 12.5, turn: 0.3, knock: 16, bounces: [2, 3, 4] as const, longest: 9, first: 16, wait: [13, 18] as const },
  /** A car, thrown where the player will be. `slides` is how fast it goes on along the ground, and `scrapes` what that does. */
  throw: { damage: 30, radius: 2.4, knock: 14, scrapes: 18, from: 7, /** Metres he will go for a car, and seconds before he gives up. */ fetch: 17, patience: 4.5, height: 6, ahead: 1.5, flight: 0.62, flightPerMetre: 0.034, leads: 0.75, slides: 6.5, first: 4, wait: [5.5, 8.5] as const },
};

/** The dead he calls in. They come up the outside of the building. */
export const SWARM = {
  /** How many: calm, angry and furious. Every third one runs. */
  many: [6, 7, 9] as const,
  /** He does not call while this many are about, and no more than `most` ever are. */
  enough: 3, most: 14,
  first: 13, wait: [26, 32] as const,
  /** Seconds over which they come. */
  over: 2.6,
  /** Seconds it takes to get over the wall, and the share of it after which they can be shot. */
  climb: { walker: 2.1, runner: 1.3, drowned: 2, diver: 2.8, fishmonger: 1.8, crab: 0.8 }, exposed: 0.3,
};

/**
 * The opening, seconds from its start. He waves the player off, a runner bites him, he throws it down hard enough to kill it, and then he changes.
 * The player stands still until `whole`, and can skip to there.
 */
export const ATTENDANT_SCENE = {
  bite: 1.7, shove: 3.1, skull: 3.6, knees: 4.8, grows: [5.4, 6.1, 6.8, 7.5] as const, whole: 8.3, roars: 8.7, ends: 10.3,
  /** Seconds from the gate shutting until it begins. */
  waits: 1.2,
};
/** Seconds after his health is gone: a last roar, down on his knees, his chest tears open, and what is left of the man slides out of it. */
export const ATTENDANT_DEATH = { roars: 1.4, falls: 3.2, tears: 4.6, man: 5.2, still: 8, /** The way out opens. */ opens: 8.6, /** Of what is left lying there. */ radius: 2.2 };

/** The top floor of the garage. */
export interface Roof {
  name: string;
  /** Where he stands when the player comes. */
  x: number; z: number;
  /** All of it, from wall to wall. */
  lot: Rect;
  /** Slides shut across the way in, from wall to wall along z. */
  way: { x: number; z0: number; z1: number };
  /** The stairs down. Their door faces south at `z`, and walking up to it after his death ends the level. */
  door: { x: number; z: number }; leave: Rect;
  /** Where a player who starts at the boss stands. */
  start: { x: number; z: number };
  /** Parked along the walls, `turn` in degrees. He throws them. */
  cars: readonly { look: string; x: number; z: number; turn: number }[];
  /** Where the dead come over the wall: the spot they land on, and the way they face, in radians. */
  climbs: readonly { x: number; z: number; heading: number }[];
}
