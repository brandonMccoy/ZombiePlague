import { ACTS, ATTACKS, BOSS, DEATH, ENTRANCE, GAIT, HEADS, type HeadAct, type HeadId, type HeadPhase } from '../data/boss';
import { LANE_WIDTH, LANES } from '../data/bridge';
import { PLAYER } from '../data/player';
import { ZOMBIES } from '../data/zombies';
import type { Elemental } from '../data/elements';
import type { BoxCollider } from './collision';
import { clamp, lerp } from './math';
import type { Car, Span } from './span';
import type { World, Zombie } from './world';

export interface Head {
  id: HeadId;
  lane: number;
  /** What gets shot. It is taken out of the world's list when the head is blown off. */
  zombie: Zombie;
  dead: boolean;
  act: HeadAct;
  phase: HeadPhase;
  /** Seconds into the phase. */
  time: number;
  /** Where its snout goes, or its acid lands. */
  aim: { x: number; z: number };
  /** Metres the snout is ahead of where it rests, and to the side of it. */
  reach: number;
  aside: number;
  /** This blow has already landed, or was rolled under. */
  spent: boolean;
  /** Seconds until it can bite again. */
  wait: number;
  car: Car | null;
}

const ease = (t: number) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };

/** The three-headed alligator: one body that never stops coming, and three heads with a will and health of their own. */
export class Boss {
  /** The middle between its front feet. */
  x: number;
  readonly z: number;
  phase: 'enter' | 'fight' | 'dying' | 'dead' = 'enter';
  speed = 0;
  /** 0 to 1 over a full stride. The top foot lands at 0 and the bottom one at 0.5. */
  gait = 0.1;
  readonly heads: Head[];
  /** Seconds since its last head was blown off, or -1. */
  deadFor = -1;
  /** Null, winding up, or running. */
  charge: { time: number; running: boolean; hit: boolean } | null = null;
  /** Acid on its way through the air, and how long it has left. */
  spit: { from: HeadId; x: number; z: number; left: number }[] = [];
  readonly body: BoxCollider;
  private pause = 1.6;
  private patience = 0;
  private chargeWait = 3;
  private acidWait = 4;
  private trampled = 0;
  private roared = false;
  private lanes: number[] = [];
  private nextStrike = 0;

  constructor(private readonly world: World, private readonly span: Span) {
    this.x = Math.max(span.x - 18, world.player.x - ENTRANCE.behind);
    this.z = span.z;
    const hx = (BOSS.tail + BOSS.chest) / 2;
    this.body = { kind: 'box', x: 0, z: this.z, hx, hz: 8.4, cos: 1, sin: 0, low: false, surface: 'flesh' };
    this.heads = HEADS.map((id, lane) => {
      const zombie = world.addZombie('colossus', 0, 0, 'chase');
      zombie.heading = Math.PI / 2;
      return { id, lane, zombie, dead: false, act: 'rest', phase: 'windup', time: 0, aim: { x: 0, z: 0 }, reach: 0, aside: 0, spent: false, wait: 0, car: null };
    });
    world.colliders.push(this.body);
    this.place();
  }

  get alive(): Head[] { return this.heads.filter((h) => !h.dead); }
  get charging(): boolean { return !!this.charge?.running; }
  private get rage(): number { return 1 + BOSS.rage * (HEADS.length - this.alive.length); }
  private get gap(): number { return this.world.player.x - this.x; }
  headOf(z: Zombie): Head | undefined { return this.heads.find((h) => h.zombie === z); }
  private pace(h: Head): number { return this.world.headPace(h.zombie); }
  private laneZ(lane: number): number { return this.z + LANES[lane]; }

  update(dt: number): void {
    if (this.phase === 'dying' || this.phase === 'dead') { this.die(dt); return; }
    const { world } = this;
    if (world.player.dead) { this.walk(dt, 0); this.pose(dt); this.place(); return; }
    if (this.phase === 'enter') this.enter(dt); else this.stalk(dt);
    this.pose(dt);
    this.place();
    this.plough();
    this.touch(dt);
    this.updateSpit(dt);
  }

  // ---- walking

  private enter(dt: number): void {
    if (!this.roared && this.gap < 30) { this.roared = true; this.roar('enter'); }
    this.walk(dt, this.gap > 24 ? GAIT.enter : lerp(2.2, GAIT.enter, (this.gap - 14) / 10));
    if (this.gap < 15) this.phase = 'fight';
  }

