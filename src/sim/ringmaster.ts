import { PLAYER } from '../data/player';
import { BIGTOP, CANVAS, DAZED, RING_ACTS, RING_ATTACKS, RING_DEATH, RING_SCENE, RINGMASTER, ELEPHANT, type BigTop, type RingAct, type RingPhase } from '../data/ringmaster';
import { Elephant } from './elephant';
import { angleDelta, clamp, headingOf, lerp, turnToward } from './math';
import { offLine } from './ratking';
import type { LevelBoss } from './levelboss';
import type { World, Zombie } from './world';

export type Spot = { x: number; z: number };
type Doing = Exclude<RingAct, 'move'>;
type Clock = 'whip' | 'hoops' | 'hat' | 'cannon' | 'box';
export interface Hoop { x: number; z: number; way: number; /** Metres it has rolled. */ rolled: number; bounced: number; struck: boolean; dodged: boolean }
export interface Hat { state: 'worn' | 'out' | 'hangs' | 'back'; x: number; y: number; z: number; age: number; from: Spot; to: Spot; side: number; struck: boolean }
export interface TentPole { x: number; z: number; state: 'up' | 'falling' | 'down'; age: number; way: number; /** Middle of the canvas it brings down. */ canvas: Spot }
export interface MagicBox { x: number; z: number; /** 0 under the floor, 1 on it. */ up: number; /** 0 shut, 1 open. */ door: number; state: 'whole' | 'burst' | 'open'; holds: boolean }
export interface Rocket { from: Spot; to: Spot; /** Seconds since it left, below 0 before that. */ age: number }
/** Something comes down here. `k` goes to 1 as it does. */
export interface Danger { x: number; z: number; radius: number; k: number; what: 'cannon' | 'rocket' | 'canvas' }
export type CrowdMood = 'cheer' | 'boo' | 'gasp' | 'wild' | 'hush';

export const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);
export const toward = (a: Spot, b: Spot) => headingOf(b.x - a.x, b.z - a.z);
export const ahead = (o: Spot, way: number, metres: number): Spot => ({ x: o.x + Math.sin(way) * metres, z: o.z + Math.cos(way) * metres });
const DEG = Math.PI / 180;
/** Metres from his middle to the curb, and up here nobody can shoot him. */
const ROOM = 0.8, OUT_OF_REACH = 1.6;
/** Metres round the middle of a box nobody gets into, and seconds it takes to come up. */
const BOX_ROUND = 1.2, RISES = 0.6;
/** What the crowd needs to see before it says something, in points of health, and seconds until it does again. */
const STIRS = { player: 4, boss: 130, waits: 2.4 };

/** The boss of the amusement park. */
export class Ringmaster implements LevelBoss {
  x: number; y = 0; z: number; heading = Math.PI;
  phase: 'enter' | 'fight' | 'dying' | 'dead' = 'enter';
  act: RingAct = 'move'; actPhase: RingPhase = 'windup'; actTime = 0;
  /** Seconds since the opening began. */
  time = 0;
  speed = 0;
  /** 0 to 1 over a full stride. The left foot lands at 0 and the right one at 0.5. */
  gait = 0;
  /** 0 the whip, 1 the cannon, 2 on the elephant, 3 alone again. */
  anger = 0;
  /** Seconds since his health was gone. -1 before that. */
  deadFor = -1;
  aim: Spot;
  readonly zombie: Zombie;
  readonly hat: Hat;
  hoops: Hoop[] = []; rockets: Rocket[] = [];
  readonly boxes: MagicBox[];
  readonly poles: TentPole[];
  readonly cannonAt: Spot;
  /** What can be shot of the cannon and the boxes. */
  gear: { what: 'cannon' | 'box'; i: number; body: Zombie }[] = [];
  /** Which way the barrel points, how black it is, and how far the main pole is split, both 0 to 1. */
  barrel = Math.PI / 2; soot = 0; crack = 0;
  elephant: Elephant | null = null;
  riding = false;
  /** -1 the crowd boos, 1 it cheers. `hush` is how silent it is, 0 to 1. */
  mood = 0; hush = 0;
  private pause = 0.4;
  private readonly waits: Record<Clock, number>;
  private floor: number = RINGMASTER.cannon;
  private from: Spot & { y: number } = { x: 0, y: 0, z: 0 }; private to: Spot & { y: number } = { x: 0, y: 0, z: 0 };
  private cracks = 0; private side = 1; private stuck = 0; private detour = 0; private burns = 0;
  /** Pairs of boxes that change places one after the other, and where those two started. */
  private swaps: [number, number][] = []; private swapped = -1; private begun = -1; private starts: [Spot, Spot] = [{ x: 0, z: 0 }, { x: 0, z: 0 }];
  private seen = { player: 0, boss: 0, waits: 0 };

  constructor(private readonly world: World, readonly ring: BigTop) {
    const s = this.at(BIGTOP.stage), { whip, hoops, hat, cannon, box } = RING_ATTACKS;
    this.x = s.x; this.z = s.z;
    this.aim = { x: s.x, z: s.z + 4 };
    this.waits = { whip: whip.first, hoops: hoops.first, hat: hat.first, cannon: cannon.first, box: box.first };
    this.zombie = world.addZombie('ringmaster', this.x, this.z, 'chase');
    this.zombie.under = true;
    this.hat = { state: 'worn', x: this.x, y: 2.4, z: this.z, age: 0, from: s, to: s, side: 1, struck: false };
    this.boxes = BIGTOP.boxes.map((o) => ({ ...this.at(o), up: 0, door: 0, state: 'whole', holds: false }));
    this.poles = BIGTOP.poles.map((o) => { const p = this.at(o); return { ...p, state: 'up', age: 0, way: 0, canvas: ahead(p, toward(ring, p), CANVAS.out) }; });
    this.cannonAt = this.at(BIGTOP.cannon);
    this.seen = { player: world.player.health, boss: this.zombie.health, waits: 0 };
  }

