import type { Rect } from './level';

/** The Ringmaster of the amusement park and his elephant. All in metres, seconds and points of health. */
export type RingAct = 'move' | 'whip' | 'hoops' | 'hat' | 'climb' | 'cannon' | 'flight' | 'box' | 'call' | 'ride' | 'thrown' | 'stunned' | 'sooty';
export type ElephantAct = 'walk' | 'enter' | 'charge' | 'halt' | 'stomp' | 'spray' | 'stunned' | 'fall' | 'down';
export type RingPhase = 'windup' | 'hit' | 'recover';

/**
 * Seconds of each part of what he does. 0 is a part that goes on for as long as it takes.
 * `whip` cracks in a long line. `hoops` lights them and sends them rolling, and `hat` throws his hat, which leaves the second face bare until it is back.
 * `climb` is the leap into the cannon: `windup` crouches, `hit` flies, `recover` slides down the barrel. `cannon` turns the barrel after the player while the fuse burns.
 * `flight` is out of it and through the air, and `recover` is the crater he gets up from.
 * `box`: `windup` he steps into the middle one, `hit` they shuffle and wait, `recover` he steps out.
 * `call` whistles for the elephant and swings up on it, `ride` sits on it, `thrown` is off its back as it goes down.
 * `stunned` fell out of his box, `sooty` was blown out of the cannon backward.
 */
export const RING_ACTS: Record<Exclude<RingAct, 'move'>, Record<RingPhase, number>> = {
  whip: { windup: 0.72, hit: 0.14, recover: 0.42 },
  hoops: { windup: 0.95, hit: 0.3, recover: 0.4 },
  hat: { windup: 0.7, hit: 0, recover: 0.35 },
  climb: { windup: 0.35, hit: 0.75, recover: 0.45 },
  cannon: { windup: 2.6, hit: 0.12, recover: 0 },
  flight: { windup: 0, hit: 1.15, recover: 1.1 },
  box: { windup: 1.5, hit: 0, recover: 0.6 },
  call: { windup: 1.3, hit: 2.6, recover: 0.4 },
  ride: { windup: 0, hit: 0, recover: 0 },
  thrown: { windup: 0, hit: 0.9, recover: 1.5 },
  stunned: { windup: 0.15, hit: 3.6, recover: 0.6 },
  sooty: { windup: 0.7, hit: 3.8, recover: 0.6 },
};
/** The same for the elephant. `enter` is through the curtain, `halt` pulls up short of the curb, `fall` staggers to the side of the ring and drops. */
export const ELEPHANT_ACTS: Record<Exclude<ElephantAct, 'walk'>, Record<RingPhase, number>> = {
  enter: { windup: 0, hit: 2.6, recover: 1.2 },
  charge: { windup: 1.05, hit: 0, recover: 0 },
  halt: { windup: 0, hit: 0.7, recover: 0.5 },
  stomp: { windup: 0.9, hit: 0.18, recover: 0.7 },
  spray: { windup: 0.85, hit: 1.7, recover: 0.5 },
  stunned: { windup: 0.2, hit: 4.2, recover: 0.8 },
  fall: { windup: 1.8, hit: 0.7, recover: 0 },
  down: { windup: 0, hit: 0, recover: 0 },
};

export const RINGMASTER = {
  health: 10400,
  radius: 0.55,
  /** Ground covered in a full stride of both feet, at a walk and at a run. */
  stride: [2.4, 4] as const,
  walk: 3, run: 6.6, limp: 3.6, turn: 6.5, gains: 14, brakes: 22,
  /** Shares of his health at which the cannon and the boxes come on, and at which he calls the elephant. */
  cannon: 0.65, elephant: 0.3,
  /** Seconds between two attacks, at least and at most: the whip, the cannon, on the elephant, and limping on alone. */
  pause: [[0.4, 0.85], [0.35, 0.75], [0.8, 1.4], [0.15, 0.4]] as const,
  /** Metres he likes to keep. */
  keeps: 6,
};

export const RING_ATTACKS = {
  /** `wide` metres to each side of the line. It follows the player until `locks`, a share of the windup. `cracks` in a row in each of the four parts of the fight. */
  whip: { damage: 19, long: 11.5, wide: 0.55, knock: 11, locks: 0.62, again: 0.42, cracks: [1, 2, 1, 3] as const, wait: [0, 0.6] as const, first: 0 },
  /**
   * Hoops as high as `radius` allows, rolling on their rims. The rim burns, and a roll goes through the middle.
   * They come off the curb once, back at the player. `fan` degrees between two of them.
   */
  hoops: { damage: 12, fire: 9, count: [3, 4, 0, 5] as const, radius: 1.35, thick: 0.28, speed: 7.2, fan: 21, bounces: 1, wait: [7, 10] as const, first: 3 },
  /** Out past the player in a bow, `hangs` there and sweeps back to wherever he is. */
  hat: { damage: 17, radius: 0.75, speed: 12.5, back: 14, past: 2.5, far: 13, bow: 2.6, hangs: 0.45, knock: 8, wait: [7.5, 11] as const, first: 5, /** What he takes more while the small face is bare. */ takes: 1.3 },
  /** `locks` seconds before he lands the shadow stands still. */
  cannon: { damage: 36, radius: 3.1, knock: 15, locks: 0.5, high: 8.5, /** Health of the cannon while he is in it. */ health: 170, /** What the backfire does to him. */ backfire: 480, wait: [11, 15] as const, first: 1 },
  /** `swaps` of the boxes, each `swap` seconds. Then they stand for `stands` seconds until he comes out by himself. */
  box: { swaps: 5, swap: 0.55, stands: 4.5, health: 110, found: 330, wait: [17, 23] as const, first: 9 },
  /** What comes out of a wrong box: rockets that land round the player one after the other. */
  fireworks: { rockets: 5, every: 0.16, flight: 0.95, radius: 1.5, spread: 3.2, damage: 9, fire: 7, /** Round the box itself. */ near: 2.4 },
};
/** What a boss takes more while he lies there. */
export const DAZED = 1.4;

