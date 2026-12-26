import { MERCY_GAP } from '../src/data/mercygap';
import { CAN_FIRE, PUMPER_ATTACKS } from '../src/data/pumper';
import { explosive } from '../src/data/props';
import { UPGRADES } from '../src/data/upgrades';
import type { WeaponId } from '../src/data/weapons';
import { distanceTo } from '../src/sim/collision';
import { angleDelta, headingOf } from '../src/sim/math';
import { NO_INPUT, World } from '../src/sim/world';
import { FOUND } from './haulerfight';

const STEP = 1 / 60;
export const EMPTY_GAP = { ...MERCY_GAP, zombies: [], spawns: [] };

export interface Bout { won: boolean; /** Percent of his health left, and drinks he had. */ left: number; drinks: number; seconds: number; hurt: number; by: Record<string, number>; acts: Record<string, number>; /** Seconds the player wanted to move and did not get anywhere. */ stuck: number }

/** Plays the fight the way somebody might, like the one of haulerfight.ts. `wits` is how often they heed a warning. */
export function bout(seed: number, weapon: WeaponId, wits: number, cards: readonly string[] = FOUND, keep = weapon === 'shotgun' ? 6 : 9): Bout {
  const w = new World(EMPTY_GAP, seed, null, true), p = w.player, luck = w.rng, { lot } = EMPTY_GAP.station!;
  if (weapon !== 'pistol') w.giveWeapon(weapon);
  for (const id of cards) w.progression.take(UPGRADES.find((u) => u.id === id)!);
  p.armor = w.progression.stats.maxArmor * 0.6; p.health = w.progression.stats.maxHealth;
  const by: Record<string, number> = {}, acts: Record<string, number> = {};
  let hurt = 0, health = p.health, heeds = true, seen = false, dodge = false, rolled = false, met = 0, side = 1, stuck = 0;
  for (let i = 0; i < 60 * 400 && (w.pumper?.alive ?? true) && !p.dead; i++) {
    const h = w.pumper, input = { ...NO_INPUT }, was = { x: p.x, z: p.z };
    if (h) {
      if (!met && h.phase === 'fight') met = w.time;
      const dx = p.x - h.x, dz = p.z - h.z, d = Math.hypot(dx, dz) || 1, hot = (h.warning || h.flaming) && heeds;
      if (luck() < 0.004) side = -side;
      let best = -Infinity;
      for (let k = 0; k <= 12; k++) {
        const a = (k / 12) * Math.PI * 2, go = k < 12 ? 1 : 0, x = p.x + Math.sin(a) * go * 1.4, z = p.z + Math.cos(a) * go * 1.4, lx = x - h.x, lz = z - h.z;
        let s = -Math.abs(Math.hypot(lx, lz) - keep) * 0.5 + side * (Math.sin(a) * dz - Math.cos(a) * dx) / d * 0.6 * go;
        if (x < lot.x0 + 0.8 || x > lot.x1 - 0.8 || z < lot.z0 + 0.8 || z > lot.z1 - 0.8) s -= 6;
        if (w.colliders.some((c) => Math.abs(c.x - x) < 8 && distanceTo(c, x, z) < 0.6)) s -= 5;
        // Out of the line, or into a corner on his side.
        if (hot && h.act === 'line') { const along = lx * Math.sin(h.way) + lz * Math.cos(h.way), off = Math.abs(lx * Math.cos(h.way) - lz * Math.sin(h.way)); if (along > -1) s -= Math.max(0, PUMPER_ATTACKS.line.narrow + along * PUMPER_ATTACKS.line.widens + 0.8 - off) * 4; }
        if (hot && h.act === 'sweep') { const top = h.z < EMPTY_GAP.station!.z + 7; s -= (top ? z - lot.z0 : lot.z1 - z) * 1.5; s += Math.min(8, Math.abs(lx)) * 0.8; }
        for (const c of h.flying) s -= Math.max(0, 3.6 - Math.hypot(c.to.x - x, c.to.z - z)) * 3;
        for (const o of w.objects) if (explosive(o.prop)) s -= Math.max(0, 3.6 - Math.hypot(o.x - x, o.z - z)) * 3;
        for (const f of w.patches) s -= Math.max(0, CAN_FIRE.radius + 0.7 - Math.hypot(f.x - x, f.z - z)) * 5;
        if (s > best) { best = s; input.moveX = Math.sin(a) * go; input.moveZ = Math.cos(a) * go; }
      }
      input.aimX = -dx; input.aimZ = -dz; input.aimAssist = true;
      input.fire = h.phase === 'fight' && Math.abs(angleDelta(p.heading, headingOf(-dx, -dz))) < 0.15;
      const danger = h.threatens(0.2);
      if (danger && (!seen || (rolled && !p.roll))) dodge = luck() < wits;
      seen = danger; rolled = !!p.roll;
      if (h.phase === 'fight' && danger && dodge) { input.dodge = true; dodge = false; }
    }
    w.step(input, STEP);
    if ((input.moveX || input.moveZ) && h?.phase === 'fight' && Math.hypot(p.x - was.x, p.z - was.z) < 0.004) stuck += STEP;
    let what = '';
    for (const e of w.drainEvents()) {
      if (e.type === 'pumperWindup') { acts[e.act] = (acts[e.act] ?? 0) + 1; heeds = luck() < wits; }
      if (e.type === 'detonated') what = 'blast';
    }
    if (p.health < health) {
      hurt += health - p.health;
      const why = what || (h?.flaming ? h.act : 'burning');
      by[why] = Math.round((by[why] ?? 0) + health - p.health);
    }
    health = p.health;
  }
  return { won: !!w.pumper && !w.pumper.alive, seconds: Math.round(w.time - met), hurt: Math.round(hurt), by, acts, left: Math.round((w.pumper?.share ?? 1) * 100), drinks: w.pumper?.drinks ?? 0, stuck: Math.round(stuck * 10) / 10 };
}
