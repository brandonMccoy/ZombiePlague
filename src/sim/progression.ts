import { BASE_STATS, type PlayerStats, type StatName } from '../data/player';
import { xpForNextLevel } from '../data/progression';
import { UPGRADES, type EffectNumbers, type EffectType, type Upgrade } from '../data/upgrades';
import type { WeaponId } from '../data/weapons';

/** One stat change. `add` is applied before `mul`. A stat upgrade is a list of these. */
export interface StatModifier { stat: StatName; op: 'add' | 'mul'; value: number }

/** XP, level, and the upgrades taken so far. */
export class Progression {
  level = 1;
  xp = 0;
  /** Level ups the player has not chosen a card for yet. */
  pendingChoices = 0;
  stats: PlayerStats = { ...BASE_STATS };
  private readonly taken = new Map<string, number>();
  private readonly effects = new Map<EffectType, Upgrade>();

  get xpNeeded(): number { return xpForNextLevel(this.level); }

  /** The level that the next choice is for. */
  get choiceLevel(): number { return this.level - this.pendingChoices + 1; }

  /** Returns how many levels were gained. */
  addXp(amount: number): number {
    this.xp += amount;
    let gained = 0;
    while (this.xp >= this.xpNeeded) {
      this.xp -= this.xpNeeded;
      this.level++;
      gained++;
    }
    this.pendingChoices += gained;
    return gained;
  }

  stacks(id: string): number { return this.taken.get(id) ?? 0; }

  /** How many of each upgrade were taken, by id. */
  get upgrades(): Record<string, number> { return Object.fromEntries(this.taken); }

  /** Goes on from a saved game. */
  restore(level: number, xp: number, pending: number, upgrades: Record<string, number>): void {
    this.level = level; this.xp = xp; this.pendingChoices = pending;
    for (const u of UPGRADES) for (let i = 0; i < (upgrades[u.id] ?? 0); i++) this.take(u);
  }

  take(upgrade: Upgrade): void {
    this.taken.set(upgrade.id, this.stacks(upgrade.id) + 1);
    if (upgrade.effect) this.effects.set(upgrade.effect.type, upgrade);
    const modifiers = UPGRADES.flatMap((u) => Array.from({ length: this.stacks(u.id) }, () => u.modifiers ?? []).flat());
    const stats = { ...BASE_STATS };
    for (const m of modifiers) if (m.op === 'add') stats[m.stat] += m.value;
    for (const m of modifiers) if (m.op === 'mul') stats[m.stat] *= m.value;
    this.stats = stats;
  }

  /**
   * A performance upgrade's numbers with repeat picks added up, or null when it is not in play.
   * Upgrades tied to a weapon need that weapon passed in.
   */
  effect<T extends EffectType>(type: T, weapon?: WeaponId | null): EffectNumbers[T] | null {
    const upgrade = this.effects.get(type);
    if (!upgrade || (upgrade.weapon && upgrade.weapon !== weapon)) return null;
    const total = { ...upgrade.effect } as Record<string, unknown>;
    if (typeof total.adds === 'string') total[total.adds] = (total[total.adds] as number) * this.stacks(upgrade.id);
    return total as unknown as EffectNumbers[T];
  }
}
