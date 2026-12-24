import type { Rect } from '../data/level';
import { distanceTo, type Collider } from './collision';

const NEIGHBOURS = [
  [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
  [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2],
] as const;

/**
 * A one metre grid holding the walking distance to the player from every open cell.
 * All zombies share it, so finding a way round a building costs the same for 1 or 50.
 */
export class NavGrid {
  readonly w: number;
  readonly h: number;
  private readonly blocked: Uint8Array;
  private readonly dist: Float32Array;
  private targetCell = -1;

  constructor(private readonly bounds: Rect, colliders: readonly Collider[], clearance = 0.45) {
    this.w = Math.ceil(bounds.x1 - bounds.x0);
    this.h = Math.ceil(bounds.z1 - bounds.z0);
    this.blocked = new Uint8Array(this.w * this.h);
    this.dist = new Float32Array(this.w * this.h).fill(Infinity);
    for (let i = 0; i < this.blocked.length; i++) {
      const x = this.cellX(i), z = this.cellZ(i);
      if (colliders.some((c) => distanceTo(c, x, z) < clearance)) this.blocked[i] = 1;
    }
  }

  private cellX(i: number) { return this.bounds.x0 + (i % this.w) + 0.5; }
  private cellZ(i: number) { return this.bounds.z0 + Math.floor(i / this.w) + 0.5; }

  private indexAt(x: number, z: number): number {
    const cx = Math.floor(x - this.bounds.x0), cz = Math.floor(z - this.bounds.z0);
    return cx < 0 || cz < 0 || cx >= this.w || cz >= this.h ? -1 : cz * this.w + cx;
  }

  /** Something that stood here is gone. `colliders` are the ones still standing. */
  open(gone: Collider, colliders: readonly Collider[], clearance = 0.45): void {
    for (let i = 0; i < this.blocked.length; i++) {
      const x = this.cellX(i), z = this.cellZ(i);
      if (this.blocked[i] && distanceTo(gone, x, z) < clearance && !colliders.some((c) => distanceTo(c, x, z) < clearance)) { this.blocked[i] = 0; this.targetCell = -1; }
    }
  }

  isOpen(x: number, z: number): boolean {
    const i = this.indexAt(x, z);
    return i >= 0 && !this.blocked[i];
  }

  /** Recomputes distances when the target has moved to another cell. */
  setTarget(x: number, z: number): void {
    const start = this.indexAt(x, z);
    if (start < 0 || start === this.targetCell) return;
    this.targetCell = start;
    this.dist.fill(Infinity);
    this.dist[start] = 0;
    const queue = [start];
    // Label-correcting search: close to Dijkstra on a uniform grid, without a heap.
    for (let q = 0; q < queue.length; q++) {
      const i = queue[q], cx = i % this.w, cz = (i / this.w) | 0;
      for (const [dx, dz, cost] of NEIGHBOURS) {
        const nx = cx + dx, nz = cz + dz;
        if (nx < 0 || nz < 0 || nx >= this.w || nz >= this.h) continue;
        const n = nz * this.w + nx;
        if (this.blocked[n]) continue;
        if (dx && dz && (this.blocked[cz * this.w + nx] || this.blocked[nz * this.w + cx])) continue;
        const d = this.dist[i] + cost;
        if (d < this.dist[n] - 1e-4) {
          this.dist[n] = d;
          queue.push(n);
        }
      }
    }
  }

  distanceAt(x: number, z: number): number {
    const i = this.indexAt(x, z);
    return i < 0 ? Infinity : this.dist[i];
  }

  /** Centre of the neighbouring cell that is closest to the target on foot. */
  nextStep(x: number, z: number): { x: number; z: number } | null {
    const i = this.indexAt(x, z);
    if (i < 0) return null;
    const cx = i % this.w, cz = (i / this.w) | 0;
    let best = this.blocked[i] ? Infinity : this.dist[i], at = -1;
    for (const [dx, dz] of NEIGHBOURS) {
      const nx = cx + dx, nz = cz + dz;
      if (nx < 0 || nz < 0 || nx >= this.w || nz >= this.h) continue;
      const n = nz * this.w + nx;
      if (dx && dz && (this.blocked[cz * this.w + nx] || this.blocked[nz * this.w + cx])) continue;
      if (this.dist[n] < best) { best = this.dist[n]; at = n; }
    }
    return at < 0 ? null : { x: this.cellX(at), z: this.cellZ(at) };
  }

  /** True when a body can walk the straight line between two points. */
  clearPath(x0: number, z0: number, x1: number, z1: number): boolean {
    const steps = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.5);
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      if (!this.isOpen(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t)) return false;
    }
    return true;
  }
}
