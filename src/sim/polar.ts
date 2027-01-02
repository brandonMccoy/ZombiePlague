import { PLAYER } from '../data/player';
import { BEAR, BEAR_ACTS, BEAR_ATTACKS, BEAR_CRASH, BEAR_DEATH, BEAR_SCENE, FLOES, HOLE, OPEN, PLATES, type BearAct, type BearPhase } from '../data/polar';
import { HOP, into, outside, POOL, RINK, SLABS, toEdge, type Rink } from '../data/rink';
import { angleDelta, clamp, headingOf, lerp, turnToward } from './math';
import { offLine } from './ratking';
import type { LevelBoss } from './levelboss';
import type { World, Zombie } from './world';

/** The rocks round the pool with the way in, and what stands on the ice. */
export function standsOnIce(world: World, at: Rink): void {
  const thick = 1.4, wall = (ax: number, az: number, bx: number, bz: number) => {
    const long = Math.hypot(bx - ax, bz - az), nx = (bz - az) / long, nz = -(bx - ax) / long, a = Math.atan2(bz - az, bx - ax);
    world.setCollider({ kind: 'box', x: at.x + (ax + bx) / 2 + (nx * thick) / 2, z: at.z + (az + bz) / 2 + (nz * thick) / 2, hx: long / 2 + 0.3, hz: thick / 2, cos: Math.cos(a), sin: -Math.sin(a), low: false, surface: 'brick' });
  };
  const { x, z0, z1 } = RINK.way;
  POOL.forEach(([ax, az], i) => {
    const [bx, bz] = POOL[(i + 1) % POOL.length];
    if (ax === x && bx === x) wall(ax, z0, bx, bz); else wall(ax, az, bx, bz);
  });
  // Both sides of the way in, so that nobody gets round behind the rocks.
  wall(x - 6, z0, x, z0); wall(x, z1, x - 6, z1);
  for (const o of RINK.trestles) world.setCover({ x: at.x + o.x, z: at.z + o.z }, RINK.trestle);
  for (const o of RINK.bergs) world.setCover({ x: at.x + o.x, z: at.z + o.z }, RINK.berg);
}

export type Spot = { x: number; z: number };
type Doing = Exclude<BearAct, 'move'>;
type Clock = 'club' | 'hurl' | 'fetch' | 'breath' | 'slide' | 'dive' | 'burst' | 'slam';
/** Something comes down or up here. `k` goes to 1 as it does. */
export interface BearDanger extends Spot { radius: number; k: number; what: 'burst' | 'lion' | 'pounce' | 'smash' }
/** The body of the lion: in his jaws, on its way, lying on the ice, or gone with it. */
export interface DeadLion extends Spot { state: 'jaws' | 'flies' | 'lies' | 'gone'; y: number; way: number; age: number; from: Spot; to: Spot }
export interface IceHole extends Spot { age: number }
export interface IceRing extends Spot { r: number; struck: boolean; dodged: boolean }
export interface Berg extends Spot { up: boolean; /** Seconds since it broke. */ age: number }

const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);
const toward = (a: Spot, b: Spot) => headingOf(b.x - a.x, b.z - a.z);
const ahead = (o: Spot, way: number, metres: number): Spot => ({ x: o.x + Math.sin(way) * metres, z: o.z + Math.cos(way) * metres });
const DEG = Math.PI / 180;
/** Metres from his middle to the rocks round the pool, and what the player keeps from the edge of a slab. */
const ROOM = 1.5, EDGE = PLAYER.radius * 0.8;

/** The boss of the zoo. Spots are places in the world, and `at` and `own` turn them into and out of metres from the middle of the pool. */
export class Polar implements LevelBoss {
  x: number; z: number; heading = 0;
  phase: 'enter' | 'fight' | 'dying' | 'dead' = 'enter';
  act: BearAct = 'dive'; actPhase: BearPhase = 'hit'; actTime = 0;
  /** Seconds since the opening began. */
  time = 0;
  speed = 0;
  /** 0 to 1 over a full stride of all four feet. */
  gait = 0;
  /** 0 solid ice, 1 the bridge has come down, 2 the train has hit him or the ice, 3 his rage. */
  anger = 0;
  deadFor = -1;
  readonly zombie: Zombie;
  /** Plates of ice he has lost, and what is left of the next one. */
  bared = 0; private plate: number = PLATES.health;
  readonly lion: DeadLion;
  readonly bergs: Berg[];
  holes: IceHole[] = [];
  rings: IceRing[] = [];
  readonly smashed: boolean[] = SLABS.map(() => false);
  /** Blows each of the two weak trestles has had. */
  readonly blows = [0, 0];
  /** Seconds since the bridge gave way, or -1. `caught` if he hangs in it. */
  crash = -1; caught = false;
  /** The ice is in slabs. */
  broken = false;
  /** The slab he stands on, or -1. */
  perch = -1;
  aim: Spot;
  /** Where a blow or a leap started and where it goes. */
  from: Spot; to: Spot;
  /** Which way his breath, his slide or his blow goes. */
  way = 0;
  private lasts = 0;
  private struck = false; private dodged = false;
  private pause = 0.6; private wants: Doing | null = null; private since = 0; private side = 1;
  private fooled = false; private brakes = false; private tick = 0; private rolling = false;
  /** The iceberg he goes for after his breath, and the slab he is under. */
  private berg = -1; slab = -1;
  private settled = -1; private turns = 0; private ringed = 0; private fell: Spot = { x: 0, z: 0 };
  private readonly waits: Record<Clock, number>;
  private floor: number = BEAR.breaks;
  /** Where the lion comes from in the opening, and where the paw takes him. */
  readonly stage: { from: Spot; paw: Spot; player: Spot };

  constructor(private readonly world: World, readonly rink: Rink) {
    const { club, hurl, fetch, breath, slide, dive, burst, slam } = BEAR_ATTACKS, p = world.player, way = toward(p, this.at({ x: 0, z: -1 }));
    this.stage = { player: { x: p.x, z: p.z }, from: ahead(p, way, 11), paw: ahead(p, way, 4.6) };
    this.x = this.stage.paw.x; this.z = this.stage.paw.z; this.heading = way + Math.PI;
    this.aim = { x: p.x, z: p.z }; this.from = this.to = { x: this.x, z: this.z };
    this.waits = { club: club.first, hurl: hurl.first, fetch: fetch.first, breath: breath.first, slide: slide.first, dive: dive.first, burst: burst.first, slam: slam.first };
    this.zombie = world.addZombie('polar', this.x, this.z, 'chase');
    this.zombie.under = true;
    this.lion = { state: 'jaws', x: this.x, y: 0, z: this.z, way: 0, age: 0, from: this.from, to: this.to };
    this.bergs = RINK.bergs.map((o) => ({ ...this.at(o), up: true, age: 0 }));
  }

