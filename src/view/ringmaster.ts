import * as THREE from 'three';
import { crownWay, ownRingmaster, RingMan, ringmasterReady, type RingSkin } from '../assets/ringmaster';
import { RING_DEATH as END, RING_SCENE as SCENE, RINGMASTER } from '../data/ringmaster';
import { clamp, lerp, makeRng } from '../sim/math';
import { legTo, pace } from './attendant';
import { armTo, chestOf, head, Jolt, spine } from './motion';
import type { RingLook, RingPose } from './ringlook';
import { Grip, shake } from './seizure';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion();
const smooth = (t: number) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };
const over = (t: number, a: number, b: number) => smooth((t - a) / (b - a));
const e1 = new THREE.Euler(), q1 = Q(), q2 = Q(), v1 = V(), v2 = V(), v3 = V(), ONE = V(1, 1, 1), m1 = new THREE.Matrix4();
const turned = (out: THREE.Quaternion, x: number, y = 0, z = 0) => out.setFromEuler(e1.set(x, y, z, 'YXZ'));

/** His model is as tall as anybody else. With his hat on he stands 2.6 metres. */
const SIZE = 1.3;
/** Where the hat sits on his head, on the model, and how it is tipped. */
const SEATS = { own: V(0, 1.80, 0.046), old: V(0, 1.772, 0.034) }, TILT = Q().setFromEuler(new THREE.Euler(-0.05, 0, 0.09));

// ---- what he does with his body, as numbers that flow into each other. In metres of the model, seen from between his feet: x to his left, y up, z ahead.

interface Shape {
  /** Height and place of his hips, then how far they are tipped, turned and rolled. */
  hips: number[];
  /** Back: bent, turned, rolled. */
  back: number[];
  /** Head: nod, turn, tilt. */
  head: number[];
  jaw: number[];
  /** Each wrist, which way the hand points (0 down, 1.6 ahead, 3.1 up) and turns to his left, and how far it is closed. */
  right: number[]; left: number[];
  /** Each ankle: out, ahead and off the ground. Left, then right. */
  feet: number[];
  /** How far his knees are on the ground. */
  knees: number[];
  /** 0 his hat is on his head, 1 it is in his right hand. */
  hat: number[];
}
const PARTS = ['hips', 'back', 'head', 'jaw', 'right', 'left', 'feet', 'knees', 'hat'] as const;
/** Chest out, chin up, one hand on his lapel. Showmen stand like this. */
const STAND: Shape = { hips: [1.02, 0, -0.02, -0.18, 0], back: [-0.12, 0.10, 0.02], head: [0.10, 0.08, 0.06], jaw: [0.06], right: [-0.30, 0.94, 0.14, 0.5, -0.1, 0.9], left: [0.09, 1.27, 0.19, 1.7, -1.0, 0.9], feet: [0.13, 0.10, 0, -0.12, -0.06, 0], knees: [0], hat: [0] };
const shape = (s: Partial<Shape>, from = STAND): Shape => ({ ...from, ...s });
function between(a: Shape, b: Shape, k: number): Shape { return Object.fromEntries(PARTS.map((p) => [p, a[p].map((v, n) => lerp(v, b[p][n], k))])) as unknown as Shape; }
function along(t: number, keys: readonly (readonly [number, Shape])[]): Shape {
  let i = 0; while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
  const [t0, a] = keys[i], [t1, b] = keys[Math.min(i + 1, keys.length - 1)];
  return between(a, b, t1 > t0 ? smooth((t - t0) / (t1 - t0)) : 1);
}

/** Hurt: bent over his left side, his hand pressed to it. He looks up from under his brows. */
const FURIOUS = shape({ hips: [0.94, 0.04, 0.16, -0.12, 0.07], back: [0.34, 0.12, 0.10], head: [-0.36, 0.05, 0.10], jaw: [0.42], right: [-0.38, 0.92, 0.22, 0.7, 0.1, 0.9], left: [0.13, 1.06, 0.17, 1.3, -0.9, 0.7], feet: [0.13, 0.00, 0, -0.14, 0.12, 0] });
const RUN = shape({ hips: [0.97, 0.03, 0.22, 0, 0], back: [0.20, 0, 0], head: [-0.36, 0, 0], jaw: [0.4], right: [-0.32, 1.02, 0.10, 0.9, 0.1, 0.9], left: [0.32, 1.02, 0.10, 0.9, -0.1, 0.9], feet: [0.09, 0, 0, -0.09, 0, 0] });
/** Arms wide: ladies and gentlemen. */
const SHOW = shape({ hips: [1.03, 0.02, -0.08, 0, 0], back: [-0.24, 0, 0], head: [-0.12, 0, 0.05], jaw: [0.75], right: [-0.66, 1.46, 0.14, 2.0, -1.0, 0.05], left: [0.66, 1.46, 0.14, 2.0, 1.0, 0.05], feet: [0.16, 0.12, 0, -0.16, -0.06, 0] });

