import { ANCHOR, ANCHOR_ACTS, ANCHOR_ATTACKS, ANCHOR_DEATH, ANCHOR_SCENE, COMMERCIAL, PLAZA, SPOTLIGHT, TOWER, WEATHER, WIRES, type AnchorAct, type AnchorPhase, type Plaza, type Weather } from '../data/anchor';
import type { Rect } from '../data/level';
import { PLAYER } from '../data/player';
import { raycast, type BoxCollider } from './collision';
import { angleDelta, clamp, headingOf, lerp, turnToward } from './math';
import { offLine } from './ratking';
import type { LevelBoss } from './levelboss';
import type { World, Zombie } from './world';

type Spot = { x: number; z: number };
type Doing = Exclude<AnchorAct, 'move'>;
type Clock = 'swing' | 'scream' | 'desk' | 'van' | 'weather' | 'drop';
/** Something of the plaza that can be shot. */
interface Gear { what: 'camera' | 'light' | 'tower'; i: number; body: Zombie | null }
export interface FallingTower { x: number; z: number; state: 'up' | 'falling' | 'down'; /** Seconds since it was shot. */ age: number; /** Which way it falls. */ way: number }
export interface NewsDesk { state: 'studio' | 'hauled' | 'held' | 'flying' | 'lying' | 'gone'; x: number; y: number; z: number; turn: number; age: number; from: Spot & { y: number }; to: Spot; throws: number; shape: BoxCollider | null }
export interface NewsVan { x: number; z: number; /** Turn about y in radians, 0 along x. */ turn: number; wrecked: boolean; shape: BoxCollider | null; from: Spot; to: Spot; /** Metres it has slid, or -1 while it stands. */ slid: number; struck: boolean }
export interface Wire { x: number; z: number; tip: Spot; /** 0 dead, 1 sparks, 2 live. */ live: 0 | 1 | 2; rests: number }
/** A spot he comes down on, for the picture and for whoever keeps clear of it. `k` goes to 1 as he does. */
export interface Danger { x: number; z: number; radius: number; k: number }

const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);
const toward = (a: Spot, b: Spot) => headingOf(b.x - a.x, b.z - a.z);
const ahead = (o: Spot, way: number, metres: number): Spot => ({ x: o.x + Math.sin(way) * metres, z: o.z + Math.cos(way) * metres });
const inset = (r: Rect, by: number): Rect => ({ x0: r.x0 + by, x1: r.x1 - by, z0: r.z0 + by, z1: r.z1 - by });
const into = (r: Rect, { x, z }: Spot): Spot => ({ x: clamp(x, r.x0, r.x1), z: clamp(z, r.z0, r.z1) });
const DEG = Math.PI / 180;
/** Metres from his middle to the edge of the plaza, how high he perches, and how high the top of the screen is. */
const ROOM = 0.8, TOP = 8.1, SCREEN = 9.4;
/** Up here nobody can shoot him. */
const OUT_OF_REACH = 1.6;
/** Where he comes down after his leap through the glass, and after a break. */
const STAGE = { x: 0, z: 4 };
const KINDS: readonly Weather[] = ['lightning', 'hail', 'fire'];

/** The boss of the city center, who will not go off the air. */
export class Anchor implements LevelBoss {
  x: number; y: number; z: number; heading = 0;
  phase: 'enter' | 'fight' | 'dying' | 'dead' = 'enter';
  act: AnchorAct = 'move'; actPhase: AnchorPhase = 'windup'; actTime = 0;
  /** Seconds since the opening began. */
  time = 0;
  speed = 0;
  /** 0 to 1 over a full stride. The left foot lands at 0 and the right one at 0.5. */
  gait = 0;
  /** 0 the news, 1 the weather, 2 in the dark. */
  anger = 0;
  /** Seconds since his health was gone. -1 before that. */
  deadFor = -1;
  aim: Spot;
  readonly zombie: Zombie;
  readonly gear: Gear[] = [];
  readonly towers: FallingTower[];
  /** The spotlight of the camera crane, and seconds until it is back once the camera was shot. */
  readonly spot: Spot & { mends: number };
  /** Lights over the mirror that still burn. */
  readonly lights: boolean[] = PLAZA.lights.map(() => true);
  readonly desk: NewsDesk;
  readonly vans: NewsVan[];
  readonly wires: Wire[];
  weather: { kind: Weather; squares: boolean[]; /** Seconds since it was announced. */ age: number; round: number; struck: number } | null = null;
  /** 0 with all lights on, 1 in the dark. */
  dark = 0;
  /** Which tower he sits on or goes to. -1 is the top of the screen. */
  perchOn = -1;
  /** The microphone, while he whirls or slams it. */
  mic: (Spot & { y: number }) | null = null;
  /** The van he pulls at. */
  vanAt = -1;
  private pause = 0.6;
  private readonly waits: Record<Clock, number>;
  private readonly breaks = [false, false, false];
  private floor: number = ANCHOR.weather;
  private from: Spot & { y: number } = { x: 0, y: 0, z: 0 }; private to: Spot & { y: number } = { x: 0, y: 0, z: 0 };
  private spun = 0; private struck = false; private rolled = false; private ticks = 0;
  /** A leap over something in the way, not up a tower. */
  private hops = false;
  private stuck = 0; private grudge = 0; private side = 1;
  private kinds: Weather[] = []; private fell = -1; private numb = 0;

  constructor(private readonly world: World, readonly plaza: Plaza) {
    const seat = this.at({ x: PLAZA.desk.x, z: PLAZA.desk.seat }), { swing, scream, desk, van, drop } = ANCHOR_ATTACKS;
    this.x = seat.x; this.z = seat.z; this.y = PLAZA.window.floor;
    this.aim = this.at(STAGE);
    this.waits = { swing: swing.first, scream: scream.first, desk: desk.first, van: van.first, weather: WEATHER.first, drop: drop.first };
    this.zombie = world.addZombie('anchor', this.x, this.z, 'chase');
    this.zombie.under = true;
    this.towers = PLAZA.towers.map((t) => ({ ...this.at(t), state: 'up', age: 0, way: 0 }));
    this.spot = { ...this.at({ x: 0, z: 11 }), mends: 0 };
    const home = this.at(PLAZA.desk);
    this.desk = { state: 'studio', ...home, y: PLAZA.window.floor, turn: 0, age: 0, from: { ...home, y: 0 }, to: home, throws: 0, shape: null };
    this.vans = PLAZA.vans.map((v) => { const p = this.at(v); return { ...p, turn: v.turn * DEG, wrecked: false, shape: null, from: p, to: p, slid: -1, struck: false }; });
    this.wires = PLAZA.wires.map((o) => { const p = this.at(o); return { ...p, tip: { x: p.x + WIRES.long, z: p.z }, live: 0, rests: 0 }; });
    for (const [i, t] of this.towers.entries()) this.gear.push({ what: 'tower', i, body: this.target(t, TOWER.health) });
    this.gear.push({ what: 'camera', i: 0, body: this.target(this.at(PLAZA.crane), SPOTLIGHT.health) });
    for (const [i, l] of PLAZA.lights.entries()) this.gear.push({ what: 'light', i, body: this.target(this.at(l), COMMERCIAL.health) });
    for (const v of this.vans) { world.removePost(v); this.park(v); }
    this.reach();
  }

