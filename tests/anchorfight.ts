import { ANCHOR_ATTACKS, plaza, SPOTLIGHT, WEATHER, WIRES } from '../src/data/anchor';
import type { LevelDef } from '../src/data/level';
import { PLAYER } from '../src/data/player';
import { UPGRADES } from '../src/data/upgrades';
import type { WeaponId } from '../src/data/weapons';
import { angleDelta, headingOf } from '../src/sim/math';
import { offLine } from '../src/sim/ratking';
import { NO_INPUT, World } from '../src/sim/world';
import { FOUND } from './haulerfight';

const STEP = 1 / 60;
/** Nothing but the plaza, the front of the studio and a street that leads there. */
export const STAGE: LevelDef = {
  goal: { reach: { x0: 13, z0: -20, x1: 21, z1: -12 }, name: 'the park' }, plaza: plaza('The Anchor', 0, 0),
  bounds: { x0: -30, z0: -24, x1: 34, z1: 50 }, start: { x: 0, z: 40, facing: 180 }, roads: [], sidewalks: [], lots: [], parks: [],
  buildings: [{ x0: -18, z0: -8, x1: -5, z1: 0, h: 12, color: 0 }, { x0: 5, z0: -8, x1: 13.5, z1: 0, h: 12, color: 0 }, { x0: -5, z0: -8, x1: 5, z1: -5, h: 12, color: 0 }],
  props: [], weapons: [], throwables: [], items: [{ item: 'allammo', x: -16, z: 12 }, { item: 'medkit', x: 20, z: 19.5 }, { item: 'allammo', x: 8, z: 19.5 }], zombies: [], spawns: [],
};

export interface Bout { won: boolean; left: number; seconds: number; /** Seconds in each of the three parts. */ parts: number[]; hurt: number; hurts: number[]; by: Record<string, number>; acts: Record<string, number>; towers: number; cuts: number; shocks: number; air: number }

