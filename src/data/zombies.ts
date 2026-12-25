import type { Affinity, Elemental } from './elements';
import { XP } from './upgrades';

export type ZombieId = 'walker' | 'runner' | 'brute' | 'bloater' | 'matron' | 'crawler' | 'dog';

/** What comes out of a zombie that goes off, by itself or shot dead. */
export interface Burst {
  /** Metres the blast reaches. It hurts zombies as well. */
  radius: number;
  zombieDamage: number;
  /** Added on top of `zombieDamage`. */
  zombieElemental?: Elemental;
  knockback: number;
  /** Leaves a puddle that hurts. */
  acid?: boolean;
  /** Zombies thrown out of it, and how many. */
  brood?: { kind: ZombieId; count: number };
}

export interface ZombieDef {
  name: string;
  health: number;
  speed: number;
  radius: number;
  damage: number;
  /** Elemental damage its blow or burst does to the player on top of `damage`. */
  elemental?: Elemental;
  /** Which elements hurt it more or less than usual. */
  affinity?: Affinity;
  /** Elemental damage it takes, after `affinity`, before that element's ailment sets in. */
  tolerance: number;
  /** Gap between bodies at which it starts a swing, metres. */
  reach: number;
  windup: number;
  recover: number;
  xp: number;
  /** 1 takes full knockback, 0 none. */
  pushability: number;
  /** How far it notices the player while idle. */
  senseRadius: number;
  /** Bursts instead of swinging, `reach` metres from the player and after a `windup` of spasms. `damage` is what the burst does. */
  bursts?: Burst;
  /** Springs at the player from `reach` metres away instead of swinging, and bites whoever it lands on. */
  leaps?: { speed: number; seconds: number };
  /** How many the director sends at a time. */
  pack?: number;
  /** Never leaves an item, or a swarm would shower the player with them. */
  dropsNothing?: boolean;
}

/** What a bloater leaves behind, shot or not. */
export const BURST = { radius: 2.8, zombieDamage: 45, zombieElemental: { acid: 5 }, knockback: 6, acid: true } satisfies Burst;

/** Seconds until a zombie that was knocked off its feet is up again. */
export const KNOCKED_DOWN = 1.6;

export const BROOD = {
  count: 8,
  /** Fewer come out while this many crawl about, which keeps the frame rate up. */
  maxCrawlers: 24,
  /** Seconds they fly, when nothing can hurt them and they cannot bite. */
  flight: 0.5,
  /** Metres they are thrown, at least and at most. */
  near: 1.1,
  far: 2.6,
} as const;

export const ZOMBIES = {
  walker: {
    name: 'Walker', health: 54, tolerance: 20, speed: 1.9, radius: 0.42, damage: 12, reach: 0.55,
    windup: 0.45, recover: 0.7, xp: XP.perZombie.walker, pushability: 1, senseRadius: 12,
  },
  runner: {
    name: 'Runner', health: 32, tolerance: 15, speed: 4.3, radius: 0.36, damage: 8, reach: 0.5,
    windup: 0.28, recover: 0.6, xp: XP.perZombie.runner, pushability: 1.2, senseRadius: 15,
    affinity: { ice: 1.5 },
  },
  brute: {
    name: 'Brute', health: 260, tolerance: 60, speed: 1.55, radius: 0.62, damage: 30, reach: 0.8,
    windup: 0.75, recover: 1.1, xp: XP.perZombie.brute, pushability: 0.2, senseRadius: 14,
    affinity: { fire: 0.6, ice: 0.6, electric: 1.5 },
  },
  bloater: {
    name: 'Bloater', health: 110, tolerance: 30, speed: 1.4, radius: 0.5, damage: 25, reach: 1.5,
    windup: 1.2, recover: 0, xp: XP.perZombie.bloater, pushability: 0.4, senseRadius: 13, bursts: BURST,
    elemental: { acid: 10 }, affinity: { fire: 1.5, acid: 0 },
  },
  /** Goes off well short of the player, so her brood is the danger and not the blast. */
  matron: {
    name: 'Matron', health: 140, tolerance: 40, speed: 1.5, radius: 0.6, damage: 15, reach: 4.2,
    windup: 1.1, recover: 0, xp: XP.perZombie.matron, pushability: 0.3, senseRadius: 14,
    bursts: { radius: 2.4, zombieDamage: 30, knockback: 6, brood: { kind: 'crawler', count: BROOD.count } },
    affinity: { fire: 0.75, electric: 1.5 },
  },
  crawler: {
    name: 'Crawler', health: 10, tolerance: 8, speed: 3, radius: 0.24, damage: 5, reach: 0.35,
    windup: 0.35, recover: 0.7, xp: XP.perZombie.crawler, pushability: 1.4, senseRadius: 15, dropsNothing: true,
    affinity: { fire: 1.5, acid: 1.5 },
  },
  /** Faster than the player, so it cannot be outrun. It crouches, then leaps in a straight line, and stepping aside makes it miss. */
  dog: {
    name: 'Dog', health: 30, tolerance: 15, speed: 6, radius: 0.36, damage: 10, reach: 2.7,
    windup: 0.42, recover: 0.85, xp: XP.perZombie.dog, pushability: 1.1, senseRadius: 18,
    leaps: { speed: 11, seconds: 0.34 }, pack: 3,
    affinity: { ice: 1.5, electric: 1.25 },
  },
} satisfies Record<ZombieId, ZombieDef>;

export const PUDDLE = {
  /** Metres at its widest, and seconds to spread that far. */
  radius: 2.3,
  spread: 0.3,
  /** Seconds it stays whole, then seconds it takes to evaporate from the edge inward. */
  lasts: 6,
  evaporates: 5,
  /** Hurts the player with this much acid, this many seconds apart, for as long as they stand in it. */
  damage: 6,
  interval: 0.5,
} as const;

/** How many zombies the street sends after the player, and which kinds. */
export const DIRECTOR = {
  /** Seconds before the first extra zombies arrive. */
  graceTime: 12,
  baseHunters: 4,
  /** One more hunter is allowed for every this many seconds. */
  secondsPerExtraHunter: 14,
  maxAlive: 34,
  spawnInterval: 1.3,
  minSpawnDistance: 19,
  /** Weight of each kind = base + perMinute * minutes played. */
  weights: {
    walker: { base: 10, perMinute: 0 },
    runner: { base: 1, perMinute: 1.5 },
    brute: { base: 0, perMinute: 0.5 },
    bloater: { base: 0.8, perMinute: 0.6 },
    matron: { base: 0.5, perMinute: 0.4 },
    dog: { base: 0.4, perMinute: 0.5 },
    // Only ever born from a matron.
    crawler: { base: 0, perMinute: 0 },
  } satisfies Record<ZombieId, { base: number; perMinute: number }>,
};
