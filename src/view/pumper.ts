import * as THREE from 'three';
import { Pumper, PUMPER_BONES, pumperReady, type PumperSkin } from '../assets/pumper';
import { makeCan, makeNozzle } from '../assets/station';
import { PUMPER, PUMPER_ACTS, PUMPER_DEATH as END, PUMPER_DRINKS, PUMPER_SCENE as SCENE } from '../data/pumper';
import { clamp, lerp, makeRng } from '../sim/math';
import { legTo, pace } from './attendant';
import { Flare } from './flare';
import { Fuel } from './fuel';
import { Hose, HOSE_SNAP } from './hose';
import { armTo, chestOf, head, Jolt, spine } from './motion';
import { PlainPumper, type PumperLook, type PumperPose } from './pumperstage';
import { Grip, shake } from './seizure';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion();
const smooth = (t: number) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };
const over = (t: number, a: number, b: number) => smooth((t - a) / (b - a));
/** Up from 0 at `at` and back down, `wide` seconds to each side. */
const bump = (t: number, at: number, wide: number) => smooth(1 - Math.abs(t - at) / wide);
const e1 = new THREE.Euler(), q1 = Q(), q2 = Q(), v1 = V(), v2 = V(), ONE = V(1, 1, 1);
const turned = (out: THREE.Quaternion, x: number, y = 0, z = 0) => out.setFromEuler(e1.set(x, y, z, 'YXZ'));

// ---- what he does with his body, as numbers that flow into each other. Metres, seen from between his feet: x to his left, y up, z ahead.

interface Shape {
  /** Height and place of his hips, then how far they are tipped, turned and rolled. */
  hips: number[];
  /** Back: bent, turned, rolled. */
  back: number[];
  /** Head: nod, turn, tilt, and how far his jaw hangs open. */
  head: number[];
  /** Where the middle of each fist is, and which way what it holds points: up, and to his left. */
  right: number[]; left: number[];
  /** How far each hand is closed, right and left. */
  fists: number[];
  /** Each ankle: out, ahead and off the ground. Left, then right. */
  feet: number[];
  /** How far his knees are on the ground. */
  knees: number[];
}
const PARTS = ['hips', 'back', 'head', 'right', 'left', 'fists', 'feet', 'knees'] as const;
/** Nozzle at his hip and the flare held away from him like a torch. */
const STAND: Shape = { hips: [0.945, -0.05, 0.12, -0.22, 0], back: [0.34, 0.10, 0.04], head: [-0.34, 0.12, 0.10, 0.2], right: [-0.25, 1.02, 0.30, -0.35, 0.05], left: [0.47, 1.26, 0.20, 1.15, 0.5], fists: [1.35, 1.35], feet: [0.17, 0.10, 0, -0.17, -0.14, 0], knees: [0] };
const shape = (s: Partial<Shape>, from = STAND): Shape => ({ ...from, ...s });
function between(a: Shape, b: Shape, k: number): Shape { return Object.fromEntries(PARTS.map((p) => [p, a[p].map((v, n) => lerp(v, b[p][n], k))])) as unknown as Shape; }
/** Along through some shapes, each with the time it is reached. */
function along(t: number, keys: readonly (readonly [number, Shape])[]): Shape {
  let i = 0;
  while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
  const [t0, a] = keys[i], [t1, b] = keys[Math.min(i + 1, keys.length - 1)];
  return between(a, b, t1 > t0 ? smooth((t - t0) / (t1 - t0)) : 1);
}

