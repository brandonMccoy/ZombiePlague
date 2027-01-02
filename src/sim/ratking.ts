import { PLAYER } from '../data/player';
import { DEN, floodAt, smooth } from '../data/ratden';
import { FLOOD, LOOSE, RATKING, RAT_ACTS, RAT_ATTACKS, RAT_DEATH, RAT_SCENE, type Den, type RatAct, type RatForm, type RatPhase } from '../data/ratking';
import { whirl } from '../data/ratwhirl';
import { angleDelta, clamp, headingOf, lerp, turnToward } from './math';
import type { LevelBoss } from './levelboss';
import type { World, Zombie } from './world';

export type Spot = { x: number; z: number };
type Doing = Exclude<RatAct, 'move' | 'drag' | 'dive'>;
type Clock = 'roll' | 'pipe' | 'drop' | 'toss' | 'grab' | 'stream' | 'smash' | 'reach' | 'breach';

/** A rat on its way through the air. It bursts where it lands. */
export interface FlyingRat { id: number; x: number; y: number; z: number; from: Spot & { y: number }; to: Spot; age: number; flight: number }

/** All of it, or one of the three it splits into. */
export interface RatBody {
  readonly form: RatForm;
  readonly zombie: Zombie;
  x: number; z: number; heading: number;
  speed: number;
  act: RatAct; phase: RatPhase; time: number;
  /** Seconds this part of the act takes. */
  lasts: number;
  from: Spot; to: Spot;
  /** Which way a blow goes. */
  way: number;
  /** The player has been struck by this blow, or has rolled through it. */
  struck: boolean; dodged: boolean;
  /** Pipes it goes into and comes out of. */
  pipe: number; out: number;
  /** Spots its tails beat down on, and how many have. */
  slams: Spot[]; slam: number;
  /** The slab it goes for. */
  slab: number;
  /** The tail it grabs with: how far out its tip is, and where. */
  tail: (Spot & { long: number; held: boolean }) | null;
  pause: number;
  /** Which side of the player it keeps to, in radians. */
  side: number;
  wants: Doing | null;
  since: number;
}

const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);
const ahead = (o: Spot, way: number, metres: number): Spot => ({ x: o.x + Math.sin(way) * metres, z: o.z + Math.cos(way) * metres });
const toward = (a: Spot, b: Spot) => headingOf(b.x - a.x, b.z - a.z);
/** Metres from a spot to the line between two others. */
export function offLine(p: Spot, a: Spot, b: Spot): number {
  const dx = b.x - a.x, dz = b.z - a.z, t = clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
  return Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t);
}
/** In deep water it swims along one of two rings, outside the slabs and inside them, and changes over through the gaps. */
const OUTER = 12.1, INNER = 4.4, GAPS = 60, FIRST_GAP = 30;
/** Seconds the three take to grow together, and metres from the middle at which they do. */
const JOINS = 1.5, HUDDLE = 1.3;
/** Metres between the wall and its skin at which it counts as having hit the wall. */
const TOUCH = 0.1;

/** The boss of the sewers. */
export class RatKing implements LevelBoss {
  phase: 'enter' | 'fight' | 'dying' | 'dead' = 'enter';
  /** Seconds since the opening began. */
  time = 0;
  /** 0 on the wet floor, 1 as three, 2 in deep water. */
  anger = 0;
  /** What it is up to between two parts of the fight. */
  change: 'tear' | 'split' | 'gather' | 'join' | null = null;
  /** Seconds since its health was gone, and since it lay in the middle. -1 before that. */
  deadFor = -1; winds = -1;
  bodies: RatBody[] = [];
  flying: FlyingRat[] = [];
  /** The way the whirlpool takes it, once it is beaten. */
  whirl: ReturnType<typeof whirl> | null = null;
  /** Slabs in pieces, in the order of DEN.slabs. */
  readonly smashed: boolean[] = DEN.slabs.map(() => false);
  /** Metres of water, and where it is going. */
  water: number = DEN.water.wet;
  private rises = 0; private floodFrom: number = DEN.water.wet; private floodTo: number = DEN.water.wet;
  health: number = RATKING.health;
  /** Its health stops here until the next part of the fight has begun. */
  private floor = RATKING.health * RATKING.splits;
  /** 0 to 1 as the three become one again. */
  joins = 0;
  /** The ladder is on its way down, 0 to 1. */
  ladder = 0;
  private readonly waits: Record<Clock, number>;
  /** Damage since a rat last fell off. */
  private loosened = 0;
  private rubble = 0;

  constructor(private readonly world: World, readonly den: Den) {
    const { roll, pipe, drop, toss, grab } = RAT_ATTACKS;
    this.waits = { roll: roll.first, pipe: pipe.first, drop: drop.first, toss: toss.first, grab: grab.first, stream: 0, smash: 0, reach: 0, breach: 0 };
    this.bodies = [this.body('whole', den.x, den.z, 0)];
    this.main.zombie.under = true;
  }

  private body(form: RatForm, x: number, z: number, side: number): RatBody {
    const zombie = this.world.addZombie(form === 'whole' ? 'ratking' : 'ratmass', x, z, 'chase');
    zombie.health = this.health; zombie.fullHealth = RATKING.health; zombie.heading = 0;
    return {
      form, zombie, x, z, heading: 0, speed: 0, act: 'move', phase: 'windup', time: 0, lasts: 0, from: { x, z }, to: { x, z }, way: 0, struck: false, dodged: false, pipe: 0, out: 0, slams: [], slam: 0, slab: 0, tail: null,
      pause: 0.5 + side * 0.4, side: (side * Math.PI * 2) / 3, wants: null, since: 0,
    };
  }

  get main(): RatBody { return this.bodies[0]; }
  get x(): number { return this.main.x; }
  get z(): number { return this.main.z; }
  get alive(): boolean { return this.deadFor < 0; }
  /** Health left, 1 to 0. */
  get share(): number { return clamp(this.health / RATKING.health, 0, 1); }
  /** Health of the whole fight. */
  get whole(): number { return this.main.zombie.fullHealth; }
  /** Seconds into the opening, or -1. */
  get scene(): number { return this.phase === 'enter' ? this.time : -1; }
  /** The player can only watch. */
  get holds(): boolean { return this.phase === 'enter' && this.time < RAT_SCENE.whole; }
  /** Out of sight, and about to strike. */
  get hidden(): boolean { return this.alive && this.bodies.some((b) => ((b.act === 'pipe' || b.act === 'drop') && b.phase === 'hit') || (b.act === 'dive' && b.wants === 'smash')); }
  get warning(): boolean { return this.phase === 'fight' && this.bodies.some((b) => b.phase === 'windup' && b.act !== 'move' && b.act !== 'drag'); }
  /** Whoever has the player on its tail. */
  get holder(): RatBody | null { return this.bodies.find((b) => b.tail?.held) ?? null; }
  /** The way out hangs there. */
  get open(): boolean { return this.ladder >= 1; }
  /** 0 to 1 through the part of what it does. */
  static t(b: RatBody): number { return b.lasts > 0 ? clamp(b.time / b.lasts, 0, 1) : 0; }