  /** Something to shoot at. It counts as his, so that every gun and card works on it. */
  private target(at: Spot, health: number): Zombie {
    const z = this.world.addZombie('newsgear', at.x, at.z, 'chase');
    z.health = z.fullHealth = health; z.under = true;
    return z;
  }
  private at(p: Spot): Spot { return { x: this.plaza.x + p.x, z: this.plaza.z + p.z }; }

  get alive(): boolean { return this.deadFor < 0; }
  /** Health left, 1 to 0. */
  get share(): number { return clamp(this.zombie.health / this.zombie.fullHealth, 0, 1); }
  /** Health of the whole fight. */
  get whole(): number { return this.zombie.fullHealth; }
  /** Seconds into the opening, or -1. */
  get scene(): number { return this.phase === 'enter' ? this.time : -1; }
  /** The player can only watch. */
  get holds(): boolean { return this.phase === 'enter' && this.time < ANCHOR_SCENE.whole; }
  /** 0 to 1 through the part of what he does. */
  get t(): number { return this.act === 'move' ? 0 : clamp(this.actTime / (this.lasts || 1), 0, 1); }
  private get lasts(): number { return this.act === 'move' ? 0 : ANCHOR_ACTS[this.act][this.actPhase]; }
  /** Seconds into a commercial, or -1. */
  get commercial(): number { return this.act === 'break' && this.actPhase === 'hit' ? this.actTime : -1; }
  /** Out of sight on a tower, about to drop. */
  get perched(): boolean { return this.act === 'perch' || (this.act === 'drop' && this.actPhase === 'windup'); }
  /** The camera has him. */
  get onAir(): boolean { return this.phase === 'fight' && this.spot.mends <= 0 && this.y < OUT_OF_REACH && this.commercial < 0 && apart(this, this.spot) < SPOTLIGHT.radius; }
  /** What the damage he takes is multiplied by. */
  get takes(): number { return this.act === 'stunned' ? TOWER.takes : this.onAir ? SPOTLIGHT.takes : 1; }
  /** An attack that can be seen coming. */
  get warning(): boolean { return this.phase === 'fight' && this.actPhase === 'windup' && this.act !== 'move' && this.act !== 'break'; }
  /** What a cable of his is hooked to. */
  get pull(): (Spot & { y: number; kind: 'desk' | 'van' | 'tower' }) | null {
    const { desk } = this, van = this.vans[this.vanAt];
    if (this.act === 'desk' && desk.state === 'hauled') return { x: desk.x, y: desk.y + 0.6, z: desk.z, kind: 'desk' };
    if (this.act === 'van' && van) return { x: van.x, y: 1, z: van.z, kind: 'van' };
    if ((this.act === 'leap' && !this.hops) || this.act === 'perch') return { x: this.to.x, y: this.to.y, z: this.to.z, kind: 'tower' };
    return null;
  }
  /** Spots where something is about to land. */
  get dangers(): Danger[] {
    const out: Danger[] = [], { act, actPhase: part, t, desk } = this, { slam, drop, desk: d } = ANCHOR_ATTACKS;
    if (act === 'slam' && part !== 'recover') out.push({ ...this.aim, radius: slam.radius, k: part === 'hit' ? 1 : t });
    if (act === 'drop' && part !== 'recover') out.push({ ...this.aim, radius: drop.radius, k: part === 'hit' ? 0.4 + t * 0.6 : t * 0.4 });
    if (desk.state === 'flying') out.push({ ...desk.to, radius: d.radius, k: clamp(desk.age / d.flight, 0, 1) });
    return out;
  }
  /** The way a van is about to take, or takes. */
  get lane(): { from: Spot; to: Spot; k: number } | null {
    const van = this.vans[this.vanAt];
    if (van && this.act === 'van' && this.actPhase === 'windup') return { from: van.from, to: van.to, k: this.t };
    const moving = this.vans.find((v) => v.slid >= 0);
    return moving ? { from: moving, to: moving.to, k: 1 } : null;
  }

  // ---- the weather map

  /** The middle of a square, counted along x and then toward the camera. */
  square(i: number): Spot { const { lot } = this.plaza, { across, deep } = WEATHER; return { x: lot.x0 + ((i % across) + 0.5) * ((lot.x1 - lot.x0) / across), z: lot.z0 + (Math.floor(i / across) + 0.5) * ((lot.z1 - lot.z0) / deep) }; }
  squareAt(p: Spot): number {
    const { lot } = this.plaza, { across, deep } = WEATHER;
    return clamp(Math.floor(((p.x - lot.x0) / (lot.x1 - lot.x0)) * across), 0, across - 1) + across * clamp(Math.floor(((p.z - lot.z0) / (lot.z1 - lot.z0)) * deep), 0, deep - 1);
  }
  /** Seconds until the squares are hit next, below 0 while they are. Null without weather. */
  get strikes(): number | null { const w = this.weather; return w && WEATHER.warns + (w.round ? WEATHER.lightning.again : 0) - w.age; }

  private announce(): void {
    if (!this.kinds.length) this.kinds = [...KINDS].sort(() => this.world.rng() - 0.5);
    const { rng, player: p } = this.world, { across, deep, share } = WEATHER, kind = this.kinds.pop()!, all = across * deep, here = this.squareAt(p);
    const next = [here % across > 0 ? here - 1 : -1, here % across < across - 1 ? here + 1 : -1, here - across, here + across].filter((i) => i >= 0 && i < all);
    const clear = next[Math.floor(rng() * next.length) % next.length], order = [...Array(all).keys()].filter((i) => i !== here && i !== clear).sort(() => rng() - 0.5);
    const hit = new Set([here, ...order.slice(0, Math.round(all * share) - 1)]);
    this.weather = { kind, squares: [...Array(all).keys()].map((i) => hit.has(i)), age: 0, round: 0, struck: 0 };
    this.world.events.push({ type: 'weatherWarns', kind, round: 0, x: this.x, z: this.z });
  }

