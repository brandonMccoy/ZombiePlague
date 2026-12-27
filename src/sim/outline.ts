import { PLAYER } from '../data/player';
import { floorOf, type LevelDef, type Rect } from '../data/level';
import { distanceTo, type Collider } from './collision';

/** Metres between the points where the ground is measured. */
const GRID = 0.5;
/** Metres a line may stray from what was measured, so a straight wall is one line. */
const STRAY = 0.12;
/** Things smaller than this, in metres to each side, are not worth a line. */
export const SMALL = 0.8;
/** Metres around the player in which the nearest open point is looked for. */
const NEAR = 2;

/** One closed line. The ground lies inside of it, or outside if it goes round an `island`. */
export interface Loop { points: { x: number; z: number }[]; island: boolean }

const reach = (c: Collider) => (c.kind === 'circle' ? c.r : c.kind === 'box' ? Math.hypot(c.hx, c.hz) : Infinity);
const counts = (c: Collider) => !c.air && (c.kind === 'woods' || (c.kind === 'circle' ? c.r : Math.max(c.hx, c.hz)) >= SMALL);

/** The part of the map that belongs to one floor. A level without floors is all one. */
export function strip({ bounds: b, storeys, boss }: LevelDef, floor: number): Rect {
  if (storeys) return { ...b, x0: b.x0 + floor * storeys.pitch, x1: Math.min(b.x1, b.x0 + (floor + 1) * storeys.pitch) };
  // The bridge of a boss is built during the fight. Only its first metres are measured.
  return boss ? { ...b, x1: boss.x + 4 } : b;
}

/** One floor, measured on a grid. Holds metres of room for the player's middle at each point, below zero where they cannot be. */
class Sheet {
  readonly w: number;
  readonly h: number;
  private readonly room: Float32Array;
  private readonly reached: Uint8Array;

  constructor(private readonly area: Rect, colliders: Iterable<Collider>) {
    this.w = Math.floor((area.x1 - area.x0) / GRID) + 1;
    this.h = Math.floor((area.z1 - area.z0) / GRID) + 1;
    this.room = new Float32Array(this.w * this.h).fill(1);
    this.reached = new Uint8Array(this.w * this.h);
    for (const c of colliders) {
      const r = reach(c) + PLAYER.radius + 1;
      const [i0, i1] = this.span(c.x - r - area.x0, c.x + r - area.x0, this.w), [j0, j1] = this.span(c.z - r - area.z0, c.z + r - area.z0, this.h);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const at = j * this.w + i;
        // Where there is no room already, less of it changes nothing.
        if (this.room[at] > -1) this.room[at] = Math.min(this.room[at], distanceTo(c, area.x0 + i * GRID, area.z0 + j * GRID) - PLAYER.radius);
      }
    }
  }

  private span(from: number, to: number, size: number): [number, number] { return [Math.max(0, Math.ceil(from / GRID)), Math.min(size - 1, Math.floor(to / GRID))]; }

  /** The open point nearest to a spot, or -1. */
  private nearest(x: number, z: number): number {
    const [i0, i1] = this.span(x - NEAR - this.area.x0, x + NEAR - this.area.x0, this.w), [j0, j1] = this.span(z - NEAR - this.area.z0, z + NEAR - this.area.z0, this.h);
    let best = -1, least = NEAR;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const d = Math.hypot(this.area.x0 + i * GRID - x, this.area.z0 + j * GRID - z);
      if (d < least && this.room[j * this.w + i] > 0) { least = d; best = j * this.w + i; }
    }
    return best;
  }

  /** Whether the player can get to a spot from where they have been. */
  has(x: number, z: number): boolean { const at = this.nearest(x, z); return at < 0 || !!this.reached[at]; }

  /** Marks all that can be walked to from a spot. */
  flood(x: number, z: number): void {
    const from = this.nearest(x, z), { w, room, reached } = this;
    if (from < 0 || reached[from]) return;
    const open = [from];
    reached[from] = 1;
    const go = (at: number) => { if (room[at] > 0 && !reached[at]) { reached[at] = 1; open.push(at); } };
    for (let at = open.pop(); at !== undefined; at = open.pop()) {
      const i = at % w;
      if (i > 0) go(at - 1);
      if (i < w - 1) go(at + 1);
      if (at >= w) go(at - w);
      if (at < room.length - w) go(at + w);
    }
  }

  /** The edges of what was reached, by marching squares. */
  loops(): Loop[] {
    const { w, h, room, reached, area } = this, wide = w + 2;
    const value = (i: number, j: number) => { if (i < 0 || j < 0 || i >= w || j >= h) return -0.05; const at = j * w + i, v = room[at]; return reached[at] ? v : Math.min(-0.01, -Math.abs(v)); };
    // Every step of a line leads from one side of a square to another, with the ground always on the same hand. Sides are numbered by the point they start at.
    const next = new Map<number, number>();
    for (let j = -1; j < h; j++) for (let i = -1; i < w; i++) {
      const kind = Number(value(i, j) > 0) + Number(value(i + 1, j) > 0) * 2 + Number(value(i + 1, j + 1) > 0) * 4 + Number(value(i, j + 1) > 0) * 8;
      if (kind === 0 || kind === 15) continue;
      const at = (j + 1) * wide + i + 1, T = at * 2, L = at * 2 + 1, B = (at + wide) * 2, R = (at + 1) * 2 + 1;
      const steps: Record<number, number[]> = { 1: [L, T], 2: [T, R], 3: [L, R], 4: [R, B], 5: [L, T, R, B], 6: [T, B], 7: [L, B], 8: [B, L], 9: [B, T], 10: [T, R, B, L], 11: [B, R], 12: [R, L], 13: [R, T], 14: [T, L] };
      const s = steps[kind];
      for (let k = 0; k < s.length; k += 2) next.set(s[k], s[k + 1]);
    }
    const spot = (side: number) => {
      const at = side >> 1, i = (at % wide) - 1, j = Math.floor(at / wide) - 1, down = side & 1, a = value(i, j), b = down ? value(i, j + 1) : value(i + 1, j), t = a / (a - b);
      return { x: area.x0 + (i + (down ? 0 : t)) * GRID, z: area.z0 + (j + (down ? t : 0)) * GRID };
    };
    const out: Loop[] = [];
    for (const start of next.keys()) {
      const points: Loop['points'] = [];
      for (let side: number | undefined = start; side !== undefined;) { const to: number | undefined = next.get(side); if (to === undefined) break; points.push(spot(side)); next.delete(side); side = to; }
      if (points.length < 3) continue;
      const area2 = points.reduce((sum, a, i) => { const b = points[(i + 1) % points.length]; return sum + a.x * b.z - b.x * a.z; }, 0);
      out.push({ points: straighten(points), island: area2 > 0 });
    }
    return out;
  }
}

