import * as THREE from 'three';
import { makeZoo, type Puddle } from '../assets/zoo';
import { bodies, denGate, grassTime, liveFences, makeDome, MOST_BODIES, penGates, penguinPool, tallGrass, weakWalls, zooRails, zooTrack, zooWalls } from '../assets/zooworld';
import { ZooTrain } from '../assets/zootrain';
import { KERB } from '../assets/ground';
import type { LevelDef } from '../data/level';
import { FENCES, GENERATOR, inGrass } from '../data/zoogear';
import { CROSSINGS, metresAt, LAP, TRAIN, trackAt } from '../data/zootrack';
import { ZOMBIES } from '../data/zombies';
import { clamp, makeRng } from '../sim/math';
import type { GameEvent, World } from '../sim/world';
import type { Effects } from './effects';

/** The zoo in motion: the train, gates, live fences, walls that break, grass that bends, and what chimpanzees throw. */
type Things = ReturnType<ZooStage['build']>;
export class ZooStage {
  private world!: World;
  private level: LevelDef | null = null;
  private root = new THREE.Group();
  private things: Things | null = null;
  private readonly flying = new Map<number, THREE.Object3D>();
  private readonly rng = makeRng(88);
  private at = 0;
  private gates: number[] = [];
  private shade = 0;
  private flash = 0;
  /** The whole train. Whoever holds it moves `cars` themselves. */
  get train(): ZooTrain | null { return this.things?.train ?? null; }
  /** 0 to 1: how little light there is from above. */
  get dark(): number { return this.shade; }
  shake = 0;

  constructor(private readonly scene: THREE.Scene, private readonly effects: Effects, private readonly floor: (x: number, z: number) => number) {}

