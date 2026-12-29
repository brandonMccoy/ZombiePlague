import { PLAYER } from '../data/player';
import { within, type LevelDef } from '../data/level';
import { LION } from '../data/zoobeasts';
import { AREAS, DEN_GATE, FENCES, GENERATOR, HANDOVER, PENS, SHADOWS, SHOCK, VISITS, WEAK } from '../data/zoogear';
import { CROSSINGS, metresAt, LAP, TRAIN, trackAt, trainAt } from '../data/zootrack';
import { ZOMBIES, type ZombieDef } from '../data/zombies';
import { rayCircle, type BoxCollider, type Collider } from './collision';
import { angleDelta, clamp, headingOf } from './math';
import { high, isBeast } from './zoobeasts';
import { parts, type World, type Zombie } from './world';

/** Metres round the middle of a switch box at which a bullet hits it. */
const PLATE = 0.5;
/** Metres from a pen at which its animals are brought out. */
const STOCKED = 34;
export type LionMood = 'away' | 'stalks' | 'attacks' | 'flees';
export interface Wire { x0: number; z0: number; x1: number; z1: number; /** Strikes left. */ charge: number; /** Seconds until it is live again. */ dead: number; shape: BoxCollider }

/** The gear of the zoo: cages that open, fences that bite, a train that never stops, and the lion who comes and goes. */
export class Zoo {
  time = 0;
  /** What he is doing, for the music. He himself is one of `zombies` while he is about. */
  readonly lion: { mood: LionMood; id: number; /** How many of his visits are over. */ visits: number; seen: boolean } = { mood: 'away', id: 0, visits: 0, seen: false };
  /** Where the nose of the engine is. While `held`, somebody else moves the train. */
  readonly train = { at: trainAt(0), held: false };
  /** For each crossing, whether its lights flash. */
  readonly warns: boolean[] = CROSSINGS.map(() => false);
  readonly fences: Wire[];
  readonly generator = { rest: 0 };
  readonly pens = PENS.map((o) => ({ ...o, open: false, stocked: false, shape: null as BoxCollider | null }));
  readonly weak = WEAK.map((o) => ({ ...o, down: false, shape: null as BoxCollider | null }));
  /** The bars at the back of the den. */
  den: BoxCollider | null = null;
  /** When a hyena last went in. */
  pounced = -9;
  private readonly struck = new Map<number, number>();
  private step = 0;
  private whistled = -1;
  private readonly spots = CROSSINGS.map((o) => metresAt(o.x, o.z));

  constructor(private readonly w: World, readonly level: LevelDef, atBoss: boolean) {
    const bar = (x: number, z: number, hx: number, hz: number, low: boolean, surface: BoxCollider['surface'] = 'metal') => w.setCollider({ kind: 'box', x, z, hx, hz, cos: 1, sin: 0, low, surface });
    this.fences = FENCES.map((o) => ({ ...o, charge: SHOCK.charge, dead: 0, shape: bar((o.x0 + o.x1) / 2, (o.z0 + o.z1) / 2, Math.max(0.1, (o.x1 - o.x0) / 2), Math.max(0.1, (o.z1 - o.z0) / 2), true) }));
    if (atBoss) { this.lion.visits = VISITS.length; this.lion.seen = true; for (const o of this.weak) o.down = true; return; }
    for (const o of this.pens) o.shape = bar(o.gate.x, o.gate.z, o.gate.w / 2, 0.12, false);
    for (const o of this.weak) o.shape = bar(o.x, o.z, o.w / 2, 0.3, false, 'brick');
  }
  /** Shuts the way out of the enclosure. Only after the map of ways is made, so that the way through it counts. */
  bar(): void { if (!this.lion.visits) this.den = this.w.setCollider({ kind: 'box', x: DEN_GATE.x, z: DEN_GATE.z, hx: DEN_GATE.w / 2, hz: 0.15, cos: 1, sin: 0, low: false, surface: 'metal' }); }

