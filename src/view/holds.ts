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

/** How each gun is held, finger by finger. A player without finger joints holds them with hands that close as a whole, see acting.ts. */
export const HOLDS: Record<WeaponId, Record<Side, Hold>> = {
  pistol: {
    // Web of the hand under the tang, one finger on the trigger, three round the front, and the thumb forward along the left.
    R: handAt('R', [-0.066, -0.072, -0.081], [0.215, 0.315, 0.925], [0.913, 0.271, -0.305], [[0.48, 0.01, 0.34, -0.11], [0.6, -0.13, 0.16, 0.66], [0.2, 0.26, 0.92, 0.85], [-0.24, 0.56, 0.57, 1.2], [-0.4, 0.92, 0.49, -0.08]]),
    // The palm fills the left side, the fingers go over those of the right hand under the trigger guard.
    L: handAt('L', [0.066, -0.105, -0.069], [-0.279, 0.148, 0.949], [-0.761, 0.568, -0.312], [[-0.02, -0.24, -0.22, -0.2], [0.39, 0.11, 0.67, 0.37], [0.19, 0.65, 0.83, -0.05], [-0.3, 0.84, 0.37, 1.52], [-0.52, 1.24, 0.05, -0.12]]),
  },
  shotgun: {
    // The wrist of the stock, and the wood of the pump from below.
    R: handAt('R', [-0.0625, -0.0591, -0.1028], [0.288, 0.28, 0.916], [0.566, 0.722, -0.399], [[0.57, -0.16, 0.74, 0.56], [0.66, -0.1, -0.16, -0.12], [0.57, 0.38, 1.06, 0.89], [-0.16, 0.8, 0.96, 0.95], [0.05, 1.46, 0.84, -0.11]]),
    L: handAt('L', [0.052, -0.0272, 0.316], [-0.573, -0.07, 0.817], [0.267, 0.926, 0.267], [[0.35, -0.19, 0.26, 0.25], [0.7, 0.06, 0.66, 0.7], [0.4, 0.87, 0.81, 0.3], [-0.14, 1.28, 0.4, 0.71], [0.07, 1.99, -0.2, -0.19]]),
  },
  smg: {
    // The grip, and the handguard from below.
    R: handAt('R', [-0.0645, -0.0578, -0.0839], [0.28, 0.265, 0.923], [0.749, 0.541, -0.382], [[0.83, -0.01, 0.39, -0.18], [0.37, 0.05, 0.06, 0.04], [0.31, 0.5, 1.13, 0.66], [-0.31, 0.89, 0.77, 1.11], [-0.09, 1.21, 0.7, 0.32]]),
    L: handAt('L', [0.0426, 0.0561, 0.2188], [-0.567, 0.063, 0.821], [0.361, 0.915, 0.178], [[0.05, -0.24, -0.21, -0.07], [0.55, 0.04, 0.56, 0.98], [0.07, 0.85, 0.75, 0.96], [-0.35, 1.26, 0.6, 0.9], [0.25, 1.93, 0.48, 1.54]]),
  },
  rifle: {
    // The grip, and the handguard from below, ahead of the magazine.
    R: handAt('R', [-0.0593, -0.0585, -0.085], [0.231, 0.378, 0.897], [0.729, 0.543, -0.416], [[1.01, -0.13, 0.45, -0.17], [0.51, -0.02, 0.13, 0.11], [0.36, 0.6, 1, 0.93], [-0.34, 0.73, 1.12, 0.79], [-0.22, 1.14, 1.01, 0.22]]),
    L: handAt('L', [0.0438, 0.0516, 0.2224], [-0.496, 0.059, 0.866], [0.159, 0.987, 0.023], [[0.11, -0.25, -0.22, -0.2], [0.69, -0.09, 0.81, 0.71], [0.4, 1.16, 0.64, 0.01], [-0.09, 1.53, 0.67, -0.18], [0.3, 2.11, 0.18, 1.08]]),
  },
  flamethrower: {
    // The grip, and the upright handle in front with the arm to the left of the bottle.
    R: handAt('R', [-0.0144, 0.0269, -0.1015], [-0.339, -0.484, 0.899], [0.956, 0.064, 0.753], [[0.3, 0.24, 0.17, -0.07], [-0.62, 0.69, -0.08, -0.16], [-0.1, 0.66, 0.62, 0.76], [-0.46, 0.59, 0.62, 0.7], [-0.36, 0.06, 0.89, 0.26]]),
    L: handAt('L', [0.0913, -0.0273, 0.2678], [-0.708, 0.055, 0.808], [-1.034, 0.363, -0.533], [[0.17, 0.1, 0.12, -0.16], [-0.23, 1.17, 0.6, 0.81], [-0.13, 1.21, 0.74, 0.76], [-0.13, 1.29, 0.44, 0.76], [-0.05, 1.18, 0.3, 0.42]]),
  },
  chainsaw: {
    // The upright handle behind, and the tube over the engine from above.
    R: handAt('R', [-0.0493, 0.0116, -0.0974], [0.0827, -0.1364, 0.9872], [0.9243, 0.3808, -0.0248], [[0.87, 0.57, -0.22, -0.2], [0.31, 0.19, 1.25, 0.14], [-0.15, 1.04, 1, 0.42], [-0.17, 0.66, 1.08, 0.41], [-0.66, 0.23, 0.76, 0.48]]),
    L: handAt('L', [0.0556, 0.227, 0.1325], [-0.7044, 0.2293, 0.6717], [-0.0642, -0.9631, 0.2615], [[0.9, 0.35, -0.21, -0.16], [0.42, 1.73, 0.45, 0.69], [0.29, 0.58, 1.23, 0.77], [0.09, 1.13, 0.56, 1.16], [-0.06, 1.35, 1.09, 1.1]]),
  },
  minigun: {
    // The upright handle behind, and the one on top from above.
    R: handAt('R', [-0.0151, -0.0133, -0.0967], [-0.318, 0.055, 1.026], [0.995, 0.363, 0.603], [[0.27, 0.29, 0.01, -0.11], [0.32, 0.18, 1.41, 0.11], [-0.11, 0.66, 1.28, 0.27], [-0.09, 0.72, 1.25, 0.1], [-0.33, 0.09, 1.78, 0.01]]),
    L: handAt('L', [0.084, 0.2193, 0.1608], [-0.906, -0.133, 0.402], [0.07, -0.983, -0.168], [[0.66, 0.28, -0.13, -0.2], [0.13, 1.03, 0.63, 0.83], [0.01, 0.84, 0.81, 0.7], [0.16, 0.83, 0.16, 0.75], [-0.13, 0.69, 1.22, 0.66]]),
  },
};

