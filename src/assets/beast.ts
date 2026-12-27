import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WOUNDS, hide } from './dog';

/**
 * The undead alligator, deer and rat made by art/gator.py, art/deer.py and art/rat.py, in the same way as the dog.
 * Like the other models they are not in the repository, and without them plain ones of boxes stand in.
 */
const pictures = import.meta.glob<string>('./models/{gator,deer,rat}/*.webp', { query: '?inline', import: 'default', eager: true });
const shapes = import.meta.glob<string>('./models/{gator,deer,rat}/*.json', { query: '?raw', import: 'default', eager: true });

/** Bone: its parent, where it turns, where it ends on the standing animal, and how thick it is. Metres. Same as in art/. */
const GATOR = {
  hips: ['', 0, 0.29, -0.42, 0, 0.29, -0.6, 0.13],
  spine: ['hips', 0, 0.3, -0.3, 0, 0.3, 0, 0.15],
  chest: ['spine', 0, 0.3, 0.1, 0, 0.3, 0.45, 0.15],
  neck: ['chest', 0, 0.3, 0.55, 0, 0.31, 0.75, 0.12],
  head: ['neck', 0, 0.32, 0.84, 0, 0.33, 1.4, 0.06],
  jaw: ['head', 0, 0.28, 0.88, 0, 0.235, 1.38, 0.03],
  tail1: ['hips', 0, 0.28, -0.66, 0, 0.25, -0.92, 0.11],
  tail2: ['tail1', 0, 0.25, -0.92, 0, 0.2, -1.2, 0.085],
  tail3: ['tail2', 0, 0.2, -1.2, 0, 0.15, -1.48, 0.06],
  tail4: ['tail3', 0, 0.15, -1.48, 0, 0.1, -1.72, 0.04],
  tail5: ['tail4', 0, 0.1, -1.72, 0, 0.075, -1.95, 0.02],
  armL: ['chest', 0.16, 0.285, 0.47, 0.34, 0.235, 0.42, 0.05],
  foreL: ['armL', 0.34, 0.235, 0.42, 0.37, 0.06, 0.52, 0.04],
  handL: ['foreL', 0.37, 0.06, 0.52, 0.39, 0.02, 0.64, 0.02],
  thighL: ['hips', 0.14, 0.29, -0.42, 0.36, 0.25, -0.3, 0.07],
  shinL: ['thighL', 0.36, 0.25, -0.3, 0.375, 0.07, -0.5, 0.045],
  footL: ['shinL', 0.375, 0.07, -0.5, 0.395, 0.02, -0.3, 0.02],
  armR: ['chest', -0.16, 0.285, 0.47, -0.34, 0.235, 0.42, 0.05],
  foreR: ['armR', -0.34, 0.235, 0.42, -0.37, 0.06, 0.52, 0.04],
  handR: ['foreR', -0.37, 0.06, 0.52, -0.39, 0.02, 0.64, 0.02],
  thighR: ['hips', -0.14, 0.29, -0.42, -0.36, 0.25, -0.3, 0.07],
  shinR: ['thighR', -0.36, 0.25, -0.3, -0.375, 0.07, -0.5, 0.045],
  footR: ['shinR', -0.375, 0.07, -0.5, -0.395, 0.02, -0.3, 0.02],
} as const;
const DEER = {
  hips: ['', 0, 0.98, -0.52, 0, 0.98, -0.7, 0.13],
  spine: ['hips', 0, 1, -0.38, 0, 0.97, -0.12, 0.15],
  chest: ['spine', 0, 0.97, -0.05, 0, 0.93, 0.3, 0.19],
  neck: ['chest', 0, 1, 0.36, 0, 1.19, 0.5, 0.1],
  nape: ['neck', 0, 1.21, 0.515, 0, 1.4, 0.61, 0.08],
  head: ['nape', 0, 1.44, 0.655, 0, 1.37, 0.95, 0.06],
  jaw: ['head', 0, 1.395, 0.73, 0, 1.32, 0.92, 0.022],
  tail: ['hips', 0, 1.03, -0.72, 0, 0.87, -0.81, 0.03],
  scapL: ['chest', 0.07, 1.08, 0.22, 0.11, 0.84, 0.38, 0.07],
  armL: ['scapL', 0.11, 0.84, 0.38, 0.118, 0.7, 0.235, 0.07],
  foreL: ['armL', 0.118, 0.7, 0.235, 0.107, 0.4, 0.262, 0.045],
  wristL: ['foreL', 0.107, 0.4, 0.262, 0.105, 0.13, 0.268, 0.024],
  fingersL: ['wristL', 0.105, 0.13, 0.268, 0.105, 0.03, 0.33, 0.026],
  thighL: ['hips', 0.09, 0.95, -0.55, 0.13, 0.69, -0.42, 0.1],
  shinL: ['thighL', 0.13, 0.69, -0.42, 0.115, 0.42, -0.7, 0.05],
  hockL: ['shinL', 0.115, 0.42, -0.7, 0.11, 0.13, -0.642, 0.026],
  toesL: ['hockL', 0.11, 0.13, -0.642, 0.11, 0.03, -0.58, 0.026],
  scapR: ['chest', -0.07, 1.08, 0.22, -0.11, 0.84, 0.38, 0.07],
  armR: ['scapR', -0.11, 0.84, 0.38, -0.118, 0.7, 0.235, 0.07],
  foreR: ['armR', -0.118, 0.7, 0.235, -0.107, 0.4, 0.262, 0.045],
  wristR: ['foreR', -0.107, 0.4, 0.262, -0.105, 0.13, 0.268, 0.024],
  fingersR: ['wristR', -0.105, 0.13, 0.268, -0.105, 0.03, 0.33, 0.026],
  thighR: ['hips', -0.09, 0.95, -0.55, -0.13, 0.69, -0.42, 0.1],
  shinR: ['thighR', -0.13, 0.69, -0.42, -0.115, 0.42, -0.7, 0.05],
  hockR: ['shinR', -0.115, 0.42, -0.7, -0.11, 0.13, -0.642, 0.026],
  toesR: ['hockR', -0.11, 0.13, -0.642, -0.11, 0.03, -0.58, 0.026],
} as const;
/** Drawn as big as a dog. Its hands and feet have the names that the legs of a dog have. */
const RAT = {
  hips: ['', 0, 0.25, -0.2, 0, 0.24, -0.34, 0.105],
  spine: ['hips', 0, 0.28, -0.1, 0, 0.27, 0.03, 0.105],
  chest: ['spine', 0, 0.24, 0.08, 0, 0.22, 0.22, 0.085],
  neck: ['chest', 0, 0.23, 0.26, 0, 0.23, 0.34, 0.065],
  head: ['neck', 0, 0.235, 0.37, 0, 0.19, 0.58, 0.045],
  jaw: ['head', 0, 0.195, 0.42, 0, 0.163, 0.53, 0.016],
  tail1: ['hips', 0, 0.195, -0.4, 0, 0.11, -0.53, 0.03],
  tail2: ['tail1', 0, 0.11, -0.53, 0, 0.055, -0.69, 0.024],
  tail3: ['tail2', 0, 0.055, -0.69, 0, 0.032, -0.87, 0.019],
  tail4: ['tail3', 0, 0.032, -0.87, 0, 0.026, -1.05, 0.014],
  tail5: ['tail4', 0, 0.026, -1.05, 0, 0.022, -1.24, 0.008],
  armL: ['chest', 0.07, 0.205, 0.2, 0.095, 0.125, 0.14, 0.035],
  foreL: ['armL', 0.095, 0.125, 0.14, 0.095, 0.055, 0.185, 0.022],
  wristL: ['foreL', 0.095, 0.055, 0.185, 0.097, 0.025, 0.215, 0.018],
  fingersL: ['wristL', 0.097, 0.025, 0.215, 0.1, 0.012, 0.265, 0.014],
  thighL: ['hips', 0.08, 0.24, -0.22, 0.125, 0.135, -0.1, 0.06],
  shinL: ['thighL', 0.125, 0.135, -0.1, 0.125, 0.06, -0.245, 0.032],
  footL: ['shinL', 0.125, 0.06, -0.245, 0.13, 0.02, -0.11, 0.019],
  toesL: ['footL', 0.13, 0.02, -0.11, 0.135, 0.012, -0.045, 0.015],
  armR: ['chest', -0.07, 0.205, 0.2, -0.095, 0.125, 0.14, 0.035],
  foreR: ['armR', -0.095, 0.125, 0.14, -0.095, 0.055, 0.185, 0.022],
  wristR: ['foreR', -0.095, 0.055, 0.185, -0.097, 0.025, 0.215, 0.018],
  fingersR: ['wristR', -0.097, 0.025, 0.215, -0.1, 0.012, 0.265, 0.014],
  thighR: ['hips', -0.08, 0.24, -0.22, -0.125, 0.135, -0.1, 0.06],
  shinR: ['thighR', -0.125, 0.135, -0.1, -0.125, 0.06, -0.245, 0.032],
  footR: ['shinR', -0.125, 0.06, -0.245, -0.13, 0.02, -0.11, 0.019],
  toesR: ['footR', -0.13, 0.02, -0.11, -0.135, 0.012, -0.045, 0.015],
} as const;

