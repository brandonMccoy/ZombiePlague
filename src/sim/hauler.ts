import { HAUL, HAULER, HAULER_ACTS, HAULER_ATTACKS, HAULER_DEATH, HAULER_ENTRANCE, LIMB_HALF, type HaulerAct, type HaulerPhase, type Lot } from '../data/hauler';
import { PLAYER } from '../data/player';
import { firstHit, type CircleCollider } from './collision';
import { angleDelta, clamp, headingOf, lerp, rad, turnToward } from './math';
import type { World, Zombie } from './world';

/** An arm or leg in the air. One that glows flies like an arrow, and one that was thrown turns end over end. */
export interface Limb {
  id: number;
  x: number; y: number; z: number; heading: number;
  /** Radians turned so far. */
  spin: number;
  glow: boolean;
  age: number;
  /** Metres flown, and how far it can go. */
  gone: number; far: number;
  /** It has hit the player, or was rolled under. */
  spent: boolean;
}

/** The many-limbed trucker of the parking lot. */
export class Hauler {
  x: number; y = 0; z: number; heading = 0;
  phase: 'enter' | 'fight' | 'dying' | 'dead' = 'enter';
  act: HaulerAct | 'enter' = 'enter';
  actPhase: HaulerPhase = 'windup';
  /** Seconds into the part of what it does, and since its shadow first showed. */
  actTime = 0;
  time = 0;
  speed = 0;
  /** 0 to 1 over a full stride. The left foot lands at 0 and the right one at 0.5. */
  gait = 0;
  /** 0, 1 or 2. */
  anger = 0;
  /** Seconds since its health was gone, or -1. */
  deadFor = -1;
  aim: { x: number; z: number };
  /** Where each limb of a burst points, from the start of the spasm. */
  ways: number[] = [];
  limbs: Limb[] = [];
  readonly zombie: Zombie;
  private pause = 0.4;
  private patience = 0;
  private chargeWait = 2;
  private throwWait = 0.6;
  private burstWait: number = HAULER_ATTACKS.burst.first;
  /** Throws left in this row. */
  private row = 0;
  private torn = false;
  private spent = false;
  /** Metres run in this charge. */
  private ran = 0;
  private met = false;
  private dripped = 0;
  private stood = 0;
  private sway = 0;
  private lands = false;

  constructor(private readonly world: World, readonly lot: Lot) {
    this.x = lot.x; this.z = lot.z;
    this.heading = headingOf(world.player.x - lot.x, world.player.z - lot.z);
    this.aim = { x: world.player.x, z: world.player.z };
    this.zombie = world.addZombie('hauler', lot.x, lot.z, 'chase');
    // Out of reach until it is down.
    this.zombie.under = true;
    this.place();
  }

  get alive(): boolean { return this.deadFor < 0; }
  /** Health left, 1 to 0. */
  get share(): number { return clamp(this.zombie.health / this.zombie.fullHealth, 0, 1); }
  get spasm(): boolean { return this.phase === 'fight' && this.act === 'burst' && this.actPhase === 'windup'; }
  get charging(): boolean { return this.act === 'charge' && this.actPhase !== 'recover'; }
  /** 0 to 1 through the part of what it does. */
  get t(): number {
    if (this.act === 'move' || (this.act === 'charge' && this.actPhase === 'hit')) return 0;
    const { air, land, rise } = HAULER_ENTRANCE, long = this.act === 'enter' ? { windup: air, hit: land, recover: rise } : HAULER_ACTS[this.act];
    return clamp(this.actTime / (long[this.actPhase] || 1), 0, 1);
  }
  private get rage(): number { return 1 + HAULER.rage * this.anger; }
  private get away(): number { return Math.hypot(this.world.player.x - this.x, this.world.player.z - this.z); }
  private get toPlayer(): number { return headingOf(this.world.player.x - this.x, this.world.player.z - this.z); }

  update(dt: number): void {
    this.time += dt;
    this.fly(dt);
    if (!this.alive) { this.die(dt); return; }
    const own = dt * this.world.headPace(this.zombie);
    if (this.phase === 'enter') this.enter(dt);
    else if (this.world.player.dead) { this.rest(); this.walk(dt, 0); } else if (own > 0) this.fight(own * this.rage, own);
    else this.speed = 0;
    this.place();
    if (this.phase === 'fight' || this.lands) this.touch();
  }