  private rain(dt: number): void {
    const w = this.weather;
    if (!w) return;
    const { world } = this, p = world.player, was = this.strikes!, { lightning, hail, fire } = WEATHER;
    w.age += dt;
    const now = this.strikes!;
    if (now > 0) return;
    const under = w.squares[this.squareAt(p)];
    if (was > 0) {
      world.events.push({ type: 'weatherHits', kind: w.kind, spots: w.squares.flatMap((on, i) => (on ? [this.square(i)] : [])), x: p.x, z: p.z });
      w.struck = 0;
      if (w.kind === 'lightning') {
        if (under) { if (p.roll) world.bossCards.dodged(); else world.damagePlayer(lightning.damage * world.bossCards.taken(), { electric: lightning.electric * world.bossCards.taken() }); }
        if (w.round) { this.weather = null; return; }
        w.round = 1; w.squares = w.squares.map((on) => !on);
        world.events.push({ type: 'weatherWarns', kind: w.kind, round: 1, x: this.x, z: this.z });
        return;
      }
    }
    if (w.kind === 'lightning') return;
    const lasts = w.kind === 'hail' ? hail.lasts : fire.lasts;
    if (-now > lasts) { this.weather = null; return; }
    if ((w.struck -= dt) > 0 || !under) return;
    w.struck = w.kind === 'hail' ? hail.every : fire.every;
    const less = world.bossCards.taken();
    if (w.kind === 'hail') world.damagePlayer(hail.damage * less, { ice: hail.ice * less }, true); else world.damagePlayer(0, { fire: fire.fire * less }, true);
  }

  // ---- each step

  update(dt: number): void {
    const was = this.time;
    this.time += dt;
    this.fly(dt);
    this.slide(dt);
    this.topple(dt);
    if (!this.alive) { this.die(dt); this.place(); return; }
    if (this.phase === 'enter') { this.enter(was); this.place(); return; }
    const p = this.world.player, own = dt * this.world.headPace(this.zombie), fast = own * (this.onAir ? SPOTLIGHT.pace : 1);
    this.numb -= dt;
    this.shine(dt);
    this.rain(dt);
    this.whip(dt);
    if (p.dead) { if (this.act === 'move') this.walk(own, 0); else this.perform(own); }
    else if (own > 0) this.fight(fast);
    else this.speed = 0;
    this.place();
    this.reach();
    this.touch();
  }

  private place(): void {
    const { zombie: z } = this;
    z.x = this.x; z.z = this.z; z.heading = this.heading;
    z.under = !this.alive ? false : this.phase === 'enter' || this.y > OUT_OF_REACH || this.act === 'break';
  }
  /** What of the plaza can be shot now. */
  private reach(): void {
    const on = this.phase === 'fight';
    for (const g of this.gear) if (g.body) g.body.under = !(on && (g.what === 'tower' || (g.what === 'camera' ? this.spot.mends <= 0 : this.commercial >= 0 && this.lights[g.i])));
  }

  /** Nobody stands inside him. */
  private touch(): void {
    const p = this.world.player, dx = p.x - this.x, dz = p.z - this.z, d = Math.hypot(dx, dz) || 0.01, least = ANCHOR.radius + PLAYER.radius;
    if (p.roll || p.dead || this.y > 1 || this.act === 'break' || d >= least) return;
    p.x = this.x + (dx / d) * least; p.z = this.z + (dz / d) * least;
    this.world.unstick(p);
  }

  // ---- the opening

  private enter(was: number): void {
    const { world, time: now } = this, { leaps, lands, looks, ends } = ANCHOR_SCENE, { x, z } = this;
    for (const beat of ['stops', 'looks', 'stands', 'leaps', 'glass', 'lands', 'cables', 'jaw', 'scream', 'whole'] as const) if (was < ANCHOR_SCENE[beat] && now >= ANCHOR_SCENE[beat]) world.events.push({ type: 'anchorScene', beat, x, z });
    const seat = this.at({ x: PLAZA.desk.x, z: PLAZA.desk.seat }), stage = this.at(STAGE), k = clamp((now - leaps) / (lands - leaps), 0, 1);
    this.x = lerp(seat.x, stage.x, k); this.z = lerp(seat.z, stage.z, k);
    this.y = lerp(PLAZA.window.floor, 0, k) + Math.sin(k * Math.PI) * 1.3 + (now < lands ? 0.55 * clamp((now - ANCHOR_SCENE.stands) / 0.8, 0, 1) * (1 - k) : 0);
    this.aim = { x: world.player.x, z: world.player.z };
    if (now > looks) this.heading = turnToward(this.heading, toward(this, world.player), 0.05);
    if (now < ends) return;
    this.phase = 'fight';
    this.rest();
  }

  /** On to where the fight starts. */
  skip(): void {
    if (!this.holds) return;
    if (this.time < ANCHOR_SCENE.glass) this.world.events.push({ type: 'anchorScene', beat: 'glass', x: this.x, z: this.z });
    this.time = ANCHOR_SCENE.whole - 1e-6;
  }

  // ---- fighting

  private fight(dt: number): void {
    for (const id of Object.keys(this.waits) as Clock[]) this.waits[id] -= dt;
    this.pause -= dt;
    const { desk } = this;
    if (desk.state === 'lying') {
      const blocks = offLine(desk, this, this.world.player) < 1.4 && apart(this, desk) < apart(this, this.world.player) + 1;
      this.grudge = Math.max(0, this.grudge + (blocks ? dt : -dt * 0.5));
    }
    if (this.act === 'move') this.prowl(dt); else this.perform(dt);
  }

  private wait(id: Clock): void { const [a, b] = id === 'weather' ? WEATHER.wait : ANCHOR_ATTACKS[id].wait; this.waits[id] = lerp(a, b, this.world.rng()); }
  private next(phase: AnchorPhase): void { this.actPhase = phase; this.actTime = 0; }
  private rest(): void { this.act = 'move'; this.next('windup'); this.mic = null; this.vanAt = -1; this.hops = false; this.stuck = 0; const [a, b] = ANCHOR.pause[this.anger]; this.pause = lerp(a, b, this.world.rng()); }
  private begin(act: Doing): void {
    this.act = act; this.next('windup');
    this.struck = this.rolled = false; this.spun = this.ticks = this.stuck = 0;
    if (act !== 'slam') this.mic = null;
    this.world.events.push({ type: 'anchorWindup', act, x: this.x, z: this.z });
  }

