import type { Rect } from '../data/level';
import { PLAYER } from '../data/player';
import { PLUNGE, PUMPER, PUMPER_ACTS, PUMPER_ATTACKS, PUMPER_DEATH, PUMPER_DRINKS, PUMPER_SCENE, type PumperAct, type PumperPhase, type Station } from '../data/pumper';
import { overHole } from '../data/station';
import { angleDelta, clamp, headingOf, lerp, turnToward } from './math';
import type { LevelBoss } from './levelboss';
import type { World, Zombie } from './world';

/** A gas can on its way from his hand to the ground. */
export interface FlyingCan { id: number; x: number; y: number; z: number; from: { x: number; z: number }; to: { x: number; z: number }; age: number }
type Spot = { x: number; z: number };
type Doing = Exclude<PumperAct, 'move' | 'reel'>;

const inset = (r: Rect, by: number): Rect => ({ x0: r.x0 + by, x1: r.x1 - by, z0: r.z0 + by, z1: r.z1 - by });
const into = (r: Rect, { x, z }: Spot): Spot => ({ x: clamp(x, r.x0, r.x1), z: clamp(z, r.z0, r.z1) });
const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);
/** Metres somebody keeps from an island as they walk round it. */
const ROUND = 0.65;
/** Metres in front of him that the tip of the nozzle is, and from his middle to the edge of the lot. */
const NOZZLE = 0.9, ROOM = 0.7;
/** Where he looks as he fires for the first time, between the player in the west and the camera in the south. */
const SHOWN = -0.95;

/** Whether the straight way from `a` to `b` goes through the inside of a rectangle. */
function crosses(r: Rect, a: Spot, b: Spot): boolean {
  let near = 0, far = 1;
  for (const [p, v, lo, hi] of [[a.x, b.x - a.x, r.x0, r.x1], [a.z, b.z - a.z, r.z0, r.z1]]) {
    if (Math.abs(v) < 1e-9) { if (p <= lo || p >= hi) return false; continue; }
    const t = (lo - p) / v, u = (hi - p) / v;
    near = Math.max(near, Math.min(t, u)); far = Math.min(far, Math.max(t, u));
  }
  return near < far - 1e-6;
}

/** The way round the islands: `to` itself if nothing is in between, or the corner to go to first. */
export function detour({ pump, wreck, island: [w, d] }: Station, from: Spot, to: Spot): Spot {
  for (const o of [pump, wreck].sort((a, b) => apart(from, a) - apart(from, b))) {
    const r = { x0: o.x - w / 2 - ROUND, x1: o.x + w / 2 + ROUND, z0: o.z - d / 2 - ROUND, z1: o.z + d / 2 + ROUND }, pad = 0.08;
    if (!crosses(r, from, to)) continue;
    const corners = [r.x0 - pad, r.x1 + pad].flatMap((x) => [r.z0 - pad, r.z1 + pad].map((z) => ({ x, z })));
    // From a corner on, straight there or along one more side.
    const rest = (c: Spot) => (crosses(r, c, to) ? Math.min(...corners.filter((q) => q !== c && !crosses(r, c, q)).map((q) => apart(c, q) + apart(q, to) + (crosses(r, q, to) ? 9 : 0))) : apart(c, to));
    const open = corners.filter((c) => !crosses(r, from, c));
    return (open.length ? open : corners).filter((c) => apart(from, c) > 0.02).sort((a, b) => apart(from, a) + rest(a) - apart(from, b) - rest(b))[0] ?? to;
  }
  return to;
}