export type GatorBone = keyof typeof GATOR;
export type DeerBone = keyof typeof DEER;
export type RatBone = keyof typeof RAT;
export type BeastId = 'gator' | 'deer' | 'rat';
export type BoneOf<K extends BeastId> = K extends 'gator' ? GatorBone : K extends 'rat' ? RatBone : DeerBone;
type Layout = Record<string, readonly [string, number, number, number, number, number, number, number]>;
const LAYOUTS: Record<BeastId, Layout> = { gator: GATOR, deer: DEER, rat: RAT };

/** Where every bone of a kind turns, and its parent. */
export const joints = <K extends BeastId>(kind: K) => Object.fromEntries(Object.entries(LAYOUTS[kind]).map(([b, l]) => [b, new THREE.Vector3(l[1], l[2], l[3])])) as Record<BoneOf<K>, THREE.Vector3>;
export const parentIn = <K extends BeastId>(kind: K, b: BoneOf<K>) => (LAYOUTS[kind][b][0] || null) as BoneOf<K> | null;

const COATS = ['coat1', 'coat2'] as const;
interface Stock { bodies: THREE.BufferGeometry[]; coats: THREE.Texture[]; relief: THREE.Texture | null }
const stock: Record<BeastId, Stock> = { gator: { bodies: [], coats: [], relief: null }, deer: { bodies: [], coats: [], relief: null }, rat: { bodies: [], coats: [], relief: null } };