/** The whip far back over his right shoulder, all of him turned away behind it... */
const DRAWN = shape({ hips: [0.98, -0.12, -0.14, -0.55, 0], back: [-0.26, -0.55, -0.10], head: [-0.02, 0.85, 0], jaw: [0.2], right: [-0.52, 1.74, -0.36, 3.2, 0, 1.4], left: [0.42, 1.36, 0.44, 1.7, 0.1, 0.1], feet: [0.15, 0.30, 0, -0.17, -0.24, 0] });
/** ...and all of him behind the crack. */
const CRACKED = shape({ hips: [0.90, 0.14, 0.32, 0.35, 0], back: [0.42, 0.45, 0], head: [-0.46, -0.45, 0], jaw: [0.95], right: [-0.10, 1.24, 0.78, 1.5, 0.1, 1.4], left: [0.52, 1.02, -0.32, 0.4, 0.5, 0.5], feet: [0.17, 0.42, 0, -0.16, -0.36, 0] });
/** Both hands low and crossed, then they fly up: let there be fire. */
const GATHERS = shape({ hips: [0.88, 0, 0.18, 0, 0], back: [0.46, 0, 0], head: [-0.30, 0, 0], jaw: [0.1], right: [0.14, 0.82, 0.38, 0.7, 0.7, 0.8], left: [-0.14, 0.90, 0.36, 0.7, -0.7, 0.8], feet: [0.18, 0.12, 0, -0.18, -0.02, 0] });
const LIGHTS = shape({ hips: [1.03, 0, -0.10, 0, 0], back: [-0.32, 0, 0], head: [-0.25, 0, 0], jaw: [0.6], right: [-0.52, 1.92, 0.10, 2.9, -0.5, 0.05], left: [0.52, 1.92, 0.10, 2.9, 0.5, 0.05], feet: [0.18, 0.12, 0, -0.18, -0.04, 0] });
const SENDS = shape({ hips: [0.92, 0.10, 0.30, 0, 0], back: [0.36, 0, 0], head: [-0.45, 0, 0], jaw: [1], right: [-0.30, 1.22, 0.70, 1.7, -0.3, 0], left: [0.30, 1.22, 0.70, 1.7, 0.3, 0], feet: [0.17, 0.36, 0, -0.17, -0.30, 0] });
/** Two fingers to the brim, off it comes, and round to his left hip. */
const TIPS = shape({ hips: [1.01, 0, 0.02, 0, 0], back: [0.02, 0.10, 0], head: [0.20, 0, -0.10], jaw: [0.15], right: [-0.15, 1.80, 0.16, 2.9, 0.5, 1.2] });
const COILED = shape({ hips: [0.92, -0.06, 0.02, 0.60, 0], back: [0.12, 0.75, 0.05], head: [0.02, -1.0, 0], jaw: [0.2], right: [0.36, 1.12, 0.22, 1.2, 1.3, 1.3], left: [0.44, 1.10, -0.30, 0.5, 0.6, 0.4], feet: [0.16, -0.06, 0, -0.17, 0.26, 0], hat: [1] });
const FLUNG = shape({ hips: [0.93, 0.10, 0.22, -0.45, 0], back: [0.24, -0.50, 0], head: [-0.24, 0.70, 0], jaw: [0.8], right: [-0.66, 1.34, 0.46, 1.6, -0.6, 0.05], left: [0.34, 1.02, -0.26, 0.4, 0.4, 0.6], feet: [0.17, -0.22, 0, -0.17, 0.36, 0], hat: [1] });
/** Without his hat. He bends his head, so that the other one can see. */
const BARED = shape({ hips: [0.97, 0, 0.14, -0.1, 0], back: [0.30, 0.05, 0], head: [0.42, 0, 0], jaw: [0.35], right: [-0.40, 1.02, 0.28, 1.1, -0.2, 0.3], left: [0.40, 1.02, 0.28, 1.1, 0.2, 0.3] });
const CROUCH = shape({ hips: [0.60, -0.10, 0.46, 0, 0], back: [0.40, 0, 0], head: [-0.72, 0, 0], jaw: [0.3], right: [-0.36, 0.54, -0.20, 0.2, 0, 0.6], left: [0.36, 0.54, -0.20, 0.2, 0, 0.6], feet: [0.15, 0.10, 0, -0.15, -0.10, 0] });
const LEAPS = shape({ hips: [1.04, 0, 0.35, 0, 0], back: [0.05, 0, 0], head: [-0.50, 0, 0], jaw: [0.7], right: [-0.60, 1.62, 0.10, 2.2, -0.9, 0.1], left: [0.60, 1.62, 0.10, 2.2, 0.9, 0.1], feet: [0.12, 0.26, 0.40, -0.12, -0.46, 0.26] });
/** Feet first down the barrel, one hand to his hat. */
const SLIDES = shape({ hips: [1.04, 0, -0.45, 0, 0], back: [-0.02, 0, 0], head: [0.25, 0, 0], jaw: [0.8], right: [-0.14, 1.84, 0.10, 2.9, 0.4, 0.8], left: [0.40, 1.86, 0.04, 3.0, 0.3, 0.1], feet: [0.06, 0.42, 0.06, -0.06, 0.40, 0.06] });
/** Out of it, flat on the air, fists ahead. */
const BALL = shape({ hips: [1.0, 0, 1.30, 0, 0], back: [-0.10, 0, 0], head: [-0.90, 0, 0], jaw: [1], right: [-0.13, 1.98, 0.14, 3.0, 0, 1.4], left: [0.13, 1.98, 0.14, 3.0, 0, 1.4], feet: [0.07, -0.72, 0.62, -0.07, -0.80, 0.70] });
const CRATER = shape({ hips: [0.50, -0.06, 0.62, 0, 0], back: [0.60, 0.10, 0], head: [-0.40, 0, 0], jaw: [0.5], right: [-0.22, 0.12, 0.46, 0.4, 0, 1.4], left: [0.50, 0.72, -0.30, 0.1, 0.5, 0.4], feet: [0.24, 0.22, 0, -0.18, -0.24, 0], knees: [0.4] });
const DUSTS = shape({ hips: [0.98, 0, 0.08, 0, 0], back: [0.18, 0.2, 0], head: [0.22, 0.2, 0], right: [-0.08, 1.24, 0.22, 1.0, 1.0, 0.2], left: [0.34, 0.96, 0.20, 0.6, 0.1, 0.4] });
/** One arm to the door, one behind his back. */
const INVITES = shape({ hips: [1.0, 0, 0.04, 0.1, 0], back: [0.16, 0.10, 0.06], head: [0.0, 0.2, 0.18], jaw: [0.25], right: [-0.64, 1.18, 0.30, 1.6, -0.7, 0], left: [0.05, 1.05, -0.20, 0.4, -1.2, 0.6] });
const TADA = shape({ right: [-0.60, 1.74, 0.16, 2.6, -0.8, 0.05], left: [0.60, 1.74, 0.16, 2.6, 0.8, 0.05], feet: [0.12, 0.26, 0, -0.14, -0.08, 0] }, SHOW);
/** Two fingers between his teeth. */
const WHISTLES = shape({ hips: [1.01, 0, -0.06, 0, 0], back: [-0.16, 0, 0], head: [-0.16, 0, 0], jaw: [0.22], right: [-0.035, 1.60, 0.20, 2.5, 1.0, 1.1], left: [0.10, 1.05, -0.18, 0.4, -1.2, 0.6] });
const POINTS = shape({ hips: [1.02, 0, -0.04, -0.2, 0], back: [-0.08, -0.35, 0], head: [-0.10, 0.4, 0], jaw: [0.9], right: [-0.50, 1.62, -0.42, 2.0, -2.2, 0.2], left: [0.40, 1.16, 0.32, 1.4, 0.2, 0.2] });
/** Astride: `y` of the pose is the saddle. */
const RIDES = shape({ hips: [0.06, 0, -0.05, 0, 0], back: [0.02, 0.05, 0], head: [0.06, 0, 0], jaw: [0.45], right: [-0.40, 0.40, 0.28, 1.5, -0.1, 1.4], left: [0.12, 0.20, 0.38, 1.4, -0.3, 1.4], feet: [0.52, 0.16, -0.72, -0.52, 0.16, -0.72] });
const TUMBLES = shape({ hips: [1.0, 0, -1.3, 0.4, 0.3], back: [0.5, 0, 0.2], head: [0.3, 0, 0], jaw: [1], right: [-0.60, 1.55, 0.30, 2.0, -0.8, 0], left: [0.55, 1.30, 0.40, 1.6, 0.8, 0], feet: [0.20, 0.55, 0.60, -0.20, 0.30, 0.40] });
const FLAT = shape({ hips: [0.13, -0.25, -1.48, 0, 0.05], back: [0.05, 0, 0.05], head: [0.15, 0.3, 0], jaw: [0.7], right: [-0.60, 0.06, -0.55, 1.0, -1.0, 0.4], left: [0.50, 0.06, -0.40, 0.6, 0.8, 0.4], feet: [0.18, 0.58, 0.02, -0.24, 0.46, 0.03] });
/** On his seat, legs out, little birds round his head. */
const STUNNED = shape({ hips: [0.13, -0.10, -0.12, 0, 0], back: [0.30, 0, 0.05], head: [0.30, 0, 0.12], jaw: [0.5], right: [-0.30, 0.07, -0.06, 0.6, -0.3, 0.2], left: [0.14, 0.78, 0.20, 2.5, -0.4, 0.4], feet: [0.20, 0.72, 0.02, -0.18, 0.66, 0.02] });
const HIT = shape({ hips: [0.98, -0.10, -0.12, 0.2, 0], back: [-0.22, 0.25, 0.12], head: [-0.20, 0.35, 0.25], jaw: [0.8] });

