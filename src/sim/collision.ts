import { CAROUSEL, COASTER, SWINGS } from '../data/park';
import { shutIn, type LevelDef, type Rect } from '../data/level';
import { MARQUEE } from '../data/marquee';
import { insideWoods } from '../data/woods';
import { PROPS, type PropDef, type Surface } from '../data/props';
import { DEN } from '../data/ratden';
import { DEN_GATE, DOME, ENCLOSURE, RAILS, rimAt } from '../data/zoogear';
import { rad } from './math';

interface Shape { x: number; z: number; /** Bullets pass over low shapes. */ low: boolean; surface: Surface; /** A drop: bullets that get here are gone. */ air?: true }
export interface BoxCollider extends Shape { kind: 'box'; hx: number; hz: number; cos: number; sin: number }
export interface CircleCollider extends Shape { kind: 'circle'; r: number }
/** The trees all round a trail, as one shape. `open` is how many metres a spot is from the nearest of them, below zero in among them. */
export interface WoodsCollider extends Shape { kind: 'woods'; open(x: number, z: number): number }
export type Collider = BoxCollider | CircleCollider | WoodsCollider;

function box(x: number, z: number, hx: number, hz: number, rot = 0, low = false, surface: Surface = 'brick'): BoxCollider {
  return { kind: 'box', x, z, hx, hz, cos: Math.cos(rot), sin: Math.sin(rot), low, surface };
}

/** Metres a bullet flies on past the edge of a floor. */
const DROP_EDGE = 2.5;
/** Metres from the middle of the bridge to its rails. */
export const DECK = 8.4;
/** Metres after which a ray through the woods gives up, well past the range of any gun. */
const RAY_END = 80;

export function propCollider(p: LevelDef['props'][number]): BoxCollider | CircleCollider {
  const def: PropDef = PROPS[p.prop], surface = def.surface ?? 'brick';
  if (def.round) return { kind: 'circle', x: p.x, z: p.z, r: def.size[0] / 2, low: !!def.low, surface };
  return box(p.x, p.z, def.size[0] / 2, def.size[1] / 2, rad(p.rot ?? 0), !!def.low, surface);
}

/** The rock round the lion, the ring under the dome, and the low fences of the zoo. */
function zooWalls(): Collider[] {
  const out: Collider[] = [], n = 80, den = Math.atan2(DEN_GATE.x, DEN_GATE.z);
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.5) / n) * Math.PI * 2, r = rimAt(a);
    if (Math.abs(Math.atan2(Math.sin(a - den), Math.cos(a - den))) * r > 2.1) out.push(box(ENCLOSURE.x + Math.sin(a) * (r + 1.5), ENCLOSURE.z + Math.cos(a) * (r + 1.5), (Math.PI * (r + 1)) / n + 0.12, 1.5, a));
  }
  // The blocks in the enclosure and the tree that fell there, see makeZoo().
  for (const [x, z, r] of [[5.6, 6.2, 1.2], [-7.6, 4.2, 1.25], [8.6, -6.4, 1.7], [-3.2, -10.6, 0.8]]) out.push({ kind: 'circle', x, z, r, low: r < 1.5, surface: 'brick' });
  out.push(box(0.3, 10.4, 2.4, 1.8, 0));
  const m = 72, { gaps } = DOME;
  for (let i = 0; i < m; i++) {
    const a = ((i + 0.5) / m) * Math.PI * 2;
    if (gaps.every((g) => Math.abs(Math.atan2(Math.sin(a - g.at), Math.cos(a - g.at))) > g.half)) out.push(box(DOME.x + Math.sin(a) * (DOME.r + 0.2), DOME.z + Math.cos(a) * (DOME.r + 0.2), (Math.PI * DOME.r) / m + 0.06, 0.2, a, false, 'metal'));
  }
  for (const o of RAILS) out.push(box((o.x0 + o.x1) / 2, (o.z0 + o.z1) / 2, Math.max(0.12, (o.x1 - o.x0) / 2), Math.max(0.12, (o.z1 - o.z0) / 2), 0, true, 'metal'));
  return out;
}

