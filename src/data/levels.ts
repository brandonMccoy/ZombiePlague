import { LEVEL, type LevelDef, type SceneryId } from './level';
import { PARK } from './fairground';
import { DOCKS } from './dockslevel';
import { FOREST } from './forest';
import { GARAGE } from './garage';
import { MERCY_GAP } from './mercygap';
import { MIDTOWN } from './midtown';
import { UNDERCITY } from './undercity';
import { WAY_OUT } from './wayout';
import { ZOO } from './zoolevel';
import type { WeaponId } from './weapons';
import type { ZombieId } from './zombies';

/** A level in the order it is played. `id` goes into saves, so it must never change once released. */
export interface LevelEntry {
  id: string; name: string; def: LevelDef;
  /** The files of models it needs besides those that every level has. The console tells if one is missing. Who lives here is worked out from the level itself, see src/assets/supplies.ts. */
  scenery: readonly SceneryId[];
}

/**
 * The level in which each gun can be found for the first time. One the player has not picked up lies in every later level too.
 * The minigun is the exception: a special find, only in some levels from its first one on.
 */
export const FIRST_FOUND: Partial<Record<WeaponId, string>> = { shotgun: 'way-out', rifle: 'forest', flamethrower: 'sewer', smg: 'city', minigun: 'park', chainsaw: 'docks' };

export const LEVELS: readonly LevelEntry[] = [
  { id: 'way-out', name: 'The Way Out', def: WAY_OUT, scenery: [] },
  { id: 'garage', name: 'Parking Garage', def: GARAGE, scenery: ['forest', 'bridge'] },
  { id: 'forest', name: 'The Burning Woods', def: FOREST, scenery: ['forest', 'bridge'] },
  { id: 'town', name: 'Mercy Gap', def: MERCY_GAP, scenery: ['forest', 'town', 'towncars', 'pumps'] },
  { id: 'sewer', name: 'The Undercity', def: UNDERCITY, scenery: ['sewer', 'town', 'pumps'] },
  { id: 'city', name: 'Prime Time', def: MIDTOWN, scenery: ['midtown', 'forest', 'cityvans', 'citygear'] },
  { id: 'park', name: 'The Happiest Night', def: PARK, scenery: ['funfair', 'forest', 'midtown'] },
  { id: 'zoo', name: 'Feeding Time', def: ZOO, scenery: ['zoo', 'forest'] },
  { id: 'docks', name: 'Dead in the Water', def: DOCKS, scenery: ['docks', 'forest'] },
];

/** The endless mode. It was the first level once, so older saves may name `crossroads` as beaten, which does no harm. */
export const WAVES_ENTRY: LevelEntry = { id: 'waves', name: 'Zombie Waves', def: LEVEL, scenery: [] };

/** The picture behind the main menu, in the street of the wave mode: where the player stands, and the dead as metres behind them and to the side. */
export const MENU_SCENE: { x: number; z: number; facing: number; dead: [kind: ZombieId, behind: number, side: number][] } = {
  x: 0, z: 0, facing: 0,
  dead: [['walker', 7, -3], ['walker', 10, -1.2], ['runner', 6.2, 1], ['brute', 12, -4.5], ['walker', 13, 2.5], ['walker', 11, -6], ['bloater', 6.5, 2.85]],
};

/** Where the dead of the menu's picture stand, as the menu's camera sees them, and which way they look. */
export function menuDead(): { kind: ZombieId; x: number; z: number; heading: number }[] {
  const { x, z, facing, dead } = MENU_SCENE, heading = facing * Math.PI / 180 + 0.56, sin = Math.sin(heading), cos = Math.cos(heading);
  return dead.map(([kind, behind, side]) => ({ kind, x: x - sin * behind + cos * side, z: z - cos * behind - sin * side, heading }));
}