  private stalk(dt: number): void {
    const { charge: c } = GAIT;
    this.chargeWait -= dt; this.acidWait -= dt; this.pause -= dt;
    if (this.charge) this.runDown(this.charge, dt);
    else {
      this.patience = this.gap > c.from ? this.patience + dt : 0;
      if (this.patience > c.patience && this.chargeWait <= 0 && !this.lanes.length && this.alive.every((h) => h.act === 'rest')) {
        this.charge = { time: 0, running: false, hit: false };
        this.roar('charge');
      }
      const busy = this.alive.some((h) => h.act !== 'rest' && h.act !== 'chomp'), { gap } = this;
      const want = busy ? (gap > GAIT.far ? GAIT.stalk : GAIT.near) : gap < GAIT.close ? GAIT.near : gap < GAIT.far ? GAIT.stalk : GAIT.follow;
      this.walk(dt, want * this.rage);
      this.attack(dt);
    }
    this.reflexes();
  }

  private runDown(c: NonNullable<Boss['charge']>, dt: number): void {
    const { windup, speed, until, longest, wait } = GAIT.charge;
    c.time += dt;
    if (!c.running) {
      this.walk(dt, 0);
      if (c.time >= windup) { c.running = true; c.time = 0; }
      return;
    }
    this.walk(dt, speed);
    if (!c.hit && this.gap < BOSS.snout + 0.6) c.hit = this.strike(ATTACKS.ram.damage) !== 'none';
    if (this.gap < until || c.time > longest) { this.charge = null; this.chargeWait = wait; this.patience = 0; this.pause = Math.max(this.pause, 0.5); }
  }

  private walk(dt: number, want: number): void {
    const { gains, brakes } = GAIT;
    this.speed += clamp(want - this.speed, -brakes * dt, gains * dt);
    this.x += this.speed * dt;
    const was = this.gait, now = was + (this.speed * dt) / BOSS.stride, force = clamp(0.35 + this.speed / 14, 0, 1);
    const step = (side: 'top' | 'bottom') => this.world.events.push({ type: 'bossStep', side, x: this.x + 1, z: this.z + (side === 'top' ? -6.4 : 6.4), force });
    if (was < 0.5 && now >= 0.5) step('bottom');
    if (now >= 1) step('top');
    this.gait = now % 1;
  }

  private roar(why: 'enter' | 'charge' | 'headless'): void { this.world.events.push({ type: 'bossRoar', why, x: this.x + BOSS.head, z: this.z }); }

  // ---- attacks

  private attack(dt: number): void {
    const p = this.world.player, { strike, acid, pause } = ATTACKS;
    if (this.lanes.length) { this.nextStrike -= dt * this.rage; if (this.nextStrike <= 0) this.strikeNext(); return; }
    const free = this.alive.filter((h) => h.act === 'rest' && this.pace(h) > 0);
    if (this.pause > 0 || !free.length || this.alive.some((h) => h.act === 'vomit' || h.act === 'strike')) return;
    const { gap } = this, strikes = gap < strike.reach + 1.5, spews = this.acidWait <= 0 && gap > BOSS.snout - 1 && gap < BOSS.snout + acid.far + acid.radius;
    if (!strikes && !spews) return;
    this.pause = lerp(...pause, this.world.rng()) / this.rage;
    if (spews && (!strikes || this.world.rng() < 0.45)) {
      const h = free.reduce((a, b) => (Math.abs(p.z - this.laneZ(b.lane)) < Math.abs(p.z - this.laneZ(a.lane)) ? b : a));
      this.acidWait = acid.wait / this.rage;
      this.begin(h, 'vomit');
      return;
    }
    // Down the bridge from one side to the other, or now and then in no order at all.
    this.lanes = [0, 1, 2];
    const order = this.world.rng();
    if (order < 0.4) this.lanes.reverse(); else if (order > 0.8) this.lanes.sort(() => this.world.rng() - 0.5);
    this.nextStrike = 0;
  }

