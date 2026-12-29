import { BANG, CLIMBERS, COURSE, DROP, GATE, LOADS, MONGER, ORCA, SHIP, SHUT, type Load, type Shut } from '../data/docksgear';
import { PLAYER } from '../data/player';
import { DIRECTOR, ZOMBIES, type ZombieDef } from '../data/zombies';
import { distanceTo, rayCircle, rayShape, type BoxCollider } from './collision';
import { headingOf, rad, turnToward } from './math';
import type { World, Zombie } from './world';

/** Metres round the middle of a release at which a bullet hits it. */
const PLATE = 0.5;
export interface Hanging extends Load { state: 'hangs' | 'falls' | 'lies'; /** Seconds in it. */ t: number; shape: BoxCollider | null }
export interface Banging extends Shut { state: 'shut' | 'open'; /** Seconds since whoever is inside heard the player. */ heard: number; beat: number; shape: BoxCollider }

/** The gear of the docks: loads on the hooks of cranes, containers with something in them, and those who climb out of the river. The boat is in voyage.ts. */
export class Docks {
  readonly loads: Hanging[];
  readonly shut: Banging[];
  /** Across the way to the market, until a load comes down on it. */
  gate: BoxCollider | null = null;
  private readonly climbers = CLIMBERS.map((o) => ({ ...o, out: false }));

  constructor(private readonly w: World, private readonly atBoss: boolean) {
    this.loads = LOADS.map((o) => ({ ...o, state: 'hangs', t: 0, shape: null }));
    this.shut = SHUT.map((o, i) => { const a = rad(o.rot); return { ...o, state: 'shut', heard: 0, beat: i * 0.7, shape: w.setCollider({ kind: 'box', x: o.x, z: o.z, hx: 1.25, hz: 3.05, cos: Math.cos(a), sin: Math.sin(a), low: false, surface: 'metal' }) }; });
    for (const o of this.loads) w.setCollider({ kind: 'box', x: o.box.x, z: o.box.z, hx: 0.2, hz: 0.2, cos: 1, sin: 0, low: true, surface: 'metal' });
    // Off the jetty there is only water, except where the gangway lies.
    const edge = SHIP.gangway, x0 = COURSE.moored + edge.a - edge.half, x1 = COURSE.moored + edge.a + edge.half, z = COURSE.z - 3.4;
    for (const [a, b] of [[34, x0], [x1, 64]]) w.setCollider({ kind: 'box', x: (a + b) / 2, z, hx: (b - a) / 2, hz: 0.12, cos: 1, sin: 0, low: true, surface: 'metal' });
  }
  /** Shuts the gate. Only after the map of ways is made, so that the way through it counts. */
  bar(): void {
    if (this.atBoss) return;
    this.gate = this.w.setCollider({ kind: 'box', x: GATE.x, z: GATE.z, hx: GATE.w / 2, hz: 0.15, cos: 1, sin: 0, low: false, surface: 'metal' });
    this.w.nav.shut(this.gate);
  }

  update(dt: number): void {
    const { w } = this, p = w.player;
    for (const o of this.loads) if (o.state !== 'lies') { o.t += dt; if (o.state === 'falls' && o.t >= DROP.seconds) this.land(o); }
    if (p.dead || w.voyage?.away) return;
    for (const o of this.shut) this.bang(o, dt);
    for (const o of this.climbers) {
      if (o.out || Math.hypot(p.x - o.x, p.z - o.z) > o.near || w.zombies.length >= DIRECTOR.maxAlive) continue;
      o.out = true;
      const z = w.addZombie(o.kind, o.x, o.z, 'climb'); z.climb = 0; z.heading = rad(o.heading);
      w.events.push({ type: 'climbsOut', id: z.id, kind: z.kind, x: o.x, z: o.z });
    }
  }

  // ---- what can be shot

  private marks(): { x: number; z: number; deep: number; r: number; hit: (damage: number) => void }[] {
    const { voyage } = this.w, out = this.loads.filter((o) => o.state === 'hangs').map((o) => ({ ...o.box, deep: 0.3, r: PLATE, hit: () => this.release(o) }) as ReturnType<Docks['marks']>[number]);
    const lever = voyage?.lever, mouth = voyage?.mouth;
    if (lever) out.push({ ...lever, deep: 0.4, r: PLATE, hit: () => voyage!.release() });
    if (mouth) out.push({ ...mouth, deep: 0, r: ORCA.radius * 0.75, hit: (damage) => voyage!.harm(damage, mouth.x, mouth.z) });
    return out;
  }
  /** A shot along a unit vector, which would otherwise go `length` metres. Returns how far it gets. */
  shoot(x: number, z: number, dx: number, dz: number, length: number, damage = 0): number {
    let first: ReturnType<Docks['marks']>[number] | null = null, least = Infinity;
    for (const m of this.marks()) { const t = rayCircle(x, z, dx, dz, m.x, m.z, m.r); if (t < least && t < length + m.deep) { least = t; first = m; } }
    if (!first) return length;
    first.hit(damage);
    return Math.min(least, length);
  }
  blasted(x: number, z: number, radius: number, damage: number): void { for (const m of this.marks()) if (Math.hypot(m.x - x, m.z - z) < radius + m.r - PLATE) m.hit(damage); }
  aims(): { x: number; z: number; deep: number }[] { return this.marks(); }
  lure(_: Zombie): null { return null; }

  // ---- the cranes

