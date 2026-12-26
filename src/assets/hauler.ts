import * as THREE from 'three';
import { JOINTS, PARENT, TOWARD, type Joint, type Person } from './people';

/**
 * The trucker made by art/hauler.py: his body, and three kinds of loose limbs that are drawn as many times as the fight needs.
 * Like the other models they are not in the repository, and without them the fight goes on with boxes, see view/haulerstage.ts.
 */
const pictures = import.meta.glob<string>('./models/hauler_*/*.webp', { query: '?inline', import: 'default', eager: true });
const shapes = import.meta.glob<string>('./models/hauler_*/*.json', { query: '?raw', import: 'default', eager: true });

/** The files show a man of 1.8 metres. This makes him 4.2. */
export const HAULER_SCALE = 4.2 / 1.8;
export type LimbKind = 'arm' | 'gaunt' | 'leg';
export const LIMB_KINDS: readonly LimbKind[] = ['arm', 'gaunt', 'leg'];
type HaulerBone = Joint | 'jaw';
const BONES: readonly HaulerBone[] = [...JOINTS, 'jaw'];
/** A place on him, as he stands in the file, and the way out of his skin there. */
export interface Spot { bone: Joint; at: THREE.Vector3; way: THREE.Vector3 }
export interface GrownSpot extends Spot { name: string; kind: LimbKind; size: number }

interface Part { shape: THREE.BufferGeometry; map: THREE.Texture; relief: THREE.Texture; data: Record<string, unknown> }
const parts = {} as Record<'body' | LimbKind, Part>;
const hasHauler = (['body', ...LIMB_KINDS] as const).every((p) => `./models/hauler_${p}/hauler_${p}.json` in shapes);

export async function loadHauler(): Promise<void> { if (hasHauler) await Promise.all((['body', ...LIMB_KINDS] as const).map(load)); }

export const haulerReady = (): boolean => !!parts.body && LIMB_KINDS.every((k) => parts[k]);

async function load(id: 'body' | LimbKind): Promise<void> {
  if (parts[id]) return;
  const folder = `./models/hauler_${id}`, data = JSON.parse(shapes[`${folder}/hauler_${id}.json`]) as Record<string, string>;
  const raw = (key: string) => { const t = atob(data[key]), out = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) out[i] = t.charCodeAt(i); return out.buffer; };
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(raw('position')), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Int16Array(raw('normal')), 3, true));
  g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(raw('uv')), 2, true));
  g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from(new Uint8Array(raw('coat1')), (v) => (v / 255) ** 2), 3));
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(raw('index')), 1));
  const joints = new Uint8Array(raw('joints')), weights = new Uint8Array(raw('weights'));
  if (id === 'body') {
    // The file lists the bones in an order of its own.
    const order = Object.keys(data.bones).map((b) => Math.max(0, BONES.indexOf(b as HaulerBone)));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(joints.map((j) => order[j]), 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4, true));
  } else {
    // How much each of its four bones moves a corner, in their own order.
    const share = new Uint8Array(weights.length);
    for (let i = 0; i < weights.length; i++) share[i - (i % 4) + Math.min(3, joints[i])] += weights[i];
    g.setAttribute('share', new THREE.BufferAttribute(share, 4, true));
  }
  const picture = async (name: string, color: boolean) => {
    const t = await new THREE.TextureLoader().loadAsync(pictures[`${folder}/${name}.webp`]);
    t.flipY = false; t.anisotropy = 8;
    if (color) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const [map, relief] = await Promise.all([picture('coat1', true), picture('relief', false)]);
  parts[id] = { shape: g, map, relief, data };
}

const NOISE = /* glsl */ `
  float hash3(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float lumps(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y), mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z); }`;
const RELIEF = /* glsl */ `vec2 tip = (texture2D(normalMap, vNormalMapUv).xy * 2.0 - 1.0) * normalScale;
  normal = normalize(tbn * vec3(tip, sqrt(max(0.05, 1.0 - dot(tip, tip)))));`;

