import { PLAYER } from '../data/player';
import { PENS } from '../data/zoogear';
import { CHIMP, FERAL, HYENA, LION, PENGUIN, PYTHON, RHINO, VULTURE } from '../data/zoobeasts';
import { ZOMBIES, type ZombieDef } from '../data/zombies';
import { distanceTo, rayShape } from './collision';
import { angleDelta, clamp, headingOf, turnToward } from './math';
import { parts, type World, type Zombie } from './world';

/** Rules of the animals of the zoo. */

const ZOO = new Set(['lion', 'hyena', 'chimp', 'rhino', 'python', 'vulture', 'penguin']);
export const isBeast = (z: Zombie): boolean => ZOO.has(z.kind);
/** Too high up for anybody on the ground to bump into. */
export const high = (z: Zombie): boolean => (z.height ?? 0) > 1;
/** How high one hangs or circles before it has noticed anybody. */
export const perch = (z: Zombie): void => { if (z.kind === 'chimp') z.height = CHIMP.high; if (z.kind === 'vulture') { z.height = VULTURE.high; z.home = { x: z.x, z: z.z }; z.around = z.heading; } };

const go = (z: Zombie, speed: number, dt: number, heading = z.heading): void => { z.x += Math.sin(heading) * speed * dt; z.z += Math.cos(heading) * speed * dt; };
const hits = (w: World, x: number, z: number, r: number): boolean => { const p = w.player; return !p.dead && !p.roll && Math.hypot(p.x - x, p.z - z) < r + PLAYER.radius; };
const sees = (w: World, z: Zombie): boolean => w.inBlast(z, w.player, Infinity, w.colliders);
const between = (w: World, [a, b]: readonly [number, number]): number => a + w.rng() * (b - a);
const gapOf = (z: Zombie, o: { x: number; z: number }, r: number): number => Math.min(...parts(z).map((q) => Math.hypot(o.x - q.x, o.z - q.z))) - ZOMBIES[z.kind].radius - r;

/** What one of them does this step. False leaves it to do what every zombie does. */
export function runBeast(w: World, z: Zombie, def: ZombieDef, dx: number, dz: number, d: number, gap: number, dt: number): boolean {
  if (z.penned !== undefined) return pace(w, z, dt);
  if (z.feral && hunt(w, z, def, d, dt)) return true;
  switch (z.kind) {
    case 'lion': return lion(w, z, dx, dz, d, gap, dt);
    case 'hyena': return hyena(w, z, def, dx, dz, d, gap, dt);
    case 'chimp': return chimp(w, z, dx, dz, d, dt);
    case 'rhino': return rhino(w, z, def, dx, dz, d, gap, dt);
    case 'python': return python(w, z, def, dx, dz, d, gap, dt);
    case 'vulture': return vulture(w, z, d, dt);
    case 'penguin': return penguin(w, z, def, dx, dz, d, gap, dt);
  }
  return false;
}

// ---- behind bars, and out of them

function pace(w: World, z: Zombie, dt: number): boolean {
  const { inside: o } = PENS[z.penned!], p = w.player, near = Math.hypot(p.x - z.x, p.z - z.z) < 12, room = 0.9;
  z.height = 0; z.kx = z.kz = 0;
  if (z.timer <= 0) { z.timer = 1 + w.rng() * 2.5; z.spot = near ? { x: clamp(p.x, o.x0 + room, o.x1 - room), z: clamp(p.z, o.z0 + room, o.z1 - room) } : { x: o.x0 + room + w.rng() * (o.x1 - o.x0 - 2 * room), z: o.z0 + room + w.rng() * (o.z1 - o.z0 - 2 * room) }; }
  const to = z.spot ?? z, far = Math.hypot(to.x - z.x, to.z - z.z);
  z.state = far > 0.4 ? 'chase' : 'idle';
  if (far > 0.4) { z.heading = turnToward(z.heading, headingOf(to.x - z.x, to.z - z.z), 5 * dt); go(z, z.kind === 'python' ? 0.7 : 1.6, dt); }
  else if (near) z.heading = turnToward(z.heading, headingOf(p.x - z.x, p.z - z.z), 5 * dt);
  return true;
}

