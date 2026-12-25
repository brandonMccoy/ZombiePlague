import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** The undead dog made by art/dog.py. Like the other models it is not in the repository, and without it a plain one of boxes stands in. */
const pictures = import.meta.glob<string>('./models/dog/*.webp', { query: '?inline', import: 'default', eager: true });
const shape = Object.values(import.meta.glob<string>('./models/dog/dog.json', { query: '?raw', import: 'default', eager: true }))[0] as string | undefined;
export const hasDog = !!shape;

/** Bone: its parent, where it turns and where it ends on the standing dog, metres. Same as in art/dog.py. */
const LAYOUT = {
  hips: ['', 0, 0.61, -0.3, 0, 0.61, -0.42], spine: ['hips', 0, 0.62, -0.24, 0, 0.6, -0.1], chest: ['spine', 0, 0.6, -0.04, 0, 0.57, 0.2],
  neck: ['chest', 0, 0.65, 0.27, 0, 0.78, 0.4], head: ['neck', 0, 0.81, 0.425, 0, 0.825, 0.64], jaw: ['head', 0, 0.795, 0.47, 0, 0.735, 0.61],
  tail1: ['hips', 0, 0.635, -0.41, 0, 0.53, -0.5], tail2: ['tail1', 0, 0.53, -0.5, 0, 0.41, -0.555], tail3: ['tail2', 0, 0.41, -0.555, 0, 0.28, -0.6],
  scapL: ['chest', 0.055, 0.67, 0.17, 0.088, 0.54, 0.262], armL: ['scapL', 0.088, 0.54, 0.262, 0.096, 0.435, 0.145], foreL: ['armL', 0.096, 0.435, 0.145, 0.09, 0.19, 0.165],
  wristL: ['foreL', 0.09, 0.19, 0.165, 0.09, 0.05, 0.185], fingersL: ['wristL', 0.09, 0.05, 0.185, 0.09, 0.02, 0.245],
  thighL: ['hips', 0.068, 0.595, -0.315, 0.098, 0.415, -0.235], shinL: ['thighL', 0.098, 0.415, -0.235, 0.092, 0.22, -0.42],
  hockL: ['shinL', 0.092, 0.22, -0.42, 0.092, 0.055, -0.385], toesL: ['hockL', 0.092, 0.055, -0.385, 0.092, 0.02, -0.32],
  scapR: ['chest', -0.055, 0.67, 0.17, -0.088, 0.54, 0.262], armR: ['scapR', -0.088, 0.54, 0.262, -0.096, 0.435, 0.145], foreR: ['armR', -0.096, 0.435, 0.145, -0.09, 0.19, 0.165],
  wristR: ['foreR', -0.09, 0.19, 0.165, -0.09, 0.05, 0.185], fingersR: ['wristR', -0.09, 0.05, 0.185, -0.09, 0.02, 0.245],
  thighR: ['hips', -0.068, 0.595, -0.315, -0.098, 0.415, -0.235], shinR: ['thighR', -0.098, 0.415, -0.235, -0.092, 0.22, -0.42],
  hockR: ['shinR', -0.092, 0.22, -0.42, -0.092, 0.055, -0.385], toesR: ['hockR', -0.092, 0.055, -0.385, -0.092, 0.02, -0.32],
} as const;
export type DogBone = keyof typeof LAYOUT;
export const DOG_BONES = Object.keys(LAYOUT) as DogBone[];
export const parentOf = (b: DogBone) => (LAYOUT[b][0] || null) as DogBone | null;
export const AT = Object.fromEntries(DOG_BONES.map((b) => [b, new THREE.Vector3(LAYOUT[b][1], LAYOUT[b][2], LAYOUT[b][3])])) as Record<DogBone, THREE.Vector3>;
export const TIP = Object.fromEntries(DOG_BONES.map((b) => [b, new THREE.Vector3(LAYOUT[b][4], LAYOUT[b][5], LAYOUT[b][6])])) as Record<DogBone, THREE.Vector3>;

