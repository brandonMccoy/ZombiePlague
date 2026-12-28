import type { ThrowableId } from './throwables';
import type { WeaponId } from './weapons';

export const ITEMS = {
  medkit: { name: 'Medkit', heal: 40 },
  armor: { name: 'Body armor', armor: 50 },
} as const;

export type ItemId = keyof typeof ITEMS;
/** `ammo` is for one of the guns the player has, `all` for every one of them. */
export type PickupKind = { item: ItemId } | { weapon: WeaponId } | { throwable: ThrowableId } | { ammo: WeaponId | 'all' };
/** What a level asks for. Which gun a box of ammo is for is only settled as the player comes near, see World.stock(). `allammo` is for boss fights. */
export type PlacedItem = ItemId | 'ammo' | 'allammo';
export type PlacedKind = PickupKind | { item: PlacedItem };

/** Metres from the player at which boxes of ammo are settled. Farther than anybody sees. */
export const STOCK_RANGE = 45;

/** Chance that a dead zombie leaves an item. Checked in order. */
export const DROPS: { kind: PlacedKind; chance: number }[] = [
  { kind: { item: 'medkit' }, chance: 0.05 },
  { kind: { item: 'ammo' }, chance: 0.12 },
  { kind: { throwable: 'frag' }, chance: 0.03 },
  { kind: { throwable: 'molotov' }, chance: 0.025 },
  { kind: { throwable: 'ice' }, chance: 0.025 },
];

/** Seconds a dropped item stays on the street. Placed items stay forever. */
export const DROP_LIFETIME = 30;
