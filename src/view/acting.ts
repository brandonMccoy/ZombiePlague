import * as THREE from 'three';
import { clip, hasMove, hasMoves, legOf, movesOf, Pose } from '../assets/moves';
import { JOINTS, type Joint, type Person } from '../assets/people';
import { DODGE } from '../data/player';
import type { WeaponId } from '../data/weapons';
import type { ZombieDef, ZombieId } from '../data/zombies';
import { angleDelta, clamp, lerp } from '../sim/math';
import type { Zombie } from '../sim/world';
import type { Handling } from './pistol';
import { ACROSS, ASIDE, HOLDS, lettingGo, type Hold, REST, TWIST } from './holds';
import { armAt, armTo, chestFrame, chestOf, chestTo, head, Jolt, Legs, onChest, spine, type Stance } from './motion';
import { Grip, seizePerson } from './seizure';
import { type Gait, gaitOf, LANDS, stalk, STRIDE } from './stalk';

const legs = new Legs(), q = new THREE.Quaternion(), look = new THREE.Quaternion(), at = new THREE.Vector3(), euler = new THREE.Euler();
const turn = (out: THREE.Quaternion, x: number, y: number, z: number) => out.setFromEuler(euler.set(x, y, z, 'YXZ'));
const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
/** The nearest way to face for hips that walk toward `way`, forward or backward. */
const fold = (way: number) => (Math.abs(way) > Math.PI / 2 + 0.1 ? angleDelta(Math.PI, way) : way);

const main = new Pose(), other = new Pose(), was = new THREE.Quaternion(), spot = new THREE.Vector3();
const toss = new THREE.Vector3(), elbowOut = new THREE.Vector3(), spun = new THREE.Quaternion();

// ---- the player

const HERO = 'hero1', LEGS = ['hips', 'thighL', 'calfL', 'footL', 'thighR', 'calfR', 'footR'] as const, still = LEGS.map(() => new THREE.Quaternion());

/** Where each hand's wrist goes, measured from the grip, and how that hand is turned. */
const GRIP = { wrist: new THREE.Vector3(-0.018, -0.055, -0.09), turn: new THREE.Quaternion().setFromEuler(new THREE.Euler(-1.45, 0, 0)) };
/** The left hand from the place its palm touches, the way its fingers point and the way its palm faces. */
function holdAt(x: number, y: number, z: number, fingers: THREE.Vector3, palm: THREE.Vector3, curl: number): { wrist: THREE.Vector3; turn: THREE.Quaternion; curl: number } {
  fingers.normalize(); palm.addScaledVector(fingers, -palm.dot(fingers)).normalize();
  const wrist = new THREE.Vector3(x, y, z).addScaledVector(fingers, -0.085).addScaledVector(palm, -0.022);
  // At rest the left hand hangs down with its palm toward the leg.
  const thumb = palm.clone().cross(fingers), turn = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(palm.clone().negate(), fingers.clone().negate(), thumb));
  return { wrist, turn, curl };
}
const FORE: Record<WeaponId, ReturnType<typeof holdAt>> = {
  pistol: { wrist: new THREE.Vector3(0.055, -0.085, -0.085), turn: new THREE.Quaternion().setFromEuler(new THREE.Euler(-1.4, 0.35, -0.5, 'YXZ')), curl: 1.2 },
  // Around the front of the magazine, and under the pump or the handguard.
  smg: holdAt(0.025, -0.07, 0.2, new THREE.Vector3(-0.2, 0.1, 1), new THREE.Vector3(-1, 0.1, 0), 1.35),
  shotgun: holdAt(0.012, -0.027, 0.32, new THREE.Vector3(-0.75, 0.05, 0.65), new THREE.Vector3(-0.35, 1, 0), 1.25),
  // Round the upright handle under the shroud.
  flamethrower: holdAt(0.02, -0.035, 0.53, new THREE.Vector3(-0.2, 0.1, 1), new THREE.Vector3(-1, 0.1, 0), 1.45),
  // On the tube over the engine.
  chainsaw: holdAt(0.0, 0.222, 0.226, new THREE.Vector3(-0.3, -0.2, 0.9), new THREE.Vector3(0, -1, 0), 1.5),
  // On the carry handle over the housing.
  minigun: holdAt(0.0, 0.236, 0.235, new THREE.Vector3(-0.85, -0.25, 0.45), new THREE.Vector3(0, -1, 0), 1.5),
  rifle: holdAt(0.012, -0.025, 0.33, new THREE.Vector3(-0.75, 0.05, 0.65), new THREE.Vector3(-0.35, 1, 0), 1.25),
};
/** With the pistol both arms are nearly straight and the elbows hang down. */
const HANGS: Record<'L' | 'R', THREE.Vector3> = { L: new THREE.Vector3(0.45, -1, 0), R: new THREE.Vector3(-0.45, -1, 0) };
/** With a stock at the shoulder they hang as well, the right one a little further out. */
const SHOULDERED: typeof HANGS = { L: new THREE.Vector3(0.4, -1, 0), R: new THREE.Vector3(-0.75, -1, -0.1) };
/** Where the elbow goes when the hand is at the holster. */
const HIP = new THREE.Vector3(-0.25, -0.6, -1);
/** And with the left hand at the belt. */
const BELT = new THREE.Vector3(0.5, -0.4, -1);
/** Radians the head leans over to a stock. */
const CHEEK = -0.2;
/** The trigger finger straight along the frame. */
const SAFES: Partial<Record<WeaponId, readonly number[]>> = { pistol: [0.2, -0.38, 0.2, 0.05] };
const moving: Hold = { wrist: new THREE.Vector3(), turn: new THREE.Quaternion(), fingers: [] };
const RIGHT = new THREE.Vector3(-0.8, -1, -0.35), LEFT = new THREE.Vector3(0.75, -1, 0), POUCH = new THREE.Vector3(0.17, 1.02, 0.16);

