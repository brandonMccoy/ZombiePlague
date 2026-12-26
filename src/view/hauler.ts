import * as THREE from 'three';
import { HAULER_SCALE as S, haulerSkin, haulerReady, LIMB_KINDS, Limbs, Trucker, type Bend, type LimbKind, type Spot } from '../assets/hauler';
import { hasMoves, movesOf, Pose } from '../assets/moves';
import { JOINTS, type Joint } from '../assets/people';
import { HAUL, HAULER, HAULER_DEATH } from '../data/hauler';
import { clamp, lerp, makeRng } from '../sim/math';
import { PlainHauler, type FlyingLimb, type HaulerLook, type HaulerPose } from './haulerstage';
import { armAt, armTo, chestOf, head, Jolt, Legs, spine } from './motion';
import { Grip, seizePerson, shake } from './seizure';

const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
const smooth = (t: number) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };
const over = (t: number, a: number, b: number) => smooth((t - a) / (b - a));

// ---- what he does with his body, as numbers that flow into each other

/** Where everything above his hips goes. Arms are raise, spread, elbow, wrist, fingers and twist, see armAt(). */
interface Shape {
  spine: number[]; head: number[]; right: number[]; left: number[];
  /** Crouch, lean, gap between the feet, jaw, how hard the grown limbs reach ahead, and how much they thrash. */
  rest: number[];
  /** How far each part leaves his usual walk: back and head, right arm, left arm. */
  own: number[];
}
const PARTS = ['spine', 'head', 'right', 'left', 'rest', 'own'] as const;
const shape = (s: Partial<Shape>): Shape => ({ spine: [0.2, 0, 0], head: [-0.1, 0, 0], right: [0.3, 0.45, 0.7, 0.1, 0.5, 0], left: [0.25, 0.4, 0.6, 0.1, 0.4, 0], rest: [0.05, 0.12, 1.35, 0.1, 0, 0.25], own: [1, 1, 1], ...s });
const WALK = shape({ own: [0.35, 0.35, 0.35] });
/** Along through some shapes, each with the time it is reached. */
function along(t: number, keys: readonly (readonly [number, Shape])[]): Shape {
  let i = 0;
  while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
  const [t0, a] = keys[i], [t1, b] = keys[Math.min(i + 1, keys.length - 1)], k = t1 > t0 ? smooth((t - t0) / (t1 - t0)) : 1;
  return Object.fromEntries(PARTS.map((p) => [p, a[p].map((v, n) => lerp(v, b[p][n], k))])) as unknown as Shape;
}

