/** What the animals of the zoo do, and how hard they hit. Metres, seconds, radians a second. See src/sim/zoobeasts.ts. */

/** He can be driven off, and never killed. Each time he comes he takes so much before he has enough. */
export const LION = {
  /** Damage he takes at the enclosure, in the plains and in the aviary before he turns away. */
  takes: [240, 420, 520],
  gallop: 8.4, prowls: 2.6, stalks: 1.5, turn: 3.4, roars: 1.6,
  /** Metres at which he circles somebody, from which he springs, and how far off somebody has to be for him to run. */
  circles: 6.2, springs: 6, runs: 9,
  leap: { windup: 0.7, seconds: 0.5, speed: 13.5, damage: 26, knock: 9 },
  /** A blow with a paw for whoever comes too near. */
  paw: { reach: 1.1, windup: 0.42, damage: 17, knock: 7 },
  /** Between two attacks, least and most. */
  wait: [1.1, 2.1], recover: 0.9, flees: 10, xp: 90,
} as const;

/** They stay out of reach and laugh until enough of them are there, or until they have waited long enough. */
export const HYENA = {
  ring: 7.2, together: 3, /** Metres in which others count. */ near: 14, patience: 5, trot: 4.6, turn: 6, leap: { seconds: 0.4, speed: 11.5 }, /** How many jump at the same moment, and seconds until the next do. */ atOnce: 2, apart: 1.1, laughs: 3.4,
} as const;

/** They sit up on something until somebody passes below, and throw what they find. */
export const CHIMP = { drops: 0.55, sees: 7.5, high: 3.2, lands: { radius: 1.15, damage: 12 }, throws: { from: 5, to: 12, windup: 0.6, speed: 12, damage: 8, wait: 4 }, recover: 0.6 } as const;

/** Runs straight, and through whatever cannot stop him. */
export const RHINO = { from: 4.5, to: 17, stalk: 1.7, windup: 1, speed: 9.4, turn: 0.42, past: 6, damage: 34, knock: 17, tramples: 220, recover: 1.1, stunned: 2.2, wait: 1.8, /** How much more he takes while he is stunned. */ dazed: 1.6 } as const;

/** Its hold is short, and shaking the left stick makes it shorter. Nothing else can hurt the player meanwhile. */
export const PYTHON = { strikes: 0.25, reach: 2.3, speed: 9.5, holds: 1.7, /** Damage every so many seconds. */ squeeze: 4, every: 0.4, /** What one change of direction of the stick is worth, of 1. */ shake: 0.24, safe: 1.1, /** Sees no farther than this until something comes past. */ hides: 5.2 } as const;

/** Circles overhead, and dives at the spot its shadow shows. */
export const VULTURE = { high: 5.2, ring: 5.6, spin: 1.05, windup: 0.6, dive: 0.7, radius: 0.85, damage: 13, sits: 1, rises: 0.8, wait: [2.2, 4.4] } as const;

/** Waddles, then throws itself on its belly. */
export const PENGUIN = { from: 1.2, to: 6.5, windup: 0.35, slides: 7, seconds: 1.05, damage: 6, knock: 5, recover: 0.6, wait: 1.6 } as const;

/** An animal that somebody let out goes for the nearest of all, and bites another one this often for this much. */
export const FERAL = { sees: 16, every: 0.55, bites: 34, back: 9 } as const;
