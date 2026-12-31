import { PLAYER } from '../data/player';
import { BALLOONS, CLOWNCAR, FOLDED, KNIVES, STILTS, STRONGMAN, ZOMBIES, type ZombieDef } from '../data/zombies';
import { distanceTo, rayCircle, rayShape, resolveCircle } from './collision';
import { angleDelta, clamp, headingOf, rad, turnToward } from './math';
import type { World, Zombie } from './world';

/** Rules of the dead of the amusement park. */

/** A knife or a barbell in the air. It flies straight and flat. */
export interface Flying { id: number; kind: 'knife' | 'cleaver' | 'barbell' | /** What a chimpanzee found. */ 'junk'; x: number; z: number; heading: number; speed: number; /** Metres left to fly. */ left: number; damage: number; /** Who threw it. */ by: number; /** Zombies it has gone through. */ hit: number[] }
/** A balloon full of acid gas that somebody let go. */
export interface Balloon { id: number; x: number; z: number; y: number; vx: number; vz: number; age: number }

const PARK = new Set(['strongman', 'clowncar', 'stilts', 'knives', 'balloons', 'folded']);
export const isCarny = (z: Zombie): boolean => PARK.has(z.kind);

/** What somebody new of these needs. */
export function outfit(z: Zombie): void {
  if (z.kind === 'strongman') z.barbell = 'held';
  if (z.kind === 'clowncar') z.clowns = CLOWNCAR.clowns;
  if (z.kind === 'stilts') { z.wood = STILTS.wood; z.foot = 'L'; }
  if (z.kind === 'balloons') z.bunch = BALLOONS.bunch;
}

const sees = (w: World, z: Zombie): boolean => w.inBlast(z, w.player, Infinity, w.colliders);
const go = (z: Zombie, speed: number, dt: number, heading = z.heading): void => { z.x += Math.sin(heading) * speed * dt; z.z += Math.cos(heading) * speed * dt; };
const hitsPlayer = (w: World, x: number, z: number, r: number): boolean => { const p = w.player; return !p.dead && !p.roll && Math.hypot(p.x - x, p.z - z) < r + PLAYER.radius; };

/** What one of them does this step, unless it is idle. False leaves it to do what every zombie does. */
export function runCarny(w: World, z: Zombie, def: ZombieDef, dx: number, dz: number, d: number, gap: number, dt: number): boolean {
  switch (z.kind) {
    case 'strongman': return lift(w, z, def, dx, dz, d, gap, dt);
    case 'clowncar': return drive(w, z, dx, dz, d, gap, dt);
    case 'stilts': return stalk(w, z, def, dx, dz, d, gap, dt);
    case 'knives': return juggle(w, z, def, dx, dz, d, gap, dt);
    case 'balloons': return sell(w, z, def, dx, dz, gap, dt);
    case 'folded': if (z.state === 'surface') z.folded = clamp(z.timer / FOLDED.unfolds, 0, 1); else delete z.folded; return false;
  }
  return false;
}

// ---- the strongman