export async function loadBeasts(): Promise<void> { await Promise.all([load('gator'), load('deer'), load('rat')]); }

async function load(kind: BeastId): Promise<void> {
  const shape = shapes[`./models/${kind}/${kind}.json`], mine = stock[kind];
  if (!shape || mine.bodies.length) return;
  const data = JSON.parse(shape) as Record<string, string>;
  const raw = (key: string) => { const text = atob(data[key]), out = new Uint8Array(text.length); for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i); return out.buffer; };
  const position = new THREE.BufferAttribute(new Float32Array(raw('position')), 3), normal = new THREE.BufferAttribute(new Int16Array(raw('normal')), 3, true), uv = new THREE.BufferAttribute(new Uint16Array(raw('uv')), 2, true);
  const skin = new THREE.BufferAttribute(new Uint8Array(raw('joints')), 4), weights = new THREE.BufferAttribute(new Uint8Array(raw('weights')), 4, true), index = new THREE.BufferAttribute(new Uint16Array(raw('index')), 1);
  for (const coat of COATS) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', position); g.setAttribute('normal', normal); g.setAttribute('uv', uv); g.setAttribute('skinIndex', skin); g.setAttribute('skinWeight', weights);
    g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from(new Uint8Array(raw(coat)), (v) => (v / 255) ** 2), 3));
    g.setIndex(index);
    mine.bodies.push(g);
  }
  const picture = async (name: string, color: boolean) => {
    const t = await new THREE.TextureLoader().loadAsync(pictures[`./models/${kind}/${name}.webp`]);
    t.flipY = false; t.anisotropy = 4;
    if (color) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  [mine.relief, ...mine.coats] = await Promise.all([picture('relief', false), ...COATS.map((c) => picture(c, true))]);
}

/** One box along each bone, and rough antlers for a deer. */
function boxes(kind: BeastId): THREE.BufferGeometry {
  const layout = LAYOUTS[kind], names = Object.keys(layout), color = new THREE.Color(), ahead = new THREE.Vector3(0, 0, 1), out: THREE.BufferGeometry[] = [];
  const box = (bone: string, a: THREE.Vector3, b: THREE.Vector3, w: number, tone: number) => {
    const to = b.clone().sub(a), g = new THREE.BoxGeometry(w, w, to.length() + w * 0.8), n = g.getAttribute('position').count;
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(ahead, to.normalize())).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    color.set(tone);
    g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from({ length: n * 3 }, (_, k) => [color.r, color.g, color.b][k % 3]), 3));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(Uint8Array.from({ length: n * 4 }, (_, k) => (k % 4 ? 0 : names.indexOf(bone))), 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(Float32Array.from({ length: n * 4 }, (_, k) => (k % 4 ? 0 : 1)), 4));
    out.push(g);
  };
  names.forEach((b, i) => { const l = layout[b]; box(b, new THREE.Vector3(l[1], l[2], l[3]), new THREE.Vector3(l[4], l[5], l[6]), l[7] * 1.7, b === 'jaw' ? 0x5a1512 : kind === 'rat' ? (/tail|hand|foot|toes|wrist|fingers/.test(b) ? 0x6a4038 : i % 2 ? 0x2a221a : 0x221c16) : kind === 'gator' ? (i % 2 ? 0x2c3320 : 0x242a1b) : (i % 2 ? 0x4e3826 : 0x443020)); });
  if (kind === 'deer') for (const m of [-1, 1]) {
    const at = [[0.043, 1.53, 0.665], [0.17, 1.75, 0.56], [0.28, 1.95, 0.68], [0.25, 2.04, 0.81]].map(([x, y, z]) => new THREE.Vector3(x * m, y, z));
    for (let i = 1; i < at.length; i++) box('head', at[i - 1], at[i], 0.035, 0x9a8a6a);
  }
  return mergeGeometries(out);
}