  /** Each head has a third of the bridge to itself. The third of one that is gone falls to the nearest that is left, but one that is only frozen leaves its own safe. */
  private strikeNext(): void {
    const lane = this.lanes[0], own = this.heads[lane];
    const h = !own.dead ? own : this.alive.filter((o) => this.pace(o) > 0).sort((a, b) => Math.abs(a.lane - lane) - Math.abs(b.lane - lane))[0];
    if (!h || this.pace(h) === 0) { this.lanes.shift(); return; }
    // It may still be busy with a car, or with the blow before.
    if (h.act !== 'rest') return;
    this.lanes.shift();
    this.nextStrike = ATTACKS.strike.after;
    if (!this.lanes.length) this.pause = lerp(...ATTACKS.pause, this.world.rng()) / this.rage;
    this.begin(h, 'strike');
    h.aim.z = this.laneZ(lane);
  }

  /** What a head does without being told: it bites whoever stands right before it, and throws cars out of its way. */
  private reflexes(): void {
    const p = this.world.player, { chomp } = ATTACKS;
    for (const h of this.alive) {
      if (h.act !== 'rest' || this.pace(h) === 0) continue;
      const snout = this.x + BOSS.snout, car = this.span.cars.find((c) => !c.thrown && c.lane === h.lane && c.x + c.long / 2 > this.x + BOSS.chest && c.x - c.long / 2 < snout + (this.charging ? 0.2 : 0.5));
      if (car) {
        this.begin(h, 'flip');
        h.car = car;
        // There is no time for finesse at a run.
        if (this.charging) { h.phase = 'hit'; h.time = 0; this.land(h); }
      } else if (!this.charge && h.wait <= 0 && this.distance(h, p.x, p.z) < chomp.notices + PLAYER.radius) this.begin(h, 'chomp');
    }
  }

  /** Metres from the surface of a head to a spot. */
  private distance(h: Head, x: number, z: number): number {
    const { long, radius } = ZOMBIES.colossus, dx = Math.max(0, Math.abs(x - h.zombie.x) - long);
    return Math.hypot(dx, z - h.zombie.z) - radius;
  }

  private begin(h: Head, act: Exclude<HeadAct, 'rest'>): void {
    h.act = act; h.phase = 'windup'; h.time = 0; h.spent = false; h.car = null;
    h.aim = { x: this.x + BOSS.snout, z: this.laneZ(h.lane) };
    this.world.events.push({ type: 'bossWindup', head: h.id, act });
  }

  private pose(dt: number): void {
    for (const h of this.alive) {
      const own = dt * this.pace(h) * this.rage;
      // Frozen or stiff with current, it holds still, whatever it was about to do.
      if (own === 0) continue;
      h.wait = Math.max(0, h.wait - own);
      if (h.act !== 'rest') this.act(h, h.act, own);
      this.stretch(h, own);
    }
  }

  private act(h: Head, act: Exclude<HeadAct, 'rest'>, own: number): void {
    const p = this.world.player, { strike, acid } = ATTACKS, long = ACTS[act];
    h.time += own;
    if (h.phase === 'windup') {
      if (act === 'strike' && h.time < long.windup * strike.locks) h.aim.x = clamp(p.x, this.x + strike.least, this.x + strike.reach);
      if (act === 'chomp') { h.aim.x = this.x + BOSS.snout + ATTACKS.chomp.reach; h.aim.z = clamp(p.z, this.laneZ(h.lane) - 1.6, this.laneZ(h.lane) + 1.6); }
      if (act === 'vomit' && h.time < long.windup * acid.locks) { const m = this.x + BOSS.snout; h.aim = { x: clamp(p.x + p.vx * 0.45, m + acid.near, m + acid.far), z: clamp(p.z + p.vz * 0.45, this.z - 6.4, this.z + 6.4) }; }
      if (act === 'flip' && h.car) h.aim.x = h.car.x - h.car.long / 2 + 0.6;
      if (h.time >= long.windup) { h.phase = 'hit'; h.time = 0; this.land(h); }
    } else if (h.phase === 'hit') {
      if (!h.spent) this.reachOut(h);
      if (h.time >= long.hit) { h.phase = 'recover'; h.time = 0; }
    } else if (h.time >= long.recover) {
      if (act === 'chomp') h.wait = ATTACKS.chomp.wait;
      h.act = 'rest'; h.phase = 'windup'; h.time = 0; h.car = null;
    }
  }

