import * as THREE from 'three';
import { AnchorMan, anchorOwn, anchorReady, type AnchorSkin } from '../assets/anchor';
import { ANCHOR, ANCHOR_ACTS, ANCHOR_DEATH as END, ANCHOR_SCENE as SCENE } from '../data/anchor';
import { clamp, lerp, makeRng } from '../sim/math';
import type { AnchorLook, AnchorPose } from './anchorlook';
import { PlainAnchor } from './anchorstage';
import { legTo, pace } from './attendant';
import { Cables, CABLES, type Wish } from './cables';
import { armTo, chestOf, head, Jolt, spine } from './motion';
import { Grip, shake } from './seizure';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion();
const smooth = (t: number) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };
const over = (t: number, a: number, b: number) => smooth((t - a) / (b - a));
/** Up from 0 at `at` and back down, `wide` seconds to each side. */
const bump = (t: number, at: number, wide: number) => smooth(1 - Math.abs(t - at) / wide);
const e1 = new THREE.Euler(), q1 = Q(), q2 = Q(), v1 = V(), v2 = V();
const turned = (out: THREE.Quaternion, x: number, y = 0, z = 0) => out.setFromEuler(e1.set(x, y, z, 'YXZ'));

/** His model is as tall as anybody else. He is not. */
const SIZE = 1.28;

// ---- what he does with his body, as numbers that flow into each other. In metres of the model, seen from between his feet: x to his left, y up, z ahead.

interface Shape {
  /** Height and place of his hips, then how far they are tipped, turned and rolled. */
  hips: number[];
  /** Back: bent, turned, rolled. */
  back: number[];
  /** Head: nod, turn, tilt. */
  head: number[];
  /** How far his jaw hangs open, and how far its halves are apart. */
  jaw: number[];
  /** Each wrist, which way the hand points (0 down, 1.6 ahead, 3.1 up) and turns to his left, and how far it is closed. */
  right: number[]; left: number[];
  /** Each ankle: out, ahead and off the ground. Left, then right. */
  feet: number[];
  /** How far his knees are on the ground. */
  knees: number[];
}
const PARTS = ['hips', 'back', 'head', 'jaw', 'right', 'left', 'feet', 'knees'] as const;
/** As he stood in front of the weather map for thirty years: straight, one hand ready to point at things. */
const STAND: Shape = { hips: [1.022, 0, 0.0, -0.12, 0], back: [-0.04, 0.05, 0], head: [0.06, 0.05, 0.05], jaw: [0.05, 0.02], right: [-0.22, 1.10, 0.30, 1.35, 0.35, 0.45], left: [0.30, 0.86, 0.06, 0.15, 0, 0.5], feet: [0.11, 0.06, 0, -0.11, -0.05, 0], knees: [0] };
const shape = (s: Partial<Shape>, from = STAND): Shape => ({ ...from, ...s });
function between(a: Shape, b: Shape, k: number): Shape { return Object.fromEntries(PARTS.map((p) => [p, a[p].map((v, n) => lerp(v, b[p][n], k))])) as unknown as Shape; }
/** Along through some shapes, each with the time it is reached. */
function along(t: number, keys: readonly (readonly [number, Shape])[]): Shape {
  let i = 0;
  while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
  const [t0, a] = keys[i], [t1, b] = keys[Math.min(i + 1, keys.length - 1)];
  return between(a, b, t1 > t0 ? smooth((t - t0) / (t1 - t0)) : 1);
}

/** Between attacks, the longer the fight goes on: bent forward, arms hanging, jaw loose. */
const LOOSE = shape({ hips: [0.985, -0.04, 0.10, -0.10, 0.02], back: [0.20, 0.08, 0.05], head: [-0.16, 0.06, 0.16], jaw: [0.30, 0.18], right: [-0.31, 0.98, 0.24, 0.8, 0.2, 0.75], left: [0.33, 0.95, 0.20, 0.6, -0.1, 0.8] });
/** In the spotlight: chest out, both arms open for his public. */
const SHOW = shape({ hips: [1.03, 0.02, -0.06, 0, 0], back: [-0.16, 0, 0.04], head: [0.0, 0, 0.10], jaw: [0.22, 0.05], right: [-0.60, 1.30, 0.20, 1.7, -0.9, 0.05], left: [0.60, 1.32, 0.20, 1.7, 0.9, 0.05], feet: [0.15, 0.08, 0, -0.15, -0.05, 0] });
const RUN = shape({ hips: [0.97, 0.02, 0.26, 0, 0], back: [0.26, 0, 0], head: [-0.42, 0, 0.05], jaw: [0.55, 0.35], right: [-0.30, 1.02, 0.12, 0.9, 0.1, 0.9], left: [0.30, 1.02, 0.12, 0.9, -0.1, 0.9], feet: [0.09, 0, 0, -0.09, 0, 0] });

