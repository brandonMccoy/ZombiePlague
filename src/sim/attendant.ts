import { ATTENDANT, ATTENDANT_ACTS, ATTENDANT_ATTACKS, ATTENDANT_DEATH, ATTENDANT_SCENE, PROWL, SWARM, type AttendantAct, type AttendantPhase, type Roof } from '../data/attendant';
import { CAR_LOOKS } from '../data/bridge';
import type { Rect } from '../data/level';
import { PLAYER } from '../data/player';
import type { ZombieId } from '../data/zombies';
import { distanceTo, type BoxCollider, type CircleCollider } from './collision';
import { angleDelta, clamp, headingOf, lerp, rad, turnToward } from './math';
import type { LevelBoss } from './levelboss';
import type { World, Zombie } from './world';

/** A car on the roof. `heading` is where its front points: at 0 toward +x, turning like rotation.y does. */
export interface RoofCar {
  id: number; look: string; x: number; z: number; y: number; heading: number; long: number; wide: number; tall: number;
  /** `flying` tumbles through the air, `sliding` comes to rest, and a `flat` one is only something to walk over. */
  state: 'parked' | 'held' | 'flying' | 'sliding' | 'flat';
  shape: BoxCollider;
  /** It has been thrown before. */
  used: boolean;
  /** Seconds in the air, how many it will take, and how far it has tumbled, in radians. */
  age: number; flight: number; turn: number;
  from: { x: number; z: number }; to: { x: number; z: number };
  speed: number;
  /** The player was hit by it already, or rolled out of its way. */
  spent: boolean;
}

type Doing = Exclude<AttendantAct, 'move'>;
const inset = (r: Rect, by: number): Rect => ({ x0: r.x0 + by, x1: r.x1 - by, z0: r.z0 + by, z1: r.z1 - by });
const into = (r: Rect, x: number, z: number) => ({ x: clamp(x, r.x0, r.x1), z: clamp(z, r.z0, r.z1) });
/** Headings that keep his face in the picture, which looks at him from the south: as he roars in the opening, and at most to either side as he dies. */
const SHOWN = { roar: -1, dies: 0.75 };
/** Metres from his middle to the walls: standing, rolled up, and where a car may come down. */
const ROOM = { stands: 2.4, rolls: ATTENDANT.ball + 0.15, cars: 2.6 };
/** Metres a car leaves free round it when it comes to rest. In a narrower gap somebody could get stuck, so it folds up instead. */
const PASS = 1.15;

/** The parking attendant on the roof of the garage, and the cars he looks after. */
export class Attendant implements LevelBoss {
  x: number; y = 0; z: number; heading: number;
  phase: 'enter' | 'fight' | 'dying' | 'dead' = 'enter';
  act: AttendantAct = 'move';
  actPhase: AttendantPhase = 'windup';
  /** Seconds into the part of what he does, and since the opening began. */
  actTime = 0;
  time = 0;
  speed = 0;
  /** 0 to 1 over a full stride. The left foot lands at 0 and the right one at 0.5. */
  gait = 0;
  /** 0, 1 or 2. */
  anger = 0;
  /** Seconds since his health was gone, or -1. */
  deadFor = -1;
  /** Where he comes down, or where a car goes. */
  aim: { x: number; z: number };
  /** In his hands, or about to be. */
  car: RoofCar | null = null;
  readonly zombie: Zombie;
  /** Those he has called that have not climbed up yet, seconds until each does. */
  private coming: { kind: ZombieId; after: number }[] = [];
  private called = new Set<number>();
  private pause = 0.5;
  private readonly waits: Record<'leap' | 'roll' | 'throw' | 'call', number>;
  /** He is on his way to this car, for so many seconds. */
  private wants: RoofCar | null = null;
  private wanting = 0;
  private from = { x: 0, z: 0 };
  /** Leaps left in this row, and bounces left in this roll. */
  private row = 0;
  private bounces = 0;
  private turned = 0;
  private spent = false;
  private blows = 0;
  private beats = 0;

  constructor(private readonly world: World, readonly roof: Roof) {
    const { x, z } = roof;
    this.x = x; this.z = z;
    // Set, so there is always room behind him for what comes running.
    this.heading = headingOf(roof.way.x + 3 - x, (roof.way.z0 + roof.way.z1) / 2 - z);
    this.aim = { x, z };
    this.waits = { leap: ATTENDANT_ATTACKS.leap.first, roll: ATTENDANT_ATTACKS.roll.first, throw: ATTENDANT_ATTACKS.throw.first, call: SWARM.first };
    this.zombie = world.addZombie('attendant', x, z, 'chase');
    // There is nothing to shoot at until he has changed.
    this.zombie.under = true;
    this.place();
  }

