import type { Rect } from './level';

/**
 * The rides of the amusement park, what they do and where they stand. Metres, seconds, and points of health.
 * The level round them is in src/data/fairground.ts, their rules are in src/sim/fair.ts, and src/view/fairview.ts moves them.
 */
const r = (x0: number, z0: number, x1: number, z1: number): Rect => ({ x0, z0, x1, z1 });

/** The areas of the route, in the order the player walks them. */
export const AREAS = {
  path: r(-8, 1, 8, 27),
  gate: r(-18, -28, 18, 1),
  midway: r(-18, -50, 94, -28),
  carousel: r(94, -64, 138, -18),
  /** Its maze of mirrors. In from the south at x 118, out to the north at x 126. */
  funhouse: r(110, -100, 142, -64),
  yard: r(46, -140, 142, -100),
  /** Dark corridors, 6 m wide: west along z -113, back east along -122, west again along -131. */
  haunted: r(2, -137, 46, -107),
  lane: r(6, -152, 12, -134),
  promenade: r(-44, -164, 130, -152),
  /** Up to the big top, whose wall stands at its end. */
  approach: r(107, -196, 125, -164),
} as const;

/** The middle of the ring. The wall of the big top runs round it 27 m away, and its way in is in the south. */
export const BIG_TOP = { x: 116, z: -224 } as const;

/** The gate: rows of lamps come on one after the other as the player walks up to it, and then somebody bids them welcome. */
export const WELCOME = { x: 0, z: 1, /** Metres in front of the gate at which the first row comes on, and seconds from row to row. */ from: 16, rows: 6, every: 0.55, /** Seconds after the last row. */ speaks: 0.4 } as const;

export const CAROUSEL = {
  x: 116, z: -41, /** Edge of the platform, and the middle that nobody sees through. */ radius: 5.6, core: 1.4,
  /** Radians a second. */
  spin: 0.42,
  /** Metres from the middle at which they ride, and how close the player has to be for them to step off. */
  seat: 4.6, near: 13,
  riders: 8, /** Seconds from one that steps off to the next. */ every: 1.5,
} as const;

export const SWINGS = {
  x: 62, z: -56, mast: 1.6, /** The chairs sweep from here to here. */ inner: 3.4, outer: 8.2, lever: { x: 71.6, z: -49.4 },
  /** Seconds it takes to get going, that it runs, to run out, and until it can start again. */
  starts: 1.2, runs: 7, stops: 2, rests: 9, spin: 2.7,
  damage: 42, player: 14, knock: 11, every: 0.55,
} as const;

export const STRIKER = { x: 22, z: -47.6, /** Metres its bell is heard, and seconds they come to it. */ hears: 28, lures: 7, rests: 6, /** Closer to the player than this they stay with them. */ keeps: 3.2 } as const;

export const GALLERY = {
  /** The line its targets run along, and where the player has to be. */
  z: -51.2, x0: 77, x1: 89, near: r(76, -49, 90, -39),
  targets: 6, radius: 0.5, speed: 2.4, /** Metres above the ground. */ y: 1.5, /** Seconds to shoot all of them, and until it starts again. */ lasts: 16, rests: 4,
  prize: { x: 83, z: -47.6 },
} as const;

/** A row of clown dolls beside an alley. Whoever comes back out of it finds one seat empty. */
export const DOLLS = { x: 48.4, z: -51.5, row: 6, gone: 3, /** Metres from which the player has seen them, and beyond which nobody looks any more. */ sees: 8, away: 15 } as const;
/** Where the doll that left sits later on, once the player has seen the empty seat or not. */
export const WANDERS: readonly { x: number; z: number; turn: number }[] = [{ x: 135.4, z: -47, turn: -60 }, { x: 50.6, z: -103.2, turn: 40 }, { x: 13.6, z: -150.6, turn: 90 }];

export const BUMPERS = {
  floor: r(63, -138, 79, -127), lever: { x: 71, z: -125.2 }, on: 4.5, rests: 10, every: 0.35, electric: 16, own: 0.4,
} as const;

/** Things that shoot out of the walls of the haunted house: where, which way, and how near the player has to be. They hurt nobody. */
export const FIGURES: readonly { x: number; z: number; turn: number; near: number }[] = [{ x: 32, z: -107.8, turn: 180, near: 5 }, { x: 19, z: -117.9, turn: 180, near: 5 }, { x: 11, z: -126, turn: 0, near: 5 }, { x: 35, z: -126, turn: 0, near: 5 }, { x: 26, z: -136.5, turn: 0, near: 5 }];

/** The late reflection: how far it lags behind, how near the player comes before it is noticed, and how long it is watched before it steps out. */
export const LATE = { seconds: 0.45, near: 4.2, after: 1.1 } as const;

/** What the recorded voice of the park says, and where. `at` is how near the player has to come. */
export type LineId = 'welcome' | 'midway' | 'carousel' | 'mirrors' | 'coaster' | 'haunted' | 'leaving' | 'bigtop';
export const LINES: Record<LineId, string> = {
  welcome: 'Welcome, one and all, to the happiest night of your life!',
  midway: 'Step right up! Everybody wins. Everybody stays.',
  carousel: 'Please remain seated until the ride comes to a complete stop. It never has.',
  mirrors: 'Take a good look at yourself. One of you is about to leave.',
  coaster: 'Keep your arms and legs. You are going to need them.',
  haunted: 'You are still here. How wonderful.',
  leaving: 'Leaving so soon? The big wheel would like a word.',
  bigtop: 'He has kept a seat for you. Front row.',
};
export const SPEAKS: readonly { line: LineId; x: number; z: number; near: number }[] = [
  { line: 'midway', x: 24, z: -39, near: 9 }, { line: 'carousel', x: 97, z: -40, near: 7 }, { line: 'mirrors', x: 118, z: -63, near: 6 }, { line: 'coaster', x: 126, z: -104, near: 6 },
  { line: 'haunted', x: 24, z: -122, near: 6 }, { line: 'bigtop', x: 116, z: -180, near: 9 },
];

