import * as THREE from 'three';
import { Attendant, ATTENDANT_BONES, ATTENDANT_OWN as OWN, ATTENDANT_SCALE as S, attendantReady, attendantSkin, Cage, type AttendantBone } from '../assets/attendant';
import { clip, hasMoves, movesOf, Pose } from '../assets/moves';
import { looksOf, Person } from '../assets/people';
import { ATTENDANT, ATTENDANT_DEATH as END, ATTENDANT_SCENE as SCENE, PROWL } from '../data/attendant';
import { angleDelta, clamp, lerp, makeRng } from '../sim/math';
import { PlainAttendant, type AttendantLook, type AttendantPose } from './attendantstage';
import { armAt, armTo, chestOf, head, Jolt, Legs, spine } from './motion';
import { Grip, shake } from './seizure';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion();
const smooth = (t: number) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };
const over = (t: number, a: number, b: number) => smooth((t - a) / (b - a));
/** Up from 0 at `at` and back down, `wide` seconds to each side. */
const bump = (t: number, at: number, wide: number) => { const k = clamp(1 - Math.abs(t - at) / wide, 0, 1); return k * k * (3 - 2 * k); };

// ---- what he does with his body, as numbers that flow into each other. Lengths are those of a man of 1.8 metres; he is drawn S times larger.

interface Shape {
  /** Height and place of his hips, then how far they are tipped, turned and rolled. */
  hips: number[];
  /** Back: bent, turned, rolled. */
  back: number[];
  /** Head: nod, turn, tilt, and how far his jaw hangs open. */
  head: number[];
  /** Where each wrist goes: out from the middle, up, ahead. On the ground these are measured from his shoulders. */
  right: number[]; left: number[];
  /** Fists: how far each hand is closed, and how far it is bent back at the wrist. */
  fists: number[];
  /** Feet: gap, how far back, how far off the ground each is, left and right. */
  feet: number[];
  /** How far each hand is on the ground and walks, right and left, and how far his knees are down. */
  walks: number[];
}
const PARTS = ['hips', 'back', 'head', 'right', 'left', 'fists', 'feet', 'walks'] as const;
/** On his knuckles, as the older one always stands. */
const KNUCKLES: Shape = { hips: [0.565, -0.24, 0.36, 0, 0], back: [0.40, 0, 0], head: [-0.62, 0, 0, 0.12], right: [0.50, 0.25, 0.10], left: [0.50, 0.25, 0.10], fists: [1.5, 0, 1.5, 0], feet: [0.27, -0.16, 0, 0], walks: [1, 1, 0] };
/** Brandon's has longer legs and shorter arms. He stands upright and stoops, with his arms hanging, and goes down on his knuckles only to run. */
const HULK: Shape = { hips: [0.84, -0.05, 0.14, 0, 0], back: [0.40, 0, 0], head: [-0.42, 0, 0, 0.12], right: [0.52, 0.66, 0.26], left: [0.52, 0.66, 0.26], fists: [0.9, 0, 0.9, 0], feet: [0.33, -0.04, 0, 0], walks: [0, 0, 0] };
const CHARGE: Shape = { hips: [0.62, -0.28, 0.72, 0, 0], back: [0.50, 0, 0], head: [-1.0, 0, 0, 0.35], right: [0.44, 0.17, 0.10], left: [0.44, 0.17, 0.10], fists: [1.5, 0, 1.5, 0], feet: [0.30, -0.20, 0, 0], walks: [1, 1, 0] };
const STAND = OWN ? HULK : KNUCKLES;
/** What follows was written for the older one. This makes it fit the legs and arms of Brandon's. */
function fitted(s: Shape): Shape {
  const [x, , knees] = s.walks, [hips, back, pitch, yaw, roll] = s.hips, low = !knees && Math.max(s.right[1], s.left[1]) < 0.35, free = (arm: number[], planted: number) => (planted && !knees ? [0.56, 0.62, arm[2] + 0.05] : arm);
  return { ...s, hips: [knees ? hips * 1.4 : low || hips < 0.36 ? hips * 1.04 : Math.min(0.84, hips * 1.27), back, pitch + (low ? 0.2 : 0), yaw, roll], right: free(s.right, x), left: free(s.left, s.walks[1]), feet: [s.feet[0] * 1.2, ...s.feet.slice(1)], walks: [0, 0, knees] };
}
const shape = (s: Partial<Shape>): Shape => (OWN ? fitted({ ...KNUCKLES, ...s }) : { ...KNUCKLES, ...s });
function between(a: Shape, b: Shape, k: number): Shape { return Object.fromEntries(PARTS.map((p) => [p, a[p].map((v, n) => lerp(v, b[p][n], k))])) as unknown as Shape; }
/** Along through some shapes, each with the time it is reached. */
function along(t: number, keys: readonly (readonly [number, Shape])[]): Shape {
  let i = 0;
  while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
  const [t0, a] = keys[i], [t1, b] = keys[Math.min(i + 1, keys.length - 1)];
  return between(a, b, t1 > t0 ? smooth((t - t0) / (t1 - t0)) : 1);
}
/** The same with his other hand. */
const mirror = (s: Shape): Shape => ({
  hips: [s.hips[0], s.hips[1], s.hips[2], -s.hips[3], -s.hips[4]], back: [s.back[0], -s.back[1], -s.back[2]], head: [s.head[0], -s.head[1], -s.head[2], s.head[3]],
  right: s.left, left: s.right, fists: [s.fists[2], s.fists[3], s.fists[0], s.fists[1]], feet: [s.feet[0], s.feet[1], s.feet[3], s.feet[2]], walks: [s.walks[1], s.walks[0], s.walks[2]],
});