const ROAR_DRAW = shape({ spine: [0.55, 0, 0], head: [0.5, 0, 0], right: [0.5, 0.35, 1.9, 0.6, 1.4, 0], left: [0.5, 0.35, 1.9, 0.6, 1.4, 0], rest: [0.16, 0.2, 1.7, 0, 0, 0.4] });
const ROAR = shape({ spine: [-0.42, 0, 0], head: [-0.6, 0, 0], right: [0.35, 1.25, 0.75, -0.5, 0.7, 0.2], left: [0.35, 1.25, 0.75, -0.5, 0.7, 0.2], rest: [0.1, -0.08, 1.8, 1, 0, 1] });
const SWING_BACK = shape({ spine: [0.05, -0.95, 0.12], head: [0, 0.75, 0], right: [0.9, 1.75, 0.65, -0.4, 0.8, 0], left: [1.0, 0.1, 1.2, 0, 0.8, 0], rest: [0.12, 0, 1.8, 0.6, 0.2, 0.7] });
const SWING_HIT = shape({ spine: [0.62, 0.75, -0.1], head: [-0.35, -0.5, 0], right: [1.35, -0.35, 0.18, 0.1, 0.5, 0], left: [0.9, 0.9, 0.7, 0, 0.7, 0], rest: [0.2, 0.35, 1.9, 1, 1, 0.5] });
const SWING_OVER = shape({ spine: [0.78, 1.0, -0.15], head: [-0.4, -0.7, 0], right: [0.75, -0.6, 0.6, 0.2, 0.5, 0], left: [0.2, 1.1, 0.6, 0, 0.6, 0], rest: [0.22, 0.32, 1.8, 0.4, 0.5, 0.4] });
const GRAB = shape({ spine: [0.3, 0.25, 0.1], head: [0.45, 0.2, 0.1], right: [0.9, 0.0, 1.7, 0.2, 1.6, 0], left: [0.3, 0.75, 0.9, 0, 0.8, 0], rest: [0.12, 0.1, 1.5, 0.35, 0, 0.6] });
const HEAVE = shape({ spine: [0.42, 0.45, 0.16], head: [0.35, 0.3, 0.2], right: [0.9, 0.0, 1.7, 0.2, 1.6, 0], left: [0.4, 1.0, 1.0, 0, 1.4, 0], rest: [0.17, 0.12, 1.7, 0.95, 0, 1] });
const RIPPED = shape({ spine: [-0.22, -0.65, -0.12], head: [-0.25, 0.5, 0], right: [0.7, 1.55, 0.5, 0, 1.7, 0], left: [0.7, 0.35, 0.9, 0, 0.7, 0], rest: [0.08, -0.05, 1.7, 1, 0, 0.8] });
const COCKED = shape({ spine: [-0.32, -0.85, -0.1], head: [0.1, 0.75, 0], right: [2.35, 0.75, 1.5, -0.4, 1.7, 0], left: [1.35, 0.25, 0.35, -0.3, 0.3, 0], rest: [0.12, -0.08, 1.8, 0.5, 0, 0.5] });
const THROWN = shape({ spine: [0.72, 0.65, 0.1], head: [-0.4, -0.45, 0], right: [1.35, -0.1, 0.12, 0.3, 0.4, 0], left: [-0.4, 0.6, 0.8, 0, 0.6, 0], rest: [0.2, 0.35, 1.8, 0.8, 0.3, 0.4] });
const CLENCH = shape({ spine: [0.95, 0, 0], head: [0.6, 0, 0], right: [0.95, -0.15, 2.05, 0.7, 1.7, -0.3], left: [0.95, -0.15, 2.05, 0.7, 1.7, -0.3], rest: [0.30, 0.3, 1.9, 0.2, 0, 1] });
const STRAIN = shape({ spine: [0.55, 0, 0], head: [-0.35, 0, 0], right: [0.5, 0.85, 1.7, 0.5, 1.7, 0], left: [0.5, 0.85, 1.7, 0.5, 1.7, 0], rest: [0.34, 0.15, 2.0, 0.9, 0, 1] });
const BLOWN = shape({ spine: [-0.5, 0, 0], head: [-0.75, 0, 0], right: [0.2, 1.5, 0.15, -0.6, 0.1, 0], left: [0.2, 1.5, 0.15, -0.6, 0.1, 0], rest: [0.20, -0.1, 2.0, 1, 0, 1] });
const SPENT = shape({ spine: [0.85, 0.1, 0.1], head: [0.55, 0, 0.1], right: [0.75, 0.15, 0.15, 0.2, 0.3, 0], left: [0.7, 0.15, 0.2, 0.2, 0.3, 0], rest: [0.24, 0.25, 1.8, 0.5, 0, 0.1] });
const LOWERED = shape({ spine: [0.75, 0.1, 0], head: [-0.65, 0, 0], right: [-0.5, 0.75, 1.2, 0, 1.4, 0], left: [-0.5, 0.75, 1.2, 0, 1.4, 0], rest: [0.24, 0.35, 1.7, 0.9, 0.6, 0.8] });
const RUNNING = shape({ spine: [0.62, 0, 0], head: [-0.6, 0, 0], right: [1.15, 0.55, 0.75, -0.3, 0.3, 0], left: [1.15, 0.55, 0.75, -0.3, 0.3, 0], rest: [0.14, 0.5, 1.4, 1, 1, 0.9], own: [1, 0.55, 0.55] });
const BRAKES = shape({ spine: [-0.2, 0.3, 0], head: [-0.05, -0.3, 0], right: [0.5, 1.2, 0.6, 0, 0.5, 0], left: [0.6, 1.1, 0.6, 0, 0.5, 0], rest: [0.24, -0.35, 1.8, 0.5, 0, 0.5] });
const CRASHED = shape({ spine: [-0.65, 0.2, 0.2], head: [-0.7, 0.3, 0.3], right: [0.8, 1.35, 0.4, 0, 0.2, 0], left: [0.6, 1.4, 0.5, 0, 0.2, 0], rest: [0.16, -0.45, 2.0, 0.9, 0, 1] });
const DAZED = shape({ spine: [0.7, 0.1, 0.28], head: [0.55, 0.1, 0.4], right: [0.55, 0.1, 0.3, 0.2, 0.2, 0], left: [1.5, 0.1, 2.1, 0.3, 0.5, 0], rest: [0.2, 0.15, 1.9, 0.6, 0, 0.15] });
const FALLING = shape({ spine: [0.2, 0, 0], head: [0.35, 0, 0], right: [2.6, 0.55, 0.5, -0.3, 0.3, 0], left: [2.6, 0.55, 0.5, -0.3, 0.3, 0], rest: [0, 0.1, 1.5, 1, 0, 1] });
const LANDED = shape({ spine: [1.05, -0.25, 0], head: [0.1, 0.2, 0], right: [1.35, 0.1, 0.1, 0.1, 1.7, 0], left: [-0.6, 0.9, 0.5, 0, 0.8, 0], rest: [0.45, 0.35, 2.2, 0.1, 0, 0.7] });
const STAGGER = shape({ spine: [0.5, 0.35, 0.25], head: [0.2, -0.3, 0.3], right: [0.95, -0.1, 1.9, 0.4, 1.2, 0], left: [0.4, 0.8, 0.7, 0, 0.5, 0], rest: [0.2, 0.15, 1.8, 0.8, 0, 0.7] });
const SWELLING = shape({ spine: [-0.35, 0, 0], head: [-0.75, 0, 0], right: [0.15, 1.15, 0.7, -0.5, 0.2, 0], left: [0.15, 1.15, 0.7, -0.5, 0.2, 0], rest: [0, 0, 1.4, 1, 0, 1] });
const BURIED = shape({ spine: [0.6, 0.1, 0.1], head: [0.3, 0.1, 0.2], right: [0.9, 0.7, 0.9, 0.3, 0.3, 0], left: [0.9, 0.8, 0.9, 0.3, 0.3, 0], rest: [0, 0, 1.4, 0.7, 0, 1] });
const HEAPED = shape({ spine: [1.05, 0.15, 0.15], head: [0.6, 0.4, 0.3], right: [1.3, 0.6, 0.5, 0.3, 0.2, 0], left: [1.2, 0.8, 0.6, 0.3, 0.2, 0], rest: [0, 0, 1.4, 0.6, 0, 0] });

/** What he is doing now, and how quickly he gets there: the share left after a second is e to the minus that. */
function doing(b: HaulerPose, time: number): [Shape, number] {
  const { t, phase } = b;
  if (b.dead >= 0) {
    const { kneels, erupts, falls } = HAULER_DEATH;
    return [along(b.dead, [[0, STAGGER], [kneels * 0.8, STAGGER], [kneels + 0.5, SWELLING], [lerp(kneels, erupts, 0.6), SWELLING], [erupts, BURIED], [falls, HEAPED]]), 9];
  }
  switch (b.act) {
    case 'enter':
      if (phase === 'windup') return [FALLING, 12];
      return phase === 'hit' ? [LANDED, 60] : [along(t, [[0, LANDED], [0.12, LANDED], [0.33, ROAR_DRAW], [0.42, ROAR], [0.8, ROAR], [1, WALK]]), 14];
    case 'swing':
      if (phase === 'windup') return [along(t, [[0, WALK], [0.6, SWING_BACK], [1, SWING_BACK]]), 13];
      return phase === 'hit' ? [SWING_HIT, 38] : [along(t, [[0, SWING_HIT], [0.25, SWING_OVER], [0.5, SWING_OVER], [1, WALK]]), 16];
    case 'throw':
      if (phase === 'windup') return [along(t, [[0, WALK], [0.25, GRAB], [0.35, GRAB], [HAULER.tears - 0.01, HEAVE], [HAULER.tears + 0.08, RIPPED], [0.86, COCKED], [1, COCKED]]), t > HAULER.tears ? 22 : 14];
      return phase === 'hit' ? [THROWN, 26] : [along(t, [[0, THROWN], [0.3, THROWN], [1, WALK]]), 14];
    case 'burst':
      if (phase === 'windup') return [along(t, [[0, WALK], [0.18, CLENCH], [0.5, CLENCH], [0.75, STRAIN], [1, STRAIN]]), 11];
      return phase === 'hit' ? [BLOWN, 45] : [along(t, [[0, BLOWN], [0.25, BLOWN], [0.5, SPENT], [0.75, SPENT], [1, WALK]]), 11];
    case 'roar': return phase === 'windup' ? [ROAR_DRAW, 13] : phase === 'hit' ? [ROAR, 20] : [along(t, [[0, ROAR], [1, WALK]]), 12];
    case 'charge': return phase === 'windup' ? [along(t, [[0, WALK], [0.35, ROAR], [0.7, LOWERED], [1, LOWERED]]), 13] : phase === 'hit' ? [RUNNING, 11] : [along(t, [[0, BRAKES], [0.5, BRAKES], [1, WALK]]), 13];
    case 'reel': {
      if (phase === 'windup') return [CRASHED, 40];
      const s = along(t, phase === 'hit' ? [[0, CRASHED], [0.25, CRASHED], [0.5, DAZED], [1, DAZED]] : [[0, DAZED], [1, WALK]]), k = phase === 'hit' ? 1 : 1 - t;
      return [{ ...s, spine: [s.spine[0], s.spine[1], s.spine[2] * Math.cos(time * 4.2)], head: [s.head[0], s.head[1], s.head[2] * Math.sin(time * 4.2 + 1) * k] }, 12];
    }
    default: return [WALK, 8];
  }
}

