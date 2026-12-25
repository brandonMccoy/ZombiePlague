import { UPGRADES } from '../src/data/upgrades';
import { WAY_OUT } from '../src/data/wayout';
import type { WeaponId } from '../src/data/weapons';
import { angleDelta, headingOf } from '../src/sim/math';
import { NO_INPUT, World } from '../src/sim/world';

const STEP = 1 / 60;
export const EMPTY_LOT = { ...WAY_OUT, zombies: [], spawns: [] };

/** What somebody has about them after the streets of the first level. */
export const FOUND = ['hollow_points', 'quick_trigger', 'fast_hands', 'thick_skin', 'extended_mags', 'padded_jacket'];

export interface Bout { won: boolean; seconds: number; hurt: number; by: Record<string, number>; acts: Record<string, number>; /** The largest share of the lot under acid. */ sour: number }

/** Plays the fight the way somebody might: keeps some distance, circles, steps out of the way of limbs, and rolls from most of what it sees coming. */
export function bout(seed: number, weapon: WeaponId, wits: number, cards: readonly string[] = FOUND, /** Metres it tries to keep between them. */ keep = weapon === 'shotgun' ? 6.5 : 10): Bout {
  const w = new World(EMPTY_LOT, seed, null, true), p = w.player, luck = w.rng, { roam } = EMPTY_LOT.lot!;
  if (weapon !== 'pistol') w.giveWeapon(weapon);
  for (const id of cards) w.progression.take(UPGRADES.find((u) => u.id === id)!);
  p.armor = w.progression.stats.maxArmor * 0.6; p.health = w.progression.stats.maxHealth;
  const by: Record<string, number> = {}, acts: Record<string, number> = {};
  let hurt = 0, health = p.health, seen = false, dodge = false, met = 0, side = 1, sour = 0;
  for (let i = 0; i < 60 * 400 && !w.won && !p.dead; i++) {
    const h = w.hauler, input = { ...NO_INPUT };
    if (h) {
      if (!met && h.phase === 'fight') met = w.time;
      const dx = p.x - h.x, dz = p.z - h.z, d = Math.hypot(dx, dz) || 1, want = keep;
      if (luck() < 0.004) side = -side;
      // Every way it could step, and how good that spot would be.
      let best = -Infinity;
      for (let k = 0; k <= 12; k++) {
        const a = (k / 12) * Math.PI * 2, go = k < 12 ? 1 : 0, x = p.x + Math.sin(a) * go * 1.6, z = p.z + Math.cos(a) * go * 1.6;
        let s = -Math.abs(Math.hypot(x - h.x, z - h.z) - want) * 0.5 + side * (Math.sin(a) * dz - Math.cos(a) * dx) / d * 0.6 * go;
        if (x < roam.x0 - 1 || x > roam.x1 + 1 || z < roam.z0 || z > roam.z1) s -= 6;
        if (w.puddles.some((o) => Math.hypot(o.x - x, o.z - z) < 1.6)) s -= 4;
        const paths = h.spasm ? h.ways.map((heading) => ({ x: h.x, z: h.z, heading })) : h.limbs.filter((l) => !l.spent);
        for (const l of paths) {
          const lx = x - l.x, lz = z - l.z;
          if (lx * Math.sin(l.heading) + lz * Math.cos(l.heading) > -1 && Math.abs(lx * Math.cos(l.heading) - lz * Math.sin(l.heading)) < 1.1) s -= 5;
        }
        const item = w.pickups.find((o) => 'item' in o.kind && o.kind.item === 'medkit');
        if (item && p.health < 45) s -= Math.hypot(item.x - x, item.z - z) * 0.8;
        if (s > best) { best = s; input.moveX = Math.sin(a) * go; input.moveZ = Math.cos(a) * go; }
      }
      input.aimX = -dx; input.aimZ = -dz; input.aimAssist = true;
      input.fire = h.phase === 'fight' && Math.abs(angleDelta(p.heading, headingOf(-dx, -dz))) < 0.15;
      const danger = h.threatens(0.22);
      if (danger && !seen) dodge = luck() < wits;
      seen = danger;
      if (danger && dodge) { input.dodge = true; dodge = false; }
    }
    w.step(input, STEP);
    for (const e of w.drainEvents()) if (e.type === 'haulerWindup') acts[e.act] = (acts[e.act] ?? 0) + 1;
    if (i % 30 === 0) {
      let wet = 0, all = 0;
      for (let x = roam.x0; x <= roam.x1; x += 1) for (let z = roam.z0; z <= roam.z1; z += 1) { all++; if (w.puddles.some((o) => Math.hypot(o.x - x, o.z - z) < 1.3)) wet++; }
      sour = Math.max(sour, wet / all);
    }
    if (p.health < health) {
      hurt += health - p.health;
      const near = p.ailing.active.acid || w.puddles.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < 1.2), hit = health - p.health > 5;
      const why = !hit && near ? 'acid' : h?.limbs.some((l) => l.glow) || h?.act === 'burst' ? 'burst' : h?.act ?? 'other';
      by[why] = Math.round((by[why] ?? 0) + health - p.health);
    }
    health = p.health;
  }
  return { won: w.won, seconds: Math.round(w.time - met), hurt: Math.round(hurt), by, acts, sour: Math.round(sour * 100) / 100 };
}