  private at(p: Spot): Spot { return { x: this.ring.x + p.x, z: this.ring.z + p.z }; }
  /** Inside the curb. */
  private into(o: Spot, by = ROOM): Spot { const d = apart(this.ring, o), most = BIGTOP.radius - by; return d <= most ? { x: o.x, z: o.z } : ahead(this.ring, toward(this.ring, o), most); }
  /** Inside the curb and out of the fire. */
  private clear(o: Spot): Spot {
    o = this.into(o);
    for (const p of this.poles) if (p.state !== 'up' && apart(o, p.canvas) < CANVAS.radius + 0.6) o = ahead(p.canvas, toward(p.canvas, this.ring) + clamp(angleDelta(toward(p.canvas, this.ring), toward(p.canvas, o)), -1.2, 1.2), CANVAS.radius + 0.6);
    return this.into(o);
  }

  get alive(): boolean { return this.deadFor < 0; }
  /** Health left, 1 to 0, of him and his elephant together. */
  get share(): number { const { zombie: z } = this, big = this.elephant?.zombie, more = big ? Math.max(0, big.health) : this.anger < 2 ? ELEPHANT.health : 0; return clamp((Math.max(0, z.health) + more) / this.whole, 0, 1); }
  /** Health of the whole fight. */
  get whole(): number { return this.zombie.fullHealth + (this.elephant?.zombie.fullHealth ?? ELEPHANT.health); }
  /** Seconds into the opening, or -1. */
  get scene(): number { return this.phase === 'enter' ? this.time : -1; }
  /** The player can only watch. */
  get holds(): boolean { return this.phase === 'enter' && this.time < RING_SCENE.whole; }
  /** 0 to 1 through the part of what he does. */
  get t(): number { return this.act === 'move' || this.act === 'ride' ? 0 : clamp(this.actTime / (this.lasts || 1), 0, 1); }
  private get lasts(): number { return this.act === 'move' ? 0 : RING_ACTS[this.act][this.actPhase]; }
  /** Nobody can see him: in the cannon, or in a box. */
  get hidden(): boolean { return this.act === 'cannon' || (this.act === 'climb' && this.actPhase === 'recover' && this.t > 0.6) || (this.act === 'box' && this.actPhase === 'hit'); }
  /** For the music: he may come out any moment. */
  get tense(): boolean { return this.alive && this.hidden; }
  get daze(): boolean { return this.alive && (this.act === 'stunned' || this.act === 'sooty' || this.elephant?.act === 'stunned'); }
  /** Seconds since he whistled, until the elephant is through the curtain, or -1. */
  get calls(): number { return this.act !== 'call' ? -1 : this.actTime + (this.actPhase === 'windup' ? 0 : RING_ACTS.call.windup) + (this.actPhase === 'recover' ? RING_ACTS.call.hit : 0); }
  /** Burnt down so far, 1 to 0, or -1 while no fuse burns. */
  get fuse(): number { return this.act === 'cannon' && this.actPhase === 'windup' ? 1 - this.t : -1; }
  /** The boxes stand still, and one of them is his. */
  get asks(): boolean { return this.act === 'box' && this.actPhase === 'hit' && this.swapped >= this.swaps.length; }
  /** What the damage somebody takes is multiplied by. */
  takes(z: Zombie): number {
    if (z === this.elephant?.zombie) return this.elephant.act === 'stunned' ? DAZED : 1;
    if (z !== this.zombie) return 1;
    return (this.act === 'stunned' || this.act === 'sooty' ? DAZED : 1) * (this.hat.state !== 'worn' ? RING_ATTACKS.hat.takes : 1);
  }
  /** Where his whip cracks, while it is about to or does. */
  get line(): { from: Spot; to: Spot; k: number } | null {
    if (this.act !== 'whip' || this.actPhase === 'recover') return null;
    return { from: { x: this.x, z: this.z }, to: ahead(this, toward(this, this.aim), RING_ATTACKS.whip.long), k: this.actPhase === 'hit' ? 1 : this.t };
  }
  /** Where the tip of the whip is. */
  get lash(): (Spot & { y: number }) | null {
    if (this.act !== 'whip') return null;
    const { t, actPhase: part } = this, way = toward(this, this.aim), { long } = RING_ATTACKS.whip, back = { ...ahead(this, way + Math.PI, 1 + t * 2.4), y: this.y + 1.2 + t * 2.2 };
    if (part === 'windup') return back;
    if (part === 'hit') return { ...ahead(this, way, lerp(-3, long, t)), y: lerp(this.y + 3.2, 0.5, t) };
    return { ...ahead(this, way, lerp(long, 1, t * t)), y: 0.15 };
  }
  get dangers(): Danger[] {
    const out: Danger[] = [], { cannon, fireworks } = RING_ATTACKS;
    if (this.act === 'flight' && this.actPhase === 'hit') out.push({ ...this.aim, radius: cannon.radius, k: this.t, what: 'cannon' });
    for (const r of this.rockets) if (r.age >= 0) out.push({ ...r.to, radius: fireworks.radius, k: clamp(r.age / fireworks.flight, 0, 1), what: 'rocket' });
    for (const p of this.poles) if (p.state === 'falling') out.push({ ...p.canvas, radius: CANVAS.radius, k: clamp(p.age / CANVAS.falls, 0, 1), what: 'canvas' });
    return out;
  }
  get canvases(): Spot[] { return this.poles.flatMap((p) => (p.state === 'down' ? [p.canvas] : [])); }