/** The nozzle out in front of him and the flare held to its mouth. */
const LIGHT = shape({ hips: [0.91, -0.06, 0.10, -0.30, 0], back: [0.26, 0.16, 0], head: [-0.22, 0.05, 0.12, 0.35], right: [-0.10, 1.24, 0.46, 0.02, 0], left: [0.13, 1.20, 0.56, 0.42, -1.05], feet: [0.20, 0.22, 0, -0.22, -0.22, 0] });
/** Braced against the push of it. */
const FIRE = shape({ hips: [0.86, -0.12, 0.02, -0.32, 0], back: [0.20, 0.22, 0], head: [-0.16, 0.08, 0.10, 0.75], right: [-0.11, 1.22, 0.47, 0.02, 0], left: [0.50, 1.36, 0.16, 1.0, 0.7], feet: [0.24, 0.30, 0, -0.25, -0.30, 0] });
/** The short one: thrown at somebody close by, from low down. */
const LUNGE = shape({ hips: [0.84, 0.10, 0.26, -0.38, 0], back: [0.32, 0.26, 0], head: [-0.42, 0.10, 0, 0.8], right: [-0.12, 1.12, 0.66, -0.05, 0], left: [0.52, 1.30, 0.0, 0.8, 1.2], feet: [0.20, 0.42, 0, -0.24, -0.26, 0] });
const COIL = shape({ hips: [0.84, -0.14, 0.16, -0.45, 0], back: [0.38, -0.05, 0], head: [-0.42, 0.35, 0, 0.25], right: [-0.18, 1.12, 0.34, 0.0, 0], left: [0.02, 1.08, 0.46, 0.42, -1.05], feet: [0.18, 0.16, 0, -0.22, -0.26, 0] });
/** Wound up low against the turn, and then all the way round on one leg, the fire at arm's length and the flare out behind him. */
const WOUND = shape({ hips: [0.76, 0.0, 0.16, 0.75, 0], back: [0.42, 0.75, 0.05], head: [-0.42, -0.95, 0, 0.6], right: [0.16, 1.02, 0.34, -0.1, 0.9], left: [0.44, 0.92, -0.34, 0.2, 2.2], feet: [0.24, 0.16, 0, -0.26, -0.12, 0] });
/** The same for a turn to his left. */
const WOUND_LEFT = shape({ hips: [0.76, 0.0, 0.16, -0.65, 0], back: [0.42, -0.60, -0.05], head: [-0.42, 0.85, 0, 0.6], right: [-0.46, 1.00, 0.06, -0.1, -0.7], left: [0.08, 1.10, 0.50, 0.42, -0.9], feet: [0.26, -0.12, 0, -0.24, 0.16, 0] });
const SPIN = shape({ hips: [0.90, 0.02, 0.10, -0.20, -0.16], back: [0.16, -0.10, -0.16], head: [-0.30, 0.20, 0.10, 1], right: [-0.22, 1.20, 0.60, -0.04, 0], left: [0.74, 1.50, -0.30, 0.5, 2.3], feet: [0.03, 0.02, 0, -0.42, -0.42, 0.34] });
/** It leaves him giddy. */
const GIDDY = shape({ hips: [0.84, 0.10, 0.20, -0.15, 0.16], back: [0.38, 0.20, 0.20], head: [0.05, 0.25, 0.35, 0.8], right: [-0.42, 0.98, 0.26, -0.6, -0.5], left: [0.62, 1.28, 0.10, 0.6, 1.2], feet: [0.30, 0.06, 0, -0.22, 0.20, 0] });
/** Flare between his teeth, a can in his left hand. */
const DIG = shape({ hips: [0.86, -0.06, 0.28, 0.25, 0.05], back: [0.46, 0.35, 0.1], head: [-0.40, -0.3, 0, 0.3], right: [-0.30, 1.0, 0.22, -0.5, -0.2], left: [0.36, 0.74, 0.02, 0, 0], feet: [0.22, -0.18, 0, -0.18, 0.18, 0] });
const COCKED = shape({ hips: [0.88, -0.16, -0.04, 0.55, 0], back: [-0.10, 0.65, -0.12], head: [-0.14, -0.85, 0, 0.3], right: [-0.30, 1.22, 0.40, 0.1, 0.1], left: [0.66, 1.62, -0.66, 0, 0], feet: [0.22, -0.30, 0, -0.18, 0.24, 0] });
const THROWN = shape({ hips: [0.90, 0.10, 0.20, -0.25, 0], back: [0.22, -0.40, 0.05], head: [-0.32, 0.45, 0, 0.3], right: [-0.36, 1.02, 0.02, -0.5, -0.5], left: [0.24, 1.96, 0.40, 0, 0], feet: [0.20, 0.10, 0.02, -0.18, 0.26, 0] });
const FOLLOW = shape({ hips: [0.87, 0.14, 0.34, -0.45, 0], back: [0.46, -0.55, 0.05], head: [-0.55, 0.65, 0, 0.3], right: [-0.36, 0.98, -0.02, -0.5, -0.5], left: [-0.10, 1.05, 0.56, 0, 0], feet: [0.20, 0.30, 0, -0.18, 0.22, 0] });
const HIT = shape({ hips: [0.88, -0.14, -0.12, 0.3, 0], back: [-0.12, 0.3, 0.15], head: [0.25, 0.4, 0.3, 0.8], right: [-0.44, 1.12, 0.18, 0.4, -0.7], left: [0.55, 1.12, 0.05, 0.7, 1.2] });
const STAGGER = shape({ hips: [0.86, 0.02, 0.34, 0.1, 0], back: [0.52, 0.15, 0.1], head: [-0.12, -0.1, 0.25, 0.7], right: [-0.34, 0.86, 0.30, -0.8, 0.3], left: [0.34, 0.98, 0.30, 0.2, 0.9] });

/** He throws his head back and holds the nozzle over his open mouth. The flare stays far away from it. */
const LIFT = shape({ hips: [0.84, -0.02, 0.18, -0.10, 0], back: [0.34, 0.05, 0], head: [-0.10, 0, 0, 0.6], right: [-0.22, 1.30, 0.42, 0.5, 0], left: [0.60, 1.20, 0.10, 0.9, 1.2], feet: [0.27, 0.10, 0, -0.27, -0.10, 0] });
const DRINK = shape({ hips: [0.90, 0.16, -0.26, 0, 0], back: [-0.52, 0, 0], head: [-0.85, 0, 0, 1.2], right: [-0.20, 1.94, 0.00, -2.15, -1.1], left: [0.80, 1.42, -0.16, 0.6, 1.4], fists: [1.35, 1.35], feet: [0.30, 0.16, 0, -0.30, -0.02, 0] });
/** One swallow goes through all of him. */
const SWALLOW = shape({ hips: [0.80, 0.24, -0.34, 0, 0], back: [-0.66, 0, 0], head: [-0.72, 0, 0, 0.75], right: [-0.20, 1.80, -0.04, -2.25, -1.1], left: [0.88, 1.62, -0.10, 1.0, 1.4] }, DRINK);
/** Fire comes up again. */
const BELCH = shape({ hips: [0.82, -0.10, 0.40, 0, 0], back: [0.42, 0, 0], head: [-0.62, 0, 0, 1.2], right: [-0.52, 1.02, 0.06, -0.4, -0.8], left: [0.66, 1.30, -0.12, 0.8, 1.3], feet: [0.28, 0.24, 0, -0.28, -0.20, 0] });

