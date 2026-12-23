import { XP } from './upgrades';

export type ZombieId = 'walker' | 'runner' | 'brute';

export interface ZombieDef {
  name: string;
  health: number;
  speed: number;
  radius: number;
  damage: number;
  /** Gap between bodies at which it starts a swing, metres. */
  reach: number;
  windup: number;
  recover: number;
  xp: number;
  /** 1 takes full knockback, 0 none. */
  pushability: number;
  /** How far it notices the player while idle. */
  senseRadius: number;
}

export const ZOMBIES = {
  walker: {
    name: 'Walker', health: 54, speed: 1.9, radius: 0.42, damage: 12, reach: 0.55,
    windup: 0.45, recover: 0.7, xp: XP.perZombie.walker, pushability: 1, senseRadius: 12,
  },
  runner: {
    name: 'Runner', health: 32, speed: 4.3, radius: 0.36, damage: 8, reach: 0.5,
    windup: 0.28, recover: 0.6, xp: XP.perZombie.runner, pushability: 1.2, senseRadius: 15,
  },
  brute: {
    name: 'Brute', health: 260, speed: 1.55, radius: 0.62, damage: 30, reach: 0.8,
    windup: 0.75, recover: 1.1, xp: XP.perZombie.brute, pushability: 0.2, senseRadius: 14,
  },
} satisfies Record<ZombieId, ZombieDef>;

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
  } satisfies Record<ZombieId, { base: number; perMinute: number }>,
};