// ---- the limbs that grow on him

interface Sprout extends Spot { kind: LimbKind; size: number; seed: number; /** 0 not there, 1 full grown. */ grow: number; /** Seconds until it starts to come out. */ wait: number; /** Seconds it stays, for one that sprouts now and then. */ stays: number; name: string }
interface Lying { kind: LimbKind; seed: number; at: THREE.Vector3; turn: THREE.Quaternion; glow: number; age: number }
/** One bit of a stream of acid. Each hangs on to the one before it until they are near the ground. */
interface Drop { x: number; y: number; z: number; vx: number; vy: number; vz: number; size: number; live: boolean; before: Drop | null; born: number; /** Its number, and whether the one after hangs on to it. */ slot: number; led: boolean }

/** How far from its torn end a limb is held, metres of a small man. */
const HELD = 0.27;
const KNEEL_THIGH = 0.12, DROPS = 900, SIDES = 6, LIES = 15, MOST_LYING = 26, GLOWS = 1.35;
/** The order he tears them off in: those his right hand can reach. */
const TEARS = ['gut', 'rib', 'hip', 'top'] as const;
const LEFT_ARM: Joint[] = ['clavL', 'armL', 'foreL', 'handL', 'gripL'], RIGHT_ARM: Joint[] = ['clavR', 'armR', 'foreR', 'handR', 'gripR'], BACK: Joint[] = ['spine', 'chest', 'neck', 'head'];
const legs = new Legs(), main = new Pose();
const p1 = V(), p2 = V(), p3 = V(), p4 = V(), q1 = Q(), q2 = Q(), e1 = new THREE.Euler(), m1 = new THREE.Matrix4(), size1 = V(), UP = new THREE.Vector3(0, 1, 0);
const X = new THREE.Vector3(1, 0, 0);

/** Points z along `way`, with its back as far up as it goes, then rolled. */
function toward(out: THREE.Quaternion, way: THREE.Vector3, roll: number): THREE.Quaternion {
  const z = p3.copy(way).normalize(), x = p4.crossVectors(UP, z);
  if (x.lengthSq() < 1e-4) x.set(1, 0, 0);
  x.normalize();
  return out.setFromRotationMatrix(m1.makeBasis(x, V().crossVectors(z, x), z)).multiply(q2.setFromAxisAngle(z.set(0, 0, 1), roll));
}

class RealHauler implements HaulerLook {
  readonly root = new THREE.Group();
  private readonly skin = haulerSkin();
  private readonly man = new Trucker(this.skin);
  private readonly limbs = new Limbs(this.skin);
  private readonly now: Shape = shape({ ...WALK, own: [...WALK.own] });
  private readonly rng = makeRng(4711);
  private readonly was = Object.fromEntries(JOINTS.map((j) => [j, Q()])) as Record<Joint, THREE.Quaternion>;
  private readonly grown: Sprout[];
  private readonly sites: Sprout[];
  private readonly grip = new Grip();
  private readonly jolt = new Jolt();
  /** Where limbs broke through his skin in the last frame, for whoever draws the blood. */
  readonly popped: THREE.Vector3[] = [];
  private walk = '';
  /** Where in the recorded walk its left foot lands. */
  private lands = 0;
  private kneel = 0;
  private air = 0;
  private heap = 0;
  private hurt = 0;
  private nextSprout = 4;
  /** The limb he is tearing off or holds. */
  private torn: Sprout | null = null;
  private held: { kind: LimbKind; seed: number; size: number } | null = null;
  private tears = 0;
  private wasThrow = '';
  /** Glowing limbs still on him, in the order they will leave in. */
  private ways: { kind: LimbKind; seed: number; delay: number }[] = [];
  private leaving: { kind: LimbKind; seed: number }[] = [];
  private grew = 0;
  private readonly flying = new Map<number, { kind: LimbKind; seed: number; glow: boolean; at: THREE.Vector3; turn: THREE.Quaternion }>();
  private readonly lying: Lying[] = [];
  private readonly drops: Drop[] = Array.from({ length: DROPS }, (_, slot) => ({ slot, led: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 0, live: false, before: null, born: 0 }));
  private readonly last: (Drop | null)[] = [];
  /** Loose drops, and the streams they hang together in: a ring of corners round each, joined to the one before. */
  private readonly stream: THREE.InstancedMesh;
  private readonly skein = new THREE.BufferGeometry();
  private nextDrop = 0;
  private pose1: HaulerPose | null = null;
  private time = 0;
  private dt = 0;
  private done = false;

  constructor() {
    const kinds = makeRng(99), sprout = (s: Spot & Partial<Sprout>): Sprout => ({ ...s, kind: s.kind ?? LIMB_KINDS[Math.floor(kinds() * 3)], size: s.size ?? 0.7 + kinds() * 0.35, seed: kinds() * 10, grow: 0, wait: 0, stays: Infinity, name: s.name ?? '' });
    this.grown = this.man.grown.map((g) => ({ ...sprout(g), grow: 1 }));
    this.sites = this.man.sites.map((s) => sprout(s));
    this.root.add(this.man.root, this.limbs.root);
    const g = new THREE.SphereGeometry(1, 7, 6);
    const wet = new THREE.MeshStandardMaterial({ color: 0x33460a, emissive: 0x4d7a06, emissiveIntensity: 0.09, roughness: 0.04, side: THREE.DoubleSide, transparent: true, opacity: 0.88 });
    this.stream = new THREE.InstancedMesh(g, wet, DROPS);
    this.stream.frustumCulled = false; this.stream.count = 0;
    for (const n of ['position', 'normal']) this.skein.setAttribute(n, new THREE.BufferAttribute(new Float32Array(DROPS * SIDES * 3), 3).setUsage(THREE.DynamicDrawUsage));
    this.skein.setIndex(new THREE.BufferAttribute(new Uint16Array(DROPS * SIDES * 6), 1).setUsage(THREE.DynamicDrawUsage));
    this.skein.setDrawRange(0, 0);
    const tubes = new THREE.Mesh(this.skein, wet);
    tubes.frustumCulled = false;
    this.root.add(this.stream, tubes);
    // One of each, so that they are on the graphics card before the fight.
    this.limbs.start(); for (const k of LIMB_KINDS) this.limbs.add(k, m1.makeScale(0.001, 0.001, 0.001), [0, 0, 0, 0], 1, 0, 0); this.limbs.end();
    if (!hasMoves) return;
    this.walk = movesOf('brute')[0] ?? movesOf('walker')[0] ?? '';
    let best = -9;
    for (let i = 0; this.walk && i < 48; i++) { const f = main.sample(this.walk, i / 48).swing('L'); if (f > best) { best = f; this.lands = i / 48 + 0.04; } }
  }