  private prowl(dt: number): void {
    const { player: p, rng } = this.world, { swing, slam } = ANCHOR_ATTACKS, d = apart(this, p), way = toward(this, p), { waits, desk } = this;
    this.y = 0;
    if (this.pause <= 0 && this.fell < 0) {
      // First the commercial, then the next part of the show.
      if (this.share <= ANCHOR.breaks[this.anger] && !this.breaks[this.anger]) { this.goOff(); return; }
      if (this.share <= this.floor + 1e-4 && this.anger < 2) {
        this.anger++;
        this.floor = this.anger === 1 ? ANCHOR.dark : 0;
        if (this.anger === 2) { this.weather = null; this.begin('dark'); return; }
        waits.van = ANCHOR_ATTACKS.van.first; waits.weather = 0;
      }
      if (this.anger === 1 && waits.weather <= 0 && !this.weather) { this.wait('weather'); this.begin('forecast'); return; }
      if (this.anger === 2 && waits.drop <= 0) { this.climb(); return; }
      if (desk.state === 'lying' && (this.grudge > ANCHOR_ATTACKS.smash.patience || desk.age > ANCHOR_ATTACKS.smash.stays)) {
        if (apart(this, desk) < 2.1) { this.aim = { x: desk.x, z: desk.z }; this.begin('smash'); return; }
        this.go(dt, desk, ANCHOR.run);
        return;
      }
      if (this.anger >= 1 && waits.van <= 0 && this.hook()) { this.wait('van'); this.begin('van'); return; }
      if (waits.desk <= 0 && d > 3.5 && (desk.state !== 'lying' || apart(desk, p) > 3)) { this.wait('desk'); this.haul(); return; }
      if (waits.scream <= 0 && d < 11 && !this.muffled()) { this.wait('scream'); this.heading = turnToward(this.heading, way, 0.6); this.begin('scream'); return; }
      if (waits.swing <= 0 && d < swing.near) { this.wait('swing'); this.side = rng() < 0.5 ? 1 : -1; this.begin('swing'); return; }
      if (d > 3 && d < slam.far && rng() < 0.6) { this.aim = { x: p.x, z: p.z }; this.begin('slam'); return; }
      this.pause = 0.15;
    }
    if (rng() < dt * 0.25) this.side = -this.side;
    // Into the spotlight if it is near enough to the player, or else round them.
    const lit = this.spot.mends <= 0 && apart(this.spot, p) < SPOTLIGHT.draws, round = ahead(p, toward(p, this) + 0.5 * this.side, ANCHOR.keeps), to = lit ? ahead(this.spot, toward(this.spot, p), 1) : round;
    const left = this.go(dt, to, apart(this, to) > 4 ? ANCHOR.run : ANCHOR.walk);
    if (left < 1 || d < 6) this.heading = turnToward(this.heading, way, ANCHOR.turn * 1.6 * dt);
  }

  /** Whether something he set down himself is between him and the player. */
  private muffled(): boolean {
    const p = this.world.player, d = apart(this, p) || 0.01, covers = [this.desk.shape, ...this.vans.map((v) => v.shape)].filter((c): c is BoxCollider => !!c).map((c) => ({ ...c, low: false }));
    return raycast(covers, this.x, this.z, (p.x - this.x) / d, (p.z - this.z) / d, d) < d - 0.05;
  }

  private perform(dt: number): void {
    const act = this.act as Doing, { world } = this, p = world.player;
    this.actTime += dt;
    const { t, actPhase: part } = this, way = toward(this, p), face = (rate: number, to = way) => { this.heading = turnToward(this.heading, to, rate * dt); };
    if (act === 'swing') {
      const { reach, turns, walks } = ANCHOR_ATTACKS.swing;
      face(3); this.walk(dt, part === 'hit' ? walks : 0, p);
      const long = part === 'windup' ? 1 + t : lerp(reach[0], reach[1], Math.min(1, t * 1.5)), now = part === 'windup' ? t * t * 5 : 5 + t * turns * Math.PI * 2, a = now * this.side;
      if (part === 'hit') this.lash(this.spun * this.side, a, long);
      this.spun = now;
      this.mic = { ...ahead(this, a, long), y: part === 'windup' ? 2.7 : 1.25 };
    } else if (act === 'slam') {
      const { locks, far } = ANCHOR_ATTACKS.slam;
      this.walk(dt, 0);
      if (part === 'windup' && t < locks && !p.dead) this.aim = ahead(this, way, Math.min(far, apart(this, p)));
      face(8, toward(this, this.aim));
      const back = ahead(this, this.heading + Math.PI, 1.2 * Math.min(1, t * 2));
      this.mic = part === 'windup' ? { ...back, y: 1.6 + t * 2.6 } : part === 'hit' ? { x: lerp(back.x, this.aim.x, t), z: lerp(back.z, this.aim.z, t), y: lerp(4.2, 0.1, t * t) } : { x: lerp(this.aim.x, this.x, t * t), z: lerp(this.aim.z, this.z, t * t), y: 0.1 + t };
    } else if (act === 'scream') { this.walk(dt, 0); if (part === 'hit' || (part === 'windup' && t < ANCHOR_ATTACKS.scream.locks)) face(part === 'windup' ? 5 : ANCHOR_ATTACKS.scream.turns); if (part === 'hit') this.blast(dt); }
    else if (act === 'desk') this.hurl(dt, part, t);
    else if (act === 'smash') { this.walk(dt, 0); face(9, toward(this, this.aim)); }
    else if (act === 'forecast') { this.walk(dt, 0); face(7, toward(this, this.at({ x: PLAZA.screen.x, z: -1 }))); }
    else if (act === 'van') {
      const van = this.vans[this.vanAt];
      this.walk(dt, 0);
      if (van) {
        if (part === 'windup') { if (t < 0.4) this.route(van); van.turn = turnToward(van.turn, this.along(van), 2.2 * dt); }
        face(8, toward(this, van));
      }
    } else if (act === 'break') this.offAir(dt, part, t);
    else if (act === 'leap') {
      this.speed = 0;
      face(9, toward(this, this.to));
      if (part === 'windup') this.from = { x: this.x, y: this.y, z: this.z }; else this.arc(t, this.hops ? 2.2 : 1.6);
    } else if (act === 'perch') { this.x = this.to.x; this.z = this.to.z; this.y = this.to.y; face(5); }
    else if (act === 'drop') {
      const { locks } = ANCHOR_ATTACKS.drop;
      if (part === 'windup') { if (t < locks) this.aim = into(inset(this.plaza.lot, ROOM), p); face(9); this.from = { x: this.x, y: this.y, z: this.z }; this.to = { ...this.aim, y: 0 }; }
      if (part === 'hit') this.arc(t, 1.2);
      if (part === 'recover') { this.y = 0; this.walk(dt, 0); }
    } else { this.y = Math.max(0, this.y - 14 * dt); this.walk(dt, 0); }
    // A van is still on its way.
    if (act === 'van' && part === 'hit') { if (!this.vans.some((v) => v.slid >= 0)) this.next('recover'); return; }
    if (this.act !== act || this.actTime < this.lasts) return;
    if (part === 'windup') { this.next('hit'); this.strike(act); }
    else if (part === 'hit') { this.land(act); if (this.act === act && this.actPhase === 'hit') this.next('recover'); }
    else { if (act === 'break') { const s = this.at(STAGE); this.x = s.x; this.z = s.z; this.y = 0; } if (act === 'drop' || act === 'break') world.unstick(this); this.rest(); }
  }

  /** The moment a windup is over. */
  private strike(act: Doing): void {
    const { world } = this;
    world.events.push({ type: 'anchorHits', act, x: this.x, z: this.z });
    if (act === 'forecast') this.announce();
    if (act === 'desk') this.release();
    if (act === 'van') { const v = this.vans[this.vanAt]; if (v) { this.unload(v); v.slid = 0; v.struck = false; v.wrecked = true; v.from = { x: v.x, z: v.z }; v.turn = this.along(v); } }
    if (act === 'break') { this.lights.fill(true); this.relight(); world.events.push({ type: 'adStarts', x: this.x, z: this.z }); }
    if (act === 'dark') world.events.push({ type: 'lightsOut', x: this.x, z: this.z });
    if (act === 'dark') this.dark = 1;
  }

