import { BASE_STATS, type PlayerStats, type StatName } from '../data/player';
import { xpForNextLevel } from '../data/progression';

/** One stat change. `add` is applied before `mul`. An upgrade is a list of these. */
export interface StatModifier { stat: StatName; op: 'add' | 'mul'; value: number }

/**
 * XP, level and stat modifiers.
 *
 * Hook for the 1 of 3 upgrade screen: every level gained adds one to `pendingChoices`.
 * The screen should offer three upgrades while it is above zero, then call
 * `takeUpgrade` with the chosen modifiers.
 */
export class Progression {
  level = 1;
  xp = 0;
  pendingChoices = 0;
  stats: PlayerStats = { ...BASE_STATS };
  private readonly modifiers: StatModifier[] = [];

  get xpNeeded(): number { return xpForNextLevel(this.level); }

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

  takeUpgrade(modifiers: StatModifier[]): void {
    if (this.pendingChoices > 0) this.pendingChoices--;
    this.modifiers.push(...modifiers);
    const stats = { ...BASE_STATS };
    for (const m of this.modifiers) if (m.op === 'add') stats[m.stat] += m.value;
    for (const m of this.modifiers) if (m.op === 'mul') stats[m.stat] *= m.value;
    this.stats = stats;
  }
}
