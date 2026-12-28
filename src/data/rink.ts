import type { Rect } from './level';

/**
 * The polar exhibit at the end of level 8, in metres from the middle of its frozen pool: +x east, +z toward the camera. Heights count from the ice.
 * The rail bridge of the zoo train crosses its back, and behind that stands the glass of the aquarium.
 */
export interface Rink {
  name: string;
  x: number; z: number;
  /** A box round the pool. */
  lot: Rect;
  /** Comes down behind the player, from side to side of the way in. */
  way: { x: number; z0: number; z1: number };
  /** Where a player who starts at the boss stands. */
  start: { x: number; z: number };
}
type Spot = { x: number; z: number };
export type Shape = readonly (readonly [x: number, z: number])[];

const W = 18, D = 11, CUT = 3.4;
/** The pool, and with it all the ice there is. Its corners run round the way every shape here does, so that the inside is on the same side of each edge. */
export const POOL: Shape = [[-W + CUT, -D], [W - CUT, -D], [W, -D + CUT], [W, D - CUT], [W - CUT, D], [-W + CUT, D], [-W, D - CUT], [-W, -D + CUT]];

export const RINK = {
  half: { x: W, z: D },
  way: { x: -W, z0: 3, z1: 7.6 },
  start: { x: -14.5, z: 5.3 },
  /** The rails: their middle, how high their top is, how far the bridge goes to both sides. `falls` is the part that comes down, and it lands with its middle on the ice. */
  bridge: { z: -8, y: 5.2, to: 24, wide: 2.2, falls: { x0: -12, x1: 9 } },
  /** Trestles that carry it. The two in the middle can be run down. */
  trestles: [{ x: -13.5, z: -8 }, { x: -4.5, z: -8 }, { x: 4.5, z: -8 }, { x: 13.5, z: -8 }], trestle: 0.95, weak: [1, 2],
  /** Fake icebergs, each as thick as its radius and higher than he is. Every one stands on a slab of its own once the ice is in pieces. */
  bergs: [{ x: -12.6, z: -2.2 }, { x: -4.2, z: 6.4 }, { x: 4.8, z: -1.9 }, { x: 13.2, z: 4.4 }, { x: 13.6, z: -3.2 }], berg: 1.35,
  /** Where he comes to rest, his back to the glass. */
  rest: { x: 8.6, z: -9.2 },
  glass: { z: -13, x0: -15, x1: 15, high: 7.5 },
} as const;

/** What is left of the ice after the train has gone through it. */
export const SLABS: readonly Shape[] = [
  [[-16.9, -5.6], [-10.4, -6.2], [-9.4, -1.6], [-10.2, 1.2], [-17.2, 0.6]],
  [[-8.2, -5.0], [-3.0, -5.8], [-1.0, -4.2], [-1.4, 0.9], [-7.9, 1.6]],
  [[0.9, -4.5], [6.6, -5.6], [8.1, -3.4], [7.9, 1.0], [0.5, 1.4]],
  [[9.9, -5.9], [16.6, -5.4], [17.2, 0.2], [12.4, 1.1], [9.8, 0.4]],
  [[-17.2, 2.7], [-10.6, 3.2], [-9.0, 7.0], [-10.2, 10.1], [-14.4, 10.3], [-17.2, 7.4]],
  [[-8.1, 3.6], [-1.9, 2.9], [-0.6, 6.0], [-1.6, 10.2], [-7.9, 10.0]],
  [[0.4, 3.4], [7.2, 3.0], [8.6, 6.6], [7.4, 10.2], [0.5, 10.0]],
  [[9.6, 2.6], [12.6, 2.2], [17.2, 2.2], [17.2, 7.4], [14.4, 10.2], [9.5, 10.0]],
];
export const middle = (s: Shape): Spot => ({ x: s.reduce((n, [x]) => n + x, 0) / s.length, z: s.reduce((n, [, z]) => n + z, 0) / s.length });
export const SLAB_MIDDLES: readonly Spot[] = SLABS.map(middle);

/** Metres a spot lies outside of a shape, below zero inside of it. */
export function outside(s: Shape, x: number, z: number): number {
  let most = -Infinity;
  for (let i = 0; i < s.length; i++) {
    const [ax, az] = s[i], [bx, bz] = s[(i + 1) % s.length], ex = bx - ax, ez = bz - az, long = Math.hypot(ex, ez);
    most = Math.max(most, ((x - ax) * ez - (z - az) * ex) / long);
  }
  return most;
}
/** The nearest spot at least `inset` metres inside a shape. */
export function into(s: Shape, x: number, z: number, inset: number): Spot {
  for (let turn = 0; turn < 12; turn++) {
    let worst = 1e-4, nx = 0, nz = 0;
    for (let i = 0; i < s.length; i++) {
      const [ax, az] = s[i], [bx, bz] = s[(i + 1) % s.length], ex = bx - ax, ez = bz - az, long = Math.hypot(ex, ez), d = ((x - ax) * ez - (z - az) * ex) / long + inset;
      if (d > worst) { worst = d; nx = ez / long; nz = -ex / long; }
    }
    if (worst <= 1e-4) break;
    x -= nx * worst; z -= nz * worst;
  }
  return { x, z };
}
/** Metres from a spot inside a shape to its edge, straight along a way. */
export function toEdge(s: Shape, x: number, z: number, dx: number, dz: number): number {
  let least = Infinity;
  for (let i = 0; i < s.length; i++) {
    const [ax, az] = s[i], [bx, bz] = s[(i + 1) % s.length], ex = bx - ax, ez = bz - az, out = dx * ez - dz * ex;
    if (out > 1e-6) least = Math.min(least, -((x - ax) * ez - (z - az) * ex) / out);
  }
  return Math.max(0, least);
}

/** From the edge of the ice to the next slab. */
export const HOP = {
  /** A dodge is a jump if the edge is this near in that direction. Farther away it is a roll, which stops at the edge. */
  near: 2.6,
  seconds: 0.56, high: 1.05, /** Metres at most from where the player stands. */ far: 7.4, /** Metres past the edge it lands. */ inside: 0.75, /** Radians the stick may be off. */ wide: 0.95,
};

export function rink(name: string, x: number, z: number): Rink {
  const { way, start } = RINK;
  return { name, x, z, lot: { x0: x - W, z0: z - D, x1: x + W, z1: z + D }, way: { x: x + way.x, z0: z + way.z0, z1: z + way.z1 }, start: { x: x + start.x, z: z + start.z } };
}
