import * as THREE from 'three';
import { CAPTAIN_BONES, CaptainMan, captainReady, captainSkin } from '../assets/captain';
import { CAPTAIN, CAPTAIN_ATTACKS, CAPTAIN_DEATH as END, CAPTAIN_SCENE as SCENE, type CaptainAct, type CaptainPhase } from '../data/captain';
import { clamp, lerp, makeRng } from '../sim/math';
import { legTo, pace } from './attendant';
import { armTo, chestOf, head, Jolt, spine } from './motion';
import { Grip, shake } from './seizure';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion();
const smooth = (t: number) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };
const over = (t: number, a: number, b: number) => smooth((t - a) / (b - a));
const e1 = new THREE.Euler(), q1 = Q(), q2 = Q(), v1 = V(), v2 = V(), v3 = V(), m1 = new THREE.Matrix4(), DOWN = V(0, -1, 0), UP = V(0, 1, 0);
const turned = (out: THREE.Quaternion, x: number, y = 0, z = 0) => out.setFromEuler(e1.set(x, y, z, 'YXZ'));
const wrap = (a: number) => ((((a + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) - Math.PI;
const DEG = Math.PI / 180;

/** His model is as tall as anybody else. */
export const SIZE = CAPTAIN.tall / 1.87;
/** Metres from the ring of the anchor to where its arms meet. */
const SHANK = 2.18;

export interface CaptainPose {
  x: number; /** Height of the deck under him, and how far he is above it. */ y: number; lift: number; z: number; heading: number; speed: number; /** 0 to 1 over two steps. */ gait: number;
  act: CaptainAct; phase: CaptainPhase; t: number;
  /** Seconds into the opening, or -1, and since his health was gone, or -1. */
  scene: number; dead: number;
  anger: number; bared: number; loose: boolean;
  /** Which way his blow goes, and from which side a swing comes. */
  way: number; side: number;
  /** The anchor on its chain, and how high it is. */
  hook: { x: number; y: number; z: number; caught: boolean; back: boolean } | null;
  /** Where the anchor comes down or up. */
  spot: { x: number; z: number } | null;
  /** How far the deck is tipped, in radians. */
  tilt: number;
  frozen: boolean; electric: boolean; burning: boolean; hurt: number; health: number;
}
/** What draws him. Everything it tells is a place in the world. */
export interface CaptainLook {
  readonly root: THREE.Object3D;
  pose(dt: number, b: CaptainPose, time: number): void;
  crown(): THREE.Vector3; heart(): THREE.Vector3; foot(i: number): THREE.Vector3; hand(side: 'L' | 'R'): THREE.Vector3;
  /** The net he tore off. */ readonly rags: THREE.Object3D;
  /** A clump of barnacles on him. */ shell(i: number): THREE.Vector3;
  lamp(): THREE.Vector3; /** The mouth of his foghorn. */ horn(): THREE.Vector3; /** Where the arms of the anchor meet. */ iron(): THREE.Vector3;
  dispose?(): void;
}

// ---- what he does with his body, as in ringmaster.ts. In metres of the model, seen from between his feet: x to his left, y up, z ahead.

interface Shape {
  /** Height and place of his hips, then how far they are tipped, turned and rolled. */ hips: number[];
  /** Back: bent, turned, rolled. */ back: number[];
  /** Nod, turn, tilt. */ head: number[]; jaw: number[];
  /** Each wrist, which way the hand points (0 down, 1.6 ahead, 3.1 up) and turns to his left, and how far it is closed. */ right: number[]; left: number[];
  /** Each ankle: out, ahead and off the ground. Left, then right. */ feet: number[];
  /** How far his knees are on the ground. */ knees: number[];
}
const PARTS = ['hips', 'back', 'head', 'jaw', 'right', 'left', 'feet', 'knees'] as const;
/** Bent under the weight of all that hangs on him, the anchor over his right shoulder. */
const STAND: Shape = { hips: [0.95, -0.02, 0.06, -0.10, 0], back: [0.20, -0.06, 0.03], head: [-0.16, 0.08, 0.05], jaw: [0.12], right: [-0.24, 1.27, 0.36, 2.2, 0.15, 1.4], left: [0.48, 0.92, 0.08, 0.35, 0.1, 0.8], feet: [0.21, 0.08, 0, -0.21, -0.10, 0], knees: [0] };
const shape = (s: Partial<Shape>, from = STAND): Shape => ({ ...from, ...s });
function between(a: Shape, b: Shape, k: number): Shape { return Object.fromEntries(PARTS.map((p) => [p, a[p].map((v, n) => lerp(v, b[p][n], k))])) as unknown as Shape; }
function along(t: number, keys: readonly (readonly [number, Shape])[]): Shape {
  let i = 0; while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
  const [t0, a] = keys[i], [t1, b] = keys[Math.min(i + 1, keys.length - 1)];
  return between(a, b, t1 > t0 ? smooth((t - t0) / (t1 - t0)) : 1);
}

/** Without his nets he stands taller, head forward like a bull. */
const FREE = shape({ hips: [0.97, 0, 0.12, -0.06, 0], back: [0.16, 0, 0], head: [-0.24, 0.05, 0.04], jaw: [0.45], left: [0.52, 1.00, 0.22, 0.7, 0, 0.35], feet: [0.24, 0.12, 0, -0.24, -0.12, 0] });
const RUN = shape({ hips: [0.92, 0.04, 0.24, 0, 0], back: [0.26, 0, 0], head: [-0.42, 0, 0], jaw: [0.4], left: [0.44, 1.05, 0.14, 1.0, -0.1, 0.9], feet: [0.15, 0, 0, -0.15, 0, 0] });

/** The chain paid out, all of him turned away behind it. The arms follow the anchor by themselves. */
const COILS = shape({ hips: [0.88, -0.06, 0.02, 0, 0], back: [0.10, 0, 0], head: [-0.10, 0, 0], jaw: [0.3], right: [-0.42, 1.18, 0.30, 1.4, 0, 1.5], left: [0.05, 1.16, 0.36, 1.5, -0.6, 1.5], feet: [0.30, 0.16, 0, -0.30, -0.16, 0] });
const HURLS = shape({ hips: [0.86, 0.05, 0.10, 0, 0], back: [0.12, 0, 0], head: [-0.16, 0, 0], jaw: [0.95], feet: [0.32, 0.22, 0, -0.32, -0.20, 0] }, COILS);
/** Up over his head with both arms, on his toes... */
const LIFTS = shape({ hips: [1.0, -0.06, -0.14, 0, 0], back: [-0.30, 0, 0], head: [-0.16, 0, 0], jaw: [0.6], right: [-0.12, 1.92, -0.10, 3.2, 0.2, 1.5], left: [0.12, 1.92, -0.06, 3.2, -0.2, 1.5], feet: [0.22, 0.22, 0, -0.22, -0.18, 0] });
/** ...and down with all he weighs. */
const SLAMS = shape({ hips: [0.72, 0.10, 0.46, 0, 0], back: [0.62, 0, 0], head: [-0.62, 0, 0], jaw: [1], right: [-0.10, 0.80, 0.66, 0.9, 0.2, 1.5], left: [0.12, 0.84, 0.64, 0.9, -0.2, 1.5], feet: [0.28, 0.36, 0, -0.26, -0.30, 0] });
/** Stuck: he pulls, one foot braced. */
const HEAVES = shape({ hips: [0.74, -0.20, 0.10, 0.10, 0], back: [0.20, 0.08, 0], head: [-0.20, 0, 0], jaw: [0.7], right: [-0.10, 0.94, 0.52, 1.2, 0.2, 1.5], left: [0.12, 0.98, 0.50, 1.2, -0.2, 1.5], feet: [0.26, 0.44, 0, -0.28, -0.22, 0] });
const DRAWN = shape({ hips: [0.92, -0.10, -0.06, -0.50, 0], back: [-0.10, -0.50, -0.06], head: [-0.02, 0.85, 0], jaw: [0.3], right: [-0.52, 1.52, -0.36, 2.6, 0, 1.5], left: [0.44, 1.32, 0.42, 1.7, 0.1, 0.2], feet: [0.24, 0.30, 0, -0.24, -0.26, 0] });
const THROWN = shape({ hips: [0.84, 0.14, 0.30, 0.35, 0], back: [0.36, 0.42, 0], head: [-0.44, -0.40, 0], jaw: [1], right: [-0.10, 1.26, 0.62, 1.6, 0.1, 1.2], left: [0.50, 0.96, -0.24, 0.4, 0.5, 0.6], feet: [0.26, 0.44, 0, -0.26, -0.38, 0] });
/** Hand over hand. */
const REELS = shape({ hips: [0.84, -0.16, -0.10, 0, 0], back: [-0.02, 0, 0], head: [-0.10, 0, 0], jaw: [0.6], right: [-0.12, 1.20, 0.40, 1.5, 0.3, 1.5], left: [0.12, 1.12, 0.52, 1.5, -0.3, 1.5], feet: [0.28, 0.38, 0, -0.28, -0.12, 0] });
/** Under a container: knees bent, then arms straight. */
const GRABS = shape({ hips: [0.62, -0.10, 0.62, 0, 0], back: [0.42, 0, 0], head: [-0.62, 0, 0], jaw: [0.4], right: [-0.50, 0.62, 0.40, 1.2, 0.2, 0.7], left: [0.50, 0.62, 0.40, 1.2, -0.2, 0.7], feet: [0.32, 0.06, 0, -0.32, -0.06, 0] });
const HOLDS = shape({ hips: [0.96, -0.02, -0.08, 0, 0], back: [-0.16, 0, 0], head: [0.10, 0, 0], jaw: [0.7], right: [-0.46, 1.86, 0.02, 3.1, 0.2, 0.2], left: [0.46, 1.86, 0.02, 3.1, -0.2, 0.2], feet: [0.30, 0.10, 0, -0.30, -0.10, 0] });
const TOSSES = shape({ hips: [0.86, 0.14, 0.36, 0, 0], back: [0.46, 0, 0], head: [-0.55, 0, 0], jaw: [1], right: [-0.42, 1.30, 0.62, 1.8, 0.1, 0], left: [0.42, 1.30, 0.62, 1.8, -0.1, 0], feet: [0.28, 0.42, 0, -0.28, -0.34, 0] });
/** One arm up to the crane, and he waves it on. */
const WAVES = shape({ hips: [0.97, 0, -0.06, -0.1, 0], back: [-0.14, -0.10, 0], head: [-0.24, 0.2, 0], jaw: [0.9], left: [0.50, 1.90, 0.16, 2.9, 0.3, 0.1] });
/** The chain over his shoulder, almost lying in it. */
const TOWS = shape({ hips: [0.76, -0.06, -0.42, 0, 0], back: [-0.02, 0, 0], head: [0.12, 0, 0], jaw: [0.9], right: [-0.10, 1.18, 0.42, 1.6, 0.3, 1.5], left: [0.12, 1.06, 0.50, 1.6, -0.3, 1.5], feet: [0.26, 0.30, 0, -0.26, 0.10, 0] });
/** Head down, his right arm behind him with the chain. */
const CHARGES = shape({ hips: [0.84, 0.06, 0.52, 0, 0], back: [0.30, -0.22, 0], head: [-0.72, 0.15, 0], jaw: [0.8], right: [-0.46, 0.92, -0.42, 0.1, 0, 1.5], left: [0.34, 1.20, 0.50, 1.8, -0.4, 0.8], feet: [0.15, 0, 0, -0.15, 0, 0] });
const CROUCH = shape({ hips: [0.62, -0.10, 0.44, 0, 0], back: [0.36, 0, 0], head: [-0.66, 0, 0], jaw: [0.4], right: [-0.44, 0.66, -0.20, 0.2, 0, 1.4], left: [0.46, 0.60, 0.10, 0.4, 0, 0.6], feet: [0.26, 0.12, 0, -0.26, -0.12, 0] });
const LEAPS = shape({ hips: [1.0, 0, 0.55, 0, 0], back: [0.05, 0, 0], head: [-0.50, 0, 0], jaw: [0.8], right: [-0.48, 1.62, 0.20, 2.2, -0.5, 1.4], left: [0.52, 1.66, 0.24, 2.3, 0.5, 0.1], feet: [0.18, -0.10, 0.22, -0.20, -0.46, 0.30] });
/** On his seat, with his back to the wreck he ran into. */
const STUNNED = shape({ hips: [0.17, -0.10, -0.16, 0, 0], back: [0.34, 0, 0.06], head: [0.34, 0, 0.16], jaw: [0.6], right: [-0.46, 0.14, -0.02, 0.6, -0.3, 0.2], left: [0.20, 0.70, 0.30, 2.2, -0.4, 0.4], feet: [0.30, 0.68, 0.03, -0.28, 0.62, 0.03] });
const FLAT = shape({ hips: [0.20, -0.15, -1.30, 0, 0.05], back: [0.05, 0, 0.05], head: [0.2, 0.2, 0], jaw: [0.9], right: [-0.62, 0.20, -0.40, 1.0, -1.0, 0.4], left: [0.60, 0.20, -0.30, 0.6, 0.8, 0.4], feet: [0.26, 0.58, 0.06, -0.28, 0.46, 0.10] });
const RISES = shape({ hips: [0.52, 0, 0.60, 0, 0], back: [0.50, 0.10, 0], head: [-0.40, 0, 0], jaw: [0.5], right: [-0.30, 0.40, 0.46, 0.6, 0, 1.4], left: [0.52, 0.66, 0.20, 0.4, 0.5, 0.4], feet: [0.30, 0.26, 0, -0.22, -0.28, 0], knees: [0.5] });
const HIT = shape({ hips: [0.92, -0.10, -0.10, 0.2, 0], back: [-0.18, 0.22, 0.12], head: [-0.20, 0.35, 0.25], jaw: [0.9] });
/** In the river: his feet hang down, both arms over the edge of the deck. */
const CLINGS = shape({ hips: [0.98, 0, 0.10, 0, 0], back: [0.18, 0, 0], head: [-0.36, 0, 0], jaw: [0.6], right: [-0.36, 1.42, 0.44, 1.4, 0.1, 0.6], left: [0.38, 1.20, 0.46, 1.3, -0.1, 0.5], feet: [0.16, -0.10, -0.02, -0.16, -0.18, -0.04] });
const STRIKES = shape({ back: [0.40, 0.20, 0], head: [-0.55, -0.2, 0], jaw: [1], right: [-0.20, 1.30, 0.60, 1.6, 0.2, 1.5] }, CLINGS);
/** Straight up through the boards, the anchor in both fists. */
const PUNCHES = shape({ hips: [1.0, 0, 0, 0, 0], back: [-0.08, 0, 0], head: [-0.40, 0, 0], jaw: [0.9], right: [-0.10, 2.02, 0.10, 3.1, 0.2, 1.5], left: [0.14, 1.90, 0.12, 3.1, -0.2, 1.5], feet: [0.14, 0, 0, -0.14, 0, 0] });
/** Up to the chest in the hole he made. */
const PEERS = shape({ hips: [1.0, 0, 0.04, 0, 0], back: [0.10, 0, 0.04], head: [-0.42, 0, 0.1], jaw: [0.7], right: [-0.30, 1.52, 0.36, 1.7, 0.1, 1.5], left: [0.44, 1.34, 0.34, 1.4, 0, 0.2], feet: [0.14, 0, 0, -0.14, 0, 0] });
const VAULTS = shape({ hips: [0.80, 0, 0.60, 0, 0], back: [0.30, 0, 0], head: [-0.60, 0, 0], jaw: [0.9], right: [-0.50, 1.50, 0.20, 2.0, -0.4, 1.5], left: [0.40, 0.80, 0.50, 0.8, 0, 0.2], feet: [0.24, 0.30, 0.44, -0.26, -0.30, 0.20] });
/** One hand on the anchor beside him, the other works the horn: a breath, and he leans back into it. */
const INHALES = shape({ hips: [0.94, 0, 0.10, 0, 0], back: [0.28, 0, 0], head: [0.10, -0.2, 0], jaw: [0.2], right: [-0.52, 1.02, 0.24, 0.9, 0, 1.4], left: [0.30, 1.40, 0.34, 2.2, -0.9, 1.1], feet: [0.26, 0.10, 0, -0.28, -0.08, 0] });
const BLOWS = shape({ hips: [0.98, -0.02, -0.18, 0.12, 0], back: [-0.34, 0.12, 0], head: [-0.42, -0.1, 0], jaw: [1], right: [-0.52, 1.02, 0.18, 0.9, 0, 1.4], left: [0.30, 1.46, 0.20, 2.4, -0.9, 1.4], feet: [0.30, 0.16, 0, -0.30, -0.10, 0] });
/** Both fists in the net at his chest, and then it is off. */
const CLAWS = shape({ hips: [0.88, 0, 0.26, 0, 0], back: [0.48, 0, 0], head: [0.18, 0, 0], jaw: [0.8], right: [-0.12, 1.34, 0.30, 2.0, 1.0, 1.4], left: [0.12, 1.34, 0.30, 2.0, -1.0, 1.4] });
const TEARS = shape({ hips: [0.99, -0.04, -0.20, 0, 0], back: [-0.42, 0, 0], head: [-0.36, 0, 0], jaw: [1.1], right: [-0.62, 1.50, 0.02, 2.2, -0.9, 0.9], left: [0.62, 1.50, 0.02, 2.2, 0.9, 0.9], feet: [0.32, 0.18, 0, -0.32, -0.12, 0] });
const LURKS = shape({ hips: [0.84, 0.02, 0.36, 0, 0], back: [0.34, 0, 0], head: [-0.52, 0, 0], jaw: [0.3], right: [-0.46, 0.82, -0.26, 0.1, 0, 1.5], left: [0.46, 0.92, 0.30, 0.9, 0, 0.1] });

// The end.
const KNEELS = shape({ hips: [0.46, 0, 0.16, 0, 0.05], back: [0.42, 0, 0.08], head: [0.10, 0.1, 0.2], jaw: [0.7], right: [-0.40, 0.66, 0.24, 0.6, 0, 1.4], left: [0.06, 1.10, 0.28, 1.6, -0.8, 0.8], feet: [0.24, -0.34, 0.03, -0.24, -0.30, 0.03], knees: [1] });
const TOPPLES = shape({ hips: [0.60, -0.10, -0.40, 0, 0.1], back: [-0.10, 0, 0.1], head: [-0.2, 0, 0], jaw: [1], right: [-0.60, 1.30, 0.20, 1.8, -0.6, 1.3], left: [0.62, 1.40, 0.10, 2.0, 0.7, 0], feet: [0.28, 0.34, 0.06, -0.26, 0.10, 0] });
/** On his face, dragged down the boards by his own weight, clawing at them. */
const SLIDES = shape({ hips: [0.20, 0, 1.38, 0, 0], back: [-0.14, 0, 0], head: [-0.66, 0, 0], jaw: [1], right: [-0.28, 0.22, 0.92, 1.7, 0, 0.6], left: [0.34, 0.18, 0.86, 1.7, 0, 0.5], feet: [0.20, -0.86, 0.06, -0.20, -0.90, 0.06] });

const steps = (r: CaptainPose) => r.loose ? FREE : STAND;
/** What he is doing now, and how quickly he gets there: the share left after a second is e to the minus that. */
function doing(b: CaptainPose, time: number): [Shape, number] {
  const { t, phase, act } = b, w = phase === 'windup', h = phase === 'hit', rest = steps(b);
  if (b.dead >= 0) {
    const d = b.dead, reach = 0.5 + 0.5 * Math.sin(time * 9), thrash = Math.sin(time * 13), claws = shape({ right: [-0.28, 0.22 + 0.10 * reach, 0.80 + 0.18 * reach, 1.7, 0, 0.9], left: [0.34, 0.18 + 0.10 * (1 - reach), 0.98 - 0.18 * reach, 1.7, 0, 0.7], back: [-0.24, 0.10 * thrash, 0.06 * thrash] }, SLIDES);
    return [along(d, [[0, HIT], [0.45, KNEELS], [END.tips, KNEELS], [END.tips + 0.45, TOPPLES], [END.slides, TOPPLES], [END.slides + 0.5, SLIDES], [END.slides + 0.9, claws], [END.quiet, claws]]), 24];
  }
  if (b.scene >= 0 && b.scene < SCENE.ends) return [along(b.scene, [
    [0, CLINGS], [SCENE.hand - 0.1, shape({ right: [-0.36, 1.90, 0.10, 2.8, 0.1, 0.1], left: [0.38, 1.80, 0.06, 2.8, -0.1, 0.1] }, CLINGS)], [SCENE.hand + 0.12, CLINGS], [SCENE.hand + 1.0, CLINGS], [SCENE.stands - 0.45, VAULTS], [SCENE.stands, RISES], [SCENE.stands + 0.6, REELS], [SCENE.frees - 0.12, HEAVES],
    [SCENE.frees + 0.35, REELS], [SCENE.shuts - 0.62, DRAWN], [SCENE.shuts - 0.38, THROWN], [SCENE.shuts - 0.1, REELS], [SCENE.shuts + 0.14, HEAVES], [SCENE.shuts + 0.6, STAND], [SCENE.roars - 0.12, INHALES], [SCENE.roars + 0.14, shape({ left: TEARS.left }, BLOWS)], [SCENE.free, shape({ left: TEARS.left }, BLOWS)], [SCENE.ends, STAND],
  ]), 40];
  switch (act) {
    case 'swing': return w ? [along(t, [[0, rest], [0.45, COILS], [1, COILS]]), 26] : h ? [HURLS, 30] : [along(t, [[0, HURLS], [0.4, REELS], [1, rest]]), 16];
    case 'slam': return w ? [along(t, [[0, rest], [0.42, LIFTS], [0.80, LIFTS], [1, SLAMS]]), 34] : h ? [SLAMS, 40] : [along(t, [[0, SLAMS], [0.12, SLAMS], [0.26, HEAVES], [0.42, SLAMS], [0.56, HEAVES], [0.70, SLAMS], [0.82, HEAVES], [1, rest]]), 22];
    case 'pull': return w ? [along(t, [[0, rest], [0.40, DRAWN], [0.86, DRAWN], [1, THROWN]]), 30] : h ? [b.hook?.back ? REELS : THROWN, 18] : [along(t, [[0, REELS], [1, rest]]), 16];
    case 'topple': return w ? [along(t, [[0, rest], [0.36, DRAWN], [0.52, THROWN], [0.84, THROWN], [1, HEAVES]]), 28] : h ? [REELS, 18] : [rest, 12];
    case 'throw': return w ? [along(t, [[0, GRABS], [0.22, GRABS], [0.62, HOLDS], [0.86, shape({ hips: [0.96, -0.08, -0.22, 0, 0], back: [-0.34, 0, 0] }, HOLDS)], [1, TOSSES]]), 34] : h ? [TOSSES, 34] : [along(t, [[0, TOSSES], [0.4, TOSSES], [1, rest]]), 16];
    case 'crane': return w ? [along(t, [[0, rest], [0.35, INHALES], [0.6, WAVES], [1, WAVES]]), 20] : h ? [along(t, [[0, WAVES], [0.6, shape({ left: [0.62, 1.40, 0.10, 1.8, 0.8, 0.1] }, WAVES)], [1, rest]]), 14] : [rest, 12];
    case 'haul': return w ? [along(t, [[0, rest], [0.34, DRAWN], [0.5, THROWN], [0.8, REELS], [1, TOWS]]), 26] : h ? [between(TOWS, shape({ hips: [0.84, -0.12, -0.30, 0, 0] }, TOWS), 0.5 + 0.5 * Math.sin(b.gait * Math.PI * 4)), 16] : [along(t, [[0, REELS], [1, rest]]), 14];
    case 'drag': return w ? [along(t, [[0, rest], [0.5, CROUCH], [1, shape({ right: CHARGES.right }, CROUCH)]]), 20] : h ? [CHARGES, 24] : [along(t, [[0, CROUCH], [1, rest]]), 14];
    case 'rush': return w ? [along(t, [[0, LURKS], [0.4, CROUCH], [1, shape({ jaw: [1] }, CROUCH)]]), 20] : h ? [shape({ right: [-0.46, 1.62, -0.24, 2.6, -0.2, 1.5] }, CHARGES), 26] : [along(t, [[0, CROUCH], [1, rest]]), 14];
    case 'stunned': return w ? [FLAT, 26] : h ? [along(t, [[0, FLAT], [0.10, FLAT], [0.26, STUNNED], [1, STUNNED]]), 16] : [along(t, [[0, STUNNED], [0.55, RISES], [1, rest]]), 18];
    case 'plunge': return w ? [CROUCH, 24] : [along(t, [[0, CROUCH], [0.2, LEAPS], [1, LEAPS]]), 26];
    case 'punch': return w ? [PUNCHES, 30] : h ? [PUNCHES, 40] : [along(t, [[0, PUNCHES], [0.2, PEERS], [1, PEERS]]), 20];
    case 'hang': return w ? [along(t, [[0, CLINGS], [0.5, CLINGS], [1, shape({ back: [0.10, -0.30, 0], right: [-0.58, 1.50, -0.05, 2.2, -0.4, 1.5] }, CLINGS)]]), 26] : h ? [STRIKES, 30] : [along(t, [[0, STRIKES], [0.2, shape({ right: [-0.30, 1.22, 0.52, 1.3, 0.1, 1.5] }, CLINGS)], [1, CLINGS]]), 16];
    case 'tear': return [PUNCHES, 20];
    case 'board': return w ? [CLINGS, 24] : h ? [along(t, [[0, CLINGS], [0.25, VAULTS], [0.7, VAULTS], [1, RISES]]), 32] : [along(t, [[0, RISES], [1, STAND]]), 14];
    case 'horn': return w ? [along(t, [[0, STAND], [0.4, INHALES], [0.9, INHALES], [1, BLOWS]]), 26] : h ? [along(t, [[0, BLOWS], [0.36, BLOWS], [0.46, CLAWS], [0.54, CLAWS], [0.60, TEARS], [0.88, TEARS], [1, FREE]]), 30] : [FREE, 12];
    case 'loom': return [LURKS, 10];
    default: return [b.speed > (CAPTAIN.walk + CAPTAIN.run) / 2 ? RUN : rest, 9];
  }
}

const SIDES = [['L', 1], ['R', -1]] as const;
type Body = Parameters<typeof legTo>[0];
const HORN = V(0.230, 1.652, 0.24), HIP = V(-0.285, 1.05, 0.04), LINK = 0.205, MOST = 130;

/** A ship's lantern, its ring at the origin. In metres. */
export function lantern(): { root: THREE.Group; flame: THREE.MeshBasicMaterial } {
  const root = new THREE.Group(), brass = new THREE.MeshStandardMaterial({ color: 0x6a4a1c, roughness: 0.45, metalness: 0.8 }), flame = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffa040).multiplyScalar(3.4) });
  const add = (g: THREE.BufferGeometry, y: number, m: THREE.Material = brass) => { const o = new THREE.Mesh(g, m); o.position.y = y; o.castShadow = m === brass; root.add(o); return o; };
  add(new THREE.TorusGeometry(0.075, 0.012, 6, 16), -0.07); add(new THREE.CylinderGeometry(0.03, 0.05, 0.06, 10), -0.17); add(new THREE.CylinderGeometry(0.055, 0.15, 0.09, 12), -0.245); add(new THREE.CylinderGeometry(0.105, 0.105, 0.27, 14), -0.425, flame); add(new THREE.CylinderGeometry(0.14, 0.155, 0.07, 14), -0.595);
  for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2, o = add(new THREE.CylinderGeometry(0.010, 0.010, 0.28, 5), -0.425); o.position.x = Math.sin(a) * 0.132; o.position.z = Math.cos(a) * 0.132; }
  for (const y of [-0.36, -0.49]) add(new THREE.TorusGeometry(0.132, 0.009, 5, 20).rotateX(Math.PI / 2), y);
  return { root, flame };
}
const IRON = new THREE.MeshStandardMaterial({ color: 0x3a2418, roughness: 0.62, metalness: 0.45 });
/** A link of his chain, drawn out along z. */
export const chainLinks = (most: number): THREE.InstancedMesh => { const m = new THREE.InstancedMesh(new THREE.TorusGeometry(0.085, 0.029, 6, 12).rotateY(Math.PI / 2).scale(1, 1, 1.55), IRON, most); m.frustumCulled = false; m.castShadow = true; m.count = 0; return m; };

