import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Pose } from '../src/assets/moves';
import type { Joint, Person } from '../src/assets/people';
import { gaitOf, stalk, STRIDE } from '../src/view/stalk';

const V = (x: number, y: number, z = 0) => new THREE.Vector3(x, y, z);
const at = { hips: V(0, 1, 0), thighL: V(0.12, 0.95), calfL: V(0.16, 0.5), footL: V(0.2, 0.09), thighR: V(-0.12, 0.95), calfR: V(-0.16, 0.5), footR: V(-0.2, 0.09) };
const body = { at } as unknown as Person, leg = at.thighL.distanceTo(at.calfL) + at.calfL.distanceTo(at.footL), gait = gaitOf(0.5, 0.5, 0.5, 0.5);

/** Where an ankle is, from the turns of the joints above it. */
function ankle(step: number, S: 'L' | 'R'): THREE.Vector3 {
  const pose = new Pose(), q = new THREE.Quaternion(), turn = (j: Joint) => pose.read(j, q).clone();
  stalk(pose, body, step, gait);
  const hips = turn('hips'), thigh = hips.clone().multiply(turn(`thigh${S}`)), calf = thigh.clone().multiply(turn(`calf${S}`));
  return at[`thigh${S}`].clone().sub(at.hips).applyQuaternion(hips).add(at.hips).add(V(pose.v[0], pose.v[1], pose.v[2]).multiplyScalar(leg))
    .add(V(0, -at[`thigh${S}`].distanceTo(at[`calf${S}`])).applyQuaternion(thigh)).add(V(0, -at[`calf${S}`].distanceTo(at[`foot${S}`])).applyQuaternion(calf));
}

describe('the walk of a brute', () => {
  it('keeps a standing foot where it was put down', () => {
    for (const [S, from] of [['L', 0], ['R', 0.5]] as const) for (let t = 0.07; t < 0.34; t += 0.03) {
      const a = ankle(from + t, S), b = ankle(from + t + 0.02, S);
      expect(a.z - b.z).toBeCloseTo(0.02 * STRIDE * leg, 2);
      expect(a.y).toBeCloseTo(at.footL.y, 2);
    }
  });
  it('lifts each foot well clear of the ground and never puts one through it', () => {
    for (const S of ['L', 'R'] as const) {
      const heights = Array.from({ length: 50 }, (_, i) => ankle(i / 50, S).y - at.footL.y);
      expect(Math.max(...heights)).toBeGreaterThan(0.17 * leg);
      expect(Math.min(...heights)).toBeGreaterThan(-0.02);
    }
  });
  it('comes round without a jerk', () => {
    for (const S of ['L', 'R'] as const) expect(ankle(0.9999, S).distanceTo(ankle(1.0001, S))).toBeLessThan(0.01);
  });
});
