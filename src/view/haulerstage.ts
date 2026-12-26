import * as THREE from 'three';
import { Kit, softDisc, spill } from '../assets/kit';
import { makeGate } from '../assets/props';
import { HAULER_DEATH, HAULER_ENTRANCE, type HaulerAct, type HaulerPhase, type Lot } from '../data/hauler';
import { clamp, lerp } from '../sim/math';
import type { GameEvent, World } from '../sim/world';
import type { Effects } from './effects';

export interface HaulerPose {
  x: number; y: number; z: number; heading: number; speed: number; gait: number;
  act: HaulerAct | 'enter'; phase: HaulerPhase; t: number;
  /** Where a throw goes. */
  aim: { x: number; z: number };
  /** Where each limb of a burst points. */
  ways: readonly number[];
  anger: number;
  /** Seconds since it died, or -1. */
  dead: number;
  frozen: boolean; electric: boolean; burning: boolean;
  /** 0 to 1, just after it was hit. */
  hurt: number;
  health: number;
}
export interface FlyingLimb { id: number; x: number; y: number; z: number; heading: number; spin: number; glow: boolean; age: number }
/** What draws him, see hauler.ts in this folder. */
export interface HaulerLook {
  readonly root: THREE.Object3D;
  /** Where limbs broke through his skin in the last `pose`. */
  readonly popped?: readonly THREE.Vector3[];
  pose(dt: number, b: HaulerPose, time: number): void;
  fly(limbs: readonly FlyingLimb[]): void;
  /** A limb that has landed stays there for a while. */
  drop(limb: { id?: number; x: number; z: number; heading: number; glow: boolean }): void;
  crown(): THREE.Vector3;
  foot(side: 'L' | 'R'): THREE.Vector3;
  hand(): THREE.Vector3;
  dispose?(): void;
}

/** Metres the view is away, with him close by and at his farthest, and how far the player may be from its middle. */
const VIEW = { near: 24, far: 29, wide: 9, deep: 4.6, /** Seconds it stays on what is left of him. */ lingers: 1.4 };
const GREEN = 0x5cff3a;
/** Seconds a gate takes to slide. */
const SLIDES = 1.1;

/** A rolling gate of steel bars, as tall as a man. */
export function gate({ x, z0, z1 }: Lot['way']): THREE.Group {
  const k = new Kit(), long = z1 - z0, steel = 0x3a4246, m = { mat: 'metal' } as const;
  for (const y of [0.18, 1.02, 1.86]) k.box(0.09, 0.09, long, 0, y, 0, steel, m);
  for (let z = -long / 2; z <= long / 2 + 0.01; z += long / Math.round(long / 0.22)) k.box(0.045, 1.76, 0.045, 0, 1, z, steel, m);
  for (const z of [-long / 2 + 0.04, 0, long / 2 - 0.04]) k.box(0.1, 1.9, 0.1, 0, 1, z, 0x2c3336, m);
  k.box(0.03, 0.55, 1.5, 0.07, 1.25, 0, 0x8a2a1c, m);
  const g = k.build();
  g.position.set(x, 0, (z0 + z1) / 2);
  g.traverse((o) => { o.castShadow = true; });
  return g;
}

