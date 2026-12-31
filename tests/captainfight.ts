import { CAPTAIN_ATTACKS } from '../src/data/captain';
import type { LevelDef } from '../src/data/level';
import { DECKS, PIECES, pier } from '../src/data/pier';
import { PLAYER } from '../src/data/player';
import { outside } from '../src/data/rink';
import { UPGRADES } from '../src/data/upgrades';
import type { WeaponId } from '../src/data/weapons';
import { angleDelta, headingOf } from '../src/sim/math';
import { offLine } from '../src/sim/ratking';
import { ahead, apart, toward } from '../src/sim/ringmaster';
import { NO_INPUT, World } from '../src/sim/world';
import { FOUND } from './haulerfight';

const STEP = 1 / 60;
/** Nothing but the pier, without the boat ride that leads there. */
export const STAGE: LevelDef = {
  goal: { reach: { x0: 40, z0: 40, x1: 42, z1: 42 }, name: 'the pier' }, pier: pier('The Captain', 0, 0),
  bounds: { x0: -72, z0: -40, x1: 44, z1: 44 }, start: { x: -20, z: -13.5, facing: 90 }, roads: [], sidewalks: [], lots: [], parks: [], buildings: [],
  props: [], weapons: [], throwables: [], items: [{ item: 'allammo', x: -11.5, z: 6.6 }, { item: 'allammo', x: -34, z: 6.6 }, { item: 'allammo', x: -59, z: 7 }, { item: 'medkit', x: -26, z: 0.4 }, { item: 'medkit', x: -43, z: 7.4 }, { item: 'medkit', x: -59, z: -7 }], zombies: [], spawns: [],
};
/** Metres the player is off the deck, where there is any. Below zero is safe. */
export const wet = (w: World): number => { const { player: p, captain: c } = w; return Math.min(...(c?.broken ? c.standing.map((i) => PIECES[i]) : DECKS).map((s) => outside(s, p.x, p.z))); };

export interface Bout { won: boolean; left: number; seconds: number; /** Seconds in each of the four parts. */ parts: number[]; hurt: number; hurts: number[]; by: Record<string, number>; acts: Record<string, number>; hops: number; stuns: number; sunk: number; most: number }