  // ---- each frame

  pose(dt: number, b: HaulerPose, time: number): void {
    const { man, skin, now } = this, p = man.person, { bones } = man, dead = b.dead >= 0;
    const ease = (rate: number) => 1 - Math.exp(-rate * dt);
    this.pose1 = b; this.dt = dt; this.popped.length = 0;
    skin.ice.value += (Number(b.frozen) - skin.ice.value) * ease(b.frozen ? 9 : 4);
    skin.burn.value += (Number(b.burning && !dead) - skin.burn.value) * ease(4);
    // Nothing on him moves while he is frozen.
    if (b.frozen && !dead) { man.root.position.set(b.x, b.y, b.z); return; }
    this.time += dt; skin.time.value = this.time;
    this.done = dead && b.dead > HAULER_DEATH.still + 0.5;
    if (this.done) return;
    const seized = this.grip.update(dt, b.electric && !dead);
    skin.shock.value = seized * (0.5 + 0.5 * shake(time * 18, 3));
    skin.blood.value += ((dead ? 0.95 : (1 - b.health) * 0.75) - skin.blood.value) * ease(2);
    const spasm = b.act === 'burst' && !dead ? (b.phase === 'windup' ? b.t : b.phase === 'hit' ? 1 : Math.max(0, 1 - b.t * 3)) : 0;
    const dying = dead ? over(b.dead, HAULER_DEATH.kneels, HAULER_DEATH.erupts) * (1 - over(b.dead, HAULER_DEATH.falls, HAULER_DEATH.still)) : 0;
    skin.charge.value = Math.max(spasm, dying * 0.45);
    skin.swell.value = Math.max(b.act === 'burst' && b.phase === 'windup' ? smooth(b.t * 1.3) : 0, dying);

    // Every number flows toward where it should be.
    const [to, rate] = doing(b, time), k = ease(rate);
    for (const part of PARTS) to[part].forEach((v, i) => { now[part][i] += (v - now[part][i]) * k; });
    if (b.hurt > this.hurt + 0.3) this.jolt.hit((this.rng() - 0.3) * b.hurt * 1.6, (this.rng() - 0.5) * b.hurt * 2.4, (this.rng() - 0.5) * b.hurt * 1.6);
    this.hurt = b.hurt; this.jolt.update(dt);

    man.root.position.set(b.x, b.y, b.z);
    man.root.rotation.set(0, b.heading, 0);
    this.stand(p, b, dt);
    this.upper(p, b, time, Math.max(spasm, dying));
    man.jaw.rotation.x = 0.06 + Math.max(0, now.rest[3]) * 0.55 + 0.04 * shake(time * 6, 40) + (now.rest[3] > 0.8 ? 0.07 * shake(time * 26, 41) : 0);
    seizePerson(p, seized * 0.85, time, 7);
    man.root.updateMatrixWorld(true);
    this.grow(dt, b);
    this.reach(p, b);
    bones.hips.updateMatrixWorld(true);
  }

  /** Hips and legs: walking, in the air, on his knees and in a heap. */
  private stand(p: Trucker['person'], b: HaulerPose, dt: number): void {
    const { bones, at } = this.man, [crouch, lean, wide] = this.now.rest, dead = b.dead >= 0, ease = (rate: number) => 1 - Math.exp(-rate * dt);
    const fast = clamp((b.speed - HAUL.walk) / (HAUL.run - HAUL.walk), 0, 1), rush = clamp((b.speed - HAUL.run) / (HAUL.charge.speed - HAUL.run), 0, 1), going = clamp(b.speed / HAUL.walk, 0, 1);
    const wave = b.gait * Math.PI * 2, weight = Math.abs(Math.cos(wave)) ** 6 * going * (1 - rush * 0.5);
    legs.pose(p, {
      way: 0, face: 0, step: b.gait, going, stride: lerp(HAULER.stride[0], HAULER.stride[1], fast) / S, ground: lerp(lerp(0.66, 0.5, fast), 0.4, rush), lift: lerp(lerp(0.13, 0.17, fast), 0.24, rush),
      crouch: clamp(crouch + weight * 0.035, 0, 0.5), lean: lean + fast * 0.12, wide: lerp(wide, 1.2, going * 0.6), lame: (1 - fast) * 0.25, lameSide: 'R', sway: 1.7 - rush, bow: 0.12 + crouch * 0.5,
    });
    const air = b.act === 'enter' && b.phase === 'windup' ? 1 : 0;
    this.air = air || this.air * (1 - ease(40));
    this.kneel = dead ? over(b.dead, HAULER_DEATH.kneels * 0.45, HAULER_DEATH.kneels) ** 2 : 0;
    this.heap = dead ? over(b.dead, HAULER_DEATH.erupts - 0.1, HAULER_DEATH.falls) ** 2 : 0;
    if (this.air > 0.01) {
      // Knees drawn up as he drops.
      this.leg('L', -1.0, 0.18, 1.35, 0.5, this.air); this.leg('R', -0.35, 0.2, 0.95, 0.6, this.air);
    }
    if (this.kneel <= 0) return;
    // One knee, then the other, and at last all of him over his folded legs.
    const { kneel, heap } = this, long = at.thighL.distanceTo(at.calfL), drop = at.thighL.y - at.hips.y;
    const second = over(b.dead, HAULER_DEATH.kneels * 0.75, HAULER_DEATH.kneels * 1.15);
    const tip = lerp(0.05, 0.75, heap), thigh = lerp(-KNEEL_THIGH, -1.35, heap);
    const y = lerp(long * Math.cos(KNEEL_THIGH) + 0.07 - drop, 0.30, heap);
    p1.set(at.hips.x + heap * 0.05, y, at.hips.z - heap * 0.05);
    bones.hips.position.lerp(p1, kneel);
    p.turn('hips', q1.setFromEuler(e1.set(tip, 0, heap * 0.22)));
    bones.hips.quaternion.slerp(this.was.hips, 1 - kneel);
    this.leg('L', thigh - tip, 0.22, lerp(1.6, 2.35, heap), 0.9, kneel); this.leg('R', thigh - tip, 0.25, lerp(1.6, 2.35, heap), 0.9, Math.min(kneel, second));
  }
  /** One leg by its angles, blended over what it does by `k`. */
  private leg(side: 'L' | 'R', thigh: number, out: number, knee: number, toes: number, k: number): void {
    const { man } = this, set = (j: Joint, x: number, z = 0) => { const q = man.bones[j].quaternion; q1.copy(q); man.turn(j, q2.setFromEuler(e1.set(x, 0, z))); q.slerp(q1, 1 - k); };
    set(`thigh${side}`, thigh, side === 'L' ? out : -out); set(`calf${side}`, knee); set(`foot${side}`, toes);
  }

