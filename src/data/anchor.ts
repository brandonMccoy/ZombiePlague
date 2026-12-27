import type { Rect } from './level';

/** The news anchor who will not go off the air, boss of the city center. All in metres, seconds and points of health. */
export type AnchorAct = 'move' | 'swing' | 'slam' | 'scream' | 'desk' | 'smash' | 'forecast' | 'van' | 'break' | 'leap' | 'perch' | 'drop' | 'stunned' | 'shocked' | 'dark';
export type AnchorPhase = 'windup' | 'hit' | 'recover';

/**
 * Seconds of each part of what he does. 0 is a part that goes on for as long as it takes.
 * `swing` whirls a microphone on its cable round him and always ends in a `slam` where the player is. `scream` is a cone of sound.
 * `desk` drags the news desk to him by a cable and hurls it, `smash` breaks the one that lies there. `forecast` presents the weather. `van` pulls one across the plaza.
 * `break` is in the studio: `windup` the leap in, `hit` in front of the mirror, `recover` the leap back out. `leap` goes up a light tower, `perch` waits there and `drop` comes down.
 * `stunned` is under a fallen tower, `shocked` on a live wire. `dark` starts the last part of the fight: he screams at the lights until they go.
 */
export const ANCHOR_ACTS: Record<Exclude<AnchorAct, 'move'>, Record<AnchorPhase, number>> = {
  swing: { windup: 0.65, hit: 1.8, recover: 0 },
  slam: { windup: 0.56, hit: 0.16, recover: 0.65 },
  scream: { windup: 0.8, hit: 1.15, recover: 0.45 },
  desk: { windup: 0.95, hit: 0.22, recover: 0.4 },
  smash: { windup: 0.55, hit: 0.2, recover: 0.45 },
  forecast: { windup: 0.4, hit: 1.5, recover: 0.3 },
  van: { windup: 1.25, hit: 0, recover: 0.5 },
  break: { windup: 0.9, hit: 9, recover: 0.9 },
  leap: { windup: 0.35, hit: 0.7, recover: 0 },
  perch: { windup: 0, hit: 1.3, recover: 0 },
  drop: { windup: 0.35, hit: 0.55, recover: 0.8 },
  stunned: { windup: 0.15, hit: 3.6, recover: 0.6 },
  shocked: { windup: 0, hit: 1.3, recover: 0.3 },
  dark: { windup: 0.9, hit: 1.6, recover: 0.4 },
};

export const ANCHOR = {
  health: 9400,
  radius: 0.55,
  /** Ground covered in a full stride of both feet, at a walk and at a run. */
  stride: [2, 3.4] as const,
  walk: 3.2, run: 6.4, turn: 6.5, gains: 14, brakes: 22,
  /** Shares of his health at which the weather comes on, and at which the lights go out. */
  weather: 0.65, dark: 0.3,
  /** Shares at which he goes off for a commercial, one for each part of the fight. */
  breaks: [0.83, 0.48, 0.15] as const,
  /** Seconds between two attacks, at least and at most: news, weather, darkness. */
  pause: [[0.35, 0.8], [0.25, 0.65], [0.25, 0.55]] as const,
  /** Metres he likes to keep. */
  keeps: 4.6,
};

export const ANCHOR_ATTACKS = {
  /** `turns` times round in its `hit`, the cable going out from `reach[0]` to `reach[1]` metres. It is at chest height, so a roll goes under it. */
  swing: { damage: 16, reach: [3, 7] as const, turns: 2.5, knock: 10, near: 7.5, walks: 1.6, wait: [3, 5.5] as const, first: 0.8 },
  /** Follows the player until `locks`, a share of the windup. */
  slam: { damage: 17, far: 9.5, radius: 2.3, knock: 12, locks: 0.55 },
  /** `arc` degrees to each side. It pushes at `push` metres a second squared. Behind a desk or a van nobody hears it. */
  scream: { damage: 3, every: 0.2, long: 15, arc: 24, push: 60, turns: 0.3, /** He keeps turning with the player until this share of the windup. */ locks: 0.55, wait: [6, 9] as const, first: 3 },
  /** Lies there as cover for `stays` seconds at most, and half as wide as it is long. */
  desk: { damage: 34, flight: 0.7, high: 2.4, leads: 0.4, radius: 1.9, knock: 14, wait: [9, 13] as const, first: 5.5 },
  smash: { damage: 24, reach: 3.4, knock: 11, patience: 3.5, stays: 16 },
  /** `wide` metres to each side of its way. */
  van: { damage: 38, speed: 19, wide: 1.5, knock: 17, wait: [12, 17] as const, first: 6 },
  drop: { damage: 32, radius: 2.9, knock: 13, locks: 0.45, wait: [4.5, 7] as const, first: 0.5 },
};

export type Weather = 'lightning' | 'hail' | 'fire';
/**
 * The plaza on the weather map: `across` by `deep` squares, of which `share` are hit. A square next to the player always stays clear.
 * They show for `warns` seconds. Lightning strikes a second time in the squares it left out, `again` seconds after the first. Hail and fire last.
 */
export const WEATHER = {
  across: 6, deep: 3, share: 0.5, warns: 2.2, wait: [10, 14] as const, first: 0.6,
  lightning: { damage: 10, electric: 10, again: 1.5 },
  hail: { lasts: 2.6, every: 0.32, damage: 3, ice: 3 },
  fire: { lasts: 3.2, every: 0.25, fire: 3 },
};

