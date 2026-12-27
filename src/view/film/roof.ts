import * as THREE from 'three';
import { bridgeCar } from '../../assets/bridge';
import { Person, looksOf } from '../../assets/people';
import type { Roof } from '../../data/attendant';
import { BEATS, type ShotId } from '../../data/rescue';
import { clamp, lerp, makeRng } from '../../sim/math';
import { CELL, Sprites } from '../sprites';
import { muzzleFlash, tracer, type Crew } from './crew';
import { Horde, type Dead } from './crowd';
import { easeIn, mix3, over, smooth, Actor, type Hero, type P3 } from './rig';
import type { FilmSet, Kit } from './rescue';
import { NightDome } from './sky';

const r = () => Math.random() - 0.5;
const PI = Math.PI;
/** Half the length and width of a parked car. */
const CAR = { long: 2.35, wide: 0.92 };

/** Shots 1 to 13, on the roof of the garage. Places are metres east and north of its south-west corner, and up from its floor. */
export class RoofSet implements FilmSet {
  readonly scene: THREE.Scene;
  private readonly hero: Hero;
  private readonly crew: Crew;
  private readonly sprites: Sprites;
  private readonly dome = new NightDome();
  private readonly own = new THREE.Group();
  private readonly cars: { x: number; z: number; turn: number }[];
  private readonly x0: number;
  private readonly y0: number;
  private horde: Horde;
  private hidden: THREE.Object3D[] = [];
  private keep = { near: 0, far: 0, torchFar: 0, torchAngle: 0, color: 0, moon: 0 };
  private id: ShotId = 'breath';
  private rng = makeRng(1);
  private readonly hanger = new Actor(new Person(looksOf('walker')[2] ?? looksOf('walker')[0], 0.9, 77));
  private flash = 0;
  /** How bright the door gun lights whatever is near it. */
  private glare = 70;
  /** Nobody gets in the way of the lens: kept free from one spot to another, this wide on both sides. */
  private aisle: { a: P3; b: P3; w: number } | null = null;

  constructor(private readonly kit: Kit) {
    const { on } = kit, deck = on.level.storeys!.decks[on.level.storeys!.decks.length - 1], roof = on.level.roof as Roof;
    this.scene = on.scene; this.x0 = deck.x0; this.y0 = deck.y;
    this.hero = kit.hero; this.crew = kit.crew;
    this.sprites = new Sprites(this.scene); this.scene.remove(this.sprites.mesh);
    this.cars = roof.cars.map((c) => ({ x: c.x, z: c.z, turn: THREE.MathUtils.degToRad(c.turn) }));
    for (const c of roof.cars) { const car = bridgeCar(c.look); car.position.set(c.x, this.y0 - new THREE.Box3().setFromObject(car).min.y, c.z); car.rotation.y = THREE.MathUtils.degToRad(c.turn); car.traverse((o) => { o.castShadow = o.receiveShadow = true; }); this.own.add(car); }
    this.own.add(this.dome.mesh, this.sprites.mesh, this.hanger.root);
    this.horde = new Horde(1, () => 0);
  }

  // ---- places

  private readonly at = (a: number, y: number, n: number): P3 => [this.x0 + a, this.y0 + y, -n];
  /** Height of whatever stands on the roof there, for those who climb over it. */
  private readonly floor = (x: number, z: number): number => {
    const a = x - this.x0, n = -z;
    if (a < -0.2 || a > 44 || n < -0.2 || n > 43) return 0;
    for (const c of this.cars) {
      const dx = x - c.x, dz = z - c.z, co = Math.cos(c.turn), si = Math.sin(c.turn), l = Math.abs(dx * co - dz * si), w = Math.abs(dx * si + dz * co);
      if (l < CAR.long && w < CAR.wide) return this.y0 + (l < 1.0 ? 1.34 : 0.92);
    }
    return this.y0;
  };

  enter(): void {
    const { on, crowd, heli } = this.kit, fog = this.scene.fog as THREE.Fog, wanted = new Set<THREE.Object3D>([...on.street, ...on.effectParts, on.player.root]);
    this.hidden = this.scene.children.filter((o) => o.visible && !wanted.has(o) && !(o as THREE.Light).isLight && !(o.type === 'Object3D' && !o.children.length));
    for (const o of this.hidden) o.visible = false;
    this.keep = { near: fog.near, far: fog.far, torchFar: on.torch.distance, torchAngle: on.torch.angle, color: on.torch.color.getHex(), moon: on.moon.intensity };
    fog.near = 60; fog.far = 420;
    this.scene.add(this.own, crowd.root, heli.root);
    on.effects.clear();
    this.dome.set({ moon: [-0.75, 0.42, 0.5], city: 1, size: 0.024, veil: 1 });
  }

  leave(): void {
    const { on, crowd, heli } = this.kit, fog = this.scene.fog as THREE.Fog, k = this.keep;
    for (const o of this.hidden) o.visible = true;
    fog.near = k.near; fog.far = k.far; on.torch.distance = k.torchFar; on.torch.angle = k.torchAngle; on.torch.color.setHex(k.color); on.moon.intensity = k.moon;
    this.scene.remove(this.own, crowd.root, heli.root);
    on.effects.clear(); on.player.root.visible = true; this.hero.gun(true); on.floorIs(null);
  }

  // ---- the dead

  /** A spot on one of the walls: which one, and how far along. */
  private wall(side: 'S' | 'N' | 'E' | 'W', along: number): { x: number; z: number; heading: number } {
    const inn = 1.2, { x0 } = this;
    return side === 'S' ? { x: x0 + along, z: -inn, heading: PI } : side === 'N' ? { x: x0 + along, z: -42.8 + inn, heading: 0 } : side === 'E' ? { x: x0 + 43.8 - inn, z: -along, heading: -PI / 2 } : { x: x0 + 18.6 + inn, z: -along, heading: PI / 2 };
  }
  /** Lets them come over a wall, one after another, from `wait` on for `lasts` seconds. */
  private climbers(side: 'S' | 'N' | 'E' | 'W', from: number, to: number, count: number, wait: number, lasts: number, more: Partial<Dead> = {}): void {
    for (let i = 0; i < count; i++) {
      const w = this.wall(side, lerp(from, to, this.rng()));
      if (this.floor(w.x, w.z) > this.y0 + 0.1) continue;
      this.horde.add(w.x, w.z, w.heading, { mode: 'wait', wait: wait + lasts * (i / count) ** 0.8 + this.rng() * 0.2, ...more });
    }
  }
  /** Stands them in a ring that has already closed in. */
  private ring(a: number, n: number, near: number, far: number, count: number, gap: (angle: number) => boolean = () => false, more: Partial<Dead> = {}): void {
    for (let i = 0, tries = 0; i < count && tries < count * 6; tries++) {
      const w = this.rng() * PI * 2, d = Math.sqrt(lerp(near * near, far * far, this.rng())), x = a + Math.sin(w) * d, m = n + Math.cos(w) * d;
      if (gap(w) || x < 0.8 || x > 43 || m < 0.8 || m > 42 || (x > 34 && m > 35) || (x < 19.5 && m > 5 && m < 38)) continue;
      const wx = this.x0 + x, wz = -m;
      this.horde.add(wx, wz, Math.atan2(this.x0 + a - wx, -n - wz), { near: 1.1 + this.rng() * 0.8, ...more }); i++;
    }
  }

