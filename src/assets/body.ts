import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { getJoints, getModel, tinted } from './models';
import { weathered } from './surface';

/** Same order as BONES in art/lib.py, with the bone each one hangs from. */
const BONES = {
  base: null, torso: 'base', head: 'torso', armL: 'torso', foreL: 'armL', armR: 'torso', foreR: 'armR',
  legL: 'base', shinL: 'legL', legR: 'base', shinR: 'legR',
} as const;
type BoneName = keyof typeof BONES;

export interface Body extends Record<BoneName, THREE.Bone> {
  root: THREE.Group;
  /** Shoulder to elbow and elbow to wrist, metres. */
  upper: number; lower: number;
  dispose(): void;
}

const shapes = new Map<string, THREE.BufferGeometry>();

/** The merged geometry of one character look. Kept, so a zombie appearing mid fight builds none. */
export function shapeOf(name: string, tint = 0xffffff): THREE.BufferGeometry {
  const key = `${name}|${tint}`;
  let shape = shapes.get(key);
  if (!shape) {
    const color = weathered(new THREE.Color(tint));
    shapes.set(key, (shape = mergeGeometries(getModel(name).map((part) => tinted(part, color)))));
  }
  return shape;
}

/** One bending mesh, so a whole character costs one draw call. */
export function makeBody(name: string, material: THREE.Material, tint?: number): Body {
  const at = getJoints(name), bones = {} as Record<BoneName, THREE.Bone>;
  const place = (b: BoneName) => (b === 'base' ? new THREE.Vector3() : at[b]);
  for (const [b, parent] of Object.entries(BONES) as [BoneName, BoneName | null][]) {
    bones[b] = new THREE.Bone();
    bones[b].position.copy(place(b));
    if (parent) { bones[b].position.sub(place(parent)); bones[parent].add(bones[b]); }
  }
  const mesh = new THREE.SkinnedMesh(shapeOf(name, tint), material), root = new THREE.Group().add(mesh);
  mesh.add(bones.base);
  mesh.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(Object.values(bones));
  mesh.bind(skeleton);
  mesh.castShadow = mesh.receiveShadow = true;
  // Big enough for any pose, so it is never measured again.
  mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 2.6);
  return { ...bones, root, upper: at.armL.distanceTo(at.foreL), lower: at.foreL.distanceTo(at.handL), dispose: () => skeleton.dispose() };
}

const DOWN = new THREE.Vector3(0, -1, 0);
const to = new THREE.Vector3(), out = new THREE.Vector3(), elbow = new THREE.Vector3(), turn = new THREE.Quaternion();

/** Bends an arm so its wrist reaches `target`, given in the torso's space. The elbow points along `pole`. */
export function reachFor(arm: THREE.Bone, fore: THREE.Bone, upper: number, lower: number, target: THREE.Vector3, pole: THREE.Vector3): void {
  to.copy(target).sub(arm.position);
  const d = Math.min(to.length(), (upper + lower) * 0.995);
  to.normalize();
  const along = (upper * upper - lower * lower + d * d) / (2 * d);
  out.copy(pole).addScaledVector(to, -pole.dot(to)).normalize();
  elbow.copy(to).multiplyScalar(along).addScaledVector(out, Math.sqrt(Math.max(0, upper * upper - along * along)));
  to.multiplyScalar(d).sub(elbow).normalize();
  arm.quaternion.setFromUnitVectors(DOWN, elbow.normalize());
  fore.quaternion.setFromUnitVectors(DOWN, to.applyQuaternion(turn.copy(arm.quaternion).invert()));
}