  /** The moment a blow has landed. */
  private land(act: Doing): void {
    const { world } = this, { slam, smash, drop } = ANCHOR_ATTACKS, p = world.player, { desk } = this;
    if (act === 'swing') { this.aim = { x: p.x, z: p.z }; this.begin('slam'); return; }
    if (act === 'slam') {
      world.events.push({ type: 'anchorSlams', act, radius: slam.radius, ...this.aim });
      if (apart(p, this.aim) < slam.radius + PLAYER.radius) world.bossStrike(this.zombie, slam.damage, slam.knock, this.aim);
      if (desk.state === 'lying' && apart(desk, this.aim) < slam.radius) this.breakDesk();
    }
    if (act === 'smash') { if (apart(p, desk) < smash.reach) world.bossStrike(this.zombie, smash.damage, smash.knock, desk); this.breakDesk(); }
    if (act === 'drop') {
      this.x = this.aim.x; this.z = this.aim.z; this.y = 0;
      world.events.push({ type: 'anchorSlams', act, radius: drop.radius, ...this.aim });
      if (apart(p, this.aim) < drop.radius + PLAYER.radius) world.bossStrike(this.zombie, drop.damage, drop.knock, this.aim);
      if (desk.state === 'lying' && apart(desk, this.aim) < drop.radius) this.breakDesk();
      world.unstick(this);
      this.wait('drop');
    }
    if (act === 'leap') {
      this.x = this.to.x; this.z = this.to.z; this.y = this.to.y;
      if (this.hops) { world.unstick(this); this.rest(); return; }
      this.begin('perch'); this.next('hit');
    } else if (act === 'perch') {
      const others = this.towers.flatMap((t, i) => (t.state === 'up' && i !== this.perchOn ? [i] : []));
      if (others.length && world.rng() < 0.35) this.climb(others[Math.floor(world.rng() * others.length)]); else this.begin('drop');
    } else if (act === 'break') world.events.push({ type: 'adEnds', cut: !this.lights.some(Boolean), x: this.x, z: this.z });
  }

  // ---- his microphone, and his voice

  /** The cable goes round from one angle to another. */
  private lash(a: number, b: number, long: number): void {
    const { world } = this, p = world.player, d = apart(this, p), way = toward(this, p), { damage, knock } = ANCHOR_ATTACKS.swing;
    if (d > long + PLAYER.radius) return;
    const slack = 0.12 + 0.25 / Math.max(1, d), off = angleDelta(a, way) * Math.sign(b - a);
    if (off < -slack || off > Math.abs(b - a) + slack) { this.struck = false; return; }
    if (this.struck) return;
    if (world.bossStrike(this.zombie, damage, knock, this) !== 'none') this.struck = true;
  }

  /** The cone of sound. */
  hears(p: Spot): boolean { const { long, arc } = ANCHOR_ATTACKS.scream; return apart(this, p) < long && Math.abs(angleDelta(this.heading, toward(this, p))) < arc * DEG + 0.3 / Math.max(1, apart(this, p)); }
  private blast(dt: number): void {
    const { world } = this, p = world.player, { damage, every, push } = ANCHOR_ATTACKS.scream, way = toward(this, p);
    this.ticks -= dt;
    if (p.dead || !this.hears(p) || this.muffled()) return;
    if (p.roll) { if (!this.rolled) { this.rolled = true; world.bossCards.dodged(); } return; }
    p.vx += Math.sin(way) * push * dt; p.vz += Math.cos(way) * push * dt;
    if (this.ticks > 0) return;
    this.ticks = every;
    world.damagePlayer(damage * world.bossCards.taken(), {}, true);
  }

  // ---- the news desk

  private haul(): void {
    const { desk } = this;
    if (desk.state === 'gone' || desk.state === 'studio') { Object.assign(desk, this.at(PLAZA.desk), { y: PLAZA.window.floor, turn: 0, throws: 0 }); }
    this.lift();
    desk.state = 'hauled'; desk.from = { x: desk.x, y: desk.y, z: desk.z };
    this.begin('desk');
  }
  private lift(): void { const { desk } = this; if (desk.shape) this.world.dropCollider(desk.shape); desk.shape = null; }

  private hurl(dt: number, part: AnchorPhase, t: number): void {
    const { desk, world } = this, p = world.player;
    this.walk(dt, 0);
    this.heading = turnToward(this.heading, part === 'windup' && t < 0.5 ? toward(this, desk.state === 'hauled' ? desk : p) : toward(this, p), 9 * dt);
    if (part !== 'windup') return;
    // Along the ground and up over the sill, then over his head.
    const k = clamp((t - 0.12) / 0.62, 0, 1), eased = k * k * (3 - 2 * k), over = clamp((t - 0.74) / 0.2, 0, 1);
    if (desk.state === 'hauled') { desk.x = lerp(desk.from.x, this.x, eased); desk.z = lerp(desk.from.z, this.z, eased); desk.y = lerp(desk.from.y, 0, eased) + Math.sin(k * Math.PI) * 0.7 + over * 2.5; desk.turn = lerp(desk.turn, this.heading, eased * 0.2); }
    if (over >= 1) desk.state = 'held';
    if (desk.state === 'held') { desk.x = this.x; desk.z = this.z; desk.y = 2.5; desk.turn = this.heading; }
  }

  private release(): void {
    const { desk, world } = this, p = world.player, { leads } = ANCHOR_ATTACKS.desk;
    desk.state = 'flying'; desk.age = 0; desk.throws++;
    desk.from = { x: this.x, y: 2.5, z: this.z };
    desk.to = this.free(into(inset(this.plaza.lot, 1.5), { x: p.x + p.vx * leads, z: p.z + p.vz * leads }));
  }

  /** A desk never comes to rest across the way out, and not on a light tower. */
  private free(o: Spot): Spot {
    const { exit } = this.plaza;
    if (o.x > exit.x0 - 1.5 && o.z < exit.z + 3.5) o = { x: o.x, z: exit.z + 3.5 };
    for (const t of this.towers) if (t.state === 'up' && apart(o, t) < 1.9) o = ahead(t, toward(t, this), 1.9);
    return o;
  }