  get alive(): boolean { return this.deadFor < 0; }
  /** Health left, 1 to 0. */
  get share(): number { return clamp(this.zombie.health / this.zombie.fullHealth, 0, 1); }
  /** Health of the whole fight. */
  get whole(): number { return this.zombie.fullHealth; }
  get airborne(): boolean { return this.phase === 'fight' && this.act === 'leap' && this.actPhase === 'hit'; }
  get rolling(): boolean { return this.phase === 'fight' && this.act === 'roll' && this.actPhase === 'hit'; }
  /** The dead he called are about. */
  get swarm(): boolean { return this.phase === 'fight' && (this.coming.length > 0 || this.followers >= SWARM.enough); }
  /** The player can only watch. */
  get holds(): boolean { return this.phase === 'enter' && this.time < ATTENDANT_SCENE.whole; }
  /** Seconds into the opening, or -1. */
  get scene(): number { return this.phase === 'enter' ? this.time : -1; }
  /** 0 to 1 through the part of what he does. */
  get t(): number { return this.act === 'move' || this.rolling ? 0 : clamp(this.actTime / ATTENDANT_ACTS[this.act][this.actPhase], 0, 1); }
  private get rage(): number { return 1 + ATTENDANT.rage * this.anger; }
  private get away(): number { return Math.hypot(this.world.player.x - this.x, this.world.player.z - this.z); }
  private get toPlayer(): number { return headingOf(this.world.player.x - this.x, this.world.player.z - this.z); }
  private get followers(): number { return this.world.zombies.reduce((n, z) => n + Number(this.called.has(z.id)), 0); }

  update(dt: number): void {
    this.drive(dt);
    if (!this.alive) { this.time += dt; this.die(dt); return; }
    if (this.phase === 'enter') { this.enter(dt); this.place(); return; }
    this.time += dt;
    this.arrive(dt);
    const own = dt * this.world.headPace(this.zombie);
    // In the air nothing slows him down.
    if (this.airborne) this.fight(dt * this.rage, dt);
    else if (this.world.player.dead) { if (this.act !== 'move') this.rest(); this.drop(); this.walk(dt, 0); }
    else if (own > 0) this.fight(own * this.rage, own);
    else this.speed = 0;
    this.place();
    if (this.y < 1) this.touch();
  }

  // ---- the opening

  private enter(dt: number): void {
    const { bite, shove, skull, knees, grows, whole, roars, ends } = ATTENDANT_SCENE, was = this.time, now = (this.time += dt), { world, x, z } = this;
    const at = (t: number) => was < t && now >= t, beat = (t: number, name: 'bite' | 'shove' | 'skull' | 'knees' | 'grow' | 'whole') => { if (at(t)) world.events.push({ type: 'attendantScene', beat: name, x, z }); };
    beat(bite, 'bite'); beat(shove, 'shove'); beat(skull, 'skull'); beat(knees, 'knees');
    for (const t of grows) beat(t, 'grow');
    beat(whole, 'whole');
    if (now >= whole) this.touch();
    // He roars to the side, where the picture shows his face.
    if (now >= whole - 0.3) this.heading = turnToward(this.heading, SHOWN.roar, 3 * dt);
    if (at(roars)) this.roar('enter');
    if (now < ends) return;
    this.phase = 'fight';
    this.zombie.under = false;
    this.rest();
  }

  /** On to where he is done changing. */
  skip(): void { if (this.holds) this.time = ATTENDANT_SCENE.whole - 1e-6; }

  // ---- fighting

  /** `fast` runs quicker as he gets angrier, `dt` does not. */
  private fight(fast: number, dt: number): void {
    for (const id of ['leap', 'roll', 'throw', 'call'] as const) this.waits[id] -= fast;
    this.pause -= fast;
    if (!this.airborne && this.anger < ATTENDANT.angers.length && this.share <= ATTENDANT.angers[this.anger]) {
      this.anger++;
      this.drop();
      this.y = 0;
      this.roar('anger');
      this.begin('call');
    }
    if (this.act === 'move') this.stalk(dt);
    else { this.actTime += fast; this.perform(dt); }
  }

