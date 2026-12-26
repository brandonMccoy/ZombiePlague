import * as THREE from 'three';
import { bridgeCar } from '../assets/bridge';
import { Kit, spill } from '../assets/kit';
import { shopSign } from '../assets/kit';
import { ATTENDANT, ATTENDANT_ATTACKS, ATTENDANT_DEATH, ATTENDANT_SCENE, type AttendantAct, type AttendantPhase, type Roof } from '../data/attendant';
import type { RoofCar } from '../sim/attendant';
import { angleDelta, clamp, lerp } from '../sim/math';
import type { GameEvent, World } from '../sim/world';
import type { Effects } from './effects';

/** Every height is measured from the floor of the roof. */
export interface AttendantPose {
  x: number; y: number; z: number; heading: number; speed: number; gait: number;
  act: AttendantAct; phase: AttendantPhase; t: number;
  /** Where he comes down, or where a car goes. */
  aim: { x: number; z: number };
  anger: number;
  /** Seconds since he died, or -1. */
  dead: number;
  frozen: boolean; electric: boolean; burning: boolean;
  /** 0 to 1, just after he was hit. */
  hurt: number;
  health: number;
  /** Seconds into the opening, or -1. */
  scene: number;
  /** The car he takes hold of, where it stood. */
  car: { id: number; x: number; z: number; heading: number; long: number } | null;
}
/** What draws him, see attendant.ts in this folder. */
export interface AttendantLook {
  readonly root: THREE.Object3D;
  /** Where he burst open in the last `pose`. */
  readonly popped?: readonly THREE.Vector3[];
  pose(dt: number, b: AttendantPose, time: number): void;
  crown(): THREE.Vector3;
  foot(side: 'L' | 'R'): THREE.Vector3;
  hand(side: 'L' | 'R'): THREE.Vector3;
  /** Where the car in his hands is, with its origin at its wheels. False if he holds none. */
  car(out: THREE.Matrix4): boolean;
  dispose?(): void;
}

/** Metres the view is away, with him close by and at his farthest, while he is still a man, and how far the player may be from its middle. */
const VIEW = { near: 25, far: 34, scene: 10.5, wide: 12, deep: 8, /** Seconds it stays on what is left of him. */ lingers: 1.4 };
const SLIDES = 1.1;
/** Craters that stay, and slabs that stand up round each. */
const CRATERS = 6;
const RED = 0xff3a1c;

/** A roller shutter of steel slats between two posts. */
function shutter({ x, z0, z1 }: Roof['way']): THREE.Group {
  const k = new Kit(), long = z1 - z0, m = { mat: 'metal' } as const;
  for (let y = 0.1; y < 2.2; y += 0.2) k.box(0.07, 0.17, long, 0, y, 0, y > 1.1 && y < 1.5 ? 0xb8902a : 0x59636a, m);
  for (const z of [-long / 2 + 0.05, long / 2 - 0.05]) k.box(0.14, 2.35, 0.14, 0, 1.17, z, 0x2c3336, m);
  const g = k.build();
  g.position.set(x, 0, (z0 + z1) / 2);
  g.traverse((o) => { o.castShadow = true; });
  return g;
}

