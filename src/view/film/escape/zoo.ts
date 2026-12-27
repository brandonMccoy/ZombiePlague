import * as THREE from 'three';
import { BONE, CLAWS, DEN, groundOf, LEDGE, makeZoo, POOL, SIGN, wallAt } from '../../../assets/zoo';
import { stirWoods } from '../../../assets/woods';
import { ESCAPE_BEATS as B, type EscapeShot } from '../../../data/escape';
import { clamp, lerp } from '../../../sim/math';
import { CELL, Sprites } from '../../sprites';
import { easeIn, mix3, over, smooth, type Bearing, type P3 } from '../rig';
import { NightDome } from '../sky';
import { LION_STEP, makeLion } from './cast';
import type { EscapeKit, EscapeSet } from './escape';

const r = () => Math.random() - 0.5, PI = Math.PI, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
/** Where they lie down in the grass, and which way their head points: at the den, which they do not see. */
const REST = { x: 0.35, z: -4.7, turn: -0.12 };
/** Where the lion lies in the dark, and where it stops. */
const LAIR = { x: DEN.x, z: DEN.z + 0.9 }, STOPS = { x: 0.95, z: DEN.z + 0.9 + 4 * LION_STEP + 0.6 };
/** The burning tent, far away over the trees. */
const TENT = V(7.6, 0, 70);

/** The lion enclosure at night, from the branches over it to the roar. The pool is in the middle, the park toward +z. */
export class ZooSet implements EscapeSet {
  readonly scene = new THREE.Scene();
  private readonly dome = new NightDome();
  private readonly zoo = makeZoo();
  private readonly lion = makeLion();
  private readonly sprites = new Sprites(this.scene);
  private lent: THREE.Object3D[] = [];
  private id: EscapeShot = 'branches';
  private glow = 0;

  constructor(private readonly kit: EscapeKit) {
    const { on } = kit, haze = 0x0a0e15;
    this.scene.fog = new THREE.Fog(haze, 14, 85); this.scene.background = new THREE.Color(haze); this.scene.environment = on.scene.environment;
    this.sprites.lift.value.setRGB(0.13, 0.16, 0.21); this.scene.add(this.dome.mesh, this.zoo.root, this.lion.root);
  }

  enter(): void { const { on } = this.kit; this.lent = on.scene.children.filter((o) => (o as THREE.Light).isLight || (o.type === 'Object3D' && !o.children.length)); this.scene.add(...this.lent, on.player.root); }
  leave(): void { const { on } = this.kit; on.scene.add(...this.lent, on.player.root); on.player.root.visible = true; on.player.root.rotation.order = 'XYZ'; on.player.root.rotation.set(0, 0, 0); this.kit.hero.gun(true); }

  // ---- pieces