// The opening.
/** His back to them, hands folded behind it, his head bowed. */
const WAITS = shape({ hips: [1.02, 0, 0, 0, 0], back: [0.02, 0, 0], head: [0.30, 0, 0], jaw: [0], right: [-0.05, 0.98, -0.20, 0.4, 1.3, 0.8], left: [0.05, 1.00, -0.20, 0.4, -1.3, 0.8], feet: [0.09, 0, 0, -0.09, 0, 0] });
const LOOMS = shape({ hips: [1.03, 0, -0.03, 0, 0], back: [-0.10, 0, 0], head: [0.24, 0, 0.12], jaw: [0.03], right: [-0.27, 0.92, 0.08, 0.3, 0, 0.7], left: [0.27, 0.92, 0.08, 0.3, 0, 0.7], feet: [0.10, 0.02, 0, -0.10, 0, 0] });
/** Deep, one leg back, and his right arm out to the side with the hat in it. */
const BOW = shape({ hips: [0.93, -0.16, 0.72, 0, 0], back: [0.62, 0, 0], head: [0.12, 0, 0], jaw: [0.05], right: [-0.68, 1.02, 0.36, 1.3, -0.9, 1.25], left: [0.07, 0.86, 0.34, 1.2, -1.3, 0.3], feet: [0.12, 0.24, 0, -0.14, -0.26, 0], hat: [1] });
/** The same, still with his hat on. */
const NOD = shape({ right: [-0.60, 0.98, 0.36, 1.3, -0.9, 0.1], hat: [0] }, BOW);
/** He lifts it, and holds it over there. */
const LIFTS = shape({ hips: [1.0, 0, 0.10, 0, 0], back: [0.26, 0, 0], head: [0.42, 0, 0], jaw: [0.03], right: [-0.40, 1.78, 0.34, 2.6, -0.3, 1.3], left: [0.09, 1.20, 0.22, 1.6, -1.0, 0.4], hat: [1] });
const SPEAKS = shape({ hips: [1.02, 0, -0.03, 0, 0], back: [-0.06, 0, 0], head: [0.02, 0, 0.05], jaw: [0.35], right: [-0.52, 1.50, 0.34, 2.1, -0.5, 1.3], left: [0.46, 1.34, 0.36, 1.8, 0.5, 0], hat: [1] });