  // ---- places

  private at(p: Spot): Spot { return { x: this.den.x + p.x, z: this.den.z + p.z }; }
  /** Metres from the middle of the chamber. */
  private out(p: Spot): number { return apart(this.den, p); }
  private pipe(i: number): Spot { return this.at(DEN.pipes[i]); }
  private slab(i: number): Spot { return this.at(DEN.slabs[i]); }
  /** The nearest spot this far or less from the middle. */
  private inside(p: Spot, most: number): Spot { const d = this.out(p); return d <= most ? { x: p.x, z: p.z } : { x: this.den.x + ((p.x - this.den.x) / d) * most, z: this.den.z + ((p.z - this.den.z) / d) * most }; }
  private room(b: RatBody): number { return DEN.radius - RATKING.radius[b.form]; }
  /** Metres from a spot to the wall, straight that way. */
  private wall(p: Spot, way: number): number {
    const x = p.x - this.den.x, z = p.z - this.den.z, dx = Math.sin(way), dz = Math.cos(way), b = x * dx + z * dz;
    return -b + Math.sqrt(Math.max(0, b * b - (x * x + z * z) + DEN.radius ** 2));
  }
  private round(degrees: number, r: number): Spot { const a = (degrees * Math.PI) / 180; return { x: this.den.x + Math.cos(a) * r, z: this.den.z - Math.sin(a) * r }; }
  private angle(p: Spot): number { return (Math.atan2(-(p.z - this.den.z), p.x - this.den.x) * 180) / Math.PI; }

  // ---- each step

  update(dt: number): void {
    this.time += dt;
    this.fly(dt);
    this.flood(dt);
    if (!this.alive) { this.die(dt); this.place(); return; }
    if (this.phase === 'enter') { this.enter(dt); this.place(); this.touch(); return; }
    const p = this.world.player;
    if (p.dead) this.letGo();
    if (this.change) this.turn(dt);
    else {
      const pace = Math.max(...this.bodies.map((b) => this.world.headPace(b.zombie)));
      for (const id of Object.keys(this.waits) as Clock[]) this.waits[id] -= dt * pace;
      if (this.health <= this.floor && this.anger < 2 && this.bodies.every((b) => this.interrupts(b))) this.shift();
      else for (const b of this.bodies) this.act(b, dt * this.world.headPace(b.zombie));
    }
    this.place();
    this.hold(dt);
    this.touch();
  }

  private act(b: RatBody, dt: number): void {
    if (dt <= 0) { b.speed = 0; return; }
    if (this.world.player.dead) { if (b.act === 'move' || b.act === 'dive') { this.walk(b, dt, 0); return; } }
    if (b.act === 'move' || b.act === 'dive') { b.pause -= dt; if (this.anger === 2) this.prowlDeep(b, dt); else this.prowl(b, dt); }
    else if (b.act !== 'drag') { b.time += dt; this.perform(b, b.act, dt); }
  }

  // ---- the opening

  private enter(dt: number): void {
    const was = this.time - dt, { x, z } = this.den;
    for (const beat of ['first', 'few', 'flood', 'pile', 'knot', 'rears', 'scream', 'whole'] as const) if (was < RAT_SCENE[beat] && this.time >= RAT_SCENE[beat]) this.world.events.push({ type: 'ratScene', beat, x, z });
    if (was < RAT_SCENE.scream && this.time >= RAT_SCENE.scream) this.world.events.push({ type: 'ratRoar', why: 'enter', x, z });
    this.main.heading = -Math.PI / 4;
    if (this.time < RAT_SCENE.ends) return;
    this.phase = 'fight';
    this.main.zombie.under = false;
  }

  /** On to where the fight starts. */
  skip(): void { if (this.holds) this.time = RAT_SCENE.whole - 1e-6; }

  // ---- from one part of the fight to the next

  /** Whether it can break off what it does for something bigger. */
  private interrupts(b: RatBody): boolean {
    if (b.zombie.under && b.act !== 'dive') return false;
    return !(b.phase === 'hit' && ['stream', 'breach', 'roll'].includes(b.act)) && !(b.act === 'pipe' && b.phase !== 'windup');
  }

  private shift(): void {
    this.letGo();
    this.flying = [];
    this.change = this.anger === 0 ? 'tear' : 'gather';
    for (const b of this.bodies) { b.act = 'drag'; b.phase = 'windup'; b.time = 0; b.tail = null; b.zombie.under = false; }
  }

  private turn(dt: number): void {
    const { world, den } = this, b = this.main, own = dt * Math.max(0.35, world.headPace(b.zombie));
    if (this.change === 'tear') {
      if (b.act === 'drag') {
        b.time += dt;
        if (this.goTo(b, own, den, 7.5) > 0.4 && b.time < 3) return;
        b.x = den.x; b.z = den.z; this.begin(b, 'tear', 0);
        return;
      }
      b.time += own;
      if (b.time < b.lasts) return;
      if (b.phase === 'windup') {
        this.next(b, 'hit');
        this.anger = 1;
        world.events.push({ type: 'ratTears', x: den.x, z: den.z });
        world.mendUnits();
        this.pour(DEN.water.knee, FLOOD.rises);
        // Nobody stands on a grate that is being torn out.
        world.bossStrike(b.zombie, apart(b, world.player) < 3.4 ? 12 : 0, apart(b, world.player) < 3.4 ? 13 : 0, b);
      } else if (b.phase === 'hit') this.next(b, 'recover');
      else { this.change = 'split'; this.begin(b, 'split', 0); this.next(b, 'hit'); world.events.push({ type: 'ratRoar', why: 'split', x: b.x, z: b.z }); }
      return;
    }
    if (this.change === 'split') {
      b.time += own;
      if (b.time < b.lasts) return;
      this.replace([0, 1, 2].map((i) => { const a = (i * Math.PI * 2) / 3 + b.heading, o = ahead(den, a, 2.4), m = this.body('mass', o.x, o.z, i); m.heading = a; return m; }));
      const { stream, toss, grab } = RAT_ATTACKS;
      Object.assign(this.waits, { stream: stream.first, toss: toss.first, grab: grab.first, roll: 2 });
      this.floor = RATKING.health * RATKING.knots;
      this.change = null;
      return;
    }
    if (this.change === 'gather') {
      let far = 0;
      for (const [i, m] of this.bodies.entries()) { m.time += dt; far = Math.max(far, this.goTo(m, dt * Math.max(0.35, world.headPace(m.zombie)), ahead(den, (i * Math.PI * 2) / 3, HUDDLE), 8)); }
      if (far > 0.5 && b.time < 3) return;
      this.change = 'join'; this.joins = 0; this.anger = 2;
      for (const m of this.bodies) m.speed = 0;
      world.events.push({ type: 'ratJoins', x: den.x, z: den.z });
      world.drown();
      this.pour(DEN.water.waist, FLOOD.rises);
      return;
    }
    this.joins = Math.min(1, this.joins + own / JOINS);
    if (this.joins < 1) return;
    const { smash, reach, breach, toss, grab } = RAT_ATTACKS, whole = this.body('whole', den.x, den.z, 0);
    this.replace([whole]);
    whole.pause = 0.6;
    world.events.push({ type: 'ratRoar', why: 'knot', x: den.x, z: den.z });
    Object.assign(this.waits, { smash: smash.first, reach: reach.first, breach: breach.first, toss: toss.first + 4, grab: grab.first });
    this.floor = 0;
    this.change = null;
    this.dive(whole);
  }

