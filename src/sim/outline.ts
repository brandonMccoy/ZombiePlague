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

/** From which side to which a line crosses a square, for each choice of corners with ground: 0 is the top, 1 the right, 2 the bottom and 3 the left. */
const WAYS: readonly (readonly number[])[] = [[], [3, 0], [0, 1], [3, 1], [1, 2], [3, 0, 1, 2], [0, 2], [3, 2], [2, 3], [2, 0], [0, 1, 2, 3], [2, 1], [1, 3], [1, 0], [0, 3], []];
const side = (which: number, T: number, R: number, B: number, L: number) => (which === 0 ? T : which === 1 ? R : which === 2 ? B : L);

/** Something the lines go round, and where it stood when they were drawn. */
interface Stand { c: Collider; x: number; z: number; r: number }
type Box = [number, number, number, number];

/** One floor, measured on a grid. Holds metres of room for the player's middle at each point, below zero where they cannot be. */
class Sheet {
  readonly w: number;
  readonly h: number;
  private readonly room: Float32Array;
  private readonly reached: Uint8Array;

  constructor(private readonly area: Rect, colliders: Iterable<Stand>) {
    this.w = Math.floor((area.x1 - area.x0) / GRID) + 1;
    this.h = Math.floor((area.z1 - area.z0) / GRID) + 1;
    this.room = new Float32Array(this.w * this.h).fill(1);
    this.reached = new Uint8Array(this.w * this.h);
    for (const o of colliders) this.take(o, this.box(o));
  }

  /** The points a thing has any say in, as the first and last column and the first and last row. */
  private box({ x, z, r }: { x: number; z: number; r: number }): Box {
    const { area } = this;
    r += PLAYER.radius + 1;
    return [...this.span(x - r - area.x0, x + r - area.x0, this.w), ...this.span(z - r - area.z0, z + r - area.z0, this.h)];
  }

  /** Takes away the room that something stands in, as far as it lies in a box. */
  private take({ c, ...at }: Stand, [i0, i1, j0, j1]: Box): void {
    const { area, room, w } = this, own = this.box(at);
    i0 = Math.max(i0, own[0]); i1 = Math.min(i1, own[1]); j0 = Math.max(j0, own[2]); j1 = Math.min(j1, own[3]);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const at = j * w + i;
      // Where there is no room already, less of it changes nothing.
      if (room[at] > -1) room[at] = Math.min(room[at], distanceTo(c, area.x0 + i * GRID, area.z0 + j * GRID) - PLAYER.radius);
    }
  }

  /** Something is gone, and only `left` still stand. Measures again just where it was. Nothing counts as reached any more. */
  free(gone: Stand, left: readonly Stand[]): void {
    const box = this.box(gone), [i0, i1, j0, j1] = box;
    for (let j = j0; j <= j1; j++) this.room.fill(1, j * this.w + i0, Math.max(j * this.w + i0, j * this.w + i1 + 1));
    for (const o of left) this.take(o, box);
    this.reached.fill(0);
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
    // The room at every point, with one more row of points on each side. Below zero wherever nobody gets to.
    const level = new Float64Array(wide * (h + 2)).fill(-0.05);
    for (let j = 0, at = 0; j < h; j++) for (let i = 0; i < w; i++, at++) level[(j + 1) * wide + i + 1] = reached[at] ? room[at] : Math.min(-0.01, -Math.abs(room[at]));
    // Every step of a line leads from one side of a square to another, with the ground always on the same hand. Sides are numbered by the point they start at.
    const next = new Map<number, number>();
    for (let j = 0; j <= h; j++) for (let i = 0; i <= w; i++) {
      const at = j * wide + i, kind = (level[at] > 0 ? 1 : 0) + (level[at + 1] > 0 ? 2 : 0) + (level[at + wide + 1] > 0 ? 4 : 0) + (level[at + wide] > 0 ? 8 : 0);
      if (kind === 0 || kind === 15) continue;
      const T = at * 2, L = at * 2 + 1, B = (at + wide) * 2, R = (at + 1) * 2 + 1;
      const s = WAYS[kind];
      for (let k = 0; k < s.length; k += 2) next.set(side(s[k], T, R, B, L), side(s[k + 1], T, R, B, L));
    }
    const spot = (side: number) => {
      const at = side >> 1, i = (at % wide) - 1, j = Math.floor(at / wide) - 1, down = side & 1, a = level[at], b = level[at + (down ? wide : 1)], t = a / (a - b);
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
  /** What the lines go round. */
  private fixed: Stand[];
  /** Everything that stood there at the last look. */
  private last: Collider[];
  /** Measured floors. Without lines, something has changed since they were drawn. */
  private readonly sheets = new Map<number, { sheet: Sheet; loops: Loop[] | null }>();
  private readonly visited = new Map<number, { x: number; z: number }[]>();

  constructor(private readonly level: LevelDef, private readonly colliders: readonly Collider[]) {
    this.fixed = colliders.filter(counts).map((c) => ({ c, x: c.x, z: c.z, r: reach(c) }));
    this.last = [...colliders];
    // Measured now, while the level loads, or the first step onto a floor would stop the game.
    for (let floor = 0; floor < (level.storeys?.decks.length ?? 1); floor++) this.sheets.set(floor, { sheet: new Sheet(strip(level, floor), this.fixed), loops: null });
  }

  /** The player stands here. */
  update(x: number, z: number): void {
    this.look();
    const floor = floorOf(this.level, x), seen = this.visited.get(floor);
    if (x > strip(this.level, floor).x1) return; // Out on the bridge.
    if (seen && this.drawn(floor).sheet.has(x, z)) return;
    if (seen) seen.push({ x, z }); else this.visited.set(floor, [{ x, z }]);
    this.sheets.get(floor)!.loops = null;
    this.version++;
  }

  /** Looks for what has come, gone or moved. Nearly always that is nothing. */
  private look(): void {
    const { colliders, last } = this, stood = ({ c, x, z }: Stand) => c.x === x && c.z === z;
    if (last.length === colliders.length && last.every((c, i) => c === colliders[i]) && this.fixed.every(stood)) return;
    this.last = [...colliders];
    const now = new Set(colliders), left: Stand[] = [], gone: Stand[] = [];
    for (const o of this.fixed) (now.has(o.c) && stood(o) ? left : gone).push(o);
    if (gone.length) {
      this.fixed = left;
      for (const made of this.sheets.values()) { for (const o of gone) made.sheet.free(o, left); made.loops = null; }
      this.version++;
    }
    const fixed = new Set(left.map((o) => o.c));
    this.loose = colliders.filter((c) => !fixed.has(c) && c.surface !== 'flesh' && counts(c));
  }

  loops(floor: number): Loop[] { return this.drawn(floor).loops; }

  private drawn(floor: number): { sheet: Sheet; loops: Loop[] } {
    const made = this.sheets.get(floor)!;
    if (!made.loops) {
      for (const s of this.visited.get(floor) ?? []) made.sheet.flood(s.x, s.z);
      made.loops = made.sheet.loops();
    }
    return made as { sheet: Sheet; loops: Loop[] };
  }
}