/** The boss of the gas station, whose flamethrower is a pump and a road flare. */
export class Pumper implements LevelBoss {
  x: number; z: number; heading = 0;
  phase: 'enter' | 'fight' | 'dying' | 'dead' = 'enter';
  act: PumperAct = 'move';
  actPhase: PumperPhase = 'windup';
  actTime = 0;
  /** Seconds since the opening began. */
  time = 0;
  speed = 0;
  /** 0 to 1 over a full stride. The left foot lands at 0 and the right one at 0.5. */
  gait = 0;
  /** 0, 1 or 2. */
  anger = 0;
  /** Seconds since his health was gone, and since the hose began to wind round him. -1 before that. */
  deadFor = -1; winds = -1;
  /** What he points at. */
  aim: Spot;
  /** Cans gone from his hand in this throw. */
  throws = 0;
  flying: FlyingCan[] = [];
  /** The ground at the pump is gone. */
  open = false;
  readonly zombie: Zombie;
  private pause = 0.3;
  private readonly waits: Record<'sweep' | 'spin' | 'toss', number>;
  private want: { act: 'line' | 'sweep'; at: Spot; since: number } | null = null;
  private row = 0;
  /** Drinks he has had, and attacks since the last one. */
  drinks = 0;
  private since = 1;
  private bursts = 0;
  /** The way a sweep turns, and where it began. */
  private turns = 1; private begins = 0;
  private burnIn = 0;
  private rolled = false;
  /** Where the cans of this throw go. */
  targets: Spot[] = [];
  /** Cans on the ground that he has yet to light. */
  private cans: number[] = [];
  private grave: Spot | null = null;

  constructor(private readonly world: World, readonly station: Station) {
    [this.x, this.z] = station.route[0];
    this.aim = { x: this.x, z: this.z };
    this.waits = { sweep: PUMPER_ATTACKS.sweep.first, spin: PUMPER_ATTACKS.spin.first, toss: PUMPER_ATTACKS.toss.first };
    this.zombie = world.addZombie('pumper', this.x, this.z, 'chase');
    this.zombie.under = true;
    this.place();
  }

  get alive(): boolean { return this.deadFor < 0; }
  /** Health left, 1 to 0. */
  get share(): number { return clamp(this.zombie.health / this.zombie.fullHealth, 0, 1); }
  /** Health of the whole fight. */
  get whole(): number { return this.zombie.fullHealth; }
  /** Seconds into the opening, or -1. */
  get scene(): number { return this.phase === 'enter' ? this.time : -1; }
  /** The player can only watch. */
  get holds(): boolean { return this.phase === 'enter' && this.time < PUMPER_SCENE.whole; }
  /** The player is walked out of harm's way. */
  get guides(): boolean { return this.phase === 'dying'; }
  /** 0 to 1 through the part of what he does. For cans it runs once for each. */
  get t(): number { return this.act === 'move' || this.act === 'reel' ? 0 : clamp(this.actTime / PUMPER_ACTS[this.act][this.actPhase], 0, 1); }
  private get stuck(): boolean { return this.world.headPace(this.zombie) <= 0; }
  /** Which way round he turns with the fire: 1 if his heading grows, -1 if it shrinks, 0 if he does not. */
  get turning(): number { return this.act === 'sweep' || this.act === 'spin' ? Math.sign(this.turns) : 0; }
  /** Fire is about to come. */
  get warning(): boolean { return this.phase === 'fight' && this.actPhase === 'windup' && (this.act === 'line' || this.act === 'sweep' || this.act === 'spin'); }
  /** Fire that burns comes out of the nozzle. */
  get flaming(): boolean { return this.alive && this.phase === 'fight' && this.actPhase === 'hit' && (this.act === 'line' || this.act === 'sweep' || this.act === 'spin' || this.act === 'burst') && !this.stuck; }
  /** How much fire leaves the nozzle, 0 to 1. */
  get fire(): number {
    const { fire, dies } = PUMPER_SCENE;
    if (this.phase === 'enter') return this.time < fire || this.time > dies ? 0 : clamp(Math.min((this.time - fire) * 5, (dies - this.time) * 4), 0, 1);
    return this.flaming ? clamp(this.actTime * 10, 0, 1) : 0;
  }
  /** Where the fire starts, and how far it goes now. */
  get nozzle(): Spot { return { x: this.x + Math.sin(this.heading) * NOZZLE, z: this.z + Math.cos(this.heading) * NOZZLE }; }
  get reach(): number {
    if (this.phase === 'enter') return 5.5 * this.fire;
    if (!this.flaming) return 0;
    const most = this.act === 'burst' ? PUMPER_ATTACKS.burst.length : this.across(this.heading);
    return Math.min(most, this.actTime * PUMPER_ATTACKS.flame.speed);
  }
  /** 0 shut to 1 open. */
  get doors(): number { const { open, shuts } = PUMPER_SCENE; return this.phase !== 'enter' ? 0 : clamp((this.time - open) / 0.16, 0, 1) * (1 - clamp((this.time - shuts) / 0.7, 0, 1)); }

