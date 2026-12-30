import { ABOARD, BOARDINGS, COURSE, CRATE, LOOSE, ORCA, SAILING, SHIP, WINCH, type Boarding } from '../data/docksgear';
import { PLAYER } from '../data/player';
import { ZOMBIES, type ZombieDef } from '../data/zombies';
import type { BoxCollider, CircleCollider } from './collision';
import { clamp, headingOf } from './math';
import type { World, Zombie } from './world';

/**
 * `circles` follows round the boat, `rams` comes at its side, `lines` lies down beside it as the boat tips, `lies` is up on the edge and bites,
 * `slides` goes back into the river.
 */
export type OrcaAct = 'circles' | 'rams' | 'lines' | 'lies' | 'slides';
export interface OrcaState {
  x: number; z: number; /** Degrees, 0 is toward the camera and 90 is east. */ heading: number;
  /** Metres its back is under the surface. Below zero it is out of the water. */
  depth: number; /** 0 to 1. */ jaw: number; /** Radians. */ roll: number;
  act: OrcaAct; /** Seconds in it. */ t: number;
  /** Which edge it comes up on: 1 is starboard, -1 port. */
  side: 1 | -1;
  /** How far it has thrown its head to the side, from -1 at the stern to 1 at the bow. */
  chomps: number;
}
export type VoyagePhase = 'moored' | 'castoff' | 'battle' | 'approach' | 'landed';
export interface LooseCrate { id: number; a: number; b: number; va: number; vb: number; turn: number; shape: CircleCollider }

const D = SHIP.deck;
/**
 * The old trawler and its way up the river. It sails due east. For the fight it stays where it is and the river runs on under it, which looks the
 * same and keeps every way over the deck where it was. Once it is `landed` the far side does with it what it likes, and nothing here moves any more.
 */
export class Voyage {
  phase: VoyagePhase = 'moored';
  x: number = COURSE.moored; z: number = COURSE.z; heading = 90;
  /** Radians. Above zero the side toward the camera is down. */
  roll = 0;
  speed = 0;
  /** Set by whoever has the boat after it has landed: metres up, and radians with the bow up. */
  y?: number; pitch?: number;
  /** Seconds in this phase. */
  time = 0;
  /** Metres of river that have gone by while the boat stayed where it is. */
  flow = 0;
  orca: OrcaState | null = { x: COURSE.moored + 30, z: COURSE.z + 9, heading: -90, depth: 1.3, jaw: 0, roll: 0, act: 'circles', t: 0, side: 1, chomps: 0 };
  readonly crates: LooseCrate[] = [];
  /** The net: seconds until the lamp on its lever is green, and how far it has swung, or null. */
  readonly winch: { rest: number; swing: number | null; caught: number } = { rest: WINCH.first, swing: null, caught: 0 };
  /** How many of BOARDINGS have begun. */
  sent = 0;
  /** Everything solid on it, and where it stands from its middle. */
  private readonly parts: { shape: BoxCollider | CircleCollider; a: number; b: number }[] = [];
  private readonly gate: BoxCollider;
  private readonly waiting: { kind: Boarding['kind']; b: -1 | 1; wait: number }[] = [];
  private comes: number = ORCA.first;
  private bumps = 7;
  private hurt = 0;
  private bitten = 0;
  private jolt = 0;
  private rollSpeed = 0;
  private around = 0;