  private stalk(dt: number): void {
    const { player: p } = this.world, { leap, roll, throw: toss } = ATTENDANT_ATTACKS, d = this.away;
    if (this.wants) { this.fetch(dt, this.wants); return; }
    this.heading = turnToward(this.heading, this.toPlayer, PROWL.turn * dt);
    this.walk(dt, d < PROWL.close * 0.7 ? 0 : (d > PROWL.far ? PROWL.run : PROWL.walk) * this.rage);
    if (this.pause > 0) return;
    if (d < PROWL.close) {
      // Somebody who stays right at his feet gets more than his fists after a while.
      if (this.blows >= 3 && this.waits.leap <= 3) { this.blows = 0; this.spring(); return; }
      if (Math.abs(angleDelta(this.heading, this.toPlayer)) > 1.1) return;
      this.blows++;
      this.begin(this.world.rng() < 0.45 ? 'slam' : 'swipe');
      return;
    }
    if (this.waits.call <= 0 && this.followers < SWARM.enough && !this.coming.length) { this.begin('call'); return; }
    const car = d > toss.from && this.waits.throw <= 0 ? this.nearest() : null, can: (() => void)[] = [];
    if (this.waits.leap <= 0 && d < leap.far + 2) can.push(() => this.spring());
    if (this.waits.roll <= 0 && d > 6) can.push(() => { this.bounces = roll.bounces[this.anger]; this.begin('roll'); });
    if (car) can.push(() => { this.wants = car; this.wanting = 0; });
    if (can.length) can[Math.floor(this.world.rng() * can.length)]();
    else if (d > 5.5 && p.vx === 0 && p.vz === 0) this.pause = 0.2;
  }

  private spring(): void { this.row = ATTENDANT_ATTACKS.leap.row[this.anger]; this.begin('leap'); }

  private begin(act: Doing): void {
    this.act = act; this.spent = false;
    this.wants = null;
    this.next('windup');
    if (act === 'leap') this.aim = { x: this.world.player.x, z: this.world.player.z };
    this.world.events.push({ type: 'attendantWindup', act, x: this.x, z: this.z });
  }

  private next(phase: AttendantPhase): void { this.actPhase = phase; this.actTime = 0; }
  private rest(): void { this.act = 'move'; this.next('windup'); this.pause = lerp(...PROWL.pause, this.world.rng()); }
  private roar(why: 'enter' | 'call' | 'anger'): void { this.world.events.push({ type: 'attendantRoar', why, x: this.x, z: this.z }); }
  private hits(act: AttendantAct): void { this.world.events.push({ type: 'attendantHit', act, x: this.x, z: this.z }); }

  private perform(dt: number): void {
    const act = this.act as Doing, { t, actPhase: part } = this;
    if (act === 'roll' && part === 'hit') { this.run(dt); return; }
    if (act === 'leap' && part === 'hit') { this.sail(t); return; }
    if (act === 'throw') this.haul(dt, t);
    else if (part === 'windup' && ((act === 'swipe' && t < 0.7) || (act === 'slam' && t < 0.6) || act === 'leap' || (act === 'roll' && t < 0.9))) this.heading = turnToward(this.heading, this.toPlayer, PROWL.turn * 1.2 * dt);
    this.walk(dt, part === 'windup' && (act === 'swipe' || act === 'slam') && this.away > 3.2 && t < 0.7 ? 2.6 : 0);
    if (part === 'hit' && !this.spent && (act === 'swipe' || act === 'slam')) this.reach(act);
    if (t < 1) return;
    if (part === 'windup') this.strikes(act);
    else if (part === 'hit') { if (act === 'throw') this.toss(); this.next('recover'); }
    else this.finish(act);
  }

  private strikes(act: Doing): void {
    this.next('hit');
    this.hits(act);
    if (act === 'leap') { this.from = { x: this.x, z: this.z }; this.speed = 0; this.world.events.push({ type: 'attendantLeap', x: this.x, z: this.z }); }
    if (act === 'call') { this.roar('call'); this.summon(); }
    if (act === 'roll') this.turned = this.beats = 0;
    if (act !== 'slam') return;
    const { ahead, radius } = ATTENDANT_ATTACKS.slam, at = this.ahead(ahead);
    this.world.trample(at.x, at.z, radius);
    this.crush(at.x, at.z, radius * 0.6);
  }