  /** Where a load comes to lie. */
  static lies(o: Load): { x: number; z: number; rot: number } { return o.opens ? { ...DROP.aside, rot: 8 } : { x: o.x, z: o.z, rot: o.rot }; }
  private release(o: Hanging): void {
    o.state = 'falls'; o.t = 0;
    this.w.events.push({ type: 'loadFalls', x: o.x, z: o.z });
  }
  private land(o: Hanging): void {
    const { w } = this, p = w.player, a = rad(o.rot), under = { kind: 'box', x: o.x, z: o.z, hx: DROP.hx, hz: DROP.hz, cos: Math.cos(a), sin: Math.sin(a), low: false, surface: 'metal' } as const;
    o.state = 'lies'; o.t = 0;
    w.events.push({ type: 'loadLands', x: o.x, z: o.z, gate: !!o.opens });
    for (const z of [...w.zombies]) if (distanceTo(under, z.x, z.z) < ZOMBIES[z.kind].radius + 0.35) w.damageZombie(z, DROP.damage, headingOf(z.x - o.x, z.z - o.z), DROP.knock, null);
    if (!p.dead && distanceTo(under, p.x, p.z) < PLAYER.radius + 0.1) w.knock(null, DROP.player, DROP.knock, headingOf(p.x - o.x, p.z - o.z));
    for (const z of w.zombies) if (z.state === 'idle' && Math.hypot(z.x - o.x, z.z - o.z) < 20) w.alert(z);
    if (o.opens) {
      if (this.gate) { w.dropCollider(this.gate); w.nav.open(this.gate, w.colliders); this.gate = null; }
      return;
    }
    o.shape = w.setCollider({ ...under });
    w.nav.shut(o.shape);
  }

  // ---- the containers

  private bang(o: Banging, dt: number): void {
    if (o.state === 'open') return;
    const { w } = this, p = w.player, sin = Math.sin(rad(o.rot)), cos = Math.cos(rad(o.rot)), x = o.x + sin * 3.6, z = o.z + cos * 3.6, d = Math.hypot(p.x - x, p.z - z);
    if (d > BANG.hears) { o.heard = 0; return; }
    if (o.inside.length && (d < o.near || o.heard > 0)) o.heard += dt;
    if ((o.beat -= dt) <= 0) { o.beat = o.heard > 0 ? 0.32 : BANG.every * (0.7 + w.rng() * 0.6); w.events.push({ type: 'bangs', x, z, hard: o.heard > 0 }); }
    if (o.heard < BANG.bursts) return;
    o.state = 'open';
    w.events.push({ type: 'doorsBurst', x, z });
    for (const [i, kind] of o.inside.entries()) {
      const side = ((i % 2) - 0.5) * 1.2, back = Math.floor(i / 2) * 0.5, q = w.addZombie(kind, x + cos * side + sin * (0.5 - back), z - sin * side + cos * (0.5 - back), 'chase');
      q.heading = rad(o.rot); q.kx = sin * 5; q.kz = cos * 5; q.wait = 0.4;
    }
  }
}

// ---- the fishmonger

export const isDocker = (z: Zombie): boolean => z.kind === 'fishmonger';
/** A cleaver from afar, three in a row at most, and then he comes running with the hook. True once he has done what he does this step. */
export function runDocker(w: World, z: Zombie, def: ZombieDef, dx: number, dz: number, d: number, gap: number, dt: number): boolean {
  const k = MONGER, to = headingOf(dx, dz), p = w.player;
  if (p.dead) return false;
  if (z.state === 'charge') {
    z.heading = turnToward(z.heading, to, k.turns * dt);
    z.x += Math.sin(z.heading) * k.runs * dt; z.z += Math.cos(z.heading) * k.runs * dt;
    const hits = !p.roll && gap < 0.35;
    if (hits) w.knock(z, k.hooks, k.knock, z.heading);
    if (hits || z.timer <= 0) { z.state = 'recover'; z.charging = false; z.timer = k.rests; z.wait = k.wait[1]; z.bunch = 0; }
    return true;
  }
  if (z.state === 'windup') {
    if (z.timer > 0.15) z.heading = turnToward(z.heading, to, 6 * dt);
    if (z.timer > 0) return true;
    if (z.charging) { z.state = 'charge'; z.timer = k.seconds; w.events.push({ type: 'zombieCharge', id: z.id }); return true; }
    z.state = 'recover'; z.timer = def.recover; z.wait = k.wait[0] + (k.wait[1] - k.wait[0]) * w.rng(); z.bunch = (z.bunch ?? 0) + 1;
    w.throwFlat({ kind: 'cleaver', x: z.x + Math.sin(z.heading) * 0.5, z: z.z + Math.cos(z.heading) * 0.5, heading: z.heading, speed: k.flies, left: k.far + 3, damage: k.damage, by: z.id });
    w.events.push({ type: 'cleaverThrown', id: z.id, x: z.x, z: z.z });
    return true;
  }
  if (z.state !== 'chase') return false;
  const clear = w.nav.clearPath(z.x, z.z, p.x, p.z) && w.colliders.every((c) => c.low || rayShape(c, z.x, z.z, dx / (d || 1), dz / (d || 1)) > d);
  if (clear && z.wait <= 0 && (gap < k.from || ((z.bunch ?? 0) >= k.throws && gap < 7))) { z.state = 'windup'; z.charging = true; z.timer = k.winds; w.events.push({ type: 'zombieSwing', id: z.id }); return true; }
  if (clear && z.wait <= 0 && gap < k.far) { z.state = 'windup'; z.charging = false; z.timer = k.aims; w.events.push({ type: 'zombieSwing', id: z.id }); return true; }
  if (gap > 0.6) w.chase(z, def, dx, dz, d, dt, clear && gap < k.far ? def.speed * 0.6 : def.speed); else z.heading = turnToward(z.heading, to, 7 * dt);
  return true;
}
