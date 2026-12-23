import type { WeaponId } from './weapons';

export const ITEMS = {
  medkit: { name: 'Medkit', heal: 40 },
  armor: { name: 'Body armor', armor: 50 },
  ammo: { name: 'Ammo' },
} as const;

export type ItemId = keyof typeof ITEMS;
export type PickupKind = { item: ItemId } | { weapon: WeaponId };

/** Chance that a dead zombie leaves an item. Checked in order. */
export const DROPS: { item: ItemId; chance: number }[] = [
  { item: 'medkit', chance: 0.05 },
  { item: 'ammo', chance: 0.12 },
];

/** Seconds a dropped item stays on the street. Placed items stay forever. */
export const DROP_LIFETIME = 30;
