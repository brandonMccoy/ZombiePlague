import * as THREE from 'three';
import type { Ghoul, GhoulBone } from '../assets/ghoul';
import type { ZombieDef } from '../data/zombies';
import { clamp, lerp, smoothstep } from '../sim/math';
import type { Zombie } from '../sim/world';
import { armTo, chestOf, head, Jolt, Legs, spine } from './motion';
import type { BeastBody } from './hound';
import { wrap } from './limb';
import { Grip, seizePerson } from './seizure';

/** Height of its middle, where bullets meet it. */
export const GHOUL_HEIGHT = 1.15;

const TAU = Math.PI * 2, SIDES = ['L', 'R'] as const;
const euler = new THREE.Euler(), q = new THREE.Quaternion(), at = new THREE.Vector3(), way = new THREE.Vector3(), legs = new Legs();
const turn = (x: number, y = 0, z = 0) => q.setFromEuler(euler.set(x, y, z, 'YXZ'));

/**
 * Everything about a stance that eases into the next one. `x`, `y` and `z` are where a wrist goes, measured from between the feet, and
 * `hand` how far the hand is tipped up from hanging. `knuckles` is how much it walks on its fists.
 */
const STAND = { crouch: 0.05, pitch: 0.42, chin: 0.1, jaw: 0, x: 0.56, y: 0.72, z: 0.3, hand: -0.25, curl: 0.5, elbow: 0.5, wide: 1.15, knuckles: 0 };
type Stance = typeof STAND;
const stance = (s: Partial<Stance>): Stance => ({ ...STAND, ...s });
const IDLE = stance({});
/** Down on its fists like an ape. */
const PROWL = stance({ crouch: 0.1, pitch: 0.84, chin: -0.28, jaw: 0.16, x: 0.5, y: 0.25, z: 0.68, hand: -0.15, curl: 1.15, elbow: 0.75, wide: 1.35, knuckles: 1 });
/** Up on its hind legs to its full height, arms thrown wide, screaming. */
const REAR = stance({ crouch: -0.005, pitch: -0.26, chin: -0.34, jaw: 0.52, x: 1.02, y: 2.28, z: -0.02, hand: -2.5, curl: -0.25, elbow: -0.35, wide: 1.6 });
/** Both fists in the ground, its whole back behind them. */
const SLAM = stance({ crouch: 0.24, pitch: 1.22, chin: 0.3, jaw: 0.3, x: 0.27, y: 0.13, z: 1.1, hand: -0.7, curl: 0.9, elbow: 0.8, wide: 1.6 });

/** Moves the ghoul: it lopes on its knuckles, rears up to scream, and comes down with both arms. */
export class GhoulBody implements BeastBody {
  readonly tall = 2.5;
  private readonly now: Stance = { ...IDLE };
  private readonly side: number;
  private step: number;
  private pace = 0;
  private bend = 0;
  private facing: number | null = null;
  private readonly jolt = new Jolt();
  private readonly grip = new Grip();
  /** The pose it died in. */
  private last: Map<GhoulBone, THREE.Quaternion> | null = null;
  private readonly hips = new THREE.Vector3();
  private readonly scale: number;
  /** 1 for a body whose arms are too short to reach the ground without bending deeper. */
  private readonly short: number;

  constructor(readonly ghoul: Ghoul, id: number) {
    this.step = (id * 0.618034) % 1;
    this.side = id % 2 ? 1 : -1;
    const { at: a } = ghoul;
    this.short = clamp((0.85 - a.armL.distanceTo(a.foreL) - a.foreL.distanceTo(a.handL)) / 0.23, 0, 1);
    this.scale = 0.97 + ((id * 0.37) % 1) * 0.1;
    ghoul.root.scale.setScalar(this.scale);
    ghoul.root.rotation.order = 'YXZ';
  }

  get carried(): number { return this.pace * 0.5; }

  get chains(): THREE.Object3D[][] {
    const { bones: b } = this.ghoul, back = [b.chest, b.spine, b.hips], arm = (S: 'L' | 'R') => [b[`claw${S}`], b[`hand${S}`], b[`fore${S}`], b[`arm${S}`]], leg = (S: 'L' | 'R') => [b[`thigh${S}`], b[`calf${S}`], b[`foot${S}`]];
    return [[b.jaw, b.head, b.neck, ...back, ...leg('L')], [...arm('L'), ...back, ...leg('R')], [...arm('R'), ...back, ...leg('L')], [...arm('L'), b.chest, ...arm('R').reverse()]];
  }

  struck(heading: number, force: number): void {
    const from = heading - this.ghoul.root.rotation.y;
    this.jolt.hit(Math.cos(from) * force * 4, Math.sin(from) * 3 * force, -Math.sin(from) * force * 4);
  }