// The opening.
const EMPTY = shape({ hips: [0.965, -0.02, 0.08, 0, 0], back: [0.30, 0, 0.05], head: [-0.25, 0, 0.30, 0.15], right: [-0.31, 0.86, 0.10, -1.0, 0], left: [0.31, 0.86, 0.10, -1.0, 0], fists: [0.6, 0.6], feet: [0.14, 0.02, 0, -0.14, -0.02, 0] });
const CHAMBER = shape({ hips: [0.95, -0.12, -0.16, 0.25, 0], back: [0.42, -0.2, 0], head: [-0.30, 0, 0, 0.5], right: [-0.46, 1.10, 0.12, 0, 0], left: [0.44, 1.12, 0.24, 0, 0], fists: [1.6, 1.6], feet: [0.13, -0.10, 0, -0.10, 0.22, 0.72] }, EMPTY);
const KICK = shape({ hips: [0.92, 0.12, -0.42, 0.45, 0], back: [0.40, -0.25, 0], head: [-0.15, 0, 0, 1], right: [-0.52, 0.98, -0.16, 0, 0], left: [0.50, 1.18, 0.20, 0, 0], fists: [1.6, 1.6], feet: [0.13, -0.10, 0, -0.06, 0.95, 0.82] }, EMPTY);
const STEPS = shape({ hips: [0.86, 0.20, 0.26, 0, 0], back: [0.42, 0, 0], head: [-0.45, 0, 0, 0.8], fists: [1.2, 1.2], right: [-0.40, 0.95, 0.10, 0, 0], left: [0.40, 0.95, 0.10, 0, 0], feet: [0.14, -0.22, 0, -0.14, 0.52, 0] }, EMPTY);
const RUN = shape({ hips: [0.93, 0.0, 0.26, 0, 0], back: [0.34, 0, 0], head: [-0.45, 0, 0.1, 0.6], right: [-0.32, 1.06, 0.16, -0.2, 0.4], left: [0.32, 1.06, 0.16, -0.2, -0.4], fists: [0.9, 0.9], feet: [0.12, 0.0, 0, -0.12, 0.0, 0] }, EMPTY);
/** At the pump: his right hand on the nozzle, his left flat against the machine. */
const GRAB = shape({ hips: [0.90, 0.10, 0.22, 0.20, 0], back: [0.28, -0.25, 0], head: [-0.05, -0.30, 0, 0.4], right: [-0.38, 0.98, 0.64, -0.9, 0], left: [0.22, 1.18, 0.55, 0.9, 0], fists: [1.35, 0.1], feet: [0.18, 0.26, 0, -0.16, -0.12, 0] });
const HAUL = shape({ hips: [0.86, -0.12, 0.02, 0.10, 0], back: [0.18, -0.12, 0], head: [-0.20, -0.25, 0, 0.8], right: [-0.38, 0.98, 0.62, -0.9, 0], left: [0.22, 1.18, 0.53, 0.9, 0], fists: [1.5, 0.1], feet: [0.20, 0.30, 0, -0.18, -0.22, 0] });
const TORN = shape({ hips: [0.92, -0.16, -0.08, -0.5, 0], back: [0.0, -0.45, 0], head: [-0.10, 0.2, 0, 1], right: [-0.52, 1.30, 0.05, 0.6, -0.8], left: [0.40, 1.02, 0.30, 0.2, 0.4], fists: [1.35, 0.5], feet: [0.20, 0.16, 0, -0.20, -0.30, 0] });
const BELT = shape({ hips: [0.94, -0.05, 0.10, -0.15, 0], back: [0.30, 0.12, 0.08], head: [0.15, 0.35, 0.05, 0.2], right: [-0.30, 1.02, 0.26, -0.5, -0.2], left: [0.24, 1.10, 0.08, 1.35, 0], fists: [1.35, 1.2] });
const BITE = shape({ hips: [0.95, -0.05, 0.06, -0.15, 0], back: [0.20, 0.05, 0], head: [-0.02, 0.10, 0.1, 0.5], right: [-0.26, 1.05, 0.30, -0.3, 0], left: [0.20, 1.52, 0.24, 0.1, -1.35], fists: [1.35, 1.35] });
const SPIT = shape({ hips: [0.95, -0.05, 0.02, -0.25, 0], back: [0.16, 0.10, 0], head: [-0.15, -0.55, 0.1, 0.5], right: [-0.12, 1.16, 0.38, 0.0, 0.2], left: [0.40, 1.48, 0.30, 0.4, -0.9], fists: [1.35, 1.35] });
const STRIKE = shape({ hips: [0.93, -0.05, 0.10, -0.25, 0], back: [0.28, 0.10, 0], head: [0.05, 0.0, 0.1, 0.4], right: [-0.10, 1.16, 0.40, 0.1, 0.3], left: [0.10, 1.24, 0.46, 0.6, -1.0], fists: [1.35, 1.35] });
/** The flare over his head, burning. */
const TORCH = shape({ hips: [0.965, -0.03, -0.04, -0.2, 0], back: [0.02, 0.15, -0.05], head: [-0.42, 0.35, 0.1, 0.5], right: [-0.32, 1.02, 0.24, -0.4, -0.2], left: [0.36, 1.92, 0.16, 1.4, 0], fists: [1.35, 1.35] });
const SCREAM = shape({ hips: [0.88, -0.14, -0.10, -0.25, 0], back: [-0.12, 0.15, 0], head: [-0.50, 0.05, 0, 1], right: [-0.13, 1.30, 0.44, 0.22, 0], left: [0.60, 1.55, 0.02, 0.9, 1.2], feet: [0.26, 0.26, 0, -0.26, -0.28, 0] }, FIRE);