  at(o: Spot): Spot { return { x: this.rink.x + o.x, z: this.rink.z + o.z }; }
  own(o: Spot): Spot { return { x: o.x - this.rink.x, z: o.z - this.rink.z }; }
  get alive(): boolean { return this.deadFor < 0; }
  get share(): number { return clamp(this.zombie.health / this.zombie.fullHealth, 0, 1); }
  /** Health of the whole fight. */
  get whole(): number { return this.zombie.fullHealth; }
  /** Seconds into the opening, or -1. */
  get scene(): number { return this.phase === 'enter' ? this.time : -1; }
  /** The player can only watch: at first, and once the flood has them. */
  get holds(): boolean { return (this.phase === 'enter' && this.time < BEAR_SCENE.free) || this.deadFor >= BEAR_DEATH.takes; }
  /** 0 to 1 through the part of what he does. */
  get t(): number { return this.act === 'move' || this.lasts <= 0 ? 0 : clamp(this.actTime / this.lasts, 0, 1); }
  /** Below the ice, where only his shadow shows. */
  get under(): boolean { return this.zombie.under; }
  /** He is about to come up through the ice. */
  get tense(): boolean { return this.alive && this.phase === 'fight' && this.under && this.crash < 0; }
  get daze(): boolean { return this.alive && (this.act === 'stunned' || this.act === 'tangled'); }
  /** His ribs open, and the heart in them. */
  get shows(): boolean { return this.anger === 3 && ((this.actPhase === 'windup' && ['breath', 'slam', 'pounce'].includes(this.act)) || this.act === 'roar' || (this.act === 'hang' && this.actPhase === 'recover')); }
  get standing(): number[] { return this.smashed.flatMap((gone, i) => (gone ? [] : [i])); }
  /** 0 to 1, how much of the flood has come. */
  get flood(): number { return clamp((this.deadFor - BEAR_DEATH.bursts) / (BEAR_DEATH.over - BEAR_DEATH.bursts), 0, 1); }
  private get rate(): number { return this.world.headPace(this.zombie) * (this.anger === 3 ? BEAR.rage : 1); }
  /** Where his jaws are. */
  get jaws(): Spot { return ahead(this, this.heading, BEAR.front - 0.4); }

  // ---- the ice

  /** The slab a spot is on, or the nearest one that still stands. */
  slabAt(o: Spot, but = -1): number {
    const q = this.own(o); let best = -1, least = Infinity;
    for (const i of this.standing) if (i !== but) { const d = outside(SLABS[i], q.x, q.z); if (d < least) { least = d; best = i; } }
    return best;
  }
  private inPool(o: Spot, inset = ROOM): Spot { const q = this.own(o); return this.at(into(POOL, q.x, q.z, inset)); }
  onto(i: number, o: Spot, inset: number): Spot { const q = this.own(o); return this.at(into(SLABS[i], q.x, q.z, inset)); }

  /** Keeps the player out of the water, and off anything that stands on the ice. Called after everything has moved. */
  keep(): void {
    const p = this.world.player;
    if (p.roll?.leap || this.deadFor >= BEAR_DEATH.takes) return;
    let o: Spot = { x: p.x, z: p.z };
    const round = (c: Spot, r: number) => { const d = apart(c, o) || 0.01; if (d < r) o = ahead(c, toward(c, o), r); };
    for (let turn = 0; turn < 3; turn++) {
      for (const b of this.bergs) if (b.up) round(b, RINK.berg + PLAYER.radius);
      if (!this.broken) {
        RINK.trestles.forEach((b, i) => { if (!(this.crash >= 0 && (i === 1 || i === 2))) round(this.at(b), RINK.trestle + PLAYER.radius); });
        for (const h of this.holes) round(h, HOLE.radius * this.open(h) + PLAYER.radius);
        o = this.inPool(o, PLAYER.radius);
      } else o = this.onto(this.slabAt(o), o, EDGE);
    }
    if (apart(o, p) < 1e-4) return;
    p.x = o.x; p.z = o.z;
  }
  /** How much of a hole has not frozen over yet, 1 to 0. */
  open(h: IceHole): number { return clamp(1.25 - h.age / HOLE.freezes, 0, 1); }

  /**
   * Where a dodge that way takes the player from slab to slab. Null if it is a roll: away from an edge, or with nothing in reach beyond it.
   * Then `keep` stops it at the edge, so nobody ever goes into the water.
   */
  hop(dx: number, dz: number): Spot | null {
    if (!this.broken || !this.alive) return null;
    const p = this.world.player, i = this.slabAt(p), q = this.own(p), here = into(SLABS[i], q.x, q.z, 0.01);
    if (toEdge(SLABS[i], here.x, here.z, dx, dz) > HOP.near) return null;
    let best: Spot | null = null, least = Infinity;
    for (const k of this.standing) {
      if (k === i) continue;
      // Straight on if that lands on it, else the nearest spot of it.
      for (const metres of [0, 2.5, 3.5, 4.5, 5.5]) {
        const to = into(SLABS[k], here.x + dx * metres, here.z + dz * metres, HOP.inside), far = Math.hypot(to.x - here.x, to.z - here.z), off = Math.abs(angleDelta(headingOf(dx, dz), headingOf(to.x - here.x, to.z - here.z)));
        if (far > HOP.far || off > HOP.wide) continue;
        const cost = off * 3 + far * 0.35;
        if (cost < least) { least = cost; best = to; }
      }
    }
    if (!best) return null;
    const to = this.at(best);
    for (const b of this.bergs) if (b.up && apart(b, to) < RINK.berg + PLAYER.radius) Object.assign(to, ahead(b, toward(b, p), RINK.berg + PLAYER.radius + 0.05));
    return to;
  }
  /** Throws the player from a slab that is gone to the nearest one. */
  private fling(): void {
    const p = this.world.player, to = this.onto(this.slabAt(p), p, 1.1), far = apart(p, to);
    if (p.dead) { p.x = to.x; p.z = to.z; return; }
    if (far < 0.05) return;
    p.aiming = null;
    p.roll = { x: (to.x - p.x) / far, z: (to.z - p.z) / far, done: 0, hit: [], leap: { x0: p.x, z0: p.z, x1: to.x, z1: to.z, seconds: Math.max(0.45, HOP.seconds * (far / 5)) } };
    this.world.events.push({ type: 'playerLeaps', x: p.x, z: p.z, x1: to.x, z1: to.z });
  }

  private breakSlab(i: number): void {
    if (this.smashed[i]) return;
    const p = this.world.player, on = this.slabAt(p) === i, mid = this.middle(i);
    this.smashed[i] = true;
    this.world.events.push({ type: 'floeBreaks', slab: i, ...mid });
    this.bergs.forEach((b, k) => { const q = this.own(b); if (outside(SLABS[i], q.x, q.z) < 0.2) this.breakBerg(k); });
    // What lies on it is washed onto the next one.
    for (const o of this.world.pickups) { const q = this.own(o); if (outside(SLABS[i], q.x, q.z) < 0.4) Object.assign(o, this.onto(this.slabAt(o), o, 0.8)); }
    if (on && !p.roll?.leap) this.fling();
    // Somebody in the air toward it comes down on another one.
    else if (p.roll?.leap) { const { leap } = p.roll, q = this.own({ x: leap.x1, z: leap.z1 }); if (outside(SLABS[i], q.x, q.z) < 0) { const to = this.onto(this.slabAt({ x: leap.x1, z: leap.z1 }), { x: leap.x1, z: leap.z1 }, 1); leap.x1 = to.x; leap.z1 = to.z; } }
  }
  middle(i: number): Spot { const s = SLABS[i]; return this.at({ x: s.reduce((n, [x]) => n + x, 0) / s.length, z: s.reduce((n, [, z]) => n + z, 0) / s.length }); }
  private breakBerg(i: number): void {
    const b = this.bergs[i];
    if (!b?.up) return;
    b.up = false;
    this.world.removePost(b);
    this.world.events.push({ type: 'bergBreaks', i, x: b.x, z: b.z });
  }

  // ---- each step

