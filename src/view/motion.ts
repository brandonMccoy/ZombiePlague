import * as THREE from 'three';
import type { Joint, Person } from '../assets/people';
import { clamp, lerp } from '../sim/math';

const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const euler = new THREE.Euler(), basis = new THREE.Matrix4(), side = V(), ahead = V(), up = V();
type Side = 'L' | 'R';

/** Turn that points a hanging limb along `along`, with its front toward `front`. */
export function limb(out: THREE.Quaternion, along: THREE.Vector3, front: THREE.Vector3): THREE.Quaternion {
  up.copy(along).negate().normalize();
  ahead.copy(front).addScaledVector(up, -front.dot(up)).normalize();
  return out.setFromRotationMatrix(basis.makeBasis(side.crossVectors(up, ahead), up, ahead));
}
const bend = (out: THREE.Quaternion, x: number, y = 0, z = 0) => out.setFromEuler(euler.set(x, y, z, 'YXZ'));

const a = V(), b = V(), c = V(), pole = V(), q1 = Q(), q2 = Q(), q3 = Q(), q4 = Q();

/** Everything a stance can change. Angles are radians, lengths metres. */
export interface Stance {
  /** Way the feet travel, measured from where the body faces. */
  way: number;
  /** Way the hips and knees turn to suit, never past a quarter turn. */
  face: number;
  /** Where in the step it is. Goes up by 1 for each pair of steps. */
  step: number;
  /** 0 stands still, 1 is at full stride. */
  going: number;
  /** Metres covered by one pair of steps. */
  stride: number;
  /** Share of a step each foot spends on the ground: over 0.5 walks, under it runs. */
  ground: number;
  lift: number;
  /** How far the knees give. */
  crouch: number;
  lean: number;
  /** Gap between the feet, times what it would be standing. */
  wide: number;
  /** 0 to 1: that leg no longer lifts, and is pulled along behind. */
  lame: number; lameSide: Side;
  sway: number;
  /** Rolls the knees outward. */
  bow: number;
}

/** Hips, spine and legs. The feet stay where they are put, because each is placed first and the leg bent to meet it. */
export class Legs {
  /** Height of the hips above their rest, so that others can follow. */
  readonly hips = V();
  readonly turn = Q();
  private readonly foot = V();

  pose(p: Person, s: Stance, lift = 0): void {
    const { at } = p, size = at.hips.y, long = at.thighL.distanceTo(at.calfL) + at.calfL.distanceTo(at.footL), wave = s.step * Math.PI * 2;
    // The body is lowest as both feet touch, highest over a straight leg. A runner is the other way round.
    const bob = Math.cos(wave * 2) * (s.ground > 0.5 ? 0.02 : -0.045) * s.going, shift = Math.sin(wave) * 0.035 * s.sway;
    const limp = s.lame * s.going * Math.max(0, Math.sin(wave) * (s.lameSide === 'L' ? 1 : -1));
    this.hips.set(-shift, -s.crouch * size - Math.abs(s.going) * 0.02 - bob - limp * 0.06 + lift, 0);
    const roll = (Math.sin(wave) * 0.06 * s.sway + limp * 0.1 * (s.lameSide === 'L' ? -1 : 1)), twist = Math.cos(wave) * 0.16 * s.going;
    bend(this.turn, s.lean * 0.35, s.face * 0.45 + twist * Math.cos(s.way), roll);
    p.bones.hips.position.copy(at.hips).add(this.hips);
    p.turn('hips', this.turn);
    for (const [k, S] of (['L', 'R'] as const).entries()) this.leg(p, s, S, (s.step + k * 0.5) % 1, long);
  }