  /** The dark house the player is in. */
  get inside(): 'reptiles' | 'primates' | null { const { x, z } = this.w.player; return within(AREAS.reptiles, x, z) ? 'reptiles' : within(AREAS.primates, x, z) ? 'primates' : null; }
  /** The lion himself, while he is about. */
  get beast(): Zombie | null { return this.lion.id ? this.w.zombies.find((z) => z.id === this.lion.id) ?? null : null; }

  update(dt: number): void {
    this.time += dt;
    if (!this.train.held) this.train.at = trainAt(this.time);
    this.runTrain(dt);
    this.runFences(dt);
    this.stock();
    this.runLion(dt);
  }

  // ---- what can be shot

  private marks(): { x: number; z: number; deep: number; hit: () => void }[] {
    const out = this.pens.filter((o) => !o.open).map((o) => ({ ...o.box, deep: 0.3, hit: () => this.open(o) }));
    if (!this.generator.rest) out.push({ x: GENERATOR.x, z: GENERATOR.z, deep: 0.3, hit: () => this.surge() });
    return out;
  }
  /** A shot along a unit vector, which would otherwise go `length` metres. Returns how far it gets. */
  shoot(x: number, z: number, dx: number, dz: number, length: number, _damage?: number): number {
    let first: { hit: () => void } | null = null, least = Infinity;
    for (const m of this.marks()) { const t = rayCircle(x, z, dx, dz, m.x, m.z, PLATE); if (t < least && t < length + m.deep) { least = t; first = m; } }
    if (!first) return length;
    first.hit();
    return Math.min(length, least);
  }
  blasted(x: number, z: number, radius: number): void { for (const m of this.marks()) if (Math.hypot(m.x - x, m.z - z) < radius) m.hit(); }
  aims(): { x: number; z: number; deep: number }[] { return this.marks(); }

  // ---- cages

  private stock(): void {
    const { w } = this, p = w.player;
    this.pens.forEach((o, i) => {
      if (o.stocked || !o.shape || w.cornered || Math.hypot(p.x - o.gate.x, p.z - o.gate.z) > STOCKED) return;
      o.stocked = true;
      for (const a of o.animals) { const z = w.addZombie(a.kind, a.x, a.z, 'idle'); z.penned = i; z.height = 0; }
    });
  }
  private open(o: Zoo['pens'][number]): void {
    const { w } = this, i = this.pens.indexOf(o);
    if (o.open) return;
    o.open = true;
    if (o.shape) { w.dropCollider(o.shape); w.nav.open(o.shape, w.colliders); }
    for (const z of w.zombies) if (z.penned === i) { delete z.penned; z.feral = true; z.state = 'chase'; z.wait = 0.4; z.timer = 0; }
    w.events.push({ type: 'penOpens', pen: i, x: o.gate.x, z: o.gate.z });
  }

  // ---- fences