  update(dt: number): void {
    const p = this.world.player;
    this.time += dt;
    if (this.alive) { this.aim.x = p.x; this.aim.z = p.z; }
    for (const h of this.holes) h.age += dt;
    this.holes = this.holes.filter((h) => this.open(h) > 0);
    for (const b of this.bergs) if (!b.up) b.age += dt;
    this.flyLion(dt);
    if (!this.alive) { this.die(dt); this.place(); return; }
    if (this.phase === 'enter') { this.enter(dt); this.place(); return; }
    this.runRings(dt);
    const own = dt * this.rate;
    if (this.crash >= 0) this.runCrash(dt);
    else {
      for (const id of Object.keys(this.waits) as Clock[]) this.waits[id] -= own;
      if (own > 0) { if (this.act === 'move') this.choose(own); else { this.actTime += own; this.perform(this.act, own); } } else this.speed = 0;
    }
    this.gait = (this.gait + (this.speed * dt) / BEAR.stride) % 1;
    this.rolling = !!p.roll;
    this.place();
    this.touch();
  }
  private place(): void {
    const { zombie: z, lion } = this;
    z.x = this.x; z.z = this.z; z.heading = this.heading;
    if (lion.state === 'jaws') Object.assign(lion, this.jaws, { way: this.heading + Math.PI / 2, y: 1.6 });
  }
  /** Nobody stands inside of him. */
  private touch(): void {
    const p = this.world.player;
    if (p.roll || p.dead || this.under || this.lift > 0.8) return;
    for (const [o, r] of [[ahead(this, this.heading, 0.9), BEAR.radius * 0.92], [ahead(this, this.heading, -1.1), BEAR.radius * 0.9]] as const) {
      const d = apart(o, p) || 0.01, least = r + PLAYER.radius;
      if (d < least) Object.assign(p, ahead(o, toward(o, p), least));
    }
  }
  /** Metres his feet are off the ground. Below zero he is in the water. */
  get lift(): number {
    const { t } = this, arc = (high: number) => 4 * high * t * (1 - t);
    if (this.act === 'dive') return this.actPhase === 'windup' ? -3.4 * Math.max(0, t - 0.35) / 0.65 : this.actPhase === 'hit' ? -3.4 : t < 0.62 ? lerp(-3, 0, Math.min(1, t / 0.2)) + 4 * 1.7 * (t / 0.62) * (1 - t / 0.62) : 0;
    if (this.act === 'burst') return this.actPhase === 'windup' ? -3.4 : this.actPhase === 'hit' ? lerp(-3.4, 0.4, Math.sin(Math.min(1, t * 1.5) * Math.PI * 0.5)) : lerp(0.4, -1.3, Math.min(1, t * 3));
    if (this.act === 'hang') return this.actPhase === 'windup' ? lerp(-3.4, -0.9, clamp((t - 0.35) / 0.65, 0, 1)) : -0.9;
    if (this.act === 'board') return this.actPhase === 'windup' ? -3.4 : this.actPhase === 'hit' ? lerp(-2.4, 0, t) + arc(2.4) : 0;
    if (this.act === 'pounce') return this.actPhase === 'hit' ? arc(2.2) : 0;
    return this.under ? -3.4 : 0;
  }

  // ---- the opening

  private enter(dt: number): void {
    const was = this.time - dt, { world } = this, p = world.player, S = BEAR_SCENE;
    for (const beat of ['stalks', 'roars', 'leaps', 'paw', 'slams', 'bites', 'under', 'quiet', 'cracks', 'free', 'bursts'] as const) if ((beat === 'stalks' ? was <= 0 : was < S[beat]) && this.time >= S[beat]) world.events.push({ type: 'bearScene', beat, ...(beat === 'free' ? { x: p.x, z: p.z } : { x: this.x, z: this.z }) });
    if (this.time >= S.paw && was < S.paw) this.holes.push({ ...this.stage.paw, age: 0 });
    if (this.time < S.free) return;
    // From here on it is his first attack: he comes up where the player was when they could move again.
    if (was < S.free) { this.x = p.x; this.z = p.z; Object.assign(this, this.inPool(this)); this.begin('dive', 'hit'); this.settled = 0; this.lasts = 0; }
    if (this.settled >= 0) this.settled += dt;
    if (was < S.bursts && this.time >= S.bursts) { this.emerge(); world.events.push({ type: 'bearRoar', why: 'enter', x: this.x, z: this.z }); }
    if (this.time >= S.bursts) this.actTime += dt;
    if (this.time < S.ends) return;
    this.phase = 'fight';
    this.rest();
  }
  /** On to where the ice cracks under the player. */
  skip(): void { if (this.phase === 'enter' && this.time < BEAR_SCENE.free - 0.5) this.time = BEAR_SCENE.free - 0.5; }

  // ---- choosing

  private begin(act: Doing, phase: BearPhase = 'windup'): void {
    this.act = act; this.actPhase = phase; this.actTime = 0; this.lasts = BEAR_ACTS[act][phase]; this.wants = null; this.struck = this.dodged = false;
    this.from = { x: this.x, z: this.z };
    if (phase === 'windup') this.world.events.push({ type: 'bearWindup', act, x: this.x, z: this.z });
  }
  private next(phase: BearPhase): void {
    this.actPhase = phase; this.actTime = 0; this.lasts = BEAR_ACTS[this.act as Doing][phase];
    if (phase === 'hit') this.world.events.push({ type: 'bearHit', act: this.act, x: this.x, z: this.z });
  }
  private rest(): void {
    const [least, most] = BEAR.pause[Math.max(0, this.anger - 1)];
    this.act = 'move'; this.actPhase = 'windup'; this.actTime = this.since = 0; this.lasts = 0; this.wants = null; this.pause = lerp(least, most, this.world.rng());
  }
  private wait(id: Clock): void { const o = BEAR_ATTACKS[id]; if ('wait' in o) this.waits[id] = lerp(o.wait[0], o.wait[1], this.world.rng()); }

  private choose(dt: number): void {
    this.pause -= dt; this.since += dt;
    if (this.world.player.dead) { if (!this.under) this.walk(dt, 0); return; }
    if (this.broken) this.chooseWet(dt); else this.chooseDry(dt);
  }

  private chooseDry(dt: number): void {
    const { player: p } = this.world, { club, maul } = BEAR_ATTACKS, d = apart(this, p), way = toward(this, p), { lion } = this;
    if (this.share <= BEAR.breaks + 1e-6 || this.wants === 'ram') {
      // He has had enough and goes for the bridge himself.
      const i = apart(this, this.trestle(1)) < apart(this, this.trestle(2)) ? 1 : 2, to = ahead(this.trestle(i), 0, 3);
      if (this.wants !== 'ram') { this.wants = 'ram'; this.since = 0; this.slab = i; }
      if (this.goTo(dt, ahead(this.trestle(this.slab), 0, 3), BEAR.run) > 0.7 && this.since < 5) return;
      void to; this.begin('ram'); this.way = Math.PI;
      return;
    }
    if (this.wants === 'fetch') {
      if (lion.state !== 'lies' || this.since > 6) { this.wants = null; return; }
      if (this.goTo(dt, ahead(lion, toward(lion, this), 2.4), BEAR.run) < 0.6) { this.heading = toward(this, lion); this.begin('fetch'); }
      return;
    }
    if (this.wants === 'smash') {
      const b = this.bergs[this.berg];
      if (!b?.up) { this.wants = null; return; }
      if (this.goTo(dt, ahead(b, toward(b, this), 3.4), BEAR.run * 1.15) < 0.5 || this.since > 3.2) { this.way = toward(this, b); this.begin('smash'); }
      return;
    }
    if (this.pause <= 0) {
      const holds = lion.state === 'jaws';
      if (lion.state === 'lies' && this.waits.fetch <= 0) { this.wait('fetch'); this.wants = 'fetch'; this.since = 0; return; }
      if (this.waits.slide <= 0 && d > 5.5) { this.wait('slide'); if (holds) this.drop(); this.way = way; this.begin('slide'); return; }
      if (this.waits.dive <= 0) { this.wait('dive'); if (holds) this.drop(); this.begin('dive'); return; }
      if (this.waits.breath <= 0 && d > 3.5) { this.wait('breath'); if (holds) this.drop(); this.way = way; this.side = this.world.rng() < 0.5 ? 1 : -1; this.begin('breath'); return; }
      if (holds && this.waits.hurl <= 0 && d > 5.5) { this.wait('hurl'); this.begin('hurl'); return; }
      if (holds && d < club.near && this.waits.club <= 0) { this.wait('club'); this.way = way; this.side = -this.side; this.begin('club'); return; }
      if (d < maul.near) { this.way = way; this.side = -this.side; this.begin('maul'); return; }
    }
    this.goTo(dt, ahead(p, toward(p, this), 3.4), d > 7.5 ? BEAR.run : BEAR.walk);
    if (d < 6) this.heading = turnToward(this.heading, way, BEAR.turn * dt);
  }