  private fly(dt: number): void {
    const { desk, world } = this, { flight, high, radius, damage, knock } = ANCHOR_ATTACKS.desk, p = world.player;
    desk.age += dt;
    if (desk.state !== 'flying') return;
    const t = clamp(desk.age / flight, 0, 1);
    desk.x = lerp(desk.from.x, desk.to.x, t); desk.z = lerp(desk.from.z, desk.to.z, t); desk.y = desk.from.y * (1 - t) + 4 * high * t * (1 - t); desk.turn += 5 * dt;
    if (t < 1) return;
    desk.state = 'lying'; desk.age = 0; desk.y = 0; this.grudge = 0;
    world.events.push({ type: 'deskLands', x: desk.x, z: desk.z });
    if (this.alive && apart(p, desk) < radius + PLAYER.radius) world.bossStrike(this.zombie, damage, knock, desk);
    if (desk.throws >= 3 || this.vans.some((v) => apart(v, desk) < 2.6)) { this.breakDesk(); return; }
    const [w, , d] = PLAZA.desk.size;
    desk.shape = world.setCollider({ kind: 'box', x: desk.x, z: desk.z, hx: w / 2, hz: d / 2, cos: Math.cos(desk.turn), sin: Math.sin(desk.turn), low: true, surface: 'wood' });
    world.unstick(p); world.unstick(this);
  }

  private breakDesk(): void {
    const { desk } = this;
    if (desk.state === 'gone' || desk.state === 'studio') return;
    this.lift();
    desk.state = 'gone'; desk.age = 0; this.grudge = 0;
    this.waits.desk = Math.max(this.waits.desk, 4);
    this.world.events.push({ type: 'deskBreaks', x: desk.x, z: desk.z });
  }

  // ---- the vans

  private along(v: NewsVan): number {
    // Either end may go first, whichever takes less turning.
    const a = Math.atan2(-(v.to.z - v.from.z), v.to.x - v.from.x), other = a + Math.PI;
    return Math.abs(angleDelta(v.turn, a)) <= Math.abs(angleDelta(v.turn, other)) ? a : other;
  }
  private unload(v: NewsVan): void { if (v.shape) this.world.dropCollider(v.shape); v.shape = null; }
  private park(v: NewsVan): void {
    const [w, , d] = PLAZA.van;
    v.shape = this.world.setCollider({ kind: 'box', x: v.x, z: v.z, hx: w / 2, hz: d / 2, cos: Math.cos(v.turn), sin: Math.sin(v.turn), low: false, surface: 'metal' });
  }

  /** From where it stands past the player, as far as there is room. False if it would not get to them. */
  private route(v: NewsVan): boolean {
    const p = this.world.player, { lot, exit } = this.plaza, way = toward(v, p), room = inset(lot, 1.8), need = apart(v, p), posts = [...this.towers.filter((t) => t.state !== 'down'), this.at(PLAZA.crane)];
    const start = into(room, v);
    let best: Spot | null = null;
    for (let m = 0.5; m < 40; m += 0.5) {
      const o = ahead(start, way, m);
      if (o.x < room.x0 || o.x > room.x1 || o.z < room.z0 || o.z > room.z1) break;
      if (posts.some((q) => apart(o, q) < 2.1) || this.vans.some((q) => q !== v && apart(o, q) < 3.6)) break;
      // Not across the way out, and not in front of the studio's window.
      const shuts = (o.x > exit.x0 - 3 && o.z < exit.z + 5.5) || (Math.abs(o.x - this.plaza.x) < 7.5 && o.z < this.plaza.z + 4);
      if (!shuts) best = o;
    }
    if (!best || apart(start, best) < need - 0.8) return false;
    v.from = { x: v.x, z: v.z }; v.to = best;
    return true;
  }

  /** Picks a van that would get to the player, the one farthest from them first. */
  private hook(): boolean {
    const p = this.world.player, order = this.vans.map((v, i) => ({ v, i, d: apart(v, p) })).filter((o) => o.d > 5 && o.v.slid < 0).sort((a, b) => b.d - a.d);
    for (const { v, i } of order) if (this.route(v)) { this.vanAt = i; return true; }
    this.waits.van = 1.5;
    return false;
  }

  private slide(dt: number): void {
    const { world } = this, p = world.player, { speed, wide, damage, knock } = ANCHOR_ATTACKS.van;
    for (const v of this.vans) {
      if (v.slid < 0) continue;
      const all = apart(v.from, v.to) || 0.01, way = toward(v.from, v.to);
      v.slid = Math.min(all, v.slid + Math.min(speed, 5 + v.slid * 9) * dt);
      Object.assign(v, ahead(v.from, way, v.slid));
      if (this.desk.state === 'lying' && offLine(this.desk, v, ahead(v, way, 2.7)) < 1.7) this.breakDesk();
      const near = offLine(p, ahead(v, way, -2.2), ahead(v, way, 2.7));
      if (this.alive && !v.struck && near < wide + PLAYER.radius) {
        // Off to the side it passes on.
        const side = Math.sign((p.x - v.x) * Math.cos(way) - (p.z - v.z) * Math.sin(way)) || 1, from = ahead(ahead(p, way + (Math.PI / 2) * side, -1), way, -0.6), done = world.bossStrike(this.zombie, damage, knock, from);
        if (done !== 'none') v.struck = true;
        if (done === 'hit') world.events.push({ type: 'vanHits', x: p.x, z: p.z });
      }
      if (v.slid < all) continue;
      v.slid = -1;
      this.park(v);
      world.unstick(p);
      if (this.y < 1 && this.act !== 'break') world.unstick(this);
      world.events.push({ type: 'vanStops', x: v.x, z: v.z });
    }
  }

  // ---- the spotlight

  private shine(dt: number): void {
    const { spot } = this, { lot } = this.plaza;
    if (spot.mends > 0) {
      if ((spot.mends -= dt) > 0) return;
      const g = this.gear.find((o) => o.what === 'camera')!;
      g.body = this.target(this.at(PLAZA.crane), SPOTLIGHT.health);
      this.world.events.push({ type: 'cameraOn', x: spot.x, z: spot.z });
    }
    // A slow figure over the whole plaza.
    const a = this.time * 0.17, to = { x: (lot.x0 + lot.x1) / 2 + Math.sin(a * 2) * ((lot.x1 - lot.x0) / 2 - 5), z: (lot.z0 + lot.z1) / 2 + 0.5 + Math.sin(a * 3 + 1) * ((lot.z1 - lot.z0) / 2 - 4.5) }, d = apart(spot, to), step = Math.min(d, SPOTLIGHT.speed * dt);
    if (d > 1e-3) { spot.x += ((to.x - spot.x) / d) * step; spot.z += ((to.z - spot.z) / d) * step; }
  }

  // ---- things of the plaza that are shot

  private relight(): void { for (const g of this.gear) if (g.what === 'light') { if (g.body) this.world.removeZombie(g.body); g.body = this.target(this.at(PLAZA.lights[g.i]), COMMERCIAL.health); } }

