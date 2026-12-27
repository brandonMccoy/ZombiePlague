import { DEN } from './ratden';

/**
 * How the whirlpool takes the Rat King, in seconds from the moment it is beaten: the water begins to turn and it holds on, it is carried round and round
 * to the middle, stands spinning over the hole and goes down, and is gone.
 */
export const WHIRL = { spins: 0, pulls: 1.7, sinks: 7.6, gone: 9.8 };

/** Metres from the middle: it is swept out to here when it was beaten in the middle, and this is where the slabs begin and end for something its size. */
const SWEPT = 4.4, INSIDE = 4.8;
/** Metres it keeps from the player on its way, and seconds it may go on round the outside until it can. */
const CLEAR = 3.6, ROUND = 2.1;
/** Seconds it takes from the outside through the ring of slabs. */
const CROSSES = 2;
const STEP = 1 / 60;

interface Spot { x: number; z: number }
export interface Whirl {
  /** 1 when angles, atan2(x, z), grow, and -1 the other way. */
  way: 1 | -1;
  /** Where it is, how far it has turned about itself, in radians, and how far it has gone down, 0 to 1. */
  at(t: number): Spot & { turn: number; sink: number };
}

const ease = (k: number) => { const t = Math.min(1, Math.max(0, k)); return t * t * (3 - 2 * t); };

/** Angle and metres from the middle for every step until it is over the hole. */
function path(from: { a: number; r: number }, way: number, holds: number): { a: number; r: number }[] {
  const { pulls, sinks } = WHIRL, all: { a: number; r: number }[] = [], out = Math.max(from.r, SWEPT), far = from.r > INSIDE + 0.6;
  const swept = pulls + 1.1, starts = far ? pulls + holds : swept, inside = far ? starts + CROSSES : starts;
  let a = from.a;
  for (let t = 0; t <= sinks + STEP; t += STEP) {
    let r = from.r + (out - from.r) * ease((t - pulls) / 1.1);
    if (far) r += (INSIDE - r) * ease((t - starts) / CROSSES);
    if (t > inside) r *= 1 - ((t - inside) / (sinks - inside)) ** 1.25;
    // It slips a little while it still holds on. Then it goes faster and faster the nearer it gets.
    const speed = 0.9 * ease(t / pulls) + 7.4 * ease((t - pulls) / 1.4);
    a += way * Math.min(speed / Math.max(r, 0.6), 5.2) * STEP;
    all.push({ a, r: Math.max(0, r) });
  }
  return all;
}

/** Its way down from where it was beaten, both given from the middle of the chamber as `den`. It never comes near the player, who only watches. */
export function whirl(den: Spot, boss: Spot, player: Spot): Whirl {
  const x = boss.x - den.x, z = boss.z - den.z, from = { a: Math.atan2(x, z), r: Math.min(Math.hypot(x, z), DEN.radius - 2) }, px = player.x - den.x, pz = player.z - den.z;
  let best: { way: 1 | -1; steps: { a: number; r: number }[]; near: number } | null = null;
  for (let holds = 0; holds <= ROUND && !(best && best.near >= CLEAR); holds += 0.3) for (const way of [1, -1] as const) {
    const steps = path(from, way, holds);
    let near = Infinity;
    for (const { a, r } of steps) near = Math.min(near, Math.hypot(Math.sin(a) * r - px, Math.cos(a) * r - pz));
    if (!best || near > best.near + 0.01) best = { way, steps, near };
  }
  const { way, steps } = best!, turns: number[] = [0], { pulls, sinks, gone } = WHIRL;
  // Slowly at first, then as fast as the water.
  for (let t = STEP; t <= gone + STEP; t += STEP) turns.push(turns[turns.length - 1] + way * (0.25 * ease(t / pulls) + 2.2 * ease((t - pulls) / 2) + 6.5 * ease((t - sinks + 2) / 2.4)) * STEP);
  const between = <T>(list: T[], t: number, mix: (a: T, b: T, k: number) => number) => { const i = Math.min(list.length - 1, Math.max(0, t / STEP)), n = Math.floor(i); return mix(list[n], list[Math.min(list.length - 1, n + 1)], i - n); };
  return {
    way,
    at(t) {
      const a = between(steps, t, (p, q, k) => p.a + (q.a - p.a) * k), r = between(steps, t, (p, q, k) => p.r + (q.r - p.r) * k);
      return { x: den.x + Math.sin(a) * r, z: den.z + Math.cos(a) * r, turn: between(turns, t, (p, q, k) => p + (q - p) * k), sink: Math.min(1, Math.max(0, (t - sinks) / (gone - sinks))) };
    },
  };
}