const SWIPE_BACK = shape({ hips: [0.60, -0.26, 0.26, -0.35, 0], back: [0.18, -0.75, 0.10], head: [-0.45, 0.85, 0, 0.5], right: [1.12, 1.05, -0.25], left: [0.52, 0.25, 0.12], fists: [0.7, -0.3, 1.5, 0], walks: [0, 1, 0] });
const SWIPE_ACROSS = shape({ hips: [0.54, -0.16, 0.42, 0.10, 0], back: [0.50, 0.15, 0], head: [-0.65, -0.05, 0, 1], right: [0.62, 0.52, 1.12], left: [0.55, 0.25, 0.0], fists: [0.5, 0.1, 1.5, 0], walks: [0, 1, 0] });
const SWIPE_DONE = shape({ hips: [0.53, -0.16, 0.45, 0.40, 0], back: [0.55, 0.80, -0.12], head: [-0.60, -0.75, 0, 0.7], right: [-0.62, 0.42, 0.78], left: [0.56, 0.25, -0.05], fists: [0.6, 0.2, 1.5, 0], walks: [0, 1, 0] });
const REAR = shape({ hips: [0.69, -0.16, -0.12, 0, 0], back: [-0.28, 0, 0], head: [0.10, 0, 0, 0.8], right: [0.17, 2.28, -0.08], left: [0.17, 2.28, -0.08], fists: [1.9, -0.2, 1.9, -0.2], feet: [0.30, -0.10, 0, 0], walks: [0, 0, 0] });
const SMASH = shape({ hips: [0.52, -0.24, 0.62, 0, 0], back: [0.50, 0, 0], head: [-0.70, 0, 0, 1], right: [0.19, 0.17, 0.80], left: [0.19, 0.17, 0.80], fists: [1.9, 0.1, 1.9, 0.1], feet: [0.34, -0.20, 0, 0], walks: [0, 0, 0] });
const CROUCH = shape({ hips: [0.37, -0.24, 0.62, 0, 0], back: [0.62, 0, 0], head: [-0.95, 0, 0, 0.2], right: [0.80, 0.42, -0.55], left: [0.80, 0.42, -0.55], fists: [1.8, 0, 1.8, 0], feet: [0.30, -0.18, 0, 0], walks: [0, 0, 0] });
const SPRING = shape({ hips: [0.70, -0.10, 0.10, 0, 0], back: [-0.20, 0, 0], head: [-0.45, 0, 0, 1], right: [0.55, 2.1, 0.45], left: [0.55, 2.1, 0.45], fists: [0.6, -0.3, 0.6, -0.3], feet: [0.20, -0.42, 0.02, 0.10], walks: [0, 0, 0] });
const SAIL = shape({ hips: [0.72, -0.10, 0.25, 0, 0], back: [0.10, 0, 0], head: [-0.20, 0, 0, 0.8], right: [0.85, 1.75, 0.20], left: [0.85, 1.75, 0.20], fists: [0.8, 0, 0.8, 0], feet: [0.32, 0.12, 0.42, 0.30], walks: [0, 0, 0] });
const DIVE = shape({ hips: [0.72, -0.12, 0.12, 0, 0], back: [-0.15, 0, 0], head: [0.25, 0, 0, 1], right: [0.17, 2.25, -0.05], left: [0.17, 2.25, -0.05], fists: [1.9, 0, 1.9, 0], feet: [0.34, 0.08, 0.30, 0.22], walks: [0, 0, 0] });
const LANDED = shape({ hips: [0.34, -0.22, 0.75, 0, 0], back: [0.70, 0, 0], head: [-0.55, 0, 0, 0.9], right: [0.42, 0.20, 0.74], left: [0.42, 0.20, 0.74], fists: [1.9, 0.1, 1.9, 0.1], feet: [0.42, -0.08, 0, 0], walks: [0, 0, 0] });
const DRAW = shape({ hips: [0.46, -0.26, 0.55, 0, 0], back: [0.60, 0, 0], head: [0.25, 0, 0, 0], right: [0.42, 0.62, 0.42], left: [0.42, 0.62, 0.42], fists: [1.9, 0.4, 1.9, 0.4], walks: [0, 0, 0] });
const HOWL = shape({ hips: [0.66, -0.12, -0.05, 0, 0], back: [-0.40, 0, 0], head: [-0.80, 0, 0, 1], right: [1.22, 0.92, 0.16], left: [1.22, 0.92, 0.16], fists: [0.5, -0.4, 0.5, -0.4], feet: [0.36, -0.10, 0, 0], walks: [0, 0, 0] });
const TUCK = shape({ hips: [0.42, -0.10, 0.85, 0, 0], back: [1.10, 0, 0], head: [0.55, 0, 0, 0], right: [0.36, 0.30, 0.42], left: [0.36, 0.30, 0.42], fists: [1.9, 0.5, 1.9, 0.5], feet: [0.20, 0.06, 0, 0], walks: [0, 0, 0] });
const BALL = shape({ hips: [0.44, -0.08, 0.70, 0, 0], back: [1.95, 0, 0], head: [1.35, 0, 0, 0], right: [0.24, 0.34, 0.42], left: [0.24, 0.30, 0.48], fists: [1.9, 0.7, 1.9, 0.7], feet: [0.19, 0.20, 0.10, 0.12], walks: [0, 0, 0] });
const SPRAWL = shape({ hips: [0.34, -0.34, -0.30, 0, 0.12], back: [0.10, 0.2, 0.2], head: [-0.4, 0.3, 0.3, 1], right: [0.95, 0.30, -0.45], left: [1.05, 0.75, 0.25], fists: [0.4, -0.6, 0.6, 0], feet: [0.36, 0.22, 0, 0.12], walks: [0, 0, 0] });
const DAZED = shape({ hips: [0.40, -0.32, 0.12, 0, 0], back: [0.55, 0, 0.22], head: [0.15, 0, 0.4, 0.7], right: [0.55, 0.24, 0.42], left: [0.30, 1.28, 0.62], fists: [1.2, 0, 0.8, 0], feet: [0.36, 0.02, 0, 0], walks: [0, 0, 0] });
const STOOP = shape({ hips: [0.46, -0.20, 0.62, 0, 0], back: [0.62, 0, 0], head: [-0.55, 0, 0, 0.4], right: [0.50, 0.30, 0.75], left: [0.50, 0.30, 0.75], fists: [0.7, -0.2, 0.7, -0.2], feet: [0.32, -0.10, 0, 0], walks: [0, 0, 0] });
const HOIST = shape({ hips: [0.66, -0.08, -0.02, 0, 0], back: [-0.22, 0, 0], head: [-0.25, 0, 0, 1], right: [0.45, 1.75, 0.05], left: [0.45, 1.75, 0.05], fists: [0.4, -0.8, 0.4, -0.8], feet: [0.32, -0.12, 0, 0], walks: [0, 0, 0] });
const HURLED = shape({ hips: [0.55, -0.06, 0.55, 0, 0], back: [0.52, 0, 0], head: [-0.55, 0, 0, 1], right: [0.42, 0.95, 1.15], left: [0.42, 0.95, 1.15], fists: [0.3, 0.2, 0.3, 0.2], feet: [0.30, -0.22, 0, 0], walks: [0, 0, 0] });
/** As he changes: down on his hands and knees. A man's shoulders are lower, so his back is flatter. */
const FOURS: Shape = ({ ...KNUCKLES, hips: [0.47, -0.30, 0.95, 0, 0], back: [0.42, 0, 0], head: [-0.85, 0, 0, 0.7], right: [0.20, 0.10, 0.06], left: [0.20, 0.10, 0.06], fists: [0.6, -0.9, 0.6, -0.9], feet: [0.12, -0.74, 0.02, 0.02], walks: [1, 1, 1] });
const POUND_UP = shape({ hips: [0.62, -0.20, 0.16, -0.2, 0], back: [0.10, -0.3, 0.1], head: [-0.3, 0.2, 0, 1], right: [0.42, 1.95, 0.10], left: [0.55, 0.25, 0.15], fists: [1.9, 0, 1.5, 0], walks: [0, 1, 0] });
const POUND_DOWN = shape({ hips: [0.48, -0.18, 0.62, 0.15, 0], back: [0.60, 0.3, 0], head: [-0.55, -0.2, 0, 0.9], right: [0.36, 0.22, 0.78], left: [0.55, 0.25, 0.05], fists: [1.9, 0, 1.5, 0], walks: [0, 1, 0] });
/** On his knees at the end, his chest up and his arms hanging. */
const KNEEL = shape({ hips: [0.33, -0.16, 0.02, 0, 0], back: [0.16, 0, 0], head: [-0.15, 0, 0.1, 0.8], right: [0.76, 0.24, 0.10], left: [0.76, 0.24, 0.10], fists: [1.2, 0, 1.2, 0], feet: [0.27, -0.40, 0.0, 0.0], walks: [0, 0, 1] });
const RIPPED = shape({ hips: [0.33, -0.18, -0.30, 0, 0], back: [-0.50, 0, 0], head: [-0.75, 0, 0, 1], right: [1.10, 0.62, -0.30], left: [1.10, 0.62, -0.30], fists: [0.4, -0.4, 0.4, -0.4], feet: [0.27, -0.40, 0, 0], walks: [0, 0, 1] });
/** He sinks back on his heels with his arms wide, so that his chest lies open to the sky and to whoever looks down at him. */
const EMPTY = shape({ hips: [0.27, -0.30, -0.66, 0, 0.04], back: [-0.38, 0.04, 0.05], head: [-0.42, 0.25, 0.40, 1], right: [1.12, 0.13, -0.62], left: [1.16, 0.13, -0.52], fists: [0.6, 0.0, 0.7, 0.0], feet: [0.30, -0.36, 0, 0], walks: [0, 0, 1] });