  private finish(act: Doing): void {
    const { leap, roll, throw: toss } = ATTENDANT_ATTACKS, { rng } = this.world;
    if (act === 'leap' && --this.row > 0 && this.away < leap.far) { this.begin('leap'); return; }
    if (act === 'leap') this.waits.leap = lerp(...leap.wait, rng());
    if (act === 'roll' || act === 'reel') this.waits.roll = lerp(...roll.wait, rng());
    if (act === 'throw') this.waits.throw = lerp(...toss.wait, rng());
    if (act === 'call') this.waits.call = lerp(...SWARM.wait, rng());
    if (act !== 'swipe' && act !== 'slam') this.blows = 0;
    this.rest();
  }

  private ahead(metres: number): { x: number; z: number } { return { x: this.x + Math.sin(this.heading) * metres, z: this.z + Math.cos(this.heading) * metres }; }

  private walk(dt: number, want: number): void {
    const { gains, brakes } = PROWL;
    this.speed += clamp(want - this.speed, -brakes * dt, gains * dt);
    Object.assign(this, into(inset(this.roof.lot, ROOM.stands), this.x + Math.sin(this.heading) * this.speed * dt, this.z + Math.cos(this.heading) * this.speed * dt));
    const long = lerp(...ATTENDANT.stride, clamp((this.speed - PROWL.walk) / (PROWL.run - PROWL.walk), 0, 1)), was = this.gait, now = was + (this.speed * dt) / long;
    if ((was < 0.5 && now >= 0.5) || now >= 1) {
      const s = now >= 1 ? 1 : -1;
      this.world.events.push({ type: 'attendantStep', side: now >= 1 ? 'L' : 'R', x: this.x + Math.cos(this.heading) * s, z: this.z - Math.sin(this.heading) * s, force: clamp(0.3 + this.speed / 10, 0, 1) });
    }
    this.gait = now % 1;
  }

  // ---- fists

  /** Whether a blow would hit someone here. */
  private sweeps(act: 'swipe' | 'slam', x: number, z: number): boolean {
    if (act === 'slam') { const { ahead, radius } = ATTENDANT_ATTACKS.slam, at = this.ahead(ahead); return Math.hypot(x - at.x, z - at.z) < radius + PLAYER.radius; }
    const { reach, arc } = ATTENDANT_ATTACKS.swipe, dx = x - this.x, dz = z - this.z;
    return Math.hypot(dx, dz) < reach + PLAYER.radius && Math.abs(angleDelta(this.heading, headingOf(dx, dz))) < rad(arc);
  }

  private reach(act: 'swipe' | 'slam'): void {
    const p = this.world.player, { damage, knock } = ATTENDANT_ATTACKS[act];
    if (this.sweeps(act, p.x, p.z)) this.spent = this.strike(damage, knock) !== 'none';
  }

  private strike(damage: number, knock: number, from = { x: this.x, z: this.z }): 'hit' | 'missed' | 'none' { return this.world.bossStrike(this.zombie, damage, knock, from); }

  // ---- the leap

  /** Up and over to the spot, which he settles on halfway, and then straight down. */
  private sail(t: number): void {
    const { leap } = ATTENDANT_ATTACKS, { player: p } = this.world;
    if (t < leap.aims) {
      const dx = p.x - this.from.x, dz = p.z - this.from.z, d = Math.hypot(dx, dz) || 1, far = Math.min(d, leap.far);
      this.aim = into(inset(this.roof.lot, ROOM.stands), this.from.x + (dx / d) * far, this.from.z + (dz / d) * far);
    }
    const k = clamp(t / 0.62, 0, 1), over = k * k * (3 - 2 * k);
    this.x = lerp(this.from.x, this.aim.x, over); this.z = lerp(this.from.z, this.aim.z, over);
    this.y = 4 * leap.high * t * (1 - t);
    if (t < 0.6) this.heading = turnToward(this.heading, headingOf(this.aim.x - this.from.x, this.aim.z - this.from.z), 0.1);
    this.zombie.under = this.y > leap.reach;
    if (t < 1) return;
    this.y = 0;
    this.zombie.under = false;
    this.world.events.push({ type: 'attendantLands', x: this.x, z: this.z, radius: leap.radius });
    const d = this.away;
    if (d < leap.radius + PLAYER.radius) this.strike(leap.damage * (d < leap.near + PLAYER.radius ? 1 : leap.edge), leap.knock);
    this.world.trample(this.x, this.z, leap.radius * 0.8);
    this.crush(this.x, this.z, ATTENDANT.radius + 0.6);
    this.next('recover');
  }

