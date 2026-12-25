import type { Elemental } from './elements';

/** The three-headed alligator of the bridge. All in metres, seconds and points of health. It always looks toward +x, right on screen. */
export type HeadId = 'top' | 'middle' | 'bottom';
/** As they are seen on screen. Each keeps to the lane of the bridge in front of it, in the order of LANES in bridge.ts. */
export const HEADS: readonly HeadId[] = ['top', 'middle', 'bottom'];
export type HeadAct = 'rest' | 'strike' | 'chomp' | 'flip' | 'vomit';
export type HeadPhase = 'windup' | 'hit' | 'recover';

/** Seconds of each part of what a head can do. */
export const ACTS: Record<Exclude<HeadAct, 'rest'>, Record<HeadPhase, number>> = {
  strike: { windup: 0.9, hit: 0.18, recover: 0.9 },
  chomp: { windup: 0.5, hit: 0.12, recover: 0.6 },
  flip: { windup: 0.85, hit: 0.35, recover: 0.6 },
  vomit: { windup: 1.1, hit: 0.9, recover: 0.7 },
};

export const BOSS = {
  /** Ahead of its front feet: the middle of a head at rest, the tip of its snout, and where its chest begins. */
  head: 7.2, snout: 9.5, chest: 2.2,
  /** How far its body goes back. */
  tail: 20,
  /** Ground it covers in one full stride, both feet. */
  stride: 6.8,
  /** Seconds a head goes on reeling after another was blown off, and for how long none of them starts an attack. */
  reels: 1.5, stunned: 2.4,
  /** Each lost head makes the others and the legs this much faster. */
  rage: 0.16,
  /** How many times the damage of explosives and of burning ground counts on a head, which has the health of thirty zombies. Ailments build up as usual. */
  blasts: 3.5,
};

/** How it walks. `gap` is measured from its front feet to the player. */
export const GAIT = {
  /** Metres a second: as it comes, right behind the player, in reach of them, and catching up. */
  enter: 9, near: 0.6, stalk: 1.7, follow: 3.5,
  /** Closer than `close` it hardly moves, farther than `far` it hurries. */
  close: 10, far: 16.5,
  /** Farther than `from` for `patience` seconds it roars for `windup` seconds and charges, until `until`. */
  charge: { from: 21.5, patience: 0.6, windup: 0.75, speed: 12.5, until: 11.5, longest: 3.5, wait: 5 },
  /** Speed gained or lost each second. */
  gains: 9, brakes: 16,
};

export const ATTACKS = {
  /** Seconds between two attacks, at least and at most. Every lost head shortens them, see BOSS.rage. */
  pause: [1.1, 2.1] as const,
  /** Every living head strikes down its own third of the bridge, one after another. `reach` is how far the snout gets from the front feet. */
  strike: { damage: 28, reach: 16.5, least: 11.5, after: 0.85, /** Share of the windup after which it cannot change its aim. */ locks: 0.72 },
  /** Bites at whoever stands right in front of a head. */
  chomp: { damage: 22, notices: 1.9, reach: 2.5, bites: 1.2, wait: 1.4 },
  /** A pool of acid. It flies `flight` seconds to between `near` and `far` ahead of the mouth. */
  acid: { damage: 8, elemental: { acid: 8 } as Elemental, radius: 4.1, /** Share of the pool in which the gush itself hits. */ core: 0.5, /** Share of the windup after which it cannot change its aim. */ locks: 0.8, near: 2, far: 11.5, flight: 0.5, /** Seconds it takes to spread. */ spread: 0.7, lasts: 5, wait: 7 },
  /** A car thrown down its lane. */
  car: { damage: 30, speed: 17.5, up: 5.2, gravity: 15, bounce: 0.62, /** Metres past the view at which it is gone. */ gone: 36 },
  /** Run over by the charge, and trodden on. */
  ram: { damage: 28 }, trample: { damage: 24, wait: 1.2 },
};

/** Seconds after the last head is gone at which its body hits the bridge, and at which it lies still. */
export const DEATH = { falls: 3.2, still: 5.4 };

/** What stands on the bridge. Chances are for each section. */
export const LITTER = {
  /** How many cars a section holds, picked at random. */
  cars: [1, 2, 2, 3] as const,
  /** Two cars closer than this along the bridge never fill all three lanes together. */
  pass: 8.5,
  destructibles: [0, 1, 1, 2] as const,
  pickup: 0.85,
};
/** Metres of bridge kept standing ahead of the player and behind the boss, both out of sight. */
export const SPAN = { ahead: 52, behind: 40, /** How far ahead anything could be in the picture. */ seen: 26 };
/** The boss comes once the player is this far onto the bridge. Zombies still about hold it up, but only until `latest`. */
export const ENTRANCE = { from: 30, latest: 58, /** Where it starts behind the player. */ behind: 48, /** Where a player who starts at the boss stands. */ start: 5 };
