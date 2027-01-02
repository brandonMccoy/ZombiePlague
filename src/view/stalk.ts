import * as THREE from 'three';
import { legOf, type Pose } from '../assets/moves';
import type { Joint, Person } from '../assets/people';
import { clamp, lerp } from '../sim/math';
import { limb } from './motion';

/**
 * How a brute walks: long slow strides, each foot lifted high and dropped, the whole weight coming down after it and
 * rolling up through the shoulders, while the eyes never leave the prey. Nobody who was recorded is heavy enough for this.
 */

/** What sets one brute's walk apart from the next. */
export interface Gait { /** How deep the back bends, radians. */ hunch: number; /** How far the arms swing, 1 is usual. */ swing: number; /** How far the elbows stand out, radians. */ out: number; /** 0 lets the arms hang, 1 carries them ready in front. */ ready: number }
/** A brute's walk from four throws of the dice, each 0 to 1. */
export const gaitOf = (a: number, b: number, c: number, d: number): Gait => ({ hunch: lerp(0.24, 0.4, a), swing: lerp(0.8, 1.15, b), out: lerp(0.3, 0.44, c), ready: d * d });

/** Leg lengths that one pair of steps covers. */
export const STRIDE = 1.95;
/** A foot has come down here, in the street. `heavy` is 1 for a brute. */
export interface Footfall { x: number; z: number; heavy: number }
/** Share of a pair of steps that each foot stands. */
const STANDS = 0.61;
/** How far ahead of the hips a foot comes down, as a share of the way it goes while it stands. */
const AHEAD = 0.43;
/** Where a foot lands, in leg lengths ahead of the middle of the body and to its side. */
export const LANDS = { ahead: AHEAD * STRIDE * STANDS, aside: 0.16 };
/** In leg lengths: how high a foot is lifted, how deep the knees stay bent, how far the body drops as a foot lands, and how far it leans over that foot. */
const LIFT = 0.21, CROUCH = 0.085, DROP = 0.06, OVER = 0.075;

const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion(), TAU = Math.PI * 2;
const euler = new THREE.Euler(), hipsTurn = Q(), backTurn = Q(), q1 = Q(), q2 = Q(), q3 = Q(), q4 = Q(), from = V(), foot = V(), knee = V(), pole = V(), hips = V();
const bend = (out: THREE.Quaternion, x: number, y = 0, z = 0) => out.setFromEuler(euler.set(x, y, z, 'YXZ'));
const smooth = (t: number) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };
const round = (t: number) => t - Math.floor(t);

/** The weight coming down: quickly to 1 once a foot has landed, slowly back up over the leg that carries it. `t` is 0 to 1 through a single step. */
const sinks = (t: number): number => { const u = round(t); return u < 0.2 ? smooth(u / 0.2) : 1 - smooth((u - 0.2) / 0.72); };

/** Puts the moment `step` of the walk into `out`. The left foot lands at each whole `step`, the right one halfway. */
export function stalk(out: Pose, p: Person, step: number, g: Gait): void {
  const { at } = p, leg = legOf(p), s = round(step), wave = s * TAU;
  // Over the foot that stands, and held back a little as it lands.
  const over = Math.sin(wave - 0.45), low = sinks(s * 2), late = sinks(s * 2 - 0.16);
  hips.set(over * OVER, -CROUCH - low * DROP, 0.028 * Math.cos(wave * 2 - 0.5)).multiplyScalar(leg);
  out.v[0] = hips.x / leg; out.v[1] = hips.y / leg; out.v[2] = hips.z / leg;
  bend(hipsTurn, 0.1 + low * 0.03, -0.24 * Math.cos(wave), over * 0.075);
  out.set('hips', hipsTurn);
  hips.add(at.hips);
  for (const S of ['L', 'R'] as const) stride(out, p, S, round(s + (S === 'L' ? 0 : 0.5)), leg);

  // The shoulders swing against the hips and sink on the side that stands, a moment after the foot has landed.
  const turned = Math.cos(wave - 0.35), dip = Math.sin(wave - 0.75);
  bend(backTurn, g.hunch + late * 0.075, 0.3 * turned * g.swing, -dip * 0.15);
  q1.copy(hipsTurn).invert().multiply(backTurn);
  out.set('spine', q2.identity().slerp(q1, 0.45));
  out.set('chest', q3.copy(q2).invert().multiply(q1));
  // The head stays where it is, low between the shoulders.
  bend(q4, 0.16 + late * 0.05, 0, 0).premultiply(q1.copy(backTurn).invert());
  out.set('neck', q2.identity().slerp(q4, 0.5));
  out.set('head', q3.copy(q2).invert().multiply(q4));

  for (const S of ['L', 'R'] as const) {
    const side = S === 'L' ? 1 : -1, ahead = -side * Math.cos(wave - 0.55) * g.swing, lag = -side * Math.cos(wave - 1.05) * g.swing;
    // The shoulders ride up as the weight comes down.
    out.set(`clav${S}`, bend(q1, 0, side * -0.12, side * (0.06 + late * 0.06)));
    // The back leans, so that arms which hang have to come forward to hang straight.
    const hang = g.hunch * 0.85, up = lerp(0.1, 0.5, g.ready);
    out.set(`arm${S}`, bend(q1, -hang * 0.25 - up - ahead * lerp(0.42, 0.24, g.ready), side * -0.3, side * (g.out + late * 0.05)));
    out.set(`fore${S}`, bend(q1, -lerp(0.42, 0.85, g.ready) - Math.max(0, lag) * 0.3 - late * 0.06, 0, 0));
    out.set(`hand${S}`, bend(q1, 0.12 + lag * 0.14, 0, side * -0.1));
  }
}

