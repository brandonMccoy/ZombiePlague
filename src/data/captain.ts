/** The Captain, boss of the shipping docks. All in metres, seconds and points of health. */
/**
 * `swing` takes the anchor round on its chain, `slam` brings it down and it sticks. `pull` throws it out and drags back whatever it hooks.
 * `throw` lifts a container and throws it. `topple` pulls one down off a stack, and `crane` swings the one that hangs from the crane.
 * `haul` drags the boat up onto the pier, once. `drag` is a run with the anchor scraping along behind, which sets fire to whatever fuel it crosses. `stunned` follows if it ends in the wreck.
 * `plunge` goes over the side, and from there: `punch` drives the anchor up through the deck, `hang` comes up at an edge and strikes over it, `tear` pulls a whole piece down.
 * `board` climbs back up, `horn` blows out the floodlights and brings the fog, `loom` goes out of sight in it, and `rush` comes out of it.
 */
export type CaptainAct = 'move' | 'swing' | 'slam' | 'pull' | 'throw' | 'topple' | 'crane' | 'haul' | 'drag' | 'stunned' | 'plunge' | 'punch' | 'hang' | 'tear' | 'board' | 'horn' | 'loom' | 'rush';
export type CaptainPhase = 'windup' | 'hit' | 'recover';

/** Seconds of each part of what he does. 0 is a part that goes on for as long as it takes. */
export const CAPTAIN_ACTS: Record<Exclude<CaptainAct, 'move'>, Record<CaptainPhase, number>> = {
  swing: { windup: 0.78, hit: 0.62, recover: 0.6 },
  slam: { windup: 0.95, hit: 0.16, recover: 2.5 },
  pull: { windup: 0.8, hit: 0, recover: 0.5 },
  throw: { windup: 1.1, hit: 0.2, recover: 0.7 },
  topple: { windup: 1.05, hit: 0.5, recover: 0.5 },
  crane: { windup: 1.1, hit: 2.9, recover: 0.5 },
  haul: { windup: 1.2, hit: 6, recover: 1 },
  drag: { windup: 0.85, hit: 0, recover: 0.9 },
  stunned: { windup: 0.25, hit: 3.2, recover: 0.8 },
  plunge: { windup: 0.7, hit: 0.7, recover: 0 },
  punch: { windup: 0, hit: 0.5, recover: 0.35 },
  hang: { windup: 0.85, hit: 0.65, recover: 2.7 },
  tear: { windup: 2, hit: 0.3, recover: 0.2 },
  board: { windup: 0.8, hit: 0.9, recover: 0.5 },
  horn: { windup: 1, hit: 2.6, recover: 0.4 },
  loom: { windup: 0.4, hit: 2.4, recover: 0.1 },
  rush: { windup: 0.8, hit: 0, recover: 0.8 },
};

export const CAPTAIN = {
  health: 11600,
  radius: 1.25, /** He is this tall. */ tall: 4.4,
  walk: 2.9, run: 5.6, turn: 3.4, gains: 9, brakes: 15, /** Metres of ground in two steps. */ stride: 4.1,
  /** Metres a second under the pier. */
  swims: 8.8,
  /** Shares of his health at which the next part begins. He stops there until it has. */
  parts: [0.7, 0.46, 0.23, 0],
  /** Seconds between two attacks, in each part. */
  pause: [[0.55, 1.1], [0.45, 0.95], [0.45, 0.9], [0.2, 0.55]] as const,
  /** How much faster everything goes without the nets. */
  rage: 1.24,
};

/** Clumps of barnacles on him. Together they keep off up to `keeps` of every hit, each has `health`, and the rest goes with the nets. */
export const SHELLS = { many: 8, health: 360, keeps: 0.36 };
/** What he takes more: with his anchor stuck, after he ran into the wreck, hanging on an edge, and without his nets. */
export const BARE = { stuck: 1.45, stunned: 1.6, hang: 1.25, rage: 1.15 };

