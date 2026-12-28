import type { LevelDef } from '../src/data/level';
import { PLAYER } from '../src/data/player';
import { BEAR_ATTACKS, BEAR_CRASH } from '../src/data/polar';
import { HOP, outside, POOL, RINK, rink, SLABS } from '../src/data/rink';
import { UPGRADES } from '../src/data/upgrades';
import type { WeaponId } from '../src/data/weapons';
import { angleDelta, headingOf } from '../src/sim/math';
import { offLine } from '../src/sim/ratking';
import { ahead, apart, toward } from '../src/sim/ringmaster';
import { NO_INPUT, World } from '../src/sim/world';
import { FOUND } from './haulerfight';

const STEP = 1 / 60;
/** Nothing but the pool and a lane that leads there. */
export const STAGE: LevelDef = {
  goal: { reach: { x0: -23, z0: 3, x1: -19, z1: 7 }, name: 'the polar bear' }, rink: rink('Snowflake', 0, 0),
  bounds: { x0: -34, z0: -30, x1: 34, z1: 50 }, start: { x: -22, z: 5.3, facing: 90 }, roads: [], sidewalks: [], lots: [], parks: [], buildings: [],
  props: [], weapons: [], throwables: [], items: [{ item: 'allammo', x: -13, z: 8.5 }, { item: 'allammo', x: 13, z: 8.5 }, { item: 'medkit', x: 0, z: 9 }, { item: 'medkit', x: 15, z: -3 }], zombies: [], spawns: [],
};
/** Metres the player is off the ice, where there is any. Below zero is safe. */
export const wet = (w: World): number => { const p = w.player, b = w.bear; return b?.broken ? Math.min(...b.standing.map((i) => outside(SLABS[i], p.x, p.z))) : outside(POOL, p.x, p.z); };

export interface Bout { won: boolean; left: number; seconds: number; /** Seconds in each of the four parts. */ parts: number[]; hurt: number; hurts: number[]; by: Record<string, number>; acts: Record<string, number>; caught: boolean | null; stuns: number; hops: number; plates: number }