  reset(world: World): void {
    this.world = world; this.shake = this.flash = this.shade = 0;
    for (const o of this.flying.values()) o.removeFromParent(); this.flying.clear();
    for (const b of bodies.value) b.set(0, 0, 0, 0);
    if (this.level !== world.level) { this.root.removeFromParent(); this.root.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); }); this.root = new THREE.Group(); this.things = null; this.level = world.level; }
    if (!world.zoo) return;
    if (!this.things) { this.things = this.build(world.level); this.scene.add(this.root); }
    const t = this.things, { zoo } = world;
    this.gates = zoo.pens.map((o) => (o.open || !o.shape ? 1 : 0)); this.at = zoo.train.at;
    zoo.weak.forEach((o, i) => { t.weak[i].whole.visible = !o.down; t.weak[i].rubble.visible = o.down; });
    t.den.whole.visible = !!zoo.den; t.den.bent.visible = !zoo.den;
    this.update(0, 0);
  }

  private build(level: LevelDef) {
    const { floor, root } = this, up = <T extends THREE.Object3D>(o: T, y = KERB): T => { o.position.y += y; root.add(o); return o; }, yard = makeZoo(KERB), rails = zooRails(), train = new ZooTrain(), den = denGate(), weak = weakWalls(), pens = penGates();
    root.add(yard.root, train.root, ...zooTrack(floor), ...tallGrass(level, floor));
    for (const o of [...zooWalls(level), ...rails.fixed, ...rails.gates, ...liveFences(), ...makeDome(), ...pens, den.whole, den.bent, ...weak.flatMap((o) => [o.whole, o.rubble])]) up(o);
    up(penguinPool(), KERB + 0.012);
    const bulb = new THREE.SphereGeometry(0.13, 12, 8);
    const signals = level.props.filter((p) => p.prop === 'zoocrossing').flatMap((p) => { const i = CROSSINGS.reduce((best, c, k) => (Math.hypot(c.x - p.x, c.z - p.z) < Math.hypot(CROSSINGS[best].x - p.x, CROSSINGS[best].z - p.z) ? k : best), 0); return [-1, 1].map((s) => { const color = new THREE.MeshBasicMaterial({ toneMapped: false }), o = new THREE.Mesh(bulb, color); o.position.set(p.x + s * 0.34, floor(p.x, p.z) + 1.85, p.z + 0.12); root.add(o); return { color, i, s }; }); });
    return { water: yard.puddle as Puddle, gates: rails.gates.map((o) => ({ o, at: metresAt(o.position.x + 1.9, o.position.z) })), train, den, weak, pens, signals };
  }

  handle(e: GameEvent): void {
    const { effects, things: t } = this;
    if (!t || !this.world.zoo) return;
    switch (e.type) {
      case 'fenceZaps': effects.arc(e.x, 1.1, e.z, 0.9, 9); effects.motes(e.x, 1.2, e.z, 10, 0xaee4ff); this.flash = 1; break;
      case 'fenceDies': effects.scrape(e.x, 1.5, e.z, 0, 14); break;
      case 'surge': this.flash = 2.5; this.shake = 0.35; effects.arc(e.x, 1.3, e.z, 1.6, 20); for (const o of FENCES) for (let z = o.z0 + 1; z < o.z1; z += 1.6) effects.arc(o.x0, 0.5 + this.rng() * 1.2, z, 1.1, 4); break;
      case 'penOpens': effects.scrape(e.x, 0.4, e.z, 0, 12); effects.arc(e.x, 1.2, e.z, 0.4, 5); break;
      case 'wallBreaks': { const w = t.weak[e.wall]; w.whole.visible = false; w.rubble.visible = true; for (let i = -1; i < 2; i++) effects.dust(e.x + i * 1.6, e.z, 2.4); effects.meatFrom(e.x, 1.2, e.z, Math.PI, 2.6, 46, 8, [0x7a4a38, 0x5c382c, 0x8a7a6a]); effects.tremor(e.x, e.z, 1); this.shake = 0.5; break; }
      case 'denBursts': t.den.whole.visible = false; t.den.bent.visible = true; effects.scrape(e.x, 1.2, e.z, 0, 24); effects.dust(e.x, e.z, 1.6); effects.tremor(e.x, e.z, 0.6); break;
      case 'rhinoCrash': effects.slam(e.x, e.z, 1.2); effects.dust(e.x, e.z, 1.6); this.shake = 0.4; break;
      case 'trainHits': effects.scrape(e.x, 0.6, e.z, 5, 14); this.shake = 0.5; break;
      case 'chimpLands': effects.dust(e.x, e.z, 0.7); break;
      case 'vultureDives': effects.ring(e.x, e.z, 0.9, 0xc04030); break;
      case 'penguinSlides': if (this.rng() < 0.5) effects.dust(e.x, e.z, 0.35); break;
      case 'mauls': effects.splash(e.x, 0.8, e.z, 0, 6.3, 7, 2.2); break;
    }
  }

  update(dt: number, time: number): void {
    const { zoo, player: p } = this.world, t = this.things;
    this.shake = Math.max(0, this.shake - dt * 1.6); this.flash = Math.max(0, this.flash - dt * 5);
    if (!zoo || !t) { this.shade = 0; return; }
    const { inside } = zoo;
    this.shade += ((inside === 'reptiles' ? 0.9 : inside === 'primates' ? 0.5 : 0) - this.shade) * (dt ? 1 - Math.exp(-2.5 * dt) : 1);
    grassTime.value = time % 1000; t.water.time.value = time;
    if (!zoo.train.held) {
      // The rules move in steps, so the train is drawn between two of them.
      let gap = zoo.train.at - this.at; if (gap < -LAP.metres / 2) gap += LAP.metres;
      this.at = dt && Math.abs(gap) < 4 ? (this.at + gap * Math.min(1, dt * 30)) % LAP.metres : zoo.train.at;
      t.train.place(trackAt, this.at, KERB); t.train.update(dt, TRAIN.speed);
      const o = trackAt(this.at - 1.2);
      if (dt && Math.hypot(o.x - p.x, o.z - p.z) < 30 && this.rng() < dt * 9) this.effects.plume(o.x, o.y + 2.5, o.z, 0.5);
    }
    for (const g of t.gates) { let far = g.at - this.at; far = ((far % LAP.metres) + LAP.metres) % LAP.metres; if (far > LAP.metres - TRAIN.long - 4) far = 0; const open = clamp((16 - far) / 7, 0, 1); g.o.rotation.y = 1.45 * open; }
    for (const { color, i, s } of t.signals) color.color.setHex(zoo.warns[i] && Math.floor(time * 3.4) % 2 === (s > 0 ? 1 : 0) ? 0xff2a14 : 0x2a0502);
    zoo.pens.forEach((o, i) => { this.gates[i] = clamp(this.gates[i] + (o.open ? dt * 2.2 : 0), 0, 1); const k = this.gates[i]; t.pens[i].rotation.y = 1.75 * k * (2 - k); });
    // Live wires spit now and then.
    for (const o of zoo.fences) if (!o.dead && dt && Math.abs(o.x0 - p.x) < 18 && this.rng() < dt * 1.4) { const z = clamp(p.z + (this.rng() - 0.5) * 22, o.z0, o.z1); this.effects.arc(o.x0, 0.3 + this.rng() * 1.4, z, 0.3, 2); }
    if (!zoo.generator.rest && dt && Math.hypot(GENERATOR.x - p.x, GENERATOR.z - p.z) < 20 && this.rng() < dt * 1.2) this.effects.arc(GENERATOR.x + 1, 1.1, GENERATOR.z + 0.4, 0.35, 3);
    this.bend();
    this.showFlying(dt);
  }

  /** The nearest ones in the high grass push it aside, whoever they are. */
  private bend(): void {
    const { zombies, player: p } = this.world, list = zombies.filter((z) => (z.height ?? 0) < 0.6 && inGrass(z.x, z.z) && Math.hypot(z.x - p.x, z.z - p.z) < 34).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
    for (let i = 0; i < MOST_BODIES; i++) {
      const v = bodies.value[i], z = i ? list[i - 1] : null;
      if (!i) v.set(p.x, p.z, 0.45, 1); else if (z) v.set(z.x, z.z, ZOMBIES[z.kind].radius + 0.25, 1); else v.w = 0;
    }
  }

  private showFlying(dt: number): void {
    const { flying } = this.world;
    for (const [id, m] of this.flying) if (!flying.some((o) => o.id === id)) { m.removeFromParent(); this.flying.delete(id); }
    for (const o of flying) {
      if (o.kind !== 'junk') continue;
      let m = this.flying.get(o.id);
      if (!m) { m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.11, 1), new THREE.MeshStandardMaterial({ color: [0x3a2616, 0x6a5a48, 0x7a1c12][o.id % 3], roughness: 0.9 })); m.scale.set(1, 0.7, 1.25); m.castShadow = true; this.root.add(m); this.flying.set(o.id, m); }
      m.position.set(o.x, this.floor(o.x, o.z) + 1.05 + Math.min(1.9, o.left * 0.16), o.z); m.rotation.x += dt * 11; m.rotation.y += dt * 7;
    }
  }
}
