import { XP } from './upgrades';

/** XP needed to go from `level` to the next one. */
export function xpForNextLevel(level: number): number {
  const { base, linear, quadratic } = XP.curve, n = level - 1;
  return Math.round(base + linear * n + quadratic * n ** 2);
}