  // ---- each step

  update(dt: number): void {
    const was = this.time;
    this.time += dt;
    this.topple(dt);
    this.burn(dt);
    if (!this.alive) { this.elephant?.update(dt); this.die(dt); this.place(); return; }
    if (this.phase === 'enter') { this.enter(was); this.place(); return; }
    const p = this.world.player, own = dt * (this.riding ? 1 : this.world.headPace(this.zombie));
    this.rollHoops(dt);
    this.flyHat(dt);
    this.shoot(dt);
    this.lift(dt);
    this.elephant?.update(dt);
    if (this.riding && this.elephant) this.sit(this.elephant);
    if (own > 0) {
      for (const id of Object.keys(this.waits) as Clock[]) this.waits[id] -= own;
      this.pause -= own;
      if (this.act === 'ride') this.ride(); else if (this.act !== 'move') this.perform(own); else if (p.dead) this.walk(own, 0); else this.prowl(own);
    } else this.speed = 0;
    this.place();
    this.touch();
    this.watch(dt);
  }

  private place(): void {
    const { zombie: z, hat } = this;
    z.x = this.x; z.z = this.z; z.heading = this.heading;
    z.under = this.alive && (this.phase === 'enter' || this.y > OUT_OF_REACH || this.hidden || this.riding || (this.act === 'box' && this.actPhase === 'windup' && this.t > 0.5));
    if (hat.state === 'worn') { hat.x = this.x; hat.y = this.y + 2.3; hat.z = this.z; }
    for (const g of this.gear) g.body.under = g.what === 'cannon' ? this.fuse < 0 : !this.asks || this.boxes[g.i].state !== 'whole';
  }
  private sit(e: Elephant): void { this.x = e.x; this.z = e.z; this.y = ELEPHANT.saddle; if (this.act === 'ride') this.heading = e.heading; }

  /** Nobody stands inside him, or inside a box. */
  private touch(): void {
    const p = this.world.player;
    if (p.dead) return;
    const out = (o: Spot, least: number) => { const d = apart(o, p) || 0.01; if (d >= least) return; p.x = o.x + ((p.x - o.x) / d) * least; p.z = o.z + ((p.z - o.z) / d) * least; this.world.unstick(p); };
    for (const b of this.boxes) if (b.up > 0.3) out(b, BOX_ROUND);
    if (!p.roll && this.y < 1 && !this.hidden && !this.riding) out(this, RINGMASTER.radius + PLAYER.radius);
  }

  // ---- the crowd

  private says(mood: CrowdMood): void {
    if (mood === 'cheer' || mood === 'wild') this.mood = 1;
    if (mood === 'boo') this.mood = -1;
    this.world.events.push({ type: 'crowd', mood, x: this.ring.x, z: this.ring.z });
  }
  /** It cheers when the player is hurt, and boos when he is. */
  private watch(dt: number): void {
    const { seen, world } = this, health = world.player.health, own = this.zombie.health + (this.elephant ? Math.max(0, this.elephant.zombie.health) : 0);
    this.mood *= Math.exp(-0.7 * dt);
    seen.waits -= dt;
    const lost = seen.player - health, his = seen.boss - own;
    if (lost < 0) seen.player = health;
    if (his < 0) seen.boss = own;
    if (seen.waits > 0 || (lost < STIRS.player && his < STIRS.boss)) return;
    this.says(lost >= STIRS.player ? 'cheer' : 'boo');
    this.seen = { player: health, boss: own, waits: STIRS.waits };
  }

  // ---- the opening

  private enter(was: number): void {
    const { world, time: now, x, z } = this;
    for (const beat of ['spot', 'turns', 'bows', 'hat', 'whispers', 'speaks', 'lights', 'whole'] as const) if (was < RING_SCENE[beat] && now >= RING_SCENE[beat]) { world.events.push({ type: 'ringScene', beat, x, z }); if (beat === 'lights') this.says('wild'); }
    this.aim = { x: world.player.x, z: world.player.z };
    this.heading = now < RING_SCENE.turns ? Math.PI : lerp(Math.PI, toward(this, world.player), clamp((now - RING_SCENE.turns) / 0.9, 0, 1));
    if (now < RING_SCENE.ends) return;
    this.phase = 'fight';
    this.seen.player = world.player.health;
    this.rest();
  }
  /** On to where the fight starts. */
  skip(): void { if (this.holds) this.time = Math.max(this.time, RING_SCENE.lights - 1e-6); }

  // ---- fighting

  private wait(id: Clock): void { const [a, b] = RING_ATTACKS[id].wait; this.waits[id] = lerp(a, b, this.world.rng()); }
  private next(phase: RingPhase): void { this.actPhase = phase; this.actTime = 0; }
  private rest(): void { this.act = this.riding ? 'ride' : 'move'; this.next('windup'); this.stuck = 0; const [a, b] = RINGMASTER.pause[this.anger]; this.pause = lerp(a, b, this.world.rng()); }
  private begin(act: Doing): void {
    this.act = act; this.next('windup'); this.stuck = 0;
    this.world.events.push({ type: 'ringWindup', act, x: this.x, z: this.z });
  }