// The end.
/** Bound: his arms are held against him, and he looks at what holds them. */
const BOUND = shape({ hips: [0.92, -0.02, 0.10, 0, 0], back: [0.18, 0, 0], head: [0.32, 0.2, 0.1, 0.5], right: [-0.20, 1.02, 0.20, 0.1, 0.5], left: [0.25, 0.98, 0.20, 0.5, -0.2], feet: [0.09, 0.04, 0, -0.09, -0.04, 0] });
const TUG = shape({ hips: [0.80, 0.34, 0.62, 0, 0], back: [0.46, 0, 0], head: [-0.75, 0, 0, 1], right: [-0.19, 0.92, 0.52, 0.0, 0.4], left: [0.24, 0.90, 0.52, 0.4, -0.2], feet: [0.12, 0.34, 0, -0.12, -0.24, 0] }, BOUND);
const JERKED = shape({ hips: [0.90, -0.20, -0.26, 0, 0], back: [-0.05, 0.15, 0.1], head: [0.35, 0.2, 0, 0.7], right: [-0.20, 1.04, 0.00, 0.2, 0.5], left: [0.25, 1.00, 0.02, 0.5, -0.2], feet: [0.12, 0.02, 0, -0.12, -0.10, 0] }, BOUND);
const PITCHED = shape({ hips: [0.72, 0.30, 0.75, 0, 0.05], back: [0.40, 0.1, 0], head: [-0.35, 0, 0, 0.9], right: [-0.24, 0.70, 0.66, -0.4, 0.4], left: [0.34, 0.66, 0.70, -0.2, -0.2], feet: [0.18, 0.46, 0, -0.14, -0.30, 0.05] }, BOUND);
/** He turns to see what is coming up the hose at him. */
const SEES = shape({ hips: [0.92, -0.04, 0.12, -0.2, 0], back: [0.26, -0.1, 0], head: [0.10, -0.1, 0.15, 0.5], right: [-0.27, 1.00, 0.32, -0.3, 0.1], left: [0.36, 1.02, 0.34, 0.2, 0], fists: [1.35, 0.4] }, BOUND);
const ABLAZE = shape({ hips: [0.93, -0.08, -0.12, 0, 0], back: [-0.24, 0, 0], head: [-0.55, 0, 0, 1], right: [-0.66, 1.60, 0.10, 0.5, -1.2], left: [0.68, 1.66, 0.06, 0.6, 1.2], fists: [1.35, 0.4], feet: [0.20, 0.06, 0, -0.20, -0.08, 0] });
const DOUBLED = shape({ hips: [0.82, -0.12, 0.45, 0, 0], back: [0.62, 0, 0], head: [-0.2, 0, 0, 1], right: [-0.42, 0.95, 0.52, 0.2, 0.2], left: [0.40, 1.05, 0.52, 0.2, 0.2], fists: [1.35, 0.8], feet: [0.19, 0.12, 0, -0.19, -0.10, 0] });
const KNEEL = shape({ hips: [0.50, -0.04, 0.02, 0, 0], back: [0.22, 0, 0.05], head: [-0.30, 0, 0.1, 1], right: [-0.40, 0.92, 0.36, 0.3, 0], left: [0.40, 0.98, 0.36, 0.4, 0], fists: [1.35, 1.0], feet: [0.16, -0.46, 0.02, -0.16, -0.46, 0.02], knees: [1] });
/** On his back, knees drawn up and fists raised like a boxer, as fire leaves people. */
const LIES = shape({ hips: [0.13, -0.30, -1.44, 0, 0.05], back: [0.22, 0.05, 0.06], head: [-0.42, 0.25, 0.1, 0.9], right: [-0.25, 0.50, -0.66, 1.0, 0.6], left: [0.24, 0.52, -0.72, 1.2, -0.5], fists: [1.45, 1.6], feet: [0.25, 0.10, 0.01, -0.21, 0.02, 0.01], knees: [0] });
const SETTLED = shape({ hips: [0.115, -0.30, -1.48, 0, 0.06], back: [0.18, 0.05, 0.07], head: [-0.52, 0.42, 0.1, 1.15], right: [-0.27, 0.47, -0.62, 0.9, 0.6], left: [0.26, 0.48, -0.68, 1.1, -0.5] }, LIES);

/** What he is doing now, and how quickly he gets there: the share left after a second is e to the minus that. */
function doing(b: PumperPose): [Shape, number] {
  const { t, phase, act } = b;
  if (b.dead >= 0) {
    const d = b.dead, [p1, p2, p3] = END.pulls, { knees, falls } = END;
    return [along(d, [
      [0, STAGGER], [0.5, BOUND], [END.wound, BOUND], [p1 - 0.16, between(BOUND, JERKED, 0.7)], [p1 + 0.04, TUG], [p1 + 0.16, TUG], [p1 + 0.34, JERKED], [p2 - 0.12, between(BOUND, JERKED, 0.8)], [p2 + 0.04, TUG], [p2 + 0.18, TUG], [p2 + 0.36, JERKED],
      [p3 - 0.14, JERKED], [p3, TUG], [p3 + 0.22, PITCHED], [p3 + 0.55, SEES], [END.burns - 0.05, SEES], [END.burns + 0.16, ABLAZE], [END.burns + 0.7, DOUBLED], [END.burns + 1.1, ABLAZE], [END.burns + 1.6, DOUBLED], [knees, KNEEL], [falls - 0.55, KNEEL], [falls, LIES], [END.out, LIES], [END.out + 0.35, SETTLED],
    ]), 40];
  }
  if (b.scene >= 0 && b.scene < SCENE.ends) {
    const { kick, open, pump, nozzle, flare, light, points, fire, dies, ends } = SCENE;
    return [along(b.scene, [
      [0.35, EMPTY], [kick - 0.14, CHAMBER], [kick, KICK], [kick + 0.07, KICK], [kick + 0.32, EMPTY], [open - 0.42, EMPTY], [open - 0.15, CHAMBER], [open, KICK], [open + 0.10, KICK], [open + 0.36, STEPS], [open + 0.55, RUN], [pump - 0.12, RUN], [pump + 0.25, GRAB], [pump + 0.42, HAUL], [pump + 0.55, GRAB], [nozzle, HAUL],
      [nozzle + 0.14, TORN], [nozzle + 0.32, TORN], [flare - 0.06, BELT], [flare + 0.10, BELT], [flare + 0.28, BITE], [flare + 0.34, BITE], [flare + 0.44, SPIT], [light - 0.06, STRIKE], [light + 0.02, STRIKE], [light + 0.28, TORCH], [points - 0.12, TORCH], [points + 0.14, LIGHT], [fire, LIGHT], [fire + 0.25, SCREAM], [dies, SCREAM], [ends, STAND],
    ]), 40];
  }
  if (act === 'line' || act === 'sweep' || act === 'burst' || act === 'shot') {
    const low = act === 'burst', LIT = low ? COIL : LIGHT, OUT = low ? LUNGE : FIRE;
    if (phase === 'windup') return [along(t * PUMPER_ACTS[act].windup, [[0, STAND], [low ? 0.2 : 0.28, LIT]]), 26];
    if (phase === 'hit') return [act === 'shot' ? along(t, [[0, LIGHT], [0.3, FIRE], [0.7, FIRE], [1, LIGHT]]) : along(t * PUMPER_ACTS[act].hit, [[0, between(LIT, OUT, 0.25)], [0.16, OUT]]), 24];
    return [along(t, [[0, OUT], [0.25, OUT], [1, STAND]]), 12];
  }
  if (act === 'spin') {
    const low = b.turns > 0 ? WOUND_LEFT : WOUND;
    if (phase === 'windup') return [along(t, [[0, STAND], [0.45, LIGHT], [1, low]]), 28];
    return phase === 'hit' ? [along(t, [[0, low], [0.14, SPIN], [0.92, SPIN], [1, GIDDY]]), 32] : [along(t, [[0, GIDDY], [0.6, GIDDY], [1, STAND]]), 14];
  }
  if (act === 'toss') {
    if (phase === 'windup') return [along(t, [[0, STAND], [0.45, BITE], [0.6, BITE], [1, DIG]]), 22];
    return phase === 'hit' ? [along(t, [[0, DIG], [0.30, COCKED], [0.42, COCKED], [0.6, THROWN], [0.8, FOLLOW], [1, DIG]]), 45] : [along(t, [[0, FOLLOW], [0.5, BITE], [1, STAND]]), 16];
  }
  if (act === 'drink') {
    if (phase === 'windup') return [along(t, [[0, STAND], [0.4, LIFT], [1, DRINK]]), 24];
    return phase === 'hit' ? [between(DRINK, SWALLOW, gulp(b)), 40] : [along(t, [[0, DRINK], [0.32, BELCH], [0.7, BELCH], [1, STAND]]), 22];
  }
  if (act === 'reel') return b.speed > 0.5 ? [STAGGER, 12] : phase === 'windup' ? [HIT, 30] : [between(HIT, STAND, phase === 'hit' ? 0.4 : t), 9];
  return [STAND, 10];
}