/** Somebody let it out. It goes for whoever is nearest, dead or alive. */
function hunt(w: World, z: Zombie, def: ZombieDef, d: number, dt: number): boolean {
  if (z.state !== 'chase' && z.state !== 'idle') return false;
  let prey: Zombie | null = null, least = w.player.dead ? FERAL.sees : Math.min(FERAL.sees, d);
  for (const o of w.zombies) {
    if (o === z || o.feral || o.penned !== undefined || o.under || high(o) || (ZOMBIES[o.kind] as ZombieDef).boss || o.kind === 'lion') continue;
    const far = Math.hypot(o.x - z.x, o.z - z.z);
    if (far < least && w.nav.clearPath(z.x, z.z, o.x, o.z)) { least = far; prey = o; }
  }
  if (!prey) return false;
  z.state = 'chase';
  const to = headingOf(prey.x - z.x, prey.z - z.z);
  z.heading = turnToward(z.heading, to, 7 * dt);
  if (gapOf(z, prey, ZOMBIES[prey.kind].radius) > 0.35) { go(z, def.speed * z.pace, dt); return true; }
  if (z.wait > 0) return true;
  z.wait = FERAL.every;
  w.events.push({ type: 'mauls', id: z.id, x: (z.x + prey.x) / 2, z: (z.z + prey.z) / 2 });
  w.damageZombie(prey, FERAL.bites, to, 3, null);
  if (prey.health > 0 && !isBeast(prey)) w.damageZombie(z, FERAL.back, to + Math.PI, 0, null);
  return true;
}

// ---- the lion. When he comes and when he has had enough is in zoo.ts.

function lion(w: World, z: Zombie, dx: number, dz: number, d: number, gap: number, dt: number): boolean {
  const L = LION, p = w.player, to = headingOf(dx, dz);
  z.kx = z.kz = 0;
  if (z.state === 'flee') {
    const out = z.spot ?? z;
    if (Math.hypot(out.x - z.x, out.z - z.z) > 0.6) z.heading = turnToward(z.heading, headingOf(out.x - z.x, out.z - z.z), 6 * dt);
    go(z, L.flees, dt);
    return true;
  }
  if (z.state === 'roar') { z.heading = turnToward(z.heading, to, 3 * dt); if (z.timer <= 0) { z.state = 'chase'; z.wait = between(w, L.wait) * 0.6; } return true; }
  if (z.shadows) return true; // Zoo leads him along.
  if (z.state === 'idle') z.state = 'chase';
  if (p.dead) { z.state = 'chase'; if (gap > 1) go(z, L.prowls * 0.6, dt, z.heading = turnToward(z.heading, to, 2 * dt)); return true; }
  if (z.state === 'windup') {
    if (z.timer > 0.16) z.heading = turnToward(z.heading, to, 5 * dt);
    if (z.timer > 0) return true;
    if (z.charging) { z.state = 'leap'; z.timer = L.leap.seconds; w.events.push({ type: 'zombieLeap', id: z.id }); return true; }
    z.state = 'recover'; z.timer = L.recover * 0.7;
    if (gap < L.paw.reach + 0.2 && Math.abs(angleDelta(z.heading, to)) < 1.1) w.knock(z, L.paw.damage, L.paw.knock, to);
    return true;
  }
  if (z.state === 'leap') {
    go(z, L.leap.speed, dt);
    if (gap < 0.15 && !p.roll) { w.knock(z, L.leap.damage, L.leap.knock, z.heading); z.timer = 0; }
    if (z.timer <= 0) { z.state = 'recover'; z.timer = L.recover; z.wait = between(w, L.wait); }
    return true;
  }
  if (z.state === 'recover') { if (z.timer <= 0) z.state = 'chase'; return true; }
  const clear = sees(w, z) && w.nav.clearPath(z.x, z.z, p.x, p.z);
  if (gap < L.paw.reach && z.wait < 0.9) { z.state = 'windup'; z.charging = false; z.timer = L.paw.windup; w.events.push({ type: 'zombieSwing', id: z.id }); return true; }
  if (!clear || d > L.runs) { w.chase(z, ZOMBIES.lion, dx, dz, d, dt, L.gallop); return true; }
  if (z.wait <= 0 && gap < L.springs) { z.state = 'windup'; z.charging = true; z.timer = L.leap.windup; w.events.push({ type: 'lionGrowls', id: z.id, x: z.x, z: z.z }); return true; }
  // Round the player, a little closer each time, always looking at them out of the corner of his eye.
  z.side ??= w.rng() < 0.5 ? -1 : 1;
  const out = clamp((d - L.circles) / 2.5, -1, 1), way = to + z.side * (Math.PI / 2) * (1 - Math.abs(out)) + (out < 0 ? Math.PI * -out * z.side * 0.6 : 0);
  if (w.colliders.some((c) => rayShape(c, z.x, z.z, Math.sin(way), Math.cos(way)) < 1.6)) z.side = -z.side;
  z.heading = turnToward(z.heading, way, L.turn * dt);
  go(z, z.wait > 0 ? L.prowls : L.prowls * 1.6, dt);
  return true;
}