  /** The first moment of a blow. */
  private land(h: Head): void {
    if (h.act === 'rest') return;
    this.world.events.push({ type: 'bossHit', head: h.id, act: h.act, x: h.aim.x, z: h.aim.z });
    if (h.act === 'flip' && h.car && this.span.cars.includes(h.car)) this.span.toss(h.car, h.car.x - h.car.long / 2);
    if (h.act === 'vomit') this.spit.push({ from: h.id, ...h.aim, left: ATTACKS.acid.flight });
    if (h.act !== 'strike') return;
    // Cars in its way are flung ahead, and everything else is broken.
    for (const c of this.span.cars) if (!c.thrown && Math.abs(c.z - h.aim.z) < 1 && c.x - c.long / 2 < h.aim.x + 0.5 && c.x > this.x) this.span.toss(c, c.x - c.long / 2);
    for (const o of [...this.world.objects]) if (o.loose && o.x < h.aim.x + 0.8 && o.x > this.x && Math.abs(o.z - h.aim.z) < 1.9) this.world.breakObject(o);
  }

  /** Whether a blow would hurt someone here, now or when it lands. */
  private covers(h: Head, x: number, z: number): boolean {
    if (h.act === 'strike') return Math.abs(z - h.aim.z) < LANE_WIDTH / 2 + PLAYER.radius * 0.5 && x < h.aim.x + 0.9 && x > this.x;
    if (h.act !== 'chomp') return false;
    return Math.abs(z - h.aim.z) < ZOMBIES.colossus.radius + ATTACKS.chomp.bites && x < h.aim.x + ATTACKS.chomp.bites * 0.5 && x > this.x;
  }

  private reachOut(h: Head): void {
    const p = this.world.player;
    if (!this.covers(h, p.x, p.z)) return;
    h.spent = this.strike(h.act === 'strike' ? ATTACKS.strike.damage : ATTACKS.chomp.damage, {}, h.zombie) !== 'none';
  }

  /** A blow of its own, which a roll goes right under. */
  strike(damage: number, elemental: Elemental = {}, from: Zombie | null = null): 'hit' | 'missed' | 'none' {
    const { world } = this, p = world.player;
    if (p.dead) return 'none';
    if (p.roll) { world.bossCards.dodged(); return 'missed'; }
    if (p.invulnerable > 0) return 'none';
    const taken = world.bossCards.taken();
    world.strikeBack(world.damagePlayer(damage * taken, Object.fromEntries(Object.entries(elemental).map(([id, n]) => [id, n * taken]))), from);
    return 'hit';
  }

  /** Whether something of it would hurt the player within some seconds if they stayed where they are. */
  threatens(within: number): boolean {
    const p = this.world.player;
    if (this.phase !== 'fight') return this.span.threatens(within);
    return this.span.threatens(within) || this.spit.some((s) => s.left < within && Math.hypot(p.x - s.x, p.z - s.z) < ATTACKS.acid.radius * ATTACKS.acid.core) || (this.charging && this.gap < BOSS.snout + 0.6 + this.speed * within)
      || this.alive.some((h) => { const pace = this.pace(h) * this.rage; return pace > 0 && (h.phase === 'hit' || (h.phase === 'windup' && h.act !== 'rest' && ACTS[h.act].windup - h.time < within * pace)) && !h.spent && this.covers(h, p.x, p.z); });
  }

  private updateSpit(dt: number): void {
    const p = this.world.player, { damage, elemental, radius, core } = ATTACKS.acid;
    for (const s of this.spit) s.left -= dt;
    for (const s of this.spit.filter((o) => o.left <= 0)) {
      this.world.pour(s.x, s.z);
      this.world.events.push({ type: 'acidLands', x: s.x, z: s.z, radius });
      if (Math.hypot(p.x - s.x, p.z - s.z) < radius * core) this.strike(damage, elemental);
    }
    this.spit = this.spit.filter((o) => o.left > 0);
  }

  // ---- its body