/** The throwing arm drawn back behind the head, and at full stretch. The other arm points the way. */
function rightAt(x: number, y: number, z: number, fingers: THREE.Vector3, palm: THREE.Vector3): { wrist: THREE.Vector3; turn: THREE.Quaternion } {
  fingers.normalize(); palm.addScaledVector(fingers, -palm.dot(fingers)).normalize();
  const back = fingers.clone().negate();
  return { wrist: new THREE.Vector3(x, y, z), turn: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(palm, back, palm.clone().cross(back))) };
}
const DRAWN = rightAt(-0.36, 1.6, -0.16, new THREE.Vector3(-0.1, 1, -0.25), new THREE.Vector3(0.15, 0.1, 1)), FLUNG = rightAt(-0.08, 1.42, 0.56, new THREE.Vector3(0.1, -0.25, 1), new THREE.Vector3(0.2, -1, -0.2));
const POINT = holdAt(0.16, 1.4, 0.62, new THREE.Vector3(-0.1, 0.05, 1), new THREE.Vector3(0, -1, 0), 0.35), BEHIND = new THREE.Vector3(-1, -0.5, -0.5);

export interface PlayerActs { x: number; z: number; heading: number; vx: number; vz: number; top: number; weapon: WeaponId; /** 0 to 1 and back while a magazine is changed. */ reload: number; kick: number; /** Set for guns that are raised and loaded in their own way. */ drill?: Handling; /** Metres the gun's action is back. The left hand works the pump of the shotgun. */ slid: number; time: number; /** Share of the way from holding a gun to being ready to throw, and how far the arm has swung, 0 to 1. */ aim: number; swing: number }

// ---- the dodge roll

const ROLL = 'roll1', upright = JOINTS.map(() => new THREE.Quaternion()), held = new THREE.Matrix4(), palm = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1);
/** Seconds to go down into the roll, and to come up out of it once it has ended. */
const DOWN = 0.09, RISE = 0.24;
/** Share of the recording that is over when the player can act again. The rest is getting up. */
const ROLLED = 0.78;
/** Metres of body around the thicker joints. */
const THICK: Partial<Record<Joint, number>> = { hips: 0.13, spine: 0.13, chest: 0.14, neck: 0.1, head: 0.1, armL: 0.08, armR: 0.08, thighL: 0.1, thighR: 0.1 };
const smooth = (t: number) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };
export const ROLL_SECONDS = DODGE.seconds + RISE;
/** `age` seconds after it began: how much of the body rolls, and how far it has turned from the aim toward where it goes. */
export const rollShare = (age: number): { body: number; turn: number } => ({
  body: smooth(age / DOWN) * (1 - smooth((age - DODGE.seconds) / RISE)), turn: smooth(age / 0.13) * (1 - smooth((age - DODGE.seconds + 0.06) / (RISE * 0.8))),
});

/** Runs, strafes and shoots. Holds the gun wherever `gun` is, in the space of the root. */
export class PlayerBody {
  private readonly pace = new THREE.Vector2();
  private step = 0;
  private lastHeading = 0;
  private bend = 0;
  private round = 0;
  private face = 0;
  private weapon: WeaponId = 'pistol';
  readonly jolt = new Jolt();
  readonly grip = new Grip();
  constructor(readonly person: Person) {}

  /** Swaps the legs for those of someone running. Backward is the same run played in reverse, sideways it is turned under the chest. */
  private run(dt: number, speed: number, way: number, top: number): void {
    const p = this.person, { travel, seconds } = clip(HERO), size = legOf(p) * p.root.scale.y, back = Math.abs(way) > Math.PI / 2 + 0.1, going = clamp((speed - 0.2) / 1.4, 0, 1);
    const warp = lerp(0.55, clamp(Math.sqrt((top * seconds) / (travel * size)), 1, 1.35), clamp(speed / top, 0, 1)) * (back ? 0.85 : 1);
    this.round += ((back ? -1 : 1) * speed * dt) / (travel * size * warp);
    this.face += (fold(way) - this.face) * ease(12, dt);
    if (going <= 0) return;
    main.sample(HERO, this.round);
    main.widen(HERO, warp);
    // The hips turn part of the way and the legs the rest.
    main.add('hips', turn(q, 0, this.face * 0.6, 0));
    for (const S of ['L', 'R'] as const) main.add(`thigh${S}`, turn(q, 0, this.face * 0.4, 0));
    LEGS.forEach((j, i) => still[i].copy(p.bones[j].quaternion));
    at.copy(p.bones.hips.position);
    main.apply(p);
    LEGS.forEach((j, i) => p.bones[j].quaternion.slerp(still[i], 1 - going));
    p.bones.hips.position.lerp(at, 1 - going);
    legs.turn.copy(p.bones.hips.quaternion);
  }

