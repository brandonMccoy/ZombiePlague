import * as THREE from 'three';
import type { Person } from '../../assets/people';
import type { WeaponId } from '../../data/weapons';
import { clamp, lerp } from '../../sim/math';
import { armTo, chestOf, head, Legs, spine } from '../motion';
import type { FilmStage } from './stage';

export const smooth = (t: number): number => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };
/** 0 before `a`, 1 after `b`, eased between. */
export const over = (t: number, a: number, b: number): number => smooth((t - a) / (b - a));
export const easeIn = (t: number, a: number, b: number): number => clamp((t - a) / (b - a), 0, 1) ** 2;
export type P3 = readonly [number, number, number];
export const mix3 = (a: P3, b: P3, k: number): P3 => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];

/** The camera and whoever holds it. */
export class Rig {
  readonly camera = new THREE.PerspectiveCamera(34, 16 / 9, 0.08, 1600);
  /** Metres the hands shake, and how hard the ground does. */
  shake = 0;
  private readonly to = new THREE.Vector3();

  /** `hand` is how unsteady it is held, `roll` tips the horizon, in degrees. */
  look(from: P3, at: P3, fov: number, t: number, hand = 0.012, roll = 0): void {
    const c = this.camera, w = (a: number, b: number) => (Math.sin(t * a) + 0.6 * Math.sin(t * a * 2.3 + b) + 0.35 * Math.sin(t * a * 5.1 + b * 2)) / 1.95, j = this.shake;
    c.position.set(from[0] + w(1.1, 1) * hand, from[1] + w(1.4, 3) * hand, from[2] + w(0.9, 5) * hand);
    const far = Math.hypot(at[0] - from[0], at[1] - from[1], at[2] - from[2]), k = far * hand * 0.55 + far * j * 0.05;
    this.to.set(at[0] + (w(1.7, 2) * hand * far * 0.5) + Math.sin(t * 71) * k * j * 2, at[1] + w(1.3, 4) * hand * far * 0.4 + Math.sin(t * 93 + 1) * k * j * 2.4, at[2] + w(1.5, 6) * hand * far * 0.5 + Math.sin(t * 83 + 2) * k * j * 2);
    c.lookAt(this.to);
    c.rotateZ(THREE.MathUtils.degToRad(roll) + Math.sin(t * 61) * j * 0.012);
    if (c.fov !== fov) { c.fov = fov; }
    c.updateProjectionMatrix(); c.updateMatrixWorld();
  }
  aspect(a: number): void { this.camera.aspect = a; }
}

const q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), w = new THREE.Vector3();
export const euler = (x: number, y = 0, z = 0): THREE.Quaternion => q.setFromEuler(e.set(x, y, z, 'YXZ'));

export interface Hold { x: number; y: number; z: number; /** Way the elbow points. */ elbow?: P3; /** Turn of the hand: x, y, z. */ hand?: P3; curl?: number }
export interface Bearing {
  /** Height of the hips over the feet, as a share of standing. Kneeling and sitting take the legs' angles instead of steps. */
  crouch?: number; lean?: number; step?: number; going?: number; stride?: number; ground?: number; wide?: number; lift?: number; way?: number;
  legs?: { hips: number; tilt?: number; back?: number; thighL: P3; calfL: number; footL?: number; thighR: P3; calfR: number; footR?: number };
  spine?: P3; head?: P3; handL?: Hold; handR?: Hold;
}

/** Someone who acts by hand-made poses. Places for the hands are in the space of the body: x to its left, y up, z ahead. */
export class Actor {
  private readonly legs = new Legs();
  constructor(readonly person: Person) {}
  get root(): THREE.Group { return this.person.root; }

