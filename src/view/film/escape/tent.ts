import * as THREE from 'three';
import { Fall, makeCanvas } from '../../../assets/canvas';
import { burn, woodsStuff, type Flame } from '../../../assets/woods';
import { ESCAPE_BEATS as B, type EscapeShot } from '../../../data/escape';
import { BIGTOP } from '../../../data/ringmaster';
import { BIG_TOP } from '../../../data/park';
import { clamp, lerp, makeRng } from '../../../sim/math';
import { clouds } from '../../post';
import { CELL, Sprites } from '../../sprites';
import { easeIn, mix3, over, smooth } from '../rig';
import { NightDome } from '../sky';
import { makeCannon, makeMaster, makePark, makeRing } from './cast';
import type { EscapeKit, EscapeSet } from './escape';

const r = () => Math.random() - 0.5, PI = Math.PI, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
/** The main pole breaks at this height, and its upper half goes this way, as in art/canvas_fall.py. */
const SNAP = 7, PEAK = 18, FALLS = { x: 0.894, z: -0.447 };
const BOW = BIGTOP.bow, CANNON = BIGTOP.cannon;
/** The barrel looks north and up, over the wall and the fence of the park. */
const PITCH = 1.12;
/** Where they go through the canvas, as it was sewn and as it hangs by then. */
export const EXIT = { sewn: { x: -12.2, z: -5.2 }, y: 10.4 };
/** The fence of the park, metres north of the ring. */
const FENCE = -39;

/** Seconds of the fall that each part of the film shows. It is drawn out as long as the tent holds the picture, and never runs back. */
const fallAt = (t: number): number => {
  const keys = [[0, 0], [B.crack, 0], [8.6, 0.62], [10.8, 0.95], [15.6, 1.42], [29.6, 1.62], [33.4, 1.86], [40, 1.9], [44.6, 1.94], [50.6, 2.05]] as const;
  if (t >= 50.6) return 1.55 + (t - 50.6) * lerp(0.42, 0.55, clamp((t - 50.6) / 3, 0, 1));
  for (let i = 1; i < keys.length; i++) if (t <= keys[i][0]) { const [a, x] = keys[i - 1], [b, y] = keys[i]; return lerp(x, y, (t - a) / (b - a)); }
  return 2.05;
};
/** How far the upper half of the pole has tipped, and how high its lower end is by then. */
const tipAt = (s: number) => ({ tip: 1.72 * clamp(s / 2.5, 0, 1) ** 2.3, low: SNAP - 5.6 * over(s, 2.1, 3.3) });

/** One rope: held at one end or not at all, whipping as it goes. */
class Rope {
  readonly mesh: THREE.Mesh;
  private readonly p: THREE.Vector3[]; private readonly q: THREE.Vector3[]; private readonly long: number;
  free = false;
  constructor(private readonly a: THREE.Vector3, private readonly b: THREE.Vector3, material: THREE.Material, private readonly n = 28) {
    this.long = a.distanceTo(b) * 1.01 / (n - 1); this.p = Array.from({ length: n }, (_, i) => a.clone().lerp(b, i / (n - 1))); this.q = this.p.map((v) => v.clone());
    const g = new THREE.BufferGeometry(), index: number[] = []; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 5 * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 5 * 3), 3));
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < 5; k++) { const x = i * 5 + k, y = i * 5 + (k + 1) % 5; index.push(x, y, x + 5, y, y + 5, x + 5); }
    g.setIndex(index); this.mesh = new THREE.Mesh(g, material); this.mesh.frustumCulled = false; this.mesh.castShadow = true; this.draw();
  }
  reset(): void { this.free = false; this.p.forEach((v, i) => { v.copy(this.a).lerp(this.b, i / (this.n - 1)); this.q[i].copy(v); }); this.draw(); }
  /** `top` is where its upper end is tied. */
  step(dt: number, top: THREE.Vector3): void {
    const { p, q, n, long } = this, h = dt * dt;
    if (dt > 0) for (let i = 0; i < n; i++) { const x = p[i], was = q[i], vx = x.x - was.x, vy = x.y - was.y, vz = x.z - was.z; was.copy(x); x.x += vx * 0.995; x.y += vy * 0.995 - 9.8 * h; x.z += vz * 0.995; if (x.y < 0.04) x.y = 0.04; }
    for (let k = 0; k < 24; k++) { p[0].copy(top); if (!this.free) p[n - 1].copy(this.b); for (let i = 0; i < n - 1; i++) { const d = a3.copy(p[i + 1]).sub(p[i]), l = d.length(), off = (l - long) / l * 0.5; p[i].addScaledVector(d, off); p[i + 1].addScaledVector(d, -off); } }
    this.draw();
  }
  /** Lets go of its lower end, which was as tight as a string. */
  release(kick: THREE.Vector3, dt: number): void { this.free = true; for (let i = 0; i < this.n; i++) { const k = (i / (this.n - 1)) ** 2; this.q[i].addScaledVector(kick, -dt * k * (0.8 + 0.4 * Math.sin(i * 0.8))); } }
  private draw(): void {
    const { p, n } = this, at = this.mesh.geometry.getAttribute('position') as THREE.BufferAttribute, nr = this.mesh.geometry.getAttribute('normal') as THREE.BufferAttribute;
    for (let i = 0; i < n; i++) { const d = a3.copy(p[Math.min(n - 1, i + 1)]).sub(p[Math.max(0, i - 1)]).normalize(), s = b3.set(d.y, -d.x + 0.01, 0.3 * d.z).cross(d).normalize(), u = c3.copy(d).cross(s); for (let k = 0; k < 5; k++) { const w = k / 5 * 2 * PI, x = Math.cos(w), y = Math.sin(w), nx = s.x * x + u.x * y, ny = s.y * x + u.y * y, nz = s.z * x + u.z * y; at.setXYZ(i * 5 + k, p[i].x + nx * 0.022, p[i].y + ny * 0.022, p[i].z + nz * 0.022); nr.setXYZ(i * 5 + k, nx, ny, nz); } }
    at.needsUpdate = nr.needsUpdate = true;
  }
}
const a3 = V(), b3 = V(), c3 = V();

/** The ring, the burning canvas over it, and the park around it: everything until they are over the fence. The middle of the ring is 0. */
export class TentSet implements EscapeSet {
  readonly scene = new THREE.Scene();
  private readonly dome = new NightDome();
  private readonly canvas = makeCanvas(true); private readonly cloth = makeCanvas(false); private readonly shroud = makeCanvas(false);
  private readonly tent = new Fall('tent', this.canvas); private readonly drape = new Fall('drape', this.shroud);
  private readonly strips = [0, 1, 2, 3].map(() => new Fall('strip', this.cloth));
  private readonly ring = makeRing(); private readonly master = makeMaster(); private readonly cannon = makeCannon(); private readonly park = makePark();
  private readonly sprites = new Sprites(this.scene);
  private readonly ropes: Rope[]; private readonly stump: THREE.Mesh; private readonly upper = new THREE.Group();
  private readonly fuse: THREE.Mesh; private readonly fuseLine: THREE.CatmullRomCurve3; private readonly fence = new THREE.Group();
  private readonly flames: { at: THREE.Object3D; inside: boolean }[] = [];
  private lent: THREE.Object3D[] = [];
  private id: EscapeShot = 'bow';
  private flash = 0; private spark: THREE.Vector3 | null = null;
  private keep = { shadow: 0 };