  // ---- coming

  private enter(dt: number): void {
    const { shadow, roof, off, aside, arc } = HAULER_ENTRANCE, { land } = HAULER_ATTACKS, { world, lot } = this;
    if (this.time < shadow) { this.y = 60; return; }
    if (this.actPhase === 'windup' && this.actTime === 0) world.events.push({ type: 'haulerLeap', x: this.x, z: this.z });
    this.actTime += dt;
    const { t } = this;
    if (this.actPhase === 'windup') {
      this.x = lot.x + aside * (1 - t); this.z = lot.z - off * (1 - t); this.y = roof * (1 - t) + 4 * arc * t * (1 - t);
      this.heading = headingOf(lot.x - (lot.x + aside), off);
      if (t < 1) return;
      this.x = lot.x; this.z = lot.z; this.y = 0;
      this.heading = this.toPlayer;
      this.next('hit');
      this.lands = true;
      this.zombie.under = false;
      world.events.push({ type: 'haulerLands', x: this.x, z: this.z });
      world.sweep(this.x, this.z);
      if (this.away < land.radius + PLAYER.radius) this.strike(land.damage, land.knock);
      for (const o of [...world.objects]) if (Math.hypot(o.x - this.x, o.z - this.z) < land.radius) world.breakObject(o);
      return;
    }
    this.heading = turnToward(this.heading, this.toPlayer, 2 * dt);
    if (this.actPhase === 'hit') { if (t >= 1) this.next('recover'); return; }
    if (t > 0.35 && !this.met) { this.met = true; this.roar('enter'); }
    if (t >= 1) { this.phase = 'fight'; this.rest(); }
  }

  // ---- fighting

  /** `fast` runs quicker as it gets angrier, `dt` does not. */
  private fight(fast: number, dt: number): void {
    this.chargeWait -= dt; this.throwWait -= fast; this.burstWait -= fast; this.pause -= fast;
    this.sway += (dt / HAUL.sway) * Math.PI * 2 * (0.75 + 0.5 * this.world.rng());
    this.grow();
    if (this.act === 'move') this.stalk(dt);
    else { this.actTime += fast; this.perform(dt); }
    this.gush(dt);
  }

  /** It gets angrier at some shares of its health, whatever it is doing. */
  private grow(): void {
    if (this.anger >= HAULER.angers.length || this.share > HAULER.angers[this.anger]) return;
    this.anger++;
    this.begin('roar');
    this.burstWait = 0;
  }

  /** Its speed at a walk now, which drifts between a walker's and a runner's. */
  private get stride(): number { return lerp(HAUL.walk, HAUL.run, 0.5 - 0.5 * Math.cos(this.sway)) * (0.94 + 0.06 * this.rage); }

  private stalk(dt: number): void {
    const { charge } = HAUL, { throw: toss } = HAULER_ATTACKS, d = this.away;
    this.heading = turnToward(this.heading, this.toPlayer, HAUL.turn * dt);
    this.walk(dt, d < HAUL.swing * 0.75 ? 0 : this.stride);
    this.patience = d > charge.from ? this.patience + dt : 0;
    if (this.pause > 0) return;
    if (d < HAUL.swing) this.begin('swing');
    else if (this.burstWait <= 0) this.begin('burst');
    else if (this.patience > charge.patience && this.chargeWait <= 0) this.begin('charge');
    else if (d > toss.from && this.throwWait <= 0) { this.row = toss.row[this.anger]; this.begin('throw'); }
  }

  private begin(act: Exclude<HaulerAct, 'move'>): void {
    this.act = act; this.torn = this.spent = this.met = false; this.ran = 0;
    this.next('windup');
    const { x, z } = this, { ways } = HAULER_ATTACKS.burst;
    if (act === 'burst') {
      const many = ways[this.anger], first = this.toPlayer;
      this.ways = Array.from({ length: many }, (_, i) => first + (i / many) * Math.PI * 2);
    }
    this.world.events.push({ type: 'haulerWindup', act, x, z });
    if (act === 'charge') this.roar('charge');
  }

  private next(phase: HaulerPhase): void { this.actPhase = phase; this.actTime = 0; }

  private rest(): void {
    this.act = 'move'; this.next('windup');
    this.ways = [];
    this.pause = lerp(...HAUL.pause, this.world.rng());
  }