  /** Metres from a fence, and how far along it that is, 0 to 1. */
  private static off(o: Wire, x: number, z: number): number {
    const lx = o.x1 - o.x0, lz = o.z1 - o.z0, t = clamp(((x - o.x0) * lx + (z - o.z0) * lz) / (lx * lx + lz * lz), 0, 1);
    return Math.hypot(x - o.x0 - lx * t, z - o.z0 - lz * t);
  }
  static crosses(o: Wire, a: { x: number; z: number }, b: { x: number; z: number }): boolean {
    const side = (px: number, pz: number, qx: number, qz: number, rx: number, rz: number) => Math.sign((qx - px) * (rz - pz) - (qz - pz) * (rx - px));
    return side(o.x0, o.z0, o.x1, o.z1, a.x, a.z) !== side(o.x0, o.z0, o.x1, o.z1, b.x, b.z) && side(a.x, a.z, b.x, b.z, o.x0, o.z0) !== side(a.x, a.z, b.x, b.z, o.x1, o.z1);
  }
  /** Where one of the dead goes instead of round to the player: straight at them through a fence, or at an animal that is loose. */
  lure(z: Zombie): { x: number; z: number; near?: number } | null {
    const { w } = this, p = w.player;
    if (isBeast(z) && z.kind !== 'penguin') return null;
    if (!isBeast(z)) {
      const d = Math.hypot(z.x - p.x, z.z - p.z), loose = w.zombies.find((o) => o.feral && !high(o) && Math.hypot(o.x - z.x, o.z - z.z) < Math.min(5, d));
      if (loose) return { x: loose.x, z: loose.z, near: 0.8 };
    }
    for (const o of this.fences) if (!o.dead && Zoo.off(o, z.x, z.z) < SHOCK.lures && Zoo.off(o, p.x, p.z) < SHOCK.lures && Zoo.crosses(o, z, p)) return { x: p.x, z: p.z, near: 0 };
    return null;
  }
  private runFences(dt: number): void {
    const { w, generator: g } = this, p = w.player;
    if (g.rest) g.rest = Math.max(0, g.rest - dt);
    for (const o of this.fences) {
      if (o.dead) { o.dead = Math.max(0, o.dead - dt); if (!o.dead) { o.charge = SHOCK.charge; w.events.push({ type: 'fenceHums', x: (o.x0 + o.x1) / 2, z: (o.z0 + o.z1) / 2 }); } continue; }
      const near = (at: { x: number; z: number }, r: number) => Zoo.off(o, at.x, at.z) < SHOCK.near + r;
      for (const z of [...w.zombies]) {
        if (o.charge <= 0) break;
        if (high(z) || z.health <= 0 || z.state === 'flee' || this.time - (this.struck.get(z.id) ?? -9) < SHOCK.every) continue;
        const at = parts(z).find((q) => near(q, ZOMBIES[z.kind].radius));
        if (!at) continue;
        this.struck.set(z.id, this.time); o.charge--;
        w.events.push({ type: 'fenceZaps', x: at.x, z: at.z });
        w.damageZombie(z, SHOCK.damage, this.from(o, z), SHOCK.knock, null, { electric: SHOCK.electric });
      }
      if (o.charge > 0 && !p.dead && !p.roll && p.invulnerable <= 0 && near(p, PLAYER.radius)) {
        o.charge--;
        w.events.push({ type: 'fenceZaps', x: p.x, z: p.z });
        w.damagePlayer(SHOCK.player, { electric: SHOCK.own });
        const way = this.from(o, p); if (!p.dead) { p.vx = Math.sin(way) * SHOCK.throws; p.vz = Math.cos(way) * SHOCK.throws; }
      }
      if (o.charge <= 0) { o.dead = SHOCK.rests; w.events.push({ type: 'fenceDies', x: (o.x0 + o.x1) / 2, z: clamp(p.z, o.z0, o.z1) }); }
    }
  }
  /** Away from the wire, on the side where somebody stands. */
  private from(o: Wire, at: { x: number; z: number }): number { return o.x0 === o.x1 ? (at.x < o.x0 ? -Math.PI / 2 : Math.PI / 2) : at.z < o.z0 ? Math.PI : 0; }
  private surge(): void {
    const { w } = this, G = GENERATOR, p = w.player, close = (at: { x: number; z: number }) => this.fences.some((o) => Zoo.off(o, at.x, at.z) < G.reach);
    this.generator.rest = G.off;
    w.events.push({ type: 'surge', x: G.x, z: G.z });
    for (const z of [...w.zombies]) if (!high(z) && close(z)) { w.events.push({ type: 'fenceZaps', x: z.x, z: z.z }); w.damageZombie(z, G.damage, z.heading + Math.PI, 6, null, { electric: G.electric }); }
    if (!p.dead && close(p)) w.damagePlayer(G.player, { electric: G.player });
    for (const o of this.fences) { o.dead = G.off; o.charge = 0; }
  }
  /** A rhinoceros has run into something. A live wire makes it worse. */
  rams(c: Collider, z: Zombie): void {
    const o = this.fences.find((f) => f.shape === c);
    if (o && !o.dead) { o.charge = 0; o.dead = SHOCK.rests; this.w.events.push({ type: 'fenceZaps', x: z.x, z: z.z }); this.w.damageZombie(z, 120, z.heading, 0, null, { electric: 30 }); }
  }
  /** Whether that was a wall that gives way, which it does. */
  smash(c: Collider): boolean {
    const { w } = this, o = this.weak.find((q) => q.shape === c);
    if (!o || o.down) return false;
    o.down = true;
    w.dropCollider(c); w.nav.open(c as BoxCollider, w.colliders);
    w.events.push({ type: 'wallBreaks', wall: this.weak.indexOf(o), x: o.x, z: o.z });
    return true;
  }

