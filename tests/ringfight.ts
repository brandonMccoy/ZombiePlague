import type { LevelDef } from '../src/data/level';
import { PLAYER } from '../src/data/player';
import { BIGTOP, bigTop, CANVAS, ELEPHANT, RING_ATTACKS } from '../src/data/ringmaster';
import { UPGRADES } from '../src/data/upgrades';
import type { WeaponId } from '../src/data/weapons';
import { angleDelta, headingOf } from '../src/sim/math';
import { offLine } from '../src/sim/ratking';
import { ahead, apart, toward } from '../src/sim/ringmaster';
import { NO_INPUT, World } from '../src/sim/world';
import { FOUND } from './haulerfight';

const STEP = 1 / 60;
/** Nothing but the big top and a lane that leads there. */
export const STAGE: LevelDef = {
  goal: { reach: { x0: -4, z0: -4, x1: 4, z1: 4 }, name: 'the big top' }, ring: bigTop('The Ringmaster', 0, 0),
  bounds: { x0: -34, z0: -34, x1: 34, z1: 50 }, start: { x: 0, z: 40, facing: 180 }, roads: [], sidewalks: [], lots: [], parks: [], buildings: [],
  props: [], weapons: [], throwables: [], items: [{ item: 'allammo', x: -9, z: 9 }, { item: 'allammo', x: 9, z: 9 }, { item: 'medkit', x: 11.5, z: 0 }], zombies: [], spawns: [],
};

export interface Bout { won: boolean; left: number; seconds: number; /** Seconds in each of the four parts. */ parts: number[]; hurt: number; hurts: number[]; by: Record<string, number>; acts: Record<string, number>; poles: number; backfires: number; found: number }

