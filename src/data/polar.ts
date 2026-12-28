/** Snowflake, the dead polar bear of the zoo. All in metres, seconds and points of health. */
/**
 * `maul` is two swipes with a lunge. `club` swings the lion's body, `hurl` throws it, `fetch` picks it up again.
 * `breath` sweeps the arena, and only an iceberg keeps it off. `smash` breaks the iceberg the player hid behind.
 * `slide` goes across the ice on his belly. `stunned` lies there after a wall with his belly up, `tangled` hangs in the wreck of the bridge.
 * `dive` goes under and bursts up again where the player stops. `ram` breaks the bridge himself.
 * On broken ice: `hang` comes up at the edge of a slab and strikes over it, `burst` comes up through it, `board` leaps out onto one, `pounce` from there onto the player's.
 * `roar` starts his rage, and `slam` sends a ring of ice out over the slabs.
 */
export type BearAct = 'move' | 'maul' | 'club' | 'hurl' | 'fetch' | 'breath' | 'smash' | 'slide' | 'stunned' | 'tangled' | 'dive' | 'ram' | 'hang' | 'burst' | 'board' | 'pounce' | 'roar' | 'slam';
export type BearPhase = 'windup' | 'hit' | 'recover';

/** Seconds of each part of what he does. 0 is a part that goes on for as long as it takes. */
export const BEAR_ACTS: Record<Exclude<BearAct, 'move'>, Record<BearPhase, number>> = {
  maul: { windup: 0.62, hit: 0.72, recover: 0.5 },
  club: { windup: 0.8, hit: 0.95, recover: 0.6 },
  hurl: { windup: 0.85, hit: 0.18, recover: 0.6 },
  fetch: { windup: 0.4, hit: 0.2, recover: 0.4 },
  breath: { windup: 1.35, hit: 3, recover: 0.5 },
  smash: { windup: 0.55, hit: 0.5, recover: 0.7 },
  slide: { windup: 1, hit: 0, recover: 0.75 },
  stunned: { windup: 0.3, hit: 3, recover: 0.75 },
  tangled: { windup: 0.3, hit: 0, recover: 0 },
  /** `windup` goes in head first, `hit` glides below, `recover` is the leap out of the ice and the landing. */
  dive: { windup: 0.75, hit: 0, recover: 1.15 },
  ram: { windup: 0.7, hit: 0.4, recover: 0.4 },
  hang: { windup: 0.85, hit: 0.62, recover: 2.1 },
  burst: { windup: 1.15, hit: 0.5, recover: 2.3 },
  board: { windup: 0.5, hit: 0.7, recover: 0.4 },
  pounce: { windup: 0.7, hit: 0.62, recover: 0.75 },
  roar: { windup: 0.6, hit: 1.7, recover: 0.4 },
  slam: { windup: 0.95, hit: 0.2, recover: 0.95 },
};

export const BEAR = {
  health: 10200,
  /** Round his middle, for bullets and for the player, and metres from there to his jaws. */
  radius: 1.55, front: 3.1,
  walk: 3.4, run: 7.2, turn: 3.6, gains: 11, brakes: 16, /** Metres of ground in a full stride of all four feet. */ stride: 4.4,
  /** Metres a second under the ice, and in open water. */
  glides: 8.6, swims: 10,
  /** Shares of his health at which he breaks the bridge himself, and at which the last ice falls off him. He stops there until it has happened. */
  breaks: 0.56, rages: 0.28,
  /** From this share on a slide into the bridge brings it down. Before that it only cracks. */
  loose: 0.9,
  /** Seconds between two attacks: on solid ice, on slabs and in his rage. */
  pause: [[0.45, 0.95], [0.5, 1], [0.2, 0.55]] as const,
  /** How much faster everything goes in his rage. */
  rage: 1.22,
};

