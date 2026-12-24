export interface WeaponDef {
  name: string;
  damage: number;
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
  /** Rounds added by an ammo box. */
  ammoPerBox: number;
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
}

export const WEAPONS = {
  pistol: {
    name: 'Pistol', damage: 18, fireRate: 4.2, magSize: 12, reloadTime: 1.1,
    startReserve: Infinity, maxReserve: Infinity, ammoPerBox: 0,
    pellets: 1, spread: 1.5, range: 26, knockback: 2.2, pierce: 0, kick: 0.25, noise: 16,
  },
  shotgun: {
    name: 'Shotgun', damage: 15, fireRate: 1.35, magSize: 6, reloadTime: 0.4, shells: true,
    startReserve: 24, maxReserve: 60, ammoPerBox: 12,
    pellets: 8, spread: 11, range: 14, knockback: 5, pierce: 1, kick: 0.8, noise: 26,
  },
  smg: {
    name: 'SMG', damage: 11, fireRate: 13, magSize: 32, reloadTime: 1.5,
    startReserve: 128, maxReserve: 256, ammoPerBox: 64,
    pellets: 1, spread: 5, range: 22, knockback: 1.2, pierce: 0, kick: 0.2, noise: 20,
  },
  rifle: {
    name: 'Rifle', damage: 34, fireRate: 6, magSize: 24, reloadTime: 1.8,
    startReserve: 72, maxReserve: 168, ammoPerBox: 36,
    pellets: 1, spread: 1.6, range: 36, knockback: 3, pierce: 2, kick: 0.4, noise: 28,
  },
} satisfies Record<string, WeaponDef>;

export type WeaponId = keyof typeof WEAPONS;
export const WEAPON_ORDER = Object.keys(WEAPONS) as WeaponId[];
