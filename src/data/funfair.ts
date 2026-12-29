import type { BuildingDef, Rect } from './level';
import type { Facing } from './town';

/**
 * Buildings of the amusement park. `size` is [width along the front, depth] in metres and `h` the top of what the game's camera can see.
 * `n` is how many versions there are. Their models come from art/funfair.py, the signs and lamps on them from src/assets/funfair.ts.
 */
export interface FairDef { size: [number, number]; h: number; n: number }

export const FAIR = {
  // Machines that still play to nobody.
  arcade: { size: [14, 8], h: 7, n: 2 },
  // A stage in front of painted banners.
  sideshow: { size: [12, 7], h: 7, n: 2 },
  // The clown whose mouth is the door of the fun house. 3 m wide at the bottom.
  funfront: { size: [16, 8], h: 9.5, n: 1 },
  hauntfront: { size: [16, 8], h: 9.5, n: 1 },
  // For the side of the way that the camera looks over: booths and sheds seen from behind, under 3.8 m.
  boothrow: { size: [14, 4.5], h: 3.6, n: 3 },
  fairback: { size: [12, 5], h: 3.8, n: 2 },
  // Painted boards, 3 m high.
  boardwall: { size: [8, 1], h: 3, n: 3 },
} satisfies Record<string, FairDef>;

export type FairId = keyof typeof FAIR;
export const isFair = (look: string | undefined): look is FairId => !!look && look in FAIR;

/** A building for `buildings` of a level, like city() in city.ts. `x`, `z` is its middle, and `facing` the way its front looks: 0 is +z, toward the camera, and 90 is +x. `wide` for boards of another length. */
export function fair(look: FairId, x: number, z: number, facing: Facing = 0, paint = 0, wide = FAIR[look].size[0]): BuildingDef {
  const { size: [, deep], h, n }: FairDef = FAIR[look], across = facing === 90 || facing === -90, w = across ? deep : wide, d = across ? wide : deep;
  return { x0: x - w / 2, z0: z - d / 2, x1: x + w / 2, z1: z + d / 2, h, color: 0x6a4a44, look, facing, paint: paint % n };
}

/** A wall inside the haunted house, or a row of mirrors in the fun house. */
export interface Partition extends Rect { h: number; look: 'haunt' | 'mirror' | ZooLook }
/** The same in the zoo: painted blocks, false adobe, glass in a frame, and bars. */
export type ZooLook = 'block' | 'adobe' | 'glass' | 'bars' | /** Corrugated iron on the docks. */ 'tin';
