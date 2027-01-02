import { PLAYER } from '../data/player';
import { BARE, BLAZE, BOAT, CAPTAIN, CAPTAIN_ACTS, CAPTAIN_ATTACKS, CAPTAIN_DEATH, CAPTAIN_EDGE, CAPTAIN_SCENE, FUEL, HAULING, LEAST, RAMMING, sail, SHELLS, SINKING, type CaptainAct, type CaptainPhase } from '../data/captain';
import { CRATE, CRATES, DECKS, HINGE, inside, JUMP, LAST, PIECES, PIER, STACKS, type Pier } from '../data/pier';
import { into, middle, outside, toEdge, type Shape } from '../data/rink';
import type { BoxCollider } from './collision';
import { angleDelta, clamp, headingOf, lerp, rad, turnToward } from './math';
import { offLine } from './ratking';
import type { LevelBoss } from './levelboss';
import type { World, Zombie } from './world';

export type Spot = { x: number; z: number };
type Doing = Exclude<CaptainAct, 'move'>;
type Clock = 'slam' | 'pull' | 'throw' | 'topple' | 'crane' | 'drag' | 'rush';
/** Something comes down or up here. `k` goes to 1 as it does. */
export interface CaptainDanger extends Spot { radius: number; k: number; what: 'slam' | 'crate' | 'punch' | 'lands' }
/** A container: on top of another one, on its way down off it, on the deck, in his arms, in the air, going over the side, or in the river. */
export interface Crate extends Spot { i: number; rot: number; tint: number; y: number; state: 'stacked' | 'falls' | 'lies' | 'held' | 'flies' | 'sinks' | 'gone'; age: number; from: Spot & { rot: number; y: number }; to: Spot & { rot: number } }
export interface Blaze extends Spot { age: number; lasts: number; r: number }
/** The anchor when it is not simply in his hand. `out` metres of chain, `caught` whatever hangs on it. */
export interface Throw extends Spot { way: number; out: number; back: boolean; caught: 'player' | number | null }