  /** Back, head and arms: the recorded walk, and what he does over it. */
  private upper(p: Trucker['person'], b: HaulerPose, time: number, spasm: number): void {
    const { now, was, jolt } = this, { bones } = this.man, all = [...BACK, ...RIGHT_ARM, ...LEFT_ARM], hips = was.hips.copy(bones.hips.quaternion), stood = p1.copy(bones.hips.position).clone();
    const wave = b.gait * Math.PI * 2, going = clamp(b.speed / HAUL.walk, 0, 1), breath = Math.sin(time * 2.1) * 0.03;
    if (this.walk) {
      const legsNow = (['thighL', 'calfL', 'footL', 'thighR', 'calfR', 'footR'] as const).map((j) => [j, bones[j].quaternion.clone()] as const);
      main.sample(this.walk, b.gait + this.lands).apply(p);
      bones.hips.quaternion.copy(hips); bones.hips.position.copy(stood);
      for (const [j, q] of legsNow) bones[j].quaternion.copy(q);
      p.turn('gripL', q1.setFromEuler(e1.set(0, 0, -0.5))); p.turn('gripR', q1.setFromEuler(e1.set(0, 0, 0.6)));
    } else { spine(p, 0.2, 0, 0); head(p, 0, 0, 0); armAt(p, 'L', 0.2, 0.3, 0.5, 0, 0.4); armAt(p, 'R', 0.2, 0.3, 0.5, 0, 0.4); }
    for (const j of all) was[j].copy(bones[j].quaternion);
    // Fits run through all of him before the limbs burst out.
    const j = (n: number) => shake(time * 21, n) * spasm * (0.35 + 0.65 * Math.abs(shake(time * 4.3, n + 60))), swing = Math.sin(wave) * going;
    const [sx, sy, sz] = now.spine, [hx, hy, hz] = now.head;
    spine(p, sx + breath + j(1) * 0.3 + jolt.now.x, sy + swing * 0.14 + j(2) * 0.34 + jolt.now.y, sz + Math.cos(wave) * 0.07 * going + j(3) * 0.26 + jolt.now.z);
    head(p, hx - breath + j(4) * 0.5 - jolt.now.x * 0.7 + 0.06 * shake(time * 1.7, 50), hy - swing * 0.12 + j(5) * 0.6 + 0.12 * shake(time * 0.9, 51), hz + j(6) * 0.5 + 0.10 * shake(time * 1.2, 52));
    const arm = (side: 'L' | 'R', a: number[], n: number) => {
      const s = side === 'L' ? -swing : swing, rush = b.act === 'charge' && b.phase === 'hit' ? 1 : 0;
      armAt(p, side, a[0] + s * lerp(0.28, 0.75, rush) + j(n) * 0.3, a[1] + breath + j(n + 1) * 0.25, a[2] + j(n + 2) * 0.35 + 0.08 * shake(time * 1.3, n + 70), a[3] + j(n + 3) * 0.4, a[4] + 0.15 * shake(time * 2.3, n + 71), a[5]);
    };
    arm('R', now.right, 10); arm('L', now.left, 20);
    const keep = (list: Joint[], k: number) => { for (const n of list) bones[n].quaternion.slerp(was[n], 1 - clamp(k, 0, 1)); };
    keep(BACK, now.own[0]); keep(RIGHT_ARM, now.own[1]); keep(LEFT_ARM, now.own[2]);
  }

  /** His right hand goes to the limb he is about to tear off. */
  private reach(p: Trucker['person'], b: HaulerPose): void {
    const { torn, man } = this;
    if (!torn || this.held || b.act !== 'throw' || b.phase !== 'windup') return;
    const k = over(b.t, 0.05, 0.3);
    if (k <= 0) return;
    for (const j of RIGHT_ARM) this.was[j].copy(man.bones[j].quaternion);
    chestOf(p);
    const grab = this.spot(torn, V(), Q(), b);
    p2.set(0, 0, HELD * torn.size * S).applyQuaternion(grab.turn).add(grab.at);
    man.root.worldToLocal(p2);
    armTo(p, 'R', p2, V().set(-0.8, -0.25, -0.35), Q().setFromEuler(e1.set(-1.3, 0.6, 0.4, 'YXZ')), 1.7);
    for (const j of RIGHT_ARM) man.bones[j].quaternion.slerp(this.was[j], 1 - k);
  }

  // ---- what grows on him