// The end.
const REELS = shape({ hips: [0.90, -0.06, 0.18, 0.2, 0.08], back: [0.50, 0.15, 0.12], head: [0.10, 0.2, 0.3], jaw: [0.8], right: [-0.16, 1.16, 0.30, 1.5, 0.7, 0.3], left: [0.50, 1.0, 0.12, 0.6, 0.3, 0.4] });
/** Straight again, as well as he can. The hat is against his chest, the show must go on. */
const LAST = shape({ hips: [0.99, 0, 0.04, 0, 0.03], back: [0.10, 0, 0.03], head: [0.16, 0, 0.06], jaw: [0.35], right: [-0.06, 1.17, 0.27, 1.5, 0.9, 1.3], left: [0.27, 0.88, 0.10, 0.3, 0, 0.6], feet: [0.12, 0.05, 0, -0.11, -0.03, 0], hat: [1] });

/** What he is doing now, and how quickly he gets there: the share left after a second is e to the minus that. */
function doing(b: RingPose): [Shape, number] {
  const { t, phase, act } = b, w = phase === 'windup', h = phase === 'hit';
  if (b.dead >= 0) return [along(b.dead, [[0, HIT], [0.35, REELS], [END.limps, REELS], [END.limps + 0.4, FURIOUS], [END.stands - 0.3, FURIOUS], [END.hat - 0.45, shape({ hat: [0] }, { ...LAST, right: TIPS.right })], [END.hat, shape({ hat: [0] }, { ...LAST, right: TIPS.right })], [END.hat + 0.6, LAST]]), 40];
  if (b.scene >= 0 && b.scene < SCENE.ends) return [along(b.scene, [
    [0, WAITS], [SCENE.turns - 0.1, WAITS], [SCENE.turns + 0.7, LOOMS], [SCENE.bows - 0.1, LOOMS], [SCENE.bows + 0.55, NOD], [SCENE.hat - 0.35, NOD], [SCENE.hat - 0.02, shape({ right: TIPS.right }, { ...LIFTS, hat: [0] })], [SCENE.hat + 0.45, LIFTS],
    [SCENE.speaks - 0.25, LIFTS], [SCENE.speaks + 0.2, SPEAKS], [SCENE.lights - 0.35, SPEAKS], [SCENE.lights, shape({ hat: [1] }, SHOW)], [SCENE.whole - 0.45, shape({ hat: [1] }, SHOW)], [SCENE.whole - 0.12, shape({ hat: [0] }, TIPS)], [SCENE.ends, STAND],
  ]), 40];
  const rest = !b.hatted && act === 'move' ? BARED : b.anger >= 3 ? FURIOUS : b.anger >= 1 ? between(STAND, FURIOUS, 0.35) : STAND;
  switch (act) {
    case 'whip': return w ? [along(t, [[0, rest], [0.5, DRAWN], [1, DRAWN]]), 30] : h ? [CRACKED, 44] : [along(t, [[0, CRACKED], [0.35, CRACKED], [1, rest]]), 20];
    case 'hoops': return w ? [along(t, [[0, rest], [0.34, GATHERS], [0.62, LIGHTS], [1, LIGHTS]]), 28] : h ? [SENDS, 30] : [along(t, [[0, SENDS], [0.3, SENDS], [1, rest]]), 18];
    case 'hat': return w ? [along(t, [[0, rest], [0.28, TIPS], [0.36, TIPS], [0.72, COILED], [1, COILED]]), 32] : [along(phase === 'hit' ? 0 : t, [[0, FLUNG], [0.5, FLUNG], [1, BARED]]), 40];
    case 'climb': return w ? [CROUCH, 26] : h ? [along(t, [[0, CROUCH], [0.14, LEAPS], [0.62, LEAPS], [0.95, SLIDES]]), 34] : [SLIDES, 24];
    case 'cannon': return [SLIDES, 30];
    case 'flight': return phase !== 'recover' ? [along(t, [[0, BALL], [0.86, BALL], [1, CRATER]]), 44] : [along(t, [[0, CRATER], [0.42, CRATER], [0.72, DUSTS], [1, rest]]), 24];
    case 'box': return phase === 'recover' ? [along(t, [[0, TADA], [0.6, TADA], [1, rest]]), 26] : [along(t, [[0, rest], [0.25, INVITES], [0.8, INVITES], [1, STAND]]), 20];
    case 'call': return w ? [along(t, [[0, rest], [0.25, WHISTLES], [0.72, WHISTLES], [0.95, POINTS]]), 24] : h ? [b.y > 0.3 ? along(b.y / 3.7, [[0, LEAPS], [0.8, LEAPS], [1, RIDES]]) : along(t, [[0, POINTS], [0.5, POINTS], [0.75, CROUCH], [1, LEAPS]]), 24] : [RIDES, 20];
    case 'ride': return [RIDES, 16];
    case 'thrown': return h ? [along(t, [[0, RIDES], [0.2, TUMBLES], [0.85, TUMBLES], [1, FLAT]]), 34] : [along(t, [[0, FLAT], [0.35, FLAT], [0.7, CRATER], [1, FURIOUS]]), 22];
    case 'stunned': return w ? [along(t, [[0, HIT], [1, FLAT]]), 26] : h ? [along(t, [[0, FLAT], [0.12, STUNNED], [1, STUNNED]]), 14] : [along(t, [[0, STUNNED], [0.55, CRATER], [1, rest]]), 18];
    case 'sooty': return w ? [along(t, [[0, TUMBLES], [0.85, TUMBLES], [1, FLAT]]), 34] : h ? [along(t, [[0, FLAT], [0.2, FLAT], [0.34, STUNNED], [1, STUNNED]]), 14] : [along(t, [[0, STUNNED], [0.55, CRATER], [1, rest]]), 18];
    default: return [b.speed > (RINGMASTER.walk + RINGMASTER.run) / 2 && b.anger < 3 ? (b.hatted ? RUN : shape({ head: [0.20, 0, 0] }, RUN)) : rest, 10];
  }
}

