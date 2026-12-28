import * as THREE from 'three';
import type { FingerPose, Side } from '../assets/fingers';
import type { WeaponId } from '../data/weapons';

/** One hand on a gun, all measured from the gun's grip: where the wrist is, how the hand is turned, and how each finger bends. */
export interface Hold { wrist: THREE.Vector3; turn: THREE.Quaternion; fingers: FingerPose }

/** `fingers` is the way the straight fingers would point, and `palm` the way the palm faces. */
export function handAt(side: Side, wrist: [number, number, number], fingers: [number, number, number], palm: [number, number, number], bends: FingerPose): Hold {
  const along = new THREE.Vector3(...fingers).normalize(), face = new THREE.Vector3(...palm);
  face.addScaledVector(along, -face.dot(along)).normalize();
  // At rest the hands hang down with the palms toward the legs.
  const x = side === 'R' ? face : face.negate(), y = along.negate();
  return { wrist: new THREE.Vector3(...wrist), turn: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y))), fingers: bends };
}

/** Guns that are held finger by finger. The others are still held by hands that close as a whole, see acting.ts. */
export const HOLDS: Partial<Record<WeaponId, Record<Side, Hold>>> = {
  pistol: {
    // Web of the hand under the tang, one finger on the trigger, three round the front, and the thumb forward along the left.
    R: handAt('R', [-0.0151, -0.0172, -0.1107], [-0.31, -0.248, 1], [1, 0.173, 0.675], [[0.28, 0.3, 0.03, -0.21], [0, 0.37, 0.17, 0.34], [-0.17, 0.54, 0.68, 0.69], [-0.23, 0.65, 0.43, 0.64], [-0.42, 0.1, 0.74, 0.21]]),
    // The palm fills the left side, the fingers go over those of the right hand under the trigger guard.
    L: handAt('L', [0.0432, -0.0468, -0.1012], [0.051, -0.119, 1], [-1, 0.264, -0.122], [[0.22, -0.53, -0.21, 0.2], [0.37, 0.19, 0.57, 0.54], [-0.09, 0.46, 0.75, 0.28], [-0.4, 0.6, 0.4, 0.51], [-0.47, 0.5, 0.02, 0.7]]),
  },
};

const ease = (a: number, b: number, t: number) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
/**
 * How the left hand lets go of a gun for a new magazine and comes back, by `reload`, which runs 0 to 1 and back. It opens, moves out to the
 * side, and only then goes down, so that no finger passes through the gun. The thumb lies along the gun, so it opens last. `fist` is how far the whole hand closes, around the magazine.
 */
export const lettingGo = (reload: number): { held: number; thumb: number; aside: number; away: number; fist: number } => ({
  held: 1 - ease(0, 0.2, reload), thumb: 1 - ease(0.25, 0.5, reload), aside: ease(0.05, 0.3, reload) * (1 - ease(0.45, 0.95, reload)), away: ease(0.22, 1, reload), fist: ease(0.4, 0.8, reload),
});
/** Where `aside` is, from the hold. */
export const ASIDE = new THREE.Vector3(0.11, -0.05, -0.02);
