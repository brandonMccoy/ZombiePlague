import { FOREST } from '../src/data/forest';
import { UPGRADES } from '../src/data/upgrades';
import { angleDelta, headingOf } from '../src/sim/math';
import { NO_INPUT, World } from '../src/sim/world';

const STEP = 1 / 60, EMPTY = { ...FOREST, zombies: [], spawns: [] };

/** What somebody has about them after two levels and a walk through the woods. */
export const USUAL = ['hollow_points', 'hollow_points', 'quick_trigger', 'fast_hands', 'thick_skin', 'extended_mags', 'padded_jacket', 'heavy_rounds'];

/** Plays the fight the way somebody might: keeps its distance, shoots the weakest head, and rolls from most of what it sees coming. */
export function fight(seed: number, weapon: 'pistol' | 'shotgun' | 'smg' | 'rifle', wits: number, cards: readonly string[] = []): { won: boolean; seconds: number; hurt: number; metres: number; by: Record<string, number> } {
  const w = new World(EMPTY, seed), p = w.player, luck = w.rng;
  if (weapon !== 'pistol') w.giveWeapon(weapon);
  for (const id of cards) w.progression.take(UPGRADES.find((u) => u.id === id)!);
  if (cards.length) { p.armor = w.progression.stats.maxArmor * 0.6; p.health = w.progression.stats.maxHealth; }
  p.x = w.span!.x + 31; p.z = w.span!.z;
  const by: Record<string, number> = {};
  let noticed: object | undefined, steps = false;
  let hurt = 0, health = p.health, seen = false, dodge = false, met = 0, from = p.x;
  for (let i = 0; i < 60 * 420 && !w.won && !p.dead; i++) {
    const b = w.boss, input = { ...NO_INPUT };
    if (b) {
      if (!met && b.phase === 'fight') { met = w.time; from = p.x; }
      const gap = p.x - b.x, head = b.alive.reduce((a, h) => (h.zombie.health < a.zombie.health ? h : a), b.alive[0]);
      const want = weapon === 'shotgun' ? 13 : 15;
      input.moveX = gap < want ? 1 : gap > want + 2.5 ? -0.6 : 0;
      const pool = w.puddles.find((o) => Math.hypot(o.x - p.x, o.z - p.z) < 5), item = w.pickups.filter((o) => o.x > b.x + 12 && o.x < b.x + 24)[0];
      if (pool) { input.moveX = Math.max(0.3, Math.sign(p.x - pool.x)); input.moveZ = Math.abs(pool.z - w.span!.z) > 3 ? -Math.sign(pool.z - w.span!.z) : p.z > pool.z ? 1 : -1; } else if (item) { input.moveZ = Math.sign(item.z - p.z) * Math.min(1, Math.abs(item.z - p.z)); if (item.x > p.x) input.moveX = 1; }
      // Round whatever stands in the way.
      if (w.span!.cars.some((c) => !c.thrown && c.x > p.x && c.x - p.x < 5 && Math.abs(c.z - p.z) < 1.7)) input.moveZ = p.z > w.span!.z ? -1 : 1;
      if (head) { input.aimX = head.zombie.x - p.x; input.aimZ = head.zombie.z - p.z; input.fire = Math.abs(angleDelta(p.heading, headingOf(input.aimX, input.aimZ))) < 0.15; }
      // Steps out of the lane of a head that draws back, if it notices.
      const blow = b.alive.find((h) => h.act === 'strike' && h.phase === 'windup' && h.time > 0.3 && Math.abs(h.aim.z - p.z) < 3.3);
      if (blow !== noticed) { noticed = blow; steps = luck() < wits; }
      if (blow && steps) input.moveZ = Math.abs(blow.aim.z - w.span!.z) > 3 ? -Math.sign(blow.aim.z - w.span!.z) : p.z > blow.aim.z ? 1 : -1;
      const danger = b.threatens(0.22);
      if (danger && !seen) dodge = luck() < wits;
      seen = danger;
      if (danger && dodge) { input.dodge = true; dodge = false; if (!input.moveZ) input.moveZ = p.z > w.span!.z ? -1 : 1; }
    } else input.moveX = 1;
    w.step(input, STEP);
    const events = w.drainEvents();
    if (p.health < health) {
      hurt += health - p.health;
      const pool = events.some((e) => e.type === 'playerHurt' && e.slow), busy = b?.alive.filter((h) => h.phase === 'hit' && h.spent)[0];
      const why = pool ? 'pool' : w.span!.cars.some((c) => c.thrown?.hit && Math.abs(c.x - p.x) < 4) ? 'car' : busy ? busy.act : b?.charging ? 'ram' : events.some((e) => e.type === 'acidLands') ? 'splash' : events.some((e) => e.type === 'detonated') ? 'blast' : 'trample';
      by[why] = Math.round((by[why] ?? 0) + health - p.health);
    }
    health = p.health;
  }
  return { won: w.won, seconds: w.time - met, hurt, metres: p.x - from, by };
}