  /** Metres from the nozzle to the edge of the lot. */
  private across(heading: number): number {
    const { lot } = this.station, { x, z } = this.nozzle, dx = Math.sin(heading), dz = Math.cos(heading);
    const to = (p: number, v: number, lo: number, hi: number) => (Math.abs(v) < 1e-6 ? Infinity : ((v > 0 ? hi : lo) - p) / v);
    return Math.max(0, Math.min(to(x, dx, lot.x0, lot.x1), to(z, dz, lot.z0, lot.z1)));
  }

  /** Whether fire of this length and direction reaches somebody. */
  private burns({ x, z }: Spot, heading: number, length: number): boolean {
    const { narrow, widens } = this.act === 'line' ? PUMPER_ATTACKS.line : PUMPER_ATTACKS.flame, wide = this.act === 'line' ? Infinity : PUMPER_ATTACKS.flame.wide, n = { x: this.x + Math.sin(heading) * NOZZLE, z: this.z + Math.cos(heading) * NOZZLE }, dx = x - n.x, dz = z - n.z;
    const along = dx * Math.sin(heading) + dz * Math.cos(heading), off = Math.abs(dx * Math.cos(heading) - dz * Math.sin(heading));
    // From right beside the nozzle on. Behind him nobody is burnt.
    return along > -0.6 && along < length + PLAYER.radius && off < Math.min(wide, narrow + Math.max(0, along) * widens) + PLAYER.radius * 0.7;
  }

  update(dt: number): void {
    this.land(dt);
    if (!this.alive) { this.time += dt; this.die(dt); return; }
    if (this.phase === 'enter') { this.enter(dt); this.place(); return; }
    this.time += dt;
    const own = dt * this.world.headPace(this.zombie);
    if (this.world.player.dead) { this.rest(); this.walk(dt, 0); }
    else if (own > 0) this.fight(own);
    else this.speed = 0;
    this.place();
    this.touch();
  }

  // ---- the opening

  private enter(dt: number): void {
    const { kick, open, pump, nozzle, flare, light, points, fire, whole, ends } = PUMPER_SCENE, was = this.time, now = (this.time += dt), { world, x, z } = this;
    const beat = (t: number, name: 'kick' | 'open' | 'nozzle' | 'flare' | 'light' | 'scream') => { if (was < t && now >= t) world.events.push({ type: 'pumperScene', beat: name, x, z }); };
    beat(kick, 'kick'); beat(open, 'open'); beat(nozzle, 'nozzle'); beat(flare, 'flare'); beat(light, 'light');
    if (now >= open) this.follow(clamp((now - open) / (pump - open), 0, 1), dt);
    if (now >= pump) this.heading = turnToward(this.heading, now < nozzle + 0.15 ? Math.PI : SHOWN, (now < nozzle ? 12 : 5) * dt);
    if (now >= points) this.aim = { x: this.x + Math.sin(SHOWN) * 6, z: this.z + Math.cos(SHOWN) * 6 };
    beat(fire, 'scream');
    if (was < fire && now >= fire) world.events.push({ type: 'pumperRoar', why: 'enter', x, z });
    if (now >= whole) this.touch();
    if (now < ends) return;
    this.phase = 'fight';
    this.zombie.under = false;
    this.rest();
  }

  /** Along his way from the store to the pump. */
  private follow(share: number, dt: number): void {
    const { route } = this.station, legs = route.slice(1).map(([x, z], i) => Math.hypot(x - route[i][0], z - route[i][1])), all = legs.reduce((a, b) => a + b, 0);
    let left = share * all, i = 0;
    while (i < legs.length - 1 && left > legs[i]) left -= legs[i++];
    const k = clamp(left / legs[i], 0, 1), [x0, z0] = route[i], [x1, z1] = route[i + 1], x = lerp(x0, x1, k), z = lerp(z0, z1, k), moved = Math.hypot(x - this.x, z - this.z);
    this.x = x; this.z = z;
    this.speed = share < 1 && dt > 0 ? moved / dt : 0;
    if (share < 1) this.heading = turnToward(this.heading, headingOf(x1 - x0, z1 - z0), 9 * dt);
    this.stride(moved);
  }

