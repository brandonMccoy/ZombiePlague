export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** 0 to 1, slow at both ends. */
export const smooth = (t: number) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };
/** 0 before `a`, 1 after `b`, eased between. `t` comes first here, and last in `smoothstep`, which is otherwise the same. */
export const over = (t: number, a: number, b: number) => smooth((t - a) / (b - a));
export const smoothstep = (a: number, b: number, t: number) => over(t, a, b);
export const rad = (deg: number) => (deg * Math.PI) / 180;

/** Headings: 0 faces +z, and grows toward +x. This matches rotation.y in three.js. */
export const headingOf = (x: number, z: number) => Math.atan2(x, z);

/** Signed shortest turn from a to b. */
export function angleDelta(a: number, b: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function turnToward(a: number, b: number, maxStep: number): number {
  return a + clamp(angleDelta(a, b), -maxStep, maxStep);
}

export type Rng = () => number;

/** Small seeded random generator (mulberry32), so levels and tests repeat. */
export function makeRng(seed: number): Rng {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
