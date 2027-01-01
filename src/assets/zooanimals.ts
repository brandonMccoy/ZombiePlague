import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { breedOf, lightEyes, loadBreed } from './breeds';
import { WOUNDS, hide } from './dog';
import { LION_BONES, LION_SIZE, lionPart, lionShine, loadLion } from './lion';
import { readPart, type Part } from './sculpt';

/**
 * The dead animals of the zoo, made by art/zoo.py, the two hyenas of art/tripo_beasts.py, the rhinoceros beside them, the chimp of art/tripo_chimp.py, the birds of art/tripo_birds.py and the lion of art/tripo_lion.py. Like the other models they are not in the repository,
 * and without them dogs stand in. Their bones are listed in their own files.
 */
export const ZOO_IDS = ['lion', 'hyena', 'chimp', 'rhino', 'python', 'vulture', 'penguin'] as const;
export type ZooId = (typeof ZOO_IDS)[number];
export const isZoo = (kind: string): kind is ZooId => (ZOO_IDS as readonly string[]).includes(kind);
const pictures = import.meta.glob<string>('./models/python/*.webp', { query: '?url&pack', import: 'default', eager: true });
const shapes = import.meta.glob<string>('./models/python/*.json', { query: '?url&pack', import: 'default', eager: true });

/** The models are this many times smaller than the living animals. Same as in art/zoo.py. */
export const ZOO_SIZE: Record<ZooId, number> = { lion: LION_SIZE, hyena: 1.35, chimp: 1.2, rhino: 2.6, python: 1.5, vulture: 1, penguin: 1 };
/** Clouded eyes that throw the light back, in metres of the living animal. */
const EYES: Record<ZooId, { r: number; at: [number, number, number]; color: number; glow: number; bright: number }> = {
  lion: { r: 0.0215, at: [0.0665, 1.246, 1.05], color: 0xb8b48c, glow: 0xa8c050, bright: 0.8 },
  hyena: { r: 0.0165, at: [0.0535, 1.062, 0.846], color: 0xb4ae84, glow: 0xb8c840, bright: 0.9 },
  chimp: { r: 0.0128, at: [0.0305, 1.0405, 0.3985], color: 0xb09858, glow: 0xd07020, bright: 0.8 },
  rhino: { r: 0.024, at: [0.166, 1.075, 1.665], color: 0x9a8a60, glow: 0xd04a18, bright: 0.9 },
  python: { r: 0.0145, at: [0.07, 0.152, 0.7], color: 0xa89a58, glow: 0xc09a20, bright: 0.9 },
  vulture: { r: 0.0088, at: [0.0265, 0.7, 0.487], color: 0xb87838, glow: 0xd86018, bright: 1 },
  penguin: { r: 0.0118, at: [0.045, 0.89, 0.07], color: 0x8a1a10, glow: 0xe02a10, bright: 1.1 },
};

/** A body, and what makes its eyes shine if these are painted on. */
interface Body { shape: THREE.BufferGeometry; map: THREE.Texture | null; relief: THREE.Texture | null; shine: THREE.Texture | null; names: readonly string[]; at: Record<string, THREE.Vector3>; parent: Record<string, string | null> }
export const PACKS: Partial<Record<ZooId, readonly string[]>> = { hyena: ['hyena', 'hyenabones'], chimp: ['chimp'], rhino: ['rhino'], vulture: ['vulture'], penguin: ['penguin'] }, stock = new Map<ZooId, Body>();
function body(part: Part, shine: THREE.Texture | null, names?: readonly string[]): Body {
  const made = part.data.bones as Record<string, { parent: string | null; at: number[] }>, all = names ?? Object.keys(made);
  return { shape: part.shape, map: part.map, relief: part.relief, shine, names: all, at: Object.fromEntries(all.map((b) => [b, new THREE.Vector3(...made[b].at)])), parent: Object.fromEntries(all.map((b) => [b, made[b].parent])) };
}
export async function loadZoo(kind: ZooId): Promise<void> {
  if (kind === 'lion') { await loadLion(); return; }
  const pack = PACKS[kind]; if (pack) { await Promise.all(pack.map(loadBreed)); return; }
  if (!stock.has(kind) && `./models/${kind}/${kind}.json` in shapes) stock.set(kind, body(await readPart(`./models/${kind}/`, kind, shapes, pictures), null));
}
/** Every body that animals of a kind can have. */
function bodiesOf(kind: ZooId): Body[] {
  const pack = PACKS[kind]; if (pack) return pack.flatMap((id) => { const b = breedOf(id); return b ? [{ ...b, ...b.coats[0] }] : []; });
  if (kind === 'lion' && !stock.has(kind)) { const part = lionPart(); if (part) stock.set(kind, body(part, lionShine() ?? null, LION_BONES)); }
  const one = stock.get(kind); return one ? [one] : [];
}
export const zooReady = (kind: ZooId): boolean => bodiesOf(kind).length > 0;