  constructor(private readonly w: World, atBoss: boolean) {
    const rail = (a0: number, b0: number, a1: number, b1: number) => { const a = (a0 + a1) / 2, b = (b0 + b1) / 2, long = Math.hypot(a1 - a0, b1 - b0) / 2, t = Math.atan2(b1 - b0, a1 - a0); return this.add(a, b, long + 0.05, 0.12, t, true); };
    const edge = D.b1 + 0.12, g = SHIP.gangway, bend = 6.4;
    rail(D.a0, edge, bend, edge); rail(bend, edge, D.a1, 1.3); rail(D.a1 + 0.1, 1.4, D.a1 + 0.1, -1.4); rail(bend, -edge, D.a1, -1.3); rail(D.a0 - 0.1, -edge, D.a0 - 0.1, edge);
    rail(D.a0, -edge, g.a - g.half, -edge); rail(g.a + g.half, -edge, bend, -edge);
    this.gate = rail(g.a - g.half, -edge, g.a + g.half, -edge);
    const h = SHIP.house; this.add((h.a0 + h.a1) / 2, 0, (h.a1 - h.a0) / 2, h.b1, 0, false);
    const { winch } = SHIP; this.parts.push({ a: winch.a, b: winch.b, shape: this.put({ kind: 'circle', x: this.x + winch.a, z: this.z + winch.b, r: winch.r, low: false, surface: 'metal' }) });
    for (const o of LOOSE) { const shape = this.put<CircleCollider>({ kind: 'circle', x: this.x + o.a, z: this.z + o.b, r: CRATE.r, low: true, surface: 'wood' }); this.crates.push({ id: w.newId(), a: o.a, b: o.b, va: 0, vb: 0, turn: 0, shape }); }
    if (!atBoss) { this.lift(this.gate); return; }
    this.move(COURSE.lands - this.x); this.phase = 'landed'; this.speed = SAILING.last;
    Object.assign(this.orca!, { x: this.x - 17, z: this.z + 1.5, heading: 90, depth: 0.4 });
  }

  private put<T extends BoxCollider | CircleCollider>(shape: T): T { this.w.setCollider(shape as BoxCollider); return shape; }
  private lift(shape: BoxCollider): void { this.w.dropCollider(shape); }
  private add(a: number, b: number, hx: number, hz: number, turn: number, low: boolean): BoxCollider {
    const shape = this.put<BoxCollider>({ kind: 'box', x: this.x + a, z: this.z + b, hx, hz, cos: Math.cos(-turn), sin: Math.sin(-turn), low, surface: low ? 'metal' : 'wood' });
    this.parts.push({ shape, a, b });
    return shape;
  }

  /** The boss has the boat now, and it moves on without this. Its rails, cabin and crates must not stay in the air where it landed. */
  abandon(): void { for (const o of [...this.parts, ...this.crates]) this.w.dropCollider(o.shape); }

  /** Whether a spot is on the deck, by so many metres more or less. */
  on(x: number, z: number, more = 0): boolean { const a = x - this.x, b = z - this.z; return a > D.a0 - more && a < D.a1 + more && b > D.b0 - more && b < D.b1 + more; }
  /** Under way, where nobody but those from the river joins in. */
  get away(): boolean { return this.phase !== 'moored'; }
  /** How much higher the deck is at a spot than on an even keel. */
  rise(x: number, z: number): number { return this.on(x, z, 0.4) && (!this.w.captain || this.w.captain.aboard) ? (this.y ?? 0) - (z - this.z) * Math.tan(this.roll) + (x - this.x) * Math.tan(this.pitch ?? 0) : 0; }
  /** Where the lever of the winch is, while it can be shot. */
  get lever(): { x: number; z: number } | null { return this.phase === 'battle' && this.winch.rest <= 0 && this.winch.swing === null ? { x: this.x + WINCH.a, z: this.z + WINCH.b } : null; }
  /** The jaws, while it is up on the edge. */
  get mouth(): { x: number; z: number } | null { const o = this.orca; return o?.act === 'lies' ? { x: o.x + o.chomps * ORCA.side, z: this.z + o.side * (D.b1 - ORCA.into) } : null; }

  /** Takes the boat along, with everything and everybody on it. */
  private move(dx: number): void {
    if (!dx) return;
    const { w } = this, p = w.player, aboard = (o: { x: number; z: number }) => this.on(o.x, o.z, 0.6);
    if (p && this.away && aboard(p)) p.x += dx;
    if (p) for (const list of [w.zombies, w.pickups, w.puddles, w.patches]) for (const o of list) if (aboard(o)) o.x += dx;
    if (p) for (const o of w.thrown) if (this.on(o.x1, o.z1, 1)) { o.x0 += dx; o.x1 += dx; }
    this.x += dx;
    for (const o of this.parts) o.shape.x = this.x + o.a;
    for (const c of this.crates) c.shape.x = this.x + c.a;
  }

  private enter(phase: VoyagePhase): void { this.phase = phase; this.time = 0; this.w.events.push({ type: 'voyage', phase, x: this.x, z: this.z }); }