  private replace(bodies: RatBody[]): void {
    const old = new Set(this.bodies.map((b) => b.zombie));
    this.world.zombies = this.world.zombies.filter((z) => !old.has(z));
    this.bodies = bodies;
  }

  private pour(to: number, seconds: number): void {
    this.floodFrom = this.water; this.floodTo = to; this.rises = seconds;
    this.world.events.push({ type: to > this.water ? 'floodRises' : 'floodFalls', to, x: this.den.x, z: this.den.z });
  }
  /** Height of the water `d` metres from the hole. It rises there first, and runs out from there. A whirlpool is not in it. */
  level(d: number): number { const { floodFrom: from, floodTo: to } = this; return to > from ? floodAt(from, to, this.risen, d) : this.water; }
  /** 0 to 1, how much of a flood has come. */
  get risen(): number { const { floodFrom: from, floodTo: to } = this; return to > from ? clamp((this.water - from) / (to - from), 0, 1) : 1; }
  get flooding(): { from: number; to: number; k: number } | null { return this.floodTo > this.floodFrom && this.risen < 1 ? { from: this.floodFrom, to: this.floodTo, k: this.risen } : null; }
  /** 0 to 1, how strong the whirlpool is that takes it. */
  get spin(): number { const w = this.winds, { grown, drained } = RAT_DEATH; return w < 0 ? 0 : smooth(0, grown, w) * (1 - smooth(drained - 0.8, drained, w)); }
  private flood(dt: number): void {
    const step = (Math.abs(this.floodTo - this.floodFrom) / Math.max(0.1, this.rises)) * dt;
    this.water += clamp(this.floodTo - this.water, -step, step);
  }

  // ---- choosing what to do

  private get busy(): number { return this.bodies.filter((b) => b.act !== 'move').length; }
  private rest(b: RatBody): void {
    const { dry, three, deep } = RATKING.pause;
    b.act = 'move'; b.phase = 'windup'; b.time = 0; b.wants = null; b.since = 0; b.tail = null;
    const [least, most] = [dry, three, deep][this.anger];
    b.pause = lerp(least, most, this.world.rng());
    if (this.anger === 2) this.dive(b);
  }
  private wait(id: Clock): void { const [a, b] = RAT_ATTACKS[id].wait; this.waits[id] = lerp(a, b, this.world.rng()); }

  /** On the floor, and through shallow water. */
  private prowl(b: RatBody, dt: number): void {
    const { player: p } = this.world, { whip, bite, grab } = RAT_ATTACKS, d = apart(b, p), way = toward(b, p), top = RATKING.speed[b.form], whole = b.form === 'whole';
    // On its way into a pipe, or to the wall it climbs.
    if (b.wants === 'pipe' || b.wants === 'drop') {
      b.since += dt;
      if (this.goTo(b, dt, b.to, top * 2) > 0.5 && b.since < 6) return;
      const { wants } = b;
      this.begin(b, wants, toward(this.den, b));
      return;
    }
    // Two of the three may strike at once, and nobody while one of them has the player on its tail.
    const free = whole || (this.busy < 2 && !this.bodies.some((o) => o.act === 'grab'));
    if (b.pause <= 0 && free) {
      if (whole && this.waits.pipe <= 0) { this.wait('pipe'); b.pipe = this.nearestPipe(b); b.to = this.inside(this.pipe(b.pipe), this.room(b)); b.wants = 'pipe'; b.since = 0; return; }
      if (whole && this.waits.drop <= 0) { this.wait('drop'); b.to = this.climbs(b); b.wants = 'drop'; b.since = 0; return; }
      if (d < whip.near[b.form]) { this.begin(b, whole || this.world.rng() < 0.5 ? 'whip' : 'bite', way); return; }
      if (this.waits.grab <= 0 && d >= grab.from && this.busy === 0) { this.wait('grab'); this.begin(b, 'grab', way); return; }
      if (!whole && this.waits.stream <= 0 && d > 4.5) { this.wait('stream'); this.begin(b, 'stream', way); return; }
      if (this.waits.toss <= 0 && d > 4) { this.wait('toss'); this.begin(b, 'toss', way); return; }
      if (this.waits.roll <= 0 && d > 4) { this.wait('roll'); if (whole) this.waits.roll *= 0.7; this.begin(b, 'roll', way); return; }
      if (!whole && d < bite.lunge + bite.reach.mass) { this.begin(b, 'bite', way); return; }
    }
    // It hangs back for a grab once in a while. The three close in from different sides.
    const far = this.waits.grab < 1.5 && d > 7 ? grab.from + 0.8 : whole ? 3.8 : 3.4;
    const from = whole ? toward(p, b) : this.time * 0.25 + b.side;
    const to = this.inside(ahead(p, from, far), this.room(b) - 0.2), left = this.goTo(b, dt, to, d > 9 ? top * 1.5 : top);
    if (left < 1.2) b.heading = turnToward(b.heading, way, RATKING.turn * dt);
    this.shoulder(b);
  }

  /** The three do not run through each other. */
  private shoulder(b: RatBody): void {
    for (const o of this.bodies) {
      const d = apart(b, o), least = RATKING.radius.mass * 2.1;
      if (o === b || d >= least || d < 1e-3) continue;
      const k = ((least - d) / d) * 0.2;
      b.x += (b.x - o.x) * k; b.z += (b.z - o.z) * k;
    }
    Object.assign(b, this.inside(b, this.room(b)));
  }

  /** The nearest spot at the high wall. The one on the camera's side is only a metre high. */
  private climbs(b: RatBody): Spot {
    const x = b.x - this.den.x, z = b.z - this.den.z;
    return this.inside(this.at(z < -4 ? { x: x * 99, z: z * 99 } : { x: x < 0 ? -99 : 99, z: -60 }), this.room(b));
  }
  private nearestPipe(to: Spot): number { return DEN.pipes.reduce((best, _, i) => (apart(this.pipe(i), to) < apart(this.pipe(best), to) ? i : best), 0); }

  // ---- in deep water

  private dive(b: RatBody): void {
    if (b.act !== 'dive') this.world.events.push({ type: 'ratSplashes', x: b.x, z: b.z, force: 0.6 });
    b.act = 'dive'; b.phase = 'windup'; b.time = 0; b.zombie.under = true;
  }
  private surface(b: RatBody): void { b.zombie.under = false; this.world.events.push({ type: 'ratSplashes', x: b.x, z: b.z, force: 1 }); }

  /** Slabs that still stand. */
  get standing(): number[] { return this.smashed.flatMap((gone, i) => (gone ? [] : [i])); }