// ---- hyenas

function hyena(w: World, z: Zombie, def: ZombieDef, dx: number, dz: number, d: number, gap: number, dt: number): boolean {
  const H = HYENA, p = w.player, to = headingOf(dx, dz);
  if (z.state === 'idle' || p.dead) return false;
  if (z.state === 'windup') {
    z.heading = turnToward(z.heading, to, 6 * dt);
    if (z.timer > 0) return true;
    z.state = 'leap'; z.timer = H.leap.seconds; w.events.push({ type: 'zombieLeap', id: z.id });
    return true;
  }
  if (z.state === 'leap') {
    go(z, H.leap.speed, dt);
    const bites = gap < 0.12 && !p.roll;
    if (bites) w.knock(z, def.damage, 3, z.heading);
    if (bites || z.timer <= 0) { z.state = 'recover'; z.timer = def.recover; z.charging = false; z.wait = 1.4 + w.rng(); z.lost = 0; }
    return true;
  }
  if (z.state !== 'chase') return false;
  if (z.charging) {
    // Straight in, from its place in the ring.
    if (gap < def.reach && sees(w, z)) { z.state = 'windup'; z.timer = def.windup; w.events.push({ type: 'zombieSwing', id: z.id }); return true; }
    w.chase(z, def, dx, dz, d, dt);
    return true;
  }
  if (d > H.ring + 2.5 || !w.nav.clearPath(z.x, z.z, p.x, p.z)) { w.chase(z, def, dx, dz, d, dt); return true; }
  const pack = w.zombies.filter((o) => o.kind === 'hyena' && o.penned === undefined && o.state !== 'idle' && Math.hypot(o.x - p.x, o.z - p.z) < H.near);
  z.lost = (z.lost ?? 0) + dt;
  if (z.wait <= 0 && (pack.length >= H.together || z.lost > H.patience) && pack.filter((o) => o.charging).length < H.atOnce && w.time - (w.zoo?.pounced ?? -9) > H.apart) {
    z.charging = true; if (w.zoo) w.zoo.pounced = w.time;
    return true;
  }
  if ((z.laughs = (z.laughs ?? w.rng() * H.laughs) - dt) <= 0) { z.laughs = H.laughs * (0.7 + w.rng() * 0.8); w.events.push({ type: 'laughs', id: z.id, x: z.x, z: z.z }); }
  z.side ??= z.id % 2 ? 1 : -1;
  const out = clamp((d - H.ring) / 2, -1, 1), way = to + z.side * (Math.PI / 2) * (1 - out);
  if (w.colliders.some((c) => rayShape(c, z.x, z.z, Math.sin(way), Math.cos(way)) < 1.2)) z.side = -z.side;
  z.heading = turnToward(z.heading, way, H.turn * dt);
  go(z, H.trot * z.pace, dt);
  return true;
}

// ---- chimps