  private chooseWet(dt: number): void {
    const { player: p } = this.world, on = this.slabAt(p);
    const rages = this.anger === 2 && this.share <= BEAR.rages + 1e-6;
    if (this.perch >= 0) {
      // Up on a slab he turns to the player and strikes from there, twice at most.
      this.heading = turnToward(this.heading, toward(this, p), BEAR.turn * dt); this.speed = 0;
      if (rages) { this.begin('roar'); return; }
      if (this.pause > 0) return;
      const d = apart(this, p), near = this.perch === on;
      if (this.turns > 0 && this.anger === 3 && this.waits.slam <= 0) { this.wait('slam'); this.turns--; this.begin('slam'); return; }
      if (near && this.turns > 0 && d < BEAR_ATTACKS.maul.near) { this.way = toward(this, p); this.side = -this.side; this.turns--; this.begin('maul'); return; }
      if (this.turns <= 0) { this.begin('dive'); return; }
      this.turns--;
      if (this.waits.breath <= 0) { this.wait('breath'); this.way = toward(this, p); this.side = this.world.rng() < 0.5 ? 1 : -1; this.begin('breath'); return; }
      if (d < 13) { this.way = toward(this, p); this.slab = on; this.to = this.inland(on, p); this.begin('pounce'); return; }
      this.begin('dive');
      return;
    }
    // Below, his shadow follows them from slab to slab.
    const swims = BEAR.swims * dt;
    if (!this.wants) {
      const to = ahead(p, toward(p, this) + 0.5 * dt, 4.6), d = apart(this, to);
      this.steer(to, Math.min(d, swims * 0.8), dt);
      if (this.pause > 0) return;
      this.since = 0;
      const spare = this.standing.length > FLOES[this.anger - 2];
      if (rages) { this.wants = 'board'; this.slab = this.boards(on, true); }
      else if (spare && this.waits.burst <= 0) { this.wants = 'burst'; this.slab = on; this.wait('burst'); }
      else if (this.side > 0) { this.wants = 'board'; this.slab = this.boards(on, false); this.side = -1; }
      else { this.wants = 'hang'; this.slab = on; this.side = 1; }
      return;
    }
    const target = this.wants === 'burst' ? this.middle(this.slab) : this.wants === 'hang' ? this.beside(on, p) : this.beside(this.slab, this);
    this.steer(target, Math.min(apart(this, target), swims), dt);
    if (apart(this, target) > 0.35 && this.since < 3.2) return;
    if (this.wants === 'burst') { this.begin('burst'); this.world.events.push({ type: 'floeCracks', slab: this.slab, ...this.middle(this.slab) }); return; }
    if (this.wants === 'hang') { this.slab = on; this.way = toward(this, p); this.begin('hang'); this.heading = this.way; return; }
    if (this.smashed[this.slab]) { this.wants = null; return; }
    this.to = this.inland(this.slab, p); this.begin('board'); this.heading = this.way = toward(this, this.to);
  }
  private steer(to: Spot, metres: number, dt: number): void {
    if (apart(this, to) < 1e-3) { this.speed = 0; return; }
    const way = toward(this, to);
    this.heading = turnToward(this.heading, way, 7 * dt); this.speed = metres / Math.max(dt, 1e-4);
    Object.assign(this, this.inPool(ahead(this, way, metres), 0.8));
  }
  /** In the water at the edge of a slab, as near to somebody as it gets. */
  private beside(i: number, o: Spot): Spot {
    const q = this.own(o), mid = this.own(this.middle(i)), s = SLABS[i]; let best: Spot = mid, least = Infinity;
    for (let k = 0; k < s.length; k++) {
      const [ax, az] = s[k], [bx, bz] = s[(k + 1) % s.length], long = Math.hypot(bx - ax, bz - az), nx = (bz - az) / long, nz = -(bx - ax) / long;
      for (const t of [0.3, 0.5, 0.7]) {
        const e = { x: lerp(ax, bx, t) + nx * 1.1, z: lerp(az, bz, t) + nz * 1.1 };
        if (outside(POOL, e.x, e.z) > -0.7) continue;
        const cost = apart(e, q) + apart(e, this.own(this)) * 0.25;
        if (cost < least) { least = cost; best = e; }
      }
    }
    return this.at(best);
  }
  /** On a slab, toward somebody, with room for all of him. */
  private inland(i: number, o: Spot): Spot { return this.onto(i, { x: lerp(this.middle(i).x, o.x, 0.45), z: lerp(this.middle(i).z, o.z, 0.45) }, 1.9); }
  /** A slab to leap onto: not the player's, and not across the pool. */
  private boards(on: number, central: boolean): number {
    const p = this.world.player, others = this.standing.filter((i) => i !== on), far = (i: number) => Math.abs(apart(this.middle(i), p) - 8.5) + (central ? apart(this.middle(i), this.rink) * 0.6 : this.world.rng() * 4);
    return others.length ? others.reduce((best, i) => (far(i) < far(best) ? i : best)) : on;
  }

  // ---- getting about

  private goTo(dt: number, to: Spot, top: number): number {
    const left = apart(this, to);
    if (left > 0.2) this.heading = turnToward(this.heading, toward(this, this.round(to)), BEAR.turn * dt);
    const off = Math.abs(angleDelta(this.heading, toward(this, to)));
    this.walk(dt, left > 0.3 ? Math.min(top, left * 4) * clamp(1.3 - off * 0.6, 0.25, 1) : 0);
    return left;
  }
  /** Round an iceberg or a trestle that stands in the way. */
  private round(to: Spot): Spot {
    const way = toward(this, to), far = apart(this, to);
    for (const o of [...this.bergs.filter((b) => b.up), ...RINK.trestles.map((t) => this.at(t))]) {
      const d = apart(this, o), wide = RINK.berg + BEAR.radius + 0.2;
      if (d > far || d > 7 || offLine(o, this, ahead(this, way, Math.min(far, 7))) > wide) continue;
      const side = angleDelta(toward(this, o), way) >= 0 ? 1 : -1;
      return ahead(o, toward(this, o) + (side * Math.PI) / 2, wide + 0.6);
    }
    return to;
  }
  private walk(dt: number, want: number): void {
    this.speed += clamp(want - this.speed, -BEAR.brakes * dt, BEAR.gains * dt);
    let o = this.inPool(ahead(this, this.heading, this.speed * dt));
    for (const b of [...this.bergs.filter((e) => e.up), ...RINK.trestles.map((t) => this.at(t))]) { const least = RINK.berg + BEAR.radius * 0.75; if (apart(b, o) < least) o = ahead(b, toward(b, o), least); }
    const was = this.gait, now = this.gait + (this.speed * dt) / BEAR.stride;
    // One foot after the other comes down.
    for (let i = 0; i < 4; i++) { const at = i / 4; if (this.speed > 0.4 && Math.floor(now - at) > Math.floor(was - at)) this.world.events.push({ type: 'bearStep', foot: i, force: clamp(this.speed / BEAR.run, 0.3, 1), x: this.x, z: this.z }); }
    this.x = o.x; this.z = o.z;
  }
  private trestle(i: number): Spot { return this.at(RINK.trestles[i]); }