  private prowl(dt: number): void {
    const { player: p, rng } = this.world, { waits, anger } = this, d = apart(this, p), worn = this.hat.state === 'worn', way = toward(this, p);
    this.y = 0;
    if (this.pause <= 0) {
      if (this.zombie.health <= this.zombie.fullHealth * this.floor + 1e-3 && anger < 2) {
        // The next act waits until his hat is back.
        if (worn) {
          this.anger++;
          if (this.anger === 2) { this.hoops = []; this.begin('call'); return; }
          this.floor = RINGMASTER.elephant;
        }
      } else if (anger === 1 && worn && waits.cannon <= 0) { this.wait('cannon'); this.leap({ ...this.cannonAt, y: BIGTOP.cannon.pivot + 1 }); this.begin('climb'); this.says('gasp'); return; }
      else if (anger === 1 && worn && waits.box <= 0) { this.wait('box'); this.conjure(); return; }
      else if (waits.hat <= 0 && worn && d > 3) { this.wait('hat'); this.begin('hat'); return; }
      else if (waits.hoops <= 0) { this.wait('hoops'); this.begin('hoops'); return; }
      if (waits.whip <= 0 && d < RING_ATTACKS.whip.long) { this.snap(); return; }
      this.pause = 0.12;
    }
    if (rng() < dt * 0.25) this.side = -this.side;
    const top = anger === 3 ? RINGMASTER.limp : 0, to = this.clear(ahead(p, toward(p, this) + 0.55 * this.side, RINGMASTER.keeps));
    const left = this.go(dt, to, top || (apart(this, to) > 4 ? RINGMASTER.run : RINGMASTER.walk));
    if (left < 1 || d < 7) this.heading = turnToward(this.heading, way, RINGMASTER.turn * 1.6 * dt);
  }

  /** From the saddle he only has his whip. */
  private ride(): void {
    const p = this.world.player, act = this.elephant?.act;
    if (this.pause > 0 || p.dead || (act !== 'walk' && act !== 'halt') || apart(this, p) > RING_ATTACKS.whip.long) return;
    this.pause = 3.4;
    this.snap();
  }

  private snap(): void { this.wait('whip'); this.cracks = RING_ATTACKS.whip.cracks[this.anger]; this.aim = { x: this.world.player.x, z: this.world.player.z }; this.begin('whip'); }
  private leap(to: Spot & { y: number }): void { this.from = { x: this.x, y: this.y, z: this.z }; this.to = to; }
  private arc(t: number, high: number): void { const { from, to } = this; this.x = lerp(from.x, to.x, t); this.z = lerp(from.z, to.z, t); this.y = lerp(from.y, to.y, t) + Math.sin(t * Math.PI) * high; }

  private perform(dt: number): void {
    const act = this.act as Doing, { world } = this, p = world.player;
    this.actTime += dt;
    const { t, actPhase: part } = this, way = toward(this, p), face = (rate: number, to = way) => { this.heading = turnToward(this.heading, to, rate * dt); };
    if (act === 'whip') {
      if (part === 'windup' && t < RING_ATTACKS.whip.locks && !p.dead) this.aim = { x: p.x, z: p.z };
      face(12, toward(this, this.aim));
      if (!this.riding) this.walk(dt, 0);
    } else if (act === 'hoops' || act === 'hat') { this.walk(dt, 0); face(9); }
    else if (act === 'climb') {
      this.speed = 0;
      if (part === 'windup') face(12, toward(this, this.to)); else if (part === 'hit') this.arc(t, 2.4); else { this.y = this.to.y - t; }
    } else if (act === 'cannon') {
      Object.assign(this, this.cannonAt); this.y = 1;
      this.barrel = turnToward(this.barrel, toward(this.cannonAt, p), 2.4 * dt);
      this.heading = this.barrel;
      this.aim = this.into(p);
    } else if (act === 'flight') {
      const { locks, high } = RING_ATTACKS.cannon;
      if (part === 'hit') { if (this.lasts - this.actTime > locks && !p.dead) { const to = this.into(p), k = 1 - Math.exp(-7 * dt); this.aim = { x: lerp(this.aim.x, to.x, k), z: lerp(this.aim.z, to.z, k) }; } this.to = { ...this.aim, y: 0 }; this.arc(t, high); this.heading = toward(this.from, this.to); }
      else this.walk(dt, 0);
    } else if (act === 'box') this.shuffle(dt, part, t);
    else if (act === 'call') this.summon(dt, part, t);
    else if (act === 'thrown') { this.speed = 0; if (part === 'hit') this.arc(t, 1.6); else { this.y = 0; face(3); } }
    else if (act === 'sooty') { this.speed = 0; if (part === 'windup') this.arc(t, 2.6); else this.y = 0; }
    else this.walk(dt, 0);
    if (this.act !== act || this.actPhase !== part || (act === 'box' && part === 'hit') || this.actTime < this.lasts) return;
    if (part === 'windup') { this.next('hit'); this.strike(act); }
    else if (part === 'hit') { this.land(act); if (this.act === act && this.actPhase === 'hit') this.next('recover'); }
    else if (act === 'climb') { this.begin('cannon'); this.arm(); }
    else { if (act === 'call') { this.riding = true; this.pause = 3; } if (!this.riding) world.unstick(this); this.rest(); }
  }