  private leg(p: Person, s: Stance, S: Side, at: number, long: number): void {
    const rest = p.at, out = S === 'L' ? 1 : -1, lame = s.lameSide === S ? s.lame : 0, down = Math.min(0.92, s.ground + lame * 0.2);
    let along: number, height = 0, pitch = 0;
    if (at < down) {
      const t = at / down;
      along = 0.5 - t;
      // Heel first, then flat, then off the toes.
      pitch = t < 0.18 ? lerp(-0.3, 0, t / 0.18) * (1 - lame) : t > 0.62 ? ((t - 0.62) / 0.38) ** 1.5 * 0.75 : 0;
    } else {
      const t = (at - down) / (1 - down), e = t * t * (3 - 2 * t);
      along = -0.5 + e;
      height = Math.sin(t * Math.PI) ** 0.8 * s.lift * (1 - lame * 0.88) * (1 + 0.5 * Math.sin(t * Math.PI * 2));
      pitch = lerp(0.75, -0.3, e) * (1 - lame * 0.7) + lame * 0.5;
    }
    along *= s.stride * s.ground * s.going; height *= s.going; pitch *= s.going;
    const ankle = rest[`foot${S}`], hip = rest[`thigh${S}`];
    // Tipping the foot raises its ankle over the toes or the heel.
    const raise = pitch > 0 ? Math.sin(pitch) * 0.14 : Math.sin(-pitch) * 0.05;
    this.foot.set(ankle.x * s.wide * 0.62 + Math.sin(s.way) * along, ankle.y + height + raise, ankle.z + Math.cos(s.way) * along + 0.02);
    // Everything in the space of the root from here on.
    a.copy(hip).sub(rest.hips).applyQuaternion(this.turn).add(rest.hips).add(this.hips);
    b.copy(this.foot).sub(a);
    const upper = rest[`thigh${S}`].distanceTo(rest[`calf${S}`]), lower = rest[`calf${S}`].distanceTo(ankle), d = clamp(b.length(), 0.2, long * 0.998), yaw = s.face * 0.7 + out * (0.14 + s.bow);
    b.normalize();
    pole.set(Math.sin(yaw), 0.15, Math.cos(yaw));
    const x = (upper * upper - lower * lower + d * d) / (2 * d), h = Math.sqrt(Math.max(0, upper * upper - x * x));
    pole.addScaledVector(b, -pole.dot(b)).normalize();
    c.copy(b).multiplyScalar(x).addScaledVector(pole, h); // knee, from the hip
    limb(q1, c, pole);
    b.multiplyScalar(d).sub(c);
    limb(q2, b, pole);
    p.turn(`thigh${S}`, q3.copy(this.turn).invert().multiply(q1));
    p.turn(`calf${S}`, q3.copy(q1).invert().multiply(q2));
    p.turn(`foot${S}`, q3.copy(q2).invert().multiply(bend(q4, pitch, yaw * 0.9)));
  }
}

const ONE = new THREE.Vector3(1, 1, 1);
const shoulder = V(), chestTurn = Q(), chestAt = V(), wrist = V(), elbow = V(), reach = V();

/** Where the chest is and how it is turned, in the space of the root. Call after the spine is posed. */
export function chestOf(p: Person): void {
  p.root.updateWorldMatrix(true, false);
  p.bones.hips.updateWorldMatrix(true, true);
  const inv = basis.copy(p.root.matrixWorld).invert();
  const m = new THREE.Matrix4().multiplyMatrices(inv, p.bones.chest.matrixWorld);
  m.decompose(chestAt, chestTurn, reach);
}

/** Where a place on the chest is, in the space of the root. Needs chestOf() first. */
export const onChest = (place: THREE.Vector3): THREE.Vector3 => place.applyQuaternion(chestTurn).add(chestAt);

export const chestFrame = (out: THREE.Matrix4): THREE.Matrix4 => out.compose(chestAt, chestTurn, ONE);