  // ---- what he does

  private strike(damage: number, knock: number, from: Spot = this): void {
    if (this.struck) return;
    const got = this.world.bossStrike(this.zombie, damage, knock, from);
    if (got === 'hit') this.struck = true;
    this.dodged ||= got === 'missed';
  }

  private perform(act: Doing, dt: number): void {
    const { world } = this, p = world.player, over = this.lasts > 0 && this.actTime >= this.lasts, { actPhase: phase, t } = this;
    const face = (rate = BEAR.turn) => { this.heading = turnToward(this.heading, this.way, rate * 1.7 * dt); };
    const track = (rate: number, until: number) => { if (phase === 'windup' && t < until && !p.dead) this.way = turnToward(this.way, toward(this, p), rate * dt); };
    if (act !== 'slide' && act !== 'maul') this.speed = 0;
    switch (act) {
      case 'maul': case 'club': {
        const { damage, reach, arc, knock } = BEAR_ATTACKS[act];
        track(3.6, 0.7); face();
        if (phase !== 'hit') { this.speed = 0; break; }
        if (act === 'maul') { const { lunge } = BEAR_ATTACKS.maul; this.speed = lunge / BEAR_ACTS.maul.hit; const to = ahead(this, this.way, Math.min(this.speed * dt, Math.max(0, apart(this, p) - 2.2))); Object.assign(this, this.perch >= 0 ? this.onto(this.perch, to, 1.4) : this.inPool(to)); }
        // Left, then right: each is a blow of its own.
        const swipe = t < 0.5 ? 0 : 1, k = (t * 2) % 1;
        if (swipe !== this.ringed) { this.ringed = swipe; this.struck = this.dodged = false; if (swipe) { world.events.push({ type: 'bearHit', act, x: this.x, z: this.z }); if (!p.dead) this.way = turnToward(this.way, toward(this, p), 0.6); } }
        if (k > 0.2 && k < 0.8 && !this.dodged && apart(this, p) < reach + PLAYER.radius && Math.abs(angleDelta(this.way, toward(this, p))) < arc * DEG) this.strike(damage, knock);
        if (act === 'club') this.bergs.forEach((b, i) => { if (b.up && apart(this, b) < reach - 0.4 && Math.abs(angleDelta(this.way, toward(this, b))) < 1.1) this.breakBerg(i); });
        break;
      }
      case 'hurl':
        if (phase === 'windup') { this.way = turnToward(this.way, toward(this, p), 5 * dt); face(); }
        if (phase === 'windup' && over) this.hurl();
        break;
      case 'fetch': if (phase === 'windup' && over && this.lion.state === 'lies') { this.lion.state = 'jaws'; } break;
      case 'breath': this.breathe(dt, over); if (this.act !== 'breath') return; break;
      case 'smash':
        face();
        if (phase === 'windup' && over) { this.breakBerg(this.berg); const { damage, radius, knock } = BEAR_ATTACKS.smash, at = this.bergs[this.berg]; if (at && apart(at, p) < radius + PLAYER.radius) this.strike(damage, knock, this); }
        break;
      case 'slide': this.slide(dt, over); if (this.act !== 'slide' || phase === 'hit') return; break;
      case 'stunned': case 'tangled': break;
      case 'dive': if (this.plunge(dt, over)) return; break;
      case 'ram':
        this.heading = turnToward(this.heading, this.way, 5 * dt);
        if (phase === 'windup' && over) { this.breakBridge(false); return; }
        break;
      case 'hang': this.reach(); break;
      case 'burst':
        if (phase === 'windup' && over) {
          this.zombie.under = false;
          const { damage } = BEAR_ATTACKS.burst, there = this.slabAt(p) === this.slab;
          if (there && !p.roll) this.strike(damage, 0);
          this.breakSlab(this.slab);
          world.events.push({ type: 'bearBursts', x: this.x, z: this.z, radius: 3 });
        }
        if (phase === 'recover') { this.heading = turnToward(this.heading, toward(this, p), 1.6 * dt); if (over) { this.sink(); return; } }
        break;
      case 'board': case 'pounce': if (this.leap(act, over)) return; break;
      case 'roar':
        this.heading = turnToward(this.heading, toward(this, p), 3 * dt);
        if (phase === 'windup' && over) this.enrage();
        break;
      case 'slam':
        this.heading = turnToward(this.heading, toward(this, p), 2 * dt);
        if (phase === 'windup' && over) this.ringed = 0;
        if (phase !== 'windup') { const done = (phase === 'hit' ? 0 : BEAR_ACTS.slam.hit) + this.actTime; while (this.ringed < BEAR_ATTACKS.slam.rings && done >= this.ringed * BEAR_ATTACKS.slam.again) { this.ringed++; this.rings.push({ x: this.x, z: this.z, r: 1.6, struck: false, dodged: false }); world.events.push({ type: 'iceRing', x: this.x, z: this.z }); } }
        break;
    }
    if (!over) return;
    if (phase === 'windup') { this.next('hit'); if (act === 'maul' || act === 'club') this.ringed = 0; }
    else if (phase === 'hit') this.next('recover');
    else this.rest();
  }

  // ---- the lion

  private hurl(): void {
    const { leads, flight } = BEAR_ATTACKS.hurl, p = this.world.player, { lion } = this;
    if (lion.state !== 'jaws') return;
    lion.state = 'flies'; lion.age = 0; lion.from = this.jaws; lion.to = this.inPool({ x: p.x + p.vx * leads * flight, z: p.z + p.vz * leads * flight }, 1);
    this.wait('fetch');
  }
  /** Lets go of it to use his mouth for something else. */
  private drop(): void { const { lion } = this; if (lion.state !== 'jaws') return; lion.state = 'lies'; lion.y = 0; Object.assign(lion, this.inPool(ahead(this, this.heading + 0.5, 2.8), 1)); this.waits.fetch = Math.max(this.waits.fetch, 4); this.world.events.push({ type: 'lionLands', x: lion.x, z: lion.z, radius: 0 }); }
  private flyLion(dt: number): void {
    const { lion, world } = this, { flight, high, radius, damage, knock } = BEAR_ATTACKS.hurl, p = world.player;
    if (lion.state !== 'flies') return;
    lion.age += dt;
    const k = clamp(lion.age / flight, 0, 1);
    lion.x = lerp(lion.from.x, lion.to.x, k); lion.z = lerp(lion.from.z, lion.to.z, k); lion.y = 1.6 * (1 - k) + 4 * high * k * (1 - k); lion.way += 7 * dt;
    if (k < 1) return;
    lion.state = 'lies'; lion.y = 0;
    this.bergs.forEach((b, i) => { if (b.up && apart(b, lion) < radius + 0.4) this.breakBerg(i); });
    world.events.push({ type: 'lionLands', x: lion.x, z: lion.z, radius });
    if (this.alive && apart(lion, p) < radius + PLAYER.radius) world.bossStrike(this.zombie, damage, knock, lion);
  }

  // ---- his breath