/** Clouded eyes that throw the light back. */
const EYES: Record<BeastId, { r: number; at: [number, number, number]; look: THREE.MeshStandardMaterial }> = {
  gator: { r: 0.0195, at: [0.078, 0.398, 0.99], look: new THREE.MeshStandardMaterial({ color: 0xb0a860, roughness: 0.1, emissive: 0xc05a18, emissiveIntensity: 0.9 }) },
  rat: { r: 0.0105, at: [0.0385, 0.2485, 0.4545], look: new THREE.MeshStandardMaterial({ color: 0x140404, roughness: 0.06, emissive: 0xd02a10, emissiveIntensity: 0.9 }) },
  deer: { r: 0.0165, at: [0.051, 1.462, 0.77], look: new THREE.MeshStandardMaterial({ color: 0xb8b8a4, roughness: 0.1, emissive: 0x9aa65a, emissiveIntensity: 0.5 }) },
};
const eyes = Object.fromEntries((['gator', 'deer', 'rat'] as const).map((k) => [k, mergeGeometries([-1, 1].map((m) => new THREE.SphereGeometry(EYES[k].r, 10, 8).translate(m * EYES[k].at[0], EYES[k].at[1], EYES[k].at[2])))])) as Record<BeastId, THREE.BufferGeometry>;

/** One alligator, deer or rat. Its bones all lie along the axes when it stands, so every turn is measured from there. */
export class Beast<K extends BeastId = BeastId> {
  readonly root = new THREE.Group();
  readonly bones = {} as Record<BoneOf<K>, THREE.Bone>;
  readonly material: THREE.MeshStandardMaterial;
  readonly mesh: THREE.SkinnedMesh;
  private readonly wounds = Array.from({ length: WOUNDS }, () => new THREE.Vector4(0, 0, 0, 0));
  private next = 0;

  constructor(readonly kind: K, rng: () => number) {
    const { bodies, coats, relief } = stock[kind], at = joints(kind), names = Object.keys(at) as BoneOf<K>[];
    if (!bodies.length) bodies.push(boxes(kind));
    const coat = Math.floor(rng() * bodies.length);
    for (const b of names) {
      const parent = parentIn(kind, b), bone = (this.bones[b] = new THREE.Bone());
      bone.position.copy(at[b]);
      if (parent) { bone.position.sub(at[parent]); this.bones[parent].add(bone); }
    }
    this.material = hide(coats[coat] ?? null, relief, this.wounds);
    this.material.color.setHSL(0.6, 0.05, 0.42 + rng() * 0.14);
    this.mesh = new THREE.SkinnedMesh(bodies[coat], this.material);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.8, 0), 3);
    this.mesh.add((this.bones as Record<string, THREE.Bone>).hips);
    this.root.add(this.mesh);
    this.mesh.bind(new THREE.Skeleton(names.map((b) => this.bones[b]), names.map((b) => new THREE.Matrix4().makeTranslation(-at[b].x, -at[b].y, -at[b].z))), new THREE.Matrix4());
    const look = new THREE.Mesh(eyes[kind], EYES[kind].look), { head } = this.bones as Record<string, THREE.Bone>;
    look.position.copy((at as Record<string, THREE.Vector3>).head).negate();
    head.add(look);
  }

  /** Opens a bullet wound, at a place on the standing animal. */
  wound(x: number, y: number, z: number, size: number): void { this.wounds[this.next++ % WOUNDS].set(x, y, z, size); }

  dispose(): void { this.material.dispose(); this.mesh.skeleton.dispose(); }
}
