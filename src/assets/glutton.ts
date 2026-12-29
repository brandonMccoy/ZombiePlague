import * as THREE from 'three';
import { hide, WOUNDS } from './dog';
import { NOISE, readPart, type Part } from './sculpt';

/**
 * The fat man who sits in the sewers, whole and burst open, and the tentacles that live in his belly, made by art/tripo_glutton.py and art/glutton.py. Like the other
 * models they are not in the repository, and without them plain ones of balls and boxes stand in.
 */
const pictures = import.meta.glob<string>('./models/{glutton_whole,glutton_burst,tentacle}/*.webp', { query: '?url&pack', import: 'default', eager: true });
const shapes = import.meta.glob<string>('./models/{glutton_whole,glutton_burst,tentacle}/*.json', { query: '?url&pack', import: 'default', eager: true });

/** Bone: its parent and where it turns. Same as in art/glutton.py. */
const BONES = {
  hips: ['', 0, 0.4, -0.1], chest: ['hips', 0, 1.02, -0.12], neck: ['chest', 0, 1.5, 0], head: ['neck', 0, 1.68, 0.06], jaw: ['head', 0, 1.715, 0.1],
  armL: ['chest', 0.58, 1.42, -0.1], foreL: ['armL', 0.88, 0.86, -0.05], handL: ['foreL', 0.955, 0.18, 0.12], legL: ['hips', 0.62, 0.26, 0.6], footL: ['legL', 0.875, 0.16, 1.36],
  armR: ['chest', -0.58, 1.42, -0.1], foreR: ['armR', -0.88, 0.86, -0.05], handR: ['foreR', -0.955, 0.18, 0.12], legR: ['hips', -0.62, 0.26, 0.6], footR: ['legR', -0.875, 0.16, 1.36],
} as const;
export type GluttonBone = keyof typeof BONES;
const NAMES = Object.keys(BONES) as GluttonBone[];

/** The joints of a tentacle, and how long it is when it is not stretched. */
export const LINKS = 16, TENTACLE = 3, TENTACLES = 6;
const LINK_NAMES = Array.from({ length: LINKS }, (_, i) => `t${i}`);
/** The middle of the hole in his belly. */
export const HOLE = new THREE.Vector3(0, 0.8, 0.74);

const parts: Partial<Record<'whole' | 'burst' | 'tentacle', Part>> = {};
export async function loadGlutton(): Promise<void> {
  await Promise.all(([['whole', 'glutton_whole', NAMES], ['burst', 'glutton_burst', NAMES], ['tentacle', 'tentacle', LINK_NAMES]] as const).map(async ([id, file, bones]) => {
    if (!parts[id] && `./models/${file}/${file}.json` in shapes) parts[id] = await readPart(`./models/${file}/`, file, shapes, pictures, bones);
  }));
}

/** Everything hangs on one bone, so a stand-in needs no weights of its own. */
function plain(g: THREE.BufferGeometry, color: number, bone = 0): THREE.BufferGeometry {
  const n = g.getAttribute('position').count, c = new THREE.Color(color);
  g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => [c.r, c.g, c.b][i % 3]), 3));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(Uint8Array.from({ length: n * 4 }, (_, i) => (i % 4 ? 0 : bone)), 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(Float32Array.from({ length: n * 4 }, (_, i) => (i % 4 ? 0 : 1)), 4));
  return g;
}
function standIn(id: 'whole' | 'burst' | 'tentacle'): THREE.BufferGeometry {
  if (id !== 'tentacle') return plain(new THREE.SphereGeometry(0.95, 20, 14).scale(1, 0.95, 0.9).translate(0, 0.86, 0), id === 'whole' ? 0x8b9296 : 0x6a2a24);
  const g = plain(new THREE.CylinderGeometry(0.02, 0.1, TENTACLE, 8, LINKS).rotateX(Math.PI / 2).translate(0, 0, TENTACLE / 2), 0x5a1f28), at = g.getAttribute('position'), skin = g.getAttribute('skinIndex');
  for (let i = 0; i < at.count; i++) skin.setX(i, Math.min(LINKS - 1, Math.floor((at.getZ(i) / TENTACLE) * LINKS)));
  return g;
}

export class Glutton {
  readonly root = new THREE.Group();
  readonly bones = {} as Record<GluttonBone, THREE.Bone>;
  readonly material: THREE.MeshStandardMaterial;
  /** Each a row of loose bones, placed in the space of the root. */
  readonly tentacles: { mesh: THREE.SkinnedMesh; bones: THREE.Bone[] }[] = [];
  /** How hard what is inside him pushes against his skin, and the clock it moves by. */
  readonly stirs = { value: 0 };
  readonly clock = { value: 0 };
  private readonly whole: THREE.SkinnedMesh;
  private readonly burst: THREE.SkinnedMesh;
  private readonly wounds = Array.from({ length: WOUNDS }, () => new THREE.Vector4(0, 0, 0, 0));
  private readonly inner = Array.from({ length: WOUNDS }, () => new THREE.Vector4(0, 0, 0, 0));
  private readonly materials: THREE.MeshStandardMaterial[] = [];
  private next = 0;