/** Bends an arm to put its wrist at a spot, the hand turned as told. All in the space of the root; needs chestOf() first. */
export function armTo(p: Person, S: Side, target: THREE.Vector3, elbowWay: THREE.Vector3, hand: THREE.Quaternion, curl: number, stretch = 0, straight = 0.95): void {
  const { at } = p, arm = `arm${S}` as const, fore = `fore${S}` as const, out = S === 'L' ? 1 : -1;
  // The shoulder blade follows a far reach, once the arm is as straight as `straight`.
  const upper = at[arm].distanceTo(at[fore]), lower = at[fore].distanceTo(at[`hand${S}`]);
  const blade = (far: number) => {
    bend(q4, 0, out * (-0.16 - far), out * 0.05);
    shoulder.copy(at[arm]).sub(at[`clav${S}`]).applyQuaternion(q4).add(at[`clav${S}`]).sub(at.chest).applyQuaternion(chestTurn).add(chestAt);
    return reach.copy(target).sub(shoulder).length();
  };
  const need = blade(0) - (upper + lower) * straight;
  if (stretch && need > 0) blade(Math.min(stretch, need * 7));
  p.turn(`clav${S}`, q4);
  const d = clamp(reach.length(), 0.12, (upper + lower) * 0.995);
  reach.normalize();
  const x = (upper * upper - lower * lower + d * d) / (2 * d);
  pole.copy(elbowWay).addScaledVector(reach, -elbowWay.dot(reach)).normalize();
  elbow.copy(reach).multiplyScalar(x).addScaledVector(pole, Math.sqrt(Math.max(0, upper * upper - x * x)));
  // The front of a hanging arm is the inside of its elbow.
  limb(q1, elbow, ahead.copy(pole).negate().clone());
  wrist.copy(reach).multiplyScalar(d).sub(elbow);
  limb(q2, wrist, elbowWay.clone().negate());
  // A forearm shares the turn of its hand.
  const own = Z.clone().applyQuaternion(hand);
  limb(q3, wrist, own.lengthSq() ? own : pole);
  q2.slerp(q3, 0.5);
  const base = Q().copy(chestTurn).multiply(q4);
  p.turn(arm, Q().copy(base).invert().multiply(q1));
  p.turn(fore, Q().copy(q1).invert().multiply(q2));
  p.turn(`hand${S}`, Q().copy(q2).invert().multiply(hand));
  p.turn(`grip${S}`, bend(q4, 0, 0, -out * curl));
}

/** An arm by its angles: how far it is raised forward, how far out to the side, the elbow and the wrist. */
export function armAt(p: Person, S: Side, raise: number, spread: number, elbowBend: number, wristDrop: number, curl: number, twist = 0): void {
  const out = S === 'L' ? 1 : -1;
  bend(q4, 0, out * -0.12 * clamp(raise, 0, 1.5), out * 0.03 * raise);
  p.turn(`clav${S}`, q4);
  // Out to the side first, then up, so a raised arm still points ahead.
  q1.setFromAxisAngle(X, -raise).multiply(q2.setFromAxisAngle(Z, out * spread)).multiply(q3.setFromAxisAngle(Y, out * twist));
  p.turn(`arm${S}`, q1);
  p.turn(`fore${S}`, bend(q1, -elbowBend));
  p.turn(`hand${S}`, bend(q1, wristDrop, 0, 0));
  p.turn(`grip${S}`, bend(q1, 0, 0, -out * curl));
}

/** Shares a bend out over the back, the way a spine does. */
export function spine(p: Person, x: number, y: number, z: number): void {
  p.turn('spine', bend(q1, x * 0.45, y * 0.4, z * 0.45));
  p.turn('chest', bend(q1, x * 0.55, y * 0.6, z * 0.55));
}
/** Turns the chest to `target` in the space of the root, whatever the hips are doing. */
export function chestTo(p: Person, hips: THREE.Quaternion, target: THREE.Quaternion): void {
  q1.copy(hips).invert().multiply(target);
  q2.identity().slerp(q1, 0.45);
  p.turn('spine', q2);
  p.turn('chest', q3.copy(q2).invert().multiply(q1));
}
export function head(p: Person, x: number, y: number, z: number): void {
  p.turn('neck', bend(q1, x * 0.4, y * 0.4, z * 0.5));
  p.turn('head', bend(q1, x * 0.6, y * 0.6, z * 0.5));
}