  /** On to where the fight starts. */
  skip(): void {
    if (!this.holds) return;
    const { nozzle, whole } = PUMPER_SCENE;
    if (this.time < nozzle) this.world.events.push({ type: 'pumperScene', beat: 'nozzle', x: this.x, z: this.z });
    this.time = whole - 1e-6;
    this.follow(1, 0);
    this.heading = SHOWN;
  }

  // ---- fighting

  private fight(dt: number): void {
    const fast = dt * (1 + PUMPER.rage * this.anger);
    for (const id of ['sweep', 'spin', 'toss'] as const) this.waits[id] -= fast;
    this.pause -= fast;
    // Fire that is out burns on to its end, but he breaks off a warning for a drink.
    if (this.thirsty && this.act !== 'drink' && (this.act === 'move' || this.actPhase !== 'hit')) {
      this.drinks++; this.since = 0; this.row = 0;
      this.begin('drink', this.heading);
    }
    if (this.act === 'move') this.stalk(dt);
    else { this.actTime += dt; this.perform(dt); }
  }

  private get thirsty(): boolean { return this.since > 0 && !this.flying.length && this.share <= (PUMPER_DRINKS.at[this.drinks] ?? -1); }

  /** A little more health with every moment he swallows. */
  private swallow(dt: number): void {
    const { zombie: z, world, x, actTime: now } = this, { heals, gulps } = PUMPER_DRINKS, { hit } = PUMPER_ACTS.drink, was = Math.max(0, now - dt);
    z.health = Math.min(z.fullHealth, z.health + z.fullHealth * heals * (Math.min(now, hit) - was) / hit);
    gulps.forEach((at, i) => { if (was < at && now >= at) world.events.push({ type: 'pumperGulp', n: i + 1, of: gulps.length, x, z: this.z }); });
  }

  private stalk(dt: number): void {
    const { player: p } = this.world, { burst, line } = PUMPER_ATTACKS, d = apart(this, p);
    // Somebody who stays at his feet is burnt twice, and then he goes on with the rest.
    if (d < burst.near && this.pause <= 0.3 && this.bursts < 2) { this.bursts++; this.begin('burst', headingOf(p.x - this.x, p.z - this.z)); return; }
    if (this.pause <= 0 && !this.row) {
      if (this.waits.spin <= 0) { this.spin(); return; }
      if (this.waits.sweep <= 0 && this.want?.act !== 'sweep') this.want = { act: 'sweep', at: this.perch(), since: 0 };
      else if (this.waits.toss <= 0 && this.want?.act !== 'sweep') { this.toss(); return; }
    }
    this.want ??= { act: 'line', at: { x: 0, z: 0 }, since: 0 };
    const { want } = this;
    want.since += dt;
    // Not right on top of them, and not at the other end of the lot.
    if (want.act === 'line') { const far = line.keeps / Math.max(0.5, d); want.at = into(inset(this.station.lot, ROOM), { x: p.x + (this.x - p.x) * far, z: p.z + (this.z - p.z) * far }); }
    const left = this.goTo(dt, want.at, want.act === 'sweep' || apart(this, want.at) > 2.5 ? PUMPER.run : PUMPER.walk);
    if (left < 0.6 || this.pause < 0.15) this.heading = turnToward(this.heading, headingOf(p.x - this.x, p.z - this.z), PUMPER.turn * 1.5 * dt);
    if (this.pause > 0) return;
    if (want.act === 'sweep') {
      if (left > 0.35 && want.since < 7) return;
      const top = want.at.z < this.station.z + 7, { lot } = this.station, side = p.x > this.x ? 1 : -1;
      // From the middle of the side nearer to the player, over what is in front of him, to the middle of the other.
      const edge = (s: number) => headingOf((s > 0 ? lot.x1 : lot.x0) - this.x, (lot.z0 + lot.z1) / 2 - this.z);
      this.begins = edge(side); this.turns = angleDelta(this.begins, edge(-side));
      // The short way round is the one that goes past the front of him.
      if (Math.cos(this.begins + this.turns / 2) * (top ? 1 : -1) < 0) this.turns -= Math.sign(this.turns) * Math.PI * 2;
      this.begin('sweep', this.begins);
      return;
    }
    this.row ||= line.row[this.anger];
    this.begin('line', headingOf(p.x - this.x, p.z - this.z));
  }