export const CAPTAIN_ATTACKS = {
  /** Half of `arc` degrees to each side. */
  swing: { damage: 27, reach: 6.2, arc: 105, knock: 14, near: 5.8 },
  /** Comes down `out` metres ahead of him. */
  slam: { damage: 36, radius: 2.3, out: 4.4, knock: 13, near: 6.6, wait: [5, 8] as const, first: 3 },
  /** Hooks whoever is within `wide` metres of its way. `reels` metres a second back to him, until they are `ends` metres away. */
  pull: { damage: 9, speed: 32, long: 17, wide: 0.75, reels: 13, ends: 3.1, least: 6, wait: [8, 12] as const, first: 6 },
  /** He goes for a container at most `reach` metres away. */
  throw: { damage: 34, radius: 2.4, flight: 0.9, high: 3.4, leads: 0.4, knock: 14, reach: 15, wait: [9, 13] as const, first: 8 },
  topple: { damage: 34, seconds: 0.85, knock: 11, near: 11, wait: [7, 10] as const, first: 1.5 },
  /** It crosses the pier twice. */
  crane: { damage: 30, wide: 1.9, swing: 15, knock: 16, wait: [15, 20] as const, first: 11 },
  drag: { damage: 26, speed: 11.5, long: 15, wide: 1.4, turns: 0.5, knock: 13, wait: [7, 10] as const, first: 1.5 },
  /** Boards shake for `warns` seconds. `many` blows, one after the other. */
  punch: { damage: 28, radius: 1.75, warns: 0.82, many: [3, 4] as const, stays: 2, knock: 9 },
  hang: { damage: 25, reach: 5, arc: 80, knock: 9 },
  rush: { damage: 30, speed: 14, long: 17, wide: 1.5, knock: 14, wait: [7, 10] as const, first: 7 },
};
/** Boards that are gone where the anchor came up. */
export const GAP = 0.9;
/** Fire he leaves, and pools of fuel by the wreck. Points of fire every `every` seconds in it. */
export const BLAZE = { radius: 1, apart: 1.25, lasts: 7.5, pool: 2.1, burns: 11, fire: 5, damage: 3, every: 0.35 };
/** Spots on the pier the boat's fuel runs to. */
export const FUEL: readonly { x: number; z: number }[] = [{ x: -13, z: 5.7 }, { x: -24, z: -5.8 }, { x: -31.5, z: 5.6 }, { x: -11.5, z: -5.6 }];
/** Pieces of the deck he leaves whole, at least, until he climbs back up. */
export const LEAST = 4;

/** The boat: how long and wide it is, and its way: seconds, x, z, heading in degrees, height, roll and how far its bow is up. The first is where the ship battle ends. */
export const BOAT = { half: 11, wide: 3.3 };
type Leg = readonly [t: number, x: number, z: number, heading: number, y: number, roll: number, pitch: number];
/** Up the ramp it goes as he waits, in seconds of the opening. */
export const RAMMING: readonly Leg[] = [[0, -25, -13.5, 90, 0, 0, 0], [1.25, -14.5, -13.5, 90, 0.1, 0, 0.02], [1.6, -11.6, -13.5, 90, 0.9, 0.05, 0.12], [2.1, -10.8, -13.5, 91, 0.8, 0.1, 0.1]];
/** Dragged over the pier, in seconds of `haul`. */
export const HAULING: readonly Leg[] = [[0, -10.8, -13.5, 91, 0.8, 0.1, 0.1], [1, -7.5, -13.2, 95, 1.5, 0.14, 0.12], [2.1, 0, -10.6, 138, 2.6, 0.2, 0.05], [3.2, 0.4, -3.4, 196, 2.5, 0.05, 0.06], [4.4, -9, -0.4, 246, 2.5, -0.1, 0.03], [6, -22, 0.3, 267, 2.35, -0.3, 0]];
/** Down through the deck and out with the river, in seconds from there. It ends beside the last piece. */
export const SINKING: readonly Leg[] = [[0, -22, 0.3, 267, 2.35, -0.3, 0], [0.9, -22.4, 0.2, 268, -1.4, -0.35, -0.12], [2.2, -23, 0.1, 269, -2.3, -0.42, 0.1], [14, -29, 0, 270, -2.6, -0.45, 0.16], [40, -36, 0, 270, -2.9, -0.5, 0.2]];
/** Where the boat is on such a way. */
export function sail(way: readonly Leg[], t: number): { x: number; z: number; heading: number; y: number; roll: number; pitch: number } {
  let i = 0;
  while (i < way.length - 2 && t > way[i + 1][0]) i++;
  const a = way[i], b = way[i + 1], k = Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0]))), [x, z, heading, y, roll, pitch] = [1, 2, 3, 4, 5, 6].map((n) => a[n] + (b[n] - a[n]) * k);
  return { x, z, heading: (heading * Math.PI) / 180, y, roll, pitch };
}

/**
 * The opening, seconds from the handover: the boat rams the ramp, the player is thrown onto the pier, the orca comes after them out of the river,
 * an anchor flies in and kills it, the chain goes tight, he hauls himself up on it, pulls it out, and brings two containers down across the way to the shore.
 * The music is recorded to these.
 */
export const CAPTAIN_SCENE = { rams: 1.25, thrown: 1.45, lands: 2.3, lunges: 3.5, anchor: 4.3, still: 5.4, tight: 6, hand: 6.8, stands: 8.6, frees: 9.6, shuts: 10.4, roars: 11.4, free: 12.5, ends: 12.7 };
/** Where he hangs on the tipped piece at the end: his chest above the river, his legs in it. */
export const CAPTAIN_EDGE = { x: -57.2, z: 1.5 };
/** Seconds from his last health: he staggers, the last piece tips, he slides to its edge and holds on, three orcas take a piece of him each, the fourth takes the rest. Then the crane gives way. */
export const CAPTAIN_DEATH = { tips: 1.5, slides: 2.3, holds: 4, first: 5.1, second: 6.1, third: 7, takes: 8.1, quiet: 9.2, groans: 10, falls: 10.7, lands: 12, free: 12.8, /** How far the last piece tips, in radians, and how far it stays tipped. */ steep: 0.27, after: 0.035 };
