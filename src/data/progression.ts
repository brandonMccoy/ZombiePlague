/** XP needed to go from `level` to the next one. */
export function xpForNextLevel(level: number): number {
  return Math.round(50 + (level - 1) * 35 + (level - 1) ** 2 * 5);
}