  update(dt: number): void {
    if (this.phase === 'landed') return;
    const { w } = this, p = w.player;
    this.time += dt;
    this.jolt = Math.max(0, this.jolt - dt);
    if (this.phase === 'moored') {
      const well = w.colliders.includes(this.gate) || (this.on(p.x, p.z) && p.z > this.z - D.b1 + 0.6); // Clear of the gangway.
      if (!well) this.time = 0;
      if (well && !p.dead && this.time >= dt && !w.colliders.includes(this.gate)) this.w.setCollider(this.gate);
      if (this.time > SAILING.ropes) {
        w.zombies = w.zombies.filter((z) => this.on(z.x, z.z));
        this.enter('castoff');
      }
    } else if (this.phase === 'castoff') {
      this.speed = Math.min(SAILING.cruise, this.speed + SAILING.gains * dt);
      this.move(Math.min(this.speed * dt, COURSE.holds - this.x));
      if (this.x >= COURSE.holds - 1e-6) { this.enter('battle'); w.nav.shutAll(this.parts.map((o) => o.shape).filter((s) => w.colliders.includes(s))); }
    } else if (this.phase === 'battle') {
      this.flow += this.speed * dt;
      this.runBoardings(dt);
      this.runWinch(dt);
      const left = w.zombies.length + this.waiting.length, done = this.sent >= BOARDINGS.length && this.time > SAILING.fight;
      if (done && (!left || this.time > SAILING.fight + SAILING.late) && this.orca?.act === 'circles' && !p.dead) {
        // Whoever is left goes over the side as the engine takes hold.
        for (const z of [...w.zombies]) this.overboard(z, z.z >= this.z ? 0 : Math.PI);
        this.waiting.length = 0;
        this.enter('approach');
      }
    } else {
      this.speed = Math.min(SAILING.last, this.speed + SAILING.gains * 2 * dt);
      this.move(Math.min(this.speed * dt, COURSE.lands - this.x));
      if (this.x >= COURSE.lands - 1e-6) { this.enter('landed'); w.events.push({ type: 'landed' }); return; }
    }
    if (this.orca) this.swim(this.orca, dt);
    this.tip(dt);
    this.slide(dt);
  }

  // ---- the deck

  private tip(dt: number): void {
    const o = this.orca, sways = this.away ? SAILING.sways * Math.sin(this.w.time * 0.9) + SAILING.sways * 0.5 * Math.sin(this.w.time * 1.7 + 1) : 0;
    const want = sways + (o && (o.act === 'lies' || (o.act === 'lines' && o.t > 0.35)) ? o.side * ORCA.tips : 0), k = SAILING.follows;
    // It comes back past level once before it is still.
    this.rollSpeed += ((want - this.roll) * k * k * 2.2 - this.rollSpeed * k * 1.35) * dt;
    this.roll = clamp(this.roll + this.rollSpeed * dt, -0.24, 0.24);
    const pull = Math.abs(this.roll) > 0.05 ? this.roll * 3.4 * dt : 0;
    if (!pull) return;
    const p = this.w.player;
    if (!p.dead && this.on(p.x, p.z)) p.z += pull;
    for (const z of this.w.zombies) if (z.state !== 'climb' && this.on(z.x, z.z)) z.z += pull;
  }

