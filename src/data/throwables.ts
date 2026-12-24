import type { Elemental } from './elements';

/** What a throwable leaves on the ground. It works on whoever stands in it, `GROUND_TICK` seconds apart. */
export interface GroundDef {
  /** Metres. */
  radius: number;
  /** Seconds it stays whole, then seconds it takes to fade from the edge inward. */
  lasts: number;
  fades: number;
  elemental: Elemental;
  /** Counts this many times toward the ailment. The damage stays the same. */
  buildup: number;
  /** Whether the player has to keep off it too. */
  hurtsPlayer: boolean;
}

export interface ThrowableDef {
  name: string;
  /** Physical damage in the middle of the blast. */
  damage: number;
  elemental?: Elemental;
  /** The blast's elemental damage counts this many times toward the ailment. The damage stays the same. */
  buildup: number;
  /** Metres the blast reaches. */
  radius: number;
  knockback: number;
  ground?: GroundDef;
  /** Most the player can carry, and how many one pickup holds. */
  carry: number;
  perPickup: number;
  /** Colour of the aiming path and the landing marker. */
  color: string;
}

export const THROWABLES = {
  frag: {
    name: 'Frag grenade', damage: 150, buildup: 1, radius: 4.6, knockback: 11, carry: 5, perPickup: 2, color: '#ffd48a',
  },
  molotov: {
    name: 'Molotov', damage: 0, elemental: { fire: 35 }, buildup: 1, radius: 3, knockback: 1, carry: 5, perPickup: 2, color: '#ff8a34',
    ground: { radius: 3, lasts: 6, fades: 1.5, elemental: { fire: 3 }, buildup: 1, hurtsPlayer: true },
  },
  ice: {
    name: 'Ice grenade', damage: 0, elemental: { ice: 18 }, buildup: 3, radius: 3.8, knockback: 1, carry: 5, perPickup: 2, color: '#9fdcff',
    ground: { radius: 3.8, lasts: 8, fades: 2, elemental: { ice: 0.5 }, buildup: 3, hurtsPlayer: false },
  },
} satisfies Record<string, ThrowableDef>;

export type ThrowableId = keyof typeof THROWABLES;
export const THROWABLE_ORDER = Object.keys(THROWABLES) as ThrowableId[];

/** Seconds between the hits of burning or frozen ground. */
export const GROUND_TICK = 0.25;

export const THROW = {
  /** Metres it can be thrown, at least and at most. */
  near: 1.5,
  far: 11,
  /** Metres away the marker appears, and how fast the right stick moves it each second. */
  start: 5.5,
  markerSpeed: 13,
  /** Seconds in the air: this much, and more for each metre. */
  flight: 0.38,
  flightPerMetre: 0.045,
  /** Height it leaves the hand, and how far above that line it rises. */
  hand: 1.55,
  arc: 0.7,
  arcPerMetre: 0.17,
  /** Seconds between throws. */
  cooldown: 0.65,
  /** Share of blast damage left at its edge. */
  edge: 0.45,
  /** Share of the damage the player takes from their own blast. */
  own: 0.35,
  /** Metres away that sleeping zombies hear a blast. */
  noise: 22,
} as const;
