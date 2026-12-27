import { PLAYER } from '../data/player';
import { BIGTOP, ELEPHANT, ELEPHANT_ACTS, type ElephantAct, type RingPhase } from '../data/ringmaster';
import { angleDelta, clamp, lerp, turnToward } from './math';
import { offLine } from './ratking';
import { ahead, apart, toward, type Ringmaster, type Spot } from './ringmaster';
import type { World, Zombie } from './world';

type Doing = Exclude<ElephantAct, 'walk'>;
type Clock = 'charge' | 'stomp' | 'spray';
/** A ring that runs out over the ground. */
export interface Wave { x: number; z: number; r: number; /** Seconds until it starts. */ waits: number; struck: boolean }

const DEG = Math.PI / 180;
/** Metres from its middle to the ends of its body, for what it bumps into. */
const REAR = 1.9, FORE = 1.7;
/** Where it comes from, and where it stops, from the middle of the ring toward the curtain. */
const FROM = 20, STOPS = 8;

/** What the Ringmaster rides in the last act. */
export class Elephant {
  x: number; z: number; heading = 0; speed = 0;
  /** 0 to 1 over a full stride of all four feet. */
  gait = 0;
  act: ElephantAct = 'enter'; actPhase: RingPhase = 'hit'; actTime = 0;
  aim: Spot;
  readonly zombie: Zombie;
  waves: Wave[] = [];
  /** Poles it has run into. */
  battered = 0;
  /** Which way the jet from its trunk points while it sprays. */
  jet = 0;
  private pause = 0.6; private readonly waits: Record<Clock, number>;
  private struck = false; private ticks = 0; private rolled = false; private from: Spot; private to: Spot; private side = 1;

  constructor(private readonly world: World, private readonly ring: Ringmaster) {
    const { ring: at } = ring;
    this.x = at.x; this.z = at.z - FROM; this.from = this.to = this.aim = { x: at.x, z: at.z };
    this.waits = { charge: ELEPHANT.charge.first, stomp: ELEPHANT.stomp.first, spray: ELEPHANT.spray.first };
    this.zombie = world.addZombie('elephant', this.x, this.z, 'chase');
    this.zombie.under = true;
  }

  get alive(): boolean { return this.act !== 'fall' && this.act !== 'down'; }
  get share(): number { return clamp(this.zombie.health / this.zombie.fullHealth, 0, 1); }
  get t(): number { return this.act === 'walk' ? 0 : clamp(this.actTime / (this.lasts || 1), 0, 1); }
  private get lasts(): number { return this.act === 'walk' ? 0 : ELEPHANT_ACTS[this.act][this.actPhase]; }
  /** Where its forehead is. */
  get brow(): Spot { return ahead(this, this.heading, ELEPHANT.front); }
  /** The way it is about to run, or runs. */
  get lane(): { from: Spot; to: Spot; k: number } | null {
    if (this.act !== 'charge') return null;
    const way = this.actPhase === 'hit' ? this.heading : toward(this, this.aim);
    return { from: { x: this.x, z: this.z }, to: this.edge(way), k: this.actPhase === 'hit' ? 1 : this.t };
  }

  update(dt: number): void {
    const { world, zombie: z } = this, own = this.alive ? dt * world.headPace(z) : dt;
    this.roll(dt);
    if (this.act === 'walk') this.wander(own); else this.perform(own);
    z.x = this.x; z.z = this.z; z.heading = this.heading;
    z.under = this.act === 'enter' && this.actPhase === 'hit';
    this.touch();
  }

  private next(phase: RingPhase): void { this.actPhase = phase; this.actTime = 0; }
  private rest(): void { this.act = 'walk'; this.next('windup'); this.pause = lerp(0.5, 1.1, this.world.rng()); }
  private begin(act: Doing): void {
    this.act = act; this.next('windup'); this.struck = this.rolled = false; this.ticks = 0;
    this.world.events.push({ type: 'elephantWindup', act, x: this.x, z: this.z });
  }