/** A camera crane keeps this spot on the plaza. In it he plays to the audience. */
export const SPOTLIGHT = { radius: 3.4, speed: 2.4, /** What it multiplies his pace by, and the damage he takes. */ pace: 1.35, takes: 0.55, health: 260, /** Seconds until a camera that was shot is back. */ mends: 14, /** Metres from the player within which he goes to stand in it. */ draws: 14 };
/** The lights over his mirror. He gets `heals` of his full health over the whole break, and only for as long as one still burns. */
export const COMMERCIAL = { heals: 0.08, lights: 4, health: 150 };
/** A light tower falls to where he was as it was shot, over `falls` seconds. */
export const TOWER = { health: 330, long: 8.5, falls: 0.9, wide: 1.7, damage: 520, player: 24, /** What a stunned boss takes more. */ takes: 1.4 };
/** Torn cables on the ground in the dark. They are live for `on` seconds, and dead for `off`. */
export const WIRES = { long: 4.6, wide: 0.5, on: 4.5, off: 2.2, sparks: 0.7, electric: 6, every: 0.45, boss: 240, /** Seconds before the same one can shock him again. */ rests: 7 };

/**
 * The opening, seconds from its start: he reads the news in the studio window, stops, turns his head to the player, gets up on his desk, jumps through the glass,
 * lands, straightens himself while the cables come out of his back, his jaw splits, and he screams. The player stands still until `whole`, and can skip to there.
 */
export const ANCHOR_SCENE = { stops: 2, looks: 2.7, stands: 3.7, leaps: 4.9, glass: 5.15, lands: 5.75, cables: 6.6, jaw: 7.9, scream: 8.4, whole: 9.8, ends: 10, /** Seconds from the way in shutting until it begins. */ waits: 0.8 };
/**
 * Seconds from the moment his health is gone: he staggers, the lights and the spotlight come back on him, he stands up straight, straightens his tie, tries to sign off,
 * and his head bursts in the middle of it. The screen changes at `card`. His body sways, falls and stays.
 */
export const ANCHOR_DEATH = { staggers: 0, stands: 1.4, tie: 2.1, speaks: 3.4, bursts: 5.6, card: 6.1, falls: 6.9, down: 7.7, /** The cards of a level up may come. */ ends: 8.6, gate: 9, /** The gate stands open. */ open: 10.6 };

/** Where everything on the plaza stands, in metres from the middle of the studio window on the ground: +x right, +z toward the camera. */
export const PLAZA = {
  lot: { x0: -18, z0: 0, x1: 22, z1: 22 } as Rect,
  /** The way in, in the south edge. It shuts behind the player. */
  way: { z: 22, x0: -6, x1: 6 },
  /** The back gate, in the north edge. */
  exit: { z: 0, x0: 13.5, x1: 20.5 },
  start: { x: 0, z: 19.4 },
  /** The opening in the studio's front: bodies stay out, bullets go in. Heights of its sill, its top, and the floor behind it. */
  window: { x0: -5, x1: 5, sill: 0.5, top: 3.8, floor: 0.5, deep: 5 },
  /** Middle, size, and how far its top leans out. It is over the window. */
  screen: { x: 0, y: 6.7, w: 12, h: 5.4, leans: 0.6 },
  /** A strip of text under the screen. */
  strip: { y: 3.95, h: 0.45, w: 12 },
  /** His desk while it is in the studio, where he sits, and its size: long, high, deep. */
  desk: { x: 0, z: -1.2, seat: -2, size: [2.6, 1.05, 1] as const },
  /** Where he does his hair, and the lights over the mirror. */
  mirror: { x: 0, z: -1.6 }, lights: [-3.9, -1.5, 1.5, 3.9].map((x) => ({ x, z: -0.7 })),
  towers: [{ x: -13.5, z: 4.5 }, { x: 11, z: 5 }, { x: -13.5, z: 16.5 }, { x: 17, z: 16.5 }],
  crane: { x: -8.5, z: 1.8 },
  /** Middles, and the turn about y in degrees: 0 lies along x. Size: long, high, wide. */
  vans: [{ x: -12, z: 20.2, turn: 0 }, { x: 12, z: 20.2, turn: 0 }, { x: 20.2, z: 10.5, turn: 90 }], van: [5.4, 2.6, 2.1] as const,
  /** Where torn cables hang out of the ground. */
  wires: [{ x: -8, z: 10 }, { x: 5.5, z: 8.5 }, { x: 3, z: 17 }, { x: 14, z: 11.5 }],
} as const;

/** The plaza in front of the network, somewhere on a map. */
export interface Plaza {
  name: string;
  /** Middle of the studio window on the ground. */
  x: number; z: number;
  lot: Rect;
  way: { z: number; x0: number; x1: number }; exit: { z: number; x0: number; x1: number };
  /** Whoever gets here once the gate is open has beaten the level. */
  leave: Rect;
  /** Where a player who starts at the boss stands. */
  start: { x: number; z: number };
}
/** `walk` is how many metres past the gate the level ends. */
export function plaza(name: string, x: number, z: number, walk = 12): Plaza {
  const { lot, way, exit, start } = PLAZA;
  return {
    name, x, z,
    lot: { x0: x + lot.x0, z0: z + lot.z0, x1: x + lot.x1, z1: z + lot.z1 },
    way: { z: z + way.z, x0: x + way.x0, x1: x + way.x1 }, exit: { z: z + exit.z, x0: x + exit.x0, x1: x + exit.x1 },
    leave: { x0: x + exit.x0 - 1, x1: x + exit.x1 + 1, z0: z - walk - 8, z1: z - walk },
    start: { x: x + start.x, z: z + start.z },
  };
}
