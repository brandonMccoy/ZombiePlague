import type * as THREE from 'three';

/** Whoever stands in the gallery just now. It moves about by itself, and the camera goes along. */
export interface Shown {
  /** What the camera is measured by, in metres. */
  readonly tall: number; readonly wide: number;
  readonly root: THREE.Object3D;
  readonly x: number; readonly z: number; readonly heading: number;
  /** Radians its front is turned from its heading. */
  readonly turned?: number;
  /** What it can be seen doing. */
  readonly moves: readonly string[];
  begin(move: number): void;
  step(dt: number, time: number): void;
  remove(): void;
}
