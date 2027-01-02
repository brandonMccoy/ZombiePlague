import * as THREE from 'three';
import { AILS, MOON, NOISE, readPart, RELIEF, type Part } from './sculpt';

/** The dead polar bear that Brandon made in Tripo3D, see art/tripo_polar.py. The one made by art/polar.py can take his place. The ice that lies on him comes from polarice.ts. Without a bear the game draws something plain. */
const pictures = import.meta.glob<string>('./models/polar/*.webp', { query: '?url&pack', import: 'default', eager: true });
const shapes = import.meta.glob<string>('./models/polar/*.json', { query: '?url&pack', import: 'default', eager: true });
export const POLAR_BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'jaw', 'lipL', 'lipR', 'earL', 'earR', 'tail1',
  'scapL', 'armL', 'foreL', 'wristL', 'fingersL', 'thighL', 'shinL', 'hockL', 'toesL', 'scapR', 'armR', 'foreR', 'wristR', 'fingersR', 'thighR', 'shinR', 'hockR', 'toesR'] as const;
export type PolarBone = (typeof POLAR_BONES)[number];
/** The model is this many times smaller than the beast: 2.2 as in both of them, and twice as large as a real one. */
export const POLAR_SIZE = 2.2 * 2;

let part: Part | undefined;
export async function loadPolar(): Promise<void> { if ('./models/polar/polar.json' in shapes) part ??= await readPart('./models/polar/', 'polar', shapes, pictures, POLAR_BONES); }
export const polarReady = (): boolean => !!part;

/** Above this the picture of the older bear shows locks of hair. Brandon's has none. */
const HAIR = '0.866';
/** Where the eyes and the heart are in Brandon's model. The older one does not say. */
interface Marks { eye?: [number, number, number]; heart?: [number, number, number] }
export interface PolarSkin { ice: { value: number }; burn: { value: number }; shock: { value: number }; hurt: { value: number }; /** How bright the heart shines out of him. */ heart: { value: number }; /** 0 to 1, water that still runs off him. */ wet: { value: number }; /** Where the heart is, in the world. */ at: { value: THREE.Vector3 } }
function material({ map, relief, data }: Part, skin: PolarSkin): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, map, normalMap: relief, side: THREE.DoubleSide, alphaTest: 0.38 });
  m.normalScale.set(1.15, -1.15);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, skin);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vStill; varying vec3 vWorld3; varying float vHair;\n#define HAIR ${'heart' in data ? '9.0' : HAIR}`).replace('#include <begin_vertex>', '#include <begin_vertex>\nvStill = position;')
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvHair = step(HAIR, uv.y);')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWorld3 = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vStill; varying vec3 vWorld3; varying float vHair; uniform float ice, burn, shock, hurt, heart, wet; uniform vec3 at;${NOISE}`)
      .replace('#include <roughnessmap_fragment>', `float rough3 = lumps(vStill * 26.0) * 0.6 + lumps(vStill * 71.0) * 0.4, wet3 = wet * 0.7; vec3 glow3 = vec3(0.0);
        diffuseColor.rgb *= (1.0 - wet * 0.35) * (1.0 + vHair * 0.3); ${AILS}
        float roughnessFactor = roughness * pow(clamp(texture2D(normalMap, vNormalMapUv).b, 0.05, 1.0), 0.8); roughnessFactor = mix(roughnessFactor, 0.16, wet3 * 0.8);
        // The heart lights up the meat and the ribs round it, from inside.
        vec3 to3 = at - vWorld3; float near3 = length(to3); glow3 += vec3(0.10, 0.55, 1.0) * diffuseColor.rgb * heart * 5.0 * exp(-near3 * near3 * 4.0) * smoothstep(-0.25, 0.5, dot(normalize(vNormal), normalize((viewMatrix * vec4(to3, 0.0)).xyz))) * (1.0 - vHair * 0.65);
        glow3 += vec3(0.5, 0.05, 0.03) * hurt * 0.12;`)
      .replace('#include <normal_fragment_maps>', `${RELIEF}\n// Hair under him would be as good as black: it takes its light from above, whichever way up he is.\nnormal = normalize(mix(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.35, 0.0)).xyz), vHair * 0.7));`).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance += glow3;${MOON}`);
  };
  m.customProgramCacheKey = () => 'polar';
  return m;
}

/** A frosted eye that burns blue from inside. */
function eyeball(glow: { value: number }, r: number): THREE.Mesh {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d')!, X = 64, Y = 64;
  g.fillStyle = '#6d7480'; g.fillRect(0, 0, 256, 128);
  const iris = g.createRadialGradient(X, Y, 3, X, Y, 36); iris.addColorStop(0, '#f2fbff'); iris.addColorStop(0.3, '#a9dcf2'); iris.addColorStop(0.75, '#3f86ad'); iris.addColorStop(0.95, '#0d2233'); iris.addColorStop(1, 'rgba(10,20,30,0)'); g.fillStyle = iris; g.beginPath(); g.arc(X, Y, 36, 0, 7); g.fill();
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.MeshStandardMaterial({ map, roughness: 0.12, emissive: '#66c8ff', emissiveMap: map });
  m.onBeforeCompile = (s) => { s.uniforms.glow = glow; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float glow;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= glow;'); };
  m.customProgramCacheKey = () => 'polareye';
  return new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14).rotateY(-Math.PI), m);
}

/** A heart frozen through, with veins of light in it. In the space of the chest bone. */
function heartMesh(beat: { value: number }): THREE.Mesh {
  const g = new THREE.IcosahedronGeometry(1, 5), p = g.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    // Broad on top and pointed below, a groove between its chambers, two stumps of vessels.
    const top = THREE.MathUtils.smoothstep(v.y, -1, 0.7), groove = Math.exp(-(((v.x + v.y * 0.35) / 0.14) ** 2)) * 0.10, stumps = 0.42 * (Math.exp(-((v.x - 0.35) ** 2 + (v.z - 0.1) ** 2) / 0.035) + Math.exp(-((v.x + 0.28) ** 2 + (v.z + 0.1) ** 2) / 0.03)) * Math.max(0, v.y);
    const w = 0.45 + 0.55 * top - groove; v.set(v.x * w + (1 - top) * 0.22, v.y * 1.18 + stumps, v.z * w * 0.86); p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals(); g.scale(0.125 / 2.2, 0.125 / 2.2, 0.125 / 2.2);
  const m = new THREE.MeshStandardMaterial({ color: '#16455f', roughness: 0.14 });
  m.onBeforeCompile = (s) => {
    s.uniforms.beat = beat; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vIn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvIn = position * 18.0;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vIn; uniform float beat;${NOISE}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\nfloat vein = 1.0 - smoothstep(0.0, 0.09, abs(lumps(vIn * 3.2) - 0.5)); float core = pow(max(dot(normalize(normal), normalize(vViewPosition)), 0.0), 1.5);
        totalEmissiveRadiance += (vec3(0.10, 0.62, 1.0) * (0.35 + core * 1.1) + vec3(0.85, 1.0, 1.0) * vein * 1.3) * beat;`);
  };
  m.customProgramCacheKey = () => 'polarheart';
  return new THREE.Mesh(g, m);
}