/** The microphone goes round over his head on its cable. */
const LASSO = shape({ hips: [0.98, -0.02, -0.04, 0.35, 0], back: [-0.14, 0.25, 0.10], head: [-0.12, -0.45, 0], jaw: [0.35, 0.2], right: [-0.24, 1.93, 0.06, 2.9, 0, 1.3], left: [0.50, 1.16, 0.26, 1.5, 0.3, 0.2], feet: [0.17, 0.18, 0, -0.15, -0.20, 0] });
/** And then flat round him, at the end of his arm. */
const WHIRL = shape({ hips: [0.95, 0.02, 0.10, 0, 0], back: [0.10, 0, 0], head: [-0.12, 0, 0], jaw: [0.6, 0.45], right: [-0.34, 1.52, 0.40, 1.5, -0.1, 1.3], left: [0.62, 1.38, -0.06, 1.2, 0.9, 0.2], feet: [0.22, 0.14, 0, -0.22, -0.16, 0] });
const WINDS = shape({ hips: [0.98, -0.10, -0.12, 0.50, 0], back: [-0.24, 0.45, 0.10], head: [-0.05, -0.75, 0], jaw: [0.4, 0.2], right: [-0.26, 1.92, -0.22, 3.0, 0, 1.3], left: [0.34, 1.34, 0.46, 1.7, 0, 0.1], feet: [0.14, 0.30, 0, -0.14, -0.24, 0] });
const SLAMMED = shape({ hips: [0.86, 0.14, 0.42, -0.25, 0], back: [0.62, -0.25, 0], head: [-0.65, 0.2, 0], jaw: [0.7, 0.5], right: [-0.08, 0.72, 0.66, 1.0, 0.1, 1.3], left: [0.46, 0.98, -0.24, 0.2, 0.4, 0.6], feet: [0.17, 0.42, 0, -0.15, -0.32, 0] });
/** He leans back and fills his chest... */
const BREATHES = shape({ hips: [0.99, -0.12, -0.22, 0, 0], back: [-0.42, 0, 0], head: [-0.42, 0, 0], jaw: [0.55, 0.25], right: [-0.48, 1.14, -0.24, 0.6, -0.5, 0.1], left: [0.48, 1.14, -0.24, 0.6, 0.5, 0.1], feet: [0.15, 0.20, 0, -0.15, -0.16, 0] });
/** ...and lets everybody have it. */
const SCREAM = shape({ hips: [0.93, 0.04, 0.26, 0, 0], back: [0.30, 0, 0], head: [-0.62, 0, 0], jaw: [1, 1], right: [-0.56, 1.00, -0.18, 0.4, -0.6, 1.0], left: [0.56, 1.00, -0.18, 0.4, 0.6, 1.0], feet: [0.18, 0.30, 0, -0.18, -0.26, 0] });
/** Both hands on a cable, all his weight against it. */
const HAUL = shape({ hips: [0.86, -0.32, -0.28, 0.12, 0], back: [0.06, 0.12, 0], head: [-0.10, 0, 0], jaw: [0.55, 0.3], right: [-0.12, 1.06, 0.36, 1.5, 0.3, 1.3], left: [0.14, 1.12, 0.52, 1.5, -0.3, 1.3], feet: [0.15, 0.32, 0, -0.17, 0.02, 0] });
/** The desk over his head, held from below. */
const HOLDS = shape({ hips: [0.96, 0, -0.04, 0, 0], back: [-0.14, 0, 0], head: [-0.06, 0, 0], jaw: [0.6, 0.4], right: [-0.36, 1.83, 0.02, 2.0, -0.2, 0], left: [0.36, 1.83, 0.02, 2.0, 0.2, 0], feet: [0.18, 0.18, 0, -0.18, -0.16, 0] });
const HURLED = shape({ hips: [0.88, 0.16, 0.36, 0, 0], back: [0.52, 0, 0], head: [-0.62, 0, 0], jaw: [0.9, 0.6], right: [-0.30, 1.14, 0.62, 1.7, 0, 0.1], left: [0.30, 1.14, 0.62, 1.7, 0, 0.1], feet: [0.17, 0.42, 0, -0.17, -0.34, 0] });
/** Two fists, and himself, over somebody's head. */
const RAISED = shape({ hips: [1.03, -0.08, -0.14, 0, 0], back: [-0.40, 0, 0], head: [0.16, 0, 0], jaw: [0.8, 0.6], right: [-0.13, 1.98, -0.12, 3.2, 0.2, 1.4], left: [0.13, 1.98, -0.12, 3.2, -0.2, 1.4], feet: [0.17, 0.14, 0, -0.17, -0.16, 0] });
const SMASHED = shape({ hips: [0.74, 0.12, 0.52, 0, 0], back: [0.80, 0, 0], head: [-0.75, 0, 0], jaw: [0.9, 0.6], right: [-0.12, 0.34, 0.66, 0.9, 0.1, 1.4], left: [0.12, 0.34, 0.66, 0.9, -0.1, 1.4], feet: [0.20, 0.34, 0, -0.20, -0.30, 0] });
/** "...and moving in from the west..." */
const PRESENTS = shape({ hips: [1.02, 0, -0.02, -0.25, 0], back: [-0.06, -0.15, -0.04], head: [0.02, 0.30, 0.10], jaw: [0.14, 0.04], right: [-0.52, 1.62, 0.30, 2.1, -0.5, 0], left: [0.20, 1.10, 0.28, 1.4, -0.5, 0.4], feet: [0.12, 0.04, 0, -0.12, 0.10, 0] });
const SWEEPS = shape({ right: [0.12, 1.66, 0.46, 2.1, 0.4, 0], back: [-0.06, 0.25, 0.04], head: [0.02, -0.15, -0.08] }, PRESENTS);
/** He leans back into two cables. */
const TOWS = shape({ hips: [0.84, -0.36, -0.34, 0, 0], back: [-0.14, 0, 0], head: [0.16, 0, 0], jaw: [0.6, 0.35], right: [-0.36, 1.20, 0.38, 1.6, 0, 1.3], left: [0.36, 1.20, 0.38, 1.6, 0, 1.3], feet: [0.18, 0.28, 0, -0.18, 0.16, 0] });
const CROUCH = shape({ hips: [0.60, -0.10, 0.50, 0, 0], back: [0.42, 0, 0], head: [-0.72, 0, 0], jaw: [0.4, 0.3], right: [-0.34, 0.52, -0.16, 0.2, 0, 0.6], left: [0.34, 0.52, -0.16, 0.2, 0, 0.6], feet: [0.15, 0.10, 0, -0.15, -0.10, 0] });
const FLIES = shape({ hips: [1.04, 0, 0.55, 0, 0], back: [0.10, 0, 0], head: [-0.55, 0, 0], jaw: [0.7, 0.5], right: [-0.30, 1.62, 0.62, 2.2, 0, 0.3], left: [0.46, 1.20, -0.16, 0.8, 0.5, 0.4], feet: [0.12, 0.10, 0.44, -0.12, -0.46, 0.26] });
/** On top of a light tower, like a gargoyle. */
const PERCH = shape({ hips: [0.46, -0.10, 0.62, 0, 0], back: [0.45, 0, 0], head: [-0.55, 0, 0.12], jaw: [0.5, 0.4], right: [-0.10, 0.18, 0.28, 0.5, 0, 0.9], left: [0.10, 0.18, 0.28, 0.5, 0, 0.9], feet: [0.22, 0.04, 0, -0.22, 0.04, 0] });
const SPREAD = shape({ hips: [0.96, 0, 0.60, 0, 0], back: [-0.25, 0, 0], head: [-0.62, 0, 0], jaw: [1, 0.9], right: [-0.66, 1.50, 0.16, 1.9, -1.0, 0.1], left: [0.66, 1.50, 0.16, 1.9, 1.0, 0.1], feet: [0.30, -0.20, 0.45, -0.30, -0.14, 0.50] });
const LANDED = shape({ hips: [0.50, -0.04, 0.60, 0, 0], back: [0.50, 0, 0], head: [-0.60, 0, 0], jaw: [0.6, 0.4], right: [-0.34, 0.16, 0.42, 0.7, 0, 0.3], left: [0.46, 0.70, -0.24, 0.1, 0.5, 0.4], feet: [0.24, 0.20, 0, -0.18, -0.22, 0], knees: [0.3] });
/** On his knees, his hands to his ringing head. */
const STUNNED = shape({ hips: [0.50, 0, 0.12, 0, 0], back: [0.42, 0, 0.06], head: [0.30, 0, 0.15], jaw: [0.5, 0.6], right: [-0.115, 1.06, 0.38, 2.5, 0.5, 0.4], left: [0.115, 1.06, 0.38, 2.5, -0.5, 0.4], feet: [0.15, -0.45, 0.01, -0.15, -0.45, 0.01], knees: [1] });
const RIGID = shape({ hips: [1.03, 0, -0.04, 0, 0], back: [-0.30, 0, 0], head: [-0.45, 0, 0], jaw: [0.9, 0.7], right: [-0.44, 1.02, 0.10, 0.6, -0.4, 1.4], left: [0.44, 1.02, 0.10, 0.6, 0.4, 1.4], feet: [0.12, 0.02, 0, -0.12, -0.02, 0] });
/** Arms wide, he screams the lights out. */
const LIGHTS_OUT = shape({ hips: [1.0, 0, -0.10, 0, 0], back: [-0.40, 0, 0], head: [-0.65, 0, 0], jaw: [1, 1], right: [-0.62, 1.64, 0.02, 2.2, -1.1, 0.2], left: [0.62, 1.64, 0.02, 2.2, 1.1, 0.2], feet: [0.18, 0.14, 0, -0.18, -0.14, 0] });
/** At his mirror, and he has all the time in the world. */
const COMBS = shape({ hips: [1.02, 0, 0.0, 0.10, 0.03], back: [0.02, 0.05, 0], head: [0.02, 0.16, 0.10], jaw: [0.04, 0.02], right: [-0.12, 1.77, 0.17, 2.9, 0.6, 0.35], left: [0.17, 1.62, 0.16, 2.8, -0.6, 0.3], feet: [0.12, 0.05, 0, -0.12, -0.03, 0] });
const HIT = shape({ hips: [0.98, -0.10, -0.12, 0.2, 0], back: [-0.20, 0.25, 0.12], head: [-0.20, 0.35, 0.25], jaw: [0.6, 0.5] });