/** Draws the fight in the parking lot: its gates, the trucker, his limbs in the air, and what they do to the ground. */
export class HaulerStage {
  private readonly group = new THREE.Group();
  private body: HaulerLook | null = null;
  private world!: World;
  private way: THREE.Object3D | null = null;
  private exit: THREE.Object3D | null = null;
  private out: THREE.Object3D | null = null;
  /** 0 open, 1 shut. */
  private shutWay = 0;
  private shutExit = 1;
  private shade: THREE.Mesh | null = null;
  private halo: THREE.Mesh | null = null;
  private readonly spots: THREE.Mesh[] = [];
  private flash = 0;
  shake = 0;
  private heave = 0;
  private heaved = 9;
  /** 0 while the view follows the player, 1 while it holds both of them. */
  held = 0;
  private apart = 0;
  private readonly at = new THREE.Vector3();
  private readonly plane = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);

  constructor(scene: THREE.Scene, private readonly effects: Effects, private readonly make: () => HaulerLook) { scene.add(this.group); }

  reset(world: World): void {
    this.world = world;
    this.body?.dispose?.();
    this.group.clear();
    this.spots.length = 0;
    this.body = this.way = this.exit = this.out = this.shade = this.halo = null;
    this.held = this.shake = this.heave = this.flash = this.apart = 0; this.heaved = 9;
    const { lot } = world.level;
    if (!lot) return;
    this.shutWay = world.gates.way ? 1 : 0; this.shutExit = 1;
    this.way = gate(lot.way); this.exit = gate(lot.exit);
    // Made with the level, because it takes too long to do so in the middle of the fight.
    this.body = this.make();
    this.body.root.visible = false;
    this.shade = new THREE.Mesh(this.plane, new THREE.MeshBasicMaterial({ map: softDisc(), color: 0x000000, transparent: true, opacity: 0, depthWrite: false }));
    this.halo = this.light();
    this.group.add(this.way, this.exit, this.body.root, this.shade, this.halo);
    this.slide(0);
  }

  /** A patch of green light on the ground. */
  private light(): THREE.Mesh {
    const m = new THREE.Mesh(this.plane, spill(GREEN, 1).clone());
    m.visible = false;
    return m;
  }

  /** What has to be on the graphics card before the fight. */
  rare(): THREE.Object3D[] {
    if (!this.body) return [];
    this.body.root.visible = true;
    return [this.body.root];
  }

  crown(): THREE.Vector3 {
    const h = this.world.hauler!;
    return this.body?.root.visible ? this.body.crown() : this.at.set(h.x, h.y + 4.6, h.z);
  }
  /** Where his bar stands: clear of the arms that grow from his shoulders, and steady while his head rolls. */
  brow(): THREE.Vector3 { const h = this.world.hauler!; return this.at.set(h.x, h.y + 5.5, h.z); }
  /** The ways a current takes through him. */
  wires(): THREE.Vector3[][] {
    const h = this.world.hauler!, v = (side: number, y: number) => new THREE.Vector3(h.x + Math.cos(h.heading) * side, y, h.z - Math.sin(h.heading) * side);
    const top = this.crown().clone().setY(3.9), l = v(0.5, 0.1), r = v(-0.5, 0.1), hips = v(0, 2), chest = v(0, 3);
    return [[l, hips, chest, top], [r, hips, chest, v(1.2, 2.2)], [v(-1.2, 2.2), chest, v(1.2, 2.4)], [top, chest, hips, l]];
  }

  // ---- what happens

  handle(e: GameEvent): void {
    const { effects, world } = this, h = world.hauler;
    switch (e.type) {
      case 'haulerLands':
        for (let i = 0; i < 7; i++) effects.tremor(e.x + Math.sin(i * 0.9) * (i ? 2.4 : 0), e.z + Math.cos(i * 0.9) * (i ? 2.4 : 0), 1);
        effects.slam(e.x, e.z, 2.4);
        this.jolt(1.05); this.stomp(0.6);
        break;
      case 'haulerRoar': this.jolt(e.why === 'charge' ? 0.3 : 0.5); for (let i = 0; i < 3; i++) effects.dust(e.x + (i - 1) * 1.5, e.z + 0.5, 1.4); break;
      case 'haulerStep': {
        const p = this.body?.root.visible ? this.body.foot(e.side) : this.at.set(e.x, 0, e.z);
        effects.dust(p.x, p.z, 0.7 + e.force);
        this.jolt(0.05 + e.force * 0.17);
        this.stomp(0.02 + e.force * 0.09);
        break;
      }
      case 'haulerHit':
        if (e.act === 'swing') this.jolt(0.18);
        if (e.act === 'charge') { this.jolt(0.5); effects.dust(e.x, e.z, 2); }
        if (e.act === 'reel') { effects.slam(e.x + Math.sin(h!.heading) * 1.4, e.z + Math.cos(h!.heading) * 1.4, 1.5); this.jolt(0.7); this.stomp(0.25); }
        break;
      case 'limbTorn': {
        const at = this.hand();
        for (let i = 0; i < 6; i++) effects.spurt(at.x, at.y, at.z, h!.heading + (i - 2.5) * 0.9, 0.8);
        effects.meatFrom(at.x, at.y, at.z, h!.heading, Math.PI, 9, 3.5);
        this.jolt(0.14);
        break;
      }
      case 'limbLands':
        this.body?.drop(e);
        effects.wound(e.x, 0.3, e.z, e.heading, 1); effects.meatFrom(e.x, 0.3, e.z, e.heading, 1.4, e.glow ? 4 : 8, 2.6);
        if (e.glow) effects.splash(e.x, 0.3, e.z, e.heading, 2, 8, 2, 0x7fd832);
        effects.stain(e.x, e.z, 0.6);
        break;
      case 'limbStrikes':
        effects.wound(e.x, 1.2, e.z, e.heading, 1.5); effects.meatFrom(e.x, 1.2, e.z, e.heading, 1, 14, 4);
        if (e.glow) effects.splash(e.x, 1.2, e.z, e.heading, 1.5, 12, 3, 0x7fd832);
        this.jolt(0.45);
        break;
      case 'burstLaunch':
        for (const l of h!.limbs) if (l.glow && l.age < 0.05) { effects.spurt(l.x, l.y, l.z, l.heading, 0.9); effects.splash(l.x, l.y, l.z, l.heading, 0.6, 5, 4, 0x7fd832); }
        effects.ring(e.x, e.z, 5, GREEN);
        this.jolt(0.75); this.stomp(0.25);
        break;
      case 'zombieHit':
        if (h?.zombie.id !== e.id) break;
        this.flash = Math.max(this.flash, 1);
        if (e.bullet || e.damage < 25) break;
        this.flash = 2;
        for (let i = 0; i < 5; i++) effects.spurt(e.x, 2 + i * 0.3, e.z, e.heading + (i - 2) * 0.7, clamp(e.damage / 130, 0.4, 1.2));
        this.jolt(0.2);
        break;
      case 'haulerDied': effects.label(`+${e.xp} XP`, e.x, 4.9, e.z, '#ffd84a'); this.jolt(0.7); break;
      case 'haulerFell':
        for (let i = 0; i < 6; i++) effects.tremor(e.x + Math.sin(i * 1.05) * 1.8, e.z + Math.cos(i * 1.05) * 1.8, 0.8);
        // Blood and meat, but no smoke: the heap he has become has to be seen.
        effects.gore(e.x, e.z, 3.4, 0x8c0f08, 0x3a0503, [0x4a100c, 0x2e0705, 0x5a1f16]);
        for (let i = 0; i < 10; i++) effects.spurt(e.x + Math.sin(i * 0.63) * 1.2, 0.8, e.z + Math.cos(i * 0.63) * 1.2, i * 0.63, 1);
        effects.meatFrom(e.x, 1.2, e.z, 0, Math.PI, 60, 7); effects.pool(e.x, e.z, 3.6); effects.pool(e.x + 1.4, e.z + 0.9, 2.4);
        this.jolt(1); this.stomp(0.5);
        break;
      case 'lotOpens': {
        const { exit } = world.level.lot!;
        this.out = makeGate({ x: exit.x, z0: exit.z0 + 0.3, z1: exit.z1 - 0.3, sign: 'EXIT' }, () => 0);
        this.group.add(this.out);
        break;
      }
    }
  }

  private jolt(force: number): void { this.shake = Math.max(this.shake, force); }
  private stomp(metres: number): void { if (metres < this.heave * Math.exp(-this.heaved * 7)) return; this.heave = metres; this.heaved = 0; }
  /** Metres the whole view is lowered by the last heavy step. */
  sink(): number { return -this.heave * Math.exp(-this.heaved * 7) * Math.sin(this.heaved * 24); }
  private hand(): THREE.Vector3 { const h = this.world.hauler!; return this.body?.root.visible ? this.body.hand() : this.at.set(h.x, 2.8, h.z); }

  // ---- each frame

  update(dt: number, time: number): void {
    const { world, body } = this, { lot } = world.level, h = world.hauler;
    this.heaved += dt;
    if (!lot || !body) return;
    this.slide(dt);
    this.flash = Math.max(0, this.flash - dt * 6);
    const watched = h && !world.player.dead && (h.alive || h.deadFor < HAULER_DEATH.still + VIEW.lingers) ? 1 : 0;
    this.held += clamp(watched - this.held, -dt * 0.6, dt * 0.9);
    if (h) { const d = Math.hypot(h.x - world.player.x, h.z - world.player.z); this.apart += (clamp((d - 6) / 14, 0, 1) - this.apart) * (1 - Math.exp(-2 * dt)); }
    this.shadow(lot);
    this.shine(time);
    if (!h) return;
    const shown = h.phase !== 'enter' || h.time >= HAULER_ENTRANCE.shadow, { active } = h.zombie.ailing;
    body.root.visible = shown;
    if (!shown || dt <= 0) return;
    body.pose(dt, {
      x: h.x, y: h.y, z: h.z, heading: h.heading, speed: h.speed, gait: h.gait, act: h.act, phase: h.actPhase, t: h.t, aim: h.aim, ways: h.ways, anger: h.anger, dead: h.deadFor,
      frozen: !!active.ice, electric: !!active.electric, burning: !!active.fire, hurt: this.flash, health: h.share,
    }, time);
    for (const p of body.popped ?? []) {
      const away = Math.atan2(p.x - h.x, p.z - h.z);
      this.effects.spurt(p.x, p.y, p.z, away, 0.55);
      this.effects.meatFrom(p.x, p.y, p.z, away, 0.8, 3, 3);
    }
    body.fly(h.limbs);
  }

  private slide(dt: number): void {
    const { gates, level } = this.world, { way, exit } = level.lot!;
    const go = (is: number, shut: boolean) => is + clamp((shut ? 1 : 0) - is, -dt / SLIDES, dt / SLIDES), ease = (t: number) => t * t * (3 - 2 * t);
    const was = this.shutWay;
    this.shutWay = go(was, !!gates.way); this.shutExit = go(this.shutExit, !!gates.exit);
    if (was < 1 && this.shutWay === 1) this.jolt(0.2);
    // They roll along behind the fence, and along the wall.
    this.way!.position.set(way.x + 0.25, 0, (way.z0 + way.z1) / 2 - (way.z1 - way.z0) * (1 - ease(this.shutWay)));
    this.exit!.position.set(exit.x + 0.25, 0, (exit.z0 + exit.z1) / 2 - (exit.z1 - exit.z0) * (1 - ease(this.shutExit)));
  }

  /** What is coming down shows on the ground first. */
  private shadow(lot: Lot): void {
    const h = this.world.hauler, { shadow, air } = HAULER_ENTRANCE, coming = h?.phase === 'enter' && h.actPhase === 'windup', k = h ? clamp(h.time / (shadow + air), 0, 1) : 0;
    this.shade!.visible = coming;
    if (!coming) return;
    this.shade!.position.set(lot.x, 0.05, lot.z);
    this.shade!.scale.setScalar(lerp(7, 3.2, k));
    (this.shade!.material as THREE.MeshBasicMaterial).opacity = 0.25 + 0.6 * k;
  }

  /** Whatever glows lights up the ground. */
  private shine(time: number): void {
    const h = this.world.hauler, halo = this.halo!, glowing = h ? h.limbs.filter((l) => l.glow) : [], k = h?.spasm ? h.t : 0;
    halo.visible = k > 0.05;
    if (halo.visible) {
      halo.position.set(h!.x, 0.06, h!.z);
      halo.scale.setScalar(2.5 + k * 3 + Math.sin(time * 23) * 0.25);
      (halo.material as THREE.MeshBasicMaterial).opacity = 0.7 * k;
    }
    while (this.spots.length < glowing.length) { const m = this.light(); this.spots.push(m); this.group.add(m); }
    this.spots.forEach((m, i) => {
      const l = glowing[i];
      m.visible = !!l;
      if (!l) return;
      m.position.set(l.x, 0.065, l.z);
      m.rotation.y = l.heading;
      m.scale.set(0.8, 1, 1.5);
    });
  }

  /** Metres from the camera to the middle of the picture. */
  distance(usual: number): number { return lerp(usual, lerp(VIEW.near, VIEW.far, this.apart), this.eased); }
  private get eased(): number { return this.held * this.held * (3 - 2 * this.held); }

  /** Where the middle of the picture should be: between the two, and never far from the player. */
  focus(x: number, z: number): { x: number; z: number } {
    const { hauler: h, player: p } = this.world;
    if (!h || this.held <= 0) return { x, z };
    const close = h.phase === 'fight' ? 0.5 : 0.62;
    return { x: lerp(x, p.x + clamp((h.x - p.x) * close, -VIEW.wide, VIEW.wide), this.eased), z: lerp(z, p.z + clamp((h.z - p.z) * close, -VIEW.deep, VIEW.deep), this.eased) };
  }
}