  /** Metres the shadow on the ground is wide, which grows as he comes down until it is as large as the ground he breaks. */
  get shadow(): number {
    const { radius, high } = ATTENDANT_ATTACKS.leap;
    return lerp(radius, radius * 0.3, clamp(this.y / high, 0, 1));
  }

  // ---- the ball

  private run(dt: number): void {
    const { speed, turn, damage, knock, longest } = ATTENDANT_ATTACKS.roll, { world } = this, room = inset(this.roof.lot, ROOM.rolls);
    const off = angleDelta(this.heading, this.toPlayer);
    if (Math.abs(off) < 1.2) this.heading = turnToward(this.heading, this.toPlayer, turn * dt);
    this.speed = Math.min(speed * this.rage, this.speed + 40 * dt);
    const x = this.x + Math.sin(this.heading) * this.speed * dt, z = this.z + Math.cos(this.heading) * this.speed * dt;
    // Out from a wall, or from a car. Those that were thrown before give way under him.
    let nx = x < room.x0 ? 1 : x > room.x1 ? -1 : 0, nz = z < room.z0 ? 1 : z > room.z1 ? -1 : 0;
    Object.assign(this, into(room, x, z));
    for (const c of [...world.roofCars]) {
      if (c.state !== 'parked' || distanceTo(c.shape, this.x, this.z) > ATTENDANT.ball) continue;
      const dx = this.x - c.x, dz = this.z - c.z, d = Math.hypot(dx, dz) || 1;
      if (c.used || distanceTo(c.shape, this.x, this.z) < ATTENDANT.ball * 0.4) { this.flatten(c); continue; }
      if (dx * Math.sin(this.heading) + dz * Math.cos(this.heading) < 0) { nx += dx / d; nz += dz / d; }
    }
    if (!this.spent && this.away < ATTENDANT.ball + PLAYER.radius + 0.2) {
      this.spent = this.strike(damage, knock) !== 'none';
      if (this.spent) this.hits('roll');
    }
    world.trample(this.x, this.z, ATTENDANT.ball);
    this.turned += (this.speed * dt) / ATTENDANT.ball;
    if (this.turned / Math.PI > this.beats + 1) { this.beats++; world.events.push({ type: 'attendantRolls', x: this.x, z: this.z, bounce: false }); }
    const n = Math.hypot(nx, nz);
    if (n > 0.01) { this.bounce(nx / n, nz / n); return; }
    if (this.actTime > longest) { this.speed = 0; this.next('recover'); }
  }

  /** Off a wall, and at the player once more. After the last one his head spins. */
  private bounce(nx: number, nz: number): void {
    this.world.events.push({ type: 'attendantRolls', x: this.x, z: this.z, bounce: true });
    this.spent = false;
    if (this.bounces-- <= 0) { this.speed = 0; this.begin('reel'); this.hits('reel'); return; }
    const vx = Math.sin(this.heading), vz = Math.cos(this.heading), into = Math.min(0, vx * nx + vz * nz), to = this.toPlayer;
    const free = Math.sin(to) * nx + Math.cos(to) * nz > 0.12;
    this.heading = free ? to : headingOf(vx - 2 * into * nx + nx * 0.15, vz - 2 * into * nz + nz * 0.15);
  }

  // ---- cars

  /** The best one to go for: near him, and not beside the player. */
  private nearest(): RoofCar | null {
    const p = this.world.player, { fetch } = ATTENDANT_ATTACKS.throw, cost = (c: RoofCar) => Math.hypot(c.x - this.x, c.z - this.z);
    return this.world.roofCars.filter((c) => c.state === 'parked' && cost(c) < fetch && Math.hypot(c.x - p.x, c.z - p.z) > 5).sort((a, b) => cost(a) - cost(b))[0] ?? null;
  }

  /** Metres from his middle to that of a car he can take hold of: farther from its ends than from its sides. */
  private static grasp(c: RoofCar, x: number, z: number): number {
    const a = headingOf(x - c.x, z - c.z), end = Math.abs(Math.sin(a) * c.shape.cos - Math.cos(a) * c.shape.sin);
    return lerp(2.7, 3.8, end);
  }

