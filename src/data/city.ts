import type { BuildingDef } from './level';
import type { Facing } from './town';

/**
 * Buildings of the great city's center. `size` is [width along the front, depth] in metres and `h` the top of what the game's camera can see.
 * The skyscrapers above them are drawn by skyline() in src/assets/city.ts. `n` is how many versions there are, each with its own signs.
 */
export interface CityDef { size: [number, number]; h: number; n: number }

export const CITY = {
  // Luxury: tall glass, stone and a wall of light above the door.
  flagship: { size: [16, 12], h: 14, n: 4 },
  boutique: { size: [10, 12], h: 12, n: 4 },
  // Lobbies of the towers.
  lobby: { size: [18, 12], h: 14, n: 3 },
  grandhotel: { size: [14, 12], h: 14, n: 2 },
  // Pizza, souvenirs, a pharmacy and a camera shop, one LED screen on top of another.
  corner: { size: [9, 12], h: 12, n: 4 },
  // Nothing but screens from the first floor up.
  ledwall: { size: [12, 12], h: 14, n: 3 },
  // With a marquee that reaches over the pavement.
  theater: { size: [18, 13.5], h: 13, n: 4 },
  // Bare steel and concrete behind nets.
  steelframe: { size: [18, 12], h: 13, n: 3 },
  // For the side of the street that the camera looks over: roofs with their units, 3.8 m high.
  lowroof: { size: [14, 8], h: 3.8, n: 4 },
  // The foot of the tower that carries the news screen.
  newstower: { size: [18, 20], h: 14, n: 1 },
  // The dark mass behind the front of the network's studio, which src/assets/plaza.ts brings.
  studio: { size: [18, 16], h: 14, n: 1 },
} satisfies Record<string, CityDef>;

export type CityId = keyof typeof CITY;
export const isCity = (look: string | undefined): look is CityId => !!look && look in CITY;

/** A building for `buildings` of a level. `x`, `z` is its middle, and `facing` the way its front looks, in degrees: 0 is +z, toward the camera, and 90 is +x. */
export function city(look: CityId, x: number, z: number, facing: Facing = 0, paint = 0): BuildingDef {
  const { size: [wide, deep], h, n }: CityDef = CITY[look], across = facing === 90 || facing === -90, w = across ? deep : wide, d = across ? wide : deep;
  return { x0: x - w / 2, z0: z - d / 2, x1: x + w / 2, z1: z + d / 2, h, color: 0x5a5a60, look, facing, paint: paint % n };
}

/** The screen with the broadcast, measured from the manhole. It looks south. */
export const NEWS = { x: 0, y: 20, z: -45.4, w: 16, h: 9 };
/** The network, whose anchor is the boss. */
export const NETWORK = { name: 'PRIME NEWS 24', short: 'PN24' };