  // ---- the train

  private spares(z: Zombie): boolean { return !!(ZOMBIES[z.kind] as ZombieDef).boss || z.kind === 'lion' || high(z) || z.state === 'thrown'; }
  private runTrain(dt: number): void {
    const { w, train } = this, p = w.player;
    CROSSINGS.forEach((c, i) => {
      // Metres until its nose is there, or below zero until its last car is past.
      let far = this.spots[i] - train.at; far = ((far % LAP.metres) + LAP.metres) % LAP.metres; if (far > LAP.metres - TRAIN.long - 6) far -= LAP.metres;
      const warns = far < TRAIN.speed * TRAIN.warns + 12, near = Math.abs(p.x - c.x) < 34 && p.z > c.z0 - 26 && p.z < c.z1 + 26;
      if (warns && !this.warns[i] && near) w.events.push({ type: 'crossingRings', i, x: c.x, z: clamp(p.z, c.z0, c.z1) });
      this.warns[i] = warns;
      if (near && far > 0 && far < TRAIN.whistles && this.whistled !== i) { this.whistled = i; const o = trackAt(train.at); w.events.push({ type: 'trainWhistles', x: o.x, z: o.z }); }
      if (far > TRAIN.whistles && this.whistled === i) this.whistled = -1;
    });
    if (train.held) return;
    for (let back = 0; back <= TRAIN.long; back += 1) {
      const o = trackAt(train.at - back), way = headingOf(o.dx, o.dz), sin = Math.sin(way), cos = Math.cos(way);
      if (o.y > 1.4) continue;
      const hit = (b: { x: number; z: number }, r: number) => { const x = b.x - o.x, z = b.z - o.z; return Math.abs(x * cos - z * sin) < TRAIN.wide + r && Math.abs(x * sin + z * cos) < 0.6 + r; };
      for (const z of [...w.zombies]) if (!this.spares(z) && z.health > 0 && parts(z).some((q) => hit(q, ZOMBIES[z.kind].radius))) w.damageZombie(z, 1e6, way, 14, null);
      if (p.dead || !hit(p, PLAYER.radius)) continue;
      const side = (p.x - o.x) * cos - (p.z - o.z) * sin > 0 ? 1 : -1;
      // Whoever lies beside it is dragged clear.
      p.x += cos * side * 4 * dt; p.z -= sin * side * 4 * dt;
      if (p.roll || p.invulnerable > 0) continue;
      w.knock(null, TRAIN.damage, TRAIN.knock, way + side * 0.9);
      p.invulnerable = Math.max(p.invulnerable, 1.2);
      w.events.push({ type: 'trainHits', x: p.x, z: p.z });
    }
  }

  // ---- the lion