  /** The body with its hips at `at`, turned as said. */
  private body(at: THREE.Vector3, x: number, y: number, z: number, b: Bearing): void {
    const { hero } = this.kit, m = hero.root; if (!hero.actor) return;
    m.visible = true; m.rotation.order = 'YXZ'; m.rotation.set(x, y, z); m.position.set(0, -0.95, 0).applyEuler(m.rotation).add(at); hero.gun(false); hero.actor.pose(b);
  }
  private tumble(at: THREE.Vector3, x: number, y: number, z: number, t: number, k = 1): void {
    const w = (a: number, b: number) => Math.sin(t * a + b) * k;
    this.body(at, x, y, z, { legs: { hips: 0.95, thighL: [-0.7 + w(9, 0) * 0.5, 0, 0.15], calfL: 0.9 + w(8, 1) * 0.4, thighR: [-0.2 + w(10, 2) * 0.5, 0, -0.15], calfR: 0.7 + w(9, 3) * 0.4 }, spine: [0.25 + w(7, 1) * 0.15, w(6, 0) * 0.2, 0], head: [0.25, w(7, 2) * 0.3, 0], handL: { x: 0.35, y: 1.5 + w(9, 1) * 0.2, z: 0.35, elbow: [1, 0, -0.3], hand: [-1.6, 0, 0], curl: 0.4 }, handR: { x: -0.32, y: 1.55 + w(8, 2) * 0.2, z: 0.34, elbow: [-1, 0, -0.3], hand: [-1.6, 0, 0], curl: 0.4 } });
  }
  private splinters(at: THREE.Vector3, count: number, way: THREE.Vector3): void {
    for (let i = 0; i < count; i++) this.sprites.add({ look: 'blood', cell: CELL.streak, x: at.x + r() * 0.8, y: at.y + r() * 0.5, z: at.z + r() * 0.8, vx: way.x + r() * 7, vy: way.y + r() * 6, vz: way.z + r() * 7, size: 0.16 + Math.random() * 0.5, wide: 0.10, turn: Math.random() * 6, spin: r() * 16, life: 1.6, gravity: 9, color: 0x5a4630, hold: 0.9 });
    for (let i = 0; i < count / 6; i++) this.sprites.add({ look: 'puff', cell: 3, last: 34, x: at.x + r(), y: at.y + r(), z: at.z + r(), vx: r() * 2, vy: r(), vz: r() * 2, size: 0.4, end: 1.5, life: 1, turn: Math.random() * 6, color: 0x6a5a48, alpha: 0.35, drag: 2 });
  }
  private wave(i: number, x: number, z: number, since: number, power: number): void { this.zoo.puddle.waves.value[i].set(x, z, Math.max(0, since), since > 0 ? power : 0); }
  private drips(at: THREE.Vector3, dt: number, much: number): void { for (let i = much * dt; i > Math.random(); i--) this.sprites.add({ look: 'blood', cell: CELL.drops, x: at.x + r() * 0.5, y: at.y + r() * 0.2, z: at.z + r() * 0.5, vy: -0.3, size: 0.03, life: 0.7, gravity: 9, color: 0x6a6456, hold: 0.9 }); }
  private mist(dt: number): void { for (let i = 1.6 * dt; i > Math.random(); i--) this.sprites.add({ look: 'puff', cell: 3, last: 34, x: r() * 20, y: 0.4, z: r() * 20, vx: 0.12, vy: 0.02, size: 3, end: 5, life: 7, turn: Math.random() * 6, spin: r() * 0.1, color: 0x8a94a4, alpha: 0.12, hold: 0.4 }); }
  /** What still burns behind the trees. */
  private far(dt: number): void {
    for (let i = 7 * dt; i > Math.random(); i--) { const c = Math.random() * 30; this.sprites.add({ look: 'fire', cell: c, last: c + 1.6, x: TENT.x + r() * 34, y: 8 + r() * 4, z: TENT.z + r() * 10, vy: 3, size: 9, end: 16, along: { x: r() * 0.3, y: 1, z: 0 }, wide: 0.6, life: 1.4 + Math.random(), heat: 1.3, hold: 0.4 }); }
    for (let i = 2.6 * dt; i > Math.random(); i--) this.sprites.add({ look: 'puff', cell: 3, last: 34, x: TENT.x + r() * 26, y: 18, z: TENT.z, vx: 1.6, vy: 5, size: 11, end: 34, life: 8, turn: Math.random() * 6, spin: r() * 0.1, color: 0xb0603a, alpha: 0.5, hold: 0.3 });
    this.sprites.add({ look: 'bits', cell: CELL.glow, x: TENT.x, y: 10, z: TENT.z, size: 95 * (1 + 0.04 * Math.sin(this.kit.lens.focus)), life: 0.02, color: 0xff6a28, heat: 0.10, glows: true, hold: 1 });
  }
  /** Flat on their back in the grass. `laugh` shakes the chest, `up` 0..1 raises them on their elbows, `look` turns the head over the shoulder. */
  private lies(t: number, laugh: number, up = 0, look = 0, fear = 0): void {
    const y = groundOf(REST.x, REST.z) + 0.10, breath = Math.sin(t * (fear ? 5.5 : 2.6)) * (0.03 + 0.02 * fear), shake = laugh * (0.045 * Math.sin(t * 23) + 0.03 * Math.sin(t * 17 + 1));
    this.body(V(REST.x, y, REST.z), -1.24 + up * 0.10, REST.turn, 0, { // He lies against his pack.
      legs: { hips: 0.95, thighL: [-1.20 + up * 0.1, 0.1, 0.12], calfL: 1.35, footL: 0.45, thighR: [-0.44 - up * 0.2, 0, -0.16], calfR: 0.12 + up * 0.5, footR: 0.3 },
      spine: [0.10 + breath + shake + up * 0.45, look * 0.35, 0], head: [-0.16 + shake * 1.6 - laugh * 0.12 + up * 0.05, 0.06 * Math.sin(t * 0.8) * (1 - up) + look * 1.05, 0],
      handL: up > 0 ? { x: 0.42, y: 1.02, z: lerp(0.10, -0.42, up), elbow: [1, 0, -1], hand: [-0.3, 0, 0], curl: 0.4 } : { x: 0.50, y: 0.98, z: -0.10, elbow: [1, 0, 0.1], hand: [-0.5, 0, -1.2], curl: 0.6 },
      handR: up > 0 ? { x: -0.44, y: 1.0, z: lerp(0.0, -0.42, up), elbow: [-1, 0, -1], hand: [-0.3, 0, 0], curl: 0.4 } : { x: -0.62, y: 1.25, z: -0.02, elbow: [-1, 0, 0.2], hand: [-0.6, 0, 1.2], curl: 0.4 },
    });
  }
  /** Where the face is, as it was drawn last. */
  private face(): THREE.Vector3 { const { hero } = this.kit; hero.root.updateMatrixWorld(true); return hero.actor?.person.bones.head.getWorldPosition(V()) ?? V(REST.x, 0.3, REST.z - 0.7); }
  /** Turned round to it, sitting, pushing away on heels and hands. */
  private backs(t: number, k: number): void {
    const z = REST.z - 0.55 + 0.22 * k, breath = Math.sin(t * 6.5) * 0.035;
    this.body(V(REST.x, groundOf(REST.x, z) + 0.13, z), -0.50, PI - 0.06, 0, { legs: { hips: 0.95, thighL: [-1.45, 0.1, 0.10], calfL: 1.55, footL: 0.3, thighR: [-1.15 - 0.3 * k, -0.1, -0.10], calfR: 1.05 + 0.4 * k, footR: 0.3 }, spine: [0.22 + breath, 0.05, 0], head: [0.24 - breath, 0.04 * Math.sin(t * 2), 0], handL: { x: 0.40, y: 1.02, z: -0.42, elbow: [1, 0, -1], hand: [-0.3, 0, 0], curl: 0.4 }, handR: { x: -0.42, y: 1.0, z: -0.42, elbow: [-1, 0, -1], hand: [-0.3, 0, 0], curl: 0.4 } });
  }
  /** `walked` metres out of the den. */
  private prowls(t: number, o: { rise?: number; steps?: number; headLow?: number; snarl?: number; roar?: number; eyes?: number; turn?: number }): void {
    const steps = o.steps ?? 0, k = clamp(steps * LION_STEP / Math.hypot(STOPS.x - LAIR.x, STOPS.z - LAIR.z), 0, 1.2), x = lerp(LAIR.x, STOPS.x, k), z = lerp(LAIR.z, STOPS.z, k), breath = 0.5 - 0.5 * Math.cos((t - B.breath[0]) * 2 * PI / 2.4);
    this.lion.root.visible = true; this.lion.root.position.set(x, groundOf(x, z), z); this.lion.root.rotation.y = Math.atan2(REST.x - x, REST.z - 1.6 - z) * 0.8;
    this.glow = o.eyes ?? 0;
    this.lion.pose({ rise: o.rise ?? 0, walk: steps, stalk: 1, headLow: o.headLow ?? 0, headTurn: o.turn ?? 0, snarl: o.snarl ?? 0, roar: o.roar ?? 0, eyes: o.eyes ?? 0, breath });
  }

