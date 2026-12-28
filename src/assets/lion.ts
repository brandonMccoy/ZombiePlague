import * as THREE from 'three';
import { openTexture } from './packs';
import { MOON, NOISE, readPart, RELIEF, type Part } from './sculpt';

/** The dead lion Brandon made in Tripo3D, brought in by art/tripo_lion.py, or else the one made by art/lion.py. Like the other models it is not in the repository, and without it the film uses something plain. */
const pictures = import.meta.glob<string>('./models/lion/*.webp', { query: '?url&pack', import: 'default', eager: true });
const shapes = import.meta.glob<string>('./models/lion/*.json', { query: '?url&pack', import: 'default', eager: true });
export const LION_BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'jaw', 'lipL', 'lipR', 'earL', 'earR', 'tail1', 'tail2', 'tail3', 'tail4',
  'scapL', 'armL', 'foreL', 'wristL', 'fingersL', 'thighL', 'shinL', 'hockL', 'toesL', 'scapR', 'armR', 'foreR', 'wristR', 'fingersR', 'thighR', 'shinR', 'hockR', 'toesR'] as const;
export type LionBone = (typeof LION_BONES)[number];
/** The model is this many times smaller than the beast. */
export const LION_SIZE = 1.85;

let part: Part | undefined, shine: THREE.Texture | undefined;
export async function loadLion(): Promise<void> {
  if (part || !('./models/lion/lion.json' in shapes)) return;
  const glow = pictures['./models/lion/glow.webp'], [read, eyes] = await Promise.all([readPart('./models/lion/', 'lion', shapes, pictures, LION_BONES), glow ? openTexture(glow) : undefined]);
  if (eyes) eyes.flipY = false;
  part ??= read; shine ??= eyes;
}
/** Where its eyes are painted on its skin, if they are. Otherwise it needs a pair of its own. */
export const lionShine = (): THREE.Texture | undefined => shine;
export const lionReady = (): boolean => !!part;
/** The same mesh and pictures, for the one that hunts in the zoo. */
export const lionPart = (): Part | undefined => part;

function material({ map, relief }: Part, glow: { value: number }): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, map, normalMap: relief, side: THREE.DoubleSide, alphaTest: 0.38 });
  if (shine) { m.emissiveMap = shine; m.emissive.setRGB(0.5, 0.68, 0.3); }
  m.normalScale.set(1.1, -1.1);
  m.onBeforeCompile = (s) => {
    s.uniforms.glow = glow;
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform float glow;${NOISE}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * pow(clamp(texture2D(normalMap, vNormalMapUv).b, 0.05, 1.0), 0.8);')
      .replace('#include <normal_fragment_maps>', RELIEF).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance *= glow;${MOON}`);
  };
  m.customProgramCacheKey = () => 'lion';
  return m;
}

/** A clouded eye that looks along +z. `glow` is how brightly it throws the light back. */
function eyeball(glow: { value: number }): THREE.Mesh {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d')!, X = 128, Y = 128; let seed = 11; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  g.fillStyle = '#8f8468'; g.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 40; i++) { const a = r() * 6.3; let x = X + Math.cos(a) * 95, y = Y + Math.sin(a) * 95; g.strokeStyle = `rgba(110,18,12,${0.4 + r() * 0.4})`; g.lineWidth = 0.7 + r() * 1.7; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += (X - x) * 0.07 + (r() - 0.5) * 9; y += (Y - y) * 0.07 + (r() - 0.5) * 9; g.lineTo(x, y); } g.stroke(); }
  const iris = g.createRadialGradient(X, Y, 6, X, Y, 66); iris.addColorStop(0, '#c9cdbb'); iris.addColorStop(0.35, '#a9b19c'); iris.addColorStop(0.75, '#8c8450'); iris.addColorStop(0.93, '#3d3618'); iris.addColorStop(1, 'rgba(20,14,8,0)'); g.fillStyle = iris; g.beginPath(); g.arc(X, Y, 66, 0, 7); g.fill();
  g.globalAlpha = 0.25; g.strokeStyle = '#20200f'; for (let i = 0; i < 80; i++) { const a = (i / 80) * 6.283; g.beginPath(); g.moveTo(X + Math.cos(a) * 26, Y + Math.sin(a) * 26); g.lineTo(X + Math.cos(a + 0.06) * 60, Y + Math.sin(a + 0.06) * 60); g.stroke(); }
  // The pupil still shows under the milk.
  g.globalAlpha = 0.55; g.fillStyle = '#23241f'; g.beginPath(); g.arc(X, Y, 15, 0, 7); g.fill(); g.globalAlpha = 1;
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.MeshPhysicalMaterial({ map, roughness: 0.10, clearcoat: 1, clearcoatRoughness: 0.03 });
  m.onBeforeCompile = (s) => {
    s.uniforms.glow = glow; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBall;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBall = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vBall; uniform float glow;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nfloat disc = smoothstep(0.80, 0.97, normalize(vBall).z); totalEmissiveRadiance += vec3(0.78, 1.0, 0.55) * glow * disc * (0.6 + 1.6 * pow(max(dot(normalize(normal), normalize(vViewPosition)), 0.0), 3.0));');
  };
  m.customProgramCacheKey = () => 'lioneye';
  return new THREE.Mesh(new THREE.SphereGeometry(0.0215 / LION_SIZE, 28, 20).rotateY(-Math.PI), m);
}

/** It, unposed. All bones lie along the axes while it stands, so every turn is measured from there. */
export class LionModel {
  readonly root = new THREE.Group();
  readonly bones = {} as Record<LionBone, THREE.Bone>;
  readonly at = {} as Record<LionBone, THREE.Vector3>;
  readonly parent = {} as Record<LionBone, LionBone | null>;
  readonly eyes: THREE.Object3D[];
  readonly glow = { value: 0 };
  readonly mesh: THREE.SkinnedMesh;
  constructor() {
    const made = part!.data.bones as Record<LionBone, { parent: LionBone | null; at: number[] }>;
    for (const b of LION_BONES) this.at[b] = new THREE.Vector3(...made[b].at);
    for (const b of LION_BONES) { const { parent } = made[b], bone = (this.bones[b] = new THREE.Bone()); this.parent[b] = parent; bone.position.copy(this.at[b]); bone.rotation.order = 'YXZ'; if (parent) { bone.position.sub(this.at[parent]); this.bones[parent].add(bone); } }
    this.mesh = new THREE.SkinnedMesh(part!.shape, material(part!, this.glow)); this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
    this.root.add(this.bones.hips, this.mesh);
    this.mesh.bind(new THREE.Skeleton(LION_BONES.map((b) => this.bones[b]), LION_BONES.map((b) => new THREE.Matrix4().makeTranslation(-this.at[b].x, -this.at[b].y, -this.at[b].z))), new THREE.Matrix4());
    const painted = part!.data.eyes as unknown as [number, number, number][] | undefined;
    this.eyes = [1, -1].map((m, i) => { const e = painted ? new THREE.Object3D() : eyeball(this.glow); if (painted) e.position.set(...painted[i]).sub(this.at.head); else e.position.set(m * 0.0665, 1.246, 1.050).divideScalar(LION_SIZE).sub(this.at.head); this.bones.head.add(e); return e; });
    this.root.scale.setScalar(LION_SIZE);
  }
  dispose(): void { (this.mesh.material as THREE.Material).dispose(); this.mesh.skeleton.dispose(); }
}