function lift(w: World, z: Zombie, def: ZombieDef, dx: number, dz: number, d: number, gap: number, dt: number): boolean {
  const s = STRONGMAN, p = w.player;
  if (z.state === 'recover') {
    if (z.fetching && z.timer <= 0) { z.fetching = false; z.barbell = 'held'; z.barbellAt = undefined; z.wait = 1; w.events.push({ type: 'barbellTaken', id: z.id, x: z.x, z: z.z }); }
    return false;
  }
  if (p.dead) return false;
  if (z.state === 'windup' && z.barbell === 'held') {
    if (z.timer > (z.charging ? 0.18 : 0.3)) z.heading = turnToward(z.heading, headingOf(dx, dz), 4 * dt);
    if (z.timer > 0) return true;
    z.state = 'recover';
    if (z.charging) {
      z.charging = false; z.timer = s.thrown; z.barbell = 'thrown'; z.wait = s.wait;
      w.throwFlat({ kind: 'barbell', x: z.x + Math.sin(z.heading) * 0.7, z: z.z + Math.cos(z.heading) * 0.7, heading: z.heading, speed: s.flies, left: s.far, damage: s.damage, by: z.id });
      w.events.push({ type: 'strongThrows', id: z.id, x: z.x, z: z.z, heading: z.heading });
      return true;
    }
    z.timer = def.recover;
    w.events.push({ type: 'strongSlams', id: z.id, x: z.x, z: z.z, radius: s.slam.radius });
    if (hitsPlayer(w, z.x, z.z, s.slam.radius)) w.knock(z, s.slam.damage, s.slam.knock, headingOf(dx, dz));
    return true;
  }
  if (z.state !== 'chase') return false;
  if (z.barbell === 'held') {
    if (gap < s.slam.radius - 0.9) { z.state = 'windup'; z.charging = false; z.timer = s.slam.windup; w.events.push({ type: 'zombieSwing', id: z.id }); return true; }
    if (z.wait <= 0 && gap > s.from && gap < s.to && Math.abs(angleDelta(z.heading, headingOf(dx, dz))) < 0.5 && sees(w, z)) { z.state = 'windup'; z.charging = true; z.timer = s.aims; w.events.push({ type: 'zombieSwing', id: z.id }); return true; }
    return false;
  }
  const at = z.barbellAt;
  if (z.barbell !== 'lying' || !at || gap < def.reach) return false;
  const ax = at.x - z.x, az = at.z - z.z, far = Math.hypot(ax, az);
  // Whoever cannot get to it has another one.
  if (far < 0.95 || (z.lost = (z.lost ?? 0) + dt) > 11) { z.lost = 0; z.state = 'recover'; z.fetching = true; z.timer = s.fetches; return true; }
  z.heading = turnToward(z.heading, headingOf(ax, az), 5 * dt);
  go(z, def.speed * 1.25 * z.pace, dt);
  return d >= 0;
}

// ---- the clown car

function drive(w: World, z: Zombie, dx: number, dz: number, d: number, gap: number, dt: number): boolean {
  const c = CLOWNCAR, p = w.player;
  z.kx = z.kz = 0;
  if (z.state === 'chase') {
    if (!z.clowns || p.dead) return true;
    z.state = 'charge'; z.timer = c.latest; z.heading = headingOf(dx, dz);
    w.events.push({ type: 'clownCar', id: z.id, beat: 'horn', x: z.x, z: z.z });
  }
  if (z.state === 'charge') {
    const clear = w.nav.clearPath(z.x, z.z, p.x, p.z), step = clear ? null : w.nav.nextStep(z.x, z.z), to = step ? headingOf(step.x - z.x, step.z - z.z) : headingOf(dx, dz);
    const off = Math.abs(angleDelta(z.heading, to));
    z.heading = turnToward(z.heading, to, c.turn * (off > 0.8 ? 2.4 : 1) * dt);
    const room = w.colliders.reduce((least, o) => Math.min(least, rayShape(o, z.x, z.z, Math.sin(z.heading), Math.cos(z.heading))), Infinity);
    if (room > 1.7) go(z, c.speed * (off > 0.8 ? 0.45 : 1), dt);
    if (gap < 0.1 && !p.roll && p.invulnerable <= 0) w.knock(z, c.ram, c.knock, z.heading);
    if ((d < c.stops && clear) || z.timer <= 0 || (room <= 1.7 && d < 16)) { z.state = 'recover'; z.timer = 0.7; w.events.push({ type: 'clownCar', id: z.id, beat: 'stops', x: z.x, z: z.z }); }
    return true;
  }
  if (z.state !== 'recover') return false;
  if (z.timer > 0 || !z.clowns) return true;
  z.timer = c.every; z.clowns--;
  // Out of its only door, which is on the right.
  const way = z.heading - Math.PI / 2 + (w.rng() - 0.5) * 0.7, o = w.addZombie('clown', z.x + Math.sin(way) * 0.7, z.z + Math.cos(way) * 0.7, 'thrown');
  o.timer = 0.5; o.heading = way; o.kx = Math.sin(way) * 2.6; o.kz = Math.cos(way) * 2.6;
  w.events.push({ type: 'clownCar', id: z.id, beat: 'out', x: o.x, z: o.z });
  return true;
}