  private fetch(dt: number, car: RoofCar): void {
    const to = headingOf(car.x - this.x, car.z - this.z), d = Math.hypot(car.x - this.x, car.z - this.z), left = d - Attendant.grasp(car, this.x, this.z);
    this.wanting += dt;
    // The player came close, or somebody else was at the car first.
    if (car.state !== 'parked' || this.wanting > ATTENDANT_ATTACKS.throw.patience || this.away < 3.4) { this.wants = null; this.waits.throw = 2; this.pause = 0; return; }
    this.heading = turnToward(this.heading, to, PROWL.turn * 1.5 * dt);
    this.walk(dt, left > 0.15 ? Math.min(PROWL.run * this.rage * 1.1, 1.5 + left * 4) : 0);
    if (left > 0.25 || Math.abs(angleDelta(this.heading, to)) > 0.35) return;
    this.car = car;
    this.begin('throw');
  }

  /** Picks it up, and turns to the player with it. */
  private haul(dt: number, t: number): void {
    const { car } = this, p = this.world.player, { flight, flightPerMetre, leads } = ATTENDANT_ATTACKS.throw;
    if (!car || this.actPhase === 'recover') return;
    if (this.actPhase === 'windup' && t < ATTENDANT.takes) { this.heading = turnToward(this.heading, headingOf(car.x - this.x, car.z - this.z), PROWL.turn * dt); return; }
    if (car.state === 'parked') {
      car.state = 'held';
      this.world.liftCar(car);
      this.world.events.push({ type: 'carTaken', id: car.id, x: car.x, z: car.z });
    }
    // Until it leaves his hands he follows the player with it.
    this.heading = turnToward(this.heading, this.toPlayer, 5.5 * dt);
    const s = (flight + this.away * flightPerMetre) * leads;
    this.aim = into(inset(this.roof.lot, ROOM.cars), p.x + p.vx * s, p.z + p.vz * s);
    const over = this.ahead(1);
    car.x = over.x; car.z = over.z;
  }

  private toss(): void {
    const { car } = this, { ahead, height, flight, flightPerMetre } = ATTENDANT_ATTACKS.throw;
    this.car = null;
    if (!car) return;
    const from = this.ahead(ahead), d = Math.hypot(this.aim.x - from.x, this.aim.z - from.z);
    Object.assign(car, { state: 'flying', x: from.x, z: from.z, y: height, from, to: { ...this.aim }, age: 0, flight: flight + d * flightPerMetre, turn: 0, spent: false, heading: headingOf(this.aim.x - from.x, this.aim.z - from.z) });
    this.world.events.push({ type: 'carThrown', id: car.id, x: from.x, z: from.z });
  }

  /** Lets go of a car in the middle of picking it up. */
  private drop(): void {
    const { car } = this;
    this.car = null;
    if (car?.state === 'held') { this.settle(car); this.world.events.push({ type: 'carLands', id: car.id, x: car.x, z: car.z, again: true }); }
  }

  /** Moves whatever he has thrown. */
  private drive(dt: number): void {
    const { damage, radius, knock, scrapes, height, slides } = ATTENDANT_ATTACKS.throw, { world } = this, p = world.player;
    for (const c of world.roofCars) {
      if (c.state === 'flying') {
        c.age += dt;
        const t = clamp(c.age / c.flight, 0, 1);
        c.x = lerp(c.from.x, c.to.x, t); c.z = lerp(c.from.z, c.to.z, t);
        // It goes up a little before it comes down.
        c.y = height * (1 - t) + 6.5 * t * (1 - t);
        c.turn = t * Math.PI * 2;
        if (t < 1) continue;
        Object.assign(c, { state: 'sliding', y: 0, turn: 0, speed: slides });
        world.events.push({ type: 'carLands', id: c.id, x: c.x, z: c.z, again: c.used });
        world.trample(c.x, c.z, radius);
        for (const o of world.roofCars) if (o !== c && o.state === 'parked' && distanceTo(o.shape, c.x, c.z) < 1) this.flatten(o);
        if (this.alive && Math.hypot(p.x - c.x, p.z - c.z) < radius + PLAYER.radius) c.spent = this.strike(damage, knock, { x: c.x - Math.sin(c.heading), z: c.z - Math.cos(c.heading) }) !== 'none';
      } else if (c.state === 'sliding') {
        c.speed -= 9 * dt;
        const at = into(inset(this.roof.lot, ROOM.cars), c.x + Math.sin(c.heading) * c.speed * dt, c.z + Math.cos(c.heading) * c.speed * dt);
        c.x = at.x; c.z = at.z;
        world.trample(c.x, c.z, 1.5);
        if (!c.spent && this.alive && Math.abs(c.speed) > 1.5 && Math.hypot(p.x - c.x, p.z - c.z) < 1.7 + PLAYER.radius) c.spent = this.strike(scrapes, 8, { x: c.x - Math.sin(c.heading), z: c.z - Math.cos(c.heading) }) !== 'none';
        if (c.speed <= 0) this.settle(c);
      }
    }
  }