  /** Which way it blows right now. */
  get wind(): number { return this.way + this.side * (this.t - 0.5) * BEAR_ATTACKS.breath.sweep * DEG; }
  /** An iceberg between his jaws and a spot, or -1. */
  cover(o: Spot): number { const from = this.jaws; return this.bergs.findIndex((b) => b.up && apart(from, b) < apart(from, o) && offLine(b, from, o) < RINK.berg * 0.95); }
  private breathe(dt: number, over: boolean): void {
    const { arc, long, every, ice, damage } = BEAR_ATTACKS.breath, { world } = this, p = world.player;
    if (this.actPhase === 'windup') {
      if (this.t < 0.75) this.way = turnToward(this.way, toward(this, p), 3 * dt);
      this.heading = turnToward(this.heading, this.way - this.side * 0.5 * BEAR_ATTACKS.breath.sweep * DEG * this.t, 5 * dt);
      this.tick = 0;
      return;
    }
    if (this.actPhase === 'hit') {
      const way = this.wind, from = this.jaws, d = apart(from, p);
      this.heading = way;
      if ((this.tick -= dt) <= 0 && !p.dead && d < long && Math.abs(angleDelta(way, toward(from, p))) < arc * DEG + PLAYER.radius / Math.max(1, d)) {
        const kept = this.cover(p);
        if (kept >= 0) this.berg = kept;
        else { this.tick = every; if (p.roll) { if (!this.dodged) { this.dodged = true; world.bossCards.dodged(); } } else world.damagePlayer(damage * world.bossCards.taken(), { ice: ice * world.bossCards.taken() }, true); }
      }
      return;
    }
    if (!over) return;
    // Whatever kept it off the player does not stand for long.
    const { berg } = this;
    this.rest();
    if (berg < 0 || !this.bergs[berg].up) { this.berg = -1; return; }
    if (this.broken) { this.slab = this.slabAt(this.bergs[berg]); this.way = toward(this, this.bergs[berg]); this.to = this.onto(this.slab, this.bergs[berg], 1.4); this.berg = -1; this.begin('pounce'); return; }
    this.wants = 'smash'; this.since = 0;
  }

  // ---- on his belly over the ice

  /** The lane of his slide, while he is about to or does. */
  get lane(): { from: Spot; to: Spot; k: number } | null { return this.act === 'slide' && this.actPhase !== 'recover' ? { from: { x: this.x, z: this.z }, to: ahead(this, this.way, this.stops(this.way).far), k: this.actPhase === 'hit' ? 1 : this.t } : null; }
  /** What he would run into that way, and how far off it is. */
  private stops(way: number): { far: number; what: 'wall' | 'trestle' | 'berg'; i: number } {
    const q = this.own(this); let far = toEdge(POOL, ...Object.values(into(POOL, q.x, q.z, 0.05)) as [number, number], Math.sin(way), Math.cos(way)) - 1.9, what: 'wall' | 'trestle' | 'berg' = 'wall', i = -1;
    const look = (o: Spot, r: number, name: 'trestle' | 'berg', k: number) => { const d = apart(this, o), along = d * Math.cos(angleDelta(way, toward(this, o))), off = d * Math.abs(Math.sin(angleDelta(way, toward(this, o)))); if (along > 0 && off < r + 1 && along - r - 1.4 < far) { far = Math.max(0, along - r - 1.4); what = name; i = k; } };
    RINK.trestles.forEach((o, k) => look(this.at(o), RINK.trestle, 'trestle', k));
    this.bergs.forEach((o, k) => { if (o.up) look(o, RINK.berg, 'berg', k); });
    return { far, what, i };
  }
  private slide(dt: number, over: boolean): void {
    const { damage, speed, turns, locks, late, wide, knock, brakes } = BEAR_ATTACKS.slide, { world } = this, p = world.player, d = apart(this, p), off = angleDelta(this.way, toward(this, p));
    if (this.actPhase === 'windup') {
      if (this.t < 0.72) this.way = turnToward(this.way, toward(this, p), 3.4 * dt);
      this.heading = turnToward(this.heading, this.way, BEAR.turn * 2 * dt); this.speed = 0;
      if (over) { this.heading = this.way; this.fooled = this.brakes = false; this.next('hit'); this.lasts = 0; }
      return;
    }
    if (this.actPhase === 'recover') { this.speed = 0; return; }
    const front = Math.abs(off) < Math.PI / 2;
    if (front && !this.fooled && !this.brakes) {
      if (p.roll && !this.rolling && d < late) this.fooled = true;
      else if (d > locks) this.way = turnToward(this.way, toward(this, p), turns * dt);
    }
    const ahead_ = this.stops(this.way);
    if (!this.fooled && !this.brakes && (!front || (ahead_.what !== 'berg' && ahead_.far < brakes + 0.5))) this.brakes = true;
    this.speed = this.brakes ? Math.max(0, this.speed - (speed * speed) / (2 * brakes) * dt) : Math.min(speed, this.speed + 70 * dt);
    this.heading = this.way;
    const step = this.speed * dt;
    if (!this.dodged && d < wide + 1.6 + PLAYER.radius && offLine(p, ahead(this, this.way, -1.5), ahead(this, this.way, 2)) < wide + PLAYER.radius) this.strike(damage, knock);
    if (step >= ahead_.far) {
      Object.assign(this, ahead(this, this.way, ahead_.far));
      this.speed = 0;
      this.hitsInto(ahead_.what, ahead_.i);
      return;
    }
    Object.assign(this, ahead(this, this.way, step));
    if (this.brakes && this.speed <= 0.3) this.next('recover');
  }
  private hitsInto(what: 'wall' | 'trestle' | 'berg', i: number): void {
    const fooled = this.fooled;
    this.world.events.push({ type: 'bearCrashes', what, x: this.x, z: this.z });
    if (what === 'berg') this.breakBerg(i);
    if (what === 'trestle' && RINK.weak.includes(i as 1 | 2)) {
      this.blows[i - 1]++;
      if (this.share <= BEAR.loose || this.blows[i - 1] > 1) { this.breakBridge(true); return; }
      this.world.events.push({ type: 'trestleCracks', i, ...this.trestle(i) });
    }
    if (!fooled && what === 'berg') { this.next('recover'); return; }
    this.stun(BEAR_ACTS.stunned.hit);
  }
  private stun(seconds: number): void { this.begin('stunned'); this.actPhase = 'hit'; this.lasts = seconds; this.world.events.push({ type: 'bearStunned', seconds, x: this.x, z: this.z }); }

  // ---- under the ice

  /** Where he is about to come up. */
  private plunge(dt: number, over: boolean): boolean {
    const { world } = this, p = world.player, { least, most, still, warns } = BEAR_ATTACKS.dive;
    if (this.actPhase === 'windup') {
      if (over) this.sink();
      return true;
    }
    if (this.actPhase === 'recover') { if (over) this.rest(); return true; }
    this.lasts = 0;
    if (this.settled < 0) {
      const d = apart(this, p);
      this.steer(p, Math.min(d, BEAR.glides * dt), dt);
      if ((this.actTime > least && d < 1.2 && Math.hypot(p.vx, p.vz) < still) || this.actTime > most) {
        this.settled = 0;
        if (d > 3) Object.assign(this, this.inPool(p));
        world.events.push({ type: 'iceBulges', x: this.x, z: this.z, seconds: warns });
      }
      return true;
    }
    this.speed = 0;
    if ((this.settled += dt) >= warns) this.emerge();
    return true;
  }
  /** Down through the ice, or off a slab. On broken ice he stays there until he has picked his next blow. */
  private sink(): void {
    this.zombie.under = true;
    if (this.actPhase === 'windup' && !this.broken) this.holes.push({ x: this.x, z: this.z, age: 0 });
    this.world.events.push({ type: 'bearDives', x: this.x, z: this.z });
    this.perch = -1;
    if (this.broken) { this.rest(); return; }
    this.next('hit'); this.settled = -1;
  }
  private emerge(): void {
    const { damage, radius, knock } = BEAR_ATTACKS.dive, p = this.world.player;
    this.zombie.under = false; this.struck = this.dodged = false; this.settled = -1;
    this.holes.push({ x: this.x, z: this.z, age: 0 });
    this.bergs.forEach((b, i) => { if (b.up && apart(b, this) < 2.4) this.breakBerg(i); });
    this.world.events.push({ type: 'bearBursts', x: this.x, z: this.z, radius });
    if (apart(this, p) < radius + PLAYER.radius) this.strike(damage, knock);
    this.act = 'dive'; this.next('recover');
  }