  /** Call after `pose`. The gun goes wherever the right hand takes it. Without the recording the body tumbles over in one piece. */
  roll(age: number, gun: THREE.Object3D): void {
    const p = this.person, { body } = rollShare(age), done = age < DODGE.seconds ? (age / DODGE.seconds) * ROLLED : ROLLED + ((age - DODGE.seconds) / RISE) * (1 - ROLLED);
    if (!hasMove(ROLL)) { tumble(p.root, age); return; }
    const inRoot = (out: THREE.Matrix4) => { p.bones.hips.updateWorldMatrix(true, true); return out.copy(p.root.matrixWorld).invert().multiply(p.bones.handR.matrixWorld); };
    gun.updateMatrix();
    // A long gun stays in both hands and close to the chest all the way round.
    const long = p.fingers && this.weapon !== 'pistol' ? HOLDS[this.weapon] : undefined;
    if (long) { chestOf(p); held.copy(chestFrame(palm).invert()).multiply(gun.matrix); } else held.copy(inRoot(palm).invert()).multiply(gun.matrix);
    JOINTS.forEach((j, i) => upright[i].copy(p.bones[j].quaternion));
    at.copy(p.bones.hips.position);
    main.sample(ROLL, done, false).apply(p);
    JOINTS.forEach((j, i) => { const b = p.bones[j].quaternion; if (j.startsWith('grip')) b.copy(upright[i]); else b.slerp(upright[i], 1 - body); });
    p.bones.hips.position.lerp(at, 1 - body);
    // The hero is built broader than the man recorded, so the back is kept out of the street.
    p.root.updateMatrixWorld(true);
    let sunk = 0;
    for (const j of JOINTS) sunk = Math.max(sunk, (THICK[j] ?? 0.06) - (at.setFromMatrixPosition(p.bones[j].matrixWorld).y - p.root.position.y));
    p.bones.hips.position.y += sunk * body;
    if (long) {
      chestOf(p);
      held.decompose(at, look, toss);
      palm.compose(at.lerp(ACROSS.at, body), look.slerp(ACROSS.turn, body), one).premultiply(chestFrame(held)).decompose(gun.position, gun.quaternion, one);
      gun.updateMatrix();
      held.decompose(toss, spun, one);
      armTo(p, 'R', at.copy(long.R.wrist).applyMatrix4(gun.matrix), elbowOut.copy(RIGHT).applyQuaternion(spun), look.copy(gun.quaternion).multiply(long.R.turn), 0);
      armTo(p, 'L', at.copy(long.L.wrist).applyMatrix4(gun.matrix), elbowOut.copy(LEFT).applyQuaternion(spun), look.copy(gun.quaternion).multiply(long.L.turn), 0, 0.4);
      p.fingers!.close('R', long.R.fingers, 1); p.fingers!.close('L', long.L.fingers, 1);
      return;
    }
    inRoot(palm).multiply(held).decompose(gun.position, gun.quaternion, one);
  }

  /** Electrocuted. Call last. The right hand cannot let go of the gun, so the gun shakes along. */
  seize(dt: number, on: boolean, time: number, gun: THREE.Object3D): void {
    const p = this.person, k = this.grip.update(dt, on);
    if (!k) return;
    const inRoot = (out: THREE.Matrix4) => { p.bones.hips.updateWorldMatrix(true, true); return out.copy(p.root.matrixWorld).invert().multiply(p.bones.handR.matrixWorld); };
    gun.updateMatrix();
    held.copy(inRoot(palm).invert()).multiply(gun.matrix);
    seizePerson(p, k, time, 0.5, true);
    inRoot(palm).multiply(held).decompose(gun.position, gun.quaternion, one);
  }

  /** Where the left wrist is and how the hand is turned, in the space of the root. */
  wristL(out: THREE.Matrix4): THREE.Matrix4 { return this.person.facing('handL', out); }

  /** Both hands on a gun with a drill, or wherever they are while it is drawn or loaded. */
  private drilled(drill: Handling, gun: THREE.Object3D, id: WeaponId, slid: number): void {
    const p = this.person, hangs = id === 'pistol' ? HANGS : SHOULDERED, safe = SAFES[id];
    for (const S of ['R', 'L'] as const) {
      const own = HOLDS[id][S];
      let fingers = own.fingers;
      if (drill.hand(S, gun.matrix, moving)) fingers = moving.fingers;
      else { moving.wrist.copy(own.wrist); if (S === 'L' && id === 'shotgun') moving.wrist.z -= slid; moving.wrist.applyMatrix4(gun.matrix); moving.turn.copy(q).multiply(own.turn); }
      armTo(p, S, moving.wrist, S === 'L' ? elbowOut.copy(hangs.L).lerp(BELT, drill.belt) : elbowOut.copy(hangs.R).lerp(HIP, drill.hip), moving.turn, 0, 0.4, 0.985);
      // Off the trigger until the sights are on the target.
      if (S === 'R' && safe && drill.safe) fingers = fingers.map((f, i) => (i === 1 ? f.map((v, j) => lerp(v, safe[j], drill.safe)) : f) as unknown as typeof f);
      p.fingers!.close(S, fingers, 1);
    }
  }