  private prowlDeep(b: RatBody, dt: number): void {
    const { player: p } = this.world, { bite, grab } = RAT_ATTACKS, wading = this.world.depthAt(p.x, p.z) > 0.4, d = apart(b, p), { swim } = RATKING.speed;
    b.since += dt;
    if (b.wants === null && b.pause <= 0) {
      if (wading && !p.roll) b.wants = 'bite';
      else if (this.waits.smash <= 0) b.wants = 'smash';
      else if (this.waits.breach <= 0) b.wants = 'breach';
      else if (this.waits.reach <= 0) b.wants = 'reach';
      else if (this.waits.grab <= 0) b.wants = 'grab';
      else if (this.waits.toss <= 0) b.wants = 'toss';
      b.since = 0; b.lasts = 0;
      if (b.wants) b.slab = this.target(p);
    }
    const { wants } = b, slab = this.slab(b.slab), turn = this.angle(slab);
    if (!wants) { this.swim(b, dt, this.round(this.angle(p) + 100 * (b.side ? -1 : 1) + this.time * 20, OUTER), swim * 0.6); return; }
    if (wants === 'bite') {
      // Back up on a slab they are out of its reach.
      if (!wading) { b.wants = null; b.pause = 0.2; return; }
      const near = bite.lunge + bite.reach.whole - 1;
      if (d > near && b.since < 3) { this.swim(b, dt, this.near(p), swim * 0.8, p); return; }
      this.surface(b); this.begin(b, 'bite', toward(b, p));
      return;
    }
    if (wants === 'smash') {
      // From the middle, where everybody sees it start, straight at the slab. `lasts` marks that it is on its way.
      if (!b.lasts) { if (this.swim(b, dt, ahead(this.den, toward(slab, this.den), 2.2), swim) < 0.6 || b.since > 4) { b.lasts = 1; b.from = { x: b.x, z: b.z }; } return; }
      const beside = this.round(turn, 5);
      b.heading = turnToward(b.heading, toward(b, slab), 12 * dt);
      const left = apart(b, beside), step = Math.min(left, 6.5 * dt);
      if (left > 0.1) { b.speed = step / dt; b.x += ((beside.x - b.x) / left) * step; b.z += ((beside.z - b.z) / left) * step; return; }
      this.wait('smash'); this.surface(b); b.to = slab; this.begin(b, 'smash', toward(b, slab));
      return;
    }
    if (wants === 'breach') {
      const inner = b.lasts ? b.lasts < 0 : this.out(b) < 8;
      if (!b.lasts) b.lasts = inner ? -1 : 1;
      const start = this.round(turn, inner ? INNER : OUTER);
      if (this.swim(b, dt, start, swim) > 0.5 && b.since < 5) return;
      this.wait('breach');
      b.from = { x: b.x, z: b.z }; b.to = this.round(turn, inner ? OUTER : INNER);
      this.begin(b, 'breach', toward(b, b.to));
      return;
    }
    if (wants === 'reach') {
      const inner = b.lasts ? b.lasts < 0 : this.out(b) < 8;
      if (!b.lasts) b.lasts = inner ? -1 : 1;
      if (this.swim(b, dt, this.round(turn, inner ? INNER : OUTER), swim) > 0.5 && b.since < 5) return;
      this.wait('reach'); this.surface(b); this.begin(b, 'reach', toward(b, slab));
      return;
    }
    // Across the chamber from the player.
    const across = this.round(this.angle(p) + 180, wants === 'grab' ? OUTER : INNER);
    if (this.swim(b, dt, across, swim) > 0.6 && b.since < 5) return;
    if (wants === 'grab' && d < grab.from) { this.waits.grab = 3; b.wants = null; return; }
    this.wait(wants as Clock); this.surface(b); this.begin(b, wants, toward(b, p));
  }

  /** The slab the player is on, or the nearest that still stands. */
  private target(p: Spot): number { return this.standing.reduce((best, i) => (apart(this.slab(i), p) < apart(this.slab(best), p) ? i : best), this.standing[0]); }
  /** The spot in the water nearest to somebody who wades. */
  private near(p: Spot): Spot { const r = this.out(p), way = this.angle(p); return this.round(way, r < 8.5 ? Math.min(r, INNER) : Math.max(r, OUTER)); }

  /** Swims to a spot, round the slabs. Returns the metres left. `prey` lets it cut straight across once nothing is in between. */
  private swim(b: RatBody, dt: number, to: Spot, top: number, prey?: Spot): number {
    const r = this.out(b), end = this.out(to), inner = r < 8.5, here = this.angle(b), there = this.angle(to), left = apart(b, to);
    const turn = (a: number, c: number) => ((c - a + 540) % 360) - 180;
    let step = to;
    if (prey && this.clear(b, prey)) step = prey;
    else if (inner !== end < 8.5) {
      const mid = here + turn(here, there) * 0.5, gap = Math.round((mid - FIRST_GAP) / GAPS) * GAPS + FIRST_GAP, off = turn(here, gap);
      step = Math.abs(off) > 5 ? this.round(here + clamp(off, -22, 22), inner ? INNER : OUTER) : this.round(gap, inner ? OUTER : INNER);
    } else if (!inner && Math.abs(turn(here, there)) > 22) step = this.round(here + clamp(turn(here, there), -22, 22), OUTER);
    b.heading = turnToward(b.heading, toward(b, step), RATKING.turn * 1.8 * dt);
    b.speed += clamp((left < 0.4 ? 0 : top) - b.speed, -40 * dt, 22 * dt);
    const metres = Math.min(b.speed * dt, apart(b, step)), way = toward(b, step);
    Object.assign(b, this.inside(ahead(b, way, metres), this.room(b)));
    return left;
  }
  /** No slab stands between two spots. */
  private clear(a: Spot, c: Spot): boolean { return this.standing.every((i) => offLine(this.slab(i), a, c) > 3.1); }

  // ---- what it does

  private begin(b: RatBody, act: Doing, way: number): void {
    b.act = act; b.wants = null; b.way = way; b.struck = b.dodged = false; b.slams = []; b.slam = 0; b.tail = null;
    if (act !== 'breach' && act !== 'smash') b.from = { x: b.x, z: b.z };
    this.next(b, 'windup');
    if (act === 'pipe') { b.from = this.pipe(b.pipe); const p = this.world.player, others = DEN.pipes.map((_, i) => i).filter((i) => i !== b.pipe).sort((i, j) => apart(this.pipe(i), p) - apart(this.pipe(j), p)); b.out = others[Math.floor(this.world.rng() * others.length)]; }
    if (act === 'stream') { b.to = ahead(b, way, this.wall(b, way) - RATKING.radius.mass - 0.3); b.heading = way; }
    this.world.events.push({ type: 'ratWindup', act, form: b.form, x: b.x, z: b.z });
  }
  private next(b: RatBody, phase: RatPhase, lasts = RAT_ACTS[b.act as Doing][phase]): void { b.phase = phase; b.time = 0; b.lasts = lasts; }
  private hits(b: RatBody): void { this.world.events.push({ type: 'ratHit', act: b.act, form: b.form, x: b.x, z: b.z }); }