  private grow(dt: number, b: HaulerPose): void {
    const { grown, sites } = this, dead = b.dead >= 0;
    const doing = b.act === 'throw' ? `${b.phase}` : '';
    if (b.act === 'throw' && b.phase === 'windup' && (this.wasThrow !== 'windup' || b.t < 0.1) && !this.torn) {
      const ready = TEARS.map((_, i) => grown.find((g) => g.name === TEARS[(i + this.tears) % TEARS.length])!).filter(Boolean);
      this.torn = ready.find((g) => g.grow > 0.8) ?? ready.sort((a, c) => c.grow - a.grow)[0] ?? grown[0];
      this.tears++;
      // He waits for nothing: one that is still growing comes off too.
      this.torn.wait = 0;
    }
    if (this.torn && b.act === 'throw' && b.phase === 'windup' && b.t >= HAULER.tears && !this.held) {
      const { kind, seed, size } = this.torn;
      this.held = { kind, seed, size };
      this.torn.grow = 0; this.torn.wait = 1.1;
      this.torn.kind = LIMB_KINDS[Math.floor(this.rng() * 3)]; this.torn.seed = this.rng() * 10;
    }
    if (doing !== 'windup' && doing !== 'hit') { if (this.wasThrow === 'hit' && this.held) this.leaving.push(this.held); this.held = null; this.torn = null; }
    this.wasThrow = doing;
    for (const g of grown) { if ((g.wait -= dt) > 0) continue; g.grow = Math.min(1, g.grow + dt / (g === this.torn ? 0.35 : 1.5)); }

    // More of them stay as he gets weaker, and now and then one comes out of nowhere and shrivels again.
    if (!dead) {
      const stay = Math.floor((1 - b.health) * 16);
      this.nextSprout -= dt;
      if (this.nextSprout <= 0) { this.nextSprout = lerp(2.2, 0.9, 1 - b.health) + this.rng(); const s = sites[Math.floor(this.rng() * sites.length)]; if (s.grow <= 0) { s.stays = 2.5 + this.rng() * 2; s.grow = 0.01; this.popped.push(this.spot(s, V(), q2, b).at); } }
      sites.forEach((s, i) => {
        // Every fifth of them, so that they are spread over all of him.
        const nth = (i * 37) % sites.length, on = nth < stay || s.stays < Infinity && s.stays > 0 && s.grow > 0;
        s.stays -= dt;
        s.grow = clamp(s.grow + (on ? dt / 0.9 : -dt / 0.7), 0, 1);
        if (s.grow === 0) s.stays = Infinity;
      });
    } else {
      const { kneels, erupts } = HAULER_DEATH;
      sites.forEach((s, i) => {
        // Slowly at first, then everywhere at once.
        const nth = ((i * 37) % sites.length) / sites.length, from = lerp(kneels * 0.6, erupts - 0.35, Math.sqrt(nth));
        if (b.dead > from && s.grow <= 0) this.popped.push(this.spot(s, V(), q2, b).at);
        if (b.dead > from) s.grow = Math.min(1, s.grow + dt / 0.42);
      });
      for (const g of grown) { g.wait = 0; }
    }

    // The ones that are about to leave.
    if (b.act === 'burst' && b.phase === 'windup' && !dead) {
      if (this.ways.length !== b.ways.length) this.ways = b.ways.map((_, i) => ({ kind: LIMB_KINDS[(i * 2 + Math.floor(this.rng() * 2)) % 3], seed: this.rng() * 10, delay: 0.1 + this.rng() * 0.38 }));
      this.grew = b.t;
    } else if (this.ways.length) { if (b.act === 'burst') this.leaving = this.ways; this.ways = []; this.grew = 0; }
    this.pour(dt, b);
  }

  /** Where a limb on him is now, its torn end and its turn. */
  private spot(s: Sprout, at: THREE.Vector3, turn: THREE.Quaternion, b: HaulerPose): { at: THREE.Vector3; turn: THREE.Quaternion } {
    const { man, now } = this, bone = man.bones[s.bone], reach = b.dead < 0 ? clamp(now.rest[4], 0, 1) : 0, wild = now.rest[5];
    at.copy(s.at).sub(man.at[s.bone]).applyMatrix4(bone.matrixWorld);
    const way = p1.copy(s.way).applyQuaternion(bone.getWorldQuaternion(q1)), t = this.time;
    // They grope about, each at its own pace.
    way.x += (0.22 * shake(t * (1.1 + wild * 5), s.seed) + 0.10 * shake(t * 3.1, s.seed + 5)) * (0.4 + wild); way.y += 0.24 * shake(t * (1 + wild * 5), s.seed + 1) * (0.4 + wild); way.z += 0.22 * shake(t * (1.2 + wild * 5), s.seed + 2) * (0.4 + wild);
    way.x += Math.sin(b.heading) * reach * 0.9; way.z += Math.cos(b.heading) * reach * 0.9;
    way.normalize();
    // None of them goes into the ground.
    const long = 0.7 * S * s.size, low = (0.1 - at.y) / long;
    if (way.y < low) { const flat = Math.hypot(way.x, way.z) || 1, y = clamp(low, -1, 0.9), k = Math.sqrt(1 - y * y) / flat; way.set(way.x * k, y, way.z * k); }
    // Elbows bend so that hands claw forward and down.
    const back = p2.set(Math.sin(b.heading), -0.7, Math.cos(b.heading)); back.addScaledVector(way, -back.dot(way)).normalize();
    const z = V().copy(way);
    turn.setFromRotationMatrix(m1.makeBasis(p3.crossVectors(back, z).normalize(), back, z)).multiply(q2.setFromAxisAngle(p4.set(0, 0, 1), (s.seed % 1 - 0.5) * 1.3 + 0.3 * shake(t * 0.8, s.seed + 9)));
    return { at, turn };
  }
  /** How a living limb is bent: it gropes, and its fingers work. */
  private bend(kind: LimbKind, seed: number, wild: number, still = 0): Bend {
    const t = this.time * (1 - still), way = kind === 'leg' ? -1 : 1, w = 0.35 + wild * 0.65, sp = 0.8 + wild * 3.2;
    return [way * (0.95 + 0.6 * w * shake(t * sp, seed + 11)), 0.45 * w * shake(t * sp * 1.3, seed + 12) * (kind === 'leg' ? 0.5 : 1), kind === 'leg' ? 0.2 * shake(t * 2, seed) : 0.45 + 0.6 * shake(t * sp * 1.6, seed + 13), 0.3 * w * shake(t * sp, seed + 14)];
  }

  // ---- what flies, and drawing all of them

