import type { StatModifier } from '../sim/progression';
import json from './upgrades.json';
import type { WeaponId } from './weapons';
import type { ZombieId } from './zombies';

export type Rarity = 'common' | 'rare' | 'epic';
export type UpgradeKind = 'stat' | 'performance';

/** The numbers behind each performance upgrade. */
export interface EffectNumbers {
  medkitBonus: { heal: number };
  damageVsZombie: { zombie: ZombieId; bonus: number };
  dropChance: { bonus: number };
  reloadKnockback: { radius: number; knockback: number };
  lastShotDamage: { bonus: number };
  weaponDamage: { bonus: number };
  extraPellets: { count: number };
  roundsOnKill: { rounds: number };
  pierceRamp: { bonus: number };
  critical: { chance: number; multiplier: number };
  healOnKill: { heal: number };
  armorThorns: { damage: number };
  slowOnHit: { slow: number; seconds: number };
  explodeOnDeath: { chance: number; damage: number; radius: number };
  burnOnHit: { chance: number; damage: number; seconds: number };
  rollDamage: { damage: number };
  /** `buildup` counts toward the ailment without doing damage. */
  chillOnHit: { chance: number; buildup: number };
  arcOnHit: { chance: number; targets: number; radius: number; electric: number };
  shatterFrozen: { damage: number; ice: number; radius: number };
  /** A roll counts when a hit would have landed within `window` seconds. `pace` is the share of their speed zombies keep. */
  slowOnDodge: { seconds: number; window: number; pace: number };
  // Against bosses only, see sim/bosscards.ts.
  bossDamage: { bonus: number };
  /** Share of a boss's damage that is taken off. */
  bossArmor: { less: number };
  bossThrowables: { bonus: number };
  bossBuildup: { bonus: number };
  bossCounter: { bonus: number; seconds: number };
  /** Once a boss has less than the share `below` of all its health left. */
  bossFinish: { bonus: number; below: number };
  /** For each quarter of a boss's health taken off. */
  bossSpoils: { heal: number; ammoBoxes: number };
  surviveDeath: { health: number; safeSeconds: number };
}
export type EffectType = keyof EffectNumbers;
/** `adds` names the number that grows by its own value with each repeat pick. */
export type UpgradeEffect = { [T in EffectType]: { type: T; adds?: keyof EffectNumbers[T] } & EffectNumbers[T] }[EffectType];

export interface Upgrade {
  id: string;
  name: string;
  kind: UpgradeKind;
  rarity: Rarity;
  maxStacks: number;
  text: string;
  /** Only offered while this weapon is carried, and only affects it. */
  weapon?: WeaponId;
  /** Only helps against bosses, and is only offered in a level that has one. */
  boss?: true;
  modifiers?: StatModifier[];
  effect?: UpgradeEffect;
  onTake?: { heal?: number; armor?: number };
}

interface UpgradeData {
  xp: { perZombie: Record<ZombieId, number>; curve: { base: number; linear: number; quadratic: number } };
  rarities: Record<Rarity, { name: string; color: string }>;
  offer: {
    choices: number;
    slots: (UpgradeKind | 'any')[];
    rarityWeights: ({ fromLevel: number } & Record<Rarity, number>)[];
    milestone: { everyLevels: number; minRarity: Rarity };
    maxWeaponSpecific: number;
    filler: { id: string; name: string; text: string; heal: number; ammoBoxes: number };
  };
  upgrades: Upgrade[];
}

const data = json as unknown as UpgradeData;
export const XP = data.xp;
export const RARITIES = data.rarities;
export const OFFER = data.offer;
export const UPGRADES = data.upgrades;