/** Cracks running out from the middle of a black hollow. */
let cracks: THREE.Texture | undefined;
function cracked(): THREE.Texture {
  if (cracks) return cracks;
  const c = document.createElement('canvas'), n = 512, g = (c.width = c.height = n, c.getContext('2d')!), luck = (i: number) => { const s = Math.sin(i * 127.1) * 43758.5; return s - Math.floor(s); };
  g.translate(n / 2, n / 2);
  const hollow = g.createRadialGradient(0, 0, 0, 0, 0, n * 0.5);
  hollow.addColorStop(0, 'rgba(9,8,8,.95)'); hollow.addColorStop(0.3, 'rgba(14,13,13,.8)'); hollow.addColorStop(0.62, 'rgba(24,22,21,.36)'); hollow.addColorStop(1, 'rgba(24,22,21,0)');
  g.fillStyle = hollow; g.fillRect(-n / 2, -n / 2, n, n);
  g.lineCap = 'round';
  let i = 1;
  const run = (x: number, y: number, a: number, left: number, wide: number, forks: number) => {
    while (left > 0) {
      const step = 9 + luck(i++) * 16;
      a += (luck(i++) - 0.5) * 0.8;
      const nx = x + Math.cos(a) * step, ny = y + Math.sin(a) * step;
      for (const [w, style, off] of [[wide, 'rgba(5,4,4,.95)', 0], [wide * 0.3, 'rgba(150,146,138,.35)', wide * 0.6]] as const) { g.strokeStyle = style; g.lineWidth = Math.max(0.6, w); g.beginPath(); g.moveTo(x, y + off); g.lineTo(nx, ny + off); g.stroke(); }
      x = nx; y = ny; left -= step; wide *= 0.88;
      if (forks && luck(i++) < 0.3) run(x, y, a + (luck(i++) < 0.5 ? 0.8 : -0.8), left * 0.55, wide * 0.7, forks - 1);
    }
  };
  for (let k = 0; k < 13; k++) { const a = (k / 13) * 6.283 + luck(i++) * 0.35; run(Math.cos(a) * 26, Math.sin(a) * 26, a, n * (0.3 + luck(i++) * 0.17), 8, 2); }
  for (const r of [0.2, 0.33]) for (let k = 0; k < 9; k++) { const a = (k / 9) * 6.283 + luck(i++); run(Math.cos(a) * n * r, Math.sin(a) * n * r, a + Math.PI / 2, n * r * 0.55, 4, 0); }
  cracks = new THREE.CanvasTexture(c);
  cracks.colorSpace = THREE.SRGBColorSpace; cracks.anisotropy = 4;
  return cracks;
}

/** A shadow that is dark right up to its edge, so that its size can be read. */
let dark: THREE.Texture | undefined;
function shadowDisc(): THREE.Texture {
  if (dark) return dark;
  const c = document.createElement('canvas'), g = (c.width = c.height = 256, c.getContext('2d')!), fade = g.createRadialGradient(128, 128, 0, 128, 128, 127);
  fade.addColorStop(0, 'rgba(255,255,255,1)'); fade.addColorStop(0.86, 'rgba(255,255,255,.88)'); fade.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = fade; g.fillRect(0, 0, 256, 256);
  return (dark = new THREE.CanvasTexture(c));
}

/** Slabs of the floor, tipped up round where something heavy came down. Low enough to walk over. */
function slabs(radius: number, seed: number): THREE.Group {
  const k = new Kit(), luck = (i: number) => { const s = Math.sin((i + seed * 9) * 311.7) * 9631.3; return s - Math.floor(s); };
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * 6.283 + luck(i) * 0.3, r = radius * (0.34 + luck(i + 50) * 0.5), s = 0.35 + luck(i + 90) * 0.75 * (1 - r / radius / 1.4), grey = 0x4a4a48 + Math.floor(luck(i + 7) * 3) * 0x0a0a0a;
    k.box(s, 0.16, s * (0.6 + luck(i + 30) * 0.6), Math.sin(a) * r, 0.05, Math.cos(a) * r, grey, { ry: a, rx: -0.16 - luck(i + 60) * 0.3 });
  }
  const g = k.build();
  g.traverse((o) => { o.castShadow = o.receiveShadow = true; });
  return g;
}

interface CarView { id: number; look: string; outer: THREE.Group; inner: THREE.Object3D; tall: number; flat: boolean; held: THREE.Quaternion }

