import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { CASINGS, type Fires, type Spent } from '../assets/casings';
import { textPlane } from '../assets/kit';
import { within, type Rect } from '../data/level';
import type { Surface } from '../data/props';
import type { WeaponId } from '../data/weapons';
import { makeRng } from '../sim/math';
import type { AirLight } from './post';
import { CELL, sheet, Sprites } from './sprites';

const MAX_BITS = 700, MAX_MARKS = 260;
/** Height of the ground under a spot. */
export type Floor = (x: number, z: number) => number;
const LEVEL: Floor = () => 0;
const GRAVITY = 15;

interface Bit { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; size: number; turn: THREE.Euler; spin: THREE.Vector3; rest: boolean; /** How springy it is. */ bounce: number; /** Leaves a smear where it lands. */ bleeds?: boolean }
interface Label { mesh: THREE.Mesh; life: number }

/** Marks sheet: which cells hold what. */
export const MARK = { splat: [0, 1, 5], spray: [2, 8], pool: [3, 4], hole: [6, 7] } as const;
const BLOOD = 0x3d0503, DARK = 0x240302;

/** How each gun flashes: length in metres, brightness, and how much smoke follows. */
const FLASH: Record<Exclude<WeaponId, 'flamethrower' | 'chainsaw'>, { long: number; heat: number; smoke: number }> = {
  pistol: { long: 0.85, heat: 1, smoke: 1 },
  smg: { long: 0.8, heat: 0.9, smoke: 1 },
  rifle: { long: 1.5, heat: 1.25, smoke: 2 },
  minigun: { long: 1.25, heat: 1.1, smoke: 1 },
  shotgun: { long: 1.22, heat: 1.7, smoke: 4 },
};
/** What flies off each surface. */
const HIT: Record<Surface, { dust: number; chips: number; count: number; sparks: number; puff: number }> = {
  brick: { dust: 0x8a7060, chips: 0x6e4a3a, count: 5, sparks: 1, puff: 1.25 },
  wood: { dust: 0x7a6448, chips: 0x6b4c2c, count: 6, sparks: 0, puff: 0.8 },
  car: { dust: 0x6a6a6c, chips: 0x7f8a90, count: 3, sparks: 9, puff: 0.6 },
  metal: { dust: 0x6a5648, chips: 0x5a3a28, count: 2, sparks: 12, puff: 0.6 },
  pole: { dust: 0x6a6a6c, chips: 0x4a4c50, count: 1, sparks: 14, puff: 0.5 },
  flesh: { dust: 0x3a0a08, chips: 0x4a100c, count: 4, sparks: 0, puff: 0.7 },
};

/** Whether there is no ground at a spot. */
export type Over = (x: number, z: number) => boolean;
const r = () => Math.random() * 2 - 1;
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);

/** Solid scraps that tumble, bounce and come to rest: chips, meat, glass and spent cases. */
class Scraps {
  readonly mesh: THREE.InstancedMesh;
  /** Height of the ground that whatever is added next stands on. */
  ground = 0;
  private readonly bits: Bit[] = [];
  private next = 0;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly at = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();
  private readonly color = new THREE.Color();

  constructor(scene: THREE.Scene, geometry: THREE.BufferGeometry, material: THREE.Material | THREE.Material[], private readonly max: number, private readonly floor: Floor, private readonly landed: (b: Bit) => void, /** Long things, which come to rest on their side. */ private readonly long = false) {
    this.mesh = new THREE.InstancedMesh(geometry, material, max);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false; this.mesh.receiveShadow = true;
    this.mesh.setColorAt(0, this.color);
    scene.add(this.mesh);
    this.clear();
  }

  clear(): void {
    this.bits.length = 0;
    for (let i = 0; i < this.max; i++) this.mesh.setMatrixAt(i, HIDDEN);
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  add(b: Omit<Bit, 'turn' | 'spin' | 'rest'>, color: number, turn = new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6), spin = new THREE.Vector3(r() * 18, r() * 18, r() * 18)): void {
    const i = this.next;
    this.next = (i + 1) % this.max;
    this.bits[i] = { ...b, y: b.y + this.ground, turn, spin, rest: false };
    this.mesh.visible = true;
    this.mesh.setColorAt(i, this.color.setHex(color));
    this.mesh.instanceColor!.needsUpdate = true;
  }

  /** Whatever lies where the ground is gone falls. */
  drop(over: Over): void { for (const b of this.bits) if (b?.rest && over(b.x, b.z)) { b.rest = false; b.vx = b.vy = b.vz = 0; } }

  /** Carries what lies or flies over `from` along to the same place `dx` metres east. */
  move(from: Rect, dx: number): void { for (const b of this.bits) if (b && within(from, b.x, b.z)) { b.x += dx; if (b.rest) { b.rest = false; b.vx = b.vy = b.vz = 0; } } }