class RealCaptain implements CaptainLook {
  readonly root = new THREE.Group();
  private readonly skin = captainSkin(); private readonly man = new CaptainMan(this.skin);
  private readonly anchor = CaptainMan.anchor(this.skin); private readonly chain = chainLinks(MOST); private readonly light = lantern();
  private now: Shape = between(STAND, STAND, 0);
  private readonly rng = makeRng(733); private readonly grip = new Grip(); private readonly jolt = new Jolt(); private readonly flaps = [0, 0, 0, 0, 0, 0]; private readonly hair = [0, 0, 0, 0];
  private readonly ring = V(0, 2, 0); private readonly points = V(0, 1, 0); private set = false;
  private hurt = 0; private wasScene = -1; private wasDead = -1; private wasHeading = 0; private readonly was = V(); private shuffle = 0; private turning = 0; private roar = 0; private links = 0; private rel = 0; private reach = 0;

  constructor() {
    this.man.root.scale.setScalar(SIZE);
    this.root.add(this.man.root, this.man.rags, this.anchor, this.chain, this.light.root);
  }

  pose(dt: number, b: CaptainPose, time: number): void {
    const { man, skin, now, jolt } = this, dead = b.dead >= 0, ease = (rate: number) => 1 - Math.exp(-rate * dt), scene = b.scene >= 0 && !dead;
    skin.ice.value += (Number(b.frozen && !dead) - skin.ice.value) * ease(b.frozen ? 9 : 4); skin.burn.value += (Number(b.burning && !dead) - skin.burn.value) * ease(4);
    if (b.frozen && !dead) return;
    const seized = this.grip.update(dt, b.electric && !dead); skin.shock.value = seized * (0.5 + 0.5 * shake(time * 18, 3));
    const lost = 1 - Math.max(0, b.health); skin.blood.value += ((scene ? 0.1 : 0.12 + lost * 0.42) - skin.blood.value) * ease(2);
    skin.wet.value += ((b.lift < -0.5 ? 1 : 0.12) - skin.wet.value) * ease(b.lift < -0.5 ? 9 : 0.16);
    if (b.hurt > this.hurt + 0.3) jolt.hit((this.rng() - 0.6) * b.hurt * 1.1, (this.rng() - 0.5) * b.hurt * 1.8, (this.rng() - 0.5) * b.hurt * 1.2);
    this.hurt = b.hurt; jolt.update(dt);

    const [to, rate] = doing(b, time), leaps = b.scene === 0 || dt >= 0.5 || (scene && Math.abs(b.scene - this.wasScene) > 0.4) || (dead && this.wasDead >= 0 && b.dead - this.wasDead > 0.4), k = leaps ? 1 : ease(rate);
    for (const part of PARTS) to[part].forEach((v, i) => { now[part][i] += (v - now[part][i]) * k; });
    const spin = Math.abs(wrap(b.heading - this.wasHeading)); this.wasHeading = b.heading;
    man.root.position.set(b.x, b.y + b.lift, b.z); man.root.quaternion.setFromAxisAngle(UP, b.heading);
    if (b.tilt) man.root.quaternion.premultiply(q1.setFromAxisAngle(v1.set(0, 0, 1), b.tilt));
    const loud = scene ? over(b.scene, SCENE.roars, SCENE.roars + 0.1) * (1 - over(b.scene, SCENE.free, SCENE.ends)) : dead ? over(b.dead, END.tips, END.tips + 0.2) : b.act === 'horn' ? (b.phase === 'hit' ? over(b.t, 0.52, 0.6) : 0) : b.phase === 'hit' && ['slam', 'swing', 'throw', 'rush', 'hang'].includes(b.act) ? 0.8 : 0;
    this.roar += (loud - this.roar) * ease(16);
    this.lay(b, dt, time, seized, spin / Math.max(dt, 0.001));
    this.flap(dt, b, time);
    this.lose(b);
    man.root.updateMatrixWorld(true);
    if (!b.loose) { man.dress(); skin.drop.value = -1; } else if (skin.drop.value < 0) { skin.drop.value = 0.001; man.net.castShadow = false; } else skin.drop.value += dt;
    if (!b.loose) man.net.castShadow = true;
    man.net.visible = skin.drop.value < 26; man.clumps.forEach((c, i) => { c.visible = i >= b.bared; });
    this.carry(b, leaps ? 1 : dt, time);
    this.hang(dt, b, time);
    this.wasScene = scene ? b.scene : -1; this.wasDead = b.dead; this.set = true;
  }

