import type * as THREE from 'three';
import { RATKING, RAT_ATTACKS } from '../data/ratking';

/**
 * What the Rat King is asked to look like at a moment, and what it tells back. `src/view/ratking.ts` draws it.
 * Heights are measured from the dry floor of the chamber, headings like everywhere else (0 looks along +z).
 */
export type RatKingAct =
  | 'move'      // crawls, or swims if the water is deep
  | 'roll'      // windup: pulls itself into a ball. hit: rolls. recover: comes out of it
  | 'stunned'   // lies slumped after a wall, on rubble, or after a fall
  | 'whip'      // tails sweep a full circle
  | 'pipe'      // windup: pours itself into the pipe at `from`. hit: gone. recover: bursts out of the pipe at `to`
  | 'drop'      // windup: climbs the wall at `from`, out of sight. hit: falls on `to`. recover: gathers itself
  | 'toss'      // tears a rat out of its own back and throws it at `to`
  | 'grab'      // one long tail shoots out to `to`. While `held` it reels the player in, and `recover` pulls it back
  | 'drag'      // drags itself to the middle, hurt
  | 'tear'      // over the grate. windup: grips it. hit: rips it up. recover
  | 'bite'      // lunges about 3 m ahead with every mouth
  | 'split'     // t from 0 to 1, whole to three or three to whole (see `joins`)
  | 'stream'    // windup: unravels. hit: runs from `from` to `to` as a line of rats. recover: piles up again
  | 'dive'      // under water, only the ripple shows. `move` in deep water has its back above it
  | 'smash'     // windup: comes up beside the slab at `to`. hit: comes down on it. Follow with `stunned`
  | 'reach'     // its body humps out of the water at x, z, tails arch over round the slab at `to` and slam down one after another
  | 'breach';   // windup: the water swells at `from`. hit: flies over to `to`. recover: under water again
export type RatKingPhase = 'windup' | 'hit' | 'recover';
export interface Spot { x: number; z: number }

export interface MassPose {
  x: number; z: number; heading: number;
  /** Metres a second over the ground. */
  speed: number;
  act: RatKingAct; phase: RatKingPhase; /** How much of the phase is over, 0 to 1. */ t: number;
  from?: Spot; to?: Spot;
  /** The spots the tails of `reach` slam on in turn, and which is next. */
  slams?: Spot[]; slam?: number;
  /** The grab: where the tip is, and whether it holds someone. */
  tail?: Spot & { held: boolean; /** 0 to 1, how badly it is shot. */ torn: number };
  /** Metres in the air, when the rules know it: falling from the ceiling, out of a pipe, over a slab. Without it the body follows `t`. */
  high?: number;
  /** Height of whatever it lies on, a broken slab for one. */
  ground?: number;
}
export interface RatKingPose {
  /** `enter` runs for RAT_SCENE.ends seconds, `dying` for RAT_DEATH.ends, and `dead` for good. */
  stage: 'enter' | 'fight' | 'dying' | 'dead'; /** Seconds since it began. */ age: number;
  /** One while it is whole, three while it is split. */
  masses: MassPose[];
  /** Coming together again while it still counts as three, 0 to 1. */
  joins: number;
  health: number; /** 0 to 1, just after it was hit. */ hurt: number;
  frozen: boolean; electric: boolean; burning: boolean;
  /** Height of the water. The dry floor is 0. */
  water: number;
  /** Where the rats of the entrance come from, and the middle of the floor grate. */
  pipe: Spot; grate: Spot;
  player: Spot;
  /** While it dies: `spin` is how strong the whirlpool is, 0 to 1. Then which way the water turns, how far it has turned with it, and how far it has gone down the hole. See src/data/ratwhirl.ts. */
  spin?: number;
  whirl?: { way: 1 | -1; turn: number; sink: number };
}

/** Metres. `radius` is what bullets and the player meet, `tall` the top of it. Rolling it is a ball of `ball`. */
export const RATKING_SIZE = {
  whole: { radius: RATKING.radius.whole, tall: 3.4, reared: 4.2, ball: 1.7, whip: RAT_ATTACKS.whip.reach.whole },
  part: { radius: RATKING.radius.mass, tall: 2.0, reared: 2.5, ball: 1.1, whip: RAT_ATTACKS.whip.reach.mass },
} as const;

/** Moments for effects, sounds and the camera. The body calls them, so that they fall on what is seen. */
export type RatKingMoment = 'patter' | 'squelch' | 'scream' | 'thud' | 'tear' | 'crack' | 'splash' | 'gore' | 'drop' | 'last';
export interface RatKingLook {
  readonly root: THREE.Object3D;
  on?: (what: RatKingMoment, x: number, y: number, z: number, strength: number) => void;
  /** Height of the floor under rats that run, slabs and all. Set it once. */
  floor: (x: number, z: number) => number;
  pose(dt: number, b: RatKingPose, time: number): void;
  /** Over the top of mass `i`, for its bars. */
  crown(i: number): THREE.Vector3;
  /** Where a thrown rat leaves it. */
  hand(): THREE.Vector3;
  /** A rat in the air on its way to the player, tumbling. Call for each one in every frame, after `pose`. */
  flying(id: number, x: number, y: number, z: number): void;
  /** Points on the grabbing tail, 0 at the body, 1 at the tip. */
  cable(k: number): THREE.Vector3;
  /** Bullet hole or spray: the place on the body nearest to a hit from `heading`. */
  struck(i: number, heading: number, force: number): THREE.Vector3;
  dispose?(): void;
}