  /** A car stays where it came to rest, unless it was thrown before or would leave a gap to get stuck in. */
  private settle(c: RoofCar): void {
    const { world } = this;
    c.y = c.turn = c.speed = 0;
    // `heading` was the way it flew, and it lies along that. From here on it is the turn of its shape.
    if (c.state !== 'held') c.heading -= Math.PI / 2;
    c.shape.x = c.x; c.shape.z = c.z; c.shape.cos = Math.cos(c.heading); c.shape.sin = Math.sin(c.heading);
    const tight = world.colliders.some((o) => {
      for (let i = -2; i <= 2; i++) for (const side of [-1, 0, 1]) {
        const along = (i / 2) * c.shape.hx, across = side * c.shape.hz;
        if (distanceTo(o, c.x + along * c.shape.cos + across * c.shape.sin, c.z - along * c.shape.sin + across * c.shape.cos) < PASS) return true;
      }
      return false;
    });
    if (c.used || tight) { c.state = 'parked'; this.flatten(c); return; }
    c.used = true;
    world.setCar(c);
  }

  private flatten(c: RoofCar): void {
    this.world.liftCar(c);
    c.state = 'flat'; c.y = 0;
    this.world.events.push({ type: 'carFlattened', id: c.id, x: c.x, z: c.z });
  }

  /** Whatever stands under him or his fists gives way. */
  private crush(x: number, z: number, radius: number): void { for (const c of this.world.roofCars) if (c.state === 'parked' && c !== this.car && c !== this.wants && distanceTo(c.shape, x, z) < radius) this.flatten(c); }

  // ---- the swarm

  private summon(): void {
    const { many, most, over } = SWARM, { rng } = this.world, count = Math.min(many[this.anger], most - this.followers);
    for (let i = 0; i < count; i++) this.coming.push({ kind: i % 3 === 2 ? 'runner' : 'walker', after: (i / count) * over + rng() * 0.3 });
  }

  /** They climb over the wall wherever nobody is in the way. */
  private arrive(dt: number): void {
    const { world, roof } = this, p = world.player;
    if (!this.coming.length || p.dead) return;
    for (const o of this.coming) o.after -= dt;
    const due = this.coming.find((o) => o.after <= 0);
    if (!due) return;
    const free = roof.climbs.filter((s) => Math.hypot(s.x - p.x, s.z - p.z) > 4 && Math.hypot(s.x - this.x, s.z - this.z) > 3 && !world.zombies.some((z) => z !== this.zombie && Math.hypot(z.x - s.x, z.z - s.z) < 1.1) && !world.colliders.some((c) => distanceTo(c, s.x, s.z) < 0.5));
    if (!free.length) return;
    // Those nearest the player come first, but not all of them in one place.
    const spot = free.sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[Math.floor(world.rng() * Math.min(5, free.length))];
    this.coming.splice(this.coming.indexOf(due), 1);
    const z = world.addZombie(due.kind, spot.x, spot.z, 'climb');
    z.heading = spot.heading; z.climb = 0;
    this.called.add(z.id);
    world.events.push({ type: 'swarmClimbs', id: z.id, x: spot.x, z: spot.z });
  }

  // ---- his body

  private place(): void { const { zombie: z } = this; z.x = this.x; z.z = this.z; z.heading = this.heading; }