/** Leaves out every point of a closed line that lies on the way between others. */
function straighten(points: Loop['points']): Loop['points'] {
  const n = points.length, keep = new Uint8Array(n + 1), at = (i: number) => points[i % n];
  let far = 0, most = 0;
  points.forEach((p, i) => { const d = Math.hypot(p.x - points[0].x, p.z - points[0].z); if (d > most) { most = d; far = i; } });
  keep[0] = keep[far] = 1;
  const parts: [number, number][] = [[0, far], [far, n]];
  for (let part = parts.pop(); part; part = parts.pop()) {
    const [from, to] = part, a = at(from), b = at(to), dx = b.x - a.x, dz = b.z - a.z, long = Math.hypot(dx, dz);
    let worst = STRAY, split = -1;
    for (let i = from + 1; i < to; i++) {
      const p = at(i), d = long > 1e-6 ? Math.abs((p.x - a.x) * dz - (p.z - a.z) * dx) / long : Math.hypot(p.x - a.x, p.z - a.z);
      if (d > worst) { worst = d; split = i; }
    }
    if (split >= 0) { keep[split] = 1; parts.push([from, split], [split, to]); }
  }
  return points.filter((_, i) => keep[i]);
}

/**
 * The edges of all the ground the player can walk to, as lines, for the map. Gaps nobody fits through and yards nobody gets into are left out.
 * What stands there from the start is part of the lines. What comes later, such as a gate that falls shut or a thrown car, is in `loose`. Bodies that come later are not.
 */
export class Outline {
  /** Goes up whenever the lines have changed. */
  version = 0;
  loose: Collider[] = [];
  /** What the lines go round, and where it stood when they were drawn. */
  private fixed: Map<Collider, number>;
  private readonly sheets = new Map<number, { sheet: Sheet; loops: Loop[] }>();
  private readonly visited = new Map<number, { x: number; z: number }[]>();

  constructor(private readonly level: LevelDef, private readonly colliders: readonly Collider[]) {
    this.fixed = new Map(colliders.filter(counts).map((c) => [c, c.x + c.z]));
  }

  /** The player stands here. */
  update(x: number, z: number): void {
    const now = new Set(this.colliders), stands = [...this.fixed].filter(([c, at]) => now.has(c) && c.x + c.z === at);
    if (stands.length < this.fixed.size) { this.fixed = new Map(stands); this.sheets.clear(); this.version++; }
    this.loose = this.colliders.filter((c) => !this.fixed.has(c) && c.surface !== 'flesh' && counts(c));
    const floor = floorOf(this.level, x), area = strip(this.level, floor), seen = this.visited.get(floor) ?? [];
    if (x > area.x1) return; // Out on the bridge.
    if (seen.length && this.sheet(floor).sheet.has(x, z)) return;
    this.visited.set(floor, [...seen, { x, z }]);
    this.sheets.delete(floor);
    this.version++;
  }

  loops(floor: number): Loop[] { return this.sheet(floor).loops; }

  private sheet(floor: number): { sheet: Sheet; loops: Loop[] } {
    let made = this.sheets.get(floor);
    if (!made) {
      const area = strip(this.level, floor), near = (c: Collider) => { const r = reach(c) + 2; return c.x + r > area.x0 && c.x - r < area.x1; };
      const sheet = new Sheet(area, [...this.fixed.keys()].filter(near));
      for (const s of this.visited.get(floor) ?? []) sheet.flood(s.x, s.z);
      this.sheets.set(floor, (made = { sheet, loops: sheet.loops() }));
    }
    return made;
  }
}
