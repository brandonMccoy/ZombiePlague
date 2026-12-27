import type { LevelDef } from '../src/data/level';
import type { Carried } from '../src/data/save';
import { nesting } from '../src/data/props';
import { raycast } from '../src/sim/collision';
import { angleDelta, headingOf } from '../src/sim/math';
import { NO_INPUT, World } from '../src/sim/world';

export interface Run { won: boolean; dead: boolean; seconds: number; hurt: number; kills: number; level: number; /** Metres left to go, and where it ended. */ left: number; at: string; /** Health lost along the way, for each tenth of it. */ tenths: number[] }

/** Plays a level the way somebody might: walks on toward its end, stops to shoot what comes, backs off from what is close, and fetches what lies near. */
export function playThrough(def: LevelDef, seed: number, carried: Carried | null = null, longest = 720): Run {
  const w = new World(def, seed, carried), p = w.player, goal = 'reach' in def.goal ? def.goal.reach : def.bounds;
  const passed = new Set<number>();
  let walkTo = { x: 0, z: 0 };
  const end = w.nav.distancesTo(def.boss ? def.boss.x + 2 : (goal.x0 + goal.x1) / 2, def.boss?.z ?? (goal.z0 + goal.z1) / 2), all = end(p.x, p.z), tenths = Array<number>(10).fill(0);
  let wanted: World['pickups'][number] | undefined, foe: { x: number; z: number; health: number; state?: string } | undefined, foes: World['zombies'] = [];
  let hurt = 0, health = p.health, seconds = 0, closest = all, since = 0;
  for (let i = 0; i < 60 * longest && !w.beaten && !w.reachedBoss && !p.dead; i++) {
    while (w.openOffer()) w.chooseCard(Math.floor(w.rng() * 3));
    const input = { ...NO_INPUT }, sees = (x: number, z: number) => { const d = Math.hypot(x - p.x, z - p.z); return raycast(w.colliders, p.x, p.z, (x - p.x) / d, (z - p.z) / d, d) >= d - 0.6; };
    if (i % 5 === 0) {
      foes = w.zombies.filter((z) => z.health > 0 && !z.under && Math.hypot(z.x - p.x, z.z - p.z) < 13).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
      foe = foes.slice(0, 6).find((z) => sees(z.x, z.z));
      // A nest never stops sending them, so it goes first unless somebody is close.
      const nest = w.objects.find((o) => nesting(o.prop) && Math.hypot(o.x - p.x, o.z - p.z) < 10 && sees(o.x - Math.sign(o.x - p.x) * 0.8, o.z - Math.sign(o.z - p.z) * 0.8));
      if (nest && !(foe && Math.hypot(foe.x - p.x, foe.z - p.z) < 3.5)) foe = nest;
    }
    if (foe && foe.health <= 0) foe = undefined;
    const near = foe ? Math.hypot(foe.x - p.x, foe.z - p.z) : 99;
    // Whoever stands still for long is never let go, so after a while it pushes on.
    if (i % 60 === 0) { const left = end(p.x, p.z); if (left < closest - 4) { closest = left; since = 0; } else since++; }
    const push = near > 9 ? 1 : since < 6 ? 0.25 : since < 14 ? 1 : 2.2;
    if (i % 15 === 0) wanted = w.pickups.filter((o) => Math.hypot(o.x - p.x, o.z - p.z) < 14 && Math.hypot(o.x - p.x, o.z - p.z) > 0.6 && !passed.has(o.id) && !('item' in o.kind && o.kind.item === 'medkit' && p.health > 80)).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z)).find((o) => sees(o.x, o.z));
    // What it stands on and still does not have, it cannot carry.
    for (const o of w.pickups) if (Math.hypot(o.x - p.x, o.z - p.z) < 0.7) passed.add(o.id);
    if (i % 5 === 0) {
      let best = -Infinity;
      for (let k = 0; k <= 16; k++) {
        const a = (k / 16) * Math.PI * 2, go = k < 16 ? 1 : 0, x = p.x + Math.sin(a) * go * 1.3, z = p.z + Math.cos(a) * go * 1.3, way = end(x, z);
        let s = way === Infinity ? -9 : wanted && since < 25 && !(near < 5) ? (Math.hypot(wanted.x - p.x, wanted.z - p.z) - Math.hypot(wanted.x - x, wanted.z - z)) * 1.2 : Math.max(-1.5, Math.min(1.5, end(p.x, p.z) - way)) * push;
        for (const o of foes.slice(0, 7)) s -= Math.max(0, 4.5 - Math.hypot(o.x - x, o.z - z)) * 0.9;
        // Out of reach of what cannot follow.
        for (const o of foes) if (o.gut) s -= Math.max(0, 6.8 - Math.hypot(o.x - x, o.z - z)) * 1.2;
        if (w.patches.some((o) => Math.hypot(o.x - x, o.z - z) < 3)) s -= 3;
        if (s > best) { best = s; walkTo = { x: Math.sin(a) * go, z: Math.cos(a) * go }; }
      }
    }
    input.moveX = walkTo.x; input.moveZ = walkTo.z;
    if (foe) {
      input.aimX = foe.x - p.x; input.aimZ = foe.z - p.z; input.aimAssist = true;
      input.fire = Math.abs(angleDelta(p.heading, headingOf(input.aimX, input.aimZ))) < 0.12 && Math.floor(i / 9) % 2 === 0 || w.weapon.id === 'smg' || w.weapon.id === 'minigun';
      if (foe.state === 'leap' || foe.state === 'charge') input.dodge = near < 2.6;
    }
    // The best gun that still has rounds for it.
    const gun = (['rifle', 'shotgun', 'smg', 'minigun', 'pistol'] as const).find((id) => p.weapons.some((o) => o.id === id && (o.mag > 0 || o.reserve > 0)));
    if (gun && gun !== w.weapon.id) input.selectWeapon = gun;
    w.step(input, 1 / 60);
    w.drainEvents();
    if (p.health < health) { hurt += health - p.health; tenths[Math.min(9, Math.max(0, Math.floor((1 - end(p.x, p.z) / all) * 10)))] += health - p.health; }
    health = p.health; seconds += 1 / 60;
  }
  return { won: w.beaten || w.reachedBoss, dead: p.dead, seconds: Math.round(seconds), hurt: Math.round(hurt), kills: w.kills, level: w.progression.level, left: Math.round(end(p.x, p.z)), at: `${p.x.toFixed(0)}, ${p.z.toFixed(0)}`, tenths: tenths.map(Math.round) };
}