  /** Called by the world when something of the plaza has no health left. */
  wreck(z: Zombie): void {
    const g = this.gear.find((o) => o.body === z), { world } = this;
    if (!g) return;
    g.body = null;
    world.events.push({ type: 'gearBreaks', gear: g.what, i: g.i, x: z.x, z: z.z });
    if (g.what === 'camera') this.spot.mends = SPOTLIGHT.mends;
    if (g.what === 'light') {
      this.lights[g.i] = false;
      if (this.commercial >= 0 && !this.lights.some(Boolean)) { this.land('break'); this.next('recover'); }
    }
    if (g.what === 'tower') {
      const t = this.towers[g.i], on = this.perchOn === g.i && (this.act === 'perch' || (this.act === 'drop' && this.actPhase === 'windup') || (this.act === 'leap' && this.actPhase === 'hit' && !this.hops));
      t.state = 'falling'; t.age = 0; t.way = on ? toward(t, world.player) : toward(t, this);
      // Not into the wall of the studio.
      const tip = into(inset(this.plaza.lot, 0.5), ahead(t, t.way, TOWER.long)); t.way = toward(t, tip);
      if (on) { this.fell = g.i; this.act = 'stunned'; this.next('windup'); this.actTime = -9; }
    }
  }

  private topple(dt: number): void {
    const { world } = this, p = world.player;
    for (const [i, t] of this.towers.entries()) {
      if (t.state !== 'falling') continue;
      t.age += dt;
      const k = clamp(t.age / TOWER.falls, 0, 1), rides = this.fell === i;
      // It goes where he goes, until it is on its way.
      if (!rides && k < 0.5 && this.alive && this.commercial < 0) t.way = turnToward(t.way, toward(t, this), 2.5 * dt);
      if (rides) { const lean = k * k * (Math.PI / 2), o = ahead(t, t.way, Math.sin(lean) * TOP); Object.assign(this, into(inset(this.plaza.lot, ROOM), o)); this.y = Math.max(0, Math.cos(lean) * TOP); }
      if (k < 1) continue;
      t.state = 'down';
      const tip = ahead(t, t.way, TOWER.long), under = (o: Spot, r: number) => offLine(o, t, tip) < TOWER.wide + r, hit = this.alive && this.phase === 'fight' && (rides || (this.y < 1 && this.act !== 'break' && under(this, ANCHOR.radius)));
      world.removePost(t);
      world.events.push({ type: 'towerLands', i, hit, way: t.way, x: t.x, z: t.z });
      if (this.alive && under(p, PLAYER.radius) && !rides) world.bossStrike(this.zombie, TOWER.player, 8, t);
      if (this.desk.state === 'lying' && under(this.desk, 0.8)) this.breakDesk();
      if (!hit) continue;
      this.fell = -1; this.y = 0;
      this.stun('stunned');
      world.harmBoss(this.zombie, TOWER.damage, {});
    }
  }

  /** Whatever he was at is over. */
  private stun(act: 'stunned' | 'shocked'): void {
    if (this.desk.state === 'hauled' || this.desk.state === 'held') this.breakDesk();
    this.begin(act); this.speed = 0; this.mic = null; this.vanAt = -1; this.hops = false;
    if (act === 'shocked') this.next('hit');
    this.world.unstick(this);
  }

  // ---- live wires

  private whip(dt: number): void {
    if (this.dark < 1) return;
    const { world } = this, p = world.player, { long, wide, on, off, sparks, electric, every, boss, rests } = WIRES;
    for (const [i, w] of this.wires.entries()) {
      const at = (this.time + i * 1.9) % (on + off);
      w.live = at < off - sparks ? 0 : at < off ? 1 : 2;
      w.rests -= dt;
      const a = i * 1.7 + (w.live === 2 ? Math.sin(this.time * 2.3 + i) * 1.1 + Math.sin(this.time * 5.1 + i * 2) * 0.35 : Math.sin(i * 3) * 0.8), goal = ahead(w, a, long), k = 1 - Math.exp(-(w.live === 2 ? 9 : 2) * dt);
      w.tip.x += (goal.x - w.tip.x) * k; w.tip.z += (goal.z - w.tip.z) * k;
      if (w.live < 2) continue;
      if (!p.roll && !p.dead && offLine(p, w, w.tip) < wide + PLAYER.radius * 0.6 && w.rests <= rests - every && this.numbed <= 0) {
        this.numbed = every;
        world.damagePlayer(0, { electric: electric * world.bossCards.taken() }, true);
        world.events.push({ type: 'wireShocks', who: 'player', x: p.x, z: p.z });
      }
      if (this.y > 0.3 || this.numb > 0 || w.rests > 0 || ['stunned', 'shocked', 'dark', 'break', 'leap', 'drop', 'perch'].includes(this.act) || offLine(this, w, w.tip) > wide + ANCHOR.radius * 0.6) continue;
      w.rests = rests; this.numb = rests;
      this.stun('shocked');
      world.events.push({ type: 'wireShocks', who: 'boss', x: this.x, z: this.z });
      world.harmBoss(this.zombie, boss, { electric: 20 });
    }
    this.numbed -= dt;
  }
  private numbed = 0;

  // ---- up and away

  private arc(t: number, high: number): void { const { from, to } = this; this.x = lerp(from.x, to.x, t); this.z = lerp(from.z, to.z, t); this.y = lerp(from.y, to.y, t) + Math.sin(t * Math.PI) * high; }

  private climb(to?: number): void {
    const up = this.towers.flatMap((t, i) => (t.state === 'up' ? [i] : [])).sort((a, b) => apart(this.towers[a], this) - apart(this.towers[b], this));
    this.perchOn = to ?? up[Math.min(up.length - 1, this.world.rng() < 0.6 ? 0 : 1)] ?? -1;
    const t = this.towers[this.perchOn], top = t ? { x: t.x, z: t.z } : this.at({ x: clamp(this.world.player.x - this.plaza.x, -5, 5), z: -0.2 });
    this.to = { ...top, y: t ? TOP : SCREEN };
    this.hops = false;
    this.begin('leap');
  }

  /** Over whatever keeps him from getting on. */
  private hop(): void {
    const p = this.world.player;
    this.to = { ...into(inset(this.plaza.lot, ROOM), ahead(p, toward(p, this), Math.min(ANCHOR.keeps, apart(p, this) * 0.5))), y: 0 };
    this.begin('leap'); this.hops = true;
  }

  // ---- commercials

  private goOff(): void { this.breaks[this.anger] = true; this.weather = null; this.from = { x: this.x, y: 0, z: this.z }; this.to = { ...this.at(PLAZA.mirror), y: PLAZA.window.floor }; this.begin('break'); }

  private offAir(dt: number, part: AnchorPhase, t: number): void {
    const { zombie: z } = this, mirror = { ...this.at(PLAZA.mirror), y: PLAZA.window.floor }, stage = { ...this.at(STAGE), y: 0 };
    this.speed = 0;
    if (part === 'hit') {
      this.x = mirror.x; this.z = mirror.z; this.y = mirror.y;
      this.heading = turnToward(this.heading, Math.PI, 8 * dt);
      if (this.lights.some(Boolean)) z.health = Math.min(z.fullHealth, z.health + z.fullHealth * COMMERCIAL.heals * (dt / ANCHOR_ACTS.break.hit));
      return;
    }
    if (part === 'recover') { this.from = mirror; this.to = stage; }
    this.heading = turnToward(this.heading, toward(this.from, this.to), 10 * dt);
    this.arc(clamp((t - 0.25) / 0.75, 0, 1), 1.8);
  }