/** Plays the fight the way somebody might, like the one of polarfight.ts. `wits` is how often they heed a warning. */
export function bout(seed: number, weapon: WeaponId, wits: number, cards: readonly string[] = FOUND, keep = weapon === 'shotgun' ? 5 : 8.5): Bout {
  const w = new World(STAGE, seed, null, true), p = w.player, luck = w.rng;
  if (weapon !== 'pistol') w.giveWeapon(weapon);
  for (const id of cards) w.progression.take(UPGRADES.find((u) => u.id === id)!);
  p.armor = w.progression.stats.maxArmor * 0.6; p.health = w.progression.stats.maxHealth;
  const by: Record<string, number> = {}, acts: Record<string, number> = {}, parts = [0, 0, 0, 0], hurts = [0, 0, 0, 0];
  let hurt = 0, health = p.health, heeds = true, seen = false, dodge = false, rolled = false, met = 0, side = 1, stuns = 0, hops = 0, sunk = 0, most = -9;
  for (let i = 0; i < 60 * 600 && (w.captain?.alive ?? true) && !p.dead; i++) {
    const r = w.captain, input = { ...NO_INPUT };
    if (r && !r.holds) {
      if (!met) met = w.time;
      if (r.phase === 'fight' && !p.roll) most = Math.max(most, wet(w));
      parts[r.anger] += STEP;
      if (luck() < 0.004) side = -side;
      const here = r.broken ? r.pieceAt(p) : -1, { lane, shakes } = r, deck = r.broken ? [PIECES[here]] : DECKS;
      let best = -Infinity;
      for (let k = 0; k <= 16; k++) {
        const way = (k / 16) * Math.PI * 2, go = k < 16 ? 1 : 0, o = ahead(p, way, go * 1.3), d = apart(o, r) || 1, q = r.own(o);
        let s = -Math.max(0, Math.min(...deck.map((e) => outside(e, q.x, q.z))) + 0.8) * 7;
        s -= Math.abs(Math.min(d, 14) - keep) * (r.up ? 0.5 : 0.05);
        s += (side * (Math.sin(way) * (p.z - r.z) - Math.cos(way) * (p.x - r.x)) / d) * 0.6 * go;
        if (!r.up) s += go * 0.8;
        for (const c of r.crates) if (c.state === 'lies') s -= Math.max(0, 2.4 - apart(o, c)) * 2;
        if (r.ablaze(o)) s -= 6;
        if (r.act === 'haul') s -= Math.max(0, 6 - apart(o, r.boat)) * 2;
        if (heeds) {
          if (lane) s -= Math.max(0, lane.wide + PLAYER.radius + 0.6 - offLine(o, lane.from, lane.to)) * 5;
          for (const z of r.dangers) s -= Math.max(0, z.radius + PLAYER.radius + 0.4 - apart(z, o)) * 5;
          if (r.act === 'swing' && r.actPhase === 'windup') s -= Math.max(0, CAPTAIN_ATTACKS.swing.reach + 0.8 - d) * 1.5;
        }
        if (s > best) { best = s; input.moveX = Math.sin(way) * go; input.moveZ = Math.cos(way) * go; }
      }
      if (!r.zombie.under) {
        const dx = r.x - p.x, dz = r.z - p.z;
        input.aimX = dx; input.aimZ = dz; input.aimAssist = false;
        input.fire = Math.abs(angleDelta(p.heading, headingOf(dx, dz))) < 0.12;
      }
      const leaves = !!shakes && shakes.piece === here && shakes.k > 0.25, danger = leaves || r.threatens(0.2);
      if (danger && (!seen || (rolled && !p.roll))) dodge = luck() < wits;
      seen = danger; rolled = !!p.roll;
      if (danger && dodge) {
        if (r.broken) {
          let far = -1;
          for (let k = 0; k < 16; k++) { const way = (k / 16) * Math.PI * 2, to = r.hop(Math.sin(way), Math.cos(way)); if (to && apart(to, r) > far) { far = apart(to, r); input.moveX = Math.sin(way); input.moveZ = Math.cos(way); } }
          if (far < 0 && leaves) { const way = toward(p, r.middle(r.pieceAt(p, here))); input.moveX = Math.sin(way); input.moveZ = Math.cos(way); }
          if (far >= 0 || !leaves) { input.dodge = true; dodge = false; }
        } else { input.dodge = true; dodge = false; }
      }
    }
    w.step(input, STEP);
    let what = '';
    for (const e of w.drainEvents()) {
      if (e.type === 'captainWindup') { acts[e.act] = (acts[e.act] ?? 0) + 1; heeds = luck() < wits; }
      if (e.type === 'captainStunned') stuns++;
      if (e.type === 'playerLeaps') hops++;
      if (e.type === 'crateSinks') sunk++;
      if (e.type === 'crateLands') what = e.thrown ? 'thrown' : 'toppled'; else if (e.type === 'chainHooks' && e.what === 'player') what = 'hook'; else if (e.type === 'flukeSlams') what = 'slam';
    }
    if (p.health < health && r) {
      hurt += health - p.health; hurts[r.anger] += Math.round(health - p.health);
      const why = what || (r.ablaze(p) ? 'fire' : r.act);
      by[why] = Math.round((by[why] ?? 0) + health - p.health);
    }
    health = p.health;
  }
  const r = w.captain;
  return { won: !!r && !r.alive, seconds: Math.round(w.time - met), parts: parts.map(Math.round), hurt: Math.round(hurt), hurts, by, acts, left: Math.round((r?.share ?? 1) * 100), hops, stuns, sunk, most: Math.round(most * 100) / 100 };
}