  update(dt: number): void {
    if (!this.mesh.visible) return;
    let any = false;
    this.bits.forEach((b, i) => {
      if (b.life <= 0) return;
      any = true;
      b.life -= dt;
      if (b.life <= 0) { this.mesh.setMatrixAt(i, HIDDEN); return; }
      if (!b.rest) {
        b.vy -= GRAVITY * dt;
        b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
        b.turn.x += b.spin.x * dt; b.turn.y += b.spin.y * dt; b.turn.z += b.spin.z * dt;
        const floor = b.size * 0.4 + this.floor(b.x, b.z);
        if (b.y < floor && b.vy < 0) {
          b.y = floor;
          this.landed(b);
          b.vy *= -b.bounce; b.vx *= 0.55; b.vz *= 0.55; b.spin.multiplyScalar(0.55);
          if (Math.abs(b.vy) < 0.7) { b.rest = true; b.turn.x = Math.round(b.turn.x / Math.PI) * Math.PI; if (this.long) b.turn.z = 0; }
        }
      } else if (b.life > 0.6) return;
      // Sinks out of sight at the end.
      const s = b.size * Math.min(1, b.life * 1.8);
      this.mesh.setMatrixAt(i, this.m.compose(this.at.set(b.x, b.y, b.z), this.q.setFromEuler(b.turn), this.scale.setScalar(s)));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.visible = any;
  }
}

/** Blood on the ground, spreading pools, scorched patches and bullet holes. */
export class Marks {
  private readonly mesh: THREE.InstancedMesh;
  /** Cell, moment it was made, seconds it takes to spread, and 1 for soot, 2 for a hole, 3 for blood that dried long ago. */
  private readonly info: THREE.InstancedBufferAttribute;
  private readonly now = { value: 0 };
  private next = 0;
  private readonly m = new THREE.Matrix4();
  private readonly turn = new THREE.Matrix4();

  constructor(scene: THREE.Scene, private readonly floor: Floor, private readonly max = MAX_MARKS, private readonly slope = LEVEL) {
    this.info = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
    const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2, transparent: true, depthWrite: false, envMapIntensity: 1.2, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const marks = { value: sheet('marks') };
    material.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { marks, now: this.now });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 info; flat varying vec4 vInfo; varying vec2 vMark;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvInfo = info; vMark = uv;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform sampler2D marks; uniform float now; flat varying vec4 vInfo; varying vec2 vMark; float wet; vec3 mark; float tall;
          vec2 markAt(vec2 uv) { return (vec2(mod(vInfo.x, 3.0), 2.0 - floor(vInfo.x / 3.0)) + clamp(uv, 0.003, 0.997)) / 3.0; }`)
        .replace('#include <map_fragment>', `
          mark = texture2D(marks, markAt(vMark)).rgb;
          float age = now - vInfo.y, reach = vInfo.z > 0.0 ? 1.0 - pow(1.0 - clamp(age / vInfo.z, 0.0, 1.0), 2.5) : 1.0;
          float cover = mark.b * smoothstep(0.0, 0.05, reach * 1.05 - mark.r);
          // Deep blood is nearly black. It dries from the thin edges inward.
          wet = 1.0 - smoothstep(14.0, 60.0, age) * 0.8; tall = mark.g * smoothstep(0.0, 0.25, reach * 1.05 - mark.r);
          if (vInfo.w < 0.5) { diffuseColor.rgb = mix(vec3(0.05, 0.0035, 0.0025), vec3(0.016, 0.001, 0.001), smoothstep(0.2, 0.65, tall)); diffuseColor.a = cover * mix(0.72, 0.96, smoothstep(0.2, 0.6, tall)); }
          else if (vInfo.w < 1.5) { diffuseColor.rgb = vec3(0.012, 0.011, 0.01); diffuseColor.a = cover * 0.75; wet = 0.0; }
          else if (vInfo.w > 2.5) { diffuseColor.rgb = mix(vec3(0.05, 0.012, 0.007), vec3(0.016, 0.004, 0.003), smoothstep(0.2, 0.7, tall)); diffuseColor.a = cover * mix(0.5, 0.88, smoothstep(0.1, 0.6, tall)); wet = 0.35; age = 0.0; }
          else { diffuseColor.rgb = mix(vec3(0.01), vec3(0.32, 0.27, 0.23), smoothstep(0.3, 0.75, mark.g)); diffuseColor.a = cover; wet = 0.0; }
          diffuseColor.a *= 1.0 - smoothstep(80.0, 110.0, age);
          if (diffuseColor.a < 0.01) discard;`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.85, mix(0.34, 0.09, smoothstep(0.2, 0.6, tall)), wet);')
        .replace('#include <normal_fragment_maps>', `{
          vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx);
          float det = dot(sx, r1), k = vInfo.w > 1.5 && vInfo.w < 2.5 ? 0.05 : 0.02;
          vec3 g = sign(det) * (dFdx(tall) * r1 + dFdy(tall) * r2) * k;
          normal = normalize(abs(det) * normal - g);
        }`);
    };
    const g = new THREE.PlaneGeometry(2.6, 2.6).rotateX(-Math.PI / 2);
    g.setAttribute('info', this.info);
    this.mesh = new THREE.InstancedMesh(g, material, max);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.renderOrder = -2;
    scene.add(this.mesh);
    this.clear();
  }

  clear(): void {
    this.hole = null;
    for (let i = 0; i < this.max; i++) this.mesh.setMatrixAt(i, HIDDEN);
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  /** No mark lies over a hole, not even by its edge. */
  private hole: Over | null = null;
  private hangs(x: number, z: number, size: number): boolean {
    const { hole } = this;
    return !!hole && [0, 1, 2, 3, 4, 5, 6, 7].some((i) => [0, 0.55, 1.1].some((far) => hole(x + Math.sin(i * 0.785) * size * far, z + Math.cos(i * 0.785) * size * far)));
  }
  drop(over: Over): void {
    this.hole = over;
    const at = this.mesh.instanceMatrix.array;
    for (let i = 0; i < this.max; i++) if (this.hangs(at[i * 16 + 12], at[i * 16 + 14], Math.hypot(at[i * 16], at[i * 16 + 2]))) this.mesh.setMatrixAt(i, HIDDEN);
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  add(cell: number, x: number, y: number, z: number, size: number, turn: number, spread = 0, kind = 0, wall?: { x: number; z: number }): void {
    if (this.hangs(x, z, size)) return;
    const i = this.next;
    this.next = (i + 1) % this.max;
    this.m.makeRotationY(turn).scale(new THREE.Vector3(size, 1, size));
    // On a ramp it lies as steep as the ramp.
    const steep = wall ? 0 : this.slope(x, z);
    if (steep) this.m.premultiply(this.turn.makeShear(0, 0, 0, 0, 0, steep));
    // Stands the mark up against a wall that faces this way.
    if (wall) this.m.premultiply(this.turn.makeRotationX(Math.PI / 2)).premultiply(this.turn.makeRotationY(Math.atan2(wall.x, wall.z)));
    this.m.setPosition(x + (wall?.x ?? 0) * 0.02, y + (wall ? 0 : this.floor(x, z) + 0.012 + i * 0.00006), z + (wall?.z ?? 0) * 0.02);
    this.mesh.setMatrixAt(i, this.m);
    this.mesh.instanceMatrix.needsUpdate = true;
    this.info.setXYZW(i, cell, this.now.value, spread, kind);
    this.info.needsUpdate = true;
  }

  move(from: Rect, dx: number): void {
    const at = this.mesh.instanceMatrix.array;
    for (let i = 12; i < at.length; i += 16) if (within(from, at[i], at[i + 2])) at[i] += dx;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  update(dt: number): void { this.now.value += dt; }
}

/** An uneven little stone, so scraps do not all look alike. */
function shard(): THREE.BufferGeometry {
  const raw = new THREE.IcosahedronGeometry(0.6, 1);
  raw.deleteAttribute('normal'); raw.deleteAttribute('uv');
  // Joined corners, so scraps of meat are lumpy and not cut like gems.
  const g = mergeVertices(raw), p = g.getAttribute('position'), rnd = makeRng(3), moved = new Map<string, number>();
  for (let i = 0; i < p.count; i++) {
    const key = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(2)).join();
    if (!moved.has(key)) moved.set(key, 0.3 + rnd() * 0.6);
    const k = moved.get(key)!;
    p.setXYZ(i, p.getX(i) * k * 1.2, p.getY(i) * k * 0.6, p.getZ(i) * k);
  }
  g.computeVertexNormals();
  return g;
}

/** Short lived visuals. Everything is pooled, so a busy fight creates no garbage meshes. */
export class Effects {
  private readonly sprites: Sprites;
  private readonly scraps: Scraps;
  private readonly cases: Record<Spent, Scraps>;
  private readonly marks: Marks;
  private labels: Label[] = [];
  private readonly flash = new THREE.PointLight(0xffa850, 0, 10, 1.9);
  private readonly fire = new THREE.PointLight(0xff7a28, 0, 20, 1.4);
  private meat = 0;

  /** `floor` is the ground itself. `base` is the same without kerbs, and heights below count from there. */
  constructor(private readonly scene: THREE.Scene, floor: Floor, private readonly base = LEVEL, slope = LEVEL) {
    this.sprites = new Sprites(scene);
    this.marks = new Marks(scene, floor, MAX_MARKS, slope);
    this.scraps = new Scraps(scene, shard(), new THREE.MeshStandardMaterial({ roughness: 0.5, color: 0x8a8080 }), MAX_BITS, floor, (b) => {
      if (b.bleeds && this.meat++ % 3 === 0) this.marks.add(MARK.splat[this.meat % 3], b.x, 0, b.z, 0.12 + Math.random() * 0.14, Math.random() * 6);
      b.bleeds = false;
    });
    const spent = (what: Spent) => { const { geometry, material } = CASINGS[what].make(); return new Scraps(scene, geometry, material, CASINGS[what].most, floor, () => {}, true); };
    this.cases = { pistol: spent('pistol'), smg: spent('smg'), rifle: spent('rifle'), minigun: spent('minigun'), link: spent('link'), magazine: spent('magazine'), rifleMagazine: spent('rifleMagazine'), smgMagazine: spent('smgMagazine'), shotgun: spent('shotgun') };
    scene.add(this.flash, this.fire);
    this.clear();
  }

  clear(): void {
    this.sprites.clear(); this.scraps.clear(); for (const o of Object.values(this.cases)) o.clear(); this.marks.clear();
    for (const l of this.labels) this.dropLabel(l);
    this.labels = [];
    this.flash.intensity = this.fire.intensity = 0;
  }

  /** Whatever is added next stands on the ground at this spot. */
  /** The ground gives way: scraps on it fall, and marks on it are gone. */
  hollow(over: Over): void { for (const o of [this.scraps, ...Object.values(this.cases), this.marks]) o.drop(over); }

  /** The player changed floors on a ramp: whatever is on it goes along, see Ramp. */
  move(from: Rect, dx: number): void {
    for (const o of [this.sprites, this.scraps, ...Object.values(this.cases), this.marks]) o.move(from, dx);
    for (const l of this.labels) if (within(from, l.mesh.position.x, l.mesh.position.z)) l.mesh.position.x += dx;
  }

  private stand(x: number, z: number): number { const y = this.base(x, z); for (const o of Object.values(this.cases)) o.ground = y; return (this.sprites.ground = this.scraps.ground = y); }

  /** What the mist should glow with. */
  /** Moves the flashes, for a picture of a ramp's other floor. */
  shine(dx: number): void { this.flash.position.x += dx; this.fire.position.x += dx; }

  lights(slots: AirLight[]): void {
    [this.flash, this.fire].forEach((l, i) => {
      const s = slots[i];
      s.x = l.position.x; s.y = l.position.y; s.z = l.position.z; s.cone = false;
      s.color.copy(l.color); s.power = l.intensity * 0.0011;
    });
  }

  // ---- guns

  /** Burning gas and a lit cloud at the end of a barrel. */
  muzzle(x: number, y: number, z: number, heading: number, weapon: keyof typeof FLASH): void {
    this.stand(x, z);
    const { long, heat, smoke } = FLASH[weapon], dx = Math.sin(heading), dz = Math.cos(heading), s = this.sprites;
    const l = long * (0.8 + Math.random() * 0.4);
    s.add({ look: 'bits', cell: CELL.flash + Math.floor(Math.random() * 4), x: x + dx * l * 0.44, y, z: z + dz * l * 0.44, size: l, life: 0.045, along: { x: dx, y: 0, z: dz }, wide: 0.75, color: 0xffb060, heat: 9 * heat, glows: true, hold: 0.7 });
    s.add({ look: 'bits', cell: CELL.star + Math.floor(Math.random() * 2), x: x + dx * 0.05, y, z: z + dz * 0.05, size: l * 0.75, life: 0.035, turn: Math.random() * 6, color: 0xffa550, heat: 6 * heat, glows: true });
    s.add({ look: 'bits', cell: CELL.glow, x: x + dx * 0.3, y, z: z + dz * 0.3, size: l * 3.2, life: 0.06, color: 0xff8a3a, heat: 0.35 * heat, glows: true });
    for (let i = 0; i < smoke; i++) {
      const v = 1.2 + Math.random() * 2.6;
      s.add({ look: 'puff', cell: 3, last: 34, x: x + dx * 0.15, y, z: z + dz * 0.15, vx: dx * v + r() * 0.4, vy: 0.3 + Math.random() * 0.4, vz: dz * v + r() * 0.4, size: 0.12, end: 1 + Math.random() * 0.6, life: 0.6 + Math.random() * 0.6, turn: Math.random() * 6, spin: r() * 0.8, drag: 4, color: 0x7a766e, alpha: 0.2, hold: 0 });
    }
    for (let i = 0; i < 3 * heat; i++) this.spark(x, y, z, dx * 9 + r() * 2.5, 0.5 + r() * 2, dz * 9 + r() * 2.5, 0.14, 0xffa040);
    this.flash.position.set(x + dx * 0.6, y + 0.3 + this.base(x, z), z + dz * 0.6);
    // No two shots burn alike.
    this.flash.intensity = 46 * heat ** 0.6 * (0.65 + Math.random() * 0.7);
  }

  /** An empty case leaves the gun through its port at `at`, in the world, and keeps the speed of whoever shoots. */
  eject(at: THREE.Vector3, heading: number, weapon: Fires, vx = 0, vz = 0): void {
    const y = at.y - this.stand(at.x, at.z), dx = Math.sin(heading), dz = Math.cos(heading), along = Math.atan2(-dz, dx);
    const fly = (what: Spent, right: number, up: number, back: number) => this.cases[what].add({
      x: at.x, y, z: at.z, vx: vx - dz * right - dx * back + r() * 0.3, vy: up, vz: vz + dx * right - dz * back + r() * 0.3, life: 14, size: CASINGS[what].radius / 0.4, bounce: 0.42,
    }, 0xffffff, new THREE.Euler(0, along, 0), new THREE.Vector3(r() * 5, (14 + Math.random() * 14) * (Math.random() < 0.8 ? 1 : -1), r() * 5));
    // The minigun lets them fall, with the links of its belt.
    if (weapon === 'minigun') { fly('minigun', 0.7 + Math.random() * 0.6, -0.4, 0.1); fly('link', 1.1 + Math.random() * 0.7, 0.3, -0.2); return; }
    const slow = weapon === 'shotgun' ? 0.75 : 1;
    fly(weapon, (1.8 + Math.random() * 1.2) * slow, (2 + Math.random()) * slow, 0.5);
  }

  /** An empty magazine slides out of a gun at `at`, in the world, foot first along `way`. */
  unload(at: THREE.Vector3, way: THREE.Vector3, heading: number, vx = 0, vz = 0, what: 'magazine' | 'rifleMagazine' | 'smgMagazine' = 'magazine'): void {
    this.cases[what].add({ x: at.x, y: at.y - this.stand(at.x, at.z), z: at.z, vx: vx * 0.8 + way.x * 0.7, vy: way.y * 0.9, vz: vz * 0.8 + way.z * 0.7, life: 20, size: CASINGS.magazine.radius / 0.4, bounce: 0.25 }, 0xffffff, new THREE.Euler(0, heading - Math.PI / 2, 1.2), new THREE.Vector3(r() * 2, r() * 3, -2.5 + r() * 2));
  }

  private spark(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, color: number): void {
    this.sprites.add({ look: 'bits', cell: CELL.streak, x, y, z, vx, vy, vz, size: 0.09, wide: 0.22, flies: true, life: life * (0.5 + Math.random()), gravity: 9, drag: 1.5, color, heat: 7, glows: true });
  }

  /** A bullet too fast to see but for its glow. `y1` is lower when the target is on the ground. */
  tracer(x0: number, z0: number, x1: number, z1: number, y: number, y1 = y): void {
    y1 += this.base(x1, z1) - this.stand(x0, z0);
    const dx = x1 - x0, dy = y1 - y, dz = z1 - z0, d = Math.hypot(dx, dy, dz) || 1, long = Math.min(d, 4.5), speed = 190, life = Math.max(0.02, (d - long) / speed + 0.018);
    this.sprites.add({ look: 'bits', cell: CELL.streak, x: x0 + (dx / d) * long * 0.5, y: y + (dy / d) * long * 0.5, z: z0 + (dz / d) * long * 0.5, vx: (dx / d) * speed, vy: (dy / d) * speed, vz: (dz / d) * speed, size: long, wide: 0.05, along: { x: dx / d, y: dy / d, z: dz / d }, life, color: 0xffc070, heat: 2.6, glows: true, hold: 0.8 });
    // The air it disturbed hangs there for a moment.
    this.sprites.add({ look: 'bits', cell: CELL.streak, x: (x0 + x1) / 2, y: (y + y1) / 2, z: (z0 + z1) / 2, size: d, wide: 0.05 / d, along: { x: dx / d, y: dy / d, z: dz / d }, life: 0.13, color: 0xffb070, heat: 0.1, glows: true, hold: 0 });
  }

  /** A bullet striking something hard. The normal points out of it. */
  impact(x: number, y: number, z: number, nx: number, nz: number, surface: Surface, scar: boolean): void {
    this.stand(x, z);
    const { dust, chips, count, sparks, puff } = HIT[surface], s = this.sprites;
    for (let i = 0; i < 2; i++) {
      const v = 1 + Math.random() * 1.6;
      s.add({ look: 'puff', cell: 1, last: 34, x: x + nx * 0.08, y, z: z + nz * 0.08, vx: nx * v + r() * 0.5, vy: 0.4 + r() * 0.5, vz: nz * v + r() * 0.5, size: 0.25 * puff, end: (0.8 + Math.random() * 0.7) * puff, life: 0.5 + Math.random() * 0.5, turn: Math.random() * 6, spin: r(), drag: 3.5, color: dust, alpha: 0.7, hold: 0.15 });
    }
    for (let i = 0; i < count; i++) this.scraps.add({ x, y, z, vx: nx * (1 + Math.random() * 3) + r() * 1.6, vy: 0.5 + Math.random() * 3, vz: nz * (1 + Math.random() * 3) + r() * 1.6, life: 2 + Math.random() * 3, size: 0.02 + Math.random() * 0.04, bounce: 0.35 }, chips);
    for (let i = 0; i < sparks; i++) this.spark(x, y, z, nx * (3 + Math.random() * 6) + r() * 4, r() * 4 + 1.5, nz * (3 + Math.random() * 6) + r() * 4, 0.28, i % 3 ? 0xffa040 : 0xffd890);
    if (sparks > 4) s.add({ look: 'bits', cell: CELL.star + 1, x: x + nx * 0.05, y, z: z + nz * 0.05, size: 0.5, life: 0.05, turn: Math.random() * 6, color: 0xffb060, heat: 4, glows: true });
    if (scar) this.marks.add(MARK.hole[Math.floor(Math.random() * 2)], x, y + this.base(x, z) + r() * 0.12, z, 0.07 + Math.random() * 0.03, Math.random() * 6, 0, 2, { x: nx, z: nz });
  }

  // ---- blood

  /** A bullet through a body: a spurt out of the back, mist round it, and drops that reach the street. */
  wound(x: number, y: number, z: number, heading: number, force: number, color = BLOOD): void {
    this.stand(x, z);
    const dx = Math.sin(heading), dz = Math.cos(heading), s = this.sprites, long = 0.55 + force * 0.35;
    s.add({ look: 'blood', cell: CELL.burst + Math.floor(Math.random() * 4), x: x + dx * long * 0.42, y: y + 0.04, z: z + dz * long * 0.42, vx: dx * 2.6, vy: -0.4, vz: dz * 2.6, size: long * 0.6, end: long * 1.25, life: 0.24, along: { x: dx, y: 0.12 + r() * 0.1, z: dz }, wide: 0.95, color, hold: 0.1, alpha: 0.7, drag: 3 });
    // A smaller splash back toward the gun.
    s.add({ look: 'blood', cell: CELL.burst + Math.floor(Math.random() * 4), x: x - dx * 0.5, y, z: z - dz * 0.5, vx: -dx, vz: -dz, size: 0.3, end: 0.55, life: 0.16, along: { x: -dx, y: 0.2, z: -dz }, wide: 0.8, color });
    for (let i = 0; i < 3; i++) s.add({ look: 'blood', cell: CELL.mist, x: x + dx * 0.1, y, z: z + dz * 0.1, vx: dx * (1 + Math.random() * 2) + r() * 0.4, vy: r() * 0.4, vz: dz * (1 + Math.random() * 2) + r() * 0.4, size: 0.3, end: 0.9 + force * 0.3, life: 0.35 + Math.random() * 0.25, turn: Math.random() * 6, drag: 3, color, alpha: 0.75, hold: 0 });
    for (let i = 0; i < 8 + force * 6; i++) this.drop(x, y, z, dx * (1.5 + Math.random() * 4.5) + r() * 1.1, 0.6 + Math.random() * 2.4, dz * (1.5 + Math.random() * 4.5) + r() * 1.1, color);
    if (color === BLOOD && Math.random() < 0.3 + force * 0.3) {
      const d = 0.9 + Math.random() * 1.1;
      this.marks.add(MARK.spray[Math.floor(Math.random() * 2)], x + dx * d, 0, z + dz * d, 0.2 + force * 0.14 + Math.random() * 0.14, heading - Math.PI / 2);
    }
  }

  private drop(x: number, y: number, z: number, vx: number, vy: number, vz: number, color: number): void {
    this.sprites.add({ look: 'blood', cell: CELL.drops + (Math.random() < 0.5 ? 0 : 1), x, y, z, vx, vy, vz, size: 0.12 + Math.random() * 0.12, wide: 0.45, flies: true, life: 1.2, gravity: GRAVITY, color, hold: 0.9 });
  }

  /** Scraps of flesh thrown from a body. */
  meatFrom(x: number, y: number, z: number, heading: number, cone: number, count: number, speed: number, colors: readonly number[] = [0x4a100c, 0x2e0705, 0x5a1f16]): void {
    this.stand(x, z);
    for (let i = 0; i < count; i++) {
      const a = heading + r() * cone, v = speed * (0.3 + Math.random());
      this.scraps.add({ x: x + r() * 0.15, y: y + r() * 0.25, z: z + r() * 0.15, vx: Math.sin(a) * v, vy: 1.5 + Math.random() * 4, vz: Math.cos(a) * v, life: 5 + Math.random() * 5, size: 0.03 + Math.random() ** 2 * 0.11, bounce: 0.12, bleeds: true }, colors[i % colors.length]);
    }
  }

  /** Blood that creeps out from under a body. */
  pool(x: number, z: number, size: number): void {
    this.marks.add(MARK.pool[Math.floor(Math.random() * 2)], x, 0, z, size * 0.62, Math.random() * 6, 7 + Math.random() * 4);
  }

  stain(x: number, z: number, size: number): void {
    this.marks.add(MARK.splat[Math.floor(Math.random() * 3)], x, 0, z, size, Math.random() * 6);
  }

  /** A body bursting: a red cloud, a rain of blood and meat, and a street that stays covered in it. */
  gush(x: number, z: number, radius: number): void {
    this.gore(x, z, radius, BLOOD, DARK, [0x4a100c, 0x2e0705, 0x5a1f16, 0x6e3a26]);
    this.stain(x, z, 1.5);
    this.pool(x, z, 1.7);
    // Thinner the farther it was thrown.
    for (let i = 0; i < 12; i++) {
      const a = i * 0.524 + Math.random() * 0.4, d = radius * (0.45 + Math.random() * 0.9);
      this.marks.add(i % 2 ? MARK.spray[i % 4 === 1 ? 0 : 1] : MARK.splat[i % 3], x + Math.sin(a) * d, 0, z + Math.cos(a) * d, 0.85 - (d / radius) * 0.35 + Math.random() * 0.25, a - Math.PI / 2);
    }
  }

  /** The cloud, strings and scraps of any body that goes off. */
  gore(x: number, z: number, radius: number, color: number, dark: number, meat: readonly number[]): void {
    this.stand(x, z);
    const s = this.sprites;
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * 6.28 + r() * 0.2, long = radius * (0.55 + Math.random() * 0.4), up = 0.15 + Math.random() * 0.7, k = Math.hypot(1, up);
      const w = { x: Math.sin(a) / k, y: up / k, z: Math.cos(a) / k };
      s.add({ look: 'blood', cell: CELL.burst + (i % 4), x: x + w.x * long * 0.45, y: 0.9 + w.y * long * 0.45, z: z + w.z * long * 0.45, vx: w.x * radius * 1.8, vy: w.y * 2 - 0.5, vz: w.z * radius * 1.8, size: long * 0.6, end: long * 1.7, life: 0.35 + Math.random() * 0.12, along: w, wide: 0.7, color: i % 2 ? color : dark, drag: 2.5, gravity: 4, hold: 0.45 });
    }
    for (let i = 0; i < 16; i++) {
      const a = Math.random() * 6.28, v = Math.random() * radius * 2.2;
      s.add({ look: i % 3 ? 'blood' : 'puff', cell: i % 3 ? CELL.mist : 2, last: i % 3 ? CELL.mist : 34, x, y: 0.9 + r() * 0.4, z, vx: Math.sin(a) * v, vy: 0.5 + Math.random() * 1.6, vz: Math.cos(a) * v, size: radius * 0.35, end: radius * (0.7 + Math.random() * 0.6), life: 0.7 + Math.random() * 0.9, turn: Math.random() * 6, spin: r() * 0.7, drag: 3.2, color: i % 3 ? color : dark, alpha: i % 3 ? 0.9 : 0.55, hold: 0 });
    }
    for (let i = 0; i < 110; i++) { const a = Math.random() * 6.28, v = radius * (0.3 + Math.random() * 2.4); this.drop(x + r() * 0.3, 0.7 + Math.random() * 0.8, z + r() * 0.3, Math.sin(a) * v, 1 + Math.random() * 6, Math.cos(a) * v, i % 2 ? color : dark); }
    this.meatFrom(x, 1, z, 0, Math.PI, 44, radius * 1.9, meat);
  }

  // ---- the boss of the bridge

  /** Something enormous comes down: dust rolls out from under it, and grit jumps off the road for metres around. */
  tremor(x: number, z: number, force: number): void {
    this.stand(x, z);
    const s = this.sprites;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * 6.28 + r() * 0.3, v = (2.6 + Math.random() * 2.6) * (0.6 + force);
      s.add({ look: 'puff', cell: 4, last: 34, x: x + Math.sin(a) * 1.1, y: 0.25, z: z + Math.cos(a) * 1.1, vx: Math.sin(a) * v, vy: 0.35 + Math.random() * 0.5, vz: Math.cos(a) * v, size: 1.3, end: 2.3 + force * 1.8, life: 1 + Math.random() * 0.7, turn: Math.random() * 6, spin: r() * 0.5, drag: 3, color: 0x9a9284, alpha: 0.12 + force * 0.12, hold: 0 });
    }
    // What lies on the road is thrown up, less the farther away it is.
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * 6.28, d = 1.5 + Math.random() * 11, k = (1 - d / 14) * (0.5 + force);
      this.scraps.add({ x: x + Math.sin(a) * d, y: 0.03, z: z + Math.cos(a) * d * 0.7, vx: r() * 0.5, vy: 1 + 2.4 * k * Math.random(), vz: r() * 0.5, life: 0.6 + Math.random() * 0.5, size: 0.015 + Math.random() * 0.03, bounce: 0.2 }, i % 3 ? 0x57534c : 0x3a3733);
      if (i % 3 === 0) s.add({ look: 'puff', cell: 4, last: 34, x: x + Math.sin(a) * d, y: 0.08, z: z + Math.cos(a) * d * 0.7, vy: 0.5 * k + 0.1, size: 0.3, end: 0.9 + k, life: 0.7 + Math.random() * 0.5, turn: Math.random() * 6, drag: 2, color: 0x6a655c, alpha: 0.12 + 0.12 * k, hold: 0 });
    }
  }

  /** A snout, a chin or a car strikes the road: chips, dust and a scar. */
  slam(x: number, z: number, size: number): void {
    this.stand(x, z);
    this.dust(x, z, 1.6 * size); this.dust(x, z, 1 * size);
    for (let i = 0; i < 22 * size; i++) { const a = Math.random() * 6.28, v = 1.5 + Math.random() * 5; this.scraps.add({ x, y: 0.1, z, vx: Math.sin(a) * v, vy: 1.5 + Math.random() * 4, vz: Math.cos(a) * v, life: 2 + Math.random() * 3, size: 0.025 + Math.random() * 0.07, bounce: 0.3 }, i % 2 ? 0x2c2a28 : 0x4d4944); }
    this.marks.add(MARK.splat[Math.floor(Math.random() * 3)], x, 0, z, size, Math.random() * 6, 0, 1);
  }

  /** Metal over asphalt. */
  scrape(x: number, y: number, z: number, vx: number, many: number): void {
    this.stand(x, z);
    for (let i = 0; i < many; i++) this.spark(x + r(), y, z + r() * 0.8, vx * Math.random() * 0.8 + r() * 3, 1 + Math.random() * 4, r() * 4, 0.45, i % 3 ? 0xffa040 : 0xffd890);
  }

  /** A gush of what was in its stomach, on its way from a mouth to the road. */
  vomit(from: { x: number; y: number; z: number }, to: { x: number; z: number }, seconds: number): void {
    this.stand(to.x, to.z);
    const vx = (to.x - from.x) / seconds, vz = (to.z - from.z) / seconds, vy = GRAVITY * seconds / 2 - from.y / seconds, s = this.sprites, k = Math.hypot(vx, vz) || 1;
    for (let i = 0; i < 7; i++) {
      const w = 0.72 + Math.random() * 0.4, side = r() * 1.6;
      s.add({ look: 'blood', cell: i % 3 ? CELL.mist : CELL.burst + (i % 4), x: from.x + r() * 0.2, y: from.y + r() * 0.15, z: from.z + r() * 0.25, vx: vx * w - (vz / k) * side, vy: vy + r() * 0.8, vz: vz * w + (vx / k) * side, size: 0.45, end: 1.5 + Math.random() * 0.8, life: seconds, turn: Math.random() * 6, spin: r() * 2, gravity: GRAVITY, color: i % 2 ? 0xa8c832 : 0x6d8420, alpha: 0.95, hold: 0.7 });
    }
    for (let i = 0; i < 9; i++) this.drop(from.x + r() * 0.3, from.y + r() * 0.2, from.z + r() * 0.3, vx * (0.6 + Math.random() * 0.6) + r(), vy + r() * 1.4, vz * (0.6 + Math.random() * 0.6) + r() * 1.6, i % 4 ? 0x8ba428 : 0x3c1a0c);
  }

  /** The gush meets the road. */
  splatter(x: number, z: number, radius: number): void {
    this.gore(x, z, radius, 0x93b02a, 0x5a7018, [0x55651a, 0x3a1a0c, 0x6e7a34]);
    for (let i = 0; i < 7; i++) { const a = i * 0.9 + r() * 0.4, d = radius * (0.7 + Math.random() * 0.5); this.bubble(x + Math.sin(a) * d * 0.7, z + Math.cos(a) * d * 0.7); }
  }

  /** A head as big as a car goes off at `y` metres: a red cloud, skull and teeth, and long strings of meat over half the bridge. */
  headburst(x: number, y: number, z: number): void {
    this.stand(x, z);
    const s = this.sprites;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * 6.28 + r() * 0.2, up = r() * 0.7 + 0.3, k = Math.hypot(1, up), long = 3.6 + Math.random() * 2.6, w = { x: Math.sin(a) / k, y: up / k, z: Math.cos(a) / k };
      s.add({ look: 'blood', cell: CELL.burst + (i % 4), x: x + w.x * long * 0.4, y: y + w.y * long * 0.4, z: z + w.z * long * 0.4, vx: w.x * 9, vy: w.y * 5, vz: w.z * 9, size: long * 0.6, end: long * 1.7, life: 0.5 + Math.random() * 0.25, along: w, wide: 0.75, color: i % 2 ? 0x8c0f08 : 0x5a0805, drag: 2.4, gravity: 5, hold: 0.45 });
    }
    for (let i = 0; i < 34; i++) {
      const a = Math.random() * 6.28, v = Math.random() * 7;
      s.add({ look: i % 3 ? 'blood' : 'puff', cell: i % 3 ? CELL.mist : 2, last: i % 3 ? CELL.mist : 34, x: x + r() * 0.8, y: y + r() * 0.8, z: z + r() * 0.8, vx: Math.sin(a) * v, vy: r() * 2 + 1.4, vz: Math.cos(a) * v, size: 1.4, end: 3 + Math.random() * 2, life: 1 + Math.random() * 1.4, turn: Math.random() * 6, spin: r() * 0.7, drag: 2.6, gravity: 0.6, color: i % 3 ? 0x7a0d07 : DARK, alpha: 0.8, hold: 0 });
    }
    for (let i = 0; i < 240; i++) { const a = Math.random() * 6.28, v = 1 + Math.random() * 11; this.drop(x + r() * 0.7, y + r() * 0.7, z + r() * 0.7, Math.sin(a) * v, r() * 2 + 4 + Math.random() * 5, Math.cos(a) * v, i % 2 ? BLOOD : DARK); }
    // Meat, then larger pieces, then bone and teeth.
    this.meatFrom(x, y, z, 0, Math.PI, 70, 8);
    for (let i = 0; i < 46; i++) {
      const a = Math.random() * 6.28, v = 2 + Math.random() * 8, bone = i % 3 === 0;
      this.scraps.add({ x: x + r() * 0.6, y: y + r() * 0.6, z: z + r() * 0.6, vx: Math.sin(a) * v, vy: 2 + Math.random() * 7, vz: Math.cos(a) * v, life: 14 + Math.random() * 10, size: bone ? 0.05 + Math.random() * 0.1 : 0.12 + Math.random() * 0.2, bounce: bone ? 0.3 : 0.1, bleeds: !bone }, bone ? 0xb8ab8c : i % 2 ? 0x4a100c : 0x5e2217);
    }
    this.pool(x, z, 3.4); this.pool(x + 1.6, z + r() * 1.5, 2.4);
    for (let i = 0; i < 22; i++) { const a = i * 0.7 + r() * 0.3, d = 1.5 + Math.random() * 6; this.marks.add(i % 2 ? MARK.spray[i % 4 === 1 ? 0 : 1] : MARK.splat[i % 3], x + Math.sin(a) * d, 0, z + Math.cos(a) * d, 1.5 - d * 0.12 + Math.random() * 0.4, a - Math.PI / 2); }
  }

  /** What a torn neck pumps out, one beat of it. */
  spurt(x: number, y: number, z: number, heading: number, force: number): void {
    this.stand(x, z);
    const dx = Math.sin(heading), dz = Math.cos(heading), v = 2 + force * 5;
    this.sprites.add({ look: 'blood', cell: CELL.burst + Math.floor(Math.random() * 4), x: x + dx * 0.5, y, z: z + dz * 0.5, vx: dx * v, vy: 0.8 * force, vz: dz * v, size: 0.5 + force * 0.5, end: 1.1 + force * 1.4, life: 0.35, along: { x: dx, y: 0.1, z: dz }, wide: 0.6, color: BLOOD, gravity: 5, drag: 1.5, hold: 0.3 });
    for (let i = 0; i < 3 + force * 9; i++) this.drop(x + r() * 0.35, y + r() * 0.3, z + r() * 0.35, dx * v * (0.4 + Math.random() * 0.8) + r() * 0.9, 0.5 + Math.random() * 3 * force, dz * v * (0.4 + Math.random() * 0.8) + r() * 0.9, i % 3 ? BLOOD : DARK);
    if (Math.random() < 0.35) this.stain(x + dx * (1 + Math.random() * 2.4 * force), z + r() * 1.4, 0.4 + Math.random() * 0.7);
  }

  // ---- fire

  /** Black smoke that climbs from something big that burns, and leans away with the wind. Call a few times a second. */
  plume(x: number, y: number, z: number, size: number): void {
    this.sprites.add({ look: 'puff', cell: 4, last: 34, x: x + r() * 0.5, y: y + 0.5, z: z + r() * 0.4, vx: -0.5 + r() * 0.3, vy: 1.7 + Math.random() * 0.8, vz: -0.7 + r() * 0.3, size: size * 0.55, end: size * (1.7 + Math.random() * 0.8), life: 3.4 + Math.random() * 1.6, color: 0x0b0a09, heat: 0.04, hold: 0.3 });
  }

  /** Petrol going up: a flash, a rolling fireball, black smoke, sparks and stones, and a burnt patch. */
  blast(x: number, z: number, radius: number): void {
    this.stand(x, z);
    const s = this.sprites, size = radius * 1.5;
    s.add({ look: 'bits', cell: CELL.glow, x, y: 0.8, z, size: size * 3, life: 0.16, color: 0xff9040, heat: 1.6, glows: true, hold: 0 });
    s.add({ look: 'blast', cell: 0, last: 34.9, x, y: radius * 0.45, z, vy: 0.9, size: size * 1.15, end: size * 1.6, life: 1.5, turn: r() * 0.4, color: 0x17130f, heat: 1.5, hold: 0.25 });
    for (let i = 0; i < 6; i++) {
      const a = i * 1.05 + r() * 0.4, v = radius * (0.7 + Math.random());
      s.add({ look: 'blast', cell: 1, last: 34.9, x: x + Math.sin(a) * 0.3, y: 0.5, z: z + Math.cos(a) * 0.3, vx: Math.sin(a) * v, vy: 0.5 + Math.random() * 1.4, vz: Math.cos(a) * v, size: size * 0.45, end: size * 0.95, life: 0.75 + Math.random() * 0.6, wait: Math.random() * 0.05, turn: Math.random() * 6, spin: r() * 0.6, drag: 3, color: 0x1a1612, heat: 1.25, hold: 0.2 });
    }
    for (let i = 0; i < 7; i++) s.add({ look: 'puff', cell: 4, last: 34, x: x + r() * radius * 0.5, y: 0.6 + Math.random(), z: z + r() * radius * 0.5, vx: r() * 0.7 + 0.3, vy: 0.9 + Math.random() * 0.9, vz: r() * 0.6, size: size * 0.5, end: size * (1 + Math.random() * 0.4), life: 2 + Math.random() * 1.6, wait: 0.2 + Math.random() * 0.3, turn: Math.random() * 6, spin: r() * 0.4, drag: 0.8, color: 0x2a2724, alpha: 0.6, hold: 0.1 });
    s.add({ look: 'bits', cell: CELL.wave, along: { x: 0, y: 0, z: 1 }, wide: 1, x, y: 0.3, z, size: 0.4, end: radius * 2.6, life: 0.22, color: 0xffb070, heat: 0.8, glows: true, hold: 0 });
    for (let i = 0; i < 34; i++) { const a = Math.random() * 6.28, v = 4 + Math.random() * 11; this.spark(x, 0.7, z, Math.sin(a) * v, 2 + Math.random() * 7, Math.cos(a) * v, 0.6, i % 3 ? 0xff9030 : 0xffd080); }
    for (let i = 0; i < 16; i++) { const a = Math.random() * 6.28, v = 2 + Math.random() * 6; this.scraps.add({ x, y: 0.5, z, vx: Math.sin(a) * v, vy: 2 + Math.random() * 5, vz: Math.cos(a) * v, life: 3 + Math.random() * 3, size: 0.04 + Math.random() * 0.08, bounce: 0.35 }, 0x24211e); }
    this.marks.add(MARK.splat[Math.floor(Math.random() * 3)], x, 0, z, radius * 0.75, Math.random() * 6, 0, 1);
    this.fire.position.set(x, 1.6 + this.base(x, z), z);
    this.fire.intensity = 420;
  }

  /** A twelfth of a second of burning fuel, out to `length` metres. Licks overlap into one rolling stream. */
  jet(x: number, y: number, z: number, heading: number, length: number): void {
    this.stand(x, z);
    const s = this.sprites, fx = Math.sin(heading), fz = Math.cos(heading);
    s.add({ look: 'bits', cell: CELL.flash + Math.floor(Math.random() * 4), x: x + fx * 0.5, y, z: z + fz * 0.5, size: 1.1 + Math.random() * 0.3, life: 0.09, along: { x: fx, y: 0, z: fz }, wide: 0.3, color: 0xffa040, heat: 3.4, glows: true, hold: 0.4 });
    for (let i = 0; i < 5; i++) {
      const a = heading + r() * 0.07, dx = Math.sin(a), dz = Math.cos(a), life = 0.42 + Math.random() * 0.2, drag = 2.2, film = Math.random() * 90;
      // Fast enough to run out of speed where the fire ends.
      const v = (length * (0.7 + Math.random() * 0.22) * drag) / (1 - Math.exp(-drag * life)), rise = 0.05 + Math.random() * 0.1, long = 1.1 + length * 0.2;
      s.add({ look: 'fire', cell: film, last: film + 2.4, x: x + dx * 0.2, y, z: z + dz * 0.2, vx: dx * v, vy: v * rise * 0.5, vz: dz * v, size: 0.55, end: long * (0.9 + Math.random() * 0.4), along: { x: dx, y: rise, z: dz }, wide: 0.5 + Math.random() * 0.2, life, wait: (i / 5) * 0.083, drag, heat: 1.25, hold: 0.45 });
    }
    if (Math.random() < 0.35) { const d = length * (0.6 + Math.random() * 0.4); s.add({ look: 'puff', cell: 6, last: 34, x: x + fx * d, y: y + 0.5, z: z + fz * d, vx: fx * 1.5 + 0.3, vy: 1.3 + Math.random() * 0.6, vz: fz * 1.5, size: 0.7, end: 2.3, life: 1.6, wait: 0.35, turn: Math.random() * 6, spin: r() * 0.5, drag: 1, color: 0x24211f, alpha: 0.13, hold: 0 }); }
    if (Math.random() < 0.7) { const d = length * Math.random(); this.ember(x + fx * d, y, z + fz * d); }
    const d = Math.min(length * 0.55, 3.5);
    this.fire.position.set(x + fx * d, 1.7 + this.base(x + fx * d, z + fz * d), z + fz * d);
    this.fire.intensity = Math.max(this.fire.intensity, 95 + Math.random() * 45);
  }

  /** A twelfth of a second of burning fuel that shoots `length` metres, across a whole lot. */
  stream(x: number, y: number, z: number, heading: number, length: number, /** Less than 1 for fire that is gone sooner, because it turns. */ lasts = 1): void {
    this.stand(x, z);
    const s = this.sprites, fx = Math.sin(heading), fz = Math.cos(heading);
    s.add({ look: 'bits', cell: CELL.flash + Math.floor(Math.random() * 4), x: x + fx * 0.6, y, z: z + fz * 0.6, size: 1.4 + Math.random() * 0.4, life: 0.1, along: { x: fx, y: 0, z: fz }, wide: 0.35, color: 0xffa040, heat: 3.4, glows: true, hold: 0.4 });
    for (let d = Math.random() * 1.2; d < length - 0.4; d += 1.25) {
      const k = Math.min(1, 0.32 + d * 0.075), a = heading + r() * 0.05, dx = Math.sin(a), dz = Math.cos(a), film = Math.random() * 90, rise = 0.04 + Math.random() * 0.22, off = r() * 0.35 * k, v = Math.min(13, (length - d) * 3);
      s.add({ look: 'fire', cell: film, last: film + 2.2, x: x + fx * d + fz * off, y: y + (Math.random() - 0.35) * 0.5 * k, z: z + fz * d - fx * off, vx: dx * v, vy: 0.5 + v * rise * 0.3, vz: dz * v, size: 1.5 + 1.1 * k, end: 2 + 1.9 * k, along: { x: dx, y: rise, z: dz }, wide: 0.42 + Math.random() * 0.26, life: (0.24 + Math.random() * 0.2) * lasts, wait: Math.random() * 0.08 * lasts, drag: 1.5, heat: 1.3, hold: 0.4 });
    }
    for (let i = 0; i < 3 * lasts * lasts; i++) { const d = length * (0.25 + Math.random() * 0.75); s.add({ look: 'puff', cell: 6, last: 34, x: x + fx * d, y: y + 0.8, z: z + fz * d, vx: fx * 2 + 0.3, vy: 1.5 + Math.random() * 0.8, vz: fz * 2, size: 0.8, end: 2.6, life: 1.5, wait: 0.2, turn: Math.random() * 6, spin: r() * 0.5, drag: 1, color: 0x24211f, alpha: 0.12, hold: 0 }); }
    for (let i = 0; i < 4 * lasts * lasts; i++) { const d = length * Math.random(); this.ember(x + fx * d, y, z + fz * d); }
    if (Math.random() < 0.4 * lasts) { const d = 1.5 + Math.random() * (length - 1.5); if (d > 1.5) this.scorch(x + fx * d, z + fz * d); }
    const d = Math.min(length * 0.5, 7);
    this.fire.position.set(x + fx * d, 2 + this.base(x + fx * d, z + fz * d), z + fz * d);
    this.fire.intensity = Math.max(this.fire.intensity, 170 + Math.random() * 60);
  }

  /** A wide fan of fire, `widens` metres to each side for every metre it goes. */
  cone(x: number, y: number, z: number, heading: number, length: number, widens: number): void {
    this.stream(x, y, z, heading, length);
    const s = this.sprites;
    for (let d = 0.8 + Math.random(); d < length; d += 1.1 + d * 0.03) {
      const half = d * widens, n = Math.max(1, Math.ceil(half * 1.5)), big = 1 + d * 0.045;
      for (let i = 0; i < n; i++) {
        const side = ((i + Math.random()) / n) * 2 - 1, a = heading + Math.atan(side * widens), dx = Math.sin(a), dz = Math.cos(a), film = Math.random() * 90, rise = 0.05 + Math.random() * 0.2, v = Math.min(12, (length - d) * 3), out = d / Math.cos(a - heading);
        s.add({ look: 'fire', cell: film, last: film + 2.4, x: x + dx * out, y: y + (Math.random() - 0.4) * 0.5, z: z + dz * out, vx: dx * v, vy: 0.5 + v * rise * 0.3, vz: dz * v, size: 1.5 * big, end: 2.9 * big, along: { x: dx, y: rise, z: dz }, wide: 0.5 + Math.random() * 0.25, life: 0.24 + Math.random() * 0.18, wait: Math.random() * 0.08, drag: 1.5, heat: 1.15, hold: 0.4 });
      }
    }
  }

  /** A tongue of flame climbing from something that burns and moves at `vx`, `vz`, `tall` metres high. */
  tongue(x: number, y: number, z: number, tall: number, vx = 0, vz = 0): void {
    this.stand(x, z);
    const film = Math.random() * 90, lean = 0.12 + r() * 0.3;
    this.sprites.add({ look: 'fire', cell: film, last: film + 1.6, x, y: y + tall * 0.3, z, vx: vx + 0.1, vy: 0.7 + Math.random() * 0.5, vz, size: tall * 0.7, end: tall * (1 + Math.random() * 0.4), along: { x: lean, y: 1, z: r() * 0.3 }, wide: 0.6, life: 0.34 + Math.random() * 0.22, heat: 1.15, hold: 0.3 });
    if (Math.random() < 0.12) this.sprites.add({ look: 'puff', cell: 6, last: 34, x, y: y + tall, z, vx: 0.35, vy: 1.3, vz: r() * 0.2, size: 0.4, end: 1.5, life: 1.7, turn: Math.random() * 6, spin: r() * 0.5, color: 0x24211f, alpha: 0.18, hold: 0 });
    if (Math.random() < 0.25) this.ember(x, y, z);
  }

  /** The ground where fire ran, blackened. */
  scorch(x: number, z: number): void { this.marks.add(MARK.splat[Math.floor(Math.random() * 3)], x, 0, z, 0.45 + Math.random() * 0.45, Math.random() * 6, 0, 1); }

  /** One lick of a steady fire. Call often. */
  flame(x: number, y: number, z: number, size = 1): void {
    this.stand(x, z);
    this.sprites.add({ look: 'blast', cell: 2, last: 24, x: x + r() * 0.13 * size, y, z: z + r() * 0.13 * size, vx: 0.12 + r() * 0.15, vy: 0.9 + Math.random() * 0.7, vz: r() * 0.12, size: 0.55 * size, end: 0.8 * size, life: 0.5 + Math.random() * 0.35, turn: r() * 0.7, spin: r(), color: 0x14100c, alpha: 0.85, heat: 1.35, hold: 0.25 });
    if (Math.random() < 0.18) this.sprites.add({ look: 'puff', cell: 6, last: 34, x, y: y + 0.7, z, vx: 0.35 + r() * 0.2, vy: 1.1 + Math.random() * 0.5, vz: r() * 0.2, size: 0.5 * size, end: 1.9 * size, life: 2.4, turn: Math.random() * 6, spin: r() * 0.5, color: 0x24211f, alpha: 0.32, hold: 0 });
    if (Math.random() < 0.4) this.ember(x, y, z);
  }

  ember(x: number, y: number, z: number): void {
    this.stand(x, z);
    this.sprites.add({ look: 'bits', cell: CELL.glow, x: x + r() * 0.2, y, z: z + r() * 0.2, vx: 0.3 + r() * 0.7, vy: 1.4 + Math.random() * 1.6, vz: r() * 0.6, size: 0.035 + Math.random() * 0.03, life: 0.8 + Math.random() * 1.1, drag: 0.4, color: Math.random() < 0.5 ? 0xff7a20 : 0xffa848, heat: 7, glows: true });
  }

  /** A bottle of petrol breaking open: flame thrown out low on all sides, glass, and a flash. */
  splashFire(x: number, z: number, radius: number): void {
    this.stand(x, z);
    const s = this.sprites;
    s.add({ look: 'bits', cell: CELL.glow, x, y: 0.6, z, size: radius * 3.4, life: 0.22, color: 0xff8a34, heat: 1.1, glows: true, hold: 0 });
    for (let i = 0; i < 44; i++) {
      const a = Math.random() * 6.28, dx = Math.sin(a), dz = Math.cos(a), film = Math.random() * 90, life = 0.4 + Math.random() * 0.35, drag = 3.2, v = (radius * (0.35 + Math.random() * 0.75) * drag) / (1 - Math.exp(-drag * life)), rise = 0.25 + Math.random() * 0.9;
      s.add({ look: 'fire', cell: film, last: film + 2, x, y: 0.25, z, vx: dx * v, vy: rise * 2.4, vz: dz * v, size: 0.5, end: 1.3 + Math.random() * 0.9, along: { x: dx, y: rise, z: dz }, wide: 0.6, life, drag, heat: 1.3, hold: 0.4 });
    }
    for (let i = 0; i < 5; i++) s.add({ look: 'puff', cell: 4, last: 34, x: x + r() * radius * 0.5, y: 1, z: z + r() * radius * 0.5, vx: r() * 0.6 + 0.3, vy: 1.4 + Math.random(), vz: r() * 0.5, size: 0.9, end: 2.8, life: 1.8, wait: 0.2 + Math.random() * 0.3, turn: Math.random() * 6, spin: r() * 0.4, color: 0x24211f, alpha: 0.4, hold: 0.1 });
    for (let i = 0; i < 18; i++) { const a = Math.random() * 6.28, v = 1.5 + Math.random() * 4; this.scraps.add({ x, y: 0.3, z, vx: Math.sin(a) * v, vy: 1.5 + Math.random() * 3, vz: Math.cos(a) * v, life: 3 + Math.random() * 3, size: 0.03 + Math.random() * 0.04, bounce: 0.3 }, 0x4a3214); }
    for (let i = 0; i < 16; i++) this.ember(x + r() * radius, 0.4, z + r() * radius);
    for (let i = 0; i < 7; i++) { const a = i * 0.9 + Math.random(), d = i ? radius * (0.35 + Math.random() * 0.4) : 0; this.marks.add(MARK.splat[i % 3], x + Math.sin(a) * d, 0, z + Math.cos(a) * d, radius * 0.38, Math.random() * 6, 0, 1); }
    this.fire.position.set(x, 1.6 + this.base(x, z), z);
    this.fire.intensity = 260;
  }

  /** Cold bursting out: a white flash, freezing fog rolling along the ground, and splinters of ice. */
  frost(x: number, z: number, radius: number): void {
    this.stand(x, z);
    const s = this.sprites;
    s.add({ look: 'bits', cell: CELL.glow, x, y: 0.7, z, size: radius * 2.6, life: 0.2, color: 0x9fdcff, heat: 1.1, glows: true, hold: 0 });
    for (let i = 0; i < 26; i++) {
      const a = i * 0.25 + r() * 0.2, v = radius * (1.2 + Math.random() * 2);
      s.add({ look: 'puff', cell: 16, last: 40, x: x + Math.sin(a) * 0.3, y: 0.25 + Math.random() * 0.3, z: z + Math.cos(a) * 0.3, vx: Math.sin(a) * v, vy: 0.15 + Math.random() * 0.5, vz: Math.cos(a) * v, size: 0.8, end: 2.4 + Math.random(), life: 0.9 + Math.random() * 0.9, turn: Math.random() * 6, spin: r() * 0.4, drag: 3, color: 0xe4f4ff, alpha: 0.2, hold: 0.05 });
    }
    for (let i = 0; i < 40; i++) { const a = Math.random() * 6.28, v = 2 + Math.random() * 7; this.scraps.add({ x, y: 0.5, z, vx: Math.sin(a) * v, vy: 1.5 + Math.random() * 5, vz: Math.cos(a) * v, life: 1.5 + Math.random() * 2.5, size: 0.03 + Math.random() * 0.07, bounce: 0.35 }, i % 3 ? 0xbfe6ff : 0xffffff); }
    this.motes(x, 0.8, z, 30, 0xcdeaff);
  }

  /** A ball of freezing fog blown along, which grows as it goes. */
  gust(x: number, y: number, z: number, heading: number, speed: number, life: number): void {
    this.stand(x, z);
    this.sprites.add({ look: 'puff', cell: 16, last: 40, x, y, z, vx: Math.sin(heading) * speed, vy: -0.9, vz: Math.cos(heading) * speed, size: 0.5, end: 3.4, life: life * (0.7 + Math.random() * 0.5), turn: Math.random() * 6, spin: r() * 1.5, color: 0x7fb4cf, alpha: 0.3, heat: 0.3, glows: true, hold: 0.2 });
  }

  /** Cold air lying over ice. */
  chill(x: number, z: number): void {
    this.stand(x, z);
    this.sprites.add({ look: 'puff', cell: 6, last: 34, x, y: 0.2, z, vx: 0.2 + r() * 0.3, vy: 0.1, vz: r() * 0.3, size: 0.7, end: 1.8, life: 2.2, turn: Math.random() * 6, spin: r() * 0.2, color: 0xb8d8ea, alpha: 0.13, hold: 0.1 });
  }

  // ---- the rest

  /** A drop thrown up by boiling acid. */
  bubble(x: number, z: number): void {
    this.stand(x, z);
    this.drop(x, 0.06, z, r() * 0.3, 1 + Math.random(), r() * 0.3, Math.random() < 0.5 ? 0x4a5a18 : 0x2e3c0e);
  }

  /** Slime and drops in a cone around a heading. */
  splash(x: number, y: number, z: number, heading: number, cone: number, count: number, speed: number, color = BLOOD): void {
    this.stand(x, z);
    for (let i = 0; i < count; i++) { const a = heading + r() * cone, v = speed * (0.4 + Math.random()); this.drop(x, y, z, Math.sin(a) * v, 0.6 + Math.random() * 2.6, Math.cos(a) * v, color); }
  }

  /** One frame of a thick jet of filth that comes down `length` metres away. */
  filth(x: number, y: number, z: number, heading: number, length: number, dt: number): void {
    this.stand(x, z);
    for (let n = dt * 110; n > 0; n--) {
      if (Math.random() > n) break;
      const a = heading + r() * 0.13, dx = Math.sin(a), dz = Math.cos(a), life = 0.55, v = (length * (0.75 + Math.random() * 0.3)) / life, fall = 5, up = (fall * life) / 2 - y / life, k = Math.random() * 0.016;
      const tone = [0xa89c40, 0xc2b452, 0x86742e][Math.floor(Math.random() * 3)];
      this.sprites.add({ look: 'puff', cell: 16, last: 34, x: x + dx * v * k, y, z: z + dz * v * k, vx: dx * v, vy: up + fall * life * 0.25, vz: dz * v, size: 0.4, end: 1.5, along: { x: dx, y: 0, z: dz }, wide: 0.5, life, color: tone, alpha: 0.75, hold: 0.6 });
      this.scraps.add({ x, y, z, vx: dx * v, vy: up + 2, vz: dz * v, life: 0.9, size: 0.05 + Math.random() * 0.07, bounce: 0 }, tone);
    }
  }

  /** Water thrown up: a burst of drops and spray, 1 for a big body breaking the surface. */
  water(x: number, y: number, z: number, size: number): void {
    this.stand(x, z);
    for (let i = 0; i < 46 * size; i++) { const a = Math.random() * 6.28, d = Math.random() * 0.7 * size, v = 0.6 + Math.random() * 2.4 * size; this.scraps.add({ x: x + Math.sin(a) * d, y, z: z + Math.cos(a) * d, vx: Math.sin(a) * v, vy: (1.2 + Math.random() * 4.4) * size ** 0.5, vz: Math.cos(a) * v, life: 0.7 + Math.random() * 0.5, size: 0.018 + Math.random() * 0.03, bounce: 0 }, i % 3 ? 0xc4d6e2 : 0xffffff); }
    for (let i = 0; i < 9 * size + 1; i++) { const a = Math.random() * 6.28, v = Math.random() * 1.5 * size; this.sprites.add({ look: 'puff', cell: 16, last: 40, x: x + Math.sin(a) * 0.4 * size, y: y + 0.1, z: z + Math.cos(a) * 0.4 * size, vx: Math.sin(a) * v, vy: 0.5 + Math.random() * 1.6 * size, vz: Math.cos(a) * v, size: 0.4 * size, end: 1.3 * size, life: 0.4 + Math.random() * 0.4, turn: Math.random() * 6, spin: r() * 0.5, drag: 2.5, color: 0xb9cad4, alpha: 0.2 * Math.min(1, size + 0.3), hold: 0.05 }); }
  }

  /** Motes of light, for pickups and levels. */
  motes(x: number, y: number, z: number, count: number, color: number): void {
    this.stand(x, z);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * 6.28, d = 0.3 + Math.random() * 0.5;
      this.sprites.add({ look: 'bits', cell: CELL.glow, x: x + Math.sin(a) * d, y: y + r() * 0.5, z: z + Math.cos(a) * d, vx: Math.sin(a) * 0.4, vy: 0.8 + Math.random() * 1.6, vz: Math.cos(a) * 0.4, size: 0.05 + Math.random() * 0.05, life: 0.5 + Math.random() * 0.6, drag: 1, color, heat: 2.6, glows: true, hold: 0.2 });
    }
  }

  /** Where a bolt strikes: a blue flash, and sparks when `sparks` is above 0. */
  arc(x: number, y: number, z: number, size: number, sparks = 0): void {
    this.stand(x, z);
    this.sprites.add({ look: 'bits', cell: CELL.glow, x, y, z, size: size * 2.6, life: 0.07, color: 0x3f7dff, heat: 0.9, glows: true });
    this.sprites.add({ look: 'bits', cell: CELL.star + Math.floor(Math.random() * 2), x, y, z, size, life: 0.05, turn: Math.random() * 6, color: 0x9cc8ff, heat: 4, glows: true });
    for (let i = 0; i < sparks; i++) this.spark(x, y, z, r() * 7, 1 + Math.random() * 4, r() * 7, 0.35, i % 3 ? 0x86b8ff : 0xffe0a0);
  }

  /** Air pushed outward along the ground. */
  ring(x: number, z: number, radius: number, color: number): void {
    this.stand(x, z);
    this.sprites.add({ look: 'bits', cell: CELL.wave, along: { x: 0, y: 0, z: 1 }, wide: 1, x, y: 0.3, z, size: 0.5, end: radius * 2.4, life: 0.32, color, heat: 0.5, glows: true, hold: 0 });
    for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.28; this.sprites.add({ look: 'puff', cell: 4, last: 34, x: x + Math.sin(a) * 0.5, y: 0.25, z: z + Math.cos(a) * 0.5, vx: Math.sin(a) * radius * 2.6, vy: 0.2, vz: Math.cos(a) * radius * 2.6, size: 0.5, end: 1.3, life: 0.7, turn: Math.random() * 6, drag: 3.5, color: 0x77716a, alpha: 0.35, hold: 0 }); }
  }

  /** Grit thrown up by a heavy step or a falling body. */
  dust(x: number, z: number, size = 1): void {
    this.stand(x, z);
    for (let i = 0; i < 4; i++) { const a = Math.random() * 6.28; this.sprites.add({ look: 'puff', cell: 4, last: 34, x, y: 0.15, z, vx: Math.sin(a) * size, vy: 0.25, vz: Math.cos(a) * size, size: 0.35 * size, end: 1.1 * size, life: 0.6 + Math.random() * 0.4, turn: Math.random() * 6, drag: 3, color: 0x6a655c, alpha: 0.22, hold: 0 }); }
  }

  /** A heavy foot comes down: a low skirt of dust slides out from under the sole, and some grit hops. */
  tread(x: number, z: number, heavy = 1): void {
    this.stand(x, z);
    const from = Math.random() * 6.28;
    for (let i = 0; i < 6; i++) {
      const a = from + i * 1.05 + r() * 0.3, v = (1.1 + Math.random() * 0.6) * heavy;
      this.sprites.add({ look: 'puff', cell: 4, last: 34, x: x + Math.sin(a) * 0.14, y: 0.2, z: z + Math.cos(a) * 0.18, vx: Math.sin(a) * v, vy: 0.12 + Math.random() * 0.12, vz: Math.cos(a) * v, size: 0.3 * heavy, end: (0.85 + Math.random() * 0.35) * heavy, life: 0.65 + Math.random() * 0.4, turn: Math.random() * 6, drag: 4.5, color: 0xa89686, pale: 0.09, alpha: 0.42, hold: 0 });
    }
  }

  label(text: string, x: number, y: number, z: number, color: string): void {
    const mesh = textPlane(text, 0.42, color);
    mesh.position.set(x, y + this.base(x, z), z);
    (mesh.material as THREE.Material).depthTest = false;
    mesh.renderOrder = 10;
    this.scene.add(mesh);
    this.labels.push({ mesh, life: 1.1 });
  }

  private dropLabel(l: Label): void {
    const material = l.mesh.material as THREE.MeshBasicMaterial;
    this.scene.remove(l.mesh);
    material.dispose(); // The text texture is shared.
    l.mesh.geometry.dispose();
  }

  update(dt: number, camera: THREE.Camera): void {
    this.sprites.update(dt);
    this.scraps.update(dt);
    for (const o of Object.values(this.cases)) o.update(dt);
    this.marks.update(dt);
    this.flash.intensity *= Math.exp(-30 * dt);
    this.fire.intensity *= Math.exp(-4.5 * dt);
    this.labels = this.labels.filter((l) => {
      l.life -= dt;
      if (l.life <= 0) { this.dropLabel(l); return false; }
      l.mesh.position.y += dt * 1.1;
      l.mesh.quaternion.copy(camera.quaternion);
      (l.mesh.material as THREE.MeshBasicMaterial).opacity = Math.min(1, l.life * 2.5);
      return true;
    });
  }
}
