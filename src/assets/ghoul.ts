import * as THREE from 'three';
import { openTexture } from './packs';
import { hide, WOUNDS } from './dog';
import { JOINTS, PARENT, TOWARD, type Joint, type Person } from './people';
import { readPart, type Part } from './sculpt';

/**
 * The white thing of the sewers, made by Brandon in Tripo3D and brought in by art/tripo_ghoul.py, or else the one made by art/ghoul.py. Like the other models it is not in the repository, and without it a brute
 * takes its place, see makeZombie.
 */
const pictures = import.meta.glob<string>('./models/ghoul/*.webp', { query: '?url&pack', import: 'default', eager: true });
const shapes = import.meta.glob<string>('./models/ghoul/*.json', { query: '?url&pack', import: 'default', eager: true });

/** It has a joint more to each finger than people have, and a jaw. */
export type GhoulBone = Joint | 'clawL' | 'clawR' | 'jaw';
export const GHOUL_BONES: readonly GhoulBone[] = [...JOINTS, 'clawL', 'clawR', 'jaw'];
const HANGS = { ...PARENT, clawL: 'gripL', clawR: 'gripR', jaw: 'head' } as Record<GhoulBone, GhoulBone | null>;
const ENDS = { ...TOWARD, gripL: 'clawL', gripR: 'clawR', clawL: 'tip.clawL', clawR: 'tip.clawR' } as Partial<Record<GhoulBone, string>>;
const DOWN = new THREE.Vector3(0, -1, 0);

let part: Part | null = null;
const coats: THREE.Texture[] = [];
export async function loadGhoul(): Promise<void> {
  if (part || !('./models/ghoul/ghoul.json' in shapes)) return;
  // Only the older one has a second coat.
  const spare = pictures['./models/ghoul/coat2.webp'], second = spare ? openTexture(spare) : undefined;
  part = await readPart('./models/ghoul/', 'ghoul', shapes, pictures, GHOUL_BONES);
  const other = await second;
  coats.push(part.map);
  if (other) { other.flipY = false; other.anisotropy = 8; other.colorSpace = THREE.SRGBColorSpace; coats.push(other); }
}
export const ghoulReady = (): boolean => !!part;

/** One of them, unposed. It has the joints of every person in the game, so whatever moves them moves it too. */
export class Ghoul {
  readonly root = new THREE.Group();
  readonly bones = {} as Record<GhoulBone, THREE.Bone>;
  /** Where each joint is while it stands. */
  readonly at: Record<string, THREE.Vector3> = {};
  readonly material: THREE.MeshStandardMaterial;
  readonly mesh: THREE.SkinnedMesh;
  private readonly fix = {} as Record<GhoulBone, THREE.Quaternion>;
  private readonly unfix = {} as Record<GhoulBone, THREE.Quaternion>;
  private readonly wounds = Array.from({ length: WOUNDS }, () => new THREE.Vector4(0, 0, 0, 0));
  private next = 0;

  constructor(rng: () => number) {
    const { bones, at } = this, { shape, relief, data } = part!, made = data.bones as Record<GhoulBone, { at: number[]; tip: number[] }>;
    for (const b of GHOUL_BONES) { at[b] = new THREE.Vector3(...made[b].at); at[`tip.${b}`] = new THREE.Vector3(...made[b].tip); }
    for (const j of GHOUL_BONES) {
      const parent = HANGS[j], end = ENDS[j], b = (bones[j] = new THREE.Bone());
      b.position.copy(at[j]);
      if (parent) { b.position.sub(at[parent]); bones[parent].add(b); }
      this.fix[j] = end ? new THREE.Quaternion().setFromUnitVectors(at[end].clone().sub(at[j]).normalize(), DOWN) : new THREE.Quaternion();
      this.unfix[j] = this.fix[j].clone().invert();
    }
    this.material = hide(coats[Math.floor(rng() * coats.length)], relief, this.wounds);
    this.material.normalScale.set(1.35, -1.35);
    this.material.color.setRGB(0.86, 0.93, 1).multiplyScalar(0.72 + rng() * 0.14);
    this.mesh = new THREE.SkinnedMesh(shape, this.material);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.1, 0), 3.4);
    this.mesh.add(bones.hips);
    this.root.add(this.mesh);
    this.mesh.bind(new THREE.Skeleton(GHOUL_BONES.map((b) => bones[b]), GHOUL_BONES.map((b) => new THREE.Matrix4().makeTranslation(-at[b].x, -at[b].y, -at[b].z))), new THREE.Matrix4());
  }

  /** For everything that knows how to pose a person. */
  get person(): Person { return this as unknown as Person; }

  /** Turns a joint, relative to the one it hangs from. */
  turn(j: GhoulBone, q: THREE.Quaternion): void {
    const parent = HANGS[j], b = this.bones[j].quaternion;
    b.copy(q).multiply(this.fix[j]);
    if (parent) b.premultiply(this.unfix[parent]);
  }

  /** Opens a bullet wound, at a place on the standing body. */
  wound(x: number, y: number, z: number, size: number): void { this.wounds[this.next++ % WOUNDS].set(x, y, z, size); }

  dispose(): void { this.material.dispose(); this.mesh.skeleton.dispose(); }
}