  /** Away from the player first, then all the way round, either way. */
  private spin(): void {
    const { player: p, rng } = this.world;
    this.begins = headingOf(this.x - p.x, this.z - p.z); this.turns = rng() < 0.5 ? Math.PI * 2 : -Math.PI * 2;
    this.begin('spin', this.begins);
  }

  /** Where a turn with the fire has got to. */
  private turned(t: number): number { return this.begins + this.turns * (this.act === 'spin' ? t : t * t * (3 - 2 * t) * 0.3 + t * 0.7); }

  /** Top or bottom, whichever is nearer. */
  private perch(): Spot { const { top, bottom } = this.station; return apart(this, top) < apart(this, bottom) ? top : bottom; }

  private begin(act: Doing, heading: number): void {
    if (act !== 'drink') this.since++;
    this.act = act; this.want = null;
    this.next('windup');
    this.aim = { x: this.x + Math.sin(heading) * 8, z: this.z + Math.cos(heading) * 8 };
    this.way = heading;
    this.world.events.push({ type: 'pumperWindup', act, x: this.x, z: this.z });
  }
  /** Which way the fire will go. */
  way = 0;

  private next(phase: PumperPhase): void { this.actPhase = phase; this.actTime = 0; }
  private rest(): void { this.act = 'move'; this.next('windup'); this.want = null; this.pause = lerp(...PUMPER.pause, this.world.rng()); }

  private perform(dt: number): void {
    const act = this.act as Doing, { world } = this, { t, actPhase: part } = this, ends = this.actTime >= PUMPER_ACTS[act][part];
    // He stands in place for all of it.
    this.walk(dt, 0);
    const turns = (act === 'sweep' || act === 'spin') && part === 'hit';
    if (turns) this.way = this.turned(t);
    if (act === 'line' && !world.player.dead) {
      const { tracks, locks, follows } = PUMPER_ATTACKS.line, p = world.player, rate = part === 'hit' ? follows[this.anger] : part === 'windup' && t < locks ? tracks : 0;
      this.way = turnToward(this.way, headingOf(p.x - this.x, p.z - this.z), rate * dt);
    }
    if (act !== 'toss' || part !== 'hit') this.heading = turns ? this.way : turnToward(this.heading, this.way, PUMPER.turn * 1.6 * dt);
    this.aim = act === 'toss' || act === 'shot' ? this.aim : { x: this.x + Math.sin(this.way) * 8, z: this.z + Math.cos(this.way) * 8 };
    if (this.flaming) this.scorch(dt);
    if (act === 'toss' && part === 'hit') this.hurl(dt, t);
    if (act === 'drink' && part === 'hit') this.swallow(dt);
    if (!ends) return;
    if (part === 'windup') {
      this.heading = act === 'toss' ? this.heading : this.way;
      this.next('hit');
      this.burnIn = 0; this.rolled = false;
      if (act === 'shot') this.light();
      else if (act !== 'toss' && act !== 'drink') world.events.push({ type: 'pumperFire', act, seconds: PUMPER_ACTS[act].hit, ...this.nozzle });
    } else if (part === 'hit') {
      if (act === 'toss' && this.throws < this.targets.length) this.next('hit');
      else if (act === 'shot' && this.cans.length) { this.next('hit'); this.light(); }
      else {
        this.next('recover');
        if (act !== 'drink') return;
        this.anger = Math.min(this.drinks, 2);
        world.events.push({ type: 'pumperHeals', x: this.x, z: this.z }, { type: 'pumperRoar', why: 'anger', x: this.x, z: this.z });
        this.waits.toss = 0;
      }
    } else this.finish(act);
  }