  constructor() {
    // Another body brings joints of its own.
    const own = parts.whole?.data.bones as Record<string, { at: [number, number, number] }> | undefined;
    const at = (b: GluttonBone) => (own?.[b] ? new THREE.Vector3(...own[b].at) : new THREE.Vector3(BONES[b][1], BONES[b][2], BONES[b][3]));
    for (const b of NAMES) {
      const parent = BONES[b][0] as GluttonBone | '', bone = (this.bones[b] = new THREE.Bone());
      bone.position.copy(at(b));
      if (parent) { bone.position.sub(at(parent)); this.bones[parent].add(bone); }
    }
    this.root.add(this.bones.hips);
    const skeleton = new THREE.Skeleton(NAMES.map((b) => this.bones[b]), NAMES.map((b) => new THREE.Matrix4().makeTranslation(at(b).negate())));
    const make = (id: 'whole' | 'burst' | 'tentacle', on: THREE.Skeleton) => {
      const mesh = new THREE.SkinnedMesh(parts[id]?.shape ?? standIn(id), this.skin(id));
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0.5), id === 'tentacle' ? 9 : 3);
      this.root.add(mesh);
      mesh.bind(on, new THREE.Matrix4());
      return mesh;
    };
    this.whole = make('whole', skeleton); this.burst = make('burst', skeleton);
    this.material = this.materials[0];
    for (let i = 0; i < TENTACLES; i++) {
      const bones = LINK_NAMES.map(() => new THREE.Bone());
      this.root.add(...bones);
      const mesh = make('tentacle', new THREE.Skeleton(bones, bones.map((_, k) => new THREE.Matrix4().makeTranslation(0, 0, (-k * TENTACLE) / LINKS))));
      this.tentacles.push({ mesh, bones });
    }
    this.open(false);
  }

  private skin(id: 'whole' | 'burst' | 'tentacle'): THREE.MeshStandardMaterial {
    const done = id === 'tentacle' ? this.materials[2] : undefined;
    if (done) return done;
    const m = hide(parts[id]?.map ?? null, parts[id]?.relief ?? null, id === 'tentacle' ? this.inner : this.wounds), first = m.onBeforeCompile;
    m.normalScale.set(1.25, -1.25);
    if (id === 'whole') {
      m.onBeforeCompile = (s, r) => {
        first.call(m, s, r);
        Object.assign(s.uniforms, { stirs: this.stirs, clock: this.clock });
        s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nuniform float stirs, clock;${NOISE}`)
          // Lumps the size of a fist slide about under the skin of his belly.
          .replace('#include <begin_vertex>', `#include <begin_vertex>
            vec3 off = (position - vec3(${HOLE.x.toFixed(2)}, ${(HOLE.y - 0.04).toFixed(2)}, ${(HOLE.z - 0.14).toFixed(2)})) * vec3(0.9, 1.0, 0.8);
            float in3 = smoothstep(0.62, 0.12, length(off));
            if (in3 > 0.0) {
              float push = lumps(position * 5.5 + vec3(sin(clock * 1.3) * 1.1, clock * 0.9, cos(clock * 1.7) * 0.8));
              push = smoothstep(0.42, 0.85, push);
              transformed += normal * in3 * (push * (0.03 + 0.15 * stirs) + 0.16 * stirs * stirs * (0.8 + 0.2 * sin(clock * 31.0)));
            }`);
      };
      m.customProgramCacheKey = () => 'glutton';
    }
    if (this.materials.length) { m.color = this.materials[0].color; m.emissive = this.materials[0].emissive; } // One tint for all of him.
    else if (!parts.whole?.data.own) m.color.setRGB(0.80, 0.86, 0.90).multiplyScalar(0.56);
    this.materials.push(m);
    return m;
  }

  /** Whether his belly has burst. */
  open(yes: boolean): void { this.whole.visible = !yes; this.burst.visible = yes; for (const t of this.tentacles) t.mesh.visible = yes; }

  wound(x: number, y: number, z: number, size: number): void { this.wounds[this.next++ % WOUNDS].set(x, y, z, size); }

  dispose(): void { for (const m of this.materials) m.dispose(); this.whole.skeleton.dispose(); for (const t of this.tentacles) t.mesh.skeleton.dispose(); }
}
