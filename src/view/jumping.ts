import * as THREE from 'three';
import type { Person } from '../assets/people';
import { clamp, lerp } from '../sim/math';
import { armAt, head, Legs, spine } from './motion';

const smooth = (t: number) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };
const over = (t: number, a: number, b: number) => smooth((t - a) / (b - a));
const legs = new Legs(), q1 = new THREE.Quaternion(), e1 = new THREE.Euler();
const turn = (p: Person, j: Parameters<Person['turn']>[0], x: number, y = 0, z = 0) => p.turn(j, q1.setFromEuler(e1.set(x, y, z)));
/** Shares of the jump: the last step on the ground, the push off the rim, and how deep he is when it ends, metres. */
const RIM = 0.30, OFF = 0.40, DEEP = 4.6;

/**
 * Someone who runs up to a hole and jumps in, with `t` from 0 to 1: two steps, off the rim, and down out of sight, feet first.
 * Call after the usual pose: this takes its place, and moves the root from `edge` to `middle`.
 */
export function jumpInto(root: THREE.Object3D, p: Person, t: number, edge: { x: number; z: number }, middle: { x: number; z: number }): void {
  const k = clamp(t, 0, 1), dx = middle.x - edge.x, dz = middle.z - edge.z, far = Math.hypot(dx, dz) || 1, floor = root.position.y;
  // Half a metre of ground first. The rest of the way is through the air, faster and faster down.
  const run = Math.min(0.5, far * 0.3), air = clamp((k - OFF) / (1 - OFF), 0, 1), gone = k < OFF ? run * over(k, 0, OFF) : lerp(run, far, 1 - (1 - air) ** 1.6);
  const crouch = over(k, 0.14, RIM) * (1 - over(k, RIM, OFF + 0.03)), fly = over(k, OFF - 0.05, OFF + 0.12), falls = over(k, 0.56, 0.8);
  // Up by a hand's breadth, then as far as anything falls in that time.
  const up = air <= 0 ? 0 : 1.35 * air - (DEEP + 1.35) * air * air;
  root.position.set(edge.x + (dx / far) * gone, floor + up, edge.z + (dz / far) * gone);
  root.rotation.set(0, Math.atan2(dx, dz), 0);
  const steps = 1 - over(k, RIM - 0.08, RIM);
  legs.pose(p, { way: 0, face: 0, step: 0.05 + (k / RIM) * 0.95, going: steps, stride: 1.5, ground: 0.45, lift: 0.18, crouch: crouch * 0.22, lean: 0.35 + crouch * 0.5, wide: 1, lame: 0, lameSide: 'L', sway: 0.4, bow: 0 });
  if (fly > 0) {
    // One knee up as he leaves, both legs under him as he goes down.
    for (const [S, first] of [['L', 1], ['R', 0]] as const) {
      const thigh = p.bones[`thigh${S}`].quaternion.clone(), calf = p.bones[`calf${S}`].quaternion.clone(), foot = p.bones[`foot${S}`].quaternion.clone(), m = S === 'L' ? 1 : -1;
      turn(p, `thigh${S}`, lerp(first ? -1.25 : 0.45, first ? -0.75 : -0.45, falls), 0, m * 0.10); turn(p, `calf${S}`, lerp(first ? 1.35 : 0.5, first ? 1.0 : 0.8, falls)); turn(p, `foot${S}`, 0.35);
      p.bones[`thigh${S}`].quaternion.slerp(thigh, 1 - fly); p.bones[`calf${S}`].quaternion.slerp(calf, 1 - fly); p.bones[`foot${S}`].quaternion.slerp(foot, 1 - fly);
    }
  }
  const swing = Math.sin(k * 26) * 0.5 * steps, flail = Math.sin(k * 24) * 0.12 * fly;
  spine(p, 0.22 + crouch * 0.4 - fly * 0.14, 0, 0);
  head(p, 0.18 + crouch * 0.1 + fly * 0.18, 0, 0);
  // Arms back as he crouches, up and out as he drops.
  for (const [S, m] of [['L', 1], ['R', -1]] as const) armAt(p, S, lerp(lerp(0.35 + swing * m, -0.75, crouch), lerp(1.5, 2.35, falls) + flail * m, fly), lerp(0.18, 0.55, fly), lerp(0.9, 0.55, fly), 0, 1.0);
  root.updateMatrixWorld(true);
}