/** Boxes in the shape of him, for a copy of the game without the models. */
export class PlainHauler implements HaulerLook {
  readonly root = new THREE.Group();
  private readonly man: THREE.Group;
  private readonly limbs = new Map<number, THREE.Object3D>();
  private readonly lying: THREE.Object3D[] = [];
  constructor() {
    const k = new Kit().box(1.5, 1.6, 0.9, 0, 2.7, 0, 0x7a2f26).box(0.55, 1.9, 0.6, 0.4, 0.95, 0, 0x33455c).box(0.55, 1.9, 0.6, -0.4, 0.95, 0, 0x33455c).box(0.6, 0.6, 0.6, 0, 3.85, 0.1, 0x7d8a68);
    for (const [x, y, z, a] of [[1, 2.6, 0.3, 0.3], [-1, 2.6, 0.3, -0.3], [0.9, 3.4, -0.3, 1.2], [-0.8, 1.9, 0.4, -1], [0.2, 2.4, 0.9, 0.2]]) k.box(0.3, 1.5, 0.3, x, y, z, 0x7d8a68, { rz: a });
    this.man = k.build();
    this.root.add(this.man);
  }
  private readonly p = { x: 0, y: 0, z: 0, heading: 0 };
  pose(_dt: number, b: HaulerPose, time: number): void {
    Object.assign(this.p, { x: b.x, y: b.y, z: b.z, heading: b.heading });
    this.man.position.set(b.x, b.y, b.z);
    this.man.rotation.set(b.dead > HAULER_DEATH.falls ? 0 : b.speed * 0.03, b.heading, b.act === 'burst' && b.phase === 'windup' ? Math.sin(time * 60) * 0.08 : 0);
    this.man.scale.setScalar(1);
    if (b.dead >= 0) this.man.scale.set(1 + Math.min(b.dead, 5) * 0.2, lerp(1, 0.45, clamp(b.dead / HAULER_DEATH.falls, 0, 1)), 1 + Math.min(b.dead, 5) * 0.3);
  }
  private limb(glow: boolean): THREE.Object3D { return glow ? new Kit().glowBox(0.24, 0.24, 1.7, 0, 0, 0, GREEN).build() : new Kit().box(0.26, 0.26, 1.7, 0, 0, 0, 0x7d8a68).build(); }
  fly(limbs: readonly FlyingLimb[]): void {
    const there = new Set(limbs.map((l) => l.id));
    for (const [id, o] of this.limbs) if (!there.has(id)) { this.root.remove(o); this.limbs.delete(id); }
    for (const l of limbs) {
      let o = this.limbs.get(l.id);
      if (!o) { this.limbs.set(l.id, (o = this.limb(l.glow))); this.root.add(o); }
      o.position.set(l.x, l.y, l.z); o.rotation.set(l.spin, l.heading, 0, 'YXZ');
    }
  }
  drop({ x, z, heading, glow }: { x: number; z: number; heading: number; glow: boolean }): void {
    const o = this.limb(glow);
    o.position.set(x, 0.14, z); o.rotation.y = heading;
    this.lying.push(o); this.root.add(o);
    if (this.lying.length > 24) this.root.remove(this.lying.shift()!);
  }
  crown(): THREE.Vector3 { return new THREE.Vector3(this.p.x, this.p.y + 4.6, this.p.z); }
  foot(side: 'L' | 'R'): THREE.Vector3 { const s = side === 'L' ? 0.4 : -0.4; return new THREE.Vector3(this.p.x + Math.cos(this.p.heading) * s, 0, this.p.z - Math.sin(this.p.heading) * s); }
  hand(): THREE.Vector3 { return new THREE.Vector3(this.p.x + Math.sin(this.p.heading) * 0.9, 2.9, this.p.z + Math.cos(this.p.heading) * 0.9); }
}