// The opening.
/** At his desk, papers under his hands. */
const READS = shape({ hips: [0.45, -0.02, 0, 0, 0], back: [0.10, 0, 0], head: [0.04, 0, 0], jaw: [0.03, 0], right: [-0.17, 0.87, 0.36, 1.45, 0.5, 0.35], left: [0.17, 0.87, 0.36, 1.45, -0.5, 0.35], feet: [0.13, 0.42, 0, -0.13, 0.38, 0] });
/** He has seen somebody. */
const LOOKS = shape({ back: [0.02, 0, 0], head: [0.06, 0, 0.30], jaw: [0.03, 0] }, READS);
const RISES = shape({ hips: [0.92, 0.04, 0.34, 0, 0], back: [0.22, 0, 0], head: [-0.40, 0, 0.22], jaw: [0.10, 0.04], right: [-0.28, 0.88, 0.40, 1.3, 0.2, 0.2], left: [0.28, 0.88, 0.40, 1.3, -0.2, 0.2], feet: [0.13, 0.06, 0, -0.13, 0.02, 0] });
/** Arms crossed before his face, knee first. */
const THROUGH = shape({ hips: [0.98, 0, 0.40, 0, 0], back: [0.45, 0, 0], head: [0.20, 0, 0], jaw: [0.2, 0.1], right: [0.10, 1.62, 0.32, 2.6, 0.9, 1.3], left: [-0.10, 1.55, 0.36, 2.6, -0.9, 1.3], feet: [0.12, 0.34, 0.52, -0.12, -0.36, 0.22] });
/** Something comes out of his back. */
const ARCHED = shape({ hips: [0.96, 0.10, -0.10, 0, 0], back: [-0.45, 0, 0.05], head: [-0.65, 0, 0.1], jaw: [0.35, 0.10], right: [-0.56, 1.16, -0.16, 0.8, -0.6, 0.9], left: [0.56, 1.16, -0.16, 0.8, 0.6, 0.9], feet: [0.16, 0.10, 0, -0.16, -0.12, 0] });
const HUNCHED = shape({ hips: [0.90, -0.06, 0.26, 0, 0], back: [0.62, 0, 0], head: [0.30, 0, 0], jaw: [0.2, 0.1], right: [-0.30, 0.92, 0.30, 0.8, 0.3, 1.2], left: [0.30, 0.92, 0.30, 0.8, -0.3, 1.2], feet: [0.16, 0.08, 0, -0.16, -0.10, 0] });
/** Both hands to his chin, and pulls. */
const PRIES = shape({ hips: [0.96, -0.02, 0.08, 0, 0], back: [0.16, 0, 0], head: [-0.10, 0, 0], jaw: [0.45, 0.15], right: [-0.10, 1.47, 0.24, 2.6, 0.7, 0.8], left: [0.10, 1.47, 0.24, 2.6, -0.7, 0.8], feet: [0.15, 0.10, 0, -0.15, -0.10, 0] });