  /** Where the anchor points while he swings it, from where he faces. Null while his arms do something else. */
  private sweep(b: CaptainPose): number | null {
    if (b.dead >= 0 || b.scene >= 0) return null;
    const { act, phase, t } = b, arc = CAPTAIN_ATTACKS.swing.arc * DEG, over_ = CAPTAIN_ATTACKS.hang.arc * DEG, from = b.way - b.heading;
    if (act === 'swing') return phase === 'windup' ? (t < 0.3 ? null : from + b.side * lerp(0.4, arc, over(t, 0.3, 0.95))) : phase === 'hit' ? from + b.side * (1 - 2 * t) * arc : t < 0.35 ? from - b.side * arc : null;
    if (act === 'hang') return phase === 'windup' ? (t < 0.5 ? null : from - lerp(0.6, over_, over(t, 0.5, 1))) : phase === 'hit' ? from + lerp(-over_, over_, over(t, 0.15, 0.9)) : null;
    return null;
  }

  /** Lays his body along the shape he is in, and adds steps, breath and everything that shakes him. */
  private lay(b: CaptainPose, dt: number, time: number, seized: number, spin: number): void {
    const { man, now: n, jolt } = this, { bones, person: p } = man, dead = b.dead >= 0, scene = b.scene >= 0 && !dead;
    const still = dead || scene || Math.abs(b.lift) > 0.3 || ['stunned', 'plunge', 'punch', 'hang', 'tear', 'board', 'horn'].includes(b.act);
    const fast = clamp((b.speed - CAPTAIN.walk) / (CAPTAIN.run - CAPTAIN.walk), 0, 1), walks = still ? 0 : clamp(b.speed / (CAPTAIN.walk * 0.6), 0, 1);
    this.turning = still ? 0 : this.turning + (clamp(spin / 1.4, 0, 1) * (1 - walks) - this.turning) * (1 - Math.exp(-9 * dt)); this.shuffle += dt * 1.1 * this.turning;
    const gait = walks > 0.02 ? b.gait : this.shuffle, wave = gait * Math.PI * 2, ground = lerp(0.64, 0.42, fast), back = b.act === 'haul' ? -1 : 1, stride = (CAPTAIN.stride / SIZE) * lerp(0.72, 1, fast) * ground * 0.5 * walks * back;
    const j = (i: number, rate = 19) => shake(time * rate, i) * seized * 0.8 * (0.4 + 0.6 * Math.abs(shake(time * 4.1, i + 60)));
    const heave = dead ? 2.6 : b.loose ? 2.2 : 1.4, breath = Math.sin(time * (dead ? 4 : b.loose ? 2.9 : 1.6)) * heave, rock = Math.sin(wave) * walks;
    // He rolls from one leg onto the other like a ship, and comes down hard on each.
    const [hy, hz, pitch, yaw, roll] = n.hips, fall = walks * 0.034 * Math.abs(Math.cos(wave)) ** 2;
    const swing = this.sweep(b), near = 1 - Math.exp(-(swing === null ? 9 : 30) * dt); this.reach += (Number(swing !== null) - this.reach) * near; if (swing !== null) this.rel += (clamp(wrap(swing), -2.1, 2.1) - this.rel) * near;
    const twist = this.rel * this.reach;
    bones.hips.position.set(rock * -0.052 + j(1) * 0.03, hy - fall - walks * 0.02 + breath * 0.003, hz + j(2) * 0.03);
    const hips = turned(Q(), pitch + j(3) * 0.1 + fast * walks * 0.05, yaw * (1 - walks * 0.6) + Math.cos(wave) * 0.16 * walks * back + twist * 0.24, roll + rock * 0.085); man.turn('hips', hips);
    const [bx, by, bz] = n.back, [nx, ny, nz] = n.head, { x: gx, y: gy, z: gz } = jolt.now, shout = this.roar * 0.05;
    spine(p, bx + breath * 0.014 + j(5) * 0.2 + gx * 0.5 + fall * 1.2, by - Math.cos(wave) * 0.20 * walks * back + j(6) * 0.3 + gy * 0.5 + twist * 0.42, bz - rock * 0.07 + j(7) * 0.2 + gz * 0.5);
    const daze = b.act === 'stunned' ? 1 : 0;
    head(p, nx + j(8) * 0.4 - gx * 0.4 + shake(time * 13, 8) * shout - breath * 0.010 + daze * 0.12 * Math.sin(time * 2.6), ny + 0.06 * shake(time * 0.6, 51) + j(9) * 0.5 - twist * 0.35 + daze * 0.25 * Math.sin(time * 1.9), nz + 0.03 * shake(time * 0.7, 56) - rock * 0.05 + j(10) * 0.3 + gz * 0.3 + daze * 0.18 * Math.cos(time * 1.9));
    man.turn('jaw', turned(q2, clamp(Math.max(n.jaw[0], this.roar * (0.9 + 0.2 * shake(time * 11, 54))) + Math.max(0, breath) * 0.03 + j(11) * 0.3, 0, 1.15) * 0.42, 0, 0));

    const [lx, lz, lu, rx, rz, ru] = n.feet, knees = n.knees[0], swims = b.lift < -1.2;
    for (const [side, m] of SIDES) {
      const [step, high] = pace(gait + (m > 0 ? 0 : 0.5), ground), [x, z, up] = m > 0 ? [lx, lz, lu] : [rx, rz, ru], rest = man.at[`foot${side}`], share = 1 - walks * 0.85, lift = high * (walks * lerp(0.10, 0.22, fast) + this.turning * 0.06), tail = hy < 0.3 && z > 0.4 ? -1.2 : hy < 0.3 && z < -0.4 ? 1.3 : 0, paddle = swims ? Math.sin(time * 3 + m) * 0.10 : 0;
      legTo(man as unknown as Body, side, hips, V(x * lerp(1, 0.8, walks), rest.y + up + lift, z * share + step * stride + paddle), m * lerp(0.34, 0.14, knees), (1 - knees) * (lift * 2.2 + tail + (up > 0.15 || swims ? 0.8 : 0)) + knees * 1.4, m * 0.24, knees);
    }
    chestOf(p);
    const swings = walks * (b.act === 'move' || b.act === 'loom' ? 1 : 0);
    for (const [side, m] of SIDES) {
      const [x, y, z, up, turn, curl] = m > 0 ? n.left : n.right, i = m > 0 ? 11 : 14, arm = Math.sin(wave) * -m, free = m > 0 ? 1 : 0.18;
      const at = V(x - rock * 0.03 + j(i) * 0.12, y - fall + breath * 0.005 + j(i + 1) * 0.12 + Math.abs(arm) * swings * 0.04 * free, z + arm * swings * lerp(0.16, 0.30, fast) * free + j(i + 2) * 0.12);
      // On the chain, both hands go where the anchor goes.
      if (this.reach > 0.01) { const a = twist * 0.92 + (m > 0 ? -0.10 : 0.06), far = m > 0 ? 0.40 : 0.62; at.lerp(v1.set(Math.sin(a) * far - 0.02, lerp(1.24, y, b.act === 'hang' ? 0.4 : 0), Math.cos(a) * far + 0.02), b.act === 'hang' && m > 0 ? 0 : this.reach); }
      armTo(p, side, at, V(m * 0.85, y > 1.45 ? -0.35 : -0.7, -0.45), turned(Q(), -lerp(up, m < 0 || b.act !== 'hang' ? 1.5 : up, this.reach) + j(i + 3) * 0.6, turn + twist * (m > 0 ? 0.6 : 0.8)), clamp(curl + j(i + 4) * 0.8, 0, 1.6)); man.turn(`claw${side}`, turned(q2, 0, 0, -m * curl * 0.9));
    }
  }