  private strike(b: RatBody, damage: number, knock: number, from: Spot = b): void {
    if (b.struck) return;
    const got = this.world.bossStrike(b.zombie, damage, knock, from);
    if (got === 'hit') b.struck = true;
    // One roll through a blow counts once.
    if (got === 'missed' || got === 'none') b.dodged ||= got === 'missed';
  }

  private perform(b: RatBody, act: Doing, dt: number): void {
    const { world } = this, p = world.player, { phase } = b, over = b.lasts > 0 && b.time >= b.lasts, face = (rate = RATKING.turn) => { b.heading = turnToward(b.heading, b.way, rate * 1.6 * dt); };
    const track = (rate: number, until: number) => { if (phase === 'windup' && RatKing.t(b) < until && !p.dead) b.way = turnToward(b.way, toward(b, p), rate * dt); };
    if (act !== 'roll' && act !== 'bite') b.speed = 0;
    switch (act) {
      case 'whip': {
        const { damage, reach, knock } = RAT_ATTACKS.whip;
        track(4, 0.5); face();
        if (phase === 'hit' && !p.dead) {
          // The tails come round to where the player is.
          const round = ((toward(b, p) - b.way) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2), at = RatKing.t(b) * Math.PI * 2;
          if (!b.dodged && !b.struck && apart(b, p) < reach[b.form] + PLAYER.radius && at >= round && at - round < 1.6) this.strike(b, damage, knock);
        }
        break;
      }
      case 'bite': {
        const { damage, reach, arc, lunge, knock } = RAT_ATTACKS.bite;
        track(5, 0.75); face(RATKING.turn * 1.5);
        if (phase === 'hit') {
          b.speed = lunge / RAT_ACTS.bite.hit;
          Object.assign(b, this.inside(ahead(b, b.way, Math.min(b.speed * dt, Math.max(0, apart(b, p) - RATKING.radius[b.form] - PLAYER.radius))), this.room(b)));
          if (apart(b, p) < reach[b.form] + PLAYER.radius && Math.abs(angleDelta(b.way, toward(b, p))) < (arc * Math.PI) / 180) this.strike(b, damage, knock);
        } else b.speed = 0;
        break;
      }
      case 'roll': this.roll(b, dt, over); if (b.act !== 'roll' || phase === 'hit') return; track(4.5, 0.75); face(); break;
      case 'stunned': break;
      case 'pipe': if (this.pipeRun(b, over, dt)) return; break;
      case 'drop': if (this.fallOn(b, over, dt)) return; break;
      case 'toss':
        track(5, 1); face();
        if (phase === 'windup' && over) this.hurl(b);
        break;
      case 'grab': if (this.reel(b, dt, over)) return; track(3.5, 0.8); face(); break;
      case 'stream': if (phase === 'hit') this.pass(b); if (over && phase === 'hit') { b.x = b.to.x; b.z = b.to.z; } break;
      case 'smash':
        face();
        if (phase === 'hit') { const k = RatKing.t(b), last = this.standing.length === 1 ? 0.35 : 1; b.x = lerp(b.from.x, b.to.x, k * last); b.z = lerp(b.from.z, b.to.z, k * last); }
        else if (phase === 'windup') b.from = { x: b.x, z: b.z };
        if (over && phase === 'hit') { this.land(b); return; }
        break;
      case 'reach': this.beat(b); face(); break;
      case 'breach': if (this.breach(b, over)) return; break;
    }
    if (!over) return;
    if (phase === 'windup') { this.next(b, 'hit', act === 'reach' ? RAT_ATTACKS.reach.warns + RAT_ATTACKS.reach.many * RAT_ATTACKS.reach.apart : RAT_ACTS[act].hit); this.hits(b); }
    else if (phase === 'hit') this.next(b, 'recover');
    else this.rest(b);
  }

  private stun(b: RatBody, seconds: number): void {
    b.act = 'stunned'; b.speed = 0; this.next(b, 'windup'); this.next(b, 'hit', seconds);
    this.world.events.push({ type: 'ratStunned', x: b.x, z: b.z, seconds });
  }

  private roll(b: RatBody, dt: number, over: boolean): void {
    const { damage, speed, knock, turn } = RAT_ATTACKS.roll, { world } = this, p = world.player;
    if (b.phase === 'recover') { b.speed = 0; if (over) this.rest(b); return; }
    if (b.phase === 'windup') { b.speed = 0; if (over) { b.heading = b.way; } return; }
    b.lasts = 0;
    if (Math.abs(angleDelta(b.way, toward(b, p))) < 1) b.way = turnToward(b.way, toward(b, p), turn * dt);
    b.heading = b.way; b.speed = speed[b.form];
    const to = ahead(b, b.way, b.speed * dt);
    if (apart(to, p) < RATKING.radius[b.form] + PLAYER.radius + 0.1) this.strike(b, damage, knock);
    if (this.out(to) < this.room(b) - TOUCH) { b.x = to.x; b.z = to.z; return; }
    Object.assign(b, this.inside(to, this.room(b) - TOUCH));
    world.events.push({ type: 'ratWall', form: b.form, x: b.x, z: b.z });
    this.stun(b, RAT_ACTS.stunned.hit);
  }

  /** Into one pipe and out of another. */
  private pipeRun(b: RatBody, over: boolean, dt: number): boolean {
    const { damage, inside, drips, flight, far, radius, knock } = RAT_ATTACKS.pipe, { world } = this, p = world.player;
    if (b.phase === 'windup') {
      const k = RatKing.t(b), mouth = this.pipe(b.pipe);
      b.heading = turnToward(b.heading, b.way, 8 * dt);
      if (k > 0.35) { const into = (k - 0.35) / 0.65, near = this.inside(mouth, this.room(b)); b.x = lerp(near.x, mouth.x, into); b.z = lerp(near.z, mouth.z, into); }
      if (!over) return true;
      b.zombie.under = true;
      this.next(b, 'hit', inside);
      const at = this.pipe(b.out);
      b.x = at.x; b.z = at.z; b.to = at;
      return true;
    }
    if (b.phase === 'hit') {
      if (b.time >= inside - drips && b.time - dt < inside - drips) world.events.push({ type: 'ratDrips', x: b.x, z: b.z, seconds: drips });
      if (!over) return true;
      b.zombie.under = false;
      b.from = this.pipe(b.out); b.way = b.heading = toward(b.from, p);
      b.to = this.inside(ahead(b.from, b.way, clamp(apart(b.from, p), 4, far)), this.room(b) - 0.3);
      this.next(b, 'recover', flight + RAT_ACTS.pipe.recover);
      world.events.push({ type: 'ratBursts', x: b.x, z: b.z });
      return true;
    }
    const k = clamp(b.time / flight, 0, 1), was = b.time - dt;
    b.x = lerp(b.from.x, b.to.x, k); b.z = lerp(b.from.z, b.to.z, k);
    b.speed = k < 1 ? apart(b.from, b.to) / flight : 0;
    if (k < 1 && apart(b, p) < RATKING.radius.whole + PLAYER.radius + 0.2) this.strike(b, damage, knock);
    if (was < flight && b.time >= flight) {
      world.events.push({ type: 'ratLands', x: b.x, z: b.z, radius });
      if (apart(b, p) < radius + PLAYER.radius && !b.dodged) this.strike(b, damage, knock);
    }
    if (over) this.rest(b);
    return true;
  }

