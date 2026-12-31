import * as THREE from 'three';
import { ACTS, ATTACKS, BOSS, HEADS, type HeadAct, type HeadId, type HeadPhase } from '../data/boss';
import { CAR_LOOKS, LANES } from '../data/bridge';
import { explosive } from '../data/props';
import { bridgeCar, bridgeEnd, bridgeSection } from '../assets/bridge';
import { makeProp } from '../assets/props';
import { clamp, lerp, makeRng } from '../sim/math';
import type { GameEvent, World, Zombie } from '../sim/world';
import type { Effects } from './effects';
import { BossBody, type BossPose } from './colossus';

/** How the view shows the fight: what is left of the bridge ahead matters more than the player. Metres. */
export const BOSS_VIEW = {
  distance: 27,
  /** From its front feet to the middle of the picture. They stand right at the left edge, and the rest of it never fits. */
  ahead: 13,
  /** The player is never farther than this from the middle. */
  reach: 5,
  /** The middle of the picture, down from the middle of the bridge. */
  down: 0.9,
};
/** Seconds the view stays on the body before it goes back to the player. */
const LINGERS = 1.6;
/** Seconds a neck goes on bleeding. */
const BLEEDS = 7;

interface Drawn { model: THREE.Object3D; look: string; tall: number }

/** Draws the bridge as it grows, the cars on it, and the boss with all the weight it has. */
export class BossStage {
  private readonly group = new THREE.Group();
  private readonly sections = new Map<number, THREE.Object3D>();
  private readonly cars = new Map<number, Drawn>();
  private readonly crates = new Map<number, THREE.Object3D>();
  private flat: THREE.Object3D[] = [];
  private end: THREE.Object3D | null = null;
  private body: BossBody | null = null;
  private world!: World;
  private readonly flash: Record<HeadId, number> = { top: 0, middle: 0, bottom: 0 };
  private readonly since: Partial<Record<HeadId, number>> = {};
  /** How the camera is thrown about: a jolt that never rests, and a heave down and back up under a heavy step. */
  shake = 0;
  private heave = 0;
  private heaved = 9;
  /** 0 while the view follows the player, 1 while it holds the boss and the bridge. */
  held = 0;
  private readonly at = new THREE.Vector3();

  /** `fires` is every place in the level that burns. Those of the bridge come and go with its pieces. */
  constructor(scene: THREE.Scene, private readonly effects: Effects, private readonly fires: unknown[]) { scene.add(this.group); }

  /** The far bank takes the place of the forest's ground, so the level has to be built again. */
  get spoiled(): boolean { return !!this.end; }

  reset(world: World): void {
    this.world = world;
    for (const o of [...this.sections.values(), ...(this.end ? [this.end] : [])]) this.dowse(o);
    this.group.clear();
    for (const map of [this.sections, this.cars, this.crates]) map.clear();
    this.flat = []; this.end = null; this.body = null;
    this.held = this.shake = this.heave = 0; this.heaved = 9;
    for (const id of HEADS) { this.flash[id] = 0; delete this.since[id]; }
    // Made with the level, because it takes too long to do so in the middle of the bridge.
    if (world.span) { this.body = new BossBody(makeRng(31)); this.body.root.visible = false; this.group.add(this.body.root); }
  }

  /** What has to be on the graphics card before the fight. Everything is drawn once, wherever the camera looks. */
  rare(): THREE.Object3D[] {
    if (!this.body) return [];
    this.body.root.visible = true;
    // Which cars stand on the bridge is luck, and one that is made only when it comes stops the fight for a third of a second.
    const cars = new THREE.Group().add(...CAR_LOOKS.flatMap(({ id }) => [bridgeCar(id), bridgeCar(id, true)]));
    this.group.add(cars);
    return [this.body.root, cars];
  }

  // ---- where things are