  /** The halves of his coat trail behind and swing as he turns, and his beard drags after his chin. */
  private flap(dt: number, b: CaptainPose, time: number): void {
    const { man, flaps: f, hair: g } = this, h = Math.min(dt, 0.04), [, , pitch] = this.now.hips, y = b.y + b.lift, rise = dt > 0 ? clamp((y - this.was.y) / Math.max(dt, 0.004), -9, 9) : 0; this.was.y = y;
    const want = clamp(b.speed * 0.06 * (b.act === 'haul' ? -0.5 : 1) - rise * 0.07, -0.3, 1.4), sit = this.now.hips[0] < 0.3 && pitch < 0.5 ? 1.0 : 0, soaked = b.lift < -1.2 ? 0.25 * Math.sin(time * 1.3) : 0;
    for (const [i, [side, m]] of SIDES.entries()) {
      const to = pitch > 1 ? 0 : clamp(want + sit - pitch * 0.8 + 0.04 * Math.sin(time * 1.4 + i) + soaked, -0.9, 1.5); f[i * 3] += f[i * 3 + 1] * h; f[i * 3 + 1] += ((to - f[i * 3]) * 46 - f[i * 3 + 1] * 7) * h; f[i * 3 + 2] += (f[i * 3] - f[i * 3 + 2]) * (1 - Math.exp(-6 * h));
      man.turn(`tail${side}`, turned(q1, f[i * 3], 0, m * 0.04)); man.turn(`skirt${side}`, turned(q1, clamp((f[i * 3 + 2] - f[i * 3]) * 1.1 + want * 0.2, -0.7, 0.7), 0, 0));
    }
    const [bend] = this.now.back, nod = this.now.head[0], hangs = clamp(-(pitch + bend + nod) * 0.75, -0.55, 1.0) + this.now.jaw[0] * -0.25, side_ = clamp(-(this.now.head[1] + this.jolt.now.y) * 0.5, -0.5, 0.5) + 0.05 * Math.sin(time * 1.9);
    for (const [k, to, i] of [[0, hangs + clamp(b.speed, 0, 8) * 0.03, 1], [2, side_, 3]] as const) { g[k] += g[i] * h; g[i] += ((to - g[k]) * 70 - g[i] * 6.5) * h; }
    man.turn('beard', turned(q1, clamp(g[0], -0.5, 1.1), 0, clamp(g[2], -0.6, 0.6)));
  }

