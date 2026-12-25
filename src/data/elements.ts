/** Kinds of damage that come on top of the physical damage of a bullet, bite or blast. The names here are only for show. */
export const ELEMENTS = {
  fire: { name: 'Fire', color: '#ff8a34' },
  ice: { name: 'Ice', color: '#9fdcff' },
  acid: { name: 'Acid', color: '#a9cf3a' },
  electric: { name: 'Electricity', color: '#5fa0ff' },
} as const;

export type ElementId = keyof typeof ELEMENTS;
export const ELEMENT_IDS = Object.keys(ELEMENTS) as ElementId[];

/** What sets in when enough of an element has built up: its damage each second, and how many seconds it lasts. Whoever is frozen or electrocuted cannot move either. */
export const AILMENTS: Record<ElementId, { name: string; damage: number; seconds: number }> = {
  fire: { name: 'Burning', damage: 10, seconds: 3 },
  ice: { name: 'Frozen', damage: 4, seconds: 2.5 },
  acid: { name: 'Corroded', damage: 5, seconds: 5 },
  electric: { name: 'Electrocuted', damage: 12, seconds: 2 },
};

/** Seconds between the hits of an ailment. */
export const AILMENT_TICK = 0.5;

/** Buildup stays for `holds` seconds after the last hit, then this share of a full one drains away each second. */
export const BUILDUP = { holds: 1, drain: 0.25 };

/** Share of its speed that a target on the brink of freezing has lost. */
export const CHILL = 0.75;

/** Points of damage of each element. */
export type Elemental = Partial<Record<ElementId, number>>;

/** Share of each element's damage that gets through: above 1 is a weakness, below 1 a resistance, 0 immunity. Left out means 1. */
export type Affinity = Partial<Record<ElementId, number>>;

export function scaleElemental(elemental: Elemental, by: number): Elemental {
  return Object.fromEntries(Object.entries(elemental).map(([id, amount]) => [id, amount * by]));
}

/** What is left of elemental damage after resistances and weaknesses, all elements together. */
export function elementalDamage(elemental: Elemental, affinity: Affinity = {}): number {
  let total = 0;
  for (const id of Object.keys(elemental) as ElementId[]) total += (elemental[id] ?? 0) * (affinity[id] ?? 1);
  return total;
}
