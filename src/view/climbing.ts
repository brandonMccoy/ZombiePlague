import * as THREE from 'three';
import type { Person } from '../assets/people';
import { clamp, lerp } from '../sim/math';
import { armTo, chestOf, head, spine } from './motion';

const smooth = (t: number) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };
const over = (t: number, a: number, b: number) => smooth((t - a) / (b - a));
const q1 = new THREE.Quaternion(), e1 = new THREE.Euler(), v1 = new THREE.Vector3(), way = new THREE.Vector3(), hand = new THREE.Quaternion();
const turn = (p: Person, j: Parameters<Person['turn']>[0], x: number, y = 0, z = 0) => p.turn(j, q1.setFromEuler(e1.set(x, y, z)));

/**
 * Someone coming up the outside of a wall and over it, with `climb` from 0 to 1. The root stands where they will land, `depth` metres inside the
 * middle of the wall, and faces away from it. Call after the usual pose: this takes its place.
 */
export function climbOver(root: THREE.Object3D, p: Person, climb: number, wallHeight: number, depth: number): void {
  const c = clamp(climb, 0, 1), size = root.scale.y, top = wallHeight + 0.2, seed = Math.sin(root.position.x * 12.9 + root.position.z * 78.2) * 0.5 + 0.5;
  // Hands first, then the head comes up. It heaves its chest over, tips, and falls in on its hands.
  const pull = over(c, 0.06, 0.34), heave = over(c, 0.34, 0.6), tip = over(c, 0.56, 0.8), rise = over(c, 0.82, 1);
  const jerk = Math.sin(c * 40 + seed * 6) * 0.03 * (1 - heave);
  const hipUp = lerp(lerp(-1.35, -0.42, pull), 0.12, heave) + top + jerk;           // hips above the floor
  const hipY = lerp(lerp(hipUp, 0.42, tip), p.at.hips.y * size, rise), hipBack = lerp(lerp(-depth - 0.42, -depth + 0.02, heave), -0.55, tip) * (1 - rise);
  const lean = lerp(lerp(lerp(0.05, 0.25, pull), 1.35, heave), 1.75, tip) * (1 - rise);
  way.set(0, 0, 1).applyQuaternion(root.quaternion);
  root.position.addScaledVector(way, hipBack); root.position.y += hipY - p.at.hips.y * size;
  const b = p.bones;
  b.hips.position.copy(p.at.hips);
  turn(p, 'hips', lean, 0, Math.sin(c * 9 + seed * 5) * 0.12 * (1 - rise));
  spine(p, lerp(0.12, 0.45, heave) * (1 - rise) + 0.12, Math.sin(c * 13 + seed * 4) * 0.22 * (1 - tip), 0);
  head(p, -lean * 0.55 - 0.15, Math.sin(c * 11 + seed * 9) * 0.35, 0.15);
  // One knee comes over the wall before the other. Before that the feet scrabble on the outside.
  const kick = Math.sin(c * 34 + seed * 8) * 0.5 * (1 - heave);
  for (const [S, m] of [['L', 1], ['R', -1]] as const) {
    const first = (seed > 0.5) === (m > 0) ? 1 : 0, knee = over(c, 0.36 + (first ? 0 : 0.12), 0.56 + (first ? 0 : 0.12)) * (1 - rise);
    turn(p, `thigh${S}`, -lean * 0.65 * (1 - tip) - 0.25 - kick * m * 0.7 - knee * 1.0 + tip * (1 - rise) * 0.35, 0, m * (0.12 + knee * 0.45));
    turn(p, `calf${S}`, 0.45 + kick * m * 0.6 + knee * 1.25); turn(p, `foot${S}`, 0.4 * (1 - rise));
  }
  chestOf(p);
  root.updateWorldMatrix(true, false);
  for (const [S, m] of [['L', 1], ['R', -1]] as const) {
    // The hands stay on the wall until the body is over it. Then they catch the fall, and swing up in front.
    const floor = root.position.y - (hipY - p.at.hips.y * size), late = m > 0 ? 0 : 0.05, grip = 1 - over(c, 0.56 + late, 0.7 + late);
    const fall = v1.copy(way).multiplyScalar(lerp(0.75, 0.55, rise)), up = lerp(0.06, 1.15 * size, rise), wide = lerp(0.3, 0.24, rise);
    const at = root.position.clone().addScaledVector(way, -hipBack);
    const goal = at.clone().addScaledVector(way, -depth + 0.1).setY(floor + top + 0.03).lerp(at.clone().add(fall).setY(floor + up), 1 - grip);
    goal.x += way.z * m * wide; goal.z -= way.x * m * wide;
    root.worldToLocal(goal);
    hand.setFromEuler(e1.set(lerp(-1.5, -1.1, rise), 0, 0));
    armTo(p, S, goal, way.set(m * 0.5, lerp(-0.6, -0.8, rise), -0.4), hand, lerp(0.5, 1.3, grip));
    way.set(0, 0, 1).applyQuaternion(root.quaternion);
  }
  root.updateMatrixWorld(true);
}