  /** Slowly after the player, until it thinks of something. */
  private wander(dt: number): void {
    const p = this.world.player, { ring: at } = this.ring, d = apart(this, p), way = toward(this, p), off = Math.abs(angleDelta(this.heading, way));
    // Round whatever stands between the two.
    const post = [{ x: at.x + BIGTOP.main.x, z: at.z + BIGTOP.main.z }, ...this.ring.poles.filter((o) => o.state === 'up')].find((o) => apart(this, o) < Math.min(d, 5) && offLine(o, this, p) < 1.9);
    const round = post ? (Math.sign(angleDelta(toward(this, post), way)) || 1) * Math.max(0, 0.95 - Math.abs(angleDelta(toward(this, post), way))) : 0;
    for (const id of Object.keys(this.waits) as Clock[]) this.waits[id] -= dt;
    this.pause -= dt;
    this.heading = turnToward(this.heading, way + round, ELEPHANT.turn * dt);
    this.walk(dt, d > 4 ? ELEPHANT.walk * (off < 1 ? 1 : 0.4) : 0);
    if (this.pause > 0 || p.dead) return;
    const next = (['spray', 'stomp', 'charge'] as const).find((id) => this.waits[id] <= 0 && (id === 'stomp' || off < 1.2) && (id !== 'spray' || d < ELEPHANT.spray.long - 1));
    if (!next) return;
    const [a, b] = ELEPHANT[next].wait;
    this.waits[next] = lerp(a, b, this.world.rng());
    this.aim = { x: p.x, z: p.z };
    this.side = this.world.rng() < 0.5 ? 1 : -1;
    this.begin(next);
  }

  private perform(dt: number): void {
    const act = this.act as Doing, p = this.world.player, { ring: at } = this.ring;
    this.actTime += dt;
    const { t, actPhase: part } = this, face = (to: Spot, rate: number) => { this.heading = turnToward(this.heading, toward(this, to), rate * dt); };
    if (act === 'enter') {
      if (part === 'hit') { const was = this.z; this.z = lerp(at.z - FROM, at.z - STOPS, t * (2 - t)); this.speed = (this.z - was) / Math.max(dt, 1e-4); this.stride(this.z - was); }
      else { this.speed = 0; face(p, 1.2); }
    } else if (act === 'charge') {
      const { locks, turns, speed, gains } = ELEPHANT.charge;
      if (part === 'windup') { if (t < locks && !p.dead) this.aim = { x: p.x, z: p.z }; face(this.aim, 4); this.walk(dt, 0); }
      else { if (!p.dead && Math.abs(angleDelta(this.heading, toward(this, p))) < 0.7) face(p, turns); this.run(dt, speed, gains); return; }
    } else if (act === 'halt') this.walk(dt, 0, 24);
    else if (act === 'stomp') { this.walk(dt, 0); if (part === 'windup') face(p, 0.8); }
    else if (act === 'spray') {
      const { sweep } = ELEPHANT.spray;
      this.walk(dt, 0);
      if (part === 'windup') { if (t < 0.6) this.aim = { x: p.x, z: p.z }; face(this.aim, 2.5); this.jet = toward(this.brow, this.aim) - (this.side * sweep * DEG) / 2; }
      if (part === 'hit') { this.jet = toward(this.brow, this.aim) + this.side * (t - 0.5) * sweep * DEG; this.soak(dt); }
    } else if (act === 'fall') {
      if (part === 'windup') { const k = t * t * (3 - 2 * t), was = { x: this.x, z: this.z }; this.x = lerp(this.from.x, this.to.x, k); this.z = lerp(this.from.z, this.to.z, k); if (apart(was, this) > 1e-3) this.heading = turnToward(this.heading, toward(was, this), 2.4 * dt); this.stride(apart(was, this)); }
    } else if (act === 'down') return;
    else this.walk(dt, 0);
    if (this.actTime < this.lasts) return;
    if (part === 'windup') { this.next('hit'); this.strike(act); return; }
    if (part === 'hit' && act !== 'fall') { this.next('recover'); return; }
    if (act === 'fall') { this.lie(); return; }
    this.rest();
  }

  private strike(act: Doing): void {
    const { world } = this;
    world.events.push({ type: 'elephantHits', act, x: this.x, z: this.z });
    if (act !== 'stomp') return;
    const { damage, near, knock, rings, again } = ELEPHANT.stomp, p = world.player, o = ahead(this, this.heading, ELEPHANT.front * 0.7);
    if (apart(o, p) < near + PLAYER.radius) world.bossStrike(this.zombie, damage, knock, o);
    for (let i = 0; i < rings; i++) this.waves.push({ ...o, r: near * 0.6, waits: i * again, struck: false });
  }