/** 0 to 1: how far he is into a swallow. */
const gulp = (b: PumperPose) => (b.act === 'drink' && b.phase === 'hit' ? Math.max(...PUMPER_DRINKS.gulps.map((at) => bump(b.t * PUMPER_ACTS.drink.hit, at + 0.05, 0.25))) : 0);
const drinks = (b: PumperPose) => (b.act !== 'drink' || b.dead >= 0 ? 0 : b.phase === 'windup' ? over(b.t, 0.8, 1) : b.phase === 'hit' ? 1 : 1 - over(b.t, 0, 0.12));

const SIDES = [['L', 1], ['R', -1]] as const;
/** The middle of a fist seen from its wrist, with the hand hanging down: toward the palm, down, toward the thumb. */
const PALM = V(0.032, -0.078, 0.012);
/** How what each hand holds lies in it: slanted from the thumb toward the fingers. */
/** How far the fingers of Brandon's attendant are closed before anything closes them. The right ones always are. */
const OPEN = 0.6;
const SLANT = { L: 0.35, R: 0.95 } as const;

class RealPumper implements PumperLook {
  readonly root = new THREE.Group();
  readonly popped: THREE.Vector3[] = [];
  private readonly skin: PumperSkin = { ice: { value: 0 }, shock: { value: 0 }, burn: { value: 0 }, blood: { value: 0 }, embers: { value: 0.6 }, charred: { value: 0 }, time: { value: 0 } };
  private readonly man = new Pumper(this.skin);
  private readonly nozzle = makeNozzle();
  private readonly torch = new Flare();
  private readonly line = new Hose();
  private readonly fuel = new Fuel();
  private readonly now: Shape = shape({});
  private readonly rng = makeRng(911);
  private readonly grip = new Grip();
  private readonly jolt = new Jolt();
  private readonly held = { on: false, at: V(), turn: Q() };
  private hurt = 0;
  private wasScene = -1;
  private wasDead = -1;
  private wasHeading = 0;
  /** Small steps he takes as he turns on the spot, and how much he does so. */
  private shuffle = 0;
  private turning = 0;
  /** Where the flare fell. */
  private readonly dropped = { from: V(), turn: Q(), set: false };
  private readonly push = V();

  constructor() {
    if (this.man.hold) this.nozzle.clear();
    this.root.add(this.man.root, this.nozzle, this.torch.root, this.line.mesh, this.fuel.root);
    this.nozzle.traverse((o) => { o.castShadow = true; });
  }