/** What ails him, and what the fight does to his skin. Shared by the body and every limb on it. */
export interface HaulerSkin {
  ice: { value: number }; shock: { value: number }; burn: { value: number };
  /** 0 to 1: soaked in blood as his health falls, and the green that shines through his skin before a burst. */
  blood: { value: number }; charge: { value: number };
  /** Swollen from inside, 0 to 1. */
  swell: { value: number };
  time: { value: number };
}
export const haulerSkin = (): HaulerSkin => ({ ice: { value: 0 }, shock: { value: 0 }, burn: { value: 0 }, blood: { value: 0 }, charge: { value: 0 }, swell: { value: 0 }, time: { value: 0 } });
/** Ice, fire and current, the same on every part of him. */
const AILS = /* glsl */ `
  float light3 = dot(diffuseColor.rgb, vec3(0.33)), cold = ice * smoothstep(0.15, 0.5, ice * 1.2 - rough3 * 0.45 + 0.2);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.006), burn * smoothstep(0.25, 0.6, rough3) * 0.9);
  glow3 += vec3(1.0, 0.22, 0.03) * burn * smoothstep(0.6, 0.74, rough3) * 1.1;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.20, 0.34, 0.46) * (0.35 + 0.7 * rough3 + light3 * 2.2), cold * 0.82);
  wet3 = mix(wet3, 1.0, cold);
  glow3 += vec3(0.25, 0.5, 1.0) * shock * (0.12 + 0.6 * smoothstep(0.6, 0.75, rough3));`;

/** Moonlight along his upper edges, so that he stands out from a dark street. */
const MOON = /* glsl */ `
  vec3 up3 = normalize((viewMatrix * vec4(0.25, 1.0, -0.35, 0.0)).xyz);
  totalEmissiveRadiance += vec3(0.30, 0.40, 0.58) * (0.03 + diffuseColor.rgb) * pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.2) * smoothstep(-0.1, 0.8, dot(normal, up3)) * 1.5;`;

function bodyMaterial({ map, relief, data }: Part, skin: HaulerSkin): THREE.MeshStandardMaterial {
  const holes = (data.holes as { at: number[] }[]).map((h) => new THREE.Vector3(...h.at));
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, map, normalMap: relief, side: THREE.DoubleSide, alphaTest: 0.4 });
  m.normalScale.set(1.2, -1.2);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, skin, { holes: { value: holes } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest; uniform float swell, time;')
      // Something pushes from inside, all over his trunk.
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vRest = position;
        float trunk = exp(-pow((position.y - 1.2) / 0.36, 2.0)) * smoothstep(0.42, 0.2, abs(position.x));
        transformed += normal * swell * trunk * (0.05 + 0.035 * sin(position.y * 31.0 + time * 9.0) * sin(position.x * 27.0 - time * 7.0) + 0.02 * sin(position.z * 41.0 + time * 13.0));`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vRest; uniform float ice, shock, burn, blood, charge, time; uniform vec3 holes[${holes.length}]; float wet3 = 0.0; vec3 glow3 = vec3(0.0);${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float rough3 = lumps(vRest * 6.0) * 0.5 + lumps(vRest * 17.0) * 0.3 + lumps(vRest * 47.0) * 0.2;
        float soaked = smoothstep(0.0, 0.16, blood * 0.95 - rough3);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.012, 0.0022, 0.0018), vec3(0.055, 0.0036, 0.0028), smoothstep(0.35, 0.6, rough3)) * (0.45 + dot(diffuseColor.rgb, vec3(2.0))), soaked * 0.8);
        wet3 = soaked * 0.6;
        // Months of road and oil in his jeans.
        float denim3 = smoothstep(1.02, 0.95, vRest.y) * smoothstep(0.0, 0.02, diffuseColor.b - diffuseColor.r * 0.95);
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.42, 0.44, 0.52) * (0.6 + 0.8 * rough3), denim3);
        // The holes shine from inside, and before a burst the green runs out from them under his skin.
        float near3 = 9.0; for (int i = 0; i < ${holes.length}; i++) near3 = min(near3, distance(vRest, holes[i]));
        float well = smoothstep(0.034, 0.012, near3), seep = smoothstep(0.10, 0.03, near3 + (rough3 - 0.5) * 0.06);
        float line3 = abs(lumps(vRest * 9.0 + 4.0) * 0.65 + lumps(vRest * 23.0) * 0.35 - 0.5), vein3 = exp(-line3 * line3 * 320.0) * smoothstep(0.3, 0.65, lumps(vRest * 5.0));
        glow3 += vec3(0.42, 0.95, 0.06) * (well * (1.1 + 0.4 * sin(time * 5.0)) + seep * 0.10 + charge * (vein3 * smoothstep(0.9 * charge + 0.05, 0.0, near3) * 1.3 + seep * 0.8));${AILS}
        if (!gl_FrontFacing) diffuseColor.rgb *= 0.35;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness * clamp(texture2D(normalMap, vNormalMapUv).b, 0.08, 1.0), 0.2, wet3);')
      .replace('#include <normal_fragment_maps>', RELIEF)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance += glow3;${MOON}`);
  };
  m.customProgramCacheKey = () => 'hauler';
  return m;
}