/** How far the chest turns side on, right shoulder back, so that the left hand reaches the front of a gun whose stock is at the right shoulder. */
export const TWIST: Record<WeaponId, number> = { pistol: -0.05, shotgun: -0.75, smg: -0.6, rifle: -0.7, flamethrower: -0.6, minigun: -0.5, chainsaw: -0.45 };

const ease = (a: number, b: number, t: number) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
/**
 * How the left hand lets go of a gun for a new magazine and comes back, by `reload`, which runs 0 to 1 and back. It opens, moves out to the
 * side, and only then goes down, so that no finger passes through the gun. The thumb lies along a pistol, so there it opens last. A hand under a long gun opens all the way first. `fist` is how far the whole hand closes, around the magazine.
 */
export const lettingGo = (reload: number, under = false): { held: number; thumb: number; aside: number; away: number; fist: number } => ({
  held: 1 - ease(0, 0.14, reload), thumb: 1 - (under ? ease(0, 0.12, reload) : ease(0.25, 0.5, reload)), aside: (under ? ease(0.1, 0.32, reload) : ease(0.05, 0.3, reload)) * (1 - ease(0.45, 0.95, reload)), away: ease(0.22, 1, reload), fist: ease(0.4, 0.8, reload),
});
/** Where `aside` is, from the hold: out to the left, down from under a gun, or up from the handle on top. The magazine of the SMG is right behind the hand, so there it goes out to the front. */
const UNDER = new THREE.Vector3(0.022, -0.15, -0.02), LEFT = new THREE.Vector3(0.11, -0.05, -0.02);
export const ASIDE: Record<WeaponId, THREE.Vector3> = { pistol: LEFT, shotgun: UNDER, smg: new THREE.Vector3(0.12, -0.06, 0.08), rifle: UNDER, flamethrower: LEFT, minigun: new THREE.Vector3(0.09, 0.09, -0.02), chainsaw: new THREE.Vector3(0.09, 0.09, -0.02) };
/** How far a gun tips forward and to the side while it is loaded. Stocks would hit the face, and the box of the minigun the legs. */
export const TIP: Record<WeaponId, readonly [number, number]> = { pistol: [0.5, 0.5], shotgun: [0, 0.12], smg: [0.08, 0.4], rifle: [0.06, 0.35], flamethrower: [0.1, 0.25], minigun: [0.1, 0.1], chainsaw: [0.05, 0.3] };
/** Long guns are held across the chest in a dodge roll: where the grip is from the chest, and how the gun is turned there, pointing up and to the left. */
export const ACROSS = { at: new THREE.Vector3(-0.14, 0.19, 0.39), turn: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(new THREE.Vector3(0.72, 0.6, 0.22), new THREE.Vector3(), new THREE.Vector3(-0.55, 0.75, 0.3))) };
/**
 * What a gun leans on: a place on the chest, and where that place is while the player stands still. The gun moves along with it, or the stock
 * would sink into the shoulder at every step.
 */
export const REST: Partial<Record<WeaponId, { on: THREE.Vector3; still: THREE.Vector3 }>> = {
  shotgun: { on: new THREE.Vector3(0.001, 0.304, 0.165), still: new THREE.Vector3(-0.160, 1.360, 0.148) },
  smg: { on: new THREE.Vector3(-0.028, 0.302, 0.150), still: new THREE.Vector3(-0.150, 1.360, 0.139) },
  rifle: { on: new THREE.Vector3(-0.020, 0.302, 0.153), still: new THREE.Vector3(-0.160, 1.360, 0.132) },
  flamethrower: { on: new THREE.Vector3(-0.033, 0.301, 0.144), still: new THREE.Vector3(-0.150, 1.360, 0.131) },
  minigun: { on: new THREE.Vector3(-0.094, -0.021, 0.219), still: new THREE.Vector3(-0.200, 1.030, 0.135) },
  chainsaw: { on: new THREE.Vector3(-0.094, -0.021, 0.219), still: new THREE.Vector3(-0.200, 1.030, 0.135) },
};
