/**
 * What the game asks of any level's boss. A new one implements this and is listed in `World.levelBoss`; the rules, the score box and the cards
 * then know about it. The Colossus has three heads that die one by one, so it stays apart as `World.boss`.
 */
export interface LevelBoss {
  readonly phase: 'enter' | 'fight' | 'dying' | 'dead';
  /** Seconds since it died, or -1. */
  readonly deadFor: number;
  readonly alive: boolean;
  /** Health left, 1 to 0. */
  readonly share: number;
  /** Health of the whole fight. */
  readonly whole: number;
  /** The player can only watch, or skip what there is to see. One whose entrance lets them move has neither. */
  readonly holds?: boolean;
  skip?(): void;
  /** Whether a blow lands on the player within so many seconds. */
  threatens(within: number): boolean;
  /** Its health is gone. */
  fall(xp: number): void;
}