/** The trucker, unposed. He has the joints of every other person in the game, so whatever moves them moves him too, and a jaw besides. */
export class Trucker {
  readonly root = new THREE.Group();
  readonly bones = {} as Record<Joint, THREE.Bone>;
  readonly jaw = new THREE.Bone();
  readonly at: Record<string, THREE.Vector3> = {};
  readonly mesh: THREE.SkinnedMesh;
  readonly grown: readonly GrownSpot[];
  readonly holes: readonly Spot[];
  readonly sites: readonly Spot[];
  /** Turns the way a limb was made into hanging straight down, and back. */
  readonly fix = {} as Record<Joint, THREE.Quaternion>;
  readonly unfix = {} as Record<Joint, THREE.Quaternion>;

  constructor(readonly skin: HaulerSkin) {
    const { data, shape } = parts.body, { at, bones } = this, made = data.bones as Record<HaulerBone, { at: number[]; tip: number[] }>, down = new THREE.Vector3(0, -1, 0);
    for (const b of BONES) { at[b] = new THREE.Vector3(...made[b].at); at[`tip.${b}`] = new THREE.Vector3(...made[b].tip); }
    for (const j of JOINTS) {
      const parent = PARENT[j], b = (bones[j] = new THREE.Bone()), end = TOWARD[j];
      b.position.copy(at[j]);
      if (parent) { b.position.sub(at[parent]); bones[parent].add(b); }
      this.fix[j] = end ? new THREE.Quaternion().setFromUnitVectors(at[end].clone().sub(at[j]).normalize(), down) : new THREE.Quaternion();
      this.unfix[j] = this.fix[j].clone().invert();
    }
    this.jaw.position.copy(at.jaw).sub(at.head); bones.head.add(this.jaw);
    this.mesh = new THREE.SkinnedMesh(shape, bodyMaterial(parts.body, skin));
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.add(bones.hips);
    this.root.add(this.mesh);
    this.root.scale.setScalar(HAULER_SCALE);
    this.mesh.bind(new THREE.Skeleton(BONES.map((b) => (b === 'jaw' ? this.jaw : bones[b])), BONES.map((b) => new THREE.Matrix4().makeTranslation(-at[b].x, -at[b].y, -at[b].z))), new THREE.Matrix4());
    const spots = <T extends Spot>(list: unknown) => (list as { at: number[]; way: number[] }[]).map((s) => ({ ...s, at: new THREE.Vector3(...s.at), way: new THREE.Vector3(...s.way).normalize() })) as unknown as T[];
    this.grown = spots<GrownSpot>(data.grown); this.holes = spots(data.holes); this.sites = spots(data.sites);
  }

  /** For everything that knows how to pose a person. */
  get person(): Person { return this as unknown as Person; }