  /** The crates go wherever down is. */
  private slide(dt: number): void {
    const { w } = this, p = w.player, h = SHIP.house, r = CRATE.r;
    for (const c of this.crates) {
      c.vb += (Math.abs(this.roll) > 0.045 ? this.roll * CRATE.slides : 0) * dt;
      const drag = Math.exp(-CRATE.drags * (Math.abs(this.roll) > 0.045 ? 0.35 : 2) * dt);
      c.va *= drag; c.vb *= drag;
      c.a += c.va * dt; c.b += c.vb * dt; c.turn += c.vb * 0.25 * dt;
      const wide = D.b1 - r - (c.a > 6 ? (c.a - 6) * 0.45 : 0);
      if (Math.abs(c.b) > wide) { const fast = Math.abs(c.vb); c.b = Math.sign(c.b) * wide; c.vb *= -0.25; if (fast > 1.2) w.events.push({ type: 'crateSlams', x: this.x + c.a, z: this.z + c.b, hard: clamp(fast / 5, 0, 1) }); }
      if (c.a > D.a1 - r - 0.4) { c.a = D.a1 - r - 0.4; c.va *= -0.3; } if (c.a < h.a1 + r + 0.2) { c.a = h.a1 + r + 0.2; c.va = Math.abs(c.va) * 0.3; }
      for (const o of this.crates) { const dx = c.a - o.a, dz = c.b - o.b, d = Math.hypot(dx, dz); if (o === c || d > 2 * r || d < 1e-3) continue; const push = (2 * r - d) / d / 2; c.a += dx * push; c.b += dz * push; o.a -= dx * push; o.b -= dz * push; }
      c.shape.x = this.x + c.a; c.shape.z = this.z + c.b;
      if (Math.hypot(c.va, c.vb) < CRATE.hard) continue;
      const toward = (o: { x: number; z: number }) => (o.x - c.shape.x) * c.va + (o.z - c.shape.z) * c.vb > 0, way = headingOf(c.va, c.vb);
      if (!p.dead && !p.roll && p.invulnerable <= 0 && toward(p) && Math.hypot(p.x - c.shape.x, p.z - c.shape.z) < r + PLAYER.radius + 0.1) { w.knock(null, CRATE.damage, CRATE.knock, way); c.vb *= 0.3; }
      for (const z of [...w.zombies]) if (z.health > 0 && z.state !== 'climb' && toward(z) && z.wait >= 0 && Math.hypot(z.x - c.shape.x, z.z - c.shape.z) < r + ZOMBIES[z.kind].radius + 0.1) { w.damageZombie(z, CRATE.zombies * dt * 6, way, CRATE.knock * dt * 6, null); }
    }
  }

  // ---- those from the river

  private runBoardings(dt: number): void {
    const { w } = this;
    for (; this.sent < BOARDINGS.length && BOARDINGS[this.sent].at <= this.time; this.sent++) {
      const o = BOARDINGS[this.sent];
      for (let i = 0; i < o.count; i++) this.waiting.push({ kind: o.kind, b: o.b || (i % 2 ? 1 : -1), wait: i * 0.45 });
    }
    // With nobody left to fight the next ones come sooner.
    if (!w.zombies.length && !this.waiting.length && this.sent < BOARDINGS.length && this.time > 4) this.time = Math.max(this.time, BOARDINGS[this.sent].at - 1.5);
    let room = ABOARD - w.zombies.length;
    for (const o of [...this.waiting]) {
      if ((o.wait -= dt) > 0 || room <= 0) continue;
      const other = this.orca, a = -3.8 + w.rng() * 9.6, x = this.x + a;
      // Never where the orca is, and not on top of the player.
      if ((other && other.act !== 'circles' && other.side === o.b && Math.abs(other.x - x) < 3) || (Math.abs(w.player.x - x) < 1.6 && Math.abs(w.player.z - (this.z + o.b * 2.45)) < 1.6)) continue;
      this.waiting.splice(this.waiting.indexOf(o), 1); room--;
      const z = w.addZombie(o.kind, x, this.z + o.b * 2.45, 'climb'); z.climb = 0; z.heading = o.b > 0 ? Math.PI : 0;
      w.events.push({ type: 'climbsOut', id: z.id, kind: z.kind, x, z: this.z + o.b * 3.6 });
    }
  }

  /** Off the boat, and dead for all anybody knows. */
  private overboard(z: Zombie, heading: number): void {
    if (z.health <= 0) return;
    this.w.events.push({ type: 'overboard', id: z.id, x: z.x, z: this.z + (Math.cos(heading) >= 0 ? 1 : -1) * 5 });
    this.w.damageZombie(z, z.health + 9999, heading, 11, null);
  }

  /** Somebody hit the lever. */
  release(): void {
    if (!this.lever) return;
    this.winch.swing = 0; this.winch.caught = 0;
    this.w.events.push({ type: 'netSwings', x: this.x + WINCH.a, z: this.z + WINCH.b });
  }