  /** The moment a windup is over. */
  private strike(act: Doing): void {
    const { world } = this, p = world.player, { whip, hoops, hat } = RING_ATTACKS;
    world.events.push({ type: 'ringHits', act, x: this.x, z: this.z });
    if (act === 'whip') {
      const to = ahead(this, toward(this, this.aim), whip.long);
      world.events.push({ type: 'whipCracks', ...to });
      if (offLine(p, this, to) < whip.wide + PLAYER.radius) world.bossStrike(this.zombie, whip.damage, whip.knock, this);
    }
    if (act === 'hoops') {
      const n = hoops.count[this.anger], way = toward(this, p);
      for (let i = 0; i < n; i++) { const a = way + (i - (n - 1) / 2) * hoops.fan * DEG; this.hoops.push({ ...ahead(this, a, 1.2), way: a, rolled: 0, bounced: 0, struck: false, dodged: false }); }
    }
    if (act === 'hat') {
      const o = this.hat, to = this.into(ahead(this, toward(this, p), Math.min(hat.far, apart(this, p) + hat.past)), 0.3);
      Object.assign(o, { state: 'out', x: this.x, y: 1.3, z: this.z, age: 0, from: { x: this.x, z: this.z }, to, side: world.rng() < 0.5 ? 1 : -1, struck: false });
      this.next('recover');
    }
    if (act === 'cannon') world.events.push({ type: 'cannonFires', ...this.cannonAt });
  }

  /** The moment a blow has landed. */
  private land(act: Doing): void {
    const { world } = this, p = world.player, { whip, cannon } = RING_ATTACKS;
    if (act === 'whip' && --this.cracks > 0 && !p.dead) { this.aim = { x: p.x, z: p.z }; this.next('windup'); this.actTime = RING_ACTS.whip.windup - whip.again; }
    if (act === 'cannon') {
      this.disarm();
      const mouth = ahead(this.cannonAt, this.barrel, BIGTOP.cannon.muzzle * 0.8);
      Object.assign(this, mouth); this.y = 2.6;
      this.leap({ ...this.aim, y: 0 }); this.act = 'flight'; this.next('hit');
    } else if (act === 'flight') {
      Object.assign(this, this.aim); this.y = 0;
      world.events.push({ type: 'ringLands', radius: cannon.radius, ...this.aim });
      if (apart(p, this.aim) < cannon.radius + PLAYER.radius) world.bossStrike(this.zombie, cannon.damage, cannon.knock, this.aim);
      world.unstick(this);
    } else if (act === 'thrown') { this.y = 0; world.unstick(this); }
  }

  // ---- hoops and the hat

  private rollHoops(dt: number): void {
    const { world } = this, p = world.player, { damage, fire, radius, thick, speed, bounces } = RING_ATTACKS.hoops;
    this.hoops = this.hoops.filter((h) => {
      const metres = speed * dt;
      Object.assign(h, ahead(h, h.way, metres)); h.rolled += metres;
      if (offLine(p, ahead(h, h.way, -radius), ahead(h, h.way, radius)) < thick / 2 + PLAYER.radius && !h.struck && !p.dead) {
        if (p.roll) { if (!h.dodged) { h.dodged = true; world.bossCards.dodged(); world.events.push({ type: 'hoopJumped', x: h.x, z: h.z }); } }
        else if (!h.dodged && world.bossStrike(this.zombie, damage, 4, ahead(h, h.way, -1)) === 'hit') { h.struck = true; world.damagePlayer(0, { fire: fire * world.bossCards.taken() }, true); }
      } else if (!p.roll) h.dodged = false;
      if (apart(this.ring, h) < BIGTOP.radius - radius * 0.7 || Math.abs(angleDelta(h.way, toward(this.ring, h))) > Math.PI / 2) return true;
      if (h.bounced++ < bounces) { h.way = toward(h, p) + (world.rng() - 0.5) * 0.35; h.struck = false; world.events.push({ type: 'hoopBounces', x: h.x, z: h.z }); return true; }
      world.events.push({ type: 'hoopOut', x: h.x, z: h.z });
      return false;
    });
  }

  private flyHat(dt: number): void {
    const { hat, world } = this, p = world.player, { damage, radius, speed, back, bow, hangs, knock } = RING_ATTACKS.hat;
    if (hat.state === 'worn') return;
    hat.age += dt;
    const { state } = hat;
    if (state === 'out') {
      const long = apart(hat.from, hat.to) || 0.1, k = clamp((hat.age * speed) / long, 0, 1), o = ahead(hat.from, toward(hat.from, hat.to), long * k);
      Object.assign(hat, ahead(o, toward(hat.from, hat.to) + Math.PI / 2, Math.sin(k * Math.PI) * bow * hat.side)); hat.y = 1.2;
      if (k >= 1) { hat.state = 'hangs'; hat.age = 0; hat.struck = false; }
    } else if (state === 'hangs') { if (hat.age > hangs) { hat.state = 'back'; hat.age = 0; hat.struck = false; } }
    else {
      const d = apart(hat, this), step = back * dt;
      if (d <= step + 0.4) { hat.state = 'worn'; world.events.push({ type: 'hatCaught', x: this.x, z: this.z }); return; }
      Object.assign(hat, ahead(hat, toward(hat, this), step));
    }
    if (!hat.struck && apart(hat, p) < radius + PLAYER.radius && world.bossStrike(this.zombie, damage, knock, hat) !== 'none') hat.struck = true;
  }

  // ---- the cannon

  private arm(): void { this.gear.push({ what: 'cannon', i: 0, body: this.target(this.cannonAt, RING_ATTACKS.cannon.health) }); }
  private disarm(): void { for (const g of this.gear) this.world.removeZombie(g.body); this.gear = []; }
  /** Something to shoot at. It counts as his, so that every gun and card works on it. */
  private target(at: Spot, health: number): Zombie { const z = this.world.addZombie('ringgear', at.x, at.z, 'chase'); z.health = z.fullHealth = health; z.under = true; return z; }