  private roar(why: 'enter' | 'charge' | 'anger'): void { this.world.events.push({ type: 'haulerRoar', why, x: this.x, z: this.z }); }
  private hits(act: HaulerAct): void { this.world.events.push({ type: 'haulerHit', act, x: this.x, z: this.z }); }

  private perform(dt: number): void {
    const act = this.act as Exclude<HaulerAct, 'move'>, { t } = this, p = this.world.player;
    // It keeps its eyes on the player until it commits itself.
    const sees = this.actPhase === 'windup' && ((act === 'swing' && t < 0.65) || (act === 'throw' && t < 0.9) || (act === 'charge' && t < 0.9) || act === 'roar');
    if (sees) this.heading = turnToward(this.heading, this.toPlayer, HAUL.turn * dt);
    if (act === 'charge' && this.actPhase === 'hit') { this.run(dt); return; }
    // It walks on while it tears a limb off, and lunges into a swing.
    this.walk(dt, act === 'swing' && this.actPhase === 'windup' && this.away > 2 ? 2.4 : act === 'throw' && this.away > HAUL.swing ? this.stride * (this.actPhase === 'windup' ? 0.6 : 0.25) : 0);
    if (act === 'throw' && this.actPhase === 'windup') {
      const { leads, speed } = HAULER_ATTACKS.throw;
      if (t < 0.9) { const s = (this.away / speed) * leads; this.aim = { x: p.x + p.vx * s, z: p.z + p.vz * s }; }
      if (!this.torn && t >= HAULER.tears) { this.torn = true; this.world.events.push({ type: 'limbTorn', x: this.x, z: this.z }); }
    }
    if (act === 'swing' && this.actPhase === 'hit' && !this.spent) this.reach();
    if (t < 1) return;
    if (this.actPhase === 'windup') {
      this.next('hit');
      this.hits(act);
      if (act === 'roar') this.roar('anger');
      if (act === 'burst') this.launch();
    } else if (this.actPhase === 'hit') {
      if (act === 'throw') this.toss();
      this.next('recover');
    } else this.finish(act);
  }

  private finish(act: HaulerAct): void {
    const { throw: toss, burst } = HAULER_ATTACKS;
    if (act === 'throw' && --this.row > 0 && this.away > HAUL.swing) { this.begin('throw'); return; }
    if (act === 'throw') this.throwWait = toss.wait;
    if (act === 'burst') this.burstWait = lerp(...burst.wait, this.world.rng());
    if (act === 'charge' || act === 'reel') { this.chargeWait = HAUL.charge.wait; this.patience = 0; }
    this.rest();
    if (act === 'roar') this.pause = 0.15;
  }

  /** The run of a charge. It ends at the player, some way past them, or against whatever stands round the lot. */
  private run(dt: number): void {
    const { speed, turn, past, longest } = HAUL.charge, { charge } = HAULER_ATTACKS, p = this.world.player, off = angleDelta(this.heading, this.toPlayer);
    if (Math.abs(off) < Math.PI / 2) this.heading = turnToward(this.heading, this.toPlayer, turn * dt);
    else this.ran += this.speed * dt;
    const crash = this.walk(dt, speed);
    if (!this.spent && !p.dead && this.away < HAULER.radius + PLAYER.radius + 0.25) {
      this.spent = this.strike(charge.damage, charge.knock) !== 'none';
      if (this.spent) this.hits('charge');
    }
    if (crash && this.speed > 5) { this.speed = 0; this.begin('reel'); this.hits('reel'); return; }
    if (this.ran > past || this.actTime > longest || crash) this.next('recover');
  }

  private walk(dt: number, want: number): boolean {
    const { gains, brakes } = HAUL, r = this.lot.roam;
    this.speed += clamp(want - this.speed, -brakes * dt, gains * dt);
    const x = this.x + Math.sin(this.heading) * this.speed * dt, z = this.z + Math.cos(this.heading) * this.speed * dt;
    this.x = clamp(x, r.x0, r.x1); this.z = clamp(z, r.z0, r.z1);
    const long = lerp(...HAULER.stride, clamp((this.speed - HAUL.walk) / (HAUL.run - HAUL.walk), 0, 1)), was = this.gait, now = was + (this.speed * dt) / long;
    if (was < 0.5 && now >= 0.5) this.step('R');
    if (now >= 1) this.step('L');
    this.gait = now % 1;
    return x !== this.x || z !== this.z;
  }