// ---- the stilt walker

/** What hits him down here hits his stilts. Returns whether it did. */
export function chopsWood(w: World, z: Zombie, damage: number, heading: number): boolean {
  if (z.kind !== 'stilts' || z.crawls) return false;
  if (z.toppling !== undefined) return true;
  z.wood! -= damage;
  if (z.state === 'idle') w.alert(z);
  if (z.wood! > 0) return true;
  z.toppling = 0; z.falls = heading; z.state = 'down'; z.timer = STILTS.topples; delete z.stomp;
  w.events.push({ type: 'topples', id: z.id, x: z.x, z: z.z, heading });
  return true;
}

function stalk(w: World, z: Zombie, def: ZombieDef, dx: number, dz: number, d: number, gap: number, dt: number): boolean {
  const s = STILTS, p = w.player;
  if (z.toppling !== undefined) {
    z.kx = z.kz = 0;
    z.toppling = Math.min(1, z.toppling + dt / s.topples);
    if (z.toppling < 1) return true;
    delete z.toppling;
    const way = z.falls!, sin = Math.sin(way), cos = Math.cos(way), under = (x: number, y: number, r: number) => rayCircle(z.x, z.z, sin, cos, x, y, r + s.wide) < s.tall;
    w.events.push({ type: 'toppled', id: z.id, x: z.x + sin * s.tall * 0.8, z: z.z + cos * s.tall * 0.8, heading: way });
    if (!p.dead && !p.roll && under(p.x, p.z, PLAYER.radius)) w.knock(z, s.player, 5, way);
    for (const o of [...w.zombies]) if (o !== z && !(ZOMBIES[o.kind] as ZombieDef).boss && under(o.x, o.z, ZOMBIES[o.kind].radius)) w.damageZombie(o, s.crush, way, 5, null);
    z.crawls = true; z.state = 'down'; z.timer = 1.2; z.heading = way;
    z.x += sin * s.tall * 0.72; z.z += cos * s.tall * 0.72;
    return true;
  }
  if (z.crawls) {
    if (z.state !== 'chase' || gap < def.reach || p.dead) return false;
    w.chase(z, def, dx, dz, d, dt, s.crawl);
    return true;
  }
  if (z.state === 'windup') {
    if (z.timer > 0) return true;
    z.state = 'recover'; z.timer = s.lifts;
    const at = z.stomp!;
    w.events.push({ type: 'stomps', id: z.id, x: at.x, z: at.z });
    if (hitsPlayer(w, at.x, at.z, s.radius)) w.knock(z, s.damage, s.knock, headingOf(p.x - at.x, p.z - at.z));
    for (const o of [...w.zombies]) if (o !== z && o.kind !== 'stilts' && !(ZOMBIES[o.kind] as ZombieDef).boss && Math.hypot(o.x - at.x, o.z - at.z) < s.radius) w.damageZombie(o, 45, headingOf(o.x - at.x, o.z - at.z), 5, null);
    z.foot = z.foot === 'L' ? 'R' : 'L';
    return true;
  }
  if (z.state === 'recover') { if (z.timer <= 0) { z.state = 'chase'; delete z.stomp; } return true; }
  if (z.state !== 'chase' || p.dead) return false;
  if (d < s.far + 0.5) {
    // A little ahead of whoever runs.
    const x = dx + p.vx * 0.3, y = dz + p.vz * 0.3, far = Math.hypot(x, y) || 1, k = Math.min(1, s.far / far);
    z.stomp = { x: z.x + x * k, z: z.z + y * k };
    z.state = 'windup'; z.timer = s.stomp;
    w.events.push({ type: 'zombieSwing', id: z.id });
    return true;
  }
  w.chase(z, def, dx, dz, d, dt);
  return true;
}