  pose(dt: number, s: PlayerActs, gun: THREE.Object3D): void {
    const p = this.person, k = ease(13, dt);
    this.pace.x += (s.vx - this.pace.x) * k; this.pace.y += (s.vz - this.pace.y) * k;
    const speed = this.pace.length(), go = clamp(speed / s.top, 0, 1.2), way = speed > 0.15 ? angleDelta(s.heading, Math.atan2(this.pace.x, this.pace.y)) : 0;
    const stride = lerp(1.1, 2.5, Math.min(1, go));
    // Turning on the spot takes small steps too.
    const spin = Math.abs(angleDelta(this.lastHeading, s.heading)); this.lastHeading = s.heading;
    this.step += (speed * dt) / stride + (speed < 0.5 ? Math.min(0.06, spin * 0.35) : 0);
    const back = Math.cos(way) < -0.3;
    const stance: Stance = {
      way, face: fold(way), step: this.step, going: clamp(speed / 1.2, 0, 1), stride: back ? stride * 0.9 : stride, ground: lerp(0.62, 0.43, Math.min(1, go)), lift: 0.1 + 0.16 * go, crouch: 0.045 + 0.03 * go, lean: 0.1 + 0.12 * go * Math.cos(way), wide: 1.25, lame: 0, lameSide: 'L', sway: 0.7, bow: 0.1,
    };
    legs.pose(p, stance);
    if (hasMoves) this.run(dt, speed, way, s.top);
    this.jolt.update(dt);
    const j = this.jolt.now, long = s.weapon !== 'pistol', breath = Math.sin(s.time * 1.9) * 0.012;
    // Side on to throw, and round with the arm.
    this.bend += (lerp(TWIST[s.weapon], lerp(-0.6, 0.35, s.swing), s.aim) - this.bend) * ease(s.aim > 0.5 ? 22 : 10, dt);
    turn(q, 0.16 + 0.1 * go + breath - s.kick * 0.05 + j.x, this.bend + j.y - s.kick * 0.05, Math.sin(this.step * Math.PI * 2) * 0.03 * go + j.z);
    chestTo(p, legs.turn, q);
    // The eyes stay on the sights.
    q.invert().multiply(turn(look, 0.14, long ? -0.06 : 0, (long ? -0.14 : 0) + CHEEK * (s.drill?.cheek ?? 0)));
    euler.setFromQuaternion(q, 'YXZ');
    head(p, euler.x + ((s.drill?.nod ?? 0) + (s.drill?.cheek ?? 0) * 0.14) * (1 - s.aim), euler.y, euler.z);
    chestOf(p);
    const lean = p.fingers ? REST[s.weapon] : undefined;
    if (lean) { gun.position.addScaledVector(onChest(at.copy(lean.on)).sub(lean.still).clampLength(0, 0.07), 1 - s.aim); gun.position.z += s.kick * 0.045; }
    gun.updateMatrix();
    q.setFromRotationMatrix(gun.matrix);
    const flung = s.swing * s.swing * (3 - 2 * s.swing);
    if (s.drill && p.fingers && s.aim < 0.02) { this.drilled(s.drill, gun, s.weapon, s.slid); this.weapon = s.weapon; return; }
    const hold = p.fingers ? HOLDS[s.weapon] : undefined, right = hold?.R ?? GRIP, fore = hold?.L ?? FORE[s.weapon];
    // Fingers bent one by one take over from the whole hand closing, as far as the hand is on the gun.
    const heldR = hold ? 1 - s.aim : 0, off = hold && lettingGo(s.reload, s.weapon === 'shotgun' || s.weapon === 'smg' || s.weapon === 'rifle'), heldL = off ? (1 - s.aim) * off.held : 0;
    // The guns with a drill, in a film or on the way to a throw.
    const hangs = !hold ? undefined : s.weapon === 'pistol' ? HANGS : s.weapon === 'rifle' || s.weapon === 'smg' || s.weapon === 'shotgun' ? SHOULDERED : undefined;
    armTo(p, 'R', at.copy(right.wrist).applyMatrix4(gun.matrix).lerp(toss.copy(DRAWN.wrist).lerp(FLUNG.wrist, flung), s.aim), elbowOut.copy(hangs ? hangs.R : RIGHT).lerp(BEHIND, s.aim), look.copy(q).multiply(right.turn).slerp(spun.copy(DRAWN.turn).slerp(FLUNG.turn, flung), s.aim), lerp(2.25, s.swing > 0.3 ? 0.4 : 1.5, s.aim) * (1 - heldR), hangs && s.aim < 0.5 ? 0.4 : 0, 0.985);
    if (hold) p.fingers!.close('R', hold.R.fingers, heldR);
    armTo(p, 'L', (off ? at.copy(fore.wrist).addScaledVector(ASIDE[s.weapon], off.aside) : at.copy(fore.wrist)).setZ(at.z - (s.weapon === 'shotgun' ? s.slid : 0)).applyMatrix4(gun.matrix).lerp(POUCH, off ? off.away : s.reload).lerp(toss.copy(POINT.wrist).setZ(POINT.wrist.z - flung * 0.3), s.aim), hangs ? hangs.L : LEFT, look.copy(q).multiply(fore.turn).slerp(POINT.turn, s.aim), lerp(FORE[s.weapon].curl * (off ? off.fist : 1), POINT.curl, s.aim), hold && s.aim < 0.5 ? 0.4 : 0, hangs ? 0.985 : 0.95);
    this.weapon = s.weapon;
    if (hold) p.fingers!.close('L', hold.L.fingers, heldL, (1 - s.aim) * off!.thumb);
  }
}