// The end.
const REELS = shape({ hips: [0.93, -0.06, 0.16, 0.2, 0.05], back: [0.45, 0.15, 0.12], head: [0.10, 0.2, 0.3], jaw: [0.8, 0.8], right: [-0.16, 1.26, 0.26, 1.8, 0.7, 0.3], left: [0.50, 1.0, 0.12, 0.6, 0.3, 0.4] });
/** Straight again. He is a professional. */
const PROUD = shape({ hips: [1.025, 0, -0.02, 0, 0], back: [-0.08, 0, 0], head: [0.08, 0, 0.08], jaw: [0.12, 0.10], right: [-0.24, 1.0, 0.22, 1.0, 0.3, 0.5], left: [0.27, 0.90, 0.12, 0.4, -0.1, 0.5], feet: [0.10, 0.03, 0, -0.10, -0.03, 0] });
const TIE = shape({ right: [-0.075, 1.36, 0.21, 2.5, 0.8, 0.9], left: [0.075, 1.24, 0.23, 2.3, -0.8, 0.9], head: [0.20, 0, 0.02], jaw: [0.05, 0.04] }, PROUD);
const SPEAKS = shape({ right: [-0.17, 1.10, 0.34, 1.6, 0.6, 0.25], left: [0.17, 1.10, 0.34, 1.6, -0.6, 0.25], head: [0.06, 0, 0.04] }, PROUD);
const SWELLS = shape({ back: [-0.22, 0, 0], head: [-0.25, 0, 0], jaw: [0.8, 1], right: [-0.21, 1.50, 0.20, 2.7, 0.4, 0.2], left: [0.21, 1.50, 0.20, 2.7, -0.4, 0.2] }, PROUD);
/** His hand goes up to his hair, and there is nothing there. */
const FEELS = shape({ hips: [1.01, 0, 0.0, 0, 0], back: [-0.04, 0, 0.05], right: [-0.10, 1.72, 0.12, 2.9, 0.5, 0.3], left: [0.34, 1.02, 0.18, 0.9, 0.2, 0.3] }, PROUD);
const BUCKLES = shape({ hips: [0.80, -0.08, -0.20, 0, 0.06], back: [-0.20, 0.1, 0.1], right: [-0.44, 1.12, 0.10, 0.9, -0.4, 0.3], left: [0.46, 1.06, 0.06, 0.8, 0.4, 0.3], feet: [0.14, 0.10, 0, -0.14, 0.02, 0] }, PROUD);
const LIES = shape({ hips: [0.115, -0.30, -1.50, 0.05, 0.05], back: [0.03, 0.06, 0.05], head: [0, 0, 0], right: [-0.62, 0.05, -0.70, 1.0, -1.2, 0.5], left: [0.40, 0.05, -0.46, 0.5, 0.7, 0.4], feet: [0.17, 0.52, 0.02, -0.26, 0.42, 0.03] }, PROUD);

/** What he is doing now, and how quickly he gets there: the share left after a second is e to the minus that. */
function doing(b: AnchorPose): [Shape, number] {
  const { t, phase, act } = b;
  if (b.dead >= 0) return [along(b.dead, [
    [0, HIT], [0.35, REELS], [END.stands - 0.5, REELS], [END.stands + 0.1, PROUD], [END.tie, PROUD], [END.tie + 0.3, TIE], [END.speaks - 0.3, TIE], [END.speaks, SPEAKS], [END.bursts - 0.7, SPEAKS], [END.bursts - 0.12, SWELLS],
    [END.bursts, SWELLS], [END.bursts + 0.12, PROUD], [END.card, PROUD], [END.card + 0.35, FEELS], [END.falls - 0.12, FEELS], [END.falls + 0.22, BUCKLES], [END.down, LIES],
  ]), 40];
  if (b.scene >= 0 && b.scene < SCENE.ends) {
    const s = b.scene;
    return [along(s, [
      [SCENE.stops, READS], [SCENE.looks - 0.15, READS], [SCENE.looks + 0.15, LOOKS], [SCENE.stands, LOOKS], [SCENE.stands + 0.5, RISES], [SCENE.leaps - 0.35, RISES], [SCENE.leaps, CROUCH], [SCENE.leaps + 0.12, FLIES], [SCENE.glass, THROUGH], [SCENE.lands - 0.12, THROUGH],
      [SCENE.lands + 0.06, LANDED], [SCENE.lands + 0.3, LANDED], [SCENE.cables - 0.12, HUNCHED], [SCENE.cables + 0.08, ARCHED], [SCENE.cables + 0.55, ARCHED], [SCENE.cables + 0.9, HUNCHED], [SCENE.jaw - 0.1, PRIES], [SCENE.jaw + 0.15, shape({ jaw: [0.9, 1] }, PRIES)],
      [SCENE.scream - 0.1, BREATHES], [SCENE.scream + 0.12, SCREAM], [SCENE.whole - 0.45, SCREAM], [SCENE.whole - 0.1, TIE], [SCENE.ends - 0.05, TIE],
    ]), 40];
  }
  const long = act === 'move' ? null : ANCHOR_ACTS[act], at = t * (long?.windup ?? 1), hit = t * (long?.hit ?? 1);
  const calm = b.anger < 1 ? STAND : between(STAND, LOOSE, b.anger > 1 ? 1 : 0.55), rest = b.lit ? SHOW : calm;
  switch (act) {
    case 'swing': return phase === 'windup' ? [along(at, [[0, rest], [0.2, LASSO]]), 26] : phase === 'hit' ? [WHIRL, 22] : [rest, 9];
    case 'slam': return phase === 'windup' ? [along(t, [[0, rest], [0.55, WINDS], [1, WINDS]]), 32] : phase === 'hit' ? [SLAMMED, 26] : [along(t, [[0, SLAMMED], [0.45, SLAMMED], [1, rest]]), 18];
    case 'scream': return phase === 'windup' ? [along(t, [[0, rest], [0.6, BREATHES], [1, BREATHES]]), 24] : phase === 'hit' ? [SCREAM, 34] : [along(t, [[0, SCREAM], [0.3, SCREAM], [1, rest]]), 16];
    case 'desk': return phase === 'windup' ? [along(t, [[0, rest], [0.18, HAUL], [0.72, HAUL], [0.96, HOLDS]]), 28] : phase === 'hit' ? [along(t, [[0, HOLDS], [0.7, HURLED]]), 40] : [along(t, [[0, HURLED], [0.4, HURLED], [1, rest]]), 18];
    case 'smash': return phase === 'windup' ? [along(t, [[0, rest], [0.6, RAISED], [1, RAISED]]), 28] : phase === 'hit' ? [SMASHED, 34] : [along(t, [[0, SMASHED], [0.45, SMASHED], [1, rest]]), 18];
    case 'forecast': return phase === 'recover' ? [rest, 9] : phase === 'windup' ? [PRESENTS, 16] : [between(PRESENTS, SWEEPS, 0.5 - 0.5 * Math.cos(hit * 4.6)), 14];
    case 'van': return phase === 'windup' ? [between(HAUL, TOWS, over(t, 0, 0.3)), 22] : phase === 'hit' ? [TOWS, 20] : [along(t, [[0, HIT], [0.4, rest]]), 14];
    case 'break': return phase === 'windup' ? [along(t, [[0, CROUCH], [0.22, CROUCH], [0.36, FLIES], [0.85, FLIES], [1, CROUCH]]), 30] : phase === 'hit' ? [COMBS, 9] : [along(t, [[0, COMBS], [0.18, CROUCH], [0.34, FLIES], [0.6, SPREAD], [0.92, SPREAD], [1, LANDED]]), 30];
    case 'leap': return phase === 'windup' ? [CROUCH, 24] : phase === 'hit' ? [along(t, [[0, CROUCH], [0.12, FLIES], [0.86, FLIES], [1, PERCH]]), 34] : [PERCH, 24];
    case 'perch': return [PERCH, 20];
    case 'drop': return phase === 'windup' ? [PERCH, 20] : phase === 'hit' ? [along(t, [[0, PERCH], [0.25, SPREAD], [0.9, SPREAD], [1, LANDED]]), 36] : [along(t, [[0, LANDED], [0.35, LANDED], [1, rest]]), 20];
    case 'stunned': return phase === 'recover' ? [along(t, [[0, STUNNED], [1, rest]]), 12] : phase === 'windup' ? [along(t, [[0, HIT], [1, STUNNED]]), 20] : [STUNNED, 14];
    case 'shocked': return phase === 'recover' ? [HUNCHED, 14] : [RIGID, 34];
    case 'dark': return phase === 'windup' ? [BREATHES, 16] : phase === 'hit' ? [LIGHTS_OUT, 20] : [rest, 9];
    default: return [b.speed > (ANCHOR.walk + ANCHOR.run) / 2 ? RUN : rest, 10];
  }
}