  /** Up the wall, over the ceiling, and down on whoever is under it. */
  private fallOn(b: RatBody, over: boolean, dt: number): boolean {
    const { damage, above, settles, crawls, radius, near, edge, knock } = RAT_ATTACKS.drop, { world } = this, p = world.player;
    if (b.phase === 'windup') { b.heading = turnToward(b.heading, b.way, 8 * dt); if (over) { b.zombie.under = true; this.next(b, 'hit', above); b.to = { x: b.x, z: b.z }; } return true; }
    if (b.phase === 'recover') { if (over) this.rest(b); return true; }
    if (b.time < above - settles) {
      const goal = this.inside({ x: p.x + p.vx * 0.25, z: p.z + p.vz * 0.25 }, this.room(b) - 0.2), d = apart(b, goal), step = Math.min(d, crawls * 1.4 * dt);
      if (d > 1e-3) { b.x += ((goal.x - b.x) / d) * step; b.z += ((goal.z - b.z) / d) * step; }
      b.to = { x: b.x, z: b.z };
      if ((this.rubble -= dt) <= 0) { this.rubble = 0.13; world.events.push({ type: 'ratRubble', x: b.x + (world.rng() - 0.5) * 1.6, z: b.z + (world.rng() - 0.5) * 1.6 }); }
    }
    if (!over) return true;
    b.zombie.under = false;
    const d = apart(b, p) - PLAYER.radius;
    this.hits(b);
    world.events.push({ type: 'ratLands', x: b.x, z: b.z, radius });
    if (d < radius) this.strike(b, d < near ? damage : damage * edge, knock);
    this.next(b, 'recover');
    return true;
  }

  // ---- rats that fly and burst

  private hurl(b: RatBody): void {
    const { many, leads, spread } = RAT_ATTACKS.toss, { player: p, rng } = this.world, n = [many.dry, many.three, many.deep][this.anger];
    for (let i = 0; i < n; i++) {
      const a = rng() * Math.PI * 2, r = i ? spread * (0.5 + rng() * 0.5) : 0;
      this.lob({ x: b.x, z: b.z, y: b.form === 'whole' ? 3 : 1.7 }, { x: p.x + p.vx * leads + Math.sin(a) * r, z: p.z + p.vz * leads + Math.cos(a) * r }, RAT_ATTACKS.toss.flight + i * 0.18);
    }
    this.world.events.push({ type: 'ratTossed', x: b.x, z: b.z });
  }
  private lob(from: Spot & { y: number }, to: Spot, flight: number): void { this.flying.push({ id: this.world.newId(), ...from, from, to: this.inside(to, DEN.radius - 0.5), age: 0, flight }); }

  private fly(dt: number): void {
    const { damage, radius, high } = RAT_ATTACKS.toss, { world } = this, p = world.player;
    for (const r of this.flying) {
      r.age += dt;
      const t = clamp(r.age / r.flight, 0, 1);
      r.x = lerp(r.from.x, r.to.x, t); r.z = lerp(r.from.z, r.to.z, t); r.y = r.from.y * (1 - t) + 4 * high * t * (1 - t);
      if (t < 1) continue;
      world.events.push({ type: 'ratSplat', x: r.x, z: r.z, radius });
      if (this.alive && apart(r, p) < radius + PLAYER.radius) world.bossStrike(this.main.zombie, damage, 5, r);
    }
    this.flying = this.flying.filter((r) => r.age < r.flight);
  }

  // ---- the tail

  /** Out to the player, and back with them. Returns whether that was all for this step. */
  private reel(b: RatBody, dt: number, over: boolean): boolean {
    const { long, speed, wide, damage, knock, pulls, bites } = RAT_ATTACKS.grab, { world } = this, p = world.player;
    if (b.phase === 'recover') { b.tail = null; return false; }
    if (b.phase === 'windup') { if (over) { this.next(b, 'hit', 0); b.heading = b.way; b.tail = { ...ahead(b, b.way, RATKING.radius[b.form]), long: RATKING.radius[b.form], held: false }; world.events.push({ type: 'ratTail', beat: 'out', x: b.x, z: b.z }); return true; } return false; }
    const tail = b.tail!;
    if (tail.held) {
      const d = apart(b, p), step = Math.min(pulls * dt, Math.max(0, d - bites));
      b.heading = b.way = toward(b, p);
      p.x += ((b.x - p.x) / d) * step; p.z += ((b.z - p.z) / d) * step;
      this.skirt(p, b, step);
      p.vx = p.vz = 0;
      tail.x = p.x; tail.z = p.z; tail.long = d;
      if (d - step > bites + 0.02 && !p.dead) return true;
      this.letGo();
      b.act = 'bite'; b.struck = b.dodged = false; this.next(b, 'hit');
      world.events.push({ type: 'ratTail', beat: 'bite', x: b.x, z: b.z });
      if (world.bossStrike(b.zombie, damage, knock, b) !== 'none') b.struck = true;
      return true;
    }
    const was = tail.long;
    tail.long += speed * dt;
    Object.assign(tail, ahead(b, b.way, tail.long));
    const passes = offLine(p, ahead(b, b.way, was), tail) < wide + PLAYER.radius;
    if (passes && !p.dead) {
      if (p.roll) { if (!b.dodged) { b.dodged = true; world.bossCards.dodged(); } }
      else if (p.invulnerable < 1) {
        tail.held = true;
        p.aiming = null;
        this.tailBody = world.addZombie('rattail', p.x, p.z, 'chase');
        world.events.push({ type: 'ratTail', beat: 'holds', x: p.x, z: p.z });
        return true;
      }
    }
    if (tail.long >= Math.min(long, this.wall(b, b.way))) this.next(b, 'recover');
    return true;
  }

  /** Whoever is dragged against the hole goes round its edge, the shorter way. */
  private skirt(p: Spot, b: Spot, step: number): void {
    const { hole } = this.world;
    if (!hole) return;
    const x = p.x - hole.x, z = p.z - hole.z, d = Math.hypot(x, z) || 1, edge = hole.r + PLAYER.radius;
    if (d >= edge) return;
    const side = x * (b.z - hole.z) - z * (b.x - hole.x) >= 0 ? 1 : -1, a = Math.atan2(z, x) + (side * step) / edge;
    p.x = hole.x + Math.cos(a) * edge; p.z = hole.z + Math.sin(a) * edge;
  }

  /** What can be shot of the tail that holds the player. */
  tailBody: Zombie | null = null;
  /** 0 to 1, how much of the tail is shot away. */
  get torn(): number { return this.tailBody ? 1 - clamp(this.tailBody.health / this.tailBody.fullHealth, 0, 1) : 0; }