  /** The rings of its stomps. */
  private roll(dt: number): void {
    const { damage, speed, thick, knock } = ELEPHANT.stomp, { world } = this, p = world.player;
    for (const w of this.waves) {
      if ((w.waits -= dt) > 0) continue;
      w.r += speed * dt;
      if (w.struck || Math.abs(apart(w, p) - w.r) > thick + PLAYER.radius * 0.5) continue;
      if (world.bossStrike(this.zombie, damage, knock, w) !== 'none') w.struck = true;
    }
    this.waves = this.waves.filter((w) => w.r < BIGTOP.radius * 2);
  }

  /** Whether the jet reaches this spot. */
  wets(p: Spot): boolean { const { long, arc } = ELEPHANT.spray, o = this.brow, d = apart(o, p); return d < long && Math.abs(angleDelta(this.jet, toward(o, p))) < arc * DEG + 0.35 / Math.max(1, d); }
  private soak(dt: number): void {
    const { world } = this, p = world.player, { damage, acid, every } = ELEPHANT.spray;
    if ((this.ticks -= dt) > 0 || p.dead || !this.wets(p)) return;
    if (p.roll) { if (!this.rolled) { this.rolled = true; world.bossCards.dodged(); } return; }
    this.ticks = every;
    const less = world.bossCards.taken();
    world.damagePlayer(damage * less, { acid: acid * less }, true);
  }

  // ---- its charge

  /** Where a run that way ends at the curb. */
  private edge(way: number): Spot { const { ring: at } = this.ring; let o: Spot = this; for (let m = 0; m < 30; m += 0.5) { const q = ahead(this, way, m); if (Math.hypot(q.x - at.x, q.z - at.z) > BIGTOP.radius - 0.4) break; o = q; } return { x: o.x, z: o.z }; }

  private run(dt: number, top: number, gains: number): void {
    const { world, ring } = this, { ring: at } = ring, p = world.player, { damage, wide, knock } = ELEPHANT.charge;
    this.speed = Math.min(top, this.speed + gains * dt);
    const metres = this.speed * dt;
    Object.assign(this, ahead(this, this.heading, metres));
    this.stride(metres);
    const nose = this.brow, tail = ahead(this, this.heading, -REAR);
    if (!this.struck && offLine(p, tail, nose) < wide + PLAYER.radius) {
      // Off to the side it passes on.
      const side = Math.sign((p.x - this.x) * Math.cos(this.heading) - (p.z - this.z) * Math.sin(this.heading)) || 1, from = ahead(ahead(p, this.heading + (Math.PI / 2) * side, -1), this.heading, -0.6);
      if (world.bossStrike(this.zombie, damage, knock, from) !== 'none') this.struck = true;
    }
    const meets = (o: Spot, r: number) => offLine(o, this, nose) < r + wide * 0.75 && Math.abs(angleDelta(this.heading, toward(this, o))) < 1.2;
    const i = ring.poles.findIndex((o) => o.state === 'up' && meets(o, BIGTOP.pole));
    if (i >= 0) {
      this.speed = 0; this.battered++;
      this.begin('stunned');
      ring.fell(i, this.heading);
      world.harmBoss(this.zombie, this.zombie.fullHealth * ELEPHANT.pole, {});
      return;
    }
    const main = meets({ x: at.x + BIGTOP.main.x, z: at.z + BIGTOP.main.z }, BIGTOP.main.r), gun = apart(nose, ring.cannonAt) < 2.6;
    if (main) ring.batter();
    if (!main && !gun && Math.hypot(nose.x - at.x, nose.z - at.z) < BIGTOP.radius - 0.2) return;
    this.act = 'halt'; this.next('hit');
    world.events.push({ type: 'elephantHits', act: 'halt', x: nose.x, z: nose.z });
  }

  // ---- its body