  private finish(act: Doing): void {
    const { rng, player: p } = this.world, { sweep, spin, toss } = PUMPER_ATTACKS;
    if (act === 'toss') {
      // Until the last of them lies still.
      if (this.flying.length) { this.actTime = 0; return; }
      if (this.cansLeft().length) { const can = this.cansLeft()[0]; this.begin('shot', headingOf(can.x - this.x, can.z - this.z)); this.aim = { x: can.x, z: can.z }; return; }
    }
    if (act === 'toss' || act === 'shot') this.waits.toss = lerp(...toss.wait, rng());
    if (act === 'sweep') this.waits.sweep = lerp(...sweep.wait, rng());
    if (act === 'spin') this.waits.spin = lerp(...spin.wait, rng());
    if (act !== 'burst') this.bursts = 0;
    this.rest();
    if (act === 'line' && --this.row > 0) this.pause = 0.05;
    if (act === 'burst' && apart(this, p) < 5) this.pause = 0.4;
  }

  // ---- fire

  private scorch(dt: number): void {
    const { world, act } = this, p = world.player, { flame, burst } = PUMPER_ATTACKS;
    this.burnIn -= dt;
    if (p.dead || !this.burns(p, this.heading, this.reach)) return;
    if (p.roll) { if (!this.rolled) { this.rolled = true; world.bossCards.dodged(); } return; }
    if (this.burnIn > 0) return;
    this.burnIn = flame.every;
    world.damagePlayer(0, { fire: (act === 'burst' ? burst.fire : flame.fire) * world.bossCards.taken() }, true);
  }

  // ---- gas cans

  private toss(): void {
    const { player: p, rng } = this.world, { many, round, apart: gap, clear } = PUMPER_ATTACKS.toss, room = inset(this.station.lot, 1), { pump, wreck, island: [w, d] } = this.station;
    const fits = (o: Spot) => apart(o, this) > clear && this.targets.every((q) => apart(o, q) > gap) && [pump, wreck].every((i) => Math.abs(o.x - i.x) > w / 2 + 0.6 || Math.abs(o.z - i.z) > d / 2 + 0.6);
    this.targets = [];
    const first = into(room, { x: p.x + p.vx * 0.6, z: p.z + p.vz * 0.6 });
    if (fits(first)) this.targets.push(first);
    for (let i = 0; i < 60 && this.targets.length < many[this.anger]; i++) {
      const a = rng() * Math.PI * 2, r = lerp(...round, rng()), o = into(room, { x: p.x + Math.sin(a) * r, z: p.z + Math.cos(a) * r });
      if (fits(o)) this.targets.push(o);
    }
    this.throws = 0; this.cans = [];
    if (!this.targets.length) { this.waits.toss = 2; return; }
    this.begin('toss', headingOf(this.targets[0].x - this.x, this.targets[0].z - this.z));
    this.aim = this.targets[0];
  }

  private hurl(dt: number, t: number): void {
    const to = this.targets[this.throws], { from, leaves } = PUMPER_ATTACKS.toss;
    if (!to) return;
    this.aim = to;
    this.heading = turnToward(this.heading, headingOf(to.x - this.x, to.z - this.z), 9 * dt);
    if (t < leaves || this.actTime - dt >= leaves * PUMPER_ACTS.toss.hit) return;
    this.throws++;
    const at = { x: this.x + Math.sin(this.heading) * 0.5, z: this.z + Math.cos(this.heading) * 0.5 };
    this.flying.push({ id: this.world.newId(), ...at, y: from, from: at, to, age: 0 });
    this.world.events.push({ type: 'pumperToss', x: at.x, z: at.z });
  }

  /** Moves the cans in the air. On the ground they are like any other thing that explodes. */
  private land(dt: number): void {
    const { flight, high, from } = PUMPER_ATTACKS.toss, { world } = this;
    for (const c of this.flying) {
      c.age += dt;
      const t = clamp(c.age / flight, 0, 1);
      c.x = lerp(c.from.x, c.to.x, t); c.z = lerp(c.from.z, c.to.z, t);
      c.y = from * (1 - t) + 4 * high * t * (1 - t) + 0.22 * t;
      if (t < 1) continue;
      this.cans.push(world.dropCan(c.x, c.z));
      world.events.push({ type: 'canLands', x: c.x, z: c.z });
    }
    this.flying = this.flying.filter((c) => c.age < flight);
  }