const balls = new Map<ZooId, { shape: THREE.BufferGeometry; look: THREE.MeshStandardMaterial }>();
function eyesOf(kind: ZooId): THREE.Mesh {
  let made = balls.get(kind);
  if (!made) {
    const { r, at: [x, y, z], color, glow, bright } = EYES[kind], k = 1 / ZOO_SIZE[kind];
    made = { shape: mergeGeometries([-1, 1].map((m) => new THREE.SphereGeometry(r * k, 14, 10).translate(m * x * k, y * k, z * k))), look: new THREE.MeshStandardMaterial({ color, roughness: 0.08, emissive: glow, emissiveIntensity: bright }) };
    balls.set(kind, made);
  }
  return new THREE.Mesh(made.shape, made.look);
}

/** One animal. Its bones all lie along the axes while it stands as it was sculpted, so every turn is measured from there. */
export class ZooBeast {
  readonly root = new THREE.Group();
  readonly bones: Record<string, THREE.Bone> = {};
  /** Where each bone turns, in the measures of the model. */
  readonly at: Record<string, THREE.Vector3>;
  readonly parent: Record<string, string | null>;
  readonly names: readonly string[];
  readonly material: THREE.MeshStandardMaterial;
  readonly mesh: THREE.SkinnedMesh;
  private readonly wounds = Array.from({ length: WOUNDS }, () => new THREE.Vector4(0, 0, 0, 0));
  private next = 0;
  /** One that Brandon made, with its eyes painted on. */
  readonly painted: boolean;

  constructor(readonly kind: ZooId, rng: () => number) {
    const all = bodiesOf(kind), part = all[all.length > 1 ? Math.floor(rng() * all.length) : 0], { names } = part;
    this.names = names; this.at = part.at; this.parent = part.parent;
    this.material = hide(part.map, part.relief, this.wounds);
    this.material.color.setHSL(0.09, 0.06, 0.62 + rng() * 0.2);
    this.painted = lightEyes(this.material, part, EYES[kind].glow, EYES[kind].bright);
    this.mesh = new THREE.SkinnedMesh(part.shape, this.material);
    for (const b of names) {
      const parent = part.parent[b], bone = (this.bones[b] ??= new THREE.Bone());
      bone.position.copy(this.at[b]); bone.rotation.order = 'YXZ';
      if (parent) { bone.position.sub(this.at[parent]); (this.bones[parent] ??= new THREE.Bone()).add(bone); } else this.mesh.add(bone);
    }
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    // The python lies far from where it is, and a vulture hangs above it.
    if (kind === 'python' || kind === 'vulture') this.mesh.frustumCulled = false;
    this.mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.5, 0), 2.4);
    this.root.add(this.mesh);
    this.mesh.bind(new THREE.Skeleton(names.map((b) => this.bones[b]), names.map((b) => new THREE.Matrix4().makeTranslation(-this.at[b].x, -this.at[b].y, -this.at[b].z))), new THREE.Matrix4());
    if (this.painted) return;
    const eyes = eyesOf(kind); eyes.position.copy(this.at.head).negate(); this.bones.head.add(eyes);
  }

  /** Opens a bullet wound at a place on the standing animal, in metres of the living one. */
  wound(x: number, y: number, z: number, size: number): void { const k = 1 / ZOO_SIZE[this.kind]; this.wounds[this.next++ % WOUNDS].set(x * k, y * k, z * k, size * k); }

  dispose(): void { this.material.dispose(); this.mesh.skeleton.dispose(); }
}