  private runWinch(dt: number): void {
    const { winch, w } = this, p = w.player;
    if (winch.swing === null) { const was = winch.rest; winch.rest = Math.max(0, was - dt); if (was > 0 && !winch.rest) w.events.push({ type: 'netReady', x: this.x + WINCH.a, z: this.z + WINCH.b }); return; }
    const at = (k: number) => WINCH.from + (WINCH.to - WINCH.from) * k, was = at(winch.swing);
    winch.swing = Math.min(1, winch.swing + dt / WINCH.seconds);
    const now = at(winch.swing), under = (o: { x: number }, r: number) => o.x - this.x > was - WINCH.wide - r && o.x - this.x < now + WINCH.wide + r;
    for (const z of [...w.zombies]) if (z.health > 0 && this.on(z.x, z.z) && under(z, 0)) { winch.caught++; this.overboard(z, z.z >= this.z ? 0.5 : Math.PI - 0.5); }
    if (!p.dead && !p.roll && p.invulnerable <= 0 && under(p, 0) && this.on(p.x, p.z)) w.knock(null, WINCH.player, WINCH.knock, Math.PI / 2);
    for (const c of this.crates) if (under({ x: this.x + c.a }, 0)) c.va = Math.max(c.va, 3.5);
    if (winch.swing < 1) return;
    winch.swing = null; winch.rest = WINCH.rest;
  }

  // ---- the orca

  private swim(o: OrcaState, dt: number): void {
    const { w } = this, p = w.player, was = o.t, on = (t: number) => was < t && o.t >= t, edge = SHIP.beam / 2;
    o.t += dt;
    const go = (x: number, z: number, speed: number) => {
      const dx = x - o.x, dz = z - o.z, far = Math.hypot(dx, dz), step = Math.min(far, speed * dt);
      if (far < 1e-3) return far;
      o.x += (dx / far) * step; o.z += (dz / far) * step;
      const want = (headingOf(dx, dz) * 180) / Math.PI, off = ((want - o.heading + 540) % 360) - 180;
      o.heading += clamp(off, -200 * dt, 200 * dt);
      return far - step;
    };
    const next = (act: OrcaAct) => { o.act = act; o.t = 0; };
    if (o.act === 'circles') {
      this.around += (ORCA.swims / ORCA.circles) * dt;
      const a = this.around, wide = this.phase === 'approach' ? 5 : 0;
      go(this.x + Math.cos(a) * (ORCA.circles + 6.5) - wide * 2, this.z + Math.sin(a) * ORCA.circles, ORCA.swims * 1.7 + this.speed * (this.phase === 'battle' ? 0 : 1));
      o.depth += (1.05 + 0.35 * Math.sin(a * 1.3) - o.depth) * Math.min(1, 1.5 * dt); o.jaw *= Math.exp(-4 * dt); o.roll = 0.18 * Math.sin(a); o.chomps = 0;
      if (this.phase !== 'battle' || p.dead) return;
      this.comes -= dt; this.bumps -= dt;
      if (this.comes <= 0 && this.time < SAILING.fight + SAILING.late) { o.side = w.rng() < 0.5 ? 1 : -1; this.hurt = 0; next('lines'); w.events.push({ type: 'orcaComes', side: o.side, x: p.x, z: this.z + o.side * edge }); } else if (this.bumps <= 0 && this.comes > 4) { o.side = o.z >= this.z ? 1 : -1; next('rams'); }
      return;
    }
    if (o.act === 'rams') {
      const left = go(this.x + 1, this.z + o.side * (edge + 0.6), 11);
      o.depth += (0.7 - o.depth) * Math.min(1, 4 * dt);
      if (left > 0.7 && o.t < 3) return;
      this.rollSpeed -= o.side * ORCA.bump.tips * SAILING.follows * 2; this.jolt = 0.5;
      for (const c of this.crates) { c.vb -= o.side * 1.8; c.va += (w.rng() - 0.5) * 3; }
      if (!p.dead && this.on(p.x, p.z)) { p.vz -= o.side * ORCA.bump.knock; }
      for (const z of w.zombies) z.kz -= o.side * ORCA.bump.knock;
      w.events.push({ type: 'orcaBumps', x: o.x, z: this.z + o.side * edge });
      this.bumps = this.pick(ORCA.bump.wait); next('circles');
      return;
    }
    if (o.act === 'lines') {
      // It keeps beside whoever it wants until just before it comes.
      const want = clamp(p.x - this.x, -3, 6.4);
      const x = o.t < ORCA.warns - 0.45 ? this.x + want : o.x, near = ORCA.warns - o.t;
      go(x, this.z + o.side * (edge + (near > 0.35 ? 5.2 : 3)), 15);
      if (o.t > 0.8) { const face = o.side > 0 ? 180 : 0, off = ((face - o.heading + 540) % 360) - 180; o.heading += clamp(off, -420 * dt, 420 * dt); }
      o.depth += (0.55 - o.depth) * Math.min(1, 3 * dt);
      if (o.t < ORCA.warns) return;
      o.heading = o.side > 0 ? 180 : 0; this.bitten = 0; next('lies');
      w.events.push({ type: 'orcaBeaches', x: o.x, z: this.z + o.side * edge, side: o.side });
      return;
    }
    const lies = this.z + o.side * (edge + 0.95), out = this.z + o.side * (edge + 5);
    if (o.act === 'lies') {
      const k = clamp(o.t / ORCA.lunges, 0, 1);
      o.z = this.z + o.side * (edge + 3) + (lies - this.z - o.side * (edge + 3)) * k; o.depth = 0.55 - 1.9 * k;
      const [first, second] = ORCA.chomps, way = o.t < first ? -clamp((o.t - ORCA.lunges) / 0.2, 0, 1) : o.t < second ? -1 + 2 * clamp((o.t - first - 0.25) / 0.4, 0, 1) : 1 - clamp((o.t - second - 0.2) / 0.5, 0, 1);
      o.chomps = way;
      // Open before each bite and shut on it.
      const till = o.t < first ? first - o.t : o.t < second ? second - o.t : 9;
      o.jaw = till < 9 ? clamp(till / 0.12, 0, 1) : clamp(1 - Math.abs(o.t - second - 0.45) / 0.3, 0, 0.5);
      // Whoever stands where it comes up is hit first, and then whoever it bites.
      if (on(ORCA.lunges * 0.8)) this.bite(o, 0, 0.75);
      if (on(first)) this.bite(o, 1, 1);
      if (on(second)) this.bite(o, 2, 1);
      if (o.t >= ORCA.lies || (this.hurt > ORCA.minds && o.t > 0.6)) { next('slides'); w.events.push({ type: 'orcaSlides', x: o.x, z: this.z + o.side * edge, hurt: this.hurt > ORCA.minds }); }
      return;
    }
    const k = clamp(o.t / ORCA.slides, 0, 1), back = k * k;
    o.z = lies + (out - lies) * back; o.depth = -1.35 + 2.4 * back; o.jaw = 0.2 * (1 - k); o.chomps *= Math.exp(-5 * dt);
    if (k < 1) return;
    this.comes = this.pick(ORCA.wait); this.around = Math.atan2(o.z - this.z, o.x - this.x); next('circles');
  }
  private pick([a, b]: readonly [number, number]): number { return a + this.w.rng() * (b - a); }