export function buildColliders(level: LevelDef): Collider[] {
  const out: Collider[] = [];
  // Under the marquee of a theater anybody can walk.
  for (const o of level.buildings) {
    if (o.look === 'funfront' || o.look === 'hauntfront') {
      // Everybody goes in through the middle of these.
      const { x0, z0, x1, z1 } = o, x = (x0 + x1) / 2, z = (z0 + z1) / 2, gap = 1.5;
      for (const s of o.facing === 90 || o.facing === -90 ? [{ x0, x1, z0, z1: z - gap }, { x0, x1, z0: z + gap, z1 }] : [{ x0, x1: x - gap, z0, z1 }, { x0: x + gap, x1, z0, z1 }]) out.push(box((s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2, (s.x1 - s.x0) / 2, (s.z1 - s.z0) / 2, 0, false, 'wood'));
      continue;
    }
    const b = o.look === 'theater' ? { ...o, z1: o.z1 - MARQUEE } : o;
    out.push(box((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, (b.x1 - b.x0) / 2, (b.z1 - b.z0) / 2));
  }
  for (const w of level.wild ?? []) out.push(box((w.x0 + w.x1) / 2, (w.z0 + w.z1) / 2, (w.x1 - w.x0) / 2, (w.z1 - w.z0) / 2, 0, false, 'wood'));
  if (level.sewer) {
    const { x0, z0, x1, z1 } = level.bounds;
    const { den } = level, round = den ? [{ x0: den.x - DEN.radius, x1: den.x + DEN.radius, z0: den.z - DEN.radius, z1: den.z + DEN.radius }] : [];
    for (const w of shutIn([...level.sewer.tunnels, ...round], { x0: x0 - 2, z0: z0 - 2, x1: x1 + 2, z1: z1 + 2 })) out.push(box((w.x0 + w.x1) / 2, (w.z0 + w.z1) / 2, (w.x1 - w.x0) / 2, (w.z1 - w.z0) / 2));
  }
  if (level.den) {
    // A ring of short walls, with a gap in the west for the way in.
    const { x, z } = level.den, n = 60, r = DEN.radius, gap = Math.asin(DEN.gate.z1 / r);
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n) * Math.PI * 2;
      if (Math.abs(a - Math.PI) > gap) out.push(box(x + Math.cos(a) * (r + 0.5), z + Math.sin(a) * (r + 0.5), 0.5, (Math.PI * (r + 1)) / n, -a));
    }
  }
  if (level.fair) {
    // The piers of the gate, the platform of the carousel, the mast of the swings, and where the track goes through a fence.
    for (const s of [-1, 1]) out.push(box(s * 7.5, 0.2, 2.5, 0.8, 0, false, 'wood'));
    out.push({ kind: 'circle', x: CAROUSEL.x, z: CAROUSEL.z, r: CAROUSEL.radius, low: true, surface: 'metal' }, { kind: 'circle', x: CAROUSEL.x, z: CAROUSEL.z, r: CAROUSEL.core, low: false, surface: 'metal' }, { kind: 'circle', x: SWINGS.x, z: SWINGS.z, r: SWINGS.mast, low: false, surface: 'metal' });
    for (const x of COASTER.crossings) for (const z of [-99.7, -140.3]) out.push(box(x, z, 3.2, 0.3, 0, true, 'metal'));
  }
  for (const w of level.partitions ?? []) out.push(box((w.x0 + w.x1) / 2, (w.z0 + w.z1) / 2, (w.x1 - w.x0) / 2, (w.z1 - w.z0) / 2, 0, false, w.look === 'mirror' || w.look === 'bars' || w.look === 'glass' ? 'metal' : w.look === 'haunt' ? 'wood' : 'brick'));
  if (level.zoo) out.push(...zooWalls());
  for (const w of level.water ?? []) out.push(box((w.x0 + w.x1) / 2, (w.z0 + w.z1) / 2, (w.x1 - w.x0) / 2, (w.z1 - w.z0) / 2, 0, true));
  if (level.storeys) {
    for (const w of level.storeys.walls) out.push(box((w.x0 + w.x1) / 2, (w.z0 + w.z1) / 2, (w.x1 - w.x0) / 2, (w.z1 - w.z0) / 2, 0, w.h < 1.3));
    for (const [list, low] of [[level.storeys.rails, true], [level.storeys.sides, false]] as const) for (const r of list) out.push(box((r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2, (r.x1 - r.x0) / 2, (r.z1 - r.z0) / 2, 0, low));
    for (const d of level.storeys.drops) {
      const x = (d.x0 + d.x1) / 2, z = (d.z0 + d.z1) / 2, hx = (d.x1 - d.x0) / 2, hz = (d.z1 - d.z0) / 2;
      out.push(box(x, z, hx, hz, 0, true));
      // Whatever flies out over the edge ends here, so nothing reaches the floor across the street.
      out.push({ ...box(x, z, Math.max(0.1, hx - DROP_EDGE), Math.max(0.1, hz - DROP_EDGE)), air: true });
    }
  }
  if (level.woods) {
    // The bridge of a boss goes on as far as the fight does.
    const { woods } = level, { bridge, highway } = woods, river = level.boss ? { ...woods.river, x1: 1e4 } : woods.river, shore = { ...highway, x0: river.x0 - 4, x1: river.x0 + 4 }, within = (r: Rect, x: number, z: number) => Math.min(x - r.x0, r.x1 - x, z - r.z0, r.z1 - z);
    // Bullets fly out over the river and along the bridge. A low bank keeps bodies out of the water, with a gap where the deck begins.
    out.push({ kind: 'woods', x: 0, z: 0, low: false, surface: 'wood', open: (x, z) => Math.max(insideWoods(woods, x, z), within(river, x, z), within(shore, x, z)) });
    for (const [z0, z1] of [[river.z0, bridge.z - DECK], [bridge.z + DECK, river.z1]]) out.push(box((river.x0 + river.x1) / 2, (z0 + z1) / 2, (river.x1 - river.x0) / 2, (z1 - z0) / 2, 0, true));
  }
  for (const p of level.props) {
    if ((PROPS[p.prop] as PropDef).solid !== false) out.push(propCollider(p));
  }
  const { x0, z0, x1, z1 } = level.bounds;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, t = 2;
  if (!level.boss) out.push(box(x1 + t, cz, t, z1 - z0));
  out.push(
    box(x0 - t, cz, t, z1 - z0),
    box(cx, z0 - t, x1 - x0, t), box(cx, z1 + t, x1 - x0, t),
  );
  return out;
}

// World offset -> box space. Uses the same rotation direction as three.js rotation.y.
const localX = (b: BoxCollider, dx: number, dz: number) => dx * b.cos - dz * b.sin;
const localZ = (b: BoxCollider, dx: number, dz: number) => dx * b.sin + dz * b.cos;

/** Distance from a point to the shape edge. Zero or less means inside. */
export function distanceTo(c: Collider, x: number, z: number): number {
  const dx = x - c.x, dz = z - c.z;
  if (c.kind === 'circle') return Math.hypot(dx, dz) - c.r;
  if (c.kind === 'woods') return c.open(x, z);
  const ox = Math.abs(localX(c, dx, dz)) - c.hx, oz = Math.abs(localZ(c, dx, dz)) - c.hz;
  if (ox <= 0 && oz <= 0) return Math.max(ox, oz);
  return Math.hypot(Math.max(ox, 0), Math.max(oz, 0));
}

/** Pushes a circle out of everything it overlaps, so bodies slide along walls. */
export function resolveCircle(colliders: readonly Collider[], pos: { x: number; z: number }, r: number): void {
  for (let pass = 0; pass < 2; pass++) {
    const { x, z } = pos;
    for (const c of colliders) {
      const dx = pos.x - c.x, dz = pos.z - c.z;
      // Nearly all of a level is far away, and this is asked for every body many times a second.
      if (c.kind !== 'woods') { const far = r + (c.kind === 'box' ? c.hx + c.hz : c.r); if (dx >= far || dx <= -far || dz >= far || dz <= -far) continue; }
      if (c.kind === 'woods') {
        const open = c.open(pos.x, pos.z);
        if (open >= r) continue;
        // Back the way the ground opens up.
        const gx = c.open(pos.x + 0.05, pos.z) - c.open(pos.x - 0.05, pos.z), gz = c.open(pos.x, pos.z + 0.05) - c.open(pos.x, pos.z - 0.05), g = Math.hypot(gx, gz);
        if (g > 1e-6) { pos.x += (gx / g) * (r - open); pos.z += (gz / g) * (r - open); }
        continue;
      }
      if (c.kind === 'circle') {
        const d = Math.hypot(dx, dz), min = r + c.r;
        if (d >= min) continue;
        const nx = d > 1e-6 ? dx / d : 1, nz = d > 1e-6 ? dz / d : 0;
        pos.x = c.x + nx * min; pos.z = c.z + nz * min;
        continue;
      }
      const lx = localX(c, dx, dz), lz = localZ(c, dx, dz);
      if (Math.abs(lx) >= c.hx + r || Math.abs(lz) >= c.hz + r) continue;
      let nx = lx, nz = lz;
      if (Math.abs(lx) <= c.hx && Math.abs(lz) <= c.hz) {
        // Centre is inside: leave by the nearest side.
        if (c.hx - Math.abs(lx) < c.hz - Math.abs(lz)) nx = Math.sign(lx || 1) * (c.hx + r);
        else nz = Math.sign(lz || 1) * (c.hz + r);
      } else {
        const qx = Math.max(-c.hx, Math.min(c.hx, lx)), qz = Math.max(-c.hz, Math.min(c.hz, lz));
        const d = Math.hypot(lx - qx, lz - qz);
        if (d >= r) continue;
        nx = qx + ((lx - qx) / d) * r; nz = qz + ((lz - qz) / d) * r;
      }
      pos.x = c.x + nx * c.cos + nz * c.sin;
      pos.z = c.z - nx * c.sin + nz * c.cos;
    }
    // Nothing was in the way, and going through it all again would find the same.
    if (pos.x === x && pos.z === z) return;
  }
}

/** Distance along a unit ray to a circle, or Infinity. */
export function rayCircle(ox: number, oz: number, dx: number, dz: number, cx: number, cz: number, r: number): number {
  const fx = cx - ox, fz = cz - oz;
  const along = fx * dx + fz * dz;
  const gap2 = fx * fx + fz * fz - along * along;
  if (gap2 > r * r) return Infinity;
  const half = Math.sqrt(r * r - gap2);
  if (along + half < 0) return Infinity;
  return Math.max(0, along - half);
}

function rayBox(b: BoxCollider, ox: number, oz: number, dx: number, dz: number): number {
  const px = localX(b, ox - b.x, oz - b.z), pz = localZ(b, ox - b.x, oz - b.z);
  const vx = localX(b, dx, dz), vz = localZ(b, dx, dz);
  let near = 0, far = Infinity;
  for (const [p, v, h] of [[px, vx, b.hx], [pz, vz, b.hz]]) {
    if (Math.abs(v) < 1e-9) {
      if (Math.abs(p) > h) return Infinity;
      continue;
    }
    const a = (-h - p) / v, c = (h - p) / v;
    near = Math.max(near, Math.min(a, c));
    far = Math.min(far, Math.max(a, c));
  }
  return near <= far ? near : Infinity;
}

/** Goes as far as the open ground surely reaches, again and again, until it stands before a tree. */
function rayWoods(c: WoodsCollider, ox: number, oz: number, dx: number, dz: number): number {
  for (let t = 0; t < RAY_END;) {
    const open = c.open(ox + dx * t, oz + dz * t);
    if (open < 0.02) return t;
    t += Math.max(0.05, open * 0.9);
  }
  return Infinity;
}

/** Distance along a unit ray to a shape, or Infinity. */
export const rayShape = (c: Collider, ox: number, oz: number, dx: number, dz: number): number =>
  (c.kind === 'woods' ? rayWoods(c, ox, oz, dx, dz) : c.kind === 'circle' ? rayCircle(ox, oz, dx, dz, c.x, c.z, c.r) : rayBox(c, ox, oz, dx, dz));

/** Distance a bullet travels before hitting something tall, up to `max`. */
export function raycast(colliders: readonly Collider[], ox: number, oz: number, dx: number, dz: number, max: number): number {
  return firstHit(colliders, ox, oz, dx, dz, max).distance;
}

/** Like `raycast`, and also says what was hit. Null means nothing was in the way. */
export function firstHit(colliders: readonly Collider[], ox: number, oz: number, dx: number, dz: number, max: number): { distance: number; surface: Surface | null } {
  let distance = max, surface: Surface | null = null;
  for (const c of colliders) {
    if (c.low) continue;
    const t = rayShape(c, ox, oz, dx, dz);
    if (t < distance) { distance = t; surface = c.air ? null : c.surface; }
  }
  return { distance, surface };
}