  private step(side: 'L' | 'R'): void {
    const s = side === 'L' ? 0.5 : -0.5;
    this.world.events.push({ type: 'haulerStep', side, x: this.x + Math.cos(this.heading) * s, z: this.z - Math.sin(this.heading) * s, force: clamp(0.25 + this.speed / 12, 0, 1) });
  }

  // ---- what it does to the player

  /** Whether a swing would hit someone here. */
  private sweeps(x: number, z: number): boolean {
    const { reach, arc } = HAULER_ATTACKS.swing, dx = x - this.x, dz = z - this.z;
    return Math.hypot(dx, dz) < reach + PLAYER.radius && Math.abs(angleDelta(this.heading, headingOf(dx, dz))) < rad(arc);
  }

  private reach(): void {
    const p = this.world.player, { damage, knock } = HAULER_ATTACKS.swing;
    if (this.sweeps(p.x, p.z)) this.spent = this.strike(damage, knock) !== 'none';
  }

  /** A blow, which a roll goes right under. `knock` throws the player away from it. */
  private strike(damage: number, knock = 0, from = { x: this.x, z: this.z }): 'hit' | 'missed' | 'none' {
    const { world } = this, p = world.player;
    if (p.dead) return 'none';
    if (p.roll) { world.bossCards.dodged(); return 'missed'; }
    if (p.invulnerable > 0) return 'none';
    world.strikeBack(world.damagePlayer(damage * world.bossCards.taken()), this.zombie);
    const dx = p.x - from.x, dz = p.z - from.z, d = Math.hypot(dx, dz) || 1;
    if (knock) { p.vx = (dx / d) * knock; p.vz = (dz / d) * knock; }
    return 'hit';
  }

  private toss(): void {
    const { past } = HAULER_ATTACKS.throw, a = this.heading, x = this.x + Math.sin(a) * 1.1 - Math.cos(a) * 0.7, z = this.z + Math.cos(a) * 1.1 + Math.sin(a) * 0.7;
    const dx = this.aim.x - x, dz = this.aim.z - z;
    this.limbs.push({ id: this.world.newId(), x, y: 2.9, z, heading: headingOf(dx, dz), spin: 0, glow: false, age: 0, gone: 0, far: Math.hypot(dx, dz) + past, spent: false });
    this.world.events.push({ type: 'limbThrown', x, z });
  }

  private launch(): void {
    const { ring, height, far } = HAULER_ATTACKS.burst;
    for (const heading of this.ways) this.limbs.push({ id: this.world.newId(), x: this.x + Math.sin(heading) * ring, y: height, z: this.z + Math.cos(heading) * ring, heading, spin: 0, glow: true, age: 0, gone: 0, far, spent: false });
    this.ways = [];
    this.world.events.push({ type: 'burstLaunch', x: this.x, z: this.z });
  }

  /** Metres from a flying limb to a spot. One that turns end over end counts as round. */
  private static gap(l: Limb, x: number, z: number): number {
    const dx = x - l.x, dz = z - l.z, along = l.glow ? clamp(dx * Math.sin(l.heading) + dz * Math.cos(l.heading), -LIMB_HALF, LIMB_HALF) : 0;
    return Math.hypot(dx - Math.sin(l.heading) * along, dz - Math.cos(l.heading) * along);
  }

  private fly(dt: number): void {
    const { throw: toss, burst } = HAULER_ATTACKS, { world } = this, p = world.player;
    this.limbs = this.limbs.filter((l) => {
      const def = l.glow ? burst : toss, step = def.speed * dt, sin = Math.sin(l.heading), cos = Math.cos(l.heading);
      const wall = firstHit(world.colliders, l.x, l.z, sin, cos, step + (l.glow ? LIMB_HALF : 0.3)).surface !== null;
      l.age += dt; l.gone += step;
      l.x += sin * step; l.z += cos * step;
      if (!l.glow) { l.spin += 11 * dt; l.y = Math.max(0.15, 2.9 - 2.75 * (l.gone / l.far) ** 2); }
      if (wall || l.gone >= l.far) { world.events.push({ type: 'limbLands', id: l.id, x: l.x, z: l.z, heading: l.heading, glow: l.glow }); return false; }
      if (l.spent || !this.alive || l.y > 2.4 || Hauler.gap(l, p.x, p.z) > def.radius + PLAYER.radius) return true;
      const done = this.strike(def.damage, 6, { x: l.x - sin, z: l.z - cos });
      l.spent = done !== 'none';
      if (done !== 'hit') return true;
      world.events.push({ type: 'limbStrikes', id: l.id, x: l.x, z: l.z, heading: l.heading, glow: l.glow });
      return false;
    });
  }