const COATS = ['coat1', 'coat2'] as const;
const bodies: THREE.BufferGeometry[] = [];
const maps: { coats: THREE.Texture[]; relief: THREE.Texture | null } = { coats: [], relief: null };

export async function loadDog(): Promise<void> {
  if (!hasDog || bodies.length) return;
  const data = JSON.parse(shape!) as Record<string, string>;
  const raw = (key: string) => { const text = atob(data[key]), out = new Uint8Array(text.length); for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i); return out.buffer; };
  const position = new THREE.BufferAttribute(new Float32Array(raw('position')), 3), normal = new THREE.BufferAttribute(new Int16Array(raw('normal')), 3, true), uv = new THREE.BufferAttribute(new Uint16Array(raw('uv')), 2, true);
  const joints = new THREE.BufferAttribute(new Uint8Array(raw('joints')), 4), weights = new THREE.BufferAttribute(new Uint8Array(raw('weights')), 4, true), index = new THREE.BufferAttribute(new Uint16Array(raw('index')), 1);
  for (const coat of COATS) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', position); g.setAttribute('normal', normal); g.setAttribute('uv', uv); g.setAttribute('skinIndex', joints); g.setAttribute('skinWeight', weights);
    g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from(new Uint8Array(raw(coat)), (v) => (v / 255) ** 2), 3));
    g.setIndex(index);
    bodies.push(g);
  }
  const picture = async (name: string, color: boolean) => {
    const t = await new THREE.TextureLoader().loadAsync(pictures[`./models/dog/${name}`]);
    t.flipY = false; t.anisotropy = 4;
    if (color) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  [maps.relief, ...maps.coats] = await Promise.all([picture('relief.webp', false), ...COATS.map((c) => picture(`${c}.webp`, true))]);
}

/** One box along each bone. */
function boxes(): THREE.BufferGeometry {
  const thick: Partial<Record<DogBone, number>> = { hips: 0.15, spine: 0.15, chest: 0.21, neck: 0.12, head: 0.1, jaw: 0.045, tail1: 0.04, tail2: 0.035, tail3: 0.025, armL: 0.08, armR: 0.08, scapL: 0.08, scapR: 0.08, thighL: 0.11, thighR: 0.11 };
  const color = new THREE.Color(), up = new THREE.Vector3(0, 0, 1);
  return mergeGeometries(DOG_BONES.map((b, i) => {
    const w = thick[b] ?? 0.05, to = TIP[b].clone().sub(AT[b]), long = to.length() + w * 0.8, g = new THREE.BoxGeometry(w, w * (b === 'chest' ? 1.4 : 1), long), n = g.getAttribute('position').count;
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, to.normalize())).translate((AT[b].x + TIP[b].x) / 2, (AT[b].y + TIP[b].y) / 2, (AT[b].z + TIP[b].z) / 2);
    color.set(b === 'jaw' ? 0x5a1512 : i % 3 ? 0x4a3c2e : 0x3a3028);
    g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from({ length: n * 3 }, (_, k) => [color.r, color.g, color.b][k % 3]), 3));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(Uint8Array.from({ length: n * 4 }, (_, k) => (k % 4 ? 0 : i)), 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(Float32Array.from({ length: n * 4 }, (_, k) => (k % 4 ? 0 : 1)), 4));
    return g;
  }));
}

/** Clouded eyes that throw the torch back, as a dog's do. */
const eyes = mergeGeometries([-1, 1].map((m) => new THREE.SphereGeometry(0.0112, 10, 8).translate(m * 0.0375, 0.857, 0.5305)));
const eyeball = new THREE.MeshStandardMaterial({ color: 0xb9b48c, roughness: 0.12, emissive: 0x9aa64a, emissiveIntensity: 0.4 });

export const WOUNDS = 4;