  /** Moves the snout to where it should be by now. */
  private stretch(h: Head, dt: number): void {
    const act = h.act, t = act === 'rest' ? 0 : h.time / ACTS[act][h.phase], ahead = h.aim.x - this.x - BOSS.snout, side = h.aim.z - this.laneZ(h.lane);
    let reach = 0, aside = 0;
    if (act === 'strike' || act === 'chomp') {
      const back = act === 'strike' ? -1.5 : -0.7;
      reach = h.phase === 'windup' ? back * ease(t * 1.6) : h.phase === 'hit' ? lerp(back, ahead, Math.sqrt(t)) : ahead * (1 - ease((t - 0.35) / 0.65));
      aside = h.phase === 'windup' ? side * ease(t * 1.6) : h.phase === 'hit' ? side : side * (1 - ease((t - 0.35) / 0.65));
    } else if (act === 'flip') reach = h.phase === 'windup' ? clamp(ahead, 0, 2.4) * ease(t) : h.phase === 'hit' ? 1 + t : 2 * (1 - ease(t));
    else if (act === 'vomit') reach = h.phase === 'windup' ? -1 * ease(t) : h.phase === 'hit' ? lerp(-1, 0.6, ease(t * 3)) : 0.6 * (1 - ease(t));
    // Nothing jumps when one act ends and the next begins.
    const follow = h.phase === 'hit' && (act === 'strike' || act === 'chomp') ? 1 : 1 - Math.exp(-16 * dt);
    h.reach += (reach - h.reach) * follow; h.aside += (aside - h.aside) * follow;
  }

  private place(): void {
    this.body.x = this.x + BOSS.chest - this.body.hx;
    for (const h of this.alive) { h.zombie.x = this.x + BOSS.head + h.reach; h.zombie.z = this.laneZ(h.lane) + h.aside; h.zombie.heading = Math.PI / 2; }
  }

  /** Whatever can break does so on touching it, and cars that no head has thrown are trodden flat. */
  private plough(): void {
    const { world } = this, { radius, long } = ZOMBIES.colossus;
    for (const o of [...world.objects]) {
      if (!o.loose || o.x > this.x + BOSS.snout + 9) continue;
      if (o.x < this.x + BOSS.chest + 0.5 || this.alive.some((h) => Math.abs(o.x - h.zombie.x) < long + radius + 0.2 && Math.abs(o.z - h.zombie.z) < radius + 0.3)) world.breakObject(o);
    }
    for (const c of [...this.span.cars]) if (!c.thrown && c.x - c.long / 2 < this.x + BOSS.chest) {
      this.span.remove(c);
      world.events.push({ type: 'carCrushed', id: c.id, x: c.x, z: c.z });
    }
  }

  /** Nobody gets past it, or stays under its feet. */
  private touch(dt: number): void {
    const p = this.world.player, edge = this.x + BOSS.chest + PLAYER.radius + 0.05;
    this.trampled -= dt;
    if (p.x >= edge) return;
    p.x = edge;
    if (this.trampled > 0 || this.strike(ATTACKS.trample.damage) !== 'hit') return;
    this.trampled = ATTACKS.trample.wait;
    p.vx = 14;
  }

  // ---- losing its heads

  /** Called by the world when a head has no health left. */
  behead(z: Zombie, xp: number): void {
    const h = this.headOf(z);
    if (!h || h.dead) return;
    h.dead = true; h.act = 'rest';
    this.lanes = []; this.charge = null; this.spit = this.spit.filter((s) => s.from !== h.id);
    const left = this.alive.length;
    this.world.events.push({ type: 'headBurst', head: h.id, x: z.x, z: z.z, left, xp });
    if (left) {
      this.pause = BOSS.stunned;
      for (const o of this.alive) { o.act = 'rest'; o.phase = 'windup'; o.time = 0; o.wait = BOSS.reels; o.car = null; }
      this.roar('headless');
      return;
    }
    this.phase = 'dying';
    this.deadFor = 0;
    this.world.events.push({ type: 'bossDied', x: this.x, z: this.z });
  }

  private die(dt: number): void {
    const was = this.deadFor;
    this.deadFor += dt;
    // Its legs carry it a little further.
    this.walk(dt, this.deadFor < 0.8 ? 1.2 : 0);
    this.place();
    this.plough();
    const p = this.world.player, edge = this.x + BOSS.chest + PLAYER.radius + 0.05;
    if (p.x < edge) p.x = edge;
    if (was < DEATH.falls && this.deadFor >= DEATH.falls) this.world.events.push({ type: 'bossFell', x: this.x, z: this.z });
    if (this.deadFor >= DEATH.still) this.phase = 'dead';
  }
}