/** Plays the fight the way somebody might, like the one of ratfight.ts. `wits` is how often they heed a warning. */
export function bout(seed: number, weapon: WeaponId, wits: number, cards: readonly string[] = FOUND, keep = weapon === 'shotgun' ? 4.5 : 7.5): Bout {
  const w = new World(STAGE, seed, null, true), p = w.player, luck = w.rng, { lot } = STAGE.plaza!;
  if (weapon !== 'pistol') w.giveWeapon(weapon);
  for (const id of cards) w.progression.take(UPGRADES.find((u) => u.id === id)!);
  p.armor = w.progression.stats.maxArmor * 0.6; p.health = w.progression.stats.maxHealth;
  const by: Record<string, number> = {}, acts: Record<string, number> = {}, parts = [0, 0, 0], hurts = [0, 0, 0];
  let hurt = 0, health = p.health, heeds = true, seen = false, dodge = false, rolled = false, met = 0, side = 1, what = '', towers = 0, cuts = 0, shocks = 0, air = 0;
  for (let i = 0; i < 60 * 600 && (w.anchor?.alive ?? true) && !p.dead; i++) {
    const a = w.anchor, input = { ...NO_INPUT };
    if (a && a.phase === 'fight') {
      if (!met) met = w.time;
      parts[a.anger] += STEP; if (a.onAir) air += STEP;
      const lights = a.commercial >= 0 ? a.gear.filter((g) => g.what === 'light' && g.body).map((g) => g.body!) : [];
      const tower = a.act === 'perch' && a.perchOn >= 0 ? a.gear.find((g) => g.what === 'tower' && g.i === a.perchOn)?.body : null, camera = a.onAir ? a.gear.find((g) => g.what === 'camera')?.body : null;
      const aim = lights[0] ?? (heeds ? tower ?? camera : null) ?? (a.zombie.under ? null : a);
      if (luck() < 0.004) side = -side;
      let best = -Infinity;
      for (let k = 0; k <= 16; k++) {
        const way = (k / 16) * Math.PI * 2, go = k < 16 ? 1 : 0, x = p.x + Math.sin(way) * go * 1.3, z = p.z + Math.cos(way) * go * 1.3, at = { x, z }, d = Math.hypot(x - a.x, z - a.z) || 1;
        let s = -Math.max(0, lot.x0 + 1.5 - x, x - lot.x1 + 1.5) * 6 - Math.max(0, lot.z0 + 1.5 - z, z - lot.z1 + 1.5) * 6;
        s -= Math.abs(d - keep) * 0.5;
        s += (side * (Math.sin(way) * (p.z - a.z) - Math.cos(way) * (p.x - a.x)) / d) * 0.6 * go;
        if (a.spot.mends <= 0) s += Math.min(0, Math.hypot(x - a.spot.x, z - a.spot.z) - SPOTLIGHT.draws) * 0.08;
        for (const v of a.vans) if (Math.hypot(v.x - x, v.z - z) < 3.2) s -= 2;
        if (heeds) {
          if (a.act === 'swing') s -= Math.max(0, ANCHOR_ATTACKS.swing.reach[1] + 0.8 - d) * 3;
          if (a.act === 'scream' && a.actPhase !== 'recover') s -= Math.max(0, 1 - Math.abs(angleDelta(a.heading, headingOf(x - a.x, z - a.z))) / 0.6) * 9;
          for (const o of a.dangers) s -= Math.max(0, o.radius + PLAYER.radius + 0.4 - Math.hypot(o.x - x, o.z - z)) * 5;
          const { lane } = a;
          if (lane) s -= Math.max(0, ANCHOR_ATTACKS.van.wide + PLAYER.radius + 0.6 - offLine(at, lane.from, lane.to)) * 6;
          for (const o of a.wires) if (o.live) s -= Math.max(0, WIRES.wide + 1.4 - offLine(at, o, o.tip)) * 5;
          if (a.weather && a.weather.squares[a.squareAt({ x: p.x + Math.sin(way) * go * 4, z: p.z + Math.cos(way) * go * 4 })]) s -= 6;
          if (a.weather && a.weather.squares[a.squareAt(at)]) s -= 3;
        }
        if (s > best) { best = s; input.moveX = Math.sin(way) * go; input.moveZ = Math.cos(way) * go; }
      }
      if (aim) {
        const dx = aim.x - p.x, dz = aim.z - p.z;
        input.aimX = dx; input.aimZ = dz; input.aimAssist = false;
        input.fire = Math.abs(angleDelta(p.heading, headingOf(dx, dz))) < 0.1;
      }
      const danger = a.threatens(0.2);
      if (danger && (!seen || (rolled && !p.roll))) dodge = luck() < wits;
      seen = danger; rolled = !!p.roll;
      if (danger && dodge) { input.dodge = true; dodge = false; }
    }
    w.step(input, STEP);
    for (const e of w.drainEvents()) {
      if (e.type === 'anchorWindup') { acts[e.act] = (acts[e.act] ?? 0) + 1; heeds = luck() < wits; }
      if (e.type === 'towerLands' && e.hit) towers++;
      if (e.type === 'adEnds' && e.cut) cuts++;
      if (e.type === 'wireShocks') { if (e.who === 'boss') shocks++; else what = 'wire'; }
      if (e.type === 'weatherHits') what = 'weather'; else if (e.type === 'vanHits') what = 'van'; else if (e.type === 'deskLands') what = 'desk';
    }
    if (p.health < health && a) {
      hurt += health - p.health; hurts[a.anger] += Math.round(health - p.health);
      const why = what || (a.strikes !== null && a.strikes <= 0 && a.strikes > -WEATHER.fire.lasts ? 'weather' : a.act);
      by[why] = Math.round((by[why] ?? 0) + health - p.health);
    }
    what = '';
    health = p.health;
  }
  return { won: !!w.anchor && !w.anchor.alive, seconds: Math.round(w.time - met), parts: parts.map(Math.round), hurt: Math.round(hurt), hurts, by, acts, left: Math.round((w.anchor?.share ?? 1) * 100), towers, cuts, shocks, air: Math.round(air) };
}