/** What he is doing now, and how quickly he gets there: the share left after a second is e to the minus that. */
function doing(b: AttendantPose, blow: number): [Shape, number] {
  const { t, phase } = b;
  if (b.dead >= 0) {
    const d = b.dead, up = mirror(POUND_UP), down = mirror(POUND_DOWN);
    // His own strength runs away with him: he beats the floor, roars once more, and drops.
    return [along(d, [[0, STAND], [0.18, POUND_UP], [0.32, POUND_DOWN], [0.5, POUND_DOWN], [0.72, up], [0.86, down], [1.02, down], [END.roars, HOWL], [2.45, HOWL], [END.falls, KNEEL], [END.tears - 0.55, KNEEL], [END.tears - 0.08, DEAD_CURL], [END.tears + 0.1, RIPPED], [END.tears + 0.45, RIPPED], [END.man + 0.7, EMPTY], [END.still, EMPTY]]), 18];
  }
  if (b.scene >= 0 && b.scene < SCENE.ends) {
    const s = b.scene;
    return [along(s, [[SCENE.knees, FOURS], [SCENE.grows[2], FOURS], [SCENE.whole, STAND], [SCENE.roars - 0.15, DRAW], [SCENE.roars + 0.12, HOWL], [9.9, HOWL], [SCENE.ends, STAND]]), 30];
  }
  const side = (s: Shape) => (blow % 2 ? mirror(s) : s);
  switch (b.act) {
    case 'swipe':
      if (phase === 'windup') return [side(along(t, [[0, STAND], [0.65, SWIPE_BACK], [1, SWIPE_BACK]])), 13];
      return phase === 'hit' ? [side(along(t, [[0, SWIPE_BACK], [0.42, SWIPE_ACROSS], [1, SWIPE_DONE]])), 60] : [side(along(t, [[0, SWIPE_DONE], [0.3, SWIPE_DONE], [1, STAND]])), 15];
    case 'slam':
      if (phase === 'windup') return [along(t, [[0, STAND], [0.55, REAR], [1, REAR]]), 11];
      return phase === 'hit' ? [along(t, [[0, REAR], [0.45, between(REAR, SMASH, 0.5)], [0.85, SMASH], [1, SMASH]]), 70] : [along(t, [[0, SMASH], [0.42, SMASH], [1, STAND]]), 13];
    case 'leap':
      if (phase === 'windup') return [along(t, [[0, STAND], [0.5, CROUCH], [1, CROUCH]]), 13];
      return phase === 'hit' ? [along(t, [[0, SPRING], [0.16, SPRING], [0.48, SAIL], [0.72, DIVE], [0.96, DIVE], [1, LANDED]]), t < 0.1 ? 30 : 12] : [along(t, [[0, LANDED], [0.45, LANDED], [1, STAND]]), t < 0.15 ? 60 : 11];
    case 'call': return phase === 'windup' ? [DRAW, 10] : phase === 'hit' ? [HOWL, 17] : [along(t, [[0, HOWL], [1, STAND]]), 11];
    case 'roll':
      if (phase === 'windup') return [along(t, [[0, STAND], [0.45, TUCK], [0.8, BALL], [1, BALL]]), 16];
      return phase === 'hit' ? [BALL, 30] : [along(t, [[0, BALL], [0.35, LANDED], [0.6, LANDED], [1, STAND]]), 16];
    case 'reel': {
      if (phase === 'windup') return [SPRAWL, 30];
      const s = along(t, phase === 'hit' ? [[0, SPRAWL], [0.3, SPRAWL], [0.6, DAZED], [1, DAZED]] : [[0, DAZED], [1, STAND]]);
      return [s, 11];
    }
    case 'throw':
      if (phase === 'windup') return [along(t, [[0, STAND], [0.28, STOOP], [0.42, STOOP], [0.78, HOIST], [1, HOIST]]), 15];
      return phase === 'hit' ? [HURLED, 28] : [along(t, [[0, HURLED], [0.35, HURLED], [1, STAND]]), 13];
    default: return [OWN ? between(STAND, CHARGE, fastness(b.speed)) : STAND, 9];
  }
}
/** 0 at a walk, 1 at a run. */
const fastness = (speed: number) => clamp((speed - PROWL.walk) / (PROWL.run - PROWL.walk), 0, 1);
/** He clutches his chest before it goes. */
const DEAD_CURL = shape({ hips: [0.33, -0.16, 0.25, 0, 0], back: [0.62, 0, 0], head: [0.35, 0, 0, 0.6], right: [0.16, 0.98, 0.72], left: [0.16, 0.90, 0.72], fists: [1.2, 0.3, 1.2, 0.3], feet: [0.27, -0.40, 0, 0], walks: [0, 0, 1] });

const SIDES = [['L', 1], ['R', -1]] as const;
const legs = new Legs(), main = new Pose();
const v1 = V(), v2 = V(), v3 = V(), v4 = V(), q1 = Q(), q2 = Q(), q3 = Q(), e1 = new THREE.Euler(), m1 = new THREE.Matrix4(), ONE = V(1, 1, 1), UP = V(0, 1, 0);
const turned = (out: THREE.Quaternion, x: number, y = 0, z = 0) => out.setFromEuler(e1.set(x, y, z, 'YXZ'));

/** Bends a leg to its foot. All in the space of the root. `down` is how far the knee points at the ground instead of ahead. */
export function legTo(a: Pick<Attendant, 'at' | 'bones' | 'turn'>, side: 'L' | 'R', hips: THREE.Quaternion, foot: THREE.Vector3, out: number, pitch: number, yaw: number, down: number): void {
  const { at } = a, thigh = `thigh${side}` as const, calf = `calf${side}` as const, ankle = `foot${side}` as const;
  const hip = v1.copy(at[thigh]).sub(at.hips).applyQuaternion(hips).add(a.bones.hips.position), to = v2.copy(foot).sub(hip);
  const upper = at[thigh].distanceTo(at[calf]), lower = at[calf].distanceTo(at[ankle]), d = clamp(to.length(), Math.abs(upper - lower) + 0.03, (upper + lower) * 0.997);
  to.normalize();
  const pole = v3.set(out, 0.1 - down * 1.4, 1), x = (upper * upper - lower * lower + d * d) / (2 * d);
  pole.addScaledVector(to, -pole.dot(to)).normalize();
  const knee = v4.copy(to).multiplyScalar(x).addScaledVector(pole, Math.sqrt(Math.max(0, upper * upper - x * x)));
  const lay = (q: THREE.Quaternion, way: THREE.Vector3) => { const y = way.clone().negate().normalize(), z = pole.clone().addScaledVector(y, -pole.dot(y)).normalize(); return q.setFromRotationMatrix(m1.makeBasis(V().crossVectors(y, z), y, z)); };
  const qa = lay(Q(), knee), qb = lay(Q(), to.clone().multiplyScalar(d).sub(knee));
  a.turn(thigh, q1.copy(hips).invert().multiply(qa));
  a.turn(calf, q1.copy(qa).invert().multiply(qb));
  a.turn(ankle, q1.copy(qb).invert().multiply(turned(q2, pitch, yaw)));
}

/** Where a foot or a fist is in its step: how far ahead, 1 to -1, and how high, 0 to 1. */
export function pace(at: number, down: number): [number, number] {
  const s = at - Math.floor(at);
  if (s < down) return [1 - (2 * s) / down, 0];
  const t = (s - down) / (1 - down), e = t * t * (3 - 2 * t);
  return [-1 + 2 * e, Math.sin(t * Math.PI) ** 0.8];
}

const TRUNK: AttendantBone[] = ['hips', 'spine', 'chest'], NECK: AttendantBone[] = ['neck', 'head', 'jaw'];
const ARM = (s: 'L' | 'R'): AttendantBone[] => [`clav${s}`, `arm${s}`, `fore${s}`, `hand${s}`, `grip${s}`, `claw${s}`];
const LEG = (s: 'L' | 'R'): AttendantBone[] => [`thigh${s}`, `calf${s}`, `foot${s}`];
/** How far each part has grown after each of the four fits: his right arm first, his head and legs last. */
const FITS: [AttendantBone[], number[]][] = [[ARM('R'), [0.62, 0.8, 0.94, 1]], [ARM('L'), [0.1, 0.72, 0.92, 1]], [TRUNK, [0.12, 0.4, 0.85, 1]], [NECK, [0.05, 0.25, 0.5, 1]], [LEG('L'), [0, 0.15, 0.4, 1]], [LEG('R'), [0, 0.1, 0.45, 1]]];
const SIZES = [0.14, 0.38, 0.68, 1];
/** Up through some steps, each taken in a third of a second with a swing past it. */
function fits(s: number, steps: number[]): number {
  let from = 0, out = 0;
  SCENE.grows.forEach((at, i) => { const t = (s - at) / (i === 3 ? SCENE.whole - at : 0.42); if (t > 0) { const k = Math.min(1, t); out += (steps[i] - from) * (k >= 1 ? 1 : 1 - Math.cos(k * 7.5) * (1 - k) ** 2); } from = steps[i]; });
  return out;
}

