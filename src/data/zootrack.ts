/** The track of the zoo train. It lies on the ground, climbs onto wooden trestles behind the pool of the polar bear, and comes down again. */

/** `long` metres from its nose to the end of the last car, `wide` metres to each side of its middle. */
export const TRAIN = { speed: 14, long: 16, wide: 0.95, damage: 60, knock: 16, /** Seconds of bell and lights before it comes. */ warns: 2.6, /** Metres from a crossing at which its whistle blows. */ whistles: 60, gauge: 1 } as const;
/** Where the pool of the polar bear lies, and the straight behind it: its rails are this high. */
export const RINK_AT = { x: 60, z: -228, x0: 36, z0: -247, x1: 84, z1: -213, rail: 5.2, track: -236 } as const;

/** Middle of the track, as x, height and z. It closes on itself. */
export const TRACK: readonly (readonly [x: number, y: number, z: number])[] = [
  // North through the plains, and past the aviary.
  [14, 0, -58], [14, 0, -70], [14, 0, -88], [14, 0, -106], [14, 0, -124], [14, 0, -142], [14, 0, -160], [14, 0, -176], [14, 1.2, -190], [14, 3.4, -205], [14.4, 4.9, -218], [18.4, 5.2, -229], [27, 5.2, -235.4],
  // Behind the bear's pool.
  [30, 5.2, -236], [36, 5.2, -236], [48, 5.2, -236], [60, 5.2, -236], [72, 5.2, -236], [84, 5.2, -236], [90, 5.2, -236],
  // Down again, and south.
  [97.6, 5.1, -232.6], [100.4, 4.3, -224], [98, 3, -213], [91, 1.5, -202], [82.4, 0.3, -192], [77, 0, -181], [76, 0, -170], [76, 0, -158], [76, 0, -144], [76, 0, -126], [76, 0, -106], [76, 0, -88], [76, 0, -70], [76, 0, -58],
  // West, behind the south fence of the plains.
  [73.4, 0, -50], [66, 0, -46.4], [54, 0, -46], [38, 0, -46], [24, 0, -46.4], [16.6, 0, -50],
];

export interface TrackPoint { x: number; y: number; z: number; /** The way it goes there, length 1. */ dx: number; dy: number; dz: number }
/** Points of the track half a metre or so apart. */
const table = (() => {
  const n = TRACK.length, at = (i: number) => TRACK[((i % n) + n) % n], out: { x: number; y: number; z: number; s: number }[] = [];
  let s = 0;
  const add = (o: { x: number; y: number; z: number }) => { const last = out.at(-1); if (last) s += Math.hypot(o.x - last.x, o.y - last.y, o.z - last.z); out.push({ ...o, s }); };
  for (let i = 0; i < n; i++) for (let k = 0; k < 24; k++) {
    const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2), u = k / 24;
    // Tangents by distance, so that the long straights stay straight.
    const far = (p: readonly number[], q: readonly number[]) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]), ab = far(a, b), bc = far(b, c), cd = far(c, d);
    const mix = (j: 0 | 1 | 2) => {
      const m0 = bc * ((b[j] - a[j]) / ab * bc + (c[j] - b[j]) / bc * ab) / (ab + bc), m1 = bc * ((c[j] - b[j]) / bc * cd + (d[j] - c[j]) / cd * bc) / (bc + cd);
      return (2 * u ** 3 - 3 * u * u + 1) * b[j] + (u ** 3 - 2 * u * u + u) * m0 + (3 * u * u - 2 * u ** 3) * c[j] + (u ** 3 - u * u) * m1;
    };
    add({ x: mix(0), y: Math.max(0, Math.min(RINK_AT.rail, mix(1))), z: mix(2) });
  }
  add(out[0]);
  return out;
})();
/** Metres round, and seconds the train takes. */
export const LAP = { metres: table.at(-1)!.s, seconds: table.at(-1)!.s / TRAIN.speed };

/** The track, so many metres from where it begins. */
export function trackAt(metres: number): TrackPoint {
  const v = ((metres % LAP.metres) + LAP.metres) % LAP.metres;
  let lo = 0, hi = table.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (table[mid].s <= v) lo = mid; else hi = mid; }
  const a = table[lo], b = table[hi], far = b.s - a.s || 1, k = (v - a.s) / far;
  return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k, dx: (b.x - a.x) / far, dy: (b.y - a.y) / far, dz: (b.z - a.z) / far };
}
/** How many metres round the nose of the engine is, `seconds` after the start of the level. It starts far from the player. */
export const trainAt = (seconds: number): number => (LAP.metres * 0.3 + seconds * TRAIN.speed) % LAP.metres;

/** How many metres round the track is where it is nearest to a spot. */
export function metresAt(x: number, z: number): number {
  let best = 0, least = Infinity;
  for (const o of table) { const d = Math.hypot(o.x - x, o.z - z); if (d < least) { least = d; best = o.s; } }
  return best;
}
/** Metres from a spot to the middle of the track, wherever it lies lower than `below`. */
export function offTrack(x: number, z: number, below = Infinity): number {
  let least = Infinity;
  for (const o of table) if (o.y < below) least = Math.min(least, Math.hypot(o.x - x, o.z - z));
  return least;
}
/** Where the player's way crosses it on the ground, in the order in which they get there. `turn` is the way the rails run: 0 is along z. */
export const CROSSINGS: readonly { x: number; z: number; z0: number; z1: number }[] = [
  { x: 14, z: -74, z0: -106, z1: -52 }, { x: 76, z: -80, z0: -106, z1: -52 }, { x: 76, z: -164, z0: -170, z1: -157 },
];
