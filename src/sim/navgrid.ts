import type { Rect } from '../data/level';
import { distanceTo, type Collider } from './collision';

/** The straight ones first. */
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
  /** Which of the 8 neighbours each cell leads to, one bit each. */
  private readonly links: Uint8Array;
  /** How far apart in the lists each of the 8 neighbours is. */
  private readonly step: Int32Array;
  private readonly queues: Int32Array[];
  /** The same spot on the other floor a ramp belongs to, or -1. */
  private readonly twin: Int32Array;
  private targetCell = -1;

  constructor(private readonly bounds: Rect, colliders: readonly Collider[], clearance = 0.45, ramps: readonly (Rect & { copy: number })[] = []) {
    this.w = Math.ceil(bounds.x1 - bounds.x0);
    this.h = Math.ceil(bounds.z1 - bounds.z0);
    this.blocked = new Uint8Array(this.w * this.h);
    this.dist = new Float32Array(this.w * this.h).fill(Infinity);
    this.links = new Uint8Array(this.w * this.h);
    this.step = Int32Array.from(NEIGHBOURS, ([dx, dz]) => dz * this.w + dx);
    this.queues = [0, 1, 2].map(() => new Int32Array(this.w * this.h));
    for (const c of colliders) {
      // Only the cells this one could reach.
      const r = (c.kind === 'woods' ? Infinity : c.kind === 'circle' ? c.r : Math.hypot(c.hx, c.hz)) + clearance + 1, from = (v: number) => Math.max(0, Math.floor(v - r));
      for (let cz = from(c.z - bounds.z0); cz < Math.min(this.h, c.z - bounds.z0 + r); cz++) for (let cx = from(c.x - bounds.x0); cx < Math.min(this.w, c.x - bounds.x0 + r); cx++) {
        const i = cz * this.w + cx;
        if (!this.blocked[i] && distanceTo(c, this.cellX(i), this.cellZ(i)) < clearance) this.blocked[i] = 1;
      }
    }
    this.twin = new Int32Array(this.w * this.h).fill(-1);
    for (const r of ramps) for (let i = 0; i < this.twin.length; i++) {
      const x = this.cellX(i), z = this.cellZ(i);
      if (x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1) this.twin[i] = this.indexAt(x + r.copy, z);
    }
    this.link();
  }

  private cellX(i: number) { return this.bounds.x0 + (i % this.w) + 0.5; }
  private cellZ(i: number) { return this.bounds.z0 + Math.floor(i / this.w) + 0.5; }

  private indexAt(x: number, z: number): number {
    const cx = Math.floor(x - this.bounds.x0), cz = Math.floor(z - this.bounds.z0);
    return cx < 0 || cz < 0 || cx >= this.w || cz >= this.h ? -1 : cz * this.w + cx;
  }

  /** Something that stood here is gone. `colliders` are the ones still standing. */
  open(gone: Collider, colliders: readonly Collider[], clearance = 0.45): void {
    const at = this.around(gone, clearance), { blocked } = this;
    let changed = false;
    for (let cz = at.z0; cz < at.z1; cz++) for (let cx = at.x0; cx < at.x1; cx++) {
      const i = cz * this.w + cx, x = this.cellX(i), z = this.cellZ(i);
      if (blocked[i] && distanceTo(gone, x, z) < clearance && !colliders.some((c) => distanceTo(c, x, z) < clearance)) { blocked[i] = 0; changed = true; }
    }
    if (changed) { this.targetCell = -1; this.link(at); }
  }

  /** Something came to stand here. */
  shut(by: Collider, clearance = 0.45): void {
    const at = this.around(by, clearance), { blocked } = this;
    let changed = false;
    for (let cz = at.z0; cz < at.z1; cz++) for (let cx = at.x0; cx < at.x1; cx++) {
      const i = cz * this.w + cx;
      if (!blocked[i] && distanceTo(by, this.cellX(i), this.cellZ(i)) < clearance) { blocked[i] = 1; changed = true; }
    }
    if (changed) { this.targetCell = -1; this.link(at); }
  }

  /** The columns and rows of cells that something may reach. */
  private around(c: Collider, clearance: number): Rect {
    const { bounds, w, h } = this, r = (c.kind === 'woods' ? Infinity : c.kind === 'circle' ? c.r : Math.hypot(c.hx, c.hz)) + clearance + 1;
    const x = c.x - bounds.x0, z = c.z - bounds.z0;
    return { x0: Math.max(0, Math.floor(x - r)), z0: Math.max(0, Math.floor(z - r)), x1: Math.min(w, Math.ceil(x + r)), z1: Math.min(h, Math.ceil(z + r)) };
  }

  /** Several things came to stand here at once. */
  shutAll(list: readonly Collider[], clearance = 0.45): void {
    for (const c of list) {
      const r = (c.kind === 'woods' ? Infinity : c.kind === 'circle' ? c.r : Math.hypot(c.hx, c.hz)) + clearance + 1, from = (v: number) => Math.max(0, Math.floor(v - r));
      for (let cz = from(c.z - this.bounds.z0); cz < Math.min(this.h, c.z - this.bounds.z0 + r); cz++) for (let cx = from(c.x - this.bounds.x0); cx < Math.min(this.w, c.x - this.bounds.x0 + r); cx++) {
        const i = cz * this.w + cx;
        if (!this.blocked[i] && distanceTo(c, this.cellX(i), this.cellZ(i)) < clearance) this.blocked[i] = 1;
      }
    }
    this.targetCell = -1;
    this.link();
  }

  isOpen(x: number, z: number): boolean {
    const i = this.indexAt(x, z);
    return i >= 0 && !this.blocked[i];
  }

  /** The walking distance to one spot from every cell, kept apart from the player's. */
  distancesTo(x: number, z: number): (x: number, z: number) => number {
    this.setTarget(x, z);
    const kept = this.dist.slice();
    return (px, pz) => kept[this.indexAt(px, pz)] ?? Infinity;
  }

  /**
   * Recomputes distances when the target has moved to another cell.
   * A target squeezed in where no path goes, such as between two parked cars, is led to from the open cells it can see. `sight` is how far it sees in a direction.
   */
  setTarget(x: number, z: number, sight?: (dx: number, dz: number) => number): void {
    const start = this.indexAt(x, z);
    if (start < 0 || start === this.targetCell) return;
    this.targetCell = start;
    const { dist, links, step, twin, blocked } = this;
    dist.fill(Infinity);
    dist[start] = 0;
    // Every step is at least 1 long, so cells within the same metre cannot improve each other. Going metre by metre settles each cell once.
    let [now, next, after] = this.queues, many = 1, soon = 0, later = 0;
    now[0] = start;
    if (this.blocked[start] && sight) for (const i of this.seen(x, z, sight)) { dist[i] = 0; now[many++] = i; }
    if (twin[start] >= 0 && !blocked[twin[start]]) { dist[twin[start]] = 0; now[many++] = twin[start]; }
    for (let metre = 0; many || soon || later; metre++) {
      for (let q = 0; q < many; q++) {
        const i = now[q], from = dist[i];
        if (from < metre) continue; // Reached by a shorter way since, and done.
        const open = links[i];
        for (let n = 0; n < 8; n++) {
          if (!(open & (1 << n))) continue;
          const to = i + step[n], d = from + (n < 4 ? 1 : Math.SQRT2);
          if (d >= dist[to] - 1e-4) continue;
          dist[to] = d;
          if (d < metre + 2) next[soon++] = to; else after[later++] = to;
          // Whoever is on a ramp is on both of its floors.
          const same = twin[to];
          if (same < 0 || blocked[same] || dist[same] <= d) continue;
          dist[same] = d;
          if (d < metre + 2) next[soon++] = same; else after[later++] = same;
        }
      }
      [now, next, after] = [next, after, now];
      many = soon; soon = later; later = 0;
    }
  }

  /** The nearest open cell each way, within a car's length. */
  private seen(x: number, z: number, sight: (dx: number, dz: number) => number): Set<number> {
    const found = new Set<number>();
    for (let a = 0; a < 48; a++) {
      const dx = Math.sin((a * Math.PI) / 24), dz = Math.cos((a * Math.PI) / 24), far = Math.min(5, sight(dx, dz));
      for (let d = 0.25; d < far; d += 0.25) {
        const i = this.indexAt(x + dx * d, z + dz * d);
        if (i >= 0 && !this.blocked[i]) { found.add(i); break; }
      }
    }
    return found;
  }

  /** Notes which neighbours can be walked to from a cell. Never across the corner of something solid. Only cells in and next to `at`, if that is all that changed. */
  private link(at?: Rect): void {
    const { w, h, blocked } = this;
    const x0 = Math.max(0, (at?.x0 ?? 0) - 1), x1 = Math.min(w, (at?.x1 ?? w) + 1), z0 = Math.max(0, (at?.z0 ?? 0) - 1), z1 = Math.min(h, (at?.z1 ?? h) + 1);
    for (let cz = z0; cz < z1; cz++) for (let cx = x0; cx < x1; cx++) {
      const i = cz * w + cx;
      let open = 0;
      if (!blocked[i]) NEIGHBOURS.forEach(([dx, dz], n) => {
        const nx = cx + dx, nz = cz + dz;
        if (nx < 0 || nz < 0 || nx >= w || nz >= h || blocked[nz * w + nx]) return;
        if (dx && dz && (blocked[cz * w + nx] || blocked[nz * w + cx])) return;
        open |= 1 << n;
      });
      this.links[i] = open;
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