  /** What each of the orcas has taken off him. */
  private lose(b: CaptainPose): void {
    const { bones } = this.man, gone = (at: number) => (b.dead >= at ? 0.001 : 1);
    bones.calfR.scale.setScalar(gone(END.first)); bones.foreL.scale.setScalar(gone(END.second)); bones.thighL.scale.setScalar(gone(END.third));
  }

  private place(bone: 'head' | 'chest' | 'hips', at: THREE.Vector3, out = V()): THREE.Vector3 { const { man } = this; return out.copy(at).sub(man.at[bone]).multiplyScalar(SIZE).applyQuaternion(man.way(bone, q2)).add(man.bones[bone].getWorldPosition(v3)); }

  /** Where his anchor is and which way it points, and the chain from his hand to it. */
  private carry(b: CaptainPose, dt: number, time: number): void {
    const { act, phase, t } = b, ground = b.y, hand = this.hand('R'), ring = V(), way = V(), ahead = (a: number, d: number, y: number) => V(b.x + Math.sin(a) * d, y, b.z + Math.cos(a) * d); let rate = 16, slack = 0.25, chain = true;
    const over_ = () => { const top = this.place('chest', V(-0.20, 1.66, 0.0)); ring.copy(hand); way.copy(top).sub(hand).normalize(); chain = false; rate = 26; };
    const crown = (at: THREE.Vector3, d: THREE.Vector3) => { way.copy(d).normalize(); ring.copy(at).addScaledVector(way, -SHANK); };
    const swing = this.sweep(b), w = phase === 'windup', h = phase === 'hit', scene = b.scene >= 0 && b.dead < 0;
    if (b.dead >= 0) {
      // He drives it into the boards above him, and that is what he hangs on, until there is nobody left on the chain.
      if (b.dead < END.tips + 0.3) { crown(ahead(b.heading + 0.9, 2.6, ground + 0.12), V(0.8, -0.35, 0.3)); }
      else if (b.dead < END.takes + 0.1) { const at = V(b.x + 4.6, 0, b.z - 0.7); at.y = ground + 4.6 * Math.sin(b.tilt) - 0.2; crown(at, V(0.25, -0.95, 0.1)); slack = 0.02; }
      else { const k = b.dead - END.takes; crown(V(b.x + 4.6 - 9 * Math.min(1, k) ** 2, ground + 0.2 - 5 * Math.max(0, k - 0.6) ** 2, b.z - 0.7), V(0.9, -0.2, 0)); }
    } else if (b.hook) {
      const o = V(b.hook.x, ground + b.hook.y, b.hook.z), d = o.clone().sub(hand); if (scene && b.scene < SCENE.frees) { d.normalize().add(V(0, -0.9, 0)); slack = lerp(0.35, 0.01, over(b.scene, SCENE.still, SCENE.tight)); } else slack = b.hook.back ? 0.02 : 0.08;
      if (act === 'haul') { crown(o, d.setY(-0.6)); } else crown(o.addScaledVector(d.clone().normalize(), 0.4), d); rate = 60;
    } else if (scene) { if (b.scene < SCENE.stands) { ring.copy(hand); way.copy(DOWN); this.anchor.visible = false; } else if (b.scene > SCENE.roars - 0.3) { crown(ahead(b.heading - 1.45, 1.35, ground - 0.12), V(0.05, -1, 0.05)); slack = 0.12; } else over_(); }
    else if (swing !== null) {
      const a = b.heading + swing, full = act === 'hang' ? CAPTAIN_ATTACKS.hang.reach : CAPTAIN_ATTACKS.swing.reach, far = h ? full - 0.3 : lerp(2.6, full - 0.8, over(t, 0.3, 1)), high = act === 'hang' ? 0.75 : h ? 1.05 + 0.5 * Math.abs(1 - 2 * t) : lerp(1.6, 1.9, t); crown(ahead(a, far, ground + high), V(Math.sin(a), -0.12, Math.cos(a))); rate = 45; slack = 0.03;
    } else if (act === 'swing') { if (w) { crown(ahead(b.heading - 1.3, 1.8, ground + 1.2), V(-0.3, -1, 0)); rate = 9; } else { over_(); rate = lerp(5, 26, t); chain = t < 0.75; } }
    else if (act === 'slam') {
      const aim = b.spot ? V(b.spot.x, 0, b.spot.z) : ahead(b.way, CAPTAIN_ATTACKS.slam.out, 0), out = Math.hypot(aim.x - b.x, aim.z - b.z);
      if (w) { const a = lerp(-0.9, 2.22, over(t, 0.62, 1) ** 1.5), up = 1.45 * SIZE, long = lerp(4.2, Math.hypot(out, up), over(t, 0.62, 1)); if (t < 0.3) over_(); else { const s = Math.sin(a) * long, c = Math.cos(a) * long; crown(ahead(b.way, s, ground + up + c), V(Math.sin(b.way) * Math.sin(a), Math.cos(a), Math.cos(b.way) * Math.sin(a))); slack = 0.03; rate = lerp(9, 60, over(t, 0.3, 0.75)); } }
      else if (h || t < 0.82) { const tug = h ? 0 : 0.05 * Math.sin(t * 60) * over(t, 0.2, 0.3); crown(aim.setY(ground - 0.28), V(Math.sin(b.way) * (0.62 + tug), -0.8, Math.cos(b.way) * (0.62 + tug))); rate = 80; slack = 0.10; } else { over_(); rate = 9; chain = t < 0.95; }
    } else if (act === 'pull' || act === 'topple' || act === 'haul') { if (w && t > 0.12) { const a = time * 9; crown(this.hand('R').add(V(Math.sin(a) * 1.9, 0.5, Math.cos(a) * 1.9)), V(Math.sin(a), -0.15, Math.cos(a))); slack = 0.02; rate = 24; } else { over_(); rate = 12; } }
    else if (act === 'throw' || act === 'crane' || act === 'plunge' || act === 'board' || act === 'tear') { ring.copy(this.place('chest', V(-0.02, 1.52, -0.27))); way.copy(V(0.12, -1, -0.12)).applyQuaternion(q1.setFromAxisAngle(UP, b.heading)); rate = 18; slack = 0.2; }
    else if (act === 'drag' || act === 'loom') { crown(ahead(b.act === 'drag' ? b.way : b.heading, act === 'drag' ? -4.0 : -3.4, ground + 0.16 + 0.05 * Math.abs(Math.sin(time * 23)) * Math.min(1, b.speed / 4)), V(-Math.sin(b.heading), -0.12, -Math.cos(b.heading))); rate = 14; slack = 0.05; }
    else if (act === 'rush') { const top = this.place('chest', V(-0.30, 1.75, -0.4)); ring.copy(hand); way.copy(top).sub(hand).normalize().lerp(V(-Math.sin(b.heading), 0.9, -Math.cos(b.heading)), 0.5).normalize(); chain = false; rate = 20; }
    else if (act === 'punch') { const at = b.spot ?? b, up = w ? -3.2 : h ? lerp(-1.5, 1.9, over(t, 0, 0.22)) : 1.35; crown(V(at.x, ground + up, at.z), V(0.08, 1, 0.05)); rate = 60; chain = false; }
    else if (act === 'hang') { crown(phase === 'recover' ? ahead(b.way + 0.45, 3.2, ground + 0.1) : ahead(b.way - 0.8, 1.7, ground + 1.2), V(Math.sin(b.way), -0.45, Math.cos(b.way))); rate = 14; }
    else if (act === 'stunned') { crown(ahead(b.heading - 1.2, 2.9, ground + 0.15), V(Math.sin(b.heading - 1.6), -0.1, Math.cos(b.heading - 1.6))); rate = 12; slack = 0.3; }
    else if (act === 'horn' && !(phase === 'recover' && t > 0.5)) { crown(ahead(b.heading - 1.45, 1.35, ground - 0.12), V(0.05, -1, 0.05)); rate = 12; slack = 0.12; }
    else over_();
    if (!scene || b.scene >= SCENE.stands || b.hook) this.anchor.visible = true;
    const k = this.set && dt < 0.5 ? 1 - Math.exp(-rate * dt) : 1; this.ring.lerp(ring, k); this.points.lerp(way, k); if (this.points.lengthSq() < 0.02) this.points.copy(way); this.points.normalize();
    if (!chain && k > 0.2) this.ring.lerp(ring, 0.6);
    const { anchor } = this; anchor.position.copy(this.ring);
    // Its arms lie across the way it points, so that both of them show from above.
    const y = v1.copy(this.points).negate(), x = v2.crossVectors(UP, y); if (x.lengthSq() < 0.05) x.set(Math.cos(b.heading), 0, -Math.sin(b.heading)); x.normalize(); anchor.quaternion.setFromRotationMatrix(m1.makeBasis(x, y, V().crossVectors(x, y)));
    this.links = 0;
    const gone = b.dead > END.takes + 0.05; if (chain && anchor.visible && !gone) this.string(hand, this.ring, slack, b);
    // The rest of it goes round to his back in a loop.
    if (!gone) this.string(hand, this.place('hips', V(-0.12, 1.02, -0.24)), scene && b.scene < SCENE.stands ? 0.1 : 0.55, b); this.chain.count = this.links; this.chain.instanceMatrix.needsUpdate = true;
  }
  /** Links from one place to another. `slack` is how far it hangs through, as a share of its length. */
  private string(a: THREE.Vector3, z: THREE.Vector3, slack: number, b: CaptainPose): void {
    const far = a.distanceTo(z), many = Math.min(MOST - this.links, Math.max(1, Math.round((far * (1 + slack * slack * 2.2)) / LINK))), low = b.lift < -0.5 ? -9 : b.y + 0.05, spot = (k: number, out: THREE.Vector3) => { out.lerpVectors(a, z, k); out.y = Math.max(Math.min(low, out.y), out.y - far * slack * 4 * k * (1 - k) * 0.9); return out; };
    for (let i = 0; i < many; i++) { const k = (i + 0.5) / many, at = spot(k, v1), to = spot(Math.min(1, k + 0.5 / many), v2).sub(spot(Math.max(0, k - 0.5 / many), v3)).normalize(); m1.compose(at, q1.setFromUnitVectors(FWD, to).multiply(q2.setFromAxisAngle(FWD, i % 2 ? Math.PI / 2 : 0)), ONE); this.chain.setMatrixAt(this.links++, m1); }
  }

