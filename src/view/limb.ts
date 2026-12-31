import type * as THREE from 'three';
import { clamp } from '../sim/math';

/** What the legs of four legged beasts have in common. */
const TAU = Math.PI * 2;
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const wrap = (a: number) => a - TAU * Math.round(a / TAU);

/** A point or vector seen from the side: up and forward. Turning by a positive angle tips the nose down. */
export type Flat = [y: number, z: number];
export const flat = (v: THREE.Vector3): Flat => [v.y, v.z];
export const less = (a: Flat, b: Flat): Flat => [a[0] - b[0], a[1] - b[1]];
export const plus = (a: Flat, b: Flat): Flat => [a[0] + b[0], a[1] + b[1]];
export const turned = ([y, z]: Flat, t: number): Flat => [y * Math.cos(t) - z * Math.sin(t), y * Math.sin(t) + z * Math.cos(t)];
/** Where a foot stands at rest: halfway between where its two sides stood when it was sculpted. */
export function stands<B extends string>(at: Record<B, THREE.Vector3>, paw: B): Flat {
  const a = at[paw], b = at[(paw.slice(0, -1) + (paw.endsWith('L') ? 'R' : 'L')) as B];
  return [(a.y + b.y) / 2, (a.z + b.z) / 2];
}
const angle = ([y, z]: Flat) => Math.atan2(z, y);

/**
 * Bends a leg so that its foot lands on `foot`. `from` is where the upper bone hangs and `base` the angle of what it hangs from.
 * `fold` tips the last long bone. Writes the angle of each bone against the street into `g`.
 */
export function bendLeg<B extends string>(at: Record<B, THREE.Vector3>, g: Record<B, number>, [upper, lower, cannon, paw]: readonly [B, B, B, B], from: Flat, base: number, foot: Flat, fold: number, front: boolean): void {
  const joint = less(foot, turned(less(flat(at[paw]), flat(at[cannon])), fold));
  const u = less(flat(at[lower]), flat(at[upper])), l = less(flat(at[cannon]), flat(at[lower])), a = Math.hypot(...u), b = Math.hypot(...l), to = less(joint, from);
  const d = clamp(Math.hypot(...to), Math.abs(a - b) + 0.02, (a + b) * 0.995), open = Math.acos(clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1));
  const way = angle(to) + (front ? open : -open), elbow = plus(from, [Math.cos(way) * a, Math.sin(way) * a]);
  const end = plus(from, [Math.cos(angle(to)) * d, Math.sin(angle(to)) * d]);
  g[upper] = base + wrap(way - angle(u) - base);
  g[lower] = g[upper] + wrap(angle(less(end, elbow)) - angle(l) - g[upper]);
  g[cannon] = fold;
}