  private scatter(d: Dead, from: THREE.Vector3): void {
    const { effects } = this.kit.on, way = Math.atan2(d.x - from.x, d.z - from.z);
    this.horde.kill(d, way);
    effects.wound(d.x, 1.3, d.z, way, 1.5);
    if (this.rng() < 0.6) effects.meatFrom(d.x, 1.3, d.z, way, 1.1, 5, 5);
    if (this.rng() < 0.4) effects.pool(d.x + Math.sin(way) * 1.2, d.z + Math.cos(way) * 1.2, 0.5 + this.rng() * 0.5);
  }

  /** A burst walks over the roof: whoever is nearest to where a round lands goes down. */
  private strike(from: THREE.Vector3, to: P3, wide = 0.9): void {
    let best: Dead | null = null, least = wide;
    for (const d of this.horde.all) { if (d.mode === 'dead' || d.mode === 'wait') continue; const l = Math.hypot(d.x - to[0], d.z - to[2]); if (l < least) { least = l; best = d; } }
    const hit = new THREE.Vector3(best ? best.x : to[0], this.y0 + (best ? 1.2 : 0.02), best ? best.z : to[2]);
    tracer(this.sprites, from, hit);
    if (best) this.scatter(best, from); else this.dirt(hit);
  }
  /** Concrete thrown up by a round of that size. */
  private dirt(at: THREE.Vector3): void {
    const s = this.sprites;
    for (let i = 0; i < 3; i++) s.add({ look: 'puff', cell: 1, last: 34, x: at.x, y: at.y + 0.1, z: at.z, vx: r() * 1.4, vy: 2.4 + Math.random() * 3.4 * (1 - i * 0.25), vz: r() * 1.4, size: 0.2, end: 1.1 + Math.random() * 0.9, life: 0.9 + Math.random() * 0.5, turn: Math.random() * 6, color: 0x8a837a, alpha: 0.5, drag: 2.6 });
    for (let i = 0; i < 7; i++) s.add({ look: 'bits', cell: CELL.streak, x: at.x, y: at.y + 0.05, z: at.z, vx: r() * 7, vy: 2 + Math.random() * 6, vz: r() * 7, size: 0.09, wide: 0.22, flies: true, life: 0.35 * (0.5 + Math.random()), gravity: 9, drag: 1.4, color: 0xffa040, heat: 7, glows: true });
  }

  private place(a: number, n: number, heading: number, vx = 0, vz = 0): void { const h = this.hero; h.x = this.x0 + a; h.y = this.y0; h.z = -n; h.heading = heading; h.vx = vx; h.vz = vz; h.bow = [0, 0, 0]; h.eyes = null; h.low = 0; h.kick = 0; this.kit.on.player.root.visible = true; }
  private shots(dt: number, rate: number, turn: (n: number) => number): void {
    // Whoever is in front of the barrel falls.
    this.fired += dt * rate;
    if (this.fired < 1) return;
    this.fired -= 1;
    const h = this.hero, { flash } = { flash: this.kit.on.fireLights[0] }, at = h.muzzle(), way = new THREE.Vector3(Math.sin(h.heading), 0, Math.cos(h.heading));
    h.kick = 1; void turn;
    muzzleFlash(this.sprites, at, way, 0.75); flash.position.copy(at).addScaledVector(way, 0.3); flash.position.y += 0.25; flash.color.setHex(0xffa850); this.flash = 1;
    let best: Dead | null = null, least = 30;
    for (const d of this.horde.all) { if (d.mode === 'dead' || d.mode === 'wait') continue; const dx = d.x - h.x, dz = d.z - h.z, l = dx * way.x + dz * way.z, off = Math.abs(dx * way.z - dz * way.x); if (l > 0.5 && l < least && off < 0.45) { least = l; best = d; } }
    tracer(this.sprites, at, at.clone().addScaledVector(way, best ? least : 28), 0.5);
    if (best) this.scatter(best, at);
  }
  private fired = 0;

  /** The hovering machine: where it is, which way its nose points, and how it leans. */
  private hover(a: number, y: number, n: number, heading: number, t: number, pitch = 0, roll = 0): void {
    const { root } = this.kit.heli;
    root.visible = true;
    root.position.set(this.x0 + a + Math.sin(t * 0.9) * 0.10, this.y0 + y + Math.sin(t * 1.3) * 0.07, -n + Math.cos(t * 0.7) * 0.10);
    root.rotation.set(pitch + Math.sin(t * 1.1) * 0.012, heading + Math.sin(t * 0.6) * 0.012, roll + Math.sin(t * 1.4) * 0.015, 'YXZ');
    root.updateMatrixWorld(true);
  }
  /** Turns the searchlight on a spot. */
  private search(to: P3, power: number, angle = 0.30): void {
    const { torch } = this.kit.on, from = new THREE.Vector3(0, 0.25, 3.2).applyMatrix4(this.kit.heli.root.matrixWorld);
    torch.position.copy(from); torch.target.position.set(...to); torch.color.setHex(0xe8f0ff); torch.intensity = power; torch.distance = 90; torch.angle = angle;
    const s = this.sprites, d = Math.hypot(to[0] - from.x, to[1] - from.y, to[2] - from.z);
    // The lamp itself, and a lens flare while it looks this way.
    const eye = this.kit.rig.camera.position, facing = clamp(((eye.x - from.x) * (to[0] - from.x) + (eye.y - from.y) * (to[1] - from.y) + (eye.z - from.z) * (to[2] - from.z)) / (d * eye.distanceTo(from)), 0, 1);
    s.add({ look: 'bits', cell: CELL.glow, x: from.x, y: from.y, z: from.z, size: 1.2 + facing ** 6 * 5, life: 0.02, color: 0xdfe9ff, heat: 2.5 + facing ** 8 * 26, glows: true, hold: 1 });
  }
  /** What the rotor blows off the roof. `low` is how near the ground it is, 0 to 1. */
  private wash(a: number, n: number, low: number, dt: number): void {
    const s = this.sprites, x = this.x0 + a, z = -n;
    for (let i = 0; i < 90 * low * dt * (0.6 + Math.random()); i++) {
      const w = Math.random() * PI * 2, d = 3 + Math.random() * 6, v = 8 + Math.random() * 9;
      s.add({ look: 'puff', cell: 2, last: 34, x: x + Math.sin(w) * d, y: this.y0 + 0.25, z: z + Math.cos(w) * d, vx: Math.sin(w) * v, vy: 0.4 + Math.random() * 0.8, vz: Math.cos(w) * v, size: 0.7, end: 3.6 + Math.random() * 2, life: 1 + Math.random() * 0.7, turn: Math.random() * 6, spin: r() * 2, color: 0x6e6a64, alpha: 0.13 * low, drag: 0.9, hold: 0.2 });
    }
    for (let i = 0; i < 26 * low * dt * (0.5 + Math.random()); i++) {
      const w = Math.random() * PI * 2, d = 2 + Math.random() * 8, v = 9 + Math.random() * 9;
      s.add({ look: 'bits', cell: CELL.drops, x: x + Math.sin(w) * d, y: this.y0 + 0.1 + Math.random() * 1.2, z: z + Math.cos(w) * d, vx: Math.sin(w) * v, vy: 1 + Math.random() * 2.5, vz: Math.cos(w) * v, size: 0.05 + Math.random() * 0.07, life: 1.1, spin: 12, color: 0x9a948a, drag: 0.6, gravity: 2 });
    }
  }