/** A push that dies away and swings back a little. */
export class Jolt {
  readonly now = V();
  private readonly speed = V();
  hit(x: number, y: number, z: number): void { this.speed.x += x; this.speed.y += y; this.speed.z += z; }
  update(dt: number, stiff = 130, damp = 13): void {
    const n = Math.max(1, Math.ceil(dt * 120)), h = dt / n;
    for (let i = 0; i < n; i++) { this.speed.addScaledVector(this.now, -stiff * h).multiplyScalar(Math.exp(-damp * h)); this.now.addScaledVector(this.speed, h); }
    this.now.clampLength(0, 1.1);
  }
}

// ---- falling

const POINTS = ['hipL', 'hipR', 'armL', 'armR', 'head', 'foreL', 'foreR', 'handL', 'handR', 'calfL', 'calfR', 'footL', 'footR'] as const;
type Point = (typeof POINTS)[number];
/** Half the thickness of the body there, metres. */
const THICK: Record<Point, number> = { hipL: 0.11, hipR: 0.11, armL: 0.1, armR: 0.1, head: 0.1, foreL: 0.05, foreR: 0.05, handL: 0.035, handR: 0.035, calfL: 0.06, calfR: 0.06, footL: 0.05, footR: 0.05 };
const JOINT_OF: Record<Point, Joint> = { hipL: 'thighL', hipR: 'thighR', armL: 'armL', armR: 'armR', head: 'head', foreL: 'foreL', foreR: 'foreR', handL: 'handL', handR: 'handR', calfL: 'calfL', calfR: 'calfR', footL: 'footL', footR: 'footR' };
/** Pairs that keep their distance. */
const STICKS: [Point, Point][] = [
  ['hipL', 'hipR'], ['armL', 'armR'], ['hipL', 'armL'], ['hipR', 'armR'], ['hipL', 'armR'], ['hipR', 'armL'], ['head', 'armL'], ['head', 'armR'],
  ['armL', 'foreL'], ['foreL', 'handL'], ['armR', 'foreR'], ['foreR', 'handR'], ['hipL', 'calfL'], ['calfL', 'footL'], ['hipR', 'calfR'], ['calfR', 'footR'],
];
/** Pairs that may come no closer than this share of their distance when standing straight. */
const APART: [Point, Point, number][] = [
  ['head', 'hipL', 0.86], ['head', 'hipR', 0.86], ['hipL', 'footL', 0.5], ['hipR', 'footR', 0.5], ['armL', 'handL', 0.42], ['armR', 'handR', 0.42],
  ['armL', 'calfL', 0.55], ['armR', 'calfR', 0.55], ['calfL', 'calfR', 0.75], ['footL', 'footR', 0.6], ['foreL', 'hipL', 0.45], ['foreR', 'hipR', 0.45],
];

const lows = {} as Record<Point, number>;
/** A body with no one holding it up. Points joined by sticks fall, drag along the street and come to rest. */
export class Ragdoll {
  private readonly now = {} as Record<Point, THREE.Vector3>;
  private readonly was = {} as Record<Point, THREE.Vector3>;
  private readonly sticks: { a: Point; b: Point; d: number; least?: boolean }[] = [];
  private age = 0;
  private still = false;
  private rest = 0;
  /** Height of the ground it fell on. */
  private readonly ground: number;
  private readonly headTurn = Q();