  // ---- shots

  cut(id: EscapeShot): void {
    const { on, rig, hero } = this.kit; this.id = id; this.sprites.clear(); rig.shake = 0; this.glow = 0; on.player.root.visible = false; this.lion.root.visible = false; hero.eyes = null;
    for (const w of this.zoo.puddle.waves.value) w.set(0, 0, 0, 0);
    this.dome.set({ moon: id === 'breath' || id === 'lion' || id === 'face' || id === 'roar' ? [-0.55, 0.62, -0.55] : id === 'clues' ? [0.7, 0.55, 0.2] : [-0.5, 0.6, 0.35], city: 0.35, size: 0.034, veil: 0.8 });
    if (id === 'laugh' || id === 'crawl') for (let i = 0; i < 40; i++) this.far(0.1);
    for (let i = 0; i < 12; i++) this.mist(0.6);
  }

  step(s: number, dt: number, t: number): void {
    const { rig, lens } = this.kit; rig.shake = Math.max(0, rig.shake - dt * 2); lens.shutter = 0.5; this.zoo.puddle.time.value = t; this.mist(dt);
    switch (this.id) {
      case 'branches': {
        const k = s / 1.8, at = V(lerp(2.6, 0.7, k), lerp(11.2, 4.9, easeIn(s, 0, 1.8) * 0.45 + k * 0.55), lerp(21.5, 11.2, k)); this.tumble(at, 1.3 + s * 3.6, PI, s * 1.4, t);
        B.branch.forEach((b) => { if (t >= b && t - dt < b) { this.splinters(at, 46, V(0, 1, -5)); rig.shake = 0.6; } });
        rig.look([lerp(-3.2, -2.6, k), 3.6, lerp(9.8, 8.4, k)], [at.x, at.y, at.z], 42, t, 0.04, lerp(8, -4, k)); lens.focus = 7; lens.open = 0.003;
        break;
      }
      case 'ledge': {
        const u = t - B.ledge, top = V(LEDGE.x, LEDGE.y + 0.25, LEDGE.z + 0.9), at = u < 0 ? V(0.7, 4.9, 11.2).lerp(top, clamp(s / (B.ledge - 62.6), 0, 1)) : V(lerp(top.x, 0.1, u / 0.9), top.y + 1.6 * u - 5.2 * u * u, top.z - 4.6 * u);
        this.tumble(at, 7.8 + s * 4.6, PI + s, 2.5 + s * 2, t, 0.8); if (u >= 0 && u - dt < 0) { rig.shake = 0.9; for (let i = 0; i < 14; i++) this.sprites.add({ look: 'puff', cell: 2, last: 34, x: top.x + r(), y: LEDGE.y, z: top.z + r(), vx: r() * 4, vy: 0.6, vz: -1 + r() * 4, size: 0.4, end: 1.8, life: 1.1, turn: Math.random() * 6, color: 0x9a8a70, alpha: 0.5, drag: 2 }); this.splinters(top, 18, V(0, 2, -2)); }
        rig.look([4.9, 1.5, 4.6], [at.x * 0.7, lerp(at.y, 2, 0.25), at.z - 0.2], 46, t, 0.03, 4); lens.focus = 6; lens.open = 0.003;
        break;
      }
      case 'pool': {
        const u = t - B.splash, k = s / 3, hit = V(0.05, POOL.level, 1.1), at = u < 0 ? hit.clone().add(V(0.05, 2.4 * -u / 0.6 + 0.1, 2.2 * -u / 0.6)) : hit.clone().add(V(0, -0.22 - 0.25 * over(u, 0, 0.2) + 0.12 * over(u, 1, 2), -0.4 * over(u, 0, 0.4)));
        this.tumble(at, u < 0 ? 2.2 + s * 3 : 1.75, PI + 0.4, 0.4, t, u < 0 ? 1 : Math.exp(-u * 4)); if (u > 0.35 && this.kit.hero.root) this.kit.hero.root.visible = u > 1.2;
        this.wave(0, hit.x, hit.z, u, 1.4); this.wave(1, hit.x + 0.5, hit.z - 0.4, u - 0.35, 0.7); this.wave(2, hit.x - 0.4, hit.z + 0.3, u - 1.3, 0.35);
        if (u >= 0 && u - dt < 0) {
          rig.shake = 0.9;
          for (let i = 0; i < 190; i++) { const a = Math.random() * 6.3, v = 1 + Math.random() * 3.4; this.sprites.add({ look: 'blood', cell: i % 2 ? CELL.drops : CELL.burst + i % 4, x: hit.x + Math.sin(a) * 0.4, y: POOL.level + 0.1, z: hit.z + Math.cos(a) * 0.4, vx: Math.sin(a) * v, vy: 2.5 + Math.random() * 5, vz: Math.cos(a) * v, size: 0.10 + Math.random() * 0.34, end: 0.6, turn: Math.random() * 6, spin: r() * 6, life: 1.3, gravity: 9.5, color: 0xc8c4b0, alpha: 0.8, hold: 0.6 }); }
          for (let i = 0; i < 16; i++) this.sprites.add({ look: 'puff', cell: 3, last: 34, x: hit.x + r(), y: 0.2, z: hit.z + r(), vx: r() * 3, vy: 1.5 + Math.random() * 3, vz: r() * 3, size: 0.6, end: 2.2, life: 1.2, turn: Math.random() * 6, color: 0xb8b4a4, alpha: 0.16, gravity: 3, drag: 1.4 });
        }
        rig.look([lerp(-2.7, -2.5, k), 0.34, lerp(-2.3, -2.1, k)], [0.1, lerp(0.75, 0.1, over(u, -0.3, 0.8)), 1.0], 40, t, 0.012, 0); lens.focus = 4.2; lens.open = 0.004;
        break;
      }
      case 'crawl': {
        // Out of the water on hands and knees, hand over hand, until the grass.
        const k = s / 4.4, z = lerp(-1.0, -3.7, smooth(k)), x = lerp(0.1, 0.32, k), y = groundOf(x, z), pull = (s * 0.72) % 1, L = Math.sin(pull * 2 * PI), low = 1 - over(s, 0.3, 1.4) * 0.6, sink = over(s, 3.5, 4.4);
        this.body(V(x, Math.max(y, -0.4) + lerp(0.36, 0.20, Math.max(low * 0.5, sink)), z), 1.32 + sink * 0.18, PI + REST.turn, L * 0.07, { legs: { hips: 0.95, thighL: [-1.2 + L * 0.28, 0.1, 0.12], calfL: 1.45, footL: 0.7, thighR: [-1.2 - L * 0.28, -0.1, -0.12], calfR: 1.45, footR: 0.7 }, spine: [0.02, L * 0.08, 0], head: [-0.45 + 0.35 * Math.abs(L) + sink * 0.5, L * 0.1, 0], handL: { x: 0.24, y: 1.48 + L * 0.17, z: lerp(0.50, 0.42, sink) - Math.max(0, Math.cos(pull * 2 * PI)) * 0.06, elbow: [1, -0.3, -0.5], hand: [-1.7, 0, 0], curl: 0.5 }, handR: { x: -0.24, y: 1.48 - L * 0.17, z: lerp(0.50, 0.42, sink) - Math.max(0, -Math.cos(pull * 2 * PI)) * 0.06, elbow: [-1, -0.3, -0.5], hand: [-1.7, 0, 0], curl: 0.5 } });
        this.drips(V(x, y + 0.45, z), dt, 60 * (1 - k * 0.7)); this.wave(0, 0.1, -0.8, (s % 1.4), 0.35 * (1 - k)); this.wave(1, 0.2, -1.2, ((s + 0.7) % 1.4), 0.3 * (1 - k)); this.far(dt);
        rig.look([lerp(-1.5, -1.15, k), lerp(0.36, 0.42, k), lerp(-5.7, -6.0, k)], [lerp(0.2, 0.3, k), 0.42, lerp(-1.6, -3.9, k)], 38, t, 0.012, -1); lens.focus = lerp(4.2, 2.6, k); lens.open = 0.007;
        break;
      }
      case 'laugh': {
        const k = s / 6, falls = over(t, 71.4, B.back + 0.15), laugh = over(t, B.laughs, B.laughs + 0.5); if (falls < 1) this.body(V(REST.x, groundOf(REST.x, REST.z) + lerp(0.55, 0.15, falls ** 2), REST.z), lerp(-0.5, -1.24, falls), REST.turn, 0, { legs: { hips: 0.95, thighL: [-1.4 + falls * 0.55, 0.1, 0.12], calfL: 1.7 - falls * 0.35, thighR: [-1.2 + falls * 1.1, 0, -0.16], calfR: 1.5 - falls * 1.38 }, spine: [0.15, 0, 0], head: [0.1, 0, 0] }); else this.lies(t, laugh * (0.6 + 0.4 * Math.sin(t * 1.3)));
        if (t >= B.back && t - dt < B.back) rig.shake = 0.2; this.far(dt);
        // Over his head and knees the fire that did not get him, and then round to his face.
        const h = this.face(); const up = V(REST.x + 0.08, 0.34, REST.z - 0.62).lerp(h, falls), side = over(s, 1.9, 4.6), eye = V(up.x + lerp(lerp(0.22, 0.12, k), -0.66, side), up.y + lerp(lerp(0.50, 0.44, k), 0.20, side), up.z - lerp(0.70, 0.12, side)); rig.look([eye.x, eye.y, eye.z], [up.x - 0.03 * (1 - side), up.y + lerp(0.17, 0.05, side), up.z + lerp(0.5, 0.10, side)], lerp(58, 40, side), t, 0.010, 1); lens.focus = eye.distanceTo(up); lens.open = 0.004;
        break;
      }
      case 'clues': {
        const wall = (a: number, y: number, off: number): P3 => { const d = wallAt(a, y) - off; return [Math.sin(a) * d, y, Math.cos(a) * d]; }, k1 = over(s, 0.6, 3.5), k2 = over(s, 3.9, 6.2), bone: P3 = [BONE.x, groundOf(BONE.x, BONE.z) + 0.06, BONE.z];
        this.lies(t, 0.7);
        const eye = mix3(mix3([BONE.x + 0.95, 0.44, BONE.z + 0.62], [wall(CLAWS.angle, 1.3, 2.3)[0], 1.25, wall(CLAWS.angle, 1.3, 2.3)[2] + 0.3], k1), wall(SIGN.angle, 0.85, 2.55), k2), aim = mix3(mix3(bone, wall(CLAWS.angle, CLAWS.y, 0), k1), wall(SIGN.angle, 0.56, 0.62), k2);
        rig.look(eye, aim, lerp(34, 38, k1), t, 0.012, lerp(2, 0, k1)); lens.focus = Math.hypot(eye[0] - aim[0], eye[1] - aim[1], eye[2] - aim[2]); lens.open = 0.010;
        break;
      }
      case 'breath': {
        // His face, sharp, and the dark behind it, which is not.
        const k = s / 5.6, stops = 1 - over(t, B.stops - 0.5, B.stops), eyes = over(t, B.eyes, B.eyes + 0.55); this.lies(t, 0.7 * stops, 0, 0, 1 - stops); this.prowls(t, { eyes });
        this.kit.hero.root.visible = true;
        const h = this.face(), eye = V(h.x - lerp(0.62, 0.54, k), h.y + 0.12, h.z + lerp(0.50, 0.40, k)); rig.look([eye.x, eye.y, eye.z], [eye.x + 0.50, eye.y + 0.01, eye.z - 1], 36, t, 0.006, 0); lens.focus = eye.distanceTo(h); lens.open = 0.011;
        break;
      }
      case 'lion': {
        const S = B.steps; let steps = 0; S.forEach((at) => { steps += over(t, at - 0.75, at); }); const rise = over(s, -0.2, 0.7), k = s / 6.2, turn = over(s, 0.2, 1.6);
        this.lies(t, 0, turn, 1.0 * turn, 1); this.prowls(t, { rise, steps, headLow: 0.35 + 0.65 * over(t, S[3], S[3] + 0.9), eyes: 1, snarl: 0.5 * over(t, S[3] + 0.4, 97.2) });
        S.forEach((at) => { if (t >= at && t - dt < at) rig.shake = 0.10; });
        rig.look([lerp(-0.75, -0.95, k), lerp(0.62, 0.55, k), lerp(-4.0, -4.5, smooth(k))], [lerp(0.8, 0.62, k), lerp(0.62, 0.72, k), -9.2], lerp(36, 21, smooth(k)), t, 0.008, 0); lens.focus = lerp(3.0, 6.4, over(s, 0.1, 0.9)) * lerp(1, 0.80, over(s, 1.5, 5)); lens.open = 0.008;
        break;
      }
      case 'face': {
        const k = s / 3; this.backs(t, k); this.prowls(t, { rise: 1, steps: 4, headLow: 1, eyes: 1, snarl: 0.6 }); const h = this.face();
        rig.look([h.x + lerp(0.30, 0.22, k), h.y + 0.02, h.z - lerp(0.90, 0.68, smooth(k))], [h.x, h.y + 0.05, h.z], 27, t, 0.005, 0); lens.focus = lerp(0.93, 0.72, smooth(k)); lens.open = 0.012;
        break;
      }
      case 'roar': {
        const u = t - B.roars, open = over(u, -0.05, 0.25), k = s / 1.4; this.prowls(t, { rise: 1, steps: 4 + easeIn(u, 0, 1.1) * 0.8, headLow: 1 - open * 0.7, eyes: 1, snarl: 0.6 + 0.4 * over(s, 0, 0.3), roar: open });
        const p = this.lion.root.position, f = this.lion.root.rotation.y, nose = V(p.x + Math.sin(f) * 1.25, p.y + 0.95, p.z + Math.cos(f) * 1.25); rig.shake = Math.max(rig.shake, 0.5 * open);
        rig.look([nose.x + Math.sin(f) * lerp(0.95, 0.42, k) + 0.24, nose.y + 0.04, nose.z + Math.cos(f) * lerp(0.95, 0.42, k)], [nose.x - 0.02, nose.y + 0.04, nose.z], 42, t, 0.01, 2); lens.focus = lerp(1.15, 0.6, k); lens.open = 0.006;
        if (open > 0) for (let i = 60 * dt; i > Math.random(); i--) this.sprites.add({ look: 'blood', cell: CELL.drops, x: nose.x, y: nose.y, z: nose.z, vx: Math.sin(f) * 5 + r() * 2.5, vy: r() * 2, vz: Math.cos(f) * 5 + r() * 2.5, size: 0.012 + Math.random() * 0.02, life: 0.5, gravity: 5, color: 0xb0b0a8, hold: 0.9 });
        break;
      }
      default: break;
    }
    this.sprites.update(dt); stirWoods(t, 1e4, 1e4); this.light(t); this.dome.follow(rig.camera, t);
  }

