import type { BuildingDef } from './level';

/**
 * Buildings of a poor mountain town. `size` is [width along the front, depth] in metres, porch, steps and awning included. `h` is the ridge or the top of the front wall.
 * `signs` has a name for each paint. src/assets/town.ts draws them.
 */
export interface TownDef { size: [number, number]; h: number; signs?: readonly string[] }

export const TOWN = {
  // Where people lived.
  trailer: { size: [14, 5.6], h: 3.6 },
  cabin: { size: [7, 11], h: 4.4 },
  house: { size: [10, 9], h: 4.9 },
  tallhouse: { size: [8.5, 9.5], h: 7.6 },
  burnthouse: { size: [10, 9], h: 3.2 },
  shed: { size: [3.6, 3], h: 2.7 },
  carport: { size: [4, 6], h: 2.6 },
  // Where they went.
  bar: { size: [14, 11], h: 4.6, signs: ['THE SLAG HEAP', "LONNIE'S TAP"] },
  stripclub: { size: [18, 13], h: 5.2, signs: ['THE VELVET LANTERN'] },
  gunstore: { size: [12, 10], h: 4.8, signs: ['HOLLOW POINT GUNS'] },
  liquor: { size: [13, 10], h: 4.8, signs: ['RIDGE LIQUOR'] },
  weedshop: { size: [10, 9], h: 4.6, signs: ['GREEN SEAM'] },
  burgers: { size: [15, 11], h: 5, signs: ["BIG DELL'S BURGERS"] },
  church: { size: [9, 15], h: 7 },
  storefront: { size: [9, 10], h: 5, signs: ['PAWN & LOAN', 'WASH & DRY', '', ''] },
} satisfies Record<string, TownDef>;

export type TownId = keyof typeof TOWN;
/** The way the front looks, in degrees: 0 is +z, toward the camera, and 90 is +x. */
export type Facing = 0 | 90 | 180 | -90;
/** How many colours and states of decay each has. */
export const PAINTS = 4;

/** A building for `buildings` of a level. `x`, `z` is its middle. `paint` runs from 0 to 3. */
export function town(look: TownId, x: number, z: number, facing: Facing = 0, paint = 0): BuildingDef {
  const { size: [wide, deep], h, signs }: TownDef = TOWN[look], across = facing === 90 || facing === -90, w = across ? deep : wide, d = across ? wide : deep;
  const sign = signs?.[paint % signs.length] || undefined;
  return { x0: x - w / 2, z0: z - d / 2, x1: x + w / 2, z1: z + d / 2, h, color: 0x8a8478, ...(sign && { sign }), look, facing, paint: paint % PAINTS };
}