export const ELEPHANT = {
  health: 4600,
  /** Half as wide as it is, and metres from its middle to its forehead. */
  radius: 1.5, front: 2.7,
  walk: 2.3, turn: 1.5, stride: 4.6,
  /** Metres its rider sits above the ground. */
  saddle: 3.7,
  charge: { damage: 40, speed: 13, gains: 17, turns: 0.32, wide: 1.45, knock: 18, locks: 0.7, wait: [3.6, 5.6] as const, first: 1 },
  /** Rings that run out over the ground, `again` seconds apart. A roll goes over one. */
  stomp: { damage: 21, rings: 2, again: 0.62, speed: 9.5, thick: 0.5, knock: 9, near: 3, wait: [7, 10] as const, first: 4 },
  /** A jet from its trunk that sweeps `sweep` degrees across the player. */
  spray: { damage: 2.5, acid: 4, every: 0.16, long: 11, arc: 9, sweep: 78, wait: [7, 11] as const, first: 6.5 },
  /** Of its health, for running into a tent pole. */
  pole: 0.2,
};

/** A pole falls and pulls down the canvas over that side of the ring. It lies there and burns to the end. */
export const CANVAS = { radius: 4.7, out: 2.3, falls: 1.35, damage: 24, fire: 4, burns: 1.5, every: 0.25 };

/**
 * The opening, seconds from its start: a spotlight finds his back in the dark, he turns, bows deep, and his hat lifts on a second face that whispers his line before he says it.
 * Then all lights come on and the stands go wild. The player stands still until `whole`, and can skip to there.
 */
export const RING_SCENE = { spot: 0.9, turns: 2.3, bows: 3.5, hat: 4.8, whispers: 5.3, speaks: 6.9, lights: 9.3, whole: 10.4, ends: 10.6, /** Seconds from the way in shutting until it begins. */ waits: 1 };
/**
 * Seconds from the moment his health is gone: he staggers, limps to the main pole, turns to the camera and takes off his hat while the crowd falls silent.
 * From `ends` the cards of a level up may come, and at `leaves` the level is beaten and the film takes over with his bow, see escape.ts.
 */
export const RING_DEATH = { staggers: 0, limps: 1.1, stands: 3.4, hat: 4.2, hush: 4.6, ends: 5.6, leaves: 9.6 };

/** Where everything in the big top stands, in metres from the middle of the ring: +x right, +z toward the camera. */
export const BIGTOP = {
  /** Inside of the curb round the ring, and how high and thick that is. */
  radius: 14, curb: [0.5, 0.6] as const,
  /** Half the width of the way in, on the camera's side, and of the curtain opposite. */
  way: 2.6, curtain: 3.2,
  start: { x: 0, z: 10.5 },
  /** Stands in the middle and never falls in the fight. He takes his last bow at `bow`. */
  main: { x: 0, z: 0, r: 0.38 }, bow: { x: 0, z: 1.7 },
  /** These can be run down. */
  poles: [{ x: -7.3, z: -6.3 }, { x: 7.3, z: -6.3 }, { x: -7.3, z: 6.3 }, { x: 7.3, z: 6.3 }], pole: 0.26,
  /** On its carriage at the side of the ring, clear of all burning canvas. `size` is long, high and wide, `pivot` the height the barrel turns about, `muzzle` how far its mouth is from there. */
  cannon: { x: -11.6, z: 0, size: [3.6, 1.7, 1.7] as const, pivot: 1.25, muzzle: 2.2 },
  /** Trapdoors his boxes come up from. They sink again after the trick. */
  boxes: [{ x: -5.2, z: 3.4 }, { x: 0, z: 4.8 }, { x: 5.2, z: 3.4 }], box: [1.6, 2.7, 1.6] as const,
  /** Where he waits with his back to the way in. */
  stage: { x: 0, z: 3.2 },
  /** The seats, from the first row to the last, and how high that is. */
  stands: { from: 16, to: 25, high: 5 },
} as const;

/** A big top somewhere on a map. */
export interface BigTop {
  name: string;
  /** Middle of the ring on the ground. */
  x: number; z: number;
  /** A box round the ring. */
  lot: Rect;
  /** Where a player who starts at the boss stands. */
  start: { x: number; z: number };
}
export function bigTop(name: string, x: number, z: number): BigTop {
  const { radius: r, start } = BIGTOP;
  return { name, x, z, lot: { x0: x - r, z0: z - r, x1: x + r, z1: z + r }, start: { x: x + start.x, z: z + start.z } };
}
