import type { Rect } from './level';
import type { Shape } from './rink';

/**
 * The pier at the end of level 9, in metres from where its timber meets the shore: +x east onto the shore, +z toward the camera.
 * It runs west over the river from there. Heights count from its deck, which is as high as the yard and the top of the boat ramp.
 */
export interface Pier {
  name: string;
  x: number; z: number;
  /** All of it, with the yard, the ramp and the water round it. */
  lot: Rect;
}
type Spot = { x: number; z: number };

/** The river is this far below the deck. */
export const RIVER = -2.2;

export const PIER = {
  /** The long part, and the wider piece at its end over the river. They overlap, so that nobody is stopped where they meet. */
  trunk: { x0: -45, z0: -8, x1: 2, z1: 8 }, head: { x0: -62, z0: -9.6, x1: -38, z1: 9.6 },
  /** Once the boat has been dragged in, fire keeps everybody off its foot. */
  foot: -4.2,
  ramp: { x0: -14, z0: -17, x1: 2, z1: -10 },
  yard: { x0: 0, z0: -25, x1: 33, z1: 14 },
  /** Where he hauls himself out of the river. */
  climbs: { x: -14.5, z: -8 },
  /** Where the player lands. */
  start: { x: -5.4, z: 1.6 },
  /** The crane, how high its arm is, and where the arm comes down with its tip. */
  crane: { x: 18, z: -21, high: 15, over: { x: -58, z: -11.5 }, falls: { x: -51, z: -8.2 }, wide: 1.05 },
  /** Past here on the shore the level is left. */
  leave: 26, shore: { x0: 1, z0: -20, x1: 33, z1: 3 },
} as const;

const box = (x0: number, z0: number, x1: number, z1: number): Shape => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
export const DECKS: readonly Shape[] = [box(PIER.trunk.x0, PIER.trunk.z0, PIER.trunk.x1, PIER.trunk.z1), box(PIER.head.x0, PIER.head.z0, PIER.head.x1, PIER.head.z1)];

/** What is left of the deck once he has torn at it from below, from the shore outward. The channel in the middle is where the boat went through. The last one never goes. */
export const PIECES: readonly Shape[] = [
  [[-17.8, -8], [-9.8, -7.9], [-10.2, -3.1], [-17.4, -2.8]],
  [[-17.5, 3.0], [-9.9, 2.8], [-9.7, 7.9], [-17.9, 8]],
  [[-27.7, -7.9], [-19.6, -8], [-19.3, -2.9], [-27.4, -3.2]],
  [[-27.4, 2.8], [-19.4, 3.1], [-19.6, 8], [-27.8, 7.9]],
  [[-37.1, -8], [-29.5, -7.9], [-29.2, -3.1], [-36.9, -2.8]],
  [[-36.8, 3.1], [-29.3, 2.9], [-29.5, 8], [-37.2, 7.8]],
  [[-46.0, -9.6], [-38.9, -9.4], [-38.6, -3.0], [-45.8, -2.8]],
  [[-45.7, 2.9], [-38.7, 3.1], [-38.9, 9.5], [-46.1, 9.6]],
  [[-62, -9.6], [-47.9, -9.6], [-47.6, 9.6], [-62, 9.6]],
];
export const LAST = PIECES.length - 1;
/** The last piece tips over this edge, away from the shore. */
export const HINGE = -47.8;

/** From the edge of one piece to the next. The gaps are wider than those in the ice. */
export const JUMP = { near: 2.8, seconds: 0.58, far: 8.1, inside: 0.75, wide: 0.95 };

/** Half the length, half the width and the height of a container. Its length runs along x before it is turned by `rot` degrees. */
export const CRATE = { long: 3.05, wide: 1.22, high: 2.6 };
/** Containers on the pier. `top` stands on another one, and `falls` is where he pulls it down to. `shuts` come down across the foot of the pier as he arrives. */
export const CRATES: readonly { x: number; z: number; rot: number; tint: number; top?: true; falls?: { x: number; z: number; rot: number }; shuts?: true }[] = [
  // On the near side, or it would hide what happens on the ramp.
  { x: -3.6, z: 6.4, rot: -3, tint: 1 },
  { x: -22, z: -6.3, rot: 1, tint: 2 }, { x: -22, z: -6.3, rot: -1, tint: 0, top: true, falls: { x: -20.6, z: -0.4, rot: 24 } },
  { x: -30.5, z: -6.3, rot: 0, tint: 3 }, { x: -30.5, z: -6.3, rot: 1, tint: 1, top: true, falls: { x: -32.4, z: -0.6, rot: 80 } },
  { x: -40, z: -7.6, rot: 0, tint: 1 }, { x: -40, z: -7.6, rot: -2, tint: 2, top: true, falls: { x: -41.5, z: 0.4, rot: 66 } },
  { x: -14.6, z: 4.8, rot: 6, tint: 3 }, { x: -26.4, z: 4.6, rot: 84, tint: 0 }, { x: -50.5, z: 4.4, rot: -14, tint: 3 },
  { x: 7, z: -4.4, rot: 90, tint: 2, top: true, shuts: true, falls: { x: 0.4, z: -4.6, rot: 88 } }, { x: 7, z: 3, rot: 90, tint: 0, top: true, shuts: true, falls: { x: 0.6, z: 3, rot: 93 } },
];

/** Containers in the yard that stay where they are, `many` on top of each other. The first two carry those that he pulls down across the way. */
export const STACKS: readonly { x: number; z: number; rot: number; tint: number; many: number; solid?: true }[] = [
  { x: 7, z: -4.4, rot: 90, tint: 1, many: 1, solid: true }, { x: 7, z: 3, rot: 90, tint: 3, many: 1, solid: true },
  { x: 30, z: -23, rot: 90, tint: 0, many: 3 }, { x: 30, z: -16.6, rot: 91, tint: 2, many: 2 }, { x: 30, z: 0, rot: 89, tint: 1, many: 2 }, { x: 30, z: 6.4, rot: 90, tint: 3, many: 3 }, { x: 30, z: 12.8, rot: 92, tint: 0, many: 2 },
  { x: 8, z: -29, rot: 0, tint: 2, many: 2 }, { x: 14.4, z: -29, rot: 1, tint: 1, many: 3 }, { x: 20.8, z: -29, rot: -1, tint: 3, many: 2 }, { x: 27.2, z: -29.4, rot: 0, tint: 0, many: 3 }, { x: 16.5, z: 12.6, rot: 4, tint: 2, many: 1 }, { x: 36.5, z: -21, rot: 90, tint: 1, many: 3 }, { x: 36.5, z: 4, rot: 90, tint: 2, many: 3 },
];

export const pier = (name: string, x: number, z: number): Pier => ({ name, x, z, lot: { x0: x - 64, z0: z - 26, x1: x + 34, z1: z + 18 } });
export const inside = (r: { x0: number; z0: number; x1: number; z1: number }, o: Spot): boolean => o.x > r.x0 && o.x < r.x1 && o.z > r.z0 && o.z < r.z1;