/** What the film at the end of the level asks of him. All 0 to 1, but `look`, which is an angle. */
export interface RingFilm { bow: number; /** 0 on his head, 1 off and in his right hand. */ hat: number; look?: number; /** The mouth of the small face, and its eyes, which go to `gaze`. */ speak?: number; whisper?: number; /** A place in the world, for its eyes. */ gaze?: THREE.Vector3; /** His own mouth. */ jaw?: number }

const SIDES = [['L', 1], ['R', -1]] as const;
type Body = Parameters<typeof legTo>[0];

class RealRingmaster implements RingLook {
  readonly root = new THREE.Group();
  private readonly skin: RingSkin = { ice: { value: 0 }, shock: { value: 0 }, burn: { value: 0 }, blood: { value: 0 }, scorch: { value: 0 } };
  private readonly man = new RingMan(this.skin);
  private readonly topper = RingMan.hat(this.skin);
  private readonly seat = ownRingmaster() ? SEATS.own : SEATS.old;
  private readonly crowned = crownWay();
  /** The whip while he does not use it, and its handle while he does. */
  private readonly coil = new THREE.Group();
  private readonly stock: THREE.Mesh;
  private now: Shape = between(STAND, STAND, 0);
  private readonly rng = makeRng(911);
  private readonly grip = new Grip();
  private readonly jolt = new Jolt();
  private readonly flaps = [0, 0, 0, 0, 0, 0];
  private hurt = 0;
  private wasScene = -1;
  private wasDead = -1;
  private wasHeading = 0;
  private readonly was = V();
  private shuffle = 0;
  private turning = 0;
  private mutter = 0;
  private shout = 0;