  private bite(o: OrcaState, which: number, share: number): void {
    const { w } = this, p = w.player, r = ORCA.radius, x = o.x + o.chomps * ORCA.side, z = this.z + o.side * (D.b1 - ORCA.into);
    // From its throat to its nose, which is a little farther in.
    const near = (q: { x: number; z: number }, by: number) => Math.hypot(q.x - x, Math.max(0, o.side * (z - q.z) - 0.5, o.side * (q.z - z) - 1.7)) < r + by;
    w.events.push({ type: 'orcaBites', x, z, which });
    if (!p.dead && !p.roll && p.invulnerable <= 0 && near(p, PLAYER.radius * 0.6)) w.knock(null, ORCA.damage * share, ORCA.knock, o.side > 0 ? Math.PI : 0);
    for (const q of [...w.zombies]) {
      if (q.health <= 0 || !near(q, ZOMBIES[q.kind].radius * 0.7)) continue;
      this.bitten++;
      if (which) w.events.push({ type: 'orcaEats', id: q.id, kind: q.kind, x: q.x, z: q.z });
      w.damageZombie(q, ORCA.zombies, o.side > 0 ? 0 : Math.PI, (ZOMBIES[q.kind] as ZombieDef).swarms ? 0 : 6, null);
    }
  }

  /** Shot, sawn or blown up while it lies there. It has had enough sooner. */
  harm(damage: number, x: number, z: number): void {
    if (this.orca?.act !== 'lies') return;
    this.hurt += damage;
    this.w.events.push({ type: 'orcaHurt', x, z });
  }
}