export const WHEEL = {
  x: -24, z: -158, radius: 12, wide: 4,
  /** East of this the player sets it off. Then its bolts go, and it falls onto its rim. */
  trigger: 20, breaks: 2.4,
  /** Metres a second: far behind the player, and right behind them. */
  fast: 9, slow: 5, far: 26, close: 9, gains: 2.6,
  /** Whatever is this near its middle line is crushed: it drags its axle along. */
  band: 6.6, reach: 4.4, damage: 62, knock: 15,
  /** It goes through the fence at the end of the promenade here, and falls over there. */
  wall: 130, falls: 140,
} as const;

/** The train of the roller coaster. Where the track lies on the ground it runs along z, at these x. */
export const COASTER = { crossings: [104, 82, 60], trains: 2, cars: 5, long: 15, wide: 0.75, damage: 70, knock: 17, /** Seconds of bell and lights before it comes. */ warns: 2, top: 23, chain: 7 } as const;
/** Middle of the track, as x, height and z. It closes on itself. The straights on the ground lie between z -100 and -140. */
export const TRACK: readonly (readonly [x: number, y: number, z: number])[] = [
  [104, 0, -98], [104, 0, -106], [104, 0, -120], [104, 0, -134], [104, 0, -139], [103.4, 1.6, -144], [100, 4.2, -148.4], [93, 5.4, -150.4], [86, 4.2, -148.4], [82.6, 1.6, -144], [82, 0, -139],
  [82, 0, -134], [82, 0, -120], [82, 0, -106], [82, 0, -98], [81.4, 1.6, -93], [78, 4, -88.6], [71, 5.2, -86.6], [64, 4, -88.6], [60.6, 1.6, -93], [60, 0, -98],
  [60, 0, -106], [60, 0, -120], [60, 0, -134], [60, 0, -139], [59.4, 2, -144], [57, 5, -148.6], [53, 7.6, -149.6], [49.4, 9.4, -146], [48, 10.6, -138], [48, 12, -120], [48, 13, -102], [50, 13.8, -88],
  [58, 14, -79], [72, 14, -76.6], [90, 13.4, -76.6], [99, 10.4, -79], [103, 5.6, -84.6], [104, 1.4, -91],
];

export interface TrackPoint { x: number; y: number; z: number; /** The way it goes there, length 1. */ dx: number; dy: number; dz: number }
/** Points of the track half a metre or so apart, and when a train gets to each. */
const table = (() => {
  const n = TRACK.length, at = (i: number) => TRACK[((i % n) + n) % n], out: { x: number; y: number; z: number; s: number; t: number }[] = [];
  let s = 0, t = 0;
  for (let i = 0; i < n; i++) for (let k = 0; k < 24; k++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)], u = k / 24;
    const mix = (j: 0 | 1 | 2) => 0.5 * (2 * b[j] + (c[j] - a[j]) * u + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * u * u + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * u ** 3);
    const o = { x: mix(0), y: Math.max(0, mix(1)), z: mix(2) }, last = out.at(-1);
    if (last) {
      const far = Math.hypot(o.x - last.x, o.y - last.y, o.z - last.z), climbs = i > 24 && i < 33;
      s += far; t += far / (climbs ? COASTER.chain : Math.sqrt(Math.max(60, COASTER.top ** 2 - 2 * 9.8 * o.y * 1.5)));
    }
    out.push({ ...o, s, t });
  }
  const [first] = out, last = out.at(-1)!, far = Math.hypot(first.x - last.x, first.y - last.y, first.z - last.z);
  out.push({ ...first, s: s + far, t: t + far / COASTER.top });
  return out;
})();
/** Metres round, and seconds a train takes. */
export const LAP = { metres: table.at(-1)!.s, seconds: table.at(-1)!.t };
function find(key: 's' | 't', v: number): [number, number] {
  let lo = 0, hi = table.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (table[mid][key] <= v) lo = mid; else hi = mid; }
  return [lo, (v - table[lo][key]) / (table[hi][key] - table[lo][key] || 1)];
}
const wrap = (v: number, all: number) => ((v % all) + all) % all;
/** The track, so many metres from where it begins. */
export function trackAt(metres: number): TrackPoint {
  const [i, k] = find('s', wrap(metres, LAP.metres)), a = table[i], b = table[i + 1], far = b.s - a.s || 1;
  return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k, dx: (b.x - a.x) / far, dy: (b.y - a.y) / far, dz: (b.z - a.z) / far };
}
/** How many metres round the front of a train is, `seconds` after the start of the level. */
export function trainAt(train: number, seconds: number): number {
  const [i, k] = find('t', wrap(seconds + (train * LAP.seconds) / COASTER.trains, LAP.seconds));
  return table[i].s + (table[i + 1].s - table[i].s) * k;
}