  private headOf(z: Zombie): HeadId | null { return this.world.boss?.headOf(z)?.id ?? null; }
  /** Above a head, where its bars go. */
  crown(z: Zombie): THREE.Vector3 {
    const id = this.headOf(z);
    return id && this.body?.root.visible ? this.body.crown(id) : this.at.set(z.x, 3.4, z.z);
  }
  private mouth(id: HeadId): THREE.Vector3 {
    const h = this.world.boss!.heads.find((o) => o.id === id)!;
    return this.body?.root.visible ? this.body.mouth(id) : this.at.set(h.zombie.x + 1.8, 1.7, h.zombie.z);
  }
  private neck(id: HeadId): THREE.Vector3 {
    const { boss } = this.world;
    return new THREE.Vector3(boss!.x + BOSS.chest + 1.6, 2, boss!.z + LANES[HEADS.indexOf(id)] * 0.8);
  }
  /** The way a current takes through a head. */
  wires(z: Zombie): THREE.Vector3[][] {
    const id = this.headOf(z);
    if (!id) return [];
    const crown = this.crown(z).clone(), mouth = this.mouth(id).clone(), neck = this.neck(id), low = new THREE.Vector3(z.x, 1.5, z.z);
    crown.y -= 0.5;
    return [[neck, crown, mouth], [neck, low, mouth], [mouth, crown, low], [neck.clone().setY(3), crown, low]];
  }

  // ---- what happens

  handle(e: GameEvent): void {
    const { effects, world } = this, boss = world.boss;
    switch (e.type) {
      case 'bossRoar':
        this.jolt(e.why === 'enter' ? 0.55 : 0.42);
        for (let i = 0; i < 3; i++) effects.tremor(e.x + i * 2 - 1, e.z + (i - 1) * 4, 0.3);
        break;
      case 'bossStep': {
        const p = this.body?.root.visible ? this.body.foot(e.side) : this.at.set(e.x, 0, e.z);
        effects.tremor(p.x, p.z, e.force);
        this.jolt(0.13 + e.force * 0.2);
        this.stomp(0.1 + e.force * 0.2);
        break;
      }
      case 'bossHit':
        if (e.act === 'strike') { effects.tremor(e.x, e.z, 0.8); effects.slam(e.x, e.z, 1.5); this.jolt(0.5); this.stomp(0.24); }
        else if (e.act === 'chomp') { effects.dust(e.x, e.z, 1.5); this.jolt(0.16); }
        else if (e.act === 'flip') this.jolt(0.3);
        break;
      case 'acidLands': effects.splatter(e.x, e.z, e.radius); this.jolt(0.2); break;
      case 'carFlipped': effects.slam(e.x, e.z, 1); effects.scrape(e.x, 0.4, e.z, 9, 26); this.jolt(0.34); break;
      case 'carBounced': effects.slam(e.x, e.z, 1); effects.scrape(e.x, 0.15, e.z, 14, 20); this.jolt(clamp(0.36 - Math.abs(e.x - world.player.x) * 0.015, 0, 0.3)); break;
      case 'carCrushed': {
        const car = this.cars.get(e.id), look = car?.look ?? CAR_LOOKS[0].id, flat = bridgeCar(look, true);
        if (car) { this.group.remove(car.model); this.cars.delete(e.id); }
        flat.position.set(e.x, 0, e.z);
        this.flat.push(flat); this.group.add(flat);
        effects.slam(e.x, e.z, 1.4); effects.scrape(e.x, 0.5, e.z, 6, 30); this.jolt(0.35);
        break;
      }
      case 'smashed': {
        const crate = this.crates.get(e.id);
        if (crate) { this.group.remove(crate); this.crates.delete(e.id); }
        for (let i = 0; i < 6; i++) effects.impact(e.x, 0.3 + i * 0.15, e.z, i % 2 ? 1 : 0.6, (i - 2.5) * 0.3, 'wood', false);
        break;
      }
      case 'zombieHit': {
        const h = boss?.heads.find((o) => o.zombie.id === e.id);
        if (!h) break;
        // A blast throws the head back for longer, and tears meat off it.
        this.flash[h.id] = Math.max(this.flash[h.id], 1);
        if (e.bullet || e.damage < 25) break;
        const at = this.crown(h.zombie).clone(), force = clamp(e.damage / 130, 0.4, 1.2);
        this.flash[h.id] = 1.5 + force * 1.5;
        for (let i = 0; i < 5; i++) effects.spurt(at.x + 0.6, at.y - 0.7, at.z, e.heading + (i - 2) * 0.7, force);
        this.jolt(0.12 + force * 0.15);
        break;
      }
      case 'headBurst': {
        const at = this.body?.root.visible ? this.body.crown(e.head).clone() : new THREE.Vector3(e.x, 2.4, e.z);
        this.body?.burst(e.head);
        this.since[e.head] = 0;
        effects.headburst(at.x, Math.max(1.2, at.y - 1), at.z);
        effects.label(`+${e.xp} XP`, at.x, at.y + 1.2, at.z, '#ffd84a');
        this.jolt(0.8); this.stomp(0.3);
        break;
      }
      case 'bossDied': this.jolt(0.95); break;
      case 'bossFell':
        for (let i = 0; i < 9; i++) effects.tremor(e.x + 1 + (i % 3) * 3, e.z + (Math.floor(i / 3) - 1) * 5.5, 1);
        for (const lane of LANES) effects.slam(e.x + 7, e.z + lane, 1.6);
        this.jolt(1.05); this.stomp(0.6);
        break;
    }
  }