  pose(dt: number, b: PumperPose, time: number): void {
    const { man, skin, now, jolt } = this, dead = b.dead >= 0, d = b.dead, ease = (rate: number) => 1 - Math.exp(-rate * dt);
    this.popped.length = 0;
    skin.ice.value += (Number(b.frozen && !dead) - skin.ice.value) * ease(b.frozen ? 9 : 4);
    skin.burn.value += (Number(b.burning && !dead) - skin.burn.value) * ease(4);
    if (b.frozen && !dead) return;
    skin.time.value = time;
    const seized = this.grip.update(dt, b.electric && !dead);
    skin.shock.value = seized * (0.5 + 0.5 * shake(time * 18, 3));
    skin.blood.value += ((1 - b.health) * 0.75 - skin.blood.value) * ease(2);
    if (b.hurt > this.hurt + 0.3) jolt.hit((this.rng() - 0.3) * b.hurt * 1.6, (this.rng() - 0.5) * b.hurt * 2.4, (this.rng() - 0.5) * b.hurt * 1.6);
    this.hurt = b.hurt; jolt.update(dt);

    const scene = b.scene >= 0 && !dead, s = scene ? b.scene : Infinity, has = s >= SCENE.nozzle, lit = s >= SCENE.light && (!dead || d < END.out);
    // Embers in his scars flare up with every flame, and at the end they are all that lives in him.
    const hot = dead ? (d < END.burns ? 0.7 : lerp(2.4, 0.16, over(d, END.out - 0.4, END.out + 5))) : 0.45 + 0.25 * b.anger + 0.9 * b.fire + drinks(b) * (0.9 + 1.7 * gulp(b));
    skin.embers.value += (hot - skin.embers.value) * ease(dead ? 12 : 7);
    skin.charred.value = dead ? over(d, END.burns, END.falls - 0.5) : 0;
    man.show(dead && d >= END.falls - 0.35 ? 'char' : 'body');

    const [to, rate] = doing(b), leaps = (scene && Math.abs(s - this.wasScene) > 0.4) || (dead && this.wasDead >= 0 && d - this.wasDead > 0.4), k = leaps ? 1 : ease(rate);
    for (const part of PARTS) to[part].forEach((v, i) => { now[part][i] += (v - now[part][i]) * k; });

    // ---- where he stands
    const spin = Math.abs(((b.heading - this.wasHeading + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
    this.wasHeading = b.heading;
    let yaw = b.heading, ahead = 0, aside = 0;
    // He drinks with his front to the camera, so that everybody sees what he is up to.
    const shows = b.act !== 'drink' || dead ? 0 : b.phase === 'windup' ? over(b.t, 0, 0.8) : b.phase === 'hit' ? 1 : 1 - over(b.t, 0.55, 1);
    yaw -= shows * (((b.heading + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI);
    if (scene) ahead = 0.42 * over(s, 0.1, 0.6) * (1 - over(s, SCENE.open + 0.4, SCENE.open + 0.9));
    if (dead) {
      const [p1, p2, p3] = END.pulls, sees = over(d, p3 + 0.2, END.burns - 0.15), mad = over(d, END.burns, END.burns + 0.4) * (1 - over(d, END.knees - 0.5, END.knees));
      yaw += TURNS * Math.PI * 2 * wound(d) + sees * SEEN + mad * (Math.sin((d - END.burns) * 3.6) * 0.75);
      ahead = 0.20 * bump(d, p1 + 0.08, 0.3) + 0.30 * bump(d, p2 + 0.1, 0.32) + lerp(0, 0.85, over(d, p3 - 0.05, p3 + 0.35)) + 0.25 * mad * Math.sin((d - END.burns) * 2.9);
      aside = 0.10 * Math.sin(d * 4.4) * (1 - over(d, END.wound - 0.4, END.wound)) + 0.22 * mad * Math.sin((d - END.burns) * 4.3 + 1);
    }
    const fx = Math.sin(b.heading), fz = Math.cos(b.heading);
    man.root.position.set(b.x + fx * ahead + fz * aside, 0, b.z + fz * ahead - fx * aside);
    man.root.quaternion.setFromAxisAngle(v1.set(0, 1, 0), yaw);
    const wild = dead ? over(d, END.burns, END.burns + 0.15) * (1 - over(d, END.falls - 0.2, END.out)) : 0;
    this.lay(b, dt, time, seized, wild, dead ? bump(d, 1.1, 1.3) + mad(d) : spin / Math.max(dt, 0.001));
    man.root.updateMatrixWorld(true);

    // ---- what he holds
    const { nozzle, torch, line, held } = this, on = Number(has);
    nozzle.visible = has; man.bones.nozzle.scale.setScalar(has ? 1 : 1e-4);
    this.inHand('R', nozzle.position, nozzle.quaternion);
    this.flareAt(b, s, dt, time, lit);
    held.on = !dead && b.act === 'toss' && (b.phase === 'windup' ? b.t > 0.8 : b.phase === 'hit' && (b.t < TOSSED || (b.t > 0.88 && b.throws < b.cans)));
    if (held.on) {
      const wrist = man.bones.handL.getWorldPosition(v1), way = man.way('handL', q1);
      held.at.copy(PALM).applyQuaternion(way).add(wrist).sub(this.root.getWorldPosition(v2));
      held.turn.copy(way).multiply(q2.setFromAxisAngle(v2.set(0, 1, 0), -Math.PI / 2));
    }
    line.mesh.visible = !!b.pump && on > 0;
    if (b.pump && has) {
      const end = V().copy(man.nozzle.hose).applyQuaternion(nozzle.quaternion).add(nozzle.position), back = V().copy(man.nozzle.back).applyQuaternion(nozzle.quaternion), out = V(0, 0, 1);
      line.update(dt, { from: V(b.pump.x, b.pump.y, b.pump.z), out, to: end, back, fresh: this.wasScene < SCENE.nozzle && scene || leaps, dead: d, wound: dead ? wound(d) : 0, body: man, taut: dead ? Math.max(...END.pulls.map((at) => bump(d, at + 0.04, 0.24))) : 0 });
    }
    torch.update(time);
    this.fuel.update(dt, drinks(b), this.muzzle().at, this.mouth(), gulp(b));
    if (dead && d >= END.burns && this.wasDead < END.burns) for (const j of ['chest', 'head', 'handL'] as const) this.popped.push(man.bones[j].getWorldPosition(V()));
    this.wasScene = scene ? b.scene : -1; this.wasDead = d;
  }

  /** Lays his body along the shape he is in, and adds steps, breath and everything that shakes him. */
  private lay(b: PumperPose, dt: number, time: number, seized: number, wild: number, spin: number): void {
    const { man, now: n, jolt } = this, { bones, person: p } = man, dead = b.dead >= 0, out = dead && b.dead > END.falls;
    const fast = clamp((b.speed - PUMPER.walk) / (PUMPER.run - PUMPER.walk), 0, 1), walks = dead ? 0 : clamp(b.speed / (PUMPER.walk * 0.7), 0, 1);
    this.turning += (clamp(spin / 1.6, 0, 1) * (1 - walks) - this.turning) * (1 - Math.exp(-9 * dt));
    // On the turning leg there are no steps.
    if (out || (b.act === 'spin' && b.phase !== 'recover')) this.turning = 0;
    this.shuffle += dt * 1.7 * this.turning;
    const gait = walks > 0.02 ? b.gait : this.shuffle, wave = gait * Math.PI * 2, reels = b.act === 'reel' && !dead ? 1 : 0;
    const ground = lerp(0.62, 0.40, fast), stride = lerp(PUMPER.stride[0], PUMPER.stride[1], fast) * ground * 0.5 * walks;
    const fit = seized * 0.9 + wild * 0.55, j = (i: number, rate = 17) => shake(time * rate, i) * fit * (0.4 + 0.6 * Math.abs(shake(time * 4.1, i + 60)));
    const breath = out ? 0 : Math.sin(time * 2.3), fire = dead ? 0 : b.fire, rock = Math.sin(wave) * walks;
    // Every flame pushes the nozzle back into him.
    this.push.z += (-fire * 0.05 - this.push.z) * (1 - Math.exp(-30 * dt));
    const kick = this.push.z, tremble = (i: number) => fire * 0.008 * shake(time * 34, i);

    const [hy, hz, pitch, yaw, roll] = n.hips, bob = walks * (fast > 0.5 ? -0.045 : 0.018) * Math.cos(wave * 2);
    const hx = rock * -0.03 + reels * 0.09 * Math.sin(time * 5.3);
    bones.hips.position.set(hx + j(1) * 0.03, hy - bob - walks * 0.012 + breath * 0.004, hz + kick * 0.5 + j(2) * 0.03);
    const hips = turned(Q(), pitch + j(3) * 0.1 + fast * walks * 0.06, yaw * (1 - walks * 0.6) + Math.cos(wave) * 0.20 * walks, roll + rock * 0.05 + reels * 0.12 * Math.sin(time * 5.3));
    man.turn('hips', hips);
    const [bx, by, bz] = n.back, [nx, ny, nz, jaw] = n.head, { x: gx, y: gy, z: gz } = jolt.now;
    spine(p, bx + breath * 0.022 + j(5) * 0.2 + gx * 0.5 - kick * 0.8, by - Math.cos(wave) * 0.28 * walks + j(6) * 0.3 + gy * 0.5, bz + rock * 0.06 + j(7) * 0.2 + gz * 0.5 + reels * 0.12 * Math.sin(time * 4.1));
    // His head never quite stays still.
    const tic = dead ? 0 : Math.max(0, shake(time * 1.3, 52) - 0.55) * 1.6 * shake(time * 21, 53);
    head(p, nx + j(8) * 0.4 - gx * 0.4 + tremble(9) * 3, ny + 0.06 * shake(time * 0.8, 51) * (out ? 0 : 1) + j(9) * 0.5 + tic * 0.4, nz + j(10) * 0.3 + tic * 0.5 + gz * 0.3);
    bones.jaw.rotation.x = clamp(jaw + (out ? 0 : 0.10 * Math.abs(shake(time * 3.1, 54))) + fire * 0.10 * shake(time * 29, 55), 0, 1.2) * 0.55;

    // What he swallows can be seen going down.
    const neck = 1 + 0.35 * gulp(b);
    bones.neck.scale.set(neck, 1, neck); bones.head.scale.set(1 / neck, 1, 1 / neck);

    const [lx, lz, lu, rx, rz, ru] = n.feet, knees = n.knees[0];
    for (const [side, m] of SIDES) {
      const [step, high] = pace(gait + (m > 0 ? 0 : 0.5), ground), [x, z, up] = m > 0 ? [lx, lz, lu] : [rx, rz, ru], rest = man.at[`foot${side}`];
      const share = 1 - walks * 0.85, lift = high * (walks * lerp(0.10, 0.26, fast) + this.turning * 0.07);
      const drag = fast * walks * Math.max(0, -step) * 0.10;
      legTo(man, side, hips, V(x * lerp(1, 0.7, walks) + rest.x * 0, rest.y + up + lift + drag, z * share + step * stride), m * lerp(0.30, 0.12, knees) + (up > 0.3 ? 0 : 0), (1 - knees) * (lift * 2.4 + drag * 5 + (up > 0.3 ? -0.55 : 0)) + knees * 1.25, m * (up > 0.3 || walks > 0.5 ? 0.05 : 0.28), knees);
    }

    chestOf(p);
    const free = b.scene >= 0 && b.scene < SCENE.pump && !dead ? walks : 0;
    for (const [side, m] of SIDES) {
      const [x, y, z, up, turn] = m > 0 ? n.left : n.right, curl = n.fists[m > 0 ? 1 : 0], i = m > 0 ? 11 : 14, swing = Math.sin(wave) * -m;
      const at = V(x + hx * 0.7 + j(i) * 0.10 + tremble(i), y - bob * 0.6 + breath * 0.006 + j(i + 1) * 0.12 + Math.abs(swing) * free * 0.10 + tremble(i + 1), z + (m > 0 ? 0 : kick) + swing * (free * 0.34 + (walks - free) * 0.05) + j(i + 2) * 0.12);
      const throws = b.act === 'toss' && !dead && m > 0 && b.phase !== 'recover' ? (b.phase === 'hit' ? 1 : over(b.t, 0.6, 0.9)) : 0;
      // What it holds points as told, and the hand follows from that.
      const own = m < 0 ? man.hold : null, hand = turned(Q(), -up, turn).multiply(own ? q1.copy(own.turn).invert() : q1.setFromAxisAngle(v1.set(1, 0, 0), -SLANT[side]));
      if (throws > 0) {
        // A thrown thing hangs from an arm that is flung out.
        const shoulder = bones[`arm${side}`].getWorldPosition(V()); man.root.worldToLocal(shoulder);
        const y1 = shoulder.sub(at).normalize(), z1 = V(0, 0.6, 1).addScaledVector(y1, -V(0, 0.6, 1).dot(y1)).normalize();
        hand.slerp(q2.setFromRotationMatrix(new THREE.Matrix4().makeBasis(V().crossVectors(y1, z1), y1, z1)), throws);
      }
      const wrist = at.sub((own ? v2.copy(own.at) : v2.copy(PALM).setX(PALM.x * -m)).applyQuaternion(hand)), shut = man.hold ? (own ? 0 : Math.max(0, curl - OPEN)) : curl;
      armTo(p, side, wrist, V(m * (out ? 1 : 0.7), out ? 0.2 : -0.75, out ? 0.3 : -0.35), hand, shut);
      man.turn(`claw${side}`, turned(q2, 0, 0, -m * shut * 0.95));
    }
  }

  /** Puts something into his hand, in the space of the stage. */
  private inHand(side: 'L' | 'R', at: THREE.Vector3, turn: THREE.Quaternion): void {
    const { man } = this, way = man.way(`hand${side}`, Q()), own = side === 'R' ? man.hold : null;
    at.copy(own ? own.at : PALM); if (side === 'L') at.x *= -1;
    at.applyQuaternion(way).add(man.bones[`hand${side}`].getWorldPosition(v1)).sub(this.root.getWorldPosition(v2));
    turn.copy(way).multiply(own ? own.turn : q1.setFromAxisAngle(v1.set(1, 0, 0), SLANT[side]));
  }

  /** The flare is on his belt, in his left hand, between his teeth, or on the ground. */
  private flareAt(b: PumperPose, s: number, dt: number, time: number, lit: boolean): void {
    const { torch, man, dropped } = this, { root } = torch, d = b.dead;
    root.visible = s >= SCENE.flare - 0.04 && d < END.lit + 1.2;
    torch.lit = lit ? (s === Infinity ? 1 : over(s, SCENE.light, SCENE.light + 0.12)) : 0;
    torch.capped = s < SCENE.flare + 0.36;
    if (d < 0) dropped.set = false;
    if (d >= END.snap + 0.08) {
      // It slips out of his hand, and the fuel does the rest.
      if (!dropped.set) { dropped.set = true; this.inHand('L', dropped.from, dropped.turn); }
      const fall = clamp((d - END.snap - 0.08) / (END.lit - END.snap - 0.08), 0, 1), fx = Math.sin(b.heading), fz = Math.cos(b.heading);
      root.position.set(dropped.from.x - fx * 0.75 * fall, lerp(dropped.from.y, 0.02, fall * fall), dropped.from.z - fz * 0.75 * fall);
      root.quaternion.copy(dropped.turn).slerp(turned(q1, 0, b.heading + 1.2), fall).multiply(q2.setFromAxisAngle(v1.set(1, 0, 0), Math.sin(fall * Math.PI) * 2.2));
      return;
    }
    this.inHand('L', root.position, root.quaternion);
    const teeth = b.act !== 'toss' || d >= 0 ? 0 : b.phase === 'windup' ? over(b.t, 0.42, 0.55) : b.phase === 'hit' ? 1 : 1 - over(b.t, 0.4, 0.55);
    if (teeth <= 0) return;
    const way = man.way('head', Q()), at = V(0.02, 0.005, 0.018).add(man.mouth).applyQuaternion(way).add(man.bones.head.getWorldPosition(v1)).sub(this.root.getWorldPosition(v2));
    root.position.lerp(at, teeth);
    root.quaternion.slerp(way.multiply(turned(q1, 0.12, 1.35)), teeth);
    void dt; void time;
  }

  // ---- for the stage

  private spot(j: 'head' | 'footL' | 'footR' | 'chest'): THREE.Vector3 { return this.man.bones[j].getWorldPosition(V()).sub(this.root.getWorldPosition(v2)); }
  crown(): THREE.Vector3 { return this.spot('head').add(v1.set(0, 0.28, 0)); }
  /** Between his lips. */
  mouth(): THREE.Vector3 { return V().copy(this.man.mouth).applyQuaternion(this.man.way('head', Q())).add(this.spot('head')); }
  /** Which way his body looks. While he drinks that is not `heading`. */
  faces(): number { const way = V(0, 0, 1).applyQuaternion(this.man.root.quaternion); return Math.atan2(way.x, way.z); }
  foot(side: 'L' | 'R'): THREE.Vector3 { return this.spot(`foot${side}`).setY(0); }
  /** The mouth of the nozzle, and the way it points. */
  muzzle(): { at: THREE.Vector3; way: THREE.Vector3 } {
    const { nozzle } = this;
    return { at: V().copy(this.man.nozzle.muzzle).applyQuaternion(nozzle.quaternion).add(nozzle.position), way: V(0, 0, 1).applyQuaternion(nozzle.quaternion) };
  }
  /** Where the flare burns, while it does. */
  flare(): THREE.Vector3 | null { return this.torch.root.visible && this.torch.lit > 0 ? this.torch.tip(V()) : null; }
  can(out: THREE.Matrix4): boolean { if (this.held.on) out.compose(this.held.at, this.held.turn, ONE); return this.held.on; }
  hose(k: number): THREE.Vector3 { return this.line.at(k, V()); }
  readonly snapAt = HOSE_SNAP;

  dispose(): void { this.man.dispose(); this.line.dispose(); this.fuel.dispose(); this.torch.dispose(); }
}

/** Whole turns he makes as the hose winds round him, and how far of that he is after `d` seconds. */
const TURNS = 2;
const wound = (d: number) => over(d, 0.05, END.wound);
/** How he turns round to what comes for him: past his left shoulder. */
const SEEN = 2.5;
const mad = (d: number) => over(d, END.burns, END.burns + 0.3) * (1 - over(d, END.knees - 0.4, END.knees));
/** When a can leaves his hand, as a share of the throw. */
const TOSSED = 0.6;
void PUMPER_BONES; void makeCan;

/** The attendant with his real body if its models are here, or boxes. */
export const PumperBody = function (): PumperLook { return pumperReady() ? new RealPumper() : new PlainPumper(); } as unknown as new () => PumperLook;
