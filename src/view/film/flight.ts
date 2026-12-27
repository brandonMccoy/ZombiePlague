import * as THREE from 'three';
import { stirWoods } from '../../assets/woods';
import { Crow, Flock } from '../../assets/crows';
import { HUB, TAIL_HUB } from '../../assets/helicopter';
import { BEATS, type ShotId } from '../../data/rescue';
import { clamp, lerp, makeRng } from '../../sim/math';
import { CELL, Sprites } from '../sprites';
import { tracer } from './crew';
import { City, Roost, Woods, dimSoil } from './land';
import { easeIn, mix3, over, smooth, type P3 } from './rig';
import type { FilmSet, Kit } from './rescue';
import { NightDome } from './sky';

const r = () => Math.random() - 0.5;
const PI = Math.PI, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const BIRDS = 620;
/** Where the crows sit and wait, and how high over it the lens is. */
const ROOST = { x: 150, y: 7.2, z: 40 };
const UP = V(0, 1, 0);

/** Shots 14 to 24: over the burning city, through the crows, and down. */
export class FlightSet implements FilmSet {
  readonly scene = new THREE.Scene();
  private readonly dome = new NightDome();
  private readonly city = new City();
  private readonly woods = new Woods();
  private readonly roost = new Roost(ROOST.x, ROOST.z);
  private readonly flock = new Flock(BIRDS);
  private readonly crow = new Crow();
  private readonly sprites = new Sprites(this.scene);
  private lent: THREE.Object3D[] = [];
  private id: ShotId = 'away';
  private flash = 0;
  /** Light of whatever burns on the helicopter, and where. */
  private burn = 0;
  private readonly burnAt = V();
  private readonly moonWay = V(0.25, 0.3, 1);
  /** Flight of every bird: where it was a moment ago, and numbers that are its own. */
  private readonly was = new Float32Array(BIRDS * 3);
  private readonly own: { a: number; b: number; c: number; d: number; gone: number }[] = [];
  private readonly shards: { o: THREE.Mesh; v: THREE.Vector3; w: THREE.Vector3 }[] = [];
  private readonly cracks: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private hits: { t: number; x: number; y: number; done: boolean }[] = [];
  private fired = 0;
  /** Metres around the lens that stay free of birds. */
  private clear = 0;

