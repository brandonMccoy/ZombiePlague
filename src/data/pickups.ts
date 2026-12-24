import type { ThrowableId } from './throwables';
import type { WeaponId } from './weapons';

export const ITEMS = {
  medkit: { name: 'Medkit', heal: 40 },
  armor: { name: 'Body armor', armor: 50 },
  ammo: { name: 'Ammo' },
} as const;

export type ItemId = keyof typeof ITEMS;
export type PickupKind = { item: ItemId } | { weapon: WeaponId } | { throwable: ThrowableId };

/** Chance that a dead zombie leaves an item. Checked in order. */
export const DROPS: { kind: PickupKind; chance: number }[] = [
  { kind: { item: 'medkit' }, chance: 0.05 },
  { kind: { item: 'ammo' }, chance: 0.12 },
  { kind: { throwable: 'frag' }, chance: 0.03 },
  { kind: { throwable: 'molotov' }, chance: 0.025 },
  { kind: { throwable: 'ice' }, chance: 0.025 },
];

/** Seconds a dropped item stays on the street. Placed items stay forever. */
export const DROP_LIFETIME = 30;