  fly(flying: readonly FlyingLimb[]): void {
    const b = this.pose1;
    if (!b || this.done) return;
    const { limbs, time } = this, at = V(), turn = Q(), wild = clamp(this.now.rest[5], 0, 1);
    limbs.start();
    const put = (kind: LimbKind, size: number, grow: number, bend: Bend, glow: number, blood: number, seed: number, veins = 0) => {
      // It pushes out thin and long, then fills up, and springs a little as it gets there.
      const g = smooth(grow), pop = 1 + 0.22 * Math.sin(grow * Math.PI) * grow, fat = Math.min(1, 0.45 + g * 0.6) * size * S;
      limbs.add(kind, m1.compose(at, turn, size1.set(fat, fat, Math.max(0.05, Math.min(1.1, g * pop)) * size * S)), bend, glow, blood, seed, veins);
    };
    const dying = b.dead >= 0 ? over(b.dead, HAULER_DEATH.kneels, HAULER_DEATH.erupts) : 0, calm = b.dead >= 0 ? over(b.dead, HAULER_DEATH.falls, HAULER_DEATH.still) : 0;
    const spasm = this.skin.charge.value, pulse = (s: number) => 0.5 + 0.5 * Math.sin(time * 17 + s * 7);
    for (const s of [...this.grown, ...this.sites]) {
      if (s.grow <= 0.01) continue;
      this.spot(s, at, turn, b);
      let long = 1;
      if (s === this.torn && !this.held && b.act === 'throw') {
        // Skin and sinew give a little before they tear.
        const pull = over(b.t, 0.35, HAULER.tears);
        long = 1 + pull * 0.16; at.addScaledVector(p1.set(0, 0, 1).applyQuaternion(turn), pull * 0.16);
        at.x += shake(time * 24, 1) * 0.05 * pull; at.y += shake(time * 24, 2) * 0.05 * pull;
      }
      // Acid shows in their veins only. What glows all over is about to fly.
      const veins = b.dead >= 0 ? dying * (1 - calm) * 0.5 * pulse(s.seed) * (s.seed % 0.5 < 0.25 ? 1 : 0.15) : spasm * (0.4 + 0.6 * pulse(s.seed));
      put(s.kind, s.size * long, s.grow, this.bend(s.kind, s.seed, lerp(wild, 0, calm), calm), 0, 0.25 + (1 - s.grow) * 0.7 + (1 - b.health) * 0.35 + (s.seed % 1) * 0.3 * dying, s.seed, veins);
    }
    // All round him, each pointing the way it will go.
    this.ways.forEach((w, i) => {
      const grow = clamp((this.grew - w.delay) / 0.34, 0, 1), a = b.ways[i];
      if (grow <= 0 || a === undefined) return;
      this.launchFrom(a, b, at);
      const loose = (1 - grow) * 0.5 + 0.09 * spasm;
      p1.set(Math.sin(a) + shake(time * 19, w.seed) * loose, shake(time * 17, w.seed + 3) * loose, Math.cos(a) + shake(time * 18, w.seed + 6) * loose);
      toward(turn, p1, w.seed * 3);
      const lit = over(this.grew, w.delay, w.delay + 0.45), stiff = 1 - 0.8 * grow, bend = this.bend(w.kind, w.seed, 1);
      put(w.kind, 1, grow, [bend[0] * stiff, bend[1] * stiff, bend[2] * 0.4, bend[3] * stiff], lit * (GLOWS + 0.25 * pulse(w.seed)), (1 - grow) * 0.6, w.seed);
    });
    if (this.held) {
      const { bones, unfix } = this.man, h = this.held;
      bones.gripR.getWorldPosition(at);
      turn.copy(bones.handR.getWorldQuaternion(q1)).multiply(unfix.handR).multiply(q2.setFromAxisAngle(X, -0.5));
      at.addScaledVector(p1.set(0, 0, 1).applyQuaternion(turn), -HELD * S * h.size);
      const flop = 0.35 * Math.sin(time * 13);
      put(h.kind, h.size, 1, [(h.kind === 'leg' ? -1 : 1) * (0.5 + flop), flop, 0.4, 0], 0, 0.75, h.seed);
    }

    const there = new Set<number>();
    for (const l of flying) {
      there.add(l.id);
      let f = this.flying.get(l.id);
      if (!f) { const from = this.leaving.shift() ?? { kind: LIMB_KINDS[l.id % 3], seed: l.id % 10 }; this.flying.set(l.id, (f = { kind: from.kind, seed: from.seed, glow: l.glow, at: V(), turn: Q() })); }
      const half = this.limbs.middle[f.kind];
      if (l.glow) {
        // From where it sat on him to where it flies, in the first moments.
        const k = over(l.age, 0, 0.22);
        toward(f.turn, p1.set(Math.sin(l.heading), 0, Math.cos(l.heading)), f.seed * 3 + l.age * 2.2);
        this.launchFrom(l.heading, b, p2);
        f.at.set(l.x - Math.sin(l.heading) * half, lerp(p2.y, l.y, k), l.z - Math.cos(l.heading) * half);
      } else {
        // End over end about its middle.
        toward(f.turn, p1.set(Math.sin(l.heading), 0, Math.cos(l.heading)), 0).multiply(q2.setFromAxisAngle(X, l.spin));
        f.at.set(l.x, l.y, l.z).addScaledVector(p1.set(0, 0, 1).applyQuaternion(f.turn), -half);
        f.at.y = Math.max(f.at.y, 0.12);
      }
      at.copy(f.at); turn.copy(f.turn);
      const flop = Math.sin(this.time * 15 + f.seed) * 0.35, way = f.kind === 'leg' ? -1 : 1;
      put(f.kind, 1, 1, l.glow ? [way * 0.12, 0, 0.1, 0] : [way * (0.6 + flop), flop, 0.5, 0], l.glow ? GLOWS + 0.2 * pulse(f.seed) : 0, l.glow ? 0 : 0.7, f.seed);
    }
    for (const id of this.flying.keys()) if (!there.has(id) && this.flying.size > 40) this.flying.delete(id);

    for (let i = this.lying.length - 1; i >= 0; i--) {
      const l = this.lying[i];
      l.age += this.dt; l.glow = Math.max(0, l.glow - this.dt / 1.6);
      if (l.age > LIES + 2) { this.lying.splice(i, 1); continue; }
      at.copy(l.at); at.y -= over(l.age, LIES, LIES + 2) * 0.5; turn.copy(l.turn);
      // Its fingers go on for a moment.
      const twitch = Math.max(0, 1 - l.age / 2.5), way = l.kind === 'leg' ? -1 : 1;
      put(l.kind, 1, 1, [way * (0.5 + 0.2 * twitch * shake(this.time * 9, l.seed)), 0.15, 0.6 + 0.5 * twitch * shake(this.time * 13, l.seed + 1), 0.25], l.glow * GLOWS, 0.7, l.seed);
    }
    limbs.end();
  }

  /** Where the torn end of a glowing limb sits before it goes. */
  private launchFrom(heading: number, b: HaulerPose, out: THREE.Vector3): THREE.Vector3 {
    const { bones } = this.man, h = bones.spine.getWorldPosition(out), high = Math.sin(heading * 5) * 0.32;
    return out.set(lerp(b.x, h.x, 0.6) + Math.sin(heading) * 0.42, h.y + 0.12 + high, lerp(b.z, h.z, 0.6) + Math.cos(heading) * 0.42);
  }

  drop({ id, x, z, heading, glow }: { id?: number; x: number; z: number; heading: number; glow: boolean }): void {
    const f = id === undefined ? undefined : this.flying.get(id), kind = f?.kind ?? LIMB_KINDS[Math.floor(this.rng() * 3)];
    if (id !== undefined) this.flying.delete(id);
    const turn = toward(Q(), p1.set(Math.sin(heading), 0, Math.cos(heading)), (this.rng() - 0.5) * 1.2 + (this.rng() < 0.5 ? 1.5 : -1.5)), half = this.limbs.middle[kind];
    this.lying.push({ kind, seed: f?.seed ?? this.rng() * 10, at: V().set(x - Math.sin(heading) * half, 0.13, z - Math.cos(heading) * half), turn, glow: glow ? 1 : 0, age: 0 });
    if (this.lying.length > MOST_LYING) { const old = this.lying.find((l) => l.age < LIES); if (old) old.age = LIES; }
  }