/** Plays the fight the way somebody might, like the one of ringfight.ts. `wits` is how often they heed a warning. */
export function bout(seed: number, weapon: WeaponId, wits: number, cards: readonly string[] = FOUND, keep = weapon === 'shotgun' ? 5 : 8): Bout {
  const w = new World(STAGE, seed, null, true), p = w.player, luck = w.rng;
  if (weapon !== 'pistol') w.giveWeapon(weapon);
  for (const id of cards) w.progression.take(UPGRADES.find((u) => u.id === id)!);
  p.armor = w.progression.stats.maxArmor * 0.6; p.health = w.progression.stats.maxHealth;
  const by: Record<string, number> = {}, acts: Record<string, number> = {}, parts = [0, 0, 0, 0], hurts = [0, 0, 0, 0];
  let hurt = 0, health = p.health, heeds = true, seen = false, dodge = false, rolled = false, met = 0, side = 1, caught: boolean | null = null, stuns = 0, hops = 0, plates = 0;
  for (let i = 0; i < 60 * 600 && (w.bear?.alive ?? true) && !p.dead; i++) {
    const r = w.bear, input = { ...NO_INPUT };
    if (r && !r.holds) {
      if (!met) met = w.time;
      parts[r.anger] += STEP;
      if (luck() < 0.004) side = -side;
      const here = r.broken ? r.slabAt(p) : -1, { lane } = r, breath = r.act === 'breath' && r.actPhase !== 'recover', { shakes } = r;
      let best = -Infinity;
      for (let k = 0; k <= 16; k++) {
        const way = (k / 16) * Math.PI * 2, go = k < 16 ? 1 : 0, o = ahead(p, way, go * 1.3), d = apart(o, r) || 1, q = r.own(o);
        let s = -Math.max(0, outside(r.broken ? SLABS[here] : POOL, q.x, q.z) + 0.8) * 7;
        s -= Math.abs(Math.min(d, 14) - keep) * (r.under ? 0.05 : 0.5);
        s += (side * (Math.sin(way) * (p.z - r.z) - Math.cos(way) * (p.x - r.x)) / d) * 0.6 * go;
        if (r.under) s += go * 0.8;
        for (const h of r.holes) s -= Math.max(0, 2.8 - apart(o, h)) * 3;
        for (const b of r.bergs) if (b.up) s -= Math.max(0, 2.1 - apart(o, b)) * 3;
        if (heeds) {
          if (lane) s -= Math.max(0, BEAR_ATTACKS.slide.wide + PLAYER.radius + 0.6 - offLine(o, lane.from, lane.to)) * 5;
          for (const z of r.dangers) s -= Math.max(0, z.radius + PLAYER.radius + 0.4 - apart(z, o)) * 5;
          // Behind the nearest iceberg, seen from him.
          if (breath) { const spots = r.bergs.filter((b) => b.up).map((b) => ahead(b, toward(r, b), 2.3)); if (spots.length) s -= Math.min(...spots.map((b) => apart(b, o))) * 2.5; }
          if (r.crash >= 0 && r.crash < BEAR_CRASH.breaks) s -= Math.max(0, 4 - Math.abs(q.z - RINK.bridge.z)) * 5;
        }
        if (s > best) { best = s; input.moveX = Math.sin(way) * go; input.moveZ = Math.cos(way) * go; }
      }
      if (!r.under) {
        const dx = r.x - p.x, dz = r.z - p.z;
        input.aimX = dx; input.aimZ = dz; input.aimAssist = false;
        input.fire = Math.abs(angleDelta(p.heading, headingOf(dx, dz))) < 0.12;
      }
      // Off a slab that shakes, to the one that is farthest from him.
      const leaves = !!shakes && shakes.slab === here && shakes.k > 0.25;
      const danger = leaves || r.threatens(0.2);
      if (danger && (!seen || (rolled && !p.roll))) dodge = luck() < wits;
      seen = danger; rolled = !!p.roll;
      if (danger && dodge) {
        if (r.broken) {
          let far = -1;
          for (let k = 0; k < 16; k++) { const way = (k / 16) * Math.PI * 2, to = r.hop(Math.sin(way), Math.cos(way)); if (to && apart(to, r) > far) { far = apart(to, r); input.moveX = Math.sin(way); input.moveZ = Math.cos(way); } }
          // Nothing in reach from here: to the edge first, toward the nearest other slab.
          if (far < 0 && leaves) { const to = r.middle(r.slabAt(p, here)), way = toward(p, to); input.moveX = Math.sin(way); input.moveZ = Math.cos(way); }
          if (far >= 0 || !leaves) { input.dodge = true; dodge = false; }
        } else { input.dodge = true; dodge = false; }
      }
    }
    w.step(input, STEP);
    let what = '';
    for (const e of w.drainEvents()) {
      if (e.type === 'bearWindup') { acts[e.act] = (acts[e.act] ?? 0) + 1; heeds = luck() < wits; }
      if (e.type === 'crashBeat' && e.beat === 'gives') caught = e.caught;
      if (e.type === 'bearStunned') stuns++;
      if (e.type === 'playerLeaps') hops++;
      if (e.type === 'plateBreaks') plates++;
      if (e.type === 'lionLands') what = 'lion'; else if (e.type === 'bearBursts' && e.radius < 3) what = 'dive';
    }
    if (p.health < health && r) {
      hurt += health - p.health; hurts[r.anger] += Math.round(health - p.health);
      const why = what || (r.rings.some((v) => Math.abs(apart(v, p) - v.r) < 1.2) ? 'ring' : r.crash >= 0 ? 'train' : r.act);
      by[why] = Math.round((by[why] ?? 0) + health - p.health);
    }
    health = p.health;
  }
  const r = w.bear;
  return { won: !!r && !r.alive, seconds: Math.round(w.time - met), parts: parts.map(Math.round), hurt: Math.round(hurt), hurts, by, acts, left: Math.round((r?.share ?? 1) * 100), caught, stuns, hops, plates };
}
export { HOP };