  /** Keeps the part that can be shot right in front of the player. */
  private hold(_dt: number): void {
    const b = this.holder, { tailBody: t, world } = this;
    if (!b || !t) return;
    const p = world.player, way = toward(p, b), o = ahead(p, way, Math.min(1.5, apart(p, b) / 2));
    t.x = o.x; t.z = o.z; t.heading = way;
  }
  private letGo(): void {
    for (const b of this.bodies) if (b.tail) b.tail = null;
    if (this.tailBody) { this.world.zombies = this.world.zombies.filter((z) => z !== this.tailBody); this.tailBody = null; }
  }
  /** Called by the world when the tail is shot to pieces. */
  cut(): void {
    const b = this.holder;
    this.letGo();
    if (!b) return;
    this.world.events.push({ type: 'ratTail', beat: 'cut', x: this.world.player.x, z: this.world.player.z });
    this.stun(b, 1.1);
  }

  // ---- a line of rats

  /** Both ends of the line, the first rat and the last. */
  static line(b: RatBody): [Spot, Spot] {
    const { long } = RAT_ATTACKS.stream, all = apart(b.from, b.to), s = RatKing.t(b) * (all + long), way = toward(b.from, b.to);
    return [ahead(b.from, way, Math.min(all, s)), ahead(b.from, way, clamp(s - long, 0, all))];
  }
  private pass(b: RatBody): void {
    const { damage, wide } = RAT_ATTACKS.stream, { player: p } = this.world, [head, end] = RatKing.line(b);
    b.x = (head.x + end.x) / 2; b.z = (head.z + end.z) / 2; b.speed = apart(b.from, b.to) / RAT_ACTS.stream.hit;
    if (offLine(p, head, end) > wide + PLAYER.radius) return;
    if (this.world.bossStrike(b.zombie, damage, 0, b) === 'missed') b.dodged = true;
  }

  // ---- slabs

  private land(b: RatBody): void {
    const { damage, radius, knock, stunned } = RAT_ATTACKS.smash, { world } = this, p = world.player, at = this.slab(b.slab), last = this.standing.length === 1;
    if (apart(at, p) < radius + PLAYER.radius) this.strike(b, damage, last ? 0 : knock, b.from);
    world.events.push({ type: 'slabBreaks', slab: b.slab, whole: last, x: at.x, z: at.z });
    if (!last) this.smashed[b.slab] = true;
    this.stun(b, stunned);
  }

  /** One tail after another comes down on the slab. */
  private beat(b: RatBody): void {
    const { damage, radius, many, apart: gap, warns } = RAT_ATTACKS.reach, { world } = this, p = world.player;
    if (b.phase !== 'hit') return;
    // Where the player stands or is going, and now and then beside them.
    while (b.slams.length < many && b.time >= b.slams.length * gap) {
      const n = b.slams.length, a = world.rng() * Math.PI * 2, r = n % 3 === 2 ? 1.4 : 0;
      b.slams.push(this.inside({ x: p.x + p.vx * (n % 2 ? 0.45 : 0) + Math.sin(a) * r, z: p.z + p.vz * (n % 2 ? 0.45 : 0) + Math.cos(a) * r }, DEN.radius - 0.4));
    }
    while (b.slam < b.slams.length && b.time >= b.slam * gap + warns) {
      const at = b.slams[b.slam++];
      world.events.push({ type: 'ratSlams', x: at.x, z: at.z, radius });
      if (apart(at, p) < radius + PLAYER.radius) world.bossStrike(b.zombie, damage, 4, at);
    }
  }
  /** Spots that are about to be hit by a tail, and how soon, 0 to 1. */
  get rings(): (Spot & { radius: number; soon: number })[] {
    const { apart: gap, warns, radius } = RAT_ATTACKS.reach, out: (Spot & { radius: number; soon: number })[] = this.flying.map((r) => ({ ...r.to, radius: RAT_ATTACKS.toss.radius, soon: r.age / r.flight }));
    for (const b of this.bodies) {
      if (b.act === 'reach' && b.phase === 'hit') b.slams.forEach((s, i) => { if (i >= b.slam) out.push({ ...s, radius, soon: clamp((b.time - i * gap) / warns, 0, 1) }); });
      if (b.act === 'drop' && b.phase === 'hit') out.push({ ...b.to, radius: RAT_ATTACKS.drop.radius, soon: b.time > RAT_ATTACKS.drop.above - RAT_ATTACKS.drop.settles ? 1 : 0.4 });
      if (b.act === 'smash' && b.phase === 'windup') out.push({ ...this.slab(b.slab), radius: RAT_ATTACKS.smash.radius, soon: RatKing.t(b) });
    }
    return out;
  }

  /** Out of the water, over the slab, and back into it. */
  private breach(b: RatBody, over: boolean): boolean {
    const { drops, damage, radius } = RAT_ATTACKS.breach, { world } = this, p = world.player;
    if (b.phase === 'windup') { if (over) this.surface(b); return false; }
    if (b.phase === 'recover') { if (!over) return true; this.rest(b); return true; }
    const k = RatKing.t(b), slab = this.slab(b.slab);
    b.heading = b.way; b.x = lerp(b.from.x, b.to.x, k); b.z = lerp(b.from.z, b.to.z, k); b.speed = apart(b.from, b.to) / RAT_ACTS.breach.hit;
    // What falls off comes down round the player.
    while (b.slam < drops && k > 0.22 + b.slam * 0.12) {
      const n = b.slam++, a = (n / drops) * Math.PI * 2 + world.rng(), r = n ? 1.3 + world.rng() * 1.6 : 0;
      const at = n ? slab : p;
      this.lob({ x: b.x, z: b.z, y: this.height(b) }, { x: at.x + Math.sin(a) * r, z: at.z + Math.cos(a) * r }, 0.95);
    }
    if (!over) return true;
    world.events.push({ type: 'ratLands', x: b.x, z: b.z, radius });
    if (apart(b, p) < radius + PLAYER.radius + 0.6) this.strike(b, damage, 10);
    b.zombie.under = true;
    this.next(b, 'recover');
    return true;
  }
  /** Metres it is off the ground, in a leap or a fall. */
  height(b: RatBody): number {
    if (b.act === 'breach' && b.phase === 'hit') { const k = RatKing.t(b); return 4 * RAT_ATTACKS.breach.high * k * (1 - k); }
    if (b.act === 'pipe' && b.phase === 'recover') { const k = clamp(b.time / RAT_ATTACKS.pipe.flight, 0, 1); return 1.2 * (1 - k) + 4 * 1.1 * k * (1 - k); }
    return 0;
  }

  // ---- its body

  private goTo(b: RatBody, dt: number, to: Spot, top: number): number {
    const left = apart(b, to);
    if (left > 0.15) b.heading = turnToward(b.heading, toward(b, to), RATKING.turn * 1.5 * dt);
    this.walk(b, dt, left > 0.15 ? Math.min(top, left * 5) : 0, to);
    return left;
  }
  private walk(b: RatBody, dt: number, want: number, to?: Spot): void {
    b.speed += clamp(want - b.speed, -RATKING.brakes * dt, RATKING.gains * dt);
    Object.assign(b, this.inside(ahead(b, to ? toward(b, to) : b.heading, b.speed * dt), this.room(b)));
  }
  private place(): void { for (const b of this.bodies) { b.zombie.x = b.x; b.zombie.z = b.z; b.zombie.heading = b.heading; } }