function chimp(w: World, z: Zombie, dx: number, dz: number, d: number, dt: number): boolean {
  const C = CHIMP, p = w.player, to = headingOf(dx, dz);
  if (z.state === 'drop') {
    const { from, spot } = z, k = clamp(1 - z.timer / C.drops, 0, 1);
    if (from && spot) { z.x = from.x + (spot.x - from.x) * k; z.z = from.z + (spot.z - from.z) * k; }
    z.height = C.high * (1 - k * k); z.kx = z.kz = 0;
    if (z.timer > 0) return true;
    z.height = 0; z.state = 'recover'; z.timer = C.recover;
    w.events.push({ type: 'chimpLands', id: z.id, x: z.x, z: z.z });
    if (hits(w, z.x, z.z, C.lands.radius)) w.knock(z, C.lands.damage, 5, headingOf(p.x - z.x, p.z - z.z));
    return true;
  }
  if (!z.height) return false;
  z.kx = z.kz = 0;
  if (z.state === 'idle') {
    if (!p.dead && d < C.throws.to && sees(w, z)) { z.state = 'perch'; z.wait = 0.6 + w.rng() * C.throws.wait; w.events.push({ type: 'zombieAlert', id: z.id, x: z.x, z: z.z }); }
    return true;
  }
  z.heading = turnToward(z.heading, to, 6 * dt);
  if (p.dead) return true;
  if (z.state === 'windup') {
    if (z.timer > 0) return true;
    z.state = 'perch'; z.wait = C.throws.wait * (0.7 + w.rng() * 0.6);
    w.throwFlat({ kind: 'junk', x: z.x + Math.sin(to) * 0.4, z: z.z + Math.cos(to) * 0.4, heading: to, speed: C.throws.speed, left: C.throws.to + 2, damage: C.throws.damage, by: z.id });
    w.events.push({ type: 'chimpThrows', id: z.id, x: z.x, z: z.z });
    return true;
  }
  z.state = 'perch';
  // Shot at, it does not wait until somebody stands under it.
  if (d < C.sees || z.health < z.fullHealth) {
    const far = Math.min(d, 5), at = { x: z.x + Math.sin(to) * far, z: z.z + Math.cos(to) * far };
    if (sees(w, z) && !w.colliders.some((c) => distanceTo(c, at.x, at.z) < 0.4)) { z.state = 'drop'; z.timer = C.drops; z.from = { x: z.x, z: z.z }; z.spot = at; z.heading = to; w.events.push({ type: 'chimpDrops', id: z.id, x: at.x, z: at.z }); return true; }
  }
  if (z.wait <= 0 && d > C.throws.from && d < C.throws.to && sees(w, z)) { z.state = 'windup'; z.timer = C.throws.windup; w.events.push({ type: 'zombieSwing', id: z.id }); }
  return true;
}

// ---- the rhinoceros

function rhino(w: World, z: Zombie, def: ZombieDef, dx: number, dz: number, d: number, gap: number, dt: number): boolean {
  const R = RHINO, p = w.player, to = headingOf(dx, dz);
  if (z.state === 'idle' || p.dead) return false;
  if (z.state === 'windup' && z.charging) {
    if (z.timer > 0.2) z.heading = turnToward(z.heading, to, 2.4 * dt);
    if (z.timer > 0) return true;
    z.state = 'charge'; z.timer = (gap + R.past) / R.speed; z.struck = [];
    w.events.push({ type: 'zombieCharge', id: z.id });
    return true;
  }
  if (z.state === 'charge') {
    const sin = Math.sin(z.heading), cos = Math.cos(z.heading), step = R.speed * dt;
    if (dx * sin + dz * cos > 1.5) z.heading = turnToward(z.heading, to, R.turn * dt);
    const [front] = parts(z);
    let wall = null;
    for (const c of w.colliders) if (Math.min(rayShape(c, front.x, front.z, sin, cos), ...[-0.5, 0.5].map((s) => rayShape(c, front.x + cos * s, front.z - sin * s, sin, cos))) < def.radius + step) { if (w.zoo?.smash(c)) { z.timer = Math.min(z.timer, 0.5); continue; } wall = c; break; }
    if (!wall) { z.x += sin * step; z.z += cos * step; }
    for (const o of [...w.zombies]) if (o !== z && !high(o) && !z.struck!.includes(o.id) && o.kind !== 'lion' && gapOf(z, o, ZOMBIES[o.kind].radius) < 0.1) { z.struck!.push(o.id); w.damageZombie(o, R.tramples, z.heading, 9, null); }
    if (!z.struck!.includes(0) && gap < 0.15 && !p.roll) { z.struck!.push(0); w.knock(z, R.damage, R.knock, z.heading + (angleDelta(z.heading, to) > 0 ? 0.5 : -0.5)); }
    if (!wall && z.timer > 0) return true;
    z.charging = false;
    if (wall) { z.state = 'stunned'; z.timer = R.stunned; w.events.push({ type: 'rhinoCrash', id: z.id, x: front.x + sin * 0.8, z: front.z + cos * 0.8 }); w.zoo?.rams(wall, z); }
    else { z.state = 'recover'; z.timer = R.recover; }
    z.wait = z.timer + R.wait;
    return true;
  }
  if (z.state === 'stunned' || z.state === 'recover') { if (z.timer <= 0) z.state = 'chase'; return true; }
  if (z.state !== 'chase') return false;
  // Something to run into behind the player does not put him off, but something in front of them does.
  if (z.wait <= 0 && gap > R.from && gap < R.to && -dz < 8 && sees(w, z)) { z.state = 'windup'; z.charging = true; z.timer = R.windup; w.events.push({ type: 'rhinoSnorts', id: z.id, x: z.x, z: z.z }); return true; }
  if (gap < def.reach) return false;
  w.chase(z, def, dx, dz, d, dt, gap < R.to ? R.stalk : def.speed);
  return true;
}

