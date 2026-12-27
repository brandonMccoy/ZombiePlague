import { PLAYER } from '../src/data/player';
import { DEN } from '../src/data/ratden';
import { RATKING, RAT_ATTACKS } from '../src/data/ratking';
import { UNDERCITY } from '../src/data/undercity';
import { UPGRADES } from '../src/data/upgrades';
import type { WeaponId } from '../src/data/weapons';
import { angleDelta, headingOf } from '../src/sim/math';
import { offLine } from '../src/sim/ratking';
import { NO_INPUT, World } from '../src/sim/world';
import { FOUND } from './haulerfight';

const STEP = 1 / 60;
export const EMPTY_CITY = { ...UNDERCITY, zombies: [], spawns: [] };

export interface Bout { won: boolean; /** Percent of its health left. */ left: number; seconds: number; /** Seconds in each of the three parts. */ parts: number[]; hurt: number; by: Record<string, number>; acts: Record<string, number>; /** Damage taken in each part. */ hurts: number[]; leaps: number; cuts: number; /** Share of the last part in which it could be shot. */ up: number }

/** Plays the fight the way somebody might, like the one of pumperfight.ts. `wits` is how often they heed a warning. */
export function bout(seed: number, weapon: WeaponId, wits: number, cards: readonly string[] = FOUND, keep = weapon === 'shotgun' ? 5.5 : 8): Bout {
  const w = new World(EMPTY_CITY, seed, null, true), p = w.player, luck = w.rng, den = EMPTY_CITY.den!;
  if (weapon !== 'pistol') w.giveWeapon(weapon);
  for (const id of cards) w.progression.take(UPGRADES.find((u) => u.id === id)!);
  p.armor = w.progression.stats.maxArmor * 0.6; p.health = w.progression.stats.maxHealth;
  const by: Record<string, number> = {}, acts: Record<string, number> = {}, parts = [0, 0, 0], hurts = [0, 0, 0];
  let hurt = 0, health = p.health, heeds = true, seen = false, dodge = false, rolled = false, met = 0, side = 1, leaps = 0, cuts = 0, what = '', up = 0;
  for (let i = 0; i < 60 * 500 && (w.ratking?.alive ?? true) && !p.dead; i++) {
    const r = w.ratking, input = { ...NO_INPUT };
    if (r && r.phase === 'fight') {
      if (!met) met = w.time;
      parts[r.anger] += STEP;
      const seenOnes = r.bodies.filter((b) => !b.zombie.under), rats = w.zombies.filter((z) => z.kind === 'rat' && Math.hypot(z.x - p.x, z.z - p.z) < 3.5);
      if (r.anger === 2 && seenOnes.length) up += STEP;
      const near = <T extends { x: number; z: number }>(list: T[]) => [...list].sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0] as T | undefined;
      const aim = r.tailBody ?? near(rats) ?? near(seenOnes.filter((b) => b.act !== 'pipe' || b.phase !== 'hit'));
      if (luck() < 0.004) side = -side;
      const deep = r.water > 0.6, slabs = r.standing.map((n) => ({ n, x: den.x + DEN.slabs[n].x, z: den.z + DEN.slabs[n].z })), hunted = r.bodies.find((b) => b.wants === 'smash' || b.act === 'smash');
      const safe = near(slabs.filter((s) => slabs.length === 1 || !hunted || !heeds || s.n !== hunted.slab))!;
      let best = -Infinity;
      for (let k = 0; k <= 16; k++) {
        const a = (k / 16) * Math.PI * 2, go = k < 16 ? 1 : 0, x = p.x + Math.sin(a) * go * 1.3, z = p.z + Math.cos(a) * go * 1.3, out = Math.hypot(x - den.x, z - den.z);
        let s = 0;
        if (out > 14) s -= (out - 14) * 8;
        if (deep) s -= Math.max(0, Math.hypot(safe.x - x, safe.z - z) - 0.7) * 3;
        for (const b of seenOnes) {
          const dx = x - b.x, dz = z - b.z, d = Math.hypot(dx, dz) || 1, hot = heeds && b.phase !== 'recover';
          if (!deep) s -= b === seenOnes[0] || d < keep ? Math.abs(d - keep) * 0.5 : 0;
          if (!deep && b === seenOnes[0]) s += (side * (Math.sin(a) * (p.z - b.z) - Math.cos(a) * (p.x - b.x)) / d) * 0.6 * go;
          if (hot && (b.act === 'whip' || b.act === 'bite')) s -= Math.max(0, RAT_ATTACKS.whip.reach[b.form] + 0.8 - d) * 3;
          if (hot && ['roll', 'stream', 'grab'].includes(b.act) && !b.tail?.held) s -= Math.max(0, RATKING.radius[b.form] + PLAYER.radius + 0.7 - offLine({ x, z }, b, { x: b.x + Math.sin(b.way) * 30, z: b.z + Math.cos(b.way) * 30 })) * 5;
        }
        if (heeds) for (const o of r.rings) s -= Math.max(0, o.radius + PLAYER.radius + 0.4 - Math.hypot(o.x - x, o.z - z)) * 5;
        if (s > best) { best = s; input.moveX = Math.sin(a) * go; input.moveZ = Math.cos(a) * go; }
      }
      if (aim) {
        const dx = aim.x - p.x, dz = aim.z - p.z;
        input.aimX = dx; input.aimZ = dz; input.aimAssist = true;
        input.fire = Math.abs(angleDelta(p.heading, headingOf(dx, dz))) < 0.15;
      }
      const danger = r.threatens(0.2);
      if (danger && (!seen || (rolled && !p.roll))) dodge = luck() < wits;
      seen = danger; rolled = !!p.roll;
      if (danger && dodge) { input.dodge = true; dodge = false; }
      // Off the slab it goes for, over the water.
      if (deep && hunted && heeds && (hunted.act === 'smash' || hunted.lasts)) {
        const to = slabs.filter((s) => s.n !== hunted.slab).map((s) => ({ s, at: w.leapFrom(s.x - p.x, s.z - p.z) })).find((o) => o.at);
        if (to && Math.hypot(den.x + DEN.slabs[hunted.slab].x - p.x, den.z + DEN.slabs[hunted.slab].z - p.z) < 3) { input.moveX = to.s.x - p.x; input.moveZ = to.s.z - p.z; const n = Math.hypot(input.moveX, input.moveZ); input.moveX /= n; input.moveZ /= n; input.dodge = true; }
      }
    }
    w.step(input, STEP);
    for (const e of w.drainEvents()) {
      if (e.type === 'ratWindup') { acts[e.act] = (acts[e.act] ?? 0) + 1; heeds = luck() < wits; }
      if (e.type === 'playerLeaps') leaps++;
      if (e.type === 'ratTail' && e.beat === 'cut') cuts++;
      if (e.type === 'ratSplat') what = 'splat'; else if (e.type === 'currentRuns') what = 'current'; else if (e.type === 'ratSlams') what = 'reach';
    }
    if (p.health < health) {
      hurt += health - p.health; if (r) hurts[r.anger] += Math.round(health - p.health);
      const hitter = r?.bodies.filter((b) => b.act !== 'move' && b.act !== 'dive').sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0], why = what || hitter?.act || 'rat';
      by[why] = Math.round((by[why] ?? 0) + health - p.health);
    }
    what = '';
    health = p.health;
  }
  return { won: !!w.ratking && !w.ratking.alive, seconds: Math.round(w.time - met), parts: parts.map(Math.round), hurt: Math.round(hurt), hurts, by, acts, left: Math.round((w.ratking?.share ?? 1) * 100), leaps, cuts, up: Math.round((up / Math.max(1, parts[2])) * 100) / 100 };
}