  // ---- shots

  cut(id: ShotId): void {
    const { on, heli, rig } = this.kit, { torch } = on, { at } = this;
    this.id = id; this.rng = makeRng(id.length * 131 + id.charCodeAt(0) * 7 + id.charCodeAt(1));
    on.effects.clear(); this.sprites.clear(); this.fired = 0; this.flash = 0;
    on.floorIs((x, z) => this.floor(x, z));
    this.horde = new Horde(id.charCodeAt(0) * 31 + id.length, this.floor, (d) => { this.stepAside(d); if (d.x < this.x0 + 19.4 && d.z < -5 && d.z > -38) d.x = this.x0 + 19.4; if (d.x > this.x0 + 34.8 && d.x < this.x0 + 41.6 && d.z < -35.8) { if (d.z > -36.4) d.z = -35.8; else d.x = d.x < this.x0 + 38 ? this.x0 + 34.8 : this.x0 + 41.6; } });
    this.horde.crowd = this.kit.crowd;
    heli.root.visible = false; heli.root.position.set(this.x0, this.y0 - 200, 0); this.hanger.root.visible = false; this.crew.chief.root.visible = this.crew.gunner.root.visible = true;
    torch.color.setHex(0xfff0d6); torch.distance = 34; torch.angle = 0.52; torch.intensity = 0;
    rig.shake = 0; this.aisle = null; this.glare = 70;
    const all: Partial<Dead> = {};
    switch (id) {
      case 'breath':
        this.place(30.98, 8.4, PI - 0.3);
        for (const [i, along] of [28.7, 29.55, 27.75, 29.1, 28.2].entries()) { const w = this.wall('S', along); this.horde.add(w.x, w.z, w.heading, { mode: 'wait', wait: BEATS.slap - 0.32 + [0, 0.7, 0.95, 1.15, 1.3][i], climbs: 0.62 }); }
        break;
      case 'hands':
        for (let i = 0; i < 74; i++) { const w = this.wall('S', 24.4 + i * 0.27 + r() * 0.1); if (this.floor(w.x, w.z) < this.y0 + 0.1) this.horde.add(w.x, w.z, w.heading, { mode: 'wait', wait: Math.max(0, -0.5 + i * 0.022 + this.rng() * 1.9), climbs: 0.6 + this.rng() * 0.5 }); }
        this.place(33, 30, PI); break;
      case 'facade': this.scale(); this.place(31, 21, PI); break;
      case 'pour':
        this.place(31, 21, 0.4);
        this.climbers('S', 1, 43, 260, -2, 5.4); this.climbers('E', 1, 35, 210, -2, 5.4); this.climbers('N', 19.5, 34.5, 100, -2, 5.4); this.climbers('W', 5, 38, 110, -2, 5);
        this.ring(31, 21, 9, 21, 230);
        break;
      case 'empty': this.place(31, 21, PI * 0.72); this.ring(31, 21, 6.5, 15, 260, undefined, { near: 3.2 }); this.aisle = { a: at(31, 0, 21), b: at(31 + Math.sin(PI * 0.72 + 0.62) * 5, 0, 21 - Math.cos(PI * 0.72 + 0.62) * 5), w: 1.9 }; this.climbers('S', 20, 43, 60, -1.5, 4); break;
      case 'closing': this.place(31, 21, PI * 0.72); this.ring(31, 21, 4.6, 16, 380, undefined, { near: 1.9 }); break;
      case 'tracers': this.place(31, 21, PI * 0.86); this.ring(31, 21, 2.5, 15, 330, undefined, { near: 1.7 }); this.aisle = { a: at(31, 0, 21), b: at(31 + Math.sin(PI * 1.86 - 0.42) * 4.4, 0, 21 - Math.cos(PI * 1.86 - 0.42) * 4.4), w: 1.25 }; break;
      case 'reveal': this.place(31, 21, PI / 2); this.ring(31, 21, 6, 19, 170, (w) => w > 1.1 && w < 2.1, { near: 5.5 }); this.climbers('E', 1, 14, 30, -1, 4); this.climbers('E', 27, 35, 20, -1, 4); break;
      case 'gunner': case 'mow': this.place(31, 21, -PI / 2); this.ring(31, 21, 4, 20, 420, undefined, { near: 2.6, ...all }); this.climbers('S', 4, 43, 60, -1.5, 5); this.climbers('N', 20, 34, 30, -1.5, 5); break;
      case 'landing': this.place(24.5, 9.5, 0.5); this.lying(31, 20, 13, 120); this.aisle = { a: at(20.5, 0, 4), b: at(31, 0, 17), w: 4 }; this.ring(31, 20, 13.5, 24, 260, undefined, { near: 9 }); this.climbers('S', 20, 43, 70, -1.5, 5); this.climbers('E', 1, 35, 60, -1.5, 5); break;
      case 'run': this.place(24, 1.9, 0.32); this.lying(31, 20, 11, 70); for (let i = 0; i < 230; i++) { const east = i % 3 > 0; this.horde.add(this.x0 + (east ? 32 + this.rng() * 11 : 19.8 + this.rng() * 1.8), -(east ? 1.2 + this.rng() * 11 : 6 + this.rng() * 12), 0, { speed: 2.5 + this.rng() * 1.2, gait: this.rng() < 0.5 ? 'runA' : 'runB', near: 2.1 }); } this.climbers('S', 20, 43, 80, -1.5, 5); break;
      case 'takeoff': this.aisle = { a: at(20.6, 0, 7.6), b: at(27.5, 0, 16), w: 2.6 }; this.lying(31, 20, 14, 90); this.ring(31, 20, 8.5, 22, 420, undefined, { near: 0.4, speed: 3.4 }); this.climbers('S', 20, 43, 80, -1.5, 5); this.climbers('E', 1, 35, 60, -1.5, 5); on.player.root.visible = false; break;
    }
    if (id === 'run' || id === 'takeoff' || id === 'landing') for (const d of this.horde.all) if (d.mode === 'go' && d.speed < 2) { d.speed = 2.8 + this.rng() * 1.4; d.gait = 'runA'; }
  }

