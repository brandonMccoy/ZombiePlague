import * as THREE from 'three';
import { NEWS } from '../data/city';
import { looksUp, OPENING } from '../data/midtown';
import type { Person } from '../assets/people';
import { clamp, lerp } from '../sim/math';
import type { World } from '../sim/world';
import { climbOver } from './climbing';

const smooth = (t: number) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };
/** Where the camera stands to watch the news, from the manhole, and how narrow its lens is there. */
const SEAT = { x: 0, y: 2.5, z: 8, fov: 22 };
/** Metres from the middle of the hole to where the player stands in the end. */
const HOLE = 1.15;

const eye = new THREE.Vector3(), aim = new THREE.Matrix4(), up = new THREE.Vector3(0, 1, 0), turn = new THREE.Quaternion(), screen = new THREE.Vector3();

/** Takes the camera up to the news and back. Call once it stands where it does in play. Returns the angle of its lens. */
export function watchNews(camera: THREE.PerspectiveCamera, world: World, fov: number): number {
  const k = looksUp(world.opening);
  if (k <= 0) return fov;
  const { x, z } = world.level.start;
  // It drifts a little closer while the news is on.
  const near = clamp((world.opening! - OPENING.up) / (OPENING.down - OPENING.up), 0, 1) * 0.8;
  eye.set(x + SEAT.x, SEAT.y, z + SEAT.z - near);
  turn.setFromRotationMatrix(aim.lookAt(eye, screen.set(NEWS.x, NEWS.y - 1.2, NEWS.z), up));
  camera.position.lerp(eye, k);
  camera.quaternion.slerp(turn, k);
  return lerp(fov, SEAT.fov, smooth(k));
}

/** The player comes up out of the hole behind them. Call after the usual pose. True while it does. */
export function climbOut(root: THREE.Object3D, person: Person, seconds: number): boolean {
  const k = seconds / OPENING.out;
  if (k >= 1) return false;
  climbOver(root, person, clamp(k, 0, 1), -0.12, HOLE);
  return true;
}

/** How far the camera has turned up to look into the park once the gate stands open, 0 to 1. */
export function parkShare(world: World): number {
  const { plaza } = world.level;
  return plaza && world.won ? smooth((plaza.exit.z + 3 - world.player.z) / 11) : 0;
}