  /** Nobody stands inside him. */
  private touch(radius = this.rolling ? ATTENDANT.ball : ATTENDANT.radius): void {
    const { world } = this, p = world.player;
    for (const o of [p, ...world.zombies]) {
      if (o === this.zombie || (o === p ? p.roll || p.dead : (o as Zombie).state === 'climb')) continue;
      const dx = o.x - this.x, dz = o.z - this.z, d = Math.hypot(dx, dz) || 0.01, least = radius + PLAYER.radius;
      if (d < least) { o.x = this.x + (dx / d) * least; o.z = this.z + (dz / d) * least; world.unstick(o); }
    }
    // A wreck in his way is trodden down. Those along the wall are left alone, or he would have none to throw.
    for (const c of world.roofCars) if (c.used && c.state === 'parked' && c !== this.car && c !== this.wants && distanceTo(c.shape, this.x, this.z) < radius * 0.55) this.flatten(c);
  }

  /** Whether something of his would hurt the player within some seconds if they stayed where they are. */
  threatens(within: number): boolean {
    const p = this.world.player, own = within * this.world.headPace(this.zombie) * this.rage, d = this.away;
    if (!this.alive || this.phase !== 'fight') return false;
    const { throw: toss, leap } = ATTENDANT_ATTACKS;
    if (this.world.roofCars.some((c) => (c.state === 'flying' && c.flight - c.age < within && Math.hypot(p.x - c.to.x, p.z - c.to.z) < toss.radius + PLAYER.radius)
      || (c.state === 'sliding' && !c.spent && c.speed > 1.5 && Math.hypot(p.x - c.x, p.z - c.z) < 2.2 + PLAYER.radius))) return true;
    if (this.airborne) return ATTENDANT_ACTS.leap.hit - this.actTime < within * this.rage && Math.hypot(p.x - this.aim.x, p.z - this.aim.z) < leap.radius + PLAYER.radius;
    if (own <= 0 || this.spent) return false;
    if (this.act === 'swipe' || this.act === 'slam') return (this.actPhase === 'hit' || (this.actPhase === 'windup' && ATTENDANT_ACTS[this.act].windup - this.actTime < own)) && this.sweeps(this.act, p.x, p.z);
    return this.rolling && d < ATTENDANT.ball + PLAYER.radius + 0.2 + this.speed * within && Math.abs(angleDelta(this.heading, this.toPlayer)) < 0.5;
  }

  // ---- his end

  /** Called by the world when he has no health left. */
  fall(xp: number): void {
    if (!this.alive) return;
    this.drop();
    this.phase = 'dying'; this.deadFor = 0; this.speed = this.y = 0;
    this.act = 'move'; this.next('windup');
    this.coming = []; this.wants = null;
    this.world.events.push({ type: 'attendantDied', x: this.x, z: this.z, xp });
  }

  private die(dt: number): void {
    const { falls, tears, still, opens, radius } = ATTENDANT_DEATH, { world, x, z } = this, was = this.deadFor, now = (this.deadFor += dt), at = (t: number) => was < t && now >= t;
    // He turns with his last roar, toward the player but never his back to the picture, or nobody would see what comes out of him.
    if (was < falls - 0.4) this.heading = turnToward(this.heading, clamp(angleDelta(0, this.toPlayer), -SHOWN.dies, SHOWN.dies), 2.6 * dt);
    if (was < falls) this.touch();
    // Whoever he called dies the moment he does.
    if (was === 0) world.dropAll(x, z);
    if (at(falls)) {
      world.events.push({ type: 'attendantFell', x, z });
      const body: CircleCollider = { kind: 'circle', x, z, r: radius, low: false, surface: 'flesh' };
      world.colliders.push(body);
      this.touch(radius);
    }
    if (at(tears)) world.events.push({ type: 'attendantTears', x, z });
    if (now >= still) this.phase = 'dead';
    if (at(opens)) world.openRoof();
  }
}

/** The cars parked on the roof, before any was thrown. */
export function parkRoof(world: World, roof: Roof): RoofCar[] {
  return roof.cars.map(({ look, x, z, turn }) => {
    const size = CAR_LOOKS.find((l) => l.id === look)!, heading = rad(turn), at = { x, z };
    const shape: BoxCollider = { kind: 'box', x, z, hx: size.length / 2, hz: size.width / 2, cos: Math.cos(heading), sin: Math.sin(heading), low: false, surface: 'car' };
    return { id: world.newId(), look, x, z, y: 0, heading, long: size.length, wide: size.width, tall: size.height, state: 'parked', shape, used: false, age: 0, flight: 1, turn: 0, from: at, to: at, speed: 0, spent: false };
  });
}