  /** Nobody has to meet him any more: the fight with the bear begins, which has its own. */
  sendLionOff(): void {
    const z = this.beast;
    if (z) this.w.removeZombie(z);
    this.lion.id = 0; this.lion.mood = 'away'; this.lion.visits = VISITS.length; this.lion.seen = true;
  }
  /** He has had enough. */
  private driveOff(z: Zombie, out: { x: number; z: number }): void {
    if (z.state === 'flee') return;
    z.state = 'flee'; z.timer = 9; z.spot = { ...out }; z.shadows = false; z.health = Math.max(1, z.health);
    this.lion.mood = 'flees';
    this.w.events.push({ type: 'lionFlees', id: z.id, x: z.x, z: z.z });
  }
  /** What was done to him. He bears it until there is nothing left, and then he runs. Returns whether it was him. */
  hurtLion(z: Zombie, damage: number): boolean {
    if (z.kind !== 'lion' || !this.lion.id || z.id !== this.lion.id) return false;
    if (z.state === 'flee') return true;
    z.health = Math.max(1, z.health - Math.min(damage, z.fullHealth * 0.4));
    const { visits } = this.lion, seen = !!z.shadows;
    if (z.health > 1 && !(seen && z.fullHealth - z.health > SHADOWS.minds)) return true;
    this.driveOff(z, seen ? SHADOWS.path.at(-1)! : VISITS[visits].out);
    if (!seen) this.w.reward(LION.xp);
    return true;
  }
  private bring(at: { x: number; z: number }, health: number): Zombie {
    const z = this.w.addZombie('lion', at.x, at.z, 'roar'), p = this.w.player;
    z.health = z.fullHealth = health; z.timer = LION.roars; z.heading = headingOf(p.x - z.x, p.z - z.z); z.pace = 1;
    this.lion.id = z.id;
    return z;
  }
  private runLion(dt: number): void {
    const { w, lion: l } = this, p = w.player, z = this.beast;
    if (p.x > HANDOVER && within({ ...AREAS.ramp, x1: AREAS.ramp.x1 + 4 }, p.x, p.z)) { this.sendLionOff(); return; }
    if (z) {
      if (z.state === 'flee') {
        // Through the back of his den the first time, which opens the way out.
        if (this.den && z.z < DEN_GATE.z + 1.6) { w.dropCollider(this.den); this.den = null; w.events.push({ type: 'denBursts', x: DEN_GATE.x, z: DEN_GATE.z }); }
        const out = z.spot!;
        if (Math.hypot(out.x - z.x, out.z - z.z) > 1.2 && z.timer > 0) return;
        const after = l.seen || l.visits === 0;
        w.removeZombie(z); l.id = 0; l.mood = 'away';
        if (z.shy) l.seen = true; else if (after || l.visits > 0) l.visits++;
        return;
      }
      if (z.shadows) { this.shadow(z, dt); return; }
      l.mood = 'attacks';
      if (!p.dead && !within(VISITS[l.visits].keeps, p.x, p.z)) this.driveOff(z, VISITS[l.visits].out);
      return;
    }
    if (l.id) { l.id = 0; l.mood = 'away'; } // Somebody took him away.
    if (p.dead || w.cornered) return;
    if (l.visits === 1 && !l.seen && within(SHADOWS.when, p.x, p.z)) {
      const o = this.bring(SHADOWS.path[0], LION.takes[0]); o.shadows = o.shy = true; o.state = 'chase'; o.wait = 0; this.step = 1; l.mood = 'stalks';
      w.events.push({ type: 'lionStalks', x: o.x, z: o.z });
      return;
    }
    const next = VISITS[l.visits];
    if (!next || !within(next.when, p.x, p.z)) return;
    const o = this.bring(next.from, LION.takes[l.visits]);
    l.mood = 'attacks'; l.seen ||= l.visits > 0;
    w.events.push({ type: 'lionRoars', id: o.id, x: o.x, z: o.z });
  }
  /** Along with the player through the high grass, and gone. */
  private shadow(z: Zombie, dt: number): void {
    const p = this.w.player, to = SHADOWS.path[this.step], dx = to.x - z.x, dz = to.z - z.z, d = Math.hypot(p.x - z.x, p.z - z.z), last = this.step === SHADOWS.path.length - 1;
    if (d < 5 || last) { this.driveOff(z, SHADOWS.path.at(-1)!); return; }
    if (Math.hypot(dx, dz) < 0.5) { this.step++; return; }
    const way = headingOf(dx, dz); z.state = 'chase';
    z.heading += clamp(angleDelta(z.heading, way), -2.4 * dt, 2.4 * dt);
    z.x += Math.sin(z.heading) * LION.stalks * dt; z.z += Math.cos(z.heading) * LION.stalks * dt;
  }
}