  // ---- on broken ice

  private reach(): void {
    const { damage, reach, arc, knock } = BEAR_ATTACKS.hang, p = this.world.player, { t } = this;
    if (this.actPhase === 'windup') { this.way = turnToward(this.way, toward(this, p), 0.03); this.heading = this.way; if (t > 0.35) this.zombie.under = false; return; }
    if (this.actPhase === 'hit') { if (t > 0.3 && t < 0.8 && !this.dodged && apart(this, p) < reach + PLAYER.radius && Math.abs(angleDelta(this.way, toward(this, p))) < arc * DEG) this.strike(damage, knock); return; }
    if (this.actTime >= this.lasts - 1e-9) { this.sink(); }
  }
  /** Out of the water onto a slab, or from one slab to the player's. */
  private leap(act: 'board' | 'pounce', over: boolean): boolean {
    const { t, world } = this, p = world.player;
    if (this.actPhase === 'windup') {
      if (act === 'pounce') { this.heading = turnToward(this.heading, toward(this, this.to), 0.12); if (t < 0.6 && this.berg < 0 && this.slab === this.slabAt(p)) this.to = this.inland(this.slab, p); }
      if (!over) return true;
      if (this.smashed[this.slab]) { this.sink(); return true; }
      this.from = { x: this.x, z: this.z }; this.heading = this.way = toward(this, this.to); this.next('hit'); this.zombie.under = false; this.perch = -1;
      return true;
    }
    if (this.actPhase === 'recover') { if (over) this.rest(); return true; }
    this.x = lerp(this.from.x, this.to.x, t); this.z = lerp(this.from.z, this.to.z, t);
    if (!over) return true;
    this.perch = this.slab;
    if (act === 'board') this.turns = this.anger === 3 ? 3 : 2;
    const { damage, radius, knock } = BEAR_ATTACKS.pounce;
    this.bergs.forEach((b, i) => { if (b.up && apart(b, this) < 2.9) this.breakBerg(i); });
    world.events.push({ type: 'bearLands', x: this.x, z: this.z, radius });
    if (apart(this, p) < radius + PLAYER.radius) this.strike(damage, knock);
    this.next('recover');
    return true;
  }
  private runRings(dt: number): void {
    const { speed, thick, damage, ice } = BEAR_ATTACKS.slam, { world } = this, p = world.player;
    for (const r of this.rings) {
      r.r += speed * dt;
      if (r.struck || r.dodged || Math.abs(apart(r, p) - r.r) > thick / 2 + PLAYER.radius) continue;
      const got = world.bossStrike(this.zombie, damage, 0, r);
      if (got === 'hit') { r.struck = true; p.invulnerable = 0; world.damagePlayer(0, { ice }, true); p.invulnerable = PLAYER.hurtInvulnerability; }
      if (got === 'missed') r.dodged = true;
    }
    this.rings = this.rings.filter((r) => r.r < 30);
  }
  private enrage(): void {
    const { world } = this, on = this.slabAt(world.player);
    this.anger = 3; this.floor = 0;
    while (this.bared < PLATES.many) this.shed(false);
    world.events.push({ type: 'bearRoar', why: 'rage', x: this.x, z: this.z });
    // The roar breaks what is farthest from both of them.
    const far = this.standing.filter((i) => i !== on && i !== this.perch).sort((a, b) => apart(this.middle(b), world.player) - apart(this.middle(a), world.player));
    // Whatever is left must still be one way across.
    for (const i of far) if (this.standing.length > FLOES[1] + 1 && this.linked(i)) this.breakSlab(i);
    Object.assign(this.waits, { burst: 9, breath: 6, slam: 0 });
    this.turns = 2;
  }
  /** Whether the slabs left without this one can all be reached from each other by jumping. */
  private linked(but: number): boolean {
    const left = this.standing.filter((i) => i !== but), seen = new Set([left[0]]), todo = [left[0]];
    while (todo.length) { const i = todo.pop()!; for (const k of left) if (!seen.has(k) && this.gap(i, k) < HOP.far - 2.4) { seen.add(k); todo.push(k); } }
    return seen.size === left.length;
  }
  /** Metres of water between two slabs. */
  private gap(a: number, b: number): number {
    let least = Infinity;
    for (const [x, z] of SLABS[a]) { const o = into(SLABS[b], x, z, 0); least = Math.min(least, Math.hypot(o.x - x, o.z - z)); }
    for (const [x, z] of SLABS[b]) { const o = into(SLABS[a], x, z, 0); least = Math.min(least, Math.hypot(o.x - x, o.z - z)); }
    return least;
  }

  // ---- the bridge

  /** It gives way. `caught` if he lies in it, else he gets out from under it in time. */
  private breakBridge(caught: boolean): void {
    this.anger = 1; this.crash = 0; this.caught = caught; this.holes = []; this.rings = [];
    this.drop();
    this.begin('tangled'); this.actPhase = 'hit'; this.lasts = 0; this.speed = 0;
    this.world.events.push({ type: 'crashBeat', beat: 'gives', caught, x: this.x, z: this.z });
    this.fell = { x: this.x, z: this.z };
  }
  /** Where the front of the engine is, in metres from the middle, and how deep it has gone. */
  engine(): { x: number; sunk: number } | null {
    const { comes, meets, ends } = BEAR_CRASH, t = this.crash, at = this.caught ? this.own(this.fell).x - 1 : 1.5;
    if (t < comes) return null;
    if (t < meets) return { x: lerp(-RINK.bridge.to, at, (t - comes) / (meets - comes)), sunk: 0 };
    const k = clamp((t - meets) / (ends - meets), 0, 1);
    return { x: at + 5 * (1 - (1 - k) ** 2), sunk: k };
  }
  private runCrash(dt: number): void {
    const { world, crash: was } = this, p = world.player, now = (this.crash += dt), C = BEAR_CRASH, at = (t: number) => was < t && now >= t;
    this.actTime += dt;
    if (!this.caught && at(0.5)) { this.zombie.under = true; world.events.push({ type: 'bearDives', x: this.x, z: this.z }); }
    for (const beat of ['whistle', 'sags', 'comes', 'meets', 'cracks', 'breaks'] as const) if (at(C[beat])) world.events.push({ type: 'crashBeat', beat, caught: this.caught, x: beat === 'comes' ? this.rink.x - RINK.bridge.to : this.fell.x, z: this.rink.z + RINK.bridge.z });
    const front = this.engine(), q = this.own(p);
    if (front && !this.struck && now < C.breaks && !p.dead && Math.abs(q.z - RINK.bridge.z) < C.wide && q.x < front.x + 1 && q.x > front.x - 15) this.strike(C.damage, 16, { x: p.x - 1, z: this.rink.z + RINK.bridge.z - 3 });
    if (at(C.meets) && this.caught) {
      this.anger = 2;
      // Its armour goes with it: every plate on the side it hits.
      for (let i = 0; i < 3 && this.bared < PLATES.many - 2; i++) this.shed(false);
      world.harmBoss(this.zombie, this.zombie.fullHealth * C.harms, {});
    }
    if (this.caught && now > C.meets) { const k = clamp((now - C.meets) / 1.2, 0, 1); this.x = this.fell.x + 4 * (1 - (1 - k) ** 2); if (at(C.breaks)) this.zombie.under = true; }
    if (at(C.breaks)) {
      this.anger = 2; this.broken = true; this.floor = BEAR.rages;
      if (this.lion.state !== 'gone') this.lion.state = 'gone';
      const i = this.slabAt(p), own = this.own(p);
      if (outside(SLABS[i], own.x, own.z) > -EDGE && !p.roll?.leap) this.fling();
      for (const o of world.pickups) { const s = this.slabAt(o), e = this.own(o); if (outside(POOL, e.x, e.z) < 0.5 && outside(SLABS[s], e.x, e.z) > -0.3) Object.assign(o, this.onto(s, o, 0.8)); }
    }
    if (now < C.ends) return;
    this.crash = -1; this.zombie.under = true; this.perch = -1;
    Object.assign(this.waits, { burst: BEAR_ATTACKS.burst.first, breath: 7 });
    this.rest(); this.side = 1;
  }