  private stepAside(d: Dead): void {
    const o = this.aisle;
    if (!o) return;
    const x = o.b[0] - o.a[0], z = o.b[2] - o.a[2], l2 = x * x + z * z, k = clamp(((d.x - o.a[0]) * x + (d.z - o.a[2]) * z) / l2, 0, 1), dx = d.x - o.a[0] - x * k, dz = d.z - o.a[2] - z * k, l = Math.hypot(dx, dz) || 0.01;
    if (l < o.w) { d.x += (dx / l) * (o.w - l); d.z += (dz / l) * (o.w - l); }
  }

  /** Those the door gun has already put down. */
  private lying(a: number, n: number, far: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const w = this.rng() * PI * 2, d = 5 + Math.sqrt(this.rng()) * (far - 5), x = this.x0 + a + Math.sin(w) * d, z = -n + Math.cos(w) * d;
      if (this.floor(x, z) !== this.y0 || z > -1 || x > this.x0 + 42) continue;
      const o = this.horde.add(x, z, 0); this.horde.kill(o, this.rng() * 6.28); o.dead = 9;
      if (i % 3 === 0) this.kit.on.effects.pool(x, z, 0.6 + this.rng() * 0.6);
    }
  }

  /** The front of the garage, covered in climbers, and the heap at its foot that they climb from. */
  private scale(): void {
    const { rng, horde } = this;
    for (let i = 0; i < 620; i++) {
      const a = 0.6 + rng() * 42.6, high = rng() ** 1.25, pile = Math.exp(-(((a - 13) / 5) ** 2)) + 0.9 * Math.exp(-(((a - 30) / 6) ** 2));
      const y = high * 13.2; if (rng() > 0.35 + pile * 0.8) continue;
      horde.add(this.x0 + a, 0.44 + rng() * 0.3, PI, { mode: 'scale', y, speed: 0.7 + rng() * 0.8, tipX: 0, at: rng() * 5, dead: 0.55 + rng() * 0.8 });
    }
    // The heap: bodies treading on bodies.
    for (let i = 0; i < 520; i++) {
      const w = rng() < 0.5 ? 13 : 30, a = w + (rng() + rng() + rng() - 1.5) * 9, out = rng() * 6.5, tall = 6.2 * Math.exp(-(((a - w) / 4.2) ** 2)) * clamp(1 - out / 6.8, 0, 1) ** 1.25;
      horde.add(this.x0 + a, 0.7 + out, PI + r() * 0.9, { mode: 'scale', y: tall - 0.5 * rng() - 0.25, speed: 0.8 + rng(), at: rng() * 5, dead: 0.12 + rng() * 0.2, tipX: tall > 0.5 ? 0.45 + rng() * 0.5 : 0 });
    }
    for (let i = 0; i < 330; i++) horde.add(this.x0 - 14 + rng() * 72, 6 + rng() * 11.5, PI, { speed: 3 + rng() * 2, gait: rng() < 0.5 ? 'runA' : 'runB', near: 1.5 });
  }

  step(s: number, dt: number, t: number): void {
    const { on, rig, lens, crowd, heli } = this.kit, { hero, horde, crew, at } = this, cx = this.x0, prey = { x: hero.x, z: hero.z };
    let slow = 1;
    if (this.flash > 0) this.flash = Math.max(0, this.flash - dt * 14);
    rig.shake = Math.max(0, rig.shake - dt * 1.5);
    switch (this.id) {
      case 'breath': {
        // He thinks it is over. Then something slaps the wall behind him.
        const heard = over(t, BEATS.slap + 0.12, BEATS.slap + 0.5), gasp = Math.sin(s * 5.0) * 0.5 + 0.5, tired = 1 - 0.6 * heard;
        hero.low = tired * 0.95; hero.bow = [0.42 * tired + gasp * 0.07, 0.5 * heard, 0.05];
        hero.eyes = [0.28 * tired - gasp * 0.10, 1.25 * heard, 0.05];
        hero.act(dt, t);
        on.torch.intensity = 0;
        const k = smooth(s / 4.6);
        rig.look(at(lerp(30.9, 30.3, k), lerp(1.42, 1.5, k), lerp(11.9, 11.0, k)), at(lerp(30.3, 29.75, k), lerp(1.36, 1.42, k), 8.4), lerp(31, 28, k), t, 0.010, -1);
        lens.focus = lerp(lerp(3.3, 2.5, k), 10.2, over(t, BEATS.slap, BEATS.slap + 0.35)); lens.open = 0.011;
        prey.z = -200; prey.x = cx + 30;
        break;
      }
      case 'hands': {
        const k = s / 3.2;
        rig.look(at(lerp(21.6, 23.6, k), lerp(1.55, 2.15, k), lerp(-1.15, -1.0, k)), at(33, lerp(0.5, 0.2, k), lerp(0.35, 0.2, k)), 34, t, 0.016, lerp(5, 8, k));
        lens.focus = lerp(3.4, 6.5, over(s, 0.6, 2.4)); lens.open = 0.008;
        hero.act(dt, t);
        break;
      }
      case 'facade': {
        const k = smooth(s / 4.6);
        rig.look([cx + lerp(-3, 1.5, k), lerp(4.6, 19.5, k), lerp(17.5, 21, k)], [cx + lerp(17, 23, k), lerp(5.2, 7.5, k), lerp(0, 1, k)], lerp(46, 52, k), t, 0.03, lerp(-5, 2, k));
        lens.focus = 24; lens.open = 0.0012;
        prey.x = cx + 22; prey.z = 1;
        for (const d of horde.all) if (d.mode === 'scale') { d.y += d.dead * dt * (0.6 + 0.4 * Math.sin(d.at * 6.28)); if (d.y > 13.3) d.y = 13.3; }
        hero.act(dt, t);
        break;
      }
      case 'pour': {
        const k = s / 3.8;
        rig.look(at(lerp(13.5, 17.5, k), lerp(17, 12.5, k), lerp(-5.5, -1.5, k)), at(31, lerp(-1.2, 0, k), lerp(19, 20.5, k)), lerp(46, 40, k), t, 0.03, lerp(3, -1, k));
        lens.focus = 28; lens.open = 0.0015;
        hero.heading = 0.4 + s * 1.5; this.beam(1); hero.act(dt, t); this.shots(dt, 9, () => 0);
        break;
      }
      case 'empty': {
        const dry = t > BEATS.click, k = s / 3.2;
        if (!dry) { hero.heading = PI * 0.72 + Math.sin(s * 3.3) * 0.4; this.shots(dt, 9.5, () => 0); rig.shake = 0.14; }
        const looks = over(t, BEATS.click + 0.25, BEATS.click + 0.5), up = over(t, BEATS.click + 0.65, BEATS.click + 0.95);
        hero.low = 0.35 * looks; hero.eyes = dry ? [0.5 * looks * (1 - up) - 0.02 * up, -0.45 * up, 0] : null; hero.bow = [0.05 - up * 0.10, 0, 0];
        this.beam(1); hero.act(dt, t);
        const w = hero.heading + 0.75, d = lerp(2.5, 1.75, k);
        this.about(PI * 0.72 + 0.62, d, lerp(1.55, 1.62, k), 1.50, lerp(33, 29, k), t, 0.02); void w;
        lens.focus = d - 0.1; lens.open = 0.011;
        break;
      }
      case 'closing': {
        slow = 0.55;
        const k = s / 3.8;
        hero.low = 0.75; hero.eyes = [-0.1, Math.sin(s * 1.6) * 0.9, 0]; hero.heading = PI * 0.72 + s * 0.55; hero.bow = [-0.06, 0, 0]; this.beam(0.7); hero.act(dt * slow, t);
        const turn = 0.3 + k * 0.5, c = rig.camera;
        rig.look(at(31 + Math.sin(turn) * 0.8, lerp(15.5, 9.4, smooth(k)), 21 + Math.cos(turn) * 0.8), at(31, 0.8, 21), 40, t, 0.015);
        c.up.set(Math.sin(turn), 0, Math.cos(turn)); c.lookAt(cx + 31, this.y0 + 0.8, -21); c.up.set(0, 1, 0); c.updateMatrixWorld();
        lens.focus = lerp(14.5, 8.4, smooth(k)); lens.open = 0.006;
        break;
      }
      case 'tracers': {
        const from = new THREE.Vector3(...at(58, 17, 32)), duck = over(t, BEATS.rounds + 0.12, BEATS.rounds + 0.5);
        hero.low = lerp(0.75, 0.95, duck); this.beam(1 - duck); hero.act(dt, t);
        if (duck > 0 && hero.actor) { hero.gun(false); hero.actor.pose({ crouch: 0.42 * duck, lean: 0.5 * duck, wide: 1.35, spine: [0.75 * duck, 0.2, 0], head: [0.45 * duck, 0.2, 0], handL: { x: 0.10, y: lerp(1.3, 1.20, duck), z: 0.44, elbow: [1, 0.1, 0.3], hand: [-2.8, 0, 0], curl: 0.4 }, handR: { x: -0.12, y: lerp(1.3, 1.16, duck), z: 0.46, elbow: [-1, 0.1, 0.3], hand: [-2.8, 0, 0], curl: 0.4 } }); }
        // The burst comes round him from left to right, and back.
        this.fired += dt * (t > BEATS.rounds + 0.02 ? 34 : 0);
        for (; this.fired > 1; this.fired--) { const k = clamp(s / 2.7, 0, 1), w = PI * 0.86 + lerp(1.5, -1.5, (k * 1.5) % 1) + r() * 0.35, d = 2.2 + Math.random() * 7.5; this.strike(from, [hero.x + Math.sin(w) * d, 0, hero.z + Math.cos(w) * d], 1.1); }
        rig.shake = 0.42 * (1 - over(s, 2.0, 3));
        const k = s / 3;
        this.about(PI * 0.86 + PI - 0.42, lerp(3.3, 2.9, k), lerp(1.75, 1.25, over(s, 0, 0.7)), lerp(1.3, 1.05, k), 40, t, 0.03, 4, 0.9);
        lens.focus = 4.6; lens.open = 0.006;
        break;
      }
      case 'reveal': {
        // Out of the dark behind the wall: first the light, then the machine.
        const k = s / 4.4, up = smooth(s / 3.6), a = lerp(58, 55, k), n = lerp(26, 22.5, k), y = lerp(-9, 6.2, up), h = lerp(-PI / 2 + 0.05, -PI / 2 - 1.05, over(s, 2.2, 4.4));
        this.hover(a, y, n, h, t, -0.10 * (1 - up), 0.05); heli.turn(dt, 1);
        this.crew.yaw = 0.2; this.crew.pitch = 0.32; crew.man(t); crew.fly(t); this.crouched(crew.chief, t);
        const on_ = over(t, BEATS.light - 0.45, BEATS.light + 0.15);
        this.search(at(lerp(33, 30.5, over(s, 0.4, 2.0)), 0.6, lerp(23, 21, k)), 1000 * on_, 0.34);
        this.wash(44, n, 0.35 + 0.5 * up, dt);
        if (hero.actor) { hero.low = 0.9; hero.heading = PI / 2 + 0.1; hero.act(dt, t); hero.gun(false); hero.actor.pose({ crouch: lerp(0.40, 0.22, over(s, 0.6, 2.6)), lean: 0.12, wide: 1.4, spine: [0.15, 0, 0], head: [-0.36 * over(s, 0.3, 1.2), -0.1, 0], handL: { x: 0.13, y: 1.42, z: 0.34, elbow: [1, -0.4, 0], hand: [-2.7, 0.3, 0], curl: 0.2 }, handR: { x: -0.30, y: 0.80, z: 0.16, elbow: [-0.6, 0, -1], hand: [-0.4, 0, 0], curl: 1.2 } }); }
        rig.look(at(lerp(27.6, 27.0, k), lerp(0.75, 0.95, k), lerp(20.0, 20.2, k)), at(lerp(40, 46, k), lerp(1.7, 5.0, up), lerp(22.0, 22.5, k)), lerp(36, 40, k), t, 0.02, -2); rig.shake = 0.10 * up;
        lens.focus = lerp(3.8, 26, over(s, 0.7, 1.8)); lens.open = 0.007;
        break;
      }
      case 'gunner': {
        this.over(t); heli.turn(dt, 1);
        crew.yaw = Math.sin(s * 1.9) * 0.35; crew.pitch = 0.42 + Math.sin(s * 1.3) * 0.08; crew.man(t); crew.fly(t); this.crouched(crew.chief, t);
        const m = heli.root.matrixWorld;
        if (Math.sin(s * 5.2 + 0.6) > -0.72) crew.fire(dt, this.sprites, on.fireLights[0], (from, way) => { this.flash = 1; const d = (from.y - this.y0) / Math.max(0.12, -way.y); this.strike(from, [from.x + way.x * d, 0, from.z + way.z * d]); rig.shake = 0.24; });
        const k = s / 3.2, eye = new THREE.Vector3(lerp(2.35, 2.05, k), lerp(1.62, 1.72, k), lerp(-0.62, -0.42, k)).applyMatrix4(m), to = new THREE.Vector3(0.66, 1.63, 0.72).applyMatrix4(m);
        rig.look([eye.x, eye.y, eye.z], [to.x, to.y, to.z], lerp(43, 38, k), t, 0.012, 5);
        this.search(at(31, 0.6, 21), 600); this.glare = 24; lens.focus = 1.9; lens.open = 0.012;
        break;
      }
      case 'mow': {
        this.over(t); heli.turn(dt, 1);
        // The burst walks across the roof through the thick of them.
        const k = s / 3.8; crew.yaw = lerp(0.62, -0.72, smooth(k * 0.96)); crew.pitch = 0.50 + Math.sin(s * 2.4) * 0.13; crew.man(t); crew.fly(t); crew.chief.root.visible = false;
        crew.fire(dt * 1.25, this.sprites, on.fireLights[0], (from, way) => { this.flash = 1; const d = (from.y - this.y0) / Math.max(0.12, -way.y), x = from.x + way.x * d, z = from.z + way.z * d; for (let i = 0; i < 3; i++) this.strike(from, [x + r() * 3.4, 0, z + r() * 3.4], 1.2); rig.shake = 0.24; });
        const m = heli.root.matrixWorld, eye = new THREE.Vector3(lerp(0.05, 0.25, k), 1.74, lerp(-0.42, -0.30, k)).applyMatrix4(m), ahead = new THREE.Vector3(9, lerp(-4.1, -3.7, k), lerp(4.4, -3.4, smooth(k))).applyMatrix4(m);
        rig.look([eye.x, eye.y, eye.z], [ahead.x, ahead.y, ahead.z], 50, t, 0.008, 3);
        this.search(at(31, 0.6, 21), 800, 0.42); this.glare = 16; lens.focus = 13; lens.open = 0.006;
        break;
      }
      case 'landing': {
        const down = smooth(s / (BEATS.touchdown - 37.4)), y = lerp(9.5, 0.0, down), a = lerp(35, 31, down);
        this.hover(a, y, 20, -PI / 2, t * (1 - down * 0.8), -0.09 * (1 - down) - 0.0, 0.05 * (1 - down)); heli.turn(dt, 1);
        crew.yaw = lerp(-0.9, 0.9, (s * 0.42) % 1); crew.pitch = 0.16 + 0.1 * (1 - down); crew.man(t); crew.fly(t); this.beckons(t, over(s, 2.6, 3.4));
        crew.fire(dt, this.sprites, on.fireLights[0], (from, way) => { this.flash = 1; const d = Math.min(24, (from.y - this.y0) / Math.max(0.05, -way.y)); this.strike(from, [from.x + way.x * d, 0, from.z + way.z * d], 1.6); });
        this.search(at(lerp(29, 20, down), 0.5, 17), 600, 0.4); this.wash(a, 20, 0.35 + 0.65 * down, dt);
        if (t > BEATS.touchdown && t - dt <= BEATS.touchdown) rig.shake = 0.4;
        hero.low = 0.85; hero.bow = [0.35, 0, 0]; hero.heading = PI - 0.55; hero.eyes = [-0.35 * (1 - down), 0, 0]; hero.act(dt, t);
        const k = s / 5;
        rig.look(at(lerp(21.4, 22.2, k), lerp(0.62, 1.0, k), lerp(5.4, 6.0, k)), at(lerp(31.5, 30.0, down), lerp(5.4, 1.75, down), 18), lerp(44, 40, k), t, 0.02, 1.5);
        lens.focus = 15; lens.open = 0.003;
        break;
      }
      case 'run': this.run(s, dt, t); break;
      case 'takeoff': {
        const up = easeIn(t, BEATS.liftoff - 0.2, 53.4), y = up * 11.5, nose = 0.16 * over(s, 1.6, 4) , a = 31 - up * 7;
        this.hover(a, y, 20 - up * 2, -PI / 2 + up * 0.35, t * over(s, 0.4, 2), nose, -0.10 * up); heli.turn(dt, 1);
        crew.yaw = Math.sin(s * 1.5) * 0.7; crew.pitch = 0.25 + y * 0.06; crew.man(t); crew.fly(t); this.crouched(crew.chief, t); this.rides(t);
        crew.fire(dt, this.sprites, on.fireLights[0], (from, way) => { this.flash = 1; const d = Math.min(22, (from.y - this.y0) / Math.max(0.08, -way.y)); this.strike(from, [from.x + way.x * d, 0, from.z + way.z * d], 1.8); });
        this.search(at(20, 0.5, 12), 520, 0.4); this.wash(a, 20, 1 - up * 0.8, dt);
        prey.x = cx + a; prey.z = -20;
        // Nobody walks through the hull while it still stands there.
        for (const d of horde.all) if (y < 1.6 && (d.mode === 'go' || d.mode === 'claw')) { const dz = d.z + 20, dx = d.x - prey.x; if (Math.abs(dz) < 1.75 && dx > -5 && dx < 8) d.z = -20 + Math.sign(dz || 1) * 1.75; }
        this.hangs(t, y);
        const k = s / 5.6;
        rig.look(at(lerp(20.6, 19.4, k), lerp(1.5, 7.2, smooth(k)), lerp(7.6, 3.6, k)), at(a, y * 0.86 + 1.5, 19), lerp(42, 46, k), t, 0.03, lerp(2, -4, k));
        lens.focus = 14; lens.open = 0.003; rig.shake = Math.max(rig.shake, 0.09);
        break;
      }
    }
    horde.step(dt * slow, prey);
    on.effects.update(dt * slow, rig.camera); this.sprites.update(dt * slow);
    crowd.begin(rig.camera); horde.draw(); crowd.end();
    this.light(t); this.dome.follow(rig.camera, t);
  }

  /** The lamp on his gun. */
  private beam(power: number): void {
    const { torch } = this.kit.on, h = this.hero, x = Math.sin(h.heading), z = Math.cos(h.heading);
    torch.position.set(h.x + x * 0.5, this.y0 + 1.55, h.z + z * 0.5); torch.target.position.set(h.x + x * 9, this.y0 + 0.7, h.z + z * 9); torch.intensity = 210 * power;
  }
  /** A camera on a circle round him. */
  private about(turn: number, d: number, y: number, eye: number, fov: number, t: number, hand: number, roll = 0, past = 0): void {
    const h = this.hero, s = Math.sin(turn), c = Math.cos(turn);
    this.kit.rig.look([h.x + s * d, this.y0 + y, h.z + c * d], [h.x - s * past * 3 + c * 0.25, this.y0 + eye, h.z - c * past * 3 - s * 0.25], fov, t, hand, roll);
  }
  /** Standing off over the east wall with the open door toward the roof. */
  private over(t: number): void { this.hover(48.5, 7.4, 21, -PI, t, 0.02, 0.10); }

  private crouched(a: Actor, t: number): void {
    a.root.position.set(0.35, 0.63, -0.55); a.root.rotation.set(0, PI / 2 - 0.1, 0);
    a.pose({ legs: { hips: 0.55, tilt: 0.1, thighL: [-1.0, 0.2, 0.1], calfL: 1.5, thighR: [0.05, -0.2, -0.1], calfR: 1.6, footR: 0.8 }, spine: [0.12, 0.1, Math.sin(t) * 0.03], head: [0.1, 0.25, 0], handL: { x: 0.52, y: 1.12, z: 0.18, elbow: [0.4, -1, 0], hand: [-2.4, 0, 0], curl: 1.4 }, handR: { x: -0.18, y: 0.72, z: 0.42, hand: [-1.4, 0, 0], curl: 0.7 } });
  }
  /** Leans out of the door, one hand on the frame, and waves him in. */
  private beckons(t: number, k: number): void {
    const a = this.crew.chief, w = Math.sin(t * 7.5);
    a.root.position.set(0.52, 0.63, -0.62); a.root.rotation.set(0, PI / 2 + 0.05, 0);
    a.pose({ legs: { hips: 0.62, tilt: 0.2 + 0.3 * k, thighL: [-1.25, 0.2, 0.1], calfL: 1.45, thighR: [-0.1, -0.2, -0.1], calfR: 1.55, footR: 0.8 }, spine: [0.25 + 0.2 * k, 0, 0], head: [-0.25 * k, 0, 0],
      handL: { x: 0.10, y: lerp(0.8, 1.25 + w * 0.16, k), z: lerp(0.4, 0.62 - Math.abs(w) * 0.12, k), elbow: [1, -0.3, 0], hand: [-2.2 - w * 0.5, 0.4, 0], curl: 0.35 }, handR: { x: -0.55, y: 1.16, z: 0.10, elbow: [-0.3, -1, 0], hand: [-2.4, 0, 0], curl: 1.5 } });
  }
  /** Sits in the back row, held by the belts. */
  rides(t: number): void {
    const { on, heli } = this.kit, m = this.hero.root;
    if (!this.hero.actor) return;
    m.visible = true; heli.root.updateMatrixWorld(true);
    const at = new THREE.Vector3(0.24, 0.63, -1.75).applyMatrix4(heli.root.matrixWorld);
    m.position.copy(at); m.quaternion.copy(heli.root.quaternion); this.hero.gun(false);
    this.hero.actor.pose({ legs: { hips: 0.52, thighL: [-1.45, 0.2, 0.1], calfL: 1.4, thighR: [-1.45, -0.2, -0.1], calfR: 1.4 }, spine: [0.1, 0.3, Math.sin(t * 2) * 0.03], head: [0.0, 0.8, 0] });
    void on;
  }

  private run(s: number, dt: number, t: number): void {
    const { on, rig, lens, heli } = this.kit, { hero, crew, at } = this, INSIDE = 2.35;
    this.hover(31, 0, 20, -PI / 2, 0); heli.turn(dt, 1); this.wash(31, 20, 0.8, dt); crew.fly(t);
    crew.yaw = Math.sin(s * 2.1) * 0.8; crew.pitch = 0.09; crew.man(t);
    crew.fire(dt, this.sprites, on.fireLights[0], (from, way) => { this.flash = 1; for (let i = 0; i < 2; i++) { const d = 8 + Math.random() * 7; this.strike(from, [from.x + way.x * d + r() * 2, 0, from.z + way.z * d], 1.6); } });
    this.search(at(17, 0.4, 14), 420, 0.4);
    // He runs from the south wall to the door. The cut to the inside comes with him still five metres out.
    const door: P3 = at(30.0, 0, 18.15), start: P3 = at(24, 0, 1.9), T = BEATS.grabbed - 42.4, k = clamp(s / T, 0, 1), was = [hero.x, hero.z];
    const [x, , z] = mix3(start, door, k ** 1.05), heading = Math.atan2(door[0] - start[0], door[2] - start[2]), grab = over(t, BEATS.grabbed - 0.25, BEATS.grabbed + 0.15), aboard = over(t, BEATS.grabbed + 0.1, 47.05);
    this.aisle = { a: [x, 0, z], b: door, w: 2.3 };
    hero.x = x; hero.z = z; hero.vx = dt ? (x - was[0]) / dt : 0; hero.vz = dt ? (z - was[1]) / dt : 0; hero.heading = heading; hero.low = 0.5; hero.bow = [0.22, 0, 0]; hero.eyes = [-0.1, 0, 0];
    const vx = hero.vx, vz = hero.vz; hero.vx = vx; hero.vz = vz; hero.act(dt, t); hero.x = x; hero.z = z;
    if (hero.actor && grab > 0) {
      // Both arms up into the door, then he is hauled over the sill.
      hero.gun(false); hero.root.position.set(x, this.y0 + aboard * 0.62, z + -aboard * 0.75);
      hero.actor.pose({ step: s * 1.4, going: 1 - aboard, stride: 2, ground: 0.45, lift: 0.3, lean: 0.4 + aboard * 0.5, crouch: 0.05 + aboard * 0.32, spine: [0.3 + aboard * 0.3, 0, 0], head: [-0.5, 0, 0], handL: { x: 0.2, y: lerp(1.3, 1.1, aboard), z: 0.6, elbow: [1, -0.5, 0], hand: [-1.8, 0, 0], curl: 0.5 }, handR: { x: -0.18, y: lerp(1.45, 1.15, aboard), z: 0.62, elbow: [-1, -0.5, 0], hand: [-1.8, 0, 0], curl: 0.6 } });
    }
    this.beckons(t, 1);
    if (grab > 0) {
      const a = crew.chief, hand = a.root.worldToLocal(new THREE.Vector3(x + 0.12, this.y0 + 1.42 + aboard * 0.3, z - 0.55));
      a.pose({ legs: { hips: 0.6, tilt: 0.45 - aboard * 0.35, thighL: [-1.35, 0.2, 0.1], calfL: 1.5, thighR: [-0.2, -0.2, -0.1], calfR: 1.5, footR: 0.8 }, spine: [0.5 - aboard * 0.4, -0.2, 0], head: [0.15, 0, 0], handL: { x: hand.x, y: hand.y, z: hand.z, elbow: [1, -0.4, 0], hand: [-1.5, 0, 0], curl: 1.4 }, handR: { x: -0.55, y: 1.16, z: 0.10, elbow: [-0.3, -1, 0], hand: [-2.4, 0, 0], curl: 1.5 } });
    }
    if (s < INSIDE) {
      const q = s / INSIDE;
      rig.look([x + lerp(3.4, 2.6, q), this.y0 + lerp(0.9, 1.15, q), z - lerp(3.6, 3.1, q)], [x - 0.35, this.y0 + 1.15, z + 1.2], 42, t, 0.05, 3); rig.shake = 0.16;
      lens.focus = 4.2; lens.open = 0.006;
    } else {
      if (s - dt < INSIDE) lens.cut();
      const m = heli.root.matrixWorld, q = (s - INSIDE) / 2.25, eye = new THREE.Vector3(-0.72, 1.62, lerp(-0.55, -0.35, q)).applyMatrix4(m);
      rig.look([eye.x, eye.y, eye.z], [x + 0.3, this.y0 + lerp(1.25, 1.45, q), z + 0.6], lerp(48, 44, q), t, 0.02, -3); rig.shake = 0.12;
      lens.focus = lerp(6, 2.1, over(q, 0.3, 0.9)); lens.open = 0.007;
    }
  }

  /** One of them has got hold of a wheel, and loses it over the edge. */
  private hangs(t: number, y: number): void {
    const a = this.hanger, { heli } = this.kit, fell = t - BEATS.dropped;
    a.root.visible = y > 1.0;
    if (!a.root.visible) return;
    const wheel = new THREE.Vector3(1.45, 0.42, 1.55).applyMatrix4(heli.root.matrixWorld), swing = Math.sin(t * 3.1) * 0.22;
    a.root.rotation.set(swing, -PI / 2 + 0.6, 0); a.root.position.set(wheel.x, wheel.y - 2.02, wheel.z);
    if (fell > 0) { a.root.position.y -= 4.9 * fell * fell; a.root.position.x += fell * 1.2; a.root.rotation.x += fell * 2.4; }
    const up = fell > 0 ? 1.9 : 2.0, kick = Math.sin(t * 9) * 0.4;
    a.pose({ legs: { hips: 0.96, thighL: [-0.3 + kick, 0, 0.1], calfL: 0.6, thighR: [-0.3 - kick, 0, -0.1], calfR: 0.7 }, spine: [-0.1, 0.2, 0], head: [-0.7, 0.2, 0], handL: { x: 0.16, y: up, z: 0.05, elbow: [1, 0, 0.3], hand: [-3, 0, 0], curl: 1.6 }, handR: { x: -0.14, y: up, z: 0.05, elbow: [-1, 0, 0.3], hand: [-3, 0, 0], curl: 1.6 } });
  }

  /** Lamps, moon and mist for wherever the camera looks. */
  private light(t: number): void {
    const { on, rig } = this.kit, eye = rig.camera.position, look = rig.camera.getWorldDirection(new THREE.Vector3()), mid = eye.clone().addScaledVector(look, this.id === 'facade' ? 22 : 13);
    on.moon.intensity = this.id === 'facade' ? 3 : 2.9;
    on.moon.target.position.set(mid.x, this.y0, mid.z); on.moon.position.set(mid.x - 14, this.y0 + 30, mid.z + 15);
    const near = [...on.lamps].sort((a, b) => Math.hypot(a.x - mid.x, a.z - mid.z) + Math.abs(a.y - mid.y) - Math.hypot(b.x - mid.x, b.z - mid.z) - Math.abs(b.y - mid.y));
    on.lampLights.forEach((l, i) => {
      const o = near[i]; if (!o) { l.intensity = 0; return; }
      l.position.set(o.x, o.y, o.z); l.target.position.set(o.x, o.y - 5, o.z); l.distance = 14; l.angle = 1.05; l.color.setHex(o.color ?? (o.cold ? 0xcfe0c4 : 0xffb066)); l.intensity = (o.power ?? 62) * (o.failing && Math.sin(t * 9 + o.x) + Math.sin(t * 24) > 1.1 ? 0.15 : 1);
    });
    on.fireLights[0].intensity = this.flash ** 2 * this.glare; on.fireLights[0].distance = 16;
    const back = on.fireLights[1];
    // What the burning city gives, from one side, so that nobody is lost in the dark.
    back.color.setHex(0xff8a4a); back.intensity = this.id === 'facade' ? 0 : 7; back.distance = 24; back.position.set(mid.x + 7, this.y0 + 4, mid.z - 6);
    on.beacon.intensity = 0; const h = this.hero; if (this.id === 'closing') { on.bounce.position.set(h.x + 0.4, this.y0 + 4.2, h.z + 0.6); on.bounce.intensity = 26; } else { on.bounce.position.set(eye.x, eye.y + 0.7, eye.z); on.bounce.intensity = 2.2; }
    const { lights } = on.post;
    lights.forEach((l) => { l.power = 0; });
    on.lampLights.forEach((l, i) => { const o = lights[i]; o.x = l.position.x; o.y = l.position.y; o.z = l.position.z; o.cone = true; o.color.copy(l.color); o.power = l.intensity * 0.0024; });
    const f = lights[5], l = on.fireLights[0]; f.x = l.position.x; f.y = l.position.y; f.z = l.position.z; f.cone = false; f.color.copy(l.color); f.power = l.intensity * 0.0014;
    on.effects.lights(lights.slice(7));
    on.post.ground = this.id === 'facade' ? 0 : this.y0;
  }
}