const SIDES = [['L', 1], ['R', -1]] as const;
/** Where the cables come out of his jacket: 0 is his right shoulder, then left and right in turns. */
const SLOTS: readonly (readonly [number, number, number])[] = [[-0.046, 1.455, -0.095], [0.046, 1.455, -0.095], [-0.073, 1.385, -0.100], [0.073, 1.385, -0.100], [-0.044, 1.315, -0.095], [0.044, 1.315, -0.095]];

class RealAnchor implements AnchorLook {
  readonly root = new THREE.Group();
  private readonly skin: AnchorSkin = { ice: { value: 0 }, shock: { value: 0 }, burn: { value: 0 }, blood: { value: 0 }, gore: { value: 0 }, gone: { value: 0 }, sweat: { value: 0 } };
  private readonly man = new AnchorMan(this.skin);
  /** What comes down by itself once there is no head under it. */
  private readonly wig = AnchorMan.hair(this.skin);
  private readonly own = anchorOwn();
  private readonly slots = this.own?.slots ?? SLOTS;
  private readonly cables = new Cables();
  private readonly now: Shape = between(STAND, STAND, 0);
  private readonly rng = makeRng(1807);
  private readonly grip = new Grip();
  private readonly jolt = new Jolt();
  private hurt = 0;
  private wasScene = -1;
  private wasDead = -1;
  private wasHeading = 0;
  private shuffle = 0;
  private turning = 0;
  /** Where his hair was when his head went. */
  private readonly left = V();
  private readonly wishes: Wish[] = SLOTS.map(() => ({ from: V(), out: V(), to: V(), look: V(0, 0, 1), taut: 0, limp: 0, quick: 8, grown: 0 }));

  constructor() {
    this.man.root.scale.setScalar(SIZE); this.wig.scale.setScalar(SIZE); this.wig.visible = false;
    this.root.add(this.man.root, this.wig, this.cables.root);
  }