// ---- the knife thrower

function juggle(w: World, z: Zombie, def: ZombieDef, dx: number, dz: number, d: number, gap: number, dt: number): boolean {
  const k = KNIVES, to = headingOf(dx, dz);
  z.backs = false;
  if (w.player.dead) return false;
  if (z.state === 'windup') {
    if (z.timer > 0.22) z.heading = turnToward(z.heading, to, 6 * dt);
    if (z.timer > 0) return true;
    z.state = 'recover'; z.timer = def.recover; z.wait = k.wait * (0.8 + w.rng() * 0.5);
    for (const side of [-1, 0, 1]) w.throwFlat({ kind: 'knife', x: z.x + Math.sin(z.heading) * 0.5, z: z.z + Math.cos(z.heading) * 0.5, heading: z.heading + rad(k.fan) * side, speed: k.flies, left: k.far + 3, damage: k.damage, by: z.id });
    w.events.push({ type: 'knivesThrown', id: z.id, x: z.x, z: z.z, heading: z.heading });
    return true;
  }
  if (z.state !== 'chase') return false;
  const clear = sees(w, z);
  if (clear && z.wait <= 0 && gap < k.far) { z.state = 'windup'; z.timer = def.windup; w.events.push({ type: 'zombieSwing', id: z.id }); return true; }
  if (!clear || gap > k.keeps) { w.chase(z, def, dx, dz, Math.max(d, 1.6), dt); return true; }
  z.heading = turnToward(z.heading, to, 7 * dt);
  if (gap > k.backs) return true;
  // Backward, and along whatever is behind him.
  const room = (h: number) => w.colliders.reduce((least, c) => Math.min(least, rayShape(c, z.x, z.z, Math.sin(h), Math.cos(h))), Infinity), way = [Math.PI, Math.PI - 0.8, Math.PI + 0.8, Math.PI - 1.5, Math.PI + 1.5].map((a) => to + a).find((h) => room(h) > 1.1);
  if (way !== undefined) { z.backs = true; go(z, def.speed * k.pace * z.pace, dt, way); }
  return true;
}

// ---- the balloon seller

function sell(w: World, z: Zombie, def: ZombieDef, dx: number, dz: number, gap: number, dt: number): boolean {
  const b = BALLOONS;
  if (z.state === 'windup' && z.charging) {
    z.heading = turnToward(z.heading, headingOf(dx, dz), 4 * dt);
    if (z.timer > 0) return true;
    z.state = 'recover'; z.timer = def.recover; z.charging = false; z.wait = b.wait * (0.8 + w.rng() * 0.5);
    z.bunch!--;
    const a = z.heading + (w.rng() - 0.5) * 1.4;
    w.balloons.push({ id: w.newId(), x: z.x + Math.sin(a) * 0.6, z: z.z + Math.cos(a) * 0.6, y: 2.1, vx: Math.sin(a) * b.drifts, vz: Math.cos(a) * b.drifts, age: 0 });
    w.events.push({ type: 'balloonGoes', id: z.id, x: z.x, z: z.z });
    return true;
  }
  if (z.state !== 'chase' || w.player.dead || !z.bunch || z.wait > 0 || gap > b.near || gap < def.reach + 1 || w.balloons.length >= b.most) return false;
  z.state = 'windup'; z.charging = true; z.timer = def.windup;
  return true;
}

