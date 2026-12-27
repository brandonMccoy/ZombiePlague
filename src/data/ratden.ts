/**
 * The Rat King's chamber at the end of level 5, in metres from its middle: +x east, +z toward the camera. Heights count from its floor.
 * Angles: 0 is east and 90 north, away from the camera. `turn` is the rotation about y in degrees that a model gets there.
 * art/sewer.py builds the slabs and pipes to these sizes.
 */
const around = (angle: number, r: number) => ({ x: Math.cos((angle * Math.PI) / 180) * r, z: -Math.sin((angle * Math.PI) / 180) * r });

export const RADIUS = 15;
/** Inside of a pipe, and how far it goes back from the wall. */
export const PIPE = { r: 1.6, deep: 5 };
/** `wide` lies along the ring and `deep` toward the middle. Steps go down on all four sides, `out` metres in all. What is left of a smashed one is `rubble` high. */
export const SLAB = { r: 8.5, wide: 3.6, deep: 3, top: 1, steps: 3, out: 0.7, rubble: 0.4 };

export const DEN = {
  radius: RADIUS,
  /** The sluice in the west, and the opening it shuts. */
  gate: { x: -14.7, z0: -4, z1: 4 },
  slabs: [0, 60, 120, 180, 240, 300].map((angle) => ({ angle, ...around(angle, SLAB.r), turn: angle + 90 })),
  /** The middle of each mouth, on the wall. All are in the high wall: nothing can be seen going into one on the camera's side. The one at 90 is the north one. */
  pipes: [30, 90, 150].map((angle) => ({ angle, ...around(angle, RADIUS), turn: angle - 90 })),
  grate: { x: 0, z: 0, r: 2.6 },
  ladder: { x: 0, z: -5 },
  /** Height of the water: a wet floor, to the knee, to the waist. */
  water: { wet: 0.03, knee: 0.45, waist: 0.85 },
} as const;

/** How high the floor is there, with steps, tops and rubble. */
export function denHeight(dx: number, dz: number, smashed: readonly boolean[]): number {
  let high = 0;
  DEN.slabs.forEach((s, i) => {
    const a = (s.angle * Math.PI) / 180, x = dx - s.x, z = dz - s.z;
    const past = Math.max(Math.abs(x * Math.sin(a) + z * Math.cos(a)) - SLAB.wide / 2, Math.abs(x * Math.cos(a) - z * Math.sin(a)) - SLAB.deep / 2);
    if (past >= SLAB.out) return;
    if (smashed[i]) high = Math.max(high, SLAB.rubble * Math.min(1, (SLAB.out - past) / 1.1));
    else high = Math.max(high, past <= 0 ? SLAB.top : SLAB.top * (1 - (Math.floor((past / SLAB.out) * SLAB.steps) + 1) / (SLAB.steps + 1)));
  });
  return high;
}

export const smooth = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Metres over which the front of a flood climbs, and how much of the rise comes with it. The rest follows evenly. The water in src/assets/ratden.ts does the same. */
export const FRONT = { long: 4, share: 0.55, /** Share of the time in which it gets to the wall. */ by: 0.7 };
/** Height of rising water `d` metres from the hole it comes out of, `k` of the way from one height to the next. */
export function floodAt(from: number, to: number, k: number, d: number): number {
  return from + (to - from) * smooth(0, FRONT.long, (k / FRONT.by) * (RADIUS + FRONT.long) - d) * (FRONT.share + (1 - FRONT.share) * smooth(0, 1, k));
}
/** Metres the water lies lower in a whirlpool, `d` metres from its middle. */
export const sag = (spin: number, d: number): number => spin * (1.5 * Math.exp(-((d / 1.7) ** 2)) + 0.4 * Math.exp(-((d / 5) ** 2)));