  /** Called by the world when the cannon or a box has no health left. */
  wreck(z: Zombie): void {
    const g = this.gear.find((o) => o.body === z), { world } = this;
    if (!g) return;
    this.gear = this.gear.filter((o) => o !== g);
    if (g.what === 'cannon') {
      // It blows up in his face, and stays whole.
      this.disarm();
      this.soot = 1;
      world.events.push({ type: 'cannonBackfires', ...this.cannonAt });
      Object.assign(this, ahead(this.cannonAt, this.barrel, 1)); this.y = 2.4;
      this.leap({ ...this.into(ahead(this.cannonAt, toward(this.cannonAt, this.ring), 4.6)), y: 0 });
      this.begin('sooty'); this.speed = 0;
      this.zombie.under = false;
      world.harmBoss(this.zombie, RING_ATTACKS.cannon.backfire, {});
      return;
    }
    const b = this.boxes[g.i];
    if (!b.holds) { this.pop(g.i); return; }
    this.reveal(b);
    world.events.push({ type: 'boxFound', x: b.x, z: b.z });
    this.begin('stunned'); this.speed = 0;
    world.unstick(this);
    this.zombie.under = false;
    world.harmBoss(this.zombie, RING_ATTACKS.box.found, {});
  }

  // ---- the vanishing boxes

  private conjure(): void {
    const { rng } = this.world, { swaps } = RING_ATTACKS.box;
    this.boxes.forEach((b, i) => Object.assign(b, this.at(BIGTOP.boxes[i]), { up: 0, door: 1, state: 'whole', holds: i === 1 }));
    this.swaps = []; this.swapped = 0; this.begun = -1;
    for (let i = 0, last = -1; i < swaps; i++) { let leave = Math.floor(rng() * 3) % 3; if (leave === last) leave = (leave + 1) % 3; last = leave; const [a, b] = [0, 1, 2].filter((n) => n !== leave); this.swaps.push(rng() < 0.5 ? [a, b] : [b, a]); }
    this.leap({ ...this.at(BIGTOP.boxes[1]), y: 0 });
    this.begin('box');
    this.says('gasp');
  }

  private shuffle(dt: number, part: RingPhase, t: number): void {
    const { world, boxes } = this, { swap, stands, health } = RING_ATTACKS.box, all = this.swaps.length;
    this.speed = 0;
    if (part === 'windup') {
      const k = clamp((t - 0.35) / 0.4, 0, 1);
      this.heading = turnToward(this.heading, k < 1 ? toward(this.from, this.to) : 0, 10 * dt);
      this.arc(k, 1.5);
      for (const b of boxes) b.door = 1 - clamp((t - 0.82) / 0.15, 0, 1);
      return;
    }
    if (part === 'recover') { this.y = 0; return; }
    if (this.swapped < all) {
      const i = Math.min(all, Math.floor(this.actTime / swap)), [a, b] = this.swaps[this.swapped];
      if (this.begun !== this.swapped) { this.begun = this.swapped; this.starts = [{ x: boxes[a].x, z: boxes[a].z }, { x: boxes[b].x, z: boxes[b].z }]; world.events.push({ type: 'boxesSwap', x: boxes[a].x, z: boxes[a].z }); }
      const [p, q] = this.starts, mid = { x: (p.x + q.x) / 2, z: (p.z + q.z) / 2 }, k = clamp(this.actTime / swap - this.swapped, 0, 1), turn = k * k * (3 - 2 * k) * Math.PI, r = apart(p, q) / 2;
      Object.assign(boxes[a], ahead(mid, toward(mid, p) + turn, r)); Object.assign(boxes[b], ahead(mid, toward(mid, q) + turn, r));
      if (i > this.swapped) {
        Object.assign(boxes[a], q); Object.assign(boxes[b], p); this.swapped++;
        if (this.swapped >= all) boxes.forEach((o, n) => this.gear.push({ what: 'box', i: n, body: this.target(o, health) }));
      }
    }
    const home = boxes.find((b) => b.holds)!;
    this.x = home.x; this.z = home.z; this.y = 0;
    if (this.actTime < all * swap + stands) return;
    // Nobody found him: he throws the door open, and the others go off.
    boxes.forEach((b, i) => { if (!b.holds && b.state === 'whole') this.pop(i); });
    this.reveal(home);
    world.events.push({ type: 'boxOpens', x: this.x, z: this.z });
    this.next('recover');
  }
  /** His own box opens, and the trick is over. */
  private reveal(b: MagicBox): void { this.disarm(); b.state = 'open'; this.x = b.x; this.z = b.z; this.y = 0; this.swapped = this.swaps.length; Object.assign(this, this.into(ahead(b, toward(b, this.world.player), BOX_ROUND + 0.5))); }
  /** A wrong one is full of fireworks. */
  private pop(i: number): void {
    const b = this.boxes[i], { world } = this, p = world.player, { rockets, every, spread, near, damage } = RING_ATTACKS.fireworks;
    b.state = 'burst';
    world.events.push({ type: 'boxBursts', i, x: b.x, z: b.z });
    if (apart(b, p) < near + PLAYER.radius) world.bossStrike(this.zombie, damage, 8, b);
    for (let n = 0; n < rockets; n++) this.rockets.push({ from: { x: b.x, z: b.z }, to: this.into(n ? ahead(p, world.rng() * Math.PI * 2, spread * (0.4 + 0.6 * world.rng())) : p, 0.4), age: -n * every });
  }
  private shoot(dt: number): void {
    const { world } = this, p = world.player, { flight, radius, damage, fire } = RING_ATTACKS.fireworks;
    this.rockets = this.rockets.filter((r) => {
      const was = r.age;
      r.age += dt;
      if (was < 0 && r.age >= 0) world.events.push({ type: 'rocketFlies', ...r.from });
      if (r.age < flight) return true;
      world.events.push({ type: 'rocketBursts', ...r.to });
      if (apart(r.to, p) < radius + PLAYER.radius && world.bossStrike(this.zombie, damage, 5, r.to) === 'hit') world.damagePlayer(0, { fire: fire * world.bossCards.taken() }, true);
      return false;
    });
  }
  /** The boxes come up, and sink once the trick is over. */
  private lift(dt: number): void {
    const on = this.act === 'box' && this.actPhase !== 'recover';
    for (const b of this.boxes) { b.up = clamp(b.up + (on ? dt : -dt) / RISES, 0, 1); if (b.state === 'open') b.door = Math.min(1, b.door + dt * 5); }
  }