/** What makes the runner in the opening one of the common dead. */
const RUNNER = 'runner1';

class RealAttendant implements AttendantLook {
  readonly root = new THREE.Group();
  readonly popped: THREE.Vector3[] = [];
  private readonly skin = attendantSkin();
  private readonly pale = attendantSkin();
  private readonly beast = new Attendant('body', this.skin);
  private readonly cage = OWN ? null : new Cage(this.skin, this.beast);
  private readonly man = new Attendant('man', this.pale);
  /** Who slides out of Brandon's. */
  private readonly host = OWN ? new Attendant('host', attendantSkin()) : null;
  private readonly runner = looksOf('runner').length ? new Person(looksOf('runner').includes(RUNNER) ? RUNNER : looksOf('runner')[0], 0.75, 5) : null;
  private readonly ticket = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.36, 1, 4), new THREE.MeshStandardMaterial({ color: 0xe9e2cc, roughness: 0.9, side: THREE.DoubleSide, emissive: 0x8a8470, emissiveIntensity: 0.45 }));
  private readonly now: Shape = shape({});
  private readonly rng = makeRng(815);
  private readonly grip = new Grip();
  private readonly jolt = new Jolt();
  private hurt = 0;
  private blow = 0;
  private wasAct = '';
  /** How far round he has rolled, and which way. */
  private spun = 0;
  private rolling = 0;
  private wasDead = -1;
  private wasScene = -1;
  /** Where the opening was played: the runner stays there. */
  private spot: { x: number; z: number; heading: number } | null = null;
  private readonly held = { on: false, at: V(), turn: Q(), long: 4.4, from: { id: -1, ahead: 0, aside: 0, turn: 0 } };

  constructor() {
    this.root.add(this.beast.root, this.man.root, this.ticket);
    if (this.host) this.root.add(this.host.root);
    if (this.runner) this.root.add(this.runner.root);
    this.ticket.visible = false; this.ticket.castShadow = true;
    this.beast.resize();
  }

  pose(dt: number, b: AttendantPose, time: number): void {
    const { beast, man, skin, now } = this, dead = b.dead >= 0, ease = (rate: number) => 1 - Math.exp(-rate * dt);
    this.popped.length = 0;
    skin.ice.value += (Number(b.frozen) - skin.ice.value) * ease(b.frozen ? 9 : 4);
    skin.burn.value += (Number(b.burning && !dead) - skin.burn.value) * ease(4);
    if (b.frozen && !dead) return;
    skin.time.value = this.pale.time.value = time;
    const seized = this.grip.update(dt, b.electric && !dead);
    skin.shock.value = seized * (0.5 + 0.5 * shake(time * 18, 3));
    skin.blood.value += ((dead ? 0.55 : (1 - b.health) * 0.6) - skin.blood.value) * ease(2);
    if (b.hurt > this.hurt + 0.3) this.jolt.hit((this.rng() - 0.3) * b.hurt * 0.9, (this.rng() - 0.5) * b.hurt * 1.5, (this.rng() - 0.5) * b.hurt);
    this.hurt = b.hurt; this.jolt.update(dt);
    if (b.act !== this.wasAct) { if (b.act === 'swipe') this.blow++; this.wasAct = b.act; }

    const scene = b.scene >= 0 && !dead, s = scene ? b.scene : Infinity, small = s < SCENE.grows[0];
    if (scene) this.spot = { x: b.x, z: b.z, heading: b.heading };
    beast.root.visible = !small;
    const torn = dead && b.dead > END.tears;
    man.root.visible = small || (torn && !this.host);
    if (this.host) this.host.root.visible = torn;
    beast.tear(torn);
    this.corpse(s, time);

    const [to, rate] = doing(b, this.blow), jump = scene && Math.abs(s - this.wasScene) > 0.5 && this.wasScene >= 0, k = jump ? 1 : ease(rate);
    for (const part of PARTS) to[part].forEach((v, i) => { now[part][i] += (v - now[part][i]) * k; });
    if (scene) this.change(s, small);
    if (small) this.stand(man, s, time); else this.big(b, dt, time, s, seized);
    if (dead) this.end(b, time);
    // The whole of him may stand on a roof.
    if (this.popped.length) { const up = this.root.getWorldPosition(V()); for (const at of this.popped) at.sub(up); }
    this.wasScene = scene ? b.scene : -1; this.wasDead = b.dead;
  }

  // ---- the opening

  /** The man, from waving the player off to going down on his knees. */
  private stand(a: Attendant, s: number, time: number): void {
    const p = a.person, { spot } = this, { bite, shove, skull, knees } = SCENE;
    a.root.scale.setScalar(1);
    a.root.position.set(spot!.x, 0, spot!.z);
    const waves = bump(s, 0.75, 0.75), hears = over(s, 1.15, 1.5) * (1 - over(s, bite, bite + 0.15)), held = over(s, bite - 0.05, bite + 0.1) * (1 - over(s, shove, shove + 0.15));
    // He turns on the thing with all his weight, and back to the player when it no longer moves.
    const round = over(s, shove - 0.22, shove + 0.12) * (1 - over(s, skull + 0.45, knees - 0.15)), push = bump(s, shove + 0.12, 0.3), hurts = over(s, skull, skull + 0.7), falls = over(s, knees - 0.3, knees + 0.25);
    a.root.rotation.set(0, spot!.heading - round * 2.75, 0);
    const fight = held * (0.6 + 0.4 * Math.abs(shake(time * 5, 2))), sway = hurts * Math.sin(s * 3.1) * 0.07;
    legs.pose(p, { way: 0, face: 0, step: 0.12, going: 0.28 * (held + push), stride: 0.9, ground: 0.6, lift: 0.06, crouch: 0.02 + held * 0.07 + push * 0.10 + hurts * 0.05, lean: -held * 0.25 + push * 0.55 + sway, wide: 1.15, lame: 0, lameSide: 'L', sway: 0.4, bow: 0.06 });
    a.bones.hips.position.x += held * 0.05 * shake(time * 6, 4) + sway * 0.6;
    spine(p, 0.03 - held * (0.38 + 0.18 * shake(time * 7, 5)) + push * 0.45 + hurts * 0.42, -hears * 0.5 + fight * 0.5 * shake(time * 4, 6), held * 0.22 + sway * 1.5);
    head(p, -0.05 - held * 0.45 + push * 0.1 + hurts * 0.45, -hears * 0.9 + waves * 0.22 * Math.sin(s * 11), held * 0.55 * (1 - 0.3 * shake(time * 8, 7)) - hurts * 0.25);
    a.bones.jaw.rotation.x = 0.03 + 0.08 * waves * Math.max(0, Math.sin(s * 17)) + held * 0.42 + push * 0.4 + hurts * (0.15 + 0.1 * Math.sin(s * 9));
    armAt(p, 'L', 0.06 + waves * 0.15 + hurts * 0.2, 0.12, 0.25, 0, 0.5); armAt(p, 'R', 0.06, 0.12, 0.25, 0, 0.4);
    a.turn('clawL', turned(q3, 0, 0, -0.35)); a.turn('clawR', turned(q3, 0, 0, 0.35));
    chestOf(p);
    const reach = (S: 'L' | 'R', x: number, y: number, z: number, hand: [number, number, number], curl: number, k: number) => {
      if (k <= 0.001) return;
      const list = ARM(S).slice(0, 5), was = list.map((j) => a.bones[j].quaternion.clone());
      armTo(p, S, v1.set(x, y, z), v2.set(S === 'L' ? 0.7 : -0.7, -0.6, -0.4), turned(Q(), ...hand), curl);
      list.forEach((j, i) => a.bones[j].quaternion.slerp(was[i], 1 - k));
    };
    // Palm out at the player: no parking.
    reach('R', -0.26 + 0.10 * Math.sin(s * 11), 1.52, 0.42, [-2.9, 0, 0], 0.05, waves);
    // Both hands at the head in his neck.
    reach('R', -0.36, 1.42 + 0.04 * shake(time * 9, 8), 0.10, [-2.5, 0.6, 0], 1.1, held); reach('L', -0.10, 1.44, 0.20 + 0.05 * shake(time * 9, 9), [-2.2, -0.9, 0], 1.1, held);
    reach('R', -0.17, 1.36, 0.60, [-1.5, 0, 0], 0.1, push); reach('L', 0.17, 1.36, 0.60, [-1.5, 0, 0], 0.1, push);
    // One hand on the wound.
    reach('R', -0.13, 1.40, 0.16, [-2.4, 1.1, 0], 0.7, hurts * (1 - falls));
    if (falls > 0) {
      const was = ATTENDANT_BONES.map((j) => a.bones[j].quaternion.clone()), at = a.bones.hips.position.clone();
      this.bend(a, FOURS, null, time, 0.35);
      ATTENDANT_BONES.forEach((j, i) => a.bones[j].quaternion.slerp(was[i], 1 - falls)); a.bones.hips.position.lerp(at, 1 - falls);
    }
    this.pale.blood.value = over(s, bite, bite + 1.2) * 0.42;
    a.root.updateMatrixWorld(true);
    if (s >= bite && s < shove && Math.floor(s * 5) !== Math.floor(this.wasScene * 5)) this.popped.push(a.bones.neck.getWorldPosition(V()));
  }

  /** He bursts out of his uniform, bone by bone. */
  private change(s: number, small: boolean): void {
    const { beast } = this, { grown } = beast;
    if (small) return;
    const whole = s >= SCENE.whole;
    for (const [list, steps] of FITS) { const g = whole ? 1 : fits(s, steps); for (const j of list) grown[j] = g; }
    beast.resize();
    const fit = whole ? 0 : Math.max(...SCENE.grows.map((at) => bump(s, at + 0.12, 0.4)));
    this.skin.swell.value = fit * 0.9;
    for (const [i, at] of SCENE.grows.entries()) if (s >= at && this.wasScene < at && s - at < 0.3) {
      beast.root.updateMatrixWorld(true);
      for (const j of ([['armR', 'foreR', 'clavR', 'handR'], ['armL', 'foreL', 'clavL', 'chest'], ['chest', 'spine', 'clavR', 'clavL'], ['thighL', 'thighR', 'head', 'chest', 'armR']] as const)[i]) this.popped.push(beast.bones[j].getWorldPosition(V()));
    }
  }

  /** The runner: how it comes, bites, is thrown off and lies there. Works for any moment, whatever came before it. */
  private corpse(s: number, time: number): void {
    const { runner: r, spot } = this;
    if (!r) return;
    r.root.visible = !!spot;
    if (!spot) return;
    const { bite, shove, skull } = SCENE, { bones } = r, put = (x: number, y: number, z: number, yaw: number, pitch: number) => {
      const c = Math.cos(spot.heading), n = Math.sin(spot.heading);
      r.root.position.set(spot.x + x * c + z * n, y, spot.z - x * n + z * c);
      r.root.quaternion.setFromEuler(e1.set(pitch, spot.heading + yaw, 0, 'YXZ'));
    };
    const run = movesOf('runner')[0], near = V(-0.27, 0, -0.44), from = V(-3.6, 0, -10.4);
    if (s < bite) {
      const k = Math.max(0, s) / bite, left = 1 - k;
      put(lerp(near.x, from.x, left), 0, lerp(near.z, from.z, left), Math.atan2(near.x - from.x, near.z - from.z), 0);
      if (hasMoves && run) main.sample(run, (k * 9) / clip(run).travel).apply(r);
      // Arms out for the last metres.
      const grab = over(s, bite - 0.45, bite);
      if (grab > 0) { r.root.updateMatrixWorld(true); for (const [S, m] of SIDES) { const q = (['armL', 'foreL', 'armR', 'foreR'] as const).filter((j) => j.endsWith(S)), was = q.map((j) => bones[j].quaternion.clone()); armAt(r, S, 1.5, 0.15 + 0.1 * m, 0.4, 0.2, 0.7); q.forEach((j, i) => bones[j].quaternion.slerp(was[i], 1 - grab)); } }
      return;
    }
    const thrown = over(s, shove, skull), drop = clamp((s - shove) / (skull - shove), 0, 1) ** 2, settle = s < skull ? 0 : over(s, skull, skull + 0.5), bounce = bump(s, skull + 0.12, 0.13) * 0.07;
    const chew = s < shove ? 1 : 0, j = (n: number) => shake(time * 8, n) * chew;
    legs.pose(r, { way: 0, face: 0, step: 0.1, going: chew * 0.4, stride: 0.9, ground: 0.6, lift: 0.1, crouch: 0.05 + thrown * (1 - settle) * 0.06, lean: 0.25 * chew, wide: 1.1, lame: 0, lameSide: 'L', sway: 0.3, bow: 0.1 });
    spine(r, 0.25 * chew + 0.10 * j(20) - thrown * (1 - settle) * 0.35, 0.25 * j(21), -0.12 * chew);
    head(r, 0.35 * chew + 0.35 * j(22) + thrown * (1 - settle) * 0.5 - settle * 0.12, 0.3 * j(23) + settle * 0.95, 0.35 * chew);
    for (const [S, m] of SIDES) armAt(r, S, lerp(1.25, S === 'L' ? 1.1 : 0.4, thrown) * (1 - settle * 0.72) - settle * 0.1, lerp(0.1, 1.2, thrown) - settle * (m > 0 ? 0.1 : 0.5), lerp(1.2, 0.35, thrown) + settle * (m > 0 ? 0.9 : 0.1), 0.2, 0.9);
    if (chew) { put(near.x + 0.03 * j(24), 0, near.z + 0.03 * j(25), 0.35, 0.10); return; }
    // Over backward onto its skull. Only then do its knees fall aside.
    for (const [S, m, x, y] of [['L', 1, -0.55, 0.9], ['R', -1, -0.12, 0.3]] as const) { r.turn(`thigh${S}`, turned(q1, lerp(-0.25, x, thrown), 0, m * (0.1 + settle * 0.38))); r.turn(`calf${S}`, turned(q1, lerp(0.3, y, thrown))); r.turn(`foot${S}`, turned(q1, 0.4 * thrown)); }
    const away = 0.35 + drop * 0.75;
    put(near.x - away * 0.35, 0.11 * drop + bounce, near.z - away, 0.35, -drop * (Math.PI / 2 - 0.02) - bounce);
    // As the root lies flat its feet are where it stood: his heels held.
    if (s >= skull && this.wasScene < skull && s - skull < 0.3 && this.wasScene >= 0) { r.root.updateMatrixWorld(true); for (let i = 0; i < 3; i++) this.popped.push(bones.head.getWorldPosition(V())); }
  }

  // ---- the big one

  private big(b: AttendantPose, dt: number, time: number, s: number, seized: number): void {
    const { beast, now, jolt } = this, dead = b.dead >= 0, scene = s < SCENE.whole;
    const size = scene ? lerp(1, S, fits(s, SIZES)) : S;
    beast.root.scale.setScalar(size);
    beast.root.position.set(b.x, b.y, b.z);
    beast.root.quaternion.setFromAxisAngle(UP, b.heading);
    if (dead && this.wasDead < 0) for (const j of ATTENDANT_BONES) beast.grown[j] = 1;
    if (dead) this.swell(b.dead, time);
    const roar = Math.max(0, now.head[3] - 0.75) * 4, fit = scene ? 0.4 + 0.9 * this.skin.swell.value : 0;
    if (!scene && !dead) this.skin.swell.value += ((b.act === 'call' && b.phase === 'hit' ? 0.35 : 0) - this.skin.swell.value) * (1 - Math.exp(-6 * dt));
    this.lift(b);
    this.bend(beast, now, b, time, fit + seized * 0.9 + (dead ? 0.7 * (1 - over(b.dead, END.tears, END.man + 1)) : 0), jolt.now, roar);
    this.tumble(b, dt);
    beast.root.updateMatrixWorld(true);
  }

  /** Lays a body along a shape. `b` adds its steps, and `fits` shakes it. */
  private bend(a: Attendant, n: Shape, b: AttendantPose | null, time: number, fit: number, push = V(), roar = 0): void {
    const p = a.person, { bones } = a, dead = !!b && b.dead >= 0;
    const speed = b && b.scene < 0 && !dead && b.act !== 'roll' && b.act !== 'leap' ? b.speed : 0, fast = fastness(speed), going = clamp(speed / (PROWL.walk * 0.7), 0, 1), gait = b?.gait ?? 0, wave = gait * Math.PI * 2;
    const j = (i: number, rate = 19) => shake(time * rate, i) * fit * (0.4 + 0.6 * Math.abs(shake(time * 4.1, i + 60))), breath = Math.sin(time * 1.9) * (dead && b!.dead > END.tears ? 0 : 1);
    const ground = lerp(0.66, 0.46, fast), stride = (lerp(ATTENDANT.stride[0], ATTENDANT.stride[1], fast) / S) * ground * 0.5, gallop = fast * going;
    // Each step comes down with all of him behind it.
    const drop = Math.abs(Math.cos(wave)) ** 5 * going, [hy, hz, pitch, yaw, roll] = n.hips, rock = Math.sin(wave) * going;
    bones.hips.position.set(rock * -0.035 + j(1) * 0.02, hy - drop * lerp(0.035, 0.055, fast) + breath * 0.005 + gallop * 0.03, hz + j(2) * 0.02);
    const hips = turned(Q(), pitch + j(3) * 0.08 + gallop * (0.10 + 0.10 * Math.sin(wave * 2)), yaw + Math.cos(wave) * 0.16 * going, roll + rock * 0.07 + j(4) * 0.06);
    a.turn('hips', hips);
    const [bx, by, bz] = n.back, [nx, ny, nz, jaw] = n.head, daze = b?.act === 'reel' ? Math.sin(time * 4.4) * (b.phase === 'hit' ? clamp(b.t * 2, 0, 1) : b.phase === 'recover' ? 1 - b.t : 0) : 0;
    spine(p, bx + breath * 0.025 + drop * 0.05 + j(5) * 0.16 + push.x * 0.5, by - Math.cos(wave) * 0.26 * going + j(6) * 0.2 + push.y * 0.5, bz + rock * 0.09 + daze * 0.14 + j(7) * 0.14 + push.z * 0.5);
    head(p, nx - breath * 0.02 - drop * 0.06 - gallop * 0.10 + j(8) * 0.3 + roar * 0.04 * shake(time * 27, 41) - push.x * 0.4, ny + Math.cos(wave) * 0.12 * going + 0.07 * shake(time * 0.8, 51) * (dead ? 0 : 1) + j(9) * 0.35 + roar * 0.05 * shake(time * 23, 42), nz + daze * 0.35 + j(10) * 0.3);
    bones.jaw.rotation.x = clamp(jaw, 0, 1.1) * 0.62 + 0.03 * breath + roar * 0.05 * shake(time * 31, 43);

    // Feet: a left one and the right fist come down together.
    const [gap, back, upL, upR] = n.feet, knees = n.walks[2];
    for (const [side, m] of SIDES) {
      const [ahead, high] = pace(gait + (m > 0 ? 0 : 0.5), ground), up = m > 0 ? upL : upR;
      legTo(a, side, hips, V(m * gap * lerp(1, 0.8, gallop), a.at[`foot${side}`].y * (1 - knees * 0.35) + up + high * lerp(0.09, 0.15, fast) * going, back + ahead * stride * going), m * lerp(0.55, 0.15, knees), high * 0.5 * going + (up > 0.05 ? 0.6 : 0) + knees * 1.25, m * lerp(0.35, 0.1, knees), knees);
    }

    // Arms: on the ground they walk under his shoulders, otherwise each wrist goes where the shape says.
    chestOf(p);
    a.root.updateWorldMatrix(true, false);
    const into = m1.clone().copy(a.root.matrixWorld).invert();
    for (const [side, m] of SIDES) {
      const arm = side === 'L' ? n.left : n.right, plant = side === 'L' ? n.walks[1] : n.walks[0], [curl, wrist] = side === 'L' ? [n.fists[2], n.fists[3]] : [n.fists[0], n.fists[1]];
      const [ahead, high] = pace(gait + (m > 0 ? 0.5 : 0), ground - 0.04), shoulder = bones[`arm${side}`].getWorldPosition(V()).applyMatrix4(into);
      const goal = V(m * arm[0] + j(m > 0 ? 11 : 12) * 0.05, arm[1] + breath * 0.012 + j(m > 0 ? 13 : 14) * 0.05, arm[2] + j(m > 0 ? 15 : 16) * 0.05);
      const down = V(shoulder.x * 0.45 + m * arm[0] * 0.55, arm[1] + high * lerp(0.14, 0.24, fast) * going, shoulder.z + arm[2] + ahead * stride * going);
      // Arms that hang swing against his legs.
      if (OWN && plant < 1 && going > 0) { const swing = Math.cos(wave) * m * going; goal.z -= swing * 0.24; goal.y += Math.abs(swing) * 0.05; }
      goal.lerp(down, plant);
      const flat = curl < 0.8 && plant > 0.5;
      // Knuckles on the ground, the back of the hand ahead. A man leans on his palms.
      const hand = flat ? turned(Q(), -1.35, m * -0.2, 0) : turned(Q(), 0.12 + high * going * 0.7, m * -1.35, 0);
      armTo(p, side, goal, v2.set(m * lerp(0.75, 0.9, plant), lerp(-0.35, 0.1, plant), lerp(-0.5, -0.45, plant)), hand, curl * lerp(0.85, 0.62, plant));
      if (plant < 0.99) {
        const h = bones[`hand${side}`].quaternion, was = q3.copy(h);
        a.turn(`hand${side}`, turned(q2, wrist, m * -0.9, 0)); h.slerp(was, plant);
      }
      a.turn(`claw${side}`, turned(q2, 0, 0, -m * curl * lerp(0.95, 0.72, plant)));
    }
  }

  /** Rolled up he turns about his own middle. */
  private tumble(b: AttendantPose, dt: number): void {
    const { beast } = this, rolls = b.act === 'roll' && b.dead < 0, target = rolls ? (b.phase === 'windup' ? over(b.t, 0.55, 1) : b.phase === 'hit' ? 1 : 1 - over(b.t, 0, 0.3)) : 0;
    this.rolling = rolls ? target : Math.max(0, this.rolling - dt * 7);
    if (this.rolling <= 0) { this.spun = 0; return; }
    if (rolls && b.phase !== 'recover') this.spun += ((b.phase === 'hit' ? Math.max(b.speed, 4) : over(b.t, 0.8, 1) * 7) * dt) / ATTENDANT.ball;
    const whole = Math.PI * 2;
    // Whatever is left of the last turn is made up as he opens again.
    if (!rolls || b.phase === 'recover') this.spun = lerp(this.spun % whole, this.spun % whole > Math.PI ? whole : 0, 1 - this.rolling);
    const middle = BALL_MIDDLE, k = this.rolling, turn = q1.setFromAxisAngle(v1.set(1, 0, 0), this.spun);
    const root = beast.root, yaw = q2.setFromAxisAngle(UP, b.heading);
    root.quaternion.copy(yaw).multiply(turn);
    const centre = V(b.x, b.y + lerp(middle.y * S, ATTENDANT.ball - 0.15, k), b.z);
    root.position.copy(centre).sub(v2.copy(middle).multiplyScalar(S).setZ(middle.z * S * k).applyQuaternion(root.quaternion));
  }

  // ---- cars

  /** The way of a car from where it stood to over his head, and forward as it leaves. */
  private lift(b: AttendantPose): void {
    const { held } = this;
    held.on = false;
    if (!b.car || b.act !== 'throw' || b.dead >= 0) return;
    const t = b.phase === 'windup' ? b.t : 1, c = b.car, k = over(t, ATTENDANT.takes, 0.8), out = b.phase === 'hit' ? b.t ** 1.6 : b.phase === 'recover' ? 1 : 0;
    if (b.phase === 'recover') return;
    held.long = c.long;
    const fx = Math.sin(b.heading), fz = Math.cos(b.heading), cx = c.x - b.x, cz = c.z - b.z, { from } = held;
    // Once he has it, it goes with him, from where it stood when he took hold of it.
    if (b.phase === 'windup' && t < ATTENDANT.takes || from.id !== c.id) Object.assign(from, { id: c.id, ahead: cx * fx + cz * fz, aside: cx * fz - cz * fx, turn: angleDelta(b.heading, c.heading) });
    const { ahead, aside } = from;
    // It comes up in front of his chest, and then over him.
    const up = Math.max(0.0001, k), z = lerp(ahead, lerp(2.7, 0.15, over(up, 0.35, 1)), over(up, 0, 0.5)), y = 6.25 * over(up, 0, 0.95) + 0.05 * shake(b.t * 30, 3) * k, x = aside * (1 - over(up, 0, 0.6));
    const zz = lerp(z, 1.7, out), yy = y + Math.sin(out * Math.PI * 0.75) * 0.35;
    held.at.set(b.x + x * fz + zz * fx, b.y + yy, b.z - x * fx + zz * fz);
    // Its long side comes round to him, the nearer way.
    const near = Math.abs(from.turn) < Math.PI / 2 ? 0 : Math.PI, yaw = b.heading + from.turn + angleDelta(from.turn, near) * over(up, 0, 0.55), side = near === 0 ? 1 : -1;
    held.turn.setFromAxisAngle(UP, yaw);
    held.turn.premultiply(q1.setFromAxisAngle(v1.set(fz, 0, -fx), -Math.sin(k * Math.PI) * 0.55 - k * 0.12 + out * 0.75));
    held.on = t >= ATTENDANT.takes;
    // His hands go to its underside, and stay there.
    const { now } = this, wide = Math.min(1.75, c.long * 0.36), grab = over(t, 0.12, ATTENDANT.takes);
    const under = lerp(0.35, 0.02, k), edge = -lerp(0.75, 0.0, over(k, 0.3, 0.9)) * side;
    for (const [S1, m] of SIDES) {
      const at = v1.set(m * wide * side, under, edge).applyQuaternion(held.turn).add(held.at), w = S1 === 'L' ? now.left : now.right;
      const rx = at.x - b.x, rz = at.z - b.z, goal = [((rx * fz - rz * fx) * m) / S, (at.y - b.y) / S - lerp(0, 0.17, k), (rx * fx + rz * fz) / S];
      goal.forEach((v, i) => { w[i] = lerp(w[i], v, grab); });
    }
  }

  car(out: THREE.Matrix4): boolean {
    if (!this.held.on) return false;
    out.compose(this.held.at, this.held.turn, ONE);
    return true;
  }

  // ---- the end

  /** His muscles do not stop growing. */
  private swell(d: number, time: number): void {
    const { beast } = this, { grown } = beast, k = over(d, 0, END.tears) * (1 - 0.35 * over(d, END.man, END.still)), live = 1 - over(d, END.tears, END.man + 0.6);
    const lump = (n: number, more: number) => 1 + k * more * (1 + 0.30 * live * shake(time * 3.2, n));
    for (const j of ['clavR', 'armR', 'foreR'] as const) grown[j] = lump(80, 0.30);
    for (const j of ['clavL', 'armL', 'foreL'] as const) grown[j] = lump(81, 0.16);
    grown.chest = lump(82, 0.10); grown.neck = lump(83, 0.35);
    beast.resize();
    this.skin.swell.value = k * (0.25 + 0.5 * live) * (OWN ? 0.55 : 1);
    const o = d < END.tears ? 0 : 1 - Math.cos(Math.min(1, (d - END.tears) / 0.6) * 6.5) * (1 - Math.min(1, (d - END.tears) / 0.6)) ** 2;
    this.skin.open.value = clamp(o, 0, 1.05);
    this.cage?.open(o, live * shake(time * 12, 90) * 0.5);
  }

  /** What is left of the man slides out of the chest, holds a ticket out to the player, and lets go. */
  private end(b: AttendantPose, time: number): void {
    const { man, beast, ticket, pale } = this, d = b.dead, { bones } = man, p = man.person;
    if (d >= END.tears && this.wasDead < END.tears) { const at = this.beast.bones.chest.getWorldPosition(V()); for (let i = 0; i < 6; i++) this.popped.push(at.clone().add(V((this.rng() - 0.5) * 1.4 + Math.sin(b.heading) * 1.1, (this.rng() - 0.2) * 1.4, (this.rng() - 0.5) * 1.4 + Math.cos(b.heading) * 1.1))); }
    ticket.visible = d > (this.host ? END.man + 0.9 : END.tears);
    if (d <= END.tears) return;
    if (this.wasDead <= END.man && d > END.man) this.popped.push(beast.bones.chest.getWorldPosition(V()));
    if (this.host) { this.slide(this.host, b, time); return; }
    pale.raw.value = 1; pale.blood.value = 0.35;
    // Out to the waist, first slowly, then all at once by his own weight.
    const comes = over(d, END.man - 0.35, END.man + 0.7), reaches = over(d, END.man + 0.7, END.man + 1.35) * (1 - over(d, 7.1, 7.5)), limp = clamp((d - 7.05) / 0.45, 0, 1) ** 2, swing = Math.sin((d - 7.5) * 9) * Math.exp(-(d - 7.5) * 4) * Number(d > 7.5);
    const fx = Math.sin(b.heading), fz = Math.cos(b.heading), chest = beast.bones.chest, out3 = V(0, 0, 1), at = this.cage!.hollow.clone().applyMatrix4(chest.matrixWorld).sub(this.root.getWorldPosition(V()));
    beast.ahead('chest', out3);
    const slope = Math.atan2(out3.y, out3.x * fx + out3.z * fz), size = 1.4, way = lerp(-0.55, 0.62, comes);
    man.resize(); man.hide([...LEG('L'), ...LEG('R')]);
    man.root.scale.setScalar(size);
    man.root.quaternion.setFromAxisAngle(UP, b.heading);
    // His waist stays on the lower edge of the hole.
    const low = lerp(0.1, 0.42, comes);
    man.root.position.copy(at).addScaledVector(out3, way);
    man.root.position.x += fx * Math.sin(slope) * low; man.root.position.z += fz * Math.sin(slope) * low; man.root.position.y -= Math.cos(slope) * low + man.at.hips.y * size;
    bones.hips.position.copy(man.at.hips);
    // At last he lies on the belly of the thing he was, head down.
    const flat = Math.PI / 2 + slope * -1 + Math.PI / 2, tip = lerp(lerp(-slope * 0.6, 0.95, comes), flat - 0.40, limp);
    man.turn('hips', turned(q1, tip, 0.10 * Math.sin(d * 1.7) * (1 - limp), 0.06));
    spine(p, lerp(0.5, 0.05, comes) - reaches * 0.30 + limp * 0.26 + 0.05 * shake(time * 9, 95) * (1 - limp), 0.18 * reaches, 0.04);
    head(p, lerp(0.6, -0.1, comes) - reaches * 0.62 + limp * 0.35 + swing * 0.1, 0.12 * reaches + limp * 0.5, 0.12 + 0.22 * limp);
    bones.jaw.rotation.x = 0.15 + reaches * (0.18 + 0.12 * Math.abs(shake(time * 6, 96))) + limp * 0.2;
    chestOf(p);
    man.root.updateWorldMatrix(true, false);
    const drop = (S1: 'L' | 'R', m: number) => { const at = bones[`arm${S1}`].getWorldPosition(V()); man.root.worldToLocal(at); return at.add(V(m * 0.12, -Math.cos(slope) * 0.5, 0.04 + Math.max(0, Math.sin(slope)) * 0.5 + swing * 0.05)); };
    const r = drop('R', -1), l = drop('L', 1), out = man.root.worldToLocal(bones.armR.getWorldPosition(V())).add(V(-0.12, 0.06 + 0.02 * shake(time * 11, 97), 0.50));
    armTo(p, 'R', r.lerp(out, reaches), v2.set(-0.6, -0.7, -0.2), turned(Q(), lerp(-0.1, -1.45, reaches), lerp(0, 1.2, reaches), 0), lerp(0.35, 0.75, reaches));
    armTo(p, 'L', l, v2.set(0.6, -0.2, -0.5), turned(Q(), -0.1), 0.35);
    man.turn('clawR', turned(q1, 0, 0, lerp(0.25, 0.8, reaches))); man.turn('clawL', turned(q1, 0, 0, -0.3));
    man.root.updateMatrixWorld(true);

    this.flutter(man, b, 2.75);
  }

  /** The ticket flutters to the ground from where his hand was, `far` metres ahead of the big one. */
  private flutter(man: Attendant, b: AttendantPose, far: number): void {
    const { ticket } = this, fx = Math.sin(b.heading), fz = Math.cos(b.heading), hand = man.bones.clawR.getWorldPosition(V()).sub(this.root.getWorldPosition(V())), gone = b.dead - 7.15;
    if (gone <= 0) { this.let.copy(hand); ticket.position.copy(hand).add(V(fx * 0.05, 0.04, fz * 0.05)); ticket.quaternion.setFromEuler(e1.set(-0.5, b.heading, 0.15, 'YXZ')); return; }
    const falls = Math.min(1, gone / 0.95), y = lerp(this.let.y, 0.03, falls ** 0.9), side = Math.sin(gone * 7.5) * 0.32 * (1 - falls);
    const tx = b.x + fx * far - fz * 0.5, tz = b.z + fz * far + fx * 0.5;
    ticket.position.set(lerp(this.let.x, tx, falls) + fz * side, y, lerp(this.let.z, tz, falls) - fx * side);
    ticket.quaternion.setFromEuler(e1.set(lerp(-0.5 + Math.cos(gone * 7.5) * 0.7, -Math.PI / 2, smooth(falls * falls)), b.heading + falls * 1.4, 0.15 * (1 - falls), 'YXZ'));
  }
  private readonly let = V();

  /** He lies curled up in the hollow, slides out of it head first, gets to his knees, holds the ticket out to the player and falls on his face. */
  private slide(man: Attendant, b: AttendantPose, time: number): void {
    const { beast } = this, d = b.dead, { bones } = man, p = man.person, size = 1.2, up = this.root.getWorldPosition(V()), fx = Math.sin(b.heading), fz = Math.cos(b.heading);
    const from = beast.hollow.clone().applyMatrix4(beast.bones.chest.matrixWorld).sub(up), deep = (from.x - b.x) * fx + (from.z - b.z) * fz;
    // Ahead of the middle of the big one and up, both of his hips, then how far he is tipped, his back, his head, and his legs: thigh and knee, left and right.
    const keys: [number, number[]][] = [
      [END.man - 0.35, [deep + 0.05, from.y - 0.45, 0.25, 1.1, 0.7, -1.9, 2.2, -2.1, 2.3]], [END.man + 0.1, [deep + 0.45, from.y - 0.25, 1.1, 0.6, 0.3, -1.3, 1.7, -1.5, 1.9]],
      [END.man + 0.62, [1.55, 1.0, 1.95, 0.3, -0.3, -0.5, 1.1, -0.2, 0.7]], [END.man + 0.95, [1.95, 0.36, 1.25, 0.25, -0.4, -1.2, 1.9, -0.9, 1.7]], [END.man + 1.4, [2.05, 0.56, 0.30, 0.12, -0.5, -0.32, 1.62, -0.28, 1.58]],
      [7.05, [2.05, 0.56, 0.34, 0.16, -0.45, -0.36, 1.62, -0.3, 1.58]], [7.5, [2.3, 0.17, 1.5, 0.02, -0.05, -0.12, 0.35, 0.05, 0.12]],
    ];
    let i = 0; while (i < keys.length - 2 && d > keys[i + 1][0]) i++;
    const [t0, a0] = keys[i], [t1, a1] = keys[i + 1], t = clamp((d - t0) / (t1 - t0), 0, 1), k = i === keys.length - 2 ? t * t : smooth(t), [ahead, high, tip, back, nod, thighL, calfL, thighR, calfR] = a0.map((v, n) => lerp(v, a1[n], k));
    const reaches = over(d, END.man + 1.0, END.man + 1.5) * (1 - over(d, 7.05, 7.4)), alive = 1 - over(d, 7.1, 7.5), weak = (n: number) => shake(time * 9, n) * 0.05 * alive;
    man.root.scale.setScalar(size); man.root.quaternion.setFromAxisAngle(UP, b.heading);
    man.root.position.set(b.x + fx * ahead, high - man.at.hips.y * size, b.z + fz * ahead);
    bones.hips.position.copy(man.at.hips);
    man.turn('hips', turned(q1, tip, 0.1 * weak(94), 0.05));
    spine(p, back + weak(95), 0.15 * reaches, 0.04);
    head(p, nod + weak(96), 0.1 * reaches + (1 - alive) * 0.7, 0.08);
    bones.jaw.rotation.x = 0.06 + reaches * (0.16 + 0.12 * Math.abs(shake(time * 6, 96)));
    for (const [side, m, thigh, calf] of [['L', 1, thighL, calfL], ['R', -1, thighR, calfR]] as const) { man.turn(`thigh${side}`, turned(q1, thigh, 0, m * 0.1)); man.turn(`calf${side}`, turned(q1, calf)); man.turn(`foot${side}`, turned(q1, 0.9)); }
    chestOf(p);
    man.root.updateWorldMatrix(true, false);
    const floor = (0.06 - man.root.position.y) / size, arm = (side: 'L' | 'R') => man.root.worldToLocal(bones[`arm${side}`].getWorldPosition(V()));
    // Arms hang until the ground stops them.
    const hang = (side: 'L' | 'R', m: number) => { const at = arm(side).add(V(m * 0.10, -0.46, 0.14)); at.y = Math.max(at.y, floor); return at; };
    const r = hang('R', -1).lerp(arm('R').add(V(0.02, 0.10 + weak(97), 0.46)), reaches);
    armTo(p, 'R', r, v2.set(-0.6, -0.7, -0.2), turned(Q(), lerp(-0.1, -1.45, reaches), lerp(0, 1.2, reaches), 0), lerp(0.3, 0.7, reaches));
    armTo(p, 'L', hang('L', 1), v2.set(0.7, 0.1, -0.5), turned(Q(), -0.2), 0.3);
    man.turn('clawR', turned(q1, 0, 0, lerp(0.2, 0.6, reaches))); man.turn('clawL', turned(q1, 0, 0, -0.2));
    man.root.updateMatrixWorld(true);
    this.flutter(man, b, 3.3);
  }

  // ---- for the stage

  crown(): THREE.Vector3 { return (this.beast.root.visible ? this.beast : this.man).bones.head.getWorldPosition(V()).sub(this.root.getWorldPosition(V())).add(v1.set(0, this.beast.root.visible ? 0.7 : 0.2, 0)); }
  hand(side: 'L' | 'R'): THREE.Vector3 { return this.beast.bones[`grip${side}`].getWorldPosition(V()).sub(this.root.getWorldPosition(V())); }
  foot(side: 'L' | 'R'): THREE.Vector3 { return this.beast.bones[`foot${side}`].getWorldPosition(V()).sub(this.root.getWorldPosition(V())).setY(0); }

  dispose(): void { this.beast.dispose(); this.cage?.dispose(); this.man.dispose(); this.host?.dispose(); this.ticket.geometry.dispose(); (this.ticket.material as THREE.Material).dispose(); }
}
/** The middle of him rolled up, seen from between his feet, in the measure of a small man. */
const BALL_MIDDLE = V(0, 0.175, 0.21);

/** The attendant with his real body if its models are here, or boxes. */
export const AttendantBody = function (): AttendantLook { return attendantReady() ? new RealAttendant() : new PlainAttendant(); } as unknown as new () => AttendantLook;