  /** Starts from the pose it is in. `push` is a speed, `at` the height it struck. */
  constructor(private readonly p: Person, push: THREE.Vector3, at: number, carried: THREE.Vector3, private readonly floor: (x: number, z: number) => number, jitter: () => number) {
    p.root.updateMatrixWorld(true);
    const scale = p.root.scale.y;
    for (const n of POINTS) {
      const v = (this.now[n] = p.bones[JOINT_OF[n]].getWorldPosition(V()));
      if (n === 'head') v.addScaledVector(Y.clone().applyQuaternion(p.bones.head.getWorldQuaternion(Q())), 0.09 * scale);
      const share = Math.exp(-(((v.y - at) / 0.45) ** 2));
      const speed = carried.clone().multiplyScalar(n.startsWith('foot') ? 0.2 : 0.9).addScaledVector(push, 0.35 + share * 0.75);
      speed.x += (jitter() - 0.5) * 0.9; speed.z += (jitter() - 0.5) * 0.9; speed.y += (jitter() - 0.5) * 0.4;
      this.was[n] = v.clone().addScaledVector(speed, -1 / 120);
    }
    const rest = (n: Point) => (n === 'head' ? p.at.head.clone().add(new THREE.Vector3(0, 0.09, 0)) : p.at[JOINT_OF[n]]);
    for (const [i, j] of STICKS) this.sticks.push({ a: i, b: j, d: rest(i).distanceTo(rest(j)) * scale });
    for (const [i, j, k] of APART) this.sticks.push({ a: i, b: j, d: rest(i).distanceTo(rest(j)) * scale * k, least: true });
    // From here on the root only marks the spot, and the bones do the rest.
    this.ground = floor(this.now.hipL.x, this.now.hipL.z);
    p.root.position.set(this.now.hipL.x, this.ground, this.now.hipL.z); p.root.rotation.set(0, 0, 0); p.root.scale.setScalar(scale);
    this.headTurn.setFromEuler(euler.set((jitter() - 0.5) * 0.7, (jitter() - 0.5) * 1.4, (jitter() - 0.5) * 0.6));
  }

  /** `sink` lowers it into the street. `forGood` says that nobody will move this body again once it lies still. */
  update(dt: number, sink: number, forGood = false): void {
    if (!this.still) {
      this.rest += Math.min(dt, 0.05);
      for (; this.rest >= 1 / 120; this.rest -= 1 / 120) this.step(1 / 120);
      this.age += dt;
      if (this.age > 3.2) this.still = true;
      this.pose();
      if (this.still && forGood) this.freeze();
    }
    const { root } = this.p, y = this.ground - sink;
    if (this.frozen && root.position.y === y) return;
    root.position.y = y;
    if (this.frozen) this.place();
  }

  private frozen = false;
  /** There are many of them on the street, so whoever lies still is left out when everything is moved to its place, until the root moves. */
  private freeze(): void {
    const { root, mesh } = this.p;
    this.frozen = true;
    root.traverse((o) => { o.updateMatrix(); o.matrixAutoUpdate = false; });
    root.updateMatrixWorld(true);
    mesh.updateMatrixWorld = (force) => { if (force) THREE.SkinnedMesh.prototype.updateMatrixWorld.call(mesh, force); };
  }

  private place(): void { this.p.root.updateMatrix(); this.p.root.updateMatrixWorld(true); }

  /** Carries it along to the other copy of a ramp. */
  move(dx: number): void { for (const n of POINTS) { this.now[n].x += dx; this.was[n].x += dx; } this.p.root.position.x += dx; if (this.frozen) this.place(); }

  /** Something else struck it. */
  shove(x: number, y: number, z: number): void {
    for (const n of POINTS) this.was[n].addScaledVector(a.set(x, y, z), -1 / 120);
    this.still = false; this.age = Math.min(this.age, 1.5);
  }

  private step(h: number): void {
    const { now, was } = this;
    // Muscles let go over the first moments.
    const drag = 0.9985;
    for (const n of POINTS) {
      const v = now[n], w = was[n];
      a.copy(v);
      v.x += (v.x - w.x) * drag; v.z += (v.z - w.z) * drag; v.y += (v.y - w.y) * drag - 9.8 * h * h * 1.15;
      w.copy(a);
    }
    // The street does not change under it within a step.
    for (const n of POINTS) lows[n] = this.floor(now[n].x, now[n].z) + THICK[n];
    for (let i = 0; i < 7; i++) {
      for (const s of this.sticks) {
        const p = now[s.a], q = now[s.b], d = a.subVectors(q, p).length() || 1e-6;
        if (s.least && d >= s.d) continue;
        a.multiplyScalar(((d - s.d) / d) * 0.5 * (s.least ? 0.4 : 1));
        p.add(a); q.sub(a);
      }
      this.knees('L'); this.knees('R');
      for (const n of POINTS) {
        const v = now[n], low = lows[n];
        if (v.y >= low) continue;
        v.y = low;
        if (i) continue;
        // Cloth on wet asphalt: it slides a little, then grips.
        const w = was[n]; w.x += (v.x - w.x) * 0.14; w.z += (v.z - w.z) * 0.14; w.y = v.y + (v.y - w.y) * -0.12;
      }
    }
  }

