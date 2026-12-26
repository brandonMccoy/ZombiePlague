/** Where everything of the gas station at the end of level 4 stands, in metres from the middle of the store front: +x right, +z toward the camera. */
export interface Point { x: number; z: number }

export const DOORWAY = { x0: -1.3, x1: 1.3 };
/** The pump that still works, and the wreck. Each stands on an island of concrete, across and deep. */
export const PUMP: Point = { x: 6, z: 6.5 }, WRECK: Point = { x: -7, z: 6.5 }, ISLAND = { w: 2.6, d: 1.1, h: 0.15 };
export const MANHOLE: Point = { x: 9.2, z: 6.9 };
/** Where the hose leaves the pump, and its way out. */
export const SOCKET = { x: PUMP.x + 0.32, y: 0.55, z: PUMP.z + 0.33 };
/** The hole that takes in the pump and the manhole: its middle, half its width and half its depth. Its ragged edge is worked out alike in art/station.py. */
export const PIT = { x: 7.4, z: 6.7, rx: 3.1, rz: 2.3, bottom: -4 };

/** The edge of the hole at an angle, as a share of PIT.rx and PIT.rz. */
export const ragged = (t: number): number => 1 + 0.1 * Math.sin(3 * t + 1) + 0.06 * Math.sin(5 * t + 2.2) + 0.035 * Math.sin(9 * t);
/** The edge of the hole, all the way round. */
export const HOLE: Point[] = Array.from({ length: 44 }, (_, i) => { const t = (i / 44) * Math.PI * 2, k = ragged(t); return { x: PIT.x + Math.cos(t) * PIT.rx * k, z: PIT.z + Math.sin(t) * PIT.rz * k }; });
/** How far a point is past the edge of the hole: below 1 inside, 1 on the edge. */
export const overHole = (x: number, z: number): number => { const u = (x - PIT.x) / PIT.rx, v = (z - PIT.z) / PIT.rz; return Math.hypot(u, v) / ragged(Math.atan2(v, u)); };