  private cansLeft() { return this.world.objects.filter((o) => this.cans.includes(o.id) && o.fuse === undefined); }

  /** A dart of fire to the next can. Those that went off by themselves are left out. */
  private light(): void {
    const [can] = this.cansLeft();
    if (!can) { this.cans = []; return; }
    this.cans = this.cans.filter((id) => id !== can.id);
    this.aim = { x: can.x, z: can.z };
    this.way = this.heading = headingOf(can.x - this.x, can.z - this.z);
    can.fuse = apart(this, can) / PUMPER_ATTACKS.flame.speed + 0.1;
    this.world.events.push({ type: 'pumperFire', act: 'shot', seconds: PUMPER_ACTS.shot.hit, ...this.nozzle });
  }

  // ---- his body

  /** Walks to a spot, round whatever is in the way. Returns the metres left. */
  private goTo(dt: number, to: Spot, top: number): number {
    const left = apart(this, to), step = detour(this.station, this, to);
    if (left > 0.12) this.heading = turnToward(this.heading, headingOf(step.x - this.x, step.z - this.z), PUMPER.turn * 1.5 * dt);
    this.walk(dt, left > 0.12 ? Math.min(top * (1 + PUMPER.rage * this.anger), left * 5) : 0, step);
    return left;
  }

  /** `to` is where his feet go, whichever way he looks. */
  private walk(dt: number, want: number, to?: Spot): void {
    this.speed += clamp(want - this.speed, -PUMPER.brakes * dt, PUMPER.gains * dt);
    const way = to ? headingOf(to.x - this.x, to.z - this.z) : this.heading, metres = this.speed * dt;
    Object.assign(this, into(inset(this.station.lot, ROOM), { x: this.x + Math.sin(way) * metres, z: this.z + Math.cos(way) * metres }));
    this.world.unstick(this);
    this.stride(metres);
  }

  private stride(metres: number): void {
    const { walk, run, stride } = PUMPER, was = this.gait, now = was + metres / lerp(...stride, clamp((this.speed - walk) / (run - walk), 0, 1));
    if ((was < 0.5 && now >= 0.5) || now >= 1) this.world.events.push({ type: 'pumperStep', side: now >= 1 ? 'L' : 'R', x: this.x, z: this.z, force: clamp(this.speed / 6, 0, 1) });
    this.gait = now % 1;
  }

  private place(): void { const { zombie: z } = this; z.x = this.x; z.z = this.z; z.heading = this.heading; }

  /** Nobody stands inside him. */
  private touch(): void {
    const p = this.world.player, dx = p.x - this.x, dz = p.z - this.z, d = Math.hypot(dx, dz) || 0.01, least = PUMPER.radius + PLAYER.radius;
    if (p.roll || p.dead || d >= least) return;
    p.x = this.x + (dx / d) * least; p.z = this.z + (dz / d) * least;
    this.world.unstick(p);
  }

  /** Whether something of his would hurt the player within some seconds if they stayed where they are. */
  threatens(within: number): boolean {
    const p = this.world.player, own = within * this.world.headPace(this.zombie);
    if (!this.alive || this.phase !== 'fight' || own <= 0) return false;
    const { act } = this;
    if (act !== 'line' && act !== 'sweep' && act !== 'spin' && act !== 'burst') return false;
    const long = act === 'burst' ? PUMPER_ATTACKS.burst.length : 40;
    if (this.actPhase === 'windup') return PUMPER_ACTS[act].windup - this.actTime < own && this.burns(p, this.way, long);
    if (this.actPhase !== 'hit') return false;
    if (act !== 'sweep' && act !== 'spin') return this.burns(p, this.way, long);
    const t = clamp((this.actTime + own) / PUMPER_ACTS[act].hit, 0, 1), soon = this.turned(t);
    return this.burns(p, this.way, long) || this.burns(p, soon, long) || [0.2, 0.4, 0.6, 0.8].some((k) => this.burns(p, lerp(this.way, soon, k), long));
  }

  // ---- his end

