import { OFFER, UPGRADES, type Rarity, type Upgrade } from '../data/upgrades';
import type { WeaponId } from '../data/weapons';
import type { Rng } from './math';

const RARITY_ORDER: Rarity[] = ['common', 'rare', 'epic'];

export interface OfferContext {
  /** The level just reached. */
  level: number;
  stacks: (id: string) => number;
  weapons: readonly WeaponId[];
  /** Upgrades declined last time, which sit out this offer. */
  declined: ReadonlySet<string>;
}

/** Picks the cards for one level up. Null is an empty slot, filled by a supply drop. */
export function makeOffer(ctx: OfferContext, rng: Rng): (Upgrade | null)[] {
  const weights = OFFER.rarityWeights.filter((w) => ctx.level >= w.fromLevel).at(-1) ?? OFFER.rarityWeights[0];
  const milestone = ctx.level % OFFER.milestone.everyLevels === 0;
  const minRarity = RARITY_ORDER.indexOf(OFFER.milestone.minRarity);
  const cards: (Upgrade | null)[] = [];

  for (const slot of OFFER.slots) {
    const weaponCards = cards.filter((c) => c?.weapon).length;
    const allowed = UPGRADES.filter((u) => weights[u.rarity] > 0 && ctx.stacks(u.id) < u.maxStacks && !cards.includes(u)
      && (!u.weapon || (ctx.weapons.includes(u.weapon) && weaponCards < OFFER.maxWeaponSpecific)));
    const fresh = (u: Upgrade) => !ctx.declined.has(u.id);
    const fits = (u: Upgrade) => slot === 'any' || u.kind === slot;
    const special = (u: Upgrade) => !milestone || RARITY_ORDER.indexOf(u.rarity) >= minRarity;
    // When few upgrades are left, the rules give way in this order.
    const tries = [
      () => allowed.filter((u) => fresh(u) && fits(u) && special(u)),
      () => allowed.filter((u) => fits(u) && special(u)),
      () => allowed.filter(special),
      () => allowed,
    ];
    let pool: Upgrade[] = [];
    for (const attempt of tries) if ((pool = attempt()).length) break;
    if (!pool.length) { cards.push(null); continue; }

    const rarities = RARITY_ORDER.filter((r) => pool.some((u) => u.rarity === r));
    let roll = rng() * rarities.reduce((sum, r) => sum + weights[r], 0);
    const rarity = rarities.find((r) => (roll -= weights[r]) < 0) ?? rarities[0];
    const same = pool.filter((u) => u.rarity === rarity);
    cards.push(same[Math.floor(rng() * same.length)]);
  }
  return cards;
}