  private readonly sway = [0, 0, 0, 0]; private readonly before = V();
  /** The lantern at his hip hangs straight down, and swings with his steps. */
  private hang(dt: number, b: CaptainPose, time: number): void {
    const { root, flame } = this.light, at = this.place('hips', HIP), h = Math.min(dt, 0.04), s = this.sway, d = dt > 0 ? v1.copy(at).sub(this.before).divideScalar(Math.max(dt, 0.004)) : v1.set(0, 0, 0); this.before.copy(at); if (d.lengthSq() > 400) d.set(0, 0, 0);
    for (const [k, to] of [[0, clamp(d.z * 0.12, -0.9, 0.9)], [2, clamp(-d.x * 0.12, -0.9, 0.9)]] as const) { s[k] += s[k + 1] * h; s[k + 1] += ((to - s[k]) * 38 - s[k + 1] * 2.6) * h; }
    root.position.copy(at); root.rotation.set(s[0], 0, s[2]); const lit = b.dead >= END.takes + 0.3 || b.lift < -3.4 ? 0 : 1; flame.color.set(0xffa040).multiplyScalar(lit * (3.1 + 0.5 * shake(time * 8, 90))); root.visible = b.dead < END.takes + 0.5;
  }

  crown(): THREE.Vector3 { return this.place('head', V(0, 1.90, 0.04)); }
  heart(): THREE.Vector3 { return this.place('chest', V(0, 1.36, 0.10)); }
  foot(i: number): THREE.Vector3 { return this.man.bones[i ? 'footR' : 'footL'].getWorldPosition(V()); }
  hand(side: 'L' | 'R'): THREE.Vector3 { return this.man.bones[`grip${side}`].getWorldPosition(V()); }
  /** The net he tore off. */
  get rags(): THREE.Object3D { return this.man.rags; }
  shell(i: number): THREE.Vector3 { return this.man.clumps[clamp(i, 0, this.man.clumps.length - 1)].getWorldPosition(V()); }
  lamp(): THREE.Vector3 { return this.light.root.position.clone().add(v1.set(0, -0.42, 0)); }
  horn(): THREE.Vector3 { return this.place('chest', HORN); }
  iron(): THREE.Vector3 { return this.ring.clone().addScaledVector(this.points, SHANK); }
  dispose(): void { this.man.dispose(); this.chain.dispose(); (this.anchor.material as THREE.Material).dispose(); }
}
const FWD = V(0, 0, 1), ONE = V(1, 1, 1);
void CAPTAIN_BONES;

export { captainReady };
/** Without his model, see `captainReady`, making one is not possible. */
export const CaptainBody = RealCaptain as new () => CaptainLook;