/** One turn head over heels, for bodies with no recording to follow. */
export function tumble(root: THREE.Object3D, age: number): void {
  const t = smooth(age / DODGE.seconds), turned = t * Math.PI * 2, middle = 0.85, low = Math.sin(t * Math.PI) * 0.4;
  root.rotation.order = 'YXZ';
  root.rotation.x = turned;
  // Around the belly, not the feet.
  const back = -middle * Math.sin(turned), { y } = root.rotation;
  root.position.x += Math.sin(y) * back; root.position.z += Math.cos(y) * back;
  root.position.y += middle * (1 - Math.cos(turned)) - low;
}

// ---- the dead

/** What sets one zombie's walk apart from the next. */
interface Habit { lame: number; side: 'L' | 'R'; hunch: number; tilt: number; loll: number; raise: number; droop: number; wide: number; rush: number }

const ARMS: ReadonlySet<Joint> = new Set<Joint>(['clavL', 'armL', 'foreL', 'handL', 'clavR', 'armR', 'foreR', 'handR']);

export class ZombieBody {
  step: number;
  readonly jolt = new Jolt();
  readonly grip = new Grip();
  private readonly habit: Habit;
  private readonly mood = { raiseL: 0.1, raiseR: 0.1, bendL: 0.3, bendR: 0.3, lean: 0.1, twist: 0, nod: 0.3, going: 0 };
  private lunge = 0;
  /** The recordings this one moves by, and how much longer than recorded it steps. */
  private readonly takes?: { walk: string; stand: string; blow: string; arms: number; warp: number; stride: number };
  /** Brutes walk in their own way instead. */
  private readonly gait?: Gait;
  /** Where a foot came down in the last pose, in metres ahead of the body and to its left. Only brutes tell. */
  landed: { ahead: number; left: number } | null = null;
  private striking = 0;
  private blowAt = 0;

  constructor(readonly person: Person, private readonly kind: ZombieId, private readonly id: number, speed: number) {
    const r = (n: number) => { const v = Math.sin(id * 91.7 + n * 47.3) * 43758.5453; return v - Math.floor(v); }, slow = kind === 'walker' || kind === 'tarman';
    this.step = r(0);
    this.habit = {
      lame: slow ? Math.max(0, r(1) * 1.5 - 0.5) : 0, side: r(2) < 0.5 ? 'L' : 'R', hunch: (slow ? 0.12 : 0.05) + r(3) * 0.28, tilt: (r(4) - 0.5) * (slow ? 0.34 : 0.14),
      loll: (r(5) - 0.5) * 0.9, raise: r(6), droop: r(7), wide: 0.9 + r(8) * 0.5, rush: 0.92 + r(9) * 0.16,
    };
    const one = (sort: string, n: number) => { const l = movesOf(sort); return l[Math.floor(r(n) * l.length)]; };
    // Matrons walk the way bloaters do.
    const gait = kind === 'matron' ? 'bloater' : kind === 'tarman' ? 'walker' : kind;
    if (hasMoves && movesOf(gait).length) {
      const walk = one(gait, 10), { travel, seconds } = clip(walk), size = legOf(person) * person.root.scale.y;
      // Too slow a recording is made up for half by quicker steps and half by longer ones.
      const warp = clamp(Math.sqrt((speed * seconds) / (travel * size)), 0.9, kind === 'runner' ? 1.35 : 1.28);
      this.takes = { walk, stand: one('stand', 11), blow: one(kind === 'brute' ? 'slam' : 'swipe', 12), arms: kind === 'runner' ? 0.25 + r(6) * 0.5 : slow && r(6) > 0.5 ? r(7) * 0.9 : 0, warp, stride: kind === 'brute' ? STRIDE * size : travel * size * warp };
      if (kind === 'brute') this.gait = gaitOf(r(3), r(6), r(7), r(8));
    }
  }

  /** Thrown back by a bullet that flies toward `heading`. */
  struck(heading: number, force: number): void {
    const from = heading - this.person.root.rotation.y, sideways = Math.random() - 0.5;
    this.jolt.hit(Math.cos(from) * force * 7, (sideways * 9 + Math.sin(from) * 3) * force, -Math.sin(from) * force * 6);
  }

