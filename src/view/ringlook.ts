import type * as THREE from 'three';
import type { ElephantAct, RingAct, RingPhase } from '../data/ringmaster';

interface Ailing { frozen: boolean; electric: boolean; burning: boolean; /** 0 to 1, just after it was hit. */ hurt: number; health: number }
export interface RingPose extends Ailing {
  /** `y` is the height of his feet, or of the saddle while he rides. */
  x: number; y: number; z: number; heading: number; speed: number; /** 0 to 1 over a full stride, the left foot lands at 0 and the right one at 0.5. */ gait: number;
  act: RingAct; phase: RingPhase; /** How much of the phase is over, 0 to 1. */ t: number;
  /** Seconds into the opening, or -1. It stays 0 before it, when he stands in the dark with his back to the player. */
  scene: number;
  /** Seconds since his health was gone, or -1. */
  dead: number;
  /** 0 the whip, 1 the cannon, 2 on the elephant, 3 alone again: he limps on his left leg and is furious. */
  anger: number;
  /** His hat is on his head. While it is not, the small face is bare. */
  hatted: boolean;
  /** Where the tip of his whip is, or null while it hangs coiled at his side. */
  lash: { x: number; y: number; z: number } | null;
  aim: { x: number; z: number };
}
/** What draws him, see ringmaster.ts in this folder. */
export interface RingLook {
  readonly root: THREE.Object3D;
  /** The hat by itself, for while it flies. Its middle is the origin, brim flat. */
  hat?(): THREE.Object3D;
  pose(dt: number, b: RingPose, time: number): void;
  crown(): THREE.Vector3;
  foot(side: 'L' | 'R'): THREE.Vector3;
  hand(side: 'L' | 'R'): THREE.Vector3;
  dispose?(): void;
}
export interface ElephantPose extends Ailing {
  x: number; z: number; heading: number; speed: number; gait: number;
  act: ElephantAct; phase: RingPhase; t: number;
  /** Where its trunk points while it sprays, else what it goes for. */
  aim: { x: number; z: number };
  /** Poles it has run into, 0 to 4. */
  battered: number;
}
export interface ElephantLook {
  readonly root: THREE.Object3D;
  pose(dt: number, b: ElephantPose, time: number): void;
  crown(): THREE.Vector3;
  trunk(): THREE.Vector3;
  /** Where its rider sits. */
  saddle(): THREE.Vector3;
  foot(i: number): THREE.Vector3;
  dispose?(): void;
}
/** Pieces of the big top as src/assets/bigtop.ts makes them. */
export interface BigTopModel {
  /** Tent, stands, curb and the main pole, with the middle of the ring at the origin. */
  group: THREE.Object3D;
  /** 0 the way in stands open, 1 it is shut. The curtain: 0 shut, 1 open. */
  setWay(k: number): void; setCurtain(k: number): void;
  /** Each an object of its own with its foot at its origin. */
  poles: THREE.Object3D[];
  /** Burning canvas for over a side of the ring, flat round its origin, already as wide as CANVAS.radius. The flames are drawn apart. */
  canvases: THREE.Object3D[];
  /** The seated dead: -1 they boo, 0 they watch, 1 they cheer. */
  crowd(time: number, mood: number, hush?: number): void;
  /** 0 dark, 1 all bulbs of the ring. */
  lights(k: number): void;
  cannon: { group: THREE.Object3D; /** Its muzzle looks along +z, and a negative turn about x raises it. */ barrel: THREE.Object3D; muzzle: THREE.Object3D; fuseFoot: THREE.Object3D; fuseTip: THREE.Object3D; kick(k: number): void; soot?(k: number): void };
  boxes: { group: THREE.Object3D; doors(k: number): void; burst(k: number): void }[];
  /** Stands on its rim, with its axis along z. */
  hoop(): THREE.Object3D;
}