  pose(dt: number, z: Zombie, def: ZombieDef, moved: number, time: number): void {
    const { ghoul, now } = this, { person: p } = ghoul, t = time + z.id * 1.7, k = this.scale;
    this.pace += ((dt > 0 ? moved / dt : 0) - this.pace) * (1 - Math.exp(-9 * dt));
    const wound = z.state === 'windup' ? 1 - clamp(z.timer / def.windup, 0, 1) : 0, back = z.state === 'recover' ? 1 - clamp(z.timer / def.recover, 0, 1) : 0;
    // It stays down over what it struck for a moment before it gets up.
    const [want, rate] = z.state === 'windup' ? (wound < 0.72 ? [REAR, 12] as const : [SLAM, 32] as const) : z.state === 'recover' && back < 0.5 ? [SLAM, 26] as const : z.state === 'idle' ? [IDLE, 3] as const : [PROWL, 6] as const;
    const ease = 1 - Math.exp(-rate * dt);
    for (const key of Object.keys(now) as (keyof Stance)[]) now[key] += (want[key] - now[key]) * ease;

    const stride = 1.62 * k, going = smoothstep(0.08, 0.9, this.pace);
    const low = smoothstep(0.85, 1.2, now.pitch) * this.short, pitch = now.pitch + low * 0.22, crouch = now.crouch + low * 0.2;
    this.step = (this.step + moved / stride) % 1;
    const wave = this.step * TAU, spin = this.facing === null || dt <= 0 ? 0 : wrap(ghoul.root.rotation.y - this.facing) / dt;
    this.facing = ghoul.root.rotation.y;
    this.bend += (clamp(spin * 0.2, -0.4, 0.4) - this.bend) * (1 - Math.exp(-6 * dt));
    this.jolt.update(dt, 110, 12);
    const j = this.jolt.now, breath = Math.sin(t * 1.9), roar = z.state === 'windup' ? smoothstep(0.2, 0.45, wound) * (1 - smoothstep(0.76, 0.9, wound)) : 0, shiver = Math.sin(time * 47 + z.id) * roar;
    // Weight goes over from fist to fist.
    const roll = Math.sin(wave) * 0.13 * going + Math.sin(t * 0.7) * 0.06 * (1 - going), twist = Math.cos(wave) * 0.16 * going * now.knuckles;

    legs.pose(p, { way: 0, face: 0, step: this.step, going, stride, ground: 0.6, lift: 0.17, crouch: crouch + 0.012 * breath, lean: pitch * 0.85, wide: now.wide, lame: 0, lameSide: 'L', sway: 1.7, bow: 0.3 });
    const over = pitch * 0.7 + j.x;
    spine(p, over + breath * 0.02 - Math.cos(wave * 2) * 0.05 * going, twist + this.bend * 0.5 + j.y + shiver * 0.03, roll * 0.7 + j.z + shiver * 0.02);
    // The face stays on its prey, however low the back is.
    const twitch = Math.max(0, Math.sin(t * 0.9) * Math.sin(t * 2.7) - 0.7) * 2.6, sniff = z.state === 'idle' ? Math.sin(t * 0.55) : 0;
    head(p, now.chin - pitch * 0.93 - j.x * 0.6 + twitch * 0.25, -twist * 0.8 + this.bend * 0.5 + sniff * 0.5 + shiver * 0.05, -roll * 0.6 + this.side * 0.08 + twitch * 0.5);
    ghoul.turn('jaw', turn(now.jaw + 0.05 * breath + shiver * 0.06 + twitch * 0.2));

    chestOf(p);
    for (const [i, S] of SIDES.entries()) {
      const out = S === 'L' ? 1 : -1, n = (this.step + i * 0.5 + 0.5) % 1, down = 0.62;
      // Each fist goes with the other side's foot: planted while the body passes over it, then swung ahead.
      const s = (n - down) / (1 - down), along = n < down ? 0.5 - n / down : -0.5 + smoothstep(0, 1, s), lift = n < down ? 0 : Math.sin(s * Math.PI);
      const walk = going * now.knuckles, sway = (1 - going) * Math.sin(t * 0.8 + i * 2) * 0.035;
      at.set(out * now.x + sway - Math.sin(wave) * 0.05 * going, now.y + lift * 0.2 * walk + shiver * 0.02 * out, now.z + along * stride / k * 0.6 * walk);
      way.set(out * now.elbow, 0.05, -0.75);
      if (now.elbow < 0) way.set(out * 0.4, -1, -0.5);
      const drop = now.hand + (n < down ? 0 : lift * 0.55) * walk;
      armTo(p, S, at, way, turn(drop, 0, out * 0.12 * (1 - now.knuckles)).clone(), now.curl + Math.sin(t * 1.7 + i) * 0.12 - lift * 0.5 * walk);
      ghoul.turn(`claw${S}`, turn(0, 0, -out * (now.curl * 0.9 + 0.15 * Math.sin(t * 2.1 + i * 2))));
    }
    seizePerson(p, this.grip.update(dt, !!z.ailing.active.electric), time, z.id);
  }