/** He, unposed. All bones lie along the axes while he stands, so every turn is measured from there. */
export class PolarModel {
  readonly root = new THREE.Group();
  readonly bones = {} as Record<PolarBone, THREE.Bone>;
  readonly at = {} as Record<PolarBone, THREE.Vector3>;
  readonly parent = {} as Record<PolarBone, PolarBone | null>;
  readonly eyes: THREE.Mesh[];
  /** He is Brandon's own. */
  readonly own = 'heart' in part!.data;
  readonly glow = { value: 1 };
  readonly beat = { value: 0 };
  readonly heart: THREE.Mesh;
  readonly skin: PolarSkin = { ice: { value: 0 }, burn: { value: 0 }, shock: { value: 0 }, hurt: { value: 0 }, heart: { value: 0 }, wet: { value: 0 }, at: { value: new THREE.Vector3() } };
  readonly mesh: THREE.SkinnedMesh;
  constructor() {
    const made = part!.data.bones as unknown as Record<PolarBone, { parent: PolarBone | null; at: number[] }>;
    for (const b of POLAR_BONES) this.at[b] = new THREE.Vector3(...made[b].at);
    for (const b of POLAR_BONES) { const { parent } = made[b], bone = (this.bones[b] = new THREE.Bone()); this.parent[b] = parent; bone.position.copy(this.at[b]); bone.rotation.order = 'YXZ'; if (parent) { bone.position.sub(this.at[parent]); this.bones[parent].add(bone); } }
    this.mesh = new THREE.SkinnedMesh(part!.shape, material(part!, this.skin)); this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
    this.root.add(this.bones.hips, this.mesh);
    this.mesh.bind(new THREE.Skeleton(POLAR_BONES.map((b) => this.bones[b]), POLAR_BONES.map((b) => new THREE.Matrix4().makeTranslation(-this.at[b].x, -this.at[b].y, -this.at[b].z))), new THREE.Matrix4());
    const { eye = [0.0785 / 2.2, 1.362 / 2.2, 1.556 / 2.2], heart = [0.030 / 2.2, 1.020 / 2.2, 0.14 / 2.2], heart: own } = part!.data as Marks;
    this.eyes = [1, -1].map((m) => { const e = eyeball(this.glow, own ? 0.0100 : 0.0205 / 2.2); e.position.set(m * eye[0], eye[1], eye[2]).sub(this.at.head); this.bones.head.add(e); return e; });
    this.heart = heartMesh(this.beat); this.heart.position.set(...heart).sub(this.at.chest); this.heart.rotation.set(0.2, 0.3, -0.35); this.bones.chest.add(this.heart);
    this.root.scale.setScalar(POLAR_SIZE);
  }
  dispose(): void { (this.mesh.material as THREE.Material).dispose(); this.mesh.skeleton.dispose(); }
}