/** Plays the fight the way somebody might, like the one of anchorfight.ts. `wits` is how often they heed a warning. */
export function bout(seed: number, weapon: WeaponId, wits: number, cards: readonly string[] = FOUND, keep = weapon === 'shotgun' ? 4.5 : 7.5): Bout {
  const w = new World(STAGE, seed, null, true), p = w.player, luck = w.rng, at = STAGE.ring!;
  if (weapon !== 'pistol') w.giveWeapon(weapon);
  for (const id of cards) w.progression.take(UPGRADES.find((u) => u.id === id)!);
  p.armor = w.progression.stats.maxArmor * 0.6; p.health = w.progression.stats.maxHealth;
  const by: Record<string, number> = {}, acts: Record<string, number> = {}, parts = [0, 0, 0, 0], hurts = [0, 0, 0, 0];
  let hurt = 0, health = p.health, heeds = true, seen = false, dodge = false, rolled = false, met = 0, side = 1, poles = 0, backfires = 0, found = 0, guess = -1;
  for (let i = 0; i < 60 * 700 && (w.ringmaster?.alive ?? true) && !p.dead; i++) {
    const r = w.ringmaster, input = { ...NO_INPUT };
    if (r && r.phase === 'fight') {
      if (!met) met = w.time;
      parts[r.anger] += STEP;
      const big = r.elephant?.alive ? r.elephant : null, foe = big ?? r;
      // They lose sight of the right box now and then.
      if (!r.asks) guess = -1; else if (guess < 0) guess = luck() < 0.35 + wits * 0.35 ? r.boxes.findIndex((b) => b.holds) : Math.floor(luck() * 3) % 3;
      if (guess >= 0 && r.boxes[guess].state !== 'whole') guess = r.boxes.findIndex((b) => b.state === 'whole');
      const box = guess >= 0 ? r.gear.find((g) => g.what === 'box' && g.i === guess)?.body : null, gun = r.gear.find((g) => g.what === 'cannon')?.body;
      const aim = box ?? (gun && !gun.under && heeds ? gun : null) ?? (foe.zombie.under ? null : foe);
      if (luck() < 0.004) side = -side;
      let best = -Infinity;
      for (let k = 0; k <= 16; k++) {
        const way = (k / 16) * Math.PI * 2, go = k < 16 ? 1 : 0, o = ahead(p, way, go * 1.3), d = apart(o, foe) || 1;
        let s = -Math.max(0, apart(o, at) - BIGTOP.radius + 1.6) * 6;
        s -= Math.abs(d - (big ? 8.5 : keep)) * 0.5;
        s += (side * (Math.sin(way) * (p.z - foe.z) - Math.cos(way) * (p.x - foe.x)) / d) * 0.6 * go;
        for (const c of r.canvases) s -= Math.max(0, CANVAS.radius + 0.9 - apart(o, c)) * 6;
        if (apart(o, r.cannonAt) < 2.6) s -= 2;
        if (heeds) {
          const { line } = r;
          if (line) s -= Math.max(0, RING_ATTACKS.whip.wide + PLAYER.radius + 0.5 - offLine(o, line.from, line.to)) * 6;
          for (const q of r.dangers) s -= Math.max(0, q.radius + PLAYER.radius + 0.4 - apart(q, o)) * 5;
          for (const h of r.hoops) if (apart(h, p) < 6) s -= Math.max(0, 1.3 - offLine(o, h, ahead(h, h.way, 6))) * 4;
          if (r.hat.state !== 'worn') s -= Math.max(0, 2 - offLine(o, r.hat, r.hat.state === 'back' ? r : r.hat.to)) * 4;
          if (big) {
            const { lane } = big;
            if (lane) s -= Math.max(0, ELEPHANT.charge.wide + PLAYER.radius + 0.7 - offLine(o, lane.from, lane.to)) * 6;
            if (big.act === 'spray') s -= Math.max(0, 0.7 - Math.abs(angleDelta(big.jet, toward(big.brow, o)))) * 8 - Math.min(0, 11 - apart(big.brow, o));
            // With a pole between the two of them it runs into it.
            if (big.act === 'walk') for (const q of r.poles) if (q.state === 'up') s += Math.max(0, 1.4 - offLine(q, big, o)) * (apart(big, q) < apart(big, o) ? 2.4 : 0);
          }
        }
        if (s > best) { best = s; input.moveX = Math.sin(way) * go; input.moveZ = Math.cos(way) * go; }
      }
      if (aim) {
        const dx = aim.x - p.x, dz = aim.z - p.z;
        input.aimX = dx; input.aimZ = dz; input.aimAssist = false;
        input.fire = Math.abs(angleDelta(p.heading, headingOf(dx, dz))) < 0.1;
      }
      const danger = r.threatens(0.2);
      if (danger && (!seen || (rolled && !p.roll))) dodge = luck() < wits;
      seen = danger; rolled = !!p.roll;
      if (danger && dodge) { input.dodge = true; dodge = false; }
    }
    w.step(input, STEP);
    let what = '';
    for (const e of w.drainEvents()) {
      if (e.type === 'ringWindup' || e.type === 'elephantWindup') { acts[e.act] = (acts[e.act] ?? 0) + 1; heeds = luck() < wits; }
      if (e.type === 'poleFalls') poles++;
      if (e.type === 'cannonBackfires') backfires++;
      if (e.type === 'boxFound') found++;
      if (e.type === 'whipCracks') what = 'whip'; else if (e.type === 'ringLands') what = 'cannon'; else if (e.type === 'rocketBursts' || e.type === 'boxBursts') what = 'fireworks'; else if (e.type === 'canvasLands') what = 'canvas';
    }
    if (p.health < health && r) {
      hurt += health - p.health; hurts[r.anger] += Math.round(health - p.health);
      const why = what || (r.ablaze(p) ? 'burning' : r.hoops.some((h) => apart(h, p) < 2) ? 'hoop' : r.hat.state !== 'worn' && apart(r.hat, p) < 1.6 ? 'hat' : r.elephant?.waves.some((v) => Math.abs(apart(v, p) - v.r) < 1.2) ? 'stomp' : r.elephant?.alive && r.elephant.act !== 'walk' ? r.elephant.act : 'ailment');
      by[why] = Math.round((by[why] ?? 0) + health - p.health);
    }
    health = p.health;
  }
  const r = w.ringmaster;
  return { won: !!r && !r.alive, seconds: Math.round(w.time - met), parts: parts.map(Math.round), hurt: Math.round(hurt), hurts, by, acts, left: Math.round((r?.share ?? 1) * 100), poles, backfires, found };
}
