import type { Elemental } from './elements';

export interface WeaponDef {
  name: string;
  /** Physical damage of each pellet. */
  damage: number;
  /** Elemental damage each pellet adds on top. Damage upgrades raise it as well. */
  elemental?: Elemental;
  /** Shots per second while the trigger is held. */
  fireRate: number;
  magSize: number;
  /** Seconds for a full magazine, or for one shell when `shells` is set. */
  reloadTime: number;
  /** Loads one round at a time, and can fire as soon as the first is in. */
  shells?: boolean;
  /** Ammo carried outside the magazine when first picked up. Infinity never runs out. */
  startReserve: number;
  maxReserve: number;
  /** Rounds added by a box of its ammo. 0 for a gun that no box is for. */
  ammoPerBox: number;
  /** What its rounds are called. */
  rounds: string;
  /** Thrown away as soon as its last round is fired. */
  discard?: true;
  pellets: number;
  /** Half angle of random spread, degrees. */
  spread: number;
  range: number;
  knockback: number;
  pierce: number;
  /** Camera kick and controller rumble, 0 to 1. */
  kick: number;
  /** How far away zombies hear it, metres. */
  noise: number;
  /** Sprays flames instead of bullets. They also catch low things that bullets fly over. */
  flames?: boolean;
  /** Seconds the barrels turn before the first shot. */
  spinUp?: number;
  /** Share of walking speed left while the barrels turn at full speed. */
  spinMove?: number;
  /** Has no bullets: whoever is within `range` and this many degrees to either side is cut, and held up by it. `bogs` is the share of walking speed left in something large. */
  cuts?: { arc: number; bogs: number };
}

export const WEAPONS = {
  pistol: {
    name: 'Pistol', damage: 18, fireRate: 4.2, magSize: 12, reloadTime: 1.1,
    startReserve: Infinity, maxReserve: Infinity, ammoPerBox: 0, rounds: 'pistol rounds',
    pellets: 1, spread: 1.5, range: 26, knockback: 2.2, pierce: 0, kick: 0.25, noise: 16,
  },
  shotgun: {
    name: 'Shotgun', damage: 15, fireRate: 1.35, magSize: 6, reloadTime: 0.4, shells: true,
    startReserve: 24, maxReserve: 60, ammoPerBox: 12, rounds: 'shotgun shells',
    pellets: 8, spread: 11, range: 14, knockback: 5, pierce: 1, kick: 0.8, noise: 26,
  },
  smg: {
    name: 'SMG', damage: 11, fireRate: 13, magSize: 32, reloadTime: 1.5,
    startReserve: 128, maxReserve: 256, ammoPerBox: 64, rounds: 'SMG rounds',
    pellets: 1, spread: 5, range: 22, knockback: 1.2, pierce: 0, kick: 0.2, noise: 20,
  },
  rifle: {
    name: 'Rifle', damage: 34, fireRate: 6, magSize: 24, reloadTime: 1.8,
    startReserve: 72, maxReserve: 168, ammoPerBox: 36, rounds: 'rifle rounds',
    pellets: 1, spread: 1.6, range: 36, knockback: 3, pierce: 2, kick: 0.4, noise: 28,
  },
  // A special find: no box holds rounds for it, and it is gone once it is empty.
  minigun: {
    name: 'Minigun', damage: 10, fireRate: 25, magSize: 200, reloadTime: 3.2,
    startReserve: 200, maxReserve: 600, ammoPerBox: 0, rounds: 'minigun rounds', discard: true,
    pellets: 1, spread: 4, range: 32, knockback: 1.1, pierce: 1, kick: 0.22, noise: 34, spinUp: 0.7, spinMove: 0.6,
  },
  // A round is a twelfth of a second of fuel. Little reach, but the flames pass through a whole crowd.
  flamethrower: {
    name: 'Flamethrower', damage: 1, elemental: { fire: 3 }, fireRate: 12, magSize: 100, reloadTime: 2.4,
    startReserve: 100, maxReserve: 300, ammoPerBox: 50, rounds: 'flamethrower fuel',
    pellets: 3, spread: 9, range: 8.5, knockback: 0.5, pierce: 8, kick: 0.05, noise: 15, flames: true,
  },
  // A round is a twelfth of a second of gas. It reaches no farther than its bar, but whatever stands there comes apart.
  chainsaw: {
    name: 'Chainsaw', damage: 17, fireRate: 12, magSize: 120, reloadTime: 2.2,
    startReserve: 120, maxReserve: 360, ammoPerBox: 60, rounds: 'chainsaw gas',
    pellets: 1, spread: 0, range: 2.1, knockback: 0.7, pierce: 8, kick: 0.12, noise: 24, cuts: { arc: 52, bogs: 0.62 },
  },
} satisfies Record<string, WeaponDef>;

/** Seconds until the barrels stand still again. */
export const SPIN_DOWN = 1.8;

export const hasRounds = (w: { mag: number; reserve: number }): boolean => w.mag > 0 || w.reserve > 0;

export type WeaponId = keyof typeof WEAPONS;
export const WEAPON_ORDER = Object.keys(WEAPONS) as WeaponId[];
