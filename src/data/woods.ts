import type { Rect } from './level';

/** Part of a path, `r` metres wide to each side. */
export interface Spot { x: number; z: number; r: number }

/**
 * A level in the woods. Only what is listed here can be walked on. Everything else fills itself with trees, undergrowth and fire,
 * see src/assets/woods.ts, so the way through is all there is to lay out. All in metres.
 */
export interface Woods {
  /** Open grass where the level starts. It burns along its west, south and east sides. */
  field: Rect;
  /** The way through, as a chain of round spots joined by straight stretches. Clearings are wide spots. */
  trail: Spot[];
  /** More chains like it: dead ends, and open water beside the crossings. */
  spurs?: Spot[][];
  /** Shallow enough to wade. `r` is half the width. They run on under the trees. */
  creeks: { points: { x: number; z: number }[]; r: number }[];
  /** Deep, behind the entrance of the bridge. */
  river: Rect;
  /** Asphalt between the trees and the bridge. */
  highway: Rect;
  /** The middle of the bridge's threshold. It leaves the way it is turned, in degrees: 0 is +z and 90 is +x. */
  bridge: { x: number; z: number; turn: number };
}

/** How far below the banks a creek's bed and its water lie. */
export const CREEK = { bed: 0.35, water: 0.1 };
/** How far below the bridge the river flows. */
export const RIVER = 7;

const inRect = (r: Rect, x: number, z: number) => Math.min(x - r.x0, r.x1 - x, z - r.z0, r.z1 - z);

/** Metres inside a chain of spots. Below zero beside it. */
function inChain(chain: readonly Spot[], x: number, z: number): number {
  let best = -Infinity;
  for (let i = 0; i < chain.length; i++) {
    const a = chain[i], b = chain[i + 1] ?? a, dx = b.x - a.x, dz = b.z - a.z, long = dx * dx + dz * dz;
    const t = long ? Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / long)) : 0;
    // Most are further away than the best so far, which the square of the distance tells as well.
    const ex = x - a.x - dx * t, ez = z - a.z - dz * t, r = a.r + (b.r - a.r) * t, room = r - best;
    if (room > 0 && ex * ex + ez * ez < room * room) best = r - Math.sqrt(ex * ex + ez * ez);
  }
  return best;
}

/** Metres inside the ground that can be walked on. Below zero among the trees. */
export function insideWoods(woods: Woods, x: number, z: number): number {
  let best = Math.max(inRect(woods.field, x, z), inRect(woods.highway, x, z), inChain(woods.trail, x, z));
  for (const spur of woods.spurs ?? []) best = Math.max(best, inChain(spur, x, z));
  return best;
}

/** Metres inside the edge of the nearest creek. Below zero on dry ground. */
export function creekAt(woods: Woods | undefined, x: number, z: number): number {
  let best = -Infinity;
  for (const { points, r } of woods?.creeks ?? []) {
    for (let i = 0; i < points.length; i++) {
      const a = points[i], b = points[i + 1] ?? a, dx = b.x - a.x, dz = b.z - a.z, long = dx * dx + dz * dz;
      const t = long ? Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / long)) : 0;
      const ex = x - a.x - dx * t, ez = z - a.z - dz * t, room = r - best;
      if (room > 0 && ex * ex + ez * ez < room * room) best = r - Math.sqrt(ex * ex + ez * ez);
    }
  }
  return best;
}

/** Height of the ground that can be walked on: 0 everywhere but in the water. */
export function bedAt(woods: Woods, x: number, z: number): number {
  if (inRect(woods.highway, x, z) >= 0) return 0; // Creeks pass under the road.
  const t = Math.min(1, Math.max(0, (creekAt(woods, x, z) + 0.3) / 1.5));
  return -CREEK.bed * t * t * (3 - 2 * t);
}

/** Height of the ground anywhere. It rises a little under the trees, and drops into the river. */
export function groundIn(woods: Woods, x: number, z: number): number {
  const ease = (t: number) => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); };
  const bed = bedAt(woods, x, z), away = -insideWoods(woods, x, z);
  if (away <= 0) return bed;
  const dry = ease((-creekAt(woods, x, z) - 0.2) / 3), hump = 0.34 + 0.2 * Math.sin(x * 0.61 + Math.sin(z * 0.37) * 2) + 0.14 * Math.sin(z * 0.83 - x * 0.29);
  return bed + hump * ease(away / 4) * dry * ease((woods.river.x0 - x) / 4) - RIVER * ease(inRect(woods.river, x, z) / 5);
}
