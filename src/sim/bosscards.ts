import type { Progression } from './progression';

/** One part of a boss with health of its own, such as a head. `full` is the health it started with. */
export interface BossPart { id: number; health: number; full: number }
/** What hurts it. `other` is anything that is neither a shot nor a throwable, such as an ailment, an arc or something in the street that blew up. */
export type BossHit = 'gun' | 'throwable' | 'other';

/** Parts of a boss's health after which Blood Supply pays out. */
const SHARES = 4;

/** What the level up cards against bosses do. Nothing here touches any other zombie. */
export class BossCards {
  private time = 0;
  private counterUntil = -Infinity;
  /** Health taken off the boss so far, as a share of all it had. */
  private dealt = 0;

  constructor(private readonly world: { readonly progression: Progression }) {}

  /** Call once a step. */
  update(dt: number): void { this.time += dt; }

  /** For the start of a boss fight. */
  reset(): void {
    this.counterUntil = -Infinity;
    this.dealt = 0;
  }

  /** What to multiply the damage of one hit by. No card looks at the part that was hit, so that they all work on a boss of any shape. */
  power(_part: BossPart, by: BossHit): number {
    const xp = this.world.progression, finish = xp.effect('bossFinish');
    // The bonuses add up instead of multiplying each other, or together they would end a fight in seconds.
    let bonus = xp.effect('bossDamage')?.bonus ?? 0;
    if (by === 'throwable') bonus += xp.effect('bossThrowables')?.bonus ?? 0;
    if (this.time < this.counterUntil) bonus += xp.effect('bossCounter')?.bonus ?? 0;
    if (finish && 1 - this.dealt < finish.below) bonus += finish.bonus;
    return 1 + bonus;
  }

  /** What to multiply the buildup of ailments on a boss by. */
  buildup(): number { return 1 + (this.world.progression.effect('bossBuildup')?.bonus ?? 0); }

  /** What to multiply the damage a boss does to the player by. */
  taken(): number { return 1 - (this.world.progression.effect('bossArmor')?.less ?? 0); }

  /** The player rolled through an attack that would have hit. */
  dodged(): void {
    const counter = this.world.progression.effect('bossCounter');
    if (counter) this.counterUntil = this.time + counter.seconds;
  }

  /** Whether Counterpunch is at work. */
  get countering(): boolean { return this.time < this.counterUntil; }

  /**
   * Counts health taken off a boss that had `total` in all its parts together. Leave out damage beyond what a part had left.
   * Returns how many more quarters of it are gone now.
   */
  hurt(amount: number, total: number): number {
    // The sliver makes up for rounding, so four quarters are four.
    const before = Math.floor(this.dealt * SHARES + 1e-6);
    this.dealt = Math.min(1, this.dealt + amount / total);
    return Math.floor(this.dealt * SHARES + 1e-6) - before;
  }
}