  /** Moves the way someone was recorded moving, then adds what the moment asks for. */
  private act(dt: number, z: Zombie, def: ZombieDef, moved: number, time: number, takes: NonNullable<ZombieBody['takes']>): void {
    const { person: p, habit: h, mood: m, kind } = this, t = time * h.rush + this.id * 1.7, chase = z.state !== 'idle', bursts = !!def.bursts;
    const last = Math.floor(this.step * 2); this.step += moved / takes.stride;
    m.going += (clamp((dt > 0 ? moved / dt : 0) / 0.7, 0, 1) - m.going) * ease(9, dt);
    const foot = Math.floor(this.step * 2), leg = takes.stride / STRIDE;
    this.landed = this.gait && foot !== last && m.going > 0.5 ? { ahead: LANDS.ahead * leg, left: (foot % 2 ? -1 : 1) * LANDS.aside * leg } : null;
    if (this.gait) stalk(main, p, this.step, this.gait); else { main.sample(takes.walk, this.step); main.widen(takes.walk, takes.warp); }
    if (m.going < 0.99) main.blend(other.sample(takes.stand, t / clip(takes.stand).seconds), 1 - m.going);
    if (takes.arms) { m.raiseL += ((chase ? takes.arms : 0) - m.raiseL) * ease(3, dt); main.blend(other.sample('walker1', this.step), m.raiseL, ARMS); }

    const blow = clip(takes.blow), hit = blow.hit! / blow.seconds, swings = !bursts && (z.state === 'windup' || z.state === 'recover');
    // The blow lands as the windup ends, however long the recording took over it.
    if (swings) this.blowAt = z.state === 'windup' ? hit * (1 - clamp(z.timer / def.windup, 0, 1)) ** 1.4 : lerp(1, hit, clamp(z.timer / def.recover, 0, 1));
    this.striking += ((swings && this.blowAt < 0.85 ? 1 : 0) - this.striking) * ease(swings ? 16 : 7, dt);
    if (this.striking > 0.01) main.blend(other.sample(takes.blow, this.blowAt, false), this.striking);

    this.jolt.update(dt, 95, 10);
    const j = this.jolt.now, runner = kind === 'runner';
    let lean = runner ? 0.12 : kind === 'walker' ? h.hunch * 0.6 : 0, twist = 0, nod = 0;
    // The whole weight goes in behind a slam.
    if (kind === 'brute') lean += 0.5 * this.striking * Math.exp(-(((this.blowAt - hit - 0.06) / 0.17) ** 2));
    if (def.bursts) {
      // The arms ride on top of the belly. Before it bursts, fits run through the whole body.
      let out = 0.28;
      if (z.state === 'windup') {
        const k = 1 - clamp(z.timer / def.windup, 0, 1), fit = (0.35 + 0.65 * k) * lerp(Math.max(0, Math.sin(time * 15)), 1, k), jerk = (rate: number, phase: number) => Math.sin(time * 38 * rate + phase) * fit;
        lean = -0.25 * k + jerk(1, 0) * 0.16; twist = jerk(0.7, 2) * 0.3; nod = -0.4 * k + jerk(1.4, 3) * 0.4; out = 0.6;
        for (const [S, n] of [['L', 0], ['R', 4]] as const) { main.add(`arm${S}`, turn(q, -0.5 + jerk(1.2, n) * 0.6, 0, 0)); main.add(`fore${S}`, turn(q, jerk(0.8, n + 2) * 0.6, 0, 0)); }
      }
      main.add('armL', turn(q, 0, 0, out)); main.add('armR', turn(q, 0, 0, -out));
    }
    main.add('spine', turn(q, (lean + j.x) * 0.45, (twist + j.y) * 0.4, (h.tilt + j.z) * 0.45));
    main.add('chest', turn(q, (lean + j.x) * 0.55, (twist + j.y) * 0.6, (h.tilt + j.z) * 0.55));
    // Whatever the back does, the face comes up toward its prey. Now and then the head snaps.
    m.nod += ((chase ? 0.75 : 0) - m.nod) * ease(4, dt);
    const twitch = Math.max(0, Math.sin(t * 1.1) * Math.sin(t * 2.9) - 0.75) * 2.4, up = clamp((0.1 - main.nod()) * m.nod, -0.9, 0.6) + nod + j.x * 0.3 + twitch * 0.4;
    const roll = h.loll * (runner ? 0.35 : 0.8) * (1 - Math.min(1, twitch));
    main.add('neck', turn(q, up * 0.4, twitch * 0.4 - j.y * 0.3, roll * 0.5)); main.add('head', turn(q, up * 0.6, twitch * 0.6 - j.y * 0.3, roll * 0.5));
    for (const S of ['L', 'R'] as const) main.add(`arm${S}`, turn(q, j.x * 0.8, 0, (S === 'L' ? 1 : -1) * Math.abs(j.y) * 0.4));
    main.apply(p);
    const curl = 0.55 + 0.3 * Math.sin(t * 2.1) + this.striking * 0.4;
    p.turn('gripL', turn(q, 0, 0, -curl)); p.turn('gripR', turn(q, 0, 0, curl));
  }

