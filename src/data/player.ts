/** Base player stats. Upgrades change these through StatModifier, never directly. */
export interface PlayerStats {
  maxHealth: number;
  maxArmor: number;
  moveSpeed: number;
  /** Multipliers, 1 = unchanged. */
  damage: number;
  fireRate: number;
  reloadSpeed: number;
  magSize: number;
  spread: number;
  xpGain: number;
  damageTaken: number;
  /** Share of each element's damage that gets through, before `damageTaken`. Below 1 is a resistance, above 1 a weakness. */
  fireTaken: number;
  iceTaken: number;
  acidTaken: number;
  electricTaken: number;
  /** How fast ailments build up. It leaves the damage as it is. */
  ailmentBuildup: number;
  /** Multiplies the wait between dodge rolls. */
  rollWait: number;
  /** Metres. */
  pickupRadius: number;
  /** Extra zombies each bullet passes through. */
  pierce: number;
  /** How many more of each throwable fit in the player's pockets. */
  extraThrowables: number;
}

export type StatName = keyof PlayerStats;

export const BASE_STATS: Readonly<PlayerStats> = {
  maxHealth: 100,
  maxArmor: 50,
  moveSpeed: 5.2,
  damage: 1,
  fireRate: 1,
  reloadSpeed: 1,
  magSize: 1,
  spread: 1,
  xpGain: 1,
  damageTaken: 1,
  fireTaken: 1,
  iceTaken: 1,
  acidTaken: 1,
  electricTaken: 1,
  ailmentBuildup: 1,
  rollWait: 1,
  pickupRadius: 1.2,
  pierce: 0,
  extraThrowables: 0,
};

export const PLAYER = {
  radius: 0.42,
  /** Elemental damage it takes before that element's ailment sets in. */
  tolerance: 25,
  /** Seconds of safety after a hit, so a crowd cannot kill in one frame. */
  hurtInvulnerability: 0.35,
  /** Share of each hit that armor soaks up while it lasts. */
  armorAbsorb: 0.7,
  startingWeapon: 'pistol',
  /** Shots bend this many degrees toward a zombie when aiming with a stick. */
  stickAimAssistDegrees: 6,
} as const;

/** The dodge roll. Nothing hurts the player during it, except an ailment that has already set in. */
export const DODGE = {
  /** Metres. Enough to leave the reach of every zombie and the blast of a bloater, even when rolling right through it. */
  distance: 4.6,
  seconds: 0.55,
  /** Speed at the start and at the end, times the average. The two add up to 2, and the end is about a run. */
  start: 1.36,
  end: 0.64,
  /** Seconds from the end of one roll to the next. */
  wait: 0.45,
  /** Pressed this many seconds too early, it still counts. */
  early: 0.2,
} as const;