/** Plates of ice on him. Together they keep off up to `keeps` of every hit. Each has `health`, and fire counts `melts` times against them. */
export const PLATES = { many: 9, health: 330, keeps: 0.42, melts: 3 };
/** What he takes more: on his back after a wall, in the wreck, in his rage, and in his rage while he rears and shows his heart. */
export const OPEN = { stunned: 1.5, tangled: 1.35, rage: 1.15, heart: 1.75 };

export const BEAR_ATTACKS = {
  /** Two swipes, left and right. `lunge` metres forward over both. */
  maul: { damage: 24, reach: 4.3, arc: 80, lunge: 3.6, knock: 11, near: 5.2 },
  /** Out to one side and back again with three metres of dead lion. */
  club: { damage: 28, reach: 6.4, arc: 115, knock: 15, near: 7, wait: [3, 5] as const, first: 0 },
  hurl: { damage: 32, radius: 2, flight: 0.85, high: 2.6, leads: 0.45, knock: 13, wait: [9, 13] as const, first: 6 },
  /** Goes back for the lion after this many seconds. */
  fetch: { wait: [7, 11] as const, first: 7 },
  /** `sweep` degrees across the player, `arc` to each side of its middle. Points of ice for every `every` seconds in it. */
  breath: { ice: 4.8, damage: 2, every: 0.16, long: 34, sweep: 150, arc: 9.5, wait: [15, 20] as const, first: 10 },
  smash: { damage: 26, radius: 3, knock: 12 },
  /** It bends after the player until he is `locks` metres away. A dodge from within `late` metres sends him into whatever is behind. Otherwise he digs in his claws. */
  slide: { damage: 34, speed: 18, turns: 0.55, locks: 5, late: 7, wide: 1.5, knock: 17, brakes: 5, wait: [6, 9] as const, first: 3 },
  /** He bursts up once the player is slower than `still` metres a second, or after `most` seconds. The ice shows it `warns` seconds before. */
  dive: { damage: 36, radius: 2.5, knock: 14, least: 1.6, most: 4.6, still: 1.6, warns: 0.72, wait: [15, 21] as const, first: 12 },
  hang: { damage: 26, reach: 4.6, arc: 75, knock: 9 },
  burst: { damage: 24, wait: [8, 12] as const, first: 5 },
  pounce: { damage: 24, radius: 3, knock: 12 },
  slam: { damage: 16, speed: 10, thick: 0.6, rings: 2, again: 0.75, ice: 4, wait: [8, 11] as const, first: 2 },
};
/** Holes he leaves freeze over again: metres across from the middle, and seconds. */
export const HOLE = { radius: 1.9, freezes: 7 };
/** Slabs he leaves whole, at least, before his rage and in it. */
export const FLOES = [5, 3] as const;

/**
 * The opening, seconds from its start: the lion stalks in, roars and leaps, and a white paw comes up through the ice and takes him out of the air. The music is recorded to these.
 * The player can move from `free` on, and has to: he bursts up under them.
 */
export const BEAR_SCENE = { stalks: 0, roars: 2.2, leaps: 4, paw: 4.5, slams: 5.2, bites: 6, under: 7, quiet: 7.4, cracks: 10.2, free: 12, bursts: 13, ends: 14.2, /** Seconds from the gate shutting until it begins. */ waits: 0.6 };
/** Seconds from the bridge giving way: it lies on the ice, the whistle blows, the train is on the broken track, meets him, goes through the ice, and the floor is in slabs. */
export const BEAR_CRASH = { sags: 1.3, whistle: 0.9, comes: 3, meets: 4.3, cracks: 4.4, breaks: 5.7, ends: 7.6, /** Of his health. */ harms: 0.13, /** Whoever stands on the track. */ damage: 40, wide: 2 };
/** Seconds from his last health: he staggers to the glass, rears up, falls against it and lies still while it cracks. Then it bursts, and the flood takes the player along. */
export const BEAR_DEATH = { rears: 2.6, falls: 4.2, still: 6.4, bursts: 8.6, /** The water has the player. */ takes: 9.3, over: 12 };