  private jolt(force: number): void { this.shake = Math.max(this.shake, force); }
  private stomp(metres: number): void { if (metres < this.heave * Math.exp(-this.heaved * 7)) return; this.heave = metres; this.heaved = 0; }
  /** Metres the whole view is lowered by the last heavy step. */
  sink(): number { return -this.heave * Math.exp(-this.heaved * 7) * Math.sin(this.heaved * 24); }

  // ---- each frame

  update(dt: number, time: number): void {
    const { world } = this, { span, boss } = world;
    this.heaved += dt;
    if (!span) return;
    this.build();
    this.drive();
    const hold = boss && !world.player.dead && (boss.deadFor < 0 || boss.deadFor < ATTACKS.acid.flight + 5.4 + LINGERS) ? 1 : 0;
    this.held += clamp(hold - this.held, -dt * 0.6, dt * (hold ? 0.7 : 0.6));
    const { body } = this;
    if (!boss || !body) return;
    for (const id of HEADS) this.flash[id] = Math.max(0, this.flash[id] - dt * 6);
    body.root.visible = true;
    if (dt > 0) body.pose(dt, this.poseOf(), time);
    this.bleed(dt);
    for (const h of boss.heads) if (h.act === 'vomit' && h.phase === 'hit' && Math.random() < dt * 60) this.effects.vomit(this.mouth(h.id), h.aim, ATTACKS.acid.flight);
  }

  private poseOf(): BossPose {
    const { boss } = this.world, { x, z, speed, gait, charging, deadFor, heads } = boss!;
    return {
      x, z, speed, charging, gait, dead: deadFor,
      heads: Object.fromEntries(heads.map((h) => {
        const act: HeadAct = h.act, phase: HeadPhase = h.phase, { active } = h.zombie.ailing;
        return [h.id, { act, phase, t: act === 'rest' ? 0 : clamp(h.time / ACTS[act][phase], 0, 1), aim: h.aim, frozen: !!active.ice, electric: !!active.electric, burning: !!active.fire, hurt: this.flash[h.id], health: clamp(h.zombie.health / h.zombie.fullHealth, 0, 1), dead: h.dead }];
      })) as BossPose['heads'],
    };
  }