// ---- pythons

function python(w: World, z: Zombie, def: ZombieDef, dx: number, dz: number, d: number, gap: number, dt: number): boolean {
  const P = PYTHON, p = w.player, to = headingOf(dx, dz);
  if (z.state === 'idle') { if (!p.dead && d < P.hides && w.nav.clearPath(z.x, z.z, p.x, p.z)) w.alert(z); return true; }
  if (z.state === 'hold') {
    if (p.held?.by !== z.id) { z.state = 'recover'; z.timer = def.recover; return true; }
    z.x = p.x; z.z = p.z; z.kx = z.kz = 0;
    if (z.wait <= 0) { z.wait = P.every; w.squeeze(P.squeeze); }
    return true;
  }
  if (p.dead) return false;
  if (z.state === 'windup') { if (z.timer > 0.14) z.heading = turnToward(z.heading, to, 5 * dt); if (z.timer <= 0) { z.state = 'strike'; z.timer = P.strikes; w.events.push({ type: 'zombieLeap', id: z.id }); } return true; }
  if (z.state === 'strike') {
    go(z, P.speed, dt);
    if (gap < 0.1 && !p.roll && !p.held && !p.felled && p.invulnerable <= 0) { z.state = 'hold'; z.wait = P.every * 0.6; w.coil(z); return true; }
    if (z.timer <= 0) { z.state = 'recover'; z.timer = def.recover; }
    return true;
  }
  if (z.state === 'recover') { if (z.timer <= 0) z.state = 'chase'; return true; }
  if (z.state !== 'chase') return false;
  if (gap < def.reach && sees(w, z)) { z.state = 'windup'; z.timer = def.windup; w.events.push({ type: 'hisses', id: z.id, x: z.x, z: z.z }); return true; }
  w.chase(z, def, dx, dz, d, dt);
  return true;
}

// ---- vultures