  /** Knocked over, flat on its back by a share `flat`. */
  tip(flat: number): void {
    const { root, bones: b } = this.ghoul, along = Math.sin(flat * Math.PI / 2) * 0.9 * this.scale;
    root.rotation.x = -flat * 1.45;
    root.position.x += Math.sin(root.rotation.y) * along; root.position.z += Math.cos(root.rotation.y) * along;
    root.position.y += flat * 0.2;
    b.thighL.rotateX(-0.5 * flat); b.thighR.rotateX(-0.2 * flat); b.calfL.rotateX(0.7 * flat);
  }

  /**
   * It does not drop at once: it goes down on its knees, holds itself up on its fists for one more scream, and then its arms slide out
   * from under it. `age` is seconds since, `ground` the height of the floor.
   */
  fall(age: number, ground: number): void {
    const { ghoul, side } = this, { root, bones, person: p } = ghoul;
    if (!this.last) {
      this.last = new Map((Object.keys(bones) as GhoulBone[]).map((b) => [b, bones[b].quaternion.clone()]));
      this.hips.copy(bones.hips.position);
    }
    root.rotation.x = root.rotation.z = 0; root.position.y = ground;
    if (age > 3.4) return;
    const kneel = smoothstep(0, 0.42, age), over = smoothstep(0.35, 0.72, age), lie = smoothstep(1.25, 1.72, age), rest = Math.exp(-Math.max(0, age - 1.7) * 2.2);
    const scream = smoothstep(0.55, 0.8, age) * (1 - smoothstep(1.2, 1.45, age)), shake = Math.sin(age * 43) * scream, twitch = Math.sin(age * 31) * rest * lie;
    const thud = Math.sin(clamp((age - 1.72) * 6, 0, 1) * Math.PI) * 0.03;
    const hipsAt = lerp(lerp(1.0, 0.53, kneel), 0.2, lie) + thud, tilt = lerp(lerp(0.1, 0.75, over), 1.5, lie);
    p.bones.hips.position.set(0, hipsAt, lerp(0, -0.16, kneel) + lie * 0.12);
    const hipTilt = tilt * lerp(0.55, 0.98, lie);
    ghoul.turn('hips', turn(hipTilt, side * lie * 0.12, side * lie * 0.1));
    spine(p, tilt - hipTilt + shake * 0.03, shake * 0.03, side * 0.08 * lie);
    head(p, lerp(-0.9 * over + 0.5 * (1 - over), -0.5, lie) - scream * 0.25, side * lie * 0.95 + shake * 0.06, side * lie * 0.3);
    ghoul.turn('jaw', turn(0.1 + scream * 0.5 + lie * 0.18));
    for (const S of SIDES) {
      const out = S === 'L' ? 1 : -1, odd = out === side ? 1 : 0;
      // Knees on the floor and shins behind them. Lying down they stretch out.
      const thigh = lerp(lerp(0, -0.12, kneel), 1.45, lie) - hipTilt, calf = lerp(1.62 * kneel, 0.06 + odd * 0.4, lie);
      ghoul.turn(`thigh${S}`, turn(thigh, out * 0.1, out * (0.2 + lie * (0.05 + odd * 0.3))));
      ghoul.turn(`calf${S}`, turn(calf));
      ghoul.turn(`foot${S}`, turn(lerp(kneel * 0.6, 1.1, lie), 0, 0));
    }
    chestOf(p);
    for (const S of SIDES) {
      const out = S === 'L' ? 1 : -1, odd = out === side ? 1 : 0;
      at.set(out * lerp(0.62, odd ? 0.5 : 0.82, lie), lerp(lerp(0.9, 0.24, over), 0.07, lie), lerp(lerp(0.3, 0.86, over), odd ? 1.65 : 0.55, lie) + twitch * 0.012);
      way.set(out * 1, 0.35 * (1 - lie), -0.4);
      armTo(p, S, at, way, turn(lerp(-0.3, -1.5, lie)).clone(), lerp(0.8, 0.45, lie) + twitch * 0.25);
      ghoul.turn(`claw${S}`, turn(0, 0, -out * (0.5 + twitch * 0.3)));
    }
    // Out of whatever it was doing.
    const into = smoothstep(0, 0.3, age);
    if (into < 1) { for (const [b, was] of this.last) bones[b].quaternion.copy(q.copy(was).slerp(bones[b].quaternion, into)); bones.hips.position.lerpVectors(this.hips, bones.hips.position, into); }
  }

  pierce(heading: number, rng: () => number): void {
    const from = heading - this.ghoul.root.rotation.y, x = -Math.sin(from), z = -Math.cos(from), r = () => rng() - 0.5;
    if (Math.abs(z) > 0.6) this.ghoul.wound(r() * 0.4, 1.25 + rng() * 0.4, z > 0 ? 0.17 : -0.24, 0.05);
    else this.ghoul.wound(Math.sign(x) * 0.28, 1.2 + rng() * 0.4, r() * 0.2, 0.05);
  }
}