  /** The stumps pump at first, and drip after. */
  private bleed(dt: number): void {
    for (const id of HEADS) {
      const age = this.since[id];
      if (age === undefined) continue;
      this.since[id] = age + dt;
      const beat = Math.max(0, Math.sin(age * 9)) ** 2, left = clamp(1 - age / BLEEDS, 0, 1), rate = age < BLEEDS ? 10 + 26 * beat * left : 2.5;
      if (Math.random() < dt * rate) { const at = this.mouth(id); this.effects.spurt(at.x, at.y, at.z, Math.PI / 2 + (Math.random() - 0.5) * 0.6, 0.12 + left * (0.3 + 0.7 * beat)); }
    }
  }

  private kindle(piece: THREE.Object3D): void { this.fires.push(...((piece.userData.fires as unknown[] | undefined) ?? [])); }
  private dowse(piece: THREE.Object3D): void {
    for (const f of (piece.userData.fires as unknown[] | undefined) ?? []) { const at = this.fires.indexOf(f); if (at >= 0) this.fires.splice(at, 1); }
  }

  private build(): void {
    const { world, group } = this, span = world.span!;
    const there = new Set(span.sections.map((s) => s.id));
    for (const s of span.sections) {
      // The first piece belongs to the level, see makeWoods().
      if (s.x === span.x || this.sections.has(s.id)) continue;
      const model = bridgeSection(s.kind, s.x, span.z);
      this.sections.set(s.id, model); group.add(model); this.kindle(model);
      break; // One a frame is soon enough, far out of view.
    }
    for (const [id, model] of this.sections) if (!there.has(id)) { group.remove(model); this.dowse(model); this.sections.delete(id); }
    // It takes a moment to make, which nobody notices while the body sways.
    if (span.end !== null && !this.end && world.boss!.deadFor > 1.2) { group.add((this.end = bridgeEnd(span.end, span.z))); this.kindle(this.end); }
    const crates = new Set<number>();
    for (const o of world.objects) {
      if (!o.loose || explosive(o.prop)) continue;
      crates.add(o.id);
      if (this.crates.has(o.id)) continue;
      const model = makeProp(o.prop, makeRng(o.id));
      model.position.set(o.x, 0, o.z);
      if (o.shape.kind === 'box') model.rotation.y = Math.atan2(o.shape.sin, o.shape.cos);
      this.crates.set(o.id, model); group.add(model);
    }
    for (const [id, model] of this.crates) if (!crates.has(id)) { group.remove(model); this.crates.delete(id); }
    const gone = (world.boss?.x ?? span.x) - 30;
    this.flat = this.flat.filter((o) => o.position.x > gone || (group.remove(o), false));
  }

  private drive(): void {
    const there = new Set<number>();
    for (const c of this.world.span!.cars) {
      there.add(c.id);
      let car = this.cars.get(c.id);
      if (!car) {
        car = { model: bridgeCar(c.look), look: c.look, tall: c.tall };
        this.cars.set(c.id, car); this.group.add(car.model);
      }
      const { model } = car, t = c.thrown;
      if (!t) { model.position.set(c.x, c.tall / 2, c.z); continue; }
      // End over end, resting on whichever corner is lowest.
      const turn = t.turn, low = (Math.abs(Math.sin(turn)) * c.long + Math.abs(Math.cos(turn)) * c.tall) / 2;
      model.position.set(c.x, t.y + low, c.z);
      model.rotation.set(Math.sin(t.age * 5 + c.id) * 0.14 * Math.min(1, t.age * 3), 0, -turn);
      if (Math.random() < 0.3) this.effects.dust(c.x - c.long / 2, c.z, 0.9);
    }
    for (const [id, car] of this.cars) if (!there.has(id)) { this.group.remove(car.model); this.cars.delete(id); }
  }

  /** Where the middle of the picture should be. */
  focus(x: number, z: number): { x: number; z: number } {
    const { boss, player: p } = this.world;
    if (!boss || this.held <= 0) return { x, z };
    const k = this.held * this.held * (3 - 2 * this.held);
    return { x: lerp(x, Math.max(boss.x + BOSS_VIEW.ahead, p.x - BOSS_VIEW.reach), k), z: lerp(z, boss.z + BOSS_VIEW.down, k) };
  }
}