function vulture(w: World, z: Zombie, d: number, dt: number): boolean {
  const V = VULTURE, p = w.player;
  z.kx = z.kz = 0;
  const fly = (x: number, y: number, r: number, k = 1) => {
    z.around = (z.around ?? 0) + V.spin * k * dt;
    const tx = x + Math.sin(z.around) * r, tz = y + Math.cos(z.around) * r, far = Math.hypot(tx - z.x, tz - z.z), step = Math.min(far, 7.5 * dt);
    if (far > 1e-3) { const way = headingOf(tx - z.x, tz - z.z); z.heading = turnToward(z.heading, way, 4 * dt); z.x += Math.sin(way) * step; z.z += Math.cos(way) * step; }
    z.height = Math.min(V.high, (z.height ?? 0) + 3 * dt);
  };
  const home = z.home ??= { x: z.x, z: z.z };
  switch (z.state) {
    case 'idle': fly(home.x, home.z, 3.4, 0.8); if (!p.dead && d < ZOMBIES.vulture.senseRadius && Math.hypot(p.x - home.x, p.z - home.z) < 17) { z.state = 'circle'; z.wait = between(w, V.wait); w.events.push({ type: 'zombieAlert', id: z.id, x: z.x, z: z.z }); } return true;
    case 'windup':
      z.heading = turnToward(z.heading, headingOf(z.spot!.x - z.x, z.spot!.z - z.z), 8 * dt);
      if (z.timer <= 0) { z.state = 'dive'; z.timer = V.dive; z.from = { x: z.x, z: z.z }; w.events.push({ type: 'vultureDives', id: z.id, x: z.spot!.x, z: z.spot!.z }); }
      return true;
    case 'dive': {
      const k = clamp(1 - z.timer / V.dive, 0, 1), { from, spot } = z;
      z.x = from!.x + (spot!.x - from!.x) * k; z.z = from!.z + (spot!.z - from!.z) * k; z.height = V.high * (1 - k) ** 1.4;
      if (z.timer > 0) return true;
      z.height = 0; z.state = 'recover'; z.timer = V.sits;
      if (hits(w, z.x, z.z, V.radius)) w.knock(z, V.damage, 4, z.heading);
      return true;
    }
    case 'recover': case 'down': if (z.timer <= 0) { z.state = 'rise'; z.timer = V.rises; } return true;
    case 'rise': z.height = V.high * clamp(1 - z.timer / V.rises, 0, 1); go(z, 3.5, dt); if (z.timer <= 0) { z.state = 'circle'; z.wait = between(w, V.wait); z.around = headingOf(z.x - p.x, z.z - p.z); } return true;
  }
  if (z.state !== 'circle') z.state = 'circle';
  // They keep to their dome.
  const away = Math.hypot(p.x - home.x, p.z - home.z) > 22;
  if (p.dead || away) { fly(home.x, home.z, 4); if (away && d > 24) z.state = 'idle'; return true; }
  fly(p.x, p.z, V.ring + (z.id % 3) * 0.8, z.id % 2 ? 1 : -1);
  if (z.wait <= 0 && z.height! > V.high - 0.3 && d < 10 && w.zombies.filter((o) => o.kind === 'vulture' && (o.state === 'windup' || o.state === 'dive')).length < 2) {
    z.state = 'windup'; z.timer = V.windup; z.spot = { x: p.x + p.vx * 0.45, z: p.z + p.vz * 0.45 };
    w.events.push({ type: 'vultureScreams', id: z.id, x: z.x, z: z.z, tx: z.spot.x, tz: z.spot.z });
  }
  return true;
}

// ---- penguins

function penguin(w: World, z: Zombie, def: ZombieDef, dx: number, dz: number, d: number, gap: number, dt: number): boolean {
  const P = PENGUIN, p = w.player, to = headingOf(dx, dz);
  if (z.state === 'idle' || p.dead) return false;
  if (z.state === 'windup' && z.charging) {
    z.heading = turnToward(z.heading, to, 7 * dt);
    if (z.timer <= 0) { z.state = 'charge'; z.timer = P.seconds; w.events.push({ type: 'penguinSlides', id: z.id, x: z.x, z: z.z }); }
    return true;
  }
  if (z.state === 'charge') {
    go(z, P.slides * (0.45 + 0.55 * clamp(z.timer / P.seconds, 0, 1)), dt);
    const bites = gap < 0.1 && !p.roll;
    if (bites) w.knock(z, P.damage, P.knock, z.heading);
    if (bites || z.timer <= 0) { z.state = 'recover'; z.timer = P.recover; z.charging = false; z.wait = P.wait * (0.7 + w.rng() * 0.8); }
    return true;
  }
  if (z.state !== 'chase') return false;
  if (z.wait <= 0 && gap > P.from && gap < P.to && w.nav.clearPath(z.x, z.z, p.x, p.z)) { z.state = 'windup'; z.charging = true; z.timer = P.windup; return true; }
  if (gap < def.reach) return false;
  w.chase(z, def, dx, dz, d, dt);
  return true;
}