export function popBalloon(w: World, b: Balloon): void {
  const at = w.balloons.indexOf(b), p = w.player, { pop } = BALLOONS;
  if (at < 0) return;
  w.balloons.splice(at, 1);
  w.events.push({ type: 'balloonPops', id: b.id, x: b.x, z: b.z });
  w.puddles.push({ id: w.newId(), x: b.x, z: b.z, age: 0, trail: true });
  if (w.inBlast(b, p, pop.radius * 0.75 + PLAYER.radius)) w.damagePlayer(BALLOONS.damage, BALLOONS.elemental);
  for (const o of [...w.zombies]) if (w.inBlast(b, o, pop.radius)) w.damageZombie(o, pop.zombieDamage, headingOf(o.x - b.x, o.z - b.z), pop.knockback, null, pop.zombieElemental);
  // One sets off the next.
  for (const o of [...w.balloons]) if (Math.hypot(o.x - b.x, o.z - b.z) < 1.1) popBalloon(w, o);
}

/** Balloons in the way of a bullet. It goes on through them. */
export function shootBalloons(w: World, x: number, z: number, dx: number, dz: number, length: number): void {
  for (const b of [...w.balloons]) if (rayCircle(x, z, dx, dz, b.x, b.z, BALLOONS.size) < length) popBalloon(w, b);
}

export function updateBalloons(w: World, dt: number): void {
  const p = w.player, k = BALLOONS;
  for (const b of [...w.balloons]) {
    b.age += dt;
    b.y += (1.35 + Math.sin(b.age * 1.7 + b.id) * 0.12 - b.y) * Math.min(1, dt * 0.9);
    const d = Math.hypot(p.x - b.x, p.z - b.z) || 1, turn = Math.min(1, k.turn * dt);
    if (!p.dead) { b.vx += (((p.x - b.x) / d) * k.drifts - b.vx) * turn; b.vz += (((p.z - b.z) / d) * k.drifts - b.vz) * turn; }
    b.x += b.vx * dt; b.z += b.vz * dt;
    for (const c of w.colliders) if (!c.low && distanceTo(c, b.x, b.z) < 0.4) resolveCircle([c], b, 0.4);
    if (b.age > k.lasts || hitsPlayer(w, b.x, b.z, k.size)) popBalloon(w, b);
  }
}

/** Knives and barbells. A roll goes under them. */
export function updateFlying(w: World, dt: number): void {
  const p = w.player;
  w.flying = w.flying.filter((f) => {
    const step = Math.min(f.left, f.speed * dt), sin = Math.sin(f.heading), cos = Math.cos(f.heading), bar = f.kind === 'barbell', wide = bar ? STRONGMAN.wide : 0.12;
    const wall = w.colliders.reduce((least, c) => (c.low ? least : Math.min(least, rayShape(c, f.x, f.z, sin, cos))), Infinity), far = Math.min(step, Math.max(0, wall - (bar ? 0.4 : 0)));
    f.x += sin * far; f.z += cos * far; f.left -= step;
    if (hitsPlayer(w, f.x, f.z, wide) && p.invulnerable <= 0 && !f.hit.includes(0)) {
      f.hit.push(0);
      w.knock(w.zombies.find((z) => z.id === f.by) ?? null, f.damage, bar ? STRONGMAN.knock : 2, f.heading);
      if (!bar) return false;
    }
    if (bar) for (const o of [...w.zombies]) if (o.id !== f.by && !f.hit.includes(o.id) && Math.hypot(o.x - f.x, o.z - f.z) < wide + ZOMBIES[o.kind].radius) { f.hit.push(o.id); w.damageZombie(o, STRONGMAN.zombies, f.heading, 8, null); }
    if (f.left > 0 && far >= step) return true;
    if (bar) {
      const by = w.zombies.find((z) => z.id === f.by);
      if (by) { by.barbell = 'lying'; by.barbellAt = { x: f.x, z: f.z, turn: f.heading + Math.PI / 2 }; by.lost = 0; }
      w.events.push({ type: 'barbellLands', id: f.by, x: f.x, z: f.z, heading: f.heading });
    } else w.events.push({ type: 'knifeSticks', id: f.id, x: f.x, z: f.z, heading: f.heading, wall: far < step });
    return false;
  });
}
