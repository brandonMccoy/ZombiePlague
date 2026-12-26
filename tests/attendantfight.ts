import { ATTENDANT_ATTACKS } from '../src/data/attendant';
import { GARAGE } from '../src/data/garage';
import { UPGRADES } from '../src/data/upgrades';
import type { WeaponId } from '../src/data/weapons';
import { distanceTo } from '../src/sim/collision';
import { angleDelta, headingOf } from '../src/sim/math';
import { NO_INPUT, World } from '../src/sim/world';
import { FOUND } from './haulerfight';

const STEP = 1 / 60;
export const EMPTY_ROOF = { ...GARAGE, zombies: [], spawns: [] };

export interface Bout { won: boolean; seconds: number; hurt: number; by: Record<string, number>; acts: Record<string, number>; /** Zombies killed, cars left standing, and the most zombies at once. */ killed: number; cars: number; crowd: number; /** Seconds the player wanted to move and did not get anywhere. */ stuck: number }

/** Plays the fight the way somebody might, like the one of haulerfight.ts. */
export function bout(seed: number, weapon: WeaponId, wits: number, cards: readonly string[] = FOUND, keep = weapon === 'shotgun' ? 7 : 11): Bout {
  const w = new World(EMPTY_ROOF, seed, null, true), p = w.player, luck = w.rng, { lot } = EMPTY_ROOF.roof!;
  if (weapon !== 'pistol') w.giveWeapon(weapon);
  for (const id of cards) w.progression.take(UPGRADES.find((u) => u.id === id)!);
  p.armor = w.progression.stats.maxArmor * 0.6; p.health = w.progression.stats.maxHealth;
  const by: Record<string, number> = {}, acts: Record<string, number> = {};
  let hurt = 0, health = p.health, seen = false, dodge = false, met = 0, side = 1, killed = 0, crowd = 0, stuck = 0;
  for (let i = 0; i < 60 * 400 && !w.won && !p.dead; i++) {
    const h = w.attendant, input = { ...NO_INPUT }, was = { x: p.x, z: p.z };
    if (h) {
      if (!met && h.phase === 'fight') met = w.time;
      const dx = p.x - h.x, dz = p.z - h.z, d = Math.hypot(dx, dz) || 1;
      if (luck() < 0.004) side = -side;
      const near = w.zombies.filter((z) => z !== h.zombie && (z.climb ?? 1) > 0.4).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
      crowd = Math.max(crowd, w.zombies.length - 1);
      let best = -Infinity;
      for (let k = 0; k <= 12; k++) {
        const a = (k / 12) * Math.PI * 2, go = k < 12 ? 1 : 0, x = p.x + Math.sin(a) * go * 1.6, z = p.z + Math.cos(a) * go * 1.6;
        let s = -Math.abs(Math.hypot(x - h.x, z - h.z) - keep) * 0.5 + side * (Math.sin(a) * dz - Math.cos(a) * dx) / d * 0.6 * go;
        if (x < lot.x0 + 1 || x > lot.x1 - 1 || z < lot.z0 + 1 || z > lot.z1 - 1) s -= 6;
        if (w.colliders.some((c) => Math.abs(c.x - x) < 8 && distanceTo(c, x, z) < 0.6)) s -= 5;
        for (const o of near.slice(0, 4)) s -= Math.max(0, 3 - Math.hypot(o.x - x, o.z - z)) * 1.6;
        if (h.airborne) s -= Math.max(0, ATTENDANT_ATTACKS.leap.radius + 1 - Math.hypot(h.aim.x - x, h.aim.z - z)) * 3;
        for (const c of w.roofCars) if (c.state === 'flying') s -= Math.max(0, 3.4 - Math.hypot(c.to.x - x, c.to.z - z)) * 3;
        if (h.rolling) { const lx = x - h.x, lz = z - h.z; if (lx * Math.sin(h.heading) + lz * Math.cos(h.heading) > -1 && Math.abs(lx * Math.cos(h.heading) - lz * Math.sin(h.heading)) < 2.6) s -= 5; }
        const item = w.pickups.find((o) => 'item' in o.kind && o.kind.item === 'medkit');
        if (item && p.health < 45) s -= Math.hypot(item.x - x, item.z - z) * 0.8;
        if (s > best) { best = s; input.moveX = Math.sin(a) * go; input.moveZ = Math.cos(a) * go; }
      }
      const foe = near[0] && Math.hypot(near[0].x - p.x, near[0].z - p.z) < 5 ? near[0] : h;
      input.aimX = foe.x - p.x; input.aimZ = foe.z - p.z; input.aimAssist = true;
      input.fire = h.phase === 'fight' && Math.abs(angleDelta(p.heading, headingOf(input.aimX, input.aimZ))) < 0.15;
      const danger = h.threatens(0.22);
      if (danger && !seen) dodge = luck() < wits;
      seen = danger;
      if (h.phase === 'fight' && danger && dodge) { input.dodge = true; dodge = false; }
    }
    w.step(input, STEP);
    if ((input.moveX || input.moveZ) && h?.phase === 'fight' && Math.hypot(p.x - was.x, p.z - was.z) < 0.004) stuck += STEP;
    let what = '';
    for (const e of w.drainEvents()) {
      if (e.type === 'attendantWindup') acts[e.act] = (acts[e.act] ?? 0) + 1;
      if (e.type === 'zombieDied') killed++;
      if (e.type === 'carLands') what = 'throw';
    }
    if (p.health < health) {
      hurt += health - p.health;
      const why = what || (health - p.health < 13 ? 'swarm' : w.roofCars.some((c) => c.state === 'sliding' && c.spent) ? 'slide' : h?.act ?? 'other');
      by[why] = Math.round((by[why] ?? 0) + health - p.health);
    }
    health = p.health;
  }
  return { won: w.won, seconds: Math.round(w.time - met), hurt: Math.round(hurt), by, acts, killed, cars: w.roofCars.filter((c) => c.state === 'parked').length, crowd, stuck: Math.round(stuck * 10) / 10 };
}