  /** Knees only bend one way. */
  private knees(S: Side): void {
    const { now } = this, hip = now[`hip${S}`], knee = now[`calf${S}`], foot = now[`foot${S}`];
    this.front(ahead, 'hip');
    a.copy(hip).add(foot).multiplyScalar(0.5);
    const wrong = b.copy(knee).sub(a).dot(ahead);
    if (wrong < 0) { knee.addScaledVector(ahead, -wrong * 0.35); foot.addScaledVector(ahead, wrong * 0.15); hip.addScaledVector(ahead, wrong * 0.1); }
  }

  /** The way the chest or the hips face. */
  private front(out: THREE.Vector3, of: 'hip' | 'arm'): THREE.Vector3 {
    const { now } = this;
    side.subVectors(now[`${of}L`], now[`${of}R`]);
    up.addVectors(now.armL, now.armR).sub(now.hipL).sub(now.hipR);
    return out.crossVectors(side, up).normalize();
  }

  /** Lays the skeleton along the points. */
  private pose(): void {
    const { p, now } = this, { at } = p, scale = p.root.scale.y, frame = (out: THREE.Quaternion, of: 'hip' | 'arm') => {
      const z = this.front(V(), of), x = V().subVectors(now[`${of}L`], now[`${of}R`]).normalize();
      return out.setFromRotationMatrix(basis.makeBasis(x, V().crossVectors(z, x), z));
    };
    const hips = frame(Q(), 'hip'), chest = frame(Q(), 'arm');
    const middle = V().addVectors(now.hipL, now.hipR).multiplyScalar(0.5), rest = V().addVectors(at.thighL, at.thighR).multiplyScalar(0.5).sub(at.hips);
    p.bones.hips.position.copy(middle).sub(a.set(p.root.position.x, this.ground, p.root.position.z)).divideScalar(scale).sub(rest.applyQuaternion(hips));
    p.turn('hips', hips);
    const between = Q().copy(hips).invert().multiply(chest), half = Q().slerp(between, 0.5);
    p.turn('spine', half); p.turn('chest', half);
    const neck = V().addVectors(now.armL, now.armR).multiplyScalar(0.5), way = V().subVectors(now.head, neck).normalize();
    // How far the head has tipped from the line of the back.
    const tip = Q().setFromUnitVectors(Y, way.applyQuaternion(Q().copy(chest).invert())), some = Q().slerp(tip, 0.6);
    p.turn('neck', some); p.turn('head', some.clone().slerp(this.headTurn, clamp(this.age * 2, 0, 0.6)));
    for (const S of ['L', 'R'] as const) {
      p.turn(`clav${S}`, Q());
      const front = this.front(V(), 'hip'), thigh = limb(Q(), V().subVectors(now[`calf${S}`], now[`hip${S}`]), front), calf = limb(Q(), V().subVectors(now[`foot${S}`], now[`calf${S}`]), Z.clone().applyQuaternion(thigh));
      p.turn(`thigh${S}`, Q().copy(hips).invert().multiply(thigh)); p.turn(`calf${S}`, Q().copy(thigh).invert().multiply(calf));
      p.turn(`foot${S}`, bend(q1, 0.45, S === 'L' ? 0.35 : -0.35));
      const face = this.front(V(), 'arm'), arm = limb(Q(), V().subVectors(now[`fore${S}`], now[`arm${S}`]), face), fore = limb(Q(), V().subVectors(now[`hand${S}`], now[`fore${S}`]), Z.clone().applyQuaternion(arm));
      p.turn(`arm${S}`, Q().copy(chest).invert().multiply(arm)); p.turn(`fore${S}`, Q().copy(arm).invert().multiply(fore));
      p.turn(`hand${S}`, bend(q1, 0.2)); p.turn(`grip${S}`, bend(q1, 0, 0, S === 'L' ? -0.5 : 0.5));
    }
  }
}
