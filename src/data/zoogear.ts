import type { Rect } from './level';
import type { ZombieId } from './zombies';

/** Where everything in the zoo of the eighth level is that does something, see src/sim/zoo.ts. Metres. What lies where in the level itself is in zoolevel.ts. */
const r = (x0: number, z0: number, x1: number, z1: number): Rect => ({ x0, z0, x1, z1 });

export const AREAS = {
  tunnel: r(-0.2, -36, 3.4, -13), yard: r(-10, -52, 8, -36), plains: r(-12, -106, 92, -52),
  primates: r(92, -120, 132, -64), court: r(96, -132, 126, -120), reptiles: r(84, -172, 130, -132),
  gap: r(71, -170, 84, -157), aviary: r(24, -184, 72, -136), walk: r(26, -204, 34, -172), landing: r(20, -228, 34, -204), ramp: r(34, -226, 42, -219),
} as const;
/** The round enclosure of the lion, and the dome of the aviary, whose ring leaves two gaps. */
export const ENCLOSURE = { x: 0, z: 0, r: 13.2 } as const;
/** How far the foot of its rock is from the middle, at an angle from +z toward +x. It follows wallAt() in src/assets/zoo.ts, a little inside of it. */
export const rimAt = (angle: number): number => 13.35 + 1.5 * Math.sin(angle * 2 + 0.6) + 0.8 * Math.sin(angle * 5 + 2);
export const DOME = { x: 48, z: -160, r: 24, h: 13, /** Angles of the two ways in, from +z toward +x, and half their width. */ gaps: [{ at: Math.atan2(23.7, -3.5), half: 0.17 }, { at: Math.atan2(-18, -15.9), half: 0.19 }] } as const;
/** Where the player lands at the end of the film before this level, and the den the lion comes out of. */
export const START = { x: 0.35, z: -4.7, facing: 172 } as const;
/** Bars at the back of the den. The lion goes through them when he has had enough. */
export const DEN_GATE = { x: 1.6, z: -16.6, w: 3.8 } as const;

/** Live fences. Each is a straight line, and keeps bodies apart, not bullets. */
export const FENCES: readonly { x0: number; z0: number; x1: number; z1: number }[] = [
  { x0: 36, z0: -106, x1: 36, z1: -69 }, { x0: 58, z0: -90, x1: 58, z1: -52 },
];
export const SHOCK = {
  /** Metres from the wire at which it strikes. */
  near: 0.28, damage: 38, electric: 18, knock: 5, every: 0.5, player: 7, own: 5, throws: 9,
  /** How many strikes a fence has in it, and seconds until it hums again after that. */
  charge: 12, rests: 11,
  /** Metres to either side of the wire from which the dead come straight at a player behind it. */
  lures: 7,
} as const;
/** Shot, it sends all it has through every fence at once, which are dead for a while then. */
export const GENERATOR = { x: 47, z: -103.6, reach: 3.2, damage: 170, electric: 45, player: 12, off: 18 } as const;

/** Walls an animal can be led to run through, and what is behind. */
export const WEAK: readonly { x: number; z: number; w: number }[] = [{ x: 53.6, z: -106.2, w: 5.4 }, { x: 66, z: -106.2, w: 5.4 }];

/** Cages with a switch box beside them. `gate` runs along x, `w` metres wide. */
export interface Pen { inside: Rect; gate: { x: number; z: number; w: number }; box: { x: number; z: number }; animals: { kind: ZombieId; x: number; z: number }[] }
export const PENS: readonly Pen[] = [
  { inside: r(-10, -46, -4.6, -40.6), gate: { x: -7.3, z: -46, w: 5.4 }, box: { x: -4.2, z: -46.4 }, animals: [{ kind: 'hyena', x: -8.6, z: -43.6 }, { kind: 'hyena', x: -6, z: -42.4 }] },
  { inside: r(100, -103.6, 114, -94), gate: { x: 107, z: -103.6, w: 5 }, box: { x: 110.2, z: -104.1 }, animals: [{ kind: 'chimp', x: 103, z: -100 }, { kind: 'chimp', x: 107, z: -98 }, { kind: 'chimp', x: 111, z: -100.6 }] },
  { inside: r(104, -150.2, 112, -145.2), gate: { x: 108, z: -150.2, w: 4 }, box: { x: 110.7, z: -150.7 }, animals: [{ kind: 'python', x: 106.4, z: -147.6 }, { kind: 'python', x: 110, z: -147.4 }] },
  { inside: r(96, -163.4, 104, -158.4), gate: { x: 100, z: -163.4, w: 4 }, box: { x: 102.7, z: -163.9 }, animals: [{ kind: 'python', x: 99, z: -160.8 }] },
];

/** Dry grass as high as a man's hip. Whatever goes through it shows. */
export const GRASS: readonly Rect[] = [
  r(-11, -105, 9, -84), r(-11, -73, -4, -57), r(18, -105, 34, -84), r(19, -65, 33, -54), r(39, -92, 45, -70), r(48, -78, 56, -58),
  r(61, -103, 73, -93), r(61, -82, 72, -64), r(79, -105, 91, -91), r(79, -70, 91, -54),
];
export const inGrass = (x: number, z: number): boolean => GRASS.some((o) => x > o.x0 && x < o.x1 && z > o.z0 && z < o.z1);

/** The times the lion comes. `takes` in zoobeasts.ts says what he can take each time. */
export const VISITS: readonly { /** He comes when the player is in here, and gives up when they are gone from `keeps`. */ when: Rect; keeps: Rect; from: { x: number; z: number }; /** The way he leaves. */ out: { x: number; z: number } }[] = [
  { when: r(-14, -14, 14, 14), keeps: r(-20, -20, 20, 20), from: { x: 0.95, z: -9.1 }, out: { x: 1.6, z: -24 } },
  { when: r(62, -98, 74.5, -56), keeps: r(56, -110, 96, -48), from: { x: 71, z: -66 }, out: { x: 87, z: -120 } },
  { when: r(40, -178, 56, -142), keeps: r(20, -190, 78, -132), from: { x: 38, z: -146 }, out: { x: 20, z: -132 } },
];
/** Before that he only goes along with the player, half hidden in the grass: once, along these spots. */
export const SHADOWS = { when: r(-6, -106, 12, -66), path: [{ x: -9, z: -92 }, { x: -2, z: -90 }, { x: 7, z: -97 }, { x: 7, z: -103 }, { x: 4, z: -116 }], /** Damage after which he runs. */ minds: 30 } as const;
/** From here on the bear's fight begins, and the lion is needed there. */
export const HANDOVER = 41;

/** Low fences of posts and mesh that nothing gets over, mostly beside the track. */
export const RAILS: readonly { x0: number; z0: number; x1: number; z1: number }[] = [
  { x0: 8, z0: -51.8, x1: 92, z1: -51.8 }, { x0: 10.2, z0: -106.2, x1: 17.8, z1: -106.2 }, { x0: 72.2, z0: -106.2, x1: 79.8, z1: -106.2 },
  { x0: 71, z0: -157, x1: 84, z1: -157 }, { x0: 71, z0: -170, x1: 84, z1: -170 }, { x0: 20, z0: -228, x1: 34, z1: -228 }, { x0: 34, z0: -226.2, x1: 42, z1: -226.2 }, { x0: 34, z0: -218.8, x1: 42, z1: -218.8 },
];
