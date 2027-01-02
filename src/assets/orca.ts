import * as THREE from 'three';
import { NOISE, readPart, RELIEF, type Part } from './sculpt';

/**
 * The orcas of the river: the one that Brandon made in Tripo3D, and a second one made out of it that other things have happened to, both brought in by
 * art/tripo_orca.py. Without them the one that view/orca.ts builds in code stands in. They are not in the repository.
 */
const pictures = import.meta.glob<string>('./models/{orca,orca2}/*.webp', { query: '?url&pack', import: 'default', eager: true });
const shapes = import.meta.glob<string>('./models/{orca,orca2}/*.json', { query: '?url&pack', import: 'default', eager: true });

/** From its head to its tail, each at its place along the body. `head` turns the upper jaw, `jaw` the lower one. */
export const BACK = ['head', 'body1', 'body2', 'body3', 'body4', 'body5', 'body6', 'body7'] as const;
export const ORCA_BONES = [...BACK, 'jaw', 'finL', 'finR'] as const;
export type OrcaBone = (typeof ORCA_BONES)[number];
const KINDS = ['orca', 'orca2'] as const, parts = new Map<number, Part>();
export async function loadOrcas(): Promise<void> { await Promise.all(KINDS.map(async (id, i) => { if (`./models/${id}/${id}.json` in shapes && !parts.has(i)) parts.set(i, await readPart(`./models/${id}/`, id, shapes, pictures, ORCA_BONES)); })); }
export const orcasReady = (): boolean => parts.has(0);

const hides = new Map<Part, THREE.MeshStandardMaterial>();
/** Wet all over, and wettest where it bleeds. */
function hide(p: Part): THREE.MeshStandardMaterial {
  const had = hides.get(p);
  if (had) return had;
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, map: p.map, normalMap: p.relief, roughness: 1, side: THREE.DoubleSide, envMapIntensity: 1.3 }); m.name = 'orca';
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vRest;${NOISE}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = 0.14 + 0.20 * lumps(vRest * 4.0) + 0.14 * clamp(texture2D(normalMap, vNormalMapUv).b, 0.0, 1.0);')
      .replace('#include <normal_fragment_maps>', RELIEF);
  };
  m.customProgramCacheKey = () => 'orca-own'; hides.set(p, m);
  return m;
}

/** One of them, unposed: its nose at +z and its back up. All bones hang from the root and lie along the axes. */
export class OrcaModel {
  readonly mesh: THREE.SkinnedMesh;
  readonly bones = {} as Record<OrcaBone, THREE.Bone>;
  readonly at = {} as Record<OrcaBone, THREE.Vector3>;
  constructor(kind: number) {
    const p = parts.get(kind % KINDS.length) ?? parts.get(0)!, made = p.data.bones as Record<OrcaBone, { at: number[] }>;
    this.mesh = new THREE.SkinnedMesh(p.shape, hide(p)); this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
    for (const b of ORCA_BONES) { const o = (this.bones[b] = new THREE.Bone()); this.at[b] = new THREE.Vector3(...made[b].at); o.position.copy(this.at[b]); this.mesh.add(o); }
    this.mesh.bind(new THREE.Skeleton(ORCA_BONES.map((b) => this.bones[b]), ORCA_BONES.map((b) => new THREE.Matrix4().makeTranslation(-this.at[b].x, -this.at[b].y, -this.at[b].z))), new THREE.Matrix4());
  }
  dispose(): void { this.mesh.skeleton.dispose(); }
}