/** Draws the fight on the roof: its gate, the attendant, the cars he throws, the shadow under a leap, and the floor he breaks. */
export class AttendantStage {
  /** At the height of the roof, so that its floor is at 0. */
  private readonly group = new THREE.Group();
  private body: AttendantLook | null = null;
  private world!: World;
  private way: THREE.Object3D | null = null;
  private shutWay = 0;
  private shade!: THREE.Mesh;
  private edge!: THREE.Mesh;
  /** The rim of the shadow itself, which grows out to the line. */
  private rim!: THREE.Mesh;
  private readonly marks: THREE.Mesh[] = [];
  private readonly cars = new Map<number, CarView>();
  private craters: THREE.Object3D[] = [];
  private dug = 0;
  private flash = 0;
  shake = 0;
  private heave = 0;
  private heaved = 9;
  /** 0 while the view follows the player, 1 while it holds both of them. */
  held = 0;
  private apart = 0;
  /** 1 while there is only a man to look at. */
  private small = 1;
  private readonly at = new THREE.Vector3();
  private readonly spin = new THREE.Quaternion();
  private readonly m = new THREE.Matrix4();
  private readonly plane = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);

  constructor(scene: THREE.Scene, private readonly effects: Effects, private readonly base: (x: number, z: number) => number, private readonly make: () => AttendantLook) { scene.add(this.group); }

  reset(world: World): void {
    this.world = world;
    this.body?.dispose?.();
    this.group.clear();
    this.body = this.way = null;
    this.cars.clear(); this.craters = []; this.marks.length = 0;
    this.held = this.shake = this.heave = this.flash = this.apart = this.dug = 0; this.heaved = 9; this.small = 1;
    const { roof } = world.level;
    if (!roof) return;
    this.group.position.y = this.base(roof.x, roof.z);
    this.shutWay = world.gates.way ? 1 : 0;
    this.way = shutter(roof.way);
    this.body = this.make();
    this.body.root.visible = false;
    this.shade = this.disc(); this.edge = this.ring(); this.rim = this.ring();
    this.group.add(this.way, this.body.root, this.shade, this.edge, this.rim);
    for (const c of world.roofCars) this.park(c);
    this.slide(0);
  }

  private disc(): THREE.Mesh {
    const m = new THREE.Mesh(this.plane, new THREE.MeshBasicMaterial({ map: shadowDisc(), color: 0x000000, transparent: true, opacity: 0, depthWrite: false }));
    m.visible = false; m.renderOrder = 2;
    return m;
  }
  /** The line round the ground that is about to break. */
  private ring(): THREE.Mesh {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.965, 1, 72).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: RED, transparent: true, opacity: 0, depthWrite: false }));
    m.visible = false; m.renderOrder = 3;
    return m;
  }

  private park(c: RoofCar): CarView {
    const outer = new THREE.Group(), inner = bridgeCar(c.look);
    outer.add(inner);
    outer.traverse((o) => { o.castShadow = true; });
    const view: CarView = { id: c.id, look: c.look, outer, inner, tall: c.tall, flat: false, held: new THREE.Quaternion() };
    this.cars.set(c.id, view);
    this.group.add(outer);
    return view;
  }

  /** What has to be on the graphics card before the fight. */
  rare(): THREE.Object3D[] {
    if (!this.body) return [];
    const all = [this.body.root, this.shade, this.edge, this.rim];
    for (const o of all) o.visible = true;
    return all;
  }

  private get deck(): number { return this.group.position.y; }
  /** Where his bar stands. */
  brow(): THREE.Vector3 { const h = this.world.attendant!; return this.at.set(h.x, this.deck + h.y + (h.car ? 7.9 : 6.2), h.z); }
  /** The ways a current takes through him. */
  wires(): THREE.Vector3[][] {
    const h = this.world.attendant!, up = this.deck + h.y, c = Math.cos(h.heading), s = Math.sin(h.heading), v = (side: number, y: number, ahead: number) => new THREE.Vector3(h.x + c * side + s * ahead, up + y, h.z - s * side + c * ahead);
    const back = v(0, 4.4, -0.2), hips = v(0, 1.9, -1), l = v(1.6, 0.2, 1.1), r = v(-1.6, 0.2, 1.1);
    return [[l, v(1.6, 2.4, 0.7), back, hips], [r, v(-1.6, 2.4, 0.7), back, v(0, 3.4, 1)], [v(0.7, 0.1, -1), hips, back, v(1.6, 2.4, 0.7)], [v(-0.7, 0.1, -1), hips, back, r]];
  }

  // ---- what happens

  handle(e: GameEvent): void {
    const { effects, world } = this, h = world.attendant;
    switch (e.type) {
      case 'attendantScene':
        if (e.beat === 'bite') { effects.spurt(e.x, 1.6, e.z, 1, 0.5); effects.spurt(e.x, 1.6, e.z, 2.4, 0.4); }
        if (e.beat === 'skull') this.jolt(0.2);
        if (e.beat === 'grow') { this.jolt(0.35); this.stomp(0.1); effects.dust(e.x, e.z, 1.2); for (let i = 0; i < 4; i++) effects.spurt(e.x, 1.6 + i * 0.3, e.z, i * 1.6, 0.6); }
        if (e.beat === 'whole') { this.jolt(0.7); this.stomp(0.3); for (let i = 0; i < 5; i++) effects.dust(e.x + Math.sin(i * 1.26) * 1.8, e.z + Math.cos(i * 1.26) * 1.8, 1.6); }
        break;
      case 'attendantRoar': this.jolt(e.why === 'call' ? 0.45 : 0.6); for (let i = 0; i < 3; i++) effects.dust(e.x + (i - 1) * 1.8, e.z + 0.5, 1.5); break;
      case 'attendantStep': {
        const p = this.body?.root.visible ? this.body.foot(e.side) : this.at.set(e.x, 0, e.z);
        effects.dust(p.x, p.z, 0.8 + e.force);
        this.jolt(0.06 + e.force * 0.17); this.stomp(0.03 + e.force * 0.09);
        break;
      }
      case 'attendantHit':
        if (e.act === 'swipe') this.jolt(0.2);
        if (e.act === 'slam' && h) {
          const { ahead, radius } = ATTENDANT_ATTACKS.slam, x = e.x + Math.sin(h.heading) * ahead, z = e.z + Math.cos(h.heading) * ahead;
          for (let i = 0; i < 4; i++) effects.tremor(x + Math.sin(i * 1.57) * 1.1, z + Math.cos(i * 1.57) * 1.1, 0.8);
          this.crater(x, z, radius);
          this.jolt(0.7); this.stomp(0.3);
        }
        if (e.act === 'roll') this.jolt(0.6);
        if (e.act === 'reel') { effects.slam(e.x, e.z, 1.6); this.jolt(0.6); this.stomp(0.25); }
        break;
      case 'attendantLeap': for (let i = 0; i < 6; i++) effects.dust(e.x + Math.sin(i * 1.05) * 1.4, e.z + Math.cos(i * 1.05) * 1.4, 1.7); effects.tremor(e.x, e.z, 0.7); this.jolt(0.4); break;
      case 'attendantLands':
        for (let i = 0; i < 12; i++) { const r = i < 5 ? 1.4 : e.radius * 0.8, a = i * (i < 5 ? 1.26 : 0.9); effects.tremor(e.x + Math.sin(a) * r, e.z + Math.cos(a) * r, 1); }
        effects.slam(e.x, e.z, e.radius * 0.7); effects.ring(e.x, e.z, e.radius, 0xd8c9b0);
        this.crater(e.x, e.z, e.radius);
        this.jolt(1.1); this.stomp(0.65);
        break;
      case 'attendantRolls':
        effects.dust(e.x, e.z, e.bounce ? 2.4 : 1.2);
        if (e.bounce) { effects.tremor(e.x, e.z, 0.9); this.jolt(0.6); this.stomp(0.18); } else this.jolt(0.12);
        break;
      case 'carTaken': effects.dust(e.x, e.z, 1.6); this.jolt(0.2); break;
      case 'carThrown': this.jolt(0.25); break;
      case 'carLands':
        effects.slam(e.x, e.z, 1.7); effects.tremor(e.x, e.z, 0.8);
        for (let i = 0; i < 4; i++) effects.scrape(e.x, 0.3, e.z, Math.sin(i * 1.6) * 5, 6);
        this.jolt(0.7); this.stomp(0.2);
        break;
      case 'carFlattened': effects.scrape(e.x, 0.4, e.z, 2, 8); effects.dust(e.x, e.z, 1.6); this.jolt(0.35); break;
      case 'zombieHit':
        if (h?.zombie.id !== e.id) break;
        this.flash = Math.max(this.flash, 1);
        if (e.bullet || e.damage < 25) break;
        this.flash = 2;
        for (let i = 0; i < 5; i++) effects.spurt(e.x, 2.2 + i * 0.3, e.z, e.heading + (i - 2) * 0.7, clamp(e.damage / 130, 0.4, 1.2));
        this.jolt(0.2);
        break;
      case 'attendantDied': effects.label(`+${e.xp} XP`, e.x, 5.2, e.z, '#ffd84a'); this.jolt(0.7); break;
      case 'attendantFell': for (let i = 0; i < 6; i++) effects.tremor(e.x + Math.sin(i * 1.05) * 1.9, e.z + Math.cos(i * 1.05) * 1.9, 0.9); this.crater(e.x, e.z, 3, false); this.jolt(1); this.stomp(0.5); break;
      case 'attendantTears': {
        const a = h?.heading ?? 0, x = e.x + Math.sin(a) * 1.2, z = e.z + Math.cos(a) * 1.2;
        for (let i = 0; i < 9; i++) effects.spurt(x, 1.9, z, a + (i - 4) * 0.25, 1);
        effects.meatFrom(x, 1.8, z, a, 0.9, 40, 5); effects.pool(x + Math.sin(a), z + Math.cos(a), 2.8); effects.pool(e.x, e.z, 3.2);
        this.jolt(0.5);
        break;
      }
      case 'roofShuts': this.jolt(0.15); break;
      case 'roofOpens': this.open(world.level.roof!); break;
    }
  }

  /** The door of the stairhouse stands open, with a light over it. */
  private open({ door }: Roof): void {
    const k = new Kit().box(1.5, 2.25, 0.05, 0, 1.12, 0.02, 0x050607).box(0.07, 2.25, 1.35, 0.8, 1.12, 0.68, 0x5b6468, { mat: 'metal' }).glowBox(1.3, 0.32, 0.08, 0, 2.52, 0.08, 0x4fdf8b);
    // Arrows on the floor, like those of every other way out.
    for (const at of [2.2, 3.8, 5.4]) for (const side of [-1, 1]) k.glowBox(0.22, 0.02, 1.7, side * 0.6, 0.02, at, 0x2fae66, { ry: side * -0.75 });
    const inside = k.build(), sign = shopSign('EXIT', 0x4fdf8b, 'lit'), glow = new THREE.Mesh(this.plane, spill(0x3fd07c, 0.9));
    inside.position.set(door.x, 0, door.z); sign.position.set(door.x, 3.35, door.z + 0.2);
    glow.position.set(door.x, 0.05, door.z + 1.6); glow.scale.setScalar(3);
    this.group.add(inside, sign, glow);
  }

  /** `rubble` would lie on top of what comes out of him. */
  private crater(x: number, z: number, radius: number, rubble = true): void {
    const g = new THREE.Group(), n = this.dug++;
    const mark = new THREE.Mesh(this.plane, new THREE.MeshStandardMaterial({ map: cracked(), transparent: true, roughness: 0.95, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 - (n % CRATERS) }));
    mark.scale.setScalar(radius * 1.1); mark.rotation.y = n * 2.1; mark.position.y = 0.025 + (n % CRATERS) * 0.004; mark.receiveShadow = true;
    g.add(mark);
    if (rubble) g.add(slabs(radius, n % 5));
    g.position.set(x, 0, z);
    this.group.add(g);
    this.craters.push(g);
    if (this.craters.length <= CRATERS) return;
    const old = this.craters.shift()!;
    this.group.remove(old);
    old.traverse((o) => { if (o instanceof THREE.Mesh && o.geometry !== this.plane) o.geometry.dispose(); });
    (old.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.Material>).material.dispose();
  }

  private jolt(force: number): void { this.shake = Math.max(this.shake, force); }
  private stomp(metres: number): void { if (metres < this.heave * Math.exp(-this.heaved * 7)) return; this.heave = metres; this.heaved = 0; }
  /** Metres the whole view is lowered by the last heavy step. */
  sink(): number { return -this.heave * Math.exp(-this.heaved * 7) * Math.sin(this.heaved * 24); }

  // ---- each frame

  update(dt: number, time: number): void {
    const { world, body } = this, { roof } = world.level, h = world.attendant;
    this.heaved += dt;
    if (!roof || !body) return;
    this.slide(dt);
    this.flash = Math.max(0, this.flash - dt * 6);
    const watched = h && !world.player.dead && (h.alive || h.deadFor < ATTENDANT_DEATH.still + VIEW.lingers) ? 1 : 0;
    this.held += clamp(watched - this.held, -dt * 0.6, dt * (h && h.scene >= 0 ? 2 : 0.9));
    if (h) {
      const d = Math.hypot(h.x - world.player.x, h.z - world.player.z);
      this.apart += (clamp((d - 6) / 14 + h.y / 22, 0, 1) - this.apart) * (1 - Math.exp(-2 * dt));
      // Closer again for the end of him.
      const want = h.scene < 0 ? clamp((h.deadFor - 2) / 2, 0, 1) * 0.65 : 1 - clamp((h.scene - ATTENDANT_SCENE.knees) / (ATTENDANT_SCENE.whole - ATTENDANT_SCENE.knees), 0, 1);
      this.small += (want - this.small) * (1 - Math.exp(-(h.alive ? 4 : 1.8) * dt));
    }
    this.shadow(time);
    if (h) {
      const { active } = h.zombie.ailing, { car } = h;
      body.root.visible = true;
      if (dt > 0) body.pose(dt, {
        x: h.x, y: h.y, z: h.z, heading: h.heading, speed: h.speed, gait: h.gait, act: h.act, phase: h.actPhase, t: h.t, aim: h.aim, anger: h.anger, dead: h.deadFor, scene: h.scene,
        frozen: !!active.ice, electric: !!active.electric, burning: !!active.fire, hurt: this.flash, health: h.share,
        car: car && { id: car.id, x: car.shape.x, z: car.shape.z, heading: car.heading, long: car.long },
      }, time);
      for (const p of body.popped ?? []) {
        const away = Math.atan2(p.x - h.x, p.z - h.z);
        this.effects.spurt(p.x, p.y, p.z, away, 0.55);
        this.effects.meatFrom(p.x, p.y, p.z, away, 0.8, 3, 3);
      }
    }
    for (const c of world.roofCars) this.drawCar(c, this.cars.get(c.id) ?? this.park(c));
  }

  private drawCar(c: RoofCar, v: CarView): void {
    const { outer, inner, tall } = v;
    if (c.state === 'flat' && !v.flat) {
      v.flat = true;
      outer.remove(inner);
      v.inner = bridgeCar(c.look, true);
      v.inner.traverse((o) => { o.castShadow = true; });
      outer.add(v.inner);
    }
    outer.position.set(c.x, v.flat ? 0 : tall / 2, c.z);
    outer.rotation.set(0, c.heading, 0);
    if (c.state === 'held') {
      if (this.body!.car(this.m)) { this.m.decompose(outer.position, outer.quaternion, this.at); outer.position.add(this.at.set(0, tall / 2, 0).applyQuaternion(outer.quaternion)); } else outer.position.y = 5.6;
      v.held.copy(outer.quaternion);
    } else if (c.state === 'flying' || c.state === 'sliding') {
      // It turns lengthwise to the way it flies, and head over heels.
      outer.rotation.set(0, c.heading - Math.PI / 2, 0);
      if (c.state === 'sliding') return;
      const t = clamp(c.age / c.flight, 0, 1);
      outer.position.y = c.y + tall / 2;
      outer.quaternion.multiply(this.spin.setFromAxisAngle(this.at.set(0, 0, 1), -c.turn));
      if (t < 0.4) outer.quaternion.slerp(v.held, 1 - t / 0.4);
    }
  }

  private slide(dt: number): void {
    const { gates, level } = this.world, { way } = level.roof!, was = this.shutWay;
    this.shutWay = was + clamp((gates.way ? 1 : 0) - was, -dt / SLIDES, dt / SLIDES);
    if (was < 1 && this.shutWay === 1) this.jolt(0.2);
    const k = this.shutWay * this.shutWay * (3 - 2 * this.shutWay);
    this.way!.position.set(way.x, 0, (way.z0 + way.z1) / 2 - (way.z1 - way.z0) * 0.97 * (1 - k));
    this.way!.visible = this.shutWay > 0;
  }

  /** What is about to come down shows on the ground: him, as wide as the ground he will break by the time he lands, and every car in the air. */
  private shadow(time: number): void {
    const h = this.world.attendant, { radius, high } = ATTENDANT_ATTACKS.leap, up = !!h?.airborne, low = h ? 1 - clamp(h.y / high, 0, 1) : 0;
    this.shade.visible = this.edge.visible = this.rim.visible = up;
    if (h && up) {
      this.shade.position.set(h.aim.x, 0.09, h.aim.z);
      this.shade.scale.setScalar(h.shadow * 1.04);
      this.rim.position.set(h.aim.x, 0.1, h.aim.z); this.rim.scale.setScalar(h.shadow);
      (this.rim.material as THREE.MeshBasicMaterial).opacity = 0.35 + 0.45 * low;
      (this.shade.material as THREE.MeshBasicMaterial).opacity = 0.62 + 0.3 * low;
      this.edge.position.set(h.aim.x, 0.1, h.aim.z); this.edge.scale.setScalar(radius);
      (this.edge.material as THREE.MeshBasicMaterial).opacity = 0.45 + 0.3 * Math.sin(time * 16);
    }
    const flying = this.world.roofCars.filter((c) => c.state === 'flying');
    while (this.marks.length < flying.length * 2) { const m = this.marks.length % 2 ? this.ring() : this.disc(); this.marks.push(m); this.group.add(m); }
    this.marks.forEach((m, i) => {
      const c = flying[i >> 1], material = m.material as THREE.MeshBasicMaterial;
      m.visible = !!c;
      if (!c) return;
      const t = clamp(c.age / c.flight, 0, 1), wide = ATTENDANT_ATTACKS.throw.radius;
      m.position.set(c.to.x, 0.09 + (i % 2) * 0.01, c.to.z);
      m.scale.setScalar(i % 2 ? wide : wide * lerp(0.35, 1.02, t));
      material.opacity = i % 2 ? 0.6 : 0.5 + 0.4 * t;
    });
  }

  /** Metres from the camera to the middle of the picture. */
  distance(usual: number): number { return lerp(usual, lerp(lerp(VIEW.near, VIEW.far, this.apart), VIEW.scene, this.small), this.eased); }
  private get eased(): number { return this.held * this.held * (3 - 2 * this.held); }

  /** Where the middle of the picture should be: between the two, and never far from the player. While the opening plays it is on him. */
  focus(x: number, z: number): { x: number; z: number } {
    const { attendant: h, player: p } = this.world;
    if (!h || this.held <= 0) return { x, z };
    if (h.scene >= 0) return { x: lerp(x, h.x - 0.6, this.eased), z: lerp(z, h.z, this.eased) };
    const close = h.phase === 'fight' ? 0.5 : 0.85;
    return { x: lerp(x, p.x + clamp((h.x - p.x) * close, -VIEW.wide, VIEW.wide), this.eased), z: lerp(z, p.z + clamp((h.z - p.z) * close, -VIEW.deep, VIEW.deep), this.eased) };
  }
}