  pose(dt: number, b: AnchorPose, time: number): void {
    const { man, skin, now, jolt } = this, dead = b.dead >= 0, d = b.dead, ease = (rate: number) => 1 - Math.exp(-rate * dt), scene = b.scene >= 0 && !dead;
    skin.ice.value += (Number(b.frozen && !dead) - skin.ice.value) * ease(b.frozen ? 9 : 4);
    skin.burn.value += (Number(b.burning && !dead) - skin.burn.value) * ease(4);
    if (b.frozen && !dead) return;
    const seized = Math.max(this.grip.update(dt, b.electric && !dead), b.act === 'shocked' && b.phase === 'hit' && !dead && !scene ? 1 - over(b.t, 0.75, 1) : 0);
    skin.shock.value = seized * (0.5 + 0.5 * shake(time * 18, 3));
    // Before the fight he is spotless. His hair stays so.
    const bloody = scene ? 0.30 * over(b.scene, SCENE.glass, SCENE.scream) : 0.28 + 0.05 * b.anger + (1 - Math.max(0, b.health)) * 0.17;
    skin.blood.value = b.scene === 0 ? 0 : skin.blood.value + (bloody - skin.blood.value) * ease(2);
    skin.sweat.value = scene ? 0.2 : 0.35 + 0.3 * b.anger;
    const headless = dead && d >= END.bursts;
    skin.gone.value = Number(headless); skin.gore.value = headless ? over(d, END.bursts - 0.4, END.bursts + 2.2) : 0;
    man.lose(headless);
    if (b.hurt > this.hurt + 0.3) jolt.hit((this.rng() - 0.6) * b.hurt * 1.5, (this.rng() - 0.5) * b.hurt * 2.4, (this.rng() - 0.5) * b.hurt * 1.6);
    this.hurt = b.hurt; jolt.update(dt);

    const [to, rate] = doing(b), leaps = b.scene === 0 || (scene && Math.abs(b.scene - this.wasScene) > 0.4) || (dead && this.wasDead >= 0 && d - this.wasDead > 0.4), k = leaps ? 1 : ease(rate);
    for (const part of PARTS) to[part].forEach((v, i) => { now[part][i] += (v - now[part][i]) * k; });

    const spin = Math.abs(((b.heading - this.wasHeading + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
    this.wasHeading = b.heading;
    man.root.position.set(b.x, b.y, b.z);
    man.root.quaternion.setFromAxisAngle(v1.set(0, 1, 0), b.heading);
    this.lay(b, dt, time, seized, spin / Math.max(dt, 0.001));
    man.root.updateMatrixWorld(true);

    if (headless && this.wasDead < END.bursts) this.left.copy(this.spot('head', 0, 1.76, 0.045));
    this.fly(b);
    this.limbs(b, dt, time, leaps);
    this.wasScene = scene ? b.scene : -1; this.wasDead = d;
  }

  /** Lays his body along the shape he is in, and adds steps, breath and everything that shakes him. */
  private lay(b: AnchorPose, dt: number, time: number, seized: number, spin: number): void {
    const { man, now: n, jolt } = this, { bones, person: p } = man, dead = b.dead >= 0, d = b.dead, scene = b.scene >= 0 && !dead, flies = b.y > 0.3 && (b.act !== 'break' || b.phase !== 'hit');
    const out = dead && d > END.falls, still = out || flies || scene || b.act === 'stunned' || b.act === 'break';
    const fast = clamp((b.speed - ANCHOR.walk) / (ANCHOR.run - ANCHOR.walk), 0, 1), walks = dead || still ? 0 : clamp(b.speed / (ANCHOR.walk * 0.7), 0, 1);
    this.turning = still ? 0 : this.turning + (clamp(spin / 1.6, 0, 1) * (1 - walks) - this.turning) * (1 - Math.exp(-9 * dt));
    this.shuffle += dt * 1.8 * this.turning;
    const gait = walks > 0.02 ? b.gait : this.shuffle, wave = gait * Math.PI * 2, ground = lerp(0.60, 0.38, fast), stride = (lerp(ANCHOR.stride[0], ANCHOR.stride[1], fast) / SIZE) * ground * 0.5 * walks;
    const mad = seized * 0.8, j = (i: number, rate = 19) => shake(time * rate, i) * mad * (0.4 + 0.6 * Math.abs(shake(time * 4.1, i + 60)));
    const breath = out ? 0 : Math.sin(time * 2.1), rock = Math.sin(wave) * walks;
    const loud = !dead && !scene ? Number((b.act === 'scream' && b.phase === 'hit') || (b.act === 'dark' && b.phase === 'hit')) : bump(b.scene, (SCENE.scream + SCENE.whole) / 2, 0.75), roar = (i: number) => loud * shake(time * 31, i);
    const swells = dead && d < END.bursts ? over(d, END.bursts - 0.85, END.bursts) : 0;

    const [hy, hz, pitch, yaw, roll] = n.hips, bob = walks * (fast > 0.5 ? -0.045 : 0.016) * Math.cos(wave * 2), hx = rock * -0.025;
    bones.hips.position.set(hx + j(1) * 0.03, hy - bob - walks * 0.012 + breath * 0.003, hz + j(2) * 0.03);
    const hips = turned(Q(), pitch + j(3) * 0.1 + fast * walks * 0.05, yaw * (1 - walks * 0.6) + Math.cos(wave) * 0.18 * walks, roll + rock * 0.05);
    man.turn('hips', hips);
    const [bx, by, bz] = n.back, [nx, ny, nz] = n.head, { x: gx, y: gy, z: gz } = jolt.now;
    spine(p, bx + breath * 0.016 + j(5) * 0.2 + gx * 0.5 + roar(5) * 0.03, by - Math.cos(wave) * 0.26 * walks + j(6) * 0.3 + gy * 0.5, bz + rock * 0.05 + j(7) * 0.2 + gz * 0.5);

    // He talks all the time: small nods on the words that matter. And every so often the picture jumps.
    const talks = out || b.act === 'stunned' ? 0 : scene ? (b.scene < SCENE.stops ? 1 : 0) : dead ? over(d, END.speaks, END.speaks + 0.1) * (1 - swells) : 1;
    const word = talks * Math.max(0, shake(time * 5.3, 54)), phrase = Math.max(0, shake(time * 1.1, 55));
    const tic = dead || scene ? 0 : Math.max(0, shake(time * 1.5, 52) - 0.6) * 2, snap = Math.sign(shake(Math.floor(time * 11) * 3.7, 53));
    head(p, nx + j(8) * 0.4 - gx * 0.4 + word * phrase * 0.10 + roar(8) * 0.05, ny + talks * 0.10 * shake(time * 0.7, 51) + j(9) * 0.5 + tic * 0.35 * snap, nz + talks * 0.05 * shake(time * 0.9, 56) + j(10) * 0.3 + tic * 0.55 * snap + gz * 0.3);
    const open = clamp(n.jaw[0] + word * 0.16 + tic * 0.3 + roar(11) * 0.06 + j(11) * 0.3, 0, 1.1), apart = clamp(n.jaw[1] + tic * 0.35 + roar(12) * 0.08 + word * n.jaw[1] * 0.15, 0, 1.15);
    // The jaw of Brandon's model is one piece and stands open in the file: from a thin line to far wider than that.
    const made = this.own, gapes = made ? lerp(-made.open, 0.40, Math.min(1, open)) + apart * 0.08 : 0;
    for (const [side, m] of SIDES) man.turn(`jaw${side}`, made ? turned(q2, gapes) : turned(q2, open * 0.62 + apart * 0.10, m * apart * 0.62, m * apart * 0.34));
    man.turn('tongue', turned(q2, open * 0.30 + loud * 0.15 * shake(time * 13, 58), 0.2 * open * shake(time * 3, 57), 0));
    // His head fills up before it goes.
    const fat = 1 + swells * 0.20 + swells * 0.05 * Math.sin(time * 38);
    bones.head.scale.set(fat * (1 + swells * 0.06), fat, fat);

    const [lx, lz, lu, rx, rz, ru] = n.feet, knees = n.knees[0], air = flies ? 1 : 0;
    for (const [side, m] of SIDES) {
      const [step, high] = pace(gait + (m > 0 ? 0 : 0.5), ground), [x, z, up] = m > 0 ? [lx, lz, lu] : [rx, rz, ru], rest = man.at[`foot${side}`];
      const share = 1 - walks * 0.85, lift = high * (walks * lerp(0.09, 0.26, fast) + this.turning * 0.06);
      legTo(man as unknown as Parameters<typeof legTo>[0], side, hips, V(x * lerp(1, 0.75, walks), rest.y + up + lift, z * share + step * stride), m * lerp(0.28, 0.12, knees), (1 - knees) * (lift * 2.4 + (out ? -1.35 * over(d, END.falls + 0.35, END.down) : air * 0.7 + (up > 0.2 ? 0.4 : 0))) + knees * 1.5, m * 0.16, knees);
    }

    chestOf(p);
    const swings = walks * (b.act === 'move' && !b.lit ? 1 : 0);
    const combs = b.act === 'break' && b.phase === 'hit' && !dead ? 1 : 0, comb = (time * 0.62) % 1;
    for (const [side, m] of SIDES) {
      const [x, y, z, up, turn, curl] = m > 0 ? n.left : n.right, i = m > 0 ? 11 : 14, swing = Math.sin(wave) * -m, beat = talks * (1 - walks) * (b.act === 'move' ? 1 : dead ? 0.6 : 0) * (m < 0 ? 1 : 0.4);
      const at = V(x + hx * 0.7 + j(i) * 0.12, y - bob * 0.6 + breath * 0.005 + j(i + 1) * 0.12 + Math.abs(swing) * swings * 0.06 + beat * 0.05 * shake(time * 2.6, i + 2), z + swing * swings * lerp(0.20, 0.34, fast) + j(i + 2) * 0.12 + beat * 0.05 * shake(time * 2.1, i + 5));
      if (combs && m < 0) { const c = smooth(comb / 0.6), back = comb > 0.6 ? smooth((comb - 0.6) / 0.4) : 0, f = c * (1 - back); at.z -= f * 0.20; at.y += Math.sin(f * Math.PI) * 0.05 + back * (1 - back) * 0.4; }
      if (combs && m > 0) { at.y += 0.04 * Math.sin(time * 5); at.z += 0.03 * Math.cos(time * 5); }
      if (dead && d > END.tie && d < END.speaks) { const pull = shake(time * 5, i) * 0.010; at.x += pull; at.y += m * 0.012 * Math.sin((d - END.tie) * 11); }
      if (dead && d > END.card && d < END.falls && m < 0) { at.x += 0.07 * Math.sin((d - END.card) * 9); at.z -= 0.05 * Math.sin((d - END.card) * 6); }
      armTo(p, side, at, V(m * (out ? 1 : 0.8), y > 1.45 ? -0.35 : -0.7, out ? 0.2 : -0.45), turned(Q(), -up + j(i + 3) * 0.6, turn), clamp(curl + j(i + 4) * 0.8, 0, 1.6));
      man.turn(`claw${side}`, turned(q2, 0, 0, -m * curl * 0.9));
    }
  }

  /** His hair comes down like a leaf, and lies there as it was combed. */
  private fly(b: AnchorPose): void {
    const { wig, left } = this, age = b.dead - END.bursts;
    wig.visible = b.dead >= END.bursts;
    if (!wig.visible) return;
    const up = 0.75, rise = Math.min(age / 0.35, 1), t = Math.max(0, age - 0.35), high = left.y + up, floor = b.y + 0.045, takes = 3.1, k = clamp(t / takes, 0, 1), sway = (1 - k) * Math.min(1, t * 2);
    const y = rise < 1 ? lerp(left.y, high, 1 - (1 - rise) ** 2) : lerp(high, floor, k ** 1.25);
    wig.position.set(left.x + Math.sin(b.heading) * 0.75 * k + Math.sin(t * 3.4) * 0.38 * sway, y, left.z + Math.cos(b.heading) * 0.75 * k + Math.cos(t * 2.3) * 0.14 * sway);
    wig.quaternion.copy(turned(q1, -0.25 * k + Math.cos(t * 3.4) * 0.25 * sway, b.heading + t * 0.5 * (1 - k * 0.5), Math.cos(t * 3.4) * 0.55 * sway));
  }

  /** What each of his cables is up to. */
  private limbs(b: AnchorPose, dt: number, time: number, fresh: boolean): void {
    const { man, wishes } = this, dead = b.dead >= 0, d = b.dead, scene = b.scene >= 0 && !dead, { act, phase, t } = b;
    const chest = man.way('chest', Q()), flat = Q().setFromAxisAngle(V(0, 1, 0), b.heading), sway = (i: number, r = 0.5) => shake(time * r, i * 5 + 40);
    const from = (x: number, y: number, z: number) => V(x, y, z).applyQuaternion(flat).add(v2.set(b.x, b.y, b.z));
    const gait = b.gait * Math.PI * 2, moves = clamp(b.speed / ANCHOR.walk, 0, 1.6), falls = dead ? over(d, END.falls - 0.1, END.falls + 0.2) : 0;
    for (let i = 0; i < CABLES; i++) {
      const w = wishes[i], m = i % 2 ? 1 : -1, row = i >> 1, slot = this.slots[i];
      this.spot('chest', slot[0], slot[1], slot[2], w.from);
      w.out.set(m * (0.55 + row * 0.25), [0.75, 0.15, -0.35][row], -1).normalize().applyQuaternion(chest);
      w.taut = 0; w.limp = 0; w.quick = 8; delete w.via;
      // They burst out one after the other.
      w.grown = scene ? over(b.scene, SCENE.cables + i * 0.07, SCENE.cables + 0.45 + i * 0.07) : 1;
      // At rest: two over his shoulders that look at you like snakes, two out to the sides, two that walk along on the ground.
      if (row === 0) { w.to.copy(from(m * (0.78 + 0.10 * sway(i)), 2.75 + 0.14 * sway(i + 9), 0.42 + 0.16 * sway(i + 3))); w.look.copy(from(0, 0.9, 7)).sub(w.to).normalize(); }
      else if (row === 1) { w.to.copy(from(m * (1.30 + 0.12 * sway(i)), 1.95 + 0.25 * sway(i + 9, 0.7), 0.05 + 0.22 * sway(i + 3))); w.look.set(m * 0.5, 0.05 + 0.3 * sway(i, 0.8), 1).applyQuaternion(flat).normalize(); }
      else {
        const [step, high] = pace(b.gait + (m > 0 ? 0.5 : 0), 0.55);
        w.to.copy(from(m * 0.98, 0.05 + high * 0.40 * Math.min(1, moves), -0.45 + step * 0.6 * Math.min(1, moves) + 0.05 * sway(i))); w.look.set(m * 0.25, -1, 0.15).applyQuaternion(flat).normalize(); w.quick = 8 + 10 * moves;
      }
      w.to.y += Math.sin(gait * 2 + i) * 0.04 * moves * (row < 2 ? 1 : 0);
      if (dead) {
        // They lose heart one by one, and with his head the last of them.
        const gives = Math.max(over(d, 0.2 + i * 0.12, 0.7 + i * 0.12) * (row === 0 ? 0 : 1), over(d, END.bursts + 0.05 + i * 0.05, END.bursts + 0.4), falls);
        if (row === 0 && d > END.speaks - 0.6 && d < END.bursts) { w.to.copy(this.mouth()).add(from(m * 0.42, -0.10, 0.52)).sub(v2.set(b.x, b.y, b.z)); w.look.copy(this.mouth()).sub(w.to).normalize(); w.quick = 5; }
        if (gives > 0.5) { w.limp = 1; w.to.copy(from(m * (0.55 + row * 0.35), 0.05, falls > 0 ? -1.7 + row * 0.75 : -0.75 + row * 0.2)); }
        continue;
      }
      if (scene) {
        if (b.scene < SCENE.cables + 0.9) { w.to.copy(from(m * (0.9 + row * 0.45), 3.0 - row * 0.85, -0.55)); w.look.set(m * 0.7, 0.6 - row * 0.5, -0.3).applyQuaternion(flat).normalize(); w.quick = 16; }
        continue;
      }
      if (act === 'stunned') { if (phase !== 'recover') { w.limp = 1; w.to.copy(from(m * (0.8 + row * 0.35), 0.05, 0.35 - row * 0.5)); } continue; }
      if (act === 'shocked') { w.quick = 22; w.to.add(v1.set(shake(time * 23, i), shake(time * 21, i + 7), shake(time * 25, i + 13)).multiplyScalar(0.55)); continue; }
      const wide = (act === 'scream' || act === 'dark') && phase !== 'recover';
      if (wide) { const up = phase === 'windup' ? 0.5 : 1; w.to.copy(from(m * (0.85 + row * 0.55) * (0.8 + 0.3 * up), 3.0 - row * 0.75 + 0.2 * up, -0.35 - 0.3 * up)).add(v1.set(shake(time * 17, i), shake(time * 19, i + 7), 0).multiplyScalar(0.10 * up)); w.look.set(m * 0.6, 0.7 - row * 0.4, phase === 'hit' ? 0.8 : -0.4).applyQuaternion(flat).normalize(); w.quick = 13; }
      if (b.mic && i === 0) {
        w.to.copy(v1.set(b.mic.x, b.mic.y, b.mic.z)); w.via = this.hand('R'); w.look.copy(w.to).sub(w.via).normalize(); w.quick = 60; w.taut = 0.75; this.cables.tips[0].copy(w.to);
      }
      if (b.pull) {
        const { x, y, z, kind } = b.pull, all = kind === 'tower', holds = all ? i < 4 : row === 1;
        if (holds) {
          const hook = act === 'perch' ? from(m * (0.45 + row * 0.3), -0.5 - row * 0.5, 0.1 - row * 0.3) : v1.set(x + (all ? 0 : Math.cos(b.heading) * m * 0.35), y - (all ? row * 0.6 : 0), z - (all ? 0 : Math.sin(b.heading) * m * 0.35)).clone();
          w.to.copy(hook); w.quick = 34; w.taut = act === 'perch' ? 0.5 : phase === 'windup' && act !== 'desk' ? over(t, 0.15, 0.4) : 0.95;
          w.look.copy(hook).sub(w.from).normalize();
        }
      }
      if (act === 'break' && phase === 'hit' && row === 0) {
        // Somebody has to do his make-up.
        const face = this.mouth(), dab = Math.max(0, Math.sin(time * 6 + i * 2.2));
        w.to.copy(face).add(v1.set(m * 0.30, 0.12 + 0.05 * sway(i), 0.24 + 0.10 * dab).applyQuaternion(flat)); w.look.copy(face).sub(w.to).normalize(); w.quick = 11;
      }
    }
    this.cables.update(dt, time, wishes, fresh && b.scene === 0);
    // The fight has its own large microphone.
    if (b.mic) this.cables.heads[0].visible = false;
  }

  /** A place on his body, told by where it is on the model, in the space of the stage. */
  private spot(bone: 'head' | 'chest' | 'neck', x: number, y: number, z: number, out = V()): THREE.Vector3 {
    const { man } = this, rest = man.at[bone];
    out.set(x - rest.x, y - rest.y, z - rest.z).multiplyScalar(SIZE).applyQuaternion(man.way(bone, Q())).add(man.bones[bone].getWorldPosition(V()));
    return this.root.worldToLocal(out);
  }

  crown(): THREE.Vector3 { return this.skin.gone.value ? this.spot('neck', 0, 1.60, 0.01) : this.spot('head', 0, 1.845, 0.04); }
  mouth(): THREE.Vector3 { return this.spot('head', 0, 1.649, 0.15); }
  foot(side: 'L' | 'R'): THREE.Vector3 { return this.root.worldToLocal(this.man.bones[`foot${side}`].getWorldPosition(V())); }
  hand(side: 'L' | 'R'): THREE.Vector3 { return this.root.worldToLocal(this.man.bones[`grip${side}`].getWorldPosition(V())); }
  tip(i: number): THREE.Vector3 { return this.cables.tips[i].clone(); }
  dispose(): void { this.man.dispose(); this.cables.dispose(); }
}

/** The anchor with his real body if its models are here, or boxes. */
export const AnchorBody = function (): AnchorLook { return anchorReady() ? new RealAnchor() : new PlainAnchor(); } as unknown as new () => AnchorLook;