  // ---- his body

  /** Walks to a spot, and hops over what is in the way. Returns the metres left. */
  private go(dt: number, to: Spot, top: number): number {
    const goal = into(inset(this.plaza.lot, ROOM), to), left = apart(this, goal), was = { x: this.x, z: this.z };
    if (left > 0.15) this.heading = turnToward(this.heading, toward(this, goal), ANCHOR.turn * dt);
    this.walk(dt, left > 0.15 ? Math.min(top, left * 5) : 0, goal);
    const want = this.speed * dt;
    this.stuck = left > 1.5 && want > 1e-4 && apart(this, was) < want * 0.35 ? this.stuck + dt : Math.max(0, this.stuck - dt);
    if (this.stuck > 0.35) this.hop();
    return left;
  }

  /** `to` is where his feet go, whichever way he looks. */
  private walk(dt: number, want: number, to?: Spot): void {
    this.speed += clamp(want - this.speed, -ANCHOR.brakes * dt, ANCHOR.gains * dt);
    const way = to ? toward(this, to) : this.heading, metres = this.speed * dt;
    if (metres <= 0) return;
    Object.assign(this, into(inset(this.plaza.lot, ROOM), ahead(this, way, metres)));
    this.world.unstick(this);
    const { walk, run, stride } = ANCHOR, was = this.gait, now = was + metres / lerp(...stride, clamp((this.speed - walk) / (run - walk), 0, 1));
    if ((was < 0.5 && now >= 0.5) || now >= 1) this.world.events.push({ type: 'anchorStep', side: now >= 1 ? 'L' : 'R', x: this.x, z: this.z, force: clamp(this.speed / 6, 0, 1) });
    this.gait = now % 1;
  }

  /** Called by the world as he is hurt: he does not skip a part of the fight. */
  guard(z: Zombie): void { if (z === this.zombie && this.floor > 0) z.health = Math.max(z.health, z.fullHealth * this.floor); }

  /** Whether something of his would hurt the player within some seconds if they stayed where they are. */
  threatens(within: number): boolean {
    const { world, act, actPhase: part, desk, weather: w } = this, p = world.player, own = within * world.headPace(this.zombie), left = this.lasts - this.actTime, { slam, drop, desk: thrown, smash, swing, van } = ANCHOR_ATTACKS;
    if (!this.alive || this.phase !== 'fight') return false;
    if (desk.state === 'flying' && thrown.flight - desk.age < within && apart(p, desk.to) < thrown.radius + PLAYER.radius) return true;
    if (w?.kind === 'lightning' && this.strikes! > 0 && this.strikes! < within && w.squares[this.squareAt(p)]) return true;
    for (const v of this.vans) if (v.slid >= 0 && !v.struck && offLine(p, v, ahead(v, toward(v.from, v.to), Math.min(apart(v, v.to), van.speed * within) + 2.7)) < van.wide + PLAYER.radius) return true;
    if (own <= 0) return false;
    const soon = left + (part === 'windup' && act !== 'move' ? ANCHOR_ACTS[act].hit : 0) < own;
    if (act === 'slam' && part !== 'recover') return soon && apart(p, this.aim) < slam.radius + PLAYER.radius;
    if (act === 'drop' && part === 'hit') return soon && apart(p, this.aim) < drop.radius + PLAYER.radius;
    if (act === 'smash' && part !== 'recover') return soon && apart(p, desk) < smash.reach;
    if (act === 'scream') return ((part === 'windup' && left < own) || part === 'hit') && this.hears(p) && !this.muffled();
    if (act !== 'swing' || part !== 'hit' || !this.mic) return false;
    const d = apart(this, p), rate = (swing.turns * Math.PI * 2) / ANCHOR_ACTS.swing.hit, off = angleDelta(this.spun * this.side, toward(this, p)) * this.side;
    return d < apart(this, this.mic) + PLAYER.radius && off > 0 && off < rate * own + 0.2;
  }

  // ---- his end

  /** Called by the world when he has no health left. */
  fall(xp: number): void {
    if (!this.alive) return;
    this.phase = 'dying'; this.deadFor = 0;
    this.act = 'move'; this.next('windup'); this.mic = null; this.vanAt = -1;
    this.weather = null; this.speed = 0;
    if (this.desk.state === 'hauled' || this.desk.state === 'held') this.breakDesk();
    for (const w of this.wires) w.live = 0;
    for (const g of this.gear) if (g.body) { this.world.removeZombie(g.body); g.body = null; }
    this.world.events.push({ type: 'anchorDied', x: this.x, z: this.z, xp });
  }

  private die(dt: number): void {
    const { stands, ends, falls } = ANCHOR_DEATH, { world, x, z } = this, was = this.deadFor, now = (this.deadFor += dt), at = (t: number) => was < t && now >= t;
    this.y = Math.max(0, this.y - 12 * dt);
    for (const beat of ['stands', 'tie', 'speaks', 'bursts', 'card', 'falls', 'down', 'gate'] as const) if (at(ANCHOR_DEATH[beat])) world.events.push({ type: 'anchorBeat', beat, x, z });
    this.dark = Math.max(0, this.dark - (now > stands ? dt / 0.6 : 0));
    // Every camera is on him, and he looks into this one.
    if (this.spot.mends <= 0 || now > stands) { this.spot.mends = 0; const k = 1 - Math.exp(-5 * dt); this.spot.x += (x - this.spot.x) * k; this.spot.z += (z - this.spot.z) * k; }
    if (now > stands - 0.5) this.heading = turnToward(this.heading, 0, 4 * dt);
    if (now < falls) this.touch();
    if (at(ANCHOR_DEATH.open)) world.openPlaza();
    if (now >= ends) this.phase = 'dead';
  }
}

/** What stands on the plaza from the start and can be bumped into: the studio's window sill, the light towers and the crane. */
export function standsOn(world: World, { x, z }: Plaza): void {
  const { window: w, towers, crane, vans, van } = PLAZA;
  world.setCollider({ kind: 'box', x: x + (w.x0 + w.x1) / 2, z: z - 0.25, hx: (w.x1 - w.x0) / 2, hz: 0.25, cos: 1, sin: 0, low: true, surface: 'brick' });
  for (const t of [...towers, crane]) world.setCollider({ kind: 'circle', x: x + t.x, z: z + t.z, r: 0.4, low: true, surface: 'metal' });
  for (const v of vans) world.setCollider({ kind: 'box', x: x + v.x, z: z + v.z, hx: van[0] / 2, hz: van[2] / 2, cos: Math.cos(v.turn * DEG), sin: Math.sin(v.turn * DEG), low: false, surface: 'metal' });
}