  constructor(private readonly kit: Kit) {
    const { on, heli } = kit, haze = 0x0b0d13, rng = makeRng(4242);
    this.scene.fog = new THREE.Fog(haze, 70, 620); this.scene.background = new THREE.Color(haze);
    this.scene.environment = on.scene.environment; this.scene.environmentIntensity = on.scene.environmentIntensity;
    this.scene.add(this.dome.mesh, this.city.root, this.woods.root, this.roost.root, this.flock.mesh, this.crow.root);
    for (let i = 0; i < BIRDS; i++) this.own.push({ a: rng(), b: rng(), c: rng(), d: rng(), gone: 0 });
    // Blades that break off when it hits the ground.
    for (let i = 0; i < 4; i++) { const o = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.05, lerp(3, 7, i / 3)), heli.hull.material); o.castShadow = true; o.visible = false; this.shards.push({ o, v: V(), w: V() }); this.scene.add(o); }
    this.cracks = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 1.15), cracked());
    this.cracks.renderOrder = 6;
  }

  enter(): void {
    dimSoil(true);
    const { on, heli } = this.kit;
    this.lent = on.scene.children.filter((o) => (o as THREE.Light).isLight || (o.type === 'Object3D' && !o.children.length));
    this.scene.add(...this.lent, heli.root, on.player.root);
    on.player.root.visible = false;
  }
  leave(): void {
    dimSoil(false);
    const { on, heli, crew } = this.kit;
    on.scene.add(...this.lent, on.player.root); this.scene.remove(heli.root); this.cracks.removeFromParent();
    heli.hull.burnt.value = 0; heli.rotor.visible = heli.tailRotor.visible = heli.glass.visible = true; heli.tailRotor.position.copy(TAIL_HUB); heli.tailRotor.rotation.set(0, 0, 0);
    crew.gunner.root.visible = crew.chief.root.visible = true; on.player.root.visible = true; this.kit.hero.gun(true);
  }

  // ---- pieces

  private fly(x: number, y: number, z: number, heading: number, pitch: number, roll: number, t: number, rough = 1): void {
    const { root } = this.kit.heli;
    root.visible = true; root.position.set(x + Math.sin(t * 0.9) * 0.12 * rough, y + Math.sin(t * 1.3) * 0.10 * rough, z);
    root.rotation.set(pitch + Math.sin(t * 1.1) * 0.012 * rough, heading + Math.sin(t * 0.6) * 0.014 * rough, roll + Math.sin(t * 1.4) * 0.018 * rough, 'YXZ');
    root.updateMatrixWorld(true);
  }
  /** A spot on the helicopter, in the world. */
  private on = (x: number, y: number, z: number): THREE.Vector3 => V(x, y, z).applyMatrix4(this.kit.heli.root.matrixWorld);
  /** A camera that rides along. */
  private inside(eye: P3, to: P3, fov: number, t: number, hand: number, roll = 0): void { const a = this.on(...eye), b = this.on(...to); this.kit.rig.look([a.x, a.y, a.z], [b.x, b.y, b.z], fov, t, hand, roll); }

  /** In the back row, held by the belts. `fear` is how hard he holds on, `turn` is where he looks: left is out of the door. */
  private rides(t: number, turn: number, down: number, fear = 0): void {
    const { hero, heli } = this.kit, m = hero.root;
    if (!hero.actor) return;
    m.visible = true; m.position.copy(this.on(0.24, 0.63, -1.75)); m.quaternion.copy(heli.root.quaternion); hero.gun(false);
    const breath = Math.sin(t * (1.7 + fear * 4)) * 0.02, j = fear * 0.05, belt = fear > 0.3;
    hero.actor.pose({
      legs: { hips: 0.52, thighL: [-1.45 + r() * j, 0.2, 0.1], calfL: 1.4 - fear * 0.3, thighR: [-1.45, -0.2, -0.1], calfR: 1.4 + fear * 0.2 },
      spine: [0.16 + down * 0.25 + breath + fear * 0.1, turn * 0.25, r() * j], head: [down * 0.5 + breath, turn * 0.75 + r() * j, 0],
      handL: belt ? { x: 0.30, y: 1.18, z: 0.10, elbow: [1, -0.6, 0.2], hand: [-2.6, 0, 0], curl: 1.8 } : { x: 0.15, y: 0.66, z: 0.42, elbow: [1, -0.4, -0.3], hand: [-1.3, 0, -0.3], curl: 0.9 },
      handR: belt ? { x: -0.24, y: 1.12, z: 0.16, elbow: [-1, -0.6, 0.2], hand: [-2.6, 0, 0], curl: 1.8 } : { x: -0.10, y: 0.66, z: 0.44, elbow: [-1, -0.4, -0.3], hand: [-1.3, 0, 0.3], curl: 0.9 },
    });
  }
  /** The crew chief on the seat by the door, a hand on the player's shoulder while `near` is 1. */
  private sits(t: number, near: number, fear = 0): void {
    const a = this.kit.crew.chief;
    a.root.visible = true; a.root.position.set(0.80, 0.63, -1.72); a.root.rotation.set(0, -0.35 * near, 0);
    a.pose({ legs: { hips: 0.52, thighL: [-1.45, 0.25, 0.1], calfL: 1.4, thighR: [-1.45, -0.2, -0.1], calfR: 1.35 }, spine: [0.12 + Math.sin(t * 1.3) * 0.015, -0.2 * near, r() * fear * 0.05], head: [0.05 - near * 0.05, -0.55 * near + fear * 0.6, 0],
      handR: { x: lerp(-0.12, -0.43, near), y: lerp(0.7, 1.12, near), z: lerp(0.42, 0.20, near), elbow: [-0.6, -1, -0.3], hand: [lerp(-1.3, -1.7, near), 0, 0], curl: 0.6 }, handL: { x: 0.16, y: 0.68, z: 0.42, elbow: [1, -0.5, -0.3], hand: [-1.3, 0, 0], curl: 0.8 } });
  }

  // ---- crows

  /** Puts bird `i` somewhere. It faces the way it moved since the last step. `slip` is the wind of a shot in which the helicopter stands still. */
  private bird(i: number, x: number, y: number, z: number, dt: number, t: number, size = 1.15, slip = 0): void {
    const w = this.was, o = this.own[i], k = i * 3;
    let vx = dt ? (x - w[k]) / dt : 0, vy = dt ? (y - w[k + 1]) / dt : 0, vz = dt ? (z - w[k + 2]) / dt + slip : 1;
    const far = Math.hypot(vx, vy, vz) || 1; vx /= far; vy /= far; vz /= far;
    w[k] = x; w[k + 1] = y; w[k + 2] = z;
    // None of them right in front of the lens, where one wing would fill the picture.
    const eye = this.kit.rig.camera.position, d = Math.hypot(x - eye.x, y - eye.y, z - eye.z), room = this.clear;
    if (d < room) { const push = room / Math.max(d, 0.05); x = eye.x + (x - eye.x) * push; y = eye.y + (y - eye.y) * push; z = eye.z + (z - eye.z) * push; }
    m4.lookAt(a3.set(vx, clamp(vy, -0.75, 0.75), vz), b3.set(0, 0, 0), UP); q4.setFromRotationMatrix(m4).multiply(q5.setFromAxisAngle(c3.set(0, 0, 1), Math.sin(t * (1 + o.b) + o.a * 9) * 0.5));
    // They beat hard on the way up and glide on the way down.
    const effort = clamp(0.75 + vy * 1.2, 0.25, 1.1);
    m4.compose(a3.set(x, y, z), q4, b3.setScalar(size * lerp(0.85, 1.2, o.c)));
    this.flock.set(i, m4, Math.sin(t * lerp(17, 25, o.d) + o.a * 40) * effort * 0.95 + 0.1, 0);
  }
  /** A crow that sits. */
  private sitter(i: number, at: THREE.Vector3, heading: number): void {
    const o = this.own[i], k = i * 3; this.was[k] = at.x; this.was[k + 1] = at.y; this.was[k + 2] = at.z;
    m4.compose(a3.set(at.x, at.y + 0.09, at.z), q4.setFromAxisAngle(UP, heading), b3.setScalar(lerp(0.95, 1.25, o.c))); this.flock.set(i, m4, -0.5, 1);
  }
  /** Where bird `i` is in the cloud round the helicopter, seen from its middle. `tight` is how close they are. */
  private round(i: number, t: number, tight: number): THREE.Vector3 {
    const o = this.own[i], out = lerp(3.5, 15, o.a ** 0.8) * tight, w = t * lerp(1.0, 2.2, o.b) * (o.c < 0.35 ? -1 : 1) + o.d * 40, tip = (o.c - 0.5) * 2.4;
    // Every so often one of them dives right through the middle.
    const dive = 1 - 0.9 * Math.max(0, Math.sin(t * lerp(1.1, 1.9, o.d) + o.a * 30)) ** 6;
    return p3.set(Math.sin(w) * out * dive, 2.2 + Math.sin(w * 0.7 + o.b * 20) * out * 0.42 + tip * 2, Math.cos(w) * out * dive * 1.25 - 1);
  }
  /** Feathers and blood where one was torn apart. */
  private bursts(at: THREE.Vector3, wind: THREE.Vector3, much = 1): void {
    const s = this.sprites;
    s.add({ look: 'blood', cell: CELL.burst + Math.floor(Math.random() * 4), x: at.x, y: at.y, z: at.z, vx: wind.x + r() * 6, vy: wind.y + r() * 5, vz: wind.z + r() * 6, size: 0.7 * much, end: 2.1 * much, life: 0.42, turn: Math.random() * 6, color: 0x7a0c08, drag: 1.4, gravity: 3, hold: 0.3 });
    s.add({ look: 'blood', cell: CELL.mist, x: at.x, y: at.y, z: at.z, vx: wind.x * 0.7, vy: wind.y, vz: wind.z * 0.7, size: 0.6 * much, end: 2.4 * much, life: 0.6, turn: Math.random() * 6, color: 0x4a0806, alpha: 0.7, drag: 1.2, hold: 0.1 });
    for (let i = 0; i < 9 * much; i++) s.add({ look: 'blood', cell: i % 3 ? CELL.streak : CELL.drops, x: at.x + r() * 0.3, y: at.y + r() * 0.3, z: at.z + r() * 0.3, vx: wind.x * 0.6 + r() * 11, vy: wind.y + r() * 9, vz: wind.z * 0.6 + r() * 11, size: 0.16 + Math.random() * 0.22, wide: 0.4, turn: Math.random() * 6, spin: r() * 18, life: 0.9 + Math.random() * 0.8, color: i % 3 ? 0x0b0b10 : 0x5a0806, drag: 1.8, gravity: 2.2, hold: 0.7 });
  }
  private sparks(at: THREE.Vector3, count: number, v: number, wind = V()): void {
    for (let i = 0; i < count; i++) this.sprites.add({ look: 'bits', cell: CELL.streak, x: at.x, y: at.y, z: at.z, vx: wind.x + r() * 2 * v, vy: wind.y + r() * 2 * v, vz: wind.z + r() * 2 * v, size: 0.13, wide: 0.16, flies: true, life: 0.3 + Math.random() * 0.6, gravity: 9, drag: 0.8, color: i % 3 ? 0xff9030 : 0xffd080, heat: 9, glows: true });
  }
  /** What a burning engine leaves in the air behind it. */
  private smoulder(at: THREE.Vector3, v: THREE.Vector3, size: number, dt: number): void {
    const s = this.sprites;
    for (let i = 0; i < 46 * dt * (0.5 + Math.random()); i++) { const c = Math.random() * 30; s.add({ look: 'fire', cell: c, last: c + 2.2, x: at.x + r() * 0.5 * size, y: at.y + r() * 0.3, z: at.z + r() * 0.5 * size, vx: v.x * 0.72, vy: v.y * 0.72 + 1.5, vz: v.z * 0.72, size: size * 0.8, end: size * 2.1, along: { x: -v.x * 0.09 + r() * 0.5, y: 0.65 - v.y * 0.05, z: -v.z * 0.09 + r() * 0.5 }, wide: 0.6, life: 0.3 + Math.random() * 0.25, heat: 1.35, hold: 0.35 }); }
    for (let i = 0; i < 34 * dt * (0.5 + Math.random()); i++) s.add({ look: 'puff', cell: 3, last: 34, x: at.x + r() * 0.6, y: at.y + 0.3, z: at.z + r() * 0.6, vx: v.x * 0.35 + r() * 2, vy: v.y * 0.2 + 1.2 + Math.random(), vz: v.z * 0.35 + r() * 2, size: size * 0.9, end: size * (3.4 + Math.random() * 2), life: 1.8 + Math.random() * 1.4, turn: Math.random() * 6, spin: r() * 0.9, color: 0x1b1816, alpha: 0.75, drag: 1.1, hold: 0.25 });
    if (Math.random() < dt * 40) this.sparks(at, 2, 4, v.clone().multiplyScalar(0.6));
    this.burn = 1; this.burnAt.copy(at);
  }
  private fireball(at: THREE.Vector3, v: THREE.Vector3, radius: number): void {
    const s = this.sprites, size = radius * 1.5;
    s.add({ look: 'bits', cell: CELL.glow, x: at.x, y: at.y, z: at.z, size: size * 4, life: 0.2, color: 0xff9040, heat: 2.4, glows: true, hold: 0 });
    for (let i = 0; i < 8; i++) { const a = i * 0.8 + r(), k = i ? radius * (0.8 + Math.random()) : 0; s.add({ look: 'blast', cell: i ? 1 : 0, last: 34.9, x: at.x, y: at.y, z: at.z, vx: v.x + Math.sin(a) * k, vy: v.y + 1 + r() * k, vz: v.z + Math.cos(a) * k, size: size * (i ? 0.5 : 1.1), end: size * (i ? 1.1 : 1.7), life: 0.8 + Math.random() * 0.7, turn: Math.random() * 6, spin: r() * 0.6, drag: 2, color: 0x1a1612, heat: 1.5, hold: 0.25 }); }
    this.sparks(at, 46, 11, v); this.flash = 2.2;
  }

  /** A burst from the door toward the cloud, and now and then one of them falls out of it. */
  private shoots(dt: number, far: number): void {
    const { crew, on, rig } = this.kit;
    crew.fire(dt, this.sprites, on.fireLights[0], (from, way) => {
      this.flash = 1; rig.shake = 0.22;
      const end = from.clone().addScaledVector(way, far * lerp(0.7, 1.5, Math.random())).add(V(r() * 3, r() * 3, r() * 3));
      tracer(this.sprites, from, end);
      if (Math.random() < 0.6) this.bursts(end, V(r() * 6, 2, r() * 6), 1.5);
    });
  }

  // ---- shots

  cut(id: ShotId): void {
    const { on, heli, crew, rig } = this.kit, rng = makeRng(id.length * 57 + id.charCodeAt(0));
    this.id = id; this.sprites.clear(); this.flash = this.burn = this.fired = 0; rig.shake = 0; this.was.fill(0);
    for (const o of this.own) o.gone = 0;
    const town = id === 'away' || id === 'cabin';
    this.city.root.visible = town; this.woods.root.visible = !town; this.roost.root.visible = !town; this.city.root.position.set(0, 0, 0); this.woods.root.position.set(0, 0, 0);
    this.roost.bough.visible = this.crow.root.visible = id === 'distance' || id === 'crow'; this.flock.send(0);
    this.roost.bough.position.set(ROOST.x, ROOST.y, ROOST.z);
    heli.root.visible = id !== 'crow' && id !== 'murder'; heli.root.position.set(0, -500, 0);
    heli.rotor.visible = heli.tailRotor.visible = heli.glass.visible = true; heli.tailRotor.position.copy(TAIL_HUB); heli.tailRotor.rotation.set(0, 0, 0);
    heli.hull.burnt.value = id === 'thrown' ? 0.12 : id === 'crash' ? 0.34 : 0; heli.hull.glow.value = 1;
    crew.gunner.root.visible = crew.chief.root.visible = true; on.player.root.visible = false;
    crew.gunner.root.rotation.set(0, 0, 0); crew.yaw = 0; crew.pitch = 0.15;
    for (const s of this.shards) s.o.visible = false;
    this.cracks.removeFromParent(); this.hits = [];
    this.clear = id === 'swarm' || id === 'spin' ? 5 : id === 'crash' ? 4 : id === 'murder' ? 2.2 : 0;
    const fog = this.scene.fog as THREE.Fog; fog.near = town ? 60 : 40; fog.far = town ? 640 : 300;
    const moon: [number, number, number] = id === 'distance' || id === 'crow' ? [0.06, 0.17, 1] : id === 'murder' ? [0.10, 0.34, 1] : id === 'dread' ? [1, 0.16, 0.42] : id === 'swarm' ? [-0.7, 0.32, -0.8] : id === 'spin' ? [0.5, 0.35, -1] : id === 'crash' ? [-0.28, 0.34, -1] : [0.34, 0.26, 1];
    this.moonWay.set(...moon).normalize();
    this.dome.set({ moon, city: town ? 1 : id === 'cockpit' ? 0.25 : 0.55, size: id === 'distance' || id === 'crow' ? 0.105 : id === 'murder' ? 0.085 : 0.03, veil: id === 'distance' || id === 'crow' || id === 'murder' ? 0.55 : 1 });
    if (id === 'away' || id === 'spin') for (const f of [...this.city.fires].sort((a, b) => Math.hypot(a.x, a.z - 80) - Math.hypot(b.x, b.z - 80)).slice(0, id === 'away' ? 26 : 0)) this.plume(f, rng);
    if (id === 'cockpit') { heli.root.add(this.cracks); this.cracks.position.set(0, 1.86, 3.55); this.cracks.rotation.set(-0.62, PI, 0); this.hits = [[0.2, 0.42, 0.12], [0.48, -0.36, 0.2], [0.72, 0.16, -0.12], [1.0, 0.02, 0.05], [1.32, -0.25, 0.15], [1.7, 0.2, 0.1], [1.9, -0.6, -0.05], [2.2, 0.4, 0.1], [2.45, 0, 0]].map(([t, x, y]) => ({ t, x, y, done: false })); }
    if (id === 'thrown') heli.glass.visible = true;
  }

  /** Smoke that already stands over a fire when the shot opens. */
  private plume(f: { x: number; y: number; z: number; size: number }, rng: () => number): void {
    for (let i = 0; i < 11; i++) { const k = i / 11, up = k * 62; this.sprites.add({ look: 'puff', cell: 8 + k * 14, last: 14 + k * 16, x: f.x + up * 0.42 + rng() * 5, y: f.y + 4 + up, z: f.z + rng() * 5, vx: 1.4, vy: 2.6, size: f.size * (1.3 + k * 4), end: f.size * (1.6 + k * 4.4), life: 9, turn: rng() * 6, spin: (rng() - 0.5) * 0.12, color: i < 3 ? 0xffa060 : 0x8c827c, alpha: 0.5 * (1 - k * 0.6), hold: 0.9 }); }
  }

  step(s: number, dt: number, t: number): void {
    const { rig, lens, heli, crew, on } = this.kit;
    this.flash = Math.max(0, this.flash - dt * 14); this.burn = Math.max(0, this.burn - dt * 6); rig.shake = Math.max(0, rig.shake - dt * 1.6); lens.shutter = 0.5;
    heli.hull.time.value = t;
    let stir = t;
    switch (this.id) {
      case 'away': {
        const z = -13 + s * 17 + s * s * 5.4, y = 45 + s * 1.2 + s * s * 0.5, k = s / 4.8;
        this.fly(0.5, y, z, 0.05, 0.13, -0.05, t); heli.turn(dt, 1); crew.fly(t); this.sits(t, 0); this.rides(t, 0, 0.3); crew.yaw = -0.5; crew.pitch = 0.5; crew.man(t);
        // He keeps firing down into the streets until they are out of reach.
        if (s < 1.7) crew.fire(dt, this.sprites, on.fireLights[0], (from, way) => { this.flash = 1; tracer(this.sprites, from, from.clone().addScaledVector(way, 60)); });
        rig.look([lerp(12.5, 9.5, k), lerp(43.6, 47.5, smooth(k)), lerp(-3, 6, k)], [0.5, y + 1.6 - k * 5, z + 1], lerp(46, 30, smooth(k)), t, 0.02, lerp(-3, 0, k));
        rig.shake = Math.max(rig.shake, 0.22 * (1 - k)); lens.focus = Math.hypot(12, z + 3); lens.open = 0.002;
        break;
      }
      case 'cabin': {
        this.fly(0, 52, 0, 0, 0.05, Math.sin(t * 0.8) * 0.025, t); this.city.root.position.set(-26, 0, 250 - s * 30); heli.turn(dt, 1);
        const k = s / 5.6, looks = over(s, 2.5, 3.9), hand = over(s, 0.7, 1.4) * (1 - over(s, 3.3, 4.1));
        // Head down, breath by breath. A hand on his shoulder. Then he looks up and out, and sees the city go by.
        this.rides(t, lerp(-0.05, 0.85, looks), lerp(0.85, 0.02, over(s, 1.2, 2.6))); this.sits(t, hand); crew.fly(t); crew.yaw = -0.2; crew.pitch = 0.25; crew.man(t, { head: [0.15, -0.3, 0.1] });
        this.inside([lerp(-0.62, -0.46, k), lerp(1.60, 1.56, k), lerp(0.62, -0.12, smooth(k))], [lerp(0.34, 0.30, k), lerp(1.24, 1.36, k), -1.7], 40, t, 0.012, 1.5);
        lens.focus = lerp(2.3, 1.72, smooth(k)); lens.open = 0.012;
        break;
      }
      case 'distance': {
        // A long lens from the ground: the helicopter crosses the moon, and something lands on the bough.
        const k = s / 5.4, x = ROOST.x + lerp(64, -16, k), lands = t - BEATS.perches;
        this.fly(x, ROOST.y + 40.5, ROOST.z + 238, -PI / 2 - 0.12, 0.09, 0.03, t); heli.turn(dt, 1); crew.fly(t); crew.man(t);
        rig.look([ROOST.x - 0.02, ROOST.y + 0.22, ROOST.z - 3.1], [ROOST.x + 1.2 - 0.5 * k, ROOST.y + 1.0, ROOST.z + 3], 19, t, 0.003, 0);
        const near = over(t, BEATS.perches - 0.1, BEATS.perches + 0.8);
        lens.focus = near ? 1 / lerp(1 / 240, 1 / 3.1, near) : 240; lens.open = 0.013;
        const seat = V(ROOST.x - 0.1, ROOST.y, ROOST.z);
        this.crow.root.visible = lands > 0; this.crow.root.position.copy(seat); this.crow.root.rotation.set(0, PI * 0.32, 0);
        this.crow.pose(0.1 - 0.25 * over(lands, 0.5, 0.7), over(lands, 0.9, 1.0) * -0.7, over(lands, 1.3, 1.4) * 0.3, 0, lands < 0.4 ? 0.35 * (1 - lands / 0.4) : 0);
        if (lands < 0 && lands > -0.8) { const u = -lands / 0.8; this.bird(0, seat.x - u * 1.5, seat.y + 0.12 + u * u * 1.0, seat.z + u * 0.7, dt, t, 1.0); this.flock.send(1); } else this.flock.send(0);
        break;
      }
      case 'crow': {
        const seat = V(ROOST.x, ROOST.y, ROOST.z), k = s / 4, caw = over(t, BEATS.caw - 0.10, BEATS.caw + 0.04) * (1 - over(t, BEATS.caw + 0.45, BEATS.caw + 0.6));
        this.crow.root.position.copy(seat); this.crow.root.rotation.set(0, PI + 0.28, 0);
        // It moves the way birds do: still, and then all at once.
        const jerk = (at: number) => over(s, at, at + 0.07);
        this.crow.pose(0.05 + 0.18 * jerk(0.9) - 0.22 * jerk(1.8) - 0.25 * caw, 0.75 - 1.35 * jerk(0.5) + 1.25 * jerk(1.7) - 0.6 * jerk(2.6), 0.35 * jerk(1.2) - 0.55 * jerk(2.1) + 0.2 * jerk(2.8), caw * 0.62 + 0.06 * jerk(2.3) * (1 - jerk(2.6)), caw * 0.4);
        rig.look([ROOST.x + 0.10, ROOST.y + lerp(0.42, 0.44, k), ROOST.z - lerp(0.92, 0.50, smooth(k))], [ROOST.x + lerp(0.0, -0.05, k), ROOST.y + lerp(0.31, 0.305, k) - caw * 0.03, ROOST.z - 0.14], 23, t, 0.0025, 0);
        lens.focus = lerp(0.80, 0.38, smooth(k)); lens.open = 0.022; rig.shake = caw * 0.05;
        break;
      }
      case 'murder': {
        const k = s / 3.2, list = this.roost.perches, n = Math.min(BIRDS, list.length);
        for (let i = 0; i < n; i++) {
          const o = this.own[i], at = list[(i * 7) % list.length], go = s - 0.25 - o.a * 1.15 - (at.z - ROOST.z) * 0.012;
          if (go <= 0) { this.sitter(i, at, PI + (o.b - 0.5) * 3); continue; }
          // Up out of the tree first, then all of them over the lens.
          const u = go, up = 2.2 * u + 3.2 * u * u * (0.5 + o.c * 0.6), side = (o.b - 0.5) * 8 * u + Math.sin(u * 3 + o.d * 20) * 0.6;
          this.bird(i, at.x + side - (at.x - ROOST.x) * 0.10 * u * u, at.y + up * 0.8, at.z - (1.0 * u + 5.2 * u * u) * (0.7 + o.d * 0.6), dt, t);
        }
        this.flock.send(n);
        rig.look([ROOST.x - 0.5, lerp(1.7, 1.5, k), ROOST.z - 1], [ROOST.x + 0.9, lerp(7.6, 10.5, smooth(k)), ROOST.z + 16], lerp(48, 54, k), t, 0.02, 2);
        lens.focus = 18; lens.open = 0.003; rig.shake = 0.1 * over(s, 0.5, 1.6);
        break;
      }
      case 'dread': {
        this.fly(0, 48, 0, 0, 0.05, 0.03, t); this.woods.root.position.set(-60, 0, 110 - s * 30); this.roost.root.visible = false; heli.turn(dt, 1); crew.fly(t);
        const k = s / 2.8, far = lerp(105, 9, k ** 0.95), sees = over(s, 0.5, 0.85), shoots = t > BEATS.fires;
        crew.yaw = lerp(-0.5, 0.36, over(s, 0.7, 1.3)) + (shoots ? Math.sin(t * 5) * 0.07 : 0); crew.pitch = lerp(0.3, -0.09, over(s, 0.7, 1.3)); crew.man(t, shoots ? {} : { head: [lerp(0.2, -0.12, sees), 0.25 * sees, 0] }); this.sits(t, 0, 1);
        for (let i = 0; i < BIRDS; i++) { const o = this.own[i], w = t * lerp(1, 2.4, o.b) + o.a * 40, wide = lerp(11, 5, k); this.bird(i, far * lerp(0.72, 1.5, o.d) + Math.sin(w) * 2.4, 50.4 + (o.a - 0.5) * wide * 1.6 + Math.sin(w * 1.3) * 1.6, far * 0.42 + (o.c - 0.5) * wide * 5.2 + Math.cos(w) * 2.4, dt, t, 1.35); }
        this.flock.send(BIRDS);
        if (shoots) this.shoots(dt, far * 0.95);
        this.inside([lerp(-0.42, -0.25, k), 1.80, lerp(-0.62, -0.5, k)], [4, 1.62, lerp(1.6, 1.75, k)], lerp(50, 46, k), t, 0.012, 2);
        lens.focus = lerp(1.7, 30, over(s, 0.25, 0.8)); lens.open = 0.008;
        break;
      }
      case 'swarm': {
        const k = s / 4.2, lurch = Math.sin(t * 7) * 0.05 * over(s, 1.2, 2.2), z = s * 24 - 230, y = 50 - easeIn(s, 2, 4.4) * 4, near = over(s, -0.3, 1.25), wind = V(0, 0, 14);
        this.fly(-70 + lurch * 4, y, z, 0.05 + lurch, 0.10 + lurch, 0.05 + lurch * 1.6 + 0.16 * over(s, 1.6, 3.4), t, 2); heli.turn(dt, 1 - 0.12 * over(s, 2, 4)); crew.fly(t); this.sits(t, 0, 1); crew.yaw = Math.sin(t * 3.1) * 0.6; crew.pitch = Math.sin(t * 2.3) * 0.2; crew.man(t);
        this.shoots(dt, 11);
        const c = heli.root.position;
        for (let i = 0; i < BIRDS; i++) { const o = this.own[i], p = this.round(i, t, lerp(1.7, 0.92, near)), late = Math.max(0, 1 - over(s, o.d * 1.0 - 0.6, o.d * 1.0 + 0.5)); this.bird(i, c.x + p.x + late * 46, c.y + p.y + late * 5, c.z + p.z + late * 16, dt, t, 1.25); }
        this.flock.send(BIRDS);
        // The rotor cuts into them, and they do not care.
        this.fired += dt * lerp(5, 30, near);
        while (this.fired > 1) { this.fired -= 1; const a = Math.random() * 6.28, d = lerp(2, 8, Math.random()), at = this.on(Math.sin(a) * d, HUB.y, Math.cos(a) * d); this.bursts(at, wind.clone().add(V(Math.cos(a) * 9, 1, -Math.sin(a) * 9)), 1.3); if (Math.random() < 0.3) this.sparks(at, 9, 7, wind); if (Math.random() < 0.3) rig.shake = 0.3; }
        const [ex, ey, ez] = mix3([15.5, 0.4, 9.5], [12, 2.2, 7.5], smooth(k));
        rig.look([c.x + ex, c.y + ey, c.z + ez], [c.x, c.y + 1.7, c.z + 0.6], lerp(48, 42, k), t, 0.05, lerp(-2, 5, k)); rig.shake = Math.max(rig.shake, 0.12);
        lens.focus = 16; lens.open = 0.003;
        break;
      }
      case 'cockpit': {
        const broken = t - BEATS.windshield, k = s / 3, panic = over(s, 0.9, 1.5), jolt = broken > 0 ? 1 : 0;
        this.fly(0, 44 - k * 5, 0, Math.sin(t * 5) * 0.03, 0.12 + 0.10 * k, Math.sin(t * 4.3) * 0.08 * panic, t, 2); this.woods.root.position.set(90, 0, 120 - s * 30); this.roost.root.visible = false; heli.turn(dt, 0.9);
        crew.fly(t, Math.sin(t * 6) * 0.4 * panic, jolt ? 0.7 + 0.3 * Math.sin(t * 9) : 0.25 * panic); crew.gunner.root.visible = crew.chief.root.visible = false;
        const u = this.cracks.material.uniforms; u.holes.value = this.hits.filter((h) => s > h.t).length; u.gone.value = over(broken, 0, 0.05); this.hits.forEach((h, i) => (u.at.value[i] as THREE.Vector2).set(h.x / 2.3 * 1.05, h.y / 1.15));
        this.cracks.updateWorldMatrix(true, false);
        const spot = (h: { x: number; y: number }) => V(-h.x, h.y, 0).applyMatrix4(this.cracks.matrixWorld);
        this.hits.forEach((h, i) => {
          const to = spot(h), left = h.t - s, thrown = -left;
          if (left > 0) { const q = Math.min(left, 0.9); this.bird(i, to.x + q * (i % 2 ? 5 : -4), to.y + q * 3, to.z + q * 30, dt, t, 1.2, -30); }
          else if (broken > 0 && h.t > 0.9) this.bird(i, to.x + Math.sin(t * 9 + i * 2) * 0.35 - h.x * 0.4, to.y - 0.1 + Math.sin(t * 7 + i) * 0.2, to.z - 0.35 - Math.min(thrown, 0.5) * 1.4, dt, t, 0.95);
          else this.bird(i, to.x, to.y + thrown * 6, to.z - 0.02 + thrown * 0.6, dt, t, 1.1, 8);
          if (left <= 0 && !h.done) {
            h.done = true; rig.shake = 0.5; this.bursts(to, V(0, 2, -1), 0.45);
            if (h.t === 1) for (let n = 0; n < 90; n++) this.sprites.add({ look: 'bits', cell: CELL.streak, x: to.x + r() * 1.7, y: to.y + r() * 0.7, z: to.z, vx: r() * 3, vy: r() * 3 + 0.5, vz: -3 - Math.random() * 6, size: 0.05 + Math.random() * 0.05, wide: 0.5, turn: Math.random() * 6, spin: r() * 20, life: 0.7, gravity: 6, color: 0xbfd4e0, heat: 0.7 });
          }
        });
        for (let i = 9; i < 190; i++) { const o = this.own[i], w = (s * lerp(0.9, 1.6, o.b) + o.a * 3) % 1.3, q = 1.3 - w; this.bird(i, (o.c - 0.5) * lerp(3, 26, q / 1.3) + Math.sin(t * 3 + i) * 0.6, 44 + 4.6 - k * 5 + (o.d - 0.35) * 13 * (0.3 + q), 5 + q * 30, dt, t, 1.2, -20); }
        this.flock.send(190);
        this.inside([0.02, 1.86, lerp(2.02, 2.16, k)], [0, 1.62, 5], 64, t, 0.02, Math.sin(t * 4.3) * 5 * panic);
        lens.focus = 1.9; lens.open = 0.006; rig.shake = Math.max(rig.shake, 0.10 + 0.25 * jolt);
        break;
      }
      case 'spin': {
        const engine = t - BEATS.engine, tail = t - BEATS.tail, k = s / 3.8, turn = tail > 0 ? tail * tail * 2.3 + tail * 0.6 : 0, x = -70 + Math.sin(s) * 1.5, y = 58 - s * 1.6 - easeIn(s, 1.8, 4.2) * 15, z = s * 20 - 260;
        this.fly(x, y, z, 0.3 + turn, 0.12 + Math.sin(t * 6) * 0.05, 0.10 + 0.24 * over(tail, 0, 1), t, 2); heli.turn(dt, 1 - 0.3 * over(engine, 0, 1.6), tail > 0 ? 0 : 1); crew.fly(t, 0.6, 0.6); this.sits(t, 0, 1); crew.yaw = 0; crew.man(t);
        const wind = V(0, -3, 16), stack = this.on(0.5, 3.0, -1.9);
        if (engine > 0) { if (engine - dt <= 0) { this.fireball(stack, wind, 3.4); rig.shake = 1; } this.smoulder(stack, wind, 1.5, dt); heli.hull.burnt.value = 0.30 * over(engine, 0, 2.6); }
        const gear = this.on(TAIL_HUB.x, TAIL_HUB.y, TAIL_HUB.z);
        if (tail > 0) {
          if (tail - dt <= 0) { this.fireball(gear, wind, 1.7); rig.shake = 0.8; }
          this.sparks(gear, Math.random() < dt * 60 ? 5 : 0, 6, wind);
          // The tail rotor goes its own way.
          heli.tailRotor.position.set(TAIL_HUB.x - tail * 9, TAIL_HUB.y + tail * 5 - tail * tail * 5, TAIL_HUB.z - tail * 7); heli.tailRotor.rotation.set(0, tail * 5, tail * 7); heli.tailRotor.visible = tail < 1.6; heli.turn(0, 0.7, 0.4 * Math.max(0.3, 1 - tail));
        }
        const c = heli.root.position;
        for (let i = 0; i < BIRDS; i++) { const p = this.round(i, t, lerp(1.05, 2.1, over(engine, 0, 2.0))); this.bird(i, c.x + p.x, c.y + p.y + 1 + over(engine, 0.2, 2.4) * 9 * this.own[i].a, c.z + p.z - over(engine, 0, 3) * 9 * this.own[i].b, dt, t, 1.25); }
        this.flock.send(340);
        const [ex, ey, ez] = mix3([-15, -4.5, 12], [-19, 3, 17], smooth(k));
        rig.look([c.x + ex, c.y + ey, c.z + ez], [c.x, c.y + 1.4, c.z - 1.5], lerp(46, 42, k), t, 0.06, lerp(3, -6, k)); rig.shake = Math.max(rig.shake, 0.12);
        lens.focus = 20; lens.open = 0.002;
        break;
      }
      case 'thrown': {
        const k = s / 2.8, out = t - BEATS.falls, turn = 1.4 + s * 3.4 + s * s * 0.4;
        this.fly(0, 34 - s * 6.4, 0, turn, 0.10 + Math.sin(t * 5) * 0.06, 0.34 + 0.10 * Math.sin(t * 4.1), t, 1); this.woods.root.position.set(70, 0, 170); this.roost.root.visible = false; heli.turn(dt, 0.75, 0); heli.tailRotor.visible = false; crew.fly(t, 0.8, 0.8);
        this.sits(t, 0, 1); this.rides(t, 0.95, -0.05, 1);
        crew.yaw = Math.sin(t * 3) * 0.5; crew.pitch = -0.2 + Math.sin(t * 4) * 0.3; crew.man(t);
        const g = crew.gunner, slip = over(s, 0.35, 0.95), fell = Math.max(0, out);
        if (slip > 0) {
          // His knees go from under him, he hangs on the gun by his hands, and then there is nothing left to hold.
          g.root.position.set(lerp(g.root.position.x, 1.02, slip) + fell * 3.2 + fell * fell * 7, 0.63 - slip * 0.34 - fell * 0.8 - fell * fell * 4, g.root.position.z - slip * 0.15 - fell * 2.4); g.root.rotation.set(fell * 2.6, PI / 2 + PI * 0.92 * slip + fell * 1.4, fell * 1.1);
          const kick = Math.sin(t * 11) * 0.4, reach: P3 = fell > 0 ? [0.32, 1.62, 0.34] : [0.16, 1.42, 0.30];
          g.pose({ legs: { hips: lerp(0.56, 0.72, slip), tilt: -0.55 * slip, thighL: [0.35 + kick, 0.1, 0.15], calfL: 0.6, footL: 0.3, thighR: [0.25 - kick, -0.1, -0.15], calfR: 0.8, footR: 0.3 }, spine: [0.1, 0, 0], head: [-0.45, 0, 0], handL: { x: reach[0], y: reach[1], z: reach[2], elbow: [1, -0.4, 0], hand: [-2.3, 0, 0], curl: fell > 0 ? 0.1 : 1.5 }, handR: { x: -reach[0], y: reach[1] - 0.06, z: reach[2] + 0.06, elbow: [-1, -0.4, 0], hand: [-2.3, 0, 0], curl: fell > 0 ? 0.1 : 1.5 } });
        }
        for (let i = 0; i < 260; i++) { const p = this.round(i, t, 0.9); if (Math.abs(p.x) < 2 && p.y < 3.4 && Math.abs(p.z) < 7) p.x = 2.4 * Math.sign(p.x || 1); const c = heli.root.position; this.bird(i, c.x + p.x, c.y + p.y, c.z + p.z, dt, t, 1.2); }
        this.flock.send(260);
        if (Math.random() < dt * 22) this.sparks(this.on(-0.4 + r(), 2.0, r() * 2), 6, 2.4);
        // Smoke gets drawn in through the door.
        if (Math.random() < dt * 26) { const at = this.on(1.4, 1.9 + r() * 0.5, r() * 1.6), v = this.on(-0.6, 1.8, 0).sub(at); this.sprites.add({ look: 'puff', cell: 3, last: 34, x: at.x, y: at.y, z: at.z, vx: v.x, vy: v.y, vz: v.z, size: 0.5, end: 1.6, life: 0.9, turn: Math.random() * 6, color: 0x2a2522, alpha: 0.35, drag: 1, hold: 0.1 }); }
        this.burn = 0.7 + r() * 0.4; this.burnAt.copy(this.on(1.9, 3.3, -1.0));
        this.inside([lerp(-0.86, -0.72, k), 1.66, lerp(1.02, 0.9, k)], [lerp(0.9, 1.25, over(s, 0.4, 1.3)), lerp(1.25, 0.95, over(s, 0.6, 1.5)), lerp(-0.7, -0.15, over(s, 0.3, 1.2))], 60, t, 0.03, 8 + Math.sin(t * 5) * 6);
        lens.focus = 2.1; lens.open = 0.004; rig.shake = Math.max(rig.shake, 0.3);
        break;
      }
      case 'crash': this.crash(s, dt, t); stir = t; break;
    }
    // Everything that is out there on its own.
    for (const o of this.shards) if (o.o.visible) { o.v.y -= 9.8 * dt; o.o.position.addScaledVector(o.v, dt); if (o.o.position.y < 0.15) { o.o.position.y = 0.15; o.v.y *= -0.35; o.v.multiplyScalar(0.7); o.w.multiplyScalar(0.6); } o.o.rotation.x += o.w.x * dt; o.o.rotation.y += o.w.y * dt; o.o.rotation.z += o.w.z * dt; }
    this.sprites.update(dt);
    stirWoods(stir, 1e4, 1e4);
    this.light(t); this.dome.follow(rig.camera, t);
  }

  /** Over the trees, spinning, into the field, and all the way up to the lens. Then a moment of silence. */
  private crash(s: number, dt: number, t: number): void {
    const { rig, lens, heli, crew, hero } = this.kit, T = BEATS.ground - 92.2, down = s - T, boom = t - BEATS.blast;
    const speed = 31, slide = (u: number) => 31 * (1 - Math.exp(-u * 1.15)) / 1.15, z = down < 0 ? -31 + down * speed : -31 + slide(down), x = lerp(-9, -1.1, clamp(s / 3.4, 0, 1)), fall = clamp(s / T, 0, 1);
    const y = down < 0 ? lerp(24, -0.35, fall ** 1.7) : -0.35 + Math.abs(Math.sin(clamp(down, 0, 0.7) / 0.7 * PI)) * 0.9;
    const turn = down < 0 ? 0.5 - (1 - fall) * 5.4 : 0.5 + 0.55 * (1 - Math.exp(-down * 1.6)), v = down < 0 ? speed : 27 * Math.exp(-down * 1.15), pitch = down < 0 ? lerp(0.05, 0.24, fall) : lerp(0.24, 0.07, over(down, 0, 0.5)) , roll = down < 0 ? 0.30 : lerp(0.30, 0.15, over(down, 0, 0.6)) + Math.sin(down * 17) * 0.05 * Math.exp(-down * 2);
    this.fly(x, y, z, turn, pitch, roll, t, 0); heli.tailRotor.visible = false; heli.turn(dt, 0.7, 0); heli.rotor.visible = down < 0; crew.fly(t, 1, 1); crew.gunner.root.visible = false; this.sits(t, 0, 1);
    const go = V(3, down < 0 ? -10 : 0, v), stack = this.on(0.5, 3.0, -1.9), s_ = this.sprites;
    this.smoulder(stack, go, lerp(1.7, 1.3, over(down, 1, 2)), dt);
    // It takes the tops off the last trees.
    if (down < -0.35 && down > -1.1 && Math.random() < dt * 50) for (let i = 0; i < 6; i++) { const at = this.on(r() * 12, 0, r() * 4); s_.add({ look: 'blood', cell: CELL.streak, x: at.x, y: at.y, z: at.z, vx: r() * 12, vy: 3 + r() * 8, vz: 14 + r() * 10, size: 0.4 + Math.random() * 0.7, wide: 0.3, turn: Math.random() * 6, spin: r() * 12, life: 1.6, gravity: 8, color: 0x1a2212, drag: 0.4, hold: 0.9 }); }
    if (down >= 0 && down - dt < 0) {
      rig.shake = 0.9; this.fireball(this.on(0, 1, -3), V(0, 2, 10), 3.2); heli.hull.burnt.value = 0.42;
      const hub = this.on(HUB.x, HUB.y, HUB.z);
      this.shards.forEach((o, i) => { const a = i * 1.7 + 0.4; o.o.visible = true; o.o.position.set(hub.x + Math.sin(a) * 4, hub.y - 0.4, hub.z + Math.cos(a) * 4); o.o.rotation.set(0, a, 0); o.v.set(Math.cos(a) * 15, 7 + i * 2, 11 - Math.sin(a) * 14); o.w.set(r() * 14, 9 + r() * 8, r() * 14); });
    }
    if (down > 0 && v > 1) {
      // Earth thrown ahead and to both sides, and sparks from under the belly.
      const k = v / 27;
      for (let i = 0; i < 100 * dt * k + Math.random(); i++) { const m = i % 2 ? 1 : -1, at = this.on(m * 1.3, 0.2, 2.5 + r() * 5); s_.add({ look: 'puff', cell: 2, last: 34, x: at.x, y: 0.4, z: at.z, vx: m * (3 + Math.random() * 6) * k, vy: 2 + Math.random() * 6 * k, vz: v * 0.55, size: 0.6, end: 2.6 + Math.random() * 2.4, life: 0.9 + Math.random() * 0.9, turn: Math.random() * 6, color: 0x8a6c4c, alpha: 0.75, drag: 1.6, gravity: 3, hold: 0.25 }); }
      for (let i = 0; i < 190 * dt * k; i++) { const at = this.on(r() * 3, 0.2, 2 + r() * 6); s_.add({ look: 'blood', cell: CELL.drops, x: at.x, y: 0.3, z: at.z, vx: r() * 14 * k, vy: 3 + Math.random() * 8 * k, vz: v * (0.6 + Math.random() * 0.6), size: 0.10 + Math.random() * 0.26, turn: Math.random() * 6, spin: r() * 14, life: 1.4, gravity: 11, color: 0x4a3625, hold: 0.95 }); }
      if (Math.random() < dt * 50 * k) this.sparks(this.on(r() * 2, 0.3, 3 + r() * 4), 10, 7, V(0, 3, v * 0.7));
      rig.shake = Math.max(rig.shake, 0.5 * k);
    }
    // He is flung out of the door and rolls through the grass.
    const flung = down - 0.55;
    if (hero.actor) {
      const m = hero.root; m.visible = flung > 0;
      if (flung > 0) {
        const u = 1 - Math.exp(-flung * 3), air = flung < 0.62 ? Math.sin(flung / 0.62 * PI) * 1.4 + 0.75 * (1 - flung / 0.62) : 0;
        m.rotation.order = 'YXZ'; m.position.set(-1.5 + u * 6.7, 0.16 + air, -14.5 + u * 14.6); m.rotation.set(-PI / 2 + (1 - u) * 5.2, 1.1 + (1 - u) * 2, (1 - u) * 7); hero.gun(false);
        const limp = Math.sin(flung * 9) * (1 - u);
        hero.actor.pose({ legs: { hips: 0.95, thighL: [-0.5 + limp, 0, 0.2], calfL: 0.8, thighR: [-0.2 - limp, 0, -0.2], calfR: 0.5 }, spine: [0.1, 0.1, limp * 0.3], head: [limp * 0.5, 0.4, 0.1], handL: { x: 0.45, y: 1.2 + limp * 0.4, z: 0.15, elbow: [1, 0, -0.3], hand: [-1, 0, 0], curl: 0.4 }, handR: { x: -0.4, y: 0.9 - limp * 0.4, z: 0.1, elbow: [-1, 0, -0.3], hand: [-1, 0, 0], curl: 0.4 } });
      }
    }
    for (let i = 0; i < 230; i++) { const p = this.round(i, t, 1.5); this.bird(i, -4 + p.x * 1.4, 19 + p.y * 1.1 + 0.8 * s, Math.min(z, -24) + p.z * 1.2, dt, t, 1.2); }
    this.flock.send(230);
    if (boom >= 0) { if (boom - dt < 0) { const c = this.on(0, 1.4, -0.5); this.fireball(c, V(0, 3, 6), 7.5); this.fireball(c.clone().add(V(0, 2, 1)), V(1, 5, 9), 5); rig.shake = 2; } this.flash = Math.max(this.flash, 5); }
    const shy = over(down, 0.1, 1.2);
    rig.look([lerp(3.2, 3.6, shy), lerp(1.0, 1.05, shy), 4.5 + easeIn(boom, 0, 0.8) * 2], [lerp(x * 0.8, x + 0.4, shy), lerp(down < 0 ? y * 0.72 + 1.6 : 1.9, 1.75, shy), z], lerp(44, 40, shy), t, 0.02, lerp(-2, 1.5, shy) + easeIn(boom, 0, 0.8) * 14);
    lens.focus = Math.max(4, Math.hypot(z - 4.5, 4)); lens.open = 0.004;
  }

  private light(t: number): void {
    const { on, rig, heli } = this.kit, { id } = this; this.scene.environmentIntensity = on.scene.environmentIntensity * (id === 'crash' ? 0.35 : 1);
    const eye = rig.camera.position, look = rig.camera.getWorldDirection(V()), indoor = id === 'cabin' || id === 'dread' || id === 'cockpit' || id === 'thrown';
    const mid = heli.root.visible ? heli.root.position.clone() : eye.clone().addScaledVector(look, id === 'crow' ? 0.5 : 14);
    if (id === 'distance') mid.set(ROOST.x, ROOST.y, ROOST.z);
    if (id === 'crash') mid.set(0, 0, Math.max(mid.z, -26) + 4);
    on.moon.target.position.copy(mid); on.moon.position.copy(mid).addScaledVector(this.moonWay, 34);
    on.moon.intensity = id === 'crow' || id === 'distance' ? 1.1 : id === 'crash' ? 0.42 : id === 'murder' ? 2 : indoor ? 1.9 : 1.6;
    on.lampLights.forEach((l) => { l.intensity = 0; });
    // The moon's edge on the crow, without turning the whole forest white.
    if (id === 'crow' || id === 'distance') { const l = on.lampLights[0]; l.position.set(ROOST.x + 0.8, ROOST.y + 1.6, ROOST.z + 2.4); l.target.position.set(ROOST.x, ROOST.y + 0.25, ROOST.z); l.target.updateMatrixWorld(); l.color.setHex(0xc4d6ff); l.angle = 0.4; l.distance = 8; l.intensity = 13; } on.torch.intensity = 0;
    if (!indoor && id !== 'crow' && id !== 'murder') {
      // Its own searchlight, still on.
      const from = this.on(0, 0.25, 3.2), to = this.on(0, -14, 26);
      on.torch.position.copy(from); on.torch.target.position.copy(to); on.torch.color.setHex(0xe8f0ff); on.torch.distance = 90; on.torch.angle = 0.3; on.torch.intensity = id === 'crash' && t > BEATS.ground ? 0 : id === 'crash' ? 160 : 500;
      this.sprites.add({ look: 'bits', cell: CELL.glow, x: from.x, y: from.y, z: from.z, size: id === 'distance' ? 5 : 2.4, life: 0.02, color: 0xdfe9ff, heat: id === 'distance' ? 1.4 : 2.4, glows: true, hold: 1 });
      // The red light on its belly and tail.
      if (t % 1.1 < 0.12 && t < BEATS.ground) { const at = this.on(0, 4.0, -8.6); this.sprites.add({ look: 'bits', cell: CELL.glow, x: at.x, y: at.y, z: at.z, size: id === 'distance' ? 5 : 2.2, life: 0.02, color: 0xff2410, heat: 2, glows: true, hold: 1 }); }
    }
    const [gun, warm] = on.fireLights, k = this.burn * (0.85 + 0.15 * Math.sin(t * 31) + 0.12 * Math.sin(t * 47));
    gun.color.setHex(0xffa850); gun.intensity = this.flash * (indoor ? 16 : id === 'crash' ? 260 : 90); gun.distance = 60;
    if (id === 'crash' || id === 'spin') { const at = this.on(0.5, 3.4, 0.5); if (this.flash > 1 || id === 'crash') gun.position.copy(at); }
    warm.color.setHex(k > 0 ? 0xff7a2c : id === 'cabin' ? 0xffa45c : 0xff8a4a); warm.distance = 40;
    if (k > 0) { warm.position.copy(this.burnAt).add(V(0, 0.8, 0)); warm.intensity = k * (indoor ? 14 : 170); }
    else if (id === 'cabin') { warm.position.copy(this.on(1.7, 1.75, 0.1)); warm.intensity = 5.5 * (1 + 0.5 * Math.sin(t * 1.9) * Math.sin(t * 0.7 + 1) + 0.12 * Math.sin(t * 9)); warm.distance = 9; }
    else if (indoor) { warm.position.copy(this.on(id === 'cockpit' ? -0.5 : -0.4, 1.95, id === 'cockpit' ? 1.6 : -0.9)); warm.intensity = 2.2; warm.distance = 7; }
    else if (id === 'crow' || id === 'distance') { warm.color.setHex(0xb8c4dc); warm.position.set(ROOST.x + 0.9, ROOST.y + 0.9, ROOST.z - 1.5); warm.intensity = 1.7; warm.distance = 8; }
    else { warm.position.set(mid.x + 6, mid.y - 9, mid.z + 4); warm.intensity = id === 'murder' ? 0 : id === 'away' ? 130 : 34; }
    const alarm = indoor && t > BEATS.windshield - 1;
    on.beacon.color.setHex(alarm ? 0xff1a0c : 0xffc890); on.beacon.position.copy(this.on(0.1, 2.0, id === 'cockpit' ? 3.1 : -0.3)); on.beacon.distance = 7; on.beacon.intensity = !indoor ? 0 : alarm ? (Math.sin(t * 13) > 0 ? 7 : 0.6) : 1.5;
    on.bounce.position.set(eye.x, eye.y + 0.5, eye.z); on.bounce.intensity = id === 'crow' ? 0.10 : indoor ? 0.9 : id === 'crash' ? 2 : 3;
    const { lights } = on.post;
    lights.forEach((l) => { l.power = 0; });
    [gun, warm].forEach((l, i) => { const o = lights[i]; o.x = l.position.x; o.y = l.position.y; o.z = l.position.z; o.cone = false; o.color.copy(l.color); o.power = l.intensity * 0.0011 * (indoor ? 4 : 1); });
    on.post.ground = id === 'crash' ? -2 : -300;
  }
}
const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), q5 = new THREE.Quaternion(), a3 = V(), b3 = V(), c3 = V(), p3 = V();