  // ---- the elephant

  private summon(dt: number, part: RingPhase, t: number): void {
    const { world } = this, wait = this.at({ x: 2.6, z: -7 });
    if (part === 'windup') { this.walk(dt, 0); this.heading = turnToward(this.heading, 0, 8 * dt); return; }
    if (part === 'hit') {
      if (!this.elephant) { this.elephant = new Elephant(world, this); world.events.push({ type: 'elephantComes', x: this.ring.x, z: this.ring.z - BIGTOP.radius }); this.seen.boss = this.zombie.health + this.elephant.zombie.health; }
      if (this.go(dt, wait, RINGMASTER.run * 1.15) < 0.4) this.heading = turnToward(this.heading, toward(this, this.elephant), 8 * dt);
      this.leap({ x: this.elephant.x, y: ELEPHANT.saddle, z: this.elephant.z });
      return;
    }
    this.speed = 0;
    if (this.elephant) this.to = { x: this.elephant.x, y: ELEPHANT.saddle, z: this.elephant.z };
    this.arc(t, 1.4);
  }

  /** Called by the elephant as it runs into the main pole, which holds. */
  batter(): void { this.crack = Math.min(0.75, this.crack + 0.2); this.world.events.push({ type: 'poleCracks', ...this.at(BIGTOP.main) }); }
  /** One of the others goes down, and the canvas with it. */
  fell(i: number, way: number): void {
    const p = this.poles[i];
    if (p.state !== 'up') return;
    p.state = 'falling'; p.age = 0; p.way = way;
    this.world.removePost(p);
    this.world.events.push({ type: 'poleFalls', i, way, x: p.x, z: p.z });
  }
  private topple(dt: number): void {
    const { world } = this, p = world.player;
    for (const [i, o] of this.poles.entries()) {
      if (o.state !== 'falling' || (o.age += dt) < CANVAS.falls) continue;
      o.state = 'down';
      world.events.push({ type: 'canvasLands', i, ...o.canvas });
      if (this.alive && apart(p, o.canvas) < CANVAS.radius) world.bossStrike(this.zombie, CANVAS.damage, 0, o.canvas);
    }
  }
  /** Whether canvas burns here. */
  ablaze(p: Spot): boolean { return this.canvases.some((o) => apart(o, p) < CANVAS.radius - 0.2); }
  private burn(dt: number): void {
    const { world } = this, p = world.player;
    if ((this.burns -= dt) > 0 || !this.alive || p.dead || p.roll || !this.ablaze(p)) return;
    this.burns = CANVAS.every;
    const less = world.bossCards.taken();
    world.damagePlayer(CANVAS.burns * less, { fire: CANVAS.fire * less }, true);
  }

  /** Called by the world when the elephant has no health left: he is thrown off, and goes on alone. */
  dismount(): void {
    const { elephant: e, world } = this;
    if (!e) return;
    e.collapse();
    if (!this.riding) { Object.assign(this, { x: e.x, z: e.z }); this.y = ELEPHANT.saddle; }
    this.riding = false; this.anger = 3; this.floor = 0;
    this.leap({ ...this.clear(ahead(e, toward(e, this.ring), 4.5)), y: 0 });
    this.begin('thrown'); this.next('hit');
    this.waits.hat = 2.5; this.waits.hoops = 5; this.waits.whip = 0;
    this.says('boo');
    world.events.push({ type: 'elephantFalls', x: e.x, z: e.z });
  }

  // ---- his body

  /** Walks to a spot, and round what is in the way. Returns the metres left. */
  private go(dt: number, to: Spot, top: number): number {
    const goal = this.into(to), left = apart(this, goal), was = { x: this.x, z: this.z };
    this.detour = Math.max(0, this.detour - dt);
    const way = toward(this, goal) + (this.detour > 0 ? 1.3 * this.side : 0);
    if (left > 0.15) this.heading = turnToward(this.heading, way, RINGMASTER.turn * dt);
    this.walk(dt, left > 0.15 ? Math.min(top, left * 5) : 0, way);
    const want = this.speed * dt;
    this.stuck = left > 1.2 && want > 1e-4 && apart(this, was) < want * 0.4 ? this.stuck + dt : Math.max(0, this.stuck - dt);
    if (this.stuck > 0.25) { this.detour = 0.5; this.stuck = 0; if (this.world.rng() < 0.4) this.side = -this.side; }
    return left;
  }
  private walk(dt: number, want: number, way = this.heading): void {
    this.speed += clamp(want - this.speed, -RINGMASTER.brakes * dt, RINGMASTER.gains * dt);
    const metres = this.speed * dt;
    if (metres <= 0) return;
    Object.assign(this, this.into(ahead(this, way, metres)));
    this.world.unstick(this);
    const { walk, run, stride } = RINGMASTER, was = this.gait, now = was + metres / lerp(...stride, clamp((this.speed - walk) / (run - walk), 0, 1));
    if ((was < 0.5 && now >= 0.5) || now >= 1) this.world.events.push({ type: 'ringStep', side: now >= 1 ? 'L' : 'R', limps: this.anger === 3, x: this.x, z: this.z, force: clamp(this.speed / 6, 0, 1) });
    this.gait = now % 1;
  }

