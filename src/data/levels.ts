import { LEVEL, type LevelDef } from './level';
import { WAY_OUT } from './wayout';
import type { ZombieId } from './zombies';

/** A level in the order it is played. `id` goes into saves, so it must never change once released. */
export interface LevelEntry { id: string; name: string; def: LevelDef }

export const LEVELS: readonly LevelEntry[] = [
  { id: 'crossroads', name: 'The Crossroads', def: LEVEL },
  { id: 'way-out', name: 'The Way Out', def: WAY_OUT },
];

/** The picture behind the main menu, in the first level: where the player stands, and the dead as metres behind them and to the side. */
export const MENU_SCENE: { x: number; z: number; facing: number; dead: [kind: ZombieId, behind: number, side: number][] } = {
  x: 0, z: 0, facing: 0,
  dead: [['walker', 7, -3], ['walker', 10, -1.2], ['runner', 8.5, 1.6], ['brute', 12, -4.5], ['walker', 13, 2.5], ['walker', 11, -6], ['bloater', 9, 3.4]],
};