  pose(b: Bearing): void {
    const p = this.person;
    if (b.legs) {
      const { legs: l } = b;
      p.bones.hips.position.set(p.at.hips.x, l.hips, p.at.hips.z + (l.back ?? 0));
      p.turn('hips', euler(l.tilt ?? 0));
      for (const S of ['L', 'R'] as const) { p.turn(`thigh${S}`, euler(...l[`thigh${S}`])); p.turn(`calf${S}`, euler(l[`calf${S}`])); p.turn(`foot${S}`, euler(l[`foot${S}`] ?? 0)); }
    } else this.legs.pose(p, { way: b.way ?? 0, face: 0, step: b.step ?? 0, going: b.going ?? 0, stride: b.stride ?? 1.2, ground: b.ground ?? 0.6, lift: b.lift ?? 0.12, crouch: b.crouch ?? 0.03, lean: b.lean ?? 0.05, wide: b.wide ?? 1.1, lame: 0, lameSide: 'L', sway: 0.6, bow: 0 });
    spine(p, ...(b.spine ?? [0.05, 0, 0])); head(p, ...(b.head ?? [0, 0, 0]));
    chestOf(p);
    for (const [S, m] of [['L', 1], ['R', -1]] as const) {
      const h = b[`hand${S}`] ?? { x: m * 0.27, y: p.at.hips.y - 0.08, z: 0.12, elbow: [m * 0.5, 0, -1], hand: [-0.3, 0, 0], curl: 0.6 };
      armTo(p, S, v.set(h.x, h.y, h.z), w.set(...(h.elbow ?? [m, -0.6, -0.4])).clone(), euler(...(h.hand ?? [-1.4, 0, 0])).clone(), h.curl ?? 0.8);
    }
    p.root.updateMatrixWorld(true);
  }
}

/** The player, moved the way the game moves them, with whatever they were holding. */
export class Hero {
  x = 0; y = 0; z = 0; heading = 0; vx = 0; vz = 0;
  /** Adds to the lean of the chest: forward, round, sideways. */
  bow: P3 = [0, 0, 0];
  /** Turns the head on top of that. `null` leaves the eyes on the sights. */
  eyes: P3 | null = null;
  /** How low the gun is held, 0 at the shoulder and 1 down in front of the thighs. */
  low = 0;
  kick = 0;
  readonly weapon: WeaponId;
  readonly actor: Actor | null;
  constructor(private readonly on: FilmStage) {
    this.weapon = on.weapon === 'minigun' || on.weapon === 'flamethrower' || on.weapon === 'chainsaw' ? 'rifle' : on.weapon;
    this.actor = on.player.person ? new Actor(on.player.person) : null;
  }
  get root(): THREE.Group { return this.on.player.root; }
  gun(shown: boolean): void { this.on.player.hand.visible = shown; for (const [id, w] of Object.entries(this.on.weapons)) w.root.visible = shown && id === this.weapon; }

  act(dt: number, time: number): void {
    const { player: m, hero, weapons } = this.on, long = this.weapon !== 'pistol', { low } = this;
    m.root.visible = true; m.root.position.set(this.x, this.y, this.z); m.root.rotation.set(0, this.heading, 0);
    this.x += this.vx * dt; this.z += this.vz * dt;
    this.kick = Math.max(0, this.kick - dt * 9);
    this.gun(true);
    const { carry } = weapons[this.weapon];
    m.hand.position.set((long ? -0.1 : -0.03) + (carry?.x ?? 0) - low * 0.02, lerp(1.28 + (long ? 0.05 : 0.02) + (carry?.y ?? 0) + this.kick * 0.012, 0.98, low), (long ? weapons[this.weapon].hold : lerp(weapons[this.weapon].hold, 0.5, low)) - this.kick * (long ? 0.05 : 0.075) + low * 0.02);
    m.hand.rotation.set(-this.kick * (long ? 0.05 : 0.16) + low * 0.75, low * 0.35, 0);
    if (!hero) return;
    hero.jolt.now.set(...this.bow);
    hero.pose(dt, { x: this.x, z: this.z, heading: this.heading, vx: this.vx, vz: this.vz, top: 5.2, weapon: this.weapon, reload: 0, kick: this.kick, slid: 0, time, aim: 0, swing: 0 }, m.hand);
    if (this.eyes) head(hero.person, ...this.eyes);
    m.root.updateMatrixWorld(true);
  }

  /** Where rounds leave the gun. */
  muzzle(): THREE.Vector3 { const { player: m, weapons } = this.on; m.hand.updateWorldMatrix(true, false); return new THREE.Vector3(0, 0.03, weapons[this.weapon].muzzle).applyMatrix4(m.hand.matrixWorld); }
}