  // ---- what runs out of him

  /** Acid pumps out of the holes in him, and falls. */
  private pour(dt: number, b: HaulerPose): void {
    const { man, drops } = this, dead = b.dead >= 0, strength = dead ? 1.5 * (1 - over(b.dead, HAULER_DEATH.falls, HAULER_DEATH.still)) : b.act === 'enter' && b.phase === 'windup' ? 0.4 : 0.8 + (1 - b.health) * 0.6 + this.skin.charge.value * 0.9;
    man.holes.forEach((h, i) => {
      // Each has its own pulse, like a heart that is still beating.
      const beat = Math.max(0, 0.25 + 0.75 * Math.sin(this.time * 4.6 + i * 1.7)) * Math.min(1, strength);
      if (beat < 0.12) { this.last[i] = null; return; }
      const bone = man.bones[h.bone], out = p2.copy(h.way).applyQuaternion(bone.getWorldQuaternion(q1)), t = this.time, many = Math.max(1, Math.round(dt * 60));
      p1.copy(h.at).sub(man.at[h.bone]).applyMatrix4(bone.matrixWorld);
      const carried = b.act === 'enter' ? 0 : b.speed * 0.8, v = (0.35 + 1.9 * beat) * (0.85 + 0.15 * strength);
      for (let n = 0; n < many; n++) {
        const d = drops[this.nextDrop = (this.nextDrop + 1) % DROPS], back = (n / many) * dt;
        Object.assign(d, {
          vx: out.x * v + Math.sin(b.heading) * carried + 0.16 * shake(t * 9, i), vy: out.y * v + 0.35 + 0.2 * shake(t * 7, i + 20), vz: out.z * v + Math.cos(b.heading) * carried + 0.16 * shake(t * 8, i + 40),
          size: (0.007 + 0.019 * beat) * (0.8 + 0.4 * strength) * (0.45 + 0.8 * Math.abs(shake((t - back) * 9, i + 60))), live: true, before: shake((t - back) * 7, i + 80) > -0.45 ? this.last[i] ?? null : null, born: t - back,
        });
        d.x = p1.x + d.vx * back; d.y = p1.y + d.vy * back; d.z = p1.z + d.vz * back;
        this.last[i] = d;
      }
    });
    let n = 0;
    for (const d of drops) {
      if (!d.live) continue;
      d.vy -= 11 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
      if (d.y < 0.02) d.live = false;
    }
    // A stream thins out as it stretches, and falls apart over the ground.
    const holds = (d: Drop, to: Drop | null): to is Drop => !!to && to.live && to.born <= d.born && d.born - to.born < 0.08 && Math.abs(to.y - d.y) + Math.abs(to.x - d.x) + Math.abs(to.z - d.z) < 0.9 && d.y > 1.0 + 0.8 * Math.sin(d.born * 31);
    const corners = this.skein.attributes.position.array as Float32Array, normals = this.skein.attributes.normal.array as Float32Array, index = this.skein.index!.array as Uint16Array;
    let drawn = 0;
    for (const d of drops) d.led = false;
    for (const d of drops) if (d.live && holds(d, d.before)) d.before.led = true;
    for (const d of drops) {
      if (!d.live) continue;
      const to = holds(d, d.before) ? d.before : null, v = p1.set(d.vx, d.vy, d.vz);
      if (!to && !d.led) {
        const long = d.size * (1.3 + v.length() * 0.12);
        this.stream.setMatrixAt(n++, m1.compose(p2.set(d.x, d.y, d.z), q1.setFromUnitVectors(UP, v.normalize()), size1.set(d.size * 0.8, long, d.size * 0.8)));
        continue;
      }
      if (to) v.set(d.x - to.x, d.y - to.y, d.z - to.z);
      const thick = d.size * (to && d.led ? clamp(1.2 - v.length() * (to ? 3 : 0), 0.3, 1.1) : 0.12);
      v.normalize();
      const u = p3.set(-v.y, v.x + 0.25 * v.z, -0.25 * v.y).normalize(), w = p4.crossVectors(v, u).normalize();
      u.crossVectors(w, v);
      for (let k = 0; k < SIDES; k++) {
        const a = (k / SIDES) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), at = (d.slot * SIDES + k) * 3, nx = u.x * c + w.x * s, ny = u.y * c + w.y * s, nz = u.z * c + w.z * s;
        corners[at] = d.x + nx * thick; corners[at + 1] = d.y + ny * thick; corners[at + 2] = d.z + nz * thick;
        normals[at] = nx; normals[at + 1] = ny; normals[at + 2] = nz;
        if (!to) continue;
        const a0 = d.slot * SIDES + k, a1 = d.slot * SIDES + (k + 1) % SIDES, b0 = to.slot * SIDES + k, b1 = to.slot * SIDES + (k + 1) % SIDES;
        index[drawn++] = a0; index[drawn++] = b0; index[drawn++] = a1; index[drawn++] = a1; index[drawn++] = b0; index[drawn++] = b1;
      }
    }
    this.skein.setDrawRange(0, drawn);
    this.skein.attributes.position.needsUpdate = this.skein.attributes.normal.needsUpdate = this.skein.index!.needsUpdate = true;
    this.stream.count = n; this.stream.instanceMatrix.needsUpdate = true;
  }

  // ---- where things are on him

  spouts(): THREE.Vector3[] { return this.man.holes.map((h) => V().copy(h.at).sub(this.man.at[h.bone]).applyMatrix4(this.man.bones[h.bone].matrixWorld)); }
  crown(): THREE.Vector3 { const v = this.man.bones.head.getWorldPosition(V()); v.y += 0.3 * S; return v; }
  foot(side: 'L' | 'R'): THREE.Vector3 { return this.man.bones[`foot${side}`].getWorldPosition(V()).setY(0); }
  hand(): THREE.Vector3 { return this.man.bones.handR.getWorldPosition(V()); }
  dispose(): void { this.man.dispose(); this.limbs.dispose(); this.stream.geometry.dispose(); this.skein.dispose(); (this.stream.material as THREE.Material).dispose(); this.stream.dispose(); }
}

/** The real one, or boxes in a copy of the game without the models. */
export const HaulerBody = function () { return haulerReady() ? new RealHauler() : new PlainHauler(); } as unknown as new () => HaulerLook;