  constructor(private readonly kit: EscapeKit) {
    const { on } = kit, haze = 0x120c0a, rng = makeRng(777), rope = new THREE.MeshStandardMaterial({ color: 0x5b4a33, roughness: 1 }), wood = pole();
    this.scene.fog = new THREE.Fog(haze, 20, 90); this.scene.background = new THREE.Color(haze);
    this.scene.environment = on.scene.environment; this.scene.environmentIntensity = 0.25;
    this.stump = new THREE.Mesh(new THREE.CylinderGeometry(BIGTOP.main.r * 0.86, BIGTOP.main.r, SNAP, 22, 14), wood); jag(this.stump.geometry, SNAP / 2, 1); this.stump.position.y = SNAP / 2;
    const top = new THREE.Mesh(new THREE.CylinderGeometry(BIGTOP.main.r * 0.66, BIGTOP.main.r * 0.86, PEAK - SNAP, 22, 20), wood); jag(top.geometry, -(PEAK - SNAP) / 2, -1); top.position.y = (PEAK - SNAP) / 2; this.upper.add(top);
    for (const o of [this.stump, top]) o.castShadow = o.receiveShadow = true;
    // Ropes run from the pole to the posts between the seats.
    this.ropes = [[-0.9, 8.6], [0.4, 9.2], [2.2, 8.9], [3.9, 9.6]].map(([a, y]) => new Rope(V(0, y, 0), V(Math.sin(a) * 15.4, 1.2, Math.cos(a) * 15.4), rope));
    this.cannon.group.position.set(CANNON.x, 0, CANNON.z); this.cannon.group.rotation.y = PI;
    this.cannon.barrel.rotation.x = -PITCH; this.cannon.group.updateWorldMatrix(true, true);
    const foot = this.cannon.fuseFoot.getWorldPosition(V()), tip = this.cannon.fuseTip.getWorldPosition(V()), bend = foot.clone().lerp(tip, 0.5).add(V(0.05, 0.10, 0.02));
    // It is longer than it should be, so that it can burn down painfully slowly.
    this.fuseLine = new THREE.CatmullRomCurve3([foot, foot.clone().lerp(bend, 0.5).add(V(-0.04, 0.05, 0)), bend, tip.clone().add(V(0.03, 0.02, 0.02)), tip.clone().add(V(0.05, -0.07, 0.12))]);
    this.fuse = new THREE.Mesh(new THREE.TubeGeometry(this.fuseLine, 90, 0.0075, 8), cord());
    this.park.position.set(-BIG_TOP.x, 0, -BIG_TOP.z);
    for (let i = -14; i <= 14; i++) { const o = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.6, 0.12), wood), rail = new THREE.Mesh(new THREE.BoxGeometry(4, 0.1, 0.06), wood); o.position.set(i * 4, 1.3, FENCE); rail.position.set(i * 4 + 2, 2.3, FENCE); const low = rail.clone(); low.position.y = 0.7; this.fence.add(o, rail, low); for (let k = 0; k < 9; k++) { const slat = new THREE.Mesh(new THREE.BoxGeometry(0.3, 2.2, 0.03), wood); if (rng() < 0.12) continue; slat.position.set(i * 4 + 0.3 + k * 0.42, 1.3, FENCE); slat.rotation.z = (rng() - 0.5) * 0.07; this.fence.add(slat); } }
    const field = new THREE.Mesh(new THREE.PlaneGeometry(900, 900).rotateX(-PI / 2), new THREE.MeshStandardMaterial({ color: 0x0f0e0b, roughness: 1 })); field.position.y = -0.09; field.receiveShadow = true;
    this.fires(rng);
    this.scene.add(this.dome.mesh, field, this.ring.root, this.master.root, this.cannon.group, this.fuse, this.stump, this.upper, this.tent.mesh, this.drape.mesh, this.park, this.fence, ...this.strips.map((s) => s.mesh), ...this.ropes.map((o) => o.mesh));
  }

  /** Flames that stand still, some in the ring and seats, others on what has come down later. */
  private fires(rng: () => number): void {
    const inside: Flame[] = [], later: Flame[] = [], blaze = (list: Flame[], x: number, z: number, y: number, size: number, n: number, wide: number) => { for (let i = 0; i < n; i++) list.push({ x: x + (rng() - 0.5) * 2 * wide, y: y + rng() * 0.2, z: z + (rng() - 0.5) * 2 * wide, w: size * lerp(0.5, 1, rng()), h: size * lerp(0.8, 1.8, rng()) }); };
    for (const [x, z] of [[-9.2, 8.6], [9.4, 7.9], [9.8, -7.6]] as const) blaze(inside, x, z, 0.1, 1.7, 9, 1.9);
    for (let i = 0; i < 13; i++) { const a = i * 0.53 + 0.4, d = lerp(17, 24, rng()); if (Math.abs(Math.cos(a)) > 0.94) continue; blaze(inside, Math.sin(a) * d, Math.cos(a) * d, 0.6 + (d - 16) * 0.5, 2.1, 6, 1.5); }
    for (let i = 0; i < 40; i++) { const a = rng() * 2 * PI, d = 25 * Math.sqrt(rng()); blaze(later, Math.sin(a) * d, Math.cos(a) * d, d > 16 ? 2.4 : 1.2, lerp(3, 6.5, rng()), 5, 2.4); }
    for (const [list, own] of [[inside, true], [later, false]] as const) { const g = new THREE.Group(); g.add(...burn(list, rng, woodsStuff().flame)); this.flames.push({ at: g, inside: own }); this.scene.add(g); }
  }

  enter(): void {
    const { on } = this.kit;
    this.lent = on.scene.children.filter((o) => (o as THREE.Light).isLight || (o.type === 'Object3D' && !o.children.length));
    this.scene.add(...this.lent, on.player.root); this.keep.shadow = (on.moon.shadow.camera as THREE.OrthographicCamera).right;
  }
  leave(): void { const { on } = this.kit; on.scene.add(...this.lent, on.player.root); on.player.root.visible = true; on.player.root.rotation.set(0, 0, 0); on.player.root.quaternion.identity(); this.kit.hero.gun(true); this.kit.hero.eyes = null; this.kit.hero.bow = [0, 0, 0]; this.kit.hero.low = 0; }

  // ---- pieces

  private embers(dt: number, at: THREE.Vector3, wide: number, much: number, speed = 1): void {
    for (let i = much * dt; i > Math.random(); i--) { const hot = Math.random(); this.sprites.add({ look: 'bits', cell: CELL.glow, x: at.x + r() * 2 * wide, y: at.y + r() * wide, z: at.z + r() * 2 * wide, vx: (0.4 + r() * 1.6) * speed, vy: (-0.7 + r() * 1.6) * speed, vz: r() * 1.6 * speed, size: 0.028 + Math.random() * 0.045, life: 1.6 + Math.random() * 2, color: hot > 0.6 ? 0xffa040 : 0xff5a18, heat: 5, glows: true, hold: 0.7 }); }
  }
  private smoke(dt: number, at: THREE.Vector3, wide: number, much: number, size: number, up = 1.4, tint = 0x2a2320): void {
    for (let i = much * dt; i > Math.random(); i--) this.sprites.add({ look: 'puff', cell: 3, last: 34, x: at.x + r() * 2 * wide, y: at.y + r() * size * 0.4, z: at.z + r() * 2 * wide, vx: r(), vy: up * (0.6 + Math.random()), vz: r(), size: size * 0.6, end: size * (1.6 + Math.random()), life: 2.6 + Math.random() * 2, turn: Math.random() * 6, spin: r() * 0.4, color: tint, alpha: 0.5, drag: 0.4, hold: 0.3 });
  }
  private flying(at: THREE.Vector3, count: number, v: number, along = V(), size = 0.12): void {
    for (let i = 0; i < count; i++) this.sprites.add({ look: 'bits', cell: CELL.streak, x: at.x, y: at.y, z: at.z, vx: along.x + r() * 2 * v, vy: along.y + r() * 2 * v, vz: along.z + r() * 2 * v, size, wide: 0.16, flies: true, life: 0.4 + Math.random() * 0.9, gravity: 8, drag: 0.7, color: i % 3 ? 0xff9030 : 0xffd080, heat: 8, glows: true });
  }
  private blast(at: THREE.Vector3, size: number): void {
    const s = this.sprites; s.add({ look: 'bits', cell: CELL.glow, x: at.x, y: at.y, z: at.z, size: size * 4, life: 0.24, color: 0xff9040, heat: 2.6, glows: true, hold: 0 });
    for (let i = 0; i < 8; i++) { const a = i * 0.8 + r(), k = i ? size * (0.6 + Math.random()) : 0; s.add({ look: 'blast', cell: i ? 1 : 0, last: 21, x: at.x, y: at.y, z: at.z, vx: Math.sin(a) * k, vy: 1 + Math.random() * k, vz: Math.cos(a) * k, size: size * (i ? 0.5 : 1), end: size * (i ? 1.1 : 1.6), life: 0.55 + Math.random() * 0.35, turn: Math.random() * 6, spin: r() * 0.6, drag: 2, color: 0x4a382c, heat: 1.5, hold: 0.1 }); }
    if (size > 5) this.smoke(1, at, size * 0.2, 5, size * 0.9, 1.2, 0x6a5648); this.flash = 3;
  }
  private dust(at: THREE.Vector3, way: THREE.Vector3, count: number, size: number, tint = 0x8a6c4c): void {
    for (let i = 0; i < count; i++) this.sprites.add({ look: 'puff', cell: 2, last: 34, x: at.x + r() * size, y: 0.3 + Math.random() * 0.4, z: at.z + r() * size, vx: way.x * (0.5 + Math.random()) + r() * 3, vy: way.y + Math.random() * 1.6, vz: way.z * (0.5 + Math.random()) + r() * 3, size: size * 0.5, end: size * (1.5 + Math.random()), life: 1.4 + Math.random() * 1.4, turn: Math.random() * 6, spin: r() * 0.5, color: tint, alpha: 0.6, drag: 1.5, hold: 0.25 });
  }
  /** Something burns along the canvas of a strip. */
  private licks(dt: number, f: Fall, much: number): void {
    const p = f.mesh.geometry.getAttribute('position');
    for (let i = much * dt; i > Math.random(); i--) { a3.fromBufferAttribute(p, Math.floor(Math.random() * p.count)).applyMatrix4(f.mesh.matrixWorld); const c = Math.random() * 30; this.sprites.add({ look: 'fire', cell: c, last: c + 2, x: a3.x, y: a3.y + 0.3, z: a3.z, vx: r() * 0.4, vy: 1.5, vz: r() * 0.4, size: 0.9, end: 1.7, along: { x: r() * 0.4, y: 1, z: r() * 0.4 }, wide: 0.55, life: 0.35 + Math.random() * 0.3, heat: 1.3, hold: 0.35 }); }
  }
  private poles(s: number): THREE.Vector3 {
    const { tip, low } = tipAt(s), broke = clamp(s / 0.03, 0, 1), axis = a3.set(FALLS.z, 0, -FALLS.x).normalize();
    // It jumps off its stump as it breaks, and grinds down from there.
    this.upper.position.set(FALLS.x * 0.17 * broke, low + 0.10 * broke, FALLS.z * 0.17 * broke); this.upper.quaternion.setFromAxisAngle(axis, tip + 0.055 * broke); this.stump.scale.y = Math.max(0.2, low / SNAP); this.stump.position.y = low / 2;
    return V(0, 1, 0).applyQuaternion(this.upper.quaternion);
  }
  private fuses(t: number): void {
    const k = clamp((t - B.lights) / (B.gone - B.lights), 0, 1), left = t < B.lights ? 0.985 : lerp(0.985, 0, k), g = this.fuse.geometry as THREE.TubeGeometry;
    g.setDrawRange(0, Math.floor(left * 90) * 8 * 6); this.spark = t >= B.lights && t < B.gone ? this.fuseLine.getPointAt(left) : null;
  }
  private fizz(dt: number, size: number): void {
    const at = this.spark; if (!at) return;
    this.sprites.add({ look: 'bits', cell: CELL.star + Math.floor(Math.random() * 2), x: at.x, y: at.y, z: at.z, size: (0.07 + Math.random() * 0.05) * size, life: 0.03, turn: Math.random() * 6, color: 0xffc060, heat: 9, glows: true });
    this.sprites.add({ look: 'bits', cell: CELL.glow, x: at.x, y: at.y, z: at.z, size: 0.26 * size, life: 0.03, color: 0xff8030, heat: 1.2, glows: true });
    for (let i = 130 * dt; i > Math.random(); i--) this.sprites.add({ look: 'bits', cell: CELL.streak, x: at.x, y: at.y, z: at.z, vx: r() * 2.2, vy: 0.3 + Math.random() * 1.5, vz: r() * 2.2, size: 0.03, wide: 0.10, flies: true, life: 0.12 + Math.random() * 0.24, gravity: 6, color: 0xffb050, heat: 9, glows: true });
    if (Math.random() < dt * 16) this.sprites.add({ look: 'puff', cell: 3, last: 34, x: at.x, y: at.y, z: at.z, vy: 0.35, size: 0.03, end: 0.22, life: 1.2, turn: Math.random() * 6, color: 0x908880, alpha: 0.3 });
  }
  /** The Ringmaster in his last bow. */
  private bows(t: number, dt: number, speak = 0, whisper = 0): void { const m = this.master; m.root.position.set(BOW.x, 0, BOW.z); m.root.rotation.y = 0; m.film({ bow: over(t, 0.7, 3.4), hat: 1, look: 0, speak, whisper, gaze: whisper ? this.kit.rig.camera.position : undefined }, dt, t); }

  /** Where they are, `s` seconds of flight after the cannon. */
  static flight(s: number): THREE.Vector3 { const out = Math.cos(PITCH), up = Math.sin(PITCH), v = 23; return V(CANNON.x, 1.25 + 1.9 * up, CANNON.z - 1.9 * out).add(V(0.6 * s, up * v * s - 4.9 * s * s, -out * v * 1.45 * s)); }

  /** Lying in the air: `pitch` 0 is upright, 1.57 flat on the belly, head first toward `heading`. */
  private flies(at: THREE.Vector3, heading: number, pitch: number, roll: number, flail: number, t: number): void {
    const { hero } = this.kit, m = hero.root; if (!hero.actor) return;
    m.visible = true; m.rotation.order = 'YXZ'; m.rotation.set(pitch, heading, roll); m.position.set(0, -1, 0).applyEuler(m.rotation).add(at); hero.gun(false);
    const k = flail, w = (a: number, b: number) => Math.sin(t * a + b) * k;
    hero.actor.pose({ legs: { hips: 0.96, thighL: [-0.35 + w(5.1, 0) * 0.5, 0, 0.10], calfL: 0.5 + w(4.3, 1) * 0.35, footL: 0.5, thighR: [0.15 + w(4.7, 2) * 0.5, 0, -0.10], calfR: 0.7 + w(5.3, 3) * 0.35, footR: 0.5 }, spine: [-0.12 + w(3.1, 1) * 0.1, w(2.7, 0) * 0.15, 0], head: [-0.45 + w(2.2, 1) * 0.1, w(1.9, 2) * 0.2, 0],
      handL: { x: 0.55 + w(4.1, 0) * 0.08, y: 1.45 + w(4.9, 1) * 0.35, z: 0.22 + w(3.7, 2) * 0.25, elbow: [1, 0, -0.5], hand: [-1.0, 0, -0.6], curl: 0.2 }, handR: { x: -0.52 + w(4.4, 3) * 0.08, y: 1.25 + w(5.2, 4) * 0.35, z: 0.30 + w(4.0, 1) * 0.25, elbow: [-1, 0, -0.5], hand: [-1.0, 0, 0.6], curl: 0.2 } });
  }

  // ---- shots

  cut(id: EscapeShot): void {
    const { on, hero, rig } = this.kit, out = id === 'burst' || id === 'collapse' || id === 'fence';
    this.id = id; this.sprites.clear(); this.flash = 0; this.spark = null; rig.shake = 0;
    this.tent.mesh.visible = id !== 'swallowed'; this.drape.mesh.visible = id === 'swallowed'; this.strips.forEach((s) => { s.mesh.visible = false; });
    this.master.root.visible = !out; this.park.visible = this.fence.visible = out; this.fuse.visible = id === 'dive' || id === 'ember' || id === 'fuse' || id === 'last' || id === 'cannon';
    this.cannon.kick(0); this.tent.mesh.scale.y = this.ring.root.scale.y = id === 'fence' ? 0.30 : 1; this.flames[1].at.visible = false; for (const w of this.ring.walls) w.visible = !out;
    this.ropes.forEach((o) => { o.mesh.visible = id === 'bow' || id === 'snap' || id === 'above' || id === 'sag'; if (id === 'bow' || id === 'snap') o.reset(); });
    this.canvas.exit.value.set(EXIT.sewn.x, EXIT.sewn.z, 0, 1);
    hero.x = hero.y = hero.z = hero.vx = hero.vz = hero.heading = hero.kick = 0; hero.low = 0.8; hero.bow = [0, 0, 0]; hero.eyes = null; on.player.root.visible = false; on.player.root.rotation.order = 'XYZ';
    if (id === 'flee') { hero.x = 3.4; hero.z = -8.6; hero.heading = -0.03; }
    if (id === 'blocked') { hero.x = 1.7; hero.z = 9.2; hero.vz = 4.6; }
    if (id === 'cannon') { hero.x = 1.4; hero.z = 11.7; hero.heading = -0.5; }
    if (id === 'dive') { hero.x = -5.2; hero.z = 3.2; hero.heading = Math.atan2(CANNON.x + 5.2, CANNON.z - 0.75 - 3.2); }
    const fog = this.scene.fog as THREE.Fog; fog.near = out ? 90 : 16; fog.far = out ? 620 : 78; fog.color.setHex(out ? 0x0b0c12 : 0x1a0f0a);
    this.dome.set({ moon: id === 'fence' ? [0.4, 0.42, 1] : [-0.55, 0.42, id === 'collapse' ? -0.8 : 0.7], city: 0.5, size: 0.03, veil: 1 });
    // Fires have been burning for a while.
    if (!out) for (let i = 0; i < 26; i++) this.smoke(1, V(0, 9, -2), 15, 1.4, 6, 0.3, 0x3a2418);
  }

  step(s: number, dt: number, t: number): void {
    const { rig, lens, hero } = this.kit, f = fallAt(t), id = this.id;
    this.flash = Math.max(0, this.flash - dt * 5); rig.shake = Math.max(0, rig.shake - dt * 1.7); lens.shutter = 0.5;
    this.tent.at(f); const top = this.poles(f), tie = (o: number) => a3.copy(top).multiplyScalar(o - SNAP).add(b3.copy(this.upper.position)).clone();
    this.fuses(t);
    for (const c of [this.canvas, this.cloth, this.shroud]) c.time.value = t;
    this.canvas.burnt.value = lerp(0.12, 0.42, clamp(t / 50, 0, 1)); this.cloth.burnt.value = 0.42; this.shroud.burnt.value = 0.20;
    this.canvas.inner.value.set(3, 4, -4, id === 'burst' || id === 'collapse' || id === 'fence' ? 5 : 0.42); this.cloth.inner.value.set(0, 2, 0, 0.5); this.shroud.inner.value.set(4, 1, -4, 0.7);
    this.ring.crowd?.(t, 0, 1);
    switch (id) {
      case 'bow': {
        const k = s / 5.4; this.bows(t, dt);
        rig.look([lerp(1.25, 0.95, k), lerp(0.42, 0.5, k), lerp(6.0, 4.7, smooth(k))], [lerp(0.05, 0.0, k), lerp(2.05, 1.75, over(s, 0.8, 3.6)), BOW.z], lerp(40, 37, k), t, 0.010, 1);
        lens.focus = lerp(4.5, 3.2, smooth(k)); lens.open = 0.007; this.embers(dt, V(0, 3.5, 1), 4, 26, 0.7);
        this.ropes.forEach((o, i) => o.step(dt, tie([8.6, 9.2, 8.9, 9.6][i])));
        break;
      }
      case 'snap': {
        const crack = t - B.crack, k = s / 3.2; this.bows(t, dt); rig.shake = Math.max(rig.shake, crack > 0 && crack < 0.1 ? 0.7 : 0);
        if (crack >= 0 && crack - dt < 0) {
          this.dust(V(0, SNAP, 0), V(), 0, 1);
          for (let i = 0; i < 70; i++) this.sprites.add({ look: 'blood', cell: CELL.streak, x: r() * 0.5, y: SNAP + r() * 0.5, z: r() * 0.5, vx: r() * 9, vy: 1 + r() * 7, vz: 2 + r() * 8, size: 0.10 + Math.random() * 0.24, wide: 0.12, turn: Math.random() * 6, spin: r() * 20, life: 1.1, gravity: 9, color: 0x8a6a42, hold: 0.9 });
          for (let i = 0; i < 7; i++) this.sprites.add({ look: 'puff', cell: 3, last: 34, x: r() * 0.6, y: SNAP + r() * 0.3, z: r() * 0.6, vx: r() * 9, vy: r() * 2, vz: r() * 5, size: 0.25, end: 1.1, life: 0.7, turn: Math.random() * 6, color: 0xe0bc90, alpha: 0.35, drag: 2.4 });
        }
        this.ropes.forEach((o, i) => { const at = B.ropes[i]; if (t >= at && t - dt < at) { o.release(V(-Math.sin(i * 1.7) * 26, 22, 14), dt); rig.shake = 0.3; } o.step(dt, tie([8.6, 9.2, 8.9, 9.6][i])); });
        const late = over(s, 1.1, 1.8);
        rig.look([lerp(2.0, 2.7, late), lerp(6.3, 5.4, late), lerp(3.3, 5.6, late)], [lerp(0, 0.4, late), lerp(7.0, 8.3, late), 0], lerp(33, 48, late), t, 0.014, lerp(-2, 4, k));
        lens.focus = lerp(3.0, 6, late); lens.open = 0.006; this.embers(dt, V(0, 8, 1.5), 3, 30);
        break;
      }
      case 'above': {
        const k = s / 2.2, up = over(s, 0.25, 0.95); this.bows(t, dt); hero.x = 4.2; hero.z = -8.8; hero.heading = -0.9; hero.low = 1; hero.bow = [-0.10 * up, 0, 0]; hero.eyes = [lerp(0.12, -0.55, up), 0.1 + 0.18 * Math.sin(s * 2), 0]; hero.act(dt, t);
        rig.look([lerp(3.25, 3.35, k), lerp(1.42, 1.34, k), lerp(-7.95, -8.0, k)], [4.18, lerp(1.66, 1.72, k), -8.78], 34, t, 0.010, 2);
        lens.focus = 1.2; lens.open = 0.012; this.embers(dt, V(4, 2.6, -8.6), 1.6, 46); this.flash = Math.max(this.flash, 0.25 + 0.2 * Math.sin(t * 17));
        this.ropes.forEach((o, i) => { o.free = true; o.step(dt, tie([8.6, 9.2, 8.9, 9.6][i])); });
        if (s > 1.4) rig.shake = 0.25;
        break;
      }
      case 'flee': {
        const k = s / 4.8; hero.vz = lerp(3.4, 4.9, over(s, 0, 0.5)); hero.vx = -0.25; hero.bow = [0.16, 0.1 * Math.sin(t * 3), 0]; hero.eyes = [0.02, 0.35 * over(s, 1.0, 1.25) * (1 - over(s, 1.5, 1.8)), 0]; hero.act(dt, t); this.bows(t, dt);
        B.falls.forEach((at, i) => {
          const u = t - at + 0.62, f_ = this.strips[i], m = f_.mesh, z = [-9.6, -3.2, 2.9][i] + 0.4, x = [2.6, 4.0, 2.4][i]; m.visible = u > 0; if (u <= 0) return;
          m.position.set(x, 0, z - 3.2); m.rotation.y = [0.2, -0.35, 0.28][i]; m.updateMatrixWorld(true); f_.at(u); this.licks(dt, f_, 34);
          if (t >= at && t - dt < at) { this.dust(V(x, 0, z), V(0, 0.8, 4.2), 16, 2.6, 0x9a6f48); this.flying(V(x, 0.8, z), 60, 6, V(0, 3, 4)); this.blast(V(x, 0.9, z - 1.4), 1.8 + i * 0.4); rig.shake = 0.65 + i * 0.12; }
        });
        rig.look([hero.x + lerp(-0.9, 0.7, k), lerp(1.05, 1.25, k), hero.z + lerp(3.7, 3.0, k)], [hero.x + 0.15, 1.32, hero.z], 44, t, 0.035, lerp(-3, 3, k));
        lens.focus = 3.3; lens.open = 0.005; this.embers(dt, V(hero.x, 2, hero.z + 0.5), 2.6, 44, 1.6); rig.shake = Math.max(rig.shake, 0.1);
        break;
      }
      case 'blocked': {
        const u = t - B.shut + 0.7, stop = over(s, 0.35, 1.0), f_ = this.strips[3], m = f_.mesh; hero.vz = 4.6 * (1 - stop); hero.heading = 0; hero.bow = [lerp(0.12, -0.22, stop), 0, 0]; hero.low = lerp(0.8, 0.4, stop); hero.eyes = [-0.05, 0.25 * Math.sin(Math.max(0, s - 1.2) * 3), 0]; hero.act(dt, t);
        m.visible = u > 0; m.position.set(0.2, 0, 13.4); m.rotation.y = 0.12; m.updateMatrixWorld(true); if (u > 0) { f_.at(u); this.licks(dt, f_, 90); }
        if (t >= B.shut && t - dt < B.shut) { this.blast(V(0, 1.6, 15.8), 3.6); this.flying(V(0, 1, 15), 90, 8, V(0, 4, -5)); this.dust(V(0, 0, 15), V(0, 1, -5), 16, 3, 0xa06a40); rig.shake = 1; }
        if (u > 0.8) { this.flash = Math.max(this.flash, 0.5 + 0.2 * Math.sin(t * 23)); for (let i = 40 * dt; i > Math.random(); i--) { const c = Math.random() * 30; this.sprites.add({ look: 'fire', cell: c, last: c + 2, x: r() * 6, y: 1, z: 15.4 + r() * 1.4, vy: 2.4, size: 2, end: 4, along: { x: r() * 0.4, y: 1, z: r() * 0.3 }, wide: 0.5, life: 0.5 + Math.random() * 0.4, heat: 1.35, hold: 0.35 }); } }
        rig.look([lerp(2.7, 2.5, s / 2.4), lerp(1.75, 1.65, s / 2.4), hero.z - 2.7], [lerp(0.9, 0.6, s / 2.4), 1.55, hero.z + 3], 42, t, 0.025, -2);
        lens.focus = 3.4; lens.open = 0.004; this.embers(dt, V(1, 2, 12), 3, 50, 1.5);
        break;
      }
      case 'cannon': {
        // His face first, and then what he sees, over his shoulder.
        const k = s / 2.6, sees = over(s, 0.3, 0.8); hero.heading = lerp(-0.4, -2.05, sees); hero.low = 0.9; hero.eyes = [0, lerp(0.35, 0.05, sees), 0]; hero.bow = [0.08 + 0.03 * Math.sin(t * 7), 0, 0]; hero.act(dt, t); this.bows(t, dt);
        rig.look([lerp(2.65, 2.5, k), 1.7, lerp(12.0, 12.1, k)], [lerp(0.7, -1.4, sees), lerp(1.6, 1.62, sees), lerp(11.5, 8.7, sees)], lerp(38, 15, over(s, 0.75, 2.4)), t, 0.010, 0);
        lens.focus = lerp(1.6, 17.5, over(s, 0.8, 1.4)); lens.open = 0.011; this.embers(dt, V(-3, 2.4, 8), 5, 40);
        break;
      }
      case 'dive': this.dives(s, dt, t); break;
      case 'ember': {
        const k = s / 2.6, land = this.fuseLine.getPointAt(0.985), u = B.lights - t, at = land.clone().add(V(0.16 * Math.sin(u * 2.4) * Math.min(1, u), Math.max(0, u) * 0.42, 0.10 * Math.sin(u * 1.7 + 0.6) * Math.min(1, u)));
        if (u > 0) { this.sprites.add({ look: 'bits', cell: CELL.glow, x: at.x, y: at.y, z: at.z, size: 0.032, life: 0.02, color: 0xff6a20, heat: 9, glows: true, hold: 1 }); this.sprites.add({ look: 'bits', cell: CELL.glow, x: at.x, y: at.y, z: at.z, size: 0.14, life: 0.02, color: 0xff5010, heat: 0.7, glows: true, hold: 1 }); }
        else if (u + dt > 0) { this.flying(land, 26, 1.2, V(0, 0.6, 0), 0.03); this.flash = 0.4; }
        this.fizz(dt, 1); const aim = land.clone().lerp(at, u > 0 ? 0.55 : 0);
        rig.look([land.x + lerp(0.62, 0.50, k), land.y + lerp(0.16, 0.10, k), land.z + lerp(0.52, 0.40, k)], [aim.x, aim.y, aim.z], 30, t, 0.004, 0);
        lens.focus = 0.70; lens.open = 0.016; this.embers(dt, V(CANNON.x + 1, 3, 1), 3, 14, 0.5);
        break;
      }
      case 'fuse': {
        const k = s / 3.6, at = this.spark ?? this.fuseLine.getPointAt(0.5); this.bows(t, dt); this.fizz(dt, 1);
        // The spark in front, and the bow it all waits for out of focus behind it.
        const way = V(BOW.x - at.x, 0, BOW.z - at.z).normalize();
        rig.look([at.x - way.x * lerp(0.62, 0.50, k) + 0.02, at.y + 0.10, at.z - way.z * lerp(0.62, 0.50, k) - 0.03], [at.x + way.x * 1.4, at.y + lerp(0.02, 0.06, k), at.z + way.z * 1.4 + 0.10], 34, t, 0.003, 0);
        lens.focus = lerp(0.64, 0.52, k) * lerp(1, 18, over(s, 1.9, 2.5) * (1 - over(s, 3.0, 3.4)) * 0.6); lens.open = 0.014; this.embers(dt, V(-6, 3, 1), 5, 20);
        break;
      }
      case 'sag': {
        const k = s / 3.8; this.bows(t, dt); rig.look([lerp(12.5, 11.6, k), lerp(3.7, 3.4, k), lerp(16.5, 15.3, k)], [lerp(-1.5, -1.0, k), lerp(3.6, 2.7, smooth(k)), 0], lerp(47, 43, k), t, 0.012, -1);
        lens.focus = 18; lens.open = 0.003; this.embers(dt, V(3, 5, 6), 9, 80); this.smoke(dt, V(0, 7, 0), 12, 5, 5, -0.3, 0x3a2418); rig.shake = Math.max(rig.shake, 0.08);
        this.ropes.forEach((o, i) => { o.free = true; o.step(dt, tie([8.6, 9.2, 8.9, 9.6][i])); });
        break;
      }
      case 'goodnight': {
        const k = s / 3.6, u = t - B.thanks, v = t - B.night, mouth = (x: number, long: number) => (x < 0 || x > long ? 0 : Math.abs(Math.sin(x * 15)) * Math.sin(x / long * PI) ** 0.5), speak = Math.max(mouth(u, 0.75), mouth(v, 1.0));
        this.bows(t, dt, speak, over(s, 0.1, 0.5)); this.master.root.updateMatrixWorld(true);
        const [face, way] = this.master.small(), far = lerp(0.80, 0.56, smooth(k));
        rig.look([face.x + way.x * far + lerp(0.14, 0.05, k), Math.max(0.3, face.y + way.y * far - 0.04), face.z + way.z * far], [face.x, face.y - 0.02, face.z], 30, t, 0.004, 1.5);
        lens.focus = lerp(0.80, 0.58, smooth(k)); lens.open = 0.013; this.embers(dt, V(face.x, face.y + 0.4, face.z - 1.4), 1.2, 16, 0.5);
        break;
      }
      case 'swallowed': {
        const k = s / 3; this.bows(t, dt); const d = this.drape; d.mesh.position.set(BOW.x, 0, BOW.z); d.at(1.75 + s * 0.98); this.licks(dt, d, 16);
        const down = t - B.covers; if (down >= 0 && down - dt < 0) { this.dust(V(BOW.x, 0, BOW.z + 2), V(0, 0.4, 2.5), 20, 2.4, 0x8a6040); rig.shake = 0.4; }
        rig.look([lerp(4.6, 4.2, k), lerp(0.75, 0.62, k), lerp(8.4, 7.9, k)], [0, lerp(2.3, 1.1, over(s, 0.2, 2.2)), BOW.z + 0.4], 36, t, 0.012, -2); lens.focus = 7.4; lens.open = 0.004; this.embers(dt, V(1, 2.4, 4), 3, 44);
        break;
      }
      case 'last': {
        const end = this.fuseLine.getPointAt(0), at = this.spark ?? end; this.fizz(dt, 0.9);
        if (t >= B.gone && t - dt < B.gone) this.sprites.add({ look: 'puff', cell: 3, last: 34, x: end.x, y: end.y, z: end.z, vy: 0.22, size: 0.04, end: 0.30, life: 1.4, color: 0x908880, alpha: 0.5 });
        rig.look([end.x + 0.36, end.y + 0.14, end.z + 0.30], [lerp(at.x, end.x, 0.7), lerp(at.y, end.y, 0.7), lerp(at.z, end.z, 0.7)], 27, t, 0.003, 0); lens.focus = 0.47; lens.open = 0.014;
        break;
      }
      case 'shot': {
        const u = t - B.boom, muzzle = this.cannon.muzzle.getWorldPosition(V()), way = V(0, Math.sin(PITCH), -Math.cos(PITCH));
        if (u >= 0 && u - dt < 0) { this.blast(muzzle.clone().addScaledVector(way, 0.8), 3); this.flying(muzzle, 160, 7, way.clone().multiplyScalar(20)); for (let i = 0; i < 26; i++) this.sprites.add({ look: 'puff', cell: 2, last: 34, x: muzzle.x, y: muzzle.y, z: muzzle.z, vx: way.x + r() * 5, vy: way.y * lerp(3, 16, Math.random()) + r() * 3, vz: way.z * lerp(3, 16, Math.random()) + r() * 5, size: 0.8, end: 4 + Math.random() * 2, life: 1.8 + Math.random(), turn: Math.random() * 6, spin: r(), color: 0xa89888, alpha: 0.8, drag: 2.4, hold: 0.3 }); this.dust(V(CANNON.x, 0, 0), V(3, 0.5, 3), 20, 2.6); rig.shake = 1.6; this.flash = 7; }
        this.cannon.kick(u > 0 ? Math.exp(-u * 4) : 0);
        if (u > 0 && u < 0.7) this.flies(TentSet.flight(u * 1.15), PI, PI / 2 - PITCH, u * 3, 0.2, t);
        rig.look([CANNON.x + 5.6, 0.95, 5.0], [CANNON.x + 0.3, lerp(2.0, 4.4, over(u, 0, 0.35)), -0.8], lerp(38, 42, over(u, 0, 0.2)), t, u < 0 ? 0.002 : 0.03, -1); lens.focus = 7.5; lens.open = 0.004;
        break;
      }
      case 'burst': this.bursts(s, dt, t); break;
      case 'collapse': this.folds(s, dt, t); break;
      case 'fence': {
        // Beside him over the fence, and the lights stay behind.
        const k = s / 3.6, u = 1.55 + s * 0.42, at = TentSet.flight(u); at.z = lerp(-29, -29 - 3.6 * 7, k); at.y = 15.5 + 3.2 * k - 7.5 * k * k; at.x = -11 + k; const gone = over(t, B.over, B.over + 1.2);
        this.flies(at, PI, 1.35 + 0.3 * k, 0.25 + 0.5 * k, 1, t); this.trail(at, dt, 0.8);
        rig.look([at.x + lerp(3.4, 2.0, k), at.y + lerp(0.6, 1.2, k), at.z - lerp(3.6, 4.6, k)], [at.x - 0.1, at.y - lerp(0.5, 0.2, k), at.z + 0.6], lerp(48, 42, k), t, 0.05, lerp(6, -5, k)); lens.focus = 5; lens.open = 0.004; this.scene.environmentIntensity = lerp(0.28, 0.12, gone);
        this.flames[1].at.visible = true; this.tower(dt, 1);
        break;
      }
      default: break;
    }
    if (t < 50) this.canvas.exit.value.z = id === 'burst' ? 1.15 * over(t, B.through - 0.03, B.through + 0.16) : 0; else this.canvas.exit.value.z = id === 'collapse' || id === 'fence' ? 1.3 : this.canvas.exit.value.z;
    this.sprites.update(dt); woodsStuff(); stir(t);
    this.light(t); this.dome.follow(rig.camera, t);
  }

  /** Runs at the cannon, jumps, catches the muzzle and goes in feet first. */
  private dives(s: number, dt: number, t: number): void {
    const { rig, lens, hero } = this.kit, muzzle = this.cannon.muzzle.getWorldPosition(V()), way = V(0, Math.sin(PITCH), -Math.cos(PITCH)), jump = 0.84, u = s - jump, step = V(CANNON.x + 1.25, 0, CANNON.z + 0.1), from = V(-5.8, 0, 2.8);
    if (u < 0) { const v = step.clone().sub(from).divideScalar(jump); hero.heading = Math.atan2(v.x, v.z); hero.vx = v.x; hero.vz = v.z; hero.x = lerp(from.x, step.x, s / jump); hero.z = lerp(from.z, step.z, s / jump); hero.bow = [0.2, 0, 0]; hero.act(0, t); hero.actor && hero.act(dt, t); hero.x = lerp(from.x, step.x, s / jump); }
    else if (hero.actor) {
      // Up in an arc until he hangs over the bore, then down into it.
      const rise = clamp(u / 0.74, 0, 1), sink = clamp((u - 0.76) / (B.in - 20.6 - jump - 0.76), 0, 1), m = hero.root, over_ = muzzle.clone().addScaledVector(way, 0.05), feet = V().lerpVectors(step, over_, smooth(rise)); feet.y += Math.sin(rise * PI) * 0.55; feet.addScaledVector(way, -1.95 * sink ** 1.5);
      m.visible = sink < 1; m.rotation.order = 'YXZ'; m.position.copy(feet); m.rotation.set(-(PI / 2 - PITCH) * smooth(rise), lerp(-PI / 2 - 0.4, 0, smooth(rise)), 0); hero.gun(false);
      const tuck = Math.sin(rise * PI) * (1 - sink);
      hero.actor.pose({ legs: { hips: 0.96, thighL: [-0.2 - tuck * 1.3, 0, 0.03], calfL: 0.2 + tuck * 1.4, footL: 0.4, thighR: [-0.1 - tuck * 1.6, 0, -0.03], calfR: 0.15 + tuck * 1.5, footR: 0.4 }, spine: [0.1 + tuck * 0.35, 0, 0], head: [0.25 - sink * 0.5, 0.3 * (1 - sink), 0], handL: { x: lerp(0.4, 0.26, sink), y: lerp(1.1, 1.72, sink), z: 0.3, elbow: [1, 0, -0.2], hand: [-1.6, 0, 0], curl: 1.3 }, handR: { x: -lerp(0.4, 0.26, sink), y: lerp(1.15, 1.76, sink), z: 0.3, elbow: [-1, 0, -0.2], hand: [-1.6, 0, 0], curl: 1.3 } });
      if (u >= 0.72 && u - dt < 0.72) { rig.shake = 0.3; this.dust(V(CANNON.x, 0, 0.6), V(1, 0.5, 1), 5, 1); }
    }
    const k = s / 2.8; rig.look([lerp(-8.0, -8.9, k), lerp(1.35, 1.9, k), lerp(5.4, 4.0, smooth(k))], [lerp(-8.4, -11.5, over(s, 0, 1.0)), lerp(1.2, 2.5, over(s, 0.6, 1.4)), lerp(1.4, -0.4, over(s, 0.2, 1.1))], 46, t, 0.03, -2); lens.focus = lerp(3.4, 5.2, over(s, 0, 1)); lens.open = 0.004; this.embers(dt, V(-9.5, 2.4, 2.5), 2.6, 46, 1.3);
  }

  /** Smoke and sparks that stay in the air behind him. */
  private trail(at: THREE.Vector3, dt: number, slow: number): void {
    for (let i = 46 * dt; i > Math.random(); i--) this.sprites.add({ look: 'puff', cell: 3, last: 34, x: at.x + r() * 0.4, y: at.y + r() * 0.4, z: at.z + r() * 0.4, vx: r() * 0.4, vy: 0.2, vz: 0.5 * slow, size: 0.35, end: 1.8, life: 2 + Math.random(), turn: Math.random() * 6, spin: r() * 0.6, color: 0x9a8878, alpha: 0.22, hold: 0.2 });
    for (let i = 70 * dt; i > Math.random(); i--) this.sprites.add({ look: 'bits', cell: CELL.glow, x: at.x + r() * 0.6, y: at.y + r() * 0.8, z: at.z + r() * 0.6, vx: r() * 0.9 * slow, vy: (r() - 0.1) * 1.2 * slow, vz: (0.4 + r()) * 1.4 * slow, size: 0.04 + Math.random() * 0.04, life: 1 + Math.random() * 1.6, color: 0xff7a28, heat: 6, glows: true, gravity: 0.4 * slow, hold: 0.6 });
  }
  /** Smoke over the whole tent, lit from below. */
  private tower(dt: number, much: number): void {
    for (let i = 9 * much * dt; i > Math.random(); i--) { const a = Math.random() * 2 * PI, d = 20 * Math.sqrt(Math.random()), x = Math.sin(a) * d, z = Math.cos(a) * d; this.sprites.add({ look: 'puff', cell: 3, last: 34, x, y: 7 + Math.random() * 5, z, vx: 1 + r(), vy: 3.4 + Math.random() * 2, vz: r(), size: 9, end: 24, life: 5 + Math.random() * 3, turn: Math.random() * 6, spin: r() * 0.2, color: 0x8a7464, alpha: 0.42, hold: 0.3 }); }
    for (let i = 60 * much * dt; i > Math.random(); i--) this.sprites.add({ look: 'bits', cell: CELL.glow, x: r() * 40, y: 8 + r() * 6, z: r() * 40, vx: 1.5 + r() * 2, vy: 2 + Math.random() * 5, vz: r() * 3, size: 0.14, life: 2 + Math.random() * 2, color: 0xff7a28, heat: 5, glows: true });
  }

  /** Out through the roof, slower and slower, with the park below. */
  private bursts(s: number, dt: number, t: number): void {
    const { rig, lens } = this.kit, u = t - B.through, k = s / 6, slow = lerp(0.30, 0.13, over(u, 0.1, 1.4)), out = V(EXIT.sewn.x, EXIT.y, EXIT.sewn.z);
    // Metres along his way since the hole. Slow motion lets go near the end.
    const far = u < 0 ? u * 18 : 5.5 * (1 - Math.exp(-u * 1.5)) + u * 1.35 + easeIn(u, 4.4, 5.6) * 9, at = out.clone().add(V(0.3 * far * 0.1, far * 0.62, -far * 0.62)); at.y -= 0.018 * far * far;
    this.flies(at, PI, lerp(0.75, 1.45, over(u, 0, 4)), Math.max(0, u) * 0.28 - 0.2, over(u, 0, 0.8), t * 0.32);
    if (u >= 0 && u - dt < 0) {
      this.flying(out, 150, 6, V(0, 9, -9), 0.16); this.blast(out, 2.6); rig.shake = 0.7;
      for (let i = 0; i < 40; i++) this.sprites.add({ look: 'blood', cell: CELL.drops, x: out.x + r(), y: out.y + r() * 0.5, z: out.z + r(), vx: r() * 8, vy: 2 + Math.random() * 7, vz: -3 + r() * 9, size: 0.2 + Math.random() * 0.45, wide: 0.7, turn: Math.random() * 6, spin: r() * 5, life: 4, gravity: 0.9, drag: 1.3, color: i % 2 ? 0x5a1410 : 0xa89878, hold: 0.9 });
    }
    if (u > 0) this.trail(at, dt, slow * 3);
    this.tower(dt * lerp(1, 0.35, over(u, 0, 0.6)), 0.8);
    const turn = smooth(clamp((u + 0.2) / 5.2, 0, 1)), [ex, ey, ez] = mix3([-4.4, 0.9, -2.8], [1.7, 1.1, -3.3], turn);
    rig.look([at.x + ex, Math.max(at.y, out.y - 0.3) + ey, at.z + ez], [at.x + lerp(0, 0.4, turn), at.y - lerp(0.1, 1.1, turn), at.z + lerp(0, 1.2, turn)], lerp(48, 44, k), t, 0.03, lerp(-6, 4, turn));
    lens.focus = Math.hypot(ex, ey, ez); lens.open = 0.004; lens.shutter = 0.3;
  }

  /** From outside: the whole tent folds in on itself, and a ring of dust and embers runs out. */
  private folds(s: number, dt: number, t: number): void {
    const { rig, lens } = this.kit, down = t - B.down, k = s / 6.6;
    const u = 1.5 + s * 0.45, at = TentSet.flight(u); if (s < 2.6) { this.flies(at, PI, 1.4, s, 1, t); this.trail(at, dt, 1); }
    // Nothing holds the wall up any more.
    this.tent.mesh.scale.y = this.ring.root.scale.y = lerp(1, 0.30, over(down, 0.05, 1.9));
    this.tower(dt, 1.6 + 3 * over(down, -0.6, 0.5)); this.flames[1].at.visible = down > -0.4; this.flames[1].at.scale.set(1, clamp((down + 0.4) / 1.6, 0.01, 1), 1);
    if (down >= 0 && down - dt < 0) { rig.shake = 0.5; this.flash = 6; for (let i = 0; i < 5; i++) this.blast(V(r() * 22, 3, r() * 22), 7); this.flash = 5; }
    if (down > -0.3 && down < 1.4) for (let i = 180 * dt; i > Math.random(); i--) { const a = Math.random() * 2 * PI, x = Math.sin(a), z = Math.cos(a), v = 15 + Math.random() * 7; this.sprites.add({ look: 'puff', cell: 2, last: 34, x: x * 25, y: 2.6 + Math.random() * 1.6, z: z * 25, vx: x * v, vy: 3 + Math.random() * 2.4, vz: z * v, size: 5, end: 16 + Math.random() * 7, life: 3 + Math.random() * 2, turn: Math.random() * 6, spin: r() * 0.4, color: 0xb89c80, alpha: 0.34, drag: 0.75, hold: 0.2 }); if (Math.random() < 0.6) this.sprites.add({ look: 'bits', cell: CELL.glow, x: x * 25, y: 1 + Math.random() * 3, z: z * 25, vx: x * v * 0.9, vy: 1 + Math.random() * 5, vz: z * v * 0.9, size: 0.2, life: 2.4 + Math.random(), color: 0xff7a28, heat: 6, glows: true, drag: 0.6 }); }
    rig.look([lerp(-66, -62, k), lerp(17, 21, k), lerp(44, 40, k)], [lerp(-6, 0, smooth(k)), lerp(12, 6.5, over(s, 0.6, 3.4)), lerp(-12, 0, smooth(k))], lerp(43, 40, k), t, 0.012, 0); lens.focus = 78; lens.open = 0.0008;
  }

  private light(t: number): void {
    const { on, rig } = this.kit, { id } = this, out = id === 'burst' || id === 'collapse' || id === 'fence', eye = rig.camera.position, look = rig.camera.getWorldDirection(V()), mid = eye.clone().addScaledVector(look, id === 'collapse' ? 70 : out ? 6 : 5), flick = 1 + 0.16 * Math.sin(t * 11) * Math.sin(t * 6.3 + 1) + 0.08 * Math.sin(t * 27);
    if (id !== 'fence') this.scene.environmentIntensity = out ? 0.28 : 0.16;
    on.moon.color.setHex(out ? 0x9db4d8 : 0xff9a58); on.moon.target.position.copy(mid); on.moon.position.copy(mid).addScaledVector(out ? V(-0.55, 0.6, id === 'collapse' ? -0.6 : 0.5).normalize() : V(0.35, 0.85, -0.5).normalize(), 34); on.moon.target.updateMatrixWorld(); on.moon.intensity = out ? 1.1 : 0.55 * flick;
    on.lampLights.forEach((l) => { l.intensity = 0; }); on.torch.intensity = 0; on.beacon.intensity = 0;
    const [gun, warm, third] = on.fireLights; for (const l of on.fireLights) l.intensity = 0;
    // The fire is always behind whoever is looked at, a little to one side.
    const side = V(look.z, 0, -look.x).normalize();
    gun.color.setHex(0xff7a30); gun.distance = out ? 60 : 26; gun.position.copy(mid).addScaledVector(look, out ? 3 : 3.2).addScaledVector(side, 2.6).setY(Math.max(1.6, mid.y + (out ? -6 : 1.6))); gun.intensity = (out ? 60 : 46) * flick + this.flash * (out ? 60 : 40);
    if (warm) { warm.color.setHex(0xff9a50); warm.distance = 16; warm.position.copy(eye).addScaledVector(side, -2.4).add(V(0, 1.2, 0)); warm.intensity = (out ? 5 : 9) * flick; }
    if (id === 'ember' || id === 'fuse' || id === 'last') { const at = this.spark ?? this.fuseLine.getPointAt(0.985); gun.position.copy(at).add(V(-0.7, 0.5, -0.9)); gun.distance = 6; gun.intensity = 1.7 * flick; if (warm) { warm.position.copy(at).add(V(0.02, 0.05, 0.02)); warm.distance = 2.4; warm.intensity = this.spark ? 0.22 * (0.7 + Math.random() * 0.6) : 0.05; } if (third) { third.color.setHex(0xff8038); third.distance = 20; third.position.set(3, 3, -2); third.intensity = 40 * flick; } }
    else if (id === 'goodnight') { gun.position.set(-1.1, 2.1, BOW.z - 0.1); gun.distance = 9; gun.intensity = 9 * flick; if (warm) { warm.position.copy(eye).add(V(0.7, 0.5, 0.2)); warm.intensity = 2.8 * flick; } }
    else if (third) { third.color.setHex(0xff7024); third.distance = 40; third.position.set(out ? 2 : 6, out ? 9 : 6, out ? 2 : -7); third.intensity = (out ? 150 : 60) * flick; }
    if (out) this.sprites.lift.value.setRGB(0.15 * flick, 0.078 * flick, 0.045); else this.sprites.lift.value.setRGB(0.16, 0.07, 0.03);
    // From outside the whole tent is a lantern, and lights the ground around it.
    if (out && third) { third.distance = 120; third.position.set(0, 13, 0); third.intensity = 1500 * flick; }
    if (id === 'burst' || id === 'fence') { const m = this.kit.hero.root.position; gun.position.set(m.x + 0.6, m.y - 2.4, m.z + 1.8); gun.intensity = 34 * flick + this.flash * 40; }
    on.bounce.position.set(eye.x, eye.y + 0.5, eye.z); on.bounce.intensity = id === 'ember' || id === 'fuse' || id === 'last' || id === 'goodnight' ? 0.08 : out ? 1.5 : 0.8;
    const { lights } = on.post; lights.forEach((l) => { l.power = 0; }); on.fireLights.slice(0, 3).forEach((l, i) => { const o = lights[i]; if (!o) return; o.x = l.position.x; o.y = l.position.y; o.z = l.position.z; o.cone = false; o.color.copy(l.color); o.power = l.intensity * 0.0016; });
    on.post.ground = out ? -300 : -1;
  }
}