  /** `flat` is how far it lies on its back, see `floored` in scene.ts. */
  pose(dt: number, z: Zombie, def: ZombieDef, moved: number, time: number, flat = 0): void {
    if (this.takes) this.act(dt, z, def, moved, time, this.takes); else this.sums(dt, z, def, moved, time);
    seizePerson(this.person, this.grip.update(dt, !!z.ailing.active.electric), time, this.id);
    if (z.state === 'kneel') this.kneel(z, def.kneels!, time);
    if (!flat) return;
    // Arms fly out and knees come up. It curls forward to get back on its feet.
    const { bones: b } = this.person, curl = Math.sin(flat * Math.PI) * (z.timer < 0.7 ? 1 : 0.25), kick = Math.sin(time * 9 + this.id) * 0.12 * flat;
    b.spine.rotateX(curl * 0.5); b.chest.rotateX(curl * 0.4); b.neck.rotateX(curl * 0.3 + flat * 0.15);
    b.thighL.rotateX(-0.45 * flat - curl * 0.9 + kick); b.thighR.rotateX(-0.12 * flat - curl * 0.6 - kick); b.calfL.rotateX(0.8 * flat + curl * 0.9); b.calfR.rotateX(0.25 * flat + curl * 0.8);
    b.armL.rotateZ(0.7 * flat); b.armR.rotateZ(-0.55 * flat);
  }

  /** Down on the right knee, the left foot in front, the head hanging. It lifts its head first and then pushes itself up. */
  private kneel(z: Zombie, { seconds, rises }: NonNullable<ZombieDef['kneels']>, time: number): void {
    const { person: p } = this, { at, bones: b } = p, age = seconds + rises - z.timer, falls = clamp(age / 0.55, 0, 1);
    // It drops faster and faster, and the knee jolts as it hits the ground.
    const down = Math.min(falls * falls, smooth(z.timer / rises)), hit = age > 0.55 ? Math.exp(-(age - 0.55) * 7) * Math.sin((age - 0.55) * 22) : 0;
    const wakes = smooth((age - seconds + 2.2) / 1.6), heave = Math.sin(time * 2.6 + this.id), shiver = Math.sin(time * 31) * 0.05 * wakes * down;
    const thigh = at.thighL.distanceTo(at.calfL), calf = at.calfL.distanceTo(at.footL), ankle = at.footL.y;
    // The thigh behind stands upright on its knee, and the shin in front upright on its foot.
    const hip = thigh * Math.cos(0.12) + 0.075, front = Math.acos(clamp((hip - calf - ankle) / thigh, -1, 1)), drop = at.hips.y - at.thighL.y;
    const set = (j: Joint, x: number, y = 0, tilt = 0) => { was.copy(b[j].quaternion); p.turn(j, turn(q, x, y, tilt)); b[j].quaternion.slerpQuaternions(was, look.copy(b[j].quaternion), down); };
    const back = 0.16 + heave * 0.03 - wakes * 0.1 + hit * 0.12, nod = 0.62 - wakes * 0.85 + heave * 0.04 + hit * 0.2;
    b.hips.position.lerp(spot.set(at.hips.x, hip + drop + hit * 0.012, at.hips.z), down);
    set('hips', 0.06); set('thighL', -front, 0.1, 0.12); set('calfL', front, 0, -0.06); set('footL', 0);
    set('thighR', 0.12, 0, -0.1); set('calfR', 1.36); set('footR', 0.25);
    set('spine', back); set('chest', back * 1.2, shiver, 0.05); set('neck', nod * 0.45, 0, shiver); set('head', nod * 0.55, 0, shiver * 2 + 0.08);
    // One hand on the knee in front, the other hangs to the ground.
    set('armL', -0.95 + heave * 0.03, 0, 0.22); set('foreL', -0.5, 0, -0.15); set('handL', 0.35);
    set('armR', -0.3 - heave * 0.04, 0, -0.18); set('foreR', -0.25 - wakes * 0.3); set('handR', 0.1 + wakes * 0.3);
  }