  // ---- what hurts him

  /** Called by the world: what gets through his ice of a hit. `fire` is the part of it that burns. */
  takes(damage: number, fire: number): number {
    const { act } = this, open = act === 'stunned' ? OPEN.stunned : act === 'tangled' ? OPEN.tangled : this.shows ? OPEN.heart : this.anger === 3 ? OPEN.rage : 1;
    const kept = this.daze ? 0 : PLATES.keeps * (1 - this.bared / PLATES.many);
    if (this.phase === 'fight' && this.bared < PLATES.many) {
      this.plate -= damage + fire * (PLATES.melts - 1);
      if (this.plate <= 0) this.shed(fire > damage * 0.5);
    }
    return damage * (1 - kept) * open;
  }
  private shed(melted: boolean): void { this.plate = PLATES.health; this.world.events.push({ type: 'plateBreaks', i: this.bared++, melted, x: this.x, z: this.z }); }
  /** His health stops where the next part of the fight begins. */
  guard(z: Zombie): void { if (z === this.zombie && this.alive) z.health = Math.max(z.health, this.floor * z.fullHealth); }

  // ---- what the player should look out for

  get dangers(): BearDanger[] {
    const out: BearDanger[] = [], { dive, hurl, pounce, smash } = BEAR_ATTACKS, S = BEAR_SCENE;
    if (this.settled >= 0) out.push({ x: this.x, z: this.z, radius: dive.radius, k: clamp(this.settled / (this.phase === 'enter' ? S.bursts - S.free : dive.warns), 0, 1), what: 'burst' });
    if (this.lion.state === 'flies') out.push({ ...this.lion.to, radius: hurl.radius, k: this.lion.age / hurl.flight, what: 'lion' });
    if (this.act === 'pounce' && this.actPhase !== 'recover') out.push({ ...this.to, radius: pounce.radius, k: this.actPhase === 'windup' ? this.t * 0.5 : 0.5 + this.t * 0.5, what: 'pounce' });
    if (this.act === 'smash' && this.actPhase === 'windup' && this.bergs[this.berg]) out.push({ x: this.bergs[this.berg].x, z: this.bergs[this.berg].z, radius: smash.radius, k: this.t, what: 'smash' });
    return out;
  }
  /** The slab he is about to come up through, and how soon, 0 to 1. */
  get shakes(): { slab: number; k: number } | null { return this.act === 'burst' && this.actPhase === 'windup' ? { slab: this.slab, k: this.t } : null; }

  /** Whether something of his would hurt the player within some seconds if they stayed where they are. */
  threatens(within: number): boolean {
    const p = this.world.player, own = within * this.rate, left = this.lasts - this.actTime, d = apart(this, p), off = Math.abs(angleDelta(this.way, toward(this, p)));
    if (!this.alive || this.phase !== 'fight') return false;
    if (this.dangers.some((o) => o.k > 0.6 && apart(o, p) < o.radius + PLAYER.radius)) return true;
    if (this.rings.some((r) => { const far = apart(r, p) - r.r; return far > -0.3 && far < BEAR_ATTACKS.slam.speed * within + 0.5; })) return true;
    const soon = (this.actPhase === 'windup' && left < own) || (this.actPhase === 'hit' && !this.struck);
    switch (this.act) {
      case 'maul': case 'club': return soon && d < BEAR_ATTACKS[this.act].reach + 1 && off < BEAR_ATTACKS[this.act].arc * DEG;
      case 'hang': return soon && d < BEAR_ATTACKS.hang.reach + PLAYER.radius;
      case 'slide': return soon && off < 1.2 && offLine(p, this, ahead(this, this.way, BEAR_ATTACKS.slide.speed * own + 2)) < BEAR_ATTACKS.slide.wide + PLAYER.radius;
      case 'burst': return this.actPhase === 'windup' && left < own && this.slabAt(p) === this.slab;
      case 'breath': return this.actPhase === 'hit' && Math.abs(angleDelta(this.wind, toward(this, p))) < 0.4 && this.cover(p) < 0;
      default: return false;
    }
  }

  // ---- his end

  /** Called by the world when he has no health left. */
  fall(xp: number): void {
    if (!this.alive) return;
    this.phase = 'dying'; this.deadFor = 0; this.rings = []; this.zombie.under = false; this.settled = -1; this.perch = -1; this.speed = 0;
    this.act = 'move'; this.actPhase = 'windup'; this.actTime = 0; this.lasts = 0;
    this.fell = { x: this.x, z: this.z };
    this.world.events.push({ type: 'bearDied', x: this.x, z: this.z, xp }, { type: 'bearRoar', why: 'die', x: this.x, z: this.z });
  }
  private die(dt: number): void {
    const { world, deadFor: was } = this, p = world.player, now = (this.deadFor += dt), D = BEAR_DEATH, at = (t: number) => was < t && now >= t, rest = this.at(RINK.rest);
    for (const beat of ['rears', 'falls', 'still', 'bursts', 'takes'] as const) if (at(D[beat])) world.events.push({ type: 'bearBeat', beat, x: this.x, z: this.z });
    // Through whatever ice is left, to the glass.
    const k = clamp(now / D.rears, 0, 1), s = k * k * (3 - 2 * k), x = lerp(this.fell.x, rest.x, s), z = lerp(this.fell.z, rest.z, s);
    this.speed = dt > 0 ? Math.hypot(x - this.x, z - this.z) / dt : 0; this.x = x; this.z = z;
    this.gait = (this.gait + (this.speed * dt) / BEAR.stride) % 1;
    // He goes there, and turns round to the player for the last time.
    this.heading = turnToward(this.heading, now < D.rears * 0.72 && apart(this, rest) > 0.4 ? toward(this, rest) : 0, 4 * dt);
    if (at(D.still)) this.phase = 'dead';
    // Nothing stands up to that much water.
    if (at(D.takes)) for (const c of [...world.colliders]) world.dropCollider(c);
    if (now < D.takes || p.dead) { if (at(D.over)) world.beatLevel(); return; }
    // The flood runs out toward the camera and takes the player along.
    const strong = clamp((now - D.takes) / 0.8, 0, 1);
    p.roll = null; p.aiming = null; p.vx = 1.6 * strong; p.vz = 7 * strong;
    p.x += p.vx * dt; p.z += p.vz * dt;
    if (at(D.over)) world.beatLevel();
  }
}