  /** Turns a joint, relative to the one it hangs from. */
  turn(j: Joint, q: THREE.Quaternion): void {
    const parent = PARENT[j], b = this.bones[j].quaternion;
    b.copy(q).multiply(this.fix[j]);
    if (parent) b.premultiply(this.unfix[parent]);
  }

  dispose(): void { (this.mesh.material as THREE.Material).dispose(); this.mesh.skeleton.dispose(); }
}

/** How a limb is bent, radians: elbow or knee, wrist or ankle, fingers, and the elbow sideways. */
export type Bend = readonly [number, number, number, number];
/** Bends a limb that lies straight along z at its three joints. */
const BENDS = /* glsl */ `
  attribute vec4 share, bend, mood; uniform vec3 joints;
  vec3 tipped(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x, v.y * c + v.z * s, v.z * c - v.y * s); }
  vec3 swung(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x * c + v.z * s, v.y, v.z * c - v.x * s); }
  vec3 limb(vec3 p, float here) {
    vec3 a = vec3(0.0, 0.0, joints.x) * here, b = vec3(0.0, 0.0, joints.y) * here, c = vec3(0.0, 0.0, joints.z) * here;
    vec3 grip = c + tipped(p - c, bend.z), hand = b + tipped(p - b, bend.y); grip = b + tipped(grip - b, bend.y);
    vec3 fore = a + swung(tipped(p - a, bend.x), bend.w); hand = a + swung(tipped(hand - a, bend.x), bend.w); grip = a + swung(tipped(grip - a, bend.x), bend.w);
    return p * share.x + fore * share.y + hand * share.z + grip * share.w;
  }`;