/** Fire and smoke of the woods go by a clock of their own. */
import { stirWoods } from '../../../assets/woods';
const stir = (t: number): void => stirWoods(t, 1e4, 1e4);

/** Leaves splinters where it broke. */
function jag(g: THREE.BufferGeometry, end: number, way: number): void {
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) if (Math.abs(p.getY(i) - end) < 0.01) { const a = Math.atan2(p.getX(i), p.getZ(i)); p.setY(i, end + way * (0.25 + 0.55 * Math.abs(Math.sin(a * 5.3 + 1)) + 0.4 * Math.abs(Math.sin(a * 11.7))) * (Math.hypot(p.getX(i), p.getZ(i)) > 0.05 ? 1 : -0.6)); }
  g.computeVertexNormals();
}
/** Old paint in a red spiral over grey wood, and pale where it is freshly broken. */
function pole(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.8 });
  m.onBeforeCompile = (s) => {
    s.uniforms.cloud = { value: clouds(256) };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt; varying vec2 vPos;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = (modelMatrix * vec4(position, 1.0)).xyz; vPos = vec2(atan(position.x, position.z), position.y);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt; varying vec2 vPos; uniform sampler2D cloud;')
      .replace('#include <map_fragment>', `{ float grain = texture2D(cloud, vec2(vPos.x * 1.4, vPos.y * 0.06)).r, fine = texture2D(cloud, vec2(vPos.x * 5.0, vPos.y * 0.25)).g; vec3 wood = mix(vec3(0.17, 0.115, 0.07), vec3(0.30, 0.22, 0.14), grain) * (0.6 + 0.7 * fine);
        float band = step(0.5, fract(vPos.x / 6.2832 + vPos.y * 0.42)), chip = smoothstep(0.42, 0.50, texture2D(cloud, vec2(vPos.x * 0.6, vPos.y * 0.3)).b * 0.7 + fine * 0.3); diffuseColor.rgb = mix(wood, mix(vec3(0.36, 0.31, 0.22), vec3(0.17, 0.018, 0.013), band) * (0.55 + 0.6 * grain), chip * 0.9); }`);
  };
  m.customProgramCacheKey = () => 'kingpole'; return m;
}
/** Twisted cord, tarred, and black where it is about to burn. */
function cord(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.95 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vCord;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCord = uv; transformed += normal * 0.0016 * sin(uv.x * 420.0 + uv.y * 6.2832 * 2.0);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vCord;').replace('#include <map_fragment>', 'float strand = 0.5 + 0.5 * sin(vCord.x * 420.0 + vCord.y * 12.566); diffuseColor.rgb = mix(vec3(0.05, 0.035, 0.02), vec3(0.34, 0.25, 0.14), strand);');
  };
  m.customProgramCacheKey = () => 'fusecord'; return m;
}