const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);
const toward = (a: Spot, b: Spot) => headingOf(b.x - a.x, b.z - a.z);
const ahead = (o: Spot, way: number, metres: number): Spot => ({ x: o.x + Math.sin(way) * metres, z: o.z + Math.cos(way) * metres });
const smooth = (a: number, b: number, t: number) => { const k = clamp((t - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
const DEG = Math.PI / 180;
/** What he and the player keep from the edge of the deck. */
const ROOM = 1.25, EDGE = PLAYER.radius * 0.8;
/** The squares he finds his way over: how far he keeps from what stands there. */
const NEAR = 1.1, X0 = -62, Z0 = -10, WIDE = 66, DEEP = 21;

/** Metres from a spot to a box, 0 inside of it. */
const toBox = (o: Spot, b: Spot & { rot: number }, long: number, wide: number): number => {
  const c = Math.cos(b.rot), s = Math.sin(b.rot), dx = o.x - b.x, dz = o.z - b.z, u = dx * c - dz * s, v = dx * s + dz * c;
  return Math.hypot(Math.max(0, Math.abs(u) - long), Math.max(0, Math.abs(v) - wide));
};
/** The nearest spot `r` metres outside of a box. */
const offBox = (o: Spot, b: Spot & { rot: number }, long: number, wide: number, r: number): Spot => {
  if (toBox(o, b, long, wide) >= r) return o;
  const c = Math.cos(b.rot), s = Math.sin(b.rot), dx = o.x - b.x, dz = o.z - b.z; let u = dx * c - dz * s, v = dx * s + dz * c;
  if (long + r - Math.abs(u) < wide + r - Math.abs(v)) u = (u < 0 ? -1 : 1) * (long + r); else v = (v < 0 ? -1 : 1) * (wide + r);
  return { x: b.x + u * c + v * s, z: b.z - u * s + v * c };
};

/** The boss of the docks. Everything of his is a place in the world; `at` and `own` turn those out of and into metres from the foot of the pier. */
export class Captain implements LevelBoss {
  x: number; z: number; heading = 0;
  phase: 'enter' | 'fight' | 'dying' | 'dead' = 'enter';
  act: CaptainAct = 'move'; actPhase: CaptainPhase = 'windup'; actTime = 0;
  /** Seconds since the boat was handed over. */
  time = 0;
  speed = 0;
  /** 0 to 1 over two steps. */
  gait = 0;
  /** 0 the containers, 1 the boat, 2 from under the deck, 3 in the fog without his nets. */
  anger = 0;
  deadFor = -1;
  readonly zombie: Zombie;
  /** Clumps of barnacles he has lost. */
  bared = 0; private shell: number = SHELLS.health;
  readonly crates: Crate[];
  readonly boat: Spot & { heading: number; y: number; roll: number; pitch: number; state: 'sails' | 'rammed' | 'dragged' | 'lies' | 'sinks' };
  readonly orca: Spot & { heading: number; y: number; jaw: number; roll: number; state: 'follows' | 'lunges' | 'dead' | 'gone' };
  fires: Blaze[] = [];
  /** Seconds each pool of fuel still burns, or 0. Null before there are any. */
  pools: number[] | null = null;
  /** The foot of the pier burns, and nobody gets past there. */
  shut = false;
  /** Seconds since the deck gave way, or -1. */
  sunk = -1;
  /** Pieces that are gone, once it is in pieces. */
  readonly torn: boolean[] = PIECES.map(() => false);
  /** Boards he has come up through. */
  gaps: Spot[] = [];
  /** His anchor on its chain. */
  hook: Throw | null = null;
  /** Where the container that hangs from the crane is, and which way it swings. Null while it only hangs there. */
  swing: { x: number; z: number; from: number; k: number } | null = null;
  /** The last piece he stands on, once he is back up. */
  up = true;
  aim: Spot;
  from: Spot; to: Spot;
  way = 0; side = 1;
  /** 0 to 1: how thick the fog is, and whether the floodlights are out. */
  fog = 0; dark = false;
  /** His nets are off. */
  loose = false;
  /** The crane's arm lies across the gap. */
  crossable = false;
  piece = -1; private spot: Spot = { x: 0, z: 0 };
  private lasts = 0; private struck = false; private dodged = false; private pause = 0.4;
  private wants: Doing | null = null; private since = 0; private crate = -1; private lit = 0; private tick = 0; private left = 0; private settled = -1; private turn = 0; private under = 0;
  private readonly waits: Record<Clock, number>;
  private floor: number = CAPTAIN.parts[0];
  private readonly walls = new Map<number, BoxCollider>(); private hull: BoxCollider | null = null;
  private readonly steps = new Float32Array(WIDE * DEEP); private goal = -1; private stale = 0;
  /** Where the player was when the boat hit the ramp, and where he fell. */
  readonly stage: { player: Spot }; private fell: Spot = { x: 0, z: 0 }; private stood: Spot = { x: 0, z: 0 };

  constructor(private readonly world: World, readonly pier: Pier) {
    const { slam, pull, topple, crane, drag, rush } = CAPTAIN_ATTACKS, p = world.player;
    this.stage = { player: { x: p.x, z: p.z } };
    Object.assign(this, this.at(PIER.climbs)); this.x = this.at(PIER.climbs).x; this.z = this.at(PIER.climbs).z;
    this.aim = { x: p.x, z: p.z }; this.from = this.to = { x: this.x, z: this.z };
    this.waits = { slam: slam.first, pull: pull.first, throw: CAPTAIN_ATTACKS.throw.first, topple: topple.first, crane: crane.first, drag: drag.first, rush: rush.first };
    this.zombie = world.addZombie('captain', this.x, this.z, 'chase');
    this.zombie.under = true;
    this.crates = CRATES.map((o, i): Crate => { const at = { ...this.at(o), rot: rad(o.rot) }, to = o.falls ?? o; return { i, ...at, tint: o.tint, y: o.top ? CRATE.high : 0, state: o.top ? 'stacked' : 'lies', age: 0, from: { ...at, y: 0 }, to: { ...this.at(to), rot: rad(to.rot) } }; });
    for (const c of this.crates) if (c.state === 'lies') this.wall(c);
    for (const o of STACKS) if (o.solid) { const at = this.at(o), a = rad(o.rot); world.setCollider({ kind: 'box', x: at.x, z: at.z, hx: CRATE.long, hz: CRATE.wide, cos: Math.cos(a), sin: Math.sin(a), low: false, surface: 'metal' }); }
    world.setCover(this.at(PIER.crane), 1.7);
    this.boat = { ...sail(RAMMING, 0), state: 'sails' }; Object.assign(this.boat, this.at(this.boat));
    this.orca = { ...this.at({ x: -44, z: -14.5 }), heading: Math.PI / 2, y: -3, jaw: 0, roll: 0, state: 'follows' };
  }

  at(o: Spot): Spot { return { x: this.pier.x + o.x, z: this.pier.z + o.z }; }
  own(o: Spot): Spot { return { x: o.x - this.pier.x, z: o.z - this.pier.z }; }
  get alive(): boolean { return this.deadFor < 0; }
  /** The player still stands on the boat. */
  get aboard(): boolean { return this.phase === 'enter' && this.time < CAPTAIN_SCENE.thrown; }
  get share(): number { return clamp(this.zombie.health / this.zombie.fullHealth, 0, 1); }
  /** Health of the whole fight. */
  get whole(): number { return this.zombie.fullHealth; }
  /** Seconds into the opening, or -1. */
  get scene(): number { return this.phase === 'enter' ? this.time : -1; }
  /** The player can only watch. */
  get holds(): boolean { return (this.phase === 'enter' && this.time < CAPTAIN_SCENE.free) || (!this.alive && this.deadFor < CAPTAIN_DEATH.free); }
  /** The player hangs on the anchor. They can shoot, and roll off it. */
  get reels(): boolean { return this.hook?.caught === 'player'; }
  get t(): number { return this.act === 'move' || this.lasts <= 0 ? 0 : clamp(this.actTime / this.lasts, 0, 1); }
  get broken(): boolean { return this.sunk >= 0; }
  get standing(): number[] { return this.torn.flatMap((gone, i) => (gone ? [] : [i])); }
  /** His anchor is stuck in the deck. */
  get stuck(): boolean { return this.act === 'slam' && this.actPhase === 'recover' && this.t < 0.82; }
  /** Boards shake under the player, and he is about to come up. */
  get tense(): boolean { return this.alive && this.phase === 'fight' && this.broken && !this.up; }
  /** How far the last piece is tipped, in radians. */
  get tilt(): number {
    const D = CAPTAIN_DEATH, d = this.deadFor;
    return d < 0 ? 0 : lerp(D.steep * smooth(D.tips, D.slides + 0.9, d) + 0.012 * Math.sin(d * 5) * smooth(D.slides, D.holds, d), D.after, smooth(D.takes + 0.2, D.groans + 0.6, d));
  }
  /** How high the deck is at a spot, now that it tips. */
  height(o: Spot): number { const x = o.x - this.pier.x; return x > HINGE || !this.tilt ? 0 : (x - HINGE) * Math.sin(this.tilt); }
  private get rate(): number { return this.world.headPace(this.zombie) * (this.loose ? CAPTAIN.rage : 1); }

  // ---- the deck, and what stands on it

  private shapes(): readonly Shape[] { return this.broken ? this.standing.map((i) => PIECES[i]) : DECKS; }
  /** Whether there still is deck at a spot. */
  solid(o: Spot): boolean { const q = this.own(o); return this.shapes().some((s) => outside(s, q.x, q.z) <= 0); }
  /** The nearest spot of the deck. */
  private onDeck(o: Spot, inset: number): Spot {
    const q = this.own(o); let best: Spot = q, least = Infinity;
    for (const s of this.shapes()) { const to = into(s, q.x, q.z, inset), d = apart(to, q); if (d < least) { least = d; best = to; } }
    if (this.shut && !this.broken) best = { x: Math.min(best.x, PIER.foot - inset), z: best.z };
    return this.at(best);
  }
  pieceAt(o: Spot, but = -1): number {
    const q = this.own(o); let best = -1, least = Infinity;
    for (const i of this.standing) if (i !== but) { const d = outside(PIECES[i], q.x, q.z); if (d < least) { least = d; best = i; } }
    return best;
  }
  private onto(i: number, o: Spot, inset: number): Spot { const q = this.own(o); return this.at(into(PIECES[i], q.x, q.z, inset)); }
  middle(i: number): Spot { return this.at(middle(PIECES[i])); }

  private wall(c: Crate): void {
    this.unwall(c);
    this.walls.set(c.i, this.world.setCollider({ kind: 'box', x: c.x, z: c.z, hx: CRATE.long, hz: CRATE.wide, cos: Math.cos(c.rot), sin: Math.sin(c.rot), low: false, surface: 'metal' })); this.goal = -1;
  }
  private unwall(c: Crate): void { const w = this.walls.get(c.i); if (w) { this.world.dropCollider(w); this.walls.delete(c.i); this.goal = -1; } }
  /** Over the side, or through the deck. */
  private sinkCrate(c: Crate, way: number): void {
    if (c.state === 'sinks' || c.state === 'gone') return;
    this.unwall(c); const over = c.state === 'stacked' ? 2 : 0;
    c.state = 'sinks'; c.age = 0; c.from = { x: c.x, z: c.z, rot: c.rot, y: c.y + over * 0 }; c.to = { ...ahead(c, way, 3.4), rot: c.rot + 0.5 };
    this.world.events.push({ type: 'crateSinks', i: c.i, x: c.x, z: c.z });
  }
  /** Every box in the way of him and the player: containers, and the wreck. */
  private boxes(): (Spot & { rot: number; long: number; wide: number })[] {
    const out = this.crates.filter((c) => c.state === 'lies').map((c) => ({ x: c.x, z: c.z, rot: c.rot, long: CRATE.long, wide: CRATE.wide }));
    if (this.boat.state === 'lies' || this.boat.state === 'dragged') out.push(this.keel());
    return out;
  }
  /** The boat as a box. */
  private keel(): Spot & { rot: number; long: number; wide: number } { const { x, z, heading } = this.boat; return { x, z, rot: heading - Math.PI / 2, long: BOAT.half, wide: BOAT.wide - 0.35 }; }

  /** Keeps the player on the deck and out of what stands on it. Called after everything has moved. */
  keep(): void {
    const p = this.world.player;
    if (p.roll?.leap) return;
    if (this.scene >= 0 && this.time < CAPTAIN_SCENE.lands) return;
    let o: Spot = { x: p.x, z: p.z };
    if (this.crossable) o = this.ashore(o);
    else {
      const boxes = this.boxes();
      for (let turn = 0; turn < 4; turn++) { for (const b of boxes) o = offBox(o, b, b.long, b.wide, PLAYER.radius); o = this.onDeck(o, EDGE); }
    }
    if (apart(o, p) < 1e-4) return;
    p.x = o.x; p.z = o.z;
  }
  /** The last piece, the arm of the crane, and the shore. */
  private ashore(o: Spot): Spot {
    const q = this.own(o), { crane, shore } = PIER, tip = crane.falls, end = { x: crane.x - 6, z: lerp(crane.falls.z, crane.z, (crane.x - 6 - tip.x) / (crane.x - tip.x)) };
    const deck = into(PIECES[LAST], q.x, q.z, EDGE), land = { x: clamp(q.x, shore.x0, shore.x1), z: clamp(q.z, shore.z0, shore.z1) };
    const dx = end.x - tip.x, dz = end.z - tip.z, long = dx * dx + dz * dz, k = clamp(((q.x - tip.x) * dx + (q.z - tip.z) * dz) / long, 0, 1), on = { x: tip.x + dx * k, z: tip.z + dz * k }, off = apart(on, q), most = crane.wide - PLAYER.radius * 0.6;
    const arm = off <= most ? q : { x: on.x + ((q.x - on.x) / off) * most, z: on.z + ((q.z - on.z) / off) * most };
    return this.at([deck, land, arm].reduce((a, b) => (apart(b, q) < apart(a, q) ? b : a)));
  }
  /** Metres left to the way out, or 0 while there is none. */
  get toShore(): number { return this.crossable ? Math.max(0, this.pier.x + PIER.leave - this.world.player.x) : 0; }

  /** Where a dodge that way takes the player over a gap. Null if it is a roll. */
  hop(dx: number, dz: number): Spot | null {
    if (!this.broken || !this.alive) return null;
    const p = this.world.player, i = this.pieceAt(p), q = this.own(p), here = into(PIECES[i], q.x, q.z, 0.01);
    if (toEdge(PIECES[i], here.x, here.z, dx, dz) > JUMP.near) return null;
    let best: Spot | null = null, least = Infinity;
    for (const k of this.standing) {
      if (k === i) continue;
      for (const metres of [0, 2.5, 3.5, 4.5, 5.5, 6.5]) {
        const to = into(PIECES[k], here.x + dx * metres, here.z + dz * metres, JUMP.inside), far = apart(to, here), off = Math.abs(angleDelta(headingOf(dx, dz), headingOf(to.x - here.x, to.z - here.z)));
        if (far > JUMP.far || off > JUMP.wide) continue;
        const cost = off * 3 + far * 0.35;
        if (cost < least) { least = cost; best = to; }
      }
    }
    return best && this.free(this.at(best));
  }
  /** The same spot, or one beside the containers on its piece. */
  private free(o: Spot): Spot {
    const i = this.pieceAt(o); let to = o;
    for (let turn = 0; turn < 4; turn++) { for (const b of this.boxes()) to = offBox(to, b, b.long, b.wide, PLAYER.radius + 0.05); to = this.onto(i, to, 0.4); }
    return to;
  }
  /** Throws the player from boards that are gone to the nearest ones left. */
  private fling(): void {
    const p = this.world.player, to = this.free(this.onto(this.pieceAt(p), p, 1)), far = apart(p, to);
    if (p.dead) { p.x = to.x; p.z = to.z; return; }
    if (far < 0.05) return;
    if (this.reels) this.hook = null;
    p.aiming = null;
    p.roll = { x: (to.x - p.x) / far, z: (to.z - p.z) / far, done: 0, hit: [], leap: { x0: p.x, z0: p.z, x1: to.x, z1: to.z, seconds: Math.max(0.45, JUMP.seconds * (far / 5)) } };
    this.world.events.push({ type: 'playerLeaps', x: p.x, z: p.z, x1: to.x, z1: to.z });
  }
  private tear(i: number): void {
    if (this.torn[i] || i === LAST) return;
    const p = this.world.player, on = this.pieceAt(p) === i, mid = this.middle(i);
    this.torn[i] = true;
    this.world.events.push({ type: 'deckTears', piece: i, ...mid });
    for (const c of this.crates) { const q = this.own(c); if (c.state === 'lies' && outside(PIECES[i], q.x, q.z) < 0.6) this.sinkCrate(c, toward(mid, c)); }
    this.gaps = this.gaps.filter((g) => { const q = this.own(g); return outside(PIECES[i], q.x, q.z) > 0; });
    this.fires = this.fires.filter((f) => { const q = this.own(f); return outside(PIECES[i], q.x, q.z) > 0; });
    for (const o of this.world.pickups) { const q = this.own(o); if (outside(PIECES[i], q.x, q.z) < 0.4) Object.assign(o, this.onto(this.pieceAt(o), o, 0.8)); }
    if (on && !p.roll?.leap) this.fling();
    else if (p.roll?.leap) { const { leap } = p.roll, land = { x: leap.x1, z: leap.z1 }, q = this.own(land); if (outside(PIECES[i], q.x, q.z) < 0) { const to = this.free(this.onto(this.pieceAt(land), land, 1)); leap.x1 = to.x; leap.z1 = to.z; } }
  }

  // ---- finding his way round the containers

  private cell(o: Spot): number { const q = this.own(o); return clamp(Math.floor(q.x - X0), 0, WIDE - 1) + clamp(Math.floor(q.z - Z0), 0, DEEP - 1) * WIDE; }
  private spotOf(i: number): Spot { return this.at({ x: X0 + (i % WIDE) + 0.5, z: Z0 + Math.floor(i / WIDE) + 0.5 }); }
  private fits(o: Spot, boxes = this.boxes(), near = NEAR): boolean { return apart(this.onDeck(o, near), o) < 0.05 && boxes.every((b) => toBox(o, b, b.long, b.wide) > near); }
  /** How many squares it is from every one to a spot. */
  private flood(to: Spot): void {
    const goal = this.cell(to);
    if (goal === this.goal && this.stale > 0) return;
    this.goal = goal; this.stale = 0.5;
    const { steps } = this, boxes = this.boxes(), free = new Uint8Array(WIDE * DEEP);
    steps.fill(Infinity);
    for (let i = 0; i < free.length; i++) free[i] = this.fits(this.spotOf(i), boxes) ? 1 : 0;
    // Whoever stands close to a container stands on a square of their own.
    let near = goal; if (!free[goal]) { let least = 9; for (let i = 0; i < free.length; i++) if (free[i]) { const d = apart(this.spotOf(i), to); if (d < least) { least = d; near = i; } } }
    const todo = [near]; steps[near] = 0;
    for (let n = 0; n < todo.length; n++) { const i = todo[n], x = i % WIDE; for (const k of [x > 0 ? i - 1 : -1, x < WIDE - 1 ? i + 1 : -1, i - WIDE, i + WIDE]) if (k >= 0 && k < free.length && free[k] && steps[k] === Infinity) { steps[k] = steps[i] + 1; todo.push(k); } }
  }
  private sees(a: Spot, b: Spot, boxes = this.boxes()): boolean {
    const far = apart(a, b), n = Math.ceil(far / 0.6);
    for (let i = 1; i < n; i++) { const o = { x: lerp(a.x, b.x, i / n), z: lerp(a.z, b.z, i / n) }; if (boxes.some((q) => toBox(o, q, q.long, q.wide) < NEAR * 0.9)) return false; }
    return true;
  }
  /** Where to go next on the way to a spot. Null if there is no way. */
  private route(to: Spot): Spot | null {
    const boxes = this.boxes();
    if (this.sees(this, to, boxes)) return to;
    this.flood(to);
    const { steps } = this; let i = this.cell(this);
    if (steps[i] === Infinity) { let least = 3.2, best = -1; for (let k = 0; k < steps.length; k++) if (steps[k] < Infinity) { const d = apart(this.spotOf(k), this); if (d < least) { least = d; best = k; } } if (best < 0) return null; i = best; return this.spotOf(i); }
    let next = this.spotOf(i);
    for (let n = 0; n < 7; n++) {
      const x = i % WIDE; let best = i;
      for (const k of [x > 0 ? i - 1 : -1, x < WIDE - 1 ? i + 1 : -1, i - WIDE, i + WIDE]) if (k >= 0 && k < steps.length && steps[k] < steps[best]) best = k;
      if (best === i) break;
      const o = this.spotOf(best);
      if (n > 1 && !this.sees(this, o, boxes)) break;
      i = best; next = o;
    }
    return next;
  }

  // ---- each step

  update(dt: number): void {
    const p = this.world.player;
    this.time += dt; this.stale -= dt;
    if (this.alive) { this.aim.x = p.x; this.aim.z = p.z; }
    this.fog += clamp((!this.dark ? 0 : !this.alive ? (this.deadFor > CAPTAIN_DEATH.tips ? 0.3 : 0.6) : this.act === 'loom' || (this.act === 'horn' && this.actPhase !== 'windup') ? 1 : 0.72) - this.fog, -0.22 * dt, 0.7 * dt);
    this.moveCrates(dt); this.moveBoat(dt); this.burn(dt);
    if (!this.alive) { this.die(dt); this.place(); return; }
    if (this.phase === 'enter') { this.enter(dt); this.place(); return; }
    const own = dt * this.rate;
    for (const id of Object.keys(this.waits) as Clock[]) this.waits[id] -= own;
    if (own > 0) { if (this.act === 'move') this.choose(own); else { this.actTime += own; this.perform(this.act, own); } } else this.speed = 0;
    this.gait = (this.gait + (this.speed * dt) / CAPTAIN.stride) % 1;
    this.place();
    this.touch();
  }
  private place(): void { const { zombie: z } = this; z.x = this.x; z.z = this.z; z.heading = this.heading; }
  private touch(): void {
    const p = this.world.player, least = CAPTAIN.radius * 0.85 + PLAYER.radius;
    if (p.roll || p.dead || this.zombie.under || !this.up || this.lift > 1) return;
    const d = apart(this, p) || 0.01;
    if (d < least) Object.assign(p, ahead(this, toward(this, p), least));
  }
  /** Metres his feet are off the deck. Below zero he is in the river, or hangs on the edge. */
  get lift(): number {
    const { t, act, actPhase: phase } = this, S = CAPTAIN_SCENE;
    if (!this.alive) return 0;
    if (this.scene >= 0) return -5.2 + 5.2 * (0.45 * smooth(S.hand, S.hand + 0.9, this.time) + 0.55 * smooth(S.hand + 0.9, S.stands, this.time));
    if (act === 'plunge') return phase === 'windup' ? 0 : 1.2 * Math.sin(Math.min(1, t * 1.6) * Math.PI) - 5.2 * t * t;
    if (act === 'hang') return phase === 'windup' ? lerp(-5.2, -2.3, smooth(0.35, 1, t)) : phase === 'recover' && t > 0.88 ? lerp(-2.3, -5.2, (t - 0.88) / 0.12) : -2.3;
    if (act === 'punch') return -4;
    if (act === 'board') return phase === 'windup' ? -5.2 + 3 * t : phase === 'hit' ? lerp(-2.2, 0, t) + 7 * t * (1 - t) : 0;
    return this.up ? 0 : -5.2;
  }

  /** In the hold of the crane, in the air, over the side. */
  private moveCrates(dt: number): void {
    const { world } = this, p = world.player;
    for (const c of this.crates) {
      if (c.state === 'lies' || c.state === 'stacked' || c.state === 'gone') continue;
      c.age += dt;
      if (c.state === 'held') { const up = this.act === 'throw' && this.actPhase === 'windup' ? smooth(0.2, 0.85, this.t) : 1, o = ahead(this, this.heading, lerp(2.4, 0.3, up)); c.x = lerp(c.from.x, o.x, Math.min(1, up * 2)); c.z = lerp(c.from.z, o.z, Math.min(1, up * 2)); c.y = up * 4.3; c.rot = c.from.rot + angleDelta(c.from.rot, this.heading) * up; continue; }
      if (c.state === 'sinks') { const k = Math.min(1, c.age / 1.6); c.x = lerp(c.from.x, c.to.x, k); c.z = lerp(c.from.z, c.to.z, k); c.rot = lerp(c.from.rot, c.to.rot, k); c.y = c.from.y - 6.5 * k * k; if (c.age > 1.8) c.state = 'gone'; continue; }
      const falls = c.state === 'falls', { flight, high, radius, damage, knock } = CAPTAIN_ATTACKS.throw, k = clamp(c.age / (falls ? CAPTAIN_ATTACKS.topple.seconds : flight), 0, 1);
      c.x = lerp(c.from.x, c.to.x, falls ? k ** 1.3 : k); c.z = lerp(c.from.z, c.to.z, falls ? k ** 1.3 : k); c.rot = lerp(c.from.rot, c.to.rot, k); c.y = falls ? c.from.y * (1 - k ** 2.4) : c.from.y * (1 - k) + 4 * high * k * (1 - k);
      if (k < 1) continue;
      c.state = 'lies'; c.y = 0;
      const shuts = CRATES[c.i].shuts;
      world.events.push({ type: 'crateLands', i: c.i, thrown: !falls, x: c.x, z: c.z, radius });
      if (this.alive && !shuts && (falls ? toBox(p, c, CRATE.long, CRATE.wide) < 0.7 : apart(c, p) < radius + PLAYER.radius || toBox(p, c, CRATE.long, CRATE.wide) < PLAYER.radius)) world.bossStrike(this.zombie, falls ? CAPTAIN_ATTACKS.topple.damage : damage, knock, c);
      const q = this.own(c), wreck = this.keel();
      if (this.boat.state === 'lies' && toBox(c, wreck, wreck.long, wreck.wide) < 1.5) { this.sinkCrate(c, c.z > this.pier.z ? 0 : Math.PI); continue; }
      if (this.broken && outside(PIECES[this.pieceAt(c)], q.x, q.z) > -0.4) { this.sinkCrate(c, c.rot); continue; }
      // Whatever it comes down on goes over the side, and so does the one that would close the last way through.
      for (const o of this.crates) if (o !== c && o.state === 'lies' && !CRATES[o.i].shuts && apart(o, c) < 6.4 && this.meets(o, c)) this.sinkCrate(o, o.z > this.pier.z ? 0 : Math.PI);
      this.wall(c);
      if (!shuts && !p.dead && this.up && this.phase === 'fight') { this.flood(p); if (!this.route(p)) this.sinkCrate(c, c.z > this.pier.z ? 0 : Math.PI); }
    }
  }
  private meets(a: Crate, b: Crate): boolean { for (const u of [-1, -0.5, 0, 0.5, 1]) for (const v of [-1, 1]) { const c = Math.cos(a.rot), s = Math.sin(a.rot), x = u * CRATE.long, z = v * CRATE.wide; if (toBox({ x: a.x + x * c + z * s, z: a.z - x * s + z * c }, b, CRATE.long, CRATE.wide) < 0.1) return true; } return toBox(b, a, CRATE.long, CRATE.wide) < 0.1; }

  private moveBoat(dt: number): void {
    const { boat, act } = this;
    let to = null;
    if (boat.state === 'sails' || boat.state === 'rammed') { to = sail(RAMMING, this.scene >= 0 ? this.time : 99); if (boat.state === 'sails' && this.time >= CAPTAIN_SCENE.rams) boat.state = 'rammed'; }
    else if (boat.state === 'dragged') to = sail(HAULING, act === 'haul' && this.actPhase === 'hit' ? this.actTime : 99);
    else if (boat.state === 'sinks') { this.under += dt; to = sail(SINKING, Math.max(this.under, this.anger === 3 ? 40 * smooth(0, 6, this.under - this.left) : 0)); }
    if (to) Object.assign(boat, to, this.at(to));
  }

  /** Fire on the deck, and what it does to whoever stands in it. */
  private burn(dt: number): void {
    const { world } = this, p = world.player;
    for (const f of this.fires) f.age += dt;
    this.fires = this.fires.filter((f) => f.age < f.lasts);
    if (this.pools) this.pools = this.pools.map((left, i) => { if (left <= 0 && this.fires.some((f) => apart(f, this.at(FUEL[i])) < BLAZE.pool + 0.4)) { world.events.push({ type: 'fuelBurns', ...this.at(FUEL[i]) }); return BLAZE.burns; } return Math.max(0, left - dt); });
    if ((this.tick -= dt) > 0 || p.dead || p.roll || !this.alive) return;
    this.tick = BLAZE.every;
    if (this.ablaze(p)) world.damagePlayer(BLAZE.damage * world.bossCards.taken(), { fire: BLAZE.fire * world.bossCards.taken() }, true);
  }
  ablaze(o: Spot): boolean { return this.fires.some((f) => f.age > 0.25 && apart(f, o) < f.r + PLAYER.radius * 0.5) || !!this.pools?.some((left, i) => left > 0 && left < BLAZE.burns - 0.25 && apart(this.at(FUEL[i]), o) < BLAZE.pool); }

  // ---- the opening

  private enter(dt: number): void {
    const { world, orca } = this, was = this.time - dt, p = world.player, S = CAPTAIN_SCENE, at = (t: number) => (t <= 0 ? was <= 0 : was < t) && this.time >= t, start = this.at(PIER.start);
    for (const beat of ['rams', 'thrown', 'lands', 'lunges', 'anchor', 'still', 'tight', 'hand', 'stands', 'frees', 'shuts', 'roars', 'free'] as const) if (at(S[beat])) world.events.push({ type: 'captainScene', beat, ...(beat === 'rams' || beat === 'anchor' || beat === 'still' || beat === 'lunges' ? this.at({ x: -4, z: -12.5 }) : beat === 'thrown' || beat === 'lands' ? start : { x: this.x, z: this.z }) });
    // Off the bow and onto the pier.
    if (this.time < S.thrown) { const b = this.boat; if (this.stood.x === 0 && this.stood.z === 0) this.stood = { x: clamp(this.stage.player.x - b.x, -2, 8), z: clamp(this.stage.player.z - b.z, -2, 2) }; p.x = b.x + this.stood.x; p.z = b.z + this.stood.z; p.heading = Math.PI / 2; this.stage.player = { x: p.x, z: p.z }; }
    else if (this.time < S.lands + dt) { const k = clamp((this.time - S.thrown) / (S.lands - S.thrown), 0, 1); p.x = lerp(this.stage.player.x, start.x, k); p.z = lerp(this.stage.player.z, start.z, k); p.heading = turnToward(p.heading, Math.PI, 4 * dt); }
    else p.heading = turnToward(p.heading, toward(p, this.time < S.tight ? this.at({ x: -4, z: -12 }) : this), 5 * dt);
    p.vx = p.vz = 0;
    // The orca: along behind the boat, up the ramp after them, and pinned to it.
    const swims = this.at({ x: lerp(-44, -17, smooth(0.4, S.lunges, this.time)), z: -14.5 }), up = smooth(S.lunges, S.anchor, this.time), dead = smooth(S.anchor, S.anchor + 0.35, this.time);
    orca.state = this.time < S.lunges ? 'follows' : this.time < S.anchor ? 'lunges' : 'dead';
    orca.x = lerp(swims.x, this.pier.x - 4.6, up); orca.z = lerp(swims.z, this.pier.z - 9.6, up); orca.y = lerp(-3.2, 0.5, up) + 2.4 * Math.sin(up * Math.PI) - 0.1 * dead; orca.heading = lerp(Math.PI / 2, 1.0, up); orca.jaw = up * (1 - dead * 0.7); orca.roll = dead * 0.7;
    // Out of his fist it flies low over the water, and that is where he pulls himself up.
    const hits = this.at({ x: -5.2, z: -9.6 }), river = this.at({ x: PIER.climbs.x - 1.5, z: PIER.climbs.z - 1.2 }), way = toward(river, hits), far = apart(river, hits);
    if (this.time < S.anchor - 0.42) this.hook = null;
    else if (this.time < S.frees) this.hook = { ...ahead(river, way, far * clamp((this.time - S.anchor + 0.42) / 0.42, 0, 1)), way, out: far, back: false, caught: null };
    else if (this.time < S.shuts - 0.55) { const k = clamp((this.time - S.frees) / 0.45, 0, 1); this.hook = k < 1 ? { ...ahead(this, toward(this, hits), far * (1 - k)), way: toward(this, hits), out: far * (1 - k), back: true, caught: null } : null; }
    else if (this.time < S.shuts + 0.4) { const to = this.at({ x: 7, z: -1 }), k = this.time < S.shuts ? clamp((this.time - S.shuts + 0.55) / 0.4, 0, 1) : 1 - (this.time - S.shuts) / 0.4, w = toward(this, to); this.hook = { ...ahead(this, w, apart(this, to) * k), way: w, out: apart(this, to) * k, back: this.time >= S.shuts, caught: null }; }
    else this.hook = null;
    if (at(S.frees + 0.2)) orca.state = 'dead';
    if (this.time > S.frees) { const k = smooth(S.frees, S.frees + 1.4, this.time); orca.x -= 6.5 * k; orca.z -= 5 * k; orca.y -= 3.6 * k * k; orca.roll += 1.6 * k; if (k >= 1) orca.state = 'gone'; }
    const out = this.at(PIER.climbs), stands = this.at({ x: PIER.climbs.x + 0.4, z: PIER.climbs.z + 2.6 }), climbs = smooth(S.hand + 0.9, S.stands, this.time);
    this.x = lerp(out.x, stands.x, climbs); this.z = lerp(out.z - 0.7, stands.z, climbs);
    this.zombie.under = this.time < S.stands;
    this.heading = this.time < S.stands ? 0.25 : turnToward(this.heading, this.time < S.shuts - 0.7 ? toward(this, hits) : this.time < S.shuts + 0.3 ? Math.PI / 2 : toward(this, p), 4.5 * dt);
    if (at(S.shuts)) for (const c of this.crates) if (CRATES[c.i].shuts) this.pullDown(c);
    if (this.time < S.ends) return;
    this.hook = null; orca.state = 'gone'; this.phase = 'fight'; this.up = true; this.zombie.under = false;
    this.rest();
  }
  /** On to where he roars. */
  skip(): void {
    const S = CAPTAIN_SCENE;
    if (this.phase !== 'enter' || this.time < S.lands || this.time >= S.shuts - 0.6) return;
    this.time = S.shuts - 0.6; this.orca.state = 'gone';
  }
  private pullDown(c: Crate): void { c.from = { x: c.x, z: c.z, rot: c.rot, y: c.y }; c.state = 'falls'; c.age = 0; c.to.rot = c.rot + angleDelta(c.rot, c.to.rot); this.world.events.push({ type: 'crateFalls', i: c.i, x: c.x, z: c.z }); }

  // ---- choosing

  private begin(act: Doing, phase: CaptainPhase = 'windup'): void {
    this.act = act; this.actPhase = phase; this.actTime = 0; this.lasts = CAPTAIN_ACTS[act][phase]; this.wants = null; this.struck = this.dodged = false;
    this.from = { x: this.x, z: this.z };
    if (phase === 'windup') this.world.events.push({ type: 'captainWindup', act, x: this.x, z: this.z });
  }
  private next(phase: CaptainPhase): void {
    this.actPhase = phase; this.actTime = 0; this.lasts = CAPTAIN_ACTS[this.act as Doing][phase];
    if (phase === 'hit') this.world.events.push({ type: 'captainHit', act: this.act, x: this.x, z: this.z });
  }
  private rest(quick = false): void {
    const [least, most] = CAPTAIN.pause[this.anger];
    this.act = 'move'; this.actPhase = 'windup'; this.actTime = this.since = 0; this.lasts = 0; this.wants = null; this.pause = quick ? 0.1 : lerp(least, most, this.world.rng());
  }
  private wait(id: Clock): void { const [a, b] = CAPTAIN_ATTACKS[id].wait; this.waits[id] = lerp(a, b, this.world.rng()); }

  private choose(dt: number): void {
    const { world } = this, p = world.player, A = CAPTAIN_ATTACKS, d = apart(this, p), way = toward(this, p);
    this.pause -= dt; this.since += dt;
    if (p.dead) { if (this.up) this.walk(dt, 0); return; }
    if (!this.up) { this.lurk(dt); return; }
    // The next part begins.
    if (this.anger < 3 && this.share <= CAPTAIN.parts[this.anger] + 1e-6) {
      if (this.anger === 0) { const to = this.at({ x: -13, z: -3.4 }); if (this.wants !== 'haul') { this.wants = 'haul'; this.since = 0; } if (this.goTo(dt, to, CAPTAIN.run * 1.2) > 0.8 && this.since < 5) return; this.anger = 1; this.way = toward(this, this.boat); this.begin('haul'); return; }
      this.anger = 2; this.way = this.heading; this.begin('plunge'); this.to = this.overboard(); return;
    }
    if (this.wants === 'throw') {
      const c = this.crates[this.crate];
      if (c?.state !== 'lies' || this.since > 4) { this.wants = null; return; }
      if (toBox(this, c, CRATE.long, CRATE.wide) > 1.9) { this.goTo(dt, c, CAPTAIN.run); return; }
      this.unwall(c); c.state = 'held'; c.from = { x: c.x, z: c.z, rot: c.rot, y: 0 }; c.age = 0; this.way = way; this.begin('throw');
      return;
    }
    const line = this.sees(this, p);
    if (this.pause <= 0) {
      if (this.anger === 0) {
        const stack = this.waits.topple <= 0 ? this.near('stacked', p, A.topple.near) : -1;
        if (stack >= 0) { this.wait('topple'); this.crate = stack; this.way = toward(this, this.crates[stack]); this.begin('topple'); return; }
        if (this.waits.crane <= 0) { this.wait('crane'); this.way = Math.PI; this.side = world.rng() < 0.5 ? 1 : -1; this.begin('crane'); this.swing = { x: p.x, z: this.pier.z - A.crane.swing, from: -1, k: 0 }; return; }
      }
      if (this.anger === 1 && this.waits.drag <= 0 && d > 4.5 && line) { this.wait('drag'); this.way = way; this.begin('drag'); return; }
      if (this.anger === 3) {
        if (this.waits.rush <= 0) { this.wait('rush'); this.side = world.rng() < 0.5 ? 1 : -1; this.begin('loom'); return; }
      }
      if (this.waits.throw <= 0 && d > 5) { const near = this.near('lies', this, A.throw.reach); if (near >= 0) { this.wait('throw'); this.wants = 'throw'; this.crate = near; this.since = 0; return; } }
      if (this.waits.pull <= 0 && d > A.pull.least && d < A.pull.long && (line || world.rng() < 0.5)) { this.wait('pull'); this.way = way; this.begin('pull'); return; }
      if (line && d < A.slam.near && this.waits.slam <= 0) { this.wait('slam'); this.way = way; this.begin('slam'); return; }
      if (line && d < A.swing.near) { this.way = way; this.side = -this.side; this.begin('swing'); return; }
    }
    this.goTo(dt, line ? ahead(p, toward(p, this), 3.2) : p, d > 7 ? CAPTAIN.run : CAPTAIN.walk);
    if (d < 6 && line) this.heading = turnToward(this.heading, way, CAPTAIN.turn * dt);
  }
  /** The container nearest to somebody that is like that, or -1. For one that hangs over, what counts is where it would land. */
  private near(state: Crate['state'], o: Spot, most: number): number {
    let best = -1, least = most;
    for (const c of this.crates) { if (c.state !== state || CRATES[c.i].shuts || (state === 'lies' && this.crates.some((q) => q.state === 'stacked' && apart(q, c) < 1))) continue; const d = apart(state === 'stacked' ? c.to : c, o); if (d < least) { least = d; best = c.i; } }
    return best;
  }

  /** In the river he follows them from piece to piece. */
  private lurk(dt: number): void {
    const p = this.world.player, on = this.pieceAt(p), swims = CAPTAIN.swims * dt;
    if (this.share <= CAPTAIN.parts[2] + 1e-6) {
      // Back up, onto the last piece. Everything else goes.
      const to = this.at({ x: -61, z: 0 });
      if (this.wants !== 'board') { this.wants = 'board'; this.since = 0; }
      this.steer(to, swims * 1.6, dt);
      if (this.since < 1.4) return;
      for (const i of this.standing) if (i !== LAST) this.tear(i);
      for (const c of this.crates) if (c.state === 'lies') this.sinkCrate(c, c.z > this.pier.z ? 0 : Math.PI);
      this.anger = 3; this.floor = CAPTAIN.parts[3]; this.left = this.under; this.gaps = [];
      this.x = to.x; this.z = to.z; this.to = this.at({ x: -56.5, z: 0 }); this.heading = this.way = Math.PI / 2; this.begin('board');
      return;
    }
    if (!this.wants) {
      this.steer(p, Math.min(apart(this, p), swims * 0.7), dt);
      if (this.pause > 0) return;
      this.since = 0;
      const order = ['punch', 'hang', 'tear'] as const, id = order[this.turn++ % 3];
      if (id === 'tear') { const i = this.weak(on); if (i < 0) return; this.piece = i; this.wants = 'tear'; } else this.wants = id;
      return;
    }
    if (this.wants === 'punch') { this.begin('punch', 'windup'); const [a, b] = CAPTAIN_ATTACKS.punch.many; this.left = a + Math.floor(this.world.rng() * (b - a + 1)); this.settled = -1; return; }
    const to = this.wants === 'tear' ? this.middle(this.piece) : this.beside(on, p);
    this.steer(to, Math.min(apart(this, to), swims), dt);
    if (apart(this, to) > 0.4 && this.since < 3) return;
    if (this.wants === 'tear') { this.begin('tear'); this.world.events.push({ type: 'deckCreaks', piece: this.piece, ...this.middle(this.piece) }); return; }
    Object.assign(this, to); this.piece = on; this.way = this.heading = toward(this, p); this.begin('hang');
  }
  /** The next piece to go: the player's, or the one nearest the shore. -1 if too few would be left, or there would be no way across. */
  private weak(on: number): number {
    if (this.standing.length <= LEAST) return -1;
    const order = [...(on === LAST ? [] : [on]), ...this.standing.filter((i) => i !== on && i !== LAST)];
    return order.find((i) => this.linked(i)) ?? -1;
  }
  private linked(but: number): boolean {
    const left = this.standing.filter((i) => i !== but), seen = new Set([left[0]]), todo = [left[0]];
    while (todo.length) { const i = todo.pop()!; for (const k of left) if (!seen.has(k) && this.gap(i, k) < JUMP.far - 1.6) { seen.add(k); todo.push(k); } }
    return seen.size === left.length;
  }
  private gap(a: number, b: number): number { let least = Infinity; for (const [m, n] of [[a, b], [b, a]]) for (const [x, z] of PIECES[m]) { const o = into(PIECES[n], x, z, 0); least = Math.min(least, Math.hypot(o.x - x, o.z - z)); } return least; }
  private steer(to: Spot, metres: number, dt: number): void { if (apart(this, to) < 1e-3) { this.speed = 0; return; } const way = toward(this, to); this.heading = turnToward(this.heading, way, 7 * dt); this.speed = metres / Math.max(dt, 1e-4); Object.assign(this, ahead(this, way, Math.min(metres, apart(this, to)))); }
  /** In the water at the edge of a piece, as near to somebody as it gets. */
  private beside(i: number, o: Spot): Spot {
    const q = this.own(o), s = PIECES[i]; let best: Spot = q, least = Infinity;
    for (let k = 0; k < s.length; k++) {
      const [ax, az] = s[k], [bx, bz] = s[(k + 1) % s.length], long = Math.hypot(bx - ax, bz - az), nx = (bz - az) / long, nz = -(bx - ax) / long;
      for (const t of [0.15, 0.3, 0.5, 0.7, 0.85]) {
        const e = { x: lerp(ax, bx, t) + nx * 0.9, z: lerp(az, bz, t) + nz * 0.9 }, wreck = this.own(this.boat);
        // Not where another piece is in his way, or the wreck.
        if (this.standing.some((n) => n !== i && outside(PIECES[n], e.x, e.z) < 0.6) || (Math.abs(e.z - wreck.z) < 3.4 && Math.abs(e.x - wreck.x) < BOAT.half + 0.6)) continue;
        const cost = apart(e, q);
        if (cost < least) { least = cost; best = e; }
      }
    }
    return this.at(best);
  }
  private overboard(): Spot { const q = this.own(this), side = q.z < 0 ? -1 : 1, deep = q.x < PIER.head.x1 ? PIER.head.z1 : PIER.trunk.z1; return this.at({ x: q.x, z: side * (deep + 1.8) }); }

  // ---- getting about

  private goTo(dt: number, to: Spot, top: number): number {
    const left = apart(this, to), next = this.route(to);
    if (!next) {
      // Nothing keeps him in: what stands closest goes over the side.
      const c = this.crates.filter((o) => o.state === 'lies').sort((a, b) => toBox(this, a, CRATE.long, CRATE.wide) - toBox(this, b, CRATE.long, CRATE.wide))[0];
      if (c) this.sinkCrate(c, c.z > this.pier.z ? 0 : Math.PI);
      this.walk(dt, 0); return left;
    }
    if (left > 0.2) this.heading = turnToward(this.heading, toward(this, next), CAPTAIN.turn * 1.4 * dt);
    const off = Math.abs(angleDelta(this.heading, toward(this, next)));
    this.walk(dt, left > 0.3 ? Math.min(top, left * 4) * clamp(1.4 - off, 0, 1) : 0);
    return left;
  }
  private walk(dt: number, want: number): void {
    this.speed += clamp(want - this.speed, -CAPTAIN.brakes * dt, CAPTAIN.gains * dt);
    this.moveTo(ahead(this, this.heading, this.speed * dt), dt);
  }
  private moveTo(o: Spot, dt: number): void {
    for (let n = 0; n < 2; n++) { for (const b of this.boxes()) o = offBox(o, b, b.long, b.wide, NEAR * 0.85); o = this.onDeck(o, ROOM * 0.8); }
    const was = this.gait, now = this.gait + (this.speed * dt) / CAPTAIN.stride;
    for (const [i, at] of [0, 0.5].entries()) if (this.speed > 0.4 && Math.floor(now - at) > Math.floor(was - at)) this.world.events.push({ type: 'captainStep', side: i ? 'R' : 'L', force: clamp(this.speed / CAPTAIN.run, 0.3, 1), x: this.x, z: this.z });
    this.x = o.x; this.z = o.z;
  }

  // ---- what he does

  private strike(damage: number, knock: number, from: Spot = this): boolean {
    if (this.struck) return false;
    const got = this.world.bossStrike(this.zombie, damage, knock, from);
    if (got === 'hit') this.struck = true;
    this.dodged ||= got === 'missed';
    return got === 'hit';
  }
  /** Where the anchor comes down when he slams it. */
  get lands(): Spot { return this.onDeck(ahead(this, this.way, CAPTAIN_ATTACKS.slam.out), 0.5); }
  /** Which way the anchor points in its swing. */
  get sweep(): number { return this.way + this.side * (0.5 - this.t) * 2 * CAPTAIN_ATTACKS.swing.arc * DEG; }
  /** The container on the crane, seconds into its swing. */
  private sways(): void { const s = this.swing!, { swing } = CAPTAIN_ATTACKS.crane; s.k = this.actPhase === 'hit' ? this.t : 0; s.z = this.pier.z - swing * Math.cos(s.k * Math.PI * 2); }

  private perform(act: Doing, dt: number): void {
    const { world } = this, p = world.player, A = CAPTAIN_ATTACKS, over = this.lasts > 0 && this.actTime >= this.lasts, { actPhase: phase, t } = this, d = apart(this, p), aim = toward(this, p);
    const track = (rate: number, until: number) => { if (phase === 'windup' && t < until && !p.dead) this.way = turnToward(this.way, aim, rate * dt); this.heading = turnToward(this.heading, this.way, CAPTAIN.turn * 1.8 * dt); };
    if (act !== 'drag' && act !== 'rush' && act !== 'loom' && act !== 'haul') this.speed = 0;
    switch (act) {
      case 'swing': {
        track(3.4, 0.7);
        if (phase !== 'hit') break;
        const at = ahead(this, this.way, Math.min(1.8 * dt / CAPTAIN_ACTS.swing.hit, Math.max(0, d - 2.4))); this.moveTo(at, dt);
        if (!this.struck && !this.dodged && d < A.swing.reach + PLAYER.radius && Math.abs(angleDelta(this.sweep, aim)) < 0.42) this.strike(A.swing.damage, A.swing.knock);
        break;
      }
      case 'slam':
        track(3, 0.72);
        if (phase === 'windup' && over) { const at = this.lands; if (apart(at, p) < A.slam.radius + PLAYER.radius) this.strike(A.slam.damage, A.slam.knock, at); world.events.push({ type: 'flukeSlams', ...at, radius: A.slam.radius }); }
        break;
      case 'pull': if (this.pull(dt, over)) return; break;
      case 'throw':
        track(4, 0.92);
        if (phase === 'windup' && over) this.hurl();
        break;
      case 'topple': {
        this.heading = turnToward(this.heading, this.way, 6 * dt);
        const c = this.crates[this.crate], far = apart(this, c), k = phase === 'windup' ? smooth(0.45, 0.8, t) : phase === 'hit' ? 1 - t : 0; this.hook = k > 0.02 ? { ...ahead(this, this.way, far * k), way: this.way, out: far * k, back: phase === 'hit', caught: null } : null;
        if (phase === 'windup' && over && c.state === 'stacked') this.pullDown(c);
        break;
      }
      case 'crane': {
        this.heading = turnToward(this.heading, toward(this, this.swing ?? p), 4 * dt);
        if (phase === 'windup' && t < 0.6 && this.swing) this.swing.x += clamp(p.x - this.swing.x, -5 * dt, 5 * dt);
        if (this.swing) this.sways();
        if (phase === 'hit' && this.swing && Math.abs(p.x - this.swing.x) < A.crane.wide + PLAYER.radius && Math.abs(p.z - this.swing.z) < 1.6 && !this.struck) this.strike(A.crane.damage, A.crane.knock, { x: this.swing.x, z: this.swing.z + (t < 0.5 ? -2 : 2) });
        if (phase === 'hit' && over) this.swing = null;
        break;
      }
      case 'haul': if (this.haul(dt, over)) return; break;
      case 'drag': case 'rush': if (this.run(act, dt, over)) return; break;
      case 'stunned': break;
      case 'plunge':
        this.heading = turnToward(this.heading, toward(this, this.to), 6 * dt);
        if (phase === 'windup' && over) { this.from = { x: this.x, z: this.z }; this.hook = null; }
        if (phase === 'hit') { this.x = lerp(this.from.x, this.to.x, t); this.z = lerp(this.from.z, this.to.z, t); if (over) { this.up = false; this.zombie.under = true; world.events.push({ type: 'captainDives', x: this.x, z: this.z }); this.breakDeck(); return; } }
        break;
      case 'punch': this.punch(dt, over); return;
      case 'hang':
        if (phase === 'windup') { this.way = turnToward(this.way, aim, 0.04); this.heading = this.way; if (t > 0.4) this.zombie.under = false; }
        if (phase === 'hit' && t > 0.3 && t < 0.8 && !this.dodged && d < A.hang.reach + PLAYER.radius && Math.abs(angleDelta(this.way, aim)) < A.hang.arc * DEG) this.strike(A.hang.damage, A.hang.knock);
        if (phase === 'recover' && over) { this.zombie.under = true; world.events.push({ type: 'captainDives', x: this.x, z: this.z }); this.rest(); return; }
        break;
      case 'tear':
        if (phase === 'windup' && over) this.tear(this.piece);
        break;
      case 'board':
        if (phase === 'windup' && over) { this.zombie.under = false; world.events.push({ type: 'captainLeaps', x: this.x, z: this.z }); this.from = { x: this.x, z: this.z }; if (this.pieceAt(p) !== LAST) this.fling(); }
        if (phase === 'hit') { this.x = lerp(this.from.x, this.to.x, t); this.z = lerp(this.from.z, this.to.z, t); if (over) { this.up = true; world.events.push({ type: 'captainLands', x: this.x, z: this.z, radius: 2.6 }); if (d < 2.6 + PLAYER.radius) this.strike(A.slam.damage * 0.6, 12); } }
        if (phase === 'recover' && over) { this.begin('horn'); return; }
        break;
      case 'horn':
        this.heading = turnToward(this.heading, aim, 1.5 * dt);
        if (phase === 'windup' && over) { this.dark = true; world.events.push({ type: 'hornBlows', first: true, x: this.x, z: this.z }); }
        if (phase === 'hit' && t > 0.55 && !this.loose) { this.loose = true; while (this.bared < SHELLS.many) this.shed(); this.waits.rush = CAPTAIN_ATTACKS.rush.first; world.events.push({ type: 'netsTear', x: this.x, z: this.z }); }
        break;
      case 'loom': {
        if (phase === 'windup' && over) world.events.push({ type: 'hornBlows', first: false, x: this.x, z: this.z });
        if (phase !== 'hit') break;
        // Round them in the fog, at a distance.
        const mid = this.middle(LAST), round = toward(p, this) + this.side * 0.9, to = this.onDeck(ahead({ x: lerp(p.x, mid.x, 0.35), z: lerp(p.z, mid.z, 0.35) }, round, 8.5), ROOM);
        this.goTo(dt, to, CAPTAIN.run * 1.25);
        if (over) { this.way = toward(this, p); this.begin('rush'); return; }
        break;
      }
    }
    if (!over) return;
    if (phase === 'windup') this.next('hit'); else if (phase === 'hit') this.next('recover'); else this.rest();
  }

  /** The anchor flies out on its chain, and whatever it hooks comes back with it. */
  private pull(dt: number, over: boolean): boolean {
    const { world } = this, p = world.player, A = CAPTAIN_ATTACKS.pull;
    if (this.actPhase === 'windup') {
      if (this.t < 0.75) this.way = turnToward(this.way, toward(this, p), 3.6 * dt);
      this.heading = turnToward(this.heading, this.way, 7 * dt);
      if (over) { this.next('hit'); this.lasts = 0; this.hook = { ...ahead(this, this.way, 1), way: this.way, out: 1, back: false, caught: null }; }
      return true;
    }
    if (this.actPhase === 'recover') { if (over) this.rest(this.struck); return true; }
    const h = this.hook;
    if (!h) { this.next('recover'); return true; }
    if (!h.back) {
      const was = { x: h.x, z: h.z };
      h.out += A.speed * dt; Object.assign(h, ahead(this, h.way, h.out));
      if (!p.dead && offLine(p, was, h) < A.wide + PLAYER.radius) {
        if (this.strike(A.damage, 0)) { h.caught = 'player'; h.back = true; p.aiming = null; world.events.push({ type: 'chainHooks', what: 'player', x: p.x, z: p.z }); return true; }
      }
      const c = this.crates.find((o) => o.state === 'lies' && toBox(h, o, CRATE.long, CRATE.wide) < 0.15);
      const wreck = this.keel();
      if (this.boat.state === 'lies' && toBox(h, wreck, wreck.long, wreck.wide) < 0.1) { h.back = true; world.events.push({ type: 'chainHooks', what: 'crate', x: h.x, z: h.z }); }
      else if (c) { h.back = true; h.caught = c.i; this.unwall(c); world.events.push({ type: 'chainHooks', what: 'crate', x: h.x, z: h.z }); }
      else if (h.out > A.long) h.back = true;
      return true;
    }
    if (h.caught === 'player') {
      const d = apart(this, p);
      if (p.roll || p.dead || d < A.ends) { this.hook = null; p.vx = p.vz = 0; const slipped = !!p.roll; this.rest(true); if (!slipped && !p.dead) { this.way = toward(this, p); this.side = -this.side; this.begin('swing'); this.actTime = 0.12; } return true; }
      // Behind something solid nobody can be pulled any farther.
      const block = this.boxes().some((b) => toBox(ahead(p, toward(p, this), 0.5), b, b.long, b.wide) < 0.1);
      if (block && (this.under += dt) > 0.35) { this.under = 0; this.hook = null; this.rest(); return true; }
      const step = Math.min(A.reels * dt, d - A.ends + 0.01), o = ahead(p, toward(p, this), step); p.x = o.x; p.z = o.z; p.vx = p.vz = 0; h.x = p.x; h.z = p.z; h.out = d; h.way = toward(this, p); this.heading = h.way;
      return true;
    }
    h.out -= A.speed * (h.caught === null ? 1 : 0.45) * dt; Object.assign(h, ahead(this, h.way, Math.max(0, h.out)));
    if (typeof h.caught === 'number') {
      // It drags the container along, and he throws that next.
      const c = this.crates[h.caught]; c.x = h.x; c.z = h.z;
      if (h.out < 3.6) { this.hook = null; c.state = 'held'; c.from = { x: c.x, z: c.z, rot: c.rot, y: 0 }; c.age = 0; this.crate = c.i; this.way = toward(this, p); this.wait('throw'); this.begin('throw'); }
      return true;
    }
    if (h.out <= 0.8) { this.hook = null; this.next('recover'); }
    return true;
  }
  /** The player rolls off the hook. */
  slip(): void { if (this.reels) { this.hook = null; this.rest(); this.pause = 0.7; } }

  private hurl(): void {
    const c = this.crates[this.crate], p = this.world.player, { flight, leads } = CAPTAIN_ATTACKS.throw;
    if (c?.state !== 'held') return;
    c.state = 'flies'; c.age = 0; c.from = { x: c.x, z: c.z, rot: c.rot, y: c.y };
    const to = this.onDeck({ x: p.x + p.vx * leads * flight, z: p.z + p.vz * leads * flight }, 1.3); c.to = { ...to, rot: c.rot + 1.2 * this.side };
    this.world.events.push({ type: 'crateFlies', i: c.i, x: c.x, z: c.z });
  }

  /** Where he stands while he pulls: out along the pier, and the boat's bow comes after him. */
  private haul(dt: number, over: boolean): boolean {
    const { world, boat } = this, p = world.player;
    if (this.actPhase === 'windup') {
      this.speed = 0; this.heading = turnToward(this.heading, toward(this, boat), 5 * dt);
      const bow = this.bow(), k = smooth(0.35, 0.7, this.t), w = toward(this, bow); this.hook = k > 0 ? { ...ahead(this, w, apart(this, bow) * k), way: w, out: apart(this, bow) * k, back: false, caught: null } : null;
      if (over) { this.next('hit'); boat.state = 'dragged'; }
      return true;
    }
    if (this.actPhase === 'recover') { this.hook = null; this.speed = 0; return false; }
    const bow = this.bow(), to = this.at({ x: lerp(-13, -38.5, smooth(1.2, 5.6, this.actTime)), z: lerp(-3.4, 0.2, smooth(0.5, 3, this.actTime)) }), was = { x: this.x, z: this.z };
    this.x = to.x; this.z = to.z; this.speed = dt > 0 ? apart(was, this) / dt : 0; this.heading = turnToward(this.heading, toward(this, bow), 5 * dt);
    this.hook = { ...bow, way: toward(this, bow), out: apart(this, bow), back: true, caught: null };
    const hull = this.keel();
    // It takes along whatever stands there, and whoever.
    for (const c of this.crates) if (c.state === 'lies' && (toBox(c, hull, hull.long, hull.wide) < 2.6 || apart(c, this) < 3.2)) { this.sinkCrate(c, c.z > this.pier.z ? 0 : Math.PI); }
    for (const c of this.crates) if (c.state === 'stacked' && toBox(c, hull, hull.long, hull.wide) < 3) this.sinkCrate(c, Math.PI);
    if (this.actTime > 1.4 && !p.dead && toBox(p, hull, hull.long, hull.wide) < PLAYER.radius + 0.35) this.strike(30, 13, boat);
    if (over) {
      boat.state = 'lies'; Object.assign(boat, sail(HAULING, 99), this.at(sail(HAULING, 99))); this.hook = null; this.goal = -1;
      const k = this.keel(); this.hull = world.setCollider({ kind: 'box', x: k.x, z: k.z, hx: k.long, hz: k.wide, cos: Math.cos(k.rot), sin: Math.sin(k.rot), low: false, surface: 'metal' });
      this.shut = true; this.pools = FUEL.map(() => 0); this.floor = CAPTAIN.parts[1];
      for (const c of this.crates) { const q = this.own(c); if ((c.state === 'lies' && (q.x > PIER.foot - 3 || toBox(c, k, k.long, k.wide) < 1.4)) || CRATES[c.i].shuts) this.sinkCrate(c, 0); }
      for (const o of world.pickups) if (inside({ x0: this.pier.x - 64, z0: this.pier.z - 12, x1: this.pier.x + 4, z1: this.pier.z + 12 }, o)) { let at = this.onDeck(o, 0.8); for (const b of this.boxes()) at = offBox(at, b, b.long, b.wide, 0.7); Object.assign(o, at); }
      world.events.push({ type: 'boatLies', x: boat.x, z: boat.z });
    }
    return false;
  }
  /** The tip of the boat. */
  bow(): Spot { return ahead(this.boat, this.boat.heading, BOAT.half - 0.6); }

  /** Head down in a straight line, the anchor behind him. */
  private run(act: 'drag' | 'rush', dt: number, over: boolean): boolean {
    const { world } = this, p = world.player, { damage, speed, long, wide, knock } = CAPTAIN_ATTACKS[act], d = apart(this, p), off = angleDelta(this.way, toward(this, p));
    if (this.actPhase === 'windup') {
      if (this.t < 0.75) this.way = turnToward(this.way, toward(this, p), 3.4 * dt);
      this.heading = turnToward(this.heading, this.way, 7 * dt); this.speed = 0;
      if (over) { this.next('hit'); this.lasts = 0; this.lit = 0; this.from = { x: this.x, z: this.z }; }
      return true;
    }
    if (this.actPhase === 'recover') { this.speed = 0; if (over) this.rest(); return true; }
    if (Math.abs(off) < 1.2 && d > 4) this.way = turnToward(this.way, toward(this, p), CAPTAIN_ATTACKS.drag.turns * dt);
    this.speed = Math.min(speed, this.speed + 40 * dt); this.heading = this.way;
    const to = ahead(this, this.way, this.speed * dt), ran = apart(this.from, to), stop = this.boxes().find((b) => toBox(to, b, b.long, b.wide) < NEAR * 0.8), edge = apart(this.onDeck(to, ROOM * 0.8), to) > 0.02;
    if (!this.struck && !this.dodged && offLine(p, this, ahead(this, this.way, 1.4)) < wide + PLAYER.radius) this.strike(damage, knock);
    if (stop) {
      this.speed = 0;
      const wreck = stop.long === BOAT.half; world.events.push({ type: 'captainCrashes', what: wreck ? 'boat' : 'crate', x: to.x, z: to.z });
      if (!wreck) { const c = this.crates.find((o) => o.state === 'lies' && o.x === stop.x && o.z === stop.z); if (c) this.sinkCrate(c, c.z > this.pier.z ? 0 : Math.PI); this.next('recover'); return true; }
      for (let i = 0; i < 5; i++) this.blaze(ahead(this, this.way + (i - 2) * 0.7 + Math.PI, 1.8));
      this.begin('stunned'); this.actPhase = 'hit'; this.lasts = CAPTAIN_ACTS.stunned.hit; world.events.push({ type: 'captainStunned', seconds: this.lasts, x: this.x, z: this.z });
      return true;
    }
    this.moveTo(to, dt);
    if (act === 'drag' && ran - this.lit > BLAZE.apart) { this.lit = ran; this.blaze(ahead(this, this.way, -2)); }
    if (ran > long || edge) this.next('recover');
    return true;
  }
  private blaze(o: Spot): void { this.fires.push({ ...this.onDeck(o, 0.3), age: 0, lasts: BLAZE.lasts, r: BLAZE.radius }); }

  /** The pier falls apart round the boat. */
  private breakDeck(): void {
    const { world, boat } = this, p = world.player;
    this.sunk = this.time; this.under = 0; boat.state = 'sinks'; if (this.hull) world.dropCollider(this.hull); this.hull = null;
    this.fires = []; this.pools = null; this.shut = false; this.goal = -1; this.floor = CAPTAIN.parts[2]; this.swing = null;
    world.events.push({ type: 'deckBreaks', ...this.at({ x: -22, z: 0 }) });
    for (const c of this.crates) { const q = this.own(c); if (c.state === 'stacked' || (c.state === 'lies' && PIECES.every((s) => outside(s, q.x, q.z) > -0.7))) this.sinkCrate(c, toward(c, boat)); }
    const i = this.pieceAt(p), own = this.own(p);
    if (outside(PIECES[i], own.x, own.z) > -EDGE && !p.roll?.leap) this.fling();
    else if (p.roll?.leap) this.keep();
    for (const o of world.pickups) { const s = this.pieceAt(o), e = this.own(o); if (e.x > -66 && e.x < 3 && Math.abs(e.z) < 12 && outside(PIECES[s], e.x, e.z) > -0.5) Object.assign(o, this.onto(s, o, 0.8)); }
    this.piece = -1; this.turn = 0; this.rest(); this.pause = 1.6;
  }

  /** From below: he waits until they stand still, the boards shake, and up it comes. */
  private punch(dt: number, over: boolean): void {
    const { world } = this, p = world.player, { damage, radius, warns, stays, knock } = CAPTAIN_ATTACKS.punch;
    if (this.actPhase === 'windup') {
      this.zombie.under = true;
      if (this.settled < 0) {
        const d = apart(this, p); this.steer(p, Math.min(d, CAPTAIN.swims * 1.2 * dt), dt);
        if (d < 1.4 || this.actTime > 1.6) { this.settled = 0; this.spot = this.onto(this.pieceAt(p), { x: p.x + p.vx * 0.25, z: p.z + p.vz * 0.25 }, 0.5); world.events.push({ type: 'deckShakes', seconds: warns, ...this.spot }); }
        return;
      }
      this.x = this.spot.x; this.z = this.spot.z; this.speed = 0;
      if ((this.settled += dt) < warns) return;
      const i = this.pieceAt(this.spot), q = this.own(this.spot);
      this.next('hit'); this.zombie.under = false; this.struck = this.dodged = false;
      world.events.push({ type: 'anchorPunches', ...this.spot, radius });
      if (i < 0 || outside(PIECES[i], q.x, q.z) > 0.5) return;
      this.gaps.push({ ...this.spot }); if (this.gaps.length > 14) this.gaps.shift();
      for (const c of this.crates) if (c.state === 'lies' && toBox(this.spot, c, CRATE.long, CRATE.wide) < 0.9) this.sinkCrate(c, c.z > this.pier.z ? 0 : Math.PI);
      if (apart(this, p) < radius + PLAYER.radius) this.strike(damage, knock);
      return;
    }
    if (!over) return;
    if (this.actPhase === 'hit') { this.left--; this.next('recover'); if (this.left <= 0) this.lasts = stays; return; }
    this.zombie.under = true;
    if (this.left > 0) { this.begin('punch'); this.settled = -1; return; }
    this.rest();
  }

  // ---- what hurts him

  /** Called by the world: what gets through his shells of a hit. */
  takes(damage: number): number {
    const open = this.act === 'stunned' ? BARE.stunned : this.stuck || (this.act === 'punch' && this.actPhase === 'recover') ? BARE.stuck : this.act === 'hang' ? BARE.hang : this.loose ? BARE.rage : 1;
    const kept = this.act === 'stunned' ? 0 : SHELLS.keeps * (1 - this.bared / SHELLS.many);
    if (this.phase === 'fight' && this.bared < SHELLS.many && (this.shell -= damage) <= 0) this.shed();
    return damage * (1 - kept) * open;
  }
  private shed(): void { this.shell = SHELLS.health; this.world.events.push({ type: 'shellBreaks', i: this.bared++, x: this.x, z: this.z }); }
  guard(z: Zombie): void { if (z === this.zombie && this.alive) z.health = Math.max(z.health, this.floor * z.fullHealth); }

  // ---- what the player should look out for

  get dangers(): CaptainDanger[] {
    const out: CaptainDanger[] = [], A = CAPTAIN_ATTACKS;
    if (this.act === 'slam' && this.actPhase === 'windup') out.push({ ...this.lands, radius: A.slam.radius, k: this.t, what: 'slam' });
    if (this.act === 'punch' && this.actPhase === 'windup' && this.settled >= 0) out.push({ ...this.spot, radius: A.punch.radius, k: clamp(this.settled / A.punch.warns, 0, 1), what: 'punch' });
    if (this.act === 'topple' && this.actPhase === 'windup') { const c = this.crates[this.crate]; if (c?.state === 'stacked') out.push({ x: c.to.x, z: c.to.z, radius: 3, k: this.t * 0.55, what: 'crate' }); }
    for (const c of this.crates) if (c.state === 'flies' || (c.state === 'falls' && !CRATES[c.i].shuts)) out.push({ x: c.to.x, z: c.to.z, radius: c.state === 'flies' ? A.throw.radius : 3, k: c.state === 'flies' ? c.age / A.throw.flight : 0.55 + 0.45 * (c.age / A.topple.seconds), what: 'crate' });
    if (this.act === 'board' && this.actPhase !== 'recover') out.push({ ...this.to, radius: 2.6, k: this.actPhase === 'windup' ? this.t * 0.5 : 0.5 + this.t * 0.5, what: 'lands' });
    return out;
  }
  /** The strip a run, a throw of the anchor or the container on the crane goes along. */
  get lane(): { from: Spot; to: Spot; wide: number; k: number } | null {
    const A = CAPTAIN_ATTACKS, k = this.actPhase === 'windup' ? this.t : 1;
    if ((this.act === 'drag' || this.act === 'rush') && this.actPhase !== 'recover') return { from: { x: this.x, z: this.z }, to: ahead(this, this.way, Math.max(1, A[this.act].long - (this.actPhase === 'hit' ? apart(this.from, this) : 0))), wide: A[this.act].wide, k };
    if (this.act === 'pull' && this.actPhase === 'windup') return { from: { x: this.x, z: this.z }, to: ahead(this, this.way, A.pull.long), wide: A.pull.wide, k };
    if (this.act === 'crane' && this.swing && this.actPhase !== 'recover') return { from: { x: this.swing.x, z: this.pier.z - 9 }, to: { x: this.swing.x, z: this.pier.z + 9 }, wide: A.crane.wide, k };
    return null;
  }
  /** The piece that is about to go, and how soon, 0 to 1. */
  get shakes(): { piece: number; k: number } | null { return this.act === 'tear' && this.actPhase === 'windup' ? { piece: this.piece, k: this.t } : null; }

  threatens(within: number): boolean {
    const p = this.world.player, own = within * this.rate, left = this.lasts - this.actTime, d = apart(this, p), off = Math.abs(angleDelta(this.way, toward(this, p))), A = CAPTAIN_ATTACKS;
    if (!this.alive || this.phase !== 'fight') return false;
    if (this.dangers.some((o) => (1 - o.k) * (o.what === 'punch' ? A.punch.warns : 0.95) < within && apart(o, p) < o.radius + PLAYER.radius)) return true;
    const soon = (this.actPhase === 'windup' && left < own) || (this.actPhase === 'hit' && !this.struck);
    switch (this.act) {
      case 'swing': return soon && d < A.swing.reach + 0.8 && (this.actPhase === 'windup' ? off < A.swing.arc * DEG : Math.abs(angleDelta(this.sweep, toward(this, p))) < 0.9);
      case 'hang': return soon && d < A.hang.reach + PLAYER.radius && off < A.hang.arc * DEG;
      case 'pull': return this.reels || (!this.hook?.back && soon && d < A.pull.long && offLine(p, this, ahead(this, this.way, (this.hook?.out ?? 1) + A.pull.speed * own)) < A.pull.wide + PLAYER.radius + 0.1);
      case 'drag': case 'rush': return soon && off < 1.2 && offLine(p, this, ahead(this, this.way, A[this.act].speed * own + 2)) < A[this.act].wide + PLAYER.radius;
      case 'crane': return this.actPhase === 'hit' && !!this.swing && Math.abs(p.x - this.swing.x) < A.crane.wide + PLAYER.radius && Math.abs(p.z - this.swing.z) < 1.6 + 26 * own;
      case 'tear': return this.actPhase === 'windup' && left < own && this.pieceAt(p) === this.piece;
      case 'haul': { const h = this.keel(); return this.actPhase === 'hit' && this.actTime > 1.2 && toBox(p, h, h.long, h.wide) < 1.6; }
      default: return false;
    }
  }

  // ---- his end

  /** Called by the world when he has no health left. */
  fall(xp: number): void {
    if (!this.alive) return;
    this.phase = 'dying'; this.deadFor = 0; this.hook = null; this.speed = 0; this.act = 'move'; this.actPhase = 'windup'; this.actTime = 0; this.lasts = 0; this.fires = [];
    this.fell = { x: this.x, z: this.z }; const p = this.world.player; this.stood = { x: p.x, z: p.z };
    this.world.events.push({ type: 'captainDied', x: this.x, z: this.z, xp });
  }
  /** Which orcas have him: 0 to 1 through the leap of each, or below zero. */
  orcaLeap(i: number): number { const D = CAPTAIN_DEATH, t = [D.first, D.second, D.third, D.takes][i]; return (this.deadFor - t + 0.55) / 1.3; }
  private die(dt: number): void {
    const { world, deadFor: was } = this, p = world.player, now = (this.deadFor += dt), D = CAPTAIN_DEATH, at = (t: number) => was < t && now >= t, edge = this.at(CAPTAIN_EDGE);
    for (const beat of ['tips', 'slides', 'holds', 'first', 'second', 'third', 'takes', 'quiet', 'groans', 'falls', 'lands'] as const) if (at(D[beat])) world.events.push({ type: 'captainBeat', beat, x: this.x, z: this.z });
    const slid = clamp((now - D.slides) / (D.holds - D.slides), 0, 1) ** 1.7, gone = smooth(D.takes, D.takes + 0.9, now);
    this.x = lerp(this.fell.x, edge.x, slid) - 5 * gone; this.z = lerp(this.fell.z, edge.z, slid);
    this.heading = turnToward(this.heading, now < D.slides ? toward(this, p) : Math.PI / 2, 3 * dt);
    if (at(D.quiet)) this.phase = 'dead';
    // What lies on the piece slides into the river with him.
    if (at(D.slides)) world.pickups = world.pickups.filter((o) => { const q = this.own(o); return q.x > HINGE - 4 || q.x < -64 || Math.abs(q.z) > 10; });
    if (p.dead) return;
    // The player gets hold of the edge that stays up, where the arm of the crane will not come down on them.
    if (now < D.free) {
      const safe = this.at({ x: -49.6, z: clamp(this.stood.z - this.pier.z, -2, 6) }), k = smooth(0.5, D.slides + 0.4, now);
      p.roll = null; p.aiming = null; p.x = lerp(this.stood.x, safe.x, k); p.z = lerp(this.stood.z, safe.z, k); p.vx = p.vz = 0; p.heading = turnToward(p.heading, now < D.quiet ? toward(p, this) : Math.PI / 2, 4 * dt);
    }
    if (at(D.lands)) { for (const w of this.walls.values()) world.dropCollider(w); this.walls.clear(); }
    if (at(D.free)) { this.crossable = true; world.events.push({ type: 'pierOpens', x: p.x, z: p.z }); }
    if (this.crossable && p.x > this.pier.x + PIER.leave) world.beatLevel();
  }
}