  /** Moves without any recording. */
  private sums(dt: number, z: Zombie, def: ZombieDef, moved: number, time: number): void {
    const { person: p, habit: h, mood: m, kind } = this, t = time * h.rush + this.id * 1.7, runner = kind === 'runner', brute = kind === 'brute', chase = z.state !== 'idle';
    const speed = dt > 0 ? moved / dt : 0, fast = clamp(speed / def.speed, 0, 1.3);
    const stride = runner ? 2.3 : brute ? 1.75 : lerp(0.95, 1.25, h.raise);
    this.step += moved / stride;
    m.going += (clamp(speed / 0.7, 0, 1) - m.going) * ease(9, dt);

    let raiseL = 0.06, raiseR = 0.02, bendL = 0.25 + h.droop * 0.3, bendR = 0.2, lean = h.hunch + 0.05, twist = 0, nod = 0.42, quick = 7, drop = 0, spreadL = 0.1, spreadR = 0.12, grab = 0.5;
    const swing = Math.sin(this.step * Math.PI * 2);
    if (chase) {
      nod = -0.05 - h.hunch * 0.8;
      if (runner) { raiseL = 0.65 - swing * 0.75; raiseR = 0.65 + swing * 0.75; bendL = bendR = 1.15; lean = 0.42; quick = 20; spreadL = spreadR = 0.28; grab = 0.8; }
      else if (brute) { raiseL = 0.35 - swing * 0.35; raiseR = 0.35 + swing * 0.35; bendL = bendR = 0.55; lean = 0.24; quick = 12; spreadL = spreadR = 0.34; grab = 1.1; twist = swing * 0.14; }
      else {
        // One reaches with both arms, another lets one hang.
        raiseL = lerp(0.55, 1.45, h.raise) + Math.sin(t * 1.9) * 0.14; raiseR = h.droop > 0.55 ? 0.15 - swing * 0.12 : lerp(0.7, 1.35, h.droop * 1.6) + Math.sin(t * 2.3 + 1) * 0.14;
        bendL = 0.5 + 0.25 * Math.sin(t * 1.3); bendR = 0.45 + h.droop * 0.4; lean = 0.14 + h.hunch; grab = 0.6 + 0.35 * Math.sin(t * 3.1);
      }
    }
    if (z.state === 'windup') {
      const k = 1 - clamp(z.timer / def.windup, 0, 1), e = k * k;
      // Rears back, then throws itself in.
      raiseL = lerp(1.3, brute ? 2.7 : 2.1, k); raiseR = lerp(1.1, brute ? 2.8 : 2.3, k); bendL = bendR = lerp(0.5, 1.25, k); lean = lerp(lean, -0.24, k); twist = e * 0.4; nod = -0.35; quick = 22; grab = 0.2; drop = e * 0.03;
    } else if (z.state === 'recover') {
      const k = clamp(z.timer / def.recover, 0, 1);
      raiseL = lerp(0.8, 0.55, k); raiseR = lerp(0.7, 0.35, k); bendL = bendR = lerp(0.6, 0.12, k); lean = lerp(0.2, 0.72, k * k); twist = -0.45 * k; nod = -0.4 * k; quick = 26; grab = 1.3; drop = k * 0.06;
    }
    if (def.bursts) {
      // The belly leads, the arms ride on top of it. Before it bursts, fits run through the whole body.
      spreadL = spreadR = 0.42; lean = Math.min(lean, 0.1) - 0.1;
      if (z.state === 'windup') {
        const k = 1 - clamp(z.timer / def.windup, 0, 1), fit = (0.35 + 0.65 * k) * lerp(Math.max(0, Math.sin(time * 15)), 1, k), jerk = (rate: number, phase: number) => Math.sin(time * 38 * rate + phase) * fit;
        raiseL = 0.8 + jerk(1.2, 0) * 0.7; raiseR = 0.8 + jerk(1.1, 4) * 0.7; bendL = 0.9 + jerk(0.8, 2) * 0.6; bendR = 0.9 + jerk(0.9, 5) * 0.6; spreadL = spreadR = 0.75;
        lean = -0.24 + jerk(1, 0) * 0.16; twist = jerk(0.7, 2) * 0.3; nod = -0.55 + jerk(1.4, 3) * 0.4; quick = 60; grab = 1.2;
      }
    }
    const e = ease(quick, dt);
    m.raiseL += (raiseL - m.raiseL) * e; m.raiseR += (raiseR - m.raiseR) * e; m.bendL += (bendL - m.bendL) * e; m.bendR += (bendR - m.bendR) * e;
    m.lean += (lean - m.lean) * e; m.twist += (twist - m.twist) * e; m.nod += (nod - m.nod) * ease(8, dt); this.lunge += (drop - this.lunge) * e;

    this.jolt.update(dt, 95, 10);
    const j = this.jolt.now;
    legs.pose(p, {
      way: 0, face: 0, step: this.step, going: m.going, stride, ground: runner ? 0.4 : brute ? 0.62 : 0.66, lift: runner ? 0.3 : brute ? 0.13 : 0.075, crouch: (runner ? 0.075 : brute ? 0.06 : 0.035 + h.hunch * 0.09) + this.lunge + Math.abs(j.x) * 0.05,
      lean: m.lean * 0.6 + j.x * 0.3, wide: (brute ? 1.5 : def.bursts ? 1.6 : 1) * h.wide, lame: h.lame, lameSide: h.side, sway: runner ? 0.6 : 1.5 + fast * 0.4, bow: brute ? 0.25 : 0.04,
    });
    const idle = Math.sin(t * 0.8) * 0.05, counter = -swing * (runner ? 0.32 : 0.12) * m.going;
    spine(p, m.lean * 0.9 + idle + j.x, m.twist + counter + j.y, h.tilt + Math.sin(t * 0.6) * 0.04 + j.z);
    // Heads loll, and now and then one snaps upright.
    const twitch = Math.max(0, Math.sin(t * 1.1) * Math.sin(t * 2.9) - 0.75) * 2.4;
    head(p, m.nod - m.lean * 0.5 - j.x * 0.9 + twitch * 0.5, -counter * 0.7 + Math.sin(t * 0.7) * 0.16 - j.y * 0.6 + twitch, h.loll * (chase ? 0.6 : 1) * (1 - Math.min(1, twitch)));
    armAt(p, 'L', m.raiseL - j.x * 0.8, spreadL + Math.abs(j.y) * 0.4, m.bendL, 0.35 * Math.sin(t * 1.7) + 0.3, grab, 0.2);
    armAt(p, 'R', m.raiseR - j.x * 0.8, spreadR + Math.abs(j.y) * 0.4, m.bendR, 0.35 * Math.sin(t * 1.4 + 2) + 0.3, grab, 0.2);
  }
}