/** The windshield once birds have hit it: a star of cracks for each, blood that runs, and in the end nothing but a rim of splinters. */
function cracked(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
    uniforms: { at: { value: Array.from({ length: 9 }, () => new THREE.Vector2()) }, holes: { value: 0 }, gone: { value: 0 } },
    vertexShader: 'varying vec2 vP; void main() { vP = uv - 0.5; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */`
      varying vec2 vP; uniform vec2 at[9]; uniform float holes, gone;
      float h(float n) { return fract(sin(n * 91.7) * 43758.5); }
      void main() {
        float line = 0.0, blood = 0.0; vec2 q = vP * vec2(2.3, 1.15);
        for (int i = 0; i < 9; i++) {
          if (float(i) >= holes) break;
          vec2 d = q - at[i] * vec2(2.3, 1.15); float r = length(d), a = atan(d.y, d.x), n = 13.0 + h(float(i)) * 6.0, k = a / 6.2831853 * n + sin(floor(r * 9.0) * 3.7 + float(i)) * 0.05, id = floor(k);
          float reach = 0.20 + 0.42 * h(id + float(i) * 7.0), ray = smoothstep(0.0028, 0.0, abs(fract(k) - 0.5) / n * 6.28 * r) * step(r, reach);
          float ring = smoothstep(0.004, 0.0, abs(r - (0.06 + 0.07 * floor(r / 0.07 + 0.5)) * (0.9 + 0.2 * h(id)))) * step(r, 0.24);
          line = max(line, max(ray, ring * 0.8) + smoothstep(0.05, 0.0, r) * 0.5);
          float blob = r * (1.0 + 0.45 * sin(a * 5.0 + float(i)) + 0.25 * sin(a * 11.0)), run = smoothstep(0.03, 0.0, abs(d.x + 0.02 * sin(d.y * 20.0))) * step(d.y, 0.0) * smoothstep(-0.34, 0.0, d.y);
          blood = max(blood, max(smoothstep(0.13, 0.08, blob), run * 0.85));
        }
        float rim = max(abs(vP.x), abs(vP.y)) * 2.0 + 0.10 * sin(atan(vP.y, vP.x) * 23.0) + 0.06 * sin(atan(vP.y, vP.x) * 41.0), left = mix(1.0, smoothstep(0.62, 0.66, rim), gone);
        float edge = smoothstep(1.0, 0.93, max(abs(vP.x), abs(vP.y)) * 2.0), alpha = clamp(line * 0.75 + blood * 0.93, 0.0, 1.0) * left * edge;
        gl_FragColor = vec4(mix(vec3(0.30, 0.34, 0.38), vec3(0.10, 0.006, 0.004), clamp(blood * 1.4, 0.0, 1.0)), alpha);
      }`,
  });
}