function limbMaterial({ map, relief }: Part, joints: THREE.Vector3, skin: HaulerSkin): [THREE.MeshStandardMaterial, THREE.MeshDepthMaterial] {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, map, normalMap: relief, side: THREE.DoubleSide });
  m.normalScale.set(1.2, -1.2);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, skin, { joints: { value: joints } });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${BENDS}\nvarying vec3 vRest; varying vec4 vMood;`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize(limb(normal, 0.0));')
      .replace('#include <begin_vertex>', 'vec3 transformed = limb(position, 1.0); vRest = position; vMood = mood;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vRest; varying vec4 vMood; uniform float ice, shock, burn, time; float wet3 = 0.0; vec3 glow3 = vec3(0.0);${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 spot3 = vRest + vMood.w; float rough3 = lumps(spot3 * 9.0) * 0.5 + lumps(spot3 * 24.0) * 0.3 + lumps(spot3 * 61.0) * 0.2;
        // No two are the same: paler, browner, or darker with old blood.
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.8, 0.95, 0.75), fract(vMood.w * 3.7)) * (0.7 + 0.5 * fract(vMood.w * 7.3));
        float soaked = smoothstep(0.0, 0.18, vMood.y - rough3 + smoothstep(0.2, -0.05, vRest.z) * 0.45);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.014, 0.0022, 0.0018), vec3(0.07, 0.005, 0.0035), smoothstep(0.35, 0.6, rough3)), soaked * 0.85); wet3 = soaked * 0.75;
        // Acid lights them up from inside, most of all in the veins and the fingertips.
        float line3 = abs(lumps(spot3 * 11.0) * 0.6 + lumps(spot3 * 26.0) * 0.4 - 0.5), broken3 = smoothstep(0.38, 0.68, lumps(spot3 * 7.0 + 3.0)), vein3 = exp(-line3 * line3 * 260.0) * broken3, halo3 = exp(-line3 * 9.0) * (0.4 + 0.6 * broken3), lit = vMood.x;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03, 0.10, 0.015), min(1.0, lit) * 0.75);
        glow3 += vec3(0.13, 0.92, 0.06) * lit * (0.34 + 0.26 * halo3 + 0.5 * vein3 + 0.55 * smoothstep(0.42, 0.74, vRest.z)) * (0.94 + 0.06 * sin(time * 21.0 + vMood.w * 9.0));
        glow3 += vec3(0.24, 0.85, 0.05) * vMood.z * (0.26 * vein3 + 0.09 * halo3);${AILS}
        if (!gl_FrontFacing) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.07, 0.007, 0.005), 0.85);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness * clamp(texture2D(normalMap, vNormalMapUv).b, 0.08, 1.0), 0.2, wet3);')
      .replace('#include <normal_fragment_maps>', RELIEF)
      // Its edge glows brightest, so that its outline shows against anything.
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance += glow3 + vec3(0.3, 1.0, 0.13) * vMood.x * pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.0) * 0.9;${MOON}`);
  };
  m.customProgramCacheKey = () => 'haulerlimb';
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  depth.onBeforeCompile = (s) => {
    s.uniforms.joints = { value: joints };
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${BENDS}`).replace('#include <begin_vertex>', 'vec3 transformed = limb(position, 1.0);');
  };
  depth.customProgramCacheKey = () => 'haulerlimb';
  return [m, depth];
}

/** Every limb there is besides his own four, all drawn at once. Call `start`, `add` each of them, then `end`. */
export class Limbs {
  readonly root = new THREE.Group();
  /** Metres from where each kind was torn off to its middle, as big as he is. */
  readonly middle = {} as Record<LimbKind, number>;
  private readonly kinds = {} as Record<LimbKind, { mesh: THREE.InstancedMesh; bend: THREE.InstancedBufferAttribute; mood: THREE.InstancedBufferAttribute; depth: THREE.Material }>;

  constructor(skin: HaulerSkin, private readonly most = 64) {
    for (const kind of LIMB_KINDS) {
      const part = parts[kind], made = part.data.bones as Record<'fore' | 'hand' | 'grip', { at: number[] }>, joints = new THREE.Vector3(made.fore.at[2], made.hand.at[2], made.grip.at[2]);
      const g = new THREE.BufferGeometry();
      for (const [name, a] of Object.entries(part.shape.attributes)) g.setAttribute(name, a);
      g.setIndex(part.shape.index);
      const bend = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4), mood = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4);
      bend.setUsage(THREE.DynamicDrawUsage); mood.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('bend', bend); g.setAttribute('mood', mood);
      const [material, depth] = limbMaterial(part, joints, skin), mesh = new THREE.InstancedMesh(g, material, most);
      mesh.customDepthMaterial = depth;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.count = 0;
      part.shape.computeBoundingBox();
      this.middle[kind] = ((part.shape.boundingBox!.max.z + part.shape.boundingBox!.min.z) / 2) * HAULER_SCALE;
      this.kinds[kind] = { mesh, bend, mood, depth };
      this.root.add(mesh);
    }
  }

  start(): void { for (const k of LIMB_KINDS) this.kinds[k].mesh.count = 0; }
  /** `at` puts the limb, drawn 1.8 metre man small, into the world. `glow` 0 to 1 and over, `blood` 0 to 1, `seed` its own shade. */
  add(kind: LimbKind, at: THREE.Matrix4, bend: Bend, glow: number, blood: number, seed: number, veins = 0): void {
    const { mesh, bend: b, mood } = this.kinds[kind], n = mesh.count;
    if (n >= this.most) return;
    mesh.count++;
    mesh.setMatrixAt(n, at);
    b.setXYZW(n, ...bend); mood.setXYZW(n, glow, blood, veins, seed);
  }
  end(): void { for (const k of LIMB_KINDS) { const { mesh, bend, mood } = this.kinds[k]; mesh.instanceMatrix.needsUpdate = bend.needsUpdate = mood.needsUpdate = true; mesh.visible = mesh.count > 0; } }
  /** For drawing all there is once in advance. */
  get drawn(): number { return LIMB_KINDS.reduce((sum, k) => sum + this.kinds[k].mesh.count, 0); }

  dispose(): void { for (const { mesh, depth } of Object.values(this.kinds)) { (mesh.material as THREE.Material).dispose(); depth.dispose(); mesh.dispose(); } }
}
