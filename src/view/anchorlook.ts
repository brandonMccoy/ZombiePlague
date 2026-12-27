import type * as THREE from 'three';
import type { AnchorAct, AnchorPhase } from '../data/anchor';

export interface AnchorPose {
  /** `y` is the height of his feet: he leaps, sits on light towers, and stands on the studio's floor. */
  x: number; y: number; z: number; heading: number; speed: number; /** 0 to 1 over a full stride, the left foot lands at 0 and the right one at 0.5. */ gait: number;
  act: AnchorAct; phase: AnchorPhase; /** How much of the phase is over, 0 to 1. */ t: number;
  /** Seconds into the opening, or -1. It stays 0 before the fight, when he sits at his desk and reads the news. */
  scene: number;
  /** Seconds since his health was gone, or -1. */
  dead: number;
  /** 0 the news, 1 the weather, 2 in the dark. */
  anger: number;
  /** He stands in the spotlight and plays to the audience. */
  lit: boolean;
  /** Where the microphone he whirls or slams is, or null while he does neither. */
  mic: { x: number; y: number; z: number } | null;
  /** What a cable of his is hooked to: the desk, a van, the top of a light tower. */
  pull: { x: number; y: number; z: number; kind: 'desk' | 'van' | 'tower' } | null;
  /** What he goes for. */
  aim: { x: number; z: number };
  frozen: boolean; electric: boolean; burning: boolean;
  /** 0 to 1, just after he was hit. */
  hurt: number;
  health: number;
}
/** What draws him, see anchor.ts in this folder. */
export interface AnchorLook {
  readonly root: THREE.Object3D;
  pose(dt: number, b: AnchorPose, time: number): void;
  crown(): THREE.Vector3;
  foot(side: 'L' | 'R'): THREE.Vector3;
  mouth(): THREE.Vector3;
  /** The desk is held between his hands before he throws it. */
  hand(side: 'L' | 'R'): THREE.Vector3;
  /** The end of cable `i`. 0 is the one with the microphone. */
  tip?(i: number): THREE.Vector3;
  dispose?(): void;
}