  constructor() {
    this.man.root.scale.setScalar(SIZE); this.topper.scale.setScalar(SIZE); this.topper.matrixAutoUpdate = false;
    const leather = new THREE.MeshStandardMaterial({ color: 0x140b07, roughness: 0.5 });
    for (let i = 0; i < 4; i++) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.105 + (i % 2) * 0.012, 0.0085, 6, 28), leather); r.scale.y = 1.3; r.position.set(0, -0.02 * i, 0.012 * (i - 1.5)); r.rotation.y = 0.12 * (i - 1.5); r.castShadow = true; this.coil.add(r); }
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.013, 0.24, 8), leather); grip.position.y = 0.10; grip.castShadow = true; this.coil.add(grip);
    this.coil.position.set(-0.185, 0.02, 0.02); this.coil.rotation.set(0.1, Math.PI / 2, 0); this.man.bones.hips.add(this.coil);
    this.stock = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.013, 0.42, 8).rotateX(Math.PI / 2).translate(0, 0, 0.13), leather); this.stock.castShadow = true; this.stock.visible = false;
    this.root.add(this.man.root, this.topper, this.stock);
  }

  hat(): THREE.Object3D { const o = RingMan.hat(this.skin), g = new THREE.Group(); o.scale.setScalar(SIZE); g.add(o); return g; }

  pose(dt: number, b: RingPose, time: number): void {
    const { man, skin, now, jolt } = this, dead = b.dead >= 0, d = b.dead, ease = (rate: number) => 1 - Math.exp(-rate * dt), scene = b.scene >= 0 && !dead;
    skin.ice.value += (Number(b.frozen && !dead) - skin.ice.value) * ease(b.frozen ? 9 : 4); skin.burn.value += (Number(b.burning && !dead) - skin.burn.value) * ease(4);
    if (b.frozen && !dead) return;
    const seized = this.grip.update(dt, b.electric && !dead); skin.shock.value = seized * (0.5 + 0.5 * shake(time * 18, 3));
    const lost = 1 - Math.max(0, b.health);
    skin.blood.value += ((scene ? 0.18 : 0.22 + lost * 0.36) - skin.blood.value) * ease(2); skin.scorch.value += ((scene ? 0 : clamp(b.anger * 0.22 + lost * 0.35 + (b.act === 'sooty' ? 0.4 : 0), 0, 1)) - skin.scorch.value) * ease(3);
    if (b.hurt > this.hurt + 0.3) jolt.hit((this.rng() - 0.6) * b.hurt * 1.5, (this.rng() - 0.5) * b.hurt * 2.4, (this.rng() - 0.5) * b.hurt * 1.6);
    this.hurt = b.hurt; jolt.update(dt);

    const [to, rate] = doing(b), leaps = b.scene === 0 || (scene && Math.abs(b.scene - this.wasScene) > 0.4) || (dead && this.wasDead >= 0 && d - this.wasDead > 0.4), k = leaps ? 1 : ease(rate);
    for (const part of PARTS) to[part].forEach((v, i) => { now[part][i] += (v - now[part][i]) * k; });

    const spin = Math.abs(((b.heading - this.wasHeading + Math.PI * 3) % (Math.PI * 2)) - Math.PI); this.wasHeading = b.heading;
    man.root.position.set(b.x, b.y, b.z); man.root.quaternion.setFromAxisAngle(v1.set(0, 1, 0), b.heading);
    if ((b.act === 'thrown' && b.phase === 'hit') || (b.act === 'sooty' && b.phase === 'windup')) man.root.quaternion.multiply(turned(q1, -Math.PI * 2 * smooth(b.t) * 1, 0, 0)), man.root.position.add(v1.set(0, 0.95 * SIZE, 0)).sub(v2.set(0, 0.95 * SIZE, 0).applyQuaternion(man.root.quaternion));
    // The small one whispers while he winds up, and he shouts it as it lands.
    const winds = !dead && !scene && b.phase === 'windup' && b.act !== 'move' && b.act !== 'stunned' && b.act !== 'sooty', lands = !dead && !scene && b.phase !== 'windup' && b.t < 0.7 && b.act !== 'move' && b.act !== 'stunned' && b.act !== 'sooty' && b.act !== 'ride';
    const mutters = scene ? over(b.scene, SCENE.whispers, SCENE.whispers + 0.1) * (1 - over(b.scene, SCENE.speaks - 0.2, SCENE.speaks)) : winds ? 1 : dead ? 0.15 : b.act === 'ride' ? 0.5 : b.act === 'stunned' || b.act === 'sooty' ? 0.7 : 0.25, shouts = scene ? over(b.scene, SCENE.speaks, SCENE.speaks + 0.1) * (1 - over(b.scene, SCENE.whole - 0.6, SCENE.whole - 0.4)) : lands ? 1 : 0;
    this.mutter += (mutters - this.mutter) * ease(14); this.shout += (shouts - this.shout) * ease(18);
    this.lay(b, dt, time, seized, spin / Math.max(dt, 0.001));
    const small = this.mutter * Math.max(0, 0.35 + 0.65 * shake(time * 8.3, 71));
    this.face(small, dead ? 0.3 : 0.55 + this.mutter * 0.45, null, time);
    this.flap(dt, b.speed, b.y, time);
    man.root.updateMatrixWorld(true);
    this.wear(now.hat[0], b.hatted || dead || scene, time);
    this.coil.visible = !b.lash; this.stock.visible = !!b.lash;
    if (b.lash) { this.stock.position.copy(this.hand('R')); this.stock.lookAt(v1.set(b.lash.x, b.lash.y, b.lash.z).lerp(v2.copy(this.stock.position).add(v3.set(0, 1, 0)), b.act === 'whip' && b.phase === 'windup' ? 0.5 : 0.12).applyMatrix4(this.root.matrixWorld)); }
    this.wasScene = scene ? b.scene : -1; this.wasDead = d;
  }

  /** For the film: he stands at the origin of `root`, which the film moves and turns, and faces +z. */
  film(f: RingFilm, dt: number, time: number): void {
    const { man, skin } = this; skin.scorch.value = 0.85; skin.blood.value = 0.55; skin.ice.value = skin.shock.value = skin.burn.value = 0;
    const off = clamp(f.hat, 0, 1), bow = clamp(f.bow, 0, 1), up = shape({ hat: [over(off, 0.35, 0.45)], right: off < 0.4 ? LAST.right.map((v, i) => lerp(LOOMS.right[i], TIPS.right[i], over(off, 0, 0.35)) + v * 0) : TIPS.right.map((v, i) => lerp(v, LAST.right[i], over(off, 0.4, 1))) }, LAST);
    this.now = between(up, { ...BOW, hat: up.hat }, bow); this.now.head = [...this.now.head]; this.now.head[1] += f.look ?? 0; this.now.jaw = [Math.max(this.now.jaw[0] * (1 - bow), f.jaw ?? 0)];
    man.root.position.set(0, 0, 0); man.root.quaternion.identity(); this.jolt.update(dt); this.shout = 0; this.mutter = 0;
    this.lay({ x: 0, y: 0, z: 0, heading: 0, speed: 0, gait: 0, act: 'move', phase: 'windup', t: 0, scene: -1, dead: 99, anger: 3, hatted: true, lash: null, aim: { x: 0, z: 1 }, frozen: false, electric: false, burning: false, hurt: 0, health: 0 }, dt, time, 0, 0);
    this.face(clamp(f.speak ?? 0, 0, 1), f.whisper ?? 0, f.gaze ?? null, time); this.flap(dt, 0, 0, time); man.root.updateMatrixWorld(true); this.wear(this.now.hat[0], true, time); this.coil.visible = true; this.stock.visible = false;
  }

  /** Lays his body along the shape he is in, and adds steps, breath and everything that shakes him. */
  private lay(b: RingPose, dt: number, time: number, seized: number, spin: number): void {
    const { man, now: n, jolt } = this, { bones, person: p } = man, dead = b.dead >= 0, scene = b.scene >= 0 && !dead, rides = b.act === 'ride' || (b.act === 'call' && b.phase === 'recover');
    const still = scene || rides || b.y > 0.3 || ['stunned', 'sooty', 'thrown', 'flight', 'climb', 'cannon'].includes(b.act), lame = b.anger >= 3 ? 1 : 0;
    const fast = clamp((b.speed - RINGMASTER.walk) / (RINGMASTER.run - RINGMASTER.walk), 0, 1) * (1 - lame), walks = still ? 0 : clamp(b.speed / (RINGMASTER.walk * 0.6), 0, 1);
    this.turning = still ? 0 : this.turning + (clamp(spin / 1.6, 0, 1) * (1 - walks) - this.turning) * (1 - Math.exp(-9 * dt)); this.shuffle += dt * 1.8 * this.turning;
    const gait = walks > 0.02 ? b.gait : this.shuffle, wave = gait * Math.PI * 2, ground = lerp(0.60, 0.38, fast), stride = (lerp(RINGMASTER.stride[0], RINGMASTER.stride[1], fast) / SIZE) * ground * 0.5 * walks;
    const j = (i: number, rate = 19) => shake(time * rate, i) * seized * 0.8 * (0.4 + 0.6 * Math.abs(shake(time * 4.1, i + 60)));
    // Beaten, he heaves for air with all of his chest.
    const heave = dead ? 3.6 : lame ? 2.4 : 1, breath = Math.sin(time * (dead ? 3.1 : lame ? 3.4 : 1.9)) * heave, rock = Math.sin(wave) * walks;
    // On his bad leg he drops, and swings the other one through in a hurry.
    const dip = lame * walks * Math.max(0, Math.cos(wave - 0.5)), ride = rides ? Math.sin(time * 5) * 0.012 : 0;
    const [hy, hz, pitch, yaw, roll] = n.hips, bob = walks * (fast > 0.5 ? -0.045 : 0.018) * Math.cos(wave * 2) + dip * 0.085, hx = rock * -0.025 + dip * 0.05;
    bones.hips.position.set(hx + j(1) * 0.03, hy - bob - walks * 0.012 + breath * 0.002 + ride, hz + j(2) * 0.03);
    const hips = turned(Q(), pitch + j(3) * 0.1 + fast * walks * 0.05, yaw * (1 - walks * 0.6) + Math.cos(wave) * 0.18 * walks, roll + rock * 0.05 + dip * 0.13); man.turn('hips', hips);
    const [bx, by, bz] = n.back, [nx, ny, nz] = n.head, { x: gx, y: gy, z: gz } = jolt.now, roar = this.shout * 0.04;
    spine(p, bx + breath * 0.014 + j(5) * 0.2 + gx * 0.5 + dip * 0.16, by - Math.cos(wave) * 0.22 * walks + j(6) * 0.3 + gy * 0.5, bz + rock * 0.05 + j(7) * 0.2 + gz * 0.5 - dip * 0.10);
    // He listens to what is whispered on his head: it tilts, and his eyes roll up.
    const hears = this.mutter * (scene ? 0.8 : 0.4), daze = b.act === 'stunned' || b.act === 'sooty' ? 1 : 0;
    head(p, nx + j(8) * 0.4 - gx * 0.4 + shake(time * 13, 8) * roar - breath * 0.010 + daze * 0.12 * Math.sin(time * 3.1), ny + 0.05 * shake(time * 0.7, 51) + j(9) * 0.5 + hears * 0.06 * shake(time * 5, 52) + daze * 0.25 * Math.sin(time * 2.3), nz + hears * 0.14 + 0.03 * shake(time * 0.9, 56) + j(10) * 0.3 + gz * 0.3 + daze * 0.18 * Math.cos(time * 2.3));
    const says = this.shout * Math.max(0, 0.45 + 0.55 * shake(time * 6.1, 54)), open = clamp(Math.max(n.jaw[0] * (1 - hears * 0.6), says) + Math.max(0, breath) * 0.02 + j(11) * 0.3, 0, 1.1);
    man.turn('jaw', turned(q2, open * 0.50, 0, 0));

    const [lx, lz, lu, rx, rz, ru] = n.feet, knees = n.knees[0];
    for (const [side, m] of SIDES) {
      const [step, high] = pace(gait + (m > 0 ? 0 : 0.5), ground + (lame && m > 0 ? -0.12 : 0)), [x, z, up] = m > 0 ? [lx, lz, lu] : [rx, rz, ru], rest = man.at[`foot${side}`], bad = lame && m > 0 ? 1 : 0;
      const share = 1 - walks * 0.85, lift = high * (walks * lerp(0.09, 0.26, fast) * (1 - bad * 0.75) + this.turning * 0.06), tail = hy < 0.3 && z > 0.4 ? -1.25 : 0;
      legTo(man as unknown as Body, side, hips, V(x * lerp(1, 0.75, walks) + bad * 0.03, rest.y + up + lift, z * share + step * stride * (1 - bad * 0.35)), rides ? m * 0.95 : m * lerp(0.28, 0.12, knees), (1 - knees) * (lift * 2.4 + tail + (up > 0.2 ? 0.7 : 0)) + knees * 1.5 + bad * walks * 0.25, m * (rides ? 0.4 : 0.16 + bad * 0.5), knees);
    }
    chestOf(p);
    const swings = walks * (b.act === 'move' ? 1 : 0), lashes = rides && b.lash ? 1 : 0;
    for (const [side, m] of SIDES) {
      const [x, y, z, up, turn, curl] = m > 0 ? n.left : n.right, i = m > 0 ? 11 : 14, swing = Math.sin(wave) * -m, free = y < 1.15 ? 1 : 0.2;
      const at = V(x + hx * 0.7 + j(i) * 0.12, y - bob * 0.6 + breath * 0.004 + j(i + 1) * 0.12 + Math.abs(swing) * swings * 0.05 * free + (lashes && m < 0 ? 0.55 : 0), z + swing * swings * lerp(0.18, 0.34, fast) * free + j(i + 2) * 0.12);
      if (this.shout > 0.1 && m > 0 && b.act !== 'whip') at.y += 0.03 * shake(time * 5, 21) * this.shout;
      armTo(p, side, at, V(m * 0.85, y > 1.45 ? -0.35 : -0.7, -0.45), turned(Q(), -up + j(i + 3) * 0.6, turn), clamp(curl + j(i + 4) * 0.8, 0, 1.6)); man.turn(`claw${side}`, turned(q2, 0, 0, -m * curl * 0.9));
    }
  }

  /** The small face: how far its mouth is open, how awake it is, and what it looks at. */
  private face(open: number, awake: number, gaze: THREE.Vector3 | null, time: number): void {
    const { man } = this; man.turn('jaw2', turned(q2, open * 0.42, 0, 0));
    const at = Math.floor(time * 1.3), quick = over(time * 1.3 - at, 0, 0.12), wild = (n: number, k: number) => shake((at + k) * 3.7, n) * 0.38;
    man.root.updateMatrixWorld(true);
    for (const [side] of SIDES) {
      const bone = man.bones[`peep${side}`], way = v1.copy(this.crowned);
      if (gaze) { way.copy(gaze).sub(bone.getWorldPosition(v2)).applyQuaternion(man.way('head', q2).invert()).normalize(); const a = way.angleTo(this.crowned); if (a > 0.7) way.lerp(this.crowned, 1 - 0.7 / a).normalize(); way.lerp(v2.copy(this.crowned).add(v3.set(0.12, 0, -0.35)).normalize(), 1 - clamp(awake, 0, 1)).normalize(); }
      else way.add(v2.set(lerp(wild(61, 0), wild(61, 1), quick), 0, lerp(wild(62, 0), wild(62, 1), quick) + (1 - awake) * -0.3)).normalize();
      man.turn(`peep${side}`, q1.setFromUnitVectors(this.crowned, way));
    }
  }

  /** The tails of his coat trail behind and swing out as he turns. */
  private flap(dt: number, speed: number, y: number, time: number): void {
    const { man, flaps: f } = this, h = Math.min(dt, 0.04), [, , pitch] = this.now.hips, rise = dt > 0 ? (y - this.was.y) / Math.max(dt, 0.004) : 0; this.was.y = y;
    const want = clamp(speed * 0.10 - rise * 0.06, -0.2, 1.5), sit = this.now.hips[0] < 0.3 ? 1.2 : 0;
    for (const [i, [side, m]] of SIDES.entries()) {
      // Whatever his hips do, cloth hangs down.
      const to = pitch < -0.8 ? 0 : clamp(want + sit - pitch + 0.05 * Math.sin(time * 1.7 + i), -1, 1.6); f[i * 3] += f[i * 3 + 1] * h; f[i * 3 + 1] += ((to - f[i * 3]) * 60 - f[i * 3 + 1] * 8) * h; f[i * 3 + 2] += (f[i * 3] - f[i * 3 + 2]) * (1 - Math.exp(-7 * h));
      man.turn(`tail${side}`, turned(q1, f[i * 3], 0, m * 0.03)); man.turn(`skirt${side}`, turned(q1, clamp((f[i * 3 + 2] - f[i * 3]) * 1.2 + want * 0.25, -0.8, 0.8), 0, 0));
    }
  }

  /** Puts the hat on his head or in his hand. */
  private wear(k: number, there: boolean, time: number): void {
    const { man, topper } = this; topper.visible = there; if (!there) return;
    const inv = m1.copy(this.root.matrixWorld).invert().clone(), hq = man.way('head', Q()), hp = v1.copy(this.seat).sub(man.at.head).multiplyScalar(SIZE).applyQuaternion(hq).add(man.bones.head.getWorldPosition(v2)).clone(); hq.multiply(TILT);
    if (k > 0.001) { // By the edge of the brim, its crown away from his arm.
      const g = man.way('handR', Q()), gp = man.bones.gripR.getWorldPosition(V()), q = g.clone().multiply(turned(q1, 0.15 + 0.03 * Math.sin(time * 1.1), 0, 1.25)), p = V(0.0, 0.0, 0).copy(gp).add(v3.set(-0.155, 0.02, 0.03).multiplyScalar(SIZE).applyQuaternion(q)); hp.lerp(p, k); hq.slerp(q, k);
    }
    topper.matrix.compose(hp, hq, v3.copy(ONE).multiplyScalar(SIZE)).premultiply(inv); topper.matrixWorldNeedsUpdate = true;
  }

  private spot(bone: 'head' | 'chest', x: number, y: number, z: number, out = V()): THREE.Vector3 {
    const { man } = this, rest = man.at[bone]; out.set(x - rest.x, y - rest.y, z - rest.z).multiplyScalar(SIZE).applyQuaternion(man.way(bone, Q())).add(man.bones[bone].getWorldPosition(V())); return this.root.worldToLocal(out);
  }
  crown(): THREE.Vector3 { return this.spot('head', 0, 1.84, 0.05); }
  foot(side: 'L' | 'R'): THREE.Vector3 { return this.root.worldToLocal(this.man.bones[`foot${side}`].getWorldPosition(V())); }
  hand(side: 'L' | 'R'): THREE.Vector3 { return this.root.worldToLocal(this.man.bones[`grip${side}`].getWorldPosition(V())); }
  dispose(): void { this.man.dispose(); (this.topper.material as THREE.Material).dispose(); }
}

export type RingmasterLook = RingLook & { film(f: RingFilm, dt: number, time: number): void };
/** Whether his model is here. Without it `new RingmasterBody()` is not possible. */
export { ringmasterReady };
export const RingmasterBody = RealRingmaster as new () => RingmasterLook;