  /** Called by the world as he is hurt: he does not skip an act. */
  guard(z: Zombie): void { if (z === this.zombie && this.floor > 0) z.health = Math.max(z.health, z.fullHealth * this.floor); }

  /** Whether something of his would hurt the player within some seconds if they stayed where they are. */
  threatens(within: number): boolean {
    const { act, actPhase: part, hat } = this, p = this.world.player, { whip, hoops, hat: saw, cannon, fireworks } = RING_ATTACKS, own = within * this.world.headPace(this.zombie), left = this.lasts - this.actTime;
    if (!this.alive || this.phase !== 'fight') return false;
    if (this.elephant?.threatens(within)) return true;
    if (this.hoops.some((h) => !h.struck && !h.dodged && offLine(p, ahead(h, h.way, -hoops.radius), ahead(h, h.way, hoops.radius + hoops.speed * within)) < hoops.thick / 2 + PLAYER.radius)) return true;
    if (hat.state !== 'worn' && !hat.struck) {
      const way = hat.state === 'back' ? toward(hat, this) : toward(hat, hat.to), far = hat.state === 'hangs' ? 0 : saw.speed * within;
      if (offLine(p, hat, ahead(hat, way, far)) < saw.radius + PLAYER.radius) return true;
    }
    if (this.rockets.some((r) => r.age > 0 && fireworks.flight - r.age < within && apart(r.to, p) < fireworks.radius + PLAYER.radius)) return true;
    if (this.poles.some((o) => o.state === 'falling' && CANVAS.falls - o.age < within && apart(o.canvas, p) < CANVAS.radius)) return true;
    if (own <= 0) return false;
    if (act === 'whip' && part === 'windup' && left < own) return offLine(p, this, ahead(this, toward(this, this.aim), whip.long)) < whip.wide + PLAYER.radius;
    return act === 'flight' && part === 'hit' && left < own && apart(p, this.aim) < cannon.radius + PLAYER.radius;
  }

  // ---- his end

  /** Called by the world when he has no health left. */
  fall(xp: number): void {
    if (!this.alive) return;
    this.phase = 'dying'; this.deadFor = 0;
    this.act = 'move'; this.next('windup'); this.speed = 0; this.y = 0;
    this.hoops = []; this.rockets = []; this.hat.state = 'worn';
    this.disarm();
    this.world.events.push({ type: 'ringDied', x: this.x, z: this.z, xp });
  }

  private die(dt: number): void {
    const { limps, hat, hush, ends, leaves } = RING_DEATH, { world, x, z } = this, was = this.deadFor, now = (this.deadFor += dt), at = (t: number) => was < t && now >= t;
    for (const beat of ['limps', 'stands', 'hat', 'hush'] as const) if (at(RING_DEATH[beat])) { world.events.push({ type: 'ringBeat', beat, x, z }); if (beat === 'hush') this.says('hush'); }
    for (const b of this.boxes) b.up = Math.max(0, b.up - dt / RISES);
    this.hush = clamp((now - hush) / 1.2, 0, 1);
    this.mood *= Math.exp(-2 * dt);
    const to = this.at(BIGTOP.bow), left = apart(this, to);
    if (now > limps && left > 0.05) {
      const step = Math.min(left, clamp(left / Math.max(0.05, hat - now), RINGMASTER.limp * 0.6, 6) * dt);
      this.speed = step / Math.max(dt, 1e-4); this.heading = turnToward(this.heading, toward(this, to), 5 * dt);
      Object.assign(this, ahead(this, toward(this, to), step)); this.gait = (this.gait + step / RINGMASTER.stride[0]) % 1;
    } else { this.speed = 0; if (now > limps) this.heading = turnToward(this.heading, 0, 4 * dt); }
    if (now < ends) this.touch();
    if (now >= ends) this.phase = 'dead';
    if (at(leaves)) world.beatLevel();
  }
}

/** What stands in the big top from the start and can be bumped into: the stands with their curb, the poles and the cannon. */
export function standsInRing(world: World, { x, z }: BigTop): void {
  const { main, poles, pole, cannon, radius, way } = BIGTOP, wall = 27.2, deep = (wall - radius) / 2, mid = radius + 0.3 + deep, n = 40, wide = Math.tan(Math.PI / n) * wall;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, sin = Math.sin(a), cos = Math.cos(a);
    // The way in stays open, between two straight walls.
    if (cos > 0 && Math.abs(sin) * radius < way + wide + 0.4) continue;
    world.setCollider({ kind: 'box', x: x + sin * mid, z: z + cos * mid, hx: wide, hz: deep, cos, sin, low: false, surface: 'wood' });
  }
  for (const s of [1, -1]) world.setCollider({ kind: 'box', x: x + s * (way + 1.9), z: z + mid - 0.3, hx: 1.9, hz: deep, cos: 1, sin: 0, low: false, surface: 'wood' });
  world.setCollider({ kind: 'circle', x: x + main.x, z: z + main.z, r: main.r, low: true, surface: 'wood' });
  for (const p of poles) world.setCollider({ kind: 'circle', x: x + p.x, z: z + p.z, r: pole, low: true, surface: 'wood' });
  world.setCollider({ kind: 'circle', x: x + cannon.x, z: z + cannon.z, r: 1.25, low: true, surface: 'metal' });
}