/** One leg, bent to reach the spot where its foot is, a little outside its hip however wide the model was made to stand. `t` is 0 as that foot lands. */
function stride(out: Pose, p: Person, S: 'L' | 'R', t: number, leg: number): void {
  const { at } = p, side = S === 'L' ? 1 : -1, ankle = at[`foot${S}` as Joint], thigh = at[`thigh${S}` as Joint], calf = at[`calf${S}` as Joint], way = STRIDE * STANDS * leg;
  let along: number, height = 0, pitch: number, aside = 0;
  if (t < STANDS) {
    const k = t / STANDS;
    along = AHEAD - k;
    // The heel strikes and the sole slaps down after it. At the end it rolls off over the toes.
    pitch = k < 0.11 ? lerp(-0.24, 0, k / 0.11) : 0.85 * clamp((k - 0.58) / 0.42, 0, 1) ** 1.6;
  } else {
    const k = (t - STANDS) / (1 - STANDS);
    // Dragged up by the knee, held, and dropped.
    along = AHEAD - 1 + smooth(k ** 0.92);
    height = k < 0.52 ? smooth(k / 0.52) : 1 - ((k - 0.52) / 0.48) ** 2.1;
    pitch = k < 0.45 ? lerp(0.85, 0.12, smooth(k / 0.45)) : lerp(0.12, -0.24, smooth((k - 0.45) / 0.55));
    aside = Math.sin(k * Math.PI) * 0.05;
  }
  const raise = pitch > 0 ? Math.sin(pitch) * 0.15 : Math.sin(-pitch) * 0.05, yaw = side * 0.17;
  foot.set(thigh.x * 1.15 + side * (0.045 + aside) * leg, ankle.y + height * LIFT * leg + raise, ankle.z + along * way);
  from.copy(thigh).sub(at.hips).applyQuaternion(hipsTurn).add(hips);
  foot.sub(from);
  const upper = thigh.distanceTo(calf), lower = calf.distanceTo(ankle), d = clamp(foot.length(), 0.2, leg * 0.995);
  foot.normalize();
  pole.set(Math.sin(yaw), 0.15, Math.cos(yaw)); pole.addScaledVector(foot, -pole.dot(foot)).normalize();
  const x = (upper * upper - lower * lower + d * d) / (2 * d);
  knee.copy(foot).multiplyScalar(x).addScaledVector(pole, Math.sqrt(Math.max(0, upper * upper - x * x)));
  limb(q1, knee, pole);
  limb(q2, foot.multiplyScalar(d).sub(knee), pole);
  out.set(`thigh${S}`, q3.copy(hipsTurn).invert().multiply(q1));
  out.set(`calf${S}`, q3.copy(q1).invert().multiply(q2));
  out.set(`foot${S}`, q3.copy(q2).invert().multiply(bend(q4, pitch, yaw * 0.9)));
}
