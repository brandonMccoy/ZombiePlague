import * as THREE from 'three';
import { AILS, MOON, NOISE, readPart, RELIEF, type Part } from './sculpt';

/** The Ringmaster's elephant made by art/elephant.py. Like the other models it is not in the repository, and without it boxes stand in, see view/ringstage.ts. */
const pictures = import.meta.glob<string>('./models/elephant/*.webp', { query: '?url&pack', import: 'default', eager: true });
const shapes = import.meta.glob<string>('./models/elephant/*.json', { query: '?url&pack', import: 'default', eager: true });

const LEGS = ['armL', 'foreL', 'fistL', 'armR', 'foreR', 'fistR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR'] as const;
export const TRUNK = ['trunk0', 'trunk1', 'trunk2', 'trunk3', 'trunk4', 'trunk5', 'trunk6', 'trunk7'] as const;
export const ELEPHANT_BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'jaw', 'tail', 'tuft', ...TRUNK, 'earL', 'flapL', 'earR', 'flapR', ...LEGS] as const;
export type ElephantBone = (typeof ELEPHANT_BONES)[number];
/** The model is this many times smaller than the beast. */
export const ELEPHANT_SIZE = 2.5;

let part: Part | undefined;
export async function loadElephant(): Promise<void> { if ('./models/elephant/elephant.json' in shapes) part ??= await readPart('./models/elephant/', 'elephant', shapes, pictures, ELEPHANT_BONES); }
export const elephantReady = (): boolean => !!part;

export interface BeastSkin { ice: { value: number }; shock: { value: number }; burn: { value: number }; blood: { value: number }; /** 0 to 1: how brightly its eyes burn. */ rage: { value: number } }

function material({ map, relief }: Part, skin: BeastSkin): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, map, normalMap: relief, side: THREE.DoubleSide });
  m.normalScale.set(1.2, -1.2);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, skin);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vRest; uniform float ice, shock, burn, blood, rage; float wet3 = 0.0; vec3 glow3 = vec3(0.0);${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float rough3 = lumps(vRest * 5.0) * 0.5 + lumps(vRest * 14.0) * 0.3 + lumps(vRest * 40.0) * 0.2;
        // What the poles do to its brow, and what comes out of its trunk.
        float soaked = smoothstep(0.0, 0.10, blood * (0.42 + 0.55 * smoothstep(0.55, 0.95, vRest.z)) - rough3);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.020, 0.0026, 0.0020), vec3(0.075, 0.0050, 0.0036), smoothstep(0.35, 0.6, rough3)) * (0.55 + dot(diffuseColor.rgb, vec3(0.8))), soaked * 0.85);
        wet3 = soaked * 0.45;
        float eye3 = 1.0 - smoothstep(0.014, 0.022, length(vec3(abs(vRest.x) - 0.190, vRest.y - 1.172, vRest.z - 0.876)));
        glow3 += vec3(1.0, 0.42, 0.08) * eye3 * (0.5 + 2.5 * rage);${AILS}
        if (!gl_FrontFacing) diffuseColor.rgb *= 0.4;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness * pow(clamp(texture2D(normalMap, vNormalMapUv).b, 0.05, 1.0), 0.6), 0.18, wet3);')
      .replace('#include <normal_fragment_maps>', RELIEF)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance += glow3;${MOON}`);
  };
  m.customProgramCacheKey = () => 'elephant';
  return m;
}

/** It, unposed. All bones lie along the axes while it stands, so every turn is measured from there. */
export class Elephant {
  readonly root = new THREE.Group();
  readonly bones = {} as Record<ElephantBone, THREE.Bone>;
  readonly at = {} as Record<ElephantBone, THREE.Vector3>;
  readonly tip = {} as Record<ElephantBone, THREE.Vector3>;
  readonly mesh: THREE.SkinnedMesh;
  constructor(skin: BeastSkin) {
    const made = part!.data.bones as Record<ElephantBone, { parent: ElephantBone | null; at: number[]; tip: number[] }>;
    for (const b of ELEPHANT_BONES) { this.at[b] = new THREE.Vector3(...made[b].at); this.tip[b] = new THREE.Vector3(...made[b].tip); }
    for (const b of ELEPHANT_BONES) { const { parent } = made[b], bone = (this.bones[b] = new THREE.Bone()); bone.position.copy(this.at[b]); bone.rotation.order = 'YXZ'; if (parent) { bone.position.sub(this.at[parent]); this.bones[parent].add(bone); } }
    this.mesh = new THREE.SkinnedMesh(part!.shape, material(part!, skin));
    this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
    this.root.add(this.bones.hips, this.mesh);
    this.mesh.bind(new THREE.Skeleton(ELEPHANT_BONES.map((b) => this.bones[b]), ELEPHANT_BONES.map((b) => new THREE.Matrix4().makeTranslation(-this.at[b].x, -this.at[b].y, -this.at[b].z))), new THREE.Matrix4());
    this.root.scale.setScalar(ELEPHANT_SIZE);
  }
  dispose(): void { (this.mesh.material as THREE.Material).dispose(); this.mesh.skeleton.dispose(); }
}