  /** Nobody stands inside it. */
  private touch(): void {
    const p = this.world.player;
    if (p.roll || p.dead || this.holder || (this.phase === 'enter' && this.time < RAT_SCENE.pile - 0.6)) return;
    for (const b of this.bodies) {
      if ((b.zombie.under && this.phase !== 'enter') || this.height(b) > 1 || (b.act === 'stream' && b.phase === 'hit')) continue;
      const dx = p.x - b.x, dz = p.z - b.z, d = Math.hypot(dx, dz) || 0.01, least = RATKING.radius[b.form] * (b.act === 'stunned' ? 0.85 : 1) + PLAYER.radius;
      if (d >= least) continue;
      p.x = b.x + (dx / d) * least; p.z = b.z + (dz / d) * least;
      this.world.unstick(p);
    }
  }

  /** Called by the world for damage to any part of it: all of them share one health, which stops where the next part of the fight begins. */
  hurt(z: Zombie, damage: number): void {
    const hit = this.bodies.find((b) => b.zombie === z);
    if (!hit || !this.alive) return;
    z.health = this.health = Math.max(z.health, this.floor);
    for (const b of this.bodies) b.zombie.health = this.health;
    if (this.anger !== 1 || this.change) return;
    // Loose rats, for as long as there are three of it.
    this.loosened += damage;
    while (this.loosened >= LOOSE.per) {
      this.loosened -= LOOSE.per;
      if (this.world.zombies.filter((o) => o.kind === 'rat').length < LOOSE.most) this.world.shed(hit.x, hit.z, RATKING.radius.mass);
    }
  }

  /** Whether something of its would hurt the player within some seconds if they stayed where they are. */
  threatens(within: number): boolean {
    const p = this.world.player;
    if (!this.alive || this.phase !== 'fight') return false;
    if (this.flying.some((r) => r.flight - r.age < within && apart(r.to, p) < RAT_ATTACKS.toss.radius + PLAYER.radius)) return true;
    return this.bodies.some((b) => {
      const own = within * this.world.headPace(b.zombie), d = apart(b, p), left = b.lasts - b.time, soon = b.phase === 'windup' && left < own;
      if (own <= 0) return false;
      const facing = Math.abs(angleDelta(b.way, toward(b, p)));
      switch (b.act) {
        case 'whip': return (soon || b.phase === 'hit') && !b.struck && d < RAT_ATTACKS.whip.reach[b.form] + PLAYER.radius;
        case 'bite': return soon && d < RAT_ATTACKS.bite.lunge + RAT_ATTACKS.bite.reach[b.form] && facing < 1;
        case 'roll': return b.phase !== 'recover' && (soon || b.phase === 'hit') && offLine(p, b, ahead(b, b.way, RAT_ATTACKS.roll.speed[b.form] * own)) < RATKING.radius[b.form] + PLAYER.radius;
        case 'drop': return b.phase === 'hit' && left < own && d < RAT_ATTACKS.drop.radius + PLAYER.radius;
        case 'pipe': return b.phase === 'recover' && b.time < RAT_ATTACKS.pipe.flight && apart(b.to, p) < RAT_ATTACKS.pipe.radius + PLAYER.radius;
        case 'stream': return (soon || b.phase === 'hit') && offLine(p, b.from, b.to) < RAT_ATTACKS.stream.wide + PLAYER.radius;
        case 'grab': return b.phase === 'hit' && !!b.tail && !b.tail.held && offLine(p, b.tail, ahead(b, b.way, b.tail.long + RAT_ATTACKS.grab.speed * own)) < RAT_ATTACKS.grab.wide + PLAYER.radius;
        case 'smash': return b.phase !== 'recover' && (b.phase === 'hit' || left + RAT_ACTS.smash.hit < own) && apart(this.slab(b.slab), p) < RAT_ATTACKS.smash.radius + PLAYER.radius;
        case 'reach': return b.phase === 'hit' && b.slams.some((s, i) => i >= b.slam && i * RAT_ATTACKS.reach.apart + RAT_ATTACKS.reach.warns - b.time < own && apart(s, p) < RAT_ATTACKS.reach.radius + PLAYER.radius);
        default: return false;
      }
    });
  }

  // ---- its end

  /** Called by the world when it has no health left. */
  fall(xp: number): void {
    if (!this.alive) return;
    this.letGo();
    this.phase = 'dying'; this.deadFor = 0; this.flying = [];
    const b = this.main;
    b.act = 'drag'; b.phase = 'windup'; b.time = b.speed = 0; b.zombie.under = false;
    this.winds = 0;
    this.whirl = whirl(this.den, b, this.world.player);
    this.world.events.push({ type: 'ratDied', x: b.x, z: b.z, xp }, { type: 'ratRoar', why: 'die', x: b.x, z: b.z }, { type: 'ratBeat', beat: 'spins', x: this.den.x, z: this.den.z });
  }

  private die(dt: number): void {
    const { world, den } = this, b = this.main;
    this.deadFor += dt;
    const was = this.winds, now = (this.winds += dt), at = (t: number) => was < t && now >= t, to = this.whirl!.at(now), p = world.player;
    for (const beat of ['pulls', 'drains', 'sinks', 'gone'] as const) if (at(RAT_DEATH[beat])) world.events.push({ type: 'ratBeat', beat, x: den.x, z: den.z });
    if (at(RAT_DEATH.drains)) { this.pour(DEN.water.wet, 1); this.rises = Infinity; }
    // Slowly at first, so that there is enough of it until it has taken the last of them down.
    if (now >= RAT_DEATH.drains) this.water = lerp(this.floodFrom, DEN.water.wet, clamp((now - RAT_DEATH.drains) / (RAT_DEATH.drained - RAT_DEATH.drains), 0, 1) ** 2);
    b.speed = dt > 0 ? Math.hypot(to.x - b.x, to.z - b.z) / dt : 0; b.x = to.x; b.z = to.z;
    // Whoever stands in the water is swept out of its way.
    const x = p.x - den.x, z = p.z - den.z, d = Math.hypot(x, z) || 1;
    if (now < RAT_DEATH.gone && d < RAT_DEATH.keeps) { const out = Math.min(RAT_DEATH.keeps, d + 3.5 * this.spin * dt); p.x = den.x + (x / d) * out; p.z = den.z + (z / d) * out; world.unstick(p); }
    if (at(RAT_DEATH.ends)) this.phase = 'dead';
    const foot = this.at(DEN.ladder);
    if (at(RAT_DEATH.ladder)) world.events.push({ type: 'ladderDrops', ...foot });
    if (at(RAT_DEATH.down)) world.events.push({ type: 'ladderDown', ...foot });
    this.ladder = clamp((now - RAT_DEATH.ladder) / (RAT_DEATH.down - RAT_DEATH.ladder), 0, 1);
  }
}