  private walk(dt: number, want: number, brakes = 9): void {
    this.speed += clamp(want - this.speed, -brakes * dt, 5 * dt);
    const metres = this.speed * dt;
    if (metres > 0) { Object.assign(this, ahead(this, this.heading, metres)); this.stride(metres); }
    this.settle();
  }
  /** Keeps it in the ring and off what stands there. */
  private settle(): void {
    const { ring: at } = this.ring, posts = [{ x: at.x + BIGTOP.main.x, z: at.z + BIGTOP.main.z, r: 1.9 }, { ...this.ring.cannonAt, r: 3.4 }, ...this.ring.poles.flatMap((o) => (o.state === 'up' ? [{ x: o.x, z: o.z, r: 1.8 }] : []))];
    for (const o of posts) { const d = apart(o, this) || 0.01; if (d < o.r) { this.x = o.x + ((this.x - o.x) / d) * o.r; this.z = o.z + ((this.z - o.z) / d) * o.r; } }
    const d = Math.hypot(this.x - at.x, this.z - at.z), most = BIGTOP.radius - 2.1;
    if (d > most) { this.x = at.x + ((this.x - at.x) / d) * most; this.z = at.z + ((this.z - at.z) / d) * most; }
  }
  private stride(metres: number): void {
    const was = this.gait, now = was + metres / ELEPHANT.stride;
    for (let i = 0; i < 4; i++) if (was < (i + 1) / 4 && now >= (i + 1) / 4) this.world.events.push({ type: 'elephantStep', foot: i, x: this.x, z: this.z, force: clamp(this.speed / ELEPHANT.charge.speed, 0.2, 1) });
    this.gait = now % 1;
  }

  /** Nobody stands inside it. */
  private touch(): void {
    if (this.act === 'down') return;
    const p = this.world.player, a = ahead(this, this.heading, -REAR), b = ahead(this, this.heading, FORE), dx = b.x - a.x, dz = b.z - a.z, k = clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz), 0, 1);
    const o = { x: a.x + dx * k, z: a.z + dz * k }, d = apart(o, p) || 0.01, least = ELEPHANT.radius * 0.8 + PLAYER.radius;
    if (p.dead || p.roll || d >= least) return;
    p.x = o.x + ((p.x - o.x) / d) * least; p.z = o.z + ((p.z - o.z) / d) * least;
    this.world.unstick(p);
  }

  // ---- its end

  /** Its health is gone: it staggers to the side of the ring, clear of the cannon and of the middle. */
  collapse(): void {
    const { ring } = this, { ring: at } = ring;
    let best = Infinity;
    for (let i = 0; i < 24; i++) {
      const o = ahead(at, (i / 24) * Math.PI * 2, 10.6);
      if (apart(o, ring.cannonAt) < 6 || Math.abs(o.x - at.x) < 4.5 || ring.poles.some((q) => q.state === 'up' && apart(o, q) < 2.6)) continue;
      const d = apart(o, this) + (apart(o, this.world.player) < 4 ? 8 : 0);
      if (d < best) { best = d; this.to = o; }
    }
    this.from = { x: this.x, z: this.z };
    this.waves = [];
    this.begin('fall');
  }
  private lie(): void {
    this.act = 'down'; this.next('hit'); this.speed = 0;
    for (const m of [-REAR, 0, FORE]) this.world.setCollider({ kind: 'circle', ...ahead(this, this.heading, m), r: 1.15, low: true, surface: 'flesh' });
    this.world.unstick(this.world.player);
    this.world.events.push({ type: 'elephantDown', x: this.x, z: this.z });
  }

  /** Whether it would hurt the player within some seconds if they stayed where they are. */
  threatens(within: number): boolean {
    const p = this.world.player, own = within * this.world.headPace(this.zombie), { stomp, charge } = ELEPHANT;
    for (const w of this.waves) { const gap = apart(w, p) - w.r - Math.max(0, w.waits) * stomp.speed; if (!w.struck && gap > -stomp.thick && gap < stomp.speed * within + stomp.thick) return true; }
    if (!this.alive || own <= 0) return false;
    if (this.act === 'charge' && this.actPhase === 'hit') return !this.struck && offLine(p, ahead(this, this.heading, -REAR), ahead(this, this.heading, ELEPHANT.front + charge.speed * own)) < charge.wide + PLAYER.radius;
    if (this.act === 'stomp' && this.actPhase === 'windup') return this.lasts - this.actTime < own && apart(ahead(this, this.heading, ELEPHANT.front * 0.7), p) < stomp.near + PLAYER.radius;
    return this.act === 'spray' && this.actPhase === 'hit' && this.wets(p);
  }
}