  /** Called by the world when he has no health left. */
  fall(xp: number): void {
    if (!this.alive) return;
    this.phase = 'dying'; this.deadFor = 0;
    this.act = 'reel'; this.next('windup'); this.want = null;
    this.grave = [...this.station.graves].sort((a, b) => apart(this, a) - apart(this, b))[0];
    this.world.events.push({ type: 'pumperDied', x: this.x, z: this.z, xp });
  }

  private die(dt: number): void {
    const { pulls, snap, lit, burns, pump, knees, falls, out, still, stumble } = PUMPER_DEATH, { world } = this, grave = this.grave!, from = this.station.pump;
    this.deadFor += dt;
    if (this.winds < 0) {
      const left = this.goTo(dt, grave, Math.max(stumble.speed, apart(this, grave) / Math.max(0.1, stumble.most - this.deadFor)));
      this.touch();
      if ((left > 0.3 || this.deadFor < stumble.least) && this.deadFor < stumble.most) return;
      this.winds = 0; this.speed = 0;
      return;
    }
    const was = this.winds, now = (this.winds += dt), at = (t: number) => was < t && now >= t, { x, z } = this;
    const beat = (t: number, name: 'pull' | 'snap' | 'lit' | 'pump' | 'burns' | 'falls' | 'out') => { if (at(t)) world.events.push({ type: 'pumperBeat', beat: name, x, z }); };
    // His back to the pump, so that he pulls at the hose with all of him.
    this.heading = turnToward(this.heading, headingOf(x - from.x, z - from.z), 4 * dt);
    this.speed = 0;
    // What is left of him can be stepped over.
    if (now < falls) this.touch();
    for (const t of pulls) beat(t, 'pull');
    beat(snap, 'snap'); beat(lit, 'lit'); beat(burns, 'burns');
    if (at(pump)) { this.open = true; world.blowPump(this.station); }
    beat(pump, 'pump'); beat(knees, 'falls'); beat(falls, 'falls'); beat(out, 'out');
    if (now >= still) this.phase = 'dead';
  }

  /** Which way the player has to go to wait at the other side of the lot, or null once there. */
  guide(): Spot | null {
    const p = this.world.player, to = [...this.station.safe].sort((a, b) => apart(p, a) - apart(p, b))[0];
    if (!this.guides || apart(p, to) < 0.3) return null;
    const next = detour(this.station, p, to), d = apart(p, next) || 1;
    // Past him, not into him.
    const dx = (next.x - p.x) / d, dz = (next.z - p.z) / d, ex = this.x - p.x, ez = this.z - p.z, ahead = ex * dx + ez * dz, off = ex * dz - ez * dx;
    if (ahead < 0 || ahead > 3 || Math.abs(off) > 1.4) return { x: dx, z: dz };
    const side = off > 0 ? -1 : 1, ax = dx + dz * side * 1.2, az = dz - dx * side * 1.2, n = Math.hypot(ax, az);
    return { x: ax / n, z: az / n };
  }

  /** Metres from the rim of the hole, less than zero over it. */
  static rim({ x, z, hole }: Station, at: Spot): number { const k = overHole(at.x - x, at.z - z); return k < 1e-6 ? -hole.rz : apart(at, hole) * (1 - 1 / k); }
  /** The player has come close enough to jump in. */
  get beckons(): boolean { return this.phase === 'dead' && Pumper.rim(this.station, this.world.player) < PLUNGE.rim; }
}


/** The islands, and the store. */
export const standsIn = (world: World, s: Station): void => {
  const box = (x: number, z: number, hx: number, hz: number, low: boolean) => world.colliders.push({ kind: 'box', x, z, hx, hz, cos: 1, sin: 0, low, surface: low ? 'metal' : 'brick' });
  const [w, d] = s.island;
  box((s.store.x0 + s.store.x1) / 2, (s.store.z0 + s.store.z1) / 2, (s.store.x1 - s.store.x0) / 2, (s.store.z1 - s.store.z0) / 2, false);
  for (const o of [s.pump, s.wreck]) box(o.x, o.z, w / 2, d / 2, true);
  world.colliders.push({ kind: 'box', x: s.pump.x, z: s.pump.z, hx: 0.55, hz: 0.35, cos: 1, sin: 0, low: false, surface: 'metal' });
};