/** One dog. Its bones all lie along the axes when it stands, so every turn is measured from there. */
export class Dog {
  readonly root = new THREE.Group();
  readonly bones = {} as Record<DogBone, THREE.Bone>;
  readonly material: THREE.MeshStandardMaterial;
  readonly mesh: THREE.SkinnedMesh;
  private readonly wounds = Array.from({ length: WOUNDS }, () => new THREE.Vector4(0, 0, 0, 0));
  private next = 0;

  constructor(rng: () => number) {
    if (!bodies.length) bodies.push(boxes());
    const coat = Math.floor(rng() * bodies.length);
    for (const b of DOG_BONES) {
      const parent = parentOf(b), bone = (this.bones[b] = new THREE.Bone());
      bone.position.copy(AT[b]);
      if (parent) { bone.position.sub(AT[parent]); this.bones[parent].add(bone); }
    }
    this.material = hide(maps.coats[coat] ?? null, maps.relief, this.wounds);
    this.material.color.setHSL(0.6, 0.06, 0.4 + rng() * 0.14);
    this.mesh = new THREE.SkinnedMesh(bodies[coat], this.material);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.5, 0), 2);
    this.mesh.add(this.bones.hips);
    this.root.add(this.mesh);
    this.mesh.bind(new THREE.Skeleton(DOG_BONES.map((b) => this.bones[b]), DOG_BONES.map((b) => new THREE.Matrix4().makeTranslation(-AT[b].x, -AT[b].y, -AT[b].z))), new THREE.Matrix4());
    const look = new THREE.Mesh(eyes, eyeball);
    look.position.copy(AT.head).negate();
    this.bones.head.add(look);
  }

  /** Opens a bullet wound, at a place on the standing dog. */
  wound(x: number, y: number, z: number, size: number): void { this.wounds[this.next++ % WOUNDS].set(x, y, z, size); }

  dispose(): void { this.material.dispose(); this.mesh.skeleton.dispose(); }
}

/** The skin of a beast made in code: hair and hide, bumps with roughness in the blue channel, and bullet wounds. */
export function hide(coat: THREE.Texture | null, relief: THREE.Texture | null, wounds: THREE.Vector4[]): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: relief ? 1 : 0.85, map: coat, normalMap: relief, side: relief ? THREE.DoubleSide : THREE.FrontSide, alphaTest: relief ? 0.42 : 0,
  });
  m.normalScale.set(1, -1);
  m.onBeforeCompile = (s) => {
    s.uniforms.wounds = { value: wounds };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vRest; uniform vec4 wounds[${WOUNDS}]; float shot = 0.0;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        for (int i = 0; i < ${WOUNDS}; i++) if (wounds[i].w > 0.0) {
          float d = distance(vRest, wounds[i].xyz) + 0.02 * sin(vRest.y * 190.0) * sin(vRest.z * 230.0);
          shot = max(shot, smoothstep(wounds[i].w * 2.4, wounds[i].w * 0.8, d));
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.05, 0.003, 0.0025), vec3(0.008, 0.0006, 0.0006), smoothstep(wounds[i].w * 0.5, wounds[i].w * 0.3, d)), smoothstep(wounds[i].w * 2.4, wounds[i].w * 0.8, d));
        }`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = roughness;\n${relief ? '#ifdef USE_NORMALMAP\nroughnessFactor *= clamp(texture2D(normalMap, vNormalMapUv).b, 0.1, 1.0);\n#endif' : ''}\nroughnessFactor = mix(roughnessFactor, 0.25, shot);`)
      // The blue channel holds roughness, so the third axis is worked out from the other two.
      .replace('#include <normal_fragment_maps>', '#ifdef USE_NORMALMAP\nvec2 tip = (texture2D(normalMap, vNormalMapUv).xy * 2.0 - 1.0) * normalScale;\nnormal = normalize(tbn * vec3(tip, sqrt(max(0.05, 1.0 - dot(tip, tip)))));\n#endif');
  };
  m.customProgramCacheKey = () => `dog${relief ? 1 : 0}`;
  return m;
}