  /** Whether something of it would hurt the player within some seconds if they stayed where they are. */
  threatens(within: number): boolean {
    const p = this.world.player, own = within * this.world.headPace(this.zombie) * this.rage;
    if (!this.alive) return false;
    if (this.limbs.some((l) => {
      const def = l.glow ? HAULER_ATTACKS.burst : HAULER_ATTACKS.throw, dx = p.x - l.x, dz = p.z - l.z, along = dx * Math.sin(l.heading) + dz * Math.cos(l.heading), side = Math.abs(dx * Math.cos(l.heading) - dz * Math.sin(l.heading));
      return !l.spent && along > -0.5 && along < def.speed * within + LIMB_HALF && side < def.radius + PLAYER.radius;
    })) return true;
    if (this.phase === 'enter') return !this.lands && this.time > HAULER_ENTRANCE.shadow + HAULER_ENTRANCE.air - within && this.away < HAULER_ATTACKS.land.radius + PLAYER.radius;
    if (own <= 0 || this.spent) return false;
    if (this.act === 'swing') return (this.actPhase === 'hit' || (this.actPhase === 'windup' && HAULER_ACTS.swing.windup - this.actTime < own)) && this.sweeps(p.x, p.z);
    return this.act === 'charge' && this.actPhase === 'hit' && this.away < HAULER.radius + PLAYER.radius + 0.25 + this.speed * within && Math.abs(angleDelta(this.heading, this.toPlayer)) < 0.5;
  }

  // ---- its body

  private place(): void { const { zombie: z } = this; z.x = this.x; z.z = this.z; z.heading = this.heading; }

  /** Nobody stands inside it, and what can explode does so under its feet. */
  private touch(): void {
    const p = this.world.player, dx = p.x - this.x, dz = p.z - this.z, d = Math.hypot(dx, dz) || 0.01, least = HAULER.radius + PLAYER.radius;
    if (d < least && !p.roll && !p.dead) { p.x = this.x + (dx / d) * least; p.z = this.z + (dz / d) * least; this.world.unstick(p); }
    for (const o of [...this.world.objects]) if (Math.hypot(o.x - this.x, o.z - this.z) < HAULER.radius + 0.5) this.world.breakObject(o);
  }

  /** Acid runs out of its wounds all the time. */
  private gush(dt: number): void {
    const { every, everyRunning, still } = HAULER_ATTACKS.acid;
    this.dripped += this.speed * dt;
    this.stood = this.speed < 0.4 ? this.stood + dt : 0;
    if (this.dripped < (this.speed > HAUL.run * 1.3 ? everyRunning : every) && this.stood < still) return;
    this.dripped = this.stood = 0;
    const { rng } = this.world;
    this.world.trail(this.x - Math.sin(this.heading) * 0.5 + (rng() - 0.5) * 0.7, this.z - Math.cos(this.heading) * 0.5 + (rng() - 0.5) * 0.7);
  }

  // ---- its end

  /** Called by the world when it has no health left. */
  fall(xp: number): void {
    if (!this.alive) return;
    this.phase = 'dying'; this.deadFor = 0; this.speed = 0;
    this.act = 'move'; this.next('windup'); this.ways = [];
    this.world.events.push({ type: 'haulerDied', x: this.x, z: this.z, xp });
  }

  private die(dt: number): void {
    const was = this.deadFor, { falls, still, opens } = HAULER_DEATH, { world } = this;
    this.deadFor += dt;
    if (was < falls) this.touch();
    if (was < falls && this.deadFor >= falls) {
      world.events.push({ type: 'haulerFell', x: this.x, z: this.z });
      // What is left of it stays, and is walked round.
      const lump: CircleCollider = { kind: 'circle', x: this.x, z: this.z, r: 1.7, low: false, surface: 'flesh' };
      world.colliders.push(lump);
    }
    if (this.deadFor >= still) this.phase = 'dead';
    if (was < opens && this.deadFor >= opens) world.openLot();
  }
}