/** Boxes in the shape of him, for a copy of the game without the models. */
export class PlainAttendant implements AttendantLook {
  readonly root = new THREE.Group();
  private readonly man = new Kit().box(0.5, 0.75, 0.3, 0, 1.15, 0, 0xc9b23a).box(0.42, 0.8, 0.26, 0, 0.4, 0, 0x26303c).box(0.24, 0.26, 0.24, 0, 1.68, 0, 0xc99a7c).build();
  private readonly runner = new Kit().box(0.45, 0.75, 0.3, 0, 1.1, 0, 0x6b2f2a).box(0.4, 0.75, 0.26, 0, 0.38, 0, 0x3a3f36).box(0.24, 0.26, 0.24, 0, 1.62, 0, 0x7d8a68).build();
  private readonly beast = new THREE.Group();
  private readonly arms: THREE.Group[] = [];
  private readonly ball = new Kit().box(2.4, 2.4, 2.4, 0, 0, 0, 0x8a7a66).box(2.3, 2.3, 2.3, 0, 0, 0, 0x7a5a50, { rx: 0.78 }).build();
  private last!: AttendantPose;
  private turn = 0;
  constructor() {
    this.beast.add(new Kit().box(2.4, 2.2, 1.7, 0, 3.4, 0.1, 0x8a7a66, { rx: 0.5 }).box(1.4, 1.2, 1.2, 0, 2, -0.8, 0x26303c).box(0.7, 1.7, 0.8, 0.6, 0.85, -0.9, 0x26303c).box(0.7, 1.7, 0.8, -0.6, 0.85, -0.9, 0x26303c).box(0.7, 0.7, 0.8, 0, 3.7, 1.3, 0x7d8a68).build());
    for (const s of [1, -1]) {
      const arm = new THREE.Group();
      arm.add(new Kit().box(0.8, 3.6, 0.8, 0, -1.8, 0, 0x8a7a66).build());
      arm.position.set(s * 1.5, 3.6, 0.7);
      this.arms.push(arm); this.beast.add(arm);
    }
    this.root.add(this.man, this.runner, this.beast, this.ball);
  }
  pose(dt: number, b: AttendantPose): void {
    this.last = b;
    const { bite, shove, skull, knees, whole } = ATTENDANT_SCENE, s = b.scene, big = s < 0 ? 1 : clamp((s - knees) / (whole - knees), 0, 1), rolled = b.act === 'roll' && (b.phase === 'hit' || (b.phase === 'windup' && b.t > 0.6));
    this.man.visible = big < 0.3 && s >= 0; this.beast.visible = !this.man.visible && !rolled; this.ball.visible = rolled; this.runner.visible = s >= 0 || b.dead < 0;
    this.man.position.set(b.x, 0, b.z); this.man.rotation.y = b.heading;
    if (s >= 0) {
      const away = s < bite ? 11 * (1 - s / bite) + 0.5 : s < shove ? 0.5 : 0.5 + clamp((s - shove) / (skull - shove), 0, 1) * 1.4;
      this.runner.position.set(b.x - Math.sin(b.heading) * away, s > skull ? 0.15 : 0, b.z - Math.cos(b.heading) * away);
      this.runner.rotation.set(s > shove ? -Math.min(1.5, (s - shove) * 3) : 0, b.heading, 0);
    }
    this.beast.position.set(b.x, b.y, b.z); this.beast.rotation.set(0, b.heading, 0);
    this.beast.scale.setScalar(lerp(0.4, 1, big));
    if (b.dead > 0) this.beast.rotation.x = clamp((b.dead - 1.4) / 1.8, 0, 1) * 0.35;
    const k = b.phase === 'windup' ? b.t : b.phase === 'hit' ? 1 - b.t * 2 : 0, both = b.act === 'slam' || b.act === 'throw' || b.act === 'leap';
    this.arms.forEach((a, i) => { a.rotation.x = b.act === 'move' ? Math.sin((b.gait + i / 2) * 6.283) * 0.4 * clamp(b.speed / 3, 0, 1) : both || (b.act === 'swipe' && !i) ? -2.6 * k : 0; });
    if (rolled) { this.turn += (b.speed * dt) / ATTENDANT.ball; this.ball.position.set(b.x, ATTENDANT.ball, b.z); this.ball.rotation.set(this.turn, b.heading, 0, 'YXZ'); }
  }
  car(out: THREE.Matrix4): boolean {
    const b = this.last;
    if (!b.car) return false;
    const k = b.phase === 'windup' ? clamp((b.t - 0.35) / 0.4, 0, 1) : 1, x = lerp(b.car.x, b.x + Math.sin(b.heading), k), z = lerp(b.car.z, b.z + Math.cos(b.heading), k), turn = b.car.heading + angleDelta(b.car.heading, b.heading) * k;
    out.makeRotationY(turn).setPosition(x, k * 5.2, z);
    return true;
  }
  crown(): THREE.Vector3 { return new THREE.Vector3(this.last.x, this.last.y + 5, this.last.z); }
  foot(side: 'L' | 'R'): THREE.Vector3 { const { x, z, heading } = this.last, s = side === 'L' ? 1 : -1; return new THREE.Vector3(x + Math.cos(heading) * s, 0, z - Math.sin(heading) * s); }
  hand(side: 'L' | 'R'): THREE.Vector3 { return this.foot(side).setY(0.4); }
}