  private light(t: number): void {
    const { on, rig } = this.kit, { id } = this, eye = rig.camera.position, look = rig.camera.getWorldDirection(V()), last = id === 'breath' || id === 'lion' || id === 'face' || id === 'roar', mid = eye.clone().addScaledVector(look, id === 'lion' ? 4 : 2.5); mid.y = Math.max(0, mid.y);
    this.scene.environmentIntensity = last ? 0.22 : 0.32; const moon = this.dome.mesh.material.uniforms.moon.value as THREE.Vector3;
    on.moon.color.setHex(0xa8bede); on.moon.target.position.copy(mid); on.moon.position.copy(mid).addScaledVector(moon, 34); on.moon.target.updateMatrixWorld(); on.moon.intensity = last ? 2.7 : 2.6;
    on.lampLights.forEach((l) => { l.intensity = 0; }); on.fireLights.forEach((l) => { l.intensity = 0; }); on.torch.intensity = on.beacon.intensity = 0;
    const [warm, fill] = on.fireLights, flick = 1 + 0.14 * Math.sin(t * 7) * Math.sin(t * 4.3);
    // The fire over the trees reaches this far, faintly, from the south.
    warm.color.setHex(0xff7a34); warm.distance = 30; warm.position.set(mid.x + 2, 5.5, mid.z + 8); warm.intensity = (id === 'laugh' || id === 'crawl' ? 26 : id === 'face' ? 16 : 9) * flick;
    if (fill) { fill.color.setHex(0x8fa8cc); fill.distance = 9; fill.position.copy(eye).add(V(0.4, 0.9, 0)); fill.intensity = id === 'face' || id === 'roar' ? 0.55 : 0.4; }
    if (fill && (id === 'branches' || id === 'ledge')) { const m = this.kit.hero.root.position; fill.position.set(m.x - 1.6, m.y + 1.2, m.z - 1.6); fill.intensity = 7; }
    // The moon through the trees finds its bare flank and what is left of the mane.
    if (fill && (id === 'lion' || id === 'roar')) { const p = this.lion.root.position; fill.position.set(p.x - 1.7, p.y + 1.9, p.z + 1.3); fill.intensity = 9; }
    on.bounce.position.set(eye.x, eye.y + 0.4, eye.z); on.bounce.intensity = 0.12;
    if (this.glow > 0 && !('eyes' in this.lion)) for (const m of [-1, 1]) { const p = this.lion.root.position; if (this.lion.constructor.name === 'PlainLion') this.sprites.add({ look: 'bits', cell: CELL.glow, x: p.x + m * 0.085, y: 0.62 + p.y, z: p.z + 1.35, size: 0.075, life: 0.02, color: 0xd8e6b0, heat: 2.2 * this.glow, glows: true, hold: 1 }); }
    const { lights } = on.post; lights.forEach((l) => { l.power = 0; }); const o = lights[0]; o.x = warm.position.x; o.y = warm.position.y; o.z = warm.position.z; o.cone = false; o.color.copy(warm.color); o.power = warm.intensity * 0.0008; on.post.ground = 0;
  }
}
